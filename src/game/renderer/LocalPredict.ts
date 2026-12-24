// ==========================================
// Dungeon Mates — yerel kahramanın tahmini yürüyüşü ([predict])
//
// Sunucu hâlâ tek otorite: bu yalnız ÇİZİM. Kendi kahramanımızı sunucunun son
// gönderdiği konumdan (S) başlatıp sunucunun henüz uygulamadığı girdileri
// (`inputLog`) aynı yürüyüş koduyla (`shared/movement.ts`) yeniden oynatırız;
// tuş basıldığı karede kahraman yürür (eskiden ~100-170 ms gecikmeyle,
// arkadaşlar gibi araya sokulmuş geçmişten çiziliyordu: "ağır, takılıyor").
//
// Sürekli kalsın diye: yeni anlık görüntü gelince eski model ile yeni modelin
// bu andaki farkı `off`a eklenir ve `OFF_TAU_MS` ile söner; büyük sapma (ışınlanma,
// kat değişimi) anında kabul edilir. Takla (Q) da tahmin edilir: bekleme ve mana
// yetiyorsa basıldığı karede başlar, sunucunun eğrisiyle (`DODGE_SPEED_CURVE`)
// yürür; sunucu onaylayınca pencere onun tick'ine oturur, reddederse düzeltme
// yayı geri alır. Sersemleme, geri itme ve vuruş donması sırasında tahmin
// yapılmaz: son sunucu konumu hızıyla kısa süre ileri taşınır, geçiş yine `off`
// ile yumuşar. Bellek ayırmaz.
// ==========================================

import type { Direction, PlayerState, TileType } from '../../../shared/types';
import { CLASS_STATS } from '../../../shared/types';
import {
  DODGE_COOLDOWN_TICKS, DODGE_DURATION_TICKS, DODGE_MANA_COST, DODGE_SPEED_CURVE, DODGE_SPEED_MULT,
  PLAYER_BODY_RADIUS, PLAYER_KNOCKBACK, PLAYER_SPEED, SPRINT_SPEED_MULT, TICK_MS, TICK_RATE,
} from '../../../shared/constants';
import { bodyHitsWall, moveBody } from '../../../shared/movement';
import { inputLog } from '../inputLog';

/**
 * Correction spring (1/s, critically damped): the server walks in 50 ms steps,
 * so a start or stop differs from the smooth prediction by up to ~0.1 tile;
 * 15/s absorbs that in ~0.3 s at under 10% extra speed.
 */
const OFF_W = 15;
/** The same spring while the hero stands still (1/s): ~0.2 tile creeps in over ~1 s. */
const OFF_W_STILL = 3;
/** A correction larger than this (tiles) is a teleport: taken at once (unless it is a dash, below). */
const SNAP_TILES = 2;
/** [lunge-glide] Model jumps (tiles) in a swing's snapshot that are the melee step, not a correction. */
const LUNGE_MIN = 0.05;
const LUNGE_MAX = 0.65;
/**
 * [dash-glide] A server-side dash (Gölge Adımı 3,6 karo, Öfke Hücumu atılması) up to
 * this long (tiles) is not snapped: the drawn hero glides there over `GLIDE_MS`,
 * fast out and easing in. It used to jump in one frame, the camera trailing behind.
 */
const GLIDE_TILES = 5;
const GLIDE_MS = 120;
/** Longest stretch of input replayed (ms); beyond it the link is too poor to guess. */
const MAX_REPLAY_MS = 300;
/** Replay sub-step (ms): small enough that wall contact matches the server's. */
const SUB_MS = 8;
/** Fallback extrapolation of the last server position on its velocity (ms). */
const FALLBACK_EXTRAP_MS = 100;

/** How fast the tick-clock envelope sinks (ms per ms): 3 ms a second. */
const CLOCK_SINK = 0.003;

const SIZE = 128;

/** The roll moves for the curve's ticks; the pose and i-frames last the whole roll. */
const DODGE_MOVE_MS = DODGE_SPEED_CURVE.length * TICK_MS;
const DODGE_POSE_MS = DODGE_DURATION_TICKS * TICK_MS;
const DODGE_CD_MS = DODGE_COOLDOWN_TICKS * TICK_MS;

