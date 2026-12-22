'use client';

import { useEffect, useLayoutEffect } from 'react';
import { BOSS_LORE, DESCENT_ART, STORY_FLOORS, monsterTokenUrl } from '../landing-data';
import { setScrollLocked } from './SmoothScroll';

/**
 * The way in: a short, quiet first-visit sequence that also covers loading.
 *
 * A single ember catches in the dark, the name settles beside it and a
 * hairline under it fills as the page's heavy assets arrive (the painted boss
 * tokens and floor textures the scroll story shows, plus the fonts). When
 * they are in — or after a hard ceiling, whichever comes first — the dark
 * lifts like a curtain and the hero settles underneath it.
 *
 * It only ever holds the motion back, never the content: the hero and its
 * play panel are already in the server HTML under the curtain, and the
 * curtain is pure CSS, so with JavaScript off it still lifts on its own.
 *
 * Once per browser session, skippable (button, Escape, a click anywhere), and
 * never under reduced motion. An inline script decides before first paint
 * (html[data-dm-intro] = play | skip) so return visits never flash it.
 */

const SEEN_KEY = 'dm-intro-seen';
/** Shortest stay (from navigation start), so the ember has time to read as a moment rather than a flicker. */
const MIN_MS = 1700;
/** Longest stay (from navigation start): slow networks get the page, not a longer wait. */
const MAX_MS = 3200;
/** Matches .lp-intro's lift transition in landing.css. */
const LIFT_MS = 1000;

const PRE_PAINT = `try{var d=document.documentElement,s=sessionStorage.getItem('${SEEN_KEY}')==='1',r=matchMedia('(prefers-reduced-motion: reduce)').matches;d.setAttribute('data-dm-intro',s||r?'skip':'play');if(!s&&!r)sessionStorage.setItem('${SEEN_KEY}','1')}catch(e){}`;

/** What the scroll story needs first: the bosses it reveals and the stone it descends through. */
const PRELOAD: readonly string[] = [
  ...Object.keys(BOSS_LORE).map(monsterTokenUrl),
  ...DESCENT_ART,
];

let played = false;

const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

function preload(src: string): Promise<void> {
  return new Promise((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.src = src;
    const done = () => resolve();
    if (img.decode) img.decode().then(done, done); else { img.onload = done; img.onerror = done; }
  });
}

/** Lifts the curtain; safe to call more than once. */
function lift(): void {
  const html = document.documentElement;
  if (html.dataset.dmIntro !== 'play') return;
  html.dataset.dmIntro = 'out';
  setScrollLocked(false);
  window.setTimeout(() => { html.dataset.dmIntro = 'done'; }, LIFT_MS + 80);
}

/**
 * The sequence lives at module level rather than in the component's effect,
 * so it runs once per page load whatever React does with the component (the
 * dev-mode double mount, a re-render) and tidies up after itself.
 */
function runIntro(): void {
  played = true;
  setScrollLocked(true);
  let loaded = 0;
  const total = PRELOAD.length + 1;
  let ceiling = 0;

  const tick = () => {
    const share = loaded / total;
    const bar = document.querySelector<HTMLElement>('.lp-intro-bar > span');
    const depth = document.querySelector<HTMLElement>('.lp-intro-depth');
    if (bar) bar.style.transform = `scaleX(${0.08 + share * 0.92})`;
    if (depth) depth.textContent = `Zindan hazırlanıyor · %${Math.round(share * 100)}`;
  };
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') finish(); };
  function finish() {
    window.clearTimeout(ceiling);
    window.removeEventListener('keydown', onKey);
    loaded = total;
    tick();
    lift();
  }

  const all = [
    ...PRELOAD.map((src) => preload(src).then(() => { loaded++; tick(); })),
    (document.fonts?.ready ?? Promise.resolve()).then(() => { loaded++; tick(); }),
  ];
  Promise.all(all).then(() => {
    window.setTimeout(finish, Math.max(0, MIN_MS - performance.now()));
  });
  ceiling = window.setTimeout(finish, Math.max(400, MAX_MS - performance.now()));
  window.addEventListener('keydown', onKey);
}

export function Intro() {
  useIsoLayoutEffect(() => {
    const html = document.documentElement;
    if (html.dataset.dmIntro !== 'play') return;
    // A client-side return to "/" after it has played: never again.
    if (played) { html.dataset.dmIntro = 'done'; return; }
    runIntro();
  }, []);

  const skip = lift;

  return (
    <>
      {/* It must run while the server's HTML is parsed; in the browser React only needs the node to exist, and an
          executable type there makes it warn on every client-side visit to "/". */}
      <script type={typeof window === 'undefined' ? 'text/javascript' : 'text/plain'} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: PRE_PAINT }} />
      <div className="lp-intro" aria-hidden onClick={skip}>
        <div className="lp-intro-center">
          <div className="lp-intro-mark">
            <span className="lp-intro-ember" />
            <span className="lp-intro-name">Dungeon Mates</span>
          </div>
          <p className="lp-intro-tag">Arkadaşlarınla {STORY_FLOORS} kat aşağı, kralın tahtına</p>
        </div>
        <div className="lp-intro-load">
          <span className="lp-intro-bar"><span /></span>
          <span className="lp-intro-depth">Zindan hazırlanıyor · %0</span>
        </div>
        <button type="button" className="lp-intro-skip" tabIndex={-1} onClick={skip}>Geç <span>Esc</span></button>
      </div>
    </>
  );
}
