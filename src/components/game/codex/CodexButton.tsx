'use client';

import { useCallback, useState } from 'react';
import { createPortal } from 'react-dom';
import { codexProgress } from '../../../../shared/types';
import { useCodex } from '@/lib/codex-store';
import { CodexPanel } from './CodexPanel';

/**
 * "Keşif Defteri" (kod adı Kodeks) düğmesi ve açtığı panel, tek parça (ChallengesButton gibi): bir
 * ekrana tek satırla eklenir. `className` verilirse o ekranın düğme sınıfını
 * giyer; yanında tamamlanma yüzdesi.
 */
export function CodexButton({ className, compact = false, label = 'Keşif Defteri' }: {
  className?: string;
  /** A small quiet button, the size of the links beside it (lobby header). */
  compact?: boolean;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const state = useCodex();
  const close = useCallback(() => setOpen(false), []);
  const pct = state ? Math.floor(codexProgress(state).pct * 100) : null;
  return (
    <>
      <button
        type="button"
        className={className ?? 'gu-btn cx-open'}
        data-variant={compact ? 'quiet' : undefined}
        data-size={compact ? 'sm' : undefined}
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        data-codex-open
      >
        {label}
        {pct !== null && <span className="cx-open-badge" aria-label={`Keşif Defteri yüzde ${pct} dolu`}>%{pct}</span>}
      </button>
      {open && typeof document !== 'undefined' && createPortal(<div className="gu"><CodexPanel onClose={close} /></div>, document.body)}
    </>
  );
}
