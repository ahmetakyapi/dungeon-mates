// Room dressing: where props, ground marks and wall pieces go on a floor, and
// how they are baked into the ground chunks (see GroundCache).
//
// Everything is client-side and decorative: placement is seeded from the floor
// and each room's id/position, so every client sees the same room, and it never
// touches collision. Props keep doorways, stairs, chests and the room's centre
// (altar, brazier, spawn) clear, and they are baked UNDER telegraphs and
// entities, so they can never hide an incoming attack.
import type { GameState, DungeonRoom, TileType } from '../../../shared/types';
import { TILE_SIZE, MONSTER_STATS, STORY_BOSS_BY_FLOOR, themeFloorOf, floorTheme } from '../../../shared/types';
import { tileHash, isTorchWall } from './SpriteRenderer';
import { paintedAct } from './PaintedWorld';
import {
  propSprite, FLAME_OFFSETS,
  PROP_BONES, PROP_SKULLS, PROP_CANDLES, PROP_URN, PROP_SARCOPHAGUS, PROP_PILLAR, PROP_RUBBLE,
  PROP_CRATE, PROP_BARREL, PROP_STATUE, PROP_GRATE, PROP_WEB, PROP_CRYSTAL, PROP_MUSHROOM,
  PROP_STALAGMITE, PROP_ROCKS, PROP_LAVA_ROCK, PROP_OBSIDIAN, PROP_FIRE_BOWL, PROP_BRAZIER,
  PROP_WEAPON_RACK, PROP_BEDROLL, PROP_CHAR_BONES,
  DECAL_CRACK, DECAL_MOSS, DECAL_PUDDLE, DECAL_EMBERS, DECAL_STAIN, DECAL_ROOTS, DECAL_ASH, DECAL_LEAVES,
  WALL_BANNER, WALL_CHAINS, WALL_NICHE, WALL_CRYSTAL, WALL_MAGMA, WALL_VINES, WALL_SHIELD, WALL_DRIP,
} from './DecorArt';
import { type Vignette, VIGNETTES_BY_FLOOR, drawVignette, vignetteBounds, vignetteLight } from './FloorVignettes';

const T = TILE_SIZE;

export type DecorItem = { kind: number; x: number; y: number; variant: number; flip: boolean };
/** mode: 0 steady · 1 fire flicker · 2 slow pulse. */
export type Emitter = { x: number; y: number; color: string; radius: number; intensity: number; mode: number; seed: number };
export type Flame = { x: number; y: number; size: number; seed: number };
export type Shaft = { x: number; y: number; len: number; width: number; seed: number };
type Patch = { x: number; y: number; r: number; dark: boolean; room: DungeonRoom };
type Rug = { x: number; y: number; w: number; h: number; color: string; kind: 'rug' | 'sand' };
export type BossArena = {
  cx: number; cy: number; r: number; color: string;
  /** Which inner motif the sigil carries (one per boss; see drawSigil). */
  motif: number;
  /** World-space top-left of the cached sigil canvas. */
  sigil: HTMLCanvasElement | null; sx: number; sy: number; size: number;
  roomId: number;
};

// --- What each themed floor is dressed with (repeats = weight) ---
type Pools = {
  tall: number[]; small: number[]; corner: number[]; decal: number[]; wall: number[];
  /** Fraction of north-wall tiles that get a tall prop. */
  tallRate: number;
  webs: number;
};
const POOLS: Record<number, Pools> = {
  1: { tall: [PROP_PILLAR, PROP_URN, PROP_STATUE, PROP_CANDLES, PROP_SARCOPHAGUS], small: [PROP_RUBBLE, PROP_BONES, PROP_URN, PROP_SKULLS], corner: [PROP_RUBBLE, PROP_BONES, PROP_SKULLS], decal: [DECAL_CRACK, DECAL_CRACK, DECAL_MOSS, DECAL_PUDDLE, DECAL_STAIN], wall: [WALL_BANNER, WALL_CHAINS, WALL_NICHE, WALL_DRIP, WALL_VINES], tallRate: 0.36, webs: 0.6 },
  2: { tall: [PROP_CRATE, PROP_BARREL, PROP_URN, PROP_CANDLES, PROP_PILLAR], small: [PROP_RUBBLE, PROP_BARREL, PROP_BONES, PROP_URN], corner: [PROP_CRATE, PROP_BARREL, PROP_RUBBLE], decal: [DECAL_CRACK, DECAL_PUDDLE, DECAL_PUDDLE, DECAL_STAIN, DECAL_LEAVES], wall: [WALL_BANNER, WALL_DRIP, WALL_SHIELD, WALL_CHAINS], tallRate: 0.34, webs: 0.4 },
  3: { tall: [PROP_FIRE_BOWL, PROP_WEAPON_RACK, PROP_CRATE, PROP_BARREL], small: [PROP_RUBBLE, PROP_CRATE, PROP_BARREL], corner: [PROP_CRATE, PROP_BARREL, PROP_RUBBLE], decal: [DECAL_EMBERS, DECAL_ASH, DECAL_CRACK, DECAL_STAIN], wall: [WALL_SHIELD, WALL_CHAINS, WALL_BANNER], tallRate: 0.3, webs: 0.15 },
  4: { tall: [PROP_CRATE, PROP_BARREL, PROP_URN, PROP_CANDLES], small: [PROP_URN, PROP_RUBBLE, PROP_BARREL], corner: [PROP_CRATE, PROP_BARREL], decal: [DECAL_LEAVES, DECAL_CRACK, DECAL_STAIN, DECAL_PUDDLE], wall: [WALL_BANNER, WALL_SHIELD, WALL_DRIP], tallRate: 0.36, webs: 0.35 },
  5: { tall: [PROP_CRYSTAL, PROP_MUSHROOM, PROP_STALAGMITE, PROP_SKULLS], small: [PROP_BONES, PROP_ROCKS, PROP_MUSHROOM], corner: [PROP_BONES, PROP_SKULLS, PROP_ROCKS], decal: [DECAL_ROOTS, DECAL_PUDDLE, DECAL_CRACK, DECAL_STAIN], wall: [WALL_CRYSTAL, WALL_VINES, WALL_DRIP], tallRate: 0.34, webs: 1 },
  6: { tall: [PROP_CANDLES, PROP_STATUE, PROP_CRATE, PROP_PILLAR, PROP_URN], small: [PROP_RUBBLE, PROP_URN, PROP_CRATE], corner: [PROP_RUBBLE, PROP_CRATE], decal: [DECAL_CRACK, DECAL_LEAVES, DECAL_STAIN], wall: [WALL_BANNER, WALL_NICHE, WALL_NICHE, WALL_DRIP], tallRate: 0.38, webs: 0.5 },
  7: { tall: [PROP_MUSHROOM, PROP_STALAGMITE, PROP_STATUE, PROP_CRYSTAL], small: [PROP_ROCKS, PROP_MUSHROOM, PROP_RUBBLE], corner: [PROP_ROCKS, PROP_MUSHROOM, PROP_STALAGMITE], decal: [DECAL_MOSS, DECAL_MOSS, DECAL_ROOTS, DECAL_PUDDLE, DECAL_LEAVES], wall: [WALL_VINES, WALL_VINES, WALL_CRYSTAL, WALL_DRIP], tallRate: 0.4, webs: 0.25 },
  8: { tall: [PROP_LAVA_ROCK, PROP_OBSIDIAN, PROP_FIRE_BOWL], small: [PROP_LAVA_ROCK, PROP_CHAR_BONES, PROP_ROCKS], corner: [PROP_OBSIDIAN, PROP_LAVA_ROCK], decal: [DECAL_EMBERS, DECAL_ASH, DECAL_CRACK, DECAL_EMBERS], wall: [WALL_MAGMA, WALL_CHAINS, WALL_MAGMA], tallRate: 0.32, webs: 0 },
  9: { tall: [PROP_CRYSTAL, PROP_CANDLES, PROP_STATUE, PROP_PILLAR], small: [PROP_URN, PROP_RUBBLE, PROP_CRYSTAL], corner: [PROP_CRYSTAL, PROP_RUBBLE], decal: [DECAL_CRACK, DECAL_PUDDLE, DECAL_ASH], wall: [WALL_NICHE, WALL_CRYSTAL, WALL_BANNER], tallRate: 0.36, webs: 0.3 },
  10: { tall: [PROP_FIRE_BOWL, PROP_STATUE, PROP_PILLAR, PROP_OBSIDIAN], small: [PROP_CHAR_BONES, PROP_RUBBLE, PROP_LAVA_ROCK], corner: [PROP_OBSIDIAN, PROP_RUBBLE], decal: [DECAL_EMBERS, DECAL_ASH, DECAL_CRACK], wall: [WALL_BANNER, WALL_BANNER, WALL_CHAINS, WALL_MAGMA], tallRate: 0.34, webs: 0.1 },
};

