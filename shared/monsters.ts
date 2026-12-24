// ==========================================
// Dungeon Mates — Monster Types & Stats
// ==========================================

export type MonsterType = 'skeleton' | 'slime' | 'bat' | 'goblin' | 'rat' | 'spider' | 'wraith' | 'mushroom' | 'gargoyle' | 'dark_knight' | 'phantom' | 'lava_slime' | 'bomber' | 'bone_mage' | 'shield_bearer' | 'frost_spirit' | 'fire_imp'
  // İkinci içerik paketi: on iki davranış canavarı (bkz. MONSTER_BEHAVIOR)
  | 'plague_zombie' | 'ghoul' | 'cursed_skull' | 'mimic' | 'minotaur' | 'deep_ranger' | 'naga' | 'cultist'
  | 'evoker' | 'void_leech' | 'chaos_spawn' | 'chaos_mite'
  // Üçüncü içerik paketi: her perdeye yeni roller (bkz. MONSTER_BEHAVIOR, server/entities/EnemyAI.ts)
  | 'grave_hound' | 'dark_nun' | 'chain_jailer' | 'goblin_bombardier' | 'deep_spawner'
  | 'rift_assassin' | 'crystal_golem' | 'heresiarch' | 'ember_elemental'
  // Dördüncü paket (24 Ara 2026): son iki katın kendi yüzleri
  | 'star_wisp' | 'throne_guard'
  // Bekçiler: ara boss'lar (bkz. shared/bosses.ts)
  | 'boss_goblin_king' | 'boss_hag' | 'boss_spriggan' | 'boss_cinder_dragon'
  | 'boss_spider_queen' | 'boss_demon' | 'boss_forge_guardian' | 'boss_stone_warden' | 'boss_flame_knight';

