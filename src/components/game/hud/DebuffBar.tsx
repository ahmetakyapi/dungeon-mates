'use client';

import type { CSSProperties } from 'react';
import type { PlayerState } from '../../../../shared/types';
import { PixelIcon, type IconName } from '../ui';

type DebuffBarProps = {
  player: PlayerState;
};

type Entry = {
  key: string;
  icon: IconName;
  label: string;
  color: string;
  /** Remaining ticks (20 per second) and the span they are measured against. */
  ticks: number;
  max: number;
  good?: boolean;
};

/**
 * What is on the player right now: poison, slow, stun, burn, freeze, and the
 * two buffs the state carries (shield, speed). Each is a framed pixel icon with
 * a drain bar under it; the name is spoken and shown on hover.
 */
export function DebuffBar({ player }: DebuffBarProps) {
  const entries: Entry[] = [];
  if (player.shieldActive) entries.push({ key: 'shield', icon: 'shield', label: 'Kalkan', color: '#7fd1ff', ticks: 1, max: 1, good: true });
  if (player.speedBoosted) entries.push({ key: 'speed', icon: 'dash', label: 'Hız', color: '#ffb85c', ticks: 1, max: 1, good: true });
  if (player.poisoned) entries.push({ key: 'poison', icon: 'venom', label: 'Zehir', color: '#9bd45a', ticks: 60, max: 60 });
  if (player.slowed) entries.push({ key: 'slow', icon: 'snow', label: 'Yavaş', color: '#9fd8ff', ticks: 60, max: 60 });
  if (player.stunTicks > 0) entries.push({ key: 'stun', icon: 'spark', label: 'Sersem', color: '#f5c04a', ticks: player.stunTicks, max: 60 });
  const ps = player as PlayerState & { burnTicks?: number; freezeTicks?: number };
  if (ps.burnTicks && ps.burnTicks > 0) entries.push({ key: 'burn', icon: 'flame', label: 'Yanma', color: '#ff8a3d', ticks: ps.burnTicks, max: 40 });
  if (ps.freezeTicks && ps.freezeTicks > 0) entries.push({ key: 'freeze', icon: 'snow', label: 'Donmuş', color: '#7dd3fc', ticks: ps.freezeTicks, max: 30 });

  if (entries.length === 0) return null;

  return (
    <ul className="mt-2 flex flex-wrap gap-2" aria-label="Üzerindeki etkiler">
      {entries.map((e) => {
        const pct = Math.max(0, Math.min(1, e.ticks / e.max));
        return (
          <li
            key={e.key}
            className="gu-pop relative grid h-8 w-8 place-items-center"
            style={{
              color: e.color,
              background: '#10121b',
              boxShadow: `0 -2px 0 0 ${e.color}, 0 2px 0 0 ${e.color}, -2px 0 0 0 ${e.color}, 2px 0 0 0 ${e.color}`,
            } as CSSProperties}
            title={e.label}
          >
            <PixelIcon name={e.icon} size={24} />
            <span className="sr-only">{e.label}</span>
            {!e.good && (
              <span
                aria-hidden
                className="absolute inset-x-0 bottom-0 h-[3px] origin-left"
                style={{ background: e.color, transform: `scaleX(${pct})` }}
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}
