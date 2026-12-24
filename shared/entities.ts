// ==========================================
// Dungeon Mates — Core Entity Types
// ==========================================

import type { GameModeId } from './modes';
import type { LayoutId } from './layouts';
import type { PlayerClass } from './classes';
import type { TalentId, TalentBranch } from './talents';
import type { MonsterType } from './monsters';
import type { AttackPhase, TelegraphKind } from './combat';
import type { LootType } from './loot';
import type { FloorModifier } from './floor-modifiers';
import type { EliteAffix } from './elites';
import type { DifficultyId } from './difficulty';
import type { RunEventsState, HordeState, TimeRushState } from './run-events';
import type { CurseLoadout } from './curses';
import type { BlessingId } from './blessings';
import type { TitleId } from './progression';
import type { CosmeticId } from './cosmetics';
import type { DangerState } from './dangers';
import type { BuildOfferState } from './relics';
import type { PlayerPowers, PowerOrbState } from './powerups';
import type { PuzzleLayout, PuzzleState } from './puzzles';
import type { CoopState } from './coop';
import type { FloorState } from './floors';
import type { TrainingState } from './training';
import type { DuelState } from './duel';

// --- Enum'lar ---
export type GamePhase = 'lobby' | 'class_select' | 'playing' | 'boss' | 'victory' | 'defeat' | 'game_over' | 'shopping';
// 'lava' and 'water' are walkable hazards, not obstacles — collision is a
// blocklist of wall/void/sealed, so neither needs a movement rule. Lava burns
// what stands in it; water slows. Floor 8 was named "Lav Nehirleri" and had no
// lava anywhere in it.
export type TileType =
  | 'floor' | 'wall' | 'door' | 'door_locked' | 'door_sealed'
  | 'stairs' | 'chest' | 'void' | 'lava' | 'water';

export type Direction = 'up' | 'down' | 'left' | 'right';

// --- Entity Tipleri ---
export type Vec2 = { x: number; y: number };

