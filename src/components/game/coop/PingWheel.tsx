'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { EMOTE_IDS, EMOTE_TEXT, PING_INFO, PING_KINDS } from '../../../../shared/types';
import type { CoopAction, EmoteId, PingKind } from '../../../../shared/types';
import { Icon, type IconName } from '../ui';
import s from './coop.module.css';
import { isBound } from '@/lib/keybind-store';

/** G bu kadar basılı tutulunca çark açılır (ms); daha kısası bağlamsal işarettir. */
const HOLD_MS = 180;
/** İmleç çark merkezinden bu kadar uzaksa bir dilim seçilir (px). */
const DEAD_ZONE = 34;
const WHEEL_PX = 300;

const PING_ICON: Record<PingKind, IconName> = { here: 'map', danger: 'bolt', attack: 'swords', loot: 'chest', help: 'heart' };

type Slice =
  | { k: 'ping'; kind: PingKind; label: string; color: string; icon: IconName }
  | { k: 'give'; label: string; color: string; icon: IconName }
  | { k: 'emote'; id: EmoteId; label: string; color: string; icon: IconName };

const PING_SLICES: Slice[] = PING_KINDS.map((kind) => ({ k: 'ping', kind, label: PING_INFO[kind].label, color: PING_INFO[kind].color, icon: PING_ICON[kind] }));
const GIVE_SLICE: Slice = { k: 'give', label: 'Altın Ver', color: '#e9c172', icon: 'coin' };
const EMOTE_SLICES: Slice[] = EMOTE_IDS.map((id) => ({ k: 'emote', id, label: EMOTE_TEXT[id], color: '#efe8dc', icon: 'chat' }));

type Tab = 'ping' | 'emote';

type PingWheelProps = {
  /** Oyun sürüyor ve takım açık (2+ oyuncu). */
  enabled: boolean;
  isTouch: boolean;
  /** Dokunmatik düğmeden açılma isteği (her artışta açılır). */
  openSignal: number;
  canGive: boolean;
  onAction: (action: CoopAction) => void;
  /** Ekran noktası → dünya karosu (renderer). */
  toWorld: (clientX: number, clientY: number) => { x: number; y: number } | null;
  /** Yerel oyuncunun merkezi (karo), dokunmatik işaretler için. */
  selfPos: () => { x: number; y: number } | null;
};

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

function sliceAt(dx: number, dy: number, count: number): number {
  if (dx * dx + dy * dy < DEAD_ZONE * DEAD_ZONE) return -1;
  // 0. dilim tepede, saat yönünde.
  const a = (Math.atan2(dx, -dy) + Math.PI * 2) % (Math.PI * 2);
  return Math.round(a / ((Math.PI * 2) / count)) % count;
}

/**
 * İşaret ve söz çarkı. Masaüstü: G'ye dokun ya da orta tık → imlecin
 * altına bağlamsal işaret; G'yi basılı tut → çark (bırakınca seçili dilim).
 * Dokunmatik: üst sağdaki düğme çarkı ekran ortasında açar, işaret
 * oyuncunun durduğu yere konur. Bütün pencere dinleyicileri kaldırılır.
 */
