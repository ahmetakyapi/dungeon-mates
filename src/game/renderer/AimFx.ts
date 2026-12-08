// ==========================================
// Dungeon Mates — nişan ve yetenek önizlemesi ([aim], 9 Ara 2026)
//
// Sahibi: "büyücünün nereye vurduğu, nereyi seçtiği belli olmuyor; skiller de öyle, nereye düşeceği,
// ne yapacağı". Üç katman, hepsi yerel kahraman için ve dünya uzayında (kameranın yakınlığıyla):
//   1. İmleç: işletim sisteminin oku yerine küçük halka + nokta (kuyuda tuval imleci gizlenir).
//   2. Temel saldırı: menzilli sınıfta merminin yolu menzil sonuna (ya da kilitlenen düşmana), alanlı
//      atışta (Büyücü ateş topu, Simyacı şişesi) patlama halkası; yakın dövüşte savuruş yayı.
//   3. Basılı tutulan yetenek (E / C / F, sağ tık): yerdeki şekli (`shared/aim.ts` → AIM_SHAPES,
//      sunucunun vurduğu sayılarla) sınıf renginde, adıyla. Bırakınca atılır (InputManager).
// Bellek ayırmaz; çizim durumu çağırana geri bırakılır.
// ==========================================

import {
  AIM_DIST_MIN,
  AIM_SHAPES,
  BASIC_AOE,
  BASIC_AOE_BY_WEAPON,
  BLINK_MIN,
  CLASS_SKILLS,
  CLASS_STATS,
  MELEE_SLASH_RADIUS,
  MELEE_SPAWN_OFFSET,
  TILE_SIZE,
  WEAPONS,
  type AimSlot,
  type PlayerClass,
  type PlayerState,
} from '../../../shared/types';
import { TAU } from './VectorDraw';
import { TextKind, type WorldText } from './WorldText';

/** Bir kahramanın elindeki silahın menzil çarpanı (`weapon` kimliği yoksa 1). */
function rangeMultOf(weaponId: string | undefined): number {
  if (!weaponId) return 1;
  for (let i = 0; i < WEAPONS.length; i++) if (WEAPONS[i].id === weaponId) return WEAPONS[i].rangeMult;
  return 1;
}

const PATH = 'rgba(241,245,249,';

/**
 * Own previews never use red or orange: those are the enemy telegraphs' colours. The class colour
 * otherwise (identity); the warrior's red and the healer's amber become pale gold.
 */
function aimColor(cls: PlayerClass): string {
  return cls === 'warrior' ? '#fde68a' : cls === 'healer' ? '#fef9c3' : CLASS_STATS[cls].color;
}
const SHADE = 'rgba(5,6,11,';

export type AimView = {
  /** Yerel kahramanın çizilen merkezi (çizim uzayı: dünya px − kamera). */
  hx: number;
  hy: number;
  /** Nişan açısı (radyan) ya da null (otomatik hedef). */
  angle: number | null;
  /** İmlecin dünya konumu (px) ve kahramana uzaklığı (karo); imleç yoksa `has` false. */
  px: number;
  py: number;
  has: boolean;
  dist: number;
  /** Basılı tutulan yetenek. */
  held: AimSlot | null;
  /** Kilitlenen düşmanın merkezi ve boyu (px; boy 0 = kilit yok). */
  lockX: number;
  lockY: number;
  lockSize: number;
  /** Kameranın yakınlığı (imleç ve çizgi kalınlığı ekranda sabit kalsın). */
  zoom: number;
};

/** Ekranda sabit kalınlık: mantıksal px → dünya px. */
function k(view: AimView, px: number): number {
  return px / view.zoom;
}

/** Kesik çizgili yol (gölge + açık çekirdek). */
function path(ctx: CanvasRenderingContext2D, view: AimView, x0: number, y0: number, x1: number, y1: number, a: number): void {
  ctx.lineCap = 'round';
  ctx.setLineDash([k(view, 3), k(view, 3.5)]);
  ctx.strokeStyle = SHADE + (a * 0.5) + ')';
  ctx.lineWidth = k(view, 2.4);
  ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
  ctx.strokeStyle = PATH + a + ')';
  ctx.lineWidth = k(view, 1.1);
  ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
  ctx.setLineDash([]);
}

