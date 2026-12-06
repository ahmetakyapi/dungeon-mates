// ==========================================
// Dungeon Mates — Seçilen kahraman görünümleri (yerel)
//
// Sınıf başına seçilen görünüm (`shared/cosmetics.ts`) tarayıcıda tutulur;
// sınıf seçimi onu sunucuya gönderir, sunucu `PlayerState.cosmetic` ile
// takıma yayar. Açılma yerel ve onura dayalı: kilitli bir görünüm kayıtta
// kalmışsa (kayıt silindi, başka cihaz) varsayılana düşülür.
// ==========================================

import type { PlayerClass } from '../../shared/classes';
import {
  CLASS_COSMETICS, defaultCosmetic, isCosmeticFor, type CosmeticId,
} from '../../shared/cosmetics';
import { cosmeticUnlocked, type ChallengeState } from '../../shared/progression';

const STORAGE_KEY = 'dungeon-mates-cosmetics-v1';

type Saved = Partial<Record<PlayerClass, CosmeticId>>;

function readAll(): Saved {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as unknown;
    return raw && typeof raw === 'object' ? (raw as Saved) : {};
  } catch {
    return {};
  }
}

/** Sınıfın seçili görünümü; kilitli ya da geçersizse varsayılan. */
export function loadCosmetic(cls: PlayerClass, state: ChallengeState | null): CosmeticId {
  const id = readAll()[cls];
  if (isCosmeticFor(id, cls) && cosmeticUnlocked(state, id)) return id;
  return defaultCosmetic(cls);
}

export function saveCosmetic(cls: PlayerClass, id: CosmeticId): void {
  if (!isCosmeticFor(id, cls)) return;
  const all = readAll();
  all[cls] = id;
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(all)); } catch { /* private mode */ }
}

/** Sınıfın görünümleri, açık / kilitli. */
export function cosmeticOptions(cls: PlayerClass, state: ChallengeState | null): { id: CosmeticId; unlocked: boolean }[] {
  return CLASS_COSMETICS[cls].map((id) => ({ id, unlocked: cosmeticUnlocked(state, id) }));
}