/** Light a prop gives off, if any. */
function emitterFor(kind: number, variant: number): [string, number, number, number] | null {
  // [colour, radius, intensity, mode]
  switch (kind) {
    case PROP_CANDLES: return ['#ffb35c', 34, 0.62, 1];
    case PROP_FIRE_BOWL: return ['#ff9a40', 56, 0.78, 1];
    case PROP_BRAZIER: return ['#ffac52', 82, 0.95, 1];
    case PROP_CRYSTAL: return [variant % 2 === 0 ? '#6fe2ff' : '#b98aff', 46, 0.62, 2];
    case PROP_MUSHROOM: return [variant % 2 === 0 ? '#4ff0c4' : '#ee78de', 32, 0.48, 2];
    case PROP_LAVA_ROCK: return ['#ff6a26', 34, 0.6, 2];
    case DECAL_EMBERS: return ['#ff6a26', 22, 0.34, 2];
    case WALL_NICHE: return variant % 2 === 1 ? ['#ffb35c', 26, 0.5, 1] : null;
    case WALL_CRYSTAL: return [variant % 2 === 0 ? '#6fe2ff' : '#b98aff', 30, 0.5, 2];
    case WALL_MAGMA: return ['#ff5a1e', 30, 0.55, 2];
    default: return null;
  }
}

function isDoorish(t: TileType | undefined): boolean {
  return t === 'door' || t === 'door_locked' || t === 'door_sealed' || t === 'stairs' || t === 'chest';
}

/** The banner SpriteRenderer itself paints on a few faces — don't stack ours on it. */
function rendererBanner(tx: number, ty: number): boolean {
  const reduced = tileHash(tx + 1000, ty + 1000) & 0xfff;
  const hash = reduced | (reduced << 12);
  return (hash >> 11) % 14 === 0;
}

