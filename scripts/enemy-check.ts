/**
 * Enemy checks — sunucusuz. The third enemy pass end to end: the nine new
 * monsters, boss phases (phase-change beat, adds, Çaresizlik, signatures),
 * difficulty scaling (telegraph floor, ability haste, extra shapes, elite
 * density), Güç Küreleri, and the Derin Zindan mode.
 *
 * Data checks read shared/ directly; behaviour checks drive the real Monster,
 * PowerUpDirector and GameRoom classes with a recording stand-in for Socket.IO.
 *
 *   npx tsx scripts/enemy-check.ts      (npm run check:enemies)
 */
import type { Server, Socket } from 'socket.io';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { GameRoom } from '../server/GameRoom';
import { Monster } from '../server/entities/Monster';
import { Player } from '../server/entities/Player';
import { PowerUpDirector } from '../server/PowerUpDirector';
import { scaleTelegraph } from '../server/entities/MonsterAI';
import {
  MONSTER_STATS, ATTACK_PROFILES, MONSTER_NAMES, MONSTER_ROLE, MONSTER_POOL_BY_FLOOR, firstSpawnFloor,
  monsterPoolFor, ABYSS_POOL_EXTRA, composePack, canBeElite,
  BOSS_PHASES, BOSS_PHASE_ADDS, BOSS_PHASE_NAMES, BOSS_PHASE_SHIFT_TICKS, BOSS_PHASE_SHIFT_DAMAGE_TAKEN,
  bossPhaseName, isDesperationPhase, bossPhaseCount, BOSS_PHASE_LINES,
  DIFFICULTIES, DIFFICULTY_ORDER, TELEGRAPH_MIN_TICKS, BOSS_TUNING,
  ELITE_AFFIXES, ELITE_AFFIX_POOL,
  DANGER_RING, DANGER_CIRCLE, dangerContains,
  POWER_UPS, POWER_UP_ORDER, POWER_TUNING, pickPowerUp,
  GAME_MODES, MODE_ORDER, POSTGAME_MODES, firstFloor, nextFloor, isBossFloor, isFinalFloor, themeFloorOf,
  ABYSS_FIRST_FLOOR, ABYSS_LAST_FLOOR, ABYSS_BOSS_FLOORS, floorLore, ABYSS_FLOOR_LORE, STORY_BOSS_BY_FLOOR,
  type MonsterType, type TileType, type DangerState, type LootState,
} from '../shared/types';

import { check, section, finish } from './lib/check';

const NEW: MonsterType[] = [
  'grave_hound', 'dark_nun', 'chain_jailer', 'goblin_bombardier', 'deep_spawner',
  'rift_assassin', 'crystal_golem', 'heresiarch', 'ember_elemental', 'star_wisp', 'throne_guard',
];
const STORY_BOSSES: MonsterType[] = ['boss_forge_guardian', 'boss_spider_queen', 'boss_stone_warden', 'boss_flame_knight', 'boss_demon'];
const KEEPERS: MonsterType[] = ['boss_goblin_king', 'boss_hag', 'boss_spriggan', 'boss_cinder_dragon'];
const ALL_BOSSES = [...STORY_BOSSES, ...KEEPERS];

const openFloor = (size = 48): TileType[][] =>
  Array.from({ length: size }, () => Array.from({ length: size }, () => 'floor' as TileType));
const target = (x: number, y: number, id = 'p1') => ({ id, position: { x, y }, alive: true });

// ---------------------------------------------------------------------------
section('New monsters: catalogue');
{
  const credits = readFileSync(join(__dirname, '..', 'public', 'art', 'CREDITS.md'), 'utf8');
  for (const t of NEW) {
    const s = MONSTER_STATS[t];
    const token = join(__dirname, '..', 'public', 'art', 'tokens', `mon_${t}.webp`);
    const problems: string[] = [];
    if (!(s && s.hp > 0 && s.attack > 0 && s.speed > 0)) problems.push('stats');
    if (!ATTACK_PROFILES[t] || ATTACK_PROFILES[t].windupTicks < 6) problems.push('telegraphed attack');
    if (!MONSTER_NAMES[t]?.name) problems.push('name');
    if (!MONSTER_ROLE[t]) problems.push('role');
    if (firstSpawnFloor(t) === 0) problems.push('pool');
    if (!existsSync(token)) problems.push('token');
    if (!credits.includes(`mon_${t}.webp`)) problems.push('credit');
    check(`${t} (${MONSTER_NAMES[t]?.name}) is complete`, problems.length === 0, problems.join(', '));
  }
  const acts = new Set(NEW.map((t) => { const f = firstSpawnFloor(t); return f <= 4 ? 1 : f <= 7 ? 2 : 3; }));
  check('new monsters reach all three acts', acts.size === 3);
  check('floor 1 is still the tutorial floor', MONSTER_POOL_BY_FLOOR[1].every((e) => !NEW.includes(e.type)));
  // composePack: back line capped at half the pack, no more than two of one non-swarm type.
  let worstBack = 0; let worstSame = 0;
  for (let floor = 2; floor <= 10; floor++) {
    for (let i = 0; i < 200; i++) {
      const pack = composePack(MONSTER_POOL_BY_FLOOR[floor], 6);
      const back = pack.filter((t) => MONSTER_ROLE[t] === 'ranged' || MONSTER_ROLE[t] === 'support').length;
      worstBack = Math.max(worstBack, back);
      const counts = new Map<MonsterType, number>();
      for (const t of pack) if (MONSTER_ROLE[t] !== 'swarm') counts.set(t, (counts.get(t) ?? 0) + 1);
      for (const c of counts.values()) worstSame = Math.max(worstSame, c);
    }
  }
  check('composePack keeps the back line to half a pack', worstBack <= 3, String(worstBack));
  check('composePack never stacks three of one non-swarm type', worstSame <= 2, String(worstSame));
}

