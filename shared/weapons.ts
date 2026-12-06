// ==========================================
// Dungeon Mates — Silahlar
//
// Her sınıfın üç silahı var; ilki sınıfın varsayılanı ve çarpanları nötr.
// Burası yalnız VERİ: çarpanları ve `special` etiketini sunucu okur ve uygular,
// istemci `kind` üzerinden çizer (`renderer/ChibiHero.ts`). Silah adı ya da
// açıklaması bileşene elle yazılmaz, buradan okunur.
// ==========================================

import type { PlayerClass } from './classes';

/** Görsel aile — istemcideki çizim ve saldırı animasyonu buna göre seçilir. */
export type WeaponKind =
  | 'sword' | 'axe' | 'spear'
  | 'staff_fire' | 'staff_frost' | 'tome'
  | 'bow' | 'crossbow' | 'twin_bow'
  | 'staff_holy' | 'mace' | 'lantern'
  | 'daggers' | 'saber' | 'shuriken'
  | 'flask_acid' | 'flask_fire' | 'bomb';

/**
 * Sunucunun uygulayacağı özel etki. Kısa makine etiketi; anlatımı `description`.
 *   none        — ek etki yok
 *   cleave      — geniş yay, önündeki herkese vurur
 *   pierce      — hedefin içinden geçer / sıradaki düşmana da vurur
 *   burn        — zamanla yanma hasarı
 *   slow        — isabet yavaşlatır
 *   chain       — yakındaki ikinci hedefe sıçrar
 *   double      — tek atışta iki mermi
 *   smite       — yakın menzil kutsal darbe: kısa sersemletir, sersemlemiş hedefe sert vurur
 *   heal_bolt   — isabet, yakındaki en yaralı takım arkadaşını (şifacı dahil) iyileştirir
 *   bleed       — zamanla kanama hasarı
 *   ranged      — yakın dövüş sınıfına menzilli atış verir
 *   splash_big  — daha geniş patlama alanı
 */
export type WeaponSpecial =
  | 'none' | 'cleave' | 'pierce' | 'burn' | 'slow' | 'chain' | 'double'
  | 'smite' | 'heal_bolt' | 'bleed' | 'ranged' | 'splash_big';

export type WeaponRarity = 'common' | 'rare' | 'epic';

export type WeaponDef = {
  id: string;
  class: PlayerClass;
  /** Türkçe ad — arayüzde gösterilir. */
  name: string;
  description: string;
  kind: WeaponKind;
  /** Temel saldırı hasarı çarpanı. */
  damageMult: number;
  /** Saldırı bekleme süresi çarpanı (>1 daha yavaş). */
  cooldownMult: number;
  /** Menzil çarpanı. */
  rangeMult: number;
  special: WeaponSpecial;
  rarity: WeaponRarity;
  /** Tek satırlık etki özeti — ipucu kartında ve dükkânda gösterilir. */
  effect: string;
};

