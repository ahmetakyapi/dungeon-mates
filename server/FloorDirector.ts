// ==========================================
// Dungeon Mates — FloorDirector
//
// Kat keşfi ve tempo (shared/floors.ts): gizli kasalar, Kayıp Sayfalar, perde
// odaları (lahit / kristal / kor bacası), Köz Anıları [memory], Gezgin Ruh, kat hedefi, kat arası yol
// oylaması, yol rüzgârı, Yalnız Kurt; ayrıca Kodeks'in sefer sayaçları.
//
// GameRoom'a kancalar: reset, onRunStart, onFloorGenerated, update,
// tryInteract, onMonsterKilled, onFloorComplete, onShopOpen, pickPath,
// setStartBoon, mult, state, partyFacts. Durum `GameState.floor`da, duyuru
// `game:floor_note` ile.
//
// Zarlar kendi üreteciyle: harita biçimli kararlar (kasa, perde odası, sayfa
// yeri) Günlük / Haftalık Sefer'de tohumdan; sefer içi zarlar (lahit, ruh)
// odaya özgü akıştan. Math.random'a dokunulmaz, başka sistemlerin dizisi kaymaz.
// ==========================================

import type { Monster } from './entities/Monster';
import type { Player } from './entities/Player';
import type { Projectile } from './entities/Projectile';
import {
  type DungeonRoom, type GameModeId, type LootType, type MonsterType, type TileType, type Vec2, type DamageType,
  type FloorPathId, type FloorPropState, type FloorHazardState, type FloorState, type FloorNotePayload,
  type PathOfferPayload, type FloorObjectiveState, type FloorObjectiveKind, type FloorRunFacts, type SetPieceKind,
  type BuildOfferSource,
  FLOOR_PATHS, FLOOR_PATH_ORDER, SET_PIECES, SET_PIECE_BY_ACT, SECRET_TUNING, LORE_TUNING, SET_PIECE_TUNING,
  WISP_ROAM, OBJECTIVE_TUNING, TRAVEL_HASTE, LONE_WOLF, STEADY_FLOOR_HEAL_MULT, FLOOR_OBJECTIVES,
  pathsAllowed, resolvePathVote, isFloorPathId, emptyFloorFacts, lorePagesForFloor, actForFloor, LORE_PAGES,
  FLOOR_LORE, FLOOR_MEMORIES, MEMORY_TUNING, memoryLineTicks, WHISPER_ROOMS, MONSTER_POOL_BY_FLOOR, composePack, themeFloorOf, isBossMonster, decodeRelics, createRng, hashSeed,
  TILE_INTERACT_RADIUS, footNearTile, footTileX, footTileY,
} from '../shared/types';
import { placeVaults, type SecretVault } from './dungeon/SecretRooms';

export type FloorHost = {
  monsters: Map<string, Monster>;
  players: Map<string, Player>;
  projectiles: Map<string, Projectile>;
  getMode(): GameModeId;
  getTick(): number;
  getFloor(): number;
  isSolo(): boolean;
  hostId(): string;
  getRooms(): DungeonRoom[];
  getTiles(): TileType[][];
  /** Tohumlu modlarda tohum anahtarı, yoksa ''. */
  seedKey(): string;
  roomKey(): string;
  roomAt(pos: Vec2): DungeonRoom | undefined;
  safePoint(room: DungeonRoom, pos: Vec2): Vec2;
  spawnMonster(type: MonsterType, pos: Vec2, room: DungeonRoom): Monster;
  spawnLoot(type: LootType, pos: Vec2, value: number): void;
  dropTreasure(pos: Vec2, goldMult: number, withBoost: boolean): void;
  dropWeapon(pos: Vec2): boolean;
  /** Kat altın değeri (zorluk dahil). */
  goldValue(): number;
  giveXp(player: Player, amount: number): void;
  hurtPlayer(player: Player, rawDamage: number, sourceId: string, opts: { fromX: number; fromY: number; damageType: DamageType }): boolean;
  offerRelics(player: Player, source: BuildOfferSource): void;
  emit(note: FloorNotePayload): void;
  emitPathOffer(offer: PathOfferPayload): void;
};

/** Keşif katmanı (kasa, sayfa, perde odası, ruh, hedef) hangi modlarda. */
export function discoveryAllowed(mode: GameModeId): boolean {
  return mode === 'story' || mode === 'cursed' || mode === 'endless' || mode === 'daily' || mode === 'weekly';
}

type PropRun = FloorPropState & {
  /** Çatlak: kasası. */
  vault?: SecretVault;
  /** Kayıp sayfa: kimliği. */
  pageId?: string;
  /** Ruh: kalan atlayış ve sıradaki atlayış tick'i. */
  hopsLeft?: number;
  nextHop?: number;
  /** "Rüzgâr sesi" ipucu bu çatlak için verildi mi. */
  hinted?: boolean;
  /** Köz Anısı: süren satırın kalan tick'i. */
  lineLeft?: number;
};

type HazardRun = FloorHazardState & { damage: number };

export class FloorDirector {
  private readonly host: FloorHost;
  private runNo = 0;
  private live: () => number = createRng(1);
  private props: PropRun[] = [];
  private hazards: HazardRun[] = [];
  private propSeq = 0;
  private hazardSeq = 0;
  private path: FloorPathId | undefined;
  private votes: Record<string, FloorPathId> = {};
  private offerOpen = false;
  private setPiece: { roomId: number; kind: SetPieceKind; done: boolean; entered: boolean; nextPulse: number; ventTurn: number; loreGiven: boolean } | null = null;
  private objective: FloorObjectiveState | null = null;
  private objectiveAnnounceTick = -1;
  private floorDowns = 0;
  private stairsAnnounced = false;
  private wispAt = -1;
  private readonly prevAlive = new Map<string, boolean>();
  private readonly lastAttack = new Map<string, number>();
  private readonly lastCombat = new Map<string, number>();
  private readonly projectilesSeen = new Set<string>();
  private tagged = new WeakSet<Monster>();
  private readonly startBoon = new Set<string>();
  // --- sefer sayaçları ---
  private facts: FloorRunFacts = emptyFloorFacts();
  private readonly seen = new Set<MonsterType>();
  private readonly relicsSeen = new Set<string>();
  private readonly weaponsSeen = new Set<string>();
  private readonly pagesThisRun = new Set<string>();
  private readonly _stateProps: FloorPropState[] = [];
  private readonly _stateHazards: FloorHazardState[] = [];

