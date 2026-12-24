import { MELEE_SLASH_RADIUS } from '../../shared/constants';
import {
  type FinisherDef,
  ProjectileState,
  Vec2,
  TileType,
  TICK_RATE,
  type DamageType,
  type WeaponDef,
} from '../../shared/types';

let nextProjectileId = 0;
/** Test hook (scripts/bot-check.ts): restart the projectile id counter so seeded runs do not depend on run order. */
export function resetProjectileIds(): void { nextProjectileId = 0; }

const generateProjectileId = (): string => {
  nextProjectileId += 1;
  return `p${nextProjectileId.toString(36)}`;
};

export const PROJECTILE_CONFIG = {
  arrow: { speed: 8, lifetime: 1.2, radius: 0.2, aoe: false },
  fireball: { speed: 5, lifetime: 1.5, radius: 0.3, aoe: true, aoeRadius: 1.5 },
  sword_slash: { speed: 0, lifetime: 0.15, radius: MELEE_SLASH_RADIUS.sword_slash, aoe: false },
  holy_bolt: { speed: 6, lifetime: 1.3, radius: 0.25, aoe: false },
  // Monster projectiles — deliberately slower than player shots so they read as
  // dodgeable threats rather than hitscan.
  stone_shard: { speed: 4.5, lifetime: 2.0, radius: 0.28, aoe: false },
  spirit_bolt: { speed: 5.5, lifetime: 1.8, radius: 0.26, aoe: false },
  // Haydut — a shorter, quicker cut than the warrior's slash.
  dagger_slash: { speed: 0, lifetime: 0.1, radius: MELEE_SLASH_RADIUS.dagger_slash, aoe: false },
  // Bıçak Fırtınası — fast, short-lived; ~3.8 tiles of reach.
  throwing_knife: { speed: 9, lifetime: 0.42, radius: 0.22, aoe: false },
  // Simyacı — a lobbed flask. Lifetime IS its range (~4.2 tiles): it bursts where
  // it lands even when it hits nothing, see SkillEffects.onProjectileExpired.
  flask: { speed: 6.5, lifetime: 0.65, radius: 0.28, aoe: true, aoeRadius: 1.25 },
  bone_bolt: { speed: 4.8, lifetime: 1.9, radius: 0.26, aoe: false },
  // Slow on purpose: the hit also slows, so the dodge window has to be generous.
  frost_bolt: { speed: 4.2, lifetime: 2.0, radius: 0.28, aoe: false },
  ember_bolt: { speed: 5.8, lifetime: 1.6, radius: 0.27, aoe: false },
  // Fırtına Kitabı — quick and single-target; the chain is resolved on hit.
  spark_bolt: { speed: 7, lifetime: 1.07, radius: 0.25, aoe: false },
  // Derin Nişancı: the dodge is the 1.5 s aim, not the flight. Fast and thin.
  sniper_bolt: { speed: 12, lifetime: 1.0, radius: 0.22, aoe: false },
} as const;

export class Projectile {
  public state: ProjectileState;
  /**
   * How many more monsters this projectile can pass through. 0 = stops on first
   * hit (the default for every normal attack).
   */
  public pierceRemaining = 0;
  /** Monsters already hit, so one pass cannot damage the same target twice. */
  public readonly piercedIds: string[] = [];
  /**
   * The weapon behind a BASIC attack (null for abilities, ultimates and monster
   * shots). `server/WeaponEffects.ts` reads it to apply the weapon's special.
   */
  public weapon: WeaponDef | null = null;
  /** Mana handed back to the owner when this basic lands (once; Player.createAttack). */
  public manaRefund = 0;
  /** Overrides the damage type GameRoom derives from the projectile type. */
  public damageType: DamageType | null = null;
  /**
   * Hamleler (shared/moves.ts): the chain finisher this projectile carries, or
   * null. `server/WeaponEffects.ts` reads it before and after the hit. Set on
   * the third step of a basic-attack chain and on a few ultimates' pieces.
   */
  public finisher: FinisherDef | null = null;
  private radius: number;
  private isAoe: boolean;
  private aoeRadius: number;

  constructor(
    ownerId: string,
    position: Vec2,
    direction: Vec2,
    damage: number,
    type: ProjectileState['type'],
  ) {
    const config = PROJECTILE_CONFIG[type];
    const speed = config.speed;

    this.state = {
      id: generateProjectileId(),
      ownerId,
      position: { x: position.x, y: position.y },
      velocity: { x: direction.x * speed, y: direction.y * speed },
      direction: { x: direction.x, y: direction.y },
      damage,
      lifetime: config.lifetime * TICK_RATE,
      type,
    };

    this.radius = config.radius;
    this.isAoe = 'aoe' in config && config.aoe === true;
    this.aoeRadius = 'aoeRadius' in config ? (config as { aoeRadius: number }).aoeRadius : 0;
  }

  getRadius(): number {
    return this.radius;
  }

