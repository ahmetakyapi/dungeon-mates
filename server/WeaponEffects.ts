// ==========================================
// Dungeon Mates — Silah Etkileri
//
// Temel saldırının silaha göre şekli ve isabet anındaki özel etkisi burada
// çözülür. Sayıların hepsi `shared/weapons.ts`'te (`WEAPONS`, `WEAPON_TUNING`);
// bu dosya yalnız onları mevcut sistemlere bağlar: mermi (Projectile), durumlar
// (Monster: yavaşlama, üşüme, sersemleme, yanma, kanama) ve SkillHost üzerinden
// hasar/şifa. Yeni bir paralel hasar yolu yok.
// ==========================================

import {
  CLASS_STATS,
  MELEE_WEAPON_KINDS,
  TICK_RATE,
  WEAPON_TUNING,
  type PlayerClass,
  type ProjectileState,
  type Vec2,
  type WeaponDef,
  type WeaponKind,
} from '../shared/types';
import { Projectile, PROJECTILE_CONFIG } from './entities/Projectile';
import type { Monster } from './entities/Monster';
import type { Player } from './entities/Player';
import type { SkillHitOptions, SkillHost } from './SkillEffects';

/** Silah ailesinin attığı merminin türü (çizim ve temel hız/yarıçap buradan gelir). */
const KIND_PROJECTILE: Record<WeaponKind, ProjectileState['type']> = {
  sword: 'sword_slash',
  axe: 'sword_slash',
  spear: 'sword_slash',
  staff_fire: 'fireball',
  staff_frost: 'frost_bolt',
  tome: 'spark_bolt',
  bow: 'arrow',
  crossbow: 'arrow',
  twin_bow: 'arrow',
  staff_holy: 'holy_bolt',
  mace: 'sword_slash',
  lantern: 'holy_bolt',
  daggers: 'dagger_slash',
  saber: 'dagger_slash',
  shuriken: 'throwing_knife',
  flask_acid: 'flask',
  flask_fire: 'flask',
  bomb: 'flask',
};

/** Yakın dövüş darbesinin doğduğu uzaklık (karo) — menzil çarpanıyla ölçeklenir. */
const SPAWN_OFFSET = 0.5;

const rotate = (dir: Vec2, angle: number): Vec2 => {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return { x: dir.x * c - dir.y * s, y: dir.x * s + dir.y * c };
};

/**
 * Bir temel saldırının mermilerini üretir. İlki döner; ikinci mermi varsa
 * (`double`) `extra`'ya eklenir. Mana ve bekleme süresi Player'ın işi.
 */
export function buildWeaponAttack(
  ownerId: string, cls: PlayerClass, attack: number, origin: Vec2, dir: Vec2,
  weapon: WeaponDef, extra: Projectile[],
): Projectile {
  const type = KIND_PROJECTILE[weapon.kind];
  const base = PROJECTILE_CONFIG[type];
  const damage = Math.max(1, Math.floor(attack * weapon.damageMult));
  const nativeMelee = MELEE_WEAPON_KINDS.has(weapon.kind) && CLASS_STATS[cls].attackRange < 2;
  const isSlash = base.speed === 0;
  // A melee class's range multiplier moves and widens the swing itself.
  const reachMult = nativeMelee ? weapon.rangeMult : 1;
  const offset = SPAWN_OFFSET * (isSlash && weapon.kind !== 'spear' ? reachMult : 1);

  const make = (d: Vec2): Projectile => {
    const p = new Projectile(
      ownerId, { x: origin.x + d.x * offset, y: origin.y + d.y * offset }, d, damage, type,
    );
    p.weapon = weapon;
    return p;
  };

  if (weapon.special === 'double') {
    const spread = WEAPON_TUNING.double.spread;
    const second = make(rotate(dir, -spread));
    second.setLifetimeTicks(second.state.lifetime * weapon.rangeMult);
    extra.push(second);
  }
  const p = make(weapon.special === 'double' ? rotate(dir, WEAPON_TUNING.double.spread) : dir);

  if (weapon.kind === 'spear') {
    // A thrust: a narrow hit that travels forward and passes through the line.
    const T = WEAPON_TUNING.thrust;
    const slashReach = SPAWN_OFFSET + base.radius;
    const travel = Math.max(0.2, slashReach * weapon.rangeMult - SPAWN_OFFSET - T.radius);
    p.setRadius(T.radius);
    p.setSpeed(T.speed);
    p.setLifetimeTicks((travel / T.speed) * TICK_RATE);
  } else if (weapon.kind === 'mace') {
    p.setRadius(WEAPON_TUNING.smite.radius);
    p.damageType = 'holy';
  } else if (isSlash) {
    p.setRadius(base.radius * reachMult * (weapon.special === 'cleave' ? WEAPON_TUNING.cleave.radiusMult : 1));
  } else if (weapon.kind === 'shuriken') {
    // Range comes from the class's own reach, not from the knife's default flight.
    const speed = WEAPON_TUNING.ranged.speed;
    p.setSpeed(speed);
    p.setLifetimeTicks((CLASS_STATS[cls].attackRange * weapon.rangeMult / speed) * TICK_RATE);
  } else {
    if (weapon.kind === 'staff_frost') {
      // The monsters' frost bolt is slow on purpose; the staff flies like a fireball.
      p.setSpeed(PROJECTILE_CONFIG.fireball.speed);
      p.setLifetimeTicks(PROJECTILE_CONFIG.fireball.lifetime * TICK_RATE);
    }
    p.setLifetimeTicks(p.state.lifetime * weapon.rangeMult);
  }

  switch (weapon.special) {
    case 'cleave': p.pierceRemaining = WEAPON_TUNING.cleave.maxTargets - 1; break;
    case 'pierce': p.pierceRemaining = WEAPON_TUNING.pierce.extraTargets; break;
    case 'slow': p.damageType = 'ice'; break;
    case 'chain': p.damageType = 'fire'; break;
    case 'burn': p.damageType = 'fire'; break;
    case 'splash_big':
      p.scaleAoe(WEAPON_TUNING.splash_big.aoeMult);
      // Iron and powder, not acid: it can shatter what the frost flask chilled.
      p.damageType = 'physical';
      break;
    default: break;
  }
  return p;
}