// ---------------------------------------------------------------------------
section('New monsters: behaviour');
{
  // Each new monster, next to a player for 30 s, does its thing and every
  // damaging ground shape it asks for is shown for at least the telegraph floor.
  for (const t of NEW) {
    const tiles = openFloor();
    const m = new Monster(t, { x: 20, y: 20 }, 0);
    const players = [target(23, 20), target(17, 22, 'p2')];
    let acted = 0; let shortest = Infinity;
    for (let i = 0; i < 600 && m.state.alive; i++) {
      const res = m.update(players, tiles);
      if (res || m.pendingProjectile || m.dangerRequests.length || m.summonRequests.length
        || m.allyHeals.length || m.hookPulls.length || m.aoeHits.length || m.castTicks > 0 || m.state.attackPhase !== 'idle') acted++;
      for (const d of m.dangerRequests) if ((d.damage ?? 0) > 0) shortest = Math.min(shortest, d.armTicks);
      m.dangerRequests.length = 0;
      m.summonRequests.length = 0;
      m.allyHeals.length = 0;
      m.hookPulls.length = 0;
      m.pendingProjectile = null;
    }
    check(`${t} acts against a nearby party`, acted > 10, String(acted));
    if (shortest !== Infinity) check(`${t} ground shapes are readable (≥${TELEGRAPH_MIN_TICKS} ticks)`, shortest >= TELEGRAPH_MIN_TICKS, String(shortest));
  }
  // Ring: the inside is safe, the band hurts, outside is safe.
  const ring: DangerState = {
    id: 'r', kind: 'crystal', shape: DANGER_RING, position: { x: 10, y: 10 }, radius: 3, inner: 2,
    dirX: 1, dirY: 0, length: 0, armLeft: 0, armTotal: 10, lingerLeft: 0, lingerTotal: 0,
  };
  check('a ring hurts its band only', !dangerContains(ring, 10, 10) && dangerContains(ring, 12.5, 10) && !dangerContains(ring, 13.6, 10));
}

// --- Socket.IO stand-in ---
const broadcasts: Array<{ event: string; data: unknown }> = [];
const io: Server = Object.assign(Object.create(null), {
  to: () => ({ emit: (event: string, data: unknown) => { broadcasts.push({ event, data: Array.isArray(data) ? data.slice() : data }); } }),
});
const socket = (id: string): Socket => Object.assign(Object.create(null), { id, emit: () => {}, join: () => {} });
function soloRun(difficulty: 'easy' | 'normal' | 'hard' | 'nightmare' = 'normal') {
  const room = new GameRoom(io, 'ENMY', () => {});
  room.isSolo = true;
  room.addPlayer(socket('s'), 'Tek');
  room.skipToClassSelect();
  room.handleSetDifficulty('s', difficulty);
  room.handleClassSelect('s', 'warrior');
  room.handleReady('s');
  return room;
}
const tick = (room: GameRoom, n = 1) => { for (let i = 0; i < n; i++) room['gameTick'](); };
/** Clear the floor, put the player and the given monsters in one room. */
function arena(room: GameRoom, types: MonsterType[]): { player: Player; monsters: Monster[] } {
  const rooms = room['rooms'];
  const r = rooms.filter((x) => !x.isStartRoom).sort((a, b) => b.width * b.height - a.width * a.height)[0];
  room['monsters'].clear();
  for (const x of rooms) x.monsterIds = [];
  const player = room['players'].get('s')!;
  player.state.position.x = r.centerX + 2;
  player.state.position.y = r.centerY;
  const monsters = types.map((t, i) => room['createScaledMonster'](t, { x: r.centerX - 1 - i, y: r.centerY + (i % 2) }, r));
  return { player, monsters };
}

