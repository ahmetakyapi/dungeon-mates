// ==========================================
// Dungeon Mates — Üyelik (istemci)
//
// Oturum httpOnly çerezde; tarayıcı yalnız görünen hesabı bilir. Sayfa
// başına bir kez `/api/auth/me` sorulur, bütün bileşenler aynı sonucu
// paylaşır (`useAccount`). Son bilinen hesap localStorage'da durur, böylece
// ad ilk boyamadan hemen sonra görünür; sunucunun cevabı onu düzeltir.
// Giriş ve çıkış yerel profil kimliğini de değiştirir (src/lib/profile.ts).
// ==========================================

import { useEffect, useState } from 'react';
import {
  AUTH_ERROR_TEXT, PASSWORD_PROBLEM_TEXT, USERNAME_PROBLEM_TEXT, isAuthError,
  type AccountInfo, type PasswordProblem, type UsernameProblem,
} from '../../shared/account';
import { isProfileId } from '../../shared/leaderboard';
import { adoptAccountProfile, getProfileId, leaveAccountProfile } from './profile';

const CACHE_KEY = 'dungeon-mates-account-v1';

/** loading: henüz bilinmiyor · off: hesap sistemi kapalı (veritabanı yok) · anon · in */
export type AccountState =
  | { status: 'loading'; account: null }
  | { status: 'off'; account: null }
  | { status: 'anon'; account: null }
  | { status: 'in'; account: AccountInfo };

const LOADING: AccountState = { status: 'loading', account: null };

let current: AccountState = LOADING;
let request: Promise<void> | null = null;
const listeners = new Set<(s: AccountState) => void>();

function publish(next: AccountState): void {
  current = next;
  try {
    if (next.status === 'in') localStorage.setItem(CACHE_KEY, JSON.stringify(next.account));
    else if (next.status !== 'loading') localStorage.removeItem(CACHE_KEY);
  } catch { /* depolama kapalı */ }
  for (const fn of listeners) fn(next);
}

function readCache(): AccountInfo | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<AccountInfo>;
    return typeof v.username === 'string' && isProfileId(v.profileId) ? { username: v.username, profileId: v.profileId } : null;
  } catch {
    return null;
  }
}

function refresh(): Promise<void> {
  request ??= fetch('/api/auth/me', { cache: 'no-store', credentials: 'same-origin' })
    .then(async (res) => {
      if (!res.ok) throw new Error(String(res.status));
      const body = (await res.json()) as { account?: AccountInfo | null; available?: boolean };
      if (body.account && isProfileId(body.account.profileId)) {
        adoptAccountProfile(body.account.profileId);
        publish({ status: 'in', account: body.account });
      } else {
        publish(body.available === false ? { status: 'off', account: null } : { status: 'anon', account: null });
      }
    })
    .catch(() => {
      // Ağ yok ya da sunucu hatası: son bilinen hesapla devam (oturum çerezi duruyor olabilir).
      const cached = readCache();
      publish(cached ? { status: 'in', account: cached } : { status: 'anon', account: null });
      request = null;
    });
  return request;
}

/** Görünen hesap; ilk çağrıda sunucuya bir kez sorar. */
export function useAccount(): AccountState {
  const [state, setState] = useState<AccountState>(current);
  useEffect(() => {
    listeners.add(setState);
    if (current.status === 'loading') {
      const cached = readCache();
      if (cached) setState({ status: 'in', account: cached });
      void refresh();
    } else {
      setState(current);
    }
    return () => { listeners.delete(setState); };
  }, []);
  return state;
}

export type AuthOutcome = { ok: true; account: AccountInfo } | { ok: false; message: string; field?: 'username' | 'password' };

function messageOf(body: { error?: unknown; problem?: unknown }): { message: string; field?: 'username' | 'password' } {
  if (body.error === 'bad_username' && typeof body.problem === 'string' && body.problem in USERNAME_PROBLEM_TEXT) {
    return { message: USERNAME_PROBLEM_TEXT[body.problem as UsernameProblem], field: 'username' };
  }
  if (body.error === 'bad_password' && typeof body.problem === 'string' && body.problem in PASSWORD_PROBLEM_TEXT) {
    return { message: PASSWORD_PROBLEM_TEXT[body.problem as PasswordProblem], field: 'password' };
  }
  if (body.error === 'taken') return { message: AUTH_ERROR_TEXT.taken, field: 'username' };
  return { message: isAuthError(body.error) ? AUTH_ERROR_TEXT[body.error] : AUTH_ERROR_TEXT.server };
}

async function post(path: string, payload: Record<string, unknown>): Promise<AuthOutcome> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch {
    return { ok: false, message: 'Bağlantı kurulamadı. İnternetini kontrol edip yeniden dene.' };
  }
  const body = (await res.json().catch(() => ({}))) as { account?: AccountInfo; error?: unknown; problem?: unknown };
  if (res.ok && body.account && isProfileId(body.account.profileId)) return { ok: true, account: body.account };
  return { ok: false, ...messageOf(body) };
}

/** Hesap açar: bu cihazın profili (ve geçmiş seferleri) hesaba geçer. */
export async function signUp(username: string, password: string): Promise<AuthOutcome> {
  const out = await post('/api/auth/signup', { username, password, profileId: getProfileId() });
  if (out.ok) {
    adoptAccountProfile(out.account.profileId);
    publish({ status: 'in', account: out.account });
  }
  return out;
}

/** Giriş: bu cihaz bundan sonra hesabın profiliyle oynar. */
export async function logIn(username: string, password: string): Promise<AuthOutcome> {
  const out = await post('/api/auth/login', { username, password });
  if (out.ok) {
    adoptAccountProfile(out.account.profileId);
    publish({ status: 'in', account: out.account });
  }
  return out;
}

/** Çıkış: oturum silinir, cihaz anonim profiline döner (bkz. `leaveAccountProfile`). */
export async function logOut(): Promise<void> {
  const accountProfile = current.status === 'in' ? current.account.profileId : readCache()?.profileId ?? null;
  await fetch('/api/auth/logout', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json' },
    body: '{}',
  }).catch(() => undefined);
  leaveAccountProfile(accountProfile);
  publish({ status: 'anon', account: null });
}
