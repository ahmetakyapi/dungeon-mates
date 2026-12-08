import { memo } from 'react';
import type { PlayerClass } from '../../../../shared/types';

/**
 * Pixel icons for the HUD and menus — the game drew its interface with emoji,
 * which render differently on every platform and never match the sprites.
 *
 * Each icon is a 12×12 bitmap: `X` the icon's colour (currentColor), `x` the
 * same colour in shade, `w` a highlight. Rows are merged into horizontal runs
 * once, at module load, so an icon is a handful of <rect>s.
 */
const BITMAPS = {
  sword: ['..........XX', '.........XwX', '........XwX.', '.......XwX..', '......XwX...', '.X...XwX....', '.XX.XwX.....', '..XXXX......', '...XX.......', '..XxXX......', '.Xx..XX.....', 'Xx..........'],
  dagger: ['............', '.........XX.', '........XwX.', '.......XwX..', '......XwX...', '..X..XwX....', '..XXXwX.....', '...XXX......', '..XxXXX.....', '.Xx...X.....', '.x..........', '............'],
  swords: ['XX........XX', 'XwX......XwX', '.XwX....XwX.', '..XwX..XwX..', '...XwXXwX...', '....XXXX....', '....XXXX....', '.X.XX..XX.X.', '.XXX....XXX.', '..XX....XX..', '.XxXX..XXxX.', 'Xx........xX'],
  shield: ['............', '.XXXXXXXXXX.', '.XwwwwXxxxX.', '.XwwwwXxxxX.', '.XwwwwXxxxX.', '.XXXXXXXXXX.', '.XxxxxXwwwX.', '.XxxxxXwwwX.', '..XxxxXwwX..', '...XxxXwX...', '....XXXX....', '.....XX.....'],
  heart: ['............', '..XXX..XXX..', '.XwwXXXXXXX.', 'XwwXXXXXXXXX', 'XwXXXXXXXXXX', 'XXXXXXXXXXXX', 'XXXXXXXXXXxX', '.XXXXXXXXxX.', '..XXXXXXxX..', '...XXXXXX...', '....XXXX....', '.....XX.....'],
  heartOff: ['............', '..XXX..XXX..', '.X...XX...X.', 'X..........X', 'X..........X', 'X..........X', 'X..........X', '.X........X.', '..X......X..', '...X....X...', '....X..X....', '.....XX.....'],
  drop: ['.....XX.....', '.....XX.....', '....XXXX....', '....XwXX....', '...XwXXXX...', '...XwXXXX...', '..XwXXXXXX..', '..XwXXXXXX..', '..XXXXXXxX..', '..XXXXXxxX..', '...XXXXXX...', '....XXXX....'],
  coin: ['............', '...XXXXXX...', '..XwwwwwxX..', '.XwXXXXXXxX.', '.XwXXwwXXxX.', '.XwXXwXXXxX.', '.XwXXwXXXxX.', '.XwXXwwXXxX.', '.XwXXXXXXxX.', '..XxxxxxxX..', '...XXXXXX...', '............'],
  skull: ['............', '..XXXXXXXX..', '.XXXXXXXXXX.', '.XXXXXXXXXX.', '.XX..XX..XX.', '.XX..XX..XX.', '.XXXXXXXXXX.', '..XXXX.XXX..', '...XXXXXX...', '...X.XX.X...', '...X.XX.X...', '............'],
  gear: ['.....XX.....', '.X..XXXX..X.', '.XXXXXXXXXX.', '..XXXXXXXX..', '.XXXX..XXXX.', 'XXXX....XXXX', 'XXXX....XXXX', '.XXXX..XXXX.', '..XXXXXXXX..', '.XXXXXXXXXX.', '.X..XXXX..X.', '.....XX.....'],
  star: ['.....XX.....', '.....XX.....', '....XXXX....', 'XXXXXwXXXXXX', '.XXXwXXXXXX.', '..XXXXXXXX..', '...XXXXXX...', '..XXXXXXXX..', '..XXXXXXXX..', '.XXXX..XXXX.', '.XX......XX.', '............'],
  spark: ['.....XX.....', '.....XX.....', '....XXXX....', '....XXXX....', '..XXXXXXXX..', 'XXXXXwwXXXXX', 'XXXXXwwXXXXX', '..XXXXXXXX..', '....XXXX....', '....XXXX....', '.....XX.....', '.....XX.....'],
  bolt: ['.......XXX..', '......XXX...', '.....XXX....', '....XXX.....', '...XXXXXXX..', '..XXXXXXX...', '.....XXX....', '....XXX.....', '...XXX......', '..XXX.......', '..XX........', '..X.........'],
  flame: ['.....X......', '.....XX.....', '....XXX.....', '....XXXX.X..', '..X.XXXXXX..', '..XXXXXXXX..', '.XXXXwwXXXX.', '.XXXwwwwXXX.', '.XXXwwwwXXX.', '.XXXXwwXXXX.', '..XXXXXXXX..', '...XXXXXX...'],
  snow: ['.....XX.....', '...X.XX.X...', '....XXXX....', '.X...XX...X.', '..X..XX..X..', 'XXXXXXXXXXXX', 'XXXXXXXXXXXX', '..X..XX..X..', '.X...XX...X.', '....XXXX....', '...X.XX.X...', '.....XX.....'],
  dash: ['............', '.XX...XX....', '..XX...XX...', '...XX...XX..', '....XX...XX.', '.....XX...XX', '.....XX...XX', '....XX...XX.', '...XX...XX..', '..XX...XX...', '.XX...XX....', '............'],
  boot: ['....XXXX....', '....XwXX....', '....XwXX....', '....XXXX....', '....XXXX....', '....XXXXX...', '....XXXXXXX.', '...XXXXXXXXX', '...XXXXXXXXX', '...XXXXXXXXX', '...xxxxxxxxx', '............'],
  bow: ['..XXXX......', '..X..XX.....', '..X...XX....', '..X....X..X.', '..X....XX.XX', 'XXXXXXXXXXXX', '..X....XX.XX', '..X....X..X.', '..X...XX....', '..X..XX.....', '..XXXX......', '............'],
  orb: ['....XXXX....', '..XXXXXXXX..', '.XXwwXXXXXX.', '.XwwXXXXXXX.', 'XXwXXXXXXXXX', 'XXXXXXXXXXXX', 'XXXXXXXXXXxX', '.XXXXXXXXxX.', '.XXXXXXxxXX.', '..XXXXXXXX..', '....XXXX....', '............'],
  plus: ['............', '....XXXX....', '....XwwX....', '....XXXX....', 'XXXXXXXXXXXX', 'XwXXXXXXXXXX', 'XXXXXXXXXXXX', 'XXXXXXXXXXXX', '....XXXX....', '....XXXX....', '....XXXX....', '............'],
  flask: ['....XXXX....', '.....XX.....', '.....XX.....', '.....XX.....', '....XXXX....', '...XX..XX...', '..XX....XX..', '.XXwXXXXXXX.', '.XwXXXXXXXX.', '.XXXXXXXXXX.', '..XXXXXXXX..', '............'],
  potion: ['....XXXX....', '....XXXX....', '.....XX.....', '....XXXX....', '...X....X...', '..X......X..', '.XXXXXXXXXX.', '.XXwXXXXXXX.', '.XXwXXXXXXX.', '.XXXXXXXXXX.', '..XXXXXXXX..', '...XXXXXX...'],
  map: ['............', 'XXXX....XXXX', 'X..XXXXXX..X', 'X..X....X..X', 'X..X.XX.X..X', 'X..X.XX.X..X', 'X..X....X..X', 'X..X....X..X', 'X..XXXXXX..X', 'XXXX....XXXX', '............', '............'],
  chest: ['............', '..XXXXXXXX..', '.XXXXXXXXXX.', '.XXXXXXXXXX.', 'XXXXXXXXXXXX', 'XxxxxwwxxxxX', 'XXXXXwwXXXXX', 'XXXXXXXXXXXX', 'XXXXXXXXXXXX', 'XXXXXXXXXXXX', 'XXXXXXXXXXXX', '............'],
  stairs: ['............', 'XXX.........', 'XXX.........', 'XXXXXX......', 'XxxXXX......', 'XXXXXXXXX...', 'XXXxxxXXX...', 'XXXXXXXXXXXX', 'XXXXXXxxxXXX', 'XXXXXXXXXXXX', '............', '............'],
  lock: ['....XXXX....', '...XX..XX...', '...X....X...', '...X....X...', '.XXXXXXXXXX.', '.XXXXXXXXXX.', '.XXXX..XXXX.', '.XXXX..XXXX.', '.XXXXXXXXXX.', '.XXXXXXXXXX.', '.XXXXXXXXXX.', '............'],
  crown: ['............', '............', 'X....XX....X', 'XX..XXXX..XX', 'XXX.XXXX.XXX', 'XXXXXXXXXXXX', 'XXXXXXXXXXXX', 'XXXXXXXXXXXX', 'XwXXwXXwXXwX', 'XXXXXXXXXXXX', '............', '............'],
  clock: ['...XXXXXX...', '..XX....XX..', '.XX..XX..XX.', 'XX...XX...XX', 'X....XX....X', 'X....XXXX..X', 'X....XXXX..X', 'X..........X', 'XX........XX', '.XX......XX.', '..XX....XX..', '...XXXXXX...'],
  check: ['............', '..........XX', '.........XXX', '........XXX.', '.......XXX..', 'XX....XXX...', 'XXX..XXX....', '.XXXXXX.....', '..XXXX......', '...XX.......', '............', '............'],
  x: ['............', '.XX......XX.', '.XXX....XXX.', '..XXX..XXX..', '...XXXXXX...', '....XXXX....', '....XXXX....', '...XXXXXX...', '..XXX..XXX..', '.XXX....XXX.', '.XX......XX.', '............'],
  up: ['.....XX.....', '....XXXX....', '...XXXXXX...', '..XXXXXXXX..', '.XXXXXXXXXX.', 'XXXXXXXXXXXX', '....XXXX....', '....XXXX....', '....XXXX....', '....XXXX....', '....XXXX....', '............'],
  down: ['............', '....XXXX....', '....XXXX....', '....XXXX....', '....XXXX....', '....XXXX....', 'XXXXXXXXXXXX', '.XXXXXXXXXX.', '..XXXXXXXX..', '...XXXXXX...', '....XXXX....', '.....XX.....'],
  link: ['............', '......XXXX..', '.....XX..XX.', '.....X....X.', '....XX...XX.', '..XXXX..XX..', '.XX..XXXX...', '.X...XX.....', '.X....X.....', '.XX..XX.....', '..XXXX......', '............'],
  copy: ['............', '....XXXXXXX.', '....X.....X.', '.XXXXXXX..X.', '.X.....X..X.', '.X.....X..X.', '.X.....X..X.', '.X.....XXXX.', '.X.....X....', '.X.....X....', '.XXXXXXX....', '............'],
  user: ['....XXXX....', '...XXXXXX...', '...XXXXXX...', '...XXXXXX...', '....XXXX....', '............', '..XXXXXXXX..', '.XXXXXXXXXX.', 'XXXXXXXXXXXX', 'XXXXXXXXXXXX', 'XXXXXXXXXXXX', '............'],
  trap: ['.....XX.....', '.....XX.....', '....XXXX....', '....XwwX....', '...XXwwXX...', '...XXwwXX...', '..XXXwwXXX..', '..XXXXXXXX..', '.XXXXwwXXXX.', '.XXXXXXXXXX.', 'XXXXXXXXXXXX', '............'],
  campfire: ['.....X......', '....XX......', '....XXX.X...', '...XXXXXX...', '...XXwwXX...', '..XXXwwXXX..', '..XXXwwXXX..', '...XXXXXX...', '.x........x.', '.xxxxxxxxxx.', '..xxxxxxxx..', '............'],
  door: ['..XXXXXXXX..', '.XXXXXXXXXX.', '.XX......XX.', '.XX......XX.', '.XX......XX.', '.XX......XX.', '.XX....X.XX.', '.XX......XX.', '.XX......XX.', '.XX......XX.', '.XXXXXXXXXX.', '............'],
  eye: ['............', '............', '...XXXXXX...', '.XXX....XXX.', 'XX...XX...XX', 'X...XXXX...X', 'X...XXXX...X', 'XX...XX...XX', '.XXX....XXX.', '...XXXXXX...', '............', '............'],
  gem: ['............', '..XXXXXXXX..', '.XXwwXXXXXX.', 'XXwwXXXXXXXX', 'XXXXXXXXXXXX', '.XXXXXXXXxX.', '..XXXXXXxX..', '...XXXXxX...', '....XXXX....', '.....XX.....', '............', '............'],
  leaf: ['............', '.......XXXX.', '.....XXXXXX.', '....XXXXwXX.', '...XXXXwXXX.', '..XXXXwXXX..', '..XXXwXXXX..', '..XXwXXXX...', '..XwXXXX....', '.XXXXX......', 'XX..........', 'X...........'],
  rock: ['............', '............', '....XXXXX...', '...XXwwXXX..', '..XXwXXXXXX.', '.XXXXXXXXXX.', '.XXXXXXXXxXX', 'XXXXXXXXxxXX', 'XXXXXXXxxXXX', 'XXXXXXXXXXXX', '.XXXXXXXXXX.', '............'],
  axe: ['....XXX.....', '...XXXXX.XX.', '..XXwXXXXXX.', '..XwXXXXXX..', '..XXXXXXXX..', '...XXXXXXX..', '....XXXXXXX.', '......XX.XX.', '.....XX.....', '....XX......', '...XX.......', '..XX........'],
  armor: ['............', '.XXX....XXX.', 'XXXXX..XXXXX', 'XXXXXXXXXXXX', 'XX.XXXXXX.XX', '...XXXXXX...', '...XXwwXX...', '...XXXXXX...', '...XXXXXX...', '...XXXXXX...', '...XXXXXX...', '............'],
  ghost: ['....XXXX....', '..XXXXXXXX..', '.XXXXXXXXXX.', '.XX..XX..XX.', '.XX..XX..XX.', '.XXXXXXXXXX.', '.XXXXXXXXXX.', '.XXXXXXXXXX.', '.XXXXXXXXXX.', '.XXXXXXXXXX.', '.XX.XXXX.XX.', '.X...XX...X.'],
  chat: ['............', '.XXXXXXXXXX.', 'XXXXXXXXXXXX', 'XXXXXXXXXXXX', 'XXwwXwwXwwXX', 'XXXXXXXXXXXX', 'XXXXXXXXXXXX', '.XXXXXXXXXX.', '...XXX......', '..XXX.......', '..XX........', '............'],
  play: ['............', '..XX........', '..XwXX......', '..XwXXXX....', '..XwXXXXXX..', '..XXXXXXXXX.', '..XXXXXXXXX.', '..XXXXXXxX..', '..XXXXxx....', '..XXxx......', '..Xx........', '............'],
  pause: ['............', '............', '..XXX..XXX..', '..XXX..XXX..', '..XXX..XXX..', '..XXX..XXX..', '..XXX..XXX..', '..XXX..XXX..', '..XXX..XXX..', '..XXX..XXX..', '............', '............'],
  home: ['.....XX.....', '....XXXX....', '...XXXXXX...', '..XXXXXXXX..', '.XXXXXXXXXX.', 'XXXXXXXXXXXX', '..XXXXXXXX..', '..XXX..XXX..', '..XXX..XXX..', '..XXX..XXX..', '..XXX..XXX..', '............'],
  volume: ['............', '.....XX.....', '....XXX..X..', 'XXXXXXX...X.', 'XXXXXXX.X.X.', 'XXXXXXX.X.X.', 'XXXXXXX.X.X.', 'XXXXXXX...X.', '....XXX..X..', '.....XX.....', '............', '............'],
  plug: ['...X....X...', '...X....X...', '...X....X...', '.XXXXXXXXXX.', '.XXXXXXXXXX.', '.XXXXXXXXXX.', '..XXXXXXXX..', '...XXXXXX...', '.....XX.....', '.....XX.....', '.....XX.....', '.....XX.....'],
  target: ['.....XX.....', '...XXXXXX...', '..XX.XX.XX..', '.XX......XX.', '.X...XX...X.', 'XXX.XXXX.XXX', 'XXX.XXXX.XXX', '.X...XX...X.', '.XX......XX.', '..XX.XX.XX..', '...XXXXXX...', '.....XX.....'],
  venom: ['............', '..XX........', '..XX...XX...', '.......XX...', '....XX......', '...XXXX.....', '..XXwXXX....', '..XwXXXX.XX.', '..XXXXXX.XX.', '...XXXX.....', '............', '............'],
  moon: ['....XXXX....', '..XXXX......', '.XXXX.......', '.XXX........', 'XXXX........', 'XXXX........', 'XXXX........', 'XXXXX.......', '.XXXXX....X.', '.XXXXXXXXXX.', '..XXXXXXXX..', '....XXXX....'],
  trophy: ['............', '.XXXXXXXXXX.', 'XXXXXXXXXXXX', 'X.XXwXXXXX.X', 'X.XXwXXXXX.X', '.XXXXXXXXXX.', '...XXXXXX...', '....XXXX....', '.....XX.....', '.....XX.....', '...XXXXXX...', '..XXXXXXXX..'],
  help: ['...XXXXXX...', '..XXX..XXX..', '..XX....XX..', '........XX..', '.......XXX..', '.....XXXX...', '....XXX.....', '....XX......', '............', '....XX......', '....XX......', '............'],
  expand: ['XXXX....XXXX', 'XX........XX', 'X..........X', 'X..........X', '............', '............', '............', '............', 'X..........X', 'X..........X', 'XX........XX', 'XXXX....XXXX'],
  book: ['............', '.XXXXX.XXXXX', '.XwwwXXXwwwX', '.XXXXXXXXXXX', '.XwwwXXXwwwX', '.XXXXXXXXXXX', '.XwwwXXXwwwX', '.XXXXXXXXXXX', '.XXXXXXXXXXX', '.xxxxxXxxxxx', '............', '............'],
  hammer: ['............', '..XXXXXXX...', '.XXwXXXXXX..', '.XXXXXXXXX..', '.XXXXXXXXX..', '..XXXXXXX...', '.....XX.....', '.....XX.....', '.....XX.....', '.....XX.....', '.....XX.....', '............'],
  web: ['X....XX....X', '.X...XX...X.', '..XXXXXXXX..', '..X..XX..X..', '..X.XXXX.X..', 'XXXXX..XXXXX', 'XXXXX..XXXXX', '..X.XXXX.X..', '..X..XX..X..', '..XXXXXXXX..', '.X...XX...X.', 'X....XX....X'],
  wing: ['............', '.......XXXX.', '.....XXXXXXX', '...XXXXXwXXX', '..XXXXwwXXX.', '.XXXXwXXXX..', 'XXXXwXXXX...', 'XXXXXXXX....', '.XXXXXX.....', '..XXXX......', '...XX.......', '............'],
  bomb: ['........X.X.', '.........X..', '.......XX.X.', '......XX....', '...XXXXX....', '..XXXXXXXX..', '.XXwXXXXXXX.', '.XwXXXXXXXX.', '.XXXXXXXXXX.', '.XXXXXXXXXX.', '..XXXXXXXX..', '...XXXXXX...'],
  scale: ['.....XX.....', '.XXXXXXXXXX.', '.X...XX...X.', '.X...XX...X.', 'XXX..XX..XXX', 'XXX..XX..XXX', '.X...XX...X.', '.....XX.....', '.....XX.....', '.....XX.....', '...XXXXXX...', '..XXXXXXXX..'],
} as const;

