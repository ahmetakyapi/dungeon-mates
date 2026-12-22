'use client';

import { Lines, Reveal } from '../motion/Reveal';
import { GAME_MODES, MODE_ART, MODE_ORDER, word } from '../landing-data';

/**
 * The ways to run the dungeon, as a wall of cards: the story run holds a
 * double cell, every other mode one, each lit in its own colour with who
 * waits in it. Names, lines and rules are read from shared/modes.ts; a new
 * mode is a new card (and needs a figure in MODE_ART, or it will not compile).
 */
export function Modes() {
  const n = MODE_ORDER.length;
  return (
    <section id="modlar" className="lp-section lp-modes-sec" aria-labelledby="modlar-title">
      <div className="lp-wrap">
        <header className="lp-head">
          <Lines id="modlar-title" className="lp-serif lp-h2" text={`${word(n)} Mod, ${word(n)} Ayrı İniş`} />
          <Reveal as="p" className="lp-lead" delay={0.15}>
            Aynı zindan, aynı sınıflar, başka kurallar. Modu oda sahibi lobide ya da sınıf seçiminde belirler.
          </Reveal>
        </header>
        <ul className="lp-modes">
          {MODE_ORDER.map((id, i) => {
            const m = GAME_MODES[id];
            const art = MODE_ART[id];
            return (
              <Reveal as="li" key={id} className="lp-mode" delay={(i % 3) * 0.07} style={{ ['--mode' as string]: m.color }}>
                <div className="lp-mode-art" data-n={art.length} aria-hidden>
                  {art.map((src) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img key={src} src={src} alt="" width={200} height={200} loading="lazy" decoding="async" />
                  ))}
                </div>
                <div className="lp-mode-body">
                  <h3 className="lp-serif lp-mode-name">{m.name}</h3>
                  <p>{m.description}</p>
                  <ul>{m.rules.split(' · ').map((r) => <li key={r}>{r}</li>)}</ul>
                </div>
              </Reveal>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
