'use client';

import { useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { BOSS_RUSH_FLOORS, DEFAULT_MODE, STORY_FLOORS, floorLabel, floorLore, floorTheme, themeFloorOf } from '../../../shared/types';
import type { GameModeId } from '../../../shared/types';
import { floorHeading } from '@/lib/floor-label';
import { ScreenAtmosphere } from '@/components/fx/ScreenAtmosphere';
import { formatCount, formatDuration } from '@/lib/format';
import { Button, KeyHint, Panel, Icon } from './ui';
import { DescentFilm } from '@/game/cinema/DescentFilm';
import { actForFloor } from '../../../shared/lore';

const AUTO_CONTINUE_MS = 5000;

type FloorTransitionProps = {
  isVisible: boolean;
  completedFloor: number;
  nextFloor: number;
  /** Decides the rail and the labels: ten floors, the loop's ten in Sonsuz Derinlik, five bosses in Boss Koşusu. */
  mode?: GameModeId;
  monstersKilled?: number;
  timeSpent?: number;
  onContinue: () => void;
};

/**
 * Between two floors: what was just cleared, then where the stairs lead. The
 * floor rail on the left is the same ten-floor shaft the landing shows (the
 * current loop of ten in Sonsuz Derinlik, the five stages in Boss Koşusu).
 */
export function FloorTransition({ isVisible, completedFloor, nextFloor, mode = DEFAULT_MODE, monstersKilled = 0, timeSpent = 0, onContinue }: FloorTransitionProps) {
  useEffect(() => {
    if (!isVisible) return;
    const timer = setTimeout(onContinue, AUTO_CONTINUE_MS);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onContinue(); }
    };
    window.addEventListener('keydown', onKey);
    return () => { clearTimeout(timer); window.removeEventListener('keydown', onKey); };
  }, [isVisible, onContinue]);

  // floorLore also names the generated floors past 10 (Sonsuz Derinlik).
  const done = floorLore(completedFloor);
  const next = floorLore(nextFloor);
  const railStart = nextFloor - themeFloorOf(nextFloor) + 1;
  const rail = mode === 'bossrush'
    ? BOSS_RUSH_FLOORS
    : Array.from({ length: STORY_FLOORS }, (_, i) => railStart + i);
  const theme = floorTheme(nextFloor);
  // A new act ahead (Yüzey → Derinlikler → Ateşin Kalbi) is named on the panel;
  // its card and narration come when the floor opens (StoryBeats).
  const nextAct = actForFloor(nextFloor);
  const newAct = mode !== 'bossrush' && nextAct.id !== actForFloor(completedFloor).id;

  return (
    <AnimatePresence>
      {isVisible && (
        <motion.div
          className="gu fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto px-4 py-8"
          style={{ background: '#0b0a0c' }}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.3 } }}
          transition={{ duration: 0.3 }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="floor-transition-title"
        >
          <DescentBackdrop act={nextAct.id - 1} />
          <div className="ft-scrim pointer-events-none absolute inset-0" aria-hidden />
          <div className="pointer-events-none absolute inset-0" aria-hidden>
            <ScreenAtmosphere tone="ember" torches={false} density={0.25} />
          </div>

          <div className="relative flex w-full max-w-[820px] items-stretch gap-5 sm:gap-8">
            {/* The shaft: ten floors, the one ahead lit */}
            <ol className="flex flex-none flex-col justify-center gap-1.5" aria-label={`Sıradaki: ${floorLabel(mode, nextFloor)}`}>
              {rail.map((f, i) => (
                <li key={f} className="flex items-center gap-2">
                  <span className="gu-num w-[3ch] text-right text-[13px]" style={{ color: f === nextFloor ? 'var(--gu-torch)' : 'var(--gu-mute)' }}>{mode === 'bossrush' ? i + 1 : f}</span>
                  <span
                    className={f === nextFloor ? 'gu-blink' : undefined}
                    style={{
                      display: 'block', width: f === nextFloor ? 30 : 20, height: 10, borderRadius: 3,
                      background: f < nextFloor ? 'color-mix(in srgb, var(--gu-good) 70%, #141215)' : f === nextFloor ? 'var(--gu-torch)' : '#241f20',
                      boxShadow: f === nextFloor ? '0 0 12px rgba(255, 184, 92, 0.5)' : 'inset 0 0 0 1px rgba(239, 230, 214, 0.08)',
                    }}
                  />
                </li>
              ))}
            </ol>

            <div className="flex min-w-0 flex-1 flex-col gap-4">
              <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }}>
                <p className="flex items-center gap-2 text-[16px] font-semibold text-[color:var(--gu-good)]">
                  <Icon name="check" size={16} />
                  {floorHeading(mode, completedFloor)} {mode === 'bossrush' ? 'Yenildi' : 'Temizlendi'} · {done.name}
                </p>
                <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-[15px] text-[color:var(--gu-dim)]">
                  <span className="flex items-center gap-2"><Icon name="skull" size={16} /><span className="gu-num font-semibold text-[color:var(--gu-parch)]">{formatCount(monstersKilled)}</span> canavar</span>
                  <span className="flex items-center gap-2"><Icon name="clock" size={16} /><span className="gu-num font-semibold text-[color:var(--gu-parch)]">{formatDuration(timeSpent)}</span></span>
                </div>
                {done.reveal && <p className="gu-text mt-2 max-w-[60ch] italic">{done.reveal}</p>}
              </motion.div>

              <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.5, duration: 0.45 }}>
                <Panel size="lg" tone="ember" className="p-4 sm:p-6" style={{ background: `color-mix(in srgb, ${theme.floor} 30%, var(--gu-panel))` }}>
                  {newAct && (
                    <motion.p
                      className="ft-act mb-2 text-[16px] font-semibold"
                      initial={{ opacity: 0, letterSpacing: '0.3em' }}
                      animate={{ opacity: 1, letterSpacing: '0.06em' }}
                      transition={{ delay: 0.9, duration: 1.1 }}
                    >
                      {nextAct.roman} · {nextAct.name}
                    </motion.p>
                  )}
                  <p className="text-[16px] font-semibold text-[color:var(--gu-torch)]">{floorLabel(mode, nextFloor)}</p>
                  <h2 id="floor-transition-title" className="gu-title gu-title--lg mt-1">{next.name}</h2>
                  {next.lore && <p className="gu-lede mt-3 max-w-[58ch] text-[color:var(--gu-parch)]">{next.lore}</p>}
                </Panel>
              </motion.div>

              <div className="flex flex-wrap items-center gap-4">
                <Button variant="ember" size="lg" onClick={onContinue}>
                  Aşağı İn <span className="max-sm:hidden"><KeyHint>Enter</KeyHint></span>
                </Button>
                <span className="gu-label">Birkaç saniye içinde kendiliğinden devam eder.</span>
              </div>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/**
 * The shaft behind the panel: the camera goes down a stone well (DescentFilm).
 * Its own rAF only while this overlay is up (a few seconds), like the prologue
 * film: the overlay covers the world, so nothing else is drawn under it.
 */
function DescentBackdrop({ act }: { act: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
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
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', fit); };
  }, [act]);
  return <canvas ref={ref} className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden />;
}
