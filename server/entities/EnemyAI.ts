// ==========================================================================
// Content pack 3 — a role for every act that the roster did not have yet.
//
//   grave_hound        pack pouncer      sidestep the lane; they are fragile
//   dark_nun           healer            interrupt the prayer or kill her first
//   chain_jailer       puller            do not stand in the chain's lane
//   goblin_bombardier  artillery         keep moving, then dive the back line
//   deep_spawner       brood             kill the nest before the swarm grows
//   rift_assassin      flanker           when it vanishes, turn around
//   crystal_golem      shockwave         stand in the gap between the rings
//   heresiarch         brander           the marked one walks away from friends
//   ember_elemental    trail / pulse     do not fight where it has walked
//   star_wisp          collapsing rings  stand in the gap, never in the middle (pack 4)
//   throne_guard       spear lane        sidestep the thrust, then punish (pack 4)
//
// Tunables live in shared/monsters.ts (MONSTER_BEHAVIOR). Like ContentAI, these
// only ASK for things (dangers, summons, heals, pulls); ContentDirector answers.
// ==========================================================================
import {
  Vec2,
  TileType,
  MONSTER_STATS,
  MONSTER_BEHAVIOR,
  TELEGRAPH_LINE,
  TELEGRAPH_CONE,
  TICK_RATE,
  DANGER_CIRCLE,
  DANGER_RING,
} from '../../shared/types';
import {
  type MonsterContext,
  type NearestPlayer,
  type AttackResult,
  DETECTION_RANGE,
  idleWander,
  tryAttack,
  startBossAoe,
  updateRangedCaster,
  hasLineOfSight,
} from './MonsterAI';
import { beginCast, tickCast, setTelegraph, clearTelegraph, rayLength, stopChannel } from './ContentAI';

type PlayerRef = { id: string; position: Vec2; alive: boolean };


function retreat(m: MonsterContext, from: Vec2, speed: number, tiles: TileType[][]): boolean {
  const dx = m.state.position.x - from.x;
  const dy = m.state.position.y - from.y;
  const dist = Math.sqrt(dx * dx + dy * dy);
  if (dist < 0.01) return false;
  const px = m.state.position.x;
  const py = m.state.position.y;
  const step = speed * m.slowMultiplier * m.floorSpeedMultiplier / TICK_RATE;
  m.tryMove((dx / dist) * step, (dy / dist) * step, tiles);
  m.updateFacing(-dx, -dy);
  return Math.abs(m.state.position.x - px) + Math.abs(m.state.position.y - py) > 0.01;
}

function hold(m: MonsterContext): void {
  m.state.velocity.x = 0;
  m.state.velocity.y = 0;
}

