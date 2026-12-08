// ==========================================
// Dungeon Mates — Silah Etkileri
//
// Temel saldırının silaha göre şekli ve isabet anındaki özel etkisi burada
// çözülür. Sayıların hepsi `shared/weapons.ts`'te (`WEAPONS`, `WEAPON_TUNING`);
// bu dosya yalnız onları mevcut sistemlere bağlar: mermi (Projectile), durumlar
// (Monster: yavaşlama, üşüme, sersemleme, yanma, kanama) ve SkillHost üzerinden
// hasar/şifa. Yeni bir paralel hasar yolu yok.
// ==========================================

import { MELEE_SPAWN_OFFSET } from '../shared/constants';
import {
  CHAIN_LENGTH,
  CLASS_STATS,
  MELEE_WEAPON_KINDS,
  PASSIVE_TUNING,
  SKILL_LINKS,
  CLASS_TECH_TUNING,
  SPLASH_CROWD,
  TICK_RATE,
  comboDamageMult,
  finisherFor,
  type DamageType,
  type FinisherDef,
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
import { markFinisherHit } from './entities/BossPoise';
import type { SkillHitOptions, SkillHost } from './SkillEffects';

/** Şifalı Dokunuş yarıçapı — Bitiriş'in ikinci dokunuşu aynı alanı arar. */
const PASSIVE_TOUCH_RADIUS = PASSIVE_TUNING.healer.radius;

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
const SPAWN_OFFSET = MELEE_SPAWN_OFFSET;

const rotate = (dir: Vec2, angle: number): Vec2 => {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return { x: dir.x * c - dir.y * s, y: dir.x * s + dir.y * c };
};

/** Bitiriş ek mermilerinin elementi — silahın kendi elementi. */
const elementOf = (weapon: WeaponDef): DamageType => {
  switch (weapon.kind) {
    case 'staff_fire': case 'flask_fire': return 'fire';
    case 'staff_frost': return 'ice';
    case 'staff_holy': case 'mace': case 'lantern': return 'holy';
    case 'flask_acid': return 'poison';
    default: return 'physical';
  }
};

/**
 * Bir temel saldırının mermilerini üretir. İlki döner; ikinci mermi varsa
 * (`double`, Bitiriş ek mermileri) `extra`'ya eklenir. Mana ve bekleme süresi
 * Player'ın işi. `step` zincir adımıdır (1..CHAIN_LENGTH); son adım Bitiriş.
 */
export function buildWeaponAttack(
  ownerId: string, cls: PlayerClass, attack: number, origin: Vec2, dir: Vec2,
  weapon: WeaponDef, extra: Projectile[], step = 1,
): Projectile {
  const p = buildPlainAttack(ownerId, cls, attack, origin, dir, weapon, extra);
  p.state.chain = step;
  if (step >= CHAIN_LENGTH) applyFinisherShape(p, cls, weapon, attack, origin, dir, extra);
  return p;
}

/** Bitiriş: hasar, erim, delme, ek mermiler. İsabetteki etkiler `applyWeaponOnHit`te. */
function applyFinisherShape(
  p: Projectile, cls: PlayerClass, weapon: WeaponDef, attack: number, origin: Vec2, dir: Vec2, extra: Projectile[],
): void {
  const f = finisherFor(cls, weapon.id);
  p.finisher = f;
  p.state.damage = Math.max(1, Math.floor(p.state.damage * f.damageMult));
  if (f.radiusMult !== 1) p.setRadius(p.getRadius() * f.radiusMult);
  if (f.aoeMult !== 1) p.scaleAoe(f.aoeMult);
  if (f.speedMult !== 1) {
    const vx = p.state.velocity.x;
    const vy = p.state.velocity.y;
    const speed = Math.sqrt(vx * vx + vy * vy);
    if (speed > 0) p.setSpeed(speed * f.speedMult);
  }
  // A faster shot with the same lifetime would also fly further: keep the reach
  // to what lifeMult asks for.
  const lifeMult = f.lifeMult / (f.speedMult > 0 ? f.speedMult : 1);
  if (lifeMult !== 1) p.setLifetimeTicks(p.state.lifetime * lifeMult);
  if (f.pierce > 0) p.pierceRemaining += f.pierce;
  if (f.shots) {
    const S = f.shots;
    const dmg = Math.max(1, Math.floor(attack * weapon.damageMult * S.damageMult));
    const element = elementOf(weapon);
    for (let i = 0; i < S.count; i++) {
      // Pairs fan out either side of the aim; a single extra goes down the middle.
      const side = S.count === 1 ? 0 : (i % 2 === 0 ? 1 : -1) * (Math.floor(i / 2) + 1);
      const d = side === 0 ? dir : rotate(dir, side * S.spread);
      const shot = new Projectile(p.state.ownerId, { x: origin.x + d.x * SPAWN_OFFSET, y: origin.y + d.y * SPAWN_OFFSET }, d, dmg, S.type);
      if (S.type === 'throwing_knife') {
        const speed = WEAPON_TUNING.ranged.speed;
        shot.setSpeed(speed);
        shot.setLifetimeTicks((CLASS_STATS[cls].attackRange * weapon.rangeMult / speed) * TICK_RATE);
      } else {
        shot.setLifetimeTicks(shot.state.lifetime * weapon.rangeMult);
      }
      if (element !== 'physical') shot.damageType = element;
      shot.state.chain = CHAIN_LENGTH;
      extra.push(shot);
    }
  }
}

function buildPlainAttack(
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

/**
 * İsabetten ÖNCE: bu hedefe karşı hasar çarpanı — silahın özelliği, Bitiriş'in
 * koşullu bonusu ve sınıf bağları (Çakılı Hedef, Gölge İşareti infazı).
 */
export function weaponPreHitMult(projectile: Projectile, monster: Monster, owner?: Player): number {
  const weapon = projectile.weapon;
  const ms = monster.state;
  let mult = 1;
  if (weapon?.special === 'smite' && ms.staggerTicks > 0) mult *= WEAPON_TUNING.smite.staggeredMult;
  const f = projectile.finisher;
  if (f) markFinisherHit(monster.poise); // [boss-poise] a Bitiriş knocks a boss off balance
  if (f && f.vsStunnedMult !== 1 && (ms.staggerTicks > 0 || ms.freezeTicks > 0)) mult *= f.vsStunnedMult;
  if (!owner) return mult;
  // Ritim: the streak's tier bonus (shared/moves.ts → COMBO_TIERS).
  mult *= comboDamageMult(owner.state.comboCount);
  const cls = owner.state.class;
  // Sınıf teknikleri (shared/moves.ts → CLASS_TECHS). A tech shot says its name on its first hit.
  const tech = projectile.state.tech;
  if (tech && !projectile.techAnnounced) {
    projectile.techAnnounced = true;
    owner.pushMoveEvent(tech, ms.id, ms.position.x, ms.position.y, 0);
  }
  // Savaşçı — Kalkan İtmesi: a finisher thrown from behind the raised shield.
  if (cls === 'warrior' && f && owner.shieldActive) {
    mult *= CLASS_TECH_TUNING.shieldBash.damageMult;
    owner.pushMoveEvent('shield_bash', ms.id, ms.position.x, ms.position.y, 0);
  }
  if (cls === 'rogue') {
    if (weapon) owner.noteBasicHit(); // Vur-Kaç: the roll that follows is rewarded
    // Arkadan Vuruş: the monster faces away from the rogue.
    const B = CLASS_TECH_TUNING.backstab;
    const bx = owner.state.position.x - ms.position.x;
    const by = owner.state.position.y - ms.position.y;
    const bd = Math.sqrt(bx * bx + by * by);
    if (bd > 0.01) {
      const fx = ms.facing === 'left' ? -1 : ms.facing === 'right' ? 1 : 0;
      const fy = ms.facing === 'up' ? -1 : ms.facing === 'down' ? 1 : 0;
      if ((fx * bx + fy * by) / bd < B.dot) {
        const boss = ms.type.startsWith('boss_');
        mult *= 1 + (B.mult - 1) * (boss ? B.bossFactor : 1);
        if (owner.takeBackstabLabel()) owner.pushMoveEvent('backstab', ms.id, ms.position.x, ms.position.y, 0);
      }
    }
  }
  // Okçu — Çakılı Hedef: every arrow the archer looses, skills included.
  if (cls === 'archer' && (ms.rootTicks ?? 0) > 0) mult *= SKILL_LINKS.archerRootedMult;
  // Haydut — Gölge İşareti: a finisher (Çapraz Kesik, Bıçak Fırtınası) executes the mark.
  if (cls === 'rogue' && f && (ms.markTicks ?? 0) > 0 && ms.markBy === owner.state.id) {
    const L = SKILL_LINKS.rogueMark;
    mult *= L.mult;
    ms.markTicks = 0;
    ms.markBy = undefined;
    owner.refundAbilityCooldown(L.cdRefund);
    owner.pushMoveEvent('execute', ms.id, ms.position.x, ms.position.y, 0);
  }
  return mult;
}

/**
 * Sıçrama hasarının kalabalık çarpanı: patlamanın tuttuğu ana hedef dışındaki
 * düşman sayısına göre (shared/weapons.ts → SPLASH_CROWD).
 */
export function splashCrowdMult(others: number): number {
  return 1 + SPLASH_CROWD.perTarget * Math.max(0, Math.min(SPLASH_CROWD.maxTargets, others) - 1);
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
  if (projectile.finisher && owner) applyFinisherOnHit(host, projectile, projectile.finisher, owner, monsterId, monster, dealt);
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
      const ticks = Math.round(T.ticks * (projectile.finisher?.bleedMult ?? 1));
      if (dealt > 0) monster.applyBleed(ticks, Math.max(1, Math.floor(owner.state.attack * T.attackMult)), ownerId);
      return;
    }
    case 'burn':
      if (dealt > 0) monster.applyBurn(Math.round(WEAPON_TUNING.burn.ticks * (projectile.finisher?.burnMult ?? 1)), ownerId);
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
      const healMult = projectile.finisher?.healMult ?? 1;
      if (target) host.healPlayer(target, Math.floor((T.base + owner.state.attack * T.attackMult) * healMult), ownerId);
      return;
    }
    case 'chain': {
      const T = WEAPON_TUNING.chain;
      const cx = monster.state.position.x;
      const cy = monster.state.position.y;
      // Pick the nearest few first, then hit: a hit can kill and reshuffle the room.
      chainIds.length = 0;
      chainTargets.length = 0;
      const jumps = T.jumps + (projectile.finisher?.chainJumps ?? 0);
      for (let jump = 0; jump < jumps; jump++) {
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

const BURST_OPTS: SkillHitOptions = {
  damageType: 'holy', severity: 'normal', kx: 0, ky: 0, knockback: 2, shake: 0.2, canCrit: false,
};

/**
 * Bitiriş'in isabet etkileri: sersemletme, ek itme, kutsal patlama, ikinci
 * dokunuş şifası, Kaynatma. Hedef bu vuruşla ölmüş olabilir.
 */
function applyFinisherOnHit(
  host: SkillHost, projectile: Projectile, f: FinisherDef, owner: Player,
  monsterId: string, monster: Monster, dealt: number,
): void {
  const ownerId = owner.state.id;
  const ms = monster.state;
  if (ms.alive) {
    if (f.stunTicks > 0) monster.applyStun(f.stunTicks, ownerId);
    if (f.knockback > 0) {
      const vx = projectile.state.velocity.x;
      const vy = projectile.state.velocity.y;
      const moving = vx * vx + vy * vy > 0.0001;
      const kx = moving ? vx : ms.position.x - owner.state.position.x;
      const ky = moving ? vy : ms.position.y - owner.state.position.y;
      monster.applyKnockback(kx, ky, f.knockback, 4);
    }
  }
  if (f.burst && dealt > 0) {
    const cx = ms.position.x;
    const cy = ms.position.y;
    const r = f.burst.radius;
    const dmg = Math.max(1, Math.floor(owner.state.attack * f.burst.damageMult));
    for (const [otherId, other] of host.monsters) {
      if (!other.state.alive || otherId === monsterId) continue;
      const dx = other.state.position.x - cx;
      const dy = other.state.position.y - cy;
      const reach = r + other.getRadius();
      if (dx * dx + dy * dy > reach * reach) continue;
      BURST_OPTS.kx = dx;
      BURST_OPTS.ky = dy;
      host.hitMonster(otherId, other, dmg, owner, ownerId, BURST_OPTS);
    }
    owner.pushMoveEvent('burst', monsterId, cx, cy, r);
  }
  // Şifalı Dokunuş GameRoom'da bir kez işler; Bitiriş farkı kadar ikinci kez.
  if (f.healMult > 1 && dealt > 0 && owner.state.class === 'healer' && projectile.weapon?.special !== 'heal_bolt') {
    const heal = Math.floor(owner.getTouchHeal() * (f.healMult - 1));
    if (heal > 0) {
      let target: Player = owner;
      let lowest = owner.state.hp / Math.max(1, owner.state.maxHp);
      const r2 = PASSIVE_TOUCH_RADIUS * PASSIVE_TOUCH_RADIUS;
      for (const ally of host.players.values()) {
        if (!ally.state.alive || ally === owner) continue;
        const dx = ally.state.position.x - owner.state.position.x;
        const dy = ally.state.position.y - owner.state.position.y;
        if (dx * dx + dy * dy > r2) continue;
        const ratio = ally.state.hp / Math.max(1, ally.state.maxHp);
        if (ratio < lowest) { lowest = ratio; target = ally; }
      }
      host.healPlayer(target, heal, ownerId);
    }
  }
  if (f.catalyze && host.catalyze) host.catalyze(ms.position, ownerId);
}