/** What the predictor reads of the local hero. */
export type PredictedHero = Pick<PlayerState, 'id' | 'class' | 'alive' | 'ghost' | 'dodging' | 'stunTicks'
  | 'knockbackTicks' | 'hitStopTicks' | 'sprinting' | 'position' | 'velocity' | 'inputSeq'
  | 'dodgeCooldownTicks' | 'mana' | 'facing'> & Partial<Pick<PlayerState, 'knockbackVx' | 'knockbackVy' | 'lastAttackTime'>>;

export class LocalPredictor {
  readonly out = { x: 0, y: 0 };
  private has = false;
  // Current base (latest snapshot)
  private sx = 0; private sy = 0; private ack = -1; private tS = 0; private arr = 0;
  private vx = 0; private vy = 0; private eligible = false;
  private tick = -1;
  private offX = 0; private offY = 0; private offVX = 0; private offVY = 0;
  private lastAckSeen = -1;
  /** Client send time that tick 0 would have taken (ms), see update(). */
  private clock = 0;
  private clockSet = false;
  /** Walking speed at full input (tiles/s), learnt from the server's velocity. */
  private unit = 0;
  private playerId = '';
  private mx = 0; private my = 0;
  private lastNow = 0;
  // [predict] The roll: input seq that carried it, client start time while only
  // predicted, the server tick that started it once confirmed, its direction.
  private dSeq = -1; private dT0 = 0; private dTick = -1; private dX = 0; private dY = 0;
  /** Newest input seq already looked at for a roll press. */
  private dScan = 0;
  /** The local hero is rolling now (pose), predicted or confirmed. */
  dodging = false;
  /** [dash-glide] Offset still to cover (tiles) at glide start, and its start time; gT0 < 0 = none. */
  private gX = 0; private gY = 0; private gT0 = -1;
  /** [predict-kb] The base's knockback (tiles/s) and its ticks left; kbN 0 = none. */
  private kbVx = 0; private kbVy = 0; private kbN = 0;
  /** [predict-kb] Hit-stop ticks left at the base: the walk and the push wait them out. */
  private hsN = 0;

  reset(): void {
    this.dSeq = -1; this.dTick = -1; this.dodging = false;
    this.gT0 = -1;
    this.has = false;
    this.tick = -1;
    this.offX = this.offY = this.offVX = this.offVY = 0;
    this.lastAckSeen = -1;
    this.unit = 0;
    this.clockSet = false;
  }

