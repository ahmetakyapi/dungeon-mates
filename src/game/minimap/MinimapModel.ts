import type { GameState, TileType } from '../../../shared/types';
import { CLASS_STATS, ROOM_CATEGORY_INFO, PING_INFO, floorTheme } from '../../../shared/types';
import {
  T_CHEST, T_DOOR, T_DOOR_LOCKED, T_DOOR_SEALED, T_FLOOR, T_LAVA, T_STAIRS, T_VOID, T_WALL, T_WATER,
  VISION_RADIUS, VISION_RADIUS_DARKNESS, revealFrom,
} from './sight';
import { drawBadge, iconColor, roomMark, shade } from './icons';
import { uiFont } from '../uiFont';
import { perfTier } from '../perfTier';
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
 *   - a static layer redrawn only when the model's version moves: an
 *     explorer's chart inked on dark parchment — rooms as rounded ink-outlined
 *     washes (tone per state), narrower inked corridors that open into the
 *     doorways, hatched rock around both, brass door ticks, wax seals,
 *   - a cached paper background (warm centre, grain) under fine chart lines,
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
/** [lean-hud] Low tier: the static layer takes newly seen ground at most this often. */
const LEAN_LAYER_MS = 400;

/** [hud-art] Warm ink-dark parchment under the map (was a cold near-black). */
const BG = '#17120d';
const DANGER = '#e5484d';
const DANGER_SAFE = '#fb923c';
const EMBER = '#ff9a4a';
const EMBER_HI = '#ffd9a0';
/** Chart inks and washes (an explorer's chart on dark parchment). */
const INK = '#0b0705';
const PARCH = '#6a5840';
const HERE = '#c2a571';
const EMBER_ROOM = '#a8452f';
/**
 * [map-cb] Colour-safe rooms are blue-violet: the orange safe tones fell onto the parchment's khaki
 * under deuteranopia (uncleared and current room read the same); orange marks stay orange on them.
 */
const EMBER_ROOM_SAFE = '#5b4ab4';
const BOSS = '#8e1d26';
const BOSS_SAFE = '#3e2a8c';
const DOOR = '#d9ad62';
const DOOR_LOCKED = '#f2c14e';
/**
 * [map-lava] Lava is a dark crust with a thin molten-gold vein: the old rust
 * (#8f3517) was the uncleared rooms' ember wash, and on lava floors the
 * pools and the rooms still to clear read as the same orange blocks.
 */
const LAVA = '#3e1810';
const LAVA_HI = '#f2a93b';
const WATER = '#285f9c';
const WATER_HI = '#4a8ccc';
/** Region code for corridor and doorway tiles (rooms use index + 1). */
const CORR = 1000;

