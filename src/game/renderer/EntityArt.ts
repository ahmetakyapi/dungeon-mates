// Painted monsters and bosses from image files (public/art/tokens/mon_<type>.webp,
// credits in public/art/CREDITS.md). Heroes stay hand-animated sprites.
//
// A still illustration has no walk cycle, so motion is acted out — a hop while
// moving, a lean and lunge on attack, a breath at rest, a white flash on hit.
// A type without a file falls back to its procedural sprite.
import type { MonsterType } from '../../../shared/types';
import { MONSTER_STATS } from '../../../shared/types';

type Token = { body: HTMLCanvasElement | null; flash: HTMLCanvasElement | null; ready: boolean; aspect: number };

const tokens = new Map<string, Token>();
let enabled = false;
let started = false;

/**
 * The paintings end in a hard curved cut where the artist clipped them to a
 * badge. Fade the last stretch out so the figure sinks into its ground shadow
 * instead of ending on an edge.
 */
function bakeBody(img: HTMLImageElement): HTMLCanvasElement | null {
  const c = document.createElement('canvas');
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const g = c.getContext('2d');
  if (!g) return null;
  g.drawImage(img, 0, 0);
  const fade = g.createLinearGradient(0, c.height * 0.8, 0, c.height);
  fade.addColorStop(0, 'rgba(0,0,0,0)');
  fade.addColorStop(1, 'rgba(0,0,0,0.92)');
  g.globalCompositeOperation = 'destination-out';
  g.fillStyle = fade;
  g.fillRect(0, c.height * 0.8, c.width, c.height * 0.2);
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
  g.fillStyle = '#ffe9e0';
  g.globalAlpha = 0.85;
  g.fillRect(0, 0, c.width, c.height);
  return c;
}

function load(key: string): void {
  const img = new Image();
  const token: Token = { body: null, flash: null, ready: false, aspect: 1 };
  tokens.set(key, token);
  img.onload = () => {
    token.aspect = img.naturalWidth / Math.max(1, img.naturalHeight);
    token.body = bakeBody(img);
    token.flash = token.body ? bakeFlash(token.body) : null;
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
  const src = flash && token.flash ? token.flash : token.body;

  const t = frame + seed;
  const hop = moving ? Math.abs(Math.sin(t * 0.9)) * height * 0.07 : 0;
  const breath = moving ? 0 : Math.sin(t * 0.25) * 0.02;
  const sx = 1 - breath + (attacking ? 0.06 : 0);
  const sy = 1 + breath - (attacking ? 0.05 : 0);
  const lean = (attacking ? 0.16 : moving ? Math.sin(t * 0.9) * 0.05 : 0) * (faceLeft ? -1 : 1);
  const lunge = attacking ? height * 0.12 * (faceLeft ? -1 : 1) : 0;

  const h = height;
  const w = h * token.aspect;
  const smooth = ctx.imageSmoothingEnabled;
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.translate(cx + lunge, footY - hop);
  ctx.rotate(lean);
  ctx.scale((faceLeft ? -1 : 1) * sx, sy);
  ctx.drawImage(src, -w / 2, -h, w, h);
  ctx.restore();
  ctx.imageSmoothingEnabled = smooth;
  return true;
}

export function monsterArtKey(type: MonsterType): string {
  return `mon_${type}`;
}
