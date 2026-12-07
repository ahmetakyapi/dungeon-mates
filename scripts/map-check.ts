/**
 * Map generation checks: `npm run check:maps`
 *
 * For every floor 1-10 × player count 1-4 × 30 seeds (and every layout
 * archetype forced on its own) this asserts what the rest of the game relies on:
 *
 *   - every room centre is reachable from the start on dry ground
 *   - the stairs (or the boss room) are reachable, and the boss room is a leaf
 *   - the required room categories are present
 *   - shutting a room's doors seals it (nothing walks out past the border ring)
 *   - no doorway is wider than a corridor (three tiles), and corridors are
 *     three tiles wide: a dry walkable tile outside the rooms with a walkable
 *     run under three across either axis is a squeeze; at most 2% of floors
 *     keep one (only where two rooms pinch a passage the generator cannot widen)
 *   - spawn positions are never inside a wall (start room centre row, room
 *     centres, and a standable tile in every room)
 *   - a seeded generator is deterministic (Günlük Sefer)
 *
 * It also prints which archetype each floor rolled.
 *
 *   npx tsx scripts/map-check.ts --dump [dir]   writes an ASCII overview of every
 *                                               archetype (and a .ppm image) to dir
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DungeonGenerator, type DungeonResult } from '../server/dungeon/DungeonGenerator';
import {
  createRng, CORRIDOR_WIDTH, LAYOUT_INFO, LAYOUT_WEIGHTS_BY_FLOOR, isBossFloor,
  type DungeonRoom, type LayoutId, type TileType,
} from '../shared/types';

import { check, finish } from './lib/check';

/** Narrowest corridor and widest doorway, in tiles (DungeonGenerator CORRIDOR_WIDTH). */
const CORRIDOR_MIN = CORRIDOR_WIDTH;
const DIRS: ReadonlyArray<readonly [number, number]> = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const walkable = (t: TileType | undefined): boolean =>
  t === 'floor' || t === 'door' || t === 'door_locked' || t === 'stairs' || t === 'chest' || t === 'lava' || t === 'water';
const liquid = (t: TileType | undefined): boolean => t === 'lava' || t === 'water';
const inRoom = (r: DungeonRoom, x: number, y: number): boolean =>
  x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height;

function flood(d: DungeonResult, sx: number, sy: number, pass: (x: number, y: number, t: TileType) => boolean): Uint8Array {
  const w = d.width;
  const seen = new Uint8Array(w * d.height);
  if (!pass(sx, sy, d.tiles[sy][sx])) return seen;
  const q = [sy * w + sx];
  seen[q[0]] = 1;
  for (let head = 0; head < q.length; head++) {
    const cx = q[head] % w;
    const cy = (q[head] - cx) / w;
    for (const [dx, dy] of DIRS) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= d.height) continue;
      const idx = ny * w + nx;
      if (seen[idx] || !pass(nx, ny, d.tiles[ny][nx])) continue;
      seen[idx] = 1;
      q.push(idx);
    }
  }
  return seen;
}

type Problems = Record<string, number>;

/** Floors inspected / floors with a corridor squeeze, since the last reset. */
const squeeze = { maps: 0, narrow: 0 };
function hasSqueeze(d: DungeonResult, roomMask: Uint8Array): boolean {
  const w = d.width;
  const runOk = (x: number, y: number, ax: number, ay: number): boolean => {
    let run = 1;
    for (let k = 1; k < CORRIDOR_MIN && walkable(d.tiles[y - ay * k]?.[x - ax * k]); k++) run++;
    for (let k = 1; k < CORRIDOR_MIN && walkable(d.tiles[y + ay * k]?.[x + ax * k]); k++) run++;
    return run >= CORRIDOR_MIN;
  };
  for (let y = 1; y < d.height - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const t = d.tiles[y][x];
      if (roomMask[y * w + x] || !walkable(t) || liquid(t)) continue;
      if (!runOk(x, y, 1, 0) || !runOk(x, y, 0, 1)) return true;
    }
  }
  return false;
}
const bump = (p: Problems, key: string): void => { p[key] = (p[key] ?? 0) + 1; };

