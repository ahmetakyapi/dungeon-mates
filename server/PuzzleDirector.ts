// ==========================================================================
// PuzzleDirector — bulmaca ve zamanlama odalarının oda içi akışı.
//
// Yerleşim kat üretiminde kurulur (PuzzleLayouts.ts → DungeonRoom.puzzle). Bu
// sınıf her tick, oyuncu hareketinden hemen sonra çalışır:
//   - boştaki odada bir İNSAN başlangıç taşına basınca (ya da odanın bir
//     parçasına R ile dokununca) oda başlar, süre işlemeye başlar
//   - türün kuralını yürütür (taşlar, bloklar, mangallar, aynalar, karolar,
//     dikenler, alev kolları, kayalar, çöken zemin, kule mermileri)
//   - kazanınca sandığı açar, kademeye göre ödülü döker; kaybedince yalnız
//     sandık kapanır. Oda baştan `cleared` olduğu için kat hiçbir zaman beklemez.
//
// Botlar bulmacayı bozmaz: başlangıç taşı, karolar ve bloklar yalnız insanlara
// tepki verir, botların vuruşu sayılmaz, süren bir oda (Basınç Taşları hariç)
// botlara kapanır (BotWorld.puzzleBlocked) ve içerideki bot kapıya çekilir.
// Basınç Taşları'nda insan bir taşa basınca botlar boştaki taşlara gider
// (plateFor).
//
// GameRoom ile PuzzleHost üzerinden konuşur; GameRoom'un kendi kodu yalnız
// birkaç çağrı noktası kadar büyür.
// ==========================================================================
import type { Player } from './entities/Player';
import {
  PUZZLE_INFO,
  PUZZLE_IDLE,
  PUZZLE_ACTIVE,
  PUZZLE_WON,
  PUZZLE_FAILED,
  PUZZLE_TIER_NAMES,
  PUZZLE_REWARD_PILES,
  PUZZLE_REWARD_GOLD_MULT,
  PUZZLE_INTERACT_RADIUS,
  PUZZLE_MAX_MISSES,
  PUZZLE_HIT_COOLDOWN,
  PUZZLE_ABANDON_TICKS,
  PLATE_LATCH_SOLO_TICKS,
  PLATE_LATCH_COOP_TICKS,
  BLOCK_PUSH_TICKS,
  MEMORY_LIT_TICKS,
  MEMORY_GAP_TICKS,
  MEMORY_LEAD_TICKS,
  MEMORY_STEP_TICKS,
  BOULDER_RADIUS,
  TURRET_CHARGE_TICKS,
  TURRET_BOLT_SPEED,
  TURRET_RETURN_SPEED,
  TURRET_PARRY_RANGE,
  TURRET_PARRY_WINDOW,
  TURRET_HIT_RADIUS,
  FOOT_DX,
  FOOT_DY,
  LOOT_TABLE,
  TICK_RATE,
  beamHitsCrystal,
  boulderCount,
  boulderPhase,
  boulderX,
  boulderY,
  collapseDuration,
  collapseHole,
  collapseState,
  courseU,
  createRng,
  flameHits,
  flamePivotX,
  flamePivotY,
  inArea,
  inRoomRect,
  memoryTileAt,
  puzzleDamage,
  puzzleTier,
  spikeState,
  spikeStripAt,
  type DamageType,
  type DungeonRoom,
  type LootType,
  type PuzzleLayout,
  type PuzzleState,
  type TileType,
  type Vec2,
} from '../shared/types';

export interface PuzzleHost {
  readonly players: Map<string, Player>;
  getRooms(): DungeonRoom[];
  getTiles(): TileType[][];
  getFloor(): number;
  /** Bir oyuncuya tuzak hasarı (zorluk, modifiye edici, sayı, ölüm GameRoom'da). Vurduysa true. */
  hurtPlayer(player: Player, rawDamage: number, sourceId: string, opts: {
    fromX: number; fromY: number; knockback?: number; damageType?: DamageType;
  }): boolean;
  safePoint(room: DungeonRoom, pos: Vec2): Vec2;
  spawnLoot(type: LootType, pos: Vec2, value: number): void;
  /** Takımdaki sınıflardan birine kesin bir silah düşür. */
  dropWeapon(pos: Vec2): void;
  /** Katın bir altın yığını (zorluk çarpanı dahil). */
  goldPile(): number;
  announce(text: string): void;
  /** İstemcide sandık sesi ve parıltısı (game:chest_opened). */
  chestOpened(x: number, y: number): void;
}

type Bolt = { x: number; y: number; vx: number; vy: number; ref: boolean };

