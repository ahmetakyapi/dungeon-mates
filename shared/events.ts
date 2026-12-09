// ==========================================
// Dungeon Mates — Socket Events
// ==========================================

import type { PlayerClass } from './classes';
import type { CosmeticId } from './cosmetics';

/**
 * Persistent between-run bonuses, owned by the client's localStorage and handed
 * to the server at class-select. Clamped server-side — this is a single-player-
 * facing convenience feature, not a competitive ladder, but it should still never
 * be able to send absurd values.
 */
export type MetaBonusPayload = {
  maxHp: number;
  attack: number;
  goldMult: number;
  dodgeCdrMult: number;
  xpMult: number;
  /** İkinci kademe kalıntılar — eski istemciler göndermez, sunucu nötr sayar. */
  maxMana?: number;
  defense?: number;
  startGold?: number;
  potionMult?: number;
  critChance?: number;
  reviveHpBonus?: number;
  /** Başlangıç Lütfu (rütbe ödülü, shared/floors.ts → START_BOON_RANK): sefer başında tılsım seçimi. */
  startBoon?: boolean;
};
import type { MonsterType } from './monsters';
import type { TalentId } from './talents';
import type { ShopItem } from './shop';
import type { FloorModifier } from './floor-modifiers';
import type { PlayerState, LootState, GamePhase, GameState, PlayerInput, DamageType, UltimateKind } from './entities';
import type { DifficultyId } from './difficulty';
import type { GameModeId } from './modes';
import type { BlessingId } from './blessings';
import type { CombatLabel } from './status-combos';
import type { RunSummary, RunProgress } from './run-stats';
import type { TitleId } from './progression';
import type { CurseLoadout } from './curses';
import type { RunEventPayload } from './run-events';
import type { StateFrame } from './state-frame';
import type { CoopAction } from './coop';
import type { FloorNotePayload, FloorPathId, PathOfferPayload } from './floors';
import type { TrainingAction } from './training';
import type { DuelTeam } from './duel';

// Rich damage event metadata — broadcast per hit for premium feedback
export type DamageEventMeta = {
  targetId: string;
  damage: number;
  sourceId: string;
  isCrit?: boolean;
  isHeal?: boolean;
  damageType?: DamageType;
  // Knockback direction (normalized) — renderer can play directional squash
  kx?: number;
  ky?: number;
  // Screen shake strength hint (0-1) for client-only gating
  shake?: number;
  /** Short floating label for a combo or a block ("Kırılma!", "Blok"). */
  label?: CombatLabel;
};

// --- Socket Events ---

// Client → Server
export type ClientEvents = {
  'room:create': (data: { playerName: string }) => void;
  /** `bots` (1-3): start the private run with that many AI companions (shared/bots.ts). */
  'room:create_solo': (data: { playerName: string; bots?: number }) => void;
  /** The client cannot apply the state stream (no base): send it a keyframe. */
  'state:resync': () => void;
  'room:join': (data: { roomCode: string; playerName: string }) => void;
  /** [resume] Sunucu yeniden başladıktan sonra: oda yoksa kat başı kaydından kurulur, varsa olağan katılma. */
  'room:resume': (data: { roomCode: string; playerName: string; blob: string; sig: string }) => void;
  /** Any player in a multiplayer lobby moves the whole room on to class select. */
  'room:start': () => void;
  /** Host (or the solo player) picks the run's difficulty before it starts. */
  'room:set_difficulty': (data: { difficulty: DifficultyId }) => void;
  /** Host (or the solo player) picks the game mode before the run starts. */
  'room:set_mode': (data: { mode: GameModeId }) => void;
  /** Host picks the curses of a Lanetli Sefer before the run starts (shared/curses.ts). */
  'room:set_curses': (data: { curses: CurseLoadout }) => void;
  /** Host adds an AI companion before the run starts; without a class the bot fills the missing role. */
  'room:add_bot': (data?: { playerClass?: PlayerClass }) => void;
  /** Host removes an AI companion before the run starts. */
  'room:remove_bot': (data: { botId: string }) => void;
  /** Take one of the blessings a shrine is offering this player. */
  'player:select_blessing': (data: { blessingId: BlessingId }) => void;
  /** `cosmetic`: seçilen görünüm (`shared/cosmetics.ts`); sunucu sınıfa ait olduğunu denetler. */
  'player:class_select': (data: { playerClass: PlayerClass; meta?: MetaBonusPayload; cosmetic?: CosmeticId; profileId?: string }) => void;
  'player:ready': () => void;
  'player:input': (data: PlayerInput) => void;
  'player:attack': () => void;
  'player:use_ability': () => void;
  'player:use_ultimate': () => void;
  /** İkinci yetenek (sağ tık / C). */
  'player:use_skill2': () => void;
  'player:interact': () => void;
  'player:select_talent': (data: { talentId: TalentId }) => void;
  /** Take one card of the active build offer (`t:` talent, `r:` relic, `b:` boon). */
  'player:pick_card': (data: { cardId: string }) => void;
  /** Tek insanlı odada menü / kart / Yapı açıkken dünyayı durdur (botlar da bekler). */
  'player:pause': (data: { paused: boolean }) => void;
  /** Envanterdeki silahı kuşan (`PlayerState.weaponBag`); elindeki onun yuvasına geçer. */
  'player:equip_weapon': (data: { weaponId: string }) => void;
  /** Kat arası dükkânda bir sonraki katın yoluna oy (shared/floors.ts). */
  'player:pick_path': (data: { path: FloorPathId }) => void;
  /** Spend a reroll on the active build offer. */
  'player:reroll_cards': () => void;
  'player:buy_item': (data: { itemId: string }) => void;
  'player:shop_reroll': () => void;
  'player:shop_done': () => void;
  /** Adın yanında görünen unvan (yerel ilerlemeden); null kaldırır. */
  'player:set_title': (data: { title: TitleId | null }) => void;
  'chat:send': (data: { text: string }) => void;
  /** Takım olayı (shared/coop.ts): işaret, söz, zar, oy, altın bağışı. Sunucu doğrular ve sınırlar. */
  'coop:action': (data: CoopAction) => void;
  /** [training] Antrenman paneli: sınıf, seviye, tılsım, silah, kukla (shared/training.ts). Yalnız o modda. */
  'training:action': (data: TrainingAction) => void;
  /** [duel] Düello öncesi takım seçimi (lobi / sınıf seçimi). */
  'duel:set_team': (data: { team: DuelTeam }) => void;
};

