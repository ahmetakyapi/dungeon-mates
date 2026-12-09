'use client';

import { useEffect } from 'react';

/**
 * [floor-title] While a full-screen curtain covers the world (kat geçişi,
 * yükleme perdesi), `<html data-dm-curtain>` is set. The HUD's floor title
 * waits for it to lift before it takes the stage, so its few seconds are not
 * spent behind the curtain. Counted: two curtains may overlap.
 */
let open = 0;

export function useCurtain(on: boolean): void {
  useEffect(() => {
    if (!on) return;
    const root = document.documentElement;
    open++;
    root.setAttribute('data-dm-curtain', '');
    return () => {
      open = Math.max(0, open - 1);
      if (open === 0) root.removeAttribute('data-dm-curtain');
    };
  }, [on]);
}
