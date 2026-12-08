'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { DIFFICULTIES } from '../../../shared/types';
import type { DifficultyId } from '../../../shared/types';
import { DifficultyPicker } from './DifficultyPicker';
import { Button, Panel, Icon } from './ui';

type DifficultyBadgeProps = {
  value: DifficultyId;
  canEdit: boolean;
  onChange: (difficulty: DifficultyId) => void;
};

/**
 * The run's tier as a button in the class-select header; it opens the picker
 * in a panel that hangs under it. A disclosure rather than an inline block so
 * the class cards keep the screen.
 */
export function DifficultyBadge({ value, canEdit, onChange }: DifficultyBadgeProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const def = DIFFICULTIES[value];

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
        aria-controls="difficulty-panel"
        className="gu-run-seg"
        style={{ ['--c' as string]: def.color } as CSSProperties}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="gu-run-ico"><Icon name="skull" size={18} /></span>
        <span className="gu-run-txt"><span className="gu-run-k">Zorluk</span><span className="gu-run-v">{def.name}</span></span>
        <Icon name={open ? 'chevronUp' : 'chevronDown'} size={14} className="gu-run-chev" />
      </Button>
      {open && (
        <Panel
          id="difficulty-panel"
          className="gu-pop absolute right-0 top-full z-40 mt-3 w-[min(26rem,calc(100vw-1.75rem))] p-4 max-sm:left-0 max-sm:right-auto"
        >
          <DifficultyPicker compact value={value} canEdit={canEdit} onChange={onChange} />
        </Panel>
      )}
    </div>
  );
}
