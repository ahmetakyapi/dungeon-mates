import type { Metadata } from 'next';
import { INVITE, OG_BASE, SITE_NAME, cleanRoomCode } from '@/lib/site-meta';
import GameClient from './GameClient';

/*
 * Server shell of the game route. The game itself is the client component in
 * GameClient.tsx (unchanged); this file exists so an invite link
 * (/game?room=KOD) can carry its own share preview: WhatsApp, Telegram, X and
 * Discord read the meta tags from the server HTML, never from client code.
 */

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const raw = (await searchParams).room;
  const code = cleanRoomCode(Array.isArray(raw) ? raw[0] : raw);
  // Without a room (solo, or the bare URL) the root layout's site card applies.
  if (!code && raw === undefined) return {};
  const image = {
    url: `/og/invite${code ? `?room=${code}` : ''}`,
    width: 1200,
    height: 630,
    type: 'image/jpeg',
    alt: INVITE.alt(code),
  };
  const description = INVITE.description(code);
  return {
    title: code ? `${code} Odasına Davet` : 'Odaya Davet',
    description,
    openGraph: {
      ...OG_BASE,
      title: INVITE.title,
      description,
      url: `/game${code ? `?room=${code}` : ''}`,
      images: [image],
    },
    twitter: {
      card: 'summary_large_image',
      title: `${INVITE.title} · ${SITE_NAME}`,
      description,
      images: [image],
    },
  };
}

export default function GamePage() {
  return <GameClient />;
}
