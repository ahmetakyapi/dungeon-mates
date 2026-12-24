import { Server, Socket } from 'socket.io';
import { nanoid } from 'nanoid';
import {
  GameState,
  GamePhase,
  PlayerState,
  PlayerInput,
  PlayerClass,
  MonsterType,
  LootType,
  LootState,
  DungeonRoom,
  TileType,
  Vec2,
  FloorModifier,
  ShopItem,
  DamageType,
  DamageEventMeta,
  MetaBonusPayload,
  TICK_MS,
  TICK_RATE,
  RECONNECT_WINDOW_MS,
  CHEST_TOUCH_RADIUS,
  BOSS_ROOM_POTION_MULT,
  MAX_PLAYERS,
  MIN_PLAYERS_TO_START,
  MONSTER_STATS,
  LOOT_TABLE,
  rollShopStock,
  rerollCost,
  FLOOR_MODIFIERS,
  MODIFIER_EFFECTS,
  ROOM_AREA_PER_MONSTER,
  MAX_MONSTERS_PER_ROOM,
  MIN_MONSTERS_PER_ROOM,
  waveMonsterCount,
  MONSTER_XP_MULT,
  XP_SHARE_BY_PLAYERS,
  goldValueForFloor,
  SUMMONER_COOLDOWN_TICKS,
  VOLATILE_DEATH_DAMAGE_MULT,
  VOLATILE_DEATH_RADIUS,
  VAMPIRIC_LIFESTEAL,
  monsterPoolFor,
  composePack,
  isBossMonster,
  DANGER_CIRCLE,
  THRESHOLD_TUNING,
  STORY_BOSS_BY_FLOOR,
  MINI_BOSS_BY_FLOOR,
  BOSS_RUSH_POOL,
  ENDLESS_BOSS_POOL,
  BOSS_MINION,
  SOLO_BOSS_TUNING,
  BOSS_ROOM_BODIES_BY_PARTY,
  BOSS_PHASE_LINES,
  MINIBOSS_AS_MAIN_HP_MULT,
  MINIBOSS_GUARDS,
  MINIBOSS_CHANCE,
  isMiniBoss,
  partyExtra,
  bossLore,
  MONSTER_PROJECTILES,
  MONSTER_BEHAVIOR,
  canBeElite,
  CHAMPION_MIN_BASE_HP,
  type WeightedMonster,
  type DifficultyId,
  type DifficultyDef,
  DEFAULT_DIFFICULTY,
  ELITE_CHANCE_CAP,
  difficultyDef,
  type BlessingId,
  BLESSINGS,
  applyBlessing,
  rollBlessingOffer,
  type CombatLabel,
  type StatusCombo,
  DETONATE_RADIUS,
  DETONATE_DAMAGE_MULT,
  DETONATE_FLOOR_BONUS,
  COMBO_BOSS_FACTOR,
  type PlayerRunStats,
  type RunSummary,
  computeRunAwards,
  roomHasCenterProp,
  ROOM_PROP_INTERACT_RADIUS, FOOT_DX, FOOT_DY, TILE_INTERACT_RADIUS, footNearTile,
  ARENA_WAVES,
  ARENA_WAVE_TICKS,
  ARENA_WAVE_BASE_COUNT,
  ARENA_WAVE_COUNT_STEP,
  ARENA_COOP_COUNT_MULT,
  ARENA_GOLD_PILES,
  ARENA_GOLD_MULT,
  CHAMPION_GUARDS,
  CHAMPION_GOLD_PILES,
  CHAMPION_GOLD_MULT,
  CHAMPION_XP_MULT,
  FROST_AURA_RADIUS,
  FROST_AURA_SLOW_MULT,
  FROST_AURA_SLOW_TICKS,
  SPLIT_COUNT,
  SPLIT_HP_FRACTION,
  PASSIVE_TUNING,
  BUILD_TUNING,
  isRelicId,
  totalXpForLevel,
  type GameModeId,
  type LayoutId,
  LAYOUT_INFO,
  type Rng,
  DEFAULT_MODE,
  isGameModeId,
  modeDef,
  isArenaMode, // [training] [duel]
  sanitizeTrainingAction, // [training]
  type ModeResult, // [duel]
  themeFloorOf,
  firstFloor,
  nextFloor,
  isFinalFloor,
  isBossFloor,
  endlessHpMult,
  endlessAttackMult,
  modifierCount,
  STORY_FLOORS,
  BOSS_RUSH_LEVEL_BY_FLOOR,
  ABYSS_FIRST_FLOOR,
  ABYSS_LAST_FLOOR,
  ABYSS_START_LEVEL,
  ABYSS_START_GOLD,
  MONSTER_GROUP_SIZE,
  BOSS_RUSH_START_GOLD,
  BOSS_RUSH_STAGE_GOLD,
  createRng,
  hashSeed,
  dailyKey,
  WEAPON_BY_ID,
  WEAPON_DROP_CHANCE,
  WEAPON_SHOP_CHANCE,
  rollWeaponDrop,
  weaponShopItem,
  type WeaponDropSource,
  ROLLABLE_MODIFIER_IDS,
  isoWeekKey,
  weeklySeed,
  weeklyMutators,
  familyOf,
  emptyFamilyKills,
  type RunPartyFacts,
  type RunProgress,
  type TitleId,
  MAX_BOTS,
  BOT_ID_PREFIX,
  isBotId,
  BOT_NAMES,
  BOT_TUNING,
  pickBotClass,
  TIMERUSH_FLOORS,
  TIMERUSH_FINAL_BOSS,
  ATTACK_PROFILES,
  telegraphHitMult,
  TELEGRAPH_WEIGHT,
  type CurseLoadout,
  type CoopAction,
  type RunEventPayload,
  BOSS_WAKE_DEPTH,
  SKILL_GEO,
  ATTACK_BUFFER_TICKS,
  WHIFF_COOLDOWN_REFUND,
  CHECKPOINT_MAX_BYTES, CHECKPOINT_VERSION, type CheckpointHero, type RunCheckpoint, // [resume]
} from '../shared/types';
import { DOWN_TUNING, objectivesBlockedBy } from '../shared/coop'; // [coop] son nefes, hedef çakışması
import { Player } from './entities/Player';
import { Monster } from './entities/Monster';
import { MonsterNav } from './entities/MonsterNav'; // [nav]
import { separatePlayers } from './PlayerSpacing'; // [spacing]
import { Projectile } from './entities/Projectile';
import { SkillEffects, type SkillHitOptions, type SkillHost } from './SkillEffects';
// --- Hamleler (shared/moves.ts) ---
import { CombatMoves } from './CombatMoves';
import { COMBO_TUNING } from '../shared/moves';
// --- /Hamleler ---
import { applyWeaponOnHit, splashCrowdMult, weaponPreHitMult, weaponSplashBurnTicks } from './WeaponEffects';
import { ContentDirector } from './ContentDirector';
import { RelicEffects } from './RelicEffects';
// Mod kuralları (Kuşatma, Hız Koşusu, Lanetli Sefer) ve sefer içi olaylar.
import { ModeDirector, type RunMultKind } from './ModeDirector';
import { EventDirector } from './EventDirector';
import { BotController, botPickBlessing, botShoppingList, type BotWorld } from './BotController';
import { DungeonGenerator, MONSTER_MULTIPLIER_BY_PLAYERS, FLOOR_CONFIG } from './dungeon/DungeonGenerator';
import { PuzzleDirector } from './PuzzleDirector';
import { CoopDirector } from './CoopDirector';
import { WellDirector } from './WellDirector';
import { FloorDirector } from './FloorDirector';
import { LootDirector } from './LootDirector'; // [loot]
import { TrainingDirector } from './TrainingDirector'; // [training]
import { DuelDirector } from './DuelDirector'; // [duel]
import { isPuzzleKind, type PuzzleKind } from '../shared/puzzles';
import { CLASS_COSMETICS, isCosmeticFor } from '../shared/cosmetics';
import { CLASS_ORDER } from '../shared/classes'; // [unique-class]
import { archiveRun, runsAreRanked } from './RunArchive'; // [leaderboard]
import { heroFromJson, heroToJson, signCheckpoint } from './RunCheckpoint'; // [resume]
import { isProfileId } from '../shared/leaderboard'; // [leaderboard]
import { sanitizeInput } from './SocketGuard'; // [guard]

type ReadyState = {
  classSelected: boolean;
  ready: boolean;
};

/**
 * Per-player bookkeeping for one run: the counters behind the end-of-run table,
 * and shrine blessings. Keyed by the Player object rather than the socket id so
 * it survives a reconnect, which re-keys the player under a new id.
 */
type RunData = {
  kills: number;
  eliteKills: number;
  healingDone: number;
  revives: number;
  combos: number;
  /** İkinci yetenek kullanımları (mücadele sayacı). */
  secondaryUses: number;
  blessings: BlessingId[];
  /** Blessings a shrine is currently offering this player, or null. */
  offer: BlessingId[] | null;
};

/** How often the in-run counters go out for the challenge tracker (4 s). */
const RUN_PROGRESS_EVERY_TICKS = TICK_RATE * 4;
/** DM_PERF=1 logs tick cost and broadcast size (see perfSample). */
const PERF_LOG = process.env.DM_PERF === '1';

/** How deep a Patlama chain may run (a blast that sets off another poisoned target). */
const DETONATE_CHAIN_LIMIT = 3;

// A monster stays awake while any player is this close, even outside its spawn room.
// Slightly beyond a screen width so nothing visibly pops into motion.
// Each permanent upgrade can be bought this many times per run.
const SHOP_UPGRADE_LIMIT = 2;

// Shield Wall's taunt. Enough threat to pull a monster off a teammate at melee
// range, not enough to hold it from across the room.
const TAUNT_RADIUS = SKILL_GEO.tauntRadius; // [aim] önizleme aynı sayıyı okur
const TAUNT_THREAT = 220;

/** How long a poison tick keeps the player flagged, for the debuff bar. */
const POISON_STATUS_TICKS = 40;

/** Everyone alive within this radius of a kill shares its XP (tiles, squared). */
const XP_SHARE_RADIUS_SQ = 16 * 16;

