/**
 * State-derived gameplay cues — pure, no Web Audio.
 *
 * The server sends no sound events; every cue is read off the difference
 * between two snapshots (like the renderer's reaction clocks). `CueWatcher`
 * keeps a little memory per monster, danger, orb and player and, on each
 * `update`, fills a fixed pool of cues that `SoundManager` turns into sound.
 * Being pure, `scripts/audio-check.ts` drives it with fake states.
 *
 * Covered: the third content pack's tells (grave hound leap, dark nun prayer
 * and its interruption, goblin mortar whistle and impact, chain throw and drag,
 * spawner brood, assassin vanish / appear, crystal rings, heresiarch brand mark
 * and lock, ember pulse), danger impacts by kind, power orbs (spawn, taken,
 * expired), boss exhaustion / poise break / phase card, bleed-out heartbeat for
 * the local player and downed teammates, ghost ambience and return, revive
 * progress ticks and completion. [blast-read] Fuse beeps that speed up with the
 * blink clock (`BLAST_READ`, `fuseBlinkPhase`) for a burning bomber and an arming
 * bomb / brand near the local hero; the bomber's own blast is a `dangerImpact`.
 */
import type { GameState, MonsterState } from '../../../shared/types';
import type { DangerKind } from '../../../shared/dangers';
import { BLAST_READ, DANGER_CIRCLE, dangerExplodes, fuseBlinkPhase } from '../../../shared/dangers';
import { TELEGRAPH_NONE } from '../../../shared/combat';
import { MONSTER_BEHAVIOR } from '../../../shared/monsters';

export type CueId =
  | 'houndLeap' | 'nunPrayer' | 'prayerBroken' | 'chainThrow' | 'chainDrag' | 'mortarWhistle' | 'brood'
  | 'spearThrust' | 'starCollapse'
  | 'vanish' | 'appear' | 'crystalRing' | 'brandMark' | 'brandLock' | 'emberPulse' | 'dangerImpact'
  | 'orbSpawn' | 'orbTaken' | 'orbExpire' | 'bossExhaust' | 'poiseBreak' | 'phaseCard'
  | 'bleedBeat' | 'allyBeat' | 'ghostAmb' | 'ghostReturn' | 'reviveTick' | 'reviveDone' | 'fuseTick' | 'memoryRise' | 'memoryLine';

/** Every cue id, for the audit in audio-check. */
export const CUE_IDS: readonly CueId[] = [
  'houndLeap', 'nunPrayer', 'prayerBroken', 'chainThrow', 'chainDrag', 'mortarWhistle', 'brood',
  'spearThrust', 'starCollapse',
  'vanish', 'appear', 'crystalRing', 'brandMark', 'brandLock', 'emberPulse', 'dangerImpact',
  'orbSpawn', 'orbTaken', 'orbExpire', 'bossExhaust', 'poiseBreak', 'phaseCard',
  'bleedBeat', 'allyBeat', 'ghostAmb', 'ghostReturn', 'reviveTick', 'reviveDone', 'fuseTick', 'memoryRise', 'memoryLine',
];

/** `dangerImpact` argument: which kind landed. */
export const IMPACT_KINDS: readonly DangerKind[] = [
  'blast', 'fire', 'venom', 'plague', 'web', 'rock', 'root', 'hex', 'burrow', 'brand', 'crystal', 'void',
];

export type Cue = {
  id: CueId;
  /** World position (tiles); NaN = not positional. */
  x: number;
  y: number;
  /** Cue-specific number: lead seconds, step, severity, impact kind index, "is me" flag… */
  a: number;
};

const MAX_CUES = 16;
const TICK_S = 0.05;
/** Seconds between heartbeats while bleeding out (fast near the end). */
const BLEED_PERIOD_MAX = 1.3;
const BLEED_PERIOD_MIN = 0.55;
/** A downed teammate's heartbeat, softer and slower. */
const ALLY_BEAT_PERIOD = 1.5;
/** Ghost ambience swell period. */
const GHOST_AMB_PERIOD = 2.8;
/** Brood: a new monster this close to a Derin Döl is its spawn (tiles). */
const BROOD_RADIUS = 3.2;
/** Mortar: a blast circle arming while a Goblin Topçu is this close is its shell (tiles). */
const MORTAR_RADIUS = 14;
/** Çöken Yıldız'ın çekirdeği ruhun menzili kadar uzağa düşer. */
const STAR_RADIUS = 10;

/** `dangerImpact` index of a blast — the bomber's own boom. */
const BLAST_IMPACT = 0;