/** Run every structural assertion on one generated floor. */
function inspect(d: DungeonResult, hasBoss: boolean, problems: Problems): void {
  const w = d.width;
  const start = d.rooms.find((r) => r.isStartRoom);
  if (!start) { bump(problems, 'no start room'); return; }
  if (d.rooms[0] !== start || start.id !== 0) bump(problems, 'start room is not rooms[0]');
  if (d.rooms.some((r, i) => r.id !== i)) bump(problems, 'room ids are not their index');

  // --- connectivity ---
  // The guaranteed route must not cross the open liquid of an islands floor.
  // Pools inside a room are a hazard you may wade through, as before.
  const roomMask = new Uint8Array(w * d.height);
  for (const room of d.rooms) {
    for (let y = room.y; y < room.y + room.height; y++) {
      for (let x = room.x; x < room.x + room.width; x++) roomMask[y * w + x] = 1;
    }
  }
  const dry = (x: number, y: number, t: TileType): boolean => walkable(t) && (!liquid(t) || roomMask[y * w + x] === 1);
  const seen = flood(d, start.centerX, start.centerY, dry);
  for (const room of d.rooms) {
    if (!seen[room.centerY * w + room.centerX]) bump(problems, 'room unreachable from start');
  }
  const anyWalk = flood(d, start.centerX, start.centerY, (_x, _y, t) => walkable(t));
  for (let y = 0; y < d.height; y++) {
    for (let x = 0; x < w; x++) {
      if (walkable(d.tiles[y][x]) && !anyWalk[y * w + x]) { bump(problems, 'orphan walkable tile'); y = d.height; break; }
    }
  }

  // --- exit ---
  const boss = d.rooms.find((r) => r.isBossRoom);
  let stairs = 0;
  let stairsReached = false;
  for (let y = 0; y < d.height; y++) {
    for (let x = 0; x < w; x++) {
      if (d.tiles[y][x] === 'stairs') { stairs++; if (seen[y * w + x]) stairsReached = true; }
    }
  }
  if (hasBoss) {
    if (!boss) bump(problems, 'boss floor without a boss room');
    if (stairs !== 0) bump(problems, 'boss floor has stairs');
    if (boss) {
      if (boss.category !== 'boss') bump(problems, 'boss room category');
      const without = flood(d, start.centerX, start.centerY, (x, y, t) => dry(x, y, t) && !inRoom(boss, x, y));
      for (const room of d.rooms) {
        if (room !== boss && !without[room.centerY * w + room.centerX]) { bump(problems, 'boss room is not a leaf'); break; }
      }
      // Sealing the boss door must actually keep players out.
      const gate = flood(d, start.centerX, start.centerY, (x, y, t) => walkable(t) && !(t === 'door' && inRoom(boss, x, y)));
      if (gate[boss.centerY * w + boss.centerX]) bump(problems, 'boss room reachable past sealed doors');
    }
  } else {
    if (boss) bump(problems, 'boss room on a floor without a boss');
    if (stairs !== 1) bump(problems, `stairs count ${stairs}`);
    else if (!stairsReached) bump(problems, 'stairs unreachable');
  }

  // --- categories ---
  if (start.category !== 'start' || !start.cleared) bump(problems, 'start room category');
  const plain = d.rooms.filter((r) => r.category === 'normal').length;
  if (d.layout !== 'gauntlet' && plain < 1) bump(problems, 'no plain combat room');
  if (d.layout === 'gauntlet' && !d.rooms.some((r) => r.category === 'shrine')) bump(problems, 'gauntlet without a shrine');
  for (const room of d.rooms) {
    if ((room.category === 'shrine' || room.category === 'arena' || room.category === 'rest') && !room.cleared) {
      bump(problems, 'safe room not pre-cleared');
    }
  }

  // --- doors and sealing ---
  for (const room of d.rooms) {
    let doors = 0;
    for (let y = room.y; y < room.y + room.height; y++) {
      for (let x = room.x; x < room.x + room.width; x++) {
        if (d.tiles[y][x] !== 'door') continue;
        doors++;
        const border = x === room.x || y === room.y || x === room.x + room.width - 1 || y === room.y + room.height - 1;
        if (!border) bump(problems, 'door off the room border');
      }
    }
    if (doors === 0) bump(problems, 'room without a door');
    const inside = flood(d, room.centerX, room.centerY, (_x, _y, t) => walkable(t) && t !== 'door');
    let leaked = false;
    for (let y = 0; y < d.height && !leaked; y++) {
      for (let x = 0; x < w; x++) {
        if (inside[y * w + x] && !inRoom(room, x, y)) { leaked = true; break; }
      }
    }
    if (leaked) bump(problems, 'room not sealed by its doors');

    // Doorway width: runs of door tiles along each side.
    const sides: Array<Array<[number, number]>> = [[], [], [], []];
    for (let x = room.x; x < room.x + room.width; x++) {
      sides[0].push([x, room.y]);
      sides[1].push([x, room.y + room.height - 1]);
    }
    for (let y = room.y; y < room.y + room.height; y++) {
      sides[2].push([room.x, y]);
      sides[3].push([room.x + room.width - 1, y]);
    }
    for (const side of sides) {
      let run = 0;
      for (const [x, y] of side) {
        run = d.tiles[y][x] === 'door' ? run + 1 : 0;
        if (run > CORRIDOR_MIN) { bump(problems, `doorway wider than ${CORRIDOR_MIN}`); break; }
      }
    }
  }

  // --- corridor width: counted, not bumped (a squeeze between two rooms may survive) ---
  squeeze.maps++;
  if (hasSqueeze(d, roomMask)) squeeze.narrow++;

  // --- spawns ---
  for (const room of d.rooms) {
    const centre = d.tiles[room.centerY][room.centerX];
    if (!walkable(centre) || centre === 'door') bump(problems, 'room centre not standable');
    // The four tiles a centre-spawned monster's body overlaps.
    for (const [dx, dy] of [[-1, -1], [0, -1], [-1, 0], [0, 0]]) {
      if (!walkable(d.tiles[room.centerY + dy]?.[room.centerX + dx])) { bump(problems, 'room centre boxed in'); break; }
    }
    // At least four standable, door-free tiles reachable from the centre.
    const reach = flood(d, room.centerX, room.centerY, (x, y, t) => walkable(t) && t !== 'door' && inRoom(room, x, y));
    let standable = 0;
    for (let i = 0; i < reach.length; i++) standable += reach[i];
    if (standable < 4) bump(problems, 'room has no space to spawn in');
  }
  // Players spawn on the start room's centre tile and its neighbours.
  if (!walkable(d.tiles[start.centerY][start.centerX])) bump(problems, 'player spawn in a wall');
  for (let y = start.y; y < start.y + start.height; y++) {
    for (let x = start.x; x < start.x + start.width; x++) {
      if (liquid(d.tiles[y][x])) { bump(problems, 'hazard in the start room'); y = d.height; break; }
    }
  }
}

