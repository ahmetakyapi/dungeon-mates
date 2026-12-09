// ==========================================
// Dungeon Mates — Kalıntı Yükü (sefer içi build katmanı)
//
// Seferde bulunan kalıntılar: hazine odası, şampiyon/bekçi, boss, sunak ve
// dükkân verir; seviye atlayınca da "üçten birini seç" kartlarıyla gelir ya da
// büyür (en çok 3. derece). Her kalıntının etiketleri var; aynı etiketten iki ve
// üç ayrı kalıntı tutunca set bonusu açılır. Belirli bir silah + belirli bir
// kalıntı bir araya gelince silah EVRİLİR (yeni etki, yeni görünüm).
//
// Burası yalnız VERİ ve saf hesap: sayıların hepsi burada. Sunucu
// (`server/RelicEffects.ts`) uygular, istemci aynı fonksiyonlarla gösterir.
// Kalıcı (seferler arası) kalıntılar ayrı bir şeydir: `META_UPGRADES` ("Kadim
// Kalıntılar"). Karışmasın diye bunlar oyuncuya "Tılsım" adıyla görünür; kodda `relic`.
// ==========================================

import type { PlayerClass } from './classes';
import type { TalentDef, TalentId } from './talents';
import { TALENT_TREE } from './talents';

export type RelicTag = 'fire' | 'ice' | 'poison' | 'crit' | 'summon' | 'shield' | 'speed' | 'mana' | 'coop';
export type RelicRarity = 'common' | 'rare' | 'epic' | 'legendary';

export const RELIC_TAGS: readonly RelicTag[] = ['fire', 'ice', 'poison', 'crit', 'summon', 'shield', 'speed', 'mana', 'coop'];

export const RELIC_TAG_INFO: Record<RelicTag, { name: string; color: string; icon: string }> = {
  fire: { name: 'Ateş', color: '#ff8a4c', icon: 'flame' },
  ice: { name: 'Buz', color: '#7dd3fc', icon: 'snow' },
  poison: { name: 'Zehir', color: '#a3e635', icon: 'venom' },
  crit: { name: 'Kritik', color: '#fbbf24', icon: 'target' },
  summon: { name: 'Çağrı', color: '#c4b5fd', icon: 'ghost' },
  shield: { name: 'Kalkan', color: '#94a3b8', icon: 'shield' },
  speed: { name: 'Hız', color: '#5eead4', icon: 'dash' },
  mana: { name: 'Mana', color: '#60a5fa', icon: 'orb' },
  coop: { name: 'Yoldaş', color: '#f9a8d4', icon: 'link' },
};

export const RELIC_RARITY: Record<RelicRarity, { label: string; color: string }> = {
  common: { label: 'Sıradan', color: '#c8c3b8' },
  rare: { label: 'Ender', color: '#60a5fa' },
  epic: { label: 'Destansı', color: '#c084fc' },
  legendary: { label: 'Efsane', color: '#fbbf24' },
};

export const RELIC_MAX_RANK = 3;
/** Derece başına etki çarpanı: ikinci ve üçüncü derece azalan getiriyle büyür. */
export const RANK_SCALE: readonly number[] = [1, 1.6, 2.2];

/** Talent etkileriyle aynı anahtarlar — Player ikisini aynı torbada toplar (düz ekleme). */
export type BuildStats = TalentDef['effects'];

/** Yüzde değiştiriciler (0.1 = +%10). Player bunları kutsama çarpanlarının üstüne biner. */
export type BuildPct = {
  attack?: number;
  maxHp?: number;
  speed?: number;
  /** Negatif = daha az hasar alırsın. */
  damageTaken?: number;
  gold?: number;
  xp?: number;
  /** Kırılma / Patlama / Donma kombo hasarı. */
  combo?: number;
  /** Öldürme başına maksimum canın bu oranı kadar şifa. */
  killHeal?: number;
  lifesteal?: number;
  /** Ölümden dönme hakkı (Anka Tüyü). */
  phoenix?: number;
};

/** Koşullu ve tetiklenen etkiler — sunucu (`RelicEffects`) yorumlar. */
export type BuildProcs = {
  burnOnHit: number;
  chillOnHit: number;
  poisonOnHit: number;
  /** Üşümüş düşmana isabet bu olasılıkla dondurur. */
  freezeOnChilled: number;
  fireDamagePct: number;
  vsBurningPct: number;
  vsChilledPct: number;
  vsPoisonedPct: number;
  /** Canı %30'un altındaki düşmana. */
  executePct: number;
  vsElitePct: number;
  movingPct: number;
  highManaPct: number;
  /** Yakındaki her dost için (en çok 3). */
  allyPct: number;
  killExplodeChance: number;
  burningExplode: boolean;
  poisonSpread: boolean;
  critHealPct: number;
  critMana: number;
  manaOnPoisonedHit: number;
  /**
   * Kalıcı ruh sayısı ve ruhların TOPLAM gücü: saniyedeki ruh hasarı = wispPower *
   * oyuncunun temel saldırı hasar hızı. Sayı yalnız kaç hedefe dağıldığını belirler.
   */
  wisps: number;
  wispPower: number;
  wispFire: boolean;
  wispCrit: boolean;
  /** Ruh atış aralığı çarpanı (<1 daha hızlı). */
  wispRateMult: number;
  tempWispChance: number;
  /** Bu kadar tick'te bir kalkan; 0 = yok. */
  barrierEvery: number;
  barrierPct: number;
  frostPulse: boolean;
  /** Yakındaki dostlara saniyede can. */
  allyRegen: number;
  allyCrit: number;
  /** Yanında dost varken sen ve yakındaki dostlar: saldırı yüzdesi, düz savunma. */
  allyAttackPct: number;
  allyDefense: number;
  /** Yanında dost varken aldığın hasar (negatif = az). */
  nearAllyDamageTaken: number;
  killHealAllies: number;
};

export type RelicEffectBlock = {
  stats?: BuildStats;
  pct?: BuildPct;
  procs?: Partial<BuildProcs>;
};

export type RelicId =
  | 'kor_tasi' | 'ejder_yuregi' | 'barut_fici' | 'anka_tuyu'
  | 'ayaz_parcasi' | 'buz_kalbi' | 'kis_ruhu' | 'buzul_zirhi'
  | 'zehir_kesesi' | 'engerek_disi' | 'veba_sisesi' | 'kara_lale'
  | 'kartal_gozu' | 'keskin_tas' | 'kan_kokusu' | 'olum_fermani' | 'sans_zari'
  | 'ruh_feneri' | 'kemik_muska' | 'golge_ikiz' | 'ates_cini'
  | 'tas_kabuk' | 'kalkan_kirigi' | 'dikenli_halka' | 'dev_kemeri' | 'kan_kadehi'
  | 'ruzgar_tuyu' | 'cevik_eldiven' | 'kum_saati' | 'golge_pelerini'
  | 'mana_kristali' | 'arkan_muhur' | 'akis_tasi'
  | 'kardeslik_muhru' | 'bekci_feneri' | 'savas_davulu' | 'can_bagi' | 'ortak_ocak'
  | 'akrep_ignesi' | 'kukurt_tozu' | 'kirag_bicagi';

export type RelicDef = {
  id: RelicId;
  name: string;
  rarity: RelicRarity;
  tags: readonly RelicTag[];
  /** `PixelIcon` adı. */
  icon: string;
  /** Yalnız 2+ kişilik odada sunulur (tek başına işe yaramaz). */
  partyOnly?: boolean;
  effect: (rank: number) => RelicEffectBlock;
  describe: (rank: number) => string;
};

/** Dereceye göre ölçeklenmiş değer. */
export function rankValue(base: number, rank: number, digits = 3): number {
  const r = Math.max(1, Math.min(RELIC_MAX_RANK, Math.floor(rank)));
  const f = 10 ** digits;
  return Math.round(base * RANK_SCALE[r - 1] * f) / f;
}
const pct = (v: number): string => `%${Math.round(v * 100)}`;
const int = (v: number): number => Math.round(v);

const R = rankValue;

