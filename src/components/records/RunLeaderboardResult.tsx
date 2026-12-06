'use client';

import { useEffect, useState } from 'react';
import type { RunSummary } from '../../../shared/types';
import { isRunId, rankable } from '../../../shared/types';
import { getProfileId } from '@/lib/profile';
import { formatCount } from '@/lib/format';
import { Panel } from '@/components/game/ui';
import { RecordsLinks } from './RecordsLinks';
import { difficultyName, modeName } from './records-format';
import { SoundManager } from '@/game/audio/SoundManager';
import '@/styles/records.css';

type RankInfo = { rank: number; total: number; mode: string; difficulty: string };

type State =
  | { kind: 'idle' }
  | { kind: 'sending' }
  | { kind: 'done'; rank: RankInfo | null }
  | { kind: 'skipped'; reason: string }
  | { kind: 'failed' };

/**
 * Aynı sefer bir sekmede yalnız bir kez gönderilir: gönderim modül düzeyinde
 * bir söz olarak tutulur, ekran yeniden kurulsa da (ya da geliştirmede efekt
 * iki kez koşsa da) aynı sonucu bekler.
 */
const submissions = new Map<string, Promise<State>>();

const RETRY_MS = 8000;
/** Sıra sesi her sefer için bir kez (ekran yeniden kurulsa da). */
const stung = new Set<string>();

async function post(runId: string, profileId: string): Promise<{ status: number; body: Record<string, unknown> }> {
  const res = await fetch('/api/runs', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ runId, profileId }),
  });
  const body: Record<string, unknown> = await res.json().catch(() => ({}));
  return { status: res.status, body };
}

function readRank(v: unknown): RankInfo | null {
  if (!v || typeof v !== 'object') return null;
  const r = v as Partial<RankInfo>;
  return typeof r.rank === 'number' && typeof r.total === 'number'
    ? { rank: r.rank, total: r.total, mode: String(r.mode ?? ''), difficulty: String(r.difficulty ?? '') }
    : null;
}

const wait = (ms: number) => new Promise<void>((resolve) => { setTimeout(resolve, ms); });

/** Bir deneme, sunucuya ulaşılamazsa (202/429/5xx/ağ) bir kez daha. */
async function submit(runId: string, profileId: string): Promise<State> {
  for (let left = 1; left >= 0; left--) {
    try {
      const { status, body } = await post(runId, profileId);
      if (status === 200 && body.status === 'rejected') return { kind: 'skipped', reason: String(body.reason ?? '') };
      if (status === 200) return { kind: 'done', rank: readRank(body.rank) };
      if (!(status === 202 || status === 429 || status >= 500)) return { kind: 'failed' };
    } catch {
      // ağ hatası: yeniden dene
    }
    if (left > 0) await wait(RETRY_MS);
  }
  return { kind: 'failed' };
}

/**
 * Oyun sonu: seferi liderlik tablosuna yazdırır ve sırayı gösterir. İstemci
 * yalnız sefer kimliğini yollar; /api/runs sayıları oyun sunucusundan okur.
 * Sunucuya ulaşılamazsa bir kez daha dener.
 */
export function RunLeaderboardResult({ summary, className = '' }: { summary: RunSummary | null; className?: string }) {
  const runId = summary?.runId;
  const [state, setState] = useState<State>({ kind: 'idle' });

  useEffect(() => {
    if (!summary || !runId || !isRunId(runId)) return;
    const verdict = rankable(summary);
    if (!verdict.ok) {
      setState({ kind: 'skipped', reason: verdict.reason });
      return;
    }
    let job = submissions.get(runId);
    if (!job) {
      job = submit(runId, getProfileId());
      submissions.set(runId, job);
    }
    let cancelled = false;
    setState({ kind: 'sending' });
    void job.then((s) => {
      if (cancelled) return;
      setState(s);
      if (s.kind === 'done' && !stung.has(runId)) {
        stung.add(runId);
        SoundManager.getInstance().playRankSting(s.rank ? s.rank.rank : 0);
      }
    });
    return () => { cancelled = true; };
  }, [summary, runId]);

  if (!summary) return null;
  const me = getLocalInRun(summary);

  let line: React.ReactNode;
  let sub: string | null = null;
  switch (state.kind) {
    case 'idle':
    case 'sending':
      line = 'Sefer liderlik tablosuna yazılıyor…';
      break;
    case 'done':
      if (state.rank && me) {
        line = <>En Yüksek Skor tablosunda <b>{state.rank.rank}.</b> sıradasın</>;
        sub = `${modeName(state.rank.mode)} · ${difficultyName(state.rank.difficulty)} · ${formatCount(state.rank.total)} kahraman arasında`;
      } else {
        line = 'Sefer liderlik tablosuna yazıldı';
        sub = me ? null : 'Bu cihazın profili seferde görünmüyor; sıra yalnız katılanlara gösterilir.';
      }
      break;
    case 'skipped':
      line = 'Bu sefer liderlik tablosuna girmiyor';
      sub = state.reason === 'no_floor'
        ? 'Tabloya girmek için en az bir katı geçmek gerekiyor.'
        : state.reason === 'unranked'
          ? 'Geliştirme ayarlarıyla oynanan seferler sayılmaz.'
          : 'Seferde tabloya yazılabilecek bir kahraman yok.';
      break;
    case 'failed':
      line = 'Sefer şu an liderlik tablosuna yazılamadı';
      sub = 'Oyun sunucusuna ya da kayıt defterine ulaşamadık. Sayıların bu ekranda duruyor.';
      break;
  }

  return (
    <Panel className={`rec-result ${className}`} aria-live="polite">
      <div className="rec-result-text">
        <span className="rec-result-rank">{line}</span>
        {sub && <span className="gu-label">{sub}</span>}
      </div>
      <RecordsLinks />
    </Panel>
  );
}

function getLocalInRun(summary: RunSummary): boolean {
  try {
    const id = getProfileId();
    return summary.players.some((p) => p.profileId === id);
  } catch {
    return false;
  }
}
