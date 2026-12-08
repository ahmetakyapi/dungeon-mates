/**
 * Boss fight-design checks.
 *
 * Drives the real Monster/BossAI against a flat arena and asserts that phases
 * add mechanics rather than only multiplying numbers — which is what the final
 * fight used to do.
 *
 *   npx tsx scripts/boss-check.ts
 */
import { Monster } from '../server/entities/Monster';
import { markFinisherHit } from '../server/entities/BossPoise';
import {
  TELEGRAPH_NONE, TELEGRAPH_LINE, TELEGRAPH_CIRCLE, MONSTER_STATS, BOSS_PHASES, bossPhaseCount, isBossMonster, isMiniBoss,
  BOSS_ENRAGE_AFTER_TICKS, MINIBOSS_ENRAGE_AFTER_TICKS, BOSS_ENRAGE_STEP_TICKS, BOSS_ENRAGE_MAX_STACKS,
  MINI_BOSS_BY_FLOOR, MINI_BOSSES, BOSS_RUSH_POOL, ENDLESS_BOSS_POOL, STORY_BOSS_BY_FLOOR, BOSS_PHASE_LINES,
  bossRushPoolComplete, bossLore, partyExtra, MONSTER_NAMES, BOSS_POISE,
  type MonsterType,
} from '../shared/types';

const tiles = Array.from({ length: 48 }, () => Array.from({ length: 48 }, () => 'floor' as const));

import { check, finish } from './lib/check';

/** Run a boss for `ticks` with its HP pinned to a given fraction of max. */
function observe(type: MonsterType, hpRatio: number, ticks = 600) {
  const m = new Monster(type, { x: 24, y: 24 }, 0);
  const player = { id: 'p1', position: { x: 27, y: 24 }, alive: true };
  const seen = {
    telegraphs: new Set<number>(),
    maxRadius: 0,
    aoeResolutions: 0,
    summons: 0,
    phases: new Set<number>(),
    states: new Set<string>(),
  };
  for (let i = 0; i < ticks; i++) {
    // Pin HP so the boss stays in the phase under test.
    m.state.hp = Math.max(1, Math.floor(m.state.maxHp * hpRatio));
    // A charge (Selvira, Karanmir) hits through aoeHits too: it is not an area attack.
    const charging = m.chargeTimer > 0;
    m.update([player], tiles);
    seen.phases.add(m.state.bossPhase);
    seen.states.add(m.aiState);
    if (m.state.telegraphKind !== TELEGRAPH_NONE) {
      seen.telegraphs.add(m.state.telegraphKind);
      // The charge lane's length is not an area's size.
      if (m.state.telegraphKind !== TELEGRAPH_LINE || m.chargeTimer <= 0 && m.castTicks <= 0) {
        seen.maxRadius = Math.max(seen.maxRadius, m.state.telegraphRadius);
      }
    }
    if (m.aoeHits.length > 0) { if (!charging) seen.aoeResolutions++; m.aoeHits.length = 0; }
    if (m.shouldSummon) { seen.summons++; m.shouldSummon = false; }
  }
  return seen;
}

console.log('\nBoss fights');

// --- the final fight gains mechanics as it goes, not just multipliers ---
{
  const p0 = observe('boss_demon', 0.95); // phase 0
  const p1 = observe('boss_demon', 0.60); // phase 1 — nova arrives
  const p2 = observe('boss_demon', 0.40); // phase 2 — summons arrive
  const p3 = observe('boss_demon', 0.10); // phase 3 — sunburst

  for (const [label, s] of [['phase0', p0], ['phase1', p1], ['phase2', p2], ['phase3', p3]] as const) {
    console.log(`  ${label} telegraphs=${s.telegraphs.size} summons=${s.summons} aoe=${s.aoeResolutions} r=${s.maxRadius.toFixed(1)}`);
  }

  // A plain swing shows its cone; the nova is the circle.
  check('opening phase has no nova', !p0.telegraphs.has(TELEGRAPH_CIRCLE) && p0.aoeResolutions === 0,
    `${[...p0.telegraphs].join(',') || 'no'} telegraphs, ${p0.aoeResolutions} resolutions`);
  check('opening phase does not summon', p0.summons === 0, `${p0.summons} summons`);
  check('later phases add a telegraphed nova', p1.aoeResolutions > 0, `${p1.aoeResolutions}`);
  check('phase 1 still holds summons back', p1.summons === 0, `${p1.summons}`);
  check('phase 2 adds summons', p2.summons > 0, `${p2.summons}`);
  check('phase 2 widens the nova', p2.maxRadius > p1.maxRadius,
    `${p1.maxRadius.toFixed(1)} → ${p2.maxRadius.toFixed(1)}`);
  check('the last phase widens it much further', p3.maxRadius > p2.maxRadius * 1.3,
    `${p2.maxRadius.toFixed(1)} → ${p3.maxRadius.toFixed(1)}`);
  check('the boss commits while casting', p3.states.has('cast'), [...p3.states].join(','));
}