/** Ruhların atış aralığı (tick) ve menzili (karo). */
export const WISP_TUNING = { intervalTicks: 24, range: 6.5, tempLifeTicks: 120, tempMax: 3, tempPower: 0.12 } as const;
/** Patlama/yayılma sayıları. */
export const RELIC_TUNING = {
  explodeRadius: 2.1,
  /** Patlama hasarı = saldırı * bu. */
  explodeAttackMult: 0.6,
  spreadRadius: 2.6,
  spreadAttackMult: 0.25,
  /** Tetiklenen ateş/zehir vuruşunun hasarı = saldırı * bu (asıl iş durum etkisi). */
  procAttackMult: 0.15,
  executeThreshold: 0.3,
  coopRadius: 4.5,
  maxAllies: 3,
  critHealCooldownTicks: 10,
  barrierTicks: 8 * 20,
  frostPulseRadius: 2.6,
  chillTicks: 40,
  freezeTicks: 30,
} as const;

export const RELICS: Readonly<Record<RelicId, RelicDef>> = {
  // --- Ateş ---
  kor_tasi: {
    id: 'kor_tasi', name: 'Kor Taşı', rarity: 'common', tags: ['fire'], icon: 'flame',
    effect: (r) => ({ procs: { burnOnHit: R(0.08, r) } }),
    describe: (r) => `Vuruşların ${pct(R(0.08, r))} ihtimalle düşmanı tutuşturur`,
  },
  ejder_yuregi: {
    id: 'ejder_yuregi', name: 'Ejder Yüreği', rarity: 'rare', tags: ['fire'], icon: 'heart',
    effect: (r) => ({ procs: { burnOnHit: R(0.04, r), fireDamagePct: R(0.1, r), vsBurningPct: R(0.06, r) } }),
    describe: (r) => `Vuruşların ${pct(R(0.04, r))} ihtimalle tutuşturur; ateş hasarın ${pct(R(0.1, r))}, yanana verdiğin hasar ${pct(R(0.06, r))} artar`,
  },
  barut_fici: {
    id: 'barut_fici', name: 'Barut Fıçısı', rarity: 'epic', tags: ['fire'], icon: 'bomb',
    effect: (r) => ({ procs: { killExplodeChance: R(0.2, r) } }),
    describe: (r) => `Öldürdüğün düşman ${pct(R(0.2, r))} ihtimalle patlar, çevresini yakar`,
  },
  anka_tuyu: {
    id: 'anka_tuyu', name: 'Anka Tüyü', rarity: 'legendary', tags: ['fire', 'shield'], icon: 'wing',
    effect: (r) => ({ pct: { phoenix: 1, maxHp: 0.05 * (r - 1) }, procs: { fireDamagePct: R(0.06, r) } }),
    describe: (r) => `Bir kez ölümden dönersin; ateş hasarın ${pct(R(0.06, r))} artar${r > 1 ? `, canın ${pct(0.05 * (r - 1))} artar` : ''}`,
  },

  // --- Buz ---
  ayaz_parcasi: {
    id: 'ayaz_parcasi', name: 'Ayaz Parçası', rarity: 'common', tags: ['ice'], icon: 'snow',
    effect: (r) => ({ procs: { chillOnHit: R(0.1, r) } }),
    describe: (r) => `Vuruşların ${pct(R(0.1, r))} ihtimalle üşütür; üşüyen düşman Kırılma'ya açılır`,
  },
  buz_kalbi: {
    id: 'buz_kalbi', name: 'Buz Kalbi', rarity: 'rare', tags: ['ice', 'shield'], icon: 'gem',
    effect: (r) => ({ stats: { defense: int(R(4, r)) }, procs: { chillOnHit: R(0.05, r), vsChilledPct: R(0.1, r) } }),
    describe: (r) => `+${int(R(4, r))} savunma; vuruşların ${pct(R(0.05, r))} ihtimalle üşütür, üşüyen ya da donmuş düşmana hasarın ${pct(R(0.1, r))} artar`,
  },
  kis_ruhu: {
    id: 'kis_ruhu', name: 'Kış Ruhu', rarity: 'epic', tags: ['ice'], icon: 'moon',
    effect: (r) => ({ pct: { combo: R(0.25, r) }, procs: { chillOnHit: R(0.05, r) } }),
    describe: (r) => `Kırılma, Patlama ve Donma ${pct(R(0.25, r))} daha sert; vuruşların ${pct(R(0.05, r))} ihtimalle üşütür`,
  },
  buzul_zirhi: {
    id: 'buzul_zirhi', name: 'Buzul Zırhı', rarity: 'rare', tags: ['ice', 'shield'], icon: 'armor',
    effect: (r) => ({ procs: { barrierEvery: 180, barrierPct: R(0.05, r), frostPulse: true } }),
    describe: (r) => `9 saniyede bir canının ${pct(R(0.05, r))} oranında kalkan kazanırsın; kalkan gelince yakındakiler üşür`,
  },

  kirag_bicagi: {
    id: 'kirag_bicagi', name: 'Kırağı Bıçağı', rarity: 'rare', tags: ['ice', 'crit'], icon: 'gem',
    effect: (r) => ({ stats: { critChance: R(0.02, r) }, procs: { chillOnHit: R(0.06, r), vsChilledPct: R(0.05, r) } }),
    describe: (r) => `Vuruşların ${pct(R(0.06, r))} ihtimalle üşütür; üşüyene hasarın ${pct(R(0.05, r))}, kritik şansın ${pct(R(0.02, r))} artar`,
  },

  // --- Zehir ---
  zehir_kesesi: {
    id: 'zehir_kesesi', name: 'Zehir Kesesi', rarity: 'common', tags: ['poison'], icon: 'venom',
    effect: (r) => ({ procs: { poisonOnHit: R(0.1, r) } }),
    describe: (r) => `Vuruşların ${pct(R(0.1, r))} ihtimalle zehirler; zehirliye ateş Patlama yapar`,
  },
  engerek_disi: {
    id: 'engerek_disi', name: 'Engerek Dişi', rarity: 'rare', tags: ['poison'], icon: 'dagger',
    effect: (r) => ({ procs: { vsPoisonedPct: R(0.12, r), poisonOnHit: R(0.04, r) } }),
    describe: (r) => `Zehirli düşmana hasarın ${pct(R(0.12, r))} artar; vuruşların ${pct(R(0.04, r))} ihtimalle zehirler`,
  },
  veba_sisesi: {
    id: 'veba_sisesi', name: 'Veba Şişesi', rarity: 'epic', tags: ['poison'], icon: 'flask',
    effect: (r) => ({ procs: { poisonSpread: true, vsPoisonedPct: R(0.06, r) } }),
    describe: (r) => `Zehirli düşman ölünce zehir çevresine yayılır; zehirliye hasarın ${pct(R(0.06, r))} artar`,
  },
  kara_lale: {
    id: 'kara_lale', name: 'Kara Lale', rarity: 'rare', tags: ['poison', 'mana'], icon: 'leaf',
    effect: (r) => ({ stats: { maxMana: int(R(10, r)) }, procs: { manaOnPoisonedHit: R(1.2, r, 1) } }),
    describe: (r) => `+${int(R(10, r))} maksimum mana; zehirli düşmana her isabet ${R(1.2, r, 1)} mana verir`,
  },

  akrep_ignesi: {
    id: 'akrep_ignesi', name: 'Akrep İğnesi', rarity: 'rare', tags: ['poison', 'speed'], icon: 'dagger',
    effect: (r) => ({ procs: { poisonOnHit: R(0.06, r), movingPct: R(0.04, r) } }),
    describe: (r) => `Vuruşların ${pct(R(0.06, r))} ihtimalle zehirler; hareket ederken hasarın ${pct(R(0.04, r))} artar`,
  },
  kukurt_tozu: {
    id: 'kukurt_tozu', name: 'Kükürt Tozu', rarity: 'rare', tags: ['fire', 'poison'], icon: 'flask',
    effect: (r) => ({ pct: { combo: R(0.1, r) }, procs: { burnOnHit: R(0.04, r), poisonOnHit: R(0.04, r) } }),
    describe: (r) => `Vuruşların ${pct(R(0.04, r))} ihtimalle tutuşturur, ${pct(R(0.04, r))} ihtimalle zehirler; Patlama ${pct(R(0.1, r))} daha sert`,
  },

  // --- Kritik ---
  kartal_gozu: {
    id: 'kartal_gozu', name: 'Kartal Gözü', rarity: 'rare', tags: ['crit'], icon: 'eye',
    effect: (r) => ({ stats: { critChance: R(0.06, r) } }),
    describe: (r) => `Kritik vuruş şansın ${pct(R(0.06, r))} artar`,
  },
  keskin_tas: {
    id: 'keskin_tas', name: 'Keskin Taş', rarity: 'common', tags: ['crit'], icon: 'rock',
    effect: (r) => ({ stats: { critChance: R(0.02, r), critMultiplier: R(0.18, r) } }),
    describe: (r) => `Kritik hasarın ${pct(R(0.18, r))}, kritik şansın ${pct(R(0.02, r))} artar`,
  },
  kan_kokusu: {
    id: 'kan_kokusu', name: 'Kan Kokusu', rarity: 'rare', tags: ['crit'], icon: 'drop',
    effect: (r) => ({ stats: { critChance: R(0.03, r) }, procs: { critHealPct: R(0.01, r) } }),
    describe: (r) => `Kritik şansın ${pct(R(0.03, r))} artar; her kritik canını ${pct(R(0.01, r))} yeniler`,
  },
  olum_fermani: {
    id: 'olum_fermani', name: 'Ölüm Fermanı', rarity: 'epic', tags: ['crit'], icon: 'skull',
    effect: (r) => ({ procs: { executePct: R(0.22, r) } }),
    describe: (r) => `Canı %30'un altındaki düşmana hasarın ${pct(R(0.22, r))} artar`,
  },
  sans_zari: {
    id: 'sans_zari', name: 'Şans Zarı', rarity: 'legendary', tags: ['crit'], icon: 'star',
    effect: (r) => ({ stats: { critChance: R(0.06, r), critMultiplier: R(0.2, r) } }),
    describe: (r) => `Kritik şansın ${pct(R(0.06, r))}, kritik hasarın ${pct(R(0.2, r))} artar`,
  },

  // --- Çağrı ---
  ruh_feneri: {
    id: 'ruh_feneri', name: 'Ruh Feneri', rarity: 'rare', tags: ['summon'], icon: 'ghost',
    effect: (r) => ({ procs: { wisps: 1, wispPower: R(0.13, r) } }),
    describe: (r) => `Yanında bir ruh uçar ve yakındaki düşmana saldırır; temel saldırının ${pct(R(0.13, r))} oranında vurur`,
  },
  kemik_muska: {
    id: 'kemik_muska', name: 'Kemik Muska', rarity: 'common', tags: ['summon'], icon: 'spark',
    effect: (r) => ({ procs: { tempWispChance: R(0.12, r) } }),
    describe: (r) => `Öldürdüğün düşman ${pct(R(0.12, r))} ihtimalle 6 saniyelik bir ruh bırakır (en çok 3)`,
  },
  golge_ikiz: {
    id: 'golge_ikiz', name: 'Gölge İkiz', rarity: 'epic', tags: ['summon', 'crit'], icon: 'user',
    effect: (r) => ({ procs: { wisps: 1, wispPower: R(0.08, r), wispCrit: true } }),
    describe: (r) => `Bir ruh daha; ruhlar senin kritik şansınla vurur, ruh hasarı temel saldırının ${pct(R(0.08, r))} oranında artar`,
  },
  ates_cini: {
    id: 'ates_cini', name: 'Ateş Cini', rarity: 'rare', tags: ['summon', 'fire'], icon: 'campfire',
    effect: (r) => ({ procs: { wisps: 1, wispPower: R(0.07, r), wispFire: true } }),
    describe: (r) => `Bir ruh daha; ruhlar ateşle vurup tutuşturur, ruh hasarı temel saldırının ${pct(R(0.07, r))} oranında artar`,
  },

  // --- Kalkan ---
  tas_kabuk: {
    id: 'tas_kabuk', name: 'Taş Kabuk', rarity: 'common', tags: ['shield'], icon: 'shield',
    effect: (r) => ({ stats: { defense: int(R(4, r)), maxHp: int(R(10, r)) } }),
    describe: (r) => `+${int(R(4, r))} savunma, +${int(R(10, r))} maksimum can`,
  },
  kalkan_kirigi: {
    id: 'kalkan_kirigi', name: 'Kalkan Kırığı', rarity: 'rare', tags: ['shield'], icon: 'lock',
    effect: (r) => ({ procs: { barrierEvery: 160, barrierPct: R(0.07, r) } }),
    describe: (r) => `8 saniyede bir canının ${pct(R(0.07, r))} oranında kalkan kazanırsın`,
  },
  dikenli_halka: {
    id: 'dikenli_halka', name: 'Dikenli Halka', rarity: 'common', tags: ['shield'], icon: 'trap',
    effect: (r) => ({ stats: { thornsDamage: int(R(6, r)), defense: int(R(2, r)) } }),
    describe: (r) => `Sana vurana ${int(R(6, r))} hasar yansır; +${int(R(2, r))} savunma`,
  },
  dev_kemeri: {
    id: 'dev_kemeri', name: 'Dev Kemeri', rarity: 'epic', tags: ['shield'], icon: 'hammer',
    effect: (r) => ({ pct: { maxHp: R(0.12, r), damageTaken: -R(0.04, r) } }),
    describe: (r) => `Maksimum canın ${pct(R(0.12, r))} artar, aldığın hasar ${pct(R(0.04, r))} azalır`,
  },
  kan_kadehi: {
    id: 'kan_kadehi', name: 'Kan Kadehi', rarity: 'rare', tags: ['shield'], icon: 'trophy',
    effect: (r) => ({ pct: { lifesteal: R(0.012, r) } }),
    describe: (r) => `Verdiğin hasarın ${pct(R(0.012, r))} oranında can kazanırsın`,
  },

  // --- Hız ---
  ruzgar_tuyu: {
    id: 'ruzgar_tuyu', name: 'Rüzgâr Tüyü', rarity: 'common', tags: ['speed'], icon: 'boot',
    effect: (r) => ({ pct: { speed: R(0.06, r) } }),
    describe: (r) => `Hareket hızın ${pct(R(0.06, r))} artar`,
  },
  cevik_eldiven: {
    id: 'cevik_eldiven', name: 'Çevik Eldiven', rarity: 'rare', tags: ['speed', 'crit'], icon: 'dash',
    effect: (r) => ({ procs: { movingPct: R(0.09, r) } }),
    describe: (r) => `Hareket ederken verdiğin hasar ${pct(R(0.09, r))} artar`,
  },
  kum_saati: {
    id: 'kum_saati', name: 'Kum Saati', rarity: 'epic', tags: ['speed', 'mana'], icon: 'clock',
    effect: (r) => ({ stats: { killRefund: R(0.1, r), ultimateCdr: R(0.08, r) } }),
    describe: (r) => `Öldürdükçe bekleme süreleri kısalır; ulti ${pct(R(0.08, r))} daha sık gelir`,
  },
  golge_pelerini: {
    id: 'golge_pelerini', name: 'Gölge Pelerini', rarity: 'rare', tags: ['speed'], icon: 'eye',
    effect: (r) => ({ stats: { dodgeChance: R(0.05, r) }, pct: { speed: R(0.03, r) } }),
    describe: (r) => `${pct(R(0.05, r))} ihtimalle darbeden sıyrılırsın; hızın ${pct(R(0.03, r))} artar`,
  },

  // --- Mana ---
  mana_kristali: {
    id: 'mana_kristali', name: 'Mana Kristali', rarity: 'common', tags: ['mana'], icon: 'potion',
    effect: (r) => ({ stats: { maxMana: int(R(15, r)), manaRegen: R(0.03, r) } }),
    describe: (r) => `+${int(R(15, r))} maksimum mana, mana daha hızlı dolar`,
  },
  arkan_muhur: {
    id: 'arkan_muhur', name: 'Arkan Mühür', rarity: 'rare', tags: ['mana'], icon: 'book',
    effect: (r) => ({ stats: { abilityDamageBonus: R(0.14, r) } }),
    describe: (r) => `Yetenek hasarın ve şifan ${pct(R(0.14, r))} artar`,
  },
  akis_tasi: {
    id: 'akis_tasi', name: 'Akış Taşı', rarity: 'epic', tags: ['mana'], icon: 'orb',
    effect: (r) => ({ stats: { manaCostReduction: R(0.06, r) }, procs: { highManaPct: R(0.12, r) } }),
    describe: (r) => `Manan %60'ın üstündeyken hasarın ${pct(R(0.12, r))} artar; yetenekler ${pct(R(0.06, r))} ucuz`,
  },

  // --- Yoldaş ---
  kardeslik_muhru: {
    id: 'kardeslik_muhru', name: 'Kardeşlik Mührü', rarity: 'rare', tags: ['coop'], icon: 'link', partyOnly: true,
    effect: (r) => ({ procs: { allyPct: R(0.05, r) } }),
    describe: (r) => `Yakınındaki her dost için hasarın ${pct(R(0.05, r))} artar (en çok 3)`,
  },
  bekci_feneri: {
    id: 'bekci_feneri', name: 'Bekçi Feneri', rarity: 'common', tags: ['coop', 'shield'], icon: 'campfire', partyOnly: true,
    effect: (r) => ({ procs: { allyRegen: R(1.2, r, 1) } }),
    describe: (r) => `Yakınındaki dostlar saniyede ${R(1.2, r, 1)} can yeniler`,
  },
  savas_davulu: {
    id: 'savas_davulu', name: 'Savaş Davulu', rarity: 'rare', tags: ['coop', 'crit'], icon: 'volume', partyOnly: true,
    effect: (r) => ({ stats: { critChance: R(0.02, r) }, procs: { allyCrit: R(0.05, r) } }),
    describe: (r) => `Yakınındaki dostların kritik şansı ${pct(R(0.05, r))}, seninki ${pct(R(0.02, r))} artar`,
  },
  can_bagi: {
    id: 'can_bagi', name: 'Can Bağı', rarity: 'epic', tags: ['coop'], icon: 'heart', partyOnly: true,
    effect: (r) => ({ procs: { killHealAllies: R(0.025, r), nearAllyDamageTaken: -R(0.06, r) } }),
    describe: (r) => `Öldürünce yakındaki dostların canı ${pct(R(0.025, r))} dolar; dost yanındayken ${pct(R(0.06, r))} az hasar alırsın`,
  },
  ortak_ocak: {
    id: 'ortak_ocak', name: 'Ortak Ocak', rarity: 'legendary', tags: ['coop', 'shield'], icon: 'home', partyOnly: true,
    effect: (r) => ({ procs: { allyAttackPct: R(0.07, r), allyDefense: int(R(4, r)) } }),
    describe: (r) => `Dost yanındayken sen ve yakındaki dostlar ${pct(R(0.07, r))} saldırı, +${int(R(4, r))} savunma kazanır`,
  },
};

