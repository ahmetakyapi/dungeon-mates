// ==========================================
// Dungeon Mates — Liderlik Tablosu (saf kurallar)
//
// Sunucu, Next API yolu ve denetim betiği aynı kuralları buradan okur:
// kimlik biçimleri, seferin sıralamaya girip girmediği, özetten veritabanı
// satırlarına dönüşüm ve kişisel skor. Burada ağ ya da veritabanı yok.
// ==========================================

import type { RunSummary, PlayerRunStats } from './run-stats';
import type { DifficultyId } from './difficulty';
import type { GameModeId } from './modes';
import { isGameModeId } from './modes';
import { isDifficultyId } from './difficulty';
import { isPlayerClass, type PlayerClass } from './classes';

/** Cihaz profil kimliği: nanoid (21 karakter, URL alfabesi). */
const PROFILE_ID_RE = /^[A-Za-z0-9_-]{21}$/;
/** Sunucunun verdiği sefer kimliği: `run_<zaman36>_<rastgele36>`. */
const RUN_ID_RE = /^run_[a-z0-9]{6,12}_[a-z0-9]{4,12}$/;

export function isProfileId(value: unknown): value is string {
  return typeof value === 'string' && PROFILE_ID_RE.test(value);
}

export function isRunId(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 40 && RUN_ID_RE.test(value);
}

/** Zorluk çarpanı skorun tamamına uygulanır. */
export const SCORE_DIFFICULTY_MULT: Record<DifficultyId, number> = {
  easy: 0.7,
  normal: 1,
  hard: 1.35,
  nightmare: 1.75,
};

/** Skor ağırlıkları — tek yerde, böylece değişince geçmiş satırlar da açıklanabilir. */
export const SCORE_WEIGHTS = {
  floor: 500,
  kill: 12,
  eliteKill: 60,
  /** Her 100 hasar için. */
  damage100: 2,
  /** Her 100 iyileştirme için. */
  heal100: 4,
  revive: 150,
  death: -120,
  victory: 3000,
} as const;

/** Bir oyuncunun bu seferdeki skoru (sunucu sayaçlarından, 0'dan küçük olmaz). */
export function playerScore(
  p: Pick<PlayerRunStats, 'kills' | 'eliteKills' | 'damageDealt' | 'healingDone' | 'revives' | 'deaths'>,
  floors: number,
  victory: boolean,
  difficulty: DifficultyId,
): number {
  const w = SCORE_WEIGHTS;
  const raw = floors * w.floor
    + p.kills * w.kill
    + p.eliteKills * w.eliteKill
    + Math.floor(p.damageDealt / 100) * w.damage100
    + Math.floor(p.healingDone / 100) * w.heal100
    + p.revives * w.revive
    + p.deaths * w.death
    + (victory ? w.victory : 0);
  return Math.max(0, Math.round(raw * (SCORE_DIFFICULTY_MULT[difficulty] ?? 1)));
}

export type RunRow = {
  run_id: string;
  mode: GameModeId;
  difficulty: DifficultyId;
  outcome: 'victory' | 'defeat';
  floors: number;
  duration_s: number;
  party_size: number;
  daily_seed: string | null;
};

export type RunPlayerRow = {
  run_id: string;
  profile_id: string;
  name: string;
  class: PlayerClass;
  level: number;
  kills: number;
  elite_kills: number;
  damage: number;
  damage_taken: number;
  healing: number;
  revives: number;
  deaths: number;
  gold: number;
  score: number;
};

export type RankableVerdict = { ok: true } | { ok: false; reason: 'unranked' | 'no_floor' | 'invalid' | 'no_players' };

const int = (n: unknown, max = 1e9): number => {
  const v = typeof n === 'number' && Number.isFinite(n) ? Math.round(n) : 0;
  return Math.min(max, Math.max(0, v));
};

/**
 * Seferin sıralamaya girip girmediği. Sunucu geliştirme yardımcısı açıkken
 * `ranked: false` yazar; en az bir kat geçilmemişse de sefer sayılmaz.
 */
