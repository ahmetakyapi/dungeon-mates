/**
 * Character portraits — anime-style busts, 80×96 logical pixels.
 *
 * The dungeon sprite is a 22×28 chibi; a class card needs a face you can
 * connect with. These are drawn at bust framing in a front three-quarter view:
 * a large head, eyes with a lash line, a shaded iris and two highlights, hair
 * built from separate locks with a shine band across the crown, and an outfit
 * in the class's colours.
 *
 * Everything is procedural, like the rest of the game's art — no image assets.
 * Shapes are smooth closed curves rasterised WITHOUT anti-aliasing onto a small
 * pixel buffer, so the result stays crisp pixel art when scaled up. Each pixel
 * remembers which material painted it (skin, hair, cloth…), which lets shading
 * be confined to its own surface: a fringe shadow only darkens skin, a hair
 * highlight never leaks onto the face.
 *
 * Frames are baked once per (class, hair sway, breath, eyelid) and cached;
 * `drawPortrait` is a lookup and one `drawImage`. All six designs are original.
 */

import type { PlayerClass } from '../../../shared/types';
import { CLASS_ORDER } from '../../../shared/types';

export const PORTRAIT_W = 80;
export const PORTRAIT_H = 96;

export type PortraitClass = PlayerClass;

const W = PORTRAIT_W;
const H = PORTRAIT_H;

// Material ids
const SKIN = 1, HAIR = 2, CLOTH = 3, CLOTH2 = 4, METAL = 5, EYEW = 6, IRIS = 7, MISC = 8, HAT = 9, NECK = 10;

// ── rasteriser ──────────────────────────────────────────────────────────────

const rgbCache = new Map<string, number>();
function rgb(hex: string): number {
  let v = rgbCache.get(hex);
  if (v === undefined) {
    v = parseInt(hex.slice(1), 16);
    rgbCache.set(hex, v);
  }
  return v;
}

class Raster {
  readonly px = new Uint8ClampedArray(W * H * 4);
  readonly mat = new Uint8Array(W * H);

  clear(): void {
    this.px.fill(0);
    this.mat.fill(0);
  }

  private put(x: number, y: number, c: number, id: number, only: number): void {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const i = y * W + x;
    if (only !== 0 && this.mat[i] !== only) return;
    const o = i * 4;
    this.px[o] = (c >> 16) & 255;
    this.px[o + 1] = (c >> 8) & 255;
    this.px[o + 2] = c & 255;
    this.px[o + 3] = 255;
    if (id !== 0) this.mat[i] = id;
  }

  rect(x: number, y: number, w: number, h: number, col: string, id = MISC, only = 0): void {
    const c = rgb(col);
    const x0 = Math.round(x), y0 = Math.round(y);
    for (let yy = y0; yy < y0 + h; yy++) for (let xx = x0; xx < x0 + w; xx++) this.put(xx, yy, c, id, only);
  }

  /** Even-odd scanline fill of a closed polygon given as [x0, y0, x1, y1, …]. */
  poly(pts: readonly number[], col: string, id = MISC, only = 0): void {
    const c = rgb(col);
    const n = pts.length >> 1;
    let minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < n; i++) {
      const y = pts[i * 2 + 1];
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const y0 = Math.max(0, Math.floor(minY)), y1 = Math.min(H - 1, Math.ceil(maxY));
    const xs: number[] = [];
    for (let y = y0; y <= y1; y++) {
      const sy = y + 0.5;
      xs.length = 0;
      for (let i = 0; i < n; i++) {
        const ax = pts[i * 2], ay = pts[i * 2 + 1];
        const j = (i + 1) % n;
        const bx = pts[j * 2], by = pts[j * 2 + 1];
        if ((ay <= sy && by > sy) || (by <= sy && ay > sy)) xs.push(ax + ((sy - ay) / (by - ay)) * (bx - ax));
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const xa = Math.ceil(xs[k] - 0.5), xb = Math.floor(xs[k + 1] - 0.5);
        for (let x = xa; x <= xb; x++) this.put(x, y, c, id, only);
      }
    }
  }

  ell(cx: number, cy: number, rx: number, ry: number, col: string, id = MISC, only = 0): void {
    const c = rgb(col);
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
      const dy = (y + 0.5 - cy) / ry;
      if (dy * dy > 1) continue;
      const half = rx * Math.sqrt(1 - dy * dy);
      const xa = Math.ceil(cx - half - 0.5), xb = Math.floor(cx + half - 0.5);
      for (let x = xa; x <= xb; x++) this.put(x, y, c, id, only);
    }
  }

  /** Closed Catmull-Rom curve through the points, filled. */
  blob(pts: readonly number[], col: string, id = MISC, only = 0): void {
    this.poly(smooth(pts, true), col, id, only);
  }

  /** Open stroke through the points with a round brush. `curve` smooths it. */
  line(pts: readonly number[], width: number, col: string, id = MISC, only = 0, curve = true): void {
    const c = rgb(col);
    const p = curve && pts.length > 4 ? smooth(pts, false) : pts;
    const r = width / 2;
    for (let i = 0; i + 3 < p.length; i += 2) {
      const ax = p[i], ay = p[i + 1], bx = p[i + 2], by = p[i + 3];
      const len = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) * 2));
      for (let k = 0; k <= len; k++) {
        const x = ax + ((bx - ax) * k) / len, y = ay + ((by - ay) * k) / len;
        if (width <= 1) { this.put(Math.floor(x), Math.floor(y), c, id, only); continue; }
        for (let yy = Math.floor(y - r); yy <= Math.ceil(y + r); yy++) {
          for (let xx = Math.floor(x - r); xx <= Math.ceil(x + r); xx++) {
            const dx = xx + 0.5 - x, dy = yy + 0.5 - y;
            if (dx * dx + dy * dy <= r * r) this.put(xx, yy, c, id, only);
          }
        }
      }
    }
  }
}

function smooth(pts: readonly number[], closed: boolean): number[] {
  const n = pts.length >> 1;
  const out: number[] = [];
  const P = (i: number, k: 0 | 1): number => {
    const idx = closed ? ((i % n) + n) % n : Math.max(0, Math.min(n - 1, i));
    return pts[idx * 2 + k];
  };
  const segs = closed ? n : n - 1;
  const STEPS = 6;
  const cr = (p0: number, p1: number, p2: number, p3: number, t: number): number => {
    const t2 = t * t, t3 = t2 * t;
    return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
  };
  for (let i = 0; i < segs; i++) {
    for (let st = 0; st < STEPS; st++) {
      const t = st / STEPS;
      out.push(cr(P(i - 1, 0), P(i, 0), P(i + 1, 0), P(i + 2, 0), t), cr(P(i - 1, 1), P(i, 1), P(i + 1, 1), P(i + 2, 1), t));
    }
  }
  if (!closed) out.push(pts[pts.length - 2], pts[pts.length - 1]);
  return out;
}

const shift = (pts: readonly number[], dx: number, dy: number): number[] => {
  const out: number[] = [];
  for (let i = 0; i < pts.length; i += 2) out.push(pts[i] + dx, pts[i + 1] + dy);
  return out;
};

// ── shared anatomy ──────────────────────────────────────────────────────────

const SK = { hi: '#fff0dc', m: '#ffdcbc', d: '#eeae8c', dd: '#cc846c', blush: '#f7a59c', mouth: '#a8473f' } as const;
const INK = '#2a1722';

type Tone = { dd: string; d: string; m: string; l: string; hi: string };

/**
 * Eye character, one per class so no two faces share a template:
 *   bold   — squarish, heavy lash all round (warrior)
 *   sleepy — lid always half down, long level lash (mage)
 *   keen   — narrow, outer corner swept up (archer)
 *   soft   — tall, outer corner drooping, extra highlights and lower lashes (healer)
 *   cat    — slanted with a slit pupil (rogue)
 *   round  — wide open, small iris with white all round (alchemist)
 */
type EyeStyle = 'bold' | 'sleepy' | 'keen' | 'soft' | 'cat' | 'round';

/** 0 smile · 1 grin · 2 smirk · 3 none (masked) · 4 small firm line · 5 cat mouth with a fang · 6 small soft "o" smile */
type MouthStyle = 0 | 1 | 2 | 3 | 4 | 5 | 6;

