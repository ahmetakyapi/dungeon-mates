'use client';

import { useEffect, useRef, type CSSProperties } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { BOSS_RUSH_FLOORS, DEFAULT_MODE, STORY_FLOORS, floorLabel, floorLore, floorProgress, themeFloorOf } from '../../../shared/types';
import type { GameModeId } from '../../../shared/types';
import { floorHeading } from '@/lib/floor-label';
import { formatCount, formatDuration } from '@/lib/format';
import { Button, KeyHint, Icon } from './ui';
import { DescentFilm, DESCENT_LAND_MS, descentTint } from '@/game/cinema/DescentFilm';
import { actForFloor } from '../../../shared/lore';
import { useCurtain } from './useCurtain';
import { useCoarsePointer } from './useCoarsePointer';

const AUTO_CONTINUE_MS = 5600;
/** [floor-title] The arrival text starts as the camera lands; the name's letters follow one another. */
const LETTER_MS = 38;

type FloorTransitionProps = {
  isVisible: boolean;
  completedFloor: number;
  nextFloor: number;
  /** Decides the rail and the labels: ten floors, the loop's ten in Sonsuz Derinlik, five bosses in Boss Koşusu. */
  mode?: GameModeId;
  monstersKilled?: number;
  timeSpent?: number;
  onContinue: () => void;
  /** [descent-film] The camera lands at the bottom of the well (sound hook). */
  onLand?: () => void;
};

/**
 * Between two floors [descent-film] [floor-title]: the camera falls down a
 * stone well into the next act's light (DescentFilm), lands, and the floor
 * ahead is named — its number in a carved medallion, its name letter by
 * letter, the act under a gold rule, then its line from lore.ts. What was
 * just cleared sits small at the top; the depth gauge on the left (the same
 * ten-floor shaft the landing shows; the loop's ten in Sonsuz Derinlik, the
 * five stages in Boss Koşusu) moves its lantern down one floor.
 */
