import { NextResponse, type NextRequest } from 'next/server';
import { revalidateTag } from 'next/cache';
import { SIGNUP_PER_HOUR, passwordProblem, usernameProblem } from '../../../../../shared/account';
import { getSql } from '@/lib/db';
import { createAccount, createSession } from '@/lib/account-store';
import { authError, clientIp, readJson, setSessionCookie, windowLimiter } from '@/lib/auth-http';
import { LEADERBOARD_TAG } from '@/lib/leaderboard-cache';

/*
 * POST /api/auth/signup  { username, password, profileId? }
 *
 * Opens an account on top of this device's profile: the device's profile id
 * becomes the account's, so finished runs move with it. Answers the account
 * ({ username, profileId }) and sets the httpOnly session cookie.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const limited = windowLimiter(SIGNUP_PER_HOUR, 3_600_000);

export async function POST(req: NextRequest) {
  const body = await readJson(req);
  if (!body) return authError('bad_request');
  const { username, password, profileId } = body;
  const nameProblem = usernameProblem(username);
  if (nameProblem || typeof username !== 'string') return authError('bad_username', { problem: nameProblem });
  const passProblem = passwordProblem(password, username);
  if (passProblem || typeof password !== 'string') return authError('bad_password', { problem: passProblem });

  const sql = await getSql().catch(() => null);
  if (!sql) return authError(process.env.DATABASE_URL ? 'server' : 'no_database');
  if (limited(clientIp(req))) return authError('rate_limited');

  try {
    const result = await createAccount(sql, { username, password, profileId });
    if (!result.ok) return authError('taken');
    const token = await createSession(sql, result.accountId);
    revalidateTag(LEADERBOARD_TAG, { expire: 0 });
    const res = NextResponse.json({ account: result.account }, { headers: { 'cache-control': 'no-store' } });
    setSessionCookie(res, token);
    return res;
  } catch {
    return authError('server');
  }
}
