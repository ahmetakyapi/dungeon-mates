// ==========================================
// Dungeon Mates — Zindan Rütbesi, Unvanlar, Seri ve Başarımlar
//
// Mücadelelerin (shared/challenges.ts) uzun vadeli yüzü. Hesap yok, veritabanı
// yok: durum oyuncunun cihazında durur (src/lib/challenge-store.ts), buradaki
// saf fonksiyonlar onu sunucunun sefer özetiyle ilerletir. Saf oldukları için
// `npm run check:challenges` tarayıcısız dener.
//
//   Rütbe     Mücadele XP'sinden seviye; her üç seviyede yeni bir rütbe adı.
//   Unvan     Rütbeyle, başarımla ya da seriyle açılır; lobide adın yanında durur.
//   Seri      Art arda en az bir günlük mücadele bitirilen gün sayısı. Bir gün
//             kaçırmak seriyi bozmaz; daha uzun arada sıfırlanmaz, yarıya iner.
//   Başarım   Kalıcı hedefler; ilerleme `LifetimeStats`'tan okunur.
// ==========================================

import type { PlayerClass } from './classes';
import { CLASS_ORDER, isPlayerClass } from './classes';
import type { DifficultyId } from './difficulty';
import { DIFFICULTIES, DIFFICULTY_ORDER, isDifficultyId } from './difficulty';
import type { GameModeId } from './modes';
import { BOSS_RUSH_FLOORS, GAME_MODES, STORY_FLOORS, isGameModeId } from './modes';
import type { MonsterType } from './monsters';
import { BOSS_TYPES } from './monsters';
import { MONSTER_NAMES } from './monster-names';
import type { RunSummary } from './run-stats';
import { dailyKey } from './rng';
import { curseShards } from './curses';
import { COSMETICS, type CosmeticId } from './cosmetics';
import type { MarkId } from './marks';
import { LORE_PAGES, isLorePageId } from './lore';
import { START_BOON_RANK } from './floors';
import {
  dailyChallenges, weeklyChallenges, isoWeekKey, daysBetween, factsFor, challengeApplies, progressAfter,
  DAILY_CHALLENGE_COUNT, WEEKLY_CHALLENGE_COUNT,
  type ChallengeFacts, type ChallengeInstance, type ChallengeScope, type RunFactsSource,
} from './challenges';

// ---------- Rütbe ----------

export const MAX_RANK_LEVEL = 30;
/** Bir seviyeden sonrakine gereken XP: taban + her seviye için artış. */
export const RANK_XP_BASE = 150;
export const RANK_XP_STEP = 50;

/** `level` seviyesinden bir üstüne çıkmak için gereken XP. */
export function xpToNext(level: number): number {
  return RANK_XP_BASE + RANK_XP_STEP * (Math.max(1, level) - 1);
}

/** `level` seviyesine ulaşmak için gereken toplam XP (seviye 1 = 0). */
export function totalXpForRankLevel(level: number): number {
  const n = Math.max(0, Math.min(MAX_RANK_LEVEL, level) - 1);
  return n * RANK_XP_BASE + RANK_XP_STEP * (n * (n - 1)) / 2;
}

export function rankLevelForXp(xp: number): number {
  let level = 1;
  while (level < MAX_RANK_LEVEL && xp >= totalXpForRankLevel(level + 1)) level++;
  return level;
}

/** Seviye atlayınca verilen şard. */
export function levelUpShards(level: number): number {
  return 4 + level;
}

export type RankDef = { minLevel: number; name: string; color: string };

/** Her üç seviyede bir yeni ad. */
export const RANKS: readonly RankDef[] = [
  { minLevel: 1, name: 'Çaylak', color: '#a1a1aa' },
  { minLevel: 4, name: 'Meşale Taşıyıcı', color: '#fbbf24' },
  { minLevel: 7, name: 'Kâşif', color: '#4ade80' },
  { minLevel: 10, name: 'Zindan Yolcusu', color: '#38bdf8' },
  { minLevel: 13, name: 'Kılıç Eri', color: '#60a5fa' },
  { minLevel: 16, name: 'Derinlik Avcısı', color: '#a78bfa' },
  { minLevel: 19, name: 'Kor Muhafızı', color: '#fb923c' },
  { minLevel: 22, name: 'Karanlık Fatihi', color: '#f472b6' },
  { minLevel: 25, name: 'Kadim Bekçi', color: '#f43f5e' },
  { minLevel: 28, name: 'Zephara Efsanesi', color: '#fde047' },
];

export function rankForLevel(level: number): RankDef {
  let rank = RANKS[0];
  for (const r of RANKS) if (level >= r.minLevel) rank = r;
  return rank;
}

export type RankProgress = {
  level: number;
  rank: RankDef;
  /** Bu seviyenin içinde kazanılan XP ve seviyenin boyu (son seviyede 0/0). */
  into: number;
  span: number;
  next: RankDef | null;
};

export function rankProgress(xp: number): RankProgress {
  const level = rankLevelForXp(xp);
  const rank = rankForLevel(level);
  const next = RANKS.find((r) => r.minLevel > level) ?? null;
  if (level >= MAX_RANK_LEVEL) return { level, rank, into: 0, span: 0, next };
  return { level, rank, into: xp - totalXpForRankLevel(level), span: xpToNext(level), next };
}

// ---------- Yaşam boyu sayaçlar ----------

export type LifetimeStats = {
  /** Hikâye biçimli modlarda (Sefer, Günlük, Haftalık) zorluk başına zafer. */
  clears: Record<DifficultyId, number>;
  bossKills: Partial<Record<MonsterType, number>>;
  /** 10. kata ulaşmış sınıflar. */
  classesAtFloor10: PlayerClass[];
  bestEndless: number;
  /** Takımda kimse düşmeden kazanılan seferler. */
  flawlessWins: number;
  /** Dört kişilik takımla kazanılan seferler. */
  fullPartyWins: number;
  bossRushWins: number;
  weeklyRunWins: number;
  dailiesDone: number;
  weekliesDone: number;
  kills: number;
  eliteKills: number;
  revives: number;
  // --- Kat keşfi (shared/floors.ts); eski kayıtlarda yok, 0 sayılır ---
  /** Bulunan gizli kasalar. */
  secrets: number;
  /** Bitirilen perde odaları. */
  setPieces: number;
  /** Tamamlanan kat hedefleri. */
  floorObjectives: number;
  /** Kanlı Geçit'ten geçilen katlar. */
  bloodFloors: number;
  /** Yakalanan Gezgin Ruhlar. */
  wisps: number;
  /** Bulunan Kayıp Sayfalar (tekil kimlik). */
  lorePages: string[];
};

