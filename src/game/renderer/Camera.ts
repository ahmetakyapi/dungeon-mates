// ==========================================
// Dungeon Mates — Camera
//
// The renderer scales the world around the centre of the logical frame
// (translate(W/2) · scale(z) · translate(-W/2)), so the camera works in terms
// of the WORLD POINT AT THE CENTRE of the screen and exposes `scrollX/Y` as
// `centre - W/2`. (The old camera computed its target as if the zoom were
// anchored at the top-left, so any zoom other than 1 — the phone's 1.15, the
// boss 0.85 — put the hero off-centre and clamped against the wrong edges.)
//
// Each frame the renderer tells it what matters, then calls update(dt):
//   follow(pos)            the local hero (tiles)
//   setAim(angle)          manual aim: the view leans a little that way
//   clearFrame/addFrame…   living teammates close enough to keep in shot
//   setArena(rect, boss)   boss fight: the boss is framed with the party
//   setRoom(rect)          the room the hero stands in (soft centring when it fits)
//   setThreat(n)           awake monsters nearby: a slight pull-back in big fights
//
// What it does with that:
//   - velocity lookahead (from the hero's own motion) + aim bias;
//   - a small dead-zone, so idle wobble and single steps don't move the view;
//   - critically damped follow (frame-rate independent exponential easing),
//     slower briefly after entering a room (an ease, not a snap);
//   - dynamic zoom: device base × context (explore / fight / boss) × the
//     player's pinch zoom × short `beat()` pulses, always within limits;
//     teammates beyond what fits get an edge arrow instead (GameGuide);
//   - shake with a budget (many hits in a row don't stack into a blur) and
//     no shake, punch or zoom pulse at all under reduced motion.
//
// Hook for other systems: `camera.beat(kind)` — see CameraBeat.
// Allocation-free per frame.
// ==========================================

import type { Vec2, Direction } from '../../../shared/types';
import { TILE_SIZE, DUNGEON_WIDTH, DUNGEON_HEIGHT } from '../../../shared/types';

/** Short framing moments another system can ask for. */
export type CameraBeat =
  /** Boss changed phase: a gentle push-in and a thump. */
  | 'phase'
  /** A heavy slam landed near the party. */
  | 'slam'
  /** Something big appeared (boss intro, champion woke): slow push-in. */
  | 'reveal'
  /** Fight won / boss fell: a slow, satisfied push-in. */
  | 'victory'
  /** A wave / ambush started: a brief pull-back to show the room. */
  | 'wide';

const T = TILE_SIZE;
/** Position easing rate (1/s): ~95% of the way in 0.43 s. */
const FOLLOW_RATE = 7;
/** Right after a room change the view settles more slowly onto the new framing. */
const ENTRY_RATE = 3.2;
const ENTRY_TIME = 0.7;
const ZOOM_RATE = 2.4;
/** Dead-zone half extents (world px). */
const DEAD_X = 6;
const DEAD_Y = 5;
/** Lookahead: seconds of the hero's velocity, capped. */
const LOOK_SECONDS = 0.32;
const LOOK_MAX = 2.4 * T;
const LOOK_RATE = 3.5;
const AIM_BIAS = 1.1 * T;
/** Teammates within this (world px) are framed at the normal zoom floor. */
export const FRAME_RANGE = 15 * T;
/**
 * Teammates up to this far are still framed: the view pulls back further (down
 * to PARTY_ZOOM_FLOOR) to keep a spread-out party together. Beyond it they get
 * an edge arrow (GameGuide) and the view stays on the local hero.
 */
export const FRAME_RANGE_WIDE = 30 * T;
/** Hard zoom limits (context and pinch included; beats ride on top briefly). */
const ZOOM_MIN = 0.8;
/**
 * Spread-party floor, as a share of the device's resting zoom (and never below
 * PARTY_ZOOM_ABS): heroes stay ~60% of their resting size, still readable with
 * their name ring. Reached smoothly, only while teammates are far apart.
 */
const PARTY_ZOOM_SHARE = 0.6;
const PARTY_ZOOM_ABS = 0.62;
/** Zooming OUT to fit the party is slower than zooming in (no pumping as people run about). */
const ZOOM_OUT_RATE = 1.6;
const ZOOM_MAX = 1.6;
/** A jump this long (floor change, revive teleport) snaps instead of panning. */
const SNAP_DIST = 14 * T;
const MAX_FRAME = 4;

