import {
  Vec2,
  TileType,
  MONSTER_STATS,
  TICK_RATE,
  TELEGRAPH_CIRCLE,
  TELEGRAPH_CONE,
  TELEGRAPH_LINE,
  BOSS_ABILITY_WINDUP_TICKS,
  BOSS_TUNING,
  DANGER_CIRCLE,
  DANGER_LINE,
  partyExtra,
} from '../../shared/types';

import {
  type MonsterContext,
  type NearestPlayer,
  type AttackResult,
  DETECTION_RANGE,
  ATTACK_RANGE,
  SPIDER_WEB_COOLDOWN,
  SPIDER_WEB_SLOW_MULT,
  SPIDER_WEB_SLOW_DURATION,
  tryAttack,
  startBossAoe,
  hasLineOfSight,
} from './MonsterAI';
import { bossTick, blastOnPlayers, lanesFrom } from './BossMechanics';
import { beginCast, tickCast, setTelegraph, clearTelegraph, rayLength } from './ContentAI';

// --- Boss charge constants ---
export const BOSS_CHARGE_RANGE = 6;
export const BOSS_CHARGE_SPEED_MULT = 3.0;
export const BOSS_CHARGE_DURATION = 20; // ticks

/**
 * Selvira's and Karanmir's charge is read before it lands: a lane lights up for
 * `BOSS_TUNING.chargeWindupTicks` (solo ×1.25 through castMult), then the boss runs
 * along it. It used to start on the tick the player came into range with no tell
 * at all. The lane is the boss telegraph (the client draws it like Kael's).
 */
function beginChargeWindup(m: MonsterContext, nearest: NearestPlayer, tiles: TileType[][], perTick: number): void {
  const dx = (nearest.position.x - m.state.position.x) / nearest.distance;
  const dy = (nearest.position.y - m.state.position.y) / nearest.distance;
  m.chargeDir = { x: dx, y: dy };
  m.updateFacing(dx, dy);
  m.chargeHitPlayerIds.length = 0;
  beginCast(m, BOSS_TUNING.chargeWindupTicks);
  setTelegraph(
    m, TELEGRAPH_LINE,
    rayLength(tiles, m.state.position.x, m.state.position.y, dx, dy, perTick * BOSS_CHARGE_DURATION),
    dx, dy, BOSS_TUNING.chargeHalfWidth,
  );
}

/**
 * [boss-party] The nearest hero is in melee: in a party, now and then the charge
 * goes to someone standing back instead (BOSS_TUNING.partyChargeCd). Solo: never.
 */
function partyChargeTarget(
  m: MonsterContext, players: ReadonlyArray<{ id: string; position: Vec2; alive: boolean }>, nearest: NearestPlayer,
): NearestPlayer | null {
  if (m.partyChargeCd > 0 || m.attackCooldown > 0 || nearest.distance > ATTACK_RANGE + 0.3) return null;
  let best: { id: string; position: Vec2; alive: boolean } | null = null;
  let bestD = 0;
  for (const p of players) {
    if (!p.alive || p.id === nearest.id) continue;
    const dx = p.position.x - m.state.position.x;
    const dy = p.position.y - m.state.position.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d < BOSS_TUNING.partyChargeMinDist || d > BOSS_CHARGE_RANGE || d <= bestD) continue;
    best = p;
    bestD = d;
  }
  if (!best) return null;
  m.partyChargeCd = BOSS_TUNING.partyChargeCd;
  _partyPick.id = best.id;
  _partyPick.position = best.position;
  _partyPick.distance = bestD;
  return _partyPick;
}
const _partyPick: NearestPlayer = { id: '', position: { x: 0, y: 0 }, distance: 0 };

/**
 * [boss-focus] Bosses with no charge turn on the back line in a party: while the
 * nearest hero is in melee, every BOSS_TUNING.partyFocusCd ticks the boss walks to
 * and swings at someone standing back for BOSS_TUNING.partyFocusTicks. Solo: never.
 * Returns the hero to chase (the nearest when there is no focus).
 */
function partyFocus(
  m: MonsterContext, players: ReadonlyArray<{ id: string; position: Vec2; alive: boolean }>, nearest: NearestPlayer,
): NearestPlayer {
  if (m.partyFocusTicks > 0 && m.partyFocusId) {
    for (const p of players) {
      if (p.id !== m.partyFocusId || !p.alive) continue;
      const dx = p.position.x - m.state.position.x;
      const dy = p.position.y - m.state.position.y;
      _focusPick.id = p.id;
      _focusPick.position = p.position;
      _focusPick.distance = Math.sqrt(dx * dx + dy * dy);
      return _focusPick;
    }
    m.partyFocusTicks = 0;
  }
  if (m.partyChargeCd > 0 || nearest.distance > ATTACK_RANGE + 0.3) return nearest;
  let best: { id: string; position: Vec2; alive: boolean } | null = null;
  let bestD = 0;
  for (const p of players) {
    if (!p.alive || p.id === nearest.id) continue;
    const dx = p.position.x - m.state.position.x;
    const dy = p.position.y - m.state.position.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d < BOSS_TUNING.partyChargeMinDist || d > BOSS_CHARGE_RANGE || d <= bestD) continue;
    best = p;
    bestD = d;
  }
  if (!best) return nearest;
  m.partyChargeCd = BOSS_TUNING.partyFocusCd;
  m.partyFocusId = best.id;
  m.partyFocusTicks = BOSS_TUNING.partyFocusTicks;
  _focusPick.id = best.id;
  _focusPick.position = best.position;
  _focusPick.distance = bestD;
  return _focusPick;
}
const _focusPick: NearestPlayer = { id: '', position: { x: 0, y: 0 }, distance: 0 };

