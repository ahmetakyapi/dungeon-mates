// ==========================================
// Dungeon Mates — ara sahne atmosferi
//
// Boyama arka planın ve karakterlerin üstünde ince bir tuval: uçuşan korlar,
// ışıkta asılı toz, düşen kül, titreyen yıldızlar, ritüel küresinin nabzı ve
// felaket gecesinin ateşi. Satır vuruşları da burada çizilir: bir karakterin
// üstünde yükselen alev (`burn`) ve ekranın dibinden kalkan kor fırtınası
// (`storm`). Film açıkken kendi rAF'ıyla çizilir (oyun dünyası opak katmanın
// altında durur). Sabit havuzlar ve önceden pişmiş ışık lekeleri: karede
// bellek ayrılmaz, gradyan kurulmaz.
// ==========================================

import type { CinemaAmbience } from '../../../shared/lore';

const MAX = 160;
/** Alev, kıvılcım ve duman parçacıkları (dolunca en eskisi ezilir). */
const FX = 420;
/** Aynı anda yanan alev / kor kaynağı. */
const EMIT = 6;
/** Pişmiş lekenin kenarı (px). */
const SPRITE = 64;

/** Atmosfer başına parçacık sayısı, hız ve renk. */
const LOOK: Record<CinemaAmbience, { count: number; rise: number; drift: number; size: [number, number]; hue: number; sat: number; light: number }> = {
  embers: { count: 70, rise: 26, drift: 14, size: [1.2, 3.2], hue: 30, sat: 100, light: 62 },
  dust: { count: 60, rise: 3, drift: 6, size: [0.8, 2.2], hue: 40, sat: 60, light: 82 },
  orb: { count: 90, rise: 40, drift: 18, size: [1.2, 3.6], hue: 26, sat: 100, light: 60 },
  fire: { count: 150, rise: 70, drift: 30, size: [1.4, 4.2], hue: 14, sat: 100, light: 56 },
  ash: { count: 90, rise: -16, drift: 12, size: [1, 2.8], hue: 200, sat: 10, light: 78 },
  stars: { count: 110, rise: 0, drift: 0, size: [0.6, 2], hue: 48, sat: 70, light: 88 },
};

/** Alevin yaşam evresine göre leke: akkor → sarı → turuncu → kızıl. */
const FLAME_STOPS: ReadonlyArray<readonly [string, string, string]> = [
  ['rgba(255, 252, 230, 1)', 'rgba(255, 214, 120, 0.65)', 'rgba(255, 150, 40, 0)'],
  ['rgba(255, 226, 130, 1)', 'rgba(255, 160, 50, 0.55)', 'rgba(230, 80, 10, 0)'],
  ['rgba(255, 150, 50, 0.95)', 'rgba(225, 70, 15, 0.45)', 'rgba(140, 20, 0, 0)'],
  ['rgba(190, 45, 12, 0.85)', 'rgba(110, 15, 4, 0.35)', 'rgba(40, 0, 0, 0)'],
];
const KIND_FLAME = 0;
const KIND_SPARK = 1;
const KIND_SMOKE = 2;

function bake(stops: readonly [string, string, string]): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = SPRITE;
  c.height = SPRITE;
  const g = c.getContext('2d');
  if (g) {
    const h = SPRITE / 2;
    const grad = g.createRadialGradient(h, h, 0, h, h, h);
    grad.addColorStop(0, stops[0]);
    grad.addColorStop(0.42, stops[1]);
    grad.addColorStop(1, stops[2]);
    g.fillStyle = grad;
    g.fillRect(0, 0, SPRITE, SPRITE);
  }
  return c;
}

export class CinemaAmbienceLayer {
  private ctx: CanvasRenderingContext2D;
  private w = 1;
  private h = 1;
  private kind: CinemaAmbience = 'embers';
  private since = 0;
  private last = 0;
  private flashAt = -1e9;
  private reduced = false;
  private color = 'hsl(30, 100%, 62%)';
  private readonly x = new Float32Array(MAX);
  private readonly y = new Float32Array(MAX);
  private readonly vx = new Float32Array(MAX);
  private readonly vy = new Float32Array(MAX);
  private readonly r = new Float32Array(MAX);
  private readonly ph = new Float32Array(MAX);
  private readonly life = new Float32Array(MAX);

