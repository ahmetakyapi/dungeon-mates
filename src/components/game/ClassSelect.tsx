'use client';

import { useState, useCallback, useRef, useEffect, useMemo, type PointerEvent as ReactPointerEvent } from 'react';
import {
  motion,
  AnimatePresence,
  LayoutGroup,
  useMotionTemplate,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from 'framer-motion';
import { PixelButton } from '@/components/ui/PixelButton';
import { ScreenAtmosphere } from '@/components/fx/ScreenAtmosphere';
import { MaskReveal, SplitReveal } from '@/components/fx/RevealText';
import { EASE_OUT_EXPO } from '@/lib/motion';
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

const EASE = [0.22, 1, 0.36, 1] as const;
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
  { label: 'Can', key: 'maxHp', color: '#ef4444' },
  { label: 'Saldırı', key: 'attack', color: '#f59e0b' },
  { label: 'Savunma', key: 'defense', color: '#3b82f6' },
  { label: 'Hız', key: 'speed', color: '#10b981' },
  { label: 'Menzil', key: 'attackRange', color: '#8b5cf6' },
] as const;
const STAT_MAX = Object.fromEntries(
  STAT_ROWS.map(({ key }) => [key, Math.max(...Object.values(CLASS_STATS).map((c) => c[key]))]),
) as Record<(typeof STAT_ROWS)[number]['key'], number>;

type StatBarProps = {
  label: string;
  value: number;
  max: number;
  color: string;
};

function StatBar({ label, value, max, color }: StatBarProps) {
  const percentage = Math.min((value / max) * 100, 100);
  // Label and value share a line, the bar sits under them. With six classes the
  // cards are narrow at every width (two abreast on phones, six on desktop), so
  // the old single-row phone layout no longer has room for a bar.
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1">
      <span className="dm-label col-start-1 row-start-1 text-zinc-400">
        {label}
      </span>
      <div className="relative col-span-2 row-start-2 h-1.5 overflow-hidden rounded-sm bg-zinc-800">
        {/* Fills with scaleX — it animated `width`, a layout property. */}
        <motion.div
          className="h-full origin-left rounded-sm"
          style={{
            backgroundColor: color,
            boxShadow: `0 0 8px ${color}80`,
          }}
          initial={{ scaleX: 0 }}
          animate={{ scaleX: percentage / 100 }}
          transition={{ type: 'spring', stiffness: 80, damping: 16, mass: 0.8 }}
        />
        {/* Shimmer overlay */}
        <motion.div
          className="pointer-events-none absolute inset-y-0 w-8"
          style={{
            background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.35), transparent)',
          }}
          initial={{ x: -40 }}
          animate={{ x: `${percentage * 3}%` }}
          transition={{ type: 'spring', stiffness: 60, damping: 20, delay: 0.15 }}
        />
      </div>
      <span className="col-start-2 row-start-1 text-right font-pixel text-[9px] text-zinc-200 lg:text-[10px] 2xl:text-[12px]">
        {formatStat(value)}
      </span>
    </div>
  );
}

// ─── CLASS CARD ───────────────────────────────────────────
type ClassCardProps = {
  cls: PlayerClass;
  index: number;
  isSelected: boolean;
  isReady: boolean;
  tooltipOpen: boolean;
  onSelect: (cls: PlayerClass) => void;
  onHover: (cls: PlayerClass | null) => void;
  onToggleTooltip: (cls: PlayerClass) => void;
};

/** Pixel shards that fly off the portrait the moment a class is picked. */
const BURST = Array.from({ length: 10 }, (_, i) => {
  const a = (i / 10) * Math.PI * 2;
  return { x: Math.cos(a) * 70, y: Math.sin(a) * 52, s: 3 + (i % 3) * 2 };
});

/**
 * One class card. Tilts toward the cursor (mouse only — touch gets a plain
 * press), carries a spotlight that follows the pointer, and hands a shared
 * selection ring to whichever card is picked so the choice visibly *moves*.
 */
