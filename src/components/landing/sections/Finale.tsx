'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Lines, Reveal } from '../motion/Reveal';
import { PixelFire } from '../motion/PixelFire';
import { PlayPanel, type PlayState } from '../PlayPanel';
import { HeroMenu } from '../HeroMenu';
import { scrollToTarget } from '../motion/SmoothScroll';

/**
 * The bottom of the page is the bottom of the dungeon: the fire the whole
 * story is about, low and quiet, the play panel again above it, and the
 * controls for whichever device the reader is on. Hovering a play action
 * feeds the fire.
 */

type ControlRow = readonly [ReadonlyArray<string>, string];

const KEY_CONTROLS: ReadonlyArray<ControlRow> = [
  [['W', 'A', 'S', 'D'], 'Hareket'], [['Fare'], 'Nişan'], [['Sol Tık'], 'Saldırı'],
  [['Q'], 'Takla'], [['E'], 'Yetenek'], [['C', 'Sağ Tık'], 'İkinci Yetenek'], [['F'], 'Ultimate'], [['R'], 'Etkileşim'],
];

// What a phone actually shows (src/game/input/TouchControls.ts).
const TOUCH_CONTROLS: ReadonlyArray<ControlRow> = [
  [['Ekranın Solu'], 'Hareket'], [['Kılıç'], 'Saldırı'], [['Kılıcı Sürükle'], 'Nişan'],
  [['Takla'], 'Saldırıdan Kaç'], [['Parıltı'], 'Yetenek'], [['2'], 'İkinci Yetenek'], [['Yıldız'], 'Ultimate'],
  [['Anahtar'], 'Etkileşim'],
];

export function Finale({ play }: { play: PlayState }) {
  const [stoke, setStoke] = useState(false);
  const [touch, setTouch] = useState(false);
  useEffect(() => { setTouch(window.matchMedia?.('(pointer: coarse)').matches ?? false); }, []);
  const controls = touch ? TOUCH_CONTROLS : KEY_CONTROLS;

  return (
    <section id="basla" className="lp-finale" aria-labelledby="basla-title">
      <PixelFire className="lp-finale-fire" stoke={stoke} height={0.3} />
      <span aria-hidden className="lp-finale-glow" />
      <div className="lp-wrap">
        <header className="lp-head lp-head--center lp-finale-head">
          <Lines id="basla-title" className="lp-serif lp-h1" text="Ekibini Topla, Aşağıda Buluşalım" />
          <Reveal as="p" className="lp-lead" delay={0.15}>
            Bir oda kur ve kodu gruba at. Kimse yoksa tek başına da inebilirsin.
          </Reveal>
        </header>
        <div className="lp-finale-grid">
          <Reveal className="lp-finale-play" delay={0.2}>
            <PlayPanel state={play} idPrefix="final" onStoke={setStoke} />
          </Reveal>
          <Reveal className="lp-controls" delay={0.25}>
            <h3>{touch ? 'Dokunmatik Kontroller' : 'Kontroller'}</h3>
            <ul>
              {controls.map(([caps, does]) => (
                <li key={does}>
                  <span>{caps.map((c) => <kbd key={c}>{c}</kbd>)}</span>
                  {does}
                </li>
              ))}
            </ul>
            <p>Chrome, Safari ve Edge&apos;de; masaüstü, tablet ve telefonda çalışır.</p>
          </Reveal>
        </div>
        <Reveal className="lp-finale-menu" delay={0.3}>
          <HeroMenu label="Oyun menüsü, sayfa sonu" />
        </Reveal>
      </div>

      <footer className="lp-wrap lp-footer">
        <span className="lp-footer-brand">Dungeon Mates</span>
        <span>Kahramanlar kodla çizilir; canavarlar ve dokular açık lisanslı boyamalardır.</span>
        <span className="lp-footer-links">
          <Link href="/credits">Görsel Künyesi</Link>
          <button type="button" onClick={() => scrollToTarget(0)}>Başa Dön</button>
        </span>
      </footer>
    </section>
  );
}
