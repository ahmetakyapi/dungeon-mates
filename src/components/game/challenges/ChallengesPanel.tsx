'use client';

import { useEffect, useRef, useState } from 'react';
import {
  ACHIEVEMENTS, FLOOR_MODIFIERS, GAME_MODES, STORY_FLOORS, TITLES, TITLE_ORDER, WEEKLY_RUN_CHALLENGE,
  achievementProgress, activeChallenges, canSwap, effectiveStreak, formatCountdown, msUntilDailyReset,
  msUntilWeeklyReset, rankProgress, titleRequirement, titleUnlocked, weeklyMutators, dailyKey,
  type ChallengeInstance, type ChallengeScope, type ChallengeState, type PeriodState,
} from '../../../../shared/types';
import { chooseTitle, refreshChallenges, swapActiveChallenge, useChallenges } from '@/lib/challenge-store';
import { loadMeta } from '@/lib/meta-progression';

import styles from './challenges.module.css';

const num = (n: number): string => Math.round(n).toLocaleString('tr-TR');

/** Saniyeyi "12:34" olarak yazar. */
const formatTime = (sec: number): string => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`;

type TabId = 'challenges' | 'achievements' | 'titles';

export function RewardChips({ shards, xp }: { shards: number; xp: number }) {
  return (
    <span className={styles.rewards}>
      {shards > 0 && <span className={`${styles.chip} ${styles.chipShard}`}>+{num(shards)} Altın</span>}
      {xp > 0 && <span className={`${styles.chip} ${styles.chipXp}`}>+{num(xp)} XP</span>}
    </span>
  );
}

export function ProgressBar({ value, target, tone, from, thin = false, label }: {
  value: number;
  target: number;
  tone?: 'xp' | 'weekly' | 'done';
  /** Önceki değer: oyun sonunda bu seferin kattığı kısım açık renkle görünür. */
  from?: number;
  thin?: boolean;
  label: string;
}) {
  const pct = target > 0 ? Math.max(0, Math.min(100, (value / target) * 100)) : 0;
  const fromPct = from !== undefined && target > 0 ? Math.max(0, Math.min(100, (from / target) * 100)) : null;
  const toneClass = tone === 'xp' ? styles.barFillXp : tone === 'weekly' ? styles.barFillWeekly : tone === 'done' ? styles.barFillDone : '';
  return (
    <div
      className={`${styles.bar} ${thin ? styles.barThin : ''}`}
      role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={target} aria-valuenow={Math.min(value, target)}
    >
      {fromPct !== null && <span className={styles.barGhost} style={{ width: `${pct}%` }} />}
      <span className={`${styles.barFill} ${toneClass}`} style={{ width: `${fromPct ?? pct}%` }} />
    </div>
  );
}

function ChallengeCard({ challenge, period, scope, slot, swappable }: {
  challenge: ChallengeInstance;
  period: PeriodState;
  scope: ChallengeScope;
  slot: number;
  swappable: boolean;
}) {
  const done = period.claimed.includes(challenge.id);
  const value = done ? challenge.target : Math.min(challenge.target, period.progress[challenge.id] ?? 0);
  return (
    <li className={`${styles.card} ${done ? styles.cardDone : ''}`}>
      <div className={styles.cardTop}>
        <div>
          <h4 className={styles.cardTitle}>{challenge.title}</h4>
          <p className={styles.cardDesc}>{challenge.description}</p>
        </div>
        <span className={styles.cardCount}>{num(value)} / {num(challenge.target)}</span>
      </div>
      <ProgressBar
        value={value} target={challenge.target} label={challenge.title}
        tone={done ? 'done' : scope === 'weekly' ? 'weekly' : undefined}
      />
      <div className={styles.cardFoot}>
        {done
          ? <span className={`${styles.chip} ${styles.chipDone}`}>Tamamlandı</span>
          : <RewardChips shards={challenge.reward.shards} xp={challenge.reward.xp} />}
        {swappable && !done && (
          <button type="button" className={styles.swap} aria-label={`${challenge.title}: başka bir hedefle değiştir`} onClick={() => swapActiveChallenge(scope, slot)}>
            Değiştir
          </button>
        )}
      </div>
    </li>
  );
}

function ChallengeColumns({ state, now }: { state: ChallengeState; now: Date }) {
  const active = activeChallenges(state);
  const weeklyRun = active.weekly.find((c) => c.id === WEEKLY_RUN_CHALLENGE.id);
  const weeklyRest = active.weekly.filter((c) => c.id !== WEEKLY_RUN_CHALLENGE.id);
  const mutators = weeklyMutators(state.weekly.key);
  const best = state.weeklyRuns[state.weekly.key];
  const dailySwap = state.daily.swapSlot === null;
  const weeklySwap = state.weekly.swapSlot === null;

  return (
    <div className={styles.columns}>
      <section aria-labelledby="ch-daily">
        <div className={styles.sectionHead}>
          <h3 id="ch-daily" className={styles.sectionTitle}>Bugünün Mücadeleleri</h3>
          <p className={`dm-label ${styles.reset}`}>
            Yenilenmesine <span className={styles.resetTime}>{formatCountdown(msUntilDailyReset(now))}</span>
          </p>
        </div>
        <ul className={styles.list}>
          {active.daily.map((c, i) => (
            <ChallengeCard key={c.id} challenge={c} period={state.daily} scope="daily" slot={i} swappable={canSwap(state, 'daily', i)} />
          ))}
        </ul>
        <p className={styles.hint}>
          {dailySwap
            ? 'Sana uymayan bir hedefi günde bir kez değiştirebilirsin. İlerleme sunucunun sefer sayaçlarından gelir; takım hedefleri odadaki herkese yazılır.'
            : 'Bugünkü değiştirme hakkını kullandın. Takım hedefleri odadaki herkese yazılır.'}
        </p>
      </section>

      <section aria-labelledby="ch-weekly">
        <div className={styles.sectionHead}>
          <h3 id="ch-weekly" className={styles.sectionTitle}>Bu Haftanın Mücadeleleri</h3>
          <p className={`dm-label ${styles.reset}`}>
            Yenilenmesine <span className={styles.resetTime}>{formatCountdown(msUntilWeeklyReset(now))}</span>
          </p>
        </div>
        <ul className={styles.list}>
          {weeklyRest.map((c, i) => (
            <ChallengeCard key={c.id} challenge={c} period={state.weekly} scope="weekly" slot={i} swappable={canSwap(state, 'weekly', i)} />
          ))}
        </ul>
        {!weeklySwap && <p className={styles.hint}>Bu haftaki değiştirme hakkını kullandın.</p>}

        {weeklyRun && (
          <div className={`${styles.card} ${styles.weeklyRun}`}>
            <div className={styles.cardTop}>
              <div>
                <h4 className={styles.cardTitle}>{GAME_MODES.weekly.name}</h4>
                <p className={styles.cardDesc}>
                  Bu hafta herkes aynı zindana, aynı üç mutatörle iner. Lobide ya da sınıf seçiminde mod olarak seç.
                </p>
              </div>
              <span className={styles.cardCount}>
                {num(state.weekly.claimed.includes(weeklyRun.id) ? weeklyRun.target : Math.min(weeklyRun.target, state.weekly.progress[weeklyRun.id] ?? 0))} / {num(weeklyRun.target)}
              </span>
            </div>
            <ProgressBar
              value={state.weekly.claimed.includes(weeklyRun.id) ? weeklyRun.target : state.weekly.progress[weeklyRun.id] ?? 0}
              target={weeklyRun.target} label={weeklyRun.title}
              tone={state.weekly.claimed.includes(weeklyRun.id) ? 'done' : 'weekly'}
            />
            <ul className={styles.mutators}>
              {mutators.map((id) => (
                <li key={id} className={styles.mutator}>
                  <span className={styles.mutatorName}>{FLOOR_MODIFIERS[id].name}</span>
                  <span className={styles.mutatorDesc}>{FLOOR_MODIFIERS[id].description}</span>
                </li>
              ))}
            </ul>
            <div className={styles.cardFoot}>
              {state.weekly.claimed.includes(weeklyRun.id)
                ? <span className={`${styles.chip} ${styles.chipDone}`}>Tamamlandı</span>
                : <RewardChips shards={weeklyRun.reward.shards} xp={weeklyRun.reward.xp} />}
              <span className="dm-label" style={{ color: 'var(--ch-muted)' }}>
                {best
                  ? best.outcome === 'victory'
                    ? `En iyin: Zafer, ${formatTime(best.time)}`
                    : `En iyin: Kat ${best.floors}/${STORY_FLOORS}`
                  : `Hedef: ${weeklyRun.description}`}
              </span>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

function Achievements({ state }: { state: ChallengeState }) {
  // Önce bitmemişler (bitmeye en yakın üstte), sonra kazanılanlar.
  const rows = ACHIEVEMENTS.map((def) => {
    const done = state.achievements.includes(def.id);
    const value = done ? def.target : achievementProgress(def, state);
    return { def, done, value, ratio: def.target > 0 ? value / def.target : 0 };
  }).sort((a, b) => (a.done === b.done ? b.ratio - a.ratio : a.done ? 1 : -1));
  return (
    <ul className={styles.grid}>
      {rows.map(({ def, done, value }) => (
        <li key={def.id} className={`${styles.card} ${done ? styles.cardDone : ''}`}>
          <div className={styles.cardTop}>
            <div>
              <h4 className={styles.cardTitle}>{def.title}</h4>
              <p className={styles.cardDesc}>{def.description}</p>
            </div>
            <span className={styles.cardCount}>{num(value)} / {num(def.target)}</span>
          </div>
          <ProgressBar value={value} target={def.target} label={def.title} tone={done ? 'done' : undefined} />
          <div className={styles.cardFoot}>
            {done
              ? <span className={`${styles.chip} ${styles.chipDone}`}>Kazanıldı</span>
              : <RewardChips shards={def.reward.shards} xp={def.reward.xp} />}
          </div>
        </li>
      ))}
    </ul>
  );
}

function Titles({ state }: { state: ChallengeState }) {
  return (
    <>
      <p className={styles.hint} style={{ margin: '0 0 12px' }}>
        Seçtiğin unvan lobide adının altında görünür. Unvanlar rütbeyle ve başarımlarla açılır.
      </p>
      <ul className={`${styles.grid} ${styles.titleGrid}`}>
        <li>
          <button
            type="button" aria-pressed={state.title === null}
            className={`${styles.titleCard} ${state.title === null ? styles.titleCardActive : ''}`}
            onClick={() => chooseTitle(null)}
          >
            <span className={styles.titleName}>Unvan Kullanma</span>
            <span className={styles.titleReq}>Yalnız adın görünür</span>
          </button>
        </li>
        {TITLE_ORDER.map((id) => {
          const def = TITLES[id];
          const unlocked = titleUnlocked(state, id);
          const selected = state.title === id;
          return (
            <li key={id}>
              <button
                type="button" disabled={!unlocked} aria-pressed={selected}
                className={`${styles.titleCard} ${selected ? styles.titleCardActive : ''}`}
                onClick={() => chooseTitle(id)}
              >
                <span className={styles.titleName} style={{ color: unlocked ? def.color : undefined }}>{def.name}</span>
                <span className={styles.titleReq}>{selected ? 'Seçili' : unlocked ? 'Açık, seçmek için bas' : titleRequirement(id)}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}

/**
 * Mücadeleler paneli: rütbe, seri ve kadim altın özeti; günün ve haftanın hedefleri,
 * Haftalık Sefer, başarımlar ve unvanlar. Kendi içinde kapalıdır — açıp
 * kapatan `ChallengesButton`.
 */
export function ChallengesPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const state = useChallenges();
  const [tab, setTab] = useState<TabId>('challenges');
  const [now, setNow] = useState(() => new Date());
  const [shards, setShards] = useState(0);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    refreshChallenges();
    setNow(new Date());
    setShards(loadMeta().shards);
    closeRef.current?.focus();
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', onKey, true);
    return () => { window.clearInterval(timer); window.removeEventListener('keydown', onKey, true); };
  }, [open, onClose]);

  if (!open || !state) return null;

  const rank = rankProgress(state.xp);
  const streak = effectiveStreak(state.streak, dailyKey(now));
  const doneToday = state.streak.lastDay === dailyKey(now);
  const earned = state.achievements.length;

  return (
    <div className={`${styles.root} ${styles.backdrop}`} onClick={onClose}>
      <div
        className={styles.panel} role="dialog" aria-modal="true" aria-labelledby="ch-panel-title"
        onClick={(e) => e.stopPropagation()}
      >
        <header className={styles.panelHead}>
          <h2 id="ch-panel-title" className={styles.panelTitle}>Mücadeleler ve İlerleme</h2>
          <button ref={closeRef} type="button" className={styles.closeButton} onClick={onClose}>Kapat</button>
        </header>

        <div className={styles.panelBody}>
          <div className={styles.summary}>
            <div className={styles.tile}>
              <p className={`dm-label ${styles.tileLabel}`}>Zindan Rütbesi</p>
              <div className={styles.rankRow}>
                <p className={styles.tileValue} style={{ color: rank.rank.color }}>{rank.rank.name}</p>
                <p className={styles.rankLevel}>
                  Seviye {rank.level}{rank.span > 0 ? ` · ${num(rank.into)} / ${num(rank.span)} XP` : ' · En üst seviye'}
                </p>
              </div>
              <ProgressBar value={rank.span > 0 ? rank.into : 1} target={rank.span > 0 ? rank.span : 1} tone="xp" label="Rütbe ilerlemesi" />
              <p className={styles.tileNote}>
                {rank.next ? `Sıradaki rütbe: ${rank.next.name} (seviye ${rank.next.minLevel})` : 'Bütün rütbeleri açtın.'}
              </p>
            </div>
            <div className={styles.tile}>
              <p className={`dm-label ${styles.tileLabel}`}>Günlük Seri</p>
              <p className={styles.tileValue} style={{ color: 'var(--ch-ember)' }}>{streak} Gün</p>
              <p className={styles.tileNote}>
                {doneToday ? 'Bugünkü hedef tamam.' : 'Bugün bir günlük hedef bitir.'} Bir gün kaçırırsan serin bozulmaz.
              </p>
            </div>
            <div className={styles.tile}>
              <p className={`dm-label ${styles.tileLabel}`}>Kadim Altın</p>
              <p className={styles.tileValue} style={{ color: 'var(--ch-gold)' }}>{num(shards)}</p>
              <p className={styles.tileNote}>Kadim Kalıntılar’da kalıcı güce çevrilir.</p>
            </div>
          </div>

          <div className={styles.tabs} role="tablist" aria-label="Mücadele bölümleri">
            <button type="button" role="tab" aria-selected={tab === 'challenges'} className={`${styles.tab} ${tab === 'challenges' ? styles.tabActive : ''}`} onClick={() => setTab('challenges')}>
              Mücadeleler
            </button>
            <button type="button" role="tab" aria-selected={tab === 'achievements'} className={`${styles.tab} ${tab === 'achievements' ? styles.tabActive : ''}`} onClick={() => setTab('achievements')}>
              Başarımlar<span className={styles.tabCount}>{earned}/{ACHIEVEMENTS.length}</span>
            </button>
            <button type="button" role="tab" aria-selected={tab === 'titles'} className={`${styles.tab} ${tab === 'titles' ? styles.tabActive : ''}`} onClick={() => setTab('titles')}>
              Unvanlar
            </button>
          </div>

          {tab === 'challenges' && <ChallengeColumns state={state} now={now} />}
          {tab === 'achievements' && <Achievements state={state} />}
          {tab === 'titles' && <Titles state={state} />}
        </div>
      </div>
    </div>
  );
}
