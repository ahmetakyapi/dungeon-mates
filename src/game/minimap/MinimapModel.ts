import type { DungeonRoom, GameState, TileType } from '../../../shared/types';
import { CLASS_STATS, ROOM_CATEGORY_INFO, floorTheme } from '../../../shared/types';
import {
  T_CHEST, T_DOOR, T_DOOR_LOCKED, T_DOOR_SEALED, T_FLOOR, T_LAVA, T_STAIRS, T_VOID, T_WALL, T_WATER,
  VISION_RADIUS, VISION_RADIUS_DARKNESS, revealFrom,
} from './sight';
import { drawCount, drawGlyph, type GlyphName } from './glyphs';

/**
 * The minimap's memory and its painter.
 *
 * MinimapModel remembers what the party has seen on this floor (one byte per
 * tile, revealed with the same shadowcasting the fog of war uses) and notices
 * when anything the map shows has changed. MinimapView paints a model onto one
 * canvas: a static layer (rooms, corridors, walls, glyphs) that is redrawn only
 * when the model's version moves, and a cheap marker pass on top (party dots,
 * the pulsing frontier).
 *
 * Nothing here allocates per tick: buffers are sized once per floor and the
 * view compares integer signatures to decide whether to draw at all.
 */

const TILE_CODE: Record<TileType, number> = {
  wall: T_WALL, floor: T_FLOOR, door: T_DOOR, door_locked: T_DOOR_LOCKED, door_sealed: T_DOOR_SEALED,
  stairs: T_STAIRS, chest: T_CHEST, void: T_VOID, lava: T_LAVA, water: T_WATER,
};

const MAX_ROOMS = 64;
const MAX_FRONTIER = 256;
const MAX_FEATURES = 48;

const BG = '#06070c';
const PLATE = 'rgba(6,7,12,0.78)';
const DANGER = '#e5484d';
const DANGER_SAFE = '#fb923c';
const EMBER = '#ff8a3d';

const isSolid = (c: number): boolean => c === T_WALL || c === T_VOID;

function mix(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const r = Math.round(((pa >> 16) & 255) * (1 - t) + ((pb >> 16) & 255) * t);
  const g = Math.round(((pa >> 8) & 255) * (1 - t) + ((pb >> 8) & 255) * t);
  const bl = Math.round((pa & 255) * (1 - t) + (pb & 255) * t);
  return `rgb(${r},${g},${bl})`;
}

/** Does this room still carry its own mark on the map? */
function roomGlyph(room: DungeonRoom): GlyphName | null {
  if (room.isBossRoom) return 'boss';
  switch (room.category) {
    case 'rest': return 'rest';
    case 'shrine': return room.featureUsed ? null : 'shrine';
    // An arena mid-fight reads as a fight (the count), not as a landmark.
    case 'arena': return room.featureUsed || (room.arenaWave ?? 0) > 0 ? null : 'arena';
    case 'treasure': return room.cleared ? null : 'treasure';
    case 'trap': return room.cleared ? null : 'trap';
    case 'champion': return room.cleared ? null : 'champion';
    default: return room.isStartRoom ? 'start' : null;
  }
}

export class MinimapModel {
  dw = 0;
  dh = 0;
  codes = new Uint8Array(0);
  seen = new Uint8Array(0);
  /** Index into dungeon.rooms for each tile, -1 in corridors. */
  roomAt = new Int8Array(0);
  roomSeen = new Uint8Array(MAX_ROOMS);
  roomAlive = new Int16Array(MAX_ROOMS);
  /** Room the local player stands in (index), -1 in a corridor. */
  hereRoom = -1;

  /** Bounds of everything seen so far, in tiles (inclusive). */
  minX = 0; maxX = 0; minY = 0; maxY = 0;

  /** Seen walkable tiles that border an unseen walkable one, outside rooms. */
  frontier = new Int32Array(MAX_FRONTIER);
  frontierCount = 0;
  features = new Int32Array(MAX_FEATURES);
  featureKind = new Uint8Array(MAX_FEATURES);
  featureCount = 0;

  hasStairs = false;
  hasChest = false;
  hasSealed = false;
  hasLava = false;
  hasWater = false;
  hasUncleared = false;