  // Vuruş parçacıkları (alev / kıvılcım / duman).
  private readonly fx = new Float32Array(FX);
  private readonly fy = new Float32Array(FX);
  private readonly fvx = new Float32Array(FX);
  private readonly fvy = new Float32Array(FX);
  private readonly fsize = new Float32Array(FX);
  private readonly flife = new Float32Array(FX);
  private readonly fmax = new Float32Array(FX);
  private readonly fph = new Float32Array(FX);
  private readonly fkind = new Uint8Array(FX);
  private fNext = 0;
  private fLive = 0;

  // Kaynaklar: alev (0) bir karakterin boyunda, kor fırtınası (1) ekranın dibinde.
  private readonly ex = new Float32Array(EMIT);
  private readonly ey = new Float32Array(EMIT);
  private readonly ew = new Float32Array(EMIT);
  private readonly eh = new Float32Array(EMIT);
  private readonly eStart = new Float64Array(EMIT);
  private readonly eEnd = new Float64Array(EMIT);
  private readonly eAcc = new Float32Array(EMIT);
  // [film-push] Kamera yaklaşırken alev karakterle birlikte kayar: taban konum/boy ve yaklaşma.
  private readonly bx = new Float32Array(EMIT);
  private readonly by = new Float32Array(EMIT);
  private readonly bw = new Float32Array(EMIT);
  private readonly bh = new Float32Array(EMIT);
  private readonly zx = new Float32Array(EMIT);
  private readonly zy = new Float32Array(EMIT);
  private readonly zs = new Float32Array(EMIT);
  private readonly zMs = new Float32Array(EMIT);
  private readonly eKind = new Uint8Array(EMIT);
  private eNext = 0;

  private readonly flames: HTMLCanvasElement[];
  private readonly glow: HTMLCanvasElement;
  private readonly smoke: HTMLCanvasElement;

  /** Vuruş tuvali: karakterlerin önünde (atmosfer tuvali bazen arkalarında). */
  private fxCtx: CanvasRenderingContext2D;
  private fxDirty = false;

