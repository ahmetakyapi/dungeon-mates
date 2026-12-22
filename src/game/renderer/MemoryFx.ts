// ==========================================
// Dungeon Mates — Köz Anısı [memory]
//
// `GameState.floor`daki `memory` parçası: sönmemiş bir köz. `active` olunca altı
// yüz yıl önceki iki kişi közün iki yanında ışıktan belirir; konuşan parlar, öteki
// söner, sözü `WorldText.speak` balonu olarak başının üstünde durur (son söz
// kahramanın başında). Metin `shared/lore.ts` → `FLOOR_MEMORIES`, sıra sunucudan.
// Figürler `public/art/cinema/` boyamaları, tek renge pişirilir; karede ayırma yok.
// ==========================================

import type { FloorPropState, GameState, MemoryVoice, PlayerState } from '../../../shared/types';
import { FLOOR_MEMORIES, MEMORY_CAST, TILE_SIZE } from '../../../shared/types';
import { hudBand } from './hudBand';
import type { WorldText } from './WorldText';

const T = TILE_SIZE;
/** Pişmiş figürün yüksekliği (px) ve ekrandaki boyu (mantıksal px). */
const BAKE_H = 220;
const FIGURE_H = 35;
/** Figürün közden yana uzaklığı ve közün üstünde duruşu (mantıksal px). */
const FIGURE_DX = 25;
const FIGURE_LIFT = 5;
/** Kahramanın balonu: ad etiketinin üstünde. */
const HERO_LIFT = 30;
/** Belirme / dağılma süresi (ms). */
const RISE_MS = 700;
/** Balonun satır başında açılışı (ms). */
const LINE_MS = 220;
const SPARKS = 9;

const EMBER = '#ff9a3c';
const EMBER_HOT = '#ffe2a8';
const GHOST_TINT = '#ffb868';
const SHADE_FILL = '#2a1710';
const SHADE_RIM = '#ffb35c';
const HERO_NAME = '#a8e6ff';
const GHOST_NAME = '#ffc987';

type Figure = { canvas: HTMLCanvasElement | null };
const figures = new Map<MemoryVoice, Figure>();

/** Boyamayı közün rengine çevir (`shade`: yüzü seçilmeyen gölge, ışık kenarlı); alt kenar dumana karışır. */
function bake(img: HTMLImageElement, shade: boolean): HTMLCanvasElement | null {
  const pad = 6;
  const h = BAKE_H;
  const w = Math.max(1, Math.round((img.naturalWidth / img.naturalHeight) * h));
  const c = document.createElement('canvas');
  c.width = w + pad * 2;
  c.height = h + pad * 2;
  const g = c.getContext('2d');
  if (!g) return null;
  g.imageSmoothingQuality = 'high';
  if (shade) {
    // Işık kenarı: figürün parlak kopyası sekiz yöne, üstüne koyu gövde.
    const s = document.createElement('canvas');
    s.width = w; s.height = h;
    const sg = s.getContext('2d');
    if (!sg) return null;
    sg.imageSmoothingQuality = 'high';
    sg.drawImage(img, 0, 0, w, h);
    sg.globalCompositeOperation = 'source-in';
    sg.fillStyle = SHADE_RIM;
    sg.fillRect(0, 0, w, h);
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      g.drawImage(s, pad + Math.cos(a) * 3.5, pad + Math.sin(a) * 3.5);
    }
    sg.fillStyle = SHADE_FILL;
    sg.fillRect(0, 0, w, h);
    g.drawImage(s, pad, pad);
    // Boyamanın ışığı hafifçe kalır: düz leke değil, karanlıkta duran biri.
    g.globalAlpha = 0.2;
    g.globalCompositeOperation = 'luminosity';
    g.drawImage(img, pad, pad, w, h);
    g.globalAlpha = 1;
  } else {
    g.drawImage(img, pad, pad, w, h);
    g.globalCompositeOperation = 'source-atop';
    g.globalAlpha = 0.72;
    g.fillStyle = GHOST_TINT;
    g.globalCompositeOperation = 'color';
    g.fillRect(0, 0, c.width, c.height);
    g.globalAlpha = 1;
    // `color` boş pikselleri de boyar: figürün kendi alfasıyla kes.
    g.globalCompositeOperation = 'destination-in';
    g.drawImage(img, pad, pad, w, h);
  }
  const fade = g.createLinearGradient(0, c.height * 0.62, 0, c.height - pad);
  fade.addColorStop(0, 'rgba(0,0,0,0)');
  fade.addColorStop(1, 'rgba(0,0,0,1)');
  g.globalCompositeOperation = 'destination-out';
  g.fillStyle = fade;
  g.fillRect(0, 0, c.width, c.height);
  return c;
}

