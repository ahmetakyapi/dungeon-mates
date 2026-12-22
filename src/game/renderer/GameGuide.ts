// ==========================================
// Dungeon Mates — in-world guidance
//
// Where to go and what matters, drawn into the world rather than onto the HUD:
//
//   - Objective chevron: once the hero is out of a fight, a small chevron
//     circles their feet pointing along the WALKING path (a breadth-first
//     distance field over the floor, not a straight line through walls) to
//     the open stairs, the opened boss gate, or the nearest room still to
//     clear. Strong for a few seconds after a room is cleared, then faint.
//     A soft beacon marks the target itself when it is on screen.
//   - Unexplored doorways: an open door with undiscovered ground behind it
//     glints amber (the minimap's "passage not entered" in the world).
//   - Aggro: a short "!" pops over a monster the moment it turns on YOU.
//   - Teammate arrows: a living teammate off screen gets a disc in their class
//     colour at the screen edge pointing at them; a downed one pulses red.
//   - [guide] Objective edge marker: when calm and the route leaves the screen,
//     a disc + arrow at the screen edge where the route goes off it, with a
//     pill ("Sıradaki Oda · 2 oda"), clear of the HUD bands, the touch
//     controls and the corner map (renderer/hudBand.ts).
//   - [guide] Uncleared doorways: an open door into a room that still holds
//     monsters glows ember while calm (fades out in a fight).
//   - [guide] The route itself is published to game/guide-state.ts, so the
//     minimap draws the same way the chevron points. All of the objective
//     guidance follows the "Yön İşaretleri" preference (default on).
//
// Fixed buffers, no allocation per frame (the distance field is rebuilt into
// the same typed arrays at most every couple of seconds).
// ==========================================

import type { GameState, MonsterState, PlayerState, TileType } from '../../../shared/types';
import { TILE_SIZE, CLASS_STATS, MONSTER_STATS, isArenaMode } from '../../../shared/types';
import type { Camera } from './Camera';
import { TextKind, type WorldText } from './WorldText';
import { hudBand } from './hudBand';
import { GUIDE_ROUTE_MAX, guideEnabled, guideState } from '../guide-state';
import { liveKeyCaps } from '../../lib/keybind-store';

const T = TILE_SIZE;
const OBJ_NONE = 0;
const OBJ_STAIRS = 1;
const OBJ_BOSS = 2;
const OBJ_ROOM = 3;
const OBJ_COLOR = ['#ffffff', '#7fd8ff', '#ff8a6b', '#ffb070'] as const;
/** [start-goal] Entry seal: colour, how long it stays bright on a new floor, its fade, and its resting strength. */
const START_COLOR = '#ffd98a';

/** [soft-beam] A column of light baked once per colour: brightest at its foot, soft sides, gone at the top. */
const BEAM_W = 64;
const BEAM_H = 160;
const beams = new Map<string, HTMLCanvasElement>();
function lightBeam(color: string): HTMLCanvasElement {
  const hit = beams.get(color);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = BEAM_W; c.height = BEAM_H;
  const g = c.getContext('2d');
  if (g) {
    const side = g.createLinearGradient(0, 0, BEAM_W, 0);
    side.addColorStop(0, `${color}00`);
    side.addColorStop(0.3, `${color}38`);
    side.addColorStop(0.46, `${color}a0`);
    side.addColorStop(0.5, '#ffffffc0');
    side.addColorStop(0.54, `${color}a0`);
    side.addColorStop(0.7, `${color}38`);
    side.addColorStop(1, `${color}00`);
    g.fillStyle = side;
    g.fillRect(0, 0, BEAM_W, BEAM_H);
    g.globalCompositeOperation = 'destination-in';
    const up = g.createLinearGradient(0, 0, 0, BEAM_H);
    up.addColorStop(0, 'rgba(0,0,0,0)');
    up.addColorStop(0.45, 'rgba(0,0,0,0.35)');
    up.addColorStop(0.9, 'rgba(0,0,0,1)');
    up.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = up;
    g.fillRect(0, 0, BEAM_W, BEAM_H);
  }
  beams.set(color, c);
  return c;
}

const START_BRIGHT_S = 9;
const START_FADE_S = 4;
const START_REST = 0.3;
/** [guide] Edge marker pill: what the target is, and its plate edge. */
const OBJ_LABEL = ['', 'Merdiven', 'Boss Kapısı', 'Sıradaki Oda'] as const;
const OBJ_EDGE = ['', 'rgba(127,216,255,0.7)', 'rgba(255,138,107,0.75)', 'rgba(255,176,112,0.75)'] as const;
/** "N oda" for the pill, prebuilt (no string building per frame). */
const ROOMS_LABEL: readonly string[] = ['', '1 oda', '2 oda', '3 oda', '4 oda', '5 oda', '6 oda', '7 oda', '8 oda', '9 oda', '9+ oda'];
const DOOR_EMBER = '#ff6a3d';
const DOOR_EMBER_HI = '#ffc9a0';
/** Seconds without a fight before the chevron appears, and how long it stays strong. */
const CALM_DELAY = 1.1;
/** [guide] Edge marker vs the local hero: head height above the tile (logical px), clear radius, fade width. */
const EDGE_HERO_HEAD = 14;
const EDGE_HERO_CLEAR = 30;
const EDGE_HERO_FADE = 26;
const CALM_STRONG = 7;
const MAX_POPS = 12;
const POP_TIME = 0.75;
const MAX_DOORS = 256;

// First-floor control hints (keyboard only; touch shows labelled buttons).
// Shown one at a time, under the hero, each gone for good once done.
const HINT_KEY = 'dm-guide-hints-v1';
const HINT_MOVE = 1;
const HINT_ATTACK = 2;
const HINT_DODGE = 4;
const HINT_MAX_S = 10;

function walkable(t: TileType | undefined): boolean {
  return t !== undefined && t !== 'wall' && t !== 'void' && t !== 'lava';
}

export class GameGuide {
  // --- distance field ---
  private w = 0;
  private h = 0;
  private dist = new Int32Array(0);
  private queue = new Int32Array(0);
  private fieldKey = -1;
  private fieldAge = 0;
  // --- objective ---
  private objKind = OBJ_NONE;
  private objX = 0;
  private objY = 0;
  private objTimer = 0;
  private stairsX = -1;
  private stairsY = -1;
  private scanKey = -1;
  private scanAge = 0;
  private calm = 0;
  private calmRoom = -1;
  private chevAlpha = 0;
  private chevAngle = 0;
  /** [calm-guide] Smoothed edge marker position / angle. */
  private edgeX = 0;
  private edgeY = 0;
  private edgeA = 0;
  private edgeHas = false;
  private chevHas = false;
  private pathLeft = 0;
  // --- [guide] route, rooms, edge marker ---
  private roomAt = new Int16Array(0);
  private roomKey = -1;
  private routeTile = -1;
  private routeField = -1;
  private calmK = 0;
  private edgeAlpha = 0;
  private lastDt = 0;
  private readonly routeX = guideState.routeX;
  private readonly routeY = guideState.routeY;
  private heroX = 0;
  private heroY = 0;
  // --- doors ---
  private readonly doorX = new Int16Array(MAX_DOORS);
  private readonly doorY = new Int16Array(MAX_DOORS);
  private doorN = 0;
  // --- aggro pops ---
  private readonly prevTarget = new Map<string, string | null>();
  private readonly popId: string[] = new Array<string>(MAX_POPS).fill('');
  private readonly popT = new Float32Array(MAX_POPS);
  private pruneTick = 0;
  private time = 0;
  // --- first-floor hints ---
  private hintsDone = -1;
  private hintNow = 0;
  private hintT = 0;
  private hintAlpha = 0;
  private spawnX = NaN;
  private spawnY = 0;
  private lastAttackSeen = -1;
  private lastHp = -1;
  private hurt = false;
  /** Keyboard hints are off on touch devices (set by the renderer). */
  hintsEnabled = true;
  /** [start-goal] Floor key the entry seal belongs to, seconds on this floor, the start room's centre (tiles). */
  private startKey = 0;
  private floorT = 0;
  private startX = -1;
  private startY = 0;

