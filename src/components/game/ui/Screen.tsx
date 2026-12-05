import type { ReactNode } from 'react';
import { ScreenAtmosphere } from '@/components/fx/ScreenAtmosphere';
import type { MoteTone } from '@/components/fx/PixelMotes';

type ScreenProps = {
  tone?: MoteTone;
  /** Share of quick embers among the drifting motes, 0–1. */
  density?: number;
  torches?: boolean;
  as?: 'main' | 'div';
  className?: string;
  children: ReactNode;
};

/**
 * Full-screen menu room: lobby, class select, invite, waiting. Flat ink
 * background, a course of wall bricks along the top, wall torches and motes
 * from ScreenAtmosphere. Content is centred and scrolls when it must.
 */
export function Screen({ tone = 'ember', density = 0.35, torches = true, as = 'main', className = '', children }: ScreenProps) {
  const Tag = as;
  return (
    <Tag className={`gu gu-screen ${className}`}>
      <ScreenAtmosphere tone={tone} density={density} torches={torches} />
      <div className="gu-screen-body">{children}</div>
    </Tag>
  );
}
