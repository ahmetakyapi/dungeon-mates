// ==========================================
// Dungeon Mates — crisp in-world text
//
// The frame is laid out at 480×270 (360×240 on phones) and scaled up, so any
// text drawn into it comes out blocky or blurred next to the vector heroes.
// GameRenderer queues its words here instead (name tags, damage numbers,
// combat words, loot names, prompts) in logical screen coordinates, and after
// the frame has been scaled onto the visible canvas this pass draws them once,
// at the canvas's own density, with real fonts.
//
// Fixed pools, cached font strings and a width cache: a frame of text
// allocates nothing (measureText runs only for a string it has not seen).
// ==========================================

import { hudBand } from './hudBand';

const MAX = 96;

/** What a queued string is; decides its face, size clamp and decoration. */
export const TextKind = {
  /** Player name pill. */
  Tag: 0,
  /** Floating number. */
  Damage: 1,
  /** Critical hit number. */
  Crit: 2,
  /** Combat word ("Kırılma!"). */
  Label: 3,
  /** Small hit counter beside a merged number ("x4"). */
  Hits: 4,
  /** Item / weapon name over the ground. */
  Item: 5,
  /** Interaction pill: key cap + verb ("R Aç"). */
  Prompt: 6,
  /** Bare key cap ("R"). */
  Key: 7,
} as const;
export type TextKind = (typeof TextKind)[keyof typeof TextKind];

/** Logical size → CSS px clamp per kind: [min, max]. */
const CLAMP: ReadonlyArray<readonly [number, number]> = [
  [11.5, 15], // Tag
  [13, 24], // Damage
  [18, 34], // Crit
  [13, 24], // Label
  [10.5, 14], // Hits
  [10.5, 13], // Item (small: names only show near the hero)
  [12, 15.5], // Prompt
  [11, 14], // Key
];

const FAMILY_BODY = 0;
/**
 * Which face each kind uses. Everything speaks the menus' sans (Space
 * Grotesk): numbers and combat words in a heavy cut, so a hit reads as the
 * same product as the HUD and the menus, not as a pixel-font sticker.
 */
const KIND_FAMILY = [FAMILY_BODY, FAMILY_BODY, FAMILY_BODY, FAMILY_BODY, FAMILY_BODY, FAMILY_BODY, FAMILY_BODY, FAMILY_BODY];
const KIND_WEIGHT = ['600', '700', '700', '700', '700', '600', '600', '700'];
/** Em scale per kind (the body face is wide enough at 1). */
const KIND_EM = [1, 1, 1.02, 0.94, 1, 1, 1, 1];

/** Plate materials: the HUD's warm near-black and gold hairline. */
const PLATE = 'rgba(14,12,15,0.8)';
const PLATE_LOCAL = 'rgba(40,24,12,0.86)';
const PLATE_EDGE = 'rgba(201,164,104,0.36)';
/** The edge GameRenderer passed before tags had party colours: means "plain". */
const TAG_EDGE_PLAIN = 'rgba(148,163,184,0.28)';
const PLATE_EDGE_LOCAL = 'rgba(255,184,92,0.72)';
const PLATE_SHEEN = 'rgba(255,236,200,0.07)';
const SUB_TONE = 'rgba(179,171,158,0.92)';
const SUB_TONE_LOCAL = 'rgba(255,217,160,0.82)';
const KEY_FACE = '#2a2423';
const KEY_SHADOW = '#050406';
const KEY_INK = '#efe8dc';
/** [memory] Konuşma balonu: CSS px yazı boyları, en geniş satır, koyu levha ve parşömen mürekkep. */
const SPEECH_PX = 15.5;
const SPEECH_NAME_PX = 13;
const SPEECH_MAX_W = 270;
const SPEECH_PLATE = 'rgba(18,13,12,0.93)';
const SPEECH_INK = '#f3e9d6';
const NUMBER_EDGE = '#0b0807';
const CRIT_SHADOW = 'rgba(28,10,5,0.8)';
const CHAIN_TONE = '#ffd59a';
/** [hit-pop] Crit number burst: outer star and its hot core. */
const CRIT_BURST = '#f59e0b';
const CRIT_BURST_CORE = '#fff7d6';

