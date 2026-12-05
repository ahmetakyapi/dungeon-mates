// ==========================================
// Dungeon Mates — Boss Dövüşleri
//
// Boss'ların faz eşikleri, yeni mekanikleri ve hangi boss'un nerede çıktığı.
// Sayılar burada durur ki denge tek yerden okunsun; sunucu AI'ı
// (server/entities/BossAI.ts, BossMechanics.ts) yalnızca uygular.
//
// Üç kural her boss için geçerli:
//   1. Faz = yeni mekanik. Can eşiği geçilince boss hızlanmakla kalmaz, yeni
//      bir şey yapmaya başlar (bkz. BOSS_PHASES).
//   2. Tehlikeli her şeyin telegrafı var (üstündeki koni/çember ya da yerdeki
//      tehlike alanı — shared/dangers.ts) ve bir cevabı var.
//   3. Kalabalık takım yalnız daha çok can görmez: daha çok alan, daha çok
//      yardımcı görür (bkz. partyExtra).
//
// Süreler tick (20 tick = 1 sn), mesafeler kare.
// ==========================================

import type { MonsterType } from './monsters';
import { BOSS_RUSH_FLOORS, STORY_FLOORS } from './modes';

/** Can oranı bu eşiklerin altına indikçe bossPhase 1, 2, 3… olur. */
export const BOSS_PHASES: Partial<Record<MonsterType, readonly number[]>> = {
  boss_forge_guardian: [0.66, 0.33],
  boss_spider_queen: [0.66, 0.33],
  boss_stone_warden: [0.65, 0.35],
  boss_flame_knight: [0.6, 0.3],
  boss_demon: [0.75, 0.5, 0.25],
  boss_goblin_king: [0.5],
  boss_hag: [0.66, 0.33],
  boss_spriggan: [0.66, 0.33],
  boss_cinder_dragon: [0.7, 0.35],
};

/** Bu can oranındaki faz numarası. */
export function bossPhaseAt(type: MonsterType, hpRatio: number): number {
  const steps = BOSS_PHASES[type];
  if (!steps) return 0;
  let phase = 0;
  for (const threshold of steps) if (hpRatio <= threshold) phase++;
  return phase;
}

export function bossPhaseCount(type: MonsterType): number {
  return (BOSS_PHASES[type]?.length ?? 0) + 1;
}

// --- Yumuşak öfke sayacı ---
// Dövüş uzadıkça boss sertleşir: bir duvar değil, bir eğim. Süre dolunca her
// adımda saldırısı artar; böylece sonsuza kadar kaçarak kazanılmaz ama tek bir
// hata da dövüşü bitirmez.
export const BOSS_ENRAGE_AFTER_TICKS = 3000; // 150 sn
export const BOSS_ENRAGE_STEP_TICKS = 200;
export const BOSS_ENRAGE_ATTACK_PER_STACK = 0.08;
export const BOSS_ENRAGE_MAX_STACKS = 10;
/** Bekçilerin sayacı daha kısa: can havuzları da küçük. */
export const MINIBOSS_ENRAGE_AFTER_TICKS = 2200;

/** Üç ve dört kişilik takımda mekaniğe eklenen fazlalık (alan, yardımcı…). */
export function partyExtra(partySize: number): number {
  return partySize >= 4 ? 2 : partySize >= 3 ? 1 : 0;
}

