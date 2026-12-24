import {
  Vec2,
  TileType,
  MonsterType,
  AttackProfile,
  AttackPhase,
  TelegraphKind,
  MONSTER_STATS,
  ATTACK_PROFILES,
  ATTACK_TOKENS,
  isBossMonster,
  TELEGRAPH_NONE,
  TELEGRAPH_CONE,
  TELEGRAPH_CIRCLE,
  MONSTER_BEHAVIOR,
  IDLE_TUNING,
  TICK_RATE,
  DUNGEON_WIDTH,
  DUNGEON_HEIGHT,
  TELEGRAPH_MIN_TICKS,
  type DangerKind,
  type DangerShape,
  type DamageType,
} from '../../shared/types';

// --- Normal monster constants ---
export const RAT_ERRATIC_CHANCE = 0.3;
export const SPIDER_WEB_COOLDOWN = 70; // ticks
export const SPIDER_WEB_SLOW_MULT = 0.5;
export const SPIDER_WEB_SLOW_DURATION = 40; // ticks
export const WRAITH_PHASE_DURATION = 20; // ticks invulnerable
export const WRAITH_PHASE_INTERVAL = 80; // ticks between phases
export const MUSHROOM_AGGRO_RANGE = 3; // tiles
export const MUSHROOM_POISON_RANGE = 1.5; // tiles
export const MUSHROOM_POISON_DAMAGE = 4;
export const MUSHROOM_POISON_INTERVAL = 15; // ticks

// --- Common constants ---
export const DETECTION_RANGE = 7;
export const ATTACK_RANGE = 1.2;
export const WANDER_CHANGE_INTERVAL = 60; // ticks

/**
 * [idle-life] An unaware monster's life: each segment it stands a while (facing
 * where it last looked), then turns and strolls, leaning home once it has
 * wandered off its post. Same two dice per segment as the old straight drift,
 * so the seeded checks keep their stream; the rest share comes from the angle.
 */
export function idleWander(
  m: MonsterContext, speed: number, tiles: TileType[][], spread: number, base = WANDER_CHANGE_INTERVAL,
): null {
  m.wanderTimer -= 1;
  if (m.wanderTimer <= 0) {
    const angle = Math.random() * Math.PI * 2;
    const timer = base + Math.floor(Math.random() * spread);
    idleSegment(m, angle, timer, IDLE_TUNING.restMin + IDLE_TUNING.restSpan * ((angle * 7.31) % 1));
  }
  return idleStep(m, speed, tiles);
}

/**
 * [idle-life] Sentries (skeleton, goblin, casters, heavies) used to stand frozen
 * until a hero came close. They now mostly hold their post and now and then
 * pace a few steps. No dice: the stroll comes from the id, so adding it did not
 * shift any seeded check's random stream.
 */
export function idlePatrol(m: MonsterContext, speed: number, tiles: TileType[][]): null {
  m.wanderTimer -= 1;
  if (m.wanderTimer <= 0) {
    const id = m.state.id;
    let h = Math.imul(++m.idleSeg, 0x9e3779b1) >>> 0;
    for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 0x01000193) >>> 0;
    const angle = ((h & 0xffff) / 0x10000) * Math.PI * 2;
    const timer = WANDER_CHANGE_INTERVAL + ((h >>> 16) % 50);
    idleSegment(m, angle, timer, IDLE_TUNING.patrolRestMin + IDLE_TUNING.patrolRestSpan * (((h >>> 8) & 0xff) / 0xff));
  }
  return idleStep(m, speed, tiles);
}

function idleSegment(m: MonsterContext, angle: number, timer: number, rest: number): void {
  let dx = Math.cos(angle);
  let dy = Math.sin(angle);
  const hx = m.spawnPosition.x - m.state.position.x;
  const hy = m.spawnPosition.y - m.state.position.y;
  const hd = Math.sqrt(hx * hx + hy * hy);
  if (hd > IDLE_TUNING.homeRadius) {
    const w = Math.min(1, (hd - IDLE_TUNING.homeRadius) / IDLE_TUNING.homeRadius) * 0.8;
    dx = dx * (1 - w) + (hx / hd) * w;
    dy = dy * (1 - w) + (hy / hd) * w;
    const n = Math.sqrt(dx * dx + dy * dy) || 1;
    dx /= n;
    dy /= n;
  }
  m.wanderDir.x = dx;
  m.wanderDir.y = dy;
  m.wanderTimer = timer;
  m.idleWalk = Math.max(8, Math.round(timer * (1 - rest)));
}

function idleStep(m: MonsterContext, speed: number, tiles: TileType[][]): null {
  m.aiState = 'idle';
  m.state.targetPlayerId = null;
  if (m.wanderTimer > m.idleWalk) {
    m.state.velocity.x = 0;
    m.state.velocity.y = 0;
    return null;
  }
  const step = speed / TICK_RATE;
  m.tryMove(m.wanderDir.x * step, m.wanderDir.y * step, tiles);
  m.updateFacing(m.wanderDir.x, m.wanderDir.y);
  return null;
}
export const GOBLIN_RETREAT_HP_RATIO = 0.3;

// --- Types for monster context passed to AI functions ---

// 'cast' is a boss committing to a telegraphed ability: it holds position until
// the wind-up resolves, so the danger area cannot slide out from under a player
// who already read it and moved.
export type AIState = 'idle' | 'chase' | 'attack' | 'retreat' | 'charge' | 'phase' | 'cast';

export type NearestPlayer = { id: string; position: Vec2; distance: number };

export type AttackResult = { targetId: string; damage: number } | null;

/** A telegraphed area attack awaiting resolution. */
export type PendingAoe = {
  kind: TelegraphKind;
  radius: number;
  damage: number;
  dirX: number;
  dirY: number;
  arc: number;
  stunTicks: number;
  ticksLeft: number;
  windupTotal: number;
};

/**
 * A ground danger a monster wants placed this tick. The monster only asks;
 * GameRoom's ContentDirector owns the zone from then on (server/DangerZones.ts),
 * so it keeps arming and resolving even if the monster that asked dies.
 */
