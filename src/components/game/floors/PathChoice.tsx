'use client';

import type { CSSProperties } from 'react';
import { FLOOR_PATHS, type FloorPathId, type PathOfferPayload, type PlayerState } from '../../../../shared/types';
import { Icon } from '../ui';
import { HintNote } from './HintNote';

type PathChoiceProps = {
  offer: PathOfferPayload;
  playerId: string;
  players: Record<string, PlayerState>;
  onPick: (path: FloorPathId) => void;
};

const PATH_ICON: Record<FloorPathId, 'scale' | 'sword' | 'star'> = { steady: 'scale', blood: 'sword', whisper: 'star' };

/**
 * Kat arası dükkânın üstünde: bir sonraki katın yolu (shared/floors.ts). Co-op'ta
 * herkes oy verir; çoğunluk kazanır, eşitlikte oda sahibi. Oylar canlı görünür.
 * Kimse seçmezse kat olduğu gibi gelir.
 */
export function PathChoice({ offer, playerId, players, onPick }: PathChoiceProps) {
  const mine = offer.votes[playerId];
  const humans = Object.values(players).filter((p) => !p.isBot);
  const multi = humans.length > 1;
  return (
    <section aria-labelledby="path-title" data-path-choice>
      <div className="mb-2.5 flex flex-wrap items-baseline gap-x-3">
        <h3 id="path-title" className="gu-h">Sonraki Katın Yolu</h3>
        <p className="gu-label">
          {multi ? 'Herkes oy verir; çoğunluk kazanır, eşitlikte oda sahibi.' : 'Seçmezsen kat olduğu gibi gelir.'}
        </p>
      </div>
      <HintNote id="path_choice" text="Riskli yol daha iyi ganimet demek. Fısıltı Patikası sırlarla dolu." />
      <div className="grid gap-3 sm:grid-cols-3" role="radiogroup" aria-labelledby="path-title">
        {offer.options.map((id) => {
          const def = FLOOR_PATHS[id];
          const voters = humans.filter((p) => offer.votes[p.id] === id);
          const chosen = mine === id;
          return (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={chosen}
              className="gu-panel gu-card gap-2 p-3.5 text-left"
              data-tone="class"
              data-flat=""
              data-chosen={chosen ? '' : undefined}
              data-path={id}
              style={{ ['--c' as string]: def.color } as CSSProperties}
              onClick={() => onPick(id)}
            >
              <span className="flex w-full items-center gap-2.5">
                <span className="gu-avatar" style={{ ['--c' as string]: def.color, width: 40, height: 40 } as CSSProperties}>
                  <Icon name={PATH_ICON[id]} size={22} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[16px] font-semibold leading-tight text-[color:var(--gu-parch)]">{def.name}</span>
                  <span className="mt-0.5 block text-[13.5px] leading-snug text-[color:var(--gu-dim)]">{def.tagline}</span>
                </span>
              </span>
              <ul className="mt-1 grid gap-1 text-[13.5px] leading-snug">
                {def.pros.map((t) => <li key={t} className="flex gap-1.5 text-[color:var(--gu-good)]"><span aria-hidden>+</span><span>{t}</span></li>)}
                {def.cons.map((t) => <li key={t} className="flex gap-1.5 text-[color:var(--gu-danger-hi)]"><span aria-hidden>−</span><span>{t}</span></li>)}
              </ul>
              {multi && (
                <span className="mt-auto flex min-h-[20px] flex-wrap gap-1.5 pt-1 text-[13px] text-[color:var(--gu-mute)]" aria-label={`${voters.length} oy`}>
                  {voters.length === 0 ? 'Oy yok' : voters.map((p) => (
                    <span key={p.id} className="gu-chip" style={{ ['--c' as string]: def.color } as CSSProperties}>{p.name}</span>
                  ))}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}
