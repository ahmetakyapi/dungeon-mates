'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useCoarsePointer } from './useCoarsePointer';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { Button } from './ui';
import { PrologueFilm } from '@/game/cinema/PrologueFilm';
import { speak, stopNarration } from '@/game/audio/narrator';
import { PROLOGUE_SCENES, PROLOGUE_TITLE, type PrologueSceneId } from '../../../shared/types';

/**
 * The prologue as a short film: six full-screen shots drawn by PrologueFilm
 * (layered, slow camera push, light and fire), a title card over the first,
 * the place / time as a chyron and the lines as film subtitles in the lower
 * letterbox. Lines are spoken in Turkish where the device can (narrator.ts);
 * a line then stays until it has been said. Words: shared/lore.ts.
 *
 * Click / Space: next shot (last shot: every line, then in). Esc / button: skip.
 */

const EASE = [0.22, 1, 0.36, 1] as const;

type PrologueCinematicProps = {
  onComplete: () => void;
};

type Scene = PrologueSceneId;

const SCENE_ORDER: Scene[] = ['darkness', 'king', 'ritual', 'catastrophe', 'corruption', 'present'];

/** Line timing per shot (ms): before the first line, between lines, after the last. */
const TIMING: Record<Scene, { first: number; rest: number; tail: number }> = {
  darkness: { first: 3600, rest: 2600, tail: 2400 },
  king: { first: 1600, rest: 2800, tail: 2200 },
  ritual: { first: 1400, rest: 2600, tail: 2200 },
  catastrophe: { first: 900, rest: 2200, tail: 2000 },
  corruption: { first: 1500, rest: 2600, tail: 2200 },
  present: { first: 1200, rest: 2300, tail: 0 },
};
/** Title card over the first shot (ms). */
const TITLE_MS = { in: 300, out: 3300 } as const;
/** Fade to black between shots (ms). */
const CUT_MS = 650;
const AUTO_SKIP_MS = 120000;

function estimateMs(scene: Scene): number {
  const n = PROLOGUE_SCENES[scene].lines.length;
  const t = TIMING[scene];
  return t.first + Math.max(0, n - 1) * t.rest + (t.tail || 1500);
}

