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

/**
 * Parti boyu ölçeği (Monster.scaleForPlayerCount): fazladan her oyuncu için can ve
 * saldırı payı. Sıradan canavar paketin büyümesiyle (CROWD_BY_PLAYERS) birlikte
 * okunur — ikisinin çarpımı 4 kişide tek kişiye yakın oda süresi verecek kadar.
 * Boss yalnızdır: canı takımın toplam hasarına yetişmeli.
 */
export const PARTY_SCALE = { monsterHp: 0.2, bossHp: 0.95, attack: 0.15 } as const;
/**
 * Sıradan canavarda parti payının kata göre çarpanı (can ve saldırı payına birlikte),
 * parti boyu başına (2-3 kişinin paketi ve XP payı 4 kişiden farklı büyür).
 * Parti ilk katlarda daha çok XP toplayıp tek kişiden önde gider (seviye 6 / 4),
 * geç katlarda kalabalık oda zaten uzar: erken pay büyük, geç pay küçük.
 */
/**
 * Parti payının "fazladan oyuncu" ağırlığı (sıradan canavar; boss düz n-1 alır).
 * 2-3 kişilik oda paketi (CROWD_BY_PLAYERS) ve XP payı 4 kişiden farklı büyüdüğü
 * için doğrusal değil: check:power her boyu tek kişiyle aynı oda zorluğunda tutar.
 */
export const PARTY_SIZE_WEIGHT: Record<number, number> = { 1: 0, 2: 0.83, 3: 1.43, 4: 3 };
export const PARTY_SCALE_BY_FLOOR: Readonly<Record<number, readonly number[]>> = {
  2: [2.42, 2.39, 1.41, 1.6, 1.15, 1.51, 0.81, 0.81, 0.69, 0.64],
  3: [2.5, 2.3, 1.5, 1.79, 0.68, 1.09, 0.95, 1.2, 0.92, 0.69],
  4: [1.35, 2.04, 1.8, 2.01, 1.2, 1.03, 0.92, 0.83, 0.96, 0.74],
};

/**
 * Sıradan canavarın kat eğrisi: kat çarpanının (DungeonGenerator FLOOR_CONFIG,
 * boss'larla ortak) üstüne yalnız boss olmayanlara binen can ve saldırı payı.
 * Oyuncunun gücü 2-4. katlarda (ilk ustalıklar, ilk tılsımlar) sıçrar; boss
 * sürelerine dokunmadan oda zorluğunu kat kat düzgün yükseltmek için burada.
 * 10'dan derin katlar son değeri kullanır. check:power eğriyi denetler.
 */
export const MOB_FLOOR_CURVE = {
  hp: [1, 0.95, 1, 1.12, 1.12, 0.92, 1, 1.06, 1.11, 1.06],
  attack: [0.95, 0.7, 0.88, 1.33, 1.14, 1.1, 0.92, 1.08, 1.22, 1.13],
} as const;
/**
 * Tek kişilik oyunda sıradan canavarın can payı, kata göre (Monster.scaleForSolo).
 * Erken katlarda yalnız oyuncu partiden düşük seviyede (az XP) — daha az can; geç
 * katlarda tek başına tılsım/ustalık birikimi partiyi yakalar — pay yükselir.
 * Boss'lar sabit SOLO_BOSS_HP.
 */
export const SOLO_MOB_HP_BY_FLOOR: readonly number[] = [0.7, 0.62, 0.66, 0.7, 0.71, 0.82, 0.79, 0.82, 0.85, 0.88];
export const SOLO_BOSS_HP = 0.85;

/**
 * Kat boss'unun (Bekçi değil) kat başına can payı: güç eğrisi tılsım ve uyumla
 * yükseldikçe ara boss'lar 45-90 sn, Karanmir belirgin en uzun dövüş kalsın diye.
 */
export const BOSS_FLOOR_HP: readonly number[] = [1, 1, 0.92, 1, 1.05, 1, 1.08, 1.15, 1, 1.3];

export function mobFloorCurve(floor: number): { hp: number; attack: number } {
  const i = Math.max(0, Math.min(MOB_FLOOR_CURVE.hp.length - 1, Math.floor(floor) - 1));
  return { hp: MOB_FLOOR_CURVE.hp[i], attack: MOB_FLOOR_CURVE.attack[i] };
}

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
