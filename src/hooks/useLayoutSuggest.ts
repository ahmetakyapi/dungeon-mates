'use client';

import { useEffect } from 'react';
import { getBindings, getLayout, layoutChosen, layoutSuggested, markLayoutSuggested } from '@/lib/keybind-store';

/** Arrow presses (no WASD in between) before the layout is suggested. */
const ARROW_PRESSES = 3;

const SUGGESTION = "Yön tuşlarıyla mı oynuyorsun? Ayarlar → Kontroller'den Yön Tuşları düzenini seç";

/**
 * One-time hint (per device): the layout is still WASD, the player never chose
 * one, and their first movement presses are arrow keys. Non-blocking toast.
 */
export function useLayoutSuggest(
  touch: boolean,
  toast: (text: string, icon: 'help', tone: 'info', long: boolean) => void,
): void {
  useEffect(() => {
    if (touch || layoutChosen() || getLayout() !== 'wasd' || layoutSuggested()) return;
    let arrows = 0;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (e.code.startsWith('Arrow')) {
        arrows += 1;
        if (arrows < ARROW_PRESSES) return;
        window.removeEventListener('keydown', onKey);
        // The menu may have been used meanwhile.
        if (layoutChosen() || getLayout() !== 'wasd') return;
        markLayoutSuggested();
        toast(SUGGESTION, 'help', 'info', true);
        return;
      }
      const b = getBindings();
      if (e.code === b.up || e.code === b.down || e.code === b.left || e.code === b.right) {
        window.removeEventListener('keydown', onKey);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [touch, toast]);
}
