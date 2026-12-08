'use client';

import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { CLASS_ORDER, CLASS_STATS, MAX_BOTS, MAX_PLAYERS } from '../../../shared/types';
import type { PlayerClass, PlayerState } from '../../../shared/types';
import { Button, Chip, Panel, Icon, CLASS_ICON } from './ui';

/** Marks an AI companion wherever a player's name is shown. */
export function BotChip({ className = '' }: { className?: string }) {
  return <Chip color="#7fc8ff" className={className} title="Yapay zekâ yoldaş">Bot</Chip>;
}

type BotControlsProps = {
  players: Record<string, PlayerState>;
  /** Only the room's owner adds and removes; everyone else just sees the list. */
  canEdit: boolean;
  onAdd: (playerClass?: PlayerClass) => void;
  onRemove: (botId: string) => void;
  /** `panel` sits in the lobby flow; `badge` is a corner disclosure for class select. */
  variant?: 'panel' | 'badge';
  className?: string;
};

type ClassChoice = PlayerClass | 'auto';

/**
 * AI companions for a room: pick a class (or let the party's gaps decide), add
 * up to three, remove any of them. Self-contained so the lobby and the class
 * select screen can both mount it without knowing how it works.
 */
export function BotControls({ players, canEdit, onAdd, onRemove, variant = 'panel', className = '' }: BotControlsProps) {
  const [choice, setChoice] = useState<ClassChoice>('auto');
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const list = useMemo(() => Object.values(players), [players]);
  const bots = useMemo(() => list.filter((p) => p.isBot), [list]);
  const full = list.length >= MAX_PLAYERS || bots.length >= MAX_BOTS;

  useEffect(() => {
    if (variant !== 'badge' || !open) return;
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
  }, [variant, open]);

  // Nothing to show a guest in a room without bots.
  if (!canEdit && bots.length === 0) return null;

  const body = (
    <div className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="gu-title gu-title--sm">Bot Yoldaşlar</h2>
        <span className="gu-num text-[15px] font-semibold text-[color:var(--gu-torch)]">{bots.length} / {MAX_BOTS}</span>
      </div>
      {!canEdit && <p className="gu-label">Oda sahibi yönetir</p>}

      {bots.length > 0 && (
        <ul className="flex flex-col gap-2">
          {bots.map((bot) => {
            const color = CLASS_STATS[bot.class].color;
            return (
              <li key={bot.id} className="gu-well gu-slot-row" style={{ ['--c' as string]: color } as CSSProperties}>
                <span className="gu-avatar"><Icon name={CLASS_ICON[bot.class]} size={24} /></span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-[16px] font-semibold">{bot.name}</span>
                  <span className="gu-label" style={{ color }}>{CLASS_STATS[bot.class].label}</span>
                </span>
                <BotChip />
                {canEdit && (
                  <Button variant="danger" size="sm" onClick={() => onRemove(bot.id)} aria-label={`${bot.name} adlı botu çıkar`}>
                    Çıkar
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {canEdit && (
        <>
          <div>
            <p className="mb-2 text-[15px] font-semibold text-[color:var(--gu-parch)]">Sınıfı</p>
            <div role="radiogroup" aria-label="Botun sınıfı" className="gu-seg gu-seg--wrap" data-odd="">
              {(['auto', ...CLASS_ORDER] as ClassChoice[]).map((id) => {
                const active = choice === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setChoice(id)}
                    className="gu-seg-btn"
                    style={{ ['--c' as string]: id === 'auto' ? 'var(--gu-torch)' : CLASS_STATS[id].color, minHeight: 38 } as CSSProperties}
                  >
                    {id === 'auto' ? 'Otomatik (eksik rol)' : CLASS_STATS[id].label}
                  </button>
                );
              })}
            </div>
          </div>
          <Button variant="stone" block disabled={full} onClick={() => onAdd(choice === 'auto' ? undefined : choice)}>
            <Icon name="plus" size={16} /> {full ? 'Oda Dolu' : 'Bot Ekle'}
          </Button>
          <p className="gu-text">Botlar seni izler, düşen yoldaşı kaldırır, ganimeti sana bırakır. Bir arkadaşın katılırsa bot yerini ona bırakır.</p>
        </>
      )}
    </div>
  );

  if (variant === 'panel') {
    return (
      <Panel as="section" aria-label="Bot yoldaşlar" className={`p-4 sm:p-5 ${className}`}>
        {body}
      </Panel>
    );
  }

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <Button
        aria-expanded={open}
        aria-controls="bot-panel"
        className="gu-run-seg"
        style={{ ['--c' as string]: bots.length > 0 ? 'var(--gu-torch)' : 'var(--gu-parch)' } as CSSProperties}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="gu-run-ico"><Icon name="user" size={18} /></span>
        <span className="gu-run-txt"><span className="gu-run-k">Bot Yoldaş</span><span className="gu-run-v gu-num">{bots.length} / {MAX_BOTS}</span></span>
        <Icon name={open ? 'chevronUp' : 'chevronDown'} size={14} className="gu-run-chev" />
      </Button>
      {open && (
        <Panel
          id="bot-panel"
          className="gu-pop absolute right-0 top-full z-40 mt-3 w-[min(26rem,calc(100vw-1.75rem))] p-4 max-sm:left-0 max-sm:right-auto"
        >
          {body}
        </Panel>
      )}
    </div>
  );
}
