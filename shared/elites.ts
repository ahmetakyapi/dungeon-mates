// ==========================================
// Dungeon Mates — Elite Affixes
//
// Elites were a flat 2.5x HP / 1.5x attack stat bump — bigger numbers, identical
// behaviour. Affixes make an elite a different fight instead of a longer one.
// ==========================================

export type EliteAffix =
  | '' | 'armored' | 'vampiric' | 'volatile' | 'swift' | 'summoner'
  | 'frost_aura' | 'splitting' | 'shielded'
  | 'molten' | 'blinking' | 'berserk';

export type EliteAffixDef = {
  id: EliteAffix;
  name: string;
  description: string;
  color: string;
  emoji: string;
};

export const ELITE_AFFIXES: Record<Exclude<EliteAffix, ''>, EliteAffixDef> = {
  armored: {
    id: 'armored',
    name: 'Zırhlı',
    description: 'Yüksek savunma — hasarın çoğunu emer',
    color: '#94a3b8',
    emoji: '🛡️',
  },
  vampiric: {
    id: 'vampiric',
    name: 'Vampirik',
    description: 'Verdiği hasarın bir kısmını can olarak geri alır',
    color: '#dc2626',
    emoji: '🩸',
  },
  volatile: {
    id: 'volatile',
    name: 'Kararsız',
    description: 'Öldüğünde patlar — cesedinden uzak dur',
    color: '#f97316',
    emoji: '💥',
  },
  swift: {
    id: 'swift',
    name: 'Tez',
    description: 'Çok daha hızlı hareket eder ve saldırır',
    color: '#22d3ee',
    emoji: '💨',
  },
  summoner: {
    id: 'summoner',
    name: 'Çağırıcı',
    description: 'Savaş sırasında yardım çağırır',
    color: '#a855f7',
    emoji: '🔮',
  },
  frost_aura: {
    id: 'frost_aura',
    name: 'Ayazlı',
    description: 'Yakınındaki herkesi yavaşlatır — halkanın dışında dövüş',
    color: '#7dd3fc',
    emoji: '❄️',
  },
  splitting: {
    id: 'splitting',
    name: 'Bölünen',
    description: 'Öldüğünde iki küçük kopyaya ayrılır',
    color: '#a3e635',
    emoji: '🧬',
  },
  shielded: {
    id: 'shielded',
    name: 'Kalkanlı',
    description: 'Belli aralıklarla kırılması gereken bir kalkan örer',
    color: '#e2e8f0',
    emoji: '🔰',
  },
  molten: {
    id: 'molten',
    name: 'Erimiş',
    description: 'Yürüdüğü yer bir süre yanar — peşinden koşma, önünü kes',
    color: '#fb923c',
    emoji: '🌋',
  },
  blinking: {
    id: 'blinking',
    name: 'Göz Kırpan',
    description: 'Hedefinin yanına ışınlanır; önce yerinde bir halka belirir',
    color: '#c084fc',
    emoji: '🌀',
  },
  berserk: {
    id: 'berserk',
    name: 'Öfkeli',
    description: 'Canı yarıya inince büyür, daha hızlı ve daha sert vurur',
    color: '#ef4444',
    emoji: '😤',
  },
} as const;

export type RealEliteAffix = Exclude<EliteAffix, ''>;

/**
 * Order matters: availability ramps with depth by slicing this list, so the
 * affixes that are easiest to read come first and floor 1 stays simple.
 */
export const ELITE_AFFIX_POOL: readonly RealEliteAffix[] = [
  'armored', 'vampiric', 'volatile', 'berserk', 'swift', 'frost_aura', 'summoner', 'molten', 'shielded',
  'splitting', 'blinking',
];

/** How many entries of ELITE_AFFIX_POOL a floor can roll from. */
export function eliteAffixPoolSize(floor: number): number {
  return floor >= 8 ? ELITE_AFFIX_POOL.length : floor >= 6 ? 9 : floor >= 3 ? 6 : 3;
}

