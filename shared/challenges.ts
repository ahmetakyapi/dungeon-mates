// ==========================================
// Dungeon Mates — Günlük ve Haftalık Mücadeleler
//
// Tekrar oynamanın nedeni: her UTC günü üç küçük, her ISO haftası üç büyük hedef
// ve o haftanın tohumlu Haftalık Sefer'i. Kurallar veridir: yeni bir hedef
// `DAILY_POOL` ya da `WEEKLY_POOL`'a tek satır eklemektir.
//
// İlerleme yalnız sunucunun bildirdiği sayaçlardan hesaplanır (`RunSummary` /
// `RunProgress`, bkz. shared/run-stats.ts). İstemci bu dosyadaki saf
// fonksiyonlarla aynı sayıyı bulur ve yerelde saklar; hesap yok, tahmin yok.
// Co-op: takım sayaçları (öldürme, kat, boss, sandık…) odadaki herkese yazılır.
// ==========================================

import type { PlayerClass } from './classes';
import { CLASS_ORDER, CLASS_STATS } from './classes';
import type { DifficultyId } from './difficulty';
import { DIFFICULTIES, DIFFICULTY_ORDER } from './difficulty';
import type { GameModeId } from './modes';
import { GAME_MODES, WEEKLY_MUTATOR_COUNT, runDepth } from './modes';
import type { MonsterFamily } from './monsters';
import { MONSTER_FAMILIES, MONSTER_FAMILY_ORDER } from './monsters';
import type { FloorModifierId } from './floor-modifiers';
import type { BossKillFact, RunProgress, RunSummary } from './run-stats';
import { createRng, dailyKey, hashSeed, type Rng } from './rng';

export type ChallengeScope = 'daily' | 'weekly';

/** Bir hedefin saydığı şey. Her biri `METRICS` tablosunda tek satır. */
export type ChallengeMetric =
  | 'kills' | 'familyKills' | 'eliteKills' | 'championKills' | 'bossKills' | 'fastBossKills'
  | 'floorsCleared' | 'flawlessFloors' | 'chests' | 'arenas' | 'revives' | 'combos' | 'gold'
  | 'damage' | 'healing' | 'secondaryUses' | 'wins' | 'depth'
  | 'hordeWaves' | 'events' | 'goblins';

export type ChallengeReward = { shards: number; xp: number };

/** Sayılması için seferin sağlaması gereken koşullar; hepsi isteğe bağlı. */
export type ChallengeCondition = {
  modes?: readonly GameModeId[];
  minDifficulty?: DifficultyId;
  minParty?: number;
  /** `fastBossKills`: boss bu saniyenin altında yenilmeli. */
  bossUnderSec?: number;
  /** Lanetli Sefer: en az bu ısı. */
  minHeat?: number;
};

export type ChallengeDef = {
  id: string;
  scope: ChallengeScope;
  /** `{family}` ve `{class}` o dönemin tohumundan doldurulur. */
  title: string;
  description: string;
  metric: ChallengeMetric;
  target: number;
  /** `sum`: seferler toplanır. `best`: tek seferdeki en iyi değer. */
  agg: 'sum' | 'best';
  /** Aynı gruptan iki hedef aynı döneme düşmez. */
  group: string;
  /** Döneme göre dönen parametre. */
  param?: 'family' | 'class';
  when?: ChallengeCondition;
  reward: ChallengeReward;
};

/** Bir dönemin somut hedefi: parametreleri doldurulmuş tanım. */
export type ChallengeInstance = {
  id: string;
  def: ChallengeDef;
  scope: ChallengeScope;
  title: string;
  description: string;
  target: number;
  reward: ChallengeReward;
  family?: MonsterFamily;
  playerClass?: PlayerClass;
};

export const DAILY_CHALLENGE_COUNT = 3;
export const WEEKLY_CHALLENGE_COUNT = 3;

/** Hikâye biçimli modlar: on kat, sonunda Karanmir. */
const STORY_LIKE: readonly GameModeId[] = ['story', 'cursed', 'daily', 'weekly'];

