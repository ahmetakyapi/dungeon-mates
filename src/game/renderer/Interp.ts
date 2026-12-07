// ==========================================
// Dungeon Mates — Varlık konumu ara değerlemesi (snapshot interpolation)
//
// Sunucu 20 Hz'de konum gönderir; ekran 60 Hz (ya da daha hızlı) çizer.
// Eskiden her kare son sunucu konumuna üstel yaklaşılıyordu: hedef 50 ms
// boyunca sabit durduğu için kahraman her tick'in başında hızlanıp sonunda
// yavaşlıyordu (hız ±%80 dalgalanıyor, kamera ve ayaklar bunu titreme olarak
// gösteriyordu).
//
// Şimdi her varlığın son birkaç konumu sunucu saatiyle (`tick × TICK_MS`)
// saklanır; çizim saati sunucu saatinin bir tick + ölçülen varış titremesi
// kadar gerisinden akar ve iki örnek arasında doğrusal ara değer alınır.
// Böylece hız sabit, varış titremesi (ağ, ana iş parçacığı) saklanır.
//
// Bellek: iz başına sabit Float64Array'ler, izler havuzdan; karede ayırma yok.
// ==========================================

import type { Direction } from '../../../shared/types';
import { TICK_MS } from '../../../shared/constants';

const SAMPLES = 8;
/**
 * Bir tick'te bundan uzun sıçrama ışınlanmadır (kat, diriliş, kapı): kaydırmadan atlar.
 * [dash-glide] 3'tü: Haydut'un Gölge Adımı (3,6 karo) arkadaşın ekranında ışınlanma gibi atlıyordu;
 * atılma boyu artık iki örnek arasında kayar.
 */
const TELEPORT_TILES = 4.4;
/** Çizim saati hedeften bu kadar saparsa (ms) kaydırmadan oturur. */
const CLOCK_SNAP_MS = 180;
/**
 * Saat düzeltmesi en çok gerçek zamanın bu oranı kadar hızlanır/yavaşlar.
 * [smooth] 0,08'di ve düzeltme kare başına uygulanıyordu (240 Hz'de 4 kat sert):
 * çizilen hız sürekli ±%8 dalgalanıyordu, oyuncu bunu yürürken takılma olarak
 * hissediyordu. Şimdi zamana bağlı ve yumuşak.
 */
const CLOCK_WARP = 0.03;
/** Uzak geride (hitstop sonrası) yetişme hızı. */
const CLOCK_WARP_FAR = 0.12;
/** Düzeltme sıklığı (1/sn): hatanın saniyede bu oranı kapanır (sınırlar içinde). */
const CLOCK_GAIN = 2;
/** Paket geç kalınca son hızla en çok bu kadar ileri kayar (ms): yerinde donmaz. */
const EXTRAP_MS = 30;
/** Bundan uzun varış boşluğu (duraklatma, sekme gizli) titreme ölçümünü sıfırlar. */
const GAP_RESET_MS = 400;
/** Gecikme payı: bir tick + titreme zarfı + bu. */
const DELAY_MARGIN_MS = 10;
const DELAY_MAX_MS = 160;

const FACING_CODE: Record<Direction, number> = { up: 0, down: 1, left: 2, right: 3 };
const FACING_OF: readonly Direction[] = ['up', 'down', 'left', 'right'];

class Track {
  readonly t = new Float64Array(SAMPLES);
  readonly x = new Float64Array(SAMPLES);
  readonly y = new Float64Array(SAMPLES);
  readonly f = new Uint8Array(SAMPLES);
  head = 0;
  n = 0;
  seen = 0;
}

export class InterpBuffer {
  private readonly tracks = new Map<string, Track>();
  private readonly pool: Track[] = [];
  private lastTick = -1;
  private ingestN = 0;
  /** Varış − sunucu saati: en küçük gözlenen (taban) ve üstündeki zarf. */
  private base = 0;
  private jitEnv = 0;
  private lastArrival = 0;
  private renderMs = 0;
  private started = false;
  /** Yumuşatılmış gecikme hedefi (ms): titreme zarfı sıçrayınca saat sarsılmasın. */
  private delaySm = 0;
  /** Örnekleme sonucu (paylaşılan, ayırmasız). */
  readonly out = { x: 0, y: 0, facing: 'down' as Direction, vx: 0, vy: 0 };