type Run = {
  room: DungeonRoom;
  l: PuzzleLayout;
  s: PuzzleState;
  /** plates: her taşın en son basıldığı tick. */
  plateOn: number[];
  /** memory: dizi, gösterimin başladığı tick, insan başına üstünde durulan karo. */
  seq: number[];
  showAt: number;
  steps: Map<string, { tile: number; ticks: number }>;
  /** blocks: kimin hangi yöne kaç tick ittiği. */
  pushBy: string;
  pushDir: number;
  pushTicks: number;
  pushBlock: number;
  /** Oyuncu başına son vuruş tick'i (aynı tehlike art arda vurmasın). */
  hitAt: Map<string, number>;
  /** turret */
  bolts: Bolt[];
  nextShot: number;
  aimX: number;
  aimY: number;
  /** boulders: odada insan kalmayan tick sayısı. */
  away: number;
};

const DX = [1, -1, 0, 0];
const DY = [0, 0, 1, -1];
const FOOT_R = 0.3;
const BODY_R = 0.4;

export class PuzzleDirector {
  private runs: Run[] = [];
  private record: Record<number, PuzzleState> | undefined;
  private tick = 0;
  /** Oyuncunun bir önceki tick'teki konumu (blok çarpışması). */
  private readonly lastPos = new Map<string, { x: number; y: number }>();

  constructor(private readonly host: PuzzleHost) {}

  /** Yeni kat: odaları yerleşimlerinden kur. */
  onFloor(): void {
    this.runs = [];
    this.lastPos.clear();
    const rec: Record<number, PuzzleState> = {};
    for (const room of this.host.getRooms()) {
      if (room.category !== 'puzzle' || !room.puzzle) continue;
      const s: PuzzleState = {
        status: PUZZLE_IDLE, t0: 0, end: 0, done: 0, hits: 0, miss: 0, tier: 0,
        need: 0, prog: 0, mask: 0, lit: -1, stage: 0,
      };
      if (room.puzzle.kind === 'blocks') s.blocks = (room.puzzle.aux ?? []).slice();
      if (room.puzzle.kind === 'mirror') s.mask = room.puzzle.beam?.[5] ?? 0;
      if (room.puzzle.kind === 'braziers') s.need = (room.puzzle.pts?.length ?? 0) / 2;
      this.runs.push({
        room, l: room.puzzle, s,
        plateOn: [0, 0, 0], seq: [], showAt: 0, steps: new Map(),
        pushBy: '', pushDir: -1, pushTicks: 0, pushBlock: -1,
        hitAt: new Map(), bolts: [], nextShot: 0, aimX: 0, aimY: 0, away: 0,
      });
      rec[room.id] = s;
    }
    this.record = this.runs.length > 0 ? rec : undefined;
  }

  /** Durum paketi; katta bulmaca yoksa undefined. */
  getRecord(): Record<number, PuzzleState> | undefined {
    return this.record;
  }

  /** check:puzzles ve hata ayıklama için. */
  getRuns(): ReadonlyArray<{ room: DungeonRoom; layout: PuzzleLayout; state: PuzzleState }> {
    return this.runs.map((r) => ({ room: r.room, layout: r.l, state: r.s }));
  }

  /** Hafıza dizisi (yalnız denetimler için; istemciye gitmez). */
  memorySequence(roomId: number): readonly number[] {
    return this.runs.find((r) => r.room.id === roomId)?.seq ?? [];
  }

  // ------------------------------------------------------------------------
  // Tick
  // ------------------------------------------------------------------------

  update(tick: number): void {
    this.tick = tick;
    if (this.runs.length === 0) return;
    for (const run of this.runs) {
      if (run.l.kind === 'blocks') this.blockCollision(run);
      if (run.s.status === PUZZLE_IDLE) {
        if (this.humanOnStart(run)) this.start(run);
        continue;
      }
      if (run.s.status !== PUZZLE_ACTIVE) continue;
      switch (run.l.kind) {
        case 'plates': this.updatePlates(run); break;
        case 'blocks': this.updateBlocks(run); break;
        case 'memory': this.updateMemory(run); break;
        case 'spikes': this.updateSpikes(run); break;
        case 'flames': this.updateFlames(run); break;
        case 'boulders': this.updateBoulders(run); break;
        case 'collapse': this.updateCollapse(run); break;
        case 'turret': this.updateTurret(run); break;
        default: break; // braziers, mirror: yalnız etkileşimle ilerler
      }
      if (run.s.status !== PUZZLE_ACTIVE) continue;
      if (run.l.kind === 'boulders') {
        if (tick >= run.s.end) this.finish(run, true);
        continue;
      }
      if (run.s.end > 0 && tick >= run.s.end) { this.finish(run, false); continue; }
      if (!this.anyHumanAlive()) this.finish(run, false);
    }
    for (const p of this.host.players.values()) {
      const last = this.lastPos.get(p.state.id);
      if (last) { last.x = p.state.position.x; last.y = p.state.position.y; }
      else this.lastPos.set(p.state.id, { x: p.state.position.x, y: p.state.position.y });
    }
  }