const D = (shards: number, xp: number): ChallengeReward => ({ shards, xp });

export const DAILY_POOL: readonly ChallengeDef[] = [
  { id: 'd_family', scope: 'daily', group: 'kills', metric: 'familyKills', agg: 'sum', param: 'family', target: 25,
    title: '{family} Avı', description: '{family} ailesinden 25 canavar öldür', reward: D(5, 40) },
  { id: 'd_kills', scope: 'daily', group: 'kills', metric: 'kills', agg: 'sum', target: 60,
    title: 'Zindan Temizliği', description: 'Takımca 60 canavar öldür', reward: D(5, 40) },
  { id: 'd_elites', scope: 'daily', group: 'elite', metric: 'eliteKills', agg: 'sum', target: 5,
    title: 'Seçkin Avı', description: 'Takımca 5 elit canavar öldür', reward: D(6, 45) },
  { id: 'd_flawless', scope: 'daily', group: 'floor', metric: 'flawlessFloors', agg: 'sum', target: 1,
    title: 'Kimse Düşmeden', description: 'Bir katı kimse yere düşmeden tamamla', reward: D(6, 50) },
  { id: 'd_hard_floors', scope: 'daily', group: 'floor', metric: 'floorsCleared', agg: 'sum', target: 3,
    when: { minDifficulty: 'hard' },
    title: 'Zorlu Yol', description: `${DIFFICULTIES.hard.name} ya da üstü zorlukta 3 kat tamamla`, reward: D(7, 55) },
  { id: 'd_fast_boss', scope: 'daily', group: 'boss', metric: 'fastBossKills', agg: 'sum', target: 1,
    when: { bossUnderSec: 90 },
    title: 'Hızlı İnfaz', description: 'Bir boss\'u 90 saniyenin altında yen', reward: D(7, 55) },
  { id: 'd_boss', scope: 'daily', group: 'boss', metric: 'bossKills', agg: 'sum', target: 1,
    title: 'Boss Avı', description: 'Bir boss yen', reward: D(5, 45) },
  { id: 'd_secondary', scope: 'daily', group: 'skill', metric: 'secondaryUses', agg: 'sum', target: 15,
    title: 'İkinci Hamle', description: 'İkinci yeteneğini 15 kez kullan', reward: D(5, 40) },
  { id: 'd_damage', scope: 'daily', group: 'skill', metric: 'damage', agg: 'sum', target: 4000,
    title: 'Ağır El', description: 'Kendi elinle 4.000 hasar ver', reward: D(5, 40) },
  { id: 'd_combos', scope: 'daily', group: 'skill', metric: 'combos', agg: 'sum', target: 6,
    title: 'Tepkime Zinciri', description: 'Takımca 6 durum kombosu tetikle', reward: D(6, 45) },
  { id: 'd_revive', scope: 'daily', group: 'team', metric: 'revives', agg: 'sum', target: 2,
    title: 'Omuz Ver', description: 'Takımca 2 kez yoldaş canlandır', reward: D(6, 50) },
  { id: 'd_party', scope: 'daily', group: 'team', metric: 'floorsCleared', agg: 'sum', target: 2,
    when: { minParty: 2 },
    title: 'Yol Arkadaşı', description: 'En az iki kişilik takımla 2 kat tamamla', reward: D(6, 50) },
  { id: 'd_chests', scope: 'daily', group: 'loot', metric: 'chests', agg: 'sum', target: 4,
    title: 'Sandık Avcısı', description: 'Takımca 4 sandık aç', reward: D(5, 40) },
  { id: 'd_gold', scope: 'daily', group: 'loot', metric: 'gold', agg: 'sum', target: 250,
    title: 'Kese Dolsun', description: 'Takımca 250 altın topla', reward: D(5, 40) },
  { id: 'd_class', scope: 'daily', group: 'class', metric: 'floorsCleared', agg: 'sum', param: 'class', target: 2,
    title: '{class} Günü', description: '{class} olarak 2 kat tamamla', reward: D(6, 50) },
  { id: 'd_endless', scope: 'daily', group: 'mode', metric: 'depth', agg: 'best', target: 5,
    when: { modes: ['endless'] },
    title: 'Derine Dal', description: `${GAME_MODES.endless.name} modunda 5. derinliğe ulaş`, reward: D(7, 55) },
  { id: 'd_daily_run', scope: 'daily', group: 'mode', metric: 'floorsCleared', agg: 'sum', target: 3,
    when: { modes: ['daily'] },
    title: 'Günün Zindanı', description: `${GAME_MODES.daily.name} modunda 3 kat tamamla`, reward: D(7, 55) },
  { id: 'd_horde', scope: 'daily', group: 'mode', metric: 'hordeWaves', agg: 'best', target: 8,
    when: { modes: ['horde'] },
    title: 'Surları Tut', description: `${GAME_MODES.horde.name} modunda 8 dalga temizle`, reward: D(7, 55) },
  { id: 'd_rush', scope: 'daily', group: 'mode', metric: 'floorsCleared', agg: 'sum', target: 3,
    when: { modes: ['timerush'] },
    title: 'Saate Karşı', description: `${GAME_MODES.timerush.name} modunda 3 kat bitir`, reward: D(7, 55) },
  { id: 'd_cursed', scope: 'daily', group: 'mode', metric: 'floorsCleared', agg: 'sum', target: 3,
    when: { modes: ['cursed'], minHeat: 3 },
    title: 'Lanet Tadımı', description: `${GAME_MODES.cursed.name} modunda en az 3 ısıyla 3 kat tamamla`, reward: D(7, 55) },
  { id: 'd_goblin', scope: 'daily', group: 'event', metric: 'goblins', agg: 'sum', target: 1,
    title: 'Cüce Avı', description: 'Bir Hazine Cücesi yakala', reward: D(6, 50) },
  { id: 'd_events', scope: 'daily', group: 'event', metric: 'events', agg: 'sum', target: 2,
    title: 'Macera Peşinde', description: 'İki sefer olayını tamamla (sandık, sınav, cüce)', reward: D(6, 50) },
  { id: 'd_arena', scope: 'daily', group: 'room', metric: 'arenas', agg: 'sum', target: 1,
    title: 'Meydan Okuma', description: 'Bir Meydan odasının üç dalgasını da bitir', reward: D(6, 45) },
];

