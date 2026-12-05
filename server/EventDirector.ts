// ==========================================
// Dungeon Mates — EventDirector
//
// Sefer içi küçük anlar (shared/run-events.ts): kat olayı, Gezgin Tüccar,
// Lanetli Sandık, Sınav Taşı, Hazine Cücesi, Diriliş Totemi. Kat üretilince
// zarlar atılır (Günlük / Haftalık Sefer'de tohumdan, harita gibi), sonra her
// tick olaylar yürütülür. GameRoom'a kancalar: onFloorGenerated, update,
// tryInteract, onMonsterKilled, rescueWipe, isScripted, mult.
//
// Her olay `game:run_event` ile duyurulur; istemci afiş / bildirim gösterir,
// ses ajanı aynı `kind`'a bağlanır. Durum `GameState.runEvents`'te.
// ==========================================

import type { Monster } from './entities/Monster';
import type { Player } from './entities/Player';
import {
  type DungeonRoom, type GameModeId, type LootType, type MonsterType, type TileType, type Vec2,
  type FloorEventId, type RunPropState, type RunPropKind, type RunEventsState, type RunEventPayload,
  type MerchantOutcome, type TrialVariant,
  FLOOR_EVENTS, FLOOR_EVENT_ORDER, FLOOR_EVENT_CHANCE, RUN_PROP_CHANCE, MAX_PROPS_PER_FLOOR,
  GOBLIN_CHANCE, GOBLIN_DELAY_MIN_TICKS, GOBLIN_DELAY_MAX_TICKS, GOBLIN_LIFETIME_TICKS, GOBLIN_HP_MULT,
  GOBLIN_SPEED, GOBLIN_SPILL_STEP, GOBLIN_JACKPOT_MULT, MERCHANT_MAX_SPINS, MERCHANT_OUTCOMES, TRIAL_INFO,
  TRIAL_TICKS, TOTEM_REVIVE_HP, LOOT_TABLE, TICK_RATE,
  rollMerchantOutcome, merchantCost, ambushCount, trialCount, eventsAllowed,
  MONSTER_POOL_BY_FLOOR, composePack, canBeElite, themeFloorOf, totalXpForLevel, createRng, hashSeed,
} from '../shared/types';

export type EventHost = {
  monsters: Map<string, Monster>;
  players: Map<string, Player>;
  getMode(): GameModeId;
  getTick(): number;
  /** Bedel, altın ve canavar havuzu için kat (Kuşatma'da dalganın tema katı). */
  eventFloor(): number;
  isSolo(): boolean;
  getRooms(): DungeonRoom[];
  getTiles(): TileType[][];
  /** Tohumlu modlarda tohum anahtarı, yoksa ''. */
  seedKey(): string;
  /** Oda kodu: tohumsuz modlarda olayların tohumu (oda başına farklı, testte sabit). */
  roomKey(): string;
  roomAt(pos: Vec2): DungeonRoom | undefined;
  spawnMonster(type: MonsterType, pos: Vec2, room: DungeonRoom): Monster;
  safePoint(room: DungeonRoom, pos: Vec2): Vec2;
  spawnLoot(type: LootType, pos: Vec2, value: number): void;
  dropTreasure(pos: Vec2, goldMult: number, withBoost: boolean): void;
  /** Takımın kullanabileceği bir silah bırak; yoksa false. */
  dropWeapon(pos: Vec2): boolean;
  /** Kat altın değeri (zorluk dahil). */
  goldValue(): number;
  giveXp(player: Player, amount: number): void;
  revivePlayer(player: Player, hpFrac: number): void;
  emit(e: RunEventPayload): void;
  /** Olay tamamlandı (Hız Koşusu süre verir). */
  eventCompleted(): void;
};

type PropRun = RunPropState & {
  monsterIds: string[];
  spins: number;
  maxSpins: number;
  damageBase: number;
};

const INTERACT_RADIUS = 1.7;

export class EventDirector {
  private readonly host: EventHost;
  private floorEvent: FloorEventId | null = null;
  private announceTick = -1;
  private props: PropRun[] = [];
  private propSeq = 0;
  private rollSeq = 0;
  private runNo = 0;
  /** Sefer içi zarlar (tüccar çarkı, sınav türü, cücenin yeri): Math.random'a dokunmaz. */
  private live: () => number = createRng(1);
  private goblin: Monster | null = null;
  private goblinTicksLeft = 0;
  private goblinAt = -1;
  private goblinSpilled = 0;
  private tagged = new WeakSet<Monster>();
  private eventsCompleted = 0;
  private goblinsCaught = 0;
  private readonly _propsOut: RunPropState[] = [];