type FaceOpts = {
  eye: { d: string; m: string; l: string };
  brow: string;
  style: EyeStyle;
  mouth: MouthStyle;
  freckles?: boolean;
  /** 0 open · 1 half · 2 closed */
  lid: number;
};

const EYE_SHAPE: Readonly<Record<EyeStyle, { h: number; lift: number; iris: number; lash: number }>> = {
  bold: { h: 4.1, lift: 0.2, iris: 0.8, lash: 2.4 },
  sleepy: { h: 4.4, lift: -0.2, iris: 0.8, lash: 2 },
  keen: { h: 3.5, lift: 0.9, iris: 0.74, lash: 2 },
  soft: { h: 5.1, lift: -0.7, iris: 0.82, lash: 1.8 },
  cat: { h: 3.1, lift: 0.6, iris: 0.76, lash: 2 },
  round: { h: 4.7, lift: 0, iris: 0.6, lash: 1.4 },
};

const FACE = [26, 30, 40, 24, 54, 28, 58, 40, 57, 50, 52, 58, 45, 64.5, 40, 65, 33, 60, 26.5, 52, 24, 42] as const;

/** Neck, ear and the face plane. Hair and headwear go on afterwards. */
function drawFaceBase(r: Raster): void {
  r.poly([36, 56, 47, 56, 48, 74, 35, 74], SK.d, NECK);
  r.poly([36, 56, 40, 56, 39, 74, 35, 74], SK.m, NECK, NECK);
  // Chin shadow on the neck
  r.blob(shift(FACE, 0, 4), SK.dd, NECK, NECK);
  r.ell(24.5, 46, 3, 4.5, SK.m, SKIN);
  r.ell(24.5, 46.5, 1.4, 2.6, SK.d, SKIN, SKIN);
  r.blob(FACE, SK.m, SKIN);
  // Far cheek turns away from the light
  r.blob([54, 32, 58.5, 40, 57.5, 50, 52, 58.5, 46, 64.5, 49, 58, 53, 50, 54.5, 42], SK.d, SKIN, SKIN);
}

function drawEye(r: Raster, cx: number, cy: number, rx: number, o: FaceOpts, near: boolean): void {
  const st = o.style;
  const shape = EYE_SHAPE[st];
  const ry = shape.h;
  const lift = shape.lift;
  const out = near ? -1 : 1; // direction of the outer corner
  // The mage never opens her eyes all the way.
  const lid = st === 'sleepy' ? Math.max(1, o.lid) : o.lid;
  if (lid === 2) {
    if (st === 'round' || st === 'bold') {
      // Closed in a grin: an upward arc
      r.line([cx - rx, cy + 2, cx, cy - 0.2, cx + rx, cy + 2], 1.6, INK, MISC);
    } else {
      // Closed: one soft downward arc with a lash flick
      r.line([cx - rx, cy + 1, cx, cy + 2.6, cx + rx, cy + 1], 1.6, INK, MISC);
      r.line([cx + out * rx, cy + 1, cx + out * (rx + 1.6), cy - 0.2 - lift], 1, INK, MISC, 0, false);
    }
    return;
  }
  r.ell(cx, cy, rx, ry, '#ffffff', EYEW);
  r.ell(cx, cy + ry * 0.55, rx, ry * 0.5, '#e6e2f2', EYEW, EYEW);
  // Iris: dark at the top where the lash shades it, lighter pooling at the bottom
  const ix = cx + (near ? 0.4 : -0.3), irx = rx * shape.iris, iry = ry * (st === 'round' ? 0.72 : 0.98);
  r.ell(ix, cy + 0.3, irx, iry, o.eye.m, IRIS, EYEW);
  r.ell(ix, cy - iry * 0.55, irx, iry * 0.6, o.eye.d, IRIS, IRIS);
  r.ell(ix, cy + iry * 0.55, irx * 0.7, iry * 0.36, o.eye.l, IRIS, IRIS);
  if (st === 'cat') r.ell(ix, cy + 0.2, irx * 0.2, iry * 0.86, INK, IRIS, IRIS);
  else r.ell(ix, cy + 0.2, irx * (st === 'round' ? 0.5 : 0.42), iry * 0.5, INK, IRIS, IRIS);
  // Highlights
  r.rect(ix - irx * 0.75, cy - iry * 0.62, 2, 2, '#ffffff', MISC, IRIS);
  r.rect(ix + irx * 0.3, cy + iry * 0.35, 1, 1, '#ffffff', MISC, IRIS);
  if (st === 'soft') {
    r.rect(ix + irx * 0.15, cy + iry * 0.2, 2, 2, '#ffffff', MISC, IRIS);
    r.rect(ix - irx * 0.6, cy + iry * 0.5, 1, 1, o.eye.l, MISC, IRIS);
  }
  if (st === 'round') r.rect(ix - irx * 0.2, cy - iry * 0.95, 1, 1, '#ffffff', MISC, IRIS);
  // Upper lash: thick, with an outer flick. `lift` raises (or drops) the outer corner.
  const top = cy - ry;
  const flat = st === 'sleepy' || st === 'bold' ? 0.5 : 0;
  const lash = near
    ? [cx - rx - 1, cy - 0.6 - lift, cx - rx * 0.55, top + 0.2 - lift + flat, cx + 0.5, top - 0.5 + flat, cx + rx * 0.7, top + 0.6 + lift + flat, cx + rx + 0.6, cy - 1 + lift * 2]
    : [cx - rx - 0.6, cy - 1 + lift * 2, cx - rx * 0.7, top + 0.6 + lift + flat, cx - 0.5, top - 0.5 + flat, cx + rx * 0.55, top + 0.2 - lift + flat, cx + rx + 1, cy - 0.6 - lift];
  r.line(lash, shape.lash, INK, MISC);
  if (st === 'soft') {
    // Two long lashes sweeping down at the outer corner
    r.line([cx + out * (rx + 0.4), cy - 0.2, cx + out * (rx + 2.4), cy + 1.4], 1, INK, MISC, 0, false);
    r.line([cx + out * (rx - 0.6), cy + 1.2, cx + out * (rx + 1.4), cy + 3], 1, INK, MISC, 0, false);
  } else if (st !== 'round') {
    r.line([cx + out * (rx + 0.6), cy - 0.8 - lift, cx + out * (rx + 2.4), cy - 2.6 - lift * 1.6], 1, INK, MISC, 0, false);
  }
  if (st === 'bold') {
    // A firm lower lid closes the shape
    r.line([cx - rx * 0.8, cy + ry + 0.2, cx + rx * 0.8, cy + ry + 0.2], 1, SK.dd, MISC, 0, false);
  }
  if (lid === 1) {
    // Half-closed: the lid comes down over the top of the iris
    r.ell(cx, top + 1.2, rx + 0.3, ry * 0.55, SK.m, SKIN);
    if (st === 'sleepy') r.ell(cx, top + 1.4, rx, ry * 0.42, '#f4c3c0', SKIN, SKIN);
    r.line(shift(lash, 0, ry * 0.75), shape.lash, INK, MISC);
    if (st === 'sleepy') r.line([cx + out * (rx + 0.6), cy + 0.4, cx + out * (rx + 2.6), cy + 0.2], 1, INK, MISC, 0, false);
  }
  // Lower lash, outer third only
  if (st !== 'bold') r.line([cx + out * rx * 0.2, cy + ry + 0.3, cx + out * rx * 0.95, cy + ry - 0.6], 1, SK.dd, MISC, 0, false);
  // Lid crease
  if (st === 'soft' || st === 'round') r.line([cx - rx * 0.7, top - 2.4, cx, top - 3, cx + rx * 0.7, top - 2.4], 1, SK.d, MISC, SKIN);
}