  /** Bumps whenever the static layer must be repainted. */
  version = 0;

  private floor = -1;
  private roomCode = '';
  private roomCount = -1;
  private posHash = -1;
  private roomHash = -1;

  /** Feed the latest state. Cheap when nothing changed. */
  update(state: GameState, localId: string): void {
    const d = state.dungeon;
    const tiles = d.tiles;
    const dw = d.width;
    const dh = d.height;
    if (!tiles || tiles.length < dh) return;

    if (d.currentFloor !== this.floor || dw !== this.dw || dh !== this.dh
      || state.roomCode !== this.roomCode || d.rooms.length !== this.roomCount) {
      this.reset(state);
    }

    // 1 — tiles (chests open, doors seal and unseal)
    let dirty = false;
    const codes = this.codes;
    const seen = this.seen;
    for (let y = 0; y < dh; y++) {
      const row = tiles[y];
      const base = y * dw;
      for (let x = 0; x < dw; x++) {
        const c = TILE_CODE[row[x]] ?? T_VOID;
        if (codes[base + x] !== c) {
          codes[base + x] = c;
          if (seen[base + x] === 1) dirty = true;
        }
      }
    }

    // 2 — sight, only when someone stepped onto a new tile
    let radius = VISION_RADIUS;
    const mods = state.currentFloorModifiers;
    if (mods) for (let i = 0; i < mods.length; i++) if (mods[i].id === 'darkness') radius = VISION_RADIUS_DARKNESS;
    let h = radius;
    for (const id in state.players) {
      const p = state.players[id];
      if (!p.alive) continue;
      h = (h * 31 + Math.floor(p.position.x) + Math.floor(p.position.y) * 131) | 0;
    }
    if (h !== this.posHash) {
      this.posHash = h;
      let fresh = 0;
      for (const id in state.players) {
        const p = state.players[id];
        if (!p.alive) continue;
        fresh += revealFrom(codes, seen, dw, dh, Math.floor(p.position.x), Math.floor(p.position.y), radius);
      }
      if (fresh > 0) dirty = true;
    }
    if (dirty) this.rescan();

    // 3 — room states
    const rooms = d.rooms;
    const me = state.players[localId];
    let here = -1;
    if (me) {
      const mx = Math.floor(me.position.x);
      const my = Math.floor(me.position.y);
      if (mx >= 0 && my >= 0 && mx < dw && my < dh) here = this.roomAt[my * dw + mx];
    }
    this.hereRoom = here;
    let rh = here + 7;
    let uncleared = false;
    const n = rooms.length < MAX_ROOMS ? rooms.length : MAX_ROOMS;
    for (let i = 0; i < n; i++) {
      const r = rooms[i];
      let alive = 0;
      const ids = r.monsterIds;
      for (let k = 0; k < ids.length; k++) {
        const m = state.monsters[ids[k]];
        if (m && m.alive) alive++;
      }
      this.roomAlive[i] = alive;
      if (!r.cleared && !r.isStartRoom && this.roomSeen[i] === 1) uncleared = true;
      rh = (rh * 33 + (r.cleared ? 1 : 0) + (r.featureUsed ? 2 : 0) + ((r.arenaWave ?? 0) > 0 ? 4 : 0) + alive * 8) | 0;
    }
    this.hasUncleared = uncleared;
    if (rh !== this.roomHash) { this.roomHash = rh; dirty = true; }

    if (dirty) this.version++;
  }

