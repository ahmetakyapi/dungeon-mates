// Doors, stairs and chests: the tiles that change during a floor.
//
// Each look is pre-rendered once at painted density; a frame only picks the
// right canvas (and, for gates, an animation step) and blits it. Glows are
// queued during the tile pass and drawn after the light map (`renderGlows`) so
// an open stairwell or a rare chest stays bright in a dark room.
import type { GameState, TileType } from '../../../shared/types';
import { TILE_SIZE } from '../../../shared/types';
import { HD } from './PaintedWorld';
import { softLight } from './Lighting';

const T = TILE_SIZE;
const GATE_STEPS = 8;
const MAX_GLOWS = 48;

const GLOW_STAIRS = 0;
const GLOW_CHEST = 1;
const GLOW_CHEST_RARE = 2;
const GLOW_SEAL = 3;
const GLOW_LOCK = 4;

/** [item-art] Chests are painted finer than doors and stairs: they are looked at up close and drawn again in the hi-res pass. */
const CHEST_HD = 8;

function canvas(w: number, h: number, hd = HD): [HTMLCanvasElement, CanvasRenderingContext2D] | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w * hd; c.height = h * hd;
  const g = c.getContext('2d');
  if (!g) return null;
  g.scale(hd, hd);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  return [c, g];
}

function lin(g: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, stops: ReadonlyArray<readonly [number, string]>): CanvasGradient {
  const gr = g.createLinearGradient(x0, y0, x1, y1);
  for (const [o, c] of stops) gr.addColorStop(o, c);
  return gr;
}

function glowSprite(rgb: string): HTMLCanvasElement | null {
  const made = canvas(32, 32);
  if (!made) return null;
  const [c, g] = made;
  const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  gr.addColorStop(0, `rgba(${rgb},0.85)`);
  gr.addColorStop(0.35, `rgba(${rgb},0.35)`);
  gr.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = gr;
  g.fillRect(0, 0, 32, 32);
  return c;
}

/** Sandık açılışı (sn, px). Sunucu karoyu hemen zemine çevirir; açılan sandık burada bir süre daha görünür. */
const CHEST_OPEN = {
  slots: 6,
  shakeEnd: 0.12,
  lidEnd: 0.34,
  beamEnd: 1.5,
  fadeStart: 2.2,
  life: 2.8,
  /** Kapağın arka menteşede döndüğü en büyük açı (radyan). */
  lidAngle: Math.PI * 0.62,
  beamW: 11,
  beamH: 46,
  sparks: 7,
} as const;

export class Features {
  /** Per door tile: how far open its gate is (0 shut … 1 open), eased per frame. */
  private readonly gate = new Map<number, number>();
  /** Door tiles last seen as the boss seal, so the seal (not a portcullis) lifts. */
  private readonly sealMark = new Set<number>();
  private floorKey = 0;
  private stairsOpen = false;
  private time = 0;

  private gateFront: HTMLCanvasElement[] = [];
  private gateSide: HTMLCanvasElement[] = [];
  private sealFront: HTMLCanvasElement[] = [];
  private sealSide: HTMLCanvasElement[] = [];
  /** Open doorway looks: [front leaf left, front leaf right, front bare, side leaf up, side leaf down, side bare]. */
  private open: HTMLCanvasElement[] = [];
  private stairs: HTMLCanvasElement | null = null;
  private chest: HTMLCanvasElement | null = null;
  private chestRare: HTMLCanvasElement | null = null;
  private readonly glows: Array<HTMLCanvasElement | null> = [];
  private built = false;
  /** [chest-open] Açılan sandıklar: sabit havuz (karo, başlangıç, nadirlik). */
  private readonly ocX = new Int16Array(CHEST_OPEN.slots);
  private readonly ocY = new Int16Array(CHEST_OPEN.slots);
  private readonly ocT = new Float32Array(CHEST_OPEN.slots);
  private readonly ocRare = new Uint8Array(CHEST_OPEN.slots);
  private readonly ocOn = new Uint8Array(CHEST_OPEN.slots);
  private ocNext = 0;

  /** [item-art] Chests drawn this frame, replayed at screen resolution in the hi-res pass. */
  private readonly chX = new Int16Array(MAX_GLOWS);
  private readonly chY = new Int16Array(MAX_GLOWS);
  private readonly chRare = new Uint8Array(MAX_GLOWS);
  private chN = 0;

  // Glow queue (preallocated)
  private readonly gx = new Float32Array(MAX_GLOWS);
  private readonly gy = new Float32Array(MAX_GLOWS);
  private readonly gk = new Uint8Array(MAX_GLOWS);
  private gn = 0;

