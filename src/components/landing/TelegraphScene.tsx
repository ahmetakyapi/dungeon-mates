'use client';

import { useEffect, useRef } from 'react';
import { SpriteRenderer } from '@/game/renderer/SpriteRenderer';
import {
  ATTACK_PROFILES, MONSTER_STATS, TELEGRAPH_CONE, TILE_SIZE, type MonsterType,
} from '../../../shared/types';
import {
  ANIM_MS, MS_PER_TICK, buildRoom, createLighting, drawSlash, drawTorch, easeOut, flicker,
  paintTiles, reducedMotion, span, sparks, sx, sy, telegraphShape,
} from './scene/kit';
import { usePixelFit } from './scene/usePixelFit';

export type ScenePhase = 'windup' | 'active' | 'recovery' | 'idle';

/**
 * A phase change, with how long the new phase will last. The page runs its
 * readout for exactly that long, so the bar in the copy and the danger area on
 * the canvas share one clock.
 */
export type PhaseEvent = { phase: ScenePhase; durationMs: number };

const COLS = 10;
const ROWS = 7;

/**
 * One attack, slowed down: windup → active → recovery.
 *
 * Durations come straight out of ATTACK_PROFILES — the table the server runs
 * combat from — so if the tuning changes, this changes with it. Only the clock
 * is stretched (`timeScale`); the phases keep their true proportions.
 */
