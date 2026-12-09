// ==========================================
// Dungeon Mates — kat geçişi: kuyudan iniş [descent-film]
//
// Kat bitince (FloorTransition) kamera yuvarlak taş bir kuyunun içine,
// aşağı bakarak düşer: taş halkalar ekranın kenarına doğru akar, duvara
// gömülü sarmal merdiven döner, meşaleler yanından geçer, oyma rünler
// sıradaki perdenin renginde yanar, zincirler dibe sarkar, kor ve toz
// kameraya doğru uçar. Dipteki ışık sıradaki perdenin rengi (Yüzey yosun
// yeşili, Derinlikler turkuaz, Ateşin Kalbi kor). Düşüş hızlı başlar ve
// yumuşakça yavaşlar; `DESCENT_LAND_MS` anında iniş vuruşu: dipten ışık
// patlaması, halka dalgası, kısa sarsıntı. Açılışta altın kenarlı bir göz
// (iris) kuyuyu açar.
//
// 10 Ara 2026, sahibi: "kat inme animasyonu … her şey çok daha iyi olmalı".
// Karede bellek ayırma yok: palet sabit dize, parçacıklar sabit tip
// dizilerinde, ışık/vinyet plan açılırken pişer. Azaltılmış harekette kamera
// inmiş hâlde durur, parçacık ve sarsıntı yok.
// ==========================================

/** Perde başına kuyu: taş, derz, dip ışığı, kıvılcım/rün rengi. */
const ACT_LIGHT = [
  { stone: '#2a3328', stoneHi: '#4a5a44', mortar: '#0d120d', deep: '#7fe08a', glow: 'rgba(127,224,138,', spark: '#d8ffb0', rune: '#9dffb0' },
  { stone: '#22303a', stoneHi: '#3f5866', mortar: '#0a1116', deep: '#5fe0ea', glow: 'rgba(95,224,234,', spark: '#c4fbff', rune: '#8ff4ff' },
  { stone: '#3a2620', stoneHi: '#664036', mortar: '#140a08', deep: '#ff8a3c', glow: 'rgba(255,138,60,', spark: '#ffd08a', rune: '#ffb05c' },
] as const;

/** [floor-title] The act's light as one UI colour (text glow, rules, the loading well). */
export function descentTint(actIndex: number): string {
  return ACT_LIGHT[Math.max(0, Math.min(ACT_LIGHT.length - 1, actIndex))].rune;
}

const DESCENT = {
  /** Bands of stone drawn at once (the shaft's visible depth, in rings). */
  rings: 26,
  /** Bricks per ring. */
  bricks: 16,
  /** Rings fallen before the landing, and the slow drift after it (rings/s). */
  drop: 13,
  cruise: 0.55,
  /** Stair: angle per ring (rad), inner edge as a share of the wall radius, step width (rad). */
  stairTurn: 0.52,
  stairInner: 0.5,
  /** Camera turn per ring fallen: it follows the stair round. */
  camTurn: 0.34,
  /** A torch every N rings. */
  torchEvery: 5,
  embers: 64,
  dust: 96,
  chains: 3,
  /** Opening iris and landing shock (s). */
  irisSec: 0.75,
  shockSec: 0.9,
  shake: 7,
} as const;

/** When the camera lands (ms after start): the text and the sound sync to it. */
export const DESCENT_LAND_MS = 1500;
const LAND_S = DESCENT_LAND_MS / 1000;

/** Rune glyphs: line segments in a unit box (x0, y0, x1, y1 …), carved into the wall. */
const RUNES: readonly Float32Array[] = [
  new Float32Array([0, -1, 0, 1, 0, -0.2, 0.7, -0.8, 0, 0.2, -0.7, 0.8]),
  new Float32Array([-0.6, -1, 0.6, 1, 0.6, -1, -0.6, 1, -0.6, 0, 0.6, 0]),
  new Float32Array([0, -1, 0, 1, -0.7, -0.4, 0.7, -0.4, -0.5, 0.5, 0.5, 0.5]),
  new Float32Array([-0.7, 1, 0, -1, 0, -1, 0.7, 1, -0.35, 0.2, 0.35, 0.2]),
  new Float32Array([-0.6, -0.9, 0.6, -0.9, 0, -0.9, 0, 1, -0.6, 0.4, 0, 1]),
  new Float32Array([-0.7, -0.7, 0.7, 0.7, -0.7, 0.7, 0.7, -0.7, 0, -1, 0, 1]),
];