export const RELIC_IDS = Object.keys(RELICS) as RelicId[];

export function isRelicId(value: unknown): value is RelicId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(RELICS, value);
}

// ==========================================
// Set bonusları — aynı etiketten 2 ve 3 AYRI kalıntı.
// ==========================================
export type SetBonus = { need: 2 | 3; effect: RelicEffectBlock; text: string };

export const SET_BONUSES: Record<RelicTag, readonly [SetBonus, SetBonus]> = {
  fire: [
    { need: 2, effect: { procs: { fireDamagePct: 0.1, burnOnHit: 0.05 } }, text: 'Ateş hasarı %10, tutuşturma şansı %5 artar' },
    { need: 3, effect: { procs: { burningExplode: true, vsBurningPct: 0.15 } }, text: 'Yanan düşman ölünce patlar; yanana hasar %15 artar' },
  ],
  ice: [
    { need: 2, effect: { procs: { chillOnHit: 0.06, vsChilledPct: 0.08 } }, text: 'Üşütme şansı %6, üşüyene hasar %8 artar' },
    { need: 3, effect: { procs: { freezeOnChilled: 0.15, vsChilledPct: 0.08 }, pct: { combo: 0.25 } }, text: 'Üşüyene vuruş %15 ihtimalle dondurur, üşüyene hasar %8 daha, kombolar %25 daha sert' },
  ],
  poison: [
    { need: 2, effect: { procs: { poisonOnHit: 0.06, vsPoisonedPct: 0.08 } }, text: 'Zehirleme şansı %6, zehirliye hasar %8 artar' },
    { need: 3, effect: { procs: { poisonSpread: true, vsPoisonedPct: 0.18 } }, text: 'Zehirli ölünce zehir yayılır, zehirliye hasar %18 daha' },
  ],
  crit: [
    { need: 2, effect: { stats: { critChance: 0.04 } }, text: 'Kritik şansı %4 artar' },
    { need: 3, effect: { stats: { critMultiplier: 0.35 }, procs: { critMana: 2 } }, text: 'Kritik hasarı %35 artar, her kritik 2 mana verir' },
  ],
  summon: [
    { need: 2, effect: { procs: { wisps: 1, wispPower: 0.03 } }, text: 'Bir ruh daha' },
    { need: 3, effect: { procs: { wispPower: 0.08, wispRateMult: 0.7 } }, text: 'Ruhlar %40 daha sık ve daha sert vurur' },
  ],
  shield: [
    { need: 2, effect: { stats: { defense: 6 } }, text: '+6 savunma' },
    { need: 3, effect: { stats: { thornsDamage: 8 }, procs: { barrierEvery: 200, barrierPct: 0.06 } }, text: '10 saniyede bir kalkan, sana vurana 8 hasar' },
  ],
  speed: [
    { need: 2, effect: { pct: { speed: 0.05 }, stats: { dodgeChance: 0.04 } }, text: 'Hız %5, sıyrılma şansı %4 artar' },
    { need: 3, effect: { procs: { movingPct: 0.15 } }, text: 'Hareket ederken hasar %15 artar' },
  ],
  mana: [
    { need: 2, effect: { stats: { maxMana: 20, manaCostReduction: 0.08 } }, text: '+20 mana, yetenekler %8 ucuz' },
    { need: 3, effect: { stats: { abilityDamageBonus: 0.3, ultimateCdr: 0.12 } }, text: 'Yetenek hasarı %30 artar, ulti %12 daha sık' },
  ],
  coop: [
    { need: 2, effect: { stats: { auraBoost: 0.3 } }, text: 'Sınıf aurası %30 daha geniş' },
    { need: 3, effect: { procs: { allyAttackPct: 0.05, allyRegen: 1 } }, text: 'Yakındaki dostlar %5 saldırı ve can yenilenmesi kazanır' },
  ],
};

