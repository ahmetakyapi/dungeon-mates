'use client';

import { useEffect, type RefObject } from 'react';

/**
 * Sizes a pixel-art canvas to the largest whole multiple of its logical size
 * that fits its parent. A fractional scale makes some pixels wider than
 * others, which is the one thing pixel art cannot survive.
 */
export function usePixelFit(ref: RefObject<HTMLCanvasElement>, logicalW: number, logicalH: number, maxScale = 8): void {
  useEffect(() => {
    const canvas = ref.current;
    const parent = canvas?.parentElement;
    if (!canvas || !parent) return;
    const fit = () => {
      const k = Math.max(1, Math.min(maxScale, Math.floor(parent.clientWidth / logicalW)));
      canvas.style.width = `${logicalW * k}px`;
      canvas.style.height = `${logicalH * k}px`;
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(parent);
    return () => ro.disconnect();
  }, [ref, logicalW, logicalH, maxScale]);
}