/** The wind-up ran out: the run starts along the lane. */
function startCharge(m: MonsterContext): void {
  m.aiState = 'charge';
  m.chargeTimer = BOSS_CHARGE_DURATION;
  m.state.attackProgress = 1;
}

/**
 * One tick of the run: everyone the body passes is hit once per charge. When it
 * ends the lane clears and the boss stops for a beat (BOSS_TUNING.chargeRecoveryTicks,
 * with the swing cadence): without it a boss that is no longer held still by
 * being hit chained charges at anyone keeping their distance.
 */
function runCharge(
  m: MonsterContext,
  players: ReadonlyArray<{ id: string; position: Vec2; alive: boolean }>,
  tiles: TileType[][],
  perTick: number,
  damage: number,
): void {
  m.chargeTimer -= 1;
  m.tryMove(m.chargeDir.x * perTick, m.chargeDir.y * perTick, tiles);
  // The body hits what it touches, but only on the drawn lane (plus the hero's
  // body): one who stepped off the lane is not clipped by the boss's reach.
  const reach = ATTACK_RANGE * 1.5;
  const lane = BOSS_TUNING.chargeHalfWidth + BOSS_TUNING.chargeBodyMargin;
  for (const player of players) {
    if (!player.alive || m.chargeHitPlayerIds.includes(player.id)) continue;
    const dx = player.position.x - m.state.position.x;
    const dy = player.position.y - m.state.position.y;
    const lateral = Math.abs(dx * -m.chargeDir.y + dy * m.chargeDir.x);
    if (dx * dx + dy * dy <= reach * reach && lateral <= lane) {
      m.chargeHitPlayerIds.push(player.id);
      m.aoeHits.push({ playerId: player.id, damage });
    }
  }
  if (m.chargeTimer <= 0) {
    clearTelegraph(m);
    m.attackCooldown = Math.max(m.attackCooldown, Math.round(BOSS_TUNING.chargeRecoveryTicks * m.cooldownMult));
  }
}
export const BOSS_SUMMON_COOLDOWN = 200; // ticks

// --- Karanmir's fire ---
//
// The final fight used to escalate purely by multiplying numbers: each phase
// made him faster, hit harder and summon sooner. A fight that only speeds up is
// not more interesting, it is just tighter — the player learns nothing new and
// has no new decision to make. These give each phase a mechanic of its own, and
// they are the Fire, which is what the whole story is about: the thing he is
// carrying keeps getting out.
export const NOVA_COOLDOWN = 150;
/** Long enough to read and walk out of, short enough to be a real threat. */
export const NOVA_WINDUP = 26;
export const NOVA_RADIUS_P1 = 3.6;
export const NOVA_RADIUS_P2 = 4.4;
/** Phase 3's sunburst: wide enough that the answer is the arena wall. */
export const SUNBURST_RADIUS = 7.0;
export const SUNBURST_WINDUP = 40;
export const SUNBURST_COOLDOWN = 220;
/** Nova / sunburst damage as a multiple of his attack (before the phase multiplier). */
export const NOVA_DAMAGE_MULT = 1.15;
export const SUNBURST_DAMAGE_MULT = 1.35;
/** Karanmir's attack multiplier by phase (0-3): the fight escalates. */
export const DEMON_PHASE_ATTACK_MULT: readonly number[] = [1, 1.08, 1.16, 1.25];
/** His charge hits this hard (× the phase multiplier). */
export const DEMON_CHARGE_DAMAGE_MULT = 1.3;

// --- Forge Guardian constants ---
export const FORGE_SLAM_COOLDOWN = 120; // ticks — AoE slam every 6s
export const FORGE_SLAM_RANGE = 2.5; // tiles
export const FORGE_SLAM_DAMAGE_MULT = 1.3; // telegraphed: the heavy-hit weight (difficulty.ts) rides on top
export const FORGE_OVERHEAT_HP = 0.5; // enrage at 50% HP
export const FORGE_OVERHEAT_ATTACK_MULT = 1.15;

// --- Spider Queen constants ---
// Phase-2 web roots every player in range. Kept well under the phase-2 web cooldown
// (SPIDER_WEB_COOLDOWN * 0.5 = 35 ticks) so there is always a free window between webs.
export const SPIDER_WEB_ROOT_TICKS = 18; // 0.9s root vs 1.75s cooldown
/** [web-tell] Faz 2 ağ çemberi: yarıçap (karo) ve kurulma süresi (tick). */
const SPIDER_WEB_SNARE_RADIUS = 1.3;
const SPIDER_WEB_SNARE_ARM_TICKS = 14;

