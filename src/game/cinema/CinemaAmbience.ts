// ==========================================
// Dungeon Mates — ara sahne atmosferi
//
// Boyama arka planın ve karakterlerin üstünde ince bir tuval: uçuşan korlar,
// ışıkta asılı toz, düşen kül, titreyen yıldızlar, ritüel küresinin nabzı ve
// felaket gecesinin ateşi. Film açıkken kendi rAF'ıyla çizilir (oyun dünyası
// opak katmanın altında durur). Sabit havuz: karede bellek ayrılmaz.
// ==========================================

import type { CinemaAmbience } from '../../../shared/lore';

const MAX = 160;

/** Atmosfer başına parçacık sayısı, hız ve renk. */
const LOOK: Record<CinemaAmbience, { count: number; rise: number; drift: number; size: [number, number]; hue: number; sat: number; light: number }> = {
  embers: { count: 70, rise: 26, drift: 14, size: [1.2, 3.2], hue: 30, sat: 100, light: 62 },
  dust: { count: 60, rise: 3, drift: 6, size: [0.8, 2.2], hue: 40, sat: 60, light: 82 },
  orb: { count: 90, rise: 40, drift: 18, size: [1.2, 3.6], hue: 26, sat: 100, light: 60 },
  fire: { count: 150, rise: 70, drift: 30, size: [1.4, 4.2], hue: 14, sat: 100, light: 56 },
  ash: { count: 90, rise: -16, drift: 12, size: [1, 2.8], hue: 200, sat: 10, light: 78 },
  stars: { count: 110, rise: 0, drift: 0, size: [0.6, 2], hue: 48, sat: 70, light: 88 },
};

export class CinemaAmbienceLayer {
  private ctx: CanvasRenderingContext2D;
  private w = 1;
  private h = 1;
  private kind: CinemaAmbience = 'embers';
  private since = 0;
  private last = 0;
  private flashAt = -1e9;
  private color = 'hsl(30, 100%, 62%)';
  private readonly x = new Float32Array(MAX);
  private readonly y = new Float32Array(MAX);
  private readonly vx = new Float32Array(MAX);
  private readonly vy = new Float32Array(MAX);
  private readonly r = new Float32Array(MAX);
  private readonly ph = new Float32Array(MAX);
  private readonly life = new Float32Array(MAX);

  constructor(private canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2d context');
    this.ctx = ctx;
  }

  resize(w: number, h: number): void {
    this.w = Math.max(1, w);
    this.h = Math.max(1, h);
    this.canvas.width = this.w;
    this.canvas.height = this.h;
    this.seedAll();
  }

  set(kind: CinemaAmbience, now: number): void {
    if (kind === this.kind && this.since > 0) return;
    this.kind = kind;
    this.since = now;
    const L = LOOK[kind];
    this.color = `hsl(${L.hue}, ${L.sat}%, ${L.light}%)`;
    this.seedAll();
  }

  /** Bir satırın parlaması: küre ve ateş bir an şişer. */
  pulse(now: number): void { this.flashAt = now; }

  private seed(i: number, anywhere: boolean): void {
    const L = LOOK[this.kind];
    const s = Math.min(this.w, this.h) / 540;
    this.x[i] = Math.random() * this.w;
    if (this.kind === 'stars') this.y[i] = Math.random() * this.h * 0.62;
    else if (anywhere) this.y[i] = Math.random() * this.h;
    else this.y[i] = L.rise >= 0 ? this.h + 10 : -10;
    if (this.kind === 'orb' && !anywhere) {
      // Korlar kürenin çevresinden kalkar.
      this.x[i] = this.w * 0.5 + (Math.random() - 0.5) * this.w * 0.22;
      this.y[i] = this.h * 0.5 + (Math.random() - 0.5) * this.h * 0.12;
    }
    this.vx[i] = (Math.random() - 0.5) * L.drift * s;
    this.vy[i] = -(L.rise * (0.5 + Math.random())) * s;
    this.r[i] = (L.size[0] + Math.random() * (L.size[1] - L.size[0])) * s;
    this.ph[i] = Math.random() * Math.PI * 2;
    this.life[i] = 0.4 + Math.random() * 0.6;
  }

