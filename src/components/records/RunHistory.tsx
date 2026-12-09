'use client';

import { useState } from 'react';
import { CLASS_ICON, Icon } from '@/components/game/ui';
import { formatCount, formatDuration } from '@/lib/format';
import { floorHeading } from '@/lib/floor-label';
import type { ProfileRun } from '@/lib/leaderboard-store';
import {
  className, classColor, difficultyColor, difficultyName, modeName, partyLabel, shortDate,
} from './records-format';

/**
 * "Geçmiş Maçlar": profilin seferleri, yeniden eskiye. İlk sayfa sunucuda
 * çizilir; "Daha Fazla" `/api/runs?profile=` ile sıradaki sayfayı ekler.
 */
export function RunHistory({ profileId, initial, pageSize }: { profileId: string; initial: ProfileRun[]; pageSize: number }) {
  const [runs, setRuns] = useState(initial);
  const [more, setMore] = useState(initial.length >= pageSize);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  const loadMore = async () => {
    setLoading(true);
    setFailed(false);
    try {
      const res = await fetch(`/api/runs?${new URLSearchParams({ profile: profileId, offset: String(runs.length) })}`, { cache: 'no-store' });
      if (!res.ok) throw new Error(String(res.status));
      const body = (await res.json()) as { runs?: ProfileRun[] };
      const page = Array.isArray(body.runs) ? body.runs : [];
      const seen = new Set(runs.map((r) => r.runId));
      setRuns([...runs, ...page.filter((r) => !seen.has(r.runId))]);
      setMore(page.length >= pageSize);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <ol className="rec-runs">
        {runs.map((r) => (
          <li key={r.runId} className="rec-run" data-outcome={r.outcome}>
            <span className="rec-cls" style={{ color: classColor(r.playerClass) }} aria-hidden>
              <Icon name={CLASS_ICON[r.playerClass] ?? 'sword'} size={22} />
            </span>
            <span className="rec-who">
              <span className="rec-run-title">
                <span className="rec-outcome">{r.outcome === 'victory' ? 'Zafer' : 'Yenilgi'}</span>
                {' · '}{modeName(r.mode)} · {floorHeading(r.mode, r.floorReached)}
              </span>
              <span className="rec-meta rec-meta--wrap">
                {className(r.playerClass)} Sv {r.level} · {partyLabel(r.partySize)} · <span style={{ color: difficultyColor(r.difficulty) }}>{difficultyName(r.difficulty)}</span> · {formatDuration(r.durationS)} · {shortDate(r.at)}
              </span>
              {r.mates.length > 0 && (
                <span className="rec-mates">
                  Yanında:{' '}
                  {r.mates.map((m, i) => (
                    <span key={m.profileId}>
                      {i > 0 && ', '}
                      <a href={`/profile/${m.profileId}`} className="rec-mate" style={{ textDecorationColor: classColor(m.playerClass) }}>{m.name}</a>
                      <span className="rec-mate-cls"> ({className(m.playerClass)})</span>
                    </span>
                  ))}
                </span>
              )}
            </span>
            <span className="rec-run-nums">
              <span><b className="gu-num">{formatCount(r.score)}</b> puan</span>
              <span><b className="gu-num">{formatCount(r.kills)}</b> canavar</span>
            </span>
          </li>
        ))}
      </ol>
      {(more || failed) && (
        <div className="rec-more">
          {failed && <p className="gu-text" role="status">Sıradaki maçlar yüklenemedi. Yeniden dene.</p>}
          <button type="button" className="gu-btn" data-variant="quiet" onClick={loadMore} disabled={loading}>
            {loading ? 'Yükleniyor…' : 'Daha Fazla'}
          </button>
        </div>
      )}
    </>
  );
}