export type PlayerState = {
  id: string;
  name: string;
  class: PlayerClass;
  /** Sunucunun yönettiği yol arkadaşı (shared/bots.ts). Arayüz rozetle gösterir. */
  isBot?: boolean;
  /**
   * Sınıf seçiminde bu sınıf tutuldu: insan seçti ya da oda sahibi bota verdi (`[unique-class]`).
   * Tutulan sınıfı odada başka kimse seçemez; tutulmamış bot sınıfı boşluğa göre değişir.
   */
  classHeld?: boolean;
  /** `shared/weapons.ts` kimliği. Yoksa sınıfın varsayılan silahı çizilir. */
  weapon?: string;
  /**
   * Silah envanteri: kuşanılı olmayan, seferde bulunmuş silahların kimlikleri (en çok
   * `WEAPON_BAG_SIZE`, katlar arası taşınır). Envanter panelinden `player:equip_weapon` ile kuşanılır.
   */
  weaponBag?: string[];
  /** Oyuncunun seçtiği unvan (`shared/progression.ts` → `TITLES`). */
  title?: TitleId;
  /** Seçilen görünüm (`shared/cosmetics.ts`); yoksa sınıfın varsayılanı çizilir. */
  cosmetic?: CosmeticId;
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
  /**
   * [predict] Sequence number of the last input this player's movement used
   * (PlayerInput.seq). The client's local prediction replays only the inputs
   * after it (src/game/renderer/LocalPredict.ts). Bots: absent.
   */
  inputSeq?: number;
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
  /** [coop] Son nefes: yerde kalan kanama süresi (tick); 0 = yerde değil ya da ruh. */
  downTicks?: number;
  /** [coop] Kanama bitti: ruh — oda temizlenince, sonraki katta ya da totemle döner. */
  ghost?: boolean;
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
  /** Mana bedeli indirimi (0-0,6; ustalık ve tılsım). HUD "Mana Yok" uyarısını gerçek bedelle verir. Yoksa 0. */
  manaCut?: number;
  // Co-op aura — which classes are currently providing aura to this player
  // (used by client to render class-colored halo rings)
  auraFrom: string; // bitmask-like string "warrior,mage" for cheap serialization
  /** İkinci yetenek (sağ tık / C) bekleme süresi. Azami: SECONDARY_MAX_COOLDOWNS. */
  skill2CooldownTicks?: number;
  /** Güç Küreleri: etkin takviyeler ve kalan tick'leri (shared/powerups.ts). */
  powers?: PlayerPowers;
  /** Kutsal Kalkan'ın kalan emme gücü; 0 / tanımsız = kalkan yok. */
  barrierHp?: number;
  /** Sis Bombası sonrası: sıradaki vuruş kesin kritik. */
  ambushReady?: boolean;
  /** Büyücü pasifi — sıradaki ateş topu güçlü. */
  empoweredNext?: boolean;
  // --- Hamleler (shared/moves.ts) ---
  /** Son temel saldırının zincir adımı (1..CHAIN_LENGTH; 0 / yok = zincir yok). */
  chain?: number;
  /** Kusursuz Kaçış / Savuşturma ödülü: kalan tick; içindeki ilk saldırı kritik Bitiriş. */
  focus?: number;
  /** Savaşçı: Savuşturma penceresi açık (kalan tick). */
  guard?: number;
  // --- Sefer içi build (shared/relics.ts) — boşken gönderilmez ---
  /** Kalıntılar, `encodeRelics` biçiminde ("kor_tasi:2,ejder_yuregi:1"). */
  relics?: string;
  /** Lütuflar, `encodeBoons` biçiminde. */
  boons?: string;
  /** Evrilmiş silahın kimliği (`EVOLUTIONS`) — görünüm kancası. */
  evolved?: string;
  /** Şu an uçan ruh sayısı (kalıcı + geçici). */
  wisps?: number;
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
  /** Second affix — champions only, '' otherwise. */
  eliteAffix2: EliteAffix;
  /** Display name of a champion mini-boss, '' for everything else. */
  championName: string;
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
  /** Chilled by ice (slowed, not frozen) — a physical hit now shatters. */
  chillTicks: number;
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
  /** Tuzakla yere çakılı (hareket edemez, saldırabilir). */
  rootTicks?: number;
  /** Sisin içinde — saldırıları ıskalar. */
  blindTicks?: number;
  /** Haydut'un Gölge İşareti (kalan tick) ve işaretleyenin id'si (shared/moves.ts). */
  markTicks?: number;
  markBy?: string;
  // --- İkinci içerik paketi: yalnızca ilgili tiplerde gönderilir ---
  /** Yerin altında / havada: çizilmez, vurulamaz (Gulyabani, Selvira'nın inişi). */
  hidden?: boolean;
  /** [training] Antrenman kuklası: ölmez, sayaçları `GameState.training`'de. */
  dummy?: boolean;
  /** Bağ kurduğu hedefin id'si (Kül Çırağı → canavar, Hiçlik Sülüğü → oyuncu). */
  tetherId?: string;
  /** Güçlendirme halkasının yarıçapı (Lanetli Kafatası). */
  auraRadius?: number;
  /** Bir Kül Çırağı tarafından korunuyor — hasarın çoğu geçmez. */
  warded?: boolean;
  /** Bir Lanetli Kafatası'nın halkasında — daha hızlı, daha sert. */
  empowered?: boolean;
  /** Boss'un yumuşak öfke yığını (0 = yok). */
  enrageStacks?: number;
  /** Boss phase change in progress: ticks of the roar beat left (title card, camera beat). */
  phaseShift?: number;
  /** Boss in its last phase (Çaresizlik). */
  desperate?: boolean;
  /** Derin Zindan boss (remixed patterns). */
  abyssal?: boolean;
  /**
   * Boss açık: yorgunluk ('exhaust', büyük hamleden sonra) ya da denge kırıldı
   * ('break'). Süresi `staggerTicks`; bu sırada fazladan hasar alır
   * (shared/bosses.ts → BOSS_POISE, bossExposedMult).
   */
  exposed?: 'exhaust' | 'break';
  /** Boss denge çubuğunun doluluğu, 0..1 (yalnız boss'larda, 0 iken gönderilmez). */
  poise?: number;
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
    | 'dagger_slash' | 'throwing_knife' | 'flask' | 'bone_bolt' | 'frost_bolt' | 'ember_bolt'
    | 'spark_bolt' | 'sniper_bolt';
  /** Büyücü pasifi: güçlenmiş ateş topu (daha büyük çizilir). */
  empowered?: boolean;
  /** Temel saldırının zincir adımı; CHAIN_LENGTH = Bitiriş (daha büyük çizilir). */
  chain?: number;
  /** Sınıf tekniği taşıyan mermi (shared/moves.ts → CLASS_TECHS): mızrak ya da sıçrama oku. */
  tech?: 'lance' | 'leap_shot' | 'blessed';
};

