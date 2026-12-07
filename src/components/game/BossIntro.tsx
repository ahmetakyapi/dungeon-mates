'use client';

import { useEffect, useState, type CSSProperties } from 'react';
import { useCoarsePointer, skipHint } from './useCoarsePointer';
import { motion } from 'framer-motion';
import { BOSS_LORE, bossLore, isMiniBoss, MONSTER_STATS, type MonsterType } from '../../../shared/types';
import type { GameModeId } from '../../../shared/types';
import { floorHeading } from '@/lib/floor-label';
import { ScreenAtmosphere } from '@/components/fx/ScreenAtmosphere';
import { Button, KeyHint, Icon, type IconName } from './ui';
import { speakScene, stopNarration } from '@/game/audio/narrator';

const AUTO_COMPLETE_MS = 9000;
/** Co-op: the world does not wait, so the card is a short band that never takes input. */
const COMPACT_MS = 4600;
const FIRST_LINE_MS = 1500;
const DIALOGUE_INTERVAL_MS = 1500;

/**
 * Presentation only — colour and icon. Names, titles and dialogue come from
 * shared/lore.ts, which is also what the floor transitions and the boss health
 * bar read from.
 */
const BOSS_STYLE: Record<string, { color: string; icon: IconName; monsterId: string }> = {
  forge: { color: '#ff8a3d', icon: 'hammer', monsterId: 'boss_forge_guardian' },
  mid: { color: '#c9a0ff', icon: 'web', monsterId: 'boss_spider_queen' },
  stone: { color: '#b9c0cf', icon: 'rock', monsterId: 'boss_stone_warden' },
  flame: { color: '#ff7b6b', icon: 'flame', monsterId: 'boss_flame_knight' },
  final: { color: '#ff5a5f', icon: 'crown', monsterId: 'boss_demon' },
};

const FLOOR_TO_BOSS: Record<number, string> = { 3: 'forge', 5: 'mid', 7: 'stone', 8: 'flame', 10: 'final' };

type BossIntroProps = {
  onComplete: () => void;
  floor?: number;
  /** The boss actually in the room. Wins over `floor`: in Sonsuz Derinlik the boss is not tied to the floor. */
  bossType?: string;
  mode?: GameModeId;
  /** Co-op: a short, non-blocking band instead of the full-screen card. */
  compact?: boolean;
};

/** The name, letter by letter (each letter its own span, so the rise can stagger). */
function RevealName({ text, delay }: { text: string; delay: number }) {
  return (
    <span className="st-name" aria-hidden>
      {Array.from(text).map((ch, i) => (
        <span key={i} style={{ '--i': i, '--d': `${delay}ms` } as CSSProperties}>{ch}</span>
      ))}
    </span>
  );
}

/** The boss's own painted token: rises as a black silhouette, then the light finds it. */
function Portrait({ id, color, height, delay }: { id: string; color: string; height: string; delay: number }) {
  const src = `/art/tokens/mon_${id}.webp`;
  return (
    <span className="st-portrait" style={{ '--h': height, '--boss': color, '--d': `${delay}ms` } as CSSProperties} aria-hidden>
      <span className="st-portrait-glow" />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="" className="st-portrait-body relative drop-shadow-[0_10px_24px_rgba(0,0,0,0.7)]" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="" className="st-portrait-body st-portrait-shadow relative" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
    </span>
  );
}

