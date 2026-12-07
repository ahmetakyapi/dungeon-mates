// Atmosphere on top of the light map: coloured light from the room dressing,
// animated flames, light shafts with dust in big rooms, the boss sigil's pulse
// and per-act colour grading.
//
// Nothing here allocates per frame: sprites are built once and cached, and
// every animated value is a pure function of time and a stored seed.
import type { Decor } from './Decor';
import type { Features } from './Features';
import { flameSprite, flameSize, FLAME_FRAMES } from './DecorArt';

const lightSprites = new Map<string, HTMLCanvasElement>();

/** Soft round light in `color`: bright core, long tail, no hard rim. */
export function softLight(color: string): HTMLCanvasElement | null {
  const hit = lightSprites.get(color);
  if (hit) return hit;
  if (typeof document === 'undefined') return null;
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const g = c.getContext('2d');
  if (!g) return null;
  const v = parseInt(color.slice(1), 16);
  const rgb = `${(v >> 16) & 255},${(v >> 8) & 255},${v & 255}`;
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, `rgba(${rgb},1)`);
  gr.addColorStop(0.18, `rgba(${rgb},0.82)`);
  gr.addColorStop(0.42, `rgba(${rgb},0.42)`);
  gr.addColorStop(0.7, `rgba(${rgb},0.13)`);
  gr.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = gr;
  g.fillRect(0, 0, size, size);
  lightSprites.set(color, c);
  return c;
}

/** Smooth fire flicker in ~[-1, 1]: three incommensurate sines, never a visible loop. */
export function flicker(t: number, seed: number): number {
  return Math.sin(t * 7.3 + seed * 1.7) * 0.5 + Math.sin(t * 13.1 + seed * 0.61) * 0.3 + Math.sin(t * 2.3 + seed) * 0.2;
}

/** Add the dressing's lights (and the features') into the light map context. */
export function addDecorLights(
  l: CanvasRenderingContext2D, decor: Decor, features: Features,
  ox: number, oy: number, vx0: number, vy0: number, vx1: number, vy1: number, t: number, bossActive: boolean,
): void {
  const em = decor.emitters;
  for (let i = 0; i < em.length; i++) {
    const e = em[i];
    if (e.x + e.radius < vx0 || e.x - e.radius > vx1 || e.y + e.radius < vy0 || e.y - e.radius > vy1) continue;
    const spr = softLight(e.color);
    if (!spr) continue;
    let k = 1;
    let jx = 0, jy = 0;
    if (e.mode === 1) {
      const f = flicker(t, e.seed);
      k = 1 + f * 0.12;
      jx = f * 0.8; jy = flicker(t * 0.7, e.seed + 3) * 0.6;
    } else if (e.mode === 2) {
      k = 1 + Math.sin(t * 1.3 + e.seed) * 0.08;
    }
    const r = e.radius * k;
    l.globalAlpha = Math.min(1, e.intensity * (0.92 + (k - 1)));
    l.drawImage(spr, e.x + ox + jx - r, e.y + oy + jy - r, r * 2, r * 2);
  }
  // Boss arena: the sigil smoulders in the boss's colour once the fight is on.
  const b = decor.boss;
  if (b) {
    const spr = softLight(b.color);
    if (spr) {
      const r = b.r * 1.25;
      // [boss-sigil] Soft: at 0.4 the light lit the sigil's red rings like a telegraph round the boss.
      l.globalAlpha = (bossActive ? 0.24 : 0.16) + Math.sin(t * 1.6) * 0.04;
      l.drawImage(spr, b.cx + ox - r, b.cy + oy - r, r * 2, r * 2);
    }
  }
  features.addLights(l, ox, oy);
  l.globalAlpha = 1;
}

/** Candle, bowl and brazier flames, drawn over the lit world. */
export function renderFlames(ctx: CanvasRenderingContext2D, decor: Decor, camX: number, camY: number, vw: number, vh: number, t: number): void {
  const fl = decor.flames;
  for (let i = 0; i < fl.length; i++) {
    const f = fl[i];
    const sx = f.x - camX, sy = f.y - camY;
    if (sx < -16 || sy < -24 || sx > vw + 16 || sy > vh + 24) continue;
    const frame = ((Math.floor(t * 11 + f.seed * 0.37) % FLAME_FRAMES) + FLAME_FRAMES) % FLAME_FRAMES;
    const spr = flameSprite(f.size, frame);
    if (!spr) continue;
    const [w, h] = flameSize(f.size);
    const k = 1 + flicker(t, f.seed) * 0.08;
    ctx.drawImage(spr, sx - (w * k) / 2, sy - h * k, w * k, h * k);
  }
}

// --- Light shafts ----------------------------------------------------------

let shaftSprite: HTMLCanvasElement | null = null;
function getShaftSprite(): HTMLCanvasElement | null {
  if (shaftSprite) return shaftSprite;
  if (typeof document === 'undefined') return null;
  const w = 32, h = 128;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  if (!g) return null;
  // Brightest at the top (the crack it pours from), fading down; soft sides.
  const v = g.createLinearGradient(0, 0, 0, h);
  v.addColorStop(0, 'rgba(255,246,220,0.9)');
  v.addColorStop(0.5, 'rgba(255,240,210,0.4)');
  v.addColorStop(1, 'rgba(255,240,210,0)');
  g.fillStyle = v;
  g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = 'destination-in';
  const s = g.createLinearGradient(0, 0, w, 0);
  s.addColorStop(0, 'rgba(0,0,0,0)');
  s.addColorStop(0.3, 'rgba(0,0,0,1)');
  s.addColorStop(0.7, 'rgba(0,0,0,1)');
  s.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = s;
  g.fillRect(0, 0, w, h);
  shaftSprite = c;
  return c;
}

