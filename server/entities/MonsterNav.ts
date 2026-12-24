// ==========================================
// Dungeon Mates — Canavar yön bulma ve sürü düzeni (server/entities/MonsterNav.ts)
//
// Oda başına bir tane (GameRoom tutar). Üç iş, hepsi önceden ayrılmış
// tamponlarla — sıcak döngüde bellek ayırma yok:
//
//   1. Akış alanı: her canlı oyuncu için karo başına BFS mesafesi. Düşük
//      hızda (oyuncu karo değiştirince en sık 4 tick'te bir, yoksa saniyede
//      bir) yeniden hesaplanır. Görüş hattı kapalı bir canavar düz çizgi yerine
//      bu alanı izler: sütunun, alçak duvarın, kapının etrafından dolaşır.
//   2. Ayrışma: karo kovalı uzamsal karma her tick kurulur; üst üste binen
//      canavarlar kütlelerine göre birbirinden itilir (aynı karede üç sıçan yok).
//   3. Kuşatma yuvaları: aynı oyuncuyu kovalayan yakın dövüşçüler oyuncunun
//      çevresine eşit aralıklı açılara dağıtılır — tek sıra kuyruk yerine çember.
//
// Canavar bu nesneyi `monster.nav` üstünden görür; GameRoom her tick
// `beginTick`i canavar döngüsünden önce çağırır.
// ==========================================

import type { TileType, Vec2 } from '../../shared/types';
import type { Monster } from './Monster';
import { ATTACK_TOKENS } from '../../shared/types';
import { usesAttackToken } from './MonsterAI';

const UNREACHED = 0xffff;
/** Alan en geç bu kadar tick'te bir tazelenir. */
const FIELD_MAX_AGE = 20;
/** Oyuncu karo değiştirdiyse en erken bu kadar tick sonra tazelenir. */
const FIELD_MIN_AGE = 4;
/** Kuşatma yuvası için oyuncuya en çok bu uzaklıktaki kovalayanlar sayılır. */
const SLOT_GATHER_RANGE = 4.5;
const MAX_SLOT_MONSTERS = 12;
/** Ayrışma itmesinin tick başına üst sınırı (karo). */
const MAX_PUSH = 0.07;
const PUSH_STRENGTH = 0.35;

function blocks(t: TileType | undefined): boolean {
  return t === undefined || t === 'wall' || t === 'void' || t === 'door_locked' || t === 'door_sealed';
}

type Field = {
  id: string;
  /** Oyuncunun canlı konum nesnesi — canavar hedefi aynı nesneyse eşleşir. */
  pos: Vec2;
  srcTile: number;
  builtTick: number;
  dist: Uint16Array;
  used: boolean;
};

export class MonsterNav {
  private tiles: TileType[][] | null = null;
  private w = 0;
  private h = 0;
  private fields: Field[] = [];
  private queue: Int32Array = new Int32Array(0);
  tick = 0;

  // --- uzamsal karma (karo kovaları) ---
  private cellHead: Int32Array = new Int32Array(0);
  private next: Int32Array = new Int32Array(256);
  private list: Monster[] = [];

  // --- kuşatma yuvası tamponları ---
  private readonly slotMon: Monster[] = [];
  private readonly slotAng = new Float64Array(MAX_SLOT_MONSTERS);

  private ensureGrid(tiles: TileType[][]): void {
    if (this.tiles === tiles) return;
    this.tiles = tiles;
    this.h = tiles.length;
    this.w = tiles[0]?.length ?? 0;
    const n = this.w * this.h;
    if (this.queue.length < n) this.queue = new Int32Array(n);
    if (this.cellHead.length < n) this.cellHead = new Int32Array(n);
    for (const f of this.fields) {
      if (f.dist.length < n) f.dist = new Uint16Array(n);
      f.builtTick = -9999;
      f.srcTile = -1;
    }
  }

  /** Kat değişti ya da oda sıfırlandı: alanlar bir sonraki tick yeniden kurulur. */
  reset(): void {
    this.tiles = null;
    for (const f of this.fields) { f.used = false; f.builtTick = -9999; f.srcTile = -1; }
  }

  /**
   * Her tick, canavar döngüsünden önce: oyuncu alanlarını gerekirse tazeler,
   * uzamsal karmayı kurar, kuşatma yuvalarını dağıtır, canavarlara `nav` verir.
   */
  private readonly windups = new Map<string, number>();
  /** [attack-token] Hedefte yer varsa bir jeton alır (bu tick'te sayılır). */
  takeAttackToken(targetId: string): boolean {
    const n = this.windups.get(targetId) ?? 0;
    if (n >= ATTACK_TOKENS.perTarget) return false;
    this.windups.set(targetId, n + 1);
    return true;
  }

