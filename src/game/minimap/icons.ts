import type { DungeonRoom } from '../../../shared/types';
import { PUZZLE_INFO, ROOM_CATEGORY_INFO, RUN_PROP_INFO } from '../../../shared/types';
import { GLYPHS, type GlyphName } from './glyphs';

/**
 * Map icons: one table for the minimap canvas and the legend.
 *
 * Each icon is an SVG path on a 24×24 grid, drawn white-on-colour inside a
 * round badge. The canvas turns the path into a cached Path2D; the legend puts
 * the same string in an <svg>. So an icon looks the same in both places.
 *
 * Adding a room type (a puzzle room, …): give it an entry in MAP_ICONS keyed by
 * its RoomCategory and, if its mark should fade once the room is done, a rule
 * in ROOM_ICON_DONE. Nothing else in the minimap names a category. A category
 * with no vector icon still gets a badge — its 7×7 glyph from glyphs.ts if it
 * has one, a plain dot in its ROOM_CATEGORY_INFO colour otherwise.
 */
export type MapIcon = {
  /** SVG path data on a 24×24 grid. */
  d: string;
  /** Badge colour. Room categories default to ROOM_CATEGORY_INFO's colour. */
  color?: string;
  /** Legend text. Room categories default to ROOM_CATEGORY_INFO's name. */
  label?: string;
  /** Paths with holes (skull eyes, lock shackle) use the even-odd rule. */
  evenOdd?: boolean;
};