export const WEAPONS: readonly WeaponDef[] = [
  // --- Savaşçı ---
  { id: 'warrior_sword', class: 'warrior', name: 'Kılıç', kind: 'sword',
    description: 'Dengeli çelik kılıç; kalkanla birlikte taşınır.',
    effect: 'Dengeli, tek hedefe net darbe',
    damageMult: 1, cooldownMult: 1, rangeMult: 1, special: 'none', rarity: 'common' },
  { id: 'warrior_axe', class: 'warrior', name: 'Savaş Baltası', kind: 'axe',
    description: 'Ağır ve yavaş; geniş bir yay çizer, önündeki herkese vurur.',
    effect: 'Geniş yay: önündeki 5 düşmana birden vurur, yavaş savrulur',
    damageMult: 1.45, cooldownMult: 1.5, rangeMult: 1, special: 'cleave', rarity: 'rare' },
  { id: 'warrior_spear', class: 'warrior', name: 'Mızrak', kind: 'spear',
    description: 'Uzun ve dar bir hamle; arka arkaya duran düşmanları deler.',
    effect: 'Uzun hamle: sıradaki 4 düşmanı deler, dar bir hat tutar',
    damageMult: 0.9, cooldownMult: 1, rangeMult: 1.6, special: 'pierce', rarity: 'rare' },

  // --- Büyücü ---
  { id: 'mage_fire_staff', class: 'mage', name: 'Kor Asası', kind: 'staff_fire',
    description: 'Ucunda kor taşı yanan asa; ateş topu fırlatır.',
    effect: 'Çarptığı yerde patlayan ateş topu',
    damageMult: 1, cooldownMult: 1, rangeMult: 1, special: 'none', rarity: 'common' },
  { id: 'mage_frost_staff', class: 'mage', name: 'Ayaz Asası', kind: 'staff_frost',
    description: 'Buz kristalli asa; biraz daha az hasar verir ama vurduğunu yavaşlatır.',
    effect: 'Vurduğunu üşütür ve yavaşlatır, patlaması yok',
    damageMult: 0.85, cooldownMult: 1, rangeMult: 1.1, special: 'slow', rarity: 'rare' },
  { id: 'mage_storm_tome', class: 'mage', name: 'Fırtına Kitabı', kind: 'tome',
    description: 'Hızlı, kısa menzilli yıldırımlar; her vuruş yakındaki bir düşmana sıçrar.',
    effect: 'Hızlı yıldırım: yakındaki 2 düşmana sıçrar, kısa menzil',
    damageMult: 0.7, cooldownMult: 0.75, rangeMult: 0.85, special: 'chain', rarity: 'epic' },

  // --- Okçu ---
  { id: 'archer_bow', class: 'archer', name: 'Yay', kind: 'bow',
    description: 'Hafif av yayı; hızlı ve uzun menzilli.',
    effect: 'Hızlı ve uzun menzilli tek ok',
    damageMult: 1, cooldownMult: 1, rangeMult: 1, special: 'none', rarity: 'common' },
  { id: 'archer_crossbow', class: 'archer', name: 'Arbalet', kind: 'crossbow',
    description: 'Kurması uzun sürer; oku düşmanların içinden geçer.',
    effect: 'Ağır ok 4 düşmanı deler, kurması uzun sürer',
    damageMult: 1.7, cooldownMult: 1.8, rangeMult: 1.2, special: 'pierce', rarity: 'rare' },
  { id: 'archer_twin_bow', class: 'archer', name: 'Çifte Yay', kind: 'twin_bow',
    description: 'Her çekişte iki ok bırakır; oklar tek tek daha zayıftır.',
    effect: 'Her çekişte iki zayıf ok, menzil biraz kısa',
    damageMult: 0.6, cooldownMult: 1.05, rangeMult: 0.9, special: 'double', rarity: 'epic' },

  // --- Şifacı ---
  { id: 'healer_holy_staff', class: 'healer', name: 'Kutsal Asa', kind: 'staff_holy',
    description: 'Altın halkalı asa; kutsal ok atar.',
    effect: 'Orta menzilli kutsal ok',
    damageMult: 1, cooldownMult: 1, rangeMult: 1, special: 'none', rarity: 'common' },
  { id: 'healer_sun_mace', class: 'healer', name: 'Güneş Topuzu', kind: 'mace',
    description: 'Asayı bırakıp yakın dövüşe girer; sert vurur, isabet ettiği düşmanı kısa süre sersemletir.',
    effect: 'Yakın dövüş: kısa sersemletir, sersemlemişe %50 fazla vurur',
    damageMult: 1.5, cooldownMult: 1.2, rangeMult: 0.4, special: 'smite', rarity: 'rare' },
  { id: 'healer_lantern', class: 'healer', name: 'Şifa Feneri', kind: 'lantern',
    description: 'Işığı düşmana daha az zarar verir; her isabet yakındaki en yaralı takım arkadaşını iyileştirir.',
    effect: 'Her isabet en yaralı dostu iyileştirir, hasarı düşük',
    damageMult: 0.7, cooldownMult: 1, rangeMult: 1.1, special: 'heal_bolt', rarity: 'epic' },

  // --- Haydut ---
  { id: 'rogue_daggers', class: 'rogue', name: 'Çift Hançer', kind: 'daggers',
    description: 'İki kısa bıçak; çok hızlı, kısa menzilli.',
    effect: 'Çok hızlı, kısa menzilli kesikler',
    damageMult: 1, cooldownMult: 1, rangeMult: 1, special: 'none', rarity: 'common' },
  { id: 'rogue_saber', class: 'rogue', name: 'Kıvrık Pala', kind: 'saber',
    description: 'Daha ağır tek bıçak; açtığı yara bir süre kanar.',
    effect: 'Açtığı yara 3 saniye kanar, daha yavaş savrulur',
    damageMult: 1.35, cooldownMult: 1.4, rangeMult: 1.15, special: 'bleed', rarity: 'rare' },
  { id: 'rogue_shuriken', class: 'rogue', name: 'Fırlatma Yıldızları', kind: 'shuriken',
    description: 'Uzaktan atılır; vuruşu zayıftır ama düşmanın dibine girmek gerekmez.',
    effect: 'Uzaktan atılır, vuruşu zayıftır',
    damageMult: 0.75, cooldownMult: 1.1, rangeMult: 2.6, special: 'ranged', rarity: 'epic' },

  // --- Simyacı ---
  { id: 'alchemist_acid_flask', class: 'alchemist', name: 'Asit Şişesi', kind: 'flask_acid',
    description: 'Düştüğü yerde küçük bir alana sıçrar ve zehirler.',
    effect: 'Küçük alana sıçrar ve zehirler',
    damageMult: 1, cooldownMult: 1, rangeMult: 1, special: 'none', rarity: 'common' },
  { id: 'alchemist_fire_flask', class: 'alchemist', name: 'Yangın Şişesi', kind: 'flask_fire',
    description: 'İlk vuruşu hafiftir; sıçradığı düşmanlar uzun süre yanar, zehirli hedefi patlatır.',
    effect: 'Sıçradığı herkesi 5 saniye yakar, ilk vuruş hafif',
    damageMult: 0.8, cooldownMult: 1, rangeMult: 1, special: 'burn', rarity: 'rare' },
  { id: 'alchemist_bomb', class: 'alchemist', name: 'Kazan Bombası', kind: 'bomb',
    description: 'Ağır demir bomba; yavaş atılır, yakına düşer, geniş bir alanı patlatır.',
    effect: 'Çok geniş patlama, yavaş atılır ve yakına düşer',
    damageMult: 1.55, cooldownMult: 1.6, rangeMult: 0.7, special: 'splash_big', rarity: 'epic' },
] as const;

