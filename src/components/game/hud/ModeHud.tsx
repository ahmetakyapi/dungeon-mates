'use client';

import { memo, useEffect, useState } from 'react';
import type { GameState } from '../../../../shared/types';
import {
  TICK_RATE, TIMERUSH_FLOORS, TIMERUSH_BONUS_LABEL, CURSES, CURSE_ORDER, heatOf,
  formatRushTime, formatRushDelta,
} from '../../../../shared/types';
import { loadModeRecords, type ModeRecords } from '@/lib/mode-records';
import { Chip, Panel, Icon } from '../ui';

type ModeHudProps = { gameState: GameState };

const ms = (ticks: number): number => (ticks / TICK_RATE) * 1000;

/**
 * Moda özel üst panel: Kuşatma'nın dalga sayacı, Hız Koşusu'nun saati ve rekor
 * farkı, Lanetli Sefer'in ısısı. Sayıların hepsi sunucudan (`GameState.horde`,
 * `.rush`, `.curses`); rekor yerelden (lib/mode-records).
 */
export const ModeHud = memo(function ModeHud({ gameState }: ModeHudProps) {
  const [records, setRecords] = useState<ModeRecords | null>(null);
  useEffect(() => { setRecords(loadModeRecords()); }, []);
  const tick = gameState.tick;
  const { horde, rush, curses } = gameState;

  if (horde) {
    const secs = Math.max(0, Math.ceil((horde.nextTick - tick) / TICK_RATE));
    const tone = horde.bossWave ? 'danger' : horde.phase === 'break' ? 'good' : undefined;
    return (
      <Panel hud tone={tone} className="gu-mode-hud" data-testid="horde-hud" aria-live="polite">
        <div className="flex items-baseline gap-2">
          <Icon name={horde.bossWave ? 'crown' : 'swords'} size={18} color={horde.bossWave ? 'var(--gu-danger-hi)' : 'var(--gu-torch)'} />
          <span className="gu-mode-big">{horde.wave === 0 ? 'Hazırlan' : `Dalga ${horde.wave}`}</span>
          <span className="gu-mode-dim">/ {horde.waves}</span>
        </div>
        <div className="gu-mode-row">
          {horde.phase === 'break' ? (
            <span>Sıradaki dalga <b className="gu-mode-num">{secs} sn</b></span>
          ) : (
            <>
              <span>Kalan <b className="gu-mode-num">{horde.remaining}</b></span>
              {horde.wave < horde.waves && <span>Süre <b className="gu-mode-num">{secs} sn</b></span>}
            </>
          )}
          <span className="inline-flex items-center gap-1"><Icon name="skull" size={16} color="var(--gu-dim)" /><b className="gu-mode-num">{horde.kills}</b></span>
        </div>
      </Panel>
    );
  }

  if (rush) {
    const remaining = ms(rush.remaining);
    const elapsed = ms(rush.elapsed);
    const floorIdx = rush.splits.length;
    const pbSplit = records?.rushBestSplits[floorIdx];
    const lastSplitDelta = floorIdx > 0 && records?.rushBestSplits[floorIdx - 1]
      ? ms(rush.splits[floorIdx - 1]) - records.rushBestSplits[floorIdx - 1]
      : null;
    // Canlı fark: bu katın rekor ara zamanına göre (rekor yoksa gösterilmez).
    const liveDelta = pbSplit ? elapsed - pbSplit : null;
    const delta = liveDelta !== null && liveDelta > 0 ? liveDelta : lastSplitDelta;
    const low = remaining < 30_000;
    const bonus = rush.lastBonus && tick - rush.lastBonus.tick < TICK_RATE * 2.2 ? rush.lastBonus : null;
    return (
      <Panel hud tone={low ? 'danger' : undefined} className="gu-mode-hud" data-testid="rush-hud">
        <div className="flex items-baseline gap-2.5">
          <Icon name="clock" size={18} color={low ? 'var(--gu-danger-hi)' : '#22d3ee'} />
          <span className={`gu-mode-clock ${low ? 'is-low' : ''}`} aria-label="Kalan süre">{formatRushTime(remaining)}</span>
          {bonus && <span className="gu-mode-bonus" key={bonus.tick}>+{bonus.sec} sn</span>}
        </div>
        <div className="gu-mode-row">
          <span>Kat <b className="gu-mode-num">{Math.min(TIMERUSH_FLOORS, floorIdx + 1)}/{TIMERUSH_FLOORS}</b></span>
          <span>Geçen <b className="gu-mode-num">{formatRushTime(elapsed, false)}</b></span>
          {delta !== null && (
            <span className={delta <= 0 ? 'text-[color:var(--gu-good)]' : 'text-[color:var(--gu-danger-hi)]'}>
              Rekor <b className="gu-mode-num">{formatRushDelta(delta)}</b>
            </span>
          )}
          {bonus && <span className="text-[color:var(--gu-good)]">{TIMERUSH_BONUS_LABEL[bonus.reason]}</span>}
        </div>
      </Panel>
    );
  }

  if (curses) {
    const heat = heatOf(curses);
    if (heat === 0) return null;
    const names = CURSE_ORDER.filter((id) => (curses[id] ?? 0) > 0).map((id) => `${CURSES[id].name}${(curses[id] ?? 0) > 1 ? ` ${curses[id]}` : ''}`);
    return (
      <span title={names.join(' · ')}>
        <Chip color="#e879f9"><Icon name="flame" size={16} />Isı {heat}</Chip>
      </span>
    );
  }
  return null;
});