const PH_IDLE = 0;
const PH_WINDUP = 1;
const PH_ACTIVE = 2;
const PH_RECOVERY = 3;
function phaseOf(m: MonsterState): number {
  switch (m.attackPhase) {
    case 'windup': return PH_WINDUP;
    case 'active': return PH_ACTIVE;
    case 'recovery': return PH_RECOVERY;
    default: return PH_IDLE;
  }
}

type MonMem = {
  seen: number; phase: number; hidden: boolean; casting: boolean; exposed: number; shift: boolean;
  /** [blast-read] Bomber: last fuse progress (-1 = not burning), its per-tick step and where it stands. */
  fuse: number; fuseStep: number; x: number; y: number;
};
type DangerMem = { seen: number; armLeft: number; locked: boolean; beat: number };
type OrbMem = { seen: number; ticksLeft: number; x: number; y: number };
type PlayerMem = { seen: number; downed: boolean; ghost: boolean; revive: number; alive: boolean };

export class CueWatcher {
  readonly cues: Cue[] = [];
  private n = 0;
  private frame = 0;
  private primed = false;
  private readonly mons = new Map<string, MonMem>();
  private readonly dangers = new Map<string, DangerMem>();
  private readonly orbs = new Map<string, OrbMem>();
  private readonly players = new Map<string, PlayerMem>();
  /** [memory] Süren Köz Anısı ve satırı (-1: yok). */
  private memoryId = -1;
  private memoryLine = -1;
  private nextBleedMs = 0;
  private nextAllyMs = 0;
  private nextGhostMs = 0;

  constructor() {
    for (let i = 0; i < MAX_CUES; i++) this.cues.push({ id: 'houndLeap', x: NaN, y: NaN, a: 0 });
  }

  /** Forget everything (new run / floor reload): the next update only primes. */
  reset(): void {
    this.mons.clear(); this.dangers.clear(); this.orbs.clear(); this.players.clear();
    this.memoryId = -1; this.memoryLine = -1;
    this.primed = false;
  }

  private push(id: CueId, x: number, y: number, a = 0): void {
    if (this.n >= MAX_CUES) return;
    const c = this.cues[this.n++];
    c.id = id; c.x = x; c.y = y; c.a = a;
  }

