// ==========================================
// Dungeon Mates — Zorluk Kademeleri
//
// Eskiden "zorluk" yalnızca oyuncu sayısından türetilen bir etiketti: iki kişi
// "Normal", dört kişi "Çok Zor" görüyordu ama hiçbir sayı değişmiyordu. Bu dosya
// gerçek kademeleri tanımlar. Oyuncu sayısı ölçeklemesi (Monster.scaleForPlayerCount)
// ayrıdır ve bunun üstüne biner.
//
// Tek kaynak: sunucu çarpanları buradan okur, arayüz ad/açıklamayı buradan okur.
// ==========================================

export type DifficultyId = 'easy' | 'normal' | 'hard' | 'nightmare';

export type DifficultyDef = {
  id: DifficultyId;
  name: string;
  /** Tek satır — lobi ve sınıf seçiminde gösterilir. */
  description: string;
  color: string;
  /** Canavar canı çarpanı (kat ve oyuncu sayısı ölçeklemesinin üstüne). */
  monsterHp: number;
  /** Canavarların verdiği tüm hasarın çarpanı (temas, mermi, alan). */
  monsterDamage: number;
  /** Elit çıkma şansı çarpanı. */
  eliteChance: number;
  /** Düşen altının değer çarpanı. */
  gold: number;
  /** Kazanılan XP çarpanı. */
  xp: number;
  /** Tek kişilik oyunda harcanabilecek can (ölüm) sayısı. */
  soloLives: number;
  /** İksir düşme şansı çarpanı. */
  potionDrop: number;
  /** Run sonunda kazanılan kadim altın çarpanı (meta ilerleme). */
  shardMult: number;
  // --- Davranış (sayı değil, dövüşün kendisi) ---
  /**
   * Telegraf süresi çarpanı: saldırı hazırlığı, boss alanları ve yerdeki tehlike
   * alanlarının kurulması. Asla TELEGRAPH_MIN_TICKS'in altına inmez.
   */
  telegraphMult: number;
  /** Yetenek bekleme sürelerinin akış hızı (1.3 = %30 daha sık özel hamle). */
  abilityHaste: number;
  /** Temel saldırıdan sonraki bekleme çarpanı (küçük = daha saldırgan). */
  attackCooldownMult: number;
  /** Boss mekaniklerine eklenen fazlalık (alan, yardımcı) — takım boyuna ek. */
  bossExtra: number;
  /** Elitin ikinci bir özellik taşıma olasılığı. */
  eliteSecondAffix: number;
  /** Boss'un faz geçişinde çağırdığı yardımcıların elit olma olasılığı. */
  eliteAddChance: number;
  /**
   * Beceri ödülü: telegrafı uzun (kaçılabilir) darbelerin ve kurulan tehlike
   * alanlarının hasar çarpanı — yerinde durup yiyen cezalanır.
   */
  heavyHitMult: number;
  /** Telegrafı kısa sürü/sıyırma vuruşlarının çarpanı (kaçması zor olan az acıtır). */
  chipHitMult: number;
  /**
   * Yalnız Kâbus'un kuralı — Lanet İzi: ölen her oda canavarı (boss ve çağrılan
   * yardımcı değil) yerinde telegraflı bir çember bırakır; `armTicks` sonra
   * canavarın saldırısının `damageMult` katıyla patlar. Leşin dibinde durup
   * vurmaya devam eden cezalanır. Sunucu: ContentDirector.onMonsterKilled.
   */
  deathMark: { radius: number; armTicks: number; damageMult: number } | null;
  /**
   * Kat rampası: canavar saldırısı 1. katta `damageFloorStart` katıyla başlar ve
   * her katta `damageRampPerFloor` artar (`difficultyFloorDamage`). Kolay düz
   * kalmasın diye — ilk katlar daha da yumuşak, sonlara doğru hafifçe sertleşir.
   * Diğer kademelerde 1 / 0 (eğriyi MOB_FLOOR_CURVE taşır).
   */
  damageFloorStart: number;
  damageRampPerFloor: number;
};

/** Zorluğun kat rampası (canavar saldırısına bir kez, `Monster.applyTier`'da). */
export function difficultyFloorDamage(def: DifficultyDef, floor: number): number {
  return def.damageFloorStart + def.damageRampPerFloor * Math.max(0, floor - 1);
}

/** Hiçbir kademede, hiçbir saldırının telegrafı bundan kısa olamaz (tick). */
export const TELEGRAPH_MIN_TICKS = 6;