  /** DM_PATH=<yol>: geliştirme yardımcısı, oylama yoksa her katın yolu (üretimde yok sayılır). */
  private readonly devPath: FloorPathId | undefined;

  /** DM_MEMORY=1: katın Köz Anısı başlangıç odasında, birkaç adım yukarıda (üretimde yok sayılır). */
  private readonly devMemory: boolean;

  constructor(host: FloorHost) {
    this.host = host;
    const dp = process.env.DM_PATH;
    this.devPath = process.env.NODE_ENV !== 'production' && isFloorPathId(dp) ? dp : undefined;
    this.devMemory = process.env.NODE_ENV !== 'production' && process.env.DM_MEMORY === '1';
  }

  // ---------- Sefer ----------

  reset(): void {
    this.runNo += 1;
    this.live = createRng(hashSeed(`floors:${this.host.seedKey() || this.host.roomKey()}:${this.runNo}`));
    this.facts = emptyFloorFacts();
    this.seen.clear();
    this.relicsSeen.clear();
    this.weaponsSeen.clear();
    this.pagesThisRun.clear();
    this.path = undefined;
    this.votes = {};
    this.offerOpen = false;
    this.prevAlive.clear();
    this.lastAttack.clear();
    this.lastCombat.clear();
    this.clearFloor();
  }

  private clearFloor(): void {
    this.whisperRooms.clear();
    this.whisperSaid = 0;
    this.props = [];
    this.hazards = [];
    this.setPiece = null;
    this.objective = null;
    this.objectiveAnnounceTick = -1;
    this.floorDowns = 0;
    this.stairsAnnounced = false;
    this.wispAt = -1;
    this.projectilesSeen.clear();
    this.tagged = new WeakSet();
  }

  /** Başlangıç Lütfu: istemci rütbesi yetiyorsa class_select'te bildirir. */
  setStartBoon(playerId: string, on: boolean): void {
    if (on) this.startBoon.add(playerId); else this.startBoon.delete(playerId);
  }

  /** Sefer başladı, ilk kat üretildi. */
  onRunStart(): void {
    for (const p of this.host.players.values()) {
      if (p.state.isBot || !this.startBoon.has(p.state.id)) continue;
      this.host.offerRelics(p, 'altar');
    }
    this.startBoon.clear();
    if (this.loneWolf()) this.host.emit({ kind: 'lone_wolf' });
  }

  /** Botsuz tek kişilik sefer. */
  loneWolf(): boolean {
    return this.host.isSolo() && this.host.players.size === 1;
  }

  private rngFor(floor: number, what: string): () => number {
    const key = this.host.seedKey();
    return createRng(hashSeed(key ? `${key}:floors:${what}:${floor}` : `free:${this.host.roomKey()}:${this.runNo}:${what}:${floor}:${this.live()}`));
  }

  // ---------- Yol seçimi ----------

  /** Kat arası dükkân açıldı: bir sonraki katın yolu oylanır. */
  onShopOpen(): void {
    this.votes = {};
    this.offerOpen = pathsAllowed(this.host.getMode());
    if (this.offerOpen) this.emitOffer();
  }

  pickPath(playerId: string, path: unknown): boolean {
    if (!this.offerOpen || !isFloorPathId(path)) return false;
    const p = this.host.players.get(playerId);
    if (!p || p.state.isBot) return false;
    this.votes[playerId] = path;
    this.emitOffer();
    return true;
  }

  private emitOffer(): void {
    this.host.emitPathOffer({ floor: this.host.getFloor(), options: FLOOR_PATH_ORDER.slice(), votes: { ...this.votes } });
  }

  /** Şu anki katın yolu. */
  currentPath(): FloorPathId | undefined {
    return this.path;
  }

  // ---------- Kat başı ----------

  onFloorGenerated(floor: number, blockedObjectives: readonly FloorObjectiveKind[] = []): void {
    this.clearFloor();
    // Yol: dükkân oylaması kapanır. Oy yoksa yol yok (kat olduğu gibi).
    if (this.offerOpen && Object.keys(this.votes).length > 0) {
      this.path = resolvePathVote(this.votes, this.host.hostId());
    } else {
      this.path = this.devPath;
    }
    this.offerOpen = false;
    this.votes = {};
    if (this.path && this.path !== 'steady') this.host.emit({ kind: 'path', path: this.path });
    for (const p of this.host.players.values()) this.prevAlive.set(p.state.id, p.state.alive);

    const mode = this.host.getMode();
    if (!discoveryAllowed(mode)) return;
    const def = this.path ? FLOOR_PATHS[this.path] : null;
    const tiles = this.host.getTiles();
    const rooms = this.host.getRooms();

    // Gizli kasalar.
    const secretRng = this.rngFor(floor, 'secret');
    let vaults = 0;
    if (floor >= SECRET_TUNING.minFloor && secretRng() < SECRET_TUNING.chance) vaults = 1;
    if (def) vaults = Math.max(vaults, def.minSecrets);
    if (vaults > 0) {
      for (const v of placeVaults(tiles, rooms, vaults, secretRng)) {
        this.addProp('crack', v.crackX + 0.5, v.crackY + 0.5, {
          vault: v, hp: SECRET_TUNING.hits, maxHp: SECRET_TUNING.hits, dir: v.dir,
        });
      }
    }

    // Perde odası.
    const spRng = this.rngFor(floor, 'setpiece');
    if ((def?.guaranteedSetPiece || (floor >= SET_PIECE_TUNING.minFloor && spRng() < SET_PIECE_TUNING.chance))) {
      this.placeSetPiece(floor, spRng);
    }

    // Yerde bir sayfa.
    const loreRng = this.rngFor(floor, 'lore');
    if (loreRng() < LORE_TUNING.floorChance) {
      const room = this.pickRoom(loreRng, (r) => r.category === 'normal' || r.category === 'treasure' || r.category === 'trap');
      const page = this.nextPage(floor);
      if (room && page) {
        const pos = this.host.safePoint(room, {
          x: room.x + 1.5 + Math.floor(loreRng() * Math.max(1, room.width - 2)),
          y: room.y + 1.5 + Math.floor(loreRng() * Math.max(1, room.height - 2)),
        });
        this.addProp('lore', pos.x, pos.y, { pageId: page });
      }
    }

    // Gezgin Ruh.
    if (def?.guaranteedWisp || loreRng() < WISP_ROAM.chance) this.wispAt = this.host.getTick() + WISP_ROAM.delayTicks;

    // Köz Anısı.
    if (FLOOR_MEMORIES[floor]) this.placeMemory(this.rngFor(floor, 'memory'));

    // Kat hedefi.
    if (floor >= OBJECTIVE_TUNING.minFloor) this.rollObjective(loreRng, blockedObjectives);
  }

