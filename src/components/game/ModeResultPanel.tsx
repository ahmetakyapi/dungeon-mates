'use client';

import { useEffect, useState } from 'react';
import type { RunSummary } from '../../../shared/types';
import {
  CURSES, CURSE_ORDER, CURSE_REWARD_PER_HEAT, DUEL_TEAM_INFO, HORDE_WAVES, curseShards, formatRushDelta, formatRushTime, TIMERUSH_FLOORS,
} from '../../../shared/types';
import { applyModeResult, loadModeRecords, saveModeRecords, type ModeRecordOutcome } from '@/lib/mode-records';
import { formatCount, formatDuration } from '@/lib/format';
import { Chip, Panel, Icon } from './ui';

type ModeResultPanelProps = { summary: RunSummary | null };

/**
 * Oyun sonunda moda özel sonuç: Kuşatma'nın dalgaları, Hız Koşusu'nun ara
 * zamanları (rekora göre) ve Lanetli Sefer'in ısısı. Sayılar sunucunun özetinden
 * (`RunSummary.modeResult`); rekor yerel ve sefer başına bir kez işlenir.
 */
export function ModeResultPanel({ summary }: ModeResultPanelProps) {
  const [outcome, setOutcome] = useState<ModeRecordOutcome | null>(null);
  const result = summary?.modeResult;

  useEffect(() => {
    if (!summary?.modeResult) return;
    const records = loadModeRecords();
    const out = applyModeResult(records, summary);
    if (out.after !== records) saveModeRecords(out.after);
    // Aynı özet yeniden çizilirse (ör. sekme dönüşü) önceki karşılaştırma korunur.
    setOutcome((prev) => (prev && out.after === records ? prev : out));
  }, [summary]);

  if (!summary || !result) return null;

  if (result.kind === 'horde') {
    const before = outcome?.before;
    return (
      <Panel className="gu-mode-result p-4 sm:p-5" data-testid="mode-result">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="gu-h" style={{ color: '#fdba74' }}>Kuşatma Sonucu</h3>
          {outcome?.newBest && <Chip color="var(--gu-gold)" solid><Icon name="trophy" size={16} />Yeni Rekor</Chip>}
        </div>
        <div className="gu-mode-stats">
          <div className="gu-mode-stat"><b>{result.wavesCleared}<span className="text-[0.6em] text-[color:var(--gu-mute)]"> / {HORDE_WAVES}</span></b><span>Dayanılan Dalga</span></div>
          <div className="gu-mode-stat"><b>{formatDuration(result.timeSec)}</b><span>Süre</span></div>
          <div className="gu-mode-stat"><b>{formatCount(result.kills)}</b><span>Kuşatmada Öldürülen</span></div>
          <div className="gu-mode-stat">
            <b>{before && before.hordeBestWaves > 0 ? before.hordeBestWaves : '—'}</b>
            <span>Önceki Rekor</span>
          </div>
        </div>
      </Panel>
    );
  }

  if (result.kind === 'timerush') {
    const pb = outcome?.before.rushBestSplits ?? [];
    const gold = outcome?.before.rushBestSegments ?? [];
    const rows = Array.from({ length: TIMERUSH_FLOORS }, (_, i) => {
      const split = result.splitsMs[i];
      const seg = split !== undefined ? split - (i > 0 ? result.splitsMs[i - 1] : 0) : undefined;
      const delta = split !== undefined && pb[i] ? split - pb[i] : null;
      const goldSeg = seg !== undefined && gold[i] ? seg < gold[i] : false;
      return { i, split, seg, delta, goldSeg };
    });
    const finished = !result.timedOut && summary.outcome === 'victory';
    return (
      <Panel className="gu-mode-result p-4 sm:p-5" data-testid="mode-result">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="gu-h" style={{ color: '#67e8f9' }}>Hız Koşusu Sonucu</h3>
          {outcome?.newBest && <Chip color="var(--gu-gold)" solid><Icon name="trophy" size={16} />Yeni Rekor</Chip>}
        </div>
        <div className="gu-mode-stats">
          <div className="gu-mode-stat"><b>{finished ? formatRushTime(result.timeMs) : '—'}</b><span>{finished ? 'Toplam Süre' : result.timedOut ? 'Süre Doldu' : 'Bitmedi'}</span></div>
          <div className="gu-mode-stat"><b>{formatRushTime(result.remainingMs)}</b><span>Kalan Saat</span></div>
          <div className="gu-mode-stat"><b>{result.splitsMs.length} / {TIMERUSH_FLOORS}</b><span>Geçilen Kat</span></div>
          <div className="gu-mode-stat"><b>{outcome?.before.rushBestMs ? formatRushTime(outcome.before.rushBestMs) : '—'}</b><span>Önceki Rekor</span></div>
        </div>
        <table className="gu-splits">
          <thead>
            <tr><th>Kat</th><th className="text-right">Kat Süresi</th><th className="text-right">Ara Zaman</th><th className="text-right">Rekora Göre</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.i}>
                <td>Kat {r.i + 1}</td>
                <td className={`num ${r.goldSeg ? 'good' : ''}`}>{r.seg !== undefined ? formatRushTime(r.seg) : '—'}</td>
                <td className="num">{r.split !== undefined ? formatRushTime(r.split) : '—'}</td>
                <td className={`num ${r.delta === null ? '' : r.delta <= 0 ? 'good' : 'bad'}`}>{r.delta === null ? '—' : formatRushDelta(r.delta)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
    );
  }

  // [duel] Düello: skor, takımlar ve kişi başına yere seriş / düşüş / hasar.
  if (result.kind === 'duel') {
    const win = DUEL_TEAM_INFO[result.winner];
    return (
      <Panel className="gu-mode-result p-4 sm:p-5" data-testid="mode-result">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="gu-h" style={{ color: win.color }}>{win.name} Kazandı</h3>
          <Chip color={win.color}>{result.format === 1 ? 'Düello 1v1' : 'Düello 2v2'} · {result.rounds} Raunt</Chip>
        </div>
        <div className="gu-mode-stats">
          <div className="gu-mode-stat"><b style={{ color: DUEL_TEAM_INFO[0].color }}>{result.scores[0]}</b><span>{DUEL_TEAM_INFO[0].name}</span></div>
          <div className="gu-mode-stat"><b style={{ color: DUEL_TEAM_INFO[1].color }}>{result.scores[1]}</b><span>{DUEL_TEAM_INFO[1].name}</span></div>
        </div>
        <table className="gu-splits">
          <thead>
            <tr><th>Oyuncu</th><th className="text-right">Yere Seriş</th><th className="text-right">Düşüş</th><th className="text-right">Hasar</th></tr>
          </thead>
          <tbody>
            {summary.players.map((p) => {
              const team = result.teams[p.playerId];
              const st = result.stats[p.playerId];
              if (team === undefined || !st) return null;
              return (
                <tr key={p.playerId}>
                  <td style={{ color: DUEL_TEAM_INFO[team].color }}>{p.name}</td>
                  <td className="num">{st.kills}</td>
                  <td className="num">{st.deaths}</td>
                  <td className="num">{formatCount(st.damage)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Panel>
    );
  }

  // Lanetli Sefer
  const names = CURSE_ORDER.filter((id) => (result.curses[id] ?? 0) > 0);
  const bonus = curseShards(result.heat, summary.party.floorsCleared, summary.outcome === 'victory');
  return (
    <Panel className="gu-mode-result p-4 sm:p-5" data-testid="mode-result">
      <h3 className="gu-h" style={{ color: '#f0abfc' }}>Lanetli Sefer Sonucu</h3>
      <div className="gu-mode-stats">
        <div className="gu-mode-stat"><b>{result.heat}</b><span>Isı</span></div>
        <div className="gu-mode-stat"><b>+%{Math.round(result.heat * CURSE_REWARD_PER_HEAT * 100)}</b><span>Ödül Artışı</span></div>
        <div className="gu-mode-stat"><b className="text-[#7fd6ff]">+{formatCount(bonus)}</b><span>Lanet Altını</span></div>
      </div>
      {names.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {names.map((id) => (
            <Chip key={id} color={CURSES[id].color}>{CURSES[id].name}{(result.curses[id] ?? 0) > 1 ? ` ${result.curses[id]}` : ''}</Chip>
          ))}
        </div>
      ) : (
        <p className="gu-label">Lanetsiz indin: ödül artışı yok.</p>
      )}
    </Panel>
  );
}