// --- Monster İstatistikleri ---
export const MONSTER_STATS: Record<MonsterType, {
  hp: number;
  attack: number;
  defense: number;
  speed: number;
  xp: number;
  color: string;
  size: number;
}> = {
  skeleton: { hp: 65, attack: 18, defense: 5, speed: 1.7, xp: 10, color: '#d1d5db', size: 1 },
  slime: { hp: 45, attack: 10, defense: 2, speed: 1.0, xp: 5, color: '#4ade80', size: 0.8 },
  bat: { hp: 35, attack: 12, defense: 1, speed: 2.8, xp: 7, color: '#a78bfa', size: 0.6 },
  goblin: { hp: 80, attack: 22, defense: 7, speed: 2.0, xp: 15, color: '#84cc16', size: 0.9 },
  rat: { hp: 28, attack: 9, defense: 1, speed: 2.4, xp: 3, color: '#78716c', size: 0.5 },
  spider: { hp: 55, attack: 16, defense: 5, speed: 1.2, xp: 8, color: '#581c87', size: 0.8 },
  wraith: { hp: 75, attack: 28, defense: 4, speed: 2.4, xp: 15, color: '#a5f3fc', size: 1.0 },
  mushroom: { hp: 90, attack: 20, defense: 12, speed: 0.8, xp: 12, color: '#f472b6', size: 0.9 },
  gargoyle: { hp: 110, attack: 26, defense: 14, speed: 1.6, xp: 20, color: '#6b7280', size: 1.2 },
  dark_knight: { hp: 160, attack: 35, defense: 18, speed: 1.8, xp: 30, color: '#1e293b', size: 1.3 },
  phantom: { hp: 85, attack: 32, defense: 5, speed: 2.7, xp: 25, color: '#c4b5fd', size: 1.0 },
  lava_slime: { hp: 95, attack: 24, defense: 10, speed: 1.2, xp: 18, color: '#f97316', size: 1.0 },
  // --- İçerik paketi: davranışı farklı beş canavar (bkz. MONSTER_BEHAVIOR) ---
  // Fitilci: koşar, dibinde patlar. Düşük can — patlamadan önce indirmek ödül.
  bomber: { hp: 40, attack: 30, defense: 2, speed: 2.5, xp: 9, color: '#f59e0b', size: 0.8 },
  // Kemik Büyücüsü: mesafe tutar, kemik oku atar, iskelet diriltir.
  bone_mage: { hp: 70, attack: 20, defense: 4, speed: 1.5, xp: 18, color: '#c4b5fd', size: 1.0 },
  // Kalkanlı Muhafız: önden gelen hasarı keser, arkadan ya da toparlanırken vurulur.
  shield_bearer: { hp: 130, attack: 28, defense: 12, speed: 1.45, xp: 24, color: '#64748b', size: 1.2 },
  // Ayaz Ruhu: çevrende döner, okları yavaşlatır.
  frost_spirit: { hp: 80, attack: 24, defense: 5, speed: 2.2, xp: 22, color: '#7dd3fc', size: 0.9 },
  // Kor İblisi: ışınlanır, ateş topu atar.
  fire_imp: { hp: 75, attack: 30, defense: 4, speed: 2.6, xp: 26, color: '#ef4444', size: 0.8 },
  // --- İkinci içerik paketi ---
  // Yüzey (mahzen ölüleri)
  // Vebalı Hortlak: ağır yürür; ölünce cesedi zehir bulutu bırakır.
  plague_zombie: { hp: 96, attack: 19, defense: 5, speed: 1.15, xp: 13, color: '#84a35b', size: 1.0 },
  // Gulyabani: toprağa girer, en uzaktaki oyuncunun altından çıkar.
  ghoul: { hp: 72, attack: 22, defense: 4, speed: 2.2, xp: 16, color: '#5b8c7a', size: 0.95 },
  // Lanetli Kafatası: vurmaz; çevresindeki canavarları güçlendirir.
  cursed_skull: { hp: 58, attack: 14, defense: 3, speed: 1.1, xp: 20, color: '#86efac', size: 0.85 },
  // Yutan: sandık kılığında bekler, açana saldırır.
  mimic: { hp: 150, attack: 28, defense: 8, speed: 2.0, xp: 34, color: '#f0abb4', size: 1.1 },
  // Derinlikler (mağara yaratıkları)
  // Minotor: çizgi boyunca hücum eder; duvara çarparsa sersemler.
  minotaur: { hp: 175, attack: 33, defense: 12, speed: 1.6, xp: 30, color: '#b45309', size: 1.3 },
  // Derin Nişancı: uzun nişan, ağır ok.
  deep_ranger: { hp: 64, attack: 38, defense: 3, speed: 1.7, xp: 24, color: '#93c5fd', size: 0.95 },
  // Şahmeran Kızı: yere yavaşlatan zehir gölleri tükürür.
  naga: { hp: 96, attack: 22, defense: 6, speed: 1.5, xp: 22, color: '#65a30d', size: 1.05 },
  // Kül Çırağı: bir canavara koruma bağı kurar.
  cultist: { hp: 74, attack: 18, defense: 4, speed: 1.7, xp: 22, color: '#7c3aed', size: 0.9 },
  // Ateşin Kalbi (iblisler, elementaller)
  // Ejder Çağırıcı: oyuncuların ayağının altında alev sütunu açar.
  evoker: { hp: 100, attack: 30, defense: 6, speed: 1.5, xp: 28, color: '#f87171', size: 1.0 },
  // Hiçlik Sülüğü: bağ kurup mana emer.
  void_leech: { hp: 92, attack: 20, defense: 5, speed: 2.0, xp: 26, color: '#a78bfa', size: 0.95 },
  // Kaos Dölü: ölünce iki Kaos Kırıntısı'na bölünür.
  chaos_spawn: { hp: 120, attack: 26, defense: 6, speed: 1.5, xp: 20, color: '#e11d48', size: 1.15 },
  chaos_mite: { hp: 30, attack: 12, defense: 1, speed: 2.6, xp: 4, color: '#fb923c', size: 0.55 },
  // --- Üçüncü içerik paketi ---
  // Mezar Kurdu: sürüyle gelir, kısa bir şeritte üstüne atılır. Kırılgan.
  grave_hound: { hp: 42, attack: 13, defense: 2, speed: 2.6, xp: 8, color: '#cbd5e1', size: 0.75 },
  // Kara Rahibe: yaralı müttefiki iyileştirir; büyüsü kesilebilir.
  dark_nun: { hp: 70, attack: 14, defense: 4, speed: 1.5, xp: 22, color: '#4c1d95', size: 0.95 },
  // Zincirli Dev: zincirini atar, yakaladığını dibine çeker.
  chain_jailer: { hp: 150, attack: 26, defense: 10, speed: 1.35, xp: 28, color: '#64748b', size: 1.25 },
  // Goblin Topçu: uzaktan üç mermi yağdırır; yakına gireni bırakıp kaçar.
  goblin_bombardier: { hp: 60, attack: 24, defense: 3, speed: 1.4, xp: 20, color: '#65a30d', size: 0.95 },
  // Derin Döl: yavaş; durmadan yavru doğurur.
  deep_spawner: { hp: 120, attack: 18, defense: 6, speed: 0.9, xp: 26, color: '#0f766e', size: 1.15 },
  // Gölge Suikastçı: gölgeye karışır, hedefin arkasından çıkar.
  rift_assassin: { hp: 80, attack: 30, defense: 4, speed: 2.3, xp: 26, color: '#334155', size: 0.9 },
  // Kristal Dev: yumruğunu yere vurur, halka halka dalga yayılır.
  crystal_golem: { hp: 210, attack: 30, defense: 16, speed: 1.1, xp: 34, color: '#93c5fd', size: 1.35 },
  // Sapkın Başrahip: bir oyuncuyu damgalar; damga onunla yürür, sonra patlar.
  heresiarch: { hp: 95, attack: 28, defense: 6, speed: 1.5, xp: 30, color: '#b91c1c', size: 1.0 },
  star_wisp: { hp: 90, attack: 27, defense: 5, speed: 1.6, xp: 30, color: '#6d5bd0', size: 1.0 },
  throne_guard: { hp: 165, attack: 30, defense: 12, speed: 1.7, xp: 34, color: '#a8a078', size: 1.15 },
  // Kor Elementali: yürüdüğü yer yanar; dibindekini kor nabzıyla iter.
  ember_elemental: { hp: 150, attack: 26, defense: 8, speed: 1.7, xp: 28, color: '#f97316', size: 1.1 },
  // --- Bekçiler: ara boss'lar. Kendi katlarına göre ayarlı; bir kat boss'u
  // olarak çıktıklarında MINIBOSS_AS_MAIN_HP_MULT uygulanır (shared/bosses.ts).
  boss_goblin_king: { hp: 1450, attack: 26, defense: 8, speed: 1.9, xp: 60, color: '#65a30d', size: 1.5 },
  boss_hag: { hp: 2600, attack: 34, defense: 8, speed: 1.5, xp: 90, color: '#a855f7', size: 1.5 },
  boss_spriggan: { hp: 2500, attack: 38, defense: 12, speed: 1.3, xp: 110, color: '#4ade80', size: 1.7 },
  boss_cinder_dragon: { hp: 2100, attack: 58, defense: 18, speed: 1.6, xp: 180, color: '#ea580c', size: 2.2 },
  boss_forge_guardian: { hp: 3400, attack: 26, defense: 18, speed: 1.2, xp: 100, color: '#f97316', size: 1.8 },
  boss_spider_queen: { hp: 3500, attack: 42, defense: 18, speed: 1.5, xp: 150, color: '#7c3aed', size: 2.2 },
  boss_stone_warden: { hp: 2550, attack: 40, defense: 30, speed: 1.0, xp: 120, color: '#6b7280', size: 2.0 },
  boss_flame_knight: { hp: 3000, attack: 52, defense: 16, speed: 2.4, xp: 140, color: '#b91c1c', size: 1.6 },
  boss_demon: { hp: 3600, attack: 50, defense: 25, speed: 1.8, xp: 300, color: '#dc2626', size: 2.5 },
} as const;

