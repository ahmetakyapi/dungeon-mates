// ==========================================
// Dungeon Mates — Bot yol arkadaşı beyni
//
// One controller per bot. The room ticks it right before it processes player
// inputs, and all it does is fill in the same PlayerInput a client would send:
// a movement vector, attack, the two skills, the ultimate, dodge and interact.
// Everything downstream (cooldowns, mana, collision, damage) is the normal
// Player path, so a bot cannot do anything a human cannot.
//
// Priorities, top first: get out of a telegraphed attack → step off lava →
// pick up a downed ally → fight what threatens the party → stairs when the
// humans are waiting there → loot nobody else wants → walk with the humans.
//
// Per tick nothing is allocated: threats go into fixed arrays, paths into a
// typed buffer, and the BFS scratch space is shared by every controller.
// ==========================================

import {
  ATTACK_PROFILES,
  PARRY,
  BOT_RANGE_BAND,
  BOT_ROLE,
  BOT_SHARED_LOOT,
  BOT_TALENT_BRANCH,
  BOT_BLESSING_ORDER,
  BOT_TUNING,
  BLESSINGS,
  CLASS_STATS,
  RELICS,
  RELIC_RARITY,
  TALENT_TREE,
  RELIC_MAX_RANK,
  SET_BONUSES,
  cardKind,
  cardPayload,
  computeBuild,
  evolutionOfRelic,
  isRelicId,
  type RelicStack,
  type RelicTag,
  PLAYER_SPEED,
  RANGED_MONSTERS,
  SECONDARY_MANA_COSTS,
  SECONDARY_TUNING,
  TELEGRAPH_CONE,
  TELEGRAPH_LINE,
  DANGER_CIRCLE,
  DANGER_RING,
  dangerContains,
  type DangerState,
  type PowerOrbState,
  POWER_TUNING,
  TICK_RATE,
  FOOT_DX,
  FOOT_DY,
  isBossMonster,
  type BlessingId,
  type BotRole,
  type DungeonRoom,
  type LootState,
  type PlayerClass,
  type PlayerInput,
  type ShopItem,
  type TileType,
} from '../shared/types';
import { CLASS_TECH_TUNING } from '../shared/moves';
import type { Player } from './entities/Player';
import type { Monster } from './entities/Monster';
import type { Projectile } from './entities/Projectile';

/** What a bot can see of the room. One object, owned and refreshed by GameRoom. */
/** Centre-to-centre distance a bot keeps from teammates when it can. */
const BOT_SPACING = 2.2;
/** In a fight the push is smaller: a bot that keeps stepping aside loses its swing and the healer's range. */
const BOT_SPACING_FIGHT = 1.9;
/**
 * [spacing] Bir insandan dövüşte de biraz daha açık durur: insanın kahramanı
 * botun ardında kaybolmasın (sunucunun yumuşak ayrışması bunun altında kalır).
 */
const BOT_SPACING_HUMAN_FIGHT = 2.2;

export type BotWorld = {
  tiles: TileType[][];
  rooms: DungeonRoom[];
  /** tile → room id (-1 = corridor), same grid GameRoom uses. */
  roomGrid: Int16Array[];
  /**
   * By room id: 1 = bots stay out. An uncleared combat room no human has set
   * foot in yet — walking in would start the fight on the humans' behalf.
   */
  roomBlocked: Uint8Array;
  players: Map<string, Player>;
  monsters: Map<string, Monster>;
  projectiles: Map<string, Projectile>;
  loot: Map<string, LootState>;
  /** Tick each loot item was first seen on the ground. */
  lootSeenAt: Map<string, number>;
  tick: number;
  /** Stairs tile, -1 when the floor has none. */
  stairsX: number;
  stairsY: number;
  /** Ticks every living human has spent standing at usable stairs. */
  stairsWaitTicks: number;
  /** Ground dangers (pools, pillars, lanes) — arming or lingering. */
  dangers: () => Iterable<{ state: DangerState }>;
  /**
   * By room id: 1 = a puzzle room in progress (server/PuzzleDirector.ts). Bots
   * keep out of it like an unopened fight, and a bot caught inside walks out.
   */
  puzzleBlocked?: Uint8Array;
  /** Pressure plates: the tile (y * width + x) this bot should hold, -1 = none. */
  plateFor?: (player: Player, slot: number) => number;
  /** [coop] Takım odası görevi (server/CoopDirector.ts → botDuty): ayak karosu ve R. */
  coopDuty?: (player: Player) => { x: number; y: number; interact: boolean } | null;
  /** [coop] "Saldır" işaretli canavarın kimliği (botlar ona döner). */
  pingFocus?: () => string | null;
  /** Güç Küreleri on the floor (server/PowerUpDirector.ts). */
  powerOrbs?: () => Iterable<PowerOrbState>;
  /**
   * [duel] Düello: bu canavar (karşı takımın vekili) bu botun hedefi mi? Varken uzaklık
   * süzgeci yok (arena tek salon), kendi takımının vekili hiç sayılmaz.
   */
  foe?: (bot: Player, m: Monster) => boolean;
  /** [duel] Aynı takım mı? Lider, şifa ve kaldırma yalnız takımdaşa. */
  sameSide?: (a: Player, b: Player) => boolean;
  /** [duel] Güvenli halka (dışı yakar); yoksa null. */
  safeRing?: () => { x: number; y: number; r: number } | null;
};

const MAX_THREATS = 48;
const MAX_PATH = 192;
const PLAYER_HALF = 0.4;
/** Mana each class's E costs before talents (Player.useAbility). Only used to keep a reserve. */
const ABILITY_MANA: Record<PlayerClass, number> = {
  warrior: 15, mage: 35, archer: 20, healer: 30, rogue: 12, alchemist: 22,
};
const BASIC_MANA: Record<PlayerClass, number> = {
  warrior: 0, mage: 12, archer: 0, healer: 8, rogue: 0, alchemist: 3,
};
const DODGE_MANA = 5;

// Eight compass directions, for picking a way to back off.
const DIR_X = [1, 0.7071, 0, -0.7071, -1, -0.7071, 0, 0.7071];
const DIR_Y = [0, 0.7071, 1, 0.7071, 0, -0.7071, -1, -0.7071];

// BFS scratch space, shared: controllers run one after another on one thread.
let bfsCells = 0;
let bfsPrev = new Int32Array(0);
let bfsStamp = new Uint32Array(0);
let bfsQueue = new Int32Array(0);
let bfsGen = 0;

/** Test hook: drop the shared BFS scratch so a run starts from a clean slate. */
export function resetBotScratch(): void {
  bfsCells = 0;
  bfsPrev = new Int32Array(0);
  bfsStamp = new Uint32Array(0);
  bfsQueue = new Int32Array(0);
  bfsGen = 0;
}

function ensureBfs(cells: number): void {
  if (cells === bfsCells) return;
  bfsCells = cells;
  bfsPrev = new Int32Array(cells);
  bfsStamp = new Uint32Array(cells);
  bfsQueue = new Int32Array(cells);
  bfsGen = 0;
}

function isSolid(t: TileType | undefined): boolean {
  return t === undefined || t === 'wall' || t === 'void' || t === 'door_sealed';
}

function randInt(min: number, max: number): number {
  return min + Math.floor(Math.random() * (max - min + 1));
}

export class BotController {
  readonly player: Player;
  /** Class came from the fill order, not from the host — re-picked when the run starts. */
  autoClass: boolean;
  /** 0-based order among the room's bots; spreads them out behind the leader. */
  slot = 0;

  // --- perception (rebuilt every tick) ---
  private leader: Player | null = null;
  private leaderDist = 0;
  private readonly threats: Array<Monster | null> = new Array<Monster | null>(MAX_THREATS).fill(null);
  private readonly threatDist = new Float32Array(MAX_THREATS);
  private threatCount = 0;
  private nearest: Monster | null = null;
  private nearestDist = Infinity;
  private nearCount = 0;   // within 4.5
  private closeCount = 0;  // within 2.6
  private focusCount = 0;  // targeting me, within 3.5
  private lowestAlly: Player | null = null;
  private lowestRatio = 1;
  private hurtNearby = 0;
  private downed: Player | null = null;

  // --- decisions that persist between ticks ---
  private target: Monster | null = null;
  private aimReadyTick = 0;
  private nextAttackTick = 0;
  private lastAttackSeen = 0;
  private evadeId = '';
  private evadeReactTick = 0;
  private evadeIgnore = false;
  /**
   * Ground dangers keep their own read: `evade` clears `evadeId` every tick no
   * swing is coming, which used to restart this reaction clock each tick — a bot
   * never walked out of a circle under its feet.
   */
  private groundId = '';
  private groundReactTick = 0;
  private groundIgnore = false;
  private kiteDir = -1;
  /** Okçu: kaçarken takla iste (Sıçrama Atışı, `act` tüketir). */
  private wantLeapRoll = false;
  private leapPlanTick = -1000;
  /** [bot-tech] A boss is among the threats (set by pickTarget). */
  private bossNear = false;
  private kiteTick = 0;
  private evading = false;

  // --- movement ---
  private mx = 0;
  private my = 0;
  private sprint = false;
  private readonly path = new Int32Array(MAX_PATH);
  private pathLen = 0;
  private pathIdx = 0;
  private pathGoal = -1;
  private pathTick = -999;
  private lastX = 0;
  private lastY = 0;
  private stuck = 0;
  /** The last route search could not reach its goal (it led to the nearest point instead). */
  private pathPartial = false;
  /** A target there is no way to: left alone for a while instead of paced at through a wall. */
  private unreachable: Monster | null = null;
  private unreachableUntil = 0;
  /** The loot item being fetched, since when; one it could not reach in time is left alone. */
  private lootId = '';
  private lootSince = 0;
  private lootGaveUp = '';
  private shakeTicks = 0;
  private shakeX = 0;
  private shakeY = 0;

  // --- facts the checks read ---
  /** Telegraphed hits this bot was inside of and got out of / did not. */
  stats = { telegraphsSeen: 0, lavaTicks: 0 };
  /** What the last tick decided to do — for the checks and for debugging. */
  doing: 'idle' | 'evade' | 'leave-lava' | 'revive' | 'fight' | 'puzzle' | 'stairs' | 'loot' | 'follow' = 'idle';

  constructor(player: Player, autoClass: boolean) {
    this.player = player;
    this.autoClass = autoClass;
  }

  /** What it is fighting right now, if anything. */
  get currentTarget(): Monster | null {
    return this.target;
  }

  get role(): BotRole {
    return BOT_ROLE[this.player.state.class];
  }

  /** New floor: everything positional is stale. */
  onFloorChanged(): void {
    this.pathLen = 0;
    this.pathGoal = -1;
    this.target = null;
    this.evadeId = '';
    this.groundId = '';
    this.stuck = 0;
    this.shakeTicks = 0;
    this.kiteDir = -1;
    this.lootId = '';
    this.lootGaveUp = '';
  }

