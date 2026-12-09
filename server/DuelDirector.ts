// ==========================================
// Dungeon Mates — DuelDirector ([duel])
//
// Düello 1v1 / 2v2'nin sunucu kuralları (sayılar shared/duel.ts):
//   - takımlar (lobide seçilen ya da sırayla), boş koltuğa bot
//   - raunt akışı: geri sayım (girdi donar) → dövüş → raunt sonu → sonraki raunt / maç sonu
//   - PvP hasar yolu: her kahramanın görünmez bir "vekili" (Monster) kahramanın üstünde durur.
//     Oyunun bütün vuruşları canavara nasıl işliyorsa vekile de öyle işler (kritik, durum
//     kombosu, tılsım, silah etkisi, alan). Vekile düşen hasar `queueDamage` anında yakalanır
//     ve yalnız karşı takımdan geliyorsa PvP çarpanıyla kahramana geçer (kendi takımın
//     vuruşu vekilde 0'dır: `Monster.pvpGuard`). Vekil hiç ölmez, istemciye gönderilmez.
//   - güvenli halka daralır, dışarısı yakar; ortaya güç küreleri düşer; raunt sonu tılsım
//   - yere seriliş gösterisi (`DuelState.kills`) ve skor
//
// GameRoom'a yalnız [duel] etiketli kancalarla bağlanır.
// ==========================================

import { Monster } from './entities/Monster';
import type { Player, MonsterTarget } from './entities/Player';
import type { RelicEffects } from './RelicEffects';
import {
  TICK_RATE, DUEL_TUNING, DUEL_TEAM_INFO, duelRingRadius, duelRingDamagePct, duelTeamSize, isDuelTeam,
  type CombatLabel, type DamageType, type DuelState, type DuelTeam, type DungeonRoom, type GameModeId,
  type ModeResult, type PowerUpId, type Vec2,
} from '../shared/types';
import { buildArenaHall, type ArenaLayout } from './dungeon/Arena';

type DamageMeta = { isCrit?: boolean; isHeal?: boolean; damageType?: DamageType; kx?: number; ky?: number; shake?: number; label?: CombatLabel };

export type DuelHost = {
  players: Map<string, Player>;
  monsters: Map<string, Monster>;
  getMode(): GameModeId;
  getTick(): number;
  getRooms(): DungeonRoom[];
  safePoint(room: DungeonRoom, pos: Vec2): Vec2;
  relics: RelicEffects;
  grantLevel(player: Player, level: number): void;
  /** Boş koltuğa bot (sınıf seçimi sırasında, maç başlamadan). '' eklenemedi. */
  addBot(): string;
  /** Raunt arası: mermiler, alanlar, tehlikeler, küreler, yerdeki ganimet temizlenir. */
  clearField(): void;
  dropOrb(pos: Vec2, kind: PowerUpId): void;
  /** Kahramana giden hasar olayı (yönlendirmeden geçmez). */
  pushDamage(targetId: string, damage: number, sourceId: string, meta?: DamageMeta): void;
  /** Kahraman düştü: GameRoom.handlePlayerDeath (Anka Közü önce davranır). */
  playerDied(player: Player): void;
  announce(text: string): void;
  endRun(result: ModeResult): void;
};

const MAX_KILLS = 4;

export class DuelDirector {
  private readonly host: DuelHost;
  private readonly teams = new Map<string, DuelTeam>();
  /** Lobide seçilen takımlar (maç başında okunur). */
  private readonly prefs = new Map<string, DuelTeam>();
  /** Kahraman kimliği → vekil; vekil kimliği → kahraman kimliği. */
  private readonly proxyOf = new Map<string, Monster>();
  private readonly ownerOf = new Map<string, string>();
  /** Son vuran (yere serilişte puan için). */
  private readonly lastHitBy = new Map<string, string>();
  private readonly targetBufs = new Map<string, MonsterTarget[]>();
  private st: DuelState | null = null;
  /** Vekilin bu tick'teki gerçek durumu (maske kalkınca geri yazılır). */
  private readonly up = new Map<string, boolean>();
  private masked = false;
  /** Şifa ölçeği için: kahramanın geçen tick sonundaki canı ve bu tick'te aldığı PvP hasarı. */
  private readonly hpMark = new Map<string, number>();
  private readonly hurt = new Map<string, number>();
  private nextOrbTick = 0;
  private orbSeq = 0;

