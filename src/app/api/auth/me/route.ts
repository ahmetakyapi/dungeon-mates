import { NextResponse, type NextRequest } from 'next/server';
import { SESSION_COOKIE } from '../../../../../shared/account';
import { getSql } from '@/lib/db';
import { readSession } from '@/lib/account-store';
import { authError, clearSessionCookie } from '@/lib/auth-http';

/*
 * GET /api/auth/me — the signed-in account ({ account: { username, profileId } })
 * or { account: null }; `available: false` when no database is configured.
 * A cookie whose session is gone is cleared.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NO_STORE = { 'cache-control': 'no-store' };

export async function GET(req: NextRequest) {
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  const sql = await getSql().catch(() => null);
  if (!sql) {
    if (process.env.DATABASE_URL) return authError('server');
    return NextResponse.json({ account: null, available: false }, { headers: NO_STORE });
  }
  if (!token) return NextResponse.json({ account: null, available: true }, { headers: NO_STORE });
  try {
    const account = await readSession(sql, token);
    const res = NextResponse.json({ account, available: true }, { headers: NO_STORE });
    if (!account) clearSessionCookie(res);
    return res;
  } catch {
    return authError('server');
  }
}