// --- every boss telegraphs something; a boss with no readable tell is unfair ---
{
  const bosses: MonsterType[] = [
    'boss_forge_guardian', 'boss_spider_queen', 'boss_stone_warden',
    'boss_flame_knight', 'boss_demon',
  ];
  for (const b of bosses) {
    const s = observe(b, 0.4, 500);
    check(`${b} telegraphs`, s.telegraphs.size > 0 || s.aoeResolutions > 0,
      `telegraphs=${s.telegraphs.size} aoe=${s.aoeResolutions}`);
  }
}

// --- a nova must be dodgeable: standing still gets hit, walking out does not ---
{
  const hit = (flee: boolean) => {
    const m = new Monster('boss_demon', { x: 24, y: 24 }, 0);
    const player = { id: 'p1', position: { x: 25.5, y: 24 }, alive: true };
    let hits = 0;
    for (let i = 0; i < 600; i++) {
      m.state.hp = Math.max(1, Math.floor(m.state.maxHp * 0.1));
      // Once the nova's circle is up, run out of it; afterwards walk back in to fight
      // (a boss that is no longer pinned by hits follows — fleeing to the wall for
      // good would only get the next nova cast on the wall).
      if (flee && m.state.telegraphKind === TELEGRAPH_CIRCLE) {
        const away = m.state.position.x < 24 ? 1 : -1; // toward the open side of the arena
        player.position.x = Math.max(2, Math.min(46, player.position.x + away * 0.6));
      } else if (flee) {
        const side = player.position.x >= m.state.position.x ? 1 : -1;
        const want = m.state.position.x + side * 1.5;
        player.position.x += Math.max(-0.3, Math.min(0.3, want - player.position.x));
      }
      const charging = m.chargeTimer > 0;
      m.update([player], tiles);
      if (m.aoeHits.length > 0) { if (!charging) hits += m.aoeHits.length; m.aoeHits.length = 0; }
    }
    return hits;
  };
  const stood = hit(false);
  const fled = hit(true);
  check('standing in the nova gets hit', stood > 0, `${stood} hits`);
  check('walking out of the nova avoids it', fled < stood, `stood=${stood} fled=${fled}`);
}

// --- [boss-party] a tank in melee: now and then the charge goes to the hero standing back ---
for (const type of ['boss_spider_queen', 'boss_demon'] as const) {
  const count = (party: boolean) => {
    const m = new Monster(type, { x: 24, y: 24 }, 0);
    const tank = { id: 'tank', position: { x: 25, y: 24 }, alive: true };
    const back = { id: 'back', position: { x: 24, y: 29 }, alive: true };
    const ps = party ? [tank, back] : [tank];
    let atBack = 0;
    for (let i = 0; i < 900; i++) {
      // the tank stays glued to the boss, the archer five tiles off
      tank.position.x = m.state.position.x + 1; tank.position.y = m.state.position.y;
      back.position.x = m.state.position.x; back.position.y = m.state.position.y + 5;
      const cd = m.partyChargeCd;
      m.update(ps, tiles);
      if (m.partyChargeCd > cd && m.chargeDir && m.chargeDir.y > 0.8) atBack += 1;
    }
    return atBack;
  };
  const solo = count(false);
  const party = count(true);
  check(`${type}: takımda tank yakın dövüşteyken geri saftakine hücum`, party >= 2, `${party} hücum`);
  check(`${type}: tek kişide bu hücum yok`, solo === 0, `${solo}`);
}