function figure(v: MemoryVoice): HTMLCanvasElement | null {
  const hit = figures.get(v);
  if (hit) return hit.canvas;
  const f: Figure = { canvas: null };
  figures.set(v, f);
  const def = MEMORY_CAST[v];
  const img = new Image();
  img.decoding = 'async';
  img.onload = () => { f.canvas = bake(img, def.shade === true); };
  img.src = `/art/cinema/ch_${def.art}.webp`;
  return null;
}

/** Yumuşak ışık havuzu: bir kez pişer, ezilerek zemine serilir. */
let glowDot: HTMLCanvasElement | null = null;
function glow(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, alpha: number): void {
  if (!glowDot) {
    const c = document.createElement('canvas');
    c.width = 128; c.height = 128;
    const g = c.getContext('2d');
    if (!g) return;
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, 'rgba(255,196,110,1)');
    grad.addColorStop(0.35, 'rgba(255,146,58,0.55)');
    grad.addColorStop(1, 'rgba(255,120,40,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    glowDot = c;
  }
  ctx.globalAlpha = alpha;
  ctx.drawImage(glowDot, x - r, y - r * 0.52, r * 2, r * 1.04);
}

export class MemoryFx {
  /** Süren (ya da sönmekte olan) sahne: parça kimliği, belirme oranı, satırın başladığı an. */
  private propId = -1;
  private rise = 0;
  private line = -1;
  private lineAt = 0;
  private last = 0;

  /** Köz ve figürler: canavarlardan sonra, kahramanlardan önce. */
  render(ctx: CanvasRenderingContext2D, state: GameState, camX: number, camY: number, viewW: number, viewH: number, now: number, still: boolean): void {
    const dt = Math.min(100, Math.max(0, now - this.last));
    this.last = now;
    hudBand.scene = false;
    const p = findMemory(state);
    if (!p) { this.propId = -1; this.rise = 0; this.line = -1; return; }
    if (p.id !== this.propId) { this.propId = p.id; this.rise = 0; this.line = -1; }
    const def = FLOOR_MEMORIES[state.dungeon.currentFloor];
    if (!def) return;
    const active = p.status === 'active';
    if (active && p.line !== undefined && p.line !== this.line) { this.line = p.line; this.lineAt = now; }
    const who = this.line >= 0 && this.line < def.lines.length ? def.lines[this.line].who : 'hero';
    // Son söz kahramanın: anı o konuşurken dağılır, közün başında yalnız kalır.
    this.rise = Math.max(0, Math.min(1, this.rise + (active && who !== 'hero' ? dt : -dt) / RISE_MS));
    const sx = p.x * T - camX;
    const sy = p.y * T - camY;
    if (sx < -60 || sy < -60 || sx > viewW + 60 || sy > viewH + 60) return;
    hudBand.scene = active || this.rise > 0;
    // Oda görüş alanına girmeden önce indir: sahne başlayınca hazır olsun.
    const left = figure(def.cast[0]);
    const right = figure(def.cast[1]);
    const t = still ? 0 : now;
    this.drawEmber(ctx, p, sx, sy, t);
    if (this.rise <= 0) return;
    if (left) this.drawFigure(ctx, left, sx - FIGURE_DX, sy, 1, !active || who === def.cast[0], t, 0);
    if (right) this.drawFigure(ctx, right, sx + FIGURE_DX, sy, -1, !active || who === def.cast[1], t, 1.7);
    ctx.globalAlpha = 1;
  }

