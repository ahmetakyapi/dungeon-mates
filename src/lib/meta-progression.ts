// ==========================================
// Dungeon Mates — Meta Progression
//
// Tarayıcı formatında bir run 15-20 dakika. Tekrar oynatan şey run içi ilerleme
// değil, run'lar arası kalıcı ilerleme: her denemede bir sonrakini biraz
// kolaylaştıran kalıcı açılımlar.
//
// Tamamen client tarafında ve localStorage'da tutulur — server otoritesi oyun içi
// simülasyona ait, meta ilerleme oyuncunun kendi cihazına ait.
// ==========================================

import type { PlayerClass, DifficultyId, GameModeId } from '../../shared/types';
import { DIFFICULTIES, isDifficultyId, isGameModeId, bossRushStage, STORY_FLOORS } from '../../shared/types';

const STORAGE_KEY = 'dungeon-mates-meta-v1';

export type RunRecord = {
  /** Unix ms */
  at: number;
  outcome: 'victory' | 'defeat';
  playerClass: PlayerClass;
  floors: number;
  kills: number;
  damage: number;
  gold: number;
  level: number;
  /** Saniye */
  time: number;
  /** Zorluk kademesi. Eski kayıtlarda yok — Normal sayılır. */
  difficulty?: DifficultyId;
  /** Oyun modu. Eski kayıtlarda yok — Sefer sayılır. */
  mode?: GameModeId;
  /** Günlük Sefer: zindanın tohumlandığı UTC günü ("2026-12-05"). */
  dailySeed?: string;
};

/** Günlük Sefer'in o günkü en iyi sonucu. */
export type DailyResult = {
  outcome: 'victory' | 'defeat';
  floors: number;
  /** Saniye */
  time: number;
  playerClass: PlayerClass;
};

/** Yerelde tutulan günlük sonuç sayısı. */
const DAILY_HISTORY_DAYS = 30;

export type MetaUpgradeId =
  | 'vitality'
  | 'might'
  | 'fortune'
  | 'swiftness'
  | 'insight'
  // İkinci kademe — mücadele ödülleriyle haftalar boyunca biriktirilecek hedefler.
  | 'reserve'
  | 'bulwark'
  | 'provisions'
  | 'mender'
  | 'keen'
  | 'resolve';

export type MetaUpgradeDef = {
  id: MetaUpgradeId;
  name: string;
  description: string;
  emoji: string;
  maxRank: number;
  /** Her rank için maliyet (kadim altın). */
  costPerRank: number;
  /** 2: ikinci kademe (pahalı, uzun vadeli). Yoksa birinci kademe. */
  tier?: 2;
};

export const META_UPGRADES: Record<MetaUpgradeId, MetaUpgradeDef> = {
  vitality: {
    id: 'vitality',
    name: 'Dayanıklılık',
    description: 'Her derece +8 başlangıç canı',
    emoji: '❤️',
    maxRank: 5,
    costPerRank: 3,
  },
  might: {
    id: 'might',
    name: 'Kudret',
    description: 'Her derece +2 başlangıç saldırısı',
    emoji: '⚔️',
    maxRank: 5,
    costPerRank: 4,
  },
  fortune: {
    id: 'fortune',
    name: 'Talih',
    description: 'Her derece +%10 altın kazancı',
    emoji: '💰',
    maxRank: 3,
    costPerRank: 5,
  },
  swiftness: {
    id: 'swiftness',
    name: 'Çeviklik',
    description: 'Her derece -%8 takla bekleme süresi',
    emoji: '💨',
    maxRank: 3,
    costPerRank: 5,
  },
  insight: {
    id: 'insight',
    name: 'Sezgi',
    description: 'Her derece +%8 XP kazancı',
    emoji: '✨',
    maxRank: 4,
    costPerRank: 4,
  },
  reserve: {
    id: 'reserve', tier: 2,
    name: 'Mana Kaynağı',
    description: 'Her derece +6 başlangıç manası',
    emoji: '🔷',
    maxRank: 5,
    costPerRank: 6,
  },
  bulwark: {
    id: 'bulwark', tier: 2,
    name: 'Zırh Ustalığı',
    description: 'Her derece +1 başlangıç savunması',
    emoji: '🛡️',
    maxRank: 4,
    costPerRank: 10,
  },
  provisions: {
    id: 'provisions', tier: 2,
    name: 'Erzak',
    description: 'Her derece sefere +20 altınla başlarsın',
    emoji: '🎒',
    maxRank: 4,
    costPerRank: 7,
  },
  mender: {
    id: 'mender', tier: 2,
    name: 'Şifa Bilgisi',
    description: 'Her derece yerden alınan iksirleri %10 güçlendirir',
    emoji: '🧪',
    maxRank: 3,
    costPerRank: 10,
  },
  keen: {
    id: 'keen', tier: 2,
    name: 'Keskin Göz',
    description: 'Her derece +%2 kritik şansı',
    emoji: '🎯',
    maxRank: 4,
    costPerRank: 9,
  },
  resolve: {
    id: 'resolve', tier: 2,
    name: 'Küllerden',
    description: 'Her derece kaldırıldığında +%5 can',
    emoji: '🔥',
    maxRank: 3,
    costPerRank: 12,
  },
} as const;