  /** Call once per frame before the tile pass. */
  begin(state: GameState, key: number, dt: number): void {
    if (key !== this.floorKey) {
      this.floorKey = key;
      this.gate.clear();
      this.sealMark.clear();
      this.ocOn.fill(0);
    }
    this.time += dt;
    this.gn = 0;
    this.chN = 0;
    let open = true;
    const rooms = state.dungeon.rooms;
    for (let i = 0; i < rooms.length; i++) {
      const r = rooms[i];
      if (!r.cleared && !r.isStartRoom) { open = false; break; }
    }
    this.stairsOpen = open;
    if (!this.built) this.build();
  }

  /**
   * [item-art] Draw this frame's chests again into the hi-res overlay (world
   * coordinates, same transform as the frame), only those on a lit tile — the
   * fog would have hidden the rest.
   */
  renderChestsOver(ctx: CanvasRenderingContext2D, camX: number, camY: number, lit: (x: number, y: number) => boolean): void {
    for (let i = 0; i < this.chN; i++) {
      const tx = this.chX[i], ty = this.chY[i];
      if (!lit(tx, ty)) continue;
      const spr = this.chRare[i] ? this.chestRare : this.chest;
      if (spr) ctx.drawImage(spr, tx * T - camX, ty * T - camY - 2, T, T + 2);
    }
  }

  get isStairsOpen(): boolean {
    return this.stairsOpen;
  }

  /**
   * Draw a feature tile at screen (sx, sy). Returns false for tile types this
   * module does not draw (the caller falls back to SpriteRenderer).
   */
  drawTile(
    ctx: CanvasRenderingContext2D, state: GameState, tile: TileType, tx: number, ty: number,
    sx: number, sy: number, dt: number,
  ): boolean {
    if (tile !== 'door' && tile !== 'door_locked' && tile !== 'door_sealed' && tile !== 'stairs' && tile !== 'chest') return false;
    const tiles = state.dungeon.tiles;
    const x = Math.floor(sx), y = Math.floor(sy);
    if (tile === 'stairs') {
      if (this.stairs) ctx.drawImage(this.stairs, x, y, T, T);
      this.queue(tx * T + T / 2, ty * T + T / 2, GLOW_STAIRS);
      return true;
    }
    if (tile === 'chest') {
      const rare = this.chestIsRare(state, tx, ty);
      const spr = rare ? this.chestRare : this.chest;
      // a little bob of the lid glint is in the glow; the chest itself sits still
      if (spr) ctx.drawImage(spr, x, y - 2, T, T + 2);
      if (this.chN < MAX_GLOWS) { this.chX[this.chN] = tx; this.chY[this.chN] = ty; this.chRare[this.chN] = rare ? 1 : 0; this.chN++; }
      this.queue(tx * T + T / 2, ty * T + T / 2 + 2, rare ? GLOW_CHEST_RARE : GLOW_CHEST);
      return true;
    }
    // Doors: which way does the wall run?
    const l = tiles[ty]?.[tx - 1], r = tiles[ty]?.[tx + 1];
    const front = l === 'wall' || r === 'wall' || isDoor(l) || isDoor(r);
    const idx = ty * 4096 + tx;
    const target = tile === 'door' ? 1 : 0;
    let o = this.gate.get(idx);
    if (o === undefined) { o = target; this.gate.set(idx, o); }
    if (o !== target) {
      const step = dt * 3.2;
      o = o < target ? Math.min(target, o + step) : Math.max(target, o - step);
      this.gate.set(idx, o);
    }
    const sealed = tile === 'door_sealed' || (tile === 'door' && o < 1 && this.wasSeal(idx));
    if (tile === 'door_sealed') this.sealMark.add(idx);
    else if (tile === 'door_locked') this.sealMark.delete(idx);
    if (o >= 1) {
      // The leaf folds back against whichever side is wall, so a double door
      // opens outward instead of leaving two planks in the middle.
      let look: number;
      if (front) look = l === 'wall' ? 0 : r === 'wall' ? 1 : 2;
      else {
        const u = tiles[ty - 1]?.[tx], d = tiles[ty + 1]?.[tx];
        look = u === 'wall' ? 3 : d === 'wall' ? 4 : 5;
      }
      const spr = this.open[look];
      if (spr) ctx.drawImage(spr, x, y, T, T);
      if (o >= 1 && tile === 'door') this.sealMark.delete(idx);
      return true;
    }
    const step = Math.min(GATE_STEPS - 1, Math.floor(o * GATE_STEPS));
    const set = sealed ? (front ? this.sealFront : this.sealSide) : (front ? this.gateFront : this.gateSide);
    const spr = set[step];
    if (spr) ctx.drawImage(spr, x, y - (front ? 0 : 0), T, T);
    if (o < 0.5) this.queue(tx * T + T / 2, ty * T + (front ? T - 2 : T / 2), sealed ? GLOW_SEAL : GLOW_LOCK);
    return true;
  }

