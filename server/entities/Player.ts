import {
  PlayerState,
  PlayerClass,
  PlayerInput,
  Vec2,
  TileType,
  LootState,
  TalentId,
  TalentDef,
  CLASS_STATS,
  ABILITY_MAX_COOLDOWNS,
  SECONDARY_MAX_COOLDOWNS,
  SECONDARY_MANA_COSTS,
  SECONDARY_TUNING,
  PASSIVE_TUNING,
  BASIC_MANA_REFUND,
  PLAYER_SPEED,
  levelAttackMult,
  PLAYER_BODY_RADIUS,
  PLAYER_HITSTOP_TICKS,
  PLAYER_KNOCKBACK,
  SPRINT_SPEED_MULT,
  DODGE_SPEED_MULT,
  DODGE_DURATION_TICKS,
  DODGE_SPEED_CURVE,
  ATTACK_BUFFER_TICKS,
  BASIC_ATTACK_MANA,
  ABILITY_MANA_COSTS,
  DODGE_COOLDOWN_TICKS,
  DODGE_MANA_COST,
  MANA_REGEN, // [mana-regen]
  AIM_SNAP_TOLERANCE,
  TICK_RATE,
  ULTIMATE_UNLOCK_LEVEL,
  BERSERKER_RUSH,
  DEF_K,
  TALENT_TREE,
  levelFromXp,
  createBlessingMods,
  type BlessingMods,
  DEFAULT_WEAPON,
  lootWanted,
  MELEE_WEAPON_KINDS,
  resolveWeapon,
  DOWN_TUNING,
  GHOST_TUNING,
  SOLO_RESPAWN,
  bleedTicksFor,
  type DownTuning,
  type WeaponDef,
  type BuildStats,
  CHAIN_LENGTH,
  CHAIN_TUNING,
  CHAIN_FINISHERS,
  COMBO_TIERS,
  COMBO_TUNING,
  DODGE_CANCEL,
  PARRY,
  CLASS_TECH_TUNING,
  PERFECT_DODGE,
  FOCUS_FINISHER_MULT,
  SKILL_LINKS,
  comboTierOf,
  finisherFor,
  AIM_DIST_MIN,
  BLINK_MIN,
  SKILL_GEO,
} from '../../shared/types';
import { REVIVE_TUNING } from '../../shared/coop'; // [revive-key]
import { isCosmeticFor } from '../../shared/cosmetics';
import { bodyHitsWall, moveBody } from '../../shared/movement';
import { Projectile } from './Projectile';
import { buildWeaponAttack } from '../WeaponEffects';

export type ServerAbilityResult =
  | { type: 'shield_wall' }
  | { type: 'ice_storm'; position: Vec2; damage: number; radius: number }
  | { type: 'arrow_rain'; projectiles: Projectile[] }
  | { type: 'healing_wave'; position: Vec2; healAmount: number; radius: number }
  | { type: 'shadow_step'; from: Vec2; to: Vec2; damage: number; width: number }
  | { type: 'acid_flask'; position: Vec2; radius: number; splashDamage: number; tickDamage: number; durationTicks: number };

/** İkinci yetenek (sağ tık / C) sonuçları — alan/etki kısmını SkillEffects çözer. */
export type ServerSecondaryResult =
  | { type: 'ground_slam'; position: Vec2; radius: number; damage: number; stunTicks: number; threat: number }
  | { type: 'blink'; from: Vec2; to: Vec2; radius: number; tickDamage: number; durationTicks: number }
  | { type: 'snare'; position: Vec2; radius: number; triggerRadius: number; damage: number; rootTicks: number; armTicks: number; lifeTicks: number }
  | { type: 'holy_ward'; targetId: string; amount: number; ticks: number }
  | { type: 'smoke_bomb'; position: Vec2; radius: number; durationTicks: number }
  | { type: 'frost_flask'; position: Vec2; radius: number; damage: number; durationTicks: number; chillTicks: number };

export type ServerUltimateResult =
  | { type: 'berserker_rush'; slashes: Projectile[] }
  | { type: 'arcane_nova'; position: Vec2; damage: number; radius: number }
  | { type: 'piercing_volley'; projectiles: Projectile[] }
  | { type: 'divine_intervention'; healAmount: number; immunityTicks: number }
  | { type: 'blade_storm'; projectiles: Projectile[] }
  | { type: 'grand_mixture'; position: Vec2; radius: number; damage: number; healAmount: number; fuseTicks: number };

// Ultimate cost is a fraction of the class's own mana pool. A flat 60 made the
// ultimate literally uncastable for warrior (30 max mana) and archer (50 max, with
// no maxMana talent anywhere in its tree) — two of four classes could never use it.
const ULTIMATE_MANA_COST_RATIO = 0.6;
const ULTIMATE_BASE_CD_TICKS = 45 * TICK_RATE; // 45s
const IMMUNITY_TICKS_DEFAULT = 3 * TICK_RATE;

const LOOT_PICKUP_RADIUS = 0.8;
const PLAYER_RADIUS = PLAYER_BODY_RADIUS; // shared/constants.ts
/** Darbe alanı eskisi gibi (denge değişmesin); yalnız duvar gövdesi inceldi. */
const PLAYER_HURT_RADIUS = 0.4;
/** Sprint speed bonus. Trade-off: a swing stops the sprint for its length. */
// SPRINT_SPEED_MULT: shared/constants.ts (the client's prediction needs it).

// Manual aim snaps onto an enemy within this angular tolerance (radians, ~35°).

/** Extra monsters each Piercing Volley arrow passes through. */
const PIERCING_VOLLEY_PIERCE = 2;

// --- Haydut ---
/** Crit chance the rogue has before any talent. */
const ROGUE_BASE_CRIT = 0.15;
/** Fırsat Vuruşu: damage multiplier against a monster that is winding up, recovering or staggered. */
export const ROGUE_OPPORTUNITY_MULT = PASSIVE_TUNING.rogue.mult;
const SHADOW_STEP_DISTANCE = SKILL_GEO.shadowStep.distance; // [aim] shared: the preview reads it too
const SHADOW_STEP_STEP = 0.2;       // wall-march resolution
const SHADOW_STEP_WIDTH = SKILL_GEO.shadowStep.halfWidth;
const SHADOW_STEP_IFRAME_TICKS = 8; // 0.4s
/** [dash-glide] Gölge Adımı travels over this many ticks instead of landing in one (smooth, readable). */
const SHADOW_STEP_GLIDE_TICKS = 5;
/** [dash-glide] A melee swing's step into the hit, spread over ticks. */
const LUNGE_GLIDE_TICKS = 1;
/** [dash-glide] Yer Sarsıntısı'nın sıçraması bu kadar tick'te varır. */
const LEAP_GLIDE_TICKS = 3;
const BLADE_STORM_KNIVES = SKILL_GEO.bladeStorm.knives;
const BLADE_STORM_PIERCE = 2;

// --- Simyacı ---
/** How long an armed focused finisher keeps its sure crit waiting for the hit (ticks). */
const FOCUS_CRIT_HOLD_TICKS = 30;
const ACID_RADIUS = SKILL_GEO.acid.radius;
const ACID_DURATION_TICKS = 5 * TICK_RATE;
const ACID_THROW_RANGE = SKILL_GEO.acid.range;
const ACID_DEFAULT_THROW = SKILL_GEO.acid.fallback;
const BREW_RADIUS = SKILL_GEO.brewRadius;
const BREW_FUSE_TICKS = Math.round(1.2 * TICK_RATE);

// Input buffer (ATTACK_BUFFER_TICKS, shared/constants.ts): an attack pressed that many ticks before the
// cooldown ends still fires the moment it does; without it every class "eats" early presses.
/** Forward nudge on a melee swing, in tiles. Sells the weight of the hit. */
const MELEE_LUNGE = 0.12;

// Per-level gains once the talent tree (which ends at level 7) is exhausted.
const POST_CAP_HP_PER_LEVEL = 12;
const POST_CAP_ATTACK_PER_LEVEL = 3;
const POST_CAP_DEFENSE_PER_LEVEL = 2;

// Premium combat feel: shared/constants.ts → PLAYER_HITSTOP_TICKS, PLAYER_KNOCKBACK.
const KNOCKBACK_DECAY = PLAYER_KNOCKBACK.decay;
const KNOCKBACK_MIN = PLAYER_KNOCKBACK.min;

const SOLO_HP_REGEN = 0.01;
const SOLO_NO_COMBAT_THRESHOLD = 100;
const SOLO_MAX_DEATHS = 2;
const SOLO_RESPAWN_DELAY_TICKS = 3 * TICK_RATE;
/**
 * Ticks a teammate must stand over a downed player to bring them back.
 *
 * Short enough to be worth attempting mid-fight, long enough that doing it with
 * a monster still swinging is a choice rather than a free action.
 */
// [revive-key] Channel length and drain live in shared/coop.ts (REVIVE_TUNING).
const REVIVE_CHANNEL_TICKS = REVIVE_TUNING.channelTicks;
const REVIVE_DECAY_PER_TICK = REVIVE_TUNING.decayPerTick;

export type MonsterTarget = { position: Vec2; alive: boolean };

/**
 * Hamleler (shared/moves.ts) — something a move did that the room must finish:
 * slow the monsters around a perfect dodge, stun the ones a parry turned away,
 * burst a broken ward, say "İnfaz!". Player records, `server/CombatMoves.ts`
 * drains once per tick. Rare, so plain objects are fine.
 */
export type MoveEventKind = 'perfect' | 'parry' | 'execute' | 'burst' | 'ward_burst' | 'catalyst'
  /** Sınıf teknikleri (shared/moves.ts → CLASS_TECHS). */
  | 'shield_bash' | 'hit_run' | 'backstab' | 'leap_shot' | 'lance' | 'blessed' | 'frozen_acid';
export type MoveEvent = {
  kind: MoveEventKind;
  /** Whose / what it happened to (player id, or monster id for execute/burst). */
  targetId: string;
  x: number;
  y: number;
  /** ward_burst: barrier size; burst/catalyst: radius. */
  amount: number;
  /** Credit for the damage (the healer behind a ward burst); defaults to the player. */
  sourceId: string;
};

export type AuraBuffs = {
  defense: number;   // +% damage reduction
  critChance: number; // + crit chance (flat)
  hpRegenPerTick: number;
  eleDmgMult: number; // +% elemental damage multiplier
  /** Haydut aura — movement speed bonus (0.08 = +8%). Optional so older callers stay valid. */
  speedMult?: number;
  /** Simyacı aura — extra mana per tick. */
  manaRegenPerTick?: number;
};

/** Persistent between-run bonuses (src/lib/meta-progression.ts), clamped by GameRoom. */
export type MetaBonuses = {
  maxHp: number; attack: number; goldMult: number; dodgeCdrMult: number; xpMult: number;
  maxMana: number; defense: number; startGold: number; potionMult: number; critChance: number; reviveHpBonus: number;
};

const NEUTRAL_META_BONUSES: MetaBonuses = {
  maxHp: 0, attack: 0, goldMult: 1, dodgeCdrMult: 1, xpMult: 1,
  maxMana: 0, defense: 0, startGold: 0, potionMult: 1, critChance: 0, reviveHpBonus: 0,
};

