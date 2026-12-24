// ==========================================
// Dungeon Mates — Saldırı Anatomisi
//
// Her saldırı üç fazdan oluşur: anticipation (windup) → active → recovery.
//   windup   : oyuncuya "geliyor" sinyali. Canavar hareketini keser ve telegraf
//              gösterir. Süresi ≈ insan tepki süresi (~250ms) + kaçınma aksiyonu
//              süresi + zorluk tamponu.
//   active   : hasarın çözüldüğü kısa an. Hasar KARAR anında değil ÇÖZÜM anında
//              hesaplanır — oyuncunun windup sırasında kaçması bu yüzden işe yarar.
//   recovery : canavarın açık kaldığı, oyuncuya karşı-atak penceresi veren süre.
//
// Referans: https://gdkeys.com/keys-to-combat-design-1-anatomy-of-an-attack/
// ==========================================

import type { MonsterType } from './monsters';
import { TICK_RATE } from './constants';
import { telegraphWeight } from './difficulty';

/** Telegraf şekli — sayı olarak kodlanır ki her tick nesne allocate edilmesin. */
export const TELEGRAPH_NONE = 0;
export const TELEGRAPH_CIRCLE = 1;
export const TELEGRAPH_CONE = 2;
export const TELEGRAPH_LINE = 3;

export type TelegraphKind =
  | typeof TELEGRAPH_NONE
  | typeof TELEGRAPH_CIRCLE
  | typeof TELEGRAPH_CONE
  | typeof TELEGRAPH_LINE;

export type AttackPhase = 'idle' | 'windup' | 'active' | 'recovery';

export type AttackProfile = {
  /** Hazırlık süresi (tick). Ne kadar uzunsa o kadar okunabilir/kaçınılabilir. */
  windupTicks: number;
  /** Hasarın çözüldüğü pencere (tick). Kısa ve net olmalı. */
  activeTicks: number;
  /** Toparlanma — oyuncunun karşı-atak penceresi (tick). */
  recoveryTicks: number;
  /** Saldırı sonrası bekleme (tick). */
  cooldownTicks: number;
  /** Menzil (tile) — bu mesafede saldırı başlatılır. */
  range: number;
  /** Telegraf şekli. */
  telegraph: TelegraphKind;
  /** Koni yarı-açısı (radyan) veya çizgi yarı-genişliği (tile). */
  arc: number;
  /**
   * Windup sırasında saldırıyı iptal etmek için gereken hasar.
   * 0 = kesintiye uğramaz (boss'lar). Yüksek = zor kesilir.
   */
  poise: number;
  /** Windup sırasındaki hareket çarpanı (0 = tam durur). */
  windupMoveMult: number;
};

const t = (seconds: number): number => Math.max(1, Math.round(seconds * TICK_RATE));

// Arketipler — canavarlar bunlardan türer.
const SWIFT: AttackProfile = {
  // Hızlı-zayıf: kısa hazırlık, telegraf yok, sık vurur. Tehdidi sayıdan gelir.
  windupTicks: t(0.25), activeTicks: t(0.1), recoveryTicks: t(0.2),
  cooldownTicks: t(0.7), range: 1.2, telegraph: TELEGRAPH_NONE, arc: 0,
  poise: 6, windupMoveMult: 0.35,
};

const STANDARD: AttackProfile = {
  // Dengeli: görülebilir hazırlık, dar koni telegrafı.
  windupTicks: t(0.4), activeTicks: t(0.15), recoveryTicks: t(0.35),
  cooldownTicks: t(0.9), range: 1.4, telegraph: TELEGRAPH_CONE, arc: Math.PI / 5,
  poise: 14, windupMoveMult: 0,
};

const HEAVY: AttackProfile = {
  // Ağır-güçlü: uzun hazırlık, geniş telegraf, uzun toparlanma.
  // Kaçınması kolay ama yakalanırsan çok acıtır — klasik risk/ödül.
  windupTicks: t(0.65), activeTicks: t(0.2), recoveryTicks: t(0.7),
  cooldownTicks: t(1.4), range: 1.8, telegraph: TELEGRAPH_CIRCLE, arc: 0,
  poise: 30, windupMoveMult: 0,
};