  /**
   * R tuşu. Odanın bir parçasının yanındaysa basışı tüketir (true): boştaki
   * odayı başlatır, mangalı yakar, aynayı çevirir, blokları sıfırlar, kolu çeker.
   */
  interact(player: Player): boolean {
    if (this.runs.length === 0 || !player.state.alive || player.state.isBot) return false;
    const fx = player.state.position.x + FOOT_DX;
    const fy = player.state.position.y + FOOT_DY;
    for (const run of this.runs) {
      const l = run.l;
      if (!inRoomRect(l, Math.floor(fx), Math.floor(fy))) continue;
      if (run.s.status === PUZZLE_WON || run.s.status === PUZZLE_FAILED) return false;
      const nearStart = near(fx, fy, l.sx, l.sy);
      if (run.s.status === PUZZLE_IDLE) {
        const part = l.kind === 'braziers' || l.kind === 'mirror' ? this.nearestPart(run, fx, fy) : -1;
        if (!nearStart && part < 0) return false;
        this.start(run);
        if (part >= 0) this.usePart(run, part);
        return true;
      }
      if (l.kind === 'blocks' && nearStart) {
        run.s.blocks = (l.aux ?? []).slice();
        return true;
      }
      if (l.gx >= 0 && near(fx, fy, l.gx, l.gy)) {
        this.finish(run, true);
        return true;
      }
      const part = this.nearestPart(run, fx, fy);
      if (part >= 0) { this.usePart(run, part); return true; }
      return false;
    }
    return false;
  }

  /**
   * Bot görev listesi: süren bir oda (Basınç Taşları hariç) botlara kapanır.
   * GameRoom bunu BotWorld.puzzleBlocked'a yazar.
   */
  markBotBlocked(blocked: Uint8Array): void {
    blocked.fill(0);
    for (const run of this.runs) {
      if (run.s.status !== PUZZLE_ACTIVE || run.l.kind === 'plates') continue;
      if (run.room.id >= 0 && run.room.id < blocked.length) blocked[run.room.id] = 1;
    }
  }

  /**
   * Basınç Taşları: bir insan bir taşın üstündeyken bu bota düşen boş taş
   * (karo indisi y * genişlik + x), yoksa -1. Botlar sıra numarasıyla paylaşır.
   */
  plateFor(player: Player, slot: number): number {
    const width = this.host.getTiles()[0]?.length ?? 0;
    for (const run of this.runs) {
      if (run.l.kind !== 'plates' || run.s.status !== PUZZLE_ACTIVE) continue;
      const l = run.l;
      const pts = l.pts ?? [];
      // Bot odanın içinde ya da kapısına yakın olmalı.
      const px = player.state.position.x + FOOT_DX;
      const py = player.state.position.y + FOOT_DY;
      const rcx = l.rx + l.rw / 2;
      const rcy = l.ry + l.rh / 2;
      if (Math.abs(px - rcx) > l.rw / 2 + 6 || Math.abs(py - rcy) > l.rh / 2 + 6) continue;
      let humanOnPlate = false;
      const free: number[] = [];
      for (let i = 0; i < run.s.need; i++) {
        let human = false;
        for (const p of this.host.players.values()) {
          if (!p.state.alive || p.state.isBot) continue;
          if (footOn(p, pts[i * 2], pts[i * 2 + 1])) human = true;
        }
        if (human) humanOnPlate = true; else free.push(i);
      }
      if (!humanOnPlate || free.length === 0) continue;
      const i = free[slot % free.length];
      if (slot >= free.length) continue; // fazla bot boşta kalır, taşı birbirinden kapmaz
      return pts[i * 2 + 1] * width + pts[i * 2];
    }
    return -1;
  }

  // ------------------------------------------------------------------------
  // Start / finish
  // ------------------------------------------------------------------------

  private humanOnStart(run: Run): boolean {
    for (const p of this.host.players.values()) {
      if (!p.state.alive || p.state.isBot) continue;
      if (footOn(p, run.l.sx, run.l.sy)) return true;
    }
    return false;
  }

  private start(run: Run): void {
    const { l, s } = run;
    const info = PUZZLE_INFO[l.kind];
    s.status = PUZZLE_ACTIVE;
    s.t0 = this.tick;
    s.end = info.limitSec > 0 ? this.tick + info.limitSec * TICK_RATE : 0;
    s.hits = 0;
    s.miss = 0;
    s.prog = 0;
    s.lit = -1;
    s.stage = 0;
    run.hitAt.clear();
    const inRoom = this.playersInRoom(run, false);
    switch (l.kind) {
      case 'plates':
        s.need = Math.max(2, Math.min(3, inRoom));
        s.mask = 0;
        run.plateOn = [0, 0, 0];
        break;
      case 'blocks':
        s.blocks = (l.aux ?? []).slice();
        s.need = 2;
        break;
      case 'braziers':
        s.need = (l.pts?.length ?? 0) / 2;
        s.mask = 0;
        break;
      case 'mirror':
        s.need = 1;
        break;
      case 'memory': {
        const g = l.grid ?? [0, 0, 3, 3, 2, 4];
        const rng = createRng(l.seed);
        const cells = g[2] * g[3];
        run.seq = [];
        for (let i = 0; i < g[5]; i++) {
          let c = Math.floor(rng() * cells);
          if (i > 0 && c === run.seq[i - 1]) c = (c + 1 + Math.floor(rng() * (cells - 1))) % cells;
          run.seq.push(c);
        }
        s.need = run.seq.length;
        run.showAt = this.tick + MEMORY_LEAD_TICKS;
        run.steps.clear();
        break;
      }
      case 'collapse':
        s.end = this.tick + collapseDuration(l);
        s.need = 1;
        break;
      case 'turret': {
        const humans = this.playersInRoom(run, true);
        s.need = Math.max(3, Math.min(5, 2 + humans));
        run.bolts = [];
        run.nextShot = this.tick + 24;
        s.bolts = [];
        s.charge = 0;
        s.aim = 0;
        break;
      }
      default:
        s.need = 1;
        break;
    }
  }

