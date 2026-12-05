'use client';

import { memo, useEffect, useRef } from 'react';
import type { PlayerClass } from '../../../../shared/types';
import { drawPortrait, PORTRAIT_W, PORTRAIT_H } from '@/game/renderer/PortraitRenderer';

/**
 * Head-and-shoulders crop of the class portrait for the HUD frames.
 *
 * A single still frame drawn through PortraitRenderer.drawPortrait — whatever
 * that module draws for a class is what shows here, so a redrawn portrait
 * needs no change in the HUD. The crop is the head and shoulders, top-centre of the 80×96 figure.
 */
const CROP = 50;
const CROP_X = Math.round((PORTRAIT_W - CROP) / 2);
const CROP_Y = 8;

export const HudPortrait = memo(function HudPortrait({ playerClass, dimmed = false }: { playerClass: PlayerClass; dimmed?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const full = document.createElement('canvas');
    full.width = PORTRAIT_W;
    full.height = PORTRAIT_H;
    const fctx = full.getContext('2d');
    if (!fctx) return;
    fctx.imageSmoothingEnabled = false;
    try {
      drawPortrait(fctx, playerClass, 0);
    } catch {
      return;
    }
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, CROP, CROP);
    ctx.drawImage(full, CROP_X, CROP_Y, CROP, CROP, 0, 0, CROP, CROP);
  }, [playerClass]);

  return (
    <canvas
      ref={ref}
      width={CROP}
      height={CROP}
      aria-hidden
      style={{
        width: '100%',
        height: '100%',
        display: 'block',
        imageRendering: 'pixelated',
        filter: dimmed ? 'grayscale(1) brightness(0.55)' : undefined,
      }}
    />
  );
});
