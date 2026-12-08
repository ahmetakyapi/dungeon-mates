'use client';

import { useEffect, useState } from 'react';
import {
  ACHIEVEMENTS, MAX_RANK_LEVEL, RANKS, activeChallenges, rankProgress,
} from '../../../../shared/types';
import { ChallengesButton } from '@/components/game/challenges/ChallengesButton';
import { useChallenges } from '@/lib/challenge-store';
import { META_UPGRADES, loadMeta, rankOf, type MetaState, type MetaUpgradeId } from '@/lib/meta-progression';
import { Lines, Reveal } from '../motion/Reveal';
import { Rolling } from '../motion/Rolling';
import { lowerWord } from '../landing-data';

/**
 * What a run leaves you, failed or not.
 *
 * Two quiet columns. Today's challenges (the real three for today, from the
 * same store the game writes to, with the reader's own progress) and the
 * Ancient Relics their shards buy, with the reader's own ranks. Both live in
 * this browser, so the server renders a calm placeholder of the same size and
 * the reader's data fills in after mount.
 */

const UPGRADES = Object.keys(META_UPGRADES) as MetaUpgradeId[];

export function Progress({ onOpenRelics, metaVersion }: { onOpenRelics: () => void; metaVersion: number }) {
  const state = useChallenges();
  const [meta, setMeta] = useState<MetaState | null>(null);
  useEffect(() => { setMeta(loadMeta()); }, [metaVersion]);

  const daily = state ? activeChallenges(state).daily : null;
  const rank = state ? rankProgress(state.xp) : null;
  const shards = meta?.shards ?? 0;

  return (
    <section id="ilerleme" className="lp-section lp-progress" aria-labelledby="ilerleme-title">
      <div className="lp-wrap">
        <header className="lp-head lp-head--center">
          <Lines id="ilerleme-title" className="lp-serif lp-h2" text="Ölsen de Eli Boş Dönmezsin" />
          <Reveal as="p" className="lp-lead" delay={0.15}>
            Her gün üç yeni hedef, her hafta üç büyük hedef. Kazandığın kadim altın kalıcı güçlere, deneyim {lowerWord(RANKS.length)} rütbeye
            ve {MAX_RANK_LEVEL} seviyeye, sayaçların {ACHIEVEMENTS.length} başarıma dönüşür.
          </Reveal>
        </header>

        <div className="lp-progress-grid">
          <Reveal className="lp-panel">
            <div className="lp-panel-head">
              <h3>Bugünün Hedefleri</h3>
              <p className="lp-panel-meta">{rank ? `${rank.rank.name} · Seviye ${rank.level}` : 'Zindan Rütbesi'}</p>
            </div>
            <ul className="lp-goals">
              {(daily ?? [null, null, null]).map((c, i) => {
                if (!c) return <li key={i} className="lp-goal lp-goal--ghost" aria-hidden><span /><span /></li>;
                const done = state?.daily.claimed.includes(c.id) ?? false;
                const prog = Math.min(c.target, state?.daily.progress[c.id] ?? 0);
                return (
                  <li key={c.id} className="lp-goal" data-done={done ? 'true' : undefined}>
                    <div>
                      <h4>{c.title}</h4>
                      <p>{c.description}</p>
                    </div>
                    <p className="lp-goal-side">
                      <span className="lp-goal-count">{done ? 'Tamam' : `${prog} / ${c.target}`}</span>
                      <span className="lp-goal-reward">+{c.reward.shards} altın</span>
                    </p>
                    <span className="lp-goal-bar" aria-hidden><i style={{ transform: `scaleX(${done ? 1 : prog / Math.max(1, c.target)})` }} /></span>
                  </li>
                );
              })}
            </ul>
            <ChallengesButton className="lp-btn lp-btn--ghost lp-btn--block lp-ch-btn" label="Bütün Mücadeleler" />
          </Reveal>

          <Reveal className="lp-panel" delay={0.1}>
            <div className="lp-panel-head">
              <h3>Kadim Kalıntılar</h3>
              <p className="lp-panel-meta">Bu tarayıcıda saklanır</p>
            </div>
            <div className="lp-shards">
              <p className="lp-serif lp-shards-n"><Rolling value={shards} /></p>
              <p className="lp-shards-label">{shards > 0 ? 'Harcanmayı Bekleyen Kadim Altın' : 'İlk İnişten Sonra Birikmeye Başlar'}</p>
            </div>
            <ul className="lp-relics">
              {UPGRADES.map((id) => {
                const def = META_UPGRADES[id];
                const r = meta ? rankOf(meta, id) : 0;
                return (
                  <li key={id} className="lp-relic">
                    <span>{def.name}</span>
                    <span className="lp-pips" role="img" aria-label={`${r} / ${def.maxRank} seviye`}>
                      {Array.from({ length: def.maxRank }, (_, k) => <i key={k} data-on={k < r ? 'true' : undefined} />)}
                    </span>
                  </li>
                );
              })}
            </ul>
            <button type="button" className="lp-btn lp-btn--ghost lp-btn--block" onClick={onOpenRelics}>Kalıntıları Aç</button>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