/**
 * Pale beams slanting down from the north wall of big rooms, with dust
 * drifting through them. Additive and faint (≤ 0.1), so telegraphs drawn
 * afterwards keep their full contrast.
 */
export function renderShafts(
  ctx: CanvasRenderingContext2D, decor: Decor, camX: number, camY: number, vw: number, vh: number, t: number, act: number,
): void {
  const sh = decor.shafts;
  if (sh.length === 0) return;
  const spr = getShaftSprite();
  if (!spr) return;
  const tint = act === 1 ? '#bfe8ff' : '#fff1d6';
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < sh.length; i++) {
    const s = sh[i];
    const sx = s.x - camX, sy = s.y - camY;
    if (sx + s.len < -40 || sx - 40 > vw || sy > vh || sy + s.len < 0) continue;
    const breathe = 0.07 + Math.sin(t * 0.4 + s.seed) * 0.02;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.transform(1, 0, 0.32, 1, 0, 0); // lean the beam
    ctx.globalAlpha = breathe;
    ctx.drawImage(spr, -s.width / 2, 0, s.width, s.len);
    ctx.globalAlpha = breathe * 0.6;
    ctx.drawImage(spr, -s.width * 0.25, 0, s.width * 0.5, s.len * 0.8);
    // dust motes inside the beam
    ctx.fillStyle = tint;
    for (let m = 0; m < 14; m++) {
      const seed = s.seed * 31 + m * 17;
      const ph = (t * (0.025 + (seed % 7) * 0.004) + (seed % 97) / 97) % 1;
      const my = ph * s.len;
      const mx = Math.sin(t * 0.6 + seed) * s.width * 0.28 + ((seed % 13) / 13 - 0.5) * s.width * 0.4;
      const fade = Math.sin(ph * Math.PI);
      ctx.globalAlpha = 0.5 * fade * (0.6 + 0.4 * Math.sin(t * 2 + seed));
      ctx.fillRect(mx, my, 0.6, 0.6);
    }
    ctx.restore();
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

/** The boss sigil breathes in its colour while the fight is on. */
export function renderSigilPulse(ctx: CanvasRenderingContext2D, decor: Decor, camX: number, camY: number, t: number, active: boolean): void {
  const b = decor.boss;
  if (!b) return;
  const s = decor.sigilCanvas();
  if (!s) return;
  // [boss-sigil] Additive over the dark floor, the old 0.07-0.19 made the
  // sigil's concentric rings glow red round Kael and Karanmir, where they read
  // as an unexplained attack ring. A slow, faint breath now.
  const a = active ? 0.05 + Math.sin(t * 1.4) * 0.02 : 0.035 + Math.sin(t * 1.2) * 0.015;
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = Math.max(0, a);
  ctx.drawImage(s, b.sx - camX, b.sy - camY, b.size, b.size);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

// --- Colour grading --------------------------------------------------------

const grades = new Map<number, HTMLCanvasElement>();
/** [centre, edge] multiply tint per act; the boss look is index 3. */
const GRADE: ReadonlyArray<readonly [string, string]> = [
  // [verdant] Edges lifted (were #7f92c8 / #8f7fc8 / #c87862 / #b06878): daylight, not night.
  ['#fffbea', '#bcd6a4'], // Yüzey: sunlit warm centre, mossy green edges
  ['#f2fffb', '#9ccfd0'], // Derinlikler: pale glow, teal shade
  ['#fff3e0', '#dca088'], // Ateşin Kalbi: amber, warm ember edges
  ['#fff2ee', '#cc94a0'], // boss
];

function gradeCanvas(idx: number, w: number, h: number): HTMLCanvasElement | null {
  const key = idx * 1e6 + w * 1000 + h;
  const hit = grades.get(key);
  if (hit) return hit;
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  if (!g) return null;
  const [mid, edge] = GRADE[idx];
  const gr = g.createRadialGradient(w / 2, h * 0.55, Math.min(w, h) * 0.18, w / 2, h * 0.55, Math.max(w, h) * 0.7);
  gr.addColorStop(0, mid);
  gr.addColorStop(1, edge);
  g.fillStyle = gr;
  g.fillRect(0, 0, w, h);
  grades.set(key, c);
  return c;
}

/**
 * Split-tone grade, applied INSIDE the light map (logical resolution, so it
 * costs one small blit instead of a full-resolution composite): the ambient
 * leans warm where the party is and into the act's shadow colour toward the
 * edges. Lights are added on top afterwards, so a torch at the screen edge is
 * still warm. Telegraphs and entities draw after the light map and are never
 * tinted.
 */
export function gradeLightMap(l: CanvasRenderingContext2D, act: number, boss: boolean, x: number, y: number, w: number, h: number): void {
  const idx = boss ? 3 : Math.max(0, Math.min(2, act));
  const c = gradeCanvas(idx, Math.round(w), Math.round(h));
  if (!c) return;
  l.globalCompositeOperation = 'multiply';
  l.globalAlpha = 1;
  l.drawImage(c, x, y, w, h);
}