/** Context multipliers on the device's base zoom. */
const CTX_EXPLORE = 1;
const CTX_FIGHT = 0.93;
const CTX_BIG_FIGHT = 0.88;
const CTX_BOSS = 0.86;

type BeatDef = { amp: number; attack: number; hold: number; release: number; shake: number; shakeMs: number };
const BEATS: Record<CameraBeat, BeatDef> = {
  phase: { amp: 0.07, attack: 0.22, hold: 0.55, release: 0.9, shake: 3, shakeMs: 260 },
  slam: { amp: 0.025, attack: 0.06, hold: 0.05, release: 0.35, shake: 4.5, shakeMs: 300 },
  reveal: { amp: 0.1, attack: 0.6, hold: 0.9, release: 1.1, shake: 0, shakeMs: 0 },
  victory: { amp: 0.08, attack: 0.8, hold: 1.2, release: 1.4, shake: 0, shakeMs: 0 },
  wide: { amp: -0.06, attack: 0.35, hold: 0.8, release: 0.9, shake: 0, shakeMs: 0 },
};

type ShakeState = { intensity: number; duration: number; elapsed: number; offsetX: number; offsetY: number };

export class Camera {
  /** World px at the centre of the screen (smoothed). */
  private cx = 0;
  private cy = 0;
  /** Dead-zone anchor the smoothing chases. */
  private ax = 0;
  private ay = 0;
  private viewWidth: number;
  private viewHeight: number;
  /** Share of the view height the hero sits below centre (upright phone: HUD on top). */
  private verticalBias = 0;
  /** Touch controls: share of the view height covered at the bottom, of the width at each side. */
  private insetBottom = 0;
  private insetSide = 0;

  // Focus (local hero) and its motion
  private fx = 0;
  private fy = 0;
  private hasFocus = false;
  private prevFx = 0;
  private prevFy = 0;
  private velX = 0;
  private velY = 0;
  private lookX = 0;
  private lookY = 0;
  private aimAngle = 0;
  private aimOn = false;
  private playerFacing: Direction = 'down';

  // Framing points (teammates, boss), world px
  private readonly frameX = new Float32Array(MAX_FRAME);
  private readonly frameY = new Float32Array(MAX_FRAME);
  private frameN = 0;
  private bossX = 0;
  private bossY = 0;
  private bossTop = 0;
  private bossOn = false;
  // Arena / room rects (world px)
  private arenaOn = false;
  private arX = 0; private arY = 0; private arW = 0; private arH = 0;
  private roomOn = false;
  private rmX = 0; private rmY = 0; private rmW = 0; private rmH = 0;
  private roomKey = -1;
  private entryT = 0;
  private threat = 0;

  // Zoom
  private _zoom = 1;
  private baseZoom = 1;
  private userZoom = 1;
  private _inBossRoom = false;
  // Beat envelope
  private beatAmp = 0;
  private beatT = 0;
  private beatDef: BeatDef | null = null;

  private reducedMotion = false;
  private snapPending = true;

  // Bounds (tiles)
  private boundsWidth = DUNGEON_WIDTH;
  private boundsHeight = DUNGEON_HEIGHT;

  // Punch + shake
  private punchX = 0;
  private punchY = 0;
  private punchDecay = 0;
  private readonly shakeState: ShakeState = { intensity: 0, duration: 0, elapsed: 0, offsetX: 0, offsetY: 0 };
  private shakeMultiplier = 0.7;
  /** Shake spent recently; drains at SHAKE_DRAIN/s. New shakes shrink as it fills. */
  private shakeSpent = 0;

  constructor(viewWidth: number, viewHeight: number) {
    this.viewWidth = viewWidth;
    this.viewHeight = viewHeight;
  }

  // ===== configuration =====

  /** The logical frame changed shape (resize / rotation). The centre stays put. */
  setViewSize(viewWidth: number, viewHeight: number): void {
    this.viewWidth = viewWidth;
    this.viewHeight = viewHeight;
  }

  setBounds(width: number, height: number): void {
    this.boundsWidth = width;
    this.boundsHeight = height;
  }

  /** The device's resting zoom (exploration); context and pinch multiply it. */
  setBaseZoom(z: number): void {
    this.baseZoom = z;
  }

  /** Pinch / settings zoom, a multiplier on the base (1 = default). */
  setZoom(zoom: number): void {
    this.userZoom = Math.max(0.75, Math.min(1.35, zoom));
  }

  setReducedMotion(on: boolean): void {
    this.reducedMotion = on;
    if (on) { this.beatDef = null; this.beatAmp = 0; }
  }

