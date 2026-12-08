import {
  TileType,
  DungeonRoom,
  RoomCategory,
  DUNGEON_WIDTH,
  DUNGEON_HEIGHT,
  ROOM_MIN_SIZE,
  ROOM_MAX_SIZE,
  CORRIDOR_WIDTH,
  hazardForFloor,
  roomHasCenterProp,
  SHRINE_MIN_FLOOR,
  SHRINE_CHANCE,
  ARENA_MIN_FLOOR,
  ARENA_CHANCE,
  WELL_MIN_FLOOR,
  WELL_CHANCE,
  CHAMPION_MIN_FLOOR,
  minPlainCombatRooms,
  themeFloorOf,
  pickLayout,
  PUZZLE_CHANCE_BY_FLOOR,
  PUZZLE_MODE_MULT,
  PUZZLE_SECOND_MIN_FLOOR,
  PUZZLE_SECOND_CHANCE,
  puzzleFits,
  createRng,
  CROWD_BY_PLAYERS,
} from '../../shared/types';
import type { Rng, LayoutId, GameModeId, PuzzleKind } from '../../shared/types';
import { buildPuzzleLayout, findPlayArea, pickPuzzleKind } from '../PuzzleLayouts';

// ==========================================================================
// Dungeon generator
//
// A floor used to be one shape: BSP rectangles joined by L corridors. It is now
// one of several layout archetypes (shared/layouts.ts) that all feed the same
// finishing pipeline, so every archetype hands the rest of the game exactly
// what it expects:
//
//   - `DungeonRoom[]` are still axis-aligned rectangles. The rectangle is the
//     room's footprint for the tile→room grid, activation and sealing; the
//     walkable shape inside it may be an L, a cross, a cave blob or a walled
//     platform.
//   - Doors live on the rectangle's own border ring (GameRoom.forEachDoorTile),
//     and every walkable border tile that touches walkable ground outside is a
//     door — so locking the doors always seals the room. Wide mouths are
//     narrowed to a corridor's width (CORRIDOR_WIDTH) with wall stubs.
//   - After everything is carved the floor is flood-filled: unreachable rooms
//     are tunnelled to, a boss room that other rooms depend on is rejected, and
//     a layout that still fails validation is regenerated (falling back to the
//     classic layout).
//
// All randomness goes through `this.rng`, so a seeded generator (Günlük Sefer)
// produces the same floor for everyone.
// ==========================================================================

type BSPNode = {
  x: number;
  y: number;
  width: number;
  height: number;
  left: BSPNode | null;
  right: BSPNode | null;
  room: { x: number; y: number; width: number; height: number } | null;
};

type FloorDifficulty = {
  hpMultiplier: number;
  attackMultiplier: number;
  hasBoss: boolean;
  floor: number;
};

export type DungeonResult = {
  tiles: TileType[][];
  rooms: DungeonRoom[];
  floorDifficulty: FloorDifficulty;
  width: number;
  height: number;
  /** Which archetype this floor ended up with (after any fallback). */
  layout: LayoutId;
};

export type GenerateOptions = {
  /** Seeded RNG for reproducible floors; defaults to Math.random. */
  rng?: Rng;
  /** Force an archetype instead of rolling the floor's table. */
  layout?: LayoutId;
  /** Override whether this floor has a boss room (endless mode past floor 10). */
  hasBoss?: boolean;
  /** 1-10 theme floor used for room counts, hazards and layout; defaults to themeFloorOf(floor). */
  themeFloor?: number;
  /** Run mode — scales how often puzzle rooms appear (shared/puzzles.ts → PUZZLE_MODE_MULT). */
  mode?: GameModeId;
  /** DM_ROOM: put this puzzle room as close to the start as it fits. */
  forcePuzzle?: PuzzleKind;
};

type Plan = {
  /** Room index pairs to join with corridors. */
  edges: Array<[number, number]>;
  corridor: 'straight' | 'winding';
  startIdx: number;
  /** Preferred boss room (still has to pass the leaf check). */
  bossIdx?: number;
  /** Rooms whose category is fixed by the layout. */
  forced?: Map<number, RoomCategory>;
  /** Skip the generic special-room hand-out (the layout assigned everything). */
  skipSpecials?: boolean;
};

// Player count scaling tables
const DUNGEON_SIZE_BY_PLAYERS: Record<number, { size: number; roomMin: number; roomMax: number }> = {
  // [wide-map] +8 kenar, odalar +2; [roomy-map] odalar +3, kenar ~%20 (koridor 5 karo; bkz. CORRIDOR_WIDTH).
  1: { size: 68, roomMin: 11, roomMax: 16 },
  2: { size: 78, roomMin: 12, roomMax: 17 },
  3: { size: 88, roomMin: 12, roomMax: 18 },
  4: { size: 96, roomMin: 13, roomMax: 19 },
} as const;

/** Oda nüfusu çarpanı — tek kaynak shared/constants.ts → CROWD_BY_PLAYERS. */
export const MONSTER_MULTIPLIER_BY_PLAYERS: Record<number, number> = CROWD_BY_PLAYERS;

export const FLOOR_CONFIG: Record<number, { roomCountMin: number; roomCountMax: number; hpMultiplier: number; attackMultiplier: number; hasBoss: boolean }> = {
  1: { roomCountMin: 5, roomCountMax: 7, hpMultiplier: 1.2, attackMultiplier: 1.1, hasBoss: false },
  2: { roomCountMin: 6, roomCountMax: 8, hpMultiplier: 1.5, attackMultiplier: 1.25, hasBoss: false },
  3: { roomCountMin: 6, roomCountMax: 8, hpMultiplier: 1.8, attackMultiplier: 1.4, hasBoss: true },
  4: { roomCountMin: 7, roomCountMax: 9, hpMultiplier: 2.1, attackMultiplier: 1.55, hasBoss: false },
  5: { roomCountMin: 7, roomCountMax: 9, hpMultiplier: 2.4, attackMultiplier: 1.7, hasBoss: true },
  6: { roomCountMin: 8, roomCountMax: 10, hpMultiplier: 2.8, attackMultiplier: 1.9, hasBoss: false },
  7: { roomCountMin: 8, roomCountMax: 10, hpMultiplier: 3.2, attackMultiplier: 2.1, hasBoss: true },
  8: { roomCountMin: 9, roomCountMax: 11, hpMultiplier: 3.9, attackMultiplier: 2.5, hasBoss: true },
  9: { roomCountMin: 9, roomCountMax: 11, hpMultiplier: 4.6, attackMultiplier: 2.85, hasBoss: false },
  10: { roomCountMin: 10, roomCountMax: 12, hpMultiplier: 5.5, attackMultiplier: 3.25, hasBoss: true },
} as const;

/** Layout attempts before giving up on the rolled archetype and using the classic one. */
const ARCHETYPE_ATTEMPTS = 6;
const TOTAL_ATTEMPTS = 14;
/** Attempts that reject a floor with a corridor squeeze left after widening (later attempts accept it). */
const STRICT_WIDTH_ATTEMPTS = 6;
/** Corridor width: shared/constants.ts → CORRIDOR_WIDTH (map-check reads the same number). */
/** Widest doorway, in tiles: as wide as a corridor, so the mouth never pinches the passage. */
const MAX_DOOR_WIDTH = CORRIDOR_WIDTH;
/** Labyrinth grid pitch: a corridor's width of floor and one wall. */
const MAZE_PITCH = CORRIDOR_WIDTH + 1;
/** How far the liquid reaches out from platforms and bridges on an islands floor. */
const SEA_REACH = 3;

const DIRS4: ReadonlyArray<readonly [number, number]> = [[0, -1], [1, 0], [0, 1], [-1, 0]];

function isWalkableTile(t: TileType | undefined): boolean {
  return t === 'floor' || t === 'door' || t === 'door_locked' || t === 'stairs' || t === 'chest' || t === 'lava' || t === 'water';
}
function isLiquid(t: TileType | undefined): boolean {
  return t === 'lava' || t === 'water';
}

export class DungeonGenerator {
  private tiles: TileType[][] = [];
  private rooms: DungeonRoom[] = [];
  private nextRoomId = 0;
  private dungeonWidth = DUNGEON_WIDTH;
  private dungeonHeight = DUNGEON_HEIGHT;
  private roomMinSize = ROOM_MIN_SIZE;
  private roomMaxSize = ROOM_MAX_SIZE;
  private minBspSize = ROOM_MAX_SIZE + 4;
  private rng: Rng = Math.random;
  /** Labyrinth dead ends that may hold a chest. */
  private nooks: Array<{ x: number; y: number }> = [];
  private mode: GameModeId = 'story';
  private forcePuzzle: PuzzleKind | undefined;
  private playerCount = 1;
  /**
   * Puzzle decisions draw from their own stream, seeded from the finished map
   * (room rectangles), so the main stream — and every map, chest and hazard
   * on a floor without a puzzle — stays exactly what it was before puzzles.
   */
  private puzzleRng: Rng = Math.random;

  generate(floor: number = 1, playerCount: number = 1, opts: GenerateOptions = {}): DungeonResult {
    this.rng = opts.rng ?? Math.random;
    this.mode = opts.mode ?? 'story';
    this.forcePuzzle = opts.forcePuzzle;

    // Scale dungeon dimensions by player count
    const clampedPlayers = Math.max(1, Math.min(4, playerCount));
    this.playerCount = clampedPlayers;
    const sizeConfig = DUNGEON_SIZE_BY_PLAYERS[clampedPlayers] ?? DUNGEON_SIZE_BY_PLAYERS[1];
    this.roomMinSize = sizeConfig.roomMin;
    this.roomMaxSize = sizeConfig.roomMax;
    this.minBspSize = this.roomMaxSize + 4;

    const themeFloor = opts.themeFloor ?? themeFloorOf(floor);
    const config = FLOOR_CONFIG[themeFloor] ?? FLOOR_CONFIG[1];
    const hasBoss = opts.hasBoss ?? config.hasBoss;
    // Scale room counts for multiplayer
    const extraRooms = clampedPlayers > 1 ? Math.floor(clampedPlayers * 0.5) : 0;
    const targetMin = config.roomCountMin + extraRooms;
    const targetMax = config.roomCountMax + extraRooms;

    const wanted: LayoutId = opts.layout ?? pickLayout(themeFloor, this.rng);
    let layout = wanted;
    for (let attempt = 0; attempt < TOTAL_ATTEMPTS; attempt++) {
      // A stubborn archetype falls back to the layout that has shipped for years.
      if (attempt >= ARCHETYPE_ATTEMPTS && wanted !== 'gauntlet') layout = 'classic';
      const size = layout === 'gauntlet' ? this.roomMaxSize + 3 + 26 : sizeConfig.size;
      this.dungeonWidth = size;
      this.dungeonHeight = size;
      if (this.build(layout, themeFloor, hasBoss, targetMin, targetMax, attempt < STRICT_WIDTH_ATTEMPTS)) break;
    }

    const floorDifficulty: FloorDifficulty = {
      hpMultiplier: config.hpMultiplier,
      attackMultiplier: config.attackMultiplier,
      hasBoss,
      floor,
    };

    return {
      tiles: this.tiles,
      rooms: this.rooms,
      floorDifficulty,
      width: this.dungeonWidth,
      height: this.dungeonHeight,
      layout,
    };
  }

