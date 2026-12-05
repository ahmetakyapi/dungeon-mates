// ==========================================
// Dungeon Mates — Core Entity Types
// ==========================================

import type { PlayerClass } from './classes';
import type { TalentId, TalentBranch } from './talents';
import type { MonsterType } from './monsters';
import type { AttackPhase, TelegraphKind } from './combat';
import type { LootType } from './loot';
import type { FloorModifier } from './floor-modifiers';
import type { EliteAffix } from './elites';

// --- Enum'lar ---
export type GamePhase = 'lobby' | 'class_select' | 'playing' | 'boss' | 'victory' | 'defeat' | 'game_over' | 'shopping';
// 'lava' and 'water' are walkable hazards, not obstacles — collision is a
// blocklist of wall/void/sealed, so neither needs a movement rule. Lava burns
// what stands in it; water slows. Floor 8 was named "Lav Nehirleri" and had no
// lava anywhere in it.
export type TileType =
  | 'floor' | 'wall' | 'door' | 'door_locked' | 'door_sealed'
  | 'stairs' | 'chest' | 'void' | 'lava' | 'water';

/** Tiles a character can stand on. */
export const HAZARD_TILES: ReadonlySet<TileType> = new Set<TileType>(['lava', 'water']);
export type Direction = 'up' | 'down' | 'left' | 'right';

// --- Entity Tipleri ---
export type Vec2 = { x: number; y: number };

export type PlayerState = {
  id: string;
  name: string;
  class: PlayerClass;
  position: Vec2;
  velocity: Vec2;
  hp: number;
  maxHp: number;
  mana: number;
  maxMana: number;
  attack: number;
  defense: number;
  xp: number;
  level: number;
  alive: boolean;
  facing: Direction;
  attacking: boolean;
  lastAttackTime: number;
  score: number;
  abilityActive: boolean;
  abilityCooldownTicks: number;
  speedBoosted: boolean;
  /** Moving with sprint held — faster, but cannot attack. */
  sprinting: boolean;
  totalDamageDealt: number;
  goldCollected: number;
  // Phase 1: Talent sistemi
  gold: number;
  talents: TalentId[];
  talentBranch: TalentBranch | null;
  pendingTalentChoice: boolean;
  // Phase 3: Elite/Modifier istatistikleri
  stunTicks: number;
  // Dodge/roll state
  dodging: boolean;
  dodgeCooldownTicks: number;
  // Visual state for client rendering
  shieldActive: boolean;
  poisoned: boolean;
  slowed: boolean;
  /**
   * 0..1 while a teammate is channelling a revive on this downed player.
   * Instant revives asked nothing of the reviver; a channel makes helping a
   * decision with a cost.
   */
  reviveProgress: number;
  // Premium combat feel — hit-stop & knockback
  hitStopTicks: number;
  knockbackVx: number;
  knockbackVy: number;
  knockbackTicks: number;
  // Combo tracking
  comboCount: number;
  comboExpiry: number;
  // Ultimate ability (level 5+ unlock, F key)
  ultimateCooldownTicks: number;
  ultimateReady: boolean;
  // Co-op aura — which classes are currently providing aura to this player
  // (used by client to render class-colored halo rings)
  auraFrom: string; // bitmask-like string "warrior,mage" for cheap serialization
};

export type MonsterState = {
  id: string;
  type: MonsterType;
  position: Vec2;
  velocity: Vec2;
  hp: number;
  maxHp: number;
  alive: boolean;
  targetPlayerId: string | null;
  facing: Direction;
  isElite: boolean;
  /** Elite modifier, '' when not an elite. Drives both behaviour and visuals. */
  eliteAffix: EliteAffix;
  bossPhase: number;
  // Visual state for client rendering
  shieldActive: boolean;
  phased: boolean;
  casting: boolean;
  enraged: boolean;
  // Premium combat feel — hit-stop & knockback
  hitStopTicks: number;
  knockbackVx: number;
  knockbackVy: number;
  knockbackTicks: number;
  // Status effects (elemental — Faz 3 hazırlığı ama sprite layer şimdi kullanıyor)
  burnTicks: number;
  freezeTicks: number;
  poisonTicks: number;
  // --- Saldırı anatomisi (windup → active → recovery) ---
  /** Saldırı state machine'inin mevcut fazı. */
  attackPhase: AttackPhase;
  /** Mevcut faz içinde ilerleme, 0..1. Client telegraf dolumunu bununla çizer. */
  attackProgress: number;
  /** Telegraf şekli (0 = yok). Her tick nesne allocate etmemek için düz sayı. */
  telegraphKind: TelegraphKind;
  /** Telegraf yarıçapı / menzili (tile). */
  telegraphRadius: number;
  /** Telegraf yönü (normalize). */
  telegraphDirX: number;
  telegraphDirY: number;
  /** Koni yarı-açısı (radyan) veya çizgi yarı-genişliği (tile). */
  telegraphArc: number;
  /** Sersemleme — windup hasarla kesildiğinde. */
  staggerTicks: number;
};

