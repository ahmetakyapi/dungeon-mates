// ==========================================================================
// Boss mechanics — phases, the soft enrage, ground patterns, and the four
// Bekçi mini-bosses.
//
// The five story bosses live in BossAI.ts and call into the helpers here for
// everything their phases add. Numbers come from shared/bosses.ts.
//
// Every pattern below is a set of DangerRequests: shapes that are shown on the
// floor for their whole arm time before they hurt anyone. Party size changes
// HOW MANY shapes there are, never how long you get to read them.
// ==========================================================================
import {
  Vec2,
  TileType,
  MonsterType,
  MONSTER_STATS,
  TICK_RATE,
  TELEGRAPH_CIRCLE,
  TELEGRAPH_CONE,
  BOSS_ABILITY_WINDUP_TICKS,
  DANGER_CIRCLE,
  DANGER_LINE,
  BOSS_TUNING,
  BOSS_ENRAGE_AFTER_TICKS,
  BOSS_ENRAGE_STEP_TICKS,
  BOSS_ENRAGE_ATTACK_PER_STACK,
  BOSS_ENRAGE_MAX_STACKS,
  MINIBOSS_ENRAGE_AFTER_TICKS,
  bossPhaseAt,
  isMiniBoss,
  partyExtra,
  isDesperationPhase,
  BOSS_PHASE_SHIFT_TICKS,
  BOSS_PHASE_ADDS,
  BOSS_ROAR_RADIUS,
  BOSS_ROAR_ARM_TICKS,
  BOSS_ROAR_DAMAGE_MULT,
  type DangerKind,
  type DamageType,
} from '../../shared/types';
import {
  type MonsterContext,
  type NearestPlayer,
  type AttackResult,
  type DangerRequest,
  tryAttack,
  startBossAoe,
  updateRangedCaster,
  hasLineOfSight,
} from './MonsterAI';
import { rayLength } from './ContentAI';

type PlayerRef = { id: string; position: Vec2; alive: boolean };

/**
 * Per-tick boss bookkeeping: advance the phase (never backwards — healing does
 * not undo a phase) and run the soft enrage clock. Returns the current phase.
 */
export function bossTick(m: MonsterContext, engaged: boolean): number {
  const type = m.state.type as MonsterType;
  bossPhaseUpdate(m);

  if (engaged) m.combatTicks += 1;
  const after = isMiniBoss(type) ? MINIBOSS_ENRAGE_AFTER_TICKS : BOSS_ENRAGE_AFTER_TICKS;
  if (m.combatTicks > after) {
    const stacks = Math.min(
      BOSS_ENRAGE_MAX_STACKS,
      1 + Math.floor((m.combatTicks - after) / BOSS_ENRAGE_STEP_TICKS),
    );
    if (stacks !== m.enrageStacks) {
      if (m.enrageBaseAttack <= 0) m.enrageBaseAttack = m.scaledAttack;
      m.enrageStacks = stacks;
      m.scaledAttack = Math.floor(m.enrageBaseAttack * (1 + BOSS_ENRAGE_ATTACK_PER_STACK * stacks));
      m.state.enrageStacks = stacks;
    }
  }
  return m.state.bossPhase;
}

/**
 * Advance the phase from health (never backwards). Runs every tick from
 * Monster.step for every boss — before an attack in flight can return early —
 * and again from bossTick (idempotent).
 */
export function bossPhaseUpdate(m: MonsterContext): void {
  const type = m.state.type as MonsterType;
  let phase = bossPhaseAt(type, m.state.hp / m.state.maxHp);
  // Derin Zindan bosses skip the opening phase: they start where the story fight got hard.
  if (m.abyssal && phase < 1) phase = 1;
  if (phase <= m.state.bossPhase) return;
  const first = m.state.bossPhase === 0 && phase === 1 && m.abyssal && m.combatTicks === 0;
  m.state.bossPhase = phase;
  if (!first) phaseShift(m, type, phase);
}

/**
 * The phase-change beat: the boss plants and roars (a short ring pushes the
 * party out of melee), calls its phase adds, leaves a power-up orb, and — on
 * the last phase — speeds every clock up (Çaresizlik).
 */
