'use client';

import { useRef } from 'react';
import { motion, useScroll, useTransform } from 'framer-motion';
import { useReducedMotionSafe } from '../motion/useReducedMotionSafe';
import { EVOLUTIONS, EVOLUTION_IDS, SET_BONUSES, type RelicTag } from '../../../../shared/relics';
import { WEAPON_BY_ID } from '../../../../shared/weapons';
import { PixelIcon, ICON_NAMES, type IconName } from '@/components/game/ui/PixelIcon';
import { Lines, Reveal } from '../motion/Reveal';
import { Rolling } from '../motion/Rolling';
import { COUNTS, RELICS, RELIC_RARITY, RELIC_TAG_INFO, showcaseRelics, type RelicId } from '../landing-data';

/**
 * Every run builds differently.
 *
 * The level-up offer the game actually makes — three cards, pick one — drawn
 * from shared/relics.ts. The three cards arrive as a stack and fan out as the
 * section comes into the middle of the screen; the middle one is the pick.
 * Under it, the size of the system in three figures, and one real example of
 * a set bonus and of a weapon evolution, so the words mean something.
 */

const HAND = showcaseRelics();
const EXAMPLE_TAG: RelicTag = RELICS[HAND[0]]?.tags[0] ?? 'fire';
const EXAMPLE_SET = SET_BONUSES[EXAMPLE_TAG];
const EXAMPLE_EVO = EVOLUTIONS[EVOLUTION_IDS[0]];
const EVO_RELIC = RELICS[EXAMPLE_EVO.relicId];
const EVO_WEAPON = WEAPON_BY_ID[EXAMPLE_EVO.weaponId];

const isIcon = (n: string): n is IconName => (ICON_NAMES as readonly string[]).includes(n);

function Card({ id, picked }: { id: RelicId; picked: boolean }) {
  const r = RELICS[id];
  const rarity = RELIC_RARITY[r.rarity];
  return (
    <article className="lp-card" data-picked={picked ? 'true' : undefined} style={{ ['--rar' as string]: rarity.color }}>
      <header className="lp-card-head">
        <span className="lp-card-icon" aria-hidden>{isIcon(r.icon) && <PixelIcon name={r.icon} size={28} />}</span>
        <span className="lp-card-rarity">{rarity.label}</span>
      </header>
      <h3 className="lp-serif lp-card-name">{r.name}</h3>
      <p className="lp-card-text">{r.describe(1)}</p>
      <ul className="lp-card-tags" aria-label="Etiketler">
        {r.tags.map((t) => <li key={t} style={{ ['--tag' as string]: RELIC_TAG_INFO[t].color }}>{RELIC_TAG_INFO[t].name}</li>)}
      </ul>
      {picked && <span className="lp-card-pick">Seçildi</span>}
    </article>
  );
}

export function Build() {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotionSafe();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'center 0.55'] });
  const fan = useTransform(scrollYProgress, [0.15, 1], [0, 1], { clamp: true });
  const lift = useTransform(scrollYProgress, [0, 1], [80, 0]);

  return (
    <section id="tilsimlar" className="lp-section lp-build" aria-labelledby="tilsimlar-title">
      <div className="lp-wrap">
        <header className="lp-head lp-head--center">
          <Lines id="tilsimlar-title" className="lp-serif lp-h2" text="Her Sefer Başka Bir Yapı" />
          <Reveal as="p" className="lp-lead" delay={0.15}>
            Seviye atladıkça ve sandık açtıkça üç kart gelir, birini seçersin. Aynı etiketten tılsımlar set bonusu açar,
            doğru silahla buluşan tılsım silahı evriltir.
          </Reveal>
        </header>

        <motion.div
          ref={ref} className="lp-hand"
          style={reduce ? { ['--fan' as string]: 1 } : { ['--fan' as string]: fan, y: lift }}
        >
          {HAND.map((id, i) => <Card key={id} id={id} picked={i === 1} />)}
        </motion.div>

        <dl className="lp-build-facts">
          {([['Tılsım', COUNTS.relics], ['Etiket', COUNTS.tags], ['Silah Evrimi', COUNTS.evolutions]] as const).map(([label, v], i) => (
            <Reveal key={label} className="lp-fact" delay={i * 0.08}>
              <dt>{label}</dt>
              <dd className="lp-serif"><Rolling value={v} /></dd>
            </Reveal>
          ))}
        </dl>

        <div className="lp-build-notes">
          <Reveal className="lp-note">
            <h3>Set Bonusu</h3>
            <p>
              İki ayrı {RELIC_TAG_INFO[EXAMPLE_TAG].name.toLocaleLowerCase('tr-TR')} tılsımı: {EXAMPLE_SET[0].text.toLocaleLowerCase('tr-TR')}.
              Üçüncüsüyle: {EXAMPLE_SET[1].text.toLocaleLowerCase('tr-TR')}.
            </p>
          </Reveal>
          <Reveal className="lp-note" delay={0.1}>
            <h3>Silah Evrimi</h3>
            <p>
              {EVO_WEAPON?.name} ile {EVO_RELIC?.name} bir araya gelince silah {EXAMPLE_EVO.name} olur: {EXAMPLE_EVO.description.toLocaleLowerCase('tr-TR')}.
            </p>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
