'use client';

import { useRef } from 'react';
import { motion, useReducedMotion, useScroll, useTransform } from 'framer-motion';
import { HeroScene } from '../HeroScene';
import { PlayPanel, type PlayState } from '../PlayPanel';
import { COUNTS, lowerWord } from '../landing-data';

/**
 * First screen: the room, the promise and the way in.
 *
 * The lit room is the game's own renderer running live; the copy and the play
 * panel sit on the dark side of it. Scrolling away, the room drifts slower than
 * the page and sinks into shadow, so the next part reads as a step further
 * down rather than a new slide. Not wrapped in any reveal: it is the LCP, and
 * its entrance is the intro's curtain (CSS, keyed on html[data-dm-intro]).
 */
export function HeroSection({ play }: { play: PlayState }) {
  const ref = useRef<HTMLElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end start'] });
  const sceneY = useTransform(scrollYProgress, [0, 1], [0, 160]);
  const sceneScale = useTransform(scrollYProgress, [0, 1], [1, 1.06]);
  const shade = useTransform(scrollYProgress, [0, 0.85], [0, 1]);
  const copyY = useTransform(scrollYProgress, [0, 1], [0, -60]);

  return (
    <section id="giris" ref={ref} className="lp-hero" aria-labelledby="hero-title">
      <motion.div className="lp-hero-scene" style={reduce ? undefined : { y: sceneY, scale: sceneScale }}>
        <HeroScene className="lp-hero-canvas" />
      </motion.div>
      <span aria-hidden className="lp-hero-veil" />
      <motion.span aria-hidden className="lp-hero-dusk" style={reduce ? { opacity: 0 } : { opacity: shade }} />

      <motion.div className="lp-wrap lp-hero-inner" style={reduce ? undefined : { y: copyY }}>
        <div className="lp-hero-copy">
          <h1 id="hero-title" className="lp-serif lp-hero-title">
            <span>Arkadaşlarınla</span> <span>Zindana İn</span>
          </h1>
          <p className="lp-hero-lead">
            Tarayıcıda açılan, {COUNTS.players} kişiye kadar co-op zindan oyunu. Oda kur, kodu gönder,{' '}
            {lowerWord(COUNTS.floors)} kat aşağıdaki krala birlikte inin.
          </p>
          <PlayPanel state={play} idPrefix="hero" />
          <p className="lp-hero-note">Kurulum yok, hesap yok. Telefonda da oynanır.</p>
        </div>
      </motion.div>

      <span aria-hidden className="lp-hero-cue"><i /></span>
    </section>
  );
}