export const WEAPON_BY_ID: Readonly<Record<string, WeaponDef>> = Object.freeze(
  WEAPONS.reduce<Record<string, WeaponDef>>((acc, w) => { acc[w.id] = w; return acc; }, {}),
);

/** Sınıfın üç silahı; ilki varsayılan. */
export const CLASS_WEAPONS: Readonly<Record<PlayerClass, readonly WeaponDef[]>> = Object.freeze({
  warrior: WEAPONS.filter((w) => w.class === 'warrior'),
  mage: WEAPONS.filter((w) => w.class === 'mage'),
  archer: WEAPONS.filter((w) => w.class === 'archer'),
  healer: WEAPONS.filter((w) => w.class === 'healer'),
  rogue: WEAPONS.filter((w) => w.class === 'rogue'),
  alchemist: WEAPONS.filter((w) => w.class === 'alchemist'),
});

export const DEFAULT_WEAPON: Readonly<Record<PlayerClass, string>> = Object.freeze({
  warrior: 'warrior_sword',
  mage: 'mage_fire_staff',
  archer: 'archer_bow',
  healer: 'healer_holy_staff',
  rogue: 'rogue_daggers',
  alchemist: 'alchemist_acid_flask',
});

/**
 * Oyuncunun silahı. Bilinmeyen, eksik ya da başka sınıfa ait bir kimlik
 * sınıfın varsayılanına düşer — istemci de sunucu da buradan çözer.
 */