  /** Şu anki çizim gecikmesi (ms, ölçüm ve denetim için). */
  get delayMs(): number {
    return Math.min(DELAY_MAX_MS, TICK_MS + this.jitEnv + DELAY_MARGIN_MS);
  }

  reset(): void {
    for (const tr of this.tracks.values()) this.pool.push(tr);
    this.tracks.clear();
    this.lastTick = -1;
    this.started = false;
  }

  /**
   * Yeni bir durum geldi mi? `tick` değiştiyse varış zamanını ölçer ve true
   * döner; çağıran o zaman her varlığın konumunu `push` eder.
   */
  beginSnapshot(tick: number, nowMs: number): boolean {
    if (tick === this.lastTick) return false;
    if (tick < this.lastTick) this.reset(); // yeni oda / yeni sefer
    const serverMs = tick * TICK_MS;
    const offset = nowMs - serverMs;
    if (!this.started || nowMs - this.lastArrival > GAP_RESET_MS) {
      this.base = offset;
      this.jitEnv = 0;
      if (!this.started) { this.renderMs = serverMs - this.delayMs; this.delaySm = this.delayMs; }
      this.started = true;
    } else if (offset < this.base) {
      this.base = offset;
    } else {
      // Saat kayması için taban çok yavaş yukarı süzülür.
      this.base += (offset - this.base) * 0.002;
      const jit = offset - this.base;
      this.jitEnv = jit > this.jitEnv ? jit : this.jitEnv * 0.985 + jit * 0.015;
    }
    this.lastArrival = nowMs;
    this.lastTick = tick;
    this.ingestN++;
    return true;
  }

  push(id: string, tick: number, x: number, y: number, facing: Direction): void {
    let tr = this.tracks.get(id);
    if (!tr) {
      tr = this.pool.pop() ?? new Track();
      tr.n = 0; tr.head = 0;
      this.tracks.set(id, tr);
    }
    const t = tick * TICK_MS;
    if (tr.n > 0) {
      const last = (tr.head + SAMPLES - 1) % SAMPLES;
      const dx = x - tr.x[last], dy = y - tr.y[last];
      if (dx * dx + dy * dy > TELEPORT_TILES * TELEPORT_TILES) tr.n = 0;
      else if (t <= tr.t[last]) { tr.x[last] = x; tr.y[last] = y; tr.f[last] = FACING_CODE[facing]; tr.seen = this.ingestN; return; }
    }
    const i = tr.head;
    tr.t[i] = t; tr.x[i] = x; tr.y[i] = y; tr.f[i] = FACING_CODE[facing];
    tr.head = (i + 1) % SAMPLES;
    if (tr.n < SAMPLES) tr.n++;
    tr.seen = this.ingestN;
  }

  /**
   * [smooth] Çizim saati izin ilk örneğine ulaştı mı? Yeni mermi sunucu
   * saatinde doğar, çizim saati ~bir tick + titreme geriden akar: o arada mermi
   * doğduğu noktada asılı duruyordu (atan kahraman henüz oraya varmamışken).
   * İz yoksa true (eski davranış).
   */
  born(id: string): boolean {
    const tr = this.tracks.get(id);
    if (!tr || tr.n === 0) return true;
    const oldest = (tr.head + SAMPLES - tr.n) % SAMPLES;
    return this.renderMs >= tr.t[oldest];
  }

  /** Görünmeyen (gömülen, uçan) varlığın izini bırakır: çıktığı yerde kaymadan belirsin. */
  forget(id: string): void {
    const tr = this.tracks.get(id);
    if (!tr) return;
    this.tracks.delete(id);
    this.pool.push(tr);
  }

