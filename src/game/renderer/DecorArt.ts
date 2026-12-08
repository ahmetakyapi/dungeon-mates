// Environment props, drawn in code at painted-texture density.
//
// Every prop is rasterised once into its own canvas at HD (3 backing pixels per
// logical pixel) with soft shading and a contact shadow, so it sits on the
// painted floor instead of reading as a 16 px sticker on top of it. Nothing here
// is copied from outside art: shapes, palettes and shading are this file's own.
// Sprites are baked into the ground chunks (GroundCache) and never drawn per
// frame; only flames (see `flameSprite`) animate.
import { HD } from './PaintedWorld';

export type PropSprite = {
  canvas: HTMLCanvasElement;
  /** Logical size. */
  w: number;
  h: number;
  /** Anchor (logical px inside the sprite) that lands on the prop's floor point. */
  ax: number;
  ay: number;
};

// --- Prop ids (numbers so the decor tables stay typed arrays) ---
export const PROP_BONES = 1;
export const PROP_SKULLS = 2;
export const PROP_CANDLES = 3;
export const PROP_URN = 4;
export const PROP_SARCOPHAGUS = 5;
export const PROP_PILLAR = 6;
export const PROP_RUBBLE = 7;
export const PROP_CRATE = 8;
export const PROP_BARREL = 9;
export const PROP_STATUE = 10;
export const PROP_GRATE = 11;
export const PROP_WEB = 12;
export const PROP_CRYSTAL = 13;
export const PROP_MUSHROOM = 14;
export const PROP_STALAGMITE = 15;
export const PROP_ROCKS = 16;
export const PROP_LAVA_ROCK = 17;
export const PROP_OBSIDIAN = 18;
export const PROP_FIRE_BOWL = 19;
export const PROP_BRAZIER = 20;
export const PROP_WEAPON_RACK = 22;
export const PROP_BEDROLL = 23;
export const PROP_CHAR_BONES = 24;

// Flat ground marks
export const DECAL_CRACK = 40;
export const DECAL_MOSS = 41;
export const DECAL_PUDDLE = 42;
export const DECAL_EMBERS = 43;
export const DECAL_STAIN = 44;
export const DECAL_ROOTS = 45;
export const DECAL_ASH = 46;
export const DECAL_LEAVES = 47;

// Wall-face dressing (drawn over the lower front face of a wall tile)
export const WALL_BANNER = 60;
export const WALL_CHAINS = 61;
export const WALL_NICHE = 62;
export const WALL_CRYSTAL = 63;
export const WALL_MAGMA = 64;
export const WALL_VINES = 65;
export const WALL_SHIELD = 66;
export const WALL_DRIP = 67;

/** Where flames sit on a prop, relative to its anchor (logical px). */
export const FLAME_OFFSETS: Readonly<Record<number, ReadonlyArray<readonly [number, number, number]>>> = {
  // [dx, dy, size 0 small · 1 medium · 2 large]
  [PROP_CANDLES]: [[-3, -9, 0], [1, -12, 0], [4, -7, 0]],
  [PROP_FIRE_BOWL]: [[0, -13, 1]],
  [PROP_BRAZIER]: [[0, -19, 2]],
  [WALL_NICHE]: [[0, -1, 0]],
};

const sprites = new Map<number, PropSprite>();

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = Math.ceil(w * HD);
  c.height = Math.ceil(h * HD);
  const g = c.getContext('2d');
  if (!g) return null;
  g.scale(HD, HD);
  g.imageSmoothingEnabled = true;
  g.lineJoin = 'round';
  g.lineCap = 'round';
  return [c, g];
}

// ---------------------------------------------------------------------------
// Drawing helpers (logical units; the context is pre-scaled to HD)
// ---------------------------------------------------------------------------

/** Soft contact shadow: the single most important cue that a prop stands on the floor. */
function contactShadow(g: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number, a = 0.55): void {
  g.save();
  g.translate(cx, cy);
  g.scale(1, ry / rx);
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, rx);
  gr.addColorStop(0, `rgba(4,4,10,${a})`);
  gr.addColorStop(0.6, `rgba(4,4,10,${a * 0.55})`);
  gr.addColorStop(1, 'rgba(4,4,10,0)');
  g.fillStyle = gr;
  g.beginPath();
  g.arc(0, 0, rx, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

function lin(g: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, stops: ReadonlyArray<readonly [number, string]>): CanvasGradient {
  const gr = g.createLinearGradient(x0, y0, x1, y1);
  for (const [o, c] of stops) gr.addColorStop(o, c);
  return gr;
}

function ellipse(g: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number, fill: string | CanvasGradient): void {
  g.fillStyle = fill;
  g.beginPath();
  g.ellipse(cx, cy, Math.max(0.1, rx), Math.max(0.1, ry), 0, 0, Math.PI * 2);
  g.fill();
}

function poly(g: CanvasRenderingContext2D, pts: ReadonlyArray<number>, fill: string | CanvasGradient, stroke?: string, lw = 0.5): void {
  g.beginPath();
  g.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
  g.closePath();
  g.fillStyle = fill;
  g.fill();
  if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); }
}

function rrect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, fill: string | CanvasGradient): void {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
  g.fillStyle = fill;
  g.fill();
}

