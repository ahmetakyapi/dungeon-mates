'use client';

import type { CSSProperties } from 'react';
import {
  CURSES, CURSE_ORDER, CURSE_PRESETS, CURSE_REWARD_PER_HEAT, MAX_HEAT, curseRank, heatOf,
} from '../../../shared/types';
import type { CurseId, CurseLoadout } from '../../../shared/types';

type CursePickerProps = {
  value: CurseLoadout;
  canEdit: boolean;
  onChange: (curses: CurseLoadout) => void;
};

/**
 * Lanetli Sefer'in lanet seçimi: her lanetin kademesi, toplam ısı ve ödül
 * artışı. Ad, açıklama ve sayılar `shared/curses.ts`'ten; sunucu yükü yeniden
 * temizler (`sanitizeCurses`), burada yalnız sınırlar gösterilir.
 */
export function CursePicker({ value, canEdit, onChange }: CursePickerProps) {
  const heat = heatOf(value);
  const set = (id: CurseId, rank: number): void => {
    const next: CurseLoadout = { ...value, [id]: Math.max(0, Math.min(CURSES[id].maxRank, rank)) };
    if (!next[id]) delete next[id];
    onChange(next);
  };

  return (
    <div className="mt-3" data-testid="curse-picker">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-[15px] font-semibold text-[color:var(--gu-parch)]">
          Lanetler <span className="font-[family-name:var(--gu-mono)] text-[#e879f9]">Isı {heat}</span>
          <span className="text-[color:var(--gu-dim)]"> / {MAX_HEAT}</span>
        </p>
        <p className="gu-label text-[color:var(--gu-gold)]">
          {heat > 0 ? `Altın ödülü +%${Math.round(heat * CURSE_REWARD_PER_HEAT * 100)}` : 'Lanet yoksa ödül de yok'}
        </p>
      </div>

      {canEdit && (
        <div className="mb-2 flex flex-wrap gap-1.5">
          {CURSE_PRESETS.map((p) => (
            <button key={p.name} type="button" className="gu-curse-btn gu-curse-preset" onClick={() => onChange({ ...p.loadout })}>
              {p.name} · {heatOf(p.loadout)}
            </button>
          ))}
          <button type="button" className="gu-curse-btn gu-curse-preset" disabled={heat === 0} onClick={() => onChange({})}>
            Temizle
          </button>
        </div>
      )}

      <div className="gu-curse-list">
        {CURSE_ORDER.map((id) => {
          const def = CURSES[id];
          const rank = curseRank(value, id);
          return (
            <div key={id} className="gu-curse" style={{ ['--c' as string]: def.color } as CSSProperties}>
              <div className="min-w-0">
                <p className="gu-curse-name">{def.name}{def.heat > 1 ? <span className="text-[color:var(--gu-dim)]"> · {def.heat} ısı</span> : null}</p>
                <p className="gu-curse-desc">{def.description}</p>
                <div className="gu-curse-pips mt-1" aria-label={`Kademe ${rank} / ${def.maxRank}`}>
                  {Array.from({ length: def.maxRank }, (_, i) => (
                    <span key={i} className="gu-curse-pip" data-on={i < rank ? '' : undefined} />
                  ))}
                </div>
              </div>
              {canEdit && (
                <div className="flex shrink-0 gap-1">
                  <button type="button" className="gu-curse-btn" aria-label={`${def.name} azalt`} disabled={rank === 0} onClick={() => set(id, rank - 1)}>
                    −
                  </button>
                  <button type="button" className="gu-curse-btn" aria-label={`${def.name} artır`} disabled={rank >= def.maxRank} onClick={() => set(id, rank + 1)}>
                    +
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
