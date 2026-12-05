'use client';

import type { CSSProperties } from 'react';
import { CLASS_STATS } from '../../../shared/types';
import type { RunSummary, PlayerRunStats } from '../../../shared/types';
import { formatCount } from '@/lib/format';
import { Panel, PixelIcon, CLASS_ICON, iconForEmoji } from './ui';

type RunSummaryPanelProps = {
  summary: RunSummary;
  localPlayerId: string;
};

type Column = { key: string; label: string; title: string; value: (p: PlayerRunStats) => number };

const COLUMNS: Column[] = [
  { key: 'dealt', label: 'Hasar', title: 'Verilen hasar', value: (p) => p.damageDealt },
  { key: 'taken', label: 'Alınan', title: 'Alınan hasar', value: (p) => p.damageTaken },
  { key: 'kills', label: 'Öldürme', title: 'Öldürülen canavar', value: (p) => p.kills },
  { key: 'heal', label: 'İyileştirme', title: 'Yapılan iyileştirme', value: (p) => p.healingDone },
  { key: 'revive', label: 'Diriltme', title: 'Diriltilen yoldaş', value: (p) => p.revives },
  { key: 'gold', label: 'Altın', title: 'Toplanan altın', value: (p) => p.goldCollected },
  { key: 'combo', label: 'Kombo', title: 'Tetiklenen Kırılma ve Patlama', value: (p) => p.combosTriggered },
];

/**
 * End-of-run table: one row per player, the server's numbers as they are, and
 * the awards the server handed out. In a party the best value in each column is
 * highlighted; solo shows the single row as a list.
 */
export function RunSummaryPanel({ summary, localPlayerId }: RunSummaryPanelProps) {
  const { players, awards } = summary;
  const isParty = players.length > 1;
  // Solo has no revive column worth a slot.
  const columns = isParty ? COLUMNS : COLUMNS.filter((c) => c.key !== 'revive');

  return (
    <section className="flex w-full flex-col gap-4" aria-label="Sefer istatistikleri">
      {awards.length > 0 && (
        <div>
          <h3 className="gu-display mb-2 text-[26px] text-[color:var(--gu-gold)]">Ödüller</h3>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {awards.map((award) => (
              <Panel as="li" key={award.id} tone="gold" flat className="flex items-center gap-3 px-3 py-2.5">
                <span className="gu-avatar" style={{ ['--c' as string]: 'var(--gu-gold)' } as CSSProperties}>
                  <PixelIcon name={iconForEmoji(award.emoji)} size={24} />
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
        <h3 className="gu-display mb-2 text-[26px] text-[color:var(--gu-torch)]">
          {isParty ? 'Takım İstatistikleri' : 'Senin Seferin'}
        </h3>

        {!isParty && players[0] && (
          <dl className="grid gap-x-8 sm:grid-cols-2">
            {columns.map((c) => (
              <div key={c.key} className="gu-stat">
                <dt>{c.title}</dt>
                <dd>{formatCount(c.value(players[0]))}</dd>
              </div>
            ))}
          </dl>
        )}

        {isParty && (
          <>
            <div className="-mx-1 overflow-x-auto px-1">
              <table className="gu-table">
                <thead>
                  <tr>
                    <th scope="col">Oyuncu</th>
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
                            {cls && <PixelIcon name={CLASS_ICON[p.playerClass]} size={12} />}
                            <span className="max-w-[130px] truncate text-[color:var(--gu-parch)]">{p.name}</span>
                            <span className="gu-num text-[13px] font-medium text-[color:var(--gu-mute)]">Sv {p.level}</span>
                            {isLocal && <span className="text-[13px] font-medium text-[color:var(--gu-torch)]">Sen</span>}
                          </span>
                        </td>
                        {columns.map((c) => {
                          const v = c.value(p);
                          const best = v > 0 && players.every((o) => c.value(o) <= v);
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
