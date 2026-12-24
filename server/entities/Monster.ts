import { MONSTER_RADIUS_BASE, PLAYER_BODY_RADIUS, HERO_STANDOFF } from '../../shared/constants';
import {
  MonsterState,
  MonsterType,
  Vec2,
  TileType,
  DamageType,
  MONSTER_STATS,
  TICK_RATE,
  DEF_K,
  ATTACK_PROFILES,
  TELEGRAPH_NONE,
  STAGGER_TICKS,
  RANGED_MONSTERS,
  rollEliteAffix,
  championName,
  type EliteAffix,
  type StatusCombo,
  MONSTER_BEHAVIOR,
  SHATTER_FROZEN_MULT,
  THRESHOLD_TUNING,
  SHATTER_CHILLED_MULT,
  MELT_CHILLED_MULT,
  MELT_FROZEN_MULT,
  COMBO_BOSS_FACTOR,
  SHIELD_BARRIER_FRACTION,
  SHIELD_BARRIER_RECHARGE_TICKS,
  SHIELD_BARRIER_FIRST_TICKS,
  CHAMPION_HP_MULT,
  CHAMPION_ATTACK_MULT,
  ARMORED_DEFENSE_MULT,
  SWIFT_SPEED_MULT,
  SUMMONER_COOLDOWN_TICKS,
  ELITE_AFFIX_POOL,
  MOLTEN_TRAIL_INTERVAL,
  MOLTEN_TRAIL_RADIUS,
  MOLTEN_TRAIL_LINGER_TICKS,
  MOLTEN_TRAIL_DAMAGE_MULT,
  BLINK_AFFIX_COOLDOWN_TICKS,
  BLINK_AFFIX_ARM_TICKS,
  BLINK_AFFIX_RADIUS,
  BLINK_AFFIX_DAMAGE_MULT,
  BLINK_AFFIX_MIN_DIST,
  BERSERK_HP_THRESHOLD,
  BERSERK_ATTACK_MULT,
  BERSERK_SPEED_MULT,
  BERSERK_COOLDOWN_MULT,
  BERSERK_SIZE_MULT,
  DANGER_CIRCLE,
  BOSS_TUNING,
  SOLO_BOSS_TUNING,
  BOSS_PHASE_SHIFT_DAMAGE_TAKEN,
  BOSS_FREEZE_HOLD_TICKS,
  BOSS_HASTE_BY_PARTY,
  BOSS_PARTY_PACE,
  BOSS_MODIFIER_HP_CAP,
  BOSS_FREEZE_GUARD_TICKS,
  type DifficultyDef,
  difficultyFloorDamage,
  type RealEliteAffix,
  MONSTER_ROLE,
  MONSTER_FLEE_HP,
  FLEE_TUNING,
  SPACING_MONSTERS,
  SPACING_TUNING,
  PARTY_SCALE,
  BOSS_PARTY_ATTACK,
  BOSS_FLOOR_HP,
  BOSS_FLOOR_ATTACK,
  PARTY_SCALE_BY_FLOOR,
  partyEarlyAttack,
  PARTY_SIZE_WEIGHT,
  BOSS_PARTY_HP_WEIGHT,
  SOLO_MOB_ATTACK_BY_FLOOR,
  SOLO_MOB_HP_BY_FLOOR,
  SOLO_BOSS_HP_BY_FLOOR,
  SOLO_BOSS_ATTACK,
  SOLO_BOSS_ATTACK_BY_FLOOR,
  mobFloorCurve,
} from '../../shared/types';
import type { MonsterNav } from './MonsterNav';

import {
  type AIState,
  type MonsterContext,
  type PendingAoe,
  type DangerRequest,
  type SummonRequest,
  type ManaDrain,
  type SupportTarget,
  type AllyHeal,
  type HookPull,
  resolvePendingAoe,
  DETECTION_RANGE,
  advanceAttack,
  endAttack,
  SPIDER_WEB_COOLDOWN,
  WRAITH_PHASE_INTERVAL,
  updateSlime,
  updateSkeleton,
  updateBat,
  updateGoblin,
  updateRat,
  updateSpider,
  updateWraith,
  moveTowardIgnoreWalls,
  updateMushroom,
  updateRangedCaster,
  updateHeavyMelee,
  updateLavaSlime,
  updateBomber,
  updateBoneMage,
  updateShieldBearer,
  updateFrostSpirit,
  updateFireImp,
} from './MonsterAI';

import {
  BOSS_SUMMON_COOLDOWN,
  NOVA_COOLDOWN,
  FORGE_SLAM_COOLDOWN,
  FORGE_OVERHEAT_HP,
  STONE_PETRIFY_COOLDOWN,
  STONE_SHIELD_DR,
  FLAME_CHARGE_COOLDOWN,
  FLAME_SPIN_COOLDOWN,
  updateBossSpiderQueen,
  updateBossDemon,
  updateBossForgeGuardian,
  updateBossStoneWarden,
  updateBossFlameKnight,
} from './BossAI';

import {
  updateBruiser,
  updateGhoul,
  updateCursedSkull,
  updateMinotaur,
  updateDeepRanger,
  updateNaga,
  updateCultist,
  updateEvoker,
  updateVoidLeech,
} from './ContentAI';
import {
  updateBossGoblinKing,
  updateBossHag,
  updateBossSpriggan,
  updateBossCinderDragon,
  abyssRifts,
  bossPhaseUpdate,
} from './BossMechanics';
import { bossPressure, bossSignature, hugPulse } from './BossSignatures';
import { bossPoiseTick, bossPoiseDamageMult, bossPoiseHit, createBossPoise, type BossPoiseState } from './BossPoise'; // [boss-poise]
import {
  updateGraveHound,
  updateDarkNun,
  updateChainJailer,
  updateGoblinBombardier,
  updateDeepSpawner,
  updateRiftAssassin,
  updateCrystalGolem,
  updateHeresiarch,
  updateEmberElemental,
  updateStarWisp, updateThroneGuard,
} from './EnemyAI';


/** Types that drive `state.casting` through the generic cast counter. */
const CAST_DRIVEN: ReadonlySet<MonsterType> = new Set<MonsterType>([
  'minotaur', 'deep_ranger', 'naga', 'cultist', 'evoker', 'void_leech',
  'grave_hound', 'dark_nun', 'chain_jailer', 'goblin_bombardier', 'deep_spawner', 'rift_assassin',
  'crystal_golem', 'heresiarch', 'ember_elemental', 'star_wisp', 'throne_guard',
  'boss_goblin_king', 'boss_hag', 'boss_spriggan', 'boss_cinder_dragon',
]);
/** After a broken cast or channel, how long before the ability is tried again. */
const CAST_BREAK_COOLDOWN: Partial<Record<MonsterType, number>> = {
  deep_ranger: MONSTER_BEHAVIOR.deep_ranger.cooldownTicks,
  cultist: MONSTER_BEHAVIOR.cultist.wardBreakCooldownTicks,
  void_leech: MONSTER_BEHAVIOR.void_leech.tetherCooldownTicks,
  dark_nun: MONSTER_BEHAVIOR.dark_nun.healCooldownTicks / 2,
  deep_spawner: MONSTER_BEHAVIOR.deep_spawner.broodCooldownTicks / 2,
};

// How far a monster may drift from its spawn before it walks home (squared, tiles).
const LEASH_RANGE_SQ = 10 * 10;
/** Kuşatma yuvasının oyuncuya uzaklığı (karo) — her yakın dövüş menzilinin içinde. */
const SURROUND_RING = 0.85;
/** Kovalayan yakın dövüşçü hedefini algı menzilinin bu katına kadar unutmaz. */
const CHASE_MEMORY_MULT = 1.6;

// Threat tuning. THREAT_PULL converts a threat point into "tiles of apparent
// closeness"; THREAT_FALLOFF damps that by distance so a tank cannot hold a
// monster from across the map; THREAT_DECAY is applied on a ~0.4s cadence.
const THREAT_PULL = 0.06;
const THREAT_FALLOFF = 0.35;
const THREAT_DECAY = 0.93;
const THREAT_DECAY_INTERVAL = 8; // ticks (~0.4s at 20 TPS)

// Premium combat feel
const MON_HITSTOP_NORMAL_TICKS = 2;
const MON_HITSTOP_CRIT_TICKS = 3;
const MON_HITSTOP_HEAVY_TICKS = 4;
const MON_KNOCKBACK_DECAY = 0.82;
const MON_KNOCKBACK_MIN = 0.02;

let nextMonsterId = 0;
/** Test hook (scripts/bot-check.ts): restart the monster id counter so seeded runs do not depend on run order. */
export function resetMonsterIds(): void { nextMonsterId = 0; }

const generateMonsterId = (): string => {
  nextMonsterId += 1;
  return `m${nextMonsterId.toString(36)}`;
};

export class Monster implements MonsterContext {
  public state: MonsterState;
  public aiState: AIState;
  private readonly monsterType: MonsterType;
  public wanderDir: Vec2;
  public wanderTimer: number;
  public idleWalk = 0;
  public idleSeg = 0;
  public chargeTimer: number;
  public chargeDir: Vec2;
  public summonCooldown: number;
  public attackCooldown: number;
  public radius: number;
  public roomId: number;
  /** Where this monster spawned — leash anchor */
  public readonly spawnPosition: Vec2;
  public shouldSummon: boolean;

  public scaledAttack: number;
  public scaledDefense: number;
  private slowTicks: number;
  public slowMultiplier: number;

  // Wraith phase state
  public phaseTimer: number;
  public phaseActive: boolean;

  // Spider web cooldown
  public webCooldown: number;
  public webTarget: { playerId: string; slowMult: number; slowTicks: number } | null;

  // Mushroom poison aura
  public poisonTickCounter: number;
  public poisonAuraTargets: { playerId: string; damage: number }[];
  public floorSpeedMultiplier: number;

  // Side boss state
  public slamCooldown: number;
  public novaCooldown: number;
  public spinCooldown: number;
  public petrifyGazeCooldown: number;
  public shieldActive: boolean;
  public shieldTicks: number;
  public shieldCooldownTicks: number;
  public flameChargeCooldown: number;
  public flameChargeTimer: number;
  public flameChargeDir: Vec2;
  /** Players already hit by the current charge — prevents per-tick multi-hits */
  public chargeHitPlayerIds: string[];
  /** Who applied the active burn/poison — used to credit XP on DoT kills */
  public burnSourceId: string | null;
  public poisonSourceId: string | null;
  /** Kanama (Kıvrık Pala): kalan süre, saniyelik hasar ve kimin açtığı. */
  public bleedTicks = 0;
  public bleedDamage = 0;
  public bleedSourceId: string | null = null;
  /** AoE hits to apply this tick (populated by boss AI, consumed by GameRoom) */
  public aoeHits: { playerId: string; damage: number }[];
  /** Stun targets to apply this tick */
  public stunTargets: { playerId: string; ticks: number }[];

  // Attack state machine (windup → active → recovery)
  public attackPhaseTicks: number;
  public attackPhaseDuration: number;
  public pendingAttackTargetId: string | null;
  public pendingAttackDamage: number;
  public windupDamageTaken: number;
  /** Set on the active frame of a ranged attack; GameRoom spawns the projectile. */
  public pendingProjectile: { dirX: number; dirY: number; damage: number } | null;
  /** Telegraphed area attack awaiting resolution (boss abilities). */
  public pendingAoe: PendingAoe | null;
  /** Accumulated threat per player id — drives target selection. */
  private readonly threat: Map<string, number> = new Map();
  private threatDecayCounter = 0;

