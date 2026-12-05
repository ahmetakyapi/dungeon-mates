'use client';

import { useEffect, useRef, type CSSProperties } from 'react';
import { SpriteRenderer } from '@/game/renderer/SpriteRenderer';
import { MONSTER_STATS, TILE_SIZE, type MonsterType, type PlayerClass } from '../../../shared/types';
import { ANIM_MS, reducedMotion } from './scene/kit';

/*
 * One live game sprite on its own small canvas.
 *
 * The page shows a few dozen of these (the roster, the bestiary, the bosses),
 * so they share one SpriteRenderer and one clock: a single requestAnimationFrame
 * loop that only does work when the game's 8fps sprite frame advances, and only
 * for canvases that are on screen. Nothing runs in a hidden tab or under
 * reduced motion (each sprite is then drawn once, standing).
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

const PAD = 2;
/** Two bosses are painted wider than their hit box and need the room. */
const WIDE_PAD = 10;

export function SpriteCanvas({
  kind, type, scale = 4, color = '#8a8fa3', facing = 'right', attackEvery = 0, moving = true, className, style,
}: {
  kind: 'player' | 'monster';
  /** A PlayerClass or MonsterType key. Unknown keys fall back to a silhouette. */
  type: string;
  /** CSS pixels per sprite pixel. Overridable in CSS through --sprite-scale. */
  scale?: number;
  /** Used for the silhouette fallback. */
  color?: string;
  facing?: 'left' | 'right';
  /** Play the attack pose for a few frames every N sprite frames (0 = never). */
  attackEvery?: number;
  moving?: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const stats = kind === 'monster' ? MONSTER_STATS[type as MonsterType] : undefined;
  const box = kind === 'monster' ? Math.floor(TILE_SIZE * (stats?.size ?? 1)) : TILE_SIZE;
  const pad = type === 'boss_flame_knight' || type === 'boss_demon' ? WIDE_PAD : PAD;
  const size = box + pad * 2;

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    canvas.width = size;
    canvas.height = size;
    ctx.imageSmoothingEnabled = false;
    const sprites = sharedSprites();
    let blank: boolean | null = null;

    const draw = (f: number) => {
      ctx.clearRect(0, 0, size, size);
      if (blank) { drawSilhouette(ctx, size, size, color); return; }
      const attacking = attackEvery > 0 && f % attackEvery >= attackEvery - 3;
      try {
        if (kind === 'player') {
          sprites.drawPlayer(ctx, pad, pad, type as PlayerClass, facing, attacking, f, false, false, false, false, false, 0, moving);
        } else if (stats) {
          sprites.drawMonster(ctx, pad, pad, type as MonsterType, facing, f, false, attacking, false, false, false, false, 0, 0, 0, moving);
        }
      } catch {
        blank = true;
      }
      if (blank === null) blank = isBlank(ctx, size, size);
      if (blank) { ctx.clearRect(0, 0, size, size); drawSilhouette(ctx, size, size, color); }
    };

    draw(0);
    const sub: Sub = { draw, visible: false };
    const io = new IntersectionObserver(([e]) => { sub.visible = e.isIntersecting; }, { rootMargin: '60px' });
    io.observe(canvas);
    const off = subscribe(sub);
    return () => { off(); io.disconnect(); };
  }, [kind, type, size, pad, color, facing, attackEvery, moving, stats]);

  return (
    <canvas
      ref={ref}
      aria-hidden
      className={className}
      style={{
        width: `calc(${size}px * var(--sprite-scale, ${scale}))`,
        height: `calc(${size}px * var(--sprite-scale, ${scale}))`,
        imageRendering: 'pixelated',
        display: 'block',
        flex: 'none',
        ...style,
      }}
    />
  );
}