  constructor(host: EventHost) {
    this.host = host;
  }

  /** Seferin başında sayaçlar sıfırlanır. */
  reset(): void {
    this.runNo += 1;
    this.rollSeq = 0;
    this.live = createRng(hashSeed(`live:${this.host.seedKey() || this.host.roomKey()}:${this.runNo}`));
    this.eventsCompleted = 0;
    this.goblinsCaught = 0;
    this.clearFloor();
  }

  private clearFloor(): void {
    this.floorEvent = null;
    this.announceTick = -1;
    this.props = [];
    this.goblin = null;
    this.goblinTicksLeft = 0;
    this.goblinAt = -1;
    this.goblinSpilled = 0;
    this.tagged = new WeakSet();
  }

  private rngFor(floor: number): () => number {
    const key = this.host.seedKey();
    // Tohumsuz modlarda da kendi üreteci: Math.random'ın dizisine dokunmaz, yani
    // zar atan başka bir sistemin (dükkân, ganimet) sırası olaylar yüzünden kaymaz.
    this.rollSeq += 1;
    return createRng(hashSeed(key ? `${key}:events:${floor}` : `free:${this.host.roomKey()}:${this.runNo}:${this.rollSeq}:${floor}`));
  }

  // ---------- Kat başı ----------

  onFloorGenerated(floor: number): void {
    this.clearFloor();
    const mode = this.host.getMode();
    const rng = this.rngFor(floor);
    const tick = this.host.getTick();
    if (mode === 'horde') {
      // Kuşatma: meydanın kıyısında kalıcı bir tüccar, arada bir cüce.
      const room = this.host.getRooms()[0];
      if (room) {
        const pos = this.host.safePoint(room, { x: room.x + 4.5, y: room.centerY + 0.5 });
        this.addProp('merchant', pos);
      }
      this.goblinAt = tick + 20 * 45;
      return;
    }
    if (!eventsAllowed(mode)) return;

    if (floor >= 2 && rng() < FLOOR_EVENT_CHANCE) {
      this.floorEvent = FLOOR_EVENT_ORDER[Math.floor(rng() * FLOOR_EVENT_ORDER.length)];
      this.announceTick = tick + 40;
    }

    const candidates = this.host.getRooms().filter((r) =>
      !r.isStartRoom && !r.isBossRoom && (r.category === 'normal' || r.category === 'treasure' || r.category === 'rest' || r.category === 'trap'));
    for (let i = candidates.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const t = candidates[i]; candidates[i] = candidates[j]; candidates[j] = t;
    }
    const kinds: RunPropKind[] = floor >= 2 ? ['merchant', 'cursed_chest', 'trial', 'totem'] : ['merchant'];
    let next = 0;
    for (const kind of kinds) {
      const roll = rng();
      if (this.props.length >= MAX_PROPS_PER_FLOOR || next >= candidates.length) break;
      if (roll >= RUN_PROP_CHANCE[kind]) continue;
      // Tüccar dinlenme odasını sever.
      let room = candidates[next];
      if (kind === 'merchant') {
        const rest = candidates.findIndex((r, idx) => idx >= next && r.category === 'rest');
        if (rest >= 0) { room = candidates[rest]; candidates[rest] = candidates[next]; candidates[next] = room; }
      }
      next++;
      const pos = this.pickTile(room, rng);
      if (pos) this.addProp(kind, pos);
    }

    const fe = this.floorEvent ? FLOOR_EVENTS[this.floorEvent] : null;
    if (fe?.goblin || rng() < GOBLIN_CHANCE) {
      this.goblinAt = tick + GOBLIN_DELAY_MIN_TICKS + Math.floor(rng() * (GOBLIN_DELAY_MAX_TICKS - GOBLIN_DELAY_MIN_TICKS));
    }
  }