  beginTick(
    tick: number,
    tiles: TileType[][],
    players: ReadonlyArray<{ id: string; position: Vec2; alive: boolean }>,
    monsters: Map<string, Monster>,
  ): void {
    this.tick = tick;
    // [attack-token] süren sıradan yakın dövüş hazırlıkları hedef başına sayılır
    this.windups.clear();
    for (const m of monsters.values()) {
      if (m.state.alive && m.state.attackPhase === 'windup' && m.pendingAttackTargetId && usesAttackToken(m)) {
        this.windups.set(m.pendingAttackTargetId, (this.windups.get(m.pendingAttackTargetId) ?? 0) + 1);
      }
    }
    this.ensureGrid(tiles);
    const w = this.w;
    const h = this.h;
    if (w === 0 || h === 0) return;

    // --- alanlar ---
    for (const f of this.fields) f.used = false;
    for (const p of players) {
      if (!p.alive) continue;
      let f: Field | undefined;
      for (const g of this.fields) if (g.id === p.id) { f = g; break; }
      if (!f) {
        for (const g of this.fields) if (!g.used) { f = g; break; }
        if (!f) {
          f = { id: p.id, pos: p.position, srcTile: -1, builtTick: -9999, dist: new Uint16Array(w * h), used: true };
          this.fields.push(f);
        }
        if (f.id !== p.id) { f.id = p.id; f.srcTile = -1; f.builtTick = -9999; }
      }
      f.used = true;
      f.pos = p.position;
      const tx = Math.floor(p.position.x);
      const ty = Math.floor(p.position.y);
      const src = tx >= 0 && ty >= 0 && tx < w && ty < h ? ty * w + tx : -1;
      const age = tick - f.builtTick;
      if (src >= 0 && (age >= FIELD_MAX_AGE || (src !== f.srcTile && age >= FIELD_MIN_AGE))) this.build(f, src);
    }

    // --- uzamsal karma ---
    this.cellHead.fill(-1, 0, w * h);
    const list = this.list;
    list.length = 0;
    for (const m of monsters.values()) {
      if (!m.state.alive) continue;
      m.nav = this;
      const tx = Math.floor(m.state.position.x);
      const ty = Math.floor(m.state.position.y);
      if (tx < 0 || ty < 0 || tx >= w || ty >= h) continue;
      const i = list.length;
      list.push(m);
      if (this.next.length <= i) {
        const grown = new Int32Array(this.next.length * 2);
        grown.set(this.next);
        this.next = grown;
      }
      const c = ty * w + tx;
      this.next[i] = this.cellHead[c];
      this.cellHead[c] = i;
    }

    // --- kuşatma yuvaları (yarım saniyede bir yeterli) ---
    if (tick % 4 === 0) {
      for (const p of players) if (p.alive) this.assignSlots(p.id, p.position);
    }
  }

  /** BFS: kaynaktan her karoya adım sayısı (4 komşu). */
  private build(f: Field, src: number): void {
    const tiles = this.tiles as TileType[][];
    const w = this.w;
    const n = w * this.h;
    const dist = f.dist;
    dist.fill(UNREACHED, 0, n);
    f.srcTile = src;
    f.builtTick = this.tick;
    const q = this.queue;
    let head = 0;
    let tail = 0;
    dist[src] = 0;
    q[tail++] = src;
    while (head < tail) {
      const c = q[head++];
      const d = dist[c] + 1;
      const x = c % w;
      const y = (c - x) / w;
      // left, right, up, down
      if (x > 0 && dist[c - 1] === UNREACHED && !blocks(tiles[y][x - 1])) { dist[c - 1] = d; q[tail++] = c - 1; }
      if (x < w - 1 && dist[c + 1] === UNREACHED && !blocks(tiles[y][x + 1])) { dist[c + 1] = d; q[tail++] = c + 1; }
      if (y > 0 && dist[c - w] === UNREACHED && !blocks(tiles[y - 1][x])) { dist[c - w] = d; q[tail++] = c - w; }
      if (y < this.h - 1 && dist[c + w] === UNREACHED && !blocks(tiles[y + 1][x])) { dist[c + w] = d; q[tail++] = c + w; }
    }
  }