// --- [boss-focus] bosses with no charge turn on the back line in a party ---
for (const type of ['boss_forge_guardian', 'boss_stone_warden', 'boss_flame_knight'] as const) {
  const count = (party: boolean) => {
    const m = new Monster(type, { x: 24, y: 24 }, 0);
    const tank = { id: 'tank', position: { x: 25, y: 24 }, alive: true };
    const back = { id: 'back', position: { x: 24, y: 29 }, alive: true };
    const ps = party ? [tank, back] : [tank];
    let atBack = 0;
    for (let i = 0; i < 900; i++) {
      tank.position.x = m.state.position.x + 1; tank.position.y = m.state.position.y;
      back.position.x = m.state.position.x; back.position.y = m.state.position.y + 5;
      m.update(ps, tiles);
      if (m.state.targetPlayerId === 'back') atBack += 1;
    }
    return atBack;
  };
  const solo = count(false);
  const party = count(true);
  check(`${type}: takımda tank yakın dövüşteyken geri saftakine yönelir`, party >= 60, `${party} tick`);
  check(`${type}: tek kişide yönelme yok`, solo === 0, `${solo}`);
}

// --- Selvira's and Karanmir's charge: a lane first, then the run; stepping aside dodges it ---
for (const type of ['boss_spider_queen', 'boss_demon'] as const) {
  const run = (sidestep: boolean) => {
    const m = new Monster(type, { x: 20, y: 24 }, 0);
    const player = { id: 'p1', position: { x: 24.5, y: 24 }, alive: true };
    let laneTicks = 0;
    let hits = 0;
    let charges = 0;
    let hitBeforeLane = false;
    for (let i = 0; i < 400; i++) {
      m.state.hp = Math.max(1, Math.floor(m.state.maxHp * 0.95));
      const winding = m.castTicks > 0 && m.state.telegraphKind === TELEGRAPH_LINE;
      if (winding) laneTicks++;
      // Read the lane: step off its line while it fills and the boss runs, then come back.
      if (sidestep) player.position.y = winding || m.chargeTimer > 0 ? 26.5 : 24;
      if (m.chargeTimer <= 0 && player.position.x - m.state.position.x < 4) {
        player.position.x = m.state.position.x + 4.5; // keep in charge range
      }
      const charging = m.chargeTimer > 0;
      m.update([player], tiles);
      if (!charging && m.chargeTimer > 0) charges++;
      if (charging && m.aoeHits.length > 0) {
        hits += m.aoeHits.length;
        if (laneTicks === 0) hitBeforeLane = true;
      }
      m.aoeHits.length = 0;
    }
    return { laneTicks, hits, charges, hitBeforeLane };
  };
  const stood = run(false);
  const side = run(true);
  check(`${type} charge shows its lane before it runs`, stood.charges > 0 && stood.laneTicks >= 10 && !stood.hitBeforeLane,
    `${stood.charges} charges, lane ${stood.laneTicks} ticks`);
  check(`${type} charge hits who stays on the lane, once per run`, stood.hits > 0 && stood.hits <= stood.charges,
    `${stood.hits} hits / ${stood.charges} charges`);
  check(`${type} stepping off the lane dodges the charge`, side.hits < stood.hits,
    `stood ${stood.hits}, stepped ${side.hits}`);
}

// ---------------------------------------------------------------------------
// Content pack 2: nine bosses, every one with phases, a soft enrage and
// mechanics that grow with the party.
// ---------------------------------------------------------------------------
const ALL_BOSSES = (Object.keys(MONSTER_STATS) as MonsterType[]).filter(isBossMonster);

/** HP ratio in the middle of phase `k`'s band. */
function ratioForPhase(type: MonsterType, k: number): number {
  const steps = BOSS_PHASES[type] ?? [];
  const hi = k === 0 ? 1 : steps[k - 1];
  const lo = k < steps.length ? steps[k] : 0;
  return lo + (hi - lo) * 0.5;
}

