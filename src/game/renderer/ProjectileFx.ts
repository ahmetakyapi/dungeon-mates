// Projectiles in the high-density art direction (medium/high tiers; the low
// tier keeps the pixel versions in SpriteRenderer / ContentSprites / ClassSprites).
//
// One language for everything that flies:
//   - magic bolts are a hot core inside a coloured body inside a soft halo,
//     with a tapering comet tail along the flight line; the halo is the only
//     additive layer, and only while the projectile is on screen;
//   - weapons (arrow, knife, shard, bone, flask) are clean silhouettes with a
//     lit edge and a faint motion streak, never pixels;
//   - slashes are crescents that sweep and fade.
// Element colours: fire orange-red, holy gold-white, frost cyan-blue,
// shadow / spirit violet, physical steel and bone.
import type { ProjectileState } from '../../../shared/types';
import { glowSprite, softDot } from './WorldFx';

type Element = { core: string; body: string; halo: string; size: number; tail: number };

const BOLTS: Partial<Record<ProjectileState['type'], Element>> = {
  fireball: { core: '#fff6d8', body: '#ffa23a', halo: '#ff5a1f', size: 3.4, tail: 10 },
  ember_bolt: { core: '#fff1c2', body: '#ff7a2e', halo: '#e0301c', size: 2.4, tail: 7 },
  holy_bolt: { core: '#ffffff', body: '#ffe7a0', halo: '#f2b53a', size: 2.8, tail: 9 },
  spirit_bolt: { core: '#f5f0ff', body: '#b9a4ff', halo: '#7c3aed', size: 2.6, tail: 8 },
  frost_bolt: { core: '#f2fbff', body: '#8fdcff', halo: '#2f9de0', size: 2.5, tail: 8 },
  spark_bolt: { core: '#ffffff', body: '#fff08a', halo: '#f5c518', size: 2.2, tail: 9 },
  sniper_bolt: { core: '#ffffff', body: '#a8e4ff', halo: '#38bdf8', size: 2.0, tail: 14 },
};

/** Draw one projectile centred at (x, y). Returns false for types it does not know. */
export function drawProjectileHD(
  ctx: CanvasRenderingContext2D, x: number, y: number, type: ProjectileState['type'],
  t: number, frame: number, vx: number, vy: number, dirX: number, dirY: number, life: number,
): boolean {
  const mag = Math.hypot(vx, vy);
  let dx = mag > 0.001 ? vx / mag : (dirX || 1);
  let dy = mag > 0.001 ? vy / mag : dirY;
  const dl = Math.hypot(dx, dy) || 1;
  dx /= dl; dy /= dl;
  const el = BOLTS[type];
  const prevSmooth = ctx.imageSmoothingEnabled;
  ctx.imageSmoothingEnabled = true;
  if (el) {
    bolt(ctx, x, y, dx, dy, el, t);
  } else {
    switch (type) {
      case 'arrow': arrow(ctx, x, y, dx, dy); break;
      case 'throwing_knife': knife(ctx, x, y, dx, dy); break;
      case 'sword_slash': slash(ctx, x, y, dirX || dx, dirY || dy, frame, 11, '#ffffff', '#cfe8ff'); break;
      case 'dagger_slash': cross(ctx, x, y, dirX || dx, dirY || dy, frame); break;
      case 'stone_shard': shard(ctx, x, y, t); break;
      case 'bone_bolt': bone(ctx, x, y, t); break;
      case 'flask': flask(ctx, x, y, t, life); break;
      default: ctx.imageSmoothingEnabled = prevSmooth; return false;
    }
  }
  ctx.imageSmoothingEnabled = prevSmooth;
  ctx.globalAlpha = 1;
  return true;
}

function bolt(ctx: CanvasRenderingContext2D, x: number, y: number, dx: number, dy: number, el: Element, t: number): void {
  const halo = glowSprite(el.halo);
  const body = softDot(el.body);
  const core = softDot(el.core);
  if (!halo || !body || !core) return;
  const s = el.size * (1 + Math.sin(t * 22 + x * 0.3) * 0.08);
  // Comet tail: overlapping soft dots shrinking back along the flight line.
  for (let i = 5; i >= 1; i--) {
    const k = i / 5;
    const d = el.tail * k;
    const r = s * (1.15 - k * 0.75);
    ctx.globalAlpha = 0.5 * (1 - k * 0.8);
    ctx.drawImage(body, x - dx * d - r, y - dy * d - r, r * 2, r * 2);
  }
  // Halo: additive, small.
  const op = ctx.globalCompositeOperation;
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = 0.5;
  const hr = s * 3.2;
  ctx.drawImage(halo, x - hr, y - hr, hr * 2, hr * 2);
  ctx.globalCompositeOperation = op;
  ctx.globalAlpha = 1;
  const br = s * 1.25;
  ctx.drawImage(body, x - br, y - br, br * 2, br * 2);
  const cr = s * 0.75;
  ctx.drawImage(core, x - cr + dx * 0.4, y - cr + dy * 0.4, cr * 2, cr * 2);
}