/**
 * Yeni canavarların davranış ayarları. Sayılar burada durur ki denge tek yerden
 * okunabilsin; sunucu AI'ı (server/entities/MonsterAI.ts) yalnızca uygular.
 * Süreler tick (20 tick = 1 sn), mesafeler kare cinsinden.
 */
export const MONSTER_BEHAVIOR = {
  bomber: {
    /** Patlamanın yarıçapı — telegraf çemberi tam olarak bu. */
    blastRadius: 2.0,
    /** Patlama hasarı = scaledAttack * bu çarpan. */
    blastDamageMult: 1.6,
    /** Fitil yanarken koşma hızı çarpanı (patlamadan önce son hamle yok: 0). */
    chaseSpeedMult: 1.0,
  },
  bone_mage: {
    /** Diriltmeler arası bekleme. */
    raiseCooldownTicks: 150,
    /** Diriltme büyüsünün hazırlığı — bu sürede kesilebilir. */
    raiseCastTicks: 24,
    /** Bir büyücünün aynı anda ayakta tutabileceği iskelet sayısı. */
    maxRaised: 2,
    /** Diriltilen iskeletin canı, normal iskelete oranla. */
    raisedHpMult: 0.6,
    /** Büyü bu kadar hasarla kesilir. */
    castPoise: 16,
  },
  shield_bearer: {
    /** Kalkanın kapattığı yarı açı (radyan) — ~65°. */
    blockHalfArc: 1.13,
    /** Kalkana gelen hasarın geçen kısmı. */
    blockedDamageMult: 0.2,
    /** Dönüş hızı (radyan/tick). Yavaş döner; etrafından dolaşılabilsin diye. */
    turnRatePerTick: 0.075,
  },
  frost_spirit: {
    /** Tercih ettiği mesafe — bu halkada döner. */
    orbitRadius: 4.5,
    slowMult: 0.55,
    slowTicks: 44,
  },
  fire_imp: {
    blinkCooldownTicks: 70,
    /** Görünmez kaldığı süre — bu sırada hasar almaz, saldırmaz. */
    blinkTicks: 8,
    blinkMinDist: 3.2,
    blinkMaxDist: 4.6,
  },
  // --- İkinci içerik paketi ---
  plague_zombie: {
    /** Cesedin bıraktığı bulut: önce kabarır (kaçma payı), sonra bu kadar kalır. */
    cloudRadius: 1.9,
    cloudArmTicks: 14,
    cloudLingerTicks: 90,
    /** Bulutun aralıklı hasarı = scaledAttack * bu çarpan. */
    cloudTickDamageMult: 0.22,
    cloudTickInterval: 10,
  },
  ghoul: {
    burrowCooldownTicks: 150,
    /** Toprağa girme süresi — bu sırada vurulamaz, saldırmaz. */
    digTicks: 10,
    /** Çıkış çemberinin dolma süresi: kaçma penceresi. */
    emergeArmTicks: 20,
    emergeRadius: 1.4,
    emergeDamageMult: 1.4,
    /** Çıktıktan sonra sersem kaldığı süre — karşı-atak penceresi. */
    emergeStaggerTicks: 16,
    /** Bu mesafeden uzaktaki hedefin altına girmez. */
    maxBurrowDist: 10,
  },
  cursed_skull: {
    auraRadius: 4.5,
    /** Halkadaki canavarların saldırı / hız çarpanı. */
    empowerAttackMult: 1.3,
    empowerSpeedMult: 1.2,
    /** Güç, halkadan çıkınca bu kadar tick daha sürer. */
    empowerTicks: 16,
  },
  mimic: {
    /** Sandık açılınca Yutan çıkma olasılığı (2. kattan itibaren). */
    chestChance: 0.16,
    minFloor: 2,
    /** İlk ısırığın çemberi: sandık açıldıktan sonra bu kadar tick dolar. */
    biteArmTicks: 18,
    biteRadius: 1.5,
    biteDamageMult: 1.2,
    lootCount: 3,
  },
  minotaur: {
    chargeCooldownTicks: 120,
    chargeWindupTicks: 18,
    /** Hücum şeridinin boyu ve yarı genişliği (telegraf tam olarak bu). */
    chargeLength: 8,
    chargeHalfWidth: 0.75,
    /** Hücum hızı (kare/sn). */
    chargeSpeed: 10,
    chargeDamageMult: 1.6,
    chargeMinDist: 3,
    /** Duvara çarpınca sersem kaldığı süre. */
    wallStunTicks: 34,
  },
  deep_ranger: {
    /** Nişan süresi; son `lockTicks` tick'te yön kilitlenir. */
    aimTicks: 30,
    lockTicks: 8,
    aimRange: 10,
    aimHalfWidth: 0.28,
    cooldownTicks: 54,
    preferredMin: 5,
    /** Nişan bu kadar hasarla bozulur. */
    aimPoise: 12,
  },
  naga: {
    spitCooldownTicks: 70,
    spitCastTicks: 8,
    spitRange: 7,
    poolRadius: 1.6,
    poolArmTicks: 16,
    poolLingerTicks: 100,
    poolImpactMult: 0.8,
    poolTickDamageMult: 0.18,
    poolTickInterval: 10,
    poolSlowMult: 0.6,
  },
  cultist: {
    /** Bağ kurabileceği / koruyabileceği azami mesafe. */
    wardRange: 7.5,
    /** Korunan canavara giden hasarın geçen kısmı. */
    wardDamageMult: 0.25,
    /** Bağ bu kadar hasarla kopar; sonra bu kadar tick kuramaz. */
    wardPoise: 18,
    wardBreakCooldownTicks: 70,
  },
  evoker: {
    pillarCooldownTicks: 120,
    pillarCastTicks: 10,
    pillarRange: 8,
    pillarRadius: 1.5,
    pillarArmTicks: 22,
    pillarLingerTicks: 40,
    pillarDamageMult: 1.3,
    pillarTickDamageMult: 0.2,
  },
  void_leech: {
    tetherRange: 5,
    tetherBreakRange: 6.5,
    /** Bağın kurulma süresi — bu sırada uzaklaşılabilir. */
    tetherCastTicks: 14,
    drainInterval: 10,
    drainMana: 6,
    /** Mana bitince can emer: scaledAttack * bu çarpan. */
    dryDamageMult: 0.3,
    /** Her emişte kendi azami canının bu kadarını toplar. */
    healFraction: 0.03,
    tetherPoise: 22,
    tetherCooldownTicks: 80,
  },
  chaos_spawn: {
    splitCount: 2,
  },
  // --- Üçüncü içerik paketi ---
  grave_hound: {
    /** Atılış: kısa bir şerit dolar, sonra kurt o şeridin sonuna fırlar. */
    leapCooldownTicks: 90,
    leapWindupTicks: 14,
    leapMinDist: 2.4,
    leapMaxDist: 5.5,
    /** Kare/sn. */
    leapSpeed: 12,
    leapHalfWidth: 0.55,
    leapDamageMult: 1.25,
  },
  dark_nun: {
    healCooldownTicks: 150,
    /** Dua süresi — bağ çizgisi görünür, bu sürede kesilebilir. */
    healCastTicks: 30,
    healRange: 7,
    /** İyileşen müttefikin çevresindeki herkes bu yarıçapta iyileşir. */
    healRadius: 2.6,
    healFraction: 0.25,
    /** Müttefik canı bu oranın altındaysa dua başlar. */
    healThreshold: 0.8,
    castPoise: 20,
    preferredMin: 3.5,
  },
  chain_jailer: {
    hookCooldownTicks: 140,
    /** Zincirin şeridi bu kadar dolar; yön başta kilitlenir. */
    hookCastTicks: 18,
    hookRange: 7,
    hookMinDist: 2.8,
    hookHalfWidth: 0.45,
    hookDamageMult: 0.6,
    /** Çekilen oyuncu devin bu kadar önüne düşer. */
    hookLandDist: 1.3,
  },
  goblin_bombardier: {
    mortarCooldownTicks: 110,
    mortarCastTicks: 12,
    mortarRange: 9,
    shellCount: 3,
    shellRadius: 1.3,
    /** İlk merminin uçuşu; sonrakiler `shellStepTicks` arayla iner. */
    shellArmTicks: 30,
    shellStepTicks: 6,
    shellScatter: 1.8,
    shellDamageMult: 1.1,
    preferredMin: 4.5,
  },
  deep_spawner: {
    broodCooldownTicks: 170,
    broodCastTicks: 26,
    broodCount: 2,
    maxBrood: 4,
    broodHpMult: 0.45,
    castPoise: 22,
  },
  rift_assassin: {
    vanishCooldownTicks: 150,
    /** Gölgedeyken vurulamaz; yarı saydam bir titreme görünür. */
    vanishTicks: 22,
    stabWindupTicks: 14,
    stabRange: 1.9,
    stabArc: Math.PI / 3,
    stabDamageMult: 1.8,
    maxDist: 9,
    /** Hedefin arkasında belireceği mesafe. */
    behindDist: 1.3,
  },
  crystal_golem: {
    waveCooldownTicks: 150,
    waveCastTicks: 16,
    /** Halka sayısı, ilk halkanın iç yarıçapı, halkalar arası adım, halka kalınlığı. */
    waveRings: 3,
    waveInner: 1.1,
    waveStep: 1.75,
    waveWidth: 0.85,
    waveArmTicks: 18,
    /** Her halka bir öncekinden bu kadar sonra vurur: dalga dışarı yürür. */
    waveStepTicks: 7,
    waveDamageMult: 1.15,
    waveTrigger: 5,
  },
  heresiarch: {
    brandCooldownTicks: 200,
    brandCastTicks: 12,
    brandRange: 9,
    brandRadius: 2.2,
    /** Damga bu kadar dolar; son `brandLockTicks` tick'te durur (kaçma payı). */
    brandArmTicks: 60,
    brandLockTicks: 14,
    brandDamageMult: 1.5,
  },
  star_wisp: {
    /** Çöken Yıldız: oyuncunun durduğu yere içe doğru yürüyen halkalar, en son ortası. */
    collapseCooldownTicks: 170,
    collapseCastTicks: 14,
    collapseRange: 8,
    /** Dıştan içe halkalar: [iç yarıçap, dış yarıçap]; aralarındaki boşluk güvenli. */
    collapseOuterIn: 3.1,
    collapseOuterOut: 3.9,
    collapseMidIn: 1.75,
    collapseMidOut: 2.5,
    collapseCoreRadius: 1.15,
    collapseArmTicks: 22,
    collapseStepTicks: 9,
    collapseDamageMult: 1.2,
  },
  throne_guard: {
    /** Mızrak Hamlesi: yönü başta kilitlenen uzun şerit; yana bir adım kurtarır. */
    thrustCooldownTicks: 110,
    thrustWindupTicks: 16,
    thrustMinDist: 2.1,
    thrustRange: 4.6,
    thrustHalfWidth: 0.5,
    thrustDamageMult: 1.45,
    /** Hamleden sonra mızrağını toplar: cezalandırma penceresi. */
    thrustRecoverTicks: 22,
  },
  ember_elemental: {
    trailInterval: 14,
    trailRadius: 0.9,
    trailLingerTicks: 60,
    trailTickDamageMult: 0.18,
    pulseCooldownTicks: 120,
    pulseCastTicks: 16,
    pulseRadius: 2.6,
    pulseDamageMult: 1.3,
    pulseTrigger: 3,
  },
} as const;

