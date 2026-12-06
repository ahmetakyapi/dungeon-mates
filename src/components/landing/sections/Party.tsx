'use client';

import { useRef } from 'react';
import { motion, useTransform, type MotionValue } from 'framer-motion';
import { useReducedMotionSafe } from '../motion/useReducedMotionSafe';
import { Lines, Near, useScene, useSettle } from '../motion/Reveal';
import { SpriteCanvas } from '../SpriteCanvas';
import { CLASSES, CLASS_ROLES, CLASS_SKILLS, CLASS_STATS, word, type PlayerClass } from '../landing-data';

/**
 * The party, assembling.
 *
 * A pinned stage: the whole line stands faintly in the dark, and as the
 * reader scrolls the heroes step forward one at a time into a pool of light
 * (the first is already lit as the stage arrives), each turned to the viewer, and the caption
 * beside the line tells who just arrived — role, one sentence, the three
 * skills and the passive. The ones already standing fall back a little so the
 * newcomer has the light; when the last one is in, all of them come up
 * together and the caption says why that matters.
 *
 * Everything is read from shared/classes.ts, so a seventh class joins the
 * line on its own. Under reduced motion it is a plain, readable roster.
 */

const N = CLASSES.length;
/** Heroes share [0, SPAN] of the track; the rest is the whole party together. */
const SPAN = 0.8;
const STEP = SPAN / N;
/** The hand-over at the start of each step; the rest of the step holds still. */
const FADE = STEP * 0.36;
const ALL_A = SPAN + 0.02;
const ALL_B = ALL_A + 0.07;
/** Heroes not yet called stand in the dark, faintly: the line is never empty. */
const DIM = 0.2;
/** Heroes already called step back to this. */
const BACK = 0.42;

/**
 * Where hero i's step starts. The first one has already come into the light
 * as the stage arrives (its hand-over happens before the pin), so the scene
 * never opens on an empty frame.
 */
const at = (i: number) => (i === 0 ? -FADE : i * STEP);

/** The hand-overs, for useSettle: a scene at rest is never between two heroes. */
const WINDOWS: ReadonlyArray<readonly [number, number]> = [
  ...CLASSES.slice(1).map((_, k) => [at(k + 1), at(k + 1) + FADE] as const),
  [ALL_A, ALL_B] as const,
];

function Hero({ p, i, cls }: { p: MotionValue<number>; i: number; cls: PlayerClass }) {
  const a = at(i);
  const b = a + FADE;
  const last = i === N - 1;
  const opacity = useTransform(
    p,
    last ? [a, b] : [a, b, at(i + 1), at(i + 1) + FADE, ALL_A, ALL_B],
    last ? [DIM, 1] : [DIM, 1, 1, BACK, BACK, 1],
  );
  const y = useTransform(p, [a, b], [18, 0]);
  const pool = useTransform(p, last ? [a, b] : [a, b, at(i + 1), at(i + 1) + FADE, ALL_A, ALL_B], last ? [0, 1] : [0, 1, 1, 0.25, 0.25, 0.7]);
  const c = CLASS_STATS[cls];
  return (
    <motion.li className="lp-party-hero" style={{ opacity, y, ['--cls' as string]: c.color }}>
      <motion.span aria-hidden className="lp-party-pool" style={{ opacity: pool }} />
      <SpriteCanvas kind="player" type={cls} color={c.color} scale={4} className="lp-party-fig" />
      <span className="lp-party-label">{c.label}</span>
    </motion.li>
  );
}

function Skills({ cls }: { cls: PlayerClass }) {
  const s = CLASS_SKILLS[cls];
  return (
    <ul className="lp-skills">
      <li><kbd>E</kbd>{s.ability.name}</li>
      <li><kbd>C</kbd>{s.secondary.name}</li>
      <li><kbd>F</kbd>{s.ultimate.name}</li>
      <li><kbd className="lp-kbd-wide">Pasif</kbd>{s.passive.name}</li>
    </ul>
  );
}