type Watch = {
  phase: number; dangers: number; kinds: Set<string>; minArm: number; summoned: number;
  lineTelegraph: boolean; anyTell: boolean; hidden: boolean;
};
/** Pin a boss in one phase and count what it asks the room for. */
function watch(type: MonsterType, hpRatio: number, partySize: number, ticks: number, playerCount = partySize, kite = false): Watch {
  const m = new Monster(type, { x: 24, y: 24 }, 0);
  m.scaleForPlayerCount(partySize);
  const spots = [[27, 24], [21, 26], [25, 29], [30, 20]];
  const players = spots.slice(0, playerCount).map(([x, y], i) => ({ id: `p${i}`, position: { x, y }, alive: true }));
  const w: Watch = { phase: 0, dangers: 0, kinds: new Set(), minArm: 999, summoned: 0, lineTelegraph: false, anyTell: false, hidden: false };
  for (let i = 0; i < ticks; i++) {
    m.state.hp = Math.max(1, Math.floor(m.state.maxHp * hpRatio));
    m.combatTicks = 0; // keep the enrage out of this measurement
    // A kiting player: every few seconds they are five tiles off again.
    if (kite && i % 70 === 0) {
      players[0].position.x = m.state.position.x + (i % 140 === 0 ? 5 : -5);
      players[0].position.y = m.state.position.y;
    }
    m.update(players, tiles);
    w.phase = Math.max(w.phase, m.state.bossPhase);
    for (const d of m.dangerRequests) { w.dangers++; w.kinds.add(d.kind); if ((d.damage ?? 0) > 0) w.minArm = Math.min(w.minArm, d.armTicks); }
    for (const r of m.summonRequests) w.summoned += r.count;
    if (m.shouldSummon) { w.summoned++; m.shouldSummon = false; }
    if (m.state.telegraphKind === TELEGRAPH_LINE) w.lineTelegraph = true;
    if (m.state.telegraphKind !== TELEGRAPH_NONE) w.anyTell = true;
    if (m.hidden) w.hidden = true;
    m.aoeHits.length = 0;
  }
  return w;
}

console.log('\nBoss roster');
{
  check('nine bosses: five story, four Bekçi', ALL_BOSSES.length === 9 && MINI_BOSSES.length === 4 && MINI_BOSSES.every(isMiniBoss),
    `${ALL_BOSSES.length} / ${MINI_BOSSES.length}`);
  for (const b of ALL_BOSSES) {
    const lore = bossLore(b);
    check(`${b} has a name, a title, intro and phase lines`,
      !!MONSTER_NAMES[b]?.name && !!lore && lore.title.length > 0 && lore.intro.length > 0
      && Object.keys(BOSS_PHASE_LINES[b] ?? {}).length >= bossPhaseCount(b) - 1,
      `${lore?.name} lines=${Object.keys(BOSS_PHASE_LINES[b] ?? {}).length}`);
    check(`${b} has at least two phases`, bossPhaseCount(b) >= 2, String(bossPhaseCount(b)));
  }
  check('story bosses keep their floors', STORY_BOSS_BY_FLOOR[3] === 'boss_forge_guardian' && STORY_BOSS_BY_FLOOR[5] === 'boss_spider_queen'
    && STORY_BOSS_BY_FLOOR[7] === 'boss_stone_warden' && STORY_BOSS_BY_FLOOR[8] === 'boss_flame_knight' && STORY_BOSS_BY_FLOOR[10] === 'boss_demon');
  const miniFloors = Object.keys(MINI_BOSS_BY_FLOOR).map(Number);
  check('Bekçi live on boss-less floors only', miniFloors.length === 4 && miniFloors.every((f) => !STORY_BOSS_BY_FLOOR[f]), miniFloors.join(','));
  check('Boss Koşusu pool covers every stop and holds every boss', bossRushPoolComplete()
    && ALL_BOSSES.every((b) => Object.values(BOSS_RUSH_POOL).some((pool) => pool.includes(b))));
  check('Boss Koşusu still ends on Karanmir', BOSS_RUSH_POOL[10].length === 1 && BOSS_RUSH_POOL[10][0] === 'boss_demon');
  check('Sonsuz Derinlik rotates all nine', ENDLESS_BOSS_POOL.length === 9 && new Set(ENDLESS_BOSS_POOL).size === 9);
  check('a Bekçi is lighter than the story boss of its act',
    MONSTER_STATS.boss_goblin_king.hp < MONSTER_STATS.boss_forge_guardian.hp
    && MONSTER_STATS.boss_hag.hp < MONSTER_STATS.boss_spider_queen.hp
    && MONSTER_STATS.boss_spriggan.hp < MONSTER_STATS.boss_stone_warden.hp
    && MONSTER_STATS.boss_cinder_dragon.hp < MONSTER_STATS.boss_demon.hp);
}

