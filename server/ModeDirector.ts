// ==========================================
// Dungeon Mates — ModeDirector
//
// Moda özel sunucu kuralları, GameRoom'dan ayrı tutulur:
//   Kuşatma     : meydanı kurar, dalgaları işaretle doğurur, elit/boss dalgaları,
//                 XP taşları, dalga sonu iyileşme ve kalkış, zafer.
//   Hız Koşusu  : geri sayan saat, oda / kat bonusları, ara zamanlar, süre bitimi.
//   Lanetli Sefer: seçili lanetlerin çarpanları (yeni canavarlara bir kez uygulanır).
//
// GameRoom bu sınıfa yalnız birkaç kancayla bağlanır (update, onRoomCleared,
// onFloorComplete, onMonsterKilled, mult) ve durumu yayınına ekler. Sayılar
// shared/horde.ts, shared/time-rush.ts, shared/curses.ts'te.
// ==========================================

import type { Monster } from './entities/Monster';
import type { Player } from './entities/Player';
import {
  type DungeonRoom, type GameModeId, type MonsterType, type TileType, type Vec2,
  type HordeState, type HordeTelegraph, type HordeGem, type TimeRushState, type ModeResult,
  type RunEventPayload, type CurseLoadout, type TimeRushBonusReason,
  MONSTER_POOL_BY_FLOOR, MONSTER_STATS, composePack, canBeElite, TICK_RATE,
  HORDE_WAVES, HORDE_WAVE_TICKS, HORDE_BREAK_TICKS, HORDE_FIRST_BREAK_TICKS, HORDE_TELEGRAPH_TICKS,
  HORDE_BURSTS, HORDE_BURST_TICKS, HORDE_MAX_ALIVE, HORDE_SPAWN_MIN_DIST, HORDE_HP_SCALE, HORDE_ATTACK_SCALE,
  HORDE_BOSS_HP_MULT, HORDE_WAVE_HEAL, HORDE_REVIVE_HP, HORDE_GEM_XP_MULT, HORDE_GEM_MAGNET, HORDE_GEM_PICKUP,
  HORDE_GEM_SPEED, HORDE_GEM_CAP, HORDE_ARENA_W, HORDE_ARENA_H,
  hordeTier, hordeWaveCount, hordeEliteCount, hordeBossFor,
  TIMERUSH_START_SEC, TIMERUSH_MAX_SEC, TIMERUSH_ROOM_BONUS_SEC, TIMERUSH_FAST_CLEAR_SEC, TIMERUSH_FAST_BONUS_SEC,
  TIMERUSH_NOHIT_BONUS_SEC, TIMERUSH_FLOOR_BONUS_SEC, TIMERUSH_BONUS_LABEL,
  curseMults, heatOf, sanitizeCurses, type CurseMults, MONSTER_NAMES, bossLore,
} from '../shared/types';
import { FLOOR_CONFIG } from './dungeon/DungeonGenerator';

export type ModeHost = {
  monsters: Map<string, Monster>;
  players: Map<string, Player>;
  getMode(): GameModeId;
  getTick(): number;
  getRooms(): DungeonRoom[];
  spawnMonster(type: MonsterType, pos: Vec2, room: DungeonRoom): Monster;
  spawnPoint(room: DungeonRoom): Vec2;
  setFloorScaling(hp: number, attack: number): void;
  giveXp(player: Player, amount: number): void;
  revivePlayer(player: Player, hpFrac: number): void;
  emit(e: RunEventPayload): void;
  endRun(outcome: 'victory' | 'defeat'): void;
};

/** Çarpan türleri: GameRoom bunları olay çarpanlarıyla birlikte okur. */
export type RunMultKind = 'gold' | 'potion' | 'potionDrop' | 'eliteChance' | 'xp' | 'floorHeal';

type HordeRun = {
  wave: number;
  phase: HordeState['phase'];
  nextTick: number;
  toSpawn: number;
  elitesLeft: number;
  bossPending: MonsterType | null;
  perBurst: number;
  burstTick: number;
  telegraphs: Array<HordeTelegraph & { type: MonsterType }>;
  waveIds: Set<string>;
  kills: number;
  wavesCleared: number;
  startTick: number;
  endTick: number;
  gems: HordeGem[];
  gemSeq: number;
  bossWave: boolean;
};