  setVerticalBias(share: number): void {
    this.verticalBias = share;
  }

  /**
   * Touch controls cover the bottom corners (landscape phone): the hero is
   * framed a little above centre and the party fit uses the uncovered area.
   */
  setControlInsets(bottomShare: number, sideShare: number): void {
    this.insetBottom = Math.max(0, Math.min(0.4, bottomShare));
    this.insetSide = Math.max(0, Math.min(0.3, sideShare));
  }

  setShakeMultiplier(m: number): void {
    this.shakeMultiplier = Math.max(0, Math.min(1.5, m));
  }

  /**
   * The highest zoom the view can reach in this configuration: heroes are baked
   * for it once, so zoom changes never re-bake them mid-fight.
   */
  get densityZoom(): number {
    return Math.min(ZOOM_MAX, this.baseZoom * this.userZoom) * 1.1;
  }

  // ===== per-frame inputs =====

  /** Follow the local hero (tile coords). */
  follow(target: Vec2, facing?: Direction): void {
    this.fx = target.x * T;
    this.fy = target.y * T;
    this.hasFocus = true;
    if (facing) this.playerFacing = facing;
  }

  setFacing(facing: Direction): void {
    this.playerFacing = facing;
  }

  /** Manual aim angle (radians) or null for auto-aim. */
  setAim(angle: number | null): void {
    this.aimOn = angle !== null;
    if (angle !== null) this.aimAngle = angle;
  }

  clearFrame(): void {
    this.frameN = 0;
    this.bossOn = false;
  }

  /** A living teammate (tile coords) to keep in shot when close enough. */
  addFramePoint(tx: number, ty: number): void {
    if (this.frameN >= MAX_FRAME) return;
    this.frameX[this.frameN] = tx * T;
    this.frameY[this.frameN] = ty * T;
    this.frameN++;
  }

  /**
   * The boss's position (tile coords) during a boss fight. `topTy`: the top of
   * its painted body (tiles), so a tall boss is framed head and all, not just
   * its feet; defaults to the point itself.
   */
  setBossPoint(tx: number, ty: number, topTy = ty): void {
    this.bossX = tx * T;
    this.bossY = ty * T;
    this.bossTop = Math.min(ty, topTy) * T;
    this.bossOn = true;
  }

  /** Boss arena rect in tiles, or a zero width for none. */
  setArena(x: number, y: number, w: number, h: number): void {
    this.arenaOn = w > 0 && h > 0;
    this.arX = x * T; this.arY = y * T; this.arW = w * T; this.arH = h * T;
  }

  /** The room the hero is in (tiles); `key` changes when the room does. w = 0: corridor. */
  setRoom(key: number, x: number, y: number, w: number, h: number): void {
    if (key !== this.roomKey) {
      if (this.roomKey !== -1 && key !== -1) this.entryT = ENTRY_TIME;
      this.roomKey = key;
    }
    this.roomOn = w > 0 && h > 0;
    this.rmX = x * T; this.rmY = y * T; this.rmW = w * T; this.rmH = h * T;
  }

  /** Awake, hostile monsters near the hero. */
  setThreat(n: number): void {
    this.threat = n;
  }

  /** Snap on the next update (new floor, first frame). */
  requestSnap(): void {
    this.snapPending = true;
  }

  /** Snap immediately to the current target. */
  snapToTarget(): void {
    this.snapPending = true;
    this.update(0);
  }

  // ===== hooks =====

  /**
   * A short framing moment: `camera.beat('phase')` on a boss phase change,
   * 'slam' on a heavy hit, 'reveal' when something big appears, 'victory' when
   * the fight is won, 'wide' when a wave starts. Reduced motion: shake and zoom
   * pulse are both skipped.
   */
  beat(kind: CameraBeat): void {
    const def = BEATS[kind];
    if (this.reducedMotion) return;
    // A stronger beat replaces a weaker one; a weaker one never cuts a strong one short.
    if (this.beatDef && Math.abs(this.currentBeat()) > Math.abs(def.amp) * 0.6) {
      if (def.shake > 0) this.shake(def.shake, def.shakeMs);
      return;
    }
    this.beatDef = def;
    this.beatAmp = def.amp;
    this.beatT = 0;
    if (def.shake > 0) this.shake(def.shake, def.shakeMs);
  }

  enterBossRoom(): void {
    this._inBossRoom = true;
  }

  leaveBossRoom(): void {
    this._inBossRoom = false;
  }

  // ===== update =====