function ClassCard({
  cls,
  index,
  isSelected,
  isReady,
  tooltipOpen,
  onSelect,
  onHover,
  onToggleTooltip,
}: ClassCardProps) {
  const stats = CLASS_STATS[cls];
  const skills = CLASS_SKILLS[cls];
  const isBeginner = cls === BEGINNER_CLASS;
  const reduce = useReducedMotion();

  const mx = useMotionValue(0.5);
  const my = useMotionValue(0.5);
  const rotateX = useSpring(useTransform(my, [0, 1], [6, -6]), { stiffness: 220, damping: 20 });
  const rotateY = useSpring(useTransform(mx, [0, 1], [-8, 8]), { stiffness: 220, damping: 20 });
  const spotX = useTransform(mx, (v) => `${v * 100}%`);
  const spotY = useTransform(my, (v) => `${v * 100}%`);
  const spotlight = useMotionTemplate`radial-gradient(260px circle at ${spotX} ${spotY}, ${stats.color}2e, transparent 65%)`;

  const handlePointerMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (reduce || isReady || e.pointerType !== 'mouse') return;
    const r = e.currentTarget.getBoundingClientRect();
    mx.set((e.clientX - r.left) / r.width);
    my.set((e.clientY - r.top) / r.height);
  };

  const handlePointerLeave = () => {
    mx.set(0.5);
    my.set(0.5);
    onHover(null);
  };

  return (
    <motion.button
      className={`pixel-border group relative w-full min-w-0 cursor-pointer rounded-lg p-3 text-left transition-[background-color,opacity] duration-300 sm:p-5 lg:p-6 xl:p-4 2xl:p-6 ${
        isSelected ? 'bg-dm-accent/10' : 'bg-dm-surface hover:bg-dm-surface/80'
      } ${isReady && !isSelected ? 'opacity-40 grayscale' : ''}`}
      style={{ rotateX, rotateY, transformPerspective: 900 }}
      onClick={() => onSelect(cls)}
      onPointerEnter={() => onHover(cls)}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      initial={{ y: 48, opacity: 0, clipPath: 'inset(100% -30% -30% -30% round 8px)' }}
      animate={{
        y: 0,
        opacity: 1,
        clipPath: 'inset(-30% -30% -30% -30% round 8px)',
        transition: { delay: 0.35 + index * 0.09, duration: 0.9, ease: EASE_OUT_EXPO },
      }}
      whileHover={!isReady ? { y: -6, scale: 1.02 } : undefined}
      whileTap={!isReady ? { scale: 0.97 } : undefined}
      transition={{ type: 'spring', stiffness: 360, damping: 24 }}
      aria-pressed={isSelected}
    >
      {/* Pointer spotlight */}
      <motion.div
        aria-hidden
        className="pointer-events-none absolute inset-0 rounded-lg opacity-0 transition-opacity duration-300 group-hover:opacity-100"
        style={{ background: spotlight }}
      />

      {/* Selected gradient background */}
      <AnimatePresence>
        {isSelected && (
          <motion.div
            aria-hidden
            className="pointer-events-none absolute inset-0 rounded-lg"
            style={{ background: `linear-gradient(to bottom, ${stats.color}26, transparent 55%, ${stats.color}12)` }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.4 }}
          />
        )}
      </AnimatePresence>

      {/* Shared selection ring — springs from card to card */}
      {isSelected && (
        <motion.div
          layoutId="class-select-ring"
          aria-hidden
          className="pointer-events-none absolute -inset-[3px] rounded-[10px] border-2"
          style={{
            borderColor: stats.color,
            boxShadow: `0 0 28px ${stats.color}55, inset 0 0 22px ${stats.color}22`,
          }}
          transition={{ type: 'spring', stiffness: 420, damping: 34 }}
        />
      )}

      {/* Beginner badge */}
      {isBeginner && (
        <motion.div
          className="absolute -right-1 -top-1 z-20 rounded border border-dm-gold/40 bg-dm-bg/90 px-2 py-0.5"
          initial={{ scale: 0, rotate: -12 }}
          animate={{ scale: 1, rotate: 0 }}
          transition={{ delay: 0.9 + index * 0.09, type: 'spring', stiffness: 420, damping: 16 }}
        >
          <span className="dm-label text-dm-gold">Yeni Başlayana</span>
        </motion.div>
      )}

      {/* Selected tag */}
      <AnimatePresence>
        {isSelected && (
          <motion.div
            className="dm-label absolute left-3 top-3 z-20 flex items-center gap-1 rounded-sm px-1.5 py-0.5 font-semibold text-dm-bg"
            style={{ background: stats.color }}
            initial={{ scale: 0, opacity: 0, x: -6 }}
            animate={{ scale: 1, opacity: 1, x: 0 }}
            exit={{ scale: 0, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 500, damping: 22 }}
          >
            ✓ Seçildi
          </motion.div>
        )}
      </AnimatePresence>

      {/* Portrait — lifts a touch on hover; shards burst on selection. */}
      <div className="relative mb-3 flex justify-center">
        <motion.div
          className="relative"
          animate={{ scale: isSelected ? 1.08 : 1, y: isSelected ? -2 : 0 }}
          transition={{ type: 'spring', stiffness: 300, damping: 18 }}
        >
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-2 bottom-0 h-6 rounded-full blur-xl transition-opacity duration-300"
            style={{ background: stats.color, opacity: isSelected ? 0.45 : 0.12 }}
          />
          <ClassPortrait cls={cls} height={112} className="dm-cs-portrait" />
        </motion.div>
        {isSelected && !reduce && (
          <div aria-hidden className="pointer-events-none absolute left-1/2 top-1/2">
            {BURST.map((b, i) => (
              <motion.span
                key={i}
                className="absolute block"
                style={{ width: b.s, height: b.s, background: stats.color, boxShadow: `0 0 6px ${stats.color}` }}
                initial={{ x: 0, y: 0, opacity: 1, scale: 1 }}
                animate={{ x: b.x, y: b.y, opacity: 0, scale: 0.4 }}
                transition={{ duration: 0.7, ease: EASE_OUT_EXPO }}
              />
            ))}
          </div>
        )}
      </div>

      {/* Name */}
      <h2
        className="relative mb-1 font-pixel text-xs sm:text-base lg:text-lg 2xl:text-xl"
        style={{ color: stats.color, textShadow: isSelected ? `0 0 14px ${stats.color}88` : 'none' }}
      >
        {stats.label}
      </h2>
      <p className="dm-label relative mb-1 text-zinc-400">
        {CLASS_ROLES[cls]}
      </p>
      <p className="relative mb-2 hidden text-[11px] leading-snug text-zinc-400 [text-wrap:pretty] sm:block xl:min-h-[4.2em] 2xl:text-xs">
        {skills.tagline}
      </p>

      {/* Ability tooltip trigger */}
      {/* Nested <button> inside the card's <button> is invalid HTML and
          triggers a hydration error, so this is a span carrying button
          semantics — same behaviour, valid markup, still focusable. */}
      <span
        role="button"
        tabIndex={0}
        aria-expanded={tooltipOpen}
        className="dm-label relative -my-1 mb-1 flex w-fit cursor-pointer items-center gap-1.5 py-1 text-dm-gold/80 transition-colors hover:text-dm-gold"
        onClick={(e) => {
          e.stopPropagation();
          onToggleTooltip(cls);
        }}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' && e.key !== ' ') return;
          e.preventDefault();
          e.stopPropagation();
          onToggleTooltip(cls);
        }}
      >
        <motion.span aria-hidden animate={{ rotate: tooltipOpen ? 45 : 0 }} transition={{ type: 'spring', stiffness: 400, damping: 18 }}>
          ✦
        </motion.span>
        Yetenek Bilgisi
      </span>

      {/* Ability tooltip */}
      <AnimatePresence initial={false}>
        {tooltipOpen && (
          <motion.div
            className="relative overflow-hidden"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.35, ease: EASE_OUT_EXPO }}
          >
            <dl
              className="mb-2 flex flex-col gap-1.5 border-l-2 bg-dm-bg/80 px-2.5 py-2 text-[11px] leading-snug text-zinc-300 lg:text-xs 2xl:text-sm"
              style={{ borderColor: stats.color }}
            >
              <div>
                <dt className="dm-label text-zinc-400">Saldırı</dt>
                <dd>{skills.attack}</dd>
              </div>
              <div>
                <dt className="dm-label" style={{ color: stats.color }}>E · {skills.ability.name}</dt>
                <dd>{skills.ability.description}</dd>
              </div>
              <div>
                <dt className="dm-label text-dm-gold">F · {skills.ultimate.name} ({ULTIMATE_LEVEL}. seviye)</dt>
                <dd>{skills.ultimate.description}</dd>
              </div>
            </dl>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Stats */}
      <div className="relative mt-2 flex flex-col gap-2 sm:gap-2.5">
        {STAT_ROWS.map(({ label, key, color }) => (
          <StatBar key={key} label={label} value={stats[key]} max={STAT_MAX[key]} color={color} />
        ))}
      </div>
    </motion.button>
  );
}

