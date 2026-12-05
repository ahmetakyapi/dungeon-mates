// ==========================================
// Dungeon Mates — Sınıf Yetenek Etkileri
//
// Haydut ve Simyacı'nın, mermi olmayan yetenekleri burada çözülür: atılma
// hattındaki hasar, yerde kalan alanlar (asit havuzu, fitilli karışım) ve yere
// düşen şişenin sıçraması. GameRoom yalnızca bir `SkillHost` verir; oda döngüsünün
// kendisi bu dosyayı bilmez, böylece yeni bir alan türü eklemek odaya dokunmaz.
// ==========================================

import {
  TICK_RATE,
  type DamageType,
  type GroundZoneKind,
  type GroundZoneState,
  type Vec2,
} from '../shared/types';
import type { Player, ServerAbilityResult, ServerUltimateResult } from './entities/Player';
import type { Monster } from './entities/Monster';
import type { Projectile } from './entities/Projectile';

/** Asit havuzu hasar aralığı (tick). */
const ACID_TICK_INTERVAL = 10;
const ACID_SLOW_MULT = 0.6;
const ACID_SLOW_TICKS = 16;
/** Yere düşen şişe, doğrudan isabetin yan hasarıyla aynı oranda vurur. */
const FLASK_GROUND_SPLASH_MULT = 0.6;
const BREW_HASTE_MULT = 1.25;
const BREW_HASTE_TICKS = 5 * TICK_RATE;
/** Aynı anda yaşayabilecek alan sayısı — durum paketini sınırlı tutar. */
const MAX_ZONES = 24;

export type SkillHitOptions = {
  damageType: DamageType;
  severity: 'normal' | 'crit' | 'heavy';
  /** Knockback yönü; (0,0) ise itme yok. */
  kx: number;
  ky: number;
  knockback: number;
  shake: number;
  /** Sahibinin kritik şansı ve Fırsat Vuruşu uygulansın mı. */
  canCrit: boolean;
};

/** GameRoom'un yetenek etkilerine açtığı dar yüzey. */
export interface SkillHost {
  readonly monsters: Map<string, Monster>;
  readonly players: Map<string, Player>;
  /** Kimlikten oyuncu (alan sahibi odadan ayrılmış olabilir). */
  findPlayer(playerId: string): Player | undefined;
  /** Tek bir canavara hasar: çarpanlar, tehdit, can çalma, hasar yazısı, ölüm. */
  hitMonster(monsterId: string, monster: Monster, rawDamage: number, owner: Player | undefined, ownerId: string, opts: SkillHitOptions): void;
  /** Bir oyuncuyu iyileştir ve yeşil sayıyı yayınla. */
  healPlayer(target: Player, amount: number, sourceId: string): void;
}

type Zone = {
  state: GroundZoneState;
  /** acid: her darbenin hasarı. brew: patlama hasarı. */
  damage: number;
  /** brew: patlamanın dostlara verdiği şifa. */
  heal: number;
};

let nextZoneId = 0;

const HIT_OPTS: SkillHitOptions = {
  damageType: 'physical', severity: 'normal', kx: 0, ky: 0, knockback: 0, shake: 0, canCrit: false,
};

/** Noktanın [a,b] doğru parçasına uzaklığının karesi. */
const distSqToSegment = (px: number, py: number, ax: number, ay: number, bx: number, by: number): number => {
  const abx = bx - ax;
  const aby = by - ay;
  const lenSq = abx * abx + aby * aby;
  let t = lenSq > 0.0001 ? ((px - ax) * abx + (py - ay) * aby) / lenSq : 0;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const dx = px - (ax + abx * t);
  const dy = py - (ay + aby * t);
  return dx * dx + dy * dy;
};

export class SkillEffects {
  private readonly zones: Map<string, Zone> = new Map();
  private readonly removeBuf: string[] = [];

  constructor(private readonly host: SkillHost) {}

  /** Kat değişiminde çağrılır. */
  clear(): void {
    this.zones.clear();
  }

  getZoneCount(): number {
    return this.zones.size;
  }

  /** Durum paketi için. Alan yoksa `undefined` döner ki paket büyümesin. */
  getZonesRecord(): Record<string, GroundZoneState> | undefined {
    if (this.zones.size === 0) return undefined;
    const record: Record<string, GroundZoneState> = {};
    for (const [id, zone] of this.zones) record[id] = zone.state;
    return record;
  }

  // ---------- Yetenekler ----------

  /** Player.useAbility'nin mermi olmayan sonuçları. Tanımadığı türü yok sayar. */
  resolveAbility(player: Player, result: ServerAbilityResult): void {
    if (result.type === 'shadow_step') {
      const dirX = result.to.x - result.from.x;
      const dirY = result.to.y - result.from.y;
      const opts = HIT_OPTS;
      opts.damageType = player.rollElementalInfusion() ?? 'physical';
      opts.severity = 'heavy';
      opts.kx = dirX;
      opts.ky = dirY;
      opts.knockback = 3;
      opts.shake = 0.5;
      opts.canCrit = true;
      for (const [monsterId, monster] of this.host.monsters) {
        if (!monster.state.alive) continue;
        const reach = result.width + monster.getRadius();
        const dSq = distSqToSegment(
          monster.state.position.x, monster.state.position.y,
          result.from.x, result.from.y, result.to.x, result.to.y,
        );
        if (dSq > reach * reach) continue;
        this.host.hitMonster(monsterId, monster, result.damage, player, player.state.id, opts);
      }
      return;
    }

    if (result.type === 'acid_flask') {
      this.splash(result.position, result.radius, result.splashDamage, player, player.state.id, 'poison', 2, 0.35);
      this.addZone('acid', player.state.id, result.position, result.radius, result.durationTicks, result.tickDamage, 0);
    }
  }

