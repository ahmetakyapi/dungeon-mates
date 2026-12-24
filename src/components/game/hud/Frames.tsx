'use client';

import { memo, useEffect, useRef, useState, type CSSProperties } from 'react';
import type { GameState, MonsterState, PlayerState } from '../../../../shared/types';
import { CLASS_STATS, TICK_RATE, isMiniBoss, monsterDisplay, totalXpForLevel, xpForLevel } from '../../../../shared/types';
import { Icon } from '../ui';
import { HudBar } from './HudBar';
import { HudPortrait } from './HudPortrait';
import { DebuffBar } from './DebuffBar';
import { PlayerHoverCard } from '../PlayerHoverCard';

/** Your own frame: portrait in a gold ring, level, health, mana, experience, effects. */
export const PlayerFrame = memo(function PlayerFrame({ player, compact = false }: { player: PlayerState; compact?: boolean }) {
  const cls = CLASS_STATS[player.class];
  const xpNeed = xpForLevel(player.level);
  const xpHave = Math.max(0, player.xp - totalXpForLevel(player.level));
  const hpPct = player.maxHp > 0 ? player.hp / player.maxHp : 0;
  const low = player.alive && hpPct > 0 && hpPct < 0.3;

  return (
    <section
      className="gh-pf"
      aria-label="Durumun"
      data-low={low ? '' : undefined}
      data-guard={player.shieldActive ? '' : undefined}
      data-down={player.alive ? undefined : ''}
    >
      <div className="gh-pf-ring" style={{ ['--c' as string]: cls.color } as CSSProperties}>
        <div className="gh-pf-face"><HudPortrait playerClass={player.class} cosmetic={player.cosmetic} dimmed={false} /></div>
        <span className="gh-pf-lv" title={`Seviye ${player.level}`}><span className="sr-only">Seviye </span>{player.level}</span>
      </div>
      <div className="gh-pf-body gh-frame">
        <div className="gh-pf-name">
          <b>{player.name}</b>
        </div>
        <div className="gh-pf-bars">
          <HudBar value={player.hp} max={player.maxHp} height={compact ? 14 : 16} ghost segment={25} barrier={player.barrierHp ?? 0} label="Can">
            {Math.max(0, Math.ceil(player.hp))}<small>/{player.maxHp}</small>
          </HudBar>
          <HudBar value={player.mana} max={player.maxMana} kind="mana" height={compact ? 13 : 14} label="Mana">
            {Math.max(0, Math.floor(player.mana))}<small>/{player.maxMana}</small>
          </HudBar>
        </div>
        <HudBar className="gh-pf-xp" value={xpHave} max={xpNeed} kind="xp" height={3} label={`Deneyim ${xpHave} / ${xpNeed}`} />
      </div>
      <div className="gh-pf-fx"><DebuffBar player={player} /></div>
    </section>
  );
});

/**
 * Teammates. A downed player stays on the list — that is exactly when the
 * frame matters — with the revive channel shown as it fills. On phones the
 * row folds to the portrait with a health ring.
 */