  // ===========================================================================
  // Tick
  // ===========================================================================

  update(w: BotWorld, input: PlayerInput): void {
    input.dx = 0;
    input.dy = 0;
    input.attack = false;
    input.ability = false;
    input.skill2 = false;
    input.ultimate = false;
    input.dodge = false;
    input.interact = false;
    input.interactHeld = false;
    input.sprint = false;
    input.aimAngle = undefined;

    const st = this.player.state;
    if (!st.alive) {
      this.target = null;
      this.pathLen = 0;
      return;
    }

    this.mx = 0;
    this.my = 0;
    this.sprint = false;
    this.evading = false;
    this.sense(w);

    const tile = w.tiles[Math.floor(st.position.y)]?.[Math.floor(st.position.x)];
    if (tile === 'lava') this.stats.lavaTicks++;

    const leashed = this.leader !== null && this.leader.state.alive && this.leaderDist > BOT_TUNING.leashRadius;

    if (this.threatCount > 0) this.pickTarget(w);
    else this.target = null;

    if (this.evade(w, input)) {
      this.evading = true;
      this.doing = 'evade';
    } else if (tile === 'lava' && this.leaveLava(w)) {
      this.doing = 'leave-lava';
    } else if (this.leaveRing(w)) {
      this.doing = 'leave-lava'; // [duel] halkanın dışı yakar: içeri

    } else if (this.leaveClosedRoom(w)) {
      this.doing = 'puzzle'; // knocked or pushed into a fight no human opened: back out
    } else if (this.reviveAlly(w, input)) {
      this.doing = 'revive'; // channelling or on the way
    } else if (this.threatCount > 0 && !leashed) {
      this.doing = 'fight';
      this.fightMove(w);
    } else if (this.coopDuty(w, input)) {
      this.doing = 'puzzle'; // [coop] İkiz Mühür taşı / Eş Kollar kolu
    } else if (this.puzzleDuty(w)) {
      this.doing = 'puzzle'; // holding a pressure plate, or stepping out of a puzzle room
    } else if (this.goToStairs(w, input)) {
      this.doing = 'stairs'; // humans are waiting at the stairs
    } else if (this.seekLoot(w)) {
      this.doing = 'loot'; // fetching something nobody else wants
    } else if (this.seekPowerOrb(w)) {
      this.doing = 'loot'; // a power orb a human will share, or one about to fade
    } else {
      this.doing = 'follow';
      this.follow(w);
    }

    this.act(w, input);
    this.applyMove(w, input);
  }

  /** [duel] Daralan halkanın kenarına bir karodan yakınsa merkeze yürür. */
  private leaveRing(w: BotWorld): boolean {
    const ring = w.safeRing?.();
    if (!ring) return false;
    const st = this.player.state;
    const dx = st.position.x - ring.x;
    const dy = st.position.y - ring.y;
    const edge = Math.max(0.5, ring.r - 1.2);
    if (dx * dx + dy * dy <= edge * edge) return false;
    this.moveTo(w, ring.x, ring.y, Math.max(0.5, ring.r * 0.4));
    return true;
  }

  // ===========================================================================
  // Perception
  // ===========================================================================

  private sense(w: BotWorld): void {
    const st = this.player.state;
    const px = st.position.x;
    const py = st.position.y;

    // Leader: the nearest living human; a downed one if nobody is standing.
    let leader: Player | null = null;
    let leaderScore = Infinity;
    let leaderAlive = false;
    for (const p of w.players.values()) {
      if (p.state.isBot || p.away) continue;
      if (w.sameSide && !w.sameSide(this.player, p)) continue; // [duel] rakibin peşine takılmaz
      const dx = p.state.position.x - px;
      const dy = p.state.position.y - py;
      // Sticky: do not flip between two humans standing about as far away.
      const score = Math.sqrt(dx * dx + dy * dy) - (p === this.leader ? 3 : 0);
      const alive = p.state.alive;
      if ((alive && !leaderAlive) || (alive === leaderAlive && score < leaderScore)) {
        leader = p;
        leaderScore = score;
        leaderAlive = alive;
      }
    }
    this.leader = leader;
    let lx = px;
    let ly = py;
    if (leader) {
      lx = leader.state.position.x;
      ly = leader.state.position.y;
      this.leaderDist = Math.sqrt((lx - px) * (lx - px) + (ly - py) * (ly - py));
    } else {
      this.leaderDist = 0;
    }

    // Threats: awake monsters near the party.
    const engageSq = BOT_TUNING.engageRadius * BOT_TUNING.engageRadius;
    let count = 0;
    this.nearest = null;
    this.nearestDist = Infinity;
    this.nearCount = 0;
    this.closeCount = 0;
    this.focusCount = 0;
    for (const m of w.monsters.values()) {
      const ms = m.state;
      if (!ms.alive) continue;
      const dx = ms.position.x - px;
      const dy = ms.position.y - py;
      const d2 = dx * dx + dy * dy;
      const duelFoe = w.foe ? w.foe(this.player, m) : false; // [duel]
      if (w.foe && !duelFoe) continue;
      if (d2 > 196 && !duelFoe) continue;
      // Something growling from inside a room the humans have not opened is not
      // the bots' fight (they could not get in to finish it anyway) unless it is
      // close enough to hurt, or has come out.
      if (d2 > 12.25 && w.roomBlocked[m.roomId] === 1
        && w.roomGrid[Math.floor(ms.position.y)]?.[Math.floor(ms.position.x)] === m.roomId) continue;
      const awake = ms.targetPlayerId !== null || ms.attackPhase !== 'idle' || m.pendingAoe !== null;
      if (!awake) {
        // A sleeper counts only in a room a human has opened (the leftover in
        // the corner still has to die for the doors to open), or right here.
        const blocked = w.roomBlocked[m.roomId];
        if (blocked === 1 || (d2 > 20 && blocked !== 0)) continue;
      }
      const ldx = ms.position.x - lx;
      const ldy = ms.position.y - ly;
      if (!duelFoe && d2 > engageSq && ldx * ldx + ldy * ldy > engageSq) continue;
      const d = Math.sqrt(d2);
      if (count < MAX_THREATS) {
        this.threats[count] = m;
        this.threatDist[count] = d;
        count++;
      }
      if (d < this.nearestDist) {
        this.nearestDist = d;
        this.nearest = m;
      }
      if (d <= 4.5) this.nearCount++;
      if (d <= 2.6) this.closeCount++;
      if (d <= 3.5 && ms.targetPlayerId === st.id) this.focusCount++;
    }
    for (let i = count; i < this.threatCount; i++) this.threats[i] = null;
    this.threatCount = count;
    if (this.target && (!this.target.state.alive || !this.isThreat(this.target))) this.target = null;

    // Allies: who is hurting, who is down.
    this.lowestAlly = this.player;
    this.lowestRatio = st.hp / Math.max(1, st.maxHp);
    this.hurtNearby = this.lowestRatio < 0.78 ? 1 : 0;
    this.downed = null;
    let downedD: number = BOT_TUNING.reviveSeekRadius;
    for (const p of w.players.values()) {
      if (p === this.player) continue;
      if (w.sameSide && !w.sameSide(this.player, p)) continue; // [duel]
      const dx = p.state.position.x - px;
      const dy = p.state.position.y - py;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (!p.state.alive) {
        if (!p.away && p.canBeRevived() && d < downedD && this.isClosestBotTo(w, p, d)) {
          downedD = d;
          this.downed = p;
        }
        continue;
      }
      if (p.away || d > SECONDARY_TUNING.ward.range) continue;
      const ratio = p.state.hp / Math.max(1, p.state.maxHp);
      if (ratio < 0.78 && d <= 4) this.hurtNearby++;
      if (ratio < this.lowestRatio) {
        this.lowestRatio = ratio;
        this.lowestAlly = p;
      }
    }
  }

  private isThreat(m: Monster): boolean {
    for (let i = 0; i < this.threatCount; i++) if (this.threats[i] === m) return true;
    return false;
  }