/**
 * Bazı türler tek değil grup hâlinde doğar: paket bir sıçan yerine bir-iki sıçan
 * getirir (sürü üyeleri oda tavanına sayılır). [en az, en çok].
 */
export const MONSTER_GROUP_SIZE: Partial<Record<MonsterType, readonly [number, number]>> = {
  rat: [1, 2],
  grave_hound: [2, 2],
};

/**
 * Korkaklar: canı bu oranın altına inince yakın oyuncudan kaçar (yön bulma
 * akış alanında mesafeyi artıran yöne). Kaçış bütçesi sınırlı
 * (`FLEE_TUNING.budgetTicks`, ömür boyu): köşeye sıkışan ya da bütçesi biten
 * korkak döner ve dövüşür. Elitler ve şampiyonlar kaçmaz. Goblin'in kendi
 * geri çekilmesi var (MonsterAI), burada değil.
 */
export const MONSTER_FLEE_HP: Partial<Record<MonsterType, number>> = {
  bone_mage: 0.3,
  cultist: 0.3,
  dark_nun: 0.3,
  deep_ranger: 0.25,
  fire_imp: 0.25,
  evoker: 0.25,
  rat: 0.2,
};

/**
 * [spacing-dance] Bekleme süresi dolarken yakın dövüşçü kahramana yapışıp durmaz: menzilinin biraz dışında,
 * kahramanın çevresinde yan yan döner, bekleme bitmeden yeniden yaklaşır (10 Ara 2026, sahibi: "puanları 10 yapalım" —
 * düşmanlar dövüşte kıpırtısız duruyordu). Yalnız listedeki türler; sürü (fare, yarasa) zaten dağınık saldırır.
 */
