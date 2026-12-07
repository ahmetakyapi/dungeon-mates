// ==========================================
// Dungeon Mates — önsöz filmi çizeri
//
// Altı plan (shared/lore.ts → PROLOGUE_SCENES), tam ekran ve katmanlı:
// her planın durağan katmanları (gökyüzü, şehir silüeti, salon) plan
// açılırken bir kez ekran dışı tuvallere pişer; her kare yalnız kamera
// (yavaş yaklaşma / kayma), ışık nabzı, alevler ve sabit havuzlu kıvılcımlar
// çizilir. Sahne 1600×900 sanal birimdir, tuvali "kaplayacak" biçimde
// ölçeklenir (kenarlar letterbox'ın altında kalır).
//
// Bu bir oyun karesi değildir: önsöz açıkken oyun dünyası çizilmez
// (GameClient overlay). Yine de kare içinde nesne üretilmez; degradeler
// plan açılırken hazırlanır.
// ==========================================

import { HERO_ACTION, drawHero, heroIdlePhase, setHeroDensity } from '@/game/renderer/HeroSprites';
import type { PlayerClass, PrologueSceneId } from '../../../shared/types';

export const STAGE_W = 1600;
export const STAGE_H = 900;

/** Film sayıları: kamera, ışık, kıvılcım. */
const FILM = {
  embers: 160,
  ash: 120,
  stars: 220,
  /** Plan başına kameranın yaklaşma payı (1 → 1 + push), süre boyunca. */
  push: { darkness: 0.1, king: 0.16, ritual: 0.12, catastrophe: 0.08, corruption: 0.1, present: 0.12 },
  /** Bir planın kameranın tam yol aldığı süre (sn). */
  shotSec: { darkness: 9, king: 11, ritual: 9, catastrophe: 9, corruption: 10, present: 12 },
} as const;

type Shot = PrologueSceneId;
type Ctx = CanvasRenderingContext2D;

const PARTY: readonly PlayerClass[] = ['warrior', 'healer', 'archer', 'mage', 'rogue', 'alchemist'];

// Sabit, tohumlu rastgele: her açılışta aynı film.
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function layer(w = STAGE_W, h = STAGE_H): { c: HTMLCanvasElement; g: Ctx } | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  return g ? { c, g } : null;
}

const ease = (u: number) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
const clamp01 = (u: number) => (u < 0 ? 0 : u > 1 ? 1 : u);

/** Baked radial glow sprite (white core → transparent), tinted by drawing with a colour layer. */
function glowSprite(color: string, size = 256): HTMLCanvasElement | null {
  const l = layer(size, size);
  if (!l) return null;
  const r = size / 2;
  const gr = l.g.createRadialGradient(r, r, 0, r, r, r);
  gr.addColorStop(0, color);
  gr.addColorStop(0.35, color.replace(/[\d.]+\)$/, '0.45)'));
  gr.addColorStop(1, color.replace(/[\d.]+\)$/, '0)'));
  l.g.fillStyle = gr;
  l.g.fillRect(0, 0, size, size);
  return l.c;
}

export class PrologueFilm {
  private readonly ctx: Ctx;
  private shot: Shot = 'darkness';
  private shotT0 = 0;
  private beat = 0;
  private beatT = 0;
  private reduced = false;
  // Baked layers of the current shot.
  private back: HTMLCanvasElement | null = null;
  private mid: HTMLCanvasElement | null = null;
  private front: HTMLCanvasElement | null = null;
  private readonly glowFire = glowSprite('rgba(255,170,70,1)');
  private readonly glowRed = glowSprite('rgba(255,70,40,1)');
  private readonly glowGold = glowSprite('rgba(255,215,130,1)');
  private readonly glowCool = glowSprite('rgba(170,200,255,1)');
  // Particle pools (fixed size): embers rise, ash falls.
  private readonly px = new Float32Array(FILM.embers);
  private readonly py = new Float32Array(FILM.embers);
  private readonly pv = new Float32Array(FILM.embers);
  private readonly pl = new Float32Array(FILM.embers);
  private readonly ax = new Float32Array(FILM.ash);
  private readonly ay = new Float32Array(FILM.ash);
  private readonly av = new Float32Array(FILM.ash);
  private readonly sx = new Float32Array(FILM.stars);
  private readonly sy = new Float32Array(FILM.stars);
  private readonly ss = new Float32Array(FILM.stars);
  // Fire veins (catastrophe): polylines from the core outwards.
  private readonly veinN = 14;
  private readonly veinPts = 9;
  private readonly vx = new Float32Array(14 * 9);
  private readonly vy = new Float32Array(14 * 9);
  private lastNow = 0;
  private shake = 0;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const g = canvas.getContext('2d');
    if (!g) throw new Error('2d context');
    this.ctx = g;
    this.reduced = typeof window !== 'undefined' && (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
    const r = rng(7);
    for (let i = 0; i < FILM.embers; i++) this.spawnEmber(i, r() * STAGE_H, r);
    for (let i = 0; i < FILM.ash; i++) { this.ax[i] = r() * STAGE_W; this.ay[i] = r() * STAGE_H; this.av[i] = 14 + r() * 26; }
    for (let i = 0; i < FILM.stars; i++) { this.sx[i] = r() * STAGE_W; this.sy[i] = r() * STAGE_H * 0.62; this.ss[i] = r(); }
    const vr = rng(23);
    for (let v = 0; v < this.veinN; v++) {
      let a = (v / this.veinN) * Math.PI * 2 + vr() * 0.3;
      let x = 800, y = 610;
      for (let k = 0; k < this.veinPts; k++) {
        this.vx[v * this.veinPts + k] = x;
        this.vy[v * this.veinPts + k] = y;
        a += (vr() - 0.5) * 0.9;
        const step = 60 + vr() * 50;
        x += Math.cos(a) * step;
        y += Math.sin(a) * step * 0.42;
      }
    }
  }

