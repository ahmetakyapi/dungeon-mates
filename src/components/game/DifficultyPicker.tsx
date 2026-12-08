'use client';

import type { CSSProperties } from 'react';
import { DIFFICULTIES, DIFFICULTY_ORDER } from '../../../shared/types';
import type { DifficultyId } from '../../../shared/types';

type DifficultyPickerProps = {
  value: DifficultyId;
  /** Only the host (or a solo player) may change the tier; everyone else sees it. */
  canEdit: boolean;
  onChange: (difficulty: DifficultyId) => void;
  /** Tighter variant for the class-select overlay. */
  compact?: boolean;
  className?: string;
};

const pct = (mult: number): string => {
  const delta = Math.round((mult - 1) * 100);
  if (delta === 0) return 'standart';
  return `${delta > 0 ? '+' : '−'}%${Math.abs(delta)}`;
};

/**
 * The four difficulty tiers as a radio group. The numbers shown are the same
 * multipliers the server applies (shared/difficulty.ts), so the row can never
 * promise something the run does not do.
 */
export function DifficultyPicker({ value, canEdit, onChange, compact = false, className = '' }: DifficultyPickerProps) {
  const active = DIFFICULTIES[value];
  const facts: [string, string][] = [
    ['Canavar canı', pct(active.monsterHp)],
    ['Canavar hasarı', pct(active.monsterDamage)],
    ['Altın', pct(active.gold)],
    ['Deneyim', pct(active.xp)],
    ['Kadim Altın', `×${active.shardMult}`],
  ];

  return (
    <div className={`w-full ${className}`}>
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <p className="text-[15px] font-semibold text-[color:var(--gu-parch)]">Zorluk</p>
        {!canEdit && <p className="gu-label">Oda sahibi belirler</p>}
      </div>

      <div role="radiogroup" aria-label="Zorluk" className="gu-seg">
        {DIFFICULTY_ORDER.map((id) => {
          const def = DIFFICULTIES[id];
          const selected = id === value;
          return (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={!canEdit}
              onClick={() => { if (canEdit && !selected) onChange(id); }}
              className="gu-seg-btn"
              style={{ ['--c' as string]: def.color, minHeight: compact ? 36 : undefined } as CSSProperties}
            >
              {def.name}
            </button>
          );
        })}
      </div>

      <p className="gu-text mt-2.5 text-[color:var(--gu-parch)]" aria-live="polite">{active.description}</p>
      <ul className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1">
        {facts.map(([label, v]) => (
          <li key={label} className="gu-label">
            {label} <span className="gu-num font-semibold text-[color:var(--gu-dim)]">{v}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
