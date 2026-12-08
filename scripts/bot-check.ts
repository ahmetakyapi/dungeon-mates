/**
 * Bot teammate checks — sunucusuz: `npm run check:bots`
 *
 * Drives the real GameRoom (recording stand-in for Socket.IO, no network) with
 * one scripted human and AI companions, and asserts what a player would notice:
 *
 *   - lobby rules: host adds/removes bots, caps, names, `isBot`, auto-ready,
 *     one human + bots can start, a friend takes a bot's slot, bots fill roles
 *   - the room closes when the human leaves; bots never keep it alive
 *   - bots follow the human and never open a room on their own
 *   - bots get out of telegraphed attacks more often than not
 *   - the healer heals, a downed ally gets picked up, nobody walks into lava
 *   - bots leave fresh gold to the human and take only the potions they need
 *   - stairs: bots wait for the human, follow through, and go when humans wait
 *   - a full floor 1 clear, and floors 1-3 including the floor-3 boss, with the
 *     damage split between the human and the bots, and the party's early-floor
 *     pressure (deepest HP dip in the ordinary rooms of floors 1-2)
 *
 * Math.random is seeded, so a failure reproduces. `BOT_RUNS=n` changes how many
 * floor 1-3 runs the balance section plays (default 6); `BOT_SEED=n` the seed;
 * `BOT_DEBUG=1` dumps the rooms, the party and the map around a run that did
 * not finish; `BOT_TRACE=n` prints the party every n ticks.
 *
 * The scripted human is deliberately plain (no dodging, walks into every room):
 * a run that times out is nearly always that script pacing between two goals,
 * not the bots. Read the dump before blaming either.
 */
import type { Server, Socket } from 'socket.io';
import { GameRoom, resetLootIds } from '../server/GameRoom';
import { Monster, resetMonsterIds } from '../server/entities/Monster';
import type { Player } from '../server/entities/Player';
import { BotController, botPickBlessing, botPickCard, botShoppingList, resetBotScratch } from '../server/BotController';
import { resetProjectileIds } from '../server/entities/Projectile';
import { resetZoneIds } from '../server/SkillEffects';
import type { RelicEffects } from '../server/RelicEffects';
import type { ContentDirector } from '../server/ContentDirector';
import {
  BLESSINGS, BOT_NAMES, BOT_TUNING, CLASS_STATS, MAX_BOTS, MAX_PLAYERS, TICK_RATE,
  createRng, isBossMonster, isBotId, pickBotClass, SHOP_ITEMS, dangerContains,
  type BlessingId, type DungeonRoom, type LootState, type MonsterType, type PlayerClass,
  type PlayerInput, type TileType,
} from '../shared/types';

// --- determinism ------------------------------------------------------------
const SEED = Number(process.env.BOT_SEED) || 20261205;
let rng = createRng(SEED);
Math.random = () => rng();
// A run must not depend on the runs before it: Math.random is reseeded and every
// module-level counter or scratch buffer the simulation keeps is reset too.
const reseed = (n: number): void => {
  rng = createRng(SEED + n * 7919);
  resetMonsterIds();
  resetProjectileIds();
  resetZoneIds();
  resetLootIds();
  resetBotScratch();
};

import { check, section, finish } from './lib/check';
const pct = (n: number): string => `${Math.round(n * 100)}%`;

// --- socket stand-in --------------------------------------------------------
type Sent = { event: string; data: unknown };
let broadcasts: Sent[] = [];
const io: Server = Object.assign(Object.create(null), {
  to: () => ({ emit: (event: string, data: unknown) => { broadcasts.push({ event, data }); } }),
});
const socket = (id: string): Socket & { sent: Sent[] } => {
  const sent: Sent[] = [];
  return Object.assign(Object.create(null), {
    id, sent, join: () => {}, emit: (event: string, data: unknown) => { sent.push({ event, data }); },
  });
};

// --- reaching into the room -------------------------------------------------
const playersOf = (room: GameRoom): Map<string, Player> => room['players'] as Map<string, Player>;
const monstersOf = (room: GameRoom): Map<string, Monster> => room['monsters'] as Map<string, Monster>;
const botsOf = (room: GameRoom): Map<string, BotController> => room['bots'] as Map<string, BotController>;
const lootOf = (room: GameRoom): Map<string, LootState> => room['loot'] as Map<string, LootState>;
const roomsOf = (room: GameRoom): DungeonRoom[] => room['rooms'] as DungeonRoom[];
const tilesOf = (room: GameRoom): TileType[][] => room['tiles'] as TileType[][];
const inputsOf = (room: GameRoom): Map<string, PlayerInput> => room['playerInputs'] as Map<string, PlayerInput>;
const soloOf = (room: GameRoom): boolean => room.isSolo;
const floorOf = (room: GameRoom): number => room['currentFloor'] as number;
const tick = (room: GameRoom, n = 1): void => { for (let i = 0; i < n; i++) room['gameTick'](); };
const dist = (a: { x: number; y: number }, b: { x: number; y: number }): number => Math.hypot(a.x - b.x, a.y - b.y);

const HUMAN = 'human';
/**
 * 4 kişilik takımın 1-2. kat sıradan odalarındaki en derin can düşüşü (üyelerin ortalaması,
 * koşuların medyanı): hasarsız geçilmez, ama ilk katlar takımı da kırmaz. Ölçen "insan"
 * kaçmaz ve odaya ilk girer — gerçek oyuncudan biraz fazla yer.
 */
const EARLY_DIP_BAND: readonly [number, number] = [0.2, 0.65];

/** A room with one human (ready, class picked) and `bots` companions, already playing. */
function startRun(humanClass: PlayerClass, bots: Array<PlayerClass | undefined>, opts: { solo?: boolean } = {}): GameRoom {
  const room = new GameRoom(io, 'BOTS', () => {});
  room.isSolo = !!opts.solo;
  room.addPlayer(socket(HUMAN), 'Ahmet');
  if (opts.solo) room.skipToClassSelect();
  for (const cls of bots) room.addBot(HUMAN, cls);
  if (!opts.solo) room.startClassSelect(HUMAN);
  room.handleClassSelect(HUMAN, humanClass);
  room.handleReady(HUMAN);
  return room;
}

/**
 * Replace the floor with one open hall, so a behaviour can be looked at without
 * a dungeon in the way. `paint` draws walls, lava or stairs into it.
 */
function arena(room: GameRoom, paint?: (tiles: TileType[][]) => void): void {
  const size = 28;
  const tiles: TileType[][] = Array.from({ length: size }, (_, y) =>
    Array.from({ length: size }, (_, x): TileType => (x === 0 || y === 0 || x === size - 1 || y === size - 1 ? 'wall' : 'floor')));
  paint?.(tiles);
  const hall: DungeonRoom = {
    id: 0, x: 0, y: 0, width: size, height: size, centerX: 14, centerY: 14,
    isBossRoom: false, isStartRoom: true, locked: false, wavesRemaining: 0,
    category: 'start', cleared: true, monsterIds: [],
  };
  room['tiles'] = tiles;
  room['rooms'] = [hall];
  monstersOf(room).clear();
  lootOf(room).clear();
  (room['projectiles'] as Map<string, unknown>).clear();
  room['_cachedDungeon'] = null;
  room['buildTileRoomGrid'](size, size);
  room['buildRoomSpawnTiles']();
  room['bossRoomOpened'] = true;
  const world = room['botWorld'] as { stairsX: number; stairsY: number; stairsWaitTicks: number };
  world.stairsX = -1;
  world.stairsY = -1;
  world.stairsWaitTicks = 0;
  for (let y = 0; y < size; y++) {
    const x = tiles[y].indexOf('stairs');
    if (x >= 0) { world.stairsX = x; world.stairsY = y; }
  }
  (room['humanRooms'] as Set<number>).clear();
  for (const bot of botsOf(room).values()) bot.onFloorChanged();
}

const place = (p: Player, x: number, y: number): void => {
  p.state.position.x = x;
  p.state.position.y = y;
  p.setSpawnPosition({ x, y });
};

function spawn(room: GameRoom, type: MonsterType, x: number, y: number, hp = 0): Monster {
  const m = room['createScaledMonster'](type, { x, y }, roomsOf(room)[0]) as Monster;
  if (hp > 0) { m.state.maxHp = hp; m.state.hp = hp; }
  return m;
}

