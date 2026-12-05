/**
 * Bulmaca ve zamanlama odaları — sunucusuz: `npm run check:puzzles`
 *
 * 1. Yerleşim: her kat × oyuncu sayısı × tohum için üretilen her bulmaca odası
 *    sözleşmeye uyar (dikdörtgen oyun alanı hepsi zemin, parçalar alanın içinde
 *    ve ayrı karolarda, oda baştan temiz, içinde sandık / havuz yok) ve kâğıt
 *    üstünde çözülür (Taş İtme için sokoban araması, Işık Aynası için bütün
 *    yönler, Çöken Zemin için deliksiz yol, Kaya Yağmuru için ileriye bakan kaçış).
 * 2. Tohumlu modlar: Günlük / Haftalık Sefer'de aynı gün aynı bulmaca odaları.
 * 3. Gerçek GameRoom'da (Socket.IO yerine kayıt tutan bir taklit) her tür,
 *    DM_ROOM ile başlangıcın yanına konup senaryolu bir oyuncuyla baştan sona
 *    çözülür: yürür, taşa basar, kuralı uygular. 1-4 oyuncu, botlu ve botsuz.
 * 4. Başarısızlık katı kilitlemez: her tür bilerek kaybedilir; oda temiz kalır,
 *    botlar serbest kalır, merdiven kullanılabilir.
 * 5. Botlar bulmacayı bozmaz: başlatmaz, karolara / bloklara etki etmez,
 *    süren zamanlama odasından çıkar, Basınç Taşları'nda boştaki taşı tutar.
 *
 * Math.random tohumlu; bir hata aynı tohumla yeniden üretilir (`PUZZLE_SEED=n`,
 * `PUZZLE_DEBUG=1` takılan odanın haritasını ve oyuncu konumlarını döker).
 */
import type { Server, Socket } from 'socket.io';
import { GameRoom } from '../server/GameRoom';
import { DungeonGenerator } from '../server/dungeon/DungeonGenerator';
import { solveBlocks } from '../server/PuzzleLayouts';
import type { PuzzleDirector } from '../server/PuzzleDirector';
import type { Player } from '../server/entities/Player';
import type { BotController } from '../server/BotController';
import type { Monster } from '../server/entities/Monster';
import {
  PUZZLE_ACTIVE, PUZZLE_FAILED, PUZZLE_IDLE, PUZZLE_INFO, PUZZLE_KINDS, PUZZLE_WON,
  PUZZLE_MAX_MISSES, MEMORY_STEP_TICKS, BOULDER_RADIUS, TURRET_PARRY_RANGE,
  FOOT_DX, FOOT_DY, TICK_RATE,
  beamHitsCrystal, boulderCount, boulderPhase, boulderX, boulderY, collapseHole, collapseState,
  courseLength, courseU, courseWidth, courseX, courseY, createRng, flameHits, inArea, isBossFloor,
  memoryTileAt, memoryTileX, memoryTileY, spikeState, spikeStripAt,
  type DungeonRoom, type GameModeId, type PlayerClass, type PlayerInput, type PuzzleKind,
  type PuzzleLayout, type PuzzleState, type TileType,
} from '../shared/types';

// --- determinism ------------------------------------------------------------
const SEED = Number(process.env.PUZZLE_SEED) || 20261205;
let rng = createRng(SEED);
Math.random = () => rng();
const reseed = (n: number): void => { rng = createRng(SEED + n * 7919); };

let failures = 0;
const check = (name: string, cond: boolean, detail = ''): void => {
  if (cond) { console.log(`  ok   ${name}${detail ? ' — ' + detail : ''}`); return; }
  failures++;
  console.log(`  FAIL ${name}${detail ? ' — ' + detail : ''}`);
};
const section = (title: string): void => console.log(`\n${title}`);

// ============================================================================
// 1. Layout contract and paper solvability
// ============================================================================

const solidTile = (tiles: TileType[][], x: number, y: number): boolean => {
  const t = tiles[y]?.[x];
  return t === undefined || t === 'wall' || t === 'void' || t === 'door_sealed';
};
/** Feet on the tile's centre: the collision box there is clear (how a player stands on a piece). */
function footCentreFree(tiles: TileType[][], x: number, y: number): boolean {
  const cx = x + 0.5 - FOOT_DX;
  const cy = y + 0.5 - FOOT_DY;
  const x0 = Math.floor(cx - 0.4); const x1 = Math.floor(cx + 0.4);
  const y0 = Math.floor(cy - 0.4); const y1 = Math.floor(cy + 0.4);
  return !solidTile(tiles, x0, y0) && !solidTile(tiles, x1, y0) && !solidTile(tiles, x0, y1) && !solidTile(tiles, x1, y1);
}
/** Whether some body position (same collision box as Player) puts the feet on tile (x, y). */
function canStandFoot(tiles: TileType[][], x: number, y: number): boolean {
  for (let iy = 0; iy < 5; iy++) {
    const cy = y - FOOT_DY + 0.1 + iy * 0.2;
    for (let ix = 0; ix < 5; ix++) {
      const cx = x - FOOT_DX + 0.1 + ix * 0.2;
      const x0 = Math.floor(cx - 0.4); const x1 = Math.floor(cx + 0.4);
      const y0 = Math.floor(cy - 0.4); const y1 = Math.floor(cy + 0.4);
      if (!solidTile(tiles, x0, y0) && !solidTile(tiles, x1, y0) && !solidTile(tiles, x0, y1) && !solidTile(tiles, x1, y1)) return true;
    }
  }
  return false;
}

/** Breadth-first path over foot tiles. */
function bfs(
  tiles: TileType[][], from: [number, number], to: [number, number],
  blocked: (x: number, y: number) => boolean = () => false,
): Array<[number, number]> | null {
  const h = tiles.length;
  const w = tiles[0].length;
  const prev = new Int32Array(w * h).fill(-1);
  const start = from[1] * w + from[0];
  const goal = to[1] * w + to[0];
  prev[start] = start;
  const q = [start];
  for (let head = 0; head < q.length; head++) {
    const c = q[head];
    if (c === goal) break;
    const cx = c % w;
    const cy = (c - cx) / w;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const n = ny * w + nx;
      if (prev[n] >= 0) continue;
      if (n !== goal && (blocked(nx, ny) || !canStandFoot(tiles, nx, ny))) continue;
      prev[n] = c;
      q.push(n);
    }
  }
  if (prev[goal] < 0) return null;
  const path: Array<[number, number]> = [];
  for (let c = goal; c !== start; c = prev[c]) path.push([c % w, Math.floor(c / w)]);
  path.reverse();
  return path;
}

type Problems = Record<string, number>;
const bump = (p: Problems, k: string): void => { p[k] = (p[k] ?? 0) + 1; };