// --- Mekanik ayarları ---
export const BOSS_TUNING = {
  // Demirci Koruyucu
  forge: {
    /** Faz 1 — Kıvılcım Yağmuru: her oyuncunun ayağına bir kıvılcım. */
    sparkCooldown: 130,
    sparkRadius: 1.3,
    sparkArmTicks: 22,
    sparkDamageMult: 1.1,
    /** Faz 2 — Ocak Hattı: boss'tan çıkan alev şeritleri. */
    laneCooldown: 170,
    laneLength: 7,
    laneHalfWidth: 0.6,
    laneArmTicks: 24,
    laneLingerTicks: 30,
    laneDamageMult: 1.25,
  },
  // Selvira
  queen: {
    /** Faz 1 — Ağ Tarlası: oyuncuların altına kalıcı, yavaşlatan ağ. */
    webCooldown: 120,
    webRadius: 1.7,
    webArmTicks: 14,
    webLingerTicks: 160,
    webSlowMult: 0.5,
    /** Faz 2 — Tavandan İniş: kaybolur, hedefin üstüne düşer, yavru bırakır. */
    leapCooldown: 180,
    leapRiseTicks: 10,
    leapArmTicks: 24,
    leapRadius: 2.4,
    leapDamageMult: 1.6,
    leapBroodCount: 1,
  },
  // Taş Muhafız
  warden: {
    /** Faz 1 — Göçük: tavandan taş düşer; biri her oyuncunun tam üstüne. */
    rockCooldown: 140,
    rockRadius: 1.2,
    rockArmTicks: 26,
    rockDamageMult: 1.2,
    rockStunTicks: 10,
    rockExtra: 2,
    rockScatter: 3.2,
    /** Faz 2 — Çatlak: boss'tan dışarı taş şeritleri. */
    crackCooldown: 160,
    crackLength: 8,
    crackHalfWidth: 0.55,
    crackArmTicks: 26,
    crackDamageMult: 1.3,
    crackArms: 4,
  },
  // Alev Şövalyesi
  knight: {
    /** Hücum artık telegraflı: şerit bu kadar dolar, sonra koşar. */
    chargeWindupTicks: 14,
    chargeHalfWidth: 0.8,
    /** Faz 1 — hücumun arkasında alev izi kalır. */
    trailLingerTicks: 70,
    trailTickDamageMult: 0.25,
    /** Faz 2 — Zincirleme Hücum: art arda bu kadar hücum. */
    chainCharges: 3,
    chainGapTicks: 8,
    /** Kalabalık takım: dönen kılıç ötekilerin ayağına kor düşürür. */
    emberRadius: 1.3,
    emberArmTicks: 22,
    emberDamageMult: 1.0,
  },
  // Karanmir
  demon: {
    /** Faz 1+ — Ateş-i Kadim Sütunları. */
    pillarCooldown: 170,
    pillarRadius: 1.5,
    pillarArmTicks: 24,
    pillarLingerTicks: 30,
    pillarDamageMult: 1.2,
    /** Faz 2+ — Haç Alevi: dört kollu, her seferinde 45° dönen alev haçı. */
    crossCooldown: 200,
    crossLength: 9,
    crossHalfWidth: 0.7,
    crossArmTicks: 26,
    crossLingerTicks: 24,
    crossDamageMult: 1.3,
  },
  // Gorbak Reis
  goblin: {
    bombCooldown: 110,
    bombRadius: 1.5,
    bombArmTicks: 24,
    bombDamageMult: 1.3,
    /** Faz 1 — Yağma Çağrısı ve Bıçak Fırtınası. */
    callCooldown: 260,
    spinCooldown: 130,
    spinRadius: 2.3,
    spinDamageMult: 1.5,
  },
  // Morga Ana
  hag: {
    poolCooldown: 100,
    poolRadius: 1.7,
    poolArmTicks: 18,
    poolLingerTicks: 120,
    poolDamageMult: 0.9,
    poolSlowMult: 0.6,
    preferredMin: 4,
    /** Faz 1 — kaçış ışınlanması ve Üçlü Lanet. */
    blinkCooldown: 90,
    blinkTicks: 8,
    blinkTriggerDist: 2.6,
    tripleCooldown: 150,
    tripleRadius: 1.4,
    tripleSpacing: 2.2,
    tripleArmTicks: 18,
    tripleStepTicks: 6,
    tripleDamageMult: 1.2,
    /** Faz 2 — Lanet Halkası: çevresinde halka; güvenli yer ya dibi ya uzağı. */
    ringCooldown: 170,
    ringCount: 6,
    ringDistance: 3.2,
    ringRadius: 1.35,
    ringArmTicks: 24,
    ringDamageMult: 1.3,
    puppetCount: 2,
  },
  // Kirli Filiz
  spriggan: {
    rootCooldown: 100,
    rootLength: 8,
    rootHalfWidth: 0.5,
    rootArmTicks: 20,
    rootDamageMult: 1.2,
    rootStunTicks: 12,
    /** Faz 1 — Tohum: fidanlar yaşadıkça boss iyileşir. */
    saplingCount: 2,
    saplingHpMult: 0.45,
    saplingReplantTicks: 400,
    /** Fidan başına, 20 tick'te bir, boss azami canının bu kadarı. */
    saplingHealFraction: 0.004,
    /** Faz 2 — Spor Bulutu ve yelpaze kökler. */
    sporeCooldown: 140,
    sporeRadius: 1.7,
    sporeArmTicks: 18,
    sporeLingerTicks: 90,
    sporeTickDamageMult: 0.2,
    rootFan: 3,
    rootFanSpread: 0.38,
  },
  // Azhar, Kül Ejderi
  dragon: {
    breathCooldown: 130,
    breathRadius: 5,
    breathArc: Math.PI / 4.5,
    breathWindupTicks: 22,
    breathDamageMult: 1.4,
    breathLaneLingerTicks: 60,
    breathLaneHalfWidth: 0.8,
    /** Faz 1 — Kanat Çırpışı: iter, ardından herkesin üstüne kor. */
    gustCooldown: 190,
    gustRadius: 3.2,
    gustDamageMult: 0.6,
    meteorRadius: 1.5,
    meteorArmTicks: 24,
    meteorDamageMult: 1.2,
    /** Faz 2 — Kor Yağmuru: sürekli, aralıklı. */
    rainInterval: 60,
    rainCount: 2,
    rainScatter: 3.5,
  },
  /** Bütün alan mekaniklerinde kalıcı alev/zehir hasarının aralığı. */
  lingerTickInterval: 10,
} as const;

