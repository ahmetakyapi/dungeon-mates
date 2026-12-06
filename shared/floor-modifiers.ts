// ==========================================
// Dungeon Mates — Kat Modifiye Ediciler
//
// Eskiden altı tane vardı ve altısı da düz cezaydı. Kat 4'te başlayıp katta bir
// (kat 7'den sonra iki) çekildiği için oyuncu havuzun tamamını beşinci kata
// varmadan görüyordu — ve hepsi aynı cümleyi kuruyordu: "bu kat biraz daha kötü".
//
// Takas edici modifiye ediciler bunu değiştiriyor. Bir tarafı verip bir tarafı
// alıyorlar, yani katı yalnızca zorlaştırmıyor, o katta nasıl oynadığını
// değiştiriyorlar: Bıçak Sırtı'nda her dövüş kimin önce vurduğuna dönüşüyor,
// Sürü'de tek hedefli build'ler tıkanırken alan hasarı parlıyor. Bir run'ın
// diğerinden farklı hissetmesini sağlayan şey bu.
// ==========================================

export type FloorModifierId =
  | 'reduced_healing' | 'darkness' | 'haste_monsters' | 'fragile' | 'drought' | 'burning_ground'
  | 'glass_cannon' | 'swarm' | 'frenzy' | 'brittle_foes'
  | 'glass_ball' | 'famine' | 'short_fuse' | 'bounty' | 'elite_tide';

/**
 * `curse` tek yönlü ceza, `tradeoff` iki yönlü.
 * Arayüz ikisini farklı renklendiriyor — oyuncu neyle karşılaştığını
 * okumadan önce görebilmeli.
 * `mutator` kat başına çekilmez: Haftalık Sefer'in o haftaki sabit üçlüsüne
 * girer (`shared/challenges.ts` → `weeklyMutators`) ve seferin her katında geçerlidir.
 */
export type FloorModifierKind = 'curse' | 'tradeoff' | 'mutator';

export type FloorModifier = {
  id: FloorModifierId;
  name: string;
  description: string;
  kind: FloorModifierKind;
};

export const FLOOR_MODIFIERS: Record<FloorModifierId, FloorModifier> = {
  // --- tek yönlü cezalar ---
  reduced_healing: { id: 'reduced_healing', name: 'Zayıf İyileşme', description: 'İksirler %50 daha az iyileştirir', kind: 'curse' },
  darkness: { id: 'darkness', name: 'Karanlık', description: 'Görüş mesafesi azaldı', kind: 'curse' },
  haste_monsters: { id: 'haste_monsters', name: 'Hızlı Düşmanlar', description: 'Canavarlar %30 daha hızlı', kind: 'curse' },
  fragile: { id: 'fragile', name: 'Kırılgan', description: 'Aldığın hasar %20 artar', kind: 'curse' },
  drought: { id: 'drought', name: 'Kuraklık', description: 'Mana yenilenmesi yarıya indi', kind: 'curse' },
  burning_ground: { id: 'burning_ground', name: 'Yanan Zemin', description: 'Zemin yer yer tutuşur', kind: 'curse' },

  // --- takaslar: bir şey verir, bir şey alır ---
  glass_cannon: {
    id: 'glass_cannon', name: 'Bıçak Sırtı', kind: 'tradeoff',
    description: 'Verdiğin hasar %45 artar, aldığın hasar %35 artar',
  },
  swarm: {
    id: 'swarm', name: 'Sürü', kind: 'tradeoff',
    description: 'Canavar sayısı %60 artar, canları %40 azalır',
  },
  frenzy: {
    id: 'frenzy', name: 'Cinnet', kind: 'tradeoff',
    description: 'Canavarlar %35 daha hızlı saldırır ama %30 daha zayıf vurur',
  },
  brittle_foes: {
    id: 'brittle_foes', name: 'Çatlak Kabuk', kind: 'tradeoff',
    description: 'Canavarların savunması yok, ama %25 daha sert vuruyorlar',
  },

  // --- mutatörler: yalnız Haftalık Sefer'de, seferin tamamında ---
  glass_ball: {
    id: 'glass_ball', name: 'Cam Top', kind: 'mutator',
    description: 'Herkes iki kat vurur: sen de, canavarlar da',
  },
  famine: {
    id: 'famine', name: 'Kıtlık', kind: 'mutator',
    description: 'Dükkânda iksir satılmaz',
  },
  short_fuse: {
    id: 'short_fuse', name: 'Kısa Fitil', kind: 'mutator',
    description: 'Her elit ölürken patlar',
  },
  bounty: {
    id: 'bounty', name: 'Bereket', kind: 'mutator',
    description: 'Altın %50 fazla düşer, canavarların canı %25 artar',
  },
  elite_tide: {
    id: 'elite_tide', name: 'Seçkin Akını', kind: 'mutator',
    description: 'Elit çıkma şansı iki katına çıkar',
  },
} as const;

/** Kat başına çekilebilenler: mutatörler bu havuza girmez. */
export const ROLLABLE_MODIFIER_IDS: readonly FloorModifierId[] = (Object.keys(FLOOR_MODIFIERS) as FloorModifierId[])
  .filter((id) => FLOOR_MODIFIERS[id].kind !== 'mutator');

export function isFloorModifierId(value: unknown): value is FloorModifierId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(FLOOR_MODIFIERS, value);
}

/** Sayısal etkiler tek yerde: sunucu bunları okuyor, arayüz açıklamayı. */
export const MODIFIER_EFFECTS = {
  glassCannonPlayerDamage: 1.45,
  glassCannonDamageTaken: 1.35,
  swarmCountMult: 1.6,
  swarmHpMult: 0.6,
  frenzyCooldownMult: 0.65,
  frenzyDamageMult: 0.7,
  brittleDamageMult: 1.25,
  fragileDamageTaken: 1.2,
  hasteSpeedMult: 1.3,
  glassBallDamageMult: 2,
  bountyGoldMult: 1.5,
  bountyHpMult: 1.25,
  eliteTideChanceMult: 2,
} as const;
