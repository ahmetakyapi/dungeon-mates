'use client';

import { START_BOON_RANK, startBoonUnlocked } from '../../../../shared/types';
import { useChallenges } from '@/lib/challenge-store';
import type { CSSProperties } from 'react';
import { Icon } from '../ui';

/**
 * Sınıf seçiminde "Başlangıç Lütfu" anahtarı: rütbe ödülü açıksa sefer
 * başında bir tılsım seçimi. Kilitliyse ne zaman açılacağını söyler.
 */
export function StartBoonToggle({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  const state = useChallenges();
  if (!state) return null;
  const unlocked = startBoonUnlocked(state);
  if (!unlocked) {
    return (
      <span className="gu-run-seg" title={`Zindan Rütbesi ${START_BOON_RANK}'te açılır`} data-start-boon="locked" data-locked="">
        <span className="gu-run-ico"><Icon name="lock" size={18} /></span>
        <span className="gu-run-txt"><span className="gu-run-k">Başlangıç Lütfu</span><span className="gu-run-v">Rütbe {START_BOON_RANK}</span></span>
      </span>
    );
  }
  return (
    <button
      type="button"
      className="gu-btn gu-run-seg"
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      data-start-boon={on ? 'on' : 'off'}
      style={{ ['--c' as string]: on ? 'var(--gu-gold)' : 'var(--gu-mute)' } as CSSProperties}
      title="Sefer başında üç tılsımdan birini seç"
    >
      <span className="gu-run-ico"><Icon name="gem" size={18} /></span>
      <span className="gu-run-txt"><span className="gu-run-k">Başlangıç Lütfu</span><span className="gu-run-v">{on ? 'Açık' : 'Kapalı'}</span></span>
      <span className="gu-run-switch" aria-hidden />
    </button>
  );
}