console.log('\nBoss phases');
for (const b of ALL_BOSSES) {
  const count = bossPhaseCount(b);
  // A whole fight: HP falls steadily and every phase is entered in order.
  {
    const m = new Monster(b, { x: 24, y: 24 }, 0);
    const player = { id: 'p1', position: { x: 27, y: 24 }, alive: true };
    const order: number[] = [];
    const total = 900;
    for (let i = 0; i < total; i++) {
      m.state.hp = Math.max(1, Math.floor(m.state.maxHp * (1 - i / total)));
      m.update([player], tiles);
      if (order[order.length - 1] !== m.state.bossPhase) order.push(m.state.bossPhase);
    }
    check(`${b} enters all ${count} phases in order`, order.join() === Array.from({ length: count }, (_, i) => i).join(), order.join('>'));
  }
  const first = watch(b, ratioForPhase(b, 0), 1, 900);
  const last = watch(b, ratioForPhase(b, count - 1), 1, 900);
  console.log(`  ${b}: p0 dangers=${first.dangers} [${[...first.kinds].join()}] summons=${first.summoned} | last dangers=${last.dangers} [${[...last.kinds].join()}] summons=${last.summoned}`);
  check(`${b} stays in the pinned phase`, first.phase === 0 && last.phase === count - 1, `${first.phase}/${last.phase}`);
  const lastFar = b === 'boss_flame_knight' ? watch(b, ratioForPhase(b, count - 1), 1, 900, 1, true) : last;
  check(`${b} final phase adds ground mechanics`, lastFar.dangers > 0 && lastFar.dangers + lastFar.summoned > first.dangers + first.summoned,
    `${first.dangers}+${first.summoned} → ${lastFar.dangers}+${lastFar.summoned}`);
  check(`${b} ground mechanics are telegraphed (≥0.5s to arm)`, last.minArm >= 10, `${last.minArm} ticks`);
}

console.log('\nNew boss mechanics');
{
  const knight = watch('boss_flame_knight', 0.9, 1, 900, 1, true);
  check('Kael telegraphs its charge with a lane', knight.lineTelegraph);
  const knightLate = watch('boss_flame_knight', 0.2, 1, 900, 1, true);
  check('…and leaves a burning trail later on', knightLate.kinds.has('fire'), [...knightLate.kinds].join());
  const queen = watch('boss_spider_queen', 0.2, 1, 1200);
  check('Selvira leaves the floor and drops back down', queen.hidden && queen.kinds.has('burrow'), [...queen.kinds].join());
  check('Selvira spins web fields from her second phase', watch('boss_spider_queen', 0.5, 1, 900).kinds.has('web'));
  check('Miran brings the ceiling down', watch('boss_stone_warden', 0.5, 1, 900).kinds.has('rock'));
  check('Dorvan throws sparks from the forge', watch('boss_forge_guardian', 0.5, 1, 900).kinds.has('fire'));
  const demon = watch('boss_demon', 0.4, 1, 1200);
  check('Karanmir raises fire pillars and sweeps lanes', demon.kinds.has('fire') && demon.dangers > 4, `${demon.dangers}`);
  check('Gorbak Reis lobs bombs and calls his gang', watch('boss_goblin_king', 0.9, 1, 900).kinds.has('blast')
    && watch('boss_goblin_king', 0.3, 1, 900).summoned > 0);
  const hag = watch('boss_hag', 0.2, 1, 1200);
  check('Morvena hexes the ground and raises puppets', hag.kinds.has('hex') && hag.summoned > 0, `${[...hag.kinds].join()} s=${hag.summoned}`);
  const sprig = watch('boss_spriggan', 0.5, 1, 1200);
  check('Veylin roots lanes and grows saplings', sprig.kinds.has('root') && sprig.summoned > 0, `${[...sprig.kinds].join()} s=${sprig.summoned}`);
  const dragon = watch('boss_cinder_dragon', 0.2, 1, 1200);
  check('Vorag breathes a telegraphed cone and rains cinders', dragon.anyTell && dragon.kinds.has('fire') && dragon.dangers > 6, `${dragon.dangers}`);
}