const heal = (p: Player): void => { p.state.alive = true; p.state.hp = p.state.maxHp; p.state.mana = p.state.maxMana; };

// --- the scripted human -----------------------------------------------------
const WALK = new Set<TileType>(['floor', 'door', 'door_locked', 'stairs', 'chest', 'water']);

/** First step of the shortest dry walk to any goal tile; null when already there or unreachable. */
function bfsStep(tiles: TileType[][], from: { x: number; y: number }, goals: Array<{ x: number; y: number }>): { x: number; y: number } | null {
  const h = tiles.length;
  const w = tiles[0]?.length ?? 0;
  const sx = Math.floor(from.x);
  const sy = Math.floor(from.y);
  const goal = new Uint8Array(w * h);
  for (const g of goals) goal[Math.floor(g.y) * w + Math.floor(g.x)] = 1;
  const start = sy * w + sx;
  if (goal[start]) return null;
  const prev = new Int32Array(w * h).fill(-1);
  const seen = new Uint8Array(w * h);
  const queue = [start];
  seen[start] = 1;
  let found = -1;
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    if (goal[cur]) { found = cur; break; }
    const cx = cur % w;
    const cy = (cur - cx) / w;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const idx = ny * w + nx;
      if (seen[idx] || !WALK.has(tiles[ny][nx])) continue;
      seen[idx] = 1;
      prev[idx] = cur;
      queue.push(idx);
    }
  }
  if (found < 0) return null;
  let node = found;
  while (prev[node] !== -1 && prev[node] !== start) node = prev[node];
  const nx = node % w;
  const ny = (node - nx) / w;
  const dx = nx + 0.5 - from.x;
  const dy = ny + 0.5 - from.y;
  const mag = Math.hypot(dx, dy) || 1;
  return { x: dx / mag, y: dy / mag };
}

/** Nothing solid between two points. */
function sightLine(tiles: TileType[][], a: { x: number; y: number }, b: { x: number; y: number }): boolean {
  const steps = Math.max(1, Math.ceil(dist(a, b) / 0.4));
  for (let i = 1; i < steps; i++) {
    const t = tiles[Math.floor(a.y + ((b.y - a.y) * i) / steps)]?.[Math.floor(a.x + ((b.x - a.x) * i) / steps)];
    if (t === undefined || t === 'wall' || t === 'void' || t === 'door_sealed') return false;
  }
  return true;
}

type HumanMode = 'clear' | 'hold';

/**
 * A plain but competent player: walks room to room, fights what is in reach,
 * keeps attacking, uses the class ability when it is up, takes the stairs when
 * the floor is clear. It does not dodge — the bots are measured against
 * someone who trades blows.
 */
class Human {
  mode: HumanMode = 'clear';
  /** Take the stairs when the floor is clear. */
  useStairs = true;
  private stuckAt = { x: 0, y: 0 };
  private stuckTicks = 0;
  private shake = 0;
  private shakeDir = { x: 0, y: 0 };
  private foe: Monster | null = null;
  private foeUntil = 0;

  constructor(private readonly room: GameRoom) {}

  get player(): Player { return playersOf(this.room).get(HUMAN)!; }

  step(): void {
    const room = this.room;
    const me = this.player;
    const input = inputsOf(room).get(HUMAN)!;
    input.dx = 0;
    input.dy = 0;
    input.interactHeld = false;
    input.aimAngle = undefined;
    this.pickTalents();
    this.pickBlessing();
    if (!me.state.alive || this.mode === 'hold') return;

    const pos = me.state.position;
    const tiles = tilesOf(room);
    // A player steps out of a telegraphed circle on the ground (mortar shells,
    // blasts): standing still in one is how a whole stack dies at once.
    {
      for (const { state: d } of (room['content'] as ContentDirector).dangerStates()) {
        if (d.armLeft <= 0 || !dangerContains(d, pos.x, pos.y)) continue;
        const ox = pos.x - d.position.x;
        const oy = pos.y - d.position.y;
        const len = Math.hypot(ox, oy);
        input.dx = len > 0.01 ? ox / len : 1;
        input.dy = len > 0.01 ? oy / len : 0;
        return;
      }
    }
    // Son nefes: a fallen friend bleeds out, so a real player picks them up as
    // soon as nothing is swinging close by (deaths are not free respawns any more).
    if (this.mode === 'clear') {
      let threatened = false;
      for (const m of monstersOf(room).values()) {
        if (m.state.alive && dist(m.state.position, pos) < 3.5) { threatened = true; break; }
      }
      if (!threatened) {
        let downed: Player | null = null;
        let downedD = 9;
        for (const p of playersOf(room).values()) {
          if (p === me || !p.canBeRevived()) continue;
          const d = dist(p.state.position, pos);
          if (d < downedD && sightLine(tiles, pos, p.state.position)) { downedD = d; downed = p; }
        }
        if (downed) {
          if (downedD > 1.2) {
            input.dx = (downed.state.position.x - pos.x) / downedD;
            input.dy = (downed.state.position.y - pos.y) / downedD;
          } else {
            input.interactHeld = true;
          }
          return;
        }
      }
    }
    const reach = CLASS_STATS[me.state.class].attackRange;
    let nearest: Monster | null = null;
    let nearestD = Infinity;
    for (const m of monstersOf(room).values()) {
      if (!m.state.alive) continue;
      const d = dist(m.state.position, pos);
      // Close only counts with a clear line: turning back for something behind a
      // wall and then forward again for the next room is a loop with no exit.
      const awake = m.state.targetPlayerId !== null || (d < 5 && sightLine(tiles, pos, m.state.position));
      if (awake && d < 10 && d < nearestD) { nearestD = d; nearest = m; }
    }

    // Once something has noticed the party, go and get it, however far round the
    // way in is: turning back each time its attention lapses is a loop (a monster
    // hears through walls, the walk to it leaves its hearing, repeat).
    // …and one thing at a time: "whichever is nearest as the crow flies" changes
    // with every step when two of them are behind different walls.
    const committed = this.foe && this.foe.state.alive && (room['tick'] as number) < this.foeUntil;
    if (committed && this.foe && (!nearest || nearestD > 2.5)) {
      nearest = this.foe;
      nearestD = dist(nearest.state.position, pos);
    } else if (nearest && nearest !== this.foe) {
      this.foe = nearest;
      this.foeUntil = (room['tick'] as number) + 30 * TICK_RATE;
    }
    if (!nearest) {
      // Nothing is coming: finish whatever is left in the room being fought.
      for (const r of roomsOf(room)) {
        if (r.cleared || !r.locked) continue;
        // A boss room is sealed (locked) from the start; it is a goal only once opened.
        if (r.isBossRoom && !(room['bossRoomOpened'] as boolean)) continue;
        for (const id of r.monsterIds) {
          const m = monstersOf(room).get(id);
          if (!m || !m.state.alive) continue;
          const d = dist(m.state.position, pos);
          if (d < nearestD) { nearestD = d; nearest = m; }
        }
      }
    }

    let step: { x: number; y: number } | null = null;
    if (nearest) {
      // Walk right up to something that has not noticed anyone: a shot from the
      // doorway at full range does not always reach it.
      const asleep = nearest.state.targetPlayerId === null;
      const stand = reach <= 2 ? nearest.getRadius() + 0.8 : asleep ? 2.5 : reach - 1;
      if (nearestD > stand || !sightLine(tiles, pos, nearest.state.position)) step = bfsStep(tiles, pos, [nearest.state.position]);
      input.aimAngle = Math.atan2(nearest.state.position.y - pos.y, nearest.state.position.x - pos.x);
      room.handleAttack(HUMAN);
      if (room['tick'] % 30 === 0) room.handleAbility(HUMAN);
      if (room['tick'] % 50 === 25) room.handleSkill2(HUMAN);
      if (room['tick'] % 60 === 40) room.handleUltimate(HUMAN);
    } else {
      const goals: Array<{ x: number; y: number }> = [];
      const rooms = roomsOf(room);
      const restCleared = rooms.every((r) => r.cleared || r.isStartRoom || r.isBossRoom);
      for (const r of rooms) {
        if (r.cleared || r.isStartRoom) continue;
        if (r.isBossRoom && !restCleared) continue;
        goals.push({ x: r.centerX + 0.5, y: r.centerY + 0.5 });
        // The centre of a shaped room can be a pillar: whatever lives there is a goal too.
        for (const id of r.monsterIds) {
          const m = monstersOf(room).get(id);
          if (m?.state.alive) goals.push(m.state.position);
        }
      }
      if (goals.length === 0 && this.useStairs) {
        for (let y = 0; y < tiles.length; y++) {
          const x = tiles[y].indexOf('stairs');
          if (x >= 0) goals.push({ x: x + 0.5, y: y + 0.5 });
        }
        if (goals.length > 0 && dist(goals[0], pos) < 1.2) room.handleInteract(HUMAN);
      }
      if (goals.length > 0) step = bfsStep(tiles, pos, goals);
    }

    // Steering by tile centres can pin a body on a pillar corner: shove off.
    if (Math.hypot(pos.x - this.stuckAt.x, pos.y - this.stuckAt.y) > 0.15) {
      this.stuckAt = { x: pos.x, y: pos.y };
      this.stuckTicks = 0;
    } else if (step && ++this.stuckTicks > 10) {
      const a = Math.random() * Math.PI * 2;
      this.shakeDir = { x: Math.cos(a), y: Math.sin(a) };
      this.shake = 8;
      this.stuckTicks = 0;
    }
    if (this.shake > 0) { this.shake -= 1; step = this.shakeDir; }
    if (step) { input.dx = step.x; input.dy = step.y; }
  }