  /**
   * Where the local hero is drawn this frame (tiles) into `out`; false when
   * there is nothing to predict from (then the caller draws the snapshot).
   */
  update(p: PredictedHero, tick: number, tiles: TileType[][], arrivedAt: number, now: number, dtMs: number): boolean {
    if (p.id !== this.playerId) { this.reset(); this.playerId = p.id; }
    if (!tiles || tiles.length === 0) return false;
    if (this.unit <= 0) this.unit = (CLASS_STATS[p.class]?.speed ?? 1) * PLAYER_SPEED;

    if (tick !== this.tick) {
      const first = this.tick < 0 || tick < this.tick;
      if (tick < this.tick) { this.clockSet = false; this.lastAckSeen = -1; } // new room / run
      // Where the old base (old speed unit included) puts the hero now: the
      // jump to the new base is absorbed against exactly this.
      let ox = 0, oy = 0;
      if (this.has && !first) { this.model(now, tiles); ox = this.mx; oy = this.my; }
      this.tick = tick;
      this.sx = p.position.x; this.sy = p.position.y;
      this.vx = (p.velocity?.x ?? 0) * TICK_RATE; this.vy = (p.velocity?.y ?? 0) * TICK_RATE;
      this.arr = arrivedAt;
      this.ack = p.inputSeq ?? -1;
      // The server has used the roll input: it either rolls (the window moves to
      // its tick) or it refused (cooldown/mana we could not see): drop the guess.
      if (this.dSeq >= 0 && this.dTick < 0 && this.ack >= this.dSeq) {
        if (p.dodging) this.dTick = tick; else this.dSeq = -1;
      }
      // [predict-kb] (10 Ara 2026, sahibi: "bir engelle karşılaşınca takılıyor gibi sonra ışınlanıyor"): a
      // push from a hit is predicted on top of the walk (the server walks during it too); it used to stop the
      // prediction and arrive as 20 Hz jumps. A glide (knockback ticks with no push: Gölge Adımı) still holds.
      const kbT = p.knockbackTicks ?? 0;
      const kbx = p.knockbackVx ?? 0, kby = p.knockbackVy ?? 0;
      const pushed = kbT > 0 && (kbx !== 0 || kby !== 0);
      this.kbN = pushed ? kbT : 0; this.kbVx = kbx; this.kbVy = kby;
      // The hit-stop freeze is predicted too: nothing moves until its ticks are over.
      this.hsN = Math.max(0, p.hitStopTicks ?? 0);
      this.eligible = p.alive && !p.ghost && (!p.dodging || this.dTick >= 0) && p.stunTicks <= 0
        && (kbT <= 0 || pushed) && this.ack >= 0;
      const ai = this.find(this.ack);
      if (ai < 0) this.eligible = false;
      if (ai >= 0 && this.ack !== this.lastAckSeen) {
        // First snapshot applying this input: one sample of the tick clock.
        const c = inputLog.t[ai] - tick * TICK_MS;
        if (!this.clockSet || c > this.clock) { this.clock = c; this.clockSet = true; }
        this.lastAckSeen = this.ack;
      }
      // Learn the speed unit from what the server actually did with the acked input.
      if (this.eligible && ai >= 0 && !p.dodging) {
        const ix = inputLog.dx[ai], iy = inputLog.dy[ai];
        const m = Math.sqrt(ix * ix + iy * iy);
        const sp = Math.sqrt(this.vx * this.vx + this.vy * this.vy);
        if (m > 0.2 && sp > 0.01) {
          const mag = Math.min(1, m);
          const u = sp / (mag * (p.sprinting ? SPRINT_SPEED_MULT : 1));
          if (u > 0.3 && u < 20) this.unit = u;
        }
      }
      // Client time the snapshot stands for. The server walks the newest input
      // it holds once per tick; tick T took every input sent before
      // T·TICK_MS + clock (client clock). `clock` is the upper envelope of
      // "send time − first tick that used it", so it settles on the latest send
      // that still makes a tick. (Counting from the acked input's send time
      // walked part of a tick twice: inputs go out every ~45 ms, ticks every
      // 50 ms, and the hero surged on starting and slid back on stopping.)
      if (ai >= 0) {
        this.tS = tick * TICK_MS + this.clock;
        if (this.tS < inputLog.t[ai]) this.tS = inputLog.t[ai];
        const nx = this.findNext(this.ack);
        if (nx >= 0 && this.tS > inputLog.t[nx]) this.tS = inputLog.t[nx];
        if (this.tS > now) this.tS = now;
      } else {
        this.tS = now;
      }
      if (first || !this.has) {
        this.offX = this.offY = this.offVX = this.offVY = 0;
      } else {
        // Keep the drawn hero where it was: absorb the model jump.
        this.model(now, tiles);
        this.offX += ox - this.mx;
        this.offY += oy - this.my;
        // [lunge-glide] A melee swing's step into the hit (0.12 tile, finisher ≤0.5) lands in the snapshot of
        // the swing's tick: it glides in like a dash instead of creeping in on the standing-still spring (~1 s).
        const lunge = p.lastAttackTime === tick && (p.class === 'warrior' || p.class === 'rogue')
          && this.offX * this.offX + this.offY * this.offY > LUNGE_MIN * LUNGE_MIN
          && this.offX * this.offX + this.offY * this.offY <= LUNGE_MAX * LUNGE_MAX;
        if (lunge) {
          this.gX = this.offX + this.glideLeft(now, 0); this.gY = this.offY + this.glideLeft(now, 1); this.gT0 = now;
          this.offX = this.offY = 0;
        } else if (Math.abs(this.offX) > SNAP_TILES || Math.abs(this.offY) > SNAP_TILES) {
          // A dash-length jump glides from where the hero is drawn; longer is a teleport.
          const gx = this.offX + this.glideLeft(now, 0), gy = this.offY + this.glideLeft(now, 1);
          if (gx * gx + gy * gy <= GLIDE_TILES * GLIDE_TILES) { this.gX = gx; this.gY = gy; this.gT0 = now; } else this.gT0 = -1;
          this.offX = this.offY = this.offVX = this.offVY = 0;
        }
      }
      this.has = true;
    }

    // The envelope sinks slowly, so it follows a link that got slower.
    this.clock -= dtMs * CLOCK_SINK;
    this.lastNow = now;
    this.scanRoll(p);
    if (this.dSeq >= 0) {
      const ws = this.rollStart();
      this.dodging = now >= ws && now < ws + DODGE_POSE_MS;
    } else {
      this.dodging = false;
    }
    this.model(now, tiles);
    // Critically damped: a correction eases in and out instead of adding a
    // sudden burst of speed (an exponential decay surged ~20% for a few frames).
    // While the hero stands still it is absorbed slowly: the server walks in
    // whole ticks, so a stop can land up to a tick short, and a quick spring
    // dragged the hero visibly backwards after every stop.
    let moving = false;
    if (inputLog.n > 0) { const i = inputLog.at(0); moving = Math.abs(inputLog.dx[i]) + Math.abs(inputLog.dy[i]) > 0.1; }
    // A roll moves the hero whatever the stick says: correct at walking pace,
    // and a little past its end (the server's last roll tick lands then).
    if (this.dSeq >= 0 && now < this.rollStart() + DODGE_POSE_MS + TICK_MS * 4) moving = true;
    const w = moving ? OFF_W : OFF_W_STILL;
    let left = Math.min(dtMs, 100) * 0.001;
    while (left > 0) {
      const h = left > 0.008 ? 0.008 : left;
      this.offVX += (-w * w * this.offX - 2 * w * this.offVX) * h;
      this.offVY += (-w * w * this.offY - 2 * w * this.offVY) * h;
      this.offX += this.offVX * h;
      this.offY += this.offVY * h;
      left -= h;
    }
    if (Math.abs(this.offX) < 1e-4 && Math.abs(this.offVX) < 1e-3) this.offX = this.offVX = 0;
    if (Math.abs(this.offY) < 1e-4 && Math.abs(this.offVY) < 1e-3) this.offY = this.offVY = 0;
    this.out.x = this.mx + this.offX + this.glideLeft(now, 0);
    this.out.y = this.my + this.offY + this.glideLeft(now, 1);
    return true;
  }