const easeOutCubic = (u: number) => (u <= 0 ? 0 : u >= 1 ? 1 : 1 - (1 - u) * (1 - u) * (1 - u));
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
/** Stable 0..1 hash of a ring and a slot: bricks and runes keep their place as they flow by. */
const hash = (a: number, b: number) => { const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return s - Math.floor(s); };

export class DescentFilm {
  private readonly ctx: CanvasRenderingContext2D;
  private glow: HTMLCanvasElement | null = null;
  private torch: HTMLCanvasElement | null = null;
  private vignette: HTMLCanvasElement | null = null;
  private ray: HTMLCanvasElement | null = null;
  private grain: CanvasPattern | null = null;
  private act = 0;
  private t0 = 0;
  private last = 0;
  private reduced = false;
  // Particles in shaft space: x, y in the unit disc, z in rings ahead of the camera.
  private readonly ex = new Float32Array(DESCENT.embers);
  private readonly ey = new Float32Array(DESCENT.embers);
  private readonly ez = new Float32Array(DESCENT.embers);
  private readonly ev = new Float32Array(DESCENT.embers);
  private readonly dx = new Float32Array(DESCENT.dust);
  private readonly dy = new Float32Array(DESCENT.dust);
  private readonly dz = new Float32Array(DESCENT.dust);
  private seed = 99;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const g = canvas.getContext('2d');
    if (!g) throw new Error('2d context');
    this.ctx = g;
    this.reduced = typeof window !== 'undefined' && (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
    for (let i = 0; i < DESCENT.embers; i++) this.seedEmber(i, 0.3 + this.rand() * DESCENT.rings);
    for (let i = 0; i < DESCENT.dust; i++) this.seedDust(i, 0.3 + this.rand() * DESCENT.rings);
  }

  private rand(): number { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647; }

  private seedEmber(i: number, z: number): void {
    const a = this.rand() * Math.PI * 2, r = Math.sqrt(this.rand()) * 0.42;
    this.ex[i] = Math.cos(a) * r; this.ey[i] = Math.sin(a) * r; this.ez[i] = z; this.ev[i] = 0.6 + this.rand() * 1.4;
  }

  private seedDust(i: number, z: number): void {
    const a = this.rand() * Math.PI * 2, r = Math.sqrt(this.rand()) * 0.9;
    this.dx[i] = Math.cos(a) * r; this.dy[i] = Math.sin(a) * r; this.dz[i] = z;
  }

  start(act: number, now: number): void {
    this.act = Math.max(0, Math.min(ACT_LIGHT.length - 1, act));
    this.t0 = now;
    this.last = now;
    this.bake();
  }

  resize(w: number, h: number): void {
    if (this.canvas.width !== w) this.canvas.width = w;
    if (this.canvas.height !== h) this.canvas.height = h;
  }

  /** Light, torch flame and vignette sprites: once per film. */
  private bake(): void {
    if (typeof document === 'undefined') return;
    const L = ACT_LIGHT[this.act];
    const sprite = (size: number, stops: (g: CanvasGradient) => void) => {
      const c = document.createElement('canvas');
      c.width = size; c.height = size;
      const g = c.getContext('2d');
      if (!g) return null;
      const gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
      stops(gr);
      g.fillStyle = gr;
      g.fillRect(0, 0, size, size);
      return c;
    };
    this.glow = sprite(256, (gr) => {
      gr.addColorStop(0, L.spark);
      gr.addColorStop(0.1, L.deep);
      gr.addColorStop(0.35, `${L.glow}0.35)`);
      gr.addColorStop(1, `${L.glow}0)`);
    });
    this.torch = sprite(128, (gr) => {
      gr.addColorStop(0, 'rgba(255,214,140,0.95)');
      gr.addColorStop(0.3, 'rgba(255,150,60,0.35)');
      gr.addColorStop(1, 'rgba(255,120,40,0)');
    });
    // A shaft of light from the bottom: a wedge, bright at its root.
    const ray = document.createElement('canvas');
    ray.width = 512; ray.height = 96;
    const rg = ray.getContext('2d');
    if (rg) {
      const lg = rg.createLinearGradient(0, 0, 512, 0);
      lg.addColorStop(0, `${L.glow}0.55)`);
      lg.addColorStop(0.5, `${L.glow}0.16)`);
      lg.addColorStop(1, `${L.glow}0)`);
      rg.fillStyle = lg;
      rg.beginPath(); rg.moveTo(0, 46); rg.lineTo(512, 0); rg.lineTo(512, 96); rg.lineTo(0, 50); rg.closePath(); rg.fill();
      this.ray = ray;
    }
    // Film grain over the stone (static, so the rings read as rough rock, not as plastic).
    const gn = document.createElement('canvas');
    gn.width = 192; gn.height = 192;
    const ng = gn.getContext('2d');
    if (ng) {
      const img = ng.createImageData(192, 192);
      let q = 31 + this.act * 7;
      for (let i = 0; i < img.data.length; i += 4) {
        q = (q * 16807) % 2147483647;
        const v = (q / 2147483647) * 255;
        img.data[i] = v; img.data[i + 1] = v; img.data[i + 2] = v; img.data[i + 3] = 255;
      }
      ng.putImageData(img, 0, 0);
      this.grain = this.ctx.createPattern(gn, 'repeat');
    }
    this.vignette = sprite(512, (gr) => {
      gr.addColorStop(0, 'rgba(0,0,0,0)');
      gr.addColorStop(0.55, 'rgba(0,0,0,0.05)');
      gr.addColorStop(1, 'rgba(0,0,0,0.82)');
    });
  }

