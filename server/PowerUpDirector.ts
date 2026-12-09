// ==========================================================================
// Güç Küreleri — sunucu tarafı (sayılar shared/powerups.ts)
//
// Küreler yere düşer, bir süre durur; üstüne basan oyuncu takviyeyi alır,
// yakınındaki takım arkadaşları kısaltılmış süreyle paylaşır. Etkiler her tick
// buradan uygulanır; Player'da yalnız iki çarpan alanı var (powerAttackMult,
// powerCrit). GameRoom yalnız kanca çağırır (ContentDirector üzerinden).
// ==========================================================================
import { nanoid } from 'nanoid';
import type { Monster } from './entities/Monster';
import type { Player } from './entities/Player';
import {
  POWER_UPS,
  POWER_TUNING,
  POWER_UP_ORDER,
  TICK_RATE,
  pickPowerUp,
  type LootState,
  type PowerOrbState,
  type PowerUpId,
  type Vec2,
} from '../shared/types';

export interface PowerUpHost {
  readonly players: Map<string, Player>;
  readonly monsters: Map<string, Monster>;
  /** Yerdeki ganimet — Mıknatıs altını çeker. */
  lootItems(): Map<string, LootState> | undefined;
  /** [duel] Aynı taraf mı? Küre yalnız takımdaşla paylaşılır (yoksa herkes dost). */
  allies?(aId: string, bId: string): boolean;
}

export class PowerUpDirector {
  private readonly orbs = new Map<string, PowerOrbState>();
  private record: Record<string, PowerOrbState> = {};
  private dirty = true;

  constructor(private readonly host: PowerUpHost) {}

  clear(): void {
    this.orbs.clear();
    this.dirty = true;
  }

  /** Drop an orb (random kind unless given). Returns false when the floor is full. */
  drop(pos: Vec2, kind?: PowerUpId): boolean {
    if (this.orbs.size >= POWER_TUNING.maxOrbs) return false;
    const orb: PowerOrbState = {
      id: nanoid(8),
      kind: kind ?? pickPowerUp(Math.random()),
      x: pos.x,
      y: pos.y,
      ticksLeft: POWER_TUNING.orbLifetimeTicks,
    };
    this.orbs.set(orb.id, orb);
    this.dirty = true;
    return true;
  }

  /** Roll a drop for a dead monster by its rank. */
  rollDrop(pos: Vec2, rank: 'normal' | 'elite' | 'champion'): void {
    const chance = rank === 'champion' ? POWER_TUNING.dropChanceChampion
      : rank === 'elite' ? POWER_TUNING.dropChanceElite : POWER_TUNING.dropChanceNormal;
    if (Math.random() < chance) this.drop(pos);
  }

  /** Give a power to one player for `ticks` (never shortens a longer one). */
  grant(player: Player, kind: PowerUpId, ticks: number): void {
    const powers = player.state.powers ?? (player.state.powers = {});
    const prev = powers[kind] ?? 0;
    powers[kind] = Math.max(prev, ticks);
    if (kind === 'aegis') {
      player.grantBarrier(Math.ceil(player.state.maxHp * POWER_TUNING.aegisBarrierFraction), ticks);
    }
  }