export const SPACING_MONSTERS: ReadonlySet<MonsterType> = new Set<MonsterType>([
  'skeleton', 'goblin', 'spider', 'wraith', 'dark_knight', 'chaos_spawn',
]);
/** [idle-life] Unaware monsters rest, look around and stroll near their post
 *  instead of drifting in a straight line forever. Fractions of a wander segment. */
export const IDLE_TUNING = {
  /** Beyond this many tiles from its spawn a stroll leans back home. */
  homeRadius: 2.5,
  /** Share of each segment spent standing still: restMin..restMin+restSpan. */
  restMin: 0.35,
  restSpan: 0.35,
  /** Sentries mostly hold their post: patrolRestMin..+patrolRestSpan stands. */
  patrolRestMin: 0.55,
  patrolRestSpan: 0.3,
  /** Sentry stroll speed, share of the type's speed. */
  patrolSpeed: 0.25,
} as const;

export const SPACING_TUNING = {
  /** Dans bandının dışı = saldırı menzili + bu (karo): kılıcın erişiminde kalır; içi menzilin %85'i. */
  gap: 0.3,
  /** Yan adım hızı, türün hızına oranla. */
  speedMult: 0.85,
  /** Tick başına dönüş açısı (radyan). */
  strafeRad: 0.12,
  /** Yaklaşmaya bu kadar tick erken başlar (geç kalıp vuruş kaçırmasın). */
  returnLead: 4,
  /** Dans yalnız hedef bu kadar yakınken (menzil + karo). */
  engageRange: 2.2,
  /** Sürüde kendi kuşatma yuvasının iki yanına en çok bu kadar salınır (radyan; yuva aralığının %30'u). */
  packSway: 0.45,
  /** Yön en çok bu kadar tickte bir kendiliğinden döner. */
  flipTicks: 50,
} as const;

export const FLEE_TUNING = {
  /** Kaçışı tetikleyen oyuncu uzaklığı (karo). */
  triggerRange: 3.5,
  /** Bir canavarın ömrü boyunca kaçabileceği toplam süre (tick). */
  budgetTicks: 60,
  speedMult: 1.05,
} as const;

/**
 * Canavarın paketteki rolü. Oda doldurulurken `composePack` buna bakar: bir
 * odada en çok bir destek (kalabalık odada iki) olur ve destek ya da menzilli
 * varsa önlerinde duracak en az bir ön saf bulunur.
 */
export type MonsterRole = 'front' | 'ranged' | 'support' | 'swarm';

export const MONSTER_ROLE: Record<MonsterType, MonsterRole> = {
  skeleton: 'front', slime: 'front', bat: 'swarm', goblin: 'front', rat: 'swarm', spider: 'front',
  wraith: 'front', mushroom: 'front', gargoyle: 'ranged', dark_knight: 'front', phantom: 'ranged',
  lava_slime: 'front', bomber: 'swarm', bone_mage: 'support', shield_bearer: 'front',
  frost_spirit: 'ranged', fire_imp: 'ranged',
  plague_zombie: 'front', ghoul: 'swarm', cursed_skull: 'support', mimic: 'front', minotaur: 'front',
  deep_ranger: 'ranged', naga: 'ranged', cultist: 'support', evoker: 'ranged', void_leech: 'support',
  chaos_spawn: 'front', chaos_mite: 'swarm',
  grave_hound: 'swarm', dark_nun: 'support', chain_jailer: 'front', goblin_bombardier: 'ranged',
  deep_spawner: 'support', rift_assassin: 'front', crystal_golem: 'front', heresiarch: 'ranged',
  ember_elemental: 'front', star_wisp: 'ranged', throne_guard: 'front',
  boss_goblin_king: 'front', boss_hag: 'ranged', boss_spriggan: 'front', boss_cinder_dragon: 'front',
  boss_forge_guardian: 'front', boss_spider_queen: 'front', boss_stone_warden: 'front',
  boss_flame_knight: 'front', boss_demon: 'front',
};

