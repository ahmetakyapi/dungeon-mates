// ==========================================
// Dungeon Mates — Hamleler (saldırı zinciri, kaçış, savuşturma, ritim, bağlar)
//
// Burası yalnız VERİ ve saf yardımcılar. Sunucu (`server/entities/Player.ts`,
// `server/WeaponEffects.ts`, `server/CombatMoves.ts`) sayıları buradan okur;
// istemci (HUD, `renderer/MoveFx.ts`) aynı tablolardan çizer ve yazar.
// Süreler tick (TICK_RATE = 20), uzaklıklar karo.
//
//   Saldırı zinciri : üç vuruşluk dizi. Bekleme süresi bittikten sonra
//                     `windowTicks` içinde basılan saldırı diziyi sürdürür;
//                     üçüncüsü sınıfın Bitiriş vuruşudur. Silah bitirişi değiştirir.
//   Kaçış iptali    : taklanın bitişinden sonraki ilk saldırı bekleme süresini
//                     beklemez ve zinciri bozmaz.
//   Kusursuz Kaçış  : taklanın ilk tick'lerinde gelen bir darbe — yakındaki
//                     düşmanlar yavaşlar, takla beklemesi yarıya iner, sıradaki
//                     saldırı doğrudan kritik bir Bitiriş olur.
//   Savuşturma      : Savaşçı'nın Kalkan Duvarı'nı kaldırdığı ilk an gelen darbe
//                     tümüyle savuşturulur; saldıranlar sersemler, Bitiriş hazır.
//   Kombo (Ritim)   : ardışık isabet sayacı (alınan darbe bozar). Her 4. isabet
//                     kesin kritik; eşiklerde hasar artar, en üst eşikte her
//                     isabet ultinin bekleme süresini kısaltır.
//   Bağlar          : sınıf içi yetenek etkileşimleri (`SKILL_LINKS`).
// ==========================================

import type { PlayerClass } from './classes';

// ---------------------------------------------------------------------------
// Saldırı zinciri
// ---------------------------------------------------------------------------

/** Zincirin uzunluğu; son adım Bitiriş'tir. */
export const CHAIN_LENGTH = 3;

export const CHAIN_TUNING = {
  /** Bekleme süresi bittikten sonra zincirin açık kaldığı süre (tick). */
  windowTicks: 12,
  /** Bitiriş, bir sonraki saldırının bekleme süresini bu kadar uzatır (toparlanma). */
  finisherRecoveryMult: 1.15,
} as const;

/** Mermi Bitiriş ile birlikte atılan ek mermiler. */
export type FinisherShots = {
  count: number;
  /** İki ek mermi arasındaki açı (radyan). */
  spread: number;
  damageMult: number;
  type: 'spark_bolt' | 'arrow' | 'throwing_knife';
};

/** Bir Bitiriş vuruşunun tanımı. Boş bırakılan alan etkisizdir (1 / 0). */
export type FinisherDef = {
  /** Kısa ad — "Ağır Darbe". */
  name: string;
  /** Tek cümle — HUD ipucu ve sınıf seçimi. */
  text: string;
  damageMult: number;
  /** Yakın dövüş darbesinin yarıçap çarpanı. */
  radiusMult: number;
  /** Patlamalı merminin (ateş topu, şişe) alan çarpanı. */
  aoeMult: number;
  /** İleri adım (karo) — yalnız yakın dövüş. */
  lunge: number;
  /** İsabette ek itme gücü (0 = olağan itme). */
  knockback: number;
  /** İsabet eden düşmanı sersemletir (tick). Bosslar bağışık. */
  stunTicks: number;
  /** Ek delme. */
  pierce: number;
  speedMult: number;
  /** Menzil (ömür) çarpanı. */
  lifeMult: number;
  shots: FinisherShots | null;
  /** İsabet noktasında kutsal patlama (Şifacı). */
  burst: { radius: number; damageMult: number } | null;
  /** Şifacı dokunuşu / fener şifası çarpanı. */
  healMult: number;
  /** Kanama süresi çarpanı (Kıvrık Pala). */
  bleedMult: number;
  /** Yanma süresi çarpanı (Yangın Şişesi). */
  burnMult: number;
  /** Sersemlemiş ya da donmuş hedefe ek çarpan (Savaşçı: Ezici Darbe). */
  vsStunnedMult: number;
  /** Fırtına Kitabı: ek sıçrama. */
  chainJumps: number;
  /** Simyacı: kendi alanına düşen bitiriş şişesi alanı kaynatır. */
  catalyze: boolean;
};

