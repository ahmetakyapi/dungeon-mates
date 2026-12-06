// ==========================================================================
// Boss açıkları — oku → kaç → cezalandır.
//
// İki kaynak, tek sonuç (boss yerinde sallanır, saati durur, fazladan hasar
// alır; sayılar shared/bosses.ts → BOSS_POISE):
//   - Yorgunluk: büyük bir hamle bitince (şekiller yere indikten sonra) kısa
//     bir pencere. Hamle, boss'un saatlerinden birinin yeniden kurulmasından
//     (imza ve faz hamleleri), bekleyen alan saldırısının çözülmesinden, zincir
//     hücumun bitmesinden ya da Selvira'nın inişinden anlaşılır — her boss'un
//     kendi dosyasına dokunmadan.
//   - Denge kırılması: ağırlıklı etkin hasar çubuğu doldurur (Bitiriş/Odak en
//     çok). Dolunca daha uzun ve daha sert bir pencere; çubuk her seferinde büyür.
//
// Monster.ts yalnız üç kanca çağırır (`[boss-poise]` etiketli): her tick
// `bossPoiseTick`, hasarda `bossPoiseDamageMult` + `bossPoiseHit`.
// ==========================================================================
import {
  BOSS_POISE,
  bossExposedMult,
  isDesperationPhase,
  isMiniBoss,
  TELEGRAPH_NONE,
  type MonsterType,
} from '../../shared/types';
import { endAttack, type MonsterContext } from './MonsterAI';

export type BossPoiseState = {
  /** Dolan denge (etkin hasar birimi) ve çubuğun boyu. */
  fill: number;
  max: number;
  breaks: number;
  /** Son vuruştan beri geçen tick (boşalma için). */
  sinceHit: number;
  /** Kırılmadan sonra çubuğun dolmadığı tick. */
  immune: number;
  /** Bekleyen yorgunluk (−1 yok) ve son pencereden beri geçen tick. */
  exhaustIn: number;
  sinceWindow: number;
  exposed: 'exhaust' | 'break' | undefined;
  /** Sıradaki vuruşun ağırlığı (WeaponEffects Bitiriş için koyar; bir vuruşta tüketilir). */
  nextWeight: number;
  // Hamle sezicileri: önceki tick'teki saatler ve durumlar.
  clocks: number[];
  hadAoe: boolean;
  /** A player stood in or near the pending AoE at some point while it was armed. */
  aoeNear: boolean;
  charging: boolean;
  hidden: boolean;
};

type PlayerRef = { position: { x: number; y: number }; alive: boolean };

/** Nearest living player's squared distance to (x, y) — no allocation. */
function nearestSq(players: ReadonlyArray<PlayerRef>, x: number, y: number): number {
  let best = Infinity;
  for (const pl of players) {
    if (!pl.alive) continue;
    const dx = pl.position.x - x;
    const dy = pl.position.y - y;
    const d = dx * dx + dy * dy;
    if (d < best) best = d;
  }
  return best;
}

/** Boss hamlelerinin saatleri: biri yeniden kurulduysa büyük bir hamle çıktı. */
type ClockHost = MonsterContext & {
  sigCd: number; sigCd2: number; sigCd3: number;
  phaseShiftTicks: number; desperate: boolean;
  state: MonsterContext['state'] & { exposed?: 'exhaust' | 'break'; poise?: number };
};

const CLOCK_COUNT = 5;

function readClocks(m: ClockHost, out: number[]): void {
  out[0] = m.sigCd; out[1] = m.sigCd2; out[2] = m.sigCd3;
  out[3] = m.abilityCd2; out[4] = m.abilityCd3;
}

export function createBossPoise(m: ClockHost): BossPoiseState {
  const frac = isMiniBoss(m.state.type as MonsterType) ? BOSS_POISE.miniPoiseFrac : BOSS_POISE.poiseFrac;
  const clocks = new Array<number>(CLOCK_COUNT).fill(0);
  readClocks(m, clocks);
  return {
    fill: 0, max: Math.max(1, m.state.maxHp * frac), breaks: 0, sinceHit: 0, immune: 0,
    exhaustIn: -1, sinceWindow: BOSS_POISE.exhaustGapTicks, exposed: undefined, nextWeight: 0,
    clocks, hadAoe: false, aoeNear: false, charging: false, hidden: false,
  };
}

function windowMult(m: ClockHost): number {
  return m.desperate || isDesperationPhase(m.state.type as MonsterType, m.state.bossPhase)
    ? BOSS_POISE.desperationWindowMult : 1;
}

/** Can the boss be opened right now? Not mid-roar, not off the floor. */
function canOpen(m: ClockHost): boolean {
  return m.state.alive && m.phaseShiftTicks <= 0 && !m.hidden && m.state.hp > 0;
}

/** Put the boss on its heels: drop whatever it was doing and reel. */
function open(m: ClockHost, p: BossPoiseState, kind: 'exhaust' | 'break', ticks: number): void {
  if (m.state.attackPhase !== 'idle') endAttack(m, 0);
  m.pendingAoe = null;
  m.castTicks = 0;
  m.chargeTimer = 0;
  m.flameChargeTimer = 0;
  m.state.telegraphKind = TELEGRAPH_NONE;
  m.state.attackProgress = 0;
  m.state.velocity.x = 0;
  m.state.velocity.y = 0;
  m.state.staggerTicks = Math.max(m.state.staggerTicks, ticks);
  p.exposed = kind;
  p.exhaustIn = -1;
  p.sinceWindow = 0;
}

