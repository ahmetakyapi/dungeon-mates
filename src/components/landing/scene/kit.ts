/*
 * Stagecraft shared by the landing's live scenes.
 *
 * Everything here draws with the game's own SpriteRenderer or in its idiom
 * (whole pixels, hard steps, no soft gradients): rooms are real tile grids run
 * through the autotiler, light is a banded falloff stamped out of a darkness
 * layer, and the danger area is drawn the way GameRenderer draws it.
 */

import type { SpriteRenderer } from '@/game/renderer/SpriteRenderer';
import { HD, loadPaintedWorld } from '@/game/renderer/PaintedWorld';
import { initEntityArt } from '@/game/renderer/EntityArt';
import {
  MONSTER_STATS, TILE_SIZE, TICK_RATE, type Direction, type MonsterType, type TileType,
} from '../../../../shared/types';

export { HD };

export const MS_PER_TICK = 1000 / TICK_RATE;
/** The game's 8fps sprite clock. */
export const ANIM_MS = 125;
/** The dark the gate intro starts from; the page uses the same ink. */
export const INK = '#07080f';

export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const easeOut = (t: number) => 1 - (1 - t) * (1 - t) * (1 - t);
export const easeIn = (t: number) => t * t;
/** Window [from,to) in ms mapped to 0..1; 0 before, 1 after. */
export const span = (t: number, from: number, to: number) => clamp01((t - from) / (to - from));

/** Sprites are 16px and positioned by their top-left corner; these take a tile centre. */
export const sx = (tileX: number) => Math.round(tileX * TILE_SIZE - TILE_SIZE / 2);
export const sy = (tileY: number) => Math.round(tileY * TILE_SIZE - TILE_SIZE / 2);

export function reducedMotion(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

// ── rooms ─────────────────────────────────────────────────────────────────

/** A walled room. `topRows` courses of wall along the top give torches a face to hang on. */
export function buildRoom(cols: number, rows: number, topRows = 1): TileType[][] {
  const tiles: TileType[][] = [];
  for (let y = 0; y < rows; y++) {
    const row: TileType[] = [];
    for (let x = 0; x < cols; x++) {
      row.push(y < topRows || y === rows - 1 || x === 0 || x === cols - 1 ? 'wall' : 'floor');
    }
    tiles.push(row);
  }
  return tiles;
}

export function setTile(tiles: TileType[][], x: number, y: number, type: TileType): void {
  if (y >= 0 && y < tiles.length && x >= 0 && x < tiles[y].length) tiles[y][x] = type;
}

// ── density and painted art ───────────────────────────────────────────────

/**
 * Backing pixels per logical pixel for a canvas shown at `cssScale` CSS pixels
 * per logical pixel. Scenes keep their 16px-per-tile coordinates and scale the
 * context by this, so painted textures and illustrated monsters land on real
 * device pixels while a pixel-art hero stays on whole ones. `budget` caps the
 * backing store of large canvases on dense screens.
 */
export function densityFor(
  cssScale: number, logicalW: number, logicalH: number, budget = 5_500_000, maxDpr = 3,
): number {
  const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
  const cap = Math.sqrt(budget / Math.max(1, logicalW * logicalH));
  if (cssScale * dpr <= cap) return cssScale * dpr;
  // Over budget: step the device ratio down by halves, so the canvas is still
  // a simple multiple of its CSS size.
  for (let m = Math.floor(dpr * 2) / 2; m >= 1; m -= 0.5) if (cssScale * m <= cap) return cssScale * m;
  return Math.max(1, Math.min(cssScale, Math.floor(cap)));
}

// ── device budget ─────────────────────────────────────────────────────────

let lowEndCache: boolean | null = null;

/**
 * Phones, tablets and small machines: touch-first pointer, four cores or
 * fewer, four gigabytes or less, or Save-Data. Decorative canvases back
 * themselves at a lower density and repaint less often there.
 */
export function lowEnd(): boolean {
  if (lowEndCache !== null) return lowEndCache;
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  lowEndCache = coarse
    || (nav.hardwareConcurrency ?? 8) <= 4
    || (nav.deviceMemory ?? 8) <= 4
    || nav.connection?.saveData === true;
  return lowEndCache;
}

/** Highest device ratio a decorative canvas backs itself at. */
export function canvasDprCap(): number {
  return lowEnd() ? 1.5 : 2;
}

// ── on screen, without waiting for the observer ───────────────────────────

/*
 * Every looping canvas asks "am I on screen?" once per frame. An
 * IntersectionObserver answers late when the main thread is busy (its
 * callbacks queue behind rendering, so on a slow phone mid-scroll a canvas
 * that has left the screen keeps painting, which keeps the thread busy...).
 * Here the answer is arithmetic on the scroll position against boxes measured
 * only when the layout changes, so it costs nothing per frame and is never
 * stale. A canvas inside a pinned scene is measured by its whole track (the
 * sticky stage is on screen for all of it).
 */

type Screen = { el: Element; top: number; bottom: number; margin: number };
const screens = new Set<Screen>();
let measureRaf = 0;
let bodyRo: ResizeObserver | null = null;
let lastScrollAt = -1e9;

function measureScreens(): void {
  measureRaf = 0;
  const y = window.scrollY;
  screens.forEach((s) => {
    const r = s.el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) { s.top = -1e9; s.bottom = -1e9; return; } // display: none
    s.top = r.top + y;
    s.bottom = r.bottom + y;
  });
}
function queueMeasure(): void {
  if (!measureRaf) measureRaf = requestAnimationFrame(measureScreens);
}
function onScroll(): void {
  lastScrollAt = performance.now();
}