  /** Level-up and relic cards: the stand-in human picks like a bot would. */
  private pickTalents(): void {
    const relics = this.room['relics'] as RelicEffects;
    for (let guard = 0; guard < 8; guard++) {
      const offer = relics.activeOffer(this.player);
      if (!offer) return;
      const pick = botPickCard(this.player, offer.cards, relics.relicsOf(this.player));
      if (!pick || !this.room.handlePickCard(HUMAN, pick)) return;
    }
  }

  private pickBlessing(): void {
    const data = (this.room['runData'] as Map<Player, { offer: BlessingId[] | null }>).get(this.player);
    if (!data?.offer) return;
    const pick = botPickBlessing(this.player, data.offer) ?? data.offer[0];
    this.room.handleSelectBlessing(HUMAN, pick);
  }

  /** Spend like a player would, then leave the shop. */
  shop(): void {
    const list: string[] = [];
    botShoppingList(this.player, this.room['shopStock'], list);
    for (const id of list) this.room.handleBuyItem(HUMAN, id);
    this.room.handleShopDone(HUMAN);
  }
}

type RunResult = {
  /** [bot-tech] Bot projectiles that left as a technique (Sıçrama Atışı, Arkan Mızrağı). */
  botLeap: number;
  botLance: number;
  floorsCleared: number;
  reachedFloor: number;
  outcome: 'cleared' | 'defeat' | 'timeout';
  ticks: number;
  humanDamage: number;
  botDamage: number[];
  humanDeaths: number;
  botDeaths: number;
  lavaTicks: number;
  botOpenedRoom: number;
  stairsByBot: number;
  /** Party's mean level and relic count on arriving at each floor (index = floor). */
  levelAt: number[];
  relicsAt: number[];
  /** Bot classes, in join order (matches botDamage). */
  botClasses: PlayerClass[];
  /**
   * Deepest HP dip per floor (index = floor): 1 - lowest hp / max hp, for the
   * human and for the hardest-hit member of the party (a down counts as 1).
   */
  humanDip: number[];
  partyDip: number[];
  /**
   * Each member's deepest dip over the ordinary rooms of floors 1-2 (boss and
   * Bekçi fights left out — check:bossfight has those), in join order.
   */
  memberDip12: number[];
};

/**
 * Play from floor 1 until `floors` floors are behind the party, everyone is
 * down, or the clock runs out. The human leads; the bots do what bots do.
 */