section('New monsters: in a room');
{
  // Kara Rahibe heals a wounded ally (never a boss).
  const room = soloRun();
  const { player, monsters } = arena(room, ['dark_nun', 'skeleton']);
  const [nun, skel] = monsters;
  player.state.position.x = nun.state.position.x + 9; // far enough that nobody swings
  skel.state.hp = Math.floor(skel.state.maxHp * 0.3);
  const before = skel.state.hp;
  for (let i = 0; i < 400 && skel.state.hp <= before; i++) {
    skel.state.position.x = nun.state.position.x - 1;
    skel.state.position.y = nun.state.position.y;
    tick(room);
  }
  check('Kara Rahibe closes an ally\'s wounds', skel.state.hp > before, `${before} → ${skel.state.hp}`);
}
{
  // Zincirli Dev drags whoever its chain catches.
  const room = soloRun();
  const { player, monsters } = arena(room, ['chain_jailer']);
  const jailer = monsters[0];
  let pulled = false;
  for (let i = 0; i < 800 && !pulled; i++) {
    // The mace's hit frames would (rightly) shrug off the chain; this test is about the chain.
    player['immunityTicks'] = 0;
    const before = Math.hypot(player.state.position.x - jailer.state.position.x, player.state.position.y - jailer.state.position.y);
    tick(room);
    const after = Math.hypot(player.state.position.x - jailer.state.position.x, player.state.position.y - jailer.state.position.y);
    if (before - after > 0.25 && player.state.velocity.x === 0) pulled = true;
    if (before - after > 0.4) pulled = true;
    player.state.hp = player.state.maxHp;
    if (i % 60 === 0) {
      // A clear row of the room (shaped rooms have pillars), so nothing sits in the lane.
      const r = room['rooms'].find((x) => x.id === jailer.roomId)!;
      const tiles = room['tiles'];
      let cx = r.centerX + 0.5;
      let cy = r.centerY + 0.5;
      for (let y = r.y + 1; y < r.y + r.height - 1; y++) {
        for (let x = r.x + 4; x < r.x + r.width - 4; x++) {
          let clear = true;
          for (let k = -4; k <= 4 && clear; k++) for (let j = -1; j <= 1 && clear; j++) clear = tiles[y + j]?.[x + k] === 'floor';
          if (clear) { cx = x + 0.5; cy = y + 0.5; y = Infinity; break; }
        }
      }
      jailer.state.position.x = cx - 2.5; jailer.state.position.y = cy;
      player.state.position.x = cx + 2.5; player.state.position.y = cy;
      jailer.abilityCd = 0;
      jailer.castTicks = 0;
    }
  }
  check('Zincirli Dev pulls a player in', pulled);
}
{
  // Sapkın Başrahip's brand walks with its player, then locks in place.
  const tiles = openFloor();
  const m = new Monster('heresiarch', { x: 20, y: 20 }, 0);
  const players = [target(26, 20)];
  let brand: { followId?: string; lockTicks?: number; armTicks: number } | null = null;
  for (let i = 0; i < 600 && !brand; i++) {
    m.update(players, tiles);
    for (const d of m.dangerRequests) if (d.kind === 'brand') brand = d;
    m.dangerRequests.length = 0;
    m.pendingProjectile = null;
  }
  check('Sapkın Başrahip brands a player (follows, then locks before it bursts)',
    !!brand && brand.followId === 'p1' && (brand.lockTicks ?? 0) > 0 && (brand.lockTicks ?? 0) < brand.armTicks);
}

// ---------------------------------------------------------------------------
section('Elites');
{
  for (const id of ['molten', 'blinking', 'berserk'] as const) {
    check(`new affix ${ELITE_AFFIXES[id].name} is in the pool`, ELITE_AFFIX_POOL.includes(id));
  }
  // Second affix on Kâbus/Zor, never on Kolay.
  const count = (diff: 'easy' | 'normal' | 'hard' | 'nightmare') => {
    let two = 0;
    for (let i = 0; i < 400; i++) {
      const m = new Monster('skeleton', { x: 5, y: 5 }, 0);
      m.makeElite(9);
      m.applyTier(DIFFICULTIES[diff]);
      if (m.state.eliteAffix2) two++;
    }
    return two / 400;
  };
  const easy = count('easy'); const hard = count('hard'); const nightmare = count('nightmare');
  check('elites carry a second affix more often the harder it gets', easy === 0 && hard > 0.15 && nightmare > hard,
    `${easy.toFixed(2)} / ${hard.toFixed(2)} / ${nightmare.toFixed(2)}`);
}

// ---------------------------------------------------------------------------
section('Difficulty');
{
  check('telegraphs: Kolay longer, Kâbus shorter, never under the floor',
    scaleTelegraph(20, DIFFICULTIES.easy.telegraphMult) > 20 && scaleTelegraph(20, DIFFICULTIES.nightmare.telegraphMult) < 20
    && scaleTelegraph(7, DIFFICULTIES.nightmare.telegraphMult) >= TELEGRAPH_MIN_TICKS
    && scaleTelegraph(4, DIFFICULTIES.nightmare.telegraphMult) === 4);
  check('difficulty order: haste and boss extras grow, cooldowns shrink',
    DIFFICULTY_ORDER.every((d, i) => i === 0 || (DIFFICULTIES[d].abilityHaste >= DIFFICULTIES[DIFFICULTY_ORDER[i - 1]].abilityHaste
      && DIFFICULTIES[d].attackCooldownMult <= DIFFICULTIES[DIFFICULTY_ORDER[i - 1]].attackCooldownMult
      && DIFFICULTIES[d].bossExtra >= DIFFICULTIES[DIFFICULTY_ORDER[i - 1]].bossExtra)));
  // A Kâbus monster's windup is really shorter than a Kolay one's.
  const windup = (d: 'easy' | 'nightmare') => {
    const m = new Monster('skeleton', { x: 10, y: 10 }, 0);
    m.applyTier(DIFFICULTIES[d]);
    const tiles = openFloor();
    const players = [target(10.8, 10)];
    for (let i = 0; i < 60; i++) {
      m.update(players, tiles);
      if (m.state.attackPhase === 'windup') return m.attackPhaseDuration;
    }
    return -1;
  };
  const we = windup('easy'); const wn = windup('nightmare');
  check('a Kâbus windup is shorter than a Kolay one', we > 0 && wn > 0 && wn < we, `${we} vs ${wn}`);
  // Room difficulty reaches every monster once (ContentDirector).
  const room = soloRun('nightmare');
  const { monsters } = arena(room, ['goblin']);
  tick(room, 2);
  check('the room\'s tier is applied to its monsters', monsters[0].tierApplied === DIFFICULTIES.nightmare);
}