export const WEEKLY_POOL: readonly ChallengeDef[] = [
  { id: 'w_win_hard', scope: 'weekly', group: 'win', metric: 'wins', agg: 'sum', target: 1,
    when: { minDifficulty: 'hard', modes: STORY_LIKE },
    title: 'Zorlu Zafer', description: `${DIFFICULTIES.hard.name} ya da üstü zorlukta bir seferi zaferle bitir`, reward: D(35, 240) },
  { id: 'w_party_win', scope: 'weekly', group: 'win', metric: 'wins', agg: 'sum', target: 1,
    when: { minParty: 3 },
    title: 'Tam Kadro', description: 'En az üç kişilik takımla bir sefer kazan', reward: D(35, 240) },
  { id: 'w_rush', scope: 'weekly', group: 'win', metric: 'wins', agg: 'sum', target: 1,
    when: { modes: ['timerush'] },
    title: 'Saati Yen', description: `${GAME_MODES.timerush.name} modunu süre bitmeden tamamla`, reward: D(35, 240) },
  { id: 'w_heat', scope: 'weekly', group: 'win', metric: 'wins', agg: 'sum', target: 1,
    when: { modes: ['cursed'], minHeat: 6 },
    title: 'Ateşten Geçen', description: `${GAME_MODES.cursed.name} modunu en az 6 ısıyla kazan`, reward: D(40, 280) },
  { id: 'w_horde', scope: 'weekly', group: 'depth', metric: 'hordeWaves', agg: 'best', target: 15,
    when: { modes: ['horde'] },
    title: 'Yıkılmaz Sur', description: `${GAME_MODES.horde.name} modunda 15 dalga temizle`, reward: D(35, 240) },
  { id: 'w_events', scope: 'weekly', group: 'event', metric: 'events', agg: 'sum', target: 8,
    title: 'Olay Avcısı', description: 'Sekiz sefer olayını tamamla', reward: D(25, 180) },
  { id: 'w_kills', scope: 'weekly', group: 'kills', metric: 'kills', agg: 'sum', target: 400,
    title: 'Büyük Temizlik', description: 'Takımca 400 canavar öldür', reward: D(25, 180) },
  { id: 'w_family', scope: 'weekly', group: 'kills', metric: 'familyKills', agg: 'sum', param: 'family', target: 150,
    title: '{family} Kıyımı', description: '{family} ailesinden 150 canavar öldür', reward: D(25, 180) },
  { id: 'w_bosses', scope: 'weekly', group: 'boss', metric: 'bossKills', agg: 'sum', target: 8,
    title: 'Sekiz Taç', description: 'Takımca 8 boss yen', reward: D(30, 200) },
  { id: 'w_bossrush', scope: 'weekly', group: 'boss', metric: 'bossKills', agg: 'sum', target: 5,
    when: { modes: ['bossrush'] },
    title: 'Arena Haftası', description: `${GAME_MODES.bossrush.name} modunda 5 boss yen`, reward: D(30, 200) },
  { id: 'w_endless', scope: 'weekly', group: 'depth', metric: 'depth', agg: 'best', target: 14,
    when: { modes: ['endless'] },
    title: 'Dipsiz Kuyu', description: `${GAME_MODES.endless.name} modunda 14. derinliğe ulaş`, reward: D(35, 240) },
  { id: 'w_class_depth', scope: 'weekly', group: 'depth', metric: 'depth', agg: 'best', param: 'class', target: 8,
    when: { modes: STORY_LIKE },
    title: '{class} Ustalığı', description: '{class} olarak 8. kata ulaş', reward: D(30, 200) },
  { id: 'w_flawless', scope: 'weekly', group: 'floor', metric: 'flawlessFloors', agg: 'sum', target: 6,
    title: 'Kusursuz Hafta', description: 'Altı katı kimse yere düşmeden tamamla', reward: D(30, 200) },
  { id: 'w_revives', scope: 'weekly', group: 'team', metric: 'revives', agg: 'sum', target: 8,
    title: 'Can Yoldaşı', description: 'Takımca 8 kez yoldaş canlandır', reward: D(25, 180) },
  { id: 'w_damage', scope: 'weekly', group: 'skill', metric: 'damage', agg: 'sum', target: 40000,
    title: 'Yıkım Haftası', description: 'Kendi elinle 40.000 hasar ver', reward: D(25, 180) },
  { id: 'w_secondary', scope: 'weekly', group: 'skill', metric: 'secondaryUses', agg: 'sum', target: 100,
    title: 'Usta Eli', description: 'İkinci yeteneğini 100 kez kullan', reward: D(25, 180) },
];

