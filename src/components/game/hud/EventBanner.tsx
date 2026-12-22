'use client';

import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { GameState, PlayerState, RunEventPayload, RunEventTone } from '../../../../shared/types';
import { FLOOR_EVENTS, RUN_PROP_INFO, RUN_PROP_INTERACT_RADIUS, TRIAL_INFO, TICK_RATE } from '../../../../shared/types';
import { BoundKey, Panel, Icon, type IconName } from '../ui';

type Entry = RunEventPayload & { _id: number };

type EventBannerProps = {
  events: Entry[];
  gameState: GameState;
  player: PlayerState;
  isTouchDevice?: boolean;
};

const EASE = [0.22, 1, 0.36, 1] as const;
const MAJOR_MS = 2600;
const MINOR_MS = 2400;
const MAX_MINOR = 3;

const TONE_COLOR: Record<RunEventTone, string> = {
  info: 'var(--gu-parch)',
  good: 'var(--gu-good)',
  gold: 'var(--gu-gold)',
  danger: 'var(--gu-danger-hi)',
};

const KIND_ICON: Partial<Record<Entry['kind'], IconName>> = {
  floor_event: 'moon',
  merchant_here: 'coin',
  merchant_spin: 'coin',
  chest_ambush: 'chest',
  chest_reward: 'chest',
  trial_start: 'target',
  trial_success: 'trophy',
  trial_fail: 'x',
  goblin_spawn: 'coin',
  goblin_caught: 'coin',
  goblin_escaped: 'dash',
  totem_used: 'heart',
  horde_wave: 'swords',
  horde_boss: 'crown',
  horde_cleared: 'check',
  horde_won: 'trophy',
  rush_bonus: 'clock',
  rush_split: 'clock',
  rush_timeout: 'clock',
};

/**
 * Sefer olaylarının afişi: büyük olaylar ekranın üst üçte birinde tek tek,
 * küçükler (tüccar çarkı, süre bonusu) alt ortada kısa şeritler. Yanında bir
 * olay duran oyuncuya etkileşim ipucu. Olaylar `game:run_event`'ten gelir.
 */