function playFloors(room: GameRoom, floors: number, maxTicks: number): RunResult {
  const human = new Human(room);
  const startFloor = floorOf(room);
  const result: RunResult = {
    botLeap: 0, botLance: 0,
    floorsCleared: 0, reachedFloor: startFloor, outcome: 'timeout', ticks: 0,
    humanDamage: 0, botDamage: [], humanDeaths: 0, botDeaths: 0, lavaTicks: 0,
    botOpenedRoom: 0, stairsByBot: 0, levelAt: [], relicsAt: [], botClasses: [],
    humanDip: [], partyDip: [], memberDip12: [],
  };
  const dip12 = new Map<Player, number>();
  const noteFloor = (): void => {
    const f = floorOf(room);
    if (result.levelAt[f] !== undefined) return;
    const ps = [...playersOf(room).values()];
    const fx = room['relics'] as RelicEffects;
    result.levelAt[f] = ps.reduce((a, p) => a + p.state.level, 0) / ps.length;
    result.relicsAt[f] = ps.reduce((a, p) => a + fx.relicsOf(p).length, 0) / ps.length;
  };
  const humanRooms = room['humanRooms'] as Set<number>;
  const seenTech = new Set<string>();
  for (let t = 0; t < maxTicks; t++) {
    const phase = room.getPhase();
    if (phase === 'defeat') { result.outcome = 'defeat'; break; }
    if (phase === 'victory') { result.outcome = 'cleared'; break; }
    if (phase === 'shopping') {
      result.floorsCleared = floorOf(room) - startFloor;
      if (result.floorsCleared >= floors) { result.outcome = 'cleared'; break; }
      human.shop();
      continue;
    }
    noteFloor();
    human.step();
    if (process.env.BOT_TRACE && t % Number(process.env.BOT_TRACE) === 0) {
      const ps = [...playersOf(room).values()].map((p) => `${p.state.class.slice(0, 3)}${p.state.alive ? '' : '†'} ${Math.round(p.state.hp)} @${p.state.position.x.toFixed(0)},${p.state.position.y.toFixed(0)}`).join(' | ');
      let awake = 0; let alive = 0;
      for (const m of monstersOf(room).values()) if (m.state.alive) { alive++; if (m.state.targetPlayerId) awake++; }
      console.log(`    [trace] ${(t / TICK_RATE).toFixed(0)}s f${floorOf(room)} ${ps} · monsters ${awake}/${alive} awake · ${[...botsOf(room).values()].map((b) => b.doing).join(",")}`);
    }
    const floorBefore = floorOf(room);
    const pressed = !!inputsOf(room).get(HUMAN)?.interact;
    tick(room);
    result.ticks++;
    for (const pr of (room['projectiles'] as Map<string, { state: { id: string; ownerId: string; tech?: string } }>).values()) {
      const tech = pr.state.tech;
      if ((tech !== 'leap_shot' && tech !== 'lance') || seenTech.has(pr.state.id) || !pr.state.ownerId.startsWith('bot_')) continue;
      seenTech.add(pr.state.id);
      if (tech === 'leap_shot') result.botLeap++; else result.botLance++;
    }
    let bossFight = false;
    if (floorBefore <= 2) for (const m of monstersOf(room).values()) if (m.state.alive && m.state.targetPlayerId && isBossMonster(m.state.type)) { bossFight = true; break; }
    for (const p of playersOf(room).values()) {
      const dip = p.state.alive ? 1 - p.state.hp / Math.max(1, p.state.maxHp) : 1;
      if (dip > (result.partyDip[floorBefore] ?? 0)) result.partyDip[floorBefore] = dip;
      if (!p.state.isBot && dip > (result.humanDip[floorBefore] ?? 0)) result.humanDip[floorBefore] = dip;
      if (floorBefore <= 2 && !bossFight && dip > (dip12.get(p) ?? 0)) dip12.set(p, dip);
    }
    if (floorOf(room) !== floorBefore && !pressed && !roomsOf(room).some((r) => r.isBossRoom)) {
      // The floor changed on a tick the human did not press interact (and it was
      // not a boss kill, which advances by itself): a bot took the stairs.
      result.stairsByBot++;
    }
    // A bot standing in an uncleared combat room no human has entered is a bot
    // that went ahead on its own. A knockback that throws it in from the doorway
    // is not its choice; it must walk back out once the knockback ends.
    if (t % 5 === 0) {
      const grid = room['tileRoomGrid'] as Int16Array[];
      for (const bot of botsOf(room).values()) {
        const p = bot.player.state;
        if (!p.alive || p.knockbackTicks > 0) continue;
        const rid = grid[Math.floor(p.position.y)]?.[Math.floor(p.position.x)] ?? -1;
        if (rid < 0) continue;
        const r = roomsOf(room)[rid];
        // The room's rim (door and wall row) counts for the room in the tile grid;
        // a bot holding a doorway has not gone ahead, so only the inside counts.
        const inside = r && p.position.x >= r.x + 1 && p.position.x < r.x + r.width - 1
          && p.position.y >= r.y + 1 && p.position.y < r.y + r.height - 1;
        if (r && inside && !r.cleared && !r.isStartRoom && r.monsterIds.length > 0 && !humanRooms.has(rid)) {
          result.botOpenedRoom++;
          if (process.env.BOT_DEBUG) console.log(`    [debug] ${p.class} bot inside unopened room ${rid} (${r.category}) at ${p.position.x.toFixed(1)},${p.position.y.toFixed(1)} t=${t} kb=${p.knockbackTicks} floor ${floorOf(room)}`);
        }
      }
    }
  }
  result.reachedFloor = floorOf(room);
  if (process.env.BOT_DEBUG && result.outcome !== 'cleared') {
    // Where a run got stuck: enough to see whether it was the human or the bots.
    console.log(`    [debug] floor ${floorOf(room)} phase ${room.getPhase()} outcome ${result.outcome}`);
    for (const r of roomsOf(room)) console.log(`    [debug] room ${r.id} ${r.category} boss=${r.isBossRoom} cleared=${r.cleared} locked=${r.locked} monsters=${r.monsterIds.length} waves=${r.wavesRemaining} at ${r.centerX},${r.centerY}`);
    for (const p of playersOf(room).values()) console.log(`    [debug] ${p.state.isBot ? 'bot  ' : 'human'} ${p.state.class} alive=${p.state.alive} hp=${Math.round(p.state.hp)}/${p.state.maxHp} at ${p.state.position.x.toFixed(1)},${p.state.position.y.toFixed(1)} tile=${tilesOf(room)[Math.floor(p.state.position.y)]?.[Math.floor(p.state.position.x)]}`);
    {
      const hp = playersOf(room).get(HUMAN)!;
      human.step();
      for (let k = 0; k < 6; k++) {
        human.step();
        const inp = inputsOf(room).get(HUMAN)!;
        tick(room);
        console.log(`    [debug] human step ${k}: input ${inp.dx.toFixed(2)},${inp.dy.toFixed(2)} attack=${inp.attack} → ${hp.state.position.x.toFixed(2)},${hp.state.position.y.toFixed(2)}`);
      }
      const hx = Math.floor(hp.state.position.x); const hy = Math.floor(hp.state.position.y);
      for (let y = hy - 4; y <= hy + 4; y++) console.log('    [debug] ' + tilesOf(room)[y]?.slice(Math.max(0, hx - 8), hx + 9).map((t) => t[0] === 'd' ? (t === 'door' ? 'D' : t === 'door_locked' ? 'L' : 'S') : t === 'floor' ? '.' : t === 'wall' ? '#' : t[0]).join(''));
    }
    for (const b of botsOf(room).values()) {
      const q = b.player.state.position;
      const target = b.currentTarget;
      console.log(`    [debug] ${b.player.state.class} bot is doing "${b.doing}"${target ? ` on ${target.state.type} at ${target.state.position.x.toFixed(1)},${target.state.position.y.toFixed(1)} (room ${target.roomId})` : ''}; input ${JSON.stringify(inputsOf(room).get(b.player.state.id))}`);
      const bx = Math.floor(q.x); const by = Math.floor(q.y);
      const grid = room['tileRoomGrid'] as Int16Array[];
      const blocked = (room['botWorld'] as { roomBlocked: Uint8Array }).roomBlocked;
      for (let y = by - 6; y <= by + 10; y++) console.log('    [debug] ' + (tilesOf(room)[y] ?? []).slice(Math.max(0, bx - 12), bx + 13).map((t, i) => { const x = Math.max(0, bx - 12) + i; if (x === bx && y === by) return '@'; const rid = grid[y]?.[x] ?? -1; return t === 'floor' ? (rid >= 0 && blocked[rid] ? 'x' : '.') : t === 'wall' ? '#' : t === 'door' ? 'D' : t === 'door_locked' ? 'L' : t === 'door_sealed' ? 'S' : t[0]; }).join(''));
      break;
    }
    for (const m of monstersOf(room).values()) if (m.state.alive) console.log(`    [debug] monster ${m.state.type} hp=${Math.round(m.state.hp)}/${m.state.maxHp} at ${m.state.position.x.toFixed(1)},${m.state.position.y.toFixed(1)} target=${m.state.targetPlayerId}`);
  }
  if (result.outcome === 'timeout' && room.getPhase() === 'shopping') {
    result.floorsCleared = floorOf(room) - startFloor;
    if (result.floorsCleared >= floors) result.outcome = 'cleared';
  }
  const me = human.player;
  for (const p of playersOf(room).values()) result.memberDip12.push(dip12.get(p) ?? 0);
  result.humanDamage = me.state.totalDamageDealt;
  result.humanDeaths = me.totalDeaths;
  for (const bot of botsOf(room).values()) {
    result.botDamage.push(bot.player.state.totalDamageDealt);
    result.botClasses.push(bot.player.state.class);
    result.botDeaths += bot.player.totalDeaths;
    result.lavaTicks += bot.stats.lavaTicks;
  }
  room.destroy();
  if (room['shopTimeout']) clearTimeout(room['shopTimeout'] as ReturnType<typeof setTimeout>);
  return result;
}

// ===========================================================================
section('Shared bot data');
{
  check('names: enough for a full room, all different', BOT_NAMES.length >= MAX_BOTS && new Set(BOT_NAMES).size === BOT_NAMES.length);
  check('at most three bots: one slot is always a human', MAX_BOTS === MAX_PLAYERS - 1);
  check('role fill: front line, then healer, then range', pickBotClass([]) === 'warrior' && pickBotClass(['warrior']) === 'healer' && pickBotClass(['warrior', 'healer']) === 'archer');
  check('role fill skips what the party has', pickBotClass(['mage', 'healer']) === 'warrior' && pickBotClass(['warrior', 'healer', 'archer']) === 'mage');
  check('bot ids are recognisable', isBotId('bot_abc') && !isBotId('human'));
}

