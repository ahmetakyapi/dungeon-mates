// ==========================================
// Dungeon Mates — Vuruş efektleri (combat juice)
//
// Sabit havuzlu, kare başına hiç nesne üretmeyen efektler:
//   - halka: çarpma, büyü, doğuş, seviye atlama dalgaları
//   - parıltı: kritik vuruşta dört kollu ışık yıldızı
//   - darbe yıldızı ([hit-pop]): her isabette darbe yönüne uzanan kısa ışık patlaması
//   - savurma izi (smear): kılıç yayı, mızrak hamlesi, atış ağzı
//   - ışık sütunu: dirilme ve seviye atlama
//   - seviye rozeti: altın madalyon + sayı, yaylanarak belirir, yükselip söner
//   - kırık parçalar: boyama canavar ölünce kendi resminden kesilen
//     parçalara ayrılır, yere düşüp seker ve söner; ruhlar yukarı dağılır.
//
// Hepsi dünya koordinatında tutulur, `render` kamera kaydırmasını uygular.
// Havuz dolunca en eski yuva yeniden kullanılır.
// ==========================================

import { uiFont, uiDisplayFont } from '../uiFont';
import { glowSprite, softDot, drawSparkle } from './WorldFx';
import { artBody, artPad, DEATH_CRUMPLE, DEATH_SPLAT, DEATH_DROP, DEATH_DISSOLVE } from './EntityArt';

const RINGS = 32;
const GLINTS = 16;
const SMEARS = 32;
const PILLARS = 8;
const SHARDS = 144;
const BADGES = 4;
/** [anim] Whole-body death sequences (crumple, splat, drop, dissolve). */
const CORPSES = 24;
/** [hit-pop] Directional impact flares: one per landed hit, short-lived. */
const IMPACTS = 24;

/** Rozet bitmap'inin çözünürlüğü (mantıksal pikselin katı) ve mantıksal boyu. */
const BADGE_RES = 4;
const BADGE_W = 34;
const BADGE_H = 30;
/** Seviye başına bir kez çizilen rozet; kare başına yalnız drawImage. */
const badgeCache = new Map<number, HTMLCanvasElement>();

