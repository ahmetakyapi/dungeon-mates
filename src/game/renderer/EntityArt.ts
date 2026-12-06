// Painted monsters and bosses from image files (public/art/tokens/mon_<type>.webp,
// credits in public/art/CREDITS.md). Heroes stay hand-animated sprites.
//
// A still illustration has no walk cycle, so motion is acted out — a hop while
// moving, a lean and lunge on attack, a breath at rest, a white flash on hit.
// A type without a file falls back to its procedural sprite.
import type { MonsterType } from '../../../shared/types';
import { MONSTER_STATS } from '../../../shared/types';

type Token = {
  body: HTMLCanvasElement | null; flash: HTMLCanvasElement | null; ready: boolean; aspect: number;
  /** Outline padding as a fraction of the painting's width / height (the baked canvas is larger). */
  padX: number; padY: number;
  /** Solid-colour silhouettes (status tints, wind-up glow, elite aura), baked on first use. */
  tints: Map<string, HTMLCanvasElement>;
  /**
   * Pre-halved copies of body / flash ([0] = full size). A 320 px painting
   * drawn ~60-90 device px tall in one bilinear step aliased into blocks;
   * drawing from the level just above the target size keeps it clean.
   */
  bodyMips: HTMLCanvasElement[];
  flashMips: HTMLCanvasElement[];
};

/** Device px per logical px of the frame the art is drawn into (renderer: renderScale x zoom). */
let artDensity = 3;
/** The renderer tells the art how dense the frame is, once per frame. */
export function setArtDensity(d: number): void {
  artDensity = d > 0 ? d : 3;
}

function buildMips(src: HTMLCanvasElement): HTMLCanvasElement[] {
  const out: HTMLCanvasElement[] = [src];
  let cur = src;
  while (cur.height > 56 && out.length < 4) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(cur.width / 2));
    c.height = Math.max(1, Math.round(cur.height / 2));
    const g = c.getContext('2d');
    if (!g) break;
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(cur, 0, 0, c.width, c.height);
    out.push(c);
    cur = c;
  }
  return out;
}

/** The smallest level still at least as tall as `devH` device px. */
function pickMip(levels: HTMLCanvasElement[], devH: number): HTMLCanvasElement {
  let best = levels[0];
  for (let i = 1; i < levels.length; i++) {
    if (levels[i].height >= devH) best = levels[i];
    else break;
  }
  return best;
}

const tokens = new Map<string, Token>();
let enabled = false;
let started = false;

/** Dark rim drawn round every painting so it reads on the dark floors. */
const OUTLINE_COLOR = 'rgba(10,7,6,0.92)';
/** Contrast lift: the paintings are soft and several (rats, wraiths) sit close to the floor tone. */
const ART_FILTER = 'brightness(1.05) contrast(1.12) saturate(1.1)';
const OUTLINE_DIRS = 12;

/**
 * Bake the painting for the game: a padded canvas with a thin dark outline
 * behind the figure and a small contrast lift. The white sticker rim of the
 * source files is removed offline (scripts/defringe-tokens.py).
 *
 * The paintings end in a curved cut where the artist clipped them to a badge.
 * The lowest stretch fades out on a curve (deeper in the middle, where the cut
 * is) so the figure sinks into its ground shadow instead of ending on an edge.
 */
function bakeBody(img: HTMLImageElement, pad: number): HTMLCanvasElement | null {
  const iw = img.naturalWidth;
  const ih = img.naturalHeight;
  const c = document.createElement('canvas');
  c.width = iw + pad * 2;
  c.height = ih + pad * 2;
  const g = c.getContext('2d');
  if (!g) return null;
  // Silhouette in the outline colour, stamped round a circle.
  const sil = document.createElement('canvas');
  sil.width = iw;
  sil.height = ih;
  const sg = sil.getContext('2d');
  if (sg) {
    sg.drawImage(img, 0, 0);
    sg.globalCompositeOperation = 'source-in';
    sg.fillStyle = OUTLINE_COLOR;
    sg.fillRect(0, 0, iw, ih);
    const r = Math.max(1, pad - 1);
    for (let i = 0; i < OUTLINE_DIRS; i++) {
      const a = (i / OUTLINE_DIRS) * Math.PI * 2;
      g.drawImage(sil, pad + Math.cos(a) * r, pad + Math.sin(a) * r);
    }
  }
  if ('filter' in g) g.filter = ART_FILTER;
  g.drawImage(img, pad, pad);
  if ('filter' in g) g.filter = 'none';
  // Curved bottom fade: an ellipse of erasing, strongest at the centre bottom.
  g.globalCompositeOperation = 'destination-out';
  const fadeTop = pad + ih * 0.74;
  const fade = g.createLinearGradient(0, fadeTop, 0, c.height);
  fade.addColorStop(0, 'rgba(0,0,0,0)');
  fade.addColorStop(0.55, 'rgba(0,0,0,0.45)');
  fade.addColorStop(1, 'rgba(0,0,0,0.96)');
  g.fillStyle = fade;
  g.fillRect(0, fadeTop, c.width, c.height - fadeTop);
  g.globalCompositeOperation = 'source-over';
  return c;
}