const isSolid = (c: number): boolean => c === T_WALL || c === T_VOID;
/** A wall, or another door tile of the same doorway. */
const blocksPassage = (c: number): boolean => isSolid(c) || c === T_DOOR || c === T_DOOR_LOCKED || c === T_DOOR_SEALED;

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
   * version moved. `dpr` scales line widths and seals.
   *
   * The look is an explorer's chart inked on dark parchment: every region
   * (a room, the corridors, a lava pool) is drawn as a "tile skeleton" (each
   * tile's centre joined to its neighbours) stroked wide with round caps and
   * joins, so shapes come out as clean ink outlines with softened corners
   * instead of tile pixels. The 2×2 tile blocks fully inside a region are
   * filled as squares to close the skeleton's gaps.
   */
  renderLayer(ctx: CanvasRenderingContext2D, S: number, dpr: number, state: GameState, colorSafe: boolean): void {
    const { dw, dh, codes, seen, roomAt } = this;
    const theme = floorTheme(state.dungeon.currentFloor);
    const rooms = state.dungeon.rooms;
    const danger = colorSafe ? DANGER_SAFE : DANGER;
    const n = rooms.length < MAX_ROOMS ? rooms.length : MAX_ROOMS;
    ctx.clearRect(0, 0, dw * S, dh * S);

    // Region per seen walkable tile: room index + 1, CORR in corridors and doorways.
    if (this.region.length !== dw * dh) {
      this.region = new Int16Array(dw * dh);
      this.liquid = new Uint8Array(dw * dh);
    }
    const region = this.region;
    const liquid = this.liquid;
    region.fill(0);
    liquid.fill(0);
    for (let i = 0; i < region.length; i++) {
      if (seen[i] === 0) continue;
      const c = codes[i];
      if (isSolid(c)) continue;
      const r = roomAt[i];
      region[i] = r >= 0 && r < n ? r + 1 : CORR;
      if (c === T_LAVA) liquid[i] = 1;
      else if (c === T_WATER) liquid[i] = 2;
    }

    // Room tones: parchment, warmed by the floor's own stone. The room you
    // stand in is lit, a room still holding monsters is ember-red, the boss
    // room deep red, a room with something to offer leans to its own colour.
    const parch = mix(PARCH, theme.floor[2], 0.12);
    const tones = this.tones;
    for (let i = 0; i < n; i++) {
      const r = rooms[i];
      const mk = roomMark(r);
      const glimpsed = this.roomVisited[i] === 0;
      let tone: string;
      if (i === this.hereRoom) tone = HERE;
      else if (r.isBossRoom && !r.cleared) tone = colorSafe ? BOSS_SAFE : BOSS;
      else if (mk && mk.key !== 'start' && !mk.done) tone = mix(parch, iconColor(mk.key), 0.46);
      // [guide] Still to clear: a clear ember-red; cleared and walked: calm and dim.
      else if (!r.cleared && !r.isStartRoom) tone = colorSafe ? EMBER_ROOM_SAFE : EMBER_ROOM;
      else if (r.isStartRoom) tone = mix(parch, '#8fa3c0', 0.16);
      else tone = mix(parch, BG, 0.2);
      // Glimpsed, never walked into: the same tone, faded into the paper.
      tones[i] = glimpsed && i !== this.hereRoom ? mix(tone, BG, 0.42) : tone;
    }

    const w = S * 0.92;
    const ink = Math.max(1, 0.85 * dpr, S * 0.07);
    const cw = S * 0.62;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // 0 — hatching: short diagonal pen strokes in a band around every room
    // and passage, the old cartographer's way of drawing solid rock.
    const hatch = this.hatchPattern(ctx, dpr);
    if (hatch) {
      const band = Math.max(3 * dpr, S * 0.75);
      ctx.strokeStyle = hatch;
      ctx.lineWidth = w + band * 2;
      for (let k = 0; k < n; k++) {
        if (this.roomSeen[k] === 0) continue;
        ctx.beginPath();
        this.skeleton(ctx, rooms[k].x, rooms[k].y, rooms[k].x + rooms[k].width, rooms[k].y + rooms[k].height, k + 1, S);
        ctx.stroke();
      }
      ctx.beginPath();
      this.corridorSkeleton(ctx, S);
      ctx.lineWidth = cw + band * 2;
      ctx.stroke();
    }

    // 1 — room outlines in ink, with a soft shadow on the paper.
    ctx.shadowColor = 'rgba(0,0,0,0.65)';
    ctx.shadowBlur = 3 * dpr;
    ctx.shadowOffsetY = dpr;
    ctx.strokeStyle = INK;
    ctx.lineWidth = w + ink * 2;
    for (let k = 0; k < n; k++) {
      if (this.roomSeen[k] === 0) continue;
      ctx.beginPath();
      this.skeleton(ctx, rooms[k].x, rooms[k].y, rooms[k].x + rooms[k].width, rooms[k].y + rooms[k].height, k + 1, S);
      ctx.stroke();
    }

    // 2 — corridors: a narrower inked path that runs into each doorway, so
    // the room's outline opens where a passage meets it.
    const corridor = mix(parch, BG, 0.3);
    ctx.beginPath();
    this.corridorSkeleton(ctx, S);
    ctx.lineWidth = cw + ink * 2;
    ctx.stroke();
    ctx.shadowColor = 'rgba(0,0,0,0)';
    ctx.strokeStyle = mix(corridor, '#ffe9c0', 0.16);
    ctx.lineWidth = cw;
    ctx.stroke();
    ctx.strokeStyle = corridor;
    ctx.lineWidth = cw - Math.max(0.8, 0.75 * dpr) * 2;
    ctx.stroke();
    ctx.fillStyle = corridor;
    ctx.beginPath();
    this.corridorBlocks(ctx, S);
    ctx.fill();

    // 3 — room floors: a faint light edge inside the ink, then the tone as a
    // top-lit gradient.
    const hi = Math.max(0.8, 0.75 * dpr);
    for (let k = 0; k < n; k++) {
      if (this.roomSeen[k] === 0) continue;
      const r = rooms[k];
      const tone = tones[k];
      ctx.beginPath();
      this.skeleton(ctx, r.x, r.y, r.x + r.width, r.y + r.height, k + 1, S);
      ctx.strokeStyle = mix(tone, '#ffe9c0', 0.28);
      ctx.lineWidth = w;
      ctx.stroke();
      const g = ctx.createLinearGradient(0, r.y * S, 0, (r.y + r.height) * S);
      g.addColorStop(0, shade(tone, 0.06));
      g.addColorStop(1, shade(tone, -0.26));
      ctx.strokeStyle = g;
      ctx.lineWidth = w - hi * 2;
      ctx.stroke();
      ctx.fillStyle = g;
      ctx.beginPath();
      this.blocks(ctx, r.x, r.y, r.x + r.width, r.y + r.height, k + 1, S);
      ctx.fill();
    }

    // 4 — lava and water as pools with a brighter core.
    for (let kind = 1; kind <= 2; kind++) {
      if (kind === 1 ? !this.hasLava : !this.hasWater) continue;
      const base = kind === 1 ? LAVA : WATER;
      ctx.beginPath();
      this.liquidSkeleton(ctx, kind, S);
      ctx.strokeStyle = base;
      ctx.lineWidth = S * 0.9;
      ctx.stroke();
      ctx.strokeStyle = kind === 1 ? LAVA_HI : WATER_HI;
      ctx.lineWidth = S * 0.24;
      ctx.stroke();
      ctx.fillStyle = base;
      ctx.beginPath();
      this.liquidBlocks(ctx, kind, S);
      ctx.fill();
    }

    // 5 — paper grain over everything inked, so fills read as wash on paper.
    const grain = grainPattern(ctx);
    if (grain) {
      ctx.globalCompositeOperation = 'source-atop';
      ctx.fillStyle = grain;
      ctx.fillRect(0, 0, dw * S, dh * S);
      ctx.globalCompositeOperation = 'source-over';
    }

    // 6 — rooms glimpsed but not walked into: their full outline, dashed.
    const dash = Math.max(2, Math.round(S * 0.55));
    ctx.lineWidth = Math.max(1, dpr);
    ctx.setLineDash(this.dashFor(dash));
    ctx.lineCap = 'butt';
    ctx.strokeStyle = 'rgba(232,214,178,0.5)';
    for (let i = 0; i < n; i++) {
      if (this.roomSeen[i] === 0 || this.roomVisited[i] === 1) continue;
      const r = rooms[i];
      const o = S * 0.06;
      ctx.beginPath();
      roundRectPath(ctx, r.x * S + o, r.y * S + o, r.width * S - o * 2, r.height * S - o * 2, Math.min(S * 0.9, 6 * dpr));
      ctx.stroke();
    }
    ctx.setLineDash(NO_DASH);
    ctx.lineCap = 'round';

    // 7 — doors: a brass tick across the passage, ink under it.
    const bar = Math.max(1.4 * dpr, S * 0.3);
    for (let y = 0; y < dh; y++) {
      for (let x = 0; x < dw; x++) {
        const i = y * dw + x;
        const c = codes[i];
        if (seen[i] === 0 || (c !== T_DOOR && c !== T_DOOR_LOCKED && c !== T_DOOR_SEALED)) continue;
        // A doorway is several door tiles wide: the passage runs across the
        // line of door tiles, so the tick lies along it and the ticks join
        // into one brass bar.
        const up = y > 0 ? codes[i - dw] : T_WALL;
        const down = y < dh - 1 ? codes[i + dw] : T_WALL;
        const left = x > 0 ? codes[i - 1] : T_WALL;
        const right = x < dw - 1 ? codes[i + 1] : T_WALL;
        const sideways = blocksPassage(up) && blocksPassage(down) && !blocksPassage(left) && !blocksPassage(right);
        const upright = blocksPassage(left) && blocksPassage(right) && !blocksPassage(up) && !blocksPassage(down);
        // Passage runs up–down: the tick lies left–right.
        const vertical = upright || (!sideways && !isSolid(up) && !isSolid(down));
        const cx = x * S + S / 2;
        const cy = y * S + S / 2;
        const h = S * 0.5;
        ctx.beginPath();
        if (vertical) { ctx.moveTo(cx - h, cy); ctx.lineTo(cx + h, cy); } else { ctx.moveTo(cx, cy - h); ctx.lineTo(cx, cy + h); }
        ctx.strokeStyle = INK;
        ctx.lineWidth = bar + ink * 2;
        ctx.stroke();
        ctx.strokeStyle = c === T_DOOR ? DOOR : c === T_DOOR_LOCKED ? DOOR_LOCKED : danger;
        ctx.lineWidth = bar;
        ctx.stroke();
      }
    }
    ctx.restore();

    // 8 — seals: landmarks on their tile, room marks at the room centre.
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
        if ((p.kind === 'lore' || p.kind === 'memory') && seen[ty * dw + tx] === 0) continue;
        if (p.kind === 'crack' && (!p.revealed || p.status === 'done')) continue;
        if (p.kind !== 'lore' && p.kind !== 'wisp' && p.kind !== 'crack' && p.kind !== 'memory') continue;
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
        const big = mk.key === 'boss' && !mk.done;
        drawBadge(ctx, mk.key, cx, cy, big ? Math.round(badgeR * 1.18) : badgeR, mk.done,
          mk.key === 'boss' && colorSafe && !mk.done ? DANGER_SAFE : undefined);
      } else if (!r.cleared && !r.isStartRoom && i !== this.hereRoom) {
        // [guide] Claw-mark seal; the live count (when known) in a bubble on its shoulder.
        drawBadge(ctx, 'uncleared', cx, cy, badgeR, false, colorSafe ? DANGER_SAFE : undefined);
        if (this.roomAlive[i] > 0) this.countPill(ctx, this.roomAlive[i], cx + badgeR * 0.95, cy - badgeR * 0.95, Math.max(3, br * 0.62), danger, dpr);
      } else if (r.cleared && !r.isStartRoom && this.roomVisited[i] === 1 && i !== this.hereRoom) {
        drawBadge(ctx, 'cleared', cx, cy, Math.max(3, Math.round(br * 0.78)), false);
      }
    }
  }

  /** Diagonal pen hatching on a transparent tile; static layer only. */
  private hatchPattern(ctx: CanvasRenderingContext2D, dpr: number): CanvasPattern | null {
    if (typeof document === 'undefined') return null;
    const p = Math.max(4, Math.round(4.5 * dpr));
    const c = document.createElement('canvas');
    c.width = p; c.height = p;
    const g = c.getContext('2d');
    if (!g) return null;
    g.strokeStyle = 'rgba(214,176,112,0.3)';
    g.lineWidth = Math.max(1, 0.8 * dpr);
    g.beginPath();
    g.moveTo(-1, p + 1); g.lineTo(p + 1, -1);
    g.moveTo(-1, 1); g.lineTo(1, -1);
    g.moveTo(p - 1, p + 1); g.lineTo(p + 1, p - 1);
    g.stroke();
    return ctx.createPattern(c, 'repeat');
  }

  private region = new Int16Array(0);
  private liquid = new Uint8Array(0);
  private readonly tones: string[] = new Array(MAX_ROOMS).fill('');
  private readonly dashes = new Map<number, number[]>();
  private dashFor(len: number): number[] {
    let d = this.dashes.get(len);
    if (!d) { d = [len, len]; this.dashes.set(len, d); }
    return d;
  }

  /**
   * Add region `id`'s skeleton within [x0, x1) × [y0, y1) to the path: each
   * tile's centre joined to its right and lower neighbours in the region; a
   * tile with no neighbour at all becomes a dot.
   */
  private skeleton(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, id: number, S: number): void {
    const { dw, dh, region } = this;
    if (x0 < 0) x0 = 0;
    if (y0 < 0) y0 = 0;
    if (x1 > dw) x1 = dw;
    if (y1 > dh) y1 = dh;
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const i = y * dw + x;
        if (region[i] !== id) continue;
        const cx = x * S + S / 2;
        const cy = y * S + S / 2;
        const right = x + 1 < dw && region[i + 1] === id;
        const down = y + 1 < dh && region[i + dw] === id;
        if (right) { ctx.moveTo(cx, cy); ctx.lineTo(cx + S, cy); }
        if (down) { ctx.moveTo(cx, cy); ctx.lineTo(cx, cy + S); }
        // Stepped edges (octagons, caves): join diagonal neighbours across a
        // single step so a staircase of tiles reads as one slanted wall.
        if (y + 1 < dh) {
          if (x + 1 < dw && region[i + dw + 1] === id && right !== down) { ctx.moveTo(cx, cy); ctx.lineTo(cx + S, cy + S); }
          if (x > 0 && region[i + dw - 1] === id && (region[i - 1] === id) !== down) { ctx.moveTo(cx, cy); ctx.lineTo(cx - S, cy + S); }
        }
        if (!right && !down && !(x > 0 && region[i - 1] === id) && !(y > 0 && region[i - dw] === id)) {
          ctx.moveTo(cx, cy); ctx.lineTo(cx + 0.01, cy);
        }
      }
    }
  }

  /** The squares between four tile centres that are all in region `id`. */
  private blocks(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, id: number, S: number): void {
    const { dw, dh, region } = this;
    if (x0 < 0) x0 = 0;
    if (y0 < 0) y0 = 0;
    if (x1 > dw - 1) x1 = dw - 1;
    if (y1 > dh - 1) y1 = dh - 1;
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const i = y * dw + x;
        const a = region[i] === id, b = region[i + 1] === id, c = region[i + dw] === id, d = region[i + dw + 1] === id;
        const x0 = x * S + S / 2, y0 = y * S + S / 2;
        if (a && b && c && d) { ctx.rect(x0, y0, S, S); continue; }
        // Three of four: the triangle a diagonal join closes (see skeleton).
        if (!a && b && c && d) { ctx.moveTo(x0 + S, y0); ctx.lineTo(x0 + S, y0 + S); ctx.lineTo(x0, y0 + S); ctx.closePath(); }
        else if (a && !b && c && d) { ctx.moveTo(x0, y0); ctx.lineTo(x0 + S, y0 + S); ctx.lineTo(x0, y0 + S); ctx.closePath(); }
        else if (a && b && !c && d) { ctx.moveTo(x0, y0); ctx.lineTo(x0 + S, y0); ctx.lineTo(x0 + S, y0 + S); ctx.closePath(); }
        else if (a && b && c && !d) { ctx.moveTo(x0, y0); ctx.lineTo(x0 + S, y0); ctx.lineTo(x0, y0 + S); ctx.closePath(); }
      }
    }
  }

  /** Corridor skeleton, joined into the rooms it touches. */
  private corridorSkeleton(ctx: CanvasRenderingContext2D, S: number): void {
    const { dw, dh, region } = this;
    for (let y = 0; y < dh; y++) {
      for (let x = 0; x < dw; x++) {
        const i = y * dw + x;
        if (region[i] !== CORR) continue;
        const cx = x * S + S / 2;
        const cy = y * S + S / 2;
        let any = false;
        if (x + 1 < dw && region[i + 1] !== 0) { ctx.moveTo(cx, cy); ctx.lineTo(cx + S, cy); any = true; }
        if (y + 1 < dh && region[i + dw] !== 0) { ctx.moveTo(cx, cy); ctx.lineTo(cx, cy + S); any = true; }
        const l = x > 0 ? region[i - 1] : 0;
        const u = y > 0 ? region[i - dw] : 0;
        // Winding tunnels: join diagonal steps, as in skeleton().
        if (y + 1 < dh) {
          const r0 = x + 1 < dw && region[i + 1] !== 0;
          const d0 = region[i + dw] !== 0;
          if (x + 1 < dw && region[i + dw + 1] === CORR && r0 !== d0) { ctx.moveTo(cx, cy); ctx.lineTo(cx + S, cy + S); }
          if (x > 0 && region[i + dw - 1] === CORR && (l !== 0) !== d0) { ctx.moveTo(cx, cy); ctx.lineTo(cx - S, cy + S); }
        }
        if (l !== 0 && l !== CORR) { ctx.moveTo(cx, cy); ctx.lineTo(cx - S, cy); }
        if (u !== 0 && u !== CORR) { ctx.moveTo(cx, cy); ctx.lineTo(cx, cy - S); }
        if (!any && l === 0 && u === 0) { ctx.moveTo(cx, cy); ctx.lineTo(cx + 0.01, cy); }
      }
    }
  }

  /** Corridor blocks: walkable 2×2 squares with at least one corridor tile. */
  private corridorBlocks(ctx: CanvasRenderingContext2D, S: number): void {
    const { dw, dh, region } = this;
    for (let y = 0; y < dh - 1; y++) {
      for (let x = 0; x < dw - 1; x++) {
        const i = y * dw + x;
        const a = region[i], b = region[i + 1], c = region[i + dw], d = region[i + dw + 1];
        if (a !== CORR && b !== CORR && c !== CORR && d !== CORR) continue;
        const x0 = x * S + S / 2, y0 = y * S + S / 2;
        if (a !== 0 && b !== 0 && c !== 0 && d !== 0) { ctx.rect(x0, y0, S, S); continue; }
        // Three walkable corners: the triangle a diagonal join closes.
        if (a === 0 && b !== 0 && c !== 0 && d !== 0) { ctx.moveTo(x0 + S, y0); ctx.lineTo(x0 + S, y0 + S); ctx.lineTo(x0, y0 + S); ctx.closePath(); }
        else if (a !== 0 && b === 0 && c !== 0 && d !== 0) { ctx.moveTo(x0, y0); ctx.lineTo(x0 + S, y0 + S); ctx.lineTo(x0, y0 + S); ctx.closePath(); }
        else if (a !== 0 && b !== 0 && c === 0 && d !== 0) { ctx.moveTo(x0, y0); ctx.lineTo(x0 + S, y0); ctx.lineTo(x0 + S, y0 + S); ctx.closePath(); }
        else if (a !== 0 && b !== 0 && c !== 0 && d === 0) { ctx.moveTo(x0, y0); ctx.lineTo(x0 + S, y0); ctx.lineTo(x0, y0 + S); ctx.closePath(); }
      }
    }
  }

  private liquidSkeleton(ctx: CanvasRenderingContext2D, kind: number, S: number): void {
    const { dw, dh, liquid } = this;
    for (let y = 0; y < dh; y++) {
      for (let x = 0; x < dw; x++) {
        const i = y * dw + x;
        if (liquid[i] !== kind) continue;
        const cx = x * S + S / 2;
        const cy = y * S + S / 2;
        ctx.moveTo(cx, cy);
        if (x + 1 < dw && liquid[i + 1] === kind) ctx.lineTo(cx + S, cy); else ctx.lineTo(cx + 0.01, cy);
        if (y + 1 < dh && liquid[i + dw] === kind) { ctx.moveTo(cx, cy); ctx.lineTo(cx, cy + S); }
      }
    }
  }

  private liquidBlocks(ctx: CanvasRenderingContext2D, kind: number, S: number): void {
    const { dw, dh, liquid } = this;
    for (let y = 0; y < dh - 1; y++) {
      for (let x = 0; x < dw - 1; x++) {
        const i = y * dw + x;
        if (liquid[i] === kind && liquid[i + 1] === kind && liquid[i + dw] === kind && liquid[i + dw + 1] === kind) {
          ctx.rect(x * S + S / 2, y * S + S / 2, S, S);
        }
      }
    }
  }

  /** "3": how many are still alive in a room out of sight. Never where they stand. */
  private countPill(ctx: CanvasRenderingContext2D, count: number, cx: number, cy: number, r: number, danger: string, dpr: number): void {
    const label = COUNT_LABELS[count > 9 ? 10 : count];
    const h = Math.round(r * 2);
    const w = Math.round(label.length > 1 ? r * 2.9 : r * 2);
    const x0 = Math.round(cx - w / 2);
    const y0 = Math.round(cy - h / 2);
    ctx.beginPath();
    roundRectPath(ctx, x0, y0, w, h, h / 2);
    ctx.fillStyle = INK;
    ctx.fill();
    ctx.lineWidth = Math.max(1, dpr * 0.9);
    ctx.strokeStyle = danger;
    ctx.stroke();
    ctx.fillStyle = '#ffe2d6';
    ctx.font = `800 ${Math.round(r * 1.32)}px ${uiFont()}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, cx, cy + r * 0.08);
  }
}

/** A rounded rectangle on the current path (arcTo: no array, works everywhere). */
function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  if (r > w / 2) r = w / 2;
  if (r > h / 2) r = h / 2;
  if (r < 0) r = 0;
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Paper grain: a small tile of soft light and dark specks, made once. */
let grainTile: HTMLCanvasElement | null = null;
function grainPattern(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  if (typeof document === 'undefined') return null;
  if (!grainTile) {
    const N = 96;
    const c = document.createElement('canvas');
    c.width = N; c.height = N;
    const g = c.getContext('2d');
    if (!g) return null;
    const img = g.createImageData(N, N);
    let seed = 0x2f6e2b1;
    for (let i = 0; i < N * N; i++) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      const v = (seed >> 8) & 255;
      const o = i * 4;
      const light = v > 200;
      img.data[o] = light ? 255 : 20;
      img.data[o + 1] = light ? 236 : 12;
      img.data[o + 2] = light ? 200 : 6;
      img.data[o + 3] = light ? (v - 200) * 0.5 : v < 60 ? (60 - v) * 0.6 : 0;
    }
    g.putImageData(img, 0, 0);
    grainTile = c;
  }
  return ctx.createPattern(grainTile, 'repeat');
}

const NO_DASH: number[] = [];
const COUNT_LABELS: readonly string[] = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '9+'];

const FACING_DX: Record<string, number> = { left: -1, right: 1, up: 0, down: 0 };
const FACING_DY: Record<string, number> = { left: 0, right: 0, up: -1, down: 1 };

/** How fast the corner window glides after the player (share of the gap per tick). */
const FOLLOW = 0.32;

/** [map-fit] Padding (tiles) around the seen area and the narrowest window, as a share of the floor. */
const FULL_PAD = 5;
const FULL_MIN_SPAN = 0.45;
const FULL_MIN_TILES = 26;

/** The full map's tile range on one axis: the seen range, padded and widened, inside the floor. */
function fitSpan(seenLo: number, seenHi: number, floorLo: number, floorHi: number, any: boolean): [number, number] {
  if (!any) return [floorLo, floorHi];
  let lo = Math.max(floorLo, seenLo - FULL_PAD);
  let hi = Math.min(floorHi, seenHi + FULL_PAD);
  const want = Math.min(floorHi - floorLo, Math.max(FULL_MIN_TILES, Math.round((floorHi - floorLo) * FULL_MIN_SPAN)));
  let grow = want - (hi - lo);
  if (grow > 0) {
    lo -= Math.ceil(grow / 2);
    hi += Math.floor(grow / 2);
    if (lo < floorLo) { hi += floorLo - lo; lo = floorLo; }
    if (hi > floorHi) { lo -= hi - floorHi; hi = floorHi; }
    if (lo < floorLo) lo = floorLo;
  }
  return [lo, hi];
}

/** Widen [lo, hi] toward `tiles` wide, centred, inside the floor. */
function widenSpan(lo: number, hi: number, tiles: number, floorLo: number, floorHi: number): [number, number] {
  const grow = Math.min(tiles, floorHi - floorLo + 1) - (hi - lo + 1);
  if (grow <= 0) return [lo, hi];
  lo -= Math.ceil(grow / 2);
  hi += Math.floor(grow / 2);
  if (lo < floorLo) { hi += floorLo - lo; lo = floorLo; }
  if (hi > floorHi) { lo -= hi - floorHi; hi = floorHi; }
  return [Math.max(floorLo, lo), Math.min(floorHi, hi)];
}

export class MinimapView {
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly layer: HTMLCanvasElement;
  private readonly lctx: CanvasRenderingContext2D | null;
  private readonly sight: HTMLCanvasElement;
  private readonly sctx: CanvasRenderingContext2D | null;
  private sightImage: ImageData | null = null;
  private sightVersion = -1;
  private layerVersion = -1;
  private layerAt = 0;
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
      // [map-fit] Frame what the team has seen (padded, never narrower than
      // FULL_MIN_SPAN of the floor), inside the floor's extent: on the big floors
      // the whole extent left a few seen rooms tiny in a corner of the window.
      const [x0, x1] = fitSpan(model.minX, model.maxX, model.fMinX - 1, model.fMaxX + 1, model.maxX > 0);
      const [y0, y1] = fitSpan(model.minY, model.maxY, model.fMinY - 1, model.fMaxY + 1, model.maxY > 0);
      let css = Math.floor(Math.min(this.availW / (x1 - x0 + 1), this.availH / (y1 - y0 + 1)) * 2) / 2;
      if (css > 18) css = 18;
      if (css < 3) css = 3;
      // Fill the window's other axis with more of the floor, not empty frame.
      const [ax0, ax1] = widenSpan(x0, x1, Math.floor(this.availW / css), model.fMinX - 1, model.fMaxX + 1);
      const [ay0, ay1] = widenSpan(y0, y1, Math.floor(this.availH / css), model.fMinY - 1, model.fMaxY + 1);
      fx0 = ax0;
      fy0 = ay0;
      const bw = ax1 - ax0 + 1;
      const bh = ay1 - ay0 + 1;
      S = Math.max(3, Math.floor(css * dpr));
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
      // [lean-hud] Low tier: newly seen ground joins the static layer at most every LEAN_LAYER_MS
      // (the team exploring bumped the version several times a second, each a full layer render).
      const now = performance.now();
      const onlySeen = this.layerVersion >= 0 && this.layerScale === S && this.layerSafe === colorSafe && this.layer.width === lw && this.layer.height === lh;
      if (onlySeen && perfTier.low && now - this.layerAt < LEAN_LAYER_MS) {
        this.lastSig = -1; // try again on the next pass
      } else {
        if (this.layer.width !== lw || this.layer.height !== lh) { this.layer.width = lw; this.layer.height = lh; }
        model.renderLayer(lctx, S, dpr, state, colorSafe);
        this.layerStamp++;
        this.layerVersion = model.version;
        this.layerScale = S;
        this.layerSafe = colorSafe;
        this.layerAt = now;
      }
    }
    this.updateSight(model);

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // [lean-hud] (10 Ara 2026) Paper, chart lines and the static layer go into a
    // window-sized base that is recomposed only when one of them or the origin moves. In a fight the
    // monsters' dots change every pass while the ground does not: one small copy instead of paper, chart
    // lines and a full-floor layer copy per pass (~3 ms a pass on a phone-class CPU in the bench).
    this.composeBase(vw, vh, S, dpr, originX, originY, lw, lh);
    if (this.base) ctx.drawImage(this.base, 0, 0);
    else { ctx.fillStyle = BG; ctx.fillRect(0, 0, vw, vh); }

    // What the party sees right now: a soft warm wash over the layer (only its part inside the window).
    const sx = Math.max(0, -originX), sy = Math.max(0, -originY);
    const sw = Math.min(lw, vw - originX) - sx, sh = Math.min(lh, vh - originY) - sy;
    if (this.sctx && sw > 0 && sh > 0) {
      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.globalAlpha = 0.16;
      ctx.drawImage(this.sight, sx / S, sy / S, sw / S, sh / S, originX + sx, originY + sy, sw, sh);
      ctx.restore();
    }

    // The ember you carry: a warm light pooled around the local hero.
    if (me && me.alive) {
      const R = Math.round(Math.max(18 * dpr, S * 6.5));
      const light = this.emberLight(R);
      if (light) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = pulse ? 0.5 : 0.44;
        ctx.drawImage(light, Math.round(originX + me.position.x * S - R), Math.round(originY + me.position.y * S - R));
        ctx.restore();
      }
    }

    const dw = model.dw;
    // Frontier: passages nobody has walked yet, as glowing embers.
    if (model.frontierCount > 0) {
      const rr = Math.max(1.4 * dpr, S * 0.26);
      const glow = this.emberDot(Math.round(rr * 3.2));
      const gh = glow ? glow.width / 2 : 0;
      ctx.fillStyle = pulse ? EMBER_HI : EMBER;
      ctx.globalAlpha = pulse ? 1 : 0.8;
      for (let f = 0; f < model.frontierCount; f++) {
        const i = model.frontier[f];
        const cx = originX + (i % dw) * S + S / 2;
        const cy = originY + Math.floor(i / dw) * S + S / 2;
        if (cx < -S || cy < -S || cx > vw + S || cy > vh + S) continue;
        if (glow) ctx.drawImage(glow, Math.round(cx - gh), Math.round(cy - gh));
        ctx.beginPath();
        ctx.arc(cx, cy, pulse ? rr : rr * 0.8, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    // [guide] Rooms still to clear: pulsing ember corner brackets around the
    // room (not the one you stand in), like a target on the chart.
    if (model.hasUncleared) {
      const rooms = state.dungeon.rooms;
      const e = Math.max(1.5 * dpr, S * 0.25);
      ctx.beginPath();
      let any = false;
      for (let i = 0; i < rooms.length && i < MAX_ROOMS; i++) {
        const r = rooms[i];
        if (r.cleared || r.isStartRoom || model.roomSeen[i] === 0 || i === model.hereRoom) continue;
        const x0 = originX + r.x * S - e, y0 = originY + r.y * S - e;
        const x1 = originX + (r.x + r.width) * S + e, y1 = originY + (r.y + r.height) * S + e;
        if (x0 > vw || y0 > vh || x1 < 0 || y1 < 0) continue;
        const arm = Math.max(3 * dpr, Math.min(x1 - x0, y1 - y0) * 0.24);
        ctx.moveTo(x0, y0 + arm); ctx.lineTo(x0, y0); ctx.lineTo(x0 + arm, y0);
        ctx.moveTo(x1 - arm, y0); ctx.lineTo(x1, y0); ctx.lineTo(x1, y0 + arm);
        ctx.moveTo(x1, y1 - arm); ctx.lineTo(x1, y1); ctx.lineTo(x1 - arm, y1);
        ctx.moveTo(x0 + arm, y1); ctx.lineTo(x0, y1); ctx.lineTo(x0, y1 - arm);
        any = true;
      }
      if (any) {
        const lw0 = Math.max(1, dpr * (pulse ? 1.9 : 1.5));
        ctx.strokeStyle = INK;
        ctx.lineWidth = lw0 + 2 * dpr;
        ctx.globalAlpha = 0.8;
        ctx.stroke();
        ctx.strokeStyle = colorSafe ? DANGER_SAFE : pulse ? '#ffab7a' : '#ff7a5c';
        ctx.lineWidth = lw0;
        ctx.globalAlpha = pulse ? 1 : 0.8;
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }

    // [guide] The route the in-world chevron follows: a dotted inked trail
    // over ground already seen, broken where the ground is still unknown.
    if (guideOn && guideState.kind !== GUIDE_NONE && guideState.routeN > 1) {
      const color = guideState.kind === GUIDE_STAIRS ? iconColor('stairs') : guideState.kind === GUIDE_BOSS ? iconColor('boss') : iconColor('uncleared');
      const dot = Math.max(1.6 * dpr, S * 0.3);
      ctx.beginPath();
      let pen = false;
      for (let k = 1; k < guideState.routeN; k++) {
        const tx = guideState.routeX[k], ty = guideState.routeY[k];
        if (tx < 0 || ty < 0 || tx >= dw || ty >= model.dh || model.seen[ty * dw + tx] === 0) { pen = false; continue; }
        const cx = originX + tx * S + S / 2, cy = originY + ty * S + S / 2;
        if (pen) ctx.lineTo(cx, cy); else { ctx.moveTo(cx, cy); pen = true; }
      }
      ctx.setLineDash(this.routeDash(dot));
      ctx.strokeStyle = INK;
      ctx.lineWidth = dot + 2 * dpr;
      ctx.globalAlpha = 0.85;
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = color;
      ctx.lineWidth = dot;
      ctx.stroke();
      ctx.setLineDash(NO_DASH);
    }

    // Monsters, only where the party can see them: small red ink drops.
    const mr = Math.max(1.5, 1.7 * dpr * (this.mode === 'full' ? 1.25 : 1));
    for (const id in state.monsters) {
      const m = state.monsters[id];
      if (!m.alive) continue;
      const tx = Math.floor(m.position.x);
      const ty = Math.floor(m.position.y);
      if (tx < 0 || ty < 0 || tx >= dw || ty >= model.dh || model.vis[ty * dw + tx] === 0) continue;
      const cx = originX + m.position.x * S;
      const cy = originY + m.position.y * S;
      const big = m.isElite || m.type.startsWith('boss_');
      const rad = big ? mr * 1.7 : mr;
      ctx.beginPath();
      ctx.arc(cx, cy, rad + dpr, 0, Math.PI * 2);
      ctx.fillStyle = INK;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.fillStyle = colorSafe ? '#ffb070' : big ? '#ff5d5d' : '#ff8a80';
      ctx.fill();
      if (big) {
        ctx.beginPath();
        ctx.arc(cx - rad * 0.3, cy - rad * 0.35, rad * 0.35, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,236,220,0.6)';
        ctx.fill();
      }
    }

    // Party: class-coloured pins with a white rim and a soft glow; downed
    // ones grey with a red cross.
    const pr = (this.mode === 'full' ? 4 : 3.2) * dpr;
    const ring = Math.max(1, 1.3 * dpr);
    for (const id in state.players) {
      if (id === localId) continue;
      const p = state.players[id];
      const cx = originX + p.position.x * S;
      const cy = originY + p.position.y * S;
      const color = p.alive ? (CLASS_STATS[p.class]?.color ?? '#9fe0ff') : '#8f8878';
      if (this.mode === 'corner' && (cx < 0 || cy < 0 || cx > vw || cy > vh)) {
        this.edgePointer(ctx, cx, cy, vw, vh, color, null, dpr);
        continue;
      }
      this.pin(ctx, cx, cy, pr, ring, color, p.alive, dpr);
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
        const glow = this.glowFor(color, pz * 1.2);
        if (glow) ctx.drawImage(glow, Math.round(cx - glow.width / 2), Math.round(cy - glow.height / 2));
        this.diamond(ctx, cx, cy, pz + ring * 2.2, INK);
        this.diamond(ctx, cx, cy, pz + ring, '#ffffff');
        this.diamond(ctx, cx, cy, pz, color);
      }
    }

    // Where to go next, when it is off the corner window. [guide] The guide's own
    // objective (the room to clear, the boss gate, the stairs once every room is
    // done); with the guide off, the stairs (only once they open) or a glimpsed boss room.
    if (this.mode === 'corner') {
      let gx = -1;
      let gy = -1;
      let key: string | null = null;
      const rooms = state.dungeon.rooms;
      if (guideOn && guideState.kind !== GUIDE_NONE) {
        gx = guideState.x + 0.5; gy = guideState.y + 0.5;
        key = guideState.kind === GUIDE_STAIRS ? 'stairs' : guideState.kind === GUIDE_BOSS ? 'boss' : guideState.kind === GUIDE_ROOM ? 'uncleared' : null;
      } else if (model.stairsAt >= 0 && !model.hasUncleared && allCleared(rooms)) {
        gx = (model.stairsAt % dw) + 0.5; gy = Math.floor(model.stairsAt / dw) + 0.5; key = 'stairs';
      } else {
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

    // You: a larger pin ringed in white, with a lit cone and an arrow for your facing.
    if (me) {
      const cx = originX + me.position.x * S;
      const cy = originY + me.position.y * S;
      const r = pr * 1.25;
      const fx = FACING_DX[me.facing] ?? 0;
      const fy = FACING_DY[me.facing] ?? 1;
      if (me.alive) {
        const R = r * 4.2;
        const cone = this.coneGradient(ctx, R);
        const a = Math.atan2(fy, fx);
        ctx.save();
        ctx.translate(cx, cy);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, R, a - 0.62, a + 0.62);
        ctx.closePath();
        ctx.fillStyle = cone;
        ctx.fill();
        ctx.restore();
      }
      // Facing arrow, sitting on the rim.
      const tip = r + 5.5 * dpr;
      const base = r * 0.55;
      const side = r * 0.9;
      ctx.beginPath();
      ctx.moveTo(cx + fx * tip, cy + fy * tip);
      ctx.lineTo(cx + fx * base - fy * side, cy + fy * base + fx * side);
      ctx.lineTo(cx + fx * base + fy * side, cy + fy * base - fx * side);
      ctx.closePath();
      ctx.strokeStyle = INK;
      ctx.lineWidth = Math.max(1.5, dpr * 2);
      ctx.stroke();
      ctx.fillStyle = '#fff6e4';
      ctx.fill();
      const color = me.alive ? (CLASS_STATS[me.class]?.color ?? '#ffb85c') : '#8f8878';
      this.pin(ctx, cx, cy, r, ring * 1.25, color, me.alive, dpr);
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

  /** A party pin: soft glow, ink rim, white rim, colour disc with a glint. */
  private pin(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, ring: number, color: string, alive: boolean, dpr: number): void {
    if (alive) {
      const glow = this.glowFor(color, r);
      if (glow) ctx.drawImage(glow, Math.round(cx - glow.width / 2), Math.round(cy - glow.height / 2));
    }
    ctx.beginPath();
    ctx.arc(cx, cy, r + ring * 2.1, 0, Math.PI * 2);
    ctx.fillStyle = INK;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, cy, r + ring, 0, Math.PI * 2);
    ctx.fillStyle = alive ? '#ffffff' : '#bdb6a6';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    if (alive) {
      ctx.beginPath();
      ctx.arc(cx - r * 0.32, cy - r * 0.36, r * 0.34, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.fill();
    } else {
      ctx.strokeStyle = DANGER;
      ctx.lineWidth = Math.max(1.5, dpr * 1.4);
      const k = r * 0.6;
      ctx.beginPath();
      ctx.moveTo(cx - k, cy - k); ctx.lineTo(cx + k, cy + k);
      ctx.moveTo(cx + k, cy - k); ctx.lineTo(cx - k, cy + k);
      ctx.stroke();
    }
  }

  private diamond(ctx: CanvasRenderingContext2D, cx: number, cy: number, s: number, color: string): void {
    ctx.beginPath();
    ctx.moveTo(cx, cy - s); ctx.lineTo(cx + s, cy); ctx.lineTo(cx, cy + s); ctx.lineTo(cx - s, cy);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }

  /** Paper: dark parchment, a warm centre, grain. Made once per canvas size. */
  private paper: HTMLCanvasElement | null = null;
  private paperKey = -1;
  private paperFor(vw: number, vh: number, dpr: number): HTMLCanvasElement | null {
    const key = vw * 65536 + vh;
    if (this.paperKey === key && this.paper) return this.paper;
    this.paperKey = key;
    const c = this.paper ?? document.createElement('canvas');
    c.width = vw; c.height = vh;
    const g = c.getContext('2d');
    if (!g) { this.paper = null; return null; }
    g.fillStyle = BG;
    g.fillRect(0, 0, vw, vh);
    const rad = g.createRadialGradient(vw * 0.45, vh * 0.4, 0, vw * 0.5, vh * 0.5, Math.max(vw, vh) * 0.75);
    rad.addColorStop(0, 'rgba(92,64,34,0.42)');
    rad.addColorStop(0.6, 'rgba(60,40,22,0.16)');
    rad.addColorStop(1, 'rgba(0,0,0,0.25)');
    g.fillStyle = rad;
    g.fillRect(0, 0, vw, vh);
    const grain = grainPattern(g);
    if (grain) { g.globalAlpha = 0.8; g.fillStyle = grain; g.fillRect(0, 0, vw, vh); g.globalAlpha = 1; }
    // A few faint stains, as on an old chart.
    let seed = 0x51ed;
    for (let k = 0; k < 5; k++) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      const x = (seed % 1000) / 1000 * vw;
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      const y = (seed % 1000) / 1000 * vh;
      const r = (24 + (seed % 40)) * dpr;
      const st = g.createRadialGradient(x, y, r * 0.2, x, y, r);
      st.addColorStop(0, 'rgba(0,0,0,0)');
      st.addColorStop(0.8, 'rgba(8,4,2,0.10)');
      st.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = st;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    this.paper = c;
    return c;
  }

  private gridS = 0;
  private gridStep = 1;
  private grid: CanvasPattern | null = null;
  private gridPattern(ctx: CanvasRenderingContext2D, S: number, dpr: number): CanvasPattern | null {
    if (this.gridS === S) return this.grid;
    this.gridS = S;
    // Fine chart lines every few tiles, so the paper never turns into a mesh.
    const step = S * (S < 6 * dpr ? 4 : 2);
    this.gridStep = step;
    const c = document.createElement('canvas');
    c.width = step; c.height = step;
    const g = c.getContext('2d');
    if (!g) { this.grid = null; return null; }
    const d = Math.max(1, Math.round(dpr * 0.6));
    g.fillStyle = 'rgba(232,200,140,0.055)';
    g.fillRect(0, 0, step, d);
    g.fillRect(0, d, d, step - d);
    g.fillStyle = 'rgba(232,200,140,0.16)';
    g.fillRect(0, 0, d + 1, d + 1);
    this.grid = ctx.createPattern(c, 'repeat');
    return this.grid;
  }

  /** Warm light around the hero, baked once per radius. */
  private light: HTMLCanvasElement | null = null;
  private lightR = -1;
  private emberLight(R: number): HTMLCanvasElement | null {
    if (this.lightR === R) return this.light;
    this.lightR = R;
    const c = this.light ?? document.createElement('canvas');
    c.width = R * 2; c.height = R * 2;
    const g = c.getContext('2d');
    if (!g) { this.light = null; return null; }
    g.clearRect(0, 0, R * 2, R * 2);
    const rad = g.createRadialGradient(R, R, 0, R, R, R);
    rad.addColorStop(0, 'rgba(255,170,90,0.42)');
    rad.addColorStop(0.45, 'rgba(255,130,60,0.16)');
    rad.addColorStop(1, 'rgba(255,110,40,0)');
    g.fillStyle = rad;
    g.fillRect(0, 0, R * 2, R * 2);
    this.light = c;
    return c;
  }

  /** The glow behind one frontier ember, baked once per size. */
  private ember: HTMLCanvasElement | null = null;
  private emberR = -1;
  private emberDot(R: number): HTMLCanvasElement | null {
    if (R < 2) return null;
    if (this.emberR === R) return this.ember;
    this.emberR = R;
    const c = this.ember ?? document.createElement('canvas');
    c.width = R * 2; c.height = R * 2;
    const g = c.getContext('2d');
    if (!g) { this.ember = null; return null; }
    g.clearRect(0, 0, R * 2, R * 2);
    const rad = g.createRadialGradient(R, R, 0, R, R, R);
    rad.addColorStop(0, 'rgba(255,190,110,0.75)');
    rad.addColorStop(0.4, 'rgba(255,130,50,0.3)');
    rad.addColorStop(1, 'rgba(255,100,30,0)');
    g.fillStyle = rad;
    g.fillRect(0, 0, R * 2, R * 2);
    this.ember = c;
    return c;
  }

  /** Soft glow sprites per colour (party pins, pings), rebaked when the size changes. */
  private glows = new Map<string, HTMLCanvasElement>();
  private glowsR = new Map<string, number>();
  private glowFor(color: string, r: number): HTMLCanvasElement | null {
    const R = Math.round(r * 2.6);
    if (R < 2) return null;
    const have = this.glows.get(color);
    if (have && this.glowsR.get(color) === R) return have;
    const c = have ?? document.createElement('canvas');
    c.width = R * 2; c.height = R * 2;
    const g = c.getContext('2d');
    if (!g) return null;
    g.clearRect(0, 0, R * 2, R * 2);
    const rad = g.createRadialGradient(R, R, r * 0.6, R, R, R);
    rad.addColorStop(0, `${color.slice(0, 7)}aa`);
    rad.addColorStop(1, `${color.slice(0, 7)}00`);
    g.fillStyle = rad;
    g.fillRect(0, 0, R * 2, R * 2);
    this.glows.set(color, c);
    this.glowsR.set(color, R);
    return c;
  }

  /** The hero's lit facing cone, centred on the origin (drawn translated). */
  private cone: CanvasGradient | null = null;
  private coneR = -1;
  private coneGradient(ctx: CanvasRenderingContext2D, R: number): CanvasGradient {
    if (this.cone && this.coneR === R) return this.cone;
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, R);
    g.addColorStop(0, 'rgba(255,236,200,0.5)');
    g.addColorStop(1, 'rgba(255,236,200,0)');
    this.cone = g;
    this.coneR = R;
    return g;
  }

  private dashR = -1;
  private dash: number[] = [0.01, 1];
  /** Round dots for the route: a near-zero dash with round caps. */
  private routeDash(dot: number): number[] {
    if (this.dashR !== dot) { this.dashR = dot; this.dash = [0.01, dot * 1.9]; }
    return this.dash;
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
  /** [lean-hud] Window-sized ground: paper, chart lines and the floor layer (see draw). */
  private base: HTMLCanvasElement | null = null;
  private bctx: CanvasRenderingContext2D | null = null;
  private layerStamp = 0;
  private baseOX = Number.NaN;
  private baseOY = 0;
  private baseS = 0;
  private baseStamp = -1;
  private composeBase(vw: number, vh: number, S: number, dpr: number, originX: number, originY: number, lw: number, lh: number): void {
    if (!this.base) {
      this.base = document.createElement('canvas');
      this.bctx = this.base.getContext('2d');
    }
    const b = this.bctx;
    if (!b) return;
    if (this.base.width !== vw || this.base.height !== vh) { this.base.width = vw; this.base.height = vh; this.baseStamp = -1; }
    if (this.baseOX === originX && this.baseOY === originY && this.baseS === S && this.baseStamp === this.layerStamp) return;
    this.baseOX = originX; this.baseOY = originY; this.baseS = S; this.baseStamp = this.layerStamp;
    b.setTransform(1, 0, 0, 1, 0, 0);
    b.globalAlpha = 1;
    // Dark parchment with a warm centre and grain, then fine chart lines on
    // the tile grid that travel with the map.
    const paper = this.paperFor(vw, vh, dpr);
    if (paper) b.drawImage(paper, 0, 0);
    else { b.fillStyle = BG; b.fillRect(0, 0, vw, vh); }
    const grid = this.gridPattern(b, S, dpr);
    if (grid) {
      const period = this.gridStep;
      b.save();
      b.translate(((originX % period) + period) % period - period, ((originY % period) + period) % period - period);
      b.fillStyle = grid;
      b.fillRect(0, 0, vw + period * 2, vh + period * 2);
      b.restore();
    }
    // Only the part of the floor layer inside the window.
    const sx = Math.max(0, -originX), sy = Math.max(0, -originY);
    const sw = Math.min(lw, vw - originX) - sx, sh = Math.min(lh, vh - originY) - sy;
    if (sw > 0 && sh > 0) b.drawImage(this.layer, sx, sy, sw, sh, originX + sx, originY + sy, sw, sh);

  }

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

  /** A brass arrow at the window's edge pointing at something outside it. */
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
    ctx.moveTo(px + ux * a * 1.4, py + uy * a * 1.4);
    ctx.lineTo(px - uy * a - ux * a * 0.5, py + ux * a - uy * a * 0.5);
    ctx.lineTo(px - ux * a * 0.1, py - uy * a * 0.1);
    ctx.lineTo(px + uy * a - ux * a * 0.5, py - ux * a - uy * a * 0.5);
    ctx.closePath();
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(1.5, dpr * 2.2);
    ctx.stroke();
    ctx.strokeStyle = DOOR_LOCKED;
    ctx.lineWidth = Math.max(1, dpr * 0.9);
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.fill();
    if (key) drawBadge(ctx, key, px - ux * a * 2, py - uy * a * 2, 4.6 * dpr, false);
  }

  /** Forget what was drawn — the next draw repaints even if nothing changed. */
  invalidate(): void { this.lastSig = -1; }
}

/** Every room cleared (the start room counts as cleared). No closure: runs in the draw pass. */
function allCleared(rooms: GameState['dungeon']['rooms']): boolean {
  for (let i = 0; i < rooms.length; i++) if (!rooms[i].cleared && !rooms[i].isStartRoom) return false;
  return true;
}

/** Legend colours shared with the React side. */
export const MAP_COLORS = {
  door: DOOR, lava: LAVA, water: WATER, frontier: EMBER, danger: DANGER, dangerSafe: DANGER_SAFE,
  dashed: 'rgba(232,214,178,0.6)', here: HERE, parchment: PARCH, ink: INK,
  category: (c: string) => (ROOM_CATEGORY_INFO as Record<string, { color: string } | undefined>)[c]?.color,
} as const;