export function resolveWeapon(cls: PlayerClass, id?: string | null): WeaponDef {
  const w = id ? WEAPON_BY_ID[id] : undefined;
  return w && w.class === cls ? w : WEAPON_BY_ID[DEFAULT_WEAPON[cls]];
}

// ==========================================
// Özel etkilerin sayıları — sunucu buradan okur (`server/WeaponEffects.ts`).
// Süreler tick (TICK_RATE = 20), yarıçap ve menzil karo cinsinden.
// ==========================================
export const WEAPON_TUNING = {
  /** Balta: yay yarıçapı çarpanı ve tek savuruşta vurulabilecek düşman sayısı. */
  cleave: { radiusMult: 1.3, maxTargets: 5 },
  /** Delme: ilk hedeften sonra içinden geçilen düşman sayısı. */
  pierce: { extraTargets: 3 },
  /** Mızrak hamlesi: dar ve ileri doğru hareket eden bir darbe. */
  thrust: { speed: 8, lifeTicks: 4, radius: 0.6 },
  /** Ayaz Asası: yavaşlatma çarpanı ve süresi, üşüme (Kırılma'ya açık) süresi. */
  slow: { mult: 0.55, ticks: 50, chillTicks: 60 },
  /** Fırtına Kitabı: sıçrama sayısı, sıçrama yarıçapı, sıçrayan hasarın oranı. */
  chain: { jumps: 2, radius: 3.2, damageMult: 0.6 },
  /** Çifte Yay: iki okun nişan çizgisinden sapması (radyan). */
  double: { spread: 0.07 },
  /** Güneş Topuzu: sersemletme süresi, zaten sersemlemiş hedefe hasar çarpanı, darbe yarıçapı. */
  smite: { stunTicks: 8, staggeredMult: 1.5, radius: 1.2 },
  /** Şifa Feneri: şifa = base + saldırı * attackMult, bu yarıçaptaki en yaralıya. */
  heal_bolt: { base: 3, attackMult: 0.25, radius: 8 },
  /** Kıvrık Pala: saniyede bir saldırı * attackMult hasar, bu süre boyunca. */
  bleed: { attackMult: 0.45, ticks: 60 },
  /** Yangın Şişesi: yanma süresi (olağan ateş vuruşu 40 tick yakar). */
  burn: { ticks: 100 },
  /** Kazan Bombası: patlama yarıçapı çarpanı. */
  splash_big: { aoeMult: 1.6 },
  /** Fırlatma Yıldızları: merminin hızı (menzil = sınıf menzili * rangeMult). */
  ranged: { speed: 9 },
} as const;

/**
 * Alan saldırısı kalabalıkta büyür: patlamanın (ateş topu, şişe, bomba)
 * sıçradığı her ek düşman, sıçrayan hasarı herkes için `perTarget` kadar
 * artırır (en çok `maxTargets` düşmana kadar). Tek hedefte hiçbir şey
 * değişmez; alan sınıfı (Büyücü, Simyacı) kalabalıkta tek hedeften belirgin
 * daha çok hasar verir. Sunucu: `WeaponEffects.splashCrowdMult`.
 */
export const SPLASH_CROWD = { perTarget: 0.15, maxTargets: 4 } as const;

/** Bu ailenin saldırısı yakın dövüş darbesi mi (mermi değil)? */
export const MELEE_WEAPON_KINDS: ReadonlySet<WeaponKind> = new Set<WeaponKind>([
  'sword', 'axe', 'spear', 'mace', 'daggers', 'saber',
]);