  // ------------------------------------------------------------------------
  // Pipeline
  // ------------------------------------------------------------------------

  /** One full generation attempt. Returns false if the result fails validation. */
  private build(layout: LayoutId, themeFloor: number, hasBoss: boolean, targetMin: number, targetMax: number, strictWidth = false): boolean {
    this.tiles = [];
    this.rooms = [];
    this.nextRoomId = 0;
    this.nooks = [];
    for (let y = 0; y < this.dungeonHeight; y++) {
      const row: TileType[] = [];
      for (let x = 0; x < this.dungeonWidth; x++) row.push('void');
      this.tiles.push(row);
    }

    let plan: Plan;
    switch (layout) {
      case 'cavern': plan = this.layoutCavern(targetMin, targetMax); break;
      case 'hall': plan = this.layoutHall(targetMin, targetMax); break;
      case 'labyrinth': plan = this.layoutLabyrinth(targetMin, targetMax, hasBoss); break;
      case 'islands': plan = this.layoutIslands(targetMin, targetMax); break;
      case 'ring': plan = this.layoutRing(targetMin, targetMax); break;
      case 'gauntlet': plan = this.layoutGauntlet(); break;
      default: plan = this.layoutClassic(targetMin, targetMax); break;
    }
    if (this.rooms.length < 3) return false;
    // A scatter layout that could not fit its rooms tries again rather than
    // shipping a half-empty floor (the ring is capped by its grid, the gauntlet is three rooms).
    if (layout !== 'classic' && layout !== 'ring' && layout !== 'gauntlet' && this.rooms.length < targetMin - 1) return false;

    // Corridors run centre to centre, so the centre must be open whatever the
    // room's inner shape turned out to be.
    for (const room of this.rooms) this.openCenter(room);
    for (const [a, b] of plan.edges) {
      const ra = this.rooms[a];
      const rb = this.rooms[b];
      if (!ra || !rb) continue;
      if (plan.corridor === 'winding') this.carveWindingTunnel(ra.centerX, ra.centerY, rb.centerX, rb.centerY);
      else this.carveCorridor(ra.centerX, ra.centerY, rb.centerX, rb.centerY);
    }

    // The start room is always rooms[0] with id 0, as the rest of the game assumes.
    let bossIdx = plan.bossIdx;
    const forced = new Map<DungeonRoom, RoomCategory>();
    if (plan.forced) for (const [idx, cat] of plan.forced) forced.set(this.rooms[idx], cat);
    if (plan.startIdx !== 0) {
      const tmp = this.rooms[0];
      this.rooms[0] = this.rooms[plan.startIdx];
      this.rooms[plan.startIdx] = tmp;
      if (bossIdx === 0) bossIdx = plan.startIdx;
      else if (bossIdx === plan.startIdx) bossIdx = 0;
    }
    for (let i = 0; i < this.rooms.length; i++) this.rooms[i].id = i;

    this.repairConnectivity();

    const start = this.rooms[0];
    start.isStartRoom = true;
    start.category = 'start';
    start.cleared = true;

    let bossRoom: DungeonRoom | null = null;
    if (hasBoss) {
      bossRoom = this.chooseBossRoom(bossIdx);
      if (!bossRoom) return false;
      bossRoom.isBossRoom = true;
      bossRoom.category = 'boss';
    }

    if (layout === 'islands') this.floodSea(hazardForFloor(themeFloor)?.type === 'lava' ? 'lava' : 'water');

    this.narrowDoorways();
    // Narrowing leaves wall stubs where a corridor ran along a room's edge, and an
    // L's elbow can graze a corner: widen any squeeze back to a corridor's width,
    // then narrow the mouths again (widening may have lengthened a doorway).
    for (let round = 0; round < 3 && this.widenCorridors(); round++) this.narrowDoorways();
    this.markDoors();
    this.removeUnreachable();

    // The exit room (boss chamber, or the room that will hold the stairs) is
    // never handed a special category.
    if (!plan.skipSpecials) this.designateSpecialRooms(hasBoss, themeFloor, bossRoom ?? this.exitRoom());
    for (const [room, cat] of forced) {
      if (room.isStartRoom || room.isBossRoom) continue;
      room.category = cat;
      if (cat === 'shrine' || cat === 'rest' || cat === 'arena') room.cleared = true;
      if (cat === 'shrine' || cat === 'arena') room.featureUsed = false;
      if (cat === 'arena') room.arenaWave = 0;
    }

    this.decorateRooms(layout);
    this.placeWalls();

    // The dry-path check runs before pools exist: lava you are forced to cross
    // is a bug, lava you may choose to cross is the hazard working.
    if (!this.validate(hasBoss)) return false;
    // A squeeze between two rooms cannot be widened; the first tries look for a floor without one.
    if (strictWidth && this.hasSqueeze()) return false;

    this.placeChests();
    this.placeNookChests();
    this.placeStairs(hasBoss);
    // After chests and stairs, so a pool can never swallow either.
    this.placeHazards(themeFloor);
    return true;
  }

  // ------------------------------------------------------------------------
  // Small helpers
  // ------------------------------------------------------------------------

  private randInt(min: number, max: number): number {
    if (max <= min) return min;
    return min + Math.floor(this.rng() * (max - min + 1));
  }

