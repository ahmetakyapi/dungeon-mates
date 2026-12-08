// ==========================================
// Dungeon Mates — Cihaz Profili (liderlik tablosu)
//
// Hesap yok: her cihaz ilk açılışta bir nanoid alır ve localStorage'da tutar.
// Sınıf seçiminde sunucuya gider, sunucu doğrulayıp sefer özetine yazar
// (`PlayerRunStats.profileId`). Profil sayfası `/profile/<kimlik>`.
// ==========================================

import { nanoid } from 'nanoid';
import { isProfileId } from '../../shared/leaderboard';

const STORAGE_KEY = 'dungeon-mates-profile-id';

let cached: string | null = null;

/** Bu cihazın profil kimliği; depolama kapalıysa oturum boyunca aynı kalan geçici kimlik. */
export function getProfileId(): string {
  if (cached) return cached;
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (isProfileId(stored)) {
      cached = stored;
      return stored;
    }
    const fresh = nanoid();
    localStorage.setItem(STORAGE_KEY, fresh);
    cached = fresh;
    return fresh;
  } catch {
    cached = nanoid();
    return cached;
  }
}

export function profilePath(id: string = getProfileId()): string {
  return `/profile/${id}`;
}