  private fieldFor(target: Vec2): Field | null {
    for (const f of this.fields) if (f.used && f.pos === target) return f;
    let best: Field | null = null;
    let bestD = 1.44; // 1.2 karo
    for (const f of this.fields) {
      if (!f.used) continue;
      const dx = f.pos.x - target.x;
      const dy = f.pos.y - target.y;
      const d = dx * dx + dy * dy;
      if (d < bestD) { bestD = d; best = f; }
    }
    return best;
  }

  /** Hedef bir oyuncunun konumuysa onun kimliği, değilse null. */
  fieldIdFor(target: Vec2): string | null {
    const f = this.fieldFor(target);
    return f ? f.id : null;
  }

  /**
   * Akış alanında bir sonraki adım: `out`a hedeflenecek karo merkezini yazar.
   * Yön yoksa (alan yok, ulaşılmaz, zaten bitişik) false. `away`: kaçış —
   * mesafeyi artıran komşu.
   */
  step(x: number, y: number, target: Vec2, out: Vec2, away = false): boolean {
    const tiles = this.tiles;
    if (!tiles) return false;
    const f = this.fieldFor(target);
    if (!f || f.srcTile < 0) return false;
    const w = this.w;
    const h = this.h;
    const tx = Math.floor(x);
    const ty = Math.floor(y);
    if (tx < 0 || ty < 0 || tx >= w || ty >= h) return false;
    const dist = f.dist;
    const d0 = dist[ty * w + tx];
    if (d0 === UNREACHED) return false;
    if (!away && d0 <= 1) return false;
    let bestX = -1;
    let bestY = -1;
    let bestD = d0;
    for (let oy = -1; oy <= 1; oy++) {
      const ny = ty + oy;
      if (ny < 0 || ny >= h) continue;
      for (let ox = -1; ox <= 1; ox++) {
        if (ox === 0 && oy === 0) continue;
        const nx = tx + ox;
        if (nx < 0 || nx >= w) continue;
        if (blocks(tiles[ny][nx])) continue;
        // No corner cutting: a diagonal needs both orthogonal tiles open.
        if (ox !== 0 && oy !== 0 && (blocks(tiles[ty][nx]) || blocks(tiles[ny][tx]))) continue;
        const d = dist[ny * w + nx];
        if (d === UNREACHED) continue;
        if (away ? d > bestD : d < bestD) { bestD = d; bestX = nx; bestY = ny; }
        else if (d === bestD && bestX >= 0 && ox !== 0 && oy !== 0) { bestX = nx; bestY = ny; } // prefer diagonals: smoother
      }
    }
    if (bestX < 0) return false;
    out.x = bestX + 0.5;
    out.y = bestY + 0.5;
    return true;
  }

  /**
   * Gövde genişliğinde görüş hattı: merkezden ve iki yandan (±r) üç ışın
   * duvara değmeden hedefe varır mı? Grid DDA, bellek ayırmaz.
   */
  clearPath(ax: number, ay: number, bx: number, by: number, r: number): boolean {
    if (!this.ray(ax, ay, bx, by)) return false;
    if (r <= 0.05) return true;
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.sqrt(dx * dx + dy * dy);
    if (len < 0.01) return true;
    const px = (-dy / len) * r;
    const py = (dx / len) * r;
    return this.ray(ax + px, ay + py, bx + px, by + py) && this.ray(ax - px, ay - py, bx - px, by - py);
  }

  private ray(ax: number, ay: number, bx: number, by: number): boolean {
    const tiles = this.tiles;
    if (!tiles) return true;
    let x = Math.floor(ax);
    let y = Math.floor(ay);
    const ex = Math.floor(bx);
    const ey = Math.floor(by);
    const dx = bx - ax;
    const dy = by - ay;
    const sx = dx > 0 ? 1 : -1;
    const sy = dy > 0 ? 1 : -1;
    const tdx = dx !== 0 ? Math.abs(1 / dx) : Infinity;
    const tdy = dy !== 0 ? Math.abs(1 / dy) : Infinity;
    let tmx = dx !== 0 ? (dx > 0 ? x + 1 - ax : ax - x) * tdx : Infinity;
    let tmy = dy !== 0 ? (dy > 0 ? y + 1 - ay : ay - y) * tdy : Infinity;
    for (let guard = 0; guard < 128; guard++) {
      if (blocks(tiles[y]?.[x])) return false;
      if (x === ex && y === ey) return true;
      if (tmx < tmy) { tmx += tdx; x += sx; } else { tmy += tdy; y += sy; }
    }
    return true;
  }