  /** [memory] Katın közü: yol üstündeki sıradan bir odada, ortanın biraz üstünde (kişiler iki yanında belirir). */
  private placeMemory(rng: () => number): void {
    const room = (this.devMemory ? this.host.getRooms().find((r) => r.isStartRoom) : undefined)
      ?? this.pickRoom(rng, (r) => r.category === 'normal' && r.width >= 7)
      ?? this.pickRoom(rng, (r) => r.category === 'normal' || r.category === 'treasure' || r.category === 'trap');
    if (!room) return;
    const pos = this.host.safePoint(room, { x: room.centerX + 0.5, y: room.centerY - (this.devMemory ? 3 : 0.5) });
    this.addProp('memory', pos.x, pos.y, {});
  }

  private placeSetPiece(floor: number, rng: () => number): void {
    const kind = SET_PIECE_BY_ACT[actForFloor(floor).id];
    const def = SET_PIECES[kind];
    const room = this.pickRoom(rng, (r) => r.category === 'normal' && r.width * r.height >= SET_PIECE_TUNING.minArea && r.width >= 7 && r.height >= 6);
    if (!room) return;
    this.setPiece = { roomId: room.id, kind, done: false, entered: false, nextPulse: 0, ventTurn: 0, loreGiven: false };
    const cx = room.centerX + 0.5;
    const cy = room.centerY + 0.5;
    const spots: Vec2[] = [];
    if (kind === 'crypt') {
      // Üst duvar boyunca sıralı lahitler.
      const step = (room.width - 3) / (def.count - 1);
      for (let i = 0; i < def.count; i++) spots.push({ x: room.x + 1.5 + i * step, y: room.y + 1.5 });
    } else if (kind === 'crystal') {
      spots.push({ x: room.x + 2.5, y: room.y + 2.5 }, { x: room.x + room.width - 2.5, y: room.y + 2.5 },
        { x: room.x + 2.5, y: room.y + room.height - 2.5 }, { x: room.x + room.width - 2.5, y: room.y + room.height - 2.5 });
    } else {
      for (let i = 0; i < def.count; i++) {
        const a = -Math.PI / 2 + (i / def.count) * Math.PI * 2;
        spots.push({ x: cx + Math.cos(a) * Math.min(3, room.width / 2 - 2), y: cy + Math.sin(a) * Math.min(2.5, room.height / 2 - 2) });
      }
    }
    for (const s of spots.slice(0, def.count)) {
      const p = this.host.safePoint(room, s);
      this.addProp(def.prop, p.x, p.y, def.hits > 0 ? { hp: def.hits, maxHp: def.hits } : {});
    }
  }

  private rollObjective(rng: () => number, blocked: readonly FloorObjectiveKind[] = []): void {
    const kinds: FloorObjectiveKind[] = ['swift', 'unbroken'];
    if (this.props.some((p) => p.kind === 'crack')) kinds.push('seeker', 'seeker');
    if (this.setPiece) kinds.push('setpiece', 'setpiece');
    // Same draw as before (seeded modes stay seeded); a kind that means the same
    // as the Takım Hedefi (GOAL_OVERLAP) slides to the next allowed one.
    const start = Math.floor(rng() * kinds.length);
    let kind = kinds[start];
    for (let i = 0; i < kinds.length && blocked.includes(kind); i++) kind = kinds[(start + i + 1) % kinds.length];
    if (blocked.includes(kind)) return;
    const obj: FloorObjectiveState = { kind, status: 'active' };
    if (kind === 'swift') {
      let combat = 0;
      for (const r of this.host.getRooms()) if (this.isCombatRoom(r)) combat++;
      const sec = OBJECTIVE_TUNING.swiftBaseSec + OBJECTIVE_TUNING.swiftSecPerRoom * combat;
      obj.seconds = sec;
      obj.deadlineTick = this.host.getTick() + sec * 20;
    }
    this.objective = obj;
    this.objectiveAnnounceTick = this.host.getTick() + 60;
  }

  private isCombatRoom(r: DungeonRoom): boolean {
    return !r.isStartRoom && !r.isBossRoom && (r.category === 'normal' || r.category === 'trap' || r.category === 'champion' || r.category === 'treasure');
  }

  private pickRoom(rng: () => number, ok: (r: DungeonRoom) => boolean): DungeonRoom | null {
    const list = this.host.getRooms().filter((r) => !r.isStartRoom && !r.isBossRoom && ok(r)
      && (!this.setPiece || this.setPiece.roomId !== r.id));
    if (list.length === 0) return null;
    return list[Math.floor(rng() * list.length)];
  }

