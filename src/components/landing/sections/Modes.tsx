'use client';

import { Lines, Reveal } from '../motion/Reveal';
import { GAME_MODES, MODE_ORDER, word } from '../landing-data';

/**
 * The ways to run the dungeon, as a typographic index: one calm row per mode,
 * the name large, what it is beside it and its rules under that. Read from
 * shared/modes.ts, so a ninth mode is a ninth row.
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
        <ol className="lp-modes">
          {MODE_ORDER.map((id, i) => {
            const m = GAME_MODES[id];
            return (
              <Reveal as="li" key={id} className="lp-mode" delay={Math.min(i, 4) * 0.05} style={{ ['--mode' as string]: m.color }}>
                <span className="lp-mode-n" aria-hidden>{String(i + 1).padStart(2, '0')}</span>
                <h3 className="lp-serif lp-mode-name">{m.name}</h3>
                <div className="lp-mode-body">
                  <p>{m.description}</p>
                  <ul>{m.rules.split(' · ').map((r) => <li key={r}>{r}</li>)}</ul>
                </div>
              </Reveal>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
