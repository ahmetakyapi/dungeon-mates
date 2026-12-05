import type { Metadata, Viewport } from 'next';
import { Fraunces } from 'next/font/google';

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

// The landing's headline serif, for screen titles and card names in the menus
// (src/styles/game-ui.css → .gu-title, .gu-name), so the game reads as the same product.
const fraunces = Fraunces({
  subsets: ['latin', 'latin-ext'],
  variable: '--font-serif',
  display: 'swap',
  axes: ['opsz', 'SOFT'],
});

export default function GameLayout({ children }: { children: React.ReactNode }) {
  // Also on :root, for dialogs portalled to <body> (challenges panel).
  return (
    <div className={fraunces.variable} style={{ display: 'contents' }}>
      <style dangerouslySetInnerHTML={{ __html: `:root{--font-serif:${fraunces.style.fontFamily}}` }} />
      {children}
    </div>
  );
}
