'use client';

import {
  ATTACK_PROFILES, MONSTER_STATS, TELEGRAPH_CIRCLE, TELEGRAPH_CONE, TELEGRAPH_LINE, monsterDisplay,
  type MonsterType,
} from '../../../../shared/types';
import { Lines, Reveal } from '../motion/Reveal';
import { MONSTERS, monsterTokenUrl, word } from '../landing-data';

/*
 * Everything that lives down there, read straight out of shared/monsters.ts:
 * the painted token of every creature, weakest first, as a quiet grid. The one
 * fact under each name is the shape its attack draws on the floor, because
 * that is what a player actually has to learn about it.
 */

type Shape = 'none' | 'cone' | 'circle' | 'line';

function attackShape(type: MonsterType): { shape: Shape; label: string } {
  switch (ATTACK_PROFILES[type]?.telegraph) {
    case TELEGRAPH_CONE: return { shape: 'cone', label: 'Önüne Vurur' };
    case TELEGRAPH_CIRCLE: return { shape: 'circle', label: 'Çevresine Vurur' };
    case TELEGRAPH_LINE: return { shape: 'line', label: 'Uzaktan Vurur' };
    default: return { shape: 'none', label: 'Uyarısız Vurur' };
  }
}

function ShapeGlyph({ shape }: { shape: Shape }) {
  return (
    <svg className="lp-shape" viewBox="0 0 16 16" aria-hidden>
      {shape === 'cone' && <path d="M2 8 L14 2.5 L14 13.5 Z" />}
      {shape === 'circle' && <circle cx="8" cy="8" r="5.5" />}
      {shape === 'line' && <rect x="1.5" y="6" width="13" height="4" rx="1" />}
      {shape === 'none' && <path d="M4 4 L12 12 M12 4 L4 12" fill="none" strokeWidth="2" strokeLinecap="round" />}
    </svg>
  );
}

export function Bestiary() {
  return (
    <section id="yaratiklar" className="lp-section lp-bestiary" aria-labelledby="yaratiklar-title">
      <div className="lp-wrap">
        <header className="lp-head lp-head--center">
          <Lines id="yaratiklar-title" className="lp-serif lp-h2" text="Aşağıda Seni Bekleyenler" />
          <Reveal as="p" className="lp-lead" delay={0.15}>
            {word(MONSTERS.length)} canavar türü, her birinin saldırısı zeminde başka bir şekil çizer. Şekli tanırsan nereye kaçacağını bilirsin.
          </Reveal>
        </header>
        <ul className="lp-beasts">
          {MONSTERS.map((type, i) => {
            const { shape, label } = attackShape(type);
            return (
              <Reveal as="li" key={type} className="lp-beast" delay={(i % 8) * 0.045} y={14}>
                <div className="lp-beast-fig" style={{ ['--k' as string]: (0.72 + Math.min(1, (MONSTER_STATS[type].size - 0.5) / 0.8) * 0.28).toFixed(3) }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={monsterTokenUrl(type)} alt="" width={128} height={128} loading="lazy" decoding="async" />
                </div>
                <h3>{monsterDisplay(type).name}</h3>
                <p className="lp-beast-shape" data-shape={shape}><ShapeGlyph shape={shape} />{label}</p>
              </Reveal>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