/** Her hafta listede sabit duran dördüncü hedef: o haftanın Haftalık Sefer'i. */
export const WEEKLY_RUN_CHALLENGE: ChallengeDef = {
  id: 'w_weekly_run', scope: 'weekly', group: 'weekly_run', metric: 'depth', agg: 'best', target: 6,
  when: { modes: ['weekly'] },
  title: 'Haftanın Seferi', description: `${GAME_MODES.weekly.name} modunda 6. kata ulaş`, reward: D(30, 220),
};

// ---------- Dönem anahtarları (hepsi UTC) ----------

const DAY_MS = 86_400_000;

/** "2026-12-05" → o günün UTC gece yarısı (ms). Bozuk anahtar NaN verir. */
export function dayKeyToMs(key: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!m) return NaN;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

/** İki gün anahtarı arasındaki gün farkı (b - a). */
export function daysBetween(a: string, b: string): number {
  return Math.round((dayKeyToMs(b) - dayKeyToMs(a)) / DAY_MS);
}

/**
 * ISO 8601 hafta anahtarı, UTC: "2026-W49". Hafta pazartesi başlar; yılın ilk
 * haftası, o yılın ilk perşembesini içeren haftadır (29 Aralık 2025 → 2026-W01).
 */
export function isoWeekKey(date: Date = new Date()): string {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const weekday = d.getUTCDay() || 7; // pazartesi 1 … pazar 7
  d.setUTCDate(d.getUTCDate() + 4 - weekday); // o haftanın perşembesi
  const yearStart = Date.UTC(d.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((d.getTime() - yearStart) / DAY_MS + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/** Bir sonraki UTC gece yarısına kalan süre (ms). */
export function msUntilDailyReset(now: Date = new Date()): number {
  const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
  return next - now.getTime();
}

/** Bir sonraki pazartesi 00:00 UTC'ye kalan süre (ms). */
export function msUntilWeeklyReset(now: Date = new Date()): number {
  const weekday = now.getUTCDay() || 7;
  const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + (8 - weekday));
  return next - now.getTime();
}

/** "3 sa 12 dk", "2 gün 5 sa", "8 dk" — geri sayım etiketi. */
export function formatCountdown(ms: number): string {
  const totalMin = Math.max(0, Math.ceil(ms / 60_000));
  const days = Math.floor(totalMin / 1440);
  const hours = Math.floor((totalMin % 1440) / 60);
  const mins = totalMin % 60;
  if (days > 0) return `${days} gün ${hours} sa`;
  if (hours > 0) return `${hours} sa ${mins} dk`;
  return `${mins} dk`;
}

// ---------- Tohumlu seçim ----------

function shuffled<T>(items: readonly T[], rng: Rng): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = out[i]; out[i] = out[j]; out[j] = tmp;
  }
  return out;
}

