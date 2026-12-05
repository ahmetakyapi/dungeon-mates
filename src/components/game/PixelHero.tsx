'use client';

import { motion } from 'framer-motion';
import type { PlayerClass } from '../../../shared/types';
import { CLASS_STATS } from '../../../shared/types';
import { ClassPortrait } from '@/components/landing/ClassPortrait';
import { PORTRAIT_H, PORTRAIT_W } from '@/game/renderer/PortraitRenderer';

type PixelHeroProps = {
  playerClass: PlayerClass;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  animate?: boolean;
  glow?: boolean;
};

/**
 * Portrait height in CSS pixels. Whole multiples (or 1.5×) of the 96px bust so
 * the pixel grid stays even.
 */
const SIZES = {
  sm: PORTRAIT_H,
  md: PORTRAIT_H * 1.5,
  lg: PORTRAIT_H * 2,
  xl: PORTRAIT_H * 3,
} as const;

/**
 * A class's hero on a menu screen (lobby cards and the like): the animated
 * bust from PortraitRenderer with a class-coloured glow and a gentle float.
 *
 * This used to be four hand-placed div sprites plus a canvas fallback for the
 * two newer classes; all six now share the one portrait source, so a class
 * looks the same here, on the class picker and on the landing page.
 */
export function PixelHero({ playerClass, size = 'md', animate = true, glow = true }: PixelHeroProps) {
  const stats = CLASS_STATS[playerClass];
  const height = SIZES[size];
  const width = (height * PORTRAIT_W) / PORTRAIT_H;

  const portrait = <ClassPortrait cls={playerClass} height={height} still={!animate} />;

  return (
    <div className="relative flex items-center justify-center" style={{ width, height }}>
      {glow && (
        <motion.div
          aria-hidden
          className="absolute rounded-full blur-xl"
          style={{ width: width * 1.1, height: height * 0.8, backgroundColor: `${stats.color}26` }}
          animate={animate ? { scale: [1, 1.12, 1], opacity: [0.45, 0.75, 0.45] } : undefined}
          transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}
        />
      )}
      {animate ? (
        <motion.div
          className="relative"
          animate={{ y: [0, -3, 0] }}
          transition={{ duration: 2.8, repeat: Infinity, ease: 'easeInOut' }}
        >
          {portrait}
        </motion.div>
      ) : (
        <div className="relative">{portrait}</div>
      )}
    </div>
  );
}
