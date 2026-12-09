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
  PASSIVE_TUNING,
  SKILL_LINKS,
  CLASS_TECH_TUNING,
  type DamageType,
  type GroundZoneKind,
  type GroundZoneState,
  type Vec2,
} from '../shared/types';
import type { Player, ServerAbilityResult, ServerSecondaryResult, ServerUltimateResult } from './entities/Player';
import type { Monster } from './entities/Monster';
import type { Projectile } from './entities/Projectile';
import { weaponSplashBurnTicks } from './WeaponEffects';

/** Asit havuzu hasar aralığı (tick). */
const ACID_TICK_INTERVAL = 10;
const ACID_SLOW_MULT = 0.6;
const ACID_SLOW_TICKS = 16;
/** Yere düşen şişe, doğrudan isabetin yan hasarıyla aynı oranda vurur. */
const FLASK_GROUND_SPLASH_MULT = 0.6;
const BREW_HASTE_MULT = 1.25;
const BREW_HASTE_TICKS = 5 * TICK_RATE;
/** Alev alanı (Işınlanma) ve buz alanı (Buz Şişesi) darbe aralığı (tick). */
const EMBER_TICK_INTERVAL = 10;
const FROST_TICK_INTERVAL = 8;
/** Yalnız görsel işaret olan alanların ömrü (tick). */
const MARKER_TICKS = 10;
/** Kapanan tuzağın yerde kaldığı süre (tick). */
const SNARE_SPRUNG_TICKS = 14;
/** Sisin içindeki canavarın körlüğü her tick bu kadar tazelenir. */
const SMOKE_BLIND_TICKS = 4;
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
  /** > 0: isabet ayrıca bu kadar tick yakar (Yangın Şişesi). */
  burnTicks?: number;
};

/** GameRoom'un yetenek etkilerine açtığı dar yüzey. */
export interface SkillHost {
  readonly monsters: Map<string, Monster>;
  readonly players: Map<string, Player>;
  /** Kimlikten oyuncu (alan sahibi odadan ayrılmış olabilir). */
  findPlayer(playerId: string): Player | undefined;
  /** Tek bir canavara hasar: çarpanlar, tehdit, can çalma, hasar yazısı, ölüm. */
  hitMonster(monsterId: string, monster: Monster, rawDamage: number, owner: Player | undefined, ownerId: string, opts: SkillHitOptions): void;
  /** [duel] Aynı taraf mı? Düello dışında herkes dost. */
  allies?(aId: string, bId: string): boolean;
  /** Bir oyuncuyu iyileştir ve yeşil sayıyı yayınla. */
  healPlayer(target: Player, amount: number, sourceId: string): void;
  /**
   * Simyacı — Kaynatma (shared/moves.ts): `pos` sahibin bir asit/buz alanının
   * içindeyse alanı tazeler ve hemen vurur. GameRoom `SkillEffects.catalyze`e bağlar.
   */
  catalyze?(pos: Vec2, ownerId: string): boolean;
}

type Zone = {
  state: GroundZoneState;
  /** acid: her darbenin hasarı. brew: patlama hasarı. */
  damage: number;
  /** brew: patlamanın dostlara verdiği şifa. */
  heal: number;
  /** snare: kök süresi. frost: üşüme süresi. */
  effectTicks: number;
  /** snare: tetik yarıçapı ve kurulma süresi. */
  triggerRadius: number;
  armTicks: number;
};