  /** Bu perdenin, bu seferde henüz çıkmamış bir sayfası (yoksa başka perdeden). */
  private nextPage(floor: number): string | null {
    const act = lorePagesForFloor(floor).filter((p) => !this.pagesThisRun.has(p.id) && !this.props.some((x) => x.pageId === p.id));
    const pool = act.length > 0 ? act : LORE_PAGES.filter((p) => !this.pagesThisRun.has(p.id) && !this.props.some((x) => x.pageId === p.id));
    if (pool.length === 0) return null;
    return pool[Math.floor(this.live() * pool.length)].id;
  }

  private addProp(kind: PropRun['kind'], x: number, y: number, extra: Partial<PropRun>): PropRun {
    this.propSeq += 1;
    const prop: PropRun = { id: this.propSeq, kind, x, y, status: 'idle', ...extra };
    this.props.push(prop);
    return prop;
  }

  // ---------- Her tick ----------

  update(): void {
    const tick = this.host.getTick();
    this.trackParty(tick);
    if (tick % 10 === 0) this.tickWhispers();
    this.applyPath();
    this.travelHaste(tick);
    if (this.props.length === 0 && this.hazards.length === 0 && !this.objective && this.wispAt < 0 && !this.setPiece) {
      this.checkStairs();
      return;
    }
    if (this.objectiveAnnounceTick >= 0 && tick >= this.objectiveAnnounceTick && this.objective) {
      this.objectiveAnnounceTick = -1;
      this.host.emit({ kind: 'objective', text: this.objectiveText() });
    }
    this.strikeProps(tick);
    this.pickups();
    this.tickSetPiece(tick);
    this.tickHazards(tick);
    this.tickWisp(tick);
    this.tickMemory();
    this.tickObjective(tick);
    this.checkStairs();
  }

  private objectiveText(): string {
    const o = this.objective;
    if (!o) return '';
    return `${FLOOR_OBJECTIVES[o.kind].name}: ${FLOOR_OBJECTIVES[o.kind].text(o.seconds ?? 0)}`;
  }

  /** Düşüşler, görülen canavarlar, tılsım ve silah örnekleri. */
  // ---------- Kat fısıltıları ----------

  private readonly whisperRooms = new Set<number>();
  private whisperSaid = 0;

  /** İnsanların girdiği odaları sayar; eşikte katın sıradaki çevre satırını duyurur (metin istemcide). */
  private tickWhispers(): void {
    if (this.whisperSaid >= WHISPER_ROOMS.length) return;
    const floor = this.host.getFloor();
    const lines = FLOOR_LORE[floor]?.whispers;
    if (!lines) return;
    for (const p of this.host.players.values()) {
      if (p.state.isBot || !p.state.alive) continue;
      const r = this.host.roomAt(p.state.position);
      if (r) this.whisperRooms.add(r.id);
    }
    if (this.whisperRooms.size >= WHISPER_ROOMS[this.whisperSaid]) {
      this.host.emit({ kind: 'whisper', floor, line: this.whisperSaid });
      this.whisperSaid += 1;
    }
  }

  private trackParty(tick: number): void {
    for (const p of this.host.players.values()) {
      const was = this.prevAlive.get(p.state.id);
      if (was && !p.state.alive) this.floorDowns += 1;
      this.prevAlive.set(p.state.id, p.state.alive);
    }
    if (tick % 10 !== 0) return;
    for (const m of this.host.monsters.values()) {
      if (!m.state.alive || this.seen.has(m.state.type)) continue;
      if (m.state.targetPlayerId || m.state.hp < m.state.maxHp) this.seen.add(m.state.type);
    }
    if (tick % 40 !== 0) return;
    for (const p of this.host.players.values()) {
      if (p.state.weapon) this.weaponsSeen.add(p.state.weapon);
      if (p.state.relics) for (const r of decodeRelics(p.state.relics)) this.relicsSeen.add(r.id);
    }
  }

  /** Kanlı Geçit: yeni canavarlar dayanıklı ve sert (kat olayı gibi etiketle). */
  private applyPath(): void {
    if (!this.path) return;
    const def = FLOOR_PATHS[this.path];
    if (def.monsterHp === 1 && def.monsterDamage === 1) return;
    for (const m of this.host.monsters.values()) {
      if (this.tagged.has(m)) continue;
      this.tagged.add(m);
      if (!m.state.alive) continue;
      m.scaleModifierHp(def.monsterHp); // a boss's share is capped (BOSS_MODIFIER_HP_CAP)
      m.scaledAttack = Math.max(1, Math.round(m.scaledAttack * def.monsterDamage));
    }
  }

  /** Yol rüzgârı: temiz yerde, yakında uyanık canavar yokken yürüyüş hızlanır. */
  private travelHaste(tick: number): void {
    if (tick % 6 !== 0) return;
    const mode = this.host.getMode();
    if (mode === 'horde' || mode === 'bossrush') return;
    const r2 = TRAVEL_HASTE.calmRadius * TRAVEL_HASTE.calmRadius;
    const mult = this.loneWolf() ? TRAVEL_HASTE.loneWolfMult : TRAVEL_HASTE.mult;
    for (const p of this.host.players.values()) {
      if (!p.state.alive) continue;
      const pos = p.state.position;
      const room = this.host.roomAt(pos);
      let calm = !room || room.cleared || room.isStartRoom;
      if (calm) {
        for (const m of this.host.monsters.values()) {
          if (!m.state.alive || !m.state.targetPlayerId) continue;
          const dx = m.state.position.x - pos.x;
          const dy = m.state.position.y - pos.y;
          if (dx * dx + dy * dy < r2) { calm = false; break; }
        }
      }
      if (calm && this.hazards.length > 0 && this.setPiece && room && room.id === this.setPiece.roomId) calm = false;
      if (!calm) { this.lastCombat.set(p.state.id, tick); continue; }
      const last = this.lastCombat.get(p.state.id) ?? -9999;
      if (tick - last >= TRAVEL_HASTE.settleTicks) p.applyHaste(mult, TRAVEL_HASTE.refreshTicks);
    }
  }

  // ---------- Vurulan parçalar ----------