// ---------------------------------------------------------------------------
section('Bosses');
{
  for (const t of ALL_BOSSES) {
    const steps = BOSS_PHASES[t] ?? [];
    const n = bossPhaseCount(t);
    check(`${t}: a last phase (Çaresizlik) under 20%`, steps.length >= 2 && steps[steps.length - 1] <= 0.2 && isDesperationPhase(t, n - 1));
    check(`${t}: every phase has a title card name`, (BOSS_PHASE_NAMES[t]?.length ?? 0) >= n && Array.from({ length: n }, (_, i) => bossPhaseName(t, i)).every((s) => s.length > 2));
    check(`${t}: phase-change adds defined`, !!BOSS_PHASE_ADDS[t] && MONSTER_STATS[BOSS_PHASE_ADDS[t]!.type] !== undefined);
    check(`${t}: speaks on its last phase`, !!BOSS_PHASE_LINES[t]?.[n - 1]);
  }
  // The phase-change beat: plants, roars, cuts damage taken, calls adds, drops a power orb.
  for (const t of ALL_BOSSES) {
    const tiles = openFloor();
    const m = new Monster(t, { x: 20, y: 20 }, 0);
    m.scaleForPlayerCount(2);
    const players = [target(22, 20), target(18, 21, 'p2')];
    m.update(players, tiles);
    const first = (BOSS_PHASES[t] ?? [0.5])[0];
    m.state.hp = Math.floor(m.state.maxHp * (first - 0.02));
    m.update(players, tiles);
    const shift = m.phaseShiftTicks;
    const adds = m.summonRequests.filter((r) => r.type === BOSS_PHASE_ADDS[t]?.type).length;
    const roar = m.dangerRequests.some((d) => d.kind === 'void' && d.shape === DANGER_CIRCLE);
    const hp = m.state.hp;
    m.takeDamage(1000, 'normal', 'physical', 'p1');
    const taken = hp - m.state.hp;
    check(`${t}: phase change is a beat (roar, adds, orb, damage cut)`,
      shift > 0 && shift <= BOSS_PHASE_SHIFT_TICKS && roar && adds >= (BOSS_PHASE_ADDS[t]?.count ?? 1) && m.powerDrops === 1
      && taken < 1000 * BOSS_PHASE_SHIFT_DAMAGE_TAKEN + 50,
      `shift ${shift}, roar ${roar}, adds ${adds}, orbs ${m.powerDrops}, taken ${taken}`);
    // Last phase: Çaresizlik speeds the clocks up.
    m.phaseShiftTicks = 0;
    const steps = BOSS_PHASES[t]!;
    const haste = m.abilityHaste;
    m.state.hp = Math.max(1, Math.floor(m.state.maxHp * (steps[steps.length - 1] - 0.02)));
    for (let i = 0; i < 6; i++) m.update(players, tiles); // past the hit-stop of the hit above
    check(`${t}: Çaresizlik is faster`, m.desperate && m.abilityHaste > haste, `desperate ${m.desperate}, haste ${haste} → ${m.abilityHaste}`);
  }
  // Durana ceza: from phase 1 a player who stands still gets a circle; one who moves does not.
  for (const t of ALL_BOSSES) {
    const tiles = openFloor();
    const run = (moving: boolean): number => {
      const m = new Monster(t, { x: 20, y: 20 }, 0);
      const p = target(25, 20);
      m.state.bossPhase = 1;
      let still = 0;
      for (let i = 0; i < 400; i++) {
        m.state.hp = Math.floor(m.state.maxHp * ((BOSS_PHASES[t] ?? [0.5])[0] - 0.02));
        m.state.position.x = 20; m.state.position.y = 20;
        if (moving) p.position.y = 20 + 3 * Math.sin(i / 8);
        m.update([p], tiles);
        for (const d of m.dangerRequests) if (d.kind === 'void' && Math.hypot(d.x - p.position.x, d.y - p.position.y) < 0.01 && d.radius === BOSS_TUNING.stillRadius) still++;
        m.dangerRequests.length = 0; m.summonRequests.length = 0; m.aoeHits.length = 0;
      }
      return still;
    };
    const stood = run(false);
    const moved = run(true);
    check(`${t}: standing still is punished, moving is not`, stood >= 3 && moved === 0, `still ${stood}, moving ${moved}`);
  }
  // Kâbus only: Lanet İzi — a dead room monster leaves a telegraphed circle.
  check('only Kâbus has a death mark (Lanet İzi), shown in its description',
    DIFFICULTY_ORDER.every((d) => (DIFFICULTIES[d].deathMark !== null) === (d === 'nightmare'))
    && DIFFICULTIES.nightmare.description.includes('Lanet İzi')
    && (DIFFICULTIES.nightmare.deathMark?.armTicks ?? 0) >= TELEGRAPH_MIN_TICKS * 2);
  for (const d of ['normal', 'nightmare'] as const) {
    const room = soloRun(d);
    const { player, monsters } = arena(room, ['skeleton']);
    player.state.position.x += 6;
    const before = [...room['content'].dangerStates()].length;
    room['handleMonsterKilled'](monsters[0], 's');
    const marks = [...room['content'].dangerStates()].filter((z) => z.state.kind === 'hex').length;
    check(`${d}: a kill ${d === 'nightmare' ? 'leaves' : 'does not leave'} a Lanet İzi`, d === 'nightmare' ? marks === 1 : marks === 0, `${before} → ${marks}`);
  }

  // Signatures: each story boss shows its own pattern once its phase is reached.
  const signature = (t: MonsterType, phase: number, ticks: number, test: (m: Monster) => boolean): boolean => {
    const tiles = openFloor();
    const m = new Monster(t, { x: 20, y: 20 }, 0);
    m.scaleForPlayerCount(2);
    const players = [target(24, 20), target(16, 21, 'p2')];
    const steps = BOSS_PHASES[t]!;
    m.state.hp = Math.floor(m.state.maxHp * (steps[phase - 1] - 0.02));
    m.update(players, tiles);
    m.phaseShiftTicks = 0;
    for (let i = 0; i < ticks; i++) {
      m.update(players, tiles);
      if (test(m)) return true;
      m.dangerRequests.length = 0;
      m.summonRequests.length = 0;
      m.pendingProjectile = null;
      m.state.hp = Math.max(m.state.hp, Math.floor(m.state.maxHp * (steps[phase - 1] - 0.05)));
    }
    return false;
  };
  check('Dorvan: Örs Dalgası rings', signature('boss_forge_guardian', 1, 400, (m) => m.dangerRequests.some((d) => d.shape === DANGER_RING)));
  check('Selvira: brood sacs (bound Derin Döl)', signature('boss_spider_queen', 1, 500, (m) => m.summonRequests.some((r) => r.type === 'deep_spawner' && r.bound)));
  check('Miran: Mühür Taşları raise the shield', signature('boss_stone_warden', 1, 300,
    (m) => { const s = m.summonRequests.some((r) => r.type === 'crystal_golem' && r.bound); if (s) m.raisedAlive = 2; return m.raisedAlive > 0 && m.shieldActive; }));
  check('Kael: Kor Mührü brand follows a player', signature('boss_flame_knight', 1, 400, (m) => m.dangerRequests.some((d) => d.kind === 'brand' && !!d.followId)));
  check('Karanmir: Kadim Halkalar', signature('boss_demon', 3, 400, (m) => m.dangerRequests.some((d) => d.shape === DANGER_RING)));
  check('Karanmir: Son Nefes rains on the party', signature('boss_demon', 4, 300, (m) => m.dangerRequests.filter((d) => d.kind === 'fire' && d.shape === DANGER_CIRCLE).length >= 2));
  check('Gorbak Reis: barrels roll down lanes', signature('boss_goblin_king', 1, 400, (m) => m.dangerRequests.some((d) => d.kind === 'blast' && d.shape === 1)));
  // Kâbus adds one more phase-change add than Normal (bossExtra).
  const addsAt = (d: 'normal' | 'nightmare') => {
    const m = new Monster('boss_flame_knight', { x: 20, y: 20 }, 0);
    m.applyTier(DIFFICULTIES[d]);
    const players = [target(22, 20)];
    m.update(players, openFloor());
    m.state.hp = Math.floor(m.state.maxHp * 0.5);
    m.update(players, openFloor());
    return m.summonRequests.filter((r) => r.type === 'ember_elemental').length;
  };
  check('Kâbus: phase changes call one more add', addsAt('nightmare') === addsAt('normal') + 1, `${addsAt('normal')} → ${addsAt('nightmare')}`);
  // In a real room the phase orb lands on the floor.
  const room = soloRun();
  const { player: hero, monsters } = arena(room, ['boss_goblin_king']);
  const king = monsters[0];
  tick(room, 2);
  king.state.hp = Math.floor(king.state.maxHp * 0.45);
  tick(room, 3);
  const orbs = room['content'].powerups.getRecord();
  // The orb lands ~3 tiles away; a hero standing there may already have picked it up.
  const grabbed = Object.keys(hero.state.powers ?? {}).length > 0;
  check('a boss phase change leaves a power orb', (!!orbs && Object.keys(orbs).length >= 1) || grabbed,
    `orbs ${Object.keys(orbs ?? {}).length}, powers ${Object.keys(hero.state.powers ?? {}).join(',')}`);
}

