// ==========================================
// Dungeon Mates — kat geçişi: kuyudan iniş
//
// Kat bitince (FloorTransition) arka planda kamera taş bir kuyudan aşağı
// iner: iki yanda taş duvar dokusu yukarı akar, sarmal merdivenin basamakları
// dönerek geçer, duvar meşaleleri yanından kayar, dipten sıradaki perdenin
// ışığı yükselir (Yüzey yosun yeşili, Derinlikler turkuaz, Ateşin Kalbi kor).
// Girişte altın bir fırça darbesi ekranı açar.
//
// Her şey plan açılırken pişer; karede yalnız kaydırma ve ışık. Sabit havuz.
// ==========================================

export const DESCENT_W = 1600;
export const DESCENT_H = 900;

/** Perde başına iniş ışığı: dip rengi, taş tonu, kıvılcım. */
const ACT_LIGHT = [
  { deep: 'rgba(130,220,120,1)', stone: '#1c2a20', mortar: '#0f1712', spark: '#d8ffb0' },
  { deep: 'rgba(90,220,230,1)', stone: '#16262c', mortar: '#0b1519', spark: '#c4fbff' },
  { deep: 'rgba(255,130,60,1)', stone: '#2c1a16', mortar: '#160c0a', spark: '#ffd08a' },
] as const;

const DESCENT = {
  /** Wall scroll speed (stage px/s) and stair turn speed (rad/s). */
  speed: 210,
  turn: 0.9,
  steps: 18,
  torches: 4,
  motes: 90,
  /** Brush wipe at the start (s). */
  wipeSec: 0.9,
} as const;

const ease = (u: number) => (u <= 0 ? 0 : u >= 1 ? 1 : 1 - (1 - u) * (1 - u) * (1 - u));

export class DescentFilm {
  private readonly ctx: CanvasRenderingContext2D;
  private wall: HTMLCanvasElement | null = null;
  private glow: HTMLCanvasElement | null = null;
  private torch: HTMLCanvasElement | null = null;
  private act = 0;
  private t0 = 0;
  private reduced = false;
  private readonly mx = new Float32Array(DESCENT.motes);
  private readonly my = new Float32Array(DESCENT.motes);
  private readonly mv = new Float32Array(DESCENT.motes);

