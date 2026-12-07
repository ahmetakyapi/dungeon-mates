// ==========================================
// Dungeon Mates — Ulti sinematikleri
//
// Ulti olayı (`ultimate_activated`) geldiğinde her ultinin kendi büyük,
// zamana yayılmış görüntüsü: Öfke Hücumu öne yürüyen beş kesik, Bıçak
// Fırtınası dönen üç halka-kesik, Delici Salvo sekiz ışık çizgisi, Arkan Nova
// üç renkli genişleyen dalga, İlahi Müdahale ışık sütunu. Sunucu hasarı
// zaten hesaplamış; burası yalnız durum farkından (olaydan) görüntü üretir.
//
// Adımlar sabit havuzda zamanlanır (`schedule`), her kare süresi gelenler
// CombatFx'e (halka, iz, parıltı, sütun) ve parçacık sistemine aktarılır.
// Kare başına nesne üretilmez.
// ==========================================

import type { CombatFx } from './CombatFx';
import { SMEAR_ARC, SMEAR_THRUST } from './CombatFx';
import type { ParticleSystem } from './ParticleSystem';
import { TILE_SIZE } from '../../../shared/types';

/** Görsel ayarlar (px dünya, ms). Nova yarıçapı sunucunun Arkan Nova'sıyla aynı (Player.useUltimate, 6 karo). */
const ULT_FX = {
  rush: { startPx: 8, stepPx: 7, stepMs: 65, spanRad: 2.9, radiusPx: 20, thickPx: 7 },
  storm: { radiusPx: 18, radiusStepPx: 10, stepMs: 90, reachPx: 62 },
  volley: { spreadRad: Math.PI * 0.7, lengthPx: 70, stepMs: 18 },
  nova: { radiusTiles: 6, stepMs: 90 },
  divine: { pillarPx: 96, ringPx: 64 },
} as const;

const SLOTS = 64;

const STEP_ARC = 0;
const STEP_THRUST = 1;
const STEP_RING = 2;
const STEP_GLINT = 3;
const STEP_PILLAR = 4;
const STEP_SPARKS = 5;

const COLORS = [
  '#ef4444', '#fde68a', '#ffffff', '#fca5a5', // 0-3 savaşçı
  '#67e8f9', '#cffafe', // 4-5 haydut
  '#22c55e', '#bbf7d0', // 6-7 okçu
  '#f97316', '#38bdf8', '#a3e635', '#a78bfa', // 8-11 büyücü
  '#fde68a', '#fff7d6', // 12-13 şifacı
  '#bef264', // 14 simyacı
] as const;

export class UltFx {
  private readonly at = new Float64Array(SLOTS);
  private readonly kind = new Uint8Array(SLOTS);
  private readonly x = new Float32Array(SLOTS);
  private readonly y = new Float32Array(SLOTS);
  private readonly ang = new Float32Array(SLOTS);
  private readonly a = new Float32Array(SLOTS);
  private readonly b = new Float32Array(SLOTS);
  private readonly c = new Float32Array(SLOTS);
  private readonly color = new Uint8Array(SLOTS);
  private readonly used = new Uint8Array(SLOTS);
  private next = 0;
  private pending = 0;

  constructor(private readonly fx: CombatFx, private readonly particles: ParticleSystem) {}

  private schedule(at: number, kind: number, x: number, y: number, ang: number, a: number, b: number, c: number, color: number): void {
    const i = this.next;
    this.next = (i + 1) % SLOTS;
    if (!this.used[i]) this.pending++;
    this.used[i] = 1;
    this.at[i] = at; this.kind[i] = kind; this.x[i] = x; this.y[i] = y; this.ang[i] = ang;
    this.a[i] = a; this.b[i] = b; this.c[i] = c; this.color[i] = color;
  }

