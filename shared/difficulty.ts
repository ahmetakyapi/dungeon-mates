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
  /** Run sonunda kazanılan kadim şard çarpanı (meta ilerleme). */
  shardMult: number;
};

export const DIFFICULTIES: Record<DifficultyId, DifficultyDef> = {
  easy: {
    id: 'easy', name: 'Kolay', color: '#4ade80',
    description: 'Canavarlar daha zayıf, iksir bol. Ödüller biraz düşük.',
    monsterHp: 0.8, monsterDamage: 0.75, eliteChance: 0.6,
    gold: 0.9, xp: 0.9, soloLives: 3, potionDrop: 1.25, shardMult: 0.75,
  },
  normal: {
    id: 'normal', name: 'Normal', color: '#facc15',
    description: 'Zindanın tasarlandığı denge.',
    monsterHp: 1, monsterDamage: 1, eliteChance: 1,
    gold: 1, xp: 1, soloLives: 2, potionDrop: 1, shardMult: 1,
  },
  hard: {
    id: 'hard', name: 'Zor', color: '#f97316',
    description: 'Daha dayanıklı ve sert canavarlar, daha çok elit. Altın ve XP artar.',
    monsterHp: 1.25, monsterDamage: 1.25, eliteChance: 1.4,
    gold: 1.25, xp: 1.15, soloLives: 2, potionDrop: 0.9, shardMult: 1.5,
  },
  nightmare: {
    id: 'nightmare', name: 'Kâbus', color: '#ef4444',
    description: 'Her oda bir sınav, tek kişilikte tek can. En büyük ödül burada.',
    monsterHp: 1.55, monsterDamage: 1.5, eliteChance: 1.9,
    gold: 1.6, xp: 1.3, soloLives: 1, potionDrop: 0.75, shardMult: 2.25,
  },
} as const;

export const DIFFICULTY_ORDER: readonly DifficultyId[] = ['easy', 'normal', 'hard', 'nightmare'];
export const DEFAULT_DIFFICULTY: DifficultyId = 'normal';

/** Elit şansı hiçbir kademede bunu aşmaz — her odada elit, elit olmaktan çıkar. */
export const ELITE_CHANCE_CAP = 0.85;

/** İstemciden gelen değeri doğrulamak için. */
export function isDifficultyId(value: unknown): value is DifficultyId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(DIFFICULTIES, value);
}

export function difficultyDef(id: DifficultyId | undefined | null): DifficultyDef {
  return DIFFICULTIES[id ?? DEFAULT_DIFFICULTY] ?? DIFFICULTIES[DEFAULT_DIFFICULTY];
}