  // --- Content pack: new monster behaviours ---
  /** Continuous facing (radians). Shield bearer turns this slowly; its shield covers it. */
  public faceAngle = Math.PI / 2;
  /** Set once GameRoom has paid out this monster's death (XP, loot, splits). */
  public killProcessed = false;
  /** Bomber: the fuse burned down this tick — GameRoom removes it and plays the blast. */
  public selfDestructed = false;
  /** Bone mage: remaining ticks of the raise cast (0 = not casting). */
  public raiseCastTicks = 0;
  public raiseCooldown: number = MONSTER_BEHAVIOR.bone_mage.raiseCooldownTicks / 2;
  /** Bone mage: raised skeletons still standing. */
  public raisedAlive = 0;
  /** Set on a raised skeleton so its death frees a slot on its summoner. */
  public summonerId: string | null = null;
  /** Frost spirit: orbit direction, flips when it runs into a wall. */
  public orbitDir = Math.random() < 0.5 ? 1 : -1;
  /** Fire imp blink state. */
  public blinkCooldown: number = MONSTER_BEHAVIOR.fire_imp.blinkCooldownTicks / 2;
  public blinkTicks = 0;
  public blinkDest: Vec2 = { x: 0, y: 0 };

  // --- Content pack 2 ---
  /** Party size this monster was scaled for (1-4); bosses scale mechanics by it. */
  public partySize = 1;
  /** Boss soft enrage: ticks spent with a target, stacks reached, pre-enrage attack. */
  public combatTicks = 0;
  public enrageStacks = 0;
  public enrageBaseAttack = 0;
  /** Requests filled by the AI this tick and consumed by ContentDirector. */
  public dangerRequests: DangerRequest[] = [];
  public summonRequests: SummonRequest[] = [];
  public manaDrains: ManaDrain[] = [];
  /** Generic cast counter (charge windup, aim, spit…). `castPoise` > 0 = breakable. */
  public castTicks = 0;
  public castTotal = 0;
  public castPoise = 0;
  public castDamageTaken = 0;
  /** Holding a ward or tether — breakable like a cast, but open-ended. */
  public channeling = false;
  /** Generic ability cooldowns / counters; meaning is per type (see the AI). */
  public abilityCd = 0;
  public abilityCd2 = 0;
  public partyChargeCd = 0;
  public partyFocusId: string | null = null;
  public partyFocusTicks = 0;
  public abilityCd3 = 0;
  public abilityStep = 0;
  public abilityTicks = 0;
  public abilityVec: Vec2 = { x: 0, y: 0 };
  public abilityTargetId: string | null = null;
  /** Underground or in the air: not drawn, not hittable. */
  public hidden = false;
  /** [training] [duel] Ölmez gövde (Antrenman kuklası, düello vekili): can 1'in altına inmez. */
  public unkillable = false;
  /**
   * [duel] Düello vekili: bu kaynağın vuruşu geçmez mi (kendi takımı)? Kaynaklı her isabet
   * (mermi, yetenek, tılsım) takımdaşının vekiline 0 vurur — can çalma ve sayaç da işlemez.
   */
  public pvpGuard: ((sourceId: string) => boolean) | null = null;
  /** Support types: the ally they are feeding or warding (ContentDirector). */
  public supportTarget: SupportTarget | null = null;
  public tetherPlayerId: string | null = null;
  /** Warded by a cultist: counts down unless the ward is refreshed. */
  public wardTicks = 0;
  /** Inside a cursed skull's ring. */
  public empowerTicks = 0;

  // --- Content pack 3 ---
  /** Kara Rahibe heals and Zincirli Dev pulls, consumed by ContentDirector. */
  public allyHeals: AllyHeal[] = [];
  public hookPulls: HookPull[] = [];

  // --- Difficulty tier (applied once by ContentDirector) ---
  public windupMult = 1;
  public castMult = 1;
  /** Tek kişilik odanın boss'u (scaleForSolo): SOLO_BOSS_TUNING applyTier'da uygulanır. */
  public soloBoss = false;
  public cooldownMult = 1;
  public abilityHaste = 1;
  private hasteAcc = 0;
  public tierBossExtra = 0;
  public tierApplied: DifficultyDef | null = null;
  /** Derin Zindan boss: remixed patterns, faster phases. */
  public abyssal = false;
  public phaseShiftTicks = 0;
  /** Boss freeze: ticks held by the current freeze run, then a guard while ice cannot hold it. */
  private bossFreezeHeld = 0;
  /** Rate of the phase-pattern / signature clocks against the others (BOSS_PARTY_PACE), and its remainder. */
  private patternPace = 1;
  private patternAcc = 0;
  private bossFreezeGuard = 0;
  /** [boss-poise] Yorgunluk + denge çubuğu (yalnız boss'larda; BossPoise.ts). */
  public poise: BossPoiseState | null = null;
  public powerDrops = 0;
  public tierEliteAddChance = 0;
  public desperate = false;
  public sigCd = 90;
  public sigCd2 = 140;
  public sigCd3 = 60;
  /** İmza hamlelerinin kendi sıra sayacı (çekirdek hamlelerin `abilityStep`iyle karışmasın). */
  public sigStep = 0;
  private abyssCd = 120;
  /** [threshold] Ticks left awake after a player's hit, and who hit it last. */
  public provokedTicks = 0;
  /** The difficulty's floor ramp has been folded into scaledAttack (applyTier). */
  private floorRampApplied = false;
  /** In a boss room that has not opened yet: asleep and untouchable. */
  public sealed = false;
  public provokerId: string | null = null;
  /**
   * [threshold] Recent attackers in fixed slots (THRESHOLD_TUNING.provokerSlots):
   * id and ticks left. Filled in place — no allocation per hit or tick.
   */
  public readonly provokerIds: (string | null)[] = new Array<string | null>(THRESHOLD_TUNING.provokerSlots).fill(null);
  public readonly provokerTicks: number[] = new Array<number>(THRESHOLD_TUNING.provokerSlots).fill(0);

  // --- Elite traits (Erimiş, Göz Kırpan, Öfkeli) ---
  private traitTimer = 0;
  private blinkAffixCd = BLINK_AFFIX_COOLDOWN_TICKS / 2;
  private berserkOn = false;
  /** Göz Kırpan: arriving at abilityVec when this reaches 0 (−1 = not blinking). */
  private blinkArrive = -1;
  private blinkAt: Vec2 = { x: 0, y: 0 };

  // --- Elite affix state ---
  /** Shielded affix: remaining barrier, and ticks until it is woven again. */
  public barrierHp = 0;
  private barrierMax = 0;
  private barrierCooldown = 0;

  // --- Per-hit results, read by GameRoom right after takeDamage ---
  /** Status combo the last hit triggered, if any. */
  public lastCombo: StatusCombo | null = null;
  // --- Yön bulma ve sürü düzeni (server/entities/MonsterNav.ts) ---
  /** Odanın yön bulucusu; GameRoom her tick verir (yoksa eski düz kovalama). */
  public nav: MonsterNav | null = null;
  /** Kuşatma yuvası: hedef oyuncunun çevresinde birim yön, kimin için, ne zaman. */
  public navSlotX = 0;
  public navSlotY = 0;
  public navSlotId = '';
  public navSlotTick = -1;
  /** [spacing-dance] How many share the ring (slot spacing 2π/n). */
  public navSlotN = 0;
  private navLosTarget: Vec2 | null = null;
  private navLosTick = -99;
  private navLos = true;
  private readonly navPoint: Vec2 = { x: 0, y: 0 };
  /** Korkak kaçış bütçesi (tick, ömür boyu). */
  private fleeTicksLeft: number = FLEE_TUNING.budgetTicks;

  /** The last hit landed on a shield bearer's shield. */
  public lastBlocked = false;
  /** The last hit was (partly) soaked by a Shielded elite's barrier. */
  public lastAbsorbed = false;

  constructor(type: MonsterType, position: Vec2, roomId: number) {
    const stats = MONSTER_STATS[type];

    this.state = {
      id: generateMonsterId(),
      type,
      position: { ...position },
      velocity: { x: 0, y: 0 },
      hp: stats.hp,
      maxHp: stats.hp,
      alive: true,
      targetPlayerId: null,
      facing: 'down',
      isElite: false,
      eliteAffix: '',
      eliteAffix2: '',
      championName: '',
      bossPhase: 0,
      shieldActive: false,
      phased: false,
      casting: false,
      enraged: false,
      hitStopTicks: 0,
      knockbackVx: 0,
      knockbackVy: 0,
      knockbackTicks: 0,
      burnTicks: 0,
      freezeTicks: 0,
      poisonTicks: 0,
      chillTicks: 0,
      attackPhase: 'idle',
      attackProgress: 0,
      telegraphKind: TELEGRAPH_NONE,
      telegraphRadius: 0,
      telegraphDirX: 0,
      telegraphDirY: 1,
      telegraphArc: 0,
      staggerTicks: 0,
    };

    this.monsterType = type;
    this.scaledAttack = stats.attack;
    this.scaledDefense = stats.defense;
    this.aiState = 'idle';
    this.wanderDir = { x: 0, y: 0 };
    this.wanderTimer = 0;
    this.chargeTimer = 0;
    this.chargeDir = { x: 0, y: 0 };
    this.summonCooldown = BOSS_SUMMON_COOLDOWN;
    this.attackCooldown = 0;
    this.radius = MONSTER_RADIUS_BASE * stats.size;
    this.roomId = roomId;
    this.spawnPosition = { x: position.x, y: position.y };
    this.shouldSummon = false;
    this.slowTicks = 0;
    this.slowMultiplier = 1;

    this.phaseTimer = WRAITH_PHASE_INTERVAL;
    this.phaseActive = false;
    this.webCooldown = SPIDER_WEB_COOLDOWN;
    this.webTarget = null;
    this.poisonTickCounter = 0;
    this.poisonAuraTargets = [];
    this.floorSpeedMultiplier = 1;

    // Side boss
    this.slamCooldown = FORGE_SLAM_COOLDOWN;
    this.novaCooldown = NOVA_COOLDOWN;
    this.spinCooldown = FLAME_SPIN_COOLDOWN;
    this.petrifyGazeCooldown = STONE_PETRIFY_COOLDOWN;
    this.shieldActive = false;
    this.shieldTicks = 0;
    this.shieldCooldownTicks = 0;
    this.flameChargeCooldown = FLAME_CHARGE_COOLDOWN;
    this.flameChargeTimer = 0;
    this.flameChargeDir = { x: 0, y: 0 };
    this.chargeHitPlayerIds = [];
    this.burnSourceId = null;
    this.poisonSourceId = null;
    this.aoeHits = [];
    this.stunTargets = [];
    this.attackPhaseTicks = 0;
    this.attackPhaseDuration = 0;
    this.pendingAttackTargetId = null;
    this.pendingAttackDamage = 0;
    this.windupDamageTaken = 0;
    this.pendingProjectile = null;
    this.pendingAoe = null;

    // Content pack 2: stagger the first use of each ability so a fresh monster
    // does not open with everything at once.
    if (type.startsWith('boss_')) {
      this.abilityCd = 60;
      this.abilityCd2 = 110;
      this.abilityCd3 = 150;
    } else {
      this.abilityCd = 30 + Math.floor(Math.random() * 50);
    }
    if (type === 'cursed_skull') this.state.auraRadius = MONSTER_BEHAVIOR.cursed_skull.auraRadius;
  }

