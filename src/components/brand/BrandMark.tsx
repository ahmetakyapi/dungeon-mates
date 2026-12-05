/*
 * The Dungeon Mates mark: a pointed dungeon doorway on its sill, and inside it
 * a fire with two tongues leaning together, two mates sharing one light at
 * the bottom of the descent. Drawn on a 32-unit grid with 4-unit legs so it
 * stays solid at 16-32 px; the 16 px favicon is a separate hand-placed pixel
 * version (public/brand/favicon-16.svg).
 *
 * Same geometry as public/brand/logo-*.svg, the app icons and the share cards
 * (which draw it with satori), so the paths live here once.
 */

export const MARK_PATHS = {
  arch: 'M6 28V14.5C6 9.2 9.6 5.4 16 2C22.4 5.4 26 9.2 26 14.5V28H22V14.8C22 11.2 19.9 8.6 16 6.6C12.1 8.6 10 11.2 10 14.8V28Z',
  sill: 'M3 28H29V30.5H3Z',
  flame:
    'M14.2 9C15.3 12.4 17.2 13.6 17.6 16.4C18.5 15.2 19.1 13.9 19.2 12.2C21.2 14.6 21.8 17.6 21.8 20.4C21.8 23.7 19.2 26.2 16 26.2C12.8 26.2 10.2 23.7 10.2 20.5C10.2 16 13.7 13.8 14.2 9Z',
  core: 'M15.5 17.4C16.5 19.3 18.4 20.4 18.4 22.6C18.4 24.2 17.3 25.3 16 25.3C14.6 25.3 13.5 24.2 13.5 22.7C13.5 20.6 15.1 19.6 15.5 17.4Z',
} as const;

/** Light-on-dark (default) and dark-on-light colourings. */
export const MARK_TONES = {
  dark: { arch: '#efe8dc', flame: '#ff8a3d', core: '#ffd49a' },
  light: { arch: '#1a1416', flame: '#e2611c', core: '#ffb35c' },
} as const;

export function BrandMark({
  size = 32,
  tone = 'dark',
  className,
  title,
}: {
  size?: number;
  tone?: keyof typeof MARK_TONES;
  className?: string;
  /** Leave empty when the mark sits next to the name (decorative). */
  title?: string;
}) {
  const c = MARK_TONES[tone];
  return (
    <svg
      viewBox="0 0 32 32"
      width={size}
      height={size}
      className={className}
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
      focusable="false"
    >
      <path fill={c.arch} d={MARK_PATHS.arch} />
      <path fill={c.arch} d={MARK_PATHS.sill} />
      <path fill={c.flame} d={MARK_PATHS.flame} />
      <path fill={c.core} d={MARK_PATHS.core} />
    </svg>
  );
}