function phaseShift(m: MonsterContext, type: MonsterType, phase: number): void {
  m.phaseShiftTicks = BOSS_PHASE_SHIFT_TICKS;
  m.dangerRequests.push({
    kind: 'void', shape: DANGER_CIRCLE, x: m.state.position.x, y: m.state.position.y,
    radius: BOSS_ROAR_RADIUS, armTicks: BOSS_ROAR_ARM_TICKS,
    damage: Math.floor(m.scaledAttack * BOSS_ROAR_DAMAGE_MULT), damageType: 'fire',
  });
  const adds = BOSS_PHASE_ADDS[type];
  if (adds) {
    const count = adds.count + bossExtra(m);
    for (let i = 0; i < count; i++) {
      m.summonRequests.push({
        type: adds.type, count: 1, hpMult: isMiniBoss(type) ? 0.7 : 0.85,
        elite: Math.random() < m.tierEliteAddChance,
      });
    }
  }
  m.powerDrops += 1;
  // Every phase quickens the clocks a little: later phases overlap more patterns.
  if (!isDesperationPhase(type, phase)) m.abilityHaste = Math.min(1.95, m.abilityHaste * BOSS_TUNING.phaseHasteStep);
  if (isDesperationPhase(type, phase) && !m.desperate) {
    m.desperate = true;
    m.abilityHaste = Math.min(1.95, m.abilityHaste * BOSS_TUNING.desperationHaste);
    m.scaledAttack = Math.floor(m.scaledAttack * BOSS_TUNING.desperationAttackMult);
    if (m.enrageBaseAttack > 0) m.enrageBaseAttack = Math.floor(m.enrageBaseAttack * BOSS_TUNING.desperationAttackMult);
    m.floorSpeedMultiplier *= BOSS_TUNING.desperationSpeedMult;
  }
}

/**
 * How many extra shapes / adds a pattern gets: party size, the difficulty tier
 * (Kâbus +1) and Derin Zindan (+1). Never more read time lost — only more work.
 */
export function bossExtra(m: MonsterContext): number {
  return partyExtra(m.partySize) + m.tierBossExtra + (m.abyssal ? 1 : 0);
}

/**
 * Derin Zindan remix: void rifts open from the boss in a slow rotating fan —
 * on top of whatever the boss is doing. They are long and thin and the gaps
 * are wide; the point is to make every other pattern harder to dodge lazily.
 */
export function abyssRifts(m: MonsterContext, tiles: TileType[][]): void {
  const base = Math.random() * Math.PI * 2;
  const arms = BOSS_TUNING.abyssRiftArms + (m.desperate ? 1 : 0);
  lanesFrom(m, tiles, arms, base, {
    kind: 'void', length: 9, halfWidth: 0.45, armTicks: 26,
    damage: Math.floor(m.scaledAttack * 0.6), damageType: 'fire',
  });
}

type BlastOpts = {
  kind: DangerKind;
  radius: number;
  armTicks: number;
  damage: number;
  lingerTicks?: number;
  tickDamage?: number;
  slowMult?: number;
  slowTicks?: number;
  stunTicks?: number;
  poison?: boolean;
  damageType?: DamageType;
};

function blast(m: MonsterContext, x: number, y: number, o: BlastOpts, armExtra = 0): void {
  const req: DangerRequest = {
    kind: o.kind, shape: DANGER_CIRCLE, x, y, radius: o.radius,
    armTicks: o.armTicks + armExtra, damage: o.damage,
    lingerTicks: o.lingerTicks, tickDamage: o.tickDamage,
    tickInterval: BOSS_TUNING.lingerTickInterval,
    slowMult: o.slowMult, slowTicks: o.slowTicks, stunTicks: o.stunTicks,
    poison: o.poison, damageType: o.damageType,
  };
  m.dangerRequests.push(req);
}

/**
 * One circle under every player in reach, plus `extra` scattered near them.
 * `maxTargets` caps the on-player circles (the rest of the party is spared).
 */
export function blastOnPlayers(
  m: MonsterContext,
  players: ReadonlyArray<PlayerRef>,
  o: BlastOpts,
  extra = 0,
  scatter = 3,
  maxTargets = 4,
  reach = 12,
): number {
  let placed = 0;
  const alive: PlayerRef[] = [];
  for (const p of players) {
    if (!p.alive) continue;
    const dx = p.position.x - m.state.position.x;
    const dy = p.position.y - m.state.position.y;
    if (dx * dx + dy * dy > reach * reach) continue;
    alive.push(p);
  }
  for (const p of alive) {
    if (placed >= maxTargets) break;
    blast(m, p.position.x, p.position.y, o);
    placed++;
  }
  if (alive.length === 0) return 0;
  for (let i = 0; i < extra; i++) {
    const p = alive[Math.floor(Math.random() * alive.length)];
    const angle = Math.random() * Math.PI * 2;
    const dist = o.radius * 1.2 + Math.random() * scatter;
    // Stagger the extras slightly so they read as separate impacts.
    blast(m, p.position.x + Math.cos(angle) * dist, p.position.y + Math.sin(angle) * dist, o, 2 + i * 2);
    placed++;
  }
  return placed;
}