export type LootState = {
  id: string;
  type: LootType;
  position: Vec2;
  value: number;
  /** Yalnız `type: 'weapon'` — yerde duran silahın `shared/weapons.ts` kimliği. */
  weaponId?: string;
};

/** Display names, minimap glyphs and tunables per category: shared/rooms.ts. */
export type RoomCategory = 'normal' | 'boss' | 'start' | 'treasure' | 'rest' | 'trap' | 'shrine' | 'arena' | 'champion' | 'puzzle' | 'well';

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
  /** Shrine already awakened / arena already completed. */
  featureUsed?: boolean;
  /** Dilek Kuyusu: atılan dilek sayısı (shared/rooms.ts WELL_TUNING.wishes'e ulaşınca featureUsed). */
  wellWishes?: number;
  /** Dilek Kuyusu: bir dileğin bedeli (kat başında sunucu yazar). */
  wellCost?: number;
  /** Arena: current wave, 1-based. 0 or undefined = not started. */
  arenaWave?: number;
  /** Arena: server tick at which the next wave arrives regardless. */
  arenaDeadlineTick?: number;
  /** Bulmaca / zamanlama odası: değişmeyen yerleşim (shared/puzzles.ts). */
  puzzle?: PuzzleLayout;
};

// --- Zemin Alanları ---
// Bir oyuncunun yere bıraktığı, birkaç saniye yaşayan alan. Simyacı için eklendi
// ama sınıfa bağlı değil: tür ne yaptığını, sunucu ne zaman biteceğini söyler.
//   acid — içindeki canavarlara aralıklı hasar verir ve yavaşlatır
//   brew — fitili yanan Büyük Karışım; süre bitince patlar (düşmana hasar, dosta şifa)
//   ember — Işınlanma'nın çıkış noktasında yanan alev (aralıklı ateş hasarı)
//   snare — Okçu tuzağı: kurulu bekler (phase 0), basılınca kapanır (phase 1)
//   smoke — Sis Bombası: içindeki canavarlar ıskalar
//   frost — Buz Şişesi'nin bıraktığı buz: içindekileri üşütür
//   quake / blink / puff — yalnız görsel işaret (Yer Sarsıntısı, ışınlanma varışı,
//                          Simyacı pasifinin iksir buharı); birkaç tick yaşar
export type GroundZoneKind =
  | 'acid' | 'brew' | 'ember' | 'snare' | 'smoke' | 'frost' | 'quake' | 'blink' | 'puff'
  /** Görsel işaret: Kaynatma (shared/moves.ts → SKILL_LINKS.alchemistCatalyze). */
  | 'catalyst'
  /** Görsel işaret: Kutsal Kalkan'ın Işık Patlaması. */
  | 'ward_burst';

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
  /** snare: 0 kurulu, 1 kapandı. Diğer türlerde yok. */
  phase?: number;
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
  /** Canavarların tehlike alanları (shared/dangers.ts). Boşken hiç gönderilmez. */
  dangers?: Record<string, DangerState>;
  /** Yerdeki güç küreleri (shared/powerups.ts). */
  powerups?: Record<string, PowerOrbState>;
  /** Bulmaca odalarının canlı durumu, oda id'sine göre (shared/puzzles.ts). Katta yoksa gönderilmez. */
  puzzles?: Record<number, PuzzleState>;
  dungeon: {
    tiles: TileType[][];
    rooms: DungeonRoom[];
    width: number;
    height: number;
    currentFloor: number;
    /** Layout archetype of this floor (shared/layouts.ts). */
    layout?: LayoutId;
  };
  currentRoomId: number;
  isSolo: boolean;
  soloDeathsRemaining: number;
  currentFloorModifiers: FloorModifier[];
  /** Run difficulty tier (shared/difficulty.ts). */
  difficulty: DifficultyId;
  /** Game mode of the run (shared/modes.ts). */
  mode: GameModeId;
  /** The player who may change room settings in the lobby. */
  hostId: string;
  /** Blessings each player has taken this run, by player id. */
  blessings: Record<string, BlessingId[]>;
  /** Shrine offers still waiting for a pick, by player id. */
  blessingOffers: Record<string, BlessingId[]>;
  /** Active level-up / relic card offer, by player id (shared/relics.ts). Empty when none. */
  buildOffers?: Record<string, BuildOfferState>;
  /** Sefer içi olaylar (shared/run-events.ts). Olay yoksa gönderilmez. */
  runEvents?: RunEventsState;
  /** Kuşatma modunun durumu (yalnız o modda). */
  horde?: HordeState;
  /** Hız Koşusu saati (yalnız o modda). */
  rush?: TimeRushState;
  /** Lanetli Sefer: seçili lanetler (yalnız o modda). */
  curses?: CurseLoadout;
  /** Takım sistemleri (shared/coop.ts): işaretler, uyumlar, hedef, zar, takım odaları. Tek kişide yok. */
  coop?: CoopState;
  /** Kat keşfi: çatlaklar, sayfalar, perde odası, hedef, yol (shared/floors.ts). */
  floor?: FloorState;
  /** [training] Antrenman: kukla sayaçları, ölümsüzlük (yalnız o modda). */
  training?: TrainingState;
  /** [duel] Düello: raunt, skor, takımlar, halka (yalnız o modlarda). */
  duel?: DuelState;
};

