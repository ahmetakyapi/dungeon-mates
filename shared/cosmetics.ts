// ==========================================
// Dungeon Mates — Kahraman görünümleri (kozmetik)
//
// Sınıf başına üç görünüm: varsayılan + iki açılan. Yalnız görünüştür,
// oynanışa dokunmaz. Kimlik, sınıf ve Türkçe ad burada; açılma koşulu
// `progression.ts` → `cosmeticUnlocked` / `cosmeticRequirement`; çizim
// `src/game/renderer/ChibiHero.ts` → `SKINS`.
//
// Açılma şimdilik yerel ve onura dayalı: istemci seçimi sınıf seçimiyle
// gönderir, sunucu yalnız kimliğin o sınıfa ait olduğunu denetler
// (`isCosmeticFor`) ve `PlayerState.cosmetic` ile herkese yayar.
// ==========================================

import type { PlayerClass } from './classes';
import type { AchievementId } from './progression';

export type CosmeticId =
  | 'warrior_default' | 'warrior_night' | 'warrior_gold'
  | 'mage_default' | 'mage_ember' | 'mage_star'
  | 'archer_default' | 'archer_autumn' | 'archer_snow'
  | 'healer_default' | 'healer_rose' | 'healer_moon'
  | 'rogue_default' | 'rogue_fox' | 'rogue_viper'
  | 'alchemist_default' | 'alchemist_plum' | 'alchemist_venom';

export type CosmeticUnlock =
  | { kind: 'default' }
  | { kind: 'rank'; level: number }
  | { kind: 'achievement'; id: AchievementId };

export type CosmeticDef = {
  id: CosmeticId;
  cls: PlayerClass;
  /** Türkçe ad (Title Case). */
  name: string;
  /** Seçim kartındaki renk noktası. */
  swatch: string;
  unlock: CosmeticUnlock;
};

const D = { kind: 'default' } as const;

export const COSMETICS: Readonly<Record<CosmeticId, CosmeticDef>> = {
  warrior_default: { id: 'warrior_default', cls: 'warrior', name: 'Kızıl Muhafız', swatch: '#ec3c4c', unlock: D },
  warrior_night: { id: 'warrior_night', cls: 'warrior', name: 'Gece Nöbetçisi', swatch: '#3d4f86', unlock: { kind: 'rank', level: 4 } },
  warrior_gold: { id: 'warrior_gold', cls: 'warrior', name: 'Altın Şampiyon', swatch: '#ffd25e', unlock: { kind: 'achievement', id: 'clear_normal' } },
  mage_default: { id: 'mage_default', cls: 'mage', name: 'Mor Büyücü', swatch: '#7a4fe0', unlock: D },
  mage_ember: { id: 'mage_ember', cls: 'mage', name: 'Kor Cadısı', swatch: '#d8433a', unlock: { kind: 'rank', level: 6 } },
  mage_star: { id: 'mage_star', cls: 'mage', name: 'Yıldız Kâhini', swatch: '#2c3f8c', unlock: { kind: 'achievement', id: 'endless_15' } },
  archer_default: { id: 'archer_default', cls: 'archer', name: 'Orman Gezgini', swatch: '#3fae6b', unlock: D },
  archer_autumn: { id: 'archer_autumn', cls: 'archer', name: 'Güz Avcısı', swatch: '#d9782e', unlock: { kind: 'rank', level: 3 } },
  archer_snow: { id: 'archer_snow', cls: 'archer', name: 'Kar Tilkisi', swatch: '#dfeaf6', unlock: { kind: 'achievement', id: 'dailies_25' } },
  healer_default: { id: 'healer_default', cls: 'healer', name: 'Işık Rahibesi', swatch: '#fdfcff', unlock: D },
  healer_rose: { id: 'healer_rose', cls: 'healer', name: 'Gül Şifacı', swatch: '#f28cb0', unlock: { kind: 'rank', level: 5 } },
  healer_moon: { id: 'healer_moon', cls: 'healer', name: 'Ay Rahibesi', swatch: '#9c8fe0', unlock: { kind: 'achievement', id: 'revives_30' } },
  rogue_default: { id: 'rogue_default', cls: 'rogue', name: 'Gölge', swatch: '#2e3754', unlock: D },
  rogue_fox: { id: 'rogue_fox', cls: 'rogue', name: 'Kızıl Tilki', swatch: '#a8283c', unlock: { kind: 'rank', level: 7 } },
  rogue_viper: { id: 'rogue_viper', cls: 'rogue', name: 'Zümrüt Yılan', swatch: '#1f7a5a', unlock: { kind: 'achievement', id: 'kills_1000' } },
  alchemist_default: { id: 'alchemist_default', cls: 'alchemist', name: 'Pirinç Simyacı', swatch: '#f4b84a', unlock: D },
  alchemist_plum: { id: 'alchemist_plum', cls: 'alchemist', name: 'Erik İksirci', swatch: '#8a3f8c', unlock: { kind: 'rank', level: 9 } },
  alchemist_venom: { id: 'alchemist_venom', cls: 'alchemist', name: 'Zehir Ustası', swatch: '#1e6b6a', unlock: { kind: 'achievement', id: 'clear_hard' } },
};

/** Sınıf başına sıra: ilki varsayılan. Sıra, çizimin önbellek anahtarıdır (`cosmeticIndex`). */
export const CLASS_COSMETICS: Readonly<Record<PlayerClass, readonly CosmeticId[]>> = {
  warrior: ['warrior_default', 'warrior_night', 'warrior_gold'],
  mage: ['mage_default', 'mage_ember', 'mage_star'],
  archer: ['archer_default', 'archer_autumn', 'archer_snow'],
  healer: ['healer_default', 'healer_rose', 'healer_moon'],
  rogue: ['rogue_default', 'rogue_fox', 'rogue_viper'],
  alchemist: ['alchemist_default', 'alchemist_plum', 'alchemist_venom'],
};

/** Bir sınıfın en çok kaç görünümü olabilir (çizim önbelleği anahtar uzayı). */
export const MAX_COSMETICS_PER_CLASS = 4;

export const COSMETIC_IDS: readonly CosmeticId[] = Object.keys(COSMETICS) as CosmeticId[];

export function isCosmeticId(value: unknown): value is CosmeticId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(COSMETICS, value);
}

/** Kimlik geçerli ve bu sınıfa ait mi (sunucu doğrulaması). */
export function isCosmeticFor(value: unknown, cls: PlayerClass): value is CosmeticId {
  return isCosmeticId(value) && COSMETICS[value].cls === cls;
}

/** Görünümün sınıf içindeki sırası; bilinmeyen ya da başka sınıfınki 0 (varsayılan). */
export function cosmeticIndex(cls: PlayerClass, id: string | undefined | null): number {
  if (!id) return 0;
  const i = CLASS_COSMETICS[cls].indexOf(id as CosmeticId);
  return i < 0 ? 0 : i;
}

export const defaultCosmetic = (cls: PlayerClass): CosmeticId => CLASS_COSMETICS[cls][0];
