'use client';

import { useState, useCallback, useRef, useEffect, useMemo, type CSSProperties, type ReactNode } from 'react';
import { ClassPortrait } from '@/components/landing/ClassPortrait';
import { formatStat } from '@/lib/format';
import {
  CLASS_ORDER,
  CLASS_ROLES,
  CLASS_SKILLS,
  CLASS_STATS,
  type PlayerClass,
  type PlayerState,
} from '../../../shared/types';
import { Bar, Button, Chip, KeyHint, Panel, Icon, Screen, SkillIcon, CLASS_ICON, iconForEmoji, type IconName } from './ui';
import { classSkillIcon, type SkillIconName } from '@/game/ui/skillIcons';

const COUNTDOWN_SECONDS = 15;

// The roster, its order and every skill text come from shared/classes.ts — a
// new class shows up here by being added there, not by editing this file.
const CLASSES = CLASS_ORDER;

/** Level at which the ultimate unlocks (server: ULTIMATE_UNLOCK_LEVEL). */
const ULTIMATE_LEVEL = 5;

/**
 * The most forgiving class for a first run (highest health and defence). This
 * badge said "Popüler", a claim with no play data behind it.
 */
const BEGINNER_CLASS: PlayerClass = 'warrior';

/** Stat rows, in the landing's wording. Bars compare against the best class. */
const STAT_ROWS = [
  { label: 'Can', key: 'maxHp', color: '#e5484d' },
  { label: 'Saldırı', key: 'attack', color: '#ff8a3d' },
  { label: 'Savunma', key: 'defense', color: '#4a90e8' },
  { label: 'Hız', key: 'speed', color: '#6cc47a' },
  { label: 'Menzil', key: 'attackRange', color: '#c9a0ff' },
] as const;
const STAT_MAX = Object.fromEntries(
  STAT_ROWS.map(({ key }) => [key, Math.max(...Object.values(CLASS_STATS).map((c) => c[key]))]),
) as Record<(typeof STAT_ROWS)[number]['key'], number>;

/** Stat row: label, a segmented bar against the best class, the number. */
function StatRow({ label, value, max, color }: { label: string; value: number; max: number; color: string }) {
  return (
    <div className="grid grid-cols-[76px_minmax(0,1fr)_44px] items-center gap-2">
      <span className="text-[14px] text-[color:var(--gu-dim)]">{label}</span>
      <Bar value={value} max={max} color={color} height={12} ticks label={label} />
      <span className="gu-num text-right text-[14.5px] font-semibold">{formatStat(value)}</span>
    </div>
  );
}

function SkillRow({ icon, skill, keyLabel, tag, name, color, children }: { icon?: IconName; /** Vector skill icon, as on the ability bar. */ skill?: SkillIconName; keyLabel?: string; /** For a skill with no key (the passive). */ tag?: string; name: string; color: string; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="gu-avatar" style={{ ['--c' as string]: color, width: 42, height: 42 } as CSSProperties}>
        {skill ? <SkillIcon name={skill} size={30} /> : <Icon name={icon ?? 'spark'} size={22} />}
      </span>
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-x-2 text-[15px] font-semibold" style={{ color }}>
          {name}
          {keyLabel && <KeyHint>{keyLabel}</KeyHint>}
          {tag && <span className="text-[13px] font-medium text-[color:var(--gu-mute)]">{tag}</span>}
        </p>
        <p className="gu-text mt-0.5">{children}</p>
      </div>
    </li>
  );
}

// ─── CLASS TILE ───────────────────────────────────────────
type ClassTileProps = {
  cls: PlayerClass;
  isSelected: boolean;
  isShown: boolean;
  locked: boolean;
  /** Teammates who picked this class. */
  takenBy: string[];
  onSelect: (cls: PlayerClass) => void;
  onHover: (cls: PlayerClass | null) => void;
};

