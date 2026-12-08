// ==========================================
// Dungeon Mates — ItemArt
//
// [item-art] Ground pickups painted, not pixelled (owner, 8 Dec 2026: "chests
// and drops are pixels, they don't read — make them look like real images").
// Each item is painted once with gradients, rim light and a dark outline into
// a 16 × 16 logical box at ITEM_HD pixels per logical pixel, then drawn scaled:
// crisp in the hi-res overlay pass, smooth (not blocky) in the frame.
// ==========================================

import type { LootType } from '../../../shared/types';

/** Pixels per logical pixel in the baked sprite (16 px box → 128 px). */
export const ITEM_HD = 8;
const S = 16;

type Painter = (g: CanvasRenderingContext2D) => void;

const cache = new Map<LootType, HTMLCanvasElement | null>();

function bake(paint: Painter): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = S * ITEM_HD;
  c.height = S * ITEM_HD;
  const g = c.getContext('2d');
  if (!g) return null;
  g.scale(ITEM_HD, ITEM_HD);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  paint(g);
  return c;
}

const OUTLINE = 'rgba(14,10,16,0.92)';

/** A round-bellied flask: cork, glass neck, glowing liquid, highlights. */
function flask(liquid: readonly [string, string, string], glow: string): Painter {
  return (g) => {
    const cx = 8, cy = 10.2, r = 4.7;
    // Inner glow on the floor side
    const halo = g.createRadialGradient(cx, cy, 0, cx, cy, r + 2.6);
    halo.addColorStop(0, glow); halo.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = halo; g.fillRect(0, 2, 16, 14);
    // Glass silhouette (belly + neck) — outlined
    g.beginPath();
    g.moveTo(6.6, 3.4); g.lineTo(6.6, 5.9);
    g.arc(cx, cy, r, Math.PI * 1.36, Math.PI * 1.64, true);
    g.lineTo(9.4, 3.4); g.closePath();
    g.fillStyle = 'rgba(205,230,255,0.22)'; g.fill();
    g.lineWidth = 0.9; g.strokeStyle = OUTLINE; g.stroke();
    // Liquid: clip to the belly, fill below the meniscus
    g.save();
    g.beginPath(); g.arc(cx, cy, r - 0.45, 0, Math.PI * 2); g.clip();
    const liq = g.createLinearGradient(0, 7.6, 0, cy + r);
    liq.addColorStop(0, liquid[0]); liq.addColorStop(0.45, liquid[1]); liq.addColorStop(1, liquid[2]);
    g.fillStyle = liq; g.fillRect(cx - r, 8, r * 2, r * 2);
    // meniscus
    g.fillStyle = 'rgba(255,255,255,0.35)';
    g.beginPath(); g.ellipse(cx, 8.05, r - 0.6, 0.55, 0, 0, Math.PI * 2); g.fill();
    // bubbles
    g.fillStyle = 'rgba(255,255,255,0.55)';
    g.beginPath(); g.arc(9.6, 11.6, 0.55, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(8.7, 12.9, 0.35, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(6.9, 10.6, 0.3, 0, Math.PI * 2); g.fill();
    // core light inside the liquid
    const core = g.createRadialGradient(cx - 0.6, cy + 1.2, 0, cx, cy + 1, r);
    core.addColorStop(0, 'rgba(255,255,255,0.32)'); core.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = core; g.fillRect(cx - r, cy - r, r * 2, r * 2);
    g.restore();
    // Glass highlights
    g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineWidth = 0.6;
    g.beginPath(); g.arc(cx, cy, r - 1.2, Math.PI * 1.08, Math.PI * 1.42); g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.9)';
    g.beginPath(); g.arc(5.9, 8.8, 0.45, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.45)'; g.lineWidth = 0.45;
    g.beginPath(); g.moveTo(7.2, 3.9); g.lineTo(7.2, 6); g.stroke();
    // Lip ring
    g.fillStyle = '#d8dee8';
    g.beginPath(); g.ellipse(8, 3.4, 1.9, 0.6, 0, 0, Math.PI * 2); g.fill();
    g.lineWidth = 0.5; g.strokeStyle = OUTLINE; g.stroke();
    // Cork
    const cork = g.createLinearGradient(6.3, 0, 9.7, 0);
    cork.addColorStop(0, '#7a4a22'); cork.addColorStop(0.45, '#c08a52'); cork.addColorStop(1, '#6a3c1a');
    g.fillStyle = cork;
    g.beginPath();
    g.moveTo(6.5, 3.2); g.lineTo(6.8, 1.2); g.quadraticCurveTo(8, 0.7, 9.2, 1.2); g.lineTo(9.5, 3.2); g.closePath();
    g.fill(); g.lineWidth = 0.6; g.strokeStyle = OUTLINE; g.stroke();
    g.fillStyle = 'rgba(60,30,10,0.6)';
    g.fillRect(7.4, 1.8, 0.4, 0.4); g.fillRect(8.5, 2.4, 0.35, 0.35);
  };
}

/** Güç Artışı: a faceted amber crystal with an ember heart. */
const paintPower: Painter = (g) => {
  const halo = g.createRadialGradient(8, 9, 0, 8, 9, 8);
  halo.addColorStop(0, 'rgba(255,170,60,0.55)'); halo.addColorStop(1, 'rgba(255,120,30,0)');
  g.fillStyle = halo; g.fillRect(0, 0, 16, 16);
  const P: ReadonlyArray<readonly [number, number]> = [[8, 1.4], [12.2, 6.4], [10.6, 14.4], [5.4, 14.4], [3.8, 6.4]];
  g.beginPath();
  g.moveTo(P[0][0], P[0][1]);
  for (let i = 1; i < P.length; i++) g.lineTo(P[i][0], P[i][1]);
  g.closePath();
  const body = g.createLinearGradient(4, 2, 12, 14);
  body.addColorStop(0, '#ffe7a0'); body.addColorStop(0.4, '#ffaa2c'); body.addColorStop(1, '#a8400c');
  g.fillStyle = body; g.fill();
  g.lineWidth = 0.9; g.strokeStyle = OUTLINE; g.stroke();
  // facets
  g.fillStyle = 'rgba(255,255,255,0.35)';
  g.beginPath(); g.moveTo(8, 1.4); g.lineTo(3.8, 6.4); g.lineTo(7.2, 7.4); g.closePath(); g.fill();
  g.fillStyle = 'rgba(120,30,0,0.35)';
  g.beginPath(); g.moveTo(12.2, 6.4); g.lineTo(10.6, 14.4); g.lineTo(8.6, 8); g.closePath(); g.fill();
  g.strokeStyle = 'rgba(255,240,200,0.55)'; g.lineWidth = 0.4;
  g.beginPath(); g.moveTo(7.2, 7.4); g.lineTo(8.6, 8); g.lineTo(12.2, 6.4); g.moveTo(8.6, 8); g.lineTo(8, 14.4); g.stroke();
  // ember heart
  const core = g.createRadialGradient(8, 9.2, 0, 8, 9.2, 2.6);
  core.addColorStop(0, 'rgba(255,255,230,0.95)'); core.addColorStop(1, 'rgba(255,180,60,0)');
  g.fillStyle = core; g.beginPath(); g.arc(8, 9.2, 2.6, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#ffffff'; g.beginPath(); g.arc(6, 4.8, 0.5, 0, Math.PI * 2); g.fill();
};

/** Hız Artışı: a swept cyan feather. */
const paintSpeed: Painter = (g) => {
  const halo = g.createRadialGradient(8, 9, 0, 8, 9, 8);
  halo.addColorStop(0, 'rgba(80,220,255,0.45)'); halo.addColorStop(1, 'rgba(40,180,230,0)');
  g.fillStyle = halo; g.fillRect(0, 0, 16, 16);
  g.save();
  g.translate(8, 8.4); g.rotate(-0.62);
  // vane
  g.beginPath();
  g.moveTo(0, -7); g.bezierCurveTo(3.6, -4.6, 3.8, 2.6, 0.4, 6.4);
  g.bezierCurveTo(-3.4, 2.8, -3.2, -4.2, 0, -7); g.closePath();
  const vane = g.createLinearGradient(-3, 0, 3.5, 0);
  vane.addColorStop(0, '#0e7490'); vane.addColorStop(0.5, '#5eead4'); vane.addColorStop(1, '#e0fbff');
  g.fillStyle = vane; g.fill();
  g.lineWidth = 0.85; g.strokeStyle = OUTLINE; g.stroke();
  // barbs
  g.strokeStyle = 'rgba(8,60,80,0.55)'; g.lineWidth = 0.35;
  for (let i = -5; i <= 4; i += 1.4) {
    g.beginPath(); g.moveTo(0, i); g.lineTo(2.6, i - 1.6); g.moveTo(0, i); g.lineTo(-2.5, i - 1.4); g.stroke();
  }
  // shaft
  g.strokeStyle = '#f8fafc'; g.lineWidth = 0.6;
  g.beginPath(); g.moveTo(0, -6.6); g.quadraticCurveTo(0.5, 1, 0.2, 7.8); g.stroke();
  g.restore();
  // speed streaks
  g.strokeStyle = 'rgba(200,250,255,0.75)'; g.lineWidth = 0.5;
  g.beginPath(); g.moveTo(1.4, 11.6); g.lineTo(4.2, 11.6); g.moveTo(0.8, 13.4); g.lineTo(3.4, 13.4); g.stroke();
};

/** A few stacked gold coins with a shine. */
const paintGold: Painter = (g) => {
  const coin = (x: number, y: number, rx: number, ry: number): void => {
    // rim (thickness)
    g.fillStyle = '#8a5a10';
    g.beginPath(); g.ellipse(x, y + 0.8, rx, ry, 0, 0, Math.PI * 2); g.fill();
    g.lineWidth = 0.7; g.strokeStyle = OUTLINE; g.stroke();
    const face = g.createLinearGradient(x - rx, y - ry, x + rx, y + ry);
    face.addColorStop(0, '#fff3b0'); face.addColorStop(0.45, '#f6c240'); face.addColorStop(1, '#b07a14');
    g.fillStyle = face;
    g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.fill();
    g.lineWidth = 0.55; g.strokeStyle = OUTLINE; g.stroke();
    g.strokeStyle = 'rgba(140,90,10,0.7)'; g.lineWidth = 0.4;
    g.beginPath(); g.ellipse(x, y, rx * 0.62, ry * 0.62, 0, 0, Math.PI * 2); g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.75)';
    g.beginPath(); g.ellipse(x - rx * 0.35, y - ry * 0.3, rx * 0.22, ry * 0.18, 0, 0, Math.PI * 2); g.fill();
  };
  coin(5.6, 12.4, 3.4, 1.7);
  coin(10.6, 12.8, 3.2, 1.6);
  coin(8.2, 10.6, 3.4, 1.7);
  coin(8, 8.6, 3.3, 1.65);
  // standing coin
  g.save(); g.translate(10.8, 7.6); g.rotate(0.18);
  const edge = g.createLinearGradient(-2.6, 0, 2.6, 0);
  edge.addColorStop(0, '#b07a14'); edge.addColorStop(0.5, '#ffe68a'); edge.addColorStop(1, '#9a6a10');
  g.fillStyle = edge;
  g.beginPath(); g.ellipse(0, 0, 2.6, 3.1, 0, 0, Math.PI * 2); g.fill();
  g.lineWidth = 0.6; g.strokeStyle = OUTLINE; g.stroke();
  g.strokeStyle = 'rgba(140,90,10,0.7)'; g.lineWidth = 0.4;
  g.beginPath(); g.ellipse(0, 0, 1.6, 2, 0, 0, Math.PI * 2); g.stroke();
  g.restore();
  // sparkle
  g.strokeStyle = 'rgba(255,255,240,0.95)'; g.lineWidth = 0.45;
  g.beginPath(); g.moveTo(5.2, 6.2); g.lineTo(5.2, 8.8); g.moveTo(3.9, 7.5); g.lineTo(6.5, 7.5); g.stroke();
};

const PAINTERS: Partial<Record<LootType, Painter>> = {
  health_potion: flask(['#ff7a7a', '#e11d48', '#7f1028'], 'rgba(255,70,90,0.45)'),
  mana_potion: flask(['#8ec5ff', '#2563eb', '#1e2a78'], 'rgba(70,140,255,0.45)'),
  damage_boost: paintPower,
  speed_boost: paintSpeed,
  gold: paintGold,
};

/** The baked painting of a pickup, or null (no document / no painter: the caller draws its own). */
export function itemSprite(type: LootType): HTMLCanvasElement | null {
  let c = cache.get(type);
  if (c === undefined) {
    const p = PAINTERS[type];
    c = p ? bake(p) : null;
    cache.set(type, c);
  }
  return c;
}