type LaneOpts = {
  kind: DangerKind;
  length: number;
  halfWidth: number;
  armTicks: number;
  damage: number;
  lingerTicks?: number;
  tickDamage?: number;
  stunTicks?: number;
  damageType?: DamageType;
};

export function lane(
  m: MonsterContext, tiles: TileType[][], x: number, y: number, angle: number, o: LaneOpts,
): void {
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  const length = rayLength(tiles, x, y, dx, dy, o.length);
  if (length < 1) return;
  m.dangerRequests.push({
    kind: o.kind, shape: DANGER_LINE, x, y, radius: o.halfWidth, dirX: dx, dirY: dy, length,
    armTicks: o.armTicks, damage: o.damage, lingerTicks: o.lingerTicks, tickDamage: o.tickDamage,
    tickInterval: BOSS_TUNING.lingerTickInterval, stunTicks: o.stunTicks, damageType: o.damageType,
  });
}

/** `arms` lanes fanning out evenly from the boss, starting at `baseAngle`. */
export function lanesFrom(
  m: MonsterContext, tiles: TileType[][], arms: number, baseAngle: number, o: LaneOpts,
): void {
  for (let i = 0; i < arms; i++) {
    lane(m, tiles, m.state.position.x, m.state.position.y, baseAngle + (i / arms) * Math.PI * 2, o);
  }
}

function idle(m: MonsterContext): null {
  m.aiState = 'idle';
  m.state.targetPlayerId = null;
  m.state.velocity.x = 0;
  m.state.velocity.y = 0;
  return null;
}

// --- Gorbak Reis (goblin king): bombs, then the whole gang ---------------
// Phase 0 teaches the two things floor 2 has to teach: a cone to sidestep and a
// circle to walk out of. At half health he whistles — bombers come running and
// he adds a spin, so the fight turns from "read him" into "read the room".
export function updateBossGoblinKing(
  m: MonsterContext,
  nearest: NearestPlayer | null,
  players: ReadonlyArray<PlayerRef>,
  tiles: TileType[][],
): AttackResult {
  const stats = MONSTER_STATS.boss_goblin_king;
  const cfg = BOSS_TUNING.goblin;
  const phase = bossTick(m, nearest !== null);
  const extra = partyExtra(m.partySize);
  if (!nearest) return idle(m);
  m.state.targetPlayerId = nearest.id;

  // Bomb toss: on his target, and on more of the party when there is more of it.
  if (m.abilityCd <= 0 && nearest.distance <= 9) {
    m.abilityCd = phase >= 1 ? Math.floor(cfg.bombCooldown * 0.8) : cfg.bombCooldown;
    blastOnPlayers(m, players, {
      kind: 'blast', radius: cfg.bombRadius, armTicks: cfg.bombArmTicks,
      damage: Math.floor(m.scaledAttack * cfg.bombDamageMult), damageType: 'fire',
    }, phase >= 1 ? extra : 0, 2.5, 1 + extra);
  }

  if (phase >= 1) {
    // Yağma Çağrısı: once on the phase change, then on a slow clock.
    if (m.abilityStep === 0 || m.abilityCd2 <= 0) {
      const first = m.abilityStep === 0;
      m.abilityStep = 1;
      m.abilityCd2 = cfg.callCooldown;
      if (first) m.summonRequests.push({ type: 'goblin', count: 1 });
      // Half the party extra: four bombers at once wiped weak teams (bot sim).
      m.summonRequests.push({ type: 'bomber', count: 1 + Math.floor(extra / 2) });
    }
    // Bıçak Fırtınası.
    if (m.spinCooldown <= 0 && nearest.distance <= cfg.spinRadius - 0.4) {
      m.spinCooldown = cfg.spinCooldown;
      startBossAoe(m, {
        kind: TELEGRAPH_CIRCLE, radius: cfg.spinRadius,
        damage: Math.floor(m.scaledAttack * cfg.spinDamageMult),
        windupTicks: BOSS_ABILITY_WINDUP_TICKS,
      });
      m.aiState = 'cast';
      return null;
    }
  }

  m.aiState = 'chase';
  m.moveToward(nearest.position, stats.speed * (phase >= 1 ? 1.15 : 1), tiles);
  return tryAttack(m, nearest, m.scaledAttack);
}