/** Static contract + paper solve for one generated puzzle room. */
function inspectLayout(tiles: TileType[][], room: DungeonRoom, allRooms: DungeonRoom[], p: Problems): void {
  const l = room.puzzle;
  if (!l) { bump(p, 'puzzle room without a layout'); return; }
  if (!room.cleared) bump(p, 'puzzle room not pre-cleared');
  if (room.featureUsed !== false) bump(p, 'puzzle room featureUsed not false');
  if (room.monsterIds.length > 0) bump(p, 'puzzle room has monsters');
  if (l.rx !== room.x || l.ry !== room.y || l.rw !== room.width || l.rh !== room.height) bump(p, 'layout rect differs from room');
  if (l.ax < room.x + 1 || l.ay < room.y + 1 || l.ax + l.aw > room.x + room.width - 1 || l.ay + l.ah > room.y + room.height - 1) {
    bump(p, 'play area leaves the room interior');
  }
  for (let y = l.ay; y < l.ay + l.ah; y++) {
    for (let x = l.ax; x < l.ax + l.aw; x++) if (tiles[y][x] !== 'floor') { bump(p, `play area not plain floor (${tiles[y][x]})`); y = 1e9; break; }
  }
  for (let y = l.ay; y < l.ay + l.ah; y++) {
    for (let x = l.ax; x < l.ax + l.aw; x++) if (!footCentreFree(tiles, x, y)) { bump(p, 'play area tile the feet cannot reach'); y = 1e9; break; }
  }
  for (let y = room.y; y < room.y + room.height; y++) {
    for (let x = room.x; x < room.x + room.width; x++) {
      const t = tiles[y][x];
      if (t === 'chest' || t === 'lava' || t === 'water' || t === 'stairs') { bump(p, `${t} inside a puzzle room`); y = 1e9; break; }
    }
  }
  const info = PUZZLE_INFO[l.kind];
  const long = Math.max(l.aw, l.ah);
  const short = Math.min(l.aw, l.ah);
  if (long < info.minLong || short < info.minShort) bump(p, 'play area too small for its kind');
  for (const other of allRooms) {
    if (other === room) continue;
    if (other.x <= room.x + room.width && other.x + other.width >= room.x && other.y <= room.y + room.height && other.y + other.height >= room.y) {
      bump(p, 'puzzle room touches another room');
    }
  }
  const spots = new Set<string>();
  const spot = (x: number, y: number, what: string): void => {
    if (!inArea(l, x, y)) bump(p, `${what} outside the play area`);
    const k = `${x},${y}`;
    if (spots.has(k)) bump(p, `${what} shares a tile`);
    spots.add(k);
  };
  spot(l.sx, l.sy, 'start stone');
  spot(l.cx, l.cy, 'chest');
  if (info.family === 'timing') { if (l.gx < 0) bump(p, 'timing room without a lever'); else spot(l.gx, l.gy, 'lever'); }
  // Reachable from the room's doors: the start stone, chest and every piece.
  const door = (() => {
    for (let y = room.y; y < room.y + room.height; y++) {
      for (let x = room.x; x < room.x + room.width; x++) if (tiles[y][x] === 'door') return [x, y] as [number, number];
    }
    return null;
  })();
  if (!door) { bump(p, 'puzzle room has no door'); return; }
  const reach = (x: number, y: number): boolean => bfs(tiles, door, [x, y]) !== null;
  if (!reach(l.sx, l.sy)) bump(p, 'start stone unreachable');

  switch (l.kind) {
    case 'plates': {
      const pts = l.pts ?? [];
      if (pts.length !== 6) bump(p, 'plates: not three plates');
      for (let i = 0; i < pts.length; i += 2) spot(pts[i], pts[i + 1], 'plate');
      const d01 = Math.hypot(pts[0] - pts[2], pts[1] - pts[3]);
      if (d01 < 4) bump(p, 'plates: first two too close (one player could hold both)');
      break;
    }
    case 'blocks': {
      const t = l.pts ?? [];
      const b = l.aux ?? [];
      for (let i = 0; i < t.length; i += 2) spot(t[i], t[i + 1], 'block target');
      for (let i = 0; i < b.length; i += 2) spot(b[i], b[i + 1], 'block');
      if (solveBlocks(l) === null) bump(p, 'blocks: unsolvable');
      break;
    }
    case 'braziers': {
      const pts = l.pts ?? [];
      for (let i = 0; i < pts.length; i += 2) { spot(pts[i], pts[i + 1], 'brazier'); if (!reach(pts[i], pts[i + 1])) bump(p, 'brazier unreachable'); }
      const order = (l.order ?? []).slice().sort();
      if (order.join() !== order.map((_, i) => i).join()) bump(p, 'braziers: order is not a permutation');
      if (new Set(l.aux).size !== (l.aux ?? []).length) bump(p, 'braziers: repeated rune');
      break;
    }
    case 'mirror': {
      const pts = l.pts ?? [];
      for (let i = 0; i < pts.length; i += 2) spot(pts[i], pts[i + 1], 'mirror');
      const b = l.beam ?? [];
      spot(b[0], b[1], 'emitter');
      spot(b[3], b[4], 'crystal');
      if (!beamHitsCrystal(l, (l.aux ?? [0])[0])) bump(p, 'mirror: stored solution misses');
      if (beamHitsCrystal(l, b[5])) bump(p, 'mirror: starts solved');
      break;
    }
    case 'memory': {
      const g = l.grid ?? [];
      for (let i = 0; i < g[2] * g[3]; i++) spot(memoryTileX(l, i), memoryTileY(l, i), 'memory tile');
      if (g[5] < 4) bump(p, 'memory: sequence too short');
      break;
    }
    case 'spikes':
      if (!(l.strips && l.strips.length >= 2)) bump(p, 'spikes: no strips');
      if (spikeStripAt(l, 0) >= 0 || spikeStripAt(l, courseLength(l) - 1) >= 0) bump(p, 'spikes: on the start or the lever row');
      break;
    case 'collapse': {
      const holes = l.pts ?? [];
      for (let i = 0; i < holes.length; i += 2) spot(holes[i], holes[i + 1], 'hole');
      if (!bfs(tiles, [l.sx, l.sy], [l.gx, l.gy], (x, y) => inArea(l, x, y) && collapseHole(l, x, y)) ||
        bfs(tiles, [l.sx, l.sy], [l.gx, l.gy], (x, y) => !inArea(l, x, y) || collapseHole(l, x, y)) === null) {
        bump(p, 'collapse: no hole-free path inside the area');
      }
      break;
    }
    case 'boulders':
      if (!boulderPlanSurvivable(tiles, l)) bump(p, 'boulders: no dodge plan');
      break;
    case 'flames':
      if (!((l.armLen ?? 0) > Math.hypot(l.aw, l.ah) / 2)) bump(p, 'flames: arms do not sweep the room');
      break;
    default: break;
  }
}

/**
 * Kaya Yağmuru on paper: at walking speed, is there always an area tile that
 * no boulder (armed or rolling) will cross for the next second, and a
 * reachable one? The scripted dodger below uses the same reasoning in the room.
 */
function boulderPlanSurvivable(tiles: TileType[][], l: PuzzleLayout): boolean {
  const duration = PUZZLE_INFO.boulders.limitSec * TICK_RATE;
  for (let e = 0; e < duration; e += 4) {
    let any = false;
    for (let y = l.ay; y < l.ay + l.ah && !any; y++) {
      for (let x = l.ax; x < l.ax + l.aw; x++) if (tileSafe(l, x, y, e, 24)) { any = true; break; }
    }
    if (!any) return false;
  }
  return true;
}

/** No rolling boulder over (x, y) between e and e + ahead. */
function tileSafe(l: PuzzleLayout, x: number, y: number, e: number, ahead: number): boolean {
  const n = boulderCount(l);
  for (let t = e; t <= e + ahead; t += 2) {
    for (let i = 0; i < n; i++) {
      if (boulderPhase(l, i, t) !== 2) continue;
      const dx = x + 0.5 - boulderX(l, i, t);
      const dy = y + 0.5 - boulderY(l, i, t);
      if (dx * dx + dy * dy < (BOULDER_RADIUS + 0.9) ** 2) return false;
    }
  }
  return true;
}

/** The start stone closer than `gap` (Chebyshev) to one of the room's doors. */
function stoneNearDoor(tiles: TileType[][], room: DungeonRoom, gap: number): boolean {
  const l = room.puzzle as PuzzleLayout;
  for (let y = room.y; y < room.y + room.height; y++) {
    for (let x = room.x; x < room.x + room.width; x++) {
      const t = tiles[y][x];
      if ((t === 'door' || t === 'door_locked') && Math.max(Math.abs(x - l.sx), Math.abs(y - l.sy)) < gap) return true;
    }
  }
  return false;
}