// --- Damage / Event Metadata ---
export type DamageType = 'physical' | 'fire' | 'ice' | 'poison' | 'holy';

export type ProjectileState = {
  id: string;
  ownerId: string;
  position: Vec2;
  velocity: Vec2;
  direction: Vec2;
  damage: number;
  lifetime: number;
  type: 'arrow' | 'fireball' | 'sword_slash' | 'holy_bolt' | 'stone_shard' | 'spirit_bolt'
    | 'dagger_slash' | 'throwing_knife' | 'flask';
};

export type LootState = {
  id: string;
  type: LootType;
  position: Vec2;
  value: number;
};

export type RoomCategory = 'normal' | 'boss' | 'start' | 'treasure' | 'rest' | 'trap';

export type DungeonRoom = {
  id: number;
  x: number;
  y: number;
  width: number;
  height: number;
  centerX: number;
  centerY: number;
  isBossRoom: boolean;
  isStartRoom: boolean;
  /** Combat is sealed in this room — monsters cannot leave until it is cleared. */
  locked: boolean;
  /** Remaining reinforcement waves for this encounter. */
  wavesRemaining: number;
  category: RoomCategory;
  cleared: boolean;
  monsterIds: string[];
};

// --- Zemin Alanları ---
// Bir oyuncunun yere bıraktığı, birkaç saniye yaşayan alan. Simyacı için eklendi
// ama sınıfa bağlı değil: tür ne yaptığını, sunucu ne zaman biteceğini söyler.
//   acid — içindeki canavarlara aralıklı hasar verir ve yavaşlatır
//   brew — fitili yanan Büyük Karışım; süre bitince patlar (düşmana hasar, dosta şifa)
export type GroundZoneKind = 'acid' | 'brew';

export type GroundZoneState = {
  id: string;
  ownerId: string;
  kind: GroundZoneKind;
  position: Vec2;
  /** Yarıçap (tile). */
  radius: number;
  ticksLeft: number;
  /** Başlangıç ömrü — istemci dolum/sönüm oranını bundan çıkarır. */
  totalTicks: number;
};

// --- Oyun Durumu ---
export type GameState = {
  roomCode: string;
  phase: GamePhase;
  tick: number;
  players: Record<string, PlayerState>;
  monsters: Record<string, MonsterState>;
  projectiles: Record<string, ProjectileState>;
  loot: Record<string, LootState>;
  /** Oyuncuların bıraktığı zemin alanları. Boşken hiç gönderilmez. */
  zones?: Record<string, GroundZoneState>;
  dungeon: {
    tiles: TileType[][];
    rooms: DungeonRoom[];
    width: number;
    height: number;
    currentFloor: number;
  };
  currentRoomId: number;
  isSolo: boolean;
  soloDeathsRemaining: number;
  currentFloorModifiers: FloorModifier[];
};

// Player Input (her tick gönderilir)
export type PlayerInput = {
  dx: number; // -1 to 1
  dy: number; // -1 to 1
  attack: boolean;
  ability: boolean;
  /** Edge-triggered: one press = one chest opened, one staircase used. */
  interact?: boolean;
  /**
   * Level-triggered: true for as long as the key is down.
   *
   * The revive channel needs "still holding", which the edge-triggered flag
   * cannot express — browser key-repeat only starts after ~500ms and then fires
   * at the OS repeat rate, so a channel driven by it would stall and stutter.
   * Kept separate so holding R next to a chest still opens it exactly once.
   */
  interactHeld?: boolean;
  sprint?: boolean;
  dodge?: boolean;
  toggleMap?: boolean;
  ultimate?: boolean; // F key — per-class ultimate (level 5+)
  /**
   * Manual aim direction in radians, when the player is actively aiming.
   * Omitted (undefined) means "auto-target the nearest enemy", which stays the
   * default so mobile and casual play are unaffected.
   */
  aimAngle?: number;
};

// --- Yetenek Sonuçları ---
export type AbilityResult =
  | { type: 'shield_wall' }
  | { type: 'ice_storm'; position: Vec2; damage: number; radius: number }
  | { type: 'arrow_rain'; projectiles: { id: string; ownerId: string; position: Vec2; direction: Vec2; damage: number }[] }
  | { type: 'healing_wave'; position: Vec2; healAmount: number; radius: number };

// --- Ultimate Ability Sonuçları (Faz 3) ---
export type UltimateKind =
  | 'berserker_rush'       // warrior: 5x rapid sword slashes
  | 'arcane_nova'          // mage: large AoE, triggers fire+ice reactions
  | 'piercing_volley'      // archer: 8 arrows wide fan, 2x pierce
  | 'divine_intervention'  // healer: full team heal + 3s immunity
  | 'blade_storm'          // rogue: 12 piercing knives in a ring
  | 'grand_mixture';       // alchemist: delayed bomb — damages foes, heals allies