  /** Player.useUltimate'in mermi olmayan sonuçları. */
  resolveUltimate(player: Player, result: ServerUltimateResult): void {
    if (result.type === 'grand_mixture') {
      this.addZone('brew', player.state.id, result.position, result.radius, result.fuseTicks, result.damage, result.healAmount);
    }
  }

  /**
   * Ömrü biten ya da duvara çarpan mermi. Şişe hiçbir şeye isabet etmese de
   * düştüğü yerde sıçrar — atıcı bir sınıf için "ıskaladım, hiçbir şey olmadı"
   * hissini ortadan kaldıran şey bu.
   */
  onProjectileExpired(projectile: Projectile): void {
    if (projectile.state.type !== 'flask') return;
    const owner = this.host.findPlayer(projectile.state.ownerId);
    if (!owner) return;
    this.splash(
      projectile.state.position, projectile.getAoeRadius(),
      Math.floor(projectile.state.damage * FLASK_GROUND_SPLASH_MULT),
      owner, projectile.state.ownerId, 'poison', 2, 0.2,
    );
  }

  // ---------- Tick ----------

  update(): void {
    if (this.zones.size === 0) return;
    const remove = this.removeBuf;
    remove.length = 0;

    for (const [id, zone] of this.zones) {
      const s = zone.state;
      s.ticksLeft -= 1;
      const owner = this.host.findPlayer(s.ownerId);

      if (s.kind === 'acid') {
        const age = s.totalTicks - s.ticksLeft;
        if (age % ACID_TICK_INTERVAL === 0) {
          const opts = HIT_OPTS;
          opts.damageType = 'poison';
          opts.severity = 'normal';
          opts.kx = 0;
          opts.ky = 0;
          opts.knockback = 0;
          opts.shake = 0.05;
          opts.canCrit = false;
          for (const [monsterId, monster] of this.host.monsters) {
            if (!monster.state.alive) continue;
            const dx = monster.state.position.x - s.position.x;
            const dy = monster.state.position.y - s.position.y;
            const reach = s.radius + monster.getRadius() * 0.5;
            if (dx * dx + dy * dy > reach * reach) continue;
            monster.applySlow(ACID_SLOW_MULT, ACID_SLOW_TICKS);
            this.host.hitMonster(monsterId, monster, zone.damage, owner, s.ownerId, opts);
          }
        }
      }

      if (s.ticksLeft <= 0) {
        if (s.kind === 'brew') this.detonateBrew(zone, owner);
        remove.push(id);
      }
    }

    for (let i = 0; i < remove.length; i++) this.zones.delete(remove[i]);
  }

  // ---------- İç ----------

  private addZone(
    kind: GroundZoneKind, ownerId: string, position: Vec2, radius: number,
    ticks: number, damage: number, heal: number,
  ): void {
    if (this.zones.size >= MAX_ZONES) {
      // En eskiyi düşür (Map ekleme sırasını korur).
      const oldest = this.zones.keys().next().value;
      if (oldest !== undefined) this.zones.delete(oldest);
    }
    nextZoneId += 1;
    const id = `zone_${nextZoneId}`;
    this.zones.set(id, {
      state: {
        id, ownerId, kind,
        position: { x: position.x, y: position.y },
        radius, ticksLeft: ticks, totalTicks: ticks,
      },
      damage, heal,
    });
  }

  /** Bir noktadan dışa doğru itmeli alan hasarı. */
  private splash(
    center: Vec2, radius: number, damage: number, owner: Player | undefined, ownerId: string,
    damageType: DamageType, knockback: number, shake: number, severity: 'normal' | 'heavy' = 'normal',
  ): void {
    const opts = HIT_OPTS;
    opts.damageType = damageType;
    opts.severity = severity;
    opts.knockback = knockback;
    opts.shake = shake;
    opts.canCrit = false;
    for (const [monsterId, monster] of this.host.monsters) {
      if (!monster.state.alive) continue;
      const dx = monster.state.position.x - center.x;
      const dy = monster.state.position.y - center.y;
      const reach = radius + monster.getRadius();
      if (dx * dx + dy * dy > reach * reach) continue;
      opts.kx = dx;
      opts.ky = dy;
      this.host.hitMonster(monsterId, monster, damage, owner, ownerId, opts);
    }
  }

  private detonateBrew(zone: Zone, owner: Player | undefined): void {
    const s = zone.state;
    this.splash(s.position, s.radius, zone.damage, owner, s.ownerId, 'fire', 6, 0.9, 'heavy');
    for (const ally of this.host.players.values()) {
      if (!ally.state.alive) continue;
      const dx = ally.state.position.x - s.position.x;
      const dy = ally.state.position.y - s.position.y;
      if (dx * dx + dy * dy > s.radius * s.radius) continue;
      this.host.healPlayer(ally, zone.heal, s.ownerId);
      ally.applyHaste(BREW_HASTE_MULT, BREW_HASTE_TICKS);
    }
  }
}
