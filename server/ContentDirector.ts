// ==========================================================================
// ContentDirector — the room-level half of content pack 2.
//
// Monster AI (entities/ContentAI.ts, BossMechanics.ts) only ever *asks* for
// things: a danger zone here, two adds there, a sip of someone's mana. This
// class is what answers. It owns
//   - the ground dangers (arm → hit → linger) and their damage,
//   - summons requested by monsters and bosses,
//   - the support links that need to see other monsters (cursed skull aura,
//     cultist ward target, spriggan saplings),
//   - what happens when the new types die or are born (plague cloud, chaos
//     split, the mimic in the chest).
//
// It talks to GameRoom through ContentHost, the same way SkillEffects does, so
// GameRoom's own code only grows by a few call sites.
// ==========================================================================
import { nanoid } from 'nanoid';
import type { Monster } from './entities/Monster';
import type { Player } from './entities/Player';
import { type DangerRequest, scaleTelegraph } from './entities/MonsterAI';
import { PowerUpDirector } from './PowerUpDirector';
import {
  MONSTER_BEHAVIOR,
  MONSTER_ROLE,
  DANGER_CIRCLE,
  DANGER_LINE,
  DANGER_RING,
  dangerContains,
  isBossMonster,
  SOLO_BOSS_TUNING,
  BOSS_ROOM_BODIES_BY_PARTY,
  canBeElite,
  themeFloorOf,
  type LootState,
  bossLore,
  type DangerState,
  type DamageType,
  type DifficultyDef,
  type DungeonRoom,
  type MonsterType,
  type TileType,
  type Vec2,
} from '../shared/types';

export interface ContentHost {
  /** [duel] Aynı taraf mı? (Güç Küresi paylaşımı) */
  allies?(aId: string, bId: string): boolean;
  readonly monsters: Map<string, Monster>;
  readonly players: Map<string, Player>;
  getTiles(): TileType[][];
  getFloor(): number;
  findRoom(roomId: number): DungeonRoom | undefined;
  roomAt(pos: Vec2): DungeonRoom | undefined;
  /** Spawn one fully scaled monster into a room and register it. */
  spawnMonster(type: MonsterType, pos: Vec2, room: DungeonRoom): Monster;
  /** A free floor point near `pos` inside `room`. */
  safePoint(room: DungeonRoom, pos: Vec2): Vec2;
  /**
   * Damage one player from a monster-side source: difficulty and floor modifiers,
   * the damage number, knockback and death are all handled.
   */
  hurtPlayer(player: Player, rawDamage: number, sourceId: string, opts: {
    damageType?: DamageType; fromX: number; fromY: number; knockback?: number; shake?: number;
  }): boolean;
  dropLoot(pos: Vec2): void;
  /** Guaranteed gold (× `goldMult` of the floor's pile), a potion, optionally a damage boost. */
  dropTreasure(pos: Vec2, goldMult: number, withBoost: boolean): void;
  announce(text: string): void;
  bossSay(monsterId: string, bossType: string, line: string, phase: number): void;
  /** The room's difficulty tier: telegraph length, ability haste, boss extras. */
  difficulty(): DifficultyDef;
  /** Show a green heal number over a monster. */
  healNumber(monsterId: string, amount: number): void;
  /** Loot on the ground (Mıknatıs pulls gold). */
  lootItems(): Map<string, LootState> | undefined;
}

/** Player knockback decay per tick (Player.ts) — the hook pull is solved against it. */
const PLAYER_KB_DECAY = 0.82;
const HOOK_PULL_TICKS = 8;

type Danger = {
  state: DangerState;
  ownerId: string;
  damage: number;
  tickDamage: number;
  tickInterval: number;
  slowMult: number;
  slowTicks: number;
  stunTicks: number;
  poison: boolean;
  damageType: DamageType | undefined;
  knockback: number;
  age: number;
};

/** Hard cap so a long boss fight cannot flood the state packet. */
const MAX_DANGERS = 48;
/** Alive adds a single summoner may have on the floor before requests are ignored. */
const MAX_ADDS_PER_ROOM = 12;
const SUPPORT_INTERVAL = 6;

