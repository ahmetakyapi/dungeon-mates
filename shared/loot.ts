// ==========================================
// Dungeon Mates — Loot System
// ==========================================

export type LootType = 'health_potion' | 'mana_potion' | 'damage_boost' | 'speed_boost' | 'gold' | 'weapon';

// Loot tablosu
/** [harder] (8 Ara 2026, sahibi: "iksir çok fazla düşüyor, biraz zorlaştıralım"): can iksiri 0,14 → 0,09, mana 0,10 → 0,08. */
/**
 * Boss odasındaki çağrıların iksiri eski oranda kalır: dövüşün temposu (`check:bossfight` takım can kaybı) onlara
 * dayanıyor; az iksir sıradan odaların derdi.
 */
export const BOSS_ROOM_POTION_MULT = 1.5;
export const LOOT_TABLE: Record<LootType, { chance: number; value: number; label: string; color: string }> = {
  health_potion: { chance: 0.09, value: 20, label: 'Can İksiri', color: '#ef4444' },
  mana_potion: { chance: 0.08, value: 15, label: 'Mana İksiri', color: '#3b82f6' },
  damage_boost: { chance: 0.03, value: 4, label: 'Güç Artışı', color: '#f59e0b' },
  speed_boost: { chance: 0.04, value: 0.2, label: 'Hız Artışı', color: '#06b6d4' },
  gold: { chance: 0.22, value: 8, label: 'Altın', color: '#eab308' },
  // Tablodan çekilmez (chance 0): silah düşmesi `WEAPON_DROP_CHANCE` ile, kaynağa
  // göre ayrıca atılır; yanına yürüyünce kendiliğinden alınır (`server/LootDirector.ts`).
  weapon: { chance: 0, value: 0, label: 'Silah', color: '#60a5fa' },
} as const;

/**
 * Oto toplama (`server/LootDirector.ts`): ayaktaki bir insanın `radius` karo yakınındaki
 * altın, iksir ve güçlendirme ona doğru çekilir (hız `startSpeed`'den her tick `accel` artar,
 * karo/tick; Güç/Hız Artışı, ayaktaki bir arkadaş ona insandan yakınsa çekilmez), sonra olağan alma yarıçapında (`Player.tryPickupLoot`, 0,8 karo) alınır.
 * İksir kuralı: Can İksiri yalnız can eksikken, Mana İksiri yalnız mana eksikken çekilir ve
 * alınır; doluyken yerde kalır (sonra dönüp alınır ya da yaralı arkadaşa kalır). Botlar
 * çekmez, kendi kuralıyla toplar (`BotController.wantsLoot`).
 */
export const LOOT_MAGNET = { radius: 2.4, startSpeed: 0.15, accel: 0.03 } as const;

/** Bu tür, bu can/mana durumunda alınır mı? (İksir doluyken alınmaz; silah ayrı kural.) */
export function lootWanted(type: LootType, p: { hp: number; maxHp: number; mana: number; maxMana: number }): boolean {
  if (type === 'health_potion') return p.hp < p.maxHp;
  if (type === 'mana_potion') return p.mana < p.maxMana;
  return type !== 'weapon';
}

// Gold değeri kat bazlı: 5 + floor * 2
export function goldValueForFloor(floor: number): number {
  return 5 + floor * 2;
}