export const MAP_ICONS: Record<string, MapIcon> = {
  boss: {
    d: 'M12 3C7.6 3 4 6.1 4 10.2c0 2.4 1.2 4.4 3 5.6V19c0 .6.4 1 1 1h1.6v-2.2h1.6V20h1.6v-2.2h1.6V20H16c.6 0 1-.4 1-1v-3.2c1.8-1.2 3-3.2 3-5.6C20 6.1 16.4 3 12 3Zm-3.3 6.3a2 2 0 1 1 0 4 2 2 0 0 1 0-4Zm6.6 0a2 2 0 1 1 0 4 2 2 0 0 1 0-4Z',
    color: '#ff5d5d', label: 'Boss Odası', evenOdd: true,
  },
  start: { d: 'M6 3h2.2v18H6ZM9.4 4H19l-2.6 4.2L19 12.4H9.4Z', color: '#9fb4d6', label: 'Başlangıç' },
  treasure: { d: 'M7 4.5h10l4 5-9 10.5L3 9.5Z' },
  rest: { d: 'M12 20.2 4.4 12.8a4.8 4.8 0 0 1 7.6-6 4.8 4.8 0 0 1 7.6 6Z' },
  trap: { d: 'M2.5 20 7 8.5 11.5 20Zm5 0L12 4l4.5 16Zm5 0L17 8.5 21.5 20Z' },
  shrine: { d: 'M12 2.5 14.5 9.5 21.5 12 14.5 14.5 12 21.5 9.5 14.5 2.5 12 9.5 9.5Z' },
  arena: {
    d: 'M3.5 3.5h3l10 10-3 3-10-10Zm17 0v3l-10 10-3-3 10-10ZM13.5 19l5.5-5.5 1.5 1.5-1.8 1.8 2.3 2.3-1.5 1.5-2.3-2.3L15 20.5Zm-3 0L5 13.5 3.5 15l1.8 1.8L3 19.1l1.5 1.5 2.3-2.3L9 20.5Z',
  },
  champion: { d: 'M3 8.5 7.5 12 12 5l4.5 7L21 8.5 19 19H5Z' },
  // [well] Dilek Kuyusu: çatılı kuyu ağzı.
  well: { d: 'M4 6h16v2H4Zm2 2h2v5H6Zm10 0h2v5h-2ZM3.5 13h17l-1.5 7.5h-14Zm8.5-5a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3Z' },
  // Bulmaca odaları (shared/puzzles.ts): düşünme ailesi yapboz parçası, zamanlama ailesi kronometre.
  puzzle: {
    d: 'M10 3h4v2.2a1.8 1.8 0 1 0 3.6 0V3H21v7h-2.2a1.8 1.8 0 1 0 0 3.6H21V21h-7v-2.2a1.8 1.8 0 1 0-3.6 0V21H3v-7h2.2a1.8 1.8 0 1 0 0-3.6H3V3h7Z',
  },
  timing: {
    d: 'M10 2h4v2h-4Zm2 3.5a8 8 0 1 1 0 16 8 8 0 0 1 0-16Zm0 2.4a5.6 5.6 0 1 0 0 11.2 5.6 5.6 0 0 0 0-11.2ZM11 9h2v4.4l2.6 2.6-1.4 1.4L11 14.2Z',
    color: '#7fd6c8', label: 'Zamanlama Odası', evenOdd: true,
  },
  stairs: { d: 'M3 21v-5h4.5v-4.5H12V7h4.5V3H21v18Z', color: '#7fd6ff', label: 'Merdiven' },
  chest: { d: 'M3 11h18v8c0 .6-.4 1-1 1H4c-.6 0-1-.4-1-1Zm1-6h16c.6 0 1 .4 1 1v3.5H3V6c0-.6.4-1 1-1Z', color: '#f5c04a', label: 'Açılmamış Sandık' },
  sealed: {
    d: 'M7 10V7.5a5 5 0 0 1 10 0V10h1c.6 0 1 .4 1 1v9c0 .6-.4 1-1 1H6c-.6 0-1-.4-1-1v-9c0-.6.4-1 1-1Zm2.6 0h4.8V7.5a2.4 2.4 0 0 0-4.8 0Z',
    color: '#ff8f8a', label: 'Mühürlü Kapı', evenOdd: true,
  },
  // Sefer olayları (shared/run-events.ts → RUN_PROP_INFO): keyed by RunPropKind.
  merchant: {
    d: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 3.4a5.6 5.6 0 1 1 0 11.2 5.6 5.6 0 0 1 0-11.2ZM10.8 8h2.4v8h-2.4Z', evenOdd: true,
  },
  cursed_chest: { d: 'M3 11h18v8c0 .6-.4 1-1 1H4c-.6 0-1-.4-1-1Zm1-6h16c.6 0 1 .4 1 1v3.5H3V6c0-.6.4-1 1-1Z' },
  trial: { d: 'M6 3h12v2.2l-4.6 6.8 4.6 6.8V21H6v-2.2l4.6-6.8L6 5.2Z' },
  totem: { d: 'M10 3h4v6h6v4h-6v8h-4v-8H4V9h6Z' },
  // Kat keşfi (shared/floors.ts → FLOOR_PROP_INFO / SET_PIECES).
  lore: { d: 'M6 3h9l3 3v15H6Zm2.5 5v1.6h7V8Zm0 3.5v1.6h7v-1.6Zm0 3.5v1.6h5V15Z', color: '#f3dfa2', label: 'Kayıp Sayfa' },
  wisp: { d: 'M12 2.5c2.6 3 5.5 5.6 5.5 9.6a5.5 5.5 0 0 1-11 0c0-2 1-3.4 2-4.6.3 1.6 1.1 2.6 2.2 3C10 8 10.8 5 12 2.5Z', color: '#b9f3ff', label: 'Gezgin Ruh' },
  memory: { d: 'M12 2.5c.6 3.4 5.8 5.6 5.8 11a5.8 5.8 0 0 1-11.6 0c0-2.6 1.4-4.2 2.6-5.6.2 1.7.9 2.7 1.9 3.2C10.3 8 10.6 5 12 2.5ZM5 20h14v1.6H5Z', color: '#ffb35c', label: 'Köz Anısı' },
  secret: { d: 'M4 4h16v16H4Zm7 2.2-1.6 4.3 2.4 1.5-2.6 5.8 5-6.7-2.5-1.4 1.4-3.5Z', color: '#c8a27a', label: 'Çatlak Duvar', evenOdd: true },
  sp_crypt: { d: 'M7 3h10l2 4v13H5V7Zm4 4v3H8v2h3v6h2v-6h3v-2h-3V7Z', color: '#d6c29a', label: 'Lahit Odası', evenOdd: true },
  sp_crystal: { d: 'M12 2 16 8 14 21h-4L8 8Zm-6.5 6L8 11l-1 8H4.5L3.5 11Zm13 0 2 3-1 8H17l-1-8Z', color: '#7fd6ff', label: 'Kristal Mağarası' },
  sp_forge: { d: 'M12 2.5c3 3.5 6 6.4 6 10.5a6 6 0 0 1-12 0c0-2.4 1.2-4 2.4-5.4.3 1.8 1.2 3 2.5 3.4C10.3 8.3 11 5.4 12 2.5Z', color: '#ff8a3d', label: 'Kor Bacaları' },
  // [guide] A room that still holds monsters (claw marks), and a cleared one (a check).
  uncleared: {
    d: 'M7.6 3.5h2.6L7.4 20.5H4.8Zm5.2 0h2.6l-2.8 17h-2.6Zm5.2 0h2.6l-2.8 17h-2.6Z',
    color: '#ff8a5c', label: 'Temizlenmemiş Oda',
  },
  cleared: { d: 'M3.6 12.6 6 10.2l3.9 3.9 8.1-8.1 2.4 2.4L9.9 18.9Z', color: '#7fb48c', label: 'Temizlenen Oda' },
  /** Anything without its own icon. */
  generic: { d: 'M12 4l8 8-8 8-8-8Z' },
};

