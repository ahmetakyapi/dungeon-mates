'use client';

import { useEffect, useState } from 'react';

/**
 * True on a touch-first device (phone, tablet). Skip hints read it: there is
 * no Enter key to press there, so they say "Dokun ve geç".
 */
export function useCoarsePointer(): boolean {
  const [coarse, setCoarse] = useState(false);
  useEffect(() => {
    setCoarse(window.matchMedia?.('(pointer: coarse)').matches ?? false);
  }, []);
  return coarse;
}

/** The skip line under a cinematic. */
export function skipHint(touch: boolean): string {
  return touch ? 'Dokun ve geç' : 'Enter ile geç';
}