  /**
   * [hitstop-hold] After a freeze frame the clock has run on (30-170 ms) while nothing was drawn: the model
   * lands that far ahead in one frame. Keep the drawn hero where it stood and let the spring take up the gap.
   */
  absorbJump(prevX: number, prevY: number): void {
    const dx = this.out.x - prevX, dy = this.out.y - prevY;
    if (dx * dx + dy * dy > 1) return; // a real teleport stays a teleport
    this.offX -= dx; this.offY -= dy;
    this.out.x = prevX; this.out.y = prevY;
  }

  /** [dash-glide] Part of the glide offset still left at `now` on axis 0 (x) / 1 (y). */
  private glideLeft(now: number, axis: number): number {
    if (this.gT0 < 0) return 0;
    const u = (now - this.gT0) / GLIDE_MS;
    if (u >= 1) { this.gT0 = -1; return 0; }
    const k = 1 - u;
    const left = k * k * k; // 1 - easeOutCubic
    return (axis === 0 ? this.gX : this.gY) * left;
  }

  /** Model position at `now` from the current base into mx/my. */
  private model(now: number, tiles: TileType[][]): void {
    const sx = this.sx, sy = this.sy;
    if (!this.eligible) {
      const span = Math.max(0, Math.min(FALLBACK_EXTRAP_MS, now - this.arr)) * 0.001;
      this.mx = sx + this.vx * span;
      this.my = sy + this.vy * span;
      return;
    }
    const ack = this.ack;
    const ws = this.dSeq >= 0 ? this.rollStart() : 1e18;
    const we = ws + DODGE_MOVE_MS;
    let t = this.tS;
    if (now - t > MAX_REPLAY_MS) t = now - MAX_REPLAY_MS;
    if (t < this.tS + this.hsN * TICK_MS) t = this.tS + this.hsN * TICK_MS;
    const pos = this.pos;
    pos.x = sx; pos.y = sy;
    const tFree = this.tS + this.hsN * TICK_MS;
    if (this.kbN > 0) this.knock(tiles, pos, now - tFree);
    // Walk the log oldest → newest from the acked input on.
    const n = inputLog.n;
    let started = false;
    for (let kk = n - 1; kk >= 0; kk--) {
      const i = inputLog.at(kk);
      const seq = inputLog.seq[i];
      if (seq < ack) continue;
      // Interval this input was in force: [max(its send, t), next send or now)
      const nextK = kk - 1;
      const end = nextK >= 0 ? Math.min(now, inputLog.t[inputLog.at(nextK)]) : now;
      const start = started ? Math.max(t, inputLog.t[i]) : t;
      started = true;
      if (end <= start) continue;
      let dx = inputLog.dx[i], dy = inputLog.dy[i];
      const m = Math.sqrt(dx * dx + dy * dy);
      if (m > 1) { dx /= m; dy /= m; }
      const moving = Math.abs(dx) > 0.1 || Math.abs(dy) > 0.1;
      const speed = this.unit * (inputLog.sprint[i] && moving ? SPRINT_SPEED_MULT : 1);
      // Walk before the roll, roll (its own direction, sprint off), walk after.
      const b = end < ws ? end : ws;
      if (m >= 1e-3 && b > start) this.walk(tiles, pos, dx, dy, speed, start, b);
      const ra = start > ws ? start : ws, rb = end < we ? end : we;
      if (rb > ra) this.roll(tiles, pos, ws, ra, rb);
      const wa = start > we ? start : we;
      if (m >= 1e-3 && end > wa) this.walk(tiles, pos, dx, dy, speed, wa, end);
    }
    this.mx = pos.x; this.my = pos.y;
  }