// ---------------------------------------------------------------------------
section('Güç Küreleri');
{
  check('six powers, all named and timed', POWER_UP_ORDER.length === 6 && POWER_UP_ORDER.every((id) => POWER_UPS[id].name.length > 2 && POWER_UPS[id].durationTicks > 0));
  check('weighted pick covers every power', new Set(Array.from({ length: 200 }, (_, i) => pickPowerUp(i / 200))).size === 6);
  const players = new Map<string, Player>();
  const a = new Player('a', 'A', { x: 10, y: 10 });
  const b = new Player('b', 'B', { x: 12, y: 10 });
  const c = new Player('c', 'C', { x: 30, y: 30 });
  for (const p of [a, b, c]) { p.selectClass('warrior'); players.set(p.state.id, p); }
  const monsters = new Map<string, Monster>();
  const mob = new Monster('skeleton', { x: 13, y: 10 }, 0);
  monsters.set(mob.state.id, mob);
  const loot = new Map<string, LootState>();
  loot.set('g', { id: 'g', type: 'gold', position: { x: 15, y: 10 }, value: 5 });
  const dir = new PowerUpDirector({ players, monsters, lootItems: () => loot });
  const baseCd = a.getAttackCooldownTicks();
  const baseCrit = a.getCritStats().chance;
  dir.drop({ x: 10, y: 10 }, 'fury');
  dir.update();
  check('stepping on an orb grants its power', (a.state.powers?.fury ?? 0) > 0);
  check('a teammate close by shares it, shorter', (b.state.powers?.fury ?? 0) > 0 && (b.state.powers?.fury ?? 0) < (a.state.powers?.fury ?? 0));
  check('a teammate far away does not', c.state.powers?.fury === undefined);
  check('Öfke: faster basic attacks', a.getAttackCooldownTicks() < baseCd, `${baseCd} → ${a.getAttackCooldownTicks()}`);
  dir.grant(a, 'crit_storm', 40); dir.update();
  check('Kritik Fırtınası: more crit', a.getCritStats().chance > baseCrit);
  dir.grant(a, 'magnet', 40);
  const gx = loot.get('g')!.position.x;
  dir.update();
  check('Mıknatıs: gold flows to the player', loot.get('g')!.position.x < gx);
  dir.grant(a, 'time_slow', 40); dir.update();
  check('Zaman Yavaşlatma: nearby monsters slow down', mob.slowMultiplier < 1);
  dir.grant(a, 'aegis', 40);
  check('Kalkan Küresi: a barrier', a.getBarrierHp() > 0);
  dir.grant(c, 'gale', 3);
  for (let i = 0; i < 5; i++) dir.update();
  check('powers expire', c.state.powers === undefined);
  dir.drop({ x: 40, y: 40 });
  for (let i = 0; i < POWER_TUNING.orbLifetimeTicks + 2; i++) dir.update();
  check('an orb nobody takes fades', !dir.getRecord());
  // Elites drop them sometimes, champions always.
  let champion = 0;
  const host2 = new PowerUpDirector({ players: new Map(), monsters: new Map(), lootItems: () => undefined });
  for (let i = 0; i < 6; i++) host2.rollDrop({ x: i, y: 0 }, 'champion');
  for (const _ of host2.orbList()) champion++;
  check('champions always drop an orb (up to the floor cap)', champion === POWER_TUNING.maxOrbs);
}