export const DIFFICULTIES: Record<DifficultyId, DifficultyDef> = {
  easy: {
    id: 'easy', name: 'Kolay', color: '#4ade80',
    description: 'Canavarlar daha zayıf, iksir bol. Ödüller biraz düşük.',
    monsterHp: 0.8, monsterDamage: 0.75, eliteChance: 0.6,
    gold: 0.9, xp: 0.9, soloLives: 4, potionDrop: 1.4, shardMult: 0.75,
    telegraphMult: 1.2, abilityHaste: 0.8, attackCooldownMult: 1.2, bossExtra: 0,
    eliteSecondAffix: 0, eliteAddChance: 0, heavyHitMult: 1, chipHitMult: 0.95, deathMark: null,
    // Rampa 0.03 → 0.04 (6 Ara 2026): büyük örneklemde 2 kişinin Kolay eğrisi 8-10. katta 1-3. kattan
    // ancak ~4-5 puan yüksekti (bant ≥ 5); 10. kat saldırısı ×1.12 → ×1.21.
    damageFloorStart: 0.85, damageRampPerFloor: 0.04,
  },
  normal: {
    id: 'normal', name: 'Normal', color: '#facc15',
    description: 'Zindanın tasarlandığı denge.',
    monsterHp: 1, monsterDamage: 1, eliteChance: 1,
    // [balance] 7 Ara 2026, "modları biraz kolaylaştır": iksir 1 → 1.15. Hasar/can eğrisi
    // ve can hakkı check:power / check:bossfight bantlarına bağlı, onlara dokunulmadı.
    gold: 1, xp: 1, soloLives: 2, potionDrop: 1.15, shardMult: 1,
    telegraphMult: 1, abilityHaste: 1, attackCooldownMult: 1, bossExtra: 0,
    eliteSecondAffix: 0.08, eliteAddChance: 0, heavyHitMult: 1.15, chipHitMult: 0.9, deathMark: null,
    damageFloorStart: 1, damageRampPerFloor: 0,
  },
  hard: {
    id: 'hard', name: 'Zor', color: '#f97316',
    description: 'Daha sık özel hamle, daha kısa telegraf, çift özellikli elitler. Altın ve XP artar.',
    monsterHp: 1.25, monsterDamage: 1.25, eliteChance: 1.4,
    gold: 1.25, xp: 1.1, soloLives: 2, potionDrop: 0.9, shardMult: 1.5,
    telegraphMult: 0.88, abilityHaste: 1.2, attackCooldownMult: 0.85, bossExtra: 0,
    eliteSecondAffix: 0.3, eliteAddChance: 0.25, heavyHitMult: 1.25, chipHitMult: 0.86, deathMark: null,
    damageFloorStart: 1, damageRampPerFloor: 0,
  },
  nightmare: {
    id: 'nightmare', name: 'Kâbus', color: '#ef4444',
    description: 'Lanet İzi: ölen her canavar yerinde patlayan bir çember bırakır. Bosslar bir mekanik fazla, tek kişilikte tek can. En büyük ödül.',
    monsterHp: 1.55, monsterDamage: 1.5, eliteChance: 1.9,
    gold: 1.6, xp: 1.15, soloLives: 1, potionDrop: 0.75, shardMult: 2.25,
    telegraphMult: 0.78, abilityHaste: 1.4, attackCooldownMult: 0.72, bossExtra: 1,
    eliteSecondAffix: 0.55, eliteAddChance: 0.5, heavyHitMult: 1.35, chipHitMult: 0.82,
    deathMark: { radius: 1.3, armTicks: 18, damageMult: 0.75 },
    damageFloorStart: 1, damageRampPerFloor: 0,
  },
} as const;

export const DIFFICULTY_ORDER: readonly DifficultyId[] = ['easy', 'normal', 'hard', 'nightmare'];
export const DEFAULT_DIFFICULTY: DifficultyId = 'normal';

/**
 * Telegraf ağırlığı: hazırlığı bu kadar tick ya da kısa olan yakın dövüş vuruşu
 * "sıyırma" (chipHitMult), bu kadar ya da uzun olan "ağır" (heavyHitMult); arası doğrusal.
 * Taban süre (ATTACK_PROFILES) okunur, kademenin telegraphMult kısaltması değil.
 */
export const TELEGRAPH_WEIGHT = { chipTicks: 6, heavyTicks: 12 } as const;

/** Telegraf ağırlığı 0 (sıyırma) … 1 (ağır); hasar çarpanı ve [heavy-tell] görünümü aynı ölçüyü okur. */
export function telegraphWeight(windupTicks: number): number {
  const { chipTicks, heavyTicks } = TELEGRAPH_WEIGHT;
  return Math.max(0, Math.min(1, (windupTicks - chipTicks) / (heavyTicks - chipTicks)));
}

/** Yakın dövüş vuruşunun telegraf ağırlığına göre hasar çarpanı. */
export function telegraphHitMult(def: DifficultyDef, windupTicks: number): number {
  return def.chipHitMult + (def.heavyHitMult - def.chipHitMult) * telegraphWeight(windupTicks);
}

/** Elit şansı hiçbir kademede bunu aşmaz — her odada elit, elit olmaktan çıkar. */
export const ELITE_CHANCE_CAP = 0.85;

/** İstemciden gelen değeri doğrulamak için. */
export function isDifficultyId(value: unknown): value is DifficultyId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(DIFFICULTIES, value);
}

export function difficultyDef(id: DifficultyId | undefined | null): DifficultyDef {
  return DIFFICULTIES[id ?? DEFAULT_DIFFICULTY] ?? DIFFICULTIES[DEFAULT_DIFFICULTY];
}