  private spawnEmber(i: number, y: number, r: () => number = Math.random): void {
    this.px[i] = r() * STAGE_W;
    this.py[i] = y;
    this.pv[i] = 18 + r() * 46;
    this.pl[i] = 0.4 + r() * 0.6;
  }

  setShot(shot: Shot, now: number): void {
    if (shot === this.shot && this.back) return;
    this.shot = shot;
    this.shotT0 = now;
    this.beat = 0;
    this.beatT = now;
    this.bake(shot);
  }

  setBeat(beat: number, now: number): void {
    if (beat === this.beat) return;
    this.beat = beat;
    this.beatT = now;
    if (this.shot === 'ritual' && beat === 2) this.shake = 1;
    if (this.shot === 'catastrophe' && beat >= 3) this.shake = 1.4;
  }

  /** Canvas size changed (CSS px × dpr). */
  resize(w: number, h: number): void {
    if (this.canvas.width !== w) this.canvas.width = w;
    if (this.canvas.height !== h) this.canvas.height = h;
  }

  // ---------------------------------------------------------------- baking

  private bake(shot: Shot): void {
    this.back = this.mid = this.front = null;
    switch (shot) {
      case 'darkness': this.bakeDarkness(); break;
      case 'king': this.bakeKing(); break;
      case 'ritual': this.bakeRitual(); break;
      case 'catastrophe': this.bakeCatastrophe(); break;
      case 'corruption': this.bakeCorruption(); break;
      case 'present': this.bakePresent(); break;
    }
  }

  private skyGradient(g: Ctx, top: string, mid: string, bottom: string): void {
    const gr = g.createLinearGradient(0, 0, 0, STAGE_H);
    gr.addColorStop(0, top);
    gr.addColorStop(0.55, mid);
    gr.addColorStop(1, bottom);
    g.fillStyle = gr;
    g.fillRect(0, 0, STAGE_W, STAGE_H);
  }

  /** Jagged cavern ceiling with stalactites. */
  private ceiling(g: Ctx, color: string, seed: number, depth: number): void {
    const r = rng(seed);
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(-20, -20);
    let x = -20;
    while (x < STAGE_W + 40) {
      const w = 30 + r() * 70;
      const h = depth * (0.3 + r() * 0.7);
      g.lineTo(x + w * 0.5, h + (r() < 0.25 ? depth * 0.9 : 0));
      g.lineTo(x + w, depth * 0.25 * r());
      x += w;
    }
    g.lineTo(STAGE_W + 40, -20);
    g.closePath();
    g.fill();
  }

  /** A skyline of towers and domes, baseline y, with lit windows. */
  private city(g: Ctx, y: number, scale: number, color: string, windows: string | null, seed: number, x0 = 0, x1 = STAGE_W): void {
    const r = rng(seed);
    let x = x0;
    g.fillStyle = color;
    const winX: number[] = [];
    const winY: number[] = [];
    while (x < x1) {
      const w = (40 + r() * 70) * scale;
      const h = (60 + r() * 180) * scale * (1 - Math.abs((x - STAGE_W / 2) / STAGE_W) * 0.6);
      g.fillRect(x, y - h, w, h + 400);
      const roof = r();
      g.beginPath();
      if (roof < 0.35) { // spire
        g.moveTo(x + w * 0.2, y - h); g.lineTo(x + w * 0.5, y - h - 60 * scale); g.lineTo(x + w * 0.8, y - h);
      } else if (roof < 0.65) { // dome
        g.arc(x + w / 2, y - h, w * 0.42, Math.PI, 0);
      } else { // battlements
        for (let k = 0; k < 4; k++) g.rect(x + k * w / 4, y - h - 10 * scale, w / 8, 10 * scale);
      }
      g.fill();
      if (windows) {
        for (let k = 0; k < 6; k++) if (r() < 0.45) { winX.push(x + 6 * scale + r() * (w - 14 * scale)); winY.push(y - h + 16 * scale + r() * (h - 24 * scale)); }
      }
      x += w + r() * 10 * scale;
    }
    if (windows) {
      g.fillStyle = windows;
      for (let i = 0; i < winX.length; i++) g.fillRect(winX[i], winY[i], 4 * scale, 6 * scale);
      g.fillStyle = color;
    }
  }

  private bakeDarkness(): void {
    const b = layer(); const m = layer();
    if (!b || !m) return;
    this.skyGradient(b.g, '#040308', '#0c070c', '#1b0d08');
    this.ceiling(b.g, '#08060b', 3, 150);
    // Far city, cold and dim.
    this.city(b.g, 640, 0.8, '#0f0b12', 'rgba(255,170,90,0.35)', 11, 160, 1440);
    // Near cliffs.
    this.ceiling(m.g, '#030205', 5, 70);
    m.g.fillStyle = '#050307';
    m.g.beginPath();
    m.g.moveTo(0, STAGE_H); m.g.lineTo(0, 700); m.g.quadraticCurveTo(300, 640, 520, 720); m.g.lineTo(560, STAGE_H); m.g.closePath(); m.g.fill();
    m.g.beginPath();
    m.g.moveTo(STAGE_W, STAGE_H); m.g.lineTo(STAGE_W, 680); m.g.quadraticCurveTo(1300, 650, 1080, 730); m.g.lineTo(1040, STAGE_H); m.g.closePath(); m.g.fill();
    this.back = b.c; this.mid = m.c;
  }