  /** Read one snapshot; returns how many cues were written to `cues`. */
  update(state: GameState, localId: string, nowMs: number): number {
    this.n = 0;
    const f = ++this.frame;
    const emit = this.primed;

    const meP = state.players[localId];
    const meX = meP && meP.alive ? meP.position.x : NaN;
    const meY = meP && meP.alive ? meP.position.y : NaN;

    // --- Monsters ---
    for (const id in state.monsters) {
      const m = state.monsters[id];
      if (!m.alive) continue;
      let mem = this.mons.get(id);
      const ph = phaseOf(m);
      const hidden = m.hidden === true;
      const casting = m.casting === true;
      const exposed = m.exposed === 'break' ? 2 : m.exposed === 'exhaust' ? 1 : 0;
      const shift = m.phaseShift !== undefined;
      const x = m.position.x;
      const y = m.position.y;
      if (!mem) {
        mem = { seen: f, phase: ph, hidden, casting, exposed, shift, fuse: -1, fuseStep: 0, x, y };
        this.mons.set(id, mem);
        // A newcomer next to a spawner is its brood.
        if (emit && m.type !== 'deep_spawner' && this.nearType(state, 'deep_spawner', x, y, BROOD_RADIUS)) this.push('brood', x, y);
        continue;
      }
      mem.seen = f;
      mem.x = x; mem.y = y;
      if (m.type === 'bomber') this.bomberFuse(m, mem, emit, meX, meY);
      if (!emit) { mem.phase = ph; mem.hidden = hidden; mem.casting = casting; mem.exposed = exposed; mem.shift = shift; continue; }
      if (ph !== mem.phase) {
        if (ph === PH_ACTIVE) {
          if (m.type === 'grave_hound') this.push('houndLeap', x, y);
          else if (m.type === 'chain_jailer') this.push('chainThrow', x, y);
          else if (m.type === 'throne_guard') this.push('spearThrust', x, y);
          else if (m.type === 'ember_elemental') this.push('emberPulse', x, y);
        } else if (ph === PH_RECOVERY && m.type === 'chain_jailer') {
          this.push('chainDrag', x, y);
        }
      }
      if (hidden !== mem.hidden && (m.type === 'rift_assassin' || m.type === 'ghoul')) {
        this.push(hidden ? 'vanish' : 'appear', x, y, m.type === 'ghoul' ? 1 : 0);
      }
      if (casting !== mem.casting && m.type === 'dark_nun') {
        if (casting) this.push('nunPrayer', x, y);
        else if (m.staggerTicks > 0) this.push('prayerBroken', x, y);
      }
      if (exposed !== mem.exposed && exposed > 0) this.push(exposed === 2 ? 'poiseBreak' : 'bossExhaust', x, y);
      if (shift && !mem.shift) this.push('phaseCard', x, y, m.desperate ? 1 : 0);
      mem.phase = ph; mem.hidden = hidden; mem.casting = casting; mem.exposed = exposed; mem.shift = shift;
    }
    for (const id of this.mons.keys()) {
      const mem = this.mons.get(id);
      if (!mem || mem.seen === f) continue;
      // [blast-read] A bomber gone on its fuse's last tick blew up (killed mid-fuse: no boom).
      if (emit && mem.fuse >= 0 && mem.fuse + mem.fuseStep * 1.5 >= 1) {
        this.push('dangerImpact', mem.x, mem.y, BLAST_IMPACT);
      }
      this.mons.delete(id);
    }

    // --- Dangers ---
    const dl = state.dangers;
    if (dl) {
      for (const did in dl) {
        const d = dl[did];
        let mem = this.dangers.get(d.id);
        const x = d.position.x;
        const y = d.position.y;
        if (!mem) {
          mem = { seen: f, armLeft: d.armLeft, locked: false, beat: -1 };
          this.dangers.set(d.id, mem);
          if (emit && d.armLeft > 0) {
            if (d.kind === 'crystal') this.push('crystalRing', x, y);
            // Yıldız Ruhu: üç şekilden yalnız çekirdek (daire) seslenir, bir kez.
            else if (d.kind === 'void' && d.shape === DANGER_CIRCLE && this.nearType(state, 'star_wisp', x, y, STAR_RADIUS)) this.push('starCollapse', x, y);
            else if (d.kind === 'brand') this.push('brandMark', x, y, d.followId === localId ? 1 : 0);
            else if (d.kind === 'blast' && this.nearType(state, 'goblin_bombardier', x, y, MORTAR_RADIUS)) {
              this.push('mortarWhistle', x, y, d.armLeft * TICK_S);
            }
          }
          continue;
        }
        mem.seen = f;
        if (emit) {
          if (d.kind === 'brand' && !mem.locked && d.lockAt !== undefined && d.armLeft <= d.lockAt && d.armLeft > 0) {
            mem.locked = true;
            this.push('brandLock', x, y, d.followId === localId ? 1 : 0);
          }
          if (mem.armLeft > 0 && d.armLeft <= 0) this.push('dangerImpact', x, y, IMPACT_KINDS.indexOf(d.kind));
          // [blast-read] A bomb near you ticks faster and faster.
          if (d.armLeft > 0 && d.armTotal > 0 && dangerExplodes(d.kind)) {
            const beat = Math.floor(fuseBlinkPhase(1 - d.armLeft / d.armTotal) + 0.5);
            if (beat > mem.beat && mem.beat >= 0) {
              const mine = d.followId === localId;
              const ddx = meX - x;
              const ddy = meY - y;
              const reach = d.radius + BLAST_READ.beepReach;
              if (mine || (d.shape !== 1 && ddx * ddx + ddy * ddy <= reach * reach)) {
                this.push('fuseTick', x, y, 1 - d.armLeft / d.armTotal);
              }
            }
            mem.beat = beat;
          }
        }
        mem.armLeft = d.armLeft;
      }
    }
    for (const id of this.dangers.keys()) if (this.dangers.get(id)?.seen !== f) this.dangers.delete(id);

    // --- Power orbs ---
    const orbs = state.powerups;
    if (orbs) {
      for (const id in orbs) {
        const o = orbs[id];
        let mem = this.orbs.get(id);
        if (!mem) {
          mem = { seen: f, ticksLeft: o.ticksLeft, x: o.x, y: o.y };
          this.orbs.set(id, mem);
          if (emit) this.push('orbSpawn', o.x, o.y);
          continue;
        }
        mem.seen = f; mem.ticksLeft = o.ticksLeft; mem.x = o.x; mem.y = o.y;
      }
    }
    for (const id of this.orbs.keys()) { // [perf] no entry arrays
      const mem = this.orbs.get(id);
      if (!mem || mem.seen === f) continue;
      // Gone: ran out (it was about to) or somebody walked into it.
      if (emit) this.push(mem.ticksLeft <= 4 ? 'orbExpire' : 'orbTaken', mem.x, mem.y);
      this.orbs.delete(id);
    }

    // --- [memory] Köz Anısı: figürler belirir, sonra satır başına küçük bir dokunuş ---
    let memId = -1;
    let memLine = -1;
    const props = state.floor?.props;
    if (props) {
      for (let i = 0; i < props.length; i++) {
        const p = props[i];
        if (p.kind !== 'memory' || p.status !== 'active') continue;
        memId = p.id; memLine = p.line ?? 0;
        if (emit && memId !== this.memoryId) this.push('memoryRise', p.x, p.y);
        else if (emit && memLine !== this.memoryLine) this.push('memoryLine', p.x, p.y, memLine);
        break;
      }
    }
    this.memoryId = memId; this.memoryLine = memLine;

    // --- Players: bleeding out, ghosts, revives ---
    let allyDown: { x: number; y: number } | null = null;
    for (const id in state.players) {
      const p = state.players[id];
      const downed = (p.downTicks ?? 0) > 0 && !p.alive;
      const ghost = p.ghost === true;
      const revive = Math.floor(Math.max(0, Math.min(1, p.reviveProgress)) * 4);
      let mem = this.players.get(id);
      if (!mem) {
        mem = { seen: f, downed, ghost, revive, alive: p.alive };
        this.players.set(id, mem);
        continue;
      }
      mem.seen = f;
      const me = id === localId;
      if (emit) {
        if (downed && revive > mem.revive) this.push('reviveTick', p.position.x, p.position.y, revive);
        if (p.alive && !mem.alive && (mem.downed || mem.revive > 0)) this.push('reviveDone', p.position.x, p.position.y, me ? 1 : 0);
        if (!ghost && mem.ghost && p.alive) this.push('ghostReturn', p.position.x, p.position.y, me ? 1 : 0);
      }
      if (downed && !me && allyDown === null) allyDown = p.position;
      mem.downed = downed; mem.ghost = ghost; mem.revive = downed ? revive : 0; mem.alive = p.alive;
    }
    for (const id of this.players.keys()) if (this.players.get(id)?.seen !== f) this.players.delete(id);

    const me = state.players[localId];
    if (emit && me) {
      const down = me.downTicks ?? 0;
      if (down > 0 && !me.alive) {
        // Heartbeat speeds up as the bleed runs out (≈ the last 8 s are urgent).
        const urgency = Math.max(0, Math.min(1, 1 - down / 160));
        if (nowMs >= this.nextBleedMs) {
          this.nextBleedMs = nowMs + (BLEED_PERIOD_MAX - (BLEED_PERIOD_MAX - BLEED_PERIOD_MIN) * urgency) * 1000;
          this.push('bleedBeat', NaN, NaN, urgency);
        }
      } else {
        this.nextBleedMs = 0;
      }
      if (me.ghost) {
        if (nowMs >= this.nextGhostMs) {
          this.nextGhostMs = nowMs + GHOST_AMB_PERIOD * 1000;
          this.push('ghostAmb', NaN, NaN);
        }
      } else {
        this.nextGhostMs = 0;
      }
      if (allyDown && nowMs >= this.nextAllyMs) {
        this.nextAllyMs = nowMs + ALLY_BEAT_PERIOD * 1000;
        this.push('allyBeat', allyDown.x, allyDown.y);
      }
    }

    this.primed = true;
    return this.n;
  }

