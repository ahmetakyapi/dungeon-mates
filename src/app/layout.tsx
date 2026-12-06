import type { Metadata, Viewport } from 'next';
import { Space_Grotesk, IBM_Plex_Mono, Press_Start_2P, Jersey_10 } from 'next/font/google';
import { Analytics } from '@vercel/analytics/next';
import { PageTransitionProvider } from '@/components/fx/PageTransition';
import { BRAND, COPY, OG_BASE, SITE_NAME, SITE_URL } from '@/lib/site-meta';
import './globals.css';
import '@/styles/game-ui.css';
import '@/styles/mode-ui.css';
import '@/styles/floor-ui.css';
import '@/styles/story-ui.css';

// Body face. Space Grotesk has a slightly mechanical, drawn quality that sits
// next to pixel type without fighting it — Inter read as a neutral default and
// gave the page no voice of its own.
const spaceGrotesk = Space_Grotesk({
  subsets: ['latin'],
  variable: '--font-body',
  display: 'swap',
});

// Utility face for depth readings, floor numerals and stat values. Monospace is
// the honest choice for instrument-style data.
const plexMono = IBM_Plex_Mono({
  weight: ['400', '500', '600'],
  subsets: ['latin'],
  variable: '--font-mono',
  display: 'swap',
});

const pressStart2P = Press_Start_2P({
  weight: '400',
  subsets: ['latin'],
  variable: '--font-pixel',
  display: 'swap',
});

// Display face for the landing page: a chunky pixel face that stays readable
// at headline sizes and carries the full Turkish set (ı İ ş ğ ç ö ü). Press
// Start 2P is kept for the game's own short accents; it is too wide and too
// tiring for a whole headline.
const jersey = Jersey_10({
  weight: '400',
  subsets: ['latin', 'latin-ext'],
  variable: '--font-display',
  display: 'swap',
});

// Copy, counts and palette live in src/lib/site-meta.ts (counts read from the
// game's own tables). Icons come from the file conventions in this folder
// (favicon.ico, icon*.png, apple-icon.png), the web manifest from manifest.ts,
// the share images from opengraph-image.tsx / twitter-image.tsx.
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  applicationName: SITE_NAME,
  title: {
    default: COPY.title,
    template: `%s · ${SITE_NAME}`,
  },
  description: COPY.description,
  keywords: [
    'co-op dungeon crawler',
    'browser game',
    'multiplayer',
    'roguelite',
    'web game',
    'tarayıcı oyunu',
    'co-op oyun',
    'türkçe oyun',
  ],
  authors: [{ name: 'Ahmet Akyapı' }],
  creator: 'Ahmet Akyapı',
  openGraph: {
    ...OG_BASE,
    url: '/',
    title: COPY.ogTitle,
    description: COPY.ogDescription,
  },
  twitter: {
    card: 'summary_large_image',
    title: COPY.ogTitle,
    description: COPY.ogDescription,
  },
  appleWebApp: {
    capable: true,
    title: SITE_NAME,
    statusBarStyle: 'black-translucent',
  },
  formatDetection: { telephone: false },
  robots: {
    index: true,
    follow: true,
  },
};

// Pinch-zoom stays on for the landing (WCAG 1.4.4); the game segment locks it
// in src/app/game/layout.tsx, where a pinch would fight the touch controls.
// The theme colour is the landing's warm black, so the browser chrome and the
// installed app's title bar continue the page.
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: BRAND.bg,
  colorScheme: 'dark',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="tr"
      className={`dark ${spaceGrotesk.variable} ${plexMono.variable} ${pressStart2P.variable} ${jersey.variable}`}
      suppressHydrationWarning
    >
      <body className="font-body antialiased safe-area-padding">
        <PageTransitionProvider>{children}</PageTransitionProvider>
        <Analytics />
      </body>
    </html>
  );
}
