import { NextResponse, type NextRequest } from 'next/server';
import { SESSION_COOKIE } from '../../../../../shared/account';
import { getSql } from '@/lib/db';
import { deleteSession } from '@/lib/account-store';
import { authError, clearSessionCookie, readJson } from '@/lib/auth-http';

/* POST /api/auth/logout  {} — deletes the session row and clears the cookie. */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const body = await readJson(req);
  if (!body) return authError('bad_request');
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  const sql = await getSql().catch(() => null);
  if (sql && token) await deleteSession(sql, token).catch(() => undefined);
  const res = NextResponse.json({ ok: true }, { headers: { 'cache-control': 'no-store' } });
  clearSessionCookie(res);
  return res;
}