  /** Camera depth (rings fallen) at t: fast drop easing into a slow drift. */
  private depth(t: number): number {
    if (this.reduced) return DESCENT.drop;
    return DESCENT.drop * easeOutCubic(t / LAND_S) + DESCENT.cruise * Math.max(0, t - LAND_S) + DESCENT.cruise * 0.35 * Math.min(t, LAND_S);
  }

  render(now: number): void {
    const ctx = this.ctx;
    const W = this.canvas.width, H = this.canvas.height;
    const t = (now - this.t0) / 1000;
    const dt = Math.min(0.05, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    const L = ACT_LIGHT[this.act];
    const reduced = this.reduced;
    const half = Math.sqrt(W * W + H * H) / 2;
    // Wall radius at depth 1: the nearest ring just past the screen's corners.
    const Rw = half * 0.92;
    const cam = this.depth(t);
    const vel = reduced ? 0 : (this.depth(t + 0.016) - cam) / 0.016;
    const sinceLand = t - LAND_S;
    const flash = reduced || sinceLand < 0 ? 0 : Math.exp(-sinceLand * 2.6);
    // Short shake as the camera lands.
    let cx = W / 2, cy = H / 2;
    if (!reduced && sinceLand > 0 && sinceLand < 0.4) {
      const s = DESCENT.shake * (W / 1600) * (1 - sinceLand / 0.4);
      cx += Math.sin(t * 71) * s; cy += Math.cos(t * 53) * s;
    }
    const rot = reduced ? 0.4 : cam * DESCENT.camTurn + Math.sin(t * 0.6) * 0.03;
    const TAU = Math.PI * 2;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.fillStyle = L.mortar;
    ctx.fillRect(0, 0, W, H);

    // The light at the bottom of the well (drawn first: the rings cover all but the hole).
    if (this.glow) {
      const hole = Rw / DESCENT.rings;
      const s = hole * (9 + flash * 10);
      ctx.globalAlpha = 1;
      ctx.drawImage(this.glow, cx - s, cy - s, s * 2, s * 2);
    }

    // Stone rings, far to near. Band k spans world depth [k, k+1]; z = k - cam + 1.
    const base = Math.floor(cam);
    const stairW = DESCENT.stairTurn * 1.02;
    for (let i = DESCENT.rings - 1; i >= 0; i--) {
      const k = base + i;
      const z0 = Math.max(0.06, k - cam + 1);
      const z1 = z0 + 1;
      const r0 = Rw / z0, r1 = Rw / z1;
      if (r1 > half * 3) continue;
      // Lit from below: deep rings take the act's light, near ones stay dark stone.
      const deepLit = Math.pow(clamp01((z0 - 1.6) / 12), 0.85);
      const nearDark = clamp01(1 - z0 / 4.5);

      ctx.beginPath();
      ctx.arc(cx, cy, r0, 0, TAU);
      ctx.arc(cx, cy, r1, 0, TAU, true);
      ctx.fillStyle = L.stone;
      ctx.globalAlpha = 1;
      ctx.fill();

      // A few bricks a shade off, so the wall reads as stone, not as rings.
      const off = (k & 1) * (Math.PI / DESCENT.bricks);
      const span = TAU / DESCENT.bricks;
      for (let j = 0; j < DESCENT.bricks; j++) {
        const h = hash(k, j);
        if (h > 0.25 && h < 0.68) continue;
        const a0 = rot + off + j * span;
        ctx.beginPath();
        ctx.arc(cx, cy, r0, a0, a0 + span);
        ctx.arc(cx, cy, r1, a0 + span, a0, true);
        ctx.closePath();
        ctx.fillStyle = h < 0.25 ? L.mortar : L.stoneHi;
        ctx.globalAlpha = h < 0.25 ? 0.2 + h * 1.2 : 0.12 + (h - 0.68) * 0.6;
        ctx.fill();
      }

      // Mortar: the joint between rings and the brick joints.
      ctx.strokeStyle = L.mortar;
      ctx.globalAlpha = 0.9;
      ctx.lineWidth = Math.max(1, (r0 - r1) * 0.07);
      ctx.beginPath();
      ctx.arc(cx, cy, r1, 0, TAU);
      for (let j = 0; j < DESCENT.bricks; j++) {
        const a = rot + off + j * span;
        const c = Math.cos(a), s = Math.sin(a);
        ctx.moveTo(cx + c * r1, cy + s * r1);
        ctx.lineTo(cx + c * r0, cy + s * r0);
      }
      ctx.stroke();
      // Worn top edge catching the light.
      ctx.strokeStyle = L.stoneHi;
      ctx.globalAlpha = 0.35;
      ctx.lineWidth = Math.max(1, (r0 - r1) * 0.05);
      ctx.beginPath();
      ctx.arc(cx, cy, r0 - (r0 - r1) * 0.08, 0, TAU);
      ctx.stroke();

      // Carved runes, lit in the act's colour (brighter as the camera lands).
      const rh = hash(k, 91);
      if (rh < 0.34 && z0 > 1.4) {
        const a = rot + rh * 40;
        const rr = (r0 + r1) / 2;
        const sz = (r0 - r1) * 0.32;
        const pulse = reduced ? 0.7 : 0.55 + Math.sin(t * 2.4 + k) * 0.2;
        ctx.setTransform(Math.cos(a + Math.PI / 2), Math.sin(a + Math.PI / 2), -Math.sin(a + Math.PI / 2), Math.cos(a + Math.PI / 2), cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
        const glyph = RUNES[Math.floor(rh * 100) % RUNES.length];
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = L.rune;
        ctx.lineCap = 'round';
        ctx.globalAlpha = clamp01((pulse + flash * 0.6) * (0.6 + deepLit) * (1 - nearDark * 0.4));
        ctx.lineWidth = Math.max(1, sz * 0.22);
        ctx.beginPath();
        for (let q = 0; q < glyph.length; q += 4) {
          ctx.moveTo(glyph[q] * sz, glyph[q + 1] * sz);
          ctx.lineTo(glyph[q + 2] * sz, glyph[q + 3] * sz);
        }
        ctx.stroke();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalCompositeOperation = 'source-over';
        ctx.lineCap = 'butt';
      }

      // Light and shade by depth.
      ctx.beginPath();
      ctx.arc(cx, cy, r0, 0, TAU);
      ctx.arc(cx, cy, r1, 0, TAU, true);
      if (deepLit > 0) { ctx.fillStyle = L.deep; ctx.globalAlpha = deepLit * (0.62 + flash * 0.3); ctx.fill(); }
      if (nearDark > 0) { ctx.fillStyle = '#000'; ctx.globalAlpha = nearDark * 0.62; ctx.fill(); }

      // The spiral stair: one step per ring, set into the wall, winding down.
      const sa = rot + k * DESCENT.stairTurn;
      const ri0 = r0 * DESCENT.stairInner, ri1 = r1 * DESCENT.stairInner;
      // Riser: from this step's leading edge down to the next one.
      const ae = sa + stairW;
      const ce = Math.cos(ae), se = Math.sin(ae);
      ctx.beginPath();
      ctx.moveTo(cx + ce * ri0, cy + se * ri0);
      ctx.lineTo(cx + ce * r0, cy + se * r0);
      ctx.lineTo(cx + ce * r1, cy + se * r1);
      ctx.lineTo(cx + ce * ri1, cy + se * ri1);
      ctx.closePath();
      ctx.fillStyle = L.mortar;
      ctx.globalAlpha = 0.95;
      ctx.fill();
      // Tread.
      ctx.beginPath();
      ctx.arc(cx, cy, r0, sa, ae);
      ctx.arc(cx, cy, ri0, ae, sa, true);
      ctx.closePath();
      ctx.fillStyle = L.stone;
      ctx.globalAlpha = 1;
      ctx.fill();
      ctx.fillStyle = L.stoneHi;
      ctx.globalAlpha = 0.4;
      ctx.fill();
      if (deepLit > 0) { ctx.fillStyle = L.deep; ctx.globalAlpha = deepLit * 0.6; ctx.fill(); }
      if (nearDark > 0) { ctx.fillStyle = '#000'; ctx.globalAlpha = nearDark * 0.5; ctx.fill(); }
      // Its worn nose, catching the light from below.
      ctx.strokeStyle = L.spark;
      ctx.globalAlpha = 0.25 + deepLit * 0.5;
      ctx.lineWidth = Math.max(1, (r0 - r1) * 0.06);
      ctx.beginPath();
      ctx.arc(cx, cy, ri0, sa, ae);
      ctx.stroke();

      // Torches on the far side of the stair.
      if (k % DESCENT.torchEvery === 2) {
        const ta = sa + Math.PI;
        const tz = z0 + 0.5;
        const tr = (Rw / tz) * 0.93;
        const tx = cx + Math.cos(ta) * tr, ty = cy + Math.sin(ta) * tr;
        const ts = (Rw / tz) * 0.07;
        const f = reduced ? 1 : 0.86 + Math.sin(t * 13 + k) * 0.1 + Math.sin(t * 29 + k * 3) * 0.04;
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#17110d';
        ctx.fillRect(tx - ts * 0.45, ty - ts * 0.45, ts * 0.9, ts * 0.9);
        if (this.torch) {
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = 0.85 * (1 - nearDark * 0.4);
          const g = ts * 11 * f;
          ctx.drawImage(this.torch, tx - g, ty - g, g * 2, g * 2);
          ctx.globalAlpha = 1;
          const c = ts * 1.6 * f;
          ctx.drawImage(this.torch, tx - c, ty - c, c * 2, c * 2);
          ctx.globalCompositeOperation = 'source-over';
        }
      }
    }
    ctx.globalAlpha = 1;

    // The light pours up out of the hole: a bloom over the deep rings and slow shafts of light.
    ctx.globalCompositeOperation = 'lighter';
    const hole = Rw / DESCENT.rings;
    if (this.glow) {
      const breathe = reduced ? 1 : 0.9 + Math.sin(t * 1.9) * 0.1;
      const s = hole * 16 * breathe;
      ctx.globalAlpha = 0.55 + flash * 0.3;
      ctx.drawImage(this.glow, cx - s, cy - s, s * 2, s * 2);
    }
    if (this.ray) {
      const len = half * 1.1;
      for (let i = 0; i < 7; i++) {
        const a = i * 0.898 + (reduced ? 0 : t * 0.07) - rot * 0.25;
        const c = Math.cos(a), s = Math.sin(a);
        ctx.setTransform(c, s, -s, c, cx, cy);
        ctx.globalAlpha = (0.16 + 0.1 * Math.sin(i * 2.3 + t * 0.8)) * (1 + flash);
        ctx.drawImage(this.ray, hole * 0.5, -len * 0.09, len, len * 0.18);
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;

    // Chains hanging into the dark: links converge on the light below.
    ctx.lineCap = 'round';
    for (let c = 0; c < DESCENT.chains; c++) {
      const ca = rot * 0.6 + c * 2.1 + 0.7;
      const cr = 0.2 + c * 0.035;
      for (let l = 0; l < 44; l++) {
        const lz = l * 0.3 + 0.3 - (cam % 0.6);
        if (lz < 1.1) continue;
        const sway = reduced ? 0 : Math.sin(t * 0.9 + l * 0.15 + c) * 0.015;
        const a = ca + sway;
        const p = Rw / lz;
        const x = cx + Math.cos(a) * cr * p, y = cy + Math.sin(a) * cr * p;
        const size = p * 0.014;
        if (size < 0.6) break;
        // Links alternate: one seen flat (an open oval), the next edge-on (a bar).
        const flat = l % 2 === 0;
        ctx.strokeStyle = '#0c0a0b';
        ctx.globalAlpha = clamp01((lz - 1.1) * 2);
        ctx.lineWidth = Math.max(1, size * 0.38);
        ctx.beginPath();
        ctx.ellipse(x, y, size * 1.6, flat ? size * 0.8 : size * 0.12, a, 0, Math.PI * 2);
        ctx.stroke();
        // Rim light from the well's floor.
        ctx.strokeStyle = L.deep;
        ctx.globalAlpha = clamp01(0.15 + (lz / 12) * 0.5) * clamp01((lz - 1.1) * 2);
        ctx.lineWidth = Math.max(0.6, size * 0.16);
        ctx.stroke();
      }
    }
    ctx.lineCap = 'butt';

    // Embers rising past the camera and dust drifting: projected, streaked by speed.
    ctx.globalCompositeOperation = 'lighter';
    const fall = vel * dt;
    const streak = Math.min(0.6, vel * 0.012);
    ctx.lineCap = 'round';
    ctx.strokeStyle = L.spark;
    for (let i = 0; i < DESCENT.embers; i++) {
      if (!reduced) {
        this.ez[i] -= fall + this.ev[i] * dt;
        if (this.ez[i] < 0.2) this.seedEmber(i, DESCENT.rings * (0.6 + this.rand() * 0.4));
      }
      const z = this.ez[i];
      const p = Rw / z;
      const x = cx + this.ex[i] * p, y = cy + this.ey[i] * p;
      const zb = z + streak + 0.04;
      const pb = Rw / zb;
      ctx.globalAlpha = clamp01(1.4 - z / DESCENT.rings) * clamp01((z - 0.35) * 1.5) * (reduced ? 0.6 : 0.55 + Math.sin(t * 9 + i) * 0.35);
      ctx.lineWidth = Math.min(7, Math.max(1, p * 0.008));
      ctx.beginPath();
      ctx.moveTo(cx + this.ex[i] * pb, cy + this.ey[i] * pb);
      ctx.lineTo(x, y);
      ctx.stroke();
    }
    ctx.strokeStyle = '#d9cdb8';
    for (let i = 0; i < DESCENT.dust; i++) {
      if (!reduced) {
        this.dz[i] -= fall + 0.15 * dt;
        if (this.dz[i] < 0.2) this.seedDust(i, DESCENT.rings * (0.5 + this.rand() * 0.5));
      }
      const z = this.dz[i];
      const p = Rw / z;
      const pb = Rw / (z + streak * 0.8 + 0.02);
      ctx.globalAlpha = clamp01(1 - z / 14) * clamp01((z - 0.35) * 1.5) * 0.22;
      ctx.lineWidth = Math.min(4, Math.max(1, p * 0.004));
      ctx.beginPath();
      ctx.moveTo(cx + this.dx[i] * pb, cy + this.dy[i] * pb);
      ctx.lineTo(cx + this.dx[i] * p, cy + this.dy[i] * p);
      ctx.stroke();
    }
    ctx.lineCap = 'butt';

    // Landing: the light flares up from below and a ring of it runs out over the walls.
    if (flash > 0 && this.glow) {
      ctx.globalAlpha = flash * 0.55;
      const s = half * 1.3;
      ctx.drawImage(this.glow, cx - s, cy - s, s * 2, s * 2);
      const u = sinceLand / DESCENT.shockSec;
      if (u < 1) {
        ctx.strokeStyle = L.spark;
        ctx.globalAlpha = (1 - u) * 0.7;
        ctx.lineWidth = Math.max(2, half * 0.012 * (1 - u));
        ctx.beginPath();
        ctx.arc(cx, cy, Rw / DESCENT.rings + easeOutCubic(u) * half * 1.1, 0, TAU);
        ctx.stroke();
      }
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;

    // Grain, then vignette.
    if (this.grain) {
      ctx.globalCompositeOperation = 'overlay';
      ctx.globalAlpha = 0.16;
      ctx.fillStyle = this.grain;
      ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
    }
    if (this.vignette) ctx.drawImage(this.vignette, -W * 0.1, -H * 0.1, W * 1.2, H * 1.2);

    // Opening iris: the well opens from the middle, rimmed in gold.
    const iu = reduced ? 1 : easeOutCubic(t / DESCENT.irisSec);
    if (iu < 1) {
      const r = Math.max(1, iu * half * 1.05);
      ctx.beginPath();
      ctx.rect(0, 0, W, H);
      ctx.arc(W / 2, H / 2, r, 0, TAU, true);
      ctx.fillStyle = '#0b0a0c';
      ctx.fill();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = '#ffcf7a';
      ctx.globalAlpha = 0.9 * (1 - iu);
      ctx.lineWidth = Math.max(3, half * 0.008);
      ctx.beginPath();
      ctx.arc(W / 2, H / 2, r, 0, TAU);
      ctx.stroke();
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
    }
  }
}
