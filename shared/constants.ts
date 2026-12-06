// ==========================================
// Dungeon Mates — Game Constants
// ==========================================

// --- Sabitler ---
export const TICK_RATE = 20; // server tick/saniye
export const TICK_MS = 1000 / TICK_RATE;
export const TILE_SIZE = 16;
export const PLAYER_SPEED = 1.8; // tile/saniye
export const ROOM_MIN_SIZE = 7;
export const ROOM_MAX_SIZE = 13;
export const DUNGEON_WIDTH = 64;
export const DUNGEON_HEIGHT = 64;
export const MAX_PLAYERS = 4;
/** A multiplayer room needs this many players before the lobby can start. */
export const MIN_PLAYERS_TO_START = 2;
export const ROOM_CODE_LENGTH = 4;

// --- Savunma Formülü ---
// Hasar çarpanı = DEF_K / (DEF_K + defense).
// Düz çıkarma (damage - defense) yerine azalan-getiri: yüksek savunma her zaman
// anlamlı kalır ama hiçbir zaman hasarı 1'e sabitlemez.
// def 10 → %77 hasar alır, def 30 → %53, def 75 → %31.
export const DEF_K = 34;
// --- XP Eğrisi (exponential) ---
// Level N→N+1 için gereken XP: floor(40 * 1.35^(N-1))
export function xpForLevel(level: number): number {
  return Math.floor(40 * Math.pow(1.35, level - 1));
}
// Level N'e ulaşmak için toplam gereken XP
export function totalXpForLevel(level: number): number {
  let total = 0;
  for (let i = 1; i < level; i++) {
    total += xpForLevel(i);
  }
  return total;
}
// XP'den level hesapla
export function levelFromXp(xp: number): number {
  let level = 1;
  let cumulative = 0;
  while (true) {
    const needed = xpForLevel(level);
    if (cumulative + needed > xp) break;
    cumulative += needed;
    level++;
  }
  return level;
}

// Zorluk kademeleri: shared/difficulty.ts

// --- Oda nüfusu ---
// Sürü modifiye edicisinin etkisi tamamen bu tavana bağlı: odalar zaten tavanda
// oturuyorsa sayıyı çarpmak hiçbir şey değiştirmez ve arayüzde yazan şey yalan
// olur. Bu yüzden sunucunun içinde değil, doğrulanabilecekleri yerdeler.
// Kalabalık değil nitelik: eskiden 4 kişilik 1. kat 130+ canavar, tek odada
// 22-24 (fare sürüleri) doğuruyordu. Tavan artık sürü üyeleri dahil gövde sayısı.
export const ROOM_AREA_PER_MONSTER = 20;
/** Bir odadaki gövde tavanı (sürü üyeleri ve elit dahil değil — elit ayrıca gelir). */
export const MAX_MONSTERS_PER_ROOM = 10;
export const MIN_MONSTERS_PER_ROOM = 3;
/**
 * Oyuncu sayısına göre oda nüfusu çarpanı. Yumuşak: daha büyük parti daha çok
 * değil, biraz daha çok ve daha dayanıklı düşman görür (can ölçeği
 * Monster.scaleForPlayerCount'ta).
 */
export const CROWD_BY_PLAYERS: Record<number, number> = { 1: 0.85, 2: 1.15, 3: 1.35, 4: 1.55 };

/** Takviye dalgasının gövde sayısı (oda dalgaları; Meydan kendi sayısını kullanır). */
export function waveMonsterCount(floor: number, players: number): number {
  const p = Math.max(1, Math.min(4, Math.floor(players)));
  return Math.max(2, Math.round((1.6 + floor * 0.22) * (CROWD_BY_PLAYERS[p] / CROWD_BY_PLAYERS[1])));
}

/**
 * Gövde başına XP çarpanı (boss hariç): daha az ama daha dayanıklı düşman,
 * seviye eğrisi eski kalabalıkla aynı kalsın diye.
 */
export const MONSTER_XP_MULT = 1.4;
/** Öldürmenin oyuncu başına XP payı, parti boyuna göre (nüfus çarpanıyla dengeli). */
export const XP_SHARE_BY_PLAYERS: Record<number, number> = { 1: 1, 2: 0.98, 3: 0.84, 4: 0.77 };