// --- Mezar Kurdu: the pack pounce -----------------------------------------
// Two or three come at once. Each one, at mid range, crouches — a short strip
// lights up toward you — and then it is at the far end of the strip. The strip
// is locked at the crouch, so one step sideways is the answer; a pack that all
// pounces at the same spot is a gift to a cleave.
export function updateGraveHound(
  m: MonsterContext,
  nearest: NearestPlayer | null,
  players: ReadonlyArray<PlayerRef>,
  tiles: TileType[][],
): AttackResult {
  const stats = MONSTER_STATS.grave_hound;
  const cfg = MONSTER_BEHAVIOR.grave_hound;

  if (m.abilityTicks > 0) {
    // Mid-pounce.
    m.abilityTicks -= 1;
    m.aiState = 'charge';
    const step = cfg.leapSpeed / TICK_RATE;
    const px = m.state.position.x;
    const py = m.state.position.y;
    m.tryMove(m.abilityVec.x * step, m.abilityVec.y * step, tiles);
    for (const p of players) {
      if (!p.alive || m.chargeHitPlayerIds.includes(p.id)) continue;
      const dx = p.position.x - m.state.position.x;
      const dy = p.position.y - m.state.position.y;
      const reach = cfg.leapHalfWidth + 0.3;
      if (dx * dx + dy * dy <= reach * reach) {
        m.chargeHitPlayerIds.push(p.id);
        m.aoeHits.push({ playerId: p.id, damage: Math.floor(m.scaledAttack * cfg.leapDamageMult) });
        m.abilityTicks = 0;
      }
    }
    const moved = Math.abs(m.state.position.x - px) + Math.abs(m.state.position.y - py);
    if (moved < step * 0.4) m.abilityTicks = 0;
    if (m.abilityTicks <= 0) {
      clearTelegraph(m);
      m.attackCooldown = Math.max(m.attackCooldown, 10);
    }
    return null;
  }

  if (m.castTicks > 0) {
    if (tickCast(m)) {
      m.abilityTicks = Math.max(1, Math.ceil(m.state.telegraphRadius / (cfg.leapSpeed / TICK_RATE)));
      m.chargeHitPlayerIds.length = 0;
      m.state.attackProgress = 1;
    }
    return null;
  }

  if (!nearest || nearest.distance > DETECTION_RANGE + 1) return idleWander(m, stats.speed * 0.35, tiles, 30);
  m.state.targetPlayerId = nearest.id;

  if (
    m.abilityCd <= 0 && nearest.distance >= cfg.leapMinDist && nearest.distance <= cfg.leapMaxDist &&
    hasLineOfSight(tiles, m.state.position.x, m.state.position.y, nearest.position.x, nearest.position.y)
  ) {
    const dx = (nearest.position.x - m.state.position.x) / nearest.distance;
    const dy = (nearest.position.y - m.state.position.y) / nearest.distance;
    m.abilityCd = cfg.leapCooldownTicks + Math.floor(Math.random() * 30);
    m.abilityVec.x = dx;
    m.abilityVec.y = dy;
    const len = rayLength(tiles, m.state.position.x, m.state.position.y, dx, dy, nearest.distance + 1);
    beginCast(m, cfg.leapWindupTicks);
    setTelegraph(m, TELEGRAPH_LINE, len, dx, dy, cfg.leapHalfWidth);
    m.updateFacing(dx, dy);
    return null;
  }

  m.aiState = 'chase';
  m.moveToward(nearest.position, stats.speed, tiles);
  return tryAttack(m, nearest, m.scaledAttack);
}

// --- Kara Rahibe: the healer ------------------------------------------------
// She hangs back. When something in her room is hurt she prays: a thread runs
// to it and, if the prayer finishes, it and everything around it closes a
// quarter of its wounds. The prayer breaks on a solid hit. The answer is the
// one every action-RPG healer asks for — and it is never "ignore her".
export function updateDarkNun(
  m: MonsterContext,
  nearest: NearestPlayer | null,
  tiles: TileType[][],
): AttackResult {
  const stats = MONSTER_STATS.dark_nun;
  const cfg = MONSTER_BEHAVIOR.dark_nun;
  const ally = m.supportTarget;

  if (m.castTicks > 0) {
    if (!ally || !ally.state.alive) {
      m.castTicks = 0;
      stopChannel(m);
      m.abilityCd = 30;
      return null;
    }
    m.state.tetherId = ally.state.id;
    if (tickCast(m)) {
      m.state.tetherId = undefined;
      m.abilityCd = cfg.healCooldownTicks;
      m.allyHeals.push({ x: ally.state.position.x, y: ally.state.position.y, radius: cfg.healRadius, fraction: cfg.healFraction });
    }
    return null;
  }

  if (!nearest || nearest.distance > DETECTION_RANGE + 2) return idleWander(m, stats.speed * 0.3, tiles, 30);
  m.state.targetPlayerId = nearest.id;

  // ContentDirector only hands her an ally that is hurt enough.
  if (ally && ally.state.alive && m.abilityCd <= 0) {
    const dx = ally.state.position.x - m.state.position.x;
    const dy = ally.state.position.y - m.state.position.y;
    if (dx * dx + dy * dy <= cfg.healRange * cfg.healRange) {
      beginCast(m, cfg.healCastTicks, cfg.castPoise);
      m.state.tetherId = ally.state.id;
      return null;
    }
    m.aiState = 'chase';
    m.moveToward(ally.state.position, stats.speed, tiles);
    return null;
  }
  return updateRangedCaster(m, nearest, tiles);
}