  /** [predict-kb] The push's ticks after the base, `el` ms of them (the server's per-tick decay and wall stop). */
  private knock(tiles: TileType[][], pos: { x: number; y: number }, el: number): void {
    let vx = this.kbVx, vy = this.kbVy;
    for (let i = 0; i < this.kbN; i++) {
      const part = (el - i * TICK_MS) / TICK_MS;
      if (part <= 0) break;
      const f = (part > 1 ? 1 : part) / TICK_RATE;
      const nx = pos.x + vx * f;
      if (!bodyHitsWall(tiles, nx, pos.y, PLAYER_BODY_RADIUS)) pos.x = nx; else vx = 0;
      const ny = pos.y + vy * f;
      if (!bodyHitsWall(tiles, pos.x, ny, PLAYER_BODY_RADIUS)) pos.y = ny; else vy = 0;
      vx *= PLAYER_KNOCKBACK.decay; vy *= PLAYER_KNOCKBACK.decay;
      if (Math.abs(vx) < PLAYER_KNOCKBACK.min) vx = 0;
      if (Math.abs(vy) < PLAYER_KNOCKBACK.min) vy = 0;
    }
  }

  /** Walk [a, b) ms in SUB_MS steps. */
  private walk(tiles: TileType[][], pos: { x: number; y: number }, dx: number, dy: number, speed: number, a: number, b: number): void {
    let span = b - a;
    while (span > 0) {
      const h = span > SUB_MS ? SUB_MS : span;
      moveBody(tiles, pos, dx, dy, speed * h * 0.001, PLAYER_BODY_RADIUS);
      span -= h;
    }
  }

  /** Roll over [a, b) ms of a roll that starts at `ws`: the server's per-tick speed curve. */
  private roll(tiles: TileType[][], pos: { x: number; y: number }, ws: number, a: number, b: number): void {
    let t = a;
    // Integer tick index, advanced at each boundary (a float floor() at the
    // boundary could hand back the same tick forever).
    let k = Math.max(0, Math.floor((a - ws) / TICK_MS));
    let edge = ws + (k + 1) * TICK_MS;
    while (t < b && k < DODGE_SPEED_CURVE.length) {
      // Never cross a tick boundary inside one step: each tick has its own speed.
      const stop = edge < b ? edge : b;
      let h = stop - t; if (h > SUB_MS) h = SUB_MS;
      if (h > 1e-9) {
        moveBody(tiles, pos, this.dX, this.dY, this.unit * DODGE_SPEED_MULT * DODGE_SPEED_CURVE[k] * h * 0.001, PLAYER_BODY_RADIUS);
        t += h;
      }
      if (t >= edge - 1e-9) { t = edge; k++; edge += TICK_MS; }
      else if (h <= 1e-9) break;
    }
  }

