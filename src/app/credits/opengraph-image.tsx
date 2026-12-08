import { CREDITS } from '@/lib/site-meta';
import { OG_SIZE } from '../_og/card';
import { creditsCard } from '../_og/cards';

// The credits page's share card, rendered once at build.
export const alt = CREDITS.alt;
export const size = OG_SIZE;
export const contentType = 'image/jpeg';

export default function Image() {
  return creditsCard();
}