// ==========================================
// Bulma — silahlar sefer içinde bulunur, sefer bitince sıfırlanır.
// ==========================================

/**
 * Silahın kendiliğinden alındığı uzaklık (karo): sınıfının, sana ait (co-op'ta zar
 * sürmüyor, başkasına ayrılmamış) bir silahın bu kadar yanına yürüyünce alırsın.
 * İstemcinin karşılaştırma kartı da (alınamayan silah için) bu uzaklıkta çıkar.
 */
export const WEAPON_PICKUP_RADIUS = 1.3;

/** İki takas arasındaki en kısa süre (tick): envanterden ardı ardına basış iki kez sayılmasın. */
export const WEAPON_SWAP_COOLDOWN_TICKS = 10;

/**
 * Silah envanteri (sefer boyu, katlar arası taşınır, sefer bitince boşalır). Kuşanılı
 * silah dışında en çok bu kadar silah taşınır; her sınıfın üç silahı olduğu için
 * bugün en çok iki yuva dolar. Taşan (olmaması gereken) en zayıf silah yere bırakılır.
 */
export const WEAPON_BAG_SIZE = 3;

/**
 * Kendiliğinden kuşanma. Yerdeki silah `minAgeTicks` boyunca yerde durduktan sonra
 * alınır (düştüğü an görünür; co-op'ta zar/ayırma kararı önce verilir). Yeni silah
 * kuşanılanından iyiyse (`isWeaponUpgrade`) ele geçer, eskisi envantere; değilse
 * doğrudan envantere girer.
 */
export const WEAPON_AUTO_EQUIP = { minAgeTicks: 12 } as const;

/** Özel etkinin kısa adı — karşılaştırma kartının "Özel" satırı. */
export const WEAPON_SPECIAL_LABEL: Record<WeaponSpecial, string> = {
  none: 'Yok',
  cleave: 'Geniş Yay',
  pierce: 'Delme',
  burn: 'Yanma',
  slow: 'Yavaşlatma',
  chain: 'Sıçrama',
  double: 'Çift Ok',
  smite: 'Sersemletme',
  heal_bolt: 'Dost Şifası',
  bleed: 'Kanama',
  ranged: 'Menzilli Atış',
  splash_big: 'Geniş Patlama',
};

/** Nadirlik sırası: karşılaştırmanın ilk ölçütü (co-op zarında botlar da bunu kullanır). */
export const WEAPON_RARITY_RANK: Record<WeaponRarity, number> = { common: 0, rare: 1, epic: 2 };

/**
 * Temel saldırının saniyedeki hasarı, sunucunun hesabıyla: vuruş = saldırı × hasar
 * çarpanı (aşağı yuvarlanır, en az 1; `WeaponEffects`), bekleme = sınıf beklemesi ×
 * bekleme çarpanı (`Player.getAttackCooldownTicks`). Çok hedefli etkiler (yay, delme,
 * sıçrama, çift ok) sayılmaz: tek hedefteki değer.
 */
export function weaponDps(def: WeaponDef, attack: number, baseCooldownMs: number): number {
  const hit = Math.max(1, Math.floor(attack * def.damageMult));
  const seconds = Math.max(0.05, (baseCooldownMs * def.cooldownMult) / 1000);
  return hit / seconds;
}

/**
 * Yeni silah elindekinden iyi mi? Önce nadirlik (Ender > Sıradan, Destansı > Ender),
 * eşitse tek hedefte saniyedeki hasar. Kendiliğinden kuşanma ve karşılaştırma kartının
 * hükmü ("Daha Güçlü" / "Daha Zayıf") bunu okur.
 */
