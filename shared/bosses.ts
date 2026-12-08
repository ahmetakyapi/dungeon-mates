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
import { BOSS_FIGHT_LINES, BOSS_LAST_STAND_LINES } from './lore';

/** Can oranı bu eşiklerin altına indikçe bossPhase 1, 2, 3… olur. */
export const BOSS_PHASES: Partial<Record<MonsterType, readonly number[]>> = {
  boss_forge_guardian: [0.66, 0.33, 0.12],
  boss_spider_queen: [0.66, 0.33, 0.12],
  boss_stone_warden: [0.65, 0.35, 0.12],
  boss_flame_knight: [0.6, 0.3, 0.12],
  boss_demon: [0.75, 0.5, 0.25, 0.1],
  boss_goblin_king: [0.5, 0.15],
  boss_hag: [0.66, 0.33, 0.12],
  boss_spriggan: [0.66, 0.33, 0.12],
  boss_cinder_dragon: [0.7, 0.35, 0.12],
};

/**
 * Son faz her boss için "Çaresizlik": canının son dilimi. Burada boss imza
 * hamlesini döngüye sokar, hızlanır — dövüşün en zor ve en kısa anı. Faz
 * numarası `bossPhaseCount(type) - 1`.
 */
export function isDesperationPhase(type: MonsterType, phase: number): boolean {
  const steps = BOSS_PHASES[type];
  return !!steps && steps.length >= 2 && phase >= steps.length;
}

/**
 * Faz geçişi: boss kükrer, çevresini iter, yardımcılarını çağırır ve bu kadar
 * tick'lik bir an boyunca gelen hasarın yalnız `BOSS_PHASE_SHIFT_DAMAGE_TAKEN`
 * kadarını alır — patlama hasarıyla bir fazı atlamak mümkün olmasın. İstemci
 * (`MonsterState.phaseShift`) bu anı başlık kartı ve kamera vuruşu için okur.
 */
export const BOSS_PHASE_SHIFT_TICKS = 30;
export const BOSS_PHASE_SHIFT_DAMAGE_TAKEN = 0.25;
/**
 * Buz boss'u yalnız bu kadar tick tutar (bir dondurma zinciri boyunca), sonra
 * boss `BOSS_FREEZE_GUARD_TICKS` boyunca buzu silkeler (buz Kırılma için durur,
 * yalnız YZ'yi durdurmaz). Vuruş duraksaması ve itme boss'un YZ'sini hiç durdurmaz.
 */
export const BOSS_FREEZE_HOLD_TICKS = 12;
export const BOSS_FREEZE_GUARD_TICKS = 80;
/**
 * Kat değiştiricileri (Sürü, Ödül Avı), yol (Kanlı Geçit) ve kat olayının boss'un
 * (Bekçi dahil) canına toplam etkisi bu aralıkta kalır: [1, 1.25]. Üst üste binip
 * aynı Karanmir'i 53 bin ile 98 bin can arasında oynatıyorlardı (Sürü boss'u da
 * %40 zayıflatıyordu). `Monster.scaleModifierHp`.
 */
export const BOSS_MODIFIER_HP_CAP = 1.25;
export const BOSS_ROAR_RADIUS = 2.8;
export const BOSS_ROAR_ARM_TICKS = 16;
export const BOSS_ROAR_DAMAGE_MULT = 0.5;

/** Faz geçişinde çağrılan yardımcılar (takım fazlalığı kadar bir fazlası). */
export const BOSS_PHASE_ADDS: Partial<Record<MonsterType, { type: MonsterType; count: number }>> = {
  boss_forge_guardian: { type: 'skeleton', count: 2 },
  boss_spider_queen: { type: 'grave_hound', count: 2 },
  boss_stone_warden: { type: 'crystal_golem', count: 1 },
  boss_flame_knight: { type: 'ember_elemental', count: 1 },
  boss_demon: { type: 'dark_knight', count: 1 },
  boss_goblin_king: { type: 'goblin', count: 1 },
  boss_hag: { type: 'dark_nun', count: 1 },
  boss_spriggan: { type: 'deep_spawner', count: 1 },
  boss_cinder_dragon: { type: 'heresiarch', count: 1 },
};