// --- Zincirli Dev: the chain ------------------------------------------------
// A long, thin lane reaches toward you and locks. When it fills, the first
// player in it is dragged to the giant's feet — and the mace is already up.
export function updateChainJailer(
  m: MonsterContext,
  nearest: NearestPlayer | null,
  players: ReadonlyArray<PlayerRef>,
  tiles: TileType[][],
): AttackResult {
  const stats = MONSTER_STATS.chain_jailer;
  const cfg = MONSTER_BEHAVIOR.chain_jailer;

  if (m.castTicks > 0) {
    if (tickCast(m)) {
      m.abilityCd = cfg.hookCooldownTicks;
      const len = m.state.telegraphRadius;
      const dx = m.state.telegraphDirX;
      const dy = m.state.telegraphDirY;
      // First player along the lane.
      let hit: PlayerRef | null = null;
      let bestAlong = Infinity;
      for (const p of players) {
        if (!p.alive) continue;
        const rx = p.position.x - m.state.position.x;
        const ry = p.position.y - m.state.position.y;
        const along = rx * dx + ry * dy;
        // The lane stops a step short of the wall; a player pressed against it is still in reach.
        if (along < 0 || along > len + 0.5) continue;
        if (Math.abs(-rx * dy + ry * dx) > cfg.hookHalfWidth + 0.3) continue;
        if (along < bestAlong) { bestAlong = along; hit = p; }
      }
      clearTelegraph(m);
      if (hit) {
        m.hookPulls.push({
          playerId: hit.id,
          x: m.state.position.x + dx * cfg.hookLandDist,
          y: m.state.position.y + dy * cfg.hookLandDist,
          damage: Math.floor(m.scaledAttack * cfg.hookDamageMult),
        });
        // The follow-up swing is ready the moment they land.
        m.attackCooldown = 0;
      }
    }
    return null;
  }

  if (!nearest || nearest.distance > DETECTION_RANGE + 2) return idleWander(m, stats.speed * 0.3, tiles, 30);
  m.state.targetPlayerId = nearest.id;

  if (
    m.abilityCd <= 0 && nearest.distance >= cfg.hookMinDist && nearest.distance <= cfg.hookRange &&
    hasLineOfSight(tiles, m.state.position.x, m.state.position.y, nearest.position.x, nearest.position.y)
  ) {
    const dx = (nearest.position.x - m.state.position.x) / nearest.distance;
    const dy = (nearest.position.y - m.state.position.y) / nearest.distance;
    const len = rayLength(tiles, m.state.position.x, m.state.position.y, dx, dy, cfg.hookRange);
    beginCast(m, cfg.hookCastTicks);
    setTelegraph(m, TELEGRAPH_LINE, len, dx, dy, cfg.hookHalfWidth);
    m.updateFacing(dx, dy);
    return null;
  }

  m.aiState = 'chase';
  m.moveToward(nearest.position, stats.speed, tiles);
  return tryAttack(m, nearest, m.scaledAttack);
}

// --- Goblin Topçu: the mortar -----------------------------------------------
// It wants distance. From there it lobs three shells: one where you stand, two
// around it, landing one after the other. Standing still is the only way to be
// hit by all three; walking up to it makes it drop the tube and run.
export function updateGoblinBombardier(
  m: MonsterContext,
  nearest: NearestPlayer | null,
  players: ReadonlyArray<PlayerRef>,
  tiles: TileType[][],
): AttackResult {
  const stats = MONSTER_STATS.goblin_bombardier;
  const cfg = MONSTER_BEHAVIOR.goblin_bombardier;

  if (m.castTicks > 0) {
    if (tickCast(m)) {
      m.abilityCd = cfg.mortarCooldownTicks;
      const target = players.find((p) => p.id === m.abilityTargetId && p.alive);
      if (target) {
        for (let i = 0; i < cfg.shellCount; i++) {
          const a = Math.random() * Math.PI * 2;
          const off = i === 0 ? 0 : cfg.shellScatter * (0.6 + Math.random() * 0.4);
          m.dangerRequests.push({
            kind: 'blast', shape: DANGER_CIRCLE,
            x: target.position.x + Math.cos(a) * off, y: target.position.y + Math.sin(a) * off,
            radius: cfg.shellRadius, armTicks: cfg.shellArmTicks + i * cfg.shellStepTicks,
            damage: Math.floor(m.scaledAttack * cfg.shellDamageMult), damageType: 'fire', knockback: 3,
          });
        }
      }
    }
    return null;
  }

  if (!nearest || nearest.distance > DETECTION_RANGE + 3) return idleWander(m, stats.speed * 0.3, tiles, 30);
  m.state.targetPlayerId = nearest.id;

  if (nearest.distance < cfg.preferredMin) {
    m.aiState = 'retreat';
    if (retreat(m, nearest.position, stats.speed * 1.15, tiles)) return null;
    // Cornered: stab.
    return tryAttack(m, nearest, m.scaledAttack);
  }

  if (m.abilityCd <= 0 && nearest.distance <= cfg.mortarRange) {
    m.abilityTargetId = nearest.id;
    m.updateFacing(nearest.position.x - m.state.position.x, nearest.position.y - m.state.position.y);
    beginCast(m, cfg.mortarCastTicks);
    return null;
  }

  if (nearest.distance > cfg.mortarRange - 1) {
    m.aiState = 'chase';
    m.moveToward(nearest.position, stats.speed, tiles);
  } else {
    m.aiState = 'attack';
    hold(m);
  }
  return null;
}