function streak(ctx: CanvasRenderingContext2D, x: number, y: number, dx: number, dy: number, len: number, color: string, alpha: number, width: number): void {
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x - dx * len, y - dy * len);
  ctx.stroke();
}

function arrow(ctx: CanvasRenderingContext2D, x: number, y: number, dx: number, dy: number): void {
  const nx = -dy, ny = dx;
  streak(ctx, x - dx * 3, y - dy * 3, dx, dy, 9, '#ffffff', 0.16, 1.2);
  // Shaft
  ctx.globalAlpha = 1;
  ctx.strokeStyle = '#7a4a22';
  ctx.lineWidth = 0.9;
  ctx.lineCap = 'butt';
  ctx.beginPath();
  ctx.moveTo(x - dx * 4, y - dy * 4);
  ctx.lineTo(x + dx * 6, y + dy * 6);
  ctx.stroke();
  // Head
  const hx = x + dx * 8.5, hy = y + dy * 8.5;
  ctx.fillStyle = '#c9d2dd';
  ctx.beginPath();
  ctx.moveTo(hx, hy);
  ctx.lineTo(hx - dx * 3.2 + nx * 1.7, hy - dy * 3.2 + ny * 1.7);
  ctx.lineTo(hx - dx * 3.2 - nx * 1.7, hy - dy * 3.2 - ny * 1.7);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.globalAlpha = 0.7;
  ctx.beginPath();
  ctx.moveTo(hx, hy);
  ctx.lineTo(hx - dx * 3 + nx * 1.5, hy - dy * 3 + ny * 1.5);
  ctx.lineTo(hx - dx * 2.6, hy - dy * 2.6);
  ctx.closePath();
  ctx.fill();
  // Fletching
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#f2b53a';
  const fx = x - dx * 4, fy = y - dy * 4;
  for (let side = 1; side >= -1; side -= 2) {
    ctx.beginPath();
    ctx.moveTo(fx + dx * 2.2, fy + dy * 2.2);
    ctx.lineTo(fx - dx * 0.6 + nx * 2 * side, fy - dy * 0.6 + ny * 2 * side);
    ctx.lineTo(fx - dx * 1.2, fy - dy * 1.2);
    ctx.closePath();
    ctx.fill();
  }
}

function knife(ctx: CanvasRenderingContext2D, x: number, y: number, dx: number, dy: number): void {
  const nx = -dy, ny = dx;
  streak(ctx, x - dx * 2, y - dy * 2, dx, dy, 8, '#a5f3fc', 0.22, 1.4);
  ctx.globalAlpha = 1;
  // Blade
  ctx.fillStyle = '#d7dee8';
  ctx.beginPath();
  ctx.moveTo(x + dx * 4.5, y + dy * 4.5);
  ctx.lineTo(x + nx * 1.1, y + ny * 1.1);
  ctx.lineTo(x - nx * 1.1, y - ny * 1.1);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(x + dx * 4.5, y + dy * 4.5);
  ctx.lineTo(x + nx * 1.1, y + ny * 1.1);
  ctx.lineTo(x, y);
  ctx.closePath();
  ctx.fill();
  // Grip and ribbon
  ctx.strokeStyle = '#5b3a1e';
  ctx.lineWidth = 1.1;
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - dx * 2.4, y - dy * 2.4); ctx.stroke();
  ctx.strokeStyle = '#d6303a';
  ctx.lineWidth = 0.8;
  ctx.beginPath(); ctx.moveTo(x - dx * 2.4, y - dy * 2.4); ctx.lineTo(x - dx * 4.4 + nx * 0.8, y - dy * 4.4 + ny * 0.8); ctx.stroke();
}

function slash(ctx: CanvasRenderingContext2D, x: number, y: number, dirX: number, dirY: number, frame: number, radius: number, edge: string, body: string): void {
  const p = (frame % 4) / 3;
  const a = Math.atan2(dirY, dirX);
  const span = 1.25;
  const a0 = a - span + p * 0.5, a1 = a + span * (0.4 + p * 0.6);
  const cx = x - dirX * 4, cy = y - dirY * 4;
  ctx.globalAlpha = 0.55 * (1 - p * 0.6);
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, a0, a1);
  ctx.arc(cx, cy, radius - 4.5, a1 - 0.25, a0 + 0.15, true);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 0.95 * (1 - p * 0.5);
  ctx.strokeStyle = edge;
  ctx.lineWidth = 1.3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(cx, cy, radius, a0 + 0.1, a1);
  ctx.stroke();
}

