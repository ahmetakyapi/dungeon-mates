// ==========================================
// Dungeon Mates — kalite kademesinin React'siz paylaşımı
//
// [lean-hud] (10 Ara 2026, sahibi: "her cihazda çalışabilir ve kusursuz takılmadan olmalı")
// Renderer'ın kademe yöneticisi (`renderer/Quality.ts`) düşük kademeye inince bunu yazar; tuval dışındaki
// işler (köşe haritası) seyrekleşir. React state'i değil: okuyan her karede bakar, yeniden çizim yok.
// ==========================================

export const perfTier = {
  /** Düşük kademe (ya da onun altındaki en dip basamak): cihaz zorlanıyor. */
  low: false,
};