function badgeCanvas(level: number): HTMLCanvasElement | null {
  const hit = badgeCache.get(level);
  if (hit) return hit;
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = BADGE_W * BADGE_RES;
  c.height = BADGE_H * BADGE_RES;
  const g = c.getContext('2d');
  if (!g) return null;
  g.scale(BADGE_RES, BADGE_RES);
  const cx = BADGE_W / 2;
  const cy = 11;
  // Kurdele: madalyonun altında, "Seviye" yazısı
  g.fillStyle = '#2a1a06';
  g.beginPath();
  g.roundRect(cx - 14, cy + 6, 28, 9, 2.5);
  g.fill();
  g.fillStyle = '#c0392b';
  g.beginPath();
  g.roundRect(cx - 13, cy + 7, 26, 7, 2);
  g.fill();
  g.fillStyle = '#ffe9c4';
  g.font = `800 5.4px ${uiFont()}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('Seviye', cx, cy + 10.7);
  // Madalyon: koyu kontur, altın gövde, üstte parlama
  g.fillStyle = '#2a1a06';
  g.beginPath(); g.arc(cx, cy, 9.6, 0, Math.PI * 2); g.fill();
  const grad = g.createRadialGradient(cx - 3, cy - 4, 1, cx, cy, 9);
  grad.addColorStop(0, '#fff3cc');
  grad.addColorStop(0.45, '#f0c05a');
  grad.addColorStop(1, '#a26a18');
  g.fillStyle = grad;
  g.beginPath(); g.arc(cx, cy, 8.4, 0, Math.PI * 2); g.fill();
  g.strokeStyle = 'rgba(255, 244, 210, 0.7)';
  g.lineWidth = 0.6;
  g.beginPath(); g.arc(cx, cy, 6.9, 0, Math.PI * 2); g.stroke();
  g.fillStyle = '#2a1a06';
  g.font = `700 ${level >= 10 ? 8.4 : 10}px ${uiDisplayFont()}`;
  g.fillText(String(level), cx, cy + 0.6);
  badgeCache.set(level, c);
  return c;
}

/** Savurma izinin türü. */
export const SMEAR_ARC = 0;
export const SMEAR_THRUST = 1;

export class CombatFx {
  // --- Halkalar ---
  private readonly rX = new Float32Array(RINGS);
  private readonly rY = new Float32Array(RINGS);
  private readonly rR0 = new Float32Array(RINGS);
  private readonly rR1 = new Float32Array(RINGS);
  private readonly rLife = new Float32Array(RINGS);
  private readonly rMax = new Float32Array(RINGS);
  private readonly rW = new Float32Array(RINGS);
  /** Yassılık: 1 daire, <1 yerde yatan elips. */
  private readonly rFlat = new Float32Array(RINGS);
  private readonly rColor: string[] = new Array<string>(RINGS).fill('#ffffff');
  /** Opacity scale fixed at spawn (`setDim`): teammates' hits are quieter than yours. */
  private readonly rDim = new Float32Array(RINGS).fill(1);
  private rNext = 0;

  // --- Parıltılar ---
  private readonly gX = new Float32Array(GLINTS);
  private readonly gY = new Float32Array(GLINTS);
  private readonly gSize = new Float32Array(GLINTS);
  private readonly gLife = new Float32Array(GLINTS);
  private readonly gMax = new Float32Array(GLINTS);
  private readonly gRot = new Float32Array(GLINTS);
  private readonly gColor: string[] = new Array<string>(GLINTS).fill('#ffffff');
  private readonly gDim = new Float32Array(GLINTS).fill(1);
  private gNext = 0;

  // --- [hit-pop] Darbe yıldızları ---
  private readonly iX = new Float32Array(IMPACTS);
  private readonly iY = new Float32Array(IMPACTS);
  private readonly iAng = new Float32Array(IMPACTS);
  private readonly iSize = new Float32Array(IMPACTS);
  private readonly iLife = new Float32Array(IMPACTS);
  private readonly iMax = new Float32Array(IMPACTS);
  /** 1: crit/finisher (eight spikes, white-hot core held longer). */
  private readonly iBig = new Uint8Array(IMPACTS);
  private readonly iColor: string[] = new Array<string>(IMPACTS).fill('#ffffff');
  private readonly iDim = new Float32Array(IMPACTS).fill(1);
  private iNext = 0;

  // --- Savurma izleri ---
  private readonly sX = new Float32Array(SMEARS);
  private readonly sY = new Float32Array(SMEARS);
  private readonly sAng = new Float32Array(SMEARS);
  private readonly sSpan = new Float32Array(SMEARS);
  private readonly sR = new Float32Array(SMEARS);
  private readonly sThick = new Float32Array(SMEARS);
  private readonly sLife = new Float32Array(SMEARS);
  private readonly sMax = new Float32Array(SMEARS);
  private readonly sKind = new Uint8Array(SMEARS);
  private readonly sColor: string[] = new Array<string>(SMEARS).fill('#ffffff');
  private readonly sDim = new Float32Array(SMEARS).fill(1);
  private sNext = 0;

  // --- Işık sütunları ---
  private readonly pX = new Float32Array(PILLARS);
  private readonly pY = new Float32Array(PILLARS);
  private readonly pW = new Float32Array(PILLARS);
  private readonly pH = new Float32Array(PILLARS);
  private readonly pLife = new Float32Array(PILLARS);
  private readonly pMax = new Float32Array(PILLARS);
  private readonly pColor: string[] = new Array<string>(PILLARS).fill('#ffffff');
  private pNext = 0;

  // --- Kırık parçalar ---
  private readonly kX = new Float32Array(SHARDS);
  private readonly kY = new Float32Array(SHARDS);
  private readonly kVX = new Float32Array(SHARDS);
  private readonly kVY = new Float32Array(SHARDS);
  private readonly kRot = new Float32Array(SHARDS);
  private readonly kVR = new Float32Array(SHARDS);
  private readonly kLife = new Float32Array(SHARDS);
  private readonly kMax = new Float32Array(SHARDS);
  private readonly kGround = new Float32Array(SHARDS);
  private readonly kGrav = new Float32Array(SHARDS);
  /** Kaynak dikdörtgen (resmin pikseli) ve hedef boyut (mantıksal px). */
  private readonly kSX = new Float32Array(SHARDS);
  private readonly kSY = new Float32Array(SHARDS);
  private readonly kSW = new Float32Array(SHARDS);
  private readonly kSH = new Float32Array(SHARDS);
  private readonly kDW = new Float32Array(SHARDS);
  private readonly kDH = new Float32Array(SHARDS);
  private readonly kFlip = new Uint8Array(SHARDS);
  private readonly kGhost = new Uint8Array(SHARDS);
  /** 1/2: the cell's upper-left / lower-right triangle — shards, not tiles. */
  private readonly kTri = new Uint8Array(SHARDS);
  private readonly kKey: string[] = new Array<string>(SHARDS).fill('');
  private kNext = 0;

  // --- [anim] Bütün gövde ölüm dizileri ---
  private readonly cX = new Float32Array(CORPSES);
  private readonly cY = new Float32Array(CORPSES);
  private readonly cH = new Float32Array(CORPSES);
  private readonly cAspect = new Float32Array(CORPSES);
  private readonly cLift = new Float32Array(CORPSES);
  private readonly cVY = new Float32Array(CORPSES);
  private readonly cDX = new Float32Array(CORPSES);
  private readonly cLife = new Float32Array(CORPSES);
  private readonly cMax = new Float32Array(CORPSES);
  private readonly cStyle = new Uint8Array(CORPSES);
  private readonly cFlip = new Uint8Array(CORPSES);
  /** 1 once the body has hit the floor (dust ring fired). */
  private readonly cLanded = new Uint8Array(CORPSES);
  private readonly cKey: string[] = new Array<string>(CORPSES).fill('');
  private readonly cColor: string[] = new Array<string>(CORPSES).fill('#a8a29e');
  private cNext = 0;

  // --- Seviye rozetleri ---
  private readonly bX = new Float32Array(BADGES);
  private readonly bY = new Float32Array(BADGES);
  private readonly bLife = new Float32Array(BADGES);
  private readonly bMax = new Float32Array(BADGES);
  /** Badge size (an ally's level-up is smaller and fainter than yours). */
  private readonly bScale = new Float32Array(BADGES);
  private readonly bImg: (HTMLCanvasElement | null)[] = new Array<HTMLCanvasElement | null>(BADGES).fill(null);
  private bNext = 0;
  private live = 0;

  /** Opacity given to rings, glints and smears spawned from now on (1 = full). */
  private dim = 1;

  /**
   * Kalabalıkta yerel geri bildirim önce okunsun: başkasının vuruşundan doğan
   * efektler bu ölçekle soluk doğar. Çağıran işi bitince `setDim(1)` der.
   */
  setDim(a: number): void {
    this.dim = a < 0.05 ? 0.05 : a > 1 ? 1 : a;
  }

  /** Herhangi bir efekt canlı mı (boşta render'ı atlamak için). */
  get active(): boolean {
    return this.live > 0;
  }

  ring(x: number, y: number, r0: number, r1: number, life: number, color: string, width = 1, flat = 1): void {
    const i = this.rNext;
    this.rNext = (i + 1) % RINGS;
    this.rX[i] = x; this.rY[i] = y; this.rR0[i] = r0; this.rR1[i] = r1;
    this.rLife[i] = life; this.rMax[i] = life; this.rW[i] = width; this.rFlat[i] = flat;
    this.rColor[i] = color;
    this.rDim[i] = this.dim;
    this.live = 1;
  }

  glint(x: number, y: number, size: number, life: number, color: string): void {
    const i = this.gNext;
    this.gNext = (i + 1) % GLINTS;
    this.gX[i] = x; this.gY[i] = y; this.gSize[i] = size; this.gLife[i] = life; this.gMax[i] = life;
    this.gRot[i] = (Math.random() - 0.5) * 0.5;
    this.gColor[i] = color;
    this.gDim[i] = this.dim;
    this.live = 1;
  }

  /**
   * [hit-pop] A hit landing: a flare of light stretched along the blow
   * (`angle`, the way the target is knocked), a short spike back toward the
   * attacker and two side spikes, over a soft additive glow. `big` (crit or
   * finisher) adds four diagonal spikes and holds the white core longer.
   */
  impact(x: number, y: number, angle: number, size: number, life: number, color: string, big = false): void {
    const i = this.iNext;
    this.iNext = (i + 1) % IMPACTS;
    this.iX[i] = x; this.iY[i] = y; this.iAng[i] = angle; this.iSize[i] = size;
    this.iLife[i] = life; this.iMax[i] = life; this.iBig[i] = big ? 1 : 0;
    this.iColor[i] = color;
    this.iDim[i] = this.dim;
    this.live = 1;
  }

  /** Star path: `n` spike pairs, long axis `a` (forward `f`, back `b`), side `w`, waist `waist`. No allocation. */
  private starPath(ctx: CanvasRenderingContext2D, x: number, y: number, a: number, f: number, b: number, w: number, waist: number, diag: number): void {
    const c = Math.cos(a), s = Math.sin(a);
    // Eight points walked round: forward, side, back, side; waist points between.
    const n = diag > 0 ? 8 : 4;
    ctx.beginPath();
    for (let k = 0; k < n; k++) {
      const ang = (k / n) * Math.PI * 2;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      // Spike length per axis: forward, side, back, side (diagonals between).
      let len: number;
      if (n === 4) len = k === 0 ? f : k === 2 ? b : w;
      else len = k === 0 ? f : k === 4 ? b : k === 2 || k === 6 ? w : diag;
      const px = ca * len, py = sa * len;
      const tx = x + px * c - py * s, ty = y + px * s + py * c;
      if (k === 0) ctx.moveTo(tx, ty); else ctx.lineTo(tx, ty);
      const wa = ang + Math.PI / n;
      const wx = Math.cos(wa) * waist, wy = Math.sin(wa) * waist;
      ctx.lineTo(x + wx * c - wy * s, y + wx * s + wy * c);
    }
    ctx.closePath();
  }

  /**
   * Silah izi. ARC: (x, y) merkezli, `angle` yönünde `span` radyanlık yay,
   * yarıçap `r`, kalınlık `thick`. THRUST: (x, y)'den `angle` yönünde `r`
   * uzunluğunda sivrilen hamle izi.
   */
  smear(kind: number, x: number, y: number, angle: number, span: number, r: number, thick: number, life: number, color: string): void {
    const i = this.sNext;
    this.sNext = (i + 1) % SMEARS;
    this.sKind[i] = kind; this.sX[i] = x; this.sY[i] = y; this.sAng[i] = angle; this.sSpan[i] = span;
    this.sR[i] = r; this.sThick[i] = thick; this.sLife[i] = life; this.sMax[i] = life;
    this.sColor[i] = color;
    this.sDim[i] = this.dim;
    this.live = 1;
  }

  /**
   * Fills a crescent from angle `tail` to `head` (either order): outer radius
   * `rOut`, its width easing from `tailW` × `thick` at the tail to `thick` at
   * the head. No allocation: the path is walked twice over fixed steps.
   */
  private taperArc(ctx: CanvasRenderingContext2D, x: number, y: number, rOut: number, thick: number, tail: number, head: number, tailW: number): void {
    const N = 12;
    ctx.beginPath();
    for (let k = 0; k <= N; k++) {
      const a = tail + (head - tail) * (k / N);
      const px = x + Math.cos(a) * rOut;
      const py = y + Math.sin(a) * rOut;
      if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    for (let k = N; k >= 0; k--) {
      const f = k / N;
      const a = tail + (head - tail) * f;
      const w = thick * (tailW + (1 - tailW) * f * f * (3 - 2 * f));
      const ri = rOut - w < 1 ? 1 : rOut - w;
      ctx.lineTo(x + Math.cos(a) * ri, y + Math.sin(a) * ri);
    }
    ctx.closePath();
    ctx.fill();
  }

  pillar(x: number, y: number, w: number, h: number, life: number, color: string): void {
    const i = this.pNext;
    this.pNext = (i + 1) % PILLARS;
    this.pX[i] = x; this.pY[i] = y; this.pW[i] = w; this.pH[i] = h; this.pLife[i] = life; this.pMax[i] = life;
    this.pColor[i] = color;
    this.live = 1;
  }

  /**
   * Seviye rozeti: (x, y) başın üstü (dünya). Yaylanarak büyür, bir süre
   * durur, yükselerek söner. `still`: azaltılmış harekette yaylanma/yükselme yok.
   */
  badge(x: number, y: number, level: number, life = 1.4, still = false, scale = 1): void {
    const img = badgeCanvas(Math.max(1, Math.min(99, level | 0)));
    if (!img) return;
    const i = this.bNext;
    this.bNext = (i + 1) % BADGES;
    this.bX[i] = x; this.bY[i] = y; this.bLife[i] = life; this.bMax[i] = still ? -life : life; this.bScale[i] = scale;
    this.bImg[i] = img;
    this.live = 1;
  }

  /**
   * Boyama canavarı kendi resminden kesilen parçalara böler. (cx, footY)
   * ayak noktası, `h` çizim boyu, `aspect` resmin en/boy oranı. (dx, dy)
   * öldüren vuruşun yönü: parçalar o yöne savrulur. `ghost` ruh türleri için:
   * düşmez, yukarı dağılıp söner. Resim yoksa false döner.
   */
  shatter(
    key: string, cx: number, footY: number, h: number, aspect: number, faceLeft: boolean,
    cols: number, rows: number, dx: number, dy: number, power: number, ghost: boolean,
  ): boolean {
    const body = artBody(key);
    if (!body) return false;
    const w = h * aspect;
    const cw = body.width / cols;
    const ch = body.height / rows;
    const dw = w / cols;
    const dh = h / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        for (let tri = 1; tri <= 2; tri++) {
        const i = this.kNext;
        this.kNext = (i + 1) % SHARDS;
        // Resim aynalanmışsa sütun da aynalanır, parça bulunduğu yerden kopar.
        const col = faceLeft ? cols - 1 - c : c;
        const ox = -w / 2 + (c + 0.5) * dw;
        const oy = -h + (r + 0.5) * dh;
        this.kX[i] = cx + ox;
        this.kY[i] = footY + oy;
        // Merkezden dışarı + vuruş yönü + biraz yukarı.
        const len = Math.hypot(ox, oy + h / 2) || 1;
        const out = 22 + Math.random() * 30;
        if (ghost) {
          this.kVX[i] = (ox / len) * 14 + (Math.random() - 0.5) * 10;
          this.kVY[i] = -18 - Math.random() * 26;
          this.kGrav[i] = -10;
          this.kVR[i] = (Math.random() - 0.5) * 2;
        } else {
          this.kVX[i] = (ox / len) * out * power + dx * 40 * power + (Math.random() - 0.5) * 18;
          this.kVY[i] = ((oy + h / 2) / len) * out * 0.6 * power + dy * 30 * power - 50 - Math.random() * 40;
          this.kGrav[i] = 260;
          this.kVR[i] = (Math.random() - 0.5) * 14;
        }
        this.kRot[i] = 0;
        this.kGround[i] = footY - 1 + Math.random() * 4;
        const life = ghost ? 0.6 + Math.random() * 0.3 : 0.5 + Math.random() * 0.35;
        this.kLife[i] = life; this.kMax[i] = life;
        this.kSX[i] = col * cw; this.kSY[i] = r * ch; this.kSW[i] = cw; this.kSH[i] = ch;
        this.kDW[i] = dw; this.kDH[i] = dh;
        this.kFlip[i] = faceLeft ? 1 : 0;
        this.kGhost[i] = ghost ? 1 : 0;
        this.kTri[i] = tri;
        this.kKey[i] = key;
        // The two halves of a cell part ways a little.
        const side = tri === 1 ? -1 : 1;
        this.kVX[i] += side * 8;
        this.kVY[i] += side * 6;
        this.kVR[i] += side * 2;
        }
      }
    }
    this.live = 1;
    return true;
  }

  /**
   * [anim] Whole-body death: the painting itself acts the death out instead of
   * breaking into shards. CRUMPLE tips over toward the blow and sinks (dust as
   * it lands), SPLAT flattens wide, DROP falls out of the air with a spin and a
   * bounce, DISSOLVE stretches upward and burns away to light. (cx, footY) is
   * the ground point, `lift` how high it was floating, (dx) the killing blow's
   * horizontal direction. Returns false when the painting is not loaded.
   */
  corpse(
    key: string, cx: number, footY: number, h: number, aspect: number, faceLeft: boolean,
    style: number, dx: number, lift: number, dust: string,
  ): boolean {
    if (!artBody(key)) return false;
    const i = this.cNext;
    this.cNext = (i + 1) % CORPSES;
    this.cX[i] = cx; this.cY[i] = footY; this.cH[i] = h; this.cAspect[i] = aspect;
    this.cLift[i] = style === DEATH_DROP ? Math.max(lift, h * 0.12) : 0;
    this.cVY[i] = style === DEATH_DROP ? -20 : 0;
    // Tip away from the blow; a blow from straight above tips the way it faced.
    this.cDX[i] = dx > 0.15 ? 1 : dx < -0.15 ? -1 : faceLeft ? 1 : -1;
    const life = style === DEATH_SPLAT ? 0.65 : style === DEATH_DROP ? 0.85 : style === DEATH_DISSOLVE ? 0.8 : 0.75;
    this.cLife[i] = life; this.cMax[i] = life;
    this.cStyle[i] = style; this.cFlip[i] = faceLeft ? 1 : 0; this.cLanded[i] = 0;
    this.cKey[i] = key; this.cColor[i] = dust;
    this.live = 1;
    return true;
  }

  update(dt: number): void {
    if (this.live === 0) return;
    let any = 0;
    for (let i = 0; i < RINGS; i++) if (this.rLife[i] > 0) { this.rLife[i] -= dt; any = 1; }
    for (let i = 0; i < GLINTS; i++) if (this.gLife[i] > 0) { this.gLife[i] -= dt; any = 1; }
    for (let i = 0; i < IMPACTS; i++) if (this.iLife[i] > 0) { this.iLife[i] -= dt; any = 1; }
    for (let i = 0; i < SMEARS; i++) if (this.sLife[i] > 0) { this.sLife[i] -= dt; any = 1; }
    for (let i = 0; i < PILLARS; i++) if (this.pLife[i] > 0) { this.pLife[i] -= dt; any = 1; }
    for (let i = 0; i < BADGES; i++) if (this.bLife[i] > 0) { this.bLife[i] -= dt; any = 1; }
    for (let i = 0; i < CORPSES; i++) {
      if (this.cLife[i] <= 0) continue;
      any = 1;
      this.cLife[i] -= dt;
      const t = 1 - this.cLife[i] / this.cMax[i];
      const st = this.cStyle[i];
      if (st === DEATH_DROP && this.cLanded[i] < 2) {
        this.cVY[i] += 420 * dt;
        this.cLift[i] -= this.cVY[i] * dt;
        if (this.cLift[i] <= 0) {
          this.cLift[i] = 0;
          if (this.cLanded[i] === 0) {
            this.cLanded[i] = 1;
            this.cVY[i] = -this.cVY[i] * 0.3;
            this.ring(this.cX[i], this.cY[i], 2, this.cH[i] * 0.45, 0.3, this.cColor[i], 1, 0.4);
          } else { this.cLanded[i] = 2; this.cVY[i] = 0; }
        }
      } else if (st === DEATH_CRUMPLE && this.cLanded[i] === 0 && t > 0.42) {
        this.cLanded[i] = 1;
        this.ring(this.cX[i] + this.cDX[i] * this.cH[i] * 0.3, this.cY[i], 2, this.cH[i] * 0.55, 0.35, this.cColor[i], 1, 0.4);
      }
    }
    for (let i = 0; i < SHARDS; i++) {
      if (this.kLife[i] <= 0) continue;
      any = 1;
      this.kLife[i] -= dt;
      this.kVY[i] += this.kGrav[i] * dt;
      this.kX[i] += this.kVX[i] * dt;
      this.kY[i] += this.kVY[i] * dt;
      this.kRot[i] += this.kVR[i] * dt;
      if (this.kGhost[i] === 0 && this.kY[i] > this.kGround[i] && this.kVY[i] > 0) {
        // Yere çarpar, seker, sonra yatar.
        this.kY[i] = this.kGround[i];
        this.kVY[i] *= -0.32;
        this.kVX[i] *= 0.55;
        this.kVR[i] *= 0.45;
        if (Math.abs(this.kVY[i]) < 12) { this.kVY[i] = 0; this.kGrav[i] = 0; this.kVX[i] *= 0.6; }
      }
      if (this.kGhost[i] === 1) { this.kVX[i] *= Math.pow(0.97, dt * 60); }
    }
    this.live = any;
  }

  render(ctx: CanvasRenderingContext2D, camX: number, camY: number): void {
    if (this.live === 0) return;
    const prevAlpha = ctx.globalAlpha;

    // Işık sütunları (en altta)
    for (let i = 0; i < PILLARS; i++) {
      const life = this.pLife[i];
      if (life <= 0) continue;
      const t = 1 - life / this.pMax[i];
      const x = this.pX[i] - camX;
      const y = this.pY[i] - camY;
      const grow = Math.min(1, t * 5);
      const fade = t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4;
      const w = this.pW[i] * (1 - t * 0.5);
      const h = this.pH[i] * grow;
      // A beam of soft light, not three flat bars: the glow sprite stretched
      // tall (soft sides, soft top), a brighter body and a white-hot core.
      const glow = glowSprite(this.pColor[i]);
      const core = softDot('#ffffff');
      if (glow && core) {
        const op = ctx.globalCompositeOperation;
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.5 * fade;
        ctx.drawImage(glow, x - w * 1.6, y - h * 1.15, w * 3.2, h * 1.3);
        ctx.globalAlpha = 0.55 * fade;
        ctx.drawImage(glow, x - w * 0.7, y - h * 1.05, w * 1.4, h * 1.15);
        ctx.globalCompositeOperation = op;
        ctx.globalAlpha = 0.75 * fade;
        const cw = Math.max(1, w * 0.36);
        ctx.drawImage(core, x - cw, y - h, cw * 2, h);
        // Pool where the beam meets the floor.
        ctx.globalAlpha = 0.45 * fade;
        ctx.drawImage(glow, x - w * 2.2, y - w * 0.8, w * 4.4, w * 1.6);
      }
    }

    // Savurma izleri
    for (let i = 0; i < SMEARS; i++) {
      const life = this.sLife[i];
      if (life <= 0) continue;
      const t = 1 - life / this.sMax[i];
      const x = this.sX[i] - camX;
      const y = this.sY[i] - camY;
      const color = this.sColor[i];
      if (this.sKind[i] === SMEAR_ARC) {
        // Baş hızla süpürür, kuyruk arkasından yetişir.
        // Negative span sweeps the other way (the chain's mirrored second blow).
        const span = this.sSpan[i];
        const dir = span < 0 ? -1 : 1;
        const a0 = this.sAng[i] - span / 2;
        const head = a0 + span * Math.min(1, t * 2.6);
        const tail = a0 + span * Math.max(0, (t - 0.25) / 0.75);
        if ((head - tail) * dir < 0.02) continue;
        const core = tail + (head - tail) * 0.25;
        const cLo = dir > 0 ? core : head;
        const cHi = dir > 0 ? head : core;
        const r = this.sR[i];
        const th = this.sThick[i] * (1 - t * 0.5);
        const sd = this.sDim[i];
        const fade = 1 - t * t;
        // [slash-arc] A crescent that is thick at the blade and thins to a
        // whisker at the tail (an even band read as a pale ribbon), over a soft
        // additive afterglow, with a hot white core and a bright cutting edge.
        const op = ctx.globalCompositeOperation;
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.32 * fade * sd;
        ctx.fillStyle = color;
        this.taperArc(ctx, x, y, r + 3.5, th + 4, tail, head, 0.25);
        ctx.globalCompositeOperation = op;
        ctx.globalAlpha = 0.92 * fade * sd;
        this.taperArc(ctx, x, y, r + 1, th + 1, tail, head, 0.1);
        ctx.fillStyle = sd < 1 ? color : '#ffffff';
        ctx.globalAlpha = 0.95 * fade * sd;
        this.taperArc(ctx, x, y, r, th * 0.55, core, head, 0.2);
        // Cutting edge: a thin bright line along the outer rim near the blade.
        ctx.strokeStyle = '#fff8e6';
        ctx.lineWidth = Math.max(0.6, 1.2 * (1 - t));
        ctx.globalAlpha = 0.9 * (1 - t) * sd;
        ctx.beginPath();
        ctx.arc(x, y, r + 1, cLo, cHi, false);
        ctx.stroke();
      } else {
        const a = this.sAng[i];
        const cos = Math.cos(a);
        const sin = Math.sin(a);
        const len = this.sR[i] * (0.55 + 0.45 * Math.min(1, t * 4));
        const start = this.sR[i] * Math.max(0, (t - 0.3) / 0.7) * 0.8;
        const th = this.sThick[i] * (1 - t * 0.5);
        const bx = x + cos * start;
        const by = y + sin * start;
        ctx.globalAlpha = 0.85 * (1 - t) * this.sDim[i];
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(bx - sin * th, by + cos * th);
        ctx.lineTo(x + cos * len, y + sin * len);
        ctx.lineTo(bx + sin * th, by - cos * th);
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = 0.9 * (1 - t) * this.sDim[i];
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(x + cos * len, y + sin * len);
        ctx.stroke();
      }
    }

    // Halkalar
    ctx.lineWidth = 1;
    for (let i = 0; i < RINGS; i++) {
      const life = this.rLife[i];
      if (life <= 0) continue;
      const t = 1 - life / this.rMax[i];
      const e = 1 - (1 - t) * (1 - t) * (1 - t);
      const r = this.rR0[i] + (this.rR1[i] - this.rR0[i]) * e;
      ctx.globalAlpha = (1 - t) * 0.9 * this.rDim[i];
      ctx.strokeStyle = this.rColor[i];
      ctx.lineWidth = Math.max(0.5, this.rW[i] * (1 - t * 0.7));
      ctx.beginPath();
      ctx.ellipse(this.rX[i] - camX, this.rY[i] - camY, r, r * this.rFlat[i], 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.lineWidth = 1;

    // [hit-pop] Darbe yıldızları: bir an aşarak açılır, kollar incelerek söner.
    for (let i = 0; i < IMPACTS; i++) {
      const life = this.iLife[i];
      if (life <= 0) continue;
      const t = 1 - life / this.iMax[i];
      const big = this.iBig[i] === 1;
      const open = t < 0.22 ? 0.55 + (t / 0.22) * 0.6 : 1.15 - (t - 0.22) * 0.25;
      const sz = this.iSize[i] * open;
      const thin = 1 - t * 0.75;
      const a = (1 - t * t) * this.iDim[i];
      const x = this.iX[i] - camX;
      const y = this.iY[i] - camY;
      const ang = this.iAng[i];
      const color = this.iColor[i];
      const op = ctx.globalCompositeOperation;
      ctx.globalCompositeOperation = 'lighter';
      const glow = glowSprite(color);
      if (glow) {
        ctx.globalAlpha = 0.8 * a;
        ctx.drawImage(glow, x - sz * 1.6, y - sz * 1.6, sz * 3.2, sz * 3.2);
      }
      ctx.globalAlpha = 0.9 * a;
      ctx.fillStyle = color;
      this.starPath(ctx, x, y, ang, sz * 1.5, sz * 0.55, sz * 0.62 * thin, sz * 0.24 * thin, big ? sz * 0.5 * thin : 0);
      ctx.fill();
      ctx.globalCompositeOperation = op;
      // White-hot core: gone by mid-life (a crit holds it a little longer).
      const coreA = 1 - t / (big ? 0.7 : 0.5);
      if (coreA > 0) {
        ctx.globalAlpha = coreA * this.iDim[i];
        ctx.fillStyle = '#ffffff';
        this.starPath(ctx, x, y, ang, sz * 0.95, sz * 0.35, sz * 0.38 * thin, sz * 0.14 * thin, big ? sz * 0.3 * thin : 0);
        ctx.fill();
      }
    }

    // Parıltılar (en üstte)
    for (let i = 0; i < GLINTS; i++) {
      const life = this.gLife[i];
      if (life <= 0) continue;
      const t = 1 - life / this.gMax[i];
      // Bir an büyür, sonra incelerek kaybolur.
      const s = this.gSize[i] * (t < 0.2 ? t / 0.2 : 1 - (t - 0.2) * 0.9);
      const x = this.gX[i] - camX;
      const y = this.gY[i] - camY;
      const a = (1 - t * t) * this.gDim[i];
      const glow = glowSprite(this.gColor[i]);
      if (glow) {
        const op = ctx.globalCompositeOperation;
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.5 * a;
        ctx.drawImage(glow, x - s * 1.1, y - s * 1.1, s * 2.2, s * 2.2);
        ctx.globalCompositeOperation = op;
      }
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(this.gRot[i]);
      drawSparkle(ctx, 0, 0, s * 1.15, this.gColor[i], a);
      drawSparkle(ctx, 0, 0, s * 0.75, '#ffffff', a);
      ctx.restore();
    }

    // Seviye rozetleri (en üstte)
    for (let i = 0; i < BADGES; i++) {
      const life = this.bLife[i];
      const img = this.bImg[i];
      if (life <= 0 || !img) continue;
      const still = this.bMax[i] < 0;
      const max = still ? -this.bMax[i] : this.bMax[i];
      const t = 1 - life / max;
      // 0-0,18 yaylanarak büyür (aşar, oturur), 0,7'den sonra yükselip söner.
      let sc = 1;
      if (!still && t < 0.3) {
        const u = t / 0.3;
        sc = u < 0.6 ? (u / 0.6) * 1.28 : 1.28 - 0.28 * Math.sin(((u - 0.6) / 0.4) * Math.PI * 0.5);
      }
      const rise = still ? 0 : t < 0.7 ? t * 4 : 2.8 + (t - 0.7) * 22;
      const a = t < 0.7 ? Math.min(1, t * 12) : 1 - (t - 0.7) / 0.3;
      const bs = this.bScale[i];
      const w = BADGE_W * sc * bs;
      const h = BADGE_H * sc * bs;
      const x = this.bX[i] - camX;
      const y = this.bY[i] - camY - rise;
      ctx.globalAlpha = Math.max(0, a) * (bs < 1 ? 0.78 : 1);
      ctx.drawImage(img, x - w / 2, y - h * 0.4, w, h);
    }
    ctx.globalAlpha = prevAlpha;
  }

  /**
   * Death shards. Drawn on the ground layer, under the living, so debris
   * never covers a hero; the white pop of the first frames still reads.
   */
  renderShards(ctx: CanvasRenderingContext2D, camX: number, camY: number): void {
    if (this.live === 0) return;
    const prevAlpha = ctx.globalAlpha;
    this.renderCorpses(ctx, camX, camY);
    // Kırık parçalar
    for (let i = 0; i < SHARDS; i++) {
      const life = this.kLife[i];
      if (life <= 0) continue;
      const src = artBody(this.kKey[i], false);
      if (!src) continue;
      const t = 1 - life / this.kMax[i];
      const ghost = this.kGhost[i] === 1;
      const fade = ghost ? 1 - t : t < 0.65 ? 1 : 1 - (t - 0.65) / 0.35;
      const k = ghost ? 1 - t * 0.6 : t < 0.7 ? 1 : 1 - (t - 0.7) * 1.5;
      ctx.globalAlpha = Math.max(0, fade) * (ghost ? 0.8 : 1);
      ctx.save();
      ctx.translate(this.kX[i] - camX, this.kY[i] - camY);
      ctx.rotate(this.kRot[i]);
      ctx.scale(this.kFlip[i] === 1 ? -k : k, k);
      // Triangle clip: glass-like shards instead of a grid of tiles.
      const hw = this.kDW[i] / 2 + 0.5;
      const hh = this.kDH[i] / 2 + 0.5;
      ctx.beginPath();
      if (this.kTri[i] === 1) {
        ctx.moveTo(-hw, -hh); ctx.lineTo(hw, -hh); ctx.lineTo(-hw, hh);
      } else {
        ctx.moveTo(hw, -hh); ctx.lineTo(hw, hh); ctx.lineTo(-hw, hh);
      }
      ctx.closePath();
      ctx.clip();
      ctx.drawImage(src, this.kSX[i], this.kSY[i], this.kSW[i], this.kSH[i],
        -this.kDW[i] / 2, -this.kDH[i] / 2, this.kDW[i] + 0.5, this.kDH[i] + 0.5);
      // İlk an beyaz: kopuş anı resmin kendisinden daha parlak okunur.
      if (t < 0.12) {
        const fl = artBody(this.kKey[i], true);
        if (fl) {
          ctx.globalAlpha = 1 - t / 0.12;
          ctx.drawImage(fl, this.kSX[i], this.kSY[i], this.kSW[i], this.kSH[i],
            -this.kDW[i] / 2, -this.kDH[i] / 2, this.kDW[i] + 0.5, this.kDH[i] + 0.5);
        }
      }
      ctx.restore();
    }

    ctx.globalAlpha = prevAlpha;
  }

  /** [anim] Whole-body death sequences (ground layer, under the living). */
  private renderCorpses(ctx: CanvasRenderingContext2D, camX: number, camY: number): void {
    for (let i = 0; i < CORPSES; i++) {
      const life = this.cLife[i];
      if (life <= 0) continue;
      const key = this.cKey[i];
      const body = artBody(key);
      if (!body) continue;
      const t = 1 - life / this.cMax[i];
      const h = this.cH[i];
      const w = h * this.cAspect[i];
      const bw = w * (1 + 2 * artPad(key, 0));
      const bh = h * (1 + 2 * artPad(key, 1));
      const by = -h - h * artPad(key, 1);
      const tip = this.cDX[i];
      let sx = 1; let sy = 1; let rot = 0; let ox = 0; let oy = 0; let a = 1; let white = t < 0.14 ? 1 - t / 0.14 : 0;
      switch (this.cStyle[i]) {
        case DEATH_SPLAT: {
          // A wobbling bulge, then the body gives way and spreads into a puddle.
          if (t < 0.12) {
            const u = t / 0.12;
            sx = 1 - 0.1 * u; sy = 1 + 0.16 * u;
          } else {
            const k = Math.min(1, (t - 0.12) / 0.45);
            const e = 1 - (1 - k) * (1 - k) * (1 - k);
            sx = 0.9 + 0.8 * e + Math.sin(t * 40) * 0.03 * (1 - k);
            sy = Math.max(0.24, 1.16 - 0.92 * e);
          }
          a = t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4;
          break;
        }
        case DEATH_DROP: {
          oy = -this.cLift[i];
          rot = tip * t * 2.2;
          const land = this.cLanded[i] > 0 ? 1 : 0;
          sy = 1 - land * 0.25; sx = 1 + land * 0.15;
          a = t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4;
          break;
        }
        case DEATH_DISSOLVE: {
          oy = -t * h * 0.28;
          sx = 1 - 0.45 * t; sy = 1 + 0.35 * t;
          white = Math.max(white, Math.min(0.85, t * 1.4));
          a = 1 - t * t;
          break;
        }
        default: { // DEATH_CRUMPLE
          // Buckle (knees go), tip over toward the floor, settle, sink.
          const k = Math.min(1, t / 0.42);
          const e = k * k * (3 - 2 * k);
          rot = tip * e * 1.25;
          ox = tip * e * h * 0.12;
          sy = 1 - 0.18 * e - (t > 0.42 ? (t - 0.42) * 0.5 : 0);
          sx = 1 + 0.08 * e;
          if (t < 0.12) { sy -= 0.12 * (t / 0.12); sx += 0.06 * (t / 0.12); }
          a = t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4;
          break;
        }
      }
      if (a <= 0) continue;
      ctx.save();
      ctx.globalAlpha = Math.max(0, a);
      ctx.translate(this.cX[i] - camX + ox, this.cY[i] - camY + oy);
      ctx.rotate(rot);
      ctx.scale(this.cFlip[i] === 1 ? -sx : sx, sy);
      ctx.drawImage(body, -bw / 2, by, bw, bh);
      if (white > 0.01) {
        const fl = artBody(key, true);
        if (fl) {
          ctx.globalAlpha = Math.max(0, a) * white;
          ctx.drawImage(fl, -bw / 2, by, bw, bh);
        }
      }
      ctx.restore();
    }
  }

  clear(): void {
    this.cLife.fill(0);
    this.iLife.fill(0);
    this.rLife.fill(0); this.gLife.fill(0); this.sLife.fill(0); this.pLife.fill(0); this.kLife.fill(0); this.bLife.fill(0);
    this.live = 0;
  }
}