  /**
   * Ultinin sinematiğini başlat. (wx, wy) kahramanın gövde merkezi (dünya px),
   * `angle` nişan yönü (radyan).
   */
  play(now: number, kind: string, wx: number, wy: number, angle: number): void {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    switch (kind) {
      case 'berserker_rush': {
        // Beş kesik öne doğru yürür, sağlı sollu; sonunda yere inen şok.
        const T = ULT_FX.rush;
        for (let k = 0; k < 5; k++) {
          const d = T.startPx + k * T.stepPx;
          const mirror = k % 2 === 0 ? 1 : -1;
          this.schedule(now + k * T.stepMs, STEP_ARC, wx + cos * d, wy + sin * d, angle + mirror * 0.18,
            T.spanRad * mirror, T.radiusPx + k * 2, T.thickPx, k % 2 === 0 ? 0 : 1);
          this.schedule(now + k * T.stepMs, STEP_SPARKS, wx + cos * (d + 10), wy + sin * (d + 10), angle, 0, 0, 0, 0);
        }
        const end = T.startPx + 5 * T.stepPx;
        this.schedule(now + 5 * T.stepMs, STEP_THRUST, wx, wy, angle, end + 18, 4, 0, 2);
        this.schedule(now + 5 * T.stepMs, STEP_RING, wx + cos * end, wy + sin * end, 0, 4, 46, 0.5, 0);
        this.schedule(now + 5 * T.stepMs + 40, STEP_RING, wx + cos * end, wy + sin * end, 0, 2, 30, 0.35, 3);
        this.schedule(now + 5 * T.stepMs, STEP_GLINT, wx + cos * end, wy + sin * end - 4, 0, 16, 0.35, 0, 2);
        break;
      }
      case 'blade_storm': {
        // Üç dönen kesik halkası, her biri bir öncekinden geniş; iki dalga.
        const T = ULT_FX.storm;
        for (let k = 0; k < 3; k++) {
          const r = T.radiusPx + k * T.radiusStepPx;
          this.schedule(now + k * T.stepMs, STEP_ARC, wx, wy, angle + k * 2.1, 5.6 * (k % 2 === 0 ? 1 : -1), r, 5 - k, k === 1 ? 5 : 4);
        }
        this.schedule(now, STEP_RING, wx, wy, 0, 6, T.reachPx, 0.45, 4);
        this.schedule(now + 120, STEP_RING, wx, wy, 0, 4, T.reachPx * 0.75, 0.35, 5);
        this.schedule(now, STEP_GLINT, wx, wy - 6, 0, 14, 0.3, 0, 5);
        break;
      }
      case 'piercing_volley': {
        // Sekiz ışık çizgisi, sunucunun yelpazesiyle aynı açılar (126°).
        const T = ULT_FX.volley;
        for (let k = 0; k < 8; k++) {
          const a = angle + (k - 3.5) * (T.spreadRad / 7);
          const delay = Math.abs(k - 3.5) * T.stepMs;
          this.schedule(now + delay, STEP_THRUST, wx + Math.cos(a) * 6, wy + Math.sin(a) * 6, a, T.lengthPx, 4.5, 0, 6);
          this.schedule(now + delay + 16, STEP_THRUST, wx + Math.cos(a) * 9, wy + Math.sin(a) * 9, a, T.lengthPx * 0.8, 1.6, 0, 7);
        }
        this.schedule(now, STEP_RING, wx + cos * 8, wy + sin * 8, 0, 3, 26, 0.3, 7);
        this.schedule(now, STEP_GLINT, wx + cos * 8, wy + sin * 8 - 2, 0, 12, 0.28, 0, 7);
        break;
      }
      case 'arcane_nova': {
        // Ateş, buz ve zehir: üç dalga sırayla, ultinin gerçek yarıçapına kadar.
        const T = ULT_FX.nova;
        const reach = T.radiusTiles * TILE_SIZE;
        this.schedule(now, STEP_RING, wx, wy, 0, 6, reach, 0.55, 8);
        this.schedule(now + T.stepMs, STEP_RING, wx, wy, 0, 6, reach * 0.92, 0.55, 9);
        this.schedule(now + T.stepMs * 2, STEP_RING, wx, wy, 0, 6, reach * 0.84, 0.55, 10);
        this.schedule(now, STEP_PILLAR, wx, wy + 6, 0, 14, 70, 0.6, 11);
        this.schedule(now, STEP_GLINT, wx, wy - 8, 0, 22, 0.4, 0, 11);
        break;
      }
      case 'divine_intervention': {
        const T = ULT_FX.divine;
        this.schedule(now, STEP_PILLAR, wx, wy + 6, 0, 18, T.pillarPx, 0.9, 12);
        this.schedule(now, STEP_RING, wx, wy, 0, 4, T.ringPx, 0.6, 12);
        this.schedule(now + 140, STEP_RING, wx, wy, 0, 4, T.ringPx * 0.7, 0.5, 13);
        this.schedule(now, STEP_GLINT, wx, wy - 14, 0, 20, 0.45, 0, 13);
        break;
      }
      case 'grand_mixture':
        this.schedule(now, STEP_RING, wx, wy, 0, 3, 22, 0.3, 14);
        break;
    }
  }

  /** Süresi gelen adımları efekt havuzlarına aktar. */
  update(now: number, particlesOn: boolean): void {
    if (this.pending === 0) return;
    for (let i = 0; i < SLOTS; i++) {
      if (!this.used[i] || this.at[i] > now) continue;
      this.used[i] = 0;
      this.pending--;
      const col = COLORS[this.color[i]];
      const x = this.x[i], y = this.y[i];
      switch (this.kind[i]) {
        case STEP_ARC: this.fx.smear(SMEAR_ARC, x, y, this.ang[i], this.a[i], this.b[i], this.c[i], 0.3, col); break;
        case STEP_THRUST: this.fx.smear(SMEAR_THRUST, x, y, this.ang[i], 0, this.a[i], this.b[i], 0.3, col); break;
        case STEP_RING: this.fx.ring(x, y, this.a[i], this.b[i], this.c[i], col, 2.5, 0.8); break;
        case STEP_GLINT: this.fx.glint(x, y, this.a[i], this.b[i], col); break;
        case STEP_PILLAR: this.fx.pillar(x, y, this.a[i], this.b[i], this.c[i], col); break;
        case STEP_SPARKS: if (particlesOn) this.particles.emitCriticalHit(x, y); break;
      }
    }
  }

  clear(): void {
    this.used.fill(0);
    this.pending = 0;
  }
}
