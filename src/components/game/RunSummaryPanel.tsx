'use client';

import type { CSSProperties } from 'react';
import { CLASS_STATS, playerScore } from '../../../shared/types';
import type { RunSummary, PlayerRunStats } from '../../../shared/types';
import { formatCount } from '@/lib/format';
import { Panel, Icon, iconForEmoji } from './ui';
import { ClassPortrait } from '@/components/landing/ClassPortrait';

type RunSummaryPanelProps = {
  summary: RunSummary;
  localPlayerId: string;
};

type Column = { key: string; label: string; title: string; value: (p: PlayerRunStats) => number };

// [leaderboard] Elit, düşüş ve skor sütunları; skor shared/leaderboard.ts → playerScore (sunucu sayaçlarından).
const COLUMNS: Column[] = [
  { key: 'kills', label: 'Canavar', title: 'Öldürülen canavar', value: (p) => p.kills },
  { key: 'elite', label: 'Elit', title: 'Öldürülen elit ve şampiyon', value: (p) => p.eliteKills },
  { key: 'dealt', label: 'Hasar', title: 'Verilen hasar', value: (p) => p.damageDealt },
  { key: 'taken', label: 'Alınan', title: 'Alınan hasar', value: (p) => p.damageTaken },
  { key: 'heal', label: 'İyileştirme', title: 'Yapılan iyileştirme', value: (p) => p.healingDone },
  { key: 'revive', label: 'Kaldırma', title: 'Yerden kaldırılan yoldaş', value: (p) => p.revives },
  { key: 'deaths', label: 'Düşüş', title: 'Yere düşme', value: (p) => p.deaths },
  { key: 'gold', label: 'Altın', title: 'Toplanan altın', value: (p) => p.goldCollected },
  { key: 'combo', label: 'Kombo', title: 'Tetiklenen Kırılma ve Patlama', value: (p) => p.combosTriggered },
];

/** Düşüşte az olan iyidir: "en iyi" vurgusu bu sütunlarda verilmez. */
const NO_BEST = new Set(['taken', 'deaths']);

/**
 * End-of-run table: one row per player, the server's numbers as they are, and
 * the awards the server handed out. In a party the best value in each column is
 * highlighted; solo shows the single row as a list.
 */
export function RunSummaryPanel({ summary, localPlayerId }: RunSummaryPanelProps) {
  const { players, awards } = summary;
  const isParty = players.length > 1;
  // Solo has no revive column worth a slot, and the kill count already sits in
  // the game-over tiles right above (it was listed twice).
  const columns = isParty ? COLUMNS : COLUMNS.filter((c) => c.key !== 'revive' && c.key !== 'kills');
  const floors = summary.party?.floorsCleared ?? 0;
  const scoreOf = (p: PlayerRunStats) => playerScore(p, floors, summary.outcome === 'victory', summary.difficulty);
  const bestScore = Math.max(0, ...players.map(scoreOf));

  return (
    <section className="flex w-full flex-col gap-4" aria-label="Sefer istatistikleri">
      {awards.length > 0 && (
        <div>
          <h3 className="gu-h mb-3">Seferin Ödülleri</h3>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {awards.map((award) => (
              <Panel as="li" key={award.id} tone="gold" flat className="flex items-center gap-3 px-3 py-2.5">
                <span className="gu-avatar" style={{ ['--c' as string]: 'var(--gu-gold)' } as CSSProperties}>
                  <Icon name={iconForEmoji(award.emoji)} size={24} />
                </span>
                <span className="min-w-0">
                  <span className="block text-[15.5px] font-semibold text-[color:var(--gu-gold)]">{award.title}</span>
                  <span className="block text-[14px] leading-snug text-[color:var(--gu-parch)]">
                    {isParty && <strong className="font-semibold">{award.playerName}</strong>}
                    {isParty ? ' · ' : ''}{award.detail}
                  </span>
                </span>
              </Panel>
            ))}
          </ul>
        </div>
      )}

      <Panel className="p-4 sm:p-5">
        <h3 className="gu-h mb-3">
          {isParty ? 'Takım İstatistikleri' : 'Senin Seferin'}
        </h3>

        {!isParty && players[0] && (
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
          <div className="flex items-center gap-3 sm:flex-col sm:items-center sm:pt-1">
            <ClassPortrait cls={players[0].playerClass} height={72} still />
            <span className="gu-label">{CLASS_STATS[players[0].playerClass]?.label} · Sv {players[0].level}</span>
          </div>
          <dl className="grid flex-1 gap-x-8 sm:grid-cols-2 lg:grid-cols-3">
            <div className="gu-stat">
              <dt>Seferin skoru</dt>
              <dd>{formatCount(scoreOf(players[0]))}</dd>
            </div>
            {columns.map((c) => (
              <div key={c.key} className="gu-stat">
                <dt>{c.title}</dt>
                <dd>{formatCount(c.value(players[0]))}</dd>
              </div>
            ))}
          </dl>
          </div>
        )}

        {isParty && (
          <>
            <div className="-mx-1 overflow-x-auto px-1">
              <table className="gu-table">
                <thead>
                  <tr>
                    <th scope="col">Oyuncu</th>
                    <th scope="col" title="Kişisel skor (liderlik tablosu)">Skor</th>
                    {columns.map((c) => (
                      <th key={c.key} scope="col" title={c.title}>{c.label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {players.map((p) => {
                    const cls = CLASS_STATS[p.playerClass];
                    const isLocal = p.playerId === localPlayerId;
                    return (
                      <tr key={p.playerId} data-me={isLocal ? '' : undefined}>
                        <td style={{ fontFamily: 'inherit' }}>
                          <span className="flex items-center gap-2 font-semibold" style={{ color: cls?.color }}>
                            <span className="shrink-0" aria-hidden><ClassPortrait cls={p.playerClass} height={34} still greetOnMount={false} /></span>
                            <span className="flex min-w-0 flex-col">
                              <span className="flex items-center gap-2">
                                <span className="max-w-[130px] truncate text-[color:var(--gu-parch)]">{p.name}</span>
                                {isLocal && <span className="text-[13px] font-medium text-[color:var(--gu-torch)]">Sen</span>}
                                {p.isBot && <span className="text-[13px] font-medium text-[color:var(--gu-mute)]">Bot</span>}
                              </span>
                              <span className="gu-num text-[13px] font-medium text-[color:var(--gu-mute)]">{cls?.label} · Sv {p.level}</span>
                            </span>
                          </span>
                        </td>
                        <td data-best={scoreOf(p) > 0 && scoreOf(p) === bestScore ? '' : undefined}>{formatCount(scoreOf(p))}</td>
                        {columns.map((c) => {
                          const v = c.value(p);
                          const best = !NO_BEST.has(c.key) && v > 0 && players.every((o) => c.value(o) <= v);
                          return <td key={c.key} data-best={best ? '' : undefined}>{formatCount(v)}</td>;
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="gu-label mt-2">Altın renkli sayı, o sütunun en iyisi.</p>
          </>
        )}
      </Panel>
    </section>
  );
}