  private strikeable(p: PropRun): boolean {
    return p.status !== 'done' && (p.hp ?? 0) > 0 && (p.kind === 'crack' || p.kind === 'crystal' || p.kind === 'vent');
  }

  private strikeProps(tick: number): void {
    let any = false;
    for (const p of this.props) if (this.strikeable(p)) { any = true; break; }
    if (!any) {
      for (const p of this.host.players.values()) this.lastAttack.set(p.state.id, p.state.lastAttackTime);
      return;
    }
    const melee2 = SECRET_TUNING.meleeReach * SECRET_TUNING.meleeReach;
    for (const pl of this.host.players.values()) {
      const t = pl.state.lastAttackTime;
      const prev = this.lastAttack.get(pl.state.id);
      this.lastAttack.set(pl.state.id, t);
      if (!pl.state.alive || prev === undefined || t === prev || t === 0) continue;
      for (const prop of this.props) {
        if (!this.strikeable(prop)) continue;
        const dx = prop.x - pl.state.position.x;
        const dy = prop.y - pl.state.position.y;
        if (dx * dx + dy * dy <= melee2) this.hitProp(prop, pl, tick);
      }
    }
    const reach2 = SECRET_TUNING.projectileReach * SECRET_TUNING.projectileReach;
    for (const proj of this.host.projectiles.values()) {
      const id = proj.state.id;
      if (this.projectilesSeen.has(id)) continue;
      const owner = this.host.players.get(proj.state.ownerId);
      if (!owner) continue;
      for (const prop of this.props) {
        if (!this.strikeable(prop)) continue;
        const dx = prop.x - proj.state.position.x;
        const dy = prop.y - proj.state.position.y;
        if (dx * dx + dy * dy <= reach2) {
          this.projectilesSeen.add(id);
          this.hitProp(prop, owner, tick);
          break;
        }
      }
    }
  }

  private hitProp(prop: PropRun, by: Player, tick: number): void {
    prop.hp = Math.max(0, (prop.hp ?? 1) - 1);
    prop.status = 'active';
    if (prop.hp > 0) return;
    prop.status = 'done';
    if (prop.kind === 'crack') this.openVault(prop, by);
    else if (prop.kind === 'crystal') this.shatterCrystal(prop, by);
    else if (prop.kind === 'vent') this.sealVent(prop, tick);
  }

  /** R tuşu: çatlağa, kristale, bacaya vurur; lahidi açar. */
  tryInteract(player: Player): boolean {
    // Merdiven ya da sandık dibindeyse basış onlarındır.
    const tiles = this.host.getTiles();
    const pos = player.state.position;
    const fx = footTileX(pos);
    const fy = footTileY(pos);
    for (let ty = fy - 2; ty <= fy + 2; ty++) {
      for (let tx = fx - 2; tx <= fx + 2; tx++) {
        const t = tiles[ty]?.[tx];
        if (t !== 'stairs' && t !== 'chest') continue;
        if (footNearTile(pos, tx, ty, TILE_INTERACT_RADIUS)) return false; // [foot-reach]
      }
    }
    const r2 = SET_PIECE_TUNING.interactRadius * SET_PIECE_TUNING.interactRadius;
    let best: PropRun | null = null;
    let bestD = r2;
    for (const prop of this.props) {
      if (prop.status === 'done') continue;
      if (prop.kind !== 'crack' && prop.kind !== 'crystal' && prop.kind !== 'vent' && prop.kind !== 'sarcophagus') continue;
      const dx = prop.x - player.state.position.x;
      const dy = prop.y - player.state.position.y;
      const d = dx * dx + dy * dy;
      if (d <= bestD) { bestD = d; best = prop; }
    }
    if (!best) return false;
    if (best.kind === 'sarcophagus') this.openSarcophagus(best, player);
    else this.hitProp(best, player, this.host.getTick());
    return true;
  }

  private openVault(prop: PropRun, by: Player): void {
    const v = prop.vault;
    if (!v) return;
    const tiles = this.host.getTiles();
    if (tiles[v.crackY]?.[v.crackX] === 'wall') tiles[v.crackY][v.crackX] = 'floor';
    this.facts.secretsFound += 1;
    this.host.emit({ kind: 'secret_found', playerId: by.state.id });
    const gold = Math.max(1, Math.round(this.host.goldValue() * SECRET_TUNING.goldMult));
    const midX = v.x + v.w / 2;
    const midY = v.y + v.h / 2;
    for (let i = 0; i < SECRET_TUNING.goldPiles; i++) {
      this.host.spawnLoot('gold', { x: midX + (i - 1) * 0.8, y: midY + (i % 2 === 0 ? -0.4 : 0.4) }, gold);
    }
    const page = this.nextPage(this.host.getFloor());
    if (page) this.addProp('lore', midX, midY, { pageId: page });
    if (this.objective?.kind === 'seeker' && this.objective.status === 'active') this.completeObjective();
  }

  private shatterCrystal(prop: PropRun, by: Player): void {
    const floor = themeFloorOf(this.host.getFloor());
    this.host.giveXp(by, SET_PIECE_TUNING.crystalXpPerFloor * floor);
    for (const p of this.host.players.values()) {
      if (!p.state.alive) continue;
      p.state.mana = Math.min(p.state.maxMana, p.state.mana + Math.ceil(p.state.maxMana * SET_PIECE_TUNING.crystalMana));
    }
    this.host.spawnLoot('gold', { x: prop.x, y: prop.y }, Math.max(1, Math.round(this.host.goldValue())));
    this.checkSetPieceDone();
  }

  private sealVent(_prop: PropRun, _tick: number): void {
    this.checkSetPieceDone();
  }

