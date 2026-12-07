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
  ['floor_crypt', 8], ['floor_cavern', 6], ['floor_fire', 6],
  ['wall_crypt', 4], ['wall_cavern', 4], ['wall_fire', 2],
  ['top_crypt', 6], ['top_cavern', 6], ['top_fire', 2],
  ['lava', 6],
  // [camera-guide] Wear layers: a second material blended over each act's floor
  // through a low-frequency mask at bake time, so no repeat grid shows.
  ['wear_crypt', 8], ['wear_cavern', 8], ['wear_fire', 8],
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

// ---------------------------------------------------------------------------
// [camera-guide] Wear blend: a second material (packed dirt in the crypts,
// slate rubble in the caverns, ash-dark rock in the fire halls) painted over
// the floor through soft, world-anchored blobs. Bake time only (GroundCache);
// two scratch canvases the size of one chunk, reused; nothing per frame.
// ---------------------------------------------------------------------------

/** Blob grid (world px), share of cells that get a blob, and layer opacity, per act. */
const WEAR_CELL = 56;
const WEAR_COVER = [0.5, 0.62, 0.55] as const;
const WEAR_ALPHA = [0.55, 0.6, 0.62] as const;

let wearScratch: HTMLCanvasElement | null = null;
let wearMask: HTMLCanvasElement | null = null;
let wearBlob: HTMLCanvasElement | null = null;
const wearPatterns = new Map<string, CanvasPattern>();

function wearHash(x: number, y: number): number {
  let h = (Math.imul(x | 0, 1597334677) + Math.imul(y | 0, 3812015801)) | 0;
  h = Math.imul(h ^ (h >>> 15), 2246822519);
  return (h ^ (h >>> 13)) >>> 0;
}

function sized(c: HTMLCanvasElement | null, size: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const out = c ?? document.createElement('canvas');
  if (out.width !== size || out.height !== size) { out.width = size; out.height = size; }
  return out;
}

function makeWearBlob(): HTMLCanvasElement | null {
  const c = sized(null, 64);
  const g = c?.getContext('2d');
  if (!c || !g) return null;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.4, 'rgba(255,255,255,0.8)');
  grad.addColorStop(0.75, 'rgba(255,255,255,0.25)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return c;
}

/** Soft blob mask on a world-anchored grid into `mg` (chunk-sized). Returns false if no blob landed. */
function paintMask(
  mg: CanvasRenderingContext2D, scale: number, size: number,
  wx0: number, wy0: number, spanX: number, spanY: number, seed: number, cover: number, cell: number,
): boolean {
  if (!wearBlob) return false;
  mg.setTransform(1, 0, 0, 1, 0, 0);
  mg.clearRect(0, 0, size, size);
  mg.setTransform(scale, 0, 0, scale, -wx0 * scale, -wy0 * scale);
  const c0x = Math.floor((wx0 - cell * 1.5) / cell), c1x = Math.floor((wx0 + spanX + cell * 1.5) / cell);
  const c0y = Math.floor((wy0 - cell * 1.5) / cell), c1y = Math.floor((wy0 + spanY + cell * 1.5) / cell);
  let any = false;
  for (let cy = c0y; cy <= c1y; cy++) {
    for (let cx = c0x; cx <= c1x; cx++) {
      const h = wearHash(cx * 31 + seed, cy * 17 + 3);
      if ((h & 1023) / 1023 > cover) continue;
      // Two or three overlapping lobes per blob: organic edges, not circles.
      const lobes = 2 + ((h >>> 10) & 1);
      for (let l = 0; l < lobes; l++) {
        const hl = wearHash(h + l * 101, l + 9);
        const px = (cx + (hl & 255) / 255) * cell;
        const py = (cy + ((hl >>> 8) & 255) / 255) * cell;
        const r = cell * (0.45 + (((hl >>> 16) & 255) / 255) * 0.75);
        mg.globalAlpha = 0.55 + (((hl >>> 24) & 127) / 127) * 0.45;
        mg.drawImage(wearBlob, px - r, py - r * 0.8, r * 2, r * 1.6);
        any = true;
      }
    }
  }
  mg.globalAlpha = 1;
  return any;
}

/** Add floor-tile rects of the chunk to the current path of `sg` (chunk px). Returns false if none. */
function floorRects(
  sg: CanvasRenderingContext2D, scale: number, tx0: number, ty0: number, tx1: number, ty1: number,
  isFloor: (tx: number, ty: number) => boolean,
): boolean {
  sg.beginPath();
  let rects = false;
  for (let ty = ty0; ty < ty1; ty++) {
    let run = -1;
    for (let tx = tx0; tx <= tx1; tx++) {
      const f = tx < tx1 && isFloor(tx, ty);
      if (f && run < 0) run = tx;
      if (!f && run >= 0) {
        sg.rect((run - tx0) * TILE_SIZE * scale, (ty - ty0) * TILE_SIZE * scale, (tx - run) * TILE_SIZE * scale, TILE_SIZE * scale);
        run = -1;
        rects = true;
      }
    }
  }
  return rects;
}

