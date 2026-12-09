// ==========================================
// Dungeon Mates — Liderlik Tablosu Veritabanı Katmanı
//
// Neon Postgres (HTTP sürücüsü). Her fonksiyon sql işlevini parametre alır:
// Next yolları gerçek istemciyi (src/lib/db.ts), denetim betiği
// (scripts/leaderboard-check.ts) sahtesini verir. Ağ ve önbellek burada yok.
// ==========================================

import type { RunSummary } from '../../shared/run-stats';
import type { DifficultyId } from '../../shared/difficulty';
import type { GameModeId } from '../../shared/modes';
import type { PlayerClass } from '../../shared/classes';
import { rankable, summaryToRows, type BoardId, type TimeRange } from '../../shared/leaderboard';

/** Neon'un etiketli şablon işlevinin ihtiyacımız olan kısmı. */
export type SqlFn = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<Record<string, unknown>[]>;

export const SCHEMA_STATEMENTS: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS runs (
    run_id text PRIMARY KEY,
    mode text NOT NULL,
    difficulty text NOT NULL,
    outcome text NOT NULL,
    floors integer NOT NULL,
    floor_reached integer NOT NULL DEFAULT 0,
    duration_s integer NOT NULL,
    party_size integer NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    daily_seed text
  )`,
  `CREATE TABLE IF NOT EXISTS run_players (
    run_id text NOT NULL REFERENCES runs(run_id) ON DELETE CASCADE,
    profile_id text NOT NULL,
    name text NOT NULL,
    class text NOT NULL,
    level integer NOT NULL,
    kills integer NOT NULL,
    elite_kills integer NOT NULL,
    damage integer NOT NULL,
    damage_taken integer NOT NULL,
    healing integer NOT NULL,
    revives integer NOT NULL,
    deaths integer NOT NULL,
    gold integer NOT NULL,
    score integer NOT NULL,
    PRIMARY KEY (run_id, profile_id)
  )`,
  `CREATE INDEX IF NOT EXISTS runs_board_idx ON runs (mode, difficulty, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS run_players_profile_idx ON run_players (profile_id)`,
  `CREATE INDEX IF NOT EXISTS run_players_score_idx ON run_players (score DESC)`,
  `CREATE INDEX IF NOT EXISTS run_players_kills_idx ON run_players (kills DESC)`,
];

export type IngestResult =
  | { status: 'stored'; players: number }
  | { status: 'duplicate' }
  | { status: 'rejected'; reason: string };

/**
 * Sunucudan gelen özeti yazar. Aynı sefer iki kez gelirse (iki oyuncu birden,
 * ya da yeniden deneme) ikinci yazım hiçbir şey değiştirmez: iki tablo da
 * ON CONFLICT DO NOTHING. Sefer satırı varsa oyuncular yine denenir, yarım
 * kalmış bir yazım böylece kendini tamamlar.
 */
export async function ingestSummary(sql: SqlFn, summary: RunSummary): Promise<IngestResult> {
  const verdict = rankable(summary);
  if (!verdict.ok) return { status: 'rejected', reason: verdict.reason };
  const { run, players } = summaryToRows(summary);
  const floorReached = Math.max(0, Math.min(1000, Math.round(Number(summary.floor) || 0)));
  const inserted = await sql`
    INSERT INTO runs (run_id, mode, difficulty, outcome, floors, floor_reached, duration_s, party_size, daily_seed)
    VALUES (${run.run_id}, ${run.mode}, ${run.difficulty}, ${run.outcome}, ${run.floors}, ${floorReached},
            ${run.duration_s}, ${run.party_size}, ${run.daily_seed})
    ON CONFLICT (run_id) DO NOTHING
    RETURNING run_id`;
  let added = 0;
  for (const p of players) {
    const rows = await sql`
      INSERT INTO run_players (run_id, profile_id, name, class, level, kills, elite_kills, damage, damage_taken,
                               healing, revives, deaths, gold, score)
      VALUES (${p.run_id}, ${p.profile_id}, ${p.name}, ${p.class}, ${p.level}, ${p.kills}, ${p.elite_kills},
              ${p.damage}, ${p.damage_taken}, ${p.healing}, ${p.revives}, ${p.deaths}, ${p.gold}, ${p.score})
      ON CONFLICT (run_id, profile_id) DO NOTHING
      RETURNING profile_id`;
    added += rows.length;
  }
  if (inserted.length === 0 && added === 0) return { status: 'duplicate' };
  return { status: 'stored', players: added };
}

// --- Okuma ---

export type BoardFilter = { mode: GameModeId; difficulty: DifficultyId | null; range: TimeRange };

export type BoardEntry = {
  profileId: string;
  name: string;
  playerClass: PlayerClass;
  value: number;
  partySize: number;
  difficulty: DifficultyId;
  at: string;
};

const num = (v: unknown): number => (typeof v === 'number' ? v : Number(v ?? 0) || 0);
const str = (v: unknown): string => (v instanceof Date ? v.toISOString() : String(v ?? ''));

/** "Bu hafta": ISO haftasının pazartesisi, 00:00 UTC (mücadelelerle aynı hafta). */
export function weekStartUtc(now: Date = new Date()): Date {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const back = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - back);
  return d;
}

function sinceOf(range: TimeRange): string | null {
  return range === 'week' ? weekStartUtc().toISOString() : null;
}

function toEntries(rows: Record<string, unknown>[]): BoardEntry[] {
  return rows.map((r) => ({
    profileId: str(r.profile_id),
    name: str(r.name),
    playerClass: str(r.class) as PlayerClass,
    value: num(r.value),
    partySize: num(r.party_size),
    difficulty: str(r.difficulty) as DifficultyId,
    at: str(r.created_at),
  }));
}

/** Bir tablonun ilk `limit` satırı; tek sefer tablolarında her profilin en iyi seferi. */
export async function readBoard(sql: SqlFn, board: BoardId, f: BoardFilter, limit = 50): Promise<BoardEntry[]> {
  const since = sinceOf(f.range);
  const diff = f.difficulty;
  switch (board) {
    case 'score':
      return toEntries(await sql`
        SELECT * FROM (
          SELECT rp.profile_id, rp.name, rp.class, rp.score AS value, r.party_size, r.difficulty, r.created_at,
                 row_number() OVER (PARTITION BY rp.profile_id ORDER BY rp.score DESC, r.created_at ASC) AS rn
          FROM run_players rp JOIN runs r ON r.run_id = rp.run_id
          WHERE r.mode = ${f.mode} AND (${diff}::text IS NULL OR r.difficulty = ${diff})
            AND (${since}::timestamptz IS NULL OR r.created_at >= ${since}::timestamptz)
        ) t WHERE rn = 1 ORDER BY value DESC, created_at ASC LIMIT ${limit}`);
    case 'kills':
      return toEntries(await sql`
        SELECT * FROM (
          SELECT rp.profile_id, rp.name, rp.class, rp.kills AS value, r.party_size, r.difficulty, r.created_at,
                 row_number() OVER (PARTITION BY rp.profile_id ORDER BY rp.kills DESC, r.created_at ASC) AS rn
          FROM run_players rp JOIN runs r ON r.run_id = rp.run_id
          WHERE r.mode = ${f.mode} AND (${diff}::text IS NULL OR r.difficulty = ${diff})
            AND (${since}::timestamptz IS NULL OR r.created_at >= ${since}::timestamptz)
        ) t WHERE rn = 1 AND value > 0 ORDER BY value DESC, created_at ASC LIMIT ${limit}`);
    case 'depth':
      return toEntries(await sql`
        SELECT * FROM (
          SELECT rp.profile_id, rp.name, rp.class, r.floor_reached AS value, r.party_size, r.difficulty, r.created_at,
                 row_number() OVER (PARTITION BY rp.profile_id ORDER BY r.floor_reached DESC, r.duration_s ASC) AS rn
          FROM run_players rp JOIN runs r ON r.run_id = rp.run_id
          WHERE r.mode = ${f.mode} AND (${diff}::text IS NULL OR r.difficulty = ${diff})
            AND (${since}::timestamptz IS NULL OR r.created_at >= ${since}::timestamptz)
        ) t WHERE rn = 1 ORDER BY value DESC, created_at ASC LIMIT ${limit}`);
    case 'speed':
      return toEntries(await sql`
        SELECT * FROM (
          SELECT rp.profile_id, rp.name, rp.class, r.duration_s AS value, r.party_size, r.difficulty, r.created_at,
                 row_number() OVER (PARTITION BY rp.profile_id ORDER BY r.duration_s ASC, r.created_at ASC) AS rn
          FROM run_players rp JOIN runs r ON r.run_id = rp.run_id
          WHERE r.mode = ${f.mode} AND r.outcome = 'victory' AND (${diff}::text IS NULL OR r.difficulty = ${diff})
            AND (${since}::timestamptz IS NULL OR r.created_at >= ${since}::timestamptz)
        ) t WHERE rn = 1 ORDER BY value ASC, created_at ASC LIMIT ${limit}`);
    case 'lifetime':
      return toEntries(await sql`
        SELECT rp.profile_id,
               (array_agg(rp.name ORDER BY r.created_at DESC))[1] AS name,
               (array_agg(rp.class ORDER BY r.created_at DESC))[1] AS class,
               SUM(rp.kills)::int AS value, COUNT(*)::int AS party_size,
               (array_agg(r.difficulty ORDER BY r.created_at DESC))[1] AS difficulty,
               MAX(r.created_at) AS created_at
        FROM run_players rp JOIN runs r ON r.run_id = rp.run_id
        WHERE r.mode = ${f.mode} AND (${diff}::text IS NULL OR r.difficulty = ${diff})
          AND (${since}::timestamptz IS NULL OR r.created_at >= ${since}::timestamptz)
        GROUP BY rp.profile_id HAVING SUM(rp.kills) > 0
        ORDER BY value DESC LIMIT ${limit}`);
  }
}

export type RankInfo = { rank: number; total: number; mode: GameModeId; difficulty: DifficultyId };

/** Profilin, bu seferin mod ve zorluğundaki En Yüksek Skor sırası (tüm zamanlar). */
export async function readScoreRank(sql: SqlFn, profileId: string, mode: GameModeId, difficulty: DifficultyId): Promise<RankInfo | null> {
  const rows = await sql`
    WITH best AS (
      SELECT rp.profile_id, MAX(rp.score) AS s
      FROM run_players rp JOIN runs r ON r.run_id = rp.run_id
      WHERE r.mode = ${mode} AND r.difficulty = ${difficulty}
      GROUP BY rp.profile_id
    )
    SELECT (SELECT COUNT(*) FROM best WHERE s > me.s)::int + 1 AS rank, (SELECT COUNT(*) FROM best)::int AS total
    FROM best me WHERE me.profile_id = ${profileId}`;
  if (rows.length === 0) return null;
  return { rank: num(rows[0].rank), total: num(rows[0].total), mode, difficulty };
}

export type ProfileTotals = {
  name: string;
  runs: number;
  wins: number;
  kills: number;
  eliteKills: number;
  damage: number;
  healing: number;
  revives: number;
  deaths: number;
  gold: number;
  bestFloor: number;
  bestScore: number;
  fastestWin: number | null;
  firstAt: string;
};

export type ProfileRun = {
  runId: string;
  mode: GameModeId;
  difficulty: DifficultyId;
  outcome: 'victory' | 'defeat';
  floorReached: number;
  durationS: number;
  partySize: number;
  at: string;
  playerClass: PlayerClass;
  level: number;
  kills: number;
  eliteKills: number;
  damage: number;
  score: number;
  /** Aynı seferdeki öteki kahramanlar (botlar satır almaz); hesabı olanın görünen adı hesap adı. */
  mates: RunMate[];
};

export type RunMate = { profileId: string; name: string; playerClass: PlayerClass };

export type ProfileData = {
  totals: ProfileTotals;
  classes: { playerClass: PlayerClass; runs: number }[];
  recent: ProfileRun[];
  ranks: RankInfo[];
};

export async function readProfile(sql: SqlFn, profileId: string): Promise<ProfileData | null> {
  const totalsRows = await sql`
    SELECT COUNT(*)::int AS runs,
           COUNT(*) FILTER (WHERE r.outcome = 'victory')::int AS wins,
           COALESCE(SUM(rp.kills), 0)::int AS kills, COALESCE(SUM(rp.elite_kills), 0)::int AS elite_kills,
           COALESCE(SUM(rp.damage), 0)::bigint AS damage, COALESCE(SUM(rp.healing), 0)::bigint AS healing,
           COALESCE(SUM(rp.revives), 0)::int AS revives, COALESCE(SUM(rp.deaths), 0)::int AS deaths,
           COALESCE(SUM(rp.gold), 0)::bigint AS gold,
           COALESCE(MAX(r.floor_reached), 0)::int AS best_floor, COALESCE(MAX(rp.score), 0)::int AS best_score,
           MIN(r.duration_s) FILTER (WHERE r.outcome = 'victory')::int AS fastest_win,
           MIN(r.created_at) AS first_at,
           (array_agg(rp.name ORDER BY r.created_at DESC))[1] AS name
    FROM run_players rp JOIN runs r ON r.run_id = rp.run_id
    WHERE rp.profile_id = ${profileId}`;
  const t = totalsRows[0];
  if (!t || num(t.runs) === 0) return null;
  const [classRows, recentRows, rankRows] = await Promise.all([
    sql`SELECT class, COUNT(*)::int AS runs FROM run_players WHERE profile_id = ${profileId}
        GROUP BY class ORDER BY runs DESC, class ASC`,
    readRunHistory(sql, profileId, 0, HISTORY_PAGE),
    sql`WITH best AS (
          SELECT r.mode, r.difficulty, rp.profile_id, MAX(rp.score) AS s
          FROM run_players rp JOIN runs r ON r.run_id = rp.run_id
          WHERE (r.mode, r.difficulty) IN (
            SELECT DISTINCT r2.mode, r2.difficulty FROM run_players p2 JOIN runs r2 ON r2.run_id = p2.run_id
            WHERE p2.profile_id = ${profileId})
          GROUP BY r.mode, r.difficulty, rp.profile_id
        ), ranked AS (
          SELECT *, RANK() OVER (PARTITION BY mode, difficulty ORDER BY s DESC)::int AS rk,
                 COUNT(*) OVER (PARTITION BY mode, difficulty)::int AS n
          FROM best
        )
        SELECT mode, difficulty, rk, n FROM ranked WHERE profile_id = ${profileId}
        ORDER BY rk ASC, s DESC LIMIT 4`,
  ]);
  return {
    totals: {
      name: str(t.name),
      runs: num(t.runs),
      wins: num(t.wins),
      kills: num(t.kills),
      eliteKills: num(t.elite_kills),
      damage: num(t.damage),
      healing: num(t.healing),
      revives: num(t.revives),
      deaths: num(t.deaths),
      gold: num(t.gold),
      bestFloor: num(t.best_floor),
      bestScore: num(t.best_score),
      fastestWin: t.fastest_win == null ? null : num(t.fastest_win),
      firstAt: str(t.first_at),
    },
    classes: classRows.map((r) => ({ playerClass: str(r.class) as PlayerClass, runs: num(r.runs) })),
    recent: recentRows,
    ranks: rankRows.map((r) => ({
      rank: num(r.rk), total: num(r.n), mode: str(r.mode) as GameModeId, difficulty: str(r.difficulty) as DifficultyId,
    })),
  };
}

/** "Geçmiş Maçlar" sayfa boyu (profil ilk sayfayı sunucuda çizer, "Daha Fazla" `/api/runs?profile=` ile gelir). */
export const HISTORY_PAGE = 10;
/** Sayfalama derinliği sınırı: profil başına en eski 500 sefere kadar. */
export const HISTORY_MAX_OFFSET = 500;

function parseMates(v: unknown): RunMate[] {
  const list: unknown = typeof v === 'string' ? safeJson(v) : v;
  if (!Array.isArray(list)) return [];
  const out: RunMate[] = [];
  for (const m of list) {
    if (!m || typeof m !== 'object') continue;
    const o = m as Record<string, unknown>;
    out.push({ profileId: str(o.p), name: str(o.n), playerClass: str(o.c) as PlayerClass });
  }
  return out;
}

function safeJson(text: string): unknown {
  try { return JSON.parse(text); } catch { return null; }
}

/** Profilin seferleri, yeniden eskiye; her satırda takım arkadaşları. */
export async function readRunHistory(sql: SqlFn, profileId: string, offset: number, limit: number = HISTORY_PAGE): Promise<ProfileRun[]> {
  const from = Math.max(0, Math.min(HISTORY_MAX_OFFSET, Math.floor(offset) || 0));
  const size = Math.max(1, Math.min(25, Math.floor(limit) || HISTORY_PAGE));
  const rows = await sql`
    SELECT r.run_id, r.mode, r.difficulty, r.outcome, r.floor_reached, r.duration_s, r.party_size, r.created_at,
           rp.class, rp.level, rp.kills, rp.elite_kills, rp.damage, rp.score,
           (SELECT json_agg(json_build_object('p', o.profile_id, 'n', COALESCE(a.username, o.name), 'c', o.class) ORDER BY o.score DESC)
              FROM run_players o LEFT JOIN accounts a ON a.profile_id = o.profile_id
              WHERE o.run_id = r.run_id AND o.profile_id <> rp.profile_id) AS mates
    FROM run_players rp JOIN runs r ON r.run_id = rp.run_id
    WHERE rp.profile_id = ${profileId}
    ORDER BY r.created_at DESC, r.run_id DESC LIMIT ${size} OFFSET ${from}`;
  return rows.map((r) => ({
    runId: str(r.run_id),
    mode: str(r.mode) as GameModeId,
    difficulty: str(r.difficulty) as DifficultyId,
    outcome: str(r.outcome) === 'victory' ? 'victory' : 'defeat',
    floorReached: num(r.floor_reached),
    durationS: num(r.duration_s),
    partySize: num(r.party_size),
    at: str(r.created_at),
    playerClass: str(r.class) as PlayerClass,
    level: num(r.level),
    kills: num(r.kills),
    eliteKills: num(r.elite_kills),
    damage: num(r.damage),
    score: num(r.score),
    mates: parseMates(r.mates),
  }));
}