  private finish(run: Run, won: boolean): void {
    const { l, s, room } = run;
    if (s.status !== PUZZLE_ACTIVE) return;
    s.status = won ? PUZZLE_WON : PUZZLE_FAILED;
    s.done = this.tick;
    s.lit = -1;
    s.charge = 0;
    run.bolts = [];
    if (s.bolts) s.bolts = [];
    room.featureUsed = true;
    const info = PUZZLE_INFO[l.kind];
    if (!won) {
      s.tier = 0;
      this.host.announce(`${info.name}: fırsat kaçtı, sandık mühürlendi.`);
      return;
    }
    const seconds = (this.tick - s.t0) / TICK_RATE;
    s.tier = puzzleTier(l.kind, seconds, s.hits, s.miss);
    this.reward(run);
    this.host.announce(`${info.name} çözüldü: ${PUZZLE_TIER_NAMES[s.tier]} sandık (${seconds.toFixed(1).replace('.', ',')} sn).`);
  }

  private reward(run: Run): void {
    const { l, s, room } = run;
    const cx = l.cx + 0.5 - FOOT_DX;
    const cy = l.cy + 0.5 - FOOT_DY;
    this.host.chestOpened(l.cx, l.cy);
    const at = (angle: number, r: number): Vec2 => this.host.safePoint(room, {
      x: cx + Math.cos(angle) * r, y: cy + Math.sin(angle) * r,
    });
    const piles = PUZZLE_REWARD_PILES[s.tier] ?? 1;
    const value = Math.round(this.host.goldPile() * (PUZZLE_REWARD_GOLD_MULT[s.tier] ?? 1));
    for (let i = 0; i < piles; i++) this.host.spawnLoot('gold', at((i / piles) * Math.PI * 2, 1.2), value);
    this.host.spawnLoot('health_potion', at(Math.PI * 0.5, 0.8), LOOT_TABLE.health_potion.value);
    if (s.tier >= 2) {
      this.host.spawnLoot('mana_potion', at(Math.PI * 1.5, 0.8), LOOT_TABLE.mana_potion.value);
    }
    if (s.tier >= 3) {
      const boosts = Math.max(1, this.host.players.size);
      for (let i = 0; i < boosts; i++) {
        this.host.spawnLoot('damage_boost', at((i / boosts) * Math.PI * 2 + 0.6, 1.6), LOOT_TABLE.damage_boost.value);
      }
      this.host.dropWeapon(at(Math.PI, 1));
    } else if (s.tier === 2) {
      this.host.spawnLoot('damage_boost', at(0.3, 1.6), LOOT_TABLE.damage_boost.value);
    }
  }

  // ------------------------------------------------------------------------
  // Puzzle kinds
  // ------------------------------------------------------------------------

  private updatePlates(run: Run): void {
    const { l, s } = run;
    const pts = l.pts ?? [];
    // Odada taş sayısından az kişi varken taş uzun süre yanık kalır: yalnız da çözülür.
    const helpers = this.playersInRoom(run, false);
    const latch = helpers < s.need ? PLATE_LATCH_SOLO_TICKS : PLATE_LATCH_COOP_TICKS;
    let mask = 0;
    for (let i = 0; i < s.need; i++) {
      for (const p of this.host.players.values()) {
        if (p.state.alive && footOn(p, pts[i * 2], pts[i * 2 + 1])) { run.plateOn[i] = this.tick; break; }
      }
      if (run.plateOn[i] > 0 && this.tick - run.plateOn[i] <= latch) mask |= 1 << i;
    }
    s.mask = mask;
    let count = 0;
    for (let i = 0; i < s.need; i++) if (mask & (1 << i)) count++;
    s.prog = count;
    if (count >= s.need) this.finish(run, true);
  }

  private updateBlocks(run: Run): void {
    const { l, s } = run;
    const t = l.pts ?? [];
    const b = s.blocks ?? [];
    const on = (tx: number, ty: number): boolean => (b[0] === tx && b[1] === ty) || (b[2] === tx && b[3] === ty);
    let count = 0;
    for (let i = 0; i < t.length; i += 2) if (on(t[i], t[i + 1])) count++;
    s.prog = count;
    if (count >= s.need) this.finish(run, true);
  }