export class ContentDirector {
  private readonly dangers = new Map<string, Danger>();
  private record: Record<string, DangerState> = {};
  private recordDirty = true;
  private tickCount = 0;
  /** Bekçi rooms whose intro line has been spoken. */
  private readonly introduced = new Set<string>();

  /** Güç Küreleri: drops from elites, champions and boss phase changes. */
  readonly powerups: PowerUpDirector;

  constructor(private readonly host: ContentHost) {
    this.powerups = new PowerUpDirector({
      players: host.players,
      monsters: host.monsters,
      lootItems: () => host.lootItems(),
      allies: host.allies ? (a, b) => host.allies?.(a, b) ?? true : undefined, // [duel]
    });
  }

  clear(): void {
    this.powerups.clear();
    this.dangers.clear();
    this.record = {};
    this.recordDirty = false;
    this.introduced.clear();
  }

  /** Live dangers, for bots that must read the ground like a player does. */
  dangerStates(): IterableIterator<Danger> {
    return this.dangers.values();
  }

  getDangerCount(): number {
    return this.dangers.size;
  }

  /** Snapshot for the state packet; undefined while there is nothing to send. */
  getDangersRecord(): Record<string, DangerState> | undefined {
    if (this.dangers.size === 0) return undefined;
    if (this.recordDirty) {
      const rec: Record<string, DangerState> = {};
      for (const [id, d] of this.dangers) rec[id] = d.state;
      this.record = rec;
      this.recordDirty = false;
    }
    return this.record;
  }

  /** Place a danger zone. `ownerId` is credited with the damage it deals. */
  spawnDanger(req: DangerRequest, ownerId: string): DangerState | null {
    if (this.dangers.size >= MAX_DANGERS) return null;
    const line = req.shape === DANGER_LINE;
    const dirX = req.dirX ?? 1;
    const dirY = req.dirY ?? 0;
    const mag = Math.sqrt(dirX * dirX + dirY * dirY) || 1;
    // Difficulty scales how long a damaging shape is shown before it hits —
    // never below the floor in shared/difficulty.ts (TELEGRAPH_MIN_TICKS).
    const harmful = (req.damage ?? 0) > 0;
    const baseArm = Math.max(1, Math.floor(req.armTicks));
    // Tek kişilik boss'un şekilleri daha uzun görünür (SOLO_BOSS_TUNING).
    const soloMult = this.host.monsters.get(ownerId)?.soloBoss ? SOLO_BOSS_TUNING.telegraphMult : 1;
    const arm = harmful ? scaleTelegraph(baseArm, this.host.difficulty().telegraphMult * soloMult) : baseArm;
    const linger = Math.max(0, Math.floor(req.lingerTicks ?? 0));
    const state: DangerState = {
      id: `dz_${nanoid(8)}`,
      kind: req.kind,
      shape: line ? DANGER_LINE : req.shape === DANGER_RING ? DANGER_RING : DANGER_CIRCLE,
      position: { x: req.x, y: req.y },
      radius: req.radius,
      dirX: line ? dirX / mag : 0,
      dirY: line ? dirY / mag : 0,
      length: line ? (req.length ?? 0) : 0,
      armLeft: arm,
      armTotal: arm,
      lingerLeft: linger,
      lingerTotal: linger,
    };
    if (req.shape === DANGER_RING) state.inner = Math.max(0, Math.min(req.radius - 0.2, req.inner ?? 0));
    if (req.followId) {
      state.followId = req.followId;
      state.lockAt = Math.max(1, Math.floor(req.lockTicks ?? 10));
    }
    this.dangers.set(state.id, {
      state, ownerId,
      damage: Math.max(0, Math.floor(req.damage ?? 0)),
      tickDamage: Math.max(0, Math.floor(req.tickDamage ?? 0)),
      tickInterval: Math.max(1, Math.floor(req.tickInterval ?? 10)),
      slowMult: req.slowMult ?? 1,
      slowTicks: req.slowTicks ?? 0,
      stunTicks: req.stunTicks ?? 0,
      poison: req.poison === true,
      damageType: req.damageType,
      knockback: req.knockback ?? 0,
      age: 0,
    });
    this.recordDirty = true;
    return state;
  }