export type DangerRequest = {
  kind: DangerKind;
  shape: DangerShape;
  x: number;
  y: number;
  /** Circle radius, or half-width of a line. */
  radius: number;
  dirX?: number;
  dirY?: number;
  length?: number;
  /** Ticks the shape is shown before it hits. Never 0 for anything that deals damage. */
  armTicks: number;
  /** Ticks it stays on the ground after hitting. */
  lingerTicks?: number;
  /** Damage on the hit tick (raw, before difficulty). */
  damage?: number;
  /** Damage per `tickInterval` while lingering. */
  tickDamage?: number;
  tickInterval?: number;
  slowMult?: number;
  slowTicks?: number;
  stunTicks?: number;
  poison?: boolean;
  damageType?: DamageType;
  knockback?: number;
  /** Halka (DANGER_RING) iç yarıçapı. */
  inner?: number;
  /** Damga: bu oyuncuyu izle; son `lockTicks` tick'te dur. */
  followId?: string;
  lockTicks?: number;
};

export type SummonRequest = {
  type: MonsterType;
  count: number;
  /** Scale the summoned monster's health. */
  hpMult?: number;
  /** Counts against the summoner's `raisedAlive` and is tethered to it. */
  bound?: boolean;
  /** Spawn at this point instead of around the summoner. */
  x?: number;
  y?: number;
  /** Promote the summoned monster to an elite (phase-change adds on Zor/Kâbus). */
  elite?: boolean;
};

export type ManaDrain = { playerId: string; mana: number; dryDamage: number };

/** Kara Rahibe: heal every monster within `radius` of (x, y) by `fraction` of its max HP. */
export type AllyHeal = { x: number; y: number; radius: number; fraction: number };

/** Zincirli Dev: drag this player to (x, y) and hurt them on arrival. */
export type HookPull = { playerId: string; x: number; y: number; damage: number };

/** The ally a support monster is working on (set by ContentDirector). */
export type SupportTarget = {
  state: { id: string; position: Vec2; alive: boolean };
  wardTicks: number;
};

/**
 * Shared monster context interface. Monster.ts exposes these fields to AI functions
 * so they can read/write monster state without being class methods.
 */
export interface MonsterContext {
  state: {
    id: string;
    position: Vec2;
    velocity: Vec2;
    hp: number;
    maxHp: number;
    alive: boolean;
    targetPlayerId: string | null;
    facing: string;
    isElite: boolean;
    bossPhase: number;
    shieldActive: boolean;
    phased: boolean;
    casting: boolean;
    enraged: boolean;
    type: string;
    attackPhase: AttackPhase;
    attackProgress: number;
    telegraphKind: TelegraphKind;
    telegraphRadius: number;
    telegraphDirX: number;
    telegraphDirY: number;
    telegraphArc: number;
    staggerTicks: number;
    hidden?: boolean;
    tetherId?: string;
    enrageStacks?: number;
  };
  aiState: AIState;
  wanderDir: Vec2;
  wanderTimer: number;
  /** [idle-life] Ticks of the current wander segment spent walking (the rest stands). */
  idleWalk: number;
  idleSeg: number;
  readonly spawnPosition: Vec2;
  attackCooldown: number;
  scaledAttack: number;
  slowMultiplier: number;
  floorSpeedMultiplier: number;
  /** Floor the monster was scaled for (0 = unscaled). */
  spawnFloor: number;
  radius: number;
  shouldSummon: boolean;

  // Wraith
  phaseTimer: number;
  phaseActive: boolean;

  // Spider
  webCooldown: number;
  webTarget: { playerId: string; slowMult: number; slowTicks: number } | null;

  // Mushroom
  poisonTickCounter: number;
  poisonAuraTargets: { playerId: string; damage: number }[];

  // Boss shared fields (needed by some normal monster AI delegations)
  chargeTimer: number;
  chargeDir: Vec2;
  summonCooldown: number;
  aoeHits: { playerId: string; damage: number }[];
  stunTargets: { playerId: string; ticks: number }[];

  // Side boss state
  slamCooldown: number;
  /** Karanmir's fire nova. Phase-gated; see updateBossDemon. */
  novaCooldown: number;
  spinCooldown: number;
  petrifyGazeCooldown: number;
  shieldActive: boolean;
  shieldTicks: number;
  shieldCooldownTicks: number;
  flameChargeCooldown: number;
  flameChargeTimer: number;
  flameChargeDir: Vec2;
  /** Players already hit by the current charge (reset when a new charge starts) */
  chargeHitPlayerIds: string[];

  // Attack state machine bookkeeping
  attackPhaseTicks: number;
  attackPhaseDuration: number;
  pendingAttackTargetId: string | null;
  pendingAttackDamage: number;
  windupDamageTaken: number;
  pendingAoe: PendingAoe | null;

  // Content pack — see the field docs on Monster
  faceAngle: number;
  raiseCastTicks: number;
  raiseCooldown: number;
  raisedAlive: number;
  orbitDir: number;
  blinkCooldown: number;
  blinkTicks: number;
  blinkDest: Vec2;
  canStandAt(x: number, y: number, tiles: TileType[][]): boolean;

  // Content pack 2 — see the field docs on Monster
  partySize: number;
  combatTicks: number;
  enrageStacks: number;
  enrageBaseAttack: number;
  dangerRequests: DangerRequest[];
  summonRequests: SummonRequest[];
  manaDrains: ManaDrain[];
  pendingProjectile: { dirX: number; dirY: number; damage: number } | null;
  castTicks: number;
  castTotal: number;
  castPoise: number;
  castDamageTaken: number;
  channeling: boolean;
  abilityCd: number;
  abilityCd2: number;
  /** [boss-party] Takımda geri saftakine hücumun beklemesi (tick). */
  partyChargeCd: number;
  /** [boss-focus] Backline target and how long the boss keeps after it. */
  partyFocusId: string | null;
  partyFocusTicks: number;
  abilityCd3: number;
  abilityStep: number;
  abilityTicks: number;
  abilityVec: Vec2;
  abilityTargetId: string | null;
  hidden: boolean;
  supportTarget: SupportTarget | null;
  tetherPlayerId: string | null;

