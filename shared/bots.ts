// ==========================================
// Dungeon Mates — Yol Arkadaşları (botlar)
//
// Bot, sunucuda gerçek bir oyuncu yuvasını dolduran yapay zekâlı yol arkadaşı:
// aynı sınıf istatistikleri, aynı bekleme süreleri, aynı mana. Soketten gelen
// girdinin yerine `server/BotController.ts` karar verir. Burada yalnız VERİ var:
// adlar, sınıf doldurma sırası, yetenek/kutsama tercihleri ve davranış ayarları.
// ==========================================

import type { PlayerClass } from './classes';
import type { TalentBranch } from './talents';
import type { BlessingId } from './blessings';
import type { LootType } from './loot';
import { MAX_PLAYERS, TICK_RATE } from './constants';

/** Bir odada en fazla bu kadar bot olur — en az bir yuva insana kalır. */
export const MAX_BOTS = MAX_PLAYERS - 1;

/** Bot oyuncu kimliklerinin öneki; soket kimlikleriyle çakışmaz. */
export const BOT_ID_PREFIX = 'bot_';

export const isBotId = (id: string): boolean => id.startsWith(BOT_ID_PREFIX);

/** Zephara'ya inen yol arkadaşlarının adları. */
export const BOT_NAMES: readonly string[] = [
  'Arda', 'Ece', 'Deniz', 'Mert', 'Defne', 'Kaan',
  'Elif', 'Ozan', 'Zeynep', 'Emir', 'Lara', 'Can',
] as const;

/**
 * Sınıfı seçilmemiş bot hangi rolü doldurur: önce ön saf, sonra şifa, sonra
 * menzil. Takımda zaten olan sınıf atlanır.
 */
export const BOT_CLASS_FILL_ORDER: readonly PlayerClass[] = [
  'warrior', 'healer', 'archer', 'mage', 'alchemist', 'rogue',
] as const;

/** Takımdaki sınıflara bakıp sıradaki eksik rolü ver. */
export function pickBotClass(taken: readonly PlayerClass[]): PlayerClass {
  for (const cls of BOT_CLASS_FILL_ORDER) {
    if (!taken.includes(cls)) return cls;
  }
  return BOT_CLASS_FILL_ORDER[taken.length % BOT_CLASS_FILL_ORDER.length];
}

/**
 * Botun yetenek dalı: takıma yarayan, kendini ayakta tutan dal — ve botlar
 * arasında hasarı dengeli olan. Eskiden okçu botu Keskin Nişancı (kritik
 * dalı, 7. seviyede %57 kritik × 2,4) alırken savaşçı Kale (0 saldırı) ve
 * simyacı Otacı (+4 saldırı) alıyordu: gerçek dövüşte en iyi bot insanın
 * 3,5 katı, en zayıfı onda biri vuruyordu (check:bossfight). Şimdi her bot
 * orta yolda: savaşçı Komutan (saldırı + savunma + takım), büyücü Buz Ustası
 * (kontrol + savunma), okçu İzci (kaçınma + hız), simyacı Damıtıcı.
 */
export const BOT_TALENT_BRANCH: Record<PlayerClass, TalentBranch> = {
  warrior: 'branch_c',   // Komutan
  mage: 'branch_b',      // Buz Ustası
  archer: 'branch_c',    // İzci
  healer: 'branch_a',    // Kutsal Işık
  rogue: 'branch_b',     // Gölge
  alchemist: 'branch_c', // Damıtıcı
} as const;

/** Sunakta botun tercih sırası. Bedelli kutsamalar (pact) listede yok: bot onları almaz. */
export const BOT_BLESSING_ORDER: Record<PlayerClass, readonly BlessingId[]> = {
  warrior: ['bulwark', 'phoenix', 'reaper', 'might', 'windstep', 'precision', 'resonance', 'scholar'],
  mage: ['phoenix', 'bulwark', 'might', 'resonance', 'windstep', 'scholar', 'precision', 'reaper'],
  archer: ['precision', 'might', 'phoenix', 'windstep', 'bulwark', 'reaper', 'resonance', 'scholar'],
  healer: ['phoenix', 'bulwark', 'windstep', 'scholar', 'reaper', 'might', 'precision', 'resonance'],
  rogue: ['phoenix', 'precision', 'reaper', 'might', 'bulwark', 'windstep', 'resonance', 'scholar'],
  alchemist: ['resonance', 'phoenix', 'bulwark', 'might', 'windstep', 'scholar', 'precision', 'reaper'],
} as const;

export type BotRole = 'tank' | 'flanker' | 'ranged' | 'support';

export const BOT_ROLE: Record<PlayerClass, BotRole> = {
  warrior: 'tank',
  rogue: 'flanker',
  mage: 'ranged',
  archer: 'ranged',
  alchemist: 'ranged',
  healer: 'support',
} as const;

