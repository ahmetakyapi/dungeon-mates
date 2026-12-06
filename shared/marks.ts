// ==========================================
// Dungeon Mates — Nişanlar (kozmetik kancası)
//
// Kat keşfi ve rütbeyle açılan nişan kimlikleri. Sınıf görünümlerinden
// (`shared/cosmetics.ts`, görünüm katmanı) ayrıdır; görünüm katmanı bir nişanı
// iz, hale ya da süs olarak çizmek isterse buradan okur.
//
// Yalnız kimlikler. Neyin nasıl açıldığı `shared/progression.ts` →
// `MARK_UNLOCKS`; neye benzedikleri görünüm katmanının işi (bu dosyaya
// tanım eklenebilir, kimlikler değişmez).
// ==========================================

export const MARK_IDS = [
  'torch_trail', 'crypt_hood', 'crystal_aura', 'forge_trim', 'archivist_quill', 'blood_mark', 'wisp_lantern', 'legend_crown',
] as const;

export type MarkId = typeof MARK_IDS[number];

export function isMarkId(v: unknown): v is MarkId {
  return typeof v === 'string' && (MARK_IDS as readonly string[]).includes(v);
}
