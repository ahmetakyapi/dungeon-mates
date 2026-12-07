// ==========================================
// Dungeon Mates — kahraman yürüyüşü (duvar çarpışması, temas, köşe kaydırma)
//
// Sunucu (`Player.processInput`) ve istemcinin yerel tahmini
// (`src/game/renderer/LocalPredict.ts`) AYNI kodu çalıştırır: tahmin sunucunun
// yapacağını birebir yaptığı için düzeltme neredeyse hiç gerekmez. Sonuç yine
// sunucunun; istemci yalnız kendi kahramanının yürüyüşünü önden çizer.
// Saf fonksiyonlar, bellek ayırmaz.
// ==========================================

import type { TileType } from './entities';
import { CORNER_SLIDE } from './constants';

export type MutableVec = { x: number; y: number };

/** Kare gövde (yarıçap `r`, karo) duvara / boşluğa / kilitli kapıya değiyor mu? */
export function bodyHitsWall(tiles: TileType[][], x: number, y: number, r: number): boolean {
  const h = tiles.length;
  const w = tiles[0]?.length ?? 0;
  const x0 = Math.floor(x - r);
  const y0 = Math.floor(y - r);
  const x1 = Math.floor(x + r);
  const y1 = Math.floor(y + r);
  if (x0 < 0 || y0 < 0 || x1 >= w || y1 >= h) return true;
  const t00 = tiles[y0][x0];
  if (t00 === 'wall' || t00 === 'void' || t00 === 'door_sealed') return true;
  const t10 = tiles[y0][x1];
  if (t10 === 'wall' || t10 === 'void' || t10 === 'door_sealed') return true;
  const t01 = tiles[y1][x0];
  if (t01 === 'wall' || t01 === 'void' || t01 === 'door_sealed') return true;
  const t11 = tiles[y1][x1];
  if (t11 === 'wall' || t11 === 'void' || t11 === 'door_sealed') return true;
  return false;
}

/**
 * Takılan adımın serbest kısmı kadar ilerle (ikiye bölme): eskiden kahraman
 * duvardan bir adım (~0,2 karo) geride kalıyordu, duvarlar yapışkan geliyordu.
 */
function toContact(tiles: TileType[][], p: MutableVec, axis: 0 | 1, step: number, r: number): void {
  const px = p.x, py = p.y;
  let lo = 0, hi = 1;
  for (let i = 0; i < 6; i++) {
    const mid = (lo + hi) * 0.5;
    const blocked = axis === 0 ? bodyHitsWall(tiles, px + step * mid, py, r) : bodyHitsWall(tiles, px, py + step * mid, r);
    if (blocked) hi = mid; else lo = mid;
  }
  if (lo <= 0) return;
  if (axis === 0) p.x = px + step * lo; else p.y = py + step * lo;
}

/**
 * `axis` boyunca `step` duvara çarptı: en çok `CORNER_SLIDE.reach` yana
 * kayınca açılıyorsa o yana bir adım (en çok `maxStep`) kay — kapı ağzının
 * köşesine yapışmak yerine döner. En yakın açık kayma kazanır; eşitlikte kalır.
 */
function cornerSlide(tiles: TileType[][], p: MutableVec, axis: 0 | 1, step: number, maxStep: number, r: number): void {
  const px = p.x, py = p.y;
  const probe = 0.05;
  for (let off = probe; off <= CORNER_SLIDE.reach + 1e-6; off += probe) {
    let dir = 0;
    for (let s = -1; s <= 1; s += 2) {
      const sx = axis === 0 ? px : px + s * off;
      const sy = axis === 0 ? py + s * off : py;
      if (bodyHitsWall(tiles, sx, sy, r)) continue;
      if (bodyHitsWall(tiles, axis === 0 ? sx + step : sx, axis === 0 ? sy : sy + step, r)) continue;
      dir = dir === 0 ? s : 2;
    }
    if (dir === 0) continue;
    if (dir === 2) return;
    const slide = Math.min(maxStep, off) * dir;
    const nx = axis === 0 ? px : px + slide;
    const ny = axis === 0 ? py + slide : py;
    if (!bodyHitsWall(tiles, nx, ny, r)) { p.x = nx; p.y = ny; }
    return;
  }
}

/**
 * Bir yürüyüş adımı: önce x, sonra y; çarpan eksen duvara kadar ilerler,
 * neredeyse düz yürüyüşte köşe kaydırma. `mx/my`: bu adımın yönü (birim ya da
 * daha kısa), `stepLen`: tam girdide adım boyu (karo).
 */
export function moveBody(tiles: TileType[][], p: MutableVec, mx: number, my: number, stepLen: number, r: number): void {
  const sx = mx * stepLen, sy = my * stepLen;
  let blockedX = false;
  if (sx !== 0) {
    if (!bodyHitsWall(tiles, p.x + sx, p.y, r)) p.x += sx;
    else { blockedX = true; toContact(tiles, p, 0, sx, r); }
  }
  let blockedY = false;
  if (sy !== 0) {
    if (!bodyHitsWall(tiles, p.x, p.y + sy, r)) p.y += sy;
    else { blockedY = true; toContact(tiles, p, 1, sy, r); }
  }
  if (blockedX && Math.abs(my) < Math.abs(mx) * CORNER_SLIDE.inputSlack) cornerSlide(tiles, p, 0, sx, stepLen, r);
  else if (blockedY && Math.abs(mx) < Math.abs(my) * CORNER_SLIDE.inputSlack) cornerSlide(tiles, p, 1, sy, stepLen, r);
}