function drawFeatures(r: Raster, o: FaceOpts): void {
  const eyeY = o.style === 'soft' ? 46 : 45.5;
  drawEye(r, 32.5, eyeY, 4.9, o, true);
  drawEye(r, 49.2, eyeY, 3.9, o, false);
  // Nose: two pixels of shadow, nothing more
  r.rect(43, 53, 1, 2, SK.d, MISC, SKIN);
  r.rect(44, 55, 1, 1, SK.dd, MISC, SKIN);
  // Blush
  for (let i = 0; i < 4; i++) {
    r.rect(27 + i * 2, 52 + (i & 1), 1, 1, SK.blush, MISC, SKIN);
    r.rect(48 + i * 2, 52 + (i & 1), 1, 1, SK.blush, MISC, SKIN);
  }
  r.ell(30, 52.6, 3.4, 1.4, '#ffc9b6', SKIN, SKIN);
  r.ell(51, 52.6, 2.8, 1.4, '#f6b9a4', SKIN, SKIN);
  if (o.freckles) {
    r.rect(29, 51, 1, 1, SK.dd, MISC, SKIN); r.rect(32, 52, 1, 1, SK.dd, MISC, SKIN);
    r.rect(49, 51, 1, 1, SK.dd, MISC, SKIN); r.rect(52, 52, 1, 1, SK.dd, MISC, SKIN);
    r.rect(41, 51, 1, 1, SK.dd, MISC, SKIN);
  }
  if (o.mouth === 0) {
    r.line([38.5, 59, 41.5, 60.4, 44.5, 59], 1, SK.mouth, MISC, SKIN);
  } else if (o.mouth === 1) {
    r.blob([37.5, 58.5, 41.5, 59.2, 45.5, 58.3, 44, 61.4, 41.5, 62, 39, 61.4], SK.mouth, MISC, SKIN);
    r.rect(39, 59, 5, 1, '#ffffff', MISC, MISC);
  } else if (o.mouth === 2) {
    r.line([38.5, 60, 41.5, 60.4, 45.5, 58.4], 1, SK.mouth, MISC, SKIN);
    r.rect(46, 58, 1, 1, SK.dd, MISC, SKIN);
  } else if (o.mouth === 4) {
    // Set, level, a touch of shadow under the lip
    r.line([39.5, 59.6, 44, 59.6], 1, SK.mouth, MISC, SKIN, false);
    r.rect(41, 61, 2, 1, SK.d, MISC, SKIN);
  } else if (o.mouth === 5) {
    // Cat mouth: two small arcs meeting in the middle, one fang
    r.line([37.5, 59, 39.5, 60.6, 41.5, 59], 1, SK.mouth, MISC, SKIN);
    r.line([41.5, 59, 43.5, 60.6, 45.5, 59], 1, SK.mouth, MISC, SKIN);
    r.rect(43, 60, 1, 2, '#ffffff', MISC, SKIN);
  } else if (o.mouth === 6) {
    // Small, soft, slightly open
    r.line([39.5, 59, 41.5, 59.8, 43.5, 59], 1, SK.mouth, MISC, SKIN);
    r.rect(41, 60, 2, 1, '#e8787a', MISC, SKIN);
  }
}

/**
 * Brows. `tilt` > 0 pulls the inner ends down (stern), < 0 lifts them (gentle);
 * `cock` raises the far brow alone (curious).
 */
function drawBrows(r: Raster, brow: string, tilt = 0, weight = 1.4, cock = 0): void {
  r.line([27, 36.6 - tilt, 31.5, 35 - tilt * 0.4, 37, 35.8 + tilt], weight, brow, MISC);
  r.line([45.5, 35.8 + tilt - cock, 49.5, 35 - tilt * 0.4 - cock * 1.4, 53.5, 36.4 - tilt - cock], weight, brow, MISC);
}

/** A hair lock: filled shape plus a darker underside stroke along one edge. */
function lock(r: Raster, pts: readonly number[], tone: Tone, edge?: readonly number[]): void {
  r.blob(pts, tone.m, HAIR);
  if (edge) r.line(edge, 1, tone.d, HAIR, HAIR);
}

/** The shine band across the crown, broken into strands. */
function shine(r: Raster, pts: readonly number[], tone: Tone, width = 2.6): void {
  r.line(pts, width, tone.l, HAIR, HAIR);
  r.line(shift(pts, 0, -0.6), 1, tone.hi, HAIR, HAIR);
  for (let i = 0; i + 1 < pts.length; i += 2) {
    r.rect(pts[i] + 2, pts[i + 1] - 2, 1, 5, tone.m, HAIR, HAIR);
    r.rect(pts[i] - 3, pts[i + 1] - 1, 1, 4, tone.m, HAIR, HAIR);
  }
}

/** Shoulders and chest as one sloped block; the class paints detail on top. */
function drawBust(r: Raster, b: number, tone: Tone, id = CLOTH, wide = 0): void {
  r.blob([12 - wide, 100, 14 - wide, 86 + b, 26, 76 + b, 40, 74 + b, 54, 76 + b, 66 + wide, 86 + b, 68 + wide, 100], tone.m, id);
  r.blob([50, 76 + b, 54, 76 + b, 66 + wide, 86 + b, 68 + wide, 100, 58, 100, 58, 86 + b], tone.d, id, id);
  r.line([15 - wide, 87 + b, 26, 77.5 + b, 36, 75.5 + b], 1, tone.l, id, id);
}

// ── the six ─────────────────────────────────────────────────────────────────

type Frame = { s: number; b: number; lid: number; tick: number };

function warrior(r: Raster, f: Frame): void {
  const hair: Tone = { dd: '#4f1826', d: '#7c2a2c', m: '#bb4a2b', l: '#ec8648', hi: '#ffc78a' };
  const steel: Tone = { dd: '#333c52', d: '#57647f', m: '#8f9db6', l: '#c8d3e4', hi: '#f6faff' };
  const crim: Tone = { dd: '#5a0f20', d: '#8e1a2b', m: '#cc2a3c', l: '#f25d5d', hi: '#ffa08f' };
  const { s, b } = f;

  // Scarf tail in the wind
  r.blob([52, 74 + b, 66 + s, 68 + b, 78 + s * 1.5, 72 + b, 80 + s * 1.5, 82 + b, 68 + s, 80 + b, 56, 84 + b], crim.d, CLOTH2);
  r.line([56, 77 + b, 68 + s, 73 + b, 78 + s * 1.5, 76 + b], 1, crim.m, CLOTH2, CLOTH2);

  // Back hair: a rounded mass with spikes breaking the outline
  r.ell(41, 31, 22, 21, hair.d, HAIR);
  const spikes = [
    [21, 27, 10, 18, 26, 15], [25, 17, 24, 3, 37, 10], [35, 11, 42, -6, 50, 9], [48, 10, 64, -4, 60, 15],
    [58, 16, 77, 9, 65, 27], [64, 27, 75, 34, 62, 39], [20, 30, 12, 36, 21, 42],
  ];
  for (const sp of spikes) r.poly(sp, hair.m, HAIR);
  r.ell(40, 29, 20, 18, hair.m, HAIR);

  // Sword slung on the back: grip, guard and pommel rise over the far shoulder
  r.line([62, 72 + b, 70, 40 + b], 4.4, '#4a2a1c', MISC, 0, false);
  r.line([61.4, 71 + b, 69.4, 40 + b], 1.4, '#8a5a34', MISC, MISC, false);
  for (let k = 0; k < 4; k++) r.line([63.6 + k * 1.4, 64 + b - k * 6, 67.8 + k * 1.4, 65 + b - k * 6], 1, '#2a160e', MISC, MISC, false);
  r.line([54, 68 + b, 74, 74 + b], 4.6, '#f2bd3c', METAL, 0, false);
  r.line([54, 67 + b, 73, 72.6 + b], 1.4, '#ffe89a', METAL, METAL, false);
  r.line([55, 70.4 + b, 74, 76 + b], 1.2, '#a8741a', METAL, METAL, false);
  r.ell(70.6, 37 + b, 3.6, 3.6, '#f2bd3c', METAL);
  r.ell(70.6, 37 + b, 1.8, 1.8, '#cc2a3c', MISC, METAL);
  r.rect(69, 35 + b, 2, 1, '#ffe89a', METAL, METAL);

  drawBust(r, b, steel, METAL, 2);
  // Pauldrons
  r.ell(15, 88 + b, 13, 10, steel.m, METAL); r.ell(14, 86 + b, 11, 7, steel.l, METAL, METAL);
  r.ell(11, 83 + b, 4, 2, steel.hi, METAL, METAL);
  r.line([3, 92 + b, 15, 97 + b, 27, 91 + b], 1.4, steel.dd, METAL, METAL);
  r.ell(66, 88 + b, 13, 10, steel.d, METAL); r.ell(65, 86 + b, 11, 7, steel.m, METAL, METAL);
  r.line([54, 91 + b, 66, 97 + b, 78, 92 + b], 1.4, steel.dd, METAL, METAL);
  r.rect(13, 89 + b, 2, 2, '#f2bd3c', MISC, METAL); r.rect(65, 89 + b, 2, 2, '#f2bd3c', MISC, METAL);
  // Breastplate ridge
  r.line([40, 84 + b, 40, 96], 1, steel.d, METAL, METAL, false);
  r.line([32, 86 + b, 36, 96], 1, steel.l, METAL, METAL, false);

  drawFaceBase(r);

  // Scarf wrapped high on the neck
  r.blob([27, 75 + b, 34, 71 + b, 46, 71 + b, 54, 74 + b, 56, 82 + b, 41, 88 + b, 26, 82 + b], crim.m, CLOTH);
  r.blob([44, 73 + b, 54, 74 + b, 56, 82 + b, 46, 86 + b, 48, 78 + b], crim.d, CLOTH, CLOTH);
  r.line([29, 75 + b, 36, 72.6 + b, 46, 73 + b], 1.6, crim.l, CLOTH, CLOTH);
  r.line([30, 79 + b, 40, 82 + b, 52, 78 + b], 1, crim.dd, CLOTH, CLOTH);
  r.line([33, 83 + b, 41, 86 + b], 1, crim.dd, CLOTH, CLOTH, false);

  // Fringe shadow, then the fringe: four swept spikes
  const locks = [
    [21, 26, 27, 20, 33, 21, 32, 32, 28, 41 + s * 0.3, 25, 34],
    [30, 21, 37, 18, 42, 19, 40, 30, 36, 39 + s * 0.3, 33, 30],
    [40, 19, 47, 18, 51, 20, 48, 30, 44, 36 + s * 0.3, 42, 29],
    [49, 19, 55, 21, 59, 27, 58, 38 + s * 0.3, 54, 32, 51, 27],
  ];
  for (const l of locks) r.blob(shift(l, 0.5, 2.5), SK.d, SKIN, SKIN);
  for (const l of locks) lock(r, l, hair);
  r.line([32, 22, 31, 32, 28, 40 + s * 0.3], 1, hair.d, HAIR, HAIR);
  r.line([41, 20, 40, 30, 36, 38 + s * 0.3], 1, hair.d, HAIR, HAIR);
  r.line([50, 20, 48, 30, 44, 35 + s * 0.3], 1, hair.d, HAIR, HAIR);
  // Sideburn
  lock(r, [20, 30, 25, 29, 26, 44, 23, 50, 21, 42], hair, [25, 30, 25.5, 44]);
  shine(r, [24, 19, 32, 14.5, 42, 13, 52, 15, 59, 20], hair);
  r.line([20, 30, 22, 20, 30, 11], 1, hair.dd, HAIR, HAIR);

  drawFeatures(r, { eye: { d: '#16407a', m: '#2f78c8', l: '#7fc4ff' }, brow: hair.dd, style: 'bold', mouth: 1, lid: f.lid });
  drawBrows(r, hair.dd, 1, 2.4);
  // A scar through the near brow
  r.line([29, 33, 31, 39], 1, SK.dd, MISC, 0, false);
}