  private reset(state: GameState): void {
    const d = state.dungeon;
    const size = d.width * d.height;
    this.dw = d.width;
    this.dh = d.height;
    this.floor = d.currentFloor;
    this.roomCode = state.roomCode;
    this.roomCount = d.rooms.length;
    if (this.codes.length !== size) {
      this.codes = new Uint8Array(size);
      this.seen = new Uint8Array(size);
      this.roomAt = new Int8Array(size);
    } else {
      this.codes.fill(0);
      this.seen.fill(0);
    }
    this.roomAt.fill(-1);
    this.roomSeen.fill(0);
    const n = d.rooms.length < MAX_ROOMS ? d.rooms.length : MAX_ROOMS;
    for (let i = 0; i < n; i++) {
      const r = d.rooms[i];
      const y1 = Math.min(d.height, r.y + r.height);
      const x1 = Math.min(d.width, r.x + r.width);
      for (let y = Math.max(0, r.y); y < y1; y++) {
        for (let x = Math.max(0, r.x); x < x1; x++) this.roomAt[y * d.width + x] = i;
      }
    }
    this.posHash = -1;
    this.roomHash = -1;
    this.frontierCount = 0;
    this.featureCount = 0;
    this.minX = 0; this.maxX = 0; this.minY = 0; this.maxY = 0;
    this.hasStairs = this.hasChest = this.hasSealed = this.hasLava = this.hasWater = false;
    this.version++;
  }

  /** One pass over the seen tiles: bounds, discovered rooms, frontier, landmarks. */
  private rescan(): void {
    const { dw, dh, codes, seen, roomAt } = this;
    let minX = dw, maxX = -1, minY = dh, maxY = -1;
    let fc = 0;
    let feat = 0;
    let stairs = false, chest = false, sealed = false, lava = false, water = false;
    for (let y = 0; y < dh; y++) {
      for (let x = 0; x < dw; x++) {
        const i = y * dw + x;
        if (seen[i] === 0) continue;
        const c = codes[i];
        if (isSolid(c)) continue;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        const r = roomAt[i];
        if (r >= 0) this.roomSeen[r] = 1;
        if (c === T_STAIRS) { stairs = true; if (feat < MAX_FEATURES) { this.features[feat] = i; this.featureKind[feat++] = T_STAIRS; } }
        else if (c === T_CHEST) { chest = true; if (feat < MAX_FEATURES) { this.features[feat] = i; this.featureKind[feat++] = T_CHEST; } }
        else if (c === T_DOOR_LOCKED || c === T_DOOR_SEALED) sealed = true;
        else if (c === T_LAVA) lava = true;
        else if (c === T_WATER) water = true;
        // Frontier: a corridor or doorway tile next to walkable ground nobody has seen.
        if ((r < 0 || c === T_DOOR) && fc < MAX_FRONTIER) {
          if ((x > 0 && seen[i - 1] === 0 && !isSolid(codes[i - 1]))
            || (x < dw - 1 && seen[i + 1] === 0 && !isSolid(codes[i + 1]))
            || (y > 0 && seen[i - dw] === 0 && !isSolid(codes[i - dw]))
            || (y < dh - 1 && seen[i + dw] === 0 && !isSolid(codes[i + dw]))) {
            this.frontier[fc++] = i;
          }
        }
      }
    }
    if (maxX < 0) { minX = 0; maxX = 0; minY = 0; maxY = 0; }
    this.minX = minX; this.maxX = maxX; this.minY = minY; this.maxY = maxY;
    this.frontierCount = fc;
    this.featureCount = feat;
    this.hasStairs = stairs; this.hasChest = chest; this.hasSealed = sealed; this.hasLava = lava; this.hasWater = water;
  }

