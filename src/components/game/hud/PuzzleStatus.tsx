'use client';

import { motion } from 'framer-motion';
import {
  PUZZLE_ACTIVE,
  PUZZLE_FAILED,
  PUZZLE_IDLE,
  PUZZLE_INFO,
  PUZZLE_MAX_MISSES,
  PUZZLE_TIER_COLORS,
  PUZZLE_TIER_NAMES,
  PUZZLE_WON,
  TICK_RATE,
  collapseDuration,
} from '../../../../shared/types';
import type { DungeonRoom, PuzzleState } from '../../../../shared/types';
import { Bar, Chip, Panel, Icon, type IconName } from '../ui';

type PuzzleStatusProps = {
  room: DungeonRoom;
  state: PuzzleState;
  tick: number;
};

const KIND_ICON: Record<string, IconName> = {
  plates: 'target', blocks: 'rock', braziers: 'flame', mirror: 'gem', memory: 'eye',
  spikes: 'trap', flames: 'flame', boulders: 'rock', collapse: 'down', turret: 'eye',
};

/** Bir odanın ilerleme satırı: türün kendi sayacı. */
function progressLabel(room: DungeonRoom, s: PuzzleState): string | null {
  const kind = room.puzzle?.kind;
  switch (kind) {
    case 'plates': return `Taş ${s.prog}/${s.need}`;
    case 'blocks': return `Blok ${s.prog}/${s.need}`;
    case 'braziers': return `Mangal ${s.prog}/${s.need}`;
    case 'memory': return s.stage === 0 ? 'İzle' : `Sıra Sende ${s.prog}/${s.need}`;
    case 'turret': return `Sekme ${s.prog}/${s.need}`;
    default: return null;
  }
}

/**
 * Bulmaca odasının HUD şeridi: adı ve kuralı girişte, başlayınca süre ve
 * sayaç, bitince sandığın kademesi. Odada durduğun sürece görünür.
 */
export function PuzzleStatus({ room, state: s, tick }: PuzzleStatusProps) {
  const l = room.puzzle;
  if (!l) return null;
  const info = PUZZLE_INFO[l.kind];
  const timing = info.family === 'timing';
  const total = l.kind === 'collapse' ? collapseDuration(l) : info.limitSec * TICK_RATE;
  const left = s.status === PUZZLE_ACTIVE && s.end > 0 ? Math.max(0, s.end - tick) : 0;
  const seconds = Math.ceil(left / TICK_RATE);
  const progress = s.status === PUZZLE_ACTIVE ? progressLabel(room, s) : null;
  const usesMisses = l.kind === 'braziers' || l.kind === 'memory';
  const tone = s.status === PUZZLE_WON ? 'gold' : s.status === PUZZLE_FAILED ? 'stone' : timing ? 'danger' : 'ember';

  return (
    <motion.div
      key={`puzzle-${room.id}`}
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      role="status"
    >
      <Panel hud tone={tone} className="w-[min(380px,calc(100vw-32px))] px-3 pb-2 pt-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="flex min-w-0 items-center gap-2">
            <Icon name={KIND_ICON[l.kind] ?? 'help'} size={16} color={timing ? 'var(--gu-danger-hi)' : 'var(--gu-torch)'} />
            <span className="gu-display truncate text-[18px] text-[color:var(--gu-parch)]">{info.name}</span>
          </span>
          <Chip color={timing ? '#f87171' : '#5ec8f0'}>{timing ? 'Zamanlama' : 'Bulmaca'}</Chip>
        </div>

        {s.status === PUZZLE_IDLE && (
          <>
            <p className="mt-0.5 text-[14px] leading-snug text-[color:var(--gu-parch)]">{info.rule}</p>
            <p className="gu-label mt-1 flex items-center gap-1.5">
              <Icon name="spark" size={14} color="#5ec8f0" />
              Başlamak için parlayan taşa bas · ödül sandığı hıza ve hasarsızlığa göre
            </p>
          </>
        )}

        {s.status === PUZZLE_ACTIVE && (
          <>
            {/* Telefonda süren odada kural saklanır: panel sahayı örtmesin (girişte okundu). */}
            <p className="mt-0.5 hidden text-[13px] leading-snug text-[color:var(--gu-dim)] sm:block">{info.rule}</p>
            {total > 0 && (
              <div className="mt-1">
                <Bar value={left} max={total} color={seconds <= 5 ? '#ef4444' : timing ? '#f97316' : '#5ec8f0'} height={14} label="Kalan süre">
                  {l.kind === 'boulders' ? `Dayan ${seconds} sn` : `${seconds} sn`}
                </Bar>
              </div>
            )}
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[13px] font-semibold">
              {progress && <span className="gu-num text-[color:var(--gu-parch)]">{progress}</span>}
              {usesMisses && (
                <span className={`gu-num ${s.miss > 0 ? 'text-[color:var(--gu-danger-hi)]' : 'text-[color:var(--gu-dim)]'}`}>
                  Yanlış {s.miss}/{PUZZLE_MAX_MISSES}
                </span>
              )}
              {timing && (
                <span className={`gu-num ${s.hits > 0 ? 'text-[color:var(--gu-danger-hi)]' : 'text-[color:var(--gu-dim)]'}`}>
                  {s.hits === 0 ? 'Hasarsız' : `Vuruş ${s.hits}`}
                </span>
              )}
            </div>
          </>
        )}

        {s.status === PUZZLE_WON && (
          <p className="mt-0.5 flex items-center gap-2 text-[15px] font-semibold" style={{ color: PUZZLE_TIER_COLORS[s.tier] }}>
            <Icon name="chest" size={16} color={PUZZLE_TIER_COLORS[s.tier]} />
            {PUZZLE_TIER_NAMES[s.tier]} Sandık Açıldı
            <span className="gu-num text-[13px] font-medium text-[color:var(--gu-dim)]">
              {((s.done - s.t0) / TICK_RATE).toFixed(1)} sn{timing ? ` · ${s.hits} vuruş` : ''}{s.miss > 0 ? ` · ${s.miss} yanlış` : ''}
            </span>
          </p>
        )}

        {s.status === PUZZLE_FAILED && (
          <p className="mt-0.5 flex items-center gap-2 text-[14px] text-[color:var(--gu-dim)]">
            <Icon name="lock" size={16} color="#9ca3af" />
            Fırsat kaçtı, sandık mühürlendi. Yolun açık.
          </p>
        )}
      </Panel>
    </motion.div>
  );
}
