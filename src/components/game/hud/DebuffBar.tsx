'use client';

import type { CSSProperties } from 'react';
import type { PlayerState } from '../../../../shared/types';
import { TICK_RATE } from '../../../../shared/types';
import type { SkillIconName } from '@/game/ui/skillIcons';
import { SkillIcon } from '../ui';

type DebuffBarProps = {
  player: PlayerState;
};

type Entry = {
  key: string;
  icon: SkillIconName;
  label: string;
  color: string;
  /** Remaining ticks (20 per second) and the span they are measured against. */
  ticks: number;
  max: number;
  good?: boolean;
  /** The ticks are the real time left (not a flag): show the seconds. */
  timed?: boolean;
};

/**
 * What is on the player right now: poison, slow, stun, burn, freeze, and the
 * two buffs the state carries (shield, speed). Each is a small framed vector
 * icon (the same set as the skills) with a drain line under it; the name is
 * spoken and shown on hover.
 */
export function DebuffBar({ player }: DebuffBarProps) {
  const entries: Entry[] = [];
  if (player.shieldActive) entries.push({ key: 'shield', icon: 'w_ability', label: 'Kalkan', color: '#7fd1ff', ticks: 1, max: 1, good: true });
  if (player.speedBoosted) entries.push({ key: 'speed', icon: 'run', label: 'Hız', color: '#ffb85c', ticks: 1, max: 1, good: true });
  if (player.poisoned) entries.push({ key: 'poison', icon: 'c_ability', label: 'Zehir', color: '#9bd45a', ticks: 60, max: 60 });
  if (player.slowed) entries.push({ key: 'slow', icon: 'm_ability', label: 'Yavaş', color: '#9fd8ff', ticks: 60, max: 60 });
  if (player.stunTicks > 0) entries.push({ key: 'stun', icon: 'h_attack', label: 'Sersem', color: '#f5c04a', ticks: player.stunTicks, max: 60, timed: true });
  const ps = player as PlayerState & { burnTicks?: number; freezeTicks?: number };
  if (ps.burnTicks && ps.burnTicks > 0) entries.push({ key: 'burn', icon: 'm_attack', label: 'Yanma', color: '#ff8a3d', ticks: ps.burnTicks, max: 40, timed: true });
  if (ps.freezeTicks && ps.freezeTicks > 0) entries.push({ key: 'freeze', icon: 'm_ability', label: 'Donmuş', color: '#7dd3fc', ticks: ps.freezeTicks, max: 30, timed: true });

  if (entries.length === 0) return null;

  return (
    <ul className="gh-fx" aria-label="Üzerindeki etkiler">
      {entries.map((e) => {
        const pct = Math.max(0, Math.min(1, e.ticks / e.max));
        return (
          <li key={e.key} className="gh-fx-item gu-pop" style={{ ['--c' as string]: e.color } as CSSProperties} title={e.label}>
            <SkillIcon name={e.icon} size={20} hue={e.color} />
            <span className="sr-only">{e.label}</span>
            {e.timed && <span aria-hidden className="gu-fx-secs">{Math.max(1, Math.ceil(e.ticks / TICK_RATE))}</span>}
            {!e.good && <i aria-hidden style={{ transform: `scaleX(${pct})` }} />}
          </li>
        );
      })}
    </ul>
  );
}