// --- Stone Warden constants ---
export const STONE_PETRIFY_COOLDOWN = 150; // ticks — petrify gaze every 7.5s
export const STONE_PETRIFY_RANGE = 4; // tiles
export const STONE_PETRIFY_STUN_TICKS = 40; // 2 seconds
export const STONE_SHIELD_HP = 0.4; // rock shield at 40% HP
export const STONE_SHIELD_DURATION = 80; // 4 seconds
export const STONE_SHIELD_COOLDOWN = 200; // 10 seconds between shields
export const STONE_SHIELD_DR = 0.7; // %70 damage reduction

// --- Flame Knight constants ---
export const FLAME_CHARGE_COOLDOWN = 100; // ticks — charge every 5s
export const FLAME_CHARGE_SPEED_MULT = 4.0;
export const FLAME_CHARGE_DURATION = 15; // ticks
export const FLAME_SPIN_COOLDOWN = 160; // ticks — spinning slash every 8s
export const FLAME_SPIN_RANGE = 2.0; // tiles
export const FLAME_SPIN_DAMAGE_MULT = 1.5;
/** Charges (Selvira's, the Flame Knight's) hit this hard. */
export const BOSS_CHARGE_DAMAGE_MULT = 1.5;

// --- Selvira (Spider Queen): three phases ---
//   0  web shot, charge, spiderlings
//   1  (66%) Ağ Tarlası — lingering webs under the party; the arena shrinks
//   2  (33%) the old frenzy (faster webs that root, quicker brood) plus
//      Tavandan İniş — she vanishes upward and drops on someone, leaving young
export function updateBossSpiderQueen(
  m: MonsterContext,
  nearest: NearestPlayer | null,
  players: ReadonlyArray<{ id: string; position: Vec2; alive: boolean }>,
  tiles: TileType[][],
): AttackResult {
  const stats = MONSTER_STATS.boss_spider_queen;
  const cfg = BOSS_TUNING.queen;
  const phase = bossTick(m, nearest !== null);
  const extra = partyExtra(m.partySize);
  const phase2 = phase >= 2;

  // Tavandan İniş in flight: she is off the floor entirely.
  if (m.hidden) {
    m.aiState = 'phase';
    m.state.velocity = { x: 0, y: 0 };
    m.abilityTicks -= 1;
    if (m.abilityTicks > 0) return null;
    if (m.abilityStep === 1) {
      const target = players.find((p) => p.id === m.abilityTargetId && p.alive);
      // [boss-room] She lands only where she can see: never through the sealed door onto someone in the corridor.
      if (target && m.canStandAt(target.position.x, target.position.y, tiles)
        && hasLineOfSight(tiles, m.state.position.x, m.state.position.y, target.position.x, target.position.y)) {
        m.state.position.x = target.position.x;
        m.state.position.y = target.position.y;
      }
      m.dangerRequests.push({
        kind: 'burrow', shape: DANGER_CIRCLE, x: m.state.position.x, y: m.state.position.y,
        radius: cfg.leapRadius, armTicks: cfg.leapArmTicks,
        damage: Math.floor(m.scaledAttack * cfg.leapDamageMult), knockback: 8,
      });
      m.abilityStep = 2;
      m.abilityTicks = cfg.leapArmTicks;
      return null;
    }
    m.hidden = false;
    m.phaseActive = false;
    m.abilityStep = 0;
    m.attackCooldown = Math.max(m.attackCooldown, 20);
    m.summonRequests.push({ type: 'spider', count: cfg.leapBroodCount + extra, hpMult: 0.6 });
    return null;
  }

  // Phase 1 — Ağ Tarlası: a web under each player, one more per extra hand.
  if (phase >= 1 && m.abilityCd <= 0 && nearest && nearest.distance <= DETECTION_RANGE + 3) {
    m.abilityCd = cfg.webCooldown;
    blastOnPlayers(m, players, {
      kind: 'web', radius: cfg.webRadius, armTicks: cfg.webArmTicks, lingerTicks: cfg.webLingerTicks,
      damage: 0, slowMult: cfg.webSlowMult, slowTicks: 12,
    }, extra, 3);
  }

  // Phase 2 — Tavandan İniş.
  if (phase2 && m.abilityCd2 <= 0 && nearest && m.chargeTimer <= 0 && m.castTicks <= 0) {
    m.abilityCd2 = cfg.leapCooldown;
    // Drop on whoever is farthest away: the one who thought they were safe.
    let pick = nearest.id;
    let best = -1;
    for (const p of players) {
      if (!p.alive) continue;
      if (!hasLineOfSight(tiles, m.state.position.x, m.state.position.y, p.position.x, p.position.y)) continue; // [boss-room]
      const dx = p.position.x - m.state.position.x;
      const dy = p.position.y - m.state.position.y;
      const d = dx * dx + dy * dy;
      if (d > best) { best = d; pick = p.id; }
    }
    m.abilityTargetId = pick;
    m.hidden = true;
    m.phaseActive = true;
    m.abilityStep = 1;
    m.abilityTicks = cfg.leapRiseTicks;
    return null;
  }

  const webCd = phase2 ? Math.floor(SPIDER_WEB_COOLDOWN * 0.5) : SPIDER_WEB_COOLDOWN;
  const summonCd = phase2 ? Math.floor(BOSS_SUMMON_COOLDOWN * 0.6) : BOSS_SUMMON_COOLDOWN;

  // Web shot — in phase 2, webs ALL players in range
  if (m.webCooldown <= 0 && nearest && nearest.distance <= DETECTION_RANGE) {
    m.webCooldown = webCd;
    if (phase2) {
      // [web-tell] (24 Ara 2026) The mass root used to land at once, with no warning, every 35 ticks or faster
      // (the cooldown runs on ability haste): a party stood rooted more than half the fight. It is now a
      // marked circle under each player: step out in time and nothing happens, stay and you are bound.
      blastOnPlayers(m, players, {
        kind: 'web', radius: SPIDER_WEB_SNARE_RADIUS, armTicks: SPIDER_WEB_SNARE_ARM_TICKS,
        damage: 0, stunTicks: SPIDER_WEB_ROOT_TICKS,
      }, 0, 3, 4, DETECTION_RANGE);
    } else {
      m.webTarget = {
        playerId: nearest.id,
        slowMult: SPIDER_WEB_SLOW_MULT,
        slowTicks: SPIDER_WEB_SLOW_DURATION,
      };
    }
  }

  // Summon spider minions
  if (m.summonCooldown <= 0) {
    m.summonCooldown = summonCd;
    m.shouldSummon = true;
  }

  // Charge (same as demon): the lane winds up, then she runs along it.
  const queenCharge = stats.speed * BOSS_CHARGE_SPEED_MULT / TICK_RATE;
  if (m.castTicks > 0) {
    if (tickCast(m)) startCharge(m);
    return null;
  }
  if (m.chargeTimer > 0) {
    runCharge(m, players, tiles, queenCharge, Math.floor(m.scaledAttack * BOSS_CHARGE_DAMAGE_MULT));
    return null;
  }

  if (!nearest) {
    m.aiState = 'idle';
    m.state.targetPlayerId = null;
    m.state.velocity = { x: 0, y: 0 };
    return null;
  }

  m.state.targetPlayerId = nearest.id;

  if (nearest.distance <= BOSS_CHARGE_RANGE && nearest.distance > ATTACK_RANGE && m.attackCooldown <= 0) {
    beginChargeWindup(m, nearest, tiles, queenCharge);
    return null;
  }
  const backline = partyChargeTarget(m, players, nearest); // [boss-party]
  if (backline) {
    m.state.targetPlayerId = backline.id;
    beginChargeWindup(m, backline, tiles, queenCharge);
    return null;
  }

  m.aiState = 'chase';
  m.moveToward(nearest.position, stats.speed * (phase2 ? 1.2 : 1.0), tiles);
  return tryAttack(m, nearest, m.scaledAttack);
}