  private wasSeal(idx: number): boolean {
    return this.sealMark.has(idx);
  }

  private chestIsRare(state: GameState, tx: number, ty: number): boolean {
    const rooms = state.dungeon.rooms;
    for (let i = 0; i < rooms.length; i++) {
      const r = rooms[i];
      if (tx >= r.x && tx < r.x + r.width && ty >= r.y && ty < r.y + r.height) return r.category === 'treasure' || r.category === 'champion';
    }
    return false;
  }

  /**
   * [chest-open] Sandık açıldı (game:chest_opened, karo koordinatı). Nadirlik
   * odanın türünden: hazine, şampiyon ve bulmaca sandıkları altın.
   */
  openChest(state: GameState, tx: number, ty: number): void {
    const i = this.ocNext;
    this.ocNext = (i + 1) % CHEST_OPEN.slots;
    this.ocX[i] = tx; this.ocY[i] = ty; this.ocT[i] = this.time; this.ocOn[i] = 1;
    let rare = 0;
    const rooms = state.dungeon.rooms;
    for (let r = 0; r < rooms.length; r++) {
      const rm = rooms[r];
      if (tx >= rm.x && tx < rm.x + rm.width && ty >= rm.y && ty < rm.y + rm.height) {
        rare = rm.category === 'treasure' || rm.category === 'champion' || rm.category === 'puzzle' ? 1 : 0;
        break;
      }
    }
    this.ocRare[i] = rare;
  }

  /** Açılan sandıkların gövdesi, dönen kapağı, ışık huzmesi ve kıvılcımları (zemin katmanı, ganimetin altında). */
  renderOpening(ctx: CanvasRenderingContext2D, camX: number, camY: number, effects: boolean): void {
    const C = CHEST_OPEN;
    for (let i = 0; i < C.slots; i++) {
      if (!this.ocOn[i]) continue;
      const age = this.time - this.ocT[i];
      if (age > C.life || age < 0) { this.ocOn[i] = 0; continue; }
      const rare = this.ocRare[i] === 1;
      const spr = rare ? this.chestRare : this.chest;
      if (!spr) continue;
      const x = this.ocX[i] * T - camX;
      const y = this.ocY[i] * T - camY - 2;
      const fade = age < C.fadeStart ? 1 : 1 - (age - C.fadeStart) / (C.life - C.fadeStart);
      const jitter = age < C.shakeEnd ? Math.sin(age * 140) * 0.8 : 0;
      const lidP = age < C.shakeEnd ? 0 : Math.min(1, (age - C.shakeEnd) / (C.lidEnd - C.shakeEnd));
      // ease-out back: kapak biraz fazla açılıp oturur
      const e = lidP === 1 ? 1 : 1 + 2.2 * Math.pow(lidP - 1, 3) + 1.2 * Math.pow(lidP - 1, 2);
      const hingeY = y + 3.6;
      ctx.globalAlpha = fade;
      // Gövde (kaynak resmin alt kısmı)
      ctx.drawImage(spr, 0, 8.4 * CHEST_HD, T * CHEST_HD, (T + 2 - 8.4) * CHEST_HD, x + jitter, y + 8.4, T, T + 2 - 8.4);
      // İç ışık: açılınca ağız parlar
      if (lidP > 0) {
        const glow = this.glows[rare ? GLOW_CHEST_RARE : GLOW_CHEST];
        const beamA = age < C.beamEnd ? Math.min(1, lidP * 1.5) : Math.max(0, 1 - (age - C.beamEnd) / 0.6);
        if (glow && beamA > 0) {
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = fade * beamA;
          ctx.drawImage(glow, x - 4, y + 3, T + 8, 12);
          if (effects) {
            const bh = C.beamH * (0.6 + 0.4 * lidP);
            const bw = C.beamW * (rare ? 1.3 : 1) * (1 + Math.sin(age * 9) * 0.06);
            ctx.globalAlpha = fade * beamA * (rare ? 0.95 : 0.7);
            ctx.drawImage(glow, x + T / 2 - bw / 2, y + 9 - bh, bw, bh);
            ctx.drawImage(glow, x + T / 2 - bw / 4, y + 9 - bh * 0.8, bw / 2, bh * 0.8);
            // Yükselen kıvılcımlar: indisten türetilmiş yörünge, nesne yok
            for (let k = 0; k < C.sparks; k++) {
              const ph = (age * (0.7 + (k % 3) * 0.18) + k * 0.37) % 1;
              const sx = x + T / 2 + Math.sin(k * 2.3 + age * 3) * (3 + (k % 4) * 1.4);
              const sy = y + 8 - ph * 34;
              const sz = 3.2 * (1 - ph);
              ctx.globalAlpha = fade * beamA * (1 - ph);
              ctx.drawImage(glow, sx - sz, sy - sz, sz * 2, sz * 2);
            }
          }
          ctx.globalCompositeOperation = 'source-over';
          ctx.globalAlpha = fade;
        }
      }
      // Kapak: arka menteşe çevresinde döner; cos < 0 olunca içi yukarı bakar
      const c = Math.cos(e * C.lidAngle);
      ctx.save();
      ctx.translate(x + T / 2 + jitter, hingeY - lidP * 1.2);
      ctx.scale(1, c === 0 ? 0.001 : c);
      ctx.drawImage(spr, 0, 0, T * CHEST_HD, 8.6 * CHEST_HD, -T / 2, -3.6, T, 8.6);
      ctx.restore();
      ctx.globalAlpha = 1;
    }
  }