/** Yerde daire: yumuşak dolgu + net kenar (+ iç kesik halka). */
function ground(ctx: CanvasRenderingContext2D, view: AimView, x: number, y: number, r: number, color: string, a: number, now: number): void {
  // Additive: the area glows in the class colour instead of darkening the floor.
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = a * 0.13;
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = a * 0.55;
  ctx.strokeStyle = '#05060b';
  ctx.lineWidth = k(view, 3);
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke();
  ctx.globalAlpha = a;
  ctx.strokeStyle = color;
  ctx.lineWidth = k(view, 1.4);
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke();
  // Slowly turning dashed inner ring: alive, but calm.
  ctx.globalAlpha = a * 0.5;
  ctx.setLineDash([k(view, 4), k(view, 5)]);
  ctx.lineDashOffset = -(now * 0.006) / view.zoom;
  ctx.lineWidth = k(view, 1);
  ctx.beginPath(); ctx.arc(x, y, r * 0.72, 0, TAU); ctx.stroke();
  ctx.setLineDash([]);
  ctx.lineDashOffset = 0;
  ctx.globalAlpha = 1;
}

/** Yönlü şerit (atılma, hücum): yuvarlak uçlu bant. */
function strip(ctx: CanvasRenderingContext2D, view: AimView, ax: number, ay: number, len: number, w: number, color: string, a: number): void {
  const x1 = view.hx + ax * len;
  const y1 = view.hy + ay * len;
  ctx.lineCap = 'round';
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = a * 0.13;
  ctx.strokeStyle = color;
  ctx.lineWidth = w * 2;
  ctx.beginPath(); ctx.moveTo(view.hx, view.hy); ctx.lineTo(x1, y1); ctx.stroke();
  ctx.globalCompositeOperation = 'source-over';
  // Edges.
  const nx = -ay * w;
  const ny = ax * w;
  ctx.globalAlpha = a;
  ctx.lineWidth = k(view, 1.3);
  ctx.beginPath();
  ctx.moveTo(view.hx + nx, view.hy + ny); ctx.lineTo(x1 + nx, y1 + ny);
  ctx.moveTo(view.hx - nx, view.hy - ny); ctx.lineTo(x1 - nx, y1 - ny);
  ctx.stroke();
  arrowHead(ctx, view, x1, y1, ax, ay, color, a);
  ctx.globalAlpha = 1;
}

function arrowHead(ctx: CanvasRenderingContext2D, view: AimView, x: number, y: number, ax: number, ay: number, color: string, a: number): void {
  const s = k(view, 4.2);
  ctx.globalAlpha = a;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x + ax * s, y + ay * s);
  ctx.lineTo(x - ax * s * 0.4 - ay * s * 0.8, y - ay * s * 0.4 + ax * s * 0.8);
  ctx.lineTo(x - ax * s * 0.4 + ay * s * 0.8, y - ay * s * 0.4 - ax * s * 0.8);
  ctx.closePath();
  ctx.fill();
}

/** Işınlar (yelpaze ve her yön): kahramandan çıkan ince oklar. */
function rays(ctx: CanvasRenderingContext2D, view: AimView, base: number, spread: number, count: number, len: number, color: string, a: number): void {
  ctx.lineCap = 'round';
  for (let i = 0; i < count; i++) {
    const ang = spread >= TAU - 0.01
      ? base + (i / count) * TAU
      : base + (count === 1 ? 0 : (i / (count - 1) - 0.5) * spread);
    const ax = Math.cos(ang);
    const ay = Math.sin(ang);
    const x0 = view.hx + ax * TILE_SIZE * 0.6;
    const y0 = view.hy + ay * TILE_SIZE * 0.6;
    const x1 = view.hx + ax * len;
    const y1 = view.hy + ay * len;
    ctx.globalAlpha = a * 0.45;
    ctx.strokeStyle = '#05060b';
    ctx.lineWidth = k(view, 2.6);
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    ctx.globalAlpha = a * 0.75;
    ctx.strokeStyle = color;
    ctx.lineWidth = k(view, 1.1);
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    arrowHead(ctx, view, x1, y1, ax, ay, color, a * 0.85);
  }
  ctx.globalAlpha = 1;
}