  // Content pack 3 + difficulty tiers — see the field docs on Monster
  allyHeals: AllyHeal[];
  hookPulls: HookPull[];
  /** Difficulty: telegraph (windup) length and basic-attack cooldown multipliers. */
  windupMult: number;
  /** Cast wind-ups (beginCast) — 1 except a solo boss (SOLO_BOSS_TUNING). */
  castMult: number;
  /** Boss of a solo room (Monster.scaleForSolo): SOLO_BOSS_TUNING rules apply. */
  soloBoss: boolean;
  cooldownMult: number;
  /** Extra boss mechanic count on top of party size (difficulty, Derin Zindan). */
  tierBossExtra: number;
  /** Derin Zindan boss: remixed patterns (see BossMechanics). */
  abyssal: boolean;
  /** Boss phase change: ticks of the roar beat left (AI holds, damage taken is cut). */
  phaseShiftTicks: number;
  /** Power-up orbs this boss wants dropped at its feet (phase changes). */
  powerDrops: number;
  /** Difficulty: chance that phase-change adds arrive as elites. */
  tierEliteAddChance: number;
  /** Difficulty ability haste, kept so desperation can multiply on top of it. */
  abilityHaste: number;
  /** Entered the last phase (Çaresizlik) — the per-boss speed-up has been applied. */
  desperate: boolean;
  /** Signature-move clocks for the third boss pass (meaning per boss). */
  sigCd: number;
  sigCd2: number;
  sigCd3: number;
  sigStep: number;
  nav: { takeAttackToken(targetId: string): boolean } | null;

  // Movement helpers — bound methods from Monster class
  moveToward(target: Vec2, speed: number, tiles: TileType[][]): void;
  tryMove(vx: number, vy: number, tiles: TileType[][]): void;
  updateFacing(dx: number, dy: number): void;
}

// --- Common helpers ---

/**
 * Begin an attack if in range and off cooldown.
 *
 * This only *starts* the windup — it never deals damage. Damage is resolved later
 * by `advanceAttack` when the active frame arrives, against the player's position
 * at that moment. That delay is the whole point: it is the window the player dodges
 * into. The previous version returned damage the same tick range and cooldown were
 * satisfied, so there was no counterplay at all.
 */
/** [attack-token] Rank-and-file melee waits its turn; bosses and elites never do. */
export function usesAttackToken(m: { state: { type: string; isElite?: boolean } }): boolean {
  return ATTACK_PROFILES[m.state.type as MonsterType].range <= ATTACK_TOKENS.meleeRange && !m.state.isElite && !isBossMonster(m.state.type as MonsterType);
}

export function tryAttack(
  m: MonsterContext,
  target: { id: string; distance: number; position: Vec2 },
  damage: number,
): AttackResult {
  if (m.state.attackPhase !== 'idle') return null;
  const profile = ATTACK_PROFILES[m.state.type as MonsterType];
  if (target.distance > profile.range || m.attackCooldown > 0) return null;
  // [attack-token] The room's nav counts the windups in flight per hero (none without a nav: bare unit tests).
  if (m.nav && usesAttackToken(m) && !m.nav.takeAttackToken(target.id)) {
    m.attackCooldown = ATTACK_TOKENS.retryTicks;
    return null;
  }

  m.state.attackPhase = 'windup';
  const windup = scaleTelegraph(profile.windupTicks, m.windupMult);
  m.attackPhaseTicks = windup;
  m.attackPhaseDuration = windup;
  m.pendingAttackTargetId = target.id;
  m.pendingAttackDamage = damage;
  m.windupDamageTaken = 0;

  // Aim the telegraph at where the target is right now.
  const dx = target.position.x - m.state.position.x;
  const dy = target.position.y - m.state.position.y;
  const mag = Math.sqrt(dx * dx + dy * dy) || 1;
  m.state.telegraphKind = profile.telegraph;
  m.state.telegraphRadius = profile.range;
  m.state.telegraphDirX = dx / mag;
  m.state.telegraphDirY = dy / mag;
  m.state.telegraphArc = profile.arc;
  m.updateFacing(dx, dy);
  return null;
}

/**
 * Advance an in-flight attack one tick. Returns a hit only on the tick the active
 * frame opens, and only if the target is still inside the telegraphed shape.
 */
export function advanceAttack(
  m: MonsterContext,
  players: ReadonlyArray<{ id: string; position: Vec2; alive: boolean }>,
): AttackResult {
  const profile = ATTACK_PROFILES[m.state.type as MonsterType];
  m.attackPhaseTicks -= 1;
  m.state.attackProgress = m.attackPhaseDuration > 0
    ? 1 - Math.max(0, m.attackPhaseTicks) / m.attackPhaseDuration
    : 1;

  if (m.attackPhaseTicks > 0) return null;

  switch (m.state.attackPhase) {
    case 'windup': {
      m.state.attackPhase = 'active';
      m.attackPhaseTicks = profile.activeTicks;
      m.attackPhaseDuration = profile.activeTicks;
      return resolveAttackHit(m, players, profile);
    }
    case 'active': {
      m.state.attackPhase = 'recovery';
      m.attackPhaseTicks = profile.recoveryTicks;
      m.attackPhaseDuration = profile.recoveryTicks;
      m.state.telegraphKind = TELEGRAPH_NONE;
      return null;
    }
    default: {
      endAttack(m, profile.cooldownTicks);
      return null;
    }
  }
}