section('Yerleşim: her kat × 1-4 oyuncu × tohum, her bulmaca odası');
{
  const problems: Problems = {};
  const kinds: Record<string, number> = {};
  let floors = 0;
  let withPuzzle = 0;
  let total = 0;
  let nearDoor = 0;
  for (let floor = 1; floor <= 10; floor++) {
    for (let players = 1; players <= 4; players++) {
      for (let seed = 0; seed < 25; seed++) {
        const d = new DungeonGenerator().generate(floor, players, { rng: createRng(floor * 7717 + players * 131 + seed), hasBoss: isBossFloor('story', floor) });
        floors++;
        const puzzles = d.rooms.filter((r) => r.category === 'puzzle');
        if (puzzles.length > 0) withPuzzle++;
        for (const room of puzzles) {
          kinds[room.puzzle?.kind ?? '?'] = (kinds[room.puzzle?.kind ?? '?'] ?? 0) + 1;
          inspectLayout(d.tiles, room, d.rooms, problems);
          total++;
          if (stoneNearDoor(d.tiles, room, 3)) nearDoor++;
          if (room.isStartRoom || room.isBossRoom) bump(problems, 'start or boss room turned into a puzzle');
        }
      }
    }
  }
  const list = Object.entries(problems).map(([k, n]) => `${k} ×${n}`).join('; ');
  check(`every puzzle room on ${floors} floors keeps the contract and solves on paper`, list === '', list);
  check('puzzle rooms appear on a fair share of floors', withPuzzle > floors * 0.3 && withPuzzle < floors * 0.85, `${withPuzzle}/${floors}`);
  check('start stones stay out of the door lanes (walking in does not start a room)', nearDoor === 0, `${nearDoor}/${total} within 2 tiles of a door`);
  check('all ten kinds are generated', PUZZLE_KINDS.every((k) => (kinds[k] ?? 0) > 0), JSON.stringify(kinds));

  // Every kind forced, every layout archetype: still valid.
  const forced: Problems = {};
  let placed = 0;
  let tries = 0;
  for (const kind of PUZZLE_KINDS) {
    for (const layout of ['classic', 'hall', 'cavern', 'labyrinth', 'islands', 'ring'] as const) {
      for (let seed = 0; seed < 6; seed++) {
        const d = new DungeonGenerator().generate(4, 1 + (seed % 4), { rng: createRng(seed * 13 + kind.length), layout, forcePuzzle: kind, hasBoss: false });
        tries++;
        const room = d.rooms.find((r) => r.puzzle?.kind === kind);
        if (!room) continue;
        placed++;
        inspectLayout(d.tiles, room, d.rooms, forced);
      }
    }
  }
  const fl = Object.entries(forced).map(([k, n]) => `${k} ×${n}`).join('; ');
  check('DM_ROOM-forced rooms are valid on every archetype', fl === '', fl);
  check('DM_ROOM finds a room for the kind on most maps', placed >= tries * 0.7, `${placed}/${tries}`);

  // Boss Koşusu never; a seeded generator repeats its puzzles exactly.
  const rush = new DungeonGenerator().generate(5, 2, { rng: createRng(3), mode: 'bossrush', layout: 'gauntlet', hasBoss: true });
  check('Boss Koşusu has no puzzle rooms', !rush.rooms.some((r) => r.category === 'puzzle'));
  let same = true;
  for (let floor = 1; floor <= 10; floor++) {
    for (const mode of ['daily', 'weekly'] as GameModeId[]) {
      const a = new DungeonGenerator().generate(floor, 2, { rng: createRng(4242 + floor), mode });
      const b = new DungeonGenerator().generate(floor, 2, { rng: createRng(4242 + floor), mode });
      const pa = JSON.stringify(a.rooms.map((r) => r.puzzle ?? null));
      const pb = JSON.stringify(b.rooms.map((r) => r.puzzle ?? null));
      if (pa !== pb) same = false;
    }
  }
  check('same seed, same puzzle rooms (Günlük / Haftalık Sefer)', same);
}

// ============================================================================
// 2. The real room: socket stand-in and helpers
// ============================================================================

type Sent = { event: string; data: unknown };
let broadcasts: Sent[] = [];
const io: Server = Object.assign(Object.create(null), {
  to: () => ({ emit: (event: string, data: unknown) => { broadcasts.push({ event, data }); } }),
});
const socket = (id: string): Socket => Object.assign(Object.create(null), {
  id, join: () => {}, emit: () => {},
});

const playersOf = (room: GameRoom): Map<string, Player> => room['players'] as Map<string, Player>;
const monstersOf = (room: GameRoom): Map<string, Monster> => room['monsters'] as Map<string, Monster>;
const botsOf = (room: GameRoom): Map<string, BotController> => room['bots'] as Map<string, BotController>;
const roomsOf = (room: GameRoom): DungeonRoom[] => room['rooms'] as DungeonRoom[];
const tilesOf = (room: GameRoom): TileType[][] => room['tiles'] as TileType[][];
const inputsOf = (room: GameRoom): Map<string, PlayerInput> => room['playerInputs'] as Map<string, PlayerInput>;
const directorOf = (room: GameRoom): PuzzleDirector => room['puzzles'] as PuzzleDirector;
const tick = (room: GameRoom, n = 1): void => { for (let i = 0; i < n; i++) room['gameTick'](); };
const nowTick = (room: GameRoom): number => room['tick'] as number;

type Party = { humans: PlayerClass[]; bots: PlayerClass[] };

/**
 * A run on floor 1 with `kind` forced next to the start (DM_ROOM), every
 * monster removed and every door open, so the script walks straight to it.
 */
function startPuzzleRun(kind: PuzzleKind, party: Party, attempt = 0): { room: GameRoom; pr: DungeonRoom } | null {
  process.env.DM_ROOM = kind;
  for (let a = attempt; a < attempt + 40; a++) {
    reseed(a * 31 + kind.length * 1000 + party.humans.length * 7 + party.bots.length);
    const room = new GameRoom(io, 'PUZZ', () => {});
    const solo = party.humans.length === 1 && party.bots.length === 0;
    room.isSolo = solo;
    room.addPlayer(socket('h0'), 'Ahmet');
    for (let i = 1; i < party.humans.length; i++) room.addPlayer(socket(`h${i}`), `Oyuncu ${i + 1}`);
    if (solo) room.skipToClassSelect();
    for (const cls of party.bots) room.addBot('h0', cls);
    if (!solo) room.startClassSelect('h0');
    for (let i = 0; i < party.humans.length; i++) room.handleClassSelect(`h${i}`, party.humans[i]);
    for (let i = 0; i < party.humans.length; i++) room.handleReady(`h${i}`);
    const pr = roomsOf(room).find((r) => r.puzzle?.kind === kind);
    if (!pr) { room.destroy(); continue; }
    room['stopGameLoop']();
    monstersOf(room).clear();
    for (const r of roomsOf(room)) { r.cleared = true; r.monsterIds = []; }
    const tiles = tilesOf(room);
    for (const row of tiles) for (let x = 0; x < row.length; x++) if (row[x] === 'door_locked') row[x] = 'door';
    return { room, pr };
  }
  return null;
}

const humanIds = (room: GameRoom): string[] => [...playersOf(room).values()].filter((p) => !p.state.isBot).map((p) => p.state.id);
const foot = (p: Player): { x: number; y: number } => ({ x: p.state.position.x + FOOT_DX, y: p.state.position.y + FOOT_DY });
const footTile = (p: Player): [number, number] => [Math.floor(p.state.position.x + FOOT_DX), Math.floor(p.state.position.y + FOOT_DY)];
const stateOf = (room: GameRoom, pr: DungeonRoom): PuzzleState => (room['puzzles'] as PuzzleDirector).getRecord()?.[pr.id] as PuzzleState;

/** Keep the humans standing (hits are counted by the puzzle, not by dying). */
function topUp(room: GameRoom): void {
  for (const p of playersOf(room).values()) {
    if (!p.state.alive) continue;
    p.state.hp = p.state.maxHp;
    p.state.mana = p.state.maxMana;
  }
}