/** Kilitlenen düşman: köşe parantezleri. */
function brackets(ctx: CanvasRenderingContext2D, view: AimView, color: string): void {
  const h = view.lockSize / 2 + k(view, 3);
  const b = Math.min(h * 0.55, k(view, 5));
  const cx = view.lockX;
  const cy = view.lockY;
  ctx.lineCap = 'round';
  for (let pass = 0; pass < 2; pass++) {
    ctx.strokeStyle = pass === 0 ? 'rgba(5,6,11,0.6)' : color;
    ctx.lineWidth = k(view, pass === 0 ? 3 : 1.4);
    ctx.beginPath();
    ctx.moveTo(cx - h, cy - h + b); ctx.lineTo(cx - h, cy - h); ctx.lineTo(cx - h + b, cy - h);
    ctx.moveTo(cx + h - b, cy - h); ctx.lineTo(cx + h, cy - h); ctx.lineTo(cx + h, cy - h + b);
    ctx.moveTo(cx - h, cy + h - b); ctx.lineTo(cx - h, cy + h); ctx.lineTo(cx - h + b, cy + h);
    ctx.moveTo(cx + h - b, cy + h); ctx.lineTo(cx + h, cy + h); ctx.lineTo(cx + h, cy + h - b);
    ctx.stroke();
  }
}

/** Temel saldırının önizlemesi. */
function drawBasic(ctx: CanvasRenderingContext2D, view: AimView, me: PlayerState, now: number): void {
  if (view.angle === null) return;
  const cls = me.class;
  const ax = Math.cos(view.angle);
  const ay = Math.sin(view.angle);
  const range = CLASS_STATS[cls].attackRange * rangeMultOf(me.weapon ?? undefined);
  if (range < 2) {
    // Melee: the swing's reach as a short arc in front.
    const r = (MELEE_SPAWN_OFFSET + (cls === 'rogue' ? MELEE_SLASH_RADIUS.dagger_slash : MELEE_SLASH_RADIUS.sword_slash)) * TILE_SIZE * Math.max(1, rangeMultOf(me.weapon ?? undefined));
    ctx.lineCap = 'round';
    ctx.globalAlpha = 0.4;
    ctx.strokeStyle = '#05060b';
    ctx.lineWidth = k(view, 3);
    ctx.beginPath(); ctx.arc(view.hx, view.hy, r, view.angle - 0.9, view.angle + 0.9); ctx.stroke();
    ctx.globalAlpha = 0.7;
    ctx.strokeStyle = '#f1f5f9';
    ctx.lineWidth = k(view, 1.2);
    ctx.beginPath(); ctx.arc(view.hx, view.hy, r, view.angle - 0.9, view.angle + 0.9); ctx.stroke();
    ctx.globalAlpha = 1;
    if (view.lockSize > 0) brackets(ctx, view, '#fbbf24');
    return;
  }
  // Ranged: the shot's path to the locked enemy or to the end of its flight.
  let ex: number;
  let ey: number;
  if (view.lockSize > 0) {
    ex = view.lockX;
    ey = view.lockY;
  } else {
    ex = view.hx + ax * range * TILE_SIZE;
    ey = view.hy + ay * range * TILE_SIZE;
  }
  path(ctx, view, view.hx + ax * TILE_SIZE * 0.7, view.hy + ay * TILE_SIZE * 0.7, ex, ey, 0.42);
  const weaponAoe = me.weapon ? BASIC_AOE_BY_WEAPON[me.weapon] : undefined;
  const aoe = weaponAoe ?? BASIC_AOE[cls];
  if (aoe > 0) ground(ctx, view, ex, ey, aoe * TILE_SIZE, aimColor(cls), 0.55, now);
  if (view.lockSize > 0) brackets(ctx, view, '#fbbf24');
}