function instantiate(def: ChallengeDef, periodKey: string): ChallengeInstance {
  // Parametre tanımın kendi tohumundan gelir: sıra değişse de aynı kalır.
  const rng = createRng(hashSeed(`dungeon-mates:challenge-param:${periodKey}:${def.id}`));
  let family: MonsterFamily | undefined;
  let playerClass: PlayerClass | undefined;
  let title = def.title;
  let description = def.description;
  if (def.param === 'family') {
    family = MONSTER_FAMILY_ORDER[Math.floor(rng() * MONSTER_FAMILY_ORDER.length)];
    const name = MONSTER_FAMILIES[family].name;
    title = title.split('{family}').join(name);
    description = description.split('{family}').join(name);
  } else if (def.param === 'class') {
    playerClass = CLASS_ORDER[Math.floor(rng() * CLASS_ORDER.length)];
    const name = CLASS_STATS[playerClass].label;
    title = title.split('{class}').join(name);
    description = description.split('{class}').join(name);
  }
  return { id: def.id, def, scope: def.scope, title, description, target: def.target, reward: def.reward, family, playerClass };
}

/**
 * Havuzun o döneme ait sırası: tohumla karıştırılır, sonra her grup ilk kez
 * göründüğü yerde kalır, tekrarları sona atılır. İlk N hedef hep farklı gruptan
 * olur; "değiştir" bir sonrakini alır.
 */
function orderedPool(pool: readonly ChallengeDef[], seed: string): ChallengeDef[] {
  const order = shuffled(pool, createRng(hashSeed(seed)));
  const first: ChallengeDef[] = [];
  const rest: ChallengeDef[] = [];
  const seen = new Set<string>();
  for (const def of order) {
    if (seen.has(def.group)) rest.push(def);
    else { seen.add(def.group); first.push(def); }
  }
  return first.concat(rest);
}

/**
 * Bir dönemin hedefleri. `swapSlot` verilirse o sıradaki hedef, sıradaki yedekle
 * değişir (dönem başına bir kez; bkz. progression.ts → `swapChallenge`).
 */
