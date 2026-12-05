'use client';

import { useCallback, useState } from 'react';
import { ATTACK_PROFILES } from '../../../../shared/types';
import { MS_PER_TICK } from '../scene/kit';
import { Lines, Near, Reveal } from '../motion/Reveal';
import { TelegraphScene, type PhaseEvent, type ScenePhase } from '../TelegraphScene';

/**
 * The one rule of the fights, shown rather than told.
 *
 * A dark knight winds up, swings and recovers on a loop in the game's own
 * renderer, slowed so the eye can follow, framed like a product shot. Under it
 * the attack is a single timeline whose three segments keep the attack's real
 * proportions and light up in step with the scene.
 */

/** The real active frame is a fifth of a second; only the clock is stretched. */
const SLOWDOWN = 4;
const MONSTER = 'dark_knight' as const;
const PROFILE = ATTACK_PROFILES[MONSTER];

const sec = (ticks: number) => (ticks * MS_PER_TICK / 1000).toLocaleString('tr-TR', { maximumFractionDigits: 2 });

const PHASES: ReadonlyArray<{ key: ScenePhase; label: string; ticks: number; note: string }> = [
  { key: 'windup', label: 'Hazırlık', ticks: PROFILE.windupTicks, note: 'Vuracağı alan zeminde kırmızıyla dolar. Çıkmak için vaktin var.' },
  { key: 'active', label: 'Vuruş', ticks: PROFILE.activeTicks, note: 'Hasar tam bu anda, nerede durduğuna göre hesaplanır.' },
  { key: 'recovery', label: 'Toparlanma', ticks: PROFILE.recoveryTicks, note: 'Düşman açıkta kalır. Vurma sırası sende.' },
];

export function Combat() {
  const [phase, setPhase] = useState<{ phase: ScenePhase; durationMs: number; seq: number }>({ phase: 'idle', durationMs: 0, seq: 0 });
  const onPhase = useCallback((e: PhaseEvent) => {
    setPhase((prev) => ({ phase: e.phase, durationMs: e.durationMs, seq: prev.seq + 1 }));
  }, []);

  return (
    <section id="dovus" className="lp-section lp-combat" aria-labelledby="dovus-title">
      <div className="lp-wrap">
        <header className="lp-head">
          <Lines id="dovus-title" className="lp-serif lp-h2" text="Saldırıyı Gör, Zamanında Kaç" />
          <Reveal as="p" className="lp-lead" delay={0.15}>
            Hiçbir düşman habersiz vurmaz. Her saldırı üç aşamadan geçer ve ilki sana kaçacak zamanı verir.
          </Reveal>
        </header>

        <Reveal as="figure" className="lp-combat-figure" y={32}>
          <Near className="lp-combat-frame" margin="60% 0px">
            <TelegraphScene floor={3} monster={MONSTER} timeScale={SLOWDOWN} onPhase={onPhase} className="lp-combat-scene" />
          </Near>
          <figcaption>Oyunun kendi zamanlaması, rahat izlensin diye {SLOWDOWN} kat yavaşlatıldı.</figcaption>
        </Reveal>

        <Reveal><div className="lp-tl-track" aria-hidden>
          {PHASES.map(({ key, ticks }) => {
            const on = phase.phase === key;
            return (
              <span key={key} className="lp-tl-bar" data-kind={key} data-on={on ? 'true' : undefined} style={{ flexGrow: ticks }}>
                {on && <i key={phase.seq} style={{ animationDuration: `${phase.durationMs}ms` }} />}
              </span>
            );
          })}
        </div></Reveal>
        <ol className="lp-timeline">
          {PHASES.map(({ key, label, ticks, note }, i) => (
            <Reveal as="li" key={key} delay={i * 0.08} className="lp-tl">
              <h3 data-kind={key} data-on={phase.phase === key ? 'true' : undefined}>
                <i aria-hidden />{label}<span>{sec(ticks)} sn</span>
              </h3>
              <p>{note}</p>
            </Reveal>
          ))}
        </ol>
        <Reveal as="p" className="lp-combat-tip">
          Hazırlık sırasında yeterince hasar alan düşmanın saldırısı bozulur ve kısa süre sersemler.
        </Reveal>
      </div>
    </section>
  );
}