// --- Karanmir (Boss Demon): 3 phases at 75/50/25% HP ---
export function updateBossDemon(
  m: MonsterContext,
  nearest: NearestPlayer | null,
  tiles: TileType[][],
  players: ReadonlyArray<{ id: string; position: Vec2; alive: boolean }> = [],
): AttackResult {
  const stats = MONSTER_STATS.boss_demon;
  const cfg = BOSS_TUNING.demon;

  // Phase transitions: 0→1 at 75%, 1→2 at 50%, 2→3 at 25% (shared/bosses.ts)
  const phase = bossTick(m, nearest !== null);
  const extra = partyExtra(m.partySize);

  // Ateş-i Kadim Sütunları (phase 1+): the Fire comes up under every player.
  // He does not stop for it — the pillars are thrown while he keeps coming, so
  // the question is where to stand, not when to hit.
  if (phase >= 1 && m.abilityCd <= 0 && nearest && !m.pendingAoe) {
    m.abilityCd = Math.floor(cfg.pillarCooldown * (phase >= 3 ? 0.7 : 1));
    blastOnPlayers(m, players, {
      kind: 'fire', radius: cfg.pillarRadius, armTicks: cfg.pillarArmTicks, lingerTicks: cfg.pillarLingerTicks,
      damage: Math.floor(m.scaledAttack * cfg.pillarDamageMult),
      tickDamage: Math.max(1, Math.floor(m.scaledAttack * 0.2)), damageType: 'fire',
    }, extra * 2 + (phase >= 3 ? 1 : 0), 3.5);
  }

  // Haç Alevi (phase 2+): a cross of fire through the throne room, turned 45°
  // each time so the safe quarter moves.
  if (phase >= 2 && m.abilityCd2 <= 0 && nearest && !m.pendingAoe) {
    m.abilityCd2 = Math.floor(cfg.crossCooldown * (phase >= 3 ? 0.8 : 1));
    m.abilityStep += 1;
    lanesFrom(m, tiles, 4 + extra * 2, (m.abilityStep % 2) * (Math.PI / 4), {
      kind: 'fire', length: cfg.crossLength, halfWidth: cfg.crossHalfWidth, armTicks: cfg.crossArmTicks,
      lingerTicks: cfg.crossLingerTicks, damage: Math.floor(m.scaledAttack * cfg.crossDamageMult),
      tickDamage: Math.max(1, Math.floor(m.scaledAttack * 0.2)), damageType: 'fire',
    });
  }

  // Phase scaling: faster summons, faster charges, more damage
  const summonCdMult = phase >= 3 ? 0.4 : phase >= 2 ? 0.6 : phase >= 1 ? 0.8 : 1.0;
  const speedMult = phase >= 3 ? 1.5 : phase >= 2 ? 1.3 : phase >= 1 ? 1.1 : 1.0;
  const atkMult = DEMON_PHASE_ATTACK_MULT[Math.min(3, phase)];

  // A charge wind-up is committed: no nova on top of the lane the player is reading.
  const demonCharge = stats.speed * BOSS_CHARGE_SPEED_MULT * speedMult / TICK_RATE;
  if (m.castTicks > 0) {
    if (tickCast(m)) startCharge(m);
    return null;
  }

  // Summons arrive in phase 2. Holding them back keeps phases 0-1 legible —
  // the player learns the charge and the nova before anything else is on the
  // floor competing for attention.
  if (phase >= 2 && m.summonCooldown <= 0) {
    m.summonCooldown = Math.floor(BOSS_SUMMON_COOLDOWN * summonCdMult);
    m.shouldSummon = true;
  }

  // Fire nova — a telegraphed ring centred on him. This is the phase-1
  // mechanic: it makes standing next to him a timed decision rather than the
  // default, and gives melee classes something to read.
  if (phase >= 1 && m.novaCooldown <= 0 && !m.pendingAoe) {
    const sunburst = phase >= 3;
    m.novaCooldown = sunburst ? SUNBURST_COOLDOWN : Math.floor(NOVA_COOLDOWN * (phase >= 2 ? 0.8 : 1));
    startBossAoe(m, {
      kind: TELEGRAPH_CIRCLE,
      radius: sunburst ? SUNBURST_RADIUS : phase >= 2 ? NOVA_RADIUS_P2 : NOVA_RADIUS_P1,
      damage: Math.floor(m.scaledAttack * (sunburst ? SUNBURST_DAMAGE_MULT : NOVA_DAMAGE_MULT) * atkMult),
      windupTicks: sunburst ? SUNBURST_WINDUP : NOVA_WINDUP,
    });
    m.aiState = 'cast';
    m.state.velocity = { x: 0, y: 0 };
    return null;
  }

  // He commits to the cast: no chasing or charging while a nova is winding up,
  // otherwise the telegraph would slide out from under the player who read it.
  if (m.pendingAoe) {
    m.state.velocity = { x: 0, y: 0 };
    return null;
  }

  // Handle charging: the lane winds up (handled before the nova), then he runs along it.
  if (m.chargeTimer > 0) {
    runCharge(m, players, tiles, demonCharge, Math.floor(m.scaledAttack * DEMON_CHARGE_DAMAGE_MULT * atkMult));
    return null;
  }

  if (!nearest) {
    m.aiState = 'idle';
    m.state.targetPlayerId = null;
    m.state.velocity = { x: 0, y: 0 };
    return null;
  }

  m.state.targetPlayerId = nearest.id;

  // Initiate charge if in range
  if (
    nearest.distance <= BOSS_CHARGE_RANGE &&
    nearest.distance > ATTACK_RANGE &&
    m.attackCooldown <= 0
  ) {
    beginChargeWindup(m, nearest, tiles, demonCharge);
    return null;
  }
  const backline = partyChargeTarget(m, players, nearest); // [boss-party]
  if (backline) {
    m.state.targetPlayerId = backline.id;
    beginChargeWindup(m, backline, tiles, demonCharge);
    return null;
  }

  // Normal chase
  m.aiState = 'chase';
  m.moveToward(nearest.position, stats.speed * speedMult, tiles);
  return tryAttack(m, nearest, Math.floor(m.scaledAttack * atkMult));
}