export type IconName = keyof typeof BITMAPS;

type Run = { x: number; y: number; w: number; k: 'X' | 'x' | 'w' };

const RUNS: Record<string, Run[]> = {};
for (const name of Object.keys(BITMAPS) as IconName[]) {
  const runs: Run[] = [];
  BITMAPS[name].forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      const k = row[x];
      if (k !== 'X' && k !== 'x' && k !== 'w') { x++; continue; }
      let w = 1;
      while (x + w < row.length && row[x + w] === k) w++;
      runs.push({ x, y, w, k });
      x += w;
    }
  });
  RUNS[name] = runs;
}

type PixelIconProps = {
  name: IconName;
  /** Rendered size in CSS px. Multiples of 12 stay pixel-exact. */
  size?: number;
  color?: string;
  className?: string;
  title?: string;
};

export const PixelIcon = memo(function PixelIcon({ name, size = 24, color, className = '', title }: PixelIconProps) {
  const runs = RUNS[name] ?? RUNS.spark;
  return (
    <svg
      className={`gu-icon ${className}`}
      width={size}
      height={size}
      viewBox="0 0 12 12"
      shapeRendering="crispEdges"
      style={color ? { color } : undefined}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      focusable="false"
    >
      {runs.map((r, i) => (
        <rect
          key={i}
          x={r.x}
          y={r.y}
          width={r.w}
          height={1}
          fill={r.k === 'w' ? '#fff' : 'currentColor'}
          opacity={r.k === 'x' ? 0.55 : r.k === 'w' ? 0.85 : 1}
        />
      ))}
    </svg>
  );
});