console.log('\nParty scaling');
{
  check('partyExtra: 0 for one or two, 1 for three, 2 for four', partyExtra(1) === 0 && partyExtra(2) === 0 && partyExtra(3) === 1 && partyExtra(4) === 2);
  // Same four targets on the floor; only the size the boss was scaled for changes.
  for (const b of ALL_BOSSES) {
    const k = bossPhaseCount(b) - 1;
    let small = 0; let big = 0;
    for (let run = 0; run < 3; run++) {
      const a = watch(b, ratioForPhase(b, k), 1, 1200, 4);
      const c = watch(b, ratioForPhase(b, k), 4, 1200, 4);
      small += a.dangers + a.summoned; big += c.dangers + c.summoned;
    }
    check(`${b} asks more of a party of four`, big > small, `${small} → ${big}`);
  }
}

console.log('\nSoft enrage');
for (const b of ALL_BOSSES) {
  const m = new Monster(b, { x: 24, y: 24 }, 0);
  const player = { id: 'p1', position: { x: 27, y: 24 }, alive: true };
  const after = isMiniBoss(b) ? MINIBOSS_ENRAGE_AFTER_TICKS : BOSS_ENRAGE_AFTER_TICKS;
  const base = m.scaledAttack;
  m.update([player], tiles);
  const calm = m.enrageStacks === 0;
  m.combatTicks = after + 1;
  m.update([player], tiles);
  const one = m.enrageStacks; const atkOne = m.scaledAttack;
  m.combatTicks = after + BOSS_ENRAGE_STEP_TICKS * 100;
  m.update([player], tiles);
  check(`${b} enrages on a timer, in steps, with a cap`,
    calm && one === 1 && atkOne > base && m.enrageStacks === BOSS_ENRAGE_MAX_STACKS && m.scaledAttack > atkOne && m.getState().enraged === true,
    `${base} → ${atkOne} → ${m.scaledAttack} (${m.enrageStacks} stacks)`);
}