  update(): void {
    // Orbs: lifetime and pickup.
    for (const orb of this.orbs.values()) {
      orb.ticksLeft -= 1;
      if (orb.ticksLeft <= 0) {
        this.orbs.delete(orb.id);
        this.dirty = true;
        continue;
      }
      const r2 = POWER_TUNING.orbPickupRadius * POWER_TUNING.orbPickupRadius;
      for (const p of this.host.players.values()) {
        if (!p.state.alive) continue;
        const dx = p.state.position.x - orb.x;
        const dy = p.state.position.y - orb.y;
        if (dx * dx + dy * dy > r2) continue;
        this.pickUp(p, orb);
        break;
      }
      // Blink phase is visible to the client through ticksLeft — only the
      // record needs refreshing every few ticks so it stays cheap.
      if (orb.ticksLeft % TICK_RATE === 0) this.dirty = true;
    }

    // Active powers on players.
    for (const p of this.host.players.values()) {
      const powers = p.state.powers;
      p.powerAttackMult = 1;
      p.powerCrit = 0;
      if (!powers) continue;
      let any = false;
      for (const id of POWER_UP_ORDER) {
        const left = powers[id];
        if (left === undefined) continue;
        if (left <= 1 || !p.state.alive) {
          delete powers[id];
          continue;
        }
        powers[id] = left - 1;
        any = true;
        this.apply(p, id);
      }
      if (!any) p.state.powers = undefined;
    }
  }

  private pickUp(p: Player, orb: PowerOrbState): void {
    const def = POWER_UPS[orb.kind];
    this.grant(p, orb.kind, def.durationTicks);
    // Aura: teammates close by share it, shorter.
    const share = Math.floor(def.durationTicks * POWER_TUNING.shareDurationMult);
    const sr2 = POWER_TUNING.shareRadius * POWER_TUNING.shareRadius;
    for (const other of this.host.players.values()) {
      if (other === p || !other.state.alive) continue;
      if (this.host.allies && !this.host.allies(p.state.id, other.state.id)) continue; // [duel]
      const dx = other.state.position.x - orb.x;
      const dy = other.state.position.y - orb.y;
      if (dx * dx + dy * dy <= sr2) this.grant(other, orb.kind, share);
    }
    this.orbs.delete(orb.id);
    this.dirty = true;
  }

  private apply(p: Player, id: PowerUpId): void {
    switch (id) {
      case 'fury':
        p.powerAttackMult = POWER_TUNING.furyCooldownMult;
        break;
      case 'crit_storm':
        p.powerCrit = POWER_TUNING.critStormChance;
        break;
      case 'gale':
        p.applyHaste(POWER_TUNING.galeSpeedMult, 2);
        break;
      case 'magnet': {
        const loot = this.host.lootItems();
        if (!loot) break;
        const r = POWER_TUNING.magnetRadius;
        const step = POWER_TUNING.magnetPullSpeed / TICK_RATE;
        for (const item of loot.values()) {
          if (item.type !== 'gold') continue;
          const dx = p.state.position.x - item.position.x;
          const dy = p.state.position.y - item.position.y;
          const d2 = dx * dx + dy * dy;
          if (d2 > r * r || d2 < 0.01) continue;
          const d = Math.sqrt(d2);
          const move = Math.min(d, step);
          item.position.x += (dx / d) * move;
          item.position.y += (dy / d) * move;
        }
        break;
      }
      case 'time_slow': {
        const r = POWER_TUNING.timeSlowRadius;
        for (const m of this.host.monsters.values()) {
          if (!m.state.alive) continue;
          const dx = m.state.position.x - p.state.position.x;
          const dy = m.state.position.y - p.state.position.y;
          if (dx * dx + dy * dy > r * r) continue;
          // Never overwrite a stronger slow (frost, web).
          if (m.slowMultiplier < POWER_TUNING.timeSlowMult) continue;
          m.applySlow(POWER_TUNING.timeSlowMult, 3);
        }
        break;
      }
      case 'aegis':
        // Barrier was granted on pickup; the timer only drives the HUD chip.
        break;
    }
  }

  getRecord(): Record<string, PowerOrbState> | undefined {
    if (this.orbs.size === 0) return undefined;
    if (this.dirty) {
      const rec: Record<string, PowerOrbState> = {};
      for (const [id, orb] of this.orbs) rec[id] = { ...orb };
      this.record = rec;
      this.dirty = false;
    }
    return this.record;
  }

  /** Bots and checks: the live orbs. */
  orbList(): IterableIterator<PowerOrbState> {
    return this.orbs.values();
  }
}
