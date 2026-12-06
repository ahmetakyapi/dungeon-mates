'use client';

import { memo, useEffect, useRef } from 'react';
import type { PlayerClass } from '../../../../shared/types';
import { cosmeticIndex } from '../../../../shared/cosmetics';
import { drawPortraitAt, portraitFaceBox, PORTRAIT_W } from '@/game/renderer/PortraitRenderer';

/**
 * Head-and-shoulders crop of the class portrait for the HUD frames: the
 * class's chibi hero (PortraitRenderer), cropped to its face box. Whatever
 * that module draws for a class is what shows here. The backing store holds
 * three device pixels per portrait unit so it stays sharp on dense screens;
 * a single still frame.
 */
const RES = 3;

export const HudPortrait = memo(function HudPortrait({ playerClass, dimmed = false, cosmetic }: { playerClass: PlayerClass; dimmed?: boolean; cosmetic?: string }) {
  const skin = cosmeticIndex(playerClass, cosmetic);
  const ref = useRef<HTMLCanvasElement>(null);
  const box = portraitFaceBox(playerClass);
  const size = Math.round(box.size * RES);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const b = portraitFaceBox(playerClass);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    try {
      drawPortraitAt(ctx, playerClass, 0, -b.x * RES, -b.y * RES, PORTRAIT_W * RES, -1, skin);
    } catch {
      /* an empty frame beats a broken HUD */
    }
  }, [playerClass, size, skin]);

  return (
    <canvas
      ref={ref}
      width={size}
      height={size}
      aria-hidden
      style={{
        width: '100%',
        height: '100%',
        display: 'block',
        filter: dimmed ? 'grayscale(1) brightness(0.55)' : undefined,
      }}
    />
  );
});