  /**
   * Bloklar insanlara katıdır ve yalnız insan iter. Oyuncu bloğun karosuna girerse
   * geri itilir; aynı yöne BLOCK_PUSH_TICKS boyunca iterse blok bir karo kayar.
   */
  private blockCollision(run: Run): void {
    const { s } = run;
    const b = s.blocks;
    if (!b) return;
    let pushed = false;
    for (const p of this.host.players.values()) {
      // Botlar bloklardan geçer: itemezler, önünü tıkayamazlar, arkasında da
      // sıkışıp kalmazlar (odadan çıkarken yolları bloklara bakmaz).
      if (!p.state.alive || p.state.isBot) continue;
      const pos = p.state.position;
      for (let k = 0; k < b.length; k += 2) {
        if (!footHitsTile(pos.x + FOOT_DX, pos.y + FOOT_DY, b[k], b[k + 1])) continue;
        const last = this.lastPos.get(p.state.id);
        if (!last) continue;
        const mx = pos.x - last.x;
        const my = pos.y - last.y;
        // İtiş: baskın eksende, bloğun hizasında ve yalnız süren odada.
        if (!p.state.isBot && s.status === PUZZLE_ACTIVE && (Math.abs(mx) > 0.01 || Math.abs(my) > 0.01)) {
          const horizontal = Math.abs(mx) >= Math.abs(my);
          const dir = horizontal ? (mx > 0 ? 0 : 1) : (my > 0 ? 2 : 3);
          const across = horizontal ? pos.y + FOOT_DY - (b[k + 1] + 0.5) : pos.x + FOOT_DX - (b[k] + 0.5);
          if (Math.abs(across) < 0.45) {
            if (run.pushBy === p.state.id && run.pushDir === dir && run.pushBlock === k) run.pushTicks++;
            else { run.pushBy = p.state.id; run.pushDir = dir; run.pushBlock = k; run.pushTicks = 1; }
            pushed = true;
            if (run.pushTicks >= BLOCK_PUSH_TICKS) {
              const nx = b[k] + DX[dir];
              const ny = b[k + 1] + DY[dir];
              if (this.blockCanEnter(run, nx, ny, k)) {
                b[k] = nx;
                b[k + 1] = ny;
              }
              run.pushTicks = 0;
            }
          }
        }
        // Geri it: önce yalnız x'i, olmazsa yalnız y'yi, olmazsa ikisini geri al.
        if (!footHitsTile(pos.x + FOOT_DX, pos.y + FOOT_DY, b[k], b[k + 1])) continue;
        const sx = pos.x;
        pos.x = last.x;
        if (!footHitsTile(pos.x + FOOT_DX, pos.y + FOOT_DY, b[k], b[k + 1])) continue;
        pos.x = sx;
        pos.y = last.y;
        if (!footHitsTile(pos.x + FOOT_DX, pos.y + FOOT_DY, b[k], b[k + 1])) continue;
        pos.x = last.x;
      }
    }
    if (!pushed) run.pushTicks = 0;
  }

  private blockCanEnter(run: Run, x: number, y: number, self: number): boolean {
    const { l, s } = run;
    if (!inArea(l, x, y)) return false;
    if (x === l.cx && y === l.cy) return false;
    if (this.host.getTiles()[y]?.[x] !== 'floor') return false;
    const b = s.blocks ?? [];
    for (let k = 0; k < b.length; k += 2) if (k !== self && b[k] === x && b[k + 1] === y) return false;
    for (const p of this.host.players.values()) {
      if (p.state.alive && !p.state.isBot && footHitsTile(p.state.position.x + FOOT_DX, p.state.position.y + FOOT_DY, x, y)) return false;
    }
    return true;
  }

  private nearestPart(run: Run, fx: number, fy: number): number {
    const l = run.l;
    const pts = l.pts ?? [];
    if (l.kind !== 'braziers' && l.kind !== 'mirror') return -1;
    let best = -1;
    let bestD = PUZZLE_INTERACT_RADIUS * PUZZLE_INTERACT_RADIUS;
    for (let i = 0; i < pts.length; i += 2) {
      if (l.kind === 'braziers' && (run.s.mask & (1 << (i >> 1)))) continue; // yanan mangal basışı yutmaz
      const dx = fx - (pts[i] + 0.5);
      const dy = fy - (pts[i + 1] + 0.5);
      const d = dx * dx + dy * dy;
      if (d <= bestD) { bestD = d; best = i >> 1; }
    }
    return best;
  }

  private usePart(run: Run, part: number): void {
    const { l, s } = run;
    if (s.status !== PUZZLE_ACTIVE) return;
    if (l.kind === 'mirror') {
      s.mask ^= 1 << part;
      if (beamHitsCrystal(l, s.mask)) { s.prog = 1; this.finish(run, true); }
      return;
    }
    if (l.kind === 'braziers') {
      if (s.mask & (1 << part)) return; // zaten yanıyor
      const order = l.order ?? [];
      if (order[s.prog] === part) {
        s.mask |= 1 << part;
        s.prog++;
        if (s.prog >= s.need) this.finish(run, true);
      } else {
        s.miss++;
        s.mask = 0;
        s.prog = 0;
        if (s.miss >= PUZZLE_MAX_MISSES) this.finish(run, false);
      }
    }
  }