// --- Morga Ana (hag): a caster who keeps moving the safe spot ------------
// She never closes. Phase 0 puts hex puddles under you; phase 1 she blinks away
// when cornered and lays three circles in a row along your line; phase 2 calls
// her puppets and throws a ring around herself whose safe side alternates —
// hug her, then back off, then hug her again.
export function updateBossHag(
  m: MonsterContext,
  nearest: NearestPlayer | null,
  players: ReadonlyArray<PlayerRef>,
  tiles: TileType[][],
): AttackResult {
  const cfg = BOSS_TUNING.hag;
  const phase = bossTick(m, nearest !== null);
  const extra = partyExtra(m.partySize);

  // Mid-blink: gone for a beat, then somewhere else.
  if (m.blinkTicks > 0) {
    m.aiState = 'phase';
    m.phaseActive = true;
    m.state.velocity.x = 0;
    m.state.velocity.y = 0;
    m.blinkTicks -= 1;
    if (m.blinkTicks <= 0) {
      m.state.position.x = m.blinkDest.x;
      m.state.position.y = m.blinkDest.y;
      m.phaseActive = false;
      m.attackCooldown = Math.max(m.attackCooldown, 8);
    }
    return null;
  }
  m.phaseActive = false;
  if (!nearest) return idle(m);
  m.state.targetPlayerId = nearest.id;

  if (phase >= 1 && m.blinkCooldown <= 0 && nearest.distance < cfg.blinkTriggerDist) {
    m.blinkCooldown = cfg.blinkCooldown;
    for (let attempt = 0; attempt < 10; attempt++) {
      const angle = Math.random() * Math.PI * 2;
      const range = 5 + Math.random() * 1.5;
      const bx = nearest.position.x + Math.cos(angle) * range;
      const by = nearest.position.y + Math.sin(angle) * range;
      if (!m.canStandAt(bx, by, tiles)) continue;
      if (!hasLineOfSight(tiles, nearest.position.x, nearest.position.y, bx, by)) continue;
      m.blinkDest.x = bx;
      m.blinkDest.y = by;
      m.blinkTicks = cfg.blinkTicks;
      m.phaseActive = true;
      return null;
    }
  }

  // Kazan Lekesi: a lingering hex puddle.
  if (m.abilityCd <= 0 && nearest.distance <= 10) {
    m.abilityCd = cfg.poolCooldown;
    blastOnPlayers(m, players, {
      kind: 'hex', radius: cfg.poolRadius, armTicks: cfg.poolArmTicks, lingerTicks: cfg.poolLingerTicks,
      damage: Math.floor(m.scaledAttack * cfg.poolDamageMult),
      tickDamage: Math.max(1, Math.floor(m.scaledAttack * 0.15)),
      slowMult: cfg.poolSlowMult, slowTicks: 14,
    }, 0, 0, 1 + extra);
  }

  // Üçlü Lanet: three circles walking along the line to the target.
  if (phase >= 1 && m.abilityCd2 <= 0 && nearest.distance <= 10 && nearest.distance > 0.5) {
    m.abilityCd2 = cfg.tripleCooldown;
    let aimed = 0;
    for (const p of players) {
      if (!p.alive || aimed >= 1 + extra) continue;
      const dx = p.position.x - m.state.position.x;
      const dy = p.position.y - m.state.position.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < 0.5 || dist > 11) continue;
      aimed++;
      for (let i = 0; i < 3; i++) {
        const along = (i - 1) * cfg.tripleSpacing;
        blast(m, p.position.x + (dx / dist) * along, p.position.y + (dy / dist) * along, {
          kind: 'hex', radius: cfg.tripleRadius, armTicks: cfg.tripleArmTicks,
          damage: Math.floor(m.scaledAttack * cfg.tripleDamageMult),
        }, i * cfg.tripleStepTicks);
      }
    }
  }

  if (phase >= 2) {
    if (m.abilityStep === 0) {
      m.abilityStep = 1;
      m.summonRequests.push({ type: 'wraith', count: cfg.puppetCount + extra, hpMult: 0.7 });
    }
    // Lanet Halkası: near ring and far ring take turns.
    if (m.abilityCd3 <= 0) {
      m.abilityCd3 = cfg.ringCooldown;
      const far = m.abilityStep % 2 === 0;
      m.abilityStep += 1;
      const count = cfg.ringCount + extra * 2 + (far ? 3 : 0);
      const dist = far ? cfg.ringDistance * 1.9 : cfg.ringDistance;
      const offset = Math.random() * Math.PI * 2;
      for (let i = 0; i < count; i++) {
        const a = offset + (i / count) * Math.PI * 2;
        blast(m, m.state.position.x + Math.cos(a) * dist, m.state.position.y + Math.sin(a) * dist, {
          kind: 'hex', radius: cfg.ringRadius, armTicks: cfg.ringArmTicks,
          damage: Math.floor(m.scaledAttack * cfg.ringDamageMult),
        });
      }
    }
  }

  // Movement and hex bolts: the ordinary caster brain.
  return updateRangedCaster(m, nearest, tiles);
}