  /** One helper per casualty: the nearest living bot goes, the rest keep fighting. */
  private isClosestBotTo(w: BotWorld, casualty: Player, myDist: number): boolean {
    const cx = casualty.state.position.x;
    const cy = casualty.state.position.y;
    // Ties go to whoever joined first (map order), not to the random bot id —
    // a random tie-break made two identically seeded runs play differently.
    let before = true;
    for (const p of w.players.values()) {
      if (p === this.player) { before = false; continue; }
      if (!p.state.isBot || !p.state.alive) continue;
      const dx = p.state.position.x - cx;
      const dy = p.state.position.y - cy;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d < myDist - 0.01 || (Math.abs(d - myDist) <= 0.01 && before)) return false;
    }
    return true;
  }

  // ===========================================================================
  // Dodging telegraphs
  // ===========================================================================

  /**
   * Is some attack about to land where this bot stands? Monsters broadcast a
   * shape (circle, cone, line) while they wind up, and damage is resolved against
   * positions when the wind-up ends — so the answer to all of them is to not be
   * inside the shape on that tick. Walk out when there is time; roll through it
   * (i-frames) when there is not.
   */
  private evade(w: BotWorld, input: PlayerInput): boolean {
    const st = this.player.state;
    const px = st.position.x;
    const py = st.position.y;

    let danger: Monster | null = null;
    let dangerTicks = 9999;
    let outX = 0;
    let outY = 0;
    let need = 0;

    for (let i = 0; i < this.threatCount; i++) {
      const m = this.threats[i];
      if (!m) continue;
      const ms = m.state;
      const aoe = m.pendingAoe;
      let ticksLeft: number;
      let radius: number;
      let kind: number;
      let dirX: number;
      let dirY: number;
      let arc: number;
      let lineHalf = 0.85;
      if (aoe) {
        ticksLeft = aoe.ticksLeft;
        radius = aoe.radius;
        kind = aoe.kind;
        dirX = aoe.dirX;
        dirY = aoe.dirY;
        arc = aoe.arc;
      } else if (ms.attackPhase === 'windup') {
        const profile = ATTACK_PROFILES[ms.type];
        const ranged = RANGED_MONSTERS.has(ms.type);
        // A melee swing only ever lands on the player it was aimed at.
        if (!ranged && m.pendingAttackTargetId !== st.id) continue;
        ticksLeft = m.attackPhaseTicks;
        radius = ranged ? 9 : profile.range + 0.35;
        kind = ranged ? TELEGRAPH_LINE : profile.telegraph;
        dirX = ms.telegraphDirX;
        dirY = ms.telegraphDirY;
        arc = profile.arc;
      } else if (ms.telegraphKind === TELEGRAPH_LINE && (m.castTicks > 0 || m.chargeTimer > 0 || m.flameChargeTimer > 0)
        && ms.type.startsWith('boss_')) {
        // A boss charge lane (Selvira, Kael, Karanmir): the body runs along it.
        ticksLeft = m.castTicks > 0 ? m.castTicks : 1;
        radius = ms.telegraphRadius;
        kind = TELEGRAPH_LINE;
        dirX = ms.telegraphDirX;
        dirY = ms.telegraphDirY;
        arc = ms.telegraphArc;
        lineHalf = ms.telegraphArc + 0.4; // the lane plus the hero's body (BossAI hit test)
      } else {
        continue;
      }

      const dx = px - ms.position.x;
      const dy = py - ms.position.y;
      const dist = this.threatDist[i];
      const margin = 0.3;
      let ox: number;
      let oy: number;
      let n: number;

      if (kind === TELEGRAPH_LINE) {
        // The shot flies along the line that was drawn: step sideways off it.
        const along = dx * dirX + dy * dirY;
        if (along < 0 || along > radius) continue;
        const lateral = dx * -dirY + dy * dirX;
        const halfWidth = lineHalf;
        if (Math.abs(lateral) > halfWidth) continue;
        const side = lateral >= 0 ? 1 : -1;
        ox = -dirY * side;
        oy = dirX * side;
        n = halfWidth - Math.abs(lateral) + 0.15;
      } else {
        // A melee bot that just stepped out would walk straight back in to
        // swing; hold a little ring outside the circle until it resolves.
        if (dist > radius + margin + 0.6) continue;
        const inv = dist > 0.05 ? 1 / dist : 0;
        // Straight back out of the circle…
        const holding = dist > radius + margin;
        ox = holding ? 0 : dist > 0.05 ? dx * inv : -dirX;
        oy = holding ? 0 : dist > 0.05 ? dy * inv : -dirY;
        n = holding ? 0 : radius + margin - dist;
        if (kind === TELEGRAPH_CONE && dist > 0.05) {
          const dot = dx * inv * dirX + dy * inv * dirY;
          const cosArc = Math.cos(arc);
          if (dot < cosArc - 0.08) continue; // already beside it
          // …or sideways out of the cone, whichever is shorter.
          const off = Math.acos(Math.max(-1, Math.min(1, dot)));
          const lateralNeed = dist * Math.sin(Math.max(0, arc - off) + 0.2) + 0.1;
          if (lateralNeed < n) {
            const side = dx * -dirY + dy * dirX >= 0 ? 1 : -1;
            ox = -dirY * side;
            oy = dirX * side;
            n = lateralNeed;
          }
        }
      }

      if (ticksLeft < dangerTicks) {
        danger = m;
        dangerTicks = ticksLeft;
        outX = ox;
        outY = oy;
        need = n;
      }
    }

    if (!danger) {
      this.evadeId = '';
      return this.evadeGround(w, input) || this.sidestepProjectile(w, input);
    }
    // Only holding just outside a swing: a shape on the ground under the feet
    // comes first (standing still to wait out the swing must not mean eating it).
    if (need <= 0 && outX === 0 && outY === 0 && this.evadeGround(w, input)) return true;

    // Human-ish read: notice late, and now and then not at all.
    if (danger.state.id !== this.evadeId) {
      this.evadeId = danger.state.id;
      this.evadeReactTick = w.tick + randInt(BOT_TUNING.reactionMinTicks, BOT_TUNING.reactionMaxTicks);
      this.evadeIgnore = Math.random() < BOT_TUNING.missReadChance;
      this.stats.telegraphsSeen++;
    }
    if (this.evadeIgnore || w.tick < this.evadeReactTick) return false;

    // Pick a way out that is actually open.
    if (!this.openWay(w, px, py, outX, outY, need + 0.4)) {
      const lx = -outY;
      const ly = outX;
      if (this.openWay(w, px, py, lx, ly, need + 0.6)) {
        outX = lx;
        outY = ly;
      } else if (this.openWay(w, px, py, -lx, -ly, need + 0.6)) {
        outX = -lx;
        outY = -ly;
      }
    }
    this.mx = outX;
    this.my = outY;

    // Savuşturma (shared/moves.ts → PARRY): a warrior with the shield ready
    // raises it on the hit instead of running — the parry stuns the swinger and
    // readies a crit Ağır Darbe. Inside the window, not before it.
    if (st.class === 'warrior' && !st.shieldActive && dangerTicks >= 1 && dangerTicks <= PARRY.windowTicks - 2
      && this.player.getAbilityCooldownTicks() <= 0 && st.mana >= ABILITY_MANA.warrior) {
      input.ability = true;
      return true;
    }

    const speed = this.speedPerTick();
    const canWalkOut = need / speed <= dangerTicks - 1;
    if (!canWalkOut && dangerTicks <= BOT_TUNING.dodgeWindowTicks) {
      const cls = st.class;
      if (st.dodgeCooldownTicks <= 0 && st.mana >= DODGE_MANA && !st.dodging && this.rollIsSafe(w, px, py, outX, outY)) {
        input.dodge = true;
      } else if (cls === 'rogue' && this.player.getAbilityCooldownTicks() <= 0 && st.mana >= ABILITY_MANA.rogue) {
        // Gölge Adımı has i-frames of its own.
        input.ability = true;
        input.aimAngle = Math.atan2(outY, outX);
      } else if (cls === 'mage' && this.player.getSkill2CooldownTicks() <= 0 && st.mana >= SECONDARY_MANA_COSTS.mage) {
        input.skill2 = true;
        input.aimAngle = Math.atan2(outY, outX);
      } else if (cls === 'warrior' && !st.shieldActive && this.player.getAbilityCooldownTicks() <= 0 && st.mana >= ABILITY_MANA.warrior) {
        // Cannot get out: take it on the shield.
        input.ability = true;
      }
    }
    return true;
  }

  /**
   * Standing in a ground danger (arming, or a pool that lingers): walk out the
   * nearest side. Same reaction delay as a telegraph, so bots are not perfect.
   */
  private evadeGround(w: BotWorld, input: PlayerInput): boolean {
    const st = this.player.state;
    const px = st.position.x;
    const py = st.position.y;
    for (const { state: d } of w.dangers()) {
      if (d.armLeft <= 0 && d.lingerLeft <= 0) continue;
      // A brand that still walks with this bot: stepping out is impossible —
      // take it away from the party instead (it locks a moment before it bursts).
      if (d.followId === st.id && d.armLeft > (d.lockAt ?? 0)) {
        if (this.leaveParty(w, d.radius + 1)) return true;
        continue;
      }
      if (!dangerContains(d, px, py)) continue;
      let ox: number;
      let oy: number;
      let need: number;
      if (d.shape === DANGER_RING) {
        // Ring: the inside is safe. Go whichever way is shorter — in or out.
        const dx = px - d.position.x;
        const dy = py - d.position.y;
        const len = Math.sqrt(dx * dx + dy * dy);
        const ux = len > 0.01 ? dx / len : 1;
        const uy = len > 0.01 ? dy / len : 0;
        const inward = len - (d.inner ?? 0) + 0.3;
        const outward = d.radius - len + 0.3;
        if (inward < outward) { ox = -ux; oy = -uy; need = inward; } else { ox = ux; oy = uy; need = outward; }
      } else if (d.shape === DANGER_CIRCLE) {
        const dx = px - d.position.x;
        const dy = py - d.position.y;
        const len = Math.sqrt(dx * dx + dy * dy);
        ox = len > 0.01 ? dx / len : 1;
        oy = len > 0.01 ? dy / len : 0;
        need = d.radius - len + 0.3;
      } else {
        const dx = px - d.position.x;
        const dy = py - d.position.y;
        const across = -dx * d.dirY + dy * d.dirX;
        const side = across >= 0 ? 1 : -1;
        ox = -d.dirY * side;
        oy = d.dirX * side;
        need = d.radius - Math.abs(across) + 0.3;
      }
      if (!this.openWay(w, px, py, ox, oy, need + 0.3)) {
        // Backed into a wall or a corner: the other way, then either side.
        // (A circle dropped on the bot's own feet has no "out" — any open side will do.)
        const fx = ox;
        const fy = oy;
        ox = -fx; oy = -fy;
        if (!this.openWay(w, px, py, ox, oy, need + 0.3)) {
          ox = -fy; oy = fx;
          if (!this.openWay(w, px, py, ox, oy, d.radius + 0.6)) {
            ox = fy; oy = -fx;
            if (!this.openWay(w, px, py, ox, oy, d.radius + 0.6)) continue;
          }
          if (d.shape === DANGER_CIRCLE) need = d.radius + 0.3;
        }
      }
      if (d.id !== this.groundId) {
        this.groundId = d.id;
        this.groundReactTick = w.tick + randInt(BOT_TUNING.reactionMinTicks, BOT_TUNING.reactionMaxTicks);
        this.groundIgnore = d.armLeft > 0 && Math.random() < BOT_TUNING.missReadChance;
        this.stats.telegraphsSeen++;
      }
      if (this.groundIgnore || w.tick < this.groundReactTick) return false;
      this.mx = ox;
      this.my = oy;
      const ticksLeft = d.armLeft > 0 ? d.armLeft : 9999;
      if (need / this.speedPerTick() > ticksLeft - 1 && ticksLeft <= BOT_TUNING.dodgeWindowTicks
        && st.dodgeCooldownTicks <= 0 && st.mana >= DODGE_MANA && !st.dodging && this.rollIsSafe(w, px, py, ox, oy)) {
        input.dodge = true;
      }
      return true;
    }
    return false;
  }

  /** Branded: walk away from the nearest teammate if one is within `radius`. */
  private leaveParty(w: BotWorld, radius: number): boolean {
    const st = this.player.state;
    let best = radius * radius;
    let ax = 0;
    let ay = 0;
    let found = false;
    for (const p of w.players.values()) {
      if (p === this.player || !p.state.alive) continue;
      const dx = st.position.x - p.state.position.x;
      const dy = st.position.y - p.state.position.y;
      const d2 = dx * dx + dy * dy;
      if (d2 < best) { best = d2; ax = dx; ay = dy; found = true; }
    }
    if (!found) return false;
    const len = Math.sqrt(ax * ax + ay * ay) || 1;
    let ox = ax / len;
    let oy = ay / len;
    if (!this.openWay(w, st.position.x, st.position.y, ox, oy, 1.2)) { const t = ox; ox = -oy; oy = t; }
    this.mx = ox;
    this.my = oy;
    return true;
  }

  /** A monster's shot already in the air and coming this way: step off its line. */
  private sidestepProjectile(w: BotWorld, input: PlayerInput): boolean {
    const st = this.player.state;
    const px = st.position.x;
    const py = st.position.y;
    for (const proj of w.projectiles.values()) {
      const ps = proj.state;
      if (w.players.has(ps.ownerId)) continue;
      const vx = ps.velocity.x;
      const vy = ps.velocity.y;
      const speed = Math.sqrt(vx * vx + vy * vy);
      if (speed < 0.5) continue;
      const dirX = vx / speed;
      const dirY = vy / speed;
      const dx = px - ps.position.x;
      const dy = py - ps.position.y;
      const along = dx * dirX + dy * dirY;
      if (along < 0 || along > 4.5) continue;
      const lateral = dx * -dirY + dy * dirX;
      if (Math.abs(lateral) > 0.75) continue;
      const side = lateral >= 0 ? 1 : -1;
      let ox = -dirY * side;
      let oy = dirX * side;
      if (!this.openWay(w, px, py, ox, oy, 0.8)) {
        ox = -ox;
        oy = -oy;
        if (!this.openWay(w, px, py, ox, oy, 1.4)) continue;
      }
      this.mx = ox;
      this.my = oy;
      const ticksToHit = along / (speed / TICK_RATE);
      const walkTicks = (0.8 - Math.abs(lateral)) / this.speedPerTick();
      if (walkTicks > ticksToHit && ticksToHit <= BOT_TUNING.dodgeWindowTicks
        && st.dodgeCooldownTicks <= 0 && st.mana >= DODGE_MANA && this.rollIsSafe(w, px, py, ox, oy)) {
        input.dodge = true;
      }
      return true;
    }
    return false;
  }

  /** A roll covers about four tiles: do not roll into lava or a room the party has not opened. */
  private rollIsSafe(w: BotWorld, px: number, py: number, dx: number, dy: number): boolean {
    for (let d = 0.5; d <= 4; d += 0.5) {
      const x = px + dx * d;
      const y = py + dy * d;
      const t = w.tiles[Math.floor(y)]?.[Math.floor(x)];
      if (isSolid(t)) return true; // the wall stops the roll here
      if (t === 'lava') return false;
      if (this.blockedRoomAt(w, x, y, px, py)) return false;
    }
    return true;
  }

  private speedPerTick(): number {
    const st = this.player.state;
    return CLASS_STATS[st.class].speed * PLAYER_SPEED * (st.slowed ? 0.6 : 1) / TICK_RATE;
  }

  // ===========================================================================
  // Hazards, revive, stairs, loot, follow
  // ===========================================================================

  private leaveLava(w: BotWorld): boolean {
    const st = this.player.state;
    const px = st.position.x;
    const py = st.position.y;
    // Nearest dry tile in the eight directions.
    let best = -1;
    let bestD = Infinity;
    for (let i = 0; i < 8; i++) {
      for (let d = 0.6; d <= 4; d += 0.6) {
        const x = px + DIR_X[i] * d;
        const y = py + DIR_Y[i] * d;
        const t = w.tiles[Math.floor(y)]?.[Math.floor(x)];
        if (isSolid(t)) break;
        if (t !== 'lava') {
          if (d < bestD) { bestD = d; best = i; }
          break;
        }
      }
    }
    if (best < 0) return false;
    this.mx = DIR_X[best];
    this.my = DIR_Y[best];
    return true;
  }

  private reviveAlly(w: BotWorld, input: PlayerInput): boolean {
    const casualty = this.downed;
    if (!casualty) return false;
    const st = this.player.state;
    // "When safe": not while this bot is the one about to go down.
    if (st.hp / Math.max(1, st.maxHp) < 0.3 && this.focusCount > 0) return false;
    const cx = casualty.state.position.x;
    const cy = casualty.state.position.y;
    const dx = cx - st.position.x;
    const dy = cy - st.position.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d <= 1.6) input.interactHeld = true;
    if (d > BOT_TUNING.reviveStandRadius) {
      this.moveTo(w, cx, cy, BOT_TUNING.reviveStandRadius * 0.8);
      this.sprint = d > 3 && this.closeCount === 0;
    }
    return true;
  }

  private goToStairs(w: BotWorld, input: PlayerInput): boolean {
    if (w.stairsX < 0 || w.stairsWaitTicks < BOT_TUNING.stairsWaitTicks) return false;
    const st = this.player.state;
    const sx = w.stairsX + 0.5;
    const sy = w.stairsY + 0.5;
    const dx = sx - st.position.x;
    const dy = sy - st.position.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d <= 1.2) {
      input.interact = true;
      return true;
    }
    this.moveTo(w, sx, sy, 0.9);
    return true;
  }

  /**
   * Should this bot take that item? Health and mana when it needs them more than
   * the humans nearby do; gold and boosts only once the humans have clearly left
   * them (or there is one each). GameRoom asks this before any pickup, so a bot
   * never hoovers up loot just by walking over it.
   */
  wantsLoot(loot: LootState, w: BotWorld): boolean {
    const st = this.player.state;
    const age = w.tick - (w.lootSeenAt.get(loot.id) ?? w.tick);
    if (loot.type === 'health_potion' || loot.type === 'mana_potion') {
      const health = loot.type === 'health_potion';
      const mine = health ? st.hp / Math.max(1, st.maxHp) : st.mana / Math.max(1, st.maxMana);
      if (mine >= (health ? BOT_TUNING.lootHealthRatio : BOT_TUNING.lootManaRatio)) return false;
      // A human who needs it about as much, and is close enough to take it, goes first.
      for (const p of w.players.values()) {
        if (p.state.isBot || !p.state.alive || p.away) continue;
        const theirs = health ? p.state.hp / Math.max(1, p.state.maxHp) : p.state.mana / Math.max(1, p.state.maxMana);
        if (theirs > mine + 0.15 || theirs > 0.85) continue;
        const dx = p.state.position.x - loot.position.x;
        const dy = p.state.position.y - loot.position.y;
        if (dx * dx + dy * dy <= 36 && age < BOT_TUNING.lootPotionYieldTicks) return false;
      }
      return true;
    }
    if (!BOT_SHARED_LOOT.has(loot.type)) return true;
    if (loot.type === 'gold') return age >= BOT_TUNING.lootGoldAgeTicks;
    if (age >= BOT_TUNING.lootBoostAgeTicks) return true;
    if (loot.type === 'damage_boost') {
      // Arena and champion rooms drop one boost per party member: take the spare ones.
      let pile = 0;
      for (const other of w.loot.values()) {
        if (other.type !== 'damage_boost') continue;
        const dx = other.position.x - loot.position.x;
        const dy = other.position.y - loot.position.y;
        if (dx * dx + dy * dy <= 9) pile++;
      }
      let humans = 0;
      for (const p of w.players.values()) if (!p.state.isBot) humans++;
      return pile > humans;
    }
    return false;
  }

  private seekLoot(w: BotWorld): boolean {
    if (this.threatCount > 0 || w.loot.size === 0) return false;
    // Cheap enough, but there is no hurry: look a few times a second.
    const st = this.player.state;
    const px = st.position.x;
    const py = st.position.y;
    const seekSq = BOT_TUNING.lootSeekRadius * BOT_TUNING.lootSeekRadius;
    let best: LootState | null = null;
    let bestD = seekSq;
    for (const item of w.loot.values()) {
      const dx = item.position.x - px;
      const dy = item.position.y - py;
      const d2 = dx * dx + dy * dy;
      if (d2 >= bestD) continue;
      if (this.leader) {
        const lx = item.position.x - this.leader.state.position.x;
        const ly = item.position.y - this.leader.state.position.y;
        if (lx * lx + ly * ly > BOT_TUNING.lootLeaderRadius * BOT_TUNING.lootLeaderRadius) continue;
      }
      if (w.tiles[Math.floor(item.position.y)]?.[Math.floor(item.position.x)] === 'lava') continue;
      if (this.blockedRoomAt(w, item.position.x, item.position.y, px, py)) continue;
      if (item.id === this.lootGaveUp) continue;
      if (!this.wantsLoot(item, w)) continue;
      bestD = d2;
      best = item;
    }
    if (!best) return false;
    // A drop it cannot get to (a pillar, a body in the doorway) is not worth standing
    // in the way for: after `lootGiveUpTicks` on the same one, leave it to the humans.
    if (best.id !== this.lootId) { this.lootId = best.id; this.lootSince = w.tick; }
    else if (w.tick - this.lootSince > BOT_TUNING.lootGiveUpTicks) { this.lootGaveUp = best.id; this.lootId = ''; return false; }
    this.moveTo(w, best.position.x, best.position.y, 0.3);
    return true;
  }

  /**
   * Güç Küresi: a bot only takes one when a human stands close enough to share
   * the aura (POWER_TUNING.shareRadius) or the orb is about to fade unused.
   */
  private seekPowerOrb(w: BotWorld): boolean {
    if (this.threatCount > 0 || !w.powerOrbs) return false;
    const st = this.player.state;
    const seekSq = BOT_TUNING.lootSeekRadius * BOT_TUNING.lootSeekRadius;
    const shareSq = POWER_TUNING.shareRadius * POWER_TUNING.shareRadius;
    for (const orb of w.powerOrbs()) {
      const dx = orb.x - st.position.x;
      const dy = orb.y - st.position.y;
      if (dx * dx + dy * dy > seekSq) continue;
      let shared = orb.ticksLeft < POWER_TUNING.orbBlinkTicks;
      if (!shared) {
        for (const p of w.players.values()) {
          if (p.state.isBot || !p.state.alive) continue;
          const hx = p.state.position.x - orb.x;
          const hy = p.state.position.y - orb.y;
          if (hx * hx + hy * hy <= shareSq * 0.6) { shared = true; break; }
        }
      }
      if (!shared) continue;
      this.moveTo(w, orb.x, orb.y, 0.2);
      return true;
    }
    return false;
  }

  private follow(w: BotWorld): void {
    const leader = this.leader;
    if (!leader) return;
    const stop = BOT_TUNING.followNear + this.slot * BOT_TUNING.followSpread;
    if (this.leaderDist <= stop) return;
    this.moveTo(w, leader.state.position.x, leader.state.position.y, stop * 0.85);
    this.sprint = this.leaderDist > BOT_TUNING.sprintRadius && this.nearCount === 0;
  }

  // ===========================================================================
  // Combat: who to hit, where to stand
  // ===========================================================================

  private pickTarget(w: BotWorld): void {
    // Re-evaluate a few times a second; in between, stay on the current target.
    if (this.target && (w.tick + this.slot) % 5 !== 0) return;
    const st = this.player.state;
    const role = this.role;
    const reach = CLASS_STATS[st.class].attackRange;
    let best: Monster | null = null;
    let bestScore = -Infinity;
    const focus = w.pingFocus?.() ?? null; // [coop]
    // [bot-tech] Not in a boss fight: the boss stays the target, adds are not chased
    // for a lance, and the archer keeps its roll for the boss's lanes and circles.
    this.bossNear = false;
    for (let i = 0; i < this.threatCount; i++) {
      const m = this.threats[i];
      if (m && isBossMonster(m.state.type)) { this.bossNear = true; break; }
    }
    const lance = !this.bossNear && this.player.arcaneBigNext();
    for (let i = 0; i < this.threatCount; i++) {
      const m = this.threats[i];
      if (!m) continue;
      const ms = m.state;
      const d = this.threatDist[i];
      let score = -d;
      if (focus !== null && ms.id === focus) score += 6; // [coop] takım arkadaşı işaretledi
      const boss = isBossMonster(ms.type);
      if (m === this.target) score += 1.5;
      if (m === this.unreachable && w.tick < this.unreachableUntil) score -= 8;
      if (m.isPhased()) score -= 6;
      if (role === 'tank') {
        // Peel: whatever is chewing on a teammate comes first.
        if (ms.targetPlayerId !== null && ms.targetPlayerId !== st.id) score += 3;
        if (boss) score += 1.5;
      } else if (role === 'flanker') {
        if (ms.attackPhase === 'windup' || ms.attackPhase === 'recovery' || ms.staggerTicks > 0) score += 2.5;
        if (ms.targetPlayerId !== st.id) score += 1;
        score += (1 - ms.hp / Math.max(1, ms.maxHp)) * 2;
      } else {
        // Ranged and support: finish what is nearly dead, silence casters and
        // bombers first, and prefer what can actually be hit from here.
        score += (1 - ms.hp / Math.max(1, ms.maxHp)) * 2;
        if (RANGED_MONSTERS.has(ms.type) || ms.type === 'bomber') score += 1.5;
        if (d <= reach && !this.shotClear(w, ms.position.x, ms.position.y)) score -= 5;
        // [bot-tech] Arkan Mızrağı: the big shot is next — a foe standing alone makes it a lance.
        if (lance && this.loneAt(m)) score += BOT_TUNING.lanceLoneBonus;
      }
      if (score > bestScore) {
        bestScore = score;
        best = m;
      }
    }
    if (best !== this.target) {
      this.target = best;
      // Turning to the next thing in arm's reach is quicker than lining up a shot.
      const delay = randInt(BOT_TUNING.aimDelayMinTicks, BOT_TUNING.aimDelayMaxTicks);
      this.aimReadyTick = w.tick + (role === 'tank' || role === 'flanker' ? delay >> 1 : delay);
    }
  }

  /** [bot-tech] At most one other threat within Arkan Mızrağı's crowd radius of `m`. */
  private loneAt(m: Monster): boolean {
    const r2 = CLASS_TECH_TUNING.arcaneLance.soloRadius * CLASS_TECH_TUNING.arcaneLance.soloRadius;
    let crowd = 0;
    for (let k = 0; k < this.threatCount; k++) {
      const o = this.threats[k];
      if (!o || o === m) continue;
      const dx = o.state.position.x - m.state.position.x;
      const dy = o.state.position.y - m.state.position.y;
      if (dx * dx + dy * dy <= r2 && ++crowd >= CLASS_TECH_TUNING.arcaneLance.maxCrowd) return false;
    }
    return true;
  }

  private fightMove(w: BotWorld): void {
    const t = this.target;
    const st = this.player.state;
    if (!t) {
      this.follow(w);
      return;
    }
    const px = st.position.x;
    const py = st.position.y;
    const tx = t.state.position.x;
    const ty = t.state.position.y;
    const dist = Math.sqrt((tx - px) * (tx - px) + (ty - py) * (ty - py));
    const band = BOT_RANGE_BAND[st.class];
    const role = this.role;

    // No way to it (behind a room the humans have not opened, across lava): stay
    // with the party; it will come, or the humans will open the way.
    if (t === this.unreachable && w.tick < this.unreachableUntil
      && (dist > CLASS_STATS[st.class].attackRange || !this.shotClear(w, tx, ty))) {
      this.follow(w);
      return;
    }
    this.pathPartial = false;
    this.fightTowards(w, t, tx, ty, px, py, dist, band, role);
    if (this.pathPartial && this.pathTick === w.tick) {
      this.unreachable = t;
      this.unreachableUntil = w.tick + 3 * TICK_RATE;
    }
  }

  private fightTowards(
    w: BotWorld, t: Monster, tx: number, ty: number, px: number, py: number,
    dist: number, band: { min: number; max: number }, role: BotRole,
  ): void {
    const st = this.player.state;
    if (role === 'tank' || role === 'flanker') {
      const stand = t.getRadius() + band.max - 0.4;
      let gx = tx;
      let gy = ty;
      if (role === 'flanker' && t.state.targetPlayerId !== null && t.state.targetPlayerId !== st.id) {
        // Come at it from behind: the far side from whoever it is facing.
        const victim = w.players.get(t.state.targetPlayerId);
        if (victim) {
          const bx = tx - victim.state.position.x;
          const by = ty - victim.state.position.y;
          const bm = Math.sqrt(bx * bx + by * by);
          if (bm > 0.2) {
            const fx = tx + (bx / bm) * stand;
            const fy = ty + (by / bm) * stand;
            if (this.standable(w, fx, fy) && !this.blockedRoomAt(w, fx, fy, px, py)) {
              gx = fx;
              gy = fy;
            }
          }
        }
      }
      const toGoal = Math.sqrt((gx - px) * (gx - px) + (gy - py) * (gy - py));
      if (gx !== tx || gy !== ty) {
        if (toGoal > 0.35) this.moveTo(w, gx, gy, 0.25);
      } else if (dist > stand) {
        this.moveTo(w, tx, ty, stand * 0.9);
      }
      return;
    }

    // Support walks to whoever needs the heal before worrying about its own shots.
    if (role === 'support' && this.lowestAlly && this.lowestAlly !== this.player && this.lowestRatio < 0.55) {
      const ax = this.lowestAlly.state.position.x;
      const ay = this.lowestAlly.state.position.y;
      const ad = Math.sqrt((ax - px) * (ax - px) + (ay - py) * (ay - py));
      if (ad > 3.2) {
        this.moveTo(w, ax, ay, 2.6);
        return;
      }
    }

    // Ranged: hold the band. Too close → back off; too far or no line → step in.
    // (Something pawing at the far side of a wall or a locked door is no reason to run.)
    if (this.nearestDist < band.min && this.nearest
      && this.shotClear(w, this.nearest.state.position.x, this.nearest.state.position.y)) {
      this.kite(w, band.max);
      // Sıçrama Atışı (CLASS_TECH_TUNING.leapShot): a cornered archer rolls out and
      // the first arrow after the roll pierces — act() presses the roll.
      if (st.class === 'archer' && this.nearestDist < 1.5) this.wantLeapRoll = true;
      return;
    }
    const clear = this.shotClear(w, tx, ty);
    if (dist > band.max || !clear) {
      this.moveTo(w, tx, ty, clear ? band.max - 0.5 : 1.6);
      return;
    }
    // [bot-tech] Sıçrama Atışı on purpose: in the band with the roll ready and mana to
    // spare, now and then roll sideways — the first arrow after it pierces. Not on a
    // boss: there the roll is kept for its lanes and circles.
    if (st.class === 'archer' && clear && !this.bossNear && st.dodgeCooldownTicks <= 0 && !st.dodging
      && st.mana >= DODGE_MANA + BOT_TUNING.manaReserve * 2 && st.hp > st.maxHp * 0.5 && w.tick - this.leapPlanTick >= BOT_TUNING.leapRollGapTicks
      && dist > 0.01) {
      this.leapPlanTick = w.tick;
      const side = (w.tick + this.slot) & 1 ? 1 : -1;
      const sx = -(ty - st.position.y) / dist;
      const sy = (tx - st.position.x) / dist;
      // Either side, as long as the whole roll (and a margin past it) stays on open,
      // opened ground — a roll must never carry a bot into a room no human opened.
      for (let k = 0; k < 2; k++) {
        const sgn = k === 0 ? side : -side;
        if (!this.rollIsSafe(w, st.position.x, st.position.y, sx * sgn, sy * sgn)
          || this.blockedRoomAt(w, st.position.x + sx * sgn * 5, st.position.y + sy * sgn * 5, st.position.x, st.position.y)) continue;
        this.mx = sx * sgn;
        this.my = sy * sgn;
        this.wantLeapRoll = true;
        return;
      }
    }
    // In the band with a clear shot: stay with the party rather than drift.
    if (this.leader && this.leader.state.alive && this.leaderDist > 6.5) {
      this.moveTo(w, this.leader.state.position.x, this.leader.state.position.y, 4);
    }
  }

  /** Back away from whatever is closest, toward open ground and the party. */
  private kite(w: BotWorld, wantDist: number): void {
    const st = this.player.state;
    const px = st.position.x;
    const py = st.position.y;
    if (this.kiteDir >= 0 && w.tick - this.kiteTick < 4) {
      this.mx = DIR_X[this.kiteDir];
      this.my = DIR_Y[this.kiteDir];
      return;
    }
    let best = -1;
    let bestScore = -Infinity;
    for (let i = 0; i < 8; i++) {
      const cx = px + DIR_X[i] * 1.3;
      const cy = py + DIR_Y[i] * 1.3;
      if (!this.openWay(w, px, py, DIR_X[i], DIR_Y[i], 1.3)) continue;
      let minD = wantDist;
      for (let k = 0; k < this.threatCount; k++) {
        const m = this.threats[k];
        if (!m) continue;
        const dx = m.state.position.x - cx;
        const dy = m.state.position.y - cy;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d < minD) minD = d;
      }
      let score = minD;
      if (this.leader) {
        const lx = this.leader.state.position.x - cx;
        const ly = this.leader.state.position.y - cy;
        score -= Math.sqrt(lx * lx + ly * ly) * 0.25;
      }
      if (i === this.kiteDir) score += 0.2;
      if (score > bestScore) {
        bestScore = score;
        best = i;
      }
    }
    this.kiteDir = best;
    this.kiteTick = w.tick;
    if (best >= 0) {
      this.mx = DIR_X[best];
      this.my = DIR_Y[best];
    }
  }

  // ===========================================================================
  // Combat: buttons
  // ===========================================================================

  private act(w: BotWorld, input: PlayerInput): void {
    const st = this.player.state;
    const leapRoll = this.wantLeapRoll;
    this.wantLeapRoll = false;
    if (st.stunTicks > 0) return;
    // Track when the last swing actually went out, to pace the next one.
    if (st.lastAttackTime !== this.lastAttackSeen) {
      this.lastAttackSeen = st.lastAttackTime;
      const cd = Math.ceil(CLASS_STATS[st.class].attackCooldown / (1000 / TICK_RATE));
      const slack = Math.round(cd * (1 / BOT_TUNING.attackCadence - 1) * 2);
      this.nextAttackTick = w.tick + cd + randInt(0, slack);
    }

    const cls = st.class;
    // A skill already queued by evade() owns the aim this tick.
    const aimTaken = input.ability || input.skill2;

    // Support skills do not need a target.
    if (cls === 'healer') this.healerSkills(w, input);

    const t = this.target;
    if (!t || !t.state.alive) return;
    const px = st.position.x;
    const py = st.position.y;
    const tx = t.state.position.x;
    const ty = t.state.position.y;
    const dx = tx - px;
    const dy = ty - py;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const melee = cls === 'warrior' || cls === 'rogue';
    // Melee: the swing is a short-lived hitbox half a tile ahead. Flasks fall
    // short of their nominal range, every other shot outflies it.
    const reach = melee
      ? CLASS_STATS[cls].attackRange + t.getRadius() - 0.05
      : CLASS_STATS[cls].attackRange + (cls === 'alchemist' ? -0.2 : 0.4);
    const aim = Math.atan2(dy, dx) + (Math.random() * 2 - 1) * BOT_TUNING.aimJitter;
    const ready = w.tick >= this.aimReadyTick;
    const clear = melee || this.shotClear(w, tx, ty);

    if (!aimTaken && ready && (w.tick + this.slot) % 3 === 0) {
      if (this.classSkills(w, input, t, dist, clear)) input.aimAngle = aim;
    }

    if (leapRoll) {
      if (!aimTaken && st.dodgeCooldownTicks <= 0 && st.mana >= DODGE_MANA + BOT_TUNING.manaReserve && !st.dodging
        && (this.mx !== 0 || this.my !== 0) && this.rollIsSafe(w, px, py, this.mx, this.my)) {
        input.dodge = true;
        return;
      }
    }

    // Vur-Kaç (CLASS_TECH_TUNING.hitAndRun): a hurt rogue rolls out right after
    // a hit lands — the roll comes back half-refunded — instead of trading blows.
    if (cls === 'rogue' && !aimTaken && dist < 1.8 && st.hp < st.maxHp * 0.6
      && this.player.basicHitAge() <= CLASS_TECH_TUNING.hitAndRun.windowTicks - 2
      && st.dodgeCooldownTicks <= 0 && st.mana >= DODGE_MANA + BOT_TUNING.manaReserve && !st.dodging
      && dist > 0.01 && this.rollIsSafe(w, px, py, -dx / dist, -dy / dist)) {
      this.mx = -dx / dist;
      this.my = -dy / dist;
      input.dodge = true;
      return;
    }

    // Basic attack.
    if (aimTaken || !ready || !clear || dist > reach || this.sprint || t.isPhased()) return;
    if (w.tick < this.nextAttackTick) return;
    let reserve = BASIC_MANA[cls] > 0 ? BASIC_MANA[cls] + BOT_TUNING.manaReserve : 0;
    if (cls === 'healer' && this.lowestRatio < 0.85) reserve = BASIC_MANA.healer + BOT_TUNING.healerManaReserve;
    if (st.mana < reserve) return;
    input.attack = true;
    if (input.aimAngle === undefined) input.aimAngle = aim;
  }

  private healerSkills(w: BotWorld, input: PlayerInput): void {
    const st = this.player.state;
    if ((w.tick + this.slot) % 3 !== 0) return;
    const p = this.player;
    // İlahi Müdahale — the panic button.
    if (p.isUltimateUnlocked() && p.getUltimateCooldownTicks() <= 0 && st.mana >= p.getUltimateCost()) {
      let critical = 0;
      let bad = 0;
      for (const ally of w.players.values()) {
        if (!ally.state.alive || ally.away) continue;
        const r = ally.state.hp / Math.max(1, ally.state.maxHp);
        if (r < 0.22) critical++;
        if (r < 0.42) bad++;
      }
      if ((critical >= 1 || bad >= 2) && this.threatCount > 0) {
        input.ultimate = true;
        return;
      }
    }
    // Şifa Dalgası — everyone within four tiles of the healer.
    if (p.getAbilityCooldownTicks() <= 0 && st.mana >= ABILITY_MANA.healer) {
      let need = 0;
      let urgent = false;
      for (const ally of w.players.values()) {
        if (!ally.state.alive || ally.away) continue;
        const dx = ally.state.position.x - st.position.x;
        const dy = ally.state.position.y - st.position.y;
        if (dx * dx + dy * dy > 3.8 * 3.8) continue;
        const r = ally.state.hp / Math.max(1, ally.state.maxHp);
        if (r < 0.8) need++;
        if (r < 0.6) urgent = true;
      }
      if (urgent || need >= 2) {
        input.ability = true;
        return;
      }
    }
    // Kutsal Kalkan — on whoever is lowest, while there is still something hitting them.
    if (p.getSkill2CooldownTicks() <= 0 && st.mana >= p.getSecondaryManaCost()
      && this.lowestRatio < 0.5 && this.threatCount > 0 && this.lowestAlly
      && this.lowestAlly.getBarrierHp() <= 0) {
      input.skill2 = true;
    }
  }

  /** How many threats stand within `radius` of a point. */
  private countNear(x: number, y: number, radius: number): number {
    let n = 0;
    const r2 = radius * radius;
    for (let i = 0; i < this.threatCount; i++) {
      const m = this.threats[i];
      if (!m) continue;
      const dx = m.state.position.x - x;
      const dy = m.state.position.y - y;
      if (dx * dx + dy * dy <= r2) n++;
    }
    return n;
  }

  /** Returns true when a skill that aims at the target was queued. */
  private classSkills(w: BotWorld, input: PlayerInput, t: Monster, dist: number, clear: boolean): boolean {
    const p = this.player;
    const st = p.state;
    const cls = st.class;
    const ts = t.state;
    const big = ts.isElite || isBossMonster(ts.type);
    const abilityReady = p.getAbilityCooldownTicks() <= 0 && st.mana >= ABILITY_MANA[cls] + BOT_TUNING.manaReserve;
    const skill2Ready = p.getSkill2CooldownTicks() <= 0 && st.mana >= p.getSecondaryManaCost() + BOT_TUNING.manaReserve;
    const ultReady = p.isUltimateUnlocked() && p.getUltimateCooldownTicks() <= 0 && st.mana >= p.getUltimateCost();
    const hpRatio = st.hp / Math.max(1, st.maxHp);
    const tx = ts.position.x;
    const ty = ts.position.y;

    switch (cls) {
      case 'warrior': {
        if (ultReady && dist <= 2.4 && (this.closeCount >= 3 || (big && ts.hp / Math.max(1, ts.maxHp) > 0.25))) {
          input.ultimate = true;
          return true;
        }
        // Kalkan Duvarı: the taunt. Up when the pack is on the party, or when it hurts.
        if (abilityReady && !st.shieldActive
          && (this.nearCount >= 2 || (big && dist <= 4) || (hpRatio < 0.5 && this.nearCount >= 1))) {
          input.ability = true;
          return false;
        }
        // Yer Sarsıntısı: open on a pack, or cut a wind-up short with the stun.
        if (skill2Ready && dist >= 1.2 && dist <= SECONDARY_TUNING.quake.leap + 0.9
          && (this.countNear(tx, ty, SECONDARY_TUNING.quake.radius) >= 2 || ts.attackPhase === 'windup' || big)
          && !this.blockedRoomAt(w, tx, ty, st.position.x, st.position.y)
          && w.tiles[Math.floor(ty)]?.[Math.floor(tx)] !== 'lava') {
          input.skill2 = true;
          return true;
        }
        return false;
      }
      case 'rogue': {
        if (ultReady && (this.countNear(st.position.x, st.position.y, 3) >= 3 || (big && dist <= 2.4))) {
          input.ultimate = true;
          return true;
        }
        // Sis Bombası: when the pack turns on the rogue.
        if (skill2Ready && (this.focusCount >= 2 || (hpRatio < 0.45 && this.focusCount >= 1))) {
          input.skill2 = true;
          return false;
        }
        // Gölge Adımı: close the gap along a clear line that does not end in lava.
        if (abilityReady && dist >= 2.2 && dist <= 4 && clear
          && this.openWay(w, st.position.x, st.position.y, (tx - st.position.x) / dist, (ty - st.position.y) / dist, 3.6)) {
          input.ability = true;
          return true;
        }
        return false;
      }
      case 'mage': {
        if (ultReady && (this.countNear(st.position.x, st.position.y, 5.5) >= 3 || (big && dist <= 5))) {
          input.ultimate = true;
          return true;
        }
        // Buz Fırtınası is centred on the mage: worth it once they have closed in.
        if (abilityReady && (this.countNear(st.position.x, st.position.y, 3.7) >= 2 || (big && dist <= 3.7))) {
          input.ability = true;
          return false;
        }
        return false;
      }
      case 'archer': {
        if (ultReady && clear && dist <= 6 && (this.nearCount >= 3 || big)) {
          input.ultimate = true;
          return true;
        }
        if (abilityReady && clear && dist <= 5.5 && (this.countNear(tx, ty, 2.2) >= 2 || big)) {
          input.ability = true;
          return true;
        }
        // Tuzak: dropped at the feet when something is about to reach the archer.
        if (skill2Ready && this.nearestDist <= 2.6 && this.focusCount >= 1) {
          input.skill2 = true;
          return false;
        }
        return false;
      }
      case 'alchemist': {
        if (dist > 5 || !clear) return false;
        const cluster = this.countNear(tx, ty, 2);
        if (ultReady && (cluster >= 3 || big)) {
          input.ultimate = true;
          return true;
        }
        if (abilityReady && (cluster >= 2 || big)) {
          input.ability = true;
          return true;
        }
        if (skill2Ready && (cluster >= 3 || (cluster >= 2 && this.meleeAllyNear(w, tx, ty)))) {
          input.skill2 = true;
          return true;
        }
        return false;
      }
      default:
        return false;
    }
  }

  /** A sword or a dagger close enough to shatter what the frost flask chills. */
  private meleeAllyNear(w: BotWorld, x: number, y: number): boolean {
    for (const p of w.players.values()) {
      if (!p.state.alive || (p.state.class !== 'warrior' && p.state.class !== 'rogue')) continue;
      const dx = p.state.position.x - x;
      const dy = p.state.position.y - y;
      if (dx * dx + dy * dy <= 9) return true;
    }
    return false;
  }

  // ===========================================================================
  // Movement: steering, path, filters
  // ===========================================================================

  /** Can a player body stand at this point? (Same four corners the Player checks.) */
  private standable(w: BotWorld, x: number, y: number): boolean {
    const tiles = w.tiles;
    const y0 = Math.floor(y - PLAYER_HALF);
    const y1 = Math.floor(y + PLAYER_HALF);
    const x0 = Math.floor(x - PLAYER_HALF);
    const x1 = Math.floor(x + PLAYER_HALF);
    return !isSolid(tiles[y0]?.[x0]) && !isSolid(tiles[y0]?.[x1])
      && !isSolid(tiles[y1]?.[x0]) && !isSolid(tiles[y1]?.[x1]);
  }

  /** Is (x, y) inside a room bots must stay out of — other than the one they are in? */
  private blockedRoomAt(w: BotWorld, x: number, y: number, fromX: number, fromY: number): boolean {
    const rid = w.roomGrid[Math.floor(y)]?.[Math.floor(x)];
    // [threshold] A locked fight is fought inside it: a kiting bot that backs out
    // of the door only draws the room's answer (a circle under its feet) and
    // leaves the party a gun short. Leaving is allowed again once it is cleared.
    const from = w.roomGrid[Math.floor(fromY)]?.[Math.floor(fromX)];
    if (from !== undefined && from >= 0 && from !== rid) {
      const fight = w.rooms[from];
      if (fight && fight.locked && !fight.cleared && !fight.isStartRoom) return true;
    }
    if (rid === undefined || rid < 0) return false;
    if (w.roomBlocked[rid] !== 1 && w.puzzleBlocked?.[rid] !== 1) return false;
    if (from !== rid) return true;
    // The room's rim (door and wall row) maps to the room in the grid: a bot in
    // the doorway is not inside yet, and one pushed in (knockback, spacing) only
    // steps back toward the rim — never deeper into a fight no human opened.
    const r = w.rooms[rid];
    if (!r) return false;
    const depth = (ix: number, iy: number): number =>
      Math.min(ix - r.x, r.x + r.width - ix, iy - r.y, r.y + r.height - iy);
    return depth(x, y) > 1 && depth(x, y) > depth(fromX, fromY) + 0.01;
  }

  /**
   * Puzzle rooms (server/PuzzleDirector.ts). A bot never starts or solves one on
   * its own; it only helps where a body is the whole job — standing on the free
   * pressure plate while a human holds another — and otherwise gets out of the
   * way: inside a room whose puzzle is running, it walks back out of the door.
   */
  /** [coop] Takım odası: insan bir taştayken öbürünü tut, kolu insanla aynı anda çek. */
  private coopDuty(w: BotWorld, input: PlayerInput): boolean {
    const duty = w.coopDuty?.(this.player);
    if (!duty) return false;
    const st = this.player.state;
    const gx = duty.x + 0.5 - FOOT_DX;
    const gy = duty.y + 0.5 - FOOT_DY;
    if (duty.interact) input.interact = true;
    if (Math.floor(st.position.x + FOOT_DX) === duty.x && Math.floor(st.position.y + FOOT_DY) === duty.y
      && Math.abs(st.position.x - gx) < 0.25 && Math.abs(st.position.y - gy) < 0.25) return true;
    this.moveTo(w, gx, gy, 0.08);
    return true;
  }

  private puzzleDuty(w: BotWorld): boolean {
    const st = this.player.state;
    const width = w.tiles[0]?.length ?? 0;
    if (w.plateFor && width > 0) {
      const cell = w.plateFor(this.player, this.slot);
      if (cell >= 0) {
        const tx = cell % width;
        const ty = (cell - tx) / width;
        // Stand so the feet (what the plate reads) are on the plate's centre.
        const gx = tx + 0.5 - FOOT_DX;
        const gy = ty + 0.5 - FOOT_DY;
        if (Math.floor(st.position.x + FOOT_DX) === tx && Math.floor(st.position.y + FOOT_DY) === ty
          && Math.abs(st.position.x - gx) < 0.25 && Math.abs(st.position.y - gy) < 0.25) return true;
        this.moveTo(w, gx, gy, 0.08);
        return true;
      }
    }
    const pb = w.puzzleBlocked;
    if (!pb) return false;
    const rid = w.roomGrid[Math.floor(st.position.y)]?.[Math.floor(st.position.x)];
    if (rid === undefined || rid < 0 || pb[rid] !== 1) return false;
    const room = w.rooms.find((r) => r.id === rid);
    if (!room) return false;
    return this.stepOutOf(w, room);
  }

  /**
   * Inside (past the door row) a fight no human has opened — knockback or the
   * party's spacing can put a bot there from the doorway: walk back out.
   */
  private leaveClosedRoom(w: BotWorld): boolean {
    const st = this.player.state;
    const rid = w.roomGrid[Math.floor(st.position.y)]?.[Math.floor(st.position.x)];
    if (rid === undefined || rid < 0 || w.roomBlocked[rid] !== 1) return false;
    const room = w.rooms[rid];
    // A boss room is sealed until it opens (nobody inside), then the party's fight.
    if (!room || room.id !== rid || room.isBossRoom) return false;
    const x = st.position.x;
    const y = st.position.y;
    if (x < room.x + 1 || x >= room.x + room.width - 1 || y < room.y + 1 || y >= room.y + room.height - 1) return false;
    return this.stepOutOf(w, room);
  }

  /** Walk to the room's nearest door, then one step beyond it. */
  private stepOutOf(w: BotWorld, room: DungeonRoom): boolean {
    const st = this.player.state;
    const width = w.tiles[0]?.length ?? 0;
    let best = -1;
    let bestD = Infinity;
    let bx = 0;
    let by = 0;
    const x0 = room.x;
    const y0 = room.y;
    const x1 = room.x + room.width - 1;
    const y1 = room.y + room.height - 1;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        if (x !== x0 && x !== x1 && y !== y0 && y !== y1) continue;
        const t = w.tiles[y]?.[x];
        if (t !== 'door' && t !== 'door_locked') continue;
        const d = (x + 0.5 - st.position.x) ** 2 + (y + 0.5 - st.position.y) ** 2;
        if (d < bestD) {
          bestD = d;
          best = y * width + x;
          bx = x + (x === x0 ? -1 : x === x1 ? 1 : 0);
          by = y + (y === y0 ? -1 : y === y1 ? 1 : 0);
        }
      }
    }
    if (best < 0) return false;
    this.moveTo(w, bx + 0.5, by + 0.5, 0.3);
    return true;
  }

  /** A straight walk of `dist` tiles in a direction: no wall, no lava, no closed-off room. */
  private openWay(w: BotWorld, px: number, py: number, dx: number, dy: number, dist: number): boolean {
    const onLava = w.tiles[Math.floor(py)]?.[Math.floor(px)] === 'lava';
    for (let d = 0.35; d <= dist + 0.001; d += 0.35) {
      const x = px + dx * d;
      const y = py + dy * d;
      if (!this.standable(w, x, y)) return false;
      if (!onLava && w.tiles[Math.floor(y)]?.[Math.floor(x)] === 'lava') return false;
      if (this.blockedRoomAt(w, x, y, px, py)) return false;
    }
    return true;
  }

  /** Would a projectile reach that point? Only walls stop one. */
  private shotClear(w: BotWorld, tx: number, ty: number): boolean {
    const st = this.player.state;
    const dx = tx - st.position.x;
    const dy = ty - st.position.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const steps = Math.max(1, Math.ceil(dist / 0.4));
    for (let i = 1; i < steps; i++) {
      const f = i / steps;
      const t = w.tiles[Math.floor(st.position.y + dy * f)]?.[Math.floor(st.position.x + dx * f)];
      if (t === undefined || t === 'wall' || t === 'void') return false;
    }
    return true;
  }

  /** Head for a point: straight if the way is open, otherwise along a tile path. */
  private moveTo(w: BotWorld, gx: number, gy: number, stopDist: number): void {
    const st = this.player.state;
    const px = st.position.x;
    const py = st.position.y;
    const dx = gx - px;
    const dy = gy - py;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist <= stopDist || dist < 0.05) return;

    if (dist <= 9 && this.openWay(w, px, py, dx / dist, dy / dist, dist - Math.min(stopDist, dist - 0.1))) {
      this.mx = dx / dist;
      this.my = dy / dist;
      this.pathLen = 0;
      return;
    }

    const width = w.tiles[0]?.length ?? 0;
    const goal = Math.floor(gy) * width + Math.floor(gx);
    const stale = w.tick - this.pathTick;
    const wantPath = this.pathLen === 0 || this.pathIdx >= this.pathLen || goal !== this.pathGoal || stale > 60;
    // Throttled, failed searches included: an unreachable goal must not flood every tick.
    if (wantPath && stale >= BOT_TUNING.repathTicks) this.findPath(w, px, py, gx, gy);
    if (this.pathLen === 0) return;

    // Skip ahead to the furthest of the next few waypoints that is in plain sight.
    for (let look = Math.min(this.pathLen - 1, this.pathIdx + 3); look > this.pathIdx; look--) {
      const cell = this.path[look];
      const wx = (cell % width) + 0.5;
      const wy = Math.floor(cell / width) + 0.5;
      const ddx = wx - px;
      const ddy = wy - py;
      const dd = Math.sqrt(ddx * ddx + ddy * ddy);
      if (dd > 0.05 && this.openWay(w, px, py, ddx / dd, ddy / dd, dd)) {
        this.pathIdx = look;
        break;
      }
    }
    const cell = this.path[this.pathIdx];
    const wx = (cell % width) + 0.5;
    const wy = Math.floor(cell / width) + 0.5;
    const wdx = wx - px;
    const wdy = wy - py;
    const wd = Math.sqrt(wdx * wdx + wdy * wdy);
    if (wd < 0.3) {
      this.pathIdx++;
      if (this.pathIdx >= this.pathLen) return;
    }
    if (wd > 0.01) {
      this.mx = wdx / wd;
      this.my = wdy / wd;
    }
  }

  /**
   * Breadth-first search over the tile grid. Lava and closed-off rooms count as
   * walls (the generator guarantees a dry route everywhere that matters); only a
   * bot already standing in lava may path through it. When the goal itself
   * cannot be reached the path leads to the reachable tile nearest to it.
   */
  private findPath(w: BotWorld, px: number, py: number, gx: number, gy: number): void {
    const tiles = w.tiles;
    const height = tiles.length;
    const width = tiles[0]?.length ?? 0;
    this.pathLen = 0;
    this.pathIdx = 0;
    this.pathTick = w.tick;
    if (width === 0) return;
    ensureBfs(width * height);
    const sx = Math.floor(px);
    const sy = Math.floor(py);
    const tx = Math.floor(gx);
    const ty = Math.floor(gy);
    const start = sy * width + sx;
    const goal = ty * width + tx;
    this.pathGoal = goal;
    const startRoom = w.roomGrid[sy]?.[sx] ?? -1;

    const allowLava = tiles[sy]?.[sx] === 'lava';
    bfsGen++;
    let head = 0;
    let tail = 0;
    bfsQueue[tail++] = start;
    bfsStamp[start] = bfsGen;
    bfsPrev[start] = -1;
    let found = -1;
    let nearestCell = start;
    let nearestD = (sx - tx) * (sx - tx) + (sy - ty) * (sy - ty);
    while (head < tail) {
      const cur = bfsQueue[head++];
      if (cur === goal) { found = cur; break; }
      const cx = cur % width;
      const cy = (cur - cx) / width;
      for (let d = 0; d < 4; d++) {
        const nx = cx + (d === 0 ? 1 : d === 1 ? -1 : 0);
        const ny = cy + (d === 2 ? 1 : d === 3 ? -1 : 0);
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const idx = ny * width + nx;
        if (bfsStamp[idx] === bfsGen) continue;
        const t = tiles[ny][nx];
        if (isSolid(t)) continue;
        if (t === 'lava' && !allowLava) continue;
        const rid = w.roomGrid[ny]?.[nx] ?? -1;
        if (rid >= 0 && rid !== startRoom && (w.roomBlocked[rid] === 1 || w.puzzleBlocked?.[rid] === 1)) continue;
        bfsStamp[idx] = bfsGen;
        bfsPrev[idx] = cur;
        bfsQueue[tail++] = idx;
        const nd = (nx - tx) * (nx - tx) + (ny - ty) * (ny - ty);
        if (nd < nearestD) { nearestD = nd; nearestCell = idx; }
      }
    }
    const end = found >= 0 ? found : nearestCell;
    this.pathPartial = found < 0;
    if (end === start) return;
    // Walk back to the start, then lay the cells down in walking order.
    let length = 0;
    for (let node = end; node !== start && node !== -1; node = bfsPrev[node]) length++;
    // A path longer than the buffer keeps its first MAX_PATH steps.
    let node = end;
    for (let i = length; i > MAX_PATH; i--) node = bfsPrev[node];
    const kept = Math.min(length, MAX_PATH);
    for (let i = kept - 1; i >= 0; i--) {
      this.path[i] = node;
      node = bfsPrev[node];
    }
    this.pathLen = kept;
  }

  /** Last word on movement: spacing, the rooms and lava bots keep out of, and getting unstuck. */
  private applyMove(w: BotWorld, input: PlayerInput): void {
    const st = this.player.state;
    const px = st.position.x;
    const py = st.position.y;
    let mx = this.mx;
    let my = this.my;

    // Do not stand inside a teammate: a small push apart when idle or walking.
    if (!this.evading) {
      const spacing = this.threatCount > 0 ? BOT_SPACING_FIGHT : BOT_SPACING;
      for (const p of w.players.values()) {
        if (p === this.player || !p.state.alive) continue;
        const dx = px - p.state.position.x;
        const dy = py - p.state.position.y;
        const d2 = dx * dx + dy * dy;
        // Heroes are drawn about 1.3-1.5 tiles wide with a wider name tag: keep
        // ~2 tiles apart (PLAYER_SPACING.minDist) so the party reads as four figures.
        const sp = !p.state.isBot && this.threatCount > 0 ? BOT_SPACING_HUMAN_FIGHT : spacing;
        if (d2 >= sp * sp || d2 < 0.0001) continue;
        const d = Math.sqrt(d2);
        const push = ((sp - d) / sp) * 0.9;
        mx += (dx / d) * push;
        my += (dy / d) * push;
      }
    }

    // Unstick: a bot that has been pushing against something for a while steps
    // toward the middle of its tile (or sideways) and plans the route again.
    const frozen = st.hitStopTicks > 0 || st.stunTicks > 0 || st.knockbackTicks > 0;
    if (this.shakeTicks > 0) {
      this.shakeTicks--;
      mx = this.shakeX;
      my = this.shakeY;
    } else if (!frozen && (Math.abs(this.mx) > 0.1 || Math.abs(this.my) > 0.1)) {
      const moved = Math.abs(px - this.lastX) + Math.abs(py - this.lastY);
      this.stuck = moved < 0.02 ? this.stuck + 1 : 0;
      if (this.stuck >= BOT_TUNING.stuckTicks) {
        this.stuck = 0;
        this.pathLen = 0;
        this.pathTick = -999;
        const cx = Math.floor(px) + 0.5 - px;
        const cy = Math.floor(py) + 0.5 - py;
        const cm = Math.sqrt(cx * cx + cy * cy);
        if (cm > 0.15) {
          this.shakeX = cx / cm;
          this.shakeY = cy / cm;
          this.shakeTicks = Math.ceil(cm / this.speedPerTick());
        } else {
          const a = Math.random() * Math.PI * 2;
          this.shakeX = Math.cos(a);
          this.shakeY = Math.sin(a);
          this.shakeTicks = BOT_TUNING.shakeTicks;
        }
      }
    } else {
      this.stuck = 0;
    }
    this.lastX = px;
    this.lastY = py;

    const mag = Math.sqrt(mx * mx + my * my);
    if (mag < 0.05) return;
    if (mag > 1) {
      mx /= mag;
      my /= mag;
    }

    // Never step onto lava or into a room the humans have not opened. Try the
    // move, then each axis on its own, then give up for this tick.
    const look = 0.5;
    if (this.stepAllowed(w, px, py, px + mx * look, py + my * look)) {
      // fine as is
    } else if (Math.abs(mx) > 0.1 && this.stepAllowed(w, px, py, px + Math.sign(mx) * look, py)) {
      my = 0;
      mx = Math.sign(mx);
    } else if (Math.abs(my) > 0.1 && this.stepAllowed(w, px, py, px, py + Math.sign(my) * look)) {
      mx = 0;
      my = Math.sign(my);
    } else {
      input.dodge = false;
      return;
    }

    input.dx = mx;
    input.dy = my;
    input.sprint = this.sprint && !input.attack;
  }

  private stepAllowed(w: BotWorld, px: number, py: number, nx: number, ny: number): boolean {
    const here = w.tiles[Math.floor(py)]?.[Math.floor(px)];
    if (here !== 'lava') {
      // Sample the whole stride: the far point alone lets a diagonal clip the
      // corner of a lava tile on the way.
      for (let f = 0.25; f <= 1.001; f += 0.25) {
        const x = px + (nx - px) * f;
        const y = py + (ny - py) * f;
        if (w.tiles[Math.floor(y)]?.[Math.floor(x)] === 'lava') return false;
      }
    }
    return !this.blockedRoomAt(w, nx, ny, px, py);
  }
}