export function emptyLifetimeStats(): LifetimeStats {
  return {
    clears: { easy: 0, normal: 0, hard: 0, nightmare: 0 },
    bossKills: {},
    classesAtFloor10: [],
    bestEndless: 0,
    flawlessWins: 0,
    fullPartyWins: 0,
    bossRushWins: 0,
    weeklyRunWins: 0,
    dailiesDone: 0,
    weekliesDone: 0,
    kills: 0,
    eliteKills: 0,
    revives: 0,
    secrets: 0,
    setPieces: 0,
    floorObjectives: 0,
    bloodFloors: 0,
    wisps: 0,
    lorePages: [],
  };
}

const STORY_LIKE: readonly GameModeId[] = ['story', 'cursed', 'daily', 'weekly'];

/** Bitmiş bir seferi yaşam boyu sayaçlara işle. */
export function statsAfterRun(stats: LifetimeStats, f: ChallengeFacts): LifetimeStats {
  const next: LifetimeStats = {
    ...stats,
    clears: { ...stats.clears },
    bossKills: { ...stats.bossKills },
    classesAtFloor10: stats.classesAtFloor10.slice(),
  };
  const won = f.outcome === 'victory';
  const storyLike = STORY_LIKE.includes(f.mode);
  if (won && storyLike) next.clears[f.difficulty] += 1;
  for (const b of f.bossKills) next.bossKills[b.type] = (next.bossKills[b.type] ?? 0) + 1;
  if (f.mode !== 'bossrush' && f.mode !== 'horde' && f.mode !== 'timerush' && f.depth >= STORY_FLOORS && !next.classesAtFloor10.includes(f.playerClass)) {
    next.classesAtFloor10.push(f.playerClass);
  }
  if (f.mode === 'endless') next.bestEndless = Math.max(next.bestEndless, f.depth);
  if (won && storyLike && f.downs === 0) next.flawlessWins += 1;
  if (won && f.partySize >= 4) next.fullPartyWins += 1;
  if (won && f.mode === 'bossrush') next.bossRushWins += 1;
  if (won && f.mode === 'weekly') next.weeklyRunWins += 1;
  next.kills += f.kills;
  next.eliteKills += f.eliteKills;
  next.revives += f.revives;
  return next;
}

/**
 * Kat keşfi sayaçları (`RunPartyFacts.floors`): takımın ortak sayaçları, odadaki
 * herkese yazılır. Sayfalar tekil kimlikle birikir. Eski sunucunun özetinde
 * alan yoksa durum değişmez.
 */
export function floorStatsAfterRun(stats: LifetimeStats, run: Pick<RunSummary, 'party'>): LifetimeStats {
  const f = run.party.floors;
  if (!f) return stats;
  const pages = stats.lorePages.slice();
  for (const id of f.lorePages ?? []) if (isLorePageId(id) && !pages.includes(id)) pages.push(id);
  return {
    ...stats,
    secrets: stats.secrets + num(f.secretsFound),
    setPieces: stats.setPieces + num(f.setPieces),
    floorObjectives: stats.floorObjectives + num(f.objectives),
    bloodFloors: stats.bloodFloors + num(f.bloodFloors),
    wisps: stats.wisps + num(f.wispsCaught),
    lorePages: pages,
  };
}

// ---------- Başarımlar ----------

export type AchievementId = string;

export type AchievementDef = {
  id: AchievementId;
  title: string;
  description: string;
  target: number;
  /** İlerleme: durumdan okunan sayı (hedefte kesilir). */
  value: (state: ChallengeState) => number;
  reward: { shards: number; xp: number };
};

const clearAchievement = (difficulty: DifficultyId, title: string, shards: number, xp: number): AchievementDef => ({
  id: `clear_${difficulty}`, title, target: 1,
  description: `${DIFFICULTIES[difficulty].name} zorlukta bir seferi zaferle bitir`,
  value: (s) => s.stats.clears[difficulty],
  reward: { shards, xp },
});

const bossAchievement = (type: MonsterType, title: string): AchievementDef => ({
  id: `boss_${type}`, title, target: 1,
  description: `${MONSTER_NAMES[type].name} adlı boss'u yen`,
  value: (s) => s.stats.bossKills[type] ?? 0,
  reward: { shards: 8, xp: 60 },
});