/** Faz başlık kartı: "II · Ağ Tarlası". İndeks = bossPhase. */
export const BOSS_PHASE_NAMES: Partial<Record<MonsterType, readonly string[]>> = {
  boss_forge_guardian: ['Ocak Uyanıyor', 'Kıvılcım Yağmuru', 'Ocak Hattı', 'Son Döküm'],
  boss_spider_queen: ['Kraliçenin Ağı', 'Ağ Tarlası', 'Tavandan İniş', 'Zehirli Taç'],
  boss_stone_warden: ['Taş Bahçe', 'Mühür Taşları', 'Toprak Dalgası', 'Bahçe Çöküyor'],
  boss_flame_knight: ['Kor Kılıç', 'Kor Mührü', 'Kor Kasırgası', 'Söndürülemez'],
  boss_demon: ['Taht Salonu', 'Ateş-i Kadim', 'Çapraz Alev', 'Kadim Halkalar', 'Son Nefes'],
  boss_goblin_king: ['Yağmacı', 'Yağma Çağrısı', 'Son Yağma'],
  boss_hag: ['Kazan Lekesi', 'Üçlü Lanet', 'Kukla Pazarı', 'Kazan Taşıyor'],
  boss_spriggan: ['Kök Mızrağı', 'Tohum', 'Spor Bulutu', 'Dikenli Taç'],
  boss_cinder_dragon: ['Alev Nefesi', 'Kanat Çırpışı', 'Kor Yağmuru', 'Gök Yanıyor'],
};

export function bossPhaseName(type: MonsterType, phase: number): string {
  return BOSS_PHASE_NAMES[type]?.[phase] ?? '';
}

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

/**
 * Takımın yardımcı/alan fazlalığı: kalabalık takım daha çok can değil, daha çok
 * iş görür — iki "Mühür Taşı" yerine üç, iki damga yerine üç. Zorluk
 * (`DifficultyDef.bossExtra`) ve Derin Zindan bunun üstüne biner.
 */
export function partyExtra(partySize: number): number {
  return partySize >= 4 ? 2 : partySize >= 3 ? 1 : 0;
}

/**
 * Boss odasında aynı anda yaşayan en çok gövde (boss dahil; çağrılar bu tavanda durur), takım
 * boyuna göre. Tek kişi `SOLO_BOSS_TUNING.maxAlive`. Boss'un saati artık vuruşla durmuyor:
 * iki kişilik takım dolan odada siliniyordu, dört kişi daha kalabalık bir oda kaldırır.
 */
/**
 * Boss'un mekanik saatlerinin (imza, çağrı, alan) takım boyuna göre akış hızı, tek kişi
 * `SOLO_BOSS_TUNING.abilityHaste`. Kalabalık takım daha sık şekil görür; iki kişi bütün
 * şekilleri iki kahramanla karşılar. Zorluk ve faz hızlanması bunun üstüne biner.
 */
export const BOSS_HASTE_BY_PARTY: Readonly<Record<number, number>> = { 2: 0.8, 3: 0.9, 4: 1 };
/**
 * Takımda boss'un faz kalıbı ve imza saatlerinin (`abilityCd*`, `sigCd*`) akışı, BOSS_HASTE_BY_PARTY'nin
 * üstüne, boss başına; çekiç, halka, hücum, ağ ve çağrı boss'un kendi temposunda kalır.
 * Kalıbı her kahramanın ayağına şekil koyan boss'lar (Dorvan'ın kıvılcımları, Morvena'nın
 * mühürleri, Karanmir'in sütunları) dört kişide şekli dört kez koyuyor; takım canının
 * %130-250'sini alıyordu, Miran ile Kael %55-65'ini. Sayılar check:bossfight'ın 4 kişi can
 * kaybı bantlarına göre (3-9. kat %30-100, final ≤ %150; hedef 3-5. kat ~%35-75, 6-9 ~%50-100,
 * final ~%80-140). Tek kişide okunmaz (SOLO_BOSS_TUNING). Listede olmayan boss 1.
 */
export const BOSS_PARTY_PACE: Readonly<Partial<Record<MonsterType, number>>> = {
  boss_forge_guardian: 0.25,
  boss_hag: 0.3,
  boss_spider_queen: 0.45,
  boss_spriggan: 0.5,
  boss_cinder_dragon: 1.3,
  boss_demon: 0.33,
};
export const BOSS_ROOM_BODIES_BY_PARTY: Readonly<Record<number, number>> = { 2: 6, 3: 8, 4: 10 };

