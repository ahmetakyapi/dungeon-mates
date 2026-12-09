import { NextResponse, type NextRequest } from 'next/server';
import { PASSWORD_MAX, USERNAME_MAX } from '../../../../../shared/account';
import { getSql } from '@/lib/db';
import { attemptKey, checkLogin, clearFailures, createSession, isThrottled, recordFailure } from '@/lib/account-store';
import { authError, clientIp, readJson, setSessionCookie } from '@/lib/auth-http';

/*
 * POST /api/auth/login  { username, password }
 *
 * One generic answer for an unknown name and a wrong password. Failed tries
 * are counted per address + name in the database (auth_attempts), so the
 * limit holds across server instances.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const body = await readJson(req);
  if (!body) return authError('bad_request');
  const { username, password } = body;
  if (typeof username !== 'string' || typeof password !== 'string'
    || username.trim().length === 0 || username.length > USERNAME_MAX * 4 || password.length === 0 || password.length > PASSWORD_MAX) {
    return authError('wrong');
  }

  const sql = await getSql().catch(() => null);
  if (!sql) return authError(process.env.DATABASE_URL ? 'server' : 'no_database');

  try {
    const key = attemptKey(clientIp(req), username);
    if (await isThrottled(sql, key)) return authError('throttled');
    const result = await checkLogin(sql, username, password);
    if (!result.ok) {
      await recordFailure(sql, key);
      return authError('wrong');
    }
    await clearFailures(sql, key);
    const token = await createSession(sql, result.accountId);
    const res = NextResponse.json({ account: result.account }, { headers: { 'cache-control': 'no-store' } });
    setSessionCookie(res, token);
    return res;
  } catch {
    return authError('server');
  }
}