// --- Derin Döl: the brood ---------------------------------------------------
// Slow, soft, and never alone for long. Every few seconds it shudders and two
// young crawl out of it; the shudder is breakable. Ignore it and the room fills.
export function updateDeepSpawner(
  m: MonsterContext,
  nearest: NearestPlayer | null,
  tiles: TileType[][],
): AttackResult {
  const stats = MONSTER_STATS.deep_spawner;
  const cfg = MONSTER_BEHAVIOR.deep_spawner;

  if (m.castTicks > 0) {
    if (tickCast(m)) {
      m.abilityCd = cfg.broodCooldownTicks;
      const room = Math.max(0, Math.min(cfg.broodCount, cfg.maxBrood - m.raisedAlive));
      if (room > 0) m.summonRequests.push({ type: 'spider', count: room, hpMult: cfg.broodHpMult, bound: true });
    }
    return null;
  }

  if (!nearest || nearest.distance > DETECTION_RANGE + 1) return idleWander(m, stats.speed * 0.4, tiles, 30);
  m.state.targetPlayerId = nearest.id;

  if (m.abilityCd <= 0 && m.raisedAlive < cfg.maxBrood) {
    beginCast(m, cfg.broodCastTicks, cfg.castPoise);
    return null;
  }

  m.aiState = 'chase';
  m.moveToward(nearest.position, stats.speed, tiles);
  return tryAttack(m, nearest, m.scaledAttack);
}

// --- Gölge Suikastçı: the flank ---------------------------------------------
// It melts into a shimmer — untouchable for a second — and steps out of the
// shadow BEHIND whoever it was hunting, blade already drawn back in a cone.
// The tell is the vanish itself: when it goes, turn around or keep moving.
export function updateRiftAssassin(
  m: MonsterContext,
  nearest: NearestPlayer | null,
  players: ReadonlyArray<PlayerRef>,
  tiles: TileType[][],
): AttackResult {
  const stats = MONSTER_STATS.rift_assassin;
  const cfg = MONSTER_BEHAVIOR.rift_assassin;

  if (m.phaseActive) {
    m.aiState = 'phase';
    hold(m);
    m.abilityTicks -= 1;
    if (m.abilityTicks > 0) return null;
    m.phaseActive = false;
    const target = players.find((p) => p.id === m.abilityTargetId && p.alive);
    if (!target) return null;
    // Behind = on the far side of the target from where it vanished.
    const ax = target.position.x - m.abilityVec.x;
    const ay = target.position.y - m.abilityVec.y;
    const amag = Math.sqrt(ax * ax + ay * ay) || 1;
    const bx = target.position.x + (ax / amag) * cfg.behindDist;
    const by = target.position.y + (ay / amag) * cfg.behindDist;
    if (m.canStandAt(bx, by, tiles) && hasLineOfSight(tiles, target.position.x, target.position.y, bx, by)
      && hasLineOfSight(tiles, m.state.position.x, m.state.position.y, target.position.x, target.position.y)) {
      m.state.position.x = bx;
      m.state.position.y = by;
    }
    const dx = target.position.x - m.state.position.x;
    const dy = target.position.y - m.state.position.y;
    const mag = Math.sqrt(dx * dx + dy * dy) || 1;
    m.updateFacing(dx, dy);
    startBossAoe(m, {
      kind: TELEGRAPH_CONE, radius: cfg.stabRange, arc: cfg.stabArc, dirX: dx / mag, dirY: dy / mag,
      damage: Math.floor(m.scaledAttack * cfg.stabDamageMult), windupTicks: cfg.stabWindupTicks,
    });
    return null;
  }

  if (!nearest || nearest.distance > DETECTION_RANGE + 2) return idleWander(m, stats.speed * 0.35, tiles, 30);
  m.state.targetPlayerId = nearest.id;

  if (m.abilityCd <= 0 && nearest.distance <= cfg.maxDist && nearest.distance > 1.4) {
    m.abilityCd = cfg.vanishCooldownTicks;
    m.abilityTargetId = nearest.id;
    m.abilityVec.x = m.state.position.x;
    m.abilityVec.y = m.state.position.y;
    m.phaseActive = true;
    m.abilityTicks = cfg.vanishTicks;
    hold(m);
    return null;
  }

  m.aiState = 'chase';
  m.moveToward(nearest.position, stats.speed, tiles);
  return tryAttack(m, nearest, m.scaledAttack);
}