/** Affix availability ramps with depth so floor 1 stays readable. */
export function rollEliteAffix(floor: number, exclude: EliteAffix = ''): RealEliteAffix {
  const size = eliteAffixPoolSize(floor);
  for (let i = 0; i < 8; i++) {
    const pick = ELITE_AFFIX_POOL[Math.floor(Math.random() * size)];
    if (pick !== exclude) return pick;
  }
  return ELITE_AFFIX_POOL[0] === exclude ? ELITE_AFFIX_POOL[1] : ELITE_AFFIX_POOL[0];
}

/** Damage an exploding elite deals on death, and its radius in tiles. */
export const VOLATILE_DEATH_RADIUS = 2.6;
export const VOLATILE_DEATH_DAMAGE_MULT = 1.6;
export const VAMPIRIC_LIFESTEAL = 0.35;
export const SWIFT_SPEED_MULT = 1.55;
export const ARMORED_DEFENSE_MULT = 3.0;
export const SUMMONER_COOLDOWN_TICKS = 140;

// --- Frost aura ---
/** Players inside this radius (tiles) of an Ayazlı elite are slowed. */
export const FROST_AURA_RADIUS = 2.8;
export const FROST_AURA_SLOW_MULT = 0.68;
/** Refreshed every tick while inside; expires this long after stepping out. */
export const FROST_AURA_SLOW_TICKS = 8;

// --- Splitting ---
export const SPLIT_COUNT = 2;
/** Each copy's HP as a fraction of the elite's max HP. */
export const SPLIT_HP_FRACTION = 0.3;

// --- Shielded ---
/** Barrier strength as a fraction of max HP. */
export const SHIELD_BARRIER_FRACTION = 0.22;
/** Ticks after the barrier breaks before it is woven again. */
export const SHIELD_BARRIER_RECHARGE_TICKS = 160;
/** Ticks after spawn/aggro before the first barrier. */
export const SHIELD_BARRIER_FIRST_TICKS = 40;

// --- Molten ---
/** Ticks between burning patches while an Erimiş elite walks. */
export const MOLTEN_TRAIL_INTERVAL = 10;
export const MOLTEN_TRAIL_RADIUS = 0.85;
export const MOLTEN_TRAIL_LINGER_TICKS = 70;
/** Patch damage per 10 ticks, as a fraction of the elite's attack. */
export const MOLTEN_TRAIL_DAMAGE_MULT = 0.15;

// --- Blinking ---
export const BLINK_AFFIX_COOLDOWN_TICKS = 160;
/** The destination ring shows this long before it arrives (and hits). */
export const BLINK_AFFIX_ARM_TICKS = 22;
export const BLINK_AFFIX_RADIUS = 1.4;
export const BLINK_AFFIX_DAMAGE_MULT = 0.9;
export const BLINK_AFFIX_MIN_DIST = 3;

// --- Berserk ---
export const BERSERK_HP_THRESHOLD = 0.5;
export const BERSERK_ATTACK_MULT = 1.3;
export const BERSERK_SPEED_MULT = 1.25;
export const BERSERK_COOLDOWN_MULT = 0.6;
export const BERSERK_SIZE_MULT = 1.15;

// --- Champions (named mini-bosses on floors without a boss) ---
/** A champion is an elite with two affixes and this much extra HP on top. */
export const CHAMPION_HP_MULT = 1.6;
export const CHAMPION_ATTACK_MULT = 1.15;
export const CHAMPION_XP_MULT = 6;
export const CHAMPION_NAMES: readonly string[] = [
  'Gorvak', 'Ilzeth', 'Morgrim', 'Vashka', 'Durnak', 'Selmira', 'Karzul', 'Ombrek', 'Tharuk', 'Yezra',
];
export const CHAMPION_TITLES: Record<RealEliteAffix, string> = {
  armored: 'Demir Derili',
  vampiric: 'Kan İçen',
  volatile: 'Barut Kalpli',
  swift: 'Yeltaban',
  summoner: 'Sürü Çağıran',
  frost_aura: 'Ayaz Nefesli',
  splitting: 'Çift Canlı',
  shielded: 'Kırılmaz',
  molten: 'Kül Ayaklı',
  blinking: 'Gölge Adımlı',
  berserk: 'Kudurmuş',
};

export function championName(affix: RealEliteAffix): string {
  const base = CHAMPION_NAMES[Math.floor(Math.random() * CHAMPION_NAMES.length)];
  return `${CHAMPION_TITLES[affix]} ${base}`;
}