// --- Forge Guardian: AoE ground slam, overheat enrage at 50% HP ---
export function updateBossForgeGuardian(
  m: MonsterContext,
  nearest: NearestPlayer | null,
  players: ReadonlyArray<{ id: string; position: Vec2; alive: boolean }>,
  tiles: TileType[][],
): AttackResult {
  const stats = MONSTER_STATS.boss_forge_guardian;
  const cfg = BOSS_TUNING.forge;
  const phase = bossTick(m, nearest !== null);
  const extra = partyExtra(m.partySize);

  // Phase 1 — Kıvılcım Yağmuru: a spark lands on every player.
  if (phase >= 1 && m.abilityCd <= 0 && nearest && !m.pendingAoe) {
    m.abilityCd = cfg.sparkCooldown;
    blastOnPlayers(m, players, {
      kind: 'fire', radius: cfg.sparkRadius, armTicks: cfg.sparkArmTicks,
      damage: Math.floor(m.scaledAttack * cfg.sparkDamageMult), damageType: 'fire',
    }, extra, 2.5);
  }

  // Phase 2 — Ocak Hattı: the forge vents along the floor in straight lanes.
  if (phase >= 2 && m.abilityCd2 <= 0 && nearest && !m.pendingAoe) {
    m.abilityCd2 = cfg.laneCooldown;
    m.abilityStep += 1;
    lanesFrom(m, tiles, 4 + extra * 2, (m.abilityStep % 2) * (Math.PI / 4), {
      kind: 'fire', length: cfg.laneLength, halfWidth: cfg.laneHalfWidth, armTicks: cfg.laneArmTicks,
      lingerTicks: cfg.laneLingerTicks, damage: Math.floor(m.scaledAttack * cfg.laneDamageMult),
      tickDamage: Math.max(1, Math.floor(m.scaledAttack * 0.2)), damageType: 'fire',
    });
  }

  // Enrage at 50% HP — faster attacks, faster movement
  const hpRatio = m.state.hp / m.state.maxHp;
  const enraged = hpRatio <= FORGE_OVERHEAT_HP;
  const speedMult = enraged ? 1.4 : 1.0;
  const atkMult = enraged ? FORGE_OVERHEAT_ATTACK_MULT : 1.0;

  // Ground slam AoE — telegraphed, resolves after the windup so players can leave
  // the circle. It used to hit everyone the instant it came off cooldown.
  if (m.slamCooldown <= 0 && nearest && nearest.distance <= FORGE_SLAM_RANGE) {
    m.slamCooldown = enraged ? Math.floor(FORGE_SLAM_COOLDOWN * 0.6) : FORGE_SLAM_COOLDOWN;
    startBossAoe(m, {
      kind: TELEGRAPH_CIRCLE,
      radius: FORGE_SLAM_RANGE,
      damage: Math.floor(m.scaledAttack * FORGE_SLAM_DAMAGE_MULT * atkMult),
      windupTicks: enraged
        ? Math.floor(BOSS_ABILITY_WINDUP_TICKS * 0.75)
        : BOSS_ABILITY_WINDUP_TICKS,
    });
    return null;
  }

  // Summon minions periodically (slower than demon)
  if (m.summonCooldown <= 0) {
    m.summonCooldown = BOSS_SUMMON_COOLDOWN * 1.5;
    m.shouldSummon = true;
  }

  if (!nearest) {
    m.aiState = 'idle';
    m.state.targetPlayerId = null;
    m.state.velocity = { x: 0, y: 0 };
    return null;
  }

  const focus = partyFocus(m, players, nearest); // [boss-focus]
  m.state.targetPlayerId = focus.id;
  m.aiState = 'chase';
  m.moveToward(focus.position, stats.speed * speedMult, tiles);
  return tryAttack(m, focus, Math.floor(m.scaledAttack * atkMult));
}

