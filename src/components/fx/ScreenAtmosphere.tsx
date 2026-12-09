'use client';

import { PixelMotes, type MoteTone } from './PixelMotes';

/**
 * The room around a menu screen — lobby, class select, loading, the end of a
 * run. A dungeon chamber rather than a flat dark page:
 *
 *   - two wall torches (md and up), vector flames on a three-frame cycle and a
 *     light that flickers in steps, the way the landing's gate torches do
 *   - drifting motes in the screen's tone (embers, arcane sparks, gold, ash)
 *   - a low glow off the floor
 *
 * Sits behind the content (absolute, z-0, no pointer). CSS in globals.css
 * (.dm-room*). Reduced motion: the torches stand still and the motes stop.
 */
export function ScreenAtmosphere({ tone = 'ember', torches = true, density = 0.5 }: {
  tone?: MoteTone;
  torches?: boolean;
  /** Share of quick embers among the motes, 0–1. */
  density?: number;
}) {
  return (
    <div aria-hidden className="dm-room" data-tone={tone}>
      <div className="dm-room-floor" />
      <PixelMotes tone={tone} ember={density} max={56} min={20} />
      {torches && (
        <>
          <Torch side="left" />
          <Torch side="right" />
        </>
      )}
    </div>
  );
}

function Torch({ side }: { side: 'left' | 'right' }) {
  return (
    <div className="dm-room-torch" data-side={side}>
      <span className="dm-room-torch-glow" />
      <svg viewBox="0 0 10 26">
        {/* Flame: three teardrop frames, one shown at a time (CSS steps). */}
        <g className="dm-room-flame dm-room-flame--a">
          <path d="M2.2 7.4C2 5 3.6 3.6 4.9 0.6C5.4 3 8.2 4.4 7.8 7.4C7.6 8.6 6.4 9 5 9S2.4 8.6 2.2 7.4Z" fill="#e5532a" />
          <path d="M3.2 7.4C3.1 5.8 4.2 4.8 5 2.8C5.5 4.6 7 5.6 6.8 7.4C6.6 8.2 5.8 8.5 5 8.5S3.3 8.2 3.2 7.4Z" fill="#ff8a3d" />
          <path d="M4 7.6C4 6.6 4.6 6 5 4.8C5.4 6 6 6.6 6 7.6C6 8.1 5.5 8.3 5 8.3S4 8.1 4 7.6Z" fill="#ffd27a" />
        </g>
        <g className="dm-room-flame dm-room-flame--b">
          <path d="M2.2 7.4C2.1 4.8 4 3.4 5.6 0C5.8 2.8 8.1 4.6 7.8 7.4C7.6 8.6 6.4 9 5 9S2.4 8.6 2.2 7.4Z" fill="#e5532a" />
          <path d="M3.2 7.4C3.2 5.6 4.5 4.6 5.5 2.4C5.8 4.4 7 5.6 6.8 7.4C6.6 8.2 5.8 8.5 5 8.5S3.3 8.2 3.2 7.4Z" fill="#ff8a3d" />
          <path d="M4 7.6C4 6.4 4.8 5.8 5.3 4.4C5.6 5.8 6 6.6 6 7.6C6 8.1 5.5 8.3 5 8.3S4 8.1 4 7.6Z" fill="#ffd27a" />
        </g>
        <g className="dm-room-flame dm-room-flame--c">
          <path d="M2.2 7.4C1.9 4.6 3.4 3.4 4.2 0.8C5.2 3.2 8.1 4.6 7.8 7.4C7.6 8.6 6.4 9 5 9S2.4 8.6 2.2 7.4Z" fill="#e5532a" />
          <path d="M3.2 7.4C3 5.6 3.9 4.8 4.4 3C5.2 4.8 7 5.6 6.8 7.4C6.6 8.2 5.8 8.5 5 8.5S3.3 8.2 3.2 7.4Z" fill="#ff8a3d" />
          <path d="M4 7.6C3.9 6.4 4.4 5.9 4.7 4.9C5.2 6 6 6.6 6 7.6C6 8.1 5.5 8.3 5 8.3S4 8.1 4 7.6Z" fill="#ffd27a" />
        </g>
        <ellipse cx="5" cy="7.9" rx="0.9" ry="0.6" fill="#fff1c9" />
        {/* Wall plate with rivets, the handle, the cup and the ring that holds the torch. */}
        <rect x="2.9" y="12.6" width="4.2" height="11.6" rx="1.4" fill="#22243a" />
        <circle cx="5" cy="14.1" r="0.55" fill="#4a4d6e" />
        <circle cx="5" cy="22.7" r="0.55" fill="#4a4d6e" />
        <path d="M4.1 10.8H5.9L5.6 20.2H4.4Z" fill="#6b4a2c" />
        <path d="M4.1 10.8H4.9L4.7 20.2H4.4Z" fill="#8a6038" />
        <path d="M1.8 8.4H8.2L7.2 10.4Q5 11.3 2.8 10.4Z" fill="#5b4a3a" />
        <rect x="1.8" y="8.1" width="6.4" height="0.9" rx="0.45" fill="#7a6450" />
        <rect x="2" y="16" width="6" height="2" rx="1" fill="#3a3c58" />
        <rect x="2.4" y="16.2" width="5.2" height="0.6" rx="0.3" fill="#55587a" />
      </svg>
    </div>
  );
}