  private bakeKing(): void {
    const b = layer(); const f = layer();
    if (!b || !f) return;
    const g = b.g;
    this.skyGradient(g, '#0a0710', '#120b14', '#1a1012');
    // Back wall + arched window.
    g.fillStyle = '#150e16';
    g.fillRect(420, 120, 760, 520);
    g.fillStyle = '#1e1420';
    g.beginPath(); g.moveTo(700, 420); g.lineTo(700, 220); g.arc(800, 220, 100, Math.PI, 0); g.lineTo(900, 420); g.closePath(); g.fill();
    g.strokeStyle = '#2a1c26'; g.lineWidth = 6; g.stroke();
    // Floor in perspective.
    const fl = g.createLinearGradient(0, 600, 0, STAGE_H);
    fl.addColorStop(0, '#1a1016'); fl.addColorStop(1, '#0b070a');
    g.fillStyle = fl;
    g.beginPath(); g.moveTo(420, 600); g.lineTo(1180, 600); g.lineTo(STAGE_W + 200, STAGE_H); g.lineTo(-200, STAGE_H); g.closePath(); g.fill();
    // Carpet.
    g.fillStyle = '#4a0f1a';
    g.beginPath(); g.moveTo(760, 600); g.lineTo(840, 600); g.lineTo(1000, STAGE_H); g.lineTo(600, STAGE_H); g.closePath(); g.fill();
    g.fillStyle = 'rgba(214,160,72,0.5)';
    g.fillRect(758, 600, 4, 2);
    // Pillars receding (pairs), with red banners.
    for (let k = 4; k >= 0; k--) {
      const s = 0.45 + k * 0.17;
      const off = 260 + k * 120;
      const top = 600 - 470 * s, w = 46 * s;
      for (const side of [-1, 1]) {
        const x = 800 + side * off - w / 2;
        g.fillStyle = k > 2 ? '#0b080d' : '#120c12';
        g.fillRect(x, top, w, 600 - top + k * 62);
        g.fillStyle = 'rgba(255,190,110,0.06)';
        g.fillRect(x + (side < 0 ? w - 4 * s : 0), top, 4 * s, 600 - top + k * 62);
        g.fillStyle = '#6a1424';
        g.beginPath(); g.moveTo(x - 6 * s, top + 40 * s); g.lineTo(x + w + 6 * s, top + 40 * s); g.lineTo(x + w + 6 * s, top + 200 * s); g.lineTo(x + w / 2, top + 230 * s); g.lineTo(x - 6 * s, top + 200 * s); g.closePath(); g.fill();
        g.fillStyle = 'rgba(214,160,72,0.6)';
        g.beginPath(); g.arc(x + w / 2, top + 110 * s, 10 * s, 0, Math.PI * 2); g.fill();
      }
    }
    // Throne steps + throne.
    g.fillStyle = '#20151c';
    for (let k = 0; k < 4; k++) g.fillRect(690 - k * 20, 560 + k * 12, 220 + k * 40, 12);
    g.fillStyle = '#2b1a14';
    g.beginPath(); g.moveTo(730, 560); g.lineTo(730, 360); g.lineTo(760, 330); g.lineTo(800, 300); g.lineTo(840, 330); g.lineTo(870, 360); g.lineTo(870, 560); g.closePath(); g.fill();
    g.strokeStyle = '#8a6326'; g.lineWidth = 4; g.stroke();
    // Foreground: two silhouettes — Selvira (veil) and a priest (hood).
    const h = f.g;
    h.fillStyle = '#040305';
    this.figure(h, 230, STAGE_H + 10, 2.3, 'veil');
    this.figure(h, 1390, STAGE_H + 10, 2.3, 'hood');
    this.back = b.c; this.front = f.c;
  }

  /** Silhouette figure, feet at (x, y). */
  private figure(g: Ctx, x: number, y: number, s: number, kind: 'veil' | 'hood' | 'crown'): void {
    g.beginPath();
    g.moveTo(x - 46 * s, y);
    g.quadraticCurveTo(x - 40 * s, y - 80 * s, x - 22 * s, y - 120 * s);
    g.lineTo(x + 22 * s, y - 120 * s);
    g.quadraticCurveTo(x + 40 * s, y - 80 * s, x + 46 * s, y);
    g.closePath();
    g.fill();
    g.beginPath(); g.arc(x, y - 138 * s, 18 * s, 0, Math.PI * 2); g.fill();
    if (kind === 'veil') {
      g.beginPath(); g.moveTo(x - 20 * s, y - 150 * s); g.quadraticCurveTo(x - 36 * s, y - 100 * s, x - 30 * s, y - 70 * s); g.lineTo(x + 30 * s, y - 70 * s); g.quadraticCurveTo(x + 36 * s, y - 100 * s, x + 20 * s, y - 150 * s); g.closePath(); g.fill();
      g.beginPath(); g.moveTo(x - 14 * s, y - 154 * s); g.lineTo(x - 8 * s, y - 166 * s); g.lineTo(x, y - 156 * s); g.lineTo(x + 8 * s, y - 166 * s); g.lineTo(x + 14 * s, y - 154 * s); g.closePath(); g.fill();
    } else if (kind === 'hood') {
      g.beginPath(); g.moveTo(x - 24 * s, y - 120 * s); g.quadraticCurveTo(x - 26 * s, y - 168 * s, x, y - 172 * s); g.quadraticCurveTo(x + 26 * s, y - 168 * s, x + 24 * s, y - 120 * s); g.closePath(); g.fill();
    }
  }

