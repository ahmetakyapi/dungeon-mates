// ==========================================
// Dungeon Mates — Üyelik API yollarının ortak parçaları (yalnız sunucu)
//
// JSON gövde okuma (yalnız application/json, başka siteden gelen istek
// reddedilir), istemci adresi, oturum çerezi ve hata yanıtı. Şifre,
// belirteç ya da gövde günlüğe yazılmaz.
// ==========================================

import { NextResponse, type NextRequest } from 'next/server';
import { SESSION_COOKIE, SESSION_DAYS, type AuthError } from '../../shared/account';

const STATUS: Record<AuthError, number> = {
  bad_request: 400,
  bad_username: 400,
  bad_password: 400,
  taken: 409,
  wrong: 401,
  throttled: 429,
  rate_limited: 429,
  no_database: 503,
  server: 500,
};

export function authError(code: AuthError, extra: Record<string, unknown> = {}): NextResponse {
  return NextResponse.json({ error: code, ...extra }, { status: STATUS[code], headers: { 'cache-control': 'no-store' } });
}

export function clientIp(req: NextRequest): string {
  return req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || 'local';
}

/** Başka bir siteden gönderilmiş istek mi? (Origin varsa bu sitenin olmalı.) */
function crossSite(req: NextRequest): boolean {
  const origin = req.headers.get('origin');
  if (!origin) return false;
  try {
    return new URL(origin).host !== req.headers.get('host');
  } catch {
    return true;
  }
}

/**
 * Gövdeyi JSON nesnesi olarak okur. JSON olmayan içerik türü ve başka siteden
 * gelen istek null döner: düz HTML formu çerezle buraya POST edemez.
 */
export async function readJson(req: NextRequest): Promise<Record<string, unknown> | null> {
  if (crossSite(req)) return null;
  if (!(req.headers.get('content-type') ?? '').toLowerCase().startsWith('application/json')) return null;
  const len = Number(req.headers.get('content-length') ?? 0);
  if (len > 4096) return null;
  try {
    const body: unknown = await req.json();
    return body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const cookieBase = () => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  path: '/',
});

export function setSessionCookie(res: NextResponse, token: string): void {
  res.cookies.set(SESSION_COOKIE, token, { ...cookieBase(), maxAge: SESSION_DAYS * 86_400 });
}

export function clearSessionCookie(res: NextResponse): void {
  res.cookies.set(SESSION_COOKIE, '', { ...cookieBase(), maxAge: 0 });
}

/** Adres başına basit pencere sayacı (sunucu örneği başına; bellek sınırlı). */
export function windowLimiter(max: number, windowMs: number): (key: string) => boolean {
  const hits = new Map<string, { count: number; reset: number }>();
  return (key) => {
    const now = Date.now();
    if (hits.size > 5000) {
      for (const [k, v] of hits) if (now > v.reset) hits.delete(k);
      if (hits.size > 5000) hits.clear();
    }
    const entry = hits.get(key);
    if (!entry || now > entry.reset) {
      hits.set(key, { count: 1, reset: now + windowMs });
      return false;
    }
    entry.count += 1;
    return entry.count > max;
  };
}
