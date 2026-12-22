// ==========================================
// Dungeon Mates — oyun sunucusunu önceden uyandırma
//
// Oyun sunucusu (Render, ücretsiz katman) bir süre boş kalınca uyur; ilk istek
// onu ~30-50 sn'de kaldırır. Ana sayfa açılır açılmaz `/health`'e dokunuruz:
// oyuncu adını yazıp "Oyna"ya basana kadar sunucu çoğu zaman uyanmış olur.
// Oyun sayfası da aynı durumu okur: bekleme ekranı uyanmanın ne zaman
// başladığını bilir (sekmeler arası sessionStorage), kalan süreyi ona göre söyler.
//
// Bu socket değil (tek socket kuralı `useGameSocket`'te); yalnız HTTP dürtmesi.
// ==========================================

import { useSyncExternalStore } from 'react';

export type WakeStatus = 'idle' | 'waking' | 'ready' | 'failed';

export type WakeState = {
  status: WakeStatus;
  /** When the wake began (epoch ms), carried across pages of the same tab. */
  startedAt: number;
  /** When the server first answered (epoch ms), 0 until then. */
  readyAt: number;
};

/** A cold server answers within this; past it we stop poking (the socket keeps trying). */
export const WAKE_GIVE_UP_MS = 120_000;
/** Between pokes while it sleeps. */
const RETRY_MS = 3_000;
/** One poke's own limit: Render holds the request while it boots. */
const POKE_TIMEOUT_MS = 20_000;
/** A wake this recent (same tab) still counts: the bar continues instead of restarting. */
const CARRY_MS = 90_000;
const STORE_KEY = 'dm-wake';

/** Typical cold start, for the "about N s left" estimate. */
export const WAKE_EXPECTED_MS = 35_000;

let state: WakeState = { status: 'idle', startedAt: 0, readyAt: 0 };
const listeners = new Set<() => void>();
let running = false;

function set(next: WakeState): void {
  state = next;
  try { sessionStorage.setItem(STORE_KEY, JSON.stringify(next)); } catch { /* private mode */ }
  listeners.forEach((l) => l());
}

export function serverUrl(): string {
  return process.env.NEXT_PUBLIC_WS_URL ?? 'http://localhost:3001';
}

async function poke(): Promise<boolean> {
  const ctl = new AbortController();
  const timer = window.setTimeout(() => ctl.abort(), POKE_TIMEOUT_MS);
  try {
    const res = await fetch(`${serverUrl()}/health`, { cache: 'no-store', signal: ctl.signal });
    return res.ok;
  } catch {
    return false;
  } finally {
    window.clearTimeout(timer);
  }
}

/**
 * Start waking the game server (idempotent). Safe to call from any page;
 * resolves when it answers or after the give-up limit.
 */
export function wakeServer(): void {
  if (typeof window === 'undefined' || running || state.status === 'ready') return;
  running = true;
  let startedAt = Date.now();
  try {
    const prev = JSON.parse(sessionStorage.getItem(STORE_KEY) ?? 'null') as WakeState | null;
    if (prev && prev.startedAt > 0 && Date.now() - prev.startedAt < CARRY_MS) {
      if (prev.status === 'ready' && Date.now() - prev.readyAt < CARRY_MS) { running = false; set(prev); return; }
      startedAt = prev.startedAt;
    }
  } catch { /* private mode or bad JSON */ }
  set({ status: 'waking', startedAt, readyAt: 0 });
  const loop = async () => {
    while (Date.now() - startedAt < WAKE_GIVE_UP_MS) {
      if (await poke()) { running = false; set({ status: 'ready', startedAt, readyAt: Date.now() }); return; }
      await new Promise((r) => window.setTimeout(r, RETRY_MS));
    }
    running = false;
    set({ status: 'failed', startedAt, readyAt: 0 });
  };
  void loop();
}

/** The socket connected: whatever the pokes say, the server is up. */
export function markServerReady(): void {
  if (state.status === 'ready') return;
  set({ status: 'ready', startedAt: state.startedAt || Date.now(), readyAt: Date.now() });
}

function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

const IDLE: WakeState = { status: 'idle', startedAt: 0, readyAt: 0 };

export function useServerWake(): WakeState {
  return useSyncExternalStore(subscribe, () => state, () => IDLE);
}