// ---------------------------------------------------------------------------
section('Kapı eşiği: dışarıdan vurulan boss tepki verir');
{
  const room = soloRun();
  room['currentFloor'] = 3;
  room['generateFloor'](3);
  const rooms = room['rooms'];
  const bossRoom = rooms.find((r) => r.isBossRoom)!;
  const boss = [...room['monsters'].values()].find((m) => m.state.type.startsWith('boss_') && m.roomId === bossRoom.id)!;
  // Only the boss: the rest of the floor is cleared and the boss room is open.
  for (const [id, m] of room['monsters']) if (m !== boss) room['monsters'].delete(id);
  for (const r of rooms) if (!r.isBossRoom) { r.cleared = true; r.monsterIds = []; }
  room['bossRoomOpened'] = true;
  room['unlockRoom'](bossRoom);
  // A corridor tile outside the boss room, 6-14 tiles from the boss.
  const tiles = room['tiles'];
  let spot: { x: number; y: number } | null = null;
  for (let y = 0; y < tiles.length && !spot; y++) {
    for (let x = 0; x < tiles[y].length; x++) {
      if (tiles[y][x] !== 'floor' || room['getRoomAtPosition']({ x: x + 0.5, y: y + 0.5 }) !== null) continue;
      const d = Math.hypot(x + 0.5 - boss.state.position.x, y + 0.5 - boss.state.position.y);
      if (d >= 6 && d <= 14) { spot = { x: x + 0.5, y: y + 0.5 }; break; }
    }
  }
  const player = room['players'].get('s')!;
  check('test setup: a corridor spot near the boss room', !!spot && !!boss);
  if (spot && boss) {
    player.state.position.x = spot.x; player.state.position.y = spot.y;
    const rest = { x: boss.state.position.x, y: boss.state.position.y };
    tick(room, 60);
    check('before any hit the fight has not started', room['phase'] === 'playing');
    // Kapıda bekleyen oyuncu boss'u koridora çekmez (giriş sahnesi odaya adım atınca oynar).
    const drift = Math.hypot(boss.state.position.x - rest.x, boss.state.position.y - rest.y);
    check('unprovoked, the boss waits in its room for someone outside', drift < 0.5 && room['getRoomAtPosition'](boss.state.position) === bossRoom.id, `moved ${drift.toFixed(1)}`);
    // The archer's arrow lands: damage + threat, exactly what the projectile path does.
    const hpBefore = boss.state.hp;
    boss.takeDamage(30, 'normal', 'physical', 's');
    boss.addThreat('s', 30);
    const start = { x: boss.state.position.x, y: boss.state.position.y };
    let answered = false;
    for (let i = 0; i < 80; i++) {
      player.state.position.x = spot.x; player.state.position.y = spot.y;
      player.state.hp = player.state.maxHp;
      tick(room);
      for (const d of room['content'].dangerStates()) {
        if (Math.hypot(d.state.position.x - spot.x, d.state.position.y - spot.y) < 0.6) answered = true;
      }
    }
    const moved = Math.hypot(boss.state.position.x - start.x, boss.state.position.y - start.y);
    check('a hit from outside starts the boss fight (phase → boss)', room['phase'] === 'boss', `${room['phase']}`);
    check('the boss leaves idle and comes for the attacker', boss.aiState !== 'idle' && (moved > 1 || answered), `${boss.aiState}, moved ${moved.toFixed(1)}`);
    check('the doorway attacker gets a telegraphed answer under their feet', answered);
    check('no Yorgunluk from being poked', boss.state.exposed !== 'exhaust' && boss.state.hp < hpBefore);
  }
}

