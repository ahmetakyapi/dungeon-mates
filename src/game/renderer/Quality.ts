// ==========================================
// Dungeon Mates — kalite kademesi: cihaz tahmini + ölçülen kareye uyum
//
// Two parts:
//
// 1. `estimateTier()` — a starting tier from what the browser tells about the
//    device (cores, memory where reported, phone or not, screen size, iOS).
//    It only has to be close: the governor corrects it within seconds.
//
// 2. `QualityGovernor` — watches presented frames (the gap between drawn
//    frames is the ground truth: with a GPU canvas the draw calls return at
//    once and the real cost shows up as late frames, not script time) and the
//    renderer's own script time, in one-second windows:
//      - down: two bad windows in a row (a fifth of frames late, or the
//        average gap a quarter over budget); one window if it is 1.7× over;
//      - up: several calm windows in a row with the script time well under the
//        next tier's budget. A tier that is left again soon after an upgrade
//        counts as a failed try: the wait before the next try doubles, and
//        after two failures that tier is not tried again this session;
//      - after any change the next window and a half are ignored (re-baking
//        chunks and heroes at the new density is a one-off cost), and so are
//        single hitches over 250 ms (a tab switch, a GC, a bake).
//    It never flaps: every change needs a full window of evidence and the
//    upgrade bar sits far above the downgrade bar.
//
//    Recovery (hysteresis): a crowd that forced a drop must not pin the tier
//    for the session. After a downgrade the first full window at the lower
//    tier records its script cost as the "crowd baseline"; once the load falls
//    well under it (the fight ended) the climb counts as calm even when the
//    absolute bar is not met. Failed tries are forgotten one at a time after
//    a long calm stretch (FAIL_FORGET_MS), so a blocked tier is tried again.
// ==========================================

export type QualityTier = 'low' | 'medium' | 'high';
const ORDER: readonly QualityTier[] = ['low', 'medium', 'high'];

type NavigatorHints = Navigator & { deviceMemory?: number; userAgentData?: { mobile?: boolean } };

/** A starting tier for this device. */
export function estimateTier(isMobile: boolean): QualityTier {
  if (typeof navigator === 'undefined') return isMobile ? 'medium' : 'high';
  const nav = navigator as NavigatorHints;
  const cores = nav.hardwareConcurrency || 4;
  const mem = nav.deviceMemory; // Chromium only; undefined on Safari/Firefox
  const ua = nav.userAgent || '';
  const iOS = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && nav.maxTouchPoints > 1);
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  const scr = typeof screen !== 'undefined' ? screen.width * screen.height * dpr * dpr : 0;
  if (isMobile) {
    // Phones: low-memory or few-core Androids start low; iPhones (no memory
    // hint, fast GPUs) and roomy Androids start medium. High is earned.
    if (iOS) return 'medium';
    if ((mem !== undefined && mem <= 3) || cores <= 4) return 'low';
    return 'medium';
  }
  if (cores <= 2 || (mem !== undefined && mem <= 2)) return 'low';
  // [fps] Start a notch lower: high is earned by the governor (it climbs in a
  // few calm seconds) instead of a mid-range laptop starting there and
  // stuttering through the first fight before it gives way.
  if (cores < 8 || (mem !== undefined && mem <= 4)) return 'medium';
  // Very large screens fill more pixels per frame at the same tier.
  if (scr > 3840 * 2160 && cores < 8) return 'medium';
  return 'high';
}

const WINDOW_MS = 1000;
const SETTLE_MS = 1500;
const HITCH_MS = 250;
/**
 * [slow-device] (10 Ara 2026, sahibi: "her cihazda çalışabilir ve kusursuz takılmadan olmalı") A gap over
 * HITCH_MS is a one-off (GC, bake, tab switch) only while it stands alone: this many in a row are the
 * device's frame rate (six was tried: the slow phone then adapted seconds later, mid-fight). A 4-8 fps phone used
 * to have every frame thrown away as a hitch, so the governor never saw a window and the tier never moved.
 */
const HITCH_RUN = 3;
/** At a few frames a second a window closes on time even with fewer than ten frames. */
const SLOW_WINDOW_MS = 2000;
const SLOW_WINDOW_FRAMES = 3;
const FAIL_WINDOW_MS = 15000;
const BASE_UP_WINDOWS = 5;
/** A failed upgrade is forgotten after this long without a new failure. */
const FAIL_FORGET_MS = 45000;
/** Load must fall under this share of the crowd baseline to count as recovered. */
const RECOVER_SHARE = 0.62;
/** A window is bad past this share of late frames or this average gap (× the target gap). */
const BAD_LATE_SHARE = 0.2;
const BAD_GAP = 1.25;
/** One window this far over the target gap drops a tier at once (~35 fps against a 60 Hz target). */
const SEVERE_GAP = 1.7;

export class QualityGovernor {
  tier: QualityTier;
  /**
   * [low-floor] (10 Ara 2026, sahibi: "oyun düşük cihazlarda da akıcı olsun") One step under low: a dense
   * phone still struggling at the bottom tier draws its frame at 1× instead of 2× (a quarter of the pixels;
   * the bench showed raster, not script, as the cost there). Cleared again after the calm windows a climb needs.
   */
  lowFloor = false;
  private locked = false;
  private winStart = 0;
  private frames = 0;
  private late = 0;
  private gapSum = 0;
  private costSum = 0;
  private expectedSum = 0;
  private badWindows = 0;
  private goodWindows = 0;
  private hitchRun = 0;
  private settleUntil = 0;
  private upgradedAt = -1e9;
  private upgradedTo: QualityTier | null = null;
  private readonly fails: Record<QualityTier, number> = { low: 0, medium: 0, high: 0 };
  private readonly failAt: Record<QualityTier, number> = { low: 0, medium: 0, high: 0 };
  /** Script cost of the first full window after a downgrade (0: none yet / not dropped). */
  private dropBaseline = 0;
  private awaitBaseline = false;
  /** Highest tier this device may reach (e.g. high disabled on phones). */
  private readonly ceiling: number;

