import type { GameState, TileType } from '../../../shared/types';
import { CLASS_STATS, ROOM_CATEGORY_INFO, PING_INFO, floorTheme } from '../../../shared/types';
import {
  T_CHEST, T_DOOR, T_DOOR_LOCKED, T_DOOR_SEALED, T_FLOOR, T_LAVA, T_STAIRS, T_VOID, T_WALL, T_WATER,
  VISION_RADIUS, VISION_RADIUS_DARKNESS, revealFrom,
} from './sight';
import { drawBadge, iconColor, roomMark } from './icons';
import { GUIDE_BOSS, GUIDE_NONE, GUIDE_ROOM, GUIDE_STAIRS, guideEnabled, guideState } from '../guide-state';

/**
 * The minimap's memory and its painter.
 *
 * MinimapModel remembers what the party has seen on this floor (one byte per
 * tile, revealed with the same shadowcasting the fog of war uses), what is in
 * sight right now, which rooms someone has walked into, and notices when
 * anything the map shows has changed.
 *
 * MinimapView paints a model onto one canvas at the screen's own density:
 *   - a static layer (rooms, corridors, walls, doors, badges) redrawn only when
 *     the model's version moves,
 *   - a sight layer (one pixel per tile, scaled up smooth) that lights what the
 *     party sees now,
 *   - a cheap marker pass on top: monsters in sight, party, frontier, and, in
 *     the corner window, pointers to what lies off the edge.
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

/** [hud-art] Warm ink-dark parchment under the map (was a cold near-black). */
const BG = '#17120d';
const DANGER = '#e5484d';
const DANGER_SAFE = '#fb923c';
const EMBER = '#ff9a4a';
const EMBER_HI = '#ffd9a0';
const SLATE = '#8a93b3';

const isSolid = (c: number): boolean => c === T_WALL || c === T_VOID;

function hexToRgb(h: string): number {
  return parseInt(h.slice(1, 7), 16);
}
function mix(a: string, b: string, t: number): string {
  const pa = hexToRgb(a);
  const pb = hexToRgb(b);
  const r = Math.round(((pa >> 16) & 255) * (1 - t) + ((pb >> 16) & 255) * t);
  const g = Math.round(((pa >> 8) & 255) * (1 - t) + ((pb >> 8) & 255) * t);
  const bl = Math.round((pa & 255) * (1 - t) + (pb & 255) * t);
  return `#${((1 << 24) | (r << 16) | (g << 8) | bl).toString(16).slice(1)}`;
}

export class MinimapModel {
  dw = 0;
  dh = 0;
  codes = new Uint8Array(0);
  seen = new Uint8Array(0);
  /** In sight of a living party member right now. */
  vis = new Uint8Array(0);
  /** Index into dungeon.rooms for each tile, -1 in corridors. */
  roomAt = new Int8Array(0);
  /** A room any of whose tiles has been seen. */
  roomSeen = new Uint8Array(MAX_ROOMS);
  /** A room a living party member has stood in. */
  roomVisited = new Uint8Array(MAX_ROOMS);
  roomAlive = new Int16Array(MAX_ROOMS);
  /** Room the local player stands in (index), -1 in a corridor. */
  hereRoom = -1;

  /** Bounds of everything seen so far, in tiles (inclusive). */
  minX = 0; maxX = 0; minY = 0; maxY = 0;
  /** Bounds of the whole floor's walkable ground — framing only, never drawn. */
  fMinX = 0; fMaxX = 0; fMinY = 0; fMaxY = 0;

  /** Seen walkable tiles that border an unseen walkable one, outside rooms. */
  frontier = new Int32Array(MAX_FRONTIER);
  frontierCount = 0;
  features = new Int32Array(MAX_FEATURES);
  featureKind = new Uint8Array(MAX_FEATURES);
  featureCount = 0;
  /** First seen staircase, -1 if none. */
  stairsAt = -1;

  hasStairs = false;
  hasChest = false;
  hasSealed = false;
  hasLava = false;
  hasWater = false;
  hasUncleared = false;
  hasUnexplored = false;

  /** Bumps whenever the static layer must be repainted. */
  version = 0;
  /** Bumps whenever the sight layer changed. */
  visVersion = 0;

