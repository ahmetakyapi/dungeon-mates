import type { Metadata, Viewport } from 'next';
import { Nunito, IBM_Plex_Mono, Fredoka } from 'next/font/google';
import { Analytics } from '@vercel/analytics/next';
import { PageTransitionProvider } from '@/components/fx/PageTransition';
import { BRAND, COPY, OG_BASE, SITE_NAME, SITE_URL } from '@/lib/site-meta';
import './globals.css';
import '@/styles/game-ui.css';
import '@/styles/mode-ui.css';
import '@/styles/floor-ui.css';
import '@/styles/story-ui.css';
import '@/styles/cinema-ui.css';

// Body face. Nunito: rounded terminals that sit with the chibi heroes, very
// legible at small HUD sizes, full Turkish set (ı İ ş ğ ç ö ü) and tabular
// figures. Space Grotesk read mechanical and its Turkish came from a fallback.
const nunito = Nunito({
  subsets: ['latin', 'latin-ext'],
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

// Display face: Fredoka, soft and round. Replaces the pixel faces (Press Start
// 2P, Jersey 10) that blurred into grey mush on phones and HiDPI screens; the
// game now reads as clean vector chibi art, so its headings do too.
const fredoka = Fredoka({
  weight: 'variable',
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
      className={`dark ${nunito.variable} ${plexMono.variable} ${fredoka.variable}`}
      suppressHydrationWarning
    >
      <body className="font-body antialiased safe-area-padding">
        <PageTransitionProvider>{children}</PageTransitionProvider>
        <Analytics />
      </body>
    </html>
  );
}