export const ACHIEVEMENTS: readonly AchievementDef[] = [
  clearAchievement('easy', 'İlk Zafer', 10, 80),
  clearAchievement('normal', 'Karanmir\'i Deviren', 20, 150),
  clearAchievement('hard', 'Zorun Üstesinden', 35, 250),
  clearAchievement('nightmare', 'Kâbus Gezgini', 60, 400),
  bossAchievement('boss_forge_guardian', 'Ocağı Söndüren'),
  bossAchievement('boss_spider_queen', 'Ağı Yırtan'),
  bossAchievement('boss_stone_warden', 'Taşı Çatlatan'),
  bossAchievement('boss_flame_knight', 'Alevi Bastıran'),
  bossAchievement('boss_demon', 'Kralın Sonu'),
  {
    id: 'all_classes', title: 'Altı Yolun Ustası', target: CLASS_ORDER.length,
    description: `Her sınıfla ${STORY_FLOORS}. kata ulaş`,
    value: (s) => s.stats.classesAtFloor10.length,
    reward: { shards: 50, xp: 400 },
  },
  {
    id: 'endless_15', title: 'Derin Nefes', target: 15,
    description: `${GAME_MODES.endless.name} modunda 15. derinliğe ulaş`,
    value: (s) => s.stats.bestEndless, reward: { shards: 15, xp: 120 },
  },
  {
    id: 'endless_25', title: 'Dibi Arayan', target: 25,
    description: `${GAME_MODES.endless.name} modunda 25. derinliğe ulaş`,
    value: (s) => s.stats.bestEndless, reward: { shards: 30, xp: 250 },
  },
  {
    id: 'endless_40', title: 'Dipsiz Yolcu', target: 40,
    description: `${GAME_MODES.endless.name} modunda 40. derinliğe ulaş`,
    value: (s) => s.stats.bestEndless, reward: { shards: 60, xp: 500 },
  },
  {
    id: 'flawless_win', title: 'Ölümsüz Sefer', target: 1,
    description: 'Takımda kimse yere düşmeden bir sefer kazan',
    value: (s) => s.stats.flawlessWins, reward: { shards: 40, xp: 300 },
  },
  {
    id: 'full_party', title: 'Dört Meşale', target: 1,
    description: 'Dört kişilik takımla bir sefer kazan',
    value: (s) => s.stats.fullPartyWins, reward: { shards: 25, xp: 200 },
  },
  {
    id: 'bossrush_win', title: 'Boss Kasabı', target: 1,
    description: `${GAME_MODES.bossrush.name} modunda ${BOSS_RUSH_FLOORS.length} boss'u art arda yen`,
    value: (s) => s.stats.bossRushWins, reward: { shards: 30, xp: 250 },
  },
  {
    id: 'weekly_win', title: 'Haftanın Yıldızı', target: 1,
    description: `Bir ${GAME_MODES.weekly.name} kazan`,
    value: (s) => s.stats.weeklyRunWins, reward: { shards: 40, xp: 300 },
  },
  {
    id: 'dailies_25', title: 'Düzenli Savaşçı', target: 25,
    description: '25 günlük mücadele tamamla',
    value: (s) => s.stats.dailiesDone, reward: { shards: 30, xp: 250 },
  },
  {
    id: 'weeklies_10', title: 'Haftaların Emeği', target: 10,
    description: '10 haftalık mücadele tamamla',
    value: (s) => s.stats.weekliesDone, reward: { shards: 40, xp: 300 },
  },
  {
    id: 'streak_7', title: 'Sönmeyen Meşale', target: 7,
    description: 'Yedi günlük seriye ulaş',
    value: (s) => s.streak.best, reward: { shards: 25, xp: 200 },
  },
  {
    id: 'kills_1000', title: 'Bin Kelle', target: 1000,
    description: 'Takımlarınla toplam 1.000 canavar öldür',
    value: (s) => s.stats.kills, reward: { shards: 25, xp: 200 },
  },
  {
    id: 'elites_100', title: 'Seçkin Avcısı', target: 100,
    description: 'Takımlarınla toplam 100 elit canavar öldür',
    value: (s) => s.stats.eliteKills, reward: { shards: 25, xp: 200 },
  },
  {
    id: 'revives_30', title: 'Koruyucu Melek', target: 30,
    description: 'Takımlarınla toplam 30 kez yoldaş canlandır',
    value: (s) => s.stats.revives, reward: { shards: 25, xp: 200 },
  },
  // --- Kat keşfi (shared/floors.ts) ---
  {
    id: 'secrets_1', title: 'Çatlağı Gören', target: 1,
    description: 'Bir gizli kasa bul',
    value: (s) => s.stats.secrets, reward: { shards: 6, xp: 50 },
  },
  {
    id: 'secrets_15', title: 'Duvarların Dili', target: 15,
    description: '15 gizli kasa bul',
    value: (s) => s.stats.secrets, reward: { shards: 30, xp: 250 },
  },
  {
    id: 'lore_5', title: 'Kayıp Sayfalar', target: 5,
    description: '5 farklı Kayıp Sayfa bul',
    value: (s) => s.stats.lorePages.length, reward: { shards: 12, xp: 100 },
  },
  {
    id: 'lore_all', title: 'Zephara Arşivcisi', target: LORE_PAGES.length,
    description: `${LORE_PAGES.length} Kayıp Sayfanın hepsini bul`,
    value: (s) => s.stats.lorePages.length, reward: { shards: 60, xp: 450 },
  },
  {
    id: 'setpieces_8', title: 'Perde Avcısı', target: 8,
    description: '8 perde odasını bitir (lahit, kristal, kor bacası)',
    value: (s) => s.stats.setPieces, reward: { shards: 25, xp: 200 },
  },
  {
    id: 'objectives_20', title: 'Hedef Bilen', target: 20,
    description: '20 kat hedefini tamamla',
    value: (s) => s.stats.floorObjectives, reward: { shards: 25, xp: 200 },
  },
  {
    id: 'blood_10', title: 'Kanlı Yolcu', target: 10,
    description: 'Kanlı Geçit\'ten 10 kat geç',
    value: (s) => s.stats.bloodFloors, reward: { shards: 30, xp: 250 },
  },
  {
    id: 'wisps_3', title: 'Ruh Kovalayan', target: 3,
    description: 'Üç Gezgin Ruh yakala',
    value: (s) => s.stats.wisps, reward: { shards: 20, xp: 160 },
  },
];

export function achievementProgress(def: AchievementDef, state: ChallengeState): number {
  return Math.max(0, Math.min(def.target, Math.floor(def.value(state))));
}

// ---------- Unvanlar ----------

export type TitleId =
  | 'torchbearer' | 'explorer' | 'wayfarer' | 'blade' | 'depth_hunter' | 'ember_guard' | 'dark_conqueror'
  | 'ancient_warden' | 'legend'
  | 'kingslayer' | 'nightmare_walker' | 'bottomless' | 'undying' | 'boss_butcher' | 'weekly_star'
  | 'steady_flame' | 'six_paths'
  | 'archivist' | 'secret_keeper' | 'bloodwalker';

export type TitleUnlock =
  | { kind: 'rank'; level: number }
  | { kind: 'achievement'; id: AchievementId };

export type TitleDef = { id: TitleId; name: string; color: string; unlock: TitleUnlock };

