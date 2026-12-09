// ==========================================
// Dungeon Mates — Patlayacak şeyler ([blast-read])
//
// Sahibi (10 Ara 2026): "… düşmanın vuracağı şeyler patlayacak şeyler öldürücü
// saldırılar her şey daha iyi olmalı". Bir bakışta NE ZAMAN ve NE KADAR BÜYÜK
// okunsun:
//
//   Fitilci (bomber)   fitil yanarken kendi patlama dairesi: içten büyüyen disk
//                      (Geri sayım dili: vuruş anında kenara değer), giderek
//                      hızlanan yanıp sönme (sonunda kesintisiz), son 150 ms
//                      bütün dairede beyaz parlama, başında titreyen fitil
//                      kıvılcımı. Fitil yanarken öldürülürse "söndü" dumanı.
//   Barut Kalpli elit  canı azaldıkça ölüm patlamasının tam yarıçapında kesik
//                      halka, can düştükçe hızlanan nabız; ölünce patlar.
//   Kurulan tehlike    blast/brand (bomba, havan, varil, damga) patlayınca
//                      tam yarıçapta şok halkası, kıvılcım + moloz, is izi.
//
// Hepsi durum farkından (yeni socket olayı yok); sabit havuzlar, karede bellek
// ayırma yok. Patlama efektleri CombatFx / ParticleSystem / DecalSystem'e
// yazılır; kamera vuruşu sarsıntı bütçesinden ve azaltılmış hareketten geçer.
// ==========================================

import type { GameState, MonsterState, DangerState } from '../../../shared/types';
import {
  TILE_SIZE, TICK_MS, TELEGRAPH_NONE, MONSTER_BEHAVIOR, ATTACK_PROFILES, VOLATILE_DEATH_RADIUS,
  DANGER_LINE, DANGER_COLORS, BLAST_READ, fuseBlinkOn, dangerExplodes,
} from '../../../shared/types';
import type { CombatFx } from './CombatFx';
import type { Camera } from './Camera';
import type { ParticleSystem } from './ParticleSystem';
import { GROUND_OFFSET_X, GROUND_OFFSET_Y } from './SkillFx';
import { strokeEdge } from './ContentFx';
import { softDot, glowSprite } from './WorldFx';

const TAU = Math.PI * 2;

/** Renk körlüğü dostu çift (telegraflarla aynı). */
const HC_ARM = '#38bdf8';
const HC_NOW = '#fde047';
/** Lav zemininde sıcak renk kaybolur: kurulurken soğuk camgöbeği (ContentFx HOT_ARM ile aynı). */
const HOT_ARM = '#67e8f9';
const BLAST = DANGER_COLORS.blast;

const FIRE_CORE: readonly string[] = ['#ffffff', '#fef3c7', '#fde68a', '#fbbf24'];
const FIRE_BODY: readonly string[] = ['#fb923c', '#f97316', '#ef4444', '#fbbf24'];
const DEBRIS: readonly string[] = ['#57534e', '#78716c', '#44403c', '#a8a29e'];
const SMOKE: readonly string[] = ['#a8a29e', '#78716c', '#d6d3d1'];
const SPARK: readonly string[] = ['#fde68a', '#fbbf24', '#ffffff'];

export type BlastHooks = {
  scorch(wx: number, wy: number, scale: number): void;
  /** Yerel kahramana yakın patlama: küçük kamera vuruşu (sarsıntı bütçesi, azaltılmış hareket). */
  kick(strength: number): void;
};

/** Patlama türü — boyut ve renk. */
const K_BOMB = 0;
const K_BRAND = 1;
const K_VOLATILE = 2;

const MAX_FUSE = 24;
const MAX_DANGER = 48;