  private updateMemory(run: Run): void {
    const { l, s } = run;
    if (s.stage === 0) {
      const e = this.tick - run.showAt;
      const slot = MEMORY_LIT_TICKS + MEMORY_GAP_TICKS;
      if (e < 0) { s.lit = -1; return; }
      const idx = Math.floor(e / slot);
      if (idx >= run.seq.length) {
        s.stage = 1;
        s.lit = -1;
        s.prog = 0;
        run.steps.clear();
        // Gösterim bitince üstünde durulan karolar sayılmaz: ayağını kaldırıp yeniden bas.
        for (const p of this.host.players.values()) {
          if (!p.state.alive || p.state.isBot) continue;
          const tile = memoryTileAt(l, footX(p), footY(p));
          if (tile >= 0) run.steps.set(p.state.id, { tile, ticks: MEMORY_STEP_TICKS + 1 });
        }
        return;
      }
      s.lit = e % slot < MEMORY_LIT_TICKS ? run.seq[idx] : -1;
      return;
    }
    for (const p of this.host.players.values()) {
      if (!p.state.alive || p.state.isBot) continue;
      const tile = memoryTileAt(l, footX(p), footY(p));
      let st = run.steps.get(p.state.id);
      if (!st) { st = { tile: -1, ticks: 0 }; run.steps.set(p.state.id, st); }
      if (tile !== st.tile) { st.tile = tile; st.ticks = 0; }
      if (tile < 0) continue;
      st.ticks++;
      if (st.ticks !== MEMORY_STEP_TICKS) continue;
      if (tile === run.seq[s.prog]) {
        s.prog++;
        s.lit = tile;
        if (s.prog >= run.seq.length) { this.finish(run, true); return; }
      } else {
        s.miss++;
        s.prog = 0;
        s.lit = -1;
        if (s.miss >= PUZZLE_MAX_MISSES) { this.finish(run, false); return; }
        s.stage = 0;
        run.showAt = this.tick + MEMORY_LEAD_TICKS;
        return;
      }
    }
  }

  // ------------------------------------------------------------------------
  // Timing kinds
  // ------------------------------------------------------------------------

  private reachedGoal(run: Run): boolean {
    const l = run.l;
    for (const p of this.host.players.values()) {
      if (!p.state.alive || p.state.isBot) continue;
      if (near(footXf(p), footYf(p), l.gx, l.gy, 0.95)) return true;
    }
    return false;
  }

  private updateSpikes(run: Run): void {
    const { l, s } = run;
    const e = this.tick - s.t0;
    for (const p of this.host.players.values()) {
      if (!p.state.alive) continue;
      const tx = footX(p);
      const ty = footY(p);
      if (!inRoomRect(l, tx, ty)) continue;
      const i = spikeStripAt(l, courseU(l, tx, ty));
      if (i < 0 || spikeState(l, i, e) !== 2) continue;
      const kx = l.axis === 0 ? -l.dir : 0;
      const ky = l.axis === 1 ? -l.dir : 0;
      this.hurt(run, p, 'puzzle_spikes', footXf(p) - kx, footYf(p) - ky, 3, 'physical');
    }
    if (this.reachedGoal(run)) this.finish(run, true);
  }

  private updateFlames(run: Run): void {
    const { l, s } = run;
    const e = this.tick - s.t0;
    for (const p of this.host.players.values()) {
      if (!p.state.alive) continue;
      const fx = footXf(p);
      const fy = footYf(p);
      if (!inRoomRect(l, Math.floor(fx), Math.floor(fy))) continue;
      if (!flameHits(l, e, fx, fy, 0.1)) continue;
      this.hurt(run, p, 'puzzle_flames', flamePivotX(l), flamePivotY(l), 2, 'fire');
    }
    if (this.reachedGoal(run)) this.finish(run, true);
  }

  private updateBoulders(run: Run): void {
    const { l, s } = run;
    const e = this.tick - s.t0;
    const n = boulderCount(l);
    for (let i = 0; i < n; i++) {
      if (boulderPhase(l, i, e) !== 2) continue;
      const bx = boulderX(l, i, e);
      const by = boulderY(l, i, e);
      for (const p of this.host.players.values()) {
        if (!p.state.alive) continue;
        const dx = footXf(p) - bx;
        const dy = footYf(p) - by;
        const r = BOULDER_RADIUS + FOOT_R;
        if (dx * dx + dy * dy > r * r) continue;
        // Kaya hattının yanına savurur.
        const horizontal = (l.rolls as number[])[i * 4 + 1] === 0;
        const fromX = horizontal ? footXf(p) : bx - (dx >= 0 ? 1 : -1);
        const fromY = horizontal ? by - (dy >= 0 ? 1 : -1) : footYf(p);
        this.hurt(run, p, 'puzzle_boulder', fromX, fromY, 6, 'physical');
      }
    }
    let inside = 0;
    for (const p of this.host.players.values()) {
      if (p.state.alive && !p.state.isBot && inRoomRect(l, footX(p), footY(p))) inside++;
    }
    run.away = inside > 0 ? 0 : run.away + 1;
    if (run.away > PUZZLE_ABANDON_TICKS) this.finish(run, false);
  }