// --- Kristal Dev: the shockwave ---------------------------------------------
// It lifts both fists, then the floor answers in rings walking outward, one
// after another. Every ring has a gap behind it: step INTO the wave, between
// two rings, or roll through one. Running straight away only works if you are
// fast — the rings are.
export function updateCrystalGolem(
  m: MonsterContext,
  nearest: NearestPlayer | null,
  tiles: TileType[][],
): AttackResult {
  const stats = MONSTER_STATS.crystal_golem;
  const cfg = MONSTER_BEHAVIOR.crystal_golem;

  if (m.castTicks > 0) {
    if (tickCast(m)) {
      m.abilityCd = cfg.waveCooldownTicks;
      ringWave(m, m.state.position.x, m.state.position.y, cfg.waveRings, cfg.waveInner, cfg.waveStep,
        cfg.waveWidth, cfg.waveArmTicks, cfg.waveStepTicks, Math.floor(m.scaledAttack * cfg.waveDamageMult), 'crystal');
    }
    return null;
  }

  if (!nearest || nearest.distance > DETECTION_RANGE + 1) return idleWander(m, stats.speed * 0.3, tiles, 30);
  m.state.targetPlayerId = nearest.id;

  if (m.abilityCd <= 0 && nearest.distance <= cfg.waveTrigger) {
    beginCast(m, cfg.waveCastTicks);
    return null;
  }

  m.aiState = 'chase';
  m.moveToward(nearest.position, stats.speed, tiles);
  return tryAttack(m, nearest, m.scaledAttack);
}

/**
 * Concentric rings walking outward from (x, y). Shared by the golem and the
 * bosses' shockwaves: each ring arms `stepTicks` after the one inside it.
 */
export function ringWave(
  m: MonsterContext, x: number, y: number, rings: number, inner: number, step: number, width: number,
  armTicks: number, stepTicks: number, damage: number, kind: 'crystal' | 'fire' | 'rock' | 'void' | 'hex' | 'root' = 'crystal',
): void {
  for (let i = 0; i < rings; i++) {
    const r0 = inner + i * step;
    m.dangerRequests.push({
      kind, shape: DANGER_RING, x, y, radius: r0 + width, inner: r0,
      armTicks: armTicks + i * stepTicks, damage, knockback: 4,
      damageType: kind === 'fire' ? 'fire' : undefined,
    });
  }
}

// --- Sapkın Başrahip: the brand ---------------------------------------------
// It points at one of you and a red sigil starts filling around that player —
// and follows them. A moment before it fills it stops following. Whoever was
// standing near the branded player when it goes off is hit too, so in a party
// the branded one walks AWAY from everyone, then steps out at the last second.
export function updateHeresiarch(
  m: MonsterContext,
  nearest: NearestPlayer | null,
  players: ReadonlyArray<PlayerRef>,
  tiles: TileType[][],
): AttackResult {
  const cfg = MONSTER_BEHAVIOR.heresiarch;

  if (m.castTicks > 0) {
    if (tickCast(m)) {
      m.abilityCd = cfg.brandCooldownTicks;
      const target = players.find((p) => p.id === m.abilityTargetId && p.alive);
      if (target) {
        m.dangerRequests.push({
          kind: 'brand', shape: DANGER_CIRCLE, x: target.position.x, y: target.position.y,
          radius: cfg.brandRadius, armTicks: cfg.brandArmTicks,
          damage: Math.floor(m.scaledAttack * cfg.brandDamageMult), damageType: 'fire', knockback: 5,
          followId: target.id, lockTicks: cfg.brandLockTicks,
        });
      }
    }
    return null;
  }

  if (nearest && m.abilityCd <= 0 && nearest.distance <= cfg.brandRange) {
    // Brand whoever has the most company: that is where it hurts.
    let pick: PlayerRef | null = null;
    let bestCrowd = -1;
    for (const p of players) {
      if (!p.alive) continue;
      const dx = p.position.x - m.state.position.x;
      const dy = p.position.y - m.state.position.y;
      if (dx * dx + dy * dy > cfg.brandRange * cfg.brandRange) continue;
      let crowd = 0;
      for (const q of players) {
        if (q === p || !q.alive) continue;
        const qx = q.position.x - p.position.x;
        const qy = q.position.y - p.position.y;
        if (qx * qx + qy * qy <= 9) crowd++;
      }
      if (crowd > bestCrowd) { bestCrowd = crowd; pick = p; }
    }
    if (pick) {
      m.abilityTargetId = pick.id;
      m.state.targetPlayerId = pick.id;
      beginCast(m, cfg.brandCastTicks);
      return null;
    }
  }
  return updateRangedCaster(m, nearest, tiles);
}