/** Check the telegraphed shape against live player positions and return a hit. */
function resolveAttackHit(
  m: MonsterContext,
  players: ReadonlyArray<{ id: string; position: Vec2; alive: boolean }>,
  profile: AttackProfile,
): AttackResult {
  const target = players.find((p) => p.id === m.pendingAttackTargetId && p.alive);
  if (!target) return null;

  const dx = target.position.x - m.state.position.x;
  const dy = target.position.y - m.state.position.y;
  const dist = Math.sqrt(dx * dx + dy * dy);
  // Small forgiveness margin so a hit that visually connects still lands.
  if (dist > profile.range + 0.35) return null;

  // Cone attacks additionally require the target to still be in the arc.
  if (profile.telegraph === TELEGRAPH_CONE && dist > 0.01) {
    const dot = (dx / dist) * m.state.telegraphDirX + (dy / dist) * m.state.telegraphDirY;
    if (dot < Math.cos(profile.arc)) return null;
  }

  return { targetId: target.id, damage: m.pendingAttackDamage };
}

/**
 * Begin a telegraphed area attack. The shape is broadcast immediately but damage
 * is not applied until `resolvePendingAoe` fires `windupTicks` later, so players
 * have a real window to walk or dodge out of it.
 */
export function startBossAoe(
  m: MonsterContext,
  opts: {
    kind: TelegraphKind;
    radius: number;
    damage: number;
    windupTicks: number;
    dirX?: number;
    dirY?: number;
    arc?: number;
    stunTicks?: number;
  },
): void {
  const windup = scaleTelegraph(opts.windupTicks, m.windupMult);
  m.pendingAoe = {
    kind: opts.kind,
    radius: opts.radius,
    damage: opts.damage,
    dirX: opts.dirX ?? m.state.telegraphDirX,
    dirY: opts.dirY ?? m.state.telegraphDirY,
    arc: opts.arc ?? 0,
    stunTicks: opts.stunTicks ?? 0,
    ticksLeft: windup,
    windupTotal: windup,
  };
  m.state.telegraphKind = opts.kind;
  m.state.telegraphRadius = opts.radius;
  m.state.telegraphDirX = opts.dirX ?? m.state.telegraphDirX;
  m.state.telegraphDirY = opts.dirY ?? m.state.telegraphDirY;
  m.state.telegraphArc = opts.arc ?? 0;
  m.state.attackProgress = 0;
  m.state.casting = true;
}

/**
 * Tick a pending area attack. On the resolution tick it evaluates the shape
 * against *current* player positions — that is what makes dodging work.
 */
export function resolvePendingAoe(
  m: MonsterContext,
  players: ReadonlyArray<{ id: string; position: Vec2; alive: boolean }>,
): void {
  const aoe = m.pendingAoe;
  if (!aoe) return;

  aoe.ticksLeft -= 1;
  m.state.attackProgress = 1 - Math.max(0, aoe.ticksLeft) / Math.max(1, aoe.windupTotal);
  if (aoe.ticksLeft > 0) return;

  for (const player of players) {
    if (!player.alive) continue;
    const dx = player.position.x - m.state.position.x;
    const dy = player.position.y - m.state.position.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist > aoe.radius) continue;

    if (aoe.kind === TELEGRAPH_CONE && dist > 0.01) {
      const dot = (dx / dist) * aoe.dirX + (dy / dist) * aoe.dirY;
      if (dot < Math.cos(aoe.arc)) continue;
    }

    if (aoe.damage > 0) m.aoeHits.push({ playerId: player.id, damage: aoe.damage });
    if (aoe.stunTicks > 0) m.stunTargets.push({ playerId: player.id, ticks: aoe.stunTicks });
  }

  m.pendingAoe = null;
  m.state.telegraphKind = TELEGRAPH_NONE;
  m.state.casting = false;
  m.state.attackProgress = 0;
}

/** Reset the attack state machine and start the cooldown. */
export function endAttack(m: MonsterContext, cooldownTicks: number): void {
  m.state.attackPhase = 'idle';
  m.state.attackProgress = 0;
  m.state.telegraphKind = TELEGRAPH_NONE;
  m.attackPhaseTicks = 0;
  m.attackPhaseDuration = 0;
  m.pendingAttackTargetId = null;
  m.pendingAttackDamage = 0;
  m.windupDamageTaken = 0;
  m.attackCooldown = Math.round(cooldownTicks * m.cooldownMult);
}

/**
 * Difficulty-scaled telegraph length. Shorter on Zor / Kâbus, longer on Kolay,
 * and never below TELEGRAPH_MIN_TICKS unless the base itself was shorter.
 */
export function scaleTelegraph(ticks: number, mult: number): number {
  const scaled = Math.round(ticks * mult);
  if (mult >= 1) return Math.max(1, scaled);
  return Math.max(scaled, Math.min(ticks, TELEGRAPH_MIN_TICKS));
}

// --- Slime: slow, random wander ---
export function updateSlime(
  m: MonsterContext,
  nearest: NearestPlayer | null,
  tiles: TileType[][],
): AttackResult {
  const stats = MONSTER_STATS.slime;

  if (nearest && nearest.distance <= DETECTION_RANGE) {
    m.aiState = 'chase';
    m.state.targetPlayerId = nearest.id;
    m.moveToward(nearest.position, stats.speed * 0.7, tiles);
    return tryAttack(m, nearest, m.scaledAttack);
  }

  return idleWander(m, stats.speed * 0.3, tiles, 40);
}

// --- Skeleton: direct chase ---
export function updateSkeleton(
  m: MonsterContext,
  nearest: NearestPlayer | null,
  tiles: TileType[][],
): AttackResult {
  const stats = MONSTER_STATS.skeleton;

  if (nearest && nearest.distance <= DETECTION_RANGE) {
    m.aiState = 'chase';
    m.state.targetPlayerId = nearest.id;
    m.moveToward(nearest.position, stats.speed, tiles);
    return tryAttack(m, nearest, m.scaledAttack);
  }

  return idlePatrol(m, stats.speed * IDLE_TUNING.patrolSpeed, tiles);
}