/** Havuzda yer almayan, yalnızca başka bir şeyden doğan tipler. */
export const SUMMON_ONLY_MONSTERS: ReadonlySet<MonsterType> = new Set<MonsterType>(['chaos_mite', 'mimic']);

/** Menzilli canavarın attığı mermi tipi (ProjectileState.type). */
export const MONSTER_PROJECTILES: Partial<Record<MonsterType, 'stone_shard' | 'spirit_bolt' | 'bone_bolt' | 'frost_bolt' | 'ember_bolt' | 'sniper_bolt'>> = {
  gargoyle: 'stone_shard',
  phantom: 'spirit_bolt',
  bone_mage: 'bone_bolt',
  frost_spirit: 'frost_bolt',
  fire_imp: 'ember_bolt',
  cursed_skull: 'spirit_bolt',
  deep_ranger: 'sniper_bolt',
  cultist: 'spirit_bolt',
  evoker: 'ember_bolt',
  boss_hag: 'spirit_bolt',
  dark_nun: 'spirit_bolt',
  heresiarch: 'ember_bolt',
  star_wisp: 'spirit_bolt',
};

/** Boss olmayan tüm canavar tipleri — havuz ve içerik denetimleri için. */
export function isBossMonster(type: MonsterType): boolean {
  return type.startsWith('boss_');
}

// --- Kat bazlı canavar havuzları ---
// Sunucu oda doldururken buradan ağırlıklı seçer. shared/'da durur ki içerik
// denetimi (scripts/content-check.ts) her canavarın gerçekten bir katta çıktığını
// doğrulayabilsin. Her perdenin kimliği var: Yüzey'de mahzen ölüleri (iskelet,
// hortlak, gulyabani, hayalet), Derinlikler'de mağara yaratıkları (örümcek,
// naga, minotor, mantar, nişancı), Ateşin Kalbi'nde iblisler ve elementaller.
// Her kat en çok bir-iki yeni davranış tanıtır; 1. kat öğretici kalır.
export type WeightedMonster = { type: MonsterType; weight: number };

export const MONSTER_POOL_BY_FLOOR: Record<number, WeightedMonster[]> = {
  // Yüzey — mahzen ölüleri. 1. kat öğretici: yalnız üç basit tip.
  1: [
    { type: 'rat', weight: 3 },
    { type: 'slime', weight: 3 },
    { type: 'bat', weight: 2 },
  ],
  // 2: ilk iki "soru": kaç (fitil) ve yana çekil (kurt sürüsünün atılışı).
  2: [
    { type: 'skeleton', weight: 3 },
    { type: 'spider', weight: 2 },
    { type: 'rat', weight: 2 },
    { type: 'slime', weight: 1 },
    { type: 'bat', weight: 1 },
    { type: 'bomber', weight: 1 },
    { type: 'plague_zombie', weight: 1 },
    { type: 'grave_hound', weight: 1 },
  ],
  // 3: arka saf gelir — topçu ve rahibe; önce kimi indireceğini seçmek.
  3: [
    { type: 'skeleton', weight: 3 },
    { type: 'goblin', weight: 2 },
    { type: 'wraith', weight: 1 },
    { type: 'mushroom', weight: 1 },
    { type: 'bomber', weight: 1 },
    { type: 'bone_mage', weight: 1 },
    { type: 'plague_zombie', weight: 2 },
    { type: 'ghoul', weight: 1 },
    { type: 'grave_hound', weight: 1 },
    { type: 'goblin_bombardier', weight: 2 },
    { type: 'dark_nun', weight: 1 },
  ],
  // 4: Terk Edilmiş Pazar — yağmacılar ve tezgâh bekçileri: ilk kalkan duvarı ve zincir; 3. katın arka safı seyrelir.
  4: [
    { type: 'skeleton', weight: 2 },
    { type: 'goblin', weight: 2 },
    { type: 'wraith', weight: 2 },
    { type: 'bomber', weight: 1 },
    { type: 'bone_mage', weight: 1 },
    { type: 'plague_zombie', weight: 2 },
    { type: 'ghoul', weight: 2 },
    { type: 'cursed_skull', weight: 2 },
    { type: 'grave_hound', weight: 2 },
    { type: 'goblin_bombardier', weight: 1 },
    { type: 'dark_nun', weight: 2 },
    { type: 'shield_bearer', weight: 1 },
  ],
  // Derinlikler — mağara yaratıkları, devler, gölgeler. Yer artık bir silah.
  5: [
    { type: 'spider', weight: 3 },
    { type: 'goblin', weight: 1 },
    { type: 'mushroom', weight: 2 },
    { type: 'bat', weight: 1 },
    { type: 'shield_bearer', weight: 1 },
    { type: 'naga', weight: 2 },
    { type: 'minotaur', weight: 1 },
    { type: 'ghoul', weight: 1 },
    { type: 'chain_jailer', weight: 2 },
    { type: 'goblin_bombardier', weight: 1 },
    { type: 'deep_spawner', weight: 2 },
    { type: 'dark_nun', weight: 1 },
  ],
  6: [
    { type: 'gargoyle', weight: 2 },
    { type: 'wraith', weight: 1 },
    { type: 'mushroom', weight: 1 },
    { type: 'spider', weight: 1 },
    { type: 'shield_bearer', weight: 2 },
    { type: 'frost_spirit', weight: 2 },
    { type: 'naga', weight: 2 },
    { type: 'minotaur', weight: 2 },
    { type: 'deep_ranger', weight: 1 },
    { type: 'cursed_skull', weight: 1 },
    { type: 'deep_spawner', weight: 2 },
    { type: 'crystal_golem', weight: 1 },
    { type: 'rift_assassin', weight: 1 },
    { type: 'chain_jailer', weight: 1 },
  ],
  7: [
    { type: 'gargoyle', weight: 2 },
    { type: 'dark_knight', weight: 2 },
    { type: 'phantom', weight: 1 },
    { type: 'shield_bearer', weight: 1 },
    { type: 'frost_spirit', weight: 2 },
    { type: 'minotaur', weight: 2 },
    { type: 'deep_ranger', weight: 2 },
    { type: 'naga', weight: 1 },
    { type: 'cultist', weight: 1 },
    { type: 'crystal_golem', weight: 2 },
    { type: 'rift_assassin', weight: 2 },
    { type: 'deep_spawner', weight: 1 },
  ],
  // Ateşin Kalbi — iblisler, elementaller, Karanmir'in müritleri.
  8: [
    { type: 'dark_knight', weight: 2 },
    { type: 'phantom', weight: 1 },
    { type: 'lava_slime', weight: 2 },
    { type: 'fire_imp', weight: 2 },
    { type: 'shield_bearer', weight: 1 },
    { type: 'evoker', weight: 2 },
    { type: 'chaos_spawn', weight: 2 },
    { type: 'cultist', weight: 1 },
    { type: 'deep_ranger', weight: 1 },
    { type: 'ember_elemental', weight: 2 },
    { type: 'heresiarch', weight: 1 },
    { type: 'rift_assassin', weight: 1 },
    { type: 'crystal_golem', weight: 1 },
    { type: 'chain_jailer', weight: 1 },
  ],
  // 9: Ruhlar Tapınağı — ateşin yerini ruhlar alır: hayaletler, lanetli kafalar, boşluk sülükleri; lav yaratıkları seyrek.
  9: [
    { type: 'dark_knight', weight: 2 },
    { type: 'phantom', weight: 2 },
    { type: 'wraith', weight: 1 },
    { type: 'lava_slime', weight: 2 },
    { type: 'fire_imp', weight: 1 },
    { type: 'evoker', weight: 2 },
    { type: 'chaos_spawn', weight: 2 },
    { type: 'void_leech', weight: 3 },
    { type: 'cultist', weight: 1 },
    { type: 'cursed_skull', weight: 1 },
    { type: 'ember_elemental', weight: 2 },
    { type: 'heresiarch', weight: 3 },
    { type: 'rift_assassin', weight: 1 },
    { type: 'star_wisp', weight: 2 },
  ],
  // 10: Taht Salonu — Karanmir'in muhafız alayı: şövalyeler, kalkan duvarı, devler ve başrahipler; sürü yok, her gövde ağır.
  10: [
    { type: 'dark_knight', weight: 3 },
    { type: 'phantom', weight: 1 },
    { type: 'lava_slime', weight: 1 },
    { type: 'fire_imp', weight: 2 },
    { type: 'evoker', weight: 2 },
    { type: 'void_leech', weight: 2 },
    { type: 'chaos_spawn', weight: 2 },
    { type: 'cultist', weight: 1 },
    { type: 'shield_bearer', weight: 2 },
    { type: 'minotaur', weight: 1 },
    { type: 'ember_elemental', weight: 2 },
    { type: 'heresiarch', weight: 2 },
    { type: 'crystal_golem', weight: 1 },
    { type: 'throne_guard', weight: 3 },
    { type: 'star_wisp', weight: 1 },
  ],
};

