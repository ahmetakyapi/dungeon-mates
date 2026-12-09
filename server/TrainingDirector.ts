// ==========================================
// Dungeon Mates — TrainingDirector ([training])
//
// Antrenman modunun sunucu kuralları (sayılar shared/training.ts):
//   - sakin meydan, başta dört kukla (durağan, zırhlı, gezen, karşılık veren)
//   - kukla ölmez (Monster.unkillable); 3 sn vuruş almazsa tam cana döner
//   - kukla başına sayaçlar: saniyede hasar, son isabet, isabet zinciri, toplam, en yüksek
//   - panel eylemleri: sınıf, seviye, tılsım, silah, can/mana, bekleme, ölümsüzlük,
//     kukla ekle / temizle / davranış, canavar çağır
//   - ölen kahraman yerinde tam canla kalkar (ödül, sıralama, ceza yok)
//
// GameRoom'a yalnız [training] etiketli kancalarla bağlanır.
// ==========================================

import type { Monster } from './entities/Monster';
import type { Player } from './entities/Player';
import type { RelicEffects } from './RelicEffects';
import {
  TICK_RATE, TRAINING_TUNING, DUMMY_BEHAVIOR_INFO, MONSTER_NAMES, CLASS_STATS, WEAPONS,
  type DungeonRoom, type GameModeId, type MonsterType, type Vec2,
  type DummyBehavior, type DummyElement, type DummyStats, type TrainingAction, type TrainingState,
} from '../shared/types';
import { FLOOR_CONFIG } from './dungeon/DungeonGenerator';
import { buildArenaHall, type ArenaLayout } from './dungeon/Arena';

export type TrainingHost = {
  players: Map<string, Player>;
  monsters: Map<string, Monster>;
  getMode(): GameModeId;
  getTick(): number;
  getRooms(): DungeonRoom[];
  spawnMonster(type: MonsterType, pos: Vec2, room: DungeonRoom): Monster;
  safePoint(room: DungeonRoom, pos: Vec2): Vec2;
  relics: RelicEffects;
  /** Seviyeye çıkar (kart teklifleri sıraya girer). */
  grantLevel(player: Player, level: number): void;
  /** Herkese kısa duyuru (sohbet satırı). */
  announce(text: string): void;
};

type DummyRun = {
  monster: Monster;
  stats: DummyStats;
  anchorX: number;
  anchorY: number;
  angle: number;
  lastHitTick: number;
  comboStartTick: number;
  /** Bu tick'te gelen hasar (pencereye tick sonunda yazılır). */
  acc: number;
  ring: Float32Array;
  sum: number;
};

const WINDOW = TRAINING_TUNING.dpsWindowTicks;

export class TrainingDirector {
  private readonly host: TrainingHost;
  private readonly dummies = new Map<string, DummyRun>();
  private readonly god = new Set<string>();
  private readonly spawned = new Set<string>();
  private readonly out: TrainingState = { god: [], dummies: [], monsters: 0 };

  constructor(host: TrainingHost) {
    this.host = host;
  }

  active(): boolean {
    return this.host.getMode() === 'training';
  }

  reset(): void {
    this.dummies.clear();
    this.god.clear();
    this.spawned.clear();
  }

  buildArena(): ArenaLayout {
    return buildArenaHall(TRAINING_TUNING.arenaW, TRAINING_TUNING.arenaH, 4, [[-10, -7], [9, -7], [-10, 6], [9, 6]]);
  }

  /** Kat kurulduktan sonra: kahramanlar sol yarıda, kuklalar sağda yay çizer. */
  onFloorGenerated(): void {
    if (!this.active()) return;
    const room = this.room();
    if (!room) return;
    let i = 0;
    for (const p of this.host.players.values()) {
      const spot = this.host.safePoint(room, { x: room.centerX - 6 + 0.5, y: room.centerY + 0.5 + (i - (this.host.players.size - 1) / 2) * 2 });
      p.state.position = { x: spot.x, y: spot.y };
      p.setSpawnPosition(spot);
      i++;
    }
    for (const d of TRAINING_TUNING.startDummies) this.addDummy(d.behavior, d.element, d.armored);
  }

  private room(): DungeonRoom | undefined {
    return this.host.getRooms()[0];
  }

  // ---------- Kuklalar ----------