export class BlastFx {
  // --- Fitil izleri (fitilci ve Barut Kalpli elit), sabit havuz ---
  private readonly fId: string[] = new Array<string>(MAX_FUSE).fill('');
  private readonly fKind = new Uint8Array(MAX_FUSE); // 0 fitilci, 1 Barut Kalpli
  private readonly fP = new Float32Array(MAX_FUSE);
  private readonly fDp = new Float32Array(MAX_FUSE);
  private readonly fAt = new Float64Array(MAX_FUSE);
  private readonly fX = new Float32Array(MAX_FUSE);
  private readonly fY = new Float32Array(MAX_FUSE);
  private readonly fArmed = new Uint8Array(MAX_FUSE); // fitilci: fitil yanıyor
  private readonly fHp = new Float32Array(MAX_FUSE); // Barut Kalpli: can oranı
  private readonly fSeen = new Uint32Array(MAX_FUSE);

  // --- Patlayıcı tehlike izleri (blast, brand) ---
  private readonly dId: string[] = new Array<string>(MAX_DANGER).fill('');
  private readonly dArm = new Int32Array(MAX_DANGER);
  private readonly dKind = new Uint8Array(MAX_DANGER);
  private readonly dX = new Float32Array(MAX_DANGER);
  private readonly dY = new Float32Array(MAX_DANGER);
  private readonly dR = new Float32Array(MAX_DANGER);
  private readonly dLine = new Uint8Array(MAX_DANGER);
  private readonly dLen = new Float32Array(MAX_DANGER);
  private readonly dDx = new Float32Array(MAX_DANGER);
  private readonly dDy = new Float32Array(MAX_DANGER);
  private readonly dSeen = new Uint32Array(MAX_DANGER);

  private frame = 0;
  private primed = false;
  private kickedFrame = -1;
  private readonly bombDp = 1 / Math.max(1, ATTACK_PROFILES.bomber.windupTicks);

  constructor(
    private readonly fx: CombatFx,
    private readonly particles: ParticleSystem,
    private readonly hooks: BlastHooks,
  ) {}

  /** Yeni kat / yeniden bağlanma: izler unutulur, ilk güncelleme yalnız hazırlar. */
  reset(): void {
    this.fId.fill('');
    this.dId.fill('');
    this.primed = false;
  }