// --- Oku → kaç → cezalandır: yorgunluk ve denge (sersemletme) ---
//
// Boss'un iki açığı var, ikisi de aynı durumda biter: boss yerinde sallanır
// (`MonsterState.staggerTicks`), saati durur (birikmiş hamleyle geri dönmez) ve
// fazladan hasar alır (`MonsterState.exposed`).
//   1. Yorgunluk: büyük bir hamleden (imza hamlesi, ezme/nova/dönüş/nefes,
//      zincir hücumun sonu, Selvira'nın inişi) sonra, şekiller yere indikten
//      hemen sonra kısa bir pencere. Hamleyi okuyup kaçan, sonra vurur.
//   2. Denge kırılması: boss'un gizli bir denge çubuğu var (`MonsterState.poise`,
//      0..1 dolu). Sürekli vuruş doldurur; Bitiriş ve Odak kritikleri çok daha
//      fazla, sıradan kritikler biraz fazla doldurur. Dolunca boss daha uzun
//      sallanır ve daha çok hasar alır; her kırılmadan sonra çubuk büyür.
// Faz geçişi (kükreme) ikisini de keser; gizliyken/havadayken açık olmaz.
export const BOSS_POISE = {
  /** Denge çubuğu: boss azami canının bu kadarı (etkin hasar, ağırlıklı). */
  poiseFrac: 0.13,
  /** Bekçilerin çubuğu daha kısa: dövüşleri de kısa. */
  miniPoiseFrac: 0.1,
  /** Her kırılmadan sonra çubuk bu kadar büyür (en çok `poiseGrowthMax` katı). */
  poiseGrowth: 1.4,
  poiseGrowthMax: 3,
  /** Vuruş ağırlıkları: Bitiriş/Odak/ağır vuruş, kritik, sıradan. */
  weightFinisher: 2.6,
  weightHeavy: 1.8,
  weightCrit: 1.4,
  weightNormal: 1,
  /** Bu kadar tick vuruş gelmezse çubuk boşalmaya başlar (tick başına çubuğun payı). */
  decayDelayTicks: 50,
  decayPerTick: 0.006,
  /** Kırılma: sallanma süresi ve aldığı hasar çarpanı. */
  breakTicks: 40,
  breakDamageTaken: 1.4,
  /** Yorgunluk: hamle bittikten bu kadar sonra başlar, bu kadar sürer, bu çarpanla. */
  exhaustDelayTicks: 10,
  exhaustTicks: 30,
  exhaustDamageTaken: 1.25,
  /** İki yorgunluk penceresi arasında en az bu kadar tick (ritim, sürekli açık değil). */
  exhaustGapTicks: 220,
  /** İmza hamlesinin şekilleri inene kadar bekleme (kurulma süresinin kabaca ortası). */
  signatureDelayTicks: 30,
  /** Çaresizlikte pencereler kısalır (yine de vardır). */
  desperationWindowMult: 0.7,
  /** Kırılmadan sonra çubuk bu kadar tick dolmaz (art arda kırılma yok). */
  breakImmuneTicks: 90,
  /**
   * Yorgunluk yalnız gerçek bir hamleden sonra: hamle anında boss uyanık ve bu
   * kadar karede bir oyuncu var; alan saldırısında biri şeklin bu kadar yakınında
   * durmuş. Boştayken / uzaktan dürtülünce pencere açılmaz.
   */
  engageRange: 9,
  aoeNearMargin: 1.5,
} as const;

/** Boss bu durumdayken aldığı hasarın çarpanı (açık değilse 1). */
export function bossExposedMult(exposed: 'break' | 'exhaust' | undefined): number {
  return exposed === 'break' ? BOSS_POISE.breakDamageTaken : exposed === 'exhaust' ? BOSS_POISE.exhaustDamageTaken : 1;
}

/**
 * Tek kişilik boss dövüşü (yalnız insan, bot yok): takımda boss'un dikkati ve
 * şekilleri oyunculara dağılır, tek kişide hepsi aynı kahramana iner — üst üste
 * binen desenler okunamaz olur. Tek kişide boss'un (ve onun kurduğu tehlikelerin)
 * telegrafı uzar, mekanik saatleri yavaş akar; durana ceza ve Uzak Erişim aynen
 * kalır. Takım hiç etkilenmez. Sayılar `check:bossfight`'ın tek kişi silinme bandına göre.
 */