export type MetaState = {
  /** Harcanabilir meta para. */
  shards: number;
  /** Bugüne kadar kazanılan toplam kadim altın (istatistik). */
  lifetimeShards: number;
  upgrades: Partial<Record<MetaUpgradeId, number>>;
  /** En iyi run'lar, en yeniden eskiye, en fazla 20 kayıt. */
  history: RunRecord[];
  /** Sefer ve Günlük Sefer'de ulaşılan en derin kat (1-10). */
  bestFloor: number;
  totalRuns: number;
  victories: number;
  /** Sonsuz Derinlik rekoru: ulaşılan en derin kat. */
  bestEndless: number;
  /** Boss Koşusu rekoru: yenilen boss sayısı (0-5). */
  bestBossRush: number;
  /** Günlük Sefer sonuçları, gün anahtarıyla; her gün için en iyisi. */
  daily: Record<string, DailyResult>;
};

const EMPTY: MetaState = {
  shards: 0,
  lifetimeShards: 0,
  upgrades: {},
  history: [],
  bestFloor: 0,
  totalRuns: 0,
  victories: 0,
  bestEndless: 0,
  bestBossRush: 0,
  daily: {},
};

export function loadMeta(): MetaState {
  if (typeof window === 'undefined') return { ...EMPTY };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...EMPTY };
    const parsed = JSON.parse(raw) as Partial<MetaState>;
    return {
      ...EMPTY,
      ...parsed,
      upgrades: { ...parsed.upgrades },
      history: Array.isArray(parsed.history) ? parsed.history : [],
      daily: parsed.daily && typeof parsed.daily === 'object' ? { ...parsed.daily } : {},
    };
  } catch {
    // Corrupt or unavailable storage should never block play.
    return { ...EMPTY };
  }
}

export function saveMeta(state: MetaState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Private mode / quota — meta progression is a nicety, not a requirement.
  }
}

/**
 * Shards earned from a finished run. Deliberately rewards depth over kill count so
 * pushing further is always worth more than farming an early floor.
 */
export function shardsForRun(record: Pick<RunRecord, 'floors' | 'outcome' | 'level' | 'difficulty' | 'mode'>): number {
  const mode = isGameModeId(record.mode) ? record.mode : 'story';
  // Depth pays 2 per floor through the story's ten; Sonsuz Derinlik pays 1 per
  // floor after that, and Boss Koşusu pays 4 per boss beaten (its "floors" are
  // the bosses' own floor numbers, not a distance travelled).
  const depth = mode === 'bossrush'
    ? bossesBeaten(record) * 4
    : Math.max(0, Math.min(STORY_FLOORS, record.floors) - 1) * 2 + Math.max(0, record.floors - STORY_FLOORS);
  const levelBonus = Math.floor(record.level / 2);
  const victoryBonus = record.outcome === 'victory' ? 15 : 0;
  // Higher tiers pay more (shared/difficulty.ts → shardMult). A stored value
  // that is not a known tier counts as Normal.
  const mult = isDifficultyId(record.difficulty) ? DIFFICULTIES[record.difficulty].shardMult : 1;
  return Math.round((depth + levelBonus + victoryBonus) * mult);
}

/** Boss Koşusu: bu kayıtta kaç boss yenildi (zaferde hepsi, yenilgide bir eksiği). */
export function bossesBeaten(record: Pick<RunRecord, 'floors' | 'outcome'>): number {
  const stage = Math.max(1, bossRushStage(record.floors));
  return record.outcome === 'victory' ? stage : stage - 1;
}