function pick(pool: readonly ChallengeDef[], count: number, scope: ChallengeScope, periodKey: string, swapSlot: number | null): ChallengeInstance[] {
  const order = orderedPool(pool, `dungeon-mates:${scope}-challenges:${periodKey}`);
  const chosen = order.slice(0, count);
  if (swapSlot !== null && swapSlot >= 0 && swapSlot < chosen.length && order.length > count) {
    chosen[swapSlot] = order[count];
  }
  return chosen.map((def) => instantiate(def, periodKey));
}

/** O UTC gününün üç günlük mücadelesi. Aynı gün herkes için aynı. */
export function dailyChallenges(dayKey: string = dailyKey(), swapSlot: number | null = null): ChallengeInstance[] {
  return pick(DAILY_POOL, DAILY_CHALLENGE_COUNT, 'daily', dayKey, swapSlot);
}

/** O ISO haftasının üç haftalık mücadelesi ve sonda sabit Haftanın Seferi. */
export function weeklyChallenges(weekKey: string = isoWeekKey(), swapSlot: number | null = null): ChallengeInstance[] {
  const list = pick(WEEKLY_POOL, WEEKLY_CHALLENGE_COUNT, 'weekly', weekKey, swapSlot);
  list.push(instantiate(WEEKLY_RUN_CHALLENGE, weekKey));
  return list;
}

// ---------- Haftalık Sefer ----------

/** Haftalık Sefer'in mutatör havuzu: beş yeni mutatör ve dört takas. */
export const WEEKLY_MUTATOR_POOL: readonly FloorModifierId[] = [
  'glass_ball', 'famine', 'short_fuse', 'bounty', 'elite_tide',
  'swarm', 'frenzy', 'brittle_foes', 'haste_monsters',
];

/** Haritanın tohumu: o hafta her oda aynı zindanı yürür. */
export function weeklySeed(weekKey: string = isoWeekKey()): number {
  return hashSeed(`dungeon-mates:weekly:${weekKey}`);
}

/** O haftanın sabit üç mutatörü. */
export function weeklyMutators(weekKey: string = isoWeekKey()): FloorModifierId[] {
  const rng = createRng(hashSeed(`dungeon-mates:weekly-mutators:${weekKey}`));
  return shuffled(WEEKLY_MUTATOR_POOL, rng).slice(0, WEEKLY_MUTATOR_COUNT);
}

// ---------- Sunucu sayaçlarından ilerleme ----------

/** Hem bitmiş özet hem ara özet: `outcome` yoksa sefer sürüyor demektir. */
export type RunFactsSource = RunProgress & { outcome?: RunSummary['outcome'] };

/** Bir oyuncunun gözünden bir seferin sayaçları. */
export type ChallengeFacts = {
  outcome: 'victory' | 'defeat' | 'ongoing';
  mode: GameModeId;
  difficulty: DifficultyId;
  /** Skor derinliği (`runDepth`): kat, Boss Koşusu'nda aşama. */
  depth: number;
  partySize: number;
  playerClass: PlayerClass;
  // Takım sayaçları — odadaki herkese yazılır.
  kills: number;
  eliteKills: number;
  familyKills: Record<MonsterFamily, number>;
  championKills: number;
  bossKills: readonly BossKillFact[];
  floorsCleared: number;
  flawlessFloors: number;
  chests: number;
  arenas: number;
  revives: number;
  combos: number;
  gold: number;
  downs: number;
  // Kişisel sayaçlar.
  damage: number;
  healing: number;
  secondaryUses: number;
  // Mod ve olay sayaçları (takım).
  hordeWaves: number;
  events: number;
  goblins: number;
  heat: number;
};

