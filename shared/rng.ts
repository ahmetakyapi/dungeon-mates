// ==========================================
// Dungeon Mates — Tohumlanabilir Rastgele Sayı
//
// Günlük Sefer herkese aynı zindanı vermek zorunda; Math.random bunu yapamaz.
// Harita üretimi, oda dağıtımı ve kat modifiye edicileri bir `Rng` alır:
// günlük modda tarihten tohumlanır, diğer modlarda Math.random'dır.
// Dövüş (isabet, kritik, ganimet) her zaman Math.random kullanır.
// ==========================================

export type Rng = () => number;

/** FNV-1a — metinden 32 bit tohum. */
export function hashSeed(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32 — küçük, hızlı, aynı tohumla her yerde aynı dizi. */
export function createRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** UTC gün anahtarı: "2026-12-05". Günlük Sefer'in tohumu ve yerel kayıt anahtarı. */
export function dailyKey(date: Date = new Date()): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