  /**
   * Aynı oyuncuyu kovalayan yakın dövüşçüleri oyuncunun çevresine eşit
   * aralıklarla dağıt; her canavarın yuvası en az kaymayla seçilir.
   */
  private assignSlots(playerId: string, pos: Vec2): void {
    const mons = this.slotMon;
    mons.length = 0;
    const R2 = SLOT_GATHER_RANGE * SLOT_GATHER_RANGE;
    for (const m of this.list) {
      if (m.state.targetPlayerId !== playerId || !m.usesSurroundSlot()) continue;
      const dx = m.state.position.x - pos.x;
      const dy = m.state.position.y - pos.y;
      if (dx * dx + dy * dy > R2) continue;
      if (mons.length >= MAX_SLOT_MONSTERS) break;
      mons.push(m);
    }
    const n = mons.length;
    if (n < 2) {
      if (n === 1) mons[0].navSlotTick = -1;
      return;
    }
    const ang = this.slotAng;
    for (let i = 0; i < n; i++) ang[i] = Math.atan2(mons[i].state.position.y - pos.y, mons[i].state.position.x - pos.x);
    // insertion sort by angle (n ≤ 12), monsters alongside
    for (let i = 1; i < n; i++) {
      const a = ang[i];
      const m = mons[i];
      let j = i - 1;
      while (j >= 0 && ang[j] > a) { ang[j + 1] = ang[j]; mons[j + 1] = mons[j]; j--; }
      ang[j + 1] = a;
      mons[j + 1] = m;
    }
    const spacing = (Math.PI * 2) / n;
    // Anchor: circular mean of (angle_i - i·spacing) — the rotation that moves everyone least.
    let cs = 0;
    let sn = 0;
    for (let i = 0; i < n; i++) { cs += Math.cos(ang[i] - i * spacing); sn += Math.sin(ang[i] - i * spacing); }
    const anchor = Math.atan2(sn, cs);
    for (let i = 0; i < n; i++) {
      const a = anchor + i * spacing;
      const m = mons[i];
      m.navSlotX = Math.cos(a);
      m.navSlotY = Math.sin(a);
      m.navSlotId = playerId;
      m.navSlotTick = this.tick;
      m.navSlotN = n;
    }
  }

  /**
   * Ayrışma: üst üste binen komşulardan, kütleye göre (yarıçap²) itme.
   * Büyük gövde küçüğü iter, küçük büyüğü pek kımıldatmaz.
   */
  separate(m: Monster, tiles: TileType[][]): void {
    const w = this.w;
    const h = this.h;
    if (w === 0) return;
    const px = m.state.position.x;
    const py = m.state.position.y;
    const tx = Math.floor(px);
    const ty = Math.floor(py);
    const rm = m.radius;
    const massM = m.separationMass();
    let fx = 0;
    let fy = 0;
    for (let oy = -1; oy <= 1; oy++) {
      const cy = ty + oy;
      if (cy < 0 || cy >= h) continue;
      for (let ox = -1; ox <= 1; ox++) {
        const cx = tx + ox;
        if (cx < 0 || cx >= w) continue;
        for (let i = this.cellHead[cy * w + cx]; i >= 0; i = this.next[i]) {
          const o = this.list[i];
          if (o === m || !o.state.alive || o.isPhased()) continue;
          const dx = px - o.state.position.x;
          const dy = py - o.state.position.y;
          const minD = (rm + o.radius) * 0.85;
          const d2 = dx * dx + dy * dy;
          if (d2 >= minD * minD) continue;
          const massO = o.separationMass();
          const share = massO / (massM + massO);
          if (d2 < 1e-6) {
            // Exactly stacked: split along a direction fixed by the pair's order.
            const a = (i * 2.399963) % (Math.PI * 2);
            fx += Math.cos(a) * minD * share;
            fy += Math.sin(a) * minD * share;
            continue;
          }
          const d = Math.sqrt(d2);
          const k = ((minD - d) / d) * share;
          fx += dx * k;
          fy += dy * k;
        }
      }
    }
    if (fx === 0 && fy === 0) return;
    fx *= PUSH_STRENGTH;
    fy *= PUSH_STRENGTH;
    const len = Math.sqrt(fx * fx + fy * fy);
    if (len > MAX_PUSH) { fx = (fx / len) * MAX_PUSH; fy = (fy / len) * MAX_PUSH; }
    const vx = m.state.velocity.x;
    const vy = m.state.velocity.y;
    m.tryMove(fx, fy, tiles);
    // Separation is a nudge, not intent: keep the AI's own velocity for the client.
    m.state.velocity.x = vx;
    m.state.velocity.y = vy;
  }
}