function cross(ctx: CanvasRenderingContext2D, x: number, y: number, dirX: number, dirY: number, frame: number): void {
  const phase = frame % 3;
  const a = Math.atan2(dirY, dirX);
  const cx = x + Math.cos(a) * 4, cy = y + Math.sin(a) * 4;
  const len = 5 + phase;
  ctx.lineCap = 'round';
  for (let off = 0.7; off >= -0.7; off -= 1.4) {
    const c = Math.cos(a + off), s = Math.sin(a + off);
    ctx.globalAlpha = (0.85 - phase * 0.22) * 0.5;
    ctx.strokeStyle = '#67e8f9';
    ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.moveTo(cx - c * len, cy - s * len); ctx.lineTo(cx + c * len, cy + s * len); ctx.stroke();
    ctx.globalAlpha = 0.95 - phase * 0.22;
    ctx.strokeStyle = '#f0feff';
    ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.moveTo(cx - c * len * 0.8, cy - s * len * 0.8); ctx.lineTo(cx + c * len, cy + s * len); ctx.stroke();
  }
}

const SHARD_PTS = [2.8, 0, 1, 2.2, -2.3, 1.4, -2, -1.6, 0.6, -2.6] as const;

function shard(ctx: CanvasRenderingContext2D, x: number, y: number, t: number): void {
  const r = t * 9;
  const c = Math.cos(r), s = Math.sin(r);
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#6b7280';
  ctx.beginPath();
  for (let i = 0; i < SHARD_PTS.length; i += 2) {
    const px = x + SHARD_PTS[i] * c - SHARD_PTS[i + 1] * s;
    const py = y + SHARD_PTS[i] * s + SHARD_PTS[i + 1] * c;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#c4c9d1';
  ctx.beginPath();
  ctx.moveTo(x + 2.8 * c, y + 2.8 * s);
  ctx.lineTo(x + 0.6 * c + 2.6 * s, y + 0.6 * s - 2.6 * c);
  ctx.lineTo(x, y);
  ctx.closePath();
  ctx.fill();
}

function bone(ctx: CanvasRenderingContext2D, x: number, y: number, t: number): void {
  const halo = glowSprite('#a855f7');
  if (halo) {
    ctx.globalAlpha = 0.45;
    ctx.drawImage(halo, x - 7, y - 7, 14, 14);
  }
  const r = t * 11;
  const c = Math.cos(r) * 2.6, s = Math.sin(r) * 2.6;
  ctx.globalAlpha = 1;
  ctx.strokeStyle = '#ece9e4';
  ctx.lineWidth = 1.3;
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x - c, y - s); ctx.lineTo(x + c, y + s); ctx.stroke();
  ctx.fillStyle = '#f7f5f2';
  for (let k = 1; k >= -1; k -= 2) {
    const ex = x + c * k, ey = y + s * k;
    ctx.beginPath();
    ctx.arc(ex - s * 0.28, ey + c * 0.28, 0.95, 0, Math.PI * 2);
    ctx.arc(ex + s * 0.28, ey - c * 0.28, 0.95, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Flask lifetime in ticks (server PROJECTILE_CONFIG: 0.65 s at 20 TPS). */
const FLASK_LIFE_TICKS = 13;

function flask(ctx: CanvasRenderingContext2D, x: number, y: number, t: number, life: number): void {
  const k = Math.max(0, Math.min(1, 1 - life / FLASK_LIFE_TICKS));
  const lift = Math.sin(k * Math.PI) * 9;
  // Ground shadow shrinks as the flask climbs.
  ctx.globalAlpha = 0.32 * (1 - lift / 14);
  ctx.fillStyle = '#05060c';
  ctx.beginPath();
  ctx.ellipse(x, y + 2.5, 3 - lift * 0.12, 1.2, 0, 0, Math.PI * 2);
  ctx.fill();
  const fy = y - lift;
  const glow = glowSprite('#a3e635');
  if (glow) { ctx.globalAlpha = 0.4; ctx.drawImage(glow, x - 6, fy - 6, 12, 12); }
  ctx.save();
  ctx.translate(x, fy);
  ctx.rotate(t * 12);
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#84cc16';
  ctx.beginPath(); ctx.arc(0, 0.6, 2.4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#d9f99d';
  ctx.beginPath(); ctx.arc(-0.8, -0.1, 0.8, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ecfccb';
  ctx.fillRect(-0.8, -3, 1.6, 1.8);
  ctx.fillStyle = '#b08d57';
  ctx.fillRect(-0.9, -3.6, 1.8, 0.9);
  ctx.restore();
}