  constructor(host: DuelHost) {
    this.host = host;
  }

  active(): boolean {
    return duelTeamSize(this.host.getMode()) > 0;
  }

  /** Lobide / sınıf seçiminde takım tercihi. */
  setTeamPref(playerId: string, team: unknown): boolean {
    if (!isDuelTeam(team)) return false;
    this.prefs.set(playerId, team);
    return true;
  }

  teamPrefs(): Record<string, DuelTeam> | undefined {
    if (this.prefs.size === 0) return undefined;
    const out: Record<string, DuelTeam> = {};
    for (const [id, t] of this.prefs) out[id] = t;
    return out;
  }

  buildArena(): ArenaLayout {
    return buildArenaHall(DUEL_TUNING.arenaW, DUEL_TUNING.arenaH, 5, [[-5, -6], [3, -6], [-5, 4], [3, 4], [-12, -1], [10, -1]]);
  }

  /** Maç başı (startGame, kat üretilmeden önce): koltuklar, takımlar, seviye. */
  onRunStart(): void {
    this.teams.clear();
    this.up.clear();
    this.hpMark.clear();
    this.hurt.clear();
    this.masked = false;
    this.proxyOf.clear();
    this.ownerOf.clear();
    this.lastHitBy.clear();
    this.targetBufs.clear();
    this.st = null;
    if (!this.active()) return;
    const size = duelTeamSize(this.host.getMode());
    for (let guard = 0; guard < 4 && this.host.players.size < size * 2; guard++) {
      if (!this.host.addBot()) break;
    }
    // Takımlar: önce tercihler (dolu takıma taşmadan), sonra insanlar, sonra botlar sırayla boş yere.
    const count: [number, number] = [0, 0];
    const assign = (id: string, want: DuelTeam | undefined): void => {
      let t: DuelTeam = want ?? (count[0] <= count[1] ? 0 : 1);
      if (count[t] >= size && count[t === 0 ? 1 : 0] < size) t = t === 0 ? 1 : 0;
      this.teams.set(id, t);
      count[t] += 1;
    };
    for (const p of this.host.players.values()) if (!p.state.isBot && this.prefs.has(p.state.id)) assign(p.state.id, this.prefs.get(p.state.id));
    for (const p of this.host.players.values()) if (!p.state.isBot && !this.teams.has(p.state.id)) assign(p.state.id, undefined);
    for (const p of this.host.players.values()) if (!this.teams.has(p.state.id)) assign(p.state.id, undefined);
    const stats: DuelState['stats'] = {};
    const teams: DuelState['teams'] = {};
    for (const [id, t] of this.teams) { teams[id] = t; stats[id] = { kills: 0, deaths: 0, damage: 0 }; }
    for (const p of this.host.players.values()) {
      p.lifestealScale = DUEL_TUNING.damageMult / DUEL_TUNING.healMult; // şifa ölçeğiyle birlikte net: vuruş çarpanı
      this.host.grantLevel(p, DUEL_TUNING.startLevel);
      this.host.relics.autoResolve(p); // başlangıç seviye kartları hazır seçilir; raunt sonu tılsımı oyuncunun
    }
    this.st = {
      format: size === 2 ? 2 : 1, round: 0, phase: 'countdown', phaseEndTick: 0, fightTick: 0,
      scores: [0, 0], teams, ring: { x: 0, y: 0, r: DUEL_TUNING.ringStartR }, roundWinner: null, winner: null,
      kills: [], stats,
    };
  }

  /** Kat kurulduktan sonra: vekiller ve ilk raunt. */
  onFloorGenerated(): void {
    if (!this.st) return;
    const room = this.host.getRooms()[0];
    if (room) { this.st.ring.x = room.centerX + 0.5; this.st.ring.y = room.centerY + 0.5; }
    this.startRound(DUEL_TUNING.firstCountdownTicks);
  }

  teamOf(playerId: string): DuelTeam | undefined {
    return this.teams.get(playerId);
  }

  /** a ile b aynı tarafta mı? Düello değilse herkes dost. */
  allies(aId: string, bId: string): boolean {
    if (!this.st) return true;
    const a = this.teams.get(aId);
    const b = this.teams.get(bId);
    return a === undefined || b === undefined || a === b;
  }

