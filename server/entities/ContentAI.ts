// ==========================================================================
// Content pack 2 — monsters whose threat is a question, not a stat line.
//
// Each one asks the party for something different:
//   plague_zombie  do not kill it on top of yourself
//   ghoul          the back line has to move too
//   cursed_skull   kill the totem first
//   minotaur       sidestep the lane, make it hit a wall
//   deep_ranger    break the aim: cover, a dodge, or a hit
//   naga           fight on clean ground
//   cultist        cut the ward before the thing it protects
//   evoker         keep moving
//   void_leech     walk out of the tether or hit it
//   chaos_spawn    area damage for what comes out of it
//
// Tunables live in shared/monsters.ts (MONSTER_BEHAVIOR). Ground dangers are
// requested here and owned by server/ContentDirector.ts.
// ==========================================================================
import {
  Vec2,
  TileType,
  MonsterType,
  MONSTER_STATS,
  ATTACK_PROFILES,
  MONSTER_BEHAVIOR,
  TELEGRAPH_NONE,
  TELEGRAPH_LINE,
  TICK_RATE,
  DANGER_CIRCLE,
} from '../../shared/types';
import {
  type MonsterContext,
  type NearestPlayer,
  type AttackResult,
  DETECTION_RANGE,
  WANDER_CHANGE_INTERVAL,
  tryAttack,
  updateRangedCaster,
  hasLineOfSight,
} from './MonsterAI';

type PlayerRef = { id: string; position: Vec2; alive: boolean };

// --- Shared helpers -------------------------------------------------------

function isBlocking(tile: TileType | undefined): boolean {
  return tile === undefined || tile === 'wall' || tile === 'void' || tile === 'door_locked' || tile === 'door_sealed';
}

/** How far a ray travels from (x, y) before it meets a wall, capped at `max`. */
export function rayLength(tiles: TileType[][], x: number, y: number, dx: number, dy: number, max: number): number {
  const step = 0.25;
  for (let d = step; d <= max; d += step) {
    if (isBlocking(tiles[Math.floor(y + dy * d)]?.[Math.floor(x + dx * d)])) return Math.max(step, d - step);
  }
  return max;
}

/**
 * Begin a cast: the monster plants itself and a counter runs down. `poise` > 0
 * makes it breakable — enough damage while it runs staggers the caster and the
 * cast never completes (Monster.takeDamage).
 */
export function beginCast(m: MonsterContext, ticks: number, poise = 0): void {
  if (m.castMult !== 1) ticks = Math.max(1, Math.round(ticks * m.castMult));
  m.castTicks = ticks;
  m.castTotal = ticks;
  m.castPoise = poise;
  m.castDamageTaken = 0;
  m.aiState = 'cast';
  m.state.casting = true;
  m.state.velocity.x = 0;
  m.state.velocity.y = 0;
  m.state.attackProgress = 0;
}

/** Advance a cast one tick. True on the tick it completes. */
export function tickCast(m: MonsterContext): boolean {
  m.castTicks -= 1;
  m.state.velocity.x = 0;
  m.state.velocity.y = 0;
  m.state.attackProgress = 1 - Math.max(0, m.castTicks) / Math.max(1, m.castTotal);
  if (m.castTicks > 0) return false;
  m.castTicks = 0;
  m.castPoise = 0;
  m.state.casting = false;
  m.state.attackProgress = 0;
  return true;
}

export function setTelegraph(m: MonsterContext, kind: typeof TELEGRAPH_LINE | 1 | 2, radius: number, dirX: number, dirY: number, arc: number): void {
  m.state.telegraphKind = kind;
  m.state.telegraphRadius = radius;
  m.state.telegraphDirX = dirX;
  m.state.telegraphDirY = dirY;
  m.state.telegraphArc = arc;
}

export function clearTelegraph(m: MonsterContext): void {
  m.state.telegraphKind = TELEGRAPH_NONE;
  m.state.attackProgress = 0;
}