const BASE: Omit<FinisherDef, 'name' | 'text'> = {
  damageMult: 1, radiusMult: 1, aoeMult: 1, lunge: 0, knockback: 0, stunTicks: 0, pierce: 0,
  speedMult: 1, lifeMult: 1, shots: null, burst: null, healMult: 1, bleedMult: 1, burnMult: 1,
  vsStunnedMult: 1, chainJumps: 0, catalyze: false,
};

/** Sınıfın Bitiriş'i — sınıfın varsayılan silahıyla. */
export const CHAIN_FINISHERS: Record<PlayerClass, FinisherDef> = {
  warrior: {
    ...BASE, name: 'Ağır Darbe',
    text: 'Üçüncü savuruş öne atılır, geniş vurur ve sersemletir; sersemlemiş hedefe %30 fazla.',
    damageMult: 1.45, radiusMult: 1.25, lunge: 0.42, knockback: 9, stunTicks: 10, vsStunnedMult: 1.3,
  },
  mage: {
    ...BASE, name: 'Kıvılcım Dağılımı',
    text: 'Üçüncü ateş topu daha sert çarpar ve iki yana kıvılcım saçar.',
    damageMult: 1.3, aoeMult: 1.2,
    shots: { count: 2, spread: 0.32, damageMult: 0.45, type: 'spark_bolt' },
  },
  archer: {
    ...BASE, name: 'Delici Ok',
    text: 'Üçüncü ok daha hızlı uçar, iki düşmanı deler ve sert vurur.',
    damageMult: 1.45, pierce: 2, speedMult: 1.35, lifeMult: 1.15, knockback: 5,
  },
  healer: {
    ...BASE, name: 'Işık Kıvılcımı',
    text: 'Üçüncü kutsal ok çarptığı yerde küçük bir ışık patlatır; dokunuş şifası iki katı.',
    damageMult: 1.3, burst: { radius: 1.5, damageMult: 0.55 }, healMult: 2,
  },
  rogue: {
    ...BASE, name: 'Çapraz Kesik',
    text: 'Üçüncü kesik öne atılır ve geniş keser; Gölge İşareti taşıyan hedefi infaz eder.',
    damageMult: 1.5, radiusMult: 1.2, lunge: 0.32, knockback: 4,
  },
  alchemist: {
    ...BASE, name: 'Kaynayan Şişe',
    text: 'Üçüncü şişe daha geniş patlar; kendi asit ya da buz alanına düşerse alanı kaynatır.',
    damageMult: 1.5, aoeMult: 1.4, catalyze: true,
  },
};

/**
 * Silahın Bitiriş'e kattığı değişiklik — sınıfın tanımının üstüne yazılır.
 * `text` yazılırsa ipucunda sınıfınkinin yerine geçer.
 */