  private queue(wx: number, wy: number, kind: number): void {
    if (this.gn >= MAX_GLOWS) return;
    this.gx[this.gn] = wx; this.gy[this.gn] = wy; this.gk[this.gn] = kind;
    this.gn++;
  }

  /** Additive glows over the lit world: open stairwell, chests, gate runes. */
  renderGlows(ctx: CanvasRenderingContext2D, camX: number, camY: number, quality: number): void {
    if (this.gn === 0) return;
    const t = this.time;
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < this.gn; i++) {
      const k = this.gk[i];
      const x = this.gx[i] - camX, y = this.gy[i] - camY;
      const spr = this.glows[k];
      if (!spr) continue;
      let r: number, a: number;
      if (k === GLOW_STAIRS) {
        if (!this.stairsOpen) { r = 12; a = 0.18; }
        else { r = 26 + Math.sin(t * 2.4) * 3; a = 0.55 + Math.sin(t * 2.4) * 0.15; }
      } else if (k === GLOW_CHEST_RARE) { r = 18 + Math.sin(t * 3 + i) * 2; a = 0.5 + Math.sin(t * 3 + i) * 0.12; }
      else if (k === GLOW_CHEST) { r = 13; a = 0.26 + Math.sin(t * 2 + i) * 0.06; }
      else if (k === GLOW_SEAL) { r = 14; a = 0.45 + Math.sin(t * 3.4) * 0.2; }
      else { r = 9; a = 0.3 + Math.sin(t * 5 + i) * 0.08; }
      ctx.globalAlpha = Math.max(0, Math.min(1, a));
      ctx.drawImage(spr, x - r, y - r, r * 2, r * 2);
      // Rising motes above an open stairwell (procedural, no allocation).
      if (k === GLOW_STAIRS && this.stairsOpen && quality > 0) {
        for (let m = 0; m < 6; m++) {
          const ph = (t * 0.45 + m / 6) % 1;
          const mx = x + Math.sin(m * 2.1 + t * 1.3) * 5;
          const my = y + 3 - ph * 18;
          ctx.globalAlpha = (1 - ph) * 0.8;
          ctx.fillStyle = m % 2 === 0 ? '#bfeaff' : '#ffe2a0';
          ctx.beginPath();
          ctx.arc(mx, my, 0.6, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      // A rare chest throws an occasional glint.
      if (k === GLOW_CHEST_RARE && quality > 0) {
        const ph = (t * 0.7 + i * 0.37) % 1;
        if (ph < 0.12) {
          const s = 1 - Math.abs(ph - 0.06) / 0.06;
          ctx.globalAlpha = s;
          ctx.fillStyle = '#fff6d0';
          // four-point star, not a pixel cross
          const gx = x + 3.5;
          const gy = y - 5.5;
          const L = 1.6 + s * 1.4;
          ctx.beginPath();
          ctx.moveTo(gx, gy - L);
          ctx.quadraticCurveTo(gx, gy, gx + L, gy);
          ctx.quadraticCurveTo(gx, gy, gx, gy + L);
          ctx.quadraticCurveTo(gx, gy, gx - L, gy);
          ctx.quadraticCurveTo(gx, gy, gx, gy - L);
          ctx.fill();
        }
      }
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  /** Add this frame's feature lights into the light map (additive context). */
  addLights(l: CanvasRenderingContext2D, ox: number, oy: number): void {
    for (let i = 0; i < this.gn; i++) {
      const k = this.gk[i];
      let color: string, radius: number, intensity: number;
      if (k === GLOW_STAIRS) {
        if (this.stairsOpen) { color = '#8fd8ff'; radius = 70; intensity = 0.75 + Math.sin(this.time * 2.4) * 0.1; }
        else { color = '#7a86c0'; radius = 26; intensity = 0.25; }
      } else if (k === GLOW_CHEST_RARE) { color = '#ffcf6a'; radius = 42; intensity = 0.6; }
      else if (k === GLOW_CHEST) { color = '#ffcf8a'; radius = 28; intensity = 0.35; }
      else if (k === GLOW_SEAL) { color = '#ff5a6a'; radius = 30; intensity = 0.45; }
      else continue;
      const spr = softLight(color);
      if (!spr) continue;
      l.globalAlpha = intensity;
      l.drawImage(spr, this.gx[i] + ox - radius, this.gy[i] + oy - radius, radius * 2, radius * 2);
    }
    l.globalAlpha = 1;
  }

  // -------------------------------------------------------------------------
  // Pre-rendered looks
  // -------------------------------------------------------------------------

  private build(): void {
    if (typeof document === 'undefined') return;
    this.built = true;
    for (let s = 0; s < GATE_STEPS; s++) {
      const o = s / GATE_STEPS;
      this.gateFront.push(paintGate(true, o, false));
      this.gateSide.push(paintGate(false, o, false));
      this.sealFront.push(paintGate(true, o, true));
      this.sealSide.push(paintGate(false, o, true));
    }
    this.open = [paintOpen(true, 0), paintOpen(true, 1), paintOpen(true, -1), paintOpen(false, 0), paintOpen(false, 1), paintOpen(false, -1)];
    this.stairs = paintStairs();
    this.chest = paintChest(false);
    this.chestRare = paintChest(true);
    this.glows[GLOW_STAIRS] = glowSprite('140,210,255');
    this.glows[GLOW_CHEST] = glowSprite('255,200,120');
    this.glows[GLOW_CHEST_RARE] = glowSprite('255,190,70');
    this.glows[GLOW_SEAL] = glowSprite('255,70,90');
    this.glows[GLOW_LOCK] = glowSprite('255,150,60');
  }
}

function isDoor(t: TileType | undefined): boolean {
  return t === 'door' || t === 'door_locked' || t === 'door_sealed';
}

/**
 * Open doorway: a worn threshold and the door leaf folded back against the
 * jamb. `side` 0 puts the leaf on the left (front) / top (side) jamb, 1 on the
 * right / bottom, -1 leaves the opening bare (middle of a double door).
 */
function paintOpen(front: boolean, side: number): HTMLCanvasElement {
  const made = canvas(T, T);
  if (!made) return document.createElement('canvas');
  const [c, g] = made;
  const plank = (x: number, y: number, w: number, h: number, vertical: boolean): void => {
    g.fillStyle = 'rgba(0,0,0,0.38)';
    if (vertical) g.fillRect(x + (side === 0 ? w : -1.4), y + 0.6, 1.4, h);
    else g.fillRect(x + 0.6, y + (side === 0 ? h : -1.4), w, 1.4);
    g.fillStyle = vertical
      ? lin(g, x, 0, x + w, 0, [[0, '#5a3a1e'], [0.5, '#8a5e34'], [1, '#4a2e16']])
      : lin(g, 0, y, 0, y + h, [[0, '#5a3a1e'], [0.5, '#8a5e34'], [1, '#4a2e16']]);
    g.fillRect(x, y, w, h);
    g.fillStyle = '#9aa0aa';
    if (vertical) { g.fillRect(x, y + 2.5, w, 0.8); g.fillRect(x, y + h - 3.3, w, 0.8); }
    else { g.fillRect(x + 2.5, y, 0.8, h); g.fillRect(x + w - 3.3, y, 0.8, h); }
    g.fillStyle = 'rgba(255,230,190,0.18)';
    if (vertical) g.fillRect(x + 0.4, y, 0.5, h); else g.fillRect(x, y + 0.4, w, 0.5);
  };
  if (front) {
    g.fillStyle = lin(g, 0, 13, 0, 16, [[0, 'rgba(160,150,140,0.4)'], [1, 'rgba(30,28,34,0.5)']]);
    g.fillRect(0, 13.6, 16, 2.4);
    if (side === 0) plank(0.3, 1.5, 2.6, 12, true);
    else if (side === 1) plank(13.1, 1.5, 2.6, 12, true);
  } else {
    g.fillStyle = 'rgba(150,140,130,0.22)';
    g.fillRect(0, 0, 1.4, 16); g.fillRect(14.6, 0, 1.4, 16);
    if (side === 0) plank(2, 0.3, 12, 2.6, false);
    else if (side === 1) plank(2, 13.1, 12, 2.6, false);
  }
  return c;
}

/**
 * A portcullis (encounter lock) or the boss seal, `o` of the way open. Bars
 * retract upward into the lintel; the seal's runes glow in the floor's red.
 */
function paintGate(front: boolean, o: number, seal: boolean): HTMLCanvasElement {
  const made = canvas(T, T);
  if (!made) return document.createElement('canvas');
  const [c, g] = made;
  const lift = o * 15;
  g.save();
  g.beginPath(); g.rect(0, 0, 16, 16); g.clip();
  if (front) {
    // dark passage behind
    g.fillStyle = 'rgba(6,6,12,0.55)';
    g.fillRect(1, 0, 14, 16);
    if (seal) {
      // heavy slab with bands and a sigil
      g.fillStyle = lin(g, 0, -lift, 0, 16 - lift, [[0, '#4a4256'], [1, '#221c2a']]);
      g.fillRect(0.5, -lift, 15, 16);
      g.fillStyle = 'rgba(0,0,0,0.35)';
      for (let y = 3; y < 16; y += 4.5) g.fillRect(0.5, y - lift, 15, 1);
      g.fillStyle = '#6a5c7a';
      for (const [x, y] of [[2, 2], [13, 2], [2, 13], [13, 13]] as const) g.fillRect(x, y - lift, 1, 1);
      g.strokeStyle = '#ff5a6a'; g.lineWidth = 0.7; g.shadowColor = '#ff3a50'; g.shadowBlur = 2.5;
      g.beginPath(); g.arc(8, 8 - lift, 3.2, 0, Math.PI * 2); g.stroke();
      g.beginPath(); g.moveTo(8, 4.2 - lift); g.lineTo(8, 11.8 - lift); g.moveTo(5, 8 - lift); g.lineTo(11, 8 - lift); g.stroke();
      g.shadowBlur = 0;
    } else {
      // iron bars
      for (let x = 2; x <= 14; x += 3) {
        g.fillStyle = lin(g, x - 0.8, 0, x + 0.8, 0, [[0, '#8a909c'], [0.5, '#4a4e58'], [1, '#22242a']]);
        g.fillRect(x - 0.8, -lift, 1.6, 15.2);
        // spikes
        g.beginPath(); g.moveTo(x - 0.8, 15.2 - lift); g.lineTo(x, 16.4 - lift); g.lineTo(x + 0.8, 15.2 - lift); g.closePath();
        g.fillStyle = '#5a5e68'; g.fill();
      }
      g.fillStyle = lin(g, 0, 0, 0, 2, [[0, '#7a808a'], [1, '#30333a']]);
      g.fillRect(0.5, 4 - lift, 15, 1.4); g.fillRect(0.5, 10.5 - lift, 15, 1.4);
    }
    // lintel shadow over the retracting gate
    g.fillStyle = lin(g, 0, 0, 0, 3, [[0, 'rgba(0,0,0,0.6)'], [1, 'rgba(0,0,0,0)']]);
    g.fillRect(0, 0, 16, 3);
  } else {
    // Side view: the gate crosses the passage as a vertical band in the middle.
    const h = 16 - lift;
    g.fillStyle = 'rgba(0,0,0,0.4)';
    g.fillRect(8.6, 0, 3, h); // cast shadow
    if (seal) {
      g.fillStyle = lin(g, 5, 0, 11, 0, [[0, '#5a5068'], [1, '#221c2a']]);
      g.fillRect(5, 0, 6, h);
      g.fillStyle = '#ff5a6a'; g.shadowColor = '#ff3a50'; g.shadowBlur = 2.5;
      for (let y = 3; y < h - 1; y += 4) g.fillRect(7.6, y, 0.9, 2);
      g.shadowBlur = 0;
    } else {
      g.fillStyle = lin(g, 6, 0, 10, 0, [[0, '#9aa0ac'], [0.5, '#50545e'], [1, '#22242a']]);
      g.fillRect(6.2, 0, 3.6, h);
      g.fillStyle = 'rgba(0,0,0,0.45)';
      for (let y = 2; y < h; y += 3) g.fillRect(6.2, y, 3.6, 0.6);
      g.fillStyle = '#c8ccd6';
      g.fillRect(6.6, 0, 0.6, h);
    }
  }
  g.restore();
  return c;
}

/** Stairwell down: a stone rim around steps that fall away into the dark. */
function paintStairs(): HTMLCanvasElement {
  const made = canvas(T, T);
  if (!made) return document.createElement('canvas');
  const [c, g] = made;
  // rim
  g.fillStyle = lin(g, 0, 0, 16, 16, [[0, '#8a8698'], [1, '#3a3848']]);
  g.fillRect(0.5, 0.5, 15, 15);
  // pit
  g.fillStyle = '#06060c';
  g.fillRect(2, 2, 12, 12);
  // steps: each lower and darker
  for (let i = 0; i < 5; i++) {
    const y = 2.2 + i * 2.4;
    const shadeTop = 150 - i * 26, shadeBot = 90 - i * 18;
    g.fillStyle = lin(g, 0, y, 0, y + 2.2, [[0, `rgb(${shadeTop},${shadeTop - 6},${shadeTop + 8})`], [1, `rgb(${shadeBot},${shadeBot - 4},${shadeBot + 6})`]]);
    g.fillRect(2 + i * 0.6, y, 12 - i * 1.6, 1.9);
    g.fillStyle = 'rgba(0,0,0,0.55)';
    g.fillRect(2 + i * 0.6, y + 1.9, 12 - i * 1.6, 0.5);
  }
  // depth fade at the bottom
  g.fillStyle = lin(g, 0, 8, 0, 14, [[0, 'rgba(6,6,12,0)'], [1, 'rgba(6,6,12,0.95)']]);
  g.fillRect(2, 8, 12, 6);
  // rim highlight and corner studs
  g.strokeStyle = 'rgba(230,226,240,0.35)'; g.lineWidth = 0.5;
  g.strokeRect(1, 1, 14, 14);
  g.fillStyle = '#b8b4c8';
  for (const [x, y] of [[1, 1], [14, 1], [1, 14], [14, 14]] as const) g.fillRect(x - 0.4, y - 0.4, 1, 1);
  return c;
}

/**
 * Treasure chest; the rare one is dark lacquered wood with gold trim and a gem
 * lock. [item-art] Painted at CHEST_HD: planks with grain, iron bands with
 * rivets, a domed lid, a lock plate, rim light and a dark outline. The lid
 * (y < 8.6) and body (y ≥ 8.4) are cut apart by the opening animation.
 */
function paintChest(rare: boolean): HTMLCanvasElement {
  const made = canvas(T, T + 2, CHEST_HD);
  if (!made) return document.createElement('canvas');
  const [c, g] = made;
  const OUT = 'rgba(14,9,8,0.95)';
  // contact shadow
  const sh = g.createRadialGradient(8, 16, 0, 8, 16, 8);
  sh.addColorStop(0, 'rgba(4,4,10,0.7)'); sh.addColorStop(1, 'rgba(4,4,10,0)');
  g.fillStyle = sh; g.fillRect(0, 12.5, 16, 5.5);
  const wood = rare ? ['#8a3448', '#5a1a2c', '#2c0c16'] : ['#c08850', '#8a5a30', '#4a2c14'];
  const grain = rare ? 'rgba(20,4,10,0.45)' : 'rgba(50,26,8,0.45)';
  const metal = rare ? ['#fff0b0', '#e2a830', '#8a5a10'] : ['#e4e8ee', '#9aa0aa', '#4a4e58'];
  // ---- body (front face) ----
  const bodyG = g.createLinearGradient(0, 8.4, 0, 16);
  bodyG.addColorStop(0, wood[1]); bodyG.addColorStop(1, wood[2]);
  g.fillStyle = bodyG;
  g.beginPath(); g.roundRect(1.6, 8.4, 12.8, 7.4, 0.8); g.fill();
  // planks + grain
  g.strokeStyle = grain; g.lineWidth = 0.35;
  for (const y of [10.9, 13.4]) { g.beginPath(); g.moveTo(1.8, y); g.lineTo(14.2, y); g.stroke(); }
  g.strokeStyle = 'rgba(255,230,190,0.12)'; g.lineWidth = 0.3;
  g.beginPath(); g.moveTo(2.4, 9.6); g.bezierCurveTo(5, 9.3, 7, 10, 9.6, 9.6); g.moveTo(6.2, 12.2); g.bezierCurveTo(8.4, 11.9, 10.6, 12.5, 13.4, 12.1); g.stroke();
  g.beginPath(); g.roundRect(1.6, 8.4, 12.8, 7.4, 0.8); g.lineWidth = 0.8; g.strokeStyle = OUT; g.stroke();
  // ---- lid (domed) ----
  const lidPath = (): void => {
    g.beginPath();
    g.moveTo(1.4, 8.8); g.lineTo(1.4, 5.8); g.bezierCurveTo(1.6, 2.2, 14.4, 2.2, 14.6, 5.8); g.lineTo(14.6, 8.8); g.closePath();
  };
  lidPath();
  const lidG = g.createLinearGradient(0, 2.6, 0, 8.8);
  lidG.addColorStop(0, wood[0]); lidG.addColorStop(1, wood[1]);
  g.fillStyle = lidG; g.fill();
  g.save(); lidPath(); g.clip();
  g.strokeStyle = grain; g.lineWidth = 0.35;
  g.beginPath(); g.moveTo(1.4, 6.2); g.bezierCurveTo(4, 4.4, 12, 4.4, 14.6, 6.2); g.stroke();
  // rim light on the dome
  g.strokeStyle = 'rgba(255,240,210,0.45)'; g.lineWidth = 0.7;
  g.beginPath(); g.moveTo(2.6, 5.2); g.bezierCurveTo(4.6, 3.3, 11.4, 3.3, 13.4, 5.2); g.stroke();
  g.restore();
  lidPath(); g.lineWidth = 0.8; g.strokeStyle = OUT; g.stroke();
  // lid edge band (seam between lid and body)
  const bandG = g.createLinearGradient(0, 7.9, 0, 9.3);
  bandG.addColorStop(0, metal[0]); bandG.addColorStop(0.5, metal[1]); bandG.addColorStop(1, metal[2]);
  g.fillStyle = bandG;
  g.beginPath(); g.roundRect(1.2, 7.9, 13.6, 1.3, 0.4); g.fill();
  g.lineWidth = 0.5; g.strokeStyle = OUT; g.stroke();
  // vertical iron straps over lid and body
  for (const x of [3.6, 11.2]) {
    const sG = g.createLinearGradient(x, 0, x + 1.3, 0);
    sG.addColorStop(0, metal[0]); sG.addColorStop(0.55, metal[1]); sG.addColorStop(1, metal[2]);
    g.fillStyle = sG;
    g.beginPath(); g.moveTo(x, 4); g.quadraticCurveTo(x + 0.65, 3.2, x + 1.3, 4); g.lineTo(x + 1.3, 15.8); g.lineTo(x, 15.8); g.closePath(); g.fill();
    g.lineWidth = 0.45; g.strokeStyle = OUT; g.stroke();
    // rivets
    g.fillStyle = metal[0];
    for (const y of [5.4, 10.2, 14.4]) { g.beginPath(); g.arc(x + 0.65, y, 0.32, 0, Math.PI * 2); g.fill(); }
  }
  // ---- lock plate ----
  const lockG = g.createLinearGradient(6.6, 7.4, 9.4, 11);
  lockG.addColorStop(0, metal[0]); lockG.addColorStop(0.5, metal[1]); lockG.addColorStop(1, metal[2]);
  g.fillStyle = lockG;
  g.beginPath(); g.moveTo(6.6, 7.6); g.lineTo(9.4, 7.6); g.lineTo(9.4, 10.2); g.lineTo(8, 11.2); g.lineTo(6.6, 10.2); g.closePath(); g.fill();
  g.lineWidth = 0.5; g.strokeStyle = OUT; g.stroke();
  if (rare) {
    const gem = g.createRadialGradient(7.8, 8.7, 0, 8, 9, 1);
    gem.addColorStop(0, '#e0fbff'); gem.addColorStop(0.5, '#38bdf8'); gem.addColorStop(1, '#0c4a6e');
    g.fillStyle = gem; g.beginPath(); g.arc(8, 9, 0.95, 0, Math.PI * 2); g.fill();
    g.lineWidth = 0.35; g.strokeStyle = OUT; g.stroke();
  } else {
    g.fillStyle = '#1a1210';
    g.beginPath(); g.arc(8, 8.8, 0.45, 0, Math.PI * 2); g.fill();
    g.fillRect(7.8, 8.9, 0.4, 1);
  }
  g.fillStyle = 'rgba(255,255,255,0.7)';
  g.beginPath(); g.arc(7.2, 8.1, 0.25, 0, Math.PI * 2); g.fill();
  return c;
}