// Player Input (her tick gönderilir)
export type PlayerInput = {
  dx: number; // -1 to 1
  dy: number; // -1 to 1
  /** [predict] Client's running input number (echoed back as PlayerState.inputSeq). */
  seq?: number;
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
  /** Sağ tık / C — ikinci yetenek. */
  skill2?: boolean;
  /**
   * Manual aim direction in radians, when the player is actively aiming.
   * Omitted (undefined) means "auto-target the nearest enemy", which stays the
   * default so mobile and casual play are unaffected.
   */
  aimAngle?: number;
  /** [aim] Karo cinsinden kahramandan imlece uzaklık (shared/aim.ts): atışlar ve Işınlanma oraya iner. */
  aimDist?: number;
};

// --- Ultimate Ability Sonuçları (Faz 3) ---
export type UltimateKind =
  | 'berserker_rush'       // warrior: 5x rapid sword slashes
  | 'arcane_nova'          // mage: large AoE, triggers fire+ice reactions
  | 'piercing_volley'      // archer: 8 arrows wide fan, 2x pierce
  | 'divine_intervention'  // healer: full team heal + 3s immunity
  | 'blade_storm'          // rogue: 12 piercing knives in a ring
  | 'grand_mixture';       // alchemist: delayed bomb — damages foes, heals allies