function seeded(seed: number): () => number {
  let s = (seed >>> 0) || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

/** A cheap numeric identity for the current map, so decor rebuilds exactly once per floor. */
export function floorKey(state: GameState): number {
  const d = state.dungeon;
  const r0 = d.rooms[0];
  let h = (d.currentFloor * 73856093) ^ (d.width * 19349663) ^ (d.height * 83492791) ^ (d.rooms.length * 2654435761);
  if (r0) h ^= (r0.x * 40503 + r0.y * 9001 + r0.width * 31 + r0.height);
  const rl = d.rooms[d.rooms.length - 1];
  if (rl) h ^= (rl.x * 7919 + rl.y * 104729) << 3;
  return h | 0;
}

export class Decor {
  key = 0;
  floor = 1;
  act = 0;
  accent = '#7c8aa8';
  readonly decals: DecorItem[] = [];
  readonly walls: DecorItem[] = [];
  readonly props: DecorItem[] = [];
  readonly emitters: Emitter[] = [];
  readonly flames: Flame[] = [];
  readonly shafts: Shaft[] = [];
  private readonly patches: Patch[] = [];
  private readonly rugs: Rug[] = [];
  /** [vignette] Flat floor scenes, one or two a room. */
  private readonly vignettes: Vignette[] = [];
  /** [world-surface] Rooms of the floor, for the baked pool of light in each. */
  private rooms: ReadonlyArray<DungeonRoom> = [];
  boss: BossArena | null = null;
  private occupied: Uint8Array = new Uint8Array(0);
  private width = 0;
  private height = 0;

  /** Rebuild for a new floor. Returns true when it rebuilt (caller drops baked chunks). */
  build(state: GameState): boolean {
    const key = floorKey(state);
    if (key === this.key && this.width === state.dungeon.width) return false;
    this.key = key;
    const d = state.dungeon;
    this.floor = d.currentFloor;
    this.act = paintedAct(d.currentFloor);
    this.accent = floorTheme(d.currentFloor).accent;
    this.width = d.width;
    this.height = d.height;
    this.decals.length = 0; this.walls.length = 0; this.props.length = 0;
    this.emitters.length = 0; this.flames.length = 0; this.shafts.length = 0;
    this.patches.length = 0; this.rugs.length = 0; this.vignettes.length = 0;
    this.boss = null;
    this.occupied = new Uint8Array(d.width * d.height);
    this.rooms = d.rooms;

    const tf = themeFloorOf(d.currentFloor);
    const pools = POOLS[tf] ?? POOLS[1];
    for (const room of d.rooms) this.dressRoom(room, d.tiles, pools, tf);

    // Paint order inside a chunk: back to front.
    this.props.sort((a, b) => a.y - b.y);
    for (const it of this.props) this.addLights(it);
    for (const it of this.walls) this.addLights(it);
    for (const it of this.decals) this.addLights(it);
    return true;
  }

  private addLights(it: DecorItem): void {
    const em = emitterFor(it.kind, it.variant);
    if (em) {
      const lift = it.kind === PROP_BRAZIER ? 14 : it.kind === PROP_FIRE_BOWL ? 10 : it.kind === PROP_CRYSTAL ? 7 : it.kind >= 60 ? -8 : 4;
      const wy = it.kind >= 60 ? it.y + 10 : it.y - lift;
      this.emitters.push({ x: it.x + (it.kind >= 60 ? 8 : 0), y: wy, color: em[0], radius: em[1], intensity: em[2], mode: em[3], seed: (it.x * 13 + it.y * 7) | 0 });
    }
    const fl = FLAME_OFFSETS[it.kind];
    if (fl && (it.kind !== WALL_NICHE || it.variant % 2 === 1)) {
      for (const [dx, dy, size] of fl) {
        const bx = it.kind >= 60 ? it.x + 8 : it.x;
        const by = it.kind >= 60 ? it.y + 9.6 : it.y;
        this.flames.push({ x: bx + (it.flip ? -dx : dx), y: by + dy, size, seed: (it.x * 7 + it.y * 3 + dx * 11) | 0 });
      }
    }
  }

  private take(tx: number, ty: number): void {
    if (tx >= 0 && ty >= 0 && tx < this.width && ty < this.height) this.occupied[ty * this.width + tx] = 1;
  }

  /** [floor-life] A prop, doorway or room centre holds this tile. */
  taken(tx: number, ty: number): boolean { return !this.free(tx, ty); }

  private free(tx: number, ty: number): boolean {
    return tx >= 0 && ty >= 0 && tx < this.width && ty < this.height && this.occupied[ty * this.width + tx] === 0;
  }

  private dressRoom(room: DungeonRoom, tiles: TileType[][], pools: Pools, tf: number): void {
    const rnd = seeded(tileHash(room.x * 31 + room.id * 7 + 11, room.y * 17 + this.floor * 977 + 5));
    const pick = (arr: number[]): number => arr[Math.floor(rnd() * arr.length) % arr.length];
    const x0 = room.x, y0 = room.y, x1 = room.x + room.width - 1, y1 = room.y + room.height - 1;
    const cx = room.centerX, cy = room.centerY;
    const at = (x: number, y: number): TileType | undefined => tiles[y]?.[x];
    const wall = (x: number, y: number): boolean => { const t = at(x, y); return t === 'wall' || t === 'void' || t === undefined; };

    // Keep the centre (altar, brazier, stairs, spawn point) and every doorway clear.
    for (let y = cy - 1; y <= cy + 1; y++) for (let x = cx - 1; x <= cx + 1; x++) this.take(x, y);
    for (let y = y0 - 1; y <= y1 + 1; y++) {
      for (let x = x0 - 1; x <= x1 + 1; x++) {
        if (!isDoorish(at(x, y))) continue;
        for (let yy = y - 1; yy <= y + 1; yy++) for (let xx = x - 1; xx <= x + 1; xx++) this.take(xx, yy);
        // A doorway also keeps the tile two steps in clear, so nobody walks into a prop.
        this.take(x + Math.sign(cx - x) * 2, y);
        this.take(x, y + Math.sign(cy - y) * 2);
      }
    }
    const usable = (x: number, y: number): boolean => at(x, y) === 'floor' && this.free(x, y);
    const place = (kind: number, x: number, y: number, list: DecorItem[] = this.props): void => {
      list.push({ kind, x, y, variant: Math.floor(rnd() * 16), flip: rnd() < 0.5 });
    };

    const isBoss = room.isBossRoom;

    // --- Big soft tonal patches: break the texture's repetition across a room.
    const patchCount = 2 + Math.floor((room.width * room.height) / 40);
    for (let i = 0; i < patchCount; i++) {
      this.patches.push({
        x: (x0 + rnd() * room.width) * T, y: (y0 + rnd() * room.height) * T,
        r: (2 + rnd() * 3.5) * T, dark: rnd() < 0.6, room,
      });
    }

    // --- Boss arena: sigil, four braziers, banners in the boss's colour.
    if (isBoss) {
      const bossType = STORY_BOSS_BY_FLOOR[tf];
      const color = bossType ? MONSTER_STATS[bossType].color : this.accent;
      const r = Math.max(2.5, Math.min(room.width, room.height) / 2 - 1.6) * T;
      this.boss = {
        cx: cx * T + T / 2, cy: cy * T + T / 2, r, color,
        motif: bossType === 'boss_forge_guardian' ? 1 : bossType === 'boss_spider_queen' ? 2 : bossType === 'boss_stone_warden' ? 3 : bossType === 'boss_flame_knight' ? 4 : 0,
        sigil: null, sx: 0, sy: 0, size: 0, roomId: room.id,
      };
      const corners: ReadonlyArray<readonly [number, number, number, number]> = [
        [x0 + 1, y0 + 1, 1, 1], [x1 - 1, y0 + 1, -1, 1], [x0 + 1, y1 - 1, 1, -1], [x1 - 1, y1 - 1, -1, -1],
      ];
      for (const [bx, by, dx, dy] of corners) {
        // Shaped rooms cut their corners: walk inward until we stand on floor.
        let px = bx, py = by;
        for (let s = 0; s < 4 && !usable(px, py); s++) { px += dx; py += dy; }
        if (!usable(px, py)) continue;
        this.take(px, py);
        place(PROP_BRAZIER, px * T + T / 2, py * T + T - 2);
      }
      // Scorched cracks radiating out past the circle's rim.
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2 + rnd() * 0.4;
        const d = r + 6 + rnd() * 14;
        const px = cx * T + T / 2 + Math.cos(a) * d, py = cy * T + T / 2 + Math.sin(a) * d;
        const tx = Math.floor(px / T), ty = Math.floor(py / T);
        if (at(tx, ty) !== 'floor') continue;
        this.decals.push({ kind: this.act === 2 ? (i % 3 === 0 ? DECAL_EMBERS : DECAL_CRACK) : DECAL_CRACK, x: px, y: py, variant: Math.floor(rnd() * 16), flip: rnd() < 0.5 });
      }
      for (let x = x0; x <= x1; x++) {
        if (wall(x, y0 - 1) && !wall(x, y0) && (x - x0) % 3 === 1 && !isTorchWall(x, y0 - 1) && !rendererBanner(x, y0 - 1)) {
          this.walls.push({ kind: WALL_BANNER, x: x * T, y: (y0 - 1) * T, variant: 1, flip: false });
        }
      }
      return;
    }

    const cat = room.category;
    const area = room.width * room.height;

    // --- Light shafts in big rooms of the first two acts.
    if (this.act < 2 && area >= 70 && cat !== 'shrine' && cat !== 'well') {
      const n = area >= 140 ? 2 : 1;
      for (let i = 0; i < n; i++) {
        const sx = (x0 + 1.5 + rnd() * Math.max(1, room.width - 4)) * T;
        this.shafts.push({ x: sx, y: y0 * T - 4, len: Math.min(room.height, 9) * T * (0.75 + rnd() * 0.25), width: (1.6 + rnd() * 1.4) * T, seed: Math.floor(rnd() * 1000) });
      }
    }

    // --- Category set pieces
    if (cat === 'shrine') {
      this.rugs.push({ x: (cx - 1) * T - 2, y: (cy - 1) * T - 2, w: 3 * T + 4, h: 3 * T + 4, color: '#5a2a6a', kind: 'rug' });
      for (const [dx, dy] of [[-2, -2], [2, -2], [-2, 2], [2, 2]] as const) {
        if (usable(cx + dx, cy + dy)) { this.take(cx + dx, cy + dy); place(PROP_CANDLES, (cx + dx) * T + T / 2, (cy + dy) * T + T - 3); }
      }
    } else if (cat === 'well') {
      // [well] A worn flagstone circle round the well, candles at the corners.
      this.rugs.push({ x: (cx - 1) * T - 2, y: (cy - 1) * T - 2, w: 3 * T + 4, h: 3 * T + 4, color: '#1e3a52', kind: 'rug' });
      for (const [dx, dy] of [[-2, -2], [2, -2]] as const) {
        if (usable(cx + dx, cy + dy)) { this.take(cx + dx, cy + dy); place(PROP_CANDLES, (cx + dx) * T + T / 2, (cy + dy) * T + T - 3); }
      }
    } else if (cat === 'arena') {
      this.rugs.push({ x: (cx - 2.5) * T, y: (cy - 2.5) * T, w: 6 * T, h: 6 * T, color: '#b08a5a', kind: 'sand' });
    } else if (cat === 'rest' || cat === 'start') {
      // A camp against the north wall: bedroll and candles.
      for (let tries = 0; tries < 8; tries++) {
        const x = x0 + 1 + Math.floor(rnd() * Math.max(1, room.width - 2));
        if (!wall(x, y0 - 1) || !usable(x, y0) || !usable(x + 1, y0)) continue;
        this.take(x, y0); this.take(x + 1, y0);
        place(PROP_BEDROLL, x * T + T, y0 * T + T - 4);
        if (usable(x + 2, y0)) { this.take(x + 2, y0); place(this.act === 2 ? PROP_FIRE_BOWL : this.act === 1 ? PROP_MUSHROOM : PROP_CANDLES, (x + 2) * T + T / 2, y0 * T + T - 3); }
        break;
      }
    } else if (cat === 'treasure') {
      // [loot-reach] Süs altın yığını yok: toplanamayan altın gibi duruyordu. Hazine odası vazolar ve mumlarla süslenir.
      for (let i = 0; i < 3; i++) {
        const x = x0 + 1 + Math.floor(rnd() * Math.max(1, room.width - 2));
        const y = y0 + 1 + Math.floor(rnd() * Math.max(1, room.height - 2));
        if (!usable(x, y)) continue;
        this.take(x, y);
        place(i === 1 ? PROP_CANDLES : PROP_URN, x * T + T / 2, y * T + T / 2 + 3);
      }
    } else if (cat === 'trap') {
      for (let i = 0; i < 3; i++) {
        const x = x0 + 1 + Math.floor(rnd() * Math.max(1, room.width - 2));
        const y = y0 + 1 + Math.floor(rnd() * Math.max(1, room.height - 2));
        if (!usable(x, y)) continue;
        place(i === 0 ? PROP_GRATE : DECAL_STAIN, x * T + T / 2, y * T + T / 2, i === 0 ? this.props : this.decals);
      }
    }

    // --- [vignette] One or two flat scenes from the floor's set (walk-over, baked).
    const vset = VIGNETTES_BY_FLOOR[tf] ?? VIGNETTES_BY_FLOOR[1];
    if (cat !== 'puzzle' && cat !== 'arena' && cat !== 'shrine' && cat !== 'well' && room.width >= 6 && room.height >= 5) {
      const want = area >= 110 ? 2 : area >= 36 ? 1 : 0;
      let placed = 0;
      for (let tries = 0; tries < 12 && placed < want; tries++) {
        const rr = (1.3 + rnd() * 1.1) * T;
        const m = Math.ceil(rr / T) + 1;
        if (room.width - 2 * m < 1 || room.height - 2 * m < 1) continue;
        const tx = x0 + m + Math.floor(rnd() * (room.width - 2 * m));
        const ty = y0 + m + Math.floor(rnd() * (room.height - 2 * m));
        if (at(tx, ty) !== 'floor') continue;
        if (Math.abs(tx - cx) <= 2 && Math.abs(ty - cy) <= 2) continue;
        const vx = tx * T + T / 2, vy = ty * T + T / 2;
        let clash = false;
        for (let k = this.vignettes.length - placed; k < this.vignettes.length; k++) {
          const o = this.vignettes[k];
          if (Math.hypot(o.x - vx, o.y - vy) < o.r + rr + T) clash = true;
        }
        if (clash) continue;
        const kind = vset[Math.floor(rnd() * vset.length) % vset.length];
        this.vignettes.push({
          kind, x: vx, y: vy, r: rr, seed: Math.floor(rnd() * 1e9) + 1,
          rx0: x0 * T, ry0: y0 * T, rx1: (x1 + 1) * T, ry1: (y1 + 1) * T,
        });
        const li = vignetteLight(kind);
        if (li) this.emitters.push({ x: vx, y: vy, color: li[0], radius: li[1], intensity: li[2], mode: 2, seed: (vx * 13 + vy * 7) | 0 });
        placed++;
      }
    }

    // --- Corners: cobwebs up high, a cluster on the floor.
    const cornerSpots: ReadonlyArray<readonly [number, number, boolean, boolean]> = [
      [x0, y0, true, false], [x1, y0, true, true], [x0, y1, false, false], [x1, y1, false, true],
    ];
    for (const [x, y, north, right] of cornerSpots) {
      if (at(x, y) !== 'floor') continue;
      const sideWall = right ? wall(x + 1, y) : wall(x - 1, y);
      const vertWall = north ? wall(x, y - 1) : wall(x, y + 1);
      if (!sideWall || !vertWall) continue;
      if (north && rnd() < pools.webs) {
        this.decals.push({ kind: PROP_WEB, x: right ? (x + 1) * T : x * T, y: y * T, variant: Math.floor(rnd() * 16), flip: right });
      }
      if (this.free(x, y) && rnd() < 0.6) {
        this.take(x, y);
        place(pick(pools.corner), x * T + T / 2 + (right ? -1 : 1), y * T + T - 3);
      }
    }

    // --- Along the north wall: the tall pieces, spaced out.
    let lastTall = -9;
    for (let x = x0; x <= x1; x++) {
      if (!wall(x, y0 - 1) || !usable(x, y0)) continue;
      if (x - lastTall < 2) continue;
      if (rnd() >= pools.tallRate) continue;
      let kind = pick(pools.tall);
      // Two-tile pieces need their neighbour free as well.
      if (kind === PROP_SARCOPHAGUS && !usable(x + 1, y0)) kind = PROP_URN;
      this.take(x, y0);
      if (kind === PROP_SARCOPHAGUS) { this.take(x + 1, y0); place(kind, x * T + T, y0 * T + T - 1); lastTall = x + 1; continue; }
      place(kind, x * T + T / 2, y0 * T + T - 2);
      lastTall = x;
    }

    // --- West, east and south walls: smaller things.
    for (let y = y0 + 1; y <= y1; y++) {
      for (const x of [x0, x1]) {
        const against = x === x0 ? wall(x - 1, y) : wall(x + 1, y);
        if (!against || !usable(x, y) || rnd() >= 0.2) continue; // [world-surface] 0.16
        this.take(x, y);
        place(pick(pools.small), x * T + T / 2 + (x === x0 ? -2 : 2), y * T + T - 3);
      }
    }
    for (let x = x0 + 1; x < x1; x++) {
      if (!wall(x, y1 + 1) || !usable(x, y1) || rnd() >= 0.18) continue; // [world-surface] 0.14
      this.take(x, y1);
      place(pick(pools.small), x * T + T / 2, y1 * T + T - 2);
    }

    // --- Interior ground marks (flat; anything may stand on them).
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        // [camera-guide] Ground detail density per act (crypt / caverns / fire halls).
        if (at(x, y) !== 'floor' || rnd() >= (this.act === 0 ? 0.1 : this.act === 1 ? 0.12 : 0.115)) continue;
        this.decals.push({ kind: pick(pools.decal), x: x * T + T / 2 + (rnd() - 0.5) * 6, y: y * T + T / 2 + (rnd() - 0.5) * 6, variant: Math.floor(rnd() * 16), flip: rnd() < 0.5 });
      }
    }
    // A scatter of bones / rubble out in the room too, kept off the centre.
    const scatter = Math.floor(area / 45);
    for (let i = 0; i < scatter; i++) {
      const x = x0 + 1 + Math.floor(rnd() * Math.max(1, room.width - 2));
      const y = y0 + 1 + Math.floor(rnd() * Math.max(1, room.height - 2));
      if (!usable(x, y)) continue;
      this.take(x, y);
      const k = this.act === 2 ? (rnd() < 0.5 ? PROP_CHAR_BONES : DECAL_EMBERS) : this.act === 1 ? (rnd() < 0.5 ? PROP_ROCKS : PROP_BONES) : (rnd() < 0.5 ? PROP_BONES : PROP_RUBBLE);
      place(k, x * T + T / 2 + (rnd() - 0.5) * 4, y * T + T / 2 + 3, k >= 40 && k < 60 ? this.decals : this.props);
    }

    // --- Wall faces over the room's north edge.
    for (let x = x0; x <= x1; x++) {
      const wy = y0 - 1;
      if (!wall(x, wy) || wall(x, wy + 1)) continue;
      if (isTorchWall(x, wy) || rendererBanner(x, wy)) continue;
      if (rnd() >= 0.34) continue;
      this.walls.push({ kind: pick(pools.wall), x: x * T, y: wy * T, variant: Math.floor(rnd() * 16), flip: false });
    }
  }

  // -------------------------------------------------------------------------
  // Baking
  // -------------------------------------------------------------------------

  /**
   * Paint the static dressing that overlaps world rect [wx0, wx1) × [wy0, wy1)
   * into `g`, whose transform already maps world px to the chunk.
   */
  bake(g: CanvasRenderingContext2D, wx0: number, wy0: number, wx1: number, wy1: number, tiles: TileType[][]): void {
    const accentKey = themeFloorOf(this.floor);
    const hit = (x: number, y: number, w: number, h: number): boolean => x < wx1 && x + w > wx0 && y < wy1 && y + h > wy0;

    // 1. Tonal patches, clipped to their room so walls keep their own tone.
    for (const p of this.patches) {
      if (!hit(p.x - p.r, p.y - p.r, p.r * 2, p.r * 2)) continue;
      g.save();
      g.beginPath();
      g.rect(p.room.x * T, p.room.y * T, p.room.width * T, p.room.height * T);
      g.clip();
      const gr = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r);
      if (p.dark) { gr.addColorStop(0, 'rgba(6,6,14,0.22)'); gr.addColorStop(1, 'rgba(6,6,14,0)'); }
      else { gr.addColorStop(0, 'rgba(255,236,200,0.07)'); gr.addColorStop(1, 'rgba(255,236,200,0)'); }
      g.fillStyle = gr;
      g.fillRect(p.x - p.r, p.y - p.r, p.r * 2, p.r * 2);
      g.restore();
    }

    // 1b. [world-surface] Each room is composed around a pool of light: the
    // middle lifts a little, the margins sink toward the walls, so a room
    // reads as a lit space with a focus instead of one flat sheet of stone.
    for (const room of this.rooms) {
      const rx = room.x * T, ry = room.y * T, rw = room.width * T, rh = room.height * T;
      if (!hit(rx, ry, rw, rh) || room.width < 4 || room.height < 4) continue;
      g.save();
      g.beginPath();
      g.rect(rx, ry, rw, rh);
      g.clip();
      g.translate(rx + rw / 2, ry + rh / 2);
      g.scale(rw * 0.62, rh * 0.62);
      const gr = g.createRadialGradient(0, 0, 0, 0, 0, 1);
      // [world-seam] (9 Ara 2026) Yalnız ortadaki aydınlık, kırpma kenarına varmadan söner. Kenar kararması
      // (0,06-0,2) oda dikdörtgeninde kesiliyordu: oda duvarla değil açık girinti ya da koridor ağzıyla bitince
      // zeminde sert dikey/yatay bir ton çizgisi kalıyordu. Duvar diplerini 5. adımdaki gölge zaten koyultur.
      gr.addColorStop(0, ROOM_POOL_CENTRE);
      gr.addColorStop(0.5, 'rgba(255,240,214,0)');
      gr.addColorStop(1, 'rgba(255,240,214,0)');
      g.fillStyle = gr;
      g.fillRect(-1, -1, 2, 2);
      g.restore();
    }

    // 1c. [vignette] Floor scenes, under rugs, marks and props.
    for (const v of this.vignettes) {
      const [bx0, by0, bx1, by1] = vignetteBounds(v);
      if (!hit(bx0, by0, bx1 - bx0, by1 - by0)) continue;
      drawVignette(g, v);
    }

    // 2. Rugs and arena sand.
    for (const r of this.rugs) {
      if (!hit(r.x, r.y, r.w, r.h)) continue;
      if (r.kind === 'rug') drawRug(g, r.x, r.y, r.w, r.h, r.color);
      else drawSand(g, r.x + r.w / 2, r.y + r.h / 2, r.w / 2);
    }

    // 3. Boss sigil.
    const b = this.boss;
    if (b && hit(b.cx - b.r - 4, b.cy - b.r - 4, b.r * 2 + 8, b.r * 2 + 8)) {
      const s = this.sigilCanvas();
      if (s) g.drawImage(s, b.sx, b.sy, b.size, b.size);
    }

    // 4. Ground marks.
    for (const it of this.decals) this.drawItem(g, it, accentKey, hit);

    // 5. Ambient occlusion where floor meets wall: softer and wider than the
    // tile's own hard shadow rows, and darkest in inside corners.
    this.bakeOcclusion(g, wx0, wy0, wx1, wy1, tiles);

    // 6. Wall-face dressing.
    for (const it of this.walls) this.drawItem(g, it, accentKey, hit);

    // 7. Props, back to front.
    for (const it of this.props) this.drawItem(g, it, accentKey, hit);
  }

  private drawItem(
    g: CanvasRenderingContext2D, it: DecorItem, accentKey: number,
    hit: (x: number, y: number, w: number, h: number) => boolean,
  ): void {
    const accent = it.kind === WALL_BANNER && this.boss && it.variant === 1 && this.isBossWall(it) ? this.boss.color : this.accent;
    const spr = propSprite(it.kind, it.variant, accent, accent === this.accent ? accentKey : 200);
    if (!spr) return;
    let x = it.x - spr.ax;
    const y = it.y - spr.ay;
    if (it.kind === PROP_WEB && it.flip) x = it.x - spr.w;
    if (!hit(x, y, spr.w, spr.h)) return;
    if (it.flip && it.kind !== PROP_SARCOPHAGUS) {
      g.save();
      g.translate(it.kind === PROP_WEB ? it.x : it.x, 0);
      g.scale(-1, 1);
      g.drawImage(spr.canvas, it.kind === PROP_WEB ? 0 : -spr.ax, y, spr.w, spr.h);
      g.restore();
    } else {
      g.drawImage(spr.canvas, x, y, spr.w, spr.h);
    }
  }

  private isBossWall(it: DecorItem): boolean {
    const b = this.boss;
    if (!b) return false;
    return Math.abs(it.x - b.cx) < b.r * 2 + 32 && Math.abs(it.y - b.cy) < b.r * 2 + 32;
  }

  private bakeOcclusion(g: CanvasRenderingContext2D, wx0: number, wy0: number, wx1: number, wy1: number, tiles: TileType[][]): void {
    const tx0 = Math.max(0, Math.floor(wx0 / T)), ty0 = Math.max(0, Math.floor(wy0 / T));
    const tx1 = Math.min(this.width, Math.ceil(wx1 / T)), ty1 = Math.min(this.height, Math.ceil(wy1 / T));
    const solid = (x: number, y: number): boolean => { const t = tiles[y]?.[x]; return t === 'wall' || t === 'void' || t === undefined; };
    for (let ty = ty0; ty < ty1; ty++) {
      for (let tx = tx0; tx < tx1; tx++) {
        if (solid(tx, ty)) continue;
        const x = tx * T, y = ty * T;
        const n = solid(tx, ty - 1), s = solid(tx, ty + 1), w = solid(tx - 1, ty), e = solid(tx + 1, ty);
        if (n) { g.fillStyle = occN(g, y); g.fillRect(x, y, T, 12); }
        if (w) { g.fillStyle = occW(g, x); g.fillRect(x, y, 7, T); }
        if (e) { g.fillStyle = occE(g, x); g.fillRect(x + T - 6, y, 6, T); }
        if (s) { g.fillStyle = occS(g, y); g.fillRect(x, y + T - 5, T, 5); }
        // inside corners
        if (n && w) cornerDark(g, x, y);
        if (n && e) cornerDark(g, x + T, y);
        // diagonal-only neighbours: a little contact darkness so wall ends don't float
        if (!n && !w && solid(tx - 1, ty - 1)) cornerDark(g, x, y, 0.18);
        if (!n && !e && solid(tx + 1, ty - 1)) cornerDark(g, x + T, y, 0.18);
      }
    }
  }

  /** Sigil canvas for the boss arena, rendered once per floor. */
  sigilCanvas(): HTMLCanvasElement | null {
    const b = this.boss;
    if (!b) return null;
    if (b.sigil) return b.sigil;
    if (typeof document === 'undefined') return null;
    const size = Math.ceil(b.r * 2 + 8);
    const scale = 2;
    const c = document.createElement('canvas');
    c.width = size * scale; c.height = size * scale;
    const g = c.getContext('2d');
    if (!g) return null;
    g.scale(scale, scale);
    drawSigil(g, size / 2, size / 2, b.r, b.color, this.floor, b.motif);
    b.sigil = c;
    b.size = size;
    b.sx = b.cx - size / 2;
    b.sy = b.cy - size / 2;
    return c;
  }
}