  /** Floor this monster was scaled for (scaleForFloor), read by scaleForSolo. */
  public spawnFloor = 0;

  /** Floor modifiers' / path's / floor event's health product (uncapped, for bosses). */
  private modHpRaw = 1;

  /**
   * A floor modifier, path or floor event scales this monster's health. A boss
   * (Bekçi too) takes their product only within [1, BOSS_MODIFIER_HP_CAP]: Swarm
   * is about the rooms, and Bounty × Kanlı Geçit × an event used to stack on the
   * boss floor into a fight nearly twice as long as the same boss elsewhere.
   */
  scaleModifierHp(mult: number): void {
    if (mult === 1) return;
    let step = mult;
    if (this.monsterType.startsWith('boss_')) {
      const capped = (x: number): number => Math.max(1, Math.min(BOSS_MODIFIER_HP_CAP, x));
      const before = capped(this.modHpRaw);
      this.modHpRaw *= mult;
      step = capped(this.modHpRaw) / before;
      if (step === 1) return;
    }
    const frac = this.state.maxHp > 0 ? this.state.hp / this.state.maxHp : 1;
    this.state.maxHp = Math.max(1, Math.round(this.state.maxHp * step));
    this.state.hp = Math.max(1, Math.round(this.state.maxHp * frac));
  }

  scaleForFloor(hpMultiplier: number, attackMultiplier: number, floor = 0, modifierHp = 1): void {
    this.spawnFloor = floor;
    // A boss takes the modifiers' share capped (scaleModifierHp); everything else in full.
    if (modifierHp !== 1 && !this.monsterType.startsWith('boss_')) hpMultiplier *= modifierHp;
    // Ordinary monsters ride the mob floor curve on top (shared/constants.ts → MOB_FLOOR_CURVE).
    const isBoss = this.monsterType.startsWith('boss_');
    const curve = floor >= 1 && !isBoss ? mobFloorCurve(floor) : null;
    // Every boss, Bekçi included, carries its floor's share (BOSS_FLOOR_HP).
    const bossHp = floor >= 1 && isBoss ? BOSS_FLOOR_HP[Math.min(BOSS_FLOOR_HP.length, floor) - 1] : 1;
    const scaledHp = Math.floor(this.state.maxHp * hpMultiplier * (curve?.hp ?? 1) * bossHp);
    this.state.maxHp = scaledHp;
    this.state.hp = scaledHp;
    // Every boss (Bekçi too) rides the boss attack curve (BOSS_FLOOR_ATTACK).
    const bossAtk = floor >= 1 && isBoss ? BOSS_FLOOR_ATTACK[Math.min(BOSS_FLOOR_ATTACK.length, floor) - 1] : 1;
    this.scaledAttack = Math.floor(MONSTER_STATS[this.monsterType].attack * attackMultiplier * (curve?.attack ?? 1) * bossAtk);
    // Defense scales alongside attack — otherwise late-game player damage faces
    // floor-1 mitigation and every hit collapses to raw damage.
    this.scaledDefense = Math.floor(MONSTER_STATS[this.monsterType].defense * attackMultiplier);
    if (modifierHp !== 1 && isBoss) this.scaleModifierHp(modifierHp);
  }

  scaleForSolo(): void {
    // Solo mode: bosses and regular monsters each follow their floor table (shared/constants.ts).
    const isBoss = this.monsterType.startsWith('boss_');
    const f = Math.max(1, Math.min(SOLO_MOB_HP_BY_FLOOR.length, this.spawnFloor || 1));
    const soloScale = isBoss ? SOLO_BOSS_HP_BY_FLOOR[Math.min(SOLO_BOSS_HP_BY_FLOOR.length, f) - 1] : SOLO_MOB_HP_BY_FLOOR[f - 1];
    const soloHp = Math.floor(this.state.maxHp * soloScale);
    this.state.maxHp = soloHp;
    this.state.hp = soloHp;
    if (!isBoss && f <= SOLO_MOB_ATTACK_BY_FLOOR.length) {
      this.scaledAttack = Math.max(1, Math.floor(this.scaledAttack * SOLO_MOB_ATTACK_BY_FLOOR[f - 1]));
    }
    if (isBoss) {
      this.scaledAttack = Math.floor(this.scaledAttack * SOLO_BOSS_ATTACK * (SOLO_BOSS_ATTACK_BY_FLOOR[f] ?? 1));
      this.soloBoss = true;
      this.castMult = SOLO_BOSS_TUNING.telegraphMult;
    }
  }

  /** Tek kişide boss'un çağırdığı yardımcı: daha hafif vurur (SOLO_BOSS_TUNING.addAttack). */
  softenAsSoloAdd(): void {
    this.scaledAttack = Math.max(1, Math.floor(this.scaledAttack * SOLO_BOSS_TUNING.addAttack));
  }

  scaleForPlayerCount(playerCount: number): void {
    this.partySize = Math.max(1, Math.min(4, Math.floor(playerCount)));
    if (playerCount <= 1) return;
    // Packs grow only gently with the party (shared/constants.ts → CROWD_BY_PLAYERS),
    // so each body carries a bit more health: fewer, sturdier enemies rather than
    // a carpet of them. A boss is alone: its health has to keep pace with the
    // party's combined damage or four players melt it in a third of the solo time.
    const isBoss = this.monsterType.startsWith('boss_');
    const table = PARTY_SCALE_BY_FLOOR[Math.min(4, this.partySize)];
    const f = Math.max(1, Math.min(table.length, this.spawnFloor || 1));
    const share = isBoss ? 1 : table[f - 1];
    const extra = isBoss ? playerCount - 1 : PARTY_SIZE_WEIGHT[this.partySize] ?? playerCount - 1;
    // A boss's health follows its own size × floor weight (BOSS_PARTY_HP_WEIGHT); its attack stays on n-1.
    const bossRow = BOSS_PARTY_HP_WEIGHT[this.partySize];
    const hpExtra = isBoss && bossRow ? bossRow[Math.min(bossRow.length, f) - 1] : extra;
    const hpScale = 1 + hpExtra * (isBoss ? PARTY_SCALE.bossHp : PARTY_SCALE.monsterHp * share);
    // Kalabalık takımın ilk katları biraz daha dişli (PARTY_EARLY_ATTACK; boss değil).
    const early = isBoss ? 1 : partyEarlyAttack(f, this.partySize);
    const atkScale = isBoss ? BOSS_PARTY_ATTACK[this.partySize] ?? 1 : (1 + extra * PARTY_SCALE.attack * share) * early;
    this.state.maxHp = Math.floor(this.state.maxHp * hpScale);
    this.state.hp = this.state.maxHp;
    // Compound onto the already floor-scaled attack. Recomputing from base stats
    // here silently discarded scaleForFloor's multiplier, which froze co-op monster
    // damage near floor-1 values while solo kept the full floor scaling.
    this.scaledAttack = Math.floor(this.scaledAttack * atkScale);
  }

  /**
   * Promote to elite. Beyond the stat bump each elite carries an affix that
   * changes how the fight plays, not just how long it lasts.
   */
  makeElite(floor: number): void {
    this.state.isElite = true;
    this.state.maxHp = Math.floor(this.state.maxHp * 2.5);
    this.state.hp = this.state.maxHp;
    this.scaledAttack = Math.floor(this.scaledAttack * 1.5);
    this.scaledDefense = Math.floor(this.scaledDefense * 1.4);
    this.radius *= 1.2;

    const affix = rollEliteAffix(floor);
    this.state.eliteAffix = affix;
    this.applyAffix(affix);
  }

  /**
   * Promote to champion: a named elite carrying two affixes. The second affix is
   * what makes it a mini-boss rather than a bigger elite — the pair has to be
   * read together (a Vampiric + Swift champion is a very different fight from an
   * Armored + Shielded one).
   */
  makeChampion(floor: number): void {
    this.makeElite(floor);
    const first = this.state.eliteAffix;
    const second = rollEliteAffix(floor, first);
    this.state.eliteAffix2 = second;
    this.applyAffix(second);
    this.state.maxHp = Math.floor(this.state.maxHp * CHAMPION_HP_MULT);
    this.state.hp = this.state.maxHp;
    this.scaledAttack = Math.floor(this.scaledAttack * CHAMPION_ATTACK_MULT);
    // Barrier is sized from max HP, so it has to follow the champion bump.
    if (this.barrierMax > 0) this.barrierMax = Math.floor(this.state.maxHp * SHIELD_BARRIER_FRACTION);
    if (first) this.state.championName = championName(first);
  }

  /** True if either affix slot carries `affix`. */
  hasAffix(affix: EliteAffix): boolean {
    return affix !== '' && this.state.isElite
      && (this.state.eliteAffix === affix || this.state.eliteAffix2 === affix);
  }

  isChampion(): boolean {
    return this.state.championName !== '';
  }

  private applyAffix(affix: EliteAffix): void {
    switch (affix) {
      case 'armored':
        this.scaledDefense = Math.floor(this.scaledDefense * ARMORED_DEFENSE_MULT);
        break;
      case 'swift':
        this.floorSpeedMultiplier *= SWIFT_SPEED_MULT;
        break;
      case 'summoner':
        this.summonCooldown = SUMMONER_COOLDOWN_TICKS;
        break;
      case 'shielded':
        this.barrierMax = Math.floor(this.state.maxHp * SHIELD_BARRIER_FRACTION);
        this.barrierCooldown = SHIELD_BARRIER_FIRST_TICKS;
        break;
      case 'vampiric':
      case 'volatile':
      case 'frost_aura':
      case 'splitting':
        // Handled at damage/death/tick time in GameRoom.
        break;
      case 'molten':
      case 'blinking':
      case 'berserk':
        // Handled per tick in updateEliteTraits.
        break;
    }
  }

  getRadius(): number {
    return this.radius;
  }

  /** Register threat from a player's hit. Called on every damage application. */
  addThreat(playerId: string, amount: number): void {
    this.threat.set(playerId, (this.threat.get(playerId) ?? 0) + amount);
    // [threshold] Hit by a player: awake for a while, whoever is out of reach.
    if (amount > 0) {
      this.provokedTicks = THRESHOLD_TUNING.provokeTicks;
      this.provokerId = playerId;
      this.noteProvoker(playerId);
    }
  }

  /** [threshold] Put a hitter in its slot (or the emptiest / oldest one). */
  private noteProvoker(playerId: string): void {
    const ids = this.provokerIds;
    let slot = ids.indexOf(playerId);
    if (slot < 0) {
      slot = 0;
      for (let i = 1; i < ids.length; i++) if (this.provokerTicks[i] < this.provokerTicks[slot]) slot = i;
    }
    ids[slot] = playerId;
    this.provokerTicks[slot] = THRESHOLD_TUNING.provokeTicks;
  }

  /** Decay all threat so a monster eventually forgets an absent attacker. */
  private decayThreat(): void {
    for (const [id, value] of this.threat) {
      const next = value * THREAT_DECAY;
      if (next < 1) this.threat.delete(id);
      else this.threat.set(id, next);
    }
  }

