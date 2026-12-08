// ==========================================
// Dungeon Mates — Dilek Kuyusu çizimi ([well])
//
// Oda merkezindeki taş kuyu: yuvarlak bilezik, ışıldayan su, iki direk ve
// makara; bileziğin önünde kalan dilekler kadar sikke. Kuruyunca su söner.
// Vektör, ayırma yok. (sx, sy) = merkez karonun sol üstü.
// ==========================================

import { TILE_SIZE } from '../../../shared/types';
import { TAU, dot, rr, shadow } from './VectorDraw';

const T = TILE_SIZE;

export function drawWell(ctx: CanvasRenderingContext2D, sx: number, sy: number, frame: number, used: boolean, wishesLeft: number): void {
  const cx = sx + T / 2;
  const cy = sy + T / 2 + 2;
  shadow(ctx, cx, cy + 6, 11, 3.2);
  // Direkler ve çatı kirişi (bileziğin arkasında).
  rr(ctx, cx - 10, cy - 15, 2.4, 16, 1, '#5b3a1e');
  rr(ctx, cx + 7.6, cy - 15, 2.4, 16, 1, '#5b3a1e');
  rr(ctx, cx - 11.5, cy - 16.5, 23, 2.6, 1.3, '#7a4f28');
  // Makara ve ip.
  dot(ctx, cx, cy - 15.2, 1.8, '#3b2610');
  ctx.strokeStyle = '#c8b28a';
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(cx, cy - 13.5);
  ctx.lineTo(cx, cy - 4);
  ctx.stroke();
  rr(ctx, cx - 1.6, cy - 5.5, 3.2, 2.6, 0.8, '#6b4a2a');
  // Taş bilezik: dış halka, iç kenar, su.
  ctx.fillStyle = '#4b4a58';
  ctx.beginPath();
  ctx.ellipse(cx, cy + 1, 10.5, 6.8, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#6a6978';
  ctx.beginPath();
  ctx.ellipse(cx, cy - 0.2, 10.5, 6.2, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#26252e';
  ctx.beginPath();
  ctx.ellipse(cx, cy - 0.6, 7.6, 4.2, 0, 0, TAU);
  ctx.fill();
  if (!used) {
    const glow = 0.55 + Math.sin(frame * 0.08) * 0.15;
    ctx.globalAlpha = glow;
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.ellipse(cx, cy - 0.2, 6.6, 3.4, 0, 0, TAU);
    ctx.fill();
    // Halka dalgası.
    const ph = (frame * 0.02) % 1;
    ctx.globalAlpha = (1 - ph) * 0.7;
    ctx.strokeStyle = '#e0f7ff';
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.ellipse(cx, cy - 0.2, 1.5 + ph * 4.8, 0.8 + ph * 2.4, 0, 0, TAU);
    ctx.stroke();
    ctx.globalAlpha = 1;
    dot(ctx, cx - 2.5, cy - 1.4, 0.7, '#f0fbff');
  }
  // Taş dikişleri.
  ctx.globalAlpha = 0.45;
  ctx.strokeStyle = '#3a3946';
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + 0.3;
    if (Math.sin(a) < -0.2) continue; // arka yarıda dikiş görünmez
    ctx.moveTo(cx + Math.cos(a) * 7.9, cy - 0.4 + Math.sin(a) * 4.4);
    ctx.lineTo(cx + Math.cos(a) * 10.3, cy + 0.6 + Math.sin(a) * 6.4);
  }
  ctx.stroke();
  ctx.globalAlpha = 1;
  // Kalan dilekler: bileziğin önünde sikkeler.
  for (let i = 0; i < wishesLeft; i++) {
    const x = cx + (i - (wishesLeft - 1) / 2) * 4.2;
    dot(ctx, x, cy + 8.6, 1.5, '#a16207');
    dot(ctx, x, cy + 8.2, 1.3, '#facc15');
  }
}