/** [world-surface] Room light pool: a lift at the centre that fades out well inside the room. */
const ROOM_POOL_CENTRE = 'rgba(255,240,214,0.09)';

// --- Occlusion gradients (cached per y/x origin would allocate; these are
// created only during a chunk bake, never per frame).
function occN(g: CanvasRenderingContext2D, y: number): CanvasGradient {
  const gr = g.createLinearGradient(0, y, 0, y + 12);
  gr.addColorStop(0, 'rgba(4,4,10,0.34)'); gr.addColorStop(0.5, 'rgba(4,4,10,0.12)'); gr.addColorStop(1, 'rgba(4,4,10,0)');
  return gr;
}
function occW(g: CanvasRenderingContext2D, x: number): CanvasGradient {
  const gr = g.createLinearGradient(x, 0, x + 7, 0);
  gr.addColorStop(0, 'rgba(4,4,10,0.26)'); gr.addColorStop(1, 'rgba(4,4,10,0)');
  return gr;
}
function occE(g: CanvasRenderingContext2D, x: number): CanvasGradient {
  const gr = g.createLinearGradient(x + T, 0, x + T - 6, 0);
  gr.addColorStop(0, 'rgba(4,4,10,0.24)'); gr.addColorStop(1, 'rgba(4,4,10,0)');
  return gr;
}
function occS(g: CanvasRenderingContext2D, y: number): CanvasGradient {
  const gr = g.createLinearGradient(0, y + T, 0, y + T - 5);
  gr.addColorStop(0, 'rgba(4,4,10,0.22)'); gr.addColorStop(1, 'rgba(4,4,10,0)');
  return gr;
}
function cornerDark(g: CanvasRenderingContext2D, x: number, y: number, a = 0.32): void {
  const gr = g.createRadialGradient(x, y, 0, x, y, 9);
  gr.addColorStop(0, `rgba(4,4,10,${a})`); gr.addColorStop(1, 'rgba(4,4,10,0)');
  g.fillStyle = gr;
  g.fillRect(x - 9, y - 9, 18, 18);
}