// ---------------------------------------------------------------------------
// [verdant] Per-act living colour baked into the ground: moss and grass in the
// sunlit ruins of Yüzey, glowing teal lichen in Derinlikler, warm ember dust in
// Ateşin Kalbi. A soft wash lifts the whole floor first, then world-anchored
// patches of colour through the same blob mask as the wear layer. Bake only.
// ---------------------------------------------------------------------------

/** Per act: [wash colour, wash alpha, patch colour, patch cover, patch alpha, patch cell px]. */
export const VERDANT: ReadonlyArray<{ wash: string; washA: number; patch: string; cover: number; patchA: number; cell: number; deep: string; deepA: number }> = [
  { wash: '#f0f2d8', washA: 0.2, patch: '#78a04a', cover: 0.48, patchA: 0.42, cell: 40, deep: '#3f6e2c', deepA: 0.34 },
  { wash: '#d8f2ec', washA: 0.18, patch: '#3aa898', cover: 0.4, patchA: 0.36, cell: 36, deep: '#1f7a7c', deepA: 0.28 },
  { wash: '#ffe8cc', washA: 0.28, patch: '#d88a48', cover: 0.32, patchA: 0.26, cell: 44, deep: '#9a4a2c', deepA: 0.18 },
];

type Verdant = (typeof VERDANT)[number];
/**
 * [floor-mood] Each floor's own colour inside its act's texture set: the act
 * stays recognisable (same stone, same light), the floor reads as a new place.
 * Index = floor 1-10; a field left out keeps the act's VERDANT value. Names:
 * shared/lore.ts (Yıkık Kapılar … Taht Salonu).
 */
const FLOOR_MOOD: ReadonlyArray<Partial<Verdant>> = [
  {}, // 1 Yıkık Kapılar: sunlit moss (the act's own)
  { wash: '#e8eee8', patch: '#6f9a74', deep: '#3a5e50', cover: 0.42 }, // 2 Sessiz Sokaklar: damp cobble moss
  { wash: '#f6e6d0', patch: '#b07a48', deep: '#6a3e26', cover: 0.34, patchA: 0.36 }, // 3 Demircinin Ocağı: soot and rust
  { wash: '#fff0d4', patch: '#c09440', deep: '#8a4a3a', cover: 0.44 }, // 4 Terk Edilmiş Pazar: faded awnings, autumn leaves
  {}, // 5 Dokuyucunun Evi: the act's teal lichen …
  { wash: '#f2ecd8', patch: '#b8a878', deep: '#4a7a78', cover: 0.38 }, // 6 Yıkık Kütüphane: parchment dust over lichen
  { patch: '#4cc08a', deep: '#1e7a5a', cover: 0.5, patchA: 0.42 }, // 7 Taş Bahçeler: lush glowing moss
  {}, // 8 Lav Nehirleri: ember dust (the act's own)
  { wash: '#eee6f0', patch: '#8aa0c0', deep: '#5a3a4a', cover: 0.3 }, // 9 Ruhlar Tapınağı: ash and spirit-blue
  { wash: '#ffe8c4', patch: '#d8a840', deep: '#9a2a2a', cover: 0.36, deepA: 0.24 }, // 10 Taht Salonu: royal gold and crimson
];

/** The act's VERDANT entry with the floor's mood over it (floors past 10 loop). */
function verdantFor(act: number, floor: number): Verdant {
  const base = VERDANT[act] ?? VERDANT[0];
  const f = ((Math.max(1, floor) - 1) % 10);
  const mood = FLOOR_MOOD[f];
  if (!mood || Object.keys(mood).length === 0) return base;
  let hit = moodCache.get(f);
  if (!hit) { hit = { ...base, ...mood }; moodCache.set(f, hit); }
  return hit;
}
const moodCache = new Map<number, Verdant>();

/**
 * [verdant] Colour the chunk's floor: an overall soft-light wash, a broad
 * patch layer (moss / lichen / ember dust) and a smaller, deeper core inside
 * the patches. Same coordinates and scratch canvases as `blendWear`.
 */