  private currentBeat(): number {
    const d = this.beatDef;
    if (!d) return 0;
    const t = this.beatT;
    if (t < d.attack) { const k = t / d.attack; return this.beatAmp * k * k * (3 - 2 * k); }
    if (t < d.attack + d.hold) return this.beatAmp;
    const r = (t - d.attack - d.hold) / d.release;
    if (r >= 1) return 0;
    return this.beatAmp * (1 - r * r * (3 - 2 * r));
  }

  update(dt: number): void {
    const viewW = this.viewWidth;
    const viewH = this.viewHeight;

    // --- hero velocity → lookahead ---
    if (this.hasFocus) {
      const jump = Math.abs(this.fx - this.prevFx) + Math.abs(this.fy - this.prevFy);
      if (jump > SNAP_DIST) this.snapPending = true;
      if (dt > 0 && !this.snapPending) {
        const ivx = (this.fx - this.prevFx) / dt;
        const ivy = (this.fy - this.prevFy) / dt;
        const kv = 1 - Math.exp(-dt * 10);
        this.velX += (ivx - this.velX) * kv;
        this.velY += (ivy - this.velY) * kv;
      }
      this.prevFx = this.fx;
      this.prevFy = this.fy;
    }
    let tlx = this.velX * LOOK_SECONDS;
    let tly = this.velY * LOOK_SECONDS * 0.8;
    const ll = Math.sqrt(tlx * tlx + tly * tly);
    if (ll > LOOK_MAX) { tlx *= LOOK_MAX / ll; tly *= LOOK_MAX / ll; }
    if (this.aimOn) {
      tlx += Math.cos(this.aimAngle) * AIM_BIAS;
      tly += Math.sin(this.aimAngle) * AIM_BIAS * 0.8;
    }
    const kl = this.snapPending ? 1 : 1 - Math.exp(-dt * LOOK_RATE);
    this.lookX += (tlx - this.lookX) * kl;
    this.lookY += (tly - this.lookY) * kl;

    // --- what has to be in shot ---
    let minX = this.fx, maxX = this.fx, minY = this.fy, maxY = this.fy;
    let spread = false;
    for (let i = 0; i < this.frameN; i++) {
      const px = this.frameX[i], py = this.frameY[i];
      const dx = px - this.fx, dy = py - this.fy;
      const d2 = dx * dx + dy * dy;
      if (d2 > FRAME_RANGE_WIDE * FRAME_RANGE_WIDE) continue;
      if (d2 > FRAME_RANGE * FRAME_RANGE) spread = true;
      if (px < minX) minX = px; if (px > maxX) maxX = px;
      if (py < minY) minY = py; if (py > maxY) maxY = py;
    }
    let bossNear = false;
    if (this.bossOn) {
      const dx = this.bossX - this.fx, dy = this.bossY - this.fy;
      if (dx * dx + dy * dy < FRAME_RANGE * FRAME_RANGE * 1.4) {
        bossNear = true;
        if (this.bossX < minX) minX = this.bossX; if (this.bossX > maxX) maxX = this.bossX;
        if (this.bossTop < minY) minY = this.bossTop; if (this.bossY > maxY) maxY = this.bossY;
      }
    }

    // --- zoom: base × context × pinch, then pull back to fit the group ---
    const ctx = this._inBossRoom || this.arenaOn || bossNear ? CTX_BOSS
      : this.threat >= 7 ? CTX_BIG_FIGHT
      : this.threat >= 2 ? CTX_FIGHT
      : CTX_EXPLORE;
    let want = this.baseZoom * this.userZoom * ctx;
    // Group extent with a margin of ~3 tiles around it (heads, telegraphs).
    const spanX = maxX - minX + 6 * T;
    const spanY = maxY - minY + 6.5 * T;
    const fit = Math.min(
      (viewW * (1 - this.insetSide)) / spanX,
      (viewH * (1 - this.verticalBias - this.insetBottom)) / spanY,
    );
    if (fit < want) want = fit;
    const rest = this.baseZoom * this.userZoom;
    const zMin = spread
      ? Math.min(ZOOM_MIN, Math.max(PARTY_ZOOM_ABS, rest * PARTY_ZOOM_SHARE))
      : Math.min(ZOOM_MIN, rest);
    want = Math.max(zMin, Math.min(ZOOM_MAX, want));
    if (this.beatDef) {
      this.beatT += dt;
      const d = this.beatDef;
      if (this.beatT >= d.attack + d.hold + d.release) this.beatDef = null;
    }
    const kz = this.snapPending ? 1 : 1 - Math.exp(-dt * (want < this._zoom ? ZOOM_OUT_RATE : ZOOM_RATE));
    this._zoom += (want - this._zoom) * kz;
    const zoom = this.zoom;

    // --- desired centre ---
    const halfW = viewW / (2 * zoom);
    const halfH = viewH / (2 * zoom);
    let tx = this.fx + this.lookX;
    let ty = this.fy + this.lookY;
    if (maxX > minX || maxY > minY) {
      // Centre on the group, but never let the local hero leave the inner 70%
      // (inner 60% when the party is spread: the local hero comes first).
      const gx = (minX + maxX) / 2, gy = (minY + maxY) / 2;
      // When the whole group fits at this zoom, frame it fully (its centre);
      // when it does not, lean toward it and keep the local hero first.
      const gw = fit >= want - 0.01 ? 1 : spread ? 0.5 : 0.65;
      tx = tx * (1 - gw) + gx * gw;
      ty = ty * (1 - gw) + gy * gw;
      const lim = gw === 1 ? 0.88 : spread ? 0.6 : 0.7;
      tx = Math.max(this.fx - halfW * lim, Math.min(this.fx + halfW * lim, tx));
      ty = Math.max(this.fy - halfH * lim, Math.min(this.fy + halfH * lim, ty));
    }
    // Room framing: an axis the room fits on leans toward the room's centre,
    // so a small room sits composed in the frame instead of hugging one edge.
    const rx = this.arenaOn ? this.arX : this.rmX, ry = this.arenaOn ? this.arY : this.rmY;
    const rw = this.arenaOn ? this.arW : this.rmW, rh = this.arenaOn ? this.arH : this.rmH;
    if (this.roomOn || this.arenaOn) {
      if (rw + 2 * T <= halfW * 2) tx += (rx + rw / 2 - tx) * 0.45;
      else if (rw > 0) tx += (rx + rw / 2 - tx) * 0.12;
      if (rh + 2 * T <= halfH * 2) ty += (ry + rh / 2 - ty) * 0.4;
      else if (rh > 0) ty += (ry + rh / 2 - ty) * 0.1;
    }
    // Upright phone: the hero sits below centre (the HUD covers the top).
    ty -= halfH * 2 * this.verticalBias;
    // Landscape phone: the touch buttons cover the bottom corners, so the hero
    // sits a little above centre, in the open middle of the screen.
    ty += halfH * this.insetBottom;

    // --- dead-zone, then ease ---
    if (this.snapPending) {
      this.ax = tx; this.ay = ty;
    } else {
      if (tx > this.ax + DEAD_X) this.ax = tx - DEAD_X; else if (tx < this.ax - DEAD_X) this.ax = tx + DEAD_X;
      if (ty > this.ay + DEAD_Y) this.ay = ty - DEAD_Y; else if (ty < this.ay - DEAD_Y) this.ay = ty + DEAD_Y;
    }
    if (this.entryT > 0) this.entryT = Math.max(0, this.entryT - dt);
    const rate = this.entryT > 0 ? ENTRY_RATE + (FOLLOW_RATE - ENTRY_RATE) * (1 - this.entryT / ENTRY_TIME) : FOLLOW_RATE;
    const kp = this.snapPending ? 1 : 1 - Math.exp(-dt * rate);
    this.cx += (this.ax - this.cx) * kp;
    this.cy += (this.ay - this.cy) * kp;
    this.snapPending = false;

    // --- punch decay (frame-rate independent) ---
    const pd = Math.pow(this.punchDecay, Math.min(dt * 60, 3));
    this.punchX *= pd;
    this.punchY *= pd;
    if (Math.abs(this.punchX) < 0.1) this.punchX = 0;
    if (Math.abs(this.punchY) < 0.1) this.punchY = 0;

    this.clamp();
    this.shakeSpent = Math.max(0, this.shakeSpent - dt * SHAKE_DRAIN);
    this.updateShake(dt);
  }