// Server → Client
export type ServerEvents = {
  'room:created': (data: { roomCode: string; playerId: string }) => void;
  'room:joined': (data: { playerId: string; players: Record<string, PlayerState> }) => void;
  'room:player_joined': (data: { player: PlayerState }) => void;
  'room:player_left': (data: { playerId: string }) => void;
  'room:error': (data: { message: string }) => void;
  /** [resume] Kat başı kaydı (shared/checkpoint.ts): `blob` JSON, `sig` sunucunun imzası. */
  'run:checkpoint': (data: { blob: string; sig: string }) => void;
  /** [resume] Sunucu yeni sürüme geçiyor: istemci kopunca kaydıyla geri döner. */
  /** [resume] Sunucu yeni sürüme geçiyor; [stable] `recover`: oda bir hatadan sonra kat başı kaydından yeniden kurulacak. */
  'server:restarting': (data?: { reason?: 'update' | 'recover' }) => void;
  /** Room settings: tier, mode and who may change them. */
  'room:difficulty': (data: { difficulty: DifficultyId; hostId: string; mode: GameModeId; curses?: CurseLoadout; duelTeams?: Record<string, DuelTeam> }) => void;
  /** Sefer içi olay ve mod anı: afiş, bildirim ve ses için (shared/run-events.ts). */
  'game:run_event': (data: RunEventPayload) => void;
  /** Kat keşfi bildirimi: sayfa, gizli kasa, hedef, perde odası (shared/floors.ts). */
  'game:floor_note': (data: FloorNotePayload) => void;
  /** Kat arası yol oylaması: dükkân açılınca ve her oyda. */
  'game:path_offer': (data: PathOfferPayload) => void;
  /** Per-player statistics and awards, sent once when the run ends. */
  'game:run_summary': (data: RunSummary) => void;
  /** Sefer sürerken ara sayaçlar: mücadele izleyicisi için, birkaç saniyede bir. */
  'game:run_progress': (data: RunProgress) => void;
  'game:blessing_taken': (data: { playerId: string; blessingId: BlessingId }) => void;
  'game:arena_started': (data: { roomId: number }) => void;
  'game:arena_cleared': (data: { roomId: number }) => void;
  'game:phase_change': (data: { phase: GamePhase }) => void;
  /** Full state; only the in-process checks see it (live rooms send `game:frame`). */
  'game:state': (data: GameState) => void;
  /** State stream: keyframe or delta (shared/state-frame.ts). */
  'game:frame': (data: StateFrame) => void;
  'game:damage': (data: DamageEventMeta) => void;
  'game:damage_batch': (data: DamageEventMeta[]) => void;
  'game:loot_pickup': (data: { playerId: string; loot: LootState }) => void;
  'game:monster_killed': (data: { monsterId: string; killerId: string; xp: number; monsterType: MonsterType }) => void;
  'game:player_died': (data: { playerId: string }) => void;
  'game:room_cleared': (data: { roomId: number }) => void;
  'game:wave_spawned': (data: { roomId: number; wavesRemaining: number }) => void;
  'game:elite_explosion': (data: { x: number; y: number; radius: number }) => void;
  'game:boss_room_open': (data: { roomId: number }) => void;
  'game:floor_complete': (data: { floor: number }) => void;
  'game:chest_opened': (data: { x: number; y: number }) => void;
  'game:stairs_used': () => void;
  'game:victory': () => void;
  'game:defeat': () => void;
  /** A build card was taken (level-up or relic reward). */
  'game:build_pick': (data: { playerId: string; cardId: string }) => void;
  /** A weapon evolved (weapon + relic). */
  'game:evolution': (data: { playerId: string; evolutionId: string }) => void;
  'game:level_up': (data: { playerId: string; level: number }) => void;
  'game:shop_open': (data: {
    items: ShopItem[];
    playerGold: Record<string, number>;
    /** Cost of the NEXT re-roll; escalates within a visit. */
    rerollCost?: number;
    rerollCount?: number;
  }) => void;
  'game:item_purchased': (data: { playerId: string; itemId: string; remainingGold: number }) => void;
  'game:boss_phase': (data: { monsterId: string; phase: number }) => void;
  'game:ultimate_activated': (data: { playerId: string; playerClass: string; kind: UltimateKind }) => void;
  'game:boss_dialogue': (data: { monsterId: string; bossType: string; dialogue: string; phase: number }) => void;
  'game:floor_modifier': (data: { modifiers: FloorModifier[] }) => void;
  'chat:message': (data: { playerId: string; name: string; text: string }) => void;
};