  /** Per frame, before drawing. `threat`: awake monsters near the hero. */
  update(state: GameState, localId: string, dt: number, threat: number): void {
    this.time += dt;
    this.lastDt = dt;
    const d = state.dungeon;
    const local = state.players[localId];
    const key = (d.currentFloor * 7919 + d.width * 31 + d.height) | 0;
    this.scanAge += dt;
    if (key !== this.startKey) {
      // [start-goal] A new floor: the entry seal is bright for its first seconds.
      this.startKey = key;
      this.floorT = 0;
      this.startX = -1;
      for (let i = 0; i < d.rooms.length; i++) {
        const r = d.rooms[i];
        if (r.isStartRoom) { this.startX = r.centerX; this.startY = r.centerY; break; }
      }
      // [start-goal] Arenada başlangıç yok (mühür çizilmiyor, "Başlangıç" yazısı tek başına kalıyordu).
      if (isArenaMode(state.mode)) this.startX = -1;
    }
    this.floorT += dt;
    if (key !== this.scanKey || this.scanAge > 2.5) this.scan(state, key);
    if (key !== this.roomKey || this.roomAt.length !== d.width * d.height) this.buildRoomGrid(state, key);

    // Calm: alive, nothing awake close by, and the room underfoot is cleared (or a corridor).
    let roomId = -1;
    let roomCleared = true;
    if (local) {
      const rooms = d.rooms;
      const px = local.position.x, py = local.position.y;
      for (let i = 0; i < rooms.length; i++) {
        const r = rooms[i];
        if (px >= r.x && px < r.x + r.width && py >= r.y && py < r.y + r.height) { roomId = r.id; roomCleared = r.cleared || r.isStartRoom; break; }
      }
    }
    const calmNow = !!local && local.alive && threat === 0 && roomCleared && state.phase !== 'boss';
    if (calmNow) {
      this.calm += dt;
      // Walking into a new (cleared) room restarts the strong window once.
      if (roomId !== this.calmRoom && roomId !== -1 && this.calm > CALM_STRONG) this.calm = CALM_DELAY;
    } else {
      this.calm = 0;
    }
    if (roomId !== -1) this.calmRoom = roomId;

    this.objTimer -= dt;
    if (this.objTimer <= 0) {
      this.objTimer = 0.4;
      this.pickObjective(state, local);
    }
    this.fieldAge += dt;
    if (this.objKind !== OBJ_NONE) {
      const fk = (this.objKind * 1000003 + this.objY * 4099 + this.objX) | 0;
      if (fk !== this.fieldKey || this.fieldAge > 2.5) this.buildField(state, fk);
    }

    // Chevron direction along the path.
    this.chevHas = false;
    if (local && this.objKind !== OBJ_NONE && this.dist.length === this.w * this.h) {
      const hx = Math.floor(local.position.x), hy = Math.floor(local.position.y);
      let cx = hx, cy = hy;
      let cd = hx >= 0 && hy >= 0 && hx < this.w && hy < this.h ? this.dist[hy * this.w + hx] : -1;
      this.pathLeft = cd;
      if (cd > 0) {
        for (let step = 0; step < 5 && cd > 0; step++) {
          let bx = cx, by = cy, bd = cd;
          for (let k = 0; k < 8; k++) {
            const nx = cx + (k === 0 || k === 4 || k === 5 ? 1 : k === 1 || k === 6 || k === 7 ? -1 : 0);
            const ny = cy + (k === 2 || k === 4 || k === 6 ? 1 : k === 3 || k === 5 || k === 7 ? -1 : 0);
            if (nx < 0 || ny < 0 || nx >= this.w || ny >= this.h) continue;
            const v = this.dist[ny * this.w + nx];
            // Diagonals only when both side cells are open (no cutting wall corners).
            if (k >= 4 && (this.dist[cy * this.w + nx] < 0 || this.dist[ny * this.w + cx] < 0)) continue;
            if (v >= 0 && v < bd) { bd = v; bx = nx; by = ny; }
          }
          if (bd === cd) break;
          cx = bx; cy = by; cd = bd;
        }
        const ax = cx + 0.5 - local.position.x, ay = cy + 0.5 - local.position.y;
        if (ax * ax + ay * ay > 0.01) {
          const target = Math.atan2(ay, ax);
          if (this.chevAlpha < 0.02) this.chevAngle = target;
          let diff = target - this.chevAngle;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          this.chevAngle += diff * (1 - Math.exp(-dt * 3.2)); // [calm-guide] slow turn (8 swung it about)
          this.chevHas = true;
        }
      } else if (cd < 0) {
        // Unreachable from here (standing in a doorway being sealed…): straight line.
        this.chevAngle = Math.atan2(this.objY + 0.5 - local.position.y, this.objX + 0.5 - local.position.x);
        this.chevHas = true;
        this.pathLeft = 99;
      }
    }
    const on = guideEnabled();
    const show = on && this.chevHas && this.calm > CALM_DELAY && this.pathLeft > 3;
    const want = show ? (this.calm < CALM_STRONG ? 0.8 : 0.5) : 0;
    this.chevAlpha += (want - this.chevAlpha) * (1 - Math.exp(-dt * 5));
    // [guide] Calm factor for the door glow (0 in a fight, eases in after it).
    const calmWant = on && this.calm > CALM_DELAY ? 1 : 0;
    this.calmK += (calmWant - this.calmK) * (1 - Math.exp(-dt * (calmWant ? 3 : 8)));
    // [guide] The route for the map and the edge marker: when the hero changes tile or the field is rebuilt.
    if (local) {
      this.heroX = local.position.x; this.heroY = local.position.y;
      const tile = Math.floor(local.position.y) * this.w + Math.floor(local.position.x);
      if (tile !== this.routeTile || this.fieldKey !== this.routeField) this.buildRoute(local);
    }

    this.updateHints(state, local, dt, threat);

    // Aggro pops.
    for (let i = 0; i < MAX_POPS; i++) if (this.popT[i] > 0) this.popT[i] = Math.max(0, this.popT[i] - dt);
    for (const id in state.monsters) {
      const m = state.monsters[id];
      if (!m.alive) continue;
      const prev = this.prevTarget.get(id);
      const cur = m.targetPlayerId;
      if (prev !== cur) {
        if (cur === localId && prev !== undefined) this.addPop(id);
        this.prevTarget.set(id, cur);
      }
    }
    if (++this.pruneTick >= 120) {
      this.pruneTick = 0;
      for (const id of this.prevTarget.keys()) if (!state.monsters[id]) this.prevTarget.delete(id);
    }
  }

