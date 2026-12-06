'use client';

import { useRef } from 'react';
import { motion, useTransform, type MotionValue } from 'framer-motion';
import { useReducedMotionSafe } from '../motion/useReducedMotionSafe';
import { useScene } from '../motion/Reveal';
import { COUNTS, lowerWord } from '../landing-data';

/**
 * One sentence, lit as you read it.
 *
 * The block holds still in the middle of the screen while the page scrolls
 * under it, and each word warms from ash to parchment as the reader passes
 * it, so the scroll itself becomes the reading pace. Under reduced motion it
 * is simply a paragraph.
 */

function capital(s: string): string {
  return s.charAt(0).toLocaleUpperCase('tr-TR') + s.slice(1);
}

const TEXT = `Kurulum yok, hesap yok. Bir bağlantı gönderirsin, arkadaşların tarayıcıda açar ve ${lowerWord(COUNTS.players)} kişi aynı zindanda uyanırsınız. ${capital(lowerWord(COUNTS.floors))} kat aşağıda, altı yüz yıldır sönmeyen bir ateşin başında bir kral bekliyor.`;

function Word({ p, i, n, children }: { p: MotionValue<number>; i: number; n: number; children: string }) {
  // Progress starts as the sentence rises into view (see OFFSET), so the
  // first words are already warming while it comes up; the last is lit just
  // before the block lets go.
  const start = 0.04 + (i / n) * 0.74;
  const opacity = useTransform(p, [start, start + 0.07], [0.2, 1]);
  return <motion.span style={{ opacity }}>{children} </motion.span>;
}

/** From the section's top at mid-screen (the sentence half in view) to the end of its hold. */
const OFFSET: ['start 0.5', 'end end'] = ['start 0.5', 'end end'];

export function Manifesto() {
  const ref = useRef<HTMLElement>(null);
  const reduce = useReducedMotionSafe();
  const p = useScene(ref, OFFSET);
  const words = TEXT.split(' ');
  return (
    <section ref={ref} className="lp-manifesto" aria-label="Oyun hakkında">
      <div className="lp-manifesto-stage">
        <p className="lp-wrap lp-serif lp-manifesto-text">
          {reduce
            ? TEXT
            : words.map((w, i) => <Word key={i} p={p} i={i} n={words.length}>{w}</Word>)}
        </p>
      </div>
    </section>
  );
}