// ==========================================
// Sınıf Uyumu — sınıfın kitine oturan etiketler. Listedeki etiketlerden en az
// `minTags` tanesinde üçlü set açıksa (her birinde 3+ ayrı tılsım) sınıfa özel
// bonus gelir. Odaklı build'in ödülü: dağınık toplayan bunu açamaz.
// ==========================================
export type ClassResonance = {
  name: string;
  tags: readonly RelicTag[];
  minTags: number;
  /** Uyumu açmaz ama derinliğe sayılır (Büyücünün kritiği). */
  depthTags?: readonly RelicTag[];
  effect: RelicEffectBlock;
  text: string;
};

/** Bir etiketin uyuma sayılması için gereken ayrı tılsım sayısı. */
export const RESONANCE_TAG_NEED = 3;

export const CLASS_RESONANCE: Record<PlayerClass, ClassResonance> = {
  warrior: {
    // Kalkan + buz: önce üşüt, sonra ağır vuruşla kır (Kırılma fiziksel vuruşla açılır).
    name: 'Buzkıran Kale', tags: ['ice', 'shield'], minTags: 2,
    effect: { stats: { defense: 4 }, procs: { chillOnHit: 0.1, vsChilledPct: 0.12 }, pct: { combo: 0.3 } },
    text: 'Üşütme şansı %10, üşüyene hasar %12, Kırılma ve kombolar %30 daha sert, +4 savunma',
  },
  rogue: {
    name: 'Engerek Yolu', tags: ['poison', 'crit'], minTags: 2,
    effect: { procs: { poisonOnHit: 0.12, vsPoisonedPct: 0.22, executePct: 0.2 }, stats: { critMultiplier: 0.2 }, pct: { lifesteal: 0.006 } },
    text: 'Zehirleme şansı %12, zehirliye hasar %22, canı %30\'un altındaki düşmana %20, kritik hasarı %20; verdiğin hasarın %0,6\'sı can olur',
  },
  archer: {
    name: 'Rüzgâr Nişancısı', tags: ['crit', 'speed'], minTags: 2,
    effect: { procs: { movingPct: 0.18 }, stats: { critMultiplier: 0.3, critChance: 0.04, dodgeChance: 0.04 } },
    text: 'Hareket ederken hasar %18, kritik hasarı %30, kritik şansı %4, sıyrılma şansı %4 artar',
  },
  mage: {
    name: 'Element Ustası', tags: ['fire', 'ice'], minTags: 2, depthTags: ['crit'],
    // Ateş hasarı %18 → %24 (6 Ara 2026): odaklı Büyücü plansızın 1.12-1.19×'inde kalıyordu (bant 1.15).
    effect: { procs: { fireDamagePct: 0.24, vsChilledPct: 0.12, vsBurningPct: 0.12 }, stats: { critMultiplier: 0.2, abilityDamageBonus: 0.15 }, pct: { combo: 0.25, maxHp: 0.12 } },
    text: 'Ateş hasarı %24, üşüyene %12, yanana %12, yetenek hasarı %15, kritik hasarı %20, kombolar %25, canın %12 artar',
  },
  alchemist: {
    name: 'Simya Patlaması', tags: ['fire', 'poison'], minTags: 2,
    effect: { procs: { burnOnHit: 0.12, poisonOnHit: 0.12, vsBurningPct: 0.12, vsPoisonedPct: 0.12, killExplodeChance: 0.15 }, pct: { combo: 0.6, maxHp: 0.1, lifesteal: 0.01 } },
    text: 'Tutuşturma ve zehirleme şansı %12; yanana ve zehirliye %12 hasar; Patlama %60 daha sert; ölen düşman %15 ihtimalle patlar; canın %10 artar, hasarının %1\'i can olur',
  },
  healer: {
    name: 'Işık Korosu', tags: ['summon', 'mana', 'coop'], minTags: 2,
    effect: { stats: { abilityDamageBonus: 0.3 }, procs: { wispPower: 0.1, allyAttackPct: 0.1, allyRegen: 2, allyCrit: 0.05 }, pct: { maxHp: 0.06 } },
    text: 'Yetenek hasarı ve şifa %30, ruhlar daha sert, canın %6 artar; yakındaki dostlar %10 saldırı, %5 kritik ve saniyede 2 can kazanır',
  },
};