  /** Per tick, after the monsters have moved: arm, hit, linger, expire. */
  update(): void {
    this.tickCount += 1;
    this.powerups.update();
    if (this.tickCount % SUPPORT_INTERVAL === 0) this.updateSupport();
    if (this.dangers.size === 0) return;

    for (const [id, d] of this.dangers) {
      const s = d.state;
      if (s.armLeft > 0) {
        s.armLeft -= 1;
        // Brand: walks with its player until the lock, then stays put.
        if (s.followId !== undefined && s.armLeft > (s.lockAt ?? 0)) {
          const p = this.host.players.get(s.followId);
          if (p && p.state.alive) {
            s.position.x = p.state.position.x;
            s.position.y = p.state.position.y;
            this.recordDirty = true;
          }
        }
        if (s.armLeft > 0) continue;
        // The hit: whoever is inside the shape right now.
        this.strike(d, d.damage, true);
        if (s.lingerTotal <= 0) {
          this.dangers.delete(id);
          this.recordDirty = true;
        }
        continue;
      }
      s.lingerLeft -= 1;
      d.age += 1;
      if (s.lingerLeft <= 0) {
        this.dangers.delete(id);
        this.recordDirty = true;
        continue;
      }
      if (d.age % d.tickInterval === 0) this.strike(d, d.tickDamage, false);
      else if (d.slowTicks > 0 && d.slowMult < 1) this.slowInside(d);
    }
  }

  private slowInside(d: Danger): void {
    for (const p of this.host.players.values()) {
      if (!p.state.alive) continue;
      if (dangerContains(d.state, p.state.position.x, p.state.position.y)) p.applySlow(d.slowMult, d.slowTicks);
    }
  }

  private strike(d: Danger, damage: number, impact: boolean): void {
    const s = d.state;
    for (const p of this.host.players.values()) {
      if (!p.state.alive || p.away) continue;
      if (!dangerContains(s, p.state.position.x, p.state.position.y)) continue;
      let landed = damage <= 0;
      if (damage > 0) {
        // Push out from the centre of a circle, sideways out of a lane.
        let fromX = s.position.x;
        let fromY = s.position.y;
        if (s.shape === DANGER_LINE) {
          const along = (p.state.position.x - s.position.x) * s.dirX + (p.state.position.y - s.position.y) * s.dirY;
          fromX = s.position.x + s.dirX * along;
          fromY = s.position.y + s.dirY * along;
        }
        landed = this.host.hurtPlayer(p, damage, d.ownerId, {
          damageType: d.damageType, fromX, fromY,
          knockback: impact ? d.knockback : 0, shake: impact ? 0.7 : 0.1,
        });
      }
      if (!p.state.alive) continue;
      // A dodge roll through the zone avoids its rider effects too.
      if (!landed || !p.canBeCrowdControlled()) continue;
      if (d.slowTicks > 0 && d.slowMult < 1) p.applySlow(d.slowMult, d.slowTicks);
      if (d.poison) p.applyPoison(40);
      if (impact && d.stunTicks > 0) p.state.stunTicks = Math.max(p.state.stunTicks, d.stunTicks);
    }
  }

