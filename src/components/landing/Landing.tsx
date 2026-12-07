'use client';

/*
 * Landing page — "Derinlik".
 *
 * A calm descent. One idea per screen, large quiet type, the game's art shown
 * the way a product is photographed (alone, in its own light, on deep black),
 * and one accent: the ember of the fire waiting at the bottom. Scrolling is
 * going down: the page is measured in metres, the light changes temperature
 * act by act, and the bottom of the page is the bottom of the dungeon.
 *
 *   hero        the live room, the promise, and the play panel
 *   manifesto   one sentence, lit word by word as it is read
 *   nasil       how a group ends up in the same dungeon, and the game in figures
 *   siniflar    (pinned) the party steps out of the dark one hero at a time
 *   dovus       the one rule of the fights, shown on the game's own renderer
 *   katlar      (pinned) ten floors, three acts: the descent
 *   bosslar     (pinned) the king comes up out of the dark; then every boss
 *   yaratiklar  every creature, as a quiet gallery of painted tokens
 *   tilsimlar   the three-card offer, fanned; sets and evolutions
 *   modlar      the ways to run it, as a typographic index
 *   ilerleme    today's challenges and the relics, with the reader's own data
 *   basla       the play panel again, over the fire
 *
 * Content is read from shared/ (landing-data.ts) so the page follows the game.
 * Motion: motion/Reveal.tsx. Styles: src/styles/landing.css (.lp scope).
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion, useMotionValueEvent, useScroll } from 'framer-motion';
import { MetaProgression } from '@/components/game/MetaProgression';
import { BrandMark } from '@/components/brand/BrandMark';
import { EASE } from './motion/Reveal';
import { SmoothScroll, scrollToTarget, setScrollLocked } from './motion/SmoothScroll';
import { Intro } from './motion/Intro';
import { DepthRail, type RailStop } from './motion/DepthRail';
import { usePlayState } from './PlayPanel';
import { HeroSection } from './sections/HeroSection';
import { Manifesto } from './sections/Manifesto';
import { Together } from './sections/Together';
import { Party } from './sections/Party';
import { Combat } from './sections/Combat';
import { Descent } from './sections/Descent';
import { Bosses } from './sections/Bosses';
import { Bestiary } from './sections/Bestiary';
import { Build } from './sections/Build';
import { Modes } from './sections/Modes';
import { Progress } from './sections/Progress';
import { Finale } from './sections/Finale';
import { wakeServer } from '@/lib/server-wake';
import '../../styles/landing.css';

const NAV: ReadonlyArray<readonly [id: string, label: string]> = [
  ['siniflar', 'Sınıflar'], ['katlar', 'Katlar'], ['bosslar', 'Bosslar'], ['tilsimlar', 'Tılsımlar'], ['modlar', 'Modlar'],
];

const RAIL: readonly RailStop[] = [
  { id: 'giris', label: 'Giriş' },
  { id: 'nasil', label: 'Nasıl Oynanır' },
  { id: 'siniflar', label: 'Sınıflar' },
  { id: 'dovus', label: 'Dövüş' },
  { id: 'katlar', label: 'Katlar' },
  { id: 'bosslar', label: 'Bosslar' },
  { id: 'yaratiklar', label: 'Yaratıklar' },
  { id: 'tilsimlar', label: 'Tılsımlar' },
  { id: 'modlar', label: 'Modlar' },
  { id: 'ilerleme', label: 'İlerleme' },
  { id: 'basla', label: 'Başla' },
];

export function Landing() {
  const play = usePlayState();
  const [metaOpen, setMetaOpen] = useState(false);
  const [metaVersion, setMetaVersion] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [solid, setSolid] = useState(false);
  const [tucked, setTucked] = useState(false);
  const lastY = useRef(0);

  // The bar tucks away while reading downward and comes back on the way up.
  // State only flips on a change of direction, never per scroll tick.
  const { scrollY } = useScroll();
  useMotionValueEvent(scrollY, 'change', (y) => {
    const dy = y - lastY.current;
    if (Math.abs(dy) < 6) return;
    lastY.current = y;
    const next = dy > 0 && y > 480;
    setTucked((t) => (t === next ? t : next));
  });

  // The game server sleeps when idle and takes ~30 s to wake: start it now,
  // so it is usually up by the time the name is typed and Play pressed.
  useEffect(() => { wakeServer(); }, []);

  // The bar's backdrop: one sentinel at the top flips it.
  useEffect(() => {
    const el = document.getElementById('top-sentinel');
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setSolid(!e.isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    setScrollLocked(true);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenuOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => { setScrollLocked(false); window.removeEventListener('keydown', onKey); };
  }, [menuOpen]);

  const go = useCallback((id: string) => { setMenuOpen(false); scrollToTarget(id); }, []);
  const goPlay = useCallback(() => {
    setMenuOpen(false);
    scrollToTarget(0);
    document.getElementById('hero-name')?.focus({ preventScroll: true });
  }, []);
  const closeMeta = useCallback(() => { setMetaOpen(false); setMetaVersion((v) => v + 1); }, []);

  return (
    <MotionConfig reducedMotion="user">
      <div className="lp">
        <Intro />
        <SmoothScroll />
        <span id="top-sentinel" aria-hidden className="lp-sentinel" />

        <header className="lp-nav" data-solid={solid || menuOpen ? 'true' : undefined} data-tucked={tucked && !menuOpen ? 'true' : undefined}>
          <a href="#top" className="lp-logo" onClick={(e) => { e.preventDefault(); setMenuOpen(false); scrollToTarget(0); }}>
            <span className="lp-logo-badge" aria-hidden><BrandMark size={26} className="lp-logo-mark" /></span>
            <span className="lp-logo-word">Dungeon Mates</span>
          </a>
          <nav className="lp-navlinks" aria-label="Sayfa bölümleri">
            {NAV.map(([id, label]) => (
              <a key={id} href={`#${id}`} onClick={(e) => { e.preventDefault(); go(id); }}>{label}</a>
            ))}
          </nav>
          <button type="button" className="lp-btn lp-btn--ember lp-btn--sm lp-nav-play" onClick={goPlay}>Oyna</button>
          <button
            type="button" className="lp-burger"
            aria-label={menuOpen ? 'Menüyü kapat' : 'Menüyü aç'} aria-expanded={menuOpen} aria-controls="lp-menu"
            onClick={() => setMenuOpen((o) => !o)} data-open={menuOpen ? 'true' : undefined}
          >
            <span /><span />
          </button>
        </header>

        <AnimatePresence>
          {menuOpen && (
            <motion.div
              id="lp-menu" className="lp-menu"
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              transition={{ duration: 0.28, ease: EASE }}
            >
              <nav aria-label="Sayfa bölümleri">
                {NAV.map(([id, label], i) => (
                  <motion.a
                    key={id} href={`#${id}`} className="lp-serif"
                    initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.48, ease: EASE, delay: 0.04 + i * 0.04 }}
                    onClick={(e) => { e.preventDefault(); go(id); }}
                  >
                    {label}
                  </motion.a>
                ))}
              </nav>
              <button type="button" className="lp-btn lp-btn--ember lp-btn--block" onClick={goPlay}>Oyna</button>
            </motion.div>
          )}
        </AnimatePresence>

        <DepthRail stops={RAIL} />

        <main id="top">
          <HeroSection play={play} />
          <Manifesto />
          <Together />
          <Party />
          <Combat />
          <Descent />
          <Bosses />
          <Bestiary />
          <Build />
          <Modes />
          <Progress onOpenRelics={() => setMetaOpen(true)} metaVersion={metaVersion} />
          <Finale play={play} />
        </main>

        <MetaProgression open={metaOpen} onClose={closeMeta} />
      </div>
    </MotionConfig>
  );
}