  private openSarcophagus(prop: PropRun, by: Player): void {
    const room = this.setPiece ? this.host.getRooms().find((r) => r.id === this.setPiece!.roomId) : undefined;
    if (!room || !room.cleared) return;
    prop.status = 'done';
    const opened = this.props.filter((p) => p.kind === 'sarcophagus' && p.status === 'done').length;
    const total = this.props.filter((p) => p.kind === 'sarcophagus').length;
    const lastOne = opened >= total;
    const roll = this.live();
    const pos = { x: prop.x, y: prop.y + 1 };
    const sp = this.setPiece!;
    if ((lastOne && !sp.loreGiven) || (!sp.loreGiven && roll >= SET_PIECE_TUNING.cryptLoot && roll < SET_PIECE_TUNING.cryptLoot + SET_PIECE_TUNING.cryptLore)) {
      sp.loreGiven = true;
      const page = this.nextPage(this.host.getFloor());
      if (page) this.addProp('lore', pos.x, pos.y, { pageId: page });
      else this.host.dropTreasure(pos, SET_PIECE_TUNING.rewardGoldMult, false);
    } else if (roll < SET_PIECE_TUNING.cryptLoot) {
      this.host.dropTreasure(pos, SET_PIECE_TUNING.rewardGoldMult, true);
    } else {
      const pool = MONSTER_POOL_BY_FLOOR[themeFloorOf(this.host.getFloor())] ?? MONSTER_POOL_BY_FLOOR[1];
      const pack = composePack(pool, SET_PIECE_TUNING.cryptAmbushCount, this.live);
      for (let i = 0; i < pack.length; i++) {
        const at = this.host.safePoint(room, { x: prop.x + (i === 0 ? -1.2 : 1.2), y: prop.y + 1.5 });
        this.host.spawnMonster(pack[i], at, room);
      }
      this.host.emit({ kind: 'ambush', playerId: by.state.id });
      // Pusu da sandığı boş bırakmaz: küçük bir altın.
      this.host.spawnLoot('gold', pos, Math.max(1, this.host.goldValue()));
    }
    this.checkSetPieceDone();
  }

  private checkSetPieceDone(): void {
    const sp = this.setPiece;
    if (!sp || sp.done) return;
    const kind = SET_PIECES[sp.kind].prop;
    for (const p of this.props) if (p.kind === kind && p.status !== 'done') return;
    sp.done = true;
    this.hazards.length = 0;
    this.facts.setPieces += 1;
    const room = this.host.getRooms().find((r) => r.id === sp.roomId);
    if (room && sp.kind !== 'crypt') {
      const at = this.host.safePoint(room, { x: room.centerX + 0.5, y: room.centerY + 0.5 });
      this.host.dropTreasure(at, SET_PIECE_TUNING.rewardGoldMult, true);
      if (sp.kind === 'forge') this.host.dropWeapon({ x: at.x + 1, y: at.y });
    }
    this.host.emit({ kind: 'setpiece_done', text: SET_PIECES[sp.kind].name });
    if (this.objective?.kind === 'setpiece' && this.objective.status === 'active') this.completeObjective();
  }

  // ---------- Perde odası ----------

  private playersIn(roomId: number, out: Player[]): Player[] {
    out.length = 0;
    for (const p of this.host.players.values()) {
      if (!p.state.alive) continue;
      const r = this.host.roomAt(p.state.position);
      if (r && r.id === roomId) out.push(p);
    }
    return out;
  }
  private readonly _inRoom: Player[] = [];

  private tickSetPiece(tick: number): void {
    const sp = this.setPiece;
    if (!sp) return;
    const inside = this.playersIn(sp.roomId, this._inRoom);
    if (inside.length > 0 && !sp.entered) {
      sp.entered = true;
      this.host.emit({ kind: 'setpiece_enter', text: SET_PIECES[sp.kind].name });
    }
    if (sp.done || inside.length === 0 || sp.kind === 'crypt') return;
    const floor = themeFloorOf(this.host.getFloor());
    if (sp.nextPulse === 0) sp.nextPulse = tick + 30;
    if (tick < sp.nextPulse) return;
    if (sp.kind === 'crystal') {
      // Tavan sarsılır: rastgele bir oyuncunun ayağına sarkıt.
      sp.nextPulse = tick + SET_PIECE_TUNING.rockEveryTicks;
      const target = inside[Math.floor(this.live() * inside.length)];
      this.addHazard('rock', target.state.position.x, target.state.position.y, SET_PIECE_TUNING.rockRadius,
        SET_PIECE_TUNING.rockTelegraphTicks, SET_PIECE_TUNING.rockDamagePerFloor * (2 + floor));
    } else {
      sp.nextPulse = tick + SET_PIECE_TUNING.ventEveryTicks;
      const vents = this.props.filter((p) => p.kind === 'vent' && p.status !== 'done');
      if (vents.length === 0) return;
      const v = vents[sp.ventTurn % vents.length];
      sp.ventTurn += 1;
      this.addHazard('fire', v.x, v.y, SET_PIECE_TUNING.ventRadius, SET_PIECE_TUNING.ventTelegraphTicks,
        SET_PIECE_TUNING.ventDamagePerFloor * (2 + floor));
    }
  }

  private addHazard(kind: HazardRun['kind'], x: number, y: number, r: number, ticks: number, damage: number): void {
    this.hazardSeq += 1;
    this.hazards.push({ id: this.hazardSeq, kind, x, y, r, t: this.host.getTick() + ticks, total: ticks, damage: Math.round(damage) });
  }

  private tickHazards(tick: number): void {
    for (let i = this.hazards.length - 1; i >= 0; i--) {
      const h = this.hazards[i];
      if (tick < h.t) continue;
      const r2 = h.r * h.r;
      for (const p of this.host.players.values()) {
        if (!p.state.alive) continue;
        const dx = p.state.position.x - h.x;
        const dy = p.state.position.y - h.y;
        if (dx * dx + dy * dy <= r2) {
          this.host.hurtPlayer(p, h.damage, 'floor', { fromX: h.x, fromY: h.y, damageType: h.kind === 'fire' ? 'fire' : 'physical' });
        }
      }
      this.hazards.splice(i, 1);
    }
  }

  // ---------- Sayfalar ve ruh ----------