export const PartyFrames = memo(function PartyFrames({ mates, compact = false }: { mates: PlayerState[]; compact?: boolean }) {
  const [hovered, setHovered] = useState<string | null>(null);
  if (mates.length === 0) return null;

  return (
    <ul className="gh-party" aria-label="Takım">
      {mates.map((mate) => {
        const cls = CLASS_STATS[mate.class];
        const reviving = !mate.alive && mate.reviveProgress > 0;
        const pct = mate.alive ? Math.max(0, Math.min(1, mate.hp / Math.max(1, mate.maxHp))) : mate.reviveProgress;
        return (
          <li
            key={mate.id}
            // Not tappable on touch: on a short phone the list reaches the joystick.
            className={`gh-mate gh-frame ${compact ? '' : 'gu-hud-tap'}`}
            data-down={mate.alive ? undefined : ''}
            tabIndex={compact ? undefined : 0}
            title={compact ? `${mate.name} · ${mate.alive ? `${Math.ceil(mate.hp)} / ${mate.maxHp}` : mate.ghost ? 'Ruh' : 'Yerde'}` : undefined}
            onMouseEnter={() => setHovered(mate.id)}
            onMouseLeave={() => setHovered(null)}
            onFocus={() => setHovered(mate.id)}
            onBlur={() => setHovered(null)}
          >
            <span className="gh-mate-avatar">
              <span className="gh-mate-face" style={{ ['--c' as string]: cls.color } as CSSProperties}>
                <HudPortrait playerClass={mate.class} cosmetic={mate.cosmetic} />
                {!mate.alive && <span className="gh-mate-skull"><Icon name="skull" size={16} /></span>}
              </span>
              <svg className="gh-mate-ring" viewBox="0 0 28 28" aria-hidden>
                <circle cx="14" cy="14" r="13" fill="none" stroke="rgba(0,0,0,0.6)" strokeWidth="2.4" />
                <circle
                  cx="14" cy="14" r="13" fill="none" strokeWidth="2.4" strokeLinecap="round"
                  stroke={mate.alive ? (pct < 0.3 ? '#ff6a5a' : '#7fd88e') : '#f0c05a'}
                  strokeDasharray={`${(pct * 81.7).toFixed(1)} 82`} transform="rotate(-90 14 14)"
                />
              </svg>
            </span>
            <div className="gh-mate-info min-w-0">
              <div className="gh-mate-row">
                <span className="gh-mate-name">{mate.name}</span>
                {!mate.alive && <span className="gh-mate-state">{mate.ghost ? 'Ruh' : reviving ? 'Kaldırılıyor' : (mate.downTicks ?? 0) > 0 ? `Yerde · ${Math.ceil((mate.downTicks ?? 0) / TICK_RATE)} sn` : 'Yerde'}</span>}
              </div>
              {mate.alive ? (
                <HudBar value={mate.hp} max={mate.maxHp} height={6} barrier={mate.barrierHp ?? 0} label={`${mate.name} canı`} />
              ) : (
                <HudBar value={mate.reviveProgress} max={1} kind="revive" height={6} label={`${mate.name} diriltme`} />
              )}
            </div>
            {!compact && <PlayerHoverCard player={mate} isVisible={hovered === mate.id} />}
          </li>
        );
      })}
    </ul>
  );
});

/** A burst ends after this long without a hit (ms). */
const BURST_IDLE_MS = 1400;

/**
 * The team's damage since the last pause, summed: one hit is a sliver of a
 * boss's pool (48 against 179 bin on floor 10), so single numbers read as if
 * nothing happened. The burst says what the flurry did, in points and in bar
 * share (owner, 8 Dec 2026: "damage and boss health feel inconsistent").
 */
function useBossBurst(boss: MonsterState): { dmg: number; key: number } {
  const prev = useRef({ id: boss.id, hp: boss.hp });
  const [burst, setBurst] = useState({ dmg: 0, key: 0 });
  useEffect(() => {
    const p = prev.current;
    const drop = p.id === boss.id ? p.hp - boss.hp : 0;
    prev.current = { id: boss.id, hp: boss.hp };
    if (drop > 0) setBurst((b) => ({ dmg: b.dmg + drop, key: b.key }));
  }, [boss.id, boss.hp]);
  useEffect(() => {
    if (burst.dmg <= 0) return;
    const t = window.setTimeout(() => setBurst((b) => ({ dmg: 0, key: b.key + 1 })), BURST_IDLE_MS);
    return () => window.clearTimeout(t);
  }, [burst.dmg]);
  return burst;
}

/** "179,4 bin" — a boss pool at a glance; exact numbers stay in the aria label. */
function compactHp(n: number): string {
  const v = Math.max(0, Math.ceil(n));
  if (v < 10000) return v.toLocaleString('tr-TR');
  return `${(v / 1000).toLocaleString('tr-TR', { maximumFractionDigits: v < 100000 ? 1 : 0 })} bin`;
}