export const WEAPON_FINISHERS: Readonly<Record<string, Partial<FinisherDef>>> = {
  warrior_axe: { name: 'Kasırga Yayı', text: 'Üçüncü savuruş çok geniş bir yay çizer ve önündeki herkesi sersemletir.', radiusMult: 1.5, damageMult: 1.45, lunge: 0.3 },
  warrior_spear: { name: 'Uzun Hamle', text: 'Üçüncü hamle iki kat ileri uzanır ve hattaki herkesi deler.', lifeMult: 1.8, pierce: 3, radiusMult: 1, lunge: 0.5, stunTicks: 6 },
  mage_frost_staff: { name: 'Buz Saçağı', text: 'Üçüncü atış iki yana üşüten buz kıvılcımları saçar.' },
  mage_storm_tome: { name: 'Zincir Fırtınası', text: 'Üçüncü yıldırım iki düşmana daha sıçrar.', shots: null, chainJumps: 2, damageMult: 1.35 },
  archer_crossbow: { name: 'Kale Delen', text: 'Üçüncü ok sırayla beş düşmanı deler.', pierce: 3, damageMult: 1.45, speedMult: 1.2 },
  archer_twin_bow: { name: 'Üçlü Çekiş', text: 'Üçüncü çekişte araya bir ok daha bırakır.', pierce: 1, damageMult: 1.25, shots: { count: 1, spread: 0, damageMult: 0.9, type: 'arrow' } },
  healer_sun_mace: { name: 'Güneş Çarpması', text: 'Üçüncü darbe uzun sersemletir ve çevresine ışık saçar.', stunTicks: 16, radiusMult: 1.3, lunge: 0.25, burst: { radius: 1.7, damageMult: 0.6 } },
  healer_lantern: { name: 'Şafak Işığı', text: 'Üçüncü ışık iki kat iyileştirir ve küçük bir patlamayla söner.', healMult: 2.2, damageMult: 1.3 },
  rogue_saber: { name: 'Derin Yara', text: 'Üçüncü kesik iki kat uzun kanatır.', bleedMult: 2, damageMult: 1.4 },
  rogue_shuriken: { name: 'Yıldız Yelpazesi', text: 'Üçüncü atışta iki yana birer yıldız daha savurur.', lunge: 0, radiusMult: 1, damageMult: 1.2, shots: { count: 2, spread: 0.24, damageMult: 0.45, type: 'throwing_knife' } },
  alchemist_fire_flask: { name: 'Alev Kazanı', text: 'Üçüncü şişe geniş patlar ve iki kat uzun yakar.', burnMult: 2 },
  alchemist_bomb: { name: 'Sarsıcı Bomba', text: 'Üçüncü bomba isabet ettiğini sersemletir.', aoeMult: 1.2, stunTicks: 10 },
};

const FINISHER_CACHE = new Map<string, FinisherDef>();

/** Sınıf + silah için Bitiriş (önbellekli; çağrı başına nesne üretmez). */
export function finisherFor(cls: PlayerClass, weaponId?: string | null): FinisherDef {
  const key = `${cls}:${weaponId ?? ''}`;
  let def = FINISHER_CACHE.get(key);
  if (!def) {
    const mod = weaponId ? WEAPON_FINISHERS[weaponId] : undefined;
    def = Object.freeze({ ...CHAIN_FINISHERS[cls], ...(mod ?? {}) });
    FINISHER_CACHE.set(key, def);
  }
  return def;
}

/**
 * Bir zincir boyunca ortalama hasar çarpanı (ana vuruş + ek mermiler). Güç
 * eğrisi modeli (`scripts/power-curve.ts`) temel saldırı hasarını bununla çarpar.
 */
export function chainDamageFactor(cls: PlayerClass, weaponId?: string | null): number {
  const f = finisherFor(cls, weaponId);
  // Ek mermiler aynı hedefe her zaman isabet etmez: yarısı sayılır.
  const extra = f.shots ? f.shots.count * f.shots.damageMult * 0.5 : 0;
  const burst = f.burst ? f.burst.damageMult * 0.3 : 0;
  // Bitiriş'in toparlanması zinciri biraz uzatır.
  const time = CHAIN_LENGTH - 1 + CHAIN_TUNING.finisherRecoveryMult;
  return (CHAIN_LENGTH - 1 + f.damageMult + extra + burst) / time;
}

// ---------------------------------------------------------------------------
// Kaçış: iptal ve Kusursuz Kaçış
// ---------------------------------------------------------------------------

export const DODGE_CANCEL = {
  /** Takla bittikten sonra bekleme süresini atlayan saldırının penceresi (tick). */
  attackWindowTicks: 6,
} as const;