const rankTitle = (id: TitleId, index: number): TitleDef => ({
  id, name: RANKS[index].name, color: RANKS[index].color, unlock: { kind: 'rank', level: RANKS[index].minLevel },
});

export const TITLES: Record<TitleId, TitleDef> = {
  torchbearer: rankTitle('torchbearer', 1),
  explorer: rankTitle('explorer', 2),
  wayfarer: rankTitle('wayfarer', 3),
  blade: rankTitle('blade', 4),
  depth_hunter: rankTitle('depth_hunter', 5),
  ember_guard: rankTitle('ember_guard', 6),
  dark_conqueror: rankTitle('dark_conqueror', 7),
  ancient_warden: rankTitle('ancient_warden', 8),
  legend: rankTitle('legend', 9),
  kingslayer: { id: 'kingslayer', name: 'Kral Deviren', color: '#fbbf24', unlock: { kind: 'achievement', id: 'clear_normal' } },
  nightmare_walker: { id: 'nightmare_walker', name: 'Kâbus Gezgini', color: '#f43f5e', unlock: { kind: 'achievement', id: 'clear_nightmare' } },
  bottomless: { id: 'bottomless', name: 'Dipsiz', color: '#a78bfa', unlock: { kind: 'achievement', id: 'endless_25' } },
  undying: { id: 'undying', name: 'Ölümsüz', color: '#e4e4e7', unlock: { kind: 'achievement', id: 'flawless_win' } },
  boss_butcher: { id: 'boss_butcher', name: 'Boss Kasabı', color: '#fb7185', unlock: { kind: 'achievement', id: 'bossrush_win' } },
  weekly_star: { id: 'weekly_star', name: 'Haftanın Yıldızı', color: '#34d399', unlock: { kind: 'achievement', id: 'weekly_win' } },
  steady_flame: { id: 'steady_flame', name: 'Sönmeyen Meşale', color: '#fb923c', unlock: { kind: 'achievement', id: 'streak_7' } },
  six_paths: { id: 'six_paths', name: 'Altı Yolun Ustası', color: '#38bdf8', unlock: { kind: 'achievement', id: 'all_classes' } },
  archivist: { id: 'archivist', name: 'Arşivci', color: '#f3dfa2', unlock: { kind: 'achievement', id: 'lore_all' } },
  secret_keeper: { id: 'secret_keeper', name: 'Sır Bekçisi', color: '#c8a27a', unlock: { kind: 'achievement', id: 'secrets_15' } },
  bloodwalker: { id: 'bloodwalker', name: 'Kanlı Yolcu', color: '#e5484d', unlock: { kind: 'achievement', id: 'blood_10' } },
};

export const TITLE_ORDER: readonly TitleId[] = [
  'torchbearer', 'explorer', 'wayfarer', 'blade', 'depth_hunter', 'ember_guard', 'dark_conqueror', 'ancient_warden', 'legend',
  'kingslayer', 'nightmare_walker', 'bottomless', 'undying', 'boss_butcher', 'weekly_star', 'steady_flame', 'six_paths',
  'archivist', 'secret_keeper', 'bloodwalker',
];

export function isTitleId(value: unknown): value is TitleId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(TITLES, value);
}

export function titleUnlocked(state: ChallengeState, id: TitleId): boolean {
  const unlock = TITLES[id].unlock;
  if (unlock.kind === 'rank') return rankLevelForXp(state.xp) >= unlock.level;
  return state.achievements.includes(unlock.id);
}

/** Unvanın nasıl açıldığı — kilitli unvanın altında gösterilir. */
export function titleRequirement(id: TitleId): string {
  const unlock = TITLES[id].unlock;
  if (unlock.kind === 'rank') return `Rütbe seviyesi ${unlock.level}`;
  const a = ACHIEVEMENTS.find((x) => x.id === unlock.id);
  return a ? `Başarım: ${a.title}` : 'Başarım';
}

// ---------- Rütbe ödülleri ve nişanlar ----------

/**
 * Rütbe yolunun durakları: oyun sonunda "sıradaki ödül" olarak gösterilir.
 * Başlangıç Lütfu oynanışa dokunan tek ödüldür (sefer başında bir tılsım
 * seçimi, `START_BOON_RANK`); geri kalanı unvan ve nişan.
 */
export type RankReward =
  | { level: number; kind: 'start_boon'; label: string }
  | { level: number; kind: 'mark'; id: MarkId; label: string }
  | { level: number; kind: 'title'; id: TitleId; label: string };

export type MarkUnlock = { id: MarkId; name: string; unlock: TitleUnlock };

/**
 * Nişanların (kozmetik kancası) açılma koşulları. Neye benzedikleri görünüm katmanında
 * (`shared/marks.ts`); burada yalnız kimlik, ad ve koşul.
 */
export const MARK_UNLOCKS: readonly MarkUnlock[] = [
  { id: 'torch_trail', name: 'Meşale İzi', unlock: { kind: 'rank', level: 3 } },
  { id: 'crypt_hood', name: 'Lahit Başlığı', unlock: { kind: 'achievement', id: 'setpieces_8' } },
  { id: 'crystal_aura', name: 'Kristal Hâle', unlock: { kind: 'rank', level: 12 } },
  { id: 'forge_trim', name: 'Kor Süsü', unlock: { kind: 'rank', level: 18 } },
  { id: 'archivist_quill', name: 'Arşivci Kalemi', unlock: { kind: 'achievement', id: 'lore_5' } },
  { id: 'blood_mark', name: 'Kan Nişanı', unlock: { kind: 'achievement', id: 'blood_10' } },
  { id: 'wisp_lantern', name: 'Ruh Feneri', unlock: { kind: 'achievement', id: 'wisps_3' } },
  { id: 'legend_crown', name: 'Efsane Tacı', unlock: { kind: 'rank', level: MAX_RANK_LEVEL } },
];

function unlockMet(state: ChallengeState, unlock: TitleUnlock): boolean {
  if (unlock.kind === 'rank') return rankLevelForXp(state.xp) >= unlock.level;
  return state.achievements.includes(unlock.id);
}