export function EventBanner({ events, gameState, player, isTouchDevice = false }: EventBannerProps) {
  const [major, setMajor] = useState<Entry | null>(null);
  const [minor, setMinor] = useState<Entry[]>([]);
  const queueRef = useRef<Entry[]>([]);
  const seenRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showNext = (): void => {
    const next = queueRef.current.shift() ?? null;
    setMajor(next);
    if (timerRef.current) clearTimeout(timerRef.current);
    if (next) timerRef.current = setTimeout(showNext, MAJOR_MS);
  };

  useEffect(() => {
    const fresh = events.filter((e) => e._id > seenRef.current);
    if (fresh.length === 0) return;
    seenRef.current = fresh[fresh.length - 1]._id;
    for (const e of fresh) {
      // "Yeterli altın yok" yalnız çeviren oyuncuya.
      if (e.kind === 'merchant_spin' && !e.outcome && e.playerId !== player.id) continue;
      // Ara zaman ayrıca bildirilmez: saat panelinde görünür.
      if (e.kind === 'rush_split') continue;
      if (e.major) {
        queueRef.current.push(e);
        if (queueRef.current.length > 3) queueRef.current.shift();
      } else {
        setMinor((prev) => [...prev.slice(-(MAX_MINOR - 1)), e]);
        setTimeout(() => setMinor((prev) => prev.filter((m) => m._id !== e._id)), MINOR_MS);
      }
    }
    setMajor((cur) => {
      if (cur) return cur;
      const next = queueRef.current.shift() ?? null;
      if (next) {
        if (timerRef.current) clearTimeout(timerRef.current);
        timerRef.current = setTimeout(showNext, MAJOR_MS);
      }
      return next;
    });
  }, [events]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => { if (timerRef.current) clearTimeout(timerRef.current); }, []);

  // Yanındaki olay: ne olduğu ve R ne yapar.
  const prompt = useMemo(() => {
    const props = gameState.runEvents?.props;
    if (!props || !player.alive) return null;
    let best: (typeof props)[number] | null = null;
    let bestD = RUN_PROP_INTERACT_RADIUS * RUN_PROP_INTERACT_RADIUS;
    for (const p of props) {
      if (p.status === 'done' || (p.status === 'active' && p.kind !== 'totem')) continue;
      const d = (p.x - player.position.x) ** 2 + (p.y - player.position.y) ** 2;
      if (d <= bestD) { bestD = d; best = p; }
    }
    if (!best) return null;
    const info = RUN_PROP_INFO[best.kind];
    let detail = info.hint;
    if (best.kind === 'merchant' && best.cost) detail = `${info.hint} · ${best.cost} altın`;
    if (best.kind === 'totem' && best.status === 'active') detail = 'Uyanık · takım düşerse kaldırır';
    return { name: info.name, detail, color: info.color, poor: best.kind === 'merchant' && (best.cost ?? 0) > player.gold };
  }, [gameState.runEvents, player.position.x, player.position.y, player.alive, player.gold]);

  // Süren sınav ya da pusu: kalan canavar ve süre.
  const active = gameState.runEvents?.props.find((p) => p.status === 'active' && (p.kind === 'trial' || p.kind === 'cursed_chest'));
  const floorEvent = gameState.runEvents?.floorEvent ? FLOOR_EVENTS[gameState.runEvents.floorEvent] : null;

  return (
    <>
      <div className="gu-event-stage" aria-live="polite">
        <AnimatePresence mode="wait">
          {major && (
            <motion.div
              key={major._id}
              initial={{ opacity: 0, y: -10, scale: 0.92 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.28, ease: EASE }}
            >
              <Panel hud className="gu gu-event-banner" style={{ ['--c' as string]: major.kind === 'floor_event' && floorEvent ? floorEvent.color : TONE_COLOR[major.tone] } as CSSProperties}>
                <span className="flex items-center gap-2.5">
                  <Icon name={KIND_ICON[major.kind] ?? 'star'} size={22} color={TONE_COLOR[major.tone]} />
                  <span className="gu-event-title">{major.title}</span>
                </span>
                {major.text && <span className="gu-event-text">{major.text}</span>}
              </Panel>
            </motion.div>
          )}
        </AnimatePresence>
        {active && (
          <Panel hud className="gu gu-event-chip" style={{ ['--c' as string]: RUN_PROP_INFO[active.kind].color } as CSSProperties}>
            <Icon name={active.kind === 'trial' ? 'target' : 'chest'} size={16} />
            {active.kind === 'trial' && active.trial ? TRIAL_INFO[active.trial].name : 'Pusu'}
            <small>{active.remaining ?? 0} canavar</small>
            {active.kind === 'trial' && active.ticksLeft !== undefined && <small>{Math.max(0, Math.ceil(active.ticksLeft / TICK_RATE))} sn</small>}
          </Panel>
        )}
      </div>

      <div className="gu-event-minor">
        <AnimatePresence>
          {minor.map((e) => (
            <motion.div
              key={e._id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2, ease: EASE }}
            >
              <Panel hud className="gu gu-event-chip" style={{ ['--c' as string]: TONE_COLOR[e.tone] } as CSSProperties}>
                <Icon name={KIND_ICON[e.kind] ?? 'star'} size={16} color={TONE_COLOR[e.tone]} />
                <span style={{ color: TONE_COLOR[e.tone] }}>{e.title}</span>
                {e.text && <small>{e.text}</small>}
              </Panel>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {prompt && (
        <Panel hud className="gu gu-event-prompt" style={{ ['--c' as string]: prompt.color } as CSSProperties} data-testid="event-prompt">
          {!isTouchDevice && <BoundKey action="interact" />}
          <span style={{ color: prompt.color }}>{prompt.name}</span>
          <small className={prompt.poor ? 'text-[color:var(--gu-danger-hi)]' : undefined}>{prompt.detail}</small>
        </Panel>
      )}
    </>
  );
}
