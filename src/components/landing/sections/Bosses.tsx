'use client';

import { useRef, type CSSProperties } from 'react';
import { motion, useTransform, type MotionValue } from 'framer-motion';
import { useReducedMotionSafe } from '../motion/useReducedMotionSafe';
import { Lines, Reveal, useScene, useSettle } from '../motion/Reveal';
import {
  BOSS_LORE, FINAL_BOSS, MINI_BOSS_LORE, STORY_BOSSES, WARDENS, bossLore, floorTheme, monsterTokenUrl, spokenLines,
  word, type MonsterType,
} from '../landing-data';

/**
 * The king, and the ones who keep his floors.
 *
 * First a pinned moment in the dark: the last boss comes up out of shadow as
 * the reader scrolls, his light rising under him, and the lines he says when
 * you reach him appear one at a time beside him. Then, in plain flow, every
 * boss and warden in the game as a quiet gallery of their painted tokens.
 *
 * Names, titles, floors and lines come from shared/lore.ts.
 */

const KING = BOSS_LORE[FINAL_BOSS];
const LINES = spokenLines(FINAL_BOSS);

/** The king's lines take turns across [LINE_A, LINE_B] of the scene; the rest holds them all. */
const LINE_A = 0.2;
const LINE_STEP = Math.min(0.17, 0.6 / Math.max(1, LINES.length));
const LINE_RAMP = LINE_STEP * 0.55;
const WINDOWS: ReadonlyArray<readonly [number, number]> = LINES.map((_, i) => [LINE_A + i * LINE_STEP, LINE_A + i * LINE_STEP + LINE_RAMP] as const);

function Line({ p, i, text }: { p: MotionValue<number>; i: number; text: string }) {
  const a = LINE_A + i * LINE_STEP;
  const opacity = useTransform(p, [a, a + LINE_RAMP], [0, 1]);
  const y = useTransform(p, [a, a + LINE_RAMP], [20, 0]);
  return <motion.p className="lp-king-line lp-serif" style={{ opacity, y }}>{text}</motion.p>;
}

function King() {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotionSafe();
  const p = useScene(ref);
  useSettle(ref, p, WINDOWS);
  // He is already a shape in the dark as the stage arrives, and his title
  // with him: the scene opens on someone, not on black.
  const figOpacity = useTransform(p, [0, 0.18], [0.42, 1]);
  const figScale = useTransform(p, [0, 0.24], [0.92, 1]);
  const figY = useTransform(p, [0, 0.24], [40, 0]);
  const pool = useTransform(p, [0, 0.26], [0.15, 1]);
  const head = useTransform(p, [0, 0.12], [0.35, 1]);
  const headY = useTransform(p, [0, 0.12], [14, 0]);
  const style = { ['--light' as string]: floorTheme(KING.floor).light } as CSSProperties;

  if (reduce) {
    return (
      <div className="lp-wrap lp-king lp-king--static" style={style}>
        <figure className="lp-king-fig">
          <span aria-hidden className="lp-king-pool" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={monsterTokenUrl(FINAL_BOSS)} alt={KING.name} width={520} height={520} loading="lazy" decoding="async" />
        </figure>
        <div className="lp-king-copy">
          <p className="lp-king-floor">Kat {KING.floor} · {floorTheme(KING.floor).name}</p>
          <h2 id="kral-title" className="lp-serif lp-h2">{KING.name}, {KING.title}</h2>
          {LINES.map((l) => <p key={l} className="lp-king-line lp-serif">{l}</p>)}
        </div>
      </div>
    );
  }

  return (
    <div ref={ref} className="lp-pin lp-king-pin">
      <div className="lp-pin-stage lp-king-stage" style={style}>
        <div className="lp-wrap lp-king">
          <motion.figure className="lp-king-fig" style={{ opacity: figOpacity, scale: figScale, y: figY }}>
            <motion.span aria-hidden className="lp-king-pool" style={{ opacity: pool }} />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={monsterTokenUrl(FINAL_BOSS)} alt={KING.name} width={520} height={520} loading="lazy" decoding="async" />
          </motion.figure>
          <div className="lp-king-copy">
            <motion.div style={{ opacity: head, y: headY }}>
              <p className="lp-king-floor">Kat {KING.floor} · {floorTheme(KING.floor).name}</p>
              <h2 id="kral-title" className="lp-serif lp-h2">{KING.name}, {KING.title}</h2>
            </motion.div>
            {LINES.map((l, i) => <Line key={l} p={p} i={i} text={l} />)}
          </div>
        </div>
      </div>
    </div>
  );
}

function Token({ type, floor, title, name, delay }: { type: MonsterType; floor: number; title: string; name: string; delay: number }) {
  return (
    <Reveal as="li" className="lp-keeper" delay={delay} style={{ ['--light' as string]: floorTheme(floor).light } as CSSProperties}>
      <div className="lp-keeper-fig">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={monsterTokenUrl(type)} alt="" width={200} height={200} loading="lazy" decoding="async" />
      </div>
      <p className="lp-keeper-floor">Kat {floor}</p>
      <h4 className="lp-serif">{name}</h4>
      <p className="lp-keeper-title">{title}</p>
    </Reveal>
  );
}

export function Bosses() {
  return (
    <section id="bosslar" className="lp-bosses" aria-labelledby="kral-title">
      <King />
      <div className="lp-section lp-section--tight">
        <div className="lp-wrap">
          <header className="lp-head lp-head--center">
            <Lines className="lp-serif lp-h3" as="h3" text={`${word(STORY_BOSSES.length + WARDENS.length)} Boss Yolunu Kesecek`} />
            <Reveal as="p" className="lp-lead" delay={0.12}>
              Bosslar katlarını her seferinde bekler. Bekçiler ise aradaki katların şampiyon odasında, şansın yaver gitmezse karşına çıkar.
            </Reveal>
          </header>
          <div className="lp-keepers-group">
            <p className="lp-group-label">Bosslar</p>
            <ul className="lp-keepers">
              {STORY_BOSSES.map((t, i) => (
                <Token key={t} type={t} floor={BOSS_LORE[t].floor} name={BOSS_LORE[t].name} title={BOSS_LORE[t].title} delay={i * 0.07} />
              ))}
            </ul>
          </div>
          <div className="lp-keepers-group">
            <p className="lp-group-label">Bekçiler</p>
            <ul className="lp-keepers lp-keepers--minor">
              {WARDENS.map((t, i) => {
                const lore = MINI_BOSS_LORE[t] ?? bossLore(t);
                return lore ? <Token key={t} type={t} floor={lore.floor} name={lore.name} title={lore.title} delay={i * 0.07} /> : null;
              })}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
