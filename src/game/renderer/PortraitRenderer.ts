/**
 * Class portraits — the dungeon hero itself, framed as a bust.
 *
 * Portraits used to be separate pixel-art busts; now the class card, the class
 * picker, the lobby and the HUD show the very same vector chibi as the game
 * (`ChibiHero.ts`, baked through `HeroSprites.getHeroFrame`), standing in its
 * idle loop: breath, blink, weapon at its side. The frame is cropped from the
 * hat (or hair) down to the hips, in an 80×96 portrait box.
 *
 * The box is a unit, not a pixel count: `drawPortrait` fills whatever canvas it
 * is given and bakes the hero at that canvas's density, so a 96 px HUD frame
 * and a 300 px class card are both sharp. Baked frames are cached by
 * HeroSprites (bounded LRU); drawing is one `drawImage`.
 */

import type { PlayerClass } from '../../../shared/types';
import { CLASS_ORDER } from '../../../shared/types';
import { HERO_ACTION, HERO_HEIGHT, getHeroFrame } from './HeroSprites';
import { chibiCrown } from './ChibiHero';

export const PORTRAIT_W = 80;
export const PORTRAIT_H = 96;

export type PortraitClass = PlayerClass;

/** Hero logical px per design unit (HeroSprites: figure ≈ 100 tb). */
const DU = HERO_HEIGHT / 100;
/** Hip line, in design units above the feet: the bottom edge of the portrait. */
const HIP = -12;
/** Head centre and half-width with hair, design units (ChibiHero geometry). */
const HEAD_Y = -69;
const HEAD_HALF = 33;

/** Portrait units per design unit: as large as the class's crown allows. */
function scaleFor(cls: PortraitClass): number {
  const top = chibiCrown(cls) - 4;
  return Math.min(0.9, PORTRAIT_H / (HIP - top));
}

/** Idle phase for a moment in time: a two-second breath and a blink every few seconds. */
export function portraitPhase(cls: PortraitClass, t: number): number {
  const ci = Math.max(0, CLASS_ORDER.indexOf(cls));
  const tt = t + ci * 0.7;
  const loop = Math.floor(tt * 2) & 3;
  const bt = (tt + ci * 1.3) % 3.9;
  return loop | (bt > 3.74 ? 4 : 0);
}

/**
 * The head, in portrait units: a square around the face with the hair, for
 * the small HUD frames.
 */
export function portraitFaceBox(cls: PortraitClass): { x: number; y: number; size: number } {
  const s = scaleFor(cls);
  const cy = PORTRAIT_H + (HEAD_Y - HIP) * s;
  const size = HEAD_HALF * 2 * s;
  return { x: PORTRAIT_W / 2 - size / 2, y: cy - size * 0.56, size };
}

/** How long a greeting (wave) plays, in seconds. */
export const PORTRAIT_GREET_S = 1.5;

/**
 * Draw the portrait into `ctx` at (x, y), `w` canvas pixels wide (height
 * follows the 80:96 box). Does not clear. `greet` is the time since a
 * greeting started (seconds): while it is under PORTRAIT_GREET_S the hero
 * waves at the viewer instead of breathing; negative means no greeting.
 * `skin` is the look's index in the class (`shared/cosmetics.ts` → `cosmeticIndex`).
 */
export function drawPortraitAt(
  ctx: CanvasRenderingContext2D, cls: PortraitClass, t: number, x: number, y: number, w: number, greet = -1, skin = 0,
): void {
  const D = w / PORTRAIT_W;
  const s = scaleFor(cls);
  // Portrait units per hero logical pixel.
  const r = s / DU;
  const waving = greet >= 0 && greet < PORTRAIT_GREET_S;
  const f = waving
    ? getHeroFrame(cls, 'down', HERO_ACTION.wave, Math.floor(greet * 8) & 3, undefined, false, r * D, skin)
    : getHeroFrame(cls, 'down', HERO_ACTION.idle, portraitPhase(cls, t), undefined, false, r * D, skin);
  // Feet centre in portrait units, then the hero tile's top-left corner.
  const feetY = PORTRAIT_H - HIP * s;
  const tlx = PORTRAIT_W / 2 - 8 * r;
  const tly = feetY - 16 * r;
  const prev = ctx.imageSmoothingEnabled;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(f.canvas, x + (tlx + f.x * r) * D, y + (tly + f.y * r) * D, f.w * r * D, f.h * r * D);
  ctx.imageSmoothingEnabled = prev;
}

/**
 * Draw one portrait filling `ctx`'s canvas (clears it first). The canvas
 * should have the 80:96 shape; its width sets the bake density.
 */
export function drawPortrait(ctx: CanvasRenderingContext2D, cls: PortraitClass, t: number, greet = -1, skin = 0): void {
  const c = ctx.canvas;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, c.width, c.height);
  drawPortraitAt(ctx, cls, t, 0, 0, c.width, greet, skin);
  ctx.restore();
}