  /**
   * Durumu oku, patlayanları patlat. Her karede bir kez (yeni durum gelmese de
   * çağrılabilir: değişmeyen değer yeni iz açmaz).
   */
  update(
    state: GameState, monsters: MonsterState[], arrivedAt: number,
    localX: number, localY: number, particlesOn: boolean,
  ): void {
    const f = ++this.frame;
    const emit = this.primed;
    let shortFuse = false;
    const mods = state.currentFloorModifiers;
    if (mods) for (let i = 0; i < mods.length; i++) if (mods[i].id === 'short_fuse') { shortFuse = true; break; }

    // --- Fitilciler ve Barut Kalpli elitler ---
    for (let i = 0; i < monsters.length; i++) {
      const m = monsters[i];
      const bomber = m.type === 'bomber';
      const vol = m.isElite && (m.eliteAffix === 'volatile' || m.eliteAffix2 === 'volatile' || shortFuse);
      if (!bomber && !vol) continue;
      let s = this.findFuse(m.id);
      if (!m.alive) continue; // ölüm aşağıda, görülmeyen iz olarak
      const armed = bomber && m.telegraphKind !== TELEGRAPH_NONE;
      if (s < 0) {
        if (bomber && !armed) continue;
        s = this.freeFuse();
        if (s < 0) continue;
        this.fId[s] = m.id;
        this.fKind[s] = bomber ? 0 : 1;
        this.fP[s] = -1;
        this.fDp[s] = this.bombDp;
        this.fAt[s] = arrivedAt;
      }
      this.fSeen[s] = f;
      this.fX[s] = m.position.x;
      this.fY[s] = m.position.y;
      this.fHp[s] = m.maxHp > 0 ? m.hp / m.maxHp : 1;
      if (bomber) {
        // Fitil yanmıyorsa iz tutulmaz (öldürülmesi patlama değil).
        if (!armed) { this.fId[s] = ''; continue; }
        const p = m.attackProgress;
        if (p !== this.fP[s]) {
          const step = p - this.fP[s];
          if (this.fArmed[s] && step > 0.005 && step < 0.5) this.fDp[s] = step;
          this.fP[s] = p;
          this.fAt[s] = arrivedAt;
        }
        this.fArmed[s] = 1;
      }
    }
    // Görülmeyen ya da ölen: patladı mı, söndü mü?
    for (let s = 0; s < MAX_FUSE; s++) {
      if (this.fId[s] === '' || this.fSeen[s] === f) continue;
      const wx = this.fX[s] * TILE_SIZE + GROUND_OFFSET_X;
      const wy = this.fY[s] * TILE_SIZE + GROUND_OFFSET_Y;
      if (emit) {
        if (this.fKind[s] === 0) {
          if (this.fArmed[s]) {
            // Sunucu fitili ilerlemenin son tick'inde bitirir: son görülen değer
            // birden bir buçuk tick'ten az uzaktaysa patladı, değilse öldürüldü.
            if (this.fP[s] + this.fDp[s] * 1.5 >= 1) {
              this.detonate(wx, wy, MONSTER_BEHAVIOR.bomber.blastRadius, K_BOMB, localX, localY, particlesOn);
            } else if (particlesOn) {
              this.fizzle(wx, wy);
            }
          }
        } else {
          this.detonate(wx, wy, VOLATILE_DEATH_RADIUS, K_VOLATILE, localX, localY, particlesOn);
        }
      }
      this.fId[s] = '';
    }

    // --- Patlayıcı tehlikeler ---
    const dangers = state.dangers;
    if (dangers) {
      for (const id in dangers) {
        const d = dangers[id];
        if (!dangerExplodes(d.kind)) continue;
        let s = this.findDanger(id);
        if (s < 0) {
          if (d.armLeft <= 0) continue;
          s = this.freeDanger();
          if (s < 0) continue;
          this.dId[s] = id;
        }
        this.dSeen[s] = f;
        this.trackDanger(s, d);
        if (d.armLeft <= 0) {
          if (emit) this.detonateDanger(s, localX, localY, particlesOn);
          this.dId[s] = '';
        }
      }
    }
    for (let s = 0; s < MAX_DANGER; s++) {
      if (this.dId[s] === '' || this.dSeen[s] === f) continue;
      // Kurulma bitip silinen (kalıcılığı yok): son görülen 1-2 tick kalmıştı.
      if (emit && this.dArm[s] <= 2) this.detonateDanger(s, localX, localY, particlesOn);
      this.dId[s] = '';
    }
    this.primed = true;
  }

  /**
   * Zemin katmanı (varlıkların altında): fitilcinin patlama dairesi ve Barut
   * Kalpli uyarı halkası. `over` = efektlerin üstündeki kenar geçişi (dolgusuz)
   * + fitil kıvılcımı ve son vuruş parlaması.
   */
  render(
    ctx: CanvasRenderingContext2D, camX: number, camY: number, nowMs: number,
    highContrast: boolean, hot: boolean, over: boolean, frame: number,
  ): void {
    for (let s = 0; s < MAX_FUSE; s++) {
      if (this.fId[s] === '') continue;
      const sx = this.fX[s] * TILE_SIZE - camX + GROUND_OFFSET_X;
      const sy = this.fY[s] * TILE_SIZE - camY + GROUND_OFFSET_Y;
      if (this.fKind[s] === 0) {
        if (!this.fArmed[s]) continue;
        this.drawFuse(ctx, s, sx, sy, nowMs, highContrast, hot, over, frame);
      } else if (!over) {
        this.drawVolatile(ctx, s, sx, sy, frame, highContrast);
      }
    }
  }