/** İki günlük sonuçtan iyisi: önce zafer, sonra derinlik, sonra süre. */
function betterDaily(a: DailyResult | undefined, b: DailyResult): DailyResult {
  if (!a) return b;
  if (a.outcome !== b.outcome) return a.outcome === 'victory' ? a : b;
  if (a.floors !== b.floors) return a.floors > b.floors ? a : b;
  return a.time <= b.time ? a : b;
}

export function recordRun(state: MetaState, record: RunRecord): MetaState {
  const earned = shardsForRun(record);
  const mode = isGameModeId(record.mode) ? record.mode : 'story';
  let daily = state.daily;
  if (mode === 'daily' && record.dailySeed) {
    daily = { ...state.daily };
    daily[record.dailySeed] = betterDaily(daily[record.dailySeed], {
      outcome: record.outcome, floors: record.floors, time: record.time, playerClass: record.playerClass,
    });
    // Tarih anahtarları sözlük sırasıyla zaman sırasındadır; en eskileri at.
    const keys = Object.keys(daily).sort();
    for (let i = 0; i < keys.length - DAILY_HISTORY_DAYS; i++) delete daily[keys[i]];
  }
  return {
    ...state,
    shards: state.shards + earned,
    lifetimeShards: state.lifetimeShards + earned,
    history: [record, ...state.history].slice(0, 20),
    // Boss Koşusu'nun kat numaraları derinlik değil; "en iyi kat"a sayılmaz.
    bestFloor: mode === 'bossrush' ? state.bestFloor : Math.max(state.bestFloor, Math.min(STORY_FLOORS, record.floors)),
    bestEndless: mode === 'endless' ? Math.max(state.bestEndless, record.floors) : state.bestEndless,
    bestBossRush: mode === 'bossrush' ? Math.max(state.bestBossRush, bossesBeaten(record)) : state.bestBossRush,
    daily,
    totalRuns: state.totalRuns + 1,
    victories: state.victories + (record.outcome === 'victory' ? 1 : 0),
  };
}

export function rankOf(state: MetaState, id: MetaUpgradeId): number {
  return state.upgrades[id] ?? 0;
}

export function upgradeCost(state: MetaState, id: MetaUpgradeId): number {
  const def = META_UPGRADES[id];
  return def.costPerRank * (rankOf(state, id) + 1);
}

export function canAfford(state: MetaState, id: MetaUpgradeId): boolean {
  const def = META_UPGRADES[id];
  return rankOf(state, id) < def.maxRank && state.shards >= upgradeCost(state, id);
}

export function buyUpgrade(state: MetaState, id: MetaUpgradeId): MetaState {
  if (!canAfford(state, id)) return state;
  const cost = upgradeCost(state, id);
  return {
    ...state,
    shards: state.shards - cost,
    upgrades: { ...state.upgrades, [id]: rankOf(state, id) + 1 },
  };
}

/** Bonuses to hand to the server at run start. */
export type MetaBonuses = {
  maxHp: number;
  attack: number;
  goldMult: number;
  dodgeCdrMult: number;
  xpMult: number;
  maxMana: number;
  defense: number;
  startGold: number;
  potionMult: number;
  critChance: number;
  reviveHpBonus: number;
};

export function metaBonuses(state: MetaState): MetaBonuses {
  return {
    maxHp: rankOf(state, 'vitality') * 8,
    attack: rankOf(state, 'might') * 2,
    goldMult: 1 + rankOf(state, 'fortune') * 0.1,
    dodgeCdrMult: 1 - rankOf(state, 'swiftness') * 0.08,
    xpMult: 1 + rankOf(state, 'insight') * 0.08,
    maxMana: rankOf(state, 'reserve') * 6,
    defense: rankOf(state, 'bulwark'),
    startGold: rankOf(state, 'provisions') * 20,
    potionMult: 1 + rankOf(state, 'mender') * 0.1,
    critChance: rankOf(state, 'keen') * 0.02,
    reviveHpBonus: rankOf(state, 'resolve') * 0.05,
  };
}

/**
 * Sefer dışı kazanç (mücadele, başarım, rütbe ödülü): kadim altını ekler, başka hiçbir
 * kayda dokunmaz.
 */
export function grantShards(state: MetaState, amount: number): MetaState {
  const n = Math.max(0, Math.floor(amount));
  if (n === 0) return state;
  return { ...state, shards: state.shards + n, lifetimeShards: state.lifetimeShards + n };
}
