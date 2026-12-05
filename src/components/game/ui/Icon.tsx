import { memo, type CSSProperties } from 'react';
import { UI_ICONS, type IconLayer, type IconTone, type UiIconName } from '@/game/ui/skillIcons';
import type { IconName } from './PixelIcon';

// Every pixel icon name has a vector glyph (compile-time check).
const GLYPHS: Record<IconName | UiIconName, IconLayer[]> = UI_ICONS;

/** A layer's tone as a mix of the icon's one colour (currentColor). */
const TONE: Record<IconTone, string> = {
  a: 'currentColor',
  m: 'currentColor',
  aD: 'color-mix(in srgb, currentColor 58%, #000)',
  mD: 'color-mix(in srgb, currentColor 52%, #000)',
  aH: 'color-mix(in srgb, currentColor 52%, #fff)',
  mH: 'color-mix(in srgb, currentColor 40%, #fff)',
  w: 'color-mix(in srgb, currentColor 22%, #fff)',
  k: 'color-mix(in srgb, currentColor 10%, #0b0a0f)',
};

type IconProps = {
  name: IconName | UiIconName;
  /** Edge in CSS px. */
  size?: number;
  color?: string;
  className?: string;
  title?: string;
};

/**
 * Vector glyph for menus and the HUD: one colour (currentColor), drawn from
 * the same layer data as the skill icons (src/game/ui/skillIcons.ts), so a
 * chip, a button and the ability bar speak one icon language.
 */
export const Icon = memo(function Icon({ name, size = 18, color, className = '', title }: IconProps) {
  const layers = GLYPHS[name] ?? GLYPHS.spark;
  return (
    <svg
      className={`gu-icon ${className}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      style={color ? ({ color } as CSSProperties) : undefined}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      focusable="false"
    >
      {layers.map((l, i) => (l.s ? (
        <path key={i} d={l.d} fill="none" style={{ stroke: TONE[l.t] }} strokeWidth={l.s} strokeLinecap="round" strokeLinejoin="round" opacity={l.o} />
      ) : (
        <path key={i} d={l.d} style={{ fill: TONE[l.t] }} opacity={l.o} />
      )))}
    </svg>
  );
});