export function FloorTransition({ isVisible, completedFloor, nextFloor, mode = DEFAULT_MODE, monstersKilled = 0, timeSpent = 0, onContinue, onLand }: FloorTransitionProps) {
  useEffect(() => {
    if (!isVisible) return;
    const timer = setTimeout(onContinue, AUTO_CONTINUE_MS);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onContinue(); }
    };
    window.addEventListener('keydown', onKey);
    return () => { clearTimeout(timer); window.removeEventListener('keydown', onKey); };
  }, [isVisible, onContinue]);
  useCurtain(isVisible);
  const reduced = useReducedMotion() ?? false;
  const touch = useCoarsePointer();

  // floorLore also names the generated floors past 10 (Sonsuz Derinlik).
  const done = floorLore(completedFloor);
  const next = floorLore(nextFloor);
  const railStart = nextFloor - themeFloorOf(nextFloor) + 1;
  const rail = mode === 'bossrush'
    ? BOSS_RUSH_FLOORS
    : Array.from({ length: STORY_FLOORS }, (_, i) => railStart + i);
  const hereIdx = Math.max(0, rail.indexOf(nextFloor));
  const fromIdx = Math.max(0, hereIdx - 1);
  const nextAct = actForFloor(nextFloor);
  const newAct = mode !== 'bossrush' && nextAct.id !== actForFloor(completedFloor).id;
  const tint = descentTint(nextAct.id - 1);
  // The medallion's number: the floor (the depth in Sonsuz Derinlik), the stage in Boss Koşusu.
  const progress = floorProgress(mode, nextFloor);
  const numeral = mode === 'endless' ? nextFloor : progress.step;
  const words = next.name.split(' ');

  // Reveal clock (ms): everything about the floor ahead waits for the landing.
  const land = reduced ? 150 : DESCENT_LAND_MS - 250;
  const nameAt = land + 260;
  const ruleAt = nameAt + (reduced ? 0 : next.name.length * LETTER_MS) + 120;
  const actAt = ruleAt + 260;
  const loreAt = actAt + 380;
  let li = 0;

  return (
    <AnimatePresence>
      {isVisible && (
        <motion.div
          className="gu ft-root fixed inset-0 z-[70] overflow-hidden"
          style={{ background: '#0b0a0c', '--act': tint, '--auto': `${AUTO_CONTINUE_MS}ms` } as CSSProperties}
          data-reduced={reduced ? '' : undefined}
          data-new-act={newAct ? '' : undefined}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.45 } }}
          transition={{ duration: 0.25 }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="floor-transition-title"
        >
          <DescentBackdrop act={nextAct.id - 1} onLand={onLand} />
          <div className="ft-scrim pointer-events-none absolute inset-0" aria-hidden />

          {/* Depth gauge: the lantern goes down one floor as the camera falls. */}
          <ol className="ft-rail" aria-label={`Sıradaki: ${floorLabel(mode, nextFloor)}`} style={{ '--n': rail.length } as CSSProperties}>
            {rail.map((f, i) => (
              <li key={f} data-s={i < hereIdx ? 'done' : i === hereIdx ? 'here' : undefined}>
                <span className="gu-num">{mode === 'bossrush' ? i + 1 : f}</span>
                <i aria-hidden />
              </li>
            ))}
            <motion.span
              className="ft-rail-lantern"
              aria-hidden
              initial={{ y: `calc(${fromIdx} * var(--ft-row))` }}
              animate={{ y: `calc(${hereIdx} * var(--ft-row))` }}
              transition={{ delay: reduced ? 0 : 0.25, duration: reduced ? 0 : 1.2, ease: [0.65, 0, 0.35, 1] }}
            />
          </ol>

          <div className="ft-stage">
            <header className="ft-done">
              <p className="ft-done-head">
                <Icon name="check" size={16} />
                <span>{floorHeading(mode, completedFloor)} {mode === 'bossrush' ? 'Yenildi' : 'Temizlendi'}</span>
                <span className="ft-done-name">{done.name}</span>
              </p>
              <p className="ft-done-stats">
                <span><Icon name="skull" size={16} /><b className="gu-num">{formatCount(monstersKilled)}</b> canavar</span>
                <span><Icon name="clock" size={16} /><b className="gu-num">{formatDuration(timeSpent)}</b></span>
              </p>
              {done.reveal && <p className="ft-reveal">{done.reveal}</p>}
            </header>

            <section className="ft-hero">
              <div className="ft-medal" aria-hidden style={{ '--d': `${land}ms` } as CSSProperties}>
                <span className="ft-medal-runes" />
                <span className="ft-medal-face">
                  <b className="gu-num">{numeral}</b>
                </span>
              </div>
              <div className="ft-titles">
                <h2 id="floor-transition-title" className="ft-name" aria-label={next.name}>
                  {words.map((w, wi) => (
                    <span key={wi} className="ft-word" aria-hidden>
                      {Array.from(w).map((ch, ci) => {
                        const d = nameAt + (li++) * (reduced ? 0 : LETTER_MS);
                        return <span key={ci} className="ft-l" style={{ '--d': `${d}ms` } as CSSProperties}>{ch}</span>;
                      })}
                      {wi < words.length - 1 ? ' ' : null}
                    </span>
                  ))}
                </h2>
                <span className="ft-rule" aria-hidden style={{ '--d': `${ruleAt}ms` } as CSSProperties}><i /><em /><i /></span>
                <p className="ft-act" style={{ '--d': `${actAt}ms` } as CSSProperties}>
                  <span className="ft-act-floor">{floorLabel(mode, nextFloor)}</span>
                  {mode !== 'bossrush' && (
                    <>
                      <span className="ft-act-dot" aria-hidden />
                      <span className="ft-act-name">{nextAct.roman} · {nextAct.name}</span>
                    </>
                  )}
                </p>
              </div>
              {next.lore && <p className="ft-lore" style={{ '--d': `${loreAt}ms` } as CSSProperties}>{next.lore}</p>}
            </section>

            <footer className="ft-go" style={{ '--d': `${loreAt + 200}ms` } as CSSProperties}>
              <Button variant="ember" size="lg" onClick={onContinue}>
                Aşağı İn {!touch && <KeyHint>Enter</KeyHint>}
              </Button>
              <span className="ft-auto">
                <span className="ft-auto-bar" aria-hidden><i /></span>
                <span className="gu-label">Birazdan kendiliğinden devam eder</span>
              </span>
            </footer>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/**
 * The shaft behind the text: the camera falls down a stone well (DescentFilm).
 * Its own rAF only while this overlay is up (a few seconds), like the prologue
 * film: the overlay covers the world, so nothing else is drawn under it.
 */
function DescentBackdrop({ act, onLand }: { act: number; onLand?: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const landRef = useRef(onLand);
  landRef.current = onLand;
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    let film: DescentFilm;
    try { film = new DescentFilm(canvas); } catch { return; }
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const fit = () => film.resize(Math.round(window.innerWidth * dpr), Math.round(window.innerHeight * dpr));
    fit();
    window.addEventListener('resize', fit);
    film.start(act, performance.now());
    let raf = 0;
    const tick = (now: number) => { film.render(now); raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    const landed = window.setTimeout(() => landRef.current?.(), DESCENT_LAND_MS);
    return () => { cancelAnimationFrame(raf); window.clearTimeout(landed); window.removeEventListener('resize', fit); };
  }, [act]);
  return <canvas ref={ref} className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden />;
}
