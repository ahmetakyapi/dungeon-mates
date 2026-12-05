import type { CSSProperties, HTMLAttributes, ReactNode } from 'react';

export type PanelTone = 'stone' | 'ember' | 'gold' | 'danger' | 'good' | 'class';

type PanelProps = HTMLAttributes<HTMLElement> & {
  as?: 'div' | 'section' | 'aside' | 'li' | 'article' | 'form';
  tone?: PanelTone;
  /** Frame weight; lg adds gold corner brackets. */
  size?: 'sm' | 'md' | 'lg';
  /** HUD frame: nearly opaque so the game stays readable behind it. */
  hud?: boolean;
  /** No drop shadow — for panels nested in another panel. */
  flat?: boolean;
  /** Edge colour for tone="class". */
  color?: string;
  children?: ReactNode;
};

/** HUD-material frame: warm near-black, gold hairline, bevel, soft deep shadow. */
export function Panel({ as = 'div', tone = 'stone', size = 'md', hud, flat, color, className = '', style, children, ...rest }: PanelProps) {
  const Tag = as as 'div';
  const merged: CSSProperties | undefined = color ? { ...style, ['--c' as string]: color } : style;
  return (
    <Tag
      className={`gu-panel ${className}`}
      data-tone={tone === 'stone' ? undefined : tone}
      data-size={size === 'md' ? undefined : size}
      data-hud={hud ? '' : undefined}
      data-flat={flat ? '' : undefined}
      style={merged}
      {...rest}
    >
      {children}
    </Tag>
  );
}
