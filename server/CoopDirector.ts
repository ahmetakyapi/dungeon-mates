// ==========================================
// Dungeon Mates — Takım yönetmeni (server/CoopDirector.ts)
//
// Takım oyununun bütün kuralları: uyumlar, işaretler ve sözler, son nefes ve
// canlandırma, kat başına Takım Hedefi ve ödül oylaması, adil ganimet (bölünen
// altın, İhtiyaç / Pas zarı, ayrılan silah, bağış), takım odaları (İkiz Mühür,
// Eş Kollar) ve sefer sonu takım ödülleri. Veri shared/coop.ts'te; GameRoom
// yalnız kancaları çağırır, çıktı `GameState.coop` ve `RunSummary.coop`.
//
// Yalnız 2+ kişilik partilerde (botlar sayılır) etkin; tek kişide her kanca
// erken döner ve durum gönderilmez. Canlandırma kanalı tek kişide de kapalıdır
// (eskiden olduğu gibi). Savaş sonucu yalnız burada, sunucuda hesaplanır.
// ==========================================

import type { Player } from './entities/Player';
import type { Monster } from './entities/Monster';
import type { Projectile } from './entities/Projectile';
import type { SkillHost } from './SkillEffects';
import {
  COOP_MIN_PARTY, SYNERGY_INFO, SYNERGY_TUNING, ZONE_SYNERGY, jointMoveFor,
  PING_TUNING, isPingKind, isEmoteId, EMOTE_TUNING, TICK_RATE,
  REVIVE_TUNING, GHOST_TUNING, LAST_STAND_TUNING, LAST_STAND_TICKS, STAIRS_GATHER, TEAM_GOAL_INFO, TEAM_GOAL_TUNING, GOAL_ACTIVE, GOAL_DONE, GOAL_FAILED,
  TEAM_REWARD_IDS, TEAM_REWARD_INFO, TEAM_REWARD_TUNING, LOOT_TUNING,
  COOP_ROOM_INFO, COOP_ROOM_TUNING, COOP_ROOM_KINDS, COOP_ROOM_DORMANT, COOP_ROOM_READY, COOP_ROOM_DONE,
  computeTeamAwards, isBossMonster, footTileX, footTileY, FOOT_DX, FOOT_DY, WEAPON_BY_ID,
  type CoopAction, type CoopFxState, type CoopPlayerStats, type CoopRoomState, type CoopRunSummary,
  type CoopState, type DownTuning, type DungeonRoom, type EmoteState, type GameModeId, type GroundZoneState, type LootClaimState,
  type LootRollState, type LootState, type LootType, type PingKind, type PingState, type PingTarget,
  type PlayerInput, type PlayerRunStats, type SynergyId, type TeamGoalId, type TeamGoalState,
  type TeamVoteState, type TileType, type Vec2, type WeaponRarity,
} from '../shared/types';
import { isArenaMode } from '../shared/modes';


const DEV_TEAM_VOTE = process.env.NODE_ENV !== 'production' && !!process.env.DM_TEAM_VOTE;
/** GameRoom'un takım yönetmenine açtığı dar yüzey. */
export interface CoopHost {
  readonly players: Map<string, Player>;
  readonly monsters: Map<string, Monster>;
  readonly loot: Map<string, LootState>;
  readonly projectiles: Map<string, Projectile>;
  /** Hasar ve şifa aynı yoldan: çarpanlar, tehdit, sayılar, ölüm. */
  readonly skills: SkillHost;
  getTick(): number;
  getFloor(): number;
  getMode(): GameModeId;
  getTiles(): TileType[][];
  getRooms(): DungeonRoom[];
  isSolo(): boolean;
  getInput(playerKey: string): PlayerInput | undefined;
  zones(): Record<string, GroundZoneState> | undefined;
  roomAt(pos: Vec2): DungeonRoom | undefined;
  /** Odanın yürünebilir karoları [x, y, …]. */
  spawnTiles(roomId: number): readonly number[] | undefined;
  safePoint(room: DungeonRoom, pos: Vec2): Vec2;
  spawnLoot(type: LootType, pos: Vec2, value: number): void;
  dropWeapon(pos: Vec2): void;
  /** Bu katta bir altın yığınının değeri (zorluk dahil). */
  goldValue(): number;
  giveXp(player: Player, amount: number): void;
  /** Canlandırmayı oyuncunun sefer sayacına yaz. */
  creditRevive(player: Player): void;
  announce(text: string): void;
}

type SkillMark = { tick: number; x: number; y: number };
type CrossMark = { by: string; tick: number; angle: number };
type EliteMark = { first: number; hitters: Set<string> };
type Counters = Omit<CoopPlayerStats, 'playerId' | 'name' | 'damageTaken' | 'healingDone' | 'goldCollected' | 'damageDealt' | 'kills'>;

const RARITY_RANK: Record<WeaponRarity, number> = { common: 0, rare: 1, epic: 2 };
const PLAYER_HALF = 0.4;

function solid(t: TileType | undefined): boolean {
  return t === undefined || t === 'wall' || t === 'void' || t === 'door_sealed';
}

export class CoopDirector {
  private readonly host: CoopHost;

  // --- işaretler ve sözler ---
  private pings: PingState[] = [];
  private pingSeq = 0;
  private readonly pingTokens = new Map<string, { tokens: number; at: number }>();
  private emotes: EmoteState[] = [];
  private emoteSeq = 0;
  private readonly emoteReady = new Map<string, number>();

  // --- uyumlar ---
  private fx: CoopFxState[] = [];
  private fxSeq = 0;
  private readonly calloutReady = new Map<string, number>();
  private readonly skillMarks = new Map<string, SkillMark>();
  private jointReadyTick = 0;
  private readonly crossMarks = new Map<string, CrossMark>();
  private readonly crossReady = new Map<string, number>();
  private readonly openingReady = new Map<string, number>();
  /** Bir uyumdan geçmiş mermiler → uyum (isabet anında durum uygular). */
  private readonly infused = new Map<string, SynergyId>();
  private zoneList: GroundZoneState[] = [];
  private zoneTick = -1;
  private readonly synergyCount = new Map<SynergyId, number>();

  // --- canlandırma ---
  private readonly reviveAcc = new Map<string, number>();
  private readonly reviveCount = new Map<string, number>();
  private readonly reviveFirst = new Map<string, Player>();
  private readonly reviveSecond = new Map<string, Player>();
  /** Bu tick'te ayaktaki bir kurtarıcının tuttuğu yerdekiler (yoksa Son Direniş hızı). */
  private readonly reviveLiveHeld = new Set<string>();
  /** Bu katta takımın kalan oda-temizliği ruh dönüş hakkı (DOWN_TUNING.roomReturns). */
  private ghostReturnsLeft = 0;
  private calmTicks = 0;
  /** Son Direniş: kalan tick (0 = pencere yok) ve bu katta açılan pencere sayısı. */
  private lastStandTicks = 0;
  private lastStandsThisFloor = 0;
  /** [stairs-gather] */
  private descendTicks = 0;
  private descendBy = '';
  private descendById = '';

  // --- hedef ve oylama ---
  private goal: TeamGoalState | undefined;
  private goalsDone = 0;
  private goalsTotal = 0;
  private readonly elites = new Map<string, EliteMark>();
  private vote: TeamVoteState | undefined;
  private voteSeq = 0;

  // --- ganimet ---
  private rolls: LootRollState[] = [];
  private rollSeq = 0;
  private claims: LootClaimState[] = [];
  private readonly seenLoot = new Set<string>();
  private readonly giftReady = new Map<string, number>();

  // --- takım odaları ---
  private rooms: CoopRoomState[] = [];
  private readonly pullTicks = new Map<number, [number, number]>();
  private coopRoomsDone = 0;

  // --- sayaçlar ---
  private readonly counters = new Map<string, Counters>();

  /** [rekey] Yeniden bağlanan oyuncunun kimliğe bağlı kayıtlarını yeni kimliğe taşır. */
  rekeyPlayer(oldId: string, newId: string): void {
    const move = <T>(m: Map<string, T>): void => {
      const v = m.get(oldId);
      if (v === undefined) return;
      m.delete(oldId);
      m.set(newId, v);
    };
    move(this.counters); move(this.pingTokens); move(this.emoteReady); move(this.calloutReady);
    move(this.crossReady); move(this.openingReady); move(this.infused); move(this.giftReady);
    move(this.reviveAcc); move(this.reviveCount);
  }

  constructor(host: CoopHost) {
    this.host = host;
  }

  /** 2+ kişi: takım sistemleri açık. */
  enabled(): boolean {
    // [training] [duel] Arena modlarında takım sistemleri (hedef, kaldırma, ruh dönüşü, ganimet zarı) yok.
    return this.host.players.size >= COOP_MIN_PARTY && !isArenaMode(this.host.getMode());
  }