type RushRun = {
  remaining: number;
  elapsed: number;
  splits: number[];
  lastBonus: TimeRushState['lastBonus'];
  rooms: Map<number, { lockTick: number; damage: number }>;
  timedOut: boolean;
};

const XP_SCALE: Record<number, number> = { 1: 1.0, 2: 0.75, 3: 0.6, 4: 0.5 };

export class ModeDirector {
  private readonly host: ModeHost;
  private curses: CurseLoadout = {};
  private mults: CurseMults = curseMults({});
  private horde: HordeRun | null = null;
  private rush: RushRun | null = null;
  /** Lanet çarpanları uygulanmış canavarlar (her biri bir kez). */
  private tagged = new WeakSet<Monster>();
  /** Kuşatma canavarları: her tick oyunculara yönlendirilir. */
  private hordeMonsters = new WeakSet<Monster>();
  private readonly _telegraphOut: HordeTelegraph[] = [];

  constructor(host: ModeHost) {
    this.host = host;
  }

  // ---------- Ayarlar ----------

  setCurses(raw: unknown): CurseLoadout {
    this.curses = sanitizeCurses(raw);
    return this.curses;
  }

  getCurses(): CurseLoadout {
    return this.curses;
  }

  private get mode(): GameModeId {
    return this.host.getMode();
  }

  heat(): number {
    return this.mode === 'cursed' ? heatOf(this.curses) : 0;
  }

  /** Seferin başında: önceki seferin her şeyi silinir. */
  reset(): void {
    const tick = this.host.getTick();
    this.mults = curseMults(this.mode === 'cursed' ? this.curses : {});
    this.tagged = new WeakSet();
    this.hordeMonsters = new WeakSet();
    this.horde = null;
    this.rush = null;
    if (this.mode === 'horde') {
      // DM_HORDE_WAVE=n (yalnız geliştirme): kuşatma n. dalgadan başlar — geç dalga ölçümü için.
      const devWave = process.env.NODE_ENV === 'production' ? 0 : Math.max(0, Math.min(HORDE_WAVES, Math.floor(Number(process.env.DM_HORDE_WAVE) || 0)));
      this.horde = {
        wave: Math.max(0, devWave - 1), phase: 'break', nextTick: tick + (devWave > 0 ? TICK_RATE * 2 : HORDE_FIRST_BREAK_TICKS), toSpawn: 0, elitesLeft: 0,
        bossPending: null, perBurst: 0, burstTick: 0, telegraphs: [], waveIds: new Set(), kills: 0,
        wavesCleared: 0, startTick: tick, endTick: 0, gems: [], gemSeq: 0, bossWave: false,
      };
    } else if (this.mode === 'timerush') {
      this.rush = {
        remaining: TIMERUSH_START_SEC * TICK_RATE, elapsed: 0, splits: [], lastBonus: null,
        rooms: new Map(), timedOut: false,
      };
    }
  }

  // ---------- Kuşatma meydanı ----------

