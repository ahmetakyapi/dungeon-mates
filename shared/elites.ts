// ==========================================
// Dungeon Mates — Elite Affixes
//
// Elites were a flat 2.5x HP / 1.5x attack stat bump — bigger numbers, identical
// behaviour. Affixes make an elite a different fight instead of a longer one.
// ==========================================

export type EliteAffix =
  | '' | 'armored' | 'vampiric' | 'volatile' | 'swift' | 'summoner'
  | 'frost_aura' | 'splitting' | 'shielded';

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
} as const;

export type RealEliteAffix = Exclude<EliteAffix, ''>;

/**
 * Order matters: availability ramps with depth by slicing this list, so the
 * affixes that are easiest to read come first and floor 1 stays simple.
 */
export const ELITE_AFFIX_POOL: readonly RealEliteAffix[] = [
  'armored', 'vampiric', 'volatile', 'swift', 'frost_aura', 'summoner', 'shielded', 'splitting',
];

/** How many entries of ELITE_AFFIX_POOL a floor can roll from. */
export function eliteAffixPoolSize(floor: number): number {
  return floor >= 6 ? ELITE_AFFIX_POOL.length : floor >= 3 ? 5 : 3;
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
};

export function championName(affix: RealEliteAffix): string {
  const base = CHAMPION_NAMES[Math.floor(Math.random() * CHAMPION_NAMES.length)];
  return `${CHAMPION_TITLES[affix]} ${base}`;
}