function wander(m: MonsterContext, speed: number, tiles: TileType[][]): void {
  m.aiState = 'idle';
  m.state.targetPlayerId = null;
  m.wanderTimer -= 1;
  if (m.wanderTimer <= 0) {
    const angle = Math.random() * Math.PI * 2;
    m.wanderDir = { x: Math.cos(angle), y: Math.sin(angle) };
    m.wanderTimer = WANDER_CHANGE_INTERVAL + Math.floor(Math.random() * 30);
  }
  const step = speed / TICK_RATE;
  m.tryMove(m.wanderDir.x * step, m.wanderDir.y * step, tiles);
}

function retreatFrom(m: MonsterContext, from: Vec2, speed: number, tiles: TileType[][]): void {
  const dx = m.state.position.x - from.x;
  const dy = m.state.position.y - from.y;
  const dist = Math.sqrt(dx * dx + dy * dy);
  if (dist < 0.01) return;
  const step = speed * m.slowMultiplier * m.floorSpeedMultiplier / TICK_RATE;
  m.tryMove((dx / dist) * step, (dy / dist) * step, tiles);
  m.updateFacing(-dx, -dy);
}

// --- Bruiser: plague zombie, chaos spawn, mimic ---------------------------
// A committed walker with a heavy swing. What makes each of them a different
// fight happens when they die (or, for the mimic, when they are born) and is
// resolved by ContentDirector.
export function updateBruiser(
  m: MonsterContext,
  nearest: NearestPlayer | null,
  tiles: TileType[][],
): AttackResult {
  const stats = MONSTER_STATS[m.state.type as MonsterType];
  if (nearest && nearest.distance <= DETECTION_RANGE + 1) {
    m.aiState = 'chase';
    m.state.targetPlayerId = nearest.id;
    m.moveToward(nearest.position, stats.speed, tiles);
    return tryAttack(m, nearest, m.scaledAttack);
  }
  wander(m, stats.speed * 0.3, tiles);
  return null;
}

// --- Ghoul (Gulyabani): digs in and comes up under the back line ---------
// On the surface it is a quick melee pest. Every few seconds it sinks into the
// ground — untargetable — and a ring fills under whoever is standing FARTHEST
// from it. Step out of the ring and it surfaces dazed, wide open. It is the
// one enemy a ranged character cannot solve by standing still.
export function updateGhoul(
  m: MonsterContext,
  nearest: NearestPlayer | null,
  players: ReadonlyArray<PlayerRef>,
  tiles: TileType[][],
): AttackResult {
  const stats = MONSTER_STATS.ghoul;
  const cfg = MONSTER_BEHAVIOR.ghoul;

  if (m.hidden) {
    m.aiState = 'phase';
    m.state.velocity.x = 0;
    m.state.velocity.y = 0;
    m.abilityTicks -= 1;
    if (m.abilityTicks > 0) return null;
    if (m.abilityStep === 1) {
      // Dug in. Mark where it will come up: under the target as it stands NOW.
      const target = players.find((p) => p.id === m.abilityTargetId && p.alive);
      if (target && m.canStandAt(target.position.x, target.position.y, tiles)) {
        m.state.position.x = target.position.x;
        m.state.position.y = target.position.y;
      }
      m.dangerRequests.push({
        kind: 'burrow', shape: DANGER_CIRCLE,
        x: m.state.position.x, y: m.state.position.y,
        radius: cfg.emergeRadius, armTicks: cfg.emergeArmTicks,
        damage: Math.floor(m.scaledAttack * cfg.emergeDamageMult), knockback: 6,
      });
      m.abilityStep = 2;
      m.abilityTicks = cfg.emergeArmTicks;
      return null;
    }
    // Surfaced: visible again, and reeling for a moment.
    m.hidden = false;
    m.phaseActive = false;
    m.abilityStep = 0;
    m.state.staggerTicks = cfg.emergeStaggerTicks;
    return null;
  }

  if (!nearest || nearest.distance > DETECTION_RANGE + 2) {
    wander(m, stats.speed * 0.35, tiles);
    return null;
  }

  if (m.abilityCd <= 0) {
    // The farthest player it can reach — the archer at the back, not the tank.
    let pick: PlayerRef | null = null;
    let pickDistSq = 2.5 * 2.5;
    for (const p of players) {
      if (!p.alive) continue;
      const dx = p.position.x - m.state.position.x;
      const dy = p.position.y - m.state.position.y;
      const d = dx * dx + dy * dy;
      if (d > cfg.maxBurrowDist * cfg.maxBurrowDist) continue;
      if (d > pickDistSq) { pick = p; pickDistSq = d; }
    }
    if (pick) {
      m.abilityCd = cfg.burrowCooldownTicks;
      m.abilityTargetId = pick.id;
      m.hidden = true;
      m.phaseActive = true;
      m.abilityStep = 1;
      m.abilityTicks = cfg.digTicks;
      m.state.targetPlayerId = pick.id;
      return null;
    }
    // Everyone is already in its face — try again shortly.
    m.abilityCd = 30;
  }

  m.aiState = 'chase';
  m.state.targetPlayerId = nearest.id;
  m.moveToward(nearest.position, stats.speed, tiles);
  return tryAttack(m, nearest, m.scaledAttack);
}

