'use client';

import { useEffect, useRef } from 'react';
import {
  drawPortrait, PORTRAIT_GREET_S, PORTRAIT_W, PORTRAIT_H, type PortraitClass,
} from '@/game/renderer/PortraitRenderer';

/**
 * A live class portrait: the class's chibi hero framed as a bust
 * (PortraitRenderer), facing the viewer, breathing and blinking. It waves
 * hello when it appears, when the pointer comes over it and whenever `greet`
 * turns true (a selected or hovered class card).
 *
 * The backing store follows the CSS size times the device ratio and the hero
 * is baked at that density, so it is sharp at any size. The renderer caches
 * every frame, so the loop here only does work when the portrait actually
 * changes (eight times a second), and not at all while the canvas is off
 * screen or the tab is hidden. Reduced motion (or `still`) gets one frame
 * with the eyes open and no wave.
 */
export function ClassPortrait({
  cls, className = '', height = 192, still = false, greet = false, greetOnMount = true, skin = 0,
}: {
  cls: PortraitClass;
  className?: string;
  /** CSS pixels. */
  height?: number;
  still?: boolean;
  /** Wave once each time this turns true. */
  greet?: boolean;
  /** Wave once when the portrait first appears on screen. */
  greetOnMount?: boolean;
  /** Look index in the class (`shared/cosmetics.ts` → `cosmeticIndex`); 0 = default. */
  skin?: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  /** Clock time (ms) the current greeting started; -inf = none. */
  const greetAt = useRef(-1e9);
  const clock = useRef(0);

  useEffect(() => {
    if (greet) greetAt.current = clock.current;
  }, [greet]);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let t = 0.6;
    const greetFor = () => (clock.current - greetAt.current) / 1000;
    const fit = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      const cssH = canvas.clientHeight || height;
      const h = Math.max(PORTRAIT_H, Math.round(cssH * dpr));
      const w = Math.round((h * PORTRAIT_W) / PORTRAIT_H);
      if (canvas.width === w && canvas.height === h) return;
      canvas.width = w;
      canvas.height = h;
      drawPortrait(ctx, cls, t, greetFor(), skin);
    };
    fit();
    drawPortrait(ctx, cls, t, -1, skin);
    const ro = new ResizeObserver(fit);
    ro.observe(canvas);

    const reduced = still || (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
    if (reduced) return () => ro.disconnect();

    let visible = true;
    let seen = false;
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible && !seen) { seen = true; if (greetOnMount) greetAt.current = clock.current + 250; }
    }, { rootMargin: '0px' });
    io.observe(canvas);
    const onEnter = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && greetFor() > PORTRAIT_GREET_S) greetAt.current = clock.current;
    };
    canvas.addEventListener('pointerenter', onEnter);

    let raf = 0;
    let start = 0;
    let lastStep = -1;

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (!start) start = now;
      clock.current = now - start;
      if (!visible || document.hidden) return;
      // The art moves in steps; redrawing between them would change nothing.
      const step = Math.floor(clock.current / 125);
      if (step === lastStep) return;
      lastStep = step;
      t = clock.current / 1000;
      drawPortrait(ctx, cls, t, greetFor(), skin);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf); io.disconnect(); ro.disconnect();
      canvas.removeEventListener('pointerenter', onEnter);
    };
  }, [cls, still, height, greetOnMount, skin]);

  return (
    <canvas
      ref={ref}
      aria-hidden
      className={className}
      style={{
        height, width: 'auto', maxWidth: '100%', aspectRatio: `${PORTRAIT_W} / ${PORTRAIT_H}`, objectFit: 'contain',
        display: 'block', margin: '0 auto',
      }}
    />
  );
}