  isProxy(monster: Monster): boolean {
    return this.ownerOf.has(monster.state.id);
  }

  /** Bot için: bu canavar bu kahramanın hedefi olabilir mi? (kendi takımının vekili değil) */
  isFoe(player: Player, monster: Monster): boolean {
    const owner = this.ownerOf.get(monster.state.id);
    return owner === undefined || !this.allies(owner, player.state.id);
  }

  /** Girdi bu tick'te işlenmesin mi (geri sayım, maç sonu)? */
  holdsInput(): boolean {
    return !!this.st && (this.st.phase === 'countdown' || this.st.phase === 'over');
  }

  /**
   * Kendiliğinden nişan için hedef listesi: düelloda yalnız karşı takımın ayaktaki
   * kahramanları (kişi başına tutulan dizi, tick'te ayırma yok); değilse verilen liste.
   */
  targetsFor(player: Player, fallback: MonsterTarget[]): MonsterTarget[] {
    if (!this.st) return fallback;
    let buf = this.targetBufs.get(player.state.id);
    if (!buf) { buf = []; this.targetBufs.set(player.state.id, buf); }
    let n = 0;
    for (const other of this.host.players.values()) {
      const id = other.state.id;
      if (id === player.state.id || this.allies(id, player.state.id)) continue;
      if (n < buf.length) { buf[n].position = other.state.position; buf[n].alive = other.state.alive; }
      else buf.push({ position: other.state.position, alive: other.state.alive });
      n++;
    }
    buf.length = n;
    return buf;
  }

  // ---------- Vekiller ----------

  /** Kahraman, kalıcı kimliğiyle (harita anahtarı yeniden bağlanınca değişebilir). */
  private hero(id: string): Player | undefined {
    const direct = this.host.players.get(id);
    if (direct && direct.state.id === id) return direct;
    for (const p of this.host.players.values()) if (p.state.id === id) return p;
    return undefined;
  }

  private ensureProxy(player: Player): Monster {
    let m = this.proxyOf.get(player.state.id);
    if (m && this.host.monsters.has(m.state.id)) return m;
    const room = this.host.getRooms()[0];
    m = new Monster('skeleton', { x: player.state.position.x, y: player.state.position.y }, room?.id ?? 0);
    m.unkillable = true;
    m.state.maxHp = DUEL_TUNING.proxyHp;
    m.state.hp = DUEL_TUNING.proxyHp;
    m.scaledDefense = 0;
    m.scaledAttack = 0;
    const team = this.teams.get(player.state.id);
    m.pvpGuard = (src: string): boolean => this.teams.get(src) === team;
    this.host.monsters.set(m.state.id, m);
    this.proxyOf.set(player.state.id, m);
    this.ownerOf.set(m.state.id, player.state.id);
    return m;
  }

  /** Vekiller kahramanların üstünde; düşen kahramanın vekili yok sayılır. Tick başında ve mermilerden önce. */
  pin(): void {
    if (!this.st) return;
    for (const [pid, m] of this.proxyOf) {
      const p = this.hero(pid);
      if (!p) { m.state.alive = false; this.up.set(m.state.id, false); continue; }
      const up = p.state.alive && !p.state.ghost && !p.away && this.st.phase !== 'countdown';
      m.state.alive = up;
      this.up.set(m.state.id, up);
      m.state.position.x = p.state.position.x;
      m.state.position.y = p.state.position.y;
      m.state.velocity.x = 0;
      m.state.velocity.y = 0;
      m.state.knockbackTicks = 0;
      m.state.hp = m.state.maxHp;
      // Botların "uyanık tehdit" sayması için: vekil karşı takımdan birine bakıyor.
      m.state.targetPlayerId = this.firstFoe(pid);
    }
  }

  /**
   * Bir kahramanın girdisi ya da mermisi işlenirken kendi takımının vekilleri yok sayılır:
   * kaynak kimliği vermeyen alan döngüleri (Buz Fırtınası, Arkan Nova, sıçrama, patlama)
   * takımdaşa ya da kendine işlemesin, can çalma ve tılsım tetikleri boşa çalışmasın.
   */
  mask(actorId: string): void {
    if (!this.st) return;
    this.unmask();
    const team = this.teams.get(actorId);
    if (team === undefined) return;
    for (const [pid, m] of this.proxyOf) {
      if (this.teams.get(pid) === team) m.state.alive = false;
    }
    this.masked = true;
  }