/** İsabetten ÖNCE: bu hedefe karşı hasar çarpanı. */
export function weaponPreHitMult(weapon: WeaponDef | null, monster: Monster): number {
  if (weapon?.special === 'smite' && monster.state.staggerTicks > 0) {
    return WEAPON_TUNING.smite.staggeredMult;
  }
  return 1;
}

/** Yere düşen / yana sıçrayan hasarın bırakacağı yanma süresi (0 = yok). */
export function weaponSplashBurnTicks(weapon: WeaponDef | null): number {
  return weapon?.special === 'burn' ? WEAPON_TUNING.burn.ticks : 0;
}

const CHAIN_OPTS: SkillHitOptions = {
  damageType: 'fire', severity: 'normal', kx: 0, ky: 0, knockback: 1, shake: 0.15, canCrit: false,
};
const chainIds: string[] = [];
const chainTargets: Monster[] = [];

/**
 * İsabetten SONRA: silahın özel etkisi. `dealt` asıl hedefe gerçekten giren
 * hasar; mermi bir yeteneğe aitse (`projectile.weapon` yok) hiçbir şey yapmaz.
 */
export function applyWeaponOnHit(
  host: SkillHost, projectile: Projectile, owner: Player | undefined,
  monsterId: string, monster: Monster, dealt: number,
): void {
  const weapon = projectile.weapon;
  if (!weapon || !owner) return;
  const ownerId = owner.state.id;

  switch (weapon.special) {
    case 'slow': {
      const T = WEAPON_TUNING.slow;
      monster.applySlow(T.mult, T.ticks);
      monster.applyChill(T.chillTicks);
      return;
    }
    case 'smite':
      monster.applyStun(WEAPON_TUNING.smite.stunTicks);
      return;
    case 'bleed': {
      const T = WEAPON_TUNING.bleed;
      if (dealt > 0) monster.applyBleed(T.ticks, Math.max(1, Math.floor(owner.state.attack * T.attackMult)), ownerId);
      return;
    }
    case 'burn':
      if (dealt > 0) monster.applyBurn(WEAPON_TUNING.burn.ticks, ownerId);
      return;
    case 'heal_bolt': {
      if (dealt <= 0) return;
      const T = WEAPON_TUNING.heal_bolt;
      let target: Player | null = null;
      let lowest = 1;
      for (const ally of host.players.values()) {
        if (!ally.state.alive) continue;
        const dx = ally.state.position.x - owner.state.position.x;
        const dy = ally.state.position.y - owner.state.position.y;
        if (dx * dx + dy * dy > T.radius * T.radius) continue;
        const ratio = ally.state.hp / Math.max(1, ally.state.maxHp);
        if (ratio < lowest) {
          lowest = ratio;
          target = ally;
        }
      }
      if (target) host.healPlayer(target, Math.floor(T.base + owner.state.attack * T.attackMult), ownerId);
      return;
    }
    case 'chain': {
      const T = WEAPON_TUNING.chain;
      const cx = monster.state.position.x;
      const cy = monster.state.position.y;
      // Pick the nearest few first, then hit: a hit can kill and reshuffle the room.
      chainIds.length = 0;
      chainTargets.length = 0;
      for (let jump = 0; jump < T.jumps; jump++) {
        let bestId = '';
        let best: Monster | null = null;
        let bestSq = T.radius * T.radius;
        for (const [otherId, other] of host.monsters) {
          if (!other.state.alive || otherId === monsterId || chainIds.includes(otherId)) continue;
          const dx = other.state.position.x - cx;
          const dy = other.state.position.y - cy;
          const dSq = dx * dx + dy * dy;
          if (dSq <= bestSq) {
            bestSq = dSq;
            best = other;
            bestId = otherId;
          }
        }
        if (!best) break;
        chainIds.push(bestId);
        chainTargets.push(best);
      }
      const damage = Math.max(1, Math.floor(projectile.state.damage * T.damageMult));
      for (let i = 0; i < chainTargets.length; i++) {
        const other = chainTargets[i];
        if (!other.state.alive) continue;
        CHAIN_OPTS.kx = other.state.position.x - cx;
        CHAIN_OPTS.ky = other.state.position.y - cy;
        host.hitMonster(chainIds[i], other, damage, owner, ownerId, CHAIN_OPTS);
      }
      return;
    }
    default:
      return;
  }
}