  /** Paint the static layer at `S` pixels per tile. Called only when version moved. */
  renderLayer(ctx: CanvasRenderingContext2D, S: number, state: GameState, colorSafe: boolean): void {
    const { dw, dh, codes, seen, roomAt } = this;
    const theme = floorTheme(state.dungeon.currentFloor);
    const rooms = state.dungeon.rooms;
    const danger = colorSafe ? DANGER_SAFE : DANGER;
    ctx.clearRect(0, 0, dw * S, dh * S);

    // Floor colour per room: the room you stand in is lit, uncleared rooms
    // lean red, a room with something left to offer leans to its own colour.
    const n = rooms.length < MAX_ROOMS ? rooms.length : MAX_ROOMS;
    const fills: string[] = [];
    for (let i = 0; i < n; i++) {
      const r = rooms[i];
      const glyph = roomGlyph(r);
      let fill = theme.floor[2];
      if (i === this.hereRoom) fill = mix(theme.floor[3], '#ffd9a0', 0.3);
      else if (r.isBossRoom) fill = r.cleared ? theme.floor[2] : mix(theme.floor[2], danger, 0.4);
      else if (glyph && glyph !== 'start') fill = mix(theme.floor[2], ROOM_CATEGORY_INFO[r.category].color, 0.32);
      else if (!r.cleared && !r.isStartRoom) fill = mix(theme.floor[2], danger, 0.24);
      fills.push(fill);
    }
    const corridor = theme.floor[1];

    let last = '';
    for (let y = 0; y < dh; y++) {
      for (let x = 0; x < dw; x++) {
        const i = y * dw + x;
        if (seen[i] === 0) continue;
        const c = codes[i];
        if (isSolid(c)) continue;
        const r = roomAt[i];
        let color: string;
        if (c === T_DOOR) color = '#b98a4a';
        else if (c === T_DOOR_LOCKED) color = '#f2b83c';
        else if (c === T_DOOR_SEALED) color = danger;
        else if (c === T_LAVA) color = '#d9541e';
        else if (c === T_WATER) color = '#2f6fb5';
        else color = r >= 0 && r < n ? fills[r] : corridor;
        if (color !== last) { ctx.fillStyle = color; last = color; }
        ctx.fillRect(x * S, y * S, S, S);
      }
    }

    // Walls: a one-pixel lighter outline around everything walkable.
    ctx.fillStyle = theme.wall[3];
    for (let y = 0; y < dh; y++) {
      for (let x = 0; x < dw; x++) {
        const i = y * dw + x;
        if (seen[i] === 0 || isSolid(codes[i])) continue;
        const up = y === 0 || isSolid(codes[i - dw]);
        const down = y === dh - 1 || isSolid(codes[i + dw]);
        const left = x === 0 || isSolid(codes[i - 1]);
        const right = x === dw - 1 || isSolid(codes[i + 1]);
        const px = x * S;
        const py = y * S;
        if (up) ctx.fillRect(px, py - 1, S, 1);
        if (down) ctx.fillRect(px, py + S, S, 1);
        if (left) ctx.fillRect(px - 1, py, 1, S);
        if (right) ctx.fillRect(px + S, py, 1, S);
        if (y > 0 && x > 0 && isSolid(codes[i - dw - 1])) ctx.fillRect(px - 1, py - 1, 1, 1);
        if (y > 0 && x < dw - 1 && isSolid(codes[i - dw + 1])) ctx.fillRect(px + S, py - 1, 1, 1);
        if (y < dh - 1 && x > 0 && isSolid(codes[i + dw - 1])) ctx.fillRect(px - 1, py + S, 1, 1);
        if (y < dh - 1 && x < dw - 1 && isSolid(codes[i + dw + 1])) ctx.fillRect(px + S, py + S, 1, 1);
      }
    }

    // Landmarks: stairs and unopened chests, where the party has seen them.
    const k = S >= 6 ? 2 : 1;
    for (let f = 0; f < this.featureCount; f++) {
      const i = this.features[f];
      const cx = (i % dw) * S + (S >> 1);
      const cy = Math.floor(i / dw) * S + (S >> 1);
      if (this.featureKind[f] === T_STAIRS) drawGlyph(ctx, 'stairs', cx, cy, k, '#9fe0ff', PLATE);
      else drawGlyph(ctx, 'chest', cx, cy, k, '#f5c04a', PLATE);
    }

    // Rooms: a glyph for what the room is, or how many are still alive in it.
    for (let i = 0; i < n; i++) {
      if (this.roomSeen[i] === 0) continue;
      const r = rooms[i];
      const cx = Math.floor((r.x + r.width / 2) * S);
      const cy = Math.floor((r.y + r.height / 2) * S);
      const glyph = roomGlyph(r);
      if (glyph === 'boss') drawGlyph(ctx, 'boss', cx, cy, k, r.cleared ? '#8f8878' : colorSafe ? '#ffb070' : '#ff7b7b', PLATE);
      else if (glyph === 'start') { if (i !== this.hereRoom) drawGlyph(ctx, 'start', cx, cy, k, '#a9b8cf', PLATE); }
      else if (glyph) drawGlyph(ctx, glyph, cx, cy, k, ROOM_CATEGORY_INFO[r.category].color, PLATE);
      else if (!r.cleared && i !== this.hereRoom && this.roomAlive[i] > 0) {
        // Faint on purpose: a number, never where the monsters stand.
        drawCount(ctx, this.roomAlive[i], cx, cy, k, 'rgba(241,231,208,0.7)', 'rgba(6,7,12,0.5)');
      }
    }
  }
}