// =============================================================================
// Choices made outside the tick: talents, blessings, the shop
// =============================================================================

/** First boon on the class's list; never a pact. Null when only pacts are on offer. */
export function botPickBlessing(player: Player, offer: readonly BlessingId[]): BlessingId | null {
  for (const id of BOT_BLESSING_ORDER[player.state.class]) {
    if (offer.includes(id)) return id;
  }
  for (const id of offer) if (BLESSINGS[id].kind === 'boon') return id;
  return null;
}

/** How much a bot of this class wants an upgrade's effect, per gold spent. */
function upgradeValue(cls: PlayerClass, item: ShopItem): number {
  const e = item.effect;
  const role = BOT_ROLE[cls];
  const caster = cls === 'mage' || cls === 'healer' || cls === 'alchemist';
  let value = 0;
  value += (e.attack ?? 0) * (role === 'support' ? 6 : 10);
  value += (e.defense ?? 0) * (role === 'tank' ? 7 : 4);
  value += (e.maxHp ?? 0) * (role === 'tank' ? 1.6 : 1.2);
  value += (e.maxMana ?? 0) * (caster ? 1.8 : 0.2);
  value += (e.speed ?? 0) * 150;
  return value / Math.max(1, item.cost);
}

/**
 * What a bot buys from this stock, best first: a potion if it is hurt, then the
 * upgrades its role gets most out of. GameRoom runs each id through the normal
 * purchase path, which checks gold, requirements and the per-run cap.
 */