  private bakeRitual(): void {
    const b = layer(); const f = layer();
    if (!b || !f) return;
    const g = b.g;
    const gr = g.createRadialGradient(800, 400, 40, 800, 450, 900);
    gr.addColorStop(0, '#2a1508'); gr.addColorStop(0.45, '#120a0a'); gr.addColorStop(1, '#040305');
    g.fillStyle = gr; g.fillRect(0, 0, STAGE_W, STAGE_H);
    // Ring of the chamber: concentric arcs of stone.
    g.strokeStyle = 'rgba(120,70,40,0.25)';
    for (let k = 0; k < 5; k++) { g.lineWidth = 10 - k; g.beginPath(); g.ellipse(800, 420, 320 + k * 110, 210 + k * 70, 0, 0, Math.PI * 2); g.stroke(); }
    // Runes on the floor ring.
    g.fillStyle = 'rgba(255,170,80,0.18)';
    const r = rng(41);
    for (let k = 0; k < 28; k++) { const a = (k / 28) * Math.PI * 2; g.fillRect(800 + Math.cos(a) * 520 - 6, 640 + Math.sin(a) * 90 - 3, 8 + r() * 10, 4); }
    // Foreground: the king from behind, arm raised toward the fire, set
    // against the orb's lower glow so his silhouette reads; a warm rim outlines him.
    const h = f.g;
    const king = new Path2D();
    king.moveTo(560, STAGE_H + 20); king.quadraticCurveTo(570, 720, 650, 640); king.lineTo(830, 640); king.quadraticCurveTo(910, 720, 920, STAGE_H + 20); king.closePath();
    king.moveTo(792, 600); king.arc(740, 600, 52, 0, Math.PI * 2);
    king.moveTo(692, 572); king.lineTo(700, 524); king.lineTo(720, 556); king.lineTo(740, 512); king.lineTo(760, 556); king.lineTo(780, 524); king.lineTo(788, 572); king.closePath();
    h.fillStyle = '#060304';
    h.fill(king);
    h.strokeStyle = 'rgba(255,160,70,0.55)';
    h.lineWidth = 4;
    h.stroke(king);
    // Raised arm.
    h.lineCap = 'round';
    h.strokeStyle = 'rgba(255,160,70,0.55)'; h.lineWidth = 46;
    h.beginPath(); h.moveTo(820, 680); h.quadraticCurveTo(840, 580, 800, 470); h.stroke();
    h.strokeStyle = '#060304'; h.lineWidth = 38;
    h.beginPath(); h.moveTo(820, 680); h.quadraticCurveTo(840, 580, 800, 470); h.stroke();
    this.back = b.c; this.front = f.c;
  }

  private bakeCatastrophe(): void {
    const b = layer(); const m = layer();
    if (!b || !m) return;
    this.skyGradient(b.g, '#0c0405', '#200708', '#300b08');
    this.city(b.g, 560, 0.7, '#120607', null, 51, 0, STAGE_W);
    // Near rooftops (dark), several rows.
    this.city(m.g, 700, 1.1, '#0a0405', null, 52, -40, STAGE_W + 40);
    this.city(m.g, 860, 1.6, '#060203', null, 53, -60, STAGE_W + 60);
    this.back = b.c; this.mid = m.c;
  }

  private bakeCorruption(): void {
    const b = layer(); const f = layer();
    if (!b || !f) return;
    this.skyGradient(b.g, '#2a2224', '#3b2a28', '#1a1213');
    const g = b.g;
    // Cliff with seven gates.
    g.fillStyle = '#140d0e';
    g.beginPath(); g.moveTo(0, 520); g.quadraticCurveTo(800, 440, STAGE_W, 520); g.lineTo(STAGE_W, STAGE_H); g.lineTo(0, STAGE_H); g.closePath(); g.fill();
    for (let k = 0; k < 7; k++) {
      const x = 200 + k * 200, y = 560 - Math.sin((k / 6) * Math.PI) * 50;
      g.fillStyle = '#0a0607';
      g.beginPath(); g.moveTo(x - 46, y + 90); g.lineTo(x - 46, y); g.arc(x, y, 46, Math.PI, 0); g.lineTo(x + 46, y + 90); g.closePath(); g.fill();
      g.strokeStyle = '#3a2a24'; g.lineWidth = 6; g.stroke();
      g.strokeStyle = '#1b1210'; g.lineWidth = 3;
      g.beginPath(); g.moveTo(x, y - 40); g.lineTo(x, y + 90); g.stroke();
    }
    // Throne far back, on a rise.
    g.fillStyle = '#0d0809';
    g.beginPath(); g.moveTo(740, 450); g.lineTo(740, 330); g.lineTo(800, 290); g.lineTo(860, 330); g.lineTo(860, 450); g.closePath(); g.fill();
    // Foreground broken pillars.
    f.g.fillStyle = '#080506';
    f.g.fillRect(40, 420, 90, 600); f.g.fillRect(1470, 380, 100, 640);
    f.g.beginPath(); f.g.moveTo(40, 420); f.g.lineTo(80, 380); f.g.lineTo(130, 430); f.g.closePath(); f.g.fill();
    this.back = b.c; this.front = f.c;
  }

