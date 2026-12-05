// ==========================================
// Dungeon Mates — Özel Oda Tipleri
//
// RoomCategory'nin (shared/entities.ts) oyuncuya dönük yüzü: ad, mini harita
// işareti, renk; ayrıca Sunak / Meydan / Şampiyon odalarının ayarları.
//
//   Sunak (shrine)     : canavar yok. Ortadaki sunağa dokunan onu uyandırır,
//                        herkes üç kutsamadan birini seçer (shared/blessings.ts).
//   Meydan (arena)     : isteğe bağlı. Ortadaki mangalı yakan odayı mühürler ve
//                        süreyle gelen üç dalgayı karşılar; ödülü garantilidir.
//   Şampiyon (champion): boss'suz katlarda adı olan, iki ekli bir elit ve
//                        korumaları. Temizlenmesi zorunlu, ödülü büyük.
//
// Sunak ve mangal oda merkezinde durur (karo değil, oda özelliği) — bu yüzden
// TileType değişmez ve karo çizimine dokunulmaz.
// ==========================================

import type { RoomCategory } from './entities';

export type RoomCategoryInfo = {
  name: string;
  /** Mini haritada odanın ortasına basılan tek karakter ('' = özel işaret yok). */
  glyph: string;
  color: string;
  /** Mini harita lejantında görünsün mü? */
  legend: boolean;
};

export const ROOM_CATEGORY_INFO: Record<RoomCategory, RoomCategoryInfo> = {
  normal: { name: 'Oda', glyph: '', color: '#a78bfa', legend: false },
  start: { name: 'Başlangıç', glyph: '', color: '#4ade80', legend: false },
  boss: { name: 'Boss', glyph: '☠', color: '#ef4444', legend: false },
  treasure: { name: 'Hazine', glyph: '◆', color: '#fbbf24', legend: true },
  rest: { name: 'Dinlenme', glyph: '♥', color: '#34d399', legend: true },
  trap: { name: 'Tuzak', glyph: '▲', color: '#f97316', legend: true },
  shrine: { name: 'Sunak', glyph: '✦', color: '#c084fc', legend: true },
  arena: { name: 'Meydan', glyph: '⚔', color: '#f43f5e', legend: true },
  champion: { name: 'Şampiyon', glyph: '♛', color: '#fb7185', legend: true },
  // Bulmaca ve zamanlama odaları (shared/puzzles.ts): canavarsız, baştan temiz.
  puzzle: { name: 'Bulmaca', glyph: '❖', color: '#5ec8f0', legend: true },
};

/** Oda merkezinde etkileşilen bir özelliği olan kategoriler. */
export function roomHasCenterProp(category: RoomCategory): boolean {
  return category === 'shrine' || category === 'arena';
}

/** Merkezdeki sunak/mangal ile etkileşim mesafesi (kare). */
export const ROOM_PROP_INTERACT_RADIUS = 1.7;

// --- Yerleşim ---
/** Bu kattan itibaren sunak çıkabilir; `chance` her kat için ayrı zar. */
export const SHRINE_MIN_FLOOR = 2;
export const SHRINE_CHANCE = 0.75;
export const ARENA_MIN_FLOOR = 3;
export const ARENA_CHANCE = 0.7;
/** Şampiyon yalnızca boss'suz katlarda, bu kattan itibaren. */
export const CHAMPION_MIN_FLOOR = 2;
/** Özel odalar dağıtıldıktan sonra en az bu kadar düz dövüş odası kalır. */
export const MIN_PLAIN_COMBAT_ROOMS = 2;
/** Küçük (solo) katlarda dağıtacak oda az olduğundan taban bire iner. */
export const SMALL_FLOOR_ROOM_COUNT = 4;
export function minPlainCombatRooms(candidateRooms: number): number {
  return candidateRooms <= SMALL_FLOOR_ROOM_COUNT ? 1 : MIN_PLAIN_COMBAT_ROOMS;
}

// --- Meydan ---
export const ARENA_WAVES = 3;
/** Her dalganın süresi (tick). Süre dolarsa sıradaki dalga üstüne biner. */
export const ARENA_WAVE_TICKS = 28 * 20;
/** Dalga başına canavar: taban + dalga * artış (tek kişi); co-op çarpanı ayrıca. */
export const ARENA_WAVE_BASE_COUNT = 3;
export const ARENA_WAVE_COUNT_STEP = 1;
export const ARENA_COOP_COUNT_MULT = 1.4;
/** Ödül: bu kadar altın yığını (her biri kat altınının ARENA_GOLD_MULT katı). */
export const ARENA_GOLD_PILES = 3;
export const ARENA_GOLD_MULT = 3;

// --- Şampiyon ---
export const CHAMPION_GUARDS = 2;
export const CHAMPION_GOLD_PILES = 4;
export const CHAMPION_GOLD_MULT = 3;