/**
 * Derin Zindan (Karanmir'den sonraki beş kat): tema katının havuzu bunun
 * üstüne karılır. Her perdenin en sert "soruları" bir arada; destek ve arka
 * saf sınırı composePack'te aynen geçerli.
 */
export const ABYSS_POOL_EXTRA: WeightedMonster[] = [
  { type: 'minotaur', weight: 2 },
  { type: 'chain_jailer', weight: 2 },
  { type: 'crystal_golem', weight: 2 },
  { type: 'rift_assassin', weight: 2 },
  { type: 'heresiarch', weight: 2 },
  { type: 'goblin_bombardier', weight: 1 },
  { type: 'deep_ranger', weight: 1 },
  { type: 'dark_nun', weight: 1 },
  { type: 'deep_spawner', weight: 1 },
  { type: 'ghoul', weight: 1 },
];

const ABYSS_POOLS: Record<number, WeightedMonster[]> = {};

/**
 * The pool a room draws from: the theme floor's own, plus — in Derin Zindan —
 * `ABYSS_POOL_EXTRA` on top. Built once per theme floor (no per-room allocation).
 */
export function monsterPoolFor(themeFloor: number, abyss = false): WeightedMonster[] {
  const base = MONSTER_POOL_BY_FLOOR[themeFloor] ?? MONSTER_POOL_BY_FLOOR[1];
  if (!abyss) return base;
  let pool = ABYSS_POOLS[themeFloor];
  if (!pool) {
    pool = base.slice();
    for (const extra of ABYSS_POOL_EXTRA) {
      if (!pool.some((w) => w.type === extra.type)) pool.push(extra);
    }
    ABYSS_POOLS[themeFloor] = pool;
  }
  return pool;
}

/**
 * Bir oda için `count` canavarlık paket seçer. Ağırlıklı çekiliş, iki kuralla:
 * destek sayısı sınırlıdır (bir; altı ve üstü kalabalıkta iki) ve destek ya da
 * menzilli varsa en az bir ön saf bulunur. Böylece "üç büyücü, sıfır kalkan"
 * gibi oynaması tatsız odalar çıkmaz; ön saf + menzilli + destek üçlüsü çıkar.
 */