/**
 * Uyum derinliği: uyum açıkken sınıf etiketlerinde eşiğin üstündeki her ayrı
 * tılsım, uyum bonusunun sayısal kısmını bu kadar daha verir (en çok `RESONANCE_DEPTH_MAX`).
 * Yola sonuna kadar bağlanan, yarı yolda kalan karışık elden belirgin güçlü olsun diye.
 */
export const RESONANCE_DEPTH_PER_EXTRA = 0.45;
export const RESONANCE_DEPTH_MAX = 1.6;
/** Uyum ilk açıldığında bonusun bu kadarı gelir; gerisi derinlikle (en çok 0.4 + 1.6 = 2 kat). */
export const RESONANCE_BASE_SCALE = 0.4;

/** Uyum derinliği çarpanının fazlası (0 = yalnız taban bonus). */
export function resonanceDepth(cls: PlayerClass, tagCounts: Record<RelicTag, number>): number {
  let extra = 0;
  const r = CLASS_RESONANCE[cls];
  for (const tag of r.tags) extra += Math.max(0, tagCounts[tag] - RESONANCE_TAG_NEED);
  for (const tag of r.depthTags ?? []) extra += Math.max(0, tagCounts[tag] - 1);
  return Math.min(RESONANCE_DEPTH_MAX, extra * RESONANCE_DEPTH_PER_EXTRA);
}

/** Bu etiket sayılarıyla sınıfın uyumu açık mı. */
export function resonanceActive(cls: PlayerClass | undefined, tagCounts: Record<RelicTag, number>): boolean {
  if (!cls) return false;
  const r = CLASS_RESONANCE[cls];
  if (!r) return false;
  let n = 0;
  for (const tag of r.tags) if (tagCounts[tag] >= RESONANCE_TAG_NEED) n++;
  return n >= r.minTags;
}

// ==========================================
// Evrimler — silah + kalıntı.
// ==========================================
export type EvolutionId =
  | 'gunes_asasi' | 'kis_asasi' | 'firtina_arbaleti' | 'kan_hasadi'
  | 'engerek_pala' | 'safak_feneri' | 'cehennem_kazani';

export type EvolutionDef = {
  id: EvolutionId;
  name: string;
  weaponId: string;
  relicId: RelicId;
  description: string;
  /** Görünüm kancası — istemci silahın çevresine bu renkte ışık çizer. */
  color: string;
  /** Temel saldırıya ek hasar çarpanı (koşulsuz). */
  damagePct: number;
};

export const EVOLUTIONS: Readonly<Record<EvolutionId, EvolutionDef>> = {
  gunes_asasi: {
    id: 'gunes_asasi', name: 'Güneş Asası', weaponId: 'mage_fire_staff', relicId: 'ejder_yuregi', color: '#ffb347',
    damagePct: 0.25, description: 'Her ateş topu isabeti çevresine alev saçar (yakındakilere %45 hasar)',
  },
  kis_asasi: {
    id: 'kis_asasi', name: 'Kış Asası', weaponId: 'mage_frost_staff', relicId: 'buz_kalbi', color: '#bae6fd',
    damagePct: 0.25, description: 'Üşüyen düşmana isabet onu dondurur; donmuş düşmana hasar artar',
  },
  firtina_arbaleti: {
    id: 'firtina_arbaleti', name: 'Fırtına Arbaleti', weaponId: 'archer_crossbow', relicId: 'kartal_gozu', color: '#fde047',
    damagePct: 0.2, description: 'Kritik oklar yakındaki iki düşmana yıldırım sıçratır (%60 hasar)',
  },
  kan_hasadi: {
    id: 'kan_hasadi', name: 'Kan Hasadı', weaponId: 'warrior_axe', relicId: 'kan_kadehi', color: '#f87171',
    damagePct: 0.28, description: 'Balta isabetleri canını yeniler (vuruş başına %1, savuruş başına en çok %4)',
  },
  engerek_pala: {
    id: 'engerek_pala', name: 'Engerek Pala', weaponId: 'rogue_saber', relicId: 'engerek_disi', color: '#86efac',
    damagePct: 0.3, description: 'Her kesik zehirler; zehirli düşmana hasar %20 artar',
  },
  safak_feneri: {
    id: 'safak_feneri', name: 'Şafak Feneri', weaponId: 'healer_lantern', relicId: 'bekci_feneri', color: '#fef08a',
    damagePct: 0.45, description: 'Her isabet en yaralı dosta, canının %3 oranında kalkan da verir',
  },
  cehennem_kazani: {
    id: 'cehennem_kazani', name: 'Cehennem Kazanı', weaponId: 'alchemist_bomb', relicId: 'barut_fici', color: '#fb923c',
    damagePct: 0.45, description: 'Bomba patladığı yerdeki herkesi tutuşturur',
  },
};

export const EVOLUTION_IDS = Object.keys(EVOLUTIONS) as EvolutionId[];
export function isEvolutionId(id: string): id is EvolutionId {
  return Object.prototype.hasOwnProperty.call(EVOLUTIONS, id);
}

export const EVOLUTION_TUNING = {
  gunesRadius: 1.9, gunesMult: 0.45,
  kisVsFrozenPct: 0.15,
  firtinaJumps: 2, firtinaRadius: 3.4, firtinaMult: 0.6,
  kanHealPct: 0.01, kanCapPct: 0.04,
  engerekVsPoisonedPct: 0.2,
  safakBarrierPct: 0.03, safakRadius: 8, safakCapPct: 0.25,
  cehennemRadius: 2.4, cehennemBurnTicks: 80,
} as const;

export function evolutionFor(weaponId: string | undefined, relics: readonly RelicStack[]): EvolutionDef | null {
  if (!weaponId) return null;
  for (const id of EVOLUTION_IDS) {
    const evo = EVOLUTIONS[id];
    if (evo.weaponId === weaponId && relics.some((r) => r.id === evo.relicId)) return evo;
  }
  return null;
}

