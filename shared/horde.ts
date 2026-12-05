// ==========================================
// Dungeon Mates — Kuşatma (hayatta kalma modu)
//
// Tek büyük meydan, sonu gelmeyen dalgalar. Her dalga bir öncekinden kalabalık
// ve bir tema katı derinden gelir; her `HORDE_ELITE_EVERY` dalgada elitler, her
// `HORDE_BOSS_EVERY` dalgada bir boss. Canavarlar yere XP taşı bırakır; taşlar
// yakındaki oyuncuya akar ve takımın hepsine XP verir, seviye çabuk gelir.
// `HORDE_WAVES` dalgayı bitiren takım kuşatmayı kırar (zafer); skor: dayanılan
// dalga ve süre.
//
// Sunucu kuralları `server/ModeDirector.ts`te; sayılar burada. Arayüz HUD'da ve
// oyun sonunda `GameState.horde` / `RunSummary.modeResult`'ı okur.
// ==========================================

import type { MonsterType } from './monsters';

/** Kırılması gereken dalga sayısı. */
export const HORDE_WAVES = 20;
/** Bir dalganın en uzun süresi (tick, 20/sn). Süre dolarsa sıradaki dalga üstüne biner. */
export const HORDE_WAVE_TICKS = 20 * 32;
/** Dalga arası nefes (tick). */
export const HORDE_BREAK_TICKS = 20 * 5;
/** İlk dalgadan önceki hazırlık (tick): önsöz ve tüccara bakmaya zaman kalsın. */
export const HORDE_FIRST_BREAK_TICKS = 20 * 10;
/** Doğma işaretinin yerde kaldığı süre (tick) — işaret görünür, sonra canavar çıkar. */
export const HORDE_TELEGRAPH_TICKS = 24;
/** Bir dalga bu kadar parti halinde doğar. */
export const HORDE_BURSTS = 8;
/** Partiler arası süre (tick). */
export const HORDE_BURST_TICKS = 32;
/** Aynı anda meydanda olabilecek en çok canavar. */
export const HORDE_MAX_ALIVE = 64;
/** Doğma noktası her oyuncuya en az bu kadar uzak (karo). */
export const HORDE_SPAWN_MIN_DIST = 6;
/** Her N dalgada elit. */
export const HORDE_ELITE_EVERY = 3;
/** Her N dalgada boss. */
export const HORDE_BOSS_EVERY = 5;
/** Kuşatma canavarları sürü canavarıdır: kat çarpanının bu kadarı (can / saldırı). */
export const HORDE_HP_SCALE = 0.5;
export const HORDE_ATTACK_SCALE = 0.72;
/** Boss'un canı bu oranla çarpılır (dalga onu yalnız bırakmaz). */
export const HORDE_BOSS_HP_MULT = 0.55;
/** Dalga temizlenince herkesin iyileştiği oran; düşenler bu canla kalkar. */
export const HORDE_WAVE_HEAL = 0.2;
export const HORDE_REVIVE_HP = 0.5;
/** XP taşı: öldürmenin XP'sinin bu katı kadar ek XP, takımın hepsine. */
export const HORDE_GEM_XP_MULT = 1;
/** Taşı oyuncuya çeken yarıçap ve alma yarıçapı (karo). */
export const HORDE_GEM_MAGNET = 2.6;
export const HORDE_GEM_PICKUP = 0.7;
/** Taşın çekilme hızı (karo/tick). */
export const HORDE_GEM_SPEED = 0.32;
/** Yerdeki taş sınırı: aşılırsa en yakın taşla birleşir (durum paketi küçük kalsın). */
export const HORDE_GEM_CAP = 90;
/** Boss dalgalarında gelen boss'lar (sırayla); son dalga Karanmir. */
export const HORDE_BOSSES: readonly MonsterType[] = ['boss_forge_guardian', 'boss_spider_queen', 'boss_stone_warden', 'boss_demon'];
/** Meydan ölçüsü (karo, duvar dahil). */
export const HORDE_ARENA_W = 50;
export const HORDE_ARENA_H = 34;

/** Dalgadaki canavarlar hangi tema katının havuzundan ve çarpanından gelir. */
export function hordeTier(wave: number): number {
  return Math.max(1, Math.min(10, 1 + Math.floor((Math.max(1, wave) - 1) / 2)));
}

/** Dalganın toplam canavar sayısı (elit ve boss hariç). */
export function hordeWaveCount(wave: number, partySize: number): number {
  const party = Math.max(1, Math.min(4, partySize));
  return Math.round((6 + Math.max(1, wave) * 2.4) * (1 + 0.45 * (party - 1)));
}

export function hordeEliteCount(wave: number, partySize: number): number {
  if (wave % HORDE_ELITE_EVERY !== 0) return 0;
  return 1 + Math.floor(Math.max(1, Math.min(4, partySize)) / 2);
}

export function isHordeBossWave(wave: number): boolean {
  return wave > 0 && wave % HORDE_BOSS_EVERY === 0;
}

/** Bu dalganın boss'u; boss dalgası değilse null. */
export function hordeBossFor(wave: number): MonsterType | null {
  if (!isHordeBossWave(wave)) return null;
  const i = Math.min(HORDE_BOSSES.length - 1, wave / HORDE_BOSS_EVERY - 1);
  return HORDE_BOSSES[i];
}
