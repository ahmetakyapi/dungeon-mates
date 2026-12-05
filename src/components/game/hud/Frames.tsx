'use client';

import { memo, useState, type CSSProperties } from 'react';
import type { GameState, MonsterState, PlayerState } from '../../../../shared/types';
import { CLASS_STATS, monsterDisplay, totalXpForLevel, xpForLevel } from '../../../../shared/types';
import { Bar, Chip, Panel, PixelIcon, CLASS_ICON } from '../ui';
import { HudPortrait } from './HudPortrait';
import { DebuffBar } from './DebuffBar';
import { PlayerHoverCard } from '../PlayerHoverCard';

/** Your own frame: portrait, name, level, health, mana, experience, effects. */
export const PlayerFrame = memo(function PlayerFrame({ player, compact = false }: { player: PlayerState; compact?: boolean }) {
  const cls = CLASS_STATS[player.class];
  const xpNeed = xpForLevel(player.level);
  const xpHave = Math.max(0, player.xp - totalXpForLevel(player.level));

  return (
    <Panel hud className="gu-pf hud-stats" aria-label="Durumun">
      <div className="gu-pf-head">
        <div className="gu-pf-portrait" style={{ ['--c' as string]: cls.color } as CSSProperties}>
          <HudPortrait playerClass={player.class} dimmed={!player.alive} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="gu-pf-name">{player.name}</p>
          <p className="gu-label flex items-center gap-1.5" style={{ color: cls.color }}>
            <PixelIcon name={CLASS_ICON[player.class]} size={12} />
            {cls.label}
          </p>
        </div>
        <span className="gu-pf-level" title={`Seviye ${player.level}`}>
          <span className="sr-only">Seviye </span>{player.level}
        </span>
      </div>

      <div className="gu-pf-bars">
        <Bar value={player.hp} max={player.maxHp} height={compact ? 18 : 20} ghost ticks lowAt={0.25} label="Can">
          <PixelIcon name="heart" size={12} />
          {Math.max(0, Math.ceil(player.hp))} / {player.maxHp}
        </Bar>
        <Bar value={player.mana} max={player.maxMana} height={16} color="var(--gu-mana)" label="Mana">
          <PixelIcon name="drop" size={12} />
          {Math.ceil(player.mana)} / {player.maxMana}
        </Bar>
        <div className="flex items-center gap-2">
          <Bar className="flex-1" value={xpHave} max={xpNeed} height={compact ? 6 : 8} color="var(--gu-xp)" label="Deneyim" />
          {!compact && (
            <span className="gu-num w-[92px] flex-none text-right text-[12.5px] font-semibold text-[color:var(--gu-xp)]">
              {xpHave} / {xpNeed} XP
            </span>
          )}
        </div>
      </div>

      <DebuffBar player={player} />
    </Panel>
  );
});

/**
 * Teammates. A downed player stays on the list — that is exactly when the
 * frame matters — with the revive channel shown as it fills.
 */
export const PartyFrames = memo(function PartyFrames({ mates, compact = false }: { mates: PlayerState[]; compact?: boolean }) {
  const [hovered, setHovered] = useState<string | null>(null);
  if (mates.length === 0) return null;

  return (
    <ul className="flex flex-col gap-2" aria-label="Takım">
      {mates.map((mate) => {
        const cls = CLASS_STATS[mate.class];
        const reviving = !mate.alive && mate.reviveProgress > 0;
        return (
          <li
            key={mate.id}
            className="gu-hud-tap relative"
            tabIndex={compact ? undefined : 0}
            onMouseEnter={() => setHovered(mate.id)}
            onMouseLeave={() => setHovered(null)}
            onFocus={() => setHovered(mate.id)}
            onBlur={() => setHovered(null)}
          >
            <Panel hud tone={mate.alive ? 'stone' : 'danger'} className="gu-mate">
              <span
                className="grid h-7 w-7 place-items-center"
                style={{ color: mate.alive ? cls.color : 'var(--gu-mute)', background: '#0a0b12', boxShadow: `0 0 0 2px ${mate.alive ? cls.color : 'var(--gu-danger-lo)'}` }}
              >
                <PixelIcon name={mate.alive ? CLASS_ICON[mate.class] : 'skull'} size={12} />
              </span>
              <div className="min-w-0">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="gu-mate-name" style={{ color: mate.alive ? 'var(--gu-parch)' : 'var(--gu-mute)' }}>{mate.name}</span>
                  <span className="gu-mate-lv gu-num flex-none text-[12.5px] font-semibold text-[color:var(--gu-dim)]" data-alive={mate.alive ? '' : undefined}>
                    {mate.alive ? `Sv ${mate.level}` : reviving ? 'Kaldırılıyor' : 'Yerde'}
                  </span>
                </div>
                {mate.alive ? (
                  <Bar value={mate.hp} max={mate.maxHp} height={8} lowAt={0.3} label={`${mate.name} canı`} />
                ) : (
                  <Bar value={mate.reviveProgress} max={1} height={8} color="var(--gu-gold)" label={`${mate.name} diriltme`} />
                )}
              </div>
            </Panel>
            {!compact && <PlayerHoverCard player={mate} isVisible={hovered === mate.id} />}
          </li>
        );
      })}
    </ul>
  );
});

/** Boss bar: the name in the display face, a wide bar, the line it just spoke. */
export const BossBar = memo(function BossBar({ boss, dialogue }: { boss: MonsterState; dialogue?: string | null }) {
  const info = monsterDisplay(boss.type);
  return (
    <Panel hud tone="danger" className="w-full px-3 pb-2.5 pt-1.5" role="status" aria-label={`${info.name} canı`}>
      <div className="flex items-center justify-between gap-3">
        <span className="flex min-w-0 items-center gap-2">
          <PixelIcon name="skull" size={12} color="var(--gu-danger-hi)" />
          <span className="gu-display truncate text-[28px] text-[color:var(--gu-parch)]" style={{ textShadow: '2px 2px 0 #5a1216' }}>{info.name}</span>
        </span>
        {boss.bossPhase > 1 && <Chip color="var(--gu-danger-hi)">{boss.bossPhase}. Evre</Chip>}
        {boss.enraged && <Chip color="var(--gu-ember)"><PixelIcon name="flame" size={12} />Öfkeli</Chip>}
      </div>
      <Bar value={boss.hp} max={boss.maxHp} height={22} ghost ticks lowAt={0.3} label={`${info.name} canı`}>
        {Math.max(0, Math.ceil(boss.hp))} / {boss.maxHp}
      </Bar>
      {dialogue && (
        <p key={dialogue} className="gu-pop mt-1.5 text-center text-[14px] italic leading-snug text-[color:var(--gu-danger-hi)]">
          &ldquo;{dialogue}&rdquo;
        </p>
      )}
    </Panel>
  );
});

/** The first living boss on the floor, if there is one. */
export function findBoss(state: GameState): MonsterState | null {
  for (const id in state.monsters) {
    const m = state.monsters[id];
    if (m.alive && m.type.startsWith('boss_')) return m;
  }
  return null;
}