  private addDummy(behavior: DummyBehavior, element: DummyElement, armored: boolean): boolean {
    const room = this.room();
    if (!room || this.dummies.size >= TRAINING_TUNING.maxDummies) return false;
    // Yay üstünde sıradaki boş yuva: sağ yarıda, merkezden 4-9 karo.
    const n = this.dummies.size;
    const col = n % 4;
    const row = Math.floor(n / 4);
    const want = { x: room.centerX + 3 + row * 5 + 0.5, y: room.centerY - 7.5 + col * 5 + 0.5 };
    const at = this.host.safePoint(room, want);
    const m = this.host.spawnMonster(TRAINING_TUNING.dummyBody, at, room);
    m.unkillable = true;
    m.state.dummy = true;
    m.state.maxHp = TRAINING_TUNING.dummyHp;
    m.state.hp = m.state.maxHp;
    m.scaledDefense = armored ? TRAINING_TUNING.armorDefense : 0;
    m.scaledAttack = Math.max(1, Math.floor(m.scaledAttack * TRAINING_TUNING.fightAttackMult));
    m.state.championName = TRAINING_TUNING.dummyName;
    const stats: DummyStats = { id: m.state.id, behavior, element, armored, dps: 0, last: 0, combo: 0, total: 0, best: 0 };
    this.dummies.set(m.state.id, {
      monster: m, stats, anchorX: at.x, anchorY: at.y, angle: n * 1.3, lastHitTick: -1e9, comboStartTick: 0,
      acc: 0, ring: new Float32Array(WINDOW), sum: 0,
    });
    return true;
  }

  /** Bu canavarın kendi YZ'si bu tick'te çalışmasın mı? (durağan ve gezen kukla) */
  holdsAi(monster: Monster): boolean {
    const d = this.dummies.get(monster.state.id);
    return d !== undefined && d.stats.behavior !== 'fight';
  }

  /** Her hasar olayında (GameRoom.queueDamage): kuklaya oyuncudan gelen isabet sayılır. */
  onDamage(targetId: string, damage: number, sourceId: string, isHeal: boolean): void {
    if (isHeal || damage <= 0) return;
    const d = this.dummies.get(targetId);
    if (!d || !this.host.players.has(sourceId)) return;
    const tick = this.host.getTick();
    const s = d.stats;
    if (tick - d.lastHitTick > TRAINING_TUNING.comboGapTicks) {
      s.combo = 0;
      s.total = 0;
      s.best = 0;
      d.comboStartTick = tick;
      d.ring.fill(0);
      d.sum = 0;
    }
    d.lastHitTick = tick;
    s.combo += 1;
    s.total += damage;
    s.last = damage;
    if (damage > s.best) s.best = damage;
    d.acc += damage;
  }

  /** Oyun tick'inde (canavarlardan sonra). */
  update(): void {
    if (!this.active()) return;
    const tick = this.host.getTick();
    const slot = tick % WINDOW;
    for (const [id, d] of this.dummies) {
      const m = d.monster;
      if (!m.state.alive || !this.host.monsters.has(id)) { this.dummies.delete(id); continue; }
      // Saniyede hasar: kayan pencere (zincirin başından beri geçen süreyle, ilk saniyede şişmesin).
      d.sum += d.acc - d.ring[slot];
      d.ring[slot] = d.acc;
      d.acc = 0;
      const since = tick - d.comboStartTick + 1;
      const span = Math.max(TICK_RATE, Math.min(WINDOW, since));
      d.stats.dps = tick - d.lastHitTick > TRAINING_TUNING.comboGapTicks ? 0 : Math.round((d.sum * TICK_RATE) / span);
      // Sakinleşince tam can.
      if (tick - d.lastHitTick >= TRAINING_TUNING.resetAfterTicks && m.state.hp < m.state.maxHp) {
        m.state.hp = m.state.maxHp;
      }
      // Durum tazeleme (kombo denemesi): üşümüş → kır/erit, yanan → dondur, zehirli → patlat.
      if (tick % TRAINING_TUNING.elementTicks === 0) {
        if (d.stats.element === 'chill') m.applyChill(TRAINING_TUNING.elementTicks + 4);
        else if (d.stats.element === 'burn') m.state.burnTicks = Math.max(m.state.burnTicks, TRAINING_TUNING.elementTicks + 4);
        else if (d.stats.element === 'poison') m.state.poisonTicks = Math.max(m.state.poisonTicks, TRAINING_TUNING.elementTicks + 4);
      }
      // Gezen kukla: çapası çevresinde yavaş daire.
      if (d.stats.behavior === 'move') {
        d.angle += TRAINING_TUNING.moveSpeed;
        const nx = d.anchorX + Math.cos(d.angle) * TRAINING_TUNING.moveRadius;
        const ny = d.anchorY + Math.sin(d.angle) * TRAINING_TUNING.moveRadius * 0.7;
        m.state.velocity.x = nx - m.state.position.x;
        m.state.velocity.y = ny - m.state.position.y;
        m.state.position.x = nx;
        m.state.position.y = ny;
      } else if (d.stats.behavior === 'still') {
        m.state.position.x = d.anchorX;
        m.state.position.y = d.anchorY;
        m.state.velocity.x = 0;
        m.state.velocity.y = 0;
        m.state.targetPlayerId = null;
      }
    }
    // Ölümsüzler: can ve mana hep dolu.
    for (const p of this.host.players.values()) {
      const on = this.god.has(p.state.id);
      p.devGod = on;
      if (on && p.state.alive) { p.state.hp = p.state.maxHp; p.state.mana = p.state.maxMana; }
    }
    // Ölen çağrılmış canavarların kaydı.
    if (tick % TICK_RATE === 0) {
      for (const id of this.spawned) if (!this.host.monsters.get(id)?.state.alive) this.spawned.delete(id);
    }
  }

