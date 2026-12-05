import type { Metadata } from 'next';
import {
  CLASS_ORDER, MONSTER_STATS, isBossType, MODE_ORDER, STORY_FLOORS,
  MAX_PLAYERS, MIN_PLAYERS_TO_START, ROOM_CODE_LENGTH,
} from '../../shared/types';

/*
 * One source for the site's name, address, palette and share copy: the root
 * layout, the route metadata, the share images and the web manifest all read
 * from here. Every count comes from the game's own tables, so a new class,
 * monster or mode cannot leave a share card stale.
 */

export const SITE_URL = 'https://dungeon-mates.vercel.app';
export const SITE_NAME = 'Dungeon Mates';
export const SITE_HOST = 'dungeon-mates.vercel.app';

/** The "Derinlik" palette (src/styles/landing.css) for icons, cards and the manifest. */
export const BRAND = {
  bg: '#0b0a0c',
  surface: '#131114',
  text: '#efe8dc',
  text2: '#aca59a',
  text3: '#7a746c',
  ember: '#ff8a3d',
  emberHi: '#ffa463',
  core: '#ffd49a',
  ink: '#1a1416',
} as const;

const MONSTER_TYPES = Object.keys(MONSTER_STATS);
export const COUNTS = {
  floors: STORY_FLOORS,
  classes: CLASS_ORDER.length,
  bosses: MONSTER_TYPES.filter(isBossType).length,
  monsters: MONSTER_TYPES.filter((t) => !isBossType(t)).length,
  modes: MODE_ORDER.length,
  minParty: MIN_PLAYERS_TO_START,
  maxParty: MAX_PLAYERS,
} as const;

const C = COUNTS;
const PARTY = `${C.minParty}-${C.maxParty} kişi`;

export const COPY = {
  /** Browser tab and search result. */
  title: `${SITE_NAME} — Tarayıcıda Anında Başlayan Co-op Zindan`,
  description:
    `Zephara'nın ${C.floors} katına solo ya da ${PARTY} in: ${C.classes} sınıf, ${C.monsters} canavar, ${C.bosses} boss, ${C.modes} oyun modu. Kurulum yok, tarayıcıda anında başla.`,
  /** Share cards: WhatsApp, Telegram, X, Discord, iMessage… */
  ogTitle: `${SITE_NAME} — Arkadaşlarınla Zindana İn`,
  ogDescription:
    `Co-op zindan macerası: ${C.classes} sınıf, ${C.monsters} canavar, ${C.bosses} boss ve ${C.floors} kat. Solo ya da ${PARTY}, kurulum yok, bağlantıyı aç ve oyna.`,
  ogAlt: `${SITE_NAME}: ${C.classes} chibi kahramandan oluşan takım, arkalarında Kral Karanmir; Zephara'nın ${C.floors} katına birlikte in`,
} as const;

/** Room codes are ROOM_CODE_LENGTH upper-case letters/digits; anything else is ignored. */
export function cleanRoomCode(raw: unknown): string | null {
  const v = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
  return v.length === ROOM_CODE_LENGTH && /^[A-Z0-9]+$/.test(v) ? v : null;
}

export const INVITE = {
  title: 'Arkadaşın Seni Zindana Çağırıyor',
  description: (code: string | null) =>
    `${code ? `${code} odasında` : 'Odada'} yerin hazır. Bağlantıya dokun, adını yaz, sınıfını seç ve Zephara'nın ${C.floors} katına birlikte inin. Kurulum yok, tarayıcıda açılır.`,
  alt: (code: string | null) =>
    `${SITE_NAME} daveti${code ? `: ${code} odası` : ''}. Takımda bir yer boş, seni bekliyor`,
} as const;

export const CREDITS = {
  title: `Görsel Künyesi · ${SITE_NAME}`,
  description:
    `${SITE_NAME}'teki boyama canavar ve boss görsellerinin, zemin ve duvar dokularının kaynakları, sanatçıları ve açık lisansları tek sayfada.`,
  alt: `${SITE_NAME} Görsel Künyesi: oyundaki boyama canavarlar ve lisansları`,
} as const;

/**
 * Open Graph fields every route repeats. A route that sets `openGraph` replaces
 * the parent's object wholesale (Next merges metadata shallowly), so the site
 * name, locale and type travel with each route's own title and image.
 */
export const OG_BASE = {
  type: 'website',
  locale: 'tr_TR',
  siteName: SITE_NAME,
} as const satisfies NonNullable<Metadata['openGraph']>;