// --- Kim nerede ---

/** Hikâye boss'ları (tema katına göre). Son kat her zaman Karanmir. */
export const STORY_BOSS_BY_FLOOR: Readonly<Record<number, MonsterType>> = {
  3: 'boss_forge_guardian',
  5: 'boss_spider_queen',
  7: 'boss_stone_warden',
  8: 'boss_flame_knight',
  10: 'boss_demon',
};

/**
 * Bekçiler: boss'suz katlarda Şampiyon odasını tutan ara boss'lar. Temizlemek
 * zorunlu (merdiven bütün odalar bitince açılır), kat boss'u değiller.
 */
export const MINI_BOSS_BY_FLOOR: Readonly<Record<number, MonsterType>> = {
  2: 'boss_goblin_king',
  4: 'boss_hag',
  6: 'boss_spriggan',
  9: 'boss_cinder_dragon',
};

export const MINI_BOSSES: readonly MonsterType[] = [
  'boss_goblin_king', 'boss_hag', 'boss_spriggan', 'boss_cinder_dragon',
];

export function isMiniBoss(type: MonsterType): boolean {
  return MINI_BOSSES.includes(type);
}

/** Bir Bekçi kat boss'u olarak (Boss Koşusu, Sonsuz Derinlik) çıkınca canı. */
export const MINIBOSS_AS_MAIN_HP_MULT = 1.6;
/** Şampiyon odasını Bekçi'nin tutma olasılığı; kalanında adlı bir şampiyon çıkar. */
export const MINIBOSS_CHANCE = 0.65;
/** Bekçinin yanındaki koruma sayısı (üç-dört kişide bir fazla). */
export const MINIBOSS_GUARDS = 1;

/** Boss Koşusu: her aşamada bu havuzdan biri çıkar (son aşama hep Karanmir). */
export const BOSS_RUSH_POOL: Readonly<Record<number, readonly MonsterType[]>> = {
  3: ['boss_forge_guardian', 'boss_goblin_king'],
  5: ['boss_spider_queen', 'boss_hag'],
  7: ['boss_stone_warden', 'boss_spriggan'],
  8: ['boss_flame_knight', 'boss_cinder_dragon'],
  10: ['boss_demon'],
};

/** Sonsuz Derinlik'te 10. kattan sonra dönen havuz: dokuz boss'un hepsi. */
export const ENDLESS_BOSS_POOL: readonly MonsterType[] = [
  'boss_forge_guardian', 'boss_spider_queen', 'boss_stone_warden', 'boss_flame_knight', 'boss_demon',
  ...MINI_BOSSES,
];

/** Boss'un çağırdığı yardımcı tipi. */
export const BOSS_MINION: Partial<Record<MonsterType, MonsterType>> = {
  boss_demon: 'skeleton',
  boss_spider_queen: 'spider',
  boss_forge_guardian: 'skeleton',
  boss_stone_warden: 'gargoyle',
  boss_flame_knight: 'lava_slime',
  boss_goblin_king: 'bomber',
  boss_hag: 'wraith',
  boss_spriggan: 'mushroom',
  boss_cinder_dragon: 'fire_imp',
};

/** Faz geçişinde boss'un söylediği tek satır (faz numarasına göre). */
export const BOSS_PHASE_LINES: Partial<Record<MonsterType, Readonly<Record<number, string>>>> = {
  boss_demon: {
    1: 'Acı... her yeri sarıyor...',
    2: 'Ateş! Daha fazla ateş!',
    3: 'DURDURUN BENİ!',
  },
  boss_spider_queen: {
    1: 'Ağlarım... her yere yayılacak!',
    2: 'Hat düşmeyecek. Ben düşmeden olmaz.',
  },
  boss_forge_guardian: {
    1: 'Ocak kızışıyor!',
    2: 'Son döküm... bütün ocak yansın!',
  },
  boss_stone_warden: {
    1: 'Bahçe üstünüze çöksün.',
    2: 'Taş çatlar. Ben çatlamam.',
  },
  boss_flame_knight: {
    1: 'Bastığım yer yanar.',
    2: 'Dur diyemiyorum. Kaç!',
  },
  boss_goblin_king: {
    1: 'Çocuklar! Yağma var!',
  },
  boss_hag: {
    1: 'Yerinde duran falına bakar.',
    2: 'Kuklalarım, pazar açıldı!',
  },
  boss_spriggan: {
    1: 'Kök salıyorum. Sayfalar benim.',
    2: 'Solmam. Sen solarsın.',
  },
  boss_cinder_dragon: {
    1: 'Dualar kül oldu. Sıra sizde.',
    2: 'Gök yanıyor!',
  },
};

/** Boss Koşusu aşamasının kat numarası geçerli mi (denetimler için). */
export function bossRushPoolComplete(): boolean {
  return BOSS_RUSH_FLOORS.every((f) => (BOSS_RUSH_POOL[f]?.length ?? 0) > 0) && STORY_FLOORS === 10;
}
