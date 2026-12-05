// Shared soft-light sprites for the world's effects.
//
// One look for every glowing thing on the ground and in the air: a solid
// core that falls off smoothly into a halo, never a square. Sprites are baked
// once per colour (bounded cache) at a fixed density and drawn with a single
// drawImage, so the hot paths (particles, projectiles, torches) stay
// allocation-free.
//
//   softDot(color)    a round dot with an anti-aliased rim and a faint halo,
//                     the particle body on the medium/high tiers;
//   glowSprite(color) a wide, soft additive-friendly glow;
//   drawTorchFlame    the wall torch flame: three nested teardrops, swaying
//                     and breathing on smooth time.

const DOT_PX = 32;
const GLOW_PX = 64;
const MAX_SPRITES = 192;

const dots = new Map<string, HTMLCanvasElement>();
const glows = new Map<string, HTMLCanvasElement>();

function parse(color: string): [number, number, number] {
  if (color.startsWith('#')) {
    const h = color.slice(1);
    const full = h.length === 3 ? h[0] + h[0] + h[1] + h[1] + h[2] + h[2] : h.slice(0, 6);
    const n = parseInt(full, 16);
    if (!Number.isNaN(n)) return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const m = /rgba?\(([^)]+)\)/.exec(color);
  if (m) {
    const p = m[1].split(',');
    return [Number(p[0]) | 0, Number(p[1]) | 0, Number(p[2]) | 0];
  }
  return [255, 255, 255];
}

function make(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const g = c.getContext('2d');
  return g ? [c, g] : null;
}

/**
 * Round particle body: the colour solid to ~55% of the radius, an anti-aliased
 * rim, and a halo out to the sprite edge. Drawn at 2× the particle size so
 * the visible disc matches the old square's footprint.
 */
export function softDot(color: string): HTMLCanvasElement | null {
  const hit = dots.get(color);
  if (hit) return hit;
  const m = make(DOT_PX);
  if (!m) return null;
  const [c, g] = m;
  const [r, gg, b] = parse(color);
  const h = DOT_PX / 2;
  const grad = g.createRadialGradient(h, h, 0, h, h, h);
  // Bright colours get a hot white-ish centre: reads as emissive.
  const lum = (r * 0.3 + gg * 0.59 + b * 0.11) / 255;
  const cr = Math.round(r + (255 - r) * (lum > 0.55 ? 0.45 : 0.12));
  const cg = Math.round(gg + (255 - gg) * (lum > 0.55 ? 0.45 : 0.12));
  const cb = Math.round(b + (255 - b) * (lum > 0.55 ? 0.45 : 0.12));
  grad.addColorStop(0, `rgba(${cr},${cg},${cb},1)`);
  grad.addColorStop(0.3, `rgba(${r},${gg},${b},1)`);
  grad.addColorStop(0.46, `rgba(${r},${gg},${b},0.95)`);
  grad.addColorStop(0.54, `rgba(${r},${gg},${b},${lum > 0.45 ? 0.32 : 0.18})`);
  grad.addColorStop(1, `rgba(${r},${gg},${b},0)`);
  g.fillStyle = grad;
  g.fillRect(0, 0, DOT_PX, DOT_PX);
  if (dots.size >= MAX_SPRITES) dots.clear();
  dots.set(color, c);
  return c;
}

/** Wide soft glow (for under projectiles, loot and pickups). */
export function glowSprite(color: string): HTMLCanvasElement | null {
  const hit = glows.get(color);
  if (hit) return hit;
  const m = make(GLOW_PX);
  if (!m) return null;
  const [c, g] = m;
  const [r, gg, b] = parse(color);
  const h = GLOW_PX / 2;
  const grad = g.createRadialGradient(h, h, 0, h, h, h);
  grad.addColorStop(0, `rgba(${r},${gg},${b},0.9)`);
  grad.addColorStop(0.18, `rgba(${r},${gg},${b},0.55)`);
  grad.addColorStop(0.45, `rgba(${r},${gg},${b},0.18)`);
  grad.addColorStop(1, `rgba(${r},${gg},${b},0)`);
  g.fillStyle = grad;
  g.fillRect(0, 0, GLOW_PX, GLOW_PX);
  if (glows.size >= MAX_SPRITES) glows.clear();
  glows.set(color, c);
  return c;
}