const CASTER: AttackProfile = {
  // Menzilli: uzaktan mermi atar, çizgi telegrafı ile nişan aldığını gösterir.
  windupTicks: t(0.55), activeTicks: t(0.1), recoveryTicks: t(0.5),
  cooldownTicks: t(1.6), range: 6.5, telegraph: TELEGRAPH_LINE, arc: 0.45,
  poise: 10, windupMoveMult: 0,
};

const BOSS_MELEE: AttackProfile = {
  // Boss temas saldırısı — kesilemez ama telegrafı net.
  windupTicks: t(0.5), activeTicks: t(0.15), recoveryTicks: t(0.45),
  cooldownTicks: t(0.9), range: 2.0, telegraph: TELEGRAPH_CONE, arc: Math.PI / 4,
  poise: 0, windupMoveMult: 0,
};

export const ATTACK_PROFILES: Record<MonsterType, AttackProfile> = {
  rat: SWIFT,
  bat: SWIFT,
  slime: { ...SWIFT, windupTicks: t(0.35), cooldownTicks: t(1.0) },
  spider: STANDARD,
  skeleton: STANDARD,
  goblin: STANDARD,
  wraith: { ...STANDARD, windupTicks: t(0.3), cooldownTicks: t(0.8) },
  mushroom: { ...HEAVY, range: 1.5 },
  // Menzilli — taş fırlatır
  gargoyle: CASTER,
  // Menzilli — ruh oku
  phantom: { ...CASTER, windupTicks: t(0.45), cooldownTicks: t(1.3), range: 7 },
  lava_slime: { ...HEAVY, range: 1.6 },
  dark_knight: HEAVY,
  // Fitilci — `range` fitili ateşlediği mesafe; patlama yarıçapı
  // MONSTER_BEHAVIOR.bomber.blastRadius. Kesilemez, ama öldürülürse patlamaz.
  bomber: {
    windupTicks: t(0.85), activeTicks: t(0.1), recoveryTicks: t(0.1),
    cooldownTicks: t(1.0), range: 1.5, telegraph: TELEGRAPH_CIRCLE, arc: 0,
    poise: 0, windupMoveMult: 0,
  },
  // Kemik Büyücüsü — kemik oku; diriltme büyüsü ayrıca MONSTER_BEHAVIOR.bone_mage.
  bone_mage: { ...CASTER, windupTicks: t(0.6), cooldownTicks: t(1.9) },
  // Kalkanlı Muhafız — uzun toparlanma: kalkan o sırada iner, karşı-atak penceresi.
  shield_bearer: {
    ...STANDARD, windupTicks: t(0.55), recoveryTicks: t(0.75), cooldownTicks: t(1.2),
    range: 1.6, arc: Math.PI / 4, poise: 40,
  },
  // Ayaz Ruhu — yavaşlatan ok.
  frost_spirit: { ...CASTER, windupTicks: t(0.5), cooldownTicks: t(1.5), range: 6 },
  // Kor İblisi — ışınlandıktan sonra hızlı ateş topu.
  fire_imp: { ...CASTER, windupTicks: t(0.45), recoveryTicks: t(0.4), cooldownTicks: t(1.1), range: 6, poise: 8 },
  // --- İkinci içerik paketi ---
  // Vebalı Hortlak — ağır, yavaş bir kavrayış.
  plague_zombie: { ...HEAVY, windupTicks: t(0.7), range: 1.5, telegraph: TELEGRAPH_CONE, arc: Math.PI / 3.5, poise: 26 },
  // Gulyabani — yüzeydeyken hızlı pençe; asıl tehdidi yerin altından çıkışı.
  ghoul: { ...STANDARD, windupTicks: t(0.35), cooldownTicks: t(0.8), poise: 10 },
  // Lanetli Kafatası — zayıf, seyrek bir ruh oku; işi vurmak değil güçlendirmek.
  cursed_skull: { ...CASTER, windupTicks: t(0.7), cooldownTicks: t(2.6), range: 6, poise: 6 },
  // Yutan — geniş ısırık.
  mimic: { ...HEAVY, windupTicks: t(0.55), recoveryTicks: t(0.6), range: 1.7 },
  // Minotor — yakın dövüşte balta; hücumu MONSTER_BEHAVIOR.minotaur.
  minotaur: { ...HEAVY, windupTicks: t(0.6), range: 1.9, poise: 36 },
  // Derin Nişancı — `range` nişan aldığı mesafe; nişan süresi MONSTER_BEHAVIOR.deep_ranger.
  deep_ranger: { ...CASTER, windupTicks: t(1.5), cooldownTicks: t(2.7), range: 10, arc: 0.28, poise: 12 },
  // Şahmeran Kızı — yakına gireni ısırır; tükürüğü MONSTER_BEHAVIOR.naga.
  naga: { ...STANDARD, windupTicks: t(0.45), range: 1.5, poise: 16 },
  // Kül Çırağı — bağ kuracak kimse kalmayınca ruh oku atar.
  cultist: { ...CASTER, windupTicks: t(0.6), cooldownTicks: t(2.0), range: 6, poise: 8 },
  // Ejder Çağırıcı — kor oku; alev sütunu MONSTER_BEHAVIOR.evoker.
  evoker: { ...CASTER, windupTicks: t(0.55), cooldownTicks: t(1.7), range: 6.5, poise: 12 },
  // Hiçlik Sülüğü — bağı kopunca dokunaçla vurur.
  void_leech: { ...STANDARD, windupTicks: t(0.45), cooldownTicks: t(1.1), range: 1.4, poise: 12 },
  // Kaos Dölü — çevresini döven dokunaçlar.
  chaos_spawn: { ...HEAVY, windupTicks: t(0.6), range: 1.8, poise: 24 },
  chaos_mite: SWIFT,
  // --- Üçüncü içerik paketi (özel hamleler MONSTER_BEHAVIOR'da) ---
  // Mezar Kurdu — hızlı ısırık; asıl tehdidi atılışı.
  grave_hound: { ...SWIFT, windupTicks: t(0.3), cooldownTicks: t(0.8), poise: 8 },
  // Kara Rahibe — iyileştirecek kimse yokken zayıf bir ruh oku.
  dark_nun: { ...CASTER, windupTicks: t(0.6), cooldownTicks: t(2.0), range: 6, poise: 8 },
  // Zincirli Dev — zincirden sonra gelen ağır gürz.
  chain_jailer: { ...HEAVY, windupTicks: t(0.55), range: 1.9, poise: 34 },
  // Goblin Topçu — dibine gireni bıçaklar (yavaş, zayıf); asıl işi havan.
  goblin_bombardier: { ...STANDARD, windupTicks: t(0.5), cooldownTicks: t(1.2), range: 1.3, poise: 10 },
  // Derin Döl — dokunaç tokadı.
  deep_spawner: { ...HEAVY, windupTicks: t(0.6), range: 1.6, poise: 22 },
  // Gölge Suikastçı — yüzeydeyken hızlı hançer; arkadan bıçağı ayrı.
  rift_assassin: { ...STANDARD, windupTicks: t(0.3), cooldownTicks: t(0.75), poise: 12 },
  // Kristal Dev — ağır yumruk; dalgası ayrı.
  crystal_golem: { ...HEAVY, windupTicks: t(0.7), range: 1.9, poise: 40 },
  // Sapkın Başrahip — kor oku; damgası ayrı.
  heresiarch: { ...CASTER, windupTicks: t(0.55), cooldownTicks: t(1.8), range: 6.5, poise: 10 },
  // Yıldız Ruhu — ruh oku; Çöken Yıldız MONSTER_BEHAVIOR.star_wisp.
  star_wisp: { ...CASTER, windupTicks: t(0.55), cooldownTicks: t(1.9), range: 6.5, poise: 10 },
  // Taht Muhafızı — kalkan arkasından kısa dürtüş; Mızrak Hamlesi MONSTER_BEHAVIOR.throne_guard.
  throne_guard: { ...HEAVY, windupTicks: t(0.5), range: 1.8, poise: 30 },
  // Kor Elementali — yanan yumruk.
  ember_elemental: { ...STANDARD, windupTicks: t(0.45), range: 1.5, poise: 20 },
  // Bekçiler
  boss_goblin_king: { ...BOSS_MELEE, windupTicks: t(0.45), range: 1.9 },
  // Morvena — menzilli: lanet oku atar.
  boss_hag: {
    windupTicks: t(0.6), activeTicks: t(0.1), recoveryTicks: t(0.45),
    cooldownTicks: t(1.5), range: 7, telegraph: TELEGRAPH_LINE, arc: 0.45,
    poise: 0, windupMoveMult: 0,
  },
  boss_spriggan: { ...BOSS_MELEE, windupTicks: t(0.55), recoveryTicks: t(0.55) },
  boss_cinder_dragon: { ...BOSS_MELEE, windupTicks: t(0.5), range: 2.3 },
  boss_forge_guardian: BOSS_MELEE,
  boss_spider_queen: BOSS_MELEE,
  boss_stone_warden: { ...BOSS_MELEE, windupTicks: t(0.6), recoveryTicks: t(0.6) },
  boss_flame_knight: { ...BOSS_MELEE, windupTicks: t(0.4), cooldownTicks: t(0.75) },
  boss_demon: BOSS_MELEE,
};