  // ===== shake =====

  /**
   * Start a screen shake. A new shake must be meaningfully stronger than the
   * running one (or that one nearly done), and every shake shrinks as the
   * recent budget fills: a long flurry of hits stays a rumble, not a blur.
   */
  shake(intensity: number, duration: number): void {
    if (this.shakeMultiplier <= 0) return;
    const budget = Math.max(0.3, 1 - this.shakeSpent / SHAKE_BUDGET);
    const scaled = intensity * this.shakeMultiplier * budget;
    const s = this.shakeState;
    const currentRemaining = s.duration - s.elapsed;
    if (scaled >= s.intensity * 1.35 || currentRemaining < s.duration * 0.2) {
      s.intensity = Math.min(SHAKE_MAX, scaled);
      s.duration = duration;
      s.elapsed = 0;
      this.shakeSpent += intensity;
    }
  }

  shakeTakeDamage(): void { this.shake(1.5, 120); }
  shakeBossSlam(): void { this.shake(5, 340); }
  shakeDeath(): void { this.shake(3, 260); }
  shakeCrit(): void { this.shake(1.8, 100); }

  shakeFromDamageRatio(ratio: number): void {
    const r = Math.max(0, Math.min(1, ratio));
    this.shake(1 + r * 2.6, 90 + r * 150);
  }