// --- Bat: fast, erratic ---
export function updateBat(
  m: MonsterContext,
  nearest: NearestPlayer | null,
  tiles: TileType[][],
): AttackResult {
  const stats = MONSTER_STATS.bat;

  if (nearest && nearest.distance <= DETECTION_RANGE) {
    m.aiState = 'chase';
    m.state.targetPlayerId = nearest.id;

    // Erratic: add noise to movement direction
    const dx = nearest.position.x - m.state.position.x;
    const dy = nearest.position.y - m.state.position.y;
    const dist = nearest.distance;

    const noiseAngle = (Math.random() - 0.5) * Math.PI * 0.8;
    const baseDx = dx / dist;
    const baseDy = dy / dist;
    const noisedX = baseDx * Math.cos(noiseAngle) - baseDy * Math.sin(noiseAngle);
    const noisedY = baseDx * Math.sin(noiseAngle) + baseDy * Math.cos(noiseAngle);

    const speed = stats.speed / TICK_RATE;
    m.tryMove(noisedX * speed, noisedY * speed, tiles);
    m.updateFacing(dx, dy);

    return tryAttack(m, nearest, m.scaledAttack);
  }

  // Fast random wander
  m.aiState = 'idle';
  m.state.targetPlayerId = null;
  m.wanderTimer -= 1;

  if (m.wanderTimer <= 0) {
    const angle = Math.random() * Math.PI * 2;
    m.wanderDir = { x: Math.cos(angle), y: Math.sin(angle) };
    m.wanderTimer = 20 + Math.floor(Math.random() * 20);
  }

  const speed = stats.speed * 0.4 / TICK_RATE;
  m.tryMove(m.wanderDir.x * speed, m.wanderDir.y * speed, tiles);

  return null;
}

// --- Goblin: chase + retreat when low hp ---
export function updateGoblin(
  m: MonsterContext,
  nearest: NearestPlayer | null,
  tiles: TileType[][],
): AttackResult {
  const stats = MONSTER_STATS.goblin;
  const hpRatio = m.state.hp / m.state.maxHp;

  if (nearest && nearest.distance <= DETECTION_RANGE) {
    m.state.targetPlayerId = nearest.id;

    if (hpRatio <= GOBLIN_RETREAT_HP_RATIO && nearest.distance < 3) {
      // Retreat: move away from player
      m.aiState = 'retreat';
      const dx = m.state.position.x - nearest.position.x;
      const dy = m.state.position.y - nearest.position.y;
      const dist = Math.sqrt(dx * dx + dy * dy);

      if (dist > 0.01) {
        const speed = stats.speed * 1.2 / TICK_RATE;
        m.tryMove((dx / dist) * speed, (dy / dist) * speed, tiles);
        m.updateFacing(-dx, -dy);
      }

      return null;
    }

    m.aiState = 'chase';
    m.moveToward(nearest.position, stats.speed, tiles);
    return tryAttack(m, nearest, m.scaledAttack);
  }

  return idlePatrol(m, stats.speed * IDLE_TUNING.patrolSpeed, tiles);
}

// --- Rat: very fast, erratic chase, small ---
export function updateRat(
  m: MonsterContext,
  nearest: NearestPlayer | null,
  tiles: TileType[][],
): AttackResult {
  const stats = MONSTER_STATS.rat;

  if (nearest && nearest.distance <= DETECTION_RANGE) {
    m.aiState = 'chase';
    m.state.targetPlayerId = nearest.id;

    // Sometimes move erratically instead of directly chasing
    if (Math.random() < RAT_ERRATIC_CHANCE) {
      const dx = nearest.position.x - m.state.position.x;
      const dy = nearest.position.y - m.state.position.y;
      const dist = nearest.distance;
      const noiseAngle = (Math.random() - 0.5) * Math.PI * 1.2;
      const baseDx = dx / dist;
      const baseDy = dy / dist;
      const noisedX = baseDx * Math.cos(noiseAngle) - baseDy * Math.sin(noiseAngle);
      const noisedY = baseDx * Math.sin(noiseAngle) + baseDy * Math.cos(noiseAngle);

      const speed = stats.speed / TICK_RATE;
      m.tryMove(noisedX * speed, noisedY * speed, tiles);
      m.updateFacing(dx, dy);
    } else {
      m.moveToward(nearest.position, stats.speed, tiles);
    }

    return tryAttack(m, nearest, m.scaledAttack);
  }

  // Fast random wander
  return idleWander(m, stats.speed * 0.5, tiles, 20, 15);
}

// --- Spider: slow chase, web shot to slow players ---
export function updateSpider(
  m: MonsterContext,
  nearest: NearestPlayer | null,
  players: ReadonlyArray<{ id: string; position: Vec2; alive: boolean }>,
  tiles: TileType[][],
): AttackResult {
  const stats = MONSTER_STATS.spider;

  // Web cooldown tick
  if (m.webCooldown > 0) {
    m.webCooldown -= 1;
  }

  if (nearest && nearest.distance <= DETECTION_RANGE) {
    m.aiState = 'chase';
    m.state.targetPlayerId = nearest.id;

    // Web shot: mark nearest player with slow debuff
    if (m.webCooldown <= 0 && nearest.distance <= DETECTION_RANGE) {
      m.webCooldown = SPIDER_WEB_COOLDOWN;
      m.webTarget = {
        playerId: nearest.id,
        slowMult: SPIDER_WEB_SLOW_MULT,
        slowTicks: SPIDER_WEB_SLOW_DURATION,
      };
    }

    // Chase slightly smarter than slime (faster ratio)
    m.moveToward(nearest.position, stats.speed * 0.85, tiles);
    return tryAttack(m, nearest, m.scaledAttack);
  }

  // Idle wander like slime
  return idleWander(m, stats.speed * 0.3, tiles, 40);
}

