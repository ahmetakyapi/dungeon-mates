'use client';

import { memo, type ReactNode } from 'react';
import type { DifficultyId, DungeonRoom, FloorModifier, GameModeId } from '../../../../shared/types';
import { DEFAULT_MODE, difficultyDef, floorLabel, floorLore } from '../../../../shared/types';
import { Chip, Panel, PixelIcon, type IconName } from '../ui';

const MODIFIER_ICON: Record<string, IconName> = {
  reduced_healing: 'heartOff',
  darkness: 'moon',
  haste_monsters: 'bolt',
  fragile: 'drop',
  drought: 'drop',
  burning_ground: 'flame',
  glass_cannon: 'target',
  swarm: 'swords',
  frenzy: 'dash',
  brittle_foes: 'rock',
};

/**
 * A chip with a real tooltip: shown on hover and on keyboard / tap focus.
 * `title` alone never appears on a phone and takes a second on a desktop.
 */
export function TipChip({ color, icon, label, tip }: { color: string; icon?: IconName; label: string; tip: string }) {
  return (
    <span className="gu-tip gu-hud-tap group relative inline-flex" tabIndex={0}>
      <Chip color={color}>
        {icon && <PixelIcon name={icon} size={12} />}
        {label}
      </Chip>
      <span
        role="tooltip"
        className="gu-panel pointer-events-none invisible absolute left-1/2 top-full z-10 mt-2 w-max max-w-[240px] -translate-x-1/2 px-3 py-2 text-left text-[13.5px] font-medium leading-snug text-[color:var(--gu-parch)] group-hover:visible group-focus:visible"
        data-size="sm"
      >
        {tip}
      </span>
    </span>
  );
}

type FloorHeaderProps = {
  floor: number;
  /** Decides the progress label: "Kat 3/10", "Derinlik 14", "Boss 2/5". */
  mode?: GameModeId;
  rooms: DungeonRoom[];
  /** Index of the room the local player stands in, -1 in a corridor. */
  hereIndex: number;
  monstersHere: number;
  playerCount: number;
  difficulty: DifficultyId;
  modifiers: FloorModifier[];
  isBoss: boolean;
  /** One line only: for the boss phase and short landscape screens. */
  compact?: boolean;
  /** Extra chips (the run's mode, …) shown next to the difficulty. */
  extra?: ReactNode;
};

/** Top-centre header: which floor, how far through it, and what rules it runs under. */
export const FloorHeader = memo(function FloorHeader({
  floor, mode = DEFAULT_MODE, rooms, hereIndex, monstersHere, playerCount, difficulty, modifiers, isBoss, compact = false, extra,
}: FloorHeaderProps) {
  const tier = difficultyDef(difficulty);
  // floorLore also names the generated floors past 10 (Sonsuz Derinlik).
  const name = floorLore(floor).name;
  const cleared = rooms.reduce((n, r) => n + (r.cleared ? 1 : 0), 0);
  const status = isBoss
    ? 'Boss savaşı'
    : monstersHere > 0
      ? `${monstersHere} canavar kaldı`
      : hereIndex >= 0 && rooms[hereIndex] && !rooms[hereIndex].cleared && !rooms[hereIndex].isStartRoom
        ? 'Oda bekliyor'
        : 'Oda temiz';

  return (
    <div className="flex max-w-full flex-col items-center gap-1.5">
      <Panel hud className="gu-floor">
        <div className="flex max-w-full items-baseline gap-2.5">
          <span className="gu-num flex-none text-[13px] font-semibold text-[color:var(--gu-torch)]">{floorLabel(mode, floor)}</span>
          <span className="gu-floor-name">{name}</span>
        </div>
        {!compact && (
          <div className="gu-floor-sub flex items-center gap-3">
            <div className="gu-pips" role="img" aria-label={`${rooms.length} odadan ${cleared} tanesi temizlendi`}>
              {rooms.map((r, i) => (
                <span
                  key={r.id}
                  className="gu-pip"
                  data-s={r.isBossRoom ? 'boss' : i === hereIndex ? 'here' : r.cleared ? 'done' : undefined}
                  data-here={i === hereIndex ? '' : undefined}
                />
              ))}
            </div>
            <span
              className="text-[13px] font-semibold"
              style={{ color: isBoss || monstersHere > 0 ? 'var(--gu-danger-hi)' : 'var(--gu-good)' }}
            >
              {status}
            </span>
          </div>
        )}
      </Panel>

      <div className="flex max-w-full flex-wrap items-center justify-center gap-x-1 gap-y-1">
        <TipChip color={tier.color} label={tier.name} tip={`Zorluk: ${tier.name}. ${tier.description}`} />
        {playerCount > 1 && (
          <Chip color="var(--gu-dim)"><PixelIcon name="user" size={12} />{playerCount} Oyuncu</Chip>
        )}
        {extra}
        {modifiers.map((mod) => (
          <TipChip
            key={mod.id}
            // Trade-offs read green rather than red: they are not simply worse.
            color={mod.kind === 'tradeoff' ? '#5fd3a8' : '#ff8f8a'}
            icon={MODIFIER_ICON[mod.id] ?? 'trap'}
            label={mod.name}
            tip={mod.description}
          />
        ))}
      </div>
    </div>
  );
});