/** Whether the page has scrolled in the last 160ms. Scenes paint less often while it does. */
export function isScrolling(now = performance.now()): boolean {
  return now - lastScrollAt < 160;
}

/**
 * Track `el` (or the pinned track / section around it) against the viewport.
 * `visible()` is cheap enough to call every frame; `stop()` releases it.
 */
export function watchScreen(el: Element, margin = 80): { visible: () => boolean; stop: () => void } {
  const target = el.closest('.lp-pin') ?? el;
  const s: Screen = { el: target, top: 0, bottom: 0, margin };
  if (screens.size === 0) {
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', queueMeasure);
    bodyRo = new ResizeObserver(queueMeasure);
    bodyRo.observe(document.body);
  }
  screens.add(s);
  const r = target.getBoundingClientRect();
  s.top = r.top + window.scrollY;
  s.bottom = r.bottom + window.scrollY;
  queueMeasure();
  return {
    visible: () => {
      if (document.hidden) return false;
      const y = window.scrollY;
      return s.bottom + s.margin > y && s.top - s.margin < y + window.innerHeight;
    },
    stop: () => {
      screens.delete(s);
      if (screens.size === 0) {
        window.removeEventListener('scroll', onScroll);
        window.removeEventListener('resize', queueMeasure);
        bodyRo?.disconnect();
        bodyRo = null;
      }
    },
  };
}

type ArtState = 'pending' | 'ready' | 'missing';
const artListeners = new Set<() => void>();
const tokenState = new Map<string, ArtState>();
let artStarted = false;
let artTimer = 0;

function fireArt(): void {
  artTimer = 0;
  artListeners.forEach((fn) => fn());
}
/** Textures arrive in a burst; one rebake a moment later covers the lot. */
function queueArt(): void {
  if (!artTimer) artTimer = window.setTimeout(fireArt, 90);
}

/**
 * Start loading the painted world and the illustrated monsters (once), and
 * call back, coalesced, whenever some of it becomes drawable. Scenes rebake
 * their tile layers and still frames redraw from here. Returns the unsubscribe.
 *
 * The renderer loads its own copies and does not announce them, so the same
 * files are watched here; the browser serves both from one fetch, and the
 * renderer asked first.
 */
export function watchArt(onChange: () => void): () => void {
  artListeners.add(onChange);
  if (!artStarted) {
    artStarted = true;
    initEntityArt();
    loadPaintedWorld(queueArt);
    for (const type in MONSTER_STATS) {
      tokenState.set(type, 'pending');
      const img = new Image();
      img.onload = () => { tokenState.set(type, 'ready'); queueArt(); };
      img.onerror = () => { tokenState.set(type, 'missing'); queueArt(); };
      img.src = `/art/tokens/mon_${type}.webp`;
    }
  }
  return () => { artListeners.delete(onChange); };
}