/** One step of walking a human's feet toward (tx, ty) in foot space. True when there. */
function steer(room: GameRoom, id: string, tx: number, ty: number, slack = 0.12): boolean {
  const p = playersOf(room).get(id) as Player;
  const input = inputsOf(room).get(id) as PlayerInput;
  const f = foot(p);
  const dx = tx - f.x;
  const dy = ty - f.y;
  const d = Math.hypot(dx, dy);
  if (d <= slack) { input.dx = 0; input.dy = 0; return true; }
  const mag = Math.min(1, d / 0.22);
  input.dx = (dx / d) * mag;
  input.dy = (dy / d) * mag;
  return false;
}
const idle = (room: GameRoom, id: string): void => {
  const input = inputsOf(room).get(id) as PlayerInput;
  input.dx = 0; input.dy = 0;
};

/**
 * A path walker. The path is searched over body tiles (the collision box is
 * centred on the position, so a body centred in tile (bx, by) has its feet on
 * the corner (bx + 1, by + 1.15) — foot tile (bx + 1, by + 1)); the last step
 * puts the feet on the goal tile's centre. `blocked` speaks foot tiles.
 */
class Walker {
  path: Array<[number, number]> = [];
  i = 0;
  goal: [number, number] = [-1, -1];
  constructor(private room: GameRoom, private id: string) {}
  /** Returns true once the feet are on the goal tile's centre. */
  go(tx: number, ty: number, blocked?: (x: number, y: number) => boolean, wide = false): boolean {
    const p = playersOf(this.room).get(this.id) as Player;
    if (this.goal[0] !== tx || this.goal[1] !== ty || this.path.length === 0) {
      this.goal = [tx, ty];
      const pos = p.state.position;
      const tl0 = tilesOf(this.room);
      // Body tile (bx, by) carries the feet to foot tile (bx + 1, by + 1).
      const [ftx, fty] = footTile(p);
      const from: [number, number] = !solidTile(tl0, ftx - 1, fty - 1) ? [ftx - 1, fty - 1] : [Math.floor(pos.x), Math.floor(pos.y)];
      // The body tile under the feet-on-centre position; that position straddles
      // tiles, so take an open one of those it touches.
      const cx = tx + 0.5 - FOOT_DX;
      const cy = ty + 0.5 - FOOT_DY;
      const tl = tilesOf(this.room);
      let to: [number, number] = [Math.floor(cx), Math.floor(cy)];
      if (!solidTile(tl, tx - 1, ty - 1)) to = [tx - 1, ty - 1];
      else for (const [ox, oy] of [[0, 0], [0, 0.4], [-0.4, 0], [-0.4, 0.4], [0.4, 0], [0, -0.4]]) {
        const c: [number, number] = [Math.floor(cx + ox), Math.floor(cy + oy)];
        if (!solidTile(tl, c[0], c[1])) { to = c; break; }
      }
      this.path = bodyBfs(tilesOf(this.room), from, to, blocked, wide);
      // Boxed in by the wide margin (standing between two blocks): plain margin.
      if (wide && this.path.length === 0) this.path = bodyBfs(tilesOf(this.room), from, to, blocked, false);
      this.i = 0;
    }
    // Waypoints in foot space: the foot tile's centre where the body fits there
    // (open floor — the feet then cross tile centres, as `blocked` assumes),
    // otherwise the body tile's centre (corridors, doors).
    const tiles = tilesOf(this.room);
    const waypoint = (k: number): [number, number] => {
      const [bx, by] = this.path[k];
      return footCentreFree(tiles, bx + 1, by + 1) ? [bx + 1.5, by + 1.5] : [bx + 0.5 + FOOT_DX, by + 0.5 + FOOT_DY];
    };
    while (this.i < this.path.length) {
      const [wx, wy] = waypoint(this.i);
      const f = foot(p);
      // The last waypoint is the goal's neighbour: reach it squarely so the
      // final step does not cut a corner across a piece (the start stone).
      const tol = this.i === this.path.length - 1 ? 0.12 : 0.3;
      if (Math.abs(f.x - wx) < tol && Math.abs(f.y - wy) < tol) this.i++;
      else break;
    }
    if (this.i < this.path.length) {
      const [wx, wy] = waypoint(this.i);
      steer(this.room, this.id, wx, wy, this.i === this.path.length - 1 ? 0.08 : 0.25);
      return false;
    }
    return steer(this.room, this.id, tx + 0.5, ty + 0.5, 0.12);
  }
  /** The foot tile the walker is heading onto next. */
  next(): [number, number] | null {
    const b = this.path[this.i];
    return b ? [b[0] + 1, b[1] + 1] : this.goal[0] >= 0 ? this.goal : null;
  }
  reset(): void { this.path = []; this.goal = [-1, -1]; }
}

/** BFS over body tiles; the start tile itself is excluded from the path. */
function bodyBfs(
  tiles: TileType[][], from: [number, number], to: [number, number],
  blocked?: (x: number, y: number) => boolean, wide = false,
): Array<[number, number]> {
  const h = tiles.length;
  const w = tiles[0].length;
  const prev = new Int32Array(w * h).fill(-1);
  const start = from[1] * w + from[0];
  const goal = to[1] * w + to[0];
  prev[start] = start;
  const q = [start];
  for (let head = 0; head < q.length; head++) {
    const c = q[head];
    if (c === goal) break;
    const cx = c % w;
    const cy = (c - cx) / w;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const n = ny * w + nx;
      if (prev[n] >= 0) continue;
      if (solidTile(tiles, nx, ny)) continue;
      // wide: the feet ride the corner (nx + 1, ny + 1), so a solid piece on any
      // of the four tiles there is in the way (blocks); narrow: only the foot tile.
      if (n !== goal && blocked && (wide
        ? blocked(nx, ny) || blocked(nx + 1, ny) || blocked(nx, ny + 1) || blocked(nx + 1, ny + 1)
        : blocked(nx + 1, ny + 1))) continue;
      prev[n] = c;
      q.push(n);
    }
  }
  if (prev[goal] < 0) return [];
  const path: Array<[number, number]> = [];
  for (let c = goal; c !== start; c = prev[c]) path.push([c % w, Math.floor(c / w)]);
  path.reverse();
  // The goal body tile is only approached; the final step is foot-steered.
  path.pop();
  return path;
}

/** Run `step` each tick until it returns true or `max` ticks pass. */
function until(room: GameRoom, max: number, step: () => boolean): boolean {
  for (let t = 0; t < max; t++) {
    topUp(room);
    if (step()) return true;
    tick(room);
  }
  return false;
}

function pressInteract(room: GameRoom, id: string): void {
  const input = inputsOf(room).get(id) as PlayerInput;
  input.interact = true;
}

/** Gathering near the stone without starting the room: keep off it (and off blocks). */
const offStone = (l: PuzzleLayout) => (x: number, y: number): boolean => {
  if (x === l.sx && y === l.sy) return true;
  const b = l.kind === 'blocks' ? l.aux ?? [] : [];
  return (b[0] === x && b[1] === y) || (b[2] === x && b[3] === y);
};

/** A free tile beside the start stone (one step in, else to a side). */
function gatherSpot(l: PuzzleLayout): [number, number] {
  const off = offStone(l);
  const S = courseWidth(l);
  const mid = Math.floor(S / 2);
  for (const [u, v] of [[1, mid], [0, mid + 1], [0, mid - 1], [1, mid + 1], [1, mid - 1]]) {
    if (v < 0 || v >= S) continue;
    const x = courseX(l, u, v);
    const y = courseY(l, u, v);
    if (!off(x, y)) return [x, y];
  }
  return [courseX(l, 1, mid), courseY(l, 1, mid)];
}