function bakeFlash(body: HTMLCanvasElement): HTMLCanvasElement | null {
  const c = document.createElement('canvas');
  c.width = body.width;
  c.height = body.height;
  const g = c.getContext('2d');
  if (!g) return null;
  g.drawImage(body, 0, 0);
  g.globalCompositeOperation = 'source-atop';
  // Near-pure white: the hit flash has to read against every palette, the
  // bright ones included. A warm cast keeps it from looking like a cut-out.
  g.fillStyle = '#fffaf2';
  g.globalAlpha = 0.95;
  g.fillRect(0, 0, c.width, c.height);
  return c;
}

function load(key: string): void {
  const img = new Image();
  const token: Token = { body: null, flash: null, ready: false, aspect: 1, padX: 0, padY: 0, tints: new Map(), bodyMips: [], flashMips: [] };
  tokens.set(key, token);
  img.onload = () => {
    const iw = Math.max(1, img.naturalWidth);
    const ih = Math.max(1, img.naturalHeight);
    token.aspect = iw / ih;
    const pad = Math.round(ih * 0.02) + 1;
    token.padX = pad / iw;
    token.padY = pad / ih;
    token.body = bakeBody(img, pad);
    token.flash = token.body ? bakeFlash(token.body) : null;
    token.bodyMips = token.body ? buildMips(token.body) : [];
    token.flashMips = token.flash ? buildMips(token.flash) : [];
    token.ready = token.body !== null;
  };
  img.src = `/art/tokens/${key}.webp`;
}

/** Start loading the illustrated monsters. Safe to call more than once. */
export function initEntityArt(): void {
  if (started || typeof window === 'undefined') return;
  started = true;
  enabled = true;
  for (const type in MONSTER_STATS) load(`mon_${type}`);
}

export function entityArtEnabled(): boolean {
  return enabled;
}

/**
 * Draw an illustrated character standing on (cx, footY), `height` logical
 * pixels tall. Returns false when there is no image for it (yet).
 */
export function drawEntityArt(
  ctx: CanvasRenderingContext2D, key: string, cx: number, footY: number, height: number,
  frame: number, moving: boolean, attacking: boolean, flash: boolean, faceLeft: boolean, seed: number,
): boolean {
  if (!enabled) return false;
  const token = tokens.get(key);
  if (!token || !token.ready || !token.body) return false;
  const devH = height * (1 + 2 * token.padY) * artDensity;
  const src = flash && token.flashMips.length ? pickMip(token.flashMips, devH) : pickMip(token.bodyMips, devH);

  const t = frame + seed;
  const hop = moving ? Math.abs(Math.sin(t * 0.9)) * height * 0.07 : 0;
  const breath = moving ? 0 : Math.sin(t * 0.25) * 0.02;
  const sx = 1 - breath + (attacking ? 0.06 : 0);
  const sy = 1 + breath - (attacking ? 0.05 : 0);
  const lean = (attacking ? 0.16 : moving ? Math.sin(t * 0.9) * 0.05 : 0) * (faceLeft ? -1 : 1);
  const lunge = attacking ? height * 0.12 * (faceLeft ? -1 : 1) : 0;

  const h = height;
  const w = h * token.aspect;
  const bw = w * (1 + 2 * token.padX);
  const bh = h * (1 + 2 * token.padY);
  const smooth = ctx.imageSmoothingEnabled;
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.translate(cx + lunge, footY - hop);
  ctx.rotate(lean);
  ctx.scale((faceLeft ? -1 : 1) * sx, sy);
  ctx.drawImage(src, -bw / 2, -h - h * token.padY, bw, bh);
  ctx.restore();
  ctx.imageSmoothingEnabled = smooth;
  return true;
}

const ART_KEYS = new Map<string, string>();
export function monsterArtKey(type: MonsterType): string {
  // Cached: this is called per monster per frame and must not build a string.
  let k = ART_KEYS.get(type);
  if (k === undefined) { k = `mon_${type}`; ART_KEYS.set(type, k); }
  return k;
}

