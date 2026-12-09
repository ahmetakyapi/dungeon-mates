// ==========================================
// Dungeon Mates — Yetenek mührü (sınıf imzası)
//
// [skill-fx] (10 Ara 2026, sahibi: "karakter yetenekleri yetenek animasyonları her şey çok daha
// premium olsun her karakter için özel özel çalış … tutarlı şekilde gözüksün")
//
// Her aktif (E, C, F) aynı dille açılır: kahramanın ayağında sınıfın kendi mührü yerde belirir
// (aşım yapan ölçekle oturur, yavaşça döner), ~200 ms'de dış kenarından bir ışık halkası kopar
// (bitiş vuruşu), sonra söner. Mühür sınıf başına bir kez pişer (128 px, iki renkli); kare başına
// yalnız `drawImage` ve iki yay çizilir. Havuz sabit (`SIGILS`), dolunca en eskisi ezilir.
//
//   warrior   arma: dört kalkan ucu, içte çapraz kare
//   rogue     üç hilal bıçak, elmas noktalar
//   archer    sekiz dışa bakan ok ucu, nişangâh
//   mage      altı köşeli yıldız, köşelerde rün noktaları
//   alchemist simya üçgeni, köşelerinde kabarcıklar, yatay bar
//   healer    dört yapraklı haç, sekiz ışık noktası
// ==========================================

import type { PlayerClass } from '../../../shared/types';
import { CLASS_ORDER } from '../../../shared/types';

/** Sigil palette per class: [rim/strokes, bright core, soft fill]. */
const SIGIL_COLORS: Readonly<Record<PlayerClass, readonly [string, string, string]>> = {
  warrior: ['#f87171', '#fff1e6', 'rgba(239,68,68,0.16)'],
  rogue: ['#67e8f9', '#ecfeff', 'rgba(34,184,207,0.16)'],
  archer: ['#4ade80', '#f0fdf4', 'rgba(16,185,129,0.15)'],
  mage: ['#a78bfa', '#f5f3ff', 'rgba(139,92,246,0.18)'],
  alchemist: ['#bef264', '#f7fee7', 'rgba(163,230,53,0.15)'],
  healer: ['#fcd34d', '#fffbeb', 'rgba(245,158,11,0.16)'],
};

/** Baked sigil size (px) and its design radius. */
const PX = 128;
const R = 58;
const SIGILS = 12;
/** Life by kind (ms): ability, second skill, ultimate. */
const LIFE_MS = [620, 480, 900] as const;
/** World radius (px) by kind before the per-call scale. */
const RADIUS = [17, 12.5, 30] as const;
/** Scale-in time (ms) and when the finish ring breaks off the rim. */
const IN_MS = 130;
const RING_AT = 0.3;

const baked = new Map<PlayerClass, HTMLCanvasElement>();

