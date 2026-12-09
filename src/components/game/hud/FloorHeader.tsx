'use client';

import { memo, useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import type { DifficultyId, DungeonRoom, FloorModifier, GameModeId } from '../../../../shared/types';
import { DEFAULT_MODE, difficultyDef, floorLabel, floorLore, isArenaMode } from '../../../../shared/types';
import { actForFloor } from '../../../../shared/lore';
import { descentTint } from '@/game/cinema/DescentFilm';
import type { SkillIconName } from '@/game/ui/skillIcons';
import { Chip, Icon, SkillIcon, type IconName } from '../ui';

/** Floor modifiers as vector badges (same set as the skills). */
const MODIFIER_ICON: Record<string, SkillIconName> = {
  reduced_healing: 'heartEmpty',
  darkness: 'r_ability',
  haste_monsters: 'run',
  fragile: 'heart',
  drought: 'mana',
  burning_ground: 'm_attack',
  glass_cannon: 'a_attack',
  swarm: 'r_ultimate',
  frenzy: 'w_ultimate',
  brittle_foes: 'w_secondary',
};

/** How long the floor's name holds the stage after you arrive, ms. */
const INTRO_MS = 4800;
const INTRO_SHORT_MS = 3600;
const SHORT_LANDSCAPE = '(max-height: 499px) and (orientation: landscape)';
/** [floor-title] The curtain (kat geçişi / yükleme) mounts a render after the floor changes: look for it after this. */
const CURTAIN_LOOK_MS = 160;

/**
 * A chip with a real tooltip: shown on hover and on keyboard / tap focus.
 * `title` alone never appears on a phone and takes a second on a desktop.
 */
export function TipChip({ color, icon, label, tip }: { color: string; icon?: IconName; label: string; tip: string }) {
  return (
    <span className="gu-tip gu-hud-tap group relative inline-flex" tabIndex={0}>
      <Chip color={color}>
        {icon && <Icon name={icon} size={16} />}
        {label}
      </Chip>
      <Tip>{tip}</Tip>
    </span>
  );
}

function Tip({ children }: { children: ReactNode }) {
  return (
    <span
      role="tooltip"
      className="gu-panel pointer-events-none invisible absolute left-1/2 top-full z-10 mt-2 w-max max-w-[240px] -translate-x-1/2 px-3 py-2 text-left text-[13.5px] font-medium leading-snug text-[color:var(--gu-parch)] group-hover:visible group-focus:visible"
      data-size="sm"
      data-hud=""
    >
      {children}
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
  /** No room pips (boss phase, short screens). */
  compact?: boolean;
  /** Extra chips (the run's mode, …) shown with the difficulty. */
  extra?: ReactNode;
};

/**
 * Top-centre header. Arriving on a floor, its name takes the stage in the
 * display face with the run's rules under it; after a few seconds it folds
 * into a quiet pill — floor, name, room pips, the monsters still in this
 * room — and the rules come back only on hover or focus. Floor modifiers stay
 * as small badges: they change how the floor plays.
 */
export const FloorHeader = memo(function FloorHeader({
  floor, mode = DEFAULT_MODE, rooms, hereIndex, monstersHere, playerCount, difficulty, modifiers, isBoss, compact = false, extra,
}: FloorHeaderProps) {
  const tier = difficultyDef(difficulty);
  // floorLore also names the generated floors past 10 (Sonsuz Derinlik).
  // [training] [duel] An arena is no floor of the descent: no floor name, no act, no monster count.
  const arena = isArenaMode(mode);
  const name = arena ? (mode === 'training' ? 'Kukla Meydanı' : 'Düello Arenası') : floorLore(floor).name;
  const label = floorLabel(mode, floor);
  const cleared = rooms.reduce((n, r) => n + (r.cleared ? 1 : 0), 0);

  const act = actForFloor(floor);
  // [floor-title] 'wait': held behind the curtain (descent film, loading); 'go': the
  // curtain is up, the name rises in and holds the stage for its few seconds.
  const [intro, setIntro] = useState<'wait' | 'go' | null>('wait');
  useEffect(() => {
    setIntro('wait');
    const root = document.documentElement;
    // Phone held sideways: the playfield is short, so the title folds sooner.
    const short = window.matchMedia?.(SHORT_LANDSCAPE).matches;
    let fold = 0;
    let mo: MutationObserver | null = null;
    const go = () => {
      mo?.disconnect();
      setIntro('go');
      fold = window.setTimeout(() => setIntro(null), short ? INTRO_SHORT_MS : INTRO_MS);
    };
    const look = window.setTimeout(() => {
      if (!root.hasAttribute('data-dm-curtain')) { go(); return; }
      mo = new MutationObserver(() => { if (!root.hasAttribute('data-dm-curtain')) go(); });
      mo.observe(root, { attributes: true, attributeFilter: ['data-dm-curtain'] });
    }, CURTAIN_LOOK_MS);
    return () => { clearTimeout(look); clearTimeout(fold); mo?.disconnect(); };
  }, [floor]);

  // [start-goal] (10 Ara 2026, sahibi: "oyundaki başlangıç ve hedef çok daha iyi ve belirgin olmalı"): the floor's
  // goal, always written under the pill — clear the rooms, then the boss gate, then the stairs (GameGuide's order).
  let left = 0;
  let bossRoom: (typeof rooms)[number] | null = null;
  for (let i = 0; i < rooms.length; i++) {
    const r = rooms[i];
    if (r.isBossRoom) bossRoom = r;
    else if (!r.cleared && !r.isStartRoom) left++;
  }
  const goal: { kind: string; text: string; n?: string } | null = arena || mode === 'horde' || mode === 'bossrush' ? null
    : isBoss ? { kind: 'boss', text: "Boss'u Yen" }
      : left > 0 ? { kind: 'rooms', text: 'Odaları Temizle', n: `${left} oda kaldı` }
        : bossRoom && !bossRoom.cleared ? { kind: 'boss', text: 'Boss Kapısına Git' }
          : { kind: 'stairs', text: 'Merdivene İn' };

  const status = arena ? null : isBoss ? 'Boss Savaşı' : monstersHere > 0 ? `${monstersHere} Canavar` : null;

  return (
    <div className="gh-floor" data-intro={intro ?? undefined} style={{ '--act': descentTint(act.id - 1) } as CSSProperties}>
      {/* [floor-title] Name first, a gold rule, then the floor and its act (no kicker above the name). */}
      <div className="gh-floor-intro" aria-hidden={!intro}>
        <b>{name}</b>
        <i className="gh-floor-intro-rule" aria-hidden />
        <span>{label}{mode !== 'bossrush' && mode !== 'horde' && !arena && <em className="gh-floor-intro-act"> · {act.roman} · {act.name}</em>}</span>
      </div>

      <div className="gh-floor-pill gh-frame">
        <span className="gh-floor-num">{label}</span>
        <span className="gh-floor-name">{name}</span>
        {!compact && rooms.length > 1 && (
          <>
            <span className="gh-floor-sep" aria-hidden />
            <span className="gh-pips" role="img" aria-label={`${rooms.length} odadan ${cleared} tanesi temizlendi`}>
              {rooms.map((r, i) => (
                <span
                  key={r.id}
                  className="gh-pip"
                  data-s={r.isBossRoom ? 'boss' : i === hereIndex ? 'here' : r.cleared ? 'done' : undefined}
                  data-here={i === hereIndex ? '' : undefined}
                />
              ))}
            </span>
          </>
        )}
        {status && <span className="gh-floor-status">{status}</span>}
        {modifiers.length > 0 && (
          <span className="gh-floor-mods">
            {modifiers.map((mod) => {
              const color = mod.kind === 'tradeoff' ? '#5fd3a8' : '#ff8f8a';
              return (
                <span key={mod.id} className="gu-tip gu-hud-tap group relative inline-flex" tabIndex={0} aria-label={`${mod.name}: ${mod.description}`}>
                  <span className="gh-floor-mod" style={{ ['--c' as string]: color } as CSSProperties}>
                    <SkillIcon name={MODIFIER_ICON[mod.id] ?? 'h_attack'} size={16} hue={color} />
                  </span>
                  <Tip><b className="block text-[color:var(--gh-text)]">{mod.name}</b>{mod.description}</Tip>
                </span>
              );
            })}
          </span>
        )}
      </div>

      {goal && (
        <div className="gh-floor-goal" data-kind={goal.kind} key={goal.kind} role="status">
          <i className="gh-floor-goal-dot" aria-hidden />
          <span><em>Hedef</em> {goal.text}{goal.n && <small> · {goal.n}</small>}</span>
        </div>
      )}

      <div className="gh-floor-extra">
        <TipChip color={tier.color} label={tier.name} tip={`Zorluk: ${tier.name}. ${tier.description}`} />
        {playerCount > 1 && (
          <Chip color="var(--gu-dim)"><Icon name="user" size={16} />{playerCount} Oyuncu</Chip>
        )}
        {extra}
      </div>
    </div>
  );
});
