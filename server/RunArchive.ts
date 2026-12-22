// ==========================================
// Dungeon Mates — Sefer Arşivi (liderlik tablosu kaynağı)
//
// Biten seferlerin özeti bellekte kısa süre tutulur (en çok ~2 saat, sınırlı
// sayıda). Next'in `/api/runs` yolu özeti istemciden değil buradan,
// `GET /runs/:runId` ile okur: istemci yalnız kimliği iletir, sayılar sunucunun.
// Ortak sır gerekmez; kimlik tahmin edilemez ve özet zaten o odadakilere gitti.
// ==========================================

import type { RunSummary } from '../shared/types';
import { isRunId } from '../shared/types';

const TTL_MS = 2 * 60 * 60 * 1000;
const MAX_RUNS = 600;

const archive = new Map<string, { at: number; summary: RunSummary }>();

function prune(now: number): void {
  for (const [id, entry] of archive) {
    if (now - entry.at > TTL_MS || archive.size > MAX_RUNS) archive.delete(id);
    else break; // Map ekleme sırasını korur: ilk taze kayıttan sonrası da tazedir
  }
}

export function archiveRun(summary: RunSummary): void {
  if (!isRunId(summary.runId)) return;
  const now = Date.now();
  archive.set(summary.runId, { at: now, summary });
  prune(now);
}

export function getArchivedRun(runId: string): RunSummary | undefined {
  prune(Date.now());
  return archive.get(runId)?.summary;
}

/** Ortam değişkenleriyle açılan geliştirme yardımcıları (yalnız üretim dışında çalışırlar). */
const DEV_AID_VARS = [
  'DM_START_FLOOR', 'DM_MODE', 'DM_LAYOUT', 'DM_WEAPON_DROPS', 'DM_SPAWN', 'DM_GOD', 'DM_RELICS',
  'DM_BUILD_OFFER', 'DM_ROOM', 'DM_PATH', 'DM_MEMORY', 'DM_LEVEL', 'DM_HORDE_WAVE', 'DM_TEAM_VOTE', 'DM_BOSS_ROOM', 'DM_BOSS_HP', 'DM_ROOM_START',
] as const;

/**
 * Bu süreçte biten seferler sıralamaya girer mi? Üretimde yardımcılar zaten
 * kapalı, her sefer sayılır. Geliştirmede herhangi biri açıksa sayılmaz;
 * `DM_RANK_DEV=1` uçtan uca deneme için bunu (yalnız üretim dışında) aşar.
 */
export function runsAreRanked(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.NODE_ENV === 'production') return true;
  if (env.DM_RANK_DEV === '1') return true;
  return !DEV_AID_VARS.some((k) => {
    const v = env[k];
    return v !== undefined && v !== '' && v !== '0';
  });
}
