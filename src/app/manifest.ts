import type { MetadataRoute } from 'next';
import { BRAND, COUNTS, SITE_NAME } from '@/lib/site-meta';

// Web app manifest (/manifest.webmanifest): "Ana ekrana ekle" on Android and
// desktop Chrome/Edge. Icons are in public/brand; the maskable one keeps the
// mark inside the 80% safe zone so a circle or squircle crop never cuts it.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: `${SITE_NAME} — Co-op Zindan`,
    short_name: SITE_NAME,
    description: `Zephara'nın ${COUNTS.floors} katına solo ya da arkadaşlarınla in. Tarayıcıda anında başlayan co-op zindan macerası.`,
    lang: 'tr',
    dir: 'ltr',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'any',
    background_color: BRAND.bg,
    theme_color: BRAND.bg,
    categories: ['games', 'entertainment'],
    icons: [
      { src: '/brand/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/brand/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/brand/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