  private addPop(id: string): void {
    let slot = 0;
    for (let i = 0; i < MAX_POPS; i++) {
      if (this.popT[i] <= 0) { slot = i; break; }
      if (this.popT[i] < this.popT[slot]) slot = i;
    }
    this.popId[slot] = id;
    this.popT[slot] = POP_TIME;
  }

  /** Stairs and door positions; once per floor and every few seconds (doors open, stairs appear). */
  private scan(state: GameState, key: number): void {
    this.scanKey = key;
    this.scanAge = 0;
    const tiles = state.dungeon.tiles;
    this.stairsX = -1;
    this.stairsY = -1;
    this.doorN = 0;
    for (let y = 0; y < tiles.length; y++) {
      const row = tiles[y];
      for (let x = 0; x < row.length; x++) {
        const t = row[x];
        if (t === 'stairs' && this.stairsX < 0) { this.stairsX = x; this.stairsY = y; }
        else if ((t === 'door' || t === 'door_locked' || t === 'door_sealed') && this.doorN < MAX_DOORS) {
          this.doorX[this.doorN] = x; this.doorY[this.doorN] = y; this.doorN++;
        }
      }
    }
  }

  private pickObjective(state: GameState, local: PlayerState | undefined): void {
    const rooms = state.dungeon.rooms;
    let allCleared = true;
    let restCleared = true;
    let boss: (typeof rooms)[number] | null = null;
    for (let i = 0; i < rooms.length; i++) {
      const r = rooms[i];
      if (r.isBossRoom) { boss = r; if (!r.cleared) allCleared = false; continue; }
      if (!r.cleared && !r.isStartRoom) { allCleared = false; restCleared = false; }
    }
    if (allCleared && this.stairsX >= 0) {
      this.objKind = OBJ_STAIRS; this.objX = this.stairsX; this.objY = this.stairsY; this.publish(-1); return;
    }
    if (boss && !boss.cleared && restCleared) {
      this.objKind = OBJ_BOSS; this.objX = Math.floor(boss.centerX); this.objY = Math.floor(boss.centerY);
      this.publish(rooms.indexOf(boss)); return;
    }
    if (!local) { this.objKind = OBJ_NONE; this.publish(-1); return; }
    // Nearest room still to clear (by path when the field covers it, else straight).
    let best = -1, bestD = Infinity;
    for (let i = 0; i < rooms.length; i++) {
      const r = rooms[i];
      if (r.cleared || r.isStartRoom || r.isBossRoom) continue;
      const dx = r.centerX - local.position.x, dy = r.centerY - local.position.y;
      const dd = dx * dx + dy * dy;
      if (dd < bestD) { bestD = dd; best = i; }
    }
    if (best < 0) { this.objKind = OBJ_NONE; this.publish(-1); return; }
    this.objKind = OBJ_ROOM;
    this.objX = Math.floor(rooms[best].centerX);
    this.objY = Math.floor(rooms[best].centerY);
    this.publish(best);
  }

  /** [guide] Share the objective with the minimap (game/guide-state.ts). */
  private publish(roomIndex: number): void {
    const g = guideState;
    if (g.kind === this.objKind && g.x === this.objX && g.y === this.objY && g.roomIndex === roomIndex) return;
    g.kind = this.objKind; g.x = this.objX; g.y = this.objY; g.roomIndex = roomIndex;
    g.version++;
  }

  /** [guide] Room index + 1 per tile (0 in corridors), once per floor. */
  private buildRoomGrid(state: GameState, key: number): void {
    this.roomKey = key;
    const w = state.dungeon.width, h = state.dungeon.height;
    if (this.roomAt.length !== w * h) this.roomAt = new Int16Array(w * h);
    const grid = this.roomAt;
    grid.fill(0);
    const rooms = state.dungeon.rooms;
    for (let i = 0; i < rooms.length; i++) {
      const r = rooms[i];
      for (let y = r.y; y < r.y + r.height; y++) {
        if (y < 0 || y >= h) continue;
        for (let x = r.x; x < r.x + r.width; x++) if (x >= 0 && x < w) grid[y * w + x] = i + 1;
      }
    }
  }

  /**
   * [guide] Walk the distance field down from the hero's tile to the target:
   * the route for the map, and how many rooms it still enters.
   */
  private buildRoute(local: PlayerState): void {
    const g = guideState;
    this.routeField = this.fieldKey;
    const w = this.w, h = this.h;
    let x = Math.floor(local.position.x), y = Math.floor(local.position.y);
    this.routeTile = y * w + x;
    let n = 0;
    let rooms = 0;
    if (this.objKind !== OBJ_NONE && this.dist.length === w * h && x >= 0 && y >= 0 && x < w && y < h && this.roomAt.length === w * h) {
      let d = this.dist[y * w + x];
      let lastRoom = this.roomAt[y * w + x];
      while (d > 0 && n < GUIDE_ROUTE_MAX) {
        let bx = x, by = y, bd = d;
        if (x > 0) { const v = this.dist[y * w + x - 1]; if (v >= 0 && v < bd) { bd = v; bx = x - 1; by = y; } }
        if (x < w - 1) { const v = this.dist[y * w + x + 1]; if (v >= 0 && v < bd) { bd = v; bx = x + 1; by = y; } }
        if (y > 0) { const v = this.dist[(y - 1) * w + x]; if (v >= 0 && v < bd) { bd = v; bx = x; by = y - 1; } }
        if (y < h - 1) { const v = this.dist[(y + 1) * w + x]; if (v >= 0 && v < bd) { bd = v; bx = x; by = y + 1; } }
        if (bd === d) break;
        x = bx; y = by; d = bd;
        this.routeX[n] = x; this.routeY[n] = y; n++;
        const r = this.roomAt[y * w + x];
        if (r !== 0 && r !== lastRoom) rooms++;
        if (r !== 0) lastRoom = r;
      }
    }
    g.routeN = n;
    g.roomsAhead = rooms;
    g.version++;
  }