/** Walk the first human to the start stone and wait for the room to start. */
function startRoom(room: GameRoom, pr: DungeonRoom, id = 'h0'): boolean {
  const l = pr.puzzle as PuzzleLayout;
  const w = new Walker(room, id);
  // Blocks are solid before the room starts too: walk around them.
  const b = stateOf(room, pr).blocks ?? [];
  const onBlock = (x: number, y: number): boolean => (b[0] === x && b[1] === y) || (b[2] === x && b[3] === y);
  return until(room, 900, () => { w.go(l.sx, l.sy, onBlock, true); return stateOf(room, pr).status === PUZZLE_ACTIVE; });
}

// ============================================================================
// 3. Scripted solvers, one per kind
// ============================================================================

type Result = { status: number; tier: number; hits: number; miss: number; seconds: number };
const resultOf = (room: GameRoom, pr: DungeonRoom): Result => {
  const s = stateOf(room, pr);
  return { status: s.status, tier: s.tier, hits: s.hits, miss: s.miss, seconds: (s.done - s.t0) / TICK_RATE };
};
const MAX = 120 * TICK_RATE;

function solvePlates(room: GameRoom, pr: DungeonRoom): void {
  const l = pr.puzzle as PuzzleLayout;
  const pts = l.pts ?? [];
  const humans = humanIds(room);
  const walkers = humans.map((id) => new Walker(room, id));
  const s = stateOf(room, pr);
  // Humans take plates in order; a solo human runs from one plate to the next.
  let soloStep = 0;
  until(room, MAX, () => {
    if (s.status !== PUZZLE_ACTIVE) return true;
    if (humans.length === 1 && botsOf(room).size === 0) {
      const i = Math.min(soloStep, s.need - 1);
      if (walkers[0].go(pts[i * 2], pts[i * 2 + 1])) soloStep++;
      return false;
    }
    for (let h = 0; h < humans.length; h++) {
      const i = h % s.need;
      walkers[h].go(pts[i * 2], pts[i * 2 + 1]);
    }
    return false;
  });
}

/** Sokoban moves for the scripted pusher: BFS with parents over (player, blocks). */
function blockMoves(l: PuzzleLayout, blocks: number[], px: number, py: number): Array<[number, number]> | null {
  const W = l.aw;
  const H = l.ah;
  const N = W * H;
  const idx = (x: number, y: number): number => (y - l.ay) * W + (x - l.ax);
  const t = l.pts ?? [];
  const t0 = idx(t[0], t[1]);
  const t1 = idx(t[2], t[3]);
  const chest = idx(l.cx, l.cy);
  const key = (p: number, a: number, b: number): number => (p * N + Math.min(a, b)) * N + Math.max(a, b);
  const start = [idx(px, py), idx(blocks[0], blocks[1]), idx(blocks[2], blocks[3])];
  const parent = new Map<number, [number, number]>(); // key → [prevKey, dir]
  const q: number[][] = [start];
  const k0 = key(start[0], start[1], start[2]);
  parent.set(k0, [-1, -1]);
  const DX = [1, -1, 0, 0];
  const DY = [0, 0, 1, -1];
  let found = -1;
  for (let head = 0; head < q.length && head < 400_000; head++) {
    const [p, a, b] = q[head];
    if ((a === t0 && b === t1) || (a === t1 && b === t0)) { found = key(p, a, b); break; }
    const x = p % W;
    const y = (p - x) / W;
    for (let d = 0; d < 4; d++) {
      const nx = x + DX[d];
      const ny = y + DY[d];
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const n = ny * W + nx;
      let na = a;
      let nb = b;
      if (n === a || n === b) {
        const fx = nx + DX[d];
        const fy = ny + DY[d];
        if (fx < 0 || fy < 0 || fx >= W || fy >= H) continue;
        const f = fy * W + fx;
        if (f === a || f === b || f === chest) continue;
        if (n === a) na = f; else nb = f;
      }
      const k = key(n, na, nb);
      if (parent.has(k)) continue;
      parent.set(k, [key(p, a, b), d]);
      q.push([n, na, nb]);
    }
  }
  if (found < 0) return null;
  const dirs: number[] = [];
  for (let k = found; parent.get(k)?.[0] !== -1; k = (parent.get(k) as [number, number])[0]) dirs.push((parent.get(k) as [number, number])[1]);
  dirs.reverse();
  const cells: Array<[number, number]> = [];
  let cx = px;
  let cy = py;
  for (const d of dirs) { cx += DX[d]; cy += DY[d]; cells.push([cx, cy]); }
  return cells;
}

function solveBlocksInRoom(room: GameRoom, pr: DungeonRoom): void {
  const l = pr.puzzle as PuzzleLayout;
  const s = stateOf(room, pr);
  const [px, py] = footTile(playersOf(room).get('h0') as Player);
  const moves = blockMoves(l, s.blocks ?? [], px, py);
  if (!moves) return;
  let i = 0;
  until(room, MAX, () => {
    if (s.status !== PUZZLE_ACTIVE || i >= moves.length) return true;
    const [tx, ty] = moves[i];
    const b = s.blocks ?? [];
    const isBlock = (b[0] === tx && b[1] === ty) || (b[2] === tx && b[3] === ty);
    // Walking onto a block's tile pushes it: keep walking until the block has moved and we are there.
    if (steer(room, 'h0', tx + 0.5, ty + 0.5, isBlock ? 0 : 0.14) || (!isBlock && Math.hypot(foot(playersOf(room).get('h0') as Player).x - tx - 0.5, foot(playersOf(room).get('h0') as Player).y - ty - 0.5) < 0.14)) i++;
    return false;
  });
}

function solveBraziers(room: GameRoom, pr: DungeonRoom, wrongFirst = 0): void {
  const l = pr.puzzle as PuzzleLayout;
  const pts = l.pts ?? [];
  const order = l.order ?? [];
  const s = stateOf(room, pr);
  const w = new Walker(room, 'h0');
  let k = 0;
  let wrong = wrongFirst;
  until(room, MAX, () => {
    if (s.status !== PUZZLE_ACTIVE) return true;
    const target = wrong > 0 ? order[(s.prog + 1) % order.length] : order[s.prog];
    if (w.go(pts[target * 2], pts[target * 2 + 1] + (pts[target * 2 + 1] > l.ay ? -1 : 1))) {
      const before = s.miss;
      pressInteract(room, 'h0');
      tick(room);
      if (s.miss > before) wrong--;
      w.reset();
      k++;
    }
    return false;
  });
  void k;
}

function solveMirror(room: GameRoom, pr: DungeonRoom): void {
  const l = pr.puzzle as PuzzleLayout;
  const pts = l.pts ?? [];
  const s = stateOf(room, pr);
  const goal = (l.aux ?? [0])[0];
  const w = new Walker(room, 'h0');
  until(room, MAX, () => {
    if (s.status !== PUZZLE_ACTIVE) return true;
    const diff = s.mask ^ goal;
    if (diff === 0) return false;
    let m = 0;
    while (((diff >> m) & 1) === 0) m++;
    // Stand next to the mirror (mirrors are not solid, but stand beside to be fair).
    if (w.go(pts[m * 2], pts[m * 2 + 1])) { pressInteract(room, 'h0'); tick(room); w.reset(); }
    return false;
  });
}

