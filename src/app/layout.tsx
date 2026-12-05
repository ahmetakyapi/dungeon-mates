import type { Metadata, Viewport } from 'next';
import { Space_Grotesk, IBM_Plex_Mono, Press_Start_2P, Jersey_10 } from 'next/font/google';
import { Analytics } from '@vercel/analytics/next';
import { PageTransitionProvider } from '@/components/fx/PageTransition';
import { CLASS_ORDER, MONSTER_STATS, isBossType } from '../../shared/types';
import { GAME_MODES, MODE_ORDER, STORY_FLOORS } from '../../shared/modes';
import './globals.css';
import '@/styles/game-ui.css';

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

// The numbers and mode names in the descriptions come from the game's own
// tables, so a new class, monster or mode cannot leave them stale.
const MONSTER_TYPES = Object.keys(MONSTER_STATS);
const BOSS_COUNT = MONSTER_TYPES.filter(isBossType).length;
const MONSTER_COUNT = MONSTER_TYPES.length - BOSS_COUNT;
const CLASS_COUNT = CLASS_ORDER.length;
const MODE_NAMES = MODE_ORDER.map((id) => GAME_MODES[id].name);
const MODE_LIST = `${MODE_NAMES.slice(0, -1).join(', ')} ve ${MODE_NAMES[MODE_NAMES.length - 1]}`;
const COUNTS = `${STORY_FLOORS} kat, ${CLASS_COUNT} sınıf, ${MONSTER_COUNT} canavar, ${BOSS_COUNT} boss`;

export const metadata: Metadata = {
  metadataBase: new URL('https://dungeon-mates.vercel.app'),
  title: {
    default: 'Dungeon Mates — Tarayıcıda Anında Başlayan Co-op Zindan',
    template: '%s · Dungeon Mates',
  },
  description:
    `Zephara'nın ${STORY_FLOORS} katına arkadaşlarınla in: ${CLASS_COUNT} sınıf, ${MONSTER_COUNT} canavar türü, ${BOSS_COUNT} boss. ${MODE_LIST} modları. Kurulum yok, tarayıcıda anında başla.`,
  keywords: [
    'co-op dungeon crawler',
    'browser game',
    'pixel art',
    'multiplayer',
    'roguelite',
    'web game',
    'tarayıcı oyunu',
    'türkçe oyun',
  ],
  authors: [{ name: 'Ahmet Akyapı' }],
  creator: 'Ahmet Akyapı',
  openGraph: {
    type: 'website',
    locale: 'tr_TR',
    url: 'https://dungeon-mates.vercel.app',
    siteName: 'Dungeon Mates',
    title: 'Dungeon Mates — Arkadaşlarınla Zindan Derinliklerine Dal',
    description:
      `${COUNTS}, ${MODE_ORDER.length} oyun modu. Kurulum yok, tarayıcıda anında başla. Solo ya da 2-4 kişi co-op.`,
    // Image auto-discovered from src/app/opengraph-image.tsx (1200×630, edge-generated)
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Dungeon Mates — Co-op Zindan Macerası',
    description:
      `Zephara'nın derinliklerine dal. ${COUNTS}. ${MODE_LIST}. Tarayıcıda anında başla.`,
    // Image auto-discovered from src/app/twitter-image.tsx
  },
  robots: {
    index: true,
    follow: true,
  },
};

// Pinch-zoom stays on for the landing (WCAG 1.4.4); the game segment locks it
// in src/app/game/layout.tsx, where a pinch would fight the touch controls.
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#0a0e17',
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
