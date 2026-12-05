'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  previewRun, rankForLevel,
  type GamePhase, type RunProgress, type RunSummary, type TitleId, type TrackerLine,
} from '../../../../shared/types';
import { applyRunSummary, notePendingRun, useChallenges } from '@/lib/challenge-store';
import styles from './challenges.module.css';

const num = (n: number): string => Math.round(n).toLocaleString('tr-TR');

/** İzleyicide en fazla bu kadar satır görünür. */
const TRACKER_LINES = 3;
const TOAST_MS = 4800;
/** How long the list stays open by itself after progress. */
const PEEK_MS = 4200;

type Toast = { id: number; kind: string; title: string; rank?: boolean };

type ChallengeRuntimeProps = {
  playerId: string | null;
  phase: GamePhase;
  /** Biten seferin özeti (`game:run_summary`). */
  runSummary: RunSummary | null;
  /** Süren seferin ara sayaçları (`game:run_progress`). */
  runProgress: RunProgress | null;
  /** Seçili unvanı odaya bildirir (`player:set_title`). */
  onTitle: (title: TitleId | null) => void;
  /**
   * HUD'un sağ sütunundaki yuva: izleyici oraya yerleşir, böylece harita,
   * bildirimler ve izleyici üst üste binmez. Yoksa sağ üstte sabit durur.
   */
  trackerSlot?: HTMLElement | null;
};

/**
 * Mücadele katmanının oyun sayfasındaki tek bağlantı noktası. Çizdikleri: oyun
 * içi izleyici ve tamamlanma bildirimleri. Yaptıkları: biten seferin özetini
 * yerel duruma işlemek, süren seferin sayaçlarını not etmek, seçili unvanı
 * sunucuya bildirmek. Hepsi sunucunun gönderdiği sayılarla; burada hesap yok.
 */