  /** Yeni sefer. */
  reset(): void {
    this.pings = [];
    this.emotes = [];
    this.fx = [];
    this.pingTokens.clear();
    this.emoteReady.clear();
    this.calloutReady.clear();
    this.skillMarks.clear();
    this.crossMarks.clear();
    this.crossReady.clear();
    this.openingReady.clear();
    this.infused.clear();
    this.synergyCount.clear();
    this.reviveAcc.clear();
    this.ghostReturnsLeft = 0;
    this.calmTicks = 0;
    this.lastStandTicks = 0;
    this.descendTicks = 0;
    this.lastStandsThisFloor = 0;
    this.goal = undefined;
    this.goalsDone = 0;
    this.goalsTotal = 0;
    this.elites.clear();
    this.vote = undefined;
    this.rolls = [];
    this.claims = [];
    this.seenLoot.clear();
    this.giftReady.clear();
    this.rooms = [];
    this.pullTicks.clear();
    this.coopRoomsDone = 0;
    this.counters.clear();
    this.jointReadyTick = 0;
  }

  private stat(id: string): Counters {
    let c = this.counters.get(id);
    if (!c) {
      c = { revives: 0, reviveAssists: 0, synergies: 0, pings: 0, goldGiven: 0, shieldGiven: 0 };
      this.counters.set(id, c);
    }
    return c;
  }

  private find(id: string | undefined): Player | undefined {
    if (!id) return undefined;
    const direct = this.host.players.get(id);
    if (direct) return direct;
    for (const p of this.host.players.values()) if (p.state.id === id) return p;
    return undefined;
  }

  // ===========================================================================
  // Durum
  // ===========================================================================

  getState(): CoopState | undefined {
    if (!this.enabled()) return undefined;
    return {
      pings: this.pings,
      emotes: this.emotes,
      fx: this.fx,
      goal: this.goal,
      vote: this.vote,
      rolls: this.rolls,
      claims: this.claims,
      rooms: this.rooms,
      ghostReturns: this.ghostReturnsLeft,
      ...(this.lastStandTicks > 0 ? { lastStand: Math.ceil(this.lastStandTicks / TICK_RATE) } : {}),
      ...(this.descendTicks > 0 ? { descend: { by: this.descendBy, secs: Math.ceil(this.descendTicks / TICK_RATE) } } : {}),
    };
  }

  // ===========================================================================
  // Kat
  // ===========================================================================

  onFloorGenerated(): void {
    this.floorReturns();
    this.pings = [];
    this.infused.clear();
    this.crossMarks.clear();
    this.elites.clear();
    this.rolls = [];
    this.claims = [];
    this.seenLoot.clear();
    this.reviveAcc.clear();
    this.rooms = [];
    this.pullTicks.clear();
    this.goal = undefined;
    if (!this.enabled()) return;
    const mode = this.host.getMode();
    if (mode === 'horde') return;
    if (mode !== 'bossrush') this.placeCoopRooms();
    this.rollGoal();
  }

  /** Kat bitti (merdiven ya da boss): "Kimse Düşmesin" burada kazanılır, gerisi kaybedilir. */
  onFloorComplete(): void {
    const g = this.goal;
    if (!g || g.status !== GOAL_ACTIVE) return;
    if (g.id === 'flawless') this.completeGoal();
    else g.status = GOAL_FAILED;
  }

  private rollGoal(): void {
    const tiles = this.host.getRooms();
    let combatRooms = 0;
    for (const r of tiles) if (!r.isStartRoom && !r.isBossRoom && r.monsterIds.length > 0) combatRooms++;
    let elites = 0;
    for (const m of this.host.monsters.values()) if (m.state.alive && m.state.isElite) elites++;
    const W = TEAM_GOAL_TUNING.weights;
    const options: Array<[TeamGoalId, number]> = [['flawless', W.flawless], ['synergy', W.synergy]];
    if (elites >= TEAM_GOAL_TUNING.eliteTarget) options.push(['elite_hunt', W.elite_hunt]);
    if (combatRooms >= TEAM_GOAL_TUNING.togetherTarget + 1) options.push(['together', W.together]);
    if (this.rooms.length > 0) options.push(['coop_room', W.coop_room]);
    let total = 0;
    for (const o of options) total += o[1];
    let roll = Math.random() * total;
    let pick: TeamGoalId = options[0][0];
    for (const o of options) {
      roll -= o[1];
      if (roll <= 0) { pick = o[0]; break; }
    }
    const target = pick === 'elite_hunt' ? TEAM_GOAL_TUNING.eliteTarget
      : pick === 'together' ? TEAM_GOAL_TUNING.togetherTarget
        : pick === 'synergy' ? TEAM_GOAL_TUNING.synergyTarget
          : 1;
    this.goal = { id: pick, prog: 0, target, status: GOAL_ACTIVE, floor: this.host.getFloor() };
    this.goalsTotal += 1;
  }

  /** Bu katın Takım Hedefi (kat hedefi onunla çakışmasın diye). */
  currentGoalId(): TeamGoalId | null {
    return this.goal && this.goal.floor === this.host.getFloor() ? this.goal.id : null;
  }

  /** Bir hedefi zorla seç (denetim betiği). */
  forceGoal(id: TeamGoalId, target = 1): void {
    this.goal = { id, prog: 0, target, status: GOAL_ACTIVE, floor: this.host.getFloor() };
    this.goalsTotal += 1;
  }

  private goalProgress(id: TeamGoalId, amount = 1): void {
    const g = this.goal;
    if (!g || g.status !== GOAL_ACTIVE || g.id !== id) return;
    g.prog = Math.min(g.target, g.prog + amount);
    if (g.prog >= g.target) this.completeGoal();
  }

  private completeGoal(): void {
    const g = this.goal;
    if (!g || g.status !== GOAL_ACTIVE) return;
    g.status = GOAL_DONE;
    this.goalsDone += 1;
    this.host.announce(`Takım Hedefi tamamlandı: ${TEAM_GOAL_INFO[g.id].name}! Ödülü birlikte seçin.`);
    if (this.vote && this.vote.result < 0) {
      // A vote is still open: this reward goes straight to the purse.
      this.applyReward(0);
      return;
    }
    this.vote = {
      id: ++this.voteSeq,
      options: TEAM_REWARD_IDS,
      votes: {},
      until: this.host.getTick() + TEAM_REWARD_TUNING.voteTicks,
      result: -1,
    };
  }

  onPlayerDown(): void {
    const g = this.goal;
    if (g && g.status === GOAL_ACTIVE && g.id === 'flawless') g.status = GOAL_FAILED;
  }

  onRoomCleared(room: DungeonRoom): void {
    if (!room.isStartRoom && room.monsterIds.length > 0) this.roomReturns(room);
    if (!this.enabled()) return;
    for (const cr of this.rooms) if (cr.roomId === room.id && cr.status === COOP_ROOM_DORMANT) cr.status = COOP_ROOM_READY;
    if (room.isStartRoom || room.monsterIds.length === 0) return;
    // Omuz Omuza: every living member of the party inside the room when it falls.
    let alive = 0;
    let inside = 0;
    for (const p of this.host.players.values()) {
      if (!p.state.alive || p.away) continue;
      alive++;
      if (this.host.roomAt(p.state.position)?.id === room.id) inside++;
    }
    if (alive >= COOP_MIN_PARTY && inside === alive) this.goalProgress('together');
  }

  onMonsterKilled(monster: Monster): void {
    if (!this.enabled()) return;
    const id = monster.state.id;
    this.crossMarks.delete(id);
    this.crossReady.delete(id);
    this.openingReady.delete(id);
    if (!monster.state.isElite) return;
    const mark = this.elites.get(id);
    this.elites.delete(id);
    if (!mark) return;
    const within = this.host.getTick() - mark.first <= TEAM_GOAL_TUNING.eliteWindowSec * TICK_RATE;
    if (within && mark.hitters.size >= 2) this.goalProgress('elite_hunt');
  }

  // ===========================================================================
  // Tick
  // ===========================================================================

  update(): void {
    if (!this.enabled()) return;
    const tick = this.host.getTick();
    // Expiry (in place, no per-tick allocation when nothing expires).
    if (this.pings.length > 0 && this.pings[0].until <= tick) this.pings = this.pings.filter((p) => p.until > tick);
    if (this.emotes.length > 0 && this.emotes[0].until <= tick) this.emotes = this.emotes.filter((e) => e.until > tick);
    if (this.fx.length > 0 && tick - this.fx[0].tick > SYNERGY_TUNING.fxTtlTicks) {
      this.fx = this.fx.filter((f) => tick - f.tick <= SYNERGY_TUNING.fxTtlTicks);
    }
    if (tick % 40 === 0 && this.infused.size > 0) {
      for (const id of this.infused.keys()) if (!this.host.projectiles.has(id)) this.infused.delete(id);
    }
    // Geliştirme yardımcısı: DM_TEAM_VOTE=1 — katın Takım Hedefi seferin 30. saniyesinin katlarında tamamlanır (oylama arayüzünü denemek için).
    if (DEV_TEAM_VOTE && this.goal && this.goal.status === GOAL_ACTIVE && tick % (30 * TICK_RATE) === 0) this.completeGoal();
    this.crawl();
    this.updateRooms(tick);
    if (tick % 5 === 0) this.scanLoot(tick);
    this.updateRolls(tick);
    this.updateVote(tick);
  }

