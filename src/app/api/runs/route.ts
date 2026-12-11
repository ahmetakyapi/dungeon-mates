import { NextResponse, type NextRequest } from 'next/server';
import { revalidateTag } from 'next/cache';
import type { RunSummary } from '../../../../shared/run-stats';
import { isProfileId, isRunId } from '../../../../shared/leaderboard';
import { getSql } from '@/lib/db';
import { HISTORY_MAX_OFFSET, ingestSummary, readRunHistory, readScoreRank } from '@/lib/leaderboard-store';
import { LEADERBOARD_TAG } from '@/lib/leaderboard-cache';

/*
 * POST /api/runs  { runId, profileId? }
 *
 * The client never sends numbers: only the run's id. This route reads the
 * authoritative summary from the game server (GET <ws>/runs/<id>, kept there
 * for ~2 h) and writes it idempotently. If the game server cannot be reached
 * the answer is 202 and the client tries once more a little later.
 *
 * GET /api/runs?profile=<id>&offset=<n>
 *
 * One page of a profile's past runs ("Geçmiş Maçlar" → "Daha Fazla"). Profiles
 * are public pages, so this is too; it is only paged further than the first
 * page the profile page draws itself.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const GAME_SERVER = process.env.NEXT_PUBLIC_WS_URL || 'http://localhost:3001';
const FETCH_TIMEOUT_MS = 6000;

// Basic per-address limit (per server instance): enough for a party of four
// retrying, not enough to hammer the game server.
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 12;
const hits = new Map<string, { count: number; reset: number }>();

function limited(key: string): boolean {
  const now = Date.now();
  if (hits.size > 5000) {
    for (const [k, v] of hits) if (now > v.reset) hits.delete(k);
  }
  const entry = hits.get(key);
  if (!entry || now > entry.reset) {
    hits.set(key, { count: 1, reset: now + WINDOW_MS });
    return false;
  }
  entry.count += 1;
  return entry.count > MAX_PER_WINDOW;
}

function looksLikeSummary(v: unknown, runId: string): v is RunSummary {
  if (!v || typeof v !== 'object') return false;
  const s = v as Partial<RunSummary>;
  return s.runId === runId && Array.isArray(s.players) && typeof s.party === 'object' && s.party !== null;
}

async function fetchSummary(runId: string): Promise<{ summary?: RunSummary; status: 'ok' | 'missing' | 'unreachable' }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(`${GAME_SERVER.replace(/\/$/, '')}/runs/${runId}`, {
      signal: ctrl.signal,
      cache: 'no-store',
      headers: { accept: 'application/json' },
    });
    if (res.status === 404) return { status: 'missing' };
    if (!res.ok) return { status: 'unreachable' };
    const body: unknown = await res.json();
    return looksLikeSummary(body, runId) ? { summary: body, status: 'ok' } : { status: 'missing' };
  } catch {
    return { status: 'unreachable' };
  } finally {
    clearTimeout(timer);
  }
}

export async function POST(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || 'local';
  if (limited(ip)) return NextResponse.json({ error: 'rate_limited' }, { status: 429 });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'bad_request' }, { status: 400 });
  }
  const { runId, profileId } = (body ?? {}) as { runId?: unknown; profileId?: unknown };
  if (!isRunId(runId)) return NextResponse.json({ error: 'bad_run_id' }, { status: 400 });

  const sql = await getSql().catch(() => null);
  if (!sql) return NextResponse.json({ error: 'no_database' }, { status: 503 });

  const fetched = await fetchSummary(runId);
  if (fetched.status === 'unreachable') return NextResponse.json({ retry: true }, { status: 202 });
  if (!fetched.summary) return NextResponse.json({ error: 'not_found' }, { status: 404 });
  const summary = fetched.summary;

  let result;
  try {
    result = await ingestSummary(sql, summary);
  } catch {
    return NextResponse.json({ retry: true }, { status: 202 });
  }
  if (result.status === 'rejected') {
    return NextResponse.json({ status: 'rejected', reason: result.reason }, { status: 200 });
  }
  if (result.status === 'stored') revalidateTag(LEADERBOARD_TAG, { expire: 0 });

  let rank = null;
  if (isProfileId(profileId) && summary.players.some((p) => p.profileId === profileId)) {
    rank = await readScoreRank(sql, profileId, summary.mode, summary.difficulty).catch(() => null);
  }
  return NextResponse.json({ status: result.status, rank });
}

export async function GET(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || 'local';
  if (limited(`h:${ip}`)) return NextResponse.json({ error: 'rate_limited' }, { status: 429 });
  const profileId = req.nextUrl.searchParams.get('profile');
  const offset = Number(req.nextUrl.searchParams.get('offset') ?? 0);
  if (!isProfileId(profileId)) return NextResponse.json({ error: 'bad_profile_id' }, { status: 400 });
  if (!Number.isInteger(offset) || offset < 0 || offset > HISTORY_MAX_OFFSET) {
    return NextResponse.json({ error: 'bad_offset' }, { status: 400 });
  }
  const sql = await getSql().catch(() => null);
  if (!sql) return NextResponse.json({ error: 'no_database' }, { status: 503 });
  try {
    const runs = await readRunHistory(sql, profileId, offset);
    return NextResponse.json({ runs }, { headers: { 'cache-control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: 'server' }, { status: 500 });
  }
}
