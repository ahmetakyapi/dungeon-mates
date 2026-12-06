'use client';

import type { CSSProperties } from 'react';
import { POWER_UPS, POWER_UP_ORDER, TICK_RATE } from '../../../../shared/types';
import type { PlayerState } from '../../../../shared/types';

/**
 * Güç Küreleri: the local player's active powers as chips — glyph, name, a
 * draining ring and the seconds left. Ending powers blink. Every word and
 * number comes from shared/powerups.ts.
 */
export function PowerHud({ player }: { player: PlayerState }) {
  const powers = player.powers;
  if (!powers) return null;
  const items = POWER_UP_ORDER.filter((id) => powers[id] !== undefined);
  if (items.length === 0) return null;
  return (
    <ul className="gh-pow" aria-label="Etkin güçler">
      {items.map((id) => {
        const def = POWER_UPS[id];
        const left = powers[id] ?? 0;
        const pct = Math.max(0, Math.min(1, left / def.durationTicks));
        const secs = Math.max(1, Math.ceil(left / TICK_RATE));
        return (
          <li
            key={id}
            className="gh-pow-chip gu-pop"
            data-ending={left < TICK_RATE * 2 ? '' : undefined}
            style={{ ['--c' as string]: def.color, ['--p' as string]: pct } as CSSProperties}
            title={def.desc}
          >
            <span className="gh-pow-ring" aria-hidden><b>{def.glyph}</b></span>
            <span className="gh-pow-name">{def.name}</span>
            <span className="gh-pow-secs gu-num">{secs}</span>
          </li>
        );
      })}
    </ul>
  );
}