  // ===========================================================================
  // İşaretler, sözler, bağış, zar, oy (coop:action)
  // ===========================================================================

  handleAction(playerKey: string, action: CoopAction): boolean {
    if (!this.enabled() || !action || typeof action !== 'object') return false;
    const player = this.find(playerKey);
    if (!player) return false;
    switch (action.t) {
      case 'ping': return this.placePing(player, action.kind, action.x, action.y, action.map === true);
      case 'emote': return this.emote(player, action.id);
      case 'roll': return this.chooseRoll(player, action.id, action.need === true);
      case 'vote': return this.castVote(player, action.id, action.option);
      case 'give': return this.gift(player, action.to);
      default: return false;
    }
  }

  /** Jeton kovası: kişi başına `bucket` işaret, sonra her `refillTicks`'te bir. */
  private takePingToken(id: string): boolean {
    const tick = this.host.getTick();
    let b = this.pingTokens.get(id);
    if (!b) { b = { tokens: PING_TUNING.bucket, at: tick }; this.pingTokens.set(id, b); }
    b.tokens = Math.min(PING_TUNING.bucket, b.tokens + (tick - b.at) / PING_TUNING.refillTicks);
    b.at = tick;
    if (b.tokens < 1) return false;
    b.tokens -= 1;
    return true;
  }

  placePing(player: Player, kind: unknown, x: unknown, y: unknown, map = false): boolean {
    if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) return false;
    if (kind !== 'auto' && !isPingKind(kind)) return false;
    const tiles = this.host.getTiles();
    const h = tiles.length;
    const w = tiles[0]?.length ?? 0;
    if (x < 0 || y < 0 || x >= w || y >= h) return false;
    if (!this.takePingToken(player.state.id)) return false;

    // Context: what is under the marker.
    let on: PingTarget = '';
    let target: string | undefined;
    let auto: PingKind = 'here';
    const R = PING_TUNING.targetRadius;
    let best = R * R;
    for (const m of this.host.monsters.values()) {
      if (!m.state.alive || m.hidden) continue;
      const dx = m.state.position.x + 0.5 - x;
      const dy = m.state.position.y + 0.5 - y;
      const d = dx * dx + dy * dy;
      if (d < best) { best = d; on = 'monster'; target = m.state.id; auto = 'attack'; }
    }
    if (!on) {
      best = R * R;
      for (const item of this.host.loot.values()) {
        const dx = item.position.x + 0.5 - x;
        const dy = item.position.y + 0.5 - y;
        const d = dx * dx + dy * dy;
        if (d < best) { best = d; on = 'loot'; target = item.id; auto = 'loot'; }
      }
    }
    if (!on) {
      for (const p of this.host.players.values()) {
        if (p === player || p.state.alive) continue;
        const dx = p.state.position.x + 0.5 - x;
        const dy = p.state.position.y + 0.5 - y;
        if (dx * dx + dy * dy < R * R) { on = 'player'; target = p.state.id; auto = 'help'; break; }
      }
    }
    if (!on) {
      const tx = Math.floor(x);
      const ty = Math.floor(y);
      for (let yy = ty - 1; yy <= ty + 1 && !on; yy++) {
        for (let xx = tx - 1; xx <= tx + 1; xx++) {
          const t = tiles[yy]?.[xx];
          if (t === 'chest') { on = 'chest'; auto = 'loot'; break; }
          if (t === 'door' || t === 'door_locked' || t === 'door_sealed') { on = 'door'; auto = 'here'; break; }
        }
      }
    }
    // A downed player calling for help.
    if (!player.state.alive && kind === 'auto' && !on) auto = 'help';
    const final: PingKind = kind === 'auto' ? auto : kind;

