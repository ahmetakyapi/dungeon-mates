// HUD'un kendi açtığı pencereler (M ile büyük harita, I ile silah envanteri). Açıkken
// "başka bir pencere açık" sayılır: kart şeridi (`BuildPick`) çipe katlanır, pencere
// kapanınca geri gelir. Durum modül düzeyinde, React dışında tutulur ve
// `useSyncExternalStore` ile okunur: pencereler HUD'un derinlerinde, şerit `GameClient`'ta.

import { useEffect, useSyncExternalStore } from 'react';

export type HudWindow = 'map' | 'inventory';

const open = new Set<HudWindow>();
const listeners = new Set<() => void>();
let snapshot = false;

function emit(): void {
  const next = open.size > 0;
  if (next === snapshot) return;
  snapshot = next;
  // [map-over] Story banners (perde kartı, boss düştü) sit above the modal scrim
  // (z 62 > 60) and covered the big map on phones; CSS hides them while open.
  if (typeof document !== 'undefined') document.documentElement.toggleAttribute('data-dm-window', next);
  for (const l of listeners) l();
}

export function setHudWindow(name: HudWindow, isOpen: boolean): void {
  if (isOpen) open.add(name); else open.delete(name);
  emit();
}

function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => { listeners.delete(l); };
}

/** Bir HUD penceresi açık mı? */
export function useHudWindowOpen(): boolean {
  return useSyncExternalStore(subscribe, () => snapshot, () => false);
}

/** Pencere bileşeni: açıkken kaydını tutar, kapanınca ya da ayrılınca siler. */
export function useHudWindow(name: HudWindow, isOpen: boolean): void {
  useEffect(() => {
    setHudWindow(name, isOpen);
    return () => setHudWindow(name, false);
  }, [name, isOpen]);
}