// ===========================================================================
section('Lobby');
{
  let closed = 0;
  const room = new GameRoom(io, 'LOBY', () => { closed++; });
  const host = socket('host');
  room.addPlayer(host, 'Ahmet');
  check('a lone human cannot start', room.startClassSelect('host') === false);
  broadcasts = [];
  const b1 = room.addBot('host');
  const joined = broadcasts.filter((b) => b.event === 'room:player_joined').map((b) => (b.data as { player: { id: string; isBot?: boolean; name: string } }).player);
  check('host adds a bot', !!b1 && isBotId(b1) && room.getPlayerCount() === 2);
  check('everyone is told, with isBot set', joined.length === 1 && joined[0].isBot === true && BOT_NAMES.includes(joined[0].name));
  check('PlayerState carries isBot', room.getAllPlayers()[b1]?.isBot === true && room.getAllPlayers().host.isBot !== true);
  check('a stranger cannot add a bot', room.addBot('nobody') === '' && room.getPlayerCount() === 2);
  const b2 = room.addBot('host', 'mage');
  const b3 = room.addBot('host');
  check('up to three bots', !!b2 && !!b3 && room.getPlayerCount() === MAX_PLAYERS && room.getBotCount() === MAX_BOTS);
  check('never a fourth', room.addBot('host') === '' && room.getBotCount() === MAX_BOTS);
  const names = Object.values(room.getAllPlayers()).map((p) => p.name);
  check('names are unique', new Set(names).size === names.length, names.join(', '));
  check('host-picked class is kept', room.getAllPlayers()[b2].class === 'mage');
  check('only the host removes', room.removeBot('nobody', b3) === false && room.removeBot('host', b3) === true && room.getBotCount() === 2);
  check('removing a human id does nothing', room.removeBot('host', 'host') === false);
  room.addBot('host');

  // A friend outranks a bot.
  const friend = socket('friend');
  const friendId = room.addPlayer(friend, 'Zeynep');
  check('a friend joining a full room takes a bot slot', friendId === 'friend' && room.getPlayerCount() === MAX_PLAYERS && room.getBotCount() === 2);
  room.removePlayer('friend');
  check('friend leaving keeps the room', closed === 0 && room.getPlayerCount() === 3);

  check('one human + bots can start', room.startClassSelect('host') === true && room.getPhase() === 'class_select');
  // Looks (shared/cosmetics.ts): another class's id or garbage is dropped, a look of the class sticks.
  room.handleClassSelect('host', 'warrior', undefined, 'mage_star');
  check('a look of another class is refused', playersOf(room).get('host')?.state.cosmetic === undefined);
  room.handleClassSelect('host', 'warrior', undefined, { evil: true });
  check('a malformed look is refused', playersOf(room).get('host')?.state.cosmetic === undefined);
  room.handleClassSelect('host', 'warrior', undefined, 'warrior_gold');
  check('a look of the chosen class is kept and broadcast', playersOf(room).get('host')?.getState().cosmetic === 'warrior_gold');
  room.handleReady('host');
  check('bots are ready on their own: the run starts on the human', room.getPhase() === 'playing');
  check('auto bots wear a look of their own class', [...playersOf(room).values()].filter((p) => p.state.isBot)
    .every((p) => p.state.cosmetic === undefined || p.state.cosmetic.startsWith(`${p.state.class}_`)));
  const classes = [...playersOf(room).values()].map((p) => p.state.class);
  check('auto bots fill around the human and the picked bot', classes.includes('healer') && classes.includes('mage') && classes.filter((c) => c === 'warrior').length === 1, classes.join(', '));
  check('player-count scaling counts bots', (room['playerCount'] as number) === 3);
  check('bots cannot be added once the run is on', room.addBot('host') === '');

  // Human drops mid-run: the room waits (frozen), then closes.
  const before = room['tick'] as number;
  room.removePlayer('host');
  tick(room, 20);
  check('with the human gone the run is paused', (room['tick'] as number) === before);
  check('…and the room is still held for a reconnect', closed === 0);
  const back = socket('host2');
  check('the human can come back into a full room', room.addPlayer(back, 'Ahmet') === 'host2' && room.getHostId() === 'host2');
  tick(room, 5);
  check('…and the run resumes', (room['tick'] as number) === before + 5);
  room.removePlayer('host2');
  for (const dc of (room['disconnectedPlayers'] as Map<string, { timeout: ReturnType<typeof setTimeout> }>).values()) clearTimeout(dc.timeout);
  (room['disconnectedPlayers'] as Map<string, unknown>).clear();
  room['finalizeRemovePlayer']('host2');
  check('reconnect window over: room closes, bots do not keep it alive', closed === 1 && room.getPlayerCount() === 0 && room.getBotCount() === 0);
  room.destroy();
}
{
  let closed = 0;
  const room = new GameRoom(io, 'LOB2', () => { closed++; });
  room.addPlayer(socket('host'), 'Ahmet');
  room.addBot('host');
  room.addBot('host');
  room.removePlayer('host');
  check('lobby: the human leaves, the room closes at once', closed === 1 && room.getPlayerCount() === 0);
}
{
  // Solo with company.
  const room = new GameRoom(io, 'SOLO', () => {});
  room.isSolo = true;
  room.addPlayer(socket(HUMAN), 'Ahmet');
  room.skipToClassSelect();
  const id = room.addBot(HUMAN);
  check('solo + a bot is a co-op room', !!id && !soloOf(room));
  room.removeBot(HUMAN, id);
  check('removing the last bot makes it solo again', soloOf(room));
  room.addBot(HUMAN);
  room.addBot(HUMAN);
  room.handleClassSelect(HUMAN, 'mage');
  room.handleReady(HUMAN);
  const classes = [...playersOf(room).values()].map((p) => p.state.class);
  check('solo + 2 bots starts on the player\'s ready', room.getPhase() === 'playing' && playersOf(room).size === 3);
  check('…with a front line and a healer beside the mage', classes.join() === 'mage,warrior,healer', classes.join());
  check('…and no solo lives: co-op revive rules', playersOf(room).get(HUMAN)!.isSolo === false);
  room.destroy();
}

// ===========================================================================
section('Following');
{
  reseed(1);
  const room = startRun('warrior', [undefined, undefined, undefined]);
  arena(room, (tiles) => {
    // A wall across the hall with one gap: the bots have to path, not just steer.
    for (let x = 1; x < 27; x++) if (x < 20 || x > 21) tiles[14][x] = 'wall';
  });
  const me = playersOf(room).get(HUMAN)!;
  place(me, 4.5, 5.5);
  let i = 0;
  for (const bot of botsOf(room).values()) place(bot.player, 4.5 + i++, 22.5);
  const human = new Human(room);
  human.mode = 'hold';
  for (let t = 0; t < 400; t++) { human.step(); tick(room); }
  const far = [...botsOf(room).values()].map((b) => dist(b.player.state.position, me.state.position));
  check('bots walk round a wall to reach the human', far.every((d) => d < 4.5), far.map((d) => d.toFixed(1)).join(', '));
  const spots = [...botsOf(room).values()].map((b) => b.player.state.position);
  check('…and do not stand on top of each other', dist(spots[0], spots[1]) > 0.5 && dist(spots[1], spots[2]) > 0.5 && dist(spots[0], spots[2]) > 0.5);

  // Human walks off: bots keep up.
  const input = inputsOf(room).get(HUMAN)!;
  let worst = 0;
  for (let t = 0; t < 200; t++) {
    input.dx = 1; input.dy = 0;
    tick(room);
    for (const b of botsOf(room).values()) worst = Math.max(worst, dist(b.player.state.position, me.state.position));
  }
  check('bots keep up with a walking human', worst < 7, `furthest ${worst.toFixed(1)} tiles`);
  room.destroy();
}

