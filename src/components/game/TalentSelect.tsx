'use client';

import { useState, useEffect, useCallback, useRef, type CSSProperties } from 'react';
import type { TalentDef, TalentBranch, PlayerClass } from '../../../shared/types';
import { TALENT_BRANCH_NAMES } from '../../../shared/types';
import { Bar, Chip, KeyHint, Modal, PixelIcon, iconForEmoji } from './ui';

type TalentSelectProps = {
  isOpen: boolean;
  talents: TalentDef[];
  playerClass: PlayerClass;
  level: number;
  currentBranch: TalentBranch | null;
  onSelect: (talentId: string) => void;
};

const AUTO_SELECT_SECONDS = 15;

const BRANCH_COLOR: Record<TalentBranch, string> = {
  branch_a: '#ff8f8a',
  branch_b: '#7fb4ff',
  branch_c: '#6cc47a',
};

export function TalentSelect({ isOpen, talents, playerClass, level, currentBranch, onSelect }: TalentSelectProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [timer, setTimer] = useState(AUTO_SELECT_SECONDS);

  // Countdown: the dungeon does not stop in co-op, so an undecided player
  // gets the first option rather than standing still forever.
  useEffect(() => {
    if (!isOpen || talents.length === 0) return;
    setTimer(AUTO_SELECT_SECONDS);
    setSelectedId(null);
    const interval = setInterval(() => {
      setTimer((prev) => {
        if (prev <= 1) {
          onSelect(talents[0].id);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [isOpen, talents, onSelect]);

  const selectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (selectTimerRef.current) clearTimeout(selectTimerRef.current); }, []);

  const handleSelect = useCallback((talentId: string) => {
    setSelectedId((cur) => {
      if (cur !== null) return cur;
      if (selectTimerRef.current) clearTimeout(selectTimerRef.current);
      selectTimerRef.current = setTimeout(() => {
        selectTimerRef.current = null;
        onSelect(talentId);
      }, 300);
      return talentId;
    });
  }, [onSelect]);

  // 1 / 2 / 3 pick a card.
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      const idx = e.key === '1' ? 0 : e.key === '2' ? 1 : e.key === '3' ? 2 : -1;
      if (idx >= 0 && idx < talents.length) handleSelect(talents[idx].id);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, talents, handleSelect]);

  if (!isOpen || talents.length === 0) return null;

  const isBranchSelect = currentBranch === null && talents.length > 1;
  const branchNames = TALENT_BRANCH_NAMES[playerClass];
  const urgent = timer <= 5;

  return (
    <Modal open label="Ustalık seçimi" width={talents.length >= 3 ? 980 : 700}>
      <div className="flex max-h-[calc(100dvh-32px)] flex-col gap-4 overflow-y-auto p-1">
        <header className="flex flex-col items-center gap-2 text-center">
          <Chip color="var(--gu-gold)" solid><PixelIcon name="up" size={12} />Seviye {level}</Chip>
          <h2 className="gu-title gu-title--lg">{isBranchSelect ? 'Yolunu Seç' : 'Ustalık Seç'}</h2>
          <p className="gu-lede max-w-[52ch] text-[color:var(--gu-parch)]">
            {isBranchSelect
              ? 'Bu seçim seferin sonuna kadar geçerli; sonraki ustalıkların bu daldan gelir.'
              : `${currentBranch ? branchNames[currentBranch]?.name ?? '' : ''} dalından bir ustalık al.`}
          </p>
        </header>

        <div className={`grid gap-4 ${talents.length >= 3 ? 'sm:grid-cols-3' : talents.length === 2 ? 'sm:grid-cols-2' : ''}`}>
          {talents.map((talent, i) => {
            const color = BRANCH_COLOR[talent.branch];
            const info = branchNames[talent.branch];
            const isSelected = selectedId === talent.id;
            return (
              <button
                key={talent.id}
                type="button"
                onClick={() => handleSelect(talent.id)}
                disabled={selectedId !== null && !isSelected}
                className="gu-panel gu-card gap-2 p-4"
                data-tone="class"
                style={{
                  ['--c' as string]: isSelected ? 'var(--gu-gold)' : color,
                  background: isSelected ? 'color-mix(in srgb, var(--gu-gold) 14%, var(--gu-panel))' : undefined,
                } as CSSProperties}
              >
                <span className="flex w-full items-center justify-between gap-2">
                  <span className="gu-avatar" style={{ ['--c' as string]: color } as CSSProperties}>
                    <PixelIcon name={isSelected ? 'check' : iconForEmoji(info.emoji)} size={24} />
                  </span>
                  <span className="max-sm:hidden"><KeyHint>{i + 1}</KeyHint></span>
                </span>
                {isBranchSelect && <span className="text-[14px] font-semibold" style={{ color }}>{info.name} Dalı</span>}
                <span className="gu-display text-[28px] leading-none text-[color:var(--gu-parch)]">{talent.name}</span>
                <span className="text-[15px] leading-snug text-[color:var(--gu-parch)]">{talent.description}</span>
                {isBranchSelect && <span className="gu-label mt-auto pt-1">{info.description}</span>}
              </button>
            );
          })}
        </div>

        <div className="mx-auto flex w-full max-w-[420px] items-center gap-3" role="timer" aria-label={`Kalan süre ${timer} saniye`}>
          <Bar className="flex-1" label="Kalan süre" value={timer} max={AUTO_SELECT_SECONDS} height={10} color={urgent ? 'var(--gu-danger)' : 'var(--gu-torch)'} />
          <span className="gu-num flex-none whitespace-nowrap text-right text-[14px] font-semibold" style={{ color: urgent ? 'var(--gu-danger-hi)' : 'var(--gu-dim)' }}>
            {timer} sn kaldı
          </span>
        </div>
        <p className="gu-label -mt-2 text-center">Süre dolarsa ilk seçenek alınır.</p>
      </div>
    </Modal>
  );
}