function Caption({ p, i, cls }: { p: MotionValue<number>; i: number; cls: PlayerClass }) {
  const a = at(i);
  const out = i === N - 1 ? ALL_A : at(i + 1);
  // One caption at a time: this one has gone before the next begins.
  const inputs = [a + FADE * 0.45, a + FADE, out, out + FADE * 0.4];
  const opacity = useTransform(p, inputs, [0, 1, 1, 0]);
  const y = useTransform(p, inputs, [16, 0, 0, -16]);
  const c = CLASS_STATS[cls];
  return (
    <motion.div className="lp-party-cap" style={{ opacity, y, ['--cls' as string]: c.color }}>
      <p className="lp-party-role"><i aria-hidden />{CLASS_ROLES[cls]}</p>
      <h3 className="lp-serif lp-party-name">{c.label}</h3>
      <p className="lp-party-line">{CLASS_SKILLS[cls].tagline}</p>
      <Skills cls={cls} />
    </motion.div>
  );
}

function Summary({ p }: { p: MotionValue<number> }) {
  const opacity = useTransform(p, [ALL_A + (ALL_B - ALL_A) * 0.45, ALL_B], [0, 1]);
  const y = useTransform(p, [ALL_A + (ALL_B - ALL_A) * 0.45, ALL_B], [16, 0]);
  return (
    <motion.div className="lp-party-cap lp-party-cap--all" style={{ opacity, y }}>
      <p className="lp-party-line lp-party-line--big">
        Aynı sınıftan iki kişi de olur, ama birbirini tamamlayan bir ekip daha derine iner.
      </p>
      <p className="lp-party-note">
        Her sınıfın üç aktif yeteneği ve bir pasifi var; seviye atladıkça yetenek dallarından birini seçersin.
      </p>
    </motion.div>
  );
}

const TITLE = `${word(N)} Sınıf, Tek Takım`;

function PartyStatic() {
  return (
    <section id="siniflar" className="lp-section lp-party-static" aria-labelledby="siniflar-title">
      <div className="lp-wrap">
        <header className="lp-head lp-head--center">
          <h2 id="siniflar-title" className="lp-serif lp-h2">{TITLE}</h2>
          <p className="lp-lead">Aynı sınıftan iki kişi de olur, ama birbirini tamamlayan bir ekip daha derine iner.</p>
        </header>
        <ul className="lp-roster">
          {CLASSES.map((cls) => {
            const c = CLASS_STATS[cls];
            return (
              <li key={cls} className="lp-roster-card" style={{ ['--cls' as string]: c.color }}>
                <SpriteCanvas kind="player" type={cls} color={c.color} scale={2.6} className="lp-roster-fig" />
                <p className="lp-party-role"><i aria-hidden />{CLASS_ROLES[cls]}</p>
                <h3 className="lp-serif lp-roster-name">{c.label}</h3>
                <p className="lp-roster-line">{CLASS_SKILLS[cls].tagline}</p>
                <Skills cls={cls} />
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

export function Party() {
  const ref = useRef<HTMLElement>(null);
  const reduce = useReducedMotionSafe();
  const p = useScene(ref);
  useSettle(ref, p, WINDOWS);
  if (reduce) return <PartyStatic />;
  return (
    <section id="siniflar" ref={ref} className="lp-pin lp-party" aria-labelledby="siniflar-title">
      <div className="lp-pin-stage lp-party-stage">
        <div className="lp-wrap lp-party-inner">
          <header className="lp-party-head">
            <Lines id="siniflar-title" className="lp-serif lp-h2" text={TITLE} />
          </header>
          <Near className="lp-party-line-wrap" margin="140% 0px" idle>
            <ol className="lp-party-row" aria-label="Sınıflar">
              {CLASSES.map((cls, i) => <Hero key={cls} p={p} i={i} cls={cls} />)}
            </ol>
          </Near>
          <div className="lp-party-caps">
            {CLASSES.map((cls, i) => <Caption key={cls} p={p} i={i} cls={cls} />)}
            <Summary p={p} />
          </div>
        </div>
      </div>
    </section>
  );
}