export function TelegraphScene({
  monster = 'dark_knight', floor = 3, timeScale = 4, onPhase, className = '',
}: {
  monster?: MonsterType;
  floor?: number;
  timeScale?: number;
  onPhase?: (e: PhaseEvent) => void;
  className?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const onPhaseRef = useRef(onPhase);
  onPhaseRef.current = onPhase;
  usePixelFit(canvasRef, COLS * TILE_SIZE, ROWS * TILE_SIZE);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    canvas.width = COLS * TILE_SIZE;
    canvas.height = ROWS * TILE_SIZE;
    ctx.imageSmoothingEnabled = false;

    const sprites = new SpriteRenderer();
    const layer = paintTiles(sprites, buildRoom(COLS, ROWS, 2), floor);
    const light = createLighting();
    const reduced = reducedMotion();

    const profile = ATTACK_PROFILES[monster];
    const WIND = profile.windupTicks * MS_PER_TICK * timeScale;
    const ACT = profile.activeTicks * MS_PER_TICK * timeScale;
    const REC = profile.recoveryTicks * MS_PER_TICK * timeScale;
    // The pause between demonstrations is not part of the attack, so it is not stretched.
    const IDLE = 900;
    const duration = WIND + ACT + REC + IDLE;

    const box = Math.floor(TILE_SIZE * MONSTER_STATS[monster].size);
    const m = { x: 3.6, y: 3.9 };
    const home = { x: m.x + Math.min(profile.range * 0.8, 1.5), y: m.y + 0.1 };
    const away = { x: m.x + profile.range + 1.7, y: m.y + 0.9 };
    const cone = profile.telegraph === TELEGRAPH_CONE ? { dirX: 1, dirY: 0, arc: profile.arc } : null;

    let lastPhase: ScenePhase | null = null;

    const paint = (t: number, frame: number) => {
      let phase: ScenePhase;
      let wind = 0;
      let rec = 0;
      if (t < WIND) { phase = 'windup'; wind = t / WIND; }
      else if (t < WIND + ACT) { phase = 'active'; wind = 1; }
      else if (t < WIND + ACT + REC) { phase = 'recovery'; rec = (t - WIND - ACT) / REC; }
      else phase = 'idle';
      if (phase !== lastPhase) {
        lastPhase = phase;
        onPhaseRef.current?.({
          phase,
          durationMs: phase === 'windup' ? WIND : phase === 'active' ? ACT : phase === 'recovery' ? REC : IDLE,
        });
      }

      ctx.globalAlpha = 1;
      ctx.drawImage(layer, 0, 0);
      const cx = Math.round(m.x * TILE_SIZE);
      const cy = Math.round(m.y * TILE_SIZE);
      if (phase === 'windup' || phase === 'active') {
        telegraphShape(ctx, cx, cy + 4, profile.range * TILE_SIZE, wind, cone, wind > 0.8);
      }

      // Attacker: coils through the windup, snaps on the hit, flinches when punished.
      const punished = phase === 'recovery' && rec > 0.34 && rec < 0.44;
      ctx.save();
      if (phase === 'windup') {
        ctx.translate(cx, cy + 8);
        ctx.scale(1 + wind * 0.14, 1 - wind * 0.12);
        ctx.translate(-cx, -(cy + 8));
      } else if (punished) ctx.translate(-2, 0);
      sprites.drawMonster(
        ctx, Math.round(cx - box / 2), Math.round(cy + TILE_SIZE / 2 - box), monster, 'right', frame,
        punished, phase === 'active', false, false, false, false, 0, 0, 0, false,
      );
      ctx.restore();

      // Target: rolls clear as the area fills, comes back in for the opening.
      let k = 0;
      if (phase === 'windup') k = easeOut(Math.max(0, (wind - 0.7) / 0.3));
      else if (phase === 'active') k = 1;
      else if (phase === 'recovery') k = 1 - easeOut(Math.min(1, rec / 0.26));
      const px = home.x + (away.x - home.x) * k;
      const py = home.y + (away.y - home.y) * k;
      const swing = phase === 'recovery' ? span(rec, 0.26, 0.56) : 0;
      const moving = k > 0.02 && k < 0.98;
      if (moving) {
        ctx.globalAlpha = 0.3;
        sprites.drawPlayer(ctx, sx(px - (away.x - home.x) * 0.12), sy(py - (away.y - home.y) * 0.12), 'warrior', 'left', false, frame);
        ctx.globalAlpha = 1;
      }
      sprites.drawPlayer(ctx, sx(px), sy(py), 'warrior', 'left', swing > 0.1 && swing < 0.7, frame, false, false, false, false, false, 0, moving);
      if (swing > 0) {
        drawSlash(ctx, sx(px) + 6, sy(py) + 8, Math.PI, swing);
        sparks(ctx, cx + 5, cy, span(rec, 0.34, 0.56), 8, '#ffb85c', 10);
      }

      light.begin(canvas.width, canvas.height, 0.8);
      const torches = [2, COLS - 3];
      for (let i = 0; i < torches.length; i++) {
        const f = flicker(frame, i + 3);
        light.cut(torches[i] * TILE_SIZE + 8, 36, 56 * f);
        light.glow(torches[i] * TILE_SIZE + 8, 26, 38 * f);
      }
      light.cut(cx, cy, 44);
      light.cut(px * TILE_SIZE, py * TILE_SIZE, 34);
      light.apply(ctx);
      for (let i = 0; i < torches.length; i++) drawTorch(ctx, sprites, torches[i] * TILE_SIZE + 8, 20, frame, i);
    };

    if (reduced) {
      paint(WIND * 0.86, 0);
      return;
    }

    let visible = true;
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; }, { rootMargin: '80px' });
    io.observe(canvas);

    let raf = 0;
    let start = 0;
    let prev = 0;
    let acc = 0;
    let frame = 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (!visible || document.hidden) { start = 0; return; }
      // Restart from the top when it scrolls back in: the cycle reads best from the windup.
      if (!start) { start = now; prev = now; }
      acc += Math.min(64, now - prev);
      prev = now;
      while (acc >= ANIM_MS) { acc -= ANIM_MS; frame++; }
      paint((now - start) % duration, frame);
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); io.disconnect(); };
  }, [monster, floor, timeScale]);

  return (
    <div className={className}>
      <canvas ref={canvasRef} aria-hidden style={{ imageRendering: 'pixelated', display: 'block' }} />
    </div>
  );
}