function solveMemory(room: GameRoom, pr: DungeonRoom, wrongTimes = 0): void {
  const l = pr.puzzle as PuzzleLayout;
  const s = stateOf(room, pr);
  const g = l.grid ?? [];
  const seen: number[] = [];
  let lastLit = -1;
  let wrong = wrongTimes;
  const w = new Walker(room, 'h0');
  // Park off the grid while the tiles flash: next to the start stone.
  until(room, MAX, () => {
    if (s.status !== PUZZLE_ACTIVE) return true;
    if (s.stage === 0) {
      if (s.lit >= 0 && s.lit !== lastLit) seen.push(s.lit);
      lastLit = s.lit;
      w.go(l.sx, l.sy);
      return false;
    }
    if (lastLit !== -2 && seen.length > 0) lastLit = -2;
    const seq = seen.slice(0, g[5]);
    let target = seq[s.prog];
    if (wrong > 0) target = (target + 1) % (g[2] * g[3]);
    const tx = memoryTileX(l, target);
    const ty = memoryTileY(l, target);
    // Walk around the other tiles.
    const there = w.go(tx, ty, (x, y) => { const m = memoryTileAt(l, x, y); return m >= 0 && m !== target; });
    if (there) {
      const before = s.miss;
      const prog = s.prog;
      for (let t = 0; t < MEMORY_STEP_TICKS + 2; t++) { idle(room, 'h0'); tick(room); }
      if (s.miss > before && process.env.PUZZLE_DEBUG) {
        const fp = footTile(playersOf(room).get('h0') as Player);
        console.log('    memory miss: target', target, 'at', tx, ty, 'foot', fp.join(','), 'tile', memoryTileAt(l, fp[0], fp[1]), 'seen', seen.join(','), 'true', directorOf(room).memorySequence(pr.id).join(','), 'prog', prog);
      }
      if (s.miss > before) { wrong--; seen.length = 0; lastLit = -1; }
      // Step off again so the next tile counts as a new press.
      if (s.prog > prog || s.miss > before) w.reset();
    }
    return false;
  });
}

/** Timing rooms: walk the course; wait when the next step is about to be dangerous. */
function solveCourse(room: GameRoom, pr: DungeonRoom, danger: (x: number, y: number, e: number) => boolean): void {
  const l = pr.puzzle as PuzzleLayout;
  const s = stateOf(room, pr);
  const w = new Walker(room, 'h0');
  const blocked = (x: number, y: number): boolean => l.kind === 'collapse' && inArea(l, x, y) && collapseHole(l, x, y);
  until(room, MAX, () => {
    if (s.status !== PUZZLE_ACTIVE) return true;
    const e = nowTick(room) - s.t0;
    const p = playersOf(room).get('h0') as Player;
    const [fx, fy] = footTile(p);
    if (w.path.length === 0) w.go(l.gx, l.gy, blocked);
    const nxt = w.next();
    // Look ahead a couple of steps along the path.
    let unsafeAhead = false;
    // Path entries are body tiles; their foot tile is one down-right. A tile
    // takes ~5 ticks to cross: tile k must be safe while the feet are on it.
    for (let k = 0; k < 3 && nxt; k++) {
      const c = w.path[w.i + k];
      if (!c) break;
      for (let t = k * 5; t <= (k + 1) * 5 + 3; t++) if (danger(c[0] + 1, c[1] + 1, e + t)) unsafeAhead = true;
    }
    const hereUnsafe = danger(fx, fy, e) || danger(fx, fy, e + 4);
    if (unsafeAhead && !hereUnsafe) { idle(room, 'h0'); return false; }
    w.go(l.gx, l.gy, blocked);
    return false;
  });
}

function solveBoulders(room: GameRoom, pr: DungeonRoom): void {
  const l = pr.puzzle as PuzzleLayout;
  const s = stateOf(room, pr);
  const w = new Walker(room, 'h0');
  let goal: [number, number] = [l.sx, l.sy];
  until(room, MAX, () => {
    if (s.status !== PUZZLE_ACTIVE) return true;
    const e = nowTick(room) - s.t0;
    const [fx, fy] = footTile(playersOf(room).get('h0') as Player);
    if (!tileSafe(l, goal[0], goal[1], e, 26) || !tileSafe(l, fx, fy, e, 8)) {
      // Nearest area tile that stays clear for a while.
      let best: [number, number] | null = null;
      let bestD = Infinity;
      for (let y = l.ay; y < l.ay + l.ah; y++) {
        for (let x = l.ax; x < l.ax + l.aw; x++) {
          if (!tileSafe(l, x, y, e, 30)) continue;
          const d = Math.abs(x - fx) + Math.abs(y - fy);
          if (d < bestD) { bestD = d; best = [x, y]; }
        }
      }
      if (best) { goal = best; w.reset(); }
    }
    w.go(goal[0], goal[1]);
    return false;
  });
}

function solveTurret(room: GameRoom, pr: DungeonRoom): void {
  const l = pr.puzzle as PuzzleLayout;
  const s = stateOf(room, pr);
  const w = new Walker(room, 'h0');
  // Stand two tiles from the turret on the start side and swing when a bolt closes in.
  const L = courseLength(l);
  const S = courseWidth(l);
  const stand: [number, number] = [courseX(l, Math.max(0, Math.floor(L / 2) - 3), Math.floor(S / 2)), courseY(l, Math.max(0, Math.floor(L / 2) - 3), Math.floor(S / 2))];
  until(room, MAX, () => {
    if (s.status !== PUZZLE_ACTIVE) return true;
    w.go(stand[0], stand[1]);
    const p = playersOf(room).get('h0') as Player;
    const f = foot(p);
    const b = s.bolts ?? [];
    for (let k = 0; k < b.length; k += 3) {
      if (b[k + 2] === 1) continue;
      const d = Math.hypot(b[k] - f.x, b[k + 1] - f.y);
      if (d < TURRET_PARRY_RANGE - 0.3) (inputsOf(room).get('h0') as PlayerInput).attack = true;
    }
    return false;
  });
}

function solve(kind: PuzzleKind, room: GameRoom, pr: DungeonRoom): void {
  const l = pr.puzzle as PuzzleLayout;
  switch (kind) {
    case 'plates': solvePlates(room, pr); break;
    case 'blocks': solveBlocksInRoom(room, pr); break;
    case 'braziers': solveBraziers(room, pr); break;
    case 'mirror': solveMirror(room, pr); break;
    case 'memory': solveMemory(room, pr); break;
    case 'spikes': solveCourse(room, pr, (x, y, e) => {
      if (!(x >= l.rx && y >= l.ry && x < l.rx + l.rw && y < l.ry + l.rh)) return false;
      const i = spikeStripAt(l, courseU(l, x, y));
      return i >= 0 && spikeState(l, i, e) === 2;
    }); break;
    case 'flames': solveCourse(room, pr, (x, y, e) => flameHits(l, e, x + 0.5, y + 0.5, 0.45)); break;
    case 'collapse': solveCourse(room, pr, () => false); break;
    case 'boulders': solveBoulders(room, pr); break;
    case 'turret': solveTurret(room, pr); break;
    default: break;
  }
  void collapseState;
}

const CLASS_FOR: Record<PuzzleKind, PlayerClass> = {
  plates: 'archer', blocks: 'warrior', braziers: 'mage', mirror: 'healer', memory: 'rogue',
  spikes: 'rogue', flames: 'archer', boulders: 'archer', collapse: 'rogue', turret: 'warrior',
};

function dumpStart(room: GameRoom, pr: DungeonRoom): void {
  const l = pr.puzzle as PuzzleLayout;
  const p = playersOf(room).get('h0') as Player;
  console.log('    start', l.sx, l.sy, 'area', l.ax, l.ay, l.aw, l.ah, 'room', pr.x, pr.y, pr.width, pr.height, 'pos', p.state.position.x.toFixed(2), p.state.position.y.toFixed(2), 'foot', footTile(p).join(','), 'blocks', JSON.stringify(stateOf(room, pr).blocks ?? l.aux));
  const t = tilesOf(room);
  for (let y = pr.y - 1; y <= pr.y + pr.height; y++) console.log('      ' + t[y].slice(pr.x - 1, pr.x + pr.width + 1).map((c) => c[0]).join(''));
}

