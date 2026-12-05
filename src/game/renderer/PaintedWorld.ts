// Hand-painted ground, wall and lava textures (public/art/world, see
// public/art/CREDITS.md). The procedural tile code still lays out the dungeon —
// shadows, cap lips, rims, torches — and this supplies the surface it paints on.
//
// Each texture is a seamless square that spans `tiles` dungeon tiles, so a
// tile at (tx, ty) shows cell (tx mod tiles, ty mod tiles) and neighbours line
// up into one continuous surface instead of a repeated stamp.
import { TILE_SIZE } from '../../../shared/types';

/** Backing pixels per logical pixel for anything drawn from painted art. */
export const HD = 3;

export type PaintedKind = 'floor' | 'wall' | 'top' | 'lava';

const ACT_NAMES = ['crypt', 'cavern', 'fire'] as const;
const CELL = TILE_SIZE * HD;

type Sheet = { img: HTMLImageElement; tiles: number; ready: boolean };

const sheets = new Map<string, Sheet>();
const listeners = new Set<() => void>();
let started = false;
let version = 0;

const SOURCES: ReadonlyArray<readonly [string, number]> = [
  ['floor_crypt', 8], ['floor_cavern', 6], ['floor_fire', 2],
  ['wall_crypt', 4], ['wall_cavern', 4], ['wall_fire', 2],
  ['top_crypt', 2], ['top_cavern', 6], ['top_fire', 2],
  ['lava', 6],
];

/** Start loading once; `onChange` fires each time a texture becomes usable. */
export function loadPaintedWorld(onChange?: () => void): void {
  if (onChange) listeners.add(onChange);
  if (started || typeof Image === 'undefined') return;
  started = true;
  for (const [name, tiles] of SOURCES) {
    const img = new Image();
    const sheet: Sheet = { img, tiles, ready: false };
    sheets.set(name, sheet);
    img.onload = () => {
      sheet.ready = true;
      version += 1;
      for (const fn of listeners) fn();
    };
    img.src = `/art/world/${name}.webp`;
  }
}

export function unlistenPaintedWorld(onChange: () => void): void {
  listeners.delete(onChange);
}

/** Bumps whenever a texture arrives; cache keys carry it so stale tiles drop out. */
export function paintedVersion(): number {
  return version;
}

/** Which of the three acts' texture sets a floor uses. */
export function paintedAct(floor: number): number {
  const f = ((Math.max(1, floor) - 1) % 10) + 1;
  return f <= 4 ? 0 : f <= 7 ? 1 : 2;
}

/**
 * Paint one tile's worth of texture at (x, y) in the caller's logical units.
 * Returns false while the texture is still loading so the caller can fall back
 * to the procedural surface.
 */
export function drawPainted(
  ctx: CanvasRenderingContext2D, kind: PaintedKind, act: number,
  tileX: number, tileY: number, x: number, y: number,
): boolean {
  const sheet = sheets.get(kind === 'lava' ? 'lava' : `${kind}_${ACT_NAMES[act] ?? 'crypt'}`);
  if (!sheet || !sheet.ready) return false;
  const n = sheet.tiles;
  const cx = ((tileX % n) + n) % n;
  const cy = ((tileY % n) + n) % n;
  ctx.drawImage(sheet.img, cx * CELL, cy * CELL, CELL, CELL, x, y, TILE_SIZE, TILE_SIZE);
  return true;
}