function mage(r: Raster, f: Frame): void {
  const hair: Tone = { dd: '#4a2a8a', d: '#7d50c8', m: '#bb92f4', l: '#e2ccff', hi: '#ffffff' };
  const hat: Tone = { dd: '#1d0d47', d: '#34196f', m: '#5a30ac', l: '#8d5fe0', hi: '#b996ff' };
  const robe: Tone = { dd: '#1d0d47', d: '#34196f', m: '#4f2a9a', l: '#7b4fd0', hi: '#a37cf0' };
  const gold = '#f7c948', goldD = '#b8831c', goldL = '#fff3b0';
  const { s, b } = f;

  // Hair falling behind the shoulders, both sides
  r.blob([18, 28, 12, 50, 8 + s, 76, 6 + s * 1.5, 98, 30 + s, 98, 28, 70, 26, 40], hair.d, HAIR);
  r.blob([56, 30, 54, 70, 52 + s, 98, 76 + s * 1.5, 98, 72 + s, 76, 68, 50, 62, 28], hair.d, HAIR);
  r.line([14, 52, 11 + s, 76, 10 + s * 1.5, 96], 1, hair.dd, HAIR, HAIR);
  r.line([20, 50, 18 + s, 78, 20 + s * 1.5, 96], 1.6, hair.m, HAIR, HAIR);
  r.line([66, 52, 68 + s, 76, 70 + s * 1.5, 96], 1.6, hair.m, HAIR, HAIR);
  r.line([61, 56, 60 + s, 80, 58 + s, 96], 1, hair.dd, HAIR, HAIR);
  r.ell(40, 32, 21, 18, hair.d, HAIR);

  drawBust(r, b, robe, CLOTH);
  // Mantle collar and a star clasp
  r.blob([24, 78 + b, 40, 73 + b, 56, 78 + b, 52, 88 + b, 40, 93 + b, 28, 88 + b], robe.l, CLOTH2);
  r.blob([42, 76 + b, 56, 78 + b, 52, 88 + b, 41, 93 + b], robe.m, CLOTH2, CLOTH2);
  r.line([24, 78 + b, 28, 88 + b, 40, 93 + b, 52, 88 + b, 56, 78 + b], 1.6, gold, MISC, 0, false);
  r.poly([40, 80 + b, 41.6, 83.4 + b, 45, 84 + b, 42.4, 86.4 + b, 43, 90 + b, 40, 88.2 + b, 37, 90 + b, 37.6, 86.4 + b, 35, 84 + b, 38.4, 83.4 + b], gold, METAL);
  r.rect(39, 84 + b, 2, 2, goldL, METAL, METAL);
  r.rect(18, 90 + b, 1, 1, goldL, MISC, CLOTH); r.rect(62, 92 + b, 1, 1, goldL, MISC, CLOTH); r.rect(22, 95, 1, 1, gold, MISC, CLOTH);

  drawFaceBase(r);

  // Straight fringe with pointed tips, and two long locks framing the face
  const fringe = [24, 26, 40, 22, 56, 26, 57, 37, 53, 40, 50, 33, 47, 40, 43, 33.5, 40, 40, 36, 33.5, 33, 40, 29, 34, 26, 39];
  r.poly(shift(fringe, 0.5, 2.5), SK.d, SKIN, SKIN);
  r.poly(fringe, hair.m, HAIR);
  r.line([36, 26, 36, 33], 1, hair.d, HAIR, HAIR, false); r.line([43, 26, 43, 33], 1, hair.d, HAIR, HAIR, false);
  r.line([50, 26, 50, 32.5], 1, hair.d, HAIR, HAIR, false); r.line([29, 27, 29, 33.5], 1, hair.d, HAIR, HAIR, false);
  const sideL = [20, 28, 26, 28, 27.5, 50, 25 + s * 0.6, 68, 21 + s * 0.8, 60, 20, 44];
  const sideR = [55, 29, 61, 28, 62, 46, 60 + s * 0.6, 66, 56.5 + s * 0.8, 58, 56, 44];
  r.blob(shift(sideL, 1.5, 1), SK.d, SKIN, SKIN);
  lock(r, sideL, hair, [26, 30, 27, 50, 25 + s * 0.6, 66]);
  lock(r, sideR, hair, [56, 30, 56.5, 46, 57 + s * 0.6, 58]);
  r.line([22, 32, 22.5, 50, 22 + s * 0.6, 60], 1, hair.l, HAIR, HAIR);
  r.line([59, 32, 60, 46, 59 + s * 0.6, 60], 1, hair.l, HAIR, HAIR);
  shine(r, [27, 29, 34, 27.4, 42, 27, 50, 27.6, 55, 29], hair, 2);

  drawFeatures(r, { eye: { d: '#a3560f', m: '#f0a92e', l: '#ffe07a' }, brow: hair.dd, style: 'sleepy', mouth: 2, lid: f.lid });
  drawBrows(r, hair.dd, -0.5, 1.2);
  // Beauty mark under the near eye
  r.rect(30, 55, 1, 1, INK, MISC, SKIN);

  // The hat: brim shadow first, then brim, crown with a bent tip, band and star
  r.ell(40, 27, 31, 6, SK.d, SKIN, SKIN);
  r.ell(40, 27, 31, 6, hair.d, HAIR, HAIR);
  r.ell(40, 21.5, 38, 7.5, hat.d, HAT);
  r.ell(40, 20, 37, 6, hat.m, HAT, HAT);
  r.line([8, 20, 22, 15.5, 40, 14.5], 1.4, hat.l, HAT, HAT);
  r.blob([21, 20, 25, 8, 34, -2, 48, -4, 62 + s * 0.5, -1, 70 + s, 6, 66 + s, 11, 58 + s * 0.5, 7, 55, 12, 58, 20, 40, 23], hat.m, HAT);
  r.blob([44, 2, 56, 0, 66 + s, 6, 64 + s, 10, 57 + s * 0.5, 6.5, 53, 12, 57, 20, 46, 22, 46, 10], hat.d, HAT, HAT);
  r.line([25, 9, 30, 2, 38, -1.5], 1.6, hat.l, HAT, HAT);
  r.line([21.5, 18, 40, 21.5, 58, 18], 3.4, gold, METAL, HAT);
  r.line([22, 19.4, 40, 22.8, 58, 19.4], 1, goldD, METAL, METAL);
  r.poly([31, 13, 32.4, 16, 35.6, 16.4, 33.2, 18.6, 33.8, 22, 31, 20.2, 28.2, 22, 28.8, 18.6, 26.4, 16.4, 29.6, 16], goldL, MISC);

  // Motes of arcane light drifting up
  const tw = f.tick;
  const motes = [[8, 44], [72, 58], [6, 70], [74, 34], [12, 30]];
  for (let i = 0; i < motes.length; i++) {
    const on = (i + tw) % 3;
    const x = motes[i][0], y = motes[i][1] - ((tw + i) % 3) * 2;
    if (on === 0) { r.rect(x, y - 1, 1, 3, '#f3e3ff'); r.rect(x - 1, y, 3, 1, '#f3e3ff'); r.rect(x, y, 1, 1, '#ffffff'); }
    else if (on === 1) r.rect(x, y, 1, 1, '#d7b8ff');
  }
}