section('Gerçek odada her tür, senaryolu bir oyuncuyla (DM_ROOM, 1 oyuncu)');
for (const kind of PUZZLE_KINDS) {
  broadcasts = [];
  const run = startPuzzleRun(kind, { humans: [CLASS_FOR[kind]], bots: [] });
  if (!run) { check(`${kind}: a room was placed`, false); continue; }
  const { room, pr } = run;
  const started = startRoom(room, pr);
  if (!started) {
    if (process.env.PUZZLE_DEBUG) dumpStart(room, pr);
    check(`${PUZZLE_INFO[kind].name}: starts from the stone`, false); continue;
  }
  solve(kind, room, pr);
  const r = resultOf(room, pr);
  const chest = broadcasts.some((b) => b.event === 'game:chest_opened');
  check(`${PUZZLE_INFO[kind].name}: solved`, r.status === PUZZLE_WON && chest,
    `${r.status === PUZZLE_WON ? 'kazandı' : r.status === PUZZLE_FAILED ? 'kaybetti' : 'bitmedi'}, ${r.seconds.toFixed(1)} sn, kademe ${r.tier}, vuruş ${r.hits}, yanlış ${r.miss}`);
}

function dumpPlates(room: GameRoom, pr: DungeonRoom): void {
  const l = pr.puzzle as PuzzleLayout;
  console.log('    plates', JSON.stringify(l.pts), 'area', l.ax, l.ay, l.aw, l.ah, 'state', JSON.stringify(stateOf(room, pr)));
  for (const p of playersOf(room).values()) {
    const b = botsOf(room).get(p.state.id);
    console.log('    ', p.state.id, p.state.isBot ? 'bot' : 'human', p.state.position.x.toFixed(2), p.state.position.y.toFixed(2), 'foot', footTile(p).join(','), b ? (b as unknown as { doing: string }).doing : '');
  }
}

section('Basınç Taşları: 1-4 oyuncu, botlu ve botsuz');
for (const party of [
  { humans: ['archer'], bots: [] },
  { humans: ['archer', 'warrior'], bots: [] },
  { humans: ['archer', 'warrior', 'mage'], bots: [] },
  { humans: ['archer', 'warrior', 'mage', 'healer'], bots: [] },
  { humans: ['archer'], bots: ['warrior'] },
  { humans: ['archer'], bots: ['warrior', 'healer', 'mage'] },
] as Party[]) {
  const run = startPuzzleRun('plates', party);
  const label = `${party.humans.length} insan + ${party.bots.length} bot`;
  if (!run) { check(`plates (${label}): placed`, false); continue; }
  const { room, pr } = run;
  // Everyone gathers at the start stone first, so the party is in the room when it starts.
  const humans = humanIds(room);
  const walkers = humans.map((id) => new Walker(room, id));
  const l = pr.puzzle as PuzzleLayout;
  until(room, 900, () => {
    let all = true;
    for (let h = 1; h < humans.length; h++) if (!walkers[h].go(l.sx, l.sy + (l.sy > l.ay ? -1 : 1), offStone(l))) all = false;
    let botsIn = true;
    for (const b of botsOf(room).values()) {
      const [x, y] = footTile(b.player);
      if (!(x >= pr.x && y >= pr.y && x < pr.x + pr.width && y < pr.y + pr.height)) botsIn = false;
    }
    walkers[0].go(...gatherSpot(l), offStone(l));
    return all && botsIn;
  });
  if (!startRoom(room, pr)) { check(`plates (${label}): starts`, false); continue; }
  const s = stateOf(room, pr);
  const need = s.need;
  if (party.bots.length > 0 && party.humans.length === 1) {
    // The human holds plate 0 only: the bots must take the rest.
    const w = new Walker(room, 'h0');
    const pts = l.pts ?? [];
    until(room, MAX, () => { w.go(pts[0], pts[1]); return s.status !== PUZZLE_ACTIVE; });
    const r = resultOf(room, pr);
    if (process.env.PUZZLE_DEBUG && r.status !== PUZZLE_WON) dumpPlates(room, pr);
    check(`plates (${label}): bots hold the other plate(s)`, r.status === PUZZLE_WON, `need ${need}, ${r.seconds.toFixed(1)} sn`);
  } else {
    solvePlates(room, pr);
    const r = resultOf(room, pr);
    if (process.env.PUZZLE_DEBUG && r.status !== PUZZLE_WON) dumpPlates(room, pr);
    check(`plates (${label}): solved`, r.status === PUZZLE_WON, `need ${need}, ${r.seconds.toFixed(1)} sn, kademe ${r.tier}`);
  }
}

section('Botlu takım: bulmacayı bozmuyorlar, zamanlama odasından çıkıyorlar');
for (const kind of ['memory', 'blocks', 'spikes', 'boulders', 'turret', 'collapse', 'flames', 'braziers'] as PuzzleKind[]) {
  const run = startPuzzleRun(kind, { humans: [CLASS_FOR[kind]], bots: ['warrior', 'healer'] });
  if (!run) { check(`${kind} + bots: placed`, false); continue; }
  const { room, pr } = run;
  const l = pr.puzzle as PuzzleLayout;
  // Bring the bots into the room first: they follow the human to the stone.
  const w = new Walker(room, 'h0');
  const trail: string[] = [];
  until(room, 900, () => {
    w.go(...gatherSpot(l), offStone(l));
    if (process.env.PUZZLE_DEBUG) {
      const hp = playersOf(room).get('h0') as Player;
      const inp = inputsOf(room).get('h0') as PlayerInput;
      trail.push(`${(hp.state.position.x + FOOT_DX).toFixed(2)},${(hp.state.position.y + FOOT_DY).toFixed(2)} in ${inp.dx.toFixed(2)},${inp.dy.toFixed(2)} i${w.i}/${w.path.length}`);
      if (trail.length > 8) trail.shift();
    }
    if (process.env.PUZZLE_DEBUG && stateOf(room, pr).status !== PUZZLE_IDLE && stateOf(room, pr).t0 === nowTick(room) - 1) {
      console.log('    trail', trail.join(' | '));
      console.log('    started during gather at', nowTick(room), 'h0 foot', footTile(playersOf(room).get('h0') as Player).join(','), 'stone', l.sx, l.sy, 'path', JSON.stringify(w.path.slice(w.i)), 'goal', w.goal.join(','));
      dumpStart(room, pr);
    }
    return nowTick(room) > 200;
  });
  // Bots never start a room on their own.
  const idleBefore = stateOf(room, pr).status === PUZZLE_IDLE;
  if (!startRoom(room, pr)) { if (process.env.PUZZLE_DEBUG) dumpStart(room, pr); check(`${kind} + bots: starts`, false); continue; }
  const s = stateOf(room, pr);
  let botInsideLate = 0;
  let botDied = false;
  const startedAt = nowTick(room);
  // Solve while watching the bots.
  const origTick = room['gameTick'].bind(room);
  room['gameTick'] = () => {
    origTick();
    if (s.status !== PUZZLE_ACTIVE) return;
    for (const b of botsOf(room).values()) {
      if (!b.player.state.alive) botDied = true;
      // The body (what collides and what the room grid reads) inside the walls.
      const x = Math.floor(b.player.state.position.x);
      const y = Math.floor(b.player.state.position.y);
      const inside = x > pr.x && y > pr.y && x < pr.x + pr.width - 1 && y < pr.y + pr.height - 1;
      if (inside && nowTick(room) - startedAt > 6 * TICK_RATE) botInsideLate++;
    }
  };
  solve(kind, room, pr);
  const r = resultOf(room, pr);
  check(`${PUZZLE_INFO[kind].name} + 2 bots: solved, bots never started it`, r.status === PUZZLE_WON && idleBefore,
    `${r.status === PUZZLE_WON ? 'kazandı' : 'durum ' + r.status}${idleBefore ? '' : ', önceden başladı'}, ${r.seconds.toFixed(1)} sn, vuruş ${r.hits}, yanlış ${r.miss}`);
  check(`${PUZZLE_INFO[kind].name} + 2 bots: bots out of the running room within 6 s and alive`, botInsideLate === 0 && !botDied,
    `${botInsideLate} bot-ticks inside${botDied ? ', a bot died' : ''}`);
}