  /** Directional impulse (hit landings). */
  punch(dirX: number, dirY: number, amount: number, decayRate = 0.85): void {
    if (this.shakeMultiplier <= 0) return;
    this.punchX = dirX * amount;
    this.punchY = dirY * amount;
    this.punchDecay = decayRate;
  }

  punchHit(dirX: number, dirY: number, strength = 2): void {
    this.punch(dirX, dirY, strength * this.shakeMultiplier, 0.8);
  }

  private updateShake(dt: number): void {
    const s = this.shakeState;
    if (s.elapsed >= s.duration) {
      s.offsetX = 0;
      s.offsetY = 0;
      s.intensity = 0;
      return;
    }
    s.elapsed += dt * 1000;
    const progress = Math.min(1, s.elapsed / s.duration);
    const fadeOut = 1 - progress * progress * progress;
    const amp = s.intensity * fadeOut;
    const t = s.elapsed * 0.001;
    s.offsetX = Math.sin(t * 25) * amp + (Math.random() - 0.5) * amp * 0.3;
    s.offsetY = Math.cos(t * 32.5) * amp + (Math.random() - 0.5) * amp * 0.3;
  }

  // ===== output =====

  private clamp(): void {
    const z = this.zoom;
    const halfW = this.viewWidth / (2 * z);
    const halfH = this.viewHeight / (2 * z);
    const bw = this.boundsWidth * T;
    const bh = this.boundsHeight * T;
    // The view may run a little past the map's edge (into the dark): a hard
    // clamp pinned a hero in an edge room against the side of the screen,
    // under the touch buttons on a phone.
    const mx = halfW * OVERSCROLL, my = halfH * OVERSCROLL;
    this.cx = bw <= halfW * 2 ? bw / 2 : Math.max(halfW - mx, Math.min(bw - halfW + mx, this.cx));
    this.cy = bh <= halfH * 2 ? bh / 2 : Math.max(halfH - my, Math.min(bh - halfH + my, this.cy));
  }

  /** Current zoom (context × pinch × beat pulse). */
  get zoom(): number {
    return this._zoom * (1 + this.currentBeat());
  }

  get isBossRoom(): boolean {
    return this._inBossRoom;
  }

  /** World-space x of the frame's left edge at zoom 1 (the renderer's convention). */
  get scrollX(): number {
    return Math.round(this.cx - this.viewWidth / 2 + this.shakeState.offsetX + this.punchX);
  }

  get scrollY(): number {
    return Math.round(this.cy - this.viewHeight / 2 + this.shakeState.offsetY + this.punchY);
  }

  /** Logical screen position of a world point (after the zoom transform). */
  screenX(wx: number): number {
    return this.viewWidth / 2 + (wx - this.scrollX - this.viewWidth / 2) * this.zoom;
  }

  screenY(wy: number): number {
    return this.viewHeight / 2 + (wy - this.scrollY - this.viewHeight / 2) * this.zoom;
  }

  /** Is a world-space rect on screen? */
  isVisible(wx: number, wy: number, w: number, h: number): boolean {
    const z = this.zoom;
    const halfW = this.viewWidth / (2 * z);
    const halfH = this.viewHeight / (2 * z);
    const ccx = this.scrollX + this.viewWidth / 2;
    const ccy = this.scrollY + this.viewHeight / 2;
    return wx + w > ccx - halfW && wx < ccx + halfW && wy + h > ccy - halfH && wy < ccy + halfH;
  }
}

/** Shake units that may be spent before new shakes start shrinking. */
const SHAKE_BUDGET = 14;
const SHAKE_DRAIN = 9;
/** Hard cap on shake amplitude (logical px). */
const SHAKE_MAX = 6;
/** Share of the half-view the camera may look past the map's edge. */
const OVERSCROLL = 0.42;