// --- Wraith: phases through walls, periodic invulnerability ---
export function updateWraith(
  m: MonsterContext,
  nearest: NearestPlayer | null,
  tiles: TileType[][],
): AttackResult {
  const stats = MONSTER_STATS.wraith;

  // Phase mechanic
  m.phaseTimer -= 1;
  if (m.phaseActive) {
    if (m.phaseTimer <= 0) {
      m.phaseActive = false;
      m.phaseTimer = WRAITH_PHASE_INTERVAL;
    }
    // While phased, float toward player but cannot attack or be damaged
    if (nearest && nearest.distance <= DETECTION_RANGE) {
      m.state.targetPlayerId = nearest.id;
      moveTowardIgnoreWalls(m, nearest.position, stats.speed * 0.6);
    }
    m.aiState = 'phase';
    return null;
  }

  if (m.phaseTimer <= 0) {
    m.phaseActive = true;
    m.phaseTimer = WRAITH_PHASE_DURATION;
    return null;
  }

  // Normal behavior: float toward player, ignore walls
  if (nearest && nearest.distance <= DETECTION_RANGE) {
    m.aiState = 'chase';
    m.state.targetPlayerId = nearest.id;
    moveTowardIgnoreWalls(m, nearest.position, stats.speed);
    return tryAttack(m, nearest, m.scaledAttack);
  }

  // Idle wander (ignore walls)
  m.aiState = 'idle';
  m.state.targetPlayerId = null;
  m.wanderTimer -= 1;

  if (m.wanderTimer <= 0) {
    const angle = Math.random() * Math.PI * 2;
    m.wanderDir = { x: Math.cos(angle), y: Math.sin(angle) };
    m.wanderTimer = WANDER_CHANGE_INTERVAL + Math.floor(Math.random() * 30);
  }

  const speed = stats.speed * 0.3 / TICK_RATE;
  m.state.position.x += m.wanderDir.x * speed;
  m.state.position.y += m.wanderDir.y * speed;

  // Clamp to dungeon bounds
  m.state.position.x = Math.max(0, Math.min(DUNGEON_WIDTH - 1, m.state.position.x));
  m.state.position.y = Math.max(0, Math.min(DUNGEON_HEIGHT - 1, m.state.position.y));

  return null;
}

// --- Mushroom: tanky, slow, poison aura ---
export function updateMushroom(
  m: MonsterContext,
  nearest: NearestPlayer | null,
  players: ReadonlyArray<{ id: string; position: Vec2; alive: boolean }>,
  tiles: TileType[][],
): AttackResult {
  const stats = MONSTER_STATS.mushroom;

  // Poison aura tick
  m.poisonTickCounter += 1;
  if (m.poisonTickCounter >= MUSHROOM_POISON_INTERVAL) {
    m.poisonTickCounter = 0;

    // Damage all players within poison range
    for (const player of players) {
      if (!player.alive) continue;
      const dx = player.position.x - m.state.position.x;
      const dy = player.position.y - m.state.position.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist <= MUSHROOM_POISON_RANGE) {
        m.poisonAuraTargets.push({
          playerId: player.id,
          damage: MUSHROOM_POISON_DAMAGE,
        });
      }
    }
  }

  // Only chase if player is within aggro range
  if (nearest && nearest.distance <= MUSHROOM_AGGRO_RANGE) {
    m.aiState = 'chase';
    m.state.targetPlayerId = nearest.id;
    m.moveToward(nearest.position, stats.speed, tiles);
    return tryAttack(m, nearest, m.scaledAttack);
  }

  // Very slow idle
  m.aiState = 'idle';
  m.state.targetPlayerId = null;
  m.state.velocity = { x: 0, y: 0 };
  return null;
}

/** Move toward target ignoring wall collision (for wraith). */
export function moveTowardIgnoreWalls(m: MonsterContext, target: Vec2, speed: number): void {
  const dx = target.x - m.state.position.x;
  const dy = target.y - m.state.position.y;
  const dist = Math.sqrt(dx * dx + dy * dy);

  if (dist < 0.01) return;

  const effectiveSpeed = speed * m.slowMultiplier;
  const vx = (dx / dist) * effectiveSpeed / TICK_RATE;
  const vy = (dy / dist) * effectiveSpeed / TICK_RATE;

  m.state.position.x += vx;
  m.state.position.y += vy;

  // Clamp to dungeon bounds
  m.state.position.x = Math.max(0, Math.min(DUNGEON_WIDTH - 1, m.state.position.x));
  m.state.position.y = Math.max(0, Math.min(DUNGEON_HEIGHT - 1, m.state.position.y));

  m.state.velocity = { x: vx, y: vy };
  m.updateFacing(dx, dy);
}

// --- Ranged caster (gargoyle, phantom): keeps its distance and shoots ---
// These used to be copies of the skeleton/wraith melee AI, so a whole floor of
// "ranged" enemies played identically to floor-1 chasers. Kiting gives the player
// a reason to move and repositions the fight around cover.
export const CASTER_PREFERRED_MIN = 3.5; // tiles — closer than this, back off
export const CASTER_STRAFE_CHANCE = 0.02;

export function updateRangedCaster(
  m: MonsterContext,
  nearest: NearestPlayer | null,
  tiles: TileType[][],
): AttackResult {
  const stats = MONSTER_STATS[m.state.type as MonsterType];
  const profile = ATTACK_PROFILES[m.state.type as MonsterType];

  if (!nearest || nearest.distance > DETECTION_RANGE + 2) {
    return idlePatrol(m, stats.speed * IDLE_TUNING.patrolSpeed, tiles);
  }

  m.state.targetPlayerId = nearest.id;

  // Too close — retreat to regain firing distance.
  if (nearest.distance < CASTER_PREFERRED_MIN) {
    m.aiState = 'retreat';
    const dx = m.state.position.x - nearest.position.x;
    const dy = m.state.position.y - nearest.position.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist > 0.01) {
      const speed = stats.speed * 1.1 / TICK_RATE;
      m.tryMove((dx / dist) * speed, (dy / dist) * speed, tiles);
    }
    m.updateFacing(-dx, -dy);
    return null;
  }

  // In range — hold position and fire.
  if (nearest.distance <= profile.range) {
    m.aiState = 'attack';
    m.state.velocity = { x: 0, y: 0 };
    // Occasional strafe so it is not a static turret.
    if (Math.random() < CASTER_STRAFE_CHANCE) {
      const dx = nearest.position.x - m.state.position.x;
      const dy = nearest.position.y - m.state.position.y;
      const speed = stats.speed * 0.6 / TICK_RATE;
      m.tryMove(-dy * speed, dx * speed, tiles);
    }
    return tryAttack(m, nearest, m.scaledAttack);
  }

  // Out of range — close the gap.
  m.aiState = 'chase';
  m.moveToward(nearest.position, stats.speed * 0.9, tiles);
  return null;
}

