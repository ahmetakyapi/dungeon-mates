// ==========================================
// Dungeon Mates — Haydut & Simyacı mermileri ve yer alanları
//
// Sınıfların figürleri artık `HeroSprites.ts` içinde (altı sınıf birlikte).
// Burada kalanlar: hançer kesiği, fırlatma bıçağı, şişe mermisi ve yerdeki
// asit / karışım alanları. Hepsi saf çizimdir: durum tutmaz, allocate etmez.
// ==========================================

import type { GroundZoneState } from '../../../shared/types';
import { TILE_SIZE } from '../../../shared/types';

const px = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string): void => {
  ctx.fillStyle = color;
  ctx.fillRect(Math.floor(x), Math.floor(y), w, h);
};

// Simyacı'nın şişe ve alan renkleri (mermi ve yer alanı çizimleri kullanır).
const A = {
  coatD: '#3f3a14', coatM: '#625a1f', coatL: '#857b2c', coatHi: '#a89c3e',
  apronD: '#3b2412', apronM: '#5a3a1c', apronL: '#7a5228',
  bootD: '#22160a',
  brassD: '#8a5a12', brass: '#c98a1e', brassHi: '#f0c35a',
  skin: '#e8b98f', skinShade: '#c48f66',
  hair: '#d9d2c0',
  glass: '#ecfccb', liquidD: '#3f6212', liquid: '#84cc16', liquidHi: '#d9f99d',
  ember: '#fb923c',
} as const;

// ---------- Mermiler ----------

/** Haydut'un hançer kesiği: küçük, çapraz iki çizgi. (x, y) merkez. */
export function drawDaggerSlashProjectile(
  ctx: CanvasRenderingContext2D, x: number, y: number, frame: number, dirX: number, dirY: number,
): void {
  const phase = frame % 3;
  const angle = Math.atan2(dirY || 0, dirX || 1);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const cx = x + cos * 4;
  const cy = y + sin * 4;
  const len = 5 + phase;
  ctx.globalAlpha = 0.9 - phase * 0.22;
  for (let i = -len; i <= len; i++) {
    // Two cuts crossing at ±40° to the strike direction
    const a1 = angle + 0.7;
    const a2 = angle - 0.7;
    px(ctx, cx + Math.cos(a1) * i, cy + Math.sin(a1) * i, 1, 1, i > 0 ? '#ecfeff' : '#a5f3fc');
    px(ctx, cx + Math.cos(a2) * i, cy + Math.sin(a2) * i, 1, 1, i > 0 ? '#ffffff' : '#67e8f9');
  }
  if (phase === 0) {
    ctx.globalAlpha = 0.6;
    px(ctx, cx - 1, cy - 1, 3, 3, '#ffffff');
  }
  ctx.globalAlpha = 1;
}

/** Bıçak Fırtınası bıçağı: yönüne dönük çelik, kırmızı kurdele. */
export function drawThrowingKnifeProjectile(
  ctx: CanvasRenderingContext2D, x: number, y: number, vx: number, vy: number,
): void {
  const mag = Math.sqrt(vx * vx + vy * vy) || 1;
  const cos = vx / mag;
  const sin = vy / mag;
  ctx.globalAlpha = 0.3;
  px(ctx, x - cos * 7, y - sin * 7, 1, 1, '#a5f3fc');
  px(ctx, x - cos * 5, y - sin * 5, 1, 1, '#a5f3fc');
  ctx.globalAlpha = 1;
  px(ctx, x - cos * 3, y - sin * 3, 1, 1, '#c0262d'); // ribbon
  px(ctx, x - cos * 2, y - sin * 2, 1, 1, '#6b4423'); // grip
  px(ctx, x - cos, y - sin, 1, 1, '#64748b');
  px(ctx, x, y, 1, 1, '#cbd5e1');
  px(ctx, x + cos, y + sin, 1, 1, '#cbd5e1');
  px(ctx, x + cos * 2, y + sin * 2, 1, 1, '#f8fafc');
  px(ctx, x + cos * 3, y + sin * 3, 1, 1, '#ffffff');
}

/** Flask lifetime in ticks, mirrored from the server's PROJECTILE_CONFIG (0.65s @ 20 TPS). */
const FLASK_LIFE_TICKS = 13;

/**
 * Simyacı'nın şişesi. Yerde bir gölge bırakır ve ömrü boyunca bir yay çizer:
 * "fırlatılmış" hissi tamamen bu sahte yükseklikten gelir.
 */