function tintOf(token: Token, color: string): HTMLCanvasElement | null {
  let c = token.tints.get(color);
  if (c) return c;
  if (!token.body) return null;
  c = document.createElement('canvas');
  c.width = token.body.width;
  c.height = token.body.height;
  const g = c.getContext('2d');
  if (!g) return null;
  g.drawImage(token.body, 0, 0);
  g.globalCompositeOperation = 'source-atop';
  g.fillStyle = color;
  g.fillRect(0, 0, c.width, c.height);
  token.tints.set(color, c);
  return c;
}

/**
 * Everything the game screen knows about a painted monster this frame. The
 * renderer fills one shared instance and hands it over via
 * `SpriteRenderer.setMonsterPose`; with no pose the plain stop-motion
 * behaviour above is used (landing page, previews).
 *
 * Time is continuous seconds, not the 8 fps sprite clock, so the hop and the
 * breath move smoothly at any frame rate.
 */
export type ArtPose = {
  time: number;
  /** 0..1, decays from the moment of a hit: squash. */
  hit: number;
  /** 0..1 white-flash strength (full for the first beat of a hit). */
  flash: number;
  /** Extra offset in logical px (knockback recoil, hitstop jitter). */
  offX: number;
  offY: number;
  /** Extra rotation in radians (recoil tilt, stagger wobble). */
  rot: number;
  /** 0..1 wind-up: lean back, coil, glow. */
  windup: number;
  /** 0..1, decays from the strike: lunge forward and stretch. */
  strike: number;
  /** 0..1, decays from a facing change: a quick horizontal pinch. */
  flip: number;
  /** 0..1 spawn-in progress, 1 = fully there. */
  spawn: number;
  /** Overall opacity (phasing, dying). */
  alpha: number;
  /** Wind-up glow colour. */
  glow: string;
  burn: number;
  freeze: number;
  poison: number;
  enrage: number;
  /** Elite aura colour and strength (0 = none). */
  aura: string;
  auraAlpha: number;
};

export const ART_POSE: ArtPose = {
  time: 0, hit: 0, flash: 0, offX: 0, offY: 0, rot: 0, windup: 0, strike: 0, flip: 0, spawn: 1, alpha: 1,
  glow: '#ff5a3c', burn: 0, freeze: 0, poison: 0, enrage: 0, aura: '#fbbf24', auraAlpha: 0,
};

/** Reset the shared pose to neutral; the renderer then sets what applies. */
export function resetArtPose(time: number): ArtPose {
  const p = ART_POSE;
  p.time = time; p.hit = 0; p.flash = 0; p.offX = 0; p.offY = 0; p.rot = 0; p.windup = 0; p.strike = 0;
  p.flip = 0; p.spawn = 1; p.alpha = 1; p.burn = 0; p.freeze = 0; p.poison = 0; p.enrage = 0;
  p.auraAlpha = 0;
  return p;
}

const TINT_BURN = '#ff7a1a';
const TINT_FREEZE = '#a5e4ff';
const TINT_POISON = '#9b7bff';
const TINT_ENRAGE = '#ff3b3b';

function backOut(t: number): number {
  const c = 1.9;
  const u = t - 1;
  return 1 + (c + 1) * u * u * u + c * u * u;
}

/**
 * Posed draw of a painted monster: the same footing as drawEntityArt, plus hit
 * squash and flash, recoil, wind-up coil with glow, strike lunge, a pinch on
 * turning round, spawn-in, status tints and the elite aura. Returns false when
 * there is no image (yet).
 */
