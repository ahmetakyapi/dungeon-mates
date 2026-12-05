'use client';

import { useEffect, useRef, type CSSProperties } from 'react';
import { SpriteRenderer } from '@/game/renderer/SpriteRenderer';
import { HERO_ACTION, getHeroFrame, heroIdlePhase, setHeroDensity } from '@/game/renderer/HeroSprites';
import { MONSTER_STATS, TILE_SIZE, type MonsterType, type PlayerClass } from '../../../shared/types';
import { ANIM_MS, densityFor, monsterArtState, monsterFigure, reducedMotion, watchArt, watchScreen } from './scene/kit';

/*
 * One live game figure on its own small canvas.
 *
 * The page shows a few dozen of these (the roster, the bestiary, the bosses),
 * so they share one SpriteRenderer and one clock: a single requestAnimationFrame
 * loop that only does work when the game's 8fps sprite frame advances, and only
 * for canvases that are on screen. Nothing runs in a hidden tab or under
 * reduced motion (each figure is then drawn once, standing).
 *
 * Heroes are vector chibi figures baked at the canvas's own density and
 * monsters are painted illustrations, so the backing store is sized to the
 * device pixels the canvas really covers and both are sampled smoothly at
 * full resolution. A monster waits for its illustration instead of flashing the
 * old procedural sprite first.
 *
 * Heroes face the viewer by default (`pose="front"`): an idle breath and
 * blink, a wave when the canvas first shows up and when the pointer comes
 * over it, a wave now and then while `moving` (a selected roster entry) and
 * a weapon flourish (the cast pose, sparkles and all) every `attackEvery`
 * frames. `pose="profile"` keeps the game's side view (walk, attack).
 *
 * The lists that feed this are read from shared/ at runtime, so a class or
 * monster can exist in the data before its sprite is drawn. A sprite that
 * comes out empty is replaced by a plain silhouette instead of a blank box.
 */

type Sub = { draw: (frame: number) => void; visible: () => boolean };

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
  subs.forEach((s) => { if (s.visible()) s.draw(frame); });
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
  compact: { w: 38, h: 60, ox: 11, oy: 40 },
  full: { w: 84, h: 62, ox: 34, oy: 42 },
} as const;

/**
 * Canvas box for a monster, in shares of its painted height: room for the
 * widest illustration, its breathing and a short hop, and nothing more, so a
 * layout can size the figure by its own height and trust it not to be cut.
 */
const MONSTER_BOX_W = 1.42;
const MONSTER_BOX_H = 1.12;

/** Front pose: frames a wave lasts, and the gap between waves while `moving`. */
const WAVE_FRAMES = 12;

/*
 * Front-pose frames are baked (vector figure → bitmap at the canvas's own
 * density) the first time they are shown, a few milliseconds each. Left to
 * the scroll, the party's first breaths and waves would bake while it slides
 * in. Instead each front figure queues its whole cycle (breath, blink, wave,
 * flourish) here as soon as it knows its density, and the queue drains in
 * idle time — normally while the reader is still on the first screen.
 */
type Warm = { cls: PlayerClass; act: number; ph: number; k: number };
const warmQueue: Warm[] = [];
const warmedKeys = new Set<string>();
let warmPending = false;
type IdleWin = Window & { requestIdleCallback?: (cb: (d: { timeRemaining(): number }) => void, o?: { timeout: number }) => number };