// ===========================================================================
section('Dodging telegraphs');
{
  /** One bot, one unkillable monster hitting it for a minute: how many swings land? */
  const duel = (botClass: PlayerClass, monsterType: MonsterType, seed: number): { attacks: number; hits: number; dealt: number } => {
    reseed(seed);
    const room = startRun('healer', [botClass]);
    arena(room);
    const me = playersOf(room).get(HUMAN)!;
    const bot = [...botsOf(room).values()][0];
    place(me, 22.5, 22.5);
    place(bot.player, 10.5, 10.5);
    const m = spawn(room, monsterType, 12.5, 10.5, 1e9);
    const human = new Human(room);
    human.mode = 'hold';
    let attacks = 0;
    let hits = 0;
    let prevPhase = m.state.attackPhase;
    let aimedAtBot = false;
    for (let t = 0; t < 60 * TICK_RATE; t++) {
      heal(bot.player);
      heal(me);
      bot.player.state.mana = bot.player.state.maxMana; // the question is reading the attack, not the mana bar
      // Keep the fight on the bot.
      m.addThreat(bot.player.state.id, 50);
      const taken = bot.player.damageTakenTotal;
      human.step();
      tick(room);
      if (m.state.attackPhase === 'windup' && prevPhase !== 'windup') aimedAtBot = m.pendingAttackTargetId === bot.player.state.id;
      if (prevPhase === 'windup' && m.state.attackPhase !== 'windup' && aimedAtBot) {
        attacks++;
        if (bot.player.damageTakenTotal > taken) hits++;
      }
      prevPhase = m.state.attackPhase;
    }
    const dealt = bot.player.state.totalDamageDealt;
    room.destroy();
    return { attacks, hits, dealt };
  };
  const cases: Array<[PlayerClass, MonsterType, string]> = [
    ['warrior', 'skeleton', 'cone swing (0.4s wind-up)'],
    ['warrior', 'dark_knight', 'heavy circle (0.65s wind-up)'],
    ['rogue', 'goblin', 'cone swing, rogue'],
  ];
  let seed = 10;
  for (const [cls, type, label] of cases) {
    const r = duel(cls, type, seed++);
    const dodged = r.attacks - r.hits;
    check(`${cls} vs ${type}: ${label} — avoided more often than not`, r.attacks >= 8 && dodged > r.hits, `${dodged}/${r.attacks} avoided (${pct(dodged / Math.max(1, r.attacks))}), ${Math.round(r.dealt / 60)} damage a second meanwhile`);
  }

  // A boss slam: everyone inside the circle is hit, whoever it was aimed at.
  {
    reseed(20);
    const room = startRun('healer', ['warrior', 'rogue', 'archer']);
    arena(room);
    const me = playersOf(room).get(HUMAN)!;
    place(me, 23.5, 23.5);
    const bots = [...botsOf(room).values()];
    bots.forEach((b, i) => place(b.player, 10.5 + i, 9.5));
    const boss = spawn(room, 'boss_forge_guardian', 11.5, 11.5, 1e9);
    const human = new Human(room);
    human.mode = 'hold';
    let slams = 0;
    let caught = 0;
    let inside = 0;
    let wasCasting = false;
    const hpBefore = new Map<Player, number>();
    for (let t = 0; t < 90 * TICK_RATE; t++) {
      for (const b of bots) { heal(b.player); b.player.state.mana = b.player.state.maxMana; }
      heal(me);
      const casting = boss.pendingAoe !== null;
      if (casting && !wasCasting) {
        slams++;
        for (const b of bots) {
          if (dist(b.player.state.position, boss.state.position) <= boss.pendingAoe!.radius) inside++;
        }
      }
      for (const b of bots) hpBefore.set(b.player, b.player.damageTakenTotal);
      const resolving = casting && boss.pendingAoe!.ticksLeft <= 1;
      human.step();
      tick(room);
      if (resolving) for (const b of bots) if (b.player.damageTakenTotal > (hpBefore.get(b.player) ?? 0)) caught++;
      wasCasting = casting;
    }
    check('boss slam: bots standing in the circle get out of it', slams >= 3 && inside >= 3 && caught < inside / 2, `${slams} slams, ${inside} bots inside at the start, ${caught} caught (${pct(1 - caught / Math.max(1, inside))} avoided)`);
    room.destroy();
  }

  // A caster's aimed shot. Four seeds pooled, 8 shots a seed on average (10 Ara 2026): one alone swings between 6 and 9 a minute.
  {
    let shots = 0;
    let hits = 0;
    const SEEDS = [30, 31, 32, 33];
    for (const seed of SEEDS) {
      reseed(seed);
      const room = startRun('healer', ['archer']);
      arena(room);
      const me = playersOf(room).get(HUMAN)!;
      const bot = [...botsOf(room).values()][0];
      place(me, 23.5, 23.5);
      place(bot.player, 8.5, 10.5);
      const m = spawn(room, 'gargoyle', 13.5, 10.5, 1e9);
      const human = new Human(room);
      human.mode = 'hold';
      for (let t = 0; t < 60 * TICK_RATE; t++) {
        heal(bot.player);
        heal(me);
        bot.player.state.mana = bot.player.state.maxMana;
        m.addThreat(bot.player.state.id, 50);
        const taken = bot.player.damageTakenTotal;
        human.step();
        tick(room);
        if (m.pendingProjectile) shots++;
        if (bot.player.damageTakenTotal > taken) hits++;
      }
      room.destroy();
    }
    check('caster bolts: most of them miss the bot', shots >= 8 * SEEDS.length && hits < shots / 2, `${shots - hits}/${shots} avoided`);
  }
}

// ===========================================================================
section('Fighting in a crowd');
{
  /** One bot in the middle of a pack that only wants it: does it still fight, and does it live? */
  const crowd = (botClass: PlayerClass, seed: number): { dps: number; deaths: number; hitsTaken: number } => {
    reseed(seed);
    const room = startRun('healer', [botClass]);
    arena(room);
    const me = playersOf(room).get(HUMAN)!;
    const bot = [...botsOf(room).values()][0];
    place(me, 24.5, 24.5);
    place(bot.player, 12.5, 12.5);
    const pack: Monster[] = [];
    const types: MonsterType[] = ['rat', 'rat', 'slime', 'bat', 'skeleton', 'goblin'];
    types.forEach((type, i) => pack.push(spawn(room, type, 9.5 + i * 1.2, 9.5, 1e9)));
    const human = new Human(room);
    human.mode = 'hold';
    const secs = 45;
    for (let t = 0; t < secs * TICK_RATE; t++) {
      for (const m of pack) m.addThreat(bot.player.state.id, 50);
      heal(me);
      if (!bot.player.state.alive) { heal(bot.player); place(bot.player, 12.5, 12.5); }
      human.step();
      tick(room);
    }
    const out = { dps: bot.player.state.totalDamageDealt / secs, deaths: bot.player.totalDeaths, hitsTaken: bot.player.damageTakenTotal };
    room.destroy();
    return out;
  };
  const basic: Record<string, number> = {};
  for (const cls of ['warrior', 'rogue', 'archer', 'mage', 'alchemist'] as PlayerClass[]) {
    basic[cls] = CLASS_STATS[cls].attack / (CLASS_STATS[cls].attackCooldown / 1000);
  }
  let seed = 35;
  for (const cls of ['warrior', 'rogue', 'archer', 'mage', 'alchemist'] as PlayerClass[]) {
    const r = crowd(cls, seed++);
    check(`${cls} with six monsters on it keeps fighting`, r.dps > basic[cls] * 0.25, `${Math.round(r.dps)} damage a second (plain attack on one target: ${Math.round(basic[cls])}), went down ${r.deaths}×`);
  }
}

// ===========================================================================
section('Healing and reviving');
{
  reseed(40);
  const room = startRun('warrior', ['healer']);
  arena(room);
  const me = playersOf(room).get(HUMAN)!;
  const bot = [...botsOf(room).values()][0];
  place(me, 10.5, 10.5);
  place(bot.player, 13.5, 10.5);
  me.state.hp = Math.floor(me.state.maxHp * 0.35);
  const hurt = me.state.hp;
  const human = new Human(room);
  human.mode = 'hold';
  for (let t = 0; t < 4 * TICK_RATE; t++) { human.step(); tick(room); }
  check('healer bot heals a wounded human', me.state.hp > hurt + 15, `${hurt} → ${Math.round(me.state.hp)} HP`);

  // In a fight: the lowest ally gets the ward, and the healer still heals.
  const m = spawn(room, 'skeleton', 9.5, 10.5, 1e9);
  let warded = false;
  let lowest = 1;
  for (let t = 0; t < 30 * TICK_RATE; t++) {
    m.addThreat(HUMAN, 100);
    if (t === 5) me.state.hp = Math.floor(me.state.maxHp * 0.3);
    human.step();
    tick(room);
    if (me.getBarrierHp() > 0) warded = true;
    lowest = Math.min(lowest, me.state.hp / me.state.maxHp);
    heal(bot.player);
  }
  check('…and shields them when it gets close', warded);
  check('…and keeps a human who stands in melee alive for 30s', me.state.alive, `lowest ${pct(lowest)}`);
  room.destroy();
}
{
  reseed(41);
  const room = startRun('mage', ['warrior', 'archer']);
  arena(room);
  const me = playersOf(room).get(HUMAN)!;
  const bots = [...botsOf(room).values()];
  place(me, 10.5, 10.5);
  place(bots[0].player, 13.5, 10.5);
  place(bots[1].player, 15.5, 12.5);
  me.setSpawnPosition({ x: 24.5, y: 24.5 });
  const human = new Human(room);
  human.mode = 'hold';
  tick(room, 5);
  me.takeDamage(1e6);
  const fellAt = { x: me.state.position.x, y: me.state.position.y };
  let ticks = 0;
  while (!me.state.alive && ticks < 5 * TICK_RATE) { human.step(); tick(room); ticks++; }
  const revives = [...(room['runData'] as Map<Player, { revives: number }>).entries()].filter(([p]) => p.state.isBot).reduce((n, [, d]) => n + d.revives, 0);
  check('a bot revives a downed human', me.state.alive && revives === 1 && dist(me.state.position, fellAt) < 1, `${(ticks / TICK_RATE).toFixed(1)}s`);
  check('…before the 5s respawn would have', ticks < 4.5 * TICK_RATE);

  // Bots revive each other too.
  bots[1].player.takeDamage(1e6);
  ticks = 0;
  while (!bots[1].player.state.alive && ticks < 5 * TICK_RATE) { human.step(); tick(room); ticks++; }
  check('bots revive each other', bots[1].player.state.alive && ticks < 4.5 * TICK_RATE, `${(ticks / TICK_RATE).toFixed(1)}s`);
  room.destroy();
}