/** One class in the roster: portrait, name, role. The detail lives beside it. */
function ClassTile({ cls, isSelected, isShown, locked, takenBy, onSelect, onHover }: ClassTileProps) {
  const stats = CLASS_STATS[cls];
  return (
    <button
      type="button"
      className="gu-panel gu-card items-center px-2 pb-2.5 pt-3 text-center"
      data-tone="class"
      data-flat={isSelected ? undefined : ''}
      style={{
        ['--c' as string]: isSelected || isShown ? stats.color : 'rgba(239, 230, 214, 0.14)',
        background: isSelected ? `linear-gradient(180deg, color-mix(in srgb, ${stats.color} 16%, #1d1819), #110f12 70%)` : undefined,
      } as CSSProperties}
      onClick={() => onSelect(cls)}
      onPointerEnter={(e) => { if (e.pointerType === 'mouse') onHover(cls); }}
      onPointerLeave={() => onHover(null)}
      onFocus={() => onHover(cls)}
      onBlur={() => onHover(null)}
      disabled={locked && !isSelected}
      aria-pressed={isSelected}
    >
      {/* Portrait slot: one replaceable element, nothing layered on top of it. */}
      <span className="gu-cs-portrait">
        <ClassPortrait cls={cls} height={96} className="dm-cs-portrait" greet={isSelected || isShown} greetOnMount={false} />
      </span>
      <span className="gu-name mt-2 block text-[21px] sm:text-[23px]" style={{ color: isSelected || isShown ? stats.color : undefined }}>{stats.label}</span>
      <span className="gu-label mt-1 block">{CLASS_ROLES[cls]}</span>
      {isSelected && (
        <span className="gu-chip absolute left-1.5 top-1.5" data-solid="" style={{ ['--c' as string]: stats.color } as CSSProperties}>
          <Icon name="check" size={16} />Seçildi
        </span>
      )}
      {takenBy.length > 0 && (
        <span className="gu-label mt-1 block max-w-full truncate text-[color:var(--gu-dim)]">{takenBy.join(', ')}</span>
      )}
    </button>
  );
}

type ClassSelectProps = {
  players: Record<string, PlayerState>;
  localPlayerId: string;
  onSelectClass: (playerClass: PlayerClass) => void;
  onReady: () => void;
  isSolo?: boolean;
  /** Run settings shown beside the title (difficulty, mode). */
  headerSlot?: ReactNode;
};

const EMPTY: string[] = [];