/** Özetten bu oyuncunun sayaçları; oyuncu özetin içinde yoksa null. */
export function factsFor(run: RunFactsSource, playerId: string): ChallengeFacts | null {
  const me = run.players.find((p) => p.playerId === playerId);
  if (!me) return null;
  let kills = 0; let eliteKills = 0; let revives = 0; let combos = 0; let gold = 0;
  for (const p of run.players) {
    kills += p.kills; eliteKills += p.eliteKills; revives += p.revives;
    combos += p.combosTriggered; gold += p.goldCollected;
  }
  return {
    outcome: run.outcome ?? 'ongoing',
    mode: run.mode,
    difficulty: run.difficulty,
    depth: runDepth(run.mode, run.floor),
    partySize: run.party.partySize,
    playerClass: me.playerClass,
    kills, eliteKills, revives, combos, gold,
    familyKills: run.party.killsByFamily,
    championKills: run.party.championKills,
    bossKills: run.party.bossKills,
    floorsCleared: run.party.floorsCleared,
    flawlessFloors: run.party.flawlessFloors,
    chests: run.party.chestsOpened,
    arenas: run.party.arenasCleared,
    downs: run.party.downs,
    damage: me.damageDealt,
    healing: me.healingDone,
    secondaryUses: me.secondaryUses ?? 0,
    hordeWaves: run.party.hordeWaves ?? 0,
    events: run.party.eventsCompleted ?? 0,
    goblins: run.party.goblinsCaught ?? 0,
    heat: run.party.heat ?? 0,
  };
}

const METRICS: Record<ChallengeMetric, (f: ChallengeFacts, c: ChallengeInstance) => number> = {
  kills: (f) => f.kills,
  familyKills: (f, c) => (c.family ? f.familyKills[c.family] ?? 0 : 0),
  eliteKills: (f) => f.eliteKills,
  championKills: (f) => f.championKills,
  bossKills: (f) => f.bossKills.length,
  fastBossKills: (f, c) => {
    const limit = c.def.when?.bossUnderSec ?? Infinity;
    let n = 0;
    for (const b of f.bossKills) if (b.seconds < limit) n++;
    return n;
  },
  floorsCleared: (f) => f.floorsCleared,
  flawlessFloors: (f) => f.flawlessFloors,
  chests: (f) => f.chests,
  arenas: (f) => f.arenas,
  revives: (f) => f.revives,
  combos: (f) => f.combos,
  gold: (f) => f.gold,
  damage: (f) => f.damage,
  healing: (f) => f.healing,
  secondaryUses: (f) => f.secondaryUses,
  wins: (f) => (f.outcome === 'victory' ? 1 : 0),
  depth: (f) => f.depth,
  hordeWaves: (f) => f.hordeWaves,
  events: (f) => f.events,
  goblins: (f) => f.goblins,
};

/** Bu sefer bu hedefe sayılabilir mi (mod, zorluk, takım, sınıf)? */
export function challengeApplies(c: ChallengeInstance, f: ChallengeFacts): boolean {
  const w = c.def.when;
  if (w?.modes && !w.modes.includes(f.mode)) return false;
  if (w?.minDifficulty && DIFFICULTY_ORDER.indexOf(f.difficulty) < DIFFICULTY_ORDER.indexOf(w.minDifficulty)) return false;
  if (w?.minParty && f.partySize < w.minParty) return false;
  if (w?.minHeat && f.heat < w.minHeat) return false;
  if (c.playerClass && f.playerClass !== c.playerClass) return false;
  return true;
}

/** Bu seferin hedefe kattığı değer (koşul sağlanmıyorsa 0). */
export function challengeGain(c: ChallengeInstance, f: ChallengeFacts): number {
  if (!challengeApplies(c, f)) return 0;
  return Math.max(0, Math.floor(METRICS[c.def.metric](f, c)));
}

/** Kayıtlı ilerlemeye bir seferin katkısı eklenince çıkan değer (hedefte kesilir). */
export function progressAfter(c: ChallengeInstance, stored: number, f: ChallengeFacts): number {
  const gain = challengeGain(c, f);
  const next = c.def.agg === 'sum' ? stored + gain : Math.max(stored, gain);
  return Math.min(c.target, next);
}
