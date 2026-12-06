'use client';

import { useEffect, useState } from 'react';
import { useReducedMotion } from 'framer-motion';

/**
 * `useReducedMotion` reads the media query on the first client render, while the
 * server always renders with motion: the two trees differ and React drops the
 * server HTML (hydration error). This waits one effect, so the first client
 * render matches the server and reduced motion takes over right after.
 */
export function useReducedMotionSafe(): boolean {
  const reduce = useReducedMotion();
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);
  return mounted && !!reduce;
}