let nextZoneId = 0;
/** Test hook (scripts/bot-check.ts): restart the zone id counter so seeded runs do not depend on run order. */
export function resetZoneIds(): void { nextZoneId = 0; }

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
        // Gölge İşareti (shared/moves.ts): a finisher executes it later.
        monster.state.markTicks = SKILL_LINKS.rogueMark.ticks;
        monster.state.markBy = player.state.id;
        this.host.hitMonster(monsterId, monster, result.damage, player, player.state.id, opts);
      }
      return;
    }

    if (result.type === 'acid_flask') {
      this.splash(result.position, result.radius, result.splashDamage, player, player.state.id, 'poison', 2, 0.35);
      this.addZone('acid', player.state.id, result.position, result.radius, result.durationTicks, result.tickDamage, 0);
    }
  }

  /** Player.useSecondary'nin sonuçları — ikinci yeteneklerin hepsi buradan geçer. */
  resolveSecondary(player: Player, result: ServerSecondaryResult): void {
    const ownerId = player.state.id;
    switch (result.type) {
      case 'ground_slam': {
        this.splash(result.position, result.radius, result.damage, player, ownerId, 'physical', 2, 0.7, 'heavy');
        for (const monster of this.host.monsters.values()) {
          if (!monster.state.alive) continue;
          const dx = monster.state.position.x - result.position.x;
          const dy = monster.state.position.y - result.position.y;
          const reach = result.radius + monster.getRadius();
          if (dx * dx + dy * dy > reach * reach) continue;
          monster.applyStun(result.stunTicks, ownerId);
          monster.addThreat(ownerId, result.threat);
        }
        this.addZone('quake', ownerId, result.position, result.radius, MARKER_TICKS, 0, 0);
        return;
      }
      case 'blink': {
        this.addZone('ember', ownerId, result.from, result.radius, result.durationTicks, result.tickDamage, 0);
        this.addZone('blink', ownerId, result.to, 0.9, MARKER_TICKS, 0, 0);
        return;
      }
      case 'snare': {
        const zone = this.addZone('snare', ownerId, result.position, result.radius, result.lifeTicks, result.damage, 0);
        zone.state.phase = 0;
        zone.effectTicks = result.rootTicks;
        zone.triggerRadius = result.triggerRadius;
        zone.armTicks = result.armTicks;
        return;
      }
      case 'holy_ward':
        // Applied by Player.useSecondary; the barrier itself is the visual.
        return;
      case 'smoke_bomb': {
        this.addZone('smoke', ownerId, result.position, result.radius, result.durationTicks, 0, 0);
        // Everything caught in the cloud forgets the rogue on the spot.
        for (const monster of this.host.monsters.values()) {
          if (!monster.state.alive || !this.inZone(monster, result.position, result.radius)) continue;
          monster.dropThreat(ownerId);
          monster.applyBlind(SMOKE_BLIND_TICKS);
        }
        return;
      }
      case 'frost_flask': {
        this.splash(result.position, result.radius, result.damage, player, ownerId, 'ice', 1.5, 0.35);
        // Donmuş Asit (shared/moves.ts → CLASS_TECH_TUNING.frozenAcid): what stands in the
        // alchemist's own acid freezes solid — before Kaynatma refreshes the pool.
        this.freezeAcid(result.position, result.radius, ownerId, player);
        // Kaynatma: the frost flask boils an acid pool it lands in.
        this.catalyze(result.position, ownerId, 'acid');
        const zone = this.addZone('frost', ownerId, result.position, result.radius, result.durationTicks, 0, 0);
        zone.effectTicks = result.chillTicks;
        return;
      }
    }
  }

  /** Donmuş Asit: monsters inside both the frost burst and one of the owner's acid pools freeze. */
  private freezeAcid(pos: Vec2, radius: number, ownerId: string, player: Player | undefined): void {
    const F = CLASS_TECH_TUNING.frozenAcid;
    let said = false;
    for (const [id, monster] of this.host.monsters) {
      if (!monster.state.alive || !this.inZone(monster, pos, radius)) continue;
      let inAcid = false;
      for (const zone of this.zones.values()) {
        const s = zone.state;
        if (s.kind !== 'acid' || s.ownerId !== ownerId) continue;
        if (this.inZone(monster, s.position, s.radius)) { inAcid = true; break; }
      }
      if (!inAcid) continue;
      const boss = monster.state.type.startsWith('boss_');
      const ticks = Math.round(F.freezeTicks * (boss ? F.bossFactor : 1));
      monster.state.freezeTicks = Math.max(monster.state.freezeTicks, ticks);
      if (!said && player) {
        said = true;
        player.pushMoveEvent('frozen_acid', id, monster.state.position.x, monster.state.position.y, 0);
      }
    }
  }

  /**
   * Simyacı pasifi — Damıtma Artığı. A monster that dies inside one of an
   * alchemist's zones lets off a puff that heals and feeds mana to allies near it.
   */
  onMonsterKilled(monster: Monster): void {
    if (this.zones.size === 0) return;
    const pos = monster.state.position;
    for (const zone of this.zones.values()) {
      const s = zone.state;
      if (s.kind !== 'acid' && s.kind !== 'frost' && s.kind !== 'brew') continue;
      if (!this.inZone(monster, s.position, s.radius)) continue;
      const owner = this.host.findPlayer(s.ownerId);
      if (!owner || owner.state.class !== 'alchemist') continue;
      const T = PASSIVE_TUNING.alchemist;
      const heal = Math.floor(T.healBase + owner.state.attack * T.healAttackMult);
      for (const ally of this.host.players.values()) {
        if (!ally.state.alive) continue;
        const dx = ally.state.position.x - pos.x;
        const dy = ally.state.position.y - pos.y;
        if (dx * dx + dy * dy > T.radius * T.radius) continue;
        this.host.healPlayer(ally, heal, s.ownerId);
        ally.state.mana = Math.min(ally.state.maxMana, ally.state.mana + T.mana);
      }
      this.addZone('puff', s.ownerId, pos, T.radius, MARKER_TICKS, 0, 0);
      return; // one puff per kill, however many zones overlap
    }
  }

  private inZone(monster: Monster, center: Vec2, radius: number): boolean {
    const dx = monster.state.position.x - center.x;
    const dy = monster.state.position.y - center.y;
    const reach = radius + monster.getRadius() * 0.5;
    return dx * dx + dy * dy <= reach * reach;
  }

  private resetOpts(damageType: DamageType, shake: number): SkillHitOptions {
    const opts = HIT_OPTS;
    opts.damageType = damageType;
    opts.severity = 'normal';
    opts.kx = 0;
    opts.ky = 0;
    opts.knockback = 0;
    opts.shake = shake;
    opts.canCrit = false;
    return opts;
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
    // A weapon may change what the flask is made of (fire, a plain iron bomb).
    HIT_OPTS.burnTicks = weaponSplashBurnTicks(projectile.weapon);
    this.splash(
      projectile.state.position, projectile.getAoeRadius(),
      Math.floor(projectile.state.damage * FLASK_GROUND_SPLASH_MULT),
      owner, projectile.state.ownerId, projectile.damageType ?? 'poison', 2, 0.2,
    );
    HIT_OPTS.burnTicks = 0;
    if (projectile.finisher?.catalyze) this.catalyze(projectile.state.position, projectile.state.ownerId);
  }

  /**
   * Simyacı — Kaynatma (shared/moves.ts → SKILL_LINKS.alchemistCatalyze). If
   * `pos` lies in one of the owner's acid pools (or frost patches, unless
   * `only` says acid), the zone lives longer and pulses at once: an acid pool
   * hits everything in it for `pulseMult` × its tick damage, a frost patch
   * chills hard. One zone per call. Returns whether anything boiled.
   */
  catalyze(pos: Vec2, ownerId: string, only?: 'acid'): boolean {
    if (this.zones.size === 0) return false;
    const L = SKILL_LINKS.alchemistCatalyze;
    for (const zone of this.zones.values()) {
      const s = zone.state;
      if (s.ownerId !== ownerId) continue;
      if (s.kind !== 'acid' && (only === 'acid' || s.kind !== 'frost')) continue;
      const dx = pos.x - s.position.x;
      const dy = pos.y - s.position.y;
      if (dx * dx + dy * dy > s.radius * s.radius) continue;
      s.ticksLeft = Math.min(s.totalTicks, s.ticksLeft + L.refreshTicks);
      const owner = this.host.findPlayer(ownerId);
      if (s.kind === 'acid') {
        const opts = this.resetOpts('poison', 0.35);
        opts.severity = 'heavy';
        for (const [monsterId, monster] of this.host.monsters) {
          if (!monster.state.alive || !this.inZone(monster, s.position, s.radius)) continue;
          this.host.hitMonster(monsterId, monster, Math.max(1, Math.floor(zone.damage * L.pulseMult)), owner, ownerId, opts);
        }
      } else {
        for (const monster of this.host.monsters.values()) {
          if (!monster.state.alive || !this.inZone(monster, s.position, s.radius)) continue;
          monster.applyChill(L.chillTicks);
        }
      }
      this.addZone('catalyst', ownerId, s.position, s.radius, MARKER_TICKS + 4, 0, 0);
      owner?.pushMoveEvent('catalyst', ownerId, s.position.x, s.position.y, s.radius);
      return true;
    }
    return false;
  }

  /** A short-lived visual marker zone (no effect of its own). */
  addMarker(kind: GroundZoneKind, ownerId: string, position: Vec2, radius: number): void {
    this.addZone(kind, ownerId, position, radius, MARKER_TICKS + 2, 0, 0);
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

      if (s.kind === 'ember') {
        const age = s.totalTicks - s.ticksLeft;
        if (age % EMBER_TICK_INTERVAL === 0) {
          const opts = this.resetOpts('fire', 0.05);
          for (const [monsterId, monster] of this.host.monsters) {
            if (!monster.state.alive || !this.inZone(monster, s.position, s.radius)) continue;
            this.host.hitMonster(monsterId, monster, zone.damage, owner, s.ownerId, opts);
          }
        }
      } else if (s.kind === 'frost') {
        const age = s.totalTicks - s.ticksLeft;
        if (age % FROST_TICK_INTERVAL === 0) {
          for (const monster of this.host.monsters.values()) {
            if (!monster.state.alive || !this.inZone(monster, s.position, s.radius)) continue;
            monster.applyChill(zone.effectTicks);
          }
        }
      } else if (s.kind === 'smoke') {
        for (const monster of this.host.monsters.values()) {
          if (!monster.state.alive || !this.inZone(monster, s.position, s.radius)) continue;
          monster.applyBlind(SMOKE_BLIND_TICKS);
        }
      } else if (s.kind === 'snare' && s.phase === 0 && s.totalTicks - s.ticksLeft >= zone.armTicks) {
        let sprung = false;
        for (const monster of this.host.monsters.values()) {
          if (!monster.state.alive || !this.inZone(monster, s.position, zone.triggerRadius)) continue;
          sprung = true;
          break;
        }
        if (sprung) {
          s.phase = 1;
          s.ticksLeft = SNARE_SPRUNG_TICKS;
          s.totalTicks = SNARE_SPRUNG_TICKS;
          const opts = this.resetOpts('poison', 0.3);
          for (const [monsterId, monster] of this.host.monsters) {
            if (!monster.state.alive || !this.inZone(monster, s.position, s.radius)) continue;
            // Root first: the hit may kill, and a corpse needs no root.
            monster.applyRoot(zone.effectTicks);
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
  ): Zone {
    if (this.zones.size >= MAX_ZONES) {
      // En eskiyi düşür (Map ekleme sırasını korur).
      const oldest = this.zones.keys().next().value;
      if (oldest !== undefined) this.zones.delete(oldest);
    }
    nextZoneId += 1;
    const id = `zone_${nextZoneId}`;
    const zone: Zone = {
      state: {
        id, ownerId, kind,
        position: { x: position.x, y: position.y },
        radius, ticksLeft: ticks, totalTicks: ticks,
      },
      damage, heal, effectTicks: 0, triggerRadius: 0, armTicks: 0,
    };
    this.zones.set(id, zone);
    return zone;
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
