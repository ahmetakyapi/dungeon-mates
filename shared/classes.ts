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
  'warrior', 'mage', 'archer', 'healer', 'rogue', 'alchemist',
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
    maxHp: 70,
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
    maxHp: 90,
    maxMana: 50,
    attack: 12,
    defense: 5,
    speed: 2.8,
    attackRange: 6,
    attackCooldown: 400,
    color: '#10b981',
    label: 'Okçu',
    emoji: '🏹',
  },
  healer: {
    maxHp: 85,
    maxMana: 80,
    attack: 10,
    defense: 6,
    speed: 2.2,
    attackRange: 4,
    attackCooldown: 600,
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
    speed: 3.0,
    attackRange: 1.4,
    attackCooldown: 300,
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
    attackCooldown: 700,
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

// --- Yetenek Cooldown Süreleri (tick cinsinden) ---
export const ABILITY_MAX_COOLDOWNS: Record<PlayerClass, number> = {
  warrior: 240,
  mage: 300,
  archer: 200,
  healer: 360,
  rogue: 140,
  alchemist: 260,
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
  ultimate: ClassSkillInfo;
}> = {
  warrior: {
    tagline: 'Öne geçer, darbeyi kalkanına alır, takımı arkasında tutar.',
    attack: 'Kılıç darbesi: yakın menzil, güçlü itme',
    ability: { name: 'Kalkan Duvarı', short: 'Kalkan', icon: '🛡', description: '4 saniye boyunca hasarı %70 azaltır ve yakındaki düşmanları üstüne çeker.' },
    ultimate: { name: 'Öfke Hücumu', short: 'Hücum', icon: '⚔', description: 'Öne doğru art arda beş kılıç darbesi savurur.' },
  },
  mage: {
    tagline: 'Uzaktan patlatır; kalabalığı tek büyüyle eritir.',
    attack: 'Ateş topu: çarptığı yerde patlar, mana harcar',
    ability: { name: 'Buz Fırtınası', short: 'Buz', icon: '❄', description: 'Çevredeki tüm düşmanlara hasar verir ve onları 3 saniye yavaşlatır.' },
    ultimate: { name: 'Arkan Nova', short: 'Nova', icon: '✴', description: 'Geniş bir alanda ateş, buz ve zehri aynı anda patlatır.' },
  },
  archer: {
    tagline: 'En uzun menzil; mesafeyi korur, kritik yığar.',
    attack: 'Ok: hızlı ve uzun menzilli',
    ability: { name: 'Ok Yağmuru', short: 'Oklar', icon: '🏹', description: 'Yelpaze şeklinde beş ok fırlatır.' },
    ultimate: { name: 'Delici Salvo', short: 'Salvo', icon: '➶', description: 'Düşmanların içinden geçen sekiz okluk geniş bir yaylım atar.' },
  },
  healer: {
    tagline: 'Takımı ayakta tutar; zor anda herkesi kurtarır.',
    attack: 'Kutsal ok: orta menzil, mana harcar',
    ability: { name: 'Şifa Dalgası', short: 'Şifa', icon: '💚', description: 'Yakındaki tüm takım arkadaşlarını iyileştirir.' },
    ultimate: { name: 'İlahi Müdahale', short: 'Müdahale', icon: '✚', description: 'Tüm takımı iyileştirir ve 3 saniye dokunulmaz kılar.' },
  },
  rogue: {
    tagline: 'Açık veren düşmanın dibinde biter, vurur ve kaybolur.',
    attack: 'Çift hançer: çok hızlı. Hazırlanan, toparlanan ya da sersemlemiş düşmana %40 fazla hasar (Fırsat Vuruşu)',
    ability: { name: 'Gölge Adımı', short: 'Gölge', icon: '🌑', description: 'Nişan yönünde atılır, içinden geçtiği düşmanları biçer; atılırken hasar almaz.' },
    ultimate: { name: 'Bıçak Fırtınası', short: 'Fırtına', icon: '🗡', description: 'Her yöne, düşmanları delip geçen on iki bıçak savurur.' },
  },
  alchemist: {
    tagline: 'Zemini silaha çevirir; düşman onun seçtiği yerde savaşır.',
    attack: 'Asit şişesi: düştüğü yerde küçük bir alana sıçrar ve zehirler',
    ability: { name: 'Asit Havuzu', short: 'Asit', icon: '🧪', description: 'Yere 5 saniye kalan bir asit havuzu bırakır; içindeki düşmanlar hasar alır ve yavaşlar.' },
    ultimate: { name: 'Büyük Karışım', short: 'Karışım', icon: '⚗', description: 'Kısa bir fitilden sonra patlayan dev bir şişe atar: düşmanlara ağır hasar verir, alandaki takım arkadaşlarını iyileştirir ve hızlandırır.' },
  },
} as const;
