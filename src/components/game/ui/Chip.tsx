import type { CSSProperties, HTMLAttributes, ReactNode } from 'react';

type ChipProps = HTMLAttributes<HTMLSpanElement> & {
  color?: string;
  /** Filled with the colour instead of tinted. */
  solid?: boolean;
  children?: ReactNode;
};

/** Small framed label: a difficulty tier, a floor modifier, a status. */
export function Chip({ color, solid, className = '', style, children, ...rest }: ChipProps) {
  const merged = color ? ({ ...style, ['--c' as string]: color } as CSSProperties) : style;
  return (
    <span className={`gu-chip ${className}`} data-solid={solid ? '' : undefined} style={merged} {...rest}>
      {children}
    </span>
  );
}
