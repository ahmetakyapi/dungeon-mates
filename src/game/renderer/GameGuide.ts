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
//
// Fixed buffers, no allocation per frame (the distance field is rebuilt into
// the same typed arrays at most every couple of seconds).
// ==========================================

import type { GameState, MonsterState, PlayerState, TileType } from '../../../shared/types';
import { TILE_SIZE, CLASS_STATS, MONSTER_STATS } from '../../../shared/types';
import type { Camera } from './Camera';
import { TextKind, type WorldText } from './WorldText';

const T = TILE_SIZE;
const OBJ_NONE = 0;
const OBJ_STAIRS = 1;
const OBJ_BOSS = 2;
const OBJ_ROOM = 3;
const OBJ_COLOR = ['#ffffff', '#7fd8ff', '#ff8a6b', '#ffd28a'] as const;
/** Seconds without a fight before the chevron appears, and how long it stays strong. */
const CALM_DELAY = 1.1;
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
  private chevHas = false;
  private pathLeft = 0;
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

  /** Per frame, before drawing. `threat`: awake monsters near the hero. */
  update(state: GameState, localId: string, dt: number, threat: number): void {
    this.time += dt;
    const d = state.dungeon;
    const local = state.players[localId];
    const key = (d.currentFloor * 7919 + d.width * 31 + d.height) | 0;
    this.scanAge += dt;
    if (key !== this.scanKey || this.scanAge > 2.5) this.scan(state, key);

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
          this.chevAngle += diff * (1 - Math.exp(-dt * 8));
          this.chevHas = true;
        }
      } else if (cd < 0) {
        // Unreachable from here (standing in a doorway being sealed…): straight line.
        this.chevAngle = Math.atan2(this.objY + 0.5 - local.position.y, this.objX + 0.5 - local.position.x);
        this.chevHas = true;
        this.pathLeft = 99;
      }
    }
    const show = this.chevHas && this.calm > CALM_DELAY && this.pathLeft > 3;
    const want = show ? (this.calm < CALM_STRONG ? 0.95 : 0.55) : 0;
    this.chevAlpha += (want - this.chevAlpha) * (1 - Math.exp(-dt * 5));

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
      this.objKind = OBJ_STAIRS; this.objX = this.stairsX; this.objY = this.stairsY; return;
    }
    if (boss && !boss.cleared && restCleared) {
      this.objKind = OBJ_BOSS; this.objX = Math.floor(boss.centerX); this.objY = Math.floor(boss.centerY); return;
    }
    if (!local) { this.objKind = OBJ_NONE; return; }
    // Nearest room still to clear (by path when the field covers it, else straight).
    let best = -1, bestD = Infinity;
    for (let i = 0; i < rooms.length; i++) {
      const r = rooms[i];
      if (r.cleared || r.isStartRoom || r.isBossRoom) continue;
      const dx = r.centerX - local.position.x, dy = r.centerY - local.position.y;
      const dd = dx * dx + dy * dy;
      if (dd < bestD) { bestD = dd; best = i; }
    }
    if (best < 0) { this.objKind = OBJ_NONE; return; }
    this.objKind = OBJ_ROOM;
    this.objX = Math.floor(rooms[best].centerX);
    this.objY = Math.floor(rooms[best].centerY);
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
    // --- unexplored doorways ---
    const tiles = state.dungeon.tiles;
    for (let i = 0; i < this.doorN; i++) {
      const x = this.doorX[i], y = this.doorY[i];
      if (tiles[y]?.[x] !== 'door') continue;
      if (fog[y]?.[x] !== 2) continue;
      const wx = x * T, wy = y * T;
      if (!camera.isVisible(wx - 8, wy - 8, T + 16, T + 16)) continue;
      // A hidden walkable neighbour = ground nobody has seen yet.
      let hidden = false;
      if (y > 0 && fog[y - 1]?.[x] === 0 && walkable(tiles[y - 1][x])) hidden = true;
      else if (y < tiles.length - 1 && fog[y + 1]?.[x] === 0 && walkable(tiles[y + 1][x])) hidden = true;
      else if (fog[y]?.[x - 1] === 0 && walkable(tiles[y][x - 1])) hidden = true;
      else if (fog[y]?.[x + 1] === 0 && walkable(tiles[y][x + 1])) hidden = true;
      if (!hidden) continue;
      const sx = wx - camX + T / 2, sy = wy - camY + T / 2;
      const pulse = 0.5 + 0.5 * Math.sin(t * 3 + x * 0.7 + y * 0.3);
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

    // --- target beacon (stairs / boss gate only; a room centre needs none) ---
    if ((this.objKind === OBJ_STAIRS || this.objKind === OBJ_BOSS) && this.calm > CALM_DELAY) {
      const wx = this.objX * T + T / 2, wy = this.objY * T + T / 2;
      if (camera.isVisible(wx - 24, wy - 30, 48, 54)) {
        const sx = wx - camX, sy = wy - camY;
        const ph = (t * 0.8) % 1;
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.2;
        ctx.globalAlpha = (1 - ph) * 0.6;
        ctx.beginPath();
        ctx.ellipse(sx, sy + 2, 6 + ph * 12, (6 + ph * 12) * 0.55, 0, 0, Math.PI * 2);
        ctx.stroke();
        // Bobbing marker over it.
        const by = sy - 16 + Math.sin(t * 3) * 2;
        ctx.globalAlpha = 0.92;
        ctx.fillStyle = '#0b0807';
        ctx.beginPath(); ctx.moveTo(sx - 4.6, by - 3.2); ctx.lineTo(sx + 4.6, by - 3.2); ctx.lineTo(sx, by + 3.6); ctx.closePath(); ctx.fill();
        ctx.fillStyle = color;
        ctx.beginPath(); ctx.moveTo(sx - 3.4, by - 2.4); ctx.lineTo(sx + 3.4, by - 2.4); ctx.lineTo(sx, by + 2.4); ctx.closePath(); ctx.fill();
      }
    }

    ctx.globalAlpha = 1;
  }

  /**
   * The objective chevron, circling the local hero (over the entities, so a
   * teammate standing next to you never hides it). Path-following, see update().
   */
  renderChevron(ctx: CanvasRenderingContext2D, local: PlayerState | undefined, rx: number, ry: number, camX: number, camY: number): void {
    if (this.objKind === OBJ_NONE) return;
    const t = this.time;
    const color = OBJ_COLOR[this.objKind];
    // --- chevron at the hero's feet ---
    if (local && local.alive && this.chevAlpha > 0.02) {
      const fx = rx * T + T / 2 - camX;
      const fy = ry * T + T - 7 - camY;
      const a = this.chevAngle;
      const ca = Math.cos(a), sa = Math.sin(a);
      // Ellipse radius: the ground is seen at a slant.
      const breathe = Math.sin(t * 4) * 1.4;
      const cx = fx + ca * (24 + breathe), cy = fy + sa * (22 + breathe);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(1.25, 0.9);
      ctx.rotate(a);
      ctx.globalAlpha = this.chevAlpha * 0.55;
      ctx.fillStyle = '#05060b';
      ctx.beginPath();
      ctx.moveTo(5.6, 0); ctx.lineTo(-3.6, -5); ctx.lineTo(-1.4, 0); ctx.lineTo(-3.6, 5);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = this.chevAlpha;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(4.4, 0); ctx.lineTo(-2.8, -3.9); ctx.lineTo(-1, 0); ctx.lineTo(-2.8, 3.9);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.globalAlpha = 1;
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
    if (this.hintNow === HINT_MOVE) text.push(TextKind.Prompt, x, y, 4.2, 'Yürü', '#f3ead6', '#05060b', this.hintAlpha, 'WASD');
    else if (this.hintNow === HINT_ATTACK) text.push(TextKind.Prompt, x, y, 4.2, 'Saldır', '#ffb85c', '#05060b', this.hintAlpha, 'Boşluk');
    else text.push(TextKind.Prompt, x, y, 4.2, 'Takla at, o an hasar almazsın', '#67d6f0', '#05060b', this.hintAlpha, 'Q');
  }

  /** Debug / tests: what the chevron points at. */
  get objective(): { kind: number; x: number; y: number; alpha: number } {
    return { kind: this.objKind, x: this.objX, y: this.objY, alpha: this.chevAlpha };
  }
}