export function botShoppingList(player: Player, stock: readonly ShopItem[], out: string[]): void {
  out.length = 0;
  const st = player.state;
  let gold = st.gold;
  if (st.hp / Math.max(1, st.maxHp) < BOT_TUNING.shopHealRatio) {
    let potion: ShopItem | null = null;
    for (const item of stock) {
      if (item.type !== 'consumable' || !item.effect.hp || item.cost > gold) continue;
      if ((item.levelRequirement ?? 1) > st.level) continue;
      if (!potion || item.effect.hp > (potion.effect.hp ?? 0)) potion = item;
    }
    if (potion) {
      out.push(potion.id);
      gold -= potion.cost;
    }
  }
  for (let n = 0; n < BOT_TUNING.shopMaxUpgrades; n++) {
    let best: ShopItem | null = null;
    let bestValue = 0;
    for (const item of stock) {
      if (item.type !== 'upgrade' || item.cost > gold) continue;
      if ((item.levelRequirement ?? 1) > st.level) continue;
      if (out.includes(item.id)) continue;
      const value = upgradeValue(st.class, item);
      if (value > bestValue) {
        bestValue = value;
        best = item;
      }
    }
    if (!best) break;
    out.push(best.id);
    gold -= best.cost;
  }
}

// ---------------------------------------------------------------------------
// Build kartları (shared/relics.ts): bot da "üçten birini" seçer.
// ---------------------------------------------------------------------------

