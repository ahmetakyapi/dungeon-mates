'use client';

import { useSyncExternalStore } from 'react';
import { keyLabel, type BindAction, type Bindings, type KeyLayout } from '@/game/input/keybindings';
import { getBindings, getDefaultBindings, getLayout, isCustomized, subscribeBindings } from '@/lib/keybind-store';

/** Bütün tuş atamaları; menüde değişince yeniden çizer. */
export function useKeyBindings(): Bindings {
  return useSyncExternalStore(subscribeBindings, getBindings, getDefaultBindings);
}

/** Eylemin tuşu (`event.code`). */
export function useKeyBinding(action: BindAction): string {
  return useKeyBindings()[action];
}

/** Eylemin kapakta yazan adı ("E", "Boşluk", "Shift"). */
export function useKeyLabel(action: BindAction): string {
  return keyLabel(useKeyBinding(action));
}

const serverLayout = (): KeyLayout => 'wasd';
const serverCustom = (): boolean => false;

/** Seçili klavye düzeni ve üstüne tek tek değişiklik yapılıp yapılmadığı. */
export function useKeyLayout(): { layout: KeyLayout; custom: boolean } {
  const layout = useSyncExternalStore(subscribeBindings, getLayout, serverLayout);
  const custom = useSyncExternalStore(subscribeBindings, isCustomized, serverCustom);
  return { layout, custom };
}
