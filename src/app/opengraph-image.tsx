import { COPY } from '@/lib/site-meta';
import { OG_SIZE } from './_og/card';
import { landingCard } from './_og/cards';

// The landing's share card. No dynamic input, so it is rendered once at build
// and served as a static JPEG (fast, cacheable, small enough for WhatsApp).
export const alt = COPY.ogAlt;
export const size = OG_SIZE;
export const contentType = 'image/jpeg';

export default function Image() {
  return landingCard();
}