/** Boss entrance: who this is, what they say, then the fight. */
export function BossIntro({ onComplete, floor, bossType, mode, compact = false }: BossIntroProps) {
  const touch = useCoarsePointer();
  const byType = bossType ? Object.keys(BOSS_STYLE).find((k) => BOSS_STYLE[k].monsterId === bossType) : undefined;
  const bossKey = byType ?? FLOOR_TO_BOSS[floor ?? 10] ?? 'final';
  // A Bekçi promoted to a boss room (Boss Koşusu, Sonsuz Derinlik) has no
  // hand-picked style: its colour comes from its stats, its words from the lore.
  const extraLore = !byType && bossType ? bossLore(bossType) : undefined;
  const style = extraLore && bossType && bossType in MONSTER_STATS
    ? { ...BOSS_STYLE[bossKey], color: MONSTER_STATS[bossType as MonsterType].color, monsterId: bossType }
    : BOSS_STYLE[bossKey];
  const lore = extraLore ?? BOSS_LORE[style.monsterId];
  const role = isMiniBoss(style.monsterId as MonsterType) ? 'Bekçi' : style.monsterId === 'boss_demon' ? 'Son Boss' : 'Kat Boss\'u';
  const [lines, setLines] = useState(0);

  useEffect(() => {
    const timer = setTimeout(onComplete, compact ? COMPACT_MS : AUTO_COMPLETE_MS);
    return () => clearTimeout(timer);
  }, [onComplete, compact]);

  // Voice: the full intro reads every line (scene by the narrator, the quote in
  // the boss's voice) and stops when skipped; the co-op band says only the quote.
  useEffect(() => {
    if (compact) { speakScene(lore.intro[lore.intro.length - 1] ?? '', 'boss', true); return; }
    speakScene(lore.intro.join(' '), 'boss', true);
    return () => stopNarration();
  }, [compact, lore.intro]);

  useEffect(() => {
    if (compact) return;
    // Reduced motion: every line at once, nothing ticks in.
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { setLines(lore.intro.length); return; }
    let id = 0;
    const first = window.setTimeout(() => {
      setLines(1);
      id = window.setInterval(() => setLines((n) => n + 1), DIALOGUE_INTERVAL_MS);
    }, FIRST_LINE_MS);
    return () => { window.clearTimeout(first); window.clearInterval(id); };
  }, [compact, lore.intro.length]);

  useEffect(() => {
    // Co-op band takes no keys: Space is the dodge, Enter the chat.
    if (compact) return;
    const onKey = (e: KeyboardEvent) => {
      // Capture + stop: this Enter skips the intro and must not open the chat;
      // this Esc must not also open the pause menu.
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); onComplete(); }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onComplete, compact]);

  if (compact) {
    // The boss's own last intro line: the quote, not the stage direction.
    const quote = lore.intro[lore.intro.length - 1];
    return (
      <div className="st-banner" role="status" aria-live="polite" aria-label={`${lore.name}, ${lore.title}`} style={{ '--boss': style.color, '--out': `${COMPACT_MS - 600}ms` } as CSSProperties}>
        <div className="st-banner-card">
          <div className="flex items-center gap-3">
            <Portrait id={style.monsterId} color={style.color} height="clamp(44px, 9vh, 72px)" delay={0} />
            <div className="flex flex-col items-start text-left">
              <span className="st-kicker flex items-center gap-1.5"><Icon name={style.icon} size={14} color={style.color} />{role} · {lore.title}</span>
              <span className="gu-title text-[clamp(22px,3vw,30px)] leading-tight" style={{ color: style.color }}><RevealName text={lore.name} delay={150} /></span>
            </div>
          </div>
          <p className="st-line st-fade st-hide-short text-[15px]" style={{ '--d': '700ms' } as CSSProperties}>{quote}</p>
        </div>
      </div>
    );
  }

  return (
    <motion.div
      className="gu fixed inset-0 z-[70] flex flex-col items-center justify-center overflow-hidden px-5 py-8 text-center"
      style={{ background: `radial-gradient(ellipse 60% 50% at 50% 42%, color-mix(in srgb, ${style.color} 14%, transparent), transparent 70%), #0b0a0c`, '--boss': style.color } as CSSProperties}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.3 } }}
      transition={{ duration: 0.3 }}
      role="dialog"
      aria-modal="true"
      aria-label={`${lore.name}, ${lore.title}`}
      onClick={onComplete}
    >
      <div className="pointer-events-none absolute inset-0" aria-hidden>
        <ScreenAtmosphere tone="ash" torches={false} density={0.6} />
      </div>
      {/* Two bars close in from top and bottom, like a letterbox. */}
      <motion.div aria-hidden className="absolute inset-x-0 top-0 h-[10vh] origin-top" style={{ background: '#050406', boxShadow: `0 1px 0 0 color-mix(in srgb, ${style.color} 55%, transparent), 0 8px 30px rgba(0, 0, 0, 0.6)` }} initial={{ scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ duration: 0.35, ease: 'easeOut' }} />
      <motion.div aria-hidden className="absolute inset-x-0 bottom-0 h-[10vh] origin-bottom" style={{ background: '#050406', boxShadow: `0 -1px 0 0 color-mix(in srgb, ${style.color} 55%, transparent), 0 -8px 30px rgba(0, 0, 0, 0.6)` }} initial={{ scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ duration: 0.35, ease: 'easeOut' }} />

      <div className="st-intro relative flex max-w-[780px] flex-col items-center gap-3 sm:gap-4">
        <div className="st-intro-art flex flex-col items-center gap-1">
          <Portrait id={style.monsterId} color={style.color} height="clamp(92px, 24vh, 230px)" delay={250} />
          <span className="st-floorline st-rule" style={{ '--d': '700ms' } as CSSProperties} aria-hidden />
        </div>
        <div className="st-intro-text flex flex-col items-center gap-3 sm:gap-4">
          <p className="st-rise flex items-center gap-2 text-[15px] font-semibold text-[color:var(--gu-dim)]" style={{ '--d': '900ms' } as CSSProperties}>
            <Icon name={style.icon} size={18} color={style.color} />{floorHeading(mode, floor ?? 10)} · {role}
          </p>
          <h2 className="st-intro-name gu-title gu-title--xl -mt-1" style={{ color: style.color, textShadow: `0 0 40px color-mix(in srgb, ${style.color} 35%, transparent)` }}>
            <RevealName text={lore.name} delay={1000} />
            <span className="sr-only">{lore.name}</span>
          </h2>
          <p className="st-rise st-serif -mt-1 text-[17px] italic text-[color:var(--gu-gold)] sm:text-[19px]" style={{ '--d': '1350ms' } as CSSProperties}>{lore.title}</p>
          <div className="st-intro-lines flex min-h-[4.5em] flex-col items-center gap-1.5">
            {lore.intro.slice(0, lines).map((line) => (
              <p key={line} className="gu-pop max-w-[52ch] font-[family-name:var(--font-serif)] text-[17px] italic leading-snug text-[color:var(--gu-parch)] sm:text-[19px]">{line}</p>
            ))}
          </div>
          <div className="st-fade flex flex-col items-center gap-2" style={{ '--d': '1600ms' } as CSSProperties}>
            <Button variant="ember" size="lg" onClick={(e) => { e.stopPropagation(); onComplete(); }}>
              Savaşa Gir {!touch && <span className="max-sm:hidden"><KeyHint>Enter</KeyHint></span>}
            </Button>
            <span className="gu-label">{skipHint(touch)}</span>
          </div>
        </div>
      </div>
    </motion.div>
  );
}
