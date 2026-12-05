'use client';

import { Lines, Near, Reveal } from '../motion/Reveal';
import { Rolling } from '../motion/Rolling';
import { SpriteCanvas } from '../SpriteCanvas';
import { CLASSES, CLASS_STATS, COUNTS, MAX_PLAYERS } from '../landing-data';

/**
 * How a group ends up in the same dungeon — three steps, each with the thing
 * it is about drawn plainly (the code, the link, the party) — and then the
 * game's size in six figures that roll into place.
 */

const PARTY = CLASSES.slice(0, MAX_PLAYERS);

export function Together() {
  return (
    <section id="nasil" className="lp-section lp-together" aria-labelledby="nasil-title">
      <div className="lp-wrap">
        <header className="lp-head lp-head--center">
          <Lines id="nasil-title" className="lp-serif lp-h2" text="Üç Adımda Aynı Zindandasınız" />
          <Reveal as="p" className="lp-lead" delay={0.15}>
            Kimsenin bir şey indirmesi ya da hesap açması gerekmiyor. Bağlantıyı açan oyuna girer.
          </Reveal>
        </header>

        <ol className="lp-steps">
          <Reveal as="li" className="lp-step" delay={0}>
            <div className="lp-step-art" aria-hidden>
              <span className="lp-code">{['Z', '7', 'K', 'Q'].map((c) => <i key={c}>{c}</i>)}</span>
            </div>
            <h3><span className="lp-step-n">1</span>Oda Kur</h3>
            <p>İsmini yaz, Oda Kur&apos;a bas. Sana dört haneli bir oda kodu verilir.</p>
          </Reveal>
          <Reveal as="li" className="lp-step" delay={0.1}>
            <div className="lp-step-art" aria-hidden>
              <span className="lp-link">dungeon-mates<b>/game?room=</b><em>Z7KQ</em></span>
            </div>
            <h3><span className="lp-step-n">2</span>Kodu Gönder</h3>
            <p>Kodu ya da davet bağlantısını gruba at. Bağlantıyı açan, ismini yazıp odaya girer.</p>
          </Reveal>
          <Reveal as="li" className="lp-step" delay={0.2}>
            <Near className="lp-step-art lp-step-art--party" margin="60% 0px" idle>
              {PARTY.map((c) => <SpriteCanvas key={c} kind="player" type={c} color={CLASS_STATS[c].color} scale={1.9} />)}
            </Near>
            <h3><span className="lp-step-n">3</span>Birlikte İnin</h3>
            <p>Herkes sınıfını seçer; iki kişi olunca oyun başlar. Düşen arkadaşını yerden kaldırırsın.</p>
          </Reveal>
        </ol>

        <dl className="lp-facts">
          {([
            ['Oyuncu', `1–${COUNTS.players}`], ['Kat', COUNTS.floors], ['Sınıf', COUNTS.classes],
            ['Canavar', COUNTS.monsters], ['Boss', COUNTS.bosses], ['Mod', COUNTS.modes],
          ] as const).map(([label, value], i) => (
            <Reveal key={label} className="lp-fact" delay={i * 0.06}>
              <dt>{label}</dt>
              <dd className="lp-serif"><Rolling value={value} /></dd>
            </Reveal>
          ))}
        </dl>
      </div>
    </section>
  );
}