// ---- Torch flame ----

const FLAME_W = 9;   // logical px
const FLAME_H = 14;
const FLAME_K = 4;   // sprite px per logical px
let flame: HTMLCanvasElement | null = null;

function teardrop(g: CanvasRenderingContext2D, cx: number, base: number, w: number, h: number): void {
  // Round bottom, pointed tip.
  g.beginPath();
  g.moveTo(cx, base - h);
  g.bezierCurveTo(cx + w * 0.18, base - h * 0.62, cx + w * 0.62, base - h * 0.42, cx + w * 0.5, base - h * 0.18);
  g.bezierCurveTo(cx + w * 0.42, base + h * 0.02, cx - w * 0.42, base + h * 0.02, cx - w * 0.5, base - h * 0.18);
  g.bezierCurveTo(cx - w * 0.62, base - h * 0.42, cx - w * 0.18, base - h * 0.62, cx, base - h);
  g.closePath();
}

function flameSprite(): HTMLCanvasElement | null {
  if (flame) return flame;
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = FLAME_W * FLAME_K; c.height = FLAME_H * FLAME_K;
  const g = c.getContext('2d');
  if (!g) return null;
  g.scale(FLAME_K, FLAME_K);
  const cx = FLAME_W / 2, base = FLAME_H - 1;
  // Outer: deep orange into red at the tip.
  let grad = g.createLinearGradient(0, base, 0, base - 12.5);
  grad.addColorStop(0, 'rgba(255,128,40,0.95)');
  grad.addColorStop(0.6, 'rgba(240,80,30,0.85)');
  grad.addColorStop(1, 'rgba(190,40,25,0)');
  g.fillStyle = grad;
  teardrop(g, cx, base, 7.2, 12.5);
  g.fill();
  // Middle: amber.
  grad = g.createLinearGradient(0, base, 0, base - 9);
  grad.addColorStop(0, 'rgba(255,214,96,1)');
  grad.addColorStop(1, 'rgba(255,160,50,0)');
  g.fillStyle = grad;
  teardrop(g, cx, base - 0.2, 4.8, 9);
  g.fill();
  // Core: near white.
  grad = g.createLinearGradient(0, base, 0, base - 5.5);
  grad.addColorStop(0, 'rgba(255,252,236,1)');
  grad.addColorStop(1, 'rgba(255,236,170,0)');
  g.fillStyle = grad;
  teardrop(g, cx, base - 0.4, 2.6, 5.5);
  g.fill();
  flame = c;
  return c;
}

/**
 * Wall torch flame, base centred at (x, y) in the caller's logical units.
 * `t` is smooth world time in seconds, `seed` decorrelates torches.
 */
export function drawTorchFlame(ctx: CanvasRenderingContext2D, x: number, y: number, t: number, seed: number, scale = 1): void {
  const spr = flameSprite();
  if (!spr) return;
  const a = t * 7.3 + seed * 1.7;
  const breathe = 1 + Math.sin(a) * 0.08 + Math.sin(a * 2.31 + 1.2) * 0.05;
  const sway = Math.sin(t * 3.1 + seed) * 0.12 + Math.sin(t * 7.9 + seed * 3.1) * 0.05;
  const w = FLAME_W * scale * (1 - (breathe - 1) * 0.5);
  const h = FLAME_H * scale * breathe;
  ctx.save();
  ctx.translate(x, y);
  ctx.transform(1, 0, sway, 1, 0, 0); // shear: the tip leans, the base stays
  const prev = ctx.imageSmoothingEnabled;
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(spr, -w / 2, -h + scale, w, h);
  ctx.imageSmoothingEnabled = prev;
  ctx.restore();
}

/** A four-point twinkle: two thin diamonds and a hot centre. */
export function drawSparkle(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, color: string, alpha: number): void {
  if (alpha <= 0.01) return;
  const w = size * 0.16;
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y - size); ctx.lineTo(x + w, y); ctx.lineTo(x, y + size); ctx.lineTo(x - w, y);
  ctx.closePath();
  ctx.moveTo(x - size * 0.75, y); ctx.lineTo(x, y - w); ctx.lineTo(x + size * 0.75, y); ctx.lineTo(x, y + w);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0.35, size * 0.14), 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
}