  private updateCollapse(run: Run): void {
    const { l, s } = run;
    const e = this.tick - s.t0;
    for (const p of this.host.players.values()) {
      if (!p.state.alive) continue;
      const tx = footX(p);
      const ty = footY(p);
      if (!inRoomRect(l, tx, ty)) continue;
      const fallen = collapseState(l, courseU(l, tx, ty), e) === 2 || (inArea(l, tx, ty) && collapseHole(l, tx, ty));
      if (!fallen) continue;
      // Düşen, cephenin önündeki en yakın sağlam karoya çıkar (hasarla).
      const spot = this.safeCollapseTile(run, tx, ty, e);
      if (spot < 0) { this.finish(run, false); return; }
      const width = this.host.getTiles()[0]?.length ?? 0;
      const sx = spot % width;
      const sy = (spot - sx) / width;
      p.state.position.x = sx + 0.5 - FOOT_DX;
      p.state.position.y = sy + 0.5 - FOOT_DY;
      p.state.knockbackTicks = 0;
      p.state.knockbackVx = 0;
      p.state.knockbackVy = 0;
      const last = this.lastPos.get(p.state.id);
      if (last) { last.x = p.state.position.x; last.y = p.state.position.y; }
      run.hitAt.delete(p.state.id);
      this.hurt(run, p, 'puzzle_collapse', sx + 0.5, sy + 0.5, 0, 'physical');
    }
    if (this.reachedGoal(run)) this.finish(run, true);
  }

  private safeCollapseTile(run: Run, fromX: number, fromY: number, e: number): number {
    const l = run.l;
    const tiles = this.host.getTiles();
    const width = tiles[0]?.length ?? 0;
    let best = -1;
    let bestD = Infinity;
    for (let y = l.ay; y < l.ay + l.ah; y++) {
      for (let x = l.ax; x < l.ax + l.aw; x++) {
        if (collapseHole(l, x, y)) continue;
        // Kolun yanına değil: düşmek kimseyi hedefe taşımasın.
        if (Math.abs(x - l.gx) <= 1 && Math.abs(y - l.gy) <= 1) continue;
        // Çatlayan karoya da değil: cephenin bir adım önüne.
        if (collapseState(l, courseU(l, x, y), e + 6) !== 0) continue;
        if (!this.canStandFoot(x, y)) continue;
        const d = (x - fromX) * (x - fromX) + (y - fromY) * (y - fromY);
        if (d < bestD) { bestD = d; best = y * width + x; }
      }
    }
    return best;
  }

  private updateTurret(run: Run): void {
    const { l, s } = run;
    const tx = flamePivotX(l);
    const ty = flamePivotY(l);
    // Nişan: şarj süresince hedefin ayağını izler, ateşte kilitlenir.
    const chargeAt = run.nextShot - TURRET_CHARGE_TICKS;
    if (this.tick >= chargeAt) {
      const target = this.turretTarget(run);
      if (target) {
        run.aimX = footXf(target);
        run.aimY = footYf(target);
      }
      s.charge = Math.min(1, (this.tick - chargeAt) / TURRET_CHARGE_TICKS);
      s.aim = Math.round(Math.atan2(run.aimY - ty, run.aimX - tx) * 100) / 100;
      if (this.tick >= run.nextShot) {
        s.charge = 0;
        const interval = Math.max(24, 36 - this.host.getFloor());
        run.nextShot = this.tick + interval;
        if (target && run.bolts.length < 6) {
          const dx = run.aimX - tx;
          const dy = run.aimY - ty;
          const d = Math.hypot(dx, dy) || 1;
          run.bolts.push({
            x: tx + (dx / d) * 0.6, y: ty + (dy / d) * 0.6,
            vx: (dx / d) * TURRET_BOLT_SPEED, vy: (dy / d) * TURRET_BOLT_SPEED, ref: false,
          });
        }
      }
    } else {
      s.charge = 0;
    }

    for (let i = run.bolts.length - 1; i >= 0; i--) {
      const b = run.bolts[i];
      b.x += b.vx;
      b.y += b.vy;
      if (b.ref) {
        if ((b.x - tx) * (b.x - tx) + (b.y - ty) * (b.y - ty) < 0.45) {
          run.bolts.splice(i, 1);
          s.prog++;
          if (s.prog >= s.need) { this.finish(run, true); return; }
        }
        continue;
      }
      let gone = false;
      for (const p of this.host.players.values()) {
        if (!p.state.alive) continue;
        const dx = footXf(p) - b.x;
        const dy = footYf(p) - b.y;
        const d2 = dx * dx + dy * dy;
        if (!p.state.isBot && d2 <= TURRET_PARRY_RANGE * TURRET_PARRY_RANGE
          && this.tick - p.state.lastAttackTime <= TURRET_PARRY_WINDOW && p.state.lastAttackTime > 0) {
          const rx = tx - b.x;
          const ry = ty - b.y;
          const rd = Math.hypot(rx, ry) || 1;
          b.vx = (rx / rd) * TURRET_RETURN_SPEED;
          b.vy = (ry / rd) * TURRET_RETURN_SPEED;
          b.ref = true;
          break;
        }
        if (d2 <= TURRET_HIT_RADIUS * TURRET_HIT_RADIUS) {
          if (this.hurt(run, p, 'puzzle_turret', b.x - b.vx * 4, b.y - b.vy * 4, 3, 'holy')) { gone = true; break; }
        }
      }
      if (gone || !inRoomRect(l, Math.floor(b.x), Math.floor(b.y))) run.bolts.splice(i, 1);
    }
    const out: number[] = [];
    for (const b of run.bolts) out.push(Math.round(b.x * 100) / 100, Math.round(b.y * 100) / 100, b.ref ? 1 : 0);
    s.bolts = out;
  }