function archer(r: Raster, f: Frame): void {
  const hair: Tone = { dd: '#8a5a17', d: '#c8922a', m: '#f4d264', l: '#fff3b0', hi: '#ffffff' };
  const hood: Tone = { dd: '#0c2f20', d: '#1a5639', m: '#2f8f57', l: '#63c987', hi: '#a8eebc' };
  const lea: Tone = { dd: '#3d2614', d: '#6b4423', m: '#94683a', l: '#c4925a', hi: '#e8c08a' };
  const { s, b } = f;

  // Bow behind the near shoulder; arrows over the far one
  r.line([4, 98, 2, 70, 6, 44, 16, 24], 3.4, lea.d, MISC);
  r.line([4, 96, 2.5, 70, 6.5, 45, 16, 25], 1, lea.l, MISC, MISC);
  r.line([16, 23, 9, 98], 1, '#efe9d6', MISC, 0, false);
  r.line([15, 24, 19, 19], 2, '#f2bd3c', METAL, 0, false);
  const shafts = [[66, 74, 70, 42], [70, 76, 76, 46], [63, 74, 64, 38]];
  for (let i = 0; i < shafts.length; i++) {
    const a = shafts[i];
    r.line(a, 1.4, '#d9c7a0', MISC, 0, false);
    r.poly([a[2] - 2.5, a[3] + 8, a[2], a[3] - 2, a[2] + 2.5, a[3] + 8], i === 1 ? '#f6f1e4' : '#e2483f', MISC);
    r.line([a[2], a[3] - 1, a[2], a[3] + 8], 1, i === 1 ? '#c9c0ac' : '#9c1f2c', MISC, MISC, false);
  }

  // Hood: outer shell, shadowed opening
  r.blob([15, 46, 17, 24, 28, 9, 42, 5, 57, 9, 65, 24, 67, 46, 63, 64, 55, 76, 25, 76, 18, 64], hood.m, CLOTH);
  r.blob([42, 5, 57, 9, 65, 24, 67, 46, 63, 64, 55, 76, 50, 76, 60, 60, 62, 40, 58, 22, 50, 12], hood.d, CLOTH, CLOTH);
  r.line([18, 40, 20, 24, 29, 12, 40, 7.5], 2, hood.l, CLOTH, CLOTH);
  r.line([21, 36, 23, 25, 30, 15], 1, hood.hi, CLOTH, CLOTH);
  r.blob([22, 46, 24, 29, 32, 19, 42, 17, 52, 19, 59, 29, 61, 46, 58, 60, 50, 69, 30, 69, 24, 60], hood.dd, CLOTH2);
  // A feather tucked in the hood band
  r.blob([55, 14, 60, 0 + s * 0.5, 66 + s, -3, 64 + s * 0.5, 8, 59, 17], '#f6f1e4', MISC);
  r.line([56, 15, 61 + s * 0.4, 5, 65 + s, -2], 1, '#c9c0ac', MISC, MISC);
  r.blob([61 + s * 0.6, 2, 66 + s, -3, 65 + s * 0.8, 5], '#e2483f', MISC, MISC);

  drawBust(r, b, lea, CLOTH);
  // Mantle over the shoulders, quiver strap, lacing
  r.blob([16, 86 + b, 24, 75 + b, 40, 71 + b, 56, 75 + b, 64, 86 + b, 54, 90 + b, 40, 86 + b, 26, 90 + b], hood.m, CLOTH2);
  r.blob([46, 73 + b, 56, 75 + b, 64, 86 + b, 54, 90 + b, 46, 87 + b], hood.d, CLOTH2, CLOTH2);
  r.line([17, 85.5 + b, 26, 89 + b, 40, 85 + b, 54, 89 + b, 63, 85.5 + b], 1, hood.dd, CLOTH2, CLOTH2);
  r.line([22, 79 + b, 30, 74.5 + b, 38, 72.6 + b], 1.4, hood.l, CLOTH2, CLOTH2);
  r.line([28, 92 + b, 54, 99], 2.4, lea.dd, MISC, CLOTH, false);
  r.rect(38, 92 + b, 1, 1, lea.hi, MISC, CLOTH); r.rect(40, 94 + b, 1, 1, lea.hi, MISC, CLOTH);

  drawFaceBase(r);

  // Swept blond fringe
  const locks = [
    [23, 31, 28, 23, 36, 21, 35, 31, 30, 41 + s * 0.3, 26, 36],
    [33, 22, 41, 19, 47, 20, 44, 30, 39, 39 + s * 0.3, 36, 31],
    [45, 20, 52, 21, 58, 27, 58, 39 + s * 0.3, 53, 34, 49, 37, 48, 28],
  ];
  for (const l of locks) r.blob(shift(l, 0.5, 2.5), SK.d, SKIN, SKIN);
  for (const l of locks) lock(r, l, hair);
  r.line([35, 23, 34, 31, 30, 40 + s * 0.3], 1, hair.d, HAIR, HAIR);
  r.line([46, 21, 44, 30, 39, 38 + s * 0.3], 1, hair.d, HAIR, HAIR);
  shine(r, [27, 27, 34, 24.4, 42, 23.4, 50, 24.6, 55, 27.6], hair, 2);
  // Hood rim casts onto the hair
  r.line([24, 30, 30, 21, 42, 18, 54, 21, 59, 30], 2, hair.d, HAIR, HAIR);

  // Braid over the far shoulder
  const bx = [57.5, 59.5, 60.5, 60, 59], by = [52, 60, 68, 76, 84];
  for (let i = 0; i < bx.length; i++) {
    const x = bx[i] + s * (i / 6), y = by[i];
    r.ell(x, y, 3.6, 4.8, hair.m, HAIR);
    r.ell(x + 1, y + 2, 2.6, 2.4, hair.d, HAIR, HAIR);
    r.rect(x - 2, y - 3, 2, 2, hair.l, HAIR, HAIR);
  }
  r.rect(57 + s * 0.8, 88, 5, 2, '#e2483f'); r.rect(57 + s * 0.8, 88, 5, 1, '#ff8a80');
  r.blob([57 + s, 90, 62 + s, 90, 61 + s * 1.2, 97, 58 + s * 1.2, 97], hair.m, HAIR);

  drawFeatures(r, { eye: { d: '#0f5a3a', m: '#2fa56a', l: '#8ef0b0' }, brow: hair.dd, style: 'keen', mouth: 4, lid: f.lid });
  drawBrows(r, hair.dd, 1.3, 1.5);
}