export class Player {
  public state: PlayerState;
  public totalDeaths: number;
  public isSolo: boolean;
  public shieldActive: boolean;
  /** Active co-op aura buffs — recomputed per tick by GameRoom */
  public auraBuffs: AuraBuffs = { defense: 0, critChance: 0, hpRegenPerTick: 0, eleDmgMult: 0 };
  /** Run-long shrine blessing modifiers (shared/blessings.ts) — GameRoom writes, see applyBlessingMods. */
  public blessingMods: BlessingMods = createBlessingMods();
  /** Deaths a solo player may spend — set from the difficulty tier at run start. */
  public soloMaxDeaths = SOLO_MAX_DEATHS;
  /** Development only (DM_GOD): hits leave at least 1 HP. The room tops HP up
   *  once per tick, but a tick's hits together could still exceed it (floor 10). */
  public devGod = false;
  /** [duel] Can çalma çarpanı (düelloda PvP hasar çarpanıyla ölçeklenir; vuruş vekile tam düşer). */
  public lifestealScale = 1;
  /** [coop] Son nefes ayarı — sefer başında zorluktan (shared/coop.ts → DOWN_TUNING). */
  public downTuning: DownTuning = DOWN_TUNING.normal;
  /** [coop] Bu kattaki düşüş sayısı: her düşüş kanamayı kısaltır. */
  public floorDowns = 0;
  /** [coop] Kanama bitti, oyuncu ruh. */
  public ghost = false;
  /** [coop] Kalan kanama süresi (tick). */
  private bleedTicks = 0;
  /** Lifetime damage absorbed this run, for the end-of-run statistics. */
  public damageTakenTotal = 0;
  /** Attack from damage_boost pickups. Kept apart so a stat recalculation (level-up, blessing) cannot wipe it. */
  private lootAttackBonus = 0;
  // Talent sistemi — toplam birikmiş efektler
  private talentBonuses: {
    maxHp: number; maxMana: number; attack: number; defense: number; speed: number;
    lifesteal: number; manaCostReduction: number; abilityDamageBonus: number;
    shieldDmgReduction: number; thornsDamage: number;
    critChance: number; critMultiplier: number; dodgeChance: number;
    manaRegen: number; hpRegen: number;
    // Faz 3 capstone
    fireInfusion: number; iceInfusion: number; poisonInfusion: number;
    killRefund: number; auraBoost: number; ultimateCdr: number;
  };
  private respawnTimer: number;
  private spawnPosition: Vec2;
  private ticksSinceLastDamage: number;
  /** [mana-regen] Mana at the end of the last tick, and ticks since it last went down. */
  private manaSeen = 0;
  private ticksSinceManaSpend = 0;
  private abilityCooldownTicks: number;
  private ultimateCooldownTicks: number;
  private immunityTicks: number;
  private abilityActiveTicks: number;
  /** [dash-glide] Gölge Adımı in flight: ticks left and the end point. */
  private dashTicks = 0;
  private dashToX = 0;
  private dashToY = 0;
  /** Soft glide (a swing's step): walking and actions go on meanwhile. */
  private dashSoft = false;
  private dashVX = 0;
  private dashVY = 0;
  private speedBoostMultiplier: number;
  private speedBoostTicks: number;
  private slowMultiplier: number;
  private slowTicks: number;
  // --- İkinci yetenek + pasifler ---
  private skill2CooldownTicks = 0;
  /** Kutsal Kalkan: remaining absorb and its clock. */
  private barrierHp = 0;
  /** Güç Küreleri (server/PowerUpDirector.ts): Öfke ve Kritik Fırtınası. */
  public powerAttackMult = 1;
  public powerCrit = 0;
  private barrierTicks = 0;
  /** Sis Bombası: next hit is a guaranteed crit while this runs. */
  private ambushTicks = 0;
  /** Büyücü pasifi: fireballs thrown since the last empowered one. */
  private basicAttackCount = 0;
  /** [bot-tech] Büyücü: the next basic cast is Arkan Birikimi's big one. */
  arcaneBigNext(): boolean {
    return this.state.class === 'mage' && this.basicAttackCount >= PASSIVE_TUNING.mage.every - 1;
  }
  // --- Hamleler (shared/moves.ts) ---
  /** Last executed chain step (0 = no live chain). */
  private chainStep = 0;
  /** The last basic attack was a finisher: the next one waits a little longer. */
  private lastWasFinisher = false;
  /** Tick a cancel-granting action ended (dodge, Gölge Adımı); -1e9 = none. */
  private cancelTick = -1e9;
  /** Kusursuz Kaçış / Savuşturma reward: the next attack is a crit finisher. */
  private focusTicks = 0;
  /** The next rollCrit is a sure crit (the focused finisher). */
  private critPending = false;
  /** Last tick seen by tickCombo — takeDamage has no tick argument. */
  private lastTick = 0;
  /** Savaşçı: parry window left on a fresh Kalkan Duvarı. */
  private guardTicks = 0;
  private parriedThisGuard = false;
  private perfectThisDodge = false;
  /** Who cast the Kutsal Kalkan currently on this player (ward burst credit). */
  private wardSourceId = '';
  private wardAmount = 0;
  private tickNow = 0;
  /** Drained by server/CombatMoves.ts every tick. */
  public readonly moveEvents: MoveEvent[] = [];
  // --- Sınıf teknikleri (shared/moves.ts → CLASS_TECH_TUNING) ---
  /** Haydut: tick of the last landed basic hit (Vur-Kaç). */
  private lastBasicHitTick = -1e9;
  /** Haydut: last tick "Arkadan!" was said (one word per gap, not per dagger). */
  private lastBackstabLabelTick = -1e9;
  /** Büyücü: the attack about to be built is aimed at a lone target (Arkan Mızrağı). */
  private loneTarget = false;
  /** Şifacı: ticks left of Kutsanmış Oklar after Şifa Dalgası, and whether its word was said. */
  private blessedTicks = 0;
  private blessedSaid = false;
  /** Savaşçı pasifi: an ally is standing close — GameRoom refreshes this. */
  public allyNear = false;
  /** Accumulated ticks of a teammate's revive channel on this player. */
  private reviveTicks = 0;
  private poisonTicks: number;
  private attackAnimTicks: number;
  /** Ticks left on a buffered attack press (see ATTACK_BUFFER_TICKS). */
  private attackBufferTicks = 0;
  private attackBufferAim: number | undefined = undefined;
  /** [input-buffer] Ticks left on a buffered roll press. */
  private dodgeBufferTicks = 0;
  /** [input-buffer] Ticks left on buffered E / C / F presses (GameRoom retries them each tick). */
  public skillBuffer = { ability: 0, skill2: 0, ultimate: 0 };
  /** Tick the focused finisher's sure crit was armed (it lapses if the swing never lands). */
  private critPendingTick = 0;
  /**
   * Second projectile of a basic attack (Çifte Yay). processInput returns the
   * first; GameRoom drains this right after and empties it.
   */
  public readonly extraProjectiles: Projectile[] = [];
  /** [aim] Pointer distance this tick (tiles; GameRoom sets it from the input, undefined without a pointer). */
  public aimDist: number | undefined = undefined;
  /** Server tick from which the next ground-weapon swap is allowed. */
  public weaponSwapReadyTick = 0;
  // Dodge/roll state
  private dodging: boolean;
  private dodgeTicks: number;
  private dodgeCooldownTicks: number;
  private dodgeDir: Vec2;
  /** True while the player is moving with sprint held. */
  private sprinting: boolean;
  // Dükkan bonusları (kalıcı)
  private shopBonuses: { maxHp: number; maxMana: number; attack: number; defense: number; speed: number };
  /** Stat gains from levels earned after the talent tree is exhausted. */
  private postCapBonuses: { maxHp: number; attack: number; defense: number };
  /** Persistent between-run bonuses from the player's meta progression. */
  private metaBonuses: MetaBonuses;
  /**
   * Flat stats from the in-run build (relics, set bonuses, boons — shared/relics.ts).
   * Same keys as a talent's effects; merged into talentBonuses so every reader of
   * those (crit, regen, mana cost, ability bonus…) sees the build without a second path.
   * RelicEffects writes it through setBuildFlat; percentage parts go through blessingMods.
   */
  private buildFlat: BuildStats = {};

  constructor(id: string, name: string, spawnPos: Vec2) {
    this.spawnPosition = { ...spawnPos };
    this.respawnTimer = 0;
    this.totalDeaths = 0;
    this.isSolo = false;
    this.ticksSinceLastDamage = 0;
    this.shieldActive = false;
    this.abilityCooldownTicks = 0;
    this.ultimateCooldownTicks = 0;
    this.immunityTicks = 0;
    this.abilityActiveTicks = 0;
    this.speedBoostMultiplier = 1;
    this.speedBoostTicks = 0;
    this.slowMultiplier = 1;
    this.slowTicks = 0;
    this.poisonTicks = 0;
    this.attackAnimTicks = 0;
    this.dodging = false;
    this.dodgeTicks = 0;
    this.dodgeCooldownTicks = 0;
    this.dodgeDir = { x: 0, y: 1 };
    this.sprinting = false;
    this.talentBonuses = {
      maxHp: 0, maxMana: 0, attack: 0, defense: 0, speed: 0,
      lifesteal: 0, manaCostReduction: 0, abilityDamageBonus: 0,
      shieldDmgReduction: 0, thornsDamage: 0,
      critChance: 0, critMultiplier: 1.5, dodgeChance: 0,
      manaRegen: 0, hpRegen: 0,
      fireInfusion: 0, iceInfusion: 0, poisonInfusion: 0,
      killRefund: 0, auraBoost: 0, ultimateCdr: 0,
    };
    this.shopBonuses = { maxHp: 0, maxMana: 0, attack: 0, defense: 0, speed: 0 };
    this.postCapBonuses = { maxHp: 0, attack: 0, defense: 0 };
    this.metaBonuses = { ...NEUTRAL_META_BONUSES };

    this.state = {
      id,
      name,
      class: 'warrior',
      weapon: DEFAULT_WEAPON.warrior,
      position: { ...spawnPos },
      velocity: { x: 0, y: 0 },
      hp: 100,
      maxHp: 100,
      mana: 30,
      maxMana: 30,
      attack: 10,
      defense: 5,
      xp: 0,
      level: 1,
      alive: true,
      facing: 'down',
      attacking: false,
      lastAttackTime: 0,
      score: 0,
      abilityActive: false,
      abilityCooldownTicks: 0,
      speedBoosted: false,
      sprinting: false,
      totalDamageDealt: 0,
      goldCollected: 0,
      gold: 0,
      talents: [],
      talentBranch: null,
      pendingTalentChoice: false,
      dodging: false,
      dodgeCooldownTicks: 0,
      stunTicks: 0,
      shieldActive: false,
      poisoned: false,
      slowed: false,
      reviveProgress: 0,
      hitStopTicks: 0,
      knockbackVx: 0,
      knockbackVy: 0,
      knockbackTicks: 0,
      comboCount: 0,
      comboExpiry: 0,
      ultimateCooldownTicks: 0,
      ultimateReady: false,
      auraFrom: '',
    };
  }

  /** Apply knockback — external callers push the entity in a direction for N ticks */
  applyKnockback(dirX: number, dirY: number, strength: number, ticks = 4): void {
    const mag = Math.sqrt(dirX * dirX + dirY * dirY);
    // A NaN direction (two bodies on the same spot, a bad source) used to
    // poison the position and crash collision; drop the push instead.
    if (!(mag >= 0.0001) || !Number.isFinite(mag) || !Number.isFinite(strength)) return;
    this.state.knockbackVx = (dirX / mag) * strength;
    this.state.knockbackVy = (dirY / mag) * strength;
    this.state.knockbackTicks = ticks;
  }

  /** [dash-glide] Travel to (x, y) over `ticks` server ticks; walking waits meanwhile. */
  private startGlide(x: number, y: number, ticks: number, soft = false): void {
    this.dashToX = x;
    this.dashToY = y;
    this.dashVX = (x - this.state.position.x) / ticks;
    this.dashVY = (y - this.state.position.y) / ticks;
    this.dashTicks = ticks;
    this.dashSoft = soft;
    if (soft) return;
    this.state.knockbackTicks = ticks;
    this.state.knockbackVx = 0;
    this.state.knockbackVy = 0;
  }

  /** Apply hit-stop — freeze entity briefly for "weight" feel */
  applyHitStop(ticks: number): void {
    if (ticks > this.state.hitStopTicks) this.state.hitStopTicks = ticks;
  }

  /**
   * Ritim (shared/moves.ts → COMBO_TUNING): count a landed basic-attack hit.
   * Returns true when this hit is the streak's sure crit (every `critEvery`th).
   * At the top tier every hit also shaves the ultimate's cooldown.
   */
  registerComboHit(currentTick: number): boolean {
    if (currentTick > this.state.comboExpiry) {
      this.state.comboCount = 1;
    } else {
      this.state.comboCount += 1;
    }
    this.state.comboExpiry = currentTick + COMBO_TUNING.expiryTicks;
    if (comboTierOf(this.state.comboCount) >= COMBO_TIERS.length && this.ultimateCooldownTicks > 0) {
      this.ultimateCooldownTicks = Math.max(0, this.ultimateCooldownTicks - COMBO_TUNING.ultTicksPerHit);
    }
    return this.state.comboCount % COMBO_TUNING.critEvery === 0;
  }

  /** [skill] Kusursuz Kaçış / Savuşturma feed the Ritim streak instead of pausing it. */
  private bumpCombo(hits: number, currentTick: number): void {
    this.state.comboCount += hits;
    this.state.comboExpiry = Math.max(this.state.comboExpiry, currentTick + COMBO_TUNING.expiryTicks);
  }

  // --- Hamleler (shared/moves.ts) ---

  pushMoveEvent(kind: MoveEventKind, targetId: string, x: number, y: number, amount: number, sourceId?: string): void {
    // A room that never drains (a test harness) must not grow this forever.
    if (this.moveEvents.length >= 32) this.moveEvents.shift();
    this.moveEvents.push({ kind, targetId, x, y, amount, sourceId: sourceId ?? this.state.id });
  }

  /** Give back a fraction of the E skill's full cooldown (Gölge İşareti, Savuşturma). */
  refundAbilityCooldown(fraction: number): void {
    this.abilityCooldownTicks = Math.max(0, Math.floor(this.abilityCooldownTicks - ABILITY_MAX_COOLDOWNS[this.state.class] * fraction));
  }

  /** Give back a fraction of the ultimate's cooldown (a nova that touched nobody). */
  refundUltimateCooldown(fraction: number): void {
    this.ultimateCooldownTicks = Math.max(0, Math.floor(this.ultimateCooldownTicks * (1 - fraction)));
  }

  /** Read-only views for the companion AI and the checks. */
  getChainStep(): number { return this.chainStep; }
  getFocusTicks(): number { return this.focusTicks; }
  getGuardTicks(): number { return this.guardTicks; }

  /** Haydut — Vur-Kaç: a basic attack just landed (WeaponEffects.weaponPreHitMult). */
  noteBasicHit(): void { this.lastBasicHitTick = this.lastTick; }
  /** Ticks since this player's last basic hit landed (Vur-Kaç window; bots read it). */
  basicHitAge(): number { return this.lastTick - this.lastBasicHitTick; }

  /** Haydut — Arkadan Vuruş: may the word be said now? Spends the gap if so. */
  takeBackstabLabel(): boolean {
    if (this.lastTick - this.lastBackstabLabelTick < CLASS_TECH_TUNING.backstab.labelGapTicks) return false;
    this.lastBackstabLabelTick = this.lastTick;
    return true;
  }