function drawRug(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string): void {
  g.save();
  g.fillStyle = 'rgba(0,0,0,0.35)';
  g.fillRect(x + 1, y + 1.5, w, h);
  const gr = g.createLinearGradient(x, y, x + w, y + h);
  gr.addColorStop(0, color); gr.addColorStop(1, '#2a1230');
  g.fillStyle = gr;
  g.fillRect(x, y, w, h);
  g.strokeStyle = 'rgba(214,176,98,0.8)'; g.lineWidth = 1;
  g.strokeRect(x + 2, y + 2, w - 4, h - 4);
  g.strokeStyle = 'rgba(214,176,98,0.45)'; g.lineWidth = 0.5;
  g.strokeRect(x + 4, y + 4, w - 8, h - 8);
  // fringe
  g.fillStyle = 'rgba(214,190,140,0.6)';
  for (let i = x + 1; i < x + w - 1; i += 1.6) { g.fillRect(i, y - 1.2, 0.5, 1.2); g.fillRect(i, y + h, 0.5, 1.2); }
  g.restore();
}

function drawSand(g: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
  const gr = g.createRadialGradient(cx, cy, 0, cx, cy, r);
  gr.addColorStop(0, 'rgba(176,138,90,0.32)'); gr.addColorStop(0.75, 'rgba(150,112,70,0.24)'); gr.addColorStop(1, 'rgba(150,112,70,0)');
  g.fillStyle = gr;
  g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
  g.strokeStyle = 'rgba(60,40,24,0.35)'; g.lineWidth = 0.8;
  g.beginPath(); g.arc(cx, cy, r * 0.72, 0, Math.PI * 2); g.stroke();
}

