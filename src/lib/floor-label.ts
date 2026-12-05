import { DEFAULT_MODE, floorLabel } from '../../shared/types';
import type { GameModeId } from '../../shared/types';

/**
 * A floor's name for a heading: "Kat 4", "Derinlik 13", "Boss 2/5".
 * floorLabel (shared/modes.ts) is the progress form with the total ("Kat 4/10");
 * headings that sit next to a floor's own name drop the total where the mode has one.
 */
export function floorHeading(mode: GameModeId | undefined, floor: number): string {
  const m = mode ?? DEFAULT_MODE;
  return m === 'endless' || m === 'bossrush' ? floorLabel(m, floor) : `Kat ${floor}`;
}