const FACING_DX: Record<string, number> = { left: -1, right: 1, up: 0, down: 0 };
const FACING_DY: Record<string, number> = { left: 0, right: 0, up: -1, down: 1 };

export class MinimapView {
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly layer: HTMLCanvasElement;
  private readonly lctx: CanvasRenderingContext2D | null;
  private layerVersion = -1;
  private layerScale = 0;
  private layerSafe = false;
  private lastSig = -1;
  private scale = 3;
  private availW = 0;
  private availH = 0;

  constructor(private readonly canvas: HTMLCanvasElement, private readonly mode: 'corner' | 'full') {
    this.ctx = canvas.getContext('2d');
    this.layer = document.createElement('canvas');
    this.lctx = this.layer.getContext('2d');
  }

  /** Corner widget: a fixed window of `size` px at `scale` px per tile. */
  setWindow(size: number, scale: number): void {
    if (this.canvas.width !== size) { this.canvas.width = size; this.canvas.height = size; this.lastSig = -1; }
    if (this.scale !== scale) { this.scale = scale; this.lastSig = -1; }
  }

  /** Full map: the space the canvas may take; the scale follows what is explored. */
  setAvailable(w: number, h: number): void {
    if (w !== this.availW || h !== this.availH) { this.availW = w; this.availH = h; this.lastSig = -1; }
  }

