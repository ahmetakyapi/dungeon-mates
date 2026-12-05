// ==========================================
// Dungeon Mates — Harita Yerleşimleri
//
// Her kat eskiden aynı şekildeydi: BSP dikdörtgenleri ve aralarında koridorlar;
// katlar arasında değişen tek şey renkti. Burada katın iskeleti seçilir.
// Üretim `server/dungeon/DungeonGenerator.ts`te; bu dosya yalnız adları ve
// hangi katın hangi iskeleti aldığını tutar (istemci de adı gösterebilsin diye).
//
//   classic   : odalar ve koridorlar (eski düzen)
//   cavern    : hücresel otomatla oyulmuş mağaralar, kıvrımlı tüneller
//   hall      : sütunlu birkaç büyük salon ve yan şapeller
//   labyrinth : dar dehlizler, küçük mahzen hücreleri, ganimetli çıkmazlar
//   islands   : su ya da lav üstünde platform odalar, aralarında köprüler
//   ring      : ortadaki boss salonunu çevreleyen halka galeri
//   gauntlet  : Boss Koşusu'nun küçük arenası (giriş, sunak, boss salonu)
// ==========================================

import type { Rng } from './rng';

export type LayoutId = 'classic' | 'cavern' | 'hall' | 'labyrinth' | 'islands' | 'ring' | 'gauntlet';

export const LAYOUT_INFO: Record<LayoutId, { name: string; description: string }> = {
  classic: { name: 'Odalar', description: 'Odalar ve koridorlar' },
  cavern: { name: 'Mağara', description: 'Oyulmuş mağaralar, kıvrımlı tüneller' },
  hall: { name: 'Büyük Salon', description: 'Sütunlu salonlar ve yan şapeller' },
  labyrinth: { name: 'Dehliz', description: 'Dar dehlizler ve mahzen hücreleri' },
  islands: { name: 'Adalar', description: 'Sıvının üstünde platformlar ve köprüler' },
  ring: { name: 'Halka', description: 'Boss salonunu çevreleyen galeri' },
  gauntlet: { name: 'Arena', description: 'Giriş, sunak ve boss salonu' },
};

/**
 * Kat temasına göre yerleşim ağırlıkları (tema katı 1-10). İlk sıradaki, katın
 * "asıl" yerleşimi; diğerleri aynı katın her seferde aynı çıkmaması için.
 * Kat 1 her zaman klasik: oyunu ilk açan kişi önce temel düzeni görür.
 */
export const LAYOUT_WEIGHTS_BY_FLOOR: Readonly<Record<number, ReadonlyArray<readonly [LayoutId, number]>>> = {
  1: [['classic', 1]],
  2: [['labyrinth', 0.6], ['classic', 0.4]],
  3: [['hall', 0.6], ['ring', 0.4]],
  4: [['classic', 0.45], ['hall', 0.3], ['islands', 0.25]],
  5: [['cavern', 0.7], ['ring', 0.3]],
  6: [['labyrinth', 0.6], ['cavern', 0.4]],
  7: [['cavern', 0.5], ['islands', 0.5]],
  8: [['islands', 1]],
  9: [['hall', 0.5], ['labyrinth', 0.5]],
  10: [['ring', 1]],
};

export function pickLayout(themeFloor: number, rng: Rng): LayoutId {
  const table = LAYOUT_WEIGHTS_BY_FLOOR[themeFloor] ?? LAYOUT_WEIGHTS_BY_FLOOR[1];
  let total = 0;
  for (const [, w] of table) total += w;
  let roll = rng() * total;
  for (const [id, w] of table) {
    roll -= w;
    if (roll <= 0) return id;
  }
  return table[0][0];
}