// ---------------------------------------------------------------------------
section('Derin Zindan');
// [boss-wake] The boss room wakes only when a human steps past its wall row:
// standing in the doorway (inside the room box, on the wall line) or a bot
// walking in ahead of the humans does not start the fight.
{
  const setup = (bots: number) => {
    let room: ReturnType<typeof soloRun>;
    if (bots === 0) room = soloRun();
    else {
      room = new GameRoom(io, 'ENMB', () => {});
      room.isSolo = true;
      room.addPlayer(socket('s'), 'Tek');
      room.skipToClassSelect();
      room.handleClassSelect('s', 'warrior');
      for (let b = 0; b < bots; b++) room.addBot('s');
      room.handleReady('s');
    }
    room['currentFloor'] = 3;
    room['generateFloor'](3);
    const rooms = room['rooms'];
    const bossRoom = rooms.find((r) => r.isBossRoom)!;
    const boss = [...room['monsters'].values()].find((m) => m.state.type.startsWith('boss_') && m.roomId === bossRoom.id)!;
    for (const [id, m] of room['monsters']) if (m !== boss) room['monsters'].delete(id);
    for (const r of rooms) if (!r.isBossRoom) { r.cleared = true; r.monsterIds = []; }
    room['bossRoomOpened'] = true;
    room['unlockRoom'](bossRoom);
    const tiles = room['tiles'];
    const depth = (x: number, y: number) => Math.min(x - bossRoom.x, bossRoom.x + bossRoom.width - x, y - bossRoom.y, bossRoom.y + bossRoom.height - y);
    // A doorway tile: walkable, in the room box, on the wall line.
    let door: { x: number; y: number } | null = null;
    let inside: { x: number; y: number } | null = null;
    for (let y = bossRoom.y; y < bossRoom.y + bossRoom.height; y++) {
      for (let x = bossRoom.x; x < bossRoom.x + bossRoom.width; x++) {
        if (tiles[y]?.[x] !== 'floor') continue;
        const d = depth(x + 0.5, y + 0.5);
        if (!door && d < 1) door = { x: x + 0.5, y: y + 0.5 };
        if (!inside && d >= 2.5 && Math.hypot(x + 0.5 - boss.state.position.x, y + 0.5 - boss.state.position.y) > 4) inside = { x: x + 0.5, y: y + 0.5 };
      }
    }
    return { room, boss, door, inside };
  };
  const hold = (room: ReturnType<typeof soloRun>, id: string, at: { x: number; y: number }, n: number) => {
    const pl = room['players'].get(id)!;
    for (let i = 0; i < n; i++) { pl.state.position.x = at.x; pl.state.position.y = at.y; pl.state.hp = pl.state.maxHp; tick(room); }
  };
  const a = setup(0);
  check('test setup: boss room doorway and floor tiles', !!a.door && !!a.inside);
  if (a.door && a.inside) {
    const rest = { x: a.boss.state.position.x, y: a.boss.state.position.y };
    hold(a.room, 's', a.door, 60);
    const drift = Math.hypot(a.boss.state.position.x - rest.x, a.boss.state.position.y - rest.y);
    check('a human in the boss doorway does not wake the boss', a.room['phase'] === 'playing' && drift < 0.5, `${a.room['phase']}, moved ${drift.toFixed(1)}`);
    hold(a.room, 's', a.inside, 10);
    check('stepping onto the boss room floor wakes it (phase → boss)', a.room['phase'] === 'boss', a.room['phase']);
  }
  const b = setup(1);
  const botId = [...b.room['players'].keys()].find((id) => id !== 's');
  if (b.door && b.inside && botId) {
    // The human waits outside; the bot is placed inside the room.
    const human = b.room['players'].get('s')!;
    const far = { x: human.state.position.x, y: human.state.position.y };
    for (let i = 0; i < 60; i++) {
      human.state.position.x = far.x; human.state.position.y = far.y;
      const bot = b.room['players'].get(botId)!;
      bot.state.position.x = b.inside.x; bot.state.position.y = b.inside.y;
      tick(b.room);
    }
    check('a bot inside the boss room ahead of the humans does not wake it', b.room['phase'] === 'playing', b.room['phase']);
  }
}