export function ClassSelect({
  players,
  localPlayerId,
  onSelectClass,
  onReady,
  isSolo = false,
  headerSlot,
}: ClassSelectProps) {
  const [selected, setSelected] = useState<PlayerClass | null>(null);
  const [isReady, setIsReady] = useState(false);
  const [hoveredClass, setHoveredClass] = useState<PlayerClass | null>(null);
  const [countdown, setCountdown] = useState(COUNTDOWN_SECONDS);
  const countdownRef = useRef<ReturnType<typeof setInterval> | null>(null);
  // The ready bar is sticky. Its fade is drawn only while it is actually stuck
  // over content: without one, card stats and the team hint showed through the
  // button; with one all the time, the fade sat on the vignette as a lighter
  // band whenever the page fitted the screen.
  const readyEndRef = useRef<HTMLDivElement>(null);
  const [readyStuck, setReadyStuck] = useState(false);
  useEffect(() => {
    const end = readyEndRef.current;
    if (!end || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([entry]) => setReadyStuck(!entry.isIntersecting));
    io.observe(end);
    return () => io.disconnect();
  }, []);

  // Countdown timer — multiplayer only. It keeps a room from waiting forever on
  // one undecided player; alone there is nobody to wait for, and solo players
  // were being started as a Warrior while still reading the cards.
  useEffect(() => {
    if (isSolo) return;
    countdownRef.current = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          if (countdownRef.current) clearInterval(countdownRef.current);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => {
      if (countdownRef.current) clearInterval(countdownRef.current);
    };
  }, [isSolo]);

  // Auto-ready when countdown reaches 0
  useEffect(() => {
    if (isSolo) return;
    if (countdown === 0 && !isReady) {
      if (!selected) {
        onSelectClass('warrior');
        setSelected('warrior');
      }
      setIsReady(true);
      onReady();
    }
  }, [isSolo, countdown, isReady, selected, onSelectClass, onReady]);

  const handleSelect = useCallback(
    (cls: PlayerClass) => {
      if (isReady) return;
      setSelected(cls);
      onSelectClass(cls);
    },
    [isReady, onSelectClass],
  );

  const handleReady = useCallback(() => {
    if (!selected) return;
    setIsReady(true);
    onReady();
    if (countdownRef.current) clearInterval(countdownRef.current);
  }, [selected, onReady]);

  const otherPlayers = Object.values(players).filter(
    (p) => p.id !== localPlayerId,
  );

  const takenBy = useMemo(() => {
    const map: Partial<Record<PlayerClass, string[]>> = {};
    for (const p of otherPlayers) {
      if (!p.class) continue;
      (map[p.class] ??= []).push(p.name);
    }
    return map;
  }, [otherPlayers]);

  // Team composition hint
  const teamHint = useMemo((): { text: string; icon: IconName; color: string } | null => {
    if (isSolo) return null;
    const all = [...otherPlayers.map((p) => p.class), selected].filter(Boolean) as PlayerClass[];
    const hasTank = all.includes('warrior');
    const hasMage = all.includes('mage');
    const hasArcher = all.includes('archer');
    if (!hasTank && all.length >= 1) return { text: 'Takımda Savaşçı yok. Öne geçecek biri işinizi kolaylaştırır.', icon: 'shield', color: 'var(--gu-danger-hi)' };
    if (hasTank && hasMage && hasArcher) return { text: 'Dengeli bir takım: önde tank, arkada iki menzilli.', icon: 'check', color: 'var(--gu-good)' };
    if (!hasMage && all.length >= 2) return { text: 'Kalabalık odalar için bir Büyücü iyi gider.', icon: 'orb', color: '#c9a0ff' };
    return null;
  }, [isSolo, otherPlayers, selected]);

  const urgent = countdown <= 5;
  const shown: PlayerClass = hoveredClass ?? selected ?? BEGINNER_CLASS;
  const stats = CLASS_STATS[shown];
  const skills = CLASS_SKILLS[shown];
  const compare = selected && shown !== selected ? CLASS_STATS[selected] : null;

  return (
    <Screen className="gu-cs" density={selected ? 0.55 : 0.3}>
      <div className="flex w-full max-w-[1180px] flex-col gap-4 sm:gap-5">
        <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div className="min-w-0">
            <h1 className="gu-title gu-title--lg">Sınıfını Seç</h1>
            <p className="gu-lede mt-1.5">
              {isSolo
                ? 'Zindana kiminle ineceksin? Acelen yok, sınıfları rahatça incele.'
                : 'Süre dolunca seçimin onaylanır; seçmezsen Savaşçı olursun.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {headerSlot}
            {!isSolo && !isReady && (
              <Panel
                tone={urgent ? 'danger' : 'stone'}
                size="sm"
                className="flex min-h-[46px] items-center gap-2 px-3.5"
                role="timer"
                aria-label={`Kalan süre ${countdown} saniye`}
              >
                <Icon name="clock" size={16} color={urgent ? 'var(--gu-danger-hi)' : 'var(--gu-torch)'} />
                <span className="gu-figure w-[2ch] text-center text-[22px]" style={{ color: urgent ? 'var(--gu-danger-hi)' : 'var(--gu-parch)' }}>{countdown}</span>
                <span className="gu-label">saniye</span>
              </Panel>
            )}
          </div>
        </header>

        <div className="grid items-start gap-4 sm:gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.02fr)]">
          {/* Roster */}
          <div className="grid grid-cols-3 gap-3 sm:gap-4" role="group" aria-label="Sınıflar">
            {CLASSES.map((cls) => (
              <ClassTile
                key={cls}
                cls={cls}
                isSelected={selected === cls}
                isShown={shown === cls}
                locked={isReady}
                takenBy={takenBy[cls] ?? EMPTY}
                onSelect={handleSelect}
                onHover={setHoveredClass}
              />
            ))}
          </div>

          {/* Detail of the class under the cursor, or the one picked */}
          <Panel size="lg" tone="class" color={stats.color} className="flex flex-col gap-4 p-4 sm:p-6" aria-live="polite">
            <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
              <div className="min-w-0">
                <h2 className="gu-title gu-title--md flex items-center gap-2.5" style={{ color: stats.color }}>
                  {stats.label}
                </h2>
                <p className="mt-1 text-[15px] font-semibold text-[color:var(--gu-parch)]">{CLASS_ROLES[shown]}</p>
              </div>
              {shown === BEGINNER_CLASS && <Chip color="var(--gu-gold)"><Icon name="star" size={16} />Yeni Başlayana Uygun</Chip>}
            </div>
            <p className="gu-lede text-[15.5px]">{skills.tagline}</p>

            {/* Stats in two columns, then the skills at full width: with five
                skills a side-by-side column wrapped every description to four lines. */}
            <div className="flex flex-col gap-4">
              <div className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
                {STAT_ROWS.map(({ label, key, color }) => (
                  <StatRow key={key} label={label} value={stats[key]} max={STAT_MAX[key]} color={color} />
                ))}
                {compare && (
                  <p className="gu-label sm:col-span-2">
                    Seçtiğin {compare.label} ile fark:{' '}
                    {STAT_ROWS.slice(0, 4).map(({ label, key }, i) => {
                      const d = stats[key] - compare[key];
                      return (
                        <span key={key} className="gu-num" style={{ color: d > 0 ? 'var(--gu-good)' : d < 0 ? 'var(--gu-danger-hi)' : undefined }}>
                          {i > 0 ? ' · ' : ''}{label} {d > 0 ? '+' : d < 0 ? '−' : '±'}{formatStat(Math.abs(Math.round(d * 10) / 10))}
                        </span>
                      );
                    })}
                  </p>
                )}
              </div>
              <ul className="flex flex-col gap-2.5">
                <SkillRow skill={classSkillIcon(shown, 'attack')} name="Temel Saldırı" color="var(--gu-parch)">{skills.attack}</SkillRow>
                <SkillRow skill={classSkillIcon(shown, 'ability')} keyLabel="E" name={skills.ability.name} color={stats.color}>{skills.ability.description}</SkillRow>
                <SkillRow skill={classSkillIcon(shown, 'secondary')} keyLabel="C / Sağ Tık" name={skills.secondary.name} color="#7fb4ff">{skills.secondary.description}</SkillRow>
                <SkillRow skill={classSkillIcon(shown, 'ultimate')} keyLabel="F" name={skills.ultimate.name} color="var(--gu-gold)">
                  {skills.ultimate.description} {ULTIMATE_LEVEL}. seviyede açılır.
                </SkillRow>
                <SkillRow icon={iconForEmoji(skills.passive.icon, 'shield')} tag="Pasif" name={skills.passive.name} color="var(--gu-dim)">{skills.passive.description}</SkillRow>
              </ul>
            </div>
          </Panel>
        </div>

        {/* Team: who picked what */}
        {!isSolo && (otherPlayers.length > 0 || teamHint) && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            {otherPlayers.map((p) => (
              <Chip key={p.id} color={p.class ? CLASS_STATS[p.class].color : 'var(--gu-dim)'}>
                <Icon name={p.class ? CLASS_ICON[p.class] : 'user'} size={16} />
                {p.name}: {p.class ? CLASS_STATS[p.class].label : 'Seçiyor'}
              </Chip>
            ))}
            {teamHint && (
              <span className="flex items-center gap-2 text-[14px] font-medium" style={{ color: teamHint.color }}>
                <Icon name={teamHint.icon} size={16} />
                {teamHint.text}
              </span>
            )}
          </div>
        )}

        {/* Ready bar: rides along the bottom of the screen when the page scrolls. */}
        <div className="gu-cs-ready" data-stuck={readyStuck ? '' : undefined}>
          <p className="gu-text min-w-0 flex-1 text-[15px]" aria-live="polite">
            {isReady
              ? (isSolo ? 'Zindan hazırlanıyor.' : 'Hazırsın. Diğerleri de seçince başlıyoruz.')
              : selected
                ? <>Seçimin: <strong style={{ color: CLASS_STATS[selected].color }}>{CLASS_STATS[selected].label}</strong></>
                : 'Devam etmek için bir sınıf seç.'}
          </p>
          <Button variant="ember" size="lg" onClick={handleReady} disabled={!selected || isReady}>
            {isReady ? (isSolo ? 'Hazır' : 'Diğerleri Bekleniyor') : selected ? 'Hazırım' : 'Bir Sınıf Seç'}
          </Button>
        </div>
        {/* Where the ready bar would sit unstuck; out of view means it is stuck. */}
        <div ref={readyEndRef} aria-hidden className="h-0 w-px" />
      </div>
    </Screen>
  );
}