  /**
   * Decrement every ability cooldown. Runs unconditionally each tick. The
   * difficulty's abilityHaste makes the clocks run faster (Zor, Kâbus) or
   * slower (Kolay): some ticks count twice, some not at all.
   */
  private tickAbilityCooldowns(): void {
    this.hasteAcc += this.abilityHaste - 1;
    let steps = 1;
    if (this.hasteAcc >= 1) { steps = 2; this.hasteAcc -= 1; }
    else if (this.hasteAcc <= -1) { steps = 0; this.hasteAcc += 1; }
    for (let i = 0; i < steps; i++) this.tickAbilityClocks();
    // Shielded affix: weave the barrier again once the recharge runs out.
    if (this.barrierMax > 0 && this.barrierHp <= 0) {
      this.barrierCooldown -= 1;
      if (this.barrierCooldown <= 0) this.barrierHp = this.barrierMax;
    }
  }

  private tickAbilityClocks(): void {
    if (this.summonCooldown > 0) this.summonCooldown -= 1;
    if (this.webCooldown > 0) this.webCooldown -= 1;
    if (this.slamCooldown > 0) this.slamCooldown -= 1;
    if (this.novaCooldown > 0) this.novaCooldown -= 1;
    if (this.spinCooldown > 0) this.spinCooldown -= 1;
    if (this.petrifyGazeCooldown > 0) this.petrifyGazeCooldown -= 1;
    if (this.flameChargeCooldown > 0) this.flameChargeCooldown -= 1;
    if (this.raiseCooldown > 0) this.raiseCooldown -= 1;
    if (this.blinkCooldown > 0) this.blinkCooldown -= 1;
    if (this.blinkAffixCd > 0) this.blinkAffixCd -= 1;
    if (this.abyssCd > 0) this.abyssCd -= 1;
    // Phase patterns and signatures run at the party pace on top (BOSS_PARTY_PACE);
    // the core moves above (slam, nova, charge, web, summons) keep the boss's tempo.
    this.patternAcc += this.patternPace;
    while (this.patternAcc >= 1) {
      this.patternAcc -= 1;
      if (this.abilityCd > 0) this.abilityCd -= 1;
      if (this.abilityCd2 > 0) this.abilityCd2 -= 1;
      if (this.partyChargeCd > 0) this.partyChargeCd -= 1;
      if (this.partyFocusTicks > 0) this.partyFocusTicks -= 1;
      if (this.abilityCd3 > 0) this.abilityCd3 -= 1;
      if (this.sigCd > 0) this.sigCd -= 1;
      if (this.sigCd2 > 0) this.sigCd2 -= 1;
      if (this.sigCd3 > 0) this.sigCd3 -= 1;
    }
  }

  /**
   * Apply a difficulty tier once (ContentDirector calls this on the monster's
   * first tick). Behaviour, not numbers: telegraph length, how often special
   * moves come, how soon the next swing follows. Health and damage multipliers
   * stay where they were (GameRoom).
   */
  applyTier(tier: DifficultyDef): void {
    this.tierApplied = tier;
    // Kat rampası (Kolay): once per monster, on the floor it spawned on.
    if (!this.floorRampApplied && this.spawnFloor >= 1) {
      this.floorRampApplied = true;
      const ramp = difficultyFloorDamage(tier, this.spawnFloor);
      if (ramp !== 1) this.scaledAttack = Math.max(1, Math.round(this.scaledAttack * ramp));
    }
    const solo = this.soloBoss ? SOLO_BOSS_TUNING : null;
    this.windupMult = tier.telegraphMult * (solo?.telegraphMult ?? 1);
    // A boss's swing cadence (BOSS_TUNING.swingCooldown, solo a little more): being hit no longer pauses it.
    const swing = this.monsterType.startsWith('boss_') ? BOSS_TUNING.swingCooldown * (solo?.swingCooldown ?? 1) : 1;
    this.cooldownMult = tier.attackCooldownMult * swing * (this.berserkOn ? BERSERK_COOLDOWN_MULT : 1);
    // The clock steps at most twice per tick (tickAbilityCooldowns), so stay under 2.
    // A boss's mechanic clocks run with the party size (BOSS_HASTE_BY_PARTY): a pair sees fewer shapes than four.
    const partyHaste = this.monsterType.startsWith('boss_') && !solo ? BOSS_HASTE_BY_PARTY[this.partySize] ?? 1 : 1;
    // …and its phase patterns with the boss's own density in a party (BOSS_PARTY_PACE): a shape on every hero's feet adds up.
    this.patternPace = this.monsterType.startsWith('boss_') && !solo ? BOSS_PARTY_PACE[this.monsterType] ?? 1 : 1;
    this.abilityHaste = Math.min(1.95, tier.abilityHaste * (solo?.abilityHaste ?? 1) * partyHaste * (this.desperate ? BOSS_TUNING.desperationHaste : 1)
      * (this.abyssal ? 1.15 : 1));
    this.tierBossExtra = tier.bossExtra;
    this.tierEliteAddChance = tier.eliteAddChance;
    // Zor / Kâbus: elites may carry a second affix.
    if (this.state.isElite && !this.state.eliteAffix2 && this.state.eliteAffix && Math.random() < tier.eliteSecondAffix) {
      const first = this.state.eliteAffix;
      for (let i = 0; i < 6; i++) {
        const pick: RealEliteAffix = ELITE_AFFIX_POOL[Math.floor(Math.random() * ELITE_AFFIX_POOL.length)];
        if (pick === first || pick === 'summoner' || pick === 'splitting') continue;
        this.state.eliteAffix2 = pick;
        this.applyAffix(pick);
        break;
      }
    }
  }

  /**
   * Erimiş, Göz Kırpan, Öfkeli. Returns true when the trait owns this tick
   * (a blink in flight), so the AI does not run.
   */
  private updateEliteTraits(
    nearest: { id: string; position: Vec2; distance: number } | null,
    tiles: TileType[][],
  ): boolean {
    if (this.hasAffix('berserk') && !this.berserkOn && this.state.hp <= this.state.maxHp * BERSERK_HP_THRESHOLD) {
      this.berserkOn = true;
      this.scaledAttack = Math.floor(this.scaledAttack * BERSERK_ATTACK_MULT);
      this.floorSpeedMultiplier *= BERSERK_SPEED_MULT;
      this.cooldownMult *= BERSERK_COOLDOWN_MULT;
      this.radius *= BERSERK_SIZE_MULT;
      this.state.enraged = true;
    }
    if (this.hasAffix('molten')) {
      this.traitTimer += 1;
      const moving = Math.abs(this.state.velocity.x) + Math.abs(this.state.velocity.y) > 0.01;
      if (moving && this.traitTimer >= MOLTEN_TRAIL_INTERVAL) {
        this.traitTimer = 0;
        this.dangerRequests.push({
          kind: 'fire', shape: DANGER_CIRCLE, x: this.state.position.x, y: this.state.position.y,
          radius: MOLTEN_TRAIL_RADIUS, armTicks: 8, lingerTicks: MOLTEN_TRAIL_LINGER_TICKS, damage: 0,
          tickDamage: Math.max(1, Math.floor(this.scaledAttack * MOLTEN_TRAIL_DAMAGE_MULT)), tickInterval: 10,
          damageType: 'fire',
        });
      }
    }
    if (this.hasAffix('blinking')) {
      if (this.blinkArrive >= 0) {
        this.blinkArrive -= 1;
        this.state.velocity.x = 0;
        this.state.velocity.y = 0;
        if (this.blinkArrive > 0) return true;
        this.blinkArrive = -1;
        this.phaseActive = false;
        if (this.canStandAt(this.blinkAt.x, this.blinkAt.y, tiles)) {
          this.state.position.x = this.blinkAt.x;
          this.state.position.y = this.blinkAt.y;
        }
        this.attackCooldown = Math.max(this.attackCooldown, 6);
        return true;
      }
      if (this.blinkAffixCd <= 0 && nearest && nearest.distance >= BLINK_AFFIX_MIN_DIST && nearest.distance <= DETECTION_RANGE + 2
        && this.state.attackPhase === 'idle' && this.castTicks <= 0 && !this.hidden) {
        const tx = nearest.position.x;
        const ty = nearest.position.y;
        if (this.canStandAt(tx, ty, tiles)) {
          this.blinkAffixCd = BLINK_AFFIX_COOLDOWN_TICKS;
          this.blinkAt.x = tx;
          this.blinkAt.y = ty;
          this.blinkArrive = BLINK_AFFIX_ARM_TICKS;
          // The ring where it lands IS the hit: step out of it.
          this.dangerRequests.push({
            kind: 'hex', shape: DANGER_CIRCLE, x: tx, y: ty, radius: BLINK_AFFIX_RADIUS,
            armTicks: BLINK_AFFIX_ARM_TICKS, damage: Math.floor(this.scaledAttack * BLINK_AFFIX_DAMAGE_MULT), knockback: 4,
          });
          return true;
        }
        this.blinkAffixCd = 30;
      }
    }
    return false;
  }

  /** Can this monster's body occupy (x, y)? Exposed for blink destinations. */
  canStandAt(x: number, y: number, tiles: TileType[][]): boolean {
    return !this.collidesWithWall(x, y, tiles);
  }

  applySlow(multiplier: number, ticks: number): void {
    this.slowTicks = ticks;
    this.slowMultiplier = multiplier;
  }

  private isBoss(): boolean {
    return this.monsterType.startsWith('boss_');
  }

  /**
   * Tuzak: pinned in place — it can still turn and swing, it just cannot walk.
   * Bosses shrug the root off and are only slowed.
   */
  applyRoot(ticks: number): void {
    if (this.isBoss()) {
      this.applySlow(0.5, ticks);
      return;
    }
    this.state.rootTicks = Math.max(this.state.rootTicks ?? 0, ticks);
  }

  /**
   * Yer Sarsıntısı: a hard stun. Cancels an attack in flight, exactly like a
   * poise break, so the Haydut's Fırsat Vuruşu applies for its whole length.
   * Bosses are immune — their patterns are the fight.
   */
  /** Son sersemletmeyi kim verdi ('' bilinmiyor) — Fırsat Vuruşu (CoopDirector) okur. */
  public stunBy = '';

  applyStun(ticks: number, by = ''): boolean {
    if (!this.state.alive || this.isBoss()) return false;
    this.stunBy = by;
    if (this.state.attackPhase !== 'idle') {
      endAttack(this, ATTACK_PROFILES[this.monsterType].cooldownTicks);
    }
    this.state.staggerTicks = Math.max(this.state.staggerTicks, ticks);
    return true;
  }

  /** Weapon bleed: refreshes rather than stacks; the stronger wound wins. */
  applyBleed(ticks: number, damagePerSecond: number, sourceId: string): void {
    if (!this.state.alive || damagePerSecond <= 0) return;
    this.bleedTicks = Math.max(this.bleedTicks, ticks);
    this.bleedDamage = Math.max(this.bleedDamage, damagePerSecond);
    this.bleedSourceId = sourceId;
  }

  /** Keep an existing burn going for longer (Yangın Şişesi). */
  applyBurn(ticks: number, sourceId: string): void {
    if (!this.state.alive) return;
    this.state.burnTicks = Math.max(this.state.burnTicks, ticks);
    this.burnSourceId = sourceId;
  }

  /** Buz alanı: chilled without being hit — sets up Kırılma. */
  applyChill(ticks: number): void {
    if (!this.state.alive || this.state.freezeTicks > 0) return;
    this.state.chillTicks = Math.max(this.state.chillTicks, ticks);
    this.applySlow(0.5, Math.max(this.slowTicks, ticks));
  }