  unmask(): void {
    if (!this.masked) return;
    this.masked = false;
    for (const m of this.proxyOf.values()) m.state.alive = this.up.get(m.state.id) ?? false;
  }

  private firstFoe(pid: string): string | null {
    for (const p of this.host.players.values()) {
      if (p.state.alive && !this.allies(p.state.id, pid)) return p.state.id;
    }
    return null;
  }

  /**
   * Her hasar olayı buradan geçer (GameRoom.queueDamage). Hedef bir vekilse olay yutulur:
   * karşı takımdan geliyorsa PvP çarpanıyla kahramana işlenir. True: olay işlendi.
   */
  redirect(targetId: string, damage: number, sourceId: string, meta: DamageMeta | undefined): boolean {
    const ownerId = this.ownerOf.get(targetId);
    if (ownerId === undefined) return false;
    const st = this.st;
    const victim = this.hero(ownerId);
    const proxy = this.proxyOf.get(ownerId);
    if (!st || !victim || !proxy || meta?.isHeal) return true;
    const srcTeam = this.teams.get(sourceId);
    const foe = srcTeam !== undefined && srcTeam !== this.teams.get(ownerId);
    if (!foe || st.phase !== 'fight' || !victim.state.alive) {
      // Kendi takımının alanı vekile durum bırakmış olabilir: geçmesin.
      this.clearProxyStatus(proxy);
      return true;
    }
    if (damage <= 0) {
      if (meta?.label) this.host.pushDamage(ownerId, 0, sourceId, { label: meta.label });
      return true;
    }
    const dot = meta?.kx === undefined && meta?.ky === undefined;
    const scaled = Math.max(1, Math.round(damage * DUEL_TUNING.damageMult * DUEL_TUNING.classTaken[victim.state.class]));
    const res = victim.takeDamage(scaled, meta?.isCrit ? 'crit' : 'normal', dot ? 'dot' : 'attack');
    if (res.absorbed) this.host.pushDamage(ownerId, 0, sourceId, { label: 'barrier' });
    if (!res.dodged && res.effectiveDamage > 0) {
      const kx = meta?.kx ?? 0;
      const ky = meta?.ky ?? 0;
      if (!dot && (kx !== 0 || ky !== 0)) victim.applyKnockback(kx, ky, meta?.isCrit ? 4 : 2.5);
      this.host.pushDamage(ownerId, res.effectiveDamage, sourceId, {
        isCrit: meta?.isCrit, damageType: meta?.damageType, kx, ky, shake: meta?.shake, label: meta?.label,
      });
      this.lastHitBy.set(ownerId, sourceId);
      this.hurt.set(ownerId, (this.hurt.get(ownerId) ?? 0) + res.effectiveDamage);
      const s = st.stats[sourceId];
      if (s) s.damage += res.effectiveDamage;
    }
    // Sersemletme, donma ve üşüme kahramana geçer (kısa tutulur: oyuncu kilitlenmesin).
    if (victim.canBeCrowdControlled()) {
      const stun = Math.max(proxy.state.staggerTicks, proxy.state.freezeTicks, proxy.state.rootTicks ?? 0);
      if (stun > 0) victim.state.stunTicks = Math.max(victim.state.stunTicks, Math.min(stun, Math.round(TICK_RATE * 0.8)));
      if (proxy.state.chillTicks > 0) victim.applySlow(0.65, Math.min(proxy.state.chillTicks, TICK_RATE * 2));
    }
    this.clearProxyStatus(proxy);
    if (!victim.state.alive) this.host.playerDied(victim);
    return true;
  }

  private clearProxyStatus(m: Monster): void {
    m.state.staggerTicks = 0;
    m.state.freezeTicks = 0;
    m.state.chillTicks = 0;
    m.state.rootTicks = undefined;
    m.state.blindTicks = undefined;
  }