  /** Antrenmanda düşen kahraman yerinde tam canla kalkar. True: ölüm burada işlendi. */
  onPlayerDeath(player: Player): boolean {
    if (!this.active()) return false;
    player.duelRespawn(player.state.position, TICK_RATE);
    return true;
  }

  // ---------- Panel ----------

  handleAction(player: Player, a: TrainingAction): boolean {
    if (!this.active()) return false;
    const relics = this.host.relics;
    switch (a.t) {
      case 'class': {
        const level = player.state.level;
        player.resetHero(a.cls);
        relics.rebuild(player, true);
        if (level > 1) this.host.grantLevel(player, level);
        this.host.announce(`${player.state.name} sınıf değiştirdi: ${CLASS_STATS[a.cls].label}`);
        return true;
      }
      case 'level': {
        const weapon = player.state.weapon;
        player.resetHero(player.state.class);
        if (weapon) player.equipWeapon(weapon);
        relics.rebuild(player, true);
        if (a.level > 1) this.host.grantLevel(player, a.level);
        return true;
      }
      case 'relic':
        return a.add ? relics.addRelic(player, a.id) : relics.removeRelic(player, a.id);
      case 'clear_relics':
        relics.rebuild(player, false);
        return true;
      case 'weapon': {
        const def = WEAPONS.find((w) => w.id === a.id);
        if (!def) return false;
        if (def.class !== player.state.class) {
          const level = player.state.level;
          player.resetHero(def.class);
          relics.rebuild(player, true);
          if (level > 1) this.host.grantLevel(player, level);
        }
        player.equipWeapon(def.id);
        relics.checkEvolution(player);
        return true;
      }
      case 'refill':
        player.state.hp = player.state.maxHp;
        player.state.mana = player.state.maxMana;
        return true;
      case 'cooldowns':
        player.resetCooldowns();
        return true;
      case 'god':
        if (a.on) this.god.add(player.state.id);
        else this.god.delete(player.state.id);
        return true;
      case 'dummy':
        return this.addDummy(a.behavior, a.element, a.armored);
      case 'dummy_mode':
        for (const d of this.dummies.values()) {
          d.stats.behavior = a.behavior;
          d.anchorX = d.monster.state.position.x;
          d.anchorY = d.monster.state.position.y;
        }
        this.host.announce(`Kuklalar: ${DUMMY_BEHAVIOR_INFO[a.behavior].name}`);
        return true;
      case 'monster': {
        const room = this.room();
        if (!room || this.spawned.size >= TRAINING_TUNING.maxMonsters) return false;
        const ang = Math.random() * Math.PI * 2;
        const at = this.host.safePoint(room, {
          x: player.state.position.x + Math.cos(ang) * 6, y: player.state.position.y + Math.sin(ang) * 4,
        });
        const m = this.host.spawnMonster(a.type, at, room);
        // Canavar kahramanın seviyesine yakın bir kattan gelir (1. kat 1-2. seviye … 10. kat 15. seviye).
        const floor = Math.max(1, Math.min(10, Math.ceil(player.state.level / 1.5)));
        const cfg = FLOOR_CONFIG[floor];
        if (cfg) m.scaleForFloor(cfg.hpMultiplier, cfg.attackMultiplier, floor);
        this.spawned.add(m.state.id);
        this.host.announce(`${MONSTER_NAMES[a.type].name} çağrıldı`);
        return true;
      }
      case 'clear': {
        for (const id of this.spawned) this.host.monsters.delete(id);
        for (const id of this.dummies.keys()) this.host.monsters.delete(id);
        this.spawned.clear();
        this.dummies.clear();
        const room = this.room();
        if (room) room.monsterIds.length = 0;
        return true;
      }
      case 'reset_stats':
        for (const d of this.dummies.values()) {
          d.lastHitTick = -1e9;
          d.stats.dps = 0; d.stats.last = 0; d.stats.combo = 0; d.stats.total = 0; d.stats.best = 0;
          d.ring.fill(0); d.sum = 0;
          d.monster.state.hp = d.monster.state.maxHp;
        }
        return true;
    }
    return false;
  }

  /** Durum yayını (yalnız Antrenman'da). */
  state(): TrainingState | undefined {
    if (!this.active()) return undefined;
    const o = this.out;
    o.god.length = 0;
    for (const id of this.god) o.god.push(id);
    o.dummies.length = 0;
    for (const d of this.dummies.values()) o.dummies.push(d.stats);
    o.monsters = this.spawned.size;
    return o;
  }
}
