import type { CSSProperties, HTMLAttributes, ReactNode } from 'react';

export type PanelTone = 'stone' | 'ember' | 'gold' | 'danger' | 'good' | 'class';

type PanelProps = HTMLAttributes<HTMLElement> & {
  as?: 'div' | 'section' | 'aside' | 'li' | 'article' | 'form';
  tone?: PanelTone;
  /** Frame step: sm 2px, md 3px, lg 4px. */
  size?: 'sm' | 'md' | 'lg';
  /** HUD frame: nearly opaque so the game stays readable behind it. */
  hud?: boolean;
  /** No drop shadow — for panels nested in another panel. */
  flat?: boolean;
  /** Edge colour for tone="class". */
  color?: string;
  children?: ReactNode;
};

/** Stone panel with stepped pixel corners and a hard offset shadow. */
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