function healer(r: Raster, f: Frame): void {
  const hair: Tone = { dd: '#a67a35', d: '#d3ab5c', m: '#f7e6a6', l: '#fffbe2', hi: '#ffffff' };
  const robe: Tone = { dd: '#8d86a8', d: '#bdb6d2', m: '#eceaf6', l: '#ffffff', hi: '#ffffff' };
  const gold = '#f5b942', goldD = '#b57c1c', goldL = '#ffe89a';
  const { s, b } = f;

  // A wide fall of hair behind everything
  r.blob([40, 8, 20, 16, 12, 44, 8 + s, 76, 4 + s * 1.5, 98, 76 + s * 1.5, 98, 72 + s, 76, 68, 44, 60, 16], hair.d, HAIR);
  for (const x of [12, 20, 62, 70]) {
    r.line([x, 50, x - 1 + s, 76, x - 2 + s * 1.5, 97], 1.6, hair.m, HAIR, HAIR);
  }
  r.line([16, 52, 14 + s, 78, 15 + s * 1.5, 97], 1, hair.dd, HAIR, HAIR);
  r.line([66, 54, 67 + s, 78, 66 + s * 1.5, 97], 1, hair.dd, HAIR, HAIR);
  r.ell(40, 30, 22, 20, hair.m, HAIR);

  drawBust(r, b, robe, CLOTH);
  // Gold-edged collar, stole and brooch
  r.blob([26, 78 + b, 40, 73 + b, 54, 78 + b, 50, 86 + b, 40, 90 + b, 30, 86 + b], robe.l, CLOTH2);
  r.line([26, 78 + b, 30, 86 + b, 40, 90 + b, 50, 86 + b, 54, 78 + b], 1.8, gold, METAL, 0, false);
  r.line([27, 79.4 + b, 31, 87 + b, 40, 91.2 + b], 1, goldD, METAL, METAL, false);
  r.poly([36, 90 + b, 44, 90 + b, 45, 100, 35, 100], gold, METAL, 0);
  r.rect(39, 92 + b, 2, 8, goldL, METAL, METAL);
  r.ell(40, 84 + b, 3.2, 3.6, '#2fa9a0', MISC); r.ell(40, 84 + b, 2.2, 2.6, '#4fd6c8', MISC, MISC);
  r.rect(39, 82 + b, 1, 2, '#eafffb', MISC, MISC);
  r.line([20, 84 + b, 22, 96], 1, robe.d, CLOTH, CLOTH, false);

  drawFaceBase(r);

  // Centre-parted fringe sweeping to both sides
  const fl = [22, 30, 28, 21, 40, 17, 41, 24, 36, 29, 32, 40 + s * 0.3, 27, 34, 24, 39];
  const fr = [40, 17, 52, 20, 59, 29, 58, 40 + s * 0.3, 54, 33, 50, 39 + s * 0.3, 46, 29, 41, 24];
  r.blob(shift(fl, 0.5, 2.5), SK.d, SKIN, SKIN); r.blob(shift(fr, 0.5, 2.5), SK.d, SKIN, SKIN);
  lock(r, fl, hair, [40, 19, 36, 28, 32, 38 + s * 0.3]);
  lock(r, fr, hair, [41, 19, 46, 28, 50, 37 + s * 0.3]);
  r.line([30, 24, 28, 32], 1, hair.d, HAIR, HAIR, false); r.line([53, 24, 54.5, 32], 1, hair.d, HAIR, HAIR, false);
  // Long locks in front of the shoulders
  const sideL = [19, 30, 25, 30, 27, 54, 25 + s * 0.6, 80, 20 + s, 88, 18 + s * 0.6, 60];
  const sideR = [56, 31, 62, 30, 63, 58, 62 + s * 0.6, 88, 57 + s, 80, 56, 56];
  r.blob(shift(sideL, 1.5, 1), SK.d, SKIN, SKIN);
  lock(r, sideL, hair, [25, 32, 26.5, 54, 24.5 + s * 0.6, 78]);
  lock(r, sideR, hair, [57, 33, 57, 56, 58 + s * 0.8, 78]);
  r.line([21, 34, 21, 58, 21 + s * 0.6, 80], 1, hair.l, HAIR, HAIR);
  r.line([60, 34, 61, 58, 60 + s * 0.6, 82], 1, hair.l, HAIR, HAIR);
  shine(r, [23, 21, 31, 15.5, 41, 13.5, 51, 15.5, 58, 21], hair, 3);
  // Ahoge
  r.line([40, 11, 37, 4, 42 + s * 0.5, 0, 46 + s, 3], 2, hair.m, HAIR);
  r.line([40, 10, 37.6, 4.4, 42 + s * 0.5, 1], 1, hair.l, HAIR, HAIR);

  // Circlet with a teal stone
  r.line([23, 28, 31, 24.6, 40, 23.4, 50, 24.8, 58, 28], 2, gold, METAL);
  r.line([24, 27.4, 31, 24, 40, 22.8], 1, goldL, METAL, METAL);
  r.poly([40, 20.5, 43.5, 25, 40, 30, 36.5, 25], '#2fa9a0', MISC);
  r.poly([40, 21.8, 42.2, 25, 40, 28.4, 37.8, 25], '#4fd6c8', MISC, MISC);
  r.rect(39, 23, 1, 2, '#eafffb', MISC, MISC);

  drawFeatures(r, { eye: { d: '#12706c', m: '#2fb3ac', l: '#a4f4ea' }, brow: hair.dd, style: 'soft', mouth: 6, lid: f.lid });
  drawBrows(r, hair.dd, -1.1, 1.2);

  // Soft sparks of light
  const tw = f.tick;
  const motes = [[9, 30], [71, 26], [6, 60], [74, 54]];
  for (let i = 0; i < motes.length; i++) {
    const on = (i + tw) % 3;
    const x = motes[i][0], y = motes[i][1];
    if (on === 0) { r.rect(x, y - 2, 1, 5, '#fff7c8'); r.rect(x - 2, y, 5, 1, '#fff7c8'); r.rect(x, y, 1, 1, '#ffffff'); }
    else if (on === 1) { r.rect(x, y - 1, 1, 3, '#ffe89a'); r.rect(x - 1, y, 3, 1, '#ffe89a'); }
  }
}