  private bakePresent(): void {
    const b = layer(); const m = layer();
    if (!b || !m) return;
    this.skyGradient(b.g, '#060a1a', '#0e1830', '#1a2238');
    const g = b.g;
    // Moon.
    g.fillStyle = '#e8ecff';
    g.beginPath(); g.arc(1250, 260, 56, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#0e1830';
    g.beginPath(); g.arc(1274, 248, 50, 0, Math.PI * 2); g.fill();
    // Far hills.
    g.fillStyle = '#121a2c';
    g.beginPath(); g.moveTo(0, 600); g.quadraticCurveTo(400, 470, 800, 560); g.quadraticCurveTo(1200, 450, STAGE_W, 580); g.lineTo(STAGE_W, STAGE_H); g.lineTo(0, STAGE_H); g.closePath(); g.fill();
    // Near hill with the gate cut into it.
    const h = m.g;
    h.fillStyle = '#0a0f1c';
    h.beginPath(); h.moveTo(0, 700); h.quadraticCurveTo(500, 520, 800, 520); h.quadraticCurveTo(1100, 520, STAGE_W, 700); h.lineTo(STAGE_W, STAGE_H); h.lineTo(0, STAGE_H); h.closePath(); h.fill();
    // Gate frame.
    h.fillStyle = '#3a3a48';
    h.fillRect(690, 400, 220, 22); h.fillRect(700, 420, 30, 200); h.fillRect(870, 420, 30, 200);
    h.fillStyle = '#2a2a36'; h.fillRect(680, 384, 240, 18);
    // Path.
    h.fillStyle = '#151c2c';
    h.beginPath(); h.moveTo(740, 620); h.lineTo(860, 620); h.lineTo(1040, STAGE_H); h.lineTo(560, STAGE_H); h.closePath(); h.fill();
    this.back = b.c; this.mid = m.c;
  }

  // ---------------------------------------------------------------- frame

  render(now: number): void {
    const ctx = this.ctx;
    const W = this.canvas.width, H = this.canvas.height;
    const dt = this.lastNow ? Math.min(0.05, (now - this.lastNow) / 1000) : 0;
    this.lastNow = now;
    const t = (now - this.shotT0) / 1000;
    const bt = (now - this.beatT) / 1000;
    const shot = this.shot;
    const u = this.reduced ? 0 : ease(clamp01(t / FILM.shotSec[shot]));
    const zoom = 1 + FILM.push[shot] * u;
    // Cover-fit the stage, then the camera.
    const k = Math.max(W / STAGE_W, H / STAGE_H) * zoom;
    let cx = STAGE_W / 2, cy = STAGE_H / 2;
    if (shot === 'darkness') cy += 60 * u;
    else if (shot === 'king') cy -= 30 * u;
    // The path and the party sit above the subtitles: the view looks a little low and keeps sinking.
    else if (shot === 'present') cy += 70 + 50 * u;
    else if (shot === 'corruption') cx += 40 * Math.sin(u * Math.PI);
    this.shake = Math.max(0, this.shake - dt * 1.6);
    const sh = this.reduced ? 0 : this.shake * this.shake * 14;
    const shx = sh ? Math.sin(now * 0.09) * sh : 0, shy = sh ? Math.cos(now * 0.13) * sh : 0;
    const set = (par: number) => {
      // par < 1: far layer moves less (parallax).
      const kk = Math.max(W / STAGE_W, H / STAGE_H) * (1 + (zoom - 1) * par);
      ctx.setTransform(kk, 0, 0, kk, W / 2 - cx * kk + shx, H / 2 - cy * kk + shy);
    };
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);
    void k;

    switch (shot) {
      case 'darkness': this.frameDarkness(set, t, dt); break;
      case 'king': this.frameKing(set, t, bt, dt); break;
      case 'ritual': this.frameRitual(set, t, bt, dt); break;
      case 'catastrophe': this.frameCatastrophe(set, t, bt, dt); break;
      case 'corruption': this.frameCorruption(set, t, dt); break;
      case 'present': this.framePresent(set, t, bt, dt, now); break;
    }

    // Film grain-free vignette.
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }

  private img(c: HTMLCanvasElement | null): void {
    if (c) this.ctx.drawImage(c, 0, 0);
  }

  private glow(s: HTMLCanvasElement | null, x: number, y: number, r: number, a: number): void {
    if (!s || a <= 0) return;
    const ctx = this.ctx;
    ctx.globalAlpha = Math.min(1, a);
    ctx.drawImage(s, x - r, y - r, r * 2, r * 2);
    ctx.globalAlpha = 1;
  }

  private embers(dt: number, color: string, speed: number, xMin = 0, xMax = STAGE_W): void {
    const ctx = this.ctx;
    ctx.fillStyle = color;
    for (let i = 0; i < FILM.embers; i++) {
      if (!this.reduced) {
        this.py[i] -= this.pv[i] * speed * dt;
        this.px[i] += Math.sin(this.py[i] * 0.02 + i) * 12 * dt;
        if (this.py[i] < -10) { this.spawnEmber(i, STAGE_H + 10); }
      }
      const x = this.px[i];
      if (x < xMin || x > xMax) continue;
      ctx.globalAlpha = this.pl[i] * (0.4 + 0.6 * (this.py[i] / STAGE_H));
      const s = 1.5 + this.pl[i] * 2.5;
      ctx.fillRect(x, this.py[i], s, s);
    }
  }

  private ashFall(dt: number, color: string): void {
    const ctx = this.ctx;
    ctx.fillStyle = color;
    for (let i = 0; i < FILM.ash; i++) {
      if (!this.reduced) {
        this.ay[i] += this.av[i] * dt;
        this.ax[i] += Math.sin(this.ay[i] * 0.015 + i) * 18 * dt;
        if (this.ay[i] > STAGE_H + 10) { this.ay[i] = -10; this.ax[i] = Math.random() * STAGE_W; }
      }
      ctx.globalAlpha = 0.25 + (i % 5) * 0.08;
      ctx.fillRect(this.ax[i], this.ay[i], 2 + (i % 3), 2 + (i % 3));
    }
  }