export const PERFECT_DODGE = {
  /** Taklanın ilk bu kadar tick'inde gelen darbe kusursuz sayılır (≈ 150 ms). */
  windowTicks: 3,
  /** Ödül penceresi: bu süre içindeki ilk saldırı kritik Bitiriş olur (tick). */
  focusTicks: 40,
  /** Yakındaki düşmanların yavaşlaması. */
  slowRadius: 2.6,
  slowMult: 0.35,
  slowTicks: 24,
  /** Takla beklemesinin geri verilen oranı ve iade edilen mana. */
  dodgeCdRefund: 0.5,
  mana: 5,
  /** Ritim sayacına eklenen isabet (sayaç da tazelenir) — kaçış dövüşü bozmaz, besler. */
  comboHits: 3,
} as const;

/** Odaklı Bitiriş: kesin kritiğin üstüne bindirilen çarpan (Kusursuz Kaçış ve Savuşturma). */
export const FOCUS_FINISHER_MULT = 1.35;

// ---------------------------------------------------------------------------
// Savaşçı: Savuşturma
// ---------------------------------------------------------------------------

export const PARRY = {
  /** Kalkan Duvarı kalktıktan sonra savuşturma penceresi (tick, ≈ 400 ms). */
  windowTicks: 8,
  /** Savuşturulan darbeden sonra yakındaki saldırganlar sersemler. */
  radius: 2.4,
  stunTicks: 30,
  knockback: 7,
  /** Ödül: Kusursuz Kaçış ile aynı odak penceresi (kritik Bitiriş). */
  focusTicks: 40,
  /** Savuşturma, Kalkan Duvarı'nın bekleme süresinden bu kadarını geri verir. */
  cooldownRefund: 0.25,
  /** Ritim sayacına eklenen isabet. */
  comboHits: 3,
} as const;

// ---------------------------------------------------------------------------
// Ritim (isabet sayacı)
// ---------------------------------------------------------------------------

export type ComboTier = {
  at: number;
  label: string;
  /** Bu eşikteki hasar artışı (0.08 = %8). */
  damagePct: number;
  color: string;
};

export const COMBO_TUNING = {
  /** Son isabetten sonra sayacın düşmeden beklediği süre (tick). */
  expiryTicks: 30,
  /** Her N. isabet kesin kritik. */
  critEvery: 4,
  /** Ritim kritiğinin taban çarpanı ve üstüne bindirdiği pay. */
  critMult: 1.6,
  critBonus: 1.2,
  /** En üst eşikte her isabetin ultiden düştüğü süre (tick). */
  ultTicksPerHit: 3,
} as const;

/** Sayaç eşikleri — HUD, ses ve sunucu aynı tabloyu okur. Sıralı. */
export const COMBO_TIERS: readonly ComboTier[] = [
  { at: 5, label: 'Kombo', damagePct: 0.05, color: '#ffd98a' },
  { at: 12, label: 'Akış', damagePct: 0.1, color: '#ffb85c' },
  { at: 25, label: 'Fırtına', damagePct: 0.18, color: '#ff7b6b' },
] as const;

/** Sayacın bulunduğu eşik: 0 = yok, 1..COMBO_TIERS.length. */
export function comboTierOf(count: number): number {
  let tier = 0;
  for (let i = 0; i < COMBO_TIERS.length; i++) if (count >= COMBO_TIERS[i].at) tier = i + 1;
  return tier;
}

/** Eşiğin hasar çarpanı. */
export function comboDamageMult(count: number): number {
  const tier = comboTierOf(count);
  return tier === 0 ? 1 : 1 + COMBO_TIERS[tier - 1].damagePct;
}

// ---------------------------------------------------------------------------
// Yetenek bağları (sınıf içi etkileşimler)
// ---------------------------------------------------------------------------