/**
 * A room whose purpose is spent keeps its mark, faded, so the map still says
 * what it was. Rules per category; a category with no rule never fades.
 */
export const ROOM_ICON_DONE: Record<string, (room: DungeonRoom) => boolean> = {
  treasure: (r) => r.cleared,
  trap: (r) => r.cleared,
  champion: (r) => r.cleared,
  shrine: (r) => !!r.featureUsed,
  well: (r) => !!r.featureUsed,
  arena: (r) => !!r.featureUsed,
  boss: (r) => r.cleared,
  puzzle: (r) => !!r.featureUsed,
  timing: (r) => !!r.featureUsed,
};

/** Categories that are plain rooms: no badge. */
const PLAIN = new Set<string>(['normal', 'start']);

export type RoomMark = { key: string; done: boolean } | null;

/**
 * What a room carries on the map. Allocation-free: returns one of a fixed set
 * of shared records.
 */
const MARKS = new Map<string, { live: { key: string; done: boolean }; spent: { key: string; done: boolean } }>();
function mark(key: string, done: boolean): { key: string; done: boolean } {
  let m = MARKS.get(key);
  if (!m) { m = { live: { key, done: false }, spent: { key, done: true } }; MARKS.set(key, m); }
  return done ? m.spent : m.live;
}

export function roomMark(room: DungeonRoom): RoomMark {
  if (room.isBossRoom) return mark('boss', room.cleared);
  const cat = room.category as string;
  if (room.isStartRoom || PLAIN.has(cat)) return room.isStartRoom ? mark('start', false) : null;
  // An arena mid-fight reads as a fight (the monster count), not a landmark.
  if (cat === 'arena' && !room.featureUsed && (room.arenaWave ?? 0) > 0) return null;
  const key = cat === 'puzzle' && room.puzzle && PUZZLE_INFO[room.puzzle.kind].family === 'timing' ? 'timing' : cat;
  const done = ROOM_ICON_DONE[key]?.(room) ?? false;
  return mark(key, done);
}

type Named = Record<string, { name: string; color: string } | undefined>;

/** Badge colour for an icon key: its own, else its room category's or run prop's. */
export function iconColor(key: string): string {
  return MAP_ICONS[key]?.color
    ?? (ROOM_CATEGORY_INFO as Named)[key]?.color
    ?? (RUN_PROP_INFO as Named)[key]?.color
    ?? '#c9c2b0';
}

/** Legend text for an icon key, from the same tables. */
export function iconLabel(key: string): string {
  return MAP_ICONS[key]?.label
    ?? (ROOM_CATEGORY_INFO as Named)[key]?.name
    ?? (RUN_PROP_INFO as Named)[key]?.name
    ?? key;
}

/** The 7×7 glyph a category falls back to when it has no vector icon. */
export function glyphFor(key: string): GlyphName | null {
  return !MAP_ICONS[key] && key in GLYPHS ? (key as GlyphName) : null;
}

const PATHS = new Map<string, Path2D>();
function pathFor(key: string): Path2D | null {
  if (typeof Path2D === 'undefined') return null;
  let p = PATHS.get(key);
  if (!p) {
    const icon = MAP_ICONS[key] ?? MAP_ICONS.generic;
    p = new Path2D(icon.d);
    PATHS.set(key, p);
  }
  return p;
}