  private flame(x: number, y: number, s: number, t: number, i: number, hot = 1): void {
    const ctx = this.ctx;
    const f = 0.85 + Math.sin(t * 9 + i * 1.7) * 0.1 + Math.sin(t * 23 + i) * 0.05;
    ctx.globalCompositeOperation = 'lighter';
    this.glow(this.glowFire, x, y - 20 * s, 90 * s * f, 0.35 * hot);
    ctx.globalAlpha = 0.95;
    ctx.fillStyle = '#ff7a1a';
    ctx.beginPath();
    ctx.moveTo(x - 14 * s, y);
    ctx.quadraticCurveTo(x - 16 * s, y - 26 * s * f, x + Math.sin(t * 7 + i) * 4 * s, y - 52 * s * f);
    ctx.quadraticCurveTo(x + 16 * s, y - 26 * s * f, x + 14 * s, y);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffd36a';
    ctx.beginPath();
    ctx.moveTo(x - 7 * s, y);
    ctx.quadraticCurveTo(x - 8 * s, y - 14 * s * f, x + Math.sin(t * 9 + i) * 2 * s, y - 30 * s * f);
    ctx.quadraticCurveTo(x + 8 * s, y - 14 * s * f, x + 7 * s, y);
    ctx.closePath();
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }

  private frameDarkness(set: (p: number) => void, t: number, dt: number): void {
    const ctx = this.ctx;
    set(0.5);
    this.img(this.back);
    // The dying sun under the city: a slow, weakening pulse.
    const dying = 1 - clamp01(t / 9) * 0.55;
    const pulse = 0.75 + Math.sin(t * 1.6) * 0.25;
    ctx.globalCompositeOperation = 'lighter';
    this.glow(this.glowFire, 800, 820, 760 * (0.9 + pulse * 0.1), 0.55 * dying * pulse);
    this.glow(this.glowRed, 800, 860, 420, 0.5 * dying);
    ctx.globalCompositeOperation = 'source-over';
    set(0.8);
    this.embers(dt, '#ffb35a', 0.6, 200, 1400);
    set(1);
    this.img(this.mid);
  }

  private frameKing(set: (p: number) => void, t: number, bt: number, dt: number): void {
    const ctx = this.ctx;
    set(0.6);
    this.img(this.back);
    // Braziers flanking the throne.
    const resolve = this.beat >= 3 ? 1 + Math.min(1, bt) * 0.6 : 1;
    this.flame(660, 560, 1.2, t, 0, resolve);
    this.flame(940, 560, 1.2, t, 1, resolve);
    // Window light shaft.
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.07;
    ctx.fillStyle = '#c9b8ff';
    ctx.beginPath(); ctx.moveTo(700, 220); ctx.lineTo(900, 220); ctx.lineTo(1000, 600); ctx.lineTo(600, 600); ctx.closePath(); ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    // The king on the throne, lit from behind so he reads against it.
    ctx.globalCompositeOperation = 'lighter';
    this.glow(this.glowFire, 800, 430, 230, 0.32 + Math.sin(t * 2) * 0.04);
    ctx.globalCompositeOperation = 'source-over';
    this.king(800, 556, 1.3, t, this.beat >= 3 ? Math.min(1, bt) : 0);
    set(0.9);
    this.embers(dt, '#ffb35a', 0.35, 560, 1040);
    set(1.15);
    this.img(this.front);
  }

