// ==========================================
// Dungeon Mates — sunucu uyanırken önsöz filmi
//
// Bekleme ekranındaki "Beklerken Hikâyeyi İzle" filmi açar. Film oyun
// sayfasının en dış katmanında çizilir (`GamePageWrapper` → `WaitStory`):
// bağlantı kurulup ekran lobiye ya da sınıf seçimine geçince kesilmez,
// oyuncu bitirince ya da geçince kapanır.
// ==========================================

import { useSyncExternalStore } from 'react';

let open = false;
const listeners = new Set<() => void>();

function set(next: boolean): void {
  if (open === next) return;
  open = next;
  listeners.forEach((l) => l());
}

export function openWaitStory(): void {
  // Seen now: the first-run prologue at class select / lobby does not play it twice.
  try { localStorage.setItem('dungeon-mates-prologue-seen', '1'); } catch { /* private mode */ }
  set(true);
}

export function closeWaitStory(): void { set(false); }

export function useWaitStory(): boolean {
  return useSyncExternalStore(
    (l) => { listeners.add(l); return () => { listeners.delete(l); }; },
    () => open,
    () => false,
  );
}
