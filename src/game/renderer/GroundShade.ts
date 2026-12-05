// Ground shading: the smooth layer over the baked tiles.
//
// The tile rasteriser (SpriteRenderer.drawTile) lays the painted surfaces in
// 16 px cells, and every edge it used to draw — wall lips, rims, the shadow a
// wall throws on the floor — was a stack of 1-logical-pixel bands. At the
// frame's backing density (2-3 px per logical px) those read as blocky steps
// next to the vector heroes. This pass draws the same structure as vector
// shapes and gradient strips, at whatever density the target is scaled to:
//
//   - floor: ambient occlusion under and beside walls (a soft falloff instead
//     of stepped bands), small dark corners at inner corners, a warm glow
//     beside lava, and low-frequency tone patches that break the texture's
//     repeat so no tiling grid shows;
//   - wall faces: a lit cap lip with a hairline highlight, the overhang shadow
//     under it, the face darkening toward the ground, bevels where a face ends;
//   - wall tops: a crisp lit rim wherever the top drops into a room, and a
//     depth gradient toward buried rock.
//
// It runs at bake time only (GroundCache chunks, and the per-tile fallback for
// a chunk that could not be baked yet), so it costs nothing per frame. The
// gradient sprites are made once and reused; drawing them is a drawImage each.
import type { TileType } from '../../../shared/types';
import { TILE_SIZE } from '../../../shared/types';
import type { FloorTheme } from '../../../shared/palette';

const T = TILE_SIZE;

type Dir = 0 | 1 | 2 | 3; // fades toward: 0 down, 1 up, 2 right, 3 left
const strips = new Map<string, HTMLCanvasElement>();
let blobDark: HTMLCanvasElement | null = null;
let blobLight: HTMLCanvasElement | null = null;
let cornerBlob: HTMLCanvasElement | null = null;

/** A 64 px gradient strip, opaque `color` at its origin edge easing out to nothing. */
function strip(color: string, dir: Dir): HTMLCanvasElement | null {
  const key = `${color}|${dir}`;
  const hit = strips.get(key);
  if (hit) return hit;
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  const vertical = dir < 2;
  c.width = vertical ? 4 : 64;
  c.height = vertical ? 64 : 4;
  const g = c.getContext('2d');
  if (!g) return null;
  const grad = vertical
    ? g.createLinearGradient(0, dir === 0 ? 0 : 64, 0, dir === 0 ? 64 : 0)
    : g.createLinearGradient(dir === 2 ? 0 : 64, 0, dir === 2 ? 64 : 0, 0);
  // Ease-out: most of the darkness hugs the edge, the tail is long and faint.
  const rgb = hexRgb(color);
  const stops = [0, 0.12, 0.3, 0.55, 0.8, 1];
  for (const s of stops) {
    const a = Math.pow(1 - s, 2.2);
    grad.addColorStop(s, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${a.toFixed(3)})`);
  }
  g.fillStyle = grad;
  g.fillRect(0, 0, c.width, c.height);
  strips.set(key, c);
  return c;
}

function radial(inner: string, size = 64): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const g = c.getContext('2d');
  if (!g) return null;
  const h = size / 2;
  const grad = g.createRadialGradient(h, h, 0, h, h, h);
  const rgb = hexRgb(inner);
  grad.addColorStop(0, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},1)`);
  grad.addColorStop(0.45, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0.55)`);
  grad.addColorStop(1, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0)`);
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return c;
}

function hexRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((x) => x + x).join('') : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function hash2(x: number, y: number): number {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

const isSolid = (t: TileType | undefined): boolean => t === undefined || t === 'wall' || t === 'void';
const isGround = (t: TileType | undefined): boolean => t !== undefined && t !== 'wall' && t !== 'void';

const SHADOW = '#04050a';
const LAVA_GLOW = '#ff7a2e';

/** Tone patches: one soft blob per cell of this size (world px). */
const PATCH = 44;

/**
 * Shade the ground tiles of [tx0, tx1) × [ty0, ty1) into `g`, whose transform
 * maps world px to its pixels. `act` 0-2 picks the per-act patch strength.
 */
export function shadeGround(
  g: CanvasRenderingContext2D, tiles: TileType[][], width: number, height: number,
  tx0: number, ty0: number, tx1: number, ty1: number, theme: FloorTheme, act: number,
): void {
  if (typeof document === 'undefined') return;
  const down = strip(SHADOW, 0), up = strip(SHADOW, 1), right = strip(SHADOW, 2), left = strip(SHADOW, 3);
  if (!down || !up || !right || !left) return;
  if (!blobDark) blobDark = radial('#000000');
  if (!blobLight) blobLight = radial('#ffffff');
  if (!cornerBlob) cornerBlob = radial(SHADOW, 32);
  const prevSmooth = g.imageSmoothingEnabled;
  g.imageSmoothingEnabled = true;
  const at = (x: number, y: number): TileType | undefined =>
    x < 0 || y < 0 || x >= width || y >= height ? undefined : tiles[y]?.[x];

  // ---- 1. Tone patches on the ground, clipped to ground tiles ----
  g.save();
  g.beginPath();
  let any = false;
  for (let ty = ty0; ty < ty1; ty++) {
    let run = -1;
    for (let tx = tx0; tx <= tx1; tx++) {
      const ground = tx < tx1 && isGround(at(tx, ty));
      if (ground && run < 0) run = tx;
      if (!ground && run >= 0) { g.rect(run * T, ty * T, (tx - run) * T, T); run = -1; any = true; }
    }
  }
  if (any && blobDark && blobLight) {
    g.clip();
    const strength = act === 0 ? 1 : act === 1 ? 1.15 : 0.9;
    const wx0 = tx0 * T - PATCH * 1.5, wy0 = ty0 * T - PATCH * 1.5;
    const wx1 = tx1 * T + PATCH * 1.5, wy1 = ty1 * T + PATCH * 1.5;
    for (let cy = Math.floor(wy0 / PATCH); cy <= Math.floor(wy1 / PATCH); cy++) {
      for (let cx = Math.floor(wx0 / PATCH); cx <= Math.floor(wx1 / PATCH); cx++) {
        const h = hash2(cx + 911, cy + 377);
        const px = (cx + ((h & 255) / 255)) * PATCH;
        const py = (cy + (((h >> 8) & 255) / 255)) * PATCH;
        const r = PATCH * (0.7 + ((h >> 16) & 127) / 127 * 0.9);
        const light = ((h >> 24) & 7) === 0;
        g.globalAlpha = (light ? 0.05 : 0.07 + ((h >> 27) & 3) * 0.025) * strength;
        g.drawImage(light ? blobLight : blobDark, px - r, py - r, r * 2, r * 2);
      }
    }
  }
  g.restore();

  // ---- 2. Per-tile structure ----
  const hi = theme.wall[3];
  const lit = theme.wall[2];
  const mortar = theme.mortar;
  for (let ty = ty0; ty < ty1; ty++) {
    for (let tx = tx0; tx < tx1; tx++) {
      const t = at(tx, ty);
      if (t === undefined || t === 'void') continue;
      const x = tx * T, y = ty * T;
      const n = at(tx, ty - 1), s = at(tx, ty + 1), e = at(tx + 1, ty), w = at(tx - 1, ty);
      if (t !== 'wall') {
        // ---- Ground: occlusion from the walls around it ----
        const sN = isSolid(n), sS = isSolid(s), sE = isSolid(e), sW = isSolid(w);
        if (sN) {
          g.globalAlpha = 0.6; g.drawImage(down, x, y, T, 12);
          g.globalAlpha = 0.35; g.drawImage(down, x, y, T, 3.5);
        }
        if (sW) { g.globalAlpha = 0.42; g.drawImage(right, x, y, 6.5, T); }
        if (sE) { g.globalAlpha = 0.42; g.drawImage(left, x + T - 6.5, y, 6.5, T); }
        if (sS) { g.globalAlpha = 0.34; g.drawImage(up, x, y + T - 4, T, 4); }
        // Inner corners the cardinal strips miss: a wall only diagonally away.
        if (cornerBlob) {
          if (!sN && !sW && isSolid(at(tx - 1, ty - 1))) { g.globalAlpha = 0.4; g.drawImage(cornerBlob, x - 7, y - 7, 14, 14); }
          if (!sN && !sE && isSolid(at(tx + 1, ty - 1))) { g.globalAlpha = 0.4; g.drawImage(cornerBlob, x + T - 7, y - 7, 14, 14); }
        }
        // Lava beside the floor warms its edge (lava itself is drawn per frame).
        if (t === 'floor') {
          const lN = n === 'lava', lS = s === 'lava', lE = e === 'lava', lW = w === 'lava';
          if (lN || lS || lE || lW) {
            const op = g.globalCompositeOperation;
            g.globalCompositeOperation = 'lighter';
            if (lN) { const st = strip(LAVA_GLOW, 0); if (st) { g.globalAlpha = 0.3; g.drawImage(st, x, y, T, 10); } }
            if (lS) { const st = strip(LAVA_GLOW, 1); if (st) { g.globalAlpha = 0.3; g.drawImage(st, x, y + T - 10, T, 10); } }
            if (lW) { const st = strip(LAVA_GLOW, 2); if (st) { g.globalAlpha = 0.3; g.drawImage(st, x, y, 10, T); } }
            if (lE) { const st = strip(LAVA_GLOW, 3); if (st) { g.globalAlpha = 0.3; g.drawImage(st, x + T - 10, y, 10, T); } }
            g.globalCompositeOperation = op;
          }
        }
        continue;
      }

      const openS = isGround(s), openN = isGround(n), openE = isGround(e), openW = isGround(w);
      if (openS) {
        // ---- Wall face ----
        // Darkens toward the ground; a breath of light just under the lip.
        g.globalAlpha = 0.5; g.drawImage(up, x, y + 3, T, T - 3);
        g.globalAlpha = 0.07; g.fillStyle = '#ffffff'; g.fillRect(x, y + 2.2, T, 2.4);
        // Cap lip: the top edge of the wall catching the light.
        g.globalAlpha = 1;
        g.fillStyle = lit; g.fillRect(x, y, T, 2.1);
        g.fillStyle = hi; g.fillRect(x, y, T, 0.75);
        g.globalAlpha = 0.5; g.fillStyle = '#ffffff'; g.fillRect(x, y, T, 0.34);
        // Overhang shadow under the lip.
        g.globalAlpha = 0.55; g.fillStyle = SHADOW; g.fillRect(x, y + 2.1, T, 0.6);
        g.globalAlpha = 0.4; g.drawImage(down, x, y + 2.7, T, 3);
        // Contact line where the face meets the floor.
        g.globalAlpha = 0.7; g.fillStyle = SHADOW; g.fillRect(x, y + T - 0.7, T, 0.7);
        // Ends of a face: a lit bevel on the left, a shaded one on the right.
        if (openW) {
          g.globalAlpha = 0.6; g.fillStyle = lit; g.fillRect(x, y + 2.1, 0.7, T - 2.8);
          g.globalAlpha = 0.5; g.fillStyle = mortar; g.fillRect(x, y, 0.35, T);
        }
        if (openE) {
          g.globalAlpha = 0.55; g.fillStyle = SHADOW; g.fillRect(x + T - 1, y + 2.1, 1, T - 2.1);
          g.globalAlpha = 0.25; g.drawImage(left, x + T - 4, y + 2.1, 4, T - 2.1);
        }
        g.globalAlpha = 1;
        continue;
      }

      // ---- Wall top ----
      const buried = !openN && !openE && !openW;
      if (buried) {
        // Depth: rock that is buried on every side but near an edge eases into
        // the dark mass instead of meeting it in a hard step.
        continue;
      }
      // Toward buried rock the top falls into shadow.
      if (!openN && isSolid(n) && !isGround(at(tx, ty - 2))) { g.globalAlpha = 0.28; g.drawImage(down, x, y, T, 6); }
      if (!openW && openE) { g.globalAlpha = 0.3; g.drawImage(right, x, y, 5, T); }
      if (!openE && openW) { g.globalAlpha = 0.3; g.drawImage(left, x + T - 5, y, 5, T); }
      // Rims where the top drops into a room: dark seam outside, lit line inside,
      // a short bevel glow.
      g.globalAlpha = 1;
      if (openN) {
        g.fillStyle = mortar; g.fillRect(x, y, T, 0.5);
        g.fillStyle = hi; g.globalAlpha = 0.9; g.fillRect(x, y + 0.5, T, 0.8);
        const st = strip('#ffffff', 0); if (st) { g.globalAlpha = 0.1; g.drawImage(st, x, y + 1.3, T, 3); }
      }
      if (openW) {
        g.globalAlpha = 1; g.fillStyle = mortar; g.fillRect(x, y, 0.5, T);
        g.fillStyle = lit; g.globalAlpha = 0.85; g.fillRect(x + 0.5, y, 0.75, T);
        const st = strip('#ffffff', 2); if (st) { g.globalAlpha = 0.07; g.drawImage(st, x + 1.25, y, 3, T); }
      }
      if (openE) {
        g.globalAlpha = 1; g.fillStyle = mortar; g.fillRect(x + T - 0.5, y, 0.5, T);
        g.fillStyle = hi; g.globalAlpha = 0.7; g.fillRect(x + T - 1.25, y, 0.75, T);
      }
      g.globalAlpha = 1;
    }
  }
  g.globalAlpha = 1;
  g.imageSmoothingEnabled = prevSmooth;
}