console.log('\nPunish windows (exhaust + poise break)');
{
  const player = { id: 'p1', position: { x: 27, y: 24 }, alive: true };
  /** Fresh boss at 90% HP (inside its first phase), one tick in so the poise bar exists. */
  const fresh = (type: MonsterType): Monster => {
    const m = new Monster(type, { x: 24, y: 24 }, 0);
    m.state.hp = Math.floor(m.state.maxHp * 0.9);
    m.update([player], tiles);
    return m;
  };
  /** Sourced hits of `dmg` until the bar breaks; returns how many it took (cap 400). */
  const hitsToBreak = (finisher: boolean): number => {
    const m = fresh('boss_forge_guardian');
    for (let i = 1; i <= 400; i++) {
      if (finisher) markFinisherHit(m.poise);
      m.takeDamage(40, 'normal', 'physical', 'p1');
      m.state.hp = Math.floor(m.state.maxHp * 0.9);
      if (m.state.exposed === 'break') return i;
    }
    return 400;
  };
  const plain = hitsToBreak(false);
  const fin = hitsToBreak(true);
  check('sustained hits break a boss\'s poise', plain < 400, `${plain} hits`);
  check('finishers break it markedly faster', fin < plain * 0.6, `${fin} vs ${plain}`);

  const burn = fresh('boss_forge_guardian');
  for (let i = 0; i < 400; i++) { burn.takeDamage(40, 'normal', 'fire'); burn.state.hp = Math.floor(burn.state.maxHp * 0.9); }
  check('burns and poison ticks (no source) do not knock a boss over', burn.state.exposed === undefined && (burn.state.poise ?? 0) === 0);

  const broken = fresh('boss_forge_guardian');
  for (let i = 0; i < 400 && broken.state.exposed !== 'break'; i++) {
    markFinisherHit(broken.poise);
    broken.takeDamage(60, 'crit', 'physical', 'p1');
    broken.state.hp = Math.floor(broken.state.maxHp * 0.9);
  }
  const calm = fresh('boss_forge_guardian');
  const hpB = broken.state.hp; broken.takeDamage(100, 'normal', 'physical', 'p1'); const tookB = hpB - broken.state.hp;
  const hpC = calm.state.hp; calm.takeDamage(100, 'normal', 'physical', 'p1'); const tookC = hpC - calm.state.hp;
  check('a broken boss reels (stagger) and takes bonus damage',
    broken.state.staggerTicks > 0 && tookB >= Math.floor(tookC * (BOSS_POISE.breakDamageTaken - 0.05)), `${tookB} vs ${tookC}`);
  // Hits in a tight loop leave knockback and hit-stop that would skip the AI this tick; clear them.
  broken.state.knockbackTicks = 0; broken.state.hitStopTicks = 0;
  const clocks = [broken.sigCd, broken.sigCd2, broken.sigCd3];
  broken.state.hp = Math.floor(broken.state.maxHp * 0.9);
  broken.update([player], tiles);
  check('…and its move clocks stop while it reels',
    broken.state.exposed === 'break' && broken.sigCd === clocks[0] && broken.sigCd2 === clocks[1] && broken.sigCd3 === clocks[2],
    `${clocks.join('/')} → ${broken.sigCd}/${broken.sigCd2}/${broken.sigCd3}`);
  let ticks = 0;
  while (broken.state.exposed && ticks < 400) { broken.state.hp = Math.floor(broken.state.maxHp * 0.9); broken.update([player], tiles); ticks++; }
  check('the window is short (≤ 3 s) and then the boss fights on', ticks > 0 && ticks <= 60, `${ticks} ticks`);

  // A phase change (the roar beat) closes an open window.
  const shift = fresh('boss_forge_guardian');
  for (let i = 0; i < 400 && shift.state.exposed !== 'break'; i++) {
    markFinisherHit(shift.poise);
    shift.takeDamage(60, 'crit', 'physical', 'p1');
    shift.state.hp = Math.floor(shift.state.maxHp * 0.9);
  }
  shift.state.knockbackTicks = 0; shift.state.hitStopTicks = 0;
  shift.state.hp = Math.floor(shift.state.maxHp * 0.5);
  shift.update([player], tiles);
  shift.update([player], tiles);
  check('a phase change closes the window', shift.state.exposed === undefined && shift.phaseShiftTicks > 0,
    `exposed=${shift.state.exposed} shift=${shift.phaseShiftTicks}`);

  // Every story boss and Bekçi tires after a big move within a short fight.
  for (const b of ALL_BOSSES) {
    const m = new Monster(b, { x: 24, y: 24 }, 0);
    const near = { id: 'p1', position: { x: 26, y: 24 }, alive: true };
    let exhausted = 0;
    let prev: string | undefined;
    for (let i = 0; i < 1800; i++) {
      m.state.hp = Math.max(1, Math.floor(m.state.maxHp * 0.5));
      m.update([near], tiles);
      if (m.state.exposed === 'exhaust' && prev !== 'exhaust') exhausted++;
      prev = m.state.exposed;
      m.aoeHits.length = 0; m.shouldSummon = false;
      m.dangerRequests.length = 0; m.summonRequests.length = 0;
    }
    check(`${b} opens a window after its big moves (90 s, mid phase)`, exhausted >= 2, `${exhausted}`);
  }

  // …and never without one: a boss with nobody near (idle, or poked from the
  // doorway) has thrown nothing at anyone, so it earns no Yorgunluk.
  for (const b of ALL_BOSSES) {
    const m = new Monster(b, { x: 24, y: 24 }, 0);
    const far = { id: 'p1', position: { x: 24 + BOSS_POISE.engageRange + 12, y: 24 }, alive: true };
    let exhausted = 0;
    for (let i = 0; i < 900; i++) {
      m.state.hp = Math.max(1, Math.floor(m.state.maxHp * 0.5));
      m.state.position.x = 24; m.state.position.y = 24;
      m.update([far], tiles);
      if (m.state.exposed === 'exhaust') exhausted++;
      m.aoeHits.length = 0; m.shouldSummon = false;
      m.dangerRequests.length = 0; m.summonRequests.length = 0;
    }
    check(`${b}: no Yorgunluk with nobody in reach (45 s)`, exhausted === 0, `${exhausted} ticks exposed`);
  }
}

finish('boss');