  /** Balon: figürün ya da kahramanın başının üstünde; `positions` kahramanların çizilen yeri (karo). */
  speak(text: WorldText, state: GameState, camX: number, camY: number, now: number, positions: ReadonlyMap<string, { x: number; y: number }>): void {
    const p = findMemory(state);
    if (!p || p.status !== 'active' || p.id !== this.propId || this.line < 0) return;
    const def = FLOOR_MEMORIES[state.dungeon.currentFloor];
    const l = def?.lines[this.line];
    if (!def || !l) return;
    const open = Math.min(1, (now - this.lineAt) / LINE_MS);
    if (l.who === 'hero') {
      const h: PlayerState | undefined = p.by ? state.players[p.by] : undefined;
      if (!h || !h.alive) return;
      const at = positions.get(h.id) ?? h.position;
      text.speak(at.x * T + T / 2 - camX, at.y * T - camY - HERO_LIFT, h.name, l.text, HERO_NAME, open);
      return;
    }
    const side = l.who === def.cast[0] ? -1 : 1;
    text.speak(p.x * T - camX + side * FIGURE_DX, p.y * T - camY - FIGURE_H - FIGURE_LIFT, MEMORY_CAST[l.who].name, l.text, GHOST_NAME, open * Math.min(1, this.rise * 1.6));
  }

  private drawEmber(ctx: CanvasRenderingContext2D, p: FloorPropState, sx: number, sy: number, t: number): void {
    const done = p.status === 'done';
    // Kül yatağı ve kömürler.
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = '#0c0807';
    ctx.beginPath();
    ctx.ellipse(sx, sy + 3, 9, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    const pulse = 0.5 + Math.sin(t * 0.0032) * 0.5;
    if (!done) {
      ctx.globalCompositeOperation = 'lighter';
      glow(ctx, sx, sy + 3, 22 + pulse * 4 + this.rise * 34, 0.42 + pulse * 0.14 + this.rise * 0.14);
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.globalAlpha = 1;
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.4;
      ctx.fillStyle = '#241814';
      ctx.beginPath();
      ctx.ellipse(sx + Math.cos(a) * 5, sy + 2.4 + Math.sin(a) * 2.2, 2.7, 1.9, a, 0, Math.PI * 2);
      ctx.fill();
    }
    if (done) {
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = '#8b7f76';
      ctx.beginPath();
      ctx.ellipse(sx, sy + 2, 4, 1.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      return;
    }
    ctx.fillStyle = EMBER;
    ctx.beginPath();
    ctx.ellipse(sx, sy + 1.6, 4.2, 2.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.6 + pulse * 0.4;
    ctx.fillStyle = EMBER_HOT;
    ctx.beginPath();
    ctx.ellipse(sx, sy + 1.2, 2.2, 1.3, 0, 0, Math.PI * 2);
    ctx.fill();
    // Kıvılcımlar: yukarı süzülür; sahne sürerken yükselir ve yayılır.
    const span = 20 + this.rise * 26;
    ctx.fillStyle = EMBER_HOT;
    for (let i = 0; i < SPARKS; i++) {
      const u = (t * 0.00042 + i * 0.377) % 1;
      const wide = 3 + this.rise * 24;
      ctx.globalAlpha = (1 - u) * 0.85;
      const s = 1.5 - u * 0.8;
      ctx.fillRect(sx + Math.sin(i * 2.4 + t * 0.0011) * wide * (0.3 + u), sy - u * span, s, s);
    }
    ctx.globalAlpha = 1;
  }

  /** Közün ışığından yükselen figür; `face` 1 sağa, -1 sola bakar (ikisi de köze döner). */
  private drawFigure(ctx: CanvasRenderingContext2D, img: HTMLCanvasElement, x: number, y: number, face: 1 | -1, speaking: boolean, t: number, phase: number): void {
    const k = this.rise * this.rise * (3 - 2 * this.rise);
    const h = FIGURE_H * (0.82 + 0.18 * k);
    const w = (img.width / img.height) * h;
    const bob = Math.sin(t * 0.0017 + phase) * 1.1;
    const cy = y + FIGURE_LIFT - FIGURE_LIFT * 2 * k + bob;
    ctx.save();
    ctx.translate(x, cy);
    ctx.scale(face, 1);
    ctx.imageSmoothingEnabled = true;
    ctx.globalAlpha = k * (speaking ? 0.95 : 0.62);
    ctx.drawImage(img, -w / 2, -h, w, h);
    if (speaking) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = k * 0.16;
      ctx.drawImage(img, -w / 2, -h, w, h);
    }
    ctx.restore();
  }
}

function findMemory(state: GameState): FloorPropState | null {
  const props = state.floor?.props;
  if (!props) return null;
  for (let i = 0; i < props.length; i++) if (props[i].kind === 'memory') return props[i];
  return null;
}
