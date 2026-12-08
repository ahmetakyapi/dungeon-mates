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
import { hudBand } from './hudBand';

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
/** Position easing rate (1/s): ~95% of the way in 0.55 s. */
const FOLLOW_RATE = 5.5;
/** Right after a room change the view settles more slowly onto the new framing. */
const ENTRY_RATE = 3.2;
const ENTRY_TIME = 0.7;
// [calm-camera] Oyuncu "kamera çok hareket ediyor, başım dönüyor" dedi: öngörü
// 2,4 karoya kadar sallanıyor, fare her kıpırdadığında görüntü 1,1 karo kayıyor,
// tehdit sayısı 2/7 eşiğinde gidip gelince yakınlık pompalıyordu. Şimdi öngörü
// kısa ve yavaş, nişan eğilimi küçük, ölü bölge geniş, yakınlık yavaş ve
// bağlamı histerezisli.
const ZOOM_RATE = 1.3;
/** Dead-zone half extents (world px). */
const DEAD_X = 10;
const DEAD_Y = 8;
/** Lookahead: seconds of the hero's velocity, capped. */
const LOOK_SECONDS = 0.16;
const LOOK_MAX = 1.1 * T;
const LOOK_RATE = 1.8;
const AIM_BIAS = 0.35 * T;
/** Seconds the fight context is held after the threat drops (no zoom pumping). */
const CTX_HOLD = 2.2;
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
const ZOOM_OUT_RATE = 0.95;
const ZOOM_MAX = 1.6;
/** A jump this long (floor change, revive teleport) snaps instead of panning. */
const SNAP_DIST = 14 * T;
const MAX_FRAME = 4;

/** Context multipliers on the device's base zoom. */
const CTX_EXPLORE = 1;
const CTX_FIGHT = 0.93;
const CTX_BIG_FIGHT = 0.88;
const CTX_BOSS = 0.86;
/**
 * [camera-party] A full party (4 heroes framed) in a fight pulls back to these
 * instead: desktop 1.12 × 0.714 ≈ 0.80 in a fight, × 0.67 ≈ 0.75 against a
 * boss. Scaled by how many teammates are framed (solo: unchanged) and a little
 * by how far apart they stand (a tight knot needs less room than a spread line).
 */
