// ==========================================
// Dungeon Mates — Player Classes
// ==========================================

export type PlayerClass = 'warrior' | 'mage' | 'archer' | 'healer' | 'rogue' | 'alchemist';

/**
 * Every class, in the order pickers and lists show them. The single place a new
 * class is registered for iteration — UI must map over this, never over a
 * hand-written array.
 */
export const CLASS_ORDER: readonly PlayerClass[] = [
  'warrior', 'rogue', 'archer', 'mage', 'alchemist', 'healer',
] as const;

export const isPlayerClass = (value: unknown): value is PlayerClass =>
  typeof value === 'string' && (CLASS_ORDER as readonly string[]).includes(value);

// --- Sınıf İstatistikleri ---
export const CLASS_STATS: Record<PlayerClass, {
  maxHp: number;
  maxMana: number;
  attack: number;
  defense: number;
  speed: number;
  attackRange: number;
  attackCooldown: number;
  color: string;
  label: string;
  emoji: string;
}> = {
  warrior: {
    maxHp: 120,
    maxMana: 30,
    attack: 18,
    defense: 10,
    speed: 2.2,
    attackRange: 1.5,
    attackCooldown: 500,
    color: '#ef4444',
    label: 'Savaşçı',
    emoji: '⚔️',
  },
  mage: {
    maxHp: 80,
    maxMana: 100,
    attack: 20,
    defense: 3,
    speed: 2.0,
    attackRange: 5,
    attackCooldown: 800,
    color: '#8b5cf6',
    label: 'Büyücü',
    emoji: '🔮',
  },
  archer: {
    maxHp: 80,
    maxMana: 50,
    attack: 12,
    defense: 4,
    speed: 2.6,
    attackRange: 6,
    attackCooldown: 400,
    color: '#10b981',
    label: 'Okçu',
    emoji: '🏹',
  },
  healer: {
    maxHp: 85,
    maxMana: 80,
    attack: 16,
    defense: 7,
    speed: 2.2,
    attackRange: 4,
    attackCooldown: 520,
    color: '#f59e0b',
    label: 'Şifacı',
    emoji: '✨',
  },
  // Hızlı ve kırılgan yakın dövüşçü. Tek vuruşu zayıf, saldırı hızı en yüksek;
  // asıl hasarı açık veren düşmana yaptığı Fırsat Vuruşu'ndan gelir.
  rogue: {
    maxHp: 80,
    maxMana: 40,
    attack: 11,
    defense: 4,
    speed: 2.7,
    attackRange: 1.4,
    attackCooldown: 320,
    color: '#22b8cf',
    label: 'Haydut',
    emoji: '🗡️',
  },
  // Orta menzilli şişe atıcı. Her atış küçük bir alana sıçrar; gücü tek hedefte
  // değil, yere bıraktığı asit havuzlarında.
  alchemist: {
    maxHp: 85,
    maxMana: 70,
    attack: 15,
    defense: 5,
    speed: 2.3,
    attackRange: 4.2,
    // 700 → 560 ms (6 Ara 2026): sınıf tablosu büyük örneklemde (eski haritada da) 0.80-0.81'de
    // kalıyordu (bant 0.85); saldırı 15 → 16 yalnız +0.01 getirdi. Şimdi 0.88-0.91.
    attackCooldown: 560,
    color: '#a3e635',
    label: 'Simyacı',
    emoji: '⚗️',
  },
} as const;

// --- Sınıf Rolleri ---
// One wording for the landing's class slabs and the in-game class picker; they
// had drifted apart ("Ön Saf" on the landing, lowercase "tank" in the game).
export const CLASS_ROLES: Record<PlayerClass, string> = {
  warrior: 'Ön Saf',
  mage: 'Alan Hasarı',
  archer: 'Menzil',
  healer: 'Destek',
  rogue: 'Suikast',
  alchemist: 'Alan Kontrolü',
} as const;

/**
 * How the class plays, in plain words a newcomer reads at once (owner: "bilmeyen de anlasın"), under its role.
 * Sets apart classes whose roles read alike (Büyücü vs Simyacı).
 */