function rogue(r: Raster, f: Frame): void {
  const hair: Tone = { dd: '#6c7a92', d: '#a3b1c8', m: '#e3eaf4', l: '#ffffff', hi: '#ffffff' };
  const hood: Tone = { dd: '#0b0e15', d: '#1a202b', m: '#2e3745', l: '#4d5c72', hi: '#7388a3' };
  const gear: Tone = { dd: '#081419', d: '#102a33', m: '#1b3d49', l: '#2c6474', hi: '#58b6c6' };
  const crim: Tone = { dd: '#5a0f20', d: '#8a1528', m: '#d42c3b', l: '#f76a6a', hi: '#ffa7a0' };
  const { s, b } = f;

  // Scarf tails streaming off the near shoulder
  r.blob([26, 76 + b, 12 - s, 72 + b, 2 - s * 1.5, 78 + b, 0 - s * 1.5, 88 + b, 12 - s, 84 + b, 24, 86 + b], crim.d, CLOTH2);
  r.blob([24, 80 + b, 10 - s, 84 + b, 3 - s * 1.5, 94 + b, 14 - s, 93 + b, 24, 88 + b], crim.dd, CLOTH2);
  r.line([24, 78 + b, 12 - s, 75 + b, 4 - s * 1.5, 80 + b], 1, crim.m, CLOTH2, CLOTH2);
  // Dagger hilt over the far shoulder
  r.line([66, 74, 73, 52], 3, '#151a23', MISC, 0, false);
  r.line([62, 68, 73, 72], 2.4, '#b8862c', METAL, 0, false);
  r.ell(73.6, 50, 2.2, 2.2, '#58e0f0', MISC);
  r.rect(73, 49, 1, 1, '#ffffff', MISC, MISC);

  // Cowl: peaked, deep
  r.blob([14, 48, 16, 26, 26, 10, 40, 1, 52, 8, 64, 24, 67, 48, 63, 66, 54, 78, 26, 78, 18, 66], hood.m, CLOTH);
  r.blob([40, 1, 52, 8, 64, 24, 67, 48, 63, 66, 54, 78, 49, 78, 59, 62, 61, 42, 56, 22, 47, 10], hood.d, CLOTH, CLOTH);
  r.line([17, 42, 19, 26, 28, 12, 39, 3.5], 2, hood.l, CLOTH, CLOTH);
  r.line([20, 38, 22, 27, 29, 16], 1, hood.hi, CLOTH, CLOTH);
  r.blob([22, 47, 24, 30, 32, 19, 41, 16, 51, 19, 58, 30, 60, 47, 57, 60, 50, 70, 30, 70, 24, 60], hood.dd, CLOTH2);

  drawBust(r, b, gear, CLOTH);
  r.line([20, 84 + b, 44, 100], 2.6, '#5a3a22', MISC, CLOTH, false);
  r.line([60, 84 + b, 36, 100], 2.6, '#4a2f1b', MISC, CLOTH, false);
  r.rect(39, 94 + b, 3, 3, '#f2bd3c', METAL, 0);
  r.line([16, 88 + b, 24, 80 + b, 32, 77 + b], 1, gear.hi, CLOTH, CLOTH);

  drawFaceBase(r);
  // The whole face sits in the hood's shadow
  r.blob([24, 30, 40, 22, 56, 26, 59, 34, 40, 38, 24, 40], SK.d, SKIN, SKIN);

  // Silver hair: one long lock across the near eye
  const locks = [
    [24, 30, 30, 22, 38, 20, 38, 32, 34, 44 + s * 0.4, 29, 50 + s * 0.4, 27, 40],
    [36, 20, 45, 19, 51, 21, 48, 30, 43, 38 + s * 0.3, 41, 30],
    [49, 20, 55, 23, 59, 30, 58, 39 + s * 0.3, 54, 33, 52, 28],
  ];
  for (const l of locks) r.blob(shift(l, 0.5, 2.5), SK.dd, SKIN, SKIN);
  for (const l of locks) lock(r, l, hair);
  r.line([37, 22, 37, 32, 33, 43 + s * 0.4], 1, hair.d, HAIR, HAIR);
  r.line([50, 21, 48, 30, 43, 37 + s * 0.3], 1, hair.d, HAIR, HAIR);
  r.line([29, 30, 30, 40, 29, 48 + s * 0.4], 1, hair.d, HAIR, HAIR);
  r.line([24, 31, 30, 22, 41, 18.5, 53, 21, 59, 30], 2.4, hair.dd, HAIR, HAIR);

  drawFeatures(r, { eye: { d: '#0f6f86', m: '#3cc8e0', l: '#c2f8ff' }, brow: hair.dd, style: 'cat', mouth: 3, lid: f.lid });
  drawBrows(r, '#4a556a', 1.6);

  // Scarf mask over nose and mouth, wound round the neck
  r.blob([23, 50, 31, 52.5, 42, 51, 50, 52.5, 59, 49, 60, 60, 55, 72 + b * 0.5, 41, 80 + b, 27, 74 + b * 0.5, 23, 62], crim.m, CLOTH);
  r.blob([48, 53, 59, 49, 60, 60, 55, 72 + b * 0.5, 44, 79 + b, 49, 66], crim.d, CLOTH, CLOTH);
  r.line([24, 51, 31, 53.4, 42, 52, 50, 53.4, 58, 50.4], 1.4, crim.l, CLOTH, CLOTH);
  r.line([42, 52, 43.5, 56, 43, 60], 1, crim.l, CLOTH, CLOTH);
  r.line([26, 60, 34, 64, 44, 65, 56, 61], 1, crim.dd, CLOTH, CLOTH);
  r.line([27, 67, 36, 71, 46, 72, 55, 68], 1, crim.dd, CLOTH, CLOTH);
  r.blob([26, 72 + b, 41, 78 + b, 56, 72 + b, 58, 80 + b, 41, 87 + b, 24, 80 + b], crim.m, CLOTH);
  r.line([27, 78 + b, 41, 84 + b, 56, 78 + b], 1, crim.dd, CLOTH, CLOTH);
  r.line([28, 74 + b, 40, 79 + b], 1, crim.l, CLOTH, CLOTH, false);
}

function alchemist(r: Raster, f: Frame): void {
  const hair: Tone = { dd: '#34451c', d: '#566b2b', m: '#93a640', l: '#cfe06e', hi: '#f1fbb0' };
  const coat: Tone = { dd: '#5a370c', d: '#8a5a17', m: '#d49a2f', l: '#f2c868', hi: '#fff0b8' };
  const brass = '#e0ad48', brassD = '#8a5f1e', brassL = '#ffe9a8';
  const { s, b } = f;

  // Unruly hair: a mass with tufts in every direction
  r.ell(40, 30, 23, 21, hair.d, HAIR);
  const lumps = [[21, 21, 7, 6], [30, 11, 8, 6], [43, 7, 8, 6], [55, 11, 8, 6], [63, 22, 7, 7], [65, 34, 5, 6], [16, 33, 5, 6], [19, 44, 4, 4]];
  for (const [lx, ly, lrx, lry] of lumps) r.ell(lx, ly, lrx, lry, hair.m, HAIR);
  const cowlicks = [[37, 5, 34, -6, 45, 2], [55, 8, 68, -1, 62, 14], [20, 17, 8, 9, 24, 13], [64, 28, 76, 30, 66, 37]];
  for (const t of cowlicks) r.poly(t, hair.m, HAIR);
  r.line([24, 14, 30, 8, 38, 5], 1.6, hair.l, HAIR, HAIR);
  r.line([50, 5, 57, 8, 63, 16], 1, hair.d, HAIR, HAIR);
  r.ell(40, 28, 20, 17, hair.m, HAIR);

  drawBust(r, b, coat, CLOTH, 1);
  // High collar, dark shirt, bandolier with glowing vials
  r.poly([30, 76 + b, 50, 76 + b, 46, 100, 34, 100], '#3b2a20', CLOTH2);
  r.blob([20, 82 + b, 26, 68 + b, 34, 70 + b, 37, 86 + b, 30, 96], coat.l, CLOTH);
  r.blob([60, 82 + b, 54, 68 + b, 46, 70 + b, 43, 86 + b, 50, 96], coat.m, CLOTH);
  r.line([26, 69 + b, 33, 71 + b, 36, 85 + b], 1, coat.hi, CLOTH, CLOTH);
  r.line([54, 69 + b, 47, 71 + b, 44, 85 + b], 1, coat.dd, CLOTH, CLOTH);
  r.line([16, 80 + b, 60, 100], 4, '#5a3a22', MISC, 0, false);
  r.line([16, 79 + b, 60, 99], 1, '#8a5f3a', MISC, MISC, false);
  const vials: Array<[number, number, string, string]> = [[24, 82, '#6fd42a', '#eaffb0'], [34, 86.5, '#62e8d2', '#effffb'], [44, 91, '#f472b6', '#ffd0e8']];
  for (let i = 0; i < vials.length; i++) {
    const [vx, vy, c, hl] = vials[i];
    r.rect(vx, vy + b - 2, 3, 2, '#d7f5e6'); r.rect(vx, vy + b - 3, 3, 1, brassD);
    r.rect(vx - 1, vy + b, 5, 6, c); r.rect(vx - 1, vy + b, 1, 5, hl);
    r.rect(vx + 1 + ((f.tick + i) % 2), vy + b + 1 + ((f.tick + i) % 3), 1, 1, hl);
  }

  drawFaceBase(r);

  // Short messy fringe
  const locks = [
    [21, 30, 26, 22, 33, 21, 31, 31, 27, 38 + s * 0.3, 24, 34],
    [31, 22, 38, 19, 42, 20, 40, 29, 36, 35 + s * 0.3, 34, 29],
    [41, 20, 47, 19, 51, 21, 49, 29, 46, 33 + s * 0.3, 43, 28],
    [50, 21, 55, 22, 59, 28, 58, 36 + s * 0.3, 54, 31, 52, 27],
  ];
  for (const l of locks) r.blob(shift(l, 0.5, 2.5), SK.d, SKIN, SKIN);
  for (const l of locks) lock(r, l, hair);
  r.line([32, 22, 31, 30, 27, 37], 1, hair.d, HAIR, HAIR);
  r.line([41, 21, 40, 29, 36, 34], 1, hair.d, HAIR, HAIR);
  r.line([50, 21, 49, 29, 46, 32], 1, hair.d, HAIR, HAIR);
  lock(r, [19, 30, 24, 29, 25, 42, 22, 48, 20, 40], hair, [24, 30, 24.5, 42]);
  shine(r, [23, 13, 32, 8.5, 42, 7, 52, 9, 60, 14], hair);

  // Goggles pushed up onto the forehead
  r.line([19, 24, 30, 20.5, 41, 19.6, 52, 20.5, 61, 24], 3.2, '#5a3a22', MISC);
  r.line([19, 23, 30, 19.6, 41, 18.8], 1, '#8a5f3a', MISC, MISC);
  for (const [gx, gy, rr] of [[31.5, 21, 6.6], [50, 21, 6]] as const) {
    r.ell(gx, gy, rr, rr, brassD, METAL);
    r.ell(gx, gy - 0.4, rr - 0.8, rr - 0.8, brass, METAL, METAL);
    r.ell(gx, gy, rr - 2.2, rr - 2.2, '#17756c', MISC);
    r.ell(gx + 0.6, gy + 0.8, rr - 3, rr - 3, '#62e8d2', MISC, MISC);
    r.line([gx - 2.6, gy + 0.6, gx + 0.4, gy - 2.6], 1.4, '#effffb', MISC, MISC, false);
    r.rect(gx + 1.6, gy + 1.6, 1, 1, '#effffb', MISC, MISC);
    r.rect(gx - rr + 1, gy - rr + 2, 2, 1, brassL, METAL, METAL);
  }
  r.rect(39.5, 20, 4, 2, brassD, METAL);

  drawFeatures(r, { eye: { d: '#6d3a0f', m: '#c47a26', l: '#ffcf70' }, brow: hair.dd, style: 'round', mouth: 5, freckles: true, lid: f.lid });
  drawBrows(r, hair.dd, -0.3, 1.8, 1.6);

  // A flask held up in the corner, bubbling
  const fx = 70, fy = 62 + b;
  r.rect(fx - 2, fy - 10, 4, 2, brassD); r.rect(fx - 1, fy - 8, 3, 4, '#d7f5e6');
  r.ell(fx, fy, 6.5, 6.5, '#d7f5e6', MISC);
  r.ell(fx, fy + 1.2, 5.4, 5, '#6fd42a', MISC, MISC);
  r.ell(fx, fy + 3.2, 4.4, 2.6, '#3f8f1c', MISC, MISC);
  r.rect(fx - 4, fy - 2, 1, 4, '#effffb', MISC, MISC); r.rect(fx - 3, fy - 3, 1, 1, '#effffb', MISC, MISC);
  const bt = f.tick % 3;
  r.rect(fx + 1, fy + 1 - bt, 1, 1, '#eaffb0', MISC, MISC); r.rect(fx - 1, fy + 3 - bt, 1, 1, '#c6f76a', MISC, MISC);
  r.rect(fx + (bt === 1 ? 1 : -1), fy - 13 - bt * 2, 1, 1, '#c6f76a'); r.rect(fx + 2, fy - 16 - bt, bt === 2 ? 2 : 1, 1, '#eaffb0');
  // Gloved hand under it
  r.blob([65, fy + 6, 76, fy + 6, 77, fy + 11, 73, fy + 13, 66, fy + 12], '#5a3a22', MISC);
  r.line([66, fy + 7, 75, fy + 7], 1, '#8a5f3a', MISC, MISC, false);
  r.line([69, fy + 9, 69, fy + 12], 1, '#3d2614', MISC, MISC, false); r.line([72, fy + 9, 72, fy + 12], 1, '#3d2614', MISC, MISC, false);
  r.line([70, fy + 12, 66, 100], 5, coat.m, CLOTH, 0, false);
  r.line([68.6, fy + 13, 64.6, 100], 1, coat.l, CLOTH, CLOTH, false);
}