function drainWarm(deadline?: { timeRemaining(): number }) {
  warmPending = false;
  while (warmQueue.length > 0 && (!deadline || deadline.timeRemaining() > 8)) {
    const t = warmQueue.shift() as Warm;
    getHeroFrame(t.cls, 'down', t.act as (typeof HERO_ACTION)[keyof typeof HERO_ACTION], t.ph, undefined, false, t.k);
    if (!deadline) break;
  }
  if (warmQueue.length > 0) scheduleWarm();
}
function scheduleWarm() {
  if (warmPending) return;
  warmPending = true;
  const w = window as IdleWin;
  if (w.requestIdleCallback) w.requestIdleCallback(drainWarm, { timeout: 5000 });
  else window.setTimeout(() => drainWarm(), 120);
}
function warmFront(cls: PlayerClass, k: number) {
  const key = `${cls}:${k.toFixed(2)}`;
  if (warmedKeys.has(key)) return;
  warmedKeys.add(key);
  for (let ph = 0; ph < 8; ph++) warmQueue.push({ cls, act: HERO_ACTION.idle, ph, k });
  for (let ph = 0; ph < 4; ph++) warmQueue.push({ cls, act: HERO_ACTION.wave, ph, k });
  for (let ph = 0; ph < 2; ph++) warmQueue.push({ cls, act: HERO_ACTION.cast, ph, k });
  scheduleWarm();
}
const WAVE_EVERY = 56;
const FLOURISH_FRAMES = 6;

export function SpriteCanvas({
  kind, type, scale = 4, figure, color = '#8a8fa3', facing = 'right', attackEvery = 0, moving = true, heroBox = 'compact',
  pose = 'front', className, style,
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
  /** Players only: face the viewer (default) or keep the in-game side view (`facing`). */
  pose?: 'front' | 'profile';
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
    const front = kind === 'player' && pose === 'front';
    /** Frame a greeting wave started at (shared sprite clock); first sight greets. */
    let waveAt = -1e9;
    let greeted = false;

    const draw = (f: number) => {
      if (!k) return;
      ctx.setTransform(k, 0, 0, k, 0, 0);
      ctx.imageSmoothingEnabled = false;
      if (kind === 'player') setHeroDensity(k);
      ctx.clearRect(0, 0, w, h);
      if (blank) { drawSilhouette(ctx, w, h, color); return; }
      // The illustration is on its way: an empty pen beats a sprite that is about to be replaced.
      if (isMonster && stats && monsterArtState(type) === 'pending') return;
      const attacking = attackEvery > 0 && f % attackEvery >= attackEvery - 3;
      try {
        if (front) {
          if (!greeted) { greeted = true; waveAt = f + 2; }
          const cls = type as PlayerClass;
          const sinceWave = f - waveAt;
          const flourish = attackEvery > 0 && f % attackEvery >= attackEvery - FLOURISH_FRAMES;
          let act: number = HERO_ACTION.idle;
          let ph = heroIdlePhase(cls, f);
          if (sinceWave >= 0 && sinceWave < WAVE_FRAMES) { act = HERO_ACTION.wave; ph = sinceWave & 3; }
          else if (flourish) { act = HERO_ACTION.cast; ph = f & 1; }
          else if (moving && f % WAVE_EVERY < WAVE_FRAMES) { act = HERO_ACTION.wave; ph = f & 3; }
          sprites.drawPlayer(ctx, ox, oy, cls, 'down', false, f, false, false, false, false, false, 0, false, undefined, act, ph);
        } else if (kind === 'player') {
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
      // Two device pixels per CSS pixel is already crisp at these sizes; a 3x phone would pay more than double for nothing visible.
      const next = densityFor(cssW / w, w, h, 5_500_000, 2);
      if (Math.abs(next - k) < 0.01) return;
      k = next;
      canvas.width = Math.round(w * k);
      canvas.height = Math.round(h * k);
      if (front && !reducedMotion()) warmFront(type as PlayerClass, k);
      draw(frame);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(canvas);

    const screen = watchScreen(canvas, 60);
    const sub: Sub = { draw, visible: screen.visible };
    const off = subscribe(sub);
    const offArt = isMonster ? watchArt(() => draw(frame)) : null;
    const onEnter = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || frame - waveAt < WAVE_FRAMES) return;
      waveAt = frame;
      if (reducedMotion()) return;
      draw(frame);
    };
    if (front) canvas.addEventListener('pointerenter', onEnter);
    return () => {
      off(); offArt?.(); screen.stop(); ro.disconnect();
      if (front) canvas.removeEventListener('pointerenter', onEnter);
    };
  }, [kind, type, w, h, ox, oy, color, facing, attackEvery, moving, stats, pose]);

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