/** Bu canavar mermi mi atıyor yoksa temas mı ediyor? */
export const RANGED_MONSTERS: ReadonlySet<MonsterType> = new Set<MonsterType>([
  'gargoyle',
  'phantom',
  'bone_mage',
  'frost_spirit',
  'fire_imp',
  'cursed_skull',
  'deep_ranger',
  'cultist',
  'evoker',
  'boss_hag',
  'dark_nun',
  'heresiarch',
  'star_wisp',
]);

/** Boss özel yeteneklerinin telegraf süresi — normal saldırılardan uzun. */
export const BOSS_ABILITY_WINDUP_TICKS = t(0.9);

/** Windup sırasında alınan hasar sonrası sersemleme süresi. */
export const STAGGER_TICKS = t(0.5);

/**
 * [heavy-tell] Ağır vuruş görünümü (10 Ara 2026, sahibi: "düşmanın vuracağı şeyler … öldürücü saldırılar her şey
 * daha iyi olmalı"). Sunucunun `heavyHitMult` için okuduğu telegraf ağırlığıyla (`telegraphWeight`) aynı ölçü:
 * ağırlığı `meleeWeight` ve üstü olan yakın dövüş vuruşu (koni/daire), hazırlığı `aimedTicks` ve uzun olan nişanlı
 * atış (Derin Nişancı) ve her boss telegrafı "ağır" görünür; kısa sıyırma vuruşları sade kalır.
 * Fitilci kendi fitil görünümünde (patlayanlar ayrı işin konusu), bu kademeye girmez.
 */