/** Shade a #rrggbb colour: t > 0 toward white, t < 0 toward black. */
export function shade(hex: string, t: number): string {
  const v = parseInt(hex.slice(1, 7), 16);
  const k = t > 0 ? 255 : 0;
  const a = t > 0 ? t : -t;
  const r = Math.round(((v >> 16) & 255) * (1 - a) + k * a);
  const g = Math.round(((v >> 8) & 255) * (1 - a) + k * a);
  const b = Math.round((v & 255) * (1 - a) + k * a);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

/** Seal colours shared with the legend's SVG (Minimap.tsx → MapBadge). */
export const SEAL = {
  rim: '#0a0705', brassHi: '#f4d595', brassLo: '#8a6430', spentHi: '#8d8f98', spentLo: '#3e414b',
  spent: '#5b5f6e', ink: '#140e0a', spentInk: '#26282f',
} as const;

/**
 * Paint one seal into `g`, centred on (c, c): a soft shadow, an ink rim, a
 * thin brass ring, a domed colour disc lit from the top left, and the icon
 * cut out in ink over a faint light edge, so it reads embossed.
 */
function paintBadge(g: CanvasRenderingContext2D, key: string, c: number, r: number, done: boolean, color: string): void {
  const rim = Math.max(1, r * 0.2);
  g.beginPath();
  g.arc(c, c + r * 0.14, r + rim * 1.6, 0, Math.PI * 2);
  g.fillStyle = 'rgba(0,0,0,0.42)';
  g.fill();
  g.beginPath();
  g.arc(c, c, r + rim, 0, Math.PI * 2);
  g.fillStyle = SEAL.rim;
  g.fill();
  const ring = g.createLinearGradient(c - r, c - r, c + r, c + r);
  ring.addColorStop(0, done ? SEAL.spentHi : SEAL.brassHi);
  ring.addColorStop(1, done ? SEAL.spentLo : SEAL.brassLo);
  g.beginPath();
  g.arc(c, c, r + rim * 0.4, 0, Math.PI * 2);
  g.fillStyle = ring;
  g.fill();
  const disc = g.createRadialGradient(c - r * 0.35, c - r * 0.4, r * 0.1, c, c, r);
  disc.addColorStop(0, shade(color, 0.42));
  disc.addColorStop(0.55, color);
  disc.addColorStop(1, shade(color, -0.3));
  g.beginPath();
  g.arc(c, c, r * 0.88, 0, Math.PI * 2);
  g.fillStyle = disc;
  g.fill();
  const ink = done ? SEAL.spentInk : SEAL.ink;
  const glyph = glyphFor(key);
  if (glyph) {
    // Pixel glyph fallback, scaled into the disc.
    const rows = GLYPHS[glyph];
    const cell = (r * 1.12) / 7;
    const x0 = c - cell * 3.5;
    const y0 = c - cell * 3.5;
    g.fillStyle = ink;
    for (let y = 0; y < 7; y++) {
      const row = rows[y];
      for (let x = 0; x < 7; x++) if (row.charCodeAt(x) === 88) g.fillRect(x0 + x * cell, y0 + y * cell, cell + 0.5, cell + 0.5);
    }
    return;
  }
  const path = pathFor(key);
  if (!path) return;
  const rule: CanvasFillRule = MAP_ICONS[key]?.evenOdd ? 'evenodd' : 'nonzero';
  const k = (r * 1.2) / 24;
  g.save();
  g.translate(c - 12 * k, c - 12 * k);
  g.scale(k, k);
  if (r >= 5) {
    g.translate(0, 1.1);
    g.fillStyle = 'rgba(255,244,220,0.32)';
    g.fill(path, rule);
    g.translate(0, -1.1);
  }
  g.fillStyle = ink;
  g.fill(path, rule);
  g.restore();
}

/**
 * Baked seals: icon key → (radius, state, colour) → a small canvas. The
 * corner window's edge pointers draw a seal every pass; baking keeps that
 * pass free of gradients and path work, and every seal pixel-crisp.
 */
const SPRITES = new Map<string, Map<number, HTMLCanvasElement>>();
const OVERRIDES = new Map<string, number>();
function overrideId(color: string | undefined): number {
  if (color === undefined) return 0;
  let id = OVERRIDES.get(color);
  if (id === undefined) { id = OVERRIDES.size + 1; OVERRIDES.set(color, id); }
  return id;
}

/**
 * A round seal centred on (cx, cy), radius r device px: an ink rim, a brass
 * ring, the colour disc, the icon cut out in ink. `done` greys it.
 */
export function drawBadge(
  ctx: CanvasRenderingContext2D, key: string, cx: number, cy: number, r: number, done: boolean, colorOverride?: string,
): void {
  if (typeof document === 'undefined') return;
  const q2 = Math.max(4, Math.round(r * 2));
  const id = q2 * 64 + overrideId(colorOverride) * 2 + (done ? 1 : 0);
  let byKey = SPRITES.get(key);
  if (!byKey) { byKey = new Map(); SPRITES.set(key, byKey); }
  let sprite = byKey.get(id);
  if (!sprite) {
    const q = q2 / 2;
    const half = Math.ceil(q * 1.5) + 1;
    sprite = document.createElement('canvas');
    sprite.width = half * 2;
    sprite.height = half * 2;
    const g = sprite.getContext('2d');
    if (g) paintBadge(g, key, half, q, done, done ? SEAL.spent : colorOverride ?? iconColor(key));
    byKey.set(id, sprite);
  }
  const half = sprite.width / 2;
  ctx.drawImage(sprite, Math.round(cx - half), Math.round(cy - half));
}