const PAINTERS: Readonly<Record<PortraitClass, (r: Raster, f: Frame) => void>> = {
  warrior, mage, archer, healer, rogue, alchemist,
};

/** Cool rim light on the right edge, then a dark tinted outline all round. */
function finish(r: Raster, rim: number): void {
  const p = r.px;
  const lit = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W - 1; x++) {
      const i = y * W + x;
      if (p[i * 4 + 3] !== 0 && p[(i + 1) * 4 + 3] === 0) lit[i] = 1;
    }
  }
  const rr = (rim >> 16) & 255, rg = (rim >> 8) & 255, rb = rim & 255;
  for (let i = 0; i < W * H; i++) {
    if (!lit[i]) continue;
    const o = i * 4;
    p[o] = (p[o] + rr) >> 1; p[o + 1] = (p[o + 1] + rg) >> 1; p[o + 2] = (p[o + 2] + rb) >> 1;
  }
  const src = new Uint8ClampedArray(p);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 4;
      if (src[o + 3] !== 0) continue;
      let cr = 0, cg = 0, cb = 0, n = 0;
      if (x > 0 && src[o - 1] !== 0) { cr += src[o - 4]; cg += src[o - 3]; cb += src[o - 2]; n++; }
      if (x < W - 1 && src[o + 7] !== 0) { cr += src[o + 4]; cg += src[o + 5]; cb += src[o + 6]; n++; }
      if (y > 0 && src[o - W * 4 + 3] !== 0) { cr += src[o - W * 4]; cg += src[o - W * 4 + 1]; cb += src[o - W * 4 + 2]; n++; }
      if (y < H - 1 && src[o + W * 4 + 3] !== 0) { cr += src[o + W * 4]; cg += src[o + W * 4 + 1]; cb += src[o + W * 4 + 2]; n++; }
      if (n === 0) continue;
      p[o] = (cr / n) * 0.2 + 8; p[o + 1] = (cg / n) * 0.15 + 5; p[o + 2] = (cb / n) * 0.24 + 16; p[o + 3] = 255;
    }
  }
}

const RIM: Readonly<Record<PortraitClass, string>> = {
  warrior: '#ffd9c4', mage: '#d9c4ff', archer: '#d2ffe0', healer: '#fff6cf', rogue: '#a8f1ff', alchemist: '#eaffb0',
};

// ── cache ───────────────────────────────────────────────────────────────────

const SWAY_STEPS = 5; // -2..2 px at the tips
let raster: Raster | null = null;
const frames = new Map<number, HTMLCanvasElement>();

function bake(cls: PortraitClass, swayIdx: number, breath: number, lid: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');
  if (!ctx) return c;
  if (!raster) raster = new Raster();
  raster.clear();
  PAINTERS[cls](raster, { s: swayIdx - 2, b: breath - 5, lid, tick: swayIdx });
  finish(raster, rgb(RIM[cls]));
  const img = ctx.createImageData(W, H);
  img.data.set(raster.px);
  ctx.putImageData(img, 0, 0);
  return c;
}

/**
 * The baked frame for a moment in time. `t` is seconds; it drives the hair and
 * cloth sway, a slow breath and an occasional blink.
 */
export function getPortraitFrame(cls: PortraitClass, t: number): HTMLCanvasElement {
  const ci = CLASS_ORDER.indexOf(cls);
  const tt = t + ci * 0.7;
  const swayIdx = Math.max(0, Math.min(SWAY_STEPS - 1, Math.round(2 + Math.sin(tt * 1.3) * 2.2)));
  const breath = Math.sin(tt * 1.7) > 0.3 ? 1 : 0;
  // A blink every few seconds: half-lid, shut, half-lid.
  const bt = (tt + ci * 1.3) % 3.9;
  const lid = bt > 3.72 ? (bt > 3.78 && bt < 3.86 ? 2 : 1) : 0;
  const key = ((ci * SWAY_STEPS + swayIdx) * 2 + breath) * 3 + lid;
  let c = frames.get(key);
  if (!c) {
    c = bake(cls, swayIdx, breath, lid);
    frames.set(key, c);
  }
  return c;
}

/**
 * Draw one portrait into an 80×96 context (clears it first).
 */
export function drawPortrait(ctx: CanvasRenderingContext2D, cls: PortraitClass, t: number): void {
  ctx.clearRect(0, 0, W, H);
  ctx.drawImage(getPortraitFrame(cls, t), 0, 0);
}