export const CLASS_PLAYSTYLE: Record<PlayerClass, string> = {
  warrior: 'Tank',
  mage: 'Alan Patlaması',
  archer: 'Sürekli Hasar',
  healer: 'İyileştirme',
  rogue: 'Anlık Hasar',
  alchemist: 'Zehir ve Buz',
} as const;

// --- Yetenek Cooldown Süreleri (tick cinsinden) ---
export const ABILITY_MAX_COOLDOWNS: Record<PlayerClass, number> = {
  warrior: 240,
  mage: 300,
  archer: 200,
  healer: 300,
  rogue: 140,
  alchemist: 260,
} as const;

// --- İkinci Yetenek (sağ tık / C) ---
// Bekleme süresi tick, mana maliyeti yetenek indirimi (manaCostReduction) öncesi.
// Sunucu (Player.useSecondary) ve HUD aynı tabloyu okur.
export const SECONDARY_MAX_COOLDOWNS: Record<PlayerClass, number> = {
  warrior: 200,
  mage: 160,
  archer: 180,
  healer: 200,
  rogue: 280,
  alchemist: 180,
} as const;

/** E yeteneğinin mana bedeli (yetenek indirimi öncesi; sunucu düşer, HUD "Mana Yok" için okur). */
export const ABILITY_MANA_COSTS: Record<PlayerClass, number> = {
  warrior: 15,
  mage: 35,
  archer: 20,
  healer: 30,
  rogue: 12,
  alchemist: 22,
} as const;

export const SECONDARY_MANA_COSTS: Record<PlayerClass, number> = {
  warrior: 10,
  mage: 20,
  archer: 15,
  healer: 25,
  rogue: 14,
  alchemist: 18,
} as const;

/** İkinci yeteneklerin sayıları — sunucu mantığı ve denetim betiği buradan okur. */
export const SECONDARY_TUNING = {
  /** Yer Sarsıntısı */
  quake: { leap: 2.5, radius: 2.2, damageMult: 1.3, stunTicks: 24, threat: 180 },
  /** Işınlanma */
  blink: { distance: 4.5, emberRadius: 1.6, emberTicks: 60, emberDamageMult: 0.45, iframeTicks: 5 },
  /** Tuzak */
  snare: { triggerRadius: 1.0, radius: 1.8, armTicks: 10, lifeTicks: 300, rootTicks: 40, damageMult: 1.2 },
  /** Kutsal Kalkan */
  ward: { range: 8, base: 25, attackMult: 1.5, ticks: 100 },
  /** Sis Bombası */
  smoke: { radius: 2.4, ticks: 80, ambushTicks: 120 },
  /** Buz Şişesi */
  frost: { range: 5, fallback: 3, radius: 2.0, damageMult: 0.9, ticks: 50, chillTicks: 40 },
} as const;

// --- Sınıf Pasifleri ---
/**
 * Manalı temel saldırı (Büyücü ateş topu, Şifacı kutsal ok, Simyacı şişe)
 * isabet edince bedelinin bu kadarını geri verir; ıska geçen bedeli yakar.
 * Eskiden takımda mana yenilenmesi saniyede 0,6 iken ateş topu 12 mana
 * tutuyordu: boss dövüşünde (öldürme yok, mana yok) büyücü dövüşün %90'ında
 * seyirciydi (check:bossfight). Şimdi nişan alan büyücü ateş eder, ıskalayan
 * manasını tüketir.
 */
export const BASIC_MANA_REFUND = 1;
/** Bir temel saldırının mana bedeli (sunucu düşer; istemci manasız savuruşu tahmin etmez). */
export const BASIC_ATTACK_MANA: Record<PlayerClass, number> = {
  warrior: 0, archer: 0, rogue: 0, mage: 12, healer: 8, alchemist: 3,
};