export const HEAVY_TELL_TUNING = {
  /** Yakın dövüş: telegraf ağırlığı bu ve üstü ağır (11 tick ≈ 0,55 sn ve üstü hazırlık). */
  meleeWeight: 0.8,
  /** Menzilli: hazırlığı bu kadar tick ve uzun olan nişanlı atış ağır. */
  aimedTicks: 20,
  /** Hazırlığın bu kesrinden sonra kenar kırmızı-beyaz nabız atar. */
  pulseFrom: 0.7,
  /** Nabız hızı (rad/sn): başta → vuruş anında. */
  pulseRate0: 14,
  pulseRate1: 30,
  /** Vuruş anı parlamasının süresi (ms) ve parlamayı tetikleyen en düşük hazırlık kesri. */
  flashMs: 200,
  flashMinP: 0.7,
  /** Sakin karede (çok tehlike alanı) yalnız bu yarıçap (karo) ve üstü yer alanı inişte parlar. */
  calmFlashR: 2.5,
} as const;

const HEAVY_TELL_EXCLUDE: ReadonlySet<MonsterType> = new Set<MonsterType>(['bomber']);

const HEAVY_TELL = new Set<string>();
for (const type of Object.keys(ATTACK_PROFILES) as MonsterType[]) {
  if (HEAVY_TELL_EXCLUDE.has(type)) continue;
  const p = ATTACK_PROFILES[type];
  if (p.telegraph === TELEGRAPH_NONE) continue;
  const heavy = type.startsWith('boss_')
    || (p.telegraph === TELEGRAPH_LINE
      ? p.windupTicks >= HEAVY_TELL_TUNING.aimedTicks
      : telegraphWeight(p.windupTicks) >= HEAVY_TELL_TUNING.meleeWeight);
  if (heavy) HEAVY_TELL.add(type);
}

/** [heavy-tell] Bu türün telegrafı "ağır vuruş" görünümünde mi? */
export function isHeavyTell(type: string): boolean {
  return HEAVY_TELL.has(type);
}
