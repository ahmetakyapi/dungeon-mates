'use client';

import { useRef } from 'react';
import { motion, useScroll, useTransform } from 'framer-motion';
import { useReducedMotionSafe } from '../motion/useReducedMotionSafe';
import { HeroScene } from '../HeroScene';
import { HeroMenu } from '../HeroMenu';
import { PlayPanel, type PlayState } from '../PlayPanel';
import { COUNTS, FLOOR_LORE, lowerWord } from '../landing-data';

/**
 * First screen: the promise, the way in, and a window into the dungeon.
 *
 * Copy and the play panel stand on quiet black on the left; the game's own
 * renderer runs live in a framed, torch-lit window on the right, so no sprite
 * ever walks across a line of text. Under both, the rest of the game as a
 * menu that says what each place is (HeroMenu). Phones stack it: copy and
 * panel first, then a smaller window, then the menu.
 *
 * Scrolling away, the window dims and the block drifts up a little, so the
 * next part reads as a step further down. Not wrapped in any reveal: the
 * title is the LCP, and the entrance is the intro's curtain (CSS, keyed on
 * html[data-dm-intro]).
 */
export function HeroSection({ play }: { play: PlayState }) {
  const ref = useRef<HTMLElement>(null);
  const reduce = useReducedMotionSafe();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end start'] });
  const drift = useTransform(scrollYProgress, [0, 1], [0, -70]);
  const dim = useTransform(scrollYProgress, [0, 0.8], [1, 0.25]);
  const floorOne = FLOOR_LORE[1];

  return (
    <section id="giris" ref={ref} className="lp-hero" aria-labelledby="hero-title">
      <span aria-hidden className="lp-hero-light" />
      <motion.div className="lp-wrap lp-hero-grid" style={reduce ? undefined : { y: drift }}>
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

        <motion.figure className="lp-hero-window" style={reduce ? undefined : { opacity: dim }}>
          <div className="lp-hero-frame">
            <HeroScene framed className="lp-hero-canvas" />
            <span aria-hidden className="lp-hero-vignette" />
          </div>
          <figcaption className="lp-hero-caption">
            <span>1. Kat, {floorOne.name}</span>
            <span>Oyunun kendi çizimiyle, canlı</span>
          </figcaption>
        </motion.figure>

        <HeroMenu className="lp-hero-menu" />
      </motion.div>

      <span aria-hidden className="lp-hero-cue"><i /></span>
    </section>
  );
}
