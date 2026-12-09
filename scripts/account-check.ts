/**
 * Üyelik denetimi — sunucusuz: `npm run check:account`
 *
 * Kullanıcı adı / şifre kuralları ve eşsizlik anahtarı (shared/account.ts),
 * scrypt özeti, oturum belirteci, hesap açma (cihaz profilini devralma),
 * giriş, oturum okuma/silme ve deneme sınırı (src/lib/account-store.ts).
 * Veritabanı yerine sorgu metnine bakan küçük bir bellek içi sahte sql işlevi.
 */
import { nanoid } from 'nanoid';
import {
  LOGIN_THROTTLE, PASSWORD_MIN, USERNAME_MAX, isSessionToken, passwordProblem, safeNextPath, usernameKey, usernameProblem,
} from '../shared/account';
import {
  accountNameForProfile, attemptKey, checkLogin, clearFailures, createAccount, createSession, deleteSession,
  hashPassword, isThrottled, newSessionToken, readSession, recordFailure, sha256, verifyPassword,
} from '../src/lib/account-store';
import type { SqlFn } from '../src/lib/leaderboard-store';

import { check, section, finish } from './lib/check';

// --- Sahte veritabanı ---
type Account = { id: string; username: string; username_lower: string; pass_hash: string; profile_id: string };
type Session = { token_hash: string; account_id: string; expires_at: number };
type Attempt = { fails: number; window_start: number };

function fakeDb() {
  const accounts: Account[] = [];
  const sessions = new Map<string, Session>();
  const attempts = new Map<string, Attempt>();
  const clock = { now: Date.now() };
  const queries: string[] = [];
  const windowMs = LOGIN_THROTTLE.windowMin * 60_000;
  const sql: SqlFn = async (strings, ...v) => {
    const q = strings.join('?').replace(/\s+/g, ' ').trim();
    queries.push(q);
    if (q.startsWith('SELECT 1 AS x FROM accounts WHERE username_lower')) return accounts.filter((a) => a.username_lower === v[0]).map(() => ({ x: 1 }));
    if (q.startsWith('SELECT 1 AS x FROM accounts WHERE profile_id')) return accounts.filter((a) => a.profile_id === v[0]).map(() => ({ x: 1 }));
    if (q.startsWith('INSERT INTO accounts')) {
      const [id, username, username_lower, pass_hash, profile_id] = v as string[];
      if (accounts.some((a) => a.username_lower === username_lower || a.profile_id === profile_id || a.id === id)) return [];
      accounts.push({ id, username, username_lower, pass_hash, profile_id });
      return [{ id }];
    }
    if (q.startsWith('SELECT id, username, pass_hash, profile_id FROM accounts')) return accounts.filter((a) => a.username_lower === v[0]);
    if (q.startsWith('SELECT username FROM accounts WHERE profile_id')) return accounts.filter((a) => a.profile_id === v[0]);
    if (q.startsWith('INSERT INTO sessions')) {
      sessions.set(String(v[0]), { token_hash: String(v[0]), account_id: String(v[1]), expires_at: Date.parse(String(v[2])) });
      return [];
    }
    if (q.startsWith('DELETE FROM sessions WHERE expires_at')) {
      for (const [k, s] of sessions) if (s.expires_at < clock.now) sessions.delete(k);
      return [];
    }
    if (q.startsWith('SELECT a.username, a.profile_id FROM sessions')) {
      const s = sessions.get(String(v[0]));
      const a = s && s.expires_at > clock.now ? accounts.find((x) => x.id === s.account_id) : undefined;
      return a ? [{ username: a.username, profile_id: a.profile_id }] : [];
    }
    if (q.startsWith('DELETE FROM sessions WHERE token_hash')) { sessions.delete(String(v[0])); return []; }
    if (q.startsWith('SELECT fails FROM auth_attempts')) {
      const a = attempts.get(String(v[0]));
      return a && a.window_start > clock.now - windowMs ? [{ fails: a.fails }] : [];
    }
    if (q.startsWith('INSERT INTO auth_attempts')) {
      const k = String(v[0]);
      const a = attempts.get(k);
      if (a && a.window_start > clock.now - windowMs) a.fails += 1;
      else attempts.set(k, { fails: 1, window_start: clock.now });
      return [];
    }
    if (q.startsWith('DELETE FROM auth_attempts WHERE key')) { attempts.delete(String(v[0])); return []; }
    if (q.startsWith('DELETE FROM auth_attempts WHERE window_start')) return [];
    throw new Error(`unexpected query: ${q.slice(0, 80)}`);
  };
  return { sql, accounts, sessions, attempts, clock, queries };
}

