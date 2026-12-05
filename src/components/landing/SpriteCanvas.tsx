'use client';

import { useEffect, useRef, type CSSProperties } from 'react';
import { SpriteRenderer } from '@/game/renderer/SpriteRenderer';
import { MONSTER_STATS, TILE_SIZE, type MonsterType, type PlayerClass } from '../../../shared/types';
import { ANIM_MS, densityFor, monsterArtState, monsterFigure, reducedMotion, watchArt } from './scene/kit';

/*
 * One live game figure on its own small canvas.
 *
 * The page shows a few dozen of these (the roster, the bestiary, the bosses),
 * so they share one SpriteRenderer and one clock: a single requestAnimationFrame
 * loop that only does work when the game's 8fps sprite frame advances, and only
 * for canvases that are on screen. Nothing runs in a hidden tab or under
 * reduced motion (each figure is then drawn once, standing).
 *
 * Heroes are pixel art and monsters are painted illustrations, so the backing
 * store is sized to the device pixels the canvas really covers: a hero lands
 * on whole pixels with smoothing off, a monster is sampled smoothly at full
 * resolution. A monster waits for its illustration instead of flashing the
 * old procedural sprite first.
 *
 * The lists that feed this are read from shared/ at runtime, so a class or
 * monster can exist in the data before its sprite is drawn. A sprite that
 * comes out empty is replaced by a plain silhouette instead of a blank box.
 */

type Sub = { draw: (frame: number) => void; visible: boolean };

const subs = new Set<Sub>();
let renderer: SpriteRenderer | null = null;
let raf = 0;
let prev = 0;
let acc = 0;
let frame = 0;

export function sharedSprites(): SpriteRenderer {
  if (!renderer) renderer = new SpriteRenderer();
  return renderer;
}

function loop(now: number) {
  raf = requestAnimationFrame(loop);
  if (!prev) prev = now;
  acc += Math.min(250, now - prev);
  prev = now;
  if (acc < ANIM_MS || document.hidden) return;
  acc %= ANIM_MS;
  frame++;
  subs.forEach((s) => { if (s.visible) s.draw(frame); });
}

function subscribe(sub: Sub): () => void {
  subs.add(sub);
  if (!raf && !reducedMotion()) raf = requestAnimationFrame(loop);
  return () => {
    subs.delete(sub);
    if (subs.size === 0 && raf) { cancelAnimationFrame(raf); raf = 0; prev = 0; }
  };
}

/** Whether a figure came out empty, per kind and type: one readback answers for every canvas showing it. */
const blankByKey = new Map<string, boolean>();

/** True when nothing solid was drawn (the contact shadow alone does not count). */
function isBlank(ctx: CanvasRenderingContext2D, w: number, h: number): boolean {
  const data = ctx.getImageData(0, 0, w, h).data;
  let solid = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] > 200) solid++;
  return solid < 8;
}

/** Stand-in for a sprite that does not exist yet: a hooded figure in the entry's own colour. */
function drawSilhouette(ctx: CanvasRenderingContext2D, w: number, h: number, color: string): void {
  const u = Math.max(1, Math.floor(Math.min(w, h) / 16));
  const ox = Math.floor((w - 16 * u) / 2);
  const oy = h - 16 * u;
  const r = (x: number, y: number, rw: number, rh: number) => ctx.fillRect(ox + x * u, oy + y * u, rw * u, rh * u);
  ctx.globalAlpha = 0.3;
  ctx.fillStyle = '#000';
  r(3, 15, 10, 1);
  ctx.globalAlpha = 1;
  ctx.fillStyle = color;
  r(5, 2, 6, 5); r(4, 3, 8, 3); r(3, 7, 10, 6); r(4, 13, 3, 2); r(9, 13, 3, 2);
  ctx.fillStyle = 'rgba(7, 8, 15, 0.72)';
  r(6, 4, 4, 2); r(3, 11, 10, 2); r(7, 7, 2, 4);
}

/**
 * Canvas box for a hero. The chibi figure stands on a 16px tile but is taller
 * and wider than it: `compact` frames the body (lists, rosters), `full` leaves
 * room for a weapon at full swing (the class stage).
 */
const HERO_BOX = {
  compact: { w: 32, h: 46, ox: 8, oy: 28 },
  full: { w: 72, h: 50, ox: 28, oy: 32 },
} as const;

/**
 * Canvas box for a monster, in shares of its painted height: room for the
 * widest illustration, its breathing and a short hop, and nothing more, so a
 * layout can size the figure by its own height and trust it not to be cut.
 */
const MONSTER_BOX_W = 1.42;
const MONSTER_BOX_H = 1.12;