/** Rolün sevdiği etiketler — set bonusuna doğru toplar. */
const BOT_TAG_TASTE: Record<BotRole, readonly RelicTag[]> = {
  tank: ['shield', 'coop', 'fire'],
  flanker: ['crit', 'poison', 'speed'],
  ranged: ['crit', 'fire', 'mana', 'summon', 'ice'],
  support: ['coop', 'mana', 'shield', 'summon'],
};

const RARITY_SCORE: Record<keyof typeof RELIC_RARITY, number> = { common: 5, rare: 7, epic: 9, legendary: 12 };

/**
 * How much a bot wants one card. A talent of its own branch is the steady
 * choice; a relic that opens a set or evolves the weapon in hand beats it, and
 * an upgrade of something already owned is worth a bit more than a fresh common.
 */
export function botCardScore(player: Player, cardId: string, owned: readonly RelicStack[]): number {
  const kind = cardKind(cardId);
  const id = cardPayload(cardId);
  const role = BOT_ROLE[player.state.class];
  if (kind === 'talent') {
    const branch = player.state.talentBranch ?? BOT_TALENT_BRANCH[player.state.class];
    const talent = TALENT_TREE[player.state.class].find((t) => t.id === id);
    // Talents are the spine of a build: only a relic that unlocks an evolution beats one.
    return talent?.branch === branch ? 13 : 6;
  }
  if (kind === 'boon') {
    if (id === 'guc') return role === 'support' ? 3 : 4.5;
    if (id === 'dayaniklilik') return role === 'tank' ? 4.5 : 3.5;
    if (id === 'odak') return role === 'tank' ? 2.5 : 3.5;
    return 2; // hazine
  }
  if (kind !== 'relic' || !isRelicId(id)) return 0;
  const def = RELICS[id];
  const have = owned.find((r) => r.id === id);
  if (have && have.rank >= RELIC_MAX_RANK) return 0;
  let score = RARITY_SCORE[def.rarity];
  const taste = BOT_TAG_TASTE[role];
  for (const tag of def.tags) if (taste.includes(tag)) score += 1.5;
  if (have) {
    score += 0.5;
  } else {
    const counts = computeBuild(owned).tagCounts;
    for (const tag of def.tags) {
      const n = counts[tag] + 1;
      if (SET_BONUSES[tag].some((b) => b.need === n)) score += 3;
    }
    const evo = evolutionOfRelic(id);
    if (evo && evo.weaponId === player.getWeapon().id) score += 8;
  }
  return score;
}

/** The best card for this bot, or null for an empty hand. */
export function botPickCard(player: Player, cards: readonly string[], owned: readonly RelicStack[]): string | null {
  let best: string | null = null;
  let bestScore = -Infinity;
  for (const c of cards) {
    const sc = botCardScore(player, c, owned);
    if (sc > bestScore) { bestScore = sc; best = c; }
  }
  return best;
}