async function main() {
  // --- Kurallar ---
  section('Kullanıcı adı ve şifre kuralları');
  check('Turkish case + accent folding: Şahin = SAHİN = sahin', usernameKey('Şahin') === usernameKey('SAHİN') && usernameKey('sahin') === usernameKey('ŞAHİN'), usernameKey('ŞAHİN'));
  check('dotless/dotted i fold together (Işık = isik)', usernameKey('Işık') === 'isik' && usernameKey('IŞIK') === 'isik');
  check('surrounding spaces ignored in key', usernameKey('  Ada ') === 'ada');
  check('valid names pass', ['Ada', 'Gölge_Avcı', 'kor.ates', 'Bora-77', 'ÇığÖŞÜ'].every((n) => usernameProblem(n) === null));
  check('too short / too long rejected', usernameProblem('ab') === 'short' && usernameProblem('a'.repeat(USERNAME_MAX + 1)) === 'long');
  check('20 Turkish letters count as 20, not bytes', usernameProblem('ş'.repeat(USERNAME_MAX)) === null);
  check('spaces, symbols, emoji rejected', ['Ada Lovelace', 'ada!', '<b>x</b>', 'x😀y', "a'--"].every((n) => usernameProblem(n) === 'chars'));
  check('must start/end with letter or digit', usernameProblem('_ada') === 'chars' && usernameProblem('ada.') === 'chars');
  check('digits only rejected (needs a letter)', usernameProblem('12345') === 'letter');
  check('separator runs rejected', usernameProblem('ada__bora') === 'separators');
  check('non-string rejected', usernameProblem(undefined) !== null && usernameProblem(42) !== null);
  check(`password under ${PASSWORD_MIN} rejected`, passwordProblem('1234567') === 'short' && passwordProblem('12345678') === null);
  check('password equal to username rejected (folded)', passwordProblem('Şahinşahin', 'sahinsahin') === 'same');
  check('over-long password rejected', passwordProblem('x'.repeat(200)) === 'long');
  check('next path: only same-site paths', safeNextPath('/profile/x') === '/profile/x' && safeNextPath('//evil.com') === null
    && safeNextPath('https://evil.com') === null && safeNextPath('/\\evil') === null && safeNextPath(undefined) === null);

  // --- Şifre özeti ---
  section('Şifre özeti ve belirteç');
  const h1 = await hashPassword('kor-ve-gölge-42');
  const h2 = await hashPassword('kor-ve-gölge-42');
  check('scrypt format', /^scrypt\$16384\$8\$1\$[A-Za-z0-9_-]+\$[A-Za-z0-9_-]+$/.test(h1), h1.slice(0, 30));
  check('random salt: same password, different hash', h1 !== h2);
  check('hash does not contain the password', !h1.includes('kor-ve-gölge-42'));
  check('right password verifies', await verifyPassword('kor-ve-gölge-42', h1));
  check('wrong password fails', !(await verifyPassword('kor-ve-golge-42', h1)));
  check('Unicode-normalized (NFD input still verifies)', await verifyPassword('kor-ve-gölge-42'.normalize('NFD'), h1));
  check('tampered / foreign hash strings fail safely', !(await verifyPassword('x', 'plain')) && !(await verifyPassword('x', 'scrypt$1$8$1$aa$bb'))
    && !(await verifyPassword('kor-ve-gölge-42', h1.slice(0, -4))));
  const tok = newSessionToken();
  check('session token is 32 random bytes (base64url)', isSessionToken(tok) && Buffer.from(tok, 'base64url').length === 32);
  check('two tokens differ', newSessionToken() !== tok);
  check('odd tokens rejected', !isSessionToken('abc') && !isSessionToken(`${tok}x`) && !isSessionToken(null));

  // --- Hesap ---
  section('Hesap açma (cihaz profilini devralma)');
  const db = fakeDb();
  const device = nanoid();
  const a = await createAccount(db.sql, { username: ' Şahin ', password: 'gizli-şifre-1', profileId: device });
  check('account created', a.ok);
  check('device profile id adopted (history moves with account)', a.ok && a.account.profileId === device);
  check('username trimmed, case kept for display', a.ok && a.account.username === 'Şahin' && db.accounts[0].username_lower === 'sahin');
  check('password stored as scrypt hash only', db.accounts[0].pass_hash.startsWith('scrypt$') && !db.accounts[0].pass_hash.includes('gizli'));
  const dup = await createAccount(db.sql, { username: 'SAHİN', password: 'başka-şifre-2', profileId: nanoid() });
  check('look-alike username refused (taken)', !dup.ok && dup.reason === 'taken');
  const b = await createAccount(db.sql, { username: 'Bora', password: 'başka-şifre-2', profileId: device });
  check('profile already owned → new account gets a fresh profile', b.ok && b.account.profileId !== device && b.account.profileId.length === 21);
  const c = await createAccount(db.sql, { username: 'Ceren', password: 'başka-şifre-3', profileId: "x'; drop table runs;--" });
  check('invalid profile id → fresh profile', c.ok && c.account.profileId.length === 21 && !c.account.profileId.includes("'"));
  check('name for profile', (await accountNameForProfile(db.sql, device)) === 'Şahin' && (await accountNameForProfile(db.sql, nanoid())) === null);

  section('Giriş ve oturum');
  const okLogin = await checkLogin(db.sql, 'sahin', 'gizli-şifre-1');
  check('login with folded name + right password', okLogin.ok && okLogin.account.profileId === device && okLogin.account.username === 'Şahin');
  check('wrong password refused', !(await checkLogin(db.sql, 'Şahin', 'gizli-şifre-2')).ok);
  check('unknown user refused (same shape)', JSON.stringify(await checkLogin(db.sql, 'yokboyle', 'gizli-şifre-1')) === JSON.stringify({ ok: false }));
  const t = await createSession(db.sql, db.accounts[0].id);
  const stored = [...db.sessions.keys()];
  check('only SHA-256 of token stored', stored.includes(sha256(t)) && !stored.includes(t));
  const me = await readSession(db.sql, t);
  check('session reads back the account', me?.username === 'Şahin' && me.profileId === device);
  const exp = db.sessions.get(sha256(t))!.expires_at;
  check('session lives ~60 days', Math.abs(exp - Date.now() - 60 * 86_400_000) < 60_000);
  const before = db.queries.length;
  check('garbage token → null without a query', (await readSession(db.sql, 'nope')) === null && db.queries.length === before);
  db.clock.now = exp + 1000;
  check('expired session → null', (await readSession(db.sql, t)) === null);
  db.clock.now = Date.now();
  await deleteSession(db.sql, t);
  check('logout deletes the session', (await readSession(db.sql, t)) === null && db.sessions.size === 0);

  section('Deneme sınırı');
  const k = attemptKey('203.0.113.9', 'Şahin');
  check('attempt key hides the address and folds the name', !k.includes('203.0.113') && k === attemptKey('203.0.113.9', 'sahin'));
  check('different address, different key', k !== attemptKey('203.0.113.10', 'sahin'));
  for (let i = 0; i < LOGIN_THROTTLE.maxFails - 1; i++) await recordFailure(db.sql, k);
  check(`${LOGIN_THROTTLE.maxFails - 1} failures: still allowed`, !(await isThrottled(db.sql, k)));
  await recordFailure(db.sql, k);
  check(`${LOGIN_THROTTLE.maxFails} failures: throttled`, await isThrottled(db.sql, k));
  db.clock.now += LOGIN_THROTTLE.windowMin * 60_000 + 1000;
  check('window passes: allowed again', !(await isThrottled(db.sql, k)));
  await recordFailure(db.sql, k);
  check('new window starts from one', db.attempts.get(k)?.fails === 1);
  await clearFailures(db.sql, k);
  check('success clears the counter', !db.attempts.has(k));

  finish('account');
}

void main();