function bake(cls: PlayerClass): HTMLCanvasElement | null {
  const hit = baked.get(cls);
  if (hit) return hit;
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = PX; c.height = PX;
  const g = c.getContext('2d');
  if (!g) return null;
  const [rim, core, fill] = SIGIL_COLORS[cls];
  const h = PX / 2;
  g.translate(h, h);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  // Soft disc and the double outer ring every sigil shares (the "same language").
  const grad = g.createRadialGradient(0, 0, R * 0.2, 0, 0, R);
  grad.addColorStop(0, 'rgba(255,255,255,0)');
  grad.addColorStop(0.75, fill);
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.beginPath(); g.arc(0, 0, R, 0, Math.PI * 2); g.fill();
  g.strokeStyle = rim; g.lineWidth = 4;
  g.beginPath(); g.arc(0, 0, R - 3, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = core; g.lineWidth = 1.6;
  g.beginPath(); g.arc(0, 0, R - 3, 0, Math.PI * 2); g.stroke();
  g.globalAlpha = 0.7; g.strokeStyle = rim; g.lineWidth = 1.5;
  g.beginPath(); g.arc(0, 0, R - 12, 0, Math.PI * 2); g.stroke();
  g.globalAlpha = 1;
  // Rim ticks: 24 notches, every third longer.
  g.strokeStyle = rim;
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const r0 = R - 12, r1 = i % 3 === 0 ? R - 3 : R - 7;
    g.lineWidth = i % 3 === 0 ? 2 : 1.2;
    g.beginPath(); g.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); g.lineTo(Math.cos(a) * r1, Math.sin(a) * r1); g.stroke();
  }
  const ink = (w: number, col: string): void => { g.lineWidth = w; g.strokeStyle = col; g.stroke(); };
  const glyph = (draw: () => void): void => {
    // Each glyph twice: a wide coloured stroke, then a thin bright core.
    g.beginPath(); draw(); ink(4, rim);
    g.beginPath(); draw(); ink(1.5, core);
  };
  switch (cls) {
    case 'warrior':
      glyph(() => {
        for (let i = 0; i < 4; i++) {
          const a = i * Math.PI / 2;
          const cx = Math.cos(a) * 32, cy = Math.sin(a) * 32;
          const ux = Math.cos(a), uy = Math.sin(a), vx = -uy, vy = ux;
          // Kite shield pointing out.
          g.moveTo(cx - ux * 8 + vx * 8, cy - uy * 8 + vy * 8);
          g.lineTo(cx + ux * 12, cy + uy * 12);
          g.lineTo(cx - ux * 8 - vx * 8, cy - uy * 8 - vy * 8);
          g.closePath();
        }
        g.moveTo(0, -16); g.lineTo(16, 0); g.lineTo(0, 16); g.lineTo(-16, 0); g.closePath();
        g.moveTo(-9, 0); g.lineTo(9, 0); g.moveTo(0, -9); g.lineTo(0, 9);
      });
      break;
    case 'rogue':
      glyph(() => {
        for (let i = 0; i < 3; i++) {
          const a = i * Math.PI * 2 / 3;
          g.moveTo(Math.cos(a) * 40, Math.sin(a) * 40);
          g.arc(0, 0, 40, a, a + 1.4);
          g.arc(Math.cos(a + 0.8) * 9, Math.sin(a + 0.8) * 9, 26, a + 1.25, a + 0.1, true);
          const d = a + Math.PI / 3;
          const dx = Math.cos(d) * 18, dy = Math.sin(d) * 18;
          g.moveTo(dx, dy - 5); g.lineTo(dx + 4, dy); g.lineTo(dx, dy + 5); g.lineTo(dx - 4, dy); g.closePath();
        }
      });
      break;
    case 'archer':
      glyph(() => {
        for (let i = 0; i < 8; i++) {
          const a = i * Math.PI / 4;
          const ux = Math.cos(a), uy = Math.sin(a), vx = -uy, vy = ux;
          g.moveTo(ux * 18, uy * 18); g.lineTo(ux * 38, uy * 38);
          g.moveTo(ux * 38 - ux * 8 + vx * 6, uy * 38 - uy * 8 + vy * 6);
          g.lineTo(ux * 40, uy * 40);
          g.lineTo(ux * 38 - ux * 8 - vx * 6, uy * 38 - uy * 8 - vy * 6);
        }
        g.moveTo(12, 0); g.arc(0, 0, 12, 0, Math.PI * 2);
      });
      break;
    case 'mage':
      glyph(() => {
        // Two triangles, point up and point down.
        for (let t = 0; t < 2; t++) {
          for (let i = 0; i <= 3; i++) {
            const a = (t === 0 ? -Math.PI / 2 : Math.PI / 2) + i * Math.PI * 2 / 3;
            const x = Math.cos(a) * 40, y = Math.sin(a) * 40;
            if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
          }
        }
        g.moveTo(14, 0); g.arc(0, 0, 14, 0, Math.PI * 2);
      });
      g.fillStyle = core;
      for (let i = 0; i < 6; i++) {
        const a = -Math.PI / 2 + i * Math.PI / 3;
        g.beginPath(); g.arc(Math.cos(a) * 47, Math.sin(a) * 47, 3, 0, Math.PI * 2); g.fill();
      }
      break;
    case 'alchemist':
      glyph(() => {
        for (let i = 0; i <= 3; i++) {
          const a = -Math.PI / 2 + i * Math.PI * 2 / 3;
          const x = Math.cos(a) * 40, y = Math.sin(a) * 40;
          if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
        }
        g.moveTo(-17, 6); g.lineTo(17, 6);
        g.moveTo(16, -2); g.arc(0, -2, 16, 0, Math.PI * 2);
      });
      g.fillStyle = core; g.strokeStyle = rim; g.lineWidth = 2;
      for (let i = 0; i < 3; i++) {
        const a = -Math.PI / 2 + i * Math.PI * 2 / 3;
        g.beginPath(); g.arc(Math.cos(a) * 46, Math.sin(a) * 46, 5, 0, Math.PI * 2); g.fill(); g.stroke();
      }
      break;
    case 'healer':
      glyph(() => {
        for (let i = 0; i < 4; i++) {
          const a = i * Math.PI / 2;
          const ux = Math.cos(a), uy = Math.sin(a), vx = -uy, vy = ux;
          // Petal from the centre out.
          g.moveTo(ux * 8, uy * 8);
          g.quadraticCurveTo(ux * 24 + vx * 16, uy * 24 + vy * 16, ux * 40, uy * 40);
          g.quadraticCurveTo(ux * 24 - vx * 16, uy * 24 - vy * 16, ux * 8, uy * 8);
        }
        g.moveTo(-6, 0); g.lineTo(6, 0); g.moveTo(0, -6); g.lineTo(0, 6);
      });
      g.fillStyle = core;
      for (let i = 0; i < 8; i++) {
        const a = Math.PI / 8 + i * Math.PI / 4;
        g.beginPath(); g.arc(Math.cos(a) * 36, Math.sin(a) * 36, 2.6, 0, Math.PI * 2); g.fill();
      }
      break;
  }
  baked.set(cls, c);
  return c;
}