// --- Kor Elementali: the burning path ---------------------------------------
// Everywhere it walks keeps burning for a few seconds, so chasing you around a
// room paints the room. Close in and it pulses: a ring of fire around itself
// that you can see filling — step out, then punish.
export function updateEmberElemental(
  m: MonsterContext,
  nearest: NearestPlayer | null,
  tiles: TileType[][],
): AttackResult {
  const stats = MONSTER_STATS.ember_elemental;
  const cfg = MONSTER_BEHAVIOR.ember_elemental;

  // Planted while its own pulse fills around it.
  if (m.castTicks > 0) {
    tickCast(m);
    return null;
  }

  if (!nearest || nearest.distance > DETECTION_RANGE + 1) return idleWander(m, stats.speed * 0.3, tiles, 30);
  m.state.targetPlayerId = nearest.id;

  // The trail: a small burning patch behind it every so often while it moves.
  m.abilityCd2 -= 1;
  if (m.abilityCd2 <= 0 && (Math.abs(m.state.velocity.x) + Math.abs(m.state.velocity.y)) > 0.01) {
    m.abilityCd2 = cfg.trailInterval;
    m.dangerRequests.push({
      kind: 'fire', shape: DANGER_CIRCLE, x: m.state.position.x, y: m.state.position.y,
      radius: cfg.trailRadius, armTicks: 8, lingerTicks: cfg.trailLingerTicks, damage: 0,
      tickDamage: Math.max(1, Math.floor(m.scaledAttack * cfg.trailTickDamageMult)), tickInterval: 10,
      damageType: 'fire',
    });
  }

  if (m.abilityCd <= 0 && nearest.distance <= cfg.pulseTrigger) {
    m.abilityCd = cfg.pulseCooldownTicks;
    m.dangerRequests.push({
      kind: 'fire', shape: DANGER_CIRCLE, x: m.state.position.x, y: m.state.position.y,
      radius: cfg.pulseRadius, armTicks: cfg.pulseCastTicks, damage: Math.floor(m.scaledAttack * cfg.pulseDamageMult),
      damageType: 'fire', knockback: 6,
    });
    beginCast(m, cfg.pulseCastTicks);
    return null;
  }

  m.aiState = 'chase';
  m.moveToward(nearest.position, stats.speed, tiles);
  return tryAttack(m, nearest, m.scaledAttack);
}

