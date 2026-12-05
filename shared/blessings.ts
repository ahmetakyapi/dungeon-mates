// ==========================================
// Dungeon Mates — Sunak Kutsamaları
//
// Sunak odasındaki sunağa dokunan ilk oyuncu onu herkes için uyandırır: sunak üç
// kutsama sunar, ekipteki HERKES o üçünden kendi seçimini yapar. Seçim run boyu
// kalır. Bazıları iki yüzlüdür (bir şey verir, bir şey alır) — yetenek ağacının
// üstüne run'dan run'a değişen ikinci bir build katmanı.
//
// Co-op'ta herkes aynı üç seçeneği görür ama ayrı seçer; böylece "sen altını al,
// ben hasarı" pazarlığı doğar ve kimse başkasının kararını beklemez.
// ==========================================

export type BlessingId =
  | 'might' | 'bulwark' | 'windstep' | 'scholar' | 'precision' | 'reaper'
  | 'resonance' | 'phoenix'
  | 'blood_oath' | 'glass_blade' | 'greed';

/** `boon` yalnızca verir; `pact` bir bedel ister — arayüz ikisini ayırt eder. */
export type BlessingKind = 'boon' | 'pact';

/**
 * Bir oyuncunun kutsamalardan gelen toplam değiştiricileri. Player bunları stat
 * hesabında, GameRoom hasar/ödül akışında okur. Çarpanlar 1, eklemeler 0 ile başlar.
 */
export type BlessingMods = {
  attackMult: number;
  maxHpMult: number;
  defenseFlat: number;
  speedMult: number;
  damageTakenMult: number;
  goldMult: number;
  xpMult: number;
  critChance: number;
  lifesteal: number;
  /** Öldürme başına iyileşme, max canın oranı. */
  killHealPct: number;
  /** Durum kombosu (Kırılma/Patlama) hasar çarpanı. */
  comboDamageMult: number;
  /** Ölümden bir kez geri dönme hakkı (Anka Közü). */
  phoenixCharges: number;
};

export function createBlessingMods(): BlessingMods {
  return {
    attackMult: 1, maxHpMult: 1, defenseFlat: 0, speedMult: 1, damageTakenMult: 1,
    goldMult: 1, xpMult: 1, critChance: 0, lifesteal: 0, killHealPct: 0,
    comboDamageMult: 1, phoenixCharges: 0,
  };
}

export type BlessingDef = {
  id: BlessingId;
  name: string;
  description: string;
  kind: BlessingKind;
  emoji: string;
  /** Bu kattan önce sunulmaz. */
  minFloor: number;
  /** Çarpanlar çarpılır, eklemeler toplanır — bkz. applyBlessing. */
  mods: Partial<BlessingMods>;
};

export const BLESSINGS: Record<BlessingId, BlessingDef> = {
  might: {
    id: 'might', name: 'Kudret Kutsaması', kind: 'boon', emoji: '⚔️', minFloor: 1,
    description: 'Saldırı gücün %18 artar',
    mods: { attackMult: 1.18 },
  },
  bulwark: {
    id: 'bulwark', name: 'Taş Deri', kind: 'boon', emoji: '🪨', minFloor: 1,
    description: 'Maksimum canın %20, savunman 6 artar',
    mods: { maxHpMult: 1.2, defenseFlat: 6 },
  },
  windstep: {
    id: 'windstep', name: 'Rüzgâr Adımı', kind: 'boon', emoji: '🍃', minFloor: 1,
    description: 'Hareket hızın %12 artar',
    mods: { speedMult: 1.12 },
  },
  scholar: {
    id: 'scholar', name: 'Kadim Bilgi', kind: 'boon', emoji: '📜', minFloor: 1,
    description: 'Kazandığın XP %25 artar',
    mods: { xpMult: 1.25 },
  },
  precision: {
    id: 'precision', name: 'Keskin Göz', kind: 'boon', emoji: '🎯', minFloor: 1,
    description: 'Kritik vuruş şansın %12 artar',
    mods: { critChance: 0.12 },
  },
  reaper: {
    id: 'reaper', name: 'Hasat', kind: 'boon', emoji: '🌾', minFloor: 1,
    description: 'Her öldürmede maksimum canının %4\'ü kadar iyileşirsin',
    mods: { killHealPct: 0.04 },
  },
  resonance: {
    id: 'resonance', name: 'Tepkime Ustası', kind: 'boon', emoji: '🧪', minFloor: 3,
    description: 'Kırılma ve Patlama komboların %60 daha fazla hasar verir',
    mods: { comboDamageMult: 1.6 },
  },
  phoenix: {
    id: 'phoenix', name: 'Anka Közü', kind: 'boon', emoji: '🪶', minFloor: 3,
    description: 'Bir kez, öldüğün anda canının %65\'iyle ayağa kalkarsın',
    mods: { phoenixCharges: 1 },
  },
  blood_oath: {
    id: 'blood_oath', name: 'Kan Yemini', kind: 'pact', emoji: '🩸', minFloor: 2,
    description: 'Verdiğin hasarın %7\'si can olarak döner, ama maksimum canın %12 azalır',
    mods: { lifesteal: 0.07, maxHpMult: 0.88 },
  },
  glass_blade: {
    id: 'glass_blade', name: 'Cam Kılıç', kind: 'pact', emoji: '🗡️', minFloor: 2,
    description: 'Saldırı gücün %35 artar, ama aldığın hasar %20 artar',
    mods: { attackMult: 1.35, damageTakenMult: 1.2 },
  },
  greed: {
    id: 'greed', name: 'Açgözlülük', kind: 'pact', emoji: '💰', minFloor: 1,
    description: 'Topladığın altın %60 artar, ama aldığın hasar %10 artar',
    mods: { goldMult: 1.6, damageTakenMult: 1.1 },
  },
} as const;

export const BLESSING_IDS = Object.keys(BLESSINGS) as BlessingId[];

/** Bir sunağın sunduğu seçenek sayısı. */
export const BLESSING_OFFER_SIZE = 3;

const MULT_KEYS: ReadonlyArray<keyof BlessingMods> = [
  'attackMult', 'maxHpMult', 'speedMult', 'damageTakenMult', 'goldMult', 'xpMult', 'comboDamageMult',
];

/** Bir kutsamayı mevcut değiştiricilerin üstüne işle (yerinde değiştirir). */
export function applyBlessing(mods: BlessingMods, id: BlessingId): void {
  const def = BLESSINGS[id];
  if (!def) return;
  for (const key of Object.keys(def.mods) as Array<keyof BlessingMods>) {
    const value = def.mods[key];
    if (value === undefined) continue;
    if (MULT_KEYS.includes(key)) mods[key] *= value;
    else mods[key] += value;
  }
}

export function isBlessingId(value: unknown): value is BlessingId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(BLESSINGS, value);
}

/**
 * Bir sunak için üç farklı kutsama seç. En az biri `boon` olur — üçü de bedelli
 * çıkarsa oyuncunun "güvenli" bir seçeneği kalmaz.
 */
export function rollBlessingOffer(floor: number, rng: () => number = Math.random): BlessingId[] {
  const pool = BLESSING_IDS.filter((id) => BLESSINGS[id].minFloor <= floor);
  // Fisher-Yates
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = pool[i]; pool[i] = pool[j]; pool[j] = tmp;
  }
  const offer = pool.slice(0, BLESSING_OFFER_SIZE);
  if (!offer.some((id) => BLESSINGS[id].kind === 'boon')) {
    const boon = pool.find((id) => BLESSINGS[id].kind === 'boon');
    if (boon) offer[offer.length - 1] = boon;
  }
  return offer;
}