/** Menzilli botun düşmana tutmak istediği mesafe aralığı (kare). */
export const BOT_RANGE_BAND: Record<PlayerClass, { min: number; max: number }> = {
  warrior: { min: 0, max: 1.25 },
  rogue: { min: 0, max: 1.15 },
  mage: { min: 3.0, max: 4.6 },
  archer: { min: 3.6, max: 5.6 },
  alchemist: { min: 2.8, max: 3.9 },
  healer: { min: 2.8, max: 3.8 },
} as const;

const s = (seconds: number): number => Math.round(seconds * TICK_RATE);

/**
 * Davranış ayarları. Tek profil: işini bilen, biraz temkinli bir yol arkadaşı.
 * Süreler tick, mesafeler kare.
 */
export const BOT_TUNING = {
  /**
   * [bot-tech] Okçu botu Sıçrama Atışı'nı yalnız sıkışınca kullanıyordu: bantta, takla hazır ve mana bolken en çok bu kadar
   * tick'te bir yana takla atar (ilk ok delici). Büyücü botu Arkan Birikimi'nin büyük atışı sıradayken yalnız duran
   * düşmanı bu kadar puanla yeğler (Arkan Mızrağı).
   */
  leapRollGapTicks: 160,
  lanceLoneBonus: 2.5,
  /**
   * İnsana bu kadar yaklaşınca durur (bot sırasına göre biraz açılır). `PLAYER_SPACING.minDist`'ten
   * büyük kalmalı: altında bot durduğu yerden insanı iter, insan bekledikçe kayar.
   */
  followNear: 2.2,
  followSpread: 0.55,
  /** Bundan uzaksa savaşı bırakıp insana döner. */
  leashRadius: 11,
  /** Bundan uzaksa koşar. */
  sprintRadius: 6,
  /** Bir canavarı "takıma tehdit" saymak için insana / bota en fazla uzaklık. */
  engageRadius: 8.5,
  /** Yol yeniden hesaplanmadan önce beklenen tick. */
  repathTicks: 8,
  /** Bu kadar tick yerinden kıpırdamazsa sıkışmış sayılır. */
  stuckTicks: 12,
  shakeTicks: 8,
  /** Telegrafı fark edip harekete geçme gecikmesi (insan tepkisi). */
  reactionMinTicks: 3,
  reactionMaxTicks: 6,
  /** Telegrafı hiç okuyamama olasılığı. */
  missReadChance: 0.12,
  /** Yuvarlanma dokunulmazlığının güvenle kapattığı pencere. */
  dodgeWindowTicks: 4,
  /** Yeni hedefe nişan alma gecikmesi. */
  aimDelayMinTicks: 3,
  aimDelayMaxTicks: 7,
  /** Saldırı tuşuna her fırsatta basmaz: basma olasılığı. */
  attackCadence: 0.8,
  /** Nişan sapması (radyan, ±). */
  aimJitter: 0.07,
  /** Dodge için her zaman ayrılan mana. */
  manaReserve: 6,
  /** Şifacının şifa için sakladığı mana. */
  healerManaReserve: 34,
  /** Yere düşeni kaldırmaya bu mesafeden gider. */
  reviveSeekRadius: 12,
  /** Kaldırırken durduğu mesafe (sunucu yarıçapı 1.8). */
  reviveStandRadius: 1.1,
  /**
   * Ganimet: yerdeki altını bu kadar sonra toplar. Takımda altın paylaşılır
   * (`CoopDirector.onLootPicked`), botun aldığı altın insanın da cebine girer: kısa
   * bekler (insan üstünden geçiyorsa o alsın), sonra dövüş bitince yığınları toplar —
   * eskiden 7 sn bekliyor, insan yürüyüp gidince altın yerde kalıyordu (canlı denetim).
   */
  lootGoldAgeTicks: s(1.5),
  lootBoostAgeTicks: s(11),
  /** İksire aynı ölçüde muhtaç ve yakındaki insana bu kadar süre öncelik tanır. */
  lootPotionYieldTicks: s(7),
  /** Ganimete bu mesafeden yürür. */
  lootSeekRadius: 7,
  /** …ve insandan en çok bu kadar uzaktaki ganimete (insan yürüyüp giderken geride kalanı da alır). */
  lootLeaderRadius: 10,
  /** Aynı ganimete bu kadar süre ulaşamazsa (sütun, kapıda biri) bırakır. */
  lootGiveUpTicks: s(3),
  /** İksiri bu can / mana oranının altındaysa ister. */
  lootHealthRatio: 0.7,
  lootManaRatio: 0.5,
  /** Merdiven: bütün insanlar bu kadar süre merdivenin başında beklerse basar. */
  stairsWaitTicks: s(4),
  stairsWaitRadius: 2.6,
  /** Dükkânda bir ziyarette aldığı en fazla kalıcı eşya. */
  shopMaxUpgrades: 2,
  shopHealRatio: 0.6,
} as const;

/** Botun kendiliğinden (üstünden geçerken) almadığı ganimetler — bkz. BotController.wantsLoot. */
export const BOT_SHARED_LOOT: ReadonlySet<LootType> = new Set<LootType>(['gold', 'damage_boost', 'speed_boost']);