export function ChallengeRuntime({ playerId, phase, runSummary, runProgress, onTitle, trackerSlot }: ChallengeRuntimeProps) {
  const state = useChallenges();
  const [toasts, setToasts] = useState<Toast[]>([]);
  // Folded to a small badge by default; it opens on demand, and on its own for a
  // few seconds when a counter moves (`peek`), then folds again.
  const [open, setOpen] = useState(false);
  const [peek, setPeek] = useState(false);
  const progressSum = useRef(-1);
  const toastId = useRef(0);
  const appliedRun = useRef<string | null>(null);
  /** Sefer sürerken bildirimi gösterilmiş hedefler: oyun sonunda yinelenmesin. */
  const announced = useRef<Set<string>>(new Set());
  const timers = useRef<Set<number>>(new Set());

  const push = useCallback((kind: string, title: string, rank = false) => {
    const id = ++toastId.current;
    setToasts((prev) => prev.concat({ id, kind, title, rank }).slice(-4));
    const timer = window.setTimeout(() => {
      timers.current.delete(timer);
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, TOAST_MS);
    timers.current.add(timer);
  }, []);

  useEffect(() => {
    const pending = timers.current;
    return () => { for (const t of pending) window.clearTimeout(t); pending.clear(); };
  }, []);

  // Telefon: izleyici kapalı başlar, oyun alanını örtmesin.

  // Unvan: odaya girince ve her değiştiğinde bildir.
  const title = state?.title ?? null;
  const hasState = state !== null;
  useEffect(() => {
    if (playerId && hasState) onTitle(title);
  }, [playerId, hasState, title, onTitle]);

  // Süren seferi not et: sekme kapanırsa son sayaçlar sonraki açılışta işlenir.
  useEffect(() => {
    if (runProgress && playerId) notePendingRun(runProgress, playerId);
  }, [runProgress, playerId]);

  // Biten seferi bir kez işle ve kazanılanları bildir.
  useEffect(() => {
    if (!runSummary || !playerId || appliedRun.current === runSummary.runId) return;
    appliedRun.current = runSummary.runId;
    const result = applyRunSummary(runSummary, playerId);
    if (!result) return;
    for (const line of result.lines) {
      if (!line.completed || announced.current.has(line.challenge.id)) continue;
      push(line.challenge.scope === 'daily' ? 'Günlük mücadele tamamlandı' : 'Haftalık mücadele tamamlandı', line.challenge.title);
    }
    for (const a of result.achievements) push('Başarım kazanıldı', a.title);
    if (result.levelAfter > result.levelBefore) {
      const rank = rankForLevel(result.levelAfter);
      push('Zindan rütben yükseldi', `${rank.name} · Seviye ${result.levelAfter}`, true);
    }
    announced.current.clear();
  }, [runSummary, playerId, push]);

  const inRun = phase === 'playing' || phase === 'boss' || phase === 'shopping';
  const lines = useMemo<TrackerLine[]>(() => {
    if (!state || !runProgress || !playerId || !inRun) return [];
    if (state.appliedRuns.includes(runProgress.runId)) return [];
    return previewRun(state, runProgress, playerId);
  }, [state, runProgress, playerId, inRun]);

  // Sefer içinde hedefe varınca hemen haber ver; ödül sefer bitince yazılır.
  useEffect(() => {
    for (const line of lines) {
      if (!line.done || announced.current.has(line.challenge.id)) continue;
      announced.current.add(line.challenge.id);
      push('Hedefe ulaşıldı, ödül sefer sonunda', line.challenge.title);
    }
  }, [lines, push]);

  const shown = useMemo(() => {
    // Bitmeye en yakın olan üstte; tamamlananlar sona.
    const sorted = lines.slice().sort((a, b) => {
      if (a.done !== b.done) return a.done ? 1 : -1;
      return b.value / b.challenge.target - a.value / a.challenge.target;
    });
    return sorted.slice(0, TRACKER_LINES);
  }, [lines]);
  const doneCount = lines.reduce((n, l) => n + (l.done ? 1 : 0), 0);

  // Progress moved: let the list show itself briefly (not on a phone, where the column is narrow).
  const sum = lines.reduce((n, l) => n + Math.min(l.value, l.challenge.target), 0);
  useEffect(() => {
    const before = progressSum.current;
    progressSum.current = sum;
    if (before < 0 || sum <= before) return;
    if (window.matchMedia('(max-width: 760px), (max-height: 499px), (pointer: coarse)').matches) return;
    setPeek(true);
    const t = window.setTimeout(() => setPeek(false), PEEK_MS);
    return () => window.clearTimeout(t);
  }, [sum]);
  const expanded = open || peek;

  return (
    <div className={styles.root}>
      {inRun && phase !== 'shopping' && shown.length > 0 && (() => {
        const tracker = (
          <aside className={`${styles.tracker} ${trackerSlot ? styles.trackerDocked : ''} ${expanded ? styles.trackerOpen : ''}`} aria-label="Bu seferde ilerleyen mücadeleler" data-challenge-tracker>
              <button
                type="button" className={styles.trackerToggle} aria-expanded={expanded}
                onClick={() => { setPeek(false); setOpen((v) => !(v || peek)); }}
                title="Mücadeleler"
              >
                <svg className={styles.trackerIcon} width="16" height="16" viewBox="0 0 24 24" aria-hidden>
                  <path d="M6.4 6H3.6V8.4C3.6 10.6 5.2 12 7.4 12.2M17.6 6H20.4V8.4C20.4 10.6 18.8 12 16.6 12.2" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                  <path d="M6 3.4H18V8.6C18 12.2 15.4 14.6 12 14.6C8.6 14.6 6 12.2 6 8.6Z M10.6 14.4H13.4V17.8H10.6Z M7.4 17.6H16.6V20.8H7.4Z" fill="currentColor" />
                </svg>
                {expanded && <span className={styles.trackerTitle}>Mücadeleler</span>}
                <span className={styles.trackerCount}>{doneCount}/{lines.length}</span>
              </button>
              {expanded && (
                <ul className={styles.trackerList}>
                  {shown.map((line) => (
                    <li key={line.challenge.id} className={line.done ? styles.trackerDone : undefined}>
                      <div className={styles.trackerRow}>
                        <span className={styles.trackerName}>{line.challenge.title}</span>
                        <span className={styles.trackerValue}>{num(line.value)}/{num(line.challenge.target)}</span>
                      </div>
                      <div className={`${styles.bar} ${styles.barThin}`} aria-hidden>
                        <span
                          className={`${styles.barFill} ${line.done ? styles.barFillDone : line.challenge.scope === 'weekly' ? styles.barFillWeekly : ''}`}
                          style={{ width: `${Math.min(100, (line.value / line.challenge.target) * 100)}%` }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </aside>
        );
        return trackerSlot ? createPortal(tracker, trackerSlot) : tracker;
      })()}

      <div className={styles.toasts} aria-live="polite" role="status">
        {toasts.map((t) => (
          <div key={t.id} className={`${styles.toast} ${t.rank ? styles.toastRank : ''}`} data-challenge-toast>
            <span className={styles.toastMark} aria-hidden>{t.rank ? '▲' : '✓'}</span>
            <div className={styles.toastText}>
              <p className={styles.toastKind}>{t.kind}</p>
              <p className={styles.toastTitle}>{t.title}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