/** Görünüm katmanının kancası: bu durumda açık olan nişan kimlikleri. */
export function unlockedMarks(state: ChallengeState): MarkId[] {
  return MARK_UNLOCKS.filter((c) => unlockMet(state, c.unlock)).map((c) => c.id);
}

export function markRequirement(id: MarkId): string {
  const c = MARK_UNLOCKS.find((x) => x.id === id);
  if (!c) return '';
  if (c.unlock.kind === 'rank') return `Rütbe seviyesi ${c.unlock.level}`;
  const unlockId = c.unlock.id;
  const a = ACHIEVEMENTS.find((x) => x.id === unlockId);
  return a ? `Başarım: ${a.title}` : 'Başarım';
}

export const RANK_REWARDS: readonly RankReward[] = (() => {
  const out: RankReward[] = [{ level: START_BOON_RANK, kind: 'start_boon', label: 'Başlangıç Lütfu: sefer başında tılsım seçimi' }];
  for (const c of MARK_UNLOCKS) {
    if (c.unlock.kind === 'rank') out.push({ level: c.unlock.level, kind: 'mark', id: c.id, label: `Nişan: ${c.name}` });
  }
  for (const id of TITLE_ORDER) {
    const u = TITLES[id].unlock;
    if (u.kind === 'rank') out.push({ level: u.level, kind: 'title', id, label: `Unvan: ${TITLES[id].name}` });
  }
  return out.sort((a, b) => a.level - b.level);
})();

/** `level` seviyesinden sonraki ilk rütbe ödülü (yoksa null). */
export function nextRankReward(level: number): RankReward | null {
  return RANK_REWARDS.find((r) => r.level > level) ?? null;
}

/** Başlangıç Lütfu açık mı (rütbe `START_BOON_RANK`). */
export function startBoonUnlocked(state: ChallengeState): boolean {
  return rankLevelForXp(state.xp) >= START_BOON_RANK;
}

// ---------- Görünümler (shared/cosmetics.ts) ----------

/** Görünüm açık mı: varsayılan hep, öbürleri rütbe ya da başarımla (yerel, onura dayalı). */
export function cosmeticUnlocked(state: ChallengeState | null, id: CosmeticId): boolean {
  const unlock = COSMETICS[id].unlock;
  if (unlock.kind === 'default') return true;
  if (!state) return false;
  if (unlock.kind === 'rank') return rankLevelForXp(state.xp) >= unlock.level;
  return state.achievements.includes(unlock.id);
}

/** Kilitli görünümün altında gösterilen koşul. */
export function cosmeticRequirement(id: CosmeticId): string {
  const unlock = COSMETICS[id].unlock;
  if (unlock.kind === 'default') return 'Baştan açık';
  if (unlock.kind === 'rank') return `Rütbe seviyesi ${unlock.level}`;
  const a = ACHIEVEMENTS.find((x) => x.id === unlock.id);
  return a ? `Başarım: ${a.title}` : 'Başarım';
}

// ---------- Seri ----------

/** Bir gün kaçırmak seriyi bozmaz. */
export const STREAK_GRACE_DAYS = 1;
/** Seri bonusu: o günün ilk günlük mücadelesinde, seri günü başına şard (tavanlı). */
export const STREAK_BONUS_CAP = 7;

export type StreakState = {
  count: number;
  /** En son günlük mücadele bitirilen UTC günü ('' = hiç). */
  lastDay: string;
  best: number;
};

/**
 * Seri bugün itibarıyla kaç gün sayılır? Son tamamlanan gün bugün, dün ya da
 * (bir günlük telafiyle) evvelsi günse olduğu gibi durur. Daha uzun arada
 * sıfırlanmaz, yarıya iner: bir haftalık tatil, bir aylık emeği silmez.
 */
export function effectiveStreak(streak: StreakState, today: string): number {
  if (!streak.lastDay || streak.count <= 0) return 0;
  const gap = daysBetween(streak.lastDay, today);
  if (!Number.isFinite(gap) || gap < 0) return streak.count;
  if (gap <= 1 + STREAK_GRACE_DAYS) return streak.count;
  return Math.floor(streak.count / 2);
}

/** Bugün bir günlük mücadele bitince seri. Aynı gün ikinci kez artmaz. */
export function streakAfterDaily(streak: StreakState, today: string): StreakState {
  if (streak.lastDay === today) return streak;
  const count = effectiveStreak(streak, today) + 1;
  return { count, lastDay: today, best: Math.max(streak.best, count) };
}

/** Serinin o günkü şard bonusu. */
export function streakBonus(count: number): number {
  return Math.max(0, Math.min(STREAK_BONUS_CAP, count));
}

// ---------- Durum ----------

export const CHALLENGE_STATE_VERSION = 1;

export type PeriodState = {
  /** Gün ("2026-12-05") ya da hafta ("2026-W49") anahtarı. */
  key: string;
  progress: Record<string, number>;
  /** Ödülü verilmiş hedefler — ödül bir kez verilir. */
  claimed: string[];
  /** Değiştirilen hedefin sırası; dönem başına bir kez. */
  swapSlot: number | null;
};

/** Haftalık Sefer'in o haftaki en iyi sonucu. */
export type WeeklyRunResult = {
  outcome: 'victory' | 'defeat';
  floors: number;
  /** Saniye */
  time: number;
  playerClass: PlayerClass;
};

/** Yerelde tutulan haftalık sonuç sayısı. */
export const WEEKLY_HISTORY_WEEKS = 12;
/** Aynı özetin iki kez işlenmesini önlemek için hatırlanan sefer kimliği sayısı. */
const APPLIED_RUNS_KEPT = 12;

export type ChallengeState = {
  v: number;
  xp: number;
  /** Seçili unvan; null = unvansız. */
  title: TitleId | null;
  daily: PeriodState;
  weekly: PeriodState;
  streak: StreakState;
  stats: LifetimeStats;
  /** Ödülü verilmiş başarımlar. */
  achievements: AchievementId[];
  appliedRuns: string[];
  weeklyRuns: Record<string, WeeklyRunResult>;
};