// --- Stone Warden: Petrify gaze (stun), rock shield phase, ground slam ---
export function updateBossStoneWarden(
  m: MonsterContext,
  nearest: NearestPlayer | null,
  players: ReadonlyArray<{ id: string; position: Vec2; alive: boolean }>,
  tiles: TileType[][],
): AttackResult {
  const stats = MONSTER_STATS.boss_stone_warden;
  const cfg = BOSS_TUNING.warden;
  const phase = bossTick(m, nearest !== null);
  const extra = partyExtra(m.partySize);

  // Phase 1 — Göçük: the garden's ceiling comes down. One rock on each player,
  // the rest scattered around them; caught under one, you are dazed.
  if (phase >= 1 && m.abilityCd <= 0 && nearest && !m.pendingAoe) {
    m.abilityCd = phase >= 2 ? Math.floor(cfg.rockCooldown * 0.8) : cfg.rockCooldown;
    blastOnPlayers(m, players, {
      kind: 'rock', radius: cfg.rockRadius, armTicks: cfg.rockArmTicks,
      damage: Math.floor(m.scaledAttack * cfg.rockDamageMult), stunTicks: cfg.rockStunTicks,
    }, cfg.rockExtra + extra, cfg.rockScatter);
  }

  // Phase 2 — Çatlak: cracks run out from him; the gaps between them alternate.
  if (phase >= 2 && m.abilityCd2 <= 0 && nearest && !m.pendingAoe) {
    m.abilityCd2 = cfg.crackCooldown;
    m.abilityStep += 1;
    const arms = cfg.crackArms + extra * 2;
    lanesFrom(m, tiles, arms, (m.abilityStep % 2) * (Math.PI / arms), {
      kind: 'rock', length: cfg.crackLength, halfWidth: cfg.crackHalfWidth, armTicks: cfg.crackArmTicks,
      damage: Math.floor(m.scaledAttack * cfg.crackDamageMult),
    });
  }

  // Rock shield — activate at 40% HP, lasts 4 seconds, recharges.
  // Cooldown is tracked in its own counter; the old version keyed off
  // `shieldTicks <= -200`, but shieldTicks stops decrementing at 0 and can never
  // go negative, so the shield (and STONE_SHIELD_DR) never activated at all.
  if (m.shieldActive) {
    m.shieldTicks -= 1;
    if (m.shieldTicks <= 0) {
      m.shieldActive = false;
      m.shieldCooldownTicks = STONE_SHIELD_COOLDOWN;
    }
  } else if (m.shieldCooldownTicks > 0) {
    m.shieldCooldownTicks -= 1;
  }

  const hpRatio = m.state.hp / m.state.maxHp;
  if (!m.shieldActive && m.shieldCooldownTicks <= 0 && hpRatio <= STONE_SHIELD_HP) {
    m.shieldActive = true;
    m.shieldTicks = STONE_SHIELD_DURATION;
  }

  // Petrify gaze — a telegraphed cone the player can step out of, rather than an
  // undodgeable 2s hard stun applied the moment it came off cooldown.
  if (m.petrifyGazeCooldown <= 0 && nearest && nearest.distance <= STONE_PETRIFY_RANGE) {
    m.petrifyGazeCooldown = STONE_PETRIFY_COOLDOWN;
    const gx = nearest.position.x - m.state.position.x;
    const gy = nearest.position.y - m.state.position.y;
    const gmag = Math.sqrt(gx * gx + gy * gy) || 1;
    startBossAoe(m, {
      kind: TELEGRAPH_CONE,
      radius: STONE_PETRIFY_RANGE,
      damage: 0,
      stunTicks: STONE_PETRIFY_STUN_TICKS,
      dirX: gx / gmag,
      dirY: gy / gmag,
      arc: Math.PI / 5,
      windupTicks: BOSS_ABILITY_WINDUP_TICKS,
    });
    return null;
  }

  // Ground slam AoE (slower than forge)
  if (m.slamCooldown <= 0 && nearest && nearest.distance <= 2.0) {
    m.slamCooldown = FORGE_SLAM_COOLDOWN * 1.2;
    startBossAoe(m, {
      kind: TELEGRAPH_CIRCLE,
      radius: 2.4,
      damage: Math.floor(m.scaledAttack * 1.5),
      windupTicks: BOSS_ABILITY_WINDUP_TICKS,
    });
    return null;
  }

  // Summon gargoyle minions
  if (m.summonCooldown <= 0) {
    m.summonCooldown = BOSS_SUMMON_COOLDOWN * 1.3;
    m.shouldSummon = true;
  }

  if (!nearest) {
    m.aiState = 'idle';
    m.state.targetPlayerId = null;
    m.state.velocity = { x: 0, y: 0 };
    return null;
  }

  const focus = partyFocus(m, players, nearest); // [boss-focus]
  m.state.targetPlayerId = focus.id;
  m.aiState = 'chase';
  // Stone Warden is slow but tanky
  m.moveToward(focus.position, stats.speed * 0.7, tiles);
  return tryAttack(m, focus, m.scaledAttack);
}