/** Bu kalıntı hangi silahla evrilir (kart ipucu için). */
export function evolutionOfRelic(relicId: RelicId): EvolutionDef | null {
  for (const id of EVOLUTION_IDS) if (EVOLUTIONS[id].relicId === relicId) return EVOLUTIONS[id];
  return null;
}

// ==========================================
// Lütuflar — seviye kartlarının dolgu seçenekleri (sınırsız yığılır).
// ==========================================
export type BoonId = 'guc' | 'dayaniklilik' | 'odak' | 'hazine';

export const BOONS: Record<BoonId, { id: BoonId; name: string; icon: string; description: string; effect: RelicEffectBlock }> = {
  guc: { id: 'guc', name: 'Güç', icon: 'swords', description: 'Saldırı gücün %5 artar', effect: { pct: { attack: 0.05 } } },
  dayaniklilik: { id: 'dayaniklilik', name: 'Dayanıklılık', icon: 'heart', description: 'Maksimum canın %8 artar', effect: { pct: { maxHp: 0.08 } } },
  odak: { id: 'odak', name: 'Odak', icon: 'target', description: 'Kritik şansın %3 artar', effect: { stats: { critChance: 0.03 } } },
  hazine: { id: 'hazine', name: 'Hazine', icon: 'coin', description: 'Hemen altın kazanırsın (miktar kata göre)', effect: {} },
};
export const BOON_IDS = Object.keys(BOONS) as BoonId[];

export function boonGold(floor: number): number {
  return 25 + Math.max(1, floor) * 12;
}

export function isBoonId(value: unknown): value is BoonId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(BOONS, value);
}

// ==========================================
// Build hesabı
// ==========================================
export type RelicStack = { id: RelicId; rank: number };
export type BoonCounts = Partial<Record<BoonId, number>>;

export type ComputedBuild = {
  stats: BuildStats;
  pct: Required<BuildPct>;
  procs: BuildProcs;
  tagCounts: Record<RelicTag, number>;
  /** Açık set bonusları: etiket → en yüksek eşik (0 / 2 / 3). */
  sets: Record<RelicTag, 0 | 2 | 3>;
  /** Sınıf Uyumu açık mı (`CLASS_RESONANCE`; sınıf verilmediyse hep kapalı). */
  resonance: boolean;
};

export function emptyProcs(): BuildProcs {
  return {
    burnOnHit: 0, chillOnHit: 0, poisonOnHit: 0, freezeOnChilled: 0,
    fireDamagePct: 0, vsBurningPct: 0, vsChilledPct: 0, vsPoisonedPct: 0,
    executePct: 0, vsElitePct: 0, movingPct: 0, highManaPct: 0, allyPct: 0,
    killExplodeChance: 0, burningExplode: false, poisonSpread: false,
    critHealPct: 0, critMana: 0, manaOnPoisonedHit: 0,
    wisps: 0, wispPower: 0, wispFire: false, wispCrit: false, wispRateMult: 1, tempWispChance: 0,
    barrierEvery: 0, barrierPct: 0, frostPulse: false,
    allyRegen: 0, allyCrit: 0, allyAttackPct: 0, allyDefense: 0, nearAllyDamageTaken: 0, killHealAllies: 0,
  };
}

export function emptyPct(): Required<BuildPct> {
  return { attack: 0, maxHp: 0, speed: 0, damageTaken: 0, gold: 0, xp: 0, combo: 0, killHeal: 0, lifesteal: 0, phoenix: 0 };
}

function addStats(into: BuildStats, add: BuildStats | undefined): void {
  if (!add) return;
  const target = into as Record<string, number>;
  for (const [k, v] of Object.entries(add)) {
    if (typeof v !== 'number') continue;
    target[k] = (target[k] ?? 0) + v;
  }
}

function addBlock(build: ComputedBuild, block: RelicEffectBlock, times = 1): void {
  for (let i = 0; i < times; i++) {
    addStats(build.stats, block.stats);
    if (block.pct) {
      for (const [k, v] of Object.entries(block.pct) as Array<[keyof BuildPct, number]>) build.pct[k] += v;
    }
    if (block.procs) {
      const p = build.procs as Record<string, number | boolean>;
      for (const [k, v] of Object.entries(block.procs)) {
        if (typeof v === 'boolean') p[k] = (p[k] as boolean) || v;
        else if (k === 'barrierEvery') {
          // The fastest barrier wins; barrier strength adds up separately.
          const cur = p[k] as number;
          p[k] = cur === 0 ? v : Math.min(cur, v);
        } else if (k === 'wispRateMult') p[k] = (p[k] as number) * v;
        else p[k] = (p[k] as number) + v;
      }
    }
  }
}

/**
 * Set derinliği: bir etikette üçten fazla ayrı tılsım taşıyan, üçlü set bonusunu
 * her fazla tılsım için bu kadar daha alır (dördüncü tılsım bonusu bir kez daha verir).
 * Etikete bağlanmak (odaklı build) dağınık toplamaktan belirgin güçlü olsun diye.
 */
export const SET_DEPTH_PER_EXTRA = 1;

/** Bir bonusun sayısal kısmını `scale` kadar ekler (açık/kapalı etkiler ve kalkan değişmez: derinlik hasar ödülüdür). */
function addScaledBlock(build: ComputedBuild, block: RelicEffectBlock, scale: number): void {
  if (scale <= 0) return;
  if (block.stats) {
    const target = build.stats as Record<string, number>;
    for (const [k, v] of Object.entries(block.stats)) {
      if (typeof v === 'number') target[k] = (target[k] ?? 0) + v * scale;
    }
  }
  if (block.pct) {
    for (const [k, v] of Object.entries(block.pct) as Array<[keyof BuildPct, number]>) build.pct[k] += v * scale;
  }
  if (block.procs) {
    const p = build.procs as Record<string, number | boolean>;
    for (const [k, v] of Object.entries(block.procs)) {
      if (typeof v !== 'number' || k === 'barrierEvery' || k === 'barrierPct') continue;
      if (k === 'wispRateMult') p[k] = (p[k] as number) * Math.pow(v, scale);
      else p[k] = (p[k] as number) + v * scale;
    }
  }
}

/** Kalıntılar + set bonusları + lütuflar → tek build özeti. Saf: istemci de aynısını hesaplar. */
export function computeBuild(relics: readonly RelicStack[], boons: BoonCounts = {}, cls?: PlayerClass): ComputedBuild {
  const build: ComputedBuild = {
    stats: {},
    pct: emptyPct(),
    procs: emptyProcs(),
    tagCounts: { fire: 0, ice: 0, poison: 0, crit: 0, summon: 0, shield: 0, speed: 0, mana: 0, coop: 0 },
    sets: { fire: 0, ice: 0, poison: 0, crit: 0, summon: 0, shield: 0, speed: 0, mana: 0, coop: 0 },
    resonance: false,
  };
  for (const stack of relics) {
    const def = RELICS[stack.id];
    if (!def) continue;
    addBlock(build, def.effect(stack.rank));
    for (const tag of def.tags) build.tagCounts[tag] += 1;
  }
  for (const tag of RELIC_TAGS) {
    const n = build.tagCounts[tag];
    const [two, three] = SET_BONUSES[tag];
    if (n >= two.need) { addBlock(build, two.effect); build.sets[tag] = 2; }
    if (n >= three.need) {
      addBlock(build, three.effect);
      build.sets[tag] = 3;
      if (n > three.need) addScaledBlock(build, three.effect, SET_DEPTH_PER_EXTRA * (n - three.need));
    }
  }
  if (resonanceActive(cls, build.tagCounts)) {
    addScaledBlock(build, CLASS_RESONANCE[cls!].effect, RESONANCE_BASE_SCALE + resonanceDepth(cls!, build.tagCounts));
    build.resonance = true;
  }
  for (const id of BOON_IDS) {
    const n = boons[id] ?? 0;
    if (n > 0) addBlock(build, BOONS[id].effect, n);
  }
  return build;
}

// ==========================================
// Kartlar — seviye atlama ve kalıntı ödülleri aynı "üçten birini seç" akışını kullanır.
// Kimlik biçimi: `t:<talentId>` · `r:<relicId>` (yeni ya da derece atlatma) · `b:<boonId>`.
// ==========================================
export type BuildOfferSource = 'level' | 'treasure' | 'champion' | 'boss' | 'altar' | 'duel';

