/**
 * Reads the game state and decides what the score should be doing.
 *
 * Pure functions plus one small edge-detector class, so the rules are tested
 * in `scripts/audio-check.ts` without a browser. Everything is derived on the
 * client from state the server already sends — no audio-only socket events.
 */
import type { GamePhase, GameState, MonsterState } from '../../../../shared/types';
import { ATTACK_PROFILES, TELEGRAPH_NONE, isHeavyTell } from '../../../../shared/combat';
import { TICK_RATE } from '../../../../shared/constants';
import { themeFloorOf } from '../../../../shared/modes';
import { actThemeFor, bossThemeFor, type ThemeId } from './themes';

export type MusicDirection = {
  theme: ThemeId | null;
  variant: number;
  /** Target intensity, 0..1, before smoothing. */
  intensity: number;
  /** 0-based boss phase of the boss being fought (0 when none). */
  bossPhase: number;
  /** 0..1, how far the music closes down for the local player's health. */
  lowHealth: number;
  /** Type of the boss the music is fighting, '' when none. */
  bossType: string;
};

/** Exploring an act. */
export const INTENSITY_EXPLORE = 0.12;
/** A fight starts here and climbs with each awake monster. */
export const INTENSITY_FIGHT = 0.42;
/** Tiles within which an awake monster counts fully toward the fight. */
const NEAR = 14;
/** A mini-boss takes over the music only when this close and awake. */
const BOSS_NEAR = 18;

const dist2 = (ax: number, ay: number, bx: number, by: number): number => {
  const dx = ax - bx; const dy = ay - by;
  return dx * dx + dy * dy;
};

/** What the score should be doing for this phase and state. */
export function directMusic(phase: GamePhase, state: GameState | null, localId: string | null): MusicDirection {
  const dir: MusicDirection = { theme: null, variant: 0, intensity: 0, bossPhase: 0, lowHealth: 0, bossType: '' };
  if (phase === 'lobby' || phase === 'class_select') {
    dir.theme = 'menu'; dir.intensity = 0.3; // [music-breath] was 0.45: shaker and full drums in the lobby
    return dir;
  }
  if (phase === 'shopping') {
    dir.theme = 'shop'; dir.intensity = 0.42;
    return dir;
  }
  if (phase === 'victory' || phase === 'defeat' || phase === 'game_over') {
    // Stingers play first; the camp-fire theme returns quietly under the summary.
    dir.theme = 'menu'; dir.intensity = 0.22;
    return dir;
  }
  if (!state) return dir;

  const me = localId ? state.players[localId] : undefined;
  const lx = me?.position.x ?? 0;
  const ly = me?.position.y ?? 0;

  // Low health: the score closes down below 35 % health; muffled while downed.
  if (me) {
    if (!me.alive) dir.lowHealth = 0.55;
    else {
      const r = me.maxHp > 0 ? me.hp / me.maxHp : 1;
      dir.lowHealth = r < 0.35 ? Math.min(0.85, ((0.35 - r) / 0.35) * 0.85 + 0.15) : 0;
    }
  }

  let weight = 0;
  let boss: MonsterState | null = null;
  for (const id in state.monsters) {
    const m = state.monsters[id];
    if (!m.alive) continue;
    const isBoss = m.type.startsWith('boss_');
    const d2 = dist2(m.position.x, m.position.y, lx, ly);
    const awake = m.targetPlayerId !== null;
    if (isBoss) {
      const fighting = (awake && d2 < BOSS_NEAR * BOSS_NEAR) || phase === 'boss';
      // Karanmir wins any tie; otherwise the nearest awake boss.
      if (fighting && (!boss || m.type === 'boss_demon')) boss = m;
    }
    if (!awake) continue;
    const near = d2 < NEAR * NEAR ? 1 : 0.35;
    weight += near * (m.isElite || m.championName ? 1.8 : 1);
  }

  if (boss) {
    dir.theme = bossThemeFor(boss.type);
    dir.bossType = boss.type;
    dir.bossPhase = Math.max(0, boss.bossPhase | 0);
    const hpLoss = boss.maxHp > 0 ? 1 - boss.hp / boss.maxHp : 0;
    dir.intensity = Math.min(1, 0.62 + hpLoss * 0.3 + Math.min(weight, 4) * 0.02 + (boss.enraged ? 0.1 : 0));
    return dir;
  }

  const act = actThemeFor(themeFloorOf(state.dungeon.currentFloor));
  dir.theme = act.theme;
  dir.variant = act.variant;
  dir.intensity = weight <= 0.01
    ? INTENSITY_EXPLORE
    : Math.min(0.88, INTENSITY_FIGHT + Math.min(weight, 6) * 0.07);
  return dir;
}

/**
 * Ease intensity toward its target: quick to rise (a fight should hit fast),
 * slow to fall (the score lingers a few seconds after the last kill).
 */
export function smoothIntensity(prev: number, target: number, dt: number): number {
  const tc = target > prev ? 0.6 : 4.5;
  const k = 1 - Math.exp(-Math.max(0, dt) / tc);
  return prev + (target - prev) * k;
}

export type TelegraphCue = {
  monsterId: string;
  x: number;
  y: number;
  /** Seconds until the attack lands. */
  lead: number;
  boss: boolean;
  /** [heavy-tell] A heavy (non-boss) blow aimed at the local hero: the heavier warning. */
  heavy: boolean;
};

/**
 * Notices monsters entering an attack windup that is worth a sound: bosses,
 * elites and any telegraphed heavy attack. One cue per windup; the cue knows
 * how long until the hit, so the sound can land its accent on the impact.
 */
export class TelegraphWatcher {
  private phases = new Map<string, string>();
  readonly cues: TelegraphCue[] = [];
  count = 0;

  update(state: GameState, lx: number, ly: number, localId = '', radius = 16): number {
    this.count = 0;
    const r2 = radius * radius;
    for (const id in state.monsters) {
      const m = state.monsters[id];
      const prev = this.phases.get(id);
      const phase = m.alive ? m.attackPhase : 'idle';
      if (prev !== phase) this.phases.set(id, phase);
      if (phase !== 'windup' || prev === 'windup' || prev === undefined) continue;
      const isBoss = m.type.startsWith('boss_');
      const profile = ATTACK_PROFILES[m.type];
      const windup = (profile?.windupTicks ?? 8) / TICK_RATE;
      const worth = isBoss || m.isElite || (m.telegraphKind !== TELEGRAPH_NONE && windup >= 0.45);
      if (!worth) continue;
      if (dist2(m.position.x, m.position.y, lx, ly) > r2) continue;
      const lead = Math.max(0.15, Math.min(2, windup * (1 - (m.attackProgress || 0))));
      let c = this.cues[this.count];
      if (!c) { c = { monsterId: id, x: 0, y: 0, lead: 0, boss: false, heavy: false }; this.cues.push(c); }
      c.monsterId = id; c.x = m.position.x; c.y = m.position.y; c.lead = lead; c.boss = isBoss;
      c.heavy = !isBoss && localId !== '' && m.targetPlayerId === localId && isHeavyTell(m.type);
      this.count++;
    }
    // Forget monsters that are gone (cheap: only when the map has grown stale).
    if (this.phases.size > 256) {
      for (const id of this.phases.keys()) if (!state.monsters[id]) this.phases.delete(id);
    }
    return this.count;
  }

  reset(): void { this.phases.clear(); this.count = 0; }
}