  /** Client time the current roll starts (ms): the server's tick once confirmed. */
  private rollStart(): number {
    return this.dTick >= 0 ? (this.dTick - 1) * TICK_MS + this.clock : this.dT0;
  }

  /**
   * A roll press the server has not answered yet: start it now if the server will
   * surely take it (cooldown over by our clock, mana enough, free to move).
   */
  private scanRoll(p: PredictedHero): void {
    if (inputLog.n === 0) return;
    const newest = inputLog.seq[inputLog.at(0)];
    if (newest <= this.dScan) return;
    let found = -1;
    for (let k = 0; k < inputLog.n; k++) {
      const i = inputLog.at(k);
      if (inputLog.seq[i] <= this.dScan) break;
      if (inputLog.dodge[i]) found = i; // oldest new press wins
    }
    this.dScan = newest;
    if (found < 0) return;
    if (!p.alive || p.ghost || p.stunTicks > 0 || p.mana < DODGE_MANA_COST) return;
    const t = inputLog.t[found];
    if (this.dSeq >= 0 && t < this.rollStart() + DODGE_CD_MS - TICK_MS) return; // our own last roll
    if (p.dodgeCooldownTicks > 0 && this.arr + p.dodgeCooldownTicks * TICK_MS > t + TICK_MS) return;
    let dx = inputLog.dx[found], dy = inputLog.dy[found];
    const m = Math.sqrt(dx * dx + dy * dy);
    if (m > 1) { dx /= m; dy /= m; }
    if (Math.abs(dx) <= 0.1 && Math.abs(dy) <= 0.1) {
      dx = p.facing === 'left' ? -1 : p.facing === 'right' ? 1 : 0;
      dy = p.facing === 'up' ? -1 : p.facing === 'down' ? 1 : 0;
    }
    // From the press itself: starting it earlier (where the server's tick really
    // begins) made the first frame leap.
    this.dSeq = inputLog.seq[found]; this.dT0 = t; this.dTick = -1; this.dX = dx; this.dY = dy;
  }

  private readonly pos = { x: 0, y: 0 };

  /**
   * How many server ticks after the latest snapshot an input sent now gets
   * used (from the tick clock): the snapshot is half a round trip old and the
   * input takes the other half. 0 when not predicting.
   */
  ticksAhead(): number {
    if (!this.has || !this.eligible) return 0;
    const d = (this.lastNow - this.tS) / TICK_MS;
    return d > 0 ? d : 0;
  }

  /** Facing from the newest sent input (server rule), or null when standing / not predicting. */
  get facing(): Direction | null {
    if (!this.eligible || inputLog.n === 0) return null;
    const i = inputLog.at(0);
    const dx = inputLog.dx[i], dy = inputLog.dy[i];
    if (Math.abs(dx) <= 0.1 && Math.abs(dy) <= 0.1) return null;
    if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? 'right' : 'left';
    return dy > 0 ? 'down' : 'up';
  }

  /** Ring index of the logged input `seq`, or -1. */
  private find(seq: number): number {
    if (seq < 0) return -1;
    for (let k = 0; k < inputLog.n; k++) {
      const i = inputLog.at(k);
      if (inputLog.seq[i] === seq) return i;
      if (inputLog.seq[i] < seq) return -1;
    }
    return -1;
  }

  /** Ring index of the input sent right after `seq`, or -1. */
  private findNext(seq: number): number {
    let best = -1;
    for (let k = 0; k < inputLog.n && k < SIZE; k++) {
      const i = inputLog.at(k);
      if (inputLog.seq[i] <= seq) break;
      best = i;
    }
    return best;
  }
}