  /** Kulenin hedefi: odadaki insanlar arasından tohumla dönen biri. */
  private turretTarget(run: Run): Player | null {
    const list: Player[] = [];
    for (const p of this.host.players.values()) {
      if (p.state.alive && !p.state.isBot && inRoomRect(run.l, footX(p), footY(p))) list.push(p);
    }
    if (list.length === 0) return null;
    return list[Math.floor(run.nextShot / 7) % list.length];
  }

  // ------------------------------------------------------------------------
  // Helpers
  // ------------------------------------------------------------------------

  /** Hasar; insan vurulursa vuruş sayılır. Vurduysa true. */
  private hurt(run: Run, p: Player, source: string, fromX: number, fromY: number, knockback: number, damageType: DamageType): boolean {
    const last = run.hitAt.get(p.state.id) ?? -999;
    if (this.tick - last < PUZZLE_HIT_COOLDOWN) return false;
    run.hitAt.set(p.state.id, this.tick);
    const landed = this.host.hurtPlayer(p, puzzleDamage(run.l.kind, this.host.getFloor()), source, {
      fromX: fromX - FOOT_DX, fromY: fromY - FOOT_DY, knockback, damageType,
    });
    if (landed && !p.state.isBot) run.s.hits++;
    return landed;
  }

  private playersInRoom(run: Run, humansOnly: boolean): number {
    let n = 0;
    for (const p of this.host.players.values()) {
      if (!p.state.alive || (humansOnly && p.state.isBot)) continue;
      if (inRoomRect(run.l, footX(p), footY(p))) n++;
    }
    return n;
  }

  private anyHumanAlive(): boolean {
    for (const p of this.host.players.values()) if (!p.state.isBot && p.state.alive) return true;
    return false;
  }

  /** Ayağı (x, y) karosunda duran bir oyuncunun gövdesi duvara değmez mi? */
  private canStandFoot(x: number, y: number): boolean {
    const tiles = this.host.getTiles();
    const cx = x + 0.5 - FOOT_DX;
    const cy = y + 0.5 - FOOT_DY;
    for (const [ox, oy] of [[-BODY_R, -BODY_R], [BODY_R, -BODY_R], [-BODY_R, BODY_R], [BODY_R, BODY_R]]) {
      const t = tiles[Math.floor(cy + oy)]?.[Math.floor(cx + ox)];
      if (t === undefined || t === 'wall' || t === 'void' || t === 'door_sealed') return false;
    }
    return true;
  }
}

// --- foot-space helpers (no allocation) ---
function footXf(p: Player): number { return p.state.position.x + FOOT_DX; }
function footYf(p: Player): number { return p.state.position.y + FOOT_DY; }
function footX(p: Player): number { return Math.floor(p.state.position.x + FOOT_DX); }
function footY(p: Player): number { return Math.floor(p.state.position.y + FOOT_DY); }
function footOn(p: Player, tx: number, ty: number): boolean {
  return footX(p) === tx && footY(p) === ty;
}
function near(fx: number, fy: number, tx: number, ty: number, r = PUZZLE_INTERACT_RADIUS): boolean {
  const dx = fx - (tx + 0.5);
  const dy = fy - (ty + 0.5);
  return dx * dx + dy * dy <= r * r;
}
/** Ayak dairesi (yarıçap FOOT_R) karoya değiyor mu? */
function footHitsTile(fx: number, fy: number, tx: number, ty: number): boolean {
  const cx = fx < tx ? tx : fx > tx + 1 ? tx + 1 : fx;
  const cy = fy < ty ? ty : fy > ty + 1 ? ty + 1 : fy;
  const dx = fx - cx;
  const dy = fy - cy;
  return dx * dx + dy * dy < FOOT_R * FOOT_R;
}
