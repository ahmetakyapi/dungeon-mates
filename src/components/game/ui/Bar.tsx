'use client';

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';

type BarProps = {
  value: number;
  max: number;
  color?: string;
  /** Height in px. Text needs 16 or more. */
  height?: number;
  /** Text centred on the bar (tabular numerals, outlined so it reads on any fill). */
  children?: ReactNode;
  label: string;
  /** Show a pale ghost of the lost part that drains after a beat. */
  ghost?: boolean;
  ticks?: boolean;
  /** Pulse while the value is under this fraction. */
  lowAt?: number;
  className?: string;
};

/**
 * Pixel bar. The fill is a transform (scaleX), so a changing value never
 * re-lays out the frame around it.
 */
export function Bar({ value, max, color, height = 18, children, label, ghost, ticks, lowAt = 0, className = '' }: BarProps) {
  const v = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
  const prev = useRef(v);
  const [flash, setFlash] = useState(false);
  const [heal, setHeal] = useState(false);

  useEffect(() => {
    if (!ghost) { prev.current = v; return; }
    const before = prev.current;
    prev.current = v;
    if (v < before - 0.004) {
      setFlash(true);
      const t = setTimeout(() => setFlash(false), 280);
      return () => clearTimeout(t);
    }
    // A real heal (not the slow regen tick) gets its own bright pulse.
    if (v > before + 0.03) {
      setHeal(true);
      const t = setTimeout(() => setHeal(false), 420);
      return () => clearTimeout(t);
    }
  }, [v, ghost]);

  const style = { ['--h' as string]: `${height}px`, ...(color ? { ['--c' as string]: color } : null) } as CSSProperties;
  return (
    <div
      className={`gu-bar ${className}`}
      style={style}
      data-ticks={ticks ? '' : undefined}
      data-flash={flash ? '' : undefined}
      data-heal={heal ? '' : undefined}
      data-low={lowAt > 0 && v > 0 && v < lowAt ? '' : undefined}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={Math.round(max)}
      aria-valuenow={Math.max(0, Math.round(value))}
    >
      {ghost && <span className="gu-bar-ghost" style={{ ['--v' as string]: v } as CSSProperties} />}
      <span className="gu-bar-fill" style={{ ['--v' as string]: v } as CSSProperties} />
      {children != null && <span className="gu-bar-text">{children}</span>}
    </div>
  );
}