/** Small deterministic PRNG so a variant always draws the same way. */
function rng(seed: number): () => number {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

function bone(g: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, w: number, col: string, shade: string): void {
  g.strokeStyle = shade;
  g.lineWidth = w + 0.6;
  g.beginPath(); g.moveTo(x0, y0 + 0.3); g.lineTo(x1, y1 + 0.3); g.stroke();
  g.strokeStyle = col;
  g.lineWidth = w;
  g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
  for (const [x, y] of [[x0, y0], [x1, y1]] as const) {
    const dx = (x1 - x0), dy = (y1 - y0);
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len;
    ellipse(g, x + nx * w * 0.45, y + ny * w * 0.45, w * 0.62, w * 0.62, col);
    ellipse(g, x - nx * w * 0.45, y - ny * w * 0.45, w * 0.62, w * 0.62, col);
  }
}

function skull(g: CanvasRenderingContext2D, cx: number, cy: number, s: number, tone = 0): void {
  const base = tone === 0 ? '#e6dcc4' : tone === 1 ? '#cfc3a6' : '#5a4a3e';
  const shade = tone === 2 ? '#2a1e18' : '#8f8268';
  ellipse(g, cx, cy + s * 0.15, s * 1.0, s * 0.92, shade);
  ellipse(g, cx, cy, s, s * 0.9, lin(g, cx - s, cy - s, cx + s, cy + s, [[0, tone === 2 ? '#7a6656' : '#fbf4e2'], [0.6, base], [1, shade]]));
  rrect(g, cx - s * 0.55, cy + s * 0.45, s * 1.1, s * 0.55, s * 0.2, base);
  ellipse(g, cx - s * 0.38, cy + s * 0.05, s * 0.26, s * 0.3, '#1a1410');
  ellipse(g, cx + s * 0.38, cy + s * 0.05, s * 0.26, s * 0.3, '#1a1410');
  poly(g, [cx, cy + s * 0.3, cx - s * 0.1, cy + s * 0.5, cx + s * 0.1, cy + s * 0.5], '#2a2018');
  g.strokeStyle = shade; g.lineWidth = 0.35;
  for (let i = -1; i <= 1; i++) { g.beginPath(); g.moveTo(cx + i * s * 0.22, cy + s * 0.62); g.lineTo(cx + i * s * 0.22, cy + s * 0.95); g.stroke(); }
}

function stoneBlock(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, top: string, side: string, dark: string): void {
  rrect(g, x, y + h * 0.35, w, h * 0.65, 0.8, lin(g, x, y, x, y + h, [[0, side], [1, dark]]));
  rrect(g, x, y, w, h * 0.42, 0.8, lin(g, x, y, x + w, y + h * 0.4, [[0, top], [1, side]]));
}

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

type Painter = (g: CanvasRenderingContext2D, variant: number, accent: string) => void;
type PropDef = { w: number; h: number; ax: number; ay: number; paint: Painter };

const DEFS: Record<number, PropDef> = {
  [PROP_BONES]: {
    w: 18, h: 12, ax: 9, ay: 8,
    paint: (g, v) => {
      contactShadow(g, 9, 8.5, 8, 2.5, 0.35);
      const r = rng(v + 11);
      const ivory = '#ddd2b8', shade = '#6f6550';
      // two long bones crossed, a short one, a few chips
      bone(g, 4 + r() * 2, 9 + r(), 13 + r() * 2, 4 + r() * 2, 1.15, ivory, shade);
      bone(g, 5 + r() * 2, 4.5 + r(), 12 + r() * 2, 9.5, 1.0, '#cfc3a6', shade);
      bone(g, 12.5, 8.5 + r(), 15.5, 7 + r(), 0.8, '#c4b898', shade);
      g.fillStyle = '#d8cdb2';
      g.fillRect(2 + r() * 3, 9.5, 0.9, 0.6); g.fillRect(14 + r() * 2, 10, 0.7, 0.5);
      if (v % 2 === 0) skull(g, 3.4, 5.6, 2.1, 1);
    },
  },
  [PROP_SKULLS]: {
    w: 16, h: 14, ax: 8, ay: 12,
    paint: (g, v) => {
      contactShadow(g, 8, 12, 7.5, 2.4, 0.5);
      // a little heap of earth and bone chips under them
      ellipse(g, 8, 11.5, 7, 2.2, '#3b3328');
      skull(g, 4.6, 9, 2.4, 1);
      skull(g, 11.2, 9.3, 2.3, v % 2);
      skull(g, 8, 5.6, 2.6, 0);
      g.fillStyle = '#c9bd9f';
      g.fillRect(2, 11.4, 1.2, 0.6); g.fillRect(12.5, 11.8, 1.5, 0.5);
    },
  },
  [PROP_CANDLES]: {
    w: 16, h: 16, ax: 8, ay: 13,
    paint: (g) => {
      contactShadow(g, 8, 13, 7, 2.3, 0.45);
      ellipse(g, 8, 13, 6, 1.7, '#d8ccb0'); // pooled wax
      ellipse(g, 8, 12.8, 5, 1.2, '#efe6cf');
      const candle = (x: number, top: number, w: number): void => {
        rrect(g, x - w / 2, top, w, 13 - top, 0.5, lin(g, x - w / 2, 0, x + w / 2, 0, [[0, '#fff8e6'], [0.55, '#e9dcbc'], [1, '#a8987a']]));
        ellipse(g, x, top, w / 2, 0.55, '#fffaf0');
        g.strokeStyle = '#2a2018'; g.lineWidth = 0.35;
        g.beginPath(); g.moveTo(x, top); g.lineTo(x, top - 0.9); g.stroke();
        // drips
        g.fillStyle = '#f6efdb';
        g.fillRect(x - w / 2, top + 0.3, 0.5, 1.6); g.fillRect(x + w / 2 - 0.5, top + 0.5, 0.5, 1.1);
      };
      candle(5, 4.2, 1.9);
      candle(9, 1.2, 2.2);
      candle(12, 6.2, 1.8);
    },
  },
  [PROP_URN]: {
    w: 12, h: 15, ax: 6, ay: 13,
    paint: (g, v) => {
      contactShadow(g, 6, 13, 5, 1.8, 0.5);
      const body = v % 3 === 2 ? ['#8a5a3c', '#5e3a26', '#2e1c12'] : ['#7c7a8e', '#4c4a5c', '#232230'];
      g.beginPath();
      g.moveTo(4, 3); g.bezierCurveTo(0.5, 6, 0.8, 12, 4, 13.2);
      g.lineTo(8, 13.2); g.bezierCurveTo(11.2, 12, 11.5, 6, 8, 3); g.closePath();
      g.fillStyle = lin(g, 1, 0, 11, 0, [[0, body[0]], [0.45, body[1]], [1, body[2]]]); g.fill();
      rrect(g, 3.6, 1.6, 4.8, 1.8, 0.5, body[0]);
      ellipse(g, 6, 1.7, 2.4, 0.6, '#14121a');
      g.strokeStyle = 'rgba(255,240,210,0.25)'; g.lineWidth = 0.5;
      g.beginPath(); g.moveTo(1.8, 8); g.quadraticCurveTo(6, 9.3, 10.2, 8); g.stroke();
      if (v % 2 === 1) { // crack
        g.strokeStyle = '#151218'; g.lineWidth = 0.4;
        g.beginPath(); g.moveTo(7.5, 4); g.lineTo(6.6, 6.5); g.lineTo(7.8, 8.5); g.lineTo(7, 11); g.stroke();
      }
      ellipse(g, 3.4, 6.5, 0.6, 2, 'rgba(255,255,255,0.18)');
    },
  },
  [PROP_SARCOPHAGUS]: {
    w: 22, h: 16, ax: 11, ay: 14,
    paint: (g, _v, accent) => {
      contactShadow(g, 11, 14, 11, 2.6, 0.55);
      stoneBlock(g, 1.5, 3, 19, 11, '#77778a', '#55556a', '#2a2a38');
      // lid
      rrect(g, 2.5, 1.5, 17, 7, 1.4, lin(g, 2, 1, 19, 8, [[0, '#9a9aae'], [1, '#62627a']]));
      g.strokeStyle = 'rgba(20,18,30,0.65)'; g.lineWidth = 0.5;
      g.strokeRect(4, 2.8, 14, 4.4);
      // carved cross/sigil in the floor's accent, worn
      g.strokeStyle = accent; g.globalAlpha = 0.55; g.lineWidth = 0.8;
      g.beginPath(); g.moveTo(11, 3.3); g.lineTo(11, 6.8); g.moveTo(9, 4.6); g.lineTo(13, 4.6); g.stroke();
      g.globalAlpha = 1;
      g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(3, 1.8, 16, 0.6);
      // moss creeping on the base
      ellipse(g, 4, 13.2, 2.2, 0.8, 'rgba(74,110,70,0.7)');
    },
  },
  [PROP_PILLAR]: {
    w: 14, h: 22, ax: 7, ay: 19,
    paint: (g, v) => {
      contactShadow(g, 7, 19, 7, 2.4, 0.55);
      // plinth
      stoneBlock(g, 1, 15, 12, 5, '#8a8a9c', '#5e5e72', '#2c2c3a');
      // broken shaft
      const top = v % 2 === 0 ? 4 : 8;
      g.beginPath();
      g.moveTo(3, 16); g.lineTo(3, top + 1.5); g.lineTo(5, top); g.lineTo(6.5, top + 1.8); g.lineTo(8.5, top - 0.5); g.lineTo(11, top + 2); g.lineTo(11, 16); g.closePath();
      g.fillStyle = lin(g, 3, 0, 11, 0, [[0, '#a4a4b6'], [0.4, '#7c7c90'], [1, '#3e3e50']]); g.fill();
      g.strokeStyle = 'rgba(20,20,30,0.45)'; g.lineWidth = 0.45;
      for (let x = 5; x <= 9; x += 2) { g.beginPath(); g.moveTo(x, top + 2.5); g.lineTo(x, 15.5); g.stroke(); }
      // fallen chunk
      stoneBlock(g, 10, 16.5, 4, 3, '#8c8ca0', '#5a5a6e', '#2a2a36');
    },
  },
  [PROP_RUBBLE]: {
    w: 18, h: 11, ax: 9, ay: 8,
    paint: (g, v) => {
      contactShadow(g, 9, 8.5, 8.5, 2.4, 0.4);
      const r = rng(v + 31);
      for (let i = 0; i < 7; i++) {
        const x = 2 + r() * 13, y = 4 + r() * 5, s = 1.2 + r() * 2.2;
        const t = r();
        poly(g, [x - s, y + s * 0.4, x - s * 0.4, y - s * 0.6, x + s * 0.6, y - s * 0.5, x + s, y + s * 0.3, x + s * 0.2, y + s * 0.7],
          lin(g, x - s, y - s, x + s, y + s, [[0, t < 0.5 ? '#9a98a8' : '#8a7f72'], [1, '#34323e']]));
      }
      g.fillStyle = 'rgba(160,150,140,0.5)';
      for (let i = 0; i < 6; i++) g.fillRect(1 + r() * 16, 7 + r() * 3, 0.6, 0.5);
    },
  },
  [PROP_CRATE]: {
    // [loot-reach] (9 Ara 2026): açık çam tahtadan, çivili X kuşaklı yük kasası — koyu kahve, demir köşeli
    // eski kasa sandığa benziyor, "açılamayan sandık" gibi okunuyordu. Kapak yok, üstü tahta aralıklı.
    w: 14, h: 15, ax: 7, ay: 13,
    paint: (g, v) => {
      contactShadow(g, 7, 13.2, 6.6, 2, 0.5);
      // Üst yüz: tahtalar arası koyu aralık
      rrect(g, 1.5, 2, 11, 3.4, 0.3, lin(g, 1, 2, 12, 5.4, [[0, '#e2c48e'], [1, '#c8a46a']]));
      g.fillStyle = 'rgba(70,46,20,0.55)';
      g.fillRect(1.8, 3.05, 10.4, 0.35); g.fillRect(1.8, 4.2, 10.4, 0.35);
      // Ön yüz: yatay tahtalar
      rrect(g, 1.5, 5.4, 11, 8, 0.3, lin(g, 0, 5.4, 0, 13.4, [[0, '#cfa86c'], [1, '#9c7642']]));
      g.fillStyle = 'rgba(80,52,22,0.45)';
      g.fillRect(1.8, 8, 10.4, 0.3); g.fillRect(1.8, 10.7, 10.4, 0.3);
      // X kuşak ve çerçeve (daha koyu tahta)
      g.strokeStyle = '#7a5428'; g.lineWidth = 1.1; g.lineCap = 'round';
      g.beginPath(); g.moveTo(2.6, 6.4); g.lineTo(11.4, 12.4); g.moveTo(11.4, 6.4); g.lineTo(2.6, 12.4); g.stroke();
      g.strokeStyle = '#5c3c1a'; g.lineWidth = 0.5;
      g.strokeRect(1.5, 5.4, 11, 8); g.strokeRect(1.5, 2, 11, 3.4);
      // Çiviler
      g.fillStyle = '#4a3a2a';
      g.fillRect(2.2, 6, 0.6, 0.6); g.fillRect(11.2, 6, 0.6, 0.6); g.fillRect(2.2, 12.3, 0.6, 0.6); g.fillRect(11.2, 12.3, 0.6, 0.6);
      g.lineCap = 'butt';
      if (v % 2 === 1) { // yanında küçük ikinci kasa
        rrect(g, 8.5, 9, 5, 4.5, 0.3, '#b89058');
        g.strokeStyle = '#5c3c1a'; g.lineWidth = 0.45; g.strokeRect(8.5, 9, 5, 4.5);
        g.beginPath(); g.moveTo(8.9, 9.4); g.lineTo(13.1, 13.1); g.stroke();
      }
    },
  },
  [PROP_BARREL]: {
    w: 12, h: 15, ax: 6, ay: 13,
    paint: (g, v) => {
      contactShadow(g, 6, 13.2, 5.4, 1.8, 0.55);
      g.beginPath();
      g.moveTo(2, 3); g.quadraticCurveTo(0.8, 8, 2, 13); g.lineTo(10, 13); g.quadraticCurveTo(11.2, 8, 10, 3); g.closePath();
      g.fillStyle = lin(g, 1, 0, 11, 0, [[0, '#6c4426'], [0.35, '#9a6a3c'], [1, '#3a2414']]); g.fill();
      g.strokeStyle = 'rgba(30,18,8,0.6)'; g.lineWidth = 0.35;
      for (let x = 3.5; x <= 8.5; x += 1.7) { g.beginPath(); g.moveTo(x, 3.2); g.lineTo(x, 12.8); g.stroke(); }
      g.strokeStyle = '#4a4e58'; g.lineWidth = 0.9;
      g.beginPath(); g.moveTo(1.3, 5.2); g.quadraticCurveTo(6, 6, 10.7, 5.2); g.stroke();
      g.beginPath(); g.moveTo(1.3, 10.8); g.quadraticCurveTo(6, 11.6, 10.7, 10.8); g.stroke();
      ellipse(g, 6, 3, 4, 1.2, v % 2 === 0 ? '#7e5430' : '#2a3a4a');
      ellipse(g, 6, 3, 3.2, 0.8, v % 2 === 0 ? '#5a3a1e' : '#3a5a6e');
    },
  },
  [PROP_STATUE]: {
    w: 16, h: 30, ax: 8, ay: 28,
    paint: (g, _v, accent) => {
      contactShadow(g, 8, 28, 8, 2.4, 0.6);
      stoneBlock(g, 2, 22, 12, 6.5, '#8e8ea2', '#62627a', '#2c2c3c');
      // hooded figure with folded hands
      g.beginPath();
      g.moveTo(4, 23); g.quadraticCurveTo(3.5, 14, 5.2, 9); g.quadraticCurveTo(8, 3, 10.8, 9); g.quadraticCurveTo(12.5, 14, 12, 23); g.closePath();
      g.fillStyle = lin(g, 3, 0, 13, 0, [[0, '#b2b2c4'], [0.45, '#86869c'], [1, '#3e3e52']]); g.fill();
      // hood shadow
      ellipse(g, 8, 8.4, 2.2, 2.5, '#1a1a26');
      ellipse(g, 8, 7.4, 2.6, 1.6, '#9a9ab0');
      // hands / sword hilt
      rrect(g, 6.6, 13, 2.8, 2, 0.6, '#a6a6b8');
      g.fillStyle = '#5a5a70'; g.fillRect(7.6, 15, 0.8, 7);
      // robe folds
      g.strokeStyle = 'rgba(30,30,44,0.5)'; g.lineWidth = 0.45;
      g.beginPath(); g.moveTo(5.5, 16); g.lineTo(5, 22.5); g.moveTo(10.5, 16); g.lineTo(11, 22.5); g.stroke();
      // a worn accent gem on the plinth
      ellipse(g, 8, 24.6, 0.9, 0.7, accent);
      // moss
      ellipse(g, 3.5, 27.5, 1.8, 0.7, 'rgba(70,110,72,0.7)');
    },
  },
  [PROP_GRATE]: {
    w: 14, h: 12, ax: 7, ay: 6,
    paint: (g) => {
      ellipse(g, 7, 6, 6.4, 4.6, 'rgba(0,0,0,0.25)');
      rrect(g, 1.5, 1.5, 11, 9, 1, '#0a0a10');
      rrect(g, 1.5, 1.5, 11, 9, 1, lin(g, 0, 1, 0, 10, [[0, 'rgba(0,0,0,0)'], [1, 'rgba(40,60,70,0.35)']]));
      g.strokeStyle = '#6e7280'; g.lineWidth = 0.8;
      g.strokeRect(1.5, 1.5, 11, 9);
      for (let x = 4; x <= 10; x += 2) { g.beginPath(); g.moveTo(x, 1.8); g.lineTo(x, 10.2); g.stroke(); }
      g.strokeStyle = 'rgba(200,205,215,0.35)'; g.lineWidth = 0.3;
      for (let x = 4; x <= 10; x += 2) { g.beginPath(); g.moveTo(x - 0.25, 1.8); g.lineTo(x - 0.25, 10.2); g.stroke(); }
    },
  },
  [PROP_WEB]: {
    // Drawn in a room's top-left corner; the decor flips it for the right side.
    w: 16, h: 16, ax: 0, ay: 0,
    paint: (g, v) => {
      g.strokeStyle = 'rgba(225,228,236,0.55)';
      g.lineWidth = 0.35;
      const spokes = 5;
      for (let i = 0; i <= spokes; i++) {
        const a = (i / spokes) * Math.PI / 2;
        g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * 15, Math.sin(a) * 15); g.stroke();
      }
      for (let r = 3; r <= 14; r += 2.6 + (v % 2) * 0.4) {
        g.beginPath();
        for (let i = 0; i <= spokes; i++) {
          const a = (i / spokes) * Math.PI / 2;
          const sag = r * (0.88 + ((i % 2) * 0.05));
          const x = Math.cos(a) * sag, y = Math.sin(a) * sag;
          if (i === 0) g.moveTo(x, y); else g.quadraticCurveTo(Math.cos(a - 0.15) * r * 0.8, Math.sin(a - 0.15) * r * 0.8, x, y);
        }
        g.stroke();
      }
      g.fillStyle = 'rgba(235,238,245,0.5)';
      g.fillRect(6, 5, 0.6, 0.6);
    },
  },
  [PROP_CRYSTAL]: {
    w: 16, h: 20, ax: 8, ay: 17,
    paint: (g, v) => {
      contactShadow(g, 8, 17, 7, 2.2, 0.5);
      const cool = v % 2 === 0;
      const hi = cool ? '#d9fbff' : '#f2ddff';
      const mid = cool ? '#5fd6f0' : '#b07cf0';
      const dk = cool ? '#1a5a78' : '#4a2478';
      // halo
      const gr = g.createRadialGradient(8, 10, 0, 8, 10, 9);
      gr.addColorStop(0, cool ? 'rgba(120,230,255,0.35)' : 'rgba(190,140,255,0.35)');
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 16, 20);
      ellipse(g, 8, 16.5, 5.5, 1.6, '#2a2a34');
      const shard = (bx: number, by: number, h: number, w: number, lean: number): void => {
        const tx = bx + lean, ty = by - h;
        poly(g, [bx - w, by, tx - w * 0.3, ty + w * 0.8, tx, ty, bx, by + 0.5], lin(g, bx - w, by, tx, ty, [[0, dk], [1, mid]]));
        poly(g, [bx, by + 0.5, tx, ty, tx + w * 0.35, ty + w * 0.8, bx + w, by], lin(g, bx, by, tx, ty, [[0, mid], [1, hi]]));
        g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 0.3;
        g.beginPath(); g.moveTo(bx, by); g.lineTo(tx, ty); g.stroke();
      };
      shard(5, 16.5, 6, 1.6, -1.6);
      shard(11, 16.5, 7, 1.7, 1.8);
      shard(8, 16.8, 13 + (v % 3), 2.2, 0.3);
      g.fillStyle = '#ffffff';
      g.fillRect(8.2, 6, 0.5, 0.5); g.fillRect(11.6, 11, 0.4, 0.4);
    },
  },
  [PROP_MUSHROOM]: {
    w: 16, h: 14, ax: 8, ay: 12,
    paint: (g, v) => {
      contactShadow(g, 8, 12, 7, 2, 0.45);
      const teal = v % 2 === 0;
      const cap = teal ? ['#b8fff0', '#3fd6b4', '#13685a'] : ['#ffd2f4', '#d06ac4', '#5a2050'];
      const glow = g.createRadialGradient(8, 7, 0, 8, 7, 8);
      glow.addColorStop(0, teal ? 'rgba(80,240,200,0.3)' : 'rgba(230,110,220,0.3)');
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = glow; g.fillRect(0, 0, 16, 14);
      const shroom = (x: number, y: number, s: number): void => {
        rrect(g, x - s * 0.22, y - s * 1.2, s * 0.44, s * 1.2, s * 0.15, lin(g, x - 1, 0, x + 1, 0, [[0, '#e8e2d0'], [1, '#8a8270']]));
        g.beginPath();
        g.ellipse(x, y - s * 1.2, s, s * 0.62, 0, Math.PI, 0);
        g.quadraticCurveTo(x, y - s * 0.95, x - s, y - s * 1.2);
        g.fillStyle = lin(g, x, y - s * 1.9, x, y - s, [[0, cap[0]], [0.5, cap[1]], [1, cap[2]]]); g.fill();
        g.fillStyle = 'rgba(255,255,255,0.75)';
        g.fillRect(x - s * 0.4, y - s * 1.55, s * 0.18, s * 0.18);
        g.fillRect(x + s * 0.25, y - s * 1.4, s * 0.14, s * 0.14);
      };
      shroom(5, 12, 2.6);
      shroom(11, 12, 2.1);
      shroom(8.2, 12.2, 3.6);
    },
  },
  [PROP_STALAGMITE]: {
    w: 14, h: 22, ax: 7, ay: 20,
    paint: (g, v) => {
      contactShadow(g, 7, 20, 6.5, 2, 0.55);
      const r = rng(v + 7);
      const spike = (bx: number, w: number, h: number, lean: number): void => {
        g.beginPath();
        g.moveTo(bx - w, 20); g.quadraticCurveTo(bx - w * 0.5, 20 - h * 0.5, bx + lean, 20 - h);
        g.quadraticCurveTo(bx + w * 0.5, 20 - h * 0.5, bx + w, 20); g.closePath();
        g.fillStyle = lin(g, bx - w, 0, bx + w, 0, [[0, '#8e8478'], [0.4, '#655c52'], [1, '#2a2622']]); g.fill();
        g.strokeStyle = 'rgba(255,240,220,0.18)'; g.lineWidth = 0.4;
        g.beginPath(); g.moveTo(bx - w * 0.4, 19); g.quadraticCurveTo(bx - w * 0.2, 20 - h * 0.5, bx + lean, 20 - h + 1); g.stroke();
      };
      spike(4, 2.4, 8 + r() * 3, -0.5);
      spike(10, 2.2, 7 + r() * 3, 0.6);
      spike(7, 3.4, 15 + r() * 4, 0.2);
      // wet glint
      ellipse(g, 6.2, 9, 0.35, 1.4, 'rgba(200,230,255,0.4)');
    },
  },
  [PROP_ROCKS]: {
    w: 18, h: 12, ax: 9, ay: 9,
    paint: (g, v) => {
      contactShadow(g, 9, 9.5, 8.5, 2.4, 0.45);
      const r = rng(v + 51);
      const rock = (x: number, y: number, s: number): void => {
        g.beginPath();
        g.moveTo(x - s, y); g.quadraticCurveTo(x - s, y - s * 0.9, x - s * 0.1, y - s);
        g.quadraticCurveTo(x + s, y - s * 0.95, x + s, y); g.closePath();
        g.fillStyle = lin(g, x - s, y - s, x + s * 0.6, y, [[0, '#8a8478'], [1, '#2e2a26']]); g.fill();
      };
      rock(5 + r() * 2, 9.5, 3.2);
      rock(12 + r() * 2, 9.8, 2.6);
      rock(9, 10, 1.6);
      ellipse(g, 4, 6.8, 1.6, 0.6, 'rgba(90,140,90,0.55)');
    },
  },
  [PROP_LAVA_ROCK]: {
    w: 16, h: 13, ax: 8, ay: 10,
    paint: (g, v) => {
      const glow = g.createRadialGradient(8, 8, 0, 8, 8, 9);
      glow.addColorStop(0, 'rgba(255,110,40,0.35)'); glow.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = glow; g.fillRect(0, 0, 16, 13);
      contactShadow(g, 8, 10.5, 7.5, 2.2, 0.55);
      g.beginPath();
      g.moveTo(1.5, 10.5); g.lineTo(2.5, 6); g.lineTo(5.5, 3); g.lineTo(10, 2.4); g.lineTo(13.5, 5); g.lineTo(14.5, 10.5); g.closePath();
      g.fillStyle = lin(g, 2, 2, 14, 11, [[0, '#4a3c38'], [0.5, '#221a1a'], [1, '#0c0808']]); g.fill();
      g.strokeStyle = '#ff8a3a'; g.lineWidth = 0.55;
      g.shadowColor = '#ff6a1a'; g.shadowBlur = 2;
      const r = rng(v + 3);
      g.beginPath(); g.moveTo(4, 9.5); g.lineTo(6 + r(), 6.5); g.lineTo(8.5, 7.5 + r()); g.lineTo(11, 4.5); g.stroke();
      g.beginPath(); g.moveTo(8.5, 7.8); g.lineTo(10.5, 10); g.stroke();
      g.shadowBlur = 0;
      g.strokeStyle = '#ffe2a0'; g.lineWidth = 0.22;
      g.beginPath(); g.moveTo(6.2, 6.6); g.lineTo(8.4, 7.6); g.stroke();
    },
  },
  [PROP_OBSIDIAN]: {
    w: 16, h: 19, ax: 8, ay: 16,
    paint: (g, v) => {
      contactShadow(g, 8, 16, 7, 2, 0.6);
      const shard = (bx: number, h: number, w: number, lean: number): void => {
        poly(g, [bx - w, 16, bx + lean, 16 - h, bx + w, 16], lin(g, bx - w, 16, bx + w, 16 - h, [[0, '#1c1418'], [0.5, '#3c2c34'], [1, '#08060a']]));
        g.strokeStyle = 'rgba(255,120,70,0.65)'; g.lineWidth = 0.35; // rim of lava light
        g.beginPath(); g.moveTo(bx - w, 16); g.lineTo(bx + lean, 16 - h); g.stroke();
        g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 0.25;
        g.beginPath(); g.moveTo(bx + lean * 0.4, 16 - h * 0.4); g.lineTo(bx + lean * 0.8, 16 - h * 0.85); g.stroke();
      };
      shard(4.5, 7 + (v % 2) * 2, 2, -1);
      shard(11.5, 9, 2.2, 1.4);
      shard(8, 14, 2.6, 0.2);
    },
  },
  [PROP_FIRE_BOWL]: {
    w: 14, h: 18, ax: 7, ay: 16,
    paint: (g) => {
      contactShadow(g, 7, 16, 6, 2, 0.6);
      g.strokeStyle = '#2a2a30'; g.lineWidth = 0.9;
      g.beginPath(); g.moveTo(3.5, 16); g.lineTo(5.5, 9.5); g.moveTo(10.5, 16); g.lineTo(8.5, 9.5); g.moveTo(7, 16.2); g.lineTo(7, 10); g.stroke();
      g.beginPath();
      g.moveTo(1.8, 6); g.quadraticCurveTo(7, 12.8, 12.2, 6); g.closePath();
      g.fillStyle = lin(g, 2, 6, 12, 10, [[0, '#5a5a66'], [1, '#18181e']]); g.fill();
      ellipse(g, 7, 6, 5.2, 1.4, '#1a0e08');
      ellipse(g, 7, 6, 4.2, 1, '#ff8a2a'); // coals
      ellipse(g, 7, 6, 2.4, 0.6, '#ffe08a');
    },
  },
  [PROP_BRAZIER]: {
    w: 18, h: 24, ax: 9, ay: 22,
    paint: (g, _v, accent) => {
      contactShadow(g, 9, 22, 8, 2.4, 0.65);
      stoneBlock(g, 3, 16, 12, 6.5, '#7a7a8e', '#505064', '#24242e');
      g.fillStyle = lin(g, 6, 0, 12, 0, [[0, '#6a6a7a'], [0.5, '#3e3e4c'], [1, '#18181e']]);
      g.fillRect(7, 10, 4, 6.5);
      g.beginPath();
      g.moveTo(1.5, 6); g.quadraticCurveTo(9, 14.5, 16.5, 6); g.closePath();
      g.fillStyle = lin(g, 2, 6, 16, 12, [[0, '#7a6a5a'], [0.5, '#4a3e34'], [1, '#1a1410']]); g.fill();
      g.strokeStyle = accent; g.globalAlpha = 0.7; g.lineWidth = 0.6;
      g.beginPath(); g.moveTo(3.5, 8.2); g.quadraticCurveTo(9, 12.6, 14.5, 8.2); g.stroke();
      g.globalAlpha = 1;
      ellipse(g, 9, 6, 7.3, 1.8, '#1a0e08');
      ellipse(g, 9, 6, 6, 1.3, '#ff7a22');
      ellipse(g, 9, 6, 3.4, 0.8, '#ffe08a');
    },
  },
  [PROP_WEAPON_RACK]: {
    w: 16, h: 20, ax: 8, ay: 18,
    paint: (g) => {
      contactShadow(g, 8, 18, 7.5, 2, 0.5);
      g.fillStyle = '#5a3a20'; g.fillRect(2, 6, 1.2, 12); g.fillRect(12.8, 6, 1.2, 12);
      g.fillStyle = '#7a5230'; g.fillRect(1.5, 7, 13, 1.2); g.fillRect(1.5, 14, 13, 1.2);
      // spear, sword, axe leaning on it
      g.strokeStyle = '#6a4a2a'; g.lineWidth = 0.6; g.beginPath(); g.moveTo(5, 18); g.lineTo(5.6, 2); g.stroke();
      poly(g, [5.6, 0.5, 6.4, 2.6, 4.8, 2.6], '#c8ccd6');
      g.strokeStyle = '#b8bcc6'; g.lineWidth = 0.9; g.beginPath(); g.moveTo(8.4, 16.5); g.lineTo(8.4, 4.5); g.stroke();
      g.fillStyle = '#8a6a2a'; g.fillRect(7.2, 15.5, 2.4, 0.7);
      g.strokeStyle = '#6a4a2a'; g.lineWidth = 0.6; g.beginPath(); g.moveTo(11, 18); g.lineTo(11.2, 5); g.stroke();
      poly(g, [11.2, 5, 13.6, 4.4, 13.6, 7.8, 11.2, 7.2], '#9aa0aa');
    },
  },
  [PROP_BEDROLL]: {
    w: 18, h: 10, ax: 9, ay: 7,
    paint: (g, _v, accent) => {
      contactShadow(g, 9, 7, 8.5, 2.6, 0.35);
      rrect(g, 1.5, 2.5, 15, 6, 2, lin(g, 0, 2, 0, 9, [[0, '#7a5a3a'], [1, '#4a3420']]));
      rrect(g, 5, 2.5, 11.5, 6, 2, lin(g, 0, 2, 0, 9, [[0, accent], [1, '#2a2a38']]));
      g.strokeStyle = 'rgba(0,0,0,0.3)'; g.lineWidth = 0.4;
      g.beginPath(); g.moveTo(8, 3); g.lineTo(8, 8); g.moveTo(12, 3); g.lineTo(12, 8); g.stroke();
      ellipse(g, 3.6, 5.5, 2, 2, '#c8b89a');
    },
  },
  [PROP_CHAR_BONES]: {
    w: 18, h: 12, ax: 9, ay: 8,
    paint: (g, v) => {
      // scorch under the remains
      const gr = g.createRadialGradient(9, 8, 0, 9, 8, 8);
      gr.addColorStop(0, 'rgba(10,6,4,0.6)'); gr.addColorStop(1, 'rgba(10,6,4,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 18, 12);
      const r = rng(v + 17);
      bone(g, 4 + r() * 2, 8 + r(), 13, 5 + r() * 2, 1, '#6a5a4c', '#2a1e18');
      bone(g, 8, 9.5, 13 + r() * 2, 9, 0.8, '#5a4a3e', '#2a1e18');
      skull(g, 5, 5.5, 2.1, 2);
      g.fillStyle = '#ff7a2a';
      g.fillRect(10 + r() * 3, 7 + r() * 2, 0.5, 0.5);
    },
  },
};

