'use client';

import { CLASS_ROLES, CLASS_STATS } from '../../../shared/types';
import type { PlayerState } from '../../../shared/types';
import { Bar, Panel, Icon } from './ui';

type PlayerHoverCardProps = {
  player: PlayerState;
  isVisible: boolean;
};

/**
 * Detail card for a teammate, shown beside their party frame on hover or
 * focus. Anchored to the right of the frame, so it never leaves the screen
 * from the left column the frames live in.
 */
export function PlayerHoverCard({ player, isVisible }: PlayerHoverCardProps) {
  if (!isVisible) return null;
  const cls = CLASS_STATS[player.class];

  return (
    <Panel
      hud
      tone="class"
      color={cls.color}
      className="gu-pop pointer-events-none absolute left-full top-0 z-50 ml-3 w-60 p-3"
      role="tooltip"
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className="truncate text-[15px] font-semibold">{player.name}</span>
        <span className="gu-num flex-none text-[13px] font-semibold text-[color:var(--gu-torch)]">Sv {player.level}</span>
      </div>
      <p className="gu-label" style={{ color: cls.color }}>{cls.label} · {CLASS_ROLES[player.class]}</p>

      <div className="mt-2 grid gap-1">
        <Bar value={player.hp} max={player.maxHp} height={16} label="Can">{Math.max(0, Math.ceil(player.hp))} / {player.maxHp}</Bar>
        <Bar value={player.mana} max={player.maxMana} height={16} color="var(--gu-mana)" label="Mana">{Math.ceil(player.mana)} / {player.maxMana}</Bar>
      </div>

      <dl className="mt-2 grid grid-cols-3 gap-2 text-[13px]">
        <div className="flex items-center gap-1.5"><Icon name="sword" size={16} color="var(--gu-dim)" /><dt className="sr-only">Saldırı</dt><dd className="gu-num font-semibold">{player.attack}</dd></div>
        <div className="flex items-center gap-1.5"><Icon name="shield" size={16} color="var(--gu-dim)" /><dt className="sr-only">Savunma</dt><dd className="gu-num font-semibold">{player.defense}</dd></div>
        <div className="flex items-center gap-1.5"><Icon name="skull" size={16} color="var(--gu-dim)" /><dt className="sr-only">Öldürme</dt><dd className="gu-num font-semibold">{player.score}</dd></div>
      </dl>

      {!player.alive && (
        <p className="mt-2 text-[13px] font-semibold text-[color:var(--gu-danger-hi)]">{player.ghost ? 'Ruh: oda temizlenince ya da sakinlikte döner' : 'Yerde, kaldırılmayı bekliyor'}</p>
      )}
    </Panel>
  );
}