// ===========================================================================
section('Lava');
{
  reseed(50);
  const room = startRun('warrior', [undefined, undefined, undefined]);
  arena(room, (tiles) => {
    // A river of lava between the bots and the human, with a two-tile ford.
    for (let x = 1; x < 27; x++) if (x !== 5 && x !== 6) { tiles[13][x] = 'lava'; tiles[14][x] = 'lava'; }
    // …and a pool right where the human will stand, to tempt a straight line.
    for (let y = 4; y < 8; y++) for (let x = 16; x < 20; x++) tiles[y][x] = 'lava';
  });
  const me = playersOf(room).get(HUMAN)!;
  place(me, 20.5, 5.5);
  let i = 0;
  for (const bot of botsOf(room).values()) place(bot.player, 18.5 + i++, 22.5);
  const human = new Human(room);
  human.mode = 'hold';
  for (let t = 0; t < 500; t++) {
    human.step(); tick(room);
    if (process.env.BOT_DEBUG) for (const b of botsOf(room).values()) { const q = b.player.state.position; if (tilesOf(room)[Math.floor(q.y)][Math.floor(q.x)] === 'lava') console.log('    [debug] lava', t, b.player.state.class, q.x.toFixed(2), q.y.toFixed(2), JSON.stringify(inputsOf(room).get(b.player.state.id))); }
  }
  const bots = [...botsOf(room).values()];
  const lava = bots.reduce((n, b) => n + b.stats.lavaTicks, 0);
  const far = bots.map((b) => dist(b.player.state.position, me.state.position));
  check('bots cross at the ford, not through the lava', lava === 0, `${lava} ticks in lava`);
  check('…and still reach the human', far.every((d) => d < 5), far.map((d) => d.toFixed(1)).join(', '));

  // Fighting next to a pool: still no lava.
  const m = spawn(room, 'dark_knight', 21.5, 8.5, 4000);
  for (let t = 0; t < 20 * TICK_RATE; t++) {
    m.addThreat(bots[t % 3].player.state.id, 30);
    for (const b of bots) heal(b.player);
    heal(me);
    human.step();
    tick(room);
  }
  const lavaFight = bots.reduce((n, b) => n + b.stats.lavaTicks, 0);
  check('a fight beside a lava pool: bots stay out of it', lavaFight <= 10, `${lavaFight} ticks in lava (knockback only)`);
  room.destroy();
}

// ===========================================================================
section('Loot manners');
{
  reseed(60);
  const room = startRun('warrior', [undefined, undefined]);
  arena(room);
  const me = playersOf(room).get(HUMAN)!;
  const bots = [...botsOf(room).values()];
  // Out of the human's loot magnet (LOOT_MAGNET.radius 2.4): this is about what the bots do.
  place(me, 9.0, 10.5);
  place(bots[0].player, 12.5, 10.5);
  place(bots[1].player, 12.5, 12.5);
  const human = new Human(room);
  human.mode = 'hold';
  // Gold right under a bot's feet, and a potion nobody needs.
  room['spawnLoot']('gold', { x: 12.5, y: 10.5 }, 10);
  room['spawnLoot']('gold', { x: 12.6, y: 12.4 }, 10);
  room['spawnLoot']('health_potion', { x: 12.4, y: 10.6 }, 20);
  for (let t = 0; t < Math.floor(BOT_TUNING.lootGoldAgeTicks / 2); t++) { human.step(); tick(room); }
  // (Gold totals are no measure here: some seeds credit kill gold in the first ticks.)
  const humanGold = me.state.gold;
  check('fresh gold under a bot is not hoovered up at once', [...lootOf(room).values()].filter((l) => l.type === 'gold').length === 2,
    `${lootOf(room).size} items on the floor`);
  for (let t = 0; t < BOT_TUNING.lootGoldAgeTicks + 3 * TICK_RATE; t++) { human.step(); tick(room); }
  const gold = [...lootOf(room).values()].filter((l) => l.type === 'gold').length;
  check('gold left on the floor gets collected', gold === 0 && bots.some((b) => b.player.state.gold > 0));
  check('…and the human gets a share of it (gold is split in a party)', me.state.gold > humanGold, `${humanGold} → ${me.state.gold} gold`);
  check('a healthy bot leaves the potion', [...lootOf(room).values()].some((l) => l.type === 'health_potion'));
  // Low enough that a healer bot's own Şifa Dalgası does not lift it past the potion line first.
  bots[0].player.state.hp = Math.floor(bots[0].player.state.maxHp * 0.25);
  for (let t = 0; t < 4 * TICK_RATE; t++) { human.step(); tick(room); }
  check('a hurt bot takes it', ![...lootOf(room).values()].some((l) => l.type === 'health_potion'));
  // …but not from under a human who needs it as much.
  me.state.hp = Math.floor(me.state.maxHp * 0.3);
  bots[1].player.state.hp = Math.floor(bots[1].player.state.maxHp * 0.3);
  room['spawnLoot']('health_potion', { x: bots[1].player.state.position.x, y: bots[1].player.state.position.y }, 20);
  for (let t = 0; t < 2 * TICK_RATE; t++) { human.step(); tick(room); }
  check('…unless a hurt human is standing right there', [...lootOf(room).values()].some((l) => l.type === 'health_potion'));
  room.destroy();
}

// ===========================================================================
section('Talents, blessings, shop');
{
  reseed(70);
  const room = startRun('warrior', ['mage', 'healer', 'rogue']);
  arena(room);
  const bots = [...botsOf(room).values()];
  for (const b of bots) room['grantLevel'](b.player, 5);
  // Every level is a card now (talent, relic or boon): four levels, four picks,
  // nothing left waiting. Their own branch's talent is the usual pick.
  const relicFx = room['relics'] as RelicEffects;
  check('bots take a card for every level they reach', bots.every((b) => relicFx.picksTaken(b.player) === 4 && !b.player.state.pendingTalentChoice && relicFx.activeOffer(b.player) === null), bots.map((b) => `${b.player.state.talents.join('/')} ${b.player.state.relics ?? ''}`).join('  '));
  check('…mostly talents', bots.every((b) => b.player.state.talents.length >= 3));
  check('…all on one branch', bots.every((b) => b.player.state.talentBranch !== null));
  room['awakenShrine'](roomsOf(room)[0], playersOf(room).get(HUMAN)!);
  const data = room['runData'] as Map<Player, { blessings: BlessingId[]; offer: BlessingId[] | null }>;
  check('bots take a blessing at once, and only a boon', bots.every((b) => {
    const d = data.get(b.player);
    return !!d && d.offer === null && d.blessings.length === 1 && BLESSINGS[d.blessings[0]].kind === 'boon';
  }));
  check('the human still has the offer to choose from', (data.get(playersOf(room).get(HUMAN)!)?.offer?.length ?? 0) > 0);

  for (const b of bots) b.player.state.gold = 200;
  bots[0].player.state.hp = 10;
  // The rolled stock guarantees a consumable, not a health potion: make sure one
  // is on the counter so this checks the bot's choice, not the dice.
  const rollStock = (room['rollStock'] as () => typeof SHOP_ITEMS).bind(room);
  room['rollStock'] = () => {
    const stock = rollStock();
    if (!stock.some((i) => i.id === 'small_health')) stock.unshift(SHOP_ITEMS.find((i) => i.id === 'small_health')!);
    return stock;
  };
  room['startShoppingPhase']();
  const spent = bots.map((b) => 200 - b.player.state.gold);
  check('bots buy something useful', spent.every((g) => g > 0), `spent ${spent.join(', ')} gold`);
  check('a hurt bot buys a potion first', bots[0].player.state.hp > 10, (room['shopStock'] as Array<{ id: string }>).map((i) => i.id).join(','));
  check('bots are done; the shop waits for the human', room.getPhase() === 'shopping');
  room.handleShopDone(HUMAN);
  check('human done → next floor', room.getPhase() === 'playing');
  room.destroy();
}