export function tintGround(
  g: CanvasRenderingContext2D, act: number, scale: number,
  tx0: number, ty0: number, tx1: number, ty1: number,
  isFloor: (tx: number, ty: number) => boolean,
  floor = 0,
): void {
  if (typeof document === 'undefined') return;
  const v = floor > 0 ? verdantFor(act, floor) : (VERDANT[act] ?? VERDANT[0]);
  const wx0 = tx0 * TILE_SIZE, wy0 = ty0 * TILE_SIZE;
  const spanX = (tx1 - tx0) * TILE_SIZE, spanY = (ty1 - ty0) * TILE_SIZE;
  const size = Math.ceil(Math.max(spanX, spanY) * scale);
  if (size <= 0) return;
  wearScratch = sized(wearScratch, size);
  wearMask = sized(wearMask, size);
  if (!wearBlob) wearBlob = makeWearBlob();
  const sg = wearScratch?.getContext('2d');
  const mg = wearMask?.getContext('2d');
  if (!wearScratch || !wearMask || !sg || !mg) return;
  // Floor-only solid fill, reused for the three passes.
  const fill = (color: string): boolean => {
    sg.setTransform(1, 0, 0, 1, 0, 0);
    sg.globalCompositeOperation = 'source-over';
    sg.clearRect(0, 0, size, size);
    if (!floorRects(sg, scale, tx0, ty0, tx1, ty1, isFloor)) return false;
    sg.fillStyle = color;
    sg.fill();
    return true;
  };
  const put = (op: GlobalCompositeOperation, alpha: number): void => {
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = op;
    g.globalAlpha = alpha;
    g.drawImage(wearScratch as HTMLCanvasElement, 0, 0);
    g.restore();
  };
  // 1. Wash: lifts the stone toward the act's light.
  if (!fill(v.wash)) return;
  put('soft-light', v.washA * 2);
  // 2. Broad patches.
  if (paintMask(mg, scale, size, wx0, wy0, spanX, spanY, 911 + act * 13, v.cover, v.cell) && fill(v.patch)) {
    sg.globalCompositeOperation = 'destination-in';
    sg.setTransform(1, 0, 0, 1, 0, 0);
    sg.drawImage(wearMask, 0, 0);
    put('overlay', v.patchA);
  }
  // 3. Deeper cores, smaller and sparser.
  if (paintMask(mg, scale, size, wx0, wy0, spanX, spanY, 4049 + act * 29, v.cover * 0.55, v.cell * 0.55) && fill(v.deep)) {
    sg.globalCompositeOperation = 'destination-in';
    sg.setTransform(1, 0, 0, 1, 0, 0);
    sg.drawImage(wearMask, 0, 0);
    put('overlay', v.deepA);
  }
  sg.globalCompositeOperation = 'source-over';
}

/**
 * Paint the act's wear layer over the floor tiles of the chunk whose top-left
 * tile is (tx0, ty0) into `g` (a chunk canvas: pixel (0,0) = that tile's corner,
 * `scale` px per world px). `isFloor` says which tiles take it. Returns false
 * while the texture is still loading.
 */
export function blendWear(
  g: CanvasRenderingContext2D, act: number, scale: number,
  tx0: number, ty0: number, tx1: number, ty1: number,
  isFloor: (tx: number, ty: number) => boolean,
): boolean {
  const name = `wear_${ACT_NAMES[act] ?? 'crypt'}`;
  const sheet = sheets.get(name);
  if (!sheet || !sheet.ready || typeof document === 'undefined') return false;
  const wx0 = tx0 * TILE_SIZE, wy0 = ty0 * TILE_SIZE;
  const spanX = (tx1 - tx0) * TILE_SIZE, spanY = (ty1 - ty0) * TILE_SIZE;
  const size = Math.ceil(Math.max(spanX, spanY) * scale);
  if (size <= 0) return true;
  wearScratch = sized(wearScratch, size);
  wearMask = sized(wearMask, size);
  if (!wearBlob) wearBlob = makeWearBlob();
  const sg = wearScratch?.getContext('2d');
  const mg = wearMask?.getContext('2d');
  if (!wearScratch || !wearMask || !wearBlob || !sg || !mg) return false;

  // 1. Mask: soft blobs on a world-anchored grid, so chunks meet seamlessly.
  if (!paintMask(mg, scale, size, wx0, wy0, spanX, spanY, act * 7, WEAR_COVER[act] ?? 0.5, WEAR_CELL)) return true;

  // 2. The material, on floor tiles only, anchored at the world origin.
  sg.setTransform(1, 0, 0, 1, 0, 0);
  sg.globalCompositeOperation = 'source-over';
  sg.clearRect(0, 0, size, size);
  let pat = wearPatterns.get(name);
  if (!pat) {
    const made = sg.createPattern(sheet.img, 'repeat');
    if (!made) return false;
    pat = made;
    wearPatterns.set(name, pat);
  }
  const k = scale / HD; // one texel = 1/HD world px
  pat.setTransform(new DOMMatrix([k, 0, 0, k, -wx0 * scale, -wy0 * scale]));
  sg.fillStyle = pat;
  const rects = floorRects(sg, scale, tx0, ty0, tx1, ty1, isFloor);
  if (!rects) return true;
  sg.fill();
  // 3. Keep it only under the mask.
  sg.globalCompositeOperation = 'destination-in';
  sg.drawImage(wearMask, 0, 0);
  sg.globalCompositeOperation = 'source-over';

  // 4. Onto the chunk, 1:1.
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = WEAR_ALPHA[act] ?? 0.55;
  g.drawImage(wearScratch, 0, 0);
  g.restore();
  return true;
}