  /** Sis: this monster's swings and shots go wide while the count runs. */
  applyBlind(ticks: number): void {
    this.state.blindTicks = Math.max(this.state.blindTicks ?? 0, ticks);
  }

  isBlinded(): boolean {
    return (this.state.blindTicks ?? 0) > 0;
  }

  /** Forget one player entirely (Sis Bombası). */
  dropThreat(playerId: string): void {
    this.threat.delete(playerId);
  }

  /**
   * [spacing] Keep out of the heroes' bodies: a monster closer than its own
   * radius plus the hero's body is eased back out (budgeted per tick). They used
   * to stand inside the hero, and a crowd hid the figure, its swing and its
   * skills. Melee reach (≥1.2 tiles) is far beyond this, so no attack is lost.
   */
  private standOffHeroes(players: ReadonlyArray<{ position: Vec2; alive: boolean }>, tiles: TileType[][]): void {
    const minD = PLAYER_BODY_RADIUS + this.radius * HERO_STANDOFF.radiusShare;
    let fx = 0;
    let fy = 0;
    for (let i = 0; i < players.length; i++) {
      const p = players[i];
      if (!p.alive) continue;
      const dx = this.state.position.x - p.position.x;
      const dy = this.state.position.y - p.position.y;
      const d2 = dx * dx + dy * dy;
      if (d2 >= minD * minD) continue;
      if (d2 < 1e-6) { fx += minD; continue; }
      const d = Math.sqrt(d2);
      const k = (minD - d) / d;
      fx += dx * k;
      fy += dy * k;
    }
    if (fx === 0 && fy === 0) return;
    const len = Math.sqrt(fx * fx + fy * fy);
    const step = Math.min(len, HERO_STANDOFF.maxPushPerTick);
    const vx = this.state.velocity.x;
    const vy = this.state.velocity.y;
    this.tryMove((fx / len) * step, (fy / len) * step, tiles);
    this.state.velocity.x = vx;
    this.state.velocity.y = vy;
  }

  update(
    players: ReadonlyArray<{ id: string; position: Vec2; alive: boolean }>,
    tiles: TileType[][],
  ): { targetId: string; damage: number } | null {
    if ((this.state.blindTicks ?? 0) > 0) this.state.blindTicks = (this.state.blindTicks ?? 0) - 1;
    const rootTicks = this.state.rootTicks ?? 0;
    if (rootTicks <= 0) {
      const res = this.step(players, tiles);
      if (this.nav && this.state.alive && this.state.attackPhase === 'idle' && !this.pendingAoe && !this.hidden && !this.isBoss()) {
        this.nav.separate(this, tiles);
        this.standOffHeroes(players, tiles); // [spacing]
      }
      return res;
    }
    // Rooted: run the AI as usual (it may still attack), then put it back.
    this.state.rootTicks = rootTicks - 1;
    const x = this.state.position.x;
    const y = this.state.position.y;
    const result = this.step(players, tiles);
    this.state.position.x = x;
    this.state.position.y = y;
    this.state.velocity.x = 0;
    this.state.velocity.y = 0;
    return result;
  }

  private step(
    players: ReadonlyArray<{ id: string; position: Vec2; alive: boolean }>,
    tiles: TileType[][],
  ): { targetId: string; damage: number } | null {
    if (!this.state.alive) return null;
    if (this.provokedTicks > 0) {
      this.provokedTicks -= 1;
      for (let i = 0; i < this.provokerTicks.length; i++) {
        if (this.provokerTicks[i] > 0 && --this.provokerTicks[i] === 0) this.provokerIds[i] = null;
      }
    }

    // Yavaşlama efekti tick
    if (this.slowTicks > 0) {
      this.slowTicks--;
      if (this.slowTicks <= 0) {
        this.slowMultiplier = 1;
      }
    }

    // Elemental status effect ticks
    if (this.state.burnTicks > 0) this.state.burnTicks--;
    if (this.bleedTicks > 0) {
      this.bleedTicks--;
      if (this.bleedTicks === 0) this.bleedDamage = 0;
    }
    const bossBody = this.monsterType.startsWith('boss_');
    // The phase-change beat runs on the clock, whatever else holds the boss.
    if (this.phaseShiftTicks > 0) this.phaseShiftTicks -= 1;
    if (bossBody && this.bossFreezeGuard > 0 && --this.bossFreezeGuard === 0) this.bossFreezeHeld = 0;
    if (this.state.freezeTicks > 0) {
      this.state.freezeTicks--;
      // Freeze = full stop; skip AI entirely. A boss is held only so long, then
      // shrugs the ice off for a while (the ice stays for Kırılma): chained
      // burn + ice used to hold a boss still for most of a party fight.
      if (!bossBody || this.bossFreezeGuard <= 0) {
        if (bossBody && ++this.bossFreezeHeld >= BOSS_FREEZE_HOLD_TICKS) this.bossFreezeGuard = BOSS_FREEZE_GUARD_TICKS;
        this.state.velocity.x = 0;
        this.state.velocity.y = 0;
        return null;
      }
    }
    if (this.state.poisonTicks > 0) this.state.poisonTicks--;
    if (this.state.chillTicks > 0) this.state.chillTicks--;
    if (this.wardTicks > 0) this.wardTicks--;
    if (this.empowerTicks > 0) this.empowerTicks--;

    // Hit-stop: freeze AI briefly for combat weight. A boss only shows it: a
    // party that hits every few ticks used to hold its AI still for most of the
    // fight (no swings, no signatures) — a boss stops only for its own windows
    // (Yorgunluk, Kırılma, faz geçişi), never for being hit. Below
    // BOSS_TUNING.hitStopFreeFloor a party boss (the floor-2 Bekçi) still pauses:
    // a low-level party learns the fight there.
    if (this.state.hitStopTicks > 0) {
      this.state.hitStopTicks--;
      if (!bossBody || (!this.soloBoss && this.spawnFloor < BOSS_TUNING.hitStopFreeFloor)) {
        this.state.velocity.x = 0;
        this.state.velocity.y = 0;
        return null;
      }
    }

    // Knockback integration
    if (this.state.knockbackTicks > 0) {
      this.state.knockbackTicks--;
      const kbStep = 1 / TICK_RATE;
      const newX = this.state.position.x + this.state.knockbackVx * kbStep;
      const newY = this.state.position.y + this.state.knockbackVy * kbStep;
      if (!this.collidesWithWall(newX, this.state.position.y, tiles)) {
        this.state.position.x = newX;
      } else {
        this.state.knockbackVx = 0;
      }
      if (!this.collidesWithWall(this.state.position.x, newY, tiles)) {
        this.state.position.y = newY;
      } else {
        this.state.knockbackVy = 0;
      }
      this.state.knockbackVx *= MON_KNOCKBACK_DECAY;
      this.state.knockbackVy *= MON_KNOCKBACK_DECAY;
      if (Math.abs(this.state.knockbackVx) < MON_KNOCKBACK_MIN) this.state.knockbackVx = 0;
      if (Math.abs(this.state.knockbackVy) < MON_KNOCKBACK_MIN) this.state.knockbackVy = 0;
      if (this.state.knockbackTicks === 0) {
        this.state.knockbackVx = 0;
        this.state.knockbackVy = 0;
      }
      // During knockback, skip AI (a boss slides the short push and keeps acting).
      if (!bossBody) return null;
    }

    this.shouldSummon = false;
    this.pendingProjectile = null;
    this.webTarget = null;
    this.poisonAuraTargets = [];
    this.aoeHits = [];
    this.stunTargets = [];
    if (this.dangerRequests.length > 0) this.dangerRequests = [];
    if (this.summonRequests.length > 0) this.summonRequests = [];
    if (this.manaDrains.length > 0) this.manaDrains = [];
    if (this.allyHeals.length > 0) this.allyHeals = [];
    if (this.hookPulls.length > 0) this.hookPulls = [];
    // Boss phase from health — before an attack in flight can return early.
    if (this.isBoss()) bossPhaseUpdate(this);
    // [boss-poise] Punish windows; a reeling boss's clocks stand still.
    if (this.isBoss()) bossPoiseTick(this, this.poise ??= createBossPoise(this), players);

    // Ability cooldowns tick every frame, including while an attack is in flight.
    // They used to live inside each AI function, which the attack state machine now
    // short-circuits — so boss slams and summons would have almost never come up.
    if (!(this.poise && this.state.staggerTicks > 0)) this.tickAbilityCooldowns();
    this.threatDecayCounter += 1;
    if (this.threat.size > 0 && this.threatDecayCounter >= THREAT_DECAY_INTERVAL) {
      this.threatDecayCounter = 0;
      this.decayThreat();
    }

    if (this.attackCooldown > 0) {
      this.attackCooldown -= 1;
    }

    // Stagger — interrupted mid-windup, briefly helpless.
    if (this.state.staggerTicks > 0) {
      this.state.staggerTicks -= 1;
      this.state.velocity.x = 0;
      this.state.velocity.y = 0;
      return null;
    }

    // Yakın Nabız (BOSS_TUNING.hug*): counts mid-swing and mid-cast too, so it runs
    // before the attack-in-flight returns below (stagger windows stay safe).
    if (!this.hidden && this.phaseShiftTicks <= 0 && this.state.targetPlayerId !== null && this.monsterType.startsWith('boss_')) hugPulse(this, players);

    // A telegraphed area attack also commits the monster — it plants and casts.
    if (this.pendingAoe) {
      this.state.velocity.x = 0;
      this.state.velocity.y = 0;
      resolvePendingAoe(this, players);
      // The bomber IS the bomb: once its telegraphed blast resolves it is gone.
      // Killing it during the fuse is the counterplay — a dead bomber never
      // reaches this line.
      if (!this.pendingAoe && this.monsterType === 'bomber') {
        this.selfDestructed = true;
        this.state.hp = 0;
        this.state.alive = false;
      }
      return null;
    }

    // An attack in flight owns the monster completely: no chasing, no wandering.
    // That commitment is what makes the windup readable — a monster that kept
    // closing distance while winding up would be impossible to react to.
    if (this.state.attackPhase !== 'idle') {
      this.state.velocity.x = 0;
      this.state.velocity.y = 0;
      const result = advanceAttack(this, players);
      if (result && RANGED_MONSTERS.has(this.monsterType)) {
        // Ranged types fire a projectile instead of landing a contact hit.
        this.pendingProjectile = {
          dirX: this.state.telegraphDirX,
          dirY: this.state.telegraphDirY,
          damage: result.damage,
        };
        return null;
      }
      return result;
    }

    const nearest = this.findNearestPlayer(players);

    // Leash: with nobody in aggro range and the monster dragged far from where it
    // spawned, walk back instead of idling wherever the last chase ended.
    const busy = this.castTicks > 0 || this.hidden || this.channeling || this.abilityTicks > 0;
    if (!busy && !this.monsterType.startsWith('boss_') && (!nearest || nearest.distance > DETECTION_RANGE)) {
      const hdx = this.spawnPosition.x - this.state.position.x;
      const hdy = this.spawnPosition.y - this.state.position.y;
      if (hdx * hdx + hdy * hdy > LEASH_RANGE_SQ) {
        this.aiState = 'idle';
        this.state.targetPlayerId = null;
        // A wraith drifts through walls while it wanders, so it has to come home
        // the same way: walking, it stays stuck inside the rock it stopped in and
        // its room can never be cleared.
        if (this.monsterType === 'wraith') {
          moveTowardIgnoreWalls(this, this.spawnPosition, MONSTER_STATS.wraith.speed * 0.8);
        } else {
          this.moveToward(this.spawnPosition, MONSTER_STATS[this.monsterType].speed * 0.8, tiles);
        }
        return null;
      }
    }

    if (!busy && nearest && this.navOverride(nearest, tiles)) return null;
    if (this.state.isElite && this.updateEliteTraits(nearest, tiles)) return null;
    // Boss phase change: the roar beat. It plants, the arena reacts.
    if (this.phaseShiftTicks > 0) {
      this.state.velocity.x = 0;
      this.state.velocity.y = 0;
      return null;
    }
    const result = this.runAI(nearest, players, tiles);
    if (nearest && !this.hidden && this.monsterType.startsWith('boss_')) {
      bossSignature(this, nearest, players, tiles);
      bossPressure(this, players, tiles);
    }
    if (this.abyssal && this.abyssCd <= 0 && nearest) {
      this.abyssCd = BOSS_TUNING.abyssRiftCooldown;
      abyssRifts(this, tiles);
    }
    return result;
  }