export const SOLO_BOSS_TUNING = {
  /** Boss'un vuruş hazırlığı ve kurduğu tehlike alanlarının telegrafı (zorluk çarpanının üstüne). */
  telegraphMult: 1.25,
  /** Temel vuruş temposu tek kişide bir kat daha yavaş (`BOSS_TUNING.swingCooldown` üstüne). */
  swingCooldown: 1.15,
  /** Mekanik bekleme saatlerinin akış hızı (zorluk ve faz hızlanmasının üstüne). */
  abilityHaste: 0.85,
  /** Boss'un çağırdığı yardımcıların saldırı payı (tek kişide hepsi aynı kahramanı kovalar). */
  addAttack: 0.55,
  /** Boss odasında aynı anda yaşayan en çok gövde, boss dahil (çağrılar bu tavanda durur). */
  maxAlive: 4,
  /** Durana ceza sabrının çarpanı (BOSS_TUNING.stillTicks / stillTicksDesperate). */
  stillPatience: 1,
  /**
   * Durana ceza tek kişide dövüşün başından (faz 0) gelir; ilk çember takımdakiyle aynı sert —
   * ara sıra yakalanan hareketli oyuncu cezalanmaz, ağırlık zincirde.
   */
  stillMinPhase: 0,
  stillDamage: 1,
  /**
   * Zincir: aralarında `BOSS_TUNING.stillChainWindow` tick'lik boşluk olmadan gelen her çember
   * bir öncekinden `stillChainStep` kadar sert vurur (en çok `stillChainMax` basamak) — bir kez
   * yakalanan değil, yerinde kalmayı sürdüren cezalanır. Pencere (90 tick) yerinde duranın art arda
   * çemberlerini zincirler (sabır + bekleme ~2,5-4 sn), hareket edenin seyrek çemberini zincirlemez.
   */
  stillChainStep: 1,
  stillChainMax: 5,
} as const;