// --- Cursed skull (Lanetli Kafatası): a totem that floats ----------------
// It barely fights. Everything inside its ring hits harder and moves faster
// (ContentDirector applies the aura), so the room's real health bar is this
// fragile thing drifting behind the front line.
export function updateCursedSkull(
  m: MonsterContext,
  nearest: NearestPlayer | null,
  tiles: TileType[][],
): AttackResult {
  const stats = MONSTER_STATS.cursed_skull;
  if (!nearest || nearest.distance > DETECTION_RANGE + 2) {
    wander(m, stats.speed * 0.3, tiles);
    return null;
  }
  m.state.targetPlayerId = nearest.id;
  if (nearest.distance < 3.2) {
    m.aiState = 'retreat';
    retreatFrom(m, nearest.position, stats.speed * 1.2, tiles);
    return null;
  }
  // Drift toward the pack it is feeding.
  const ally = m.supportTarget;
  if (ally && ally.state.alive) {
    const dx = ally.state.position.x - m.state.position.x;
    const dy = ally.state.position.y - m.state.position.y;
    if (dx * dx + dy * dy > 2.4 * 2.4) {
      m.aiState = 'chase';
      m.moveToward(ally.state.position, stats.speed, tiles);
    }
  }
  if (nearest.distance <= ATTACK_PROFILES.cursed_skull.range) return tryAttack(m, nearest, m.scaledAttack);
  return null;
}

