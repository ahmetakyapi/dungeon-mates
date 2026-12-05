'use client';

import { useEffect, useRef, useState } from 'react';
import { useMotionValueEvent, useScroll } from 'framer-motion';
import { METERS_PER_FLOOR, STORY_FLOORS } from '../landing-data';
import { scrollToTarget } from './SmoothScroll';

/**
 * A ruler on the right edge that is both the table of contents and the depth
 * gauge of the whole page: one tick per part, the current one longer and
 * named, and under it how far down the reader is, in metres (the page is the
 * dungeon's depth, top to bottom).
 *
 * The active part comes from IntersectionObservers on a line across the
 * middle of the screen, so React only re-renders when the part changes; the
 * metres are written straight into the DOM. Wide screens only, and it steps
 * aside on the first screen and while the descent shows its own gauge.
 */

export type RailStop = { id: string; label: string };

const DEPTH = STORY_FLOORS * METERS_PER_FLOOR;

export function DepthRail({ stops }: { stops: readonly RailStop[] }) {
  const [active, setActive] = useState(stops[0]?.id ?? '');
  const [hidden, setHidden] = useState(true);
  const readout = useRef<HTMLSpanElement>(null);

  const { scrollYProgress } = useScroll();
  const shown = useRef(false);
  const last = useRef(-1);
  useMotionValueEvent(scrollYProgress, 'change', (v) => {
    // Written only while the rail is on screen (wide viewports, outside the
    // hero and the descent), and only when the figure actually changes.
    const m = Math.round(v * DEPTH);
    if (!shown.current || m === last.current || !readout.current) return;
    last.current = m;
    readout.current.textContent = `−${m}`;
  });

  useEffect(() => {
    const ios: IntersectionObserver[] = [];
    for (const s of stops) {
      const el = document.getElementById(s.id);
      if (!el) continue;
      const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) setActive(s.id); }, { rootMargin: '-48% 0px -48% 0px' });
      io.observe(el);
      ios.push(io);
    }
    // Out of the way on the first screen and over the descent's own gauge.
    const quiet = new Set<Element>();
    const wide = window.matchMedia('(min-width: 1360px)');
    const sync = () => {
      const next = wide.matches && quiet.size === 0;
      if (next && !shown.current) last.current = -1;
      shown.current = next;
    };
    const watch = new IntersectionObserver((entries) => {
      for (const e of entries) { if (e.isIntersecting) quiet.add(e.target); else quiet.delete(e.target); }
      setHidden(quiet.size > 0);
      sync();
    }, { rootMargin: '-10% 0px -10% 0px' });
    wide.addEventListener('change', sync);
    for (const sel of ['.lp-hero', '.lp-descent-pin']) document.querySelectorAll(sel).forEach((el) => watch.observe(el));
    ios.push(watch);
    return () => { ios.forEach((io) => io.disconnect()); wide.removeEventListener('change', sync); };
  }, [stops]);

  return (
    <nav className="lp-rail" aria-label="Sayfa haritası" data-hidden={hidden ? 'true' : undefined}>
      <ol>
        {stops.map((s) => (
          <li key={s.id} data-on={s.id === active ? 'true' : undefined}>
            <a
              href={`#${s.id}`} aria-current={s.id === active ? 'true' : undefined}
              onClick={(e) => { e.preventDefault(); scrollToTarget(s.id); }}
            >
              <span className="lp-rail-label">{s.label}</span>
              <i aria-hidden />
            </a>
          </li>
        ))}
      </ol>
      <p className="lp-rail-depth" aria-hidden><span ref={readout}>−0</span> m</p>
    </nav>
  );
}