{
  check('a ninth mode, locked until the story is beaten', MODE_ORDER.includes('abyss') && POSTGAME_MODES.has('abyss') && GAME_MODES.abyss.name === 'Derin Zindan');
  check('floors 16-20, bosses on 17/18/20, the last is final',
    firstFloor('abyss') === ABYSS_FIRST_FLOOR && nextFloor('abyss', ABYSS_LAST_FLOOR) === null && isFinalFloor('abyss', ABYSS_LAST_FLOOR)
    && ABYSS_BOSS_FLOORS.every((f) => isBossFloor('abyss', f)) && !isBossFloor('abyss', 16));
  check('themes loop to the late acts', themeFloorOf(ABYSS_FIRST_FLOOR) === 6 && themeFloorOf(ABYSS_LAST_FLOOR) === 10);
  check('its own floor names (lore.ts)', Object.keys(ABYSS_FLOOR_LORE).length === 5 && floorLore(18, 'abyss').name === ABYSS_FLOOR_LORE[18].name);
  const pool = monsterPoolFor(6, true);
  check('the pool mixes the abyss extras in, once each', ABYSS_POOL_EXTRA.every((e) => pool.some((w) => w.type === e.type))
    && new Set(pool.map((w) => w.type)).size === pool.length && monsterPoolFor(6, true) === pool);
  check('pool extras can be elites where expected', pool.some((w) => canBeElite(w.type)));
  // A run: starts on 16 at level 10, the boss of floor 17 is the remixed Miran.
  const room = new GameRoom(io, 'ABYS', () => {});
  room.isSolo = true;
  room.addPlayer(socket('s'), 'Tek');
  room.skipToClassSelect();
  room.handleSetMode('s', 'abyss');
  room.handleClassSelect('s', 'warrior');
  room.handleReady('s');
  const p = room['players'].get('s')!;
  check('the run starts on floor 16 at level 10', room['currentFloor'] === 16 && p.state.level >= 10, `floor ${room['currentFloor']}, level ${p.state.level}`);
  room['currentFloor'] = 17;
  room['generateFloor'](17);
  const boss = [...room['monsters'].values()].find((m) => m.state.type.startsWith('boss_') && room['rooms'].find((r) => r.id === m.roomId)?.isBossRoom);
  check('floor 17: the remixed Miran', boss?.state.type === STORY_BOSS_BY_FLOOR[7] && boss?.abyssal === true);
  if (boss) {
    const players = [target(boss.state.position.x + 3, boss.state.position.y)];
    const tiles = room['tiles'];
    let rifts = 0;
    for (let i = 0; i < 300; i++) {
      boss.update(players, tiles);
      rifts += boss.dangerRequests.filter((d) => d.kind === 'void' && d.shape === 1).length;
      boss.dangerRequests.length = 0;
      boss.summonRequests.length = 0;
    }
    check('an abyssal boss skips its opening phase without a beat', boss.state.bossPhase >= 1);
    check('an abyssal boss opens void rifts', rifts > 0, String(rifts));
  }
}

section('Dördüncü paket: Taht Muhafızı ve Yıldız Ruhu');
{
  // Taht Muhafızı: the thrust lane is locked at the start; who steps out of it is not hit, who stays is.
  const tiles = openFloor();
  const run = (sidestep: boolean): { cast: boolean; hits: number; minWindup: number } => {
    const g = new Monster('throne_guard', { x: 10.5, y: 10.5 }, 0);
    g.abilityCd = 0;
    const p = { id: 'p', position: { x: 13.5, y: 10.5 }, alive: true };
    let cast = false; let hits = 0; let windup = 0;
    for (let i = 0; i < 80; i++) {
      g.aoeHits.length = 0;
      g.update([p], tiles);
      if (g.castTicks > 0) { cast = true; windup++; if (sidestep) p.position.y = 12.5; }
      hits += g.aoeHits.length;
      if (cast && g.castTicks === 0 && windup > 0 && i > windup + 2) break;
    }
    return { cast, hits, minWindup: windup };
  };
  const stay = run(false);
  const dodge = run(true);
  check('Taht Muhafızı levels its spear at mid range and runs through who stays in the lane', stay.cast && stay.hits >= 1, `${stay.hits} isabet, ${stay.minWindup} tick hazırlık`);
  check('Taht Muhafızı misses a player who sidesteps the locked lane', dodge.cast && dodge.hits === 0, `${dodge.hits} isabet`);
  check('the spear lane is telegraphed long enough to read', stay.minWindup >= 10, `${stay.minWindup} tick`);
}
{
  // Yıldız Ruhu: three shapes on the player's spot, outer first, core last, with a safe gap between them.
  const tiles = openFloor();
  const w = new Monster('star_wisp', { x: 10.5, y: 10.5 }, 0);
  w.abilityCd = 0;
  const p = { id: 'p', position: { x: 15.5, y: 10.5 }, alive: true };
  let reqs: { armTicks: number; radius: number; inner?: number; x: number; y: number }[] = [];
  for (let i = 0; i < 60 && reqs.length === 0; i++) {
    w.dangerRequests.length = 0;
    w.update([p], tiles);
    if (w.dangerRequests.length > 0) reqs = w.dangerRequests.map((d) => ({ armTicks: d.armTicks, radius: d.radius, inner: d.inner, x: d.x, y: d.y }));
  }
  const sorted = reqs.slice().sort((a, b) => a.armTicks - b.armTicks);
  check('Yıldız Ruhu drops a collapsing star on the player: three shapes centred on them', reqs.length === 3 && reqs.every((d) => Math.abs(d.x - 15.5) < 0.01), String(reqs.length));
  check('the star collapses inward: the outer ring lands first, the core last',
    sorted.length === 3 && sorted[0].radius > sorted[1].radius && sorted[1].radius > sorted[2].radius && sorted[0].armTicks >= 16,
    sorted.map((d) => `${d.inner ?? 0}-${d.radius}@${d.armTicks}`).join(' · '));
  check('between two rings there is a gap a hero fits in (≥ 0.55 tiles)',
    sorted.length === 3 && (sorted[0].inner ?? 0) - sorted[1].radius >= 0.55 && (sorted[1].inner ?? 0) - sorted[2].radius >= 0.55);
}
finish('enemies');