  private floor = -1;
  private roomCode = '';
  private roomCount = -1;
  private posHash = -1;
  private roomHash = -1;
  private needBounds = false;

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
    if (this.needBounds) { this.needBounds = false; this.floorBounds(); }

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
      const vis = this.vis;
      vis.fill(0);
      for (const id in state.players) {
        const p = state.players[id];
        if (!p.alive) continue;
        revealFrom(codes, vis, dw, dh, Math.floor(p.position.x), Math.floor(p.position.y), radius);
      }
      let fresh = 0;
      for (let i = 0; i < vis.length; i++) if (vis[i] === 1 && seen[i] === 0) { seen[i] = 1; fresh++; }
      if (fresh > 0) dirty = true;
      this.visVersion++;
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
    for (const id in state.players) {
      const p = state.players[id];
      if (!p.alive) continue;
      const px = Math.floor(p.position.x);
      const py = Math.floor(p.position.y);
      if (px < 0 || py < 0 || px >= dw || py >= dh) continue;
      const r = this.roomAt[py * dw + px];
      if (r >= 0 && this.roomVisited[r] === 0) { this.roomVisited[r] = 1; dirty = true; }
    }
    let rh = here + 7;
    let uncleared = false;
    let unexplored = false;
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
      if (this.roomSeen[i] === 1 && this.roomVisited[i] === 0) unexplored = true;
      rh = (rh * 33 + (r.cleared ? 1 : 0) + (r.featureUsed ? 2 : 0) + ((r.arenaWave ?? 0) > 0 ? 4 : 0) + alive * 8) | 0;
    }
    const props = state.runEvents?.props;
    if (props) for (let i = 0; i < props.length; i++) rh = (rh * 17 + props[i].status.length + i) | 0;
    // Kat keşfi: sayfa, ruh (yer değiştirir), açığa çıkan çatlak, perde odası.
    const fprops = state.floor?.props;
    if (fprops) {
      for (let i = 0; i < fprops.length; i++) {
        const fp = fprops[i];
        rh = (rh * 19 + fp.status.length + fp.id + (fp.revealed ? 3 : 0) + Math.floor(fp.x) * 7 + Math.floor(fp.y)) | 0;
      }
      rh = (rh * 23 + fprops.length + (state.floor?.setPiece?.done ? 5 : 0)) | 0;
    }
    this.hasUncleared = uncleared;
    this.hasUnexplored = unexplored;
    if (rh !== this.roomHash) { this.roomHash = rh; dirty = true; }

    if (dirty) this.version++;
  }

  /** Development aid: mark the whole floor seen (window.__dmRevealMap). */
  revealAll(): void {
    if (this.seen.length === 0 || this.revealedVersion === this.version) return;
    this.seen.fill(1);
    this.rescan();
    this.version++;
    this.revealedVersion = this.version;
  }
  private revealedVersion = -1;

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
      this.vis = new Uint8Array(size);
      this.roomAt = new Int8Array(size);
    } else {
      this.codes.fill(0);
      this.seen.fill(0);
      this.vis.fill(0);
    }
    this.roomAt.fill(-1);
    this.roomSeen.fill(0);
    this.roomVisited.fill(0);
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
    this.stairsAt = -1;
    this.minX = 0; this.maxX = 0; this.minY = 0; this.maxY = 0;
    this.hasStairs = this.hasChest = this.hasSealed = this.hasLava = this.hasWater = false;
    this.needBounds = true;
    this.version++;
    this.visVersion++;
  }

  private floorBounds(): void {
    const { dw, dh, codes } = this;
    let minX = dw, maxX = -1, minY = dh, maxY = -1;
    for (let y = 0; y < dh; y++) {
      for (let x = 0; x < dw; x++) {
        if (isSolid(codes[y * dw + x])) continue;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
    if (maxX < 0) { minX = 0; maxX = dw - 1; minY = 0; maxY = dh - 1; }
    this.fMinX = minX; this.fMaxX = maxX; this.fMinY = minY; this.fMaxY = maxY;
  }

  /** One pass over the seen tiles: bounds, discovered rooms, frontier, landmarks. */
  private rescan(): void {
    const { dw, dh, codes, seen, roomAt } = this;
    let minX = dw, maxX = -1, minY = dh, maxY = -1;
    let fc = 0;
    let feat = 0;
    let stairsAt = -1;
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
        if (c === T_STAIRS) {
          stairs = true;
          if (stairsAt < 0) stairsAt = i;
          if (feat < MAX_FEATURES) { this.features[feat] = i; this.featureKind[feat++] = T_STAIRS; }
        } else if (c === T_CHEST) { chest = true; if (feat < MAX_FEATURES) { this.features[feat] = i; this.featureKind[feat++] = T_CHEST; } }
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
    this.stairsAt = stairsAt;
    this.hasStairs = stairs; this.hasChest = chest; this.hasSealed = sealed; this.hasLava = lava; this.hasWater = water;
  }

  /**
   * Paint the static layer at `S` device px per tile. Called only when the
   * version moved. `dpr` scales line widths and badges.
   */
  renderLayer(ctx: CanvasRenderingContext2D, S: number, dpr: number, state: GameState, colorSafe: boolean): void {
    const { dw, dh, codes, seen, roomAt } = this;
    const theme = floorTheme(state.dungeon.currentFloor);
    const rooms = state.dungeon.rooms;
    const danger = colorSafe ? DANGER_SAFE : DANGER;
    ctx.clearRect(0, 0, dw * S, dh * S);

    // Ground colours: the floor's own stone pulled toward a cool slate so the
    // map reads the same on every floor. The room you stand in is lit, a room
    // still holding monsters leans red, a room with something to offer leans
    // to its own colour.
    const base = mix(theme.floor[2], SLATE, 0.3);
    const corridor = mix(theme.floor[1], SLATE, 0.24);
    const n = rooms.length < MAX_ROOMS ? rooms.length : MAX_ROOMS;
    const fills = this.fills;
    for (let i = 0; i < n; i++) {
      const r = rooms[i];
      const mk = roomMark(r);
      let fill = base;
      if (i === this.hereRoom) fill = mix(theme.floor[3], '#ffe2b0', 0.34);
      else if (r.isBossRoom && !r.cleared) fill = mix(base, danger, 0.42);
      else if (mk && mk.key !== 'start' && !mk.done) fill = mix(base, iconColor(mk.key), 0.3);
      // [guide] Still to clear: a clear ember-red; cleared and walked: calm and dim.
      else if (!r.cleared && !r.isStartRoom) fill = mix(base, danger, 0.44);
      else if (this.roomVisited[i] === 0) fill = mix(base, BG, 0.25);
      else if (!r.isStartRoom) fill = mix(base, BG, 0.34);
      fills[i] = fill;
    }

    // 1 — rooms glimpsed but not walked into: their full outline, dashed.
    const dash = Math.max(2, Math.round(S * 0.6));
    ctx.save();
    ctx.lineWidth = Math.max(1, Math.round(dpr));
    ctx.setLineDash(this.dashFor(dash));
    ctx.strokeStyle = 'rgba(214,204,182,0.42)';
    ctx.fillStyle = 'rgba(214,204,182,0.05)';
    for (let i = 0; i < n; i++) {
      if (this.roomSeen[i] === 0 || this.roomVisited[i] === 1) continue;
      const r = rooms[i];
      const o = ctx.lineWidth / 2;
      ctx.fillRect(r.x * S, r.y * S, r.width * S, r.height * S);
      ctx.strokeRect(r.x * S + o, r.y * S + o, r.width * S - o * 2, r.height * S - o * 2);
    }
    ctx.restore();

    // 2 — ground
    let last = '';
    for (let y = 0; y < dh; y++) {
      for (let x = 0; x < dw; x++) {
        const i = y * dw + x;
        if (seen[i] === 0) continue;
        const c = codes[i];
        if (isSolid(c)) continue;
        const r = roomAt[i];
        let color: string;
        if (c === T_LAVA) color = '#c9521f';
        else if (c === T_WATER) color = '#2f6fb5';
        else color = r >= 0 && r < n ? fills[r] : corridor;
        if (color !== last) { ctx.fillStyle = color; last = color; }
        ctx.fillRect(x * S, y * S, S, S);
      }
    }

    // 3 — walls: a crisp lighter rim around everything walkable, a dark shadow outside it.
    const t = Math.max(1, Math.round(S * 0.2));
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    this.rim(ctx, S, t * 2, t);
    ctx.fillStyle = mix(theme.wall[3], '#e8e0cc', 0.28);
    this.rim(ctx, S, t, 0);

    // 4 — doors: a bar across the passage, in the door's colour.
    const bar = Math.max(2, Math.round(S * 0.38));
    for (let y = 0; y < dh; y++) {
      for (let x = 0; x < dw; x++) {
        const i = y * dw + x;
        const c = codes[i];
        if (seen[i] === 0 || (c !== T_DOOR && c !== T_DOOR_LOCKED && c !== T_DOOR_SEALED)) continue;
        ctx.fillStyle = c === T_DOOR ? '#c49a5c' : c === T_DOOR_LOCKED ? '#f2b83c' : danger;
        const vertical = y > 0 && y < dh - 1 && !isSolid(codes[i - dw]) && !isSolid(codes[i + dw]);
        const px = x * S;
        const py = y * S;
        if (vertical) ctx.fillRect(px, py + ((S - bar) >> 1), S, bar);
        else ctx.fillRect(px + ((S - bar) >> 1), py, bar, S);
      }
    }

    // 5 — badges: landmarks on their tile, room marks at the room centre.
    const br = Math.max(4, Math.round(S * 0.95), Math.round(4.6 * dpr));
    for (let f = 0; f < this.featureCount; f++) {
      const i = this.features[f];
      const cx = (i % dw) * S + S / 2;
      const cy = Math.floor(i / dw) * S + S / 2;
      drawBadge(ctx, this.featureKind[f] === T_STAIRS ? 'stairs' : 'chest', cx, cy, br, false);
    }
    const props = state.runEvents?.props;
    if (props) {
      for (let k = 0; k < props.length; k++) {
        const p = props[k];
        const tx = Math.floor(p.x);
        const ty = Math.floor(p.y);
        if (tx < 0 || ty < 0 || tx >= dw || ty >= dh || seen[ty * dw + tx] === 0) continue;
        drawBadge(ctx, p.kind, tx * S + S / 2, ty * S + S / 2, br, p.status === 'done');
      }
    }
    // Kat keşfi (shared/floors.ts): sayfa görülünce, ruh her zaman (kovalanır),
    // çatlak yalnız Gezgin Ruh gösterdiyse; perde odası odanın ortasında.
    const fl = state.floor;
    if (fl) {
      const fps = fl.props;
      for (let k = 0; k < fps.length; k++) {
        const p = fps[k];
        if (p.status === 'done' && p.kind !== 'crack') continue;
        const tx = Math.floor(p.x);
        const ty = Math.floor(p.y);
        if (tx < 0 || ty < 0 || tx >= dw || ty >= dh) continue;
        if (p.kind === 'lore' && seen[ty * dw + tx] === 0) continue;
        if (p.kind === 'crack' && (!p.revealed || p.status === 'done')) continue;
        if (p.kind !== 'lore' && p.kind !== 'wisp' && p.kind !== 'crack') continue;
        drawBadge(ctx, p.kind === 'crack' ? 'secret' : p.kind, tx * S + S / 2, ty * S + S / 2, br, false);
      }
      const sp = fl.setPiece;
      if (sp) {
        const r = rooms.find((x) => x.id === sp.roomId);
        const idx = r ? rooms.indexOf(r) : -1;
        if (r && idx >= 0 && idx < n && this.roomSeen[idx] === 1 && r.cleared) {
          drawBadge(ctx, `sp_${sp.kind}`, (r.x + r.width / 2) * S, (r.y + r.height / 2) * S, Math.round(br * 1.12), sp.done);
        }
      }
    }
    const badgeR = Math.round(br * 1.12);
    for (let i = 0; i < n; i++) {
      if (this.roomSeen[i] === 0) continue;
      const r = rooms[i];
      const cx = (r.x + r.width / 2) * S;
      const cy = (r.y + r.height / 2) * S;
      const mk = roomMark(r);
      if (mk && !(mk.key === 'start' && i === this.hereRoom)) {
        drawBadge(ctx, mk.key, cx, cy, badgeR, mk.done,
          mk.key === 'boss' && colorSafe && !mk.done ? DANGER_SAFE : undefined);
      } else if (!r.cleared && !r.isStartRoom && i !== this.hereRoom) {
        // [guide] Claw-mark badge; the live count (when known) in a bubble on its shoulder.
        drawBadge(ctx, 'uncleared', cx, cy, badgeR, false, colorSafe ? DANGER_SAFE : undefined);
        if (this.roomAlive[i] > 0) this.countPill(ctx, this.roomAlive[i], cx + badgeR * 0.95, cy - badgeR * 0.95, Math.max(3, br * 0.62), danger);
      } else if (r.cleared && !r.isStartRoom && this.roomVisited[i] === 1 && i !== this.hereRoom) {
        drawBadge(ctx, 'cleared', cx, cy, Math.max(3, Math.round(br * 0.78)), false);
      }
    }
  }

  private readonly fills: string[] = new Array(MAX_ROOMS).fill('');
  private readonly dashes = new Map<number, number[]>();
  private dashFor(len: number): number[] {
    let d = this.dashes.get(len);
    if (!d) { d = [len, len]; this.dashes.set(len, d); }
    return d;
  }

  /** Outline every walkable seen tile's solid sides, `t` thick, pushed `off` outward. */
  private rim(ctx: CanvasRenderingContext2D, S: number, t: number, off: number): void {
    const { dw, dh, codes, seen } = this;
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
        if (up) ctx.fillRect(px - (left ? t : 0), py - t + off, S + (left ? t : 0) + (right ? t : 0), t);
        if (down) ctx.fillRect(px - (left ? t : 0), py + S - off, S + (left ? t : 0) + (right ? t : 0), t);
        if (left) ctx.fillRect(px - t + off, py, t, S);
        if (right) ctx.fillRect(px + S - off, py, t, S);
        // Outer corners where two walkable tiles meet diagonally around a wall.
        if (!up && !left && y > 0 && x > 0 && isSolid(codes[i - dw - 1])) ctx.fillRect(px - t + off, py - t + off, t, t);
        if (!up && !right && y > 0 && x < dw - 1 && isSolid(codes[i - dw + 1])) ctx.fillRect(px + S - off, py - t + off, t, t);
        if (!down && !left && y < dh - 1 && x > 0 && isSolid(codes[i + dw - 1])) ctx.fillRect(px - t + off, py + S - off, t, t);
        if (!down && !right && y < dh - 1 && x < dw - 1 && isSolid(codes[i + dw + 1])) ctx.fillRect(px + S - off, py + S - off, t, t);
      }
    }
  }

  /** "3": how many are still alive in a room out of sight. Never where they stand. */
  private countPill(ctx: CanvasRenderingContext2D, count: number, cx: number, cy: number, r: number, danger: string): void {
    const label = COUNT_LABELS[count > 9 ? 10 : count];
    const h = Math.round(r * 2);
    const w = Math.round(label.length > 1 ? r * 2.9 : r * 2);
    const x0 = Math.round(cx - w / 2);
    const y0 = Math.round(cy - h / 2);
    ctx.fillStyle = 'rgba(5,6,11,0.88)';
    ctx.beginPath();
    ctx.arc(x0 + h / 2, y0 + h / 2, h / 2, Math.PI / 2, Math.PI * 1.5);
    ctx.arc(x0 + w - h / 2, y0 + h / 2, h / 2, -Math.PI / 2, Math.PI / 2);
    ctx.closePath();
    ctx.fill();
    ctx.lineWidth = Math.max(1, r * 0.22);
    ctx.strokeStyle = danger;
    ctx.stroke();
    ctx.fillStyle = '#ffd6d2';
    ctx.font = `700 ${Math.round(r * 1.3)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, cx, cy + r * 0.06);
  }
}

const COUNT_LABELS: readonly string[] = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '9+'];

const FACING_DX: Record<string, number> = { left: -1, right: 1, up: 0, down: 0 };
const FACING_DY: Record<string, number> = { left: 0, right: 0, up: -1, down: 1 };

/** How fast the corner window glides after the player (share of the gap per tick). */
const FOLLOW = 0.32;

export class MinimapView {
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly layer: HTMLCanvasElement;
  private readonly lctx: CanvasRenderingContext2D | null;
  private readonly sight: HTMLCanvasElement;
  private readonly sctx: CanvasRenderingContext2D | null;
  private sightImage: ImageData | null = null;
  private sightVersion = -1;
  private layerVersion = -1;
  private layerScale = 0;
  private layerSafe = false;
  private lastSig = -1;
  /** CSS px per tile in the corner window. */
  private scale = 3;
  private size = 0;
  private availW = 0;
  private availH = 0;
  private dpr = 1;
  /** Corner window origin (device px), eased toward the player. */
  private ox = Number.NaN;
  private oy = Number.NaN;
  /** Last drawn origin and tile size (device px): a click on the map → tile (takım işareti). */
  private lastOX = 0;
  private lastOY = 0;
  private lastS = 1;

  /** CSS px on the canvas → tile, from the last pass; null before the first. */
  viewToTile(cssX: number, cssY: number): { x: number; y: number } | null {
    if (this.lastS <= 0) return null;
    return { x: (cssX * this.dpr - this.lastOX) / this.lastS, y: (cssY * this.dpr - this.lastOY) / this.lastS };
  }

  constructor(private readonly canvas: HTMLCanvasElement, private readonly mode: 'corner' | 'full') {
    this.ctx = canvas.getContext('2d');
    this.layer = document.createElement('canvas');
    this.lctx = this.layer.getContext('2d');
    this.sight = document.createElement('canvas');
    this.sctx = this.sight.getContext('2d');
  }

  private readDpr(): void {
    const d = typeof window === 'undefined' ? 1 : Math.min(3, Math.max(1, window.devicePixelRatio || 1));
    if (d !== this.dpr) { this.dpr = d; this.lastSig = -1; this.size = -1; }
  }

  /** Corner widget: a fixed window of `size` CSS px at `scale` CSS px per tile. */
  setWindow(size: number, scale: number): void {
    this.readDpr();
    if (this.size !== size) {
      this.size = size;
      const px = Math.round(size * this.dpr);
      this.canvas.width = px;
      this.canvas.height = px;
      this.canvas.style.width = `${size}px`;
      this.canvas.style.height = `${size}px`;
      this.lastSig = -1;
    }
    if (this.scale !== scale) { this.scale = scale; this.lastSig = -1; }
  }

  /** Full map: the CSS space the canvas may take; the scale follows the floor's size. */
  setAvailable(w: number, h: number): void {
    this.readDpr();
    if (w !== this.availW || h !== this.availH) { this.availW = w; this.availH = h; this.lastSig = -1; }
  }

  draw(model: MinimapModel, state: GameState, localId: string, pulse: boolean, colorSafe: boolean): void {
    const ctx = this.ctx;
    const lctx = this.lctx;
    if (!ctx || !lctx || model.dw === 0) return;
    const dpr = this.dpr;

    // Device px per tile.
    let S = Math.max(2, Math.round(this.scale * dpr));
    let fx0 = 0;
    let fy0 = 0;
    if (this.mode === 'full') {
      // The floor's whole extent, so the picture holds still as it fills in.
      fx0 = model.fMinX - 1;
      fy0 = model.fMinY - 1;
      const bw = model.fMaxX - model.fMinX + 3;
      const bh = model.fMaxY - model.fMinY + 3;
      let css = Math.floor(Math.min(this.availW / bw, this.availH / bh) * 2) / 2;
      if (css > 18) css = 18;
      if (css < 3) css = 3;
      S = Math.max(3, Math.round(css * dpr));
      const w = bw * S;
      const hgt = bh * S;
      if (this.canvas.width !== w || this.canvas.height !== hgt) {
        this.canvas.width = w;
        this.canvas.height = hgt;
        this.canvas.style.width = `${w / dpr}px`;
        this.canvas.style.height = `${hgt / dpr}px`;
        this.lastSig = -1;
      }
    }

    const vw = this.canvas.width;
    const vh = this.canvas.height;
    const me = state.players[localId];
    const lw = model.dw * S;
    const lh = model.dh * S;

    // Where the layer sits on the canvas.
    let originX: number;
    let originY: number;
    if (this.mode === 'corner') {
      // Follow the player, eased, never showing beyond the floor's edge.
      const tx = me ? me.position.x * S : lw / 2;
      const ty = me ? me.position.y * S : lh / 2;
      const minOX = vw - (model.fMaxX + 2) * S;
      const maxOX = -(model.fMinX - 1) * S;
      const minOY = vh - (model.fMaxY + 2) * S;
      const maxOY = -(model.fMinY - 1) * S;
      let wantX = vw / 2 - tx;
      let wantY = vh / 2 - ty;
      wantX = minOX > maxOX ? (minOX + maxOX) / 2 : Math.max(minOX, Math.min(maxOX, wantX));
      wantY = minOY > maxOY ? (minOY + maxOY) / 2 : Math.max(minOY, Math.min(maxOY, wantY));
      if (Number.isNaN(this.ox) || this.layerScale !== S || Math.abs(wantX - this.ox) > vw || Math.abs(wantY - this.oy) > vh) {
        this.ox = wantX; this.oy = wantY;
      } else {
        this.ox += (wantX - this.ox) * FOLLOW;
        this.oy += (wantY - this.oy) * FOLLOW;
        if (Math.abs(wantX - this.ox) < 0.5) this.ox = wantX;
        if (Math.abs(wantY - this.oy) < 0.5) this.oy = wantY;
      }
      originX = Math.round(this.ox);
      originY = Math.round(this.oy);
    } else {
      originX = -fx0 * S;
      originY = -fy0 * S;
    }

    // Signature of everything this pass would draw.
    let sig = (model.version * 131 + model.visVersion * 7 + S * 7 + (colorSafe ? 3 : 0) + originX * 3 + originY * 1013) | 0;
    const animated = model.frontierCount > 0 || model.hasUncleared;
    if (animated && pulse) sig = (sig + 977) | 0;
    const guideOn = guideEnabled();
    sig = (sig * 41 + (guideOn ? guideState.version : -1)) | 0;
    for (const id in state.players) {
      const p = state.players[id];
      sig = (sig * 31 + Math.floor(p.position.x * S) + Math.floor(p.position.y * S) * 1009
        + (p.alive ? 5 : 0) + FACING_DX[p.facing] * 3 + FACING_DY[p.facing] * 11) | 0;
    }
    for (const id in state.monsters) {
      const m = state.monsters[id];
      if (!m.alive) continue;
      const tx = Math.floor(m.position.x);
      const ty = Math.floor(m.position.y);
      if (tx < 0 || ty < 0 || tx >= model.dw || ty >= model.dh || model.vis[ty * model.dw + tx] === 0) continue;
      sig = (sig * 29 + Math.floor(m.position.x * 4) + Math.floor(m.position.y * 4) * 517) | 0;
    }
    // Takım işaretleri (shared/coop.ts): her yeni ya da biten işaret yeniden çizdirir.
    const pings = state.coop?.pings;
    if (pings) for (let i = 0; i < pings.length; i++) sig = (sig * 37 + pings[i].id * 13 + (pulse ? 1 : 0)) | 0;
    if (sig === this.lastSig) return;
    this.lastSig = sig;
    this.lastOX = originX;
    this.lastOY = originY;
    this.lastS = S;

    if (this.layerVersion !== model.version || this.layerScale !== S || this.layerSafe !== colorSafe) {
      if (this.layer.width !== lw || this.layer.height !== lh) { this.layer.width = lw; this.layer.height = lh; }
      model.renderLayer(lctx, S, dpr, state, colorSafe);
      this.layerVersion = model.version;
      this.layerScale = S;
      this.layerSafe = colorSafe;
    }
    this.updateSight(model);

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = BG;
    ctx.fillRect(0, 0, vw, vh);
    // A faint dot on every tile corner: squared paper under the ink.
    const grid = this.gridPattern(ctx, S, dpr);
    if (grid) {
      ctx.save();
      ctx.translate(originX % S, originY % S);
      ctx.fillStyle = grid;
      ctx.fillRect(-S, -S, vw + S * 2, vh + S * 2);
      ctx.restore();
    }
    ctx.drawImage(this.layer, originX, originY);

    // What the party sees right now: a soft warm light over the layer.
    if (this.sctx) {
      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.globalAlpha = 0.2;
      ctx.drawImage(this.sight, originX, originY, lw, lh);
      ctx.restore();
    }

    const dw = model.dw;
    // Frontier: passages nobody has walked yet, as pulsing embers.
    if (model.frontierCount > 0) {
      ctx.fillStyle = pulse ? EMBER_HI : EMBER;
      const r = Math.max(1.5, S * (pulse ? 0.3 : 0.24));
      for (let f = 0; f < model.frontierCount; f++) {
        const i = model.frontier[f];
        const cx = originX + (i % dw) * S + S / 2;
        const cy = originY + Math.floor(i / dw) * S + S / 2;
        if (cx < -S || cy < -S || cx > vw + S || cy > vh + S) continue;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // [guide] Rooms still to clear: a pulsing ember outline (not the one you stand in).
    if (model.hasUncleared) {
      const rooms = state.dungeon.rooms;
      ctx.lineWidth = Math.max(1, Math.round(dpr * (pulse ? 1.8 : 1.3)));
      ctx.strokeStyle = colorSafe ? DANGER_SAFE : pulse ? '#ff9a6a' : DANGER;
      ctx.globalAlpha = pulse ? 0.95 : 0.7;
      const o = ctx.lineWidth / 2;
      for (let i = 0; i < rooms.length && i < MAX_ROOMS; i++) {
        const r = rooms[i];
        if (r.cleared || r.isStartRoom || model.roomSeen[i] === 0 || i === model.hereRoom) continue;
        const x0 = originX + r.x * S, y0 = originY + r.y * S;
        if (x0 > vw || y0 > vh || x0 + r.width * S < 0 || y0 + r.height * S < 0) continue;
        ctx.strokeRect(x0 + o, y0 + o, r.width * S - o * 2, r.height * S - o * 2);
      }
      ctx.globalAlpha = 1;
    }

    // [guide] The route the in-world chevron follows, as dots over ground already seen.
    if (guideOn && guideState.kind !== GUIDE_NONE && guideState.routeN > 1) {
      const color = guideState.kind === GUIDE_STAIRS ? iconColor('stairs') : guideState.kind === GUIDE_BOSS ? iconColor('boss') : iconColor('uncleared');
      const rr = Math.max(1.2 * dpr, S * 0.2);
      const step = S >= 9 ? 1 : 2;
      for (let k = 1; k < guideState.routeN; k += step) {
        const tx = guideState.routeX[k], ty = guideState.routeY[k];
        if (tx < 0 || ty < 0 || tx >= dw || ty >= model.dh || model.seen[ty * dw + tx] === 0) continue;
        const cx = originX + tx * S + S / 2, cy = originY + ty * S + S / 2;
        if (cx < -S || cy < -S || cx > vw + S || cy > vh + S) continue;
        ctx.beginPath();
        ctx.arc(cx, cy, rr + dpr * 0.8, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(5,6,11,0.8)';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(cx, cy, rr, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
      }
    }

    // Monsters, only where the party can see them: small, quiet dots.
    const mr = Math.max(1.5, 1.7 * dpr * (this.mode === 'full' ? 1.25 : 1));
    for (const id in state.monsters) {
      const m = state.monsters[id];
      if (!m.alive) continue;
      const tx = Math.floor(m.position.x);
      const ty = Math.floor(m.position.y);
      if (tx < 0 || ty < 0 || tx >= dw || ty >= model.dh || model.vis[ty * dw + tx] === 0) continue;
      const cx = originX + m.position.x * S;
      const cy = originY + m.position.y * S;
      const big = m.type.startsWith('boss_') || m.isElite;
      ctx.beginPath();
      ctx.arc(cx, cy, (big ? mr * 1.7 : mr) + dpr * 0.8, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(5,6,11,0.85)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx, cy, big ? mr * 1.7 : mr, 0, Math.PI * 2);
      ctx.fillStyle = colorSafe ? '#ffb070' : big ? '#ff5d5d' : '#ff8a80';
      ctx.fill();
    }

    // Party: class-coloured discs; downed ones grey with a red cross.
    const pr = (this.mode === 'full' ? 4 : 3.2) * dpr;
    const ring = Math.max(1, 1.4 * dpr);
    for (const id in state.players) {
      if (id === localId) continue;
      const p = state.players[id];
      const cx = originX + p.position.x * S;
      const cy = originY + p.position.y * S;
      if (this.mode === 'corner' && (cx < 0 || cy < 0 || cx > vw || cy > vh)) {
        this.edgePointer(ctx, cx, cy, vw, vh, p.alive ? (CLASS_STATS[p.class]?.color ?? '#9fe0ff') : '#8f8878', null, dpr);
        continue;
      }
      ctx.beginPath();
      ctx.arc(cx, cy, pr + ring, 0, Math.PI * 2);
      ctx.fillStyle = '#05060b';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx, cy, pr, 0, Math.PI * 2);
      ctx.fillStyle = p.alive ? (CLASS_STATS[p.class]?.color ?? '#9fe0ff') : '#6b6b6b';
      ctx.fill();
      if (!p.alive) {
        ctx.strokeStyle = DANGER;
        ctx.lineWidth = Math.max(1.5, dpr * 1.4);
        const k = pr * 0.6;
        ctx.beginPath();
        ctx.moveTo(cx - k, cy - k); ctx.lineTo(cx + k, cy + k);
        ctx.moveTo(cx + k, cy - k); ctx.lineTo(cx - k, cy + k);
        ctx.stroke();
      }
    }

    // Takım işaretleri: türün renginde elmas; köşe penceresinin dışındakiler kenarda.
    if (pings) {
      const pz = (this.mode === 'full' ? 5 : 3.8) * dpr * (pulse ? 1.15 : 1);
      for (let i = 0; i < pings.length; i++) {
        const pg = pings[i];
        if (pg.until <= state.tick) continue;
        const color = PING_INFO[pg.kind].color;
        const cx = originX + pg.x * S;
        const cy = originY + pg.y * S;
        if (this.mode === 'corner' && (cx < 0 || cy < 0 || cx > vw || cy > vh)) {
          this.edgePointer(ctx, cx, cy, vw, vh, color, null, dpr);
          continue;
        }
        ctx.beginPath();
        ctx.moveTo(cx, cy - pz - ring); ctx.lineTo(cx + pz + ring, cy); ctx.lineTo(cx, cy + pz + ring); ctx.lineTo(cx - pz - ring, cy);
        ctx.closePath();
        ctx.fillStyle = '#05060b';
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(cx, cy - pz); ctx.lineTo(cx + pz, cy); ctx.lineTo(cx, cy + pz); ctx.lineTo(cx - pz, cy);
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.fill();
      }
    }

    // Where to go next, when it is off the corner window. [guide] The guide's own
    // objective (the room to clear, the boss gate, the stairs once every room is
    // done); with the guide off, the stairs (only once they open) or a glimpsed boss room.
    if (this.mode === 'corner') {
      let gx = -1;
      let gy = -1;
      let key: string | null = null;
      if (guideOn && guideState.kind !== GUIDE_NONE) {
        gx = guideState.x + 0.5; gy = guideState.y + 0.5;
        key = guideState.kind === GUIDE_STAIRS ? 'stairs' : guideState.kind === GUIDE_BOSS ? 'boss' : guideState.kind === GUIDE_ROOM ? 'uncleared' : null;
      } else if (model.stairsAt >= 0 && !model.hasUncleared && state.dungeon.rooms.every((r) => r.cleared || r.isStartRoom)) {
        gx = (model.stairsAt % dw) + 0.5; gy = Math.floor(model.stairsAt / dw) + 0.5; key = 'stairs';
      } else {
        const rooms = state.dungeon.rooms;
        for (let i = 0; i < rooms.length && i < MAX_ROOMS; i++) {
          const r = rooms[i];
          if (r.isBossRoom && !r.cleared && model.roomSeen[i] === 1) { gx = r.x + r.width / 2; gy = r.y + r.height / 2; key = 'boss'; break; }
        }
      }
      if (key) {
        const cx = originX + gx * S;
        const cy = originY + gy * S;
        if (cx < 0 || cy < 0 || cx > vw || cy > vh) this.edgePointer(ctx, cx, cy, vw, vh, iconColor(key), key, dpr);
      }
    }

    // You: a larger disc ringed in white, with a chevron for your facing.
    if (me) {
      const cx = originX + me.position.x * S;
      const cy = originY + me.position.y * S;
      const r = pr * 1.2;
      const fx = FACING_DX[me.facing] ?? 0;
      const fy = FACING_DY[me.facing] ?? 1;
      // Facing chevron
      const tip = r + 5.5 * dpr;
      const side = r * 0.95;
      ctx.beginPath();
      ctx.moveTo(cx + fx * tip, cy + fy * tip);
      ctx.lineTo(cx + fx * (r * 0.4) - fy * side, cy + fy * (r * 0.4) + fx * side);
      ctx.lineTo(cx + fx * (r * 0.4) + fy * side, cy + fy * (r * 0.4) - fx * side);
      ctx.closePath();
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#05060b';
      ctx.lineWidth = Math.max(1, dpr * 1.2);
      ctx.stroke();
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx, cy, r + ring * 2.2, 0, Math.PI * 2);
      ctx.fillStyle = '#05060b';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx, cy, r + ring * 1.2, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = me.alive ? (CLASS_STATS[me.class]?.color ?? '#ffb85c') : '#6b6b6b';
      ctx.fill();
    }

    // Corner window: a soft dark edge so the map sits inside its frame.
    if (this.mode === 'corner') {
      const e = Math.round(10 * dpr);
      const g = this.edgeGradients(ctx, vw, vh, e);
      ctx.fillStyle = g[0]; ctx.fillRect(0, 0, vw, e);
      ctx.fillStyle = g[1]; ctx.fillRect(0, vh - e, vw, e);
      ctx.fillStyle = g[2]; ctx.fillRect(0, 0, e, vh);
      ctx.fillStyle = g[3]; ctx.fillRect(vw - e, 0, e, vh);
    }
  }

  private gridS = 0;
  private grid: CanvasPattern | null = null;
  private gridPattern(ctx: CanvasRenderingContext2D, S: number, dpr: number): CanvasPattern | null {
    if (this.gridS === S) return this.grid;
    this.gridS = S;
    // Every second tile on a dense map, so the dots never turn into a haze.
    const step = S < 6 * dpr ? S * 2 : S;
    const c = document.createElement('canvas');
    c.width = step; c.height = step;
    const g = c.getContext('2d');
    if (!g) { this.grid = null; return null; }
    g.fillStyle = 'rgba(226,196,140,0.15)';
    const d = Math.max(1, Math.round(dpr));
    g.fillRect(0, 0, d, d);
    this.grid = ctx.createPattern(c, 'repeat');
    return this.grid;
  }

  private gradKey = -1;
  private grads: CanvasGradient[] = [];
  private edgeGradients(ctx: CanvasRenderingContext2D, vw: number, vh: number, e: number): CanvasGradient[] {
    const key = vw * 100000 + vh * 10 + e;
    if (this.gradKey === key && this.grads.length === 4) return this.grads;
    const mk = (x0: number, y0: number, x1: number, y1: number) => {
      const g = ctx.createLinearGradient(x0, y0, x1, y1);
      g.addColorStop(0, 'rgba(18,12,7,0.92)');
      g.addColorStop(1, 'rgba(18,12,7,0)');
      return g;
    };
    this.grads = [mk(0, 0, 0, e), mk(0, vh, 0, vh - e), mk(0, 0, e, 0), mk(vw, 0, vw - e, 0)];
    this.gradKey = key;
    return this.grads;
  }

  /** Light the tiles in sight on a one-pixel-per-tile canvas (scaled up smooth when drawn). */
  private updateSight(model: MinimapModel): void {
    const sctx = this.sctx;
    if (!sctx || this.sightVersion === model.visVersion) return;
    this.sightVersion = model.visVersion;
    const { dw, dh, vis } = model;
    if (this.sight.width !== dw || this.sight.height !== dh || !this.sightImage) {
      this.sight.width = dw;
      this.sight.height = dh;
      this.sightImage = sctx.createImageData(dw, dh);
    }
    const data = this.sightImage.data;
    for (let i = 0; i < vis.length; i++) {
      const o = i * 4;
      data[o] = 255; data[o + 1] = 226; data[o + 2] = 176;
      data[o + 3] = vis[i] === 1 ? 255 : 0;
    }
    sctx.putImageData(this.sightImage, 0, 0);
  }

  /** A small arrow at the window's edge pointing at something outside it. */
  private edgePointer(
    ctx: CanvasRenderingContext2D, tx: number, ty: number, vw: number, vh: number, color: string, key: string | null, dpr: number,
  ): void {
    const cx = vw / 2;
    const cy = vh / 2;
    const dx = tx - cx;
    const dy = ty - cy;
    const m = 9 * dpr + (key ? 4 * dpr : 0);
    const sx = dx === 0 ? Infinity : (vw / 2 - m) / Math.abs(dx);
    const sy = dy === 0 ? Infinity : (vh / 2 - m) / Math.abs(dy);
    const s = Math.min(sx, sy);
    const px = cx + dx * s;
    const py = cy + dy * s;
    const len = Math.sqrt(dx * dx + dy * dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const a = 5 * dpr;
    ctx.beginPath();
    ctx.moveTo(px + ux * a * 1.3, py + uy * a * 1.3);
    ctx.lineTo(px - uy * a - ux * a * 0.4, py + ux * a - uy * a * 0.4);
    ctx.lineTo(px + uy * a - ux * a * 0.4, py - ux * a - uy * a * 0.4);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.strokeStyle = '#05060b';
    ctx.lineWidth = Math.max(1, dpr * 1.3);
    ctx.stroke();
    ctx.fill();
    if (key) drawBadge(ctx, key, px - ux * a * 1.9, py - uy * a * 1.9, 4.6 * dpr, false);
  }

  /** Forget what was drawn — the next draw repaints even if nothing changed. */
  invalidate(): void { this.lastSig = -1; }
}

/** Legend colours shared with the React side. */
export const MAP_COLORS = {
  door: '#c49a5c', lava: '#c9521f', water: '#2f6fb5', frontier: EMBER, danger: DANGER, dangerSafe: DANGER_SAFE,
  dashed: 'rgba(214,204,182,0.6)', category: (c: string) => (ROOM_CATEGORY_INFO as Record<string, { color: string } | undefined>)[c]?.color,
} as const;