  private runAI(
    nearest: { id: string; position: Vec2; distance: number } | null,
    players: ReadonlyArray<{ id: string; position: Vec2; alive: boolean }>,
    tiles: TileType[][],
  ): { targetId: string; damage: number } | null {
    switch (this.monsterType) {
      case 'slime':
        return updateSlime(this, nearest, tiles);
      case 'skeleton':
        return updateSkeleton(this, nearest, tiles);
      case 'bat':
        return updateBat(this, nearest, tiles);
      case 'goblin':
        return updateGoblin(this, nearest, tiles);
      case 'rat':
        return updateRat(this, nearest, tiles);
      case 'spider':
        return updateSpider(this, nearest, players, tiles);
      case 'wraith':
        return updateWraith(this, nearest, tiles);
      case 'mushroom':
        return updateMushroom(this, nearest, players, tiles);
      case 'gargoyle':
        return updateRangedCaster(this, nearest, tiles);
      case 'dark_knight':
        return updateHeavyMelee(this, nearest, tiles);
      case 'phantom':
        return updateRangedCaster(this, nearest, tiles);
      case 'lava_slime':
        return updateLavaSlime(this, nearest, tiles);
      case 'bomber':
        return updateBomber(this, nearest, tiles);
      case 'bone_mage':
        return updateBoneMage(this, nearest, tiles);
      case 'shield_bearer':
        return updateShieldBearer(this, nearest, tiles);
      case 'frost_spirit':
        return updateFrostSpirit(this, nearest, tiles);
      case 'fire_imp':
        return updateFireImp(this, nearest, tiles);
      case 'boss_spider_queen':
        return updateBossSpiderQueen(this, nearest, players, tiles);
      case 'boss_demon':
        return updateBossDemon(this, nearest, tiles, players);
      case 'plague_zombie':
      case 'chaos_spawn':
      case 'mimic':
        return updateBruiser(this, nearest, tiles);
      case 'chaos_mite':
        return updateRat(this, nearest, tiles);
      case 'ghoul':
        return updateGhoul(this, nearest, players, tiles);
      case 'cursed_skull':
        return updateCursedSkull(this, nearest, tiles);
      case 'minotaur':
        return updateMinotaur(this, nearest, players, tiles);
      case 'deep_ranger':
        return updateDeepRanger(this, nearest, tiles);
      case 'naga':
        return updateNaga(this, nearest, tiles);
      case 'cultist':
        return updateCultist(this, nearest, tiles);
      case 'evoker':
        return updateEvoker(this, nearest, players, tiles);
      case 'void_leech':
        return updateVoidLeech(this, nearest, players, tiles);
      case 'grave_hound':
        return updateGraveHound(this, nearest, players, tiles);
      case 'dark_nun':
        return updateDarkNun(this, nearest, tiles);
      case 'chain_jailer':
        return updateChainJailer(this, nearest, players, tiles);
      case 'goblin_bombardier':
        return updateGoblinBombardier(this, nearest, players, tiles);
      case 'deep_spawner':
        return updateDeepSpawner(this, nearest, tiles);
      case 'rift_assassin':
        return updateRiftAssassin(this, nearest, players, tiles);
      case 'crystal_golem':
        return updateCrystalGolem(this, nearest, tiles);
      case 'heresiarch':
        return updateHeresiarch(this, nearest, players, tiles);
      case 'ember_elemental':
        return updateEmberElemental(this, nearest, tiles);
      case 'star_wisp':
        return updateStarWisp(this, nearest, players, tiles);
      case 'throne_guard':
        return updateThroneGuard(this, nearest, players, tiles);
      case 'boss_goblin_king':
        return updateBossGoblinKing(this, nearest, players, tiles);
      case 'boss_hag':
        return updateBossHag(this, nearest, players, tiles);
      case 'boss_spriggan':
        return updateBossSpriggan(this, nearest, players, tiles);
      case 'boss_cinder_dragon':
        return updateBossCinderDragon(this, nearest, players, tiles);
      case 'boss_forge_guardian':
        return updateBossForgeGuardian(this, nearest, players, tiles);
      case 'boss_stone_warden':
        return updateBossStoneWarden(this, nearest, players, tiles);
      case 'boss_flame_knight':
        return updateBossFlameKnight(this, nearest, players, tiles);
      default:
        return null;
    }
  }

  // Reusable result object for findNearestPlayer — avoids allocation per tick per monster
  private _nearestResult: { id: string; position: Vec2; distance: number } = { id: '', position: { x: 0, y: 0 }, distance: 0 };

  /**
   * Pick a target by threat, falling back to proximity.
   *
   * Every monster used to lock onto whoever was geometrically nearest, with no
   * threat table anywhere in the game. That made tanking structurally impossible:
   * a warrior could not pull anything off a squishy teammate no matter what they
   * did, so the class's whole role was decorative in co-op.
   *
   * Threat accrues from damage dealt and decays over time, and is scaled to
   * distance so a high-threat player who has run away still eventually loses the
   * monster. Below the threshold this behaves exactly as before.
   */
  private findNearestPlayer(
    players: ReadonlyArray<{ id: string; position: Vec2; alive: boolean }>,
  ): { id: string; position: Vec2; distance: number } | null {
    let bestScore = -Infinity;
    let bestPlayer: typeof players[number] | null = null;
    let bestDistSq = Infinity;

    for (const player of players) {
      if (!player.alive) continue;
      const dx = player.position.x - this.state.position.x;
      const dy = player.position.y - this.state.position.y;
      const distSq = dx * dx + dy * dy;

      // Proximity score: nearer is better. Threat adds on top, but is damped by
      // distance so it cannot hold aggro across the whole floor.
      const threat = this.threat.get(player.id) ?? 0;
      const dist = Math.sqrt(distSq);
      const score = -dist + (threat * THREAT_PULL) / (1 + dist * THREAT_FALLOFF);

      if (score > bestScore) {
        bestScore = score;
        bestPlayer = player;
        bestDistSq = distSq;
      }
    }

    if (!bestPlayer) return null;

    // Single sqrt only for the result
    const r = this._nearestResult;
    r.id = bestPlayer.id;
    r.position = bestPlayer.position;
    r.distance = Math.sqrt(bestDistSq);
    // Aggro hysteresis for melee chasers with a route (MonsterNav): stepping
    // behind a wall, or the detour round a pillar stretching the straight-line
    // distance past detection, no longer makes a chasing monster forget you.
    if (this.nav && r.distance > DETECTION_RANGE && r.distance < DETECTION_RANGE * CHASE_MEMORY_MULT
      && this.state.targetPlayerId === r.id && this.usesSurroundSlot()) {
      r.distance = DETECTION_RANGE;
    }
    // [threshold] Provoked: an attacker beyond detection range is still a target.
    if (this.provokedTicks > 0 && r.distance > DETECTION_RANGE) r.distance = DETECTION_RANGE;
    return r;
  }

  // Obstacle avoidance. Rooms now contain pillars and low walls, so "walk
  // straight at the target" is no longer enough: a monster directly behind a
  // pillar was pulled back onto the same line by its own chase vector. When it
  // is blocked and has stopped closing the distance it commits to walking
  // round one side for a short while instead of jittering in place.
  private wallStuckTicks = 0;
  private wallSlideDir = 0; // -1 or 1 for perpendicular slide direction
  private detourTicks = 0;
  private lastChaseDist = 0;
  /** [spacing-dance] Side the monster circles to (-1 / 1) and ticks until it may switch. */
  private strafeDir = 0;
  private strafeTicks = 0;

  /** Yakın dövüşçü mü (kuşatma yuvası alır)? */
  usesSurroundSlot(): boolean {
    if (this.hidden || this.isBoss() || this.radius > 0.7) return false;
    if (RANGED_MONSTERS.has(this.monsterType)) return false;
    const role = MONSTER_ROLE[this.monsterType];
    return role === 'front' || role === 'swarm';
  }

  /** Ayrışmada kütle: büyük gövde küçüğü iter; boss kımıldamaz. */
  separationMass(): number {
    if (this.isBoss()) return 1000;
    return this.radius * this.radius * (this.state.isElite ? 1.6 : 1);
  }

  /** Gövde genişliğinde görüş hattı, hedef başına 3 tick önbellekli. */
  private losTo(target: Vec2): boolean {
    const nav = this.nav;
    if (!nav) return true;
    if (this.navLosTarget !== target || nav.tick - this.navLosTick >= 3) {
      this.navLosTarget = target;
      this.navLosTick = nav.tick;
      this.navLos = nav.clearPath(this.state.position.x, this.state.position.y, target.x, target.y, this.radius * 0.9);
    }
    return this.navLos;
  }

  /**
   * Taktik geçersiz kılmalar, türün YZ'sinden önce: korkak kaçışı ve görüşü
   * kapalı menzillinin yer değiştirmesi. true → bu tick YZ çalışmaz.
   */
  private navOverride(nearest: { id: string; position: Vec2; distance: number }, tiles: TileType[][]): boolean {
    const nav = this.nav;
    if (!nav || this.isBoss()) return false;
    const stats = MONSTER_STATS[this.monsterType];
    const fleeAt = MONSTER_FLEE_HP[this.monsterType];
    if (fleeAt !== undefined && this.fleeTicksLeft > 0 && !this.state.isElite && !this.isChampion()
      && this.state.hp < this.state.maxHp * fleeAt && nearest.distance < FLEE_TUNING.triggerRange) {
      if (nav.step(this.state.position.x, this.state.position.y, nearest.position, this.navPoint, true)) {
        this.fleeTicksLeft -= 1;
        this.aiState = 'retreat';
        this.state.targetPlayerId = nearest.id;
        this.moveRaw(this.navPoint, stats.speed * FLEE_TUNING.speedMult, tiles, true);
        return true;
      }
      this.fleeTicksLeft = 0; // cornered: turn and fight
    }
    if (RANGED_MONSTERS.has(this.monsterType) && nearest.distance <= ATTACK_PROFILES[this.monsterType].range + 1
      && !this.losTo(nearest.position)
      && nav.step(this.state.position.x, this.state.position.y, nearest.position, this.navPoint)) {
      // A wall between caster and target: walk round it for a clear shot
      // instead of firing bolts into the stone.
      this.aiState = 'chase';
      this.state.targetPlayerId = nearest.id;
      this.moveRaw(this.navPoint, stats.speed * 0.9, tiles, true);
      return true;
    }
    return false;
  }

