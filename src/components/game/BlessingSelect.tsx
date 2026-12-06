'use client';

import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { BLESSINGS } from '../../../shared/types';
import type { BlessingId } from '../../../shared/types';
import { Chip, KeyHint, Modal, Icon, iconForEmoji } from './ui';
import { usePickRetry } from './usePickRetry';

type BlessingSelectProps = {
  /** The three blessings this shrine offers the player. */
  offer: BlessingId[];
  onSelect: (blessingId: BlessingId) => void;
};

const BOON = '#f5c04a';
const PACT = '#ff8f8a';

/**
 * Sunak seçimi: three blessings, pick one, it lasts the whole run. Same modal
 * shape as BuildPick. There is no countdown — the shrine room is safe and
 * the offer stays on the server until the player decides.
 */
export function BlessingSelect({ offer, onSelect }: BlessingSelectProps) {
  const [selectedId, setSelectedId] = useState<BlessingId | null>(null);
  const offerKey = offer.join('|');
  const pickedRef = useRef(false);

  // A new shrine later in the run brings a new offer.
  useEffect(() => {
    pickedRef.current = false;
    setSelectedId(null);
  }, [offerKey]);

  const choose = useCallback((id: BlessingId) => {
    if (pickedRef.current) return;
    pickedRef.current = true;
    setSelectedId(id);
    onSelect(id);
  }, [onSelect]);

  // A pick the server never acknowledged (dropped event): send it again, then free the hand.
  const unlockHand = useCallback(() => { pickedRef.current = false; setSelectedId(null); }, []);
  const resend = useCallback((id: string) => onSelect(id as BlessingId), [onSelect]);
  usePickRetry(offerKey, selectedId, resend, unlockHand);

  // 1 / 2 / 3 pick a card, like the shop.
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const idx = e.key === '1' ? 0 : e.key === '2' ? 1 : e.key === '3' ? 2 : -1;
      if (idx >= 0 && idx < offer.length) choose(offer[idx]);
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offerKey, choose]);

  if (offer.length === 0) return null;

  return (
    <Modal open labelledBy="blessing-title" width={980}>
      <div className="flex max-h-[calc(100dvh-32px)] flex-col gap-4 overflow-y-auto p-1">
        <header className="flex flex-col items-center gap-2 text-center">
          <Icon name="flame" size={36} color="var(--gu-gold)" />
          <h2 id="blessing-title" className="gu-title gu-title--lg">Sunağın Lütfunu Seç</h2>
          <p className="gu-lede max-w-[52ch]">
            Üçünden birini al; seçtiğin kutsama bu inişin sonuna kadar seninle kalır.
          </p>
        </header>

        <div className="grid items-stretch gap-4 sm:grid-cols-3">
          {offer.map((id, i) => {
            const def = BLESSINGS[id];
            const isPact = def.kind === 'pact';
            const color = isPact ? PACT : BOON;
            const isSelected = selectedId === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => choose(id)}
                disabled={selectedId !== null && !isSelected}
                className="gu-panel gu-card h-full gap-2 p-4"
                data-tone="class"
                data-chosen={isSelected ? '' : undefined}
                style={{ ['--c' as string]: color } as CSSProperties}
              >
                <span className="flex w-full items-center justify-between gap-2">
                  <span className="gu-avatar" style={{ ['--c' as string]: color } as CSSProperties}>
                    <Icon name={isSelected ? 'check' : iconForEmoji(def.emoji)} size={24} />
                  </span>
                  <Chip color={color}>{isPact ? 'Ahit' : 'Lütuf'}</Chip>
                </span>
                <span className="gu-name mt-1 text-[23px] sm:text-[25px]" style={{ color }}>{def.name}</span>
                <span className="text-[15px] leading-snug text-[color:var(--gu-dim)]">{def.description}</span>
                <span className="gu-label mt-auto flex items-center gap-1 pt-1 max-sm:hidden">Kısayol <KeyHint>{i + 1}</KeyHint></span>
              </button>
            );
          })}
        </div>

        <p className="gu-text text-center">
          <span style={{ color: PACT }}>Ahitler</span> daha güçlüdür ama bir bedeli vardır.
        </p>
      </div>
    </Modal>
  );
}