/** Whether a monster's illustration can be drawn yet (or never will be). */
export function monsterArtState(type: string): ArtState {
  return tokenState.get(type) ?? 'pending';
}

/**
 * How tall SpriteRenderer.drawMonster paints an illustrated monster, in
 * logical pixels, and the box around its hit square that holds the figure.
 */
export function monsterFigure(type: MonsterType): { box: number; height: number } {
  const box = Math.floor(TILE_SIZE * MONSTER_STATS[type].size);
  return { box, height: type.startsWith('boss_') ? box * 2 : Math.max(26, box * 1.9) };
}

/**
 * Rasterise a tile grid at the renderer's own HD density. Scenes blit this
 * (see `blitLayer`) instead of redrawing tiles per frame, and call it again
 * with `into` when a painted texture arrives. `dress` draws on top in logical
 * units (banners, litter) and is replayed on every rebake.
 */
export function paintTiles(
  sprites: SpriteRenderer, tiles: TileType[][], floor: number,
  into?: HTMLCanvasElement, dress?: (ctx: CanvasRenderingContext2D) => void,
): HTMLCanvasElement {
  const rows = tiles.length;
  const cols = tiles[0].length;
  const canvas = into ?? document.createElement('canvas');
  canvas.width = cols * TILE_SIZE * HD;
  canvas.height = rows * TILE_SIZE * HD;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  ctx.setTransform(HD, 0, 0, HD, 0, 0);
  ctx.imageSmoothingEnabled = false;
  sprites.setFloorTheme(floor);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      sprites.drawTile(ctx, x * TILE_SIZE, y * TILE_SIZE, tiles[y][x], true, x, y, tiles, cols, rows, 0);
    }
  }
  dress?.(ctx);
  return canvas;
}

/** Draw a `paintTiles` layer at the origin of a context that works in logical units. */
export function blitLayer(ctx: CanvasRenderingContext2D, layer: HTMLCanvasElement): void {
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(layer, 0, 0, layer.width / HD, layer.height / HD);
  ctx.imageSmoothingEnabled = false;
}

// ── light ─────────────────────────────────────────────────────────────────

const LIGHT_SIZE = 96;
/** Falloff bands, outermost first: [radius share, strength]. */
const BANDS: ReadonlyArray<readonly [number, number]> = [
  [1, 0.1], [0.92, 0.22], [0.83, 0.36], [0.73, 0.52], [0.62, 0.7], [0.5, 0.86], [0.38, 1],
];

