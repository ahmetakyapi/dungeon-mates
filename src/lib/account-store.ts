// ==========================================
// Dungeon Mates — Üyelik Veritabanı Katmanı (yalnız sunucu)
//
// Hesaplar cihaz profilinin üstüne kurulur: hesap açılınca o cihazın profil
// kimliği hesabın profili olur, geçmiş seferler hesapla gelir. Şifreler
// scrypt (rastgele tuz), oturum belirtecinin yalnız SHA-256'sı saklanır.
// Her fonksiyon sql işlevini parametre alır: Next yolları gerçek istemciyi
// (src/lib/db.ts), denetim betiği (scripts/account-check.ts) sahtesini verir.
// ==========================================

import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { nanoid } from 'nanoid';
import { LOGIN_THROTTLE, SESSION_DAYS, isSessionToken, usernameKey, type AccountInfo } from '../../shared/account';
import { isProfileId } from '../../shared/leaderboard';
import type { SqlFn } from './leaderboard-store';

export const ACCOUNT_SCHEMA_STATEMENTS: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS accounts (
    id text PRIMARY KEY,
    username text NOT NULL,
    username_lower text NOT NULL UNIQUE,
    pass_hash text NOT NULL,
    profile_id text NOT NULL UNIQUE,
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token_hash text PRIMARY KEY,
    account_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS sessions_expires_idx ON sessions (expires_at)`,
  `CREATE TABLE IF NOT EXISTS auth_attempts (
    key text PRIMARY KEY,
    fails integer NOT NULL,
    window_start timestamptz NOT NULL
  )`,
];

// --- Şifre ---

const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64, maxmem: 64 * 1024 * 1024 } as const;

function scryptAsync(password: string, salt: Buffer, N: number, r: number, p: number, keylen: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password.normalize('NFC'), salt, keylen, { N, r, p, maxmem: SCRYPT.maxmem }, (err, key) => (err ? reject(err) : resolve(key)));
  });
}

/** `scrypt$N$r$p$tuz$özet` (base64url). */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scryptAsync(password, salt, SCRYPT.N, SCRYPT.r, SCRYPT.p, SCRYPT.keylen);
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('base64url')}$${key.toString('base64url')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [N, r, p] = [Number(parts[1]), Number(parts[2]), Number(parts[3])];
  if (!Number.isInteger(N) || N < 1024 || N > 1 << 20 || !Number.isInteger(r) || !Number.isInteger(p)) return false;
  const salt = Buffer.from(parts[4], 'base64url');
  const expected = Buffer.from(parts[5], 'base64url');
  if (salt.length < 8 || expected.length !== SCRYPT.keylen) return false;
  try {
    const key = await scryptAsync(password, salt, N, r, p, expected.length);
    return timingSafeEqual(key, expected);
  } catch {
    return false;
  }
}

/** Olmayan bir kullanıcı adında da aynı süre harcansın (adın varlığı süreden okunmasın). */
let dummyHash: Promise<string> | null = null;
async function burnVerify(password: string): Promise<void> {
  dummyHash ??= hashPassword('dungeon-mates-dummy-password');
  await verifyPassword(password, await dummyHash);
}

// --- Belirteç ---

export function newSessionToken(): string {
  return randomBytes(32).toString('base64url');
}

export function sha256(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

// --- Hesap ---

const str = (v: unknown): string => (v instanceof Date ? v.toISOString() : String(v ?? ''));

export type SignupResult =
  | { ok: true; accountId: string; account: AccountInfo }
  | { ok: false; reason: 'taken' };

/**
 * Hesap açar. Cihazın profil kimliği hesaba geçer (geçmiş seferler hesapla gelir);
 * o kimlik zaten başka bir hesabınsa ya da geçersizse hesap yeni bir profil alır.
 */
export async function createAccount(
  sql: SqlFn,
  input: { username: string; password: string; profileId: unknown },
): Promise<SignupResult> {
  const username = input.username.trim();
  const key = usernameKey(username);
  const existing = await sql`SELECT 1 AS x FROM accounts WHERE username_lower = ${key}`;
  if (existing.length > 0) return { ok: false, reason: 'taken' };

  let profileId = isProfileId(input.profileId) ? input.profileId : nanoid();
  const owned = await sql`SELECT 1 AS x FROM accounts WHERE profile_id = ${profileId}`;
  if (owned.length > 0) profileId = nanoid();

  const id = nanoid();
  const passHash = await hashPassword(input.password);
  const rows = await sql`
    INSERT INTO accounts (id, username, username_lower, pass_hash, profile_id)
    VALUES (${id}, ${username}, ${key}, ${passHash}, ${profileId})
    ON CONFLICT DO NOTHING
    RETURNING id`;
  // Aynı anda iki istek: ad (ya da çok seyrek, profil) kapıldı.
  if (rows.length === 0) return { ok: false, reason: 'taken' };
  return { ok: true, accountId: id, account: { username, profileId } };
}

export type LoginResult = { ok: true; accountId: string; account: AccountInfo } | { ok: false };

export async function checkLogin(sql: SqlFn, username: string, password: string): Promise<LoginResult> {
  const rows = await sql`SELECT id, username, pass_hash, profile_id FROM accounts WHERE username_lower = ${usernameKey(username)}`;
  const row = rows[0];
  if (!row) {
    await burnVerify(password);
    return { ok: false };
  }
  const good = await verifyPassword(password, str(row.pass_hash));
  if (!good) return { ok: false };
  return { ok: true, accountId: str(row.id), account: { username: str(row.username), profileId: str(row.profile_id) } };
}

// --- Oturum ---

export async function createSession(sql: SqlFn, accountId: string, now: Date = new Date()): Promise<string> {
  const token = newSessionToken();
  const expires = new Date(now.getTime() + SESSION_DAYS * 86_400_000).toISOString();
  await sql`INSERT INTO sessions (token_hash, account_id, expires_at) VALUES (${sha256(token)}, ${accountId}, ${expires}::timestamptz)`;
  // Süresi geçenleri ara sıra süpür (tek indeksli silme, ucuz).
  if (Math.random() < 0.1) await sql`DELETE FROM sessions WHERE expires_at < now()`;
  return token;
}

export async function readSession(sql: SqlFn, token: unknown): Promise<AccountInfo | null> {
  if (!isSessionToken(token)) return null;
  const rows = await sql`
    SELECT a.username, a.profile_id FROM sessions s JOIN accounts a ON a.id = s.account_id
    WHERE s.token_hash = ${sha256(token)} AND s.expires_at > now()`;
  const row = rows[0];
  return row ? { username: str(row.username), profileId: str(row.profile_id) } : null;
}

export async function deleteSession(sql: SqlFn, token: unknown): Promise<void> {
  if (!isSessionToken(token)) return;
  await sql`DELETE FROM sessions WHERE token_hash = ${sha256(token)}`;
}

// --- Deneme sınırı ---

/** Adres + kullanıcı adı anahtarı; adres düz yazılmaz. */
export function attemptKey(ip: string, username: string): string {
  return sha256(`login|${ip}|${usernameKey(username)}`);
}

export async function isThrottled(sql: SqlFn, key: string): Promise<boolean> {
  const rows = await sql`
    SELECT fails FROM auth_attempts
    WHERE key = ${key} AND window_start > now() - make_interval(mins => ${LOGIN_THROTTLE.windowMin}::int)`;
  return rows.length > 0 && Number(rows[0].fails) >= LOGIN_THROTTLE.maxFails;
}

export async function recordFailure(sql: SqlFn, key: string): Promise<void> {
  await sql`
    INSERT INTO auth_attempts (key, fails, window_start) VALUES (${key}, 1, now())
    ON CONFLICT (key) DO UPDATE SET
      fails = CASE WHEN auth_attempts.window_start > now() - make_interval(mins => ${LOGIN_THROTTLE.windowMin}::int)
                   THEN auth_attempts.fails + 1 ELSE 1 END,
      window_start = CASE WHEN auth_attempts.window_start > now() - make_interval(mins => ${LOGIN_THROTTLE.windowMin}::int)
                          THEN auth_attempts.window_start ELSE now() END`;
  if (Math.random() < 0.05) await sql`DELETE FROM auth_attempts WHERE window_start < now() - interval '1 day'`;
}

export async function clearFailures(sql: SqlFn, key: string): Promise<void> {
  await sql`DELETE FROM auth_attempts WHERE key = ${key}`;
}

// --- Profil ---

/** Profile bağlı hesabın görünen adı; hesap yoksa null. */
export async function accountNameForProfile(sql: SqlFn, profileId: string): Promise<string | null> {
  const rows = await sql`SELECT username FROM accounts WHERE profile_id = ${profileId}`;
  return rows[0] ? str(rows[0].username) : null;
}