export const OFFER_SOURCE_LABEL: Record<BuildOfferSource, string> = {
  level: 'Seviye Atladın',
  treasure: 'Hazine Tılsımı',
  champion: 'Şampiyon Ganimeti',
  boss: 'Boss Ganimeti',
  altar: 'Sunak Armağanı',
  /** [duel] Raunt sonu teklifi (eskiden sunak kaynağıyla "Sunak Armağanı" yazıyordu). */
  duel: 'Raunt Armağanı',
};

/** İstemciye giden etkin teklif (oyun durumunda, oyuncu başına). */
export type BuildOfferState = {
  /** Artan sayı — istemci yeni teklifi bununla tanır. */
  seq: number;
  source: BuildOfferSource;
  cards: string[];
  rerolls: number;
  rerollable: boolean;
  /** Bundan sonra kuyrukta bekleyen teklif sayısı. */
  queued: number;
};

export const BUILD_TUNING = {
  /** Kart sayısı. */
  offerSize: 3,
  startRerolls: 1,
  /** Boss başına kazanılan yeniden çekme; üst sınır. */
  rerollsPerBoss: 1,
  maxRerolls: 4,
  /** Sunak, ayrıca kalıntı sunma olasılığı. */
  altarRelicChance: 0.3,
  /** Hazine odası / şampiyon odası kalıntı sunma olasılığı (boss her zaman sunar). */
  treasureRelicChance: 0.35,
  championRelicChance: 0.6,
  /** Seviye kartında: sahip olunan kalıntıyı büyütme ağırlığı (kalıntı başına). */
  upgradeWeight: 2,
  /** Seviye kartında: yeni kalıntı ağırlığı (toplam). */
  newRelicWeight: 1.5,
  /** Seviye kartında: lütuf ağırlığı (toplam). */
  boonWeight: 3,
  /** Dükkânda kalıntı sayısı. */
  shopRelics: 2,
  /**
   * Teklif yakınlığı: sahip olunan her tılsımla paylaşılan etiket, yeni tılsımın
   * ağırlığını bu kadar artırır (toplam en çok `tagAffinityCap`). Bir yöne
   * bağlanan oyuncu o yönün kartlarını daha sık görür; dağınık el yine gelir.
   */
  tagAffinity: 0.2,
  tagAffinityCap: 0.8,
  /** Sınıf Uyumu etiketlerinden birini taşıyan tılsıma ek ağırlık. */
  classAffinity: 0.5,
  /** Elindeki silahı evrilten tılsımın ağırlık çarpanı (nadir evrimler de görünsün). */
  evolutionAffinity: 1.5,
} as const;

/** Nadirlik ağırlıkları kata ve kaynağa göre kayar. */
export function rarityWeights(floor: number, source: BuildOfferSource | 'shop'): Record<RelicRarity, number> {
  const f = Math.max(1, Math.min(10, floor)) - 1;
  const w: Record<RelicRarity, number> = {
    common: Math.max(18, 60 - f * 4),
    rare: 28 + f * 1.2,
    epic: 9 + f * 1.6,
    legendary: 1.2 + f * 0.55,
  };
  if (source === 'champion' || source === 'altar' || source === 'duel') { w.rare *= 1.4; w.epic *= 1.6; w.legendary *= 1.4; w.common *= 0.6; }
  if (source === 'boss') { w.common *= 0.25; w.rare *= 1.1; w.epic *= 2.2; w.legendary *= 2.4; }
  if (source === 'level') { w.epic *= 0.7; w.legendary *= 0.5; }
  return w;
}

export function cardKind(cardId: string): 'talent' | 'relic' | 'boon' | null {
  if (cardId.startsWith('t:')) return 'talent';
  if (cardId.startsWith('r:')) return 'relic';
  if (cardId.startsWith('b:')) return 'boon';
  return null;
}
export const cardPayload = (cardId: string): string => cardId.slice(2);

function weightedPick<T>(items: readonly T[], weight: (item: T) => number, rng: () => number): T | null {
  let total = 0;
  for (const it of items) total += Math.max(0, weight(it));
  if (total <= 0) return null;
  let roll = rng() * total;
  for (const it of items) {
    roll -= Math.max(0, weight(it));
    if (roll <= 0) return it;
  }
  return items[items.length - 1] ?? null;
}

export type OfferContext = {
  floor: number;
  partySize: number;
  owned: readonly RelicStack[];
  rng?: () => number;
  /** Bu kimlikler dışarıda kalır (yeniden çekmede eski kartlar). */
  exclude?: readonly string[];
  /** Verilirse Sınıf Uyumu etiketleri ve evrim tılsımı teklifte öne çıkar. */
  cls?: PlayerClass;
  weaponId?: string;
};

/**
 * Yeni tılsımın teklif ağırlığı çarpanı: sahip olunan etiketler, sınıf uyumu ve
 * eldeki silahın evrimi. Saf; `rollNewRelics` nadirlik ağırlığıyla çarpar.
 */
export function offerAffinity(def: RelicDef, ctx: OfferContext): number {
  let shared = 0;
  for (const own of ctx.owned) {
    const o = RELICS[own.id];
    if (o && o.tags.some((t) => def.tags.includes(t))) shared += 1;
  }
  let mult = 1 + Math.min(BUILD_TUNING.tagAffinityCap, shared * BUILD_TUNING.tagAffinity);
  if (ctx.cls && def.tags.some((t) => CLASS_RESONANCE[ctx.cls!].tags.includes(t))) mult += BUILD_TUNING.classAffinity;
  if (ctx.weaponId) {
    const evo = evolutionOfRelic(def.id);
    if (evo && evo.weaponId === ctx.weaponId) mult *= BUILD_TUNING.evolutionAffinity;
  }
  return mult;
}

function relicEligible(def: RelicDef, ctx: OfferContext): boolean {
  if (def.partyOnly && ctx.partySize < 2) return false;
  return true;
}

/** Sahip olunmayan kalıntılardan nadirlik ağırlıklı `count` adet. */
export function rollNewRelics(ctx: OfferContext, source: BuildOfferSource | 'shop', count: number): RelicId[] {
  const rng = ctx.rng ?? Math.random;
  const weights = rarityWeights(ctx.floor, source);
  const exclude = new Set(ctx.exclude ?? []);
  const pool = RELIC_IDS.filter((id) => !ctx.owned.some((o) => o.id === id) && relicEligible(RELICS[id], ctx) && !exclude.has(`r:${id}`));
  const out: RelicId[] = [];
  // Boss: one card is guaranteed to be epic or better.
  if (source === 'boss') {
    const high = pool.filter((id) => RELICS[id].rarity === 'epic' || RELICS[id].rarity === 'legendary');
    const pick = weightedPick(high, (id) => weights[RELICS[id].rarity] * offerAffinity(RELICS[id], ctx), rng);
    if (pick) { out.push(pick); pool.splice(pool.indexOf(pick), 1); }
  }
  while (out.length < count && pool.length > 0) {
    const pick = weightedPick(pool, (id) => weights[RELICS[id].rarity] * offerAffinity(RELICS[id], ctx), rng);
    if (!pick) break;
    out.push(pick);
    pool.splice(pool.indexOf(pick), 1);
  }
  return out;
}

/** Sıradaki ustalık: dal seçilmemişse 2. kademenin üçü, seçilmişse daldaki en alttaki alınmamış. */
export function nextTalents(cls: PlayerClass, level: number, taken: readonly TalentId[], branch: string | null): TalentDef[] {
  const tree = TALENT_TREE[cls];
  if (!tree) return [];
  if (branch === null) {
    const minLevel = Math.min(...tree.map((t) => t.level));
    return level >= minLevel ? tree.filter((t) => t.level === minLevel) : [];
  }
  const open = tree
    .filter((t) => t.branch === branch && !taken.includes(t.id) && t.level <= level)
    .sort((a, b) => a.level - b.level);
  return open.length > 0 ? [open[0]] : [];
}

/**
 * Seviye kartları: varsa sıradaki ustalık + kalıntı büyütme / yeni kalıntı /
 * lütuf karışımı. Dal henüz seçilmemişse yalnız üç dal kartı (yol seçimi).
 */