  constructor(private readonly canvas: HTMLCanvasElement) {
    const g = canvas.getContext('2d');
    if (!g) throw new Error('2d context');
    this.ctx = g;
    this.reduced = typeof window !== 'undefined' && (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
    let s = 99;
    const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    for (let i = 0; i < DESCENT.motes; i++) { this.mx[i] = 420 + r() * 760; this.my[i] = r() * DESCENT_H; this.mv[i] = 40 + r() * 90; }
  }

  start(act: number, now: number): void {
    this.act = Math.max(0, Math.min(ACT_LIGHT.length - 1, act));
    this.t0 = now;
    this.bake();
  }

  resize(w: number, h: number): void {
    if (this.canvas.width !== w) this.canvas.width = w;
    if (this.canvas.height !== h) this.canvas.height = h;
  }

  private bake(): void {
    if (typeof document === 'undefined') return;
    const L = ACT_LIGHT[this.act];
    // Tileable stone wall strip (one shaft side), 360 × 600.
    const w = document.createElement('canvas');
    w.width = 360; w.height = 600;
    const g = w.getContext('2d');
    if (!g) return;
    g.fillStyle = L.mortar;
    g.fillRect(0, 0, 360, 600);
    let s = 7 + this.act * 13;
    const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    for (let row = 0; row < 12; row++) {
      const y = row * 50;
      let x = row % 2 ? -40 : 0;
      while (x < 360) {
        const bw = 70 + r() * 50;
        g.fillStyle = L.stone;
        g.globalAlpha = 0.75 + r() * 0.25;
        g.fillRect(x + 3, y + 3, bw - 6, 44);
        g.globalAlpha = 0.12;
        g.fillStyle = '#ffffff';
        g.fillRect(x + 3, y + 3, bw - 6, 3);
        g.globalAlpha = 1;
        // Moss / crystal / ember flecks by act.
        if (r() < 0.3) { g.fillStyle = L.spark; g.globalAlpha = 0.18; g.fillRect(x + 6 + r() * (bw - 20), y + 30 + r() * 12, 10 + r() * 16, 3); g.globalAlpha = 1; }
        x += bw;
      }
    }
    this.wall = w;
    // Light from below.
    const gl = document.createElement('canvas');
    gl.width = 256; gl.height = 256;
    const h = gl.getContext('2d');
    if (h) {
      const gr = h.createRadialGradient(128, 128, 0, 128, 128, 128);
      gr.addColorStop(0, L.deep);
      gr.addColorStop(0.4, L.deep.replace(/[\d.]+\)$/, '0.35)'));
      gr.addColorStop(1, L.deep.replace(/[\d.]+\)$/, '0)'));
      h.fillStyle = gr;
      h.fillRect(0, 0, 256, 256);
    }
    this.glow = gl;
    const tc = document.createElement('canvas');
    tc.width = 128; tc.height = 128;
    const k = tc.getContext('2d');
    if (k) {
      const gr = k.createRadialGradient(64, 64, 0, 64, 64, 64);
      gr.addColorStop(0, 'rgba(255,190,100,0.9)');
      gr.addColorStop(0.4, 'rgba(255,140,60,0.3)');
      gr.addColorStop(1, 'rgba(255,140,60,0)');
      k.fillStyle = gr;
      k.fillRect(0, 0, 128, 128);
    }
    this.torch = tc;
  }

  render(now: number): void {
    const ctx = this.ctx;
    const W = this.canvas.width, H = this.canvas.height;
    const t = (now - this.t0) / 1000;
    const L = ACT_LIGHT[this.act];
    const k = Math.max(W / DESCENT_W, H / DESCENT_H);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#050406';
    ctx.fillRect(0, 0, W, H);
    ctx.setTransform(k, 0, 0, k, W / 2 - (DESCENT_W / 2) * k, H / 2 - (DESCENT_H / 2) * k);
    const scroll = this.reduced ? 0 : (t * DESCENT.speed) % 600;

    // Shaft walls: two sides in perspective (a trapezoid each), stone flowing upward.
    if (this.wall) {
      for (const side of [-1, 1]) {
        ctx.save();
        ctx.beginPath();
        if (side < 0) { ctx.moveTo(0, -50); ctx.lineTo(560, 170); ctx.lineTo(560, 730); ctx.lineTo(0, 950); }
        else { ctx.moveTo(DESCENT_W, -50); ctx.lineTo(1040, 170); ctx.lineTo(1040, 730); ctx.lineTo(DESCENT_W, 950); }
        ctx.closePath();
        ctx.clip();
        const x0 = side < 0 ? 0 : 1040;
        for (let y = -600 + scroll; y < DESCENT_H + 600; y += 600) {
          ctx.drawImage(this.wall, x0, y, 560, 600);
        }
        // Depth shade: the wall darkens toward the shaft's middle.
        ctx.globalAlpha = 0.55;
        ctx.fillStyle = '#000';
        if (side < 0) ctx.fillRect(380, -50, 180, 1000); else ctx.fillRect(1040, -50, 180, 1000);
        ctx.globalAlpha = 1;
        ctx.restore();
      }
      // Far wall (between), dimmer, slower.
      ctx.save();
      ctx.beginPath(); ctx.rect(560, 170, 480, 560); ctx.clip();
      const far = this.reduced ? 0 : (t * DESCENT.speed * 0.45) % 600;
      for (let y = 170 - 600 + far; y < 730 + 600; y += 600) ctx.drawImage(this.wall, 560, y, 480, 600);
      ctx.globalAlpha = 0.78; ctx.fillStyle = '#000'; ctx.fillRect(560, 170, 480, 560); ctx.globalAlpha = 1;
      ctx.restore();
    }

    // Light rising from below.
    ctx.globalCompositeOperation = 'lighter';
    if (this.glow) {
      const p = 0.85 + Math.sin(t * 1.7) * 0.15;
      ctx.globalAlpha = 0.55 * p;
      ctx.drawImage(this.glow, 800 - 700, 960 - 520, 1400, 1040);
      ctx.globalAlpha = 0.35;
      ctx.drawImage(this.glow, 800 - 260, 760 - 200, 520, 400);
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;

    // Spiral stair: steps turning around the shaft, nearer = lower and larger.
    const turn = this.reduced ? 0 : t * DESCENT.turn;
    for (let i = 0; i < DESCENT.steps; i++) {
      const a = turn + i * 0.62;
      const depth = ((i / DESCENT.steps + (this.reduced ? 0 : t * 0.12)) % 1);
      const y = 120 + depth * 860;
      const sc = 0.5 + depth * 1.1;
      const x = 800 + Math.sin(a) * 300 * sc;
      const front = Math.cos(a) > 0;
      if (!front) continue;
      ctx.globalAlpha = Math.min(1, depth * 2.2) * (0.6 + Math.cos(a) * 0.4);
      ctx.fillStyle = L.stone;
      ctx.fillRect(x - 70 * sc, y, 140 * sc, 16 * sc);
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fillRect(x - 70 * sc, y, 140 * sc, 3 * sc);
      ctx.fillStyle = '#000';
      ctx.globalAlpha *= 0.5;
      ctx.fillRect(x - 70 * sc, y + 16 * sc, 140 * sc, 10 * sc);
    }
    ctx.globalAlpha = 1;

    // Torches gliding up on the walls.
    for (let i = 0; i < DESCENT.torches; i++) {
      const y = ((i * 0.25 + (this.reduced ? 0.1 : t * 0.22)) % 1) * 1200 - 150;
      const left = i % 2 === 0;
      const x = left ? 250 : 1350;
      // Tapered handle, iron cup and its rim, then a leaning two-tone flame.
      ctx.fillStyle = '#3a2416';
      ctx.beginPath(); ctx.moveTo(x - 5, y + 6); ctx.lineTo(x + 5, y + 6); ctx.lineTo(x + 3, y + 40); ctx.lineTo(x - 3, y + 40); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#2b2a33';
      ctx.beginPath(); ctx.moveTo(x - 11, y - 1); ctx.lineTo(x + 11, y - 1); ctx.quadraticCurveTo(x + 9, y + 9, x, y + 9); ctx.quadraticCurveTo(x - 9, y + 9, x - 11, y - 1); ctx.fill();
      ctx.fillStyle = '#54525e';
      ctx.fillRect(x - 11, y - 2, 22, 3);
      ctx.globalCompositeOperation = 'lighter';
      const f = 0.85 + Math.sin(t * 11 + i * 2) * 0.15;
      const lean = Math.sin(t * 3.1 + i * 1.7) * 3;
      if (this.torch) { ctx.globalAlpha = 0.9; ctx.drawImage(this.torch, x - 110 * f, y - 120 * f, 220 * f, 220 * f); }
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#ff7a2e';
      ctx.beginPath(); ctx.moveTo(x - 9, y - 2); ctx.bezierCurveTo(x - 10, y - 18 * f, x + lean - 2, y - 26 * f, x + lean, y - 38 * f);
      ctx.bezierCurveTo(x + lean + 2, y - 26 * f, x + 10, y - 18 * f, x + 9, y - 2); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ffd27a';
      ctx.beginPath(); ctx.moveTo(x - 5, y - 2); ctx.bezierCurveTo(x - 6, y - 12 * f, x + lean * 0.6 - 1, y - 17 * f, x + lean * 0.6, y - 25 * f);
      ctx.bezierCurveTo(x + lean * 0.6 + 1, y - 17 * f, x + 6, y - 12 * f, x + 5, y - 2); ctx.closePath(); ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
    }

    // Motes drifting up in the light.
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = L.spark;
    const dt = 1 / 60;
    for (let i = 0; i < DESCENT.motes; i++) {
      if (!this.reduced) { this.my[i] -= this.mv[i] * dt; if (this.my[i] < -10) this.my[i] = DESCENT_H + 10; }
      ctx.globalAlpha = 0.25 + (this.my[i] / DESCENT_H) * 0.5;
      ctx.fillRect(this.mx[i], this.my[i], 2.5, 2.5);
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;

    // Opening brush wipe: a gold stroke sweeps across and leaves the shaft.
    const u = this.reduced ? 1 : ease(t / DESCENT.wipeSec);
    if (u < 1) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = '#0b0a0c';
      const edge = -0.2 * W + u * 1.4 * W;
      ctx.beginPath();
      ctx.moveTo(edge, 0);
      ctx.lineTo(W, 0); ctx.lineTo(W, H);
      ctx.lineTo(edge - 0.25 * W, H);
      ctx.closePath();
      ctx.fill();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = '#ffcf7a';
      ctx.globalAlpha = 0.85 * (1 - u * 0.6);
      ctx.lineWidth = Math.max(6, W * 0.012);
      ctx.beginPath(); ctx.moveTo(edge, 0); ctx.lineTo(edge - 0.25 * W, H); ctx.stroke();
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
    }
  }
}