export function composePack(pool: WeightedMonster[], count: number, rand: () => number = Math.random): MonsterType[] {
  const roll = (filter?: (t: MonsterType) => boolean): MonsterType | null => {
    const src = filter ? pool.filter((e) => filter(e.type)) : pool;
    const sum = src.reduce((acc, e) => acc + e.weight, 0);
    if (src.length === 0 || sum <= 0) return null;
    let r = rand() * sum;
    for (const e of src) {
      r -= e.weight;
      if (r <= 0) return e.type;
    }
    return src[src.length - 1].type;
  };
  const maxSupport = count >= 6 ? 2 : 1;
  // Arka saf (menzilli + destek) paketin yarısını geçmez: dört topçu ve sıfır
  // ön saf bir oda değil, bir atış poligonu.
  const maxBack = Math.max(1, Math.ceil(count / 2));
  const isBack = (t: MonsterType): boolean => MONSTER_ROLE[t] === 'ranged' || MONSTER_ROLE[t] === 'support';
  const out: MonsterType[] = [];
  let support = 0;
  let back = 0;
  for (let i = 0; i < count; i++) {
    let type = roll() ?? pool[0].type;
    if (MONSTER_ROLE[type] === 'support' && (support >= maxSupport || count < 3)) {
      type = roll((t) => MONSTER_ROLE[t] !== 'support') ?? type;
    }
    if (isBack(type) && back >= maxBack) type = roll((t) => !isBack(t)) ?? type;
    // Aynı "soru" bir odada en çok iki kez sorulur (sürüler hariç). Yerine
    // sürü gelmez: sürü grup hâlinde doğar, paketi şişirir (1. kat yalnız
    // balçıkla ön saf kurar; başka seçenek yoksa tekrar kalır).
    const picked = type;
    if (MONSTER_ROLE[picked] !== 'swarm' && out.filter((t) => t === picked).length >= 2) {
      type = roll((t) => t !== picked && MONSTER_ROLE[t] !== 'swarm' && out.filter((o) => o === t).length < 2
        && (!isBack(t) || back < maxBack)
        && (MONSTER_ROLE[t] !== 'support' || support < maxSupport)) ?? picked;
    }
    if (MONSTER_ROLE[type] === 'support') support++;
    if (isBack(type)) back++;
    out.push(type);
  }
  const needsFront = out.some((t) => isBack(t));
  if (needsFront && out.length >= 2 && !out.some((t) => MONSTER_ROLE[t] === 'front')) {
    const front = roll((t) => MONSTER_ROLE[t] === 'front' && out.filter((o) => o === t).length < 2);
    if (front) {
      const idx = out.findIndex((t) => MONSTER_ROLE[t] !== 'support');
      out[idx >= 0 ? idx : 0] = front;
    }
  }
  return out;
}

/** İlk göründüğü kat; hiçbir havuzda yoksa 0 (boss'lar ve çağrılanlar). */
export function firstSpawnFloor(type: MonsterType): number {
  for (let floor = 1; floor <= 10; floor++) {
    const pool = MONSTER_POOL_BY_FLOOR[floor];
    if (pool && pool.some((e) => e.type === type)) return floor;
  }
  return 0;
}

/**
 * Elit, hazine bekçisi ya da şampiyon olabilecek tipler. Fitilci hariç: iki
 * buçuk kat canlı, patlayınca ölen bir elit ne okunur ne adil.
 */
const NEVER_ELITE: ReadonlySet<MonsterType> = new Set<MonsterType>([
  // Destekler ve doğanlar: iki buçuk kat canlı bir totem ya da kırıntı okunmuyor.
  'bomber', 'cursed_skull', 'cultist', 'chaos_mite', 'mimic',
  // Sürü ve doğuran: iki buçuk kat canlı bir kurt yavrusu ya da yuva da öyle.
  'grave_hound', 'deep_spawner',
]);
export function canBeElite(type: MonsterType): boolean {
  return !NEVER_ELITE.has(type) && !isBossMonster(type);
}

/** Şampiyon için en az bu taban cana sahip tipler seçilir. */
export const CHAMPION_MIN_BASE_HP = 60;

// --- Canavar aileleri ---
// Mücadeleler ("25 Ölümsüz öldür") ve sefer özeti bu gruplarla sayar. Her normal
// canavar tam bir aileye girer; bosslar aile dışıdır (`check:challenges` denetler).
export type MonsterFamily = 'undead' | 'beast' | 'ooze' | 'guardian' | 'ember';

export const MONSTER_FAMILIES: Record<MonsterFamily, { name: string; members: readonly MonsterType[] }> = {
  undead: { name: 'Ölümsüz', members: ['skeleton', 'wraith', 'phantom', 'bone_mage', 'plague_zombie', 'ghoul', 'cursed_skull', 'cultist', 'dark_nun'] },
  beast: { name: 'Yaratık', members: ['rat', 'bat', 'spider', 'goblin', 'minotaur', 'naga', 'mimic', 'grave_hound', 'goblin_bombardier'] },
  ooze: { name: 'Balçık', members: ['slime', 'lava_slime', 'mushroom', 'void_leech', 'chaos_spawn', 'chaos_mite', 'deep_spawner', 'star_wisp'] },
  guardian: { name: 'Muhafız', members: ['gargoyle', 'dark_knight', 'shield_bearer', 'deep_ranger', 'chain_jailer', 'crystal_golem', 'rift_assassin', 'throne_guard'] },
  ember: { name: 'Kor Soyu', members: ['bomber', 'fire_imp', 'frost_spirit', 'evoker', 'heresiarch', 'ember_elemental'] },
};

export const MONSTER_FAMILY_ORDER: readonly MonsterFamily[] = ['undead', 'beast', 'ooze', 'guardian', 'ember'];

export function familyOf(type: MonsterType): MonsterFamily | null {
  for (const id of MONSTER_FAMILY_ORDER) {
    if (MONSTER_FAMILIES[id].members.includes(type)) return id;
  }
  return null;
}

/** Beş boss, hikâyedeki sırasıyla. */
export const BOSS_TYPES: readonly MonsterType[] = [
  'boss_forge_guardian', 'boss_spider_queen', 'boss_stone_warden', 'boss_flame_knight', 'boss_demon',
];