// --- Minotaur (Minotor): the lane ----------------------------------------
// It lowers its head, a strip lights up along the floor, and then it is at the
// other end of it. The strip is locked when the windup starts, so one step
// sideways is the whole answer — and if a wall was behind you, it knocks
// itself senseless on it.
export function updateMinotaur(
  m: MonsterContext,
  nearest: NearestPlayer | null,
  players: ReadonlyArray<PlayerRef>,
  tiles: TileType[][],
): AttackResult {
  const stats = MONSTER_STATS.minotaur;
  const cfg = MONSTER_BEHAVIOR.minotaur;

  // Mid-charge.
  if (m.abilityTicks > 0) {
    m.abilityTicks -= 1;
    m.aiState = 'charge';
    const step = cfg.chargeSpeed / TICK_RATE;
    const px = m.state.position.x;
    const py = m.state.position.y;
    m.tryMove(m.abilityVec.x * step, m.abilityVec.y * step, tiles);
    const mx = m.state.position.x - px;
    const my = m.state.position.y - py;
    const moved = Math.sqrt(mx * mx + my * my);
    for (const p of players) {
      if (!p.alive || m.chargeHitPlayerIds.includes(p.id)) continue;
      const dx = p.position.x - m.state.position.x;
      const dy = p.position.y - m.state.position.y;
      if (dx * dx + dy * dy <= (cfg.chargeHalfWidth + 0.35) * (cfg.chargeHalfWidth + 0.35)) {
        m.chargeHitPlayerIds.push(p.id);
        m.aoeHits.push({ playerId: p.id, damage: Math.floor(m.scaledAttack * cfg.chargeDamageMult) });
      }
    }
    if (moved < step * 0.5) {
      // Ran into something solid.
      m.abilityTicks = 0;
      m.state.staggerTicks = cfg.wallStunTicks;
    }
    if (m.abilityTicks <= 0) {
      clearTelegraph(m);
      m.attackCooldown = Math.max(m.attackCooldown, 14);
    }
    return null;
  }

  // Winding up.
  if (m.castTicks > 0) {
    if (tickCast(m)) {
      m.abilityTicks = Math.max(1, Math.ceil(m.state.telegraphRadius / (cfg.chargeSpeed / TICK_RATE)));
      m.chargeHitPlayerIds.length = 0;
      m.state.attackProgress = 1;
    }
    return null;
  }

  if (!nearest || nearest.distance > DETECTION_RANGE + 3) {
    m.aiState = 'idle';
    m.state.targetPlayerId = null;
    m.state.velocity.x = 0;
    m.state.velocity.y = 0;
    return null;
  }
  m.state.targetPlayerId = nearest.id;

  if (
    m.abilityCd <= 0 && nearest.distance >= cfg.chargeMinDist && nearest.distance <= cfg.chargeLength - 0.5 &&
    hasLineOfSight(tiles, m.state.position.x, m.state.position.y, nearest.position.x, nearest.position.y)
  ) {
    const dx = (nearest.position.x - m.state.position.x) / nearest.distance;
    const dy = (nearest.position.y - m.state.position.y) / nearest.distance;
    m.abilityCd = cfg.chargeCooldownTicks;
    m.abilityVec.x = dx;
    m.abilityVec.y = dy;
    // The strip stops where the run would: at the first wall.
    const len = rayLength(tiles, m.state.position.x, m.state.position.y, dx, dy, cfg.chargeLength);
    beginCast(m, cfg.chargeWindupTicks);
    setTelegraph(m, TELEGRAPH_LINE, len, dx, dy, cfg.chargeHalfWidth);
    m.updateFacing(dx, dy);
    return null;
  }

  m.aiState = 'chase';
  m.moveToward(nearest.position, stats.speed, tiles);
  return tryAttack(m, nearest, m.scaledAttack);
}

// --- Deep ranger (Derin Nişancı): one shot, a long time coming -----------
// A thin line reaches across the room and follows you for a second and a half.
// It stops following just before the shot, which is the moment to move. The
// arrow is fast and it hurts; the aim breaks on any solid hit, on a pillar, or
// on getting close enough that it would rather run.
export function updateDeepRanger(
  m: MonsterContext,
  nearest: NearestPlayer | null,
  tiles: TileType[][],
): AttackResult {
  const stats = MONSTER_STATS.deep_ranger;
  const cfg = MONSTER_BEHAVIOR.deep_ranger;

  if (m.castTicks > 0) {
    if (nearest && m.castTicks > cfg.lockTicks) {
      // Still tracking. Losing sight of the target loses the shot.
      if (!hasLineOfSight(tiles, m.state.position.x, m.state.position.y, nearest.position.x, nearest.position.y)) {
        m.castTicks = 0;
        m.castPoise = 0;
        m.state.casting = false;
        clearTelegraph(m);
        m.abilityCd = 24;
        return null;
      }
      const dist = nearest.distance > 0.01 ? nearest.distance : 0.01;
      const dx = (nearest.position.x - m.state.position.x) / dist;
      const dy = (nearest.position.y - m.state.position.y) / dist;
      m.state.telegraphDirX = dx;
      m.state.telegraphDirY = dy;
      m.updateFacing(dx, dy);
    }
    if (tickCast(m)) {
      m.pendingProjectile = { dirX: m.state.telegraphDirX, dirY: m.state.telegraphDirY, damage: m.scaledAttack };
      m.abilityCd = cfg.cooldownTicks;
      clearTelegraph(m);
    }
    return null;
  }

  if (!nearest || nearest.distance > DETECTION_RANGE + 4) {
    m.aiState = 'idle';
    m.state.targetPlayerId = null;
    m.state.velocity.x = 0;
    m.state.velocity.y = 0;
    return null;
  }
  m.state.targetPlayerId = nearest.id;

  if (nearest.distance < cfg.preferredMin) {
    m.aiState = 'retreat';
    const px = m.state.position.x;
    const py = m.state.position.y;
    retreatFrom(m, nearest.position, stats.speed * 1.1, tiles);
    const moved = Math.abs(m.state.position.x - px) + Math.abs(m.state.position.y - py);
    // Cornered: nothing left to do but shoot.
    if (moved > 0.01 || m.abilityCd > 0) return null;
  }

  if (
    m.abilityCd <= 0 && nearest.distance <= cfg.aimRange &&
    hasLineOfSight(tiles, m.state.position.x, m.state.position.y, nearest.position.x, nearest.position.y)
  ) {
    const dist = nearest.distance > 0.01 ? nearest.distance : 0.01;
    const dx = (nearest.position.x - m.state.position.x) / dist;
    const dy = (nearest.position.y - m.state.position.y) / dist;
    beginCast(m, cfg.aimTicks, cfg.aimPoise);
    setTelegraph(m, TELEGRAPH_LINE, cfg.aimRange, dx, dy, cfg.aimHalfWidth);
    m.updateFacing(dx, dy);
    return null;
  }

  if (nearest.distance > cfg.aimRange - 1.5) {
    m.aiState = 'chase';
    m.moveToward(nearest.position, stats.speed * 0.9, tiles);
  } else {
    m.aiState = 'attack';
    m.state.velocity.x = 0;
    m.state.velocity.y = 0;
  }
  return null;
}