  constructor(initial: QualityTier, ceiling: QualityTier = 'high') {
    this.tier = initial;
    this.ceiling = ORDER.indexOf(ceiling);
  }

  lock(tier: QualityTier | null): void {
    this.locked = tier !== null;
    if (tier) this.tier = tier;
    this.lowFloor = false;
  }

  /** The renderer changed tier on its own (manual setting): start fresh. */
  reset(now: number): void {
    this.settleUntil = now + SETTLE_MS;
    this.badWindows = 0;
    this.goodWindows = 0;
    this.winStart = 0;
    this.hitchRun = 0;
  }

  /**
   * One drawn frame: its script cost, the gap since the previous drawn frame
   * and the gap the tier aims for (the frame cap or the refresh period).
   * Returns the new tier when it changes.
   */
  sample(costMs: number, gapMs: number, expectedMs: number, now: number): QualityTier | null {
    if (this.locked) return null;
    if (now < this.settleUntil) { this.winStart = 0; return null; }
    if (this.winStart === 0) {
      this.winStart = now;
      this.frames = 0; this.late = 0; this.gapSum = 0; this.costSum = 0; this.expectedSum = 0;
      return null;
    }
    if (gapMs > HITCH_MS) {
      if (++this.hitchRun < HITCH_RUN) return null;
    } else this.hitchRun = 0;
    this.frames++;
    this.gapSum += gapMs;
    this.costSum += costMs;
    this.expectedSum += expectedMs;
    if (gapMs > expectedMs * 1.6) this.late++;
    const span = now - this.winStart;
    if (span < WINDOW_MS || (this.frames < 10 && (span < SLOW_WINDOW_MS || this.frames < SLOW_WINDOW_FRAMES))) return null;

    const avgGap = this.gapSum / this.frames;
    const avgCost = this.costSum / this.frames;
    const expected = this.expectedSum / this.frames;
    const lateShare = this.late / this.frames;
    this.winStart = now;
    this.frames = 0; this.late = 0; this.gapSum = 0; this.costSum = 0; this.expectedSum = 0;

    if (this.awaitBaseline) { this.dropBaseline = avgCost; this.awaitBaseline = false; }
    for (let k = 0; k < ORDER.length; k++) {
      const t = ORDER[k];
      if (this.fails[t] > 0 && now - this.failAt[t] > FAIL_FORGET_MS) { this.fails[t]--; this.failAt[t] = now; }
    }

    const idx = ORDER.indexOf(this.tier);
    // [perf] Drops come sooner than they used to (a quarter late / a third
    // over / 2.2× for a one-window drop): a phone fight sat at 15-20 fps for
    // seconds before the tier gave way.
    const bad = lateShare > BAD_LATE_SHARE || avgGap > expected * BAD_GAP;
    const severe = avgGap > expected * SEVERE_GAP;
    if (bad) {
      this.goodWindows = 0;
      this.badWindows++;
      if (idx === 0 && !this.lowFloor && (severe || this.badWindows >= 2)) {
        this.lowFloor = true;
        this.badWindows = 0;
        this.settleUntil = now + SETTLE_MS;
        this.winStart = 0;
        return null;
      }
      if (idx > 0 && (severe || this.badWindows >= 2)) {
        if (this.upgradedTo === this.tier && now - this.upgradedAt < FAIL_WINDOW_MS) {
          this.fails[this.tier]++;
          this.failAt[this.tier] = now;
        }
        this.awaitBaseline = true;
        this.dropBaseline = 0;
        return this.change(ORDER[idx - 1], now);
      }
      return null;
    }
    this.badWindows = 0;
    if (idx >= this.ceiling && !this.lowFloor) return null;
    const next = ORDER[Math.min(idx + 1, ORDER.length - 1)];
    // The next tier fills ~2.25× the pixels (density 2 → 3) or turns effects
    // on: only climb with plenty of headroom, measured on the late-frame side
    // as well as on script time.
    // The script budget of the tier above: the low tier runs under a 30 fps
    // cap, the next one aims at the refresh rate (half the gap).
    const budget = this.tier === 'low' && expected > 25 ? expected * 0.5 : expected;
    const recovered = this.dropBaseline > 0 && avgCost < this.dropBaseline * RECOVER_SHARE && avgCost < budget * 0.4;
    const calm = lateShare < 0.04 && avgGap < expected * 1.12 && (avgCost < budget * 0.3 || recovered);
    if (!calm) { this.goodWindows = 0; return null; }
    this.goodWindows++;
    if (this.lowFloor) {
      // Climb out of the floor step first, with the same patience as a tier climb.
      if (this.goodWindows < BASE_UP_WINDOWS) return null;
      this.lowFloor = false;
      this.goodWindows = 0;
      this.settleUntil = now + SETTLE_MS;
      this.winStart = 0;
      return null;
    }
    if (this.fails[next] >= 2) return null;
    if (this.goodWindows < BASE_UP_WINDOWS * (1 << this.fails[next])) return null;
    this.upgradedAt = now;
    this.upgradedTo = next;
    this.dropBaseline = 0;
    return this.change(next, now);
  }

  private change(tier: QualityTier, now: number): QualityTier {
    this.tier = tier;
    this.badWindows = 0;
    this.goodWindows = 0;
    this.settleUntil = now + SETTLE_MS;
    this.winStart = 0;
    return tier;
  }
}