  /** handlePlayerDeath'ten (Anka Közü'nden sonra). True: düşüş burada işlendi. */
  onPlayerDeath(player: Player): boolean {
    const st = this.st;
    if (!st) return false;
    player.duelOut();
    const id = player.state.id;
    const killer = this.lastHitBy.get(id) ?? '';
    this.lastHitBy.delete(id);
    const vs = st.stats[id];
    if (vs) vs.deaths += 1;
    const ks = st.stats[killer];
    if (ks && !this.allies(killer, id)) ks.kills += 1;
    st.kills.push({ killerId: killer, victimId: id, tick: this.host.getTick(), x: player.state.position.x, y: player.state.position.y });
    if (st.kills.length > MAX_KILLS) st.kills.shift();
    const kname = this.hero(killer)?.state.name;
    this.host.announce(kname ? `${kname}, ${player.state.name} adlı rakibini yere serdi` : `${player.state.name} halkada yandı`);
    return true;
  }

  // ---------- Raunt akışı ----------

  private startRound(countdown: number): void {
    const st = this.st;
    if (!st) return;
    const room = this.host.getRooms()[0];
    const tick = this.host.getTick();
    st.round += 1;
    st.phase = 'countdown';
    st.phaseEndTick = tick + countdown;
    st.roundWinner = null;
    st.ring.r = DUEL_TUNING.ringStartR;
    this.host.clearField();
    this.lastHitBy.clear();
    // Takımlar iki uçta, takımdaşlar alt alta.
    const slot: [number, number] = [0, 0];
    for (const p of this.host.players.values()) {
      const t = this.teams.get(p.state.id);
      if (t === undefined || !room) continue;
      const side = t === 0 ? -1 : 1;
      const k = slot[t]++;
      const want = { x: room.centerX + 0.5 + side * DUEL_TUNING.spawnOffset, y: room.centerY + 0.5 + (k === 0 ? -1.5 : 1.5) * (st.format === 2 ? 1 : 0) };
      const at = this.host.safePoint(room, want);
      p.duelRespawn(at, DUEL_TUNING.spawnImmunityTicks + countdown);
      this.ensureProxy(p);
    }
    this.nextOrbTick = tick + countdown + DUEL_TUNING.orbFirstTicks;
    this.settleHeals(false);
    this.pin();
  }

  private endRound(winner: DuelTeam | -1): void {
    const st = this.st;
    if (!st) return;
    st.phase = 'round_end';
    st.roundWinner = winner;
    st.phaseEndTick = this.host.getTick() + DUEL_TUNING.roundEndTicks;
    if (winner !== -1) st.scores[winner] += 1;
    this.host.announce(winner === -1 ? `Raunt ${st.round} berabere` : `Raunt ${st.round}: ${DUEL_TEAM_INFO[winner].name}`);
  }

  /** Raunt sonu: maç sürüyorsa herkese bir tılsım teklifi (botlar hemen seçer). */
  private offerRoundRelics(): void {
    for (const p of this.host.players.values()) this.host.relics.offerRelics(p, 'altar');
  }

  /**
   * PvP'de vuruşlar `damageMult` ile küçülür; şifalar (yetenek, can yenilenmesi, aura, tılsım)
   * aynı ölçüde küçülmezse şifacı ölümsüzleşir. Her tick başında geçen tick'in can artışı
   * (alınan PvP hasarı düşülerek) `healMult` ile ölçeklenir: tek yer, her şifa kaynağı.
   */
  private settleHeals(fight: boolean): void {
    for (const p of this.host.players.values()) {
      const id = p.state.id;
      const mark = this.hpMark.get(id);
      if (fight && mark !== undefined && p.state.alive) {
        const expected = mark - (this.hurt.get(id) ?? 0);
        if (p.state.hp > expected) p.state.hp = Math.min(p.state.maxHp, expected + Math.max(0, (p.state.hp - Math.max(0, expected)) * DUEL_TUNING.healMult));
      }
      this.hpMark.set(id, p.state.hp);
      this.hurt.set(id, 0);
    }
  }