// --- Naga (Zehir Nagası): takes the floor away ---------------------------
// It spits where you are standing. The puddle swells for a moment — that is
// the dodge — then stays: slow and poison for anyone who fights inside it.
// Left alone, a naga turns a room into a few safe islands.
export function updateNaga(
  m: MonsterContext,
  nearest: NearestPlayer | null,
  tiles: TileType[][],
): AttackResult {
  const stats = MONSTER_STATS.naga;
  const cfg = MONSTER_BEHAVIOR.naga;

  if (m.castTicks > 0) {
    if (tickCast(m)) {
      m.abilityCd = cfg.spitCooldownTicks;
      m.dangerRequests.push({
        kind: 'venom', shape: DANGER_CIRCLE,
        x: m.abilityVec.x, y: m.abilityVec.y,
        radius: cfg.poolRadius, armTicks: cfg.poolArmTicks, lingerTicks: cfg.poolLingerTicks,
        damage: Math.floor(m.scaledAttack * cfg.poolImpactMult),
        tickDamage: Math.max(1, Math.floor(m.scaledAttack * cfg.poolTickDamageMult)),
        tickInterval: cfg.poolTickInterval,
        slowMult: cfg.poolSlowMult, slowTicks: 14, poison: true, damageType: 'poison',
      });
    }
    return null;
  }

  if (!nearest || nearest.distance > DETECTION_RANGE + 2) {
    wander(m, stats.speed * 0.3, tiles);
    return null;
  }
  m.state.targetPlayerId = nearest.id;

  if (
    m.abilityCd <= 0 && nearest.distance <= cfg.spitRange && nearest.distance > 1.6 &&
    hasLineOfSight(tiles, m.state.position.x, m.state.position.y, nearest.position.x, nearest.position.y)
  ) {
    m.abilityVec.x = nearest.position.x;
    m.abilityVec.y = nearest.position.y;
    m.updateFacing(nearest.position.x - m.state.position.x, nearest.position.y - m.state.position.y);
    beginCast(m, cfg.spitCastTicks);
    return null;
  }

  // Hold a few tiles off; bite whatever walks up to it.
  if (nearest.distance > 3.6) {
    m.aiState = 'chase';
    m.moveToward(nearest.position, stats.speed, tiles);
    return null;
  }
  m.aiState = 'attack';
  m.state.velocity.x = 0;
  m.state.velocity.y = 0;
  m.updateFacing(nearest.position.x - m.state.position.x, nearest.position.y - m.state.position.y);
  return tryAttack(m, nearest, m.scaledAttack);
}

