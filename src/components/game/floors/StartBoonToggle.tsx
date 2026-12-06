'use client';

import { START_BOON_RANK, startBoonUnlocked } from '../../../../shared/types';
import { useChallenges } from '@/lib/challenge-store';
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
      <span className="gu-chip" title={`Zindan Rütbesi ${START_BOON_RANK}'te açılır`} data-start-boon="locked">
        <Icon name="lock" size={14} /> Başlangıç Lütfu · Rütbe {START_BOON_RANK}
      </span>
    );
  }
  return (
    <button
      type="button"
      className="gu-btn"
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      data-start-boon={on ? 'on' : 'off'}
      title="Sefer başında üç tılsımdan birini seç"
    >
      <Icon name="gem" size={16} color={on ? 'var(--gu-gold)' : 'var(--gu-mute)'} />
      <span className="text-[14px] font-medium text-[color:var(--gu-dim)]">Başlangıç Lütfu</span>
      <span style={{ color: on ? 'var(--gu-gold)' : 'var(--gu-mute)' }}>{on ? 'Açık' : 'Kapalı'}</span>
    </button>
  );
}