  /** Oyun tick'inde (girdilerden önce). */
  update(): void {
    const st = this.st;
    if (!st) return;
    const tick = this.host.getTick();
    this.settleHeals(st.phase === 'fight');
    this.pin();
    if (st.phase === 'countdown') {
      if (tick >= st.phaseEndTick) {
        st.phase = 'fight';
        st.phaseEndTick = 0;
        st.fightTick = tick;
      }
      return;
    }
    if (st.phase === 'round_end') {
      if (tick < st.phaseEndTick) return;
      const top = Math.max(st.scores[0], st.scores[1]);
      if (top >= DUEL_TUNING.roundsToWin) {
        st.phase = 'over';
        st.winner = st.scores[0] > st.scores[1] ? 0 : 1;
        st.phaseEndTick = tick + DUEL_TUNING.overTicks;
        this.host.announce(`${DUEL_TEAM_INFO[st.winner].name} maçı aldı · ${st.scores[0]}-${st.scores[1]}`);
        return;
      }
      this.offerRoundRelics();
      this.startRound(DUEL_TUNING.countdownTicks);
      return;
    }
    if (st.phase === 'over') {
      if (tick >= st.phaseEndTick && st.winner !== null) {
        const teams: Record<string, DuelTeam> = {};
        for (const [id, t] of this.teams) teams[id] = t;
        const stats: DuelState['stats'] = {};
        for (const id in st.stats) stats[id] = { ...st.stats[id] };
        this.host.endRun({
          kind: 'duel', format: st.format, scores: [st.scores[0], st.scores[1]], winner: st.winner,
          rounds: st.round, teams, stats,
        });
        st.phaseEndTick = Number.MAX_SAFE_INTEGER;
      }
      return;
    }
    // --- dövüş ---
    const since = tick - st.fightTick;
    st.ring.r = duelRingRadius(since);
    if (since > 0 && since % TICK_RATE === 0) this.burnOutsideRing(since);
    if (tick >= this.nextOrbTick) {
      this.nextOrbTick = tick + DUEL_TUNING.orbEveryTicks;
      this.dropOrb();
    }
    this.checkRoundEnd(since);
  }

  private burnOutsideRing(since: number): void {
    const st = this.st;
    if (!st) return;
    const pct = duelRingDamagePct(since);
    const r2 = st.ring.r * st.ring.r;
    for (const p of this.host.players.values()) {
      if (!p.state.alive || p.away) continue;
      const dx = p.state.position.x - st.ring.x;
      const dy = p.state.position.y - st.ring.y;
      if (dx * dx + dy * dy <= r2) continue;
      const res = p.takeDamage(Math.max(1, Math.round(p.state.maxHp * pct)), 'normal', 'dot');
      if (res.effectiveDamage > 0) {
        this.host.pushDamage(p.state.id, res.effectiveDamage, 'duel_ring', { damageType: 'fire', shake: 0.2 });
        this.hurt.set(p.state.id, (this.hurt.get(p.state.id) ?? 0) + res.effectiveDamage);
      }
      if (!p.state.alive) this.host.playerDied(p);
    }
  }

  private dropOrb(): void {
    const st = this.st;
    const room = this.host.getRooms()[0];
    if (!st || !room) return;
    // Ortada ya da merkezin iki yanında, simetrik: iki takıma eşit uzaklık.
    const k = this.orbSeq++;
    const kinds = DUEL_TUNING.orbKinds;
    const off = k % 3 === 0 ? 0 : (k % 3 === 1 ? 1 : -1) * Math.min(4, st.ring.r * 0.5);
    const at = this.host.safePoint(room, { x: st.ring.x, y: st.ring.y + off });
    this.host.dropOrb(at, kinds[k % kinds.length]);
  }

  private checkRoundEnd(since: number): void {
    const st = this.st;
    if (!st) return;
    const alive: [number, number] = [0, 0];
    const hp: [number, number] = [0, 0];
    for (const p of this.host.players.values()) {
      const t = this.teams.get(p.state.id);
      if (t === undefined || !p.state.alive || p.away) continue;
      alive[t] += 1;
      hp[t] += p.state.hp / Math.max(1, p.state.maxHp);
    }
    if (alive[0] === 0 && alive[1] === 0) this.endRound(-1);
    else if (alive[0] === 0) this.endRound(1);
    else if (alive[1] === 0) this.endRound(0);
    else if (since >= DUEL_TUNING.roundMaxTicks) this.endRound(hp[0] === hp[1] ? -1 : hp[0] > hp[1] ? 0 : 1);
  }

  /** Botlar için güvenli halka: yalnız dövüşte (geri sayımda ve raunt arasında null). */
  safeRing(): { x: number; y: number; r: number } | null {
    return this.st && this.st.phase === 'fight' ? this.st.ring : null;
  }

  /** Durum yayını (yalnız düelloda). */
  state(): DuelState | undefined {
    return this.st ?? undefined;
  }
}