/** Boss bar: the name between two rules, a wide trimmed bar, the line it just spoke. */
export const BossBar = memo(function BossBar({ boss, dialogue }: { boss: MonsterState; dialogue?: string | null }) {
  const info = monsterDisplay(boss.type);
  const burst = useBossBurst(boss);
  const pct = boss.maxHp > 0 ? Math.max(0, boss.hp) / boss.maxHp : 0;
  const poiseWord = boss.exposed ? 'Denge Kırıldı' : (boss.poise ?? 0) >= 0.25 ? `Denge %${Math.round(Math.min(1, boss.poise ?? 0) * 100)}` : '';
  return (
    <div className="gh-boss" role="status" aria-label={`${info.name} canı`}>
      <div className="gh-boss-head"><span className="gh-boss-name">{info.name}</span></div>
      <div className="gh-boss-bar">
        <HudBar value={boss.hp} max={boss.maxHp} height={12} ghost label={`${info.name} canı`} />
        {/* [poise-hud] Denge: boss'un ayağındaki 1 px çizgi yerine çubuğun altında ince şerit; dolunca sendeler. */}
        <i className="gh-boss-poise" data-hot={(boss.poise ?? 0) > 0.75 ? '' : undefined} data-open={boss.exposed ? '' : undefined}
          style={{ ['--p' as string]: boss.exposed ? 1 : Math.min(1, boss.poise ?? 0) } as CSSProperties} aria-hidden />
      </div>
      <div className="gh-boss-meta">
        <span className="gh-boss-tag">
          {boss.bossPhase > 1 ? `${boss.bossPhase}. Evre` : ''}
          {boss.enraged ? `${boss.bossPhase > 1 ? ' · ' : ''}Öfkeli` : ''}
          {/* Sarı şeridin adı: ne dolduğu yazmayınca ikinci bir can çubuğu sanılıyordu. */}
          {poiseWord && <em className="gh-boss-poise-word" data-open={boss.exposed ? '' : undefined}>{boss.bossPhase > 1 || boss.enraged ? ' · ' : ''}{poiseWord}</em>}
        </span>
        {burst.dmg > 0 && (
          <span key={burst.key} className="gh-boss-burst gu-pop" aria-hidden>
            −{Math.round(burst.dmg).toLocaleString('tr-TR')}
            <small> · %{(burst.dmg / Math.max(1, boss.maxHp) * 100).toLocaleString('tr-TR', { maximumFractionDigits: 1, minimumFractionDigits: 1 })}</small>
          </span>
        )}
        <span className="gh-boss-num" aria-label={`${Math.max(0, Math.ceil(boss.hp))} / ${boss.maxHp}`}>
          <b>%{Math.ceil(pct * 100)}</b> · {compactHp(boss.hp)} / {compactHp(boss.maxHp)}
        </span>
      </div>
      {/* Some lore lines carry their own quote marks: one pair only. */}
      {dialogue && <p key={dialogue} className="gh-boss-line gu-pop">&ldquo;{dialogue.replace(/^["“”]+|["“”]+$/g, '')}&rdquo;</p>}
    </div>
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

/** How near (tiles) a Bekçi must be before its bar shows while exploring. */
const MINI_BOSS_BAR_RANGE = 11;

/**
 * Outside the boss phase only a Bekçi (mini-boss) gets a bar: once it has been
 * hurt, or once it is close enough to be on screen.
 */
export function findMiniBoss(state: GameState, near: { x: number; y: number }): MonsterState | null {
  for (const id in state.monsters) {
    const m = state.monsters[id];
    if (!m.alive || !isMiniBoss(m.type)) continue;
    const dx = m.position.x - near.x;
    const dy = m.position.y - near.y;
    if (m.hp < m.maxHp || dx * dx + dy * dy <= MINI_BOSS_BAR_RANGE * MINI_BOSS_BAR_RANGE) return m;
  }
  return null;
}