// ─── COUNTDOWN RING ───────────────────────────────────────
const RING_R = 26;
const RING_C = 2 * Math.PI * RING_R;

function CountdownRing({ countdown, urgent }: { countdown: number; urgent: boolean }) {
  const color = urgent ? '#ef4444' : '#8b5cf6';
  const frac = countdown / COUNTDOWN_SECONDS;
  return (
    <motion.div
      className="relative h-14 w-14 sm:h-16 sm:w-16 lg:h-20 lg:w-20"
      role="timer"
      aria-label={`Kalan süre ${countdown} saniye`}
      animate={urgent ? { scale: [1, 1.08, 1] } : { scale: 1 }}
      transition={urgent ? { duration: 1, repeat: Infinity } : { duration: 0.3 }}
    >
      <svg viewBox="0 0 64 64" className="absolute inset-0 h-full w-full -rotate-90" aria-hidden>
        <circle cx="32" cy="32" r={RING_R} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="4" />
        <motion.circle
          cx="32"
          cy="32"
          r={RING_R}
          fill="none"
          stroke={color}
          strokeWidth="4"
          strokeLinecap="butt"
          strokeDasharray={RING_C}
          initial={{ strokeDashoffset: 0 }}
          animate={{ strokeDashoffset: RING_C * (1 - frac) }}
          transition={{ duration: 0.9, ease: 'linear' }}
          style={{ filter: `drop-shadow(0 0 4px ${color})` }}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center overflow-hidden">
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.span
            key={countdown}
            className="font-pixel text-base sm:text-lg lg:text-xl 2xl:text-2xl"
            style={{ color }}
            initial={{ y: '-120%', opacity: 0 }}
            animate={{ y: '0%', opacity: 1 }}
            exit={{ y: '120%', opacity: 0 }}
            transition={{ duration: 0.35, ease: EASE_OUT_EXPO }}
          >
            {countdown}
          </motion.span>
        </AnimatePresence>
      </div>
    </motion.div>
  );
}