  /** Odanın içinde, merkezden ve sandık / merdivenden uzak, etrafı açık bir karo. */
  private pickTile(room: DungeonRoom, rng: () => number): Vec2 | null {
    const tiles = this.host.getTiles();
    const options: number[] = [];
    for (let y = room.y + 2; y < room.y + room.height - 2; y++) {
      for (let x = room.x + 2; x < room.x + room.width - 2; x++) {
        if (Math.abs(x - room.centerX) + Math.abs(y - room.centerY) < 3) continue;
        let ok = true;
        for (let dy = -2; dy <= 2 && ok; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            const t = tiles[y + dy]?.[x + dx];
            const near = Math.abs(dx) <= 1 && Math.abs(dy) <= 1;
            if (t === 'chest' || t === 'stairs' || (near && t !== 'floor')) { ok = false; break; }
          }
        }
        if (ok) options.push(x, y);
      }
    }
    if (options.length === 0) return null;
    const i = Math.floor(rng() * (options.length / 2)) * 2;
    return { x: options[i] + 0.5, y: options[i + 1] + 0.5 };
  }

  private addProp(kind: RunPropKind, pos: Vec2): PropRun {
    this.propSeq += 1;
    const party = Math.max(1, Math.min(4, this.host.players.size));
    const prop: PropRun = {
      id: `ev_${this.propSeq}`, kind, x: pos.x, y: pos.y, status: 'idle',
      monsterIds: [], spins: 0, maxSpins: MERCHANT_MAX_SPINS + party - 1, damageBase: 0,
    };
    if (kind === 'merchant') prop.cost = merchantCost(this.host.eventFloor(), 0);
    this.props.push(prop);
    return prop;
  }

  // ---------- Her tick ----------

  update(): void {
    const tick = this.host.getTick();
    if (this.announceTick >= 0 && tick >= this.announceTick && this.floorEvent) {
      this.announceTick = -1;
      const fe = FLOOR_EVENTS[this.floorEvent];
      this.host.emit({ kind: 'floor_event', title: fe.name, text: fe.description, tone: 'danger', major: true });
    }
    if (this.floorEvent) this.applyFloorEvent();
    if (this.goblinAt >= 0 && tick >= this.goblinAt && !this.goblin) this.trySpawnGoblin();
    if (this.goblin) this.tickGoblin(this.goblin);
    for (const prop of this.props) {
      if (prop.status !== 'active') continue;
      if (prop.kind === 'cursed_chest') this.tickChest(prop);
      else if (prop.kind === 'trial') this.tickTrial(prop);
    }
  }

  private applyFloorEvent(): void {
    const fe = FLOOR_EVENTS[this.floorEvent!];
    if (fe.monsterHp === 1 && fe.monsterDamage === 1) return;
    for (const m of this.host.monsters.values()) {
      if (this.tagged.has(m)) continue;
      this.tagged.add(m);
      if (!m.state.alive || m === this.goblin) continue;
      const frac = m.state.maxHp > 0 ? m.state.hp / m.state.maxHp : 1;
      m.state.maxHp = Math.max(1, Math.round(m.state.maxHp * fe.monsterHp));
      m.state.hp = Math.max(1, Math.round(m.state.maxHp * frac));
      m.scaledAttack = Math.max(1, Math.round(m.scaledAttack * fe.monsterDamage));
    }
  }

  /** Kat olayının çarpanı (olay yoksa 1). */
  mult(kind: 'gold' | 'potion' | 'potionDrop' | 'eliteChance' | 'xp' | 'floorHeal'): number {
    if (!this.floorEvent) return 1;
    const fe = FLOOR_EVENTS[this.floorEvent];
    switch (kind) {
      case 'gold': return fe.gold;
      case 'potionDrop': return fe.potionDrop;
      case 'eliteChance': return fe.eliteChance;
      case 'xp': return fe.xp;
      default: return 1;
    }
  }

  /** Bu canavarı GameRoom'un yapay zekâsı değil olay yürütür (kaçan cüce). */
  isScripted(monster: Monster): boolean {
    return monster === this.goblin;
  }

  // ---------- Etkileşim ----------

  /** R basıldı: yakında bir olay varsa onu işler ve true döner. */
  tryInteract(player: Player): boolean {
    const px = player.state.position.x;
    const py = player.state.position.y;
    let prop: PropRun | null = null;
    let bestD = INTERACT_RADIUS * INTERACT_RADIUS;
    for (const p of this.props) {
      if (p.status === 'done') continue;
      if (p.status === 'active' && p.kind !== 'totem') continue;
      const d = (p.x - px) * (p.x - px) + (p.y - py) * (p.y - py);
      if (d <= bestD) { bestD = d; prop = p; }
    }
    if (!prop) return false;
    switch (prop.kind) {
      case 'merchant': this.spin(prop, player); break;
      case 'cursed_chest': this.openChest(prop, player); break;
      case 'trial': this.startTrial(prop, player); break;
      case 'totem': this.useTotem(prop, player); break;
    }
    return true;
  }

  private propRoom(prop: PropRun): DungeonRoom | undefined {
    return this.host.roomAt({ x: prop.x, y: prop.y }) ?? this.host.getRooms()[0];
  }

  private spawnRing(prop: PropRun, count: number, radius: number, elites: number): string[] {
    const room = this.propRoom(prop);
    if (!room) return [];
    const pool = MONSTER_POOL_BY_FLOOR[themeFloorOf(this.host.eventFloor())] ?? MONSTER_POOL_BY_FLOOR[1];
    const pack = composePack(pool, count);
    const ids: string[] = [];
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const pos = this.host.safePoint(room, { x: prop.x + Math.cos(a) * radius, y: prop.y + Math.sin(a) * radius });
      const m = this.host.spawnMonster(pack[i], pos, room);
      if (i < elites && canBeElite(pack[i])) m.makeElite(themeFloorOf(this.host.eventFloor()));
      ids.push(m.state.id);
    }
    return ids;
  }

  private aliveOf(ids: string[]): number {
    let n = 0;
    for (const id of ids) if (this.host.monsters.get(id)?.state.alive) n++;
    return n;
  }

  private spin(prop: PropRun, player: Player): void {
    const cost = prop.cost ?? merchantCost(this.host.eventFloor(), prop.spins);
    if (player.state.gold < cost) {
      this.host.emit({ kind: 'merchant_spin', title: 'Yeterli Altın Yok', text: `Çark ${cost} altın`, tone: 'info', major: false, playerId: player.state.id });
      return;
    }
    player.state.gold -= cost;
    prop.spins += 1;
    const outcome = rollMerchantOutcome(this.live());
    const at = { x: prop.x, y: prop.y + 1 };
    let text = '';
    switch (outcome) {
      case 'jackpot': {
        const won = cost * 3;
        player.state.gold += won;
        player.state.goldCollected += won;
        text = `+${won} altın`;
        break;
      }
      case 'weapon':
        if (this.host.dropWeapon(at)) { text = 'Yere bir silah düştü'; break; }
        this.host.spawnLoot('damage_boost', at, LOOT_TABLE.damage_boost.value * 2);
        text = 'Silah yoktu, iki kat güç taşı';
        break;
      case 'power':
        this.host.spawnLoot('damage_boost', at, LOOT_TABLE.damage_boost.value);
        this.host.spawnLoot('health_potion', { x: at.x + 0.7, y: at.y }, LOOT_TABLE.health_potion.value);
        text = 'Güç taşı ve iksir';
        break;
      case 'heal':
        player.state.hp = player.state.maxHp;
        player.state.mana = player.state.maxMana;
        text = 'Can ve mana doldu';
        break;
      case 'wisdom': {
        const need = Math.max(1, totalXpForLevel(player.state.level + 1) - player.state.xp);
        this.host.giveXp(player, need);
        text = 'Bir seviye';
        break;
      }
      case 'ambush':
        this.spawnRing(prop, 3 + Math.floor(this.host.eventFloor() / 3), 2.5, 0);
        text = 'Çarktan canavar çıktı';
        break;
      case 'dud':
        text = 'Tüccar omuz silkti';
        break;
    }
    const def = MERCHANT_OUTCOMES[outcome];
    this.host.emit({
      kind: 'merchant_spin', title: `${player.state.name}: ${def.name}`, text,
      tone: outcome === 'jackpot' ? 'gold' : def.good ? 'good' : outcome === 'ambush' ? 'danger' : 'info',
      major: false, playerId: player.state.id, outcome, x: prop.x, y: prop.y,
    });
    if (prop.spins >= prop.maxSpins) {
      prop.status = 'done';
      prop.cost = undefined;
    } else {
      prop.cost = merchantCost(this.host.eventFloor(), prop.spins);
    }
  }

  private openChest(prop: PropRun, player: Player): void {
    const party = Math.max(1, Math.min(4, this.host.players.size));
    prop.status = 'active';
    prop.monsterIds = this.spawnRing(prop, ambushCount(party), 3.2, 1);
    prop.remaining = prop.monsterIds.length;
    this.host.emit({
      kind: 'chest_ambush', title: 'Pusu', text: `${player.state.name} lanetli sandığı açtı — hepsini temizleyin`,
      tone: 'danger', major: true, playerId: player.state.id, x: prop.x, y: prop.y,
    });
  }

  private tickChest(prop: PropRun): void {
    prop.remaining = this.aliveOf(prop.monsterIds);
    if (prop.remaining > 0) return;
    prop.status = 'done';
    const pos = { x: prop.x, y: prop.y };
    this.host.dropTreasure(pos, 5, true);
    this.host.dropWeapon({ x: prop.x, y: prop.y - 1 });
    const n = Math.max(1, this.host.players.size);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      this.host.spawnLoot('damage_boost', { x: prop.x + Math.cos(a) * 1.2, y: prop.y + Math.sin(a) * 1.2 }, LOOT_TABLE.damage_boost.value);
    }
    this.complete();
    this.host.emit({ kind: 'chest_reward', title: 'Lanet Kırıldı', text: 'Sandığın hazinesi sizin', tone: 'gold', major: true, x: prop.x, y: prop.y });
  }

  private startTrial(prop: PropRun, player: Player): void {
    const party = Math.max(1, Math.min(4, this.host.players.size));
    const variant: TrialVariant = this.live() < 0.5 ? 'swift' : 'unscathed';
    prop.trial = variant;
    prop.status = 'active';
    prop.ticksLeft = variant === 'swift' ? TRIAL_TICKS : TRIAL_TICKS * 2;
    prop.damageBase = this.partyDamage();
    prop.monsterIds = this.spawnRing(prop, trialCount(party), 4, 0);
    prop.remaining = prop.monsterIds.length;
    const info = TRIAL_INFO[variant];
    this.host.emit({
      kind: 'trial_start', title: info.name, text: variant === 'swift'
        ? `${Math.round(TRIAL_TICKS / TICK_RATE)} saniyede hepsini öldür` : info.description,
      tone: 'info', major: true, playerId: player.state.id, x: prop.x, y: prop.y,
    });
  }

  private tickTrial(prop: PropRun): void {
    prop.remaining = this.aliveOf(prop.monsterIds);
    prop.ticksLeft = (prop.ticksLeft ?? 0) - 1;
    const hit = prop.trial === 'unscathed' && this.partyDamage() > prop.damageBase;
    if (prop.remaining === 0) {
      prop.status = 'done';
      for (const p of this.host.players.values()) {
        if (!p.state.alive) continue;
        this.host.spawnLoot('damage_boost', { x: p.state.position.x, y: p.state.position.y + 0.6 }, LOOT_TABLE.damage_boost.value);
      }
      this.host.dropTreasure({ x: prop.x, y: prop.y }, 3, false);
      this.complete();
      this.host.emit({ kind: 'trial_success', title: 'Sınav Geçildi', text: 'Herkese bir güç taşı', tone: 'gold', major: true, x: prop.x, y: prop.y });
      return;
    }
    if (hit || (prop.ticksLeft ?? 0) <= 0) {
      prop.status = 'done';
      this.host.emit({
        kind: 'trial_fail', title: 'Sınav Başarısız', text: hit ? 'Biri hasar aldı' : 'Süre doldu',
        tone: 'danger', major: false, x: prop.x, y: prop.y,
      });
    }
  }

  private useTotem(prop: PropRun, player: Player): void {
    if (this.host.isSolo()) {
      player.soloMaxDeaths += 1;
      prop.status = 'done';
      this.complete();
      this.host.emit({ kind: 'totem_used', title: 'Diriliş Totemi', text: '+1 can', tone: 'good', major: true, playerId: player.state.id, x: prop.x, y: prop.y });
      return;
    }
    // Co-op: düşenleri hemen kaldırır; totem dolu kalır ve takım tümden düşerse
    // bir kez herkesi totemin başında ayağa kaldırır.
    let raised = 0;
    for (const p of this.host.players.values()) {
      if (p.state.alive) continue;
      this.host.revivePlayer(p, TOTEM_REVIVE_HP);
      raised++;
    }
    if (prop.status === 'idle') {
      prop.status = 'active';
      this.host.emit({
        kind: 'totem_used', title: 'Totem Uyandı', text: raised > 0 ? `${raised} yoldaş kalktı · takım düşerse bir kez kaldırır` : 'Takım tümden düşerse bir kez kaldırır',
        tone: 'good', major: true, playerId: player.state.id, x: prop.x, y: prop.y,
      });
    } else if (raised > 0) {
      this.host.emit({ kind: 'totem_used', title: 'Totem', text: `${raised} yoldaş kalktı`, tone: 'good', major: false, x: prop.x, y: prop.y });
    }
  }

  /** Takım tümden düştü: dolu bir totem varsa herkesi kaldırır ve true döner. */
  rescueWipe(): boolean {
    const totem = this.props.find((p) => p.kind === 'totem' && p.status === 'active');
    if (!totem || this.host.players.size === 0) return false;
    totem.status = 'done';
    let i = 0;
    for (const p of this.host.players.values()) {
      this.host.revivePlayer(p, TOTEM_REVIVE_HP);
      const a = (i++ / this.host.players.size) * Math.PI * 2;
      p.state.position.x = totem.x + Math.cos(a) * 0.9;
      p.state.position.y = totem.y + Math.sin(a) * 0.9;
    }
    this.complete();
    this.host.emit({ kind: 'totem_used', title: 'Totem Sizi Kaldırdı', text: 'Son şans kullanıldı', tone: 'gold', major: true, x: totem.x, y: totem.y });
    return true;
  }

  private complete(): void {
    this.eventsCompleted += 1;
    this.host.eventCompleted();
  }

  private partyDamage(): number {
    let sum = 0;
    for (const p of this.host.players.values()) sum += p.damageTakenTotal;
    return sum;
  }

  // ---------- Hazine Cücesi ----------

  private trySpawnGoblin(): void {
    const tick = this.host.getTick();
    const humans: Player[] = [];
    for (const p of this.host.players.values()) if (p.state.alive && !p.state.isBot) humans.push(p);
    if (humans.length === 0) for (const p of this.host.players.values()) if (p.state.alive) humans.push(p);
    if (humans.length === 0) { this.goblinAt = tick + 100; return; }
    const who = humans[Math.floor(this.live() * humans.length)];
    const room = this.host.roomAt(who.state.position);
    // Yalnız sakin bir anda: oyuncunun odası temiz değilse biraz sonra.
    // Bulmaca odası da olmaz: canavarsızdır ve bir canavar düzeni bozar.
    if (!room || !room.cleared || room.category === 'puzzle') { this.goblinAt = tick + 100; return; }
    const a = this.live() * Math.PI * 2;
    const pos = this.host.safePoint(room, { x: who.state.position.x + Math.cos(a) * 4, y: who.state.position.y + Math.sin(a) * 4 });
    const m = this.host.spawnMonster('goblin', pos, room);
    // Odanın temizliğini bekletmesin.
    const idx = room.monsterIds.indexOf(m.state.id);
    if (idx >= 0) room.monsterIds.splice(idx, 1);
    m.state.maxHp = Math.max(1, Math.round(m.state.maxHp * GOBLIN_HP_MULT));
    m.state.hp = m.state.maxHp;
    this.tagged.add(m);
    this.goblin = m;
    this.goblinTicksLeft = GOBLIN_LIFETIME_TICKS;
    this.goblinSpilled = 0;
    this.goblinAt = this.host.getMode() === 'horde' ? tick + 20 * (60 + Math.floor(this.live() * 30)) : -1;
    this.host.emit({ kind: 'goblin_spawn', title: 'Hazine Cücesi', text: 'Kaçmadan yakala', tone: 'gold', major: true, x: pos.x, y: pos.y });
  }

  private tickGoblin(m: Monster): void {
    if (!m.state.alive) { this.goblin = null; return; }
    this.goblinTicksLeft -= 1;
    // Vurdukça altın saçar.
    const lost = 1 - m.state.hp / Math.max(1, m.state.maxHp);
    const steps = Math.floor(lost / GOBLIN_SPILL_STEP);
    while (this.goblinSpilled < steps) {
      this.goblinSpilled += 1;
      const a = this.live() * Math.PI * 2;
      this.host.spawnLoot('gold', { x: m.state.position.x + Math.cos(a) * 0.8, y: m.state.position.y + Math.sin(a) * 0.8 },
        Math.max(1, Math.round(this.host.goldValue() * 0.9)));
    }
    if (this.goblinTicksLeft <= 0) {
      m.state.alive = false;
      m.state.hp = 0;
      m.killProcessed = true;
      this.host.monsters.delete(m.state.id);
      this.goblin = null;
      this.host.emit({ kind: 'goblin_escaped', title: 'Cüce Kaçtı', text: 'Bir dahaki sefere', tone: 'info', major: false, x: m.state.position.x, y: m.state.position.y });
      return;
    }
    // Kaç: en yakın oyuncudan uzağa, duvara takılırsa yan yollara.
    let best: Player | null = null;
    let bestD = Infinity;
    for (const p of this.host.players.values()) {
      if (!p.state.alive) continue;
      const dx = p.state.position.x - m.state.position.x;
      const dy = p.state.position.y - m.state.position.y;
      const d = dx * dx + dy * dy;
      if (d < bestD) { bestD = d; best = p; }
    }
    m.state.velocity.x = 0;
    m.state.velocity.y = 0;
    if (!best || bestD > 81) return;
    const tiles = this.host.getTiles();
    const d = Math.max(0.001, Math.sqrt(bestD));
    const base = Math.atan2(m.state.position.y - best.state.position.y, m.state.position.x - best.state.position.x);
    const wobble = Math.sin(this.host.getTick() * 0.21) * 0.45;
    const tries = [0, 0.6, -0.6, 1.1, -1.1, 1.7, -1.7, Math.PI];
    const speed = GOBLIN_SPEED * (d < 2.5 ? 1.15 : 1);
    for (const off of tries) {
      const ang = base + off + wobble;
      const nx = m.state.position.x + Math.cos(ang) * speed;
      const ny = m.state.position.y + Math.sin(ang) * speed;
      if (!m.canStandAt(nx, ny, tiles)) continue;
      m.state.position.x = nx;
      m.state.position.y = ny;
      m.state.velocity.x = Math.cos(ang) * speed * TICK_RATE;
      m.state.velocity.y = Math.sin(ang) * speed * TICK_RATE;
      m.faceAngle = ang;
      break;
    }
  }

  onMonsterKilled(monster: Monster): void {
    if (monster !== this.goblin) return;
    this.goblin = null;
    this.goblinsCaught += 1;
    const pile = Math.max(1, Math.round((this.host.goldValue() * GOBLIN_JACKPOT_MULT) / 3));
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      this.host.spawnLoot('gold', { x: monster.state.position.x + Math.cos(a) * 0.9, y: monster.state.position.y + Math.sin(a) * 0.9 }, pile);
    }
    this.complete();
    this.host.emit({ kind: 'goblin_caught', title: 'Cüce Yakalandı', text: `${pile * 3} altınlık hazine`, tone: 'gold', major: true, x: monster.state.position.x, y: monster.state.position.y });
  }

  // ---------- Yayın ----------

  state(): RunEventsState | undefined {
    if (!this.floorEvent && this.props.length === 0 && !this.goblin) return undefined;
    const out = this._propsOut;
    out.length = 0;
    for (const p of this.props) {
      out.push({
        id: p.id, kind: p.kind, x: p.x, y: p.y, status: p.status, cost: p.cost,
        trial: p.trial, ticksLeft: p.ticksLeft, remaining: p.remaining,
      });
    }
    return {
      floorEvent: this.floorEvent, props: out,
      goblinId: this.goblin ? this.goblin.state.id : null, goblinTicksLeft: this.goblin ? this.goblinTicksLeft : 0,
    };
  }

  partyFacts(): { eventsCompleted: number; goblinsCaught: number } {
    return { eventsCompleted: this.eventsCompleted, goblinsCaught: this.goblinsCaught };
  }

  /** Denetim için: kat olayını ve yer olaylarını oku. */
  debugProps(): ReadonlyArray<RunPropState> {
    return this.props;
  }
  debugFloorEvent(): FloorEventId | null {
    return this.floorEvent;
  }
  debugForceGoblin(): void {
    this.goblinAt = this.host.getTick();
  }
  debugAddProp(kind: RunPropKind, pos: Vec2): void {
    this.addProp(kind, pos);
  }
}