export const SKILL_LINKS = {
  /** Büyücü — Işınlanma Arkan'ı doldurur: sıradaki ateş topu güçlü (pasifin büyük atışı). */
  mageBlinkCharges: true,
  /** Okçu — Çakılı Hedef: yere çakılmış (Tuzak) düşmana okçunun bütün okları bu kadar sert. */
  archerRootedMult: 1.5,
  /** Haydut — Gölge İşareti: Gölge Adımı'nın biçtiği düşmanlar işaretlenir. */
  rogueMark: { ticks: 70, mult: 1.6, cdRefund: 0.4 },
  /** Şifacı — Işık Patlaması: Kutsal Kalkan kırılınca patlar. */
  healerWardBurst: { radius: 2.2, damageMult: 0.9, stunTicks: 12 },
  /** Simyacı — Kaynatma: alan tazelenir ve hemen bir kez vurur. */
  alchemistCatalyze: { refreshTicks: 30, pulseMult: 2.5, chillTicks: 50 },
  /** Savaşçı — Kalkan Darbesi: kalkan açıkken Yer Sarsıntısı daha geniş. */
  warriorShieldSlamRadius: 1.35,
} as const;

/** Sınıfın yetenek bağlarının oyuncuya okunan özeti (sınıf seçimi, eğitim). */
export const CLASS_LINKS: Record<PlayerClass, { name: string; text: string }> = {
  warrior: { name: 'Savuşturma', text: 'Kalkanı darbe inmeden hemen önce kaldırırsan darbe savuşur, saldıranlar sersemler ve sıradaki vuruşun kritik Ağır Darbe olur. Kalkan açıkken Yer Sarsıntısı daha geniş vurur.' },
  mage: { name: 'Arkan Sıçrayışı', text: 'Işınlanma Arkan Birikimi\'ni doldurur: çıktığın yerden atacağın ilk ateş topu güçlü olur.' },
  archer: { name: 'Çakılı Hedef', text: 'Tuzağın yere çaktığı düşmana bütün okların %50 daha sert vurur, Ok Yağmuru ve Delici Salvo da dahil.' },
  healer: { name: 'Işık Patlaması', text: 'Kutsal Kalkan darbeyi emerek kırılırsa patlar: çevredeki düşmanlara kutsal hasar verir ve onları sersemletir.' },
  rogue: { name: 'Gölge İşareti', text: 'Gölge Adımı\'nın biçtiği düşmanlar işaretlenir. Çapraz Kesik ya da Bıçak Fırtınası işaretliyi infaz eder: %60 fazla hasar, Gölge Adımı\'nın beklemesi kısalır.' },
  alchemist: { name: 'Kaynatma', text: 'Kaynayan Şişe ya da Buz Şişesi kendi asit havuzuna düşerse havuz kaynar: süresi uzar ve hemen sert bir kez vurur.' },
};

// ---------------------------------------------------------------------------
// Sınıf teknikleri (sınıfa özel kombo hissi)
//
// Zincir ve Bitiriş her sınıfta aynı iskelet; teknikler sınıfları ayrıştırır.
// Her biri oyuncunun yaptığı bir şeyi ödüllendirir ve adını ekrana yazar:
//   Savaşçı  — Kalkan İtmesi : Kalkan Duvarı açıkken Bitiriş hedefi savurur ve uzun sersemletir.
//   Haydut   — Vur-Kaç       : isabetin hemen ardından takla atmak taklanın beklemesini iade eder
//              Arkadan Vuruş : yüzü dönük olmayan düşmanı sırtından vurmak daha sert.
//   Okçu     — Sıçrama Atışı : taklanın bitişindeki ilk ok delici ve sert.
//   Büyücü   — Erime         : üşümüş ya da donmuş hedefe ateş (durum kombosu; status-combos.ts)
//              Arkan Mızrağı : tek hedefe karşı Arkan Birikimi'nin büyük atışı delici bir mızrak olur.
//   Şifacı   — Kutsanmış Oklar: Şifa Dalgası'ndan sonra kutsal oklar kısa süre delici ve sert.
//   Simyacı  — Donmuş Asit   : kendi asit havuzundaki düşmana Buz Şişesi → tamamen donar.
// Sunucu: Player (koşullar), WeaponEffects.weaponPreHitMult (isabet), CombatMoves (yazı, sersemletme).
// ---------------------------------------------------------------------------

