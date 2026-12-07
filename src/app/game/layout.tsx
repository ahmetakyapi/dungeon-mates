import type { Metadata, Viewport } from 'next';

// The run screen is a session, not a page: every URL carries a room code or a
// player name, so it is kept out of search results.
export const metadata: Metadata = {
  title: 'Zindan',
  robots: { index: false, follow: false },
};

// Zoom is locked only here. A pinch or double-tap zoom in the middle of a fight
// fights the joystick; the landing keeps normal zoom for reading.
export const viewport: Viewport = {
  maximumScale: 1,
  userScalable: false,
};

// [readable] Screen titles and card names in the menus (src/styles/game-ui.css →
// .gu-title, .gu-name) take the round display face (Fredoka) instead of the
// landing's serif: it matches the chibi heroes and stays legible small.
// Also on :root, for dialogs portalled to <body> (challenges panel).
export default function GameLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: ':root{--font-serif:var(--font-display)}' }} />
      {children}
    </>
  );
}