export function drawEntityArtPosed(
  ctx: CanvasRenderingContext2D, key: string, cx: number, footY: number, height: number,
  moving: boolean, attacking: boolean, faceLeft: boolean, seed: number, P: ArtPose,
): boolean {
  if (!enabled) return false;
  const token = tokens.get(key);
  if (!token || !token.ready || !token.body) return false;

  const dir = faceLeft ? -1 : 1;
  const t = P.time + seed * 0.125;
  const h = height;
  const w = h * token.aspect;
  // The baked canvas carries the outline padding round the painting.
  const bw = w * (1 + 2 * token.padX);
  const bh = h * (1 + 2 * token.padY);
  const bx = -bw / 2;
  const by = -h - h * token.padY;

  // Locomotion: a springy hop with squash at the landing, a breath at rest.
  let hop = 0;
  let sx = 1;
  let sy = 1;
  let rot = 0;
  let ox = 0;
  if (moving) {
    const ph = Math.sin(t * 7.2);
    hop = Math.abs(ph) * h * 0.07;
    // Near the ground (|ph| small) the body squashes; at the top it stretches.
    const ground = 1 - Math.abs(ph);
    sx += ground * ground * 0.07 - Math.abs(ph) * 0.02;
    sy += Math.abs(ph) * 0.04 - ground * ground * 0.07;
    rot += Math.sin(t * 7.2) * 0.05 * dir;
  } else {
    const b = Math.sin(t * 2) * 0.022;
    sx -= b;
    sy += b;
  }

  // Wind-up: rear back, coil down, lean away from the target.
  const wu = P.windup;
  if (wu > 0) {
    const e = wu * wu * (3 - 2 * wu);
    rot -= 0.2 * e * dir;
    ox -= h * 0.06 * e * dir;
    sx += 0.09 * e;
    sy -= 0.1 * e;
    // The last stretch trembles: "it is coming now".
    if (wu > 0.75) ox += Math.sin(P.time * 70) * 0.6;
  }
  // Strike: snap forward and stretch along the lunge.
  const st = P.strike;
  if (st > 0) {
    rot += 0.2 * st * dir;
    ox += h * 0.16 * st * dir;
    sx += 0.12 * st;
    sy -= 0.08 * st;
  } else if (attacking && wu <= 0) {
    rot += 0.1 * dir;
    ox += h * 0.06 * dir;
  }
  // Hit: squash wide and short, tilt with the recoil.
  const hit = P.hit;
  if (hit > 0) {
    sx += 0.2 * hit;
    sy -= 0.18 * hit;
  }
  // Turning round: a quick pinch sells the flip instead of a one-frame mirror.
  if (P.flip > 0) sx *= 1 - 0.38 * P.flip;
  // Spawn-in: grow out of the floor with an overshoot.
  let alpha = P.alpha;
  if (P.spawn < 1) {
    const k = Math.max(0, P.spawn);
    const g = backOut(k);
    sy *= Math.max(0.01, g);
    sx *= Math.max(0.01, 0.6 + 0.4 * g);
    alpha *= Math.min(1, k * 2.5);
  }

  const smooth = ctx.imageSmoothingEnabled;
  const prevAlpha = ctx.globalAlpha;
  const devH = bh * artDensity * Math.max(sx, sy);
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.translate(cx + ox + P.offX, footY - hop + P.offY);
  ctx.rotate(rot + P.rot);
  ctx.scale(dir * sx, sy);

  // Elite aura: the creature's own silhouette, larger, in the affix colour.
  if (P.auraAlpha > 0) {
    const aura = tintOf(token, P.aura);
    if (aura) {
      ctx.globalAlpha = alpha * P.auraAlpha;
      const k = 1.12 + Math.sin(P.time * 4) * 0.025;
      ctx.drawImage(aura, bx * k, by * k + h * 0.04, bw * k, bh * k);
    }
  }

  ctx.globalAlpha = alpha * prevAlpha;
  ctx.drawImage(pickMip(token.bodyMips, devH), bx, by, bw, bh);

  if (wu > 0.05) {
    const glow = tintOf(token, P.glow);
    if (glow) {
      const pulse = wu > 0.75 ? 0.75 + Math.sin(P.time * 40) * 0.25 : 1;
      ctx.globalAlpha = alpha * wu * wu * 0.6 * pulse;
      ctx.drawImage(glow, bx, by, bw, bh);
    }
  }
  if (P.burn > 0) overlay(ctx, token, TINT_BURN, alpha * P.burn * (0.24 + Math.sin(P.time * 9) * 0.06), bx, by, bw, bh);
  if (P.poison > 0) overlay(ctx, token, TINT_POISON, alpha * P.poison * (0.22 + Math.sin(P.time * 5) * 0.05), bx, by, bw, bh);
  if (P.freeze > 0) overlay(ctx, token, TINT_FREEZE, alpha * P.freeze * 0.5, bx, by, bw, bh);
  if (P.enrage > 0) overlay(ctx, token, TINT_ENRAGE, alpha * P.enrage * (0.16 + Math.sin(P.time * 8) * 0.06), bx, by, bw, bh);
  if (P.flash > 0.01 && token.flashMips.length) {
    ctx.globalAlpha = alpha * Math.min(1, P.flash);
    ctx.drawImage(pickMip(token.flashMips, devH), bx, by, bw, bh);
  }
  ctx.restore();
  ctx.globalAlpha = prevAlpha;
  ctx.imageSmoothingEnabled = smooth;
  return true;
}

function overlay(ctx: CanvasRenderingContext2D, token: Token, color: string, a: number, bx: number, by: number, bw: number, bh: number): void {
  if (a <= 0.01) return;
  const c = tintOf(token, color);
  if (!c) return;
  ctx.globalAlpha = a;
  ctx.drawImage(c, bx, by, bw, bh);
}

/** The baked painting for death shards, or null before it has loaded. */
export function artBody(key: string, flash = false): HTMLCanvasElement | null {
  const token = tokens.get(key);
  if (!token || !token.ready) return null;
  return flash ? token.flash : token.body;
}

export function artAspect(key: string): number {
  return tokens.get(key)?.aspect ?? 1;
}