// --- Kirli Filiz (spriggan): roots, and the garden that feeds it ---------
// Phase 0 is lanes — roots shoot along the floor toward each player and pin
// whoever stays in one. In phase 1 it plants saplings that heal it for as long
// as they stand, so the party has to peel off the boss to prune. Phase 2 adds
// spore clouds under everyone and fans the roots out.
export function updateBossSpriggan(
  m: MonsterContext,
  nearest: NearestPlayer | null,
  players: ReadonlyArray<PlayerRef>,
  tiles: TileType[][],
): AttackResult {
  const stats = MONSTER_STATS.boss_spriggan;
  const cfg = BOSS_TUNING.spriggan;
  const phase = bossTick(m, nearest !== null);
  const extra = partyExtra(m.partySize);

  // The garden feeds it.
  if (m.raisedAlive > 0) {
    m.abilityTicks += 1;
    if (m.abilityTicks % 20 === 0 && m.state.hp < m.state.maxHp) {
      m.state.hp = Math.min(
        m.state.maxHp,
        m.state.hp + Math.ceil(m.state.maxHp * cfg.saplingHealFraction * m.raisedAlive),
      );
    }
  }
  if (!nearest) return idle(m);
  m.state.targetPlayerId = nearest.id;

  if (phase >= 1 && m.raisedAlive === 0 && (m.abilityStep === 0 || m.abilityCd3 <= 0)) {
    m.abilityStep = 1;
    m.abilityCd3 = cfg.saplingReplantTicks;
    m.summonRequests.push({ type: 'mushroom', count: cfg.saplingCount + extra, hpMult: cfg.saplingHpMult, bound: true });
  }

  // Kök Mızrağı.
  if (m.abilityCd <= 0 && nearest.distance <= cfg.rootLength + 1) {
    m.abilityCd = phase >= 2 ? Math.floor(cfg.rootCooldown * 0.8) : cfg.rootCooldown;
    const rootLane = {
      kind: 'root' as const, length: cfg.rootLength, halfWidth: cfg.rootHalfWidth, armTicks: cfg.rootArmTicks,
      damage: Math.floor(m.scaledAttack * cfg.rootDamageMult), stunTicks: cfg.rootStunTicks,
    };
    for (const p of players) {
      if (!p.alive) continue;
      const angle = Math.atan2(p.position.y - m.state.position.y, p.position.x - m.state.position.x);
      const fan = phase >= 2 && p.id === nearest.id ? cfg.rootFan : 1;
      for (let i = 0; i < fan; i++) {
        lane(m, tiles, m.state.position.x, m.state.position.y, angle + (i - (fan - 1) / 2) * cfg.rootFanSpread, rootLane);
      }
    }
  }

  // Spor Bulutu.
  if (phase >= 2 && m.abilityCd2 <= 0) {
    m.abilityCd2 = cfg.sporeCooldown;
    blastOnPlayers(m, players, {
      kind: 'venom', radius: cfg.sporeRadius, armTicks: cfg.sporeArmTicks, lingerTicks: cfg.sporeLingerTicks,
      damage: 0, tickDamage: Math.max(1, Math.floor(m.scaledAttack * cfg.sporeTickDamageMult)),
      slowMult: 0.7, slowTicks: 14, poison: true, damageType: 'poison',
    }, extra, 2.5);
  }

  m.aiState = 'chase';
  m.moveToward(nearest.position, stats.speed, tiles);
  return tryAttack(m, nearest, m.scaledAttack);
}