  /**
   * Büyücü — Arkan Mızrağı: the monster the aim points at stands (nearly) alone.
   * Only a real target counts: a lance into thin air is no lance.
   */
  private aimsAtLoneTarget(monsters: MonsterTarget[], aimDir: Vec2): boolean {
    const L = CLASS_TECH_TUNING.arcaneLance;
    const range = this.getAttackRange() * 1.5;
    let target: MonsterTarget | null = null;
    let best = Infinity;
    for (const m of monsters) {
      if (!m.alive) continue;
      const dx = m.position.x - this.state.position.x;
      const dy = m.position.y - this.state.position.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d > range || d < 0.01) continue;
      if ((dx / d) * aimDir.x + (dy / d) * aimDir.y < 0.9) continue;
      if (d < best) { best = d; target = m; }
    }
    if (!target) return false;
    const r2 = L.soloRadius * L.soloRadius;
    let crowd = 0;
    for (const m of monsters) {
      if (!m.alive) continue;
      const dx = m.position.x - target.position.x;
      const dy = m.position.y - target.position.y;
      if (dx * dx + dy * dy <= r2) crowd++;
    }
    return crowd <= L.maxCrowd;
  }

  /**
   * Which chain step the next basic attack would be. A focused attack (perfect
   * dodge / parry) jumps straight to the finisher. Otherwise the chain goes on
   * if the press comes within the window after the cooldown — measured from the
   * last attack, or from a dodge / Gölge Adımı that ended after it.
   */
  private nextChainStep(currentTick: number, cooldown: number): number {
    if (this.focusTicks > 0) return CHAIN_LENGTH;
    if (this.chainStep <= 0 || this.chainStep >= CHAIN_LENGTH) return 1;
    return this.chainAlive(currentTick, cooldown) ? this.chainStep + 1 : 1;
  }

  private chainAlive(currentTick: number, cooldown: number): boolean {
    const last = this.state.lastAttackTime;
    if (this.cancelTick > last) return currentTick - this.cancelTick <= CHAIN_TUNING.windowTicks;
    return currentTick - last <= this.recoveryTicks(cooldown) + CHAIN_TUNING.windowTicks;
  }

  /** Ticks after the last attack before the next may start — a finisher recovers longer. */
  private recoveryTicks(cooldown: number): number {
    return this.lastWasFinisher ? Math.ceil(cooldown * CHAIN_TUNING.finisherRecoveryMult) : cooldown;
  }

  /** Dodge-cancel: the first attack after a dodge (or Gölge Adımı) skips the cooldown. */
  private cancelReady(currentTick: number): boolean {
    return !this.dodging && this.cancelTick > this.state.lastAttackTime
      && currentTick - this.cancelTick <= DODGE_CANCEL.attackWindowTicks;
  }

  /** Tick combo expiry (called each tick regardless of attack) */
  tickCombo(currentTick: number): void {
    this.lastTick = currentTick;
    if (this.state.comboCount > 0 && currentTick > this.state.comboExpiry) {
      this.state.comboCount = 0;
    }
  }

  getRadius(): number {
    return PLAYER_HURT_RADIUS;
  }

  /** Takla sürüyor mu (takım ayrışması taklayı itmez). */
  isDodging(): boolean {
    return this.dodging;
  }

  /**
   * [spacing] Takım arkadaşından küçük itme: eksen eksen, duvara / lava / kilitli
   * kapıya asla girmez. Niyet değil, dürtme — hız alanına dokunmaz.
   * Döner: kapalı eksenler (1 = x, 2 = y; itilmeyen eksen kapalı sayılmaz).
   */
  nudge(dx: number, dy: number, tiles: TileType[][]): number {
    let blocked = 0;
    const nx = this.state.position.x + dx;
    if (dx !== 0) {
      if (!this.collidesWithWall(nx, this.state.position.y, tiles) && !this.nudgeBlocked(nx, this.state.position.y, tiles)) {
        this.state.position.x = nx;
      } else blocked |= 1;
    }
    const ny = this.state.position.y + dy;
    if (dy !== 0) {
      if (!this.collidesWithWall(this.state.position.x, ny, tiles) && !this.nudgeBlocked(this.state.position.x, ny, tiles)) {
        this.state.position.y = ny;
      } else blocked |= 2;
    }
    return blocked;
  }

  private nudgeBlocked(x: number, y: number, tiles: TileType[][]): boolean {
    const t = tiles[Math.floor(y)]?.[Math.floor(x)];
    return t === undefined || t === 'lava' || t === 'door_locked';
  }

  /**
   * Whether a stun/root may land right now. Boss crowd control is applied by writing
   * `stunTicks` directly rather than going through takeDamage, so without this check
   * petrify and web bypassed dodge i-frames and ultimate immunity entirely.
   */
  canBeCrowdControlled(): boolean {
    return !this.dodging && this.immunityTicks <= 0;
  }

  /** Ultimate mana cost, scaled to this class's own pool. */
  private getUltimateManaCost(costReduction: number): number {
    return Math.floor(this.state.maxMana * ULTIMATE_MANA_COST_RATIO * costReduction);
  }

  /** The equipped weapon — always one of this class's (`resolveWeapon`). */
  getWeapon(): WeaponDef {
    return resolveWeapon(this.state.class, this.state.weapon);
  }

  /**
   * Equip a weapon found in the run. Returns the weapon it replaced, or null when
   * the id is unknown, belongs to another class, or is already in hand.
   */
  equipWeapon(weaponId: string): WeaponDef | null {
    const next = resolveWeapon(this.state.class, weaponId);
    if (next.id !== weaponId) return null;
    const previous = this.getWeapon();
    if (previous.id === next.id) return null;
    this.state.weapon = next.id;
    return previous;
  }

  /** Basic attack cooldown in ticks, weapon included. */
  getAttackCooldownTicks(): number {
    const ms = CLASS_STATS[this.state.class].attackCooldown * this.getWeapon().cooldownMult * this.powerAttackMult * levelAttackMult(this.state.level); // [level-rhythm]
    return Math.ceil(ms / (1000 / TICK_RATE));
  }

  /** Auto-aim / targeting reach in tiles, weapon included. */
  getAttackRange(): number {
    return CLASS_STATS[this.state.class].attackRange * this.getWeapon().rangeMult;
  }

  selectClass(playerClass: PlayerClass): void {
    this.state.class = playerClass;
    // Every run starts with the class's own weapon; nothing carries over.
    this.state.weapon = DEFAULT_WEAPON[playerClass];
    this.state.weaponBag = [];
    this.recalculateStats();
    this.state.hp = this.state.maxHp;
    this.state.mana = this.state.maxMana;
  }

  /**
   * [training] Antrenman: kahraman sıfırdan bu sınıfla kurulur (seviye 1, ustalıksız, silah
   * sınıfın ilki). Kimlik, ad, yer, bot olması ve ölümsüzlük kalır; görünüm sınıf değişince düşer.
   */
  resetHero(cls: PlayerClass): void {
    const { id, name, position, isBot, cosmetic, title, inputSeq } = this.state;
    const keep = { isSolo: this.isSolo, soloMaxDeaths: this.soloMaxDeaths, devGod: this.devGod, downTuning: this.downTuning };
    Object.assign(this, new Player(id, name, position));
    Object.assign(this, keep);
    this.state.isBot = isBot;
    this.state.title = title;
    this.state.inputSeq = inputSeq;
    this.selectClass(cls);
    this.state.cosmetic = isCosmeticFor(cosmetic, cls) ? cosmetic : undefined;
  }

  /** [training] [duel] Bütün bekleme süreleri biter (yetenek, ikinci yetenek, ulti, takla, saldırı). */
  resetCooldowns(): void {
    this.abilityCooldownTicks = 0;
    this.skill2CooldownTicks = 0;
    this.ultimateCooldownTicks = 0;
    this.dodgeCooldownTicks = 0;
    this.state.dodgeCooldownTicks = 0;
    this.state.lastAttackTime = 0;
  }

  /**
   * [duel] Raunt başı: verilen yerde ayağa kalkar, tam can ve mana, bekleme ve durumlar sıfır,
   * kısa dokunulmazlık. Ruh / kanama izi kalmaz.
   */
  duelRespawn(pos: Vec2, immunityTicks: number): void {
    this.state.alive = true;
    this.ghost = false;
    this.bleedTicks = 0;
    this.reviveTicks = 0;
    this.respawnTimer = 0;
    this.state.hp = this.state.maxHp;
    this.state.mana = this.state.maxMana;
    this.state.position = { x: pos.x, y: pos.y };
    this.spawnPosition = { x: pos.x, y: pos.y };
    this.state.velocity.x = 0;
    this.state.velocity.y = 0;
    this.state.stunTicks = 0;
    this.state.knockbackTicks = 0;
    this.slowTicks = 0;
    this.slowMultiplier = 1;
    this.poisonTicks = 0;
    this.barrierHp = 0;
    this.barrierTicks = 0;
    this.state.powers = undefined;
    this.resetCooldowns();
    this.immunityTicks = Math.max(this.immunityTicks, immunityTicks);
  }

  /** [duel] Raunt içinde düşen kahraman kaldırılamaz: soluk bir ruh gibi izler (sayaç yok). */
  duelOut(): void {
    this.bleedTicks = 0;
    this.reviveTicks = 0;
    this.respawnTimer = 0;
    this.ghost = true;
    this.state.velocity.x = 0;
    this.state.velocity.y = 0;
  }

  setSpawnPosition(pos: Vec2): void {
    this.spawnPosition = { ...pos };
  }

  /** Apply a poison stack. Purely a status marker — the damage is dealt by the source. */
  applyPoison(ticks: number): void {
    this.poisonTicks = Math.max(this.poisonTicks, ticks);
  }

  applySlow(multiplier: number, ticks: number): void {
    this.slowMultiplier = multiplier;
    this.slowTicks = ticks;
  }

  processInput(input: PlayerInput, tiles: TileType[][], currentTick: number, monsters: MonsterTarget[] = [], droughtActive = false): Projectile | null {
    this.tickNow = currentTick;
    if (this.focusTicks > 0) this.focusTicks--;
    if (this.blessedTicks > 0) this.blessedTicks--;
    if (this.guardTicks > 0) this.guardTicks--;
    // Tick down ability cooldown
    if (this.abilityCooldownTicks > 0) this.abilityCooldownTicks--;
    if (this.ultimateCooldownTicks > 0) this.ultimateCooldownTicks--;
    if (this.immunityTicks > 0) this.immunityTicks--;
    if (this.skill2CooldownTicks > 0) this.skill2CooldownTicks--;
    if (this.ambushTicks > 0) this.ambushTicks--;
    if (this.barrierTicks > 0) {
      this.barrierTicks--;
      if (this.barrierTicks <= 0) {
        this.barrierHp = 0;
        this.wardSourceId = '';
      }
    }

    // Tick down shield
    if (this.abilityActiveTicks > 0) {
      this.abilityActiveTicks--;
      if (this.abilityActiveTicks <= 0) {
        this.shieldActive = false;
      }
    }

    // Speed boost tick down
    if (this.speedBoostTicks > 0) {
      this.speedBoostTicks--;
      if (this.speedBoostTicks <= 0) {
        this.speedBoostMultiplier = 1;
      }
    }

    // Slow debuff tick down
    if (this.poisonTicks > 0) this.poisonTicks--;

    if (this.slowTicks > 0) {
      this.slowTicks--;
      if (this.slowTicks <= 0) {
        this.slowMultiplier = 1;
      }
    }

    if (!this.state.alive) {
      if (this.isSolo) {
        this.respawnTimer -= 1;
        if (this.respawnTimer <= 0) this.respawn();
      } else if (!this.ghost && this.bleedTicks > 0) {
        // [coop] Son nefes: kanal sürerken kanama durur — kurtarma yarıda kesilmez.
        if (this.reviveTicks === 0) this.bleedTicks -= 1;
        if (this.bleedTicks <= 0) this.becomeGhost();
      }
      return null;
    }

    // [input-buffer] A press made while frozen, stunned or mid-glide is remembered, not swallowed.
    if (input.attack) {
      this.attackBufferTicks = ATTACK_BUFFER_TICKS;
      this.attackBufferAim = input.aimAngle;
    }
    if (input.dodge) this.dodgeBufferTicks = ATTACK_BUFFER_TICKS + 1;
    // A focused finisher that never landed does not keep its sure crit for a later arrow.
    if (this.critPending && currentTick - this.critPendingTick > FOCUS_CRIT_HOLD_TICKS) this.critPending = false;

    // Hit-stop: skip input, tick down freeze
    if (this.state.hitStopTicks > 0) {
      this.state.hitStopTicks--;
      this.state.velocity.x = 0;
      this.state.velocity.y = 0;
      return null;
    }

    // [dash-glide] Gölge Adımı glides to its end point; walking waits. The knockback
    // counter rides along so the client's prediction holds and draws the server's path.
    if (this.dashTicks > 0 && Math.abs(this.dashToX - this.state.position.x) + Math.abs(this.dashToY - this.state.position.y) > SHADOW_STEP_DISTANCE * 2) {
      this.dashTicks = 0; // moved elsewhere meanwhile (new floor, respawn): drop the glide
    }
    if (this.dashTicks > 0) {
      const vx = this.dashVX, vy = this.dashVY;
      if (this.dashSoft) {
        // The swing's step goes on beside the walk: axis by axis, never into a wall.
        if (!this.collidesWithWall(this.state.position.x + vx, this.state.position.y, tiles)) this.state.position.x += vx;
        if (!this.collidesWithWall(this.state.position.x, this.state.position.y + vy, tiles)) this.state.position.y += vy;
      } else {
        this.state.position.x += vx;
        this.state.position.y += vy;
      }
      this.dashTicks--;
      if (!this.dashSoft) {
        this.state.velocity.x = vx;
        this.state.velocity.y = vy;
        this.state.knockbackTicks = this.dashTicks;
        this.tickCombo(currentTick);
        return null;
      }
      // A swing's step (soft): input still counts — a roll, a turn, the next swing.
    }

    // Knockback tick — apply velocity and decay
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
      this.state.knockbackVx *= KNOCKBACK_DECAY;
      this.state.knockbackVy *= KNOCKBACK_DECAY;
      if (Math.abs(this.state.knockbackVx) < KNOCKBACK_MIN) this.state.knockbackVx = 0;
      if (Math.abs(this.state.knockbackVy) < KNOCKBACK_MIN) this.state.knockbackVy = 0;
      if (this.state.knockbackTicks === 0) {
        this.state.knockbackVx = 0;
        this.state.knockbackVy = 0;
      }
    }

    // Combo timeout tick (runs every frame)
    this.tickCombo(currentTick);

    // Normalize movement
    let dx = input.dx;
    let dy = input.dy;
    const mag = Math.sqrt(dx * dx + dy * dy);
    if (mag > 1) {
      dx /= mag;
      dy /= mag;
    }

    // Sprinting requires actual movement — holding Shift while standing still
    // should not lock out attacking.
    // A swing pressed (or buffered, or still playing) while Shift is held stops the
    // sprint for it: the press used to be swallowed and the hero just ran on.
    const wantsSwing = Boolean(input.attack) || this.attackBufferTicks > 0 || this.attackAnimTicks > 0;
    this.sprinting = Boolean(input.sprint) && (Math.abs(dx) > 0.1 || Math.abs(dy) > 0.1) && !this.dodging && !wantsSwing;
    // Sent to the client: its prediction learns the walk speed from the server's
    // velocity, and with this always false it learnt a sprint as a faster walk.
    this.state.sprinting = this.sprinting;

    // Update facing
    if (Math.abs(dx) > 0.1 || Math.abs(dy) > 0.1) {
      if (Math.abs(dx) > Math.abs(dy)) {
        this.state.facing = dx > 0 ? 'right' : 'left';
      } else {
        this.state.facing = dy > 0 ? 'down' : 'up';
      }
    }

    // Stun check
    if (this.state.stunTicks > 0) {
      this.state.stunTicks--;
      this.state.velocity = { x: 0, y: 0 };
      return null;
    }

    // Dodge cooldown tick
    if (this.dodgeCooldownTicks > 0) this.dodgeCooldownTicks--;
    this.state.dodgeCooldownTicks = this.dodgeCooldownTicks;

    // Dodge initiation
    const wantsDodge = Boolean(input.dodge) || this.dodgeBufferTicks > 0;
    if (this.dodgeBufferTicks > 0) this.dodgeBufferTicks--;
    if (wantsDodge && !this.dodging && this.dodgeCooldownTicks <= 0 && this.state.mana >= DODGE_MANA_COST) {
      this.dodging = true;
      this.dodgeBufferTicks = 0;
      this.dodgeTicks = DODGE_DURATION_TICKS;
      this.perfectThisDodge = false;
      this.dodgeCooldownTicks = Math.round(DODGE_COOLDOWN_TICKS * this.metaBonuses.dodgeCdrMult);
      this.state.mana -= DODGE_MANA_COST;
      // Haydut — Vur-Kaç: rolling out right after a hit lands is the class's rhythm.
      if (this.state.class === 'rogue' && currentTick - this.lastBasicHitTick <= CLASS_TECH_TUNING.hitAndRun.windowTicks) {
        const H = CLASS_TECH_TUNING.hitAndRun;
        this.dodgeCooldownTicks = Math.floor(this.dodgeCooldownTicks * (1 - H.dodgeCdRefund));
        this.refundAbilityCooldown(H.abilityCdRefund);
        this.lastBasicHitTick = -1e9;
        this.pushMoveEvent('hit_run', this.state.id, this.state.position.x, this.state.position.y, 0);
      }
      // Dodge in movement direction, or facing direction if standing still
      if (Math.abs(dx) > 0.1 || Math.abs(dy) > 0.1) {
        this.dodgeDir = { x: dx, y: dy };
      } else {
        const dirMap: Record<string, Vec2> = {
          up: { x: 0, y: -1 }, down: { x: 0, y: 1 },
          left: { x: -1, y: 0 }, right: { x: 1, y: 0 },
        };
        this.dodgeDir = dirMap[this.state.facing] ?? { x: 0, y: 1 };
      }
    }

    // During dodge: invincible, fast movement in dodge direction
    if (this.dodging) {
      this.dodgeTicks--;
      this.state.dodging = true;
      if (this.dodgeTicks <= 0) {
        this.dodging = false;
        this.state.dodging = false;
        // Kaçış iptali: the roll ends ready to strike, chain intact.
        this.cancelTick = currentTick;
      }
    }

    // Movement with collision
    const classStats = CLASS_STATS[this.state.class];
    const totalSpeed = classStats.speed + this.getShopSpeedBonus();
    // Front-loaded roll: burst out, ease in (shared DODGE_SPEED_CURVE, read by the prediction too).
    const dodgeMult = this.dodging ? DODGE_SPEED_MULT * (DODGE_SPEED_CURVE[DODGE_DURATION_TICKS - 1 - this.dodgeTicks] ?? 1) : 1;
    // Sprint was a dead control: the client scaled dx/dy by 1.2, the server
    // normalised any magnitude over 1 straight back down, and the `sprint` flag
    // itself was stored and never read — so Shift did nothing at all despite
    // being documented and having a HUD indicator. It is now a real movement
    // mode, and it costs something: a swing stops it (wantsSwing above), so it
    // buys repositioning rather than being a free permanent speed bonus.
    const sprintMult = this.sprinting ? SPRINT_SPEED_MULT : 1;
    const auraSpeed = 1 + (this.auraBuffs.speedMult ?? 0);
    const speed = totalSpeed * PLAYER_SPEED * this.speedBoostMultiplier * this.slowMultiplier * dodgeMult * sprintMult * auraSpeed * this.blessingMods.speedMult / TICK_RATE;

    // During dodge, use dodge direction; otherwise use input
    const moveX = this.dodging ? this.dodgeDir.x : dx;
    const moveY = this.dodging ? this.dodgeDir.y : dy;
    // Walls, contact and corner sliding: shared/movement.ts — the client's local
    // prediction runs the very same step, so it rarely needs correcting.
    moveBody(tiles, this.state.position, moveX, moveY, speed, PLAYER_RADIUS);

    this.state.velocity = { x: moveX * speed, y: moveY * speed };

    // Attack
    let projectile: Projectile | null = null;

    if (this.attackAnimTicks > 0) {
      this.attackAnimTicks--;
      this.state.attacking = true;
    } else {
      this.state.attacking = false;
    }

    // A press that arrives just before the cooldown ends is remembered for a few
    // ticks instead of being dropped.
    if (!input.attack && this.attackBufferTicks > 0) this.attackBufferTicks--;

    const tickCooldown = this.getAttackCooldownTicks();
    if ((input.attack || this.attackBufferTicks > 0) && !this.sprinting) {
      if (currentTick - this.state.lastAttackTime >= this.recoveryTicks(tickCooldown) || this.cancelReady(currentTick)) {
        const aimAngle = input.attack ? input.aimAngle : this.attackBufferAim;
        const aimDir = this.resolveBasicAim(monsters, aimAngle);
        const step = this.nextChainStep(currentTick, tickCooldown);
        // Sınıf teknikleri: Sıçrama Atışı (the first arrow out of a roll) and Arkan Mızrağı.
        const leapShot = this.state.class === 'archer' && this.cancelReady(currentTick);
        this.loneTarget = this.state.class === 'mage' && aimDir !== null && this.aimsAtLoneTarget(monsters, aimDir);
        projectile = this.createAttack(aimDir ?? undefined, step);
        this.loneTarget = false;
        if (projectile && leapShot) {
          const T = CLASS_TECH_TUNING.leapShot;
          projectile.makeLeapShot(T.damageMult, T.pierce, T.speedMult);
        }
        if (projectile && this.blessedTicks > 0 && this.state.class === 'healer') {
          const B = CLASS_TECH_TUNING.blessedShots;
          projectile.makeBlessed(B.damageMult, B.pierce, !this.blessedSaid);
          this.blessedSaid = true;
        }
        this.attackBufferTicks = 0;
        // Only commit the cooldown and swing animation if the attack actually
        // happened. createAttack returns null when mage/healer lack mana, and
        // committing first burned the cooldown on a swing that never fired.
        if (projectile) {
          const finisher = step >= CHAIN_LENGTH;
          if (finisher && this.focusTicks > 0) {
            // The focused finisher: a sure crit.
            this.focusTicks = 0;
            this.critPending = true;
            this.critPendingTick = currentTick;
          }
          this.chainStep = step;
          this.lastWasFinisher = finisher;
          this.attackAnimTicks = finisher ? 6 : 4;
          this.state.attacking = true;
          this.state.lastAttackTime = currentTick;
          // Melee swings step into the hit — the finisher further. Only when a
          // target was actually found, so swinging at air never drags the player.
          if (aimDir && MELEE_WEAPON_KINDS.has(this.getWeapon().kind)
            && (this.state.class === 'warrior' || this.state.class === 'rogue')) {
            const lunge = finisher ? Math.max(MELEE_LUNGE, finisherFor(this.state.class, this.state.weapon).lunge) : MELEE_LUNGE;
            let tx = this.state.position.x, ty = this.state.position.y;
            const lx = tx + aimDir.x * lunge;
            const ly = ty + aimDir.y * lunge;
            if (!this.collidesWithWall(lx, ty, tiles)) tx = lx;
            if (!this.collidesWithWall(tx, ly, tiles)) ty = ly;
            // [dash-glide] The step glides in over two ticks instead of a snap.
            this.startGlide(tx, ty, LUNGE_GLIDE_TICKS, true);
          }
        }
      }
    } else if (this.sprinting) {
      this.attackBufferTicks = 0;
    }
    // An unused chain lapses (the HUD pips go out).
    if (this.chainStep > 0 && !projectile && !this.chainAlive(currentTick, tickCooldown)) {
      this.chainStep = 0;
      this.lastWasFinisher = false;
    }

    // Mana regen (faster in solo) + talent bonus — drought halves it. [mana-regen] A calm hero
    // (no mana spent, no damage taken for a moment) also refills a share of the bar.
    if (this.state.mana < this.manaSeen - 1e-6) this.ticksSinceManaSpend = 0;
    else this.ticksSinceManaSpend += 1;
    const baseManaRegen = this.isSolo ? MANA_REGEN.soloPerTick : MANA_REGEN.coopPerTick;
    const calm = this.ticksSinceManaSpend >= MANA_REGEN.calmAfterTicks && this.ticksSinceLastDamage >= MANA_REGEN.calmAfterTicks;
    const calmRegen = calm ? (this.state.maxMana * MANA_REGEN.calmPctPerSec) / TICK_RATE : 0;
    const manaRegenRate = (baseManaRegen + calmRegen + this.talentBonuses.manaRegen + (this.auraBuffs.manaRegenPerTick ?? 0)) * (droughtActive ? 0.5 : 1);
    if (this.state.mana < this.state.maxMana) {
      this.state.mana = Math.min(this.state.maxMana, this.state.mana + manaRegenRate);
    }
    this.manaSeen = this.state.mana;

    // HP regen (solo out-of-combat + talent bonus always + co-op healer aura)
    this.ticksSinceLastDamage += 1;
    if (this.state.hp < this.state.maxHp) {
      let hpRegen = this.talentBonuses.hpRegen + this.auraBuffs.hpRegenPerTick;
      if (this.isSolo && this.ticksSinceLastDamage >= SOLO_NO_COMBAT_THRESHOLD) {
        hpRegen += SOLO_HP_REGEN;
      }
      if (hpRegen > 0) {
        this.state.hp = Math.min(this.state.maxHp, this.state.hp + hpRegen);
      }
    }

    return projectile;
  }

  private createAttack(aimDir?: Vec2, step = 1): Projectile | null {
    if (aimDir) {
      this.applyAimFacing(aimDir);
    }
    const dir = aimDir ?? this.getFacingVector();

    // Mana is the class's cost, whatever it is holding.
    const manaCost = BASIC_ATTACK_MANA[this.state.class];
    if (this.state.mana < manaCost) return null;
    this.state.mana -= manaCost;

    // The weapon decides the projectile: its type, damage, reach and special.
    const projectile = buildWeaponAttack(
      this.state.id, this.state.class, this.state.attack, this.state.position, dir,
      this.getWeapon(), this.extraProjectiles, step,
    );
    // [skill] A landed basic pays its mana back (GameRoom, BASIC_MANA_REFUND):
    // only the main projectile carries it, so a double shot cannot profit.
    projectile.manaRefund = Math.round(manaCost * BASIC_MANA_REFUND);

    if (this.state.class === 'mage') {
      // Arkan Birikimi — every Nth cast is the big one.
      this.basicAttackCount += 1;
      if (this.basicAttackCount >= PASSIVE_TUNING.mage.every) {
        this.basicAttackCount = 0;
        if (this.loneTarget) {
          // Arkan Mızrağı: against one foe the big shot is a lance, not a blast.
          const L = CLASS_TECH_TUNING.arcaneLance;
          projectile.makeLance(L.damageMult, L.pierce, L.speedMult, L.lifeMult);
        } else {
          projectile.empower(PASSIVE_TUNING.mage.damageMult, PASSIVE_TUNING.mage.aoeMult);
        }
      }
    } else if (this.state.class === 'healer' && this.isSolo) {
      // Şifalı Dokunuş, tek başına: iyileştirecek takım yok, ışık düşmana döner.
      projectile.state.damage = Math.floor(projectile.state.damage * PASSIVE_TUNING.healer.soloDamageMult);
    }
    return projectile;
  }

  /**
   * Where a thrown ground effect lands: on the nearest enemy roughly along the
   * aim, or `fallback` tiles ahead when nothing is there. Marches from the
   * player so the point never ends up inside or behind a wall.
   */
  private resolveThrowPoint(
    monsters: MonsterTarget[], aimAngle: number | undefined, tiles: TileType[][] | undefined,
    maxRange: number, fallback: number,
  ): Vec2 {
    // [aim] With the pointer in use the throw lands where it is (within range), as the preview shows.
    if (aimAngle !== undefined && this.aimDist !== undefined) {
      const aim: Vec2 = { x: Math.cos(aimAngle), y: Math.sin(aimAngle) };
      this.applyAimFacing(aim);
      return this.marchPoint(aim, Math.max(AIM_DIST_MIN, Math.min(maxRange, this.aimDist)), tiles);
    }
    const dir = this.resolveAimDirection(monsters, aimAngle) ?? this.getFacingVector();
    this.applyAimFacing(dir);
    let dist = fallback;
    let best = Infinity;
    for (const m of monsters) {
      if (!m.alive) continue;
      const dx = m.position.x - this.state.position.x;
      const dy = m.position.y - this.state.position.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d > maxRange || d < 0.01) continue;
      if ((dx / d) * dir.x + (dy / d) * dir.y < 0.92) continue;
      if (d < best) best = d;
    }
    if (best !== Infinity) dist = best;
    return this.marchPoint(dir, dist, tiles);
  }

  /** Walks `dist` tiles along `dir` and stops before a wall (throw landing points). */
  private marchPoint(dir: Vec2, dist: number, tiles: TileType[][] | undefined): Vec2 {
    let x = this.state.position.x;
    let y = this.state.position.y;
    if (!tiles) return { x: x + dir.x * dist, y: y + dir.y * dist };
    for (let travelled = 0; travelled < dist; travelled += 0.25) {
      const nx = x + dir.x * 0.25;
      const ny = y + dir.y * 0.25;
      const t = tiles[Math.floor(ny)]?.[Math.floor(nx)];
      if (t === undefined || t === 'wall' || t === 'void' || t === 'door_sealed') break;
      x = nx;
      y = ny;
    }
    return { x, y };
  }

  /** Temporary movement-speed buff (Büyük Karışım). Never shortens a stronger one. */
  applyHaste(multiplier: number, ticks: number): void {
    if (multiplier < this.speedBoostMultiplier && this.speedBoostTicks > 0) return;
    this.speedBoostMultiplier = multiplier;
    this.speedBoostTicks = Math.max(this.speedBoostTicks, ticks);
  }

  /**
   * Fırsat Vuruşu — the rogue's passive. Hitting a monster that has committed to
   * an attack (windup), is recovering from one, or is staggered deals more. It
   * rewards exactly the play the attack anatomy asks for: read the telegraph,
   * step in on the opening.
   */
  getOpportunityMult(attackPhase: string, staggerTicks: number): number {
    if (this.state.class !== 'rogue') return 1;
    return attackPhase === 'windup' || attackPhase === 'recovery' || staggerTicks > 0
      ? ROGUE_OPPORTUNITY_MULT
      : 1;
  }

  /**
   * Resolve the attack direction under the hybrid aim model.
   *
   * Default is the existing nearest-target snap (keeps mobile and casual play
   * intact). When the player is actively aiming, their angle wins — but if an
   * enemy sits within AIM_SNAP_TOLERANCE of it, we snap onto that enemy so
   * near-misses still connect and the aiming feels generous rather than fiddly.
   */
  resolveAimDirection(monsters: MonsterTarget[], aimAngle: number | undefined): Vec2 | null {
    if (aimAngle === undefined) return this.findNearestTarget(monsters);

    const ax = Math.cos(aimAngle);
    const ay = Math.sin(aimAngle);
    const range = this.getAttackRange();
    const maxDistSq = (range * 1.5) * (range * 1.5);
    const cosTolerance = Math.cos(AIM_SNAP_TOLERANCE);

    let bestDot = cosTolerance;
    let bestX = 0;
    let bestY = 0;
    let found = false;

    for (const m of monsters) {
      if (!m.alive) continue;
      const dx = m.position.x - this.state.position.x;
      const dy = m.position.y - this.state.position.y;
      const distSq = dx * dx + dy * dy;
      if (distSq > maxDistSq || distSq < 0.0001) continue;
      const dist = Math.sqrt(distSq);
      const dot = (dx / dist) * ax + (dy / dist) * ay;
      if (dot > bestDot) {
        bestDot = dot;
        bestX = dx / dist;
        bestY = dy / dist;
        found = true;
      }
    }

    return found ? { x: bestX, y: bestY } : { x: ax, y: ay };
  }

  /**
   * [auto-aim] (10 Ara 2026, sahibi: "oto aim olsun"): the basic attack goes to the enemy the pointer is near
   * (AIM_SNAP_TOLERANCE); with none there, to the nearest enemy in reach; only with no enemy in reach along the
   * pointer. Skills keep resolveAimDirection (they land where the player aims).
   */
  resolveBasicAim(monsters: MonsterTarget[], aimAngle: number | undefined): Vec2 | null {
    if (aimAngle === undefined) return this.findNearestTarget(monsters);
    const snapped = this.resolveAimDirection(monsters, aimAngle);
    if (snapped && (snapped.x !== Math.cos(aimAngle) || snapped.y !== Math.sin(aimAngle))) return snapped;
    return this.findNearestTarget(monsters) ?? snapped;
  }

  findNearestTarget(monsters: MonsterTarget[]): Vec2 | null {
    const range = this.getAttackRange();
    const maxDistSq = (range * 1.5) * (range * 1.5);
    const minDistSq = 0.0001;
    let closestDistSq = Infinity;
    let closestDx = 0;
    let closestDy = 0;

    for (const m of monsters) {
      if (!m.alive) continue;
      const dx = m.position.x - this.state.position.x;
      const dy = m.position.y - this.state.position.y;
      const distSq = dx * dx + dy * dy;

      // Compare squared distances — avoid sqrt until final result
      if (distSq <= maxDistSq && distSq > minDistSq && distSq < closestDistSq) {
        closestDistSq = distSq;
        closestDx = dx;
        closestDy = dy;
      }
    }

    if (closestDistSq === Infinity) return null;
    // Single sqrt only for the final result
    const dist = Math.sqrt(closestDistSq);
    return { x: closestDx / dist, y: closestDy / dist };
  }

  private applyAimFacing(aimDir: Vec2): void {
    if (Math.abs(aimDir.x) > Math.abs(aimDir.y)) {
      this.state.facing = aimDir.x > 0 ? 'right' : 'left';
    } else {
      this.state.facing = aimDir.y > 0 ? 'down' : 'up';
    }
  }

  public getFacingVector(): Vec2 {
    switch (this.state.facing) {
      case 'up': return { x: 0, y: -1 };
      case 'down': return { x: 0, y: 1 };
      case 'left': return { x: -1, y: 0 };
      case 'right': return { x: 1, y: 0 };
    }
  }

  private collidesWithWall(x: number, y: number, tiles: TileType[][]): boolean {
    return bodyHitsWall(tiles, x, y, PLAYER_RADIUS);
  }


  /** The player's connection dropped; the hero waits, untargeted and unharmed. */
  away = false;

  /**
   * `kind`: 'attack' for anything a player can read and avoid (swings, shots,
   * slams, ground dangers); 'dot' for chip damage that ticks on its own (lava,
   * poison aura, burning ground, trap floor). Only an attack can be perfectly
   * dodged or parried — otherwise standing in a poison cloud and rolling would
   * farm the reward.
   */
  takeDamage(damage: number, severity: 'normal' | 'crit' | 'boss' = 'normal', kind: 'attack' | 'dot' = 'attack'): { effectiveDamage: number; thornsDamage: number; dodged: boolean; absorbed?: number } {
    if (!this.state.alive) return { effectiveDamage: 0, thornsDamage: 0, dodged: false };
    if (this.away) return { effectiveDamage: 0, thornsDamage: 0, dodged: true };

    // Dodge roll invincibility — and Kusursuz Kaçış when the roll was just in time.
    if (this.dodging) {
      if (kind === 'attack' && !this.perfectThisDodge && DODGE_DURATION_TICKS - this.dodgeTicks <= PERFECT_DODGE.windowTicks) {
        this.perfectThisDodge = true;
        this.focusTicks = PERFECT_DODGE.focusTicks;
        this.dodgeCooldownTicks = Math.floor(this.dodgeCooldownTicks * (1 - PERFECT_DODGE.dodgeCdRefund));
        this.state.dodgeCooldownTicks = this.dodgeCooldownTicks;
        this.state.mana = Math.min(this.state.maxMana, this.state.mana + PERFECT_DODGE.mana);
        this.bumpCombo(PERFECT_DODGE.comboHits, this.lastTick);
        this.pushMoveEvent('perfect', this.state.id, this.state.position.x, this.state.position.y, 0);
      }
      return { effectiveDamage: 0, thornsDamage: 0, dodged: true };
    }

    // Divine Intervention / ultimate immunity
    if (this.immunityTicks > 0) return { effectiveDamage: 0, thornsDamage: 0, dodged: true };

    // Savaşçı — Savuşturma: the first moments of a fresh Kalkan Duvarı turn the blow away.
    if (kind === 'attack' && this.guardTicks > 0 && this.shieldActive) {
      if (!this.parriedThisGuard) {
        this.parriedThisGuard = true;
        this.focusTicks = PARRY.focusTicks;
        this.abilityCooldownTicks = Math.max(0, Math.floor(this.abilityCooldownTicks - ABILITY_MAX_COOLDOWNS.warrior * PARRY.cooldownRefund));
        this.bumpCombo(PARRY.comboHits, this.lastTick);
        this.pushMoveEvent('parry', this.state.id, this.state.position.x, this.state.position.y, 0);
      }
      return { effectiveDamage: 0, thornsDamage: 0, dodged: true };
    }

    this.ticksSinceLastDamage = 0;

    // Talent dodge chance kontrolü
    if (this.talentBonuses.dodgeChance > 0 && Math.random() < this.talentBonuses.dodgeChance) {
      return { effectiveDamage: 0, thornsDamage: 0, dodged: true };
    }

    // Warrior shield
    if (this.shieldActive) {
      const reduction = this.talentBonuses.shieldDmgReduction > 0 ? this.talentBonuses.shieldDmgReduction : 0.7;
      damage = Math.floor(damage * (1 - reduction));
    }

    // Co-op aura defense buff
    if (this.auraBuffs.defense > 0) {
      damage = Math.floor(damage * (1 - this.auraBuffs.defense));
    }

    // Savaşçı pasifi — Sarsılmaz Saf: tougher always, tougher still beside an ally.
    if (this.state.class === 'warrior') {
      const cut = this.allyNear ? PASSIVE_TUNING.warrior.allyReduction : PASSIVE_TUNING.warrior.soloReduction;
      damage = Math.floor(damage * (1 - cut));
    }

    // Hybrid mitigation — see DEF_K in shared/constants.ts. Flat subtraction let
    // stacked defense (warrior Kale + shop reaches ~76) reduce every hit to the
    // max(1, …) floor, which made the whole late game damage-immune.
    let effectiveDamage = Math.max(1, Math.floor(damage * this.blessingMods.damageTakenMult * (DEF_K / (DEF_K + this.state.defense))));

    // Kutsal Kalkan soaks what is left. A hit it swallows whole does not stagger,
    // break the combo or count as "damage taken" — that is the point of it.
    if (this.barrierHp > 0) {
      const absorbed = Math.min(this.barrierHp, effectiveDamage);
      this.barrierHp -= absorbed;
      effectiveDamage -= absorbed;
      if (this.barrierHp <= 0) {
        this.barrierTicks = 0;
        // Şifacı — Işık Patlaması: a Kutsal Kalkan broken by a blow bursts.
        if (this.wardSourceId) {
          this.pushMoveEvent('ward_burst', this.state.id, this.state.position.x, this.state.position.y, this.wardAmount, this.wardSourceId);
          this.wardSourceId = '';
        }
      }
      if (effectiveDamage <= 0) return { effectiveDamage: 0, thornsDamage: 0, dodged: false, absorbed };
    }
    this.state.hp -= effectiveDamage;
    this.damageTakenTotal += effectiveDamage;
    if (this.devGod && this.state.hp < 1) this.state.hp = 1;

    // Thorns hasarı
    const thornsDamage = this.talentBonuses.thornsDamage;

    // Hit-stop: auto-apply based on severity for "weight"
    const hitStop = severity === 'boss' ? PLAYER_HITSTOP_TICKS.boss
      : severity === 'crit' ? PLAYER_HITSTOP_TICKS.crit
      : PLAYER_HITSTOP_TICKS.normal;
    this.applyHitStop(hitStop);

    // Combo break on damage taken
    if (this.state.comboCount > 0) {
      this.state.comboCount = 0;
    }

    if (this.state.hp <= 0) {
      this.state.hp = 0;
      this.state.alive = false;
      this.totalDeaths += 1;
      this.barrierHp = 0;
      this.barrierTicks = 0;
      this.ambushTicks = 0;
      this.focusTicks = 0;
      this.critPending = false;
      this.chainStep = 0;
      this.wardSourceId = '';

      if (this.isSolo) {
        if (this.totalDeaths < this.soloMaxDeaths) {
          this.respawnTimer = SOLO_RESPAWN_DELAY_TICKS;
        }
      } else {
        // [coop] Kendiliğinden doğma yok: kanama başlar, kaldırılmazsa ruh.
        this.respawnTimer = 0;
        this.floorDowns += 1;
        this.ghost = false;
        this.bleedTicks = bleedTicksFor(this.downTuning, this.floorDowns);
      }
    }

    return { effectiveDamage, thornsDamage, dodged: false };
  }

  getSoloDeathsRemaining(): number {
    return Math.max(0, this.soloMaxDeaths - this.totalDeaths);
  }

  /** Check if player can be revived by a teammate standing nearby */
  canBeRevived(): boolean {
    return !this.state.alive && !this.ghost && (this.bleedTicks > 0 || this.respawnTimer > 0);
  }

  /** [coop] Kanama süresi bitti: ruh olur, kanal sıfırlanır. */
  private becomeGhost(): void {
    this.bleedTicks = 0;
    this.reviveTicks = 0;
    this.ghost = true;
    this.state.velocity.x = 0;
    this.state.velocity.y = 0;
  }

  /** [coop] Yerde kalan kanama (tick). */
  getBleedTicks(): number {
    return this.bleedTicks;
  }

  /**
   * [coop] Ruh (ya da yerdeki) oyuncu döner: verilen yerde, azami canın bu
   * oranıyla, kısa dokunulmazlıkla. Oda temizliği ve yeni kat buradan geçer.
   */
  returnFromGhost(pos: Vec2, hpFrac: number): void {
    if (this.state.alive) return;
    this.revive();
    this.state.hp = Math.max(1, Math.floor(this.state.maxHp * hpFrac));
    this.state.position = { x: pos.x, y: pos.y };
    this.immunityTicks = Math.max(this.immunityTicks, GHOST_TUNING.returnImmunityTicks);
  }

  /**
   * Advance a teammate's revive channel by one tick. Returns true on the tick
   * the channel completes, so the caller performs the revive exactly once.
   */
  tickReviveChannel(): boolean {
    if (!this.canBeRevived()) { this.reviveTicks = 0; return false; }
    this.reviveTicks++;
    if (this.reviveTicks >= REVIVE_CHANNEL_TICKS) { this.reviveTicks = 0; return true; }
    return false;
  }

  /**
   * Called on any tick nobody is channelling. Drains rather than snapping to
   * zero, so a reviver who steps out to dodge an attack does not lose all of
   * their progress — dodging mid-revive should be allowed, not punished.
   */
  decayReviveChannel(): void {
    if (this.reviveTicks > 0) this.reviveTicks = Math.max(0, this.reviveTicks - REVIVE_DECAY_PER_TICK);
  }

  /**
   * Revive this player (co-op mechanic). A teammate's rescue hands back more than
   * a ghost's room-clear return (GHOST_TUNING.returnHp) or the next floor's 50%,
   * so picking a friend up mid-fight is always worth the risk.
   */
  revive(): void {
    if (this.state.alive) return;
    this.reviveTicks = 0;
    this.state.alive = true;
    this.state.hp = Math.floor(this.state.maxHp * (0.65 + this.metaBonuses.reviveHpBonus));
    this.state.mana = Math.floor(this.state.maxMana * 0.5);
    this.immunityTicks = Math.max(this.immunityTicks, TICK_RATE); // 1s to reposition
    this.slowMultiplier = 1;
    this.slowTicks = 0;
    this.respawnTimer = 0;
    this.bleedTicks = 0;
    this.ghost = false;
    // Nothing pressed or started before the fall carries over.
    this.dashTicks = 0;
    this.attackBufferTicks = 0;
    this.dodgeBufferTicks = 0;
    this.skillBuffer.ability = 0;
    this.skillBuffer.skill2 = 0;
    this.skillBuffer.ultimate = 0;
  }

  /** Get remaining respawn ticks (for revive progress display) */
  getRespawnTimer(): number {
    return this.respawnTimer;
  }

  private respawn(): void {
    this.state.alive = true;
    this.state.hp = Math.floor(this.state.maxHp * SOLO_RESPAWN.hpFrac);
    this.state.mana = Math.floor(this.state.maxMana * SOLO_RESPAWN.manaFrac);
    this.state.position = { ...this.spawnPosition };
    this.immunityTicks = Math.max(this.immunityTicks, SOLO_RESPAWN.immunityTicks);
    this.slowMultiplier = 1;
    this.slowTicks = 0;
  }

  tryPickupLoot(loot: LootState): boolean {
    if (!this.state.alive) return false;
    // Weapons go through LootDirector (auto-equip / bag); a potion is left on
    // the ground while its bar is full (lootWanted).
    if (!lootWanted(loot.type, this.state)) return false;

    const dx = this.state.position.x - loot.position.x;
    const dy = this.state.position.y - loot.position.y;
    const dist = Math.sqrt(dx * dx + dy * dy);

    if (dist > LOOT_PICKUP_RADIUS) return false;

    this.applyLoot(loot);
    return true;
  }

  private applyLoot(loot: LootState): void {
    switch (loot.type) {
      case 'health_potion':
        this.state.hp = Math.min(this.state.maxHp, this.state.hp + Math.round(loot.value * this.metaBonuses.potionMult));
        break;
      case 'mana_potion':
        this.state.mana = Math.min(this.state.maxMana, this.state.mana + Math.round(loot.value * this.metaBonuses.potionMult));
        break;
      case 'damage_boost':
        this.lootAttackBonus += loot.value;
        this.state.attack += loot.value;
        break;
      case 'speed_boost':
        this.speedBoostMultiplier = 1 + loot.value; // value is 0.3 → 1.3x speed
        this.speedBoostTicks = 10 * TICK_RATE; // 10 seconds
        break;
      case 'gold': {
        const amount = Math.max(1, Math.floor(loot.value * this.metaBonuses.goldMult * this.blessingMods.goldMult));
        this.state.gold += amount;
        this.state.score += amount;
        this.state.goldCollected += amount;
        break;
      }
      case 'weapon':
        break;
    }
  }

  addXp(amount: number): boolean {
    this.state.xp += amount;
    const newLevel = levelFromXp(this.state.xp);
    if (newLevel <= this.state.level) return false;

    const gained = newLevel - this.state.level;
    this.state.level = newLevel;

    // The talent tree ends at level 7. Beyond that, levels used to give nothing but
    // a free full-heal while pendingTalentChoice stuck true forever (there were no
    // talents left to offer). Past the tree, each level grants a small permanent
    // stat gain instead, so levelling never becomes inert.
    if (this.getAvailableTalents().length > 0) {
      this.state.pendingTalentChoice = true;
    } else {
      this.state.pendingTalentChoice = false;
      this.postCapBonuses.maxHp += POST_CAP_HP_PER_LEVEL * gained;
      this.postCapBonuses.attack += POST_CAP_ATTACK_PER_LEVEL * gained;
      this.postCapBonuses.defense += POST_CAP_DEFENSE_PER_LEVEL * gained;
    }

    this.recalculateStats();
    this.state.hp = this.state.maxHp;
    this.state.mana = this.state.maxMana;
    return true;
  }

  /** Apply persistent meta-progression bonuses. Called once, at class select. */
  applyMetaBonuses(bonuses: MetaBonuses): void {
    this.metaBonuses = bonuses;
    this.recalculateStats();
    this.state.hp = this.state.maxHp;
    this.state.mana = this.state.maxMana;
  }

  /** Gold handed out at the start of the run (Erzak). */
  getMetaStartGold(): number {
    return this.metaBonuses.startGold;
  }

  /** Gold multiplier from meta progression (Fortune). */
  getGoldMultiplier(): number {
    return this.metaBonuses.goldMult;
  }

  /** XP multiplier from meta progression (Insight). */
  getXpMultiplier(): number {
    return this.metaBonuses.xpMult;
  }

  /** Talent seçme */
  selectTalent(talentId: TalentId): boolean {
    const tree = TALENT_TREE[this.state.class];
    const talent = tree.find(t => t.id === talentId);
    if (!talent) return false;
    if (talent.level > this.state.level) return false;
    if (this.state.talents.includes(talentId)) return false;

    // Dalı kilitle (ilk seçimde)
    if (this.state.talentBranch === null) {
      this.state.talentBranch = talent.branch;
    } else if (talent.branch !== this.state.talentBranch) {
      return false; // yanlış dal
    }

    // Bu level için zaten seçilmiş talent var mı?
    const existingForLevel = tree.find(t => t.level === talent.level && this.state.talents.includes(t.id));
    if (existingForLevel) return false;

    this.state.talents.push(talentId);
    this.state.pendingTalentChoice = false;

    // Talent bonuslarını yeniden hesapla
    this.recalculateTalentBonuses();
    this.recalculateStats();

    return true;
  }

  /** Mevcut level için seçilebilir talentleri döndür */
  getAvailableTalents(): TalentDef[] {
    const tree = TALENT_TREE[this.state.class];
    const level = this.state.level;

    // Bu level için zaten seçilmiş mi?
    const alreadySelected = tree.some(t => t.level === level && this.state.talents.includes(t.id));
    if (alreadySelected) return [];

    // Dal belirlenmişse sadece o dalın talent'ını göster
    if (this.state.talentBranch !== null) {
      return tree.filter(t => t.level === level && t.branch === this.state.talentBranch);
    }

    // Dal belirlenmemişse tüm dallardan bu level'deki talent'ları göster
    return tree.filter(t => t.level === level);
  }

  private recalculateTalentBonuses(): void {
    const tree = TALENT_TREE[this.state.class];
    // Reset
    this.talentBonuses = {
      maxHp: 0, maxMana: 0, attack: 0, defense: 0, speed: 0,
      lifesteal: 0, manaCostReduction: 0, abilityDamageBonus: 0,
      shieldDmgReduction: 0, thornsDamage: 0,
      critChance: 0, critMultiplier: 1.5, dodgeChance: 0,
      manaRegen: 0, hpRegen: 0,
      fireInfusion: 0, iceInfusion: 0, poisonInfusion: 0,
      killRefund: 0, auraBoost: 0, ultimateCdr: 0,
    };

    for (const talentId of this.state.talents) {
      const talent = tree.find(t => t.id === talentId);
      if (!talent) continue;
      const e = talent.effects;
      if (e.maxHp) this.talentBonuses.maxHp += e.maxHp;
      if (e.maxMana) this.talentBonuses.maxMana += e.maxMana;
      if (e.attack) this.talentBonuses.attack += e.attack;
      if (e.defense) this.talentBonuses.defense += e.defense;
      if (e.speed) this.talentBonuses.speed += e.speed;
      if (e.lifesteal) this.talentBonuses.lifesteal += e.lifesteal;
      if (e.manaCostReduction) this.talentBonuses.manaCostReduction += e.manaCostReduction;
      if (e.abilityDamageBonus) this.talentBonuses.abilityDamageBonus += e.abilityDamageBonus;
      if (e.shieldDmgReduction) this.talentBonuses.shieldDmgReduction = e.shieldDmgReduction; // override, not additive
      if (e.thornsDamage) this.talentBonuses.thornsDamage += e.thornsDamage;
      if (e.critChance) this.talentBonuses.critChance += e.critChance;
      if (e.critMultiplier) this.talentBonuses.critMultiplier = e.critMultiplier; // override
      if (e.dodgeChance) this.talentBonuses.dodgeChance += e.dodgeChance;
      if (e.manaRegen) this.talentBonuses.manaRegen += e.manaRegen;
      if (e.hpRegen) this.talentBonuses.hpRegen += e.hpRegen;
      if (e.fireInfusion) this.talentBonuses.fireInfusion = Math.max(this.talentBonuses.fireInfusion, e.fireInfusion);
      if (e.iceInfusion) this.talentBonuses.iceInfusion = Math.max(this.talentBonuses.iceInfusion, e.iceInfusion);
      if (e.poisonInfusion) this.talentBonuses.poisonInfusion = Math.max(this.talentBonuses.poisonInfusion, e.poisonInfusion);
      if (e.killRefund) this.talentBonuses.killRefund += e.killRefund;
      if (e.auraBoost) this.talentBonuses.auraBoost = Math.max(this.talentBonuses.auraBoost, e.auraBoost);
      if (e.ultimateCdr) this.talentBonuses.ultimateCdr = Math.max(this.talentBonuses.ultimateCdr, e.ultimateCdr);
    }
    // In-run build on top: everything adds (crit multiplier is a bonus on top of the
    // talent's override, infusions and caps keep the stronger value).
    const b = this.buildFlat;
    const t = this.talentBonuses;
    t.maxHp += b.maxHp ?? 0; t.maxMana += b.maxMana ?? 0; t.attack += b.attack ?? 0;
    t.defense += b.defense ?? 0; t.speed += b.speed ?? 0; t.lifesteal += b.lifesteal ?? 0;
    t.manaCostReduction = Math.min(0.6, t.manaCostReduction + (b.manaCostReduction ?? 0));
    t.abilityDamageBonus += b.abilityDamageBonus ?? 0; t.thornsDamage += b.thornsDamage ?? 0;
    t.critChance += b.critChance ?? 0; t.critMultiplier += b.critMultiplier ?? 0;
    t.dodgeChance = Math.min(0.5, t.dodgeChance + (b.dodgeChance ?? 0));
    t.manaRegen += b.manaRegen ?? 0; t.hpRegen += b.hpRegen ?? 0;
    t.fireInfusion = Math.max(t.fireInfusion, b.fireInfusion ?? 0);
    t.iceInfusion = Math.max(t.iceInfusion, b.iceInfusion ?? 0);
    t.poisonInfusion = Math.max(t.poisonInfusion, b.poisonInfusion ?? 0);
    t.killRefund += b.killRefund ?? 0; t.auraBoost += b.auraBoost ?? 0;
    t.ultimateCdr = Math.min(0.6, t.ultimateCdr + (b.ultimateCdr ?? 0));
  }

  /** Replace the in-run build's flat stats (RelicEffects) and re-derive everything. */
  setBuildFlat(stats: BuildStats): void {
    this.buildFlat = stats;
    this.recalculateTalentBonuses();
    this.recalculateStats();
  }

  /** Total crit chance and crit multiplier right now (power-curve model, bots, UI). */
  getCritStats(): { chance: number; multiplier: number } {
    const baseCrit = this.state.class === 'rogue' ? ROGUE_BASE_CRIT : 0;
    const chance = baseCrit + this.talentBonuses.critChance + this.auraBuffs.critChance + this.blessingMods.critChance + this.metaBonuses.critChance + this.powerCrit;
    return { chance: Math.min(1, chance), multiplier: this.talentBonuses.critMultiplier };
  }

  /** Roll a talent-based elemental infusion for player's next attack. Returns damage type override if rolled. */
  rollElementalInfusion(): 'fire' | 'ice' | 'poison' | null {
    // Fire has priority if multiple talents somehow combine — roll in order
    if (this.talentBonuses.fireInfusion > 0 && Math.random() < this.talentBonuses.fireInfusion) return 'fire';
    if (this.talentBonuses.iceInfusion > 0 && Math.random() < this.talentBonuses.iceInfusion) return 'ice';
    if (this.talentBonuses.poisonInfusion > 0 && Math.random() < this.talentBonuses.poisonInfusion) return 'poison';
    return null;
  }

  /** On kill: refund some cooldown ticks if talent supports it */
  applyKillRefund(): void {
    const refund = this.talentBonuses.killRefund;
    if (refund <= 0) return;
    // Reduce current ability cooldown by up to 20 ticks (1s) scaled by refund chance
    if (Math.random() < refund * 2) {
      this.abilityCooldownTicks = Math.max(0, this.abilityCooldownTicks - 20);
      this.skill2CooldownTicks = Math.max(0, this.skill2CooldownTicks - 20);
      this.ultimateCooldownTicks = Math.max(0, this.ultimateCooldownTicks - 20);
    }
  }

  /** Shop item satın al */
  buyShopItem(effect: { hp?: number; mana?: number; maxHp?: number; maxMana?: number; attack?: number; defense?: number; speed?: number }, cost: number): boolean {
    if (this.state.gold < cost) return false;
    this.state.gold -= cost;

    // Tüketimlik efektler
    if (effect.hp) {
      this.state.hp = Math.min(this.state.maxHp, this.state.hp + effect.hp);
    }
    if (effect.mana) {
      this.state.mana = Math.min(this.state.maxMana, this.state.mana + effect.mana);
    }
    // Kalıcı yükseltmeler
    if (effect.maxHp) this.shopBonuses.maxHp += effect.maxHp;
    if (effect.maxMana) this.shopBonuses.maxMana += effect.maxMana;
    if (effect.attack) this.shopBonuses.attack += effect.attack;
    if (effect.defense) this.shopBonuses.defense += effect.defense;
    if (effect.speed) this.shopBonuses.speed += effect.speed;

    this.recalculateStats();
    return true;
  }

  /** Tüm stat'ları base + talent + shop bonuslarıyla yeniden hesapla */
  private recalculateStats(): void {
    const baseStats = CLASS_STATS[this.state.class];
    const prevMaxHp = this.state.maxHp;
    const prevMaxMana = this.state.maxMana;

    this.state.maxHp = Math.floor((baseStats.maxHp + this.talentBonuses.maxHp + this.shopBonuses.maxHp + this.postCapBonuses.maxHp + this.metaBonuses.maxHp) * this.blessingMods.maxHpMult);
    this.state.maxMana = baseStats.maxMana + this.talentBonuses.maxMana + this.shopBonuses.maxMana + this.metaBonuses.maxMana;
    this.state.attack = Math.floor((baseStats.attack + this.talentBonuses.attack + this.shopBonuses.attack + this.postCapBonuses.attack + this.metaBonuses.attack + this.lootAttackBonus) * this.blessingMods.attackMult);
    this.state.defense = baseStats.defense + this.talentBonuses.defense + this.shopBonuses.defense + this.postCapBonuses.defense + this.blessingMods.defenseFlat + this.metaBonuses.defense;

    // HP/Mana artışlarını koru
    if (this.state.maxHp > prevMaxHp) {
      this.state.hp += (this.state.maxHp - prevMaxHp);
    }
    if (this.state.maxMana > prevMaxMana) {
      this.state.mana += (this.state.maxMana - prevMaxMana);
    }
    this.state.hp = Math.min(this.state.hp, this.state.maxHp);
    this.state.mana = Math.min(this.state.mana, this.state.maxMana);
  }

  /** Re-derive stats after GameRoom changed `blessingMods`. */
  applyBlessingMods(): void {
    this.recalculateStats();
  }

  getTalentBonuses() {
    return this.talentBonuses;
  }

  getShopSpeedBonus(): number {
    return this.shopBonuses.speed + this.talentBonuses.speed;
  }

  useAbility(monsters: MonsterTarget[] = [], aimAngle?: number, tiles?: TileType[][]): ServerAbilityResult | null {
    // Yerdeki, ruh ya da sersem kahraman yetenek atamaz (ikinci yetenekle aynı kural).
    if (!this.state.alive || this.state.stunTicks > 0) return null;
    if (this.abilityCooldownTicks > 0) return null;
    const costReduction = 1 - this.talentBonuses.manaCostReduction;
    const abilityDmgMult = 1 + this.talentBonuses.abilityDamageBonus;

    switch (this.state.class) {
      case 'warrior': {
        const cost = Math.floor(ABILITY_MANA_COSTS[this.state.class] * costReduction);
        if (this.state.mana < cost) return null;
        this.state.mana -= cost;
        this.shieldActive = true;
        this.abilityActiveTicks = 80;
        this.abilityCooldownTicks = 240;
        // Savuşturma window (shared/moves.ts → PARRY).
        this.guardTicks = PARRY.windowTicks;
        this.parriedThisGuard = false;
        return { type: 'shield_wall' };
      }
      case 'mage': {
        const cost = Math.floor(ABILITY_MANA_COSTS[this.state.class] * costReduction);
        if (this.state.mana < cost) return null;
        this.state.mana -= cost;
        this.abilityCooldownTicks = 300;
        // [skill-fx] Visual window only: without it the frost field was never drawn.
        this.abilityActiveTicks = 16;
        return {
          type: 'ice_storm',
          position: { ...this.state.position },
          damage: Math.floor(this.state.attack * 1.5 * abilityDmgMult),
          radius: SKILL_GEO.iceStormRadius,
        };
      }
      case 'archer': {
        const cost = Math.floor(ABILITY_MANA_COSTS[this.state.class] * costReduction);
        if (this.state.mana < cost) return null;
        this.state.mana -= cost;
        this.abilityActiveTicks = 10; // 0.5 saniye görsel geri bildirim
        this.abilityCooldownTicks = 200; // 10 saniye
        // Auto-aim toward nearest target
        const aimDir = this.resolveAimDirection(monsters, aimAngle);
        if (aimDir) {
          this.applyAimFacing(aimDir);
        }
        const baseDir = aimDir ?? this.getFacingVector();
        // 5 ok yelpaze şeklinde (60 derece açı)
        const spreadAngle = SKILL_GEO.arrowRain.spread; // 60 derece toplam
        const arrows: Projectile[] = [];
        for (let i = 0; i < 5; i++) {
          const angle = Math.atan2(baseDir.y, baseDir.x) + (i - 2) * (spreadAngle / 4);
          const dir = { x: Math.cos(angle), y: Math.sin(angle) };
          const spawnPos = {
            x: this.state.position.x + dir.x * 0.5,
            y: this.state.position.y + dir.y * 0.5,
          };
          // abilityDamageBonus was omitted here, which left the archer's whole
          // Tuzakçı branch (built entirely around ability damage) half-inert.
          const arrowDmg = Math.floor(this.state.attack * (1 + this.talentBonuses.abilityDamageBonus));
          arrows.push(new Projectile(this.state.id, spawnPos, dir, arrowDmg, 'arrow'));
        }
        return { type: 'arrow_rain', projectiles: arrows };
      }
      case 'healer': {
        const cost = Math.floor(ABILITY_MANA_COSTS[this.state.class] * costReduction);
        if (this.state.mana < cost) return null;
        this.state.mana -= cost;
        this.abilityActiveTicks = 15; // visual feedback
        this.abilityCooldownTicks = ABILITY_MAX_COOLDOWNS.healer;
        // Kutsanmış Oklar: the wave blesses the bolts that follow it.
        this.blessedTicks = CLASS_TECH_TUNING.blessedShots.ticks;
        this.blessedSaid = false;
        const healAmount = Math.floor((20 + this.state.attack * 0.5) * abilityDmgMult);
        return {
          type: 'healing_wave',
          position: { ...this.state.position },
          healAmount,
          radius: SKILL_GEO.healWaveRadius,
        };
      }
      case 'rogue': {
        // Gölge Adımı — dash along the aim, cutting everything on the way.
        const cost = Math.floor(ABILITY_MANA_COSTS[this.state.class] * costReduction);
        if (this.state.mana < cost) return null;
        this.state.mana -= cost;
        const dir = this.resolveAimDirection(monsters, aimAngle) ?? this.getFacingVector();
        this.applyAimFacing(dir);
        const from: Vec2 = { x: this.state.position.x, y: this.state.position.y };
        let x = from.x;
        let y = from.y;
        if (tiles) {
          for (let d = 0; d < SHADOW_STEP_DISTANCE; d += SHADOW_STEP_STEP) {
            const nx = x + dir.x * SHADOW_STEP_STEP;
            const ny = y + dir.y * SHADOW_STEP_STEP;
            if (this.collidesWithWall(nx, ny, tiles)) break;
            x = nx;
            y = ny;
          }
        } else {
          x += dir.x * SHADOW_STEP_DISTANCE;
          y += dir.y * SHADOW_STEP_DISTANCE;
        }
        // [dash-glide] Not a jump: the hero travels there over SHADOW_STEP_GLIDE_TICKS.
        this.startGlide(x, y, SHADOW_STEP_GLIDE_TICKS);
        this.immunityTicks = Math.max(this.immunityTicks, SHADOW_STEP_IFRAME_TICKS);
        this.abilityActiveTicks = SHADOW_STEP_IFRAME_TICKS;
        this.abilityCooldownTicks = ABILITY_MAX_COOLDOWNS.rogue;
        // Arrive ready to strike: the dash is an opener, not a pause. Like a
        // dodge it cancels the cooldown and keeps the chain going.
        this.cancelTick = this.tickNow;
        // A dash cancels whatever was shoving the player around.
        this.state.knockbackTicks = SHADOW_STEP_GLIDE_TICKS;
        this.state.knockbackVx = 0;
        this.state.knockbackVy = 0;
        return {
          type: 'shadow_step',
          from,
          to: { x, y },
          damage: Math.floor(this.state.attack * 2.0 * abilityDmgMult),
          width: SHADOW_STEP_WIDTH,
        };
      }
      case 'alchemist': {
        // Asit Havuzu — a lingering pool at the thrown point.
        const cost = Math.floor(ABILITY_MANA_COSTS[this.state.class] * costReduction);
        if (this.state.mana < cost) return null;
        this.state.mana -= cost;
        this.abilityActiveTicks = 6;
        this.attackAnimTicks = 4;
        this.abilityCooldownTicks = ABILITY_MAX_COOLDOWNS.alchemist;
        const position = this.resolveThrowPoint(monsters, aimAngle, tiles, ACID_THROW_RANGE, ACID_DEFAULT_THROW);
        return {
          type: 'acid_flask',
          position,
          radius: ACID_RADIUS,
          splashDamage: Math.floor(this.state.attack * 0.8 * abilityDmgMult),
          tickDamage: Math.max(1, Math.floor(this.state.attack * 0.4 * abilityDmgMult)),
          durationTicks: ACID_DURATION_TICKS,
        };
      }
    }
  }

  /** Mana the second skill costs right now (after Mana maliyeti talents). */
  getSecondaryManaCost(): number {
    return Math.floor(SECONDARY_MANA_COSTS[this.state.class] * (1 - this.talentBonuses.manaCostReduction));
  }

  /** Takım uyumu (Arınma, Ortak Hamle): zehir, yavaşlama ve sersemlemeyi siler. Bir şey sildiyse true. */
  cleanseDebuffs(): boolean {
    const had = this.poisonTicks > 0 || this.slowTicks > 0 || this.state.stunTicks > 0;
    this.poisonTicks = 0;
    this.slowTicks = 0;
    this.slowMultiplier = 1;
    this.state.stunTicks = 0;
    return had;
  }

  /**
   * Kutsal Kalkan — never replaces a stronger barrier with a weaker one.
   * `sourceId` (the healer) arms the Işık Patlaması for when it breaks.
   */
  grantBarrier(amount: number, ticks: number, sourceId?: string): void {
    if (!this.state.alive) return;
    if (sourceId && amount >= this.barrierHp) {
      this.wardSourceId = sourceId;
      this.wardAmount = amount;
    }
    this.barrierHp = Math.max(this.barrierHp, amount);
    this.barrierTicks = Math.max(this.barrierTicks, ticks);
  }

  getBarrierHp(): number {
    return this.barrierHp;
  }

  /** Straight-line travel that stops at the first wall. Returns the end point. */
  private marchTo(dir: Vec2, distance: number, tiles: TileType[][] | undefined): Vec2 {
    let x = this.state.position.x;
    let y = this.state.position.y;
    if (!tiles) return { x: x + dir.x * distance, y: y + dir.y * distance };
    for (let d = 0; d < distance; d += SHADOW_STEP_STEP) {
      const nx = x + dir.x * SHADOW_STEP_STEP;
      const ny = y + dir.y * SHADOW_STEP_STEP;
      if (this.collidesWithWall(nx, ny, tiles)) break;
      x = nx;
      y = ny;
    }
    return { x, y };
  }

  /**
   * İkinci yetenek (sağ tık / C). One per class, each a different job from the
   * class's E: the warrior's is an opener, the mage's an escape, the archer's a
   * trap to kite through, the healer's a single-target save, the rogue's a
   * reset, the alchemist's a combo setup.
   *
   * `allies` is only read by the healer.
   */
  useSecondary(
    monsters: MonsterTarget[] = [], aimAngle?: number, tiles?: TileType[][],
    allies?: Iterable<Player>,
  ): ServerSecondaryResult | null {
    if (!this.state.alive || this.state.stunTicks > 0) return null;
    if (this.skill2CooldownTicks > 0) return null;
    const cls = this.state.class;
    const cost = this.getSecondaryManaCost();
    if (this.state.mana < cost) return null;
    const abilityDmgMult = 1 + this.talentBonuses.abilityDamageBonus;

    this.state.mana -= cost;
    this.skill2CooldownTicks = SECONDARY_MAX_COOLDOWNS[cls];

    switch (cls) {
      case 'warrior': {
        // Yer Sarsıntısı — hop toward the aim, land on top of them.
        const T = SECONDARY_TUNING.quake;
        const dir = this.resolveAimDirection(monsters, aimAngle) ?? this.getFacingVector();
        this.applyAimFacing(dir);
        // Do not sail past the thing being jumped at.
        let leap: number = T.leap;
        for (const m of monsters) {
          if (!m.alive) continue;
          const dx = m.position.x - this.state.position.x;
          const dy = m.position.y - this.state.position.y;
          const d = Math.sqrt(dx * dx + dy * dy);
          if (d < 0.01 || d > T.leap + 1) continue;
          if ((dx / d) * dir.x + (dy / d) * dir.y < 0.9) continue;
          leap = Math.min(leap, Math.max(0, d - 0.8));
        }
        const to = this.marchTo(dir, leap, tiles);
        // [dash-glide] The hop travels over a few ticks instead of teleporting (the slam itself lands at once).
        this.startGlide(to.x, to.y, LEAP_GLIDE_TICKS);
        this.attackAnimTicks = 6;
        return {
          type: 'ground_slam',
          position: { x: to.x, y: to.y },
          // Kalkan Darbesi: with the shield up the slam lands wider.
          radius: T.radius * (this.shieldActive ? SKILL_LINKS.warriorShieldSlamRadius : 1),
          damage: Math.floor(this.state.attack * T.damageMult * abilityDmgMult),
          stunTicks: T.stunTicks,
          threat: T.threat,
        };
      }
      case 'mage': {
        // Işınlanma — an escape, so it never auto-aims at the nearest enemy:
        // the mouse if it is in use, otherwise wherever the mage is walking.
        const T = SECONDARY_TUNING.blink;
        let dir: Vec2;
        if (aimAngle !== undefined) {
          dir = { x: Math.cos(aimAngle), y: Math.sin(aimAngle) };
        } else {
          const vx = this.state.velocity.x;
          const vy = this.state.velocity.y;
          const vm = Math.sqrt(vx * vx + vy * vy);
          dir = vm > 0.001 ? { x: vx / vm, y: vy / vm } : this.getFacingVector();
        }
        const from: Vec2 = { x: this.state.position.x, y: this.state.position.y };
        // [aim] The pointer can shorten the jump (never lengthen it): land where the preview shows.
        const reach = aimAngle !== undefined && this.aimDist !== undefined
          ? Math.max(BLINK_MIN, Math.min(T.distance, this.aimDist)) : T.distance;
        const to = this.marchTo(dir, reach, tiles);
        this.state.position.x = to.x;
        this.state.position.y = to.y;
        this.immunityTicks = Math.max(this.immunityTicks, T.iframeTicks);
        this.state.knockbackTicks = 0;
        this.state.knockbackVx = 0;
        this.state.knockbackVy = 0;
        // Arkan Sıçrayışı: the blink charges Arkan Birikimi — the next fireball is the big one.
        if (SKILL_LINKS.mageBlinkCharges) this.basicAttackCount = Math.max(this.basicAttackCount, PASSIVE_TUNING.mage.every - 1);
        return {
          type: 'blink',
          from,
          to,
          radius: T.emberRadius,
          tickDamage: Math.max(1, Math.floor(this.state.attack * T.emberDamageMult * abilityDmgMult)),
          durationTicks: T.emberTicks,
        };
      }
      case 'archer': {
        // Tuzak — dropped at the feet: set it, back off, let them walk in.
        const T = SECONDARY_TUNING.snare;
        return {
          type: 'snare',
          position: { x: this.state.position.x, y: this.state.position.y },
          radius: T.radius,
          triggerRadius: T.triggerRadius,
          damage: Math.floor(this.state.attack * T.damageMult * abilityDmgMult),
          rootTicks: T.rootTicks,
          armTicks: T.armTicks,
          lifeTicks: T.lifeTicks,
        };
      }
      case 'healer': {
        // Kutsal Kalkan — whoever is hurting most, healer included.
        const T = SECONDARY_TUNING.ward;
        let target: Player = this;
        let lowest = this.state.hp / Math.max(1, this.state.maxHp);
        if (allies) {
          for (const ally of allies) {
            if (ally === this || !ally.state.alive) continue;
            const dx = ally.state.position.x - this.state.position.x;
            const dy = ally.state.position.y - this.state.position.y;
            if (dx * dx + dy * dy > T.range * T.range) continue;
            const ratio = ally.state.hp / Math.max(1, ally.state.maxHp);
            if (ratio < lowest) {
              lowest = ratio;
              target = ally;
            }
          }
        }
        const amount = Math.floor((T.base + this.state.attack * T.attackMult) * abilityDmgMult);
        target.grantBarrier(amount, T.ticks, this.state.id);
        return { type: 'holy_ward', targetId: target.state.id, amount, ticks: T.ticks };
      }
      case 'rogue': {
        // Sis Bombası — drop it where you stand; the next cut is a sure crit.
        const T = SECONDARY_TUNING.smoke;
        this.ambushTicks = T.ambushTicks;
        return {
          type: 'smoke_bomb',
          position: { x: this.state.position.x, y: this.state.position.y },
          radius: T.radius,
          durationTicks: T.ticks,
        };
      }
      case 'alchemist': {
        // Buz Şişesi — thrown like the acid, but it sets up everyone else's hit.
        const T = SECONDARY_TUNING.frost;
        this.attackAnimTicks = 4;
        const position = this.resolveThrowPoint(monsters, aimAngle, tiles, T.range, T.fallback);
        return {
          type: 'frost_flask',
          position,
          radius: T.radius,
          damage: Math.floor(this.state.attack * T.damageMult * abilityDmgMult),
          durationTicks: T.ticks,
          chillTicks: T.chillTicks,
        };
      }
    }
  }

  // ---------- Pasifler ----------

  /** Okçu — Uzak Nişan: damage multiplier for a hit landing `dist` tiles away. */
  getRangeBonusMult(dist: number): number {
    if (this.state.class !== 'archer') return 1;
    const T = PASSIVE_TUNING.archer;
    if (dist <= T.minDist) return 1;
    const k = Math.min(1, (dist - T.minDist) / (T.maxDist - T.minDist));
    return 1 + T.maxBonus * k;
  }

  /** Savaşçı — Sarsılmaz Saf: how much louder this player's hits are to a monster. */
  getThreatMult(): number {
    return this.state.class === 'warrior' ? PASSIVE_TUNING.warrior.threatMult : 1;
  }

  /** Şifacı — Şifalı Dokunuş: heal per landed basic attack (0 for other classes). */
  getTouchHeal(): number {
    if (this.state.class !== 'healer') return 0;
    return Math.floor(PASSIVE_TUNING.healer.base + this.state.attack * PASSIVE_TUNING.healer.attackMult);
  }

  /** Per-class ultimate ability — level 5+ required, 45s cooldown, 60 mana */
  useUltimate(monsters: MonsterTarget[] = [], aimAngle?: number, tiles?: TileType[][]): ServerUltimateResult | null {
    if (!this.state.alive || this.state.stunTicks > 0) return null;
    if (this.state.level < ULTIMATE_UNLOCK_LEVEL) return null;
    if (this.ultimateCooldownTicks > 0) return null;
    const costReduction = 1 - this.talentBonuses.manaCostReduction;
    const cost = this.getUltimateManaCost(costReduction);
    if (this.state.mana < cost) return null;

    this.state.mana -= cost;
    const cdrMult = 1 - this.talentBonuses.ultimateCdr;
    this.ultimateCooldownTicks = Math.floor(ULTIMATE_BASE_CD_TICKS * cdrMult);
    const abilityDmgMult = 1 + this.talentBonuses.abilityDamageBonus;

    switch (this.state.class) {
      case 'warrior': {
        // Berserker Rush — 5 sword slashes fanned forward, each lifestealing
        const aimDir = this.resolveAimDirection(monsters, aimAngle) ?? this.getFacingVector();
        if (aimDir !== this.getFacingVector()) this.applyAimFacing(aimDir);
        const slashes: Projectile[] = [];
        const R = BERSERKER_RUSH;
        // The rush walks forward: five cuts strung along the aim, alternating
        // sides (they all used to spawn on one spot and read as a single cut).
        // Anything in front still takes all five; the line behind it takes some.
        const baseAngle = Math.atan2(aimDir.y, aimDir.x);
        const ox = this.state.position.x;
        const oy = this.state.position.y;
        for (let i = 0; i < 5; i++) {
          const angle = baseAngle + (i % 2 === 0 ? 1 : -1) * R.sideTilt;
          const dir: Vec2 = { x: Math.cos(angle), y: Math.sin(angle) };
          const reach = R.firstOffset + i * R.stepOffset;
          const spawnPos: Vec2 = { x: ox + aimDir.x * reach, y: oy + aimDir.y * reach };
          const dmg = Math.floor(this.state.attack * 1.1 * abilityDmgMult);
          const slash = new Projectile(this.state.id, spawnPos, dir, dmg, 'sword_slash');
          // Every slash of the rush lands as an Ağır Darbe (stun, shove, vs-stunned bonus).
          slash.finisher = CHAIN_FINISHERS.warrior;
          slash.state.chain = CHAIN_LENGTH;
          slashes.push(slash);
        }
        // The warrior charges in behind the cuts (walls stop it).
        if (tiles) {
          const lx = ox + aimDir.x * R.lunge;
          const ly = oy + aimDir.y * R.lunge;
          if (!this.collidesWithWall(lx, this.state.position.y, tiles)) this.state.position.x = lx;
          if (!this.collidesWithWall(this.state.position.x, ly, tiles)) this.state.position.y = ly;
        }
        this.attackAnimTicks = 10;
        return { type: 'berserker_rush', slashes };
      }
      case 'mage': {
        // Arcane Nova — 6 tile AoE, double damage
        return {
          type: 'arcane_nova',
          position: { ...this.state.position },
          damage: Math.floor(this.state.attack * 2.5 * abilityDmgMult),
          radius: SKILL_GEO.novaRadius,
        };
      }
      case 'archer': {
        // Piercing Volley — 8 arrows, wide fan, double damage
        const aimDir = this.resolveAimDirection(monsters, aimAngle) ?? this.getFacingVector();
        this.applyAimFacing(aimDir);
        const spread = SKILL_GEO.salvo.spread; // 126° total
        const projs: Projectile[] = [];
        for (let i = 0; i < 8; i++) {
          const angle = Math.atan2(aimDir.y, aimDir.x) + (i - 3.5) * (spread / 7);
          const dir: Vec2 = { x: Math.cos(angle), y: Math.sin(angle) };
          const spawnPos: Vec2 = {
            x: this.state.position.x + dir.x * 0.5,
            y: this.state.position.y + dir.y * 0.5,
          };
          const dmg = Math.floor(this.state.attack * 1.6 * abilityDmgMult);
          projs.push(new Projectile(this.state.id, spawnPos, dir, dmg, 'arrow'));
        }
        // Now actually pierces — the UltimateKind comment has promised "2x pierce"
        // since it was written, but arrows broke on their first hit like any other.
        for (const arrow of projs) arrow.pierceRemaining = PIERCING_VOLLEY_PIERCE;
        return { type: 'piercing_volley', projectiles: projs };
      }
      case 'healer': {
        // Divine Intervention — full team heal + 3s immunity
        const healAmount = Math.floor((60 + this.state.attack * 1.2) * abilityDmgMult);
        this.immunityTicks = IMMUNITY_TICKS_DEFAULT;
        return { type: 'divine_intervention', healAmount, immunityTicks: IMMUNITY_TICKS_DEFAULT };
      }
      case 'rogue': {
        // Bıçak Fırtınası — a full ring of piercing knives. Strongest when the
        // rogue is standing in the middle of the pack, which is where it lives.
        const projs: Projectile[] = [];
        const base = Math.atan2(this.getFacingVector().y, this.getFacingVector().x);
        const dmg = Math.floor(this.state.attack * 1.5 * abilityDmgMult);
        for (let i = 0; i < BLADE_STORM_KNIVES; i++) {
          const angle = base + (i / BLADE_STORM_KNIVES) * Math.PI * 2;
          const dir: Vec2 = { x: Math.cos(angle), y: Math.sin(angle) };
          const spawnPos: Vec2 = {
            x: this.state.position.x + dir.x * 0.4,
            y: this.state.position.y + dir.y * 0.4,
          };
          const knife = new Projectile(this.state.id, spawnPos, dir, dmg, 'throwing_knife');
          knife.pierceRemaining = BLADE_STORM_PIERCE;
          // Bıçak Fırtınası executes Gölge İşareti like a Çapraz Kesik.
          knife.finisher = CHAIN_FINISHERS.rogue;
          projs.push(knife);
        }
        this.immunityTicks = Math.max(this.immunityTicks, 10);
        this.attackAnimTicks = 10;
        return { type: 'blade_storm', projectiles: projs };
      }
      case 'alchemist': {
        // Büyük Karışım — thrown, burns down a fuse, then goes off.
        const position = this.resolveThrowPoint(monsters, aimAngle, tiles, ACID_THROW_RANGE, ACID_DEFAULT_THROW);
        this.attackAnimTicks = 6;
        return {
          type: 'grand_mixture',
          position,
          radius: BREW_RADIUS,
          damage: Math.floor(this.state.attack * 3.2 * abilityDmgMult),
          healAmount: Math.floor((25 + this.state.attack * 0.8) * abilityDmgMult),
          fuseTicks: BREW_FUSE_TICKS,
        };
      }
    }
  }

  /** Grant temporary immunity (used by healer ultimate on allies) */
  grantImmunity(ticks: number): void {
    this.immunityTicks = Math.max(this.immunityTicks, ticks);
  }

  /** Lifesteal uygula (hasar sonrası) */
  applyLifesteal(damageDealt: number): void {
    const lifesteal = this.talentBonuses.lifesteal + this.blessingMods.lifesteal;
    if (lifesteal > 0 && this.state.alive) {
      const heal = Math.floor(damageDealt * lifesteal * this.lifestealScale);
      if (heal > 0) {
        this.state.hp = Math.min(this.state.maxHp, this.state.hp + heal);
      }
    }
  }

  /** Kritik vuruş kontrolü */
  rollCrit(): { isCrit: boolean; multiplier: number } {
    // Sis Bombası — the first hit out of the smoke always lands as a crit.
    if (this.ambushTicks > 0) {
      this.ambushTicks = 0;
      return { isCrit: true, multiplier: this.talentBonuses.critMultiplier };
    }
    // Kusursuz Kaçış / Savuşturma: the focused finisher is a sure crit.
    if (this.critPending) {
      this.critPending = false;
      return { isCrit: true, multiplier: this.talentBonuses.critMultiplier * FOCUS_FINISHER_MULT };
    }
    const baseCrit = this.state.class === 'rogue' ? ROGUE_BASE_CRIT : 0;
    const totalCrit = baseCrit + this.talentBonuses.critChance + this.auraBuffs.critChance + this.blessingMods.critChance + this.metaBonuses.critChance + this.powerCrit;
    if (totalCrit > 0 && Math.random() < totalCrit) {
      return { isCrit: true, multiplier: this.talentBonuses.critMultiplier };
    }
    return { isCrit: false, multiplier: 1 };
  }

  /** Returns elemental damage multiplier (aura + talent). 1.0 = no bonus. */
  getElementalDamageMult(): number {
    return 1 + this.auraBuffs.eleDmgMult;
  }

  getState(): PlayerState {
    // Derive aura source list from buff values (fast — no extra per-tick state)
    const auraParts: string[] = [];
    if (this.auraBuffs.defense > 0) auraParts.push('warrior');
    if (this.auraBuffs.eleDmgMult > 0) auraParts.push('mage');
    if (this.auraBuffs.critChance > 0) auraParts.push('archer');
    if (this.auraBuffs.hpRegenPerTick > 0) auraParts.push('healer');
    if ((this.auraBuffs.speedMult ?? 0) > 0) auraParts.push('rogue');
    if ((this.auraBuffs.manaRegenPerTick ?? 0) > 0) auraParts.push('alchemist');

    return {
      ...this.state,
      abilityActive: this.shieldActive || this.abilityActiveTicks > 0,
      abilityCooldownTicks: this.abilityCooldownTicks,
      speedBoosted: this.speedBoostMultiplier > 1,
      shieldActive: this.shieldActive,
      poisoned: this.poisonTicks > 0,
      slowed: this.slowTicks > 0,
      reviveProgress: this.reviveTicks / REVIVE_CHANNEL_TICKS,
      downTicks: this.bleedTicks,
      ghost: this.ghost,
      ultimateCooldownTicks: this.ultimateCooldownTicks,
      manaCut: this.talentBonuses.manaCostReduction > 0 ? this.talentBonuses.manaCostReduction : undefined,
      ultimateReady: this.state.level >= ULTIMATE_UNLOCK_LEVEL && this.ultimateCooldownTicks <= 0 && this.state.mana >= this.getUltimateManaCost(1 - this.talentBonuses.manaCostReduction),
      auraFrom: auraParts.join(','),
      skill2CooldownTicks: this.skill2CooldownTicks,
      barrierHp: this.barrierHp,
      ambushReady: this.ambushTicks > 0,
      empoweredNext: this.state.class === 'mage' && this.basicAttackCount === PASSIVE_TUNING.mage.every - 1,
      chain: this.chainStep,
      focus: this.focusTicks,
      guard: this.guardTicks,
    };
  }

  // --- Read-only views of the private timers, for the server-side companion AI
  // (server/BotController.ts). A client sees the same numbers in PlayerState. ---
  getAbilityCooldownTicks(): number {
    return this.abilityCooldownTicks;
  }

  getSkill2CooldownTicks(): number {
    return this.skill2CooldownTicks;
  }

  getUltimateCooldownTicks(): number {
    return this.ultimateCooldownTicks;
  }

  isUltimateUnlocked(): boolean {
    return this.state.level >= ULTIMATE_UNLOCK_LEVEL;
  }

  getUltimateCost(): number {
    return this.getUltimateManaCost(1 - this.talentBonuses.manaCostReduction);
  }

  /** Aura radius multiplier (auraBoost talent adds to base 3 tile radius) */
  getAuraRadius(): number {
    return 3 * (1 + this.talentBonuses.auraBoost);
  }
}