export function PrologueCinematic({ onComplete }: PrologueCinematicProps) {
  const touch = useCoarsePointer();
  const reduced = useReducedMotion() ?? false;
  const [scene, setScene] = useState<Scene>('darkness');
  const [visibleLines, setVisibleLines] = useState(0);
  const [showPrompt, setShowPrompt] = useState(false);
  const [fading, setFading] = useState(false);
  const [showTitle, setShowTitle] = useState(true);
  const skippedRef = useRef(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const filmRef = useRef<PrologueFilm | null>(null);
  const timers = useRef<number[]>([]);
  /** Index of the last line whose speech has ended (or that was not spoken). */
  const spokenRef = useRef(-1);
  const [spoken, setSpoken] = useState(-1);

  const clearTimers = () => { for (const t of timers.current) window.clearTimeout(t); timers.current = []; };
  const later = (fn: () => void, ms: number) => { timers.current.push(window.setTimeout(fn, ms)); };

  const handleSkip = useCallback(() => {
    if (skippedRef.current) return;
    skippedRef.current = true;
    clearTimers();
    stopNarration();
    onComplete();
  }, [onComplete]);

  const goTo = useCallback((next: Scene) => {
    clearTimers();
    stopNarration();
    setFading(true);
    later(() => {
      spokenRef.current = -1;
      setSpoken(-1);
      setVisibleLines(0);
      setShowTitle(false);
      setScene(next);
      setFading(false);
    }, CUT_MS);
  }, []);

  const nextScene = useCallback(() => {
    if (skippedRef.current) return;
    const idx = SCENE_ORDER.indexOf(scene);
    if (idx >= SCENE_ORDER.length - 1) {
      const lines = PROLOGUE_SCENES[scene].lines;
      if (visibleLines < lines.length || !showPrompt) {
        stopNarration();
        spokenRef.current = lines.length - 1;
        setSpoken(lines.length - 1);
        setVisibleLines(lines.length);
        setShowPrompt(true);
        return;
      }
      handleSkip();
      return;
    }
    goTo(SCENE_ORDER[idx + 1]);
  }, [scene, visibleLines, showPrompt, handleSkip, goTo]);

  // Keys: Enter / Space next, Esc skip (capture: the chat and pause menu must not see them).
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopImmediatePropagation();
        nextScene();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        handleSkip();
      }
    };
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [handleSkip, nextScene]);

  // Safety net: the film never holds the game forever.
  useEffect(() => {
    const t = window.setTimeout(handleSkip, AUTO_SKIP_MS);
    return () => window.clearTimeout(t);
  }, [handleSkip]);

  // Title card over the first shot.
  useEffect(() => {
    const t = window.setTimeout(() => setShowTitle(false), TITLE_MS.out);
    return () => window.clearTimeout(t);
  }, []);

  // Line reveal: the next line waits for its delay and for the previous line's speech.
  useEffect(() => {
    const lines = PROLOGUE_SCENES[scene].lines;
    const t = TIMING[scene];
    if (visibleLines < lines.length) {
      if (visibleLines > 0 && spoken < visibleLines - 1) return; // still speaking
      const id = window.setTimeout(() => {
        const i = visibleLines;
        setVisibleLines(i + 1);
        const said = speak(lines[i], PROLOGUE_SCENES[scene].speaker, false, () => {
          if (spokenRef.current < i) { spokenRef.current = i; setSpoken(i); }
        });
        if (!said) { spokenRef.current = i; setSpoken(i); }
      }, visibleLines === 0 ? t.first : t.rest);
      return () => window.clearTimeout(id);
    }
    // Every line is up and said: the next shot (or the way in).
    if (spoken < lines.length - 1) return;
    if (scene === 'present') {
      const id = window.setTimeout(() => setShowPrompt(true), 500);
      return () => window.clearTimeout(id);
    }
    const id = window.setTimeout(() => {
      const idx = SCENE_ORDER.indexOf(scene);
      if (idx < SCENE_ORDER.length - 1) goTo(SCENE_ORDER[idx + 1]);
    }, t.tail);
    return () => window.clearTimeout(id);
  }, [scene, visibleLines, spoken, goTo]);

  // The film itself: one canvas, its own frames while the prologue is up
  // (the game world does not draw behind this opaque overlay).
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let film: PrologueFilm;
    try { film = new PrologueFilm(canvas); } catch { return; }
    filmRef.current = film;
    const fit = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      film.resize(Math.round(canvas.clientWidth * dpr), Math.round(canvas.clientHeight * dpr));
    };
    fit();
    window.addEventListener('resize', fit);
    film.setShot('darkness', performance.now());
    let raf = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (document.hidden) return;
      film.render(now);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', fit);
      filmRef.current = null;
    };
  }, []);

  useEffect(() => { filmRef.current?.setShot(scene, performance.now()); }, [scene]);
  useEffect(() => { filmRef.current?.setBeat(visibleLines, performance.now()); }, [visibleLines]);

  useEffect(() => () => { clearTimers(); stopNarration(); }, []);

  const def = PROLOGUE_SCENES[scene];
  const lines = def.lines;
  const isNarration = def.speaker === 'narration';
  // Film subtitles: the newest line, with the one before it dimmed above.
  const cur = visibleLines - 1;

  return (
    <motion.div
      className="gu pro-film fixed inset-0 z-[96] overflow-hidden bg-black"
      initial={{ opacity: 1 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.5 } }}
      onClick={nextScene}
    >
      <canvas ref={canvasRef} aria-hidden className="pro-canvas" />
      <div className="pro-vignette" aria-hidden />

      {/* Letterbox */}
      <div className="pro-bar pro-bar-top" aria-hidden />
      <div className="pro-bar pro-bar-bottom" aria-hidden />

      {/* Title card */}
      <AnimatePresence>
        {showTitle && (
          <motion.div
            key="title"
            className="pro-title"
            initial={{ opacity: 0, scale: reduced ? 1 : 1.04, filter: reduced ? 'none' : 'blur(6px)' }}
            animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
            exit={{ opacity: 0, transition: { duration: 0.9 } }}
            transition={{ duration: 1.4, delay: TITLE_MS.in / 1000, ease: EASE }}
          >
            <span className="pro-title-name">{PROLOGUE_TITLE.title}</span>
            <span className="pro-title-rule" aria-hidden />
            <span className="pro-title-sub">{PROLOGUE_TITLE.subtitle}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Chyron: place / time */}
      <AnimatePresence mode="wait">
        {!showTitle && (
          <motion.p
            key={`label-${scene}`}
            className="pro-chyron"
            initial={{ opacity: 0, x: reduced ? 0 : -10 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.8, delay: 0.3, ease: EASE }}
          >
            {def.label}
          </motion.p>
        )}
      </AnimatePresence>

      {/* Subtitles */}
      <div className="pro-subs" aria-live="polite">
        {cur >= 1 && !(showPrompt && scene === 'present') && (
          <p key={`${scene}-${cur - 1}`} className="pro-sub pro-sub-prev">
            {isNarration ? lines[cur - 1] : `\u201C${lines[cur - 1]}\u201D`}
          </p>
        )}
        {cur >= 0 && (
          <motion.p
            key={`${scene}-${cur}`}
            className="pro-sub"
            data-speaker={def.speaker}
            data-scene={scene}
            data-last={scene === 'present' && cur === lines.length - 1 ? '' : undefined}
            initial={{ opacity: 0, y: reduced ? 0 : 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, ease: EASE }}
          >
            {isNarration ? lines[cur] : `\u201C${lines[cur]}\u201D`}
          </motion.p>
        )}
        <AnimatePresence>
          {showPrompt && scene === 'present' && (
            <motion.div
              className="pro-go"
              initial={{ y: 14, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ duration: 0.5, ease: EASE }}
            >
              <Button variant="ember" size="lg" onClick={(e) => { e.stopPropagation(); handleSkip(); }}>
                Zephara&apos;ya İn
              </Button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <p className="pro-hint">{touch ? 'Dokun ve sonraki sahneye geç' : 'Boşluk ya da tıkla ve sonraki sahneye geç'}</p>

      {/* Film controls: scene strip in the lower letterbox, skip in the upper one. */}
      <div className="pro-strip" aria-hidden>
        {SCENE_ORDER.map((sc, i) => (
          <span
            key={sc}
            data-s={i < SCENE_ORDER.indexOf(scene) ? 'done' : sc === scene ? 'here' : undefined}
            style={sc === scene ? { ['--d' as string]: `${estimateMs(sc)}ms` } : undefined}
          />
        ))}
      </div>
      <button type="button" className="pro-skip" onClick={(e) => { e.stopPropagation(); handleSkip(); }}>
        Filmi Geç {!touch && <span className="pro-skip-key">Esc</span>}
      </button>

      {/* Cut to black between shots */}
      <motion.div
        className="pointer-events-none absolute inset-0 z-40 bg-black"
        initial={{ opacity: 1 }}
        animate={{ opacity: fading ? 1 : 0 }}
        transition={{ duration: fading ? CUT_MS / 1000 : 1.1, ease: EASE }}
      />
    </motion.div>
  );
}