/** Clamp a client-supplied meta bonus into its designed range. */
function clampMeta(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

// Which boss stands where — story bosses, Bekçi mini-bosses, and the rotating
// pools of Boss Koşusu and Sonsuz Derinlik — is data: shared/bosses.ts.

function isSpawnBlocked(t: TileType | undefined): boolean {
  return t === undefined || t === 'wall' || t === 'void' || t === 'door' || t === 'door_locked' || t === 'door_sealed';
}

const MONSTER_ACTIVATION_RADIUS = 14; // tiles
const MONSTER_ACTIVATION_RADIUS_SQ = MONSTER_ACTIVATION_RADIUS * MONSTER_ACTIVATION_RADIUS;

/** Pick a random monster type from a weighted pool. */
function pickWeightedMonster(pool: WeightedMonster[]): MonsterType {
  const totalWeight = pool.reduce((sum, entry) => sum + entry.weight, 0);
  let roll = Math.random() * totalWeight;
  for (const entry of pool) {
    roll -= entry.weight;
    if (roll <= 0) return entry.type;
  }
  return pool[pool.length - 1].type;
}

// --- Game constants ---
// Long enough for a phone to drop Wi-Fi, switch to mobile data and come back.
const RECONNECT_TIMEOUT_MS = RECONNECT_WINDOW_MS; // [rejoin]
/** [stable] Üst üste bu kadar tick (~3 sn) hata veren oda kurtarılır. */
const TICK_ERROR_LIMIT = 60;
// Room population constants live in shared/constants.ts so they can be
// verified — Swarm's whole effect depends on the per-room cap.
const AOE_DAMAGE_MULTIPLIER = 0.6;
const MAX_CHAT_LENGTH = 100;

let nextLootId = 0;
/** Test hook (scripts/bot-check.ts): restart the loot id counter so seeded runs do not depend on run order. */
export function resetLootIds(): void { nextLootId = 0; }

const generateLootId = (): string => {
  nextLootId += 1;
  return `l${nextLootId.toString(36)}`;
};

/** Lava: a cost you can choose to pay, not an instant death. */
const LAVA_DAMAGE = 8;
/** Ticks between lava hits — 20 TPS, so roughly twice a second. */
const LAVA_DAMAGE_INTERVAL = 10;
/** Water drag. Refreshed while standing in it, expires shortly after leaving. */
const WATER_SLOW_MULT = 0.62;
const WATER_SLOW_TICKS = 6;
/** How close a player must be to be credited for a lava kill. */
const LAVA_CREDIT_RADIUS = 9;

/** A solo pause lifts itself after this long (a forgotten tab does not hold the room forever). */
const PAUSE_MAX_MS = 15 * 60 * 1000;

export class GameRoom {
  public readonly roomCode: string;
  public isSolo: boolean;
  /** [nav] Canavar yön bulma: oyuncu akış alanları, ayrışma, kuşatma yuvaları. */
  private readonly nav = new MonsterNav();
  private readonly io: Server;
  private phase: GamePhase;
  private tick: number;
  /** Next tick each player may take lava damage on — see applyHazardTile. */
  private readonly lavaTickAt: Map<string, number> = new Map();
  /** Reused per tick: who is currently being revived. Avoids a per-tick Set. */
  private gameLoopTimer: ReturnType<typeof setInterval> | null;
  /** Solo pause (handlePause): the socket that paused, and when. */
  private pausedBy: string | null = null;
  private pausedFrames = 0;
  private pausedAt = 0;

  private players: Map<string, Player>;
  private monsters: Map<string, Monster>;
  private projectiles: Map<string, Projectile>;
  private loot: Map<string, LootState>;
  private readyStates: Map<string, ReadyState>;
  private playerInputs: Map<string, PlayerInput>;
  private disconnectedPlayers: Map<string, { name: string; timeout: ReturnType<typeof setTimeout> }>;

  private tiles: TileType[][];
  private rooms: DungeonRoom[];
  private currentRoomId: number;
  private openedChests: Set<string> = new Set();

  private currentFloor: number;
  private floorAdvancedThisTick: boolean;
  /** Game mode — chosen like the difficulty, fixed once the run starts (shared/modes.ts). */
  private mode: GameModeId = DEFAULT_MODE;
  /** RNG for map generation, room hand-out and modifier rolls; seeded in Günlük Sefer. */
  private mapRng: Rng = Math.random;
  /** UTC day key the daily run was seeded with ('' outside daily mode). */
  private dailySeed = '';
  /** Layout archetype of the current floor. */
  private currentLayout: LayoutId = 'classic';
  /** Boss type rolled for the current floor (endless floors past 10 pick at random). */
  private currentBossType: MonsterType = 'boss_demon';
  /** Development aid: floor forced by DM_START_FLOOR, or 0. */
  private readonly devStartFloor: number;
  /** Development aid: DM_GOD=1 keeps the party at full health; DM_GOD=<name> only that player. */
  private readonly devGod: boolean;
  /** Development aid (DM_BOSS_ROOM=1): rest of a boss floor counts as cleared, party starts just outside the boss door. */
  private readonly devBossRoom: boolean;
  /** DM_BOSS_ROOM=2: boss'suz katta takım merdivenin iki karo solunda başlar (iniş ve dükkân denemesi). */
  private readonly devByStairs: boolean;
  private readonly devGodName: string;
  /** Development aid (DM_BOSS_HP=0.05): floor bosses spawn at this share of their health (1: full). */
  private readonly devBossHp: number;
  /** Development aid: monsters forced by DM_SPAWN, placed around the start point. */
  private readonly devSpawn: { type: MonsterType; hp: number }[] = [];
  /** Development aid: layout forced by DM_LAYOUT, for looking at one archetype. */
  private readonly devLayout: LayoutId | undefined;
  /** Dev aid: drop a weapon next to the start of every floor (DM_WEAPON_DROPS=1). */
  private readonly devWeaponDrops: boolean;
  /** Per-room walkable spawn tiles (x, y pairs), rebuilt each floor. */
  private readonly roomSpawnTiles: Map<number, number[]> = new Map();
  private floorHpMultiplier: number;
  private floorAttackMultiplier: number;
  private playerCount: number;
  private shopReadyPlayers: Set<string> = new Set();
  /** Per-player, per-item purchase counts for permanent upgrades this run. */
  private readonly shopPurchaseCounts: Map<string, Map<string, number>> = new Map();
  private shopTimeout: ReturnType<typeof setTimeout> | null = null;
  /** The stock currently on offer, and how many times it has been re-rolled. */
  private shopStock: ShopItem[] = [];
  private shopRerollCount = 0;
  private currentFloorModifiers: FloorModifier[] = [];
  private bossPhaseTracker: Map<string, number> = new Map();
  /** Boss room stays sealed until the rest of the floor is cleared. */
  private bossRoomOpened = false;
  /** [boss-wake] A human has stepped onto the boss room floor this floor (or there are no humans). */
  private bossEngaged = false;

  /** Run difficulty tier — chosen in the lobby / at class select, fixed once the run starts. */
  private difficulty: DifficultyId = DEFAULT_DIFFICULTY;
  /** Cached definition of `difficulty` so hot paths do not re-look it up. */
  private diff: DifficultyDef = difficultyDef(DEFAULT_DIFFICULTY);
  /** Socket id of the player who may change room settings. */
  private hostId = '';
  private readonly runData: Map<Player, RunData> = new Map();
  /** [leaderboard] Cihaz profil kimliği (sınıf seçiminde gelir); yeniden bağlanmada oyuncu nesnesiyle kalır. */
  private readonly profileIds: WeakMap<Player, string> = new WeakMap();
  private runSummarySent = false;
  /** ISO week the weekly run was seeded with ('' outside Haftalık Sefer). */
  private weeklyKey = '';
  /** Identifies this run in its summary, so a client never applies one twice. */
  private runId = '';
  /** Party-wide counters behind the challenges (shared/challenges.ts). */
  private partyFacts: RunPartyFacts = GameRoom.emptyPartyFacts();
  /** Downs on the floor in progress: zero at the end means a flawless floor. */
  private floorDowns = 0;
  private runStartTick = 0;
  private bossFightStartTick = 0;
  /** [threshold] Next tick each room may answer a doorway attacker. */
  private readonly thresholdAt = new Map<number, number>();
  /** [threshold] Next tick each attacker may get another threshold answer. */
  private readonly thresholdAttackerAt = new Map<string, number>();
  private detonateDepth = 0;

  // Reusable buffers to avoid per-tick allocations
  private readonly _roomCountsMap = new Map<number, number>();
  private readonly _activeRoomIds = new Set<number>();
  private readonly _monsterTargetsBuf: Array<{ position: { x: number; y: number }; alive: boolean }> = [];
  private readonly _alivePlayersBuf: Array<{ id: string; position: Vec2; alive: boolean }> = [];
  /** [spacing] Takım ayrışması tamponu. */
  private readonly _spacingBuf: Player[] = [];

  // Damage event batch buffer — accumulated per tick, flushed at end
  private readonly _damageBatch: DamageEventMeta[] = [];

  // Reusable removal buffers (avoids allocation per tick)
  private readonly _projRemoveBuf: string[] = [];
  private readonly _lootRemoveBuf: string[] = [];

  // Spatial lookup: tileRoomGrid[y][x] = roomId (-1 = no room) — built once per floor
  private tileRoomGrid: Int16Array[] = [];

  // --- AI companions (server/BotController.ts) ---
  /** One controller per bot, keyed by the bot's player id. */
  private readonly bots: Map<string, BotController> = new Map();
  /** The room was created solo and turned co-op by adding a bot; removing the last one turns it back. */
  private soloOrigin = false;
  /** [resume] Sefer imzası doğrulanamayan bir kayıttan kuruldu: liderliğe sayılmaz. */
  private resumedUnsigned = false;
  /** [duel] Maç sonucu (endRun'dan önce DuelDirector yazar). */
  private duelResult: ModeResult | undefined;
  /** Rooms a human has stood in this floor — bots follow in, they never open a fight themselves. */
  private readonly humanRooms: Set<number> = new Set();
  /** Tick each loot item was first seen: bots leave fresh drops to the humans. */
  private readonly lootSeenAt: Map<string, number> = new Map();
  private readonly botBuyBuf: string[] = [];
  /** What the bots see. One object, refreshed in place every tick. */
  private readonly botWorld: BotWorld;

  private onEmpty: (code: string) => void;
  /** Ground zones and other non-projectile class skills (Haydut, Simyacı). */
  private readonly skills: SkillEffects;
  /** Hamleler: Kusursuz Kaçış, Savuşturma, Işık Patlaması, Gölge İşareti (server/CombatMoves.ts). */
  private readonly combatMoves: CombatMoves;
  /** The narrow surface skills and weapon effects act through. */
  private readonly skillHost: SkillHost;
  /** Content pack 2: ground dangers, summons, support links (ContentDirector.ts). */
  private readonly content: ContentDirector;
  /** In-run build: relics, level-up cards, sets, evolutions (RelicEffects.ts). */
  private readonly relics: RelicEffects;
  /** Moda özel kurallar (server/ModeDirector.ts). */
  private readonly modes: ModeDirector;
  /** Sefer içi olaylar (server/EventDirector.ts). */
  private readonly events: EventDirector;
  /** Bulmaca ve zamanlama odaları (server/PuzzleDirector.ts). */
  private readonly puzzles: PuzzleDirector;
  /** DM_ROOM=<tür>: her katta başlangıca en yakın sığan odaya bu bulmaca. */
  private readonly devRoom: PuzzleKind | undefined;
  /** [coop] Takım sistemleri (server/CoopDirector.ts). */
  private readonly coop: CoopDirector;
  /** Kat keşfi ve tempo: kasalar, sayfalar, perde odası, yol (server/FloorDirector.ts). */
  private readonly floors: FloorDirector;
  /** [well] Dilek Kuyusu. */
  private readonly wells: WellDirector;
  /** [loot] Oto toplama, silahın kendiliğinden kuşanılması, envanter (server/LootDirector.ts). */
  private readonly lootDir: LootDirector;
  /** [training] Antrenman: kuklalar, panel eylemleri (server/TrainingDirector.ts). */
  private readonly training: TrainingDirector;
  /** [duel] Düello 1v1 / 2v2: takımlar, raunt, PvP hasar yolu, halka (server/DuelDirector.ts). */
  private readonly duel: DuelDirector;

  constructor(io: Server, roomCode: string, onEmpty: (code: string) => void) {
    this.io = io;
    this.roomCode = roomCode;
    this.isSolo = false;
    this.phase = 'lobby';
    this.tick = 0;
    this.gameLoopTimer = null;

    this.players = new Map();
    this.monsters = new Map();
    this.projectiles = new Map();
    this.loot = new Map();
    this.readyStates = new Map();
    this.playerInputs = new Map();
    this.disconnectedPlayers = new Map();

    this.tiles = [];
    this.rooms = [];
    this.currentRoomId = 0;
    // DM_START_FLOOR / DM_MODE are development aids for looking at later floors and
    // other modes without clicking through; both are ignored in production.
    const dev = process.env.NODE_ENV !== 'production';
    this.devStartFloor = dev ? Math.min(200, Math.max(0, Math.floor(Number(process.env.DM_START_FLOOR) || 0))) : 0;
    if (dev && isGameModeId(process.env.DM_MODE)) this.mode = process.env.DM_MODE;
    const devLayout = process.env.DM_LAYOUT;
    this.devWeaponDrops = dev && process.env.DM_WEAPON_DROPS === '1';
    this.devLayout = dev && devLayout !== undefined && devLayout in LAYOUT_INFO ? (devLayout as LayoutId) : undefined;
    this.devGod = dev && !!process.env.DM_GOD;
    this.devBossRoom = dev && (process.env.DM_BOSS_ROOM === '1' || process.env.DM_BOSS_ROOM === '2');
    this.devByStairs = this.devBossRoom && process.env.DM_BOSS_ROOM === '2';
    this.devGodName = this.devGod && process.env.DM_GOD !== '1' ? process.env.DM_GOD ?? '' : '';
    const devBossHp = Number(process.env.DM_BOSS_HP);
    this.devBossHp = dev && devBossHp > 0 && devBossHp < 1 ? Math.max(0.01, devBossHp) : 1;
    // DM_SPAWN=minotaur,boss_hag@0.4 — put these next to the start point on every
    // floor (optionally at a fraction of their health, to look at a boss phase).
    if (dev && process.env.DM_SPAWN) {
      for (const entry of process.env.DM_SPAWN.split(',')) {
        const [name, ratio] = entry.trim().split('@');
        if (name in MONSTER_STATS) {
          this.devSpawn.push({ type: name as MonsterType, hp: Math.min(1, Math.max(0.01, Number(ratio) || 1)) });
        }
      }
    }
    this.currentFloor = 1;
    this.floorAdvancedThisTick = false;
    this.floorHpMultiplier = 1.0;
    this.floorAttackMultiplier = 1.0;
    this.playerCount = 1;
    this.onEmpty = onEmpty;
    this.botWorld = {
      tiles: this.tiles,
      rooms: this.rooms,
      roomGrid: this.tileRoomGrid,
      roomBlocked: new Uint8Array(256),
      players: this.players,
      monsters: this.monsters,
      projectiles: this.projectiles,
      loot: this.loot,
      lootSeenAt: this.lootSeenAt,
      tick: 0,
      stairsX: -1,
      stairsY: -1,
      stairsWaitTicks: 0,
      dangers: () => this.content.dangerStates(),
      puzzleBlocked: new Uint8Array(256),
      plateFor: (player, slot) => this.puzzles.plateFor(player, slot),
      // [coop] takım odası görevi ve "saldır" işareti
      coopDuty: (player) => this.coop.botDuty(player),
      pingFocus: () => this.coop.attackPingTarget(),
      powerOrbs: () => this.content.powerups.orbList(), // [enemies]
    };
    this.skillHost = {
      monsters: this.monsters,
      players: this.players,
      findPlayer: (playerId) => this.findPlayerById(playerId),
      hitMonster: (monsterId, monster, rawDamage, owner, ownerId, opts) =>
        this.skillHitMonster(monsterId, monster, rawDamage, owner, ownerId, opts),
      allies: (a, b) => this.duel.allies(a, b), // [duel]
      healPlayer: (target, amount, sourceId) => {
        if (!this.duel.allies(target.state.id, sourceId)) return; // [duel] rakibe şifa yok
        const prevHp = target.state.hp;
        target.state.hp = Math.min(target.state.maxHp, target.state.hp + amount);
        const healed = target.state.hp - prevHp;
        if (healed > 0) this.queueDamage(target.state.id, healed, sourceId, { isHeal: true, damageType: 'holy' });
      },
      // Hamleler: Simyacı'nın Kaynatma'sı (shared/moves.ts).
      catalyze: (pos, ownerId) => this.skills.catalyze(pos, ownerId),
    };
    this.skills = new SkillEffects(this.skillHost);
    // --- Hamleler (server/CombatMoves.ts) ---
    this.combatMoves = new CombatMoves({
      ...this.skillHost,
      label: (targetId, label, sourceId) => this.queueDamage(targetId, 0, sourceId, { label }),
      marker: (kind, ownerId, position, radius) => this.skills.addMarker(kind, ownerId, position, radius),
    });
    // --- /Hamleler ---
    // --- Kalıntı yükü (server/RelicEffects.ts) ---
    this.relics = new RelicEffects({
      ...this.skillHost,
      floor: () => this.currentFloor,
      partySize: () => this.players.size,
      chat: (playerId, text) => this.io.to(this.roomCode).emit('chat:message', { playerId, name: 'Sistem', text }),
      emitBuildPick: (playerId, cardId) => this.io.to(this.roomCode).emit('game:build_pick', { playerId, cardId }),
      emitEvolution: (playerId, evolutionId) => this.io.to(this.roomCode).emit('game:evolution', { playerId, evolutionId }),
    });
    this.content = new ContentDirector({
      monsters: this.monsters,
      players: this.players,
      getTiles: () => this.tiles,
      getFloor: () => this.currentFloor,
      findRoom: (roomId) => this.rooms.find((r) => r.id === roomId),
      roomAt: (pos) => {
        const id = this.getRoomAtPosition(pos);
        return id === null ? undefined : this.rooms.find((r) => r.id === id);
      },
      spawnMonster: (type, pos, room) => this.createScaledMonster(type, pos, room),
      safePoint: (room, pos) => this.safePoint(room, pos),
      hurtPlayer: (player, rawDamage, sourceId, opts) => {
        // [skill] Set-up danger zones are telegraphed: standing in one is punished (heavyHitMult).
        const scaled = Math.floor(rawDamage * this.incomingDamageMult() * this.diff.monsterDamage * this.diff.heavyHitMult);
        const result = player.takeDamage(scaled, 'boss');
        if (result.absorbed) this.queueDamage(player.state.id, 0, sourceId, { label: 'barrier' });
        const landed = !result.dodged && result.effectiveDamage > 0;
        if (landed) {
          const kx = player.state.position.x - opts.fromX;
          const ky = player.state.position.y - opts.fromY;
          if (opts.knockback && opts.knockback > 0) player.applyKnockback(kx, ky, opts.knockback, 5);
          this.queueDamage(player.state.id, result.effectiveDamage, sourceId, {
            kx, ky, shake: opts.shake ?? 0.5, damageType: opts.damageType,
          });
        }
        if (!player.state.alive) this.handlePlayerDeath(player);
        return landed;
      },
      dropLoot: (pos) => this.dropLoot(pos),
      dropTreasure: (pos, goldMult, withBoost) => this.dropTreasure(pos, goldMult, withBoost),
      announce: (text) => {
        this.io.to(this.roomCode).emit('chat:message', { playerId: 'system', name: 'Sistem', text });
      },
      bossSay: (monsterId, bossType, dialogue, phase) => {
        this.io.to(this.roomCode).emit('game:boss_dialogue', { monsterId, bossType, dialogue, phase });
      },
      // [enemies] difficulty tier and monster heal numbers
      difficulty: () => this.diff,
      healNumber: (monsterId, amount) => this.queueDamage(monsterId, amount, monsterId, { isHeal: true }),
      lootItems: () => this.loot,
      allies: (a, b) => this.duel.allies(a, b), // [duel]
    });
    // --- Mod ve olay yönetmenleri (ModeDirector, EventDirector) ---
    const emitRunEvent = (e: RunEventPayload): void => {
      this.io.to(this.roomCode).emit('game:run_event', e);
    };
    this.modes = new ModeDirector({
      monsters: this.monsters,
      players: this.players,
      getMode: () => this.mode,
      getTick: () => this.tick,
      getRooms: () => this.rooms,
      spawnMonster: (type, pos, room) => this.createScaledMonster(type, pos, room),
      spawnPoint: (room) => this.spawnPoint(room),
      setFloorScaling: (hp, attack) => { this.floorHpMultiplier = hp; this.floorAttackMultiplier = attack; },
      giveXp: (player, amount) => this.giveXp(player, amount),
      revivePlayer: (player, hpFrac) => this.revivePlayer(player, hpFrac),
      emit: emitRunEvent,
      endRun: (outcome) => this.endRun(outcome),
    });
    this.events = new EventDirector({
      monsters: this.monsters,
      players: this.players,
      getMode: () => this.mode,
      getTick: () => this.tick,
      eventFloor: () => (this.mode === 'horde' ? this.modes.hordeTierNow() : this.currentFloor),
      isSolo: () => this.isSolo,
      getRooms: () => this.rooms,
      getTiles: () => this.tiles,
      seedKey: () => (this.dailySeed ? `daily:${this.dailySeed}` : this.weeklyKey ? `weekly:${this.weeklyKey}` : ''),
      roomKey: () => this.roomCode,
      roomAt: (pos) => {
        const id = this.getRoomAtPosition(pos);
        return id === null ? undefined : this.rooms.find((r) => r.id === id);
      },
      spawnMonster: (type, pos, room) => this.createScaledMonster(type, pos, room),
      safePoint: (room, pos) => this.safePoint(room, pos),
      spawnLoot: (type, pos, value) => this.spawnLoot(type, pos, value),
      dropTreasure: (pos, goldMult, withBoost) => this.dropTreasure(pos, goldMult, withBoost),
      dropWeapon: (pos) => {
        const def = rollWeaponDrop(this.partyClasses(), this.weaponsInPlay());
        if (!def) return false;
        this.spawnWeaponLoot(def.id, pos);
        return true;
      },
      goldValue: () => Math.max(1, Math.round(goldValueForFloor(this.mode === 'horde' ? this.modes.hordeTierNow() : this.currentFloor)
        * this.diff.gold * this.runMult('gold'))),
      giveXp: (player, amount) => this.giveXp(player, amount),
      revivePlayer: (player, hpFrac) => this.revivePlayer(player, hpFrac),
      emit: emitRunEvent,
      eventCompleted: () => this.modes.onEventCompleted(),
    });
    // --- Bulmaca odaları (server/PuzzleDirector.ts) ---
    this.devRoom = dev && isPuzzleKind(process.env.DM_ROOM) ? process.env.DM_ROOM : undefined;
    this.puzzles = new PuzzleDirector({
      players: this.players,
      getRooms: () => this.rooms,
      getTiles: () => this.tiles,
      getFloor: () => this.currentFloor,
      hurtPlayer: (player, rawDamage, sourceId, opts) => {
        const scaled = Math.floor(rawDamage * this.incomingDamageMult() * this.diff.monsterDamage);
        const result = player.takeDamage(scaled);
        const landed = !result.dodged && result.effectiveDamage > 0;
        if (landed) {
          const kx = player.state.position.x - opts.fromX;
          const ky = player.state.position.y - opts.fromY;
          if (opts.knockback && opts.knockback > 0) player.applyKnockback(kx, ky, opts.knockback, 5);
          this.queueDamage(player.state.id, result.effectiveDamage, sourceId, { kx, ky, shake: 0.35, damageType: opts.damageType });
        }
        if (!player.state.alive) this.handlePlayerDeath(player);
        return landed;
      },
      safePoint: (room, pos) => this.safePoint(room, pos),
      spawnLoot: (type, pos, value) => this.spawnLoot(type, pos, value),
      dropWeapon: (pos) => {
        const def = rollWeaponDrop(this.partyClasses(), this.weaponsInPlay());
        if (def) this.spawnWeaponLoot(def.id, pos);
      },
      goldPile: () => Math.round(goldValueForFloor(this.currentFloor) * this.diff.gold),
      announce: (text) => {
        this.io.to(this.roomCode).emit('chat:message', { playerId: 'system', name: 'Sistem', text });
      },
      chestOpened: (x, y) => this.io.to(this.roomCode).emit('game:chest_opened', { x, y }),
    });
    // --- /Bulmaca odaları ---
    // --- [loot] Ganimet akışı (server/LootDirector.ts) ---
    this.lootDir = new LootDirector({
      loot: this.loot,
      players: this.players,
      getTick: () => this.tick,
      mayTakeLoot: (player, lootId) => this.coop.mayTakeLoot(player, lootId),
      onWeaponChanged: (player) => this.relics.checkEvolution(player),
      spawnWeaponLoot: (id, pos) => this.spawnWeaponLoot(id, pos),
    });
    // --- [coop] Takım sistemleri (server/CoopDirector.ts) ---
    this.coop = new CoopDirector({
      players: this.players,
      monsters: this.monsters,
      loot: this.loot,
      projectiles: this.projectiles,
      skills: this.skillHost,
      getTick: () => this.tick,
      getFloor: () => this.currentFloor,
      getMode: () => this.mode,
      getTiles: () => this.tiles,
      getRooms: () => this.rooms,
      isSolo: () => this.isSolo,
      getInput: (key) => this.playerInputs.get(key),
      zones: () => this.skills.getZonesRecord(),
      roomAt: (pos) => {
        const id = this.getRoomAtPosition(pos);
        return id === null ? undefined : this.rooms.find((r) => r.id === id);
      },
      spawnTiles: (roomId) => this.roomSpawnTiles.get(roomId),
      safePoint: (room, pos) => this.safePoint(room, pos),
      spawnLoot: (type, pos, value) => this.spawnLoot(type, pos, value),
      dropWeapon: (pos) => {
        const def = rollWeaponDrop(this.partyClasses(), this.weaponsInPlay());
        if (def) this.spawnWeaponLoot(def.id, pos);
      },
      goldValue: () => Math.max(1, Math.round(goldValueForFloor(this.currentFloor) * this.diff.gold * this.runMult('gold'))),
      giveXp: (player, amount) => this.giveXp(player, amount),
      creditRevive: (player) => { this.getRunData(player).revives += 1; },
      announce: (text) => {
        this.io.to(this.roomCode).emit('chat:message', { playerId: 'system', name: 'Sistem', text });
      },
    });
    // --- /[coop] ---
    // --- Kat keşfi (server/FloorDirector.ts) ---
    this.floors = new FloorDirector({
      monsters: this.monsters,
      players: this.players,
      projectiles: this.projectiles,
      getMode: () => this.mode,
      getTick: () => this.tick,
      getFloor: () => this.currentFloor,
      isSolo: () => this.isSolo,
      hostId: () => this.hostId,
      getRooms: () => this.rooms,
      getTiles: () => this.tiles,
      seedKey: () => (this.dailySeed ? `daily:${this.dailySeed}` : this.weeklyKey ? `weekly:${this.weeklyKey}` : ''),
      roomKey: () => this.roomCode,
      roomAt: (pos) => {
        const id = this.getRoomAtPosition(pos);
        return id === null ? undefined : this.rooms.find((r) => r.id === id);
      },
      safePoint: (room, pos) => this.safePoint(room, pos),
      spawnMonster: (type, pos, room) => this.createScaledMonster(type, pos, room),
      spawnLoot: (type, pos, value) => this.spawnLoot(type, pos, value),
      dropTreasure: (pos, goldMult, withBoost) => this.dropTreasure(pos, goldMult, withBoost),
      dropWeapon: (pos) => {
        const def = rollWeaponDrop(this.partyClasses(), this.weaponsInPlay());
        if (!def) return false;
        this.spawnWeaponLoot(def.id, pos);
        return true;
      },
      goldValue: () => Math.max(1, Math.round(goldValueForFloor(this.currentFloor) * this.diff.gold * this.runMult('gold'))),
      giveXp: (player, amount) => this.giveXp(player, amount),
      hurtPlayer: (player, rawDamage, sourceId, opts) => {
        const scaled = Math.floor(rawDamage * this.incomingDamageMult() * this.diff.monsterDamage);
        const result = player.takeDamage(scaled);
        const landed = !result.dodged && result.effectiveDamage > 0;
        if (landed) {
          this.queueDamage(player.state.id, result.effectiveDamage, sourceId, {
            kx: player.state.position.x - opts.fromX, ky: player.state.position.y - opts.fromY, shake: 0.4, damageType: opts.damageType,
          });
        }
        if (!player.state.alive) this.handlePlayerDeath(player);
        return landed;
      },
      offerRelics: (player, source) => this.relics.offerRelics(player, source),
      emit: (note) => this.io.to(this.roomCode).emit('game:floor_note', note),
      emitPathOffer: (offer) => this.io.to(this.roomCode).emit('game:path_offer', offer),
    });
    // --- /Kat keşfi ---
    // [well] Dilek Kuyusu (server/WellDirector.ts).
    this.wells = new WellDirector({
      players: this.players,
      goldValue: () => Math.max(1, Math.round(goldValueForFloor(this.currentFloor) * this.diff.gold * this.runMult('gold'))),
      spawnLoot: (type, pos, value) => this.spawnLoot(type, pos, value),
      dropOrb: (pos, kind) => this.content.powerups.drop(pos, kind),
      offerRelicsToAll: () => this.relics.offerRelicsToAll('altar'),
      emit: (note) => this.io.to(this.roomCode).emit('game:floor_note', note),
    });
    const announce = (text: string): void => {
      this.io.to(this.roomCode).emit('chat:message', { playerId: 'system', name: 'Sistem', text });
    };
    // [training] Antrenman (server/TrainingDirector.ts).
    this.training = new TrainingDirector({
      players: this.players,
      monsters: this.monsters,
      getMode: () => this.mode,
      getTick: () => this.tick,
      getRooms: () => this.rooms,
      spawnMonster: (type, pos, room, floor) => this.createScaledMonster(type, pos, room, floor),
      safePoint: (room, pos) => this.safePoint(room, pos),
      relics: this.relics,
      grantLevel: (player, level) => this.grantLevel(player, level),
      announce,
    });
    // [duel] Düello (server/DuelDirector.ts).
    this.duel = new DuelDirector({
      players: this.players,
      monsters: this.monsters,
      getMode: () => this.mode,
      getTick: () => this.tick,
      getRooms: () => this.rooms,
      safePoint: (room, pos) => this.safePoint(room, pos),
      relics: this.relics,
      grantLevel: (player, level) => this.grantLevel(player, level),
      addBot: () => this.addBot(this.hostId),
      clearField: () => {
        this.projectiles.clear();
        this.skills.clear();
        this.content.clear();
        this.loot.clear();
      },
      dropOrb: (pos, kind) => this.content.powerups.drop(pos, kind),
      pushDamage: (targetId, damage, sourceId, meta) => this.queueDamage(targetId, damage, sourceId, meta),
      playerDied: (player) => this.handlePlayerDeath(player),
      announce,
      endRun: (result) => { this.duelResult = result; this.endRun('victory'); },
    });
  }

  /** [training] Antrenman paneli: sınıf, seviye, tılsım, silah, kukla… (server/TrainingDirector.ts). */
  handleTrainingAction(socketId: string, raw: unknown): boolean {
    if (this.mode !== 'training' || (this.phase !== 'playing' && this.phase !== 'boss')) return false;
    const action = sanitizeTrainingAction(raw);
    const player = this.players.get(socketId);
    if (!action || !player) return false;
    return this.training.handleAction(player, action);
  }

  /** [duel] Lobide / sınıf seçiminde takım tercihi; maç başında takımlar bundan kurulur. */
  handleDuelTeam(socketId: string, team: unknown): boolean {
    if (this.phase !== 'lobby' && this.phase !== 'class_select') return false;
    const player = this.players.get(socketId);
    // [duel-team-cs] Sınıf seçiminde "Hazırım" dedikten sonra takım kilitli.
    if (!player || this.readyStates.get(socketId)?.ready) return false;
    if (!this.duel.setTeamPref(player.state.id, team)) return false;
    this.broadcastDifficulty();
    return true;
  }

  /** [coop] İstemcinin takım olayı (işaret, söz, zar, oy, bağış). */
  handleCoopAction(socketId: string, action: CoopAction): boolean {
    if (this.phase !== 'playing' && this.phase !== 'boss') return false;
    return this.coop.handleAction(socketId, action);
  }

  // --- Mod / olay yardımcıları (ModeDirector, EventDirector) ---

  /** Lanet ve kat olayı çarpanları birlikte. */
  private runMult(kind: RunMultKind): number {
    return this.modes.mult(kind) * this.events.mult(kind) * this.floors.mult(kind);
  }

  /** XP ver; seviye atladıysa duyur ve yetenek seçimini sun. */
  private giveXp(player: Player, amount: number): void {
    if (amount <= 0) return;
    if (player.addXp(amount)) {
      this.io.to(this.roomCode).emit('game:level_up', { playerId: player.state.id, level: player.state.level });
      this.offerPendingTalent(player);
    }
  }

  /** Düşmüş oyuncuyu yerinde kaldır, canının bu oranıyla. */
  private revivePlayer(player: Player, hpFrac: number): void {
    if (!player.state.alive) player.revive();
    player.state.hp = Math.max(player.state.hp, Math.ceil(player.state.maxHp * hpFrac));
  }

  /** Sefer moddan biter (Hız Koşusu süresi, Kuşatma zaferi). */
  private endRun(outcome: 'victory' | 'defeat'): void {
    if (this.phase !== 'playing' && this.phase !== 'boss') return;
    this.emitRunSummary(outcome);
    this.setPhase(outcome);
    this.io.to(this.roomCode).emit(outcome === 'victory' ? 'game:victory' : 'game:defeat');
    this.stopGameLoop();
  }

  /** Lanetli Sefer: oda sahibi seferden önce lanet seçer (shared/curses.ts). */
  handleSetCurses(socketId: string, curses: unknown): boolean {
    if (this.phase !== 'lobby' && this.phase !== 'class_select') return false;
    if (socketId !== this.hostId) return false;
    this.modes.setCurses(curses);
    this.broadcastDifficulty();
    return true;
  }

  getCurses(): CurseLoadout {
    return this.modes.getCurses();
  }

  private findPlayerById(playerId: string): Player | undefined {
    for (const p of this.players.values()) {
      if (p.state.id === playerId) return p;
    }
    return undefined;
  }

  /**
   * One monster hit from a non-projectile class skill. Mirrors what the
   * projectile path does — outgoing multiplier, threat, lifesteal, damage
   * number, kill — so a dash or an acid pool is a first-class damage source.
   */
  private skillHitMonster(
    monsterId: string, monster: Monster, rawDamage: number,
    owner: Player | undefined, ownerId: string, opts: SkillHitOptions,
  ): void {
    let dmg = rawDamage;
    let isCrit = false;
    if (owner && opts.canCrit) {
      dmg = Math.floor(dmg * owner.getOpportunityMult(monster.state.attackPhase, monster.state.staggerTicks));
      const crit = owner.rollCrit();
      if (crit.isCrit) {
        isCrit = true;
        dmg = Math.floor(dmg * crit.multiplier);
      }
    }
    if (owner && opts.damageType !== 'physical') {
      dmg = Math.floor(dmg * owner.getElementalDamageMult());
    }
    dmg = Math.floor(dmg * this.relics.outgoingMult(owner, monster, opts.damageType));
    const actual = monster.takeDamage(
      Math.floor(dmg * this.outgoingDamageMult()), isCrit ? 'crit' : opts.severity, opts.damageType, ownerId,
      owner ? { comboMult: owner.blessingMods.comboDamageMult } : undefined,
    );
    // Same bookkeeping as a projectile hit, so a slam can shatter a chilled
    // target and an ember patch can set off a poisoned one.
    const label = this.afterPlayerHit(monster, owner, actual);
    monster.addThreat(ownerId, actual * (owner?.getThreatMult() ?? 1));
    if (owner) {
      owner.state.totalDamageDealt += actual;
      owner.applyLifesteal(actual);
    }
    if (opts.knockback > 0) monster.applyKnockback(opts.kx, opts.ky, opts.knockback);
    if (opts.burnTicks && actual > 0) monster.applyBurn(opts.burnTicks, ownerId);
    this.queueDamage(monsterId, actual, ownerId, {
      isCrit, damageType: opts.damageType, kx: opts.kx, ky: opts.ky, shake: opts.shake, label,
    });
    this.relics.onHit(owner, monsterId, monster, actual, opts.damageType, isCrit, false);
    if (!monster.state.alive) this.handleMonsterKilled(monster, ownerId);
  }

  /**
   * Apply rest-room regeneration and trap-room damage to players standing in them.
   * Runs on a 1s cadence (every 20 ticks).
   */
  private processSpecialRooms(): void {
    for (const player of this.players.values()) {
      if (!player.state.alive) continue;
      const roomId = this.getRoomAtPosition(player.state.position);
      if (roomId === null) continue;
      const room = this.rooms.find((r) => r.id === roomId);
      if (!room) continue;

      if (room.category === 'rest') {
        // Safe haven: steady regen so a battered party can actually recover
        // before pushing on.
        const before = player.state.hp;
        player.state.hp = Math.min(player.state.maxHp, player.state.hp + Math.ceil(player.state.maxHp * 0.04));
        player.state.mana = Math.min(player.state.maxMana, player.state.mana + Math.ceil(player.state.maxMana * 0.05));
        const healed = player.state.hp - before;
        if (healed > 0) {
          this.queueDamage(player.state.id, healed, player.state.id, { isHeal: true });
        }
      } else if (room.category === 'trap' && !room.cleared) {
        // Hazard floor: constant chip damage until the room is cleared, so the
        // extra loot it holds costs something to collect.
        const trapDamage = 3 + Math.floor(this.currentFloor * 0.7);
        const res = player.takeDamage(trapDamage, 'normal', 'dot');
        if (!res.dodged && res.effectiveDamage > 0) {
          this.queueDamage(player.state.id, res.effectiveDamage, 'trap', { shake: 0.25, damageType: 'fire' });
        }
        if (!player.state.alive) this.handlePlayerDeath(player);
      }
    }
  }

  /** Seal a room's doorways so its monsters cannot leak into the corridors. */
  private lockRoom(room: DungeonRoom): void {
    if (room.locked || room.cleared) return;
    room.locked = true;
    this.forEachDoorTile(room, (x, y) => {
      if (this.tiles[y][x] === 'door') this.tiles[y][x] = 'door_locked';
    });
  }

  private unlockRoom(room: DungeonRoom): void {
    if (!room.locked) return;
    room.locked = false;
    this.forEachDoorTile(room, (x, y) => {
      const t = this.tiles[y][x];
      if (t === 'door_locked' || t === 'door_sealed') this.tiles[y][x] = 'door';
    });
  }

  /** Seal a room against everyone, players included — used for the boss gate. */
  private sealRoom(room: DungeonRoom): void {
    if (room.locked) return;
    room.locked = true;
    this.forEachDoorTile(room, (x, y) => {
      if (this.tiles[y][x] === 'door') this.tiles[y][x] = 'door_sealed';
    });
  }

  /**
   * Visit the room's own border ring. DungeonGenerator.placeDoors carves doors on
   * the innermost row/column of the room itself, not on the ring outside it.
   */
  private forEachDoorTile(room: DungeonRoom, fn: (x: number, y: number) => void): void {
    const x0 = room.x;
    const y0 = room.y;
    const x1 = room.x + room.width - 1;
    const y1 = room.y + room.height - 1;
    for (let x = x0; x <= x1; x++) {
      if (this.tiles[y0]?.[x] !== undefined) fn(x, y0);
      if (this.tiles[y1]?.[x] !== undefined) fn(x, y1);
    }
    for (let y = y0; y <= y1; y++) {
      if (this.tiles[y]?.[x0] !== undefined) fn(x0, y);
      if (this.tiles[y]?.[x1] !== undefined) fn(x1, y);
    }
  }

  /** Spawn a reinforcement wave inside an already-active room. */
  private spawnWave(room: DungeonRoom): void {
    const clampedPlayers = Math.max(1, Math.min(4, this.playerCount));
    const pool = monsterPoolFor(this.themeFloor, this.mode === 'abyss');
    let count = waveMonsterCount(this.currentFloor, clampedPlayers); // [crowd] shared/constants.ts

    // Arena waves escalate, run on a clock, and the last one brings an elite.
    if (room.category === 'arena') {
      const wave = (room.arenaWave ?? 0) + 1;
      room.arenaWave = wave;
      count = Math.round(
        (ARENA_WAVE_BASE_COUNT + wave * ARENA_WAVE_COUNT_STEP) * (clampedPlayers > 1 ? ARENA_COOP_COUNT_MULT : 1),
      );
      room.arenaDeadlineTick = room.wavesRemaining > 0 ? this.tick + ARENA_WAVE_TICKS : 0;
      if (wave >= ARENA_WAVES) {
        const elite = this.createScaledMonster(this.pickEliteType(), this.safePoint(room, {
          x: room.centerX + 0.5 + (Math.random() - 0.5) * 2,
          y: room.centerY + 0.5 + (Math.random() - 0.5) * 2,
        }), room);
        elite.makeElite(this.currentFloor);
      }
    }

    const wavePack = composePack(pool, count);
    for (let i = 0; i < count; i++) {
      const type = wavePack[i];
      const pos = this.spawnPoint(room);
      const monster = new Monster(type, pos, room.id);
      monster.scaleForFloor(this.monsterHpMult, this.floorAttackMultiplier, this.currentFloor, this.modifierHpMult);
      if (this.isSolo) monster.scaleForSolo();
      monster.scaleForPlayerCount(clampedPlayers);
      if (this.hasModifier('haste_monsters')) monster.floorSpeedMultiplier = MODIFIER_EFFECTS.hasteSpeedMult;
      this.monsters.set(monster.state.id, monster);
      room.monsterIds.push(monster.state.id);
    }
    this.settleMonsters();

    this.io.to(this.roomCode).emit('game:wave_spawned', {
      roomId: room.id,
      wavesRemaining: room.wavesRemaining,
    });
  }

  /**
   * Reward for clearing a room. `game:room_cleared` previously granted nothing at
   * all, so the core loop had no payoff beyond the monsters' own drops.
   */
  private grantRoomClearReward(room: DungeonRoom): void {
    // Arena and champion rooms pay out a guaranteed, strong reward — the whole
    // point of opting into a harder fight is knowing what it buys.
    if (room.category === 'arena' || room.category === 'champion') {
      const isArena = room.category === 'arena';
      const cx = room.centerX + 0.5;
      const cy = room.centerY + 0.5;
      const piles = isArena ? ARENA_GOLD_PILES : CHAMPION_GOLD_PILES;
      const goldMult = isArena ? ARENA_GOLD_MULT : CHAMPION_GOLD_MULT;
      for (let i = 0; i < piles; i++) {
        const angle = (i / piles) * Math.PI * 2;
        this.spawnLoot('gold', { x: cx + Math.cos(angle) * 1.3, y: cy + Math.sin(angle) * 1.3 },
          Math.round(goldValueForFloor(this.currentFloor) * this.diff.gold * goldMult));
      }
      // One permanent attack boost per player, so nobody has to race for it.
      const boosts = Math.max(1, this.players.size);
      for (let slot = 0; slot < boosts; slot++) {
        const angle = (slot / boosts) * Math.PI * 2 + 0.6;
        this.spawnLoot('damage_boost', { x: cx + Math.cos(angle) * 0.8, y: cy + Math.sin(angle) * 0.8 }, LOOT_TABLE.damage_boost.value);
      }
      this.spawnLoot('health_potion', { x: cx, y: cy + 1.6 }, LOOT_TABLE.health_potion.value * 2);
      if (isArena) {
        room.featureUsed = true;
        room.arenaDeadlineTick = 0;
        this.partyFacts.arenasCleared += 1;
        this.io.to(this.roomCode).emit('game:arena_cleared', { roomId: room.id });
      }
    }

    const isTreasure = room.category === 'treasure';
    if (isTreasure || room.category === 'champion') {
      // Everyone gets their own relic pick — nobody races anybody for it.
      // Relic offers by chance, so a run lands near ten relics (build pace).
      if (Math.random() < (isTreasure ? BUILD_TUNING.treasureRelicChance : BUILD_TUNING.championRelicChance)) {
        this.relics.offerRelicsToAll(isTreasure ? 'treasure' : 'champion');
      }
      this.rollWeaponLoot(isTreasure ? 'treasure' : 'champion', this.safePoint(room, {
        x: room.centerX + 0.5, y: room.centerY - 0.9,
      }));
    }
    const drops = isTreasure ? 4 : 2;
    for (let i = 0; i < drops; i++) {
      this.dropLoot({
        x: room.centerX + (Math.random() - 0.5) * 2,
        y: room.centerY + (Math.random() - 0.5) * 2,
      });
    }

    // Small top-up so a clean clear is rewarded and chip damage does not compound
    // across a whole floor.
    const healPct = isTreasure ? 0.08 : 0.05;
    for (const player of this.players.values()) {
      if (!player.state.alive) continue;
      player.state.hp = Math.min(player.state.maxHp, player.state.hp + Math.floor(player.state.maxHp * healPct));
    }
  }

  /** True if any alive player is within MONSTER_ACTIVATION_RADIUS of this monster. */
  private isMonsterNearAnyPlayer(monster: Monster): boolean {
    const mx = monster.state.position.x;
    const my = monster.state.position.y;
    for (const p of this.players.values()) {
      if (!p.state.alive) continue;
      const dx = p.state.position.x - mx;
      const dy = p.state.position.y - my;
      if (dx * dx + dy * dy <= MONSTER_ACTIVATION_RADIUS_SQ) return true;
    }
    return false;
  }

  private posKey(x: number, y: number): string {
    return `${x},${y}`;
  }

  getPlayerCount(): number {
    return this.players.size;
  }

  getPhase(): GamePhase {
    return this.phase;
  }

  private static emptyPartyFacts(): RunPartyFacts {
    return {
      partySize: 0, durationSec: 0, floorsCleared: 0, flawlessFloors: 0, killsByFamily: emptyFamilyKills(),
      championKills: 0, bossKills: [], chestsOpened: 0, arenasCleared: 0, downs: 0, mutators: [],
    };
  }

  /** The title shown next to a player's name; validated by the caller (isTitleId). */
  handleSetTitle(socketId: string, title: TitleId | null): void {
    const player = this.players.get(socketId);
    if (!player) return;
    player.state.title = title ?? undefined;
    // Before the run the lobby list is fed by join events; in a run the next
    // state packet carries it.
    if (this.phase === 'lobby' || this.phase === 'class_select') {
      this.io.to(this.roomCode).emit('room:player_joined', { player: player.state });
    }
  }

  getDifficulty(): DifficultyId {
    return this.difficulty;
  }

  getHostId(): string {
    return this.hostId;
  }

  /** Tell one socket (a joiner) the current difficulty and who the host is. */
  sendDifficulty(socket: Socket): void {
    socket.emit('room:difficulty', { difficulty: this.difficulty, hostId: this.hostId, mode: this.mode, curses: this.modes.getCurses(), duelTeams: this.duel.teamPrefs() }); // [duel]
  }

  private broadcastDifficulty(): void {
    this.io.to(this.roomCode).emit('room:difficulty', { difficulty: this.difficulty, hostId: this.hostId, mode: this.mode, curses: this.modes.getCurses(), duelTeams: this.duel.teamPrefs() }); // [duel]
  }

  getMode(): GameModeId {
    return this.mode;
  }

  /**
   * Pick the run's mode. Same rules as the difficulty: host only, before the run
   * starts. A mode with a fixed tier (Günlük Sefer) sets the difficulty with it.
   * The value is validated by the caller (isGameModeId).
   */
  handleSetMode(socketId: string, mode: GameModeId): boolean {
    if (this.phase !== 'lobby' && this.phase !== 'class_select') return false;
    if (socketId !== this.hostId) return false;
    this.mode = mode;
    const fixed = modeDef(mode).fixedDifficulty;
    if (fixed) {
      this.difficulty = fixed;
      this.diff = difficultyDef(fixed);
    }
    this.broadcastDifficulty();
    return true;
  }

  /**
   * Pick the run's difficulty. Only the host may (in solo the only player is the
   * host), and only before the run starts — every multiplier is baked into the
   * monsters as they spawn, so changing it mid-run would be meaningless.
   * The value is validated by the caller (isDifficultyId).
   */
  handleSetDifficulty(socketId: string, difficulty: DifficultyId): boolean {
    if (this.phase !== 'lobby' && this.phase !== 'class_select') return false;
    if (socketId !== this.hostId) return false;
    // Günlük Sefer is the same run for everyone, tier included.
    if (modeDef(this.mode).fixedDifficulty) return false;
    this.difficulty = difficulty;
    this.diff = difficultyDef(difficulty);
    this.broadcastDifficulty();
    return true;
  }

  private getRunData(player: Player): RunData {
    let data = this.runData.get(player);
    if (!data) {
      data = { kills: 0, eliteKills: 0, healingDone: 0, revives: 0, combos: 0, secondaryUses: 0, blessings: [], offer: null };
      this.runData.set(player, data);
    }
    return data;
  }

  /** Take one of the blessings a shrine is offering this player. */
  handleSelectBlessing(socketId: string, blessingId: BlessingId): boolean {
    const player = this.players.get(socketId);
    if (!player) return false;
    const data = this.getRunData(player);
    if (!data.offer || !data.offer.includes(blessingId)) return false;
    if (data.blessings.includes(blessingId)) return false;

    data.offer = null;
    data.blessings.push(blessingId);
    applyBlessing(player.blessingMods, blessingId);
    player.applyBlessingMods();

    this.io.to(this.roomCode).emit('game:blessing_taken', { playerId: socketId, blessingId });
    this.io.to(this.roomCode).emit('chat:message', {
      playerId: socketId,
      name: 'Sistem',
      text: `${player.state.name}: ${BLESSINGS[blessingId].name}`,
    });
    return true;
  }

  /**
   * Wake a shrine. One touch offers the same three blessings to everyone in the
   * party — each player then picks their own — so nobody has to walk over, and
   * nobody's choice is made for them.
   */
  private awakenShrine(room: DungeonRoom, by: Player): void {
    room.featureUsed = true;
    if (Math.random() < BUILD_TUNING.altarRelicChance) this.relics.offerRelicsToAll('altar');
    const offer = rollBlessingOffer(this.currentFloor);
    for (const player of this.players.values()) {
      const data = this.getRunData(player);
      const fresh = offer.filter((id) => !data.blessings.includes(id));
      if (fresh.length > 0) {
        data.offer = fresh;
        if (player.state.isBot) {
          // Bots choose straight away, and only ever a boon.
          const pick = botPickBlessing(player, fresh);
          if (!pick || !this.handleSelectBlessing(player.state.id, pick)) data.offer = null;
        }
      } else {
        // Already holds all three: the shrine pays in gold instead.
        this.spawnLoot('gold', {
          x: player.state.position.x + (Math.random() - 0.5),
          y: player.state.position.y + (Math.random() - 0.5),
        }, Math.round(goldValueForFloor(this.currentFloor) * this.diff.gold * 4));
      }
    }
    this.io.to(this.roomCode).emit('chat:message', {
      playerId: by.state.id,
      name: 'Sistem',
      text: `${by.state.name} sunağı uyandırdı, herkes bir kutsama seçiyor.`,
    });
  }

  /** Open the chest on (tx, ty) if there is an unopened one. True when it opened. */
  private openChestAt(tx: number, ty: number): boolean {
    if (this.tiles[ty]?.[tx] !== 'chest' || this.openedChests.has(this.posKey(tx, ty))) return false;
    this.openedChests.add(this.posKey(tx, ty));
    this.partyFacts.chestsOpened += 1;
    this.tiles[ty][tx] = 'floor';
    this.io.to(this.roomCode).emit('game:chest_opened', { x: tx, y: ty });
    // Sometimes the chest was a Yutan all along; its hoard drops when it dies.
    if (this.content.onChestOpened(tx, ty)) return true;
    // 1-2 loot düşür (sandıklar nadir, ödülü iyi)
    const lootCount = 1 + Math.floor(Math.random() * 2);
    for (let i = 0; i < lootCount; i++) this.dropLoot({ x: tx + 0.5, y: ty + 0.5 });
    this.rollWeaponLoot('chest', { x: tx + 0.5, y: ty + 0.5 });
    return true;
  }

  /** Light an arena's brazier: seal the fight in and send the first wave. */
  private startArena(room: DungeonRoom, by: Player): void {
    room.cleared = false;
    room.arenaWave = 0;
    room.wavesRemaining = ARENA_WAVES - 1;
    this.spawnWave(room);
    this.io.to(this.roomCode).emit('game:arena_started', { roomId: room.id });
    this.io.to(this.roomCode).emit('chat:message', {
      playerId: by.state.id,
      name: 'Sistem',
      text: `${by.state.name} mangalı yaktı, ${ARENA_WAVES} dalga geliyor!`,
    });
  }

  /** Spawn one fully scaled monster into a room and register it. */
  private createScaledMonster(type: MonsterType, pos: Vec2, room: DungeonRoom, floor?: number): Monster {
    const monster = new Monster(type, pos, room.id);
    // [training] Antrenman çağrısı kahramanın seviyesine denk katı verir; ölçek yine tek geçiş (eskiden iki kez ölçekleniyordu).
    const cfg = floor ? FLOOR_CONFIG[floor] : null;
    if (cfg && floor) monster.scaleForFloor(cfg.hpMultiplier, cfg.attackMultiplier, floor);
    else monster.scaleForFloor(this.monsterHpMult, this.floorAttackMultiplier, this.currentFloor, this.modifierHpMult);
    if (this.isSolo) monster.scaleForSolo();
    monster.scaleForPlayerCount(Math.max(1, Math.min(4, this.playerCount)));
    if (this.hasModifier('haste_monsters')) monster.floorSpeedMultiplier *= MODIFIER_EFFECTS.hasteSpeedMult;
    this.monsters.set(monster.state.id, monster);
    room.monsterIds.push(monster.state.id);
    return monster;
  }

  /** A pool pick that is allowed to carry an elite affix. */
  private pickEliteType(minBaseHp = 0): MonsterType {
    const pool = monsterPoolFor(this.themeFloor, this.mode === 'abyss');
    for (let i = 0; i < 12; i++) {
      const type = pickWeightedMonster(pool);
      if (canBeElite(type) && MONSTER_STATS[type].hp >= minBaseHp) return type;
    }
    return 'skeleton';
  }

  /**
   * Maybe drop a weapon here. Only weapons the party can use (a class present
   * in it), never one somebody already holds or that already lies on this floor.
   */
  private rollWeaponLoot(source: WeaponDropSource, position: Vec2): void {
    if (Math.random() >= WEAPON_DROP_CHANCE[source]) return;
    const def = rollWeaponDrop(this.partyClasses(), this.weaponsInPlay());
    if (def) this.spawnWeaponLoot(def.id, position);
  }

  private partyClasses(): PlayerClass[] {
    const classes: PlayerClass[] = [];
    for (const p of this.players.values()) {
      if (!classes.includes(p.state.class)) classes.push(p.state.class);
    }
    return classes;
  }

  private weaponsInPlay(): Set<string> {
    const ids = new Set<string>();
    for (const p of this.players.values()) {
      ids.add(p.getWeapon().id);
      for (const id of p.state.weaponBag ?? []) ids.add(id); // [loot] envanterdekiler de
    }
    for (const item of this.loot.values()) if (item.weaponId) ids.add(item.weaponId);
    return ids;
  }

  private spawnWeaponLoot(weaponId: string, position: Vec2): void {
    const item: LootState = {
      id: generateLootId(), type: 'weapon', position: { x: position.x, y: position.y }, value: 0, weaponId,
    };
    this.loot.set(item.id, item);
  }

  /** [loot] Envanterdeki silahı kuşan (`player:equip_weapon`); kural LootDirector'da. */
  handleEquipWeapon(socketId: string, raw: unknown): boolean {
    if (this.phase !== 'playing' && this.phase !== 'boss') return false;
    const player = this.players.get(socketId);
    if (!player) return false;
    const id = raw && typeof raw === 'object' ? (raw as { weaponId?: unknown }).weaponId : undefined;
    return this.lootDir.equipFromBag(player, id);
  }

  /** A weapon for the shop counter, or null (chance, and only what the party can use). */
  private rollShopWeapon(): ShopItem | null {
    if (Math.random() >= WEAPON_SHOP_CHANCE) return null;
    const def = rollWeaponDrop(this.partyClasses(), this.weaponsInPlay());
    return def ? weaponShopItem(def, this.currentFloor) : null;
  }

  /** The shop's stock; Kıtlık (Haftalık Sefer) takes the potions off the shelf. */
  private rollStock(): ShopItem[] {
    const rolled = rollShopStock(this.currentFloor, this.maxPlayerLevel());
    const stock = this.hasModifier('famine') ? rolled.filter((item) => item.type !== 'consumable') : rolled;
    const weapon = this.rollShopWeapon();
    if (weapon) stock.push(weapon);
    stock.push(...this.relics.shopItems());
    return stock;
  }

  /** Drop one specific loot item (dropLoot rolls the table instead). */
  private spawnLoot(type: LootType, position: Vec2, value: number): void {
    const item: LootState = { id: generateLootId(), type, position: { x: position.x, y: position.y }, value };
    this.loot.set(item.id, item);
  }

  /** Transition to class_select phase immediately (used for solo mode). */
  skipToClassSelect(): void {
    this.phase = 'class_select';
  }

  /**
   * Leave the multiplayer lobby for class select, on behalf of a player in the
   * room. Nothing used to move a multiplayer room out of `lobby`: the only path
   * was a class pick, and the class picker only renders in `class_select`, so
   * every co-op room sat in the waiting screen forever.
   *
   * Any member may start once a second player is in — friends can still join
   * during class select (addPlayer accepts both phases). Returns whether the
   * room moved, so repeated presses are harmless.
   */
  startClassSelect(socketId: string): boolean {
    if (this.isSolo || this.phase !== 'lobby') return false;
    if (!this.players.has(socketId)) return false;
    if (this.players.size < MIN_PLAYERS_TO_START) return false;
    this.setPhase('class_select');
    return true;
  }

  getAllPlayers(): Record<string, PlayerState> {
    return this.getPlayersRecord();
  }

  // ===========================================================================
  // AI companions
  // ===========================================================================

  getBotCount(): number {
    return this.bots.size;
  }

  /** Players with a person behind them, connected or waiting to reconnect. */
  /** [boss-wake] Id of this floor's boss room, or -1. */
  private bossRoomId(): number {
    for (let i = 0; i < this.rooms.length; i++) if (this.rooms[i].isBossRoom) return this.rooms[i].id;
    return -1;
  }

  /**
   * [boss-wake] Does this player wake the boss room? A human standing
   * `BOSS_WAKE_DEPTH` tiles inside the walls does; a bot only when the room has
   * no humans at all (all-bot simulations). Sets `bossEngaged` once.
   */
  private bossEngagedBy(player: Player, roomId: number): boolean {
    if (player.state.isBot && this.humanCount() > 0) return false;
    const r = this.rooms.find((x) => x.id === roomId);
    if (!r) return false;
    const { x, y } = player.state.position;
    const depth = Math.min(x - r.x, r.x + r.width - x, y - r.y, r.y + r.height - y);
    if (depth < BOSS_WAKE_DEPTH) return false;
    this.bossEngaged = true;
    return true;
  }

  private humanCount(): number {
    return this.players.size - this.bots.size;
  }

  /** Is at least one human actually here (not dropped and waiting to reconnect)? */
  private hasPresentHuman(): boolean {
    for (const p of this.players.values()) {
      if (!p.state.isBot && !p.away) return true;
    }
    return false;
  }

  /**
   * Add an AI companion to the room. Host only, before the run starts, at most
   * MAX_BOTS of them. A bot is a normal Player in a normal slot — it counts
   * toward MIN_PLAYERS_TO_START and toward player-count scaling — and is ready
   * from the moment it joins. Without a class it fills whichever role the party
   * is missing. Returns the bot's player id, or '' when it could not be added.
   */
  addBot(socketId: string, playerClass?: PlayerClass): string {
    if (this.phase !== 'lobby' && this.phase !== 'class_select') return '';
    if (socketId !== this.hostId) return '';
    if (this.bots.size >= MAX_BOTS || this.players.size >= MAX_PLAYERS) return '';

    // A solo room with a companion is a co-op room: revive instead of lives,
    // party scaling instead of solo scaling.
    if (this.isSolo) {
      this.isSolo = false;
      this.soloOrigin = true;
    }

    const id = `${BOT_ID_PREFIX}${nanoid(10)}`;
    const player = new Player(id, this.pickBotName(), { x: 5, y: 5 });
    player.state.isBot = true;
    // [unique-class] A host-chosen class that someone already holds falls back to a free one.
    const held = playerClass !== undefined && !this.classUniqueExempt() && this.takenClasses().includes(playerClass);
    player.selectClass(playerClass !== undefined && !held ? playerClass : pickBotClass(this.takenClasses()));
    player.state.classHeld = playerClass !== undefined && !held && !this.classUniqueExempt();
    this.players.set(id, player);
    this.readyStates.set(id, { classSelected: true, ready: true });
    this.playerInputs.set(id, { dx: 0, dy: 0, attack: false, ability: false });
    this.bots.set(id, new BotController(player, playerClass === undefined || held));
    this.renumberBots();

    this.io.to(this.roomCode).emit('room:player_joined', { player: player.getState() });
    this.assignBotClasses(true);
    return id;
  }

  /** Remove an AI companion. Host only, before the run starts. */
  removeBot(socketId: string, botId: string): boolean {
    if (this.phase !== 'lobby' && this.phase !== 'class_select') return false;
    if (socketId !== this.hostId) return false;
    return this.dropBot(botId);
  }

  private dropBot(botId: string): boolean {
    if (!this.bots.has(botId)) return false;
    this.bots.delete(botId);
    this.players.delete(botId);
    this.readyStates.delete(botId);
    this.playerInputs.delete(botId);
    this.renumberBots();
    if (this.bots.size === 0 && this.soloOrigin) {
      this.soloOrigin = false;
      this.isSolo = true;
    }
    this.io.to(this.roomCode).emit('room:player_left', { playerId: botId });
    if (this.phase === 'lobby' || this.phase === 'class_select') this.assignBotClasses(true);
    return true;
  }

  private renumberBots(): void {
    let slot = 0;
    for (const bot of this.bots.values()) bot.slot = slot++;
  }

  private pickBotName(): string {
    const offset = Math.floor(Math.random() * BOT_NAMES.length);
    for (let i = 0; i < BOT_NAMES.length; i++) {
      const name = BOT_NAMES[(offset + i) % BOT_NAMES.length];
      let used = false;
      for (const p of this.players.values()) {
        if (p.state.name === name) { used = true; break; }
      }
      if (!used) return name;
    }
    return BOT_NAMES[offset];
  }

  /** Classes already spoken for: humans who have picked, and bots the host chose a class for. */
  private takenClasses(except?: string): PlayerClass[] {
    const taken: PlayerClass[] = [];
    for (const [id, p] of this.players) {
      if (id === except) continue;
      const bot = this.bots.get(id);
      if (bot ? !bot.autoClass : this.readyStates.get(id)?.classSelected) taken.push(p.state.class);
    }
    return taken;
  }

  /**
   * [unique-class] Owner, 10 Ara 2026: "herkes aynı karakteri seçemesin otomatik atasın eğer bir
   * şey seçemezsen rastgele ata". Duels are a mirror match by design, so the rule is off there.
   */
  private classUniqueExempt(): boolean {
    return this.mode === 'duel1v1' || this.mode === 'duel2v2';
  }

  /** [unique-class] A random class nobody else in the room holds (6 classes, at most 4 players). */
  private randomFreeClass(except: string): PlayerClass {
    const taken = this.classUniqueExempt() ? [] : this.takenClasses(except);
    const free = CLASS_ORDER.filter((c) => !taken.includes(c));
    const pool = free.length > 0 ? free : CLASS_ORDER;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  /** Bots without a host-chosen class fill the gaps around what the humans picked. */
  private assignBotClasses(announce = false): void {
    const taken = this.takenClasses();
    for (const bot of this.bots.values()) {
      if (!bot.autoClass) continue;
      const cls = pickBotClass(taken);
      taken.push(cls);
      if (bot.player.state.class === cls) continue;
      bot.player.selectClass(cls);
      // A bot wears any of its class's looks: teammates show the variety on offer.
      const looks = CLASS_COSMETICS[cls];
      bot.player.state.cosmetic = looks[Math.floor(Math.random() * looks.length)];
      // Before the run the lobby shows what each bot will play; the same event
      // that announced the bot carries the change (clients upsert by id).
      if (announce) this.io.to(this.roomCode).emit('room:player_joined', { player: bot.player.getState() });
    }
  }

  /** Bots shop the moment the doors open: a potion if hurt, then what their role uses. */
  private runBotShopping(): void {
    for (const [id, bot] of this.bots) {
      botShoppingList(bot.player, this.shopStock, this.botBuyBuf);
      for (let i = 0; i < this.botBuyBuf.length; i++) this.handleBuyItem(id, this.botBuyBuf[i]);
    }
    // Marked done without going through handleShopDone: a bot being ready is
    // never what closes the shop, a human (or the timer) does that.
    for (const id of this.bots.keys()) this.shopReadyPlayers.add(id);
  }

  /** Refresh the bots' view of the room and let each one fill in its input. */
  private updateBots(): void {
    const w = this.botWorld;
    w.tiles = this.tiles;
    w.rooms = this.rooms;
    w.roomGrid = this.tileRoomGrid;
    w.tick = this.tick;

    // A room counts as opened by the humans once one of them has walked in, or
    // has picked a fight with what lives there (an archer shooting through the
    // door): from then on the bots may go in and help.
    if (this.tick % 5 === 0) {
      for (const m of this.monsters.values()) {
        const targetId = m.state.targetPlayerId;
        if (!m.state.alive || targetId === null || isBotId(targetId)) continue;
        this.humanRooms.add(m.roomId);
      }
    }

    let allCleared = true;
    for (const room of this.rooms) {
      if (!room.cleared && !room.isStartRoom) allCleared = false;
      if (room.id < 0 || room.id >= w.roomBlocked.length) continue;
      // A sealed boss room is nobody's fight yet: bots must not trade shots
      // through its door (the threshold answer would only wear them down).
      // [boss-wake] An open boss room is still the humans' to enter first.
      const sealedBoss = room.isBossRoom && (!this.bossRoomOpened || (!this.bossEngaged && this.humanCount() > 0));
      w.roomBlocked[room.id] = sealedBoss || (!room.cleared && !room.isStartRoom && room.monsterIds.length > 0
        && !this.humanRooms.has(room.id)) ? 1 : 0;
    }
    // A puzzle in progress is the humans' to solve: bots keep out (pressure plates excepted).
    if (w.puzzleBlocked) this.puzzles.markBotBlocked(w.puzzleBlocked);

    // Stairs: bots go down only when every living human is standing there waiting.
    let waiting = false;
    if (allCleared && w.stairsX >= 0 && nextFloor(this.mode, this.currentFloor) !== null) {
      const r2 = BOT_TUNING.stairsWaitRadius * BOT_TUNING.stairsWaitRadius;
      let humans = 0;
      waiting = true;
      for (const p of this.players.values()) {
        if (p.state.isBot || p.away || !p.state.alive) continue;
        humans++;
        const dx = p.state.position.x - (w.stairsX + 0.5);
        const dy = p.state.position.y - (w.stairsY + 0.5);
        if (dx * dx + dy * dy > r2) { waiting = false; break; }
      }
      if (humans === 0) waiting = false;
    }
    w.stairsWaitTicks = waiting ? w.stairsWaitTicks + 1 : 0;

    // Loot ages, so a bot can tell a fresh drop from one the humans walked past.
    for (const id of this.loot.keys()) {
      if (!this.lootSeenAt.has(id)) this.lootSeenAt.set(id, this.tick);
    }
    if (this.lootSeenAt.size > this.loot.size + 48) {
      for (const id of this.lootSeenAt.keys()) {
        if (!this.loot.has(id)) this.lootSeenAt.delete(id);
      }
    }

    for (const [id, bot] of this.bots) {
      const input = this.playerInputs.get(id);
      if (input) bot.update(w, input);
    }
  }

  addPlayer(socket: Socket, playerName: string): string {
    const preGame = this.phase === 'lobby' || this.phase === 'class_select';
    // A returning player is still in `players` (their hero waits for them), so a
    // full room must not turn them away: capacity only applies before the run.
    if (preGame && this.players.size >= MAX_PLAYERS) {
      // A friend always outranks a bot: the newest companion gives up its slot.
      let lastBot = '';
      for (const id of this.bots.keys()) lastBot = id;
      if (!lastBot || !this.dropBot(lastBot)) {
        socket.emit('room:error', { message: 'Oda dolu' });
        return '';
      }
    }

    if (!preGame) {
      // Check for reconnection
      const disconnected = this.disconnectedPlayers.get(socket.id);
      if (!disconnected) {
        // [rejoin-race] Yeni soket, eskisinin koptuğu fark edilmeden gelebilir (mobil ağ değişimi): aynı adlı kahramanın
        // soketi artık bağlı değilse önce onu kopmuş say, sonra aşağıdaki devralma çalışır.
        const live = this.io.sockets?.sockets;
        if (live) {
          for (const [id, p] of this.players) {
            if (p.state.isBot || p.state.name !== playerName || this.disconnectedPlayers.has(id)) continue;
            if (live.get(id)?.connected !== true) { this.removePlayer(id); break; }
          }
        }
        // Check if name matches a disconnected player
        for (const [oldId, dc] of this.disconnectedPlayers.entries()) {
          if (dc.name === playerName) {
            clearTimeout(dc.timeout);
            this.disconnectedPlayers.delete(oldId);

            // Transfer player to new socket
            const existingPlayer = this.players.get(oldId);
            if (existingPlayer) {
              this.players.delete(oldId);
              existingPlayer.state.id = socket.id;
              existingPlayer.away = false;
              this.players.set(socket.id, existingPlayer);
              if (this.hostId === oldId) this.hostId = socket.id;

              const inputState = this.playerInputs.get(oldId);
              if (inputState) {
                this.playerInputs.delete(oldId);
                this.playerInputs.set(socket.id, inputState);
              }
              // [rekey] Kimliğe bağlı her kayıt yeni sokete taşınır (sefer istatistiği, dükkân sınırı, hazır durumu).
              const ready = this.readyStates.get(oldId);
              if (ready) { this.readyStates.delete(oldId); this.readyStates.set(socket.id, ready); }
              const bought = this.shopPurchaseCounts.get(oldId);
              if (bought) { this.shopPurchaseCounts.delete(oldId); this.shopPurchaseCounts.set(socket.id, bought); }
              this.shopReadyPlayers.delete(oldId);
              this.coop.rekeyPlayer(oldId, socket.id);

              socket.join(this.roomCode);
              socket.emit('room:joined', {
                playerId: socket.id,
                players: this.getPlayersRecord(),
              });
              this.io.to(this.roomCode).emit('game:phase_change', { phase: this.phase });
              // Dükkânda dönen oyuncu boş tezgâh görmesin.
              if (this.phase === 'shopping') this.emitShopState();

              return socket.id;
            }
          }
        }

        socket.emit('room:error', { message: 'Oyun devam ediyor' });
        return '';
      }
    }

    // [unique-name] Yeniden bağlanma adla eşleşir: aynı adı taşıyan ikinci oyuncu sıra numarası alır.
    let uniqueName = playerName;
    for (let n = 2; n <= MAX_PLAYERS + 1; n++) {
      let taken = false;
      for (const p of this.players.values()) if (p.state.name === uniqueName) { taken = true; break; }
      if (!taken) break;
      uniqueName = `${playerName} ${n}`;
    }
    const spawnPos: Vec2 = { x: 5, y: 5 };
    const player = new Player(socket.id, uniqueName, spawnPos);

    this.players.set(socket.id, player);
    if (!this.hostId || !this.players.has(this.hostId)) this.hostId = socket.id;
    this.readyStates.set(socket.id, { classSelected: false, ready: false });
    this.playerInputs.set(socket.id, { dx: 0, dy: 0, attack: false, ability: false });

    socket.join(this.roomCode);

    return socket.id;
  }

  removePlayer(socketId: string): void {
    const player = this.players.get(socketId);
    if (!player) return;

    if (this.phase === 'playing' || this.phase === 'boss' || this.phase === 'shopping') {
      // The hero stays in the run for a while so the same player can come back.
      // Stop it where it stands — otherwise the last held input keeps walking it.
      this.playerInputs.set(socketId, { dx: 0, dy: 0, attack: false, ability: false });
      // Monsters ignore the empty hero and nothing can hurt it until its player returns.
      player.away = true;
      // A dropped player must not hold the whole party in the shop.
      if (this.phase === 'shopping') this.handleShopDone(socketId);
      const timeout = setTimeout(() => {
        this.disconnectedPlayers.delete(socketId);
        this.finalizeRemovePlayer(socketId);
      }, RECONNECT_TIMEOUT_MS);

      this.disconnectedPlayers.set(socketId, {
        name: player.state.name,
        timeout,
      });

      this.io.to(this.roomCode).emit('room:player_left', { playerId: socketId });
    } else {
      this.finalizeRemovePlayer(socketId);
    }
  }

  private finalizeRemovePlayer(socketId: string): void {
    this.players.delete(socketId);
    this.readyStates.delete(socketId);
    this.playerInputs.delete(socketId);

    this.io.to(this.roomCode).emit('room:player_left', { playerId: socketId });

    // Hand the room to whoever is left, so the lobby never loses its settings
    // owner. A bot never owns a room.
    if (this.hostId === socketId) {
      this.hostId = '';
      for (const [id, p] of this.players) {
        if (!p.state.isBot) { this.hostId = id; break; }
      }
      if (this.hostId) this.broadcastDifficulty();
    }

    // Bots never keep a room alive: once the last human is gone, so is the room.
    if (this.humanCount() === 0 && this.disconnectedPlayers.size === 0) {
      for (const id of this.bots.keys()) {
        this.players.delete(id);
        this.readyStates.delete(id);
        this.playerInputs.delete(id);
      }
      this.bots.clear();
      this.stopGameLoop();
      this.onEmpty(this.roomCode);
      return;
    }
    // [ready-phase] Hazır olmayan tek kişi çıktıysa kalanlar sınıf seçiminde kilitli kalmasın.
    if (!this.isSolo) this.startIfAllReady();
  }

  handleClassSelect(socketId: string, playerClass: PlayerClass, meta?: MetaBonusPayload, cosmetic?: unknown, profileId?: unknown): void {
    const player = this.players.get(socketId);
    const readyState = this.readyStates.get(socketId);
    if (!player || !readyState) return;

    if (this.phase === 'lobby') {
      this.setPhase('class_select');
    }

    if (this.phase !== 'class_select') return;

    // [unique-class] A class another player holds is refused: the player keeps (or, with
    // nothing yet, is given) a free one, and the state shows the client what stuck.
    if (!this.classUniqueExempt() && this.takenClasses(socketId).includes(playerClass)) {
      if (readyState.classSelected) { this.broadcastState(); return; }
      playerClass = this.randomFreeClass(socketId);
      cosmetic = undefined;
    }
    player.selectClass(playerClass);
    player.state.classHeld = !this.classUniqueExempt();
    // Look only: any id of this class is accepted (unlocks are local for now);
    // anything else falls back to the class default.
    player.state.cosmetic = isCosmeticFor(cosmetic, playerClass) ? cosmetic : undefined;
    if (isProfileId(profileId)) this.profileIds.set(player, profileId); // [leaderboard]
    // Apply persistent between-run bonuses. Values are clamped because they arrive
    // from client storage, which the player can edit.
    if (meta) {
      player.applyMetaBonuses({
        maxHp: clampMeta(meta.maxHp, 0, 40),
        attack: clampMeta(meta.attack, 0, 10),
        goldMult: clampMeta(meta.goldMult, 1, 1.3),
        dodgeCdrMult: clampMeta(meta.dodgeCdrMult, 0.76, 1),
        xpMult: clampMeta(meta.xpMult, 1, 1.32),
        // Second-tier relics; an older client sends none and gets the neutral value.
        maxMana: clampMeta(meta.maxMana ?? 0, 0, 30),
        defense: clampMeta(meta.defense ?? 0, 0, 4),
        startGold: clampMeta(meta.startGold ?? 0, 0, 80),
        potionMult: clampMeta(meta.potionMult ?? 1, 1, 1.3),
        critChance: clampMeta(meta.critChance ?? 0, 0, 0.08),
        reviveHpBonus: clampMeta(meta.reviveHpBonus ?? 0, 0, 0.15),
      });
    }
    // Başlangıç Lütfu (rütbe ödülü): sefer başında bir tılsım seçimi (FloorDirector).
    this.floors.setStartBoon(player.state.id, meta?.startBoon === true);
    readyState.classSelected = true;
    this.assignBotClasses(true);

    this.broadcastState();
  }

  handleReady(socketId: string): void {
    const readyState = this.readyStates.get(socketId);
    if (!readyState) return;
    // [ready-phase] "Hazır" yalnız sınıf seçiminde anlamlıdır: sefer ortasında gelen paket seferi 1. kattan yeniden başlatıyordu.
    if (this.phase !== 'class_select') return;
    // [unique-class] Ready without a pick (the class-select clock ran out): a random free class.
    if (!readyState.classSelected) {
      this.handleClassSelect(socketId, this.randomFreeClass(socketId));
      if (!readyState.classSelected) return;
    }

    readyState.ready = true;

    if (this.isSolo) {
      // Solo mode: start immediately when the single player readies
      this.startGame();
      return;
    }

    this.startIfAllReady();
  }

  /** Sınıf seçiminde herkes hazırsa seferi başlatır (hazır basışında ve biri odadan çıkınca). */
  private startIfAllReady(): void {
    if (this.phase !== 'class_select' || this.humanCount() === 0) return;
    for (const rs of this.readyStates.values()) {
      if (!rs.classSelected || !rs.ready) return;
    }
    this.startGame();
  }

  handleInput(socketId: string, raw: unknown): void {
    // [guard] The payload is the client's: only known fields, of the right type. A non-number dx
    // ("abc", {}, missing) became a NaN position in the tick, every tick threw and the room was
    // torn down for the whole party (server/SocketGuard.ts).
    const input = sanitizeInput(raw);
    if (!input) return;
    const existing = this.playerInputs.get(socketId);
    if (existing) {
      // Update continuous values
      existing.dx = input.dx;
      existing.dy = input.dy;
      existing.sprint = input.sprint;
      existing.toggleMap = input.toggleMap;
      // [predict] Which input this is (validated: a finite integer, else none).
      existing.seq = input.seq;
      // Manual aim was sent by the client and dropped here, so every attack and
      // ability silently fell back to auto-target.
      existing.aimAngle = input.aimAngle;
      // [aim] How far the pointer is (tiles): throws and Işınlanma land there (clamped in sanitizeInput).
      existing.aimDist = input.aimDist;
      // Preserve one-shot flags that haven't been processed yet
      existing.interact = input.interact || existing.interact;
      // Held R drives the revive channel (CoopDirector.updateRevives); it was
      // only copied on the first input, so a held key never reached the channel.
      existing.interactHeld = input.interactHeld === true;
      existing.dodge = input.dodge || existing.dodge;
      // Don't overwrite attack/ability — they're set via separate events
    } else {
      this.playerInputs.set(socketId, input);
    }
  }

  handleAttack(socketId: string): void {
    const input = this.playerInputs.get(socketId);
    if (input) {
      input.attack = true;
    }
  }

  handleAbility(socketId: string): void {
    const input = this.playerInputs.get(socketId);
    if (input) {
      input.ability = true;
    }
  }

  handleUltimate(socketId: string): void {
    const input = this.playerInputs.get(socketId);
    if (input) {
      input.ultimate = true;
    }
  }

  /** İkinci yetenek (sağ tık / C). Validated in Player.useSecondary on the next tick. */
  handleSkill2(socketId: string): void {
    const input = this.playerInputs.get(socketId);
    if (input) {
      input.skill2 = true;
    }
  }

  handleInteract(socketId: string): void {
    const input = this.playerInputs.get(socketId);
    if (input) {
      input.interact = true;
    }
  }

  /** Legacy talent pick: takes the talent card of the active build offer. */
  handleSelectTalent(socketId: string, talentId: string): void {
    this.handlePickCard(socketId, `t:${talentId}`);
  }

  /** Take one card of the player's active build offer (shared/relics.ts). */
  handlePickCard(socketId: string, cardId: string): boolean {
    const player = this.players.get(socketId);
    if (!player) return false;
    return this.relics.pick(player, cardId);
  }

  /** Spend one of the player's rerolls on the active build offer. */
  /**
   * Solo pause: with one person in the room (bots do not count) an open menu,
   * card pick or build sheet stops the world. Never in co-op; it lifts itself
   * when that player leaves, someone joins, or after PAUSE_MAX_MS.
   */
  handlePause(socketId: string, paused: boolean): void {
    if (!paused || this.humanCount() !== 1 || !this.players.has(socketId)) { this.pausedBy = null; return; }
    if (this.phase !== 'playing' && this.phase !== 'boss') return;
    this.pausedBy = socketId;
    this.pausedAt = Date.now();
  }

  private isPaused(): boolean {
    if (this.pausedBy === null) return false;
    if (!this.players.has(this.pausedBy) || this.humanCount() !== 1 || Date.now() - this.pausedAt > PAUSE_MAX_MS) {
      this.pausedBy = null;
      return false;
    }
    return true;
  }

  handleRerollCards(socketId: string): boolean {
    const player = this.players.get(socketId);
    if (!player) return false;
    return this.relics.reroll(player);
  }

  /**
   * Every level-up is a "choose 1 of 3" card: the next talent of the branch,
   * relic upgrades, new relics or boons. Owed picks queue up (Boss Koşusu grants
   * several at once) and wait server-side; bots resolve theirs on the spot.
   */
  private offerPendingTalent(player: Player): void {
    this.relics.syncLevelPicks(player);
  }

  /** Raise a player to `level` (never lowers) and queue the talent picks that come with it. */
  private grantLevel(player: Player, level: number): void {
    if (player.state.level >= level) return;
    player.addXp(Math.max(0, totalXpForLevel(level) - player.state.xp));
    this.io.to(this.roomCode).emit('game:level_up', { playerId: player.state.id, level: player.state.level });
    this.offerPendingTalent(player);
  }

  handleBuyItem(socketId: string, itemId: string): void {
    if (this.phase !== 'shopping') return;
    const player = this.players.get(socketId);
    if (!player) return;
    // Only what is actually on offer. Looking the id up in the full catalogue
    // would let a client buy anything it named, stock or no stock.
    const item = this.shopStock.find(i => i.id === itemId);
    if (!item) return;
    if (item.floorRequirement && this.currentFloor < item.floorRequirement) return;
    if (item.levelRequirement && player.state.level < item.levelRequirement) return;

    // Permanent upgrades are limited per run. Without a cap a player could buy
    // battle_axe ten times and simply out-stat the rest of the game.
    if (item.type === 'upgrade') {
      const bought = this.shopPurchaseCounts.get(socketId);
      const count = bought?.get(itemId) ?? 0;
      if (count >= SHOP_UPGRADE_LIMIT) return;
    }

    // A relic stays on the counter for the others: one copy per player per visit.
    if (item.type === 'relic') {
      if (!item.relicId || !isRelicId(item.relicId)) return;
      let bought = this.shopPurchaseCounts.get(socketId);
      if ((bought?.get(itemId) ?? 0) >= 1) return;
      if (!this.relics.buyRelic(player, item.relicId, item.cost)) return;
      if (!bought) { bought = new Map(); this.shopPurchaseCounts.set(socketId, bought); }
      bought.set(itemId, 1);
      this.io.to(this.roomCode).emit('game:item_purchased', { playerId: socketId, itemId, remainingGold: player.state.gold });
      return;
    }

    // A weapon is bought by, and only by, a player of its class; it goes to the
    // hand and the old one to the inventory ([loot] LootDirector.giveWeapon).
    if (item.type === 'weapon') {
      const def = item.weaponId ? WEAPON_BY_ID[item.weaponId] : undefined;
      if (!def || def.class !== player.state.class || player.getWeapon().id === def.id) return;
      if ((player.state.weaponBag ?? []).includes(def.id)) return;
      if (player.state.gold < item.cost) return;
      if (!player.buyShopItem(item.effect, item.cost)) return;
      this.lootDir.giveWeapon(player, def.id, true);
      this.shopStock = this.shopStock.filter((i) => i.id !== item.id);
      this.io.to(this.roomCode).emit('game:item_purchased', {
        playerId: socketId, itemId, remainingGold: player.state.gold,
      });
      return;
    }

    const success = player.buyShopItem(item.effect, item.cost);
    if (success) {
      if (item.type === 'upgrade') {
        let bought = this.shopPurchaseCounts.get(socketId);
        if (!bought) { bought = new Map(); this.shopPurchaseCounts.set(socketId, bought); }
        bought.set(itemId, (bought.get(itemId) ?? 0) + 1);
      }
      this.io.to(this.roomCode).emit('game:item_purchased', {
        playerId: socketId,
        itemId,
        remainingGold: player.state.gold,
      });
    }
  }

  handleShopDone(socketId: string): void {
    if (this.phase !== 'shopping') return;
    this.shopReadyPlayers.add(socketId);
    // Buradaki herkes hazırsa devam et (kopmuş oyuncu beklenmez, dönerse yeniden sayılır).
    for (const [id, p] of this.players) {
      if (!p.away && !this.shopReadyPlayers.has(id)) return;
    }
    this.endShoppingPhase();
  }

  /** Kat arası dükkânda sonraki katın yoluna oy (shared/floors.ts). */
  handlePickPath(socketId: string, path: unknown): boolean {
    if (this.phase !== 'shopping') return false;
    return this.floors.pickPath(socketId, path);
  }

  private startShoppingPhase(): void {
    this.phase = 'shopping';
    this.shopReadyPlayers.clear();
    this.shopRerollCount = 0;
    // A limited, rolled stock rather than the full catalogue. Showing every
    // item every time meant the shop was a list, not a choice.
    this.shopStock = this.rollStock();
    this.io.to(this.roomCode).emit('game:phase_change', { phase: 'shopping' });
    this.emitShopState();
    this.floors.onShopOpen(); // Sonraki katın yol oylaması
    // 30 saniye timeout
    this.shopTimeout = setTimeout(() => {
      this.endShoppingPhase();
    }, 30000);
    this.runBotShopping();
  }

  /** Highest level in the party — gates which tiers can appear in stock. */
  private maxPlayerLevel(): number {
    let max = 1;
    for (const p of this.players.values()) max = Math.max(max, p.state.level);
    return max;
  }

  private emitShopState(): void {
    const playerGold: Record<string, number> = {};
    for (const [id, player] of this.players) playerGold[id] = player.state.gold;
    this.io.to(this.roomCode).emit('game:shop_open', {
      items: this.shopStock as ShopItem[],
      playerGold,
      rerollCost: rerollCost(this.shopRerollCount),
      rerollCount: this.shopRerollCount,
    });
  }

  /**
   * Pay to re-roll the stock.
   *
   * The cost escalates, so rerolling is a way out of a bad shop rather than a
   * way to shop for exactly what you want. Purchases already made are kept —
   * only the offer changes.
   */
  handleShopReroll(socketId: string): void {
    if (this.phase !== 'shopping') return;
    const player = this.players.get(socketId);
    if (!player) return;

    const cost = rerollCost(this.shopRerollCount);
    if (player.state.gold < cost) return;

    player.state.gold -= cost;
    this.shopRerollCount++;
    this.shopStock = this.rollStock();
    this.emitShopState();
  }

  private endShoppingPhase(): void {
    if (this.shopTimeout) {
      clearTimeout(this.shopTimeout);
      this.shopTimeout = null;
    }
    this.shopReadyPlayers.clear();
    this.generateNextFloor();
  }

  private startGame(): void {
    this.duelResult = undefined; // [duel]
    this.training.reset(); // [training]
    this.duel.onRunStart(); // [duel] boş koltuğa bot, takımlar, başlangıç seviyesi
    const duelOn = this.duel.active();
    this.botWorld.foe = duelOn ? (bot, m) => this.duel.isFoe(bot, m) : undefined; // [duel] botlar karşı takımı avlar
    this.botWorld.sameSide = duelOn ? (a, b) => this.duel.allies(a.state.id, b.state.id) : undefined;
    this.botWorld.safeRing = duelOn ? () => this.duel.safeRing() : undefined;
    // Store player count at game start for scaling (bots are players)
    this.playerCount = this.players.size;
    this.assignBotClasses();

    // Mark solo players
    if (this.isSolo) {
      for (const player of this.players.values()) {
        player.isSolo = true;
        player.soloMaxDeaths = this.diff.soloLives;
      }
    }

    // Mode setup. The daily run seeds everything map-shaped from the UTC date,
    // so two rooms started on the same day walk the same dungeon.
    const fixed = modeDef(this.mode).fixedDifficulty;
    if (fixed) {
      this.difficulty = fixed;
      this.diff = difficultyDef(fixed);
    }
    this.dailySeed = '';
    this.weeklyKey = '';
    if (this.mode === 'daily') {
      this.dailySeed = dailyKey();
      this.mapRng = createRng(hashSeed(`dungeon-mates:${this.dailySeed}`));
    } else if (this.mode === 'weekly') {
      // Haftalık Sefer: one dungeon and one set of mutators per ISO week.
      this.weeklyKey = isoWeekKey();
      this.mapRng = createRng(weeklySeed(this.weeklyKey));
    } else {
      this.mapRng = Math.random;
    }
    this.runId = `run_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    this.partyFacts = GameRoom.emptyPartyFacts();
    this.partyFacts.partySize = this.players.size;
    if (this.weeklyKey) this.partyFacts.mutators = weeklyMutators(this.weeklyKey);
    this.floorDowns = 0;
    this.runStartTick = this.tick;
    for (const player of this.players.values()) { player.downTuning = DOWN_TUNING[this.difficulty]; player.floorDowns = 0; player.ghost = false; } // [coop] son nefes
    for (const player of this.players.values()) player.state.gold += player.getMetaStartGold();
    this.currentFloor = firstFloor(this.mode);
    if (this.devStartFloor > 0) {
      this.currentFloor = this.mode === 'endless'
        ? this.devStartFloor
        : this.mode === 'abyss' // [enemies]
          ? Math.min(ABYSS_LAST_FLOOR, Math.max(ABYSS_FIRST_FLOOR, this.devStartFloor))
        : this.mode === 'bossrush'
          ? (BOSS_RUSH_LEVEL_BY_FLOOR[this.devStartFloor] ? this.devStartFloor : this.currentFloor)
          : Math.min(this.mode === 'timerush' ? TIMERUSH_FLOORS : this.mode === 'horde' ? 1 : STORY_FLOORS, this.devStartFloor);
    }
    this.modes.reset();
    this.events.reset();
    this.coop.reset(); // [coop]
    this.floors.reset(); // Kat keşfi
    this.rollFloorModifiers();
    this.prepareBossRushStage(true);
    // [enemies] DM_LEVEL=n (development only): start everyone at level n — late bosses with a fair party.
    const devLevel = process.env.NODE_ENV !== 'production' ? Math.min(30, Math.floor(Number(process.env.DM_LEVEL) || 0)) : 0;
    if (devLevel > 1) {
      for (const player of this.players.values()) {
        if (player.state.level < devLevel) player.addXp(Math.max(0, totalXpForLevel(devLevel) - player.state.xp));
      }
    }

    if (!isArenaMode(this.mode)) this.emitCheckpoint(); // [resume] [training] [duel] meydan kaydedilmez
    this.generateFloor(this.currentFloor);
    if (!isArenaMode(this.mode)) this.floors.onRunStart(); // Kat keşfi: Başlangıç Lütfu, Yalnız Kurt

    this.setPhase('playing');
    this.startGameLoop();
    // Talent picks owed from the start (Boss Koşusu) are offered once the
    // clients are in the playing phase and can show the picker.
    for (const player of this.players.values()) this.offerPendingTalent(player);
    this.emitRunProgress();
  }

  // --- [resume] Kat başı kaydı (shared/checkpoint.ts, server/RunCheckpoint.ts) -------------

  /** Katın başındaki sefer: kahramanlar (bot dahil), build, sayaçlar. Kat üretilmeden önce yazılır. */
  exportCheckpoint(): RunCheckpoint {
    const heroes: CheckpointHero[] = [];
    for (const [id, player] of this.players) {
      const bot = this.bots.get(id);
      heroes.push({
        id, name: player.state.name, bot: !!player.state.isBot, botAuto: bot ? bot.autoClass : undefined,
        hero: heroToJson(player), build: this.relics.exportState(player),
        run: this.runData.get(player), profileId: this.profileIds.get(player),
      });
    }
    return {
      v: CHECKPOINT_VERSION, code: this.roomCode, at: Date.now(), mode: this.mode, difficulty: this.difficulty,
      curses: this.modes.getCurses(), isSolo: this.isSolo, soloOrigin: this.soloOrigin, floor: this.currentFloor,
      runId: this.runId, playerCount: this.playerCount, partyFacts: this.partyFacts, heroes,
    };
  }

  private emitCheckpoint(): void {
    if (this.players.size === 0) return;
    const blob = JSON.stringify(this.exportCheckpoint());
    if (blob.length > CHECKPOINT_MAX_BYTES) return;
    this.io.to(this.roomCode).emit('run:checkpoint', { blob, sig: signCheckpoint(blob) });
  }

  /**
   * Yeniden başlayan sunucuda odayı kayıttaki katın başından kurar. İnsanlar dönmeyi bekleyen
   * (`away`) kahramanlar olarak durur; adıyla gelen oyuncu `addPlayer`'ın olağan dönüş yolundan
   * kahramanını geri alır. `signed` değilse sefer liderliğe sayılmaz.
   */
  restoreCheckpoint(cp: RunCheckpoint, signed: boolean): boolean {
    if (this.phase !== 'lobby' || this.players.size > 0) return false;
    const restored: Array<[CheckpointHero, Player]> = [];
    for (const h of cp.heroes) {
      const player = heroFromJson(h.id, h.name, h.hero);
      if (!player) return false;
      restored.push([h, player]);
    }
    this.resumedUnsigned = !signed;
    this.isSolo = cp.isSolo;
    this.soloOrigin = cp.soloOrigin;
    this.mode = cp.mode;
    this.difficulty = cp.difficulty;
    this.diff = difficultyDef(cp.difficulty);
    if (cp.curses) this.modes.setCurses(cp.curses);
    this.currentFloor = cp.floor;
    this.runId = cp.runId || this.runId;
    this.playerCount = cp.playerCount || restored.length;
    if (cp.partyFacts && typeof cp.partyFacts === 'object') this.partyFacts = { ...GameRoom.emptyPartyFacts(), ...(cp.partyFacts as RunPartyFacts) };
    this.runStartTick = this.tick;
    // Tohumlu modlar haritayı yine tarihten kurar; kat içindeki sıra tutmasa da aynı günün zindanı.
    this.dailySeed = cp.mode === 'daily' ? dailyKey() : '';
    this.weeklyKey = cp.mode === 'weekly' ? isoWeekKey() : '';
    this.mapRng = this.dailySeed ? createRng(hashSeed(`dungeon-mates:${this.dailySeed}:${cp.floor}`))
      : this.weeklyKey ? createRng(weeklySeed(this.weeklyKey) + cp.floor) : Math.random;
    for (const [h, player] of restored) {
      this.players.set(h.id, player);
      this.readyStates.set(h.id, { classSelected: true, ready: true });
      this.playerInputs.set(h.id, { dx: 0, dy: 0, attack: false, ability: false });
      this.relics.importState(player, h.build);
      if (h.run && typeof h.run === 'object') this.runData.set(player, h.run as RunData);
      if (isProfileId(h.profileId)) this.profileIds.set(player, h.profileId);
      if (h.bot) {
        player.state.isBot = true;
        this.bots.set(h.id, new BotController(player, h.botAuto ?? true));
      } else {
        player.away = true;
        if (!this.hostId) this.hostId = h.id;
        const id = h.id;
        this.disconnectedPlayers.set(id, {
          name: h.name,
          timeout: setTimeout(() => { this.disconnectedPlayers.delete(id); this.finalizeRemovePlayer(id); }, RECONNECT_TIMEOUT_MS),
        });
      }
    }
    this.modes.reset();
    this.events.reset();
    this.coop.reset(); // [coop]
    this.floors.reset();
    this.rollFloorModifiers();
    this.emitCheckpoint();
    this.generateFloor(this.currentFloor);
    if (this.currentFloor === firstFloor(this.mode)) this.floors.onRunStart();
    this.setPhase('playing');
    this.startGameLoop();
    return true;
  }

  /** 1-10 theme floor: monster pool, hazards, palette and lore all key off this. */
  private get themeFloor(): number {
    return themeFloorOf(this.currentFloor);
  }

  /**
   * Boss Koşusu: bring everyone up to the stage's level and hand out gold for
   * the shop, since there are no rooms to earn either in.
   */
  private prepareBossRushStage(first: boolean): void {
    // [enemies] Derin Zindan starts like a Boss Koşusu stage: a level and some gold.
    const abyss = this.mode === 'abyss';
    if (this.mode !== 'bossrush' && !(abyss && first)) return;
    const level = abyss ? ABYSS_START_LEVEL : BOSS_RUSH_LEVEL_BY_FLOOR[this.currentFloor] ?? 1;
    for (const player of this.players.values()) {
      player.state.gold += abyss ? ABYSS_START_GOLD : first ? BOSS_RUSH_START_GOLD : BOSS_RUSH_STAGE_GOLD;
      if (first) {
        // Silent on the first stage: startGame offers the picks after the phase change.
        if (player.state.level < level) player.addXp(Math.max(0, totalXpForLevel(level) - player.state.xp));
      } else {
        this.grantLevel(player, level);
      }
    }
  }

  /** Which boss waits on this floor. */
  private bossTypeForFloor(): MonsterType {
    if (this.mode === 'timerush') return TIMERUSH_FINAL_BOSS;
    if (this.mode !== 'bossrush' && isFinalFloor(this.mode, this.currentFloor)) return 'boss_demon';
    // Boss Koşusu: each stage draws from a small pool, so no two runs are the
    // same five fights (the last stage is always Karanmir).
    if (this.mode === 'bossrush') {
      const pool = BOSS_RUSH_POOL[this.currentFloor];
      if (pool && pool.length > 0) return pool[Math.floor(this.mapRng() * pool.length)];
    }
    if (this.currentFloor <= STORY_FLOORS) return STORY_BOSS_BY_FLOOR[this.currentFloor] ?? 'boss_spider_queen';
    // [enemies] Derin Zindan: the theme floor's story boss, remixed (Monster.abyssal).
    if (this.mode === 'abyss') return STORY_BOSS_BY_FLOOR[this.themeFloor] ?? 'boss_stone_warden';
    // Sonsuz Derinlik past floor 10: any of the nine.
    return ENDLESS_BOSS_POOL[Math.floor(this.mapRng() * ENDLESS_BOSS_POOL.length)];
  }

  /**
   * Walkable tiles of each room that a monster can actually stand on. Rooms are
   * no longer plain rectangles (L and cross shapes, cave blobs, pillars), so a
   * random point in the bounding box may be inside a wall. Tiles are collected
   * by flood fill from the room centre without crossing doors; "open" tiles
   * (whole 3×3 walkable) come first so large monsters get room to move.
   */
  private buildRoomSpawnTiles(): void {
    this.roomSpawnTiles.clear();
    const h = this.tiles.length;
    const w = this.tiles[0]?.length ?? 0;
    const seen = new Uint8Array(w * h);
    for (const room of this.rooms) {
      seen.fill(0);
      const open: number[] = [];
      const tight: number[] = [];
      const queue: number[] = [];
      if (!isSpawnBlocked(this.tiles[room.centerY]?.[room.centerX])) {
        queue.push(room.centerY * w + room.centerX);
        seen[room.centerY * w + room.centerX] = 1;
      }
      for (let head = 0; head < queue.length; head++) {
        const cur = queue[head];
        const cx = cur % w;
        const cy = (cur - cx) / w;
        const t = this.tiles[cy][cx];
        if (t === 'floor' || t === 'water') {
          let clear = true;
          for (let dy = -1; dy <= 1 && clear; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              const n = this.tiles[cy + dy]?.[cx + dx];
              if (n === undefined || n === 'wall' || n === 'void' || n === 'door' || n === 'door_sealed' || n === 'door_locked') { clear = false; break; }
            }
          }
          (clear ? open : tight).push(cx, cy);
        }
        for (let d = 0; d < 4; d++) {
          const nx = cx + (d === 0 ? 1 : d === 1 ? -1 : 0);
          const ny = cy + (d === 2 ? 1 : d === 3 ? -1 : 0);
          if (nx < room.x || ny < room.y || nx >= room.x + room.width || ny >= room.y + room.height) continue;
          const idx = ny * w + nx;
          if (seen[idx] || isSpawnBlocked(this.tiles[ny][nx])) continue;
          seen[idx] = 1;
          queue.push(idx);
        }
      }
      this.roomSpawnTiles.set(room.id, open.length >= 4 ? open : open.concat(tight));
    }
  }

  /** A random standable point in the room (tile centre). */
  private spawnPoint(room: DungeonRoom): Vec2 {
    const list = this.roomSpawnTiles.get(room.id);
    if (!list || list.length === 0) return { x: room.centerX + 0.5, y: room.centerY + 0.5 };
    const i = Math.floor(Math.random() * (list.length / 2)) * 2;
    return { x: list[i] + 0.5, y: list[i + 1] + 0.5 };
  }

  /** Keep `pos` if a monster can stand there, otherwise snap to the nearest spawn tile. */
  private safePoint(room: DungeonRoom, pos: Vec2): Vec2 {
    const list = this.roomSpawnTiles.get(room.id);
    if (!list || list.length === 0) return pos;
    const tx = Math.floor(pos.x);
    const ty = Math.floor(pos.y);
    let best = -1;
    let bestD = Infinity;
    for (let i = 0; i < list.length; i += 2) {
      if (list[i] === tx && list[i + 1] === ty) return pos;
      const dx = list[i] + 0.5 - pos.x;
      const dy = list[i + 1] + 0.5 - pos.y;
      const d = dx * dx + dy * dy;
      if (d < bestD) { bestD = d; best = i; }
    }
    return best >= 0 ? { x: list[best] + 0.5, y: list[best + 1] + 0.5 } : pos;
  }

  /**
   * Spawn tiles are judged for a one-tile body. A larger monster (or one dropped
   * in a cramped cave pocket) can still overlap a wall there, so anything that
   * cannot stand where it was put moves to the nearest tile of its room where it can.
   */
  private settleMonsters(): void {
    for (const m of this.monsters.values()) {
      const pos = m.state.position;
      if (!m.state.alive || m.canStandAt(pos.x, pos.y, this.tiles)) continue;
      const list = this.roomSpawnTiles.get(m.roomId);
      if (!list) continue;
      let best = -1;
      let bestD = Infinity;
      for (let i = 0; i < list.length; i += 2) {
        const x = list[i] + 0.5;
        const y = list[i + 1] + 0.5;
        const d = (x - pos.x) * (x - pos.x) + (y - pos.y) * (y - pos.y);
        if (d < bestD && m.canStandAt(x, y, this.tiles)) { bestD = d; best = i; }
      }
      if (best < 0) continue;
      pos.x = list[best] + 0.5;
      pos.y = list[best + 1] + 0.5;
      m.spawnPosition.x = pos.x;
      m.spawnPosition.y = pos.y;
    }
  }

  private generateFloor(floor: number): void {
    this.bossRoomOpened = false;
    this.bossEngaged = false;
    this.thresholdAt.clear();
    this.thresholdAttackerAt.clear();
    // Scale each floor for the party that is actually here, not the one that started.
    this.playerCount = Math.max(1, Math.min(4, this.players.size));
    // Clear existing monsters, projectiles, loot, opened chests
    this.monsters.clear();
    this.projectiles.clear();
    this.skills.clear();
    this.content.clear();
    this.loot.clear();
    this.openedChests.clear();

    // Generate dungeon for current floor (scaled by player count)
    const generator = new DungeonGenerator();
    const hasBoss = isBossFloor(this.mode, floor);
    // Kuşatma: tek büyük meydan (ModeDirector kurar), üretici çalışmaz. [training] [duel] Antrenman / düello salonu da öyle.
    const arena = this.mode === 'horde' ? this.modes.buildHordeArena()
      : this.training.active() ? this.training.buildArena()
      : this.duel.active() ? this.duel.buildArena()
      : null;
    const dungeon = arena
      ? {
        ...arena, layout: 'gauntlet' as LayoutId,
        floorDifficulty: { hpMultiplier: FLOOR_CONFIG[1].hpMultiplier, attackMultiplier: FLOOR_CONFIG[1].attackMultiplier, hasBoss: false, floor },
      }
      : generator.generate(floor, this.playerCount, {
        rng: this.mapRng,
        hasBoss,
        layout: this.mode === 'bossrush' ? 'gauntlet' : this.devLayout,
        mode: this.mode,
        forcePuzzle: this.devRoom,
      });
    this.tiles = dungeon.tiles;
    this.rooms = dungeon.rooms;
    this.currentLayout = dungeon.layout;
    // Past floor 10 (Sonsuz Derinlik) the theme loops but the numbers keep climbing.
    const base = FLOOR_CONFIG[STORY_FLOORS];
    this.floorHpMultiplier = floor > STORY_FLOORS
      ? base.hpMultiplier * endlessHpMult(floor, this.mode)
      : dungeon.floorDifficulty.hpMultiplier;
    this.floorAttackMultiplier = floor > STORY_FLOORS
      ? base.attackMultiplier * endlessAttackMult(floor, this.mode)
      : dungeon.floorDifficulty.attackMultiplier;
    if (hasBoss) this.currentBossType = this.bossTypeForFloor();
    this.buildRoomSpawnTiles();

    // Invalidate dungeon cache — tiles/rooms references changed
    this._cachedDungeon = null;

    // Build spatial room lookup grid (O(1) room-at-position instead of O(rooms) linear scan)
    this.buildTileRoomGrid(dungeon.width, dungeon.height);
    this.puzzles.onFloor();

    // Bots start the floor knowing nothing: no room is open to them yet.
    this.humanRooms.clear();
    this.lootSeenAt.clear();
    this.lootDir.reset(); // [loot]
    this.botWorld.stairsX = -1;
    this.botWorld.stairsY = -1;
    this.botWorld.stairsWaitTicks = 0;
    for (let y = 0; y < this.tiles.length && this.botWorld.stairsX < 0; y++) {
      const x = this.tiles[y].indexOf('stairs');
      if (x >= 0) { this.botWorld.stairsX = x; this.botWorld.stairsY = y; }
    }
    for (const bot of this.bots.values()) bot.onFloorChanged();

    // Spawn players in start room
    const startRoom = this.rooms.find((r) => r.isStartRoom);
    if (startRoom) {
      this.currentRoomId = startRoom.id;
      let offset = 0;
      for (const player of this.players.values()) {
        // Side by side on the centre row; snapped onto real floor in case the
        // start room is narrow or oddly shaped.
        const spot = this.safePoint(startRoom, {
          x: startRoom.centerX + 0.5 + (offset % 2 === 0 ? -1 : 1) * Math.ceil(offset / 2),
          y: startRoom.centerY + 0.5,
        });
        player.state.position = { x: spot.x, y: spot.y };
        player.setSpawnPosition({ x: spot.x, y: spot.y });
        offset++;
      }
      // DM_WEAPON_DROPS: a weapon for the party beside the start, every floor.
      if (this.devWeaponDrops) {
        const def = rollWeaponDrop(this.partyClasses(), this.weaponsInPlay());
        if (def) {
          this.spawnWeaponLoot(def.id, this.safePoint(startRoom, {
            x: startRoom.centerX + 3, y: startRoom.centerY + 0.5,
          }));
        }
      }
    }

    // Populate rooms with monsters (scaled for floor and solo)
    this.spawnMonstersInRooms();

    if (startRoom && this.devSpawn.length > 0) {
      this.devSpawn.forEach((entry, i) => {
        const angle = (i / this.devSpawn.length) * Math.PI * 2;
        const monster = this.createScaledMonster(entry.type, this.safePoint(startRoom, {
          x: startRoom.centerX + 0.5 + Math.cos(angle) * 4,
          y: startRoom.centerY + 0.5 + Math.sin(angle) * 3,
        }), startRoom);
        monster.state.hp = Math.max(1, Math.floor(monster.state.maxHp * entry.hp));
      });
    }

    this.modes.onFloorGenerated();
    if (isArenaMode(this.mode)) { // [training] [duel] meydanda olay, takım odası, kat keşfi, kuyu yok
      this.training.onFloorGenerated();
      this.duel.onFloorGenerated();
      return;
    }
    this.events.onFloorGenerated(floor);
    this.coop.onFloorGenerated(); // [coop] takım odaları ve Takım Hedefi
    this.floors.onFloorGenerated(floor, objectivesBlockedBy(this.coop.currentGoalId())); // Kat keşfi: kasa, perde odası, sayfa, hedef (Takım Hedefiyle çakışmadan)
    this.wells.onFloorGenerated(this.rooms); // [well] dileğin bedeli kat başına
    if (this.devBossRoom) this.devSkipToBoss();
    if (this.devRoom && process.env.DM_ROOM_START === '1') this.devStartInPuzzle();
  }

  /** DM_ROOM_START=1 (DM_ROOM ile): takım bulmaca odasının içinde, başlangıç taşının yakınında başlar (görsel deneme). */
  private devStartInPuzzle(): void {
    const room = this.rooms.find((r) => r.puzzle);
    const l = room?.puzzle;
    if (!room || !l) return;
    // Taşın üstü bulmacayı başlatır: taştan 2-3 karo uzakta, odanın içinde bir zemin karosu.
    let spot: Vec2 | null = null;
    for (const [dx, dy] of [[0, 3], [0, -3], [3, 0], [-3, 0], [2, 2], [-2, 2], [2, -2], [-2, -2], [0, 2], [2, 0]]) {
      const x = l.sx + dx, y = l.sy + dy;
      if (this.tiles[y]?.[x] === 'floor' && this.getRoomAtPosition({ x: x + 0.5, y: y + 0.5 }) === room.id) { spot = { x: x + 0.5, y: y + 0.5 }; break; }
    }
    if (!spot) return;
    for (const player of this.players.values()) {
      player.state.position = { x: spot.x, y: spot.y };
      player.setSpawnPosition({ x: spot.x, y: spot.y });
    }
  }

  /** DM_BOSS_ROOM=1: boss girişini ve düşüşünü gerçek dövüşte denemek için. */
  private devSkipToBoss(): void {
    const boss = this.rooms.find((r) => r.isBossRoom);
    // Boss'suz katta bütün odalar temizlenir: hedef doğrudan merdiven ([start-goal] sütununu denemek için).
    for (const r of this.rooms) {
      if (r === boss || r.isStartRoom) continue;
      for (const id of r.monsterIds) this.monsters.delete(id);
      r.monsterIds = [];
      r.cleared = true;
      r.locked = false;
      r.wavesRemaining = 0;
    }
    if (!boss) {
      if (this.devByStairs) this.devStartByStairs();
      return;
    }
    // Kapının iki karo dışı: boss girişi 'playing' → 'boss' geçişiyle açılır, odanın içinde başlamak onu atlar.
    let spot: Vec2 | null = null;
    for (let y = boss.y - 1; y <= boss.y + boss.height && !spot; y++) {
      for (let x = boss.x - 1; x <= boss.x + boss.width && !spot; x++) {
        if (!this.tiles[y]?.[x]?.startsWith('door')) continue;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const t = { x: x + dx * 2 + 0.5, y: y + dy * 2 + 0.5 };
          if (this.tiles[Math.floor(t.y)]?.[Math.floor(t.x)] === 'floor' && this.getRoomAtPosition(t) !== boss.id) { spot = t; break; }
        }
      }
    }
    if (!spot) return;
    for (const player of this.players.values()) {
      player.state.position = { x: spot.x, y: spot.y };
      player.setSpawnPosition({ x: spot.x, y: spot.y });
    }
  }

  private devStartByStairs(): void {
    for (let y = 0; y < this.tiles.length; y++) {
      const x = this.tiles[y].indexOf('stairs');
      if (x < 0) continue;
      for (const player of this.players.values()) {
        player.state.position = { x: x - 1.5, y: y + 0.5 };
        player.setSpawnPosition({ x: x - 1.5, y: y + 0.5 });
      }
      return;
    }
  }

  private spawnMonstersInRooms(): void {
    const clampedPlayers = Math.max(1, Math.min(4, this.playerCount));
    const monsterMultiplier = MONSTER_MULTIPLIER_BY_PLAYERS[clampedPlayers] ?? 1.0;
    const hasteMultiplier = this.hasModifier('haste_monsters') ? MODIFIER_EFFECTS.hasteSpeedMult : 1;

    for (const room of this.rooms) {
      if (room.isStartRoom) continue;
      // Rest rooms are pre-marked cleared by the generator as a safe haven. Spawning
      // monsters in them anyway produced a room that was full of enemies yet already
      // counted as cleared, which falsely opened the full-clear stairs gate.
      if (room.category === 'rest') continue;
      // Shrine and arena start empty too: the altar is safe, the arena only
      // fills once someone lights its brazier.
      if (roomHasCenterProp(room.category)) continue;
      // Puzzle rooms hold a puzzle, not a fight.
      if (room.category === 'puzzle') continue;

      // Champion: a named, two-affix elite and a small escort. Floors without a
      // boss get one, so every floor has a fight worth remembering.
      if (room.category === 'champion') {
        // Bekçi: on the boss-less floors a mini-boss usually holds this room
        // instead of a champion (MINIBOSS_CHANCE), so a run meets both kinds.
        const miniBoss = MINI_BOSS_BY_FLOOR[this.themeFloor];
        if (miniBoss && this.mapRng() < MINIBOSS_CHANCE) {
          this.createScaledMonster(miniBoss, { x: room.centerX + 0.5, y: room.centerY + 0.5 }, room);
          const escorts = MINIBOSS_GUARDS + (clampedPlayers >= 3 ? 1 : 0);
          const escortPool = monsterPoolFor(this.themeFloor, this.mode === 'abyss');
          const escortTypes = composePack(escortPool, escorts);
          for (let i = 0; i < escorts; i++) {
            const angle = (i / escorts) * Math.PI * 2 + Math.PI / 2;
            this.createScaledMonster(escortTypes[i], this.safePoint(room, {
              x: room.centerX + 0.5 + Math.cos(angle) * 2.5,
              y: room.centerY + 0.5 + Math.sin(angle) * 2.5,
            }), room);
          }
          continue;
        }
        const champion = this.createScaledMonster(
          this.pickEliteType(CHAMPION_MIN_BASE_HP),
          { x: room.centerX + 0.5, y: room.centerY + 0.5 },
          room,
        );
        champion.makeChampion(this.currentFloor);
        const guards = CHAMPION_GUARDS + (clampedPlayers >= 3 ? 1 : 0);
        const guardPool = monsterPoolFor(this.themeFloor, this.mode === 'abyss');
        for (let i = 0; i < guards; i++) {
          const angle = (i / guards) * Math.PI * 2;
          this.createScaledMonster(pickWeightedMonster(guardPool), this.safePoint(room, {
            x: room.centerX + 0.5 + Math.cos(angle) * 2,
            y: room.centerY + 0.5 + Math.sin(angle) * 2,
          }), room);
        }
        continue;
      }

      // Combat rooms get reinforcement waves from floor 2 onward, scaling with
      // depth. Boss and special rooms stay single-encounter.
      if (!room.isBossRoom && room.category === 'normal') {
        room.wavesRemaining = this.currentFloor >= 6 ? 2 : this.currentFloor >= 2 ? 1 : 0;
      }

      // Treasure rooms: fewer but nastier defenders guarding a real payout, so the
      // detour is a genuine risk/reward call rather than a free room.
      if (room.category === 'treasure') {
        const guard = new Monster(
          this.pickEliteType(),
          { x: room.centerX, y: room.centerY },
          room.id,
        );
        guard.scaleForFloor(this.monsterHpMult, this.floorAttackMultiplier, this.currentFloor, this.modifierHpMult);
        if (this.isSolo) guard.scaleForSolo();
        guard.scaleForPlayerCount(clampedPlayers);
        guard.makeElite(this.currentFloor);
        this.monsters.set(guard.state.id, guard);
        room.monsterIds.push(guard.state.id);
        continue;
      }

      if (room.isBossRoom) {
        // Boss room: spawn boss type based on floor
        // Boss per floor: BOSS_BY_FLOOR / bossTypeForFloor (mode aware).
        const bossType: MonsterType = this.currentBossType;
        const boss = new Monster(bossType, { x: room.centerX, y: room.centerY }, room.id);
        boss.abyssal = this.mode === 'abyss'; // [enemies] Derin Zindan remix
        // Boss uses its own MONSTER_STATS HP, then scale for floor + players
        boss.scaleForFloor(this.monsterHpMult, this.floorAttackMultiplier, this.currentFloor, this.modifierHpMult);
        if (this.isSolo) boss.scaleForSolo();
        boss.scaleForPlayerCount(clampedPlayers);
        // A Bekçi standing in as a floor boss gets a floor boss's health.
        if (isMiniBoss(bossType)) {
          boss.state.maxHp = Math.floor(boss.state.maxHp * MINIBOSS_AS_MAIN_HP_MULT);
          boss.state.hp = boss.state.maxHp;
        }
        // DM_BOSS_HP: a real fight that ends quickly (fall beat, stairs, victory).
        if (this.devBossHp < 1) boss.state.hp = Math.max(1, Math.floor(boss.state.maxHp * this.devBossHp));
        this.monsters.set(boss.state.id, boss);
        room.monsterIds.push(boss.state.id);

        // Skeleton minions: 1 + playerCount instead of always 2
        const skeletonCount = 1 + clampedPlayers;
        for (let i = 0; i < skeletonCount; i++) {
          const angle = (i / skeletonCount) * Math.PI * 2;
          const skel = new Monster('skeleton', this.safePoint(room, {
            x: room.centerX + Math.cos(angle) * 2,
            y: room.centerY + Math.sin(angle) * 2,
          }), room.id);
          skel.scaleForFloor(this.monsterHpMult, this.floorAttackMultiplier, this.currentFloor, this.modifierHpMult);
          if (this.isSolo) skel.scaleForSolo();
          skel.scaleForPlayerCount(clampedPlayers);
          this.monsters.set(skel.state.id, skel);
          room.monsterIds.push(skel.state.id);
        }

        // For 3-4 players, add goblin elite adds
        if (clampedPlayers >= 3) {
          const goblinCount = clampedPlayers >= 4 ? 2 : 1;
          for (let i = 0; i < goblinCount; i++) {
            const gx = room.centerX + (i === 0 ? -3 : 3);
            const gy = room.centerY + (i === 0 ? 2 : -2);
            const goblin = new Monster('goblin', this.safePoint(room, { x: gx, y: gy }), room.id);
            goblin.scaleForFloor(this.monsterHpMult, this.floorAttackMultiplier, this.currentFloor, this.modifierHpMult);
            goblin.scaleForPlayerCount(clampedPlayers);
            this.monsters.set(goblin.state.id, goblin);
            room.monsterIds.push(goblin.state.id);
          }
        }
      } else {
        // Normal room: base 3-6 monsters scaled by player count multiplier
        const area = room.width * room.height;
        const baseCount = Math.max(MIN_MONSTERS_PER_ROOM, Math.floor(area / ROOM_AREA_PER_MONSTER));
        const swarmMult = this.hasModifier('swarm') ? MODIFIER_EFFECTS.swarmCountMult : 1;
        const scaledCount = Math.min(
          MAX_MONSTERS_PER_ROOM,
          Math.max(1, Math.round(baseCount * monsterMultiplier * swarmMult)),
        );

        const pool = monsterPoolFor(this.themeFloor, this.mode === 'abyss');
        // A composed pack rather than independent rolls: supports are capped and
        // never arrive without something to stand behind (shared/monsters.ts).
        const pack = composePack(pool, scaledCount);

        // [crowd] The cap counts bodies: a swarm slot spends its whole group.
        let bodies = 0;
        for (let i = 0; i < scaledCount && bodies < scaledCount; i++) {
          const type = pack[i];

          const spot = this.spawnPoint(room);
          const mx = spot.x - 0.5;
          const my = spot.y - 0.5;

          // Swarm types spawn in groups (MONSTER_GROUP_SIZE: rats, Mezar Kurdu) — [enemies]
          const group = MONSTER_GROUP_SIZE[type];
          if (group) {
            const groupSize = Math.min(scaledCount - bodies, group[0] + Math.floor(Math.random() * (group[1] - group[0] + 1)));
            bodies += groupSize;
            for (let r = 0; r < groupSize; r++) {
              const rx = mx + (Math.random() - 0.5) * 1.5;
              const ry = my + (Math.random() - 0.5) * 1.5;
              const rat = new Monster(type, this.safePoint(room, { x: rx + 0.5, y: ry + 0.5 }), room.id);
              rat.scaleForFloor(this.monsterHpMult, this.floorAttackMultiplier, this.currentFloor, this.modifierHpMult);
              if (this.isSolo) rat.scaleForSolo();
              rat.scaleForPlayerCount(clampedPlayers);
              this.monsters.set(rat.state.id, rat);
              room.monsterIds.push(rat.state.id);
            }
          } else {
            bodies += 1;
            const monster = new Monster(type, { x: mx + 0.5, y: my + 0.5 }, room.id);
            monster.scaleForFloor(this.monsterHpMult, this.floorAttackMultiplier, this.currentFloor, this.modifierHpMult);
            if (this.isSolo) monster.scaleForSolo();
            monster.scaleForPlayerCount(clampedPlayers);
            this.monsters.set(monster.state.id, monster);
            room.monsterIds.push(monster.state.id);
          }
        }

        // Elite monster: %15 + kat*3% şansla bir elite canavar spawn et (max %60)
        // The difficulty tier scales the chance on top; ELITE_CHANCE_CAP keeps
        // even Kâbus from putting an elite in literally every room.
        const eliteChance = Math.min(
          ELITE_CHANCE_CAP,
          Math.min(0.6, 0.15 + this.currentFloor * 0.03) * this.diff.eliteChance
            * (this.hasModifier('elite_tide') ? MODIFIER_EFFECTS.eliteTideChanceMult : 1)
            * this.runMult('eliteChance'),
        );
        if (Math.random() < eliteChance) {
          const eliteType = this.pickEliteType();
          const elite = new Monster(eliteType, this.spawnPoint(room), room.id);
          elite.scaleForFloor(this.monsterHpMult, this.floorAttackMultiplier, this.currentFloor, this.modifierHpMult);
          if (this.isSolo) elite.scaleForSolo();
          elite.scaleForPlayerCount(clampedPlayers);
          elite.makeElite(this.currentFloor);
          this.monsters.set(elite.state.id, elite);
          room.monsterIds.push(elite.state.id);
        }
      }
    }

    this.settleMonsters();

    // Floor modifier: hızlı canavarlar
    if (hasteMultiplier > 1) {
      for (const monster of this.monsters.values()) {
        monster.floorSpeedMultiplier = hasteMultiplier;
      }
    }
  }

  private startGameLoop(): void {
    if (this.gameLoopTimer) return;

    this.gameLoopTimer = setInterval(() => {
      if (!PERF_LOG) { this.safeTick(); return; }
      const t0 = performance.now();
      this.safeTick();
      this.perfSample(performance.now() - t0);
    }, TICK_MS);
  }

  // [stable] (10 Ara 2026, sahibi: "sunucudan falan da düşmeyelim lütfen … oyunu baltalayacak şeyler"):
  // bir tick hatası süreci (ve sunucudaki herkesi) düşürmez. Tek seferlik hata kaydedilip geçilir; oda üst üste
  // TICK_ERROR_LIMIT tick hata verirse yalnız bu oda kapanır ve istemciler kat başı kaydıyla aynı kodla yeniden kurar.
  private tickErrors = 0;
  private recovering = false;
  private safeTick(): void {
    try {
      this.gameTick();
      this.tickErrors = 0;
    } catch (err) {
      this.tickErrors++;
      if (this.tickErrors === 1 || this.tickErrors % 20 === 0) {
        console.error(`[Room ${this.roomCode}] tick hatası (${this.tickErrors} üst üste, faz ${this.phase})`, err);
      }
      if (this.tickErrors >= TICK_ERROR_LIMIT) this.recoverRoom();
    }
  }

  /** [stable] Bozulan odayı bırak: oyunculara söyle, odayı kapat, bağlantıları kes (istemci kayıtla döner). */
  private recoverRoom(): void {
    if (this.recovering) return;
    this.recovering = true;
    this.stopGameLoop();
    console.error(`[Room ${this.roomCode}] kurtarma: oda kapanıyor, oyuncular kat başı kaydıyla dönecek`);
    this.io.to(this.roomCode).emit('server:restarting', { reason: 'recover' });
    setTimeout(() => {
      this.destroy();
      this.onEmpty(this.roomCode);
      this.io.in(this.roomCode).disconnectSockets(true);
    }, 1500);
  }

  // DM_PERF=1: tick cost and broadcast size, logged as one JSON line every 5 s
  // (scripts/perf-bench.mjs reads it). Off by default; nothing is measured then.
  private readonly perfTicks: number[] = [];
  private perfBytes = 0;
  private perfFrames = 0;
  private perfSample(ms: number): void {
    this.perfTicks.push(ms);
    if (this.perfTicks.length < TICK_RATE * 5) return;
    const sorted = this.perfTicks.slice().sort((a, b) => a - b);
    const q = (f: number) => Number(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * f))].toFixed(3));
    let monsters = 0;
    for (const m of this.monsters.values()) if (m.state.alive) monsters++;
    console.log(`[perf] ${JSON.stringify({
      room: this.roomCode, tickP50: q(0.5), tickP95: q(0.95), tickMax: q(1), monsters,
      projectiles: this.projectiles.size, players: this.players.size,
      bytesPerFrame: this.perfFrames > 0 ? Math.round(this.perfBytes / this.perfFrames) : 0,
    })}`);
    this.perfTicks.length = 0;
    this.perfBytes = 0;
    this.perfFrames = 0;
  }

  private stopGameLoop(): void {
    if (this.gameLoopTimer) {
      clearInterval(this.gameLoopTimer);
      this.gameLoopTimer = null;
    }
  }

  /**
   * Everything that scales damage arriving at a player. Fragile and Glass Cannon
   * both live here so they compound rather than one silently overwriting the
   * other, which is what separate inline ternaries would have done.
   */
  private incomingDamageMult(): number {
    let m = 1;
    if (this.hasModifier('fragile')) m *= MODIFIER_EFFECTS.fragileDamageTaken;
    if (this.hasModifier('glass_cannon')) m *= MODIFIER_EFFECTS.glassCannonDamageTaken;
    return m;
  }

  /** Scales damage the players deal. */
  private outgoingDamageMult(): number {
    let m = this.hasModifier('glass_cannon') ? MODIFIER_EFFECTS.glassCannonPlayerDamage : 1;
    if (this.hasModifier('glass_ball')) m *= MODIFIER_EFFECTS.glassBallDamageMult;
    return m;
  }

  /** Monsters hit harder or softer depending on the floor's trade-offs. */
  private monsterDamageMult(): number {
    let m = 1;
    if (this.hasModifier('frenzy')) m *= MODIFIER_EFFECTS.frenzyDamageMult;
    if (this.hasModifier('brittle_foes')) m *= MODIFIER_EFFECTS.brittleDamageMult;
    if (this.hasModifier('glass_ball')) m *= MODIFIER_EFFECTS.glassBallDamageMult;
    return m * this.diff.monsterDamage;
  }

  /**
   * Floor HP scaling, including Swarm's reduction.
   *
   * There are three spawn sites (normal rooms, treasure guards, bosses) and a
   * multiplier applied inline would sooner or later be applied at two of them.
   */
  private get monsterHpMult(): number {
    return this.floorHpMultiplier * this.diff.monsterHp;
  }

  /**
   * The floor modifiers' share (Swarm, Bounty), passed apart so a boss can cap it
   * (Monster.scaleModifierHp → BOSS_MODIFIER_HP_CAP, together with the path and
   * the floor event): stacked, they used to swing a boss's health 0.6-1.8×.
   */
  private get modifierHpMult(): number {
    return (this.hasModifier('swarm') ? MODIFIER_EFFECTS.swarmHpMult : 1)
      * (this.hasModifier('bounty') ? MODIFIER_EFFECTS.bountyHpMult : 1);
  }

  private hasModifier(id: string): boolean {
    const mods = this.currentFloorModifiers;
    for (let i = 0; i < mods.length; i++) {
      if (mods[i].id === id) return true;
    }
    return false;
  }

  private gameTick(): void {
    if (this.phase !== 'playing' && this.phase !== 'boss') return;
    // With every human dropped the run holds its breath: bots do not play on
    // alone, and the room closes when the reconnect window runs out.
    if (this.bots.size > 0 && !this.hasPresentHuman()) return;
    if (this.isPaused()) {
      // The world stands still, but picks and offers made while paused must
      // still reach the client (a card pick would otherwise hang forever).
      this.pausedFrames += 1;
      if (this.pausedFrames % 4 === 0) this.broadcastState();
      return;
    }
    this.pausedFrames = 0;

    this.tick += 1;
    this.floorAdvancedThisTick = false;
    if (this.tick % RUN_PROGRESS_EVERY_TICKS === 0) this.emitRunProgress();

    // DM_GOD: the party is topped up every tick, so a fight can be watched.
    if (this.devGod) {
      for (const p of this.players.values()) {
        if (!this.devGodName || p.state.name === this.devGodName) {
          p.devGod = true;
          if (p.state.alive) p.state.hp = p.state.maxHp;
        }
      }
    }

    // Co-op aura computation (every 5 ticks, 4x/sec — cheap but not per-frame)
    if (this.tick % 5 === 0) {
      this.computeCoOpAuras();
    }
    this.relics.tick(this.tick);

    // Keep the boss room sealed until the rest of the floor is cleared, then open
    // it once. Boss floors previously placed no stairs and imposed no gate, so a
    // party could sprint past every room straight to the boss — the exact opposite
    // of the full-clear rule non-boss floors enforce.
    if (!this.bossRoomOpened) {
      const bossRoom = this.rooms.find((r) => r.isBossRoom);
      if (bossRoom) {
        const restCleared = this.rooms.every(
          (r) => r.isBossRoom || r.isStartRoom || r.cleared,
        );
        if (restCleared) {
          this.bossRoomOpened = true;
          this.unlockRoom(bossRoom);
          this.io.to(this.roomCode).emit('game:boss_room_open', { roomId: bossRoom.id });
        } else if (!bossRoom.locked) {
          this.sealRoom(bossRoom);
        }
      } else {
        this.bossRoomOpened = true;
      }
    }

    // [stairs-gather] Merdiven çağrısının süresi doldu ya da takım toplandı.
    if (this.coop.tickDescend() && nextFloor(this.mode, this.currentFloor) !== null) {
      this.io.to(this.roomCode).emit('game:stairs_used');
      this.advanceToNextFloor();
    }

    // Arena clock: a wave that is not finished in time gets the next one on top.
    for (const room of this.rooms) {
      if (room.category !== 'arena' || room.cleared || room.wavesRemaining <= 0) continue;
      if (room.arenaDeadlineTick && this.tick >= room.arenaDeadlineTick) {
        room.wavesRemaining -= 1;
        this.spawnWave(room);
      }
    }

    // Single-pass: determine active rooms + find most-populated room
    const activeRoomIds = this._activeRoomIds;
    activeRoomIds.clear();
    const roomCounts = this._roomCountsMap;
    roomCounts.clear();
    for (const player of this.players.values()) {
      if (!player.state.alive) continue;
      this.applyHazardTile(player);
      const roomId = this.getRoomAtPosition(player.state.position);
      if (roomId !== null) {
        // [boss-wake] The boss room counts only once a human is past the wall row.
        if (!this.bossEngaged && roomId === this.bossRoomId() && !this.bossEngagedBy(player, roomId)) continue;
        activeRoomIds.add(roomId);
        if (!player.state.isBot) this.humanRooms.add(roomId);
        // Entering an uncleared combat room seals it.
        const entered = this.rooms.find((r) => r.id === roomId);
        if (entered && !entered.cleared && !entered.isStartRoom && entered.monsterIds.length > 0) {
          this.lockRoom(entered);
        }
        const prev = roomCounts.get(roomId) ?? 0;
        roomCounts.set(roomId, prev + 1);
      }
    }
    if (activeRoomIds.size > 0) {
      let maxCount = 0;
      for (const [rid, count] of roomCounts) {
        if (count > maxCount) {
          maxCount = count;
          this.currentRoomId = rid;
        }
      }
    }

    this.duel.update(); // [duel] raunt akışı, halka, küreler; vekiller kahramanların üstüne
    this.training.update(); // [training] kukla sayaçları, yürüyüş, ölümsüzlük

    // Build monster target list for auto-aim (reuse array, reference state directly)
    const allTargets = this._monsterTargetsBuf;
    let mtIdx = 0;
    for (const m of this.monsters.values()) {
      if (mtIdx < allTargets.length) {
        allTargets[mtIdx].position = m.state.position;
        allTargets[mtIdx].alive = m.state.alive && !m.hidden;
      } else {
        allTargets.push({ position: m.state.position, alive: m.state.alive && !m.hidden });
      }
      mtIdx++;
    }
    allTargets.length = mtIdx;

    // AI companions decide their inputs for this tick
    if (this.bots.size > 0) this.updateBots();

    // Process player inputs
    for (const [socketId, player] of this.players) {
      const input = this.playerInputs.get(socketId);
      if (!input) continue;
      // [duel] Geri sayımda girdi donar; kendi takımının vekilleri bu kahramanın vuruşlarına kapalı, nişan karşı takımda.
      if (this.duel.holdsInput()) { input.dx = 0; input.dy = 0; input.attack = false; input.ability = false; input.ultimate = false; input.skill2 = false; input.dodge = false; }
      this.duel.mask(player.state.id);
      const monsterTargets = this.duel.targetsFor(player, allTargets);

      const droughtActive = this.hasModifier('drought');
      const projectile = player.processInput(input, this.tiles, this.tick, monsterTargets, droughtActive);
      // [predict] Echo the input this tick's movement used (client prediction).
      if (input.seq !== undefined) player.state.inputSeq = input.seq;
      if (projectile) {
        this.projectiles.set(projectile.state.id, projectile);
      }
      if (player.extraProjectiles.length > 0) {
        for (const extra of player.extraProjectiles) this.projectiles.set(extra.state.id, extra);
        player.extraProjectiles.length = 0;
      }

      player.aimDist = input.aimAngle !== undefined ? input.aimDist : undefined; // [aim]
      // [input-buffer] E / C / F pressed a moment early (cooldown, stun, freeze) fire as soon as they can.
      const buf = player.skillBuffer;
      if (input.ability) buf.ability = ATTACK_BUFFER_TICKS + 1;
      if (input.skill2) buf.skill2 = ATTACK_BUFFER_TICKS + 1;
      if (input.ultimate) buf.ultimate = ATTACK_BUFFER_TICKS + 1;
      // Process ability
      if (buf.ability > 0) {
        buf.ability--;
        const abilityResult = player.useAbility(monsterTargets, input.aimAngle, this.tiles);
        if (abilityResult) {
          buf.ability = 0;
          this.coop.onSkillUsed(player); // [coop] Ortak Hamle penceresi
          switch (abilityResult.type) {
            case 'shield_wall': {
              // Shield Wall doubles as the warrior's taunt. Raising the shield
              // dumps threat on everything nearby, which is what finally makes
              // "hold the line" a thing a player can actually do — previously
              // every monster simply chased whoever stood closest.
              for (const monster of this.monsters.values()) {
                if (!monster.state.alive) continue;
                const tdx = monster.state.position.x - player.state.position.x;
                const tdy = monster.state.position.y - player.state.position.y;
                if (tdx * tdx + tdy * tdy > TAUNT_RADIUS * TAUNT_RADIUS) continue;
                monster.addThreat(player.state.id, TAUNT_THREAT);
              }
              break;
            }
            case 'ice_storm': {
              // Yarıçap içindeki tüm canavarlara hasar ver
              let stormHits = 0;
              for (const [monsterId, monster] of this.monsters) {
                if (!monster.state.alive) continue;
                const dx = monster.state.position.x - abilityResult.position.x;
                const dy = monster.state.position.y - abilityResult.position.y;
                const dist = Math.sqrt(dx * dx + dy * dy);
                if (dist <= abilityResult.radius) {
                  stormHits++;
                  const actualDamage = monster.takeDamage(abilityResult.damage, 'heavy', 'ice');
                  const label = this.afterPlayerHit(monster, player, actualDamage);
                  player.state.totalDamageDealt += actualDamage;
                  player.applyLifesteal(actualDamage);
                  monster.applySlow(0.5, 60); // %50 yavaşlama, 3 saniye
                  // Radial knockback from storm center
                  monster.applyKnockback(dx, dy, 4);
                  this.queueDamage(monsterId, actualDamage, player.state.id, {
                    damageType: 'ice', kx: dx, ky: dy, shake: 0.5, label,
                  });
                  if (!monster.state.alive) {
                    this.handleMonsterKilled(monster, player.state.id);
                  }
                }
              }
              // Kimseye değmeyen fırtına beklemenin çoğunu geri verir (boşa basış bütün dövüşü yakmasın).
              if (stormHits === 0) player.refundAbilityCooldown(WHIFF_COOLDOWN_REFUND);
              break;
            }
            case 'arrow_rain': {
              for (const proj of abilityResult.projectiles) {
                this.projectiles.set(proj.state.id, proj);
              }
              break;
            }
            case 'healing_wave': {
              // Heal all alive allies (including self) within radius
              for (const [, ally] of this.players) {
                if (!ally.state.alive || !this.duel.allies(ally.state.id, player.state.id)) continue; // [duel] rakibe şifa yok
                const dx = ally.state.position.x - abilityResult.position.x;
                const dy = ally.state.position.y - abilityResult.position.y;
                const dist = Math.sqrt(dx * dx + dy * dy);
                if (dist <= abilityResult.radius) {
                  const prevHp = ally.state.hp;
                  ally.state.hp = Math.min(ally.state.maxHp, ally.state.hp + abilityResult.healAmount);
                  const healed = ally.state.hp - prevHp;
                  if (healed > 0) {
                    this.queueDamage(ally.state.id, healed, player.state.id, {
                      isHeal: true, damageType: 'holy',
                    });
                  }
                }
              }
              this.coop.onHealWave(player, abilityResult.position, abilityResult.radius); // [coop] Arınma
              break;
            }
            case 'shadow_step':
            case 'acid_flask': {
              this.skills.resolveAbility(player, abilityResult);
              break;
            }
          }
        }
      }

      // İkinci yetenek (sağ tık / C). Cooldown and mana are checked inside
      // useSecondary; everything it does to the room goes through SkillEffects.
      if (buf.skill2 > 0) {
        buf.skill2--;
        const secondary = player.useSecondary(monsterTargets, input.aimAngle, this.tiles, this.players.values());
        if (secondary) {
          buf.skill2 = 0;
          this.getRunData(player).secondaryUses += 1;
          this.skills.resolveSecondary(player, secondary);
          this.coop.onSkillUsed(player); // [coop]
        }
      }

      // Ultimate handling — per-class powerful ability (F key, level 5+, 45s CD)
      if (buf.ultimate > 0) {
        buf.ultimate--;
        const ultResult = player.useUltimate(monsterTargets, input.aimAngle, this.tiles);
        if (ultResult) {
          buf.ultimate = 0;
          this.io.to(this.roomCode).emit('game:ultimate_activated', {
            playerId: player.state.id,
            playerClass: player.state.class,
            kind: ultResult.type,
          });
          switch (ultResult.type) {
            case 'berserker_rush': {
              for (const slash of ultResult.slashes) {
                this.projectiles.set(slash.state.id, slash);
              }
              break;
            }
            case 'arcane_nova': {
              // AoE with all 3 elements triggered per monster
              const elements: Array<'fire' | 'ice' | 'poison'> = ['fire', 'ice', 'poison'];
              let novaHits = 0;
              for (const [monsterId, monster] of this.monsters) {
                if (!monster.state.alive) continue;
                const dx = monster.state.position.x - ultResult.position.x;
                const dy = monster.state.position.y - ultResult.position.y;
                const dist = Math.sqrt(dx * dx + dy * dy);
                if (dist <= ultResult.radius) {
                  novaHits++;
                  const elem = elements[Math.floor(Math.random() * elements.length)];
                  const actual = monster.takeDamage(ultResult.damage, 'heavy', elem);
                  const label = this.afterPlayerHit(monster, player, actual);
                  player.state.totalDamageDealt += actual;
                  player.applyLifesteal(actual);
                  monster.applyKnockback(dx, dy, 6, 4);
                  this.queueDamage(monsterId, actual, player.state.id, {
                    damageType: elem, isCrit: true, kx: dx, ky: dy, shake: 0.9, label,
                  });
                  if (!monster.state.alive) this.handleMonsterKilled(monster, player.state.id);
                }
              }
              if (novaHits === 0) player.refundUltimateCooldown(WHIFF_COOLDOWN_REFUND);
              break;
            }
            case 'piercing_volley': {
              for (const p of ultResult.projectiles) {
                this.projectiles.set(p.state.id, p);
              }
              break;
            }
            case 'divine_intervention': {
              // Heal all alive allies + grant immunity
              for (const [, ally] of this.players) {
                if (!ally.state.alive || !this.duel.allies(ally.state.id, player.state.id)) continue; // [duel] rakibe şifa yok
                const prevHp = ally.state.hp;
                ally.state.hp = Math.min(ally.state.maxHp, ally.state.hp + ultResult.healAmount);
                const healed = ally.state.hp - prevHp;
                if (healed > 0) {
                  this.queueDamage(ally.state.id, healed, player.state.id, {
                    isHeal: true, damageType: 'holy',
                  });
                }
                ally.grantImmunity(ultResult.immunityTicks);
              }
              break;
            }
            case 'blade_storm': {
              for (const p of ultResult.projectiles) {
                this.projectiles.set(p.state.id, p);
              }
              break;
            }
            case 'grand_mixture': {
              this.skills.resolveUltimate(player, ultResult);
              break;
            }
          }
        }
      }

      // Reset attack flag after processing
      input.attack = false;
      input.ability = false;
      input.ultimate = false;
      input.skill2 = false;
      // Takla da tek seferlik: handleInput onu OR'la tutuyordu ve burada hiç
      // sıfırlanmıyordu, bu yüzden bir kez Q'ya basınca bekleme her bittiğinde
      // kahraman yeniden takla atıyordu.
      input.dodge = false;
    }
    this.duel.unmask(); // [duel]
    this.duel.pin(); // [duel] vekiller yürüyen kahramanların yeni yerinde

    // [spacing] Kahramanlar aynı karoya yığılmasın: yumuşak, bütçeli itme.
    separatePlayers(this.players.values(), this.tiles, this._spacingBuf);

    // Puzzle rooms read where everyone just moved (and push them off blocks).
    this.puzzles.update(this.tick);
    // [coop] işaret/söz ömrü, sürünme, takım odaları, zar ve oylama.
    this.coop.update();

    // Burning ground: random fire damage to players every 40 ticks
    if (this.hasModifier('burning_ground') && this.tick % 40 === 0) {
      for (const [, player] of this.players) {
        if (!player.state.alive) continue;
        // 25% chance per player per tick interval
        if (Math.random() < 0.25) {
          const burnDmg = 3 + this.currentFloor;
          const burnResult = player.takeDamage(burnDmg, 'normal', 'dot');
          if (!burnResult.dodged && burnResult.effectiveDamage > 0) {
            this.queueDamage(player.state.id, burnResult.effectiveDamage, 'burning_ground', {
              damageType: 'fire', shake: 0.1,
            });
          }
          if (!player.state.alive) {
            this.handlePlayerDeath(player);
          }
        }
      }
    }

    // Special room effects. Rest rooms restore, trap rooms punish — both were
    // assigned by the generator and then read by nothing at all.
    if (this.tick % 20 === 0) {
      this.processSpecialRooms();
    }

    // Elemental DoT ticks on monsters (burn/poison) every 20 ticks
    if (this.tick % 20 === 0) {
      for (const [monsterId, monster] of this.monsters) {
        if (!monster.state.alive) continue;
        if (monster.state.burnTicks > 0) {
          const burnDot = 4 + Math.floor(this.currentFloor * 0.8);
          const actual = monster.takeDamage(burnDot, 'normal', 'physical');
          const burnSrc = monster.burnSourceId ?? 'burning';
          this.queueDamage(monsterId, actual, burnSrc, { damageType: 'fire', shake: 0.05 });
          if (!monster.state.alive) this.handleMonsterKilled(monster, burnSrc);
        }
        if (monster.state.poisonTicks > 0) {
          const poisonDot = 3 + Math.floor(this.currentFloor * 0.5);
          const actual = monster.takeDamage(poisonDot, 'normal', 'physical');
          const poisonSrc = monster.poisonSourceId ?? 'poison';
          this.queueDamage(monsterId, actual, poisonSrc, { damageType: 'poison', shake: 0.05 });
          if (!monster.state.alive) this.handleMonsterKilled(monster, poisonSrc);
        }
        // Weapon bleed (Kıvrık Pala) — no source on the hit, so it never shatters ice.
        if (monster.state.alive && monster.bleedTicks > 0) {
          const actual = monster.takeDamage(monster.bleedDamage, 'normal', 'physical');
          const bleedSrc = monster.bleedSourceId ?? 'bleed';
          const bleeder = this.players.get(bleedSrc);
          if (bleeder) bleeder.state.totalDamageDealt += actual;
          this.queueDamage(monsterId, actual, bleedSrc, { damageType: 'physical', shake: 0.05 });
          if (!monster.state.alive) this.handleMonsterKilled(monster, bleedSrc);
        }

        // Lava burns monsters too.
        //
        // If it only hurt players it would be a pure tax; hurting both makes a
        // pool a piece of terrain you can fight around, and kiting something
        // heavy across one is a real answer to it. Bosses are exempt — their
        // arenas have no pools, and a boss cooked by scenery is not a fight.
        if (!monster.state.type.startsWith('boss_')) {
          const mx = Math.floor(monster.state.position.x);
          const my = Math.floor(monster.state.position.y);
          if (this.tiles[my]?.[mx] === 'lava') {
            const actual = monster.takeDamage(LAVA_DAMAGE, 'normal', 'physical');
            // Credit the nearest player, so pulling an enemy into lava still
            // pays out. With nobody close it is scenery and awards nothing.
            const src = this.nearestPlayerId(monster.state.position, LAVA_CREDIT_RADIUS) ?? 'lava';
            this.queueDamage(monsterId, actual, src, { damageType: 'fire', shake: 0.05 });
            if (!monster.state.alive) this.handleMonsterKilled(monster, src);
          }
        }
      }
    }

    // Update monsters (only in active rooms) — reuse buffer to avoid 3 array allocations per tick
    const alivePlayers = this._alivePlayersBuf;
    alivePlayers.length = 0;
    for (const p of this.players.values()) {
      if (p.state.alive && !p.away) {
        alivePlayers.push({ id: p.state.id, position: p.state.position, alive: true });
      }
    }
    this.nav.beginTick(this.tick, this.tiles, alivePlayers, this.monsters); // [nav] akış alanı, ayrışma, kuşatma

    const bossRoomRef = this.rooms.find((r) => r.isBossRoom);
    const sealedBossId = !this.bossRoomOpened && bossRoomRef ? bossRoomRef.id : -1;
    // Açılmış ama dövüşü başlamamış, içinde kimsenin olmadığı boss odası bekler: kapıda duran oyuncu boss'u koridora çekemez (giriş sahnesi
    // atlanıyordu). Hasar alır; ilk vuruş (`thresholdAnswer`) ya da odaya giriş dövüşü başlatır ve uyandırır.
    const waitingBossId = this.bossRoomOpened && this.phase === 'playing' && bossRoomRef && !bossRoomRef.cleared
      && !activeRoomIds.has(bossRoomRef.id) ? bossRoomRef.id : -1;
    for (const [monsterId, monster] of this.monsters) {
      if (!monster.state.alive) continue;
      // Kaçan Hazine Cücesi'ni EventDirector yürütür.
      if (this.events.isScripted(monster)) continue;
      if (this.duel.isProxy(monster) || this.training.holdsAi(monster)) continue; // [duel] vekil düşünmez · [training] kukla kendi yürür
      // Activate on spawn-room occupancy OR proximity to any living player.
      // Room-only activation froze any monster that chased a player into a corridor
      // (corridors belong to no room), which made corridor-kiting strictly dominant.
      // [threshold] A monster a player has just hit stays awake however far away they stand.
      // A sealed boss room sleeps until the rest of the floor is cleared: its
      // guests neither fight through the door nor take damage from outside it.
      monster.sealed = sealedBossId >= 0 && monster.roomId === sealedBossId;
      if (monster.sealed) { monster.state.targetPlayerId = null; continue; }
      if (waitingBossId >= 0 && monster.roomId === waitingBossId && monster.provokedTicks <= 0) { monster.state.targetPlayerId = null; continue; }
      if (!activeRoomIds.has(monster.roomId) && !this.isMonsterNearAnyPlayer(monster) && monster.provokedTicks <= 0) continue;

      const attackResult = monster.update(alivePlayers, this.tiles);
      this.thresholdAnswer(monster); // [threshold]

      // Ranged monsters fire on their active frame. The monster-projectile branch
      // of the collision loop already existed but nothing had ever produced one.
      if (monster.pendingProjectile) {
        const shot = monster.pendingProjectile;
        // Sis Bombası: a blinded caster still fires, just not at anyone.
        if (monster.isBlinded()) {
          const wild = Math.atan2(shot.dirY, shot.dirX) + (Math.random() < 0.5 ? -1 : 1) * (0.7 + Math.random() * 0.6);
          shot.dirX = Math.cos(wild);
          shot.dirY = Math.sin(wild);
        }
        const projType = MONSTER_PROJECTILES[monster.state.type] ?? 'stone_shard';
        const proj = new Projectile(
          monsterId,
          {
            x: monster.state.position.x + shot.dirX * 0.6,
            y: monster.state.position.y + shot.dirY * 0.6,
          },
          { x: shot.dirX, y: shot.dirY },
          Math.floor(shot.damage * this.diff.monsterDamage * monster.damageOutMult()),
          projType,
        );
        this.projectiles.set(proj.state.id, proj);
      }

      if (attackResult) {
        const targetPlayer = this.players.get(attackResult.targetId);
        // Sis Bombası: a swing thrown from inside the smoke hits nothing.
        if (targetPlayer && monster.isBlinded()) {
          this.queueDamage(attackResult.targetId, 0, monsterId, { label: 'miss' });
        } else if (targetPlayer) {
          const fragileMultiplier = this.incomingDamageMult();
          const isBoss = monster.state.type.startsWith('boss_');
          const severity: 'normal' | 'crit' | 'boss' = isBoss ? 'boss' : 'normal';
          // [skill] Long-telegraphed swings hit harder, quick chip hits softer (shared/difficulty.ts).
          const weight = telegraphHitMult(this.diff, ATTACK_PROFILES[monster.state.type]?.windupTicks ?? TELEGRAPH_WEIGHT.chipTicks);
          const scaled = attackResult.damage * fragileMultiplier * this.monsterDamageMult() * monster.damageOutMult() * weight;
          const result = targetPlayer.takeDamage(Math.floor(scaled), severity);
          if (result.absorbed) this.queueDamage(attackResult.targetId, 0, monsterId, { label: 'barrier' });
          if (!result.dodged && result.effectiveDamage > 0) {
            // Vampiric elites heal off the damage they land.
            if (monster.hasAffix('vampiric')) {
              monster.state.hp = Math.min(
                monster.state.maxHp,
                monster.state.hp + Math.floor(result.effectiveDamage * VAMPIRIC_LIFESTEAL),
              );
            }
            // Knockback player away from monster
            const ndx = targetPlayer.state.position.x - monster.state.position.x;
            const ndy = targetPlayer.state.position.y - monster.state.position.y;
            targetPlayer.applyKnockback(ndx, ndy, isBoss ? 6 : 3);
            this.queueDamage(attackResult.targetId, result.effectiveDamage, monsterId, {
              kx: ndx, ky: ndy, shake: isBoss ? 0.9 : 0.5,
            });
            // Thorns hasarı — canavar saldırana yansıyan hasar
            if (result.thornsDamage > 0) {
              const thornsDmg = monster.takeDamage(result.thornsDamage);
              this.queueDamage(monsterId, thornsDmg, attackResult.targetId, { damageType: 'physical' });
              if (!monster.state.alive) {
                this.handleMonsterKilled(monster, attackResult.targetId);
              }
            }
          }

          if (!targetPlayer.state.alive) {
            this.handlePlayerDeath(targetPlayer);
          }
        }
      }

      // Content pack 2: danger zones, summons and mana drains this monster asked for.
      this.content.afterMonsterUpdate(monster);

      // Spider web: apply slow debuff to targeted player
      if (monster.webTarget) {
        const webPlayer = this.players.get(monster.webTarget.playerId);
        if (webPlayer && webPlayer.state.alive) {
          webPlayer.applySlow(monster.webTarget.slowMult, monster.webTarget.slowTicks);
        }
      }

      // Mushroom poison aura: damage nearby players
      for (const poisonTarget of monster.poisonAuraTargets) {
        const poisonPlayer = this.players.get(poisonTarget.playerId);
        if (poisonPlayer && poisonPlayer.state.alive) {
          poisonPlayer.applyPoison(POISON_STATUS_TICKS);
          const poisonResult = poisonPlayer.takeDamage(poisonTarget.damage, 'normal', 'dot');
          if (!poisonResult.dodged && poisonResult.effectiveDamage > 0) {
            this.queueDamage(poisonTarget.playerId, poisonResult.effectiveDamage, monsterId, {
              damageType: 'poison', shake: 0.1,
            });
          }

          if (!poisonPlayer.state.alive) {
            this.handlePlayerDeath(poisonPlayer);
          }
        }
      }

      // Side boss AoE hits (forge slam, stone slam, flame spin/charge)
      for (const aoeHit of monster.aoeHits) {
        const aoePlayer = this.players.get(aoeHit.playerId);
        if (aoePlayer && aoePlayer.state.alive) {
          const fragileMultiplier = this.incomingDamageMult();
          const aoeResult = aoePlayer.takeDamage(
            Math.floor(aoeHit.damage * fragileMultiplier * this.diff.monsterDamage * monster.damageOutMult() * this.diff.heavyHitMult), 'boss',
          );
          if (!aoeResult.dodged && aoeResult.effectiveDamage > 0) {
            const ndx = aoePlayer.state.position.x - monster.state.position.x;
            const ndy = aoePlayer.state.position.y - monster.state.position.y;
            aoePlayer.applyKnockback(ndx, ndy, 8, 5);
            this.queueDamage(aoeHit.playerId, aoeResult.effectiveDamage, monsterId, {
              kx: ndx, ky: ndy, shake: 1.0,
            });
          }
          if (!aoePlayer.state.alive) {
            this.handlePlayerDeath(aoePlayer);
          }
        }
      }

      // Bomber: the fuse ran out this tick. Its blast was applied through aoeHits
      // just above; all that is left is to show it and free its summoner's slot.
      if (monster.selfDestructed) {
        monster.selfDestructed = false;
        this.io.to(this.roomCode).emit('game:elite_explosion', {
          x: monster.state.position.x,
          y: monster.state.position.y,
          radius: MONSTER_BEHAVIOR.bomber.blastRadius,
        });
        continue;
      }

      // Ayazlı elites chill the ground around them: stand in the ring and you
      // are slowed, which is exactly when you least want to be.
      if (monster.hasAffix('frost_aura')) {
        for (const p of this.players.values()) {
          if (!p.state.alive) continue;
          const fdx = p.state.position.x - monster.state.position.x;
          const fdy = p.state.position.y - monster.state.position.y;
          if (fdx * fdx + fdy * fdy <= FROST_AURA_RADIUS * FROST_AURA_RADIUS) {
            p.applySlow(FROST_AURA_SLOW_MULT, FROST_AURA_SLOW_TICKS);
          }
        }
      }

      // Bone mage finished its raise cast: a weaker skeleton claws its way up.
      if (monster.shouldSummon && monster.state.type === 'bone_mage') {
        const parentRoom = this.rooms.find((r) => r.id === monster.roomId);
        if (parentRoom) {
          const raised = this.createScaledMonster('skeleton', {
            x: monster.state.position.x + (Math.random() - 0.5) * 2,
            y: monster.state.position.y + (Math.random() - 0.5) * 2,
          }, parentRoom);
          raised.state.maxHp = Math.max(1, Math.floor(raised.state.maxHp * MONSTER_BEHAVIOR.bone_mage.raisedHpMult));
          raised.state.hp = raised.state.maxHp;
          raised.summonerId = monsterId;
          monster.raisedAlive += 1;
        }
      }

      // Side boss stun targets (stone warden petrify, spider queen web)
      for (const stunTarget of monster.stunTargets) {
        const stunPlayer = this.players.get(stunTarget.playerId);
        if (stunPlayer && stunPlayer.state.alive && stunPlayer.canBeCrowdControlled()) {
          stunPlayer.state.stunTicks = Math.max(stunPlayer.state.stunTicks, stunTarget.ticks);
        }
      }

      // Summoner elites call for help too, not just bosses.
      if (monster.hasAffix('summoner') && monster.summonCooldown <= 0) {
        monster.summonCooldown = SUMMONER_COOLDOWN_TICKS;
        const pool = monsterPoolFor(this.themeFloor, this.mode === 'abyss');
        const helper = new Monster(pickWeightedMonster(pool), {
          x: monster.state.position.x + (Math.random() - 0.5) * 2,
          y: monster.state.position.y + (Math.random() - 0.5) * 2,
        }, monster.roomId);
        helper.scaleForFloor(this.monsterHpMult, this.floorAttackMultiplier, this.currentFloor, this.modifierHpMult);
        if (this.isSolo) helper.scaleForSolo();
        helper.scaleForPlayerCount(Math.max(1, Math.min(4, this.playerCount)));
        this.monsters.set(helper.state.id, helper);
        const parentRoom = this.rooms.find((r) => r.id === monster.roomId);
        if (parentRoom) parentRoom.monsterIds.push(helper.state.id);
      }

      // Boss summon minions — one, plus one more for a party of three or four.
      // The type per boss is data (shared/bosses.ts → BOSS_MINION).
      if (monster.shouldSummon && isBossMonster(monster.state.type)) {
        const room = this.rooms.find((r) => r.id === monster.roomId);
        const minionType = BOSS_MINION[monster.state.type] ?? 'skeleton';
        if (room) {
          let aliveAdds = 0;
          for (const id of room.monsterIds) if (this.monsters.get(id)?.state.alive) aliveAdds++;
          const count = 1 + (partyExtra(monster.partySize) > 0 ? 1 : 0);
          // Küçük takımda odada aynı anda daha az gövde (SOLO_BOSS_TUNING.maxAlive / BOSS_ROOM_BODIES_BY_PARTY, boss dahil).
          const cap = monster.soloBoss ? SOLO_BOSS_TUNING.maxAlive : BOSS_ROOM_BODIES_BY_PARTY[monster.partySize] ?? 10;
          for (let i = 0; i < count && aliveAdds < cap; i++, aliveAdds++) {
            const add = this.createScaledMonster(minionType, this.safePoint(room, {
              x: monster.state.position.x + (Math.random() - 0.5) * 3,
              y: monster.state.position.y + (Math.random() - 0.5) * 3,
            }), room);
            if (monster.soloBoss) add.softenAsSoloAdd();
          }
        }
      }

      // Boss phase change detection + dialogue
      if (monster.state.bossPhase > 0) {
        const prevPhase = this.bossPhaseTracker.get(monsterId) ?? 0;
        if (monster.state.bossPhase !== prevPhase) {
          this.bossPhaseTracker.set(monsterId, monster.state.bossPhase);
          this.io.to(this.roomCode).emit('game:boss_phase', {
            monsterId,
            phase: monster.state.bossPhase,
          });

          // Boss dialogue per phase (shared/bosses.ts)
          const dialogue = BOSS_PHASE_LINES[monster.state.type]?.[monster.state.bossPhase];
          if (dialogue) {
            this.io.to(this.roomCode).emit('game:boss_dialogue', {
              monsterId,
              bossType: monster.state.type,
              dialogue,
              phase: monster.state.bossPhase,
            });
          }
        }
      }
    }

    // Ground zones (acid pools, fused brews)
    this.skills.update();
    // Hamleler: perfect dodge / parry / ward burst / mark timers (server/CombatMoves.ts).
    this.combatMoves.update();
    // Monster-side ground dangers: arm, hit, linger.
    this.content.update();
    // Mod kuralları (dalgalar, saat, lanetler) ve sefer olayları.
    this.modes.update();
    if (!isArenaMode(this.mode)) { // [training] [duel] meydanda olay ve kat keşfi yok
      this.events.update();
      this.floors.update(); // Kat keşfi
    }
    if (this.phase !== 'playing' && this.phase !== 'boss') {
      this.flushDamageBatch();
      this.broadcastState();
      return;
    }

    // Update projectiles
    const projectilesToRemove = this._projRemoveBuf;
    projectilesToRemove.length = 0;

    for (const [projId, projectile] of this.projectiles) {
      const alive = projectile.update(this.tiles);
      if (!alive) {
        this.skills.onProjectileExpired(projectile);
        projectilesToRemove.push(projId);
        continue;
      }

      const owner = this.players.get(projectile.state.ownerId);
      const isPlayerProjectile = owner !== undefined;
      if (owner) this.duel.mask(owner.state.id); // [duel] mermi kendi takımının vekilinden geçer

      if (isPlayerProjectile) {
        this.coop.onProjectileTick(projectile, owner); // [coop] dostun alanından geçen mermi
        // Check collision with monsters
        let hitSomething = false;

        // Element ve knockback projectile tipine göre
        const projType = projectile.state.type;
        let dmgType: DamageType = projectile.damageType
          ?? (projType === 'fireball' ? 'fire'
          : projType === 'holy_bolt' ? 'holy'
          : projType === 'flask' ? 'poison'
          : 'physical');
        // Talent-based elemental infusion (warrior/archer attacks can roll fire/ice/poison)
        if (owner && dmgType === 'physical') {
          const infused = owner.rollElementalInfusion();
          if (infused) dmgType = infused;
        }
        const knockbackStrength = projType === 'sword_slash' ? 6
          : projType === 'fireball' ? 4
          : projType === 'arrow' ? 3
          : 2;

        for (const [monsterId, monster] of this.monsters) {
          if (!monster.state.alive) continue;
          if (projectile.piercedIds.includes(monsterId)) continue;

          if (projectile.checkCircleCollision(monster.state.position, monster.getRadius())) {
            // Crit kontrolü (+ combo crit guarantee)
            let projDmg = projectile.state.damage;
            let isCrit = false;
            if (owner) {
              // Haydut — Fırsat Vuruşu (1 for every other class).
              projDmg = Math.floor(projDmg * owner.getOpportunityMult(monster.state.attackPhase, monster.state.staggerTicks));
              // Okçu — Uzak Nişan (1 for every other class).
              const rdx = monster.state.position.x - owner.state.position.x;
              const rdy = monster.state.position.y - owner.state.position.y;
              projDmg = Math.floor(projDmg * owner.getRangeBonusMult(Math.sqrt(rdx * rdx + rdy * rdy)));
              // Weapon — Güneş Topuzu hits a staggered target harder (1 otherwise).
              // + Hamleler: finisher bonus, Ritim tier, Çakılı Hedef, Gölge İşareti (shared/moves.ts).
              projDmg = Math.floor(projDmg * weaponPreHitMult(projectile, monster, owner));
              const comboCrit = owner.registerComboHit(this.tick);
              const crit = owner.rollCrit();
              isCrit = crit.isCrit || comboCrit;
              const mult = isCrit ? Math.max(crit.multiplier, comboCrit ? COMBO_TUNING.critMult : 1) : 1;
              if (isCrit) {
                projDmg = Math.floor(projDmg * mult);
                if (comboCrit) projDmg = Math.floor(projDmg * COMBO_TUNING.critBonus); // Ritim kritiği
              }
            }
            // Mage co-op aura (+15% elemental damage). getElementalDamageMult()
            // existed but had no callers, so the mage's aura was purely cosmetic.
            if (owner && dmgType !== 'physical') {
              projDmg = Math.floor(projDmg * owner.getElementalDamageMult());
            }
            projDmg = Math.floor(projDmg * this.relics.outgoingMult(owner, monster, dmgType));
            const severity: 'normal' | 'crit' | 'heavy' = isCrit ? 'crit' : 'normal';
            const actualDamage = monster.takeDamage(
              Math.floor(projDmg * this.outgoingDamageMult()), severity, dmgType, projectile.state.ownerId,
              owner ? { hitFrom: owner.state.position, comboMult: owner.blessingMods.comboDamageMult } : undefined,
            );
            const hitLabel = this.afterPlayerHit(monster, owner, actualDamage);
            // Threat drives target selection — without this the tank has no way
            // to pull anything off a teammate.
            monster.addThreat(projectile.state.ownerId, actualDamage * (owner?.getThreatMult() ?? 1));
            if (owner) {
              owner.state.totalDamageDealt += actualDamage;
              owner.applyLifesteal(actualDamage);
              // [skill] A landed basic pays back its mana (shared/classes.ts → BASIC_MANA_REFUND).
              if (projectile.manaRefund > 0) {
                owner.state.mana = Math.min(owner.state.maxMana, owner.state.mana + projectile.manaRefund);
                projectile.manaRefund = 0;
              }
              // Şifacı — Şifalı Dokunuş.
              // Follows the healer's basic attack, whatever weapon throws it.
              const healerBasic = projType === 'holy_bolt' || projectile.weapon?.class === 'healer';
              if (healerBasic && actualDamage > 0) this.applyTouchHeal(owner, isBossMonster(monster.state.type));
            }
            // Knockback (direction = projectile velocity normalized)
            const pvx = projectile.state.velocity.x;
            const pvy = projectile.state.velocity.y;
            const pmag = Math.sqrt(pvx * pvx + pvy * pvy);
            const kx = pmag > 0.001 ? pvx / pmag : 0;
            const ky = pmag > 0.001 ? pvy / pmag : 0;
            monster.applyKnockback(kx, ky, knockbackStrength * (isCrit ? 1.4 : 1));

            this.queueDamage(monsterId, actualDamage, projectile.state.ownerId, {
              isCrit,
              damageType: dmgType,
              kx,
              ky,
              shake: isCrit ? 0.6 : 0.3,
              label: hitLabel,
            });

            // Weapon special: slow, chain, stun, bleed, burn, heal on hit.
            applyWeaponOnHit(this.skillHost, projectile, owner, monsterId, monster, actualDamage);
            this.relics.onHit(owner, monsterId, monster, actualDamage, dmgType, isCrit, projectile.weapon !== undefined);
            this.coop.onProjectileHit(owner, monsterId, monster, actualDamage, projectile); // [coop] Çapraz Ateş

            if (!monster.state.alive) {
              this.handleMonsterKilled(monster, projectile.state.ownerId);
            }

            hitSomething = true;

            // AoE: damage nearby monsters too
            if (projectile.getIsAoe()) {
              // [balance] The splash grows with the crowd it catches (shared/weapons.ts → SPLASH_CROWD).
              let caught = 0;
              for (const [otherId, otherMonster] of this.monsters) {
                if (otherMonster.state.alive && otherId !== monsterId
                  && projectile.getAoeTargetsInRange(otherMonster.state.position, otherMonster.getRadius())) caught++;
              }
              const splashDamage = Math.floor(projectile.state.damage * AOE_DAMAGE_MULTIPLIER * splashCrowdMult(caught));
              for (const [otherId, otherMonster] of this.monsters) {
                if (!otherMonster.state.alive || otherId === monsterId) continue;
                if (projectile.getAoeTargetsInRange(otherMonster.state.position, otherMonster.getRadius())) {
                  const aoeDamage = otherMonster.takeDamage(splashDamage, 'normal', dmgType);
                  const aoeLabel = this.afterPlayerHit(otherMonster, owner, aoeDamage);
                  if (owner) owner.state.totalDamageDealt += aoeDamage;
                  const splashBurn = weaponSplashBurnTicks(projectile.weapon);
                  if (splashBurn > 0 && aoeDamage > 0) otherMonster.applyBurn(splashBurn, projectile.state.ownerId);
                  // Light knockback radially from center
                  const adx = otherMonster.state.position.x - projectile.state.position.x;
                  const ady = otherMonster.state.position.y - projectile.state.position.y;
                  otherMonster.applyKnockback(adx, ady, knockbackStrength * 0.6);
                  this.queueDamage(otherId, aoeDamage, projectile.state.ownerId, {
                    damageType: dmgType,
                    kx: adx,
                    ky: ady,
                    shake: 0.2,
                    label: aoeLabel,
                  });
                  if (!otherMonster.state.alive) {
                    this.handleMonsterKilled(otherMonster, projectile.state.ownerId);
                  }
                }
              }
            }

            // Piercing shots continue through the target instead of stopping.
            if (projectile.pierceRemaining > 0) {
              projectile.pierceRemaining -= 1;
              projectile.piercedIds.push(monsterId);
              hitSomething = false;
              continue;
            }

            break;
          }
        }

        if (hitSomething) {
          projectilesToRemove.push(projId);
        }
      } else {
        // Monster projectile: check collision with players
        for (const [, player] of this.players) {
          if (!player.state.alive) continue;

          if (projectile.checkCircleCollision(player.state.position, player.getRadius())) {
            const projResult = player.takeDamage(projectile.state.damage);
            if (!projResult.dodged && projResult.effectiveDamage > 0) {
              // Knockback from projectile direction
              const pvx = projectile.state.velocity.x;
              const pvy = projectile.state.velocity.y;
              const pmag = Math.sqrt(pvx * pvx + pvy * pvy);
              const kx = pmag > 0.001 ? pvx / pmag : 0;
              const ky = pmag > 0.001 ? pvy / pmag : 0;
              player.applyKnockback(kx, ky, 3);
              const boltType = projectile.state.type;
              // Frost bolts chill on hit — the damage is modest, the slow is the threat.
              if (boltType === 'frost_bolt') {
                player.applySlow(MONSTER_BEHAVIOR.frost_spirit.slowMult, MONSTER_BEHAVIOR.frost_spirit.slowTicks);
              }
              this.queueDamage(player.state.id, projResult.effectiveDamage, projectile.state.ownerId, {
                kx, ky, shake: 0.5,
                damageType: boltType === 'frost_bolt' ? 'ice' : boltType === 'ember_bolt' ? 'fire' : undefined,
              });
            }

            if (!player.state.alive) {
              this.handlePlayerDeath(player);
            }

            projectilesToRemove.push(projId);
            break;
          }
        }
      }
    }

    this.duel.unmask(); // [duel]
    for (const projId of projectilesToRemove) {
      this.projectiles.delete(projId);
    }

    // [loot] Oto toplama mıknatısı + silahın kendiliğinden kuşanılması.
    this.lootDir.update();

    // Loot pickup
    const lootToRemove = this._lootRemoveBuf;
    lootToRemove.length = 0;
    for (const [lootId, lootItem] of this.loot) {
      for (const player of this.players.values()) {
        // A bot only takes what it has decided it should (BotController.wantsLoot),
        // so walking over a drop never costs the humans their loot.
        if (player.state.isBot) {
          const bdx = player.state.position.x - lootItem.position.x;
          const bdy = player.state.position.y - lootItem.position.y;
          if (bdx * bdx + bdy * bdy > 1) continue;
          const bot = this.bots.get(player.state.id);
          if (bot && !bot.wantsLoot(lootItem, this.botWorld)) continue;
        }
        const goldBefore = player.state.gold;
        if (player.tryPickupLoot(lootItem)) {
          this.coop.onLootPicked(player, lootItem, goldBefore); // [coop] altın takıma bölünür
          lootToRemove.push(lootId);
          this.io.to(this.roomCode).emit('game:loot_pickup', {
            playerId: player.state.id,
            loot: lootItem,
          });
          break;
        }
      }
    }
    for (const lootId of lootToRemove) {
      this.loot.delete(lootId);
    }

    // Co-op revive — a held channel over the downed player (Interact is not
    // consumed, so the key can be held). Two revivers at once go faster; the
    // rules live in server/CoopDirector.ts → updateRevives. [coop]
    this.coop.updateRevives();

    // [chest-touch] (8 Ara 2026, owner: "chest opening should be consistent… open when you walk up"):
    // a hero who walks up to a chest opens it — no key. R still opens it from 1.5 tiles.
    for (const player of this.players.values()) {
      if (!player.state.alive || player.state.ghost) continue;
      const cx = player.state.position.x + FOOT_DX, cy = player.state.position.y + FOOT_DY;
      const x0 = Math.max(0, Math.floor(cx - CHEST_TOUCH_RADIUS)), x1 = Math.min(this.tiles[0].length - 1, Math.floor(cx + CHEST_TOUCH_RADIUS));
      const y0 = Math.max(0, Math.floor(cy - CHEST_TOUCH_RADIUS)), y1 = Math.min(this.tiles.length - 1, Math.floor(cy + CHEST_TOUCH_RADIUS));
      for (let ty = y0; ty <= y1; ty++) {
        for (let tx = x0; tx <= x1; tx++) {
          if (this.tiles[ty][tx] !== 'chest') continue;
          if (footNearTile(player.state.position, tx, ty, CHEST_TOUCH_RADIUS)) this.openChestAt(tx, ty);
        }
      }
    }

    // Sandık ve merdiven etkileşimi (R tuşu ile, 1.5 tile yarıçapında)
    for (const [socketId, player] of this.players) {
      if (!player.state.alive) continue;
      const input = this.playerInputs.get(socketId);
      if (!input?.interact) continue;
      input.interact = false; // Consume the interact input

      // Puzzle pieces (start stone, braziers, mirrors, lever) take the press next.
      if (this.puzzles.interact(player)) continue;
      // [coop] Eş Kollar'ın kolları.
      if (this.coop.interact(player)) continue;
      // Tüccar, lanetli sandık, sınav taşı, totem.
      if (this.events.tryInteract(player)) continue;
      // Çatlak duvar, lahit, kristal, kor bacası (FloorDirector).
      if (this.floors.tryInteract(player)) continue;

      const px = player.state.position.x;
      const py = player.state.position.y;
      const startX = Math.max(0, Math.floor(px + FOOT_DX - TILE_INTERACT_RADIUS));
      const endX = Math.min(this.tiles[0].length - 1, Math.floor(px + FOOT_DX + TILE_INTERACT_RADIUS));
      const startY = Math.max(0, Math.floor(py + FOOT_DY - TILE_INTERACT_RADIUS));
      const endY = Math.min(this.tiles.length - 1, Math.floor(py + FOOT_DY + TILE_INTERACT_RADIUS));

      // Shrine altar / arena brazier: a room feature standing on the centre tile.
      const propRoomId = this.getRoomAtPosition(player.state.position);
      const propRoom = propRoomId === null ? undefined : this.rooms.find((r) => r.id === propRoomId);
      if (propRoom && roomHasCenterProp(propRoom.category) && !propRoom.featureUsed) {
        const pdx = px - (propRoom.centerX + 0.5);
        const pdy = py - (propRoom.centerY + 0.5);
        if (pdx * pdx + pdy * pdy <= ROOM_PROP_INTERACT_RADIUS * ROOM_PROP_INTERACT_RADIUS) {
          if (propRoom.category === 'shrine') {
            this.awakenShrine(propRoom, player);
          } else if (propRoom.category === 'well') {
            this.wells.wish(propRoom, player); // [well]
          } else if (propRoom.cleared && !(propRoom.arenaWave && propRoom.arenaWave > 0)) {
            this.startArena(propRoom, player);
          }
        }
      }

      for (let ty = startY; ty <= endY; ty++) {
        for (let tx = startX; tx <= endX; tx++) {
          if (!footNearTile(player.state.position, tx, ty, TILE_INTERACT_RADIUS)) continue; // [foot-reach]

          // Sandık etkileşimi
          if (this.openChestAt(tx, ty)) continue;

          // Merdiven etkileşimi
          if (this.tiles[ty][tx] === 'stairs') {
            const allRoomsCleared = this.rooms.every(r => r.cleared || r.isStartRoom);
            if (allRoomsCleared && nextFloor(this.mode, this.currentFloor) !== null) {
              // [stairs-gather] Takımda dağınıkken basan herkesi sürüklemez: geri sayım.
              if (!player.state.isBot && !this.coop.requestDescend(player.state.id, player.state.name, tx + 0.5, ty + 0.5)) continue;
              this.io.to(this.roomCode).emit('game:stairs_used');
              this.advanceToNextFloor();
              break;
            }
          }
        }
      }
    }

    // Check room clearing
    this.checkRoomClearing();

    // Check victory/defeat
    this.checkGameEnd();

    // Flush batched damage events before state broadcast
    this.flushDamageBatch();

    // Broadcast state
    this.broadcastState();
  }

  private handlePlayerDeath(player: Player): void {
    // Anka Közü: the blessing spends itself to stand the player straight back up.
    // The death is undone entirely — no life lost, no gold dropped.
    if (player.blessingMods.phoenixCharges > 0 && !player.state.alive) {
      player.blessingMods.phoenixCharges -= 1;
      player.totalDeaths = Math.max(0, player.totalDeaths - 1);
      player.revive();
      this.queueDamage(player.state.id, player.state.hp, player.state.id, { isHeal: true });
      this.io.to(this.roomCode).emit('chat:message', {
        playerId: player.state.id,
        name: 'Sistem',
        text: `${player.state.name} Anka Közü ile küllerinden doğdu!`,
      });
      return;
    }
    this.io.to(this.roomCode).emit('game:player_died', {
      playerId: player.state.id,
    });
    // [training] yerinde tam canla kalkar · [duel] raunt sonuna dek ruh; ceza, altın kaybı, takım sayacı yok.
    if (this.training.onPlayerDeath(player) || this.duel.onPlayerDeath(player)) return;
    this.partyFacts.downs += 1;
    this.floorDowns += 1;
    this.coop.onPlayerDown(); // [coop] "Kimse Düşmesin" bozulur
    // Co-op ölüm cezası: %20 altın kaybı
    if (!this.isSolo && player.state.gold > 0) {
      // Never more than the purse holds: a 1-4 gold death used to go negative and mint coins on the floor.
      const goldLoss = Math.min(player.state.gold, Math.max(5, Math.floor(player.state.gold * 0.2)));
      player.state.gold -= goldLoss;
      // Kaybedilen altını yere düşür
      const lootItem: LootState = {
        id: generateLootId(),
        type: 'gold',
        position: {
          x: player.state.position.x + (Math.random() - 0.5),
          y: player.state.position.y + (Math.random() - 0.5),
        },
        value: goldLoss,
      };
      this.loot.set(lootItem.id, lootItem);
    }
  }

  private handleMonsterKilled(monster: Monster, killerId: string): void {
    // Idempotent: a chained Patlama can kill a monster that an outer hit is
    // still in the middle of resolving, and both would otherwise pay out.
    if (monster.killProcessed) return;
    monster.killProcessed = true;
    // Simyacı — Damıtma Artığı.
    this.skills.onMonsterKilled(monster);
    // Plague cloud, chaos split, mimic hoard.
    this.content.onMonsterKilled(monster);
    this.coop.onMonsterKilled(monster); // [coop] Elit Avı
    // Relics: kill explosions, poison spread, temporary wisps, ally heals.
    this.relics.onKill(monster, killerId);
    // Bosses and Bekçiler pay out a relic pick for everyone; a boss also a reroll.
    if (isBossMonster(monster.state.type) || isMiniBoss(monster.state.type)) {
      const miniBoss = isMiniBoss(monster.state.type);
      this.relics.offerRelicsToAll(miniBoss ? 'champion' : 'boss');
      if (!miniBoss) for (const p of this.players.values()) this.relics.addRerolls(p, BUILD_TUNING.rerollsPerBoss);
    }
    // Kuşatma XP taşı, Hazine Cücesi'nin hazinesi.
    this.modes.onMonsterKilled(monster);
    this.events.onMonsterKilled(monster);
    this.floors.onMonsterKilled(monster); // Kodeks sayacı
    if (isMiniBoss(monster.state.type) && !this.rooms.find((r) => r.id === monster.roomId)?.isBossRoom) {
      const lore = bossLore(monster.state.type);
      this.io.to(this.roomCode).emit('chat:message', {
        playerId: killerId, name: 'Sistem', text: `Bekçi ${lore?.name ?? ''} yenildi!`,
      });
      if (lore) {
        this.io.to(this.roomCode).emit('game:boss_dialogue', {
          monsterId: monster.state.id, bossType: monster.state.type, dialogue: lore.fall, phase: 99,
        });
      }
      // A Bekçi pays out like the mini-boss it is.
      this.dropTreasure(monster.state.position, 4, true);
      for (let i = 0; i < 2; i++) this.dropLoot(monster.state.position);
    } else if (isBossMonster(monster.state.type)) {
      // A floor boss falls: its last words (phase 99), the client's "düştü" beat.
      const lore = bossLore(monster.state.type);
      if (lore) {
        this.io.to(this.roomCode).emit('game:boss_dialogue', {
          monsterId: monster.state.id, bossType: monster.state.type, dialogue: lore.fall, phase: 99,
        });
      }
    }

    // Volatile elites detonate on death — the corpse is still a threat, so the
    // kill is not automatically the end of the exchange.
    // Kısa Fitil (Haftalık Sefer) lights that fuse on every elite.
    if (monster.hasAffix('volatile') || (monster.state.isElite && this.hasModifier('short_fuse'))) {
      const blastDamage = Math.floor(monster.scaledAttack * VOLATILE_DEATH_DAMAGE_MULT * this.diff.monsterDamage);
      for (const player of this.players.values()) {
        if (!player.state.alive) continue;
        const dx = player.state.position.x - monster.state.position.x;
        const dy = player.state.position.y - monster.state.position.y;
        if (Math.sqrt(dx * dx + dy * dy) > VOLATILE_DEATH_RADIUS) continue;
        const res = player.takeDamage(blastDamage, 'boss');
        if (!res.dodged && res.effectiveDamage > 0) {
          player.applyKnockback(dx, dy, 7);
          this.queueDamage(player.state.id, res.effectiveDamage, monster.state.id, {
            kx: dx, ky: dy, shake: 0.8, damageType: 'fire',
          });
        }
        if (!player.state.alive) this.handlePlayerDeath(player);
      }
      this.io.to(this.roomCode).emit('game:elite_explosion', {
        x: monster.state.position.x,
        y: monster.state.position.y,
        radius: VOLATILE_DEATH_RADIUS,
      });
    }

    // Bölünen elites come apart into smaller, plain copies. They join the room's
    // roster, so the room is not cleared until the pieces are dealt with too.
    if (monster.hasAffix('splitting')) {
      const room = this.rooms.find((r) => r.id === monster.roomId);
      if (room) {
        for (let i = 0; i < SPLIT_COUNT; i++) {
          const angle = Math.random() * Math.PI * 2;
          const piece = this.createScaledMonster(monster.state.type, {
            x: monster.state.position.x + Math.cos(angle) * 0.6,
            y: monster.state.position.y + Math.sin(angle) * 0.6,
          }, room);
          piece.state.maxHp = Math.max(1, Math.floor(monster.state.maxHp * SPLIT_HP_FRACTION));
          piece.state.hp = piece.state.maxHp;
          piece.applyKnockback(Math.cos(angle), Math.sin(angle), 5, 4);
        }
      }
    }

    // A raised skeleton frees a slot on the bone mage that raised it.
    if (monster.summonerId) {
      const summoner = this.monsters.get(monster.summonerId);
      if (summoner) summoner.raisedAlive = Math.max(0, summoner.raisedAlive - 1);
    }

    const stats = MONSTER_STATS[monster.state.type];

    // Party-wide challenge counters: whoever landed the hit, everyone gets credit.
    const family = familyOf(monster.state.type);
    if (family) this.partyFacts.killsByFamily[family] += 1;
    if (monster.isChampion()) this.partyFacts.championKills += 1;
    if (isBossMonster(monster.state.type)) {
      this.partyFacts.bossKills.push({
        type: monster.state.type,
        seconds: Math.max(1, Math.round((this.tick - this.bossFightStartTick) / TICK_RATE)),
      });
    }

    this.io.to(this.roomCode).emit('game:monster_killed', {
      monsterId: monster.state.id,
      killerId,
      xp: stats.xp,
      monsterType: monster.state.type,
    });

    // XP is shared with everyone nearby, not just whoever landed the last hit.
    // Killer-only XP plus a party-size penalty meant the top damage dealer took
    // most kills AND everyone's share was halved, so levels diverged over a run
    // and the trailing player fell permanently behind.
    const killer = this.players.get(killerId);
    if (killer) {
      killer.applyKillRefund();
      const data = this.getRunData(killer);
      data.kills += 1;
      if (monster.state.isElite) data.eliteKills += 1;
      // Hasat blessing: every kill gives a little back.
      if (killer.blessingMods.killHealPct > 0 && killer.state.alive) {
        const before = killer.state.hp;
        killer.state.hp = Math.min(killer.state.maxHp, before + Math.ceil(killer.state.maxHp * killer.blessingMods.killHealPct));
        if (killer.state.hp > before) this.queueDamage(killerId, killer.state.hp - before, killerId, { isHeal: true });
      }
    }
    if (monster.isChampion()) {
      this.io.to(this.roomCode).emit('chat:message', {
        playerId: killerId,
        name: 'Sistem',
        text: `Şampiyon ${monster.state.championName} yenildi!`,
      });
    }

    const clampedPlayers = Math.max(1, Math.min(4, this.playerCount));
    // [crowd] shared/constants.ts: fewer, sturdier bodies pay more XP each.
    const xpScale = (XP_SHARE_BY_PLAYERS[clampedPlayers] ?? 1.0) * (isBossMonster(monster.state.type) ? 1 : MONSTER_XP_MULT);
    const eliteXpMult = monster.isChampion() ? CHAMPION_XP_MULT : monster.state.isElite ? 3 : 1;

    // Anyone alive and within range of the kill shares it; the killer always does.
    const recipients: Player[] = [];
    for (const p of this.players.values()) {
      if (!p.state.alive) continue;
      if (p === killer) { recipients.push(p); continue; }
      const dx = p.state.position.x - monster.state.position.x;
      const dy = p.state.position.y - monster.state.position.y;
      if (dx * dx + dy * dy <= XP_SHARE_RADIUS_SQ) recipients.push(p);
    }
    if (recipients.length === 0 && killer) recipients.push(killer);

    for (const p of recipients) {
      const scaledXp = Math.max(1, Math.floor(
        stats.xp * xpScale * eliteXpMult * p.getXpMultiplier() * this.diff.xp * p.blessingMods.xpMult * this.runMult('xp'),
      ));
      const leveled = p.addXp(scaledXp);
      // Score still tracks the killer, so the run summary's MVP stays meaningful.
      if (p === killer) p.state.score += scaledXp;

      if (leveled) {
        this.io.to(this.roomCode).emit('game:level_up', {
          playerId: p.state.id,
          level: p.state.level,
        });
        // The lowest unpicked tier, not just this level's — two levels from one
        // kill used to skip a talent for good.
        this.offerPendingTalent(p);
      }
    }

    // Drop loot — elite'ler 1-2 loot droplar, normal canavarlar 1
    const dropCount = monster.state.isElite ? 1 + Math.floor(Math.random() * 2) : 1;
    for (let i = 0; i < dropCount; i++) {
      this.dropLoot(monster.state.position);
    }
    // Weapons: bosses always, elites sometimes. A champion pays out with its room.
    if (monster.state.type.startsWith('boss_')) {
      this.rollWeaponLoot('boss', monster.state.position);
    } else if (monster.state.isElite && !monster.isChampion()) {
      this.rollWeaponLoot('elite', monster.state.position);
    }
  }

  /** A guaranteed payout: a fat gold pile, a potion and (optionally) a damage boost. */
  private dropTreasure(position: Vec2, goldMult: number, withBoost: boolean): void {
    const gold = Math.max(1, Math.round(goldValueForFloor(this.currentFloor) * this.diff.gold * goldMult * this.runMult('gold')));
    this.spawnLoot('gold', { x: position.x - 0.5, y: position.y + 0.3 }, gold);
    this.spawnLoot('health_potion', { x: position.x + 0.5, y: position.y + 0.3 }, Math.max(1, Math.floor(
      (this.hasModifier('reduced_healing') ? Math.floor(LOOT_TABLE.health_potion.value * 0.5) : LOOT_TABLE.health_potion.value)
      * this.runMult('potion'))));
    if (withBoost) this.spawnLoot('damage_boost', { x: position.x, y: position.y - 0.5 }, LOOT_TABLE.damage_boost.value);
  }

  /**
   * [loot-reach] (9 Ara 2026, sahibi: "yerde toplanamayan altınlar varmış gibi duruyor"): düşen eşya
   * ±0,75 karo saçılır ama yalnız açık zemine (zemin, kapı) oturur — duvar dibinde ölen canavarın
   * altını duvarın, lavın ya da suyun içine düşüp yerde toplanamaz görünüyordu.
   */
  private lootSpot(base: Vec2): Vec2 {
    for (let attempt = 0; attempt < 4; attempt++) {
      const x = base.x + (Math.random() - 0.5) * 1.5;
      const y = base.y + (Math.random() - 0.5) * 1.5;
      if (this.lootOpen(x, y)) return { x, y };
    }
    if (this.lootOpen(base.x, base.y)) return { x: base.x, y: base.y };
    const bx = Math.floor(base.x), by = Math.floor(base.y);
    let best: Vec2 | null = null;
    let bestD = Infinity;
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const cx = bx + dx + 0.5, cy = by + dy + 0.5;
        if (!this.lootOpen(cx, cy)) continue;
        const d = (cx - base.x) ** 2 + (cy - base.y) ** 2;
        if (d < bestD) { bestD = d; best = { x: cx, y: cy }; }
      }
    }
    return best ?? { x: base.x, y: base.y };
  }

  private lootOpen(x: number, y: number): boolean {
    const t = this.tiles[Math.floor(y)]?.[Math.floor(x)];
    return t === 'floor' || t === 'door';
  }

  private dropLoot(position: Vec2): void {
    const lootTypes: LootType[] = ['health_potion', 'mana_potion', 'damage_boost', 'speed_boost', 'gold'];
    // Solo mode: slight boost; multiplayer: small scale up to compensate split
    const dropMultiplier = this.isSolo
      ? 1.15
      : 1 + (this.playerCount - 1) * 0.15; // 2p=1.15, 3p=1.3, 4p=1.45

    const roomId = this.getRoomAtPosition(position);
    const inBossRoom = roomId !== null && this.rooms.some((r) => r.id === roomId && r.isBossRoom);
    const potionRoomMult = inBossRoom ? BOSS_ROOM_POTION_MULT : 1; // [harder]
    for (const lootType of lootTypes) {
      const lootInfo = LOOT_TABLE[lootType];
      const isPotion = lootType === 'health_potion' || lootType === 'mana_potion';
      if (Math.random() < lootInfo.chance * dropMultiplier * (isPotion ? this.diff.potionDrop * this.runMult('potionDrop') * potionRoomMult : 1)) {
        const lootItem: LootState = {
          id: generateLootId(),
          type: lootType,
          position: this.lootSpot(position),
          value: lootType === 'gold'
            ? Math.max(1, Math.round(goldValueForFloor(this.currentFloor) * this.diff.gold
              * (this.hasModifier('bounty') ? MODIFIER_EFFECTS.bountyGoldMult : 1) * this.runMult('gold')))
            : isPotion
              ? Math.max(1, Math.floor((this.hasModifier('reduced_healing') ? Math.floor(lootInfo.value * 0.5) : lootInfo.value)
                * this.runMult('potion')))
              : lootInfo.value,
        };
        this.loot.set(lootItem.id, lootItem);
      }
    }
  }

  private checkRoomClearing(): void {
    for (const room of this.rooms) {
      if (room.cleared) continue;

      const allDead = room.monsterIds.every((mId) => {
        const m = this.monsters.get(mId);
        return !m || !m.state.alive;
      });

      if (allDead && room.monsterIds.length > 0) {
        // Reinforcement wave — the encounter is not over until every wave is spent.
        // Previously every monster on the floor existed from generation and simply
        // stood still, so a room was one flat blob with no pacing.
        if (room.wavesRemaining > 0 && !room.isBossRoom) {
          room.wavesRemaining -= 1;
          this.spawnWave(room);
          continue;
        }

        room.cleared = true;
        this.unlockRoom(room);
        this.grantRoomClearReward(room);
        this.coop.onRoomCleared(room); // [coop] Omuz Omuza, takım odası uyanır
        this.modes.onRoomCleared(room);
        this.io.to(this.roomCode).emit('game:room_cleared', { roomId: room.id });

        // Check if boss room cleared
        if (room.isBossRoom) {
          if (isFinalFloor(this.mode, this.currentFloor)) {
            // Final floor boss defeated — victory!
            this.countFloorCleared();
            this.emitRunSummary('victory');
            this.setPhase('victory');
            this.io.to(this.roomCode).emit('game:victory');
            this.stopGameLoop();
            return;
          } else {
            // Mid-boss defeated — auto-advance to next floor
            this.io.to(this.roomCode).emit('game:stairs_used');
            this.advanceToNextFloor();
            return;
          }
        }
      }
    }

    // Kat ilerlemesi artık merdiven etkileşimiyle tetikleniyor (gameTick içinde)
  }

  private advanceToNextFloor(): void {
    if (this.floorAdvancedThisTick) return;
    this.floorAdvancedThisTick = true;

    const completed = this.currentFloor;
    const next = nextFloor(this.mode, completed);
    if (next === null) return;
    this.currentFloor = next;
    this.countFloorCleared(completed);

    // Notify clients about floor completion
    this.io.to(this.roomCode).emit('game:floor_complete', { floor: completed });

    // Heal players between floors — recovery scales with difficulty (fewer players = more recovery)
    const recoveryByPlayers: Record<number, number> = { 1: 0.25, 2: 0.2, 3: 0.15, 4: 0.1 };
    const clampedPlayers = Math.max(1, Math.min(4, this.playerCount));
    // Uykusuz (Lanetli Sefer): kat arası yenilenme yok.
    const recoveryRate = (recoveryByPlayers[clampedPlayers] ?? 0.2) * this.runMult('floorHeal');
    for (const player of this.players.values()) {
      if (player.state.alive) {
        player.state.hp = Math.min(player.state.maxHp, player.state.hp + Math.floor(player.state.maxHp * recoveryRate));
        player.state.mana = Math.min(player.state.maxMana, player.state.mana + Math.floor(player.state.maxMana * recoveryRate));
      }
    }

    // Roll the next floor's modifiers BEFORE opening the shop. They used to be
    // rolled after it closed, so players were shopping blind against a curse they
    // could not yet see.
    this.rollFloorModifiers();
    this.prepareBossRushStage(false);

    // Dükkân her kat arasında açılır (son kat zaferle biter, buraya gelmez).
    this.startShoppingPhase();
  }

  /** A floor is behind the party: count it, and count it flawless if nobody went down. */
  private countFloorCleared(floor: number = this.currentFloor): void {
    this.modes.onFloorComplete(floor);
    this.coop.onFloorComplete(); // [coop] Takım Hedefi sonuçlanır
    this.floors.onFloorComplete(); // Kat hedefi, Kanlı Geçit ödülü
    this.partyFacts.floorsCleared += 1;
    if (this.floorDowns === 0) this.partyFacts.flawlessFloors += 1;
    this.floorDowns = 0;
  }

  /** Pick the curses for the current floor and announce them. */
  private rollFloorModifiers(): void {
    this.currentFloorModifiers = [];
    // Haftalık Sefer: no per-floor roll, the week's three mutators hold all run.
    if (this.mode === 'weekly' && this.weeklyKey) {
      for (const id of weeklyMutators(this.weeklyKey)) this.currentFloorModifiers.push(FLOOR_MODIFIERS[id]);
      this.io.to(this.roomCode).emit('game:floor_modifier', { modifiers: this.currentFloorModifiers });
      return;
    }
    // How many: shared/modes.ts → modifierCount (1 from floor 4, 2 from floor 7,
    // stacking further in Sonsuz Derinlik, none in Boss Koşusu).
    const count = modifierCount(this.mode, this.currentFloor);
    if (count > 0) {
      // Mutators are not in this pool (shared/floor-modifiers.ts).
      const allModIds = ROLLABLE_MODIFIER_IDS.slice();
      // Fisher-Yates shuffle (seeded in Günlük Sefer)
      for (let i = allModIds.length - 1; i > 0; i--) {
        const j = Math.floor(this.mapRng() * (i + 1));
        const tmp = allModIds[i]; allModIds[i] = allModIds[j]; allModIds[j] = tmp;
      }
      for (let i = 0; i < count && i < allModIds.length; i++) {
        this.currentFloorModifiers.push(FLOOR_MODIFIERS[allModIds[i]]);
      }
      this.io.to(this.roomCode).emit('game:floor_modifier', { modifiers: this.currentFloorModifiers });
    }
  }

  private generateNextFloor(): void {
    this.emitCheckpoint(); // [resume]
    // Generate new floor
    this.generateFloor(this.currentFloor);
    this.setPhase('playing');

    // Broadcast updated state
    this.broadcastState();
  }

  private checkGameEnd(): void {
    if (isArenaMode(this.mode)) return; // [training] [duel] antrenman bitmez, düelloyu DuelDirector bitirir
    if (this.isSolo) {
      // Solo defeat: player has died 3 times total
      const soloPlayer = this.players.values().next().value ?? null;
      if (soloPlayer && soloPlayer.getSoloDeathsRemaining() <= 0 && !soloPlayer.state.alive) {
        this.emitRunSummary('defeat');
        this.setPhase('defeat');
        this.io.to(this.roomCode).emit('game:defeat');
        this.stopGameLoop();
        return;
      }
    } else {
      // [coop] Yenilgi: bütün insanlar ruh ya da yerde, ve ayakta kimse (bot dahil)
      // yok ya da hepsi ruh ve katın dönüş hakkı bitti. Yalnız botlu odada (denetim) botlar insan sayılır.
      let humans = 0;
      let humanUp = false;
      let humanBleeding = false;
      let anyAlive = false;
      for (const p of this.players.values()) {
        if (p.state.alive && !p.away) anyAlive = true; // kopmuş kahraman kimseyi taşımaz
        if (p.state.isBot || p.away) continue;
        humans++;
        if (p.state.alive) humanUp = true;
        else if (p.canBeRevived()) humanBleeding = true;
      }
      if (humans === 0) {
        for (const p of this.players.values()) {
          if (p.state.alive) humanUp = true;
          else if (p.canBeRevived()) humanBleeding = true;
        }
      }
      // Bots carry a fallen human only while a way back exists: a bleeding human
      // (they revive) or a ghost with a room-clear return left this floor.
      const lost = !humanUp && !(anyAlive && (humanBleeding || this.coop.getGhostReturnsLeft() > 0));
      // Diriliş Totemi: takım tümden düşerse bir kez herkesi kaldırır. [coop] Yoksa
      // Son Direniş penceresi: kanayan insan varken yenilgi birkaç saniye bekler.
      if (!lost) this.coop.clearLastStand();
      if (lost && this.players.size > 0 && !this.events.rescueWipe() && !this.coop.holdLastStand(humanBleeding)) {
        this.emitRunSummary('defeat');
        this.setPhase('defeat');
        this.io.to(this.roomCode).emit('game:defeat');
        this.stopGameLoop();
        return;
      }
    }

    // Check if players entered boss room — [boss-wake] set by the room activation
    // pass only when a human is past the wall row (the doorway does not count).
    if (this.phase === 'playing') {
      if (this.bossEngaged && this.bossRoomOpened) this.startBossFight();
    }
  }

  /** Build spatial lookup grid — called once per floor generation */
  private buildTileRoomGrid(width: number, height: number): void {
    this.tileRoomGrid = new Array(height);
    for (let y = 0; y < height; y++) {
      this.tileRoomGrid[y] = new Int16Array(width).fill(-1);
    }
    for (const room of this.rooms) {
      for (let ry = room.y; ry < room.y + room.height && ry < height; ry++) {
        for (let rx = room.x; rx < room.x + room.width && rx < width; rx++) {
          this.tileRoomGrid[ry][rx] = room.id;
        }
      }
    }
  }

  /** O(1) room lookup via pre-built grid */
  /**
   * Lava burns, water slows.
   *
   * Damage is applied on an interval rather than every tick so a pool is a cost
   * you can choose to pay — crossing two tiles of lava should hurt, not kill.
   * It routes through takeDamage so dodge i-frames and the healer's ultimate
   * immunity are respected, exactly like any other damage source.
   */
  private applyHazardTile(player: Player): void {
    const tx = Math.floor(player.state.position.x);
    const ty = Math.floor(player.state.position.y);
    const tile = this.tiles[ty]?.[tx];
    if (tile === 'water') {
      // Refreshed every tick while standing in it; expires shortly after leaving.
      player.applySlow(WATER_SLOW_MULT, WATER_SLOW_TICKS);
      return;
    }
    if (tile !== 'lava') return;

    const id = player.state.id;
    const next = this.lavaTickAt.get(id) ?? 0;
    if (this.tick < next) return;
    this.lavaTickAt.set(id, this.tick + LAVA_DAMAGE_INTERVAL);

    const result = player.takeDamage(LAVA_DAMAGE + Math.floor(this.currentFloor * 0.6), 'normal', 'dot');
    if (!result.dodged && result.effectiveDamage > 0) {
      this.queueDamage(id, result.effectiveDamage, 'lava', { shake: 0.3, damageType: 'fire' });
    }
    if (!player.state.alive) this.handlePlayerDeath(player);
  }

  /** Closest living player within `radius` tiles, or null. */
  private nearestPlayerId(pos: Vec2, radius: number): string | null {
    let best: string | null = null;
    let bestDist = radius * radius;
    for (const p of this.players.values()) {
      if (!p.state.alive) continue;
      const dx = p.state.position.x - pos.x;
      const dy = p.state.position.y - pos.y;
      const d = dx * dx + dy * dy;
      if (d <= bestDist) { bestDist = d; best = p.state.id; }
    }
    return best;
  }

  private getRoomAtPosition(pos: Vec2): number | null {
    const tx = Math.floor(pos.x);
    const ty = Math.floor(pos.y);
    if (ty < 0 || ty >= this.tileRoomGrid.length) return null;
    const row = this.tileRoomGrid[ty];
    if (!row || tx < 0 || tx >= row.length) return null;
    const rid = row[tx];
    return rid === -1 ? null : rid;
  }

  /**
   * Şifacı pasifi — a landed holy bolt mends whoever nearby is hurting most
   * (the healer counts). Nothing happens when everyone is full.
   */
  private applyTouchHeal(healer: Player, onBoss = false): void {
    let amount = healer.getTouchHeal();
    if (amount <= 0) return;
    const radiusSq = PASSIVE_TUNING.healer.radius * PASSIVE_TUNING.healer.radius;
    let target: Player | null = null;
    let lowest = 1;
    for (const ally of this.players.values()) {
      if (!ally.state.alive) continue;
      const dx = ally.state.position.x - healer.state.position.x;
      const dy = ally.state.position.y - healer.state.position.y;
      if (dx * dx + dy * dy > radiusSq) continue;
      const ratio = ally.state.hp / Math.max(1, ally.state.maxHp);
      if (ratio < lowest) {
        lowest = ratio;
        target = ally;
      }
    }
    if (!target) return;
    // A boss struck from where she stands mends the healer herself only a little
    // (PASSIVE_TUNING.healer.bossSelfMult): it used to outheal standing in every circle.
    if (onBoss && target === healer) amount = Math.floor(amount * PASSIVE_TUNING.healer.bossSelfMult);
    const before = target.state.hp;
    target.state.hp = Math.min(target.state.maxHp, target.state.hp + amount);
    const healed = Math.floor(target.state.hp - before);
    if (healed > 0) this.queueDamage(target.state.id, healed, healer.state.id, { isHeal: true, damageType: 'holy' });
  }

  /** Queue damage event for batch emit at end of tick */
  private queueDamage(
    targetId: string,
    damage: number,
    sourceId: string,
    meta?: { isCrit?: boolean; isHeal?: boolean; damageType?: DamageType; kx?: number; ky?: number; shake?: number; label?: CombatLabel },
  ): void {
    if (this.duel.redirect(targetId, damage, sourceId, meta)) return; // [duel] vekile düşen vuruş kahramana (PvP çarpanıyla) geçer
    this.training.onDamage(targetId, damage, sourceId, !!meta?.isHeal); // [training] kukla sayaçları
    // Healing someone else, or healing through an ability (typed holy), counts
    // toward the healer's run statistics. Passive regen and pickups do not.
    if (meta?.isHeal && (sourceId !== targetId || meta.damageType === 'holy')) {
      const healer = this.players.get(sourceId);
      if (healer) this.getRunData(healer).healingDone += damage;
    }
    this._damageBatch.push({
      targetId,
      damage,
      sourceId,
      ...(meta ?? {}),
    });
  }

  /**
   * Bookkeeping for a player-sourced hit on a monster. Call it right after
   * `monster.takeDamage`, before anything else touches the monster: it reads the
   * per-hit flags takeDamage just set, resolves a Patlama blast, and returns the
   * label to attach to the damage event ("Kırılma!", "Blok" …).
   */
  private afterPlayerHit(monster: Monster, attacker: Player | undefined, dealt: number): CombatLabel | undefined {
    const combo: StatusCombo | null = monster.lastCombo;
    const blocked = monster.lastBlocked;
    const absorbed = monster.lastAbsorbed;
    monster.lastCombo = null;

    if (combo) {
      if (attacker) this.getRunData(attacker).combos += 1;
      if (combo === 'detonate') this.detonate(monster, attacker, dealt);
      return combo;
    }
    if (blocked) return 'block';
    if (absorbed) return 'barrier';
    return undefined;
  }

  /**
   * Patlama: the poison on `center` goes up. Everything within DETONATE_RADIUS —
   * the target included — takes fire damage, and a poisoned neighbour caught in
   * it detonates in turn, up to DETONATE_CHAIN_LIMIT deep.
   */
  private detonate(center: Monster, attacker: Player | undefined, triggerDamage: number): void {
    if (this.detonateDepth >= DETONATE_CHAIN_LIMIT) return;
    this.detonateDepth += 1;
    const comboMult = attacker?.blessingMods.comboDamageMult ?? 1;
    const base = (triggerDamage * DETONATE_DAMAGE_MULT + this.currentFloor * DETONATE_FLOOR_BONUS) * comboMult;
    const cx = center.state.position.x;
    const cy = center.state.position.y;
    const attackerId = attacker?.state.id ?? 'detonate';

    for (const [otherId, other] of this.monsters) {
      if (!other.state.alive) continue;
      const dx = other.state.position.x - cx;
      const dy = other.state.position.y - cy;
      if (dx * dx + dy * dy > DETONATE_RADIUS * DETONATE_RADIUS) continue;
      const isBoss = other.state.type.startsWith('boss_');
      const dealt = other.takeDamage(Math.floor(base * (isBoss ? COMBO_BOSS_FACTOR : 1)), 'heavy', 'fire');
      // A poisoned neighbour chains; the label goes on whichever blast this is.
      const chained = other !== center ? this.afterPlayerHit(other, attacker, dealt) : undefined;
      other.lastCombo = null;
      if (attacker) {
        attacker.state.totalDamageDealt += dealt;
        other.addThreat(attackerId, dealt);
      }
      if (other !== center) other.applyKnockback(dx, dy, 4);
      this.queueDamage(otherId, dealt, attackerId, { damageType: 'fire', shake: 0.45, label: chained });
      // The centre's own death is handled by the caller, which is mid-hit on it.
      if (other !== center && !other.state.alive) this.handleMonsterKilled(other, attackerId);
    }

    this.io.to(this.roomCode).emit('game:elite_explosion', { x: cx, y: cy, radius: DETONATE_RADIUS });
    this.detonateDepth -= 1;
  }

  /** Per-player statistics for the end-of-run table. */
  private buildRunStats(): PlayerRunStats[] {
    const out: PlayerRunStats[] = [];
    for (const [id, player] of this.players) {
      const data = this.getRunData(player);
      out.push({
        playerId: id,
        name: player.state.name,
        playerClass: player.state.class,
        level: player.state.level,
        damageDealt: Math.round(player.state.totalDamageDealt),
        damageTaken: Math.round(player.damageTakenTotal),
        kills: data.kills,
        eliteKills: data.eliteKills,
        healingDone: Math.round(data.healingDone),
        revives: data.revives,
        goldCollected: player.state.goldCollected,
        combosTriggered: data.combos,
        deaths: player.totalDeaths,
        blessings: data.blessings.slice(),
        secondaryUses: data.secondaryUses,
        profileId: this.profileIds.get(player), // [leaderboard]
        isBot: player.state.isBot || undefined, // [leaderboard]
      });
    }
    return out;
  }

  /** Send the run's statistics and awards once, just before the end phase. */
  private emitRunSummary(outcome: 'victory' | 'defeat'): void {
    if (this.runSummarySent) return;
    this.runSummarySent = true;
    const players = this.buildRunStats();
    const summary: RunSummary = {
      ...this.buildRunProgress(players),
      outcome,
      awards: computeRunAwards(players),
      coop: this.coop.summary(players), // [coop] takım ödülleri
      ranked: runsAreRanked() && !this.resumedUnsigned && !isArenaMode(this.mode), // [leaderboard] [resume] [training] [duel]
    };
    if (!isArenaMode(this.mode)) archiveRun(summary); // [leaderboard] GET /runs/:runId
    this.io.to(this.roomCode).emit('game:run_summary', summary);
  }

  private buildRunProgress(players: PlayerRunStats[]): RunProgress {
    this.partyFacts.durationSec = Math.round((this.tick - this.runStartTick) / TICK_RATE);
    return {
      runId: this.runId,
      difficulty: this.difficulty,
      mode: this.mode,
      dailySeed: this.dailySeed || undefined,
      weeklySeed: this.weeklyKey || undefined,
      floor: this.currentFloor,
      players,
      party: {
        ...this.partyFacts, bossKills: this.partyFacts.bossKills.slice(),
        ...this.modes.partyFacts(), ...this.events.partyFacts(), ...this.floors.partyFacts(),
      },
      modeResult: this.duelResult ?? this.modes.result(), // [duel]
    };
  }

  /** The same counters mid-run, for the in-run challenge tracker. */
  private emitRunProgress(): void {
    if (this.runSummarySent || !this.runId || isArenaMode(this.mode)) return; // [training] [duel] meydan sayaç tutmaz
    this.io.to(this.roomCode).emit('game:run_progress', this.buildRunProgress(this.buildRunStats()));
  }

  /** Flush accumulated damage events as a single batch emit */
  private flushDamageBatch(): void {
    if (this._damageBatch.length === 0) return;
    this.io.to(this.roomCode).emit('game:damage_batch', this._damageBatch);
    this._damageBatch.length = 0;
  }

  /** Compute per-tick co-op aura buffs for all alive players */
  private computeCoOpAuras(): void {
    // Only worth computing in multiplayer
    if (this.players.size < 2) {
      for (const [, p] of this.players) {
        p.allyNear = false;
        p.auraBuffs.defense = 0;
        p.auraBuffs.critChance = 0;
        p.auraBuffs.hpRegenPerTick = 0;
        p.auraBuffs.eleDmgMult = 0;
        p.auraBuffs.speedMult = 0;
        p.auraBuffs.manaRegenPerTick = 0;
      }
      return;
    }
    // Reset all first
    const alive: Player[] = [];
    for (const [, p] of this.players) {
      p.auraBuffs.defense = 0;
      p.auraBuffs.critChance = 0;
      p.auraBuffs.hpRegenPerTick = 0;
      p.auraBuffs.eleDmgMult = 0;
      p.auraBuffs.speedMult = 0;
      p.auraBuffs.manaRegenPerTick = 0;
      p.allyNear = false;
      if (p.state.alive) alive.push(p);
    }
    // Savaşçı pasifi — Sarsılmaz Saf: is anyone standing shoulder to shoulder?
    const nearSq = PASSIVE_TUNING.warrior.allyRadius * PASSIVE_TUNING.warrior.allyRadius;
    for (const a of alive) {
      if (a.state.class !== 'warrior') continue;
      for (const b of alive) {
        if (a === b || !this.duel.allies(a.state.id, b.state.id)) continue; // [duel]
        const dx = a.state.position.x - b.state.position.x;
        const dy = a.state.position.y - b.state.position.y;
        if (dx * dx + dy * dy <= nearSq) {
          a.allyNear = true;
          break;
        }
      }
    }
    // O(n²) — tiny n, fine
    for (const provider of alive) {
      const radius = provider.getAuraRadius();
      const radSq = radius * radius;
      for (const target of alive) {
        if (target === provider || !this.duel.allies(target.state.id, provider.state.id)) continue; // [duel] aura rakibe değmez
        const dx = target.state.position.x - provider.state.position.x;
        const dy = target.state.position.y - provider.state.position.y;
        if (dx * dx + dy * dy > radSq) continue;
        // Apply based on provider class (cumulative across providers)
        switch (provider.state.class) {
          case 'warrior':
            target.auraBuffs.defense = Math.max(target.auraBuffs.defense, 0.1);
            break;
          case 'mage':
            target.auraBuffs.eleDmgMult = Math.max(target.auraBuffs.eleDmgMult, 0.15);
            break;
          case 'archer':
            target.auraBuffs.critChance = Math.max(target.auraBuffs.critChance, 0.1);
            break;
          case 'healer':
            // 5 HP/s → 0.25 per tick at 20 TPS
            target.auraBuffs.hpRegenPerTick = Math.max(target.auraBuffs.hpRegenPerTick, 0.25);
            break;
          case 'rogue':
            // Gölge temposu — +8% hareket hızı
            target.auraBuffs.speedMult = Math.max(target.auraBuffs.speedMult ?? 0, 0.08);
            break;
          case 'alchemist':
            // İksir buharı — +0.6 mana/sn
            target.auraBuffs.manaRegenPerTick = Math.max(target.auraBuffs.manaRegenPerTick ?? 0, 0.03);
            break;
        }
      }
    }
  }

  /** The boss fight begins: someone walked in, or someone hit the boss from outside. */
  private startBossFight(): void {
    if (this.phase !== 'playing') return;
    this.bossEngaged = true;
    this.setPhase('boss');
    this.bossFightStartTick = this.tick;
  }

  /**
   * [threshold] Door-threshold answer (shared/constants.ts → THRESHOLD_TUNING).
   * A boss hit from anywhere starts its fight; a monster that cannot come out
   * (its room is locked against monsters) and any boss hit from outside its room
   * answers with a telegraphed circle under the attacker — one per room per cooldown.
   */
  private thresholdAnswer(monster: Monster): void {
    if (monster.provokedTicks <= 0 || !monster.state.alive) return;
    const boss = isBossMonster(monster.state.type);
    const room = this.rooms.find((r) => r.id === monster.roomId);
    if (!room) return;
    if (boss && room.isBossRoom && this.bossRoomOpened) this.startBossFight();
    if (!boss && !room.locked) return;
    if (this.tick < (this.thresholdAt.get(room.id) ?? 0)) return;
    const T = THRESHOLD_TUNING;
    // Every recent outside attacker counts (co-op): fixed slots on the monster,
    // a cooldown per attacker here — the one waiting longest is answered first.
    let pick: Player | null = null;
    let pickNext = Infinity;
    for (let i = 0; i < monster.provokerIds.length; i++) {
      const id = monster.provokerIds[i];
      if (!id || monster.provokerTicks[i] <= 0) continue;
      const attacker = this.players.get(id);
      if (!attacker || !attacker.state.alive) continue;
      const pos = attacker.state.position;
      if (this.getRoomAtPosition(pos) === room.id) continue;
      const dx = pos.x - monster.state.position.x;
      const dy = pos.y - monster.state.position.y;
      if (dx * dx + dy * dy < T.minDist * T.minDist) continue;
      const next = this.thresholdAttackerAt.get(id) ?? 0;
      if (this.tick < next || next >= pickNext) continue;
      pick = attacker;
      pickNext = next;
    }
    if (!pick) return;
    const pos = pick.state.position;
    this.thresholdAt.set(room.id, this.tick + T.roomStaggerTicks);
    this.thresholdAttackerAt.set(pick.state.id, this.tick + (boss ? T.bossCooldownTicks : T.attackerCooldownTicks));
    monster.dangerRequests.push({
      kind: boss ? 'void' : 'rock', shape: DANGER_CIRCLE, x: pos.x, y: pos.y,
      radius: T.radius, armTicks: T.armTicks,
      damage: Math.floor(monster.scaledAttack * (boss ? T.bossDamageMult : T.damageMult)),
      stunTicks: boss ? T.bossStunTicks : 0, knockback: 4,
    });
  }

  private setPhase(phase: GamePhase): void {
    this.phase = phase;
    this.io.to(this.roomCode).emit('game:phase_change', { phase });
  }

  private getPlayersRecord(): Record<string, PlayerState> {
    const record: Record<string, PlayerState> = {};
    for (const [id, player] of this.players) {
      record[id] = player.getState();
    }
    return record;
  }

  private getMonstersRecord(): Record<string, import('../shared/types').MonsterState> {
    const record: Record<string, import('../shared/types').MonsterState> = {};
    for (const [id, monster] of this.monsters) {
      if (monster.state.alive && !this.duel.isProxy(monster)) { // [duel] vekil görünmez
        record[id] = monster.getState();
      }
    }
    return record;
  }

  private getProjectilesRecord(): Record<string, import('../shared/types').ProjectileState> {
    const record: Record<string, import('../shared/types').ProjectileState> = {};
    for (const [id, projectile] of this.projectiles) {
      record[id] = projectile.getState();
    }
    return record;
  }

  private getLootRecord(): Record<string, LootState> {
    const record: Record<string, LootState> = {};
    for (const [id, lootItem] of this.loot) {
      record[id] = lootItem;
    }
    return record;
  }

  // Cached dungeon object — only rebuilt on floor change (tiles are large & static)
  private _cachedDungeon: GameState['dungeon'] | null = null;
  private _cachedDungeonFloor = -1;

  private broadcastState(): void {
    // Calculate solo deaths remaining
    let soloDeathsRemaining = 0;
    if (this.isSolo) {
      // Avoid Array.from() — just get first value from iterator
      const first = this.players.values().next();
      if (!first.done) {
        soloDeathsRemaining = first.value.getSoloDeathsRemaining();
      }
    }

    // Cache dungeon dimensions — tiles are large & only change on floor transitions
    // Note: rooms are mutable (cleared flag changes) so we always reference this.rooms
    if (this._cachedDungeonFloor !== this.currentFloor || !this._cachedDungeon) {
      this._cachedDungeon = {
        tiles: this.tiles,
        rooms: this.rooms,
        width: this.tiles[0]?.length ?? 0,
        height: this.tiles.length,
        currentFloor: this.currentFloor,
        layout: this.currentLayout,
      };
      this._cachedDungeonFloor = this.currentFloor;
    }

    const blessings: Record<string, BlessingId[]> = {};
    const blessingOffers: Record<string, BlessingId[]> = {};
    for (const [id, player] of this.players) {
      const data = this.runData.get(player);
      if (!data) continue;
      if (data.blessings.length > 0) blessings[id] = data.blessings;
      if (data.offer) blessingOffers[id] = data.offer;
    }

    const state: GameState = {
      roomCode: this.roomCode,
      phase: this.phase,
      tick: this.tick,
      players: this.getPlayersRecord(),
      monsters: this.getMonstersRecord(),
      projectiles: this.getProjectilesRecord(),
      loot: this.getLootRecord(),
      zones: this.skills.getZonesRecord(),
      dangers: this.content.getDangersRecord(),
      powerups: this.content.powerups.getRecord(), // [enemies] Güç Küreleri
      training: this.training.state(), // [training]
      duel: this.duel.state(), // [duel]
      puzzles: this.puzzles.getRecord(),
      dungeon: this._cachedDungeon,
      currentRoomId: this.currentRoomId,
      isSolo: this.isSolo,
      soloDeathsRemaining,
      currentFloorModifiers: this.currentFloorModifiers,
      difficulty: this.difficulty,
      mode: this.mode,
      hostId: this.hostId,
      blessings,
      blessingOffers,
      buildOffers: this.relics.offersRecord(this.players),
      runEvents: this.events.state(),
      horde: this.modes.hordeState(),
      rush: this.modes.rushState(),
      curses: this.modes.cursesForState(),
      coop: this.coop.getState(), // [coop]
      floor: this.floors.state(),
    };

    // Live server: through the room's delta stream (server/StateStream.ts).
    // Without one (the in-process checks) the full state is emitted as before.
    const sent = this.stateStream ? this.stateStream.send(state) : this.io.to(this.roomCode).emit('game:state', state);
    if (PERF_LOG) {
      this.perfBytes += typeof sent === 'number' ? sent : JSON.stringify(state).length;
      this.perfFrames += 1;
    }
  }

  private stateStream: { send(state: GameState): number | void; requestKeyframe(socketId: string): void } | null = null;
  /** Route state broadcasts through a delta stream (server/index.ts sets it). */
  setStateStream(stream: { send(state: GameState): number | void; requestKeyframe(socketId: string): void }): void {
    this.stateStream = stream;
  }
  /** A client lost its base frame: it gets a keyframe with the next tick. */
  requestKeyframe(socketId: string): void {
    this.stateStream?.requestKeyframe(socketId);
  }

  handleChat(socketId: string, text: string): void {
    const player = this.players.get(socketId);
    if (!player) return;

    const sanitized = text.slice(0, MAX_CHAT_LENGTH).trim();
    if (sanitized.length === 0) return;

    this.io.to(this.roomCode).emit('chat:message', {
      playerId: socketId,
      name: player.state.name,
      text: sanitized,
    });
  }

  destroy(): void {
    this.stopGameLoop();
    if (this.shopTimeout) { clearTimeout(this.shopTimeout); this.shopTimeout = null; }
    for (const [, dc] of this.disconnectedPlayers) {
      clearTimeout(dc.timeout);
    }
    this.disconnectedPlayers.clear();
  }
}
