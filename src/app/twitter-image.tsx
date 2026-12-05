import { COPY } from '@/lib/site-meta';
import { OG_SIZE } from './_og/card';
import { landingCard } from './_og/cards';

// X / Twitter summary_large_image: the same card as Open Graph.
export const alt = COPY.ogAlt;
export const size = OG_SIZE;
export const contentType = 'image/jpeg';

export default function Image() {
  return landingCard();
}