  private buildField(state: GameState, fk: number): void {
    this.fieldKey = fk;
    this.fieldAge = 0;
    const tiles = state.dungeon.tiles;
    const w = state.dungeon.width, h = state.dungeon.height;
    if (w !== this.w || h !== this.h || this.dist.length !== w * h) {
      this.w = w; this.h = h;
      this.dist = new Int32Array(w * h);
      this.queue = new Int32Array(w * h);
    }
    const dist = this.dist, q = this.queue;
    dist.fill(-1);
    // Seed: the target tile, or the nearest walkable one around it (a room
    // centre can hold an altar; the stairs tile itself is walkable).
    let seed = -1;
    for (let r = 0; r <= 3 && seed < 0; r++) {
      for (let dy = -r; dy <= r && seed < 0; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          const x = this.objX + dx, y = this.objY + dy;
          if (x < 0 || y < 0 || x >= w || y >= h) continue;
          if (walkable(tiles[y]?.[x])) { seed = y * w + x; break; }
        }
      }
    }
    if (seed < 0) return;
    let head = 0, tail = 0;
    dist[seed] = 0;
    q[tail++] = seed;
    while (head < tail) {
      const i = q[head++];
      const x = i % w, y = (i - x) / w;
      const nd = dist[i] + 1;
      if (x > 0) { const j = i - 1; if (dist[j] < 0 && walkable(tiles[y][x - 1])) { dist[j] = nd; q[tail++] = j; } }
      if (x < w - 1) { const j = i + 1; if (dist[j] < 0 && walkable(tiles[y][x + 1])) { dist[j] = nd; q[tail++] = j; } }
      if (y > 0) { const j = i - w; if (dist[j] < 0 && walkable(tiles[y - 1][x])) { dist[j] = nd; q[tail++] = j; } }
      if (y < h - 1) { const j = i + w; if (dist[j] < 0 && walkable(tiles[y + 1][x])) { dist[j] = nd; q[tail++] = j; } }
    }
  }

  /**
   * World-space pass (inside the zoom transform, under entities): the objective
   * chevron at the hero's feet, the target beacon, unexplored doorway glints.
   * `fog[y][x]`: 0 hidden, 1 explored, 2 visible.
   */
  renderGround(
    ctx: CanvasRenderingContext2D, state: GameState, local: PlayerState | undefined,
    camX: number, camY: number, camera: Camera, fog: ReadonlyArray<ReadonlyArray<number>>,
  ): void {
    const t = this.time;
    // --- unexplored doorways; [guide] doorways into uncleared rooms ---
    const tiles = state.dungeon.tiles;
    const rooms = state.dungeon.rooms;
    const grid = this.roomAt;
    const gw = state.dungeon.width;
    const ember = this.calmK > 0.02 && grid.length === gw * state.dungeon.height;
    for (let i = 0; i < this.doorN; i++) {
      const x = this.doorX[i], y = this.doorY[i];
      if (tiles[y]?.[x] !== 'door') continue;
      if (fog[y]?.[x] !== 2) continue;
      const wx = x * T, wy = y * T;
      if (!camera.isVisible(wx - 16, wy - 16, T + 32, T + 32)) continue;
      if (ember) {
        // A neighbour inside a room that still has to be cleared: which side.
        let ix = 0, iy = 0;
        // The way in is across the doorway: a door running sideways opens up or down.
        const runX = tiles[y]?.[x - 1] === 'door' || tiles[y]?.[x + 1] === 'door';
        const runY = tiles[y - 1]?.[x] === 'door' || tiles[y + 1]?.[x] === 'door';
        for (let k = runX ? 2 : 0; k < (runY && !runX ? 2 : 4); k++) {
          const nx = x + (k === 0 ? 1 : k === 1 ? -1 : 0), ny = y + (k === 2 ? 1 : k === 3 ? -1 : 0);
          if (nx < 0 || ny < 0 || nx >= gw || ny >= tiles.length) continue;
          // The next door tile of a wide doorway also maps to the room: only the ground beyond counts.
          const nt = tiles[ny][nx];
          if (nt === 'door' || !walkable(nt)) continue;
          const r = grid[ny * gw + nx];
          if (r === 0) continue;
          const room = rooms[r - 1];
          if (room && !room.cleared && !room.isStartRoom) { ix = nx - x; iy = ny - y; break; }
        }
        if (ix !== 0 || iy !== 0) {
          // [door-ember] One pool and one arrow per doorway, on its middle tile and
          // stretched along it: a pool on every tile of a wide door read as a
          // column of danger circles the party was standing in.
          const px = -iy, py = ix;
          let a = 0, b = 0;
          while (a < 8 && tiles[y - py * (a + 1)]?.[x - px * (a + 1)] === 'door') a++;
          while (b < 8 && tiles[y + py * (b + 1)]?.[x + px * (b + 1)] === 'door') b++;
          if (a !== (a + b) >> 1) continue;
          const off = (b - a) * 0.5 * T; // even run: between the two middle tiles
          this.drawEmberDoor(ctx, wx - camX + T / 2 + px * off, wy - camY + T / 2 + py * off, ix, iy, a + b + 1, t);
          continue;
        }
      }
      // A hidden walkable neighbour = ground nobody has seen yet.
      let hidden = false;
      if (y > 0 && fog[y - 1]?.[x] === 0 && walkable(tiles[y - 1][x])) hidden = true;
      else if (y < tiles.length - 1 && fog[y + 1]?.[x] === 0 && walkable(tiles[y + 1][x])) hidden = true;
      else if (fog[y]?.[x - 1] === 0 && walkable(tiles[y][x - 1])) hidden = true;
      else if (fog[y]?.[x + 1] === 0 && walkable(tiles[y][x + 1])) hidden = true;
      if (!hidden) continue;
      const sx = wx - camX + T / 2, sy = wy - camY + T / 2;
      const pulse = 0.5; // [calm-guide] steady (a rippling wave tired the eye)
      ctx.globalAlpha = 0.18 + pulse * 0.2;
      ctx.fillStyle = '#ffb35c';
      ctx.beginPath();
      ctx.ellipse(sx, sy, 9, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.55 + pulse * 0.35;
      ctx.fillStyle = '#ffe2b0';
      const r = 1.6 + pulse * 0.6;
      ctx.beginPath();
      ctx.moveTo(sx, sy - r * 1.6); ctx.lineTo(sx + r, sy); ctx.lineTo(sx, sy + r * 1.6); ctx.lineTo(sx - r, sy);
      ctx.closePath();
      ctx.fill();
    }

    if (this.objKind === OBJ_NONE) { ctx.globalAlpha = 1; return; }
    const color = OBJ_COLOR[this.objKind];

    // --- [start-goal] entry seal in the start room: bright for the floor's first seconds, then a quiet mark ---
    if (this.startX >= 0 && guideEnabled()) {
      const wx = this.startX * T, wy = this.startY * T;
      if (camera.isVisible(wx - 40, wy - 30, 80, 60)) {
        const sx = wx - camX, sy = wy - camY;
        const fresh = this.floorT < START_BRIGHT_S ? 1 : Math.max(0, 1 - (this.floorT - START_BRIGHT_S) / START_FADE_S);
        const k = START_REST + (1 - START_REST) * fresh;
        ctx.fillStyle = START_COLOR;
        ctx.globalAlpha = k * 0.16;
        ctx.beginPath(); ctx.ellipse(sx, sy, 26, 15, 0, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = START_COLOR;
        ctx.lineWidth = 1.4;
        ctx.globalAlpha = k * 0.8;
        ctx.beginPath(); ctx.ellipse(sx, sy, 24, 13.5, 0, 0, Math.PI * 2); ctx.stroke();
        ctx.lineWidth = 0.9;
        ctx.globalAlpha = k * 0.55;
        ctx.beginPath(); ctx.ellipse(sx, sy, 17, 9.5, 0, 0, Math.PI * 2); ctx.stroke();
        // Six rune ticks turning slowly between the rings.
        const rot = t * 0.25;
        ctx.globalAlpha = k * 0.85;
        for (let i = 0; i < 6; i++) {
          const a = rot + (i * Math.PI) / 3;
          const ca = Math.cos(a), sa = Math.sin(a);
          ctx.beginPath();
          ctx.moveTo(sx + ca * 18.5, sy + sa * 10.4);
          ctx.lineTo(sx + ca * 22.5, sy + sa * 12.6);
          ctx.stroke();
        }
        // While fresh: a light rising out of it, "you came in here".
        if (fresh > 0.02) {
          const rise = (t * 0.6) % 1;
          ctx.globalAlpha = fresh * 0.55;
          ctx.drawImage(lightBeam(START_COLOR), sx - 15, sy - 52, 30, 56);
          ctx.globalAlpha = fresh * (1 - rise) * 0.7;
          ctx.beginPath(); ctx.ellipse(sx, sy, 12 + rise * 22, (12 + rise * 22) * 0.56, 0, 0, Math.PI * 2); ctx.stroke();
        }
      }
    }

    // --- target beacon (stairs / boss gate only; a room centre needs none) ---
    // [start-goal] (10 Ara 2026, sahibi: "oyundaki başlangıç ve hedef çok daha iyi ve belirgin olmalı"): a light
    // column you see from across the room, two rolling rings and a large bobbing marker (it was a 6 px ring
    // and a 5 px chevron). Shown from the moment it is the objective, softer in a fight.
    // The boss objective is the room centre — the boss itself; its doorway already glows (ember door).
    if (this.objKind === OBJ_STAIRS && guideEnabled()) {
      const wx = this.objX * T + T / 2, wy = this.objY * T + T / 2;
      if (camera.isVisible(wx - 40, wy - 90, 80, 110)) {
        const sx = wx - camX, sy = wy - camY;
        const k = 0.45 + 0.55 * this.calmK;
        const breathe = 0.5 + 0.5 * Math.sin(t * 1.6);
        // Light column: one baked soft beam ([soft-beam]; it was stacked hard-edged rectangles). [beacon-bright] (10 Ara 2026, sahibi:
        // "kullanıcıyı yönlendirmeler … daha iyi olmalı"): toplamsal ışıkla, beyaz çekirdek ve yükselen zerrelerle;
        // düz %7-17 dolgu yosunlu zeminde yeşile karışıp görünmüyordu.
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = k * (0.7 + breathe * 0.3);
        ctx.drawImage(lightBeam(color), sx - 22, sy - 108, 44, 114);
        ctx.fillStyle = color;
        for (let m = 0; m < 6; m++) {
          const ph = (t * 0.45 + m * 0.167) % 1;
          ctx.globalAlpha = k * 0.85 * (1 - ph) * Math.min(1, ph * 6);
          ctx.fillRect(sx + Math.sin(t * 1.9 + m * 1.7) * 7 - 1.2, sy - 4 - ph * 96, 2.4, 2.4);
        }
        ctx.globalCompositeOperation = 'source-over';
        // Ground glow and two rings rolling outward.
        ctx.globalAlpha = k * 0.22;
        ctx.beginPath(); ctx.ellipse(sx, sy + 2, 15, 8.5, 0, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.6;
        for (let r = 0; r < 2; r++) {
          const ph = (t * 0.4 + r * 0.5) % 1;
          ctx.globalAlpha = k * (1 - ph) * 0.75;
          ctx.beginPath();
          ctx.ellipse(sx, sy + 2, 8 + ph * 20, (8 + ph * 20) * 0.55, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
        // Bobbing marker high over it.
        const by = sy - 30 - breathe * 3;
        ctx.globalAlpha = k;
        ctx.fillStyle = '#0b0807';
        ctx.beginPath(); ctx.moveTo(sx - 8, by - 6); ctx.lineTo(sx + 8, by - 6); ctx.lineTo(sx, by + 6.5); ctx.closePath(); ctx.fill();
        ctx.fillStyle = color;
        ctx.beginPath(); ctx.moveTo(sx - 6.2, by - 4.8); ctx.lineTo(sx + 6.2, by - 4.8); ctx.lineTo(sx, by + 4.4); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.globalAlpha = k * 0.7;
        ctx.beginPath(); ctx.moveTo(sx - 3.4, by - 3.6); ctx.lineTo(sx + 0.6, by - 3.6); ctx.lineTo(sx - 1.6, by - 0.6); ctx.closePath(); ctx.fill();
      }
    }

    ctx.globalAlpha = 1;
  }

  /**
   * [guide] A doorway into a room that still holds monsters: an ember pool on
   * the threshold and a small arrow pointing in. Scaled by the calm factor, so
   * it is gone in a fight and eases back after it.
   */
  private drawEmberDoor(ctx: CanvasRenderingContext2D, sx: number, sy: number, ix: number, iy: number, run: number, t: number): void {
    const k = this.calmK;
    const pulse = 0.5 + 0.2 * Math.sin(t * 0.9); // [calm-guide] slow, together
    // Long axis along the doorway (perpendicular to the way in).
    const along = Math.min(run, 4) * T * 0.42 + 4;
    const rx = iy !== 0 ? along : 10, ry = iy !== 0 ? 9 : along * 0.8;
    ctx.globalAlpha = k * (0.12 + pulse * 0.1);
    ctx.fillStyle = DOOR_EMBER;
    ctx.beginPath();
    ctx.ellipse(sx, sy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = k * (0.2 + pulse * 0.14);
    ctx.beginPath();
    ctx.ellipse(sx, sy, rx * 0.55, ry * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();
    // Arrow into the room, drifting a little inward.
    const drift = 2.5;
    const ax = sx + ix * (3 + drift), ay = sy + iy * (3 + drift);
    const px = -iy, py = ix;
    ctx.globalAlpha = k * 0.6;
    ctx.fillStyle = '#05060b';
    ctx.beginPath();
    ctx.moveTo(ax + ix * 5, ay + iy * 5); ctx.lineTo(ax + px * 4.4 - ix * 1.6, ay + py * 4.4 - iy * 1.6); ctx.lineTo(ax - px * 4.4 - ix * 1.6, ay - py * 4.4 - iy * 1.6);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = k * (0.75 + pulse * 0.25);
    ctx.fillStyle = DOOR_EMBER_HI;
    ctx.beginPath();
    ctx.moveTo(ax + ix * 3.8, ay + iy * 3.8); ctx.lineTo(ax + px * 3.2 - ix * 1, ay + py * 3.2 - iy * 1); ctx.lineTo(ax - px * 3.2 - ix * 1, ay - py * 3.2 - iy * 1);
    ctx.closePath();
    ctx.fill();
  }

  /**
   * The objective chevron, circling the local hero (over the entities, so a
   * teammate standing next to you never hides it). Path-following, see update().
   */
  renderChevron(ctx: CanvasRenderingContext2D, local: PlayerState | undefined, rx: number, ry: number, camX: number, camY: number): void {
    if (this.objKind === OBJ_NONE) return;
    const color = OBJ_COLOR[this.objKind];
    // --- chevron at the hero's feet ---
    if (local && local.alive && this.chevAlpha > 0.02) {
      const fx = rx * T + T / 2 - camX;
      const fy = ry * T + T - 7 - camY;
      const a = this.chevAngle;
      const ca = Math.cos(a), sa = Math.sin(a);
      // Ellipse radius: the ground is seen at a slant.
      const breathe = 0;
      // [guide] Larger, with a fainter second chevron behind it (it was a 5 px sliver nobody saw).
      const cx = fx + ca * (26 + breathe), cy = fy + sa * (21 + breathe);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(1.25, 0.9);
      ctx.rotate(a);
      for (let c = 0; c >= 0; c--) {
        const ox = c * -6.5;
        const k = c === 1 ? 0.45 : 1;
        ctx.globalAlpha = this.chevAlpha * 0.6 * k;
        ctx.fillStyle = '#05060b';
        ctx.beginPath();
        ctx.moveTo(ox + 7.6, 0); ctx.lineTo(ox - 4.6, -6.8); ctx.lineTo(ox - 1.8, 0); ctx.lineTo(ox - 4.6, 6.8);
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = this.chevAlpha * k;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(ox + 6, 0); ctx.lineTo(ox - 3.6, -5.3); ctx.lineTo(ox - 1.2, 0); ctx.lineTo(ox - 3.6, 5.3);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  /**
   * [guide] Screen-space pass (logical px, zoom popped): where the route leaves
   * the screen, a disc in the objective's colour with an arrow, and a pill
   * ("Sıradaki Oda · 2 oda") on the inner side. Calm only; kept off the HUD's
   * top columns, the touch controls, the desktop action bar and the corner map.
   */
  renderObjectiveEdge(ctx: CanvasRenderingContext2D, text: WorldText, camera: Camera, viewW: number, viewH: number): void {
    const dt = this.lastDt;
    let found = false;
    let px = 0, py = 0;
    if (this.chevAlpha > 0.05 && this.objKind !== OBJ_NONE) {
      // First route tile off the screen (a small margin inside the edge).
      const n = guideState.routeN;
      for (let i = 0; i < n; i++) {
        const sx = camera.screenX(this.routeX[i] * T + T / 2), sy = camera.screenY(this.routeY[i] * T + T / 2);
        if (sx < 6 || sy < 6 || sx > viewW - 6 || sy > viewH - 6) { px = sx; py = sy; found = true; break; }
      }
      if (!found) {
        const sx = camera.screenX(this.objX * T + T / 2), sy = camera.screenY(this.objY * T + T / 2);
        if (sx < 6 || sy < 6 || sx > viewW - 6 || sy > viewH - 6) { px = sx; py = sy; found = true; }
      }
    }
    const want = found && !hudBand.beat && !hudBand.pick && !hudBand.scene ? this.chevAlpha : 0;
    this.edgeAlpha += (want - this.edgeAlpha) * (1 - Math.exp(-dt * 6));
    if (this.edgeAlpha < 0.03 || !found) { if (this.edgeAlpha < 0.03) this.edgeHas = false; return; }

    // The HUD in logical px.
    const hb = hudBand;
    const kx = hb.vw > 0 ? viewW / hb.vw : 1, ky = hb.vh > 0 ? viewH / hb.vh : 1;
    const touch = hb.touch.vw > 0;
    const m = 14;
    const left = m, right = viewW - m;
    // Below the HUD's left and centre columns (the right one is dodged where it spans);
    // above the desktop action bar and the coach card over it.
    const top = Math.max(m, Math.max(hb.tl.bottom, hb.tc.bottom) * ky + 10);
    const bottom = touch ? viewH - m : viewH - Math.max(m, viewH * 0.21);
    const hx = Math.min(right, Math.max(left, camera.screenX(this.heroX * T + T / 2)));
    const hy = Math.min(bottom, Math.max(top, camera.screenY(this.heroY * T + T / 2)));
    const dx = px - hx, dy = py - hy;
    if (dx === 0 && dy === 0) return;
    const kxr = dx > 0 ? (right - hx) / dx : dx < 0 ? (left - hx) / dx : Infinity;
    const kyr = dy > 0 ? (bottom - hy) / dy : dy < 0 ? (top - hy) / dy : Infinity;
    const k = Math.min(kxr, kyr);
    let ex = hx + dx * k, ey = hy + dy * k;
    const side = kxr <= kyr; // on the left/right edge (else top/bottom)
    // Step around what covers the edge: top columns push down, bottom boxes push up.
    for (let pass = 0; pass < 2; pass++) {
      ex = this.dodge(ex, ey, side, hb.tl.left * kx, hb.tl.right * kx, 0, hb.tl.bottom * ky, viewW, true);
      ey = this.dodgeY;
      ex = this.dodge(ex, ey, side, hb.tc.left * kx, hb.tc.right * kx, 0, hb.tc.bottom * ky, viewW, true);
      ey = this.dodgeY;
      ex = this.dodge(ex, ey, side, hb.tr.left * kx, hb.tr.right * kx, 0, hb.tr.bottom * ky, viewW, true);
      ey = this.dodgeY;
      if (hb.card.bottom > 0) {
        ex = this.dodge(ex, ey, side, hb.card.left * kx, hb.card.right * kx, 0, hb.card.bottom * ky, viewW, true);
        ey = this.dodgeY;
      }
      if (hb.map.bottom > 0) {
        const mTop = hb.map.top * ky, mBot = hb.map.bottom * ky;
        ex = this.dodge(ex, ey, side, hb.map.left * kx, hb.map.right * kx, mTop, mBot, viewW, (mTop + mBot) / 2 < viewH / 2);
        ey = this.dodgeY;
      }
      if (touch) {
        const tt = hb.touch, tkx = viewW / tt.vw, tky = viewH / tt.vh;
        ex = this.dodge(ex, ey, side, 0, tt.joyR * tkx, tt.joyTop * tky, viewH, viewW, false);
        ey = this.dodgeY;
        ex = this.dodge(ex, ey, side, tt.arcL * tkx, viewW, tt.arcTop * tky, viewH, viewW, false);
        ey = this.dodgeY;
      }
    }
    ey = Math.min(viewH - m, Math.max(m, ey));
    ex = Math.min(viewW - m, Math.max(m, ex));
    // [guide] Hero right at the edge (the party framed under the top band): the
    // marker and its pill landed on the hero's head and name tag. The ground
    // chevrons already point the way there, so the marker fades out near the hero.
    const hsx = camera.screenX(this.heroX * T + T / 2), hsy = camera.screenY(this.heroY * T) - EDGE_HERO_HEAD;
    const near = Math.hypot(ex - hsx, ey - hsy);
    const heroFade = Math.min(1, Math.max(0, (near - EDGE_HERO_CLEAR) / EDGE_HERO_FADE));
    if (heroFade <= 0.02) return;

    // [calm-guide] The marker glides to its spot instead of jumping with every route step.
    const ek = 1 - Math.exp(-dt * 3);
    if (!this.edgeHas) { this.edgeX = ex; this.edgeY = ey; this.edgeHas = true; }
    this.edgeX += (ex - this.edgeX) * ek; this.edgeY += (ey - this.edgeY) * ek;
    ex = this.edgeX; ey = this.edgeY;
    const aim = Math.atan2(py - ey, px - ex);
    let da = aim - this.edgeA;
    while (da > Math.PI) da -= Math.PI * 2;
    while (da < -Math.PI) da += Math.PI * 2;
    this.edgeA += da * ek;
    const a = this.edgeA;
    const color = OBJ_COLOR[this.objKind];
    const alpha = this.edgeAlpha * heroFade;
    // Arrow nub.
    ctx.save();
    ctx.translate(ex, ey);
    ctx.rotate(a);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#0b0807';
    // [start-goal] A third larger, with a slow halo: the marker read as a pale dot.
    ctx.beginPath(); ctx.moveTo(16, 0); ctx.lineTo(6, -8); ctx.lineTo(6, 8); ctx.closePath(); ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.moveTo(14, 0); ctx.lineTo(6.6, -6); ctx.lineTo(6.6, 6); ctx.closePath(); ctx.fill();
    ctx.restore();
    const halo = (this.time * 0.5) % 1;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.2;
    ctx.globalAlpha = alpha * (1 - halo) * 0.6;
    ctx.beginPath(); ctx.arc(ex, ey, 8 + halo * 8, 0, Math.PI * 2); ctx.stroke();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#0b0807';
    ctx.beginPath(); ctx.arc(ex, ey, 8.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(ex, ey, 6.8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#11131c';
    if (this.objKind === OBJ_STAIRS) {
      ctx.fillRect(ex - 3, ey + 1, 6, 1.6); ctx.fillRect(ex - 1, ey - 1, 4, 2); ctx.fillRect(ex + 1, ey - 3, 2, 2);
    } else if (this.objKind === OBJ_BOSS) {
      ctx.beginPath(); ctx.arc(ex, ey - 0.6, 2.6, 0, Math.PI * 2); ctx.fill();
      ctx.fillRect(ex - 1.6, ey + 1.2, 3.2, 1.8);
    } else {
      // Claw marks: "monsters still here" (the map's mark for an uncleared room).
      for (let c = -1; c <= 1; c++) {
        ctx.beginPath();
        ctx.moveTo(ex + c * 1.9 + 1.2, ey - 3); ctx.lineTo(ex + c * 1.9 + 0.3, ey - 3); ctx.lineTo(ex + c * 1.9 - 1.2, ey + 3); ctx.lineTo(ex + c * 1.9 - 0.3, ey + 3);
        ctx.closePath(); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    // The pill on the inner side of the marker.
    const rooms = guideState.roomsAhead;
    const sub = rooms > 0 ? ROOMS_LABEL[rooms > 9 ? 10 : rooms] : '';
    let lx = ex, ly = ey;
    if (side) lx = ex < viewW / 2 ? ex + 44 : ex - 44;
    else ly = ey < viewH / 2 ? ey + 17 : ey - 17;
    text.push(TextKind.Tag, lx, ly, 4.2, OBJ_LABEL[this.objKind], color, OBJ_EDGE[this.objKind], alpha, sub, 0);
  }

  /** Result y of the last dodge() (x is returned). */
  private dodgeY = 0;
  /**
   * Move (x, y) off one box (l..r × t..b, logical px). On a side edge it slides
   * along the edge (down past a top box, up past a bottom one); on the top or
   * bottom edge it slides sideways toward the screen's middle.
   */
  private dodge(x: number, y: number, side: boolean, l: number, r: number, t: number, b: number, viewW: number, fromTop: boolean): number {
    const pad = 9;
    this.dodgeY = y;
    if (r - l < 1 || b - t < 1) return x;
    if (x < l - pad || x > r + pad || y < t - pad || y > b + pad) return x;
    if (side) { this.dodgeY = fromTop ? b + pad : t - pad; return x; }
    return (l + r) / 2 < viewW / 2 ? r + pad : l - pad;
  }

  /** World-space pass over the entities: aggro "!" pops. */
  renderOver(ctx: CanvasRenderingContext2D, state: GameState, camX: number, camY: number, camera: Camera, reducedMotion: boolean): void {
    for (let i = 0; i < MAX_POPS; i++) {
      const life = this.popT[i];
      if (life <= 0) continue;
      const m: MonsterState | undefined = state.monsters[this.popId[i]];
      if (!m || !m.alive || m.hidden) { this.popT[i] = 0; continue; }
      const size = T * (MONSTER_STATS[m.type]?.size ?? 1);
      const wx = m.position.x * T + size / 2, wy = m.position.y * T;
      if (!camera.isVisible(wx - 8, wy - 24, 16, 24)) continue;
      const k = 1 - life / POP_TIME; // 0 → 1
      const pop = reducedMotion ? 1 : k < 0.18 ? 0.6 + (k / 0.18) * 0.6 : 1.2 - Math.min(0.2, (k - 0.18) * 0.8);
      const alpha = k > 0.75 ? (1 - k) / 0.25 : 1;
      const sx = wx - camX, sy = wy - camY - 9 - (reducedMotion ? 0 : k * 3);
      ctx.save();
      ctx.translate(sx, sy);
      ctx.scale(pop, pop);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#0b0807';
      ctx.beginPath(); ctx.ellipse(0, 0, 4.4, 6.4, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ff5a3d';
      ctx.beginPath(); ctx.ellipse(0, 0, 3.4, 5.4, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff4e0';
      ctx.fillRect(-0.75, -3.6, 1.5, 4.2);
      ctx.fillRect(-0.75, 1.7, 1.5, 1.5);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  /**
   * Screen-space pass (logical px, zoom popped): teammates off screen as
   * class-coloured discs at the edge. `insetTop/Bottom` keep them off the HUD.
   */
  renderEdges(
    ctx: CanvasRenderingContext2D, state: GameState, localId: string, camera: Camera,
    viewW: number, viewH: number, insetTop: number, insetBottom: number, insetSide: number,
  ): void {
    const cx = viewW / 2, cy = viewH / 2;
    const left = insetSide, right = viewW - insetSide, top = insetTop, bottom = viewH - insetBottom;
    const t = this.time;
    for (const id in state.players) {
      if (id === localId) continue;
      const p = state.players[id];
      const sx = camera.screenX(p.position.x * T + T / 2);
      const sy = camera.screenY(p.position.y * T + T / 2);
      // On screen (with their head): no arrow.
      if (sx > 4 && sx < viewW - 4 && sy > 10 && sy < viewH - 2) continue;
      const dx = sx - cx, dy = sy - cy;
      if (dx === 0 && dy === 0) continue;
      // Intersect the ray from the centre with the inset rectangle.
      const kx = dx > 0 ? (right - cx) / dx : dx < 0 ? (left - cx) / dx : Infinity;
      const ky = dy > 0 ? (bottom - cy) / dy : dy < 0 ? (top - cy) / dy : Infinity;
      const k = Math.min(kx, ky);
      const ex = cx + dx * k, ey = cy + dy * k;
      const ang = Math.atan2(dy, dx);
      const color = CLASS_STATS[p.class]?.color ?? '#ffffff';
      const downed = !p.alive;
      const pulse = downed ? 0.5 + 0.5 * Math.sin(t * 6) : 0;
      // Pointer nub.
      ctx.save();
      ctx.translate(ex, ey);
      ctx.rotate(ang);
      ctx.globalAlpha = 0.95;
      ctx.fillStyle = '#0b0807';
      ctx.beginPath(); ctx.moveTo(10.5, 0); ctx.lineTo(4, -5.4); ctx.lineTo(4, 5.4); ctx.closePath(); ctx.fill();
      ctx.fillStyle = downed ? '#ff5a3d' : color;
      ctx.beginPath(); ctx.moveTo(9.2, 0); ctx.lineTo(4.6, -4); ctx.lineTo(4.6, 4); ctx.closePath(); ctx.fill();
      ctx.restore();
      // Disc in the class colour with a dark rim (the HUD's portrait ring).
      ctx.globalAlpha = 0.95;
      ctx.fillStyle = '#0b0807';
      ctx.beginPath(); ctx.arc(ex, ey, 5.6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.arc(ex, ey, 4.4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath(); ctx.arc(ex - 1.2, ey - 1.4, 1.6, 0, Math.PI * 2); ctx.fill();
      if (downed) {
        ctx.globalAlpha = 0.4 + pulse * 0.5;
        ctx.strokeStyle = '#ff5a3d';
        ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.arc(ex, ey, 7.5 + pulse * 2.5, 0, Math.PI * 2); ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#fff4e0';
        ctx.fillRect(ex - 0.6, ey - 2.4, 1.2, 4.8);
        ctx.fillRect(ex - 2.4, ey - 0.6, 4.8, 1.2);
      }
    }
    ctx.globalAlpha = 1;
  }

  private updateHints(state: GameState, local: PlayerState | undefined, dt: number, threat: number): void {
    if (this.hintsDone < 0) {
      this.hintsDone = 0;
      try { this.hintsDone = Number(localStorage.getItem(HINT_KEY) ?? '0') | 0; } catch { /* private mode */ }
    }
    const all = HINT_MOVE | HINT_ATTACK | HINT_DODGE;
    if (!this.hintsEnabled || !local || (this.hintsDone & all) === all || state.dungeon.currentFloor !== 1) {
      this.hintNow = 0;
      this.hintAlpha = Math.max(0, this.hintAlpha - dt * 4);
      return;
    }
    if (Number.isNaN(this.spawnX)) { this.spawnX = local.position.x; this.spawnY = local.position.y; }
    if (this.lastHp >= 0 && local.hp < this.lastHp) this.hurt = true;
    this.lastHp = local.hp;
    // Done-conditions are checked whether or not the hint is showing.
    const dx = local.position.x - this.spawnX, dy = local.position.y - this.spawnY;
    if (dx * dx + dy * dy > 2.5) this.finish(HINT_MOVE);
    if (this.lastAttackSeen >= 0 && local.lastAttackTime !== this.lastAttackSeen) this.finish(HINT_ATTACK);
    this.lastAttackSeen = local.lastAttackTime;
    if (local.dodgeCooldownTicks > 0) this.finish(HINT_DODGE);

    let want = 0;
    if (local.alive) {
      if (!(this.hintsDone & HINT_MOVE)) want = HINT_MOVE;
      else if (!(this.hintsDone & HINT_ATTACK) && threat > 0) want = HINT_ATTACK;
      else if (!(this.hintsDone & HINT_DODGE) && this.hurt && threat > 0) want = HINT_DODGE;
    }
    if (want !== this.hintNow) { this.hintNow = want; this.hintT = 0; }
    if (want) {
      this.hintT += dt;
      if (this.hintT > HINT_MAX_S) this.finish(want);
    }
    const target = want && this.hintT > 0.6 ? 1 : 0;
    this.hintAlpha += (target - this.hintAlpha) * (1 - Math.exp(-dt * 6));
  }

  private finish(bit: number): void {
    if (this.hintsDone & bit) return;
    this.hintsDone |= bit;
    try { localStorage.setItem(HINT_KEY, String(this.hintsDone)); } catch { /* private mode */ }
  }

  /** The current first-floor hint, as a key + verb pill under the hero (world coords). */
  renderHint(text: WorldText, rx: number, ry: number, camX: number, camY: number): void {
    if (this.hintAlpha < 0.02 || this.hintNow === 0) return;
    const x = rx * T + T / 2 - camX;
    const y = ry * T + T + 13 - camY;
    const caps = liveKeyCaps(); // the player's keys (rebindable); no allocation
    if (this.hintNow === HINT_MOVE) text.push(TextKind.Prompt, x, y, 4.2, 'Yürü', '#f3ead6', '#05060b', this.hintAlpha, caps.move);
    else if (this.hintNow === HINT_ATTACK) text.push(TextKind.Prompt, x, y, 4.2, 'Saldır', '#ffb85c', '#05060b', this.hintAlpha, caps.attack);
    else text.push(TextKind.Prompt, x, y, 4.2, 'Takla at, o an hasar almazsın', '#67d6f0', '#05060b', this.hintAlpha, caps.dodge);
  }

  /**
   * [start-goal] World words: "Başlangıç" under the entry seal while it is fresh, and "Merdiven" over
   * the stairs' beacon when it is on screen.
   */
  renderGoalText(text: WorldText, camera: Camera, camX: number, camY: number, byStairs: boolean): void {
    if (!guideEnabled()) return;
    if (this.startX >= 0 && this.floorT < START_BRIGHT_S + START_FADE_S) {
      // Yields to a fight and to the act card, like the rest of the guide's words.
      const a = (this.floorT < START_BRIGHT_S ? 1 : 1 - (this.floorT - START_BRIGHT_S) / START_FADE_S) * this.calmK;
      const wx = this.startX * T, wy = this.startY * T;
      if (a > 0.05 && !hudBand.beat && camera.isVisible(wx - 30, wy - 30, 60, 60)) text.push(TextKind.Tag, wx - camX, wy - camY + 30, 3.8, 'Başlangıç', START_COLOR, 'rgba(255,217,138,0.7)', a, '', 0);
    }
    if (this.objKind === OBJ_STAIRS && !byStairs) {
      const wx = this.objX * T + T / 2, wy = this.objY * T + T / 2;
      if (camera.isVisible(wx - 30, wy - 60, 60, 80)) {
        text.push(TextKind.Tag, wx - camX, wy - camY - 46, 4.2, OBJ_LABEL[this.objKind], OBJ_COLOR[this.objKind], OBJ_EDGE[this.objKind], 0.5 + 0.5 * this.calmK, '', 0);
      }
    }
  }

  /** Debug / tests: what the chevron points at. */
  get objective(): { kind: number; x: number; y: number; alpha: number } {
    return { kind: this.objKind, x: this.objX, y: this.objY, alpha: this.chevAlpha };
  }
}