  /** [blast-read] Bomber fuse: beep on each blink beat while the local hero is near. */
  private bomberFuse(m: MonsterState, mem: MonMem, emit: boolean, meX: number, meY: number): void {
    if (m.telegraphKind === TELEGRAPH_NONE) { mem.fuse = -1; return; }
    const p = m.attackProgress;
    const prev = mem.fuse;
    if (prev >= 0 && p > prev && p - prev < 0.5) mem.fuseStep = p - prev;
    else if (prev < 0) mem.fuseStep = 0.06;
    mem.fuse = p;
    if (!emit) return;
    const beat = Math.floor(fuseBlinkPhase(p) + 0.5);
    if (prev >= 0 && beat <= Math.floor(fuseBlinkPhase(prev) + 0.5)) return;
    const dx = meX - m.position.x;
    const dy = meY - m.position.y;
    const reach = MONSTER_BEHAVIOR.bomber.blastRadius + BLAST_READ.beepReach;
    if (dx * dx + dy * dy <= reach * reach) this.push('fuseTick', m.position.x, m.position.y, p);
  }

  private nearType(state: GameState, type: string, x: number, y: number, r: number): boolean {
    const r2 = r * r;
    for (const id in state.monsters) {
      const m = state.monsters[id];
      if (!m.alive || m.type !== type) continue;
      const dx = m.position.x - x;
      const dy = m.position.y - y;
      if (dx * dx + dy * dy <= r2) return true;
    }
    return false;
  }
}