// --- Yıldız Ruhu: the collapsing star ---------------------------------------
// Mirror of the golem. It marks where you STAND: an outer ring lands first, a
// middle ring after it, the core last. Running out early walks into the outer
// ring; standing still eats the core. The answer is the dark gap between two
// rings, or a roll through one.
export function updateStarWisp(
  m: MonsterContext,
  nearest: NearestPlayer | null,
  players: ReadonlyArray<PlayerRef>,
  tiles: TileType[][],
): AttackResult {
  const cfg = MONSTER_BEHAVIOR.star_wisp;

  if (m.castTicks > 0) {
    if (tickCast(m)) {
      m.abilityCd = cfg.collapseCooldownTicks;
      let target: PlayerRef | null = null;
      for (const p of players) if (p.alive && p.id === m.abilityTargetId) target = p;
      if (target) {
        const x = target.position.x;
        const y = target.position.y;
        const damage = Math.floor(m.scaledAttack * cfg.collapseDamageMult);
        m.dangerRequests.push({
          kind: 'void', shape: DANGER_RING, x, y, radius: cfg.collapseOuterOut, inner: cfg.collapseOuterIn,
          armTicks: cfg.collapseArmTicks, damage, knockback: 3,
        });
        m.dangerRequests.push({
          kind: 'void', shape: DANGER_RING, x, y, radius: cfg.collapseMidOut, inner: cfg.collapseMidIn,
          armTicks: cfg.collapseArmTicks + cfg.collapseStepTicks, damage, knockback: 3,
        });
        m.dangerRequests.push({
          kind: 'void', shape: DANGER_CIRCLE, x, y, radius: cfg.collapseCoreRadius,
          armTicks: cfg.collapseArmTicks + cfg.collapseStepTicks * 2, damage, knockback: 3,
        });
      }
    }
    return null;
  }

  if (
    nearest && m.abilityCd <= 0 && nearest.distance <= cfg.collapseRange &&
    hasLineOfSight(tiles, m.state.position.x, m.state.position.y, nearest.position.x, nearest.position.y)
  ) {
    m.abilityTargetId = nearest.id;
    m.state.targetPlayerId = nearest.id;
    beginCast(m, cfg.collapseCastTicks);
    return null;
  }
  return updateRangedCaster(m, nearest, tiles);
}

// --- Taht Muhafızı: the spear lane ------------------------------------------
// Karanmir's honour guard. At mid range it plants its feet and levels the spear:
// a long lane, locked when it starts. Everyone in the lane is run through, so a
// party does not queue up behind its tank. After the thrust it has to gather the
// spear back in — that is the opening.
export function updateThroneGuard(
  m: MonsterContext,
  nearest: NearestPlayer | null,
  players: ReadonlyArray<PlayerRef>,
  tiles: TileType[][],
): AttackResult {
  const stats = MONSTER_STATS.throne_guard;
  const cfg = MONSTER_BEHAVIOR.throne_guard;

  if (m.castTicks > 0) {
    if (tickCast(m)) {
      m.abilityCd = cfg.thrustCooldownTicks;
      const len = m.state.telegraphRadius;
      const dx = m.state.telegraphDirX;
      const dy = m.state.telegraphDirY;
      const damage = Math.floor(m.scaledAttack * cfg.thrustDamageMult);
      for (const p of players) {
        if (!p.alive) continue;
        const rx = p.position.x - m.state.position.x;
        const ry = p.position.y - m.state.position.y;
        const along = rx * dx + ry * dy;
        if (along < 0 || along > len + 0.3) continue;
        if (Math.abs(-rx * dy + ry * dx) > cfg.thrustHalfWidth + 0.25) continue;
        m.aoeHits.push({ playerId: p.id, damage });
      }
      clearTelegraph(m);
      m.attackCooldown = Math.max(m.attackCooldown, cfg.thrustRecoverTicks);
      m.abilityTicks = cfg.thrustRecoverTicks;
    }
    return null;
  }

  if (m.abilityTicks > 0) {
    // Gathering the spear: it neither walks nor swings.
    m.abilityTicks -= 1;
    hold(m);
    return null;
  }

  if (!nearest || nearest.distance > DETECTION_RANGE + 1) return idleWander(m, stats.speed * 0.3, tiles, 30);
  m.state.targetPlayerId = nearest.id;

  if (
    m.abilityCd <= 0 && nearest.distance >= cfg.thrustMinDist && nearest.distance <= cfg.thrustRange &&
    hasLineOfSight(tiles, m.state.position.x, m.state.position.y, nearest.position.x, nearest.position.y)
  ) {
    const dx = (nearest.position.x - m.state.position.x) / nearest.distance;
    const dy = (nearest.position.y - m.state.position.y) / nearest.distance;
    const len = rayLength(tiles, m.state.position.x, m.state.position.y, dx, dy, cfg.thrustRange);
    beginCast(m, cfg.thrustWindupTicks);
    setTelegraph(m, TELEGRAPH_LINE, len, dx, dy, cfg.thrustHalfWidth);
    m.updateFacing(dx, dy);
    return null;
  }

  m.aiState = 'chase';
  m.moveToward(nearest.position, stats.speed, tiles);
  return tryAttack(m, nearest, m.scaledAttack);
}