  private shuffle<T>(arr: T[]): T[] {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      const tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
    }
    return arr;
  }

  private inBounds(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.dungeonWidth && y < this.dungeonHeight;
  }

  /** Carvable area: one tile of margin is kept for the outer wall. */
  private inCarveBounds(x: number, y: number): boolean {
    return x >= 1 && y >= 1 && x < this.dungeonWidth - 1 && y < this.dungeonHeight - 1;
  }

  private setFloor(x: number, y: number): void {
    if (this.inCarveBounds(x, y)) this.tiles[y][x] = 'floor';
  }

  private inRoom(room: DungeonRoom, x: number, y: number): boolean {
    return x >= room.x && x < room.x + room.width && y >= room.y && y < room.y + room.height;
  }

  private onRoomBorder(room: DungeonRoom, x: number, y: number): boolean {
    return this.inRoom(room, x, y) && (
      x === room.x || y === room.y || x === room.x + room.width - 1 || y === room.y + room.height - 1
    );
  }

  /** BFS over tiles for which `pass` is true. */
  private flood(sx: number, sy: number, pass: (x: number, y: number, t: TileType) => boolean): Uint8Array {
    const w = this.dungeonWidth;
    const h = this.dungeonHeight;
    const seen = new Uint8Array(w * h);
    if (!this.inBounds(sx, sy) || !pass(sx, sy, this.tiles[sy][sx])) return seen;
    const queue: number[] = [sy * w + sx];
    seen[sy * w + sx] = 1;
    for (let head = 0; head < queue.length; head++) {
      const cur = queue[head];
      const cx = cur % w;
      const cy = (cur - cx) / w;
      for (const [dx, dy] of DIRS4) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const idx = ny * w + nx;
        if (seen[idx] || !pass(nx, ny, this.tiles[ny][nx])) continue;
        seen[idx] = 1;
        queue.push(idx);
      }
    }
    return seen;
  }

  private roomsOverlap(x: number, y: number, w: number, h: number, gap: number): boolean {
    for (const room of this.rooms) {
      if (
        x < room.x + room.width + gap &&
        x + w + gap > room.x &&
        y < room.y + room.height + gap &&
        y + h + gap > room.y
      ) return true;
    }
    return false;
  }

  /** Drop a room of the given size at a random free spot. Returns its index, or -1. */
  private scatterRoom(w: number, h: number, gap: number): number {
    const maxX = this.dungeonWidth - w - 2;
    const maxY = this.dungeonHeight - h - 2;
    if (maxX < 2 || maxY < 2) return -1;
    for (let attempt = 0; attempt < 220; attempt++) {
      const x = this.randInt(2, maxX);
      const y = this.randInt(2, maxY);
      if (this.roomsOverlap(x, y, w, h, gap)) continue;
      this.carveRoom(x, y, w, h);
      return this.rooms.length - 1;
    }
    return -1;
  }

  /** Minimum spanning tree over room centres, plus a few loops so a floor is not a single line. */
  private spanningEdges(extraLoopChance: number): Array<[number, number]> {
    const n = this.rooms.length;
    const edges: Array<[number, number]> = [];
    if (n < 2) return edges;
    const dist = (a: number, b: number): number => {
      const dx = this.rooms[a].centerX - this.rooms[b].centerX;
      const dy = this.rooms[a].centerY - this.rooms[b].centerY;
      return dx * dx + dy * dy;
    };
    const inTree = new Uint8Array(n);
    inTree[0] = 1;
    for (let added = 1; added < n; added++) {
      let bestA = -1;
      let bestB = -1;
      let best = Infinity;
      for (let a = 0; a < n; a++) {
        if (!inTree[a]) continue;
        for (let b = 0; b < n; b++) {
          if (inTree[b]) continue;
          const d = dist(a, b);
          if (d < best) { best = d; bestA = a; bestB = b; }
        }
      }
      if (bestB < 0) break;
      inTree[bestB] = 1;
      edges.push([bestA, bestB]);
    }
    // Loops: join each room to its second-nearest neighbour now and then.
    for (let a = 0; a < n; a++) {
      if (this.rng() >= extraLoopChance) continue;
      let best = -1;
      let bestD = Infinity;
      for (let b = 0; b < n; b++) {
        if (b === a) continue;
        if (edges.some(([p, q]) => (p === a && q === b) || (p === b && q === a))) continue;
        const d = dist(a, b);
        if (d < bestD) { bestD = d; best = b; }
      }
      if (best >= 0) edges.push([a, best]);
    }
    return edges;
  }


  /** Index of the smallest room — a sensible place to start a floor. */
  private smallestRoom(): number {
    let best = 0;
    let bestArea = Infinity;
    for (let i = 0; i < this.rooms.length; i++) {
      const area = this.rooms[i].width * this.rooms[i].height;
      if (area < bestArea) { bestArea = area; best = i; }
    }
    return best;
  }

  // ------------------------------------------------------------------------
  // Layout: classic (BSP rooms and corridors)
  // ------------------------------------------------------------------------

  private layoutClassic(targetMin: number, targetMax: number): Plan {
    const root: BSPNode = {
      x: 1,
      y: 1,
      width: this.dungeonWidth - 2,
      height: this.dungeonHeight - 2,
      left: null,
      right: null,
      room: null,
    };

    this.splitNode(root, 0);
    this.createRooms(root);

    // If we didn't get enough rooms, force rooms into leaf nodes that have none.
    if (this.rooms.length < targetMin) this.forceCreateRooms(root);

    // Trim to max. The dropped rooms' tiles were already carved, so uncarve them —
    // otherwise they stay as walkable floor belonging to no room.
    if (this.rooms.length > targetMax) {
      for (let i = targetMax; i < this.rooms.length; i++) this.uncarveRoom(this.rooms[i]);
      this.rooms = this.rooms.slice(0, targetMax);
    }

    if (this.rooms.length < targetMin) this.addExtraRooms(targetMin - this.rooms.length);

    // Inner shapes: L, T, cross and clipped-corner rooms.
    for (const room of this.rooms) this.shapeRoom(room, this.pickShape(room));

    // Each room joins the next one in the list.
    const edges: Array<[number, number]> = [];
    for (let i = 0; i < this.rooms.length - 1; i++) edges.push([i, i + 1]);
    return { edges, corridor: 'straight', startIdx: 0 };
  }

  private splitNode(node: BSPNode, depth: number): void {
    if (depth > 5) return;

    const canSplitH = node.height >= this.minBspSize * 2;
    const canSplitV = node.width >= this.minBspSize * 2;

    if (!canSplitH && !canSplitV) return;

    let splitHorizontally: boolean;
    if (canSplitH && canSplitV) {
      splitHorizontally = node.height > node.width ? true : node.width > node.height ? false : this.rng() > 0.5;
    } else {
      splitHorizontally = canSplitH;
    }

    const span = splitHorizontally ? node.height : node.width;
    const minSplit = this.minBspSize;
    const maxSplit = span - this.minBspSize;
    if (minSplit > maxSplit) return;
    const split = minSplit + Math.floor(this.rng() * (maxSplit - minSplit + 1));

    if (splitHorizontally) {
      node.left = { x: node.x, y: node.y, width: node.width, height: split, left: null, right: null, room: null };
      node.right = { x: node.x, y: node.y + split, width: node.width, height: node.height - split, left: null, right: null, room: null };
    } else {
      node.left = { x: node.x, y: node.y, width: split, height: node.height, left: null, right: null, room: null };
      node.right = { x: node.x + split, y: node.y, width: node.width - split, height: node.height, left: null, right: null, room: null };
    }

    this.splitNode(node.left, depth + 1);
    this.splitNode(node.right, depth + 1);
  }

  private createRooms(node: BSPNode): void {
    if (node.left !== null && node.right !== null) {
      this.createRooms(node.left);
      this.createRooms(node.right);
      return;
    }

    // Leaf node — create a room
    const roomWidth = this.roomMinSize + Math.floor(this.rng() * (Math.min(this.roomMaxSize, node.width - 2) - this.roomMinSize + 1));
    const roomHeight = this.roomMinSize + Math.floor(this.rng() * (Math.min(this.roomMaxSize, node.height - 2) - this.roomMinSize + 1));

    if (roomWidth < this.roomMinSize || roomHeight < this.roomMinSize) return;

    const roomX = node.x + 1 + Math.floor(this.rng() * Math.max(1, node.width - roomWidth - 2));
    const roomY = node.y + 1 + Math.floor(this.rng() * Math.max(1, node.height - roomHeight - 2));

    node.room = { x: roomX, y: roomY, width: roomWidth, height: roomHeight };

    this.carveRoom(roomX, roomY, roomWidth, roomHeight);
  }

  private forceCreateRooms(node: BSPNode): void {
    if (node.left !== null && node.right !== null) {
      this.forceCreateRooms(node.left);
      this.forceCreateRooms(node.right);
      return;
    }

    if (node.room !== null) return;

    const roomWidth = Math.min(this.roomMinSize, node.width - 2);
    const roomHeight = Math.min(this.roomMinSize, node.height - 2);

    if (roomWidth < 5 || roomHeight < 5) return;

    const roomX = node.x + 1;
    const roomY = node.y + 1;

    node.room = { x: roomX, y: roomY, width: roomWidth, height: roomHeight };
    this.carveRoom(roomX, roomY, roomWidth, roomHeight);
  }

  private addExtraRooms(count: number): void {
    for (let i = 0; i < count; i++) {
      const roomWidth = this.roomMinSize + Math.floor(this.rng() * 3);
      const roomHeight = this.roomMinSize + Math.floor(this.rng() * 3);
      const roomX = 3 + Math.floor(this.rng() * (this.dungeonWidth - roomWidth - 6));
      const roomY = 3 + Math.floor(this.rng() * (this.dungeonHeight - roomHeight - 6));
      if (!this.roomsOverlap(roomX, roomY, roomWidth, roomHeight, 2)) {
        this.carveRoom(roomX, roomY, roomWidth, roomHeight);
      }
    }
  }

  // ------------------------------------------------------------------------
  // Layout: cavern (cellular-automata caves joined by winding tunnels)
  // ------------------------------------------------------------------------

  private layoutCavern(targetMin: number, targetMax: number): Plan {
    const want = this.randInt(targetMin, targetMax);
    for (let i = 0; i < want; i++) {
      // Caves are roomier than built rooms: the automaton eats about a third.
      const w = this.randInt(this.roomMinSize + 2, this.roomMaxSize + 3);
      const h = this.randInt(this.roomMinSize + 2, this.roomMaxSize + 3);
      if (this.scatterRoom(w, h, 3) < 0) this.scatterRoom(this.roomMinSize + 1, this.roomMinSize + 1, 3);
    }
    for (const room of this.rooms) this.caveShape(room);
    return { edges: this.spanningEdges(0.25), corridor: 'winding', startIdx: this.smallestRoom() };
  }

  /**
   * Turn a carved rectangle into a cave blob: random fill weighted toward the
   * rim, three rounds of the 4-5 rule, then keep only what connects to the centre.
   */
  private caveShape(room: DungeonRoom): void {
    const w = room.width;
    const h = room.height;
    let grid = new Uint8Array(w * h); // 1 = rock
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const rim = Math.min(x, y, w - 1 - x, h - 1 - y);
        const p = rim === 0 ? 0.72 : rim === 1 ? 0.45 : 0.3;
        grid[y * w + x] = this.rng() < p ? 1 : 0;
      }
    }
    const cx = room.centerX - room.x;
    const cy = room.centerY - room.y;
    const clearCenter = (g: Uint8Array): void => {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const x = cx + dx;
          const y = cy + dy;
          if (x >= 0 && y >= 0 && x < w && y < h) g[y * w + x] = 0;
        }
      }
    };
    clearCenter(grid);
    for (let iter = 0; iter < 3; iter++) {
      const next = new Uint8Array(w * h);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          let rock = 0;
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              if (dx === 0 && dy === 0) continue;
              const nx = x + dx;
              const ny = y + dy;
              // Outside the rectangle counts as rock, which rounds the corners.
              if (nx < 0 || ny < 0 || nx >= w || ny >= h || grid[ny * w + nx]) rock++;
            }
          }
          next[y * w + x] = rock >= 5 ? 1 : rock <= 2 ? 0 : grid[y * w + x];
        }
      }
      grid = next;
      clearCenter(grid);
    }
    // Keep the region connected to the centre.
    const keep = new Uint8Array(w * h);
    const queue: number[] = [cy * w + cx];
    keep[cy * w + cx] = 1;
    for (let head = 0; head < queue.length; head++) {
      const cur = queue[head];
      const x = cur % w;
      const y = (cur - x) / w;
      for (const [dx, dy] of DIRS4) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const idx = ny * w + nx;
        if (keep[idx] || grid[idx]) continue;
        keep[idx] = 1;
        queue.push(idx);
      }
    }
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (!keep[y * w + x]) this.tiles[room.y + y][room.x + x] = 'void';
      }
    }
  }

  /** A tunnel that wanders toward its target instead of taking the L. Always CORRIDOR_WIDTH tiles wide. */
  private carveWindingTunnel(x1: number, y1: number, x2: number, y2: number): void {
    let x = x1;
    let y = y1;
    const maxSteps = (Math.abs(x2 - x1) + Math.abs(y2 - y1)) * 4 + 20;
    const lo = -Math.floor((CORRIDOR_WIDTH - 1) / 2);
    const hi = lo + CORRIDOR_WIDTH - 1;
    const dig = (): void => {
      for (let dy = lo; dy <= hi; dy++) for (let dx = lo; dx <= hi; dx++) this.setFloor(x + dx, y + dy);
    };
    dig();
    for (let step = 0; step < maxSteps && (x !== x2 || y !== y2); step++) {
      const dx = x2 - x;
      const dy = y2 - y;
      const roll = this.rng();
      if (roll < 0.3) {
        // Wander sideways.
        if (this.rng() < 0.5) x += this.rng() < 0.5 ? 1 : -1;
        else y += this.rng() < 0.5 ? 1 : -1;
      } else if (dx !== 0 && (dy === 0 || this.rng() < Math.abs(dx) / (Math.abs(dx) + Math.abs(dy)))) {
        x += Math.sign(dx);
      } else if (dy !== 0) {
        y += Math.sign(dy);
      }
      x = Math.max(1 - lo, Math.min(this.dungeonWidth - 2 - hi, x));
      y = Math.max(1 - lo, Math.min(this.dungeonHeight - 2 - hi, y));
      dig();
    }
    // Ran out of patience: finish in a straight line so the link is guaranteed.
    if (x !== x2 || y !== y2) this.carveCorridor(x, y, x2, y2);
  }

  // ------------------------------------------------------------------------
  // Layout: great hall (a few very large pillared rooms and side chapels)
  // ------------------------------------------------------------------------

  private layoutHall(targetMin: number, targetMax: number): Plan {
    const size = this.dungeonWidth;
    const hallCount = size >= 64 ? 3 : 2;
    for (let i = 0; i < hallCount; i++) {
      const long = this.randInt(this.roomMaxSize + 4, this.roomMaxSize + 8);
      const short = this.randInt(this.roomMaxSize + 1, this.roomMaxSize + 4);
      const wide = this.rng() < 0.5;
      this.scatterRoom(wide ? long : short, wide ? short : long, 3);
    }
    // Side chapels: small rooms that take the shrine, the fountain and the loot.
    const want = Math.max(targetMin, this.randInt(targetMin, targetMax) - 1);
    for (let i = this.rooms.length; i < want; i++) {
      const w = this.randInt(5, Math.max(6, this.roomMinSize));
      const h = this.randInt(5, Math.max(6, this.roomMinSize));
      this.scatterRoom(w, h, 2);
    }
    // Start in a chapel, not in the middle of a hall.
    return { edges: this.spanningEdges(0.2), corridor: 'straight', startIdx: this.smallestRoom() };
  }

  // ------------------------------------------------------------------------
  // Layout: labyrinth (maze of corridor-wide passages, crypt cells, dead-end nooks)
  // ------------------------------------------------------------------------

  private layoutLabyrinth(targetMin: number, targetMax: number, hasBoss: boolean): Plan {
    const P = MAZE_PITCH;
    // The last cell's far edge sits at P * cols: keep it inside the border wall.
    const cols = Math.floor((this.dungeonWidth - 3) / P);
    const rows = Math.floor((this.dungeonHeight - 3) / P);
    const FREE = 0, ROOM = 1, PATH = 2;
    const cell = new Uint8Array(cols * rows);
    const tileX = (i: number): number => 2 + P * i;
    const tileY = (j: number): number => 2 + P * j;
    const big = this.dungeonWidth >= 78;

    // --- crypt cells, snapped to the maze grid ---
    type Block = { ci: number; cj: number; cw: number; ch: number };
    const blocks: Block[] = [];
    const placeBlock = (cw: number, ch: number): boolean => {
      for (let attempt = 0; attempt < 160; attempt++) {
        const ci = this.randInt(0, cols - cw);
        const cj = this.randInt(0, rows - ch);
        let free = true;
        // One free cell all round, so a passage can always run between two rooms.
        for (let j = cj - 1; j <= cj + ch && free; j++) {
          for (let i = ci - 1; i <= ci + cw; i++) {
            if (i < 0 || j < 0 || i >= cols || j >= rows) continue;
            if (cell[j * cols + i] !== FREE) { free = false; break; }
          }
        }
        if (!free) continue;
        for (let j = cj; j < cj + ch; j++) for (let i = ci; i < ci + cw; i++) cell[j * cols + i] = ROOM;
        blocks.push({ ci, cj, cw, ch });
        this.carveRoom(tileX(ci), tileY(cj), P * cw - 1, P * ch - 1);
        return true;
      }
      return false;
    };

    let bossIdx: number | undefined;
    if (hasBoss) {
      // In cells of MAZE_PITCH: the crypt keeps about the tile size it had on the old two-wide grid.
      const b = big ? 4 : 3;
      if (placeBlock(b, b)) bossIdx = this.rooms.length - 1;
    }
    const want = this.randInt(targetMin, targetMax);
    const lo = 2;
    const hi = big ? 3 : 2;
    for (let i = this.rooms.length; i < want; i++) {
      if (!placeBlock(this.randInt(lo, hi), this.randInt(lo, hi))) placeBlock(lo, lo);
    }

    // --- maze over the free cells (iterative depth-first) ---
    const degree = new Uint8Array(cols * rows);
    const links = new Set<number>(); // a * cells + b, a < b
    const total = cols * rows;
    const linkKey = (a: number, b: number): number => (a < b ? a * total + b : b * total + a);
    const W = P - 1; // passage width
    const digCell = (c: number, t: TileType): void => {
      const x = tileX(c % cols);
      const y = tileY(Math.floor(c / cols));
      for (let dy = 0; dy < W; dy++) for (let dx = 0; dx < W; dx++) {
        if (this.inCarveBounds(x + dx, y + dy)) this.tiles[y + dy][x + dx] = t;
      }
    };
    const digLink = (a: number, b: number, t: TileType): void => {
      const lo2 = Math.min(a, b);
      const hi2 = Math.max(a, b);
      const x = tileX(lo2 % cols);
      const y = tileY(Math.floor(lo2 / cols));
      if (hi2 - lo2 === 1) {
        for (let dy = 0; dy < W; dy++) if (this.inCarveBounds(x + W, y + dy)) this.tiles[y + dy][x + W] = t;
      } else {
        for (let dx = 0; dx < W; dx++) if (this.inCarveBounds(x + dx, y + W)) this.tiles[y + W][x + dx] = t;
      }
    };
    const connect = (a: number, b: number): void => {
      const key = linkKey(a, b);
      if (links.has(key)) return;
      links.add(key);
      degree[a]++;
      degree[b]++;
      digLink(a, b, 'floor');
    };
    const neighbours = (c: number): number[] => {
      const i = c % cols;
      const j = Math.floor(c / cols);
      const out: number[] = [];
      if (i > 0) out.push(c - 1);
      if (i < cols - 1) out.push(c + 1);
      if (j > 0) out.push(c - cols);
      if (j < rows - 1) out.push(c + cols);
      return out;
    };

    for (let seed = 0; seed < total; seed++) {
      if (cell[seed] !== FREE) continue;
      cell[seed] = PATH;
      digCell(seed, 'floor');
      const stack: number[] = [seed];
      while (stack.length > 0) {
        const cur = stack[stack.length - 1];
        const options = neighbours(cur).filter((n) => cell[n] === FREE);
        if (options.length === 0) { stack.pop(); continue; }
        const next = options[Math.floor(this.rng() * options.length)];
        cell[next] = PATH;
        digCell(next, 'floor');
        connect(cur, next);
        stack.push(next);
      }
    }

    // A few loops, so the maze has more than one way through.
    for (let c = 0; c < total; c++) {
      if (cell[c] !== PATH) continue;
      for (const n of neighbours(c)) {
        if (n > c && cell[n] === PATH && this.rng() < 0.07) connect(c, n);
      }
    }

    // --- join every room to the passages next to it ---
    const anchor = new Uint8Array(total);
    for (let r = 0; r < blocks.length; r++) {
      const b = blocks[r];
      type Mouth = { c: number; side: number; i: number; j: number };
      const mouths: Mouth[] = [];
      for (let j = b.cj; j < b.cj + b.ch; j++) {
        if (b.ci > 0 && cell[j * cols + b.ci - 1] === PATH) mouths.push({ c: j * cols + b.ci - 1, side: 3, i: b.ci, j });
        if (b.ci + b.cw < cols && cell[j * cols + b.ci + b.cw] === PATH) mouths.push({ c: j * cols + b.ci + b.cw, side: 1, i: b.ci + b.cw - 1, j });
      }
      for (let i = b.ci; i < b.ci + b.cw; i++) {
        if (b.cj > 0 && cell[(b.cj - 1) * cols + i] === PATH) mouths.push({ c: (b.cj - 1) * cols + i, side: 0, i, j: b.cj });
        if (b.cj + b.ch < rows && cell[(b.cj + b.ch) * cols + i] === PATH) mouths.push({ c: (b.cj + b.ch) * cols + i, side: 2, i, j: b.cj + b.ch - 1 });
      }
      this.shuffle(mouths);
      const count = r === bossIdx ? 1 : this.rng() < 0.55 ? 2 : 1;
      for (let k = 0; k < count && k < mouths.length; k++) {
        const m = mouths[k];
        anchor[m.c] = 1;
        degree[m.c]++;
        const x = tileX(m.i);
        const y = tileY(m.j);
        // Open the one-tile wall between the room's edge cell and the passage.
        for (let k = 0; k < W; k++) {
          if (m.side === 3) this.setFloor(x - 1, y + k);
          else if (m.side === 1) this.setFloor(x + W, y + k);
          else if (m.side === 0) this.setFloor(x + k, y - 1);
          else this.setFloor(x + k, y + W);
        }
      }
    }

    // --- prune most dead ends; what is left are short nooks ---
    for (let pass = 0; pass < 10; pass++) {
      for (let c = 0; c < total; c++) {
        if (cell[c] !== PATH || anchor[c] || degree[c] > 1) continue;
        if (this.rng() > 0.8) continue;
        cell[c] = FREE;
        digCell(c, 'void');
        for (const n of neighbours(c)) {
          const key = linkKey(c, n);
          if (!links.has(key)) continue;
          links.delete(key);
          digLink(c, n, 'void');
          degree[n]--;
        }
        degree[c] = 0;
      }
    }
    for (let c = 0; c < total; c++) {
      if (cell[c] === PATH && !anchor[c] && degree[c] === 1) {
        this.nooks.push({ x: tileX(c % cols), y: tileY(Math.floor(c / cols)) });
      }
    }

    let startIdx = this.smallestRoom();
    if (startIdx === bossIdx) startIdx = bossIdx === 0 ? 1 : 0;
    return { edges: [], corridor: 'straight', startIdx, bossIdx };
  }

  // ------------------------------------------------------------------------
  // Layout: islands (walled platforms in a lake of water or lava, with bridges)
  // ------------------------------------------------------------------------

  private layoutIslands(targetMin: number, targetMax: number): Plan {
    const want = this.randInt(targetMin, targetMax);
    for (let i = 0; i < want; i++) {
      // +2 because the outer ring becomes the platform's parapet.
      const w = this.randInt(this.roomMinSize + 2, this.roomMaxSize + 1);
      const h = this.randInt(this.roomMinSize + 2, this.roomMaxSize + 1);
      if (this.scatterRoom(w, h, 4) < 0) this.scatterRoom(this.roomMinSize + 2, this.roomMinSize + 2, 3);
    }
    // Parapet: the platform is sealed by its own wall; bridges cut the doorways.
    for (const room of this.rooms) {
      for (let y = room.y; y < room.y + room.height; y++) {
        for (let x = room.x; x < room.x + room.width; x++) {
          if (this.onRoomBorder(room, x, y)) this.tiles[y][x] = 'wall';
        }
      }
    }
    return { edges: this.spanningEdges(0.3), corridor: 'straight', startIdx: this.smallestRoom() };
  }

  /** Fill the empty ground around platforms and bridges with liquid. */
  private floodSea(type: 'lava' | 'water'): void {
    const w = this.dungeonWidth;
    const h = this.dungeonHeight;
    const dist = new Int16Array(w * h).fill(-1);
    const queue: number[] = [];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (this.tiles[y][x] === 'floor') { dist[y * w + x] = 0; queue.push(y * w + x); }
      }
    }
    for (let head = 0; head < queue.length; head++) {
      const cur = queue[head];
      const d = dist[cur];
      if (d >= SEA_REACH + 1) continue;
      const cx = cur % w;
      const cy = (cur - cx) / w;
      for (const [dx, dy] of DIRS4) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const idx = ny * w + nx;
        if (dist[idx] >= 0) continue;
        dist[idx] = d + 1;
        queue.push(idx);
      }
    }
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        if (this.tiles[y][x] !== 'void') continue;
        const d = dist[y * w + x];
        if (d < 0) continue;
        // A ragged shoreline instead of a constant-width moat.
        if (d <= SEA_REACH || this.rng() < 0.4) this.tiles[y][x] = type;
      }
    }
  }

  // ------------------------------------------------------------------------
  // Layout: ring (a gallery of rooms around a central boss chamber)
  // ------------------------------------------------------------------------

  private layoutRing(targetMin: number, targetMax: number): Plan {
    const size = this.dungeonWidth;
    const n = size >= 64 ? 4 : 3;
    const cellSize = Math.floor((size - 2) / n);
    const originOf = (c: number): number => 1 + c * cellSize;

    // Outer cells, clockwise from the top-left corner.
    const ringCells: Array<{ cx: number; cy: number }> = [];
    for (let c = 0; c < n; c++) ringCells.push({ cx: c, cy: 0 });
    for (let c = 1; c < n; c++) ringCells.push({ cx: n - 1, cy: c });
    for (let c = n - 2; c >= 0; c--) ringCells.push({ cx: c, cy: n - 1 });
    for (let c = n - 2; c >= 1; c--) ringCells.push({ cx: 0, cy: c });
    const N = ringCells.length;

    // Central chamber.
    const chamber = Math.min(n === 3 ? cellSize - 4 : 2 * cellSize - 8, this.roomMaxSize + 5);
    const chamberX = Math.floor((size - chamber) / 2);
    const chamberY = Math.floor((size - chamber) / 2);
    this.carveRoom(chamberX, chamberY, chamber, chamber);
    const center = this.rooms[0];
    this.shapeRoom(center, 'octagon');

    // Which outer cells hold a room.
    const wantRooms = Math.max(4, Math.min(N, this.randInt(targetMin, targetMax) - 1));
    const order = this.shuffle(Array.from({ length: N }, (_, i) => i));
    const hasRoom = new Uint8Array(N);
    for (let i = 0; i < wantRooms; i++) hasRoom[order[i]] = 1;

    const waypoint: Array<{ x: number; y: number }> = [];
    const roomAt: number[] = [];
    const maxRoom = Math.min(this.roomMaxSize, cellSize - 3);
    for (let k = 0; k < N; k++) {
      const ox = originOf(ringCells[k].cx);
      const oy = originOf(ringCells[k].cy);
      if (hasRoom[k]) {
        const w = this.randInt(Math.min(this.roomMinSize, maxRoom), maxRoom);
        const h = this.randInt(Math.min(this.roomMinSize, maxRoom), maxRoom);
        const x = ox + 1 + this.randInt(0, Math.max(0, cellSize - 2 - w));
        const y = oy + 1 + this.randInt(0, Math.max(0, cellSize - 2 - h));
        this.carveRoom(x, y, w, h);
        const room = this.rooms[this.rooms.length - 1];
        this.shapeRoom(room, this.pickShape(room));
        this.openCenter(room);
        waypoint.push({ x: room.centerX, y: room.centerY });
        roomAt.push(this.rooms.length - 1);
      } else {
        waypoint.push({ x: ox + Math.floor(cellSize / 2), y: oy + Math.floor(cellSize / 2) });
        roomAt.push(-1);
      }
    }

    // The gallery: a closed loop through every outer cell.
    for (let k = 0; k < N; k++) {
      const a = waypoint[k];
      const b = waypoint[(k + 1) % N];
      this.carveCorridor(a.x, a.y, b.x, b.y);
    }

    // Start in one of the gallery rooms.
    const roomCells: number[] = [];
    for (let k = 0; k < N; k++) if (hasRoom[k]) roomCells.push(k);
    const startCell = roomCells[Math.floor(this.rng() * roomCells.length)];

    // One spoke into the chamber, from the cardinal cell farthest from the start.
    this.openCenter(center);
    let spoke = -1;
    let spokeD = -1;
    for (let k = 0; k < N; k++) {
      const c = ringCells[k];
      const cardinal = (c.cx > 0 && c.cx < n - 1) || (c.cy > 0 && c.cy < n - 1);
      if (!cardinal) continue;
      const dx = waypoint[k].x - waypoint[startCell].x;
      const dy = waypoint[k].y - waypoint[startCell].y;
      const d = dx * dx + dy * dy;
      if (d > spokeD) { spokeD = d; spoke = k; }
    }
    if (spoke >= 0) {
      const from = waypoint[spoke];
      const c = ringCells[spoke];
      // Enter straight through the wall facing the gallery, never around a corner.
      if (c.cy === 0 || c.cy === n - 1) {
        this.carveVerticalTunnel(from.y, center.centerY, from.x);
        this.carveHorizontalTunnel(from.x, center.centerX, center.centerY);
      } else {
        this.carveHorizontalTunnel(from.x, center.centerX, from.y);
        this.carveVerticalTunnel(from.y, center.centerY, center.centerX);
      }
    }

    return { edges: [], corridor: 'straight', startIdx: roomAt[startCell], bossIdx: 0 };
  }

  // ------------------------------------------------------------------------
  // Layout: gauntlet (Boss Koşusu — entry, shrine antechamber, boss chamber)
  // ------------------------------------------------------------------------

  private layoutGauntlet(): Plan {
    const size = this.dungeonWidth;
    const chamber = this.roomMaxSize + 3;
    const small = 7;
    // Laid out top to bottom, then mirrored / transposed for variety.
    const mid = Math.floor(size / 2);
    const rects = [
      { x: mid - Math.floor(chamber / 2), y: 2, w: chamber, h: chamber },
      { x: mid - Math.floor(small / 2) + this.randInt(-3, 3), y: 2 + chamber + 3, w: small, h: small },
      { x: mid - Math.floor(small / 2) + this.randInt(-3, 3), y: 2 + chamber + 3 + small + 3, w: small, h: small },
    ];
    const flip = this.rng() < 0.5;
    const transpose = this.rng() < 0.5;
    for (const r of rects) {
      let { x, y } = r;
      if (flip) y = size - y - r.h;
      if (transpose) { const t = x; x = y; y = t; }
      this.carveRoom(x, y, r.w, r.h);
    }
    this.shapeRoom(this.rooms[0], 'octagon');
    const forced = new Map<number, RoomCategory>([[1, 'shrine']]);
    return { edges: [[2, 1], [1, 0]], corridor: 'straight', startIdx: 2, bossIdx: 0, forced, skipSpecials: true };
  }

  // ------------------------------------------------------------------------
  // Carving
  // ------------------------------------------------------------------------

  private carveRoom(x: number, y: number, width: number, height: number): void {
    const id = this.nextRoomId++;

    for (let ry = y; ry < y + height; ry++) {
      for (let rx = x; rx < x + width; rx++) {
        if (this.inBounds(rx, ry)) this.tiles[ry][rx] = 'floor';
      }
    }

    this.rooms.push({
      id,
      x,
      y,
      width,
      height,
      centerX: Math.floor(x + width / 2),
      centerY: Math.floor(y + height / 2),
      isBossRoom: false,
      isStartRoom: false,
      category: 'normal',
      cleared: false,
      locked: false,
      wavesRemaining: 0,
      monsterIds: [],
    });
  }

  /** Return a trimmed room's carved tiles to void so no orphan floor area remains. */
  private uncarveRoom(room: DungeonRoom): void {
    for (let y = room.y; y < room.y + room.height; y++) {
      const row = this.tiles[y];
      if (!row) continue;
      for (let x = room.x; x < room.x + room.width; x++) {
        if (row[x] === 'floor') row[x] = 'void';
      }
    }
  }

  /** Guarantee a 3×3 open patch at the room centre (kept inside the border ring). */
  private openCenter(room: DungeonRoom): void {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const x = room.centerX + dx;
        const y = room.centerY + dy;
        if (!this.inRoom(room, x, y) || this.onRoomBorder(room, x, y)) continue;
        this.tiles[y][x] = 'floor';
      }
    }
  }

  private carveCorridor(x1: number, y1: number, x2: number, y2: number): void {
    // L-shaped corridor: go horizontal first, then vertical (or vice versa randomly)
    const goHorizontalFirst = this.rng() > 0.5;

    if (goHorizontalFirst) {
      this.carveHorizontalTunnel(x1, x2, y1);
      this.carveVerticalTunnel(y1, y2, x2);
    } else {
      this.carveVerticalTunnel(y1, y2, x1);
      this.carveHorizontalTunnel(x1, x2, y2);
    }
  }

  /**
   * CORRIDOR_WIDTH tiles wide, centred on the line (rooms join centre to
   * centre), and run past both ends by half a width so an L's elbow is a full
   * square rather than a pinched corner.
   */
  private carveHorizontalTunnel(x1: number, x2: number, y: number): void {
    const lo = -Math.floor((CORRIDOR_WIDTH - 1) / 2);
    const hi = lo + CORRIDOR_WIDTH - 1;
    const startX = Math.min(x1, x2) + lo;
    const endX = Math.max(x1, x2) + hi;
    for (let x = startX; x <= endX; x++) {
      for (let k = lo; k <= hi; k++) this.setFloor(x, y + k);
    }
  }

  private carveVerticalTunnel(y1: number, y2: number, x: number): void {
    const lo = -Math.floor((CORRIDOR_WIDTH - 1) / 2);
    const hi = lo + CORRIDOR_WIDTH - 1;
    const startY = Math.min(y1, y2) + lo;
    const endY = Math.max(y1, y2) + hi;
    for (let y = startY; y <= endY; y++) {
      for (let k = lo; k <= hi; k++) this.setFloor(x + k, y);
    }
  }

  // ------------------------------------------------------------------------
  // Room shapes
  // ------------------------------------------------------------------------

  private pickShape(room: DungeonRoom): 'rect' | 'L' | 'T' | 'cross' | 'octagon' {
    if (room.width < 8 || room.height < 8) return this.rng() < 0.25 && room.width >= 7 && room.height >= 7 ? 'octagon' : 'rect';
    const roll = this.rng();
    if (roll < 0.34) return 'rect';
    if (roll < 0.54) return 'L';
    if (roll < 0.68) return 'T';
    if (roll < 0.84) return 'cross';
    return 'octagon';
  }

  /**
   * Cut the rectangle down to an inner shape. Cut tiles go back to void, so the
   * wall pass frames the new outline. The centre always survives.
   */
  private shapeRoom(room: DungeonRoom, shape: 'rect' | 'L' | 'T' | 'cross' | 'octagon'): void {
    if (shape === 'rect') return;
    const { x, y, width: w, height: h } = room;
    const cut = (x0: number, y0: number, cw: number, ch: number): void => {
      for (let yy = y0; yy < y0 + ch; yy++) {
        for (let xx = x0; xx < x0 + cw; xx++) {
          if (this.inRoom(room, xx, yy)) this.tiles[yy][xx] = 'void';
        }
      }
    };
    if (shape === 'octagon') {
      const k = Math.max(1, Math.floor(Math.min(w, h) / 4));
      for (let yy = 0; yy < h; yy++) {
        for (let xx = 0; xx < w; xx++) {
          const dx = Math.min(xx, w - 1 - xx);
          const dy = Math.min(yy, h - 1 - yy);
          if (dx + dy < k) this.tiles[y + yy][x + xx] = 'void';
        }
      }
      return;
    }
    // Largest corner block that still leaves the centre 3×3 and a 3-wide arm.
    const maxCw = Math.max(2, Math.floor(w / 2) - 2);
    const maxCh = Math.max(2, Math.floor(h / 2) - 2);
    const corners: Array<[boolean, boolean]> = [[false, false], [true, false], [false, true], [true, true]];
    const cutCorner = (right: boolean, bottom: boolean, cw: number, ch: number): void => {
      cut(right ? x + w - cw : x, bottom ? y + h - ch : y, cw, ch);
    };
    if (shape === 'L') {
      const [right, bottom] = corners[Math.floor(this.rng() * 4)];
      cutCorner(right, bottom, this.randInt(2, maxCw), this.randInt(2, maxCh));
    } else if (shape === 'T') {
      const cw = this.randInt(2, Math.max(2, Math.floor(w / 3) - 1));
      const ch = this.randInt(2, maxCh);
      const side = Math.floor(this.rng() * 4);
      if (side === 0) { cutCorner(false, true, cw, ch); cutCorner(true, true, cw, ch); }
      else if (side === 1) { cutCorner(false, false, cw, ch); cutCorner(true, false, cw, ch); }
      else if (side === 2) { cutCorner(true, false, cw, ch); cutCorner(true, true, cw, ch); }
      else { cutCorner(false, false, cw, ch); cutCorner(false, true, cw, ch); }
    } else {
      const cw = this.randInt(2, Math.max(2, Math.floor(w / 3) - 1));
      const ch = this.randInt(2, Math.max(2, Math.floor(h / 3) - 1));
      for (const [right, bottom] of corners) cutCorner(right, bottom, cw, ch);
    }
  }

  // ------------------------------------------------------------------------
  // Connectivity
  // ------------------------------------------------------------------------

  /** Tunnel to any room the flood fill from the start cannot reach. */
  private repairConnectivity(): void {
    const start = this.rooms[0];
    const w = this.dungeonWidth;
    for (let iter = 0; iter < this.rooms.length + 2; iter++) {
      const seen = this.flood(start.centerX, start.centerY, (_x, _y, t) => isWalkableTile(t));
      const lost = this.rooms.find((r) => !seen[r.centerY * w + r.centerX]);
      if (!lost) return;
      let best: DungeonRoom | null = null;
      let bestD = Infinity;
      for (const r of this.rooms) {
        if (!seen[r.centerY * w + r.centerX]) continue;
        const dx = r.centerX - lost.centerX;
        const dy = r.centerY - lost.centerY;
        const d = dx * dx + dy * dy;
        if (d < bestD) { bestD = d; best = r; }
      }
      if (!best) return;
      this.carveCorridor(lost.centerX, lost.centerY, best.centerX, best.centerY);
    }
  }

  /** True if every other room is still reachable from the start with this room walled off. */
  private isLeafRoom(room: DungeonRoom): boolean {
    const start = this.rooms[0];
    const w = this.dungeonWidth;
    const seen = this.flood(start.centerX, start.centerY, (x, y, t) => isWalkableTile(t) && !this.inRoom(room, x, y));
    for (const r of this.rooms) {
      if (r === room) continue;
      if (!seen[r.centerY * w + r.centerX]) return false;
    }
    return true;
  }

  /**
   * The boss room is sealed until the rest of the floor is cleared, so nothing
   * else may depend on walking through it. Prefer the layout's own choice, then
   * the farthest room from the start.
   */
  private chooseBossRoom(preferred: number | undefined): DungeonRoom | null {
    const start = this.rooms[0];
    const candidates = this.rooms.slice(1).sort((a, b) => {
      const da = (a.centerX - start.centerX) ** 2 + (a.centerY - start.centerY) ** 2;
      const db = (b.centerX - start.centerX) ** 2 + (b.centerY - start.centerY) ** 2;
      return db - da;
    });
    if (preferred !== undefined && preferred > 0 && this.rooms[preferred]) {
      const pref = this.rooms[preferred];
      candidates.splice(candidates.indexOf(pref), 1);
      candidates.unshift(pref);
    }
    for (const room of candidates) {
      // A boss needs room to move; a crypt cell is not an arena.
      if (room.width < 7 || room.height < 7) continue;
      if (this.isLeafRoom(room)) return room;
    }
    return null;
  }

  /** Walkable pockets nobody can reach are turned back into rock. */
  private removeUnreachable(): void {
    const start = this.rooms[0];
    const w = this.dungeonWidth;
    const seen = this.flood(start.centerX, start.centerY, (_x, _y, t) => isWalkableTile(t));
    for (let y = 0; y < this.dungeonHeight; y++) {
      for (let x = 0; x < w; x++) {
        if (isWalkableTile(this.tiles[y][x]) && !seen[y * w + x]) this.tiles[y][x] = 'void';
      }
    }
  }

  /**
   * Final assertions. Liquid counts as blocked here: the guaranteed route must
   * be a dry one.
   */
  private validate(hasBoss: boolean): boolean {
    const start = this.rooms[0];
    const w = this.dungeonWidth;
    const dry = (_x: number, _y: number, t: TileType): boolean => isWalkableTile(t) && !isLiquid(t);

    const seen = this.flood(start.centerX, start.centerY, dry);
    for (const room of this.rooms) {
      if (!seen[room.centerY * w + room.centerX]) return false;
    }

    const boss = this.rooms.find((r) => r.isBossRoom);
    if (hasBoss !== !!boss) return false;
    if (boss) {
      const without = this.flood(start.centerX, start.centerY, (x, y, t) => dry(x, y, t) && !this.inRoom(boss, x, y));
      for (const room of this.rooms) {
        if (room !== boss && !without[room.centerY * w + room.centerX]) return false;
      }
    }

    // Sealing: with its doors shut, nothing walks out of a room.
    for (const room of this.rooms) {
      let doors = 0;
      for (let y = room.y; y < room.y + room.height; y++) {
        for (let x = room.x; x < room.x + room.width; x++) {
          if (this.tiles[y][x] === 'door') doors++;
        }
      }
      if (doors === 0) return false;
      const inside = this.flood(room.centerX, room.centerY, (_x, _y, t) => isWalkableTile(t) && t !== 'door');
      for (let y = 0; y < this.dungeonHeight; y++) {
        for (let x = 0; x < w; x++) {
          if (inside[y * w + x] && !this.inRoom(room, x, y)) return false;
        }
      }
    }
    return true;
  }

  // ------------------------------------------------------------------------
  // Corridor width
  // ------------------------------------------------------------------------

  /**
   * Every dry walkable tile outside the rooms should sit in a CORRIDOR_WIDTH run
   * both across and along (a passage is never a one- or two-tile squeeze). Where
   * it does not, carve the fewest void tiles that complete a run — only outside
   * every room's rectangle, so sealing and doorways keep their contract. A
   * squeeze with rooms on both sides cannot widen and stays as it is.
   * Returns whether anything was carved.
   */
  private widenCorridors(): boolean {
    const w = this.dungeonWidth;
    const h = this.dungeonHeight;
    const inAnyRoom = new Uint8Array(w * h);
    for (const room of this.rooms) {
      for (let y = room.y; y < room.y + room.height; y++) {
        for (let x = room.x; x < room.x + room.width; x++) if (this.inBounds(x, y)) inAnyRoom[y * w + x] = 1;
      }
    }
    const open = (x: number, y: number): boolean => isWalkableTile(this.tiles[y]?.[x]);
    const carvable = (x: number, y: number): boolean =>
      this.inCarveBounds(x, y) && !inAnyRoom[y * w + x] && this.tiles[y][x] === 'void';
    const N = CORRIDOR_WIDTH;
    let carvedAny = false;
    for (let pass = 0; pass < 3; pass++) {
      let carved = false;
      for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
          if (inAnyRoom[y * w + x]) continue;
          const t = this.tiles[y][x];
          if (!isWalkableTile(t) || isLiquid(t)) continue;
          for (let axis = 0; axis < 2; axis++) {
            const ax = axis === 0 ? 1 : 0;
            const ay = axis === 0 ? 0 : 1;
            // Already a full run through this tile on this axis?
            let run = 1;
            for (let k = 1; k < N && open(x - ax * k, y - ay * k); k++) run++;
            for (let k = 1; k < N && open(x + ax * k, y + ay * k); k++) run++;
            if (run >= N) continue;
            // The window through (x, y) needing the fewest carves.
            let best = -1;
            let bestCost = Infinity;
            for (let s = -(N - 1); s <= 0; s++) {
              let cost = 0;
              for (let k = 0; k < N && cost < Infinity; k++) {
                const cx = x + ax * (s + k);
                const cy = y + ay * (s + k);
                if (open(cx, cy)) continue;
                if (carvable(cx, cy)) cost++;
                else cost = Infinity;
              }
              // Prefer the centred window on a tie.
              if (cost < bestCost || (cost === bestCost && s === -Math.floor((N - 1) / 2))) { bestCost = cost; best = s; }
            }
            if (bestCost === Infinity || bestCost === 0) continue;
            for (let k = 0; k < N; k++) {
              const cx = x + ax * (best + k);
              const cy = y + ay * (best + k);
              if (!open(cx, cy)) this.tiles[cy][cx] = 'floor';
            }
            carved = true;
          }
        }
      }
      if (!carved) break;
      carvedAny = true;
    }
    // A squeeze that could not widen is usually a notch: an elbow's overshoot
    // against a room's corner, or a wandering tunnel's spur against a cave's rock.
    // It leads nowhere, so fill it rather than leave a snag — but only where the
    // ground around it stays connected without it.
    const narrow = (x: number, y: number): boolean => this.narrowAt(x, y);
    for (let pass = 0; pass < 4; pass++) {
      let filled = false;
      for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
          if (inAnyRoom[y * w + x] || this.tiles[y][x] !== 'floor' || !narrow(x, y)) continue;
          // Two open sides at most: a passage's own tiles have three (or more).
          let sides = 0;
          for (const [dx, dy] of DIRS4) if (open(x + dx, y + dy)) sides++;
          if (sides > 2 || !this.ringConnected(x, y)) continue;
          this.tiles[y][x] = 'void';
          filled = true;
        }
      }
      if (!filled) break;
      carvedAny = true;
    }
    return carvedAny;
  }

  /** Whether (x, y) lies in a walkable run shorter than CORRIDOR_WIDTH across either axis. */
  private narrowAt(x: number, y: number): boolean {
    const N = CORRIDOR_WIDTH;
    for (let axis = 0; axis < 2; axis++) {
      const ax = axis === 0 ? 1 : 0;
      const ay = axis === 0 ? 0 : 1;
      let run = 1;
      for (let k = 1; k < N && isWalkableTile(this.tiles[y - ay * k]?.[x - ax * k]); k++) run++;
      for (let k = 1; k < N && isWalkableTile(this.tiles[y + ay * k]?.[x + ax * k]); k++) run++;
      if (run < N) return true;
    }
    return false;
  }

  /** A dry corridor tile (outside every room) narrower than CORRIDOR_WIDTH. */
  private hasSqueeze(): boolean {
    for (let y = 1; y < this.dungeonHeight - 1; y++) {
      for (let x = 1; x < this.dungeonWidth - 1; x++) {
        const t = this.tiles[y][x];
        if (!isWalkableTile(t) || isLiquid(t)) continue;
        if (this.rooms.some((r) => this.inRoom(r, x, y))) continue;
        if (this.narrowAt(x, y)) return true;
      }
    }
    return false;
  }

  /**
   * Whether the walkable tiles among (x, y)'s eight neighbours form one group
   * through each other (4-adjacent), i.e. removing (x, y) cuts no path locally.
   */
  private ringConnected(x: number, y: number): boolean {
    // Ring order, clockwise from the top-left.
    const RX = [-1, 0, 1, 1, 1, 0, -1, -1];
    const RY = [-1, -1, -1, 0, 1, 1, 1, 0];
    let mask = 0;
    for (let i = 0; i < 8; i++) if (isWalkableTile(this.tiles[y + RY[i]]?.[x + RX[i]])) mask |= 1 << i;
    // A corner cell only touches (x, y) diagonally: it matters only through an
    // edge cell beside it.
    for (let i = 0; i < 8; i += 2) {
      if (!(mask & (1 << ((i + 1) % 8))) && !(mask & (1 << ((i + 7) % 8)))) mask &= ~(1 << i);
    }
    if (mask === 0) return true;
    // Flood over the ring: neighbours in ring order are 4-adjacent to each other
    // (a corner touches the edge cells beside it).
    let start = 0;
    while (!(mask & (1 << start))) start++;
    let seen = 1 << start;
    const stack = [start];
    while (stack.length > 0) {
      const i = stack.pop() as number;
      for (const j of [(i + 1) % 8, (i + 7) % 8]) {
        if (!(mask & (1 << j)) || (seen & (1 << j))) continue;
        seen |= 1 << j;
        stack.push(j);
      }
    }
    return seen === mask;
  }

  // ------------------------------------------------------------------------
  // Doors
  // ------------------------------------------------------------------------

  /**
   * A corridor that runs along a room's edge used to turn the whole edge into
   * doors. Any run of openings wider than MAX_DOOR_WIDTH keeps its best MAX_DOOR_WIDTH
   * tiles and the rest become wall stubs.
   */
  private narrowDoorways(): void {
    for (const room of this.rooms) {
      const x0 = room.x;
      const y0 = room.y;
      const x1 = room.x + room.width - 1;
      const y1 = room.y + room.height - 1;
      const sides: Array<{ len: number; at: (i: number) => [number, number] }> = [
        { len: room.width, at: (i) => [x0 + i, y0] },
        { len: room.width, at: (i) => [x0 + i, y1] },
        { len: room.height, at: (i) => [x0, y0 + i] },
        { len: room.height, at: (i) => [x1, y0 + i] },
      ];
      for (const side of sides) {
        // 0 = closed, 1 = opens onto liquid, 2 = opens onto dry ground
        const open: number[] = [];
        for (let i = 0; i < side.len; i++) {
          const [x, y] = side.at(i);
          // Any outside neighbour counts, not just this side's: a corner tile
          // opened from the other side still widens this side's doorway.
          let value = 0;
          if (isWalkableTile(this.tiles[y][x])) {
            for (const [dx, dy] of DIRS4) {
              if (this.inRoom(room, x + dx, y + dy)) continue;
              const outside = this.tiles[y + dy]?.[x + dx];
              if (isWalkableTile(outside)) value = Math.max(value, isLiquid(outside) ? 1 : 2);
            }
          }
          open.push(value);
        }
        let i = 0;
        while (i < side.len) {
          if (open[i] === 0) { i++; continue; }
          let j = i;
          while (j < side.len && open[j] !== 0) j++;
          const runLen = j - i;
          if (runLen > MAX_DOOR_WIDTH) {
            // Keep the window that faces the most dry ground, nearest the middle.
            let bestAt = i;
            let bestScore = -Infinity;
            const mid = i + (runLen - MAX_DOOR_WIDTH) / 2;
            for (let s = i; s + MAX_DOOR_WIDTH <= j; s++) {
              let score = 0;
              for (let k = 0; k < MAX_DOOR_WIDTH; k++) score += open[s + k] * 10;
              score -= Math.abs(s - mid) * 0.1;
              if (score > bestScore) { bestScore = score; bestAt = s; }
            }
            for (let k = i; k < j; k++) {
              if (k >= bestAt && k < bestAt + MAX_DOOR_WIDTH) continue;
              const [x, y] = side.at(k);
              this.tiles[y][x] = 'wall';
            }
          }
          i = j;
        }
      }
    }
  }

  /** Every walkable border tile that touches walkable ground outside the room is a door. */
  private markDoors(): void {
    for (const room of this.rooms) {
      for (let y = room.y; y < room.y + room.height; y++) {
        for (let x = room.x; x < room.x + room.width; x++) {
          if (!this.onRoomBorder(room, x, y) || this.tiles[y][x] !== 'floor') continue;
          for (const [dx, dy] of DIRS4) {
            const nx = x + dx;
            const ny = y + dy;
            if (this.inRoom(room, nx, ny)) continue;
            if (isWalkableTile(this.tiles[ny]?.[nx])) { this.tiles[y][x] = 'door'; break; }
          }
        }
      }
    }
  }

  // ------------------------------------------------------------------------
  // Special rooms
  // ------------------------------------------------------------------------

  /** The room farthest from the start: it holds the stairs on a floor without a boss. */
  private exitRoom(): DungeonRoom {
    const startRoom = this.rooms[0];
    let maxDist = 0;
    let exit = this.rooms[this.rooms.length - 1];
    for (const room of this.rooms) {
      if (room === startRoom) continue;
      const dx = room.centerX - startRoom.centerX;
      const dy = room.centerY - startRoom.centerY;
      const dist = dx * dx + dy * dy;
      if (dist > maxDist) {
        maxDist = dist;
        exit = room;
      }
    }
    return exit;
  }

  private designateSpecialRooms(hasBoss: boolean, floor: number, bossRoom: DungeonRoom | null): void {
    let seed = floor * 2654435761 + this.playerCount * 40503;
    for (const r of this.rooms) seed = Math.imul(seed ^ (r.x * 73 + r.y * 151 + r.width * 37 + r.height * 11), 2246822519) >>> 0;
    this.puzzleRng = createRng(seed >>> 0);
    // [well] Its own stream: the well's roll must not shift the main rng (and with it
    // every later room, monster and loot roll of the floor) nor the puzzle stream.
    const wellRng = createRng((seed ^ 0x9e3779b9) >>> 0);
    if (this.rooms.length === 0) return;

    // Assign special room categories to some normal rooms (not start, not boss).
    const normalRooms: DungeonRoom[] = [];
    for (let i = 1; i < this.rooms.length; i++) {
      if (this.rooms[i] === bossRoom) continue;
      normalRooms.push(this.rooms[i]);
    }
    this.shuffle(normalRooms);
    const areas = normalRooms.map((r) => r.width * r.height).sort((a, b) => a - b);
    const median = areas.length > 0 ? areas[Math.floor(areas.length / 2)] : 0;

    // Hand out special rooms from the shuffled list, in priority order, while
    // always leaving plain combat rooms — a floor that is all set-pieces has no
    // baseline for them to stand out against.
    //
    // Floor 1 is exactly what it was (treasure / rest / trap at 3 / 4 / 5 normal
    // rooms). From floor 2 the new rooms join, and because a solo floor only has
    // three or four rooms to spend, the order rotates: even floors lead with the
    // shrine, odd floors with the arena, so every kind turns up over a run.
    const total = normalRooms.length;
    let budget = Math.max(0, total - minPlainCombatRooms(total));
    /**
     * Take the next room, preferring a small one for quiet rooms (shrine,
     * fountain, treasure) and a large one for fights (arena, champion) — in a
     * great hall that puts the altar in a chapel and the champion under the pillars.
     */
    const take = (prefer: 'small' | 'large' | null): DungeonRoom | null => {
      if (budget <= 0 || normalRooms.length === 0) return null;
      budget--;
      let at = 0;
      if (prefer) {
        const found = normalRooms.findIndex((r) => {
          const area = r.width * r.height;
          return prefer === 'small' ? area <= median : area >= median;
        });
        if (found >= 0) at = found;
      }
      return normalRooms.splice(at, 1)[0];
    };

    // Shrine: no monsters; touching the altar offers the party blessings.
    const placeShrine = (): void => {
      if (floor < SHRINE_MIN_FLOOR || this.rng() >= SHRINE_CHANCE) return;
      const room = take('small');
      if (!room) return;
      room.category = 'shrine';
      room.cleared = true;
      room.featureUsed = false;
    };
    // Arena: optional. Starts cleared so it never gates the stairs; lighting the
    // brazier is what turns it into a fight.
    const placeArena = (): void => {
      if (floor < ARENA_MIN_FLOOR || this.rng() >= ARENA_CHANCE) return;
      const room = take('large');
      if (!room) return;
      room.category = 'arena';
      room.cleared = true;
      room.featureUsed = false;
      room.arenaWave = 0;
    };
    const shrineLeads = floor % 2 === 0;
    // [well] Dilek Kuyusu: no monsters, a wish costs gold; never gates the stairs.
    const placeWell = (): void => {
      if (floor < WELL_MIN_FLOOR || wellRng() >= WELL_CHANCE) return;
      // Small floors (solo, early) have no budget left by now. Off the boss floors
      // the well then stands in the rest room: a quiet room for a quiet room
      // (the well can heal too), the fight-room count and the fountain before a
      // boss stay as they were.
      const room = take('small') ?? (hasBoss ? undefined : this.rooms.find((r) => r.category === 'rest'));
      if (!room) return;
      room.category = 'well';
      room.cleared = true;
      room.featureUsed = false;
      room.wellWishes = 0;
    };

    // Puzzle / timing room (shared/puzzles.ts): optional, starts cleared, never
    // gates the stairs. It needs a clear rectangle big enough for its kind, so it
    // takes the first room that fits rather than the next one in line.
    const placePuzzle = (chance: number): void => {
      if (budget <= 0 || this.puzzleRng() >= chance) return;
      for (let i = 0; i < normalRooms.length; i++) {
        const room = normalRooms[i];
        if (this.assignPuzzle(room, floor, null)) {
          normalRooms.splice(i, 1);
          budget--;
          return;
        }
      }
    };
    // DM_ROOM: the forced room goes first, as near the start as it fits.
    if (this.forcePuzzle) {
      const start = this.rooms[0];
      const byDistance = normalRooms.slice().sort((a, b) =>
        Math.hypot(a.centerX - start.centerX, a.centerY - start.centerY) - Math.hypot(b.centerX - start.centerX, b.centerY - start.centerY));
      for (const room of byDistance) {
        if (this.assignPuzzle(room, floor, this.forcePuzzle)) {
          normalRooms.splice(normalRooms.indexOf(room), 1);
          budget = Math.max(0, budget - 1);
          break;
        }
      }
    }
    const puzzleChance = (PUZZLE_CHANCE_BY_FLOOR[floor] ?? 0.5) * (PUZZLE_MODE_MULT[this.mode] ?? 1);

    if (shrineLeads) placeShrine(); else placeArena();
    placePuzzle(puzzleChance);
    // Treasure room: extra loot behind an elite guard.
    if (total >= 3) {
      const room = take('small');
      if (room) room.category = 'treasure';
    }
    // Champion: a named two-affix elite, only on floors that have no boss.
    if (!hasBoss && floor >= CHAMPION_MIN_FLOOR) {
      const room = take('large');
      if (room) room.category = 'champion';
    }
    if (shrineLeads) placeArena(); else placeShrine();
    // Rest room: healing fountain, no monsters.
    if (total >= 4) {
      const room = take('small');
      if (room) {
        room.category = 'rest';
        room.cleared = true; // No monsters to clear
      }
    }
    // Trap room: chip damage until cleared, extra loot.
    if (total >= 5) {
      const room = take(null);
      if (room) room.category = 'trap';
    }
    // [well] Last of the quiet rooms (9 Ara 2026): placed before the rest and trap rooms it took their slot
    // in the room budget — the fountain before the boss went missing (check:bossfight 3. kat silinme 2 → 5/32)
    // and the late floors lost a fight room (check:power k9→10 düşüşü).
    placeWell();
    // A second puzzle on the deep, crowded floors.
    if (floor >= PUZZLE_SECOND_MIN_FLOOR && this.playerCount >= 3) placePuzzle(PUZZLE_SECOND_CHANCE * (PUZZLE_MODE_MULT[this.mode] ?? 1));
  }

  /**
   * Turn `room` into a puzzle room if a clear play area of the right size fits
   * in it. The room's rectangle must keep a one-tile gap to every other room,
   * so its cross-section (spike rows, boulder lanes) never reaches a neighbour.
   */
  private assignPuzzle(room: DungeonRoom, floor: number, kind: PuzzleKind | null): boolean {
    for (const other of this.rooms) {
      if (other === room) continue;
      if (other.x <= room.x + room.width && other.x + other.width >= room.x
        && other.y <= room.y + room.height && other.y + other.height >= room.y) return false;
    }
    const area = findPlayArea(this.tiles, room);
    const chosen = kind ?? pickPuzzleKind(floor, area, this.puzzleRng);
    if (!chosen || !puzzleFits(chosen, area.w, area.h)) return false;
    const doors: number[] = [];
    for (let y = room.y; y < room.y + room.height; y++) {
      for (let x = room.x; x < room.x + room.width; x++) {
        const t = this.tiles[y]?.[x];
        if (t === 'door' || t === 'door_locked') doors.push(x, y);
      }
    }
    const layout = buildPuzzleLayout(chosen, area, room, this.puzzleRng, floor, doors);
    if (!layout) return false;
    room.category = 'puzzle';
    room.cleared = true;
    room.featureUsed = false;
    room.puzzle = layout;
    return true;
  }

  // ------------------------------------------------------------------------
  // Room interiors: pillars, colonnades, cover walls, rubble
  // ------------------------------------------------------------------------

  /**
   * Stamp wall tiles inside a room, but only where two clear floor tiles remain
   * on every side. That keeps a lane wide enough for the biggest monsters
   * (radius up to 1 tile) all the way round every obstacle, so nothing can be
   * walled in and no flood fill is needed afterwards. It also keeps obstacles
   * away from doors, walls and the centre tile where props and bosses stand.
   */
  private stampObstacle(room: DungeonRoom, cells: Array<[number, number]>): boolean {
    const isCell = (x: number, y: number): boolean => cells.some(([cx, cy]) => cx === x && cy === y);
    for (const [x, y] of cells) {
      if (!this.inRoom(room, x, y) || this.tiles[y][x] !== 'floor') return false;
      if (Math.abs(x - room.centerX) <= 1 && Math.abs(y - room.centerY) <= 1) return false;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (isCell(nx, ny)) continue;
          if (!this.inRoom(room, nx, ny) || this.tiles[ny][nx] !== 'floor') return false;
        }
      }
    }
    for (const [x, y] of cells) this.tiles[y][x] = 'wall';
    return true;
  }

  private decorateRooms(layout: LayoutId): void {
    for (const room of this.rooms) {
      // The start room is where the party lands; a boss arena needs clean
      // footing for its telegraphs to be fair.
      if (room.isStartRoom || room.isBossRoom) continue;
      // A puzzle room's play area was measured before decoration and must stay clear.
      if (room.category === 'puzzle') continue;
      const { x, y, width: w, height: h, centerX: cx, centerY: cy } = room;
      const large = w >= 13 || h >= 13;

      type Style = 'none' | 'four' | 'colonnade' | 'blocks' | 'cover' | 'rubble';
      let style: Style;
      if (layout === 'cavern') style = this.rng() < 0.75 ? 'rubble' : 'none';
      else if (layout === 'hall' && large) style = 'colonnade';
      else {
        const roll = this.rng();
        style = roll < 0.2 ? 'none' : roll < 0.45 ? 'four' : roll < 0.62 ? 'cover' : roll < 0.78 ? 'blocks' : roll < 0.9 ? 'rubble' : 'colonnade';
      }

      switch (style) {
        case 'four': {
          const inset = w >= 11 && h >= 11 && this.rng() < 0.5 ? 3 : 2;
          this.stampObstacle(room, [[x + inset, y + inset]]);
          this.stampObstacle(room, [[x + w - 1 - inset, y + inset]]);
          this.stampObstacle(room, [[x + inset, y + h - 1 - inset]]);
          this.stampObstacle(room, [[x + w - 1 - inset, y + h - 1 - inset]]);
          break;
        }
        case 'colonnade': {
          // Two rows of pillars down the long axis, three tiles apart.
          if (w >= h) {
            for (let px = x + 2; px <= x + w - 3; px += 3) {
              this.stampObstacle(room, [[px, y + 2]]);
              this.stampObstacle(room, [[px, y + h - 3]]);
            }
            if (h >= 15) for (let px = x + 3; px <= x + w - 4; px += 6) this.stampObstacle(room, [[px, cy]]);
          } else {
            for (let py = y + 2; py <= y + h - 3; py += 3) {
              this.stampObstacle(room, [[x + 2, py]]);
              this.stampObstacle(room, [[x + w - 3, py]]);
            }
            if (w >= 15) for (let py = y + 3; py <= y + h - 4; py += 6) this.stampObstacle(room, [[cx, py]]);
          }
          break;
        }
        case 'blocks': {
          // 2×2 piers in the four quadrants.
          const qx = Math.max(2, Math.floor(w / 4));
          const qy = Math.max(2, Math.floor(h / 4));
          const pier = (px: number, py: number): void => {
            if (!this.stampObstacle(room, [[px, py], [px + 1, py], [px, py + 1], [px + 1, py + 1]])) {
              this.stampObstacle(room, [[px, py]]);
            }
          };
          pier(x + qx, y + qy);
          pier(x + w - qx - 2, y + qy);
          pier(x + qx, y + h - qy - 2);
          pier(x + w - qx - 2, y + h - qy - 2);
          break;
        }
        case 'cover': {
          // Low walls either side of the centre: something to break line of sight.
          const vertical = w >= h;
          const off = vertical ? Math.max(3, Math.floor(w / 4)) : Math.max(3, Math.floor(h / 4));
          const len = (vertical ? h : w) >= 11 ? 3 : 2;
          for (const sign of [-1, 1]) {
            const cells: Array<[number, number]> = [];
            for (let k = 0; k < len; k++) {
              const t = k - Math.floor(len / 2);
              cells.push(vertical ? [cx + sign * off, cy + t] : [cx + t, cy + sign * off]);
            }
            if (!this.stampObstacle(room, cells)) this.stampObstacle(room, [cells[0]]);
          }
          break;
        }
        case 'rubble': {
          const tries = Math.max(2, Math.floor((w * h) / 22));
          for (let i = 0; i < tries; i++) {
            this.stampObstacle(room, [[this.randInt(x + 2, x + w - 3), this.randInt(y + 2, y + h - 3)]]);
          }
          break;
        }
        default: break;
      }
    }
  }

  // ------------------------------------------------------------------------
  // Chests, stairs, hazards, walls
  // ------------------------------------------------------------------------

  /** Plain floor tiles of a room that sit against a wall and away from doors and the centre. */
  private chestSpots(room: DungeonRoom): Array<{ x: number; y: number }> {
    const w = this.dungeonWidth;
    const reach = this.flood(room.centerX, room.centerY, (px, py, t) => isWalkableTile(t) && t !== 'door' && this.inRoom(room, px, py));
    const spots: Array<{ x: number; y: number }> = [];
    for (let y = room.y; y < room.y + room.height; y++) {
      for (let x = room.x; x < room.x + room.width; x++) {
        if (this.tiles[y][x] !== 'floor' || !reach[y * w + x]) continue;
        if (Math.abs(x - room.centerX) <= 1 && Math.abs(y - room.centerY) <= 1) continue;
        let againstWall = false;
        let nearDoor = false;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const t = this.tiles[y + dy]?.[x + dx];
            if (t === 'door') nearDoor = true;
            if (t === 'wall' && (dx === 0 || dy === 0)) againstWall = true;
          }
        }
        if (againstWall && !nearDoor) spots.push({ x, y });
      }
    }
    return spots;
  }

  private placeChests(): void {
    for (const room of this.rooms) {
      if (room.isStartRoom || room.isBossRoom) continue;
      // Rest rooms are a safe haven, not a payout.
      if (room.category === 'rest') continue;
      // Shrine and arena carry their own reward; a stray chest muddies the read.
      if (roomHasCenterProp(room.category)) continue;
      // So does a puzzle room (its reward chest is part of the puzzle state).
      if (room.category === 'puzzle') continue;

      // Chests are a treasure-room feature with an occasional find elsewhere —
      // one or two in every room flattened the whole economy.
      const chestCount = room.category === 'treasure'
        ? 2
        : this.rng() < 0.35 ? 1 : 0;
      if (chestCount === 0) continue;
      const spots = this.shuffle(this.chestSpots(room));
      for (let i = 0; i < chestCount && i < spots.length; i++) {
        this.tiles[spots[i].y][spots[i].x] = 'chest';
      }
    }
  }

  /** Labyrinth dead ends: some of them hide a chest, which is the reason to explore them. */
  private placeNookChests(): void {
    if (this.nooks.length === 0) return;
    this.shuffle(this.nooks);
    const max = Math.min(this.nooks.length, 2 + Math.floor(this.dungeonWidth / 24));
    let placed = 0;
    for (const nook of this.nooks) {
      if (placed >= max) break;
      if (this.tiles[nook.y]?.[nook.x] !== 'floor') continue;
      if (this.rng() < 0.7) { this.tiles[nook.y][nook.x] = 'chest'; placed++; }
    }
  }

  private placeStairs(hasBoss: boolean): void {
    if (hasBoss) return; // Boss katı — merdiven gerekmez, boss öldürünce sonraki kata geç veya zafer

    // Çıkış odası: başlangıçtan en uzak oda; merdiven merkezine konur.
    const exitRoom = this.exitRoom();
    this.tiles[exitRoom.centerY][exitRoom.centerX] = 'stairs';
  }

  /**
   * Lava and water pools.
   *
   * Both are walkable, so they add pressure rather than obstruction: lava burns
   * what stands in it, water slows. They are placed last, only on plain floor
   * tiles, so they can never cover a chest, the stairs or a doorway, and never
   * in the start room — you should not have to cross a hazard to begin.
   *
   * Pools grow by random walk from a seed tile, which gives an organic edge the
   * autotiler can read, instead of the rectangles a box fill would produce.
   */
  private placeHazards(floor: number): void {
    const spec = hazardForFloor(floor);
    if (!spec) return;

    for (const room of this.rooms) {
      if (room.isStartRoom) continue;
      // A boss arena needs clean footing for its telegraphs to be fair.
      if (room.isBossRoom) continue;
      // The altar / brazier stands on the centre tile and must stay reachable.
      if (roomHasCenterProp(room.category)) continue;
      // Puzzle pieces sit on plain floor; a pool would hide or swallow them.
      if (room.category === 'puzzle') continue;
      if (this.rng() > spec.roomChance) continue;

      const pools = 1 + Math.floor(this.rng() * spec.maxPools);
      for (let p = 0; p < pools; p++) {
        // Seed away from the walls so a pool never reaches a doorway.
        const sx = room.x + 2 + Math.floor(this.rng() * Math.max(1, room.width - 4));
        const sy = room.y + 2 + Math.floor(this.rng() * Math.max(1, room.height - 4));
        if (this.tiles[sy]?.[sx] !== 'floor') continue;

        let cx = sx;
        let cy = sy;
        const size = spec.minSize + Math.floor(this.rng() * (spec.maxSize - spec.minSize + 1));
        for (let i = 0; i < size; i++) {
          // Two tiles clear of the room border. Doorways are carved on that
          // border, and a pool sitting right inside one means stepping out of a
          // corridor straight into lava with no chance to see it first.
          if (
            cy > room.y + 1 && cy < room.y + room.height - 2 &&
            cx > room.x + 1 && cx < room.x + room.width - 2 &&
            this.tiles[cy]?.[cx] === 'floor'
          ) {
            this.tiles[cy][cx] = spec.type;
          }
          // Random walk to the next tile in the pool.
          if (this.rng() < 0.5) cx += this.rng() < 0.5 ? 1 : -1;
          else cy += this.rng() < 0.5 ? 1 : -1;
        }
      }
    }
  }

  private placeWalls(): void {
    // Every void tile that touches something walkable becomes a wall.
    const wallPositions: Array<{ x: number; y: number }> = [];

    for (let y = 0; y < this.dungeonHeight; y++) {
      for (let x = 0; x < this.dungeonWidth; x++) {
        if (!isWalkableTile(this.tiles[y][x])) continue;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const ny = y + dy;
            const nx = x + dx;
            if (this.inBounds(nx, ny) && this.tiles[ny][nx] === 'void') {
              wallPositions.push({ x: nx, y: ny });
            }
          }
        }
      }
    }

    for (const pos of wallPositions) {
      this.tiles[pos.y][pos.x] = 'wall';
    }
  }
}