/** Basılı tutulan yeteneğin yerdeki şekli + adı. */
function drawSkill(ctx: CanvasRenderingContext2D, view: AimView, me: PlayerState, slot: AimSlot, ready: boolean, text: WorldText, now: number): void {
  const cls: PlayerClass = me.class;
  const shape = AIM_SHAPES[cls][slot];
  const color = ready ? (slot === 'ultimate' ? '#fbbf24' : aimColor(cls)) : '#94a3b8';
  const a = ready ? 0.95 : 0.5;
  const ang = view.angle ?? 0;
  const ax = Math.cos(ang);
  const ay = Math.sin(ang);
  const T = TILE_SIZE;
  let lx = view.hx;
  let ly = view.hy - T * 1.6;
  switch (shape.k) {
    case 'self':
      if (shape.r > 0) {
        ground(ctx, view, view.hx, view.hy, shape.r * T, color, a, now);
        ly = view.hy - shape.r * T - k(view, 6);
      } else {
        ground(ctx, view, view.hx, view.hy, T * 0.9, color, a, now);
      }
      break;
    case 'throw': {
      const d = Math.max(AIM_DIST_MIN, Math.min(shape.range, view.has ? view.dist : shape.range * 0.6));
      const x = view.hx + ax * d * T;
      const y = view.hy + ay * d * T;
      path(ctx, view, view.hx + ax * T * 0.7, view.hy + ay * T * 0.7, x, y, 0.5 * a);
      ground(ctx, view, x, y, shape.r * T, color, a, now);
      lx = x; ly = y - shape.r * T - k(view, 6);
      break;
    }
    case 'blink': {
      const d = Math.max(BLINK_MIN, Math.min(shape.dist, view.has ? view.dist : shape.dist));
      const x = view.hx + ax * d * T;
      const y = view.hy + ay * d * T;
      path(ctx, view, view.hx + ax * T * 0.7, view.hy + ay * T * 0.7, x, y, 0.5 * a);
      ground(ctx, view, x, y, shape.r * T, color, a, now);
      // Where the hero comes out: a small footprint.
      ctx.globalAlpha = a;
      ctx.strokeStyle = '#f5f3ff';
      ctx.lineWidth = k(view, 1.3);
      ctx.beginPath(); ctx.ellipse(x, y + T * 0.2, T * 0.45, T * 0.2, 0, 0, TAU); ctx.stroke();
      ctx.globalAlpha = 1;
      lx = x; ly = y - shape.r * T - k(view, 6);
      break;
    }
    case 'leap': {
      const x = view.hx + ax * shape.dist * T;
      const y = view.hy + ay * shape.dist * T;
      path(ctx, view, view.hx + ax * T * 0.7, view.hy + ay * T * 0.7, x, y, 0.5 * a);
      ground(ctx, view, x, y, shape.r * T, color, a, now);
      lx = x; ly = y - shape.r * T - k(view, 6);
      break;
    }
    case 'dash':
    case 'line': {
      const len = (shape.k === 'dash' ? shape.dist : shape.len) * T;
      strip(ctx, view, ax, ay, len, shape.w * T, color, a);
      lx = view.hx + ax * len * 0.5; ly = view.hy + ay * len * 0.5 - shape.w * T - k(view, 6);
      break;
    }
    case 'fan':
      rays(ctx, view, ang, shape.spread, shape.count, shape.len * T, color, a);
      break;
    case 'burst':
      rays(ctx, view, ang, TAU, shape.count, shape.len * T, color, a);
      ly = view.hy - shape.len * T - k(view, 4);
      break;
    case 'ally':
      ctx.globalAlpha = a * 0.7;
      ctx.strokeStyle = color;
      ctx.lineWidth = k(view, 1.2);
      ctx.setLineDash([k(view, 4), k(view, 5)]);
      ctx.beginPath(); ctx.arc(view.hx, view.hy, shape.range * T, 0, TAU); ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
      ly = view.hy - T * 1.8;
      break;
  }
  const skills = CLASS_SKILLS[cls];
  const name = slot === 'ability' ? skills.ability.name : slot === 'skill2' ? skills.secondary.name : skills.ultimate.name;
  text.push(TextKind.Tag, lx, ly, 5, name, ready ? color : '#cbd5e1', '#05060b', 1);
}

/** İmleç: halka + nokta, ekranda sabit boyda. */
function drawCursor(ctx: CanvasRenderingContext2D, view: AimView, color: string): void {
  const x = view.px;
  const y = view.py;
  const r = k(view, 3.2);
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(5,6,11,0.75)';
  ctx.lineWidth = k(view, 2.6);
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = k(view, 1.1);
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke();
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.arc(x, y, k(view, 0.9), 0, TAU); ctx.fill();
}

/** Bütün katmanlar. `view` konumları çizim uzayında (dünya px − kamera), GameRenderer'ın kare uzayı. */
export function drawAim(
  ctx: CanvasRenderingContext2D, view: AimView, me: PlayerState | null, ready: boolean, text: WorldText, now: number,
): void {
  ctx.save();
  if (me && me.alive) {
    if (view.held) drawSkill(ctx, view, me, view.held, ready, text, now);
    else drawBasic(ctx, view, me, now);
  }
  if (view.has) drawCursor(ctx, view, view.held && me ? (ready ? aimColor(me.class) : '#94a3b8') : '#f1f5f9');
  ctx.restore();
  ctx.globalAlpha = 1;
}
