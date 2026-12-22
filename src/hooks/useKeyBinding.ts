'use client';

import { useSyncExternalStore } from 'react';
import { keyLabel, type BindAction, type Bindings, type KeyLayout } from '@/game/input/keybindings';
import { actionLabel, getPadInUse, getBindings, getDefaultBindings, getLayout, isCustomized, subscribeBindings } from '@/lib/keybind-store';

/** Bütün tuş atamaları; menüde değişince yeniden çizer. */
export function useKeyBindings(): Bindings {
  return useSyncExternalStore(subscribeBindings, getBindings, getDefaultBindings);
}

/** Eylemin kapakta yazan adı ("E", "Boşluk"; kolla oynarken "RT", "X"). */
export function useKeyLabel(action: BindAction): string {
  return useSyncExternalStore(subscribeBindings, () => actionLabel(action), () => keyLabel(getDefaultBindings()[action]));
}

const serverPad = (): boolean => false;

/** [pad] Oyuncu şu an oyun koluyla mı oynuyor. */
export function usePadInUse(): boolean {
  return useSyncExternalStore(subscribeBindings, getPadInUse, serverPad);
}

const serverLayout = (): KeyLayout => 'wasd';
const serverCustom = (): boolean => false;

/** Seçili klavye düzeni ve üstüne tek tek değişiklik yapılıp yapılmadığı. */
export function useKeyLayout(): { layout: KeyLayout; custom: boolean } {
  const layout = useSyncExternalStore(subscribeBindings, getLayout, serverLayout);
  const custom = useSyncExternalStore(subscribeBindings, isCustomized, serverCustom);
  return { layout, custom };
}