/** Bakes every class sigil up front (off the hot path: the first cast never stalls). */
export function warmCastSigils(): void {
  for (let i = 0; i < CLASS_ORDER.length; i++) bake(CLASS_ORDER[i]);
}

export class CastFx {
  private readonly x = new Float32Array(SIGILS);
  private readonly y = new Float32Array(SIGILS);
  private readonly born = new Float64Array(SIGILS);
  private readonly kind = new Uint8Array(SIGILS);
  private readonly scale = new Float32Array(SIGILS);
  private readonly dim = new Float32Array(SIGILS);
  private readonly spin = new Float32Array(SIGILS);
  private readonly cls: PlayerClass[] = new Array<PlayerClass>(SIGILS).fill('warrior');
  private readonly alive = new Uint8Array(SIGILS);
  private next = 0;
  private live = 0;

  /**
   * A cast at the feet (world px). `kind` 0 ability, 1 second skill, 2 ultimate; `dim` < 1 for a
   * teammate's (quieter, smaller), `scale` on top.
   */
  play(now: number, cls: PlayerClass, wx: number, wy: number, kind: 0 | 1 | 2, dim = 1, scale = 1): void {
    const i = this.next;
    this.next = (i + 1) % SIGILS;
    this.x[i] = wx; this.y[i] = wy; this.born[i] = now; this.kind[i] = kind;
    this.scale[i] = scale; this.dim[i] = dim; this.cls[i] = cls; this.alive[i] = 1;
    // Turn direction alternates so two casts in a row do not read as one.
    this.spin[i] = (i & 1) === 0 ? 1 : -1;
    this.live = 1;
  }

  clear(): void {
    this.alive.fill(0);
    this.live = 0;
  }

  /** Ground layer, under the heroes. Time-based (rAF clock), same at any refresh rate. */
  render(ctx: CanvasRenderingContext2D, camX: number, camY: number, now: number): void {
    if (this.live === 0) return;
    let any = 0;
    const pa = ctx.globalAlpha;
    const op = ctx.globalCompositeOperation;
    for (let i = 0; i < SIGILS; i++) {
      if (this.alive[i] === 0) continue;
      const k = this.kind[i];
      const age = now - this.born[i];
      const life = LIFE_MS[k];
      if (age >= life || age < 0) { this.alive[i] = 0; continue; }
      any = 1;
      const img = bake(this.cls[i]);
      if (!img) continue;
      const t = age / life;
      // Ease-out-back scale in (a small overshoot), then a slow breath outward.
      const s0 = Math.min(1, age / IN_MS);
      const back = 1 + 2.2 * (s0 - 1) * (s0 - 1) * (s0 - 1) + 1.2 * (s0 - 1) * (s0 - 1);
      const r = RADIUS[k] * this.scale[i] * (back + t * 0.12);
      const fade = t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4;
      const a = fade * this.dim[i];
      const cx = this.x[i] - camX, cy = this.y[i] - camY;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(1, 0.5);
      ctx.rotate(this.spin[i] * (age * 0.0016 + (1 - s0) * 0.6));
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = pa * a * 0.85;
      ctx.drawImage(img, -r, -r, r * 2, r * 2);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = pa * a * 0.55;
      ctx.drawImage(img, -r, -r, r * 2, r * 2);
      ctx.restore();
      // Finish beat: a bright ring breaks off the rim and runs outward.
      if (t > RING_AT) {
        const q = (t - RING_AT) / (1 - RING_AT);
        const rr = r * (1 + q * (k === 2 ? 1.1 : 0.7));
        ctx.globalAlpha = pa * (1 - q) * 0.8 * this.dim[i];
        ctx.strokeStyle = SIGIL_COLORS[this.cls[i]][1];
        ctx.lineWidth = (k === 2 ? 1.8 : 1.2) * (1 - q * 0.6);
        ctx.beginPath();
        ctx.ellipse(cx, cy, rr, rr * 0.5, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = pa;
    ctx.globalCompositeOperation = op;
    if (!any) this.live = 0;
  }
}