// --- Azhar (cinder dragon): breath, gust, rain ---------------------------
// The breath is a wide cone that leaves its centre line burning. At 70% it
// adds a wing gust that shoves the party away and drops a cinder on each of
// them as they land. At 35% the sky comes down on a clock and the breath leaves
// three burning lanes instead of one — there is always somewhere to stand, and
// it is never where you were.
export function updateBossCinderDragon(
  m: MonsterContext,
  nearest: NearestPlayer | null,
  players: ReadonlyArray<PlayerRef>,
  tiles: TileType[][],
): AttackResult {
  const stats = MONSTER_STATS.boss_cinder_dragon;
  const cfg = BOSS_TUNING.dragon;
  const phase = bossTick(m, nearest !== null);
  const extra = partyExtra(m.partySize);

  // The breath just resolved: its path keeps burning.
  if (m.abilityStep === 1) {
    m.abilityStep = 0;
    const base = Math.atan2(m.abilityVec.y, m.abilityVec.x);
    const lanes = phase >= 2 ? 3 : 1;
    for (let i = 0; i < lanes; i++) {
      lane(m, tiles, m.state.position.x, m.state.position.y, base + (i - (lanes - 1) / 2) * cfg.breathArc * 0.8, {
        kind: 'fire', length: cfg.breathRadius, halfWidth: cfg.breathLaneHalfWidth, armTicks: 4,
        damage: 0, lingerTicks: cfg.breathLaneLingerTicks,
        tickDamage: Math.max(1, Math.floor(m.scaledAttack * 0.22)), damageType: 'fire',
      });
    }
  }
  if (!nearest) return idle(m);
  m.state.targetPlayerId = nearest.id;

  // Kor Yağmuru.
  if (phase >= 2 && m.abilityCd3 <= 0) {
    m.abilityCd3 = cfg.rainInterval;
    blastOnPlayers(m, players, {
      kind: 'fire', radius: cfg.meteorRadius, armTicks: cfg.meteorArmTicks,
      damage: Math.floor(m.scaledAttack * cfg.meteorDamageMult), damageType: 'fire',
    }, cfg.rainCount + extra, cfg.rainScatter, 0);
  }

  // Kanat Çırpışı: the shove, then a cinder where each player ends up running.
  if (phase >= 1 && m.abilityCd2 <= 0 && nearest.distance <= cfg.gustRadius + 1) {
    m.abilityCd2 = cfg.gustCooldown;
    startBossAoe(m, {
      kind: TELEGRAPH_CIRCLE, radius: cfg.gustRadius,
      damage: Math.floor(m.scaledAttack * cfg.gustDamageMult),
      windupTicks: BOSS_ABILITY_WINDUP_TICKS,
    });
    blastOnPlayers(m, players, {
      kind: 'fire', radius: cfg.meteorRadius, armTicks: cfg.meteorArmTicks + BOSS_ABILITY_WINDUP_TICKS,
      damage: Math.floor(m.scaledAttack * cfg.meteorDamageMult), damageType: 'fire',
    }, extra, 3);
    m.aiState = 'cast';
    return null;
  }

  // Alev Nefesi.
  if (m.abilityCd <= 0 && nearest.distance <= cfg.breathRadius - 0.5) {
    m.abilityCd = phase >= 2 ? Math.floor(cfg.breathCooldown * 0.8) : cfg.breathCooldown;
    // Standing inside him is not a safe spot: he breathes the way he faces.
    const close = nearest.distance <= 0.2;
    const dx = close ? (m.state.facing === 'left' ? -1 : 1) : (nearest.position.x - m.state.position.x) / nearest.distance;
    const dy = close ? 0 : (nearest.position.y - m.state.position.y) / nearest.distance;
    m.abilityVec.x = dx;
    m.abilityVec.y = dy;
    m.abilityStep = 1;
    startBossAoe(m, {
      kind: TELEGRAPH_CONE, radius: cfg.breathRadius, arc: cfg.breathArc, dirX: dx, dirY: dy,
      damage: Math.floor(m.scaledAttack * cfg.breathDamageMult),
      windupTicks: cfg.breathWindupTicks,
    });
    m.updateFacing(dx, dy);
    m.aiState = 'cast';
    return null;
  }

  m.aiState = 'chase';
  m.moveToward(nearest.position, stats.speed * (phase >= 2 ? 1.15 : 1), tiles);
  return tryAttack(m, nearest, m.scaledAttack);
}

/** Speed of a boss charge in tiles per tick. */
export function chargeStep(type: MonsterType, mult: number): number {
  return MONSTER_STATS[type].speed * mult / TICK_RATE;
}
