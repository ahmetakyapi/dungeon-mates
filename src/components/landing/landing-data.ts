/*
 * Everything the landing says about the game, derived from shared/.
 *
 * Counts, names, lore, modes, relics: nothing here is typed in by hand, so a
 * class, monster, boss, mode or relic added to the game shows up on the page
 * (and in its headings, which spell the counts out) without touching it.
 */

import {
  ACTS, BOSS_LORE, CLASS_ORDER, CLASS_ROLES, CLASS_SKILLS, CLASS_STATS, FLOOR_LORE, MAX_PLAYERS, MINI_BOSS_LORE,
  MONSTER_POOL_BY_FLOOR, MONSTER_STATS, bossLore, floorTheme, isBossType, type MonsterType, type PlayerClass,
} from '../../../shared/types';
import { GAME_MODES, MODE_ORDER, STORY_FLOORS, type GameModeId } from '../../../shared/modes';
import {
  EVOLUTION_IDS, RELICS, RELIC_IDS, RELIC_RARITY, RELIC_TAGS, RELIC_TAG_INFO, type RelicId, type RelicRarity,
} from '../../../shared/relics';

export {
  ACTS, BOSS_LORE, CLASS_ORDER, CLASS_ROLES, CLASS_SKILLS, CLASS_STATS, FLOOR_LORE, GAME_MODES, MAX_PLAYERS,
  MINI_BOSS_LORE, MODE_ORDER, MONSTER_STATS, RELICS, RELIC_RARITY, RELIC_TAG_INFO, STORY_FLOORS, bossLore, floorTheme,
};
export type { MonsterType, PlayerClass, RelicId };

/** Counts in headings are written out, the way Turkish titles read. */
const NUMBER_WORDS = [
  'Sıfır', 'Bir', 'İki', 'Üç', 'Dört', 'Beş', 'Altı', 'Yedi', 'Sekiz', 'Dokuz', 'On',
  'On Bir', 'On İki', 'On Üç', 'On Dört', 'On Beş',
];
export const word = (n: number): string => NUMBER_WORDS[n] ?? String(n);
export const lowerWord = (n: number): string => word(n).toLocaleLowerCase('tr-TR');

/** The painted token of a monster or boss (public/art/tokens; every type has one). */
export const monsterTokenUrl = (type: string): string => `/art/tokens/mon_${type}.webp`;

const TYPES = Object.keys(MONSTER_STATS) as MonsterType[];

/** Every non-boss creature, weakest first. */
export const MONSTERS = TYPES
  .filter((t) => !isBossType(t))
  .sort((a, b) => MONSTER_STATS[a].hp - MONSTER_STATS[b].hp);

/** Story bosses (they always guard their floor), deepest last. */
export const STORY_BOSSES = (Object.keys(BOSS_LORE) as MonsterType[])
  .filter((t) => t in MONSTER_STATS)
  .sort((a, b) => BOSS_LORE[a].floor - BOSS_LORE[b].floor);

/** Wardens: the mid-bosses that may hold a champion room on the floors between. */
export const WARDENS = (Object.keys(MINI_BOSS_LORE) as MonsterType[])
  .filter((t) => t in MONSTER_STATS)
  .sort((a, b) => MINI_BOSS_LORE[a].floor - MINI_BOSS_LORE[b].floor);

export const ALL_BOSSES = TYPES.filter(isBossType);

/** The king at the bottom: the story boss of the deepest floor. */
export const FINAL_BOSS: MonsterType = STORY_BOSSES[STORY_BOSSES.length - 1];

export const BOSS_BY_FLOOR = new Map<number, MonsterType>(STORY_BOSSES.map((t) => [BOSS_LORE[t].floor, t]));

/** The landing's depth scale: every floor is 24 metres further down. */
export const METERS_PER_FLOOR = 24;

/** The lore keeps plain ASCII quotes; in running text they read better curled. */
export const curly = (text: string): string => text.replace(/"([^"]*)"/g, '“$1”');

/** The lines a boss actually says, without the stage directions around them. */
export function spokenLines(type: MonsterType): string[] {
  return (bossLore(type)?.intro ?? []).filter((l) => l.startsWith('"')).map(curly);
}

export const CLASSES: readonly PlayerClass[] = CLASS_ORDER;

export const COUNTS = {
  players: MAX_PLAYERS,
  floors: STORY_FLOORS,
  classes: CLASS_ORDER.length,
  monsters: MONSTERS.length,
  bosses: ALL_BOSSES.length,
  modes: MODE_ORDER.length,
  relics: RELIC_IDS.length,
  tags: RELIC_TAGS.length,
  evolutions: EVOLUTION_IDS.length,
} as const;

/**
 * The descent's layers per act (public/art/world, CC0 — public/art/CREDITS.md):
 * the far wall, the rock the near ledges are cut from, and the lava under the
 * last act.
 */
export const ACT_WALL: Record<number, string> = {
  1: '/art/world/wall_cavern.webp',
  2: '/art/world/wall_crypt.webp',
  3: '/art/world/wall_fire.webp',
};
export const ACT_ROCK: Record<number, string> = {
  1: '/art/world/top_cavern.webp',
  2: '/art/world/floor_crypt.webp',
  3: '/art/world/top_fire.webp',
};
/** [floor-dwellers] The three commonest creatures of a floor, for the descent's floors without a boss. */
export function dwellers(floor: number): MonsterType[] {
  return [...(MONSTER_POOL_BY_FLOOR[floor] ?? [])].sort((a, b) => b.weight - a.weight).slice(0, 3).map((m) => m.type);
}

/** [mode-art] Who stands on each mode's card: one figure, or two facing each other. Painted art under public/art. */
const cast = (id: string): string => `/art/cinema/ch_${id}.webp`;
export const MODE_ART: Record<GameModeId, readonly string[]> = {
  story: [cast('warrior'), cast('mage'), cast('archer'), cast('healer')],
  endless: [monsterTokenUrl('deep_spawner')],
  bossrush: [monsterTokenUrl('boss_flame_knight'), monsterTokenUrl('boss_spider_queen')],
  horde: [monsterTokenUrl('skeleton'), monsterTokenUrl('goblin'), monsterTokenUrl('ghoul')],
  timerush: [monsterTokenUrl('grave_hound')],
  cursed: [monsterTokenUrl('cursed_skull')],
  daily: [monsterTokenUrl('mimic')],
  abyss: [monsterTokenUrl('boss_cinder_dragon')],
  weekly: [monsterTokenUrl('crystal_golem')],
  training: [monsterTokenUrl('shield_bearer')],
  duel1v1: [cast('rogue'), cast('warrior')],
  duel2v2: [cast('alchemist'), cast('healer'), cast('archer'), cast('mage')],
};
export const LAVA_TEXTURE = '/art/world/lava.webp';
export const DESCENT_ART: readonly string[] = [
  ...new Set([...Object.values(ACT_WALL), ...Object.values(ACT_ROCK), LAVA_TEXTURE]),
];

/**
 * Three relics for the "pick one of three" showcase: the first of three
 * rarities, each from a different tag, so the hand looks like a real offer.
 */
export function showcaseRelics(): RelicId[] {
  const want: RelicRarity[] = ['rare', 'legendary', 'epic'];
  const used = new Set<string>();
  const out: RelicId[] = [];
  for (const rarity of want) {
    const pick = RELIC_IDS.find((id) => RELICS[id].rarity === rarity && !RELICS[id].tags.some((t) => used.has(t)));
    if (pick) { out.push(pick); RELICS[pick].tags.forEach((t) => used.add(t)); }
  }
  return out;
}