  /** Son birkaç durumda gelmeyen izleri havuza döndürür (seyrek çağrılır). */
  sweep(): void {
    for (const id of this.tracks.keys()) { // [perf] no entry arrays
      const tr = this.tracks.get(id);
      if (tr && this.ingestN - tr.seen > 40) { this.tracks.delete(id); this.pool.push(tr); }
    }
  }

  /** Çizim saatini ilerletir (kare başına bir kez). */
  advance(dtMs: number, nowMs: number): void {
    if (!this.started) return;
    // The delay target eases (rises fast, falls slowly) instead of jumping with
    // every late packet; the clock then corrects at a time-based rate.
    const want = this.delayMs;
    const kd = 1 - Math.exp(-dtMs / (want > this.delaySm ? 120 : 1500));
    this.delaySm += (want - this.delaySm) * kd;
    const target = nowMs - this.base - this.delaySm;
    this.renderMs += dtMs;
    const err = target - this.renderMs;
    if (err > CLOCK_SNAP_MS || err < -CLOCK_SNAP_MS) this.renderMs = target;
    else {
      // Far behind (after a hitstop held the clock): catch up a little faster.
      const lim = dtMs * (err > 40 || err < -40 ? CLOCK_WARP_FAR : CLOCK_WARP);
      const c = err * (1 - Math.exp(-dtMs * 0.001 * CLOCK_GAIN));
      this.renderMs += c > lim ? lim : c < -lim ? -lim : c;
    }
  }

  /**
   * `id`'nin çizim saatindeki konumu `out`a (karo); iz yoksa false.
   * Saat en yeni örneği geçtiyse en yeni örnekte durur (duvara taşmaz).
   */
  sample(id: string): boolean {
    const tr = this.tracks.get(id);
    if (!tr || tr.n === 0) return false;
    const o = this.out;
    const newest = (tr.head + SAMPLES - 1) % SAMPLES;
    const rt = this.renderMs;
    if (tr.n === 1 || rt >= tr.t[newest]) {
      o.x = tr.x[newest]; o.y = tr.y[newest]; o.facing = FACING_OF[tr.f[newest]];
      o.vx = 0; o.vy = 0;
      if (tr.n > 1) {
        const p = (newest + SAMPLES - 1) % SAMPLES;
        const dt = tr.t[newest] - tr.t[p];
        const over = rt - tr.t[newest];
        if (dt > 0 && over < TICK_MS) {
          o.vx = (tr.x[newest] - tr.x[p]) / dt * 1000; o.vy = (tr.y[newest] - tr.y[p]) / dt * 1000;
          // [smooth] A late packet: coast a moment on the last velocity instead
          // of freezing (a one-frame stop read as a hitch). Short enough that a
          // turn or a wall costs at most a sliver, and the next sample lies on
          // the same line when the speed held.
          const e = (over < EXTRAP_MS ? over : EXTRAP_MS) * 0.001;
          o.x += o.vx * e; o.y += o.vy * e;
        }
      }
      return true;
    }
    // Yeniden eskiye: rt'yi çevreleyen iki örnek.
    let b = newest;
    for (let k = 1; k < tr.n; k++) {
      const a = (b + SAMPLES - 1) % SAMPLES;
      if (tr.t[a] <= rt) {
        const span = tr.t[b] - tr.t[a];
        const u = span > 0 ? (rt - tr.t[a]) / span : 1;
        o.x = tr.x[a] + (tr.x[b] - tr.x[a]) * u;
        o.y = tr.y[a] + (tr.y[b] - tr.y[a]) * u;
        o.facing = FACING_OF[u < 0.5 ? tr.f[a] : tr.f[b]];
        o.vx = span > 0 ? (tr.x[b] - tr.x[a]) / span * 1000 : 0;
        o.vy = span > 0 ? (tr.y[b] - tr.y[a]) / span * 1000 : 0;
        return true;
      }
      b = a;
    }
    // Saat en eski örnekten de geride (yeni iz): en eskide dur.
    o.x = tr.x[b]; o.y = tr.y[b]; o.facing = FACING_OF[tr.f[b]]; o.vx = 0; o.vy = 0;
    return true;
  }
}