// --- Heavy melee (dark knight): relentless, never retreats, hits hard ---
// Previously reused the goblin AI, which made the game's toughest regular enemy
// flee at 30% HP like a floor-3 mook.
export function updateHeavyMelee(
  m: MonsterContext,
  nearest: NearestPlayer | null,
  tiles: TileType[][],
): AttackResult {
  const stats = MONSTER_STATS[m.state.type as MonsterType];

  if (!nearest || nearest.distance > DETECTION_RANGE + 3) {
    return idlePatrol(m, stats.speed * IDLE_TUNING.patrolSpeed, tiles);
  }

  m.aiState = 'chase';
  m.state.targetPlayerId = nearest.id;
  // Speeds up as it gets wounded rather than fleeing — pressure, not retreat.
  const rage = m.state.hp / m.state.maxHp < 0.4 ? 1.25 : 1.0;
  m.moveToward(nearest.position, stats.speed * rage, tiles);
  return tryAttack(m, nearest, m.scaledAttack);
}

// --- Lava slime: slow but committed, and it does not lose interest ---
export function updateLavaSlime(
  m: MonsterContext,
  nearest: NearestPlayer | null,
  tiles: TileType[][],
): AttackResult {
  const stats = MONSTER_STATS.lava_slime;

  if (nearest && nearest.distance <= DETECTION_RANGE + 1) {
    m.aiState = 'chase';
    m.state.targetPlayerId = nearest.id;
    m.moveToward(nearest.position, stats.speed, tiles);
    return tryAttack(m, nearest, m.scaledAttack);
  }

  return idleWander(m, stats.speed * 0.35, tiles, 30);
}

// ==========================================================================
// Content pack — five monsters whose threat is a behaviour, not a stat line.
// Tunables live in shared/monsters.ts (MONSTER_BEHAVIOR) and shared/combat.ts.
// ==========================================================================


/** Straight-line walkability check between two points, sampled every half tile. */
export function hasLineOfSight(tiles: TileType[][], ax: number, ay: number, bx: number, by: number): boolean {
  const dx = bx - ax;
  const dy = by - ay;
  const dist = Math.sqrt(dx * dx + dy * dy);
  const steps = Math.max(1, Math.ceil(dist / 0.5));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const tile = tiles[Math.floor(ay + dy * t)]?.[Math.floor(ax + dx * t)];
    if (tile === undefined || tile === 'wall' || tile === 'void' || tile === 'door_locked' || tile === 'door_sealed') {
      return false;
    }
  }
  return true;
}

// --- Bomber (Fitilci): sprints in, lights its fuse, and is gone ---
// The whole enemy is one telegraph. It never deals contact damage: when it gets
// close it plants itself and a circle fills for the full windup, then everything
// still inside takes the blast and the bomber dies with it. Kill it during the
// fuse and nothing happens at all — which is the reward for focusing it.
export function updateBomber(
  m: MonsterContext,
  nearest: NearestPlayer | null,
  tiles: TileType[][],
): AttackResult {
  const stats = MONSTER_STATS.bomber;
  const profile = ATTACK_PROFILES.bomber;
  const cfg = MONSTER_BEHAVIOR.bomber;

  if (!nearest || nearest.distance > DETECTION_RANGE + 1) {
    idleWander(m, stats.speed * 0.4, tiles, 30);
    return null;
  }

  m.aiState = 'chase';
  m.state.targetPlayerId = nearest.id;

  if (nearest.distance <= profile.range && m.attackCooldown <= 0) {
    m.state.velocity.x = 0;
    m.state.velocity.y = 0;
    m.aiState = 'cast';
    startBossAoe(m, {
      kind: TELEGRAPH_CIRCLE,
      radius: cfg.blastRadius,
      damage: Math.floor(m.scaledAttack * cfg.blastDamageMult),
      windupTicks: profile.windupTicks,
    });
    return null;
  }

  m.moveToward(nearest.position, stats.speed * cfg.chaseSpeedMult, tiles);
  return null;
}

// --- Bone mage (Kemik Büyücüsü): keeps its distance and raises the dead ---
// A ranged caster with a second job. Every so often it stops shooting and
// channels a raise; the cast is long and visible, and enough damage breaks it.
// Leave it alone and the room slowly fills with skeletons — so it reorders
// target priority instead of just adding HP to the fight.
export function updateBoneMage(
  m: MonsterContext,
  nearest: NearestPlayer | null,
  tiles: TileType[][],
): AttackResult {
  const cfg = MONSTER_BEHAVIOR.bone_mage;

  if (m.raiseCastTicks > 0) {
    m.aiState = 'cast';
    m.state.velocity.x = 0;
    m.state.velocity.y = 0;
    m.raiseCastTicks -= 1;
    if (m.raiseCastTicks <= 0) {
      m.shouldSummon = true;
      m.raiseCooldown = cfg.raiseCooldownTicks;
    }
    return null;
  }

  if (
    nearest && nearest.distance <= DETECTION_RANGE + 2 &&
    m.raiseCooldown <= 0 && m.raisedAlive < cfg.maxRaised
  ) {
    m.raiseCastTicks = cfg.raiseCastTicks;
    m.windupDamageTaken = 0;
    m.aiState = 'cast';
    m.state.targetPlayerId = nearest.id;
    return null;
  }

  return updateRangedCaster(m, nearest, tiles);
}

