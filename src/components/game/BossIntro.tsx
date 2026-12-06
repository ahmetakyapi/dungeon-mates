'use client';

import { useEffect, useState } from 'react';
import { useCoarsePointer } from './useCoarsePointer';
import { motion } from 'framer-motion';
import { BOSS_LORE, bossLore, MONSTER_STATS, type MonsterType } from '../../../shared/types';
import type { GameModeId } from '../../../shared/types';
import { floorHeading } from '@/lib/floor-label';
import { ScreenAtmosphere } from '@/components/fx/ScreenAtmosphere';
import { Button, KeyHint, Icon, type IconName } from './ui';

const AUTO_COMPLETE_MS = 7000;
const DIALOGUE_INTERVAL_MS = 1400;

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
};

/** Boss entrance card: who this is, what they say, then the fight. */
export function BossIntro({ onComplete, floor, bossType, mode }: BossIntroProps) {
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
  const [lines, setLines] = useState(1);

  useEffect(() => {
    const timer = setTimeout(onComplete, AUTO_COMPLETE_MS);
    return () => clearTimeout(timer);
  }, [onComplete]);

  useEffect(() => {
    const id = setInterval(() => setLines((n) => n + 1), DIALOGUE_INTERVAL_MS);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Capture + stop: this Enter skips the intro and must not open the chat.
      if (e.key === 'Enter') { e.preventDefault(); e.stopImmediatePropagation(); onComplete(); }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onComplete]);

  return (
    <motion.div
      className="gu fixed inset-0 z-[70] flex flex-col items-center justify-center overflow-hidden px-5 py-8 text-center"
      style={{ background: `radial-gradient(ellipse 60% 50% at 50% 42%, color-mix(in srgb, ${style.color} 14%, transparent), transparent 70%), #0b0a0c` }}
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
      <motion.div aria-hidden className="absolute inset-x-0 top-0 h-[11vh] origin-top" style={{ background: '#050406', boxShadow: `0 1px 0 0 color-mix(in srgb, ${style.color} 55%, transparent), 0 8px 30px rgba(0, 0, 0, 0.6)` }} initial={{ scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ duration: 0.35, ease: 'easeOut' }} />
      <motion.div aria-hidden className="absolute inset-x-0 bottom-0 h-[11vh] origin-bottom" style={{ background: '#050406', boxShadow: `0 -1px 0 0 color-mix(in srgb, ${style.color} 55%, transparent), 0 -8px 30px rgba(0, 0, 0, 0.6)` }} initial={{ scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ duration: 0.35, ease: 'easeOut' }} />

      <motion.div
        className="relative flex max-w-[760px] flex-col items-center gap-4"
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.25, duration: 0.45 }}
      >
        {/* The boss's own painted token, lit in its colour. */}
        <span className="relative grid place-items-center" aria-hidden>
          <span className="absolute inset-[-18%] rounded-full" style={{ background: `radial-gradient(circle, color-mix(in srgb, ${style.color} 30%, transparent), transparent 68%)` }} />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={`/art/tokens/mon_${style.monsterId}.webp`}
            alt=""
            className="relative h-[clamp(96px,20vh,200px)] w-auto object-contain drop-shadow-[0_10px_24px_rgba(0,0,0,0.7)]"
            onError={(e) => { e.currentTarget.style.display = 'none'; }}
          />
        </span>
        <p className="flex items-center gap-2 text-[15px] font-semibold text-[color:var(--gu-dim)]"><Icon name={style.icon} size={18} color={style.color} />{floorHeading(mode, floor ?? 10)} · {lore.title}</p>
        <h2 className="gu-title gu-title--xl -mt-1" style={{ color: style.color, textShadow: `0 0 40px color-mix(in srgb, ${style.color} 35%, transparent)` }}>{lore.name}</h2>
        <div className="flex min-h-[5.5em] flex-col items-center gap-1.5">
          {lore.intro.slice(0, lines).map((line) => (
            <p key={line} className="gu-pop max-w-[52ch] font-[family-name:var(--font-serif)] text-[18px] italic leading-snug text-[color:var(--gu-parch)] sm:text-[20px]">{line}</p>
          ))}
        </div>
        <Button variant="ember" size="lg" onClick={(e) => { e.stopPropagation(); onComplete(); }}>
          Savaşa Gir {!touch && <span className="max-sm:hidden"><KeyHint>Enter</KeyHint></span>}
        </Button>
      </motion.div>
    </motion.div>
  );
}