section('Hatalı oyun: kademe düşer, üç yanlış kaybettirir');
{
  const run = startPuzzleRun('braziers', { humans: ['mage'], bots: [] });
  if (run && startRoom(run.room, run.pr)) {
    solveBraziers(run.room, run.pr, 1);
    const r = resultOf(run.room, run.pr);
    check('Mangal Sırası: one wrong brazier still solves, not gold', r.status === PUZZLE_WON && r.miss === 1 && r.tier < 3, `kademe ${r.tier}`);
  } else check('Mangal Sırası (one wrong): runs', false);
  const run2 = startPuzzleRun('memory', { humans: ['rogue'], bots: [] });
  if (run2 && startRoom(run2.room, run2.pr)) {
    solveMemory(run2.room, run2.pr, PUZZLE_MAX_MISSES);
    const r = resultOf(run2.room, run2.pr);
    check('Hafıza Karoları: three wrong tiles fail the room', r.status === PUZZLE_FAILED && r.miss === PUZZLE_MAX_MISSES, `yanlış ${r.miss}`);
  } else check('Hafıza Karoları (three wrong): runs', false);
}

section('Başarısızlık katı kilitlemez: her tür bilerek kaybedilir');
for (const kind of PUZZLE_KINDS) {
  broadcasts = [];
  const run = startPuzzleRun(kind, { humans: [CLASS_FOR[kind]], bots: ['healer'] });
  if (!run) { check(`${kind}: placed`, false); continue; }
  const { room, pr } = run;
  if (!startRoom(room, pr)) { if (process.env.PUZZLE_DEBUG) dumpStart(room, pr); check(`${kind}: starts`, false); continue; }
  const l = pr.puzzle as PuzzleLayout;
  const s = stateOf(room, pr);
  // Lose: walk out of the room and wait (boulders end when nobody is inside).
  // The door nearest the start stone, away from the lever (stepping on it wins).
  const door = (() => {
    const tiles = tilesOf(room);
    let best = [l.sx, l.sy];
    let bestD = Infinity;
    for (let y = pr.y; y < pr.y + pr.height; y++) {
      for (let x = pr.x; x < pr.x + pr.width; x++) {
        if (tiles[y][x] !== 'door') continue;
        const d = Math.hypot(x - l.sx, y - l.sy);
        if (d < bestD) { bestD = d; best = [x, y]; }
      }
    }
    return best;
  })();
  const nearLever = (x: number, y: number): boolean => l.gx >= 0 && Math.abs(x - l.gx) <= 1 && Math.abs(y - l.gy) <= 1;
  const w = new Walker(room, 'h0');
  const outside: [number, number] = [door[0] + (door[0] === pr.x ? -2 : door[0] === pr.x + pr.width - 1 ? 2 : 0), door[1] + (door[1] === pr.y ? -2 : door[1] === pr.y + pr.height - 1 ? 2 : 0)];
  if (kind === 'braziers') {
    // Three wrong braziers.
    solveBraziers(room, pr, PUZZLE_MAX_MISSES);
  } else if (kind === 'collapse') {
    // Stand still: the floor gives way under the stone and nothing is left to land on.
    until(room, MAX, () => { idle(room, 'h0'); return s.status !== PUZZLE_ACTIVE; });
  } else {
    until(room, MAX, () => { w.go(outside[0], outside[1], nearLever); return s.status !== PUZZLE_ACTIVE; });
  }
  const r = resultOf(room, pr);
  if (process.env.PUZZLE_DEBUG && r.status !== PUZZLE_FAILED) { console.log('    door', door.join(','), 'outside', outside.join(',')); dumpStart(room, pr); }
  const tiles = tilesOf(room);
  let sealed = false;
  for (let y = pr.y; y < pr.y + pr.height; y++) for (let x = pr.x; x < pr.x + pr.width; x++) if (tiles[y][x] === 'door_locked' || tiles[y][x] === 'door_sealed') sealed = true;
  const allCleared = roomsOf(room).every((rm) => rm.cleared || rm.isStartRoom);
  tick(room);
  const blocked = (room['botWorld'] as { puzzleBlocked: Uint8Array }).puzzleBlocked;
  const noLoot = !broadcasts.some((b) => b.event === 'game:chest_opened');
  check(`${PUZZLE_INFO[kind].name}: failing closes only the bonus`,
    r.status === PUZZLE_FAILED && pr.cleared && pr.featureUsed === true && !sealed && allCleared && blocked[pr.id] === 0 && noLoot,
    `${r.status === PUZZLE_FAILED ? 'kaybetti' : 'durum ' + r.status}${sealed ? ', kapı mühürlü' : ''}${blocked[pr.id] ? ', botlara kapalı' : ''}`);
}

section('Kat yine biter: kaybedilen bulmacadan sonra merdiven');
{
  const run = startPuzzleRun('spikes', { humans: ['rogue'], bots: [] });
  if (run && startRoom(run.room, run.pr)) {
    const { room, pr } = run;
    const s = stateOf(room, pr);
    until(room, MAX, () => { idle(room, 'h0'); return s.status !== PUZZLE_ACTIVE; });
    const world = room['botWorld'] as { stairsX: number; stairsY: number };
    const w = new Walker(room, 'h0');
    const floorBefore = room['currentFloor'] as number;
    const reached = until(room, 6000, () => {
      if ((room['currentFloor'] as number) !== floorBefore) return true;
      if (w.go(world.stairsX, world.stairsY + 1) || Math.hypot(foot(playersOf(room).get('h0') as Player).x - world.stairsX - 0.5, foot(playersOf(room).get('h0') as Player).y - world.stairsY - 0.5) < 1.6) {
        pressInteract(room, 'h0');
      }
      return false;
    });
    check('after a failed spike corridor the stairs take the party down', reached && (room['currentFloor'] as number) === floorBefore + 1,
      `kat ${floorBefore} → ${room['currentFloor']}`);
  } else check('stairs after failure: runs', false);
}

section('Tohumlu modlar: aynı gün, aynı bulmaca odası (gerçek oda)');
{
  const layoutsFor = (mode: GameModeId): string => {
    delete process.env.DM_ROOM;
    reseed(999);
    const room = new GameRoom(io, 'SEED', () => {});
    room.addPlayer(socket('h0'), 'Ahmet');
    room.addPlayer(socket('h1'), 'Ece');
    room.handleSetMode('h0', mode);
    room.startClassSelect('h0');
    room.handleClassSelect('h0', 'warrior');
    room.handleClassSelect('h1', 'mage');
    room.handleReady('h0');
    room.handleReady('h1');
    room['stopGameLoop']();
    const out: string[] = [];
    for (let f = 0; f < 9; f++) {
      out.push(JSON.stringify(roomsOf(room).map((r) => r.puzzle ?? null)));
      reseed(1234 + f); // combat randomness differs; the map must not
      room['floorAdvancedThisTick'] = false; // one advance per tick; the loop is stopped here
      room['advanceToNextFloor']();
      if (room['phase'] === 'shopping') room['endShoppingPhase']();
    }
    room.destroy();
    return out.join('|');
  };
  for (const mode of ['daily', 'weekly'] as GameModeId[]) {
    const a = layoutsFor(mode);
    const b = layoutsFor(mode);
    check(`${mode}: two rooms on the same day get the same puzzle rooms`, a === b && a.includes('"kind"'), a.includes('"kind"') ? '' : 'no puzzle in the first floors');
  }
}

console.log(failures === 0 ? '\nAll puzzle checks passed.\n' : `\n${failures} puzzle check(s) failed.\n`);
process.exit(failures === 0 ? 0 : 1);
