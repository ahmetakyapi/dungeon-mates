// ==========================================
// Dungeon Mates — Cihaz Profili (liderlik tablosu)
//
// Her cihaz ilk açılışta bir nanoid alır ve localStorage'da tutar. Sınıf
// seçiminde sunucuya gider, sunucu doğrulayıp sefer özetine yazar
// (`PlayerRunStats.profileId`). Profil sayfası `/profile/<kimlik>`.
//
// [account] Üyelik (src/lib/account.ts) bu kimliğin üstüne kurulur: hesap açılınca
// cihazın kimliği hesabın olur; başka cihazda girişte yerel kimlik hesabınkine
// döner ve önceki cihaz kimliği ayrı anahtarda saklanır, çıkışta o geri gelir.
// ==========================================

import { nanoid } from 'nanoid';
import { isProfileId } from '../../shared/leaderboard';

const STORAGE_KEY = 'dungeon-mates-profile-id';
/** Girişten önce bu cihazın kullandığı anonim kimlik (çıkışta geri gelir). */
const DEVICE_KEY = 'dungeon-mates-device-profile-id';

/** Yalnız depolama kapalıyken: oturum boyunca aynı kalan geçici kimlik. */
let fallback: string | null = null;

/**
 * Bu cihazın profil kimliği. Her çağrıda depodan okunur: başka sekmede giriş
 * ya da çıkış olursa (lobi profil sayfasını yeni sekmede açar) bu sekme de
 * yeni kimliği gönderir.
 */
export function getProfileId(): string {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (isProfileId(stored)) return stored;
    const fresh = nanoid();
    localStorage.setItem(STORAGE_KEY, fresh);
    return fresh;
  } catch {
    fallback ??= nanoid();
    return fallback;
  }
}

/** Girişte: yerel kimlik hesabınki olur, önceki anonim kimlik bir kez saklanır. */
export function adoptAccountProfile(accountProfileId: string): void {
  if (!isProfileId(accountProfileId)) return;
  try {
    const current = localStorage.getItem(STORAGE_KEY);
    if (current === accountProfileId) return;
    if (isProfileId(current) && !isProfileId(localStorage.getItem(DEVICE_KEY))) localStorage.setItem(DEVICE_KEY, current);
    localStorage.setItem(STORAGE_KEY, accountProfileId);
  } catch {
    fallback = accountProfileId;
  }
}

/**
 * Çıkışta: cihaz girişten önceki anonim kimliğine döner; hesap bu cihazda
 * açıldıysa (önceki kimlik hesabın kendisi) yeni, boş bir anonim kimlik alır.
 * Böylece çıkıştan sonraki seferler hesaba yazılmaz.
 */
export function leaveAccountProfile(accountProfileId: string | null): void {
  try {
    const previous = localStorage.getItem(DEVICE_KEY);
    localStorage.removeItem(DEVICE_KEY);
    const next = isProfileId(previous) && previous !== accountProfileId ? previous : nanoid();
    localStorage.setItem(STORAGE_KEY, next);
  } catch {
    fallback = nanoid();
  }
}

export function profilePath(id: string = getProfileId()): string {
  return `/profile/${id}`;
}
