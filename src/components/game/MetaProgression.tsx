'use client';

import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import {
  META_UPGRADES,
  loadMeta,
  saveMeta,
  buyUpgrade,
  canAfford,
  rankOf,
  upgradeCost,
  type MetaState,
  type MetaUpgradeId,
} from '@/lib/meta-progression';
import { BOSS_RUSH_FLOORS, STORY_FLOORS, dailyKey } from '../../../shared/types';
import { Button, Icon, Modal, Panel, iconForEmoji } from './ui';

const SHARD = '#8fc6ff';

/** Today's daily result, or how many days have been played. */
function dailyLabel(meta: MetaState): string {
  const today = meta.daily[dailyKey()];
  if (today) return today.outcome === 'victory' ? 'Bugün: Zafer' : `Bugün: Kat ${today.floors}`;
  const days = Object.keys(meta.daily).length;
  return days > 0 ? `${days} gün oynandı` : '—';
}

/**
 * Between-run upgrade panel. Shards earned from finished runs are spent here, which
 * is what makes a failed run still feel like progress — the core retention loop for
 * a browser roguelite.
 */
export function MetaProgression({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [meta, setMeta] = useState<MetaState | null>(null);

  // localStorage is only readable on the client, so load after mount.
  useEffect(() => {
    if (open) setMeta(loadMeta());
  }, [open]);

  const handleBuy = useCallback((id: MetaUpgradeId) => {
    setMeta((prev) => {
      if (!prev) return prev;
      const next = buyUpgrade(prev, id);
      if (next !== prev) saveMeta(next);
      return next;
    });
  }, []);

  const upgradeIds = Object.keys(META_UPGRADES) as MetaUpgradeId[];
  const firstTier = upgradeIds.filter((id) => META_UPGRADES[id].tier !== 2);
  const secondTier = upgradeIds.filter((id) => META_UPGRADES[id].tier === 2);

  return (
    <Modal open={open && meta !== null} onClose={onClose} labelledBy="meta-title" width={720} z={60}>
      {meta && (
        <Panel size="lg" className="flex max-h-[calc(100dvh-32px)] flex-col">
          <header className="flex items-start justify-between gap-4 border-b border-[color:var(--gu-line)] px-5 pb-4 pt-5 sm:px-6">
            <div className="flex min-w-0 flex-col gap-1.5">
              <h2 id="meta-title" className="gu-title gu-title--md">Kadim Kalıntılar</h2>
              <p className="gu-lede text-[15px]">
                Her sefer kalıcı güç bırakır. Kadim altını harca, bir sonraki inişe daha hazır başla.
              </p>
            </div>
            <Button variant="quiet" size="sm" iconOnly onClick={onClose} aria-label="Kapat">
              <Icon name="x" size={18} />
            </Button>
          </header>

          <div className="flex min-h-0 flex-col gap-5 overflow-y-auto px-5 py-5 sm:px-6">
            {/* Currency + lifetime stats */}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <StatTile label="Kadim Altın" value={meta.shards} color={SHARD} icon="gem" />
              <StatTile label="En İyi Kat" value={`${meta.bestFloor}/${STORY_FLOORS}`} />
              <StatTile label="Sefer" value={meta.totalRuns} />
              <StatTile label="Zafer" value={meta.victories} />
            </div>

            {/* Mode records — only once there is something to show */}
            {(meta.bestEndless > 0 || meta.bestBossRush > 0 || Object.keys(meta.daily).length > 0) && (
              <div className="grid gap-2 sm:grid-cols-3">
                <StatTile small label="Sonsuz Derinlik" value={meta.bestEndless > 0 ? `Derinlik ${meta.bestEndless}` : '—'} />
                <StatTile small label="Boss Koşusu" value={meta.bestBossRush > 0 ? `${meta.bestBossRush}/${BOSS_RUSH_FLOORS.length} Boss` : '—'} />
                <StatTile small label="Günlük Sefer" value={dailyLabel(meta)} />
              </div>
            )}

            <UpgradeGroup title="Birinci Kademe" ids={firstTier} meta={meta} onBuy={handleBuy} />
            {secondTier.length > 0 && (
              <UpgradeGroup title="İkinci Kademe" ids={secondTier} meta={meta} onBuy={handleBuy} />
            )}

            {meta.totalRuns === 0 && (
              <p className="gu-label text-center">
                Henüz bir sefer tamamlamadın. İlk inişini yap, kadim altın burada birikmeye başlasın.
              </p>
            )}
          </div>
        </Panel>
      )}
    </Modal>
  );
}

function UpgradeGroup({ title, ids, meta, onBuy }: { title: string; ids: MetaUpgradeId[]; meta: MetaState; onBuy: (id: MetaUpgradeId) => void }) {
  return (
    <section className="flex flex-col gap-2" aria-label={title}>
      <h3 className="gu-h">{title}</h3>
      <ul className="flex flex-col gap-2">
        {ids.map((id) => {
          const def = META_UPGRADES[id];
          const rank = rankOf(meta, id);
          const maxed = rank >= def.maxRank;
          const cost = upgradeCost(meta, id);
          const affordable = canAfford(meta, id);
          const color = maxed ? 'var(--gu-good)' : 'var(--gu-gold)';
          return (
            <li key={id} className="gu-well flex items-center gap-3 p-3">
              <span className="gu-avatar shrink-0" style={{ ['--c' as string]: color, width: 40, height: 40 } as CSSProperties}>
                <Icon name={iconForEmoji(def.emoji)} size={22} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                  <span className="text-[15.5px] font-semibold text-[color:var(--gu-parch)]">{def.name}</span>
                  {/* Rank pips read faster than "3/5" at a glance */}
                  <span className="gu-rank" style={{ ['--c' as string]: color } as CSSProperties} aria-label={`Derece ${rank}/${def.maxRank}`}>
                    {Array.from({ length: def.maxRank }).map((_, i) => (
                      <i key={i} data-on={i < rank ? '' : undefined} />
                    ))}
                  </span>
                </div>
                <p className="mt-0.5 text-[14px] leading-snug text-[color:var(--gu-dim)]">{def.description}</p>
              </div>
              {maxed ? (
                <span className="flex shrink-0 items-center gap-1.5 px-2 text-[14px] font-semibold text-[color:var(--gu-good)]">
                  <Icon name="check" size={16} /> Tam
                </span>
              ) : (
                <Button
                  variant={affordable ? 'ember' : 'stone'}
                  size="sm"
                  className="shrink-0"
                  onClick={() => onBuy(id)}
                  disabled={!affordable}
                  aria-label={`${def.name}: ${cost} kadim altın`}
                >
                  <span className="gu-figure">{cost}</span>
                  <Icon name="gem" size={15} color={affordable ? undefined : SHARD} />
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function StatTile({ label, value, color, icon, small = false }: { label: string; value: string | number; color?: string; icon?: 'gem'; small?: boolean }) {
  return (
    <div className="gu-well flex flex-col gap-1 px-3 py-2.5">
      <span className="gu-label">{label}</span>
      <span className={`gu-figure flex items-center gap-1.5 ${small ? 'text-[15px]' : 'text-[20px]'}`} style={{ color: color ?? 'var(--gu-parch)' }}>
        {icon && <Icon name={icon} size={16} />}
        {value}
      </span>
    </div>
  );
}
