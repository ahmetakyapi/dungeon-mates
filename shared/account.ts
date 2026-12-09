// ==========================================
// Dungeon Mates — Üyelik (saf kurallar)
//
// Kullanıcı adı ve şifre biçimi, eşsizlik anahtarı, oturum süresi, deneme
// sınırı ve oyuncuya görünen hata metinleri. Next API yolları, hesap sayfası
// ve denetim betiği (scripts/account-check.ts) aynı kuralları buradan okur.
// Burada ağ, veritabanı ya da şifreleme yok (o kısım src/lib/account-store.ts).
// ==========================================

export const USERNAME_MIN = 3;
export const USERNAME_MAX = 20;
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;

/** Oturum çerezinin ömrü. */
export const SESSION_DAYS = 60;
export const SESSION_COOKIE = 'dm_session';

/** Giriş denemesi sınırı: aynı adres + kullanıcı adı için pencere başına başarısız deneme. */
export const LOGIN_THROTTLE = { maxFails: 8, windowMin: 15 } as const;
/** Aynı adresten saatte açılabilecek hesap (sunucu örneği başına). */
export const SIGNUP_PER_HOUR = 6;

/** Harf (Türkçe dahil), rakam, alt çizgi, nokta, tire; harf ya da rakamla başlar ve biter. */
const USERNAME_RE = /^[A-Za-z0-9ÇĞİÖŞÜçğıöşü](?:[A-Za-z0-9ÇĞİÖŞÜçğıöşü_.-]*[A-Za-z0-9ÇĞİÖŞÜçğıöşü])?$/;
const HAS_LETTER_RE = /[A-Za-zÇĞİÖŞÜçğıöşü]/;
const SEPARATOR_RUN_RE = /[_.-]{2,}/;

const FOLD: Record<string, string> = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u' };

/**
 * Eşsizlik anahtarı: Türkçe küçük harf, sonra aksan katlaması. "Şahin",
 * "SAHİN" ve "sahin" aynı hesaptır; birbirine benzeyen iki ad açılamaz.
 */
export function usernameKey(name: string): string {
  return name.trim().toLocaleLowerCase('tr-TR').replace(/[çğıöşü]/g, (c) => FOLD[c] ?? c);
}

export type UsernameProblem = 'short' | 'long' | 'chars' | 'letter' | 'separators';

export function usernameProblem(raw: unknown): UsernameProblem | null {
  if (typeof raw !== 'string') return 'short';
  const name = raw.trim();
  const len = Array.from(name).length;
  if (len < USERNAME_MIN) return 'short';
  if (len > USERNAME_MAX) return 'long';
  if (!USERNAME_RE.test(name)) return 'chars';
  if (!HAS_LETTER_RE.test(name)) return 'letter';
  if (SEPARATOR_RUN_RE.test(name)) return 'separators';
  return null;
}

export type PasswordProblem = 'short' | 'long' | 'same';

export function passwordProblem(raw: unknown, username?: string): PasswordProblem | null {
  if (typeof raw !== 'string' || raw.length < PASSWORD_MIN) return 'short';
  if (raw.length > PASSWORD_MAX) return 'long';
  if (username && usernameKey(raw) === usernameKey(username)) return 'same';
  return null;
}

export const USERNAME_HINT = `${USERNAME_MIN}-${USERNAME_MAX} karakter: harf, rakam, alt çizgi, nokta ya da tire`;
export const PASSWORD_HINT = `En az ${PASSWORD_MIN} karakter`;

export const USERNAME_PROBLEM_TEXT: Record<UsernameProblem, string> = {
  short: `Kullanıcı adı en az ${USERNAME_MIN} karakter olmalı.`,
  long: `Kullanıcı adı en çok ${USERNAME_MAX} karakter olabilir.`,
  chars: 'Kullanıcı adında yalnız harf, rakam, alt çizgi, nokta ve tire olabilir; harf ya da rakamla başlayıp bitmeli.',
  letter: 'Kullanıcı adında en az bir harf olmalı.',
  separators: 'Alt çizgi, nokta ve tire yan yana gelemez.',
};

export const PASSWORD_PROBLEM_TEXT: Record<PasswordProblem, string> = {
  short: `Şifre en az ${PASSWORD_MIN} karakter olmalı.`,
  long: `Şifre en çok ${PASSWORD_MAX} karakter olabilir.`,
  same: 'Şifre kullanıcı adıyla aynı olamaz.',
};

/** API yollarının hata kodları ve oyuncuya görünen karşılıkları. */
export type AuthError =
  | 'bad_request' | 'bad_username' | 'bad_password' | 'taken' | 'wrong' | 'throttled'
  | 'rate_limited' | 'no_database' | 'server';

export const AUTH_ERROR_TEXT: Record<AuthError, string> = {
  bad_request: 'İstek okunamadı. Sayfayı yenileyip yeniden dene.',
  bad_username: 'Kullanıcı adı uygun değil.',
  bad_password: 'Şifre uygun değil.',
  taken: 'Bu kullanıcı adı alınmış. Başka bir ad dene.',
  wrong: 'Kullanıcı adı ya da şifre yanlış.',
  throttled: `Çok fazla deneme yapıldı. ${LOGIN_THROTTLE.windowMin} dakika sonra yeniden dene.`,
  rate_limited: 'Bu bağlantıdan kısa sürede çok fazla hesap açıldı. Biraz sonra yeniden dene.',
  no_database: 'Hesap sistemi şu an kapalı: kayıt defteri bağlı değil. Oynamaya devam edebilirsin, seferlerin bu cihazda birikir.',
  server: 'Kayıt defterine ulaşamadık. Birkaç dakika sonra yeniden dene.',
};

export function isAuthError(v: unknown): v is AuthError {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(AUTH_ERROR_TEXT, v);
}

/** Oturum belirteci: 32 bayt, base64url (43 karakter). */
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
export function isSessionToken(v: unknown): v is string {
  return typeof v === 'string' && TOKEN_RE.test(v);
}

/** İstemciye giden hesap bilgisi (gizli bir şey yok). */
export type AccountInfo = { username: string; profileId: string };

/** Giriş sonrası dönüş adresi: yalnız bu sitenin bir yolu. */
export function safeNextPath(v: unknown): string | null {
  if (typeof v !== 'string' || v.length > 200) return null;
  if (!v.startsWith('/') || v.startsWith('//') || v.includes('\\')) return null;
  return v;
}
