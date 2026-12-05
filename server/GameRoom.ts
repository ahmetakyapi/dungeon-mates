import { Server, Socket } from 'socket.io';
import {
  GameState,
  GamePhase,
  PlayerState,
  PlayerInput,
  PlayerClass,
  MonsterType,
  LootType,
  LootState,
  DungeonRoom,
  TileType,
  Vec2,
  FloorModifier,
  ShopItem,
  DamageType,
  DamageEventMeta,
  MetaBonusPayload,
  TICK_MS,
  TICK_RATE,
  MAX_PLAYERS,
  MIN_PLAYERS_TO_START,
  MONSTER_STATS,
  LOOT_TABLE,
  SHOP_ITEMS,
  rollShopStock,
  rerollCost,
  FLOOR_MODIFIERS,
  MODIFIER_EFFECTS,
  ROOM_AREA_PER_MONSTER,
  MAX_MONSTERS_PER_ROOM,
  MIN_MONSTERS_PER_ROOM,
  goldValueForFloor,
  SUMMONER_COOLDOWN_TICKS,
  VOLATILE_DEATH_DAMAGE_MULT,
  VOLATILE_DEATH_RADIUS,
  VAMPIRIC_LIFESTEAL,
} from '../shared/types';
import { Player } from './entities/Player';
import { Monster } from './entities/Monster';
import { Projectile } from './entities/Projectile';
import { SkillEffects, type SkillHitOptions } from './SkillEffects';
import { DungeonGenerator, MONSTER_MULTIPLIER_BY_PLAYERS } from './dungeon/DungeonGenerator';

type ReadyState = {
  classSelected: boolean;
  ready: boolean;
};

// Floor-based monster pools with weights
type WeightedMonster = { type: MonsterType; weight: number };

const MONSTER_POOL_BY_FLOOR: Record<number, WeightedMonster[]> = {
  1: [
    { type: 'rat', weight: 3 },
    { type: 'slime', weight: 3 },
    { type: 'bat', weight: 2 },
  ],
  2: [
    { type: 'skeleton', weight: 3 },
    { type: 'spider', weight: 2 },
    { type: 'rat', weight: 2 },
    { type: 'slime', weight: 2 },
    { type: 'bat', weight: 2 },
  ],
  3: [
    { type: 'skeleton', weight: 3 },
    { type: 'goblin', weight: 2 },
    { type: 'spider', weight: 2 },
    { type: 'wraith', weight: 2 },
    { type: 'mushroom', weight: 1 },
  ],
  4: [
    { type: 'skeleton', weight: 2 },
    { type: 'goblin', weight: 3 },
    { type: 'spider', weight: 2 },
    { type: 'wraith', weight: 3 },
    { type: 'mushroom', weight: 1 },
    { type: 'rat', weight: 1 },
    { type: 'bat', weight: 1 },
    { type: 'slime', weight: 1 },
  ],
  5: [
    { type: 'skeleton', weight: 2 },
    { type: 'goblin', weight: 3 },
    { type: 'spider', weight: 2 },
    { type: 'wraith', weight: 3 },
    { type: 'mushroom', weight: 1 },
    { type: 'rat', weight: 1 },
    { type: 'bat', weight: 1 },
  ],
  6: [
    { type: 'skeleton', weight: 2 },
    { type: 'goblin', weight: 3 },
    { type: 'gargoyle', weight: 3 },
    { type: 'wraith', weight: 2 },
    { type: 'mushroom', weight: 2 },
    { type: 'spider', weight: 1 },
  ],
  7: [
    { type: 'gargoyle', weight: 3 },
    { type: 'dark_knight', weight: 2 },
    { type: 'phantom', weight: 2 },
    { type: 'wraith', weight: 2 },
    { type: 'goblin', weight: 2 },
    { type: 'mushroom', weight: 1 },
  ],
  8: [
    { type: 'dark_knight', weight: 3 },
    { type: 'phantom', weight: 3 },
    { type: 'gargoyle', weight: 2 },
    { type: 'lava_slime', weight: 2 },
    { type: 'wraith', weight: 2 },
  ],
  9: [
    { type: 'dark_knight', weight: 3 },
    { type: 'phantom', weight: 3 },
    { type: 'lava_slime', weight: 3 },
    { type: 'gargoyle', weight: 2 },
    { type: 'wraith', weight: 1 },
  ],
  10: [
    { type: 'dark_knight', weight: 3 },
    { type: 'phantom', weight: 2 },
    { type: 'lava_slime', weight: 2 },
    { type: 'gargoyle', weight: 2 },
    { type: 'wraith', weight: 2 },
    { type: 'goblin', weight: 1 },
  ],
};

// A monster stays awake while any player is this close, even outside its spawn room.
// Slightly beyond a screen width so nothing visibly pops into motion.
// Each permanent upgrade can be bought this many times per run.
const SHOP_UPGRADE_LIMIT = 2;

// Shield Wall's taunt. Enough threat to pull a monster off a teammate at melee
// range, not enough to hold it from across the room.
const TAUNT_RADIUS = 5;
const TAUNT_THREAT = 220;

/** How long a poison tick keeps the player flagged, for the debuff bar. */
const POISON_STATUS_TICKS = 40;

/** Everyone alive within this radius of a kill shares its XP (tiles, squared). */
const XP_SHARE_RADIUS_SQ = 16 * 16;