export function PingWheel({ enabled, isTouch, openSignal, canGive, onAction, toWorld, selfPos }: PingWheelProps) {
  const [open, setOpen] = useState<{ x: number; y: number; modal: boolean } | null>(null);
  const [tab, setTab] = useState<Tab>('ping');
  const [hot, setHot] = useState(-1);

  const props = useRef({ onAction, toWorld, selfPos, canGive, enabled });
  props.current = { onAction, toWorld, selfPos, canGive, enabled };
  const pointer = useRef({ x: 0, y: 0 });
  const anchor = useRef<{ x: number; y: number } | null>(null);
  const gDown = useRef(0);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const openRef = useRef(open);
  openRef.current = open;
  const tabRef = useRef(tab);
  tabRef.current = tab;
  const hotRef = useRef(hot);
  hotRef.current = hot;

  const slices = tab === 'ping' ? (canGive ? [...PING_SLICES, GIVE_SLICE] : PING_SLICES) : EMOTE_SLICES;
  const slicesRef = useRef(slices);
  slicesRef.current = slices;

  const close = useCallback(() => {
    setOpen(null);
    setHot(-1);
    setTab('ping');
    anchor.current = null;
  }, []);

  const fire = useCallback((slice: Slice) => {
    const p = props.current;
    if (slice.k === 'emote') p.onAction({ t: 'emote', id: slice.id });
    else if (slice.k === 'give') p.onAction({ t: 'give' });
    else {
      const at = anchor.current ?? p.selfPos();
      if (at) p.onAction({ t: 'ping', kind: slice.kind, x: at.x, y: at.y });
    }
  }, []);

  const autoPingAt = useCallback((clientX: number, clientY: number) => {
    const at = props.current.toWorld(clientX, clientY);
    if (at) props.current.onAction({ t: 'ping', kind: 'auto', x: at.x, y: at.y });
  }, []);

  // Masaüstü dinleyicileri.
  useEffect(() => {
    if (!enabled || isTouch) return;
    const onMove = (e: MouseEvent) => {
      pointer.current.x = e.clientX;
      pointer.current.y = e.clientY;
      const o = openRef.current;
      if (o && !o.modal) {
        const n = sliceAt(e.clientX - o.x, e.clientY - o.y, slicesRef.current.length);
        if (n !== hotRef.current) setHot(n);
      }
    };
    const onDown = (e: MouseEvent) => {
      if (e.button !== 1 || openRef.current) return;
      if (!(e.target instanceof HTMLCanvasElement)) return;
      e.preventDefault();
      autoPingAt(e.clientX, e.clientY);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape' && openRef.current) { close(); return; }
      if (!isBound('ping', e.code) || e.repeat || isTyping(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (gDown.current) return;
      gDown.current = performance.now();
      const { x, y } = pointer.current;
      holdTimer.current = setTimeout(() => {
        holdTimer.current = null;
        anchor.current = props.current.toWorld(x, y);
        const cx = Math.min(Math.max(x, WHEEL_PX / 2 + 8), window.innerWidth - WHEEL_PX / 2 - 8);
        const cy = Math.min(Math.max(y, WHEEL_PX / 2 + 8), window.innerHeight - WHEEL_PX / 2 - 8);
        setOpen({ x: cx, y: cy, modal: false });
      }, HOLD_MS);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (!isBound('ping', e.code) || !gDown.current) return;
      gDown.current = 0;
      if (holdTimer.current) {
        clearTimeout(holdTimer.current);
        holdTimer.current = null;
        autoPingAt(pointer.current.x, pointer.current.y);
        return;
      }
      const o = openRef.current;
      if (o && !o.modal) {
        const n = hotRef.current;
        const slice = n >= 0 ? slicesRef.current[n] : undefined;
        if (slice) fire(slice);
        close();
      }
    };
    const onBlur = () => {
      gDown.current = 0;
      if (holdTimer.current) { clearTimeout(holdTimer.current); holdTimer.current = null; }
      if (openRef.current) close();
    };
    const onAux = (e: MouseEvent) => { if (e.button === 1 && e.target instanceof HTMLCanvasElement) e.preventDefault(); };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mousedown', onDown);
    window.addEventListener('auxclick', onAux);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('auxclick', onAux);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      if (holdTimer.current) { clearTimeout(holdTimer.current); holdTimer.current = null; }
      gDown.current = 0;
    };
  }, [enabled, isTouch, autoPingAt, close, fire]);

  // Dokunmatik düğme: çark ekran ortasında, kapanana dek açık.
  useEffect(() => {
    if (!openSignal || !props.current.enabled) return;
    anchor.current = null;
    setOpen({ x: window.innerWidth / 2, y: window.innerHeight / 2, modal: true });
  }, [openSignal]);

  useEffect(() => {
    if (!enabled && openRef.current) close();
  }, [enabled, close]);

  if (!open) return null;
  const radius = slices.length > 6 ? 112 : 98;
  return (
    <div
      className={`${s.wheelLayer} gu`}
      data-modal={open.modal ? '' : undefined}
      onPointerDown={open.modal ? (e) => { if (e.target === e.currentTarget) close(); } : undefined}
    >
      <div className={s.wheel} style={{ left: open.x, top: open.y, width: WHEEL_PX, height: WHEEL_PX, margin: `-${WHEEL_PX / 2}px 0 0 -${WHEEL_PX / 2}px` }} role="menu" aria-label={tab === 'ping' ? 'İşaret çarkı' : 'Söz çarkı'}>
        <div className={s.ring} />
        {slices.map((slice, i) => {
          const a = (i / slices.length) * Math.PI * 2;
          const x = WHEEL_PX / 2 + Math.sin(a) * radius;
          const y = WHEEL_PX / 2 - Math.cos(a) * radius;
          return (
            <button
              key={slice.k === 'emote' ? slice.id : slice.k === 'ping' ? slice.kind : 'give'}
              type="button"
              role="menuitem"
              className={s.slice}
              data-hot={hot === i ? '' : undefined}
              style={{ left: x, top: y, width: slices.length > 6 ? 72 : 80, margin: `-24px 0 0 -${slices.length > 6 ? 36 : 40}px` }}
              onPointerEnter={() => setHot(i)}
              onClick={() => { fire(slice); close(); }}
            >
              <Icon name={slice.icon} size={18} color={slice.color} />
              <span style={{ color: slice.k === 'emote' ? undefined : slice.color }}>{slice.label}</span>
            </button>
          );
        })}
        <div className={s.hub}>
          <span>{tab === 'ping' ? (open.modal ? 'Bulunduğun Yere' : 'İmlecin Altına') : 'Takıma Söyle'}</span>
          <button type="button" className={s.hubTab} onClick={() => { setTab(tab === 'ping' ? 'emote' : 'ping'); setHot(-1); }}>
            {tab === 'ping' ? 'Sözler' : 'İşaretler'}
          </button>
          {open.modal && (
            <button type="button" className={s.hubTab} onClick={close} aria-label="Çarkı kapat">Kapat</button>
          )}
        </div>
      </div>
    </div>
  );
}

/** Dokunmatik işaret düğmesi (HUD'un üst sağında, duraklatmanın yanında). */
export function PingButton({ onOpen, small }: { onOpen: () => void; small?: boolean }) {
  return (
    <button type="button" className={`${s.pingBtn} gu-hud-tap`} onClick={onOpen} aria-label="İşaret ve Söz Çarkı" title="İşaret (G)">
      <Icon name="target" size={small ? 17 : 19} color="var(--gu-torch)" />
    </button>
  );
}