  private seedAll(): void {
    for (let i = 0; i < MAX; i++) this.seed(i, true);
  }

  render(now: number): void {
    const { ctx, w, h } = this;
    const dt = Math.min(0.05, this.last ? (now - this.last) / 1000 : 0);
    this.last = now;
    ctx.clearRect(0, 0, w, h);
    const L = LOOK[this.kind];
    const t = now / 1000;
    const flash = Math.max(0, 1 - (now - this.flashAt) / 900);

    // Işık kaynakları parçacıkların altında.
    if (this.kind === 'orb' || this.kind === 'fire') {
      const cx = w * 0.5;
      const cy = this.kind === 'orb' ? h * 0.46 : h * 1.02;
      const base = this.kind === 'orb' ? Math.min(w, h) * 0.34 : Math.max(w, h) * 0.6;
      const rad = base * (1 + Math.sin(t * 2.1) * 0.04 + flash * 0.35);
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
      g.addColorStop(0, `rgba(255, 196, 110, ${0.55 + flash * 0.4})`);
      g.addColorStop(0.35, `rgba(255, 110, 40, ${0.22 + flash * 0.2})`);
      g.addColorStop(1, 'rgba(120, 20, 0, 0)');
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      if (this.kind === 'orb') {
        // Çekirdek: titreyen, beyaza yakın sıcak bir kalp.
        const core = Math.min(w, h) * (0.07 + Math.sin(t * 5.3) * 0.004 + Math.sin(t * 1.7) * 0.006 + flash * 0.05);
        const c = ctx.createRadialGradient(cx, cy, 0, cx, cy, core);
        c.addColorStop(0, 'rgba(255, 250, 225, 0.95)');
        c.addColorStop(0.45, 'rgba(255, 190, 90, 0.7)');
        c.addColorStop(1, 'rgba(255, 110, 30, 0)');
        ctx.fillStyle = c;
        ctx.fillRect(cx - core, cy - core, core * 2, core * 2);
      }
      ctx.globalCompositeOperation = 'source-over';
    }

    ctx.globalCompositeOperation = this.kind === 'ash' || this.kind === 'dust' ? 'source-over' : 'lighter';
    ctx.fillStyle = this.color;
    for (let i = 0; i < L.count; i++) {
      if (this.kind !== 'stars') {
        this.x[i] += (this.vx[i] + Math.sin(t * 0.8 + this.ph[i]) * L.drift * 0.4) * dt;
        this.y[i] += this.vy[i] * dt;
        if (this.y[i] < -12 || this.y[i] > h + 12 || this.x[i] < -12 || this.x[i] > w + 12) this.seed(i, false);
      }
      const tw = this.kind === 'stars'
        ? 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * (1.2 + this.life[i] * 2) + this.ph[i]))
        : 0.5 + 0.5 * Math.sin(t * 3 + this.ph[i]);
      ctx.globalAlpha = this.life[i] * tw * (this.kind === 'dust' ? 0.45 : 0.9);
      ctx.beginPath();
      ctx.arc(this.x[i], this.y[i], this.r[i], 0, Math.PI * 2);
      ctx.fill();
      if (this.kind === 'stars' && this.r[i] > 1.5 * (Math.min(w, h) / 540)) {
        // Büyük yıldızlara ince bir haç ışıltısı.
        ctx.fillRect(this.x[i] - this.r[i] * 3, this.y[i] - 0.5, this.r[i] * 6, 1);
        ctx.fillRect(this.x[i] - 0.5, this.y[i] - this.r[i] * 3, 1, this.r[i] * 6);
      }
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }
}