/** Clamp a client-supplied meta bonus into its designed range. */
function clampMeta(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

const MONSTER_ACTIVATION_RADIUS = 14; // tiles
const MONSTER_ACTIVATION_RADIUS_SQ = MONSTER_ACTIVATION_RADIUS * MONSTER_ACTIVATION_RADIUS;

/** Pick a random monster type from a weighted pool. */
function pickWeightedMonster(pool: WeightedMonster[]): MonsterType {
  const totalWeight = pool.reduce((sum, entry) => sum + entry.weight, 0);
  let roll = Math.random() * totalWeight;
  for (const entry of pool) {
    roll -= entry.weight;
    if (roll <= 0) return entry.type;
  }
  return pool[pool.length - 1].type;
}

// --- Game constants ---
const RECONNECT_TIMEOUT_MS = 30_000;
// Room population constants live in shared/constants.ts so they can be
// verified — Swarm's whole effect depends on the per-room cap.
const AOE_DAMAGE_MULTIPLIER = 0.6;
const MAX_CHAT_LENGTH = 100;

let nextLootId = 0;

const generateLootId = (): string => {
  nextLootId += 1;
  return `loot_${nextLootId}_${Date.now()}`;
};

/** Lava: a cost you can choose to pay, not an instant death. */
const LAVA_DAMAGE = 8;
/** Ticks between lava hits — 20 TPS, so roughly twice a second. */
const LAVA_DAMAGE_INTERVAL = 10;
/** Water drag. Refreshed while standing in it, expires shortly after leaving. */
const WATER_SLOW_MULT = 0.62;
const WATER_SLOW_TICKS = 6;
/** How close a player must be to be credited for a lava kill. */
const LAVA_CREDIT_RADIUS = 9;

export class GameRoom {
  public readonly roomCode: string;
  public isSolo: boolean;
  private readonly io: Server;
  private phase: GamePhase;
  private tick: number;
  /** Next tick each player may take lava damage on — see applyHazardTile. */
  private readonly lavaTickAt: Map<string, number> = new Map();
  /** Reused per tick: who is currently being revived. Avoids a per-tick Set. */
  private readonly _reviveTargets: Set<string> = new Set();
  private gameLoopTimer: ReturnType<typeof setInterval> | null;

  private players: Map<string, Player>;
  private monsters: Map<string, Monster>;
  private projectiles: Map<string, Projectile>;
  private loot: Map<string, LootState>;
  private readyStates: Map<string, ReadyState>;
  private playerInputs: Map<string, PlayerInput>;
  private disconnectedPlayers: Map<string, { name: string; timeout: ReturnType<typeof setTimeout> }>;

  private tiles: TileType[][];
  private rooms: DungeonRoom[];
  private currentRoomId: number;
  private openedChests: Set<string> = new Set();

  private currentFloor: number;
  private floorAdvancedThisTick: boolean;
  private readonly maxFloors: number;
  private floorHpMultiplier: number;
  private floorAttackMultiplier: number;
  private playerCount: number;
  private shopReadyPlayers: Set<string> = new Set();
  /** Per-player, per-item purchase counts for permanent upgrades this run. */
  private readonly shopPurchaseCounts: Map<string, Map<string, number>> = new Map();
  private shopTimeout: ReturnType<typeof setTimeout> | null = null;
  /** The stock currently on offer, and how many times it has been re-rolled. */
  private shopStock: ShopItem[] = [];
  private shopRerollCount = 0;
  private currentFloorModifiers: FloorModifier[] = [];
  private bossPhaseTracker: Map<string, number> = new Map();
  /** Boss room stays sealed until the rest of the floor is cleared. */
  private bossRoomOpened = false;

  // Reusable buffers to avoid per-tick allocations
  private readonly _roomCountsMap = new Map<number, number>();
  private readonly _activeRoomIds = new Set<number>();
  private readonly _monsterTargetsBuf: Array<{ position: { x: number; y: number }; alive: boolean }> = [];
  private readonly _alivePlayersBuf: Array<{ id: string; position: Vec2; alive: boolean }> = [];

  // Damage event batch buffer — accumulated per tick, flushed at end
  private readonly _damageBatch: DamageEventMeta[] = [];

  // Reusable removal buffers (avoids allocation per tick)
  private readonly _projRemoveBuf: string[] = [];
  private readonly _lootRemoveBuf: string[] = [];

  // Spatial lookup: tileRoomGrid[y][x] = roomId (-1 = no room) — built once per floor
  private tileRoomGrid: Int16Array[] = [];

  private onEmpty: (code: string) => void;
  /** Ground zones and other non-projectile class skills (Haydut, Simyacı). */
  private readonly skills: SkillEffects;

  constructor(io: Server, roomCode: string, onEmpty: (code: string) => void) {
    this.io = io;
    this.roomCode = roomCode;
    this.isSolo = false;
    this.phase = 'lobby';
    this.tick = 0;
    this.gameLoopTimer = null;

    this.players = new Map();
    this.monsters = new Map();
    this.projectiles = new Map();
    this.loot = new Map();
    this.readyStates = new Map();
    this.playerInputs = new Map();
    this.disconnectedPlayers = new Map();

    this.tiles = [];
    this.rooms = [];
    this.currentRoomId = 0;
    // DM_START_FLOOR is a development aid for looking at later floors; ignored in production.
    this.currentFloor = process.env.NODE_ENV !== 'production'
      ? Math.min(10, Math.max(1, Number(process.env.DM_START_FLOOR) || 1))
      : 1;
    this.floorAdvancedThisTick = false;
    this.maxFloors = 10;
    this.floorHpMultiplier = 1.0;
    this.floorAttackMultiplier = 1.0;
    this.playerCount = 1;
    this.onEmpty = onEmpty;
    this.skills = new SkillEffects({
      monsters: this.monsters,
      players: this.players,
      findPlayer: (playerId) => this.findPlayerById(playerId),
      hitMonster: (monsterId, monster, rawDamage, owner, ownerId, opts) =>
        this.skillHitMonster(monsterId, monster, rawDamage, owner, ownerId, opts),
      healPlayer: (target, amount, sourceId) => {
        const prevHp = target.state.hp;
        target.state.hp = Math.min(target.state.maxHp, target.state.hp + amount);
        const healed = target.state.hp - prevHp;
        if (healed > 0) this.queueDamage(target.state.id, healed, sourceId, { isHeal: true, damageType: 'holy' });
      },
    });
  }

  private findPlayerById(playerId: string): Player | undefined {
    for (const p of this.players.values()) {
      if (p.state.id === playerId) return p;
    }
    return undefined;
  }

  /**
   * One monster hit from a non-projectile class skill. Mirrors what the
   * projectile path does — outgoing multiplier, threat, lifesteal, damage
   * number, kill — so a dash or an acid pool is a first-class damage source.
   */
  private skillHitMonster(
    monsterId: string, monster: Monster, rawDamage: number,
    owner: Player | undefined, ownerId: string, opts: SkillHitOptions,
  ): void {
    let dmg = rawDamage;
    let isCrit = false;
    if (owner && opts.canCrit) {
      dmg = Math.floor(dmg * owner.getOpportunityMult(monster.state.attackPhase, monster.state.staggerTicks));
      const crit = owner.rollCrit();
      if (crit.isCrit) {
        isCrit = true;
        dmg = Math.floor(dmg * crit.multiplier);
      }
    }
    if (owner && opts.damageType !== 'physical') {
      dmg = Math.floor(dmg * owner.getElementalDamageMult());
    }
    const actual = monster.takeDamage(
      Math.floor(dmg * this.outgoingDamageMult()), isCrit ? 'crit' : opts.severity, opts.damageType, ownerId,
    );
    monster.addThreat(ownerId, actual);
    if (owner) {
      owner.state.totalDamageDealt += actual;
      owner.applyLifesteal(actual);
    }
    if (opts.knockback > 0) monster.applyKnockback(opts.kx, opts.ky, opts.knockback);
    this.queueDamage(monsterId, actual, ownerId, {
      isCrit, damageType: opts.damageType, kx: opts.kx, ky: opts.ky, shake: opts.shake,
    });
    if (!monster.state.alive) this.handleMonsterKilled(monster, ownerId);
  }

  /**
   * Apply rest-room regeneration and trap-room damage to players standing in them.
   * Runs on a 1s cadence (every 20 ticks).
   */
  private processSpecialRooms(): void {
    for (const player of this.players.values()) {
      if (!player.state.alive) continue;
      const roomId = this.getRoomAtPosition(player.state.position);
      if (roomId === null) continue;
      const room = this.rooms.find((r) => r.id === roomId);
      if (!room) continue;

      if (room.category === 'rest') {
        // Safe haven: steady regen so a battered party can actually recover
        // before pushing on.
        const before = player.state.hp;
        player.state.hp = Math.min(player.state.maxHp, player.state.hp + Math.ceil(player.state.maxHp * 0.04));
        player.state.mana = Math.min(player.state.maxMana, player.state.mana + Math.ceil(player.state.maxMana * 0.05));
        const healed = player.state.hp - before;
        if (healed > 0) {
          this.queueDamage(player.state.id, healed, player.state.id, { isHeal: true });
        }
      } else if (room.category === 'trap' && !room.cleared) {
        // Hazard floor: constant chip damage until the room is cleared, so the
        // extra loot it holds costs something to collect.
        const trapDamage = 3 + Math.floor(this.currentFloor * 0.7);
        const res = player.takeDamage(trapDamage);
        if (!res.dodged && res.effectiveDamage > 0) {
          this.queueDamage(player.state.id, res.effectiveDamage, 'trap', { shake: 0.25, damageType: 'fire' });
        }
        if (!player.state.alive) this.handlePlayerDeath(player);
      }
    }
  }

  /** Seal a room's doorways so its monsters cannot leak into the corridors. */
  private lockRoom(room: DungeonRoom): void {
    if (room.locked || room.cleared) return;
    room.locked = true;
    this.forEachDoorTile(room, (x, y) => {
      if (this.tiles[y][x] === 'door') this.tiles[y][x] = 'door_locked';
    });
  }

  private unlockRoom(room: DungeonRoom): void {
    if (!room.locked) return;
    room.locked = false;
    this.forEachDoorTile(room, (x, y) => {
      const t = this.tiles[y][x];
      if (t === 'door_locked' || t === 'door_sealed') this.tiles[y][x] = 'door';
    });
  }

  /** Seal a room against everyone, players included — used for the boss gate. */
  private sealRoom(room: DungeonRoom): void {
    if (room.locked) return;
    room.locked = true;
    this.forEachDoorTile(room, (x, y) => {
      if (this.tiles[y][x] === 'door') this.tiles[y][x] = 'door_sealed';
    });
  }

  /**
   * Visit the room's own border ring. DungeonGenerator.placeDoors carves doors on
   * the innermost row/column of the room itself, not on the ring outside it.
   */
  private forEachDoorTile(room: DungeonRoom, fn: (x: number, y: number) => void): void {
    const x0 = room.x;
    const y0 = room.y;
    const x1 = room.x + room.width - 1;
    const y1 = room.y + room.height - 1;
    for (let x = x0; x <= x1; x++) {
      if (this.tiles[y0]?.[x] !== undefined) fn(x, y0);
      if (this.tiles[y1]?.[x] !== undefined) fn(x, y1);
    }
    for (let y = y0; y <= y1; y++) {
      if (this.tiles[y]?.[x0] !== undefined) fn(x0, y);
      if (this.tiles[y]?.[x1] !== undefined) fn(x1, y);
    }
  }

  /** Spawn a reinforcement wave inside an already-active room. */
  private spawnWave(room: DungeonRoom): void {
    const clampedPlayers = Math.max(1, Math.min(4, this.playerCount));
    const pool = MONSTER_POOL_BY_FLOOR[this.currentFloor] ?? MONSTER_POOL_BY_FLOOR[1];
    const count = Math.max(2, Math.round((2 + this.currentFloor * 0.3) * (clampedPlayers > 1 ? 1.4 : 1)));

    for (let i = 0; i < count; i++) {
      const type = pickWeightedMonster(pool);
      const pos = {
        x: room.x + 1 + Math.random() * Math.max(1, room.width - 2),
        y: room.y + 1 + Math.random() * Math.max(1, room.height - 2),
      };
      const monster = new Monster(type, pos, room.id);
      monster.scaleForFloor(this.monsterHpMult, this.floorAttackMultiplier);
      if (this.isSolo) monster.scaleForSolo();
      monster.scaleForPlayerCount(clampedPlayers);
      if (this.hasModifier('haste_monsters')) monster.floorSpeedMultiplier = MODIFIER_EFFECTS.hasteSpeedMult;
      this.monsters.set(monster.state.id, monster);
      room.monsterIds.push(monster.state.id);
    }

    this.io.to(this.roomCode).emit('game:wave_spawned', {
      roomId: room.id,
      wavesRemaining: room.wavesRemaining,
    });
  }

  /**
   * Reward for clearing a room. `game:room_cleared` previously granted nothing at
   * all, so the core loop had no payoff beyond the monsters' own drops.
   */
  private grantRoomClearReward(room: DungeonRoom): void {
    const isTreasure = room.category === 'treasure';
    const drops = isTreasure ? 4 : 2;
    for (let i = 0; i < drops; i++) {
      this.dropLoot({
        x: room.centerX + (Math.random() - 0.5) * 2,
        y: room.centerY + (Math.random() - 0.5) * 2,
      });
    }

    // Small top-up so a clean clear is rewarded and chip damage does not compound
    // across a whole floor.
    const healPct = isTreasure ? 0.08 : 0.05;
    for (const player of this.players.values()) {
      if (!player.state.alive) continue;
      player.state.hp = Math.min(player.state.maxHp, player.state.hp + Math.floor(player.state.maxHp * healPct));
    }
  }

  /** True if any alive player is within MONSTER_ACTIVATION_RADIUS of this monster. */
  private isMonsterNearAnyPlayer(monster: Monster): boolean {
    const mx = monster.state.position.x;
    const my = monster.state.position.y;
    for (const p of this.players.values()) {
      if (!p.state.alive) continue;
      const dx = p.state.position.x - mx;
      const dy = p.state.position.y - my;
      if (dx * dx + dy * dy <= MONSTER_ACTIVATION_RADIUS_SQ) return true;
    }
    return false;
  }

  private posKey(x: number, y: number): string {
    return `${x},${y}`;
  }

  getPlayerCount(): number {
    return this.players.size;
  }

  getPhase(): GamePhase {
    return this.phase;
  }

  /** Transition to class_select phase immediately (used for solo mode). */
  skipToClassSelect(): void {
    this.phase = 'class_select';
  }

  /**
   * Leave the multiplayer lobby for class select, on behalf of a player in the
   * room. Nothing used to move a multiplayer room out of `lobby`: the only path
   * was a class pick, and the class picker only renders in `class_select`, so
   * every co-op room sat in the waiting screen forever.
   *
   * Any member may start once a second player is in — friends can still join
   * during class select (addPlayer accepts both phases). Returns whether the
   * room moved, so repeated presses are harmless.
   */
  startClassSelect(socketId: string): boolean {
    if (this.isSolo || this.phase !== 'lobby') return false;
    if (!this.players.has(socketId)) return false;
    if (this.players.size < MIN_PLAYERS_TO_START) return false;
    this.setPhase('class_select');
    return true;
  }

  getAllPlayers(): Record<string, PlayerState> {
    return this.getPlayersRecord();
  }

  addPlayer(socket: Socket, playerName: string): string {
    if (this.players.size >= MAX_PLAYERS) {
      socket.emit('room:error', { message: 'Oda dolu' });
      return '';
    }

    if (this.phase !== 'lobby' && this.phase !== 'class_select') {
      // Check for reconnection
      const disconnected = this.disconnectedPlayers.get(socket.id);
      if (!disconnected) {
        // Check if name matches a disconnected player
        for (const [oldId, dc] of this.disconnectedPlayers.entries()) {
          if (dc.name === playerName) {
            clearTimeout(dc.timeout);
            this.disconnectedPlayers.delete(oldId);

            // Transfer player to new socket
            const existingPlayer = this.players.get(oldId);
            if (existingPlayer) {
              this.players.delete(oldId);
              existingPlayer.state.id = socket.id;
              this.players.set(socket.id, existingPlayer);

              const inputState = this.playerInputs.get(oldId);
              if (inputState) {
                this.playerInputs.delete(oldId);
                this.playerInputs.set(socket.id, inputState);
              }

              socket.join(this.roomCode);
              socket.emit('room:joined', {
                playerId: socket.id,
                players: this.getPlayersRecord(),
              });
              this.io.to(this.roomCode).emit('game:phase_change', { phase: this.phase });

              return socket.id;
            }
          }
        }

        socket.emit('room:error', { message: 'Oyun devam ediyor' });
        return '';
      }
    }

    const spawnPos: Vec2 = { x: 5, y: 5 };
    const player = new Player(socket.id, playerName, spawnPos);

    this.players.set(socket.id, player);
    this.readyStates.set(socket.id, { classSelected: false, ready: false });
    this.playerInputs.set(socket.id, { dx: 0, dy: 0, attack: false, ability: false });

    socket.join(this.roomCode);

    return socket.id;
  }

  removePlayer(socketId: string): void {
    const player = this.players.get(socketId);
    if (!player) return;

    if (this.phase === 'playing' || this.phase === 'boss') {
      // Store for reconnection (30 seconds timeout)
      const timeout = setTimeout(() => {
        this.disconnectedPlayers.delete(socketId);
        this.finalizeRemovePlayer(socketId);
      }, RECONNECT_TIMEOUT_MS);

      this.disconnectedPlayers.set(socketId, {
        name: player.state.name,
        timeout,
      });

      this.io.to(this.roomCode).emit('room:player_left', { playerId: socketId });
    } else {
      this.finalizeRemovePlayer(socketId);
    }
  }

  private finalizeRemovePlayer(socketId: string): void {
    this.players.delete(socketId);
    this.readyStates.delete(socketId);
    this.playerInputs.delete(socketId);

    this.io.to(this.roomCode).emit('room:player_left', { playerId: socketId });

    if (this.players.size === 0 && this.disconnectedPlayers.size === 0) {
      this.stopGameLoop();
      this.onEmpty(this.roomCode);
    }
  }

  handleClassSelect(socketId: string, playerClass: PlayerClass, meta?: MetaBonusPayload): void {
    const player = this.players.get(socketId);
    const readyState = this.readyStates.get(socketId);
    if (!player || !readyState) return;

    if (this.phase === 'lobby') {
      this.setPhase('class_select');
    }

    if (this.phase !== 'class_select') return;

    player.selectClass(playerClass);
    // Apply persistent between-run bonuses. Values are clamped because they arrive
    // from client storage, which the player can edit.
    if (meta) {
      player.applyMetaBonuses({
        maxHp: clampMeta(meta.maxHp, 0, 40),
        attack: clampMeta(meta.attack, 0, 10),
        goldMult: clampMeta(meta.goldMult, 1, 1.3),
        dodgeCdrMult: clampMeta(meta.dodgeCdrMult, 0.76, 1),
        xpMult: clampMeta(meta.xpMult, 1, 1.32),
      });
    }
    readyState.classSelected = true;

    this.broadcastState();
  }

  handleReady(socketId: string): void {
    const readyState = this.readyStates.get(socketId);
    if (!readyState || !readyState.classSelected) return;

    readyState.ready = true;

    if (this.isSolo) {
      // Solo mode: start immediately when the single player readies
      this.startGame();
      return;
    }

    // Check if all players are ready
    let allReady = true;
    for (const rs of this.readyStates.values()) {
      if (!rs.classSelected || !rs.ready) { allReady = false; break; }
    }

    if (allReady && this.players.size >= 1) {
      this.startGame();
    }
  }

  handleInput(socketId: string, input: PlayerInput): void {
    const existing = this.playerInputs.get(socketId);
    if (existing) {
      // Update continuous values
      existing.dx = input.dx;
      existing.dy = input.dy;
      existing.sprint = input.sprint;
      existing.toggleMap = input.toggleMap;
      // Manual aim was sent by the client and dropped here, so every attack and
      // ability silently fell back to auto-target.
      existing.aimAngle = typeof input.aimAngle === 'number' && Number.isFinite(input.aimAngle)
        ? input.aimAngle
        : undefined;
      // Preserve one-shot flags that haven't been processed yet
      existing.interact = input.interact || existing.interact;
      existing.dodge = input.dodge || existing.dodge;
      // Don't overwrite attack/ability — they're set via separate events
    } else {
      this.playerInputs.set(socketId, { ...input });
    }
  }

  handleAttack(socketId: string): void {
    const input = this.playerInputs.get(socketId);
    if (input) {
      input.attack = true;
    }
  }

  handleAbility(socketId: string): void {
    const input = this.playerInputs.get(socketId);
    if (input) {
      input.ability = true;
    }
  }

  handleUltimate(socketId: string): void {
    const input = this.playerInputs.get(socketId);
    if (input) {
      input.ultimate = true;
    }
  }

  handleInteract(socketId: string): void {
    const input = this.playerInputs.get(socketId);
    if (input) {
      input.interact = true;
    }
  }

  handleSelectTalent(socketId: string, talentId: string): void {
    const player = this.players.get(socketId);
    if (!player) return;
    const success = player.selectTalent(talentId);
    if (success) {
      this.io.to(this.roomCode).emit('game:talent_selected', {
        playerId: socketId,
        talentId,
      });
    }
  }

  handleBuyItem(socketId: string, itemId: string): void {
    if (this.phase !== 'shopping') return;
    const player = this.players.get(socketId);
    if (!player) return;
    // Only what is actually on offer. Looking the id up in the full catalogue
    // would let a client buy anything it named, stock or no stock.
    const item = this.shopStock.find(i => i.id === itemId);
    if (!item) return;
    if (item.floorRequirement && this.currentFloor < item.floorRequirement) return;
    if (item.levelRequirement && player.state.level < item.levelRequirement) return;

    // Permanent upgrades are limited per run. Without a cap a player could buy
    // battle_axe ten times and simply out-stat the rest of the game.
    if (item.type === 'upgrade') {
      const bought = this.shopPurchaseCounts.get(socketId);
      const count = bought?.get(itemId) ?? 0;
      if (count >= SHOP_UPGRADE_LIMIT) return;
    }

    const success = player.buyShopItem(item.effect, item.cost);
    if (success) {
      if (item.type === 'upgrade') {
        let bought = this.shopPurchaseCounts.get(socketId);
        if (!bought) { bought = new Map(); this.shopPurchaseCounts.set(socketId, bought); }
        bought.set(itemId, (bought.get(itemId) ?? 0) + 1);
      }
      this.io.to(this.roomCode).emit('game:item_purchased', {
        playerId: socketId,
        itemId,
        remainingGold: player.state.gold,
      });
    }
  }

  handleShopDone(socketId: string): void {
    if (this.phase !== 'shopping') return;
    this.shopReadyPlayers.add(socketId);
    // Tüm oyuncular hazırsa devam et
    if (this.shopReadyPlayers.size >= this.players.size) {
      this.endShoppingPhase();
    }
  }

  private startShoppingPhase(): void {
    this.phase = 'shopping';
    this.shopReadyPlayers.clear();
    this.shopRerollCount = 0;
    // A limited, rolled stock rather than the full catalogue. Showing every
    // item every time meant the shop was a list, not a choice.
    this.shopStock = rollShopStock(this.currentFloor, this.maxPlayerLevel());
    this.io.to(this.roomCode).emit('game:phase_change', { phase: 'shopping' });
    this.emitShopState();
    // 30 saniye timeout
    this.shopTimeout = setTimeout(() => {
      this.endShoppingPhase();
    }, 30000);
  }

  /** Highest level in the party — gates which tiers can appear in stock. */
  private maxPlayerLevel(): number {
    let max = 1;
    for (const p of this.players.values()) max = Math.max(max, p.state.level);
    return max;
  }

  private emitShopState(): void {
    const playerGold: Record<string, number> = {};
    for (const [id, player] of this.players) playerGold[id] = player.state.gold;
    this.io.to(this.roomCode).emit('game:shop_open', {
      items: this.shopStock as ShopItem[],
      playerGold,
      rerollCost: rerollCost(this.shopRerollCount),
      rerollCount: this.shopRerollCount,
    });
  }

  /**
   * Pay to re-roll the stock.
   *
   * The cost escalates, so rerolling is a way out of a bad shop rather than a
   * way to shop for exactly what you want. Purchases already made are kept —
   * only the offer changes.
   */
  handleShopReroll(socketId: string): void {
    if (this.phase !== 'shopping') return;
    const player = this.players.get(socketId);
    if (!player) return;

    const cost = rerollCost(this.shopRerollCount);
    if (player.state.gold < cost) return;

    player.state.gold -= cost;
    this.shopRerollCount++;
    this.shopStock = rollShopStock(this.currentFloor, this.maxPlayerLevel());
    this.emitShopState();
  }

  private endShoppingPhase(): void {
    if (this.shopTimeout) {
      clearTimeout(this.shopTimeout);
      this.shopTimeout = null;
    }
    this.shopReadyPlayers.clear();
    this.generateNextFloor();
  }

  private startGame(): void {
    // Store player count at game start for scaling
    this.playerCount = this.players.size;

    // Mark solo players
    if (this.isSolo) {
      for (const player of this.players.values()) {
        player.isSolo = true;
      }
    }

    this.generateFloor(this.currentFloor);

    this.setPhase('playing');
    this.startGameLoop();
  }

  private generateFloor(floor: number): void {
    this.bossRoomOpened = false;
    // Clear existing monsters, projectiles, loot, opened chests
    this.monsters.clear();
    this.projectiles.clear();
    this.skills.clear();
    this.loot.clear();
    this.openedChests.clear();

    // Generate dungeon for current floor (scaled by player count)
    const generator = new DungeonGenerator();
    const dungeon = generator.generate(floor, this.playerCount);
    this.tiles = dungeon.tiles;
    this.rooms = dungeon.rooms;
    this.floorHpMultiplier = dungeon.floorDifficulty.hpMultiplier;
    this.floorAttackMultiplier = dungeon.floorDifficulty.attackMultiplier;

    // Invalidate dungeon cache — tiles/rooms references changed
    this._cachedDungeon = null;

    // Build spatial room lookup grid (O(1) room-at-position instead of O(rooms) linear scan)
    this.buildTileRoomGrid(dungeon.width, dungeon.height);

    // Spawn players in start room
    const startRoom = this.rooms.find((r) => r.isStartRoom);
    if (startRoom) {
      this.currentRoomId = startRoom.id;
      let offset = 0;
      for (const player of this.players.values()) {
        const spawnX = startRoom.centerX + (offset % 2 === 0 ? -1 : 1) * Math.ceil(offset / 2);
        const spawnY = startRoom.centerY;
        player.state.position = { x: spawnX, y: spawnY };
        player.setSpawnPosition({ x: spawnX, y: spawnY });
        offset++;
      }
    }

    // Populate rooms with monsters (scaled for floor and solo)
    this.spawnMonstersInRooms();
  }

  private spawnMonstersInRooms(): void {
    const clampedPlayers = Math.max(1, Math.min(4, this.playerCount));
    const monsterMultiplier = MONSTER_MULTIPLIER_BY_PLAYERS[clampedPlayers] ?? 1.0;
    const hasteMultiplier = this.hasModifier('haste_monsters') ? MODIFIER_EFFECTS.hasteSpeedMult : 1;

    for (const room of this.rooms) {
      if (room.isStartRoom) continue;
      // Rest rooms are pre-marked cleared by the generator as a safe haven. Spawning
      // monsters in them anyway produced a room that was full of enemies yet already
      // counted as cleared, which falsely opened the full-clear stairs gate.
      if (room.category === 'rest') continue;

      // Combat rooms get reinforcement waves from floor 2 onward, scaling with
      // depth. Boss and special rooms stay single-encounter.
      if (!room.isBossRoom && room.category === 'normal') {
        room.wavesRemaining = this.currentFloor >= 6 ? 2 : this.currentFloor >= 2 ? 1 : 0;
      }

      // Treasure rooms: fewer but nastier defenders guarding a real payout, so the
      // detour is a genuine risk/reward call rather than a free room.
      if (room.category === 'treasure') {
        const guard = new Monster(
          pickWeightedMonster(MONSTER_POOL_BY_FLOOR[this.currentFloor] ?? MONSTER_POOL_BY_FLOOR[1]),
          { x: room.centerX, y: room.centerY },
          room.id,
        );
        guard.scaleForFloor(this.monsterHpMult, this.floorAttackMultiplier);
        if (this.isSolo) guard.scaleForSolo();
        guard.scaleForPlayerCount(clampedPlayers);
        guard.makeElite(this.currentFloor);
        this.monsters.set(guard.state.id, guard);
        room.monsterIds.push(guard.state.id);
        continue;
      }

      if (room.isBossRoom) {
        // Boss room: spawn boss type based on floor
        const bossTypeMap: Record<number, MonsterType> = {
          3: 'boss_forge_guardian',
          5: 'boss_spider_queen',
          7: 'boss_stone_warden',
          8: 'boss_flame_knight',
        };
        const bossType: MonsterType = this.currentFloor === this.maxFloors
          ? 'boss_demon'
          : (bossTypeMap[this.currentFloor] ?? 'boss_spider_queen');
        const boss = new Monster(bossType, { x: room.centerX, y: room.centerY }, room.id);
        // Boss uses its own MONSTER_STATS HP, then scale for floor + players
        boss.scaleForFloor(this.monsterHpMult, this.floorAttackMultiplier);
        if (this.isSolo) boss.scaleForSolo();
        boss.scaleForPlayerCount(clampedPlayers);
        this.monsters.set(boss.state.id, boss);
        room.monsterIds.push(boss.state.id);

        // Skeleton minions: 1 + playerCount instead of always 2
        const skeletonCount = 1 + clampedPlayers;
        for (let i = 0; i < skeletonCount; i++) {
          const angle = (i / skeletonCount) * Math.PI * 2;
          const sx = room.centerX + Math.cos(angle) * 2;
          const sy = room.centerY + Math.sin(angle) * 2;
          const skel = new Monster('skeleton', { x: sx, y: sy }, room.id);
          skel.scaleForFloor(this.monsterHpMult, this.floorAttackMultiplier);
          if (this.isSolo) skel.scaleForSolo();
          skel.scaleForPlayerCount(clampedPlayers);
          this.monsters.set(skel.state.id, skel);
          room.monsterIds.push(skel.state.id);
        }

        // For 3-4 players, add goblin elite adds
        if (clampedPlayers >= 3) {
          const goblinCount = clampedPlayers >= 4 ? 2 : 1;
          for (let i = 0; i < goblinCount; i++) {
            const gx = room.centerX + (i === 0 ? -3 : 3);
            const gy = room.centerY + (i === 0 ? 2 : -2);
            const goblin = new Monster('goblin', { x: gx, y: gy }, room.id);
            goblin.scaleForFloor(this.monsterHpMult, this.floorAttackMultiplier);
            goblin.scaleForPlayerCount(clampedPlayers);
            this.monsters.set(goblin.state.id, goblin);
            room.monsterIds.push(goblin.state.id);
          }
        }
      } else {
        // Normal room: base 3-6 monsters scaled by player count multiplier
        const area = room.width * room.height;
        const baseCount = Math.max(MIN_MONSTERS_PER_ROOM, Math.floor(area / ROOM_AREA_PER_MONSTER));
        const swarmMult = this.hasModifier('swarm') ? MODIFIER_EFFECTS.swarmCountMult : 1;
        const scaledCount = Math.min(
          MAX_MONSTERS_PER_ROOM,
          Math.max(1, Math.round(baseCount * monsterMultiplier * swarmMult)),
        );

        const pool = MONSTER_POOL_BY_FLOOR[this.currentFloor] ?? MONSTER_POOL_BY_FLOOR[4];

        for (let i = 0; i < scaledCount; i++) {
          const type = pickWeightedMonster(pool);

          const mx = room.x + 1 + Math.floor(Math.random() * (room.width - 2));
          const my = room.y + 1 + Math.floor(Math.random() * (room.height - 2));

          // Rats spawn in groups of 2-3
          if (type === 'rat') {
            const groupSize = 2 + Math.floor(Math.random() * 2); // 2-3
            for (let r = 0; r < groupSize; r++) {
              const rx = mx + (Math.random() - 0.5) * 1.5;
              const ry = my + (Math.random() - 0.5) * 1.5;
              const rat = new Monster('rat', { x: rx + 0.5, y: ry + 0.5 }, room.id);
              rat.scaleForFloor(this.monsterHpMult, this.floorAttackMultiplier);
              if (this.isSolo) rat.scaleForSolo();
              rat.scaleForPlayerCount(clampedPlayers);
              this.monsters.set(rat.state.id, rat);
              room.monsterIds.push(rat.state.id);
            }
          } else {
            const monster = new Monster(type, { x: mx + 0.5, y: my + 0.5 }, room.id);
            monster.scaleForFloor(this.monsterHpMult, this.floorAttackMultiplier);
            if (this.isSolo) monster.scaleForSolo();
            monster.scaleForPlayerCount(clampedPlayers);
            this.monsters.set(monster.state.id, monster);
            room.monsterIds.push(monster.state.id);
          }
        }

        // Elite monster: %15 + kat*3% şansla bir elite canavar spawn et (max %60)
        const eliteChance = Math.min(0.6, 0.15 + this.currentFloor * 0.03);
        if (Math.random() < eliteChance) {
          const elitePool = MONSTER_POOL_BY_FLOOR[this.currentFloor] ?? MONSTER_POOL_BY_FLOOR[4];
          const eliteType = pickWeightedMonster(elitePool);
          const ex = room.x + 1 + Math.floor(Math.random() * (room.width - 2));
          const ey = room.y + 1 + Math.floor(Math.random() * (room.height - 2));
          const elite = new Monster(eliteType, { x: ex + 0.5, y: ey + 0.5 }, room.id);
          elite.scaleForFloor(this.monsterHpMult, this.floorAttackMultiplier);
          if (this.isSolo) elite.scaleForSolo();
          elite.scaleForPlayerCount(clampedPlayers);
          elite.makeElite(this.currentFloor);
          this.monsters.set(elite.state.id, elite);
          room.monsterIds.push(elite.state.id);
        }
      }
    }

    // Floor modifier: hızlı canavarlar
    if (hasteMultiplier > 1) {
      for (const monster of this.monsters.values()) {
        monster.floorSpeedMultiplier = hasteMultiplier;
      }
    }
  }

  private startGameLoop(): void {
    if (this.gameLoopTimer) return;

    this.gameLoopTimer = setInterval(() => {
      this.gameTick();
    }, TICK_MS);
  }

  private stopGameLoop(): void {
    if (this.gameLoopTimer) {
      clearInterval(this.gameLoopTimer);
      this.gameLoopTimer = null;
    }
  }

  /**
   * Everything that scales damage arriving at a player. Fragile and Glass Cannon
   * both live here so they compound rather than one silently overwriting the
   * other, which is what separate inline ternaries would have done.
   */
  private incomingDamageMult(): number {
    let m = 1;
    if (this.hasModifier('fragile')) m *= MODIFIER_EFFECTS.fragileDamageTaken;
    if (this.hasModifier('glass_cannon')) m *= MODIFIER_EFFECTS.glassCannonDamageTaken;
    return m;
  }

  /** Scales damage the players deal. */
  private outgoingDamageMult(): number {
    return this.hasModifier('glass_cannon') ? MODIFIER_EFFECTS.glassCannonPlayerDamage : 1;
  }

  /** Monsters hit harder or softer depending on the floor's trade-offs. */
  private monsterDamageMult(): number {
    let m = 1;
    if (this.hasModifier('frenzy')) m *= MODIFIER_EFFECTS.frenzyDamageMult;
    if (this.hasModifier('brittle_foes')) m *= MODIFIER_EFFECTS.brittleDamageMult;
    return m;
  }

  /**
   * Floor HP scaling, including Swarm's reduction.
   *
   * There are three spawn sites (normal rooms, treasure guards, bosses) and a
   * multiplier applied inline would sooner or later be applied at two of them.
   */
  private get monsterHpMult(): number {
    return this.floorHpMultiplier * (this.hasModifier('swarm') ? MODIFIER_EFFECTS.swarmHpMult : 1);
  }

  private hasModifier(id: string): boolean {
    const mods = this.currentFloorModifiers;
    for (let i = 0; i < mods.length; i++) {
      if (mods[i].id === id) return true;
    }
    return false;
  }

  private gameTick(): void {
    if (this.phase !== 'playing' && this.phase !== 'boss') return;

    this.tick += 1;
    this.floorAdvancedThisTick = false;

    // Co-op aura computation (every 5 ticks, 4x/sec — cheap but not per-frame)
    if (this.tick % 5 === 0) {
      this.computeCoOpAuras();
    }

    // Keep the boss room sealed until the rest of the floor is cleared, then open
    // it once. Boss floors previously placed no stairs and imposed no gate, so a
    // party could sprint past every room straight to the boss — the exact opposite
    // of the full-clear rule non-boss floors enforce.
    if (!this.bossRoomOpened) {
      const bossRoom = this.rooms.find((r) => r.isBossRoom);
      if (bossRoom) {
        const restCleared = this.rooms.every(
          (r) => r.isBossRoom || r.isStartRoom || r.cleared,
        );
        if (restCleared) {
          this.bossRoomOpened = true;
          this.unlockRoom(bossRoom);
          this.io.to(this.roomCode).emit('game:boss_room_open', { roomId: bossRoom.id });
        } else if (!bossRoom.locked) {
          this.sealRoom(bossRoom);
        }
      } else {
        this.bossRoomOpened = true;
      }
    }

    // Single-pass: determine active rooms + find most-populated room
    const activeRoomIds = this._activeRoomIds;
    activeRoomIds.clear();
    const roomCounts = this._roomCountsMap;
    roomCounts.clear();
    for (const player of this.players.values()) {
      if (!player.state.alive) continue;
      this.applyHazardTile(player);
      const roomId = this.getRoomAtPosition(player.state.position);
      if (roomId !== null) {
        activeRoomIds.add(roomId);
        // Entering an uncleared combat room seals it.
        const entered = this.rooms.find((r) => r.id === roomId);
        if (entered && !entered.cleared && !entered.isStartRoom && entered.monsterIds.length > 0) {
          this.lockRoom(entered);
        }
        const prev = roomCounts.get(roomId) ?? 0;
        roomCounts.set(roomId, prev + 1);
      }
    }
    if (activeRoomIds.size > 0) {
      let maxCount = 0;
      for (const [rid, count] of roomCounts) {
        if (count > maxCount) {
          maxCount = count;
          this.currentRoomId = rid;
        }
      }
    }

    // Build monster target list for auto-aim (reuse array, reference state directly)
    const monsterTargets = this._monsterTargetsBuf;
    let mtIdx = 0;
    for (const m of this.monsters.values()) {
      if (mtIdx < monsterTargets.length) {
        monsterTargets[mtIdx].position = m.state.position;
        monsterTargets[mtIdx].alive = m.state.alive;
      } else {
        monsterTargets.push({ position: m.state.position, alive: m.state.alive });
      }
      mtIdx++;
    }
    monsterTargets.length = mtIdx;

    // Process player inputs
    for (const [socketId, player] of this.players) {
      const input = this.playerInputs.get(socketId);
      if (!input) continue;

      const droughtActive = this.hasModifier('drought');
      const projectile = player.processInput(input, this.tiles, this.tick, monsterTargets, droughtActive);
      if (projectile) {
        this.projectiles.set(projectile.state.id, projectile);
      }

      // Process ability
      if (input.ability) {
        const abilityResult = player.useAbility(monsterTargets, input.aimAngle, this.tiles);
        if (abilityResult) {
          switch (abilityResult.type) {
            case 'shield_wall': {
              // Shield Wall doubles as the warrior's taunt. Raising the shield
              // dumps threat on everything nearby, which is what finally makes
              // "hold the line" a thing a player can actually do — previously
              // every monster simply chased whoever stood closest.
              for (const monster of this.monsters.values()) {
                if (!monster.state.alive) continue;
                const tdx = monster.state.position.x - player.state.position.x;
                const tdy = monster.state.position.y - player.state.position.y;
                if (tdx * tdx + tdy * tdy > TAUNT_RADIUS * TAUNT_RADIUS) continue;
                monster.addThreat(player.state.id, TAUNT_THREAT);
              }
              break;
            }
            case 'ice_storm': {
              // Yarıçap içindeki tüm canavarlara hasar ver
              for (const [monsterId, monster] of this.monsters) {
                if (!monster.state.alive) continue;
                const dx = monster.state.position.x - abilityResult.position.x;
                const dy = monster.state.position.y - abilityResult.position.y;
                const dist = Math.sqrt(dx * dx + dy * dy);
                if (dist <= abilityResult.radius) {
                  const actualDamage = monster.takeDamage(abilityResult.damage, 'heavy', 'ice');
                  player.state.totalDamageDealt += actualDamage;
                  player.applyLifesteal(actualDamage);
                  monster.applySlow(0.5, 60); // %50 yavaşlama, 3 saniye
                  // Radial knockback from storm center
                  monster.applyKnockback(dx, dy, 4);
                  this.queueDamage(monsterId, actualDamage, player.state.id, {
                    damageType: 'ice', kx: dx, ky: dy, shake: 0.5,
                  });
                  if (!monster.state.alive) {
                    this.handleMonsterKilled(monster, player.state.id);
                  }
                }
              }
              break;
            }
            case 'arrow_rain': {
              for (const proj of abilityResult.projectiles) {
                this.projectiles.set(proj.state.id, proj);
              }
              break;
            }
            case 'healing_wave': {
              // Heal all alive allies (including self) within radius
              for (const [, ally] of this.players) {
                if (!ally.state.alive) continue;
                const dx = ally.state.position.x - abilityResult.position.x;
                const dy = ally.state.position.y - abilityResult.position.y;
                const dist = Math.sqrt(dx * dx + dy * dy);
                if (dist <= abilityResult.radius) {
                  const prevHp = ally.state.hp;
                  ally.state.hp = Math.min(ally.state.maxHp, ally.state.hp + abilityResult.healAmount);
                  const healed = ally.state.hp - prevHp;
                  if (healed > 0) {
                    this.queueDamage(ally.state.id, healed, player.state.id, {
                      isHeal: true, damageType: 'holy',
                    });
                  }
                }
              }
              break;
            }
            case 'shadow_step':
            case 'acid_flask': {
              this.skills.resolveAbility(player, abilityResult);
              break;
            }
          }
        }
      }

      // Ultimate handling — per-class powerful ability (F key, level 5+, 45s CD)
      if (input.ultimate) {
        const ultResult = player.useUltimate(monsterTargets, input.aimAngle, this.tiles);
        if (ultResult) {
          this.io.to(this.roomCode).emit('game:ultimate_activated', {
            playerId: player.state.id,
            playerClass: player.state.class,
            kind: ultResult.type,
          });
          switch (ultResult.type) {
            case 'berserker_rush': {
              for (const slash of ultResult.slashes) {
                this.projectiles.set(slash.state.id, slash);
              }
              break;
            }
            case 'arcane_nova': {
              // AoE with all 3 elements triggered per monster
              const elements: Array<'fire' | 'ice' | 'poison'> = ['fire', 'ice', 'poison'];
              for (const [monsterId, monster] of this.monsters) {
                if (!monster.state.alive) continue;
                const dx = monster.state.position.x - ultResult.position.x;
                const dy = monster.state.position.y - ultResult.position.y;
                const dist = Math.sqrt(dx * dx + dy * dy);
                if (dist <= ultResult.radius) {
                  const elem = elements[Math.floor(Math.random() * elements.length)];
                  const actual = monster.takeDamage(ultResult.damage, 'heavy', elem);
                  player.state.totalDamageDealt += actual;
                  player.applyLifesteal(actual);
                  monster.applyKnockback(dx, dy, 6, 4);
                  this.queueDamage(monsterId, actual, player.state.id, {
                    damageType: elem, isCrit: true, kx: dx, ky: dy, shake: 0.9,
                  });
                  if (!monster.state.alive) this.handleMonsterKilled(monster, player.state.id);
                }
              }
              break;
            }
            case 'piercing_volley': {
              for (const p of ultResult.projectiles) {
                this.projectiles.set(p.state.id, p);
              }
              break;
            }
            case 'divine_intervention': {
              // Heal all alive allies + grant immunity
              for (const [, ally] of this.players) {
                if (!ally.state.alive) continue;
                const prevHp = ally.state.hp;
                ally.state.hp = Math.min(ally.state.maxHp, ally.state.hp + ultResult.healAmount);
                const healed = ally.state.hp - prevHp;
                if (healed > 0) {
                  this.queueDamage(ally.state.id, healed, player.state.id, {
                    isHeal: true, damageType: 'holy',
                  });
                }
                ally.grantImmunity(ultResult.immunityTicks);
              }
              break;
            }
            case 'blade_storm': {
              for (const p of ultResult.projectiles) {
                this.projectiles.set(p.state.id, p);
              }
              break;
            }
            case 'grand_mixture': {
              this.skills.resolveUltimate(player, ultResult);
              break;
            }
          }
        }
      }

      // Reset attack flag after processing
      input.attack = false;
      input.ability = false;
      input.ultimate = false;
    }

    // Burning ground: random fire damage to players every 40 ticks
    if (this.hasModifier('burning_ground') && this.tick % 40 === 0) {
      for (const [, player] of this.players) {
        if (!player.state.alive) continue;
        // 25% chance per player per tick interval
        if (Math.random() < 0.25) {
          const burnDmg = 3 + this.currentFloor;
          const burnResult = player.takeDamage(burnDmg);
          if (!burnResult.dodged && burnResult.effectiveDamage > 0) {
            this.queueDamage(player.state.id, burnResult.effectiveDamage, 'burning_ground', {
              damageType: 'fire', shake: 0.1,
            });
          }
          if (!player.state.alive) {
            this.handlePlayerDeath(player);
          }
        }
      }
    }

    // Special room effects. Rest rooms restore, trap rooms punish — both were
    // assigned by the generator and then read by nothing at all.
    if (this.tick % 20 === 0) {
      this.processSpecialRooms();
    }

    // Elemental DoT ticks on monsters (burn/poison) every 20 ticks
    if (this.tick % 20 === 0) {
      for (const [monsterId, monster] of this.monsters) {
        if (!monster.state.alive) continue;
        if (monster.state.burnTicks > 0) {
          const burnDot = 4 + Math.floor(this.currentFloor * 0.8);
          const actual = monster.takeDamage(burnDot, 'normal', 'physical');
          const burnSrc = monster.burnSourceId ?? 'burning';
          this.queueDamage(monsterId, actual, burnSrc, { damageType: 'fire', shake: 0.05 });
          if (!monster.state.alive) this.handleMonsterKilled(monster, burnSrc);
        }
        if (monster.state.poisonTicks > 0) {
          const poisonDot = 3 + Math.floor(this.currentFloor * 0.5);
          const actual = monster.takeDamage(poisonDot, 'normal', 'physical');
          const poisonSrc = monster.poisonSourceId ?? 'poison';
          this.queueDamage(monsterId, actual, poisonSrc, { damageType: 'poison', shake: 0.05 });
          if (!monster.state.alive) this.handleMonsterKilled(monster, poisonSrc);
        }

        // Lava burns monsters too.
        //
        // If it only hurt players it would be a pure tax; hurting both makes a
        // pool a piece of terrain you can fight around, and kiting something
        // heavy across one is a real answer to it. Bosses are exempt — their
        // arenas have no pools, and a boss cooked by scenery is not a fight.
        if (!monster.state.type.startsWith('boss_')) {
          const mx = Math.floor(monster.state.position.x);
          const my = Math.floor(monster.state.position.y);
          if (this.tiles[my]?.[mx] === 'lava') {
            const actual = monster.takeDamage(LAVA_DAMAGE, 'normal', 'physical');
            // Credit the nearest player, so pulling an enemy into lava still
            // pays out. With nobody close it is scenery and awards nothing.
            const src = this.nearestPlayerId(monster.state.position, LAVA_CREDIT_RADIUS) ?? 'lava';
            this.queueDamage(monsterId, actual, src, { damageType: 'fire', shake: 0.05 });
            if (!monster.state.alive) this.handleMonsterKilled(monster, src);
          }
        }
      }
    }

    // Update monsters (only in active rooms) — reuse buffer to avoid 3 array allocations per tick
    const alivePlayers = this._alivePlayersBuf;
    alivePlayers.length = 0;
    for (const p of this.players.values()) {
      if (p.state.alive) {
        alivePlayers.push({ id: p.state.id, position: p.state.position, alive: true });
      }
    }

    for (const [monsterId, monster] of this.monsters) {
      if (!monster.state.alive) continue;
      // Activate on spawn-room occupancy OR proximity to any living player.
      // Room-only activation froze any monster that chased a player into a corridor
      // (corridors belong to no room), which made corridor-kiting strictly dominant.
      if (!activeRoomIds.has(monster.roomId) && !this.isMonsterNearAnyPlayer(monster)) continue;

      const attackResult = monster.update(alivePlayers, this.tiles);

      // Ranged monsters fire on their active frame. The monster-projectile branch
      // of the collision loop already existed but nothing had ever produced one.
      if (monster.pendingProjectile) {
        const shot = monster.pendingProjectile;
        const projType = monster.state.type === 'phantom' ? 'spirit_bolt' : 'stone_shard';
        const proj = new Projectile(
          monsterId,
          {
            x: monster.state.position.x + shot.dirX * 0.6,
            y: monster.state.position.y + shot.dirY * 0.6,
          },
          { x: shot.dirX, y: shot.dirY },
          shot.damage,
          projType,
        );
        this.projectiles.set(proj.state.id, proj);
      }

      if (attackResult) {
        const targetPlayer = this.players.get(attackResult.targetId);
        if (targetPlayer) {
          const fragileMultiplier = this.incomingDamageMult();
          const isBoss = monster.state.type.startsWith('boss_');
          const severity: 'normal' | 'crit' | 'boss' = isBoss ? 'boss' : 'normal';
          const scaled = attackResult.damage * fragileMultiplier * this.monsterDamageMult();
          const result = targetPlayer.takeDamage(Math.floor(scaled), severity);
          if (!result.dodged && result.effectiveDamage > 0) {
            // Vampiric elites heal off the damage they land.
            if (monster.state.isElite && monster.state.eliteAffix === 'vampiric') {
              monster.state.hp = Math.min(
                monster.state.maxHp,
                monster.state.hp + Math.floor(result.effectiveDamage * VAMPIRIC_LIFESTEAL),
              );
            }
            // Knockback player away from monster
            const ndx = targetPlayer.state.position.x - monster.state.position.x;
            const ndy = targetPlayer.state.position.y - monster.state.position.y;
            targetPlayer.applyKnockback(ndx, ndy, isBoss ? 6 : 3);
            this.queueDamage(attackResult.targetId, result.effectiveDamage, monsterId, {
              kx: ndx, ky: ndy, shake: isBoss ? 0.9 : 0.5,
            });
            // Thorns hasarı — canavar saldırana yansıyan hasar
            if (result.thornsDamage > 0) {
              const thornsDmg = monster.takeDamage(result.thornsDamage);
              this.queueDamage(monsterId, thornsDmg, attackResult.targetId, { damageType: 'physical' });
              if (!monster.state.alive) {
                this.handleMonsterKilled(monster, attackResult.targetId);
              }
            }
          }

          if (!targetPlayer.state.alive) {
            this.handlePlayerDeath(targetPlayer);
          }
        }
      }

      // Spider web: apply slow debuff to targeted player
      if (monster.webTarget) {
        const webPlayer = this.players.get(monster.webTarget.playerId);
        if (webPlayer && webPlayer.state.alive) {
          webPlayer.applySlow(monster.webTarget.slowMult, monster.webTarget.slowTicks);
        }
      }

      // Mushroom poison aura: damage nearby players
      for (const poisonTarget of monster.poisonAuraTargets) {
        const poisonPlayer = this.players.get(poisonTarget.playerId);
        if (poisonPlayer && poisonPlayer.state.alive) {
          poisonPlayer.applyPoison(POISON_STATUS_TICKS);
          const poisonResult = poisonPlayer.takeDamage(poisonTarget.damage);
          if (!poisonResult.dodged && poisonResult.effectiveDamage > 0) {
            this.queueDamage(poisonTarget.playerId, poisonResult.effectiveDamage, monsterId, {
              damageType: 'poison', shake: 0.1,
            });
          }

          if (!poisonPlayer.state.alive) {
            this.handlePlayerDeath(poisonPlayer);
          }
        }
      }

      // Side boss AoE hits (forge slam, stone slam, flame spin/charge)
      for (const aoeHit of monster.aoeHits) {
        const aoePlayer = this.players.get(aoeHit.playerId);
        if (aoePlayer && aoePlayer.state.alive) {
          const fragileMultiplier = this.incomingDamageMult();
          const aoeResult = aoePlayer.takeDamage(Math.floor(aoeHit.damage * fragileMultiplier), 'boss');
          if (!aoeResult.dodged && aoeResult.effectiveDamage > 0) {
            const ndx = aoePlayer.state.position.x - monster.state.position.x;
            const ndy = aoePlayer.state.position.y - monster.state.position.y;
            aoePlayer.applyKnockback(ndx, ndy, 8, 5);
            this.queueDamage(aoeHit.playerId, aoeResult.effectiveDamage, monsterId, {
              kx: ndx, ky: ndy, shake: 1.0,
            });
          }
          if (!aoePlayer.state.alive) {
            this.handlePlayerDeath(aoePlayer);
          }
        }
      }

      // Side boss stun targets (stone warden petrify, spider queen web)
      for (const stunTarget of monster.stunTargets) {
        const stunPlayer = this.players.get(stunTarget.playerId);
        if (stunPlayer && stunPlayer.state.alive && stunPlayer.canBeCrowdControlled()) {
          stunPlayer.state.stunTicks = Math.max(stunPlayer.state.stunTicks, stunTarget.ticks);
        }
      }

      // Summoner elites call for help too, not just bosses.
      if (monster.state.isElite && monster.state.eliteAffix === 'summoner' && monster.summonCooldown <= 0) {
        monster.summonCooldown = SUMMONER_COOLDOWN_TICKS;
        const pool = MONSTER_POOL_BY_FLOOR[this.currentFloor] ?? MONSTER_POOL_BY_FLOOR[1];
        const helper = new Monster(pickWeightedMonster(pool), {
          x: monster.state.position.x + (Math.random() - 0.5) * 2,
          y: monster.state.position.y + (Math.random() - 0.5) * 2,
        }, monster.roomId);
        helper.scaleForFloor(this.monsterHpMult, this.floorAttackMultiplier);
        if (this.isSolo) helper.scaleForSolo();
        helper.scaleForPlayerCount(Math.max(1, Math.min(4, this.playerCount)));
        this.monsters.set(helper.state.id, helper);
        const parentRoom = this.rooms.find((r) => r.id === monster.roomId);
        if (parentRoom) parentRoom.monsterIds.push(helper.state.id);
      }

      // Boss summon minions
      if (monster.shouldSummon) {
        const isBossType = monster.state.type === 'boss_demon' ||
          monster.state.type === 'boss_spider_queen' ||
          monster.state.type === 'boss_forge_guardian' ||
          monster.state.type === 'boss_stone_warden' ||
          monster.state.type === 'boss_flame_knight';

        if (isBossType) {
          const room = this.rooms.find((r) => r.id === monster.roomId);
          if (room) {
            // Boss-specific minion type
            const minionTypeMap: Record<string, MonsterType> = {
              boss_demon: 'skeleton',
              boss_spider_queen: 'spider',
              boss_forge_guardian: 'skeleton',
              boss_stone_warden: 'gargoyle',
              boss_flame_knight: 'lava_slime',
            };
            const minionType = minionTypeMap[monster.state.type] ?? 'skeleton';
            const minion = new Monster(minionType, {
              x: monster.state.position.x + (Math.random() - 0.5) * 3,
              y: monster.state.position.y + (Math.random() - 0.5) * 3,
            }, monster.roomId);
            minion.scaleForFloor(this.monsterHpMult, this.floorAttackMultiplier);
            if (this.isSolo) minion.scaleForSolo();
            minion.scaleForPlayerCount(this.playerCount);
            this.monsters.set(minion.state.id, minion);
            room.monsterIds.push(minion.state.id);
          }
        }
      }

      // Boss phase change detection + dialogue
      if (monster.state.bossPhase > 0) {
        const prevPhase = this.bossPhaseTracker.get(monsterId) ?? 0;
        if (monster.state.bossPhase !== prevPhase) {
          this.bossPhaseTracker.set(monsterId, monster.state.bossPhase);
          this.io.to(this.roomCode).emit('game:boss_phase', {
            monsterId,
            phase: monster.state.bossPhase,
          });

          // Boss dialogue per phase
          const phaseDialogues: Record<string, Record<number, string>> = {
            boss_demon: {
              1: 'Acı... her yeri sarıyor...',
              2: 'Ateş! Daha fazla ateş!',
              3: 'DURDURUN BENİ!',
            },
            boss_spider_queen: {
              1: 'Ağlarım... her yere yayılacak!',
            },
            boss_forge_guardian: {
              1: 'Ocak kızışıyor!',
            },
          };

          const dialogue = phaseDialogues[monster.state.type]?.[monster.state.bossPhase];
          if (dialogue) {
            this.io.to(this.roomCode).emit('game:boss_dialogue', {
              monsterId,
              bossType: monster.state.type,
              dialogue,
              phase: monster.state.bossPhase,
            });
          }
        }
      }
    }

    // Ground zones (acid pools, fused brews)
    this.skills.update();

    // Update projectiles
    const projectilesToRemove = this._projRemoveBuf;
    projectilesToRemove.length = 0;

    for (const [projId, projectile] of this.projectiles) {
      const alive = projectile.update(this.tiles);
      if (!alive) {
        this.skills.onProjectileExpired(projectile);
        projectilesToRemove.push(projId);
        continue;
      }

      const owner = this.players.get(projectile.state.ownerId);
      const isPlayerProjectile = owner !== undefined;

      if (isPlayerProjectile) {
        // Check collision with monsters
        let hitSomething = false;

        // Element ve knockback projectile tipine göre
        const projType = projectile.state.type;
        let dmgType: DamageType = projType === 'fireball' ? 'fire'
          : projType === 'holy_bolt' ? 'holy'
          : projType === 'flask' ? 'poison'
          : 'physical';
        // Talent-based elemental infusion (warrior/archer attacks can roll fire/ice/poison)
        if (owner && dmgType === 'physical') {
          const infused = owner.rollElementalInfusion();
          if (infused) dmgType = infused;
        }
        const knockbackStrength = projType === 'sword_slash' ? 6
          : projType === 'fireball' ? 4
          : projType === 'arrow' ? 3
          : 2;

        for (const [monsterId, monster] of this.monsters) {
          if (!monster.state.alive) continue;
          if (projectile.piercedIds.includes(monsterId)) continue;

          if (projectile.checkCircleCollision(monster.state.position, monster.getRadius())) {
            // Crit kontrolü (+ combo crit guarantee)
            let projDmg = projectile.state.damage;
            let isCrit = false;
            if (owner) {
              // Haydut — Fırsat Vuruşu (1 for every other class).
              projDmg = Math.floor(projDmg * owner.getOpportunityMult(monster.state.attackPhase, monster.state.staggerTicks));
              const comboCrit = owner.registerComboHit(this.tick);
              const crit = owner.rollCrit();
              isCrit = crit.isCrit || comboCrit;
              const mult = isCrit ? Math.max(crit.multiplier, comboCrit ? 1.6 : 1) : 1;
              if (isCrit) {
                projDmg = Math.floor(projDmg * mult);
                if (comboCrit) projDmg = Math.floor(projDmg * 1.2); // +20% combo bonus
              }
            }
            // Mage co-op aura (+15% elemental damage). getElementalDamageMult()
            // existed but had no callers, so the mage's aura was purely cosmetic.
            if (owner && dmgType !== 'physical') {
              projDmg = Math.floor(projDmg * owner.getElementalDamageMult());
            }
            const severity: 'normal' | 'crit' | 'heavy' = isCrit ? 'crit' : 'normal';
            const actualDamage = monster.takeDamage(
              Math.floor(projDmg * this.outgoingDamageMult()), severity, dmgType, projectile.state.ownerId,
            );
            // Threat drives target selection — without this the tank has no way
            // to pull anything off a teammate.
            monster.addThreat(projectile.state.ownerId, actualDamage);
            if (owner) {
              owner.state.totalDamageDealt += actualDamage;
              owner.applyLifesteal(actualDamage);
            }
            // Knockback (direction = projectile velocity normalized)
            const pvx = projectile.state.velocity.x;
            const pvy = projectile.state.velocity.y;
            const pmag = Math.sqrt(pvx * pvx + pvy * pvy);
            const kx = pmag > 0.001 ? pvx / pmag : 0;
            const ky = pmag > 0.001 ? pvy / pmag : 0;
            monster.applyKnockback(kx, ky, knockbackStrength * (isCrit ? 1.4 : 1));

            this.queueDamage(monsterId, actualDamage, projectile.state.ownerId, {
              isCrit,
              damageType: dmgType,
              kx,
              ky,
              shake: isCrit ? 0.6 : 0.3,
            });

            if (!monster.state.alive) {
              this.handleMonsterKilled(monster, projectile.state.ownerId);
            }

            hitSomething = true;

            // AoE: damage nearby monsters too
            if (projectile.getIsAoe()) {
              for (const [otherId, otherMonster] of this.monsters) {
                if (!otherMonster.state.alive || otherId === monsterId) continue;
                if (projectile.getAoeTargetsInRange(otherMonster.state.position, otherMonster.getRadius())) {
                  const aoeDamage = otherMonster.takeDamage(Math.floor(projectile.state.damage * AOE_DAMAGE_MULTIPLIER), 'normal', dmgType);
                  if (owner) owner.state.totalDamageDealt += aoeDamage;
                  // Light knockback radially from center
                  const adx = otherMonster.state.position.x - projectile.state.position.x;
                  const ady = otherMonster.state.position.y - projectile.state.position.y;
                  otherMonster.applyKnockback(adx, ady, knockbackStrength * 0.6);
                  this.queueDamage(otherId, aoeDamage, projectile.state.ownerId, {
                    damageType: dmgType,
                    kx: adx,
                    ky: ady,
                    shake: 0.2,
                  });
                  if (!otherMonster.state.alive) {
                    this.handleMonsterKilled(otherMonster, projectile.state.ownerId);
                  }
                }
              }
            }

            // Piercing shots continue through the target instead of stopping.
            if (projectile.pierceRemaining > 0) {
              projectile.pierceRemaining -= 1;
              projectile.piercedIds.push(monsterId);
              hitSomething = false;
              continue;
            }

            break;
          }
        }

        if (hitSomething) {
          projectilesToRemove.push(projId);
        }
      } else {
        // Monster projectile: check collision with players
        for (const [, player] of this.players) {
          if (!player.state.alive) continue;

          if (projectile.checkCircleCollision(player.state.position, player.getRadius())) {
            const projResult = player.takeDamage(projectile.state.damage);
            if (!projResult.dodged && projResult.effectiveDamage > 0) {
              // Knockback from projectile direction
              const pvx = projectile.state.velocity.x;
              const pvy = projectile.state.velocity.y;
              const pmag = Math.sqrt(pvx * pvx + pvy * pvy);
              const kx = pmag > 0.001 ? pvx / pmag : 0;
              const ky = pmag > 0.001 ? pvy / pmag : 0;
              player.applyKnockback(kx, ky, 3);
              this.queueDamage(player.state.id, projResult.effectiveDamage, projectile.state.ownerId, {
                kx, ky, shake: 0.5,
              });
            }

            if (!player.state.alive) {
              this.handlePlayerDeath(player);
            }

            projectilesToRemove.push(projId);
            break;
          }
        }
      }
    }

    for (const projId of projectilesToRemove) {
      this.projectiles.delete(projId);
    }

    // Loot pickup
    const lootToRemove = this._lootRemoveBuf;
    lootToRemove.length = 0;
    for (const [lootId, lootItem] of this.loot) {
      for (const player of this.players.values()) {
        if (player.tryPickupLoot(lootItem)) {
          lootToRemove.push(lootId);
          this.io.to(this.roomCode).emit('game:loot_pickup', {
            playerId: player.state.id,
            loot: lootItem,
          });
          break;
        }
      }
    }
    for (const lootId of lootToRemove) {
      this.loot.delete(lootId);
    }

    // Co-op revive.
    //
    // This used to fire on a single interact press, which made saving a
    // teammate free: tap R in passing and carry on. It is now a channel — you
    // have to stand over them and keep holding, which means committing to a
    // fixed spot while the fight is still happening. Interact is deliberately
    // NOT consumed here, so the key can be held down.
    if (!this.isSolo) {
      const REVIVE_RADIUS = 1.8;
      const beingRevived = this._reviveTargets;
      beingRevived.clear();

      for (const [socketId, player] of this.players) {
        if (!player.state.alive) continue;
        const input = this.playerInputs.get(socketId);
        // Held, not pressed — the channel only advances while the key is down.
        if (!(input?.interactHeld ?? input?.interact)) continue;

        for (const [deadId, deadPlayer] of this.players) {
          if (deadId === socketId || deadPlayer.state.alive) continue;
          if (!deadPlayer.canBeRevived()) continue;

          const rdx = player.state.position.x - deadPlayer.state.position.x;
          const rdy = player.state.position.y - deadPlayer.state.position.y;
          if (rdx * rdx + rdy * rdy > REVIVE_RADIUS * REVIVE_RADIUS) continue;

          // One reviver per casualty; a second helper does not speed it up.
          if (beingRevived.has(deadId)) continue;
          beingRevived.add(deadId);

          if (deadPlayer.tickReviveChannel()) {
            deadPlayer.revive();
            this.io.to(this.roomCode).emit('chat:message', {
              playerId: socketId,
              name: 'Sistem',
              text: `${player.state.name}, ${deadPlayer.state.name} oyuncusunu canlandırdı!`,
            });
          }
          break;
        }
      }

      // Anyone nobody is standing over loses progress gradually.
      for (const [deadId, deadPlayer] of this.players) {
        if (!beingRevived.has(deadId)) deadPlayer.decayReviveChannel();
      }
    }

    // Sandık ve merdiven etkileşimi (R tuşu ile, 1.5 tile yarıçapında)
    const INTERACT_RADIUS = 1.5;
    for (const [socketId, player] of this.players) {
      if (!player.state.alive) continue;
      const input = this.playerInputs.get(socketId);
      if (!input?.interact) continue;
      input.interact = false; // Consume the interact input

      const px = player.state.position.x;
      const py = player.state.position.y;
      const startX = Math.max(0, Math.floor(px - INTERACT_RADIUS));
      const endX = Math.min(this.tiles[0].length - 1, Math.floor(px + INTERACT_RADIUS));
      const startY = Math.max(0, Math.floor(py - INTERACT_RADIUS));
      const endY = Math.min(this.tiles.length - 1, Math.floor(py + INTERACT_RADIUS));

      for (let ty = startY; ty <= endY; ty++) {
        for (let tx = startX; tx <= endX; tx++) {
          const dx = px - (tx + 0.5);
          const dy = py - (ty + 0.5);
          if (dx * dx + dy * dy > INTERACT_RADIUS * INTERACT_RADIUS) continue;

          // Sandık etkileşimi
          if (this.tiles[ty][tx] === 'chest' && !this.openedChests.has(this.posKey(tx, ty))) {
            this.openedChests.add(this.posKey(tx, ty));
            this.tiles[ty][tx] = 'floor';

            this.io.to(this.roomCode).emit('game:chest_opened', { x: tx, y: ty });

            // 1-2 loot düşür (sandıklar nadir, ödülü iyi)
            const lootCount = 1 + Math.floor(Math.random() * 2);
            for (let i = 0; i < lootCount; i++) {
              this.dropLoot({ x: tx + 0.5, y: ty + 0.5 });
            }
          }

          // Merdiven etkileşimi
          if (this.tiles[ty][tx] === 'stairs') {
            const allRoomsCleared = this.rooms.every(r => r.cleared || r.isStartRoom);
            if (allRoomsCleared && this.currentFloor < this.maxFloors) {
              this.io.to(this.roomCode).emit('game:stairs_used');
              this.advanceToNextFloor();
              break;
            }
          }
        }
      }
    }

    // Check room clearing
    this.checkRoomClearing();

    // Check victory/defeat
    this.checkGameEnd();

    // Flush batched damage events before state broadcast
    this.flushDamageBatch();

    // Broadcast state
    this.broadcastState();
  }

  private handlePlayerDeath(player: Player): void {
    this.io.to(this.roomCode).emit('game:player_died', {
      playerId: player.state.id,
    });
    // Co-op ölüm cezası: %20 altın kaybı
    if (!this.isSolo && player.state.gold > 0) {
      const goldLoss = Math.max(5, Math.floor(player.state.gold * 0.2));
      player.state.gold -= goldLoss;
      // Kaybedilen altını yere düşür
      const lootItem: LootState = {
        id: generateLootId(),
        type: 'gold',
        position: {
          x: player.state.position.x + (Math.random() - 0.5),
          y: player.state.position.y + (Math.random() - 0.5),
        },
        value: goldLoss,
      };
      this.loot.set(lootItem.id, lootItem);
    }
  }

  private handleMonsterKilled(monster: Monster, killerId: string): void {
    // Volatile elites detonate on death — the corpse is still a threat, so the
    // kill is not automatically the end of the exchange.
    if (monster.state.isElite && monster.state.eliteAffix === 'volatile') {
      const blastDamage = Math.floor(monster.scaledAttack * VOLATILE_DEATH_DAMAGE_MULT);
      for (const player of this.players.values()) {
        if (!player.state.alive) continue;
        const dx = player.state.position.x - monster.state.position.x;
        const dy = player.state.position.y - monster.state.position.y;
        if (Math.sqrt(dx * dx + dy * dy) > VOLATILE_DEATH_RADIUS) continue;
        const res = player.takeDamage(blastDamage, 'boss');
        if (!res.dodged && res.effectiveDamage > 0) {
          player.applyKnockback(dx, dy, 7);
          this.queueDamage(player.state.id, res.effectiveDamage, monster.state.id, {
            kx: dx, ky: dy, shake: 0.8, damageType: 'fire',
          });
        }
        if (!player.state.alive) this.handlePlayerDeath(player);
      }
      this.io.to(this.roomCode).emit('game:elite_explosion', {
        x: monster.state.position.x,
        y: monster.state.position.y,
        radius: VOLATILE_DEATH_RADIUS,
      });
    }

    const stats = MONSTER_STATS[monster.state.type];

    this.io.to(this.roomCode).emit('game:monster_killed', {
      monsterId: monster.state.id,
      killerId,
      xp: stats.xp,
      monsterType: monster.state.type,
    });

    // XP is shared with everyone nearby, not just whoever landed the last hit.
    // Killer-only XP plus a party-size penalty meant the top damage dealer took
    // most kills AND everyone's share was halved, so levels diverged over a run
    // and the trailing player fell permanently behind.
    const killer = this.players.get(killerId);
    if (killer) {
      killer.applyKillRefund();
    }

    const clampedPlayers = Math.max(1, Math.min(4, this.playerCount));
    const xpMultipliers: Record<number, number> = { 1: 1.0, 2: 0.75, 3: 0.6, 4: 0.5 };
    const xpScale = xpMultipliers[clampedPlayers] ?? 1.0;
    const eliteXpMult = monster.state.isElite ? 3 : 1;

    // Anyone alive and within range of the kill shares it; the killer always does.
    const recipients: Player[] = [];
    for (const p of this.players.values()) {
      if (!p.state.alive) continue;
      if (p === killer) { recipients.push(p); continue; }
      const dx = p.state.position.x - monster.state.position.x;
      const dy = p.state.position.y - monster.state.position.y;
      if (dx * dx + dy * dy <= XP_SHARE_RADIUS_SQ) recipients.push(p);
    }
    if (recipients.length === 0 && killer) recipients.push(killer);

    for (const p of recipients) {
      const scaledXp = Math.max(1, Math.floor(stats.xp * xpScale * eliteXpMult * p.getXpMultiplier()));
      const leveled = p.addXp(scaledXp);
      // Score still tracks the killer, so the run summary's MVP stays meaningful.
      if (p === killer) p.state.score += scaledXp;

      if (leveled) {
        this.io.to(this.roomCode).emit('game:level_up', {
          playerId: p.state.id,
          level: p.state.level,
        });
        const availableTalents = p.getAvailableTalents();
        if (availableTalents.length > 0) {
          this.io.to(this.roomCode).emit('game:talent_choice', {
            playerId: p.state.id,
            talents: availableTalents,
          });
        }
      }
    }

    // Drop loot — elite'ler 1-2 loot droplar, normal canavarlar 1
    const dropCount = monster.state.isElite ? 1 + Math.floor(Math.random() * 2) : 1;
    for (let i = 0; i < dropCount; i++) {
      this.dropLoot(monster.state.position);
    }
  }

  private dropLoot(position: Vec2): void {
    const lootTypes: LootType[] = ['health_potion', 'mana_potion', 'damage_boost', 'speed_boost', 'gold'];
    // Solo mode: slight boost; multiplayer: small scale up to compensate split
    const dropMultiplier = this.isSolo
      ? 1.15
      : 1 + (this.playerCount - 1) * 0.15; // 2p=1.15, 3p=1.3, 4p=1.45

    for (const lootType of lootTypes) {
      const lootInfo = LOOT_TABLE[lootType];
      if (Math.random() < lootInfo.chance * dropMultiplier) {
        const lootItem: LootState = {
          id: generateLootId(),
          type: lootType,
          position: {
            x: position.x + (Math.random() - 0.5) * 1.5,
            y: position.y + (Math.random() - 0.5) * 1.5,
          },
          value: lootType === 'gold'
            ? goldValueForFloor(this.currentFloor)
            : (lootType === 'health_potion' || lootType === 'mana_potion') && this.hasModifier('reduced_healing')
              ? Math.floor(lootInfo.value * 0.5)
              : lootInfo.value,
        };
        this.loot.set(lootItem.id, lootItem);
      }
    }
  }

  private checkRoomClearing(): void {
    for (const room of this.rooms) {
      if (room.cleared) continue;

      const allDead = room.monsterIds.every((mId) => {
        const m = this.monsters.get(mId);
        return !m || !m.state.alive;
      });

      if (allDead && room.monsterIds.length > 0) {
        // Reinforcement wave — the encounter is not over until every wave is spent.
        // Previously every monster on the floor existed from generation and simply
        // stood still, so a room was one flat blob with no pacing.
        if (room.wavesRemaining > 0 && !room.isBossRoom) {
          room.wavesRemaining -= 1;
          this.spawnWave(room);
          continue;
        }

        room.cleared = true;
        this.unlockRoom(room);
        this.grantRoomClearReward(room);
        this.io.to(this.roomCode).emit('game:room_cleared', { roomId: room.id });

        // Check if boss room cleared
        if (room.isBossRoom) {
          if (this.currentFloor >= this.maxFloors) {
            // Final floor boss defeated — victory!
            this.setPhase('victory');
            this.io.to(this.roomCode).emit('game:victory');
            this.stopGameLoop();
            return;
          } else {
            // Mid-boss defeated — auto-advance to next floor
            this.io.to(this.roomCode).emit('game:stairs_used');
            this.advanceToNextFloor();
            return;
          }
        }
      }
    }

    // Kat ilerlemesi artık merdiven etkileşimiyle tetikleniyor (gameTick içinde)
  }

  private advanceToNextFloor(): void {
    if (this.floorAdvancedThisTick) return;
    this.floorAdvancedThisTick = true;

    this.currentFloor += 1;

    // Notify clients about floor completion
    this.io.to(this.roomCode).emit('game:floor_complete', { floor: this.currentFloor - 1 });

    // Heal players between floors — recovery scales with difficulty (fewer players = more recovery)
    const recoveryByPlayers: Record<number, number> = { 1: 0.25, 2: 0.2, 3: 0.15, 4: 0.1 };
    const clampedPlayers = Math.max(1, Math.min(4, this.playerCount));
    const recoveryRate = recoveryByPlayers[clampedPlayers] ?? 0.2;
    for (const player of this.players.values()) {
      if (player.state.alive) {
        player.state.hp = Math.min(player.state.maxHp, player.state.hp + Math.floor(player.state.maxHp * recoveryRate));
        player.state.mana = Math.min(player.state.maxMana, player.state.mana + Math.floor(player.state.maxMana * recoveryRate));
      }
    }

    // Roll the next floor's modifiers BEFORE opening the shop. They used to be
    // rolled after it closed, so players were shopping blind against a curse they
    // could not yet see.
    this.rollFloorModifiers();

    // Dükkan fazı aç (final boss katı hariç)
    if (this.currentFloor <= this.maxFloors) {
      this.startShoppingPhase();
    }
  }

  /** Pick the curses for the current floor and announce them. */
  private rollFloorModifiers(): void {
    this.currentFloorModifiers = [];
    if (this.currentFloor >= 4) {
      const allModIds = Object.keys(FLOOR_MODIFIERS) as Array<keyof typeof FLOOR_MODIFIERS>;
      // Fisher-Yates shuffle
      for (let i = allModIds.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = allModIds[i]; allModIds[i] = allModIds[j]; allModIds[j] = tmp;
      }
      const count = this.currentFloor >= 7 ? 2 : 1;
      for (let i = 0; i < count && i < allModIds.length; i++) {
        this.currentFloorModifiers.push(FLOOR_MODIFIERS[allModIds[i]]);
      }
      this.io.to(this.roomCode).emit('game:floor_modifier', { modifiers: this.currentFloorModifiers });
    }
  }

  private generateNextFloor(): void {
    // Generate new floor
    this.generateFloor(this.currentFloor);
    this.setPhase('playing');

    // Broadcast updated state
    this.broadcastState();
  }

  private checkGameEnd(): void {
    if (this.isSolo) {
      // Solo defeat: player has died 3 times total
      const soloPlayer = this.players.values().next().value ?? null;
      if (soloPlayer && soloPlayer.getSoloDeathsRemaining() <= 0 && !soloPlayer.state.alive) {
        this.setPhase('defeat');
        this.io.to(this.roomCode).emit('game:defeat');
        this.stopGameLoop();
        return;
      }
    } else {
      // Co-op defeat: all players dead simultaneously
      let anyAlive = false;
      for (const p of this.players.values()) {
        if (p.state.alive) { anyAlive = true; break; }
      }
      if (!anyAlive && this.players.size > 0) {
        this.setPhase('defeat');
        this.io.to(this.roomCode).emit('game:defeat');
        this.stopGameLoop();
        return;
      }
    }

    // Check if players entered boss room
    if (this.phase === 'playing') {
      const bossRoom = this.rooms.find((r) => r.isBossRoom);
      if (bossRoom) {
        for (const player of this.players.values()) {
          if (!player.state.alive) continue;
          const roomId = this.getRoomAtPosition(player.state.position);
          if (roomId === bossRoom.id) {
            this.setPhase('boss');
            break;
          }
        }
      }
    }
  }

  /** Build spatial lookup grid — called once per floor generation */
  private buildTileRoomGrid(width: number, height: number): void {
    this.tileRoomGrid = new Array(height);
    for (let y = 0; y < height; y++) {
      this.tileRoomGrid[y] = new Int16Array(width).fill(-1);
    }
    for (const room of this.rooms) {
      for (let ry = room.y; ry < room.y + room.height && ry < height; ry++) {
        for (let rx = room.x; rx < room.x + room.width && rx < width; rx++) {
          this.tileRoomGrid[ry][rx] = room.id;
        }
      }
    }
  }

  /** O(1) room lookup via pre-built grid */
  /**
   * Lava burns, water slows.
   *
   * Damage is applied on an interval rather than every tick so a pool is a cost
   * you can choose to pay — crossing two tiles of lava should hurt, not kill.
   * It routes through takeDamage so dodge i-frames and the healer's ultimate
   * immunity are respected, exactly like any other damage source.
   */
  private applyHazardTile(player: Player): void {
    const tx = Math.floor(player.state.position.x);
    const ty = Math.floor(player.state.position.y);
    const tile = this.tiles[ty]?.[tx];
    if (tile === 'water') {
      // Refreshed every tick while standing in it; expires shortly after leaving.
      player.applySlow(WATER_SLOW_MULT, WATER_SLOW_TICKS);
      return;
    }
    if (tile !== 'lava') return;

    const id = player.state.id;
    const next = this.lavaTickAt.get(id) ?? 0;
    if (this.tick < next) return;
    this.lavaTickAt.set(id, this.tick + LAVA_DAMAGE_INTERVAL);

    const result = player.takeDamage(LAVA_DAMAGE + Math.floor(this.currentFloor * 0.6));
    if (!result.dodged && result.effectiveDamage > 0) {
      this.queueDamage(id, result.effectiveDamage, 'lava', { shake: 0.3, damageType: 'fire' });
    }
    if (!player.state.alive) this.handlePlayerDeath(player);
  }

  /** Closest living player within `radius` tiles, or null. */
  private nearestPlayerId(pos: Vec2, radius: number): string | null {
    let best: string | null = null;
    let bestDist = radius * radius;
    for (const p of this.players.values()) {
      if (!p.state.alive) continue;
      const dx = p.state.position.x - pos.x;
      const dy = p.state.position.y - pos.y;
      const d = dx * dx + dy * dy;
      if (d <= bestDist) { bestDist = d; best = p.state.id; }
    }
    return best;
  }

  private getRoomAtPosition(pos: Vec2): number | null {
    const tx = Math.floor(pos.x);
    const ty = Math.floor(pos.y);
    if (ty < 0 || ty >= this.tileRoomGrid.length) return null;
    const row = this.tileRoomGrid[ty];
    if (!row || tx < 0 || tx >= row.length) return null;
    const rid = row[tx];
    return rid === -1 ? null : rid;
  }

  /** Queue damage event for batch emit at end of tick */
  private queueDamage(
    targetId: string,
    damage: number,
    sourceId: string,
    meta?: { isCrit?: boolean; isHeal?: boolean; damageType?: DamageType; kx?: number; ky?: number; shake?: number },
  ): void {
    this._damageBatch.push({
      targetId,
      damage,
      sourceId,
      ...(meta ?? {}),
    });
  }

  /** Flush accumulated damage events as a single batch emit */
  private flushDamageBatch(): void {
    if (this._damageBatch.length === 0) return;
    this.io.to(this.roomCode).emit('game:damage_batch', this._damageBatch);
    this._damageBatch.length = 0;
  }

  /** Compute per-tick co-op aura buffs for all alive players */
  private computeCoOpAuras(): void {
    // Only worth computing in multiplayer
    if (this.players.size < 2) {
      for (const [, p] of this.players) {
        p.auraBuffs.defense = 0;
        p.auraBuffs.critChance = 0;
        p.auraBuffs.hpRegenPerTick = 0;
        p.auraBuffs.eleDmgMult = 0;
        p.auraBuffs.speedMult = 0;
        p.auraBuffs.manaRegenPerTick = 0;
      }
      return;
    }
    // Reset all first
    const alive: Player[] = [];
    for (const [, p] of this.players) {
      p.auraBuffs.defense = 0;
      p.auraBuffs.critChance = 0;
      p.auraBuffs.hpRegenPerTick = 0;
      p.auraBuffs.eleDmgMult = 0;
      p.auraBuffs.speedMult = 0;
      p.auraBuffs.manaRegenPerTick = 0;
      if (p.state.alive) alive.push(p);
    }
    // O(n²) — tiny n, fine
    for (const provider of alive) {
      const radius = provider.getAuraRadius();
      const radSq = radius * radius;
      for (const target of alive) {
        if (target === provider) continue;
        const dx = target.state.position.x - provider.state.position.x;
        const dy = target.state.position.y - provider.state.position.y;
        if (dx * dx + dy * dy > radSq) continue;
        // Apply based on provider class (cumulative across providers)
        switch (provider.state.class) {
          case 'warrior':
            target.auraBuffs.defense = Math.max(target.auraBuffs.defense, 0.1);
            break;
          case 'mage':
            target.auraBuffs.eleDmgMult = Math.max(target.auraBuffs.eleDmgMult, 0.15);
            break;
          case 'archer':
            target.auraBuffs.critChance = Math.max(target.auraBuffs.critChance, 0.1);
            break;
          case 'healer':
            // 5 HP/s → 0.25 per tick at 20 TPS
            target.auraBuffs.hpRegenPerTick = Math.max(target.auraBuffs.hpRegenPerTick, 0.25);
            break;
          case 'rogue':
            // Gölge temposu — +8% hareket hızı
            target.auraBuffs.speedMult = Math.max(target.auraBuffs.speedMult ?? 0, 0.08);
            break;
          case 'alchemist':
            // İksir buharı — +0.6 mana/sn
            target.auraBuffs.manaRegenPerTick = Math.max(target.auraBuffs.manaRegenPerTick ?? 0, 0.03);
            break;
        }
      }
    }
  }

  private setPhase(phase: GamePhase): void {
    this.phase = phase;
    this.io.to(this.roomCode).emit('game:phase_change', { phase });
  }

  private getPlayersRecord(): Record<string, PlayerState> {
    const record: Record<string, PlayerState> = {};
    for (const [id, player] of this.players) {
      record[id] = player.getState();
    }
    return record;
  }

  private getMonstersRecord(): Record<string, import('../shared/types').MonsterState> {
    const record: Record<string, import('../shared/types').MonsterState> = {};
    for (const [id, monster] of this.monsters) {
      if (monster.state.alive) {
        record[id] = monster.getState();
      }
    }
    return record;
  }

  private getProjectilesRecord(): Record<string, import('../shared/types').ProjectileState> {
    const record: Record<string, import('../shared/types').ProjectileState> = {};
    for (const [id, projectile] of this.projectiles) {
      record[id] = projectile.getState();
    }
    return record;
  }

  private getLootRecord(): Record<string, LootState> {
    const record: Record<string, LootState> = {};
    for (const [id, lootItem] of this.loot) {
      record[id] = lootItem;
    }
    return record;
  }

  // Cached dungeon object — only rebuilt on floor change (tiles are large & static)
  private _cachedDungeon: GameState['dungeon'] | null = null;
  private _cachedDungeonFloor = -1;

  private broadcastState(): void {
    // Calculate solo deaths remaining
    let soloDeathsRemaining = 0;
    if (this.isSolo) {
      // Avoid Array.from() — just get first value from iterator
      const first = this.players.values().next();
      if (!first.done) {
        soloDeathsRemaining = first.value.getSoloDeathsRemaining();
      }
    }

    // Cache dungeon dimensions — tiles are large & only change on floor transitions
    // Note: rooms are mutable (cleared flag changes) so we always reference this.rooms
    if (this._cachedDungeonFloor !== this.currentFloor || !this._cachedDungeon) {
      this._cachedDungeon = {
        tiles: this.tiles,
        rooms: this.rooms,
        width: this.tiles[0]?.length ?? 0,
        height: this.tiles.length,
        currentFloor: this.currentFloor,
      };
      this._cachedDungeonFloor = this.currentFloor;
    }

    const state: GameState = {
      roomCode: this.roomCode,
      phase: this.phase,
      tick: this.tick,
      players: this.getPlayersRecord(),
      monsters: this.getMonstersRecord(),
      projectiles: this.getProjectilesRecord(),
      loot: this.getLootRecord(),
      zones: this.skills.getZonesRecord(),
      dungeon: this._cachedDungeon,
      currentRoomId: this.currentRoomId,
      isSolo: this.isSolo,
      soloDeathsRemaining,
      currentFloorModifiers: this.currentFloorModifiers,
    };

    this.io.to(this.roomCode).emit('game:state', state);
  }

  handleChat(socketId: string, text: string): void {
    const player = this.players.get(socketId);
    if (!player) return;

    const sanitized = text.slice(0, MAX_CHAT_LENGTH).trim();
    if (sanitized.length === 0) return;

    this.io.to(this.roomCode).emit('chat:message', {
      playerId: socketId,
      name: player.state.name,
      text: sanitized,
    });
  }

  destroy(): void {
    this.stopGameLoop();
    for (const [, dc] of this.disconnectedPlayers) {
      clearTimeout(dc.timeout);
    }
    this.disconnectedPlayers.clear();
  }
}