type ClassSelectProps = {
  players: Record<string, PlayerState>;
  localPlayerId: string;
  onSelectClass: (playerClass: PlayerClass) => void;
  onReady: () => void;
  isSolo?: boolean;
};

export function ClassSelect({
  players,
  localPlayerId,
  onSelectClass,
  onReady,
  isSolo = false,
}: ClassSelectProps) {
  const [selected, setSelected] = useState<PlayerClass | null>(null);
  const [isReady, setIsReady] = useState(false);
  const [hoveredClass, setHoveredClass] = useState<PlayerClass | null>(null);
  const [showAbilityTooltip, setShowAbilityTooltip] = useState<PlayerClass | null>(null);
  const [countdown, setCountdown] = useState(COUNTDOWN_SECONDS);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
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

  const handleToggleTooltip = useCallback((cls: PlayerClass) => {
    setShowAbilityTooltip((prev) => (prev === cls ? null : cls));
  }, []);

  const handleReady = useCallback(() => {
    if (!selected) return;
    setIsReady(true);
    onReady();
    if (countdownRef.current) clearInterval(countdownRef.current);
  }, [selected, onReady]);

  const otherPlayers = Object.values(players).filter(
    (p) => p.id !== localPlayerId,
  );

  const showComparison = hoveredClass !== null && selected !== null && hoveredClass !== selected;

  // Team composition hint
  const teamHint = useMemo(() => {
    if (isSolo) return null;
    const allClasses = [
      ...otherPlayers.map((p) => p.class).filter(Boolean),
      selected,
    ].filter(Boolean) as PlayerClass[];

    const hasTank = allClasses.includes('warrior');
    const hasMage = allClasses.includes('mage');
    const hasArcher = allClasses.includes('archer');

    if (!hasTank && allClasses.length >= 1) {
      return { text: 'Takımda savaşçı yok — bir tank önerilir!', icon: '🛡', color: '#ef4444' };
    }
    if (hasTank && hasMage && hasArcher) {
      return { text: 'Mükemmel takım kompozisyonu!', icon: '✨', color: '#10b981' };
    }
    if (!hasMage && allClasses.length >= 2) {
      return { text: 'Bir büyücü alan hasarı yapabilir', icon: '🔮', color: '#a78bfa' };
    }
    return null;
  }, [isSolo, otherPlayers, selected]);

  const urgent = countdown <= 5;
  const accent = selected ? CLASS_STATS[selected].color : '#8b5cf6';

  return (
    // overflow-clip, not overflow-hidden: hidden makes <main> a scroll container
    // and the sticky ready bar below would stick to nothing.
    <main className="relative flex min-h-dvh flex-col items-center justify-center overflow-clip bg-dm-bg px-4 pt-8 sm:pb-8">
      {/* Background — the room takes on the chosen class's colour. */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-dm-accent/5 via-transparent to-dm-gold/5" />
      <motion.div
        aria-hidden
        className="pointer-events-none absolute left-1/2 top-[60%] h-[70vmin] w-[120vmin] -translate-x-1/2 -translate-y-1/2 rounded-full blur-[120px]"
        animate={{ backgroundColor: accent, opacity: selected ? 0.14 : 0.06 }}
        transition={{ duration: 0.8, ease: EASE_OUT_EXPO }}
      />
      <ScreenAtmosphere tone="ember" density={selected ? 0.55 : 0.3} />
      <div className="dm-scanlines" aria-hidden />
      <div className="dm-vignette" aria-hidden />

      {/* Countdown timer (multiplayer) */}
      {!isSolo && (
        <motion.div
          className="z-20 mb-4 flex flex-col items-center gap-2"
          initial={{ y: -20, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ duration: 0.6, ease: EASE_OUT_EXPO }}
        >
          <CountdownRing countdown={countdown} urgent={urgent} />
        </motion.div>
      )}

      <h1
        className="z-10 mb-2 font-pixel text-lg text-dm-accent sm:text-2xl lg:text-3xl 2xl:text-4xl"
        style={{ textShadow: '0 0 24px rgba(139,92,246,0.45)' }}
      >
        <SplitReveal text="Sınıf Seç" delay={0.12} stagger={0.045} />
      </h1>

      <p className="z-10 mb-6 font-pixel text-[10px] text-zinc-400 sm:mb-8 lg:text-sm xl:text-sm 2xl:text-base">
        <MaskReveal delay={0.35}>Hangi sınıfla dalacaksın?</MaskReveal>
      </p>
      {!isSolo && (
        <p className="dm-label z-10 -mt-3 mb-6 max-w-[60ch] text-center text-zinc-400 [text-wrap:balance] sm:-mt-5 sm:mb-8">
          Süre dolduğunda seçimin onaylanır; seçmezsen Savaşçı olursun.
        </p>
      )}

      {/* Class cards — a grid that always divides six evenly: 2×3 on phones,
          3×2 on tablets and small laptops, one row of six from xl up. */}
      <LayoutGroup>
        <div
          ref={scrollContainerRef}
          className="z-10 grid w-full max-w-md grid-cols-2 items-start gap-3 px-1 pb-2 pt-2 sm:max-w-3xl sm:grid-cols-3 sm:gap-4 sm:px-2 lg:max-w-4xl lg:gap-5 xl:max-w-[1360px] xl:grid-cols-6 xl:gap-4 2xl:max-w-[1640px] 2xl:gap-5"
        >
          {CLASSES.map((cls, i) => (
            <ClassCard
              key={cls}
              cls={cls}
              index={i}
              isSelected={selected === cls}
              isReady={isReady}
              tooltipOpen={showAbilityTooltip === cls}
              onSelect={handleSelect}
              onHover={setHoveredClass}
              onToggleTooltip={handleToggleTooltip}
            />
          ))}
        </div>
      </LayoutGroup>

      {/* VS comparison tooltip */}
      <AnimatePresence>
        {showComparison && hoveredClass && selected && (
          <motion.div
            className="pixel-border z-20 mt-4 rounded bg-dm-surface p-3"
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.2, ease: EASE }}
          >
            <div className="flex items-center gap-4">
              <div className="text-center">
                <span className="text-lg">{CLASS_STATS[selected].emoji}</span>
                <p
                  className="font-pixel text-[9px] lg:text-[10px] 2xl:text-[12px]"
                  style={{ color: CLASS_STATS[selected].color }}
                >
                  {CLASS_STATS[selected].label}
                </p>
              </div>
              <span className="font-pixel text-[10px] text-dm-gold lg:text-sm xl:text-sm 2xl:text-base">VS</span>
              <div className="text-center">
                <span className="text-lg">{CLASS_STATS[hoveredClass].emoji}</span>
                <p
                  className="font-pixel text-[9px] lg:text-[10px] 2xl:text-[12px]"
                  style={{ color: CLASS_STATS[hoveredClass].color }}
                >
                  {CLASS_STATS[hoveredClass].label}
                </p>
              </div>
            </div>
            <div className="mt-2 flex flex-col gap-1">
              {(['maxHp', 'attack', 'defense', 'speed'] as const).map((stat) => {
                const selVal = CLASS_STATS[selected][stat];
                const hovVal = CLASS_STATS[hoveredClass][stat];
                const labels: Record<string, string> = {
                  maxHp: 'Can',
                  attack: 'Saldırı',
                  defense: 'Savunma',
                  speed: 'Hız',
                };
                return (
                  <div key={stat} className="flex items-center justify-between gap-4">
                    <span
                      className={`font-pixel text-[9px] lg:text-[10px] 2xl:text-[12px] ${
                        selVal > hovVal ? 'text-dm-xp' : selVal < hovVal ? 'text-dm-health' : 'text-zinc-400'
                      }`}
                    >
                      {formatStat(selVal)}
                    </span>
                    <span className="dm-label text-zinc-400">
                      {labels[stat]}
                    </span>
                    <span
                      className={`font-pixel text-[9px] lg:text-[10px] 2xl:text-[12px] ${
                        hovVal > selVal ? 'text-dm-xp' : hovVal < selVal ? 'text-dm-health' : 'text-zinc-400'
                      }`}
                    >
                      {formatStat(hovVal)}
                    </span>
                  </div>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Other players' selections (hidden in solo) */}
      {!isSolo && otherPlayers.length > 0 && (
        <motion.div
          className="z-10 mt-6 flex flex-wrap justify-center gap-3"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.8 }}
        >
          {otherPlayers.map((player) => (
            <div
              key={player.id}
              className="flex items-center gap-2 rounded bg-dm-surface px-3 py-2"
            >
              <span className="font-pixel text-[10px] text-zinc-300 lg:text-[11px] xl:text-[12px] 2xl:text-[14px]">
                {player.name}
              </span>
              {player.class ? (
                <span className="text-sm">
                  {CLASS_STATS[player.class].emoji}
                </span>
              ) : (
                <motion.span
                  className="dm-label text-zinc-400"
                  animate={{ opacity: [0.5, 1, 0.5] }}
                  transition={{ duration: 1.5, repeat: Infinity }}
                >
                  Seçiyor
                </motion.span>
              )}
            </div>
          ))}
        </motion.div>
      )}

      {/* Team composition hint */}
      <AnimatePresence>
        {teamHint && (
          <motion.div
            className="z-10 mt-4 flex items-center gap-2 rounded border px-4 py-2"
            style={{
              borderColor: `${teamHint.color}40`,
              backgroundColor: `${teamHint.color}10`,
            }}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.3, ease: EASE }}
          >
            <span className="text-sm">{teamHint.icon}</span>
            <span className="dm-label" style={{ color: teamHint.color }}>
              {teamHint.text}
            </span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Ready button. On phones the four cards stack ~1400px tall and the
          button sat below all of them (and below the fold on a 768px laptop);
          it now rides along at the bottom of the screen and, on phones, says
          which class it will confirm. */}
      <div className="sticky bottom-0 z-30 mt-4 flex w-[calc(100%+2rem)] flex-col items-center gap-2 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-10 sm:mt-2 sm:pb-6 sm:pt-8">
        <span
          aria-hidden
          className={`pointer-events-none absolute inset-0 -z-10 bg-gradient-to-t from-dm-bg from-60% to-transparent transition-opacity duration-300 motion-reduce:transition-none ${
            readyStuck ? 'opacity-100' : 'opacity-0'
          }`}
        />
        <AnimatePresence>
          {selected && !isReady && (
            <motion.p
              className="dm-label text-zinc-400 sm:hidden"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25, ease: EASE }}
            >
              Seçimin: <span style={{ color: CLASS_STATS[selected].color }}>{CLASS_STATS[selected].label}</span>
            </motion.p>
          )}
        </AnimatePresence>
        <motion.div
          className="relative"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0, scale: selected && !isReady ? 1.04 : 1 }}
          transition={{ type: 'spring', stiffness: 260, damping: 20, delay: selected ? 0 : 0.8 }}
        >
          {/* Breathing glow: an opacity loop on a blurred layer instead of an
              animated box-shadow, which repainted every frame. */}
          {selected && !isReady && (
            <motion.span
              aria-hidden
              className="pointer-events-none absolute -inset-2 rounded-md bg-dm-accent/40 blur-md"
              initial={{ opacity: 0 }}
              animate={{ opacity: [0, 0.8, 0] }}
              transition={{ duration: 1.5, repeat: Infinity }}
            />
          )}
          <PixelButton
            variant="primary"
            onClick={handleReady}
            disabled={!selected || isReady}
          >
            {isReady ? (isSolo ? 'Hazır' : 'Diğerleri Bekleniyor') : selected ? 'Hazırım' : 'Bir Sınıf Seç'}
          </PixelButton>
        </motion.div>
      </div>
      {/* Where the ready bar would sit unstuck; out of view means it is stuck. */}
      <div ref={readyEndRef} aria-hidden className="h-0 w-px" />
    </main>
  );
}
