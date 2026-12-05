'use client';

import { GAME_MODES, DEFAULT_MODE, floorLabel } from '../../../shared/types';
import type { GameModeId } from '../../../shared/types';
import { Chip } from './ui';

type ModeTagProps = {
  mode: GameModeId | undefined;
  /** Current (or final) floor; adds the mode's own progress label ("Derinlik 14", "Boss 2/5"). */
  floor?: number;
  /** Günlük Sefer: the day the dungeon was seeded with. */
  dailySeed?: string;
  className?: string;
};

/**
 * A chip naming the run's mode, for the HUD header, the game-over header and
 * the run summary. Same frame as the difficulty chip beside it.
 */
export function ModeTag({ mode, floor, dailySeed, className = '' }: ModeTagProps) {
  const def = GAME_MODES[mode ?? DEFAULT_MODE] ?? GAME_MODES[DEFAULT_MODE];
  return (
    <Chip color={def.color} className={className} title={def.description}>
      {def.name}
      {floor !== undefined ? ` · ${floorLabel(def.id, floor)}` : ''}
      {dailySeed ? ` · ${dailySeed}` : ''}
    </Chip>
  );
}