export function rollLevelCards(
  ctx: OfferContext & { cls: PlayerClass; level: number; talents: readonly TalentId[]; branch: string | null },
): { cards: string[]; rerollable: boolean } {
  const rng = ctx.rng ?? Math.random;
  const talents = nextTalents(ctx.cls, ctx.level, ctx.talents, ctx.branch);
  if (ctx.branch === null && talents.length > 1) {
    return { cards: talents.map((t) => `t:${t.id}`), rerollable: false };
  }
  const cards: string[] = talents.map((t) => `t:${t.id}`);
  const exclude = new Set(ctx.exclude ?? []);
  type Option = { id: string; weight: number };
  const options: Option[] = [];
  for (const own of ctx.owned) {
    if (own.rank >= RELIC_MAX_RANK) continue;
    const id = `r:${own.id}`;
    if (!exclude.has(id)) options.push({ id, weight: BUILD_TUNING.upgradeWeight });
  }
  const fresh = rollNewRelics({ ...ctx, exclude: [...exclude] }, 'level', 3);
  for (const id of fresh) options.push({ id: `r:${id}`, weight: BUILD_TUNING.newRelicWeight / Math.max(1, fresh.length) * 1.6 });
  for (const id of BOON_IDS) {
    const cid = `b:${id}`;
    if (!exclude.has(cid)) options.push({ id: cid, weight: BUILD_TUNING.boonWeight / BOON_IDS.length });
  }
  while (cards.length < BUILD_TUNING.offerSize && options.length > 0) {
    const pick = weightedPick(options, (o) => o.weight, rng);
    if (!pick) break;
    cards.push(pick.id);
    options.splice(options.indexOf(pick), 1);
  }
  // Rerolls may exhaust the non-boon pool: boons always top the hand up.
  for (const id of BOON_IDS) {
    if (cards.length >= BUILD_TUNING.offerSize) break;
    if (!cards.includes(`b:${id}`)) cards.push(`b:${id}`);
  }
  return { cards, rerollable: true };
}

/** Kalıntı ödülü: üç yeni kalıntı (hepsine sahipse büyütme ya da lütuf). */
export function rollRelicCards(ctx: OfferContext, source: BuildOfferSource): string[] {
  const cards = rollNewRelics(ctx, source, BUILD_TUNING.offerSize).map((id) => `r:${id}`);
  const exclude = new Set([...(ctx.exclude ?? []), ...cards]);
  for (const own of ctx.owned) {
    if (cards.length >= BUILD_TUNING.offerSize) break;
    const id = `r:${own.id}`;
    if (own.rank < RELIC_MAX_RANK && !exclude.has(id)) cards.push(id);
  }
  for (const id of BOON_IDS) {
    if (cards.length >= BUILD_TUNING.offerSize) break;
    if (!cards.includes(`b:${id}`)) cards.push(`b:${id}`);
  }
  return cards;
}

// ==========================================
// Kart görünümü — sunucu ve istemci aynı metni üretir.
// ==========================================
export type CardView = {
  id: string;
  kind: 'talent' | 'relic' | 'boon';
  name: string;
  text: string;
  icon: string;
  color: string;
  /** Üst etiket: "Ender Tılsım", "Ustalık", "Lütuf". */
  badge: string;
  tags: readonly RelicTag[];
  /** Kalıntı: yeni (1) ya da büyütülen derece. */
  rank?: number;
  upgrade?: boolean;
  talent?: TalentDef;
  /** Tılsımın nadirliği (kart çerçevesinin parlaklığı); ustalık ve lütufta yok. */
  rarity?: RelicRarity;
  /** Bu kartla açılacak set eşiği / evrim. */
  setHint?: string;
  evolutionHint?: string;
};

export function relicRank(owned: readonly RelicStack[], id: RelicId): number {
  return owned.find((r) => r.id === id)?.rank ?? 0;
}

export function describeCard(
  cardId: string,
  ctx: { cls: PlayerClass; owned: readonly RelicStack[]; weaponId?: string },
): CardView | null {
  const kind = cardKind(cardId);
  const payload = cardPayload(cardId);
  if (kind === 'talent') {
    const talent = TALENT_TREE[ctx.cls]?.find((t) => t.id === payload);
    if (!talent) return null;
    return {
      id: cardId, kind, name: talent.name, text: talent.description, icon: 'book', color: '#f5c04a',
      badge: `Ustalık · Sv ${talent.level}`, tags: [], talent,
    };
  }
  if (kind === 'boon' && isBoonId(payload)) {
    const b = BOONS[payload];
    return { id: cardId, kind, name: b.name, text: b.description, icon: b.icon, color: '#d6cfc0', badge: 'Lütuf', tags: [] };
  }
  if (kind === 'relic' && isRelicId(payload)) {
    const def = RELICS[payload];
    const have = relicRank(ctx.owned, payload);
    const rank = Math.min(RELIC_MAX_RANK, have + 1);
    let setHint: string | undefined;
    if (have === 0) {
      const counts = computeBuild(ctx.owned).tagCounts;
      for (const tag of def.tags) {
        const n = counts[tag] + 1;
        const bonus = SET_BONUSES[tag].find((s) => s.need === n);
        if (bonus) { setHint = `${RELIC_TAG_INFO[tag].name} ${n}/3: ${bonus.text}`; break; }
      }
      // Sınıf Uyumu bu kartla açılıyorsa o haber set ipucundan önce gelir.
      if (!resonanceActive(ctx.cls, counts)) {
        const next = { ...counts };
        for (const tag of def.tags) next[tag] += 1;
        if (resonanceActive(ctx.cls, next)) {
          const res = CLASS_RESONANCE[ctx.cls];
          setHint = `Sınıf Uyumu açılır · ${res.name}: ${res.text}`;
        }
      }
    }
    const evo = evolutionOfRelic(payload);
    const evolutionHint = evo && have === 0
      ? (evo.weaponId === ctx.weaponId ? `Silahın evrilir: ${evo.name}` : undefined)
      : undefined;
    return {
      id: cardId, kind, name: def.name, text: def.describe(rank), icon: def.icon,
      color: RELIC_RARITY[def.rarity].color,
      badge: have > 0 ? `Yükseltme · Derece ${rank}` : `${RELIC_RARITY[def.rarity].label} Tılsım`,
      tags: def.tags, rank, upgrade: have > 0, setHint, evolutionHint, rarity: def.rarity,
    };
  }
  return null;
}

// ==========================================
// Dükkân fiyatı ve oyun durumu kodlaması
// ==========================================
export const RELIC_SHOP_COST: Record<RelicRarity, { base: number; perFloor: number }> = {
  common: { base: 55, perFloor: 5 },
  rare: { base: 95, perFloor: 8 },
  epic: { base: 150, perFloor: 11 },
  legendary: { base: 240, perFloor: 14 },
};

export function relicShopCost(id: RelicId, floor: number): number {
  const c = RELIC_SHOP_COST[RELICS[id].rarity];
  return c.base + Math.max(1, floor) * c.perFloor;
}

/** `PlayerState.relics` kodlaması: "kor_tasi:2,ejder_yuregi:1". */
export function encodeRelics(relics: readonly RelicStack[]): string {
  return relics.map((r) => `${r.id}:${r.rank}`).join(',');
}
export function decodeRelics(encoded: string | undefined | null): RelicStack[] {
  if (!encoded) return [];
  const out: RelicStack[] = [];
  for (const part of encoded.split(',')) {
    const [id, rank] = part.split(':');
    if (isRelicId(id)) out.push({ id, rank: Math.max(1, Math.min(RELIC_MAX_RANK, Number(rank) || 1)) });
  }
  return out;
}
/** `PlayerState.boons` kodlaması: "guc:2,odak:1". */
export function encodeBoons(boons: BoonCounts): string {
  return BOON_IDS.filter((id) => (boons[id] ?? 0) > 0).map((id) => `${id}:${boons[id]}`).join(',');
}
export function decodeBoons(encoded: string | undefined | null): BoonCounts {
  const out: BoonCounts = {};
  if (!encoded) return out;
  for (const part of encoded.split(',')) {
    const [id, n] = part.split(':');
    if (isBoonId(id)) out[id] = Math.max(0, Number(n) || 0);
  }
  return out;
}