// --- Cultist (Karanlık Çırak): the ward ----------------------------------
// It picks the biggest thing in the room and ties a ward to it: while the
// thread holds, three quarters of the damage to that monster is wasted. The
// thread is visible, the cultist is frail, and a solid hit on it snaps the
// ward for a few seconds. With nobody left to protect it throws weak bolts.
export function updateCultist(
  m: MonsterContext,
  nearest: NearestPlayer | null,
  tiles: TileType[][],
): AttackResult {
  const stats = MONSTER_STATS.cultist;
  const cfg = MONSTER_BEHAVIOR.cultist;
  const ally = m.supportTarget;

  if (ally && ally.state.alive && m.abilityCd <= 0) {
    const dx = ally.state.position.x - m.state.position.x;
    const dy = ally.state.position.y - m.state.position.y;
    const distSq = dx * dx + dy * dy;
    if (distSq <= cfg.wardRange * cfg.wardRange) {
      if (!m.channeling) {
        m.channeling = true;
        m.castPoise = cfg.wardPoise;
        m.castDamageTaken = 0;
      }
      ally.wardTicks = 3;
      m.state.tetherId = ally.state.id;
      m.state.casting = true;
      m.aiState = 'cast';
      if (nearest) m.state.targetPlayerId = nearest.id;
      // Stay behind the thing it is warding, out of reach.
      if (nearest && nearest.distance < 3.6) {
        retreatFrom(m, nearest.position, stats.speed * 1.1, tiles);
      } else if (distSq > 4.5 * 4.5) {
        m.moveToward(ally.state.position, stats.speed, tiles);
      } else {
        m.state.velocity.x = 0;
        m.state.velocity.y = 0;
      }
      return null;
    }
    // Too far to ward: close the distance first.
    stopChannel(m);
    m.aiState = 'chase';
    m.moveToward(ally.state.position, stats.speed, tiles);
    return null;
  }

  stopChannel(m);
  return updateRangedCaster(m, nearest, tiles);
}

/** Drop a ward / tether channel without a cooldown. */
export function stopChannel(m: MonsterContext): void {
  if (!m.channeling && m.state.tetherId === undefined) return;
  m.channeling = false;
  m.castPoise = 0;
  m.castDamageTaken = 0;
  m.state.tetherId = undefined;
  m.state.casting = false;
  m.tetherPlayerId = null;
}

// --- Evoker (Ejder Çağırıcı): the floor under your feet ------------
// Between firebolts it raises its staff and a ring appears under every player
// in range. A second later each ring is a column of fire, and the ground stays
// lit for a couple more. Standing still to trade shots is what it punishes.
export function updateEvoker(
  m: MonsterContext,
  nearest: NearestPlayer | null,
  players: ReadonlyArray<PlayerRef>,
  tiles: TileType[][],
): AttackResult {
  const cfg = MONSTER_BEHAVIOR.evoker;

  if (m.castTicks > 0) {
    if (tickCast(m)) {
      m.abilityCd = cfg.pillarCooldownTicks;
      let placed = 0;
      for (const p of players) {
        if (!p.alive || placed >= 4) continue;
        const dx = p.position.x - m.state.position.x;
        const dy = p.position.y - m.state.position.y;
        if (dx * dx + dy * dy > (cfg.pillarRange + 1) * (cfg.pillarRange + 1)) continue;
        placed++;
        m.dangerRequests.push({
          kind: 'fire', shape: DANGER_CIRCLE,
          x: p.position.x, y: p.position.y,
          radius: cfg.pillarRadius, armTicks: cfg.pillarArmTicks, lingerTicks: cfg.pillarLingerTicks,
          damage: Math.floor(m.scaledAttack * cfg.pillarDamageMult),
          tickDamage: Math.max(1, Math.floor(m.scaledAttack * cfg.pillarTickDamageMult)),
          tickInterval: 10, damageType: 'fire',
        });
      }
    }
    return null;
  }

  if (nearest && m.abilityCd <= 0 && nearest.distance <= cfg.pillarRange) {
    m.state.targetPlayerId = nearest.id;
    beginCast(m, cfg.pillarCastTicks);
    return null;
  }
  return updateRangedCaster(m, nearest, tiles);
}

