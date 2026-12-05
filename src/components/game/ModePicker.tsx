'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { GAME_MODES, MODE_ORDER, DIFFICULTIES, dailyKey } from '../../../shared/types';
import type { GameModeId } from '../../../shared/types';
import { loadMeta, type MetaState } from '@/lib/meta-progression';
import { Button, Panel, PixelIcon } from './ui';

type ModePickerProps = {
  value: GameModeId;
  /** Only the host (or a solo player) may change the mode; everyone else sees it. */
  canEdit: boolean;
  onChange: (mode: GameModeId) => void;
  /** Tighter variant for the class-select overlay. */
  compact?: boolean;
  className?: string;
};

/** The player's own record in a mode, from local storage ('' if none yet). */
function personalBest(meta: MetaState | null, mode: GameModeId): string {
  if (!meta) return '';
  if (mode === 'endless') return meta.bestEndless > 0 ? `Rekorun: Derinlik ${meta.bestEndless}` : '';
  if (mode === 'bossrush') return meta.bestBossRush > 0 ? `Rekorun: ${meta.bestBossRush} boss` : '';
  if (mode === 'daily') {
    const today = meta.daily[dailyKey()];
    if (!today) return 'Bugün henüz denemedin';
    return today.outcome === 'victory' ? 'Bugünün seferini tamamladın' : `Bugünkü en iyin: Kat ${today.floors}`;
  }
  if (mode === 'weekly') return 'Mutatörler ve en iyi sonucun Mücadeleler panelinde';
  return meta.bestFloor > 0 ? `En iyi kat: ${Math.min(10, meta.bestFloor)}/10` : '';
}

/**
 * The game modes as a radio group — same shape and frame as DifficultyPicker, and like it
 * every word comes from shared/ (shared/modes.ts), so the picker can never
 * describe a rule the server does not run.
 */
export function ModePicker({ value, canEdit, onChange, compact = false, className = '' }: ModePickerProps) {
  const active = GAME_MODES[value] ?? GAME_MODES.story;
  // localStorage is client-only: read it after mount.
  const [meta, setMeta] = useState<MetaState | null>(null);
  useEffect(() => { setMeta(loadMeta()); }, []);
  const best = personalBest(meta, value);

  return (
    <div className={`w-full ${className}`}>
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <p className="text-[15px] font-semibold text-[color:var(--gu-parch)]">Mod</p>
        {!canEdit && <p className="gu-label">Oda sahibi belirler</p>}
      </div>

      <div role="radiogroup" aria-label="Oyun modu" className="gu-seg gu-seg--wrap" data-cols={compact ? 2 : undefined} data-odd={MODE_ORDER.length % 2 ? '' : undefined}>
        {MODE_ORDER.map((id) => {
          const def = GAME_MODES[id];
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
      <p className="gu-label mt-1.5">
        {active.rules}
        {active.fixedDifficulty ? ` (${DIFFICULTIES[active.fixedDifficulty].name})` : ''}
      </p>
      {best && <p className="gu-label mt-1 text-[color:var(--gu-dim)]">{best}</p>}
    </div>
  );
}

type ModeBadgeProps = {
  value: GameModeId;
  canEdit: boolean;
  onChange: (mode: GameModeId) => void;
};

/**
 * The run's mode as a button in the class-select header, beside the difficulty
 * badge: shows the mode, opens the picker in a panel that hangs under it. Solo has no lobby, so this is where a solo
 * player chooses.
 */
export function ModeBadge({ value, canEdit, onChange }: ModeBadgeProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const def = GAME_MODES[value] ?? GAME_MODES.story;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    const onDown = (e: PointerEvent) => {
      if (rootRef.current && e.target instanceof Node && !rootRef.current.contains(e.target)) setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <Button
        aria-expanded={open}
        aria-controls="mode-panel"
        onClick={() => setOpen((v) => !v)}
      >
        <span className="font-[family-name:var(--font-body)] text-[14px] font-medium text-[color:var(--gu-dim)]">Mod</span>
        <span style={{ color: def.color }}>{def.name}</span>
        <PixelIcon name={open ? 'up' : 'down'} size={12} />
      </Button>
      {open && (
        <Panel
          id="mode-panel"
          className="gu-pop absolute right-0 top-full z-40 mt-3 w-[min(26rem,calc(100vw-1.75rem))] p-4 max-sm:left-0 max-sm:right-auto"
        >
          <ModePicker compact value={value} canEdit={canEdit} onChange={onChange} />
        </Panel>
      )}
    </div>
  );
}