/** A ritual circle: rings, a star, and a ring of runes, in the boss's colour. */
function drawSigil(g: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string, seed: number, motif: number): void {
  const rnd = seeded(seed * 7919 + 13);
  g.save();
  g.translate(cx, cy);
  // Burnt ground under it.
  const burn = g.createRadialGradient(0, 0, r * 0.2, 0, 0, r * 1.08);
  burn.addColorStop(0, 'rgba(6,4,8,0.38)'); burn.addColorStop(0.8, 'rgba(6,4,8,0.28)'); burn.addColorStop(1, 'rgba(6,4,8,0)');
  g.fillStyle = burn;
  g.beginPath(); g.arc(0, 0, r * 1.08, 0, Math.PI * 2); g.fill();

  g.strokeStyle = color;
  g.shadowColor = color;
  g.shadowBlur = 3;
  // [boss-sigil] Ground paint, not a ring to dodge: softer than the telegraphs.
  g.globalAlpha = 0.3;
  g.lineWidth = 1.2;
  g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.stroke();
  g.lineWidth = 0.7;
  g.beginPath(); g.arc(0, 0, r - 4, 0, Math.PI * 2); g.stroke();
  g.beginPath(); g.arc(0, 0, r * 0.42, 0, Math.PI * 2); g.stroke();
  // Each boss stamps its own motif inside the circle.
  g.globalAlpha = 0.32;
  g.lineWidth = 0.9;
  const star = (pts: number, step: number, rad: number, rot: number): void => {
    g.beginPath();
    for (let i = 0; i <= pts; i++) {
      const a = rot + (i * step * Math.PI * 2) / pts;
      const x = Math.cos(a) * rad, y = Math.sin(a) * rad;
      if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.stroke();
  };
  if (motif === 1) {
    // Forge: a gear — toothed ring around a six-point star.
    const teeth = 16, ri = r * 0.62, ro = r * 0.7;
    g.beginPath();
    for (let i = 0; i < teeth * 2; i++) {
      const a0 = (i / (teeth * 2)) * Math.PI * 2, a1 = ((i + 1) / (teeth * 2)) * Math.PI * 2;
      const rr = i % 2 === 0 ? ro : ri;
      g.lineTo(Math.cos(a0) * rr, Math.sin(a0) * rr); g.lineTo(Math.cos(a1) * rr, Math.sin(a1) * rr);
    }
    g.closePath(); g.stroke();
    star(6, 2, r * 0.55, -Math.PI / 2);
  } else if (motif === 2) {
    // Weaver: a web — spokes and a sagging spiral.
    const spokes = 10;
    for (let i = 0; i < spokes; i++) {
      const a = (i / spokes) * Math.PI * 2;
      g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * (r - 4), Math.sin(a) * (r - 4)); g.stroke();
    }
    g.lineWidth = 0.6;
    for (let k = 1; k <= 5; k++) {
      const rr = (r - 4) * (k / 5.4);
      g.beginPath();
      for (let i = 0; i <= spokes; i++) {
        const a = (i / spokes) * Math.PI * 2, am = ((i - 0.5) / spokes) * Math.PI * 2;
        const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
        if (i === 0) g.moveTo(x, y); else g.quadraticCurveTo(Math.cos(am) * rr * 0.86, Math.sin(am) * rr * 0.86, x, y);
      }
      g.stroke();
    }
  } else if (motif === 3) {
    // Warden: interlocked squares like set stone.
    for (let k = 0; k < 2; k++) {
      g.save(); g.rotate(k * Math.PI / 4);
      const s = (r - 4) * 0.7;
      g.strokeRect(-s, -s, s * 2, s * 2);
      g.restore();
    }
    g.strokeRect(-r * 0.22, -r * 0.22, r * 0.44, r * 0.44);
  } else if (motif === 4) {
    // Flame knight: seven-point star with flame tongues licking outward.
    star(7, 3, r - 4, -Math.PI / 2);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      g.beginPath();
      g.moveTo(Math.cos(a - 0.08) * r * 0.45, Math.sin(a - 0.08) * r * 0.45);
      g.quadraticCurveTo(Math.cos(a + 0.12) * r * 0.62, Math.sin(a + 0.12) * r * 0.62, Math.cos(a) * r * 0.7, Math.sin(a) * r * 0.7);
      g.stroke();
    }
  } else {
    // The king: an inverted five-point star in a doubled ring.
    star(5, 2, r - 4, Math.PI / 2);
    g.beginPath(); g.arc(0, 0, r * 0.3, 0, Math.PI * 2); g.stroke();
  }
  // Rune ring between the outer circles.
  g.globalAlpha = 0.32;
  g.lineWidth = 0.6;
  const runes = Math.max(10, Math.floor((Math.PI * 2 * r) / 9));
  for (let i = 0; i < runes; i++) {
    const a = (i / runes) * Math.PI * 2;
    g.save();
    g.rotate(a);
    g.translate(0, -(r - 2));
    g.beginPath();
    const k = Math.floor(rnd() * 4);
    if (k === 0) { g.moveTo(-1, -1); g.lineTo(1, 1); g.moveTo(1, -1); g.lineTo(-1, 1); }
    else if (k === 1) { g.moveTo(0, -1.2); g.lineTo(0, 1.2); g.moveTo(-1, 0); g.lineTo(1, -0.6); }
    else if (k === 2) { g.arc(0, 0, 0.9, 0, Math.PI * 1.5); }
    else { g.moveTo(-1, 1); g.lineTo(0, -1.2); g.lineTo(1, 1); }
    g.stroke();
    g.restore();
  }
  // Inner eye.
  g.globalAlpha = 0.5;
  g.fillStyle = color;
  g.beginPath(); g.arc(0, 0, 2.2, 0, Math.PI * 2); g.fill();
  g.restore();
}