  /** Büyücü pasifi (Arkan Birikimi): harder hit, wider blast. */
  empower(damageMult: number, aoeMult: number): void {
    this.state.damage = Math.floor(this.state.damage * damageMult);
    this.aoeRadius *= aoeMult;
    this.state.empowered = true;
  }

  /**
   * Büyücü — Arkan Mızrağı (shared/moves.ts → CLASS_TECH_TUNING.arcaneLance): the big
   * shot against a lone target stops being a blast and becomes a fast piercing lance.
   */
  makeLance(damageMult: number, pierce: number, speedMult: number, lifeMult: number): void {
    this.state.damage = Math.floor(this.state.damage * damageMult);
    this.isAoe = false;
    this.aoeRadius = 0;
    this.pierceRemaining += pierce;
    this.setSpeed(Math.hypot(this.state.velocity.x, this.state.velocity.y) * speedMult);
    this.setLifetimeTicks(this.state.lifetime * lifeMult);
    this.state.empowered = true;
    this.state.tech = 'lance';
  }

  /** Okçu — Sıçrama Atışı: the first arrow out of a roll pierces and hits harder. */
  makeLeapShot(damageMult: number, pierce: number, speedMult: number): void {
    this.state.damage = Math.floor(this.state.damage * damageMult);
    this.pierceRemaining += pierce;
    this.setSpeed(Math.hypot(this.state.velocity.x, this.state.velocity.y) * speedMult);
    this.state.tech = 'leap_shot';
  }

  /** Şifacı — Kutsanmış Oklar: a holy bolt in the wake of Şifa Dalgası. `announce` false: the word is said once per wave. */
  makeBlessed(damageMult: number, pierce: number, announce: boolean): void {
    this.state.damage = Math.floor(this.state.damage * damageMult);
    this.pierceRemaining += pierce;
    this.state.tech = 'blessed';
    this.techAnnounced = !announce;
  }

  /** The tech's word has been said once (first hit only). */
  public techAnnounced = false;

  /** Weapon shaping — basic attacks only (`server/WeaponEffects.ts`). */
  setSpeed(speed: number): void {
    this.state.velocity.x = this.state.direction.x * speed;
    this.state.velocity.y = this.state.direction.y * speed;
  }

  setLifetimeTicks(ticks: number): void {
    this.state.lifetime = Math.max(1, Math.round(ticks));
  }

  setRadius(radius: number): void {
    this.radius = radius;
  }

  scaleAoe(mult: number): void {
    this.aoeRadius *= mult;
  }

  getIsAoe(): boolean {
    return this.isAoe;
  }

  getAoeRadius(): number {
    return this.aoeRadius;
  }

  update(tiles: TileType[][]): boolean {
    this.state.lifetime -= 1;

    if (this.state.lifetime <= 0) {
      return false;
    }

    const dx = this.state.velocity.x / TICK_RATE;
    const dy = this.state.velocity.y / TICK_RATE;
    const nextX = this.state.position.x + dx;
    const nextY = this.state.position.y + dy;

    // Bounds check on destination
    const tileX = Math.floor(nextX);
    const tileY = Math.floor(nextY);
    const w = tiles[0]?.length ?? 0;
    const h = tiles.length;

    if (tileX < 0 || tileY < 0 || tileX >= w || tileY >= h) {
      return false;
    }

    // Ray march: check intermediate tiles for fast projectiles that might skip walls
    const dist = Math.abs(dx) + Math.abs(dy); // Manhattan distance in tiles
    if (dist > 0.8) {
      // Step through intermediate tiles (simple DDA)
      const steps = Math.ceil(dist * 2);
      const stepX = dx / steps;
      const stepY = dy / steps;
      let cx = this.state.position.x;
      let cy = this.state.position.y;
      for (let s = 1; s <= steps; s++) {
        cx += stepX;
        cy += stepY;
        const tx = Math.floor(cx);
        const ty = Math.floor(cy);
        if (tx < 0 || ty < 0 || tx >= w || ty >= h) return false;
        const t = tiles[ty][tx];
        if (t === 'wall' || t === 'door_sealed') return false; // mühürlü kapı da durdurur
      }
    } else {
      // Short distance — just check destination
      if (tiles[tileY][tileX] === 'wall' || tiles[tileY][tileX] === 'door_sealed') {
        return false;
      }
    }

    this.state.position.x = nextX;
    this.state.position.y = nextY;

    return true;
  }

  checkCircleCollision(targetPos: Vec2, targetRadius: number): boolean {
    const dx = this.state.position.x - targetPos.x;
    const dy = this.state.position.y - targetPos.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    return dist < this.radius + targetRadius;
  }

  getAoeTargetsInRange(targetPos: Vec2, targetRadius: number): boolean {
    if (!this.isAoe) return false;
    const dx = this.state.position.x - targetPos.x;
    const dy = this.state.position.y - targetPos.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    return dist < this.aoeRadius + targetRadius;
  }

  getState(): ProjectileState {
    // Return direct reference — serialized by Socket.IO before next mutation
    return this.state;
  }
}