const emptyPeriod = (key: string): PeriodState => ({ key, progress: {}, claimed: [], swapSlot: null });

export function emptyChallengeState(now: Date = new Date()): ChallengeState {
  return {
    v: CHALLENGE_STATE_VERSION,
    xp: 0,
    title: null,
    daily: emptyPeriod(dailyKey(now)),
    weekly: emptyPeriod(isoWeekKey(now)),
    streak: { count: 0, lastDay: '', best: 0 },
    stats: emptyLifetimeStats(),
    achievements: [],
    appliedRuns: [],
    weeklyRuns: {},
  };
}

const num = (v: unknown, fallback = 0): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : fallback);
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

function readPeriod(raw: unknown, key: string): PeriodState {
  if (!isRecord(raw) || typeof raw.key !== 'string') return emptyPeriod(key);
  const progress: Record<string, number> = {};
  if (isRecord(raw.progress)) {
    for (const [id, value] of Object.entries(raw.progress)) progress[id] = num(value);
  }
  const swap = typeof raw.swapSlot === 'number' && Number.isInteger(raw.swapSlot) && raw.swapSlot >= 0 ? raw.swapSlot : null;
  return { key: raw.key, progress, claimed: strings(raw.claimed), swapSlot: swap };
}

/**
 * Saklanan veriyi güvenli bir duruma çevir. Eksik ya da bozuk alan varsayılana
 * döner, tanınmayan alan atılır; hiçbir girdi fırlatmaz. Sürüm yükseltmeleri de
 * buradan geçer (şimdilik tek sürüm var).
 */
export function normalizeChallengeState(raw: unknown, now: Date = new Date()): ChallengeState {
  const base = emptyChallengeState(now);
  if (!isRecord(raw)) return base;
  const stats = emptyLifetimeStats();
  if (isRecord(raw.stats)) {
    const s = raw.stats;
    if (isRecord(s.clears)) for (const d of DIFFICULTY_ORDER) stats.clears[d] = num(s.clears[d]);
    if (isRecord(s.bossKills)) for (const b of BOSS_TYPES) { const n = num(s.bossKills[b]); if (n > 0) stats.bossKills[b] = n; }
    stats.classesAtFloor10 = strings(s.classesAtFloor10).filter(isPlayerClass);
    stats.bestEndless = num(s.bestEndless);
    stats.flawlessWins = num(s.flawlessWins);
    stats.fullPartyWins = num(s.fullPartyWins);
    stats.bossRushWins = num(s.bossRushWins);
    stats.weeklyRunWins = num(s.weeklyRunWins);
    stats.dailiesDone = num(s.dailiesDone);
    stats.weekliesDone = num(s.weekliesDone);
    stats.kills = num(s.kills);
    stats.eliteKills = num(s.eliteKills);
    stats.revives = num(s.revives);
    stats.secrets = num(s.secrets);
    stats.setPieces = num(s.setPieces);
    stats.floorObjectives = num(s.floorObjectives);
    stats.bloodFloors = num(s.bloodFloors);
    stats.wisps = num(s.wisps);
    stats.lorePages = strings(s.lorePages).filter(isLorePageId);
  }
  const weeklyRuns: Record<string, WeeklyRunResult> = {};
  if (isRecord(raw.weeklyRuns)) {
    for (const [key, value] of Object.entries(raw.weeklyRuns)) {
      if (!isRecord(value) || !isPlayerClass(value.playerClass)) continue;
      weeklyRuns[key] = {
        outcome: value.outcome === 'victory' ? 'victory' : 'defeat',
        floors: num(value.floors, 1), time: num(value.time), playerClass: value.playerClass,
      };
    }
  }
  const streakRaw = isRecord(raw.streak) ? raw.streak : {};
  const state: ChallengeState = {
    v: CHALLENGE_STATE_VERSION,
    xp: num(raw.xp),
    title: isTitleId(raw.title) ? raw.title : null,
    daily: readPeriod(raw.daily, base.daily.key),
    weekly: readPeriod(raw.weekly, base.weekly.key),
    streak: {
      count: num(streakRaw.count),
      lastDay: typeof streakRaw.lastDay === 'string' ? streakRaw.lastDay : '',
      best: num(streakRaw.best),
    },
    stats,
    achievements: strings(raw.achievements),
    appliedRuns: strings(raw.appliedRuns).slice(-APPLIED_RUNS_KEPT),
    weeklyRuns,
  };
  return rollPeriods(state, now);
}

/** Gün ya da hafta değiştiyse o dönemin ilerlemesini sıfırla. */
export function rollPeriods(state: ChallengeState, now: Date = new Date()): ChallengeState {
  const day = dailyKey(now);
  const week = isoWeekKey(now);
  if (state.daily.key === day && state.weekly.key === week) return state;
  return {
    ...state,
    daily: state.daily.key === day ? state.daily : emptyPeriod(day),
    weekly: state.weekly.key === week ? state.weekly : emptyPeriod(week),
  };
}

/** Durumun o anki günlük ve haftalık hedefleri (değişim dahil). */
export function activeChallenges(state: ChallengeState): { daily: ChallengeInstance[]; weekly: ChallengeInstance[] } {
  return {
    daily: dailyChallenges(state.daily.key, state.daily.swapSlot),
    weekly: weeklyChallenges(state.weekly.key, state.weekly.swapSlot),
  };
}

/**
 * Bir hedefi yedeğiyle değiştir: dönem başına bir kez, yalnız henüz bitmemiş bir
 * hedef için. Tek başına oynayan birine düşen takım hedefi böyle aşılır.
 * Haftanın Seferi (son sıra) değiştirilemez.
 */
export function swapChallenge(state: ChallengeState, scope: ChallengeScope, slot: number, now: Date = new Date()): ChallengeState {
  const rolled = rollPeriods(state, now);
  const period = scope === 'daily' ? rolled.daily : rolled.weekly;
  const count = scope === 'daily' ? DAILY_CHALLENGE_COUNT : WEEKLY_CHALLENGE_COUNT;
  if (period.swapSlot !== null || slot < 0 || slot >= count) return rolled;
  const current = (scope === 'daily' ? dailyChallenges(period.key) : weeklyChallenges(period.key))[slot];
  if (period.claimed.includes(current.id)) return rolled;
  const nextPeriod: PeriodState = { ...period, swapSlot: slot };
  return scope === 'daily' ? { ...rolled, daily: nextPeriod } : { ...rolled, weekly: nextPeriod };
}