  /** Karanmir seated: robe, cloak, crown; `fire` 0..1 lights his eyes and crown. */
  private king(x: number, y: number, s: number, t: number, fire: number): void {
    const ctx = this.ctx;
    const breathe = Math.sin(t * 1.4) * 1.5;
    // Cloak.
    ctx.fillStyle = '#6e1426';
    ctx.beginPath(); ctx.moveTo(x - 70 * s, y); ctx.quadraticCurveTo(x - 64 * s, y - 120 * s, x - 34 * s, y - 170 * s + breathe); ctx.lineTo(x + 34 * s, y - 170 * s + breathe); ctx.quadraticCurveTo(x + 64 * s, y - 120 * s, x + 70 * s, y); ctx.closePath(); ctx.fill();
    // Robe.
    ctx.fillStyle = '#8c2a3c';
    ctx.beginPath(); ctx.moveTo(x - 40 * s, y); ctx.lineTo(x - 26 * s, y - 150 * s + breathe); ctx.lineTo(x + 26 * s, y - 150 * s + breathe); ctx.lineTo(x + 40 * s, y); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#c99a3c';
    ctx.fillRect(x - 3 * s, y - 150 * s + breathe, 6 * s, 150 * s);
    ctx.fillRect(x - 28 * s, y - 92 * s, 56 * s, 7 * s);
    // Head + beard.
    ctx.fillStyle = '#d8b08a';
    ctx.beginPath(); ctx.arc(x, y - 178 * s + breathe, 20 * s, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#7a6a64';
    ctx.beginPath(); ctx.moveTo(x - 18 * s, y - 176 * s + breathe); ctx.quadraticCurveTo(x, y - 128 * s + breathe, x + 18 * s, y - 176 * s + breathe); ctx.closePath(); ctx.fill();
    // Eyes.
    ctx.fillStyle = fire > 0 ? '#ffb347' : '#1a1012';
    ctx.fillRect(x - 9 * s, y - 184 * s + breathe, 5 * s, 3 * s);
    ctx.fillRect(x + 4 * s, y - 184 * s + breathe, 5 * s, 3 * s);
    // Crown.
    ctx.fillStyle = '#e2b24a';
    ctx.beginPath();
    ctx.moveTo(x - 22 * s, y - 194 * s + breathe); ctx.lineTo(x - 22 * s, y - 214 * s + breathe); ctx.lineTo(x - 11 * s, y - 202 * s + breathe);
    ctx.lineTo(x, y - 222 * s + breathe); ctx.lineTo(x + 11 * s, y - 202 * s + breathe); ctx.lineTo(x + 22 * s, y - 214 * s + breathe); ctx.lineTo(x + 22 * s, y - 194 * s + breathe);
    ctx.closePath(); ctx.fill();
    // Crown glint sweeping every ~3.5 s.
    const g = (t % 3.5) / 0.5;
    if (g < 1) {
      ctx.globalCompositeOperation = 'lighter';
      this.glow(this.glowGold, x - 22 * s + g * 44 * s, y - 210 * s + breathe, 18 * s, 0.9 * Math.sin(g * Math.PI));
      ctx.globalCompositeOperation = 'source-over';
    }
    if (fire > 0) {
      ctx.globalCompositeOperation = 'lighter';
      this.glow(this.glowFire, x, y - 182 * s + breathe, 40 * s, fire * 0.7);
      this.glow(this.glowFire, x, y - 90 * s, 160 * s, fire * 0.25);
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.globalAlpha = 1;
  }

  private frameRitual(set: (p: number) => void, t: number, bt: number, dt: number): void {
    const ctx = this.ctx;
    set(0.6);
    this.img(this.back);
    // The Ateş-i Kadim: layered glow + turning rays; flares on beat 2.
    const flare = this.beat >= 2 ? Math.max(0, 1 - bt * 0.8) : 0;
    const bright = 0.55 + (this.beat >= 1 ? 0.2 : 0) + (this.beat >= 2 ? 0.25 : 0);
    const pulse = 1 + Math.sin(t * 2.2) * 0.06;
    ctx.globalCompositeOperation = 'lighter';
    this.glow(this.glowRed, 800, 400, 520 * pulse, 0.4 * bright);
    this.glow(this.glowFire, 800, 400, 300 * pulse * (1 + flare * 0.6), 0.8 * bright);
    this.glow(this.glowGold, 800, 400, 120 * pulse * (1 + flare), 0.9);
    ctx.globalAlpha = 0.1 * bright + flare * 0.25;
    ctx.fillStyle = '#ffcf7a';
    const rot = t * 0.15;
    for (let i = 0; i < 12; i++) {
      const a = rot + (i / 12) * Math.PI * 2;
      const w = 0.07;
      ctx.beginPath();
      ctx.moveTo(800, 400);
      ctx.lineTo(800 + Math.cos(a - w) * 1100, 400 + Math.sin(a - w) * 1100);
      ctx.lineTo(800 + Math.cos(a + w) * 1100, 400 + Math.sin(a + w) * 1100);
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
    // Chains from the orb to the king's wrist; the glow travels along them on beat 0+.
    const travel = clamp01(t / 2.4);
    for (let c = 0; c < 3; c++) {
      const ex = 796 + c * 4, ey = 470;
      const sx = 800 + (c - 1) * 90, sy = 330;
      ctx.strokeStyle = '#2a1a12';
      ctx.lineWidth = 7;
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.quadraticCurveTo((sx + ex) / 2 + (c - 1) * 30, (sy + ey) / 2 + 30, ex, ey); ctx.stroke();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = '#ffae4a';
      ctx.globalAlpha = 0.5 + flare * 0.5;
      ctx.lineWidth = 3;
      ctx.setLineDash([10, 8]);
      ctx.lineDashOffset = -t * 40;
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.quadraticCurveTo((sx + ex) / 2 + (c - 1) * 30, (sy + ey) / 2 + 30, sx + (ex - sx) * travel, sy + (ey - sy) * travel); ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
    }
    set(0.85);
    this.embers(dt, '#ffc46a', 1.1 + flare * 2, 300, 1300);
    set(1.1);
    this.img(this.front);
    // Rim light on the king.
    ctx.globalCompositeOperation = 'lighter';
    this.glow(this.glowFire, 800, 470, 90, 0.35 + flare * 0.5);
    ctx.globalCompositeOperation = 'source-over';
    // White-out flash on "Yeniden yanıyor!".
    if (flare > 0.6) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = (flare - 0.6) * 1.6;
      ctx.fillStyle = '#fff2d6';
      ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
      ctx.globalAlpha = 1;
    }
  }

  private frameCatastrophe(set: (p: number) => void, t: number, bt: number, dt: number): void {
    const ctx = this.ctx;
    set(0.5);
    this.img(this.back);
    // The core under the city, angry.
    ctx.globalCompositeOperation = 'lighter';
    this.glow(this.glowRed, 800, 640, 600, 0.55 + Math.sin(t * 5) * 0.08);
    // Fire veins racing out from the core along the streets.
    const grow = clamp01(t / 5) * (this.veinPts - 1);
    ctx.lineCap = 'round';
    for (let v = 0; v < this.veinN; v++) {
      const o = v * this.veinPts;
      const n = Math.floor(grow);
      const fr = grow - n;
      ctx.strokeStyle = '#ff5a2a';
      ctx.globalAlpha = 0.85;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(this.vx[o], this.vy[o]);
      for (let k = 1; k <= n && k < this.veinPts; k++) ctx.lineTo(this.vx[o + k], this.vy[o + k]);
      if (n + 1 < this.veinPts) ctx.lineTo(this.vx[o + n] + (this.vx[o + n + 1] - this.vx[o + n]) * fr, this.vy[o + n] + (this.vy[o + n + 1] - this.vy[o + n]) * fr);
      ctx.stroke();
      // Each reached node catches fire.
      for (let k = 1; k <= n && k < this.veinPts; k++) this.glow(this.glowFire, this.vx[o + k], this.vy[o + k] - 10, 46, 0.35);
    }
    ctx.globalCompositeOperation = 'source-over';
    set(0.8);
    this.embers(dt, '#ff8a4a', 1.6);
    set(1);
    this.img(this.mid);
    // Red rim glow over the rooftops.
    ctx.globalCompositeOperation = 'lighter';
    this.glow(this.glowRed, 800, 900, 900, 0.25 + clamp01(t / 5) * 0.3);
    ctx.globalCompositeOperation = 'source-over';
    // "Kapatın kapıları!" — two great doors slam shut in the foreground.
    if (this.beat >= 3) {
      const c = ease(clamp01(bt / 0.45));
      ctx.fillStyle = '#0c0606';
      ctx.fillRect(-200, -200, 200 + 800 * c, STAGE_H + 400);
      ctx.fillRect(STAGE_W - 800 * c, -200, 200 + 800 * c, STAGE_H + 400);
      ctx.fillStyle = '#3a1a10';
      for (let r = 0; r < 6; r++) {
        ctx.fillRect(-200, 80 + r * 150, 200 + 800 * c - 12, 10);
        ctx.fillRect(STAGE_W - 800 * c + 12, 80 + r * 150, 200 + 800 * c, 10);
      }
      if (c >= 1) {
        ctx.fillStyle = '#6a3a1a';
        ctx.fillRect(760, 380, 80, 140);
      }
    }
    // Flicker of red flashes.
    const fl = Math.max(0, Math.sin(t * 7.3) * Math.sin(t * 2.1));
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = fl * 0.12;
    ctx.fillStyle = '#ff2a10';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.globalAlpha = 1;
  }

  private frameCorruption(set: (p: number) => void, t: number, dt: number): void {
    const ctx = this.ctx;
    set(0.6);
    this.img(this.back);
    // The burning king on his far throne: an ember outline that never goes out.
    ctx.globalCompositeOperation = 'lighter';
    this.glow(this.glowRed, 800, 400, 160, 0.55 + Math.sin(t * 3) * 0.1);
    this.glow(this.glowFire, 800, 380, 50, 0.7);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#050304';
    ctx.beginPath(); ctx.moveTo(780, 450); ctx.lineTo(786, 380); ctx.lineTo(814, 380); ctx.lineTo(820, 450); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.arc(800, 368, 11, 0, Math.PI * 2); ctx.fill();
    // Seven seals light one after another.
    for (let k = 0; k < 7; k++) {
      const on = clamp01((t - 0.8 - k * 0.7) / 0.5);
      if (on <= 0) continue;
      const x = 200 + k * 200, y = 560 - Math.sin((k / 6) * Math.PI) * 50 + 30;
      ctx.globalCompositeOperation = 'lighter';
      this.glow(this.glowGold, x, y, 70 * on, 0.55 * on);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = on;
      ctx.strokeStyle = '#ffd98a';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(x, y, 22, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x, y - 14); ctx.lineTo(x + 12, y + 8); ctx.lineTo(x - 12, y + 8); ctx.closePath(); ctx.stroke();
      ctx.globalAlpha = 1;
    }
    set(0.9);
    this.ashFall(dt, '#bfb2ac');
    set(1.15);
    this.img(this.front);
  }

  private framePresent(set: (p: number) => void, t: number, bt: number, dt: number, now: number): void {
    const ctx = this.ctx;
    set(0.4);
    this.img(this.back);
    // Stars twinkle.
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < FILM.stars; i++) {
      ctx.globalAlpha = 0.25 + 0.6 * Math.abs(Math.sin(now * 0.0012 * (0.5 + this.ss[i]) + i));
      const s = this.ss[i] > 0.92 ? 2.4 : 1.4;
      ctx.fillRect(this.sx[i], this.sy[i], s, s);
    }
    ctx.globalAlpha = 1;
    set(1);
    this.img(this.mid);
    // The gate opens: warm light from below, wider on the last line.
    const lines = this.beat;
    const open = clamp01((t - 1) / 3) * 0.5 + (lines >= 4 ? ease(clamp01(bt / 1.2)) * 0.5 : 0);
    const gap = 140 * open;
    ctx.fillStyle = '#1a1410';
    ctx.fillRect(730, 422, 70 - gap / 2, 198);
    ctx.fillRect(800 + gap / 2, 422, 70 - gap / 2, 198);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = '#ffb04a';
    ctx.fillRect(800 - gap / 2, 422, gap, 198);
    ctx.globalAlpha = 0.18 * open * 2;
    ctx.beginPath(); ctx.moveTo(800 - gap / 2, 620); ctx.lineTo(800 + gap / 2, 620); ctx.lineTo(1040 + gap, STAGE_H); ctx.lineTo(560 - gap, STAGE_H); ctx.closePath(); ctx.fill();
    this.glow(this.glowFire, 800, 560, 260 * (0.5 + open), 0.6 * open);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    // The six heroes on the path, backs to us, facing the gate.
    const kk = ctx.getTransform().a;
    const heroK = 2.1;
    setHeroDensity(kk * heroK * 1.1);
    for (let i = 0; i < PARTY.length; i++) {
      // Two loose rows on the path, the near row a little larger.
      const row = i < 3 ? 0 : 1;
      const col = i % 3;
      const fx = 728 + col * 72 + (row ? -36 + col * 36 : 0);
      const fy = 640 + row * 34;
      const s = heroK * (1 + row * 0.16);
      ctx.save();
      ctx.globalAlpha = 0.4;
      ctx.fillStyle = '#000';
      ctx.beginPath(); ctx.ellipse(fx, fy, 9 * s, 3 * s, 0, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
      ctx.translate(fx, fy);
      ctx.scale(s, s);
      drawHero(ctx, -8, -16, PARTY[i], 'up', HERO_ACTION.idle, heroIdlePhase(PARTY[i], Math.floor(now / 125)));
      ctx.restore();
      // Warm rim from the gate.
      ctx.globalCompositeOperation = 'lighter';
      this.glow(this.glowFire, fx, fy - 40, 50, 0.18 * open);
      ctx.globalCompositeOperation = 'source-over';
    }
    set(1.05);
    this.embers(dt, '#ffcf7a', 0.4, 700, 900);
    void this.glowCool;
  }
}
