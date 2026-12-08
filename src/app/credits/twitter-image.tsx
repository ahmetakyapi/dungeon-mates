import { CREDITS } from '@/lib/site-meta';
import { OG_SIZE } from '../_og/card';
import { creditsCard } from '../_og/cards';

export const alt = CREDITS.alt;
export const size = OG_SIZE;
export const contentType = 'image/jpeg';

export default function Image() {
  return creditsCard();
}