function bandSprite(r: number, g: number, b: number, gain: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = LIGHT_SIZE;
  canvas.height = LIGHT_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  const img = ctx.createImageData(LIGHT_SIZE, LIGHT_SIZE);
  const half = LIGHT_SIZE / 2;
  for (let y = 0; y < LIGHT_SIZE; y++) {
    for (let x = 0; x < LIGHT_SIZE; x++) {
      const d = Math.hypot(x + 0.5 - half, y + 0.5 - half) / half;
      let a = 0;
      for (const [edge, strength] of BANDS) if (d <= edge) a = strength;
      const i = (y * LIGHT_SIZE + x) * 4;
      img.data[i] = r; img.data[i + 1] = g; img.data[i + 2] = b;
      img.data[i + 3] = Math.round(a * gain * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

export type Lighting = {
  /** Start a frame: fill the layer with dark. */
  begin(w: number, h: number, darkness: number): void;
  /** Cut a pool of light out of the dark. */
  cut(x: number, y: number, radius: number): void;
  /** Lay the darkness over the scene, then the warm glows. */
  apply(ctx: CanvasRenderingContext2D): void;
  /** Queue a warm bloom, drawn additively after the dark. */
  glow(x: number, y: number, radius: number): void;
};

/**
 * Banded torchlight. One offscreen darkness layer per scene; each light is the
 * same pre-banded disc stamped out of it (no gradients built per frame).
 */
export function createLighting(): Lighting {
  const hole = bandSprite(0, 0, 0, 1);
  const warm = bandSprite(255, 146, 58, 0.26);
  const layer = document.createElement('canvas');
  const lctx = layer.getContext('2d');
  const glows: number[] = [];

  return {
    begin(w, h, darkness) {
      if (!lctx) return;
      if (layer.width !== w || layer.height !== h) { layer.width = w; layer.height = h; }
      lctx.imageSmoothingEnabled = false;
      lctx.globalCompositeOperation = 'source-over';
      lctx.clearRect(0, 0, w, h);
      lctx.globalAlpha = darkness;
      lctx.fillStyle = INK;
      lctx.fillRect(0, 0, w, h);
      lctx.globalAlpha = 1;
      lctx.globalCompositeOperation = 'destination-out';
      glows.length = 0;
    },
    cut(x, y, radius) {
      if (!lctx) return;
      const r = Math.round(radius);
      lctx.drawImage(hole, Math.round(x) - r, Math.round(y) - r, r * 2, r * 2);
    },
    glow(x, y, radius) { glows.push(Math.round(x), Math.round(y), Math.round(radius)); },
    apply(ctx) {
      // The layer is in logical pixels; the context may be denser. Smoothed,
      // the bands keep their steps without stair-stepping across painted art.
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(layer, 0, 0);
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < glows.length; i += 3) {
        const r = glows[i + 2];
        ctx.drawImage(warm, glows[i] - r, glows[i + 1] - r, r * 2, r * 2);
      }
      ctx.globalCompositeOperation = 'source-over';
      ctx.imageSmoothingEnabled = false;
    },
  };
}

/** Deterministic flicker, 0.86..1.1, different per light. */
export function flicker(frame: number, seed: number): number {
  const n = Math.sin(frame * 1.7 + seed * 12.9) * 0.5 + Math.sin(frame * 0.63 + seed * 4.1) * 0.5;
  return 0.98 + n * 0.12;
}

/** A flickering vector flame (three teardrops), base centred on (x, y). */
export function drawFlame(ctx: CanvasRenderingContext2D, x: number, y: number, frame: number, seed = 0): void {
  const w = Math.sin(frame * 0.9 + seed * 3.1) * 0.6;
  const h = 1 + Math.sin(frame * 1.3 + seed * 7.7) * 0.12;
  flameDrop(ctx, x, y, 2.6, 6.4 * h, w, '#ff7a2e');
  flameDrop(ctx, x, y, 1.7, 4.4 * h, w * 0.7, '#ffb85c');
  flameDrop(ctx, x, y - 0.3, 0.8, 2.2 * h, w * 0.4, '#fff1c4');
}

function flameDrop(
  ctx: CanvasRenderingContext2D, x: number, y: number, r: number, h: number, lean: number, color: string,
): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x - r, y - r * 0.6);
  ctx.quadraticCurveTo(x - r * 0.9, y - h * 0.62, x + lean, y - h);
  ctx.quadraticCurveTo(x + r * 0.9, y - h * 0.62, x + r, y - r * 0.6);
  ctx.arc(x, y - r * 0.6, r, 0, Math.PI);
  ctx.fill();
}

/** Wall torch: the game's bracket, plus a live flame. Returns nothing; pure draw. */
export function drawTorch(
  ctx: CanvasRenderingContext2D, sprites: SpriteRenderer, px: number, py: number, frame: number, seed: number,
): void {
  sprites.drawWallTorch(ctx, px - 2, py);
  drawFlame(ctx, px, py + 2, frame, seed);
}

/** A standing fire bowl for rooms whose walls are out of frame. Base centred on (x, y). */
export function drawBrazier(ctx: CanvasRenderingContext2D, x: number, y: number, frame: number, seed: number): void {
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath();
  ctx.ellipse(x, y + 0.5, 4.5, 1.1, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#2a2530';
  ctx.beginPath();
  ctx.moveTo(x - 0.9, y - 4);
  ctx.lineTo(x + 0.9, y - 4);
  ctx.lineTo(x + 1.3, y - 1);
  ctx.lineTo(x + 3, y);
  ctx.lineTo(x - 3, y);
  ctx.lineTo(x - 1.3, y - 1);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#4a4356';
  ctx.beginPath();
  ctx.moveTo(x - 4.5, y - 7.5);
  ctx.lineTo(x + 4.5, y - 7.5);
  ctx.quadraticCurveTo(x + 4, y - 3.6, x, y - 3.8);
  ctx.quadraticCurveTo(x - 4, y - 3.6, x - 4.5, y - 7.5);
  ctx.fill();
  ctx.fillStyle = '#6d6580';
  ctx.beginPath();
  ctx.ellipse(x, y - 7.5, 4.5, 1.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#b8431c';
  ctx.beginPath();
  ctx.ellipse(x, y - 7.5, 3.6, 0.8, 0, 0, Math.PI * 2);
  ctx.fill();
  drawFlame(ctx, x, y - 7.2, frame, seed);
}

// ── combat marks ──────────────────────────────────────────────────────────

/** A short-lived ring of sparks; used for impacts and pickups. */
export function sparks(
  ctx: CanvasRenderingContext2D,
  cx: number, cy: number, k: number, count: number, color: string, spread: number,
): void {
  if (k <= 0 || k >= 1) return;
  ctx.save();
  ctx.globalAlpha = 1 - k;
  ctx.fillStyle = color;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + i * 0.7;
    const d = easeOut(k) * spread;
    ctx.fillRect(Math.round(cx + Math.cos(a) * d), Math.round(cy + Math.sin(a) * d - k * 4), 1, 1);
  }
  ctx.restore();
}

/** The floor-level danger area, drawn the way GameRenderer draws it. */
export function telegraphShape(
  ctx: CanvasRenderingContext2D,
  cx: number, cy: number, radius: number, progress: number,
  cone: { dirX: number; dirY: number; arc: number } | null,
  imminent: boolean,
): void {
  const color = imminent ? '#fca5a5' : '#ef4444';
  ctx.save();
  ctx.globalAlpha = 0.12 + progress * 0.24;
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  if (cone) {
    const a = Math.atan2(cone.dirY, cone.dirX);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, radius, a - cone.arc, a + cone.arc);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = imminent ? 0.95 : 0.45 + progress * 0.35;
    ctx.stroke();
  } else {
    ctx.beginPath(); ctx.arc(cx, cy, radius, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha += 0.18;
    ctx.beginPath(); ctx.arc(cx, cy, radius * progress, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = imminent ? 0.95 : 0.45 + progress * 0.35;
    ctx.beginPath(); ctx.arc(cx, cy, radius, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.restore();
}

/** Arc of a swung weapon, keyed to the attack's active frame. */
export function drawSlash(ctx: CanvasRenderingContext2D, cx: number, cy: number, angle: number, k: number): void {
  if (k <= 0 || k >= 1) return;
  ctx.save();
  ctx.globalAlpha = (1 - k) * 0.9;
  ctx.strokeStyle = '#fff6df';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, 12 + k * 5, angle - 0.85 + k * 1.1, angle + 0.5 + k * 1.1);
  ctx.stroke();
  ctx.globalAlpha = (1 - k) * 0.45;
  ctx.strokeStyle = '#ffb85c';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(cx, cy, 9 + k * 5, angle - 0.85 + k * 1.1, angle + 0.5 + k * 1.1);
  ctx.stroke();
  ctx.restore();
}

/** A dying monster: tips over, fades, leaves a puff. Position is its top-left pixel. */
export function drawDeath(
  ctx: CanvasRenderingContext2D, sprites: SpriteRenderer,
  px: number, py: number, type: MonsterType, facing: Direction, frame: number, k: number,
): void {
  ctx.save();
  ctx.globalAlpha = 1 - easeIn(k);
  const box = Math.floor(TILE_SIZE * MONSTER_STATS[type].size);
  ctx.translate(px + box / 2, py + box);
  ctx.rotate((facing === 'left' ? -1 : 1) * k * 1.35);
  ctx.scale(1, 1 - k * 0.35);
  ctx.translate(-box / 2, -box);
  sprites.drawMonster(ctx, 0, 0, type, facing, frame, k < 0.25);
  ctx.restore();
  sparks(ctx, px + box / 2, py + box / 2 - 6, k, 8, '#f1e7d0', 11);
}

/** An expanding stepped ring (heal pulse, shockwave). */
export function drawRing(
  ctx: CanvasRenderingContext2D, cx: number, cy: number, radius: number, k: number, color: string,
): void {
  if (k <= 0 || k >= 1) return;
  ctx.save();
  ctx.globalAlpha = (1 - k) * 0.8;
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(cx, cy, Math.max(1, radius * easeOut(k)), 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = (1 - k) * 0.12;
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

/** The small chevron a co-op game hangs over each player, in that player's colour. */
export function drawMarker(ctx: CanvasRenderingContext2D, cx: number, top: number, color: string, frame: number): void {
  const y = top - 5 - Math.sin(frame * 0.4) * 0.6;
  const x = cx + 0.5;
  ctx.beginPath();
  ctx.moveTo(x - 3, y);
  ctx.lineTo(x + 3, y);
  ctx.lineTo(x, y + 3.4);
  ctx.closePath();
  ctx.lineJoin = 'round';
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = '#07080f';
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.fill();
}

/** A cloth banner hung on a wall face. (x, y) is its top-left corner. */
export function drawBanner(ctx: CanvasRenderingContext2D, x: number, y: number, cloth: string, shade: string): void {
  ctx.fillStyle = '#6b4423';
  ctx.fillRect(x - 1, y, 8, 1);
  ctx.fillStyle = cloth;
  ctx.fillRect(x, y + 1, 6, 9);
  ctx.fillRect(x, y + 10, 2, 2);
  ctx.fillRect(x + 4, y + 10, 2, 2);
  ctx.fillStyle = shade;
  ctx.fillRect(x + 5, y + 1, 1, 9);
  ctx.fillRect(x + 5, y + 10, 1, 2);
  ctx.fillStyle = '#ffd27a';
  ctx.fillRect(x + 2, y + 4, 2, 2);
  ctx.fillRect(x + 1, y + 5, 4, 1);
}

/** Floor litter: a few bones or loose stones. Purely cosmetic, three variants. */
export function drawLitter(ctx: CanvasRenderingContext2D, x: number, y: number, variant: number): void {
  if (variant % 3 === 0) {
    ctx.fillStyle = '#cfd3e5';
    ctx.fillRect(x, y + 1, 5, 1);
    ctx.fillRect(x - 1, y, 1, 1); ctx.fillRect(x - 1, y + 2, 1, 1);
    ctx.fillRect(x + 5, y, 1, 1); ctx.fillRect(x + 5, y + 2, 1, 1);
    ctx.fillStyle = '#8b90a8';
    ctx.fillRect(x + 1, y + 2, 3, 1);
  } else if (variant % 3 === 1) {
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fillRect(x, y + 2, 4, 1); ctx.fillRect(x + 6, y + 3, 2, 1);
    ctx.fillStyle = '#6d7791';
    ctx.fillRect(x, y, 3, 2); ctx.fillRect(x + 6, y + 2, 2, 1);
    ctx.fillStyle = '#8b96b3';
    ctx.fillRect(x, y, 2, 1);
  } else {
    ctx.fillStyle = '#d8dceb';
    ctx.fillRect(x, y, 4, 3);
    ctx.fillRect(x + 1, y + 3, 2, 1);
    ctx.fillStyle = '#07080f';
    ctx.fillRect(x, y + 1, 1, 1); ctx.fillRect(x + 2, y + 1, 1, 1);
  }
}

/** Sparks lifting off a fire. Deterministic in time, so there is nothing to simulate or store. */
export function drawEmbers(ctx: CanvasRenderingContext2D, x: number, y: number, t: number, seed: number): void {
  for (let i = 0; i < 4; i++) {
    const life = ((t * 0.00055 + i * 0.27 + seed * 0.13) % 1 + 1) % 1;
    const ex = x + Math.round(Math.sin(life * 6 + i * 2.1 + seed) * (2 + i));
    const ey = y - Math.round(life * 22);
    ctx.globalAlpha = (1 - life) * 0.9;
    ctx.fillStyle = life < 0.4 ? '#ffe7ad' : '#ff8a3d';
    ctx.fillRect(ex, ey, 1, 1);
  }
  ctx.globalAlpha = 1;
}