export const ICON_NAMES = Object.keys(BITMAPS) as IconName[];

/** One icon per class — the basic attack, the lobby slot, the party frame. */
export const CLASS_ICON: Record<PlayerClass, IconName> = {
  warrior: 'sword',
  mage: 'orb',
  archer: 'bow',
  healer: 'plus',
  rogue: 'dagger',
  alchemist: 'flask',
};

/**
 * The shared data (talents, shop, blessings, awards, floor modifiers) still
 * names its icons as emoji. This maps each one onto the pixel set so screens
 * stay data-driven without printing the emoji itself.
 */
const EMOJI_ICON: Record<string, IconName> = {
  '⚔': 'sword', '🗡': 'dagger', '🛡': 'shield', '🔰': 'shield', '🧥': 'armor',
  '❤': 'heart', '💚': 'heart', '♥': 'heart', '💔': 'heartOff', '🩹': 'potion', '🩸': 'drop',
  '💧': 'drop', '💙': 'potion', '🧪': 'flask', '⚗': 'flask',
  '🪙': 'coin', '💰': 'coin', '💍': 'gem', '💎': 'gem', '◆': 'gem',
  '💀': 'skull', '☠': 'skull', '🦴': 'skull', '👹': 'skull', '👺': 'skull', '😈': 'skull', '🐉': 'flame',
  '⭐': 'star', '✨': 'spark', '✦': 'spark', '✴': 'spark', '💫': 'spark', '☀': 'spark',
  '⚡': 'bolt', '💥': 'bolt', '🔥': 'flame', '🌋': 'flame', '❄': 'snow',
  '💨': 'dash', '🏃': 'boot', '👢': 'boot', '🍃': 'leaf', '🌿': 'leaf', '🌾': 'leaf', '🍄': 'venom', '🟢': 'venom', '🧬': 'venom',
  '🏹': 'bow', '➶': 'bow', '🎯': 'target', '🦅': 'wing', '🪶': 'wing', '🪽': 'wing', '🦇': 'wing',
  '🔮': 'orb', '✚': 'plus', '📚': 'book', '📖': 'book', '📜': 'book',
  '🪨': 'rock', '🗿': 'rock', '🪓': 'axe', '🔨': 'hammer', '👻': 'ghost',
  '🌑': 'moon', '🌫': 'moon', '🚪': 'door', '🏚': 'home', '⛩': 'spark', '👑': 'crown', '♛': 'crown',
  '🕸': 'web', '🕷': 'web', '🐀': 'skull', '💣': 'bomb', '⚖': 'scale', '🏆': 'trophy', '⬆': 'up',
  '🏜': 'drop', '🐝': 'swords', '🌀': 'dash', '🥚': 'rock', '▲': 'trap',
  // Second skills and passives (shared/classes.ts)
  '🥶': 'snow', '🧱': 'rock', '💛': 'heart', '👁': 'target',
};

export function iconForEmoji(emoji: string | undefined | null, fallback: IconName = 'spark'): IconName {
  if (!emoji) return fallback;
  // Drop the variation selector so '⚔️' and '⚔' land on the same key.
  return EMOJI_ICON[emoji.replace(/️/g, '')] ?? fallback;
}