// --- Shield bearer (Kalkanlı Muhafız): a wall you have to walk around ---
// Its shield covers a wide arc in front of it and it turns slowly. Hits into the
// shield are mostly wasted; hits from the side or back, and hits during the long
// recovery after its swing, land in full. Solo that means bait-and-punish; in
// co-op one player holds its attention while another gets behind it.
export function updateShieldBearer(
  m: MonsterContext,
  nearest: NearestPlayer | null,
  tiles: TileType[][],
): AttackResult {
  const stats = MONSTER_STATS.shield_bearer;
  const cfg = MONSTER_BEHAVIOR.shield_bearer;

  if (!nearest || nearest.distance > DETECTION_RANGE + 2) {
    return idlePatrol(m, stats.speed * IDLE_TUNING.patrolSpeed, tiles);
  }

  m.aiState = 'chase';
  m.state.targetPlayerId = nearest.id;

  // Turn toward the target at a capped rate.
  const dx = nearest.position.x - m.state.position.x;
  const dy = nearest.position.y - m.state.position.y;
  const want = Math.atan2(dy, dx);
  let diff = want - m.faceAngle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  const turn = Math.max(-cfg.turnRatePerTick, Math.min(cfg.turnRatePerTick, diff));
  m.faceAngle += turn;
  const fx = Math.cos(m.faceAngle);
  const fy = Math.sin(m.faceAngle);
  m.state.facing = Math.abs(fx) > Math.abs(fy) ? (fx > 0 ? 'right' : 'left') : (fy > 0 ? 'down' : 'up');

  // Hold at arm's length instead of walking through the target — stepping past
  // it would flip the wanted angle every tick and the shield would never settle.
  if (nearest.distance > ATTACK_PROFILES.shield_bearer.range * 0.7) {
    m.moveToward(nearest.position, stats.speed, tiles);
  } else {
    m.state.velocity.x = 0;
    m.state.velocity.y = 0;
  }

  // It only swings at what is in front of the shield. Anyone who has got around
  // it is safe until it finishes turning.
  if (Math.abs(diff) > 0.6) return null;
  return tryAttack(m, nearest, m.scaledAttack);
}

// --- Frost spirit (Ayaz Ruhu): circles you, and its bolts slow ---
// Never stands still: it holds a ring around its target and strafes along it,
// stopping only to fire. A slowed player is an easier target for everything
// else in the room, so it is dangerous as part of a pack and trivial alone.
export function updateFrostSpirit(
  m: MonsterContext,
  nearest: NearestPlayer | null,
  tiles: TileType[][],
): AttackResult {
  const stats = MONSTER_STATS.frost_spirit;
  const profile = ATTACK_PROFILES.frost_spirit;
  const cfg = MONSTER_BEHAVIOR.frost_spirit;

  if (!nearest || nearest.distance > DETECTION_RANGE + 2) {
    idleWander(m, stats.speed * 0.3, tiles, 30);
    return null;
  }

  m.aiState = 'chase';
  m.state.targetPlayerId = nearest.id;

  const dx = nearest.position.x - m.state.position.x;
  const dy = nearest.position.y - m.state.position.y;
  const dist = nearest.distance > 0.01 ? nearest.distance : 0.01;
  const rx = dx / dist;
  const ry = dy / dist;
  // Radial term pulls it onto the ring; tangential term carries it around.
  const radial = Math.max(-1, Math.min(1, dist - cfg.orbitRadius));
  let vx = -ry * m.orbitDir * 0.85 + rx * radial;
  let vy = rx * m.orbitDir * 0.85 + ry * radial;
  const mag = Math.sqrt(vx * vx + vy * vy) || 1;
  const step = stats.speed * m.slowMultiplier * m.floorSpeedMultiplier / TICK_RATE;
  vx = (vx / mag) * step;
  vy = (vy / mag) * step;

  const px = m.state.position.x;
  const py = m.state.position.y;
  m.tryMove(vx, vy, tiles);
  const moved = Math.abs(m.state.position.x - px) + Math.abs(m.state.position.y - py);
  // Ran into a wall — orbit the other way rather than grinding against it.
  if (moved < step * 0.4) m.orbitDir = -m.orbitDir;
  m.updateFacing(dx, dy);

  if (nearest.distance <= profile.range) {
    return tryAttack(m, nearest, m.scaledAttack);
  }
  return null;
}

// --- Fire imp (Kor İblisi): blinks, then throws ---
// It vanishes for a moment and reappears somewhere else around its target, then
// winds up a fireball. The blink is the tell: you cannot pre-aim it, but you
// always get the windup after it lands. Untargetable only while mid-blink.
export function updateFireImp(
  m: MonsterContext,
  nearest: NearestPlayer | null,
  tiles: TileType[][],
): AttackResult {
  const stats = MONSTER_STATS.fire_imp;
  const cfg = MONSTER_BEHAVIOR.fire_imp;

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
      // A beat to read where it landed before the windup can start.
      m.attackCooldown = Math.max(m.attackCooldown, 5);
    }
    return null;
  }
  m.phaseActive = false;

  if (!nearest || nearest.distance > DETECTION_RANGE + 2) {
    idleWander(m, stats.speed * 0.35, tiles, 30);
    return null;
  }

  if (m.blinkCooldown <= 0) {
    m.blinkCooldown = cfg.blinkCooldownTicks;
    for (let attempt = 0; attempt < 8; attempt++) {
      const angle = Math.random() * Math.PI * 2;
      const range = cfg.blinkMinDist + Math.random() * (cfg.blinkMaxDist - cfg.blinkMinDist);
      const bx = nearest.position.x + Math.cos(angle) * range;
      const by = nearest.position.y + Math.sin(angle) * range;
      if (!m.canStandAt(bx, by, tiles)) continue;
      // Must be able to see the target from there — never blink behind a wall
      // or into the next room.
      if (!hasLineOfSight(tiles, nearest.position.x, nearest.position.y, bx, by)) continue;
      m.blinkDest.x = bx;
      m.blinkDest.y = by;
      m.blinkTicks = cfg.blinkTicks;
      m.phaseActive = true;
      m.state.targetPlayerId = nearest.id;
      return null;
    }
  }

  return updateRangedCaster(m, nearest, tiles);
}