// --- Flame Knight: Fast charges, spinning slash AoE, burn DoT ---
export function updateBossFlameKnight(
  m: MonsterContext,
  nearest: NearestPlayer | null,
  players: ReadonlyArray<{ id: string; position: Vec2; alive: boolean }>,
  tiles: TileType[][],
): AttackResult {
  const stats = MONSTER_STATS.boss_flame_knight;
  const cfg = BOSS_TUNING.knight;
  const phase = bossTick(m, nearest !== null);
  const extra = partyExtra(m.partySize);
  const chargeSpeed = stats.speed * FLAME_CHARGE_SPEED_MULT / TICK_RATE;

  // Charge windup. The charge used to start the instant it came off cooldown —
  // the fastest attack in the game was also the only one with no tell. Now a
  // lane lights up first and he runs exactly along it.
  if (m.castTicks > 0) {
    if (tickCast(m)) {
      m.flameChargeTimer = FLAME_CHARGE_DURATION;
      m.chargeHitPlayerIds.length = 0;
      m.abilityVec.x = m.state.position.x;
      m.abilityVec.y = m.state.position.y;
      m.aiState = 'charge';
      m.state.attackProgress = 1;
    }
    return null;
  }

  // Handle active flame charge
  if (m.flameChargeTimer > 0) {
    m.flameChargeTimer -= 1;
    const speed = chargeSpeed;
    m.tryMove(m.flameChargeDir.x * speed, m.flameChargeDir.y * speed, tiles);
    if (m.flameChargeTimer <= 0) {
      clearTelegraph(m);
      // Phase 1+: the ground he crossed keeps burning.
      const tx = m.state.position.x - m.abilityVec.x;
      const ty = m.state.position.y - m.abilityVec.y;
      const run = Math.sqrt(tx * tx + ty * ty);
      if (phase >= 1 && run > 1) {
        m.dangerRequests.push({
          kind: 'fire', shape: DANGER_LINE, x: m.abilityVec.x, y: m.abilityVec.y,
          radius: cfg.chargeHalfWidth * 0.8, dirX: tx / run, dirY: ty / run, length: run,
          armTicks: 6, lingerTicks: cfg.trailLingerTicks, damage: 0,
          tickDamage: Math.max(1, Math.floor(m.scaledAttack * cfg.trailTickDamageMult)),
          tickInterval: BOSS_TUNING.lingerTickInterval, damageType: 'fire',
        });
      }
      // Phase 2 — Zincirleme Hücum: he turns and comes again.
      if (phase >= 2 && m.abilityStep < cfg.chainCharges - 1 && nearest && nearest.distance > 1) {
        m.abilityStep += 1;
        const dx = (nearest.position.x - m.state.position.x) / nearest.distance;
        const dy = (nearest.position.y - m.state.position.y) / nearest.distance;
        m.flameChargeDir = { x: dx, y: dy };
        m.updateFacing(dx, dy);
        beginCast(m, cfg.chargeWindupTicks + cfg.chainGapTicks);
        setTelegraph(
          m, TELEGRAPH_LINE,
          rayLength(tiles, m.state.position.x, m.state.position.y, dx, dy, chargeSpeed * FLAME_CHARGE_DURATION),
          dx, dy, cfg.chargeHalfWidth,
        );
      } else {
        m.abilityStep = 0;
      }
    }

    // Hit players during charge — once per player per charge. Without this guard the
    // charge pushed an aoeHit every tick it overlapped, landing up to 15 separate
    // attack*1.5 hits in 0.75s (an unavoidable instant kill on later floors).
    // Only on the drawn lane (plus the hero's body), like Selvira's and Karanmir's charge.
    const lane = cfg.chargeHalfWidth + BOSS_TUNING.chargeBodyMargin;
    for (const player of players) {
      if (!player.alive) continue;
      if (m.chargeHitPlayerIds.includes(player.id)) continue;
      const dx = player.position.x - m.state.position.x;
      const dy = player.position.y - m.state.position.y;
      const lateral = Math.abs(dx * -m.flameChargeDir.y + dy * m.flameChargeDir.x);
      if (Math.sqrt(dx * dx + dy * dy) <= ATTACK_RANGE * 1.5 && lateral <= lane) {
        m.chargeHitPlayerIds.push(player.id);
        m.aoeHits.push({ playerId: player.id, damage: Math.floor(m.scaledAttack * BOSS_CHARGE_DAMAGE_MULT) });
      }
    }
    return null;
  }

  // Spinning slash AoE — telegraphed ring
  if (m.spinCooldown <= 0 && nearest && nearest.distance <= FLAME_SPIN_RANGE) {
    m.spinCooldown = FLAME_SPIN_COOLDOWN;
    // A bigger party cannot simply stand off and watch: embers land on everyone
    // who is NOT in the ring.
    if (extra > 0) {
      for (const p of players) {
        if (!p.alive || p.id === nearest.id) continue;
        m.dangerRequests.push({
          kind: 'fire', shape: DANGER_CIRCLE, x: p.position.x, y: p.position.y,
          radius: cfg.emberRadius, armTicks: cfg.emberArmTicks,
          damage: Math.floor(m.scaledAttack * cfg.emberDamageMult), damageType: 'fire',
        });
      }
    }
    startBossAoe(m, {
      kind: TELEGRAPH_CIRCLE,
      radius: FLAME_SPIN_RANGE + 0.4,
      damage: Math.floor(m.scaledAttack * FLAME_SPIN_DAMAGE_MULT),
      windupTicks: Math.floor(BOSS_ABILITY_WINDUP_TICKS * 0.8),
    });
    return null;
  }

  // Initiate charge at medium range
  if (
    m.flameChargeCooldown <= 0 &&
    nearest &&
    nearest.distance <= BOSS_CHARGE_RANGE &&
    nearest.distance > ATTACK_RANGE * 2
  ) {
    m.flameChargeCooldown = FLAME_CHARGE_COOLDOWN;
    const dx = nearest.position.x - m.state.position.x;
    const dy = nearest.position.y - m.state.position.y;
    const dist = nearest.distance;
    m.flameChargeDir = { x: dx / dist, y: dy / dist };
    m.updateFacing(dx, dy);
    m.abilityStep = 0;
    beginCast(m, cfg.chargeWindupTicks);
    setTelegraph(
      m, TELEGRAPH_LINE,
      rayLength(tiles, m.state.position.x, m.state.position.y, dx / dist, dy / dist, chargeSpeed * FLAME_CHARGE_DURATION),
      dx / dist, dy / dist, cfg.chargeHalfWidth,
    );
    return null;
  }

  // Summon lava_slime minions
  if (m.summonCooldown <= 0) {
    m.summonCooldown = BOSS_SUMMON_COOLDOWN * 1.4;
    m.shouldSummon = true;
  }

  if (!nearest) {
    m.aiState = 'idle';
    m.state.targetPlayerId = null;
    m.state.velocity = { x: 0, y: 0 };
    return null;
  }

  const focus = partyFocus(m, players, nearest); // [boss-focus]
  m.state.targetPlayerId = focus.id;
  m.aiState = 'chase';
  // Flame Knight is fast
  m.moveToward(focus.position, stats.speed * 1.3, tiles);
  return tryAttack(m, focus, m.scaledAttack);
}
