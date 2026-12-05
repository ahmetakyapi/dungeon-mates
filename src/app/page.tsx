import type { Metadata } from 'next';
import { Fraunces } from 'next/font/google';
import { Landing } from '@/components/landing/Landing';
import { COPY, COUNTS, SITE_NAME, SITE_URL } from '@/lib/site-meta';

/*
 * The landing page. A server shell around the client page so the display face
 * is loaded here, for this route only (the game never downloads it).
 *
 * Fraunces, a soft old-style serif with an optical-size axis: the chibi heroes
 * are now crisp vector figures and the monsters painted, and a pixel face set
 * at headline size beside them read as a retro label rather than a title. A
 * warm serif carries the storybook register of the lore ("Perde I", the king's
 * lines) and lets the art be the only thing on the page that looks like the
 * game. The pixel faces stay where the game's own UI uses them.
 */
const fraunces = Fraunces({
  subsets: ['latin', 'latin-ext'],
  variable: '--font-serif',
  display: 'swap',
  axes: ['opsz', 'SOFT'],
});

export const metadata: Metadata = {
  alternates: { canonical: '/' },
};

// Structured data for search engines: the game, its genre and how it is played.
const JSON_LD = {
  '@context': 'https://schema.org',
  '@type': 'VideoGame',
  name: SITE_NAME,
  url: SITE_URL,
  description: COPY.description,
  inLanguage: 'tr',
  image: `${SITE_URL}/opengraph-image`,
  genre: ['Co-op', 'Dungeon Crawler', 'Roguelite', 'Aksiyon'],
  gamePlatform: ['Web tarayıcısı', 'Masaüstü', 'Mobil'],
  applicationCategory: 'Game',
  operatingSystem: 'Any',
  playMode: ['SinglePlayer', 'CoOp', 'MultiPlayer'],
  numberOfPlayers: { '@type': 'QuantitativeValue', minValue: 1, maxValue: COUNTS.maxParty },
  author: { '@type': 'Person', name: 'Ahmet Akyapı' },
  offers: { '@type': 'Offer', price: 0, priceCurrency: 'TRY', availability: 'https://schema.org/InStock' },
};

export default function HomePage() {
  return (
    <div className={fraunces.variable}>
      <script
        type="application/ld+json"
        // Static object built from our own tables; `<` is escaped so no string can close the tag.
        dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD).replace(/</g, '\\u003c') }}
      />
      <Landing />
    </div>
  );
}
