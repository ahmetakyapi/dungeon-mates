'use client';

import { useEffect, useRef, type CSSProperties, type RefObject } from 'react';
import { speak, speakScene } from '@/game/audio/narrator';
import { hudBand, writeHudColumn } from '@/game/renderer/hudBand';
import { ACTS, MONSTER_STATS, bossLore, isMiniBoss, type ActId, type MonsterType } from '../../../shared/types';

/**
 * Two short story beats that play over the game without stopping it (the
 * world never pauses for them, in co-op or solo): the act card on entering a
 * new act, and the moment a boss falls. Both sit under the HUD's top band,
 * take no keys (Space is the dodge, Enter the chat) and leave by themselves;
 * a tap on the card dismisses it early. Text: shared/lore.ts.
 */

const ACT_MS = 4800;
const FALL_MS = 5200;

/**
 * While a beat hangs from the top band, its bottom edge goes to `<html>` as `--story-beat-end`:
 * toasts that share the slot under the HUD band (challenge "Hedefe ulaşıldı")
 * step below the card instead of covering it. [camera-safe] The card also goes to
 * `hudBand.card` (as the coach card does), so the camera eases the local hero below it.
 */
function useBeatSlot(ref: RefObject<HTMLDivElement>): void {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const root = document.documentElement;
    const write = () => {
      const r = el.getBoundingClientRect();
      // Only a card hanging from the top band moves them (on a landscape phone it sits at the bottom).
      const top = r.top < window.innerHeight * 0.4;
      if (top) root.style.setProperty('--story-beat-end', `${Math.round(r.bottom)}px`);
      else root.style.removeProperty('--story-beat-end');
      writeHudColumn(hudBand.card, top ? el : null);
      root.dataset.storyBeat = '1';
      hudBand.beat = true;
      hudBand.version++;
    };
    write();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(write) : null;
    ro?.observe(el);
    window.addEventListener('resize', write);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', write);
      root.style.removeProperty('--story-beat-end');
      delete root.dataset.storyBeat;
      hudBand.beat = false;
      writeHudColumn(hudBand.card, null);
      hudBand.version++;
    };
  }, [ref]);
}

/** "Perde II · Derinlikler" — the act's name, its question, the line that turns it. */
export function ActCard({ act, onDone }: { act: ActId; onDone: () => void }) {
  const def = ACTS[act - 1];
  const ref = useRef<HTMLDivElement>(null);
  useBeatSlot(ref);
  useEffect(() => {
    const t = window.setTimeout(onDone, ACT_MS);
    return () => window.clearTimeout(t);
  }, [onDone]);
  // The narrator names the act and asks its question (if the device speaks Turkish).
  useEffect(() => {
    if (def) speak(`${def.roman}. ${def.name}. ${def.question}`, 'narration', true);
  }, [def]);
  if (!def) return null;
  return (
    <div ref={ref} className="st-banner st-act" role="status" aria-live="polite" style={{ '--out': `${ACT_MS - 650}ms` } as CSSProperties}>
      <button type="button" className="st-banner-card pointer-events-auto cursor-pointer" onClick={onDone} aria-label={`${def.roman}: ${def.name}. Kapat`}>
        <span className="st-kicker st-fade" style={{ '--d': '120ms' } as CSSProperties}>{def.roman}</span>
        <span className="st-act-rule st-rule" style={{ '--d': '220ms' } as CSSProperties} aria-hidden />
        <span className="st-act-name st-serif" aria-hidden>{Array.from(def.name).map((ch, i) => (
          <span key={i} className="st-name-letter inline-block st-rise" style={{ '--d': `${300 + i * 40}ms`, whiteSpace: 'pre' } as CSSProperties}>{ch}</span>
        ))}</span>
        <span className="st-line st-rise text-[16px]" style={{ '--d': '900ms' } as CSSProperties}>{def.question}</span>
        <span className="st-hide-short st-fade max-w-[46ch] text-[14.5px] leading-snug text-[color:var(--gu-dim)]" style={{ '--d': '1500ms' } as CSSProperties}>{def.opening}</span>
      </button>
    </div>
  );
}

/** A boss down: the name struck through, "Düştü", and its last words. */
export function BossFallBeat({ bossType, line, onDone }: { bossType: string; line: string; onDone: () => void }) {
  const lore = bossLore(bossType);
  const ref = useRef<HTMLDivElement>(null);
  useBeatSlot(ref);
  useEffect(() => {
    const t = window.setTimeout(onDone, FALL_MS);
    return () => window.clearTimeout(t);
  }, [onDone]);
  // Its last words: the narrator for the scene, the boss's voice for the quote.
  useEffect(() => { speakScene(line, 'boss', true); }, [line]);
  if (!lore) return null;
  const color = bossType in MONSTER_STATS ? MONSTER_STATS[bossType as MonsterType].color : 'var(--gu-danger)';
  const mini = isMiniBoss(bossType as MonsterType);
  return (
    <div ref={ref} className="st-banner" role="status" aria-live="polite" style={{ '--boss': color, '--out': `${FALL_MS - 650}ms` } as CSSProperties}>
      <button type="button" className="st-banner-card pointer-events-auto cursor-pointer" onClick={onDone} aria-label={`${lore.name} düştü. Kapat`}>
        <span className="st-kicker st-fade">{mini ? 'Bekçi' : 'Boss'} · {lore.title}</span>
        <span className="flex items-center gap-3">
          <span className="st-fall-name gu-title">{lore.name}<span className="st-fall-strike" aria-hidden /></span>
          <span className="st-fall-stamp">Düştü</span>
        </span>
        <span className="st-line st-rise max-w-[48ch] whitespace-pre-line text-[15.5px]" style={{ '--d': '1000ms' } as CSSProperties}>{line}</span>
      </button>
    </div>
  );
}