function render(d: DungeonResult): string {
  const glyph: Record<string, string> = {
    void: ' ', wall: '#', floor: '.', door: '+', door_locked: '+', door_sealed: '+',
    stairs: '>', chest: '$', lava: '~', water: '~',
  };
  const rows = d.tiles.map((row) => row.map((t) => glyph[t] ?? '?'));
  const mark: Record<string, string> = {
    start: 'S', boss: 'B', treasure: 'T', rest: 'R', trap: 'X', shrine: 'A', arena: 'M', champion: 'C',
  };
  for (const room of d.rooms) {
    const m = mark[room.category];
    if (m && rows[room.centerY][room.centerX] !== '>') rows[room.centerY][room.centerX] = m;
  }
  return rows.map((r) => r.join('').replace(/\s+$/, '')).join('\n');
}

/** Tiny dependency-free image: binary PPM, 4 px per tile. */
function renderPpm(d: DungeonResult): Buffer {
  const S = 4;
  const colors: Record<string, [number, number, number]> = {
    void: [10, 9, 14], wall: [86, 78, 96], floor: [176, 160, 140], door: [226, 160, 60], door_locked: [226, 160, 60],
    door_sealed: [226, 60, 60], stairs: [80, 220, 120], chest: [250, 210, 60], lava: [230, 80, 30], water: [50, 120, 210],
  };
  const tint: Record<string, [number, number, number]> = {
    start: [90, 200, 120], boss: [220, 70, 70], treasure: [240, 200, 80], rest: [80, 200, 170], trap: [240, 130, 50],
    shrine: [190, 130, 250], arena: [240, 80, 110], champion: [250, 120, 140],
  };
  const w = d.width * S;
  const h = d.height * S;
  const px = Buffer.alloc(w * h * 3);
  for (let y = 0; y < d.height; y++) {
    for (let x = 0; x < d.width; x++) {
      let c = colors[d.tiles[y][x]] ?? [255, 0, 255];
      if (d.tiles[y][x] === 'floor') {
        const room = d.rooms.find((r) => inRoom(r, x, y));
        const t = room ? tint[room.category] : undefined;
        if (t) c = [Math.round((c[0] + t[0]) / 2), Math.round((c[1] + t[1]) / 2), Math.round((c[2] + t[2]) / 2)];
      }
      for (let sy = 0; sy < S; sy++) {
        for (let sx = 0; sx < S; sx++) {
          const o = ((y * S + sy) * w + x * S + sx) * 3;
          px[o] = c[0]; px[o + 1] = c[1]; px[o + 2] = c[2];
        }
      }
    }
  }
  return Buffer.concat([Buffer.from(`P6\n${w} ${h}\n255\n`, 'ascii'), px]);
}