// --- Mekanik ayarları ---
export const BOSS_TUNING = {
  /**
   * Boss'un temel vuruşları arası bekleme çarpanı (zorluğun üstüne). Vuruş duraksaması ve itme
   * boss'u artık durdurmuyor; eskiden takımın vuruşları onu dövüşün çoğunda yerinde tutuyordu.
   */
  swingCooldown: 1.4,
  /**
   * Bu kattan önce (1-2, 2. kat Bekçi'si) takım boss'u vuruş duraksamasında hâlâ bir an durur:
   * düşük seviyeli takım dövüşü orada öğrenir (check:bots 1-3. kat koşusu insanın kat 2'de
   * silinmesini yakalıyordu). Tek kişide ve 3. kattan itibaren boss vuruşla durmaz.
   */
  hitStopFreeFloor: 3,
  /** Hücum (Selvira, Karanmir) bitince boss bu kadar tick yeniden hücum etmez (temel vuruş temposuyla çarpılır). */
  chargeRecoveryTicks: 50,
  /**
   * Selvira ve Karanmir'in hücumu telegraflı: boss'tan hedefe şerit bu kadar tick dolar
   * (tek kişide ×1.25), sonra boss tam o şerit boyunca koşar; geçtiği herkese bir kez değer.
   * Eskiden menzile giren oyuncuya hiç uyarmadan çarpıyordu.
   */
  chargeWindupTicks: 14,
  chargeHalfWidth: 0.8,
  /** Şeridin dışında kalan kahramanın gövdesine bu kadar pay: şeridin yanına çekilen vurulmaz. */
  chargeBodyMargin: 0.3,
  /**
   * [boss-party] Takımda biri boss'la yakın dövüşteyken hücum hiç çıkmıyordu (hücum yalnız en yakın oyuncuya, menzil
   * dışındaysa): geri saftakiler hiç kaçmıyordu. Şimdi en yakın yakın dövüşteyken boss bu kadar tick'te bir, menzildeki
   * (yakın dövüş dışı, `BOSS_CHARGE_RANGE` içi) başka bir kahramana aynı telegraflı hücumu yapar. Tek kişide yok.
   * 160 tick az iksirle Selvira'da 4 kişilik takıma canının ~%120'sini kaybettiriyordu (bant ≤%100): 240 (12 sn).
   */
  partyChargeCd: 240,
  partyChargeMinDist: 2.5,
  /**
   * [boss-focus] Hücumu olmayan boss'lar (Dorvan, Taş Bekçi, Alev Şövalyesi) takımda hep en yakını kovalıyordu: geri saf
   * hiç kıpırdamıyordu. En yakın yakın dövüşteyken bu kadar tick'te bir, `partyChargeMinDist`'ten uzaktaki bir kahramana
   * `partyFocusTicks` boyunca yönelir (yürür ve vurur; tehdit tablosu o sürede bekler). Tek kişide yok.
   */
  partyFocusCd: 260,
  partyFocusTicks: 60,
  // Dorvan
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
    leapDamageMult: 1.4,
    leapBroodCount: 1,
  },
  // Miran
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
  // Kael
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
    bombDamageMult: 1.15, // kat 2: Bekçi öğretir, silmez
    /** Faz 1 — Yağma Çağrısı ve Bıçak Fırtınası. */
    callCooldown: 260,
    spinCooldown: 130,
    spinRadius: 2.3,
    spinDamageMult: 1.1,
  },
  // Morvena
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
  // Veylin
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
  // Vorag, Kül Ejderi
  dragon: {
    breathCooldown: 130,
    breathRadius: 5,
    breathArc: Math.PI / 4.5,
    breathWindupTicks: 22,
    breathDamageMult: 1.3,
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

  // --- Üçüncü tur: imza hamleleri ve Çaresizlik ---
  /** Dorvan: her ezişten sonra dışa yürüyen iki halka (Örs Dalgası). */
  forgeWaveRings: 2,
  forgeWaveDamageMult: 0.65,
  /** Dorvan faz 2+: dönen döküm şeridi (saat yelkovanı gibi). */
  forgeSweepCooldown: 220,
  forgeSweepArms: 8,
  forgeSweepStepTicks: 5,
  forgeSweepLength: 7.5,
  /** Selvira faz 1+: yumurta keseleri — kırılmazsa yavru döker. */
  queenSacCooldown: 330,
  queenSacCount: 2,
  /** Selvira Çaresizlik: dönen zehir şeritleri. */
  queenVenomCooldown: 150,
  queenVenomArms: 6,
  /** Miran faz 1+: Mühür Taşları yaşadıkça kalkanı kalkmaz. */
  wardenSealCount: 2,
  wardenSealHpMult: 0.55,
  wardenSealReplantTicks: 600,
  /** Miran faz 2+: Toprak Dalgası. */
  wardenWaveCooldown: 210,
  wardenWaveRings: 3,
  /** Kael faz 1+: Kor Mührü (oyuncunun peşinden yürüyen damga). */
  knightBrandCooldown: 260,
  knightBrandRadius: 2.2,
  knightBrandArmTicks: 54,
  knightBrandLockTicks: 14,
  /** Kael faz 2+: Kor Kasırgası — dönen üç kol. */
  knightCycloneCooldown: 240,
  knightCycloneArms: 3,
  knightCycloneSteps: 6,
  knightCycloneStepTicks: 5,
  /** Karanmir faz 2+: Ateş-i Kadim Damgası. */
  demonBrandCooldown: 240,
  /** Karanmir faz 3+: Kadim Halkalar. */
  demonWaveCooldown: 200,
  demonWaveRings: 4,
  /** Karanmir Çaresizlik (Son Nefes): her şey hızlanır, gök yağar. */
  demonLastRainInterval: 44,
  demonLastSweepCooldown: 130,
  /** Gorbak Reis: varil yuvarla. */
  goblinBarrelCooldown: 170,
  goblinBarrelLength: 9,
  /** Bekçilerin Çaresizlik imzası — ortak çember dalgası. */
  keeperWaveCooldown: 170,
  /** Çaresizlikte bütün mekanik bekleme sürelerinin akış hızı. */
  desperationHaste: 1.35,
  /**
   * Ara fazlarda da saatler hızlanır: her faz geçişinde (Çaresizlik ayrıca)
   * mekanik bekleme süreleri bu kadar daha hızlı akar — sonraki fazda şekiller
   * üst üste biner ama her biri yine telegraflı.
   */
  phaseHasteStep: 1.12,
  /**
   * Durana ceza: faz `stillMinPhase`'ten itibaren boss'un `stillReach` karesi
   * içinde `stillTicks` boyunca `stillMoveTiles`'tan az yer değiştiren oyuncunun
   * ayağına telegraflı bir çember düşer (oyuncu başına `stillCooldown`'da bir).
   * Çaresizlikte sabır kısalır. Yerinde durup vuran değil, okuyup yer değiştiren kazanır.
   * Tek kişide zincir (`SOLO_BOSS_TUNING.stillChain*`): aralarında `stillChainWindow` tick'lik
   * boşluk olmayan çemberler basamak basamak sertleşir.
   */
  stillMinPhase: 1,
  stillTicks: 60,
  stillTicksDesperate: 40,
  /** `stillLateFloor`. kattan (6-10) sabır ve çemberin hasarı (`*Late`). */
  stillLateFloor: 6,
  stillTicksLate: 45,
  stillTicksDesperateLate: 32,
  stillMoveTiles: 1.2,
  stillCooldown: 30,
  stillReach: 14,
  stillRadius: 1.3,
  stillArmTicks: 20,
  stillDamageMult: 0.85,
  stillDamageMultLate: 1.3,
  stillChainWindow: 90,
  /**
   * Uzak Erişim: faz `stillMinPhase`'ten itibaren boss `reachCooldown` tick'te bir,
   * `reachMinDist` karesinden uzakta (ama `stillReach` içinde) kalan oyuncuya —
   * en uzaktakine, son hedef alınmamış olana önce (`reachTargetCooldown`) — boss'tan
   * ona uzanan telegraflı bir şerit ve ayağına biraz sonra inen bir çember atar.
   * Uzaktan uçurtan da okuyup yana çekilmek zorunda; yakında duran bu hamleyi görmez.
   */
  reachCooldown: 150,
  reachCooldownDesperate: 100,
  reachMinDist: 6,
  reachTargetCooldown: 300,
  reachArmTicks: 26,
  reachHalfWidth: 0.7,
  reachCircleRadius: 1.4,
  reachCircleDelay: 10,
  reachDamageMult: 0.8,
  /**
   * Yakın Nabız (sarılana ceza): `hugFromFloor`. kattan (Derinlikler, Ateşin Kalbi) her boss,
   * gövdesinin `hugReach` karesi yakınında son `hugTicks` tick'in çoğunu geçiren biri varsa
   * kendi çevresine telegraflı bir çember (gövde + `hugRadius`) koyar; çemberden çıkan vurulmaz.
   * Faz 0'dan çalışır: Karanmir'in açılış fazında dibinde duran 8. seviye savaşçı bir dakikada
   * neredeyse hiç can kaybetmiyordu (canlı denetim). Uzaktaki menzilliyi görmez, onlara Uzak Erişim var.
   */
  hugFromFloor: 6,
  hugReach: 1.5,
  hugTicks: 50,
  /** Kimse yakında değilken sayaç tick başına bu kadar geri sarar (hücum eden boss sayacı sıfırlamasın). */
  hugUnwind: 0.34,
  hugCooldown: 120,
  hugRadius: 2.2,
  hugArmTicks: 18,
  hugDamageMult: 0.95,
  desperationAttackMult: 1.15,
  desperationSpeedMult: 1.2,
  /** Derin Zindan boss'u: hiçlik çatlakları. */
  abyssRiftCooldown: 220,
  abyssRiftArms: 3,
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

/** Faz satırları (shared/lore.ts → BOSS_FIGHT_LINES); son faz (Çaresizlik) satırı BOSS_LAST_STAND_LINES. */
export const BOSS_PHASE_LINES: Partial<Record<MonsterType, Readonly<Record<number, string>>>> = (() => {
  const out: Partial<Record<MonsterType, Record<number, string>>> = {};
  for (const type of Object.keys(BOSS_PHASES) as MonsterType[]) {
    const lines: Record<number, string> = { ...(BOSS_FIGHT_LINES[type] ?? {}) };
    const last = BOSS_LAST_STAND_LINES[type];
    if (last) lines[bossPhaseCount(type) - 1] = last;
    out[type] = lines;
  }
  return out;
})();

/** Boss Koşusu aşamasının kat numarası geçerli mi (denetimler için). */
export function bossRushPoolComplete(): boolean {
  return BOSS_RUSH_FLOORS.every((f) => (BOSS_RUSH_POOL[f]?.length ?? 0) > 0) && STORY_FLOORS === 10;
}