  /** Fitilci emit60 karesinde: fitilden kıvılcım. */
  emitSparks(camera: Camera): void {
    for (let s = 0; s < MAX_FUSE; s++) {
      if (this.fId[s] === '' || this.fKind[s] !== 0 || !this.fArmed[s]) continue;
      const wx = this.fX[s] * TILE_SIZE + GROUND_OFFSET_X;
      const wy = this.fY[s] * TILE_SIZE + GROUND_OFFSET_Y - FUSE_HEAD_PX;
      if (!camera.isVisible(wx - 8, wy - 8, 16, 16)) continue;
      const p = Math.max(0, this.fP[s]);
      if (Math.random() < 0.35 + p * 0.6) {
        this.particles.burst(wx, wy, 1, SPARK, 14, 34 + p * 30, 0.8, 1.6, 0.15, 0.32, 60, 0.92, -Math.PI / 2, Math.PI * 0.9, 'circle', 1);
      }
    }
  }

  // ------------------------------------------------------------------

  private drawFuse(
    ctx: CanvasRenderingContext2D, s: number, sx: number, sy: number, nowMs: number,
    highContrast: boolean, hot: boolean, over: boolean, frame: number,
  ): void {
    const dp = this.fDp[s];
    const age = Math.min(1, Math.max(0, (nowMs - this.fAt[s]) / TICK_MS));
    const p = Math.min(1, Math.max(0, this.fP[s] + dp * age));
    const durMs = TICK_MS / dp;
    const remMs = (1 - p) * durMs;
    const r = MONSTER_BEHAVIOR.bomber.blastRadius * TILE_SIZE;
    const on = fuseBlinkOn(p, durMs);
    const imminent = p > 0.8;
    const final = remMs <= BLAST_READ.finalBeatMs;
    const arm = highContrast ? HC_ARM : hot ? HOT_ARM : BLAST.arm;
    const now = highContrast ? HC_NOW : '#ffffff';
    ctx.save();
    if (!over) {
      // Dolgu ve içten büyüyen disk (Geri sayım: vuruş anında kenara değer).
      ctx.globalAlpha = 0.1 + p * 0.18 + (on ? 0.06 : 0);
      ctx.fillStyle = arm;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = 0.18 + p * 0.2;
      ctx.beginPath();
      ctx.arc(sx, sy, r * p, 0, TAU);
      ctx.fill();
      // Diskin cephesi: ince parlak çizgi, kenara yaklaşırken belirginleşir.
      if (p > 0.05) {
        ctx.globalAlpha = 0.35 + p * 0.45;
        ctx.strokeStyle = highContrast ? HC_NOW : BLAST.glow;
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.arc(sx, sy, r * p, 0, TAU);
        ctx.stroke();
      }
    }
    // Kenar: patlamanın tam sınırı. Yanınca beyaz ve kalın, sönünce kendi rengi.
    ctx.globalAlpha = over ? (on ? 0.95 : 0.6) : (on ? 1 : 0.7);
    ctx.strokeStyle = on || imminent ? now : arm;
    ctx.lineWidth = imminent ? 1.8 : on ? 1.4 : 1;
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, TAU);
    strokeEdge(ctx);
    if (on && !over) {
      // Yanış nabzı: kenarın dışında soluk ikinci çizgi.
      ctx.globalAlpha = 0.35;
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.arc(sx, sy, r + 1.6, 0, TAU);
      ctx.stroke();
    }
    if (over) {
      // Son vuruş: bütün daire beyaza döner — "şimdi".
      if (final) {
        const k = 1 - remMs / BLAST_READ.finalBeatMs;
        ctx.globalAlpha = 0.18 + k * 0.42;
        ctx.fillStyle = now;
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, TAU);
        ctx.fill();
      }
      // Fitil kıvılcımı: başın üstünde, yanınca büyük ve beyaz.
      const hx = sx;
      const hy = sy - FUSE_HEAD_PX;
      const flick = 0.75 + 0.25 * Math.sin(frame * 1.7 + s);
      const glow = glowSprite(on ? '#fde68a' : '#f97316');
      if (glow) {
        const gs = (on ? 26 : 16) * flick;
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = on ? 0.85 : 0.55;
        ctx.drawImage(glow, hx - gs / 2, hy - gs / 2, gs, gs);
        ctx.globalCompositeOperation = 'source-over';
      }
      const dot = softDot(on ? '#ffffff' : '#fbbf24');
      if (dot) {
        const ds = (on ? 6 : 4) * flick;
        ctx.globalAlpha = 1;
        ctx.drawImage(dot, hx - ds / 2, hy - ds / 2, ds, ds);
      }
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  private drawVolatile(
    ctx: CanvasRenderingContext2D, s: number, sx: number, sy: number, frame: number, highContrast: boolean,
  ): void {
    const hp = this.fHp[s];
    if (hp >= BLAST_READ.volatileWarnHp) return;
    // Can azaldıkça nabız hızlanır: ölüm = patlama.
    const k = 1 - hp / BLAST_READ.volatileWarnHp;
    const pulse = 0.5 + 0.5 * Math.sin(frame * (0.08 + k * 0.22));
    const r = VOLATILE_DEATH_RADIUS * TILE_SIZE;
    ctx.save();
    ctx.globalAlpha = 0.05 + k * 0.07;
    ctx.fillStyle = highContrast ? HC_ARM : BLAST.arm;
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, TAU);
    ctx.fill();
    ctx.setLineDash(VOLATILE_DASH);
    ctx.lineDashOffset = -frame * 0.3;
    ctx.globalAlpha = 0.25 + k * 0.3 + pulse * 0.25;
    ctx.strokeStyle = highContrast ? HC_NOW : BLAST.core;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, TAU);
    ctx.stroke();
    ctx.setLineDash(NO_DASH);
    ctx.lineDashOffset = 0;
    // Gövdede kor: barut kalbi.
    const glow = glowSprite('#f97316');
    if (glow) {
      const gs = 18 + pulse * 10 * k;
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.25 + k * 0.35 * pulse;
      ctx.drawImage(glow, sx - gs / 2, sy - 10 - gs / 2, gs, gs);
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  private trackDanger(s: number, d: DangerState): void {
    this.dArm[s] = d.armLeft;
    this.dKind[s] = d.kind === 'brand' ? K_BRAND : K_BOMB;
    this.dX[s] = d.position.x;
    this.dY[s] = d.position.y;
    this.dR[s] = d.radius;
    this.dLine[s] = d.shape === DANGER_LINE ? 1 : 0;
    this.dLen[s] = d.length;
    this.dDx[s] = d.dirX;
    this.dDy[s] = d.dirY;
  }

  private detonateDanger(s: number, lx: number, ly: number, particlesOn: boolean): void {
    const x = this.dX[s] * TILE_SIZE + GROUND_OFFSET_X;
    const y = this.dY[s] * TILE_SIZE + GROUND_OFFSET_Y;
    if (this.dLine[s]) {
      // Yuvarlanan varil şeridi: şerit boyunca üç küçük patlama.
      const len = this.dLen[s] * TILE_SIZE;
      for (let i = 0; i < 3; i++) {
        const t = (i + 0.5) / 3;
        this.detonate(x + this.dDx[s] * len * t, y + this.dDy[s] * len * t, this.dR[s] * 1.2, K_BOMB, lx, ly, particlesOn, i > 0);
      }
      return;
    }
    this.detonate(x, y, this.dR[s], this.dKind[s], lx, ly, particlesOn);
  }

  /**
   * Patlama: tam yarıçapta biten şok halkası (dairenin nereye kadar vurduğu),
   * beyaz çekirdek, kıvılcım + moloz, is izi ve yakındaysa küçük kamera vuruşu.
   * `wx/wy` dünya pikseli (zemin noktası), `rTiles` vuruş yarıçapı.
   */
  private detonate(
    wx: number, wy: number, rTiles: number, kind: number,
    lx: number, ly: number, particlesOn: boolean, quiet = false,
  ): void {
    const r = rTiles * TILE_SIZE;
    const big = kind !== K_BRAND;
    const hue = kind === K_BRAND ? DANGER_COLORS.brand.core : '#fb923c';
    // Vuruşun sınırı bir an yerinde parlar (tam yarıçap), şok halkası içeriden ona koşar.
    this.fx.ring(wx, wy, r, r * 1.03, 0.2, '#ffffff', 2.2, 1);
    this.fx.ring(wx, wy, r * 0.2, r, 0.18, '#fff7ed', 2.4, 1);
    this.fx.ring(wx, wy, r * 0.6, r * 1.1, 0.42, hue, 1.6, 1);
    if (!quiet) {
      this.fx.glint(wx, wy - 2, big ? 16 : 11, 0.18, '#fff7ed');
      this.fx.ring(wx, wy, 2, r * 0.55, 0.22, '#fde68a', 3, 0.6);
    }
    if (particlesOn) {
      this.particles.burst(wx, wy - 2, quiet ? 6 : 12, FIRE_CORE, 20, r * 2.4, 1.5, 3.2, 0.14, 0.3, -20, 0.86, 0, TAU, 'circle', 2);
      this.particles.burst(wx, wy - 2, quiet ? 6 : 14, FIRE_BODY, r * 1.2, r * 3.4, 1.2, 2.6, 0.22, 0.48, 40, 0.88, 0, TAU, 'circle', 2);
      if (big && !quiet) {
        this.particles.burst(wx, wy - 1, 10, DEBRIS, 30, r * 2.6, 1, 2.2, 0.4, 0.75, 220, 0.94, -Math.PI / 2, Math.PI * 1.5, 'square', 1, false);
        this.particles.burst(wx, wy - 4, 6, SMOKE, 6, 22, 3, 5, 0.6, 1.1, -24, 0.9, -Math.PI / 2, Math.PI, 'circle', 0);
      }
    }
    this.hooks.scorch(wx, wy, Math.max(0.6, r / 24));
    // Yerel kahraman vuruş alanına yakınsa kamera bir kez (karede bir) titrer.
    if (lx === lx && this.kickedFrame !== this.frame) {
      const dx = lx * TILE_SIZE + GROUND_OFFSET_X - wx;
      const dy = ly * TILE_SIZE + GROUND_OFFSET_Y - wy;
      const reach = r + 3 * TILE_SIZE;
      if (dx * dx + dy * dy <= reach * reach) {
        this.kickedFrame = this.frame;
        this.hooks.kick(big ? 1 : 0.6);
      }
    }
  }

  /** Fitil yanarken öldürülen fitilci: patlamaz, duman ve sönük kıvılcım. */
  private fizzle(wx: number, wy: number): void {
    this.particles.burst(wx, wy - 6, 8, SMOKE, 6, 26, 2, 4, 0.5, 1, -30, 0.9, -Math.PI / 2, Math.PI * 0.8, 'circle', 1);
    this.particles.burst(wx, wy - FUSE_HEAD_PX, 4, SPARK, 10, 30, 0.8, 1.4, 0.12, 0.25, 90, 0.9, -Math.PI / 2, Math.PI, 'circle', 1);
    this.fx.ring(wx, wy, 3, 14, 0.3, '#a8a29e', 1, 1);
  }

  private findFuse(id: string): number {
    for (let s = 0; s < MAX_FUSE; s++) if (this.fId[s] === id) return s;
    return -1;
  }
  private freeFuse(): number {
    for (let s = 0; s < MAX_FUSE; s++) if (this.fId[s] === '') { this.fArmed[s] = 0; return s; }
    return -1;
  }
  private findDanger(id: string): number {
    for (let s = 0; s < MAX_DANGER; s++) if (this.dId[s] === id) return s;
    return -1;
  }
  private freeDanger(): number {
    for (let s = 0; s < MAX_DANGER; s++) if (this.dId[s] === '') return s;
    return -1;
  }
}

/** Fitilin başı: zemin noktasının bu kadar üstü (fitilcinin kafası, bombanın fitili). */
const FUSE_HEAD_PX = 20;
const VOLATILE_DASH: number[] = [4, 3];
const NO_DASH: number[] = [];