// --------------------------------------------------------------------------

const dumpAt = process.argv.indexOf('--dump');
if (dumpAt >= 0) {
  const dir = process.argv[dumpAt + 1] ?? 'map-dump';
  mkdirSync(dir, { recursive: true });
  const samples: Array<{ layout: LayoutId; floor: number; players: number; boss: boolean }> = [
    { layout: 'classic', floor: 1, players: 1, boss: false },
    { layout: 'labyrinth', floor: 2, players: 1, boss: false },
    { layout: 'hall', floor: 3, players: 1, boss: true },
    { layout: 'cavern', floor: 5, players: 1, boss: true },
    { layout: 'islands', floor: 8, players: 1, boss: true },
    { layout: 'islands', floor: 7, players: 2, boss: true },
    { layout: 'ring', floor: 10, players: 1, boss: true },
    { layout: 'ring', floor: 10, players: 4, boss: true },
    { layout: 'gauntlet', floor: 5, players: 1, boss: true },
    { layout: 'hall', floor: 9, players: 3, boss: false },
    { layout: 'labyrinth', floor: 6, players: 4, boss: false },
    { layout: 'cavern', floor: 6, players: 2, boss: false },
  ];
  for (const s of samples) {
    const d = new DungeonGenerator().generate(s.floor, s.players, { layout: s.layout, hasBoss: s.boss, rng: createRng(4242 + s.floor * 7 + s.players) });
    const name = `${s.layout}-f${s.floor}-p${s.players}`;
    const header = `${LAYOUT_INFO[d.layout].name} (${d.layout}) · kat ${s.floor} · ${s.players} oyuncu · ${d.width}x${d.height} · ${d.rooms.length} oda\n` +
      'S başlangıç  B boss  T hazine  R dinlenme  X tuzak  A sunak  M meydan  C şampiyon  > merdiven  $ sandık  + kapı  ~ sıvı\n\n';
    writeFileSync(join(dir, `${name}.txt`), header + render(d) + '\n');
    writeFileSync(join(dir, `${name}.ppm`), renderPpm(d));
    console.log(`wrote ${name} (${d.layout})`);
  }
  process.exit(0);
}

console.log('\nMap generation');

const SEEDS = 30;
const started = Date.now();