    // Per-player and room caps: the oldest goes.
    let mine = 0;
    for (const p of this.pings) if (p.by === player.state.id) mine++;
    if (mine >= PING_TUNING.maxPerPlayer) {
      const i = this.pings.findIndex((p) => p.by === player.state.id);
      if (i >= 0) this.pings.splice(i, 1);
    }
    if (this.pings.length >= PING_TUNING.maxTotal) this.pings.shift();
    const ping: PingState = {
      id: ++this.pingSeq,
      kind: final,
      by: player.state.id,
      x: Math.round(x * 100) / 100,
      y: Math.round(y * 100) / 100,
      on,
      until: this.host.getTick() + PING_TUNING.ttlTicks,
    };
    if (target) ping.target = target;
    if (map) ping.map = 1;
    // Keep the list ordered by expiry (all pings share one lifetime, so appending does).
    this.pings = this.pings.concat(ping);
    this.stat(player.state.id).pings += 1;
    return true;
  }

  /** Botların dönebileceği "saldır" işaretli canlı canavar (en yenisi). */
  attackPingTarget(): string | null {
    for (let i = this.pings.length - 1; i >= 0; i--) {
      const p = this.pings[i];
      if (p.kind !== 'attack' || p.on !== 'monster' || !p.target) continue;
      const m = this.host.monsters.get(p.target);
      if (m && m.state.alive) return p.target;
    }
    return null;
  }

  private emote(player: Player, id: unknown): boolean {
    if (!isEmoteId(id)) return false;
    const tick = this.host.getTick();
    if ((this.emoteReady.get(player.state.id) ?? 0) > tick) return false;
    this.emoteReady.set(player.state.id, tick + EMOTE_TUNING.cooldownTicks);
    // One bubble per player: a new phrase replaces the last.
    const kept = this.emotes.filter((e) => e.by !== player.state.id);
    kept.push({ seq: ++this.emoteSeq, by: player.state.id, id, until: tick + EMOTE_TUNING.ttlTicks });
    kept.sort((a, b) => a.until - b.until);
    this.emotes = kept;
    return true;
  }

  private gift(player: Player, to: unknown): boolean {
    const tick = this.host.getTick();
    if ((this.giftReady.get(player.state.id) ?? 0) > tick) return false;
    if (player.state.gold <= 0) return false;
    let target: Player | undefined;
    if (typeof to === 'string') {
      target = this.find(to);
      if (target === player) target = undefined;
    } else {
      // Nearest teammate, a human before a bot.
      let best = Infinity;
      for (const p of this.host.players.values()) {
        if (p === player) continue;
        const dx = p.state.position.x - player.state.position.x;
        const dy = p.state.position.y - player.state.position.y;
        const d = dx * dx + dy * dy + (p.state.isBot ? 1e6 : 0);
        if (d < best) { best = d; target = p; }
      }
    }
    if (!target) return false;
    const amount = Math.min(LOOT_TUNING.giftGold, player.state.gold);
    player.state.gold -= amount;
    target.state.gold += amount;
    this.giftReady.set(player.state.id, tick + LOOT_TUNING.giftCooldownTicks);
    this.stat(player.state.id).goldGiven += amount;
    this.host.announce(`${player.state.name}, ${target.state.name} oyuncusuna ${amount} altın verdi.`);
    return true;
  }

  // ===========================================================================
  // Uyumlar
  // ===========================================================================

  /** Duyuru (bekleme süresiyle) + sayaçlar + hedef. Etki her seferinde, duyuru seyrek. */
  private synergy(id: SynergyId, a: Player, b: Player | undefined, x: number, y: number, r: number, name?: string): void {
    const tick = this.host.getTick();
    const key = `${id}:${a.state.id}`;
    const ready = this.calloutReady.get(key) ?? 0;
    // Joint moves always announce; the cheap ones (a shot through a zone) at most every few seconds.
    if (id !== 'ortak_hamle' && id !== 'omuz_omuza' && ready > tick) return;
    this.calloutReady.set(key, tick + SYNERGY_TUNING.calloutCooldownTicks);
    this.stat(a.state.id).synergies += 1;
    if (b) this.stat(b.state.id).synergies += 1;
    this.synergyCount.set(id, (this.synergyCount.get(id) ?? 0) + 1);
    const fx: CoopFxState = { seq: ++this.fxSeq, id, name: name ?? SYNERGY_INFO[id].name, a: a.state.id, x, y, r, tick };
    if (b) fx.b = b.state.id;
    const next = this.fx.length >= SYNERGY_TUNING.fxMax ? this.fx.slice(1) : this.fx.slice();
    next.push(fx);
    this.fx = next;
    this.goalProgress('synergy');
  }

  private zones(): GroundZoneState[] {
    const tick = this.host.getTick();
    if (this.zoneTick === tick) return this.zoneList;
    this.zoneTick = tick;
    const rec = this.host.zones();
    this.zoneList.length = 0;
    if (rec) for (const id in rec) this.zoneList.push(rec[id]);
    return this.zoneList;
  }

  /** Bir oyuncu mermisi bu tick: bir dostun alanından geçiyorsa güçlenir. */
  onProjectileTick(projectile: Projectile, owner: Player | undefined): void {
    if (!owner || !this.enabled()) return;
    if (this.infused.has(projectile.state.id)) return;
    const zones = this.zones();
    if (zones.length === 0) return;
    const px = projectile.state.position.x;
    const py = projectile.state.position.y;
    for (let i = 0; i < zones.length; i++) {
      const z = zones[i];
      if (z.ownerId === owner.state.id) continue;
      const syn = ZONE_SYNERGY[z.kind];
      if (!syn) continue;
      if (z.kind === 'snare' && z.phase === 1) continue;
      const dx = px - z.position.x;
      const dy = py - z.position.y;
      if (dx * dx + dy * dy > z.radius * z.radius) continue;
      this.infused.set(projectile.state.id, syn);
      const mult = syn === 'sisli_nisan' ? SYNERGY_TUNING.ambushMult : SYNERGY_TUNING.infuseMult;
      projectile.state.damage = Math.round(projectile.state.damage * mult);
      if (syn === 'kor_mermi') projectile.damageType = 'fire';
      else if (syn === 'buz_mermi') projectile.damageType = 'ice';
      else if (syn === 'zehir_mermi') projectile.damageType = 'poison';
      this.synergy(syn, owner, this.find(z.ownerId), z.position.x, z.position.y, z.radius);
      return;
    }
  }

  /** Bir oyuncu mermisi bir canavara değdi (hasar uygulandıktan sonra). */
  onProjectileHit(owner: Player | undefined, monsterId: string, monster: Monster, damage: number, projectile: Projectile): void {
    if (!owner || !this.enabled()) return;
    const tick = this.host.getTick();
    const infusion = this.infused.get(projectile.state.id);
    if (infusion && monster.state.alive) {
      if (infusion === 'kor_mermi') monster.applyBurn(SYNERGY_TUNING.burnTicks, owner.state.id);
      else if (infusion === 'buz_mermi') monster.applySlow(SYNERGY_TUNING.frostSlowMult, SYNERGY_TUNING.frostSlowTicks);
      else if (infusion === 'zehir_mermi') monster.state.poisonTicks = Math.max(monster.state.poisonTicks, SYNERGY_TUNING.poisonTicks);
    }
    if (monster.state.isElite) {
      let mark = this.elites.get(monsterId);
      if (!mark) { mark = { first: tick, hitters: new Set() }; this.elites.set(monsterId, mark); }
      mark.hitters.add(owner.state.id);
    }
    if (!monster.state.alive || damage <= 0) return;
    // Fırsat Vuruşu: a teammate's stun (Kalkan İtmesi, Savuşturma, Bitiriş, Çapraz Ateş…)
    // is an opening for everyone else — the hit lands harder.
    if (monster.state.staggerTicks > 0 && monster.stunBy !== '' && monster.stunBy !== owner.state.id
      && (this.openingReady.get(monsterId) ?? 0) <= tick) {
      this.openingReady.set(monsterId, tick + SYNERGY_TUNING.openingCooldownTicks);
      const partner = this.find(monster.stunBy);
      this.host.skills.hitMonster(monsterId, monster, Math.max(1, Math.round(damage * SYNERGY_TUNING.openingBonus)), owner, owner.state.id, {
        damageType: 'physical', severity: 'heavy', kx: 0, ky: 0, knockback: 0, shake: 0.25, canCrit: false,
      });
      this.synergy('firsat', owner, partner, monster.state.position.x, monster.state.position.y, 1);
      if (!monster.state.alive) return;
    }
    // Çapraz Ateş: hit from the other side by someone else, moments after.
    const angle = Math.atan2(monster.state.position.y - owner.state.position.y, monster.state.position.x - owner.state.position.x);
    const prev = this.crossMarks.get(monsterId);
    if (prev && prev.by !== owner.state.id && tick - prev.tick <= SYNERGY_TUNING.crossWindowTicks
      && (this.crossReady.get(monsterId) ?? 0) <= tick) {
      let diff = Math.abs(angle - prev.angle);
      if (diff > Math.PI) diff = Math.PI * 2 - diff;
      if (diff >= SYNERGY_TUNING.crossMinAngle) {
        this.crossReady.set(monsterId, tick + SYNERGY_TUNING.crossCooldownTicks);
        const partner = this.find(prev.by);
        monster.applyStun(SYNERGY_TUNING.crossStaggerTicks, owner.state.id);
        this.host.skills.hitMonster(monsterId, monster, Math.max(1, Math.round(damage * SYNERGY_TUNING.crossBonus)), owner, owner.state.id, {
          damageType: 'physical', severity: 'heavy', kx: Math.cos(angle), ky: Math.sin(angle), knockback: 2, shake: 0.35, canCrit: false,
        });
        this.synergy('capraz_ates', owner, partner, monster.state.position.x, monster.state.position.y, 1);
      }
    }
    if (prev) { prev.by = owner.state.id; prev.tick = tick; prev.angle = angle; }
    else this.crossMarks.set(monsterId, { by: owner.state.id, tick, angle });
  }

  /** E ya da C kullanıldı: pencere içinde başka biri de kullandıysa Ortak Hamle. */
  onSkillUsed(player: Player): void {
    if (!this.enabled() || !player.state.alive) return;
    const tick = this.host.getTick();
    const x = player.state.position.x;
    const y = player.state.position.y;
    if (tick >= this.jointReadyTick) {
      for (const [id, mark] of this.skillMarks) {
        if (id === player.state.id || tick - mark.tick > SYNERGY_TUNING.jointWindowTicks) continue;
        const other = this.find(id);
        if (!other || !other.state.alive) continue;
        const dx = other.state.position.x - x;
        const dy = other.state.position.y - y;
        if (dx * dx + dy * dy > SYNERGY_TUNING.jointRange * SYNERGY_TUNING.jointRange) continue;
        this.skillMarks.delete(id);
        this.jointReadyTick = tick + SYNERGY_TUNING.jointCooldownTicks;
        this.jointMove(other, player);
        return;
      }
    }
    this.skillMarks.set(player.state.id, { tick, x, y });
  }

  private jointMove(a: Player, b: Player): void {
    const move = jointMoveFor(a.state.class, b.state.class);
    const cx = (a.state.position.x + b.state.position.x) / 2;
    const cy = (a.state.position.y + b.state.position.y) / 2;
    const T = SYNERGY_TUNING;
    if (move.kind === 'ward') {
      for (const p of this.host.players.values()) {
        if (!p.state.alive) continue;
        const dx = p.state.position.x - cx;
        const dy = p.state.position.y - cy;
        if (dx * dx + dy * dy > T.jointWardRadius * T.jointWardRadius) continue;
        this.host.skills.healPlayer(p, Math.round(p.state.maxHp * T.jointHealFrac), a.state.id);
        const shield = Math.round(p.state.maxHp * T.jointBarrierFrac);
        p.grantBarrier(shield, T.cleanseBarrierTicks);
        p.cleanseDebuffs();
        this.stat(a.state.id).shieldGiven += shield >> 1;
        this.stat(b.state.id).shieldGiven += shield >> 1;
      }
      this.synergy('ortak_hamle', a, b, cx, cy, T.jointWardRadius, move.name);
      return;
    }
    const raw = Math.round((a.state.attack + b.state.attack) * T.jointDamageMult * (move.kind === 'pull' ? 0.8 : 1));
    const reach = move.kind === 'pull' ? T.jointRadius * 1.35 : T.jointRadius;
    const tiles = this.host.getTiles();
    for (const [id, m] of this.host.monsters) {
      if (!m.state.alive || m.hidden) continue;
      let dx = m.state.position.x - cx;
      let dy = m.state.position.y - cy;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d > reach) continue;
      if (move.kind === 'pull' && d > 0.8 && !isBossMonster(m.state.type)) {
        // Drag toward the middle in small steps; stop at the first wall.
        const step = Math.min(T.jointPull, d - 0.7) / 6;
        const ux = -dx / d;
        const uy = -dy / d;
        for (let s = 0; s < 6; s++) {
          const nx = m.state.position.x + ux * step;
          const ny = m.state.position.y + uy * step;
          if (solid(tiles[Math.floor(ny + 0.5)]?.[Math.floor(nx + 0.5)])) break;
          m.state.position.x = nx;
          m.state.position.y = ny;
        }
        dx = m.state.position.x - cx;
        dy = m.state.position.y - cy;
      }
      const len = Math.sqrt(dx * dx + dy * dy) || 1;
      m.applyStun(10);
      this.host.skills.hitMonster(id, m, raw, a, a.state.id, {
        damageType: move.kind === 'pull' ? 'physical' : 'holy', severity: 'heavy',
        kx: dx / len, ky: dy / len, knockback: move.kind === 'nova' ? 4 : 0, shake: 0.8, canCrit: false,
      });
    }
    this.synergy('ortak_hamle', a, b, cx, cy, reach, move.name);
  }

  /** Şifacının dalgası: içindeki dostları arındırır ve kalkanlar (Arınma). */
  onHealWave(healer: Player, pos: Vec2, radius: number): void {
    if (!this.enabled()) return;
    let first: Player | undefined;
    for (const p of this.host.players.values()) {
      if (p === healer || !p.state.alive) continue;
      const dx = p.state.position.x - pos.x;
      const dy = p.state.position.y - pos.y;
      if (dx * dx + dy * dy > radius * radius) continue;
      p.cleanseDebuffs();
      const shield = Math.round(p.state.maxHp * SYNERGY_TUNING.cleanseBarrierFrac);
      p.grantBarrier(shield, SYNERGY_TUNING.cleanseBarrierTicks);
      this.stat(healer.state.id).shieldGiven += shield;
      if (!first) first = p;
    }
    if (first) this.synergy('arinma', healer, first, pos.x, pos.y, radius);
  }

  // ===========================================================================
  // Son nefes ve canlandırma
  // ===========================================================================

  /**
   * Yeni kat: yerdekiler ve ruhlar kat başında (GameRoom onları başlangıç
   * odasına dizdi) yarı canla döner; kat sayaçları ve dönüş hakkı yenilenir.
   */
  private floorReturns(): void {
    if (this.host.isSolo()) return;
    let tuning: DownTuning | undefined;
    for (const p of this.host.players.values()) {
      tuning ??= p.downTuning;
      p.floorDowns = 0;
      if (!p.state.alive) p.returnFromGhost(p.state.position, GHOST_TUNING.floorReturnHp);
    }
    this.ghostReturnsLeft = tuning ? tuning.roomReturns : 0;
    this.descendTicks = 0;
    this.lastStandTicks = 0;
    this.lastStandsThisFloor = 0;
  }

  // ===========================================================================
  // [stairs-gather] Merdiven Çağrısı
  // ===========================================================================

  /** Ayaktaki, oyunda olan insanların hepsi (x, y)'nin `STAIRS_GATHER.radius` yakınında mı? */
  private partyGathered(x: number, y: number): boolean {
    const r2 = STAIRS_GATHER.radius * STAIRS_GATHER.radius;
    for (const p of this.host.players.values()) {
      if (p.state.isBot || !p.state.alive || p.away) continue;
      const dx = p.state.position.x - x;
      const dy = p.state.position.y - y;
      if (dx * dx + dy * dy > r2) return false;
    }
    return true;
  }

  /**
   * Bir kahraman (x, y)'deki merdivene bastı. true: hemen inilir (tek insan ya da herkes yanında);
   * false: geri sayım başladı ya da sürüyor.
   */
  requestDescend(playerId: string, name: string, x: number, y: number): boolean {
    let humans = 0;
    for (const p of this.host.players.values()) if (!p.state.isBot && p.state.alive && !p.away) humans++;
    if (humans <= 1 || this.partyGathered(x, y)) { this.descendTicks = 0; return true; }
    if (this.descendTicks <= 0) {
      this.descendTicks = STAIRS_GATHER.seconds * TICK_RATE;
      this.descendBy = name;
      this.descendById = playerId;
      this.stairX = x; this.stairY = y;
    }
    return false;
  }

  /** Her tick: true dönerse şimdi inilir (süre doldu ya da takım toplandı). */
  tickDescend(): boolean {
    if (this.descendTicks <= 0) return false;
    const caller = this.host.players.get(this.descendById);
    const far = STAIRS_GATHER.cancelRadius * STAIRS_GATHER.cancelRadius;
    if (!caller || !caller.state.alive || caller.away ||
      (caller.state.position.x - this.stairX) ** 2 + (caller.state.position.y - this.stairY) ** 2 > far) {
      this.descendTicks = 0; // çağıran vazgeçti
      return false;
    }
    this.descendTicks -= 1;
    if (this.descendTicks <= 0 || this.partyGathered(this.stairX, this.stairY)) { this.descendTicks = 0; return true; }
    return false;
  }

  private stairX = 0;
  private stairY = 0;

  // ===========================================================================
  // Son Direniş
  // ===========================================================================

  /**
   * GameRoom.checkGameEnd'in takım kaybı anında çağırır (`[coop]`): pencere
   * açıksa ya da şimdi açılabiliyorsa true (yenilgi bekler). `hope`: kaldırılabilir
   * (kanayan) bir insan var mı — yoksa pencere bir şey değiştiremez, hemen biter.
   * Pencerenin son tick'inde ya da kanayan kalmayınca false.
   */
  holdLastStand(hope: boolean): boolean {
    if (this.host.isSolo()) return false;
    if (this.lastStandTicks > 0) {
      this.lastStandTicks -= 1;
      if (this.lastStandTicks > 0 && hope) return true;
      this.lastStandTicks = 0;
      return false;
    }
    if (!hope || this.lastStandsThisFloor >= LAST_STAND_TUNING.perFloor) return false;
    this.lastStandsThisFloor += 1;
    this.lastStandTicks = LAST_STAND_TICKS;
    this.host.announce('Son Direniş: yerdekiler birbirini kaldırabilir!');
    return true;
  }

  /** Takım yeniden ayakta: açık pencere kurtuluşla kapanır. */
  clearLastStand(): void {
    if (this.lastStandTicks <= 0) return;
    this.lastStandTicks = 0;
    this.host.announce('Son Direniş kazanıldı, takım ayakta!');
  }

  /** Son Direniş penceresinde kalan tick (denetim betikleri). */
  getLastStandTicks(): number {
    return this.lastStandTicks;
  }

  /**
   * Oda temizlendi: ruhlar (yerde kanayanlar değil — onları arkadaşı kaldırır)
   * odaya en yakın ayaktaki arkadaşın yanında az canla döner, katın hakkı
   * yettiğince. Haklar bitince ruh sonraki katı ya da totemi bekler.
   */
  private roomReturns(room: DungeonRoom): void {
    this.returnGhostsNear(room.centerX + 0.5, room.centerY + 0.5, 'oda temizlenince');
  }

  /**
   * Sakinlik: ruh varken ayaktakilerin yakınında canlı canavar yoksa (dövüş
   * bitti ama oda sayılmadı — tehlikeye düşmek, temiz koridor) ruh
   * `GHOST_TUNING.calmReturnTicks` sonra yine döner. Aynı hak harcanır.
   */
  private updateGhosts(): void {
    const tick = this.host.getTick();
    if (tick % 10 !== 0) return;
    let ghosts = false;
    for (const p of this.host.players.values()) if (!p.state.alive && p.ghost) { ghosts = true; break; }
    if (!ghosts || this.ghostReturnsLeft <= 0) { this.calmTicks = 0; return; }
    const R2 = GHOST_TUNING.calmRange * GHOST_TUNING.calmRange;
    let calm = true;
    let ax = 0;
    let ay = 0;
    let any = false;
    for (const p of this.host.players.values()) {
      if (!p.state.alive || p.away) continue;
      if (!any) { ax = p.state.position.x; ay = p.state.position.y; any = true; }
      for (const m of this.host.monsters.values()) {
        if (!m.state.alive) continue;
        const dx = m.state.position.x - p.state.position.x;
        const dy = m.state.position.y - p.state.position.y;
        if (dx * dx + dy * dy <= R2) { calm = false; break; }
      }
      if (!calm) break;
    }
    if (!any || !calm) { this.calmTicks = 0; return; }
    this.calmTicks += 10;
    if (this.calmTicks < GHOST_TUNING.calmReturnTicks) return;
    this.calmTicks = 0;
    this.returnGhostsNear(ax, ay, 'ortalık sakinleşince');
  }

  private returnGhostsNear(cx: number, cy: number, why: string): void {
    if (this.host.isSolo() || this.ghostReturnsLeft <= 0) return;
    let anchor: Player | undefined;
    let best = Infinity;
    for (const p of this.host.players.values()) {
      if (!p.state.alive || p.away) continue;
      const dx = p.state.position.x - cx;
      const dy = p.state.position.y - cy;
      const d = dx * dx + dy * dy;
      if (d < best) { best = d; anchor = p; }
    }
    if (!anchor) return;
    const home = this.host.roomAt(anchor.state.position);
    let n = 0;
    for (const p of this.host.players.values()) {
      if (p.state.alive || !p.ghost || this.ghostReturnsLeft <= 0) continue;
      const a = n * 2.1;
      const want = { x: anchor.state.position.x + Math.cos(a) * 0.9, y: anchor.state.position.y + Math.sin(a) * 0.9 };
      const pos = home ? this.host.safePoint(home, want) : anchor.state.position;
      p.returnFromGhost(pos, GHOST_TUNING.returnHp);
      this.ghostReturnsLeft -= 1;
      n++;
      this.host.announce(`${p.state.name} ${why} takıma döndü.`);
    }
  }

  /** Kalan oda-temizliği dönüş hakkı (denetim betikleri). */
  getGhostReturnsLeft(): number {
    return this.ghostReturnsLeft;
  }

  /** Yerdeki oyuncu sürünür (hasar almaz, saldıramaz; işaret koyabilir); ruh süzülür. */
  private crawl(): void {
    const tiles = this.host.getTiles();
    for (const [key, p] of this.host.players) {
      if (p.state.alive || p.away || (!p.canBeRevived() && !p.ghost)) continue;
      const input = this.host.getInput(key);
      if (!input) continue;
      let dx = Number(input.dx) || 0;
      let dy = Number(input.dy) || 0;
      const len = Math.sqrt(dx * dx + dy * dy);
      if (len < 0.1) { p.state.velocity.x = 0; p.state.velocity.y = 0; continue; }
      dx /= len;
      dy /= len;
      const s = p.ghost ? GHOST_TUNING.speed : REVIVE_TUNING.crawlSpeed;
      const nx = p.state.position.x + dx * s;
      const ny = p.state.position.y + dy * s;
      if (!this.blocked(tiles, nx, p.state.position.y)) p.state.position.x = nx;
      if (!this.blocked(tiles, p.state.position.x, ny)) p.state.position.y = ny;
      p.state.velocity.x = dx * s * 20;
      p.state.velocity.y = dy * s * 20;
      if (Math.abs(dx) > Math.abs(dy)) p.state.facing = dx > 0 ? 'right' : 'left';
      else p.state.facing = dy > 0 ? 'down' : 'up';
    }
  }

  private blocked(tiles: TileType[][], x: number, y: number): boolean {
    const r = PLAYER_HALF;
    return solid(tiles[Math.floor(y - r)]?.[Math.floor(x - r)]) || solid(tiles[Math.floor(y - r)]?.[Math.floor(x + r)])
      || solid(tiles[Math.floor(y + r)]?.[Math.floor(x - r)]) || solid(tiles[Math.floor(y + r)]?.[Math.floor(x + r)]);
  }

  /**
   * Canlandırma kanalı. Bir kurtarıcı en yakın yerdekine sayılır; iki kişi aynı
   * anda tutunca kanal hızlanır (Omuz Omuza). Kimsenin başında durmadığı
   * yerdekinin ilerlemesi yavaşça söner. Tek kişide kapalı.
   */
  updateRevives(): void {
    if (this.host.isSolo() || isArenaMode(this.host.getMode())) return; // [training] [duel]
    this.updateGhosts();
    const R2 = REVIVE_TUNING.radius * REVIVE_TUNING.radius;
    const count = this.reviveCount;
    const first = this.reviveFirst;
    const second = this.reviveSecond;
    count.clear();
    first.clear();
    second.clear();
    // Son Direniş: yerde kanayan insan da yanındaki yerdekini kaldırabilir (yavaş).
    const lastStand = this.lastStandTicks > 0;
    const liveHeld = this.reviveLiveHeld;
    liveHeld.clear();
    for (const [key, p] of this.host.players) {
      if (p.away) continue;
      const crawling = !p.state.alive;
      if (crawling && !(lastStand && !p.state.isBot && p.canBeRevived())) continue;
      const input = this.host.getInput(key);
      if (!(input?.interactHeld ?? input?.interact)) continue;
      let target: Player | undefined;
      let best = R2;
      for (const d of this.host.players.values()) {
        if (d === p || d.state.alive || !d.canBeRevived()) continue;
        const dx = p.state.position.x - d.state.position.x;
        const dy = p.state.position.y - d.state.position.y;
        const dd = dx * dx + dy * dy;
        if (dd <= best) { best = dd; target = d; }
      }
      if (!target) continue;
      const id = target.state.id;
      const n = (count.get(id) ?? 0) + 1;
      count.set(id, n);
      if (!crawling) liveHeld.add(id);
      if (n === 1) first.set(id, p);
      else if (n === 2) second.set(id, p);
    }
    for (const d of this.host.players.values()) {
      const id = d.state.id;
      const n = count.get(id) ?? 0;
      if (n === 0) {
        d.decayReviveChannel();
        this.reviveAcc.delete(id);
        continue;
      }
      const speeds = REVIVE_TUNING.speedByRevivers;
      const speed = speeds[Math.min(n, speeds.length - 1)] * (liveHeld.has(id) ? 1 : LAST_STAND_TUNING.downedReviveMult);
      let acc = (this.reviveAcc.get(id) ?? 0) + speed;
      let done = false;
      while (acc >= 1 && !done) {
        acc -= 1;
        done = d.tickReviveChannel();
      }
      this.reviveAcc.set(id, done ? 0 : acc);
      if (!done) continue;
      d.revive();
      this.reviveAcc.delete(id);
      const a = first.get(id) as Player;
      const b = second.get(id);
      this.host.creditRevive(a);
      this.stat(a.state.id).revives += 1;
      if (b) {
        this.stat(b.state.id).reviveAssists += 1;
        this.host.announce(`${a.state.name} ve ${b.state.name}, ${d.state.name} oyuncusunu birlikte canlandırdı!`);
        if (this.enabled()) this.synergy('omuz_omuza', a, b, d.state.position.x, d.state.position.y, 1.5);
      } else {
        this.host.announce(`${a.state.name}, ${d.state.name} oyuncusunu canlandırdı!`);
      }
    }
  }

  // ===========================================================================
  // Ganimet
  // ===========================================================================

  /** Altın takıma eşit bölünür: toplayanın kazandığı paylaştırılır. */
  onLootPicked(picker: Player, item: LootState, goldBefore: number): void {
    if (item.type !== 'gold' || !this.enabled()) return;
    const gained = picker.state.gold - goldBefore;
    const n = this.host.players.size;
    const share = Math.floor(gained / n);
    if (share <= 0) return;
    for (const p of this.host.players.values()) {
      if (p === picker) continue;
      p.state.gold += share;
      p.state.goldCollected += share;
      p.state.score += share;
      picker.state.gold -= share;
      picker.state.goldCollected -= share;
      picker.state.score -= share;
    }
  }

  /** Yeni düşen silahlar: tek hak sahibi varsa ona ayrılır, birden çoksa zar. */
  private scanLoot(tick: number): void {
    for (const item of this.host.loot.values()) {
      if (item.type !== 'weapon' || !item.weaponId || this.seenLoot.has(item.id)) continue;
      this.seenLoot.add(item.id);
      const def = WEAPON_BY_ID[item.weaponId];
      if (!def) continue;
      const eligible: string[] = [];
      for (const p of this.host.players.values()) if (p.state.class === def.class && p.getWeapon().id !== def.id) eligible.push(p.state.id);
      if (eligible.length === 1) {
        this.claims = this.claims.concat({ lootId: item.id, owner: eligible[0], until: tick + LOOT_TUNING.claimTicks });
      } else if (eligible.length >= 2) {
        const choices: Record<string, 0 | 1 | 2> = {};
        for (const id of eligible) choices[id] = 0;
        this.rolls = this.rolls.concat({
          id: ++this.rollSeq, lootId: item.id, weaponId: def.id, choices, until: tick + LOOT_TUNING.rollTicks, winner: '', roll: 0,
        });
      }
    }
    if (this.claims.length > 0) {
      const kept = this.claims.filter((c) => c.until > tick && this.host.loot.has(c.lootId));
      if (kept.length !== this.claims.length) this.claims = kept;
    }
  }

  private chooseRoll(player: Player, id: unknown, need: boolean): boolean {
    const roll = this.rolls.find((r) => r.id === id);
    if (!roll || roll.winner || roll.roll !== 0) return false;
    if (!(player.state.id in roll.choices) || roll.choices[player.state.id] !== 0) return false;
    roll.choices = { ...roll.choices, [player.state.id]: need ? 1 : 2 };
    this.rolls = this.rolls.slice();
    return true;
  }

  private updateRolls(tick: number): void {
    if (this.rolls.length === 0) return;
    let changed = false;
    for (const roll of this.rolls) {
      if (roll.roll !== 0 || roll.winner === '-') continue;
      // Bots decide after a moment: need if it beats what they carry.
      if (tick + LOOT_TUNING.rollTicks - roll.until >= 20) {
        for (const id in roll.choices) {
          if (roll.choices[id] !== 0) continue;
          const p = this.find(id);
          if (!p?.state.isBot) continue;
          const def = WEAPON_BY_ID[roll.weaponId];
          const better = def && RARITY_RANK[def.rarity] > RARITY_RANK[p.getWeapon().rarity];
          roll.choices = { ...roll.choices, [id]: better ? 1 : 2 };
          changed = true;
        }
      }
      let open = 0;
      for (const id in roll.choices) if (roll.choices[id] === 0) open++;
      if (open > 0 && tick < roll.until) continue;
      // Resolve: everyone who said "İhtiyaç" rolls 1-100; the highest takes it.
      let best = 0;
      let winner = '';
      for (const id in roll.choices) {
        if (roll.choices[id] !== 1) continue;
        const r = 1 + Math.floor(Math.random() * 100);
        if (r > best) { best = r; winner = id; }
      }
      changed = true;
      const name = WEAPON_BY_ID[roll.weaponId]?.name ?? 'Silah';
      if (winner) {
        roll.winner = winner;
        roll.roll = best;
        roll.until = tick + 50;
        this.claims = this.claims.filter((c) => c.lootId !== roll.lootId)
          .concat({ lootId: roll.lootId, owner: winner, until: tick + LOOT_TUNING.winTicks });
        this.host.announce(`${this.find(winner)?.state.name ?? '?'} zarı kazandı: ${name} (${best}).`);
      } else {
        roll.winner = '-';
        roll.roll = -1;
        roll.until = tick + 30;
        this.host.announce(`Herkes pas geçti: ${name} serbest.`);
      }
    }
    const kept = this.rolls.filter((r) => r.roll === 0 || r.until > tick);
    if (changed || kept.length !== this.rolls.length) this.rolls = kept.map((r) => ({ ...r }));
  }

  /** Bu oyuncu bu silahı alabilir mi (zar sürüyorsa kimse, ayrılmışsa yalnız sahibi). */
  mayTakeLoot(player: Player, lootId: string): boolean {
    if (this.rolls.length === 0 && this.claims.length === 0) return true;
    const tick = this.host.getTick();
    for (const r of this.rolls) if (r.lootId === lootId && r.roll === 0) return false;
    for (const c of this.claims) if (c.lootId === lootId && c.until > tick && c.owner !== player.state.id) return false;
    return true;
  }

  // ===========================================================================
  // Takım ödülü oylaması
  // ===========================================================================

  private castVote(player: Player, id: unknown, option: unknown): boolean {
    const v = this.vote;
    if (!v || v.id !== id || v.result >= 0) return false;
    if (typeof option !== 'number' || !Number.isInteger(option) || option < 0 || option >= v.options.length) return false;
    v.votes = { ...v.votes, [player.state.id]: option };
    this.vote = { ...v };
    return true;
  }

  private updateVote(tick: number): void {
    const v = this.vote;
    if (!v) return;
    if (v.result >= 0) {
      if (tick >= v.until) this.vote = undefined;
      return;
    }
    // Bots follow the humans; with nobody hurt they take the purse, hurt they take the spring.
    if (tick + TEAM_REWARD_TUNING.voteTicks - v.until >= 40) {
      let botPick = -1;
      for (const id in v.votes) { const p = this.find(id); if (p && !p.state.isBot) { botPick = v.votes[id]; break; } }
      if (botPick < 0) {
        let hp = 0; let max = 0;
        for (const p of this.host.players.values()) { hp += p.state.hp; max += p.state.maxHp; }
        botPick = hp / Math.max(1, max) < 0.6 ? TEAM_REWARD_IDS.indexOf('pinar') : 0;
      }
      let changed = false;
      const votes = { ...v.votes };
      for (const p of this.host.players.values()) {
        if (!p.state.isBot || p.state.id in votes) continue;
        votes[p.state.id] = botPick;
        changed = true;
      }
      if (changed) { v.votes = votes; this.vote = { ...v }; }
    }
    const cur = this.vote as TeamVoteState;
    let voters = 0;
    for (const p of this.host.players.values()) if (p.state.id in cur.votes) voters++;
    if (voters < this.host.players.size && tick < cur.until) return;
    // Tally; a tie goes to the earlier option.
    const tally = [0, 0, 0, 0];
    for (const id in cur.votes) tally[cur.votes[id]] = (tally[cur.votes[id]] ?? 0) + 1;
    let result = 0;
    for (let i = 1; i < cur.options.length; i++) if (tally[i] > tally[result]) result = i;
    this.vote = { ...cur, result, until: tick + 60 };
    this.applyReward(result);
  }

  private applyReward(index: number): void {
    const id = TEAM_REWARD_IDS[index] ?? 'kese';
    const T = TEAM_REWARD_TUNING;
    for (const p of this.host.players.values()) {
      if (id === 'kese') {
        const gold = Math.round(this.host.goldValue() * T.goldMult);
        p.state.gold += gold;
        p.state.score += gold;
      } else if (id === 'pinar') {
        if (!p.state.alive) continue;
        this.host.skills.healPlayer(p, p.state.maxHp - p.state.hp, p.state.id);
        p.state.mana = p.state.maxMana;
        p.grantBarrier(Math.round(p.state.maxHp * T.barrierFrac), T.barrierTicks);
      } else {
        this.host.giveXp(p, T.xpBase + this.host.getFloor() * T.xpPerFloor);
      }
    }
    this.host.announce(`Takım ödülü: ${TEAM_REWARD_INFO[id].name}.`);
  }

  // ===========================================================================
  // Takım odaları
  // ===========================================================================

  private placeCoopRooms(): void {
    if (Math.random() >= COOP_ROOM_TUNING.chance) return;
    const party = this.host.players.size;
    const want = party >= 3 && this.host.getFloor() >= 5 ? 2 : 1;
    const candidates = this.host.getRooms().filter((r) => r.category === 'normal' && !r.isStartRoom && !r.isBossRoom
      && r.width >= COOP_ROOM_TUNING.minSize && r.height >= COOP_ROOM_TUNING.minSize && r.monsterIds.length > 0);
    for (let n = 0; n < want && candidates.length > 0; n++) {
      const i = Math.floor(Math.random() * candidates.length);
      const room = candidates.splice(i, 1)[0];
      const placed = this.placeIn(room, COOP_ROOM_KINDS[Math.floor(Math.random() * COOP_ROOM_KINDS.length)]);
      if (!placed) n--;
      if (candidates.length === 0) break;
    }
  }

  /** Bir odaya takım odası kur: iki uzak karo + ortada sandık. Denetim betiği de çağırır. */
  placeIn(room: DungeonRoom, kind: (typeof COOP_ROOM_KINDS)[number]): CoopRoomState | null {
    const list = this.host.spawnTiles(room.id);
    const tiles = this.host.getTiles();
    if (!list || list.length < 8) return null;
    const cx = room.centerX;
    const cy = room.centerY;
    // Two tiles far apart, both away from the walls (a full ring of floor around them).
    let bx0 = -1; let by0 = -1; let bx1 = -1; let by1 = -1; let best = 0;
    const open = (x: number, y: number): boolean => {
      for (let yy = y - 1; yy <= y + 1; yy++) for (let xx = x - 1; xx <= x + 1; xx++) if (solid(tiles[yy]?.[xx]) || tiles[yy]?.[xx] === 'lava') return false;
      // Keep stones and levers clear of the stairs and chests: a lever beside the
      // stairs would take every interact press and the party could never descend.
      for (let yy = y - 3; yy <= y + 3; yy++) for (let xx = x - 3; xx <= x + 3; xx++) {
        const t = tiles[yy]?.[xx];
        if (t === 'stairs' || t === 'chest') return false;
      }
      return tiles[y]?.[x] === 'floor';
    };
    for (let i = 0; i < list.length; i += 2) {
      const x0 = list[i]; const y0 = list[i + 1];
      if (!open(x0, y0) || (x0 === cx && y0 === cy)) continue;
      for (let j = i + 2; j < list.length; j += 2) {
        const x1 = list[j]; const y1 = list[j + 1];
        const d = (x1 - x0) * (x1 - x0) + (y1 - y0) * (y1 - y0);
        if (d <= best || !open(x1, y1)) continue;
        best = d; bx0 = x0; by0 = y0; bx1 = x1; by1 = y1;
      }
    }
    if (bx0 < 0 || best < COOP_ROOM_TUNING.minApart * COOP_ROOM_TUNING.minApart) return null;
    // The longest pair hugs the corners; pull both a quarter of the way in so they read as a pair.
    const pull = (a: number, b: number): number => Math.round(a + (b - a) * 0.18);
    let ax = pull(bx0, bx1); let ay = pull(by0, by1);
    let bx = pull(bx1, bx0); let by = pull(by1, by0);
    if (!open(ax, ay)) { ax = bx0; ay = by0; }
    if (!open(bx, by)) { bx = bx1; by = by1; }
    const chest = this.host.safePoint(room, { x: cx + 0.5, y: cy + 0.5 });
    const state: CoopRoomState = {
      roomId: room.id, kind, pts: [ax, ay, bx, by],
      cx: Math.floor(chest.x), cy: Math.floor(chest.y),
      status: room.cleared ? COOP_ROOM_READY : COOP_ROOM_DORMANT,
      prog: 0,
      need: kind === 'twin' ? COOP_ROOM_TUNING.twinHoldTicks : COOP_ROOM_TUNING.syncRounds,
      mask: 0,
    };
    this.rooms = this.rooms.concat(state);
    return state;
  }

  private updateRooms(tick: number): void {
    for (const cr of this.rooms) {
      if (cr.status !== COOP_ROOM_READY) continue;
      if (cr.kind === 'twin') {
        let mask = 0;
        for (const p of this.host.players.values()) {
          if (!p.state.alive) continue;
          const fx = footTileX(p.state.position);
          const fy = footTileY(p.state.position);
          if (fx === cr.pts[0] && fy === cr.pts[1]) mask |= 1;
          if (fx === cr.pts[2] && fy === cr.pts[3]) mask |= 2;
        }
        const prog = mask === 3 ? cr.prog + 1 : Math.max(0, cr.prog - COOP_ROOM_TUNING.twinDecay);
        if (mask !== cr.mask || prog !== cr.prog) {
          const next = { ...cr, mask, prog };
          this.replaceRoom(cr, next);
          if (prog >= cr.need) this.winRoom(next);
        }
      } else {
        const pulls = this.pullTicks.get(cr.roomId);
        if (cr.mask !== 0 && pulls) {
          let mask = cr.mask;
          if ((mask & 1) && tick - pulls[0] > COOP_ROOM_TUNING.syncWindowTicks) mask &= ~1;
          if ((mask & 2) && tick - pulls[1] > COOP_ROOM_TUNING.syncWindowTicks) mask &= ~2;
          if (mask !== cr.mask) this.replaceRoom(cr, { ...cr, mask });
        }
      }
    }
  }

  private replaceRoom(prev: CoopRoomState, next: CoopRoomState): void {
    this.rooms = this.rooms.map((r) => (r === prev ? next : r));
  }

  /** R: Eş Kollar'ın kolu. Basışı tüketirse true. */
  interact(player: Player): boolean {
    if (!this.enabled() || this.rooms.length === 0) return false;
    const fx = player.state.position.x + FOOT_DX;
    const fy = player.state.position.y + FOOT_DY;
    const tick = this.host.getTick();
    const R2 = COOP_ROOM_TUNING.interactRadius * COOP_ROOM_TUNING.interactRadius;
    for (const cr of this.rooms) {
      if (cr.kind !== 'sync' || cr.status !== COOP_ROOM_READY) continue;
      for (let i = 0; i < 2; i++) {
        const dx = fx - (cr.pts[i * 2] + 0.5);
        const dy = fy - (cr.pts[i * 2 + 1] + 0.5);
        if (dx * dx + dy * dy > R2) continue;
        let pulls = this.pullTicks.get(cr.roomId);
        if (!pulls) { pulls = [-999, -999]; this.pullTicks.set(cr.roomId, pulls); }
        pulls[i] = tick;
        const other = 1 - i;
        if (tick - pulls[other] <= COOP_ROOM_TUNING.syncWindowTicks) {
          pulls[0] = -999;
          pulls[1] = -999;
          const next = { ...cr, prog: cr.prog + 1, mask: 0 };
          this.replaceRoom(cr, next);
          if (next.prog >= next.need) this.winRoom(next);
        } else {
          this.replaceRoom(cr, { ...cr, mask: cr.mask | (1 << i) });
        }
        return true;
      }
    }
    return false;
  }

  private winRoom(cr: CoopRoomState): void {
    const done = { ...cr, status: COOP_ROOM_DONE as typeof COOP_ROOM_DONE, mask: 3 };
    this.replaceRoom(cr, done);
    this.coopRoomsDone += 1;
    const T = COOP_ROOM_TUNING;
    const pos = { x: cr.cx, y: cr.cy };
    const gold = Math.round(this.host.goldValue() * T.rewardGoldMult);
    for (let i = 0; i < T.rewardPiles; i++) {
      const a = (i / T.rewardPiles) * Math.PI * 2;
      this.host.spawnLoot('gold', { x: pos.x + Math.cos(a) * 0.8, y: pos.y + Math.sin(a) * 0.8 }, gold);
    }
    if (Math.random() < T.rewardWeaponChance) this.host.dropWeapon({ x: pos.x, y: pos.y + 1 });
    for (const p of this.host.players.values()) this.host.giveXp(p, T.rewardXp + this.host.getFloor() * 4);
    this.host.announce(`${COOP_ROOM_INFO[cr.kind].name} açıldı: takım ödülü!`);
    this.goalProgress('coop_room');
  }

  /**
   * Bot görevi: bir insan bir taşın / kolun başındayken öteki boştaysa, ona en
   * yakın bot öbürüne gider; Eş Kollar'da insan çekince aynı anda çeker.
   * Dönüş: [ayak karosu x, y, R basılsın mı] ya da null.
   */
  botDuty(bot: Player): { x: number; y: number; interact: boolean } | null {
    if (this.rooms.length === 0 || !bot.state.alive) return null;
    for (const cr of this.rooms) {
      if (cr.status !== COOP_ROOM_READY) continue;
      // Which point has a human at it?
      let humanAt = -1;
      for (const p of this.host.players.values()) {
        if (p.state.isBot || !p.state.alive) continue;
        const fx = p.state.position.x + FOOT_DX;
        const fy = p.state.position.y + FOOT_DY;
        for (let i = 0; i < 2; i++) {
          const dx = fx - (cr.pts[i * 2] + 0.5);
          const dy = fy - (cr.pts[i * 2 + 1] + 0.5);
          if (dx * dx + dy * dy <= 2.2 * 2.2) { humanAt = humanAt === -1 ? i : humanAt === i ? i : 2; }
        }
      }
      if (humanAt < 0 || humanAt === 2) continue;
      const other = 1 - humanAt;
      const tx = cr.pts[other * 2];
      const ty = cr.pts[other * 2 + 1];
      // The nearest living bot takes the job.
      let chosen: Player | undefined;
      let best = Infinity;
      for (const p of this.host.players.values()) {
        if (!p.state.isBot || !p.state.alive) continue;
        const dx = p.state.position.x + FOOT_DX - (tx + 0.5);
        const dy = p.state.position.y + FOOT_DY - (ty + 0.5);
        const d = dx * dx + dy * dy;
        if (d < best) { best = d; chosen = p; }
      }
      if (chosen !== bot) continue;
      let interact = false;
      if (cr.kind === 'sync') {
        const pulls = this.pullTicks.get(cr.roomId);
        const near = best <= COOP_ROOM_TUNING.interactRadius * COOP_ROOM_TUNING.interactRadius * 0.8;
        interact = near && pulls !== undefined && (cr.mask & (1 << humanAt)) !== 0
          && this.host.getTick() - pulls[humanAt] <= COOP_ROOM_TUNING.syncWindowTicks;
      }
      return { x: tx, y: ty, interact };
    }
    return null;
  }

  // ===========================================================================
  // Sefer sonu
  // ===========================================================================

  summary(players: readonly PlayerRunStats[]): CoopRunSummary | undefined {
    if (players.length < COOP_MIN_PARTY) return undefined;
    const stats: CoopPlayerStats[] = players.map((s) => {
      const c = this.stat(s.playerId);
      return {
        playerId: s.playerId, name: s.name, ...c,
        damageTaken: s.damageTaken, healingDone: s.healingDone, goldCollected: s.goldCollected,
        damageDealt: s.damageDealt, kills: s.kills,
      };
    });
    let synergies = 0;
    let top: SynergyId | undefined;
    let topN = 0;
    for (const [id, n] of this.synergyCount) {
      synergies += n;
      if (n > topN) { topN = n; top = id; }
    }
    let pings = 0;
    for (const s of stats) pings += s.pings;
    return {
      awards: computeTeamAwards(stats),
      synergies,
      goalsDone: this.goalsDone,
      goalsTotal: this.goalsTotal,
      coopRooms: this.coopRoomsDone,
      pings,
      topSynergy: top,
    };
  }

  /** Denetim: bir oyuncunun sayaçları. */
  countersOf(id: string): Readonly<Counters> {
    return this.stat(id);
  }
}