  /**
   * Hedefe yürü. Hedef bir oyuncuysa yön bulucu devrede: görüş kapalıysa akış
   * alanının sıradaki karosu, açıksa ve yakınsa kuşatma yuvası.
   */
  moveToward(target: Vec2, speed: number, tiles: TileType[][]): void {
    const nav = this.nav;
    if (nav && !this.isBoss() && this.radius <= 0.7) {
      const fieldId = nav.fieldIdFor(target);
      if (fieldId !== null) {
        if (!this.losTo(target)) {
          if (nav.step(this.state.position.x, this.state.position.y, target, this.navPoint)) {
            this.moveRaw(this.navPoint, speed, tiles, true);
            this.updateFacing(target.x - this.state.position.x, target.y - this.state.position.y);
            return;
          }
        } else if (this.spacingStep(target, speed, tiles)) {
          return;
        } else if (this.navSlotTick >= 0 && this.navSlotId === fieldId && nav.tick - this.navSlotTick <= 8) {
          const dx = target.x - this.state.position.x;
          const dy = target.y - this.state.position.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < 4.5 * 4.5 && d2 > 0.5 * 0.5) {
            const ring = SURROUND_RING;
            const sx = target.x + this.navSlotX * ring;
            const sy = target.y + this.navSlotY * ring;
            if (this.canStandAt(sx, sy, tiles)) {
              this.navPoint.x = sx;
              this.navPoint.y = sy;
              this.moveRaw(this.navPoint, speed, tiles, true);
              this.updateFacing(dx, dy);
              return;
            }
          }
        }
      }
    }
    this.moveRaw(target, speed, tiles, false);
  }

  /**
   * [spacing-dance] While the attack cools down, circle the target just outside
   * reach instead of pressing into it; head back in time for the next swing.
   * True when it moved this tick.
   */
  private spacingStep(target: Vec2, speed: number, tiles: TileType[][]): boolean {
    if (!SPACING_MONSTERS.has(this.monsterType) || this.state.attackPhase !== 'idle' || this.attackCooldown <= 0) return false;
    const range = ATTACK_PROFILES[this.monsterType].range;
    const dx = this.state.position.x - target.x;
    const dy = this.state.position.y - target.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d > range + SPACING_TUNING.engageRange || d < 0.05) return false;
    // Ticks it needs to step back in: leave early enough not to lose the swing.
    const perTick = Math.max(0.01, (speed * this.slowMultiplier) / TICK_RATE);
    const lead = Math.ceil(Math.max(0, d - range * 0.85) / perTick) + SPACING_TUNING.returnLead;
    if (this.attackCooldown <= lead) return false;
    // No Math.random here: the seeded checks share one dice stream; the side comes from the id.
    if (this.strafeDir === 0) {
      const id = this.state.id;
      this.strafeDir = (id.charCodeAt(id.length - 1) & 1) ? 1 : -1;
    }
    if (--this.strafeTicks <= 0) {
      this.strafeTicks = SPACING_TUNING.flipTicks + ((this.state.id.charCodeAt(0) * 7 + this.attackCooldown * 13) % SPACING_TUNING.flipTicks);
      this.strafeDir = -this.strafeDir;
    }
    // Keep the current distance (a sidestep, not a retreat), pushed just inside the dance band.
    const want = Math.min(range + SPACING_TUNING.gap, Math.max(range * 0.85, d));
    let a = Math.atan2(dy, dx) + this.strafeDir * SPACING_TUNING.strafeRad;
    const nav = this.nav;
    if (nav && this.navSlotTick >= 0 && nav.tick - this.navSlotTick <= 8 && this.navSlotN >= 2) {
      // In a pack: sway round its own ring slot, never into the neighbour's.
      const slotA = Math.atan2(this.navSlotY, this.navSlotX);
      const amp = Math.min(SPACING_TUNING.packSway, (Math.PI * 2 / this.navSlotN) * 0.3);
      a = slotA + this.strafeDir * amp;
    }
    const px = target.x + Math.cos(a) * want;
    const py = target.y + Math.sin(a) * want;
    if (!this.canStandAt(px, py, tiles)) {
      this.strafeDir = -this.strafeDir; // a wall that way: circle the other way next tick
      return false;
    }
    this.navPoint.x = px;
    this.navPoint.y = py;
    this.moveRaw(this.navPoint, speed * SPACING_TUNING.speedMult, tiles, true);
    this.updateFacing(-dx, -dy);
    this.aiState = 'chase';
    return true;
  }

  private moveRaw(target: Vec2, speed: number, tiles: TileType[][], guided: boolean): void {
    const dx = target.x - this.state.position.x;
    const dy = target.y - this.state.position.y;
    const dist = Math.sqrt(dx * dx + dy * dy);

    if (dist < 0.01) return;

    const effectiveSpeed = speed * this.slowMultiplier * this.floorSpeedMultiplier
      * (this.empowerTicks > 0 ? MONSTER_BEHAVIOR.cursed_skull.empowerSpeedMult : 1);
    const step = effectiveSpeed / TICK_RATE;
    const ndx = dx / dist;
    const ndy = dy / dist;

    const prevX = this.state.position.x;
    const prevY = this.state.position.y;

    if (this.detourTicks > 0 && !guided) {
      this.detourTicks--;
      // Sideways along the obstacle, with a little forward pressure so the
      // monster hugs it and turns the corner as soon as there is one.
      const sx = -ndy * this.wallSlideDir;
      const sy = ndx * this.wallSlideDir;
      this.tryMove(sx * step, sy * step, tiles);
      const slid = Math.abs(this.state.position.x - prevX) + Math.abs(this.state.position.y - prevY);
      if (slid < step * 0.3) {
        // Ran into a wall on this side: try the other one.
        this.wallSlideDir = -this.wallSlideDir;
      }
      // The way ahead is open again — back to the direct chase.
      const probe = Math.max(0.6, this.radius + 0.3);
      if (!this.collidesWithWall(this.state.position.x + ndx * probe, this.state.position.y + ndy * probe, tiles)) {
        this.tryMove(ndx * step * 0.6, ndy * step * 0.6, tiles);
        if (this.detourTicks > 6) this.detourTicks = 6;
      }
      this.lastChaseDist = dist;
      this.updateFacing(dx, dy);
      return;
    }

    this.tryMove(ndx * step, ndy * step, tiles);
    if (guided) {
      // A fat body clips the corner it is routing round: spend the blocked part
      // of the step sliding along the free axis toward the waypoint.
      const moved = Math.abs(this.state.position.x - prevX) + Math.abs(this.state.position.y - prevY);
      if (moved < step * 0.5) {
        const left = step - moved;
        const rx = target.x - this.state.position.x;
        const ry = target.y - this.state.position.y;
        if (Math.abs(this.state.position.x - prevX) < 0.001 && Math.abs(ry) > 0.01) this.tryMove(0, Math.sign(ry) * Math.min(left, Math.abs(ry) + 0.05), tiles);
        else if (Math.abs(this.state.position.y - prevY) < 0.001 && Math.abs(rx) > 0.01) this.tryMove(Math.sign(rx) * Math.min(left, Math.abs(rx) + 0.05), 0, tiles);
      }
    }

    const movedX = Math.abs(this.state.position.x - prevX) > 0.001;
    const movedY = Math.abs(this.state.position.y - prevY) > 0.001;
    const blocked = (!movedX && Math.abs(ndx) > 0.15) || (!movedY && Math.abs(ndy) > 0.15);
    const closing = dist < this.lastChaseDist - step * 0.25;
    this.lastChaseDist = dist;

    if (guided) {
      // The flow field already routes round obstacles; no blind detour on top.
      this.wallStuckTicks = 0;
      this.detourTicks = 0;
    } else if (blocked && !closing) {
      this.wallStuckTicks++;
      if (this.wallStuckTicks > 3) {
        // Go round the side the target is already leaning toward; if it is dead
        // ahead, pick one at random.
        const lean = movedX ? Math.sign(-ndy * (this.state.position.x - prevX)) : movedY ? Math.sign(ndx * (this.state.position.y - prevY)) : 0;
        this.wallSlideDir = lean !== 0 ? lean : Math.random() < 0.5 ? 1 : -1;
        this.detourTicks = 70;
        this.wallStuckTicks = 0;
      }
    } else {
      this.wallStuckTicks = 0;
    }

    this.updateFacing(dx, dy);
  }

  tryMove(vx: number, vy: number, tiles: TileType[][]): void {
    const newX = this.state.position.x + vx;
    const newY = this.state.position.y + vy;

    if (!this.collidesWithWall(newX, this.state.position.y, tiles)) {
      this.state.position.x = newX;
      this.state.velocity.x = vx;
    } else {
      this.state.velocity.x = 0;
    }

    if (!this.collidesWithWall(this.state.position.x, newY, tiles)) {
      this.state.position.y = newY;
      this.state.velocity.y = vy;
    } else {
      this.state.velocity.y = 0;
    }
  }

  private collidesWithWall(x: number, y: number, tiles: TileType[][]): boolean {
    const r = this.radius;
    const h = tiles.length;
    const w = tiles[0]?.length ?? 0;

    // Check 4 corners inline — no array/object allocation per call
    const x0 = Math.floor(x - r);
    const y0 = Math.floor(y - r);
    const x1 = Math.floor(x + r);
    const y1 = Math.floor(y + r);

    if (x0 < 0 || y0 < 0 || x1 >= w || y1 >= h) return true;

    // door_locked seals the arena for monsters only. Players pass freely so a
    // teammate is never shut out of a fight and retreat stays possible — the
    // point of the lock is to stop enemies leaking into corridors, not to trap
    // the party.
    //
    // Every tile under the body is checked, not just the four corners: a large
    // monster's box is wider than a tile, and a one-tile pillar could sit
    // between its corners unnoticed.
    for (let ty = y0; ty <= y1; ty++) {
      const row = tiles[ty];
      for (let tx = x0; tx <= x1; tx++) {
        const t = row[tx];
        if (t === 'wall' || t === 'void' || t === 'door_locked' || t === 'door_sealed') return true;
      }
    }

    return false;
  }

  updateFacing(dx: number, dy: number): void {
    // The shield bearer's facing is its slowly-turning faceAngle, not wherever it
    // happens to be walking — otherwise the shield would snap to any flanker.
    if (this.monsterType === 'shield_bearer') return;
    if (Math.abs(dx) > Math.abs(dy)) {
      this.state.facing = dx > 0 ? 'right' : 'left';
    } else {
      this.state.facing = dy > 0 ? 'down' : 'up';
    }
  }

  /** Returns true if the wraith is currently phased (invulnerable). */
  isPhased(): boolean {
    if (this.hidden) return true;
    return (this.monsterType === 'wraith' || this.monsterType === 'fire_imp' || this.monsterType === 'boss_hag'
      || this.monsterType === 'rift_assassin')
      && this.phaseActive;
  }

  /** Outgoing damage multiplier from temporary buffs (cursed skull aura). */
  damageOutMult(): number {
    return this.empowerTicks > 0 ? MONSTER_BEHAVIOR.cursed_skull.empowerAttackMult : 1;
  }

  /** A cast or channel was broken by damage: drop it and reel. */
  private breakCast(): void {
    this.castTicks = 0;
    this.castPoise = 0;
    this.castDamageTaken = 0;
    this.channeling = false;
    this.tetherPlayerId = null;
    this.state.tetherId = undefined;
    this.state.casting = false;
    this.state.telegraphKind = TELEGRAPH_NONE;
    this.state.attackProgress = 0;
    this.state.staggerTicks = STAGGER_TICKS;
    this.abilityCd = Math.max(this.abilityCd, CAST_BREAK_COOLDOWN[this.monsterType] ?? 40);
  }

  /** Is the shield bearer's shield currently between it and `from`? */
  private shieldCovers(from: Vec2): boolean {
    if (this.monsterType !== 'shield_bearer') return false;
    // Guard drops while it recovers from its own swing, and while it is reeling.
    if (this.state.attackPhase === 'recovery' || this.state.staggerTicks > 0 || this.state.freezeTicks > 0) return false;
    const dx = from.x - this.state.position.x;
    const dy = from.y - this.state.position.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist < 0.01) return false;
    const dot = (dx / dist) * Math.cos(this.faceAngle) + (dy / dist) * Math.sin(this.faceAngle);
    return dot >= Math.cos(MONSTER_BEHAVIOR.shield_bearer.blockHalfArc);
  }

  takeDamage(
    damage: number,
    severity: 'normal' | 'crit' | 'heavy' = 'normal',
    damageType: DamageType = 'physical',
    sourceId?: string,
    /**
     * `hitFrom`: where the blow came from — lets a shield bearer block it.
     * `comboMult`: the attacker's status-combo bonus (Tepkime Ustası blessing).
     */
    opts?: { hitFrom?: Vec2; comboMult?: number },
  ): number {
    this.lastCombo = null;
    this.lastBlocked = false;
    this.lastAbsorbed = false;
    if (!this.state.alive) return 0;
    if (this.pvpGuard && sourceId !== undefined && this.pvpGuard(sourceId)) return 0; // [duel]

    // Wraith is invulnerable while phased; a sealed boss room cannot be hit from outside.
    if (this.isPhased() || this.sealed) return 0;

    // Boss phase change: a roar, not a free burst window.
    if (this.phaseShiftTicks > 0) damage = Math.floor(damage * BOSS_PHASE_SHIFT_DAMAGE_TAKEN);
    // [boss-poise] Open (exhausted / poise broken): it takes more.
    if (this.poise) damage = Math.floor(damage * bossPoiseDamageMult(this.poise));

    // Stone Warden rock shield — %70 damage reduction
    if (this.shieldActive) {
      damage = Math.floor(damage * (1 - STONE_SHIELD_DR));
    }

    // Warded by a Kül Çırağı: most of the hit is wasted until the ward is cut.
    if (this.wardTicks > 0) {
      damage = Math.floor(damage * MONSTER_BEHAVIOR.cultist.wardDamageMult);
      this.lastBlocked = true;
    }

    // Shield bearer: a hit that lands on the shield is mostly wasted. Flank it,
    // or punish its recovery.
    if (opts?.hitFrom && this.shieldCovers(opts.hitFrom)) {
      damage = Math.floor(damage * MONSTER_BEHAVIOR.shield_bearer.blockedDamageMult);
      this.lastBlocked = true;
    }

    // Status combo — Kırılma: a direct physical hit on a chilled or frozen target
    // shatters the ice for bonus damage. Requires a source so DoT ticks (which
    // are typed physical) can never trigger it.
    if (damageType === 'physical' && sourceId && (this.state.freezeTicks > 0 || this.state.chillTicks > 0)) {
      let bonus = (this.state.freezeTicks > 0 ? SHATTER_FROZEN_MULT : SHATTER_CHILLED_MULT) - 1;
      bonus *= opts?.comboMult ?? 1;
      if (this.monsterType.startsWith('boss_')) bonus *= COMBO_BOSS_FACTOR;
      damage = Math.floor(damage * (1 + bonus));
      this.state.freezeTicks = 0;
      this.state.chillTicks = 0;
      this.slowTicks = 0;
      this.slowMultiplier = 1;
      this.lastCombo = 'shatter';
    }
    // Status combo — Erime: a direct fire hit on a chilled or frozen target melts
    // the ice (Büyücü: Buz Fırtınası → ateş topu). Same source rule as Kırılma.
    else if (damageType === 'fire' && sourceId && (this.state.freezeTicks > 0 || this.state.chillTicks > 0)) {
      let bonus = (this.state.freezeTicks > 0 ? MELT_FROZEN_MULT : MELT_CHILLED_MULT) - 1;
      bonus *= opts?.comboMult ?? 1;
      if (this.monsterType.startsWith('boss_')) bonus *= COMBO_BOSS_FACTOR;
      damage = Math.floor(damage * (1 + bonus));
      this.state.freezeTicks = 0;
      this.state.chillTicks = 0;
      this.slowTicks = 0;
      this.slowMultiplier = 1;
      this.lastCombo = 'melt';
    }

    // Hybrid mitigation: flat subtraction bottomed out at max(1, …) and made high
    // defense meaningless once player damage scaled. Diminishing-returns keeps
    // armour relevant at every tier without ever hard-flooring damage.
    let effectiveDamage = Math.max(1, Math.floor(damage * (DEF_K / (DEF_K + this.scaledDefense))));

    // Shielded affix: the barrier soaks damage first, and nothing gets through
    // to apply a status while it holds.
    if (this.barrierHp > 0) {
      const absorbed = Math.min(this.barrierHp, effectiveDamage);
      this.barrierHp -= absorbed;
      effectiveDamage -= absorbed;
      this.lastAbsorbed = true;
      if (this.barrierHp <= 0) {
        this.barrierHp = 0;
        this.barrierCooldown = SHIELD_BARRIER_RECHARGE_TICKS;
      }
      if (effectiveDamage <= 0) {
        this.lastCombo = null;
        return 0;
      }
    }
    this.state.hp -= effectiveDamage;
    if (this.poise) bossPoiseHit(this, this.poise, effectiveDamage, severity, !!sourceId); // [boss-poise]

    // Elemental status application. Remember who applied the DoT so its ticks can
    // be credited back — DoT kills previously passed a literal 'burning'/'poison'
    // as killerId, which resolved to no player and silently awarded zero XP.
    if (damageType === 'fire') {
      // Status combo — Patlama: fire on a poisoned target detonates the poison.
      // GameRoom resolves the blast; here the poison is consumed and flagged.
      if (this.state.poisonTicks > 0) {
        this.state.poisonTicks = 0;
        this.lastCombo = 'detonate';
      }
      this.state.burnTicks = Math.max(this.state.burnTicks, 40); // 2s burn
      if (sourceId) this.burnSourceId = sourceId;
    } else if (damageType === 'ice') {
      // Ice slows; if already burning, triggers freeze (Faz 3 elemental reaction)
      if (this.state.burnTicks > 0) {
        this.state.freezeTicks = Math.max(this.state.freezeTicks, 30); // 1.5s freeze
        this.state.burnTicks = 0;
        this.lastCombo = 'freeze';
      } else {
        this.applySlow(0.5, 40);
        this.state.chillTicks = Math.max(this.state.chillTicks, 40);
      }
    } else if (damageType === 'poison') {
      this.state.poisonTicks = Math.max(this.state.poisonTicks, 60); // 3s poison
      if (sourceId) this.poisonSourceId = sourceId;
    }

    // Poise / interrupt — enough damage during the windup cancels the attack and
    // staggers the monster. This is the reward for punishing a telegraph instead of
    // just backing away from it, and it gives melee builds a reason to trade.
    if (this.state.attackPhase === 'windup') {
      const poise = ATTACK_PROFILES[this.monsterType].poise;
      if (poise > 0) {
        this.windupDamageTaken += effectiveDamage;
        if (this.windupDamageTaken >= poise) {
          endAttack(this, ATTACK_PROFILES[this.monsterType].cooldownTicks);
          this.state.staggerTicks = STAGGER_TICKS;
        }
      }
    }

    // Breakable casts and channels (sniper's aim, cultist's ward, leech's tether).
    if ((this.castTicks > 0 || this.channeling) && this.castPoise > 0) {
      this.castDamageTaken += effectiveDamage;
      if (this.castDamageTaken >= this.castPoise) this.breakCast();
    }

    // Bone mage: enough damage during the raise cast breaks the spell.
    if (this.raiseCastTicks > 0) {
      this.windupDamageTaken += effectiveDamage;
      if (this.windupDamageTaken >= MONSTER_BEHAVIOR.bone_mage.castPoise) {
        this.raiseCastTicks = 0;
        this.windupDamageTaken = 0;
        this.raiseCooldown = Math.floor(MONSTER_BEHAVIOR.bone_mage.raiseCooldownTicks / 2);
        this.state.staggerTicks = STAGGER_TICKS;
      }
    }

    // Hit-stop by severity
    const hitStop = severity === 'heavy' ? MON_HITSTOP_HEAVY_TICKS
      : severity === 'crit' ? MON_HITSTOP_CRIT_TICKS
      : MON_HITSTOP_NORMAL_TICKS;
    if (hitStop > this.state.hitStopTicks) this.state.hitStopTicks = hitStop;

    if (this.unkillable && this.state.hp < 1) this.state.hp = 1; // [training] [duel]
    if (this.state.hp <= 0) {
      this.state.hp = 0;
      this.state.alive = false;
    }

    return effectiveDamage;
  }

  /** External knockback from a hit */
  applyKnockback(dirX: number, dirY: number, strength: number, ticks = 3): void {
    const mag = Math.sqrt(dirX * dirX + dirY * dirY);
    // A NaN direction (two bodies on the same spot, a bad source) used to
    // poison the position and crash collision; drop the push instead.
    if (!(mag >= 0.0001) || !Number.isFinite(mag) || !Number.isFinite(strength)) return;
    // Elite and bosses resist knockback
    const resist = this.state.isElite ? 0.5 : this.monsterType.startsWith('boss_') ? 0.15 : 1;
    this.state.knockbackVx = (dirX / mag) * strength * resist;
    this.state.knockbackVy = (dirY / mag) * strength * resist;
    this.state.knockbackTicks = ticks;
  }

  getState(): MonsterState {
    // Sync internal visual state flags for client rendering
    this.state.shieldActive = this.shieldActive || this.barrierHp > 0;
    this.state.phased = this.phaseActive;
    this.state.casting = this.monsterType === 'bone_mage'
      ? this.raiseCastTicks > 0
      : CAST_DRIVEN.has(this.monsterType)
        ? this.castTicks > 0 || this.channeling || this.pendingAoe !== null
        : this.webCooldown <= 0 || this.slamCooldown <= 0 || this.spinCooldown <= 0;
    this.state.enraged = this.enrageStacks > 0 || this.berserkOn
      || (this.monsterType === 'boss_forge_guardian' && this.state.hp < this.state.maxHp * FORGE_OVERHEAT_HP);
    this.state.hidden = this.hidden ? true : undefined;
    this.state.warded = this.wardTicks > 0 ? true : undefined;
    this.state.empowered = this.empowerTicks > 0 ? true : undefined;
    this.state.phaseShift = this.phaseShiftTicks > 0 ? this.phaseShiftTicks : undefined;
    this.state.desperate = this.desperate ? true : undefined;
    this.state.abyssal = this.abyssal ? true : undefined;
    return this.state;
  }
}