// ===========================================================================
section('Stairs');
{
  reseed(80);
  const room = startRun('warrior', [undefined, undefined, undefined]);
  arena(room, (tiles) => { tiles[20][20] = 'stairs'; });
  const me = playersOf(room).get(HUMAN)!;
  place(me, 8.5, 8.5);
  let i = 0;
  for (const bot of botsOf(room).values()) place(bot.player, 19.5 + i++, 19.5);
  const human = new Human(room);
  human.mode = 'hold';
  // Bots are parked right next to the stairs while the human is elsewhere.
  for (let t = 0; t < 12 * TICK_RATE; t++) { human.step(); tick(room); }
  check('bots do not take the stairs on their own', room.getPhase() === 'playing' && floorOf(room) === 1);
  // The human walks over and waits without pressing anything.
  place(me, 20.5, 21.5);
  let waited = 0;
  while (room.getPhase() === 'playing' && waited < 10 * TICK_RATE) { human.step(); tick(room); waited++; }
  check('all humans waiting at the stairs: a bot takes them', room.getPhase() === 'shopping' && floorOf(room) === 2, `after ${(waited / TICK_RATE).toFixed(1)}s`);
  check('…but not instantly', waited >= BOT_TUNING.stairsWaitTicks);
  room.handleShopDone(HUMAN);
  const far = [...botsOf(room).values()].map((b) => dist(b.player.state.position, me.state.position));
  check('everyone arrives on the next floor together', room.getPhase() === 'playing' && far.every((d) => d < 4), far.map((d) => d.toFixed(1)).join(', '));
  room.destroy();
}

// ===========================================================================
section('Floor 1 with one human and three bots');
{
  reseed(100);
  const room = startRun('warrior', [undefined, undefined, undefined]);
  const totalRooms = roomsOf(room).filter((r) => !r.isStartRoom).length;
  const r = playFloors(room, 1, 20 * 60 * TICK_RATE);
  const share = r.botDamage.reduce((a, b) => a + b, 0) / Math.max(1, r.humanDamage + r.botDamage.reduce((a, b) => a + b, 0));
  check('the floor is cleared and the party is in the shop', r.outcome === 'cleared', `${totalRooms} rooms in ${(r.ticks / TICK_RATE / 60).toFixed(1)} min, human died ${r.humanDeaths}×, bots ${r.botDeaths}×`);
  check('bots never opened a room before the human', r.botOpenedRoom === 0, `${r.botOpenedRoom} samples`);
  check('bots did not use the stairs; the human did', r.stairsByBot === 0);
  check('nobody stood in lava', r.lavaTicks <= 20, `${r.lavaTicks} ticks`);
  // The damage share was one floor on one seed: any movement change reshuffled
  // that single floor (28-36% here, 46-53% on other seeds). Three floors, same bar.
  let human = r.humanDamage, bots = r.botDamage.reduce((a, b) => a + b, 0);
  const shares = [share];
  for (let k = 1; k < 3; k++) {
    reseed(100 + k);
    const rk = playFloors(startRun('warrior', [undefined, undefined, undefined]), 1, 20 * 60 * TICK_RATE);
    const bk = rk.botDamage.reduce((a, b) => a + b, 0);
    human += rk.humanDamage; bots += bk;
    shares.push(bk / Math.max(1, rk.humanDamage + bk));
  }
  const pooled = bots / Math.max(1, human + bots);
  check('bots pulled their weight', pooled > 0.35, `bots dealt ${pct(pooled)} of the damage over 3 floors (${shares.map((x) => pct(x)).join(' / ')})`);
}

// ===========================================================================
section('Balance: floors 1-3 with the floor-3 boss (Normal, 1 human + 3 bots)');
{
  const runs = Math.max(1, Number(process.env.BOT_RUNS) || 6);
  const humans: PlayerClass[] = ['warrior', 'archer', 'mage', 'healer', 'rogue', 'alchemist'];
  let cleared = 0;
  let floorsSum = 0;
  let humanDmg = 0;
  let botDmg = 0;
  let topBotVsHuman = 0;
  let stairsByBot = 0;
  let opened = 0;
  const teamDips: number[] = [];
  let leaps = 0;
  let lances = 0;
  let archerBots = 0;
  let mageBots = 0;
  for (let i = Number(process.env.BOT_FIRST) || 0; i < runs; i++) {
    reseed(200 + i);
    const cls = humans[i % humans.length];
    const room = startRun(cls, [undefined, undefined, undefined]);
    const r = playFloors(room, 3, 45 * 60 * TICK_RATE);
    if (r.outcome === 'cleared') cleared++;
    floorsSum += r.floorsCleared;
    humanDmg += r.humanDamage;
    const bots = r.botDamage.reduce((a, b) => a + b, 0);
    botDmg += bots;
    topBotVsHuman += Math.max(...r.botDamage) / Math.max(1, r.humanDamage);
    stairsByBot += r.stairsByBot;
    opened += r.botOpenedRoom;
    leaps += r.botLeap;
    lances += r.botLance;
    archerBots += r.botClasses.filter((c) => c === 'archer').length;
    mageBots += r.botClasses.filter((c) => c === 'mage').length;
    teamDips.push(r.memberDip12.reduce((a, d) => a + d, 0) / Math.max(1, r.memberDip12.length));
    console.log(`    run ${i + 1}: human ${cls.padEnd(9)} ${r.outcome.padEnd(7)} floors ${r.floorsCleared}/3 in ${(r.ticks / TICK_RATE / 60).toFixed(1)} min · human ${Math.round(r.humanDamage)} dmg, bots ${r.botDamage.map((d, k) => `${r.botClasses[k]} ${Math.round(d)}`).join(' / ')} · deaths human ${r.humanDeaths}, bots ${r.botDeaths} · level/relics f2 ${r.levelAt[2]?.toFixed(1)}/${r.relicsAt[2]?.toFixed(1)} f3 ${r.levelAt[3]?.toFixed(1)}/${r.relicsAt[3]?.toFixed(1)} · floors 1-2 deepest dip ${r.memberDip12.map((d) => pct(d)).join('/')}`);
  }
  const rate = cleared / runs;
  // [bot-tech] Bots play the techniques on purpose, not only by accident.
  if (archerBots > 0) check('archer bots land Sıçrama Atışı (leap shot) in fights', leaps >= archerBots * 3, `${leaps} over ${archerBots} archer bots`);
  if (mageBots > 0) check('mage bots turn the big cast into Arkan Mızrağı on lone targets', lances >= mageBots, `${lances} over ${mageBots} mage bots`);
  const avgBot = botDmg / 3 / Math.max(1, humanDmg);
  check('clears floors 1-3 most of the time', rate > 0.5, `${cleared}/${runs} runs (${pct(rate)}), ${(floorsSum / runs).toFixed(1)} floors on average`);
  check('a bot deals about what the human does, not far more', avgBot < 1.35, `average bot = ${pct(avgBot)} of the human's damage; best bot = ${pct(topBotVsHuman / runs)}`);
  check('the best bot stays within ~150% of the human on average', topBotVsHuman / runs <= 1.5, pct(topBotVsHuman / runs));
  check('bots are not passengers either', avgBot > 0.35, pct(avgBot));
  // Early-floor pressure for a full party (PARTY_EARLY_ATTACK): the live audit
  // saw four heroes walk through floors 1-2 untouched. Each member's deepest dip
  // in the ordinary rooms of floors 1-2, averaged over the party; median over runs.
  teamDips.sort((a, b) => a - b);
  const teamDip = teamDips.length % 2 ? teamDips[(teamDips.length - 1) / 2] : (teamDips[teamDips.length / 2 - 1] + teamDips[teamDips.length / 2]) / 2;
  check(`a party of four feels floors 1-2: each member's deepest dip, party mean, ${pct(EARLY_DIP_BAND[0])}-${pct(EARLY_DIP_BAND[1])} (median of runs)`,
    teamDip >= EARLY_DIP_BAND[0] && teamDip <= EARLY_DIP_BAND[1], `${pct(teamDip)} · runs ${teamDips.map((d) => pct(d)).join(' ')}`);
  check('across every run: no bot took the stairs or opened a room', stairsByBot === 0 && opened === 0, `stairs ${stairsByBot}, rooms ${opened}`);
}

finish('bots');