const CTX_FIGHT_PARTY = 0.714;
const CTX_BIG_FIGHT_PARTY = 0.7;
const CTX_BOSS_PARTY = 0.67;
/** Group extent (world px, the larger axis) at which the spread share is full. */
const PARTY_SPREAD_LO = 2 * T;
const PARTY_SPREAD_HI = 6 * T;
/** Share of the party pull-back a tight knot still gets (the rest follows the spread). */
const PARTY_SPREAD_BASE = 0.6;
/** Hard floor while a party fights (ZOOM_MIN stays the floor otherwise). */
const ZOOM_MIN_PARTY = 0.64;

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
  /**
   * The HUD's top row as three columns (left, centre, right), each as shares
   * of the view: [left, right, bottom]. A column with bottom 0 covers nothing.
   * The local hero is kept below whichever column it stands under. A fourth
   * entry is a transient card under the HUD (the coach hint): the camera eases
   * the hero below it but never snaps for it.
   */
  private readonly hudCols = new Float32Array(12);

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
  /** Threat level the zoom context uses: rises at once, falls after CTX_HOLD. */
  private ctxThreat = 0;
  private ctxHoldT = 0;

  // Zoom
  private _zoom = 1;
  private zoomVel = 0;
  private baseZoom = 1;
  private userZoom = 1;
  private _inBossRoom = false;
  private _partyFight = 0;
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
  /** [smooth-shake] The punch is a damped spring: an impulse sets its velocity. */
  private punchVX = 0;
  private punchVY = 0;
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

  /**
   * [camera-focus] Exploration only: how much closer than the resting zoom the calm view sits
   * (owner: "kamera karaktere ve çevreye daha iyi odaklansın"). Fights, arenas and party framing
   * keep their numbers — the calm view is a step closer, the fight pulls back from it as before.
   */
  setExploreMult(m: number): void {
    this.exploreMult = Math.max(1, Math.min(1.2, m));
  }
  private exploreMult = 1;

  /** Pinch / settings zoom, a multiplier on the base (1 = default). */
  setZoom(zoom: number): void {
    this.userZoom = Math.max(0.75, Math.min(1.35, zoom));
  }

  /**
   * [camera-party] Share of the party-fight pull-back this device takes (1
   * desktop). A phone screen is small: heroes at the full desktop pull-back
   * were ~23 CSS px tall, so phones take about half of it.
   */
  private partyStrength = 1;
  setPartyStrength(k: number): void {
    this.partyStrength = Math.max(0, Math.min(1, k));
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

  /**
   * [camera-safe] The touch controls as shares of the view (TouchControls →
   * hudBand.touch, read in update): the joystick's right edge and top, the
   * button arc's left edge and top. While set, they replace the fixed
   * `setControlInsets` / `setVerticalBias` guesses: the local hero is framed in
   * the free band between the top HUD and the controls, and kept out from under
   * them. `joyR <= 0` clears it.
   */
  private touchOn = false;
  private joyR = 0;
  private joyTop = 1;
  private arcL = 1;
  private arcTop = 1;
  setTouchZone(joyR: number, joyTop: number, arcL: number, arcTop: number): void {
    this.touchOn = joyR > 0 && arcL > joyR;
    this.joyR = joyR; this.joyTop = joyTop; this.arcL = arcL; this.arcTop = arcTop;
  }

  /**
   * Room kept above the hero's head for its name pill, as a share of the view
   * height: the pill has a fixed CSS size (WorldText clamps it), so on a short
   * phone screen it reaches higher above the head than in world units.
   */
  private tagPad = 0;
  setTagPad(share: number): void {
    this.tagPad = Math.max(0, Math.min(0.1, share));
  }

  private touchVersion = -1;
  private bandVh = 0;
  private readHudBand(): void {
    const t = hudBand.touch;
    if (t.version !== this.touchVersion) {
      this.touchVersion = t.version;
      if (t.vw > 0 && t.vh > 0) this.setTouchZone(t.joyR / t.vw, t.joyTop / t.vh, t.arcL / t.vw, t.arcTop / t.vh);
      else this.setTouchZone(0, 1, 1, 1);
    }
    const vh = hudBand.vh || t.vh;
    if (vh > 0 && vh !== this.bandVh) {
      this.bandVh = vh;
      // Half a name pill (~12 CSS px, WorldText clamp) + a breath.
      this.setTagPad(TAG_PAD_CSS / vh);
    }
  }

  /**
   * Share of the view height the touch controls cover at the bottom, at screen
   * x share `sx` (±`half`). Upright the gap between the joystick and the arc is
   * too narrow to stand in, so the whole bottom counts as covered.
   */
  private touchCover(sx: number, half: number): number {
    if (!this.touchOn) return 0;
    const joy = 1 - this.joyTop, arc = 1 - this.arcTop;
    if (this.arcL - this.joyR < TOUCH_GAP_MIN) return Math.max(joy, arc);
    let c = TOUCH_MID_COVER;
    if (sx - half < this.joyR && joy > c) c = joy;
    if (sx + half > this.arcL && arc > c) c = arc;
    return c;
  }

  /**
   * The free band of the screen (shares of the view height) between the top
   * HUD over the middle of the screen and what covers the bottom (touch
   * controls, desktop ability bar): written to `bandTop/bandBot`.
   */
  private bandTop = 0;
  private bandBot = 1;
  private freeBand(): void {
    let top = this.hudTopAt(0.5, 0.2, false);
    let bot = 0;
    if (this.touchOn) {
      // Sideways the open middle reaches down between the controls; the party
      // is fitted above their mid-height. Upright the controls cover it all.
      const joy = 1 - this.joyTop, arc = 1 - this.arcTop;
      bot = this.arcL - this.joyR < TOUCH_GAP_MIN ? Math.max(joy, arc) : Math.max(joy, arc) * 0.45;
    }
    // A card strip standing on the bottom edge (BuildPick → setBottomBar) raises the floor too.
    if (this.barH > bot) bot = this.barH;
    if (top > 0.6) top = 0.6;
    if (1 - bot - top < 0.25) bot = Math.max(0, 0.75 - top);
    this.bandTop = top;
    this.bandBot = 1 - bot;
  }

  /**
   * The HUD's top row (shares of the view, see `hudCols`). Written each frame
   * from renderer/hudBand.ts; numbers only, no allocation.
   */
  setHudColumns(
    lL: number, lR: number, lB: number,
    cL: number, cR: number, cB: number,
    rL: number, rR: number, rB: number,
  ): void {
    const h = this.hudCols;
    h[0] = lL; h[1] = lR; h[2] = Math.max(0, Math.min(0.6, lB));
    h[3] = cL; h[4] = cR; h[5] = Math.max(0, Math.min(0.6, cB));
    h[6] = rL; h[7] = rR; h[8] = Math.max(0, Math.min(0.6, rB));
  }

  /** The transient card under the HUD (coach hint), shares of the view; bottom 0 = none. */
  private cardHard = false;
  setHudCard(left: number, right: number, bottom: number, hard = false): void {
    this.cardHard = hard;
    const h = this.hudCols;
    h[9] = left; h[10] = right; h[11] = Math.max(0, Math.min(0.6, bottom));
  }

  /**
   * Top of the HUD-free area (share of the view height) at a horizontal screen
   * share `sx`: the bottom of every HUD column the hero's body (±HERO_HALF_W)
   * overlaps.
   */
  private hudTopAt(sx: number, halfShare: number, withCard: boolean): number {
    const h = this.hudCols;
    let top = 0;
    const n = withCard ? 12 : 9;
    for (let i = 0; i < n; i += 3) {
      if (h[i + 2] <= 0) continue;
      if (sx + halfShare > h[i] && sx - halfShare < h[i + 1] && h[i + 2] > top) top = h[i + 2];
    }
    return top;
  }

  /**
   * [camera-safe] The local hero stays inside the HUD-free area: below the top
   * HUD columns it stands under and above the touch controls. Given a centre x
   * and the zoom, returns the allowed centre-y range in `safeLo/safeHi`. When
   * the two limits cross (a very tall HUD), the top one wins: the hero is
   * never hidden under the floor title.
   */
  private safeLo = 0;
  private safeHi = 0;
  private safeRange(cx: number, zoom: number, withCard: boolean): void {
    const viewW = this.viewWidth, viewH = this.viewHeight;
    const sx = 0.5 + ((this.fx + T / 2 - cx) * zoom) / viewW;
    // A little wider than the body: a hero squeezed into the gap between two columns still reads as under the HUD.
    const top = this.hudTopAt(sx, (HERO_HALF_W * zoom) / viewW + 0.04, withCard);
    // Touch buttons sit in the bottom corners; in the open middle the hero may go lower.
    const side = this.insetSide > 0 && (sx < this.insetSide * 1.6 || sx > 1 - this.insetSide * 1.6);
    let bottom = this.touchOn
      ? this.touchCover(sx, (HERO_HALF_W * zoom) / viewW)
      : this.insetBottom > 0 ? (side ? this.insetBottom * 1.6 : this.insetBottom * 0.5) : 0;
    // Desktop: the ability bar sits bottom-centre.
    if (this.barH > 0 && Math.abs(sx - 0.5) < this.barHalfW && this.barH > bottom) bottom = this.barH;
    // Hero screen y: (fy - cy) * zoom + viewH / 2.
    // Head (and name label) below the top band:  fy - HERO_ABOVE >= cy - halfH + top * viewH / zoom
    const hiY = this.fy - HERO_ABOVE + viewH / (2 * zoom) - ((top + this.tagPad) * viewH) / zoom;
    // Feet above the controls: fy + HERO_BELOW <= cy + halfH - bottom * viewH / zoom
    const loY = this.fy + HERO_BELOW - viewH / (2 * zoom) + (bottom * viewH) / zoom;
    this.safeHi = hiY;
    this.safeLo = Math.min(loY, hiY);
  }

  /** A bar along the bottom centre (desktop ability bar): height and half width, shares of the view. */
  private barH = 0;
  private barHalfW = 0;
  setBottomBar(heightShare: number, halfWidthShare: number): void {
    this.barH = Math.max(0, Math.min(0.3, heightShare));
    this.barHalfW = Math.max(0, Math.min(0.5, halfWidthShare));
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

  /**
   * Boss arena rect in tiles, or a zero width for none. [camera-arena] In the
   * boss phase the last arena stays framed while the local hero stands just
   * outside it (the doorway, the corridor beside it): the renderer only sends
   * the arena while the hero is inside, and the view swung to the corridor.
   * Call after `follow`.
   */
  setArena(x: number, y: number, w: number, h: number): void {
    if (w > 0 && h > 0) {
      this.arenaOn = true;
      this.arX = x * T; this.arY = y * T; this.arW = w * T; this.arH = h * T;
      this.arenaKept = this._inBossRoom;
      return;
    }
    // Keep the last arena while the boss phase lasts and the hero is near its walls.
    if (this.arenaKept && this._inBossRoom && this.arW > 0) {
      const dx = Math.max(this.arX - this.fx, 0, this.fx - (this.arX + this.arW));
      const dy = Math.max(this.arY - this.fy, 0, this.fy - (this.arY + this.arH));
      if (dx <= ARENA_STICK && dy <= ARENA_STICK) { this.arenaOn = true; return; }
    }
    this.arenaOn = false;
  }
  private arenaKept = false;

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
    this.arenaKept = false;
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
    this.readHudBand();
    this.freeBand();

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
    let framed = 0;
    for (let i = 0; i < this.frameN; i++) {
      const px = this.frameX[i], py = this.frameY[i];
      const dx = px - this.fx, dy = py - this.fy;
      const d2 = dx * dx + dy * dy;
      if (d2 > FRAME_RANGE_WIDE * FRAME_RANGE_WIDE) continue;
      if (d2 > FRAME_RANGE * FRAME_RANGE) spread = true;
      framed++;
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
    const bossCtx = this._inBossRoom || this.arenaOn || bossNear;
    // [calm-camera] Context threat: up immediately, down only after a calm hold.
    const tlv = this.threat >= 7 ? 2 : this.threat >= 2 ? 1 : 0;
    if (tlv >= this.ctxThreat || this.snapPending) { this.ctxThreat = tlv; this.ctxHoldT = CTX_HOLD; }
    else { this.ctxHoldT -= dt; if (this.ctxHoldT <= 0) { this.ctxThreat = tlv; this.ctxHoldT = CTX_HOLD; } }
    let ctx = bossCtx ? CTX_BOSS
      : this.ctxThreat === 2 ? CTX_BIG_FIGHT
      : this.ctxThreat === 1 ? CTX_FIGHT
      : CTX_EXPLORE * this.exploreMult;
    // [camera-party] Party size × spread: 2 heroes a third of the way, 4 all of it.
    let partyK = 0;
    if (ctx < CTX_EXPLORE && framed > 0) {
      const ext = Math.max(maxX - minX, maxY - minY);
      const sk = Math.max(0, Math.min(1, (ext - PARTY_SPREAD_LO) / (PARTY_SPREAD_HI - PARTY_SPREAD_LO)));
      partyK = Math.min(1, framed / 3) * (PARTY_SPREAD_BASE + (1 - PARTY_SPREAD_BASE) * sk) * this.partyStrength;
      const party = bossCtx ? CTX_BOSS_PARTY : this.ctxThreat === 2 ? CTX_BIG_FIGHT_PARTY : CTX_FIGHT_PARTY;
      ctx += (party - ctx) * partyK;
    }
    this._partyFight = partyK;
    let want = this.baseZoom * this.userZoom * ctx;
    // Group extent with a margin of ~3 tiles around it (heads, telegraphs).
    const spanX = maxX - minX + 6 * T;
    const spanY = maxY - minY + 6.5 * T;
    const fit = this.touchOn
      // The party's margin may run a little under the top HUD (as before), the controls are hard.
      ? Math.min(viewW / spanX, (viewH * (this.bandBot - this.bandTop * 0.6)) / spanY)
      : Math.min(
        (viewW * (1 - this.insetSide)) / spanX,
        (viewH * (1 - this.verticalBias - this.insetBottom - this.hudCols[5] * 0.6)) / spanY,
      );
    if (fit < want) want = fit;
    // [camera-arena] Boss phase in an arena that fits the free band: frame the
    // arena itself (walls, boss head and all) instead of pulling back to the
    // party zoom and showing the corridor beside it. Never closer than the rest zoom.
    let arenaFrame = false;
    if (this.arenaOn) {
      const top = this.bossOn && this.bossTop < this.arY ? this.bossTop : this.arY;
      const aw = this.arW + ARENA_MARGIN_X;
      const ah = this.arY + this.arH - top + ARENA_MARGIN_Y;
      const za = Math.min(viewW / aw, (viewH * (this.bandBot - this.bandTop)) / ah);
      if (za >= want - 0.001) {
        arenaFrame = true;
        want = Math.min(za, this.baseZoom * this.userZoom);
      }
    }
    const rest = this.baseZoom * this.userZoom;
    let zMin = spread
      ? Math.min(ZOOM_MIN, Math.max(PARTY_ZOOM_ABS, rest * PARTY_ZOOM_SHARE))
      : Math.min(ZOOM_MIN, rest);
    if (partyK > 0) zMin = Math.min(zMin, ZOOM_MIN + (ZOOM_MIN_PARTY - ZOOM_MIN) * partyK);
    want = arenaFrame ? Math.min(ZOOM_MAX, want) : Math.max(zMin, Math.min(ZOOM_MAX, want));
    if (this.beatDef) {
      this.beatT += dt;
      const d = this.beatDef;
      if (this.beatT >= d.attack + d.hold + d.release) this.beatDef = null;
    }
    // [smooth] Zoom rides a critically damped spring, not a plain exponential:
    // entering or leaving a fight (or a boss arena) used to start the zoom at
    // full speed in one frame, a visible lurch. Same settle time (~95% in
    // 3 / rate s), but it eases in as well as out.
    if (this.snapPending || dt <= 0) {
      if (this.snapPending) { this._zoom = want; this.zoomVel = 0; }
    } else {
      const w = (want < this._zoom ? ZOOM_OUT_RATE : ZOOM_RATE) * 1.6;
      const steps = dt > 0.034 ? 2 : 1;
      const h = dt / steps;
      for (let i = 0; i < steps; i++) {
        const acc = w * w * (want - this._zoom) - 2 * w * this.zoomVel;
        this.zoomVel += acc * h;
        this._zoom += this.zoomVel * h;
      }
    }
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
    if (arenaFrame) {
      const top = this.bossOn && this.bossTop < this.arY ? this.bossTop : this.arY;
      tx = this.arX + this.arW / 2;
      ty = (top + this.arY + this.arH) / 2;
    } else if (this.roomOn || this.arenaOn) {
      // A boss arena bigger than the view still pulls harder than a room:
      // the fight is in there, not in the corridor beside it.
      const bigX = this.arenaOn ? ARENA_LEAN : 0.12, bigY = this.arenaOn ? ARENA_LEAN : 0.1;
      if (rw + 2 * T <= halfW * 2) tx += (rx + rw / 2 - tx) * 0.32;
      else if (rw > 0) tx += (rx + rw / 2 - tx) * bigX;
      if (rh + 2 * T <= halfH * 2) ty += (ry + rh / 2 - ty) * 0.28;
      else if (rh > 0) ty += (ry + rh / 2 - ty) * bigY;
    }
    if (this.touchOn || arenaFrame) {
      // [camera-safe] What is framed sits in the middle of the free band
      // between the top HUD and the controls (phone) / the ability bar (arena).
      ty += (0.5 - (this.bandTop + this.bandBot) / 2) * halfH * 2;
    } else {
      // Upright phone: the hero sits below centre (the HUD covers the top).
      ty -= halfH * 2 * this.verticalBias;
      // Landscape phone: the touch buttons cover the bottom corners, so the hero
      // sits a little above centre, in the open middle of the screen.
      ty += halfH * this.insetBottom;
    }
    // [camera-safe] Team framing never pushes the local hero under the HUD's
    // top row or the touch buttons: the local hero comes first.
    this.safeRange(tx, zoom, true);
    if (ty > this.safeHi) ty = this.safeHi; else if (ty < this.safeLo) ty = this.safeLo;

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
    // [smooth-shake] Damped spring (sub-stepped, frame-rate independent): the
    // view leans into the hit over a few frames and settles, instead of
    // jumping the full distance in one frame and decaying.
    if (this.punchX !== 0 || this.punchY !== 0 || this.punchVX !== 0 || this.punchVY !== 0) {
      const steps = Math.max(1, Math.ceil(dt / 0.008));
      const h = dt / steps;
      for (let i = 0; i < steps; i++) {
        this.punchVX += (-PUNCH_W * PUNCH_W * this.punchX - 2 * PUNCH_ZETA * PUNCH_W * this.punchVX) * h;
        this.punchVY += (-PUNCH_W * PUNCH_W * this.punchY - 2 * PUNCH_ZETA * PUNCH_W * this.punchVY) * h;
        this.punchX += this.punchVX * h;
        this.punchY += this.punchVY * h;
      }
      if (Math.abs(this.punchX) < 0.02 && Math.abs(this.punchVX) < 0.5) { this.punchX = 0; this.punchVX = 0; }
      if (Math.abs(this.punchY) < 0.02 && Math.abs(this.punchVY) < 0.5) { this.punchY = 0; this.punchVY = 0; }
    }

    this.clamp();
    // [camera-safe] Hard limit on the eased centre too (after the map clamp:
    // near the map's top edge a little dark beats a hidden hero).
    this.safeRange(this.cx, zoom, this.cardHard);
    if (this.cy > this.safeHi) { this.cy = this.safeHi; if (this.ay > this.cy) this.ay = this.cy; }
    else if (this.cy < this.safeLo) { this.cy = this.safeLo; if (this.ay < this.cy) this.ay = this.cy; }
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
    // Impulse: peak displacement ≈ amount (critically damped peak = v0 / (e·w)).
    const v0 = amount * Math.E * PUNCH_W * PUNCH_PEAK;
    this.punchVX = dirX * v0;
    this.punchVY = dirY * v0;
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
    // [smooth-shake] Short attack: no first-frame jump to full amplitude.
    const attack = Math.min(1, s.elapsed / SHAKE_ATTACK_MS);
    const amp = s.intensity * fadeOut * attack * (2 - attack);
    const t = s.elapsed * 0.001;
    // Smooth, frame-rate independent wobble (the per-frame random term was a
    // white-noise buzz at 144/240 Hz and a coarse jolt at 30 Hz).
    // Every term starts at 0 (sin, no phase): the old cos term jumped the full
    // amplitude vertically on the first frame. Lower frequencies: a rumble, not a buzz.
    s.offsetX = (Math.sin(t * 22) + 0.3 * Math.sin(t * 41)) * amp * 0.77;
    s.offsetY = (Math.sin(t * 27) + 0.3 * Math.sin(t * 35)) * amp * 0.77;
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

  /**
   * [camera-party] 0..1: how much of the party-fight pull-back is applied
   * (0 solo / exploring). The renderer quiets teammates' name tags and bars with it.
   */
  get partyFight(): number {
    return this._partyFight;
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

  /**
   * [smooth] What `scrollX` rounded away (world px, −0.5..0.5), snapped to the
   * drawing surface's device pixel (`setPixelQuantum`). The renderer shifts
   * the whole scene by it: the view glides by device pixels instead of
   * jumping a whole world pixel (3-4 screen px on desktop) at a time.
   */
  get subX(): number {
    const raw = this.cx - this.viewWidth / 2 + this.shakeState.offsetX + this.punchX;
    const q = this.pxQ;
    return Math.round((raw - Math.round(raw)) * q) / q;
  }

  get subY(): number {
    const raw = this.cy - this.viewHeight / 2 + this.shakeState.offsetY + this.punchY;
    const q = this.pxQ;
    return Math.round((raw - Math.round(raw)) * q) / q;
  }

  /**
   * [smooth-css] What `subX` could not express (world px, within ±half a frame
   * pixel): at 1× the frame pixel is ~3.4 screen px, so the scene still moved in
   * those steps while the hero glided — the renderer slides the composited
   * layers by this with a CSS transform.
   */
  get fineX(): number {
    const raw = this.cx - this.viewWidth / 2 + this.shakeState.offsetX + this.punchX;
    return raw - Math.round(raw) - this.subX;
  }

  get fineY(): number {
    const raw = this.cy - this.viewHeight / 2 + this.shakeState.offsetY + this.punchY;
    return raw - Math.round(raw) - this.subY;
  }

  private pxQ = 1;
  /** Device pixels per world pixel of the frame (renderScale × zoom). */
  setPixelQuantum(q: number): void { this.pxQ = q > 0 ? q : 1; }

  /** Logical screen position of a world point (after the zoom transform). */
  screenX(wx: number): number {
    return this.viewWidth / 2 + (wx - this.scrollX - this.subX - this.viewWidth / 2) * this.zoom;
  }

  screenY(wy: number): number {
    return this.viewHeight / 2 + (wy - this.scrollY - this.subY - this.viewHeight / 2) * this.zoom;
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
const SHAKE_MAX = 4.5;
/** [smooth-shake] Shake ramps in over this (ms). */
const SHAKE_ATTACK_MS = 45;
/** [smooth-shake] Punch spring: angular frequency (1/s), damping, peak share of `amount`. */
const PUNCH_W = 28;
const PUNCH_ZETA = 1;
const PUNCH_PEAK = 0.85;
/** Share of the half-view the camera may look past the map's edge. */
const OVERSCROLL = 0.42;
/**
 * The local hero's drawn extent from its position (top-left of its tile, world
 * px): head + name label above, feet + shadow below, half width around its centre.
 */
/** Head + name tag above the hero's tile (the in-game figure is 0.74 scale, [hero-size]). */
const HERO_ABOVE = 1.9 * T;
const HERO_BELOW = 1.4 * T;
const HERO_HALF_W = 0.7 * T;
/** Extra room over the head for the name pill, CSS px (half its clamped height + a gap). */
const TAG_PAD_CSS = 14;
/** Narrower than this (share of the width) the gap between joystick and arc is no place to stand. */
const TOUCH_GAP_MIN = 0.3;
/** Bottom share kept clear even in the open middle between the controls (sideways). */
const TOUCH_MID_COVER = 0.04;
/** Arena framing margin round the walls (world px): a tile each side, more below for feet and bars. */
const ARENA_MARGIN_X = 2 * T;
const ARENA_MARGIN_Y = 2.5 * T;
/** Share of the way a big arena (larger than the view) pulls the view toward its centre. */
const ARENA_LEAN = 0.3;
/** The boss arena stays framed while the hero is this close outside its walls (world px). */
const ARENA_STICK = 5 * T;
