'use client';

import { useEffect, useRef } from 'react';
import {
  drawPortrait, PORTRAIT_W, PORTRAIT_H, type PortraitClass,
} from '@/game/renderer/PortraitRenderer';

/**
 * A live class portrait: the 80×96 anime-style bust from PortraitRenderer,
 * with its hair sway, breath and blink.
 *
 * The renderer bakes and caches every frame, so the loop here only does work
 * when the portrait actually changes (about eight times a second), and not at
 * all while the canvas is off screen or the tab is hidden. Reduced motion (or
 * `still`) gets one frame with the eyes open.
 */
export function ClassPortrait({
  cls, className = '', height = 192, still = false,
}: {
  cls: PortraitClass;
  className?: string;
  /** CSS pixels. Multiples of 96 keep the pixel grid even. */
  height?: number;
  still?: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    canvas.width = PORTRAIT_W;
    canvas.height = PORTRAIT_H;
    ctx.imageSmoothingEnabled = false;

    const reduced = still || (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
    drawPortrait(ctx, cls, 0.6);
    if (reduced) return;

    let visible = true;
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; }, { rootMargin: '120px' });
    io.observe(canvas);

    let raf = 0;
    let start = 0;
    let lastStep = -1;

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (!visible || document.hidden) return;
      if (!start) start = now;
      // The art moves in steps; redrawing between them would change nothing.
      const step = Math.floor((now - start) / 60);
      if (step === lastStep) return;
      lastStep = step;
      drawPortrait(ctx, cls, (now - start) / 1000);
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); io.disconnect(); };
  }, [cls, still]);

  return (
    <canvas
      ref={ref}
      aria-hidden
      className={className}
      style={{
        height, width: 'auto', maxWidth: '100%', aspectRatio: `${PORTRAIT_W} / ${PORTRAIT_H}`, objectFit: 'contain',
        imageRendering: 'pixelated', display: 'block', margin: '0 auto',
      }}
    />
  );
}
