// ==========================================================================
// Güç Küreleri — istemci çizimi (sayılar ve renkler shared/powerups.ts)
//
// Yerdeki küre (nabız, yükselip alçalma, son saniyelerde yanıp sönme), etkin
// takviyesi olan oyuncunun ayağında renkli halka, Rüzgâr'da arkada kalan iz.
// Durum farkından türetilir. Render döngüsünde bellek ayrılmaz: iz tamponu
// oyuncu başına bir kez kurulur.
// ==========================================================================
import { glowSprite, softDot, drawSparkle } from './WorldFx';
import { GROUND_OFFSET_X, GROUND_OFFSET_Y } from './SkillFx';
import {
  POWER_UPS,
  POWER_TUNING,
  POWER_UP_ORDER,
  TILE_SIZE,
  type GameState,
  type PlayerState,
} from '../../../shared/types';

const TAU = Math.PI * 2;
const TRAIL_LEN = 8;
/** Oyuncu başına iz: [x0, y0, x1, y1, …], halka tampon. */
const trails = new Map<string, { buf: Float32Array; head: number; count: number; tick: number }>();

/** Yerdeki küreler — ganimetle aynı katmanda, varlıkların altında. */
export function renderPowerOrbs(
  ctx: CanvasRenderingContext2D, state: GameState, camX: number, camY: number,
  viewW: number, viewH: number, frame: number,
): void {
  const orbs = state.powerups;
  if (!orbs) return;
  for (const id in orbs) {
    const o = orbs[id];
    const sx = Math.floor(o.x * TILE_SIZE - camX) + GROUND_OFFSET_X;
    const sy = Math.floor(o.y * TILE_SIZE - camY) + GROUND_OFFSET_Y;
    if (sx < -16 || sy < -16 || sx > viewW + 16 || sy > viewH + 16) continue;
    const def = POWER_UPS[o.kind];
    if (!def) continue;
    // Son saniyeler: yanıp söner.
    if (o.ticksLeft < POWER_TUNING.orbBlinkTicks && (frame >> 2) % 2 === 0) continue;
    const bob = Math.sin(frame * 0.12 + o.x) * 1.5;
    const pulse = 0.75 + Math.sin(frame * 0.18) * 0.25;
    // Gölge
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = '#000000';
    ctx.beginPath();
    ctx.ellipse(sx, sy + 2, 4, 1.6, 0, 0, TAU);
    ctx.fill();
    // Hale
    const glow = glowSprite(def.color);
    if (glow) {
      ctx.globalAlpha = 0.55 * pulse;
      ctx.drawImage(glow, sx - 12, sy - 15 + bob, 24, 24);
    }
    // Küre
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#0b0b12';
    ctx.beginPath();
    ctx.arc(sx, sy - 3 + bob, 4.2, 0, TAU);
    ctx.fill();
    ctx.fillStyle = def.color;
    ctx.beginPath();
    ctx.arc(sx, sy - 3 + bob, 3.4, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 0.8;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(Math.floor(sx - 1.5), Math.floor(sy - 5.5 + bob), 1, 1);
    // Dönen kıvılcım
    const a = frame * 0.09;
    drawSparkle(ctx, sx + Math.cos(a) * 6, sy - 3 + bob + Math.sin(a) * 3, 4, def.color, 0.8);
    // Paylaşım halkası: takımın birlikte alabileceği alan, yalnız yakından soluk.
    ctx.globalAlpha = 0.12 + pulse * 0.06;
    ctx.strokeStyle = def.color;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(sx, sy, POWER_TUNING.shareRadius * TILE_SIZE, 0, TAU);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function trailFor(id: string) {
  let t = trails.get(id);
  if (!t) {
    t = { buf: new Float32Array(TRAIL_LEN * 2), head: 0, count: 0, tick: -1 };
    trails.set(id, t);
  }
  return t;
}

/** Etkin takviyesi olan oyuncuların halkası ve Rüzgâr izi — oyuncuların üstünde. */
export function renderPowerAuras(
  ctx: CanvasRenderingContext2D, players: PlayerState[], camX: number, camY: number, frame: number,
): void {
  for (let i = 0; i < players.length; i++) {
    const p = players[i];
    const powers = p.powers;
    if (!p.alive || !powers) {
      const t = trails.get(p.id);
      if (t) t.count = 0;
      continue;
    }
    const sx = Math.floor(p.position.x * TILE_SIZE - camX) + GROUND_OFFSET_X;
    const sy = Math.floor(p.position.y * TILE_SIZE - camY) + GROUND_OFFSET_Y;

    // Rüzgâr izi: son konumlar, giderek solan noktalar.
    if (powers.gale !== undefined) {
      const t = trailFor(p.id);
      if (t.tick !== frame && frame % 2 === 0) {
        t.tick = frame;
        t.buf[t.head * 2] = p.position.x;
        t.buf[t.head * 2 + 1] = p.position.y;
        t.head = (t.head + 1) % TRAIL_LEN;
        if (t.count < TRAIL_LEN) t.count++;
      }
      const dot = softDot(POWER_UPS.gale.color);
      if (dot) {
        for (let k = 0; k < t.count; k++) {
          const idx = (t.head - 1 - k + TRAIL_LEN) % TRAIL_LEN;
          const tx = Math.floor(t.buf[idx * 2] * TILE_SIZE - camX) + GROUND_OFFSET_X;
          const ty = Math.floor(t.buf[idx * 2 + 1] * TILE_SIZE - camY) + GROUND_OFFSET_Y - 4;
          ctx.globalAlpha = 0.5 * (1 - k / TRAIL_LEN);
          const size = 5 - k * 0.4;
          ctx.drawImage(dot, tx - size / 2, ty - size / 2, size, size);
        }
      }
    } else {
      const t = trails.get(p.id);
      if (t) t.count = 0;
    }

    // Halkalar: her etkin takviye için bir yay, ayakta dönen.
    let n = 0;
    for (let j = 0; j < POWER_UP_ORDER.length; j++) if (powers[POWER_UP_ORDER[j]] !== undefined) n++;
    if (n === 0) continue;
    let k = 0;
    const span = TAU / n;
    for (let j = 0; j < POWER_UP_ORDER.length; j++) {
      const id = POWER_UP_ORDER[j];
      const left = powers[id];
      if (left === undefined) continue;
      const def = POWER_UPS[id];
      // Son 2 sn: yanıp söner — bitmek üzere.
      const ending = left < 40 && (frame >> 2) % 2 === 0;
      ctx.globalAlpha = ending ? 0.25 : 0.75;
      ctx.strokeStyle = def.color;
      ctx.lineWidth = 1.5;
      const start = frame * 0.05 + k * span;
      ctx.beginPath();
      ctx.ellipse(sx, sy, 8, 3.5, 0, start, start + span * 0.8);
      ctx.stroke();
      k++;
    }
    // Zaman Yavaşlatma: menzil halkası, soluk.
    if (powers.time_slow !== undefined) {
      ctx.globalAlpha = 0.15;
      ctx.strokeStyle = POWER_UPS.time_slow.color;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(sx, sy, POWER_TUNING.timeSlowRadius * TILE_SIZE, 0, TAU);
      ctx.stroke();
    }
    // Kalkan Küresi: gövdenin çevresinde ince kabuk.
    if (powers.aegis !== undefined) {
      ctx.globalAlpha = 0.3 + Math.sin(frame * 0.2) * 0.1;
      ctx.strokeStyle = POWER_UPS.aegis.color;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(sx, sy - 6, 9, 0, TAU);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
}