  /** Called for every active monster right after its update(). */
  afterMonsterUpdate(monster: Monster): void {
    const tier = this.host.difficulty();
    if (monster.tierApplied !== tier) monster.applyTier(tier);
    if (monster.allyHeals.length > 0) {
      for (const heal of monster.allyHeals) this.healAllies(monster, heal.x, heal.y, heal.radius, heal.fraction);
      monster.allyHeals = [];
    }
    if (monster.powerDrops > 0) {
      const room = this.host.findRoom(monster.roomId);
      for (let i = 0; i < monster.powerDrops; i++) {
        const angle = Math.random() * Math.PI * 2;
        const at = { x: monster.state.position.x + Math.cos(angle) * 3, y: monster.state.position.y + Math.sin(angle) * 3 };
        this.powerups.drop(room ? this.host.safePoint(room, at) : monster.state.position);
      }
      monster.powerDrops = 0;
    }
    if (monster.hookPulls.length > 0) {
      for (const pull of monster.hookPulls) this.pullPlayer(monster, pull.playerId, pull.x, pull.y, pull.damage);
      monster.hookPulls = [];
    }
    if (monster.dangerRequests.length > 0) {
      for (const req of monster.dangerRequests) this.spawnDanger(req, monster.state.id);
      monster.dangerRequests = [];
    }
    if (monster.manaDrains.length > 0) {
      for (const drain of monster.manaDrains) {
        const p = this.host.players.get(drain.playerId);
        if (!p || !p.state.alive) continue;
        // Passive regen trickles in between pulses, so "dry" means "cannot pay
        // the pulse", not "exactly zero".
        if (p.state.mana >= drain.mana) {
          p.state.mana -= drain.mana;
        } else {
          p.state.mana = 0;
          this.host.hurtPlayer(p, drain.dryDamage, monster.state.id, {
            fromX: monster.state.position.x, fromY: monster.state.position.y, shake: 0.1,
          });
        }
      }
      monster.manaDrains = [];
    }
    if (monster.summonRequests.length > 0) {
      const room = this.host.findRoom(monster.roomId);
      if (room) {
        let alive = 0;
        for (const id of room.monsterIds) if (this.host.monsters.get(id)?.state.alive) alive++;
        for (const req of monster.summonRequests) {
          // Küçük takımda odada aynı anda daha az gövde (SOLO_BOSS_TUNING.maxAlive / BOSS_ROOM_BODIES_BY_PARTY, boss dahil).
          const cap = Math.min(MAX_ADDS_PER_ROOM, monster.soloBoss ? SOLO_BOSS_TUNING.maxAlive
            : isBossMonster(monster.state.type) ? BOSS_ROOM_BODIES_BY_PARTY[monster.partySize] ?? MAX_ADDS_PER_ROOM : MAX_ADDS_PER_ROOM);
          // Bağlı çağrı (Mühür Taşları, fidan) fazın kendisidir: gövde tavanı onu sessizce atlatmaz.
          for (let i = 0; i < req.count && (alive < cap || req.bound === true); i++) {
            const angle = Math.random() * Math.PI * 2;
            const dist = 1.6 + Math.random() * 1.6;
            const add = this.host.spawnMonster(req.type, this.host.safePoint(room, {
              x: (req.x ?? monster.state.position.x) + Math.cos(angle) * dist,
              y: (req.y ?? monster.state.position.y) + Math.sin(angle) * dist,
            }), room);
            if (monster.soloBoss) add.softenAsSoloAdd();
            if (req.hpMult !== undefined) {
              add.state.maxHp = Math.max(1, Math.floor(add.state.maxHp * req.hpMult));
              add.state.hp = add.state.maxHp;
            }
            if (req.elite && canBeElite(req.type)) add.makeElite(themeFloorOf(this.host.getFloor()));
            if (req.bound) {
              add.summonerId = monster.state.id;
              add.state.tetherId = monster.state.id;
              monster.raisedAlive += 1;
            }
            alive++;
          }
        }
      }
      monster.summonRequests = [];
    }
    if (isBossMonster(monster.state.type) && monster.state.targetPlayerId && !this.introduced.has(monster.state.id)) {
      this.introduced.add(monster.state.id);
      this.introduceMiniBoss(monster);
    }
  }

  /** Kara Rahibe's prayer: every monster in the circle closes some wounds. Never a boss. */
  private healAllies(source: Monster, x: number, y: number, radius: number, fraction: number): void {
    for (const m of this.host.monsters.values()) {
      if (!m.state.alive || m.roomId !== source.roomId || isBossMonster(m.state.type)) continue;
      if (m.state.hp >= m.state.maxHp) continue;
      const dx = m.state.position.x - x;
      const dy = m.state.position.y - y;
      if (dx * dx + dy * dy > radius * radius) continue;
      const amount = Math.min(m.state.maxHp - m.state.hp, Math.ceil(m.state.maxHp * fraction));
      m.state.hp += amount;
      this.host.healNumber(m.state.id, amount);
    }
  }