export const CLASS_TECH_TUNING = {
  /** Savaşçı — Kalkan İtmesi. */
  shieldBash: { damageMult: 1.2, stunTicks: 22, knockback: 14 },
  /** Haydut — Vur-Kaç: isabetten sonra bu kadar tick içinde başlayan takla. */
  hitAndRun: { windowTicks: 10, dodgeCdRefund: 0.5, abilityCdRefund: 0.08 },
  /**
   * Haydut — Arkadan Vuruş: düşmanın baktığı yön ile haydut yönünün iç çarpımı bunun
   * altındaysa sırtındasın. Bosslar payın yarısını alır. Yazı en çok `labelGapTicks`'te bir.
   */
  backstab: { dot: -0.25, mult: 1.3, bossFactor: 0.5, labelGapTicks: 24 },
  /** Okçu — Sıçrama Atışı. */
  leapShot: { damageMult: 1.35, pierce: 2, speedMult: 1.2 },
  /**
   * Büyücü — Arkan Mızrağı: büyük atış sırasında hedefin `soloRadius` karo çevresinde
   * en çok `maxCrowd` düşman varsa (hedef dahil) mızrak olur: alan yok, delici, hızlı.
   */
  arcaneLance: { soloRadius: 3.2, maxCrowd: 2, damageMult: 2.2, pierce: 3, speedMult: 1.7, lifeMult: 0.6 },
  /** Şifacı — Kutsanmış Oklar: Şifa Dalgası'ndan sonraki bu kadar tick kutsal oklar delici ve sert. */
  blessedShots: { ticks: 40, damageMult: 1.25, pierce: 1 },
  /** Simyacı — Donmuş Asit: kendi asit havuzunda duran düşmana Buz Şişesi değince donar (boss yarısı). */
  frozenAcid: { freezeTicks: 36, bossFactor: 0.5 },
} as const;

/** Tekniklerin oyuncuya okunan özeti — sınıf seçimi ve Kodeks. Sırası: [ad, açıklama]. */
export const CLASS_TECHS: Record<PlayerClass, ReadonlyArray<{ name: string; text: string }>> = {
  warrior: [
    { name: 'Kalkan İtmesi', text: 'Kalkan Duvarı açıkken vurduğun Ağır Darbe düşmanı geri savurur ve uzun sersemletir.' },
  ],
  rogue: [
    { name: 'Vur-Kaç', text: 'Vurduktan hemen sonra takla atarsan taklanın beklemesinin yarısı geri gelir, Gölge Adımı da biraz kısalır.' },
    { name: 'Arkadan Vuruş', text: 'Yüzü sana dönük olmayan düşmanı sırtından vurursan %30 fazla hasar verirsin.' },
  ],
  archer: [
    { name: 'Sıçrama Atışı', text: 'Takla biterken attığın ilk ok iki düşmanı deler ve %35 sert vurur.' },
  ],
  mage: [
    { name: 'Erime', text: 'Buz Fırtınası\'yla üşüttüğün düşmana ateş topu çarparsa buz erir: vuruş çok daha sert iner.' },
    { name: 'Arkan Mızrağı', text: 'Tek bir hedefle dövüşürken Arkan Birikimi\'nin büyük atışı patlamaz; içinden geçen, iki katından sert bir mızrak olur.' },
  ],
  alchemist: [
    { name: 'Donmuş Asit', text: 'Kendi asit havuzunda duran düşmana Buz Şişesi atarsan asit buz tutar: düşmanlar tamamen donar, fiziksel vuruşla Kırılır.' },
  ],
  healer: [
    { name: 'Kutsanmış Oklar', text: 'Şifa Dalgası\'ndan sonraki 2 saniye kutsal okların bir düşmanı deler ve %25 sert vurur: iyileştir, sonra saldır.' },
  ],
};
