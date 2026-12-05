import { cleanRoomCode } from '@/lib/site-meta';
import { inviteCard } from '../../_og/cards';

/*
 * Share card for invite links (/game?room=KOD). The room code is part of the
 * image, so it is rendered per request; the code is checked against the
 * server's own format first and anything else gets the generic invite card.
 * The card for one code never changes, so it is cached hard.
 */
export async function GET(req: Request) {
  const code = cleanRoomCode(new URL(req.url).searchParams.get('room'));
  const res = await inviteCard(code);
  res.headers.set('Cache-Control', 'public, max-age=86400, s-maxage=604800, immutable');
  return res;
}