// --- Void leech (Hiçlik Sülüğü): the tether ------------------------------
// It hangs a few tiles off and throws a thread at you. While the thread holds
// your mana runs into it and its wounds close; with no mana left it takes
// health instead. The thread snaps if you get far enough, put a wall between
// you, or simply hit the leech hard enough.
export function updateVoidLeech(
  m: MonsterContext,
  nearest: NearestPlayer | null,
  players: ReadonlyArray<PlayerRef>,
  tiles: TileType[][],
): AttackResult {
  const stats = MONSTER_STATS.void_leech;
  const cfg = MONSTER_BEHAVIOR.void_leech;

  // Thread attached.
  if (m.tetherPlayerId) {
    const target = players.find((p) => p.id === m.tetherPlayerId && p.alive);
    const dx = target ? target.position.x - m.state.position.x : 0;
    const dy = target ? target.position.y - m.state.position.y : 0;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (
      !target || dist > cfg.tetherBreakRange ||
      !hasLineOfSight(tiles, m.state.position.x, m.state.position.y, target.position.x, target.position.y)
    ) {
      stopChannel(m);
      m.abilityCd = cfg.tetherCooldownTicks;
      return null;
    }
    m.aiState = 'cast';
    m.state.casting = true;
    m.state.tetherId = target.id;
    m.state.targetPlayerId = target.id;
    m.abilityTicks += 1;
    if (m.abilityTicks % cfg.drainInterval === 0) {
      m.manaDrains.push({
        playerId: target.id, mana: cfg.drainMana,
        dryDamage: Math.max(1, Math.floor(m.scaledAttack * cfg.dryDamageMult)),
      });
      m.state.hp = Math.min(m.state.maxHp, m.state.hp + Math.ceil(m.state.maxHp * cfg.healFraction));
    }
    // Hover at thread length: back off if crowded, follow if it stretches.
    if (dist < 2.6) retreatFrom(m, target.position, stats.speed * 0.8, tiles);
    else if (dist > cfg.tetherRange - 0.5) m.moveToward(target.position, stats.speed * 0.6, tiles);
    else { m.state.velocity.x = 0; m.state.velocity.y = 0; }
    m.updateFacing(dx, dy);
    return null;
  }

  // Throwing the thread.
  if (m.castTicks > 0) {
    const target = players.find((p) => p.id === m.abilityTargetId && p.alive);
    const dx = target ? target.position.x - m.state.position.x : 0;
    const dy = target ? target.position.y - m.state.position.y : 0;
    if (!target || dx * dx + dy * dy > cfg.tetherBreakRange * cfg.tetherBreakRange) {
      // Walked out of it before it landed.
      m.castTicks = 0;
      stopChannel(m);
      m.abilityCd = 30;
      return null;
    }
    m.state.tetherId = target.id;
    if (tickCast(m)) {
      m.tetherPlayerId = target.id;
      m.channeling = true;
      m.castPoise = cfg.tetherPoise;
      m.castDamageTaken = 0;
      m.abilityTicks = 0;
      m.state.casting = true;
    }
    return null;
  }

  if (!nearest || nearest.distance > DETECTION_RANGE + 2) {
    wander(m, stats.speed * 0.35, tiles);
    return null;
  }
  m.state.targetPlayerId = nearest.id;

  if (m.abilityCd <= 0) {
    if (
      nearest.distance <= cfg.tetherRange &&
      hasLineOfSight(tiles, m.state.position.x, m.state.position.y, nearest.position.x, nearest.position.y)
    ) {
      m.abilityTargetId = nearest.id;
      beginCast(m, cfg.tetherCastTicks, cfg.tetherPoise);
      m.state.tetherId = nearest.id;
      return null;
    }
    m.aiState = 'chase';
    m.moveToward(nearest.position, stats.speed, tiles);
    return null;
  }

  // Thread on cooldown: it has to fight like anything else.
  m.aiState = 'chase';
  m.moveToward(nearest.position, stats.speed * 0.85, tiles);
  return tryAttack(m, nearest, m.scaledAttack);
}