export function isWeaponUpgrade(next: WeaponDef, current: WeaponDef): boolean {
  if (next.id === current.id) return false;
  const r = WEAPON_RARITY_RANK[next.rarity] - WEAPON_RARITY_RANK[current.rarity];
  if (r !== 0) return r > 0;
  return next.damageMult / next.cooldownMult > current.damageMult / current.cooldownMult;
}

/**
 * Envanteri temizle: yalnız bu sınıfın, kuşanılı olmayan, tekrarsız bilinen kimlikleri,
 * en çok `WEAPON_BAG_SIZE`. Sunucu ve istemci aynı listeyi okur.
 */
export function sanitizeWeaponBag(cls: PlayerClass, equipped: string, bag: readonly unknown[] | undefined): string[] {
  const out: string[] = [];
  if (!bag) return out;
  for (const id of bag) {
    if (typeof id !== 'string' || id === equipped || out.includes(id)) continue;
    if (WEAPON_BY_ID[id]?.class !== cls) continue;
    out.push(id);
    if (out.length >= WEAPON_BAG_SIZE) break;
  }
  return out;
}

/** Kaynağa göre silah düşme olasılığı. */
export const WEAPON_DROP_CHANCE = {
  elite: 0.14,
  champion: 1,
  boss: 1,
  /** Hazine odası temizlenince. */
  treasure: 0.6,
  chest: 0.1,
} as const;

export type WeaponDropSource = keyof typeof WEAPON_DROP_CHANCE;

/** Dükkân tezgâhında bir silah çıkma olasılığı. */
export const WEAPON_SHOP_CHANCE = 0.5;

export const WEAPON_RARITY: Record<WeaponRarity, {
  label: string; color: string; glow: string;
  /** Düşme ağırlığı — destansı olan daha seyrek; varsayılan silah düşmez. */
  weight: number;
  /** Dükkân fiyatı = cost + kat * costPerFloor. */
  cost: number; costPerFloor: number;
}> = {
  common: { label: 'Sıradan', color: '#d4d4d8', glow: '#a1a1aa', weight: 0, cost: 40, costPerFloor: 4 },
  rare: { label: 'Ender', color: '#60a5fa', glow: '#3b82f6', weight: 3, cost: 90, costPerFloor: 8 },
  epic: { label: 'Destansı', color: '#c084fc', glow: '#a855f7', weight: 2, cost: 140, costPerFloor: 10 },
};

export function weaponShopCost(def: WeaponDef, floor: number): number {
  const r = WEAPON_RARITY[def.rarity];
  return r.cost + Math.max(1, floor) * r.costPerFloor;
}

/** Çarpanı "+%45" / "−%10" biçiminde yazar; 1 ise boş döner. */
export function formatWeaponMult(mult: number): string {
  const pct = Math.round((mult - 1) * 100);
  if (pct === 0) return '';
  return pct > 0 ? `+%${pct}` : `−%${-pct}`;
}

/**
 * Düşecek silahı seç: yalnız takımdaki sınıfların, varsayılan olmayan silahları.
 * `exclude` (kuşanılmış ya da zaten yerde duran kimlikler) elenir; aday kalmazsa
 * `null` döner. Nadirlik ağırlığı WEAPON_RARITY'den gelir.
 */
export function rollWeaponDrop(
  partyClasses: readonly PlayerClass[],
  exclude: ReadonlySet<string>,
  rng: () => number = Math.random,
): WeaponDef | null {
  let total = 0;
  for (const w of WEAPONS) {
    if (!partyClasses.includes(w.class) || exclude.has(w.id)) continue;
    total += WEAPON_RARITY[w.rarity].weight;
  }
  if (total <= 0) return null;
  let roll = rng() * total;
  let last: WeaponDef | null = null;
  for (const w of WEAPONS) {
    if (!partyClasses.includes(w.class) || exclude.has(w.id)) continue;
    const weight = WEAPON_RARITY[w.rarity].weight;
    if (weight <= 0) continue;
    last = w;
    roll -= weight;
    if (roll <= 0) return w;
  }
  return last;
}