export function canSwap(state: ChallengeState, scope: ChallengeScope, slot: number): boolean {
  const period = scope === 'daily' ? state.daily : state.weekly;
  const count = scope === 'daily' ? DAILY_CHALLENGE_COUNT : WEEKLY_CHALLENGE_COUNT;
  if (period.swapSlot !== null || slot < 0 || slot >= count) return false;
  const list = scope === 'daily' ? dailyChallenges(period.key) : weeklyChallenges(period.key);
  return !period.claimed.includes(list[slot].id);
}

/** Unvan seç (açık değilse durum değişmez); null kaldırır. */
export function selectTitle(state: ChallengeState, title: TitleId | null): ChallengeState {
  if (title !== null && !titleUnlocked(state, title)) return state;
  return { ...state, title };
}

// ---------- Seferi işlemek ----------

export type ChallengeProgressLine = {
  challenge: ChallengeInstance;
  before: number;
  after: number;
  /** Bu seferde tamamlandı ve ödülü verildi. */
  completed: boolean;
};

export type ApplyRunResult = {
  state: ChallengeState;
  /** Bu özet işlendi mi (aynı sefer ikinci kez gelirse false). */
  applied: boolean;
  /** İlerleyen ya da tamamlanan hedefler. */
  lines: ChallengeProgressLine[];
  achievements: AchievementDef[];
  /** Toplam kazanılan şard: hedefler + başarımlar + seviye + seri bonusu. */
  shards: number;
  xp: number;
  streakBonus: number;
  /** Lanetli Sefer'in ısı ödülü (şard; `shards`'ın içinde). */
  curseBonus: number;
  levelBefore: number;
  levelAfter: number;
  /** Seri bu seferle arttıysa yeni değeri, yoksa null. */
  streak: number | null;
  /** Bu seferle açılan unvanlar. */
  titles: TitleDef[];
};

function noChange(state: ChallengeState): ApplyRunResult {
  const level = rankLevelForXp(state.xp);
  return { state, applied: false, lines: [], achievements: [], shards: 0, xp: 0, streakBonus: 0, curseBonus: 0, levelBefore: level, levelAfter: level, streak: null, titles: [] };
}

/**
 * Henüz ödülü verilmemiş, hedefi dolmuş başarımları ver. XP seviye atlatabilir
 * ama başarımların hiçbiri seviyeye bağlı olmadığından tek geçiş yeter.
 */
function settleAchievements(state: ChallengeState): { state: ChallengeState; unlocked: AchievementDef[]; shards: number; xp: number } {
  const unlocked: AchievementDef[] = [];
  let shards = 0; let xp = 0;
  const claimed = state.achievements.slice();
  for (const def of ACHIEVEMENTS) {
    if (claimed.includes(def.id)) continue;
    if (def.value(state) < def.target) continue;
    claimed.push(def.id);
    unlocked.push(def);
    shards += def.reward.shards;
    xp += def.reward.xp;
  }
  if (unlocked.length === 0) return { state, unlocked, shards, xp };
  return { state: { ...state, achievements: claimed, xp: state.xp + xp }, unlocked, shards, xp };
}

function betterWeekly(a: WeeklyRunResult | undefined, b: WeeklyRunResult): WeeklyRunResult {
  if (!a) return b;
  if (a.outcome !== b.outcome) return a.outcome === 'victory' ? a : b;
  if (a.floors !== b.floors) return a.floors > b.floors ? a : b;
  return a.time <= b.time ? a : b;
}

/**
 * Bitmiş bir seferin özetini duruma işle: hedef ilerlemesi, ödüller (bir kez),
 * seri, yaşam boyu sayaçlar, başarımlar, seviye. Aynı `runId` ikinci kez gelirse
 * hiçbir şey değişmez. Şardı çağıran taraf meta ilerlemeye ekler.
 */
export function applyRun(input: ChallengeState, run: RunSummary, playerId: string, now: Date = new Date()): ApplyRunResult {
  let state = rollPeriods(input, now);
  if (!run.runId || state.appliedRuns.includes(run.runId)) return noChange(state);
  const facts = factsFor(run, playerId);
  if (!facts) return noChange(state);

  const levelBefore = rankLevelForXp(state.xp);
  const titlesBefore = TITLE_ORDER.filter((id) => titleUnlocked(state, id));
  const today = dailyKey(now);
  const lines: ChallengeProgressLine[] = [];
  let shards = 0; let xp = 0; let bonus = 0;
  let streakNow: number | null = null;

  const active = activeChallenges(state);
  const apply = (period: PeriodState, list: ChallengeInstance[], scope: ChallengeScope): PeriodState => {
    const progress = { ...period.progress };
    const claimed = period.claimed.slice();
    for (const c of list) {
      if (claimed.includes(c.id)) continue;
      const before = Math.min(c.target, progress[c.id] ?? 0);
      const after = progressAfter(c, before, facts);
      if (after === before) continue;
      progress[c.id] = after;
      const completed = after >= c.target;
      if (completed) {
        claimed.push(c.id);
        shards += c.reward.shards;
        xp += c.reward.xp;
        if (scope === 'daily') {
          state.stats.dailiesDone += 1;
          if (state.streak.lastDay !== today) {
            state.streak = streakAfterDaily(state.streak, today);
            streakNow = state.streak.count;
            bonus = streakBonus(state.streak.count);
          }
        } else {
          state.stats.weekliesDone += 1;
        }
      }
      lines.push({ challenge: c, before, after, completed });
    }
    return { ...period, progress, claimed };
  };

  // Aşağıdaki `apply` sayaçları yerinde artırır: önce kopyala.
  state = { ...state, stats: floorStatsAfterRun(statsAfterRun(state.stats, facts), run), streak: { ...state.streak } };
  state.daily = apply(state.daily, active.daily, 'daily');
  state.weekly = apply(state.weekly, active.weekly, 'weekly');
  shards += bonus;
  // Lanetli Sefer: ısı, biten katlar ve zafer kadar şard.
  const curseBonus = facts.mode === 'cursed' ? curseShards(facts.heat, facts.floorsCleared, facts.outcome === 'victory') : 0;
  shards += curseBonus;

  if (facts.mode === 'weekly') {
    const key = run.weeklySeed ?? state.weekly.key;
    const weeklyRuns = { ...state.weeklyRuns };
    const me = run.players.find((p) => p.playerId === playerId);
    weeklyRuns[key] = betterWeekly(weeklyRuns[key], {
      outcome: run.outcome, floors: run.floor, time: Math.round(run.party.durationSec),
      playerClass: me?.playerClass ?? facts.playerClass,
    });
    const keys = Object.keys(weeklyRuns).sort();
    for (let i = 0; i < keys.length - WEEKLY_HISTORY_WEEKS; i++) delete weeklyRuns[keys[i]];
    state.weeklyRuns = weeklyRuns;
  }

  state.xp += xp;
  const settled = settleAchievements(state);
  state = settled.state;
  shards += settled.shards;
  xp += settled.xp;

  const levelAfter = rankLevelForXp(state.xp);
  for (let level = levelBefore + 1; level <= levelAfter; level++) shards += levelUpShards(level);

  state.appliedRuns = state.appliedRuns.concat(run.runId).slice(-APPLIED_RUNS_KEPT);
  const titles = TITLE_ORDER.filter((id) => !titlesBefore.includes(id) && titleUnlocked(state, id)).map((id) => TITLES[id]);

  return {
    state, applied: true, lines, achievements: settled.unlocked, shards, xp, streakBonus: bonus, curseBonus,
    levelBefore, levelAfter, streak: streakNow, titles,
  };
}