  /**
   * Kuşatma'nın tek büyük meydanı: sekizgen köşeli bir salon, simetrik sütun
   * kümeleri. Tek oda, başlangıç odası (temizlenmiş sayılır: oda kilidi ve
   * temizleme kuralları burada işlemez, dalgaları bu sınıf yönetir).
   */
  buildHordeArena(): { tiles: TileType[][]; rooms: DungeonRoom[]; width: number; height: number } {
    const w = HORDE_ARENA_W;
    const h = HORDE_ARENA_H;
    const tiles: TileType[][] = [];
    for (let y = 0; y < h; y++) {
      const row: TileType[] = [];
      for (let x = 0; x < w; x++) row.push('void');
      tiles.push(row);
    }
    const x0 = 2; const y0 = 2; const x1 = w - 3; const y1 = h - 3;
    const cut = 5;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = Math.min(x - x0, x1 - x);
        const dy = Math.min(y - y0, y1 - y);
        if (dx + dy < cut) continue; // sekizgen köşe
        tiles[y][x] = 'floor';
      }
    }
    // Sütun kümeleri: kaçarken etrafından dolaşılacak siper.
    const cx = Math.floor(w / 2);
    const cy = Math.floor(h / 2);
    const pillars: Array<[number, number]> = [
      [cx - 11, cy - 6], [cx + 10, cy - 6], [cx - 11, cy + 5], [cx + 10, cy + 5],
      [cx - 1, cy - 9], [cx - 1, cy + 8],
    ];
    for (const [px, py] of pillars) {
      for (let y = py; y < py + 2; y++) for (let x = px; x < px + 2; x++) tiles[y][x] = 'wall';
    }
    // Zemine komşu boşluk duvar olur (üreticinin placeWalls'ı gibi).
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (tiles[y][x] !== 'void') continue;
        let near = false;
        for (let dy = -1; dy <= 1 && !near; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (tiles[y + dy]?.[x + dx] === 'floor') { near = true; break; }
          }
        }
        if (near) tiles[y][x] = 'wall';
      }
    }
    const room: DungeonRoom = {
      id: 0, x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1, centerX: cx, centerY: cy,
      isBossRoom: false, isStartRoom: true, category: 'start', cleared: true, locked: false,
      wavesRemaining: 0, monsterIds: [],
    };
    return { tiles, rooms: [room], width: w, height: h };
  }

  /** Kuşatma: o anki dalganın tema katı (olay bedelleri ve altın için). */
  hordeTierNow(): number {
    return this.horde ? hordeTier(Math.max(1, this.horde.wave)) : 1;
  }

  // ---------- Kancalar ----------

  /** Kat üretildikten sonra: lanetin ek dalgası, Hız Koşusu oda izleri. */
  onFloorGenerated(): void {
    if (this.mode === 'cursed' && this.mults.extraWaves > 0) {
      for (const room of this.host.getRooms()) {
        if (room.isBossRoom || room.category !== 'normal') continue;
        room.wavesRemaining += this.mults.extraWaves;
      }
    }
    if (this.rush) this.rush.rooms.clear();
    if (this.horde) this.host.setFloorScaling(
      FLOOR_CONFIG[1].hpMultiplier * HORDE_HP_SCALE, FLOOR_CONFIG[1].attackMultiplier * HORDE_ATTACK_SCALE,
    );
  }

  /** Her oyun tick'inde (oyun döngüsünün ortasında, canavarlardan sonra). */
  update(): void {
    if (this.mode === 'cursed') this.applyCurses();
    if (this.horde) this.tickHorde(this.horde);
    if (this.rush) this.tickRush(this.rush);
  }

  onMonsterKilled(monster: Monster): void {
    const h = this.horde;
    if (!h) return;
    h.kills += 1;
    h.waveIds.delete(monster.state.id);
    const base = MONSTER_STATS[monster.state.type]?.xp ?? 1;
    const v = Math.max(1, Math.round(base * (monster.state.isElite ? 3 : 1) * HORDE_GEM_XP_MULT));
    this.dropGem(h, monster.state.position.x, monster.state.position.y, v);
  }

  onRoomCleared(room: DungeonRoom): void {
    const r = this.rush;
    if (!r || room.isStartRoom) return;
    const tick = this.host.getTick();
    let sec = TIMERUSH_ROOM_BONUS_SEC;
    let reason: TimeRushBonusReason = 'room';
    const parts: string[] = [];
    const track = r.rooms.get(room.id);
    if (track) {
      if (tick - track.lockTick <= TIMERUSH_FAST_CLEAR_SEC * TICK_RATE) {
        sec += TIMERUSH_FAST_BONUS_SEC;
        reason = 'fast';
        parts.push(TIMERUSH_BONUS_LABEL.fast);
      }
      if (this.partyDamage() <= track.damage) {
        sec += TIMERUSH_NOHIT_BONUS_SEC;
        if (reason === 'room') reason = 'nohit';
        parts.push(TIMERUSH_BONUS_LABEL.nohit);
      }
      r.rooms.delete(room.id);
    }
    this.addTime(sec, reason, parts.length > 0 ? parts.join(' · ') : TIMERUSH_BONUS_LABEL.room);
  }

  /** Bir kat bitti (kat geçişi ya da son kat zaferi): ara zaman. */
  onFloorComplete(floor: number): void {
    const r = this.rush;
    if (!r) return;
    r.splits.push(r.elapsed);
    this.host.emit({
      kind: 'rush_split', title: `Kat ${floor} Bitti`, tone: 'info', major: false,
      value: Math.round((r.elapsed / TICK_RATE) * 1000),
    });
    this.addTime(TIMERUSH_FLOOR_BONUS_SEC, 'floor', TIMERUSH_BONUS_LABEL.floor);
  }

  /** Sefer olayı tamamlandı: Hız Koşusu'nda süre ödülü. */
  onEventCompleted(): void {
    if (this.rush) this.addTime(10, 'event', TIMERUSH_BONUS_LABEL.event);
  }

  /** Lanet çarpanı (lanet yoksa 1). */
  mult(kind: RunMultKind): number {
    if (this.mode !== 'cursed') return 1;
    switch (kind) {
      case 'gold': return this.mults.gold;
      case 'potion': return this.mults.potion;
      case 'eliteChance': return this.mults.eliteChance;
      case 'floorHeal': return this.mults.floorHeal ? 1 : 0;
      default: return 1;
    }
  }

  // ---------- Yayın ----------

  hordeState(): HordeState | undefined {
    const h = this.horde;
    if (!h) return undefined;
    const out = this._telegraphOut;
    out.length = 0;
    for (const t of h.telegraphs) out.push({ x: t.x, y: t.y, t: t.t, elite: t.elite, boss: t.boss });
    let alive = 0;
    for (const id of h.waveIds) if (this.host.monsters.get(id)?.state.alive) alive++;
    return {
      wave: h.wave, waves: HORDE_WAVES, phase: h.phase, nextTick: h.nextTick,
      remaining: alive + h.toSpawn + h.telegraphs.length, alive, kills: h.kills,
      telegraphs: out, gems: h.gems, bossWave: h.bossWave, startTick: h.startTick,
    };
  }

  rushState(): TimeRushState | undefined {
    const r = this.rush;
    if (!r) return undefined;
    return { remaining: r.remaining, elapsed: r.elapsed, splits: r.splits, lastBonus: r.lastBonus };
  }

  cursesForState(): CurseLoadout | undefined {
    return this.mode === 'cursed' ? this.curses : undefined;
  }

  partyFacts(): { hordeWaves?: number; heat?: number } {
    return {
      hordeWaves: this.horde ? this.horde.wavesCleared : undefined,
      heat: this.mode === 'cursed' ? this.heat() : undefined,
    };
  }

  result(): ModeResult | undefined {
    const tick = this.host.getTick();
    if (this.horde) {
      const h = this.horde;
      const end = h.endTick || tick;
      return {
        kind: 'horde', waves: h.wave, wavesCleared: h.wavesCleared, kills: h.kills,
        timeSec: Math.round((end - h.startTick) / TICK_RATE), won: h.phase === 'won',
      };
    }
    if (this.rush) {
      const r = this.rush;
      const ms = (t: number): number => Math.round((t / TICK_RATE) * 1000);
      return {
        kind: 'timerush', timeMs: ms(r.elapsed), splitsMs: r.splits.map(ms),
        remainingMs: ms(Math.max(0, r.remaining)), timedOut: r.timedOut,
      };
    }
    if (this.mode === 'cursed') return { kind: 'cursed', heat: this.heat(), curses: { ...this.curses } };
    return undefined;
  }

  // ---------- İç işler ----------

  private partyDamage(): number {
    let sum = 0;
    for (const p of this.host.players.values()) sum += p.damageTakenTotal;
    return sum;
  }

  private alivePlayers(): Player[] {
    const out: Player[] = [];
    for (const p of this.host.players.values()) if (p.state.alive) out.push(p);
    return out;
  }

  private applyCurses(): void {
    const m = this.mults;
    if (m.monsterHp === 1 && m.monsterDamage === 1 && m.monsterSpeed === 1) return;
    for (const monster of this.host.monsters.values()) {
      if (this.tagged.has(monster)) continue;
      this.tagged.add(monster);
      if (!monster.state.alive) continue;
      const frac = monster.state.maxHp > 0 ? monster.state.hp / monster.state.maxHp : 1;
      monster.state.maxHp = Math.max(1, Math.round(monster.state.maxHp * m.monsterHp));
      monster.state.hp = Math.max(1, Math.round(monster.state.maxHp * frac));
      monster.scaledAttack = Math.max(1, Math.round(monster.scaledAttack * m.monsterDamage));
      monster.floorSpeedMultiplier *= m.monsterSpeed;
    }
  }

  private addTime(sec: number, reason: TimeRushBonusReason, text: string): void {
    const r = this.rush;
    if (!r || r.timedOut) return;
    r.remaining = Math.min(TIMERUSH_MAX_SEC * TICK_RATE, r.remaining + sec * TICK_RATE);
    r.lastBonus = { sec, reason, tick: this.host.getTick() };
    this.host.emit({ kind: 'rush_bonus', title: `+${sec} sn`, text, tone: reason === 'room' ? 'info' : 'good', major: false, value: sec });
  }

  private tickRush(r: RushRun): void {
    if (r.timedOut) return;
    r.elapsed += 1;
    r.remaining -= 1;
    const tick = this.host.getTick();
    // Kapısı kapanan oda: saat ve takımın o anki hasarı not edilir.
    for (const room of this.host.getRooms()) {
      if (!room.locked || room.cleared || room.isBossRoom || r.rooms.has(room.id)) continue;
      r.rooms.set(room.id, { lockTick: tick, damage: this.partyDamage() });
    }
    if (r.remaining <= 0) {
      r.remaining = 0;
      r.timedOut = true;
      this.host.emit({ kind: 'rush_timeout', title: 'Süre Doldu', text: 'Saat sıfıra indi', tone: 'danger', major: true });
      this.host.endRun('defeat');
    }
  }

  private arena(): DungeonRoom | undefined {
    return this.host.getRooms()[0];
  }

  private startWave(h: HordeRun, wave: number): void {
    const tick = this.host.getTick();
    const party = Math.max(1, Math.min(4, this.host.players.size));
    h.wave = wave;
    h.phase = 'wave';
    h.nextTick = tick + HORDE_WAVE_TICKS;
    const tier = hordeTier(wave);
    const cfg = FLOOR_CONFIG[tier] ?? FLOOR_CONFIG[10];
    this.host.setFloorScaling(cfg.hpMultiplier * HORDE_HP_SCALE, cfg.attackMultiplier * HORDE_ATTACK_SCALE);
    h.toSpawn += hordeWaveCount(wave, party);
    h.elitesLeft += hordeEliteCount(wave, party);
    h.bossPending = hordeBossFor(wave);
    h.bossWave = h.bossPending !== null;
    h.perBurst = Math.max(1, Math.ceil(h.toSpawn / HORDE_BURSTS));
    h.burstTick = tick;
    if (h.bossPending) {
      const name = bossLore(h.bossPending)?.name ?? MONSTER_NAMES[h.bossPending]?.name ?? 'Boss';
      this.host.emit({ kind: 'horde_boss', title: `Dalga ${wave}: ${name}`, text: 'Boss meydana iniyor', tone: 'danger', major: true, value: wave });
    } else {
      const elites = hordeEliteCount(wave, party);
      this.host.emit({
        kind: 'horde_wave', title: `Dalga ${wave}`, tone: elites > 0 ? 'gold' : 'info', major: true, value: wave,
        text: wave === HORDE_WAVES ? 'Son dalga' : elites > 0 ? 'Elitler geliyor' : `${HORDE_WAVES - wave} dalga kaldı`,
      });
    }
  }

  private waveCleared(h: HordeRun): void {
    h.wavesCleared = h.wave;
    // Nefes: herkes biraz toparlanır, düşenler kalkar.
    for (const p of this.host.players.values()) {
      if (p.state.alive) {
        p.state.hp = Math.min(p.state.maxHp, p.state.hp + Math.floor(p.state.maxHp * HORDE_WAVE_HEAL));
        p.state.mana = Math.min(p.state.maxMana, p.state.mana + Math.floor(p.state.maxMana * HORDE_WAVE_HEAL));
      } else if (!p.isSolo) {
        this.host.revivePlayer(p, HORDE_REVIVE_HP);
      }
    }
    if (h.wave >= HORDE_WAVES) {
      h.phase = 'won';
      h.endTick = this.host.getTick();
      this.host.emit({ kind: 'horde_won', title: 'Kuşatma Kırıldı', text: `${HORDE_WAVES} dalgaya dayandınız`, tone: 'gold', major: true, value: h.wave });
      this.host.endRun('victory');
      return;
    }
    h.phase = 'break';
    h.nextTick = this.host.getTick() + HORDE_BREAK_TICKS;
    h.bossWave = false;
    this.host.emit({ kind: 'horde_cleared', title: `Dalga ${h.wave} Temizlendi`, text: 'Nefes al, taşları topla', tone: 'good', major: false, value: h.wave });
  }

  private pickSpot(room: DungeonRoom, alive: Player[]): Vec2 {
    let best = this.host.spawnPoint(room);
    let bestD = -1;
    for (let i = 0; i < 12; i++) {
      const p = i === 0 ? best : this.host.spawnPoint(room);
      let near = Infinity;
      for (const pl of alive) {
        const dx = pl.state.position.x - p.x;
        const dy = pl.state.position.y - p.y;
        near = Math.min(near, dx * dx + dy * dy);
      }
      if (near >= HORDE_SPAWN_MIN_DIST * HORDE_SPAWN_MIN_DIST) return p;
      if (near > bestD) { bestD = near; best = p; }
    }
    return best;
  }

  private queueBurst(h: HordeRun, room: DungeonRoom, alive: Player[], aliveCount: number): void {
    const roomLeft = HORDE_MAX_ALIVE - aliveCount - h.telegraphs.length;
    if (roomLeft <= 0) return;
    const pool = MONSTER_POOL_BY_FLOOR[hordeTier(h.wave)] ?? MONSTER_POOL_BY_FLOOR[1];
    if (h.bossPending) {
      const spot = this.pickSpot(room, alive);
      h.telegraphs.push({ x: spot.x, y: spot.y, t: HORDE_TELEGRAPH_TICKS * 2, boss: true, type: h.bossPending });
      h.bossPending = null;
    }
    const n = Math.min(h.toSpawn, h.perBurst, roomLeft);
    if (n > 0) {
      const pack = composePack(pool, n);
      // Bir parti tek yerden değil, iki üç kümeden gelir: kuşatılma hissi.
      const clusters = Math.min(3, Math.max(1, Math.ceil(n / 4)));
      const centers: Vec2[] = [];
      for (let c = 0; c < clusters; c++) centers.push(this.pickSpot(room, alive));
      for (let i = 0; i < n; i++) {
        const c = centers[i % clusters];
        const spot = this.host.spawnPoint(room);
        // Kümenin yakınındaki bir doğma karosu: yakın değilse kümenin kendisi.
        const dx = spot.x - c.x; const dy = spot.y - c.y;
        const pos = dx * dx + dy * dy <= 9 ? spot : { x: c.x + ((i % 3) - 1) * 0.6, y: c.y + ((Math.floor(i / 3) % 3) - 1) * 0.6 };
        h.telegraphs.push({ x: pos.x, y: pos.y, t: HORDE_TELEGRAPH_TICKS, type: pack[i] });
      }
      h.toSpawn -= n;
    }
    if (h.elitesLeft > 0) {
      let type: MonsterType = pack0(pool);
      for (let i = 0; i < 10 && !canBeElite(type); i++) type = pack0(pool);
      if (canBeElite(type)) {
        const spot = this.pickSpot(room, alive);
        h.telegraphs.push({ x: spot.x, y: spot.y, t: HORDE_TELEGRAPH_TICKS + 8, elite: true, type });
      }
      h.elitesLeft -= 1;
    }
  }

  private spawnFromTelegraph(h: HordeRun, room: DungeonRoom, t: HordeTelegraph & { type: MonsterType }, alive: Player[]): void {
    const m = this.host.spawnMonster(t.type, { x: t.x, y: t.y }, room);
    if (t.elite) m.makeElite(hordeTier(h.wave));
    if (t.boss) {
      m.state.maxHp = Math.max(1, Math.floor(m.state.maxHp * HORDE_BOSS_HP_MULT));
      m.state.hp = m.state.maxHp;
    }
    if (alive.length > 0) m.addThreat(alive[Math.floor(Math.random() * alive.length)].state.id, 40);
    h.waveIds.add(m.state.id);
    this.hordeMonsters.add(m);
  }

  private tickHorde(h: HordeRun): void {
    if (h.phase === 'won') return;
    const tick = this.host.getTick();
    const room = this.arena();
    if (!room) return;
    const alive = this.alivePlayers();

    // Canavarlar meydanda dolanmaz: en yakın oyuncuya doğru çekilir. Monster'ın
    // kendi "eve dön" adımı, evi oyuncunun ötesine taşıyınca kovalamaya döner.
    let aliveCount = 0;
    for (const id of h.waveIds) {
      const m = this.host.monsters.get(id);
      if (!m || !m.state.alive) { h.waveIds.delete(id); continue; }
      aliveCount++;
      let best: Player | null = null;
      let bestD = Infinity;
      for (const p of alive) {
        const dx = p.state.position.x - m.state.position.x;
        const dy = p.state.position.y - m.state.position.y;
        const d = dx * dx + dy * dy;
        if (d < bestD) { bestD = d; best = p; }
      }
      if (!best) continue;
      const d = Math.sqrt(bestD);
      if (d > 6) {
        const k = (d + 8) / d;
        m.spawnPosition.x = m.state.position.x + (best.state.position.x - m.state.position.x) * k;
        m.spawnPosition.y = m.state.position.y + (best.state.position.y - m.state.position.y) * k;
      } else {
        m.spawnPosition.x = best.state.position.x;
        m.spawnPosition.y = best.state.position.y;
      }
    }

    this.tickGems(h, alive);

    // İşaretler: süre dolunca canavar çıkar.
    for (let i = h.telegraphs.length - 1; i >= 0; i--) {
      const t = h.telegraphs[i];
      t.t -= 1;
      if (t.t > 0) continue;
      this.spawnFromTelegraph(h, room, t, alive);
      aliveCount++;
      h.telegraphs[i] = h.telegraphs[h.telegraphs.length - 1];
      h.telegraphs.pop();
    }

    if (h.phase === 'break') {
      if (tick >= h.nextTick) this.startWave(h, h.wave + 1);
      return;
    }

    if ((h.toSpawn > 0 || h.elitesLeft > 0 || h.bossPending) && tick >= h.burstTick) {
      this.queueBurst(h, room, alive, aliveCount);
      h.burstTick = tick + HORDE_BURST_TICKS;
    }
    const pending = h.toSpawn + h.elitesLeft + (h.bossPending ? 1 : 0) + h.telegraphs.length;
    if (pending === 0 && aliveCount === 0) {
      this.waveCleared(h);
      return;
    }
    // Süre doldu: sıradaki dalga bitmemişin üstüne biner (son dalgada beklenir).
    if (tick >= h.nextTick && h.wave < HORDE_WAVES) this.startWave(h, h.wave + 1);
  }

  private dropGem(h: HordeRun, x: number, y: number, v: number): void {
    if (h.gems.length >= HORDE_GEM_CAP) {
      let best = 0; let bestD = Infinity;
      for (let i = 0; i < h.gems.length; i++) {
        const g = h.gems[i];
        const d = (g.x - x) * (g.x - x) + (g.y - y) * (g.y - y);
        if (d < bestD) { bestD = d; best = i; }
      }
      h.gems[best].v += v;
      return;
    }
    h.gemSeq += 1;
    h.gems.push({ id: h.gemSeq, x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100, v });
  }

  private tickGems(h: HordeRun, alive: Player[]): void {
    if (h.gems.length === 0 || alive.length === 0) return;
    const scale = XP_SCALE[Math.max(1, Math.min(4, this.host.players.size))] ?? 1;
    for (let i = h.gems.length - 1; i >= 0; i--) {
      const g = h.gems[i];
      let best: Player | null = null;
      let bestD = Infinity;
      for (const p of alive) {
        const dx = p.state.position.x - g.x;
        const dy = p.state.position.y - g.y;
        const d = dx * dx + dy * dy;
        if (d < bestD) { bestD = d; best = p; }
      }
      if (!best) continue;
      if (bestD <= HORDE_GEM_PICKUP * HORDE_GEM_PICKUP) {
        // Taş takımın: herkes XP alır, seviyeler birlikte yükselir.
        const amount = Math.max(1, Math.round(g.v * scale));
        for (const p of alive) this.host.giveXp(p, amount);
        h.gems[i] = h.gems[h.gems.length - 1];
        h.gems.pop();
        continue;
      }
      const magnet = HORDE_GEM_MAGNET + best.state.level * 0.05;
      if (bestD <= magnet * magnet) {
        const d = Math.sqrt(bestD);
        const step = Math.min(d, HORDE_GEM_SPEED);
        g.x = Math.round((g.x + ((best.state.position.x - g.x) / d) * step) * 100) / 100;
        g.y = Math.round((g.y + ((best.state.position.y - g.y) / d) * step) * 100) / 100;
      }
    }
  }
}

function pack0(pool: Parameters<typeof composePack>[0]): MonsterType {
  return composePack(pool, 1)[0];
}
