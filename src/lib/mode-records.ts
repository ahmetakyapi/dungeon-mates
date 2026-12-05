/**
 * Moda özel kişisel rekorlar (yerel): Kuşatma'nın en çok dalgası, Hız Koşusu'nun
 * en iyi süresi ve o koşunun ara zamanları (canlı karşılaştırma için).
 *
 * Sunucu sayıları verir (`RunSummary.modeResult`); burada yalnız saklanır. Bir
 * sefer `runId` ile bir kez işlenir.
 */
import type { RunSummary } from '../../shared/types';

const KEY = 'dungeon-mates-mode-records-v1';
const RUNS_KEPT = 30;

export type ModeRecords = {
  hordeBestWaves: number;
  hordeBestTimeSec: number;
  /** En iyi tamamlanmış Hız Koşusu (ms); hiç yoksa 0. */
  rushBestMs: number;
  /** O koşunun birikimli ara zamanları (ms). */
  rushBestSplits: number[];
  /** Her katın tek başına en iyi süresi (ms), "altın ara zaman". */
  rushBestSegments: number[];
  appliedRuns: string[];
};

export function emptyModeRecords(): ModeRecords {
  return { hordeBestWaves: 0, hordeBestTimeSec: 0, rushBestMs: 0, rushBestSplits: [], rushBestSegments: [], appliedRuns: [] };
}

const nums = (v: unknown): number[] => (Array.isArray(v) ? v.filter((n): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0) : []);
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0);

export function loadModeRecords(): ModeRecords {
  if (typeof window === 'undefined') return emptyModeRecords();
  try {
    const raw = JSON.parse(window.localStorage.getItem(KEY) ?? 'null') as Record<string, unknown> | null;
    if (!raw || typeof raw !== 'object') return emptyModeRecords();
    return {
      hordeBestWaves: num(raw.hordeBestWaves),
      hordeBestTimeSec: num(raw.hordeBestTimeSec),
      rushBestMs: num(raw.rushBestMs),
      rushBestSplits: nums(raw.rushBestSplits),
      rushBestSegments: nums(raw.rushBestSegments),
      appliedRuns: Array.isArray(raw.appliedRuns) ? raw.appliedRuns.filter((s): s is string => typeof s === 'string').slice(-RUNS_KEPT) : [],
    };
  } catch {
    return emptyModeRecords();
  }
}

export function saveModeRecords(records: ModeRecords): void {
  if (typeof window === 'undefined') return;
  try { window.localStorage.setItem(KEY, JSON.stringify(records)); } catch { /* dolu ya da kapalı depo */ }
}

export type ModeRecordOutcome = {
  /** İşlenmeden önceki rekorlar: karşılaştırma bunlara göre. */
  before: ModeRecords;
  after: ModeRecords;
  newBest: boolean;
};

/** Saf: özetin rekorlara etkisi. Aynı `runId` ikinci kez gelirse değişiklik yok. */
export function applyModeResult(records: ModeRecords, summary: RunSummary): ModeRecordOutcome {
  const before = records;
  const r = summary.modeResult;
  if (!r || !summary.runId || records.appliedRuns.includes(summary.runId)) return { before, after: records, newBest: false };
  const after: ModeRecords = { ...records, appliedRuns: records.appliedRuns.concat(summary.runId).slice(-RUNS_KEPT) };
  let newBest = false;
  if (r.kind === 'horde') {
    if (r.wavesCleared > records.hordeBestWaves || (r.wavesCleared === records.hordeBestWaves && r.wavesCleared > 0 && r.timeSec < records.hordeBestTimeSec)) {
      after.hordeBestWaves = r.wavesCleared;
      after.hordeBestTimeSec = r.timeSec;
      newBest = r.wavesCleared > 0;
    }
  } else if (r.kind === 'timerush') {
    // Altın ara zamanlar her koşudan güncellenir, rekor yalnız biten koşudan.
    const segments = r.splitsMs.map((s, i) => s - (i > 0 ? r.splitsMs[i - 1] : 0));
    after.rushBestSegments = segments.map((s, i) => (records.rushBestSegments[i] ? Math.min(records.rushBestSegments[i], s) : s));
    for (let i = segments.length; i < records.rushBestSegments.length; i++) after.rushBestSegments[i] = records.rushBestSegments[i];
    if (summary.outcome === 'victory' && !r.timedOut && (records.rushBestMs === 0 || r.timeMs < records.rushBestMs)) {
      after.rushBestMs = r.timeMs;
      after.rushBestSplits = r.splitsMs.slice();
      newBest = true;
    }
  }
  return { before, after, newBest };
}