  /**
   * Zincirli Dev's chain: hurt the player and drag them toward (x, y). A dodge
   * roll (or any CC immunity) slips the chain entirely.
   */
  private pullPlayer(source: Monster, playerId: string, x: number, y: number, damage: number): void {
    const p = this.host.players.get(playerId);
    if (!p || !p.state.alive || !p.canBeCrowdControlled()) return;
    const landed = this.host.hurtPlayer(p, damage, source.state.id, {
      fromX: source.state.position.x, fromY: source.state.position.y, shake: 0.6,
    });
    if (!landed || !p.state.alive) return;
    const dx = x - p.state.position.x;
    const dy = y - p.state.position.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist < 0.3) return;
    // Solve the knockback speed that covers `dist` in HOOK_PULL_TICKS ticks.
    const strength = dist * 20 * (1 - PLAYER_KB_DECAY) / (1 - Math.pow(PLAYER_KB_DECAY, HOOK_PULL_TICKS));
    p.applyKnockback(dx, dy, strength, HOOK_PULL_TICKS);
  }

  /** A Bekçi outside a boss room has no intro card — it speaks instead. */
  private introduceMiniBoss(monster: Monster): void {
    const room = this.host.findRoom(monster.roomId);
    if (!room || room.isBossRoom) return;
    const lore = bossLore(monster.state.type);
    if (!lore) return;
    this.host.announce(`Bekçi: ${lore.name}, ${lore.title}`);
    const line = lore.intro[lore.intro.length - 1];
    if (line) this.host.bossSay(monster.state.id, monster.state.type, line, 0);
  }

  /**
   * Links that need to see other monsters: every few ticks each support picks
   * the ally it is working on, and each cursed skull feeds its ring.
   */
  private updateSupport(): void {
    const skull = MONSTER_BEHAVIOR.cursed_skull;
    for (const m of this.host.monsters.values()) {
      if (!m.state.alive) continue;
      const type = m.state.type;
      if (type === 'dark_nun') {
        this.pickHealTarget(m);
        continue;
      }
      if (type !== 'cursed_skull' && type !== 'cultist') continue;

      let best: Monster | null = null;
      let bestScore = -Infinity;
      for (const other of this.host.monsters.values()) {
        if (other === m || !other.state.alive || other.roomId !== m.roomId || other.hidden) continue;
        if (MONSTER_ROLE[other.state.type] === 'support') continue;
        const dx = other.state.position.x - m.state.position.x;
        const dy = other.state.position.y - m.state.position.y;
        const distSq = dx * dx + dy * dy;
        if (type === 'cursed_skull') {
          if (isBossMonster(other.state.type)) continue;
          if (distSq <= skull.auraRadius * skull.auraRadius) other.empowerTicks = skull.empowerTicks;
          // Drift toward the nearest fighter.
          if (-distSq > bestScore) { bestScore = -distSq; best = other; }
        } else {
          // Cultist: ward the biggest thing within a short walk. Never a boss —
          // a boss behind a 75% ward is a wall, not a puzzle.
          if (isBossMonster(other.state.type) || distSq > 14 * 14) continue;
          // Keep warding what it already wards unless something clearly bigger appears.
          const sticky = m.supportTarget === other ? 1.25 : 1;
          const score = other.state.maxHp * sticky;
          if (score > bestScore) { bestScore = score; best = other; }
        }
      }
      m.supportTarget = best;
    }
  }

  /** Kara Rahibe looks for the most wounded ally (not a boss, not another support). */
  private pickHealTarget(m: Monster): void {
    const cfg = MONSTER_BEHAVIOR.dark_nun;
    let best: Monster | null = null;
    let bestRatio: number = cfg.healThreshold;
    for (const other of this.host.monsters.values()) {
      if (other === m || !other.state.alive || other.roomId !== m.roomId || other.hidden) continue;
      if (isBossMonster(other.state.type)) continue;
      const ratio = other.state.hp / Math.max(1, other.state.maxHp);
      if (ratio >= bestRatio) continue;
      const dx = other.state.position.x - m.state.position.x;
      const dy = other.state.position.y - m.state.position.y;
      if (dx * dx + dy * dy > 12 * 12) continue;
      bestRatio = ratio;
      best = other;
    }
    m.supportTarget = best;
  }

  /** Death hooks for the new types. Runs once per kill. */
  onMonsterKilled(monster: Monster): void {
    const type = monster.state.type;
    // Kâbus — Lanet İzi (shared/difficulty.ts → deathMark): the corpse bursts after a beat.
    const mark = this.host.difficulty().deathMark;
    if (mark && !isBossMonster(type) && !monster.summonerId) {
      this.spawnDanger({
        kind: 'hex', shape: DANGER_CIRCLE, x: monster.state.position.x, y: monster.state.position.y,
        radius: mark.radius, armTicks: mark.armTicks,
        damage: Math.max(1, Math.floor(monster.scaledAttack * mark.damageMult)),
      }, monster.state.id);
    }
    if (!isBossMonster(type) && !monster.summonerId) {
      this.powerups.rollDrop(monster.state.position,
        monster.state.championName ? 'champion' : monster.state.isElite ? 'elite' : 'normal');
    }
    if (type === 'plague_zombie') {
      const cfg = MONSTER_BEHAVIOR.plague_zombie;
      this.spawnDanger({
        kind: 'plague', shape: DANGER_CIRCLE,
        x: monster.state.position.x, y: monster.state.position.y,
        radius: cfg.cloudRadius, armTicks: cfg.cloudArmTicks, lingerTicks: cfg.cloudLingerTicks,
        damage: 0, tickDamage: Math.max(1, Math.floor(monster.scaledAttack * cfg.cloudTickDamageMult)),
        tickInterval: cfg.cloudTickInterval, poison: true, damageType: 'poison',
      }, monster.state.id);
    } else if (type === 'chaos_spawn') {
      const room = this.host.findRoom(monster.roomId);
      if (room) {
        const count = MONSTER_BEHAVIOR.chaos_spawn.splitCount;
        for (let i = 0; i < count; i++) {
          const angle = (i / count) * Math.PI * 2 + Math.random();
          const mite = this.host.spawnMonster('chaos_mite', this.host.safePoint(room, {
            x: monster.state.position.x + Math.cos(angle) * 0.6,
            y: monster.state.position.y + Math.sin(angle) * 0.6,
          }), room);
          mite.applyKnockback(Math.cos(angle), Math.sin(angle), 5, 4);
        }
      }
    } else if (type === 'mimic') {
      this.host.dropTreasure(monster.state.position, MONSTER_BEHAVIOR.mimic.lootCount, false);
      for (let i = 0; i < MONSTER_BEHAVIOR.mimic.lootCount; i++) this.host.dropLoot(monster.state.position);
    }
  }

  /**
   * A chest was opened. Sometimes it was never a chest. Returns true when a
   * Yutan took the place of the loot.
   */
  onChestOpened(tx: number, ty: number, forced = false): boolean {
    const cfg = MONSTER_BEHAVIOR.mimic;
    if (!forced && (this.host.getFloor() < cfg.minFloor || Math.random() >= cfg.chestChance)) return false;
    const pos = { x: tx + 0.5, y: ty + 0.5 };
    const room = this.host.roomAt(pos);
    if (!room) return false;
    const mimic = this.host.spawnMonster('mimic', pos, room);
    // It lunges as it wakes: the ring is the warning, and the mimic cannot act
    // until it has closed. Step back and it bites air.
    mimic.state.staggerTicks = cfg.biteArmTicks;
    this.spawnDanger({
      kind: 'blast', shape: DANGER_CIRCLE, x: pos.x, y: pos.y,
      radius: cfg.biteRadius, armTicks: cfg.biteArmTicks,
      damage: Math.floor(mimic.scaledAttack * cfg.biteDamageMult), knockback: 6,
    }, mimic.state.id);
    this.host.announce('Sandık değil, Yutan!');
    return true;
  }
}
