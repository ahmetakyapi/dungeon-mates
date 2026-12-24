'use client';

import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { hudBand, writeHudColumn } from '@/game/renderer/hudBand';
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

/** Girişteki üç adımın açık kaldığı süre (ms). */
const PUZZLE_STEPS_MS = 7000;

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
  const cardRef = useRef<HTMLDivElement | null>(null);
  // Giriş adımları `PUZZLE_STEPS_MS` sonra tek satıra katlanır: okunmuştur, kart odanın üst sırasını örtmesin.
  const [folded, setFolded] = useState(false);
  useEffect(() => {
    setFolded(false);
    if (s.status !== PUZZLE_IDLE) return;
    const t = setTimeout(() => setFolded(true), PUZZLE_STEPS_MS);
    return () => clearTimeout(t);
  }, [s.status, room.id]);
  // [puzzle-text] (9 Ara 2026): kart üst bandın altından sarkıyor ve başlangıç taşını, "Buradan Başla" etiketini
  // örtüyordu. Koç kartı gibi kameraya bildirilir (`hudBand.card`): kahraman ve odası kartın altına iner.
  useEffect(() => {
    const el = cardRef.current;
    writeHudColumn(hudBand.card, el && el.getBoundingClientRect().top < window.innerHeight * 0.4 ? el : null);
    hudBand.version++;
    return () => { writeHudColumn(hudBand.card, null); hudBand.version++; };
  }, [s.status, room.id, folded]);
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
      ref={cardRef}
      className="pz-status flex w-full justify-center"
    >
      <Panel hud tone={tone} className="w-[380px] max-w-full px-3 pb-2 pt-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="flex min-w-0 items-center gap-2">
            <Icon name={KIND_ICON[l.kind] ?? 'help'} size={16} color={timing ? 'var(--gu-danger-hi)' : 'var(--gu-torch)'} />
            <span className="gu-display truncate text-[18px] text-[color:var(--gu-parch)]">{info.name}</span>
          </span>
          {/* Dar kartta (dik telefon) çip kısalır: oda adı kırpılmasın. */}
          <Chip color={timing ? '#f87171' : '#5ec8f0'}><span>{timing ? 'Zamanlama' : 'Bulmaca'}<span className="max-[480px]:hidden"> Odası</span></span></Chip>
        </div>

        {/* [puzzle-ux] Girişte üç adım: nerede başlar, ne yapılır, ne kazanılır. Oyuncu odanın bir bulmaca
            olduğunu anlamıyordu (8 Ara 2026, sahibi). İstemeyen geçer: oda merdiveni kilitlemez. */}
        {s.status === PUZZLE_IDLE && folded && (
          <p className="mt-0.5 text-[14px] leading-snug text-[color:var(--gu-parch)]">
            <b className="font-semibold text-[#c8f1ff]">Parlayan taşa bas</b>
            <span className="text-[color:var(--gu-dim)]"> · istemezsen geç</span>
          </p>
        )}
        {s.status === PUZZLE_IDLE && !folded && (
          <motion.ol
            key="idle"
            className="mt-1 space-y-1 text-[14px] leading-snug text-[color:var(--gu-parch)]"
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3 }}
          >
            <li className="flex items-start gap-2">
              <span className="gu-num mt-px grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full bg-[#5ec8f0] text-[12px] font-bold text-[#08121c]">1</span>
              <span><b className="font-semibold text-[#c8f1ff]">Parlayan taşa bas</b>, oda başlasın</span>
            </li>
            <li className="flex items-start gap-2">
              <span className="gu-num mt-px grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full bg-[color:var(--gu-torch)] text-[12px] font-bold text-[#1a1208]">2</span>
              <span>{info.rule}</span>
            </li>
            {/* [small-phone] Kısa dik ekranda iki adım: ödül adımı kartı kahramanın üstüne indiriyordu. */}
            <li className="flex items-start gap-2 [@media(max-width:639px)_and_(max-height:699px)]:hidden">
              <span className="gu-num mt-px grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full bg-[#facc15] text-[12px] font-bold text-[#1a1208]">3</span>
              <span>{timing ? 'Hızlı ve hasarsız bitir' : 'Hızlı ve hatasız bitir'}: <b className="font-semibold" style={{ color: PUZZLE_TIER_COLORS[3] }}>Altın Sandık</b></span>
            </li>
            <li className="gu-label flex items-center gap-1.5 pl-[26px] [@media(max-width:639px)_and_(max-height:699px)]:hidden text-[13px] text-[color:var(--gu-dim)]">
              İstemezsen geç, yolun açık
            </li>
          </motion.ol>
        )}

        {s.status === PUZZLE_ACTIVE && (
          <motion.div key="active" initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.25 }}>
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
          </motion.div>
        )}

        {s.status === PUZZLE_WON && (
          <motion.p
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ type: 'spring', stiffness: 380, damping: 22 }} className="mt-0.5 flex items-center gap-2 text-[15px] font-semibold" style={{ color: PUZZLE_TIER_COLORS[s.tier] }}>
            <Icon name="chest" size={16} color={PUZZLE_TIER_COLORS[s.tier]} />
            {PUZZLE_TIER_NAMES[s.tier]} Sandık Açıldı
            <span className="gu-num text-[13px] font-medium text-[color:var(--gu-dim)]">
              {((s.done - s.t0) / TICK_RATE).toFixed(1)} sn{timing ? ` · ${s.hits} vuruş` : ''}{s.miss > 0 ? ` · ${s.miss} yanlış` : ''}
            </span>
          </motion.p>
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