// ---------------------------------------------------------------------------
// Decals (flat, under props)
// ---------------------------------------------------------------------------

const DECAL_DEFS: Record<number, PropDef> = {
  [DECAL_CRACK]: {
    w: 16, h: 16, ax: 8, ay: 8,
    paint: (g, v) => {
      const r = rng(v + 201);
      g.strokeStyle = 'rgba(8,8,14,0.7)'; g.lineWidth = 0.7;
      let x = 2 + r() * 4, y = 2 + r() * 4;
      g.beginPath(); g.moveTo(x, y);
      for (let i = 0; i < 5; i++) { x += 1.5 + r() * 2; y += 1 + r() * 2.2; g.lineTo(x, y); }
      g.stroke();
      g.lineWidth = 0.45;
      g.beginPath(); g.moveTo(7 + r() * 2, 7 + r() * 2); g.lineTo(11 + r() * 3, 4 + r() * 2); g.stroke();
      g.strokeStyle = 'rgba(200,200,220,0.14)'; g.lineWidth = 0.35;
      g.beginPath(); g.moveTo(2.6, 2.4); g.lineTo(x + 0.6, y - 0.6); g.stroke();
    },
  },
  [DECAL_MOSS]: {
    w: 18, h: 14, ax: 9, ay: 7,
    paint: (g, v) => {
      const r = rng(v + 301);
      for (let i = 0; i < 9; i++) {
        const x = 3 + r() * 12, y = 3 + r() * 8, s = 1.4 + r() * 2.6;
        ellipse(g, x, y, s, s * 0.7, `rgba(${60 + (r() * 30) | 0},${100 + (r() * 40) | 0},${60 + (r() * 20) | 0},0.55)`);
      }
      g.fillStyle = 'rgba(160,210,120,0.5)';
      for (let i = 0; i < 10; i++) g.fillRect(3 + r() * 12, 3 + r() * 8, 0.5, 0.5);
    },
  },
  [DECAL_PUDDLE]: {
    w: 18, h: 12, ax: 9, ay: 6,
    paint: (g, v) => {
      const r = rng(v + 401);
      const rx = 5.5 + r() * 2, ry = 2.6 + r();
      // wet dark rim, then a thin film that mostly shows the stone through it
      ellipse(g, 9, 6, rx + 0.8, ry + 0.6, 'rgba(8,10,16,0.28)');
      ellipse(g, 9, 6, rx, ry, lin(g, 0, 6 - ry, 0, 6 + ry, [[0, 'rgba(120,150,180,0.32)'], [0.5, 'rgba(40,58,80,0.4)'], [1, 'rgba(20,28,40,0.45)']]));
      g.strokeStyle = 'rgba(190,220,245,0.5)'; g.lineWidth = 0.3;
      g.beginPath(); g.ellipse(9, 6, rx - 0.4, ry - 0.3, 0, Math.PI * 1.1, Math.PI * 1.55); g.stroke();
      ellipse(g, 7.4, 5.1, 1.6, 0.3, 'rgba(230,245,255,0.4)');
      ellipse(g, 11, 6.8, 0.8, 0.2, 'rgba(230,245,255,0.25)');
    },
  },
  [DECAL_EMBERS]: {
    w: 18, h: 14, ax: 9, ay: 7,
    paint: (g, v) => {
      const r = rng(v + 501);
      const gr = g.createRadialGradient(9, 7, 0, 9, 7, 8);
      gr.addColorStop(0, 'rgba(14,8,6,0.75)'); gr.addColorStop(1, 'rgba(14,8,6,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 18, 14);
      // [loot-reach] (9 Ara 2026): sarı-turuncu benekler yerde saçılmış altın gibi okunuyordu. Kül lekesi:
      // gri kül pulları + az sayıda sönük koyu kırmızı kor, sarı yok.
      for (let i = 0; i < 7; i++) {
        const x = 3.5 + r() * 11, y = 3 + r() * 8;
        g.fillStyle = r() < 0.5 ? 'rgba(120,112,104,0.7)' : 'rgba(70,64,60,0.8)';
        g.beginPath(); g.ellipse(x, y, 0.9, 0.5, r() * 3, 0, Math.PI * 2); g.fill();
      }
      g.shadowColor = '#b8320c'; g.shadowBlur = 1;
      for (let i = 0; i < 3; i++) {
        const x = 5 + r() * 8, y = 4.5 + r() * 5;
        g.fillStyle = 'rgba(196,58,20,0.75)';
        g.beginPath(); g.arc(x, y, 0.35, 0, Math.PI * 2); g.fill();
      }
      g.shadowBlur = 0;
    },
  },
  [DECAL_STAIN]: {
    w: 18, h: 14, ax: 9, ay: 7,
    paint: (g, v) => {
      const r = rng(v + 601);
      for (let i = 0; i < 5; i++) ellipse(g, 6 + r() * 6, 5 + r() * 4, 2 + r() * 3, 1.4 + r() * 2, 'rgba(60,14,16,0.35)');
      for (let i = 0; i < 5; i++) ellipse(g, 2 + r() * 14, 2 + r() * 10, 0.5, 0.4, 'rgba(70,16,18,0.45)');
    },
  },
  [DECAL_ROOTS]: {
    w: 18, h: 14, ax: 9, ay: 7,
    paint: (g, v) => {
      const r = rng(v + 701);
      g.strokeStyle = 'rgba(70,50,32,0.75)';
      for (let k = 0; k < 3; k++) {
        g.lineWidth = 0.9 - k * 0.2;
        let x = 1 + r() * 3, y = 2 + r() * 10;
        g.beginPath(); g.moveTo(x, y);
        for (let i = 0; i < 4; i++) { x += 3 + r() * 2; y += (r() - 0.5) * 4; g.lineTo(x, y); }
        g.stroke();
      }
    },
  },
  [DECAL_ASH]: {
    w: 18, h: 14, ax: 9, ay: 7,
    paint: (g, v) => {
      const r = rng(v + 801);
      for (let i = 0; i < 6; i++) ellipse(g, 4 + r() * 10, 4 + r() * 6, 1.5 + r() * 3, 1 + r() * 1.6, 'rgba(120,112,108,0.22)');
      for (let i = 0; i < 8; i++) ellipse(g, 3 + r() * 12, 3 + r() * 8, 0.4, 0.3, 'rgba(30,26,26,0.5)');
    },
  },
  [DECAL_LEAVES]: {
    w: 18, h: 14, ax: 9, ay: 7,
    paint: (g, v) => {
      const r = rng(v + 901);
      for (let i = 0; i < 7; i++) {
        const x = 3 + r() * 12, y = 3 + r() * 8;
        g.save(); g.translate(x, y); g.rotate(r() * Math.PI);
        ellipse(g, 0, 0, 1.4, 0.6, r() < 0.5 ? 'rgba(130,90,40,0.7)' : 'rgba(90,70,40,0.7)');
        g.restore();
      }
    },
  },
};

// ---------------------------------------------------------------------------
// Wall-face dressing: logical tile-sized sprites drawn over a front face.
// ---------------------------------------------------------------------------

const WALL_DEFS: Record<number, PropDef> = {
  [WALL_BANNER]: {
    w: 16, h: 16, ax: 0, ay: 0,
    paint: (g, v, accent) => {
      // rod
      g.fillStyle = '#3a2a1a'; g.fillRect(2.5, 3.2, 11, 0.9);
      ellipse(g, 2.5, 3.6, 0.7, 0.7, '#a08040'); ellipse(g, 13.5, 3.6, 0.7, 0.7, '#a08040');
      // cloth with swallowtail
      g.beginPath();
      g.moveTo(4, 4); g.lineTo(12, 4); g.lineTo(12, 14.5); g.lineTo(8, 12.6); g.lineTo(4, 14.5); g.closePath();
      g.fillStyle = lin(g, 4, 0, 12, 0, [[0, shade(accent, -0.45)], [0.35, accent], [0.7, shade(accent, -0.15)], [1, shade(accent, -0.55)]]);
      g.fill();
      // fold shadows
      g.fillStyle = 'rgba(0,0,0,0.22)'; g.fillRect(6.6, 4, 0.6, 9); g.fillRect(9.6, 4, 0.5, 9);
      // trim
      g.strokeStyle = '#d4b062'; g.lineWidth = 0.4;
      g.beginPath(); g.moveTo(4.4, 4.6); g.lineTo(11.6, 4.6); g.stroke();
      // emblem: crown, skull or eye by variant
      g.fillStyle = 'rgba(240,226,190,0.85)';
      if (v % 3 === 0) poly(g, [6, 9.5, 6, 7, 7, 8, 8, 6.6, 9, 8, 10, 7, 10, 9.5], 'rgba(240,226,190,0.85)');
      else if (v % 3 === 1) { ellipse(g, 8, 8, 1.6, 1.4, 'rgba(240,226,190,0.85)'); g.fillStyle = shade(accent, -0.5); g.fillRect(7.1, 7.7, 0.6, 0.6); g.fillRect(8.3, 7.7, 0.6, 0.6); }
      else { ellipse(g, 8, 8.4, 2, 1.1, 'rgba(240,226,190,0.85)'); ellipse(g, 8, 8.4, 0.7, 0.7, shade(accent, -0.5)); }
      // tatter
      g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(10.4, 13, 0.6, 0.8);
    },
  },
  [WALL_CHAINS]: {
    w: 16, h: 16, ax: 0, ay: 0,
    paint: (g, v) => {
      const chain = (x: number, len: number): void => {
        for (let i = 0; i < len; i++) {
          g.strokeStyle = i % 2 === 0 ? '#9aa0ac' : '#5c606c'; g.lineWidth = 0.45;
          g.beginPath(); g.ellipse(x, 4.4 + i * 1.5, i % 2 === 0 ? 0.55 : 0.25, 0.85, 0, 0, Math.PI * 2); g.stroke();
        }
      };
      ellipse(g, 5, 4, 0.8, 0.8, '#4a4e58'); ellipse(g, 11, 4, 0.8, 0.8, '#4a4e58');
      chain(5, 5 + (v % 3));
      chain(11, 4 + ((v + 1) % 3));
      g.strokeStyle = '#7a808c'; g.lineWidth = 0.6;
      g.beginPath(); g.arc(5, 5 + (5 + (v % 3)) * 1.5, 1.1, 0, Math.PI * 2); g.stroke(); // shackle
    },
  },
  [WALL_NICHE]: {
    w: 16, h: 16, ax: 0, ay: 0,
    paint: (g, v) => {
      g.beginPath();
      g.moveTo(5, 13); g.lineTo(5, 8); g.arc(8, 8, 3, Math.PI, 0); g.lineTo(11, 13); g.closePath();
      g.fillStyle = lin(g, 0, 5, 0, 13, [[0, '#08080e'], [1, '#1c1a24']]); g.fill();
      g.strokeStyle = 'rgba(200,200,215,0.3)'; g.lineWidth = 0.4; g.stroke();
      rrect(g, 4.4, 12.6, 7.2, 1, 0.3, '#6a6a7c');
      if (v % 2 === 0) skull(g, 8, 10.8, 1.5, 1);
      else { // candle stub; its flame animates
        rrect(g, 7.3, 9.4, 1.4, 3.2, 0.3, '#ece0c2');
        g.strokeStyle = '#2a2018'; g.lineWidth = 0.3; g.beginPath(); g.moveTo(8, 9.4); g.lineTo(8, 8.8); g.stroke();
      }
    },
  },
  [WALL_CRYSTAL]: {
    w: 16, h: 16, ax: 0, ay: 0,
    paint: (g, v) => {
      const cool = v % 2 === 0;
      const gr = g.createRadialGradient(8, 10, 0, 8, 10, 7);
      gr.addColorStop(0, cool ? 'rgba(110,230,255,0.4)' : 'rgba(190,140,255,0.4)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(0, 3, 16, 13);
      const c = cool ? ['#e0fcff', '#62d8f2', '#1c5c7a'] : ['#f4e0ff', '#b480f2', '#4c267a'];
      const facet = (x: number, y: number, a: number, s: number): void => {
        g.save(); g.translate(x, y); g.rotate(a);
        poly(g, [0, s, -s * 0.4, 0, 0, -s * 1.3, s * 0.4, 0], lin(g, -s, 0, s, 0, [[0, c[2]], [0.5, c[1]], [1, c[0]]]));
        g.restore();
      };
      facet(6, 11, -0.5, 2.2); facet(9, 10.5, 0.2, 2.8); facet(11.2, 12, 0.7, 1.6);
    },
  },
  [WALL_MAGMA]: {
    w: 16, h: 16, ax: 0, ay: 0,
    paint: (g, v) => {
      const r = rng(v + 1301);
      const gr = g.createLinearGradient(0, 16, 0, 5);
      gr.addColorStop(0, 'rgba(255,90,30,0.35)'); gr.addColorStop(1, 'rgba(255,90,30,0)');
      g.fillStyle = gr; g.fillRect(0, 5, 16, 11);
      g.shadowColor = '#ff4a10'; g.shadowBlur = 2;
      g.strokeStyle = '#ff7a2a'; g.lineWidth = 0.7;
      let x = 4 + r() * 8, y = 4.5;
      g.beginPath(); g.moveTo(x, y);
      for (let i = 0; i < 5; i++) { x += (r() - 0.5) * 3; y += 2.1; g.lineTo(x, y); }
      g.stroke();
      g.shadowBlur = 0;
      g.strokeStyle = '#ffe0a0'; g.lineWidth = 0.25;
      g.beginPath(); g.moveTo(x, y - 4); g.lineTo(x + 0.3, y); g.stroke();
      ellipse(g, x, 15.2, 1.6, 0.6, '#ff8a3a');
    },
  },
  [WALL_VINES]: {
    w: 16, h: 16, ax: 0, ay: 0,
    paint: (g, v) => {
      const r = rng(v + 1401);
      for (let k = 0; k < 3; k++) {
        let x = 2 + r() * 12, y = 2.5;
        const len = 5 + r() * 8;
        g.strokeStyle = 'rgba(52,86,48,0.95)'; g.lineWidth = 0.6;
        g.beginPath(); g.moveTo(x, y);
        for (let i = 0; i < len; i += 2) { x += (r() - 0.5) * 1.6; y += 2; g.lineTo(x, y); }
        g.stroke();
        for (let i = 0; i < len / 2; i++) ellipse(g, x + (r() - 0.5) * 2, 3 + r() * (y - 3), 0.9, 0.5, r() < 0.5 ? '#4a7a40' : '#3a6232');
      }
    },
  },
  [WALL_SHIELD]: {
    w: 16, h: 16, ax: 0, ay: 0,
    paint: (g, v, accent) => {
      // crossed blades behind a round shield
      g.strokeStyle = '#a8aeb8'; g.lineWidth = 0.7;
      g.beginPath(); g.moveTo(3.5, 5); g.lineTo(12.5, 13.5); g.moveTo(12.5, 5); g.lineTo(3.5, 13.5); g.stroke();
      ellipse(g, 8, 9.2, 3.6, 3.6, '#3a2a1c');
      ellipse(g, 8, 9.2, 3.1, 3.1, lin(g, 5, 6, 11, 12, [[0, v % 2 ? accent : '#8a6a3a'], [1, '#2a2018']]));
      ellipse(g, 8, 9.2, 0.9, 0.9, '#c8b070');
    },
  },
  [WALL_DRIP]: {
    w: 16, h: 16, ax: 0, ay: 0,
    paint: (g, v) => {
      const r = rng(v + 1501);
      for (let k = 0; k < 3; k++) {
        const x = 2 + r() * 12;
        g.fillStyle = lin(g, 0, 4, 0, 15, [[0, 'rgba(10,12,16,0)'], [0.3, 'rgba(10,12,16,0.35)'], [1, 'rgba(30,44,40,0.45)']]);
        g.fillRect(x, 4, 0.8 + r() * 1.2, 11);
      }
    },
  },
};

/** Mix a #rrggbb colour toward black (amt < 0) or white (amt > 0). */
export function shade(hex: string, amt: number): string {
  const v = parseInt(hex.slice(1), 16);
  let r = (v >> 16) & 255, g = (v >> 8) & 255, b = v & 255;
  if (amt < 0) { r *= 1 + amt; g *= 1 + amt; b *= 1 + amt; }
  else { r += (255 - r) * amt; g += (255 - g) * amt; b += (255 - b) * amt; }
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}

/**
 * The cached sprite for a prop / decal / wall piece. `accentKey` must be stable
 * per accent colour (the floor number works) so recolours get their own entry.
 */
export function propSprite(kind: number, variant: number, accent: string, accentKey: number): PropSprite | null {
  const key = kind * 100000 + (variant & 15) * 1000 + (accentKey & 255);
  const hit = sprites.get(key);
  if (hit) return hit;
  const def = DEFS[kind] ?? DECAL_DEFS[kind] ?? WALL_DEFS[kind];
  if (!def) return null;
  const made = makeCanvas(def.w, def.h);
  if (!made) return null;
  const [canvas, g] = made;
  def.paint(g, variant & 15, accent);
  const spr: PropSprite = { canvas, w: def.w, h: def.h, ax: def.ax, ay: def.ay };
  sprites.set(key, spr);
  return spr;
}

// ---------------------------------------------------------------------------
// Flames: small set of pre-rendered frames, drawn per frame (no allocation).
// ---------------------------------------------------------------------------

export const FLAME_FRAMES = 6;
const FLAME_SIZES: ReadonlyArray<readonly [number, number]> = [[5, 8], [8, 12], [12, 18]];
const flames: HTMLCanvasElement[] = [];

/** Flame frame `f` of size class `s` (0 small · 1 medium · 2 large). Anchor: bottom-centre. */
export function flameSprite(s: number, f: number): HTMLCanvasElement | null {
  const idx = s * FLAME_FRAMES + f;
  if (flames[idx]) return flames[idx];
  const [w, h] = FLAME_SIZES[s];
  const made = makeCanvas(w, h);
  if (!made) return null;
  const [canvas, g] = made;
  const t = (f / FLAME_FRAMES) * Math.PI * 2;
  const sway = Math.sin(t) * w * 0.12;
  const tall = h * (0.86 + Math.sin(t * 2 + 1) * 0.08);
  const layer = (scale: number, color0: string, color1: string): void => {
    const bw = w * 0.42 * scale, top = h - tall * scale;
    g.beginPath();
    g.moveTo(w / 2 - bw, h - 1);
    g.quadraticCurveTo(w / 2 - bw * 1.1, h - tall * scale * 0.45, w / 2 + sway * scale, top);
    g.quadraticCurveTo(w / 2 + bw * 1.1, h - tall * scale * 0.45, w / 2 + bw, h - 1);
    g.quadraticCurveTo(w / 2, h + 0.4, w / 2 - bw, h - 1);
    g.fillStyle = lin(g, 0, top, 0, h, [[0, color0], [1, color1]]);
    g.fill();
  };
  // outer glow
  const glow = g.createRadialGradient(w / 2, h * 0.7, 0, w / 2, h * 0.7, w * 0.6);
  glow.addColorStop(0, 'rgba(255,150,60,0.35)'); glow.addColorStop(1, 'rgba(255,120,40,0)');
  g.fillStyle = glow; g.fillRect(0, 0, w, h);
  layer(1, 'rgba(230,60,20,0.0)', 'rgba(255,110,30,0.95)');
  layer(0.72, 'rgba(255,170,60,0.3)', 'rgba(255,200,90,1)');
  layer(0.42, 'rgba(255,245,200,0.6)', 'rgba(255,255,240,1)');
  flames[idx] = canvas;
  return canvas;
}

export function flameSize(s: number): readonly [number, number] {
  return FLAME_SIZES[s];
}
