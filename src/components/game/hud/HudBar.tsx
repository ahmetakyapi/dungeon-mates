'use client';

import { memo, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';

export type HudBarKind = 'hp' | 'mana' | 'xp' | 'revive' | 'champion';

type HudBarProps = {
  value: number;
  max: number;
  kind?: HudBarKind;
  /** Height in CSS px. */
  height?: number;
  /** A warm trail of the lost part that drains after a beat. */
  ghost?: boolean;
  /** Notches: one every `segment` units of `max` (health: every 25). */
  segment?: number;
  /** Shield points laid after the health they protect. */
  barrier?: number;
  /** Text on the bar, right-aligned, tabular numerals. */
  children?: ReactNode;
  label: string;
  className?: string;
};

/**
 * HUD bar. Fill, trail and barrier are transforms / CSS variables, so a value
 * that changes 20 times a second never re-lays out the frame; the trail's
 * delay and drain are a CSS transition, not a timer.
 */
export const HudBar = memo(function HudBar({ value, max, kind = 'hp', height = 14, ghost = false, segment, barrier = 0, children, label, className = '' }: HudBarProps) {
  const v = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
  const prev = useRef(v);
  const [hit, setHit] = useState(0);
  const [heal, setHeal] = useState(0);

  useEffect(() => {
    const before = prev.current;
    prev.current = v;
    if (!ghost) return;
    if (v < before - 0.004) setHit((n) => n + 1);
    // A real heal (not the slow regen tick) gets its own sweep.
    else if (v > before + 0.03) setHeal((n) => n + 1);
  }, [v, ghost]);

  // Flags clear themselves; the counters restart the CSS animation by key.
  const [hitOn, setHitOn] = useState(false);
  const [healOn, setHealOn] = useState(false);
  useEffect(() => {
    if (!hit) return;
    setHitOn(true);
    const t = setTimeout(() => setHitOn(false), 260);
    return () => clearTimeout(t);
  }, [hit]);
  useEffect(() => {
    if (!heal) return;
    setHealOn(true);
    const t = setTimeout(() => setHealOn(false), 640);
    return () => clearTimeout(t);
  }, [heal]);

  const b = max > 0 ? Math.max(0, Math.min(1, barrier / max)) : 0;
  const seg = segment && max > segment ? `${(segment / max) * 100}%` : undefined;
  const style = {
    ['--h' as string]: `${height}px`,
    ['--v' as string]: v,
    ['--g' as string]: v,
    ...(seg ? { ['--seg' as string]: seg } : null),
    ...(b > 0 ? { ['--bl' as string]: `${Math.max(0, Math.min(v, 1 - b)) * 100}%`, ['--bw' as string]: `${b * 100}%` } : null),
  } as CSSProperties;

  return (
    <div
      className={`gh-bar ${className}`}
      data-kind={kind === 'hp' ? undefined : kind}
      data-seg={seg ? '' : undefined}
      data-hit={hitOn ? '' : undefined}
      data-heal={healOn ? '' : undefined}
      style={style}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={Math.round(max)}
      aria-valuenow={Math.max(0, Math.round(value))}
    >
      {ghost && <span className="gh-bar-ghost" />}
      <span className="gh-bar-fill" />
      {b > 0 && <span className="gh-bar-barrier" />}
      {children != null && <span className="gh-bar-text">{children}</span>}
    </div>
  );
});
