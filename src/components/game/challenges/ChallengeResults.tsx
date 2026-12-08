'use client';

import { rankForLevel } from '../../../../shared/types';
import { useLastRun } from '@/lib/challenge-store';
import { ChallengesButton } from './ChallengesButton';
import { ProgressBar, RewardChips } from './ChallengesPanel';
import styles from './challenges.module.css';

const num = (n: number): string => Math.round(n).toLocaleString('tr-TR');

/**
 * Oyun sonu bloğu: bu seferin mücadelelere kattığı ilerleme, tamamlananlar ve
 * kazanılan kadim altın / XP. Sonucu `ChallengeRuntime` işler; burası yalnız gösterir.
 * `runId` o ekranın seferidir — başka bir seferin sonucu gösterilmez.
 */
export function ChallengeResults({ runId, className = '' }: { runId: string | undefined | null; className?: string }) {
  const last = useLastRun();
  if (!runId) return null;
  const result = last && last.runId === runId ? last.result : null;

  return (
    <section className={`${styles.root} ${styles.results} ${className}`} aria-labelledby="ch-results-title" data-challenge-results>
      <div className={styles.resultsHead}>
        <h3 id="ch-results-title" className={styles.resultsTitle}>Mücadele İlerlemesi</h3>
        {result && (result.shards > 0 || result.xp > 0) && <RewardChips shards={result.shards} xp={result.xp} />}
      </div>

      {!result || result.lines.length === 0 ? (
        <p className={styles.resultsEmpty}>
          Bu sefer açık hedeflerine ilerleme katmadı. Bugünün ve haftanın hedeflerine göz at.
        </p>
      ) : (
        <div>
          {result.lines.map((line) => (
            <div key={line.challenge.id} className={`${styles.resultRow} ${line.completed ? styles.resultDone : ''}`}>
              <div className={styles.resultTop}>
                <span className={styles.resultName}>
                  {line.challenge.title}
                  <span className={styles.resultScope}>{line.challenge.scope === 'daily' ? 'Günlük' : 'Haftalık'}</span>
                </span>
                <span className={styles.resultValue}>
                  {line.completed ? 'Tamamlandı' : `${num(line.after)} / ${num(line.challenge.target)}`}
                </span>
              </div>
              <ProgressBar
                thin value={line.after} from={line.completed ? undefined : line.before} target={line.challenge.target}
                tone={line.completed ? 'done' : line.challenge.scope === 'weekly' ? 'weekly' : undefined}
                label={line.challenge.title}
              />
            </div>
          ))}
        </div>
      )}

      {result && (result.streak !== null || result.levelAfter > result.levelBefore || result.achievements.length > 0 || result.titles.length > 0) && (
        <div className={styles.resultExtras}>
          {result.streak !== null && (
            <span className={styles.chip}>
              Seri {result.streak}. Gün{result.streakBonus > 0 ? ` · +${result.streakBonus} Altın` : ''}
            </span>
          )}
          {result.levelAfter > result.levelBefore && (
            <span className={`${styles.chip} ${styles.chipShard}`}>
              Rütbe: {rankForLevel(result.levelAfter).name} · Seviye {result.levelAfter}
            </span>
          )}
          {result.achievements.map((a) => (
            <span key={a.id} className={`${styles.chip} ${styles.chipDone}`}>Başarım: {a.title}</span>
          ))}
          {result.titles.map((t) => (
            <span key={t.id} className={styles.chip} style={{ color: t.color }}>Yeni Unvan: {t.name}</span>
          ))}
        </div>
      )}

      <div className={styles.resultsFoot}>
        <ChallengesButton label="Bütün Mücadeleleri Gör" />
      </div>
    </section>
  );
}