/** [hit-pop] Eight-point star path round (cx, cy): spikes `r`, waist `r2`, turned by `rot`. No allocation. */
function starBurst(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, r2: number, rot: number): void {
  ctx.beginPath();
  for (let k = 0; k < 16; k++) {
    const a = rot + (k * Math.PI) / 8;
    const rr = (k & 1) === 0 ? r : r2;
    const x = cx + Math.cos(a) * rr;
    const y = cy + Math.sin(a) * rr * 0.8;
    if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
}
/** [font-cache] Reference size the number kinds are set in; the transform scales them to their px. */
const REF_PX = 48;
/** The chain tag's size against the number's (it was drawn in a 26-px reference font). */
const SUB_SCALE = Math.round(REF_PX * 0.55) / REF_PX;

export class WorldText {
  private n = 0;
  private readonly kind = new Uint8Array(MAX);
  private readonly x = new Float32Array(MAX);
  private readonly y = new Float32Array(MAX);
  private readonly size = new Float32Array(MAX);
  private readonly alpha = new Float32Array(MAX);
  private readonly text: string[] = new Array(MAX).fill('');
  private readonly sub: string[] = new Array(MAX).fill('');
  private readonly color: string[] = new Array(MAX).fill('#fff');
  private readonly edge: string[] = new Array(MAX).fill('#000');
  private readonly flag = new Uint8Array(MAX);
  /** [hit-pop] Scale applied after the size clamp (a number's pop-in can overshoot it), and a crit's burst (0..1). */
  private readonly popK = new Float32Array(MAX);
  private readonly burst = new Float32Array(MAX);

  /**
   * Layout (device px), filled by `layout()` before anything is drawn: rects
   * already placed this frame, and each queued string's px and vertical shift.
   * Priority: name pills first (anchored to heroes, stable), then ground item
   * names (stack above pills and each other; an identical name on the same
   * spot is merged), then combat words ("Denge Kırıldı!") lifted clear of all.
   */
  private placed = 0;
  private readonly rL = new Float32Array(MAX);
  private readonly rR = new Float32Array(MAX);
  private readonly rT = new Float32Array(MAX);
  private readonly rB = new Float32Array(MAX);
  private readonly pxOf = new Float32Array(MAX);
  /** Width of item i at pxOf[i] (pills: the whole pill), measured once per flush. */
  private readonly wOf = new Float32Array(MAX);
  private readonly dy = new Float32Array(MAX);
  /** 1: merged into an identical label on the same spot, not drawn. */
  private readonly skip = new Uint8Array(MAX);

  /** Zoom applied around the screen centre while the world is drawn. */
  private zoom = 1;
  private zcx = 0;
  private zcy = 0;

  private families: [string, string] = ['system-ui, sans-serif', 'system-ui, sans-serif'];
  private familiesReady = false;
  /** fonts[family*2+weightIdx] → px → font string, filled on demand. */
  private readonly fonts = new Map<number, string>();
  /** Width of a string at 100 px, per kind. */
  private readonly widths: Map<string, number>[] = [];

  constructor() {
    for (let k = 0; k < 8; k++) this.widths.push(new Map());
  }

  // --- [memory] Konuşma balonu: karede en çok bir tane, her yazının üstünde ---
  private sOn = false;
  private sx = 0;
  private sy = 0;
  private sAlpha = 1;
  private sName = '';
  private sText = '';
  private sColor = '#fff';
  /** Satırlara bölünmüş son söz; yalnız söz, genişlik ya da yazı boyu değişince yeniden bölünür. */
  private readonly sLines: string[] = ['', '', '', ''];
  private sCount = 0;
  private sKeyText = '';
  private sKeyPx = 0;
  private sKeyW = 0;
  private sWide = 0;

  /** Bu karenin balonu: `(x, y)` konuşanın baş üstü (`push` ile aynı uzayda). */
  speak(x: number, y: number, name: string, text: string, color: string, alpha: number): void {
    if (alpha <= 0.01) return;
    const z = this.zoom;
    this.sOn = true;
    this.sx = z === 1 ? x - this.ox : this.zcx + (x - this.ox - this.zcx) * z;
    this.sy = z === 1 ? y - this.oy : this.zcy + (y - this.oy - this.zcy) * z;
    this.sName = name;
    this.sText = text;
    this.sColor = color;
    this.sAlpha = alpha;
  }

  private wrapSpeech(ctx: CanvasRenderingContext2D, px: number, maxW: number): void {
    if (this.sKeyText === this.sText && this.sKeyPx === px && this.sKeyW === maxW) return;
    this.sKeyText = this.sText; this.sKeyPx = px; this.sKeyW = maxW;
    this.sCount = 0;
    this.sWide = 0;
    let cur = '';
    for (const word of this.sText.split(' ')) {
      const next = cur === '' ? word : `${cur} ${word}`;
      if (cur !== '' && this.sCount < this.sLines.length - 1 && ctx.measureText(next).width > maxW) {
        this.sLines[this.sCount++] = cur;
        cur = word;
      } else cur = next;
    }
    this.sLines[this.sCount++] = cur;
    for (let i = 0; i < this.sCount; i++) this.sWide = Math.max(this.sWide, ctx.measureText(this.sLines[i]).width);
  }

  private drawSpeech(ctx: CanvasRenderingContext2D, kx: number, ky: number, dpr: number): void {
    const viewW = ctx.canvas.width;
    const margin = Math.round(10 * dpr);
    const px = Math.round(SPEECH_PX * dpr);
    const namePx = Math.round(SPEECH_NAME_PX * dpr);
    const pad = Math.round(10 * dpr);
    ctx.font = this.font(TextKind.Prompt, px);
    this.wrapSpeech(ctx, px, Math.min(SPEECH_MAX_W * dpr, viewW - (margin + pad) * 2));
    ctx.font = this.font(TextKind.Prompt, namePx);
    const w = Math.ceil(Math.max(this.sWide, ctx.measureText(this.sName).width)) + pad * 2;
    const lh = Math.round(px * 1.32);
    const h = pad * 1.7 + namePx * 1.25 + lh * this.sCount;
    const tip = Math.round(7 * dpr);
    const ax = this.sx * kx;
    const l = Math.round(Math.max(margin, Math.min(viewW - margin - w, ax - w / 2)));
    let t = Math.round(this.sy * ky - tip - h);
    // Üst HUD sütunlarının altında kalır (hudBand CSS px; tuval görünümü doldurur).
    let top = margin;
    for (let i = 0; i < 4; i++) {
      const c = i === 0 ? hudBand.tl : i === 1 ? hudBand.tc : i === 2 ? hudBand.tr : hudBand.card;
      if (c.bottom > 0 && l < c.right * dpr && l + w > c.left * dpr) top = Math.max(top, c.bottom * dpr + margin * 0.6);
    }
    if (t < top) t = Math.round(top);
    ctx.globalAlpha = this.sAlpha;
    ctx.fillStyle = SPEECH_PLATE;
    roundRect(ctx, l, t, w, h, Math.round(10 * dpr));
    ctx.fill();
    ctx.lineWidth = Math.max(1, Math.round(dpr));
    ctx.strokeStyle = PLATE_EDGE;
    ctx.stroke();
    const tx = Math.max(l + tip * 2.2, Math.min(l + w - tip * 2.2, ax));
    ctx.fillStyle = SPEECH_PLATE;
    ctx.beginPath();
    ctx.moveTo(tx - tip, t + h);
    ctx.lineTo(tx + tip, t + h);
    ctx.lineTo(tx, t + h + tip);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = this.sColor;
    ctx.fillText(this.sName, l + pad, t + pad * 0.85 + namePx * 0.6);
    ctx.font = this.font(TextKind.Prompt, px);
    ctx.fillStyle = SPEECH_INK;
    const y0 = t + pad * 0.85 + namePx * 1.25 + lh * 0.52;
    for (let i = 0; i < this.sCount; i++) ctx.fillText(this.sLines[i], l + pad, Math.round(y0 + i * lh));
  }

  /** Called at the start of every frame. */
  begin(zoom: number, cx: number, cy: number, ox = 0, oy = 0): void {
    this.n = 0;
    this.sOn = false;
    this.guardOn = false;
    this.zoom = zoom;
    this.zcx = cx;
    this.zcy = cy;
    this.ox = ox;
    this.oy = oy;
  }

  /** [smooth] The scene's sub-pixel shift (Camera.subX/subY), applied before the zoom. */
  private ox = 0;
  private oy = 0;

  /** Coordinates pushed after the zoom transform has been popped. */
  screenSpace(): void { this.zoom = 1; this.ox = 0; this.oy = 0; }

  /**
   * Back inside the zoom transform without clearing the queue: the hero
   * overlay pass queues its name tags into the frame's own queue, so one
   * `layout()` sees tags and combat words together.
   */
  worldSpace(zoom: number, cx: number, cy: number, ox = 0, oy = 0): void {
    this.zoom = zoom;
    this.zcx = cx;
    this.zcy = cy;
    this.ox = ox;
    this.oy = oy;
  }

  /**
   * [tag-body] The local hero's figure (head to feet, same space as push): an
   * ally's name pill that would sit on it is left out, like a quiet pill that
   * would sit on another pill. Walking in a knot, a teammate's pill lay across
   * your legs.
   */
  guardBody(x0: number, y0: number, x1: number, y1: number): void {
    const z = this.zoom;
    this.gL = z === 1 ? x0 - this.ox : this.zcx + (x0 - this.ox - this.zcx) * z;
    this.gR = z === 1 ? x1 - this.ox : this.zcx + (x1 - this.ox - this.zcx) * z;
    this.gT = z === 1 ? y0 - this.oy : this.zcy + (y0 - this.oy - this.zcy) * z;
    this.gB = z === 1 ? y1 - this.oy : this.zcy + (y1 - this.oy - this.zcy) * z;
    this.guardOn = true;
  }
  private guardOn = false;
  private gL = 0;
  private gR = 0;
  private gT = 0;
  private gB = 0;

  /**
   * Queue one string. `x, y` are logical coordinates in the space currently
   * being drawn (inside the zoom transform until screenSpace()); `y` is the
   * vertical centre. `size` is in logical px.
   */
  push(kind: TextKind, x: number, y: number, size: number, text: string, color: string, edge = '#05060b', alpha = 1, sub = '', flag = 0): void {
    if (this.n >= MAX || alpha <= 0.01 || text === '') return;
    const i = this.n++;
    const z = this.zoom;
    this.kind[i] = kind;
    this.x[i] = z === 1 ? x - this.ox : this.zcx + (x - this.ox - this.zcx) * z;
    this.y[i] = z === 1 ? y - this.oy : this.zcy + (y - this.oy - this.zcy) * z;
    this.size[i] = size * (z === 1 ? 1 : Math.sqrt(z));
    this.text[i] = text;
    this.sub[i] = sub;
    this.color[i] = color;
    this.edge[i] = edge;
    this.alpha[i] = alpha;
    this.flag[i] = flag;
    this.popK[i] = 1;
    this.burst[i] = 0;
  }

  /**
   * [hit-pop] For the string just pushed: `scale` multiplies its px after the clamp (the pop-in
   * overshoot reads even at the size floor), `burst` (0..1) puts a gold star behind a crit.
   */
  setLastFx(scale: number, burst: number): void {
    if (this.n === 0) return;
    this.popK[this.n - 1] = scale;
    this.burst[this.n - 1] = burst;
  }

  private readFamilies(): void {
    if (this.familiesReady || typeof document === 'undefined') return;
    const cs = getComputedStyle(document.documentElement);
    const body = cs.getPropertyValue('--font-body').trim();
    const display = cs.getPropertyValue('--font-display').trim();
    this.families = [
      `${body ? `${body}, ` : ''}system-ui, sans-serif`,
      `${display ? `${display}, ` : ''}${body ? `${body}, ` : ''}system-ui, sans-serif`,
    ];
    this.familiesReady = true;
    this.fonts.clear();
    for (let k = 0; k < this.widths.length; k++) this.widths[k].clear();
    // Web fonts arrive after the first frames: measure again once they are in.
    if (document.fonts && document.fonts.status !== 'loaded') {
      document.fonts.ready.then(() => {
        this.fonts.clear();
        for (let k = 0; k < this.widths.length; k++) this.widths[k].clear();
        this.sKeyText = '';
      }).catch(() => undefined);
    }
  }

  /** [font-cache] The font last set on the context during a flush: the setter parses its string, so only changes reach it. */
  private curFont = '';

  private setFont(ctx: CanvasRenderingContext2D, f: string): void {
    if (f !== this.curFont) { ctx.font = f; this.curFont = f; }
  }

  private font(kind: number, px: number): string {
    const key = kind * 1000 + px;
    let f = this.fonts.get(key);
    if (f === undefined) {
      f = `${KIND_WEIGHT[kind]} ${px}px ${this.families[KIND_FAMILY[kind]]}`;
      this.fonts.set(key, f);
    }
    return f;
  }

  /**
   * Width of `s` at `px`, measured once per string at the reference size. [font-ref] (10 Ara 2026) In the
   * draw font itself (REF_PX, the weight of its kind): a new number no longer swaps the font to 100 px and
   * back; the four number kinds share one font string, so a frame of fresh numbers parses it once.
   */
  private width(ctx: CanvasRenderingContext2D, kind: number, s: string, px: number): number {
    const cache = this.widths[kind];
    let w = cache.get(s);
    if (w === undefined) {
      if (cache.size > 400) cache.clear();
      this.setFont(ctx, this.font(kind, REF_PX));
      w = ctx.measureText(s).width;
      cache.set(s, w);
    }
    return (w * px) / REF_PX;
  }

  /**
   * Draw the queue onto the visible canvas. `kx, ky`: device px per logical px
   * on each axis (they differ when the frame is stretched to the screen);
   * `dpr`: device px per CSS px, for the size clamps.
   */
  flush(ctx: CanvasRenderingContext2D, kx: number, ky: number, dpr: number): void {
    const n = this.n;
    if (n === 0 && !this.sOn) return;
    this.readFamilies();
    this.curFont = '';
    const kt = Math.sqrt(kx * ky);
    for (let i = 0; i < n; i++) {
      const kind = this.kind[i];
      const clamp = CLAMP[kind];
      let px = this.size[i] * kt * KIND_EM[kind];
      const lo = clamp[0] * dpr * KIND_EM[kind];
      const hi = clamp[1] * dpr * KIND_EM[kind];
      if (px < lo) px = lo; else if (px > hi) px = hi;
      this.pxOf[i] = Math.max(1, Math.round(px * this.popK[i]));
      const pr = this.pxOf[i];
      this.wOf[i] = kind === TextKind.Tag ? this.tagWidth(ctx, i, pr) : kind === TextKind.Key || kind === TextKind.Prompt ? 0 : this.width(ctx, kind, this.text[i], pr);
    }
    this.layout(ctx, kx, ky, dpr);
    ctx.save();
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.lineJoin = 'round';
    ctx.miterLimit = 2;
    // [font-pass] (10 Ara 2026, düşük cihaz: bench boss sahnesinde `setFont` betiğin ~%10'u) Plates first,
    // numbers and words over them: two passes, so the context font changes a few times a frame instead of
    // at every tag ↔ number switch. Words already sit above the tags (layout pushes them up).
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < n; i++) {
      if (this.skip[i]) continue;
      const kind = this.kind[i];
      const plate = kind === TextKind.Tag || kind === TextKind.Prompt || kind === TextKind.Key;
      if (plate !== (pass === 0)) continue;
      const px = this.pxOf[i];
      const cx = this.x[i] * kx;
      const cy = this.y[i] * ky + this.dy[i];
      const text = this.text[i];
      ctx.globalAlpha = this.alpha[i];
      if (kind === TextKind.Prompt || kind === TextKind.Key) this.setFont(ctx, this.font(kind, px));

      switch (kind) {
        case TextKind.Tag: this.drawTag(ctx, i, cx, cy, px, dpr); break;
        case TextKind.Prompt: this.drawPrompt(ctx, i, cx, cy, px, dpr); break;
        case TextKind.Key: this.drawKey(ctx, text, cx, cy, px, dpr, this.color[i]); break;
        default: {
          // [font-cache] Numbers come in many sizes (pop, merge, distance): one
          // reference font per kind, scaled by the transform, so the font setter
          // parses once per kind instead of once per size.
          const w = this.wOf[i];
          const x0 = Math.round(cx - w / 2);
          const y0 = Math.round(cy);
          const k = px / REF_PX;
          const inv = 1 / k;
          this.setFont(ctx, this.font(kind, REF_PX));
          ctx.setTransform(k, 0, 0, k, x0, y0);
          const heavy = kind === TextKind.Crit || kind === TextKind.Damage || kind === TextKind.Label;
          const bu = this.burst[i];
          if (bu > 0.01) {
            // [hit-pop] Crit burst: an eight-point gold star behind the number, opening and fading.
            const a0 = ctx.globalAlpha;
            const r = (w * inv * 0.5 + REF_PX * 0.35) * (1.25 - bu * 0.35);
            starBurst(ctx, w * inv * 0.5, 0, r, r * 0.42, bu * 0.6);
            ctx.globalCompositeOperation = 'lighter';
            ctx.fillStyle = CRIT_BURST;
            ctx.globalAlpha = a0 * bu * 0.55;
            ctx.fill();
            starBurst(ctx, w * inv * 0.5, 0, r * 0.62, r * 0.28, bu * 0.6 + 0.39);
            ctx.fillStyle = CRIT_BURST_CORE;
            ctx.globalAlpha = a0 * bu * 0.5;
            ctx.fill();
            ctx.globalCompositeOperation = 'source-over';
            ctx.globalAlpha = a0;
          }
          if (kind === TextKind.Crit) {
            // A dropped shadow under the outline: reads as another kind of number.
            ctx.fillStyle = CRIT_SHADOW;
            ctx.fillText(text, REF_PX * 0.05, REF_PX * 0.07);
          }
          // A thinner outline than the pixel face needed: the sans holds its shape.
          ctx.lineWidth = Math.max(2, px * (heavy ? 0.17 : 0.2)) * inv;
          const edge = this.edge[i];
          ctx.strokeStyle = edge === '#05060b' ? NUMBER_EDGE : edge;
          ctx.strokeText(text, 0, 0);
          ctx.fillStyle = this.color[i];
          ctx.fillText(text, 0, 0);
          const sub = this.sub[i];
          if (sub) {
            // Chain tag ("x3") beside the number, smaller, in the Hits face. [font-ref] The same
            // reference font (Hits has the numbers' weight), scaled down: no font swap per number.
            const ks = k * SUB_SCALE;
            ctx.setTransform(ks, 0, 0, ks, x0 + w + REF_PX * 0.18 * k, y0 - REF_PX * 0.18 * k);
            this.setFont(ctx, this.font(TextKind.Hits, REF_PX));
            ctx.lineWidth = Math.max(2, px * 0.55 * 0.22) / ks;
            ctx.strokeText(sub, 0, 0);
            ctx.fillStyle = CHAIN_TONE;
            ctx.fillText(sub, 0, 0);
          }
          ctx.setTransform(1, 0, 0, 1, 0, 0);
        }
      }
    }
    if (this.sOn) this.drawSpeech(ctx, kx, ky, dpr);
    ctx.restore();
    this.curFont = '';
  }

  /** Pill width of tag `i` at `px` (name, gap, level, padding). */
  private tagWidth(ctx: CanvasRenderingContext2D, i: number, px: number): number {
    const sub = this.sub[i];
    const w = this.width(ctx, TextKind.Tag, this.text[i], px);
    const gap = sub ? Math.round(px * 0.4) : 0;
    const sw = sub ? this.width(ctx, TextKind.Tag, sub, px) * 0.86 : 0;
    return w + gap + sw + Math.round(px * 0.55) * 2;
  }

  /** Whether the rect overlaps any placed one. */
  private hits(l: number, t: number, r: number, b: number): boolean {
    for (let j = 0; j < this.placed; j++) {
      if (l < this.rR[j] && r > this.rL[j] && t < this.rB[j] && b > this.rT[j]) return true;
    }
    return false;
  }

  private place(l: number, t: number, r: number, b: number): void {
    if (this.placed >= MAX) return;
    const k = this.placed++;
    this.rL[k] = l; this.rR[k] = r; this.rT[k] = t; this.rB[k] = b;
  }

  /**
   * Place `i` (rect w × h centred on its anchor) at the first lift that is
   * clear of every placed rect, up to `tries` steps; records the shift.
   */
  private lift(i: number, w: number, h: number, kx: number, ky: number, step: number, tries: number): void {
    const l = this.x[i] * kx - w / 2;
    const t0 = this.y[i] * ky - h / 2;
    let d = 0;
    for (let k = 0; k < tries; k++) {
      if (!this.hits(l, t0 + d, l + w, t0 + d + h)) break;
      d -= step;
    }
    this.dy[i] = d;
    this.place(l, t0 + d, l + w, t0 + d + h);
  }

  private layout(ctx: CanvasRenderingContext2D, kx: number, ky: number, dpr: number): void {
    const n = this.n;
    this.placed = 0;
    let localPill = -1;
    const gap = Math.round(2 * dpr);
    for (let i = 0; i < n; i++) {
      this.dy[i] = 0;
      // [pick-clear] Under the card veil the name pills read through the pick's title.
      this.skip[i] = hudBand.pick && this.kind[i] === TextKind.Tag ? 1 : 0;
    }
    // [text-edge] Names, pills and words stay whole on screen: a ping or a
    // name at the view's edge slides in instead of being cut ("Bura…").
    const viewW = ctx.canvas.width;
    const margin = Math.round(4 * dpr);
    for (let i = 0; i < n; i++) {
      const ki = this.kind[i];
      if (ki === TextKind.Damage || ki === TextKind.Crit) {
        // A number whose target is in view stays whole too (chain tag included); one off screen stays off.
        const c = this.x[i] * kx, hw = this.wOf[i] / 2 + margin, tail = this.sub[i] ? this.pxOf[i] * 1.1 : 0;
        if (c <= 0 || c >= viewW || hw * 2 + tail >= viewW) continue;
        if (c < hw) this.x[i] = hw / kx;
        else if (c > viewW - hw - tail) this.x[i] = (viewW - hw - tail) / kx;
        continue;
      }
      if (ki !== TextKind.Tag && ki !== TextKind.Item && ki !== TextKind.Label) continue;
      const px = this.pxOf[i];
      const w = ki === TextKind.Tag ? this.wOf[i] : this.wOf[i] + px * 0.4;
      const half = w / 2 + margin;
      const cx = this.x[i] * kx;
      if (half * 2 >= viewW) continue;
      if (cx < half) this.x[i] = half / kx;
      else if (cx > viewW - half) this.x[i] = (viewW - half) / kx;
    }
    // 1. Name pills: lift above any pill already placed. The local hero's pill
    // first (it is queued last), so an ally's pill yields to it, not the reverse.
    for (let k = 0; k < 2 * n; k++) {
      const i = k < n ? k : k - n;
      if (this.kind[i] !== TextKind.Tag || this.skip[i] || (this.flag[i] === 1) !== (k < n)) continue;
      const px = this.pxOf[i];
      const h = Math.round(px * 1.55);
      if (this.flag[i] !== 1 && this.guardOn) {
        const w = this.wOf[i];
        const l = this.x[i] * kx - w / 2, t0 = this.y[i] * ky - h / 2;
        if (l < this.gR * kx && l + w > this.gL * kx && t0 < this.gB * ky && t0 + h > this.gT * ky) { this.skip[i] = 1; continue; }
      }
      if (this.flag[i] === 2) {
        // [tag-yield] A quiet ally pill (party fight) that would sit on another pill
        // is left out: lifted, it floated over the next hero's head. Its party-colour
        // foot ring still says who it is.
        const w = this.wOf[i];
        const l = this.x[i] * kx - w / 2, t0 = this.y[i] * ky - h / 2;
        if (this.hits(l, t0, l + w, t0 + h)) { this.skip[i] = 1; continue; }
        this.place(l, t0, l + w, t0 + h);
        continue;
      }
      this.lift(i, this.wOf[i], h, kx, ky, h + gap, 6);
      if (this.flag[i] === 1) localPill = this.placed - 1;
    }
    // 2. Ground item names: merge an identical name on the same spot, else stack.
    for (let i = 0; i < n; i++) {
      const ki = this.kind[i];
      if (ki !== TextKind.Item && ki !== TextKind.Hits) continue;
      const px = this.pxOf[i];
      const h = Math.round(px * 1.2);
      let merged = false;
      for (let j = 0; j < i; j++) {
        if (this.kind[j] !== ki || this.skip[j] || this.text[j] !== this.text[i]) continue;
        if (Math.abs(this.x[j] - this.x[i]) * kx < h && Math.abs(this.y[j] - this.y[i]) * ky < h) { merged = true; break; }
      }
      if (merged) { this.skip[i] = 1; continue; }
      this.lift(i, this.wOf[i] + px * 0.4, h, kx, ky, h + gap * 0.5, 5);
    }
    // 3. Combat words: clear of pills, item names and each other.
    const beforeLabels = this.placed;
    for (let i = 0; i < n; i++) {
      if (this.kind[i] !== TextKind.Label) continue;
      const px = this.pxOf[i];
      const h = Math.round(px * 1.15);
      this.lift(i, this.wOf[i] + px * 0.3, h, kx, ky, h * 0.6, 8);
    }
    // 4. Numbers: a big number does not sit on another number or a word —
    // a short lift (they float up anyway); pills and item names do not move them.
    this.labels = this.placed - beforeLabels;
    const firstNumber = this.placed;
    for (let i = 0; i < n; i++) {
      const ki = this.kind[i];
      if (ki !== TextKind.Damage && ki !== TextKind.Crit) continue;
      const px = this.pxOf[i];
      const h = Math.round(px * 0.95);
      const w = this.wOf[i];
      let l = this.x[i] * kx - w / 2;
      const t0 = this.y[i] * ky - h / 2;
      // [num-pill] Your own name stays readable: a number born on your pill steps
      // aside, to the side its centre is on ("143" sat across "Ahmet").
      if (localPill >= 0 && l < this.rR[localPill] && l + w > this.rL[localPill] && t0 < this.rB[localPill] && t0 + h > this.rT[localPill]) {
        const pc = (this.rL[localPill] + this.rR[localPill]) / 2;
        l = l + w / 2 >= pc ? this.rR[localPill] + gap : this.rL[localPill] - gap - w;
        this.x[i] = (l + w / 2) / kx;
      }
      let d = 0;
      for (let k = 0; k < 3; k++) {
        let hit = false;
        for (let j = firstNumber - this.labels; j < this.placed; j++) {
          if (l < this.rR[j] && l + w > this.rL[j] && t0 + d < this.rB[j] && t0 + d + h > this.rT[j]) { hit = true; break; }
        }
        if (!hit) break;
        d -= h * 0.7;
      }
      this.dy[i] = d;
      this.place(l, t0 + d, l + w, t0 + d + h);
    }
  }
  /** How many combat-word rects were placed last (numbers avoid them too). */
  private labels = 0;

  /** Name pill: dark rounded plate, the name, then the level in a dimmer tone. */
  private drawTag(ctx: CanvasRenderingContext2D, i: number, cx: number, cy: number, px: number, dpr: number): void {
    const text = this.text[i];
    const sub = this.sub[i];
    const local = this.flag[i] === 1;
    const w = this.width(ctx, TextKind.Tag, text, px);
    const gap = sub ? Math.round(px * 0.4) : 0;
    const sw = sub ? this.width(ctx, TextKind.Tag, sub, px) * 0.86 : 0;
    const padX = Math.round(px * 0.55);
    const h = Math.round(px * 1.55);
    const total = w + gap + sw + padX * 2;
    const x0 = Math.round(cx - total / 2);
    const y0 = Math.round(cy - h / 2);
    // A full pill, like the menus' chips: plate, gold hairline, a faint top sheen.
    const r = Math.round(h / 2);
    ctx.fillStyle = local ? PLATE_LOCAL : PLATE;
    roundRect(ctx, x0, y0, total, h, r);
    ctx.fill();
    ctx.lineWidth = Math.max(1, Math.round(dpr));
    // A teammate's pill may carry its party colour as the edge (GameRenderer PARTY_TAG_EDGE).
    const edge = this.edge[i];
    ctx.strokeStyle = local ? PLATE_EDGE_LOCAL : edge.startsWith('rgba(') && edge !== TAG_EDGE_PLAIN ? edge : PLATE_EDGE;
    ctx.stroke();
    ctx.fillStyle = PLATE_SHEEN;
    roundRect(ctx, x0 + r * 0.5, y0 + Math.max(1, Math.round(dpr)), total - r, Math.max(1, Math.round(dpr)), 0);
    ctx.fill();
    // [font-pass] Name and level in one reference font, scaled by the transform (tags come in many sizes).
    this.setFont(ctx, this.font(TextKind.Tag, REF_PX));
    let k = px / REF_PX;
    ctx.setTransform(k, 0, 0, k, x0 + padX, Math.round(cy + px * 0.04));
    ctx.fillStyle = this.color[i];
    ctx.fillText(text, 0, 0);
    if (sub) {
      k *= 0.86;
      ctx.setTransform(k, 0, 0, k, x0 + padX + w + gap, Math.round(cy + px * 0.06));
      ctx.fillStyle = local ? SUB_TONE_LOCAL : SUB_TONE;
      ctx.fillText(sub, 0, 0);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  private drawKey(ctx: CanvasRenderingContext2D, key: string, cx: number, cy: number, px: number, dpr: number, accent: string): number {
    const w = Math.max(px * 1.45, this.width(ctx, TextKind.Key, key, px) + px * 0.8);
    const h = Math.round(px * 1.5);
    const x0 = Math.round(cx - w / 2);
    const y0 = Math.round(cy - h / 2);
    const r = Math.round(px * 0.28);
    ctx.fillStyle = KEY_SHADOW;
    roundRect(ctx, x0, y0 + Math.round(2 * dpr), w, h, r);
    ctx.fill();
    ctx.fillStyle = KEY_FACE;
    roundRect(ctx, x0, y0, w, h, r);
    ctx.fill();
    ctx.lineWidth = Math.max(1, Math.round(dpr));
    ctx.strokeStyle = accent;
    ctx.stroke();
    const tw = this.width(ctx, TextKind.Key, key, px);
    ctx.fillStyle = KEY_INK;
    ctx.fillText(key, Math.round(cx - tw / 2), Math.round(cy + px * 0.04));
    return w;
  }

  /** "R Aç": key cap (none on touch), verb, on a dark pill edged in the accent colour. */
  private drawPrompt(ctx: CanvasRenderingContext2D, i: number, cx: number, cy: number, px: number, dpr: number): void {
    const key = this.sub[i];
    const verb = this.text[i];
    const accent = this.color[i];
    const vw = this.width(ctx, TextKind.Prompt, verb, px);
    const kw = key ? Math.max(px * 1.45, this.width(ctx, TextKind.Key, key, px) + px * 0.8) : 0;
    const pad = Math.round(px * (key ? 0.45 : 0.7));
    const gap = key ? Math.round(px * 0.5) : 0;
    const h = Math.round(px * 2.1);
    const total = pad + kw + gap + vw + (key ? pad * 1.6 : pad);
    const x0 = Math.round(cx - total / 2);
    const y0 = Math.round(cy - h / 2);
    ctx.fillStyle = PLATE;
    roundRect(ctx, x0, y0, total, h, Math.round(h / 2));
    ctx.fill();
    ctx.lineWidth = Math.max(1, Math.round(dpr));
    ctx.strokeStyle = accent;
    ctx.stroke();
    if (key) {
      this.setFont(ctx, this.font(TextKind.Key, px));
      this.drawKey(ctx, key, x0 + pad + kw / 2, cy, px, dpr, accent);
    }
    this.setFont(ctx, this.font(TextKind.Prompt, px));
    ctx.fillStyle = accent;
    ctx.fillText(verb, x0 + pad + kw + gap, Math.round(cy + px * 0.04));
  }
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.arcTo(x + w, y, x + w, y + r, r);
  ctx.lineTo(x + w, y + h - r);
  ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
  ctx.lineTo(x + r, y + h);
  ctx.arcTo(x, y + h, x, y + h - r, r);
  ctx.lineTo(x, y + r);
  ctx.arcTo(x, y, x + r, y, r);
  ctx.closePath();
}
