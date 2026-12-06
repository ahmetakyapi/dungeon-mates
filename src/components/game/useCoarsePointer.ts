'use client';

import { useEffect, useState } from 'react';

/**
 * True on a touch-first device (phone, tablet). Skip hints read it: there is
 * no key to press there, so they say "Dokun ve geç".
 */
export function useCoarsePointer(): boolean {
  const [coarse, setCoarse] = useState(false);
  useEffect(() => {
    setCoarse(window.matchMedia?.('(pointer: coarse)').matches ?? false);
  }, []);
  return coarse;
}

/**
 * The skip line under a cinematic. Desktop names Boşluk and the click first:
 * Enter also works (consumed in the capture phase) but is the chat key in
 * play, so it is not the one taught.
 */
export function skipHint(touch: boolean): string {
  return touch ? 'Dokun ve geç' : 'Boşluk ya da tıkla ve geç';
}