function schedule(p: BossPoiseState, delay: number): void {
  if (p.exposed || p.sinceWindow < BOSS_POISE.exhaustGapTicks) return;
  p.exhaustIn = p.exhaustIn < 0 ? delay : Math.min(p.exhaustIn, delay);
}

/**
 * Every tick, before the clocks run (Monster.step). Detects the end of a big
 * move, counts the window down, drains an idle poise bar and mirrors the
 * state for the client.
 */
export function bossPoiseTick(m: ClockHost, p: BossPoiseState, players: ReadonlyArray<PlayerRef>): void {
  // The roar beat wins: a phase change closes any window.
  if (m.phaseShiftTicks > 0 && p.exposed) {
    p.exposed = undefined;
    m.state.staggerTicks = 0;
  }
  if (p.exposed && m.state.staggerTicks <= 0) p.exposed = undefined;
  p.sinceWindow += 1;
  p.sinceHit += 1;
  if (p.immune > 0) p.immune -= 1;
  if (p.sinceHit > BOSS_POISE.decayDelayTicks && p.fill > 0) {
    p.fill = Math.max(0, p.fill - p.max * BOSS_POISE.decayPerTick);
  }

  // Move detection (no allocation: the clock array is reused).
  let moved = false;
  const c = p.clocks;
  const s0 = m.sigCd; const s1 = m.sigCd2; const s2 = m.sigCd3;
  const a2 = m.abilityCd2; const a3 = m.abilityCd3;
  if (s0 > c[0] || s1 > c[1] || s2 > c[2] || a2 > c[3] || a3 > c[4]) moved = true;
  readClocks(m, c);
  // Slams, novas, spins and breaths are telegraphed AoEs: their window opens when the AoE lands.
  // A window is earned: the move must have been thrown at someone. A boss with
  // nobody near (idle, or poked from far away) never opens on its own.
  const near = nearestSq(players, m.state.position.x, m.state.position.y);
  const engaged = m.aiState !== 'idle' && near <= BOSS_POISE.engageRange * BOSS_POISE.engageRange;
  const aoe = m.pendingAoe !== null;
  if (aoe && !p.hadAoe) p.aoeNear = false;
  if (aoe) {
    const reach = m.pendingAoe!.radius + BOSS_POISE.aoeNearMargin;
    if (near <= reach * reach) p.aoeNear = true;
  }
  const aoeLanded = p.hadAoe && !aoe && p.aoeNear;
  p.hadAoe = aoe;
  const charging = m.flameChargeTimer > 0 || m.castTicks > 0;
  const chargeDone = p.charging && !charging && m.state.type === 'boss_flame_knight';
  p.charging = charging;
  const landed = p.hidden && !m.hidden;
  p.hidden = m.hidden;

  if (!p.exposed && canOpen(m)) {
    if (moved && engaged) schedule(p, BOSS_POISE.signatureDelayTicks);
    if (aoeLanded || ((chargeDone || landed) && engaged)) schedule(p, BOSS_POISE.exhaustDelayTicks);
    // Nobody left to have dodged it: a pending window lapses.
    if (!engaged && p.exhaustIn >= 0 && !aoeLanded) p.exhaustIn = -1;
    if (p.exhaustIn >= 0) {
      p.exhaustIn -= 1;
      if (p.exhaustIn <= 0) open(m, p, 'exhaust', Math.round(BOSS_POISE.exhaustTicks * windowMult(m)));
    }
  }

  m.state.exposed = p.exposed;
  const ratio = p.fill / p.max;
  m.state.poise = ratio > 0.01 ? Math.round(ratio * 100) / 100 : undefined;
}

/** Damage taken multiplier while the boss is open. */
export function bossPoiseDamageMult(p: BossPoiseState | null): number {
  return p ? bossExposedMult(p.exposed) : 1;
}

/**
 * After a hit landed (effective damage). Only hits with a source fill the bar
 * — burns and poison ticks wear a boss down, they do not knock it over.
 */
export function bossPoiseHit(
  m: ClockHost, p: BossPoiseState, effective: number,
  severity: 'normal' | 'crit' | 'heavy', sourced: boolean,
): void {
  // A finisher that also crits (the Odak finisher is a sure crit) weighs most.
  const weight = p.nextWeight > 0 ? p.nextWeight * (severity === 'crit' ? BOSS_POISE.weightCrit : 1)
    : severity === 'heavy' ? BOSS_POISE.weightHeavy
    : severity === 'crit' ? BOSS_POISE.weightCrit
    : BOSS_POISE.weightNormal;
  p.nextWeight = 0;
  if (!sourced || effective <= 0) return;
  p.sinceHit = 0;
  if (p.exposed || p.immune > 0 || !canOpen(m)) return;
  p.fill += effective * weight;
  if (p.fill < p.max) return;
  p.fill = 0;
  p.breaks += 1;
  p.max = Math.min(p.max * BOSS_POISE.poiseGrowth, m.state.maxHp
    * (isMiniBoss(m.state.type as MonsterType) ? BOSS_POISE.miniPoiseFrac : BOSS_POISE.poiseFrac) * BOSS_POISE.poiseGrowthMax);
  p.immune = BOSS_POISE.breakImmuneTicks + BOSS_POISE.breakTicks;
  open(m, p, 'break', Math.round(BOSS_POISE.breakTicks * windowMult(m)));
  m.state.exposed = 'break';
}

/** Bitiriş (and the Odak finisher): the next hit on this boss weighs more on the bar. */
export function markFinisherHit(p: BossPoiseState | null): void {
  if (p) p.nextWeight = BOSS_POISE.weightFinisher;
}