export const PASSIVE_TUNING = {
  /** Savaşçı — Sarsılmaz Saf */
  warrior: { soloReduction: 0.1, allyReduction: 0.2, allyRadius: 3, threatMult: 2 },
  /** Büyücü — Arkan Birikimi */
  mage: { every: 4, damageMult: 1.5, aoeMult: 1.6 },
  /** Okçu — Uzak Nişan */
  archer: { minDist: 2, maxDist: 6, maxBonus: 0.3 },
  /**
   * Şifacı — Şifalı Dokunuş. `soloDamageMult`: tek başına (botsuz solo) şifa verecek
   * takım arkadaşı yok; kutsal ok bu kadar sert vurur, yoksa boss dövüşü öteki
   * sınıfların iki katı sürüyordu (check:bossfight tek kişi taraması). `bossSelfMult`: boss'a
   * değen ok Şifacı'nın kendisini bu payla iyileştirir (takım arkadaşını tam) — yerinde durup
   * her çemberi yiyen Şifacı kendi okuyla dövüşü taşıyordu.
   */
  healer: { radius: 6, base: 3, attackMult: 0.25, soloDamageMult: 2.2, bossSelfMult: 0.35 },
  /** Haydut — Fırsat Vuruşu */
  rogue: { mult: 1.4 },
  /** Simyacı — Damıtma Artığı */
  alchemist: { radius: 2.5, healBase: 6, healAttackMult: 0.3, mana: 5 },
} as const;

// --- Sınıf Yetenekleri (tek kaynak) ---
// Sınıf seçimi, HUD, eğitim ve açılış sayfası yetenek adını ve açıklamasını
// buradan okur; bileşenlere elle yazılmaz.
export type ClassSkillInfo = {
  /** Tam ad — "Gölge Adımı". */
  name: string;
  /** HUD düğmesine sığan kısa etiket. */
  short: string;
  icon: string;
  description: string;
};