  private pickups(): void {
    const r2 = LORE_TUNING.pickupRadius * LORE_TUNING.pickupRadius;
    for (const prop of this.props) {
      if (prop.kind !== 'lore' || prop.status === 'done' || !prop.pageId) continue;
      for (const p of this.host.players.values()) {
        if (!p.state.alive) continue;
        const dx = prop.x - p.state.position.x;
        const dy = prop.y - p.state.position.y;
        if (dx * dx + dy * dy > r2) continue;
        prop.status = 'done';
        this.grantPage(prop.pageId, p);
        break;
      }
    }
  }

  private grantPage(pageId: string, by: Player | null): void {
    if (this.pagesThisRun.has(pageId)) return;
    this.pagesThisRun.add(pageId);
    this.facts.lorePages.push(pageId);
    const xp = LORE_TUNING.xpPerFloor * themeFloorOf(this.host.getFloor());
    for (const p of this.host.players.values()) if (p.state.alive) this.host.giveXp(p, xp);
    this.host.emit({ kind: 'lore', pageId, playerId: by?.state.id });
  }

  /** Köze en yakın, `radius` içindeki ayakta insan. */
  private listenerNear(x: number, y: number, radius: number): Player | null {
    let best: Player | null = null;
    let bestD = radius * radius;
    for (const p of this.host.players.values()) {
      if (!p.state.alive || p.state.isBot) continue;
      const dx = p.state.position.x - x;
      const dy = p.state.position.y - y;
      const d = dx * dx + dy * dy;
      if (d <= bestD) { bestD = d; best = p; }
    }
    return best;
  }

  private awakeNear(x: number, y: number, radius: number): boolean {
    const r2 = radius * radius;
    for (const m of this.host.monsters.values()) {
      if (!m.state.alive || !m.state.targetPlayerId) continue;
      const dx = m.state.position.x - x;
      const dy = m.state.position.y - y;
      if (dx * dx + dy * dy < r2) return true;
    }
    return false;
  }

  /** [memory] Yaklaşınca başlar, satır satır ilerler; dinleyen uzaklaşınca ya da dövüş çıkınca bekler. */
  private tickMemory(): void {
    for (const m of this.props) {
      if (m.kind !== 'memory' || m.status === 'done') continue;
      const floor = this.host.getFloor();
      const def = FLOOR_MEMORIES[floor];
      if (!def) return;
      const idle = m.status === 'idle';
      const near = this.listenerNear(m.x, m.y, idle ? MEMORY_TUNING.startRadius : MEMORY_TUNING.holdRadius);
      if (!near) return;
      if (idle) {
        const room = this.host.roomAt({ x: m.x, y: m.y });
        if (room && !room.cleared && !room.isStartRoom) return;
      }
      if (this.awakeNear(m.x, m.y, MEMORY_TUNING.calmRadius)) return;
      if (idle) {
        m.status = 'active';
        m.line = 0;
        m.by = near.state.id;
        m.lineLeft = memoryLineTicks(def.lines[0].text);
        return;
      }
      m.lineLeft = (m.lineLeft ?? 0) - 1;
      if (m.lineLeft > 0) return;
      const next = (m.line ?? 0) + 1;
      if (next < def.lines.length) {
        m.line = next;
        m.by = near.state.id;
        m.lineLeft = memoryLineTicks(def.lines[next].text);
        return;
      }
      m.status = 'done';
      m.line = undefined;
      m.by = undefined;
      this.facts.memories.push(floor);
      const xp = MEMORY_TUNING.xpPerFloor * themeFloorOf(floor);
      for (const p of this.host.players.values()) if (p.state.alive) this.host.giveXp(p, xp);
      this.host.emit({ kind: 'memory', floor });
      return;
    }
  }

  private tickWisp(tick: number): void {
    if (this.wispAt >= 0 && tick >= this.wispAt) {
      this.wispAt = -1;
      const room = this.pickRoom(this.live, (r) => r.category !== 'puzzle');
      if (room) {
        const pos = this.host.safePoint(room, { x: room.centerX + 0.5, y: room.centerY + 1.5 });
        this.addProp('wisp', pos.x, pos.y, { hopsLeft: WISP_ROAM.hops, nextHop: tick + WISP_ROAM.hopTicks });
        this.host.emit({ kind: 'wisp' });
      }
    }
    const r2 = WISP_ROAM.catchRadius * WISP_ROAM.catchRadius;
    for (const w of this.props) {
      if (w.kind !== 'wisp' || w.status === 'done') continue;
      let caught = false;
      for (const p of this.host.players.values()) {
        if (!p.state.alive) continue;
        const dx = w.x - p.state.position.x;
        const dy = w.y - p.state.position.y;
        if (dx * dx + dy * dy > r2) continue;
        this.catchWisp(w, p);
        caught = true;
        break;
      }
      if (caught) continue;
      if (tick >= (w.nextHop ?? 0)) {
        if ((w.hopsLeft ?? 0) <= 0) { w.status = 'done'; continue; }
        w.hopsLeft = (w.hopsLeft ?? 1) - 1;
        w.nextHop = tick + WISP_ROAM.hopTicks;
        const here = this.host.roomAt({ x: w.x, y: w.y });
        const room = this.pickRoom(this.live, (r) => r.category !== 'puzzle' && (!here || r.id !== here.id));
        if (room) {
          const pos = this.host.safePoint(room, { x: room.centerX + 0.5, y: room.centerY + 1.5 });
          w.x = pos.x; w.y = pos.y;
        }
      }
    }
  }

  private catchWisp(w: PropRun, by: Player): void {
    w.status = 'done';
    this.facts.wispsCaught += 1;
    for (const p of this.props) if (p.kind === 'crack') p.revealed = true;
    const xp = WISP_ROAM.xpPerFloor * themeFloorOf(this.host.getFloor());
    for (const p of this.host.players.values()) if (p.state.alive) this.host.giveXp(p, xp);
    this.host.emit({ kind: 'wisp_caught', playerId: by.state.id });
    const page = this.nextPage(this.host.getFloor());
    if (page) this.grantPage(page, by);
  }