export function rankable(summary: RunSummary): RankableVerdict {
  if (!summary || !isRunId(summary.runId) || !isGameModeId(summary.mode) || !isDifficultyId(summary.difficulty)) {
    return { ok: false, reason: 'invalid' };
  }
  if (summary.ranked !== true) return { ok: false, reason: 'unranked' };
  if (int(summary.party?.floorsCleared) < 1) return { ok: false, reason: 'no_floor' };
  if (!summary.players.some((p) => !p.isBot && isProfileId(p.profileId))) return { ok: false, reason: 'no_players' };
  return { ok: true };
}

/**
 * Özetten satırlar. Botlar ve profil kimliği olmayan (eski istemci) oyuncular
 * satır almaz; parti büyüklüğü yine herkesi sayar. Aynı profil iki kez
 * görünürse (yeniden bağlanma) ilki kalır.
 */
export function summaryToRows(summary: RunSummary): { run: RunRow; players: RunPlayerRow[] } {
  const floors = int(summary.party?.floorsCleared, 1000);
  const victory = summary.outcome === 'victory';
  const run: RunRow = {
    run_id: summary.runId,
    mode: summary.mode,
    difficulty: summary.difficulty,
    outcome: victory ? 'victory' : 'defeat',
    floors,
    duration_s: int(summary.party?.durationSec, 1e7),
    party_size: int(summary.party?.partySize ?? summary.players.length, 8),
    daily_seed: summary.dailySeed ?? summary.weeklySeed ?? null,
  };
  const seen = new Set<string>();
  const players: RunPlayerRow[] = [];
  for (const p of summary.players) {
    if (p.isBot || !isProfileId(p.profileId) || seen.has(p.profileId)) continue;
    if (!isPlayerClass(p.playerClass)) continue;
    seen.add(p.profileId);
    const row = {
      kills: int(p.kills), eliteKills: int(p.eliteKills), damageDealt: int(p.damageDealt),
      healingDone: int(p.healingDone), revives: int(p.revives), deaths: int(p.deaths),
    };
    players.push({
      run_id: summary.runId,
      profile_id: p.profileId,
      name: String(p.name ?? '').trim().slice(0, 20) || 'Kahraman',
      class: p.playerClass,
      level: int(p.level, 999),
      kills: row.kills,
      elite_kills: row.eliteKills,
      damage: row.damageDealt,
      damage_taken: int(p.damageTaken),
      healing: row.healingDone,
      revives: row.revives,
      deaths: row.deaths,
      gold: int(p.goldCollected),
      score: playerScore(row, floors, victory, summary.difficulty),
    });
  }
  return { run, players };
}

// --- Tablolar ---

export type BoardId = 'score' | 'kills' | 'depth' | 'speed' | 'lifetime';

export const BOARD_ORDER: readonly BoardId[] = ['score', 'kills', 'depth', 'speed', 'lifetime'];

export const BOARDS: Record<BoardId, { title: string; short: string; unit: string; note: string }> = {
  score: { title: 'En Yüksek Skor', short: 'Skor', unit: 'puan', note: 'Tek seferde toplanan kişisel skor' },
  kills: { title: 'En Çok Canavar', short: 'Canavar', unit: 'canavar', note: 'Tek seferde öldürülen canavar' },
  depth: { title: 'En Derin Kat', short: 'Derinlik', unit: 'kat', note: 'Bir seferde inilen en derin kat' },
  speed: { title: 'En Hızlı Zafer', short: 'Hız', unit: 'süre', note: 'Zaferle biten en kısa sefer' },
  lifetime: { title: 'Toplam Canavar', short: 'Toplam', unit: 'canavar', note: 'Bütün seferlerde öldürülen canavar' },
};

export function isBoardId(v: unknown): v is BoardId {
  return typeof v === 'string' && (BOARD_ORDER as readonly string[]).includes(v);
}

export type TimeRange = 'week' | 'all';
export function isTimeRange(v: unknown): v is TimeRange {
  return v === 'week' || v === 'all';
}