  constructor(private canvas: HTMLCanvasElement, private fxCanvas: HTMLCanvasElement = canvas) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2d context');
    this.ctx = ctx;
    const fxCtx = fxCanvas === canvas ? ctx : fxCanvas.getContext('2d');
    if (!fxCtx) throw new Error('2d context');
    this.fxCtx = fxCtx;
    this.flames = FLAME_STOPS.map(bake);
    this.glow = bake(['rgba(255, 196, 110, 1)', 'rgba(255, 110, 40, 0.4)', 'rgba(120, 20, 0, 0)']);
    this.smoke = bake(['rgba(30, 22, 20, 0.55)', 'rgba(20, 14, 12, 0.25)', 'rgba(0, 0, 0, 0)']);
    for (let i = 0; i < EMIT; i++) this.eEnd[i] = -1;
  }

  resize(w: number, h: number): void {
    this.w = Math.max(1, w);
    this.h = Math.max(1, h);
    this.canvas.width = this.w;
    this.canvas.height = this.h;
    if (this.fxCanvas !== this.canvas) {
      this.fxCanvas.width = this.w;
      this.fxCanvas.height = this.h;
    }
    this.seedAll();
    // Kaynakların konumu eski boyuta göreydi.
    for (let i = 0; i < EMIT; i++) this.eEnd[i] = -1;
    this.flife.fill(0);
    this.fLive = 0;
  }

  /** Azaltılmış hareket: alev seyrek ve sakin. */
  setReduced(on: boolean): void { this.reduced = on; }

  set(kind: CinemaAmbience, now: number): void {
    if (kind === this.kind && this.since > 0) return;
    this.kind = kind;
    this.since = now;
    const L = LOOK[kind];
    this.color = `hsl(${L.hue}, ${L.sat}%, ${L.light}%)`;
    this.seedAll();
  }

  /** Bir satırın parlaması: küre, ateş ve alevler bir an şişer. */
  pulse(now: number): void { this.flashAt = now; }

  /**
   * Alev: tuval pikselinde (x, y) tabanında, `w` genişliğinde, `h` boyunda
   * (bir karakterin gövdesi) yükselir; `quench` ya da süre dolunca söner.
   */
  burn(x: number, y: number, w: number, h: number, now: number, ms = 60000): void {
    this.emitter(0, x, y, w, h, now, ms);
  }

  /**
   * [film-push] Son yakılan alev, sahne (ox, oy) çevresinde `pushMs` boyunca `scale` kat
   * yaklaşırken karakterle birlikte kayar ve büyür (kameranın ease-out eğrisiyle).
   */
  pushLast(ox: number, oy: number, scale: number, pushMs: number): void {
    const i = (this.eNext + EMIT - 1) % EMIT;
    this.zx[i] = ox; this.zy[i] = oy; this.zs[i] = scale; this.zMs[i] = pushMs;
  }

  /** Kor fırtınası: ekranın dibinden (`y`) bütün genişlikte kıvılcım. */
  storm(y: number, now: number, ms = 3200): void {
    this.emitter(1, this.w * 0.5, y, this.w, this.h * 0.5, now, ms);
  }

  /** Yanan her şey yavaşça söner (satır ya da plan değişti). */
  quench(now: number): void {
    for (let i = 0; i < EMIT; i++) if (this.eEnd[i] > now + 700) this.eEnd[i] = now + 700;
  }

  private emitter(kind: number, x: number, y: number, w: number, h: number, now: number, ms: number): void {
    const i = this.eNext;
    this.eNext = (i + 1) % EMIT;
    this.eKind[i] = kind;
    this.ex[i] = x; this.ey[i] = y; this.ew[i] = Math.max(8, w); this.eh[i] = Math.max(8, h);
    this.bx[i] = x; this.by[i] = y; this.bw[i] = this.ew[i]; this.bh[i] = this.eh[i];
    this.zs[i] = 1; this.zMs[i] = 0;
    this.eStart[i] = now;
    this.eEnd[i] = now + ms;
    this.eAcc[i] = 0;
  }

  private spawn(kind: number, x: number, y: number, vx: number, vy: number, size: number, life: number): void {
    const i = this.fNext;
    this.fNext = (i + 1) % FX;
    this.fkind[i] = kind;
    this.fx[i] = x; this.fy[i] = y; this.fvx[i] = vx; this.fvy[i] = vy;
    this.fsize[i] = size; this.flife[i] = life; this.fmax[i] = life;
    this.fph[i] = Math.random() * Math.PI * 2;
  }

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

  /** Kaynakları besle: kare süresine göre yeni alev, kıvılcım ve duman. */
  private feed(now: number, dt: number, s: number): number {
    let any = 0;
    const calm = this.reduced ? 0.45 : 1;
    for (let e = 0; e < EMIT; e++) {
      const end = this.eEnd[e];
      if (end < now) continue;
      const age = now - this.eStart[e];
      const k = Math.min(1, age / 260) * Math.min(1, (end - now) / 900);
      if (k <= 0) continue;
      any = Math.max(any, k);
      if (this.zMs[e] > 0) {
        const u = Math.min(1, age / this.zMs[e]);
        const sc = 1 + (this.zs[e] - 1) * (1 - Math.pow(1 - u, 5));
        this.ex[e] = this.zx[e] + (this.bx[e] - this.zx[e]) * sc;
        this.ey[e] = this.zy[e] + (this.by[e] - this.zy[e]) * sc;
        this.ew[e] = this.bw[e] * sc;
        this.eh[e] = this.bh[e] * sc;
      }
      const x0 = this.ex[e]; const y0 = this.ey[e]; const ew = this.ew[e]; const eh = this.eh[e];
      if (this.eKind[e] === 0) {
        // Gövde boyunca alev: tabanda yoğun, yukarı doğru seyrek.
        // Geniş kaynak (sahnenin dibi) daha çok ama küçük alev dili: dil boyu bir karakterin alevini geçmez.
        const tongue = Math.min(ew, 0.36 * Math.min(this.w, this.h));
        const rate = Math.min(300, Math.max(90, 200 * ew / (0.22 * Math.min(this.w, this.h)))) * k * calm;
        this.eAcc[e] += rate * dt;
        while (this.eAcc[e] >= 1) {
          this.eAcc[e] -= 1;
          const roll = Math.random();
          const spread = (Math.random() + Math.random() - 1) * ew * 0.5;
          const up = Math.pow(Math.random(), 1.25) * eh * 0.72;
          if (roll < 0.16) {
            this.spawn(KIND_SPARK, x0 + spread, y0 - up - eh * 0.1, (Math.random() - 0.5) * 50 * s, -(130 + Math.random() * 170) * s * calm, (1.3 + Math.random() * 1.6) * s, 0.8 + Math.random() * 0.9);
          } else if (roll < 0.23) {
            this.spawn(KIND_SMOKE, x0 + spread * 0.6, y0 - eh * (0.8 + Math.random() * 0.2), (Math.random() - 0.5) * 14 * s, -(26 + Math.random() * 24) * s, ew * (0.16 + Math.random() * 0.12), 1.4 + Math.random() * 1.1);
          } else {
            const size = tongue * (0.13 + Math.random() * 0.14) * (1 - up / eh * 0.8);
            this.spawn(KIND_FLAME, x0 + spread, y0 - up, (Math.random() - 0.5) * 18 * s, -(70 + Math.random() * 90) * s * (this.reduced ? 0.7 : 1), size, 0.45 + Math.random() * 0.5);
          }
        }
      } else {
        // Kor fırtınası: ekran genişliğinde, dipten yükselen iri kıvılcımlar.
        this.eAcc[e] += 150 * k * calm * dt;
        while (this.eAcc[e] >= 1) {
          this.eAcc[e] -= 1;
          this.spawn(KIND_SPARK, Math.random() * this.w, y0 + Math.random() * 12 * s, (Math.random() - 0.5) * 70 * s, -(90 + Math.random() * 190) * s * calm, (1.6 + Math.random() * 2.4) * s, 1.4 + Math.random() * 1.4);
        }
      }
    }
    return any;
  }

  render(now: number): void {
    const { ctx, w, h } = this;
    const dt = Math.min(0.05, this.last ? (now - this.last) / 1000 : 0);
    this.last = now;
    ctx.clearRect(0, 0, w, h);
    const L = LOOK[this.kind];
    const t = now / 1000;
    const flash = Math.max(0, 1 - (now - this.flashAt) / 900);
    const s = Math.min(w, h) / 540;

    // Işık kaynakları parçacıkların altında (pişmiş leke, gradyan kurulmaz).
    if (this.kind === 'orb' || this.kind === 'fire') {
      const cx = w * 0.5;
      const cy = this.kind === 'orb' ? h * 0.46 : h * 1.02;
      const base = this.kind === 'orb' ? Math.min(w, h) * 0.34 : Math.max(w, h) * 0.6;
      const rad = base * (1 + Math.sin(t * 2.1) * 0.04 + flash * 0.35);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = Math.min(1, 0.6 + flash * 0.4);
      ctx.drawImage(this.glow, cx - rad, cy - rad, rad * 2, rad * 2);
      if (this.kind === 'orb') {
        // Çekirdek: titreyen, beyaza yakın sıcak bir kalp.
        const core = Math.min(w, h) * (0.07 + Math.sin(t * 5.3) * 0.004 + Math.sin(t * 1.7) * 0.006 + flash * 0.05);
        ctx.globalAlpha = 0.95;
        ctx.drawImage(this.flames[0], cx - core, cy - core, core * 2, core * 2);
      }
      ctx.globalAlpha = 1;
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
      if (this.kind === 'stars' && this.r[i] > 1.5 * s) {
        // Büyük yıldızlara ince bir haç ışıltısı.
        ctx.fillRect(this.x[i] - this.r[i] * 3, this.y[i] - 0.5, this.r[i] * 6, 1);
        ctx.fillRect(this.x[i] - 0.5, this.y[i] - this.r[i] * 3, 1, this.r[i] * 6);
      }
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    this.renderFx(now, dt, t, flash, s);
  }

  private renderFx(now: number, dt: number, t: number, flash: number, s: number): void {
    const burning = this.feed(now, dt, s);
    if (burning <= 0 && this.fLive === 0 && !this.fxDirty) return;
    const ctx = this.fxCtx;
    if (this.fxCanvas !== this.canvas) ctx.clearRect(0, 0, this.w, this.h);
    this.fxDirty = burning > 0 || this.fLive > 0;

    // Kaynağın sıcak halesi: alevin arkasında titreyen ışık.
    ctx.globalCompositeOperation = 'lighter';
    for (let e = 0; e < EMIT; e++) {
      const end = this.eEnd[e];
      if (end < now) continue;
      const k = Math.min(1, (now - this.eStart[e]) / 260) * Math.min(1, (end - now) / 900);
      if (k <= 0) continue;
      const flicker = 0.82 + Math.sin(t * 11 + e) * 0.08 + Math.sin(t * 23.7 + e * 2) * 0.06;
      const isFlame = this.eKind[e] === 0;
      const rx = (isFlame ? Math.min(this.ew[e] * 1.5, this.w * 0.42) : this.w * 0.6) * (1 + flash * 0.3);
      const ry = isFlame ? this.eh[e] * 0.85 : this.h * 0.28;
      const cy = isFlame ? this.ey[e] - this.eh[e] * 0.35 : this.ey[e];
      ctx.globalAlpha = Math.min(1, k * flicker * (isFlame ? 0.55 : 0.4) + flash * 0.2);
      ctx.drawImage(this.glow, this.ex[e] - rx, cy - ry, rx * 2, ry * 2);
    }

    // Duman alevin altında, normal karışımla.
    ctx.globalCompositeOperation = 'source-over';
    let live = 0;
    for (let i = 0; i < FX; i++) {
      if (this.flife[i] <= 0 || this.fkind[i] !== KIND_SMOKE) continue;
      this.flife[i] -= dt;
      if (this.flife[i] <= 0) continue;
      live++;
      const k = 1 - this.flife[i] / this.fmax[i];
      this.fx[i] += (this.fvx[i] + Math.sin(t * 1.3 + this.fph[i]) * 10 * s) * dt;
      this.fy[i] += this.fvy[i] * dt;
      const sz = this.fsize[i] * (1 + k * 1.6);
      ctx.globalAlpha = Math.sin(k * Math.PI) * 0.14;
      ctx.drawImage(this.smoke, this.fx[i] - sz, this.fy[i] - sz, sz * 2, sz * 2);
    }

    // Alev dilleri ve kıvılcımlar: ışık toplanır.
    ctx.globalCompositeOperation = 'lighter';
    const sway = this.reduced ? 5 : 16;
    for (let i = 0; i < FX; i++) {
      const kind = this.fkind[i];
      if (this.flife[i] <= 0 || kind === KIND_SMOKE) continue;
      this.flife[i] -= dt;
      if (this.flife[i] <= 0) continue;
      live++;
      const k = 1 - this.flife[i] / this.fmax[i];
      if (kind === KIND_FLAME) {
        this.fx[i] += (this.fvx[i] + Math.sin(t * 7 + this.fph[i]) * sway * s) * dt;
        this.fvy[i] -= 40 * s * dt; // sıcak hava yukarı çeker
        this.fy[i] += this.fvy[i] * dt;
        const grow = k < 0.12 ? 0.45 + (k / 0.12) * 0.55 : 1;
        const sz = this.fsize[i] * grow * (1 - k * 0.7) * (1 + flash * 0.25);
        const sprite = this.flames[k < 0.18 ? 0 : k < 0.42 ? 1 : k < 0.72 ? 2 : 3];
        ctx.globalAlpha = Math.min(1, Math.pow(1 - k, 0.7) * 0.9);
        ctx.drawImage(sprite, this.fx[i] - sz, this.fy[i] - sz * 1.45, sz * 2, sz * 2.7);
      } else {
        this.fx[i] += (this.fvx[i] + Math.sin(t * 3.2 + this.fph[i]) * 34 * s) * dt;
        this.fvy[i] *= 1 - 0.35 * dt;
        this.fy[i] += this.fvy[i] * dt;
        const sz = this.fsize[i] * (1.6 - k);
        ctx.globalAlpha = (1 - k) * (0.65 + 0.35 * Math.sin(t * 18 + this.fph[i]));
        ctx.drawImage(this.flames[k < 0.5 ? 0 : 1], this.fx[i] - sz * 2, this.fy[i] - sz * 2, sz * 4, sz * 4);
      }
    }
    this.fLive = live;
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }
}
