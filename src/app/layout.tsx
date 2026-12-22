import type { Metadata, Viewport } from 'next';
import { Baloo_2, IBM_Plex_Mono, Nunito } from 'next/font/google';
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

// [display-tr] Display face: Baloo 2, soft and round like the vector chibi art. It carries the whole Turkish
// set; the face before it (Fredoka) has no ğ ş Ğ Ş İ, so every "Işık", "Dağ" and "İzci" on screen
// mixed two typefaces inside one word. Check the glyph table before changing this again.
const baloo = Baloo_2({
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

/**
 * [chunk-retry] A page whose scripts did not load (a dropped connection, a deploy
 * swapped under it) never hydrates and would stay on its first paint. Reload it,
 * at most three times per tab; scripts that fail after load are the app's own to handle.
 */
const CHUNK_RETRY = `(function(){var k='dm-chunk-retry',t=0;function g(){try{return +sessionStorage.getItem(k)||0}catch(e){return 9}}
function f(e){var s=e.target;if(t||!s||s.tagName!=='SCRIPT'||(s.src||'').indexOf('/_next/')<0)return;var n=g();if(n>2)return;
t=setTimeout(function(){try{sessionStorage.setItem(k,n+1)}catch(e){return}location.reload()},800*(n+1))}
addEventListener('error',f,true);addEventListener('load',function(){removeEventListener('error',f,true);if(!t)try{sessionStorage.removeItem(k)}catch(e){}})})()`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="tr"
      className={`dark ${nunito.variable} ${plexMono.variable} ${baloo.variable}`}
      suppressHydrationWarning
    >
      <head><script dangerouslySetInnerHTML={{ __html: CHUNK_RETRY }} /></head>
      <body className="font-body antialiased safe-area-padding">
        <PageTransitionProvider>{children}</PageTransitionProvider>
        <Analytics />
      </body>
    </html>
  );
}