// --- every floor × player count × seed, with the floor's own layout table ---
{
  const problems: Problems = {};
  const perFloor: Record<number, Record<string, number>> = {};
  let fallbacks = 0;
  let total = 0;
  let roomsMin = Infinity;
  for (let floor = 1; floor <= 10; floor++) {
    perFloor[floor] = {};
    const allowed = new Set((LAYOUT_WEIGHTS_BY_FLOOR[floor] ?? []).map(([id]) => id));
    for (let players = 1; players <= 4; players++) {
      for (let seed = 0; seed < SEEDS; seed++) {
        const d = new DungeonGenerator().generate(floor, players, { rng: createRng(floor * 100003 + players * 1009 + seed) });
        total++;
        perFloor[floor][d.layout] = (perFloor[floor][d.layout] ?? 0) + 1;
        if (!allowed.has(d.layout)) fallbacks++;
        roomsMin = Math.min(roomsMin, d.rooms.length);
        inspect(d, isBossFloor('story', floor), problems);
      }
    }
  }
  console.log('\n  Archetype per floor (120 maps each)');
  for (let floor = 1; floor <= 10; floor++) {
    const line = Object.entries(perFloor[floor]).sort((a, b) => b[1] - a[1])
      .map(([id, n]) => `${LAYOUT_INFO[id as LayoutId].name} ${Math.round((n / (4 * SEEDS)) * 100)}%`).join(', ');
    console.log(`    kat ${String(floor).padStart(2)}  ${line}`);
  }
  console.log('');
  const list = Object.entries(problems).map(([k, n]) => `${k} ×${n}`).join('; ');
  check(`all ${total} floors pass every assertion`, list === '', list);
  check('fallbacks to the classic layout are rare', fallbacks <= total * 0.03, `${fallbacks}/${total}`);
  check('every floor has at least 3 rooms', roomsMin >= 3, `min ${roomsMin}`);
  check(`corridors are ${CORRIDOR_MIN} tiles wide: a squeeze survives on ≤ 2% of floors`, squeeze.narrow <= squeeze.maps * 0.02, `${squeeze.narrow}/${squeeze.maps}`);
}

// --- every archetype forced, boss and no-boss, all player counts ---
{
  const layouts: LayoutId[] = ['classic', 'cavern', 'hall', 'labyrinth', 'islands', 'ring', 'gauntlet'];
  for (const layout of layouts) {
    const problems: Problems = {};
    let kept = 0;
    let total = 0;
    squeeze.maps = 0;
    squeeze.narrow = 0;
    for (let players = 1; players <= 4; players++) {
      for (let seed = 0; seed < SEEDS; seed++) {
        for (const boss of layout === 'gauntlet' ? [true] : [true, false]) {
          const floor = boss ? 8 : 6;
          const d = new DungeonGenerator().generate(floor, players, { layout, hasBoss: boss, rng: createRng(seed * 31 + players * 7 + (boss ? 1 : 0)) });
          total++;
          if (d.layout === layout) kept++;
          inspect(d, boss, problems);
        }
      }
    }
    const list = Object.entries(problems).map(([k, n]) => `${k} ×${n}`).join('; ');
    check(`${layout}: ${total} forced maps are valid`, list === '', list);
    check(`${layout}: keeps its own shape`, kept >= total * 0.9, `${kept}/${total}`);
    check(`${layout}: corridors ${CORRIDOR_MIN} wide (squeeze on ≤ 3% of floors)`, squeeze.narrow <= total * 0.03, `${squeeze.narrow}/${total}`);
  }
}

// --- endless floors past 10 (theme loops, boss every third floor) ---
{
  const problems: Problems = {};
  for (let floor = 11; floor <= 40; floor++) {
    for (let players = 1; players <= 4; players += 3) {
      const boss = isBossFloor('endless', floor);
      const d = new DungeonGenerator().generate(floor, players, { hasBoss: boss, rng: createRng(floor * 77 + players) });
      inspect(d, boss, problems);
    }
  }
  const list = Object.entries(problems).map(([k, n]) => `${k} ×${n}`).join('; ');
  check('endless floors 11-40 are valid', list === '', list);
}

// --- determinism: the daily run depends on it ---
{
  let same = true;
  for (let floor = 1; floor <= 10; floor++) {
    const a = new DungeonGenerator().generate(floor, 2, { rng: createRng(20261205 + floor) });
    const b = new DungeonGenerator().generate(floor, 2, { rng: createRng(20261205 + floor) });
    if (a.layout !== b.layout || render(a) !== render(b) || JSON.stringify(a.rooms) !== JSON.stringify(b.rooms)) same = false;
  }
  check('same seed, same dungeon', same);
  const c = new DungeonGenerator().generate(4, 2, { rng: createRng(1) });
  const e = new DungeonGenerator().generate(4, 2, { rng: createRng(2) });
  check('different seed, different dungeon', render(c) !== render(e));
}

console.log(`\n  ${((Date.now() - started) / 1000).toFixed(1)} s`);
finish('maps');