  // ---------- Hedef ve merdiven ----------

  private tickObjective(tick: number): void {
    const o = this.objective;
    if (!o || o.status !== 'active') return;
    if (o.kind === 'swift') {
      let all = true;
      for (const r of this.host.getRooms()) if (this.isCombatRoom(r) && !r.cleared) { all = false; break; }
      if (all) this.completeObjective();
      else if (o.deadlineTick !== undefined && tick >= o.deadlineTick) this.failObjective();
    } else if (o.kind === 'unbroken' && this.floorDowns > 0) {
      this.failObjective();
    }
  }

  private completeObjective(): void {
    const o = this.objective;
    if (!o || o.status !== 'active') return;
    o.status = 'done';
    this.facts.objectives += 1;
    const floor = themeFloorOf(this.host.getFloor());
    const gold = Math.max(1, Math.round(this.host.goldValue() * OBJECTIVE_TUNING.goldMult));
    for (const p of this.host.players.values()) {
      this.host.giveXp(p, OBJECTIVE_TUNING.xpPerFloor * floor);
      p.state.gold += gold;
      p.state.goldCollected += gold;
    }
    this.host.emit({ kind: 'objective_done', text: FLOOR_OBJECTIVES[o.kind].name });
  }

  private failObjective(): void {
    const o = this.objective;
    if (!o || o.status !== 'active') return;
    o.status = 'failed';
    this.host.emit({ kind: 'objective_failed', text: FLOOR_OBJECTIVES[o.kind].name });
  }

  private checkStairs(): void {
    if (this.stairsAnnounced) return;
    const rooms = this.host.getRooms();
    if (rooms.length === 0 || rooms.some((r) => r.isBossRoom)) return;
    for (const r of rooms) if (!r.cleared && !r.isStartRoom) return;
    this.stairsAnnounced = true;
    if (discoveryAllowed(this.host.getMode())) this.host.emit({ kind: 'stairs_open' });
  }

  /** Kat geride kaldı (merdiven, boss, zafer). */
  onFloorComplete(): void {
    const o = this.objective;
    if (o && o.status === 'active') {
      if (o.kind === 'unbroken' && this.floorDowns === 0) this.completeObjective();
      else o.status = 'failed';
    }
    if (this.path === 'blood') {
      this.facts.bloodFloors += 1;
      for (const p of this.host.players.values()) this.host.offerRelics(p, 'treasure');
    }
  }

  onMonsterKilled(monster: Monster): void {
    const t = monster.state.type;
    this.seen.add(t);
    this.facts.killsByType[t] = (this.facts.killsByType[t] ?? 0) + 1;
  }

  // ---------- Çarpanlar ----------

  mult(kind: 'gold' | 'potion' | 'potionDrop' | 'eliteChance' | 'xp' | 'floorHeal'): number {
    const def = this.path ? FLOOR_PATHS[this.path] : null;
    const lw = this.loneWolf();
    switch (kind) {
      case 'gold': return def ? def.gold : 1;
      case 'potionDrop': return (def ? def.potionDrop : 1) * (lw ? LONE_WOLF.potionDrop : 1);
      case 'eliteChance': return def ? def.eliteChance : 1;
      case 'xp': return (def ? def.xp : 1) * (lw ? LONE_WOLF.xp : 1);
      case 'floorHeal': return this.path === 'steady' ? STEADY_FLOOR_HEAL_MULT : 1;
      default: return 1;
    }
  }

  // ---------- Yayın ----------

  state(): FloorState | undefined {
    const lw = this.loneWolf();
    if (this.props.length === 0 && this.hazards.length === 0 && !this.objective && !this.path && !this.setPiece && !lw) return undefined;
    const props = this._stateProps;
    props.length = 0;
    for (const p of this.props) {
      // Kayıp sayfa ve ruh alınınca kaybolur; çatlak, kristal, baca, lahit kalır (açık hâliyle).
      if (p.status === 'done' && (p.kind === 'lore' || p.kind === 'wisp')) continue;
      props.push({
        id: p.id, kind: p.kind, x: p.x, y: p.y, status: p.status,
        hp: p.hp, maxHp: p.maxHp, revealed: p.revealed || undefined, dir: p.dir, line: p.line, by: p.by,
      });
    }
    const hazards = this._stateHazards;
    hazards.length = 0;
    for (const h of this.hazards) hazards.push({ id: h.id, kind: h.kind, x: h.x, y: h.y, r: h.r, t: h.t, total: h.total });
    return {
      path: this.path,
      props,
      hazards,
      setPiece: this.setPiece ? { roomId: this.setPiece.roomId, kind: this.setPiece.kind, done: this.setPiece.done } : undefined,
      objective: this.objective ? { ...this.objective } : undefined,
      loneWolf: lw || undefined,
    };
  }

  partyFacts(): { floors: FloorRunFacts } {
    for (const p of this.host.players.values()) {
      if (p.state.weapon) this.weaponsSeen.add(p.state.weapon);
      if (p.state.relics) for (const r of decodeRelics(p.state.relics)) this.relicsSeen.add(r.id);
    }
    let bossLeft: FloorRunFacts['bossLeft'];
    for (const m of this.host.monsters.values()) {
      if (!m.state.alive || !isBossMonster(m.state.type) || m.state.hp >= m.state.maxHp) continue;
      const frac = m.state.hp / Math.max(1, m.state.maxHp);
      if (!bossLeft || frac < bossLeft.hpFrac) bossLeft = { type: m.state.type, hpFrac: Math.round(frac * 1000) / 1000 };
    }
    return {
      floors: {
        ...this.facts,
        lorePages: this.facts.lorePages.slice(),
        memories: this.facts.memories.slice(),
        seen: Array.from(this.seen),
        killsByType: { ...this.facts.killsByType },
        relics: Array.from(this.relicsSeen),
        weapons: Array.from(this.weaponsSeen),
        bossLeft,
      },
    };
  }
}