export type TrackerLine = {
  challenge: ChallengeInstance;
  /** Kayıtlı ilerleme + bu seferin şu ana kadarki katkısı. */
  value: number;
  done: boolean;
};

/**
 * Süren seferde ilerleyebilecek hedefler ve o anki değerleri. Durumu
 * değiştirmez; kesin işlem sefer bitince `applyRun` ile yapılır.
 */
export function previewRun(input: ChallengeState, run: RunFactsSource, playerId: string, now: Date = new Date()): TrackerLine[] {
  const state = rollPeriods(input, now);
  const facts = factsFor(run, playerId);
  if (!facts) return [];
  const out: TrackerLine[] = [];
  const active = activeChallenges(state);
  const walk = (period: PeriodState, list: ChallengeInstance[]): void => {
    for (const c of list) {
      if (period.claimed.includes(c.id)) continue;
      if (!challengeApplies(c, facts)) continue;
      const value = progressAfter(c, Math.min(c.target, period.progress[c.id] ?? 0), facts);
      out.push({ challenge: c, value, done: value >= c.target });
    }
  };
  walk(state.daily, active.daily);
  walk(state.weekly, active.weekly);
  return out;
}

// ---------- Eski kayıttan ilk durum ----------

/** Meta ilerlemenin (src/lib/meta-progression.ts) buraya gereken kadarı. */
export type LegacyMeta = {
  bestEndless?: number;
  bestBossRush?: number;
  victories?: number;
  history?: ReadonlyArray<{
    outcome?: string;
    playerClass?: string;
    floors?: number;
    difficulty?: string;
    mode?: string;
  }>;
};

/**
 * Mücadele katmanı gelmeden önce oynamış birinin ilk durumu: eldeki kayıtlardan
 * (rekorlar ve son seferler) çıkarılabilen sayaçlar dolu başlar, hak edilmiş
 * başarımlar hemen verilir. Mevcut şard ve kayıtlara dokunulmaz; dönen `shards`
 * üstüne eklenir.
 */
export function createInitialState(meta: LegacyMeta | null, now: Date = new Date()): { state: ChallengeState; shards: number; achievements: AchievementDef[] } {
  let state = emptyChallengeState(now);
  if (meta) {
    const stats = state.stats;
    stats.bestEndless = num(meta.bestEndless);
    if (num(meta.bestBossRush) >= BOSS_RUSH_FLOORS.length) stats.bossRushWins = 1;
    let storyWins = 0;
    for (const r of meta.history ?? []) {
      const mode: GameModeId = isGameModeId(r.mode) ? r.mode : 'story';
      const floors = num(r.floors);
      const cls = isPlayerClass(r.playerClass) ? r.playerClass : null;
      if (mode !== 'bossrush' && floors >= STORY_FLOORS && cls && !stats.classesAtFloor10.includes(cls)) {
        stats.classesAtFloor10.push(cls);
      }
      if (r.outcome !== 'victory') continue;
      if (mode === 'story' || mode === 'daily') {
        // Eski kayıtlarda zorluk yok: Normal sayılır (meta-progression ile aynı kural).
        stats.clears[isDifficultyId(r.difficulty) ? r.difficulty : 'normal'] += 1;
        storyWins += 1;
      }
      if (mode !== 'endless') {
        // Hikâye ve Boss Koşusu zaferi beş boss'un da yenildiği anlamına gelir.
        for (const b of BOSS_TYPES) stats.bossKills[b] = (stats.bossKills[b] ?? 0) + 1;
      }
    }
    // Son yirmi kayıttan eski zaferler: en az bir Normal zafer say.
    if (storyWins === 0 && num(meta.victories) > 0 && stats.bossRushWins === 0 && stats.bestEndless <= STORY_FLOORS) {
      stats.clears.normal = 1;
      for (const b of BOSS_TYPES) stats.bossKills[b] = Math.max(1, stats.bossKills[b] ?? 0);
    }
  }
  const settled = settleAchievements(state);
  state = settled.state;
  let shards = settled.shards;
  const level = rankLevelForXp(state.xp);
  for (let l = 2; l <= level; l++) shards += levelUpShards(l);
  return { state, shards, achievements: settled.unlocked };
}