export function drawFlaskProjectile(
  ctx: CanvasRenderingContext2D, x: number, y: number, frame: number, life: number,
): void {
  const k = Math.max(0, Math.min(1, 1 - life / FLASK_LIFE_TICKS));
  const lift = Math.round(Math.sin(k * Math.PI) * 9);
  // Ground shadow shrinks as the flask climbs
  ctx.globalAlpha = 0.3;
  px(ctx, x - 2 + (lift > 5 ? 1 : 0), y + 2, lift > 5 ? 2 : 4, 1, '#000000');
  ctx.globalAlpha = 1;
  const fy = y - lift;
  // Tumbling: the cork swings round the bulb
  const spin = frame % 4;
  const cxo = spin === 0 ? 0 : spin === 1 ? 2 : spin === 2 ? 0 : -2;
  const cyo = spin === 0 ? -2 : spin === 1 ? 0 : spin === 2 ? 2 : 0;
  ctx.globalAlpha = 0.25;
  px(ctx, x - 3, fy - 3, 6, 6, A.liquid);
  ctx.globalAlpha = 1;
  px(ctx, x - 2, fy - 1, 4, 3, A.liquid);
  px(ctx, x - 1, fy - 2, 2, 5, A.liquid);
  px(ctx, x - 1, fy + 1, 2, 1, A.liquidD);
  px(ctx, x - 1, fy - 1, 1, 1, A.glass);
  px(ctx, x + cxo, fy + cyo, 1, 1, A.brass);
}

// ---------- Zemin alanları ----------

