'use client';

import { useRef } from 'react';
import { useInView } from 'framer-motion';
import { useReducedMotionSafe } from './useReducedMotionSafe';

/**
 * A figure whose digits roll into place the first time it is seen.
 *
 * Every digit is a column 0–9 that slides (transform only) to its value, the
 * columns a little after one another, so "38" reads as counted rather than
 * swapped. Anything that is not a digit (a dash, a space) stands still. The
 * real text is in an sr-only twin; the columns are decoration.
 */
export function Rolling({ value, className }: { value: string | number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const seen = useInView(ref, { once: true, amount: 0.6 });
  const reduce = useReducedMotionSafe();
  const on = reduce || seen;
  const text = String(value);
  let d = 0;
  return (
    <span ref={ref} className={`lp-roll ${className ?? ''}`} data-on={on ? 'true' : undefined}>
      <span className="lp-sr">{text}</span>
      <span aria-hidden className="lp-roll-row">
        {[...text].map((ch, i) => {
          if (!/\d/.test(ch)) return <span key={i} className="lp-roll-static">{ch}</span>;
          const n = Number(ch);
          const delay = (d++) * 90;
          return (
            <span key={i} className="lp-roll-col">
              <span style={{ transform: on ? `translateY(${-n * 10}%)` : 'translateY(0)', transitionDelay: `${delay}ms` }}>
                {'0123456789'.split('').map((x) => <span key={x}>{x}</span>)}
              </span>
            </span>
          );
        })}
      </span>
    </span>
  );
}
