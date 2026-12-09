'use client';

import { useCallback, useState } from 'react';
import { createPortal } from 'react-dom';
import { activeChallenges } from '../../../../shared/types';
import { useChallenges } from '@/lib/challenge-store';
import { ChallengesPanel } from './ChallengesPanel';
import styles from './challenges.module.css';

/**
 * "Mücadeleler" düğmesi ve açtığı panel, tek parça: bir ekrana tek satırla
 * eklenir. Rozet, günün bitmemiş hedef sayısını gösterir. `className` verilirse
 * düğme o ekranın kendi sınıflarını giyer (rozet yine çizilir).
 */
export function ChallengesButton({ className, wide = false, compact = false, label = 'Mücadeleler' }: {
  className?: string;
  wide?: boolean;
  /** A small quiet `gu-btn`, the size of the links beside it (lobby header). */
  compact?: boolean;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const state = useChallenges();
  const close = useCallback(() => setOpen(false), []);

  let left = 0;
  if (state) {
    for (const c of activeChallenges(state).daily) if (!state.daily.claimed.includes(c.id)) left++;
  }

  return (
    <>
      <button
        type="button"
        className={className ?? (compact ? `gu-btn ${styles.root}` : `${styles.root} ${styles.openButton} ${wide ? styles.openButtonWide : ''}`)}
        data-variant={compact ? 'quiet' : undefined}
        data-size={compact ? 'sm' : undefined}
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        data-challenges-open
      >
        {label}
        {state && (
          <span
            className={`${styles.openBadge} ${left === 0 ? styles.openBadgeDone : ''}`}
            aria-label={left === 0 ? 'Bugünün hedefleri tamam' : `Bugün ${left} hedef kaldı`}
          >
            {left === 0 ? '✓' : left}
          </span>
        )}
      </button>
      {/* Gövdeye taşınır: dönüşüm uygulanmış bir ata, sabit konumlu paneli kırpmasın. */}
      {open && typeof document !== 'undefined' && createPortal(<ChallengesPanel open onClose={close} />, document.body)}
    </>
  );
}