export const CLASS_SKILLS: Record<PlayerClass, {
  /** Tek cümlelik oynanış özeti. */
  tagline: string;
  /** Temel saldırı ve varsa pasif özellik. */
  attack: string;
  ability: ClassSkillInfo;
  /** İkinci yetenek — sağ tık / C. */
  secondary: ClassSkillInfo;
  ultimate: ClassSkillInfo;
  /** Her zaman açık sınıf özelliği. */
  passive: { name: string; icon: string; description: string };
}> = {
  warrior: {
    tagline: 'Öne geçer, darbeyi kalkanına alır, takımı arkasında tutar.',
    attack: 'Kılıç darbesi: yakın menzil, güçlü itme',
    ability: { name: 'Kalkan Duvarı', short: 'Kalkan', icon: '🛡', description: '4 sn hasarı %70 azaltır, düşmanları üstüne çeker. Darbeden hemen önce kaldırırsan savuşturur.' },
    secondary: { name: 'Yer Sarsıntısı', short: 'Sarsıntı', icon: '💥', description: 'Öne sıçrayıp yere çakılır: çevreyi 1,2 sn sersemletir ve üstüne çeker.' },
    ultimate: { name: 'Öfke Hücumu', short: 'Hücum', icon: '⚔', description: 'Öne art arda beş kılıç darbesi savurur.' },
    passive: { name: 'Sarsılmaz Saf', icon: '🧱', description: 'Hep %10 az hasar alır, yanında dost varsa %20. Düşmanlar önce onu hedefler.' },
  },
  mage: {
    tagline: 'Uzaktan patlatır; kalabalığı tek büyüyle eritir.',
    attack: 'Ateş topu: çarptığı yerde patlar, mana harcar',
    ability: { name: 'Buz Fırtınası', short: 'Buz', icon: '❄', description: 'Çevreye hasar verir, düşmanları 3 sn yavaşlatır.' },
    secondary: { name: 'Işınlanma', short: 'Işınlan', icon: '🌀', description: 'Nişan yönüne 4,5 kare ışınlanır, ardında 3 sn yanan alev bırakır.' },
    ultimate: { name: 'Arkan Nova', short: 'Nova', icon: '✴', description: 'Geniş alanda ateş, buz ve zehri birlikte patlatır.' },
    passive: { name: 'Arkan Birikimi', icon: '🔥', description: 'Her 4. ateş topu %50 sert vurur ve çok daha geniş patlar.' },
  },
  archer: {
    tagline: 'En uzun menzil; mesafeyi korur, kritik yığar.',
    attack: 'Ok: hızlı ve uzun menzilli',
    ability: { name: 'Ok Yağmuru', short: 'Oklar', icon: '🏹', description: 'Yelpaze hâlinde beş ok fırlatır.' },
    secondary: { name: 'Tuzak', short: 'Tuzak', icon: '🕸', description: 'Yere tuzak kurar: basan düşmanlar 2 sn çakılır ve zehirlenir. Üstüne ateş Patlama yapar.' },
    ultimate: { name: 'Delici Salvo', short: 'Salvo', icon: '➶', description: 'Düşmanları delip geçen sekiz okluk yaylım atar.' },
    passive: { name: 'Uzak Nişan', icon: '🎯', description: 'Hedef uzaklaştıkça ok sertleşir: 6 karede %30 fazla hasar.' },
  },
  healer: {
    tagline: 'Takımı ayakta tutar; zor anda herkesi kurtarır.',
    attack: 'Kutsal ok: orta menzil, mana harcar',
    ability: { name: 'Şifa Dalgası', short: 'Şifa', icon: '💚', description: 'Yakındaki bütün dostları iyileştirir.' },
    secondary: { name: 'Kutsal Kalkan', short: 'Kalkan', icon: '🔰', description: 'Canı en az dostu (yoksa seni) 5 sn hasar emen kalkanla sarar.' },
    ultimate: { name: 'İlahi Müdahale', short: 'Müdahale', icon: '✚', description: 'Bütün takımı iyileştirir, 3 sn dokunulmaz kılar.' },
    passive: { name: 'Şifalı Dokunuş', icon: '💛', description: 'İsabet eden ok canı en az dostu biraz iyileştirir. Yalnız oynarken oklar iki kattan sert.' },
  },
  rogue: {
    tagline: 'Açık veren düşmanın dibinde biter, vurur ve kaybolur.',
    attack: 'Çift hançer: çok hızlı, kısa menzilli',
    ability: { name: 'Gölge Adımı', short: 'Gölge', icon: '🌑', description: 'Nişan yönüne atılır, geçtiği düşmanları biçer; atılırken hasar almaz.' },
    secondary: { name: 'Sis Bombası', short: 'Sis', icon: '🌫', description: '4 sn sis bırakır: içindeki düşmanlar ıskalar. Sonraki vuruşun kesin kritik.' },
    ultimate: { name: 'Bıçak Fırtınası', short: 'Fırtına', icon: '🗡', description: 'Her yöne, delip geçen on iki bıçak savurur.' },
    passive: { name: 'Fırsat Vuruşu', icon: '👁', description: 'Saldıran, toparlanan ya da sersemlemiş düşmana %40 fazla hasar.' },
  },
  alchemist: {
    tagline: 'Zemini silaha çevirir; düşman onun seçtiği yerde savaşır.',
    attack: 'Asit şişesi: düştüğü yerde küçük bir alana sıçrar ve zehirler',
    ability: { name: 'Asit Havuzu', short: 'Asit', icon: '🧪', description: 'Yere 5 sn asit havuzu bırakır: içindekiler hasar alır ve yavaşlar.' },
    secondary: { name: 'Buz Şişesi', short: 'Buz', icon: '🥶', description: 'Nişana donduran şişe atar: düşmanlar üşür, zemin 2,5 sn buz tutar. Üşüyene fiziksel vuruş Kırılma yapar.' },
    ultimate: { name: 'Büyük Karışım', short: 'Karışım', icon: '⚗', description: 'Fitilli dev şişe: düşmanlara ağır hasar, alandaki dostlara şifa ve hız.' },
    passive: { name: 'Damıtma Artığı', icon: '💧', description: 'Alanlarında ölen düşman buhar salar: yakın dostlara can ve mana.' },
  },
} as const;