export function SpriteCanvas({
  kind, type, scale = 4, figure, color = '#8a8fa3', facing = 'right', attackEvery = 0, moving = true, heroBox = 'compact', className, style,
}: {
  kind: 'player' | 'monster';
  /** A PlayerClass or MonsterType key. Unknown keys fall back to a silhouette. */
  type: string;
  /** Players: CSS pixels per sprite pixel. Overridable in CSS through --sprite-scale. */
  scale?: number;
  /** Monsters: CSS pixel height of the painted figure. Overridable in CSS through --figure. */
  figure?: number;
  /** Used for the silhouette fallback. */
  color?: string;
  facing?: 'left' | 'right';
  /** Play the attack pose for a few frames every N sprite frames (0 = never). */
  attackEvery?: number;
  moving?: boolean;
  /** Players only: how much room to leave around the figure. */
  heroBox?: keyof typeof HERO_BOX;
  className?: string;
  style?: CSSProperties;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const stats = kind === 'monster' ? MONSTER_STATS[type as MonsterType] : undefined;
  const fig = stats ? monsterFigure(type as MonsterType) : null;
  const hero = kind === 'player' ? HERO_BOX[heroBox] : null;
  const w = hero ? hero.w : fig ? Math.ceil(fig.height * MONSTER_BOX_W) : TILE_SIZE;
  const h = hero ? hero.h : fig ? Math.ceil(fig.height * MONSTER_BOX_H) : TILE_SIZE;
  const ox = hero ? hero.ox : fig ? (w - fig.box) / 2 : 0;
  const oy = hero ? hero.oy : fig ? h - fig.box - 2 : 0;

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const sprites = sharedSprites();
    const isMonster = kind === 'monster';
    const blankKey = `${kind}:${type}`;
    let blank: boolean | null = blankByKey.get(blankKey) ?? null;
    let k = 0;

    const draw = (f: number) => {
      if (!k) return;
      ctx.setTransform(k, 0, 0, k, 0, 0);
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, w, h);
      if (blank) { drawSilhouette(ctx, w, h, color); return; }
      // The illustration is on its way: an empty pen beats a sprite that is about to be replaced.
      if (isMonster && stats && monsterArtState(type) === 'pending') return;
      const attacking = attackEvery > 0 && f % attackEvery >= attackEvery - 3;
      try {
        if (kind === 'player') {
          sprites.drawPlayer(ctx, ox, oy, type as PlayerClass, facing, attacking, f, false, false, false, false, false, 0, moving);
        } else if (stats) {
          sprites.drawMonster(ctx, ox, oy, type as MonsterType, facing, f, false, attacking, false, false, false, false, 0, 0, 0, moving);
        }
      } catch {
        blank = true;
      }
      if (blank === null) { blank = isBlank(ctx, canvas.width, canvas.height); blankByKey.set(blankKey, blank); }
      if (blank) { ctx.clearRect(0, 0, w, h); drawSilhouette(ctx, w, h, color); }
    };

    // The layout decides the size (props, or --sprite-scale / --figure in CSS);
    // the backing store follows it, one backing pixel per device pixel.
    const fit = () => {
      const cssW = canvas.clientWidth;
      if (!cssW) return;
      const next = densityFor(cssW / w, w, h);
      if (Math.abs(next - k) < 0.01) return;
      k = next;
      canvas.width = Math.round(w * k);
      canvas.height = Math.round(h * k);
      draw(frame);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(canvas);

    const sub: Sub = { draw, visible: false };
    const io = new IntersectionObserver(([e]) => { sub.visible = e.isIntersecting; }, { rootMargin: '60px' });
    io.observe(canvas);
    const off = subscribe(sub);
    const offArt = isMonster ? watchArt(() => draw(frame)) : null;
    return () => { off(); offArt?.(); io.disconnect(); ro.disconnect(); };
  }, [kind, type, w, h, ox, oy, color, facing, attackEvery, moving, stats]);

  const figureCss = fig ? `var(--figure, ${figure ?? Math.round(fig.height * scale)}px)` : '';
  const size: CSSProperties = fig
    ? {
        width: `calc(${figureCss} * ${(w / fig.height).toFixed(4)})`,
        height: `calc(${figureCss} * ${(h / fig.height).toFixed(4)})`,
      }
    : {
        width: `calc(${w}px * var(--sprite-scale, ${scale}))`,
        height: `calc(${h}px * var(--sprite-scale, ${scale}))`,
      };

  return (
    <canvas
      ref={ref}
      aria-hidden
      className={className}
      style={{ ...size, imageRendering: 'auto', display: 'block', flex: 'none', ...style }}
    />
  );
}