  draw(model: MinimapModel, state: GameState, localId: string, pulse: boolean, colorSafe: boolean): void {
    const ctx = this.ctx;
    const lctx = this.lctx;
    if (!ctx || !lctx || model.dw === 0) return;

    let S = this.scale;
    let originX = 0;
    let originY = 0;
    if (this.mode === 'full') {
      // The whole floor, so the picture holds still as it fills in.
      const bw = model.dw;
      const bh = model.dh;
      S = Math.floor(Math.min(this.availW / bw, this.availH / bh));
      if (S > 14) S = 14;
      if (S < 3) S = 3;
      const w = bw * S;
      const hgt = bh * S;
      if (this.canvas.width !== w || this.canvas.height !== hgt) {
        this.canvas.width = w;
        this.canvas.height = hgt;
        this.lastSig = -1;
      }
    }

    // Signature of everything this pass would draw.
    let sig = (model.version * 131 + S * 7 + (colorSafe ? 3 : 0)) | 0;
    const animated = model.frontierCount > 0 || model.hasUncleared;
    if (animated && pulse) sig = (sig + 977) | 0;
    for (const id in state.players) {
      const p = state.players[id];
      sig = (sig * 31 + Math.floor(p.position.x * S) + Math.floor(p.position.y * S) * 1009
        + (p.alive ? 5 : 0) + FACING_DX[p.facing] * 3 + FACING_DY[p.facing] * 11) | 0;
    }
    if (sig === this.lastSig) return;
    this.lastSig = sig;

    if (this.layerVersion !== model.version || this.layerScale !== S || this.layerSafe !== colorSafe) {
      const lw = model.dw * S;
      const lh = model.dh * S;
      if (this.layer.width !== lw || this.layer.height !== lh) { this.layer.width = lw; this.layer.height = lh; }
      model.renderLayer(lctx, S, state, colorSafe);
      this.layerVersion = model.version;
      this.layerScale = S;
      this.layerSafe = colorSafe;
    }

    const vw = this.canvas.width;
    const vh = this.canvas.height;
    if (this.mode === 'corner') {
      // Follow the player when the floor is bigger than the window.
      const me = state.players[localId];
      const lw = model.dw * S;
      const lh = model.dh * S;
      const fx = me ? Math.floor(me.position.x * S) : lw >> 1;
      const fy = me ? Math.floor(me.position.y * S) : lh >> 1;
      originX = lw <= vw ? (vw - lw) >> 1 : Math.max(vw - lw, Math.min(0, (vw >> 1) - fx));
      originY = lh <= vh ? (vh - lh) >> 1 : Math.max(vh - lh, Math.min(0, (vh >> 1) - fy));
    }

    ctx.fillStyle = BG;
    ctx.fillRect(0, 0, vw, vh);
    ctx.drawImage(this.layer, originX, originY);

    // Frontier: passages nobody has walked yet.
    if (model.frontierCount > 0) {
      ctx.fillStyle = pulse ? '#ffd9a0' : EMBER;
      const dw = model.dw;
      for (let f = 0; f < model.frontierCount; f++) {
        const i = model.frontier[f];
        ctx.fillRect(originX + (i % dw) * S, originY + Math.floor(i / dw) * S, S, S);
      }
    }
    // Uncleared rooms the party knows about: a blinking corner tick.
    if (model.hasUncleared && pulse) {
      const rooms = state.dungeon.rooms;
      ctx.fillStyle = colorSafe ? DANGER_SAFE : '#ff7b7b';
      const t = S >= 6 ? 2 : 1;
      for (let i = 0; i < rooms.length && i < MAX_ROOMS; i++) {
        const r = rooms[i];
        if (r.cleared || r.isStartRoom || model.roomSeen[i] === 0 || i === model.hereRoom) continue;
        const x0 = originX + r.x * S;
        const y0 = originY + r.y * S;
        const x1 = originX + (r.x + r.width) * S;
        const y1 = originY + (r.y + r.height) * S;
        const len = 3 * t;
        ctx.fillRect(x0, y0, len, t); ctx.fillRect(x0, y0, t, len);
        ctx.fillRect(x1 - len, y0, len, t); ctx.fillRect(x1 - t, y0, t, len);
        ctx.fillRect(x0, y1 - t, len, t); ctx.fillRect(x0, y1 - len, t, len);
        ctx.fillRect(x1 - len, y1 - t, len, t); ctx.fillRect(x1 - t, y1 - len, t, len);
      }
    }

    // Party: class-coloured dots, yours ringed in white with a facing tick.
    const d = S >= 6 ? 6 : S >= 3 ? 4 : 3;
    const half = d >> 1;
    for (const id in state.players) {
      if (id === localId) continue;
      const p = state.players[id];
      const x = originX + Math.floor(p.position.x * S) - half;
      const y = originY + Math.floor(p.position.y * S) - half;
      ctx.fillStyle = '#05060b';
      ctx.fillRect(x - 1, y - 1, d + 2, d + 2);
      ctx.fillStyle = p.alive ? (CLASS_STATS[p.class]?.color ?? '#9fe0ff') : '#6b6b6b';
      ctx.fillRect(x, y, d, d);
      if (!p.alive) { ctx.fillStyle = DANGER; ctx.fillRect(x + half - 1, y, 2, d); ctx.fillRect(x, y + half - 1, d, 2); }
    }
    const me = state.players[localId];
    if (me) {
      const x = originX + Math.floor(me.position.x * S) - half;
      const y = originY + Math.floor(me.position.y * S) - half;
      ctx.fillStyle = '#05060b';
      ctx.fillRect(x - 2, y - 2, d + 4, d + 4);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x - 1, y - 1, d + 2, d + 2);
      ctx.fillStyle = me.alive ? (CLASS_STATS[me.class]?.color ?? '#ffb85c') : '#6b6b6b';
      ctx.fillRect(x, y, d, d);
      const fx = FACING_DX[me.facing] ?? 0;
      const fy = FACING_DY[me.facing] ?? 1;
      const tick = S >= 6 ? 4 : 3;
      ctx.fillStyle = '#ffffff';
      if (fx !== 0) ctx.fillRect(fx > 0 ? x + d + 1 : x - 1 - tick, y + half - 1, tick, 2);
      else ctx.fillRect(x + half - 1, fy > 0 ? y + d + 1 : y - 1 - tick, 2, tick);
    }
  }

  /** Forget what was drawn — the next draw repaints even if nothing changed. */
  invalidate(): void { this.lastSig = -1; }
}