/** Wobbling outline of an acid pool, as the current path. */
function acidOutline(ctx: CanvasRenderingContext2D, sx: number, sy: number, rad: number, seed: number, frame: number, phase: number): void {
  ctx.beginPath();
  for (let k = 0; k <= 30; k++) {
    const a = (k / 30) * Math.PI * 2;
    const wob = Math.sin(a * 3 + seed + frame * 0.12 + phase) * 1.4 + Math.sin(a * 5 + seed * 2) * 1.2;
    const rad2 = Math.max(0.5, rad + wob);
    const x = sx + Math.cos(a) * rad2;
    const y = sy + Math.sin(a) * rad2 * 0.9;
    if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

/** Position hash → 0..1, stable per zone so pools do not shimmer between frames. */
const hash01 = (n: number): number => {
  const s = Math.sin(n * 127.1) * 43758.5453;
  return s - Math.floor(s);
};

/**
 * Bir zemin alanını çizer. (sx, sy) alanın merkezinin ekran pikseli.
 *
 * acid — kenarı düzensiz, içi kabarcıklı piksel havuzu; son saniyede söner.
 * brew — dolan bir halka (telegraf) ve ortasında fitili yanan şişe.
 */
export function drawGroundZone(
  ctx: CanvasRenderingContext2D, zone: GroundZoneState, sx: number, sy: number, frame: number,
): void {
  const r = zone.radius * TILE_SIZE;
  const seed = zone.position.x * 13.7 + zone.position.y * 7.3;

  if (zone.kind === 'acid') {
    const age = zone.totalTicks - zone.ticksLeft;
    // Spreads out over the first 4 ticks, dries up over the last 20.
    const grow = Math.min(1, age / 4);
    const fade = Math.min(1, zone.ticksLeft / 20);
    const rr = r * (0.55 + 0.45 * grow);
    // Pool body: one smooth, wobbling outline (it used to be built from 1 px
    // scanlines, which read as a pixel blob at the frame's backing density).
    acidOutline(ctx, sx, sy, rr, seed, frame, 0);
    ctx.globalAlpha = 0.36 * fade;
    ctx.fillStyle = '#3f6212';
    ctx.fill();
    // Bright rim: what makes the edge readable on any floor theme.
    ctx.globalAlpha = 0.3 * fade;
    ctx.strokeStyle = '#a3e635';
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.globalAlpha = 0.8 * fade;
    ctx.strokeStyle = '#bef264';
    ctx.lineWidth = 0.8;
    ctx.stroke();
    if (rr > 4) {
      acidOutline(ctx, sx, sy, rr - 3, seed, frame, 1.7);
      ctx.globalAlpha = 0.3 * fade;
      ctx.fillStyle = '#65a30d';
      ctx.fill();
    }
    // Light streaks on the surface
    ctx.globalAlpha = 0.45 * fade;
    for (let i = 0; i < 5; i++) {
      const a = hash01(seed + i) * Math.PI * 2;
      const d = hash01(seed + i * 3.1) * rr * 0.6;
      px(ctx, sx + Math.cos(a) * d, sy + Math.sin(a) * d * 0.9, 3, 1, '#d9f99d');
    }
    // Bubbles: swell, pop, reappear somewhere else
    for (let i = 0; i < 6; i++) {
      const cycle = 14 + i * 3;
      const t = (frame + i * 5) % cycle;
      const gen = Math.floor((frame + i * 5) / cycle);
      const a = hash01(seed + i * 9.7 + gen) * Math.PI * 2;
      const d = hash01(seed + i * 4.3 + gen * 1.7) * rr * 0.75;
      const bx = sx + Math.cos(a) * d;
      const byy = sy + Math.sin(a) * d;
      if (t < cycle - 3) {
        ctx.globalAlpha = 0.8 * fade;
        px(ctx, bx, byy, 2, 2, '#bef264');
        px(ctx, bx, byy, 1, 1, '#f7fee7');
      } else {
        ctx.globalAlpha = 0.6 * fade;
        px(ctx, bx - 1, byy, 1, 1, '#d9f99d');
        px(ctx, bx + 2, byy, 1, 1, '#d9f99d');
        px(ctx, bx, byy - 1, 1, 1, '#d9f99d');
      }
    }
    ctx.globalAlpha = 1;
    return;
  }

  // brew — telegraph
  const progress = 1 - zone.ticksLeft / Math.max(1, zone.totalTicks);
  const urgent = zone.ticksLeft <= 6 && frame % 2 === 0;
  ctx.save();
  ctx.globalAlpha = 0.1 + progress * 0.12;
  ctx.fillStyle = '#84cc16';
  ctx.beginPath();
  ctx.arc(sx, sy, r, 0, Math.PI * 2);
  ctx.fill();
  // Fill grows from the centre: when it meets the ring, it goes off
  ctx.globalAlpha = 0.22 + progress * 0.2;
  ctx.fillStyle = urgent ? '#fef08a' : '#a3e635';
  ctx.beginPath();
  ctx.arc(sx, sy, Math.max(1, r * progress), 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 0.85;
  ctx.strokeStyle = urgent ? '#ffffff' : '#d9f99d';
  ctx.lineWidth = 1;
  ctx.setLineDash([3, 2]);
  ctx.lineDashOffset = -frame * 0.6;
  ctx.beginPath();
  ctx.arc(sx, sy, r - 0.5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // [brew-vector] (10 Ara 2026, sahibi: "kalanları da hallet"): the flask was four pixel squares — a square blob at
  // every tier. Now a round-bellied glass flask (rim, liquid, highlight), neck, cork and a glowing fuse spark.
  const swell = progress > 0.6 ? 0.6 + (progress - 0.6) * 1.5 : 0;
  const br = 3.6 + swell; // belly radius (world px)
  const by = sy + 0.5;
  ctx.save();
  ctx.globalAlpha = 0.35;
  ctx.fillStyle = '#000000';
  ctx.beginPath();
  ctx.ellipse(sx, by + br + 0.6, br * 0.9, br * 0.32, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  // neck
  ctx.fillStyle = '#2f4a10';
  ctx.fillRect(sx - 1.3, by - br - 2.6, 2.6, 3.2);
  ctx.fillStyle = 'rgba(236, 252, 203, 0.55)';
  ctx.fillRect(sx - 0.9, by - br - 2.4, 1.8, 2.8);
  // belly: dark glass rim, then liquid
  ctx.fillStyle = '#2f4a10';
  ctx.beginPath();
  ctx.arc(sx, by, br + 0.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = urgent ? '#fef08a' : '#84cc16';
  ctx.beginPath();
  ctx.arc(sx, by, br, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = urgent ? '#fde047' : '#4d7c0f';
  ctx.beginPath();
  ctx.arc(sx, by, br, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.fill();
  // glass highlight
  ctx.globalAlpha = 0.85;
  ctx.fillStyle = '#ecfccb';
  ctx.beginPath();
  ctx.ellipse(sx - br * 0.42, by - br * 0.4, br * 0.28, br * 0.16, -0.7, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  // cork
  ctx.fillStyle = '#c98a1e';
  ctx.beginPath();
  ctx.ellipse(sx, by - br - 2.9, 1.7, 1.1, 0, 0, Math.PI * 2);
  ctx.fill();
  // fuse and its spark (a soft glow, a hot core)
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(sx, by - br - 3.6);
  ctx.quadraticCurveTo(sx + 1.6, by - br - 4.8, sx + 1, by - br - 6);
  ctx.stroke();
  const flick = 0.75 + 0.25 * Math.sin(frame * 0.9);
  ctx.globalAlpha = 0.5 * flick;
  ctx.fillStyle = '#fb923c';
  ctx.beginPath();
  ctx.arc(sx + 1, by - br - 6.2, 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#fff7d6';
  ctx.beginPath();
  ctx.arc(sx + 1, by - br - 6.2, 0.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
