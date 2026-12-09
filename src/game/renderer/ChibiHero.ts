// ==========================================
// Dungeon Mates — Chibi kahraman çizeri (vektör)
//
// Altı sınıfın figürü canvas yollarıyla çizilir: iri baş (boyun yarısı),
// parlak iri gözler, küçük yuvarlak gövde, yumuşak hücre gölgesi. Burada
// yalnız ÇİZİM var; pişirme, kontur, kenar ışığı ve önbellek `HeroSprites.ts`
// içinde. Bu dosyadaki fonksiyonlar oyun döngüsünde ÇAĞRILMAZ — kare bir kez
// bitmap'e pişirilir, sonra yalnız `drawImage` çalışır.
//
// Koordinatlar "tasarım birimi" (tb): ayak tabanının ortası (0, 0), yukarı
// eksi y. Figür saç tepesine kadar ~100 tb boyundadır; pişirici bunu oyunun
// mantıksal piksellerine ölçekler (`HERO_HEIGHT`). Yan görünüm SAĞA bakar,
// sol görünüm pişirmede aynalanır.
//
// Bütün figürler bu projeye özgüdür; kodla çizilir, hiçbir görsel kopyalanmaz.
// ==========================================

import type { PlayerClass, WeaponKind } from '../../../shared/types';
import { WEAPON_FAMILY, isHandItem, isPolearm } from './HeroWeapons';
import { CLASS_COSMETICS, MAX_COSMETICS_PER_CLASS } from '../../../shared/cosmetics';

type Ctx = CanvasRenderingContext2D;

export type HeroView = 'front' | 'side' | 'back';

/** Yüz ifadesi. */
export const FACE = { normal: 0, blink: 1, focus: 2, hurt: 3, ko: 4, joy: 5, cheer: 6 } as const;
export type FaceId = (typeof FACE)[keyof typeof FACE];

export type ChibiPose = {
  view: HeroView;
  /** Üst gövdenin dikey kayması (tb, + aşağı). */
  bob: number;
  /** Gövdenin öne eğilmesi (radyan, yan görünüm). */
  lean: number;
  /** Saç / pelerin / atkının geride kalması, -1..1. */
  sway: number;
  /** -1 duruyor; yürüyüşte 0..7 (1 ve 5 temas, 3 ve 7 geçiş). */
  step: number;
  face: FaceId;
  /** 0 yok · 1 hazırlık · 2 vuruş · 3 toparlanma · 4 büyü · 5 selam · 6 atılış · 7 iniş · 8 irkilme · 9 zafer */
  act: number;
  /** act 1-3: 0 aşağı inen vuruş, 1 ters (yukarı kalkan) vuruş · 4/5/9: döngü karesi · 4: 2 = seviye parıltısı. */
  pulse: number;
  noWeapon: boolean;
  /** Nefes: gövdenin dikey ölçeği (1 = düz). */
  breath: number;
};

/** `act` değerleri: 5 selam (pulse 0..3 el sallama), 6 takla atılışı, 7 takla inişi. */
export const ACT_WAVE = 5;
/** [skill-fx] Yetenek pozunun (act 4) `pulse` bitleri: hazırlık (eller toplanır) ve nişana itiş (ikinci yetenek). */
export const CAST_GATHER = 4;
export const CAST_THRUST = 2;
export const ACT_DIVE = 6;
export const ACT_LAND = 7;
/** Vuruş yeme: silah eli geriye savrulur, öbür el yüzü korur. */
export const ACT_HURT = 8;
/** Zafer / seviye atlama: iki el havada, silah yukarıda. */
export const ACT_CHEER = 9;
/** Selam döngüsünde elin yana kayması (tb). */
const WAVE_X = [0, 3.4, 0, -3.4] as const;

export const newPose = (): ChibiPose => ({
  view: 'front', bob: 0, lean: 0, sway: 0, step: -1, face: FACE.normal, act: 0, pulse: 0, noWeapon: false, breath: 1,
});

// ---------- Ölçüler (tb) ----------

/** Baş merkezi (yerden), yarıçaplar. */
const HEAD_Y = -69;
const SHOULDER_Y = -43;
const HIP_Y = -17;
/** İç çizgi kalınlığı (dış konturdan ince). Dış kontur pişirmede ayrıca eklenir. */
const LW = 1.25;

// ---------- Sınıf paletleri ----------

type Look = {
  skin: string; skinS: string; skinL: string;
  hair: string; hairS: string; hairL: string; hairLine: string;
  eye: string; eyeD: string;
  /** Kol kumaşı. */
  sleeve: string; sleeveS: string; cuff: string;
  /** El: ten ya da eldiven. */
  hand: string; handS: string;
  pant: string; pantS: string;
  boot: string; bootS: string; bootL: string; bootCuff: string;
  robe: boolean;
  /** Takla topunda görünen sırt (pelerin, cübbe, palto). */
  back: string; backS: string;
  /** Büyü / vuruş parıltısı. */
  spark: string;
  line: string;
};

const SKIN = { skin: '#ffe3cc', skinS: '#f4b49a', skinL: '#fff4ea' } as const;
const INK = '#2a1a33';

const LOOKS: Readonly<Record<PlayerClass, Look>> = {
  warrior: {
    ...SKIN,
    hair: '#ff7a3a', hairS: '#d8432a', hairL: '#ffbc6e', hairLine: '#7e2420',
    eye: '#4a9cff', eyeD: '#173f96',
    sleeve: '#4a5a92', sleeveS: '#323d6c', cuff: '#d8e0ee',
    hand: '#a8703f', handS: '#744824',
    pant: '#3e4a7c', pantS: '#2a3258',
    boot: '#dfe6f2', bootS: '#8f9dbb', bootL: '#ffffff', bootCuff: '#ffcf5a',
    back: '#ec3c4c', backS: '#a8203e', robe: false, spark: '#ffb09a', line: '#3a2238',
  },
  mage: {
    ...SKIN,
    hair: '#c9a8ff', hairS: '#9070e2', hairL: '#efe2ff', hairLine: '#4c2c8c',
    eye: '#ffbd2e', eyeD: '#a05a0c',
    sleeve: '#7a4fe0', sleeveS: '#5330a8', cuff: '#ffd45e',
    hand: SKIN.skin, handS: SKIN.skinS,
    pant: '#4a2a96', pantS: '#2e1868',
    boot: '#5a36b4', bootS: '#36207a', bootL: '#8c6ae8', bootCuff: '#ffc23e',
    back: '#7a4fe0', backS: '#5330a8', robe: true, spark: '#dcbcff', line: '#2e1a52',
  },
  archer: {
    ...SKIN,
    hair: '#ffd767', hairS: '#e0a43a', hairL: '#fff0b0', hairLine: '#8a5a1c',
    eye: '#2fcf7f', eyeD: '#0f6a44',
    sleeve: '#46b06f', sleeveS: '#2a7d4f', cuff: '#a8743f',
    hand: '#c08a52', handS: '#8a5a30',
    pant: '#776c58', pantS: '#544b3d',
    boot: '#a06a3a', bootS: '#6c4424', bootL: '#cf9a60', bootCuff: '#efe3c4',
    back: '#3fae6b', backS: '#26794d', robe: false, spark: '#a8f0c0', line: '#24331f',
  },
  healer: {
    ...SKIN,
    hair: '#ffe28e', hairS: '#e7b64c', hairL: '#fff8d6', hairLine: '#94661c',
    eye: '#2cc9b8', eyeD: '#0e6c68',
    sleeve: '#fbfaff', sleeveS: '#cdc8e6', cuff: '#ffcf4e',
    hand: SKIN.skin, handS: SKIN.skinS,
    pant: '#e9e6f6', pantS: '#bdb7da',
    boot: '#ffd45e', bootS: '#d08f22', bootL: '#fff0b0', bootCuff: '#ffffff',
    back: '#fdfcff', backS: '#cfcae8', robe: true, spark: '#fff3a8', line: '#4a3a5c',
  },
  rogue: {
    ...SKIN,
    hair: '#eef1f8', hairS: '#b8c0d6', hairL: '#ffffff', hairLine: '#4a5270',
    eye: '#4fe3f2', eyeD: '#11788a',
    sleeve: '#2c6c7e', sleeveS: '#1b4554', cuff: '#8a5a34',
    hand: '#323d55', handS: '#1c2336',
    pant: '#2a3349', pantS: '#1a2032',
    boot: '#36415c', bootS: '#1c2336', bootL: '#56658a', bootCuff: '#3fc4d6',
    back: '#2e3754', backS: '#1b2136', robe: false, spark: '#9cf3ff', line: '#161a2a',
  },
  alchemist: {
    ...SKIN,
    hair: '#a9df4c', hairS: '#6ea82c', hairL: '#dcf98e', hairLine: '#36561a',
    eye: '#c27a34', eyeD: '#5e3412',
    sleeve: '#f4b84a', sleeveS: '#c98426', cuff: '#6a4630',
    hand: '#a8703f', handS: '#744824',
    pant: '#614636', pantS: '#422e24',
    boot: '#5a3e2c', bootS: '#36241a', bootL: '#8a6448', bootCuff: '#f0c058',
    back: '#f4b84a', backS: '#c98426', robe: false, spark: '#c9ff7a', line: '#3a2616',
  },
};

// ---------- Yol yardımcıları ----------

function ell(cx: number, cy: number, rx: number, ry: number, rot = 0): Path2D {
  const p = new Path2D();
  p.ellipse(cx, cy, Math.max(0.01, rx), Math.max(0.01, ry), rot, 0, Math.PI * 2);
  return p;
}

function rrect(x: number, y: number, w: number, h: number, r: number): Path2D {
  const p = new Path2D();
  const rr = Math.min(r, w / 2, h / 2);
  p.moveTo(x + rr, y);
  p.arcTo(x + w, y, x + w, y + h, rr);
  p.arcTo(x + w, y + h, x, y + h, rr);
  p.arcTo(x, y + h, x, y, rr);
  p.arcTo(x, y, x + w, y, rr);
  p.closePath();
  return p;
}

/** Noktalardan geçen yumuşak kapalı eğri (Catmull-Rom → Bezier). */
function blob(pts: readonly number[], closed = true, tension = 1): Path2D {
  const p = new Path2D();
  const n = pts.length / 2;
  const X = (i: number): number => pts[(((i % n) + n) % n) * 2];
  const Y = (i: number): number => pts[(((i % n) + n) % n) * 2 + 1];
  p.moveTo(X(0), Y(0));
  const last = closed ? n : n - 1;
  for (let i = 0; i < last; i++) {
    const i0 = closed ? i - 1 : Math.max(0, i - 1);
    const i3 = closed ? i + 2 : Math.min(n - 1, i + 2);
    const k = tension / 6;
    const c1x = X(i) + (X(i + 1) - X(i0)) * k;
    const c1y = Y(i) + (Y(i + 1) - Y(i0)) * k;
    const c2x = X(i + 1) - (X(i3) - X(i)) * k;
    const c2y = Y(i + 1) - (Y(i3) - Y(i)) * k;
    p.bezierCurveTo(c1x, c1y, c2x, c2y, X(i + 1), Y(i + 1));
  }
  if (closed) p.closePath();
  return p;
}

/** Düz kenarlı çokgen. */
function poly(pts: readonly number[]): Path2D {
  const p = new Path2D();
  p.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) p.lineTo(pts[i], pts[i + 1]);
  p.closePath();
  return p;
}

const shifted = (path: Path2D, dx: number, dy: number): Path2D => {
  const p = new Path2D();
  p.addPath(path, new DOMMatrix([1, 0, 0, 1, dx, dy]));
  return p;
};

/** Koyu çekirdek tonu (üçüncü ton): gölgenin konturla karışımı, önbellekli. */
const CORE_CACHE = new Map<string, string>();
function coreOf(shade: string): string {
  let c = CORE_CACHE.get(shade);
  if (!c) {
    c = /^#[0-9a-f]{6}$/i.test(shade) ? mix(shade, '#1e1428', 0.32) : shade;
    CORE_CACHE.set(shade, c);
  }
  return c;
}

/**
 * Üç tonlu hücre gölgesi: taban renk, sağ-alt kenarda gölge hilali, onun da
 * en dış kenarında ince koyu çekirdek, sol-üstte ışık hilali, en son iç çizgi.
 * Işık hep sol üstten gelir.
 */
function paint(
  ctx: Ctx, path: Path2D, base: string, shade: string, line: string | null,
  sd = 2.6, light: string | null = null, lw = LW,
): void {
  ctx.fillStyle = base;
  ctx.fill(path);
  if (sd > 0) {
    ctx.save();
    ctx.clip(path);
    const cut = new Path2D();
    cut.rect(-500, -500, 1000, 1000);
    cut.addPath(path, new DOMMatrix([1, 0, 0, 1, -sd * 0.75, -sd]));
    ctx.fillStyle = shade;
    ctx.fill(cut, 'evenodd');
    if (sd >= 1.4) {
      // Üçüncü ton: gölgenin dış kenarında dar, koyu çekirdek bandı
      const core = new Path2D();
      core.rect(-500, -500, 1000, 1000);
      core.addPath(path, new DOMMatrix([1, 0, 0, 1, -sd * 0.3, -sd * 0.4]));
      ctx.globalAlpha = 0.6;
      ctx.fillStyle = coreOf(shade);
      ctx.fill(core, 'evenodd');
      ctx.globalAlpha = 1;
    }
    if (light) {
      const cut2 = new Path2D();
      cut2.rect(-500, -500, 1000, 1000);
      cut2.addPath(path, new DOMMatrix([1, 0, 0, 1, sd * 0.45, sd * 0.55]));
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = light;
      ctx.fill(cut2, 'evenodd');
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }
  if (line) {
    ctx.lineWidth = lw;
    ctx.strokeStyle = line;
    ctx.lineJoin = 'round';
    ctx.stroke(path);
  }
}

function flat(ctx: Ctx, path: Path2D, color: string, line: string | null = null, lw = LW): void {
  ctx.fillStyle = color;
  ctx.fill(path);
  if (line) { ctx.lineWidth = lw; ctx.strokeStyle = line; ctx.lineJoin = 'round'; ctx.stroke(path); }
}

function strokeLine(ctx: Ctx, pts: readonly number[], color: string, w: number, cap: CanvasLineCap = 'round'): void {
  ctx.beginPath();
  ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  ctx.lineCap = cap;
  ctx.lineJoin = 'round';
  ctx.lineWidth = w;
  ctx.strokeStyle = color;
  ctx.stroke();
}

function strokeCurve(ctx: Ctx, x0: number, y0: number, cx: number, cy: number, x1: number, y1: number, color: string, w: number): void {
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.quadraticCurveTo(cx, cy, x1, y1);
  ctx.lineCap = 'round';
  ctx.lineWidth = w;
  ctx.strokeStyle = color;
  ctx.stroke();
}

/** Dört kollu parıltı yıldızı. */
function sparkle(ctx: Ctx, x: number, y: number, r: number, color: string): void {
  const p = new Path2D();
  p.moveTo(x, y - r);
  p.quadraticCurveTo(x, y, x + r, y);
  p.quadraticCurveTo(x, y, x, y + r);
  p.quadraticCurveTo(x, y, x - r, y);
  p.quadraticCurveTo(x, y, x, y - r);
  ctx.fillStyle = color;
  ctx.fill(p);
  ctx.fillStyle = '#ffffff';
  ctx.fill(ell(x, y, r * 0.22, r * 0.22));
}

function glowDot(ctx: Ctx, x: number, y: number, r: number, color: string, a = 0.55): void {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.globalAlpha = a;
  ctx.fillStyle = g;
  ctx.fill(ell(x, y, r, r));
  ctx.globalAlpha = 1;
}

// ---------- Yüz ----------

function eyeFront(ctx: Ctx, L: Look, x: number, y: number, face: FaceId, side: number, squeeze = 1): void {
  const rx = 5.4 * squeeze, ry = 7;
  if (face === FACE.blink || face === FACE.joy) {
    // Kapalı göz: yukarı kavis (mutlu) ya da aşağı kavis (kırpma).
    if (face === FACE.joy) strokeCurve(ctx, x - rx, y + 1.5, x, y - 5, x + rx, y + 1.5, INK, 2);
    else strokeCurve(ctx, x - rx - 0.5, y, x, y + 3.2, x + rx + 0.5, y, INK, 2);
    return;
  }
  if (face === FACE.hurt) {
    // >< gözler
    const d = side;
    strokeLine(ctx, [x - 4 * d, y - 4, x + 3.5 * d, y, x - 4 * d, y + 4], INK, 2);
    return;
  }
  if (face === FACE.ko) {
    strokeLine(ctx, [x - 3.6, y - 3.6, x + 3.6, y + 3.6], INK, 1.9);
    strokeLine(ctx, [x + 3.6, y - 3.6, x - 3.6, y + 3.6], INK, 1.9);
    return;
  }
  // Efor: üst kapak iyice iner (kısık, kararlı göz).
  const top = face === FACE.focus ? y - ry + 4.4 : y - ry;
  ctx.save();
  // Göz akı + iris
  const white = ell(x, y, rx, ry);
  ctx.fillStyle = '#ffffff';
  ctx.fill(white);
  ctx.clip(white);
  if (face === FACE.focus) {
    ctx.fillStyle = '#ffffff';
  }
  // Göz akının üstünde kapağın düşürdüğü gölge
  ctx.fillStyle = '#dcd6ee';
  ctx.fill(ell(x, y - ry * 0.95, rx * 1.3, ry * 0.42));
  const ix = x + 0.3 * side, iy = y + 0.6;
  const g = ctx.createLinearGradient(x, y - ry, x, y + ry);
  g.addColorStop(0, L.eyeD);
  g.addColorStop(0.5, L.eye);
  g.addColorStop(1, mix(L.eye, '#ffffff', 0.5));
  ctx.fillStyle = g;
  ctx.fill(ell(ix, iy, rx * 0.88, ry * 0.93));
  // İris halkası ve göz bebeği
  ctx.lineWidth = 0.9;
  ctx.strokeStyle = mix(L.eyeD, '#000000', 0.25);
  ctx.stroke(ell(ix, iy, rx * 0.88, ry * 0.93));
  ctx.fillStyle = mix(L.eyeD, '#000000', 0.3);
  ctx.fill(ell(ix, y - 0.2, rx * 0.4, ry * 0.46));
  // Alt yarıda ışıyan hilal
  ctx.globalAlpha = 0.85;
  ctx.fillStyle = mix(L.eye, '#ffffff', 0.62);
  ctx.fill(ell(ix + 0.4 * side, y + ry * 0.58, rx * 0.52, ry * 0.2));
  ctx.globalAlpha = 1;
  if (face === FACE.focus) {
    // Kısık göz: üst kapak aşağı iner.
    ctx.fillStyle = L.skin;
    ctx.fillRect(x - rx - 1, y - ry - 1, rx * 2 + 2, top - (y - ry) + 1);
  }
  ctx.restore();
  // Parıltılar: iri yuvarlak, küçük nokta, ince yıldız
  ctx.fillStyle = '#ffffff';
  const hy = y - 2.6 + (face === FACE.focus ? 1.6 : 0);
  ctx.fill(ell(x - 1.8 * side + (side < 0 ? 0.6 : 0), hy, 2.25, 2.55));
  ctx.fill(ell(x + 2.1 * side, y + 3.1, 1.05, 1.05));
  ctx.globalAlpha = 0.8;
  ctx.fill(ell(x + 1.6 * side, hy - 0.6, 0.7, 0.7));
  ctx.globalAlpha = 1;
  // Sevinç: gözde ikinci, yıldız biçimli parıltı
  if (face === FACE.cheer) sparkle(ctx, x + 2 * side, y - 0.5, 2.6, '#ffffff');
  // Alt kirpik: dış köşede kısa ince çizgi
  ctx.globalAlpha = 0.55;
  strokeCurve(ctx, x + rx * 0.15 * side, y + ry + 0.2, x + rx * 0.75 * side, y + ry * 0.95, x + rx * 0.95 * side, y + ry * 0.55, INK, 0.9);
  ctx.globalAlpha = 1;
  // Kirpik çizgisi: kalın üst kavis, dış uçta iki küçük kıvrım
  ctx.beginPath();
  ctx.moveTo(x - (rx + 0.8) * side, top + 3.2);
  ctx.quadraticCurveTo(x - 0.5 * side, top - 1.7, x + (rx + 1.2) * side, top + 1.6);
  ctx.lineTo(x + (rx + 2.4) * side, top + 0.1);
  ctx.moveTo(x + (rx + 0.9) * side, top + 2.6);
  ctx.lineTo(x + (rx + 2.6) * side, top + 2.4);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = INK;
  ctx.stroke();
}

function sweatDrop(ctx: Ctx, x: number, y: number): void {
  const d = blob([x, y - 5, x + 2.6, y + 0.6, x, y + 2.4, x - 2.6, y + 0.6], true, 0.8);
  flat(ctx, d, '#cdeeff', INK, 0.9);
  ctx.fillStyle = '#ffffff';
  ctx.fill(ell(x - 0.8, y - 0.2, 0.7, 1.1));
}

/** Yumuşak allık: ışınsal geçiş ve iki minik çizgi. */
function blush(ctx: Ctx, x: number, y: number, rx: number, ry: number): void {
  const g = ctx.createRadialGradient(x, y, 0, x, y, rx);
  g.addColorStop(0, 'rgba(255, 128, 146, 0.62)');
  g.addColorStop(1, 'rgba(255, 128, 146, 0)');
  ctx.fillStyle = g;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, ry / rx);
  ctx.translate(-x, -y);
  ctx.fill(ell(x, y, rx, rx));
  ctx.restore();
  ctx.globalAlpha = 0.5;
  strokeLine(ctx, [x - 1.6, y + 0.9, x - 0.6, y - 0.9], '#f0607a', 0.8);
  strokeLine(ctx, [x + 0.8, y + 0.9, x + 1.8, y - 0.9], '#f0607a', 0.8);
  ctx.globalAlpha = 1;
}

/** Odak / acı kaşları (saçın üstünde, ifade için). Baş merkezli, ön görünüm. */
function browsFront(ctx: Ctx, face: FaceId): void {
  if (face !== FACE.focus && face !== FACE.hurt) return;
  const k = face === FACE.focus ? 1 : -1;
  strokeLine(ctx, [-15, -6 - k * 1.6, -6, -5 + k * 1.6], INK, 2);
  strokeLine(ctx, [15, -6 - k * 1.6, 6, -5 + k * 1.6], INK, 2);
}

function browsSide(ctx: Ctx, face: FaceId): void {
  if (face !== FACE.focus && face !== FACE.hurt) return;
  const k = face === FACE.focus ? 1 : -1;
  strokeLine(ctx, [9, -6 - k * 1.4, 19, -4.5 + k * 1.4], INK, 2);
}

function mix(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const r = Math.round(((pa >> 16) & 255) * (1 - t) + ((pb >> 16) & 255) * t);
  const g = Math.round(((pa >> 8) & 255) * (1 - t) + ((pb >> 8) & 255) * t);
  const bl = Math.round((pa & 255) * (1 - t) + (pb & 255) * t);
  return '#' + ((1 << 24) | (r << 16) | (g << 8) | bl).toString(16).slice(1);
}

/** Baş merkezli koordinatta ön yüz. */
function faceFront(ctx: Ctx, L: Look, face: FaceId, mouthHidden: boolean): void {
  const ey = 3;
  eyeFront(ctx, L, -10.5, ey, face, -1);
  eyeFront(ctx, L, 10.5, ey, face, 1);
  blush(ctx, -16.5, 11.8, 5.6, 3.2);
  blush(ctx, 16.5, 11.8, 5.6, 3.2);
  if (mouthHidden) return;
  // Minik burun
  ctx.globalAlpha = 0.55;
  strokeCurve(ctx, 0.2, 9.2, 1.2, 10.2, 0.2, 10.9, '#d8846e', 1.1);
  ctx.globalAlpha = 1;
  if (face === FACE.focus) {
    // Efor: sıkılmış dişler
    const m = rrect(-3.8, 13, 7.6, 3.8, 1.6);
    flat(ctx, m, '#ffffff', INK, 1.1);
    strokeLine(ctx, [-3.2, 14.9, 3.2, 14.9], '#c8c0d8', 0.7);
    strokeLine(ctx, [0, 13.4, 0, 16.4], '#c8c0d8', 0.6);
  } else if (face === FACE.hurt) {
    // Acı: açık, eğri ağız ve alında ter damlası
    const m = blob([-2.8, 13.6, 2.8, 13, 2.4, 17, 0, 18, -2.4, 17.2]);
    flat(ctx, m, '#b8344a', INK, 1.1);
    ctx.fillStyle = '#ff8a94';
    ctx.fill(ell(0, 16.6, 1.5, 0.9));
  } else if (face === FACE.ko) {
    strokeCurve(ctx, -2.6, 15.6, 0, 13.6, 2.6, 15.6, INK, 1.4);
  } else if (face === FACE.joy || face === FACE.cheer) {
    // Kocaman açık gülüş, dil görünür (zaferde daha da geniş)
    const w = face === FACE.cheer ? 1.3 : 1;
    const m = blob([-4 * w, 12.8, 0, 13.6, 4 * w, 12.8, 3 * w, 16.8 * (w > 1 ? 1.03 : 1), 0, 18.4 + (w - 1) * 3, -3 * w, 16.8 * (w > 1 ? 1.03 : 1)]);
    flat(ctx, m, '#a8283e', INK, 1.15);
    ctx.save();
    ctx.clip(m);
    ctx.fillStyle = '#ff8a94';
    ctx.fill(ell(0, 18.2, 2.8, 2.2));
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-3, 12.4, 6, 1.4);
    ctx.restore();
  } else {
    // Kedi ağzı gülümseme: iki küçük kavis
    ctx.beginPath();
    ctx.moveTo(-3.4, 13.4);
    ctx.quadraticCurveTo(-1.7, 15.8, 0, 13.9);
    ctx.quadraticCurveTo(1.7, 15.8, 3.4, 13.4);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = INK;
    ctx.stroke();
  }
}

/** Baş merkezli koordinatta yan yüz (sağa bakar). */
function faceSide(ctx: Ctx, L: Look, face: FaceId, mouthHidden: boolean): void {
  const ex = 14, ey = 3;
  if (face === FACE.blink || face === FACE.joy || face === FACE.hurt || face === FACE.ko) {
    eyeFront(ctx, L, ex, ey, face, 1, 0.7);
  } else {
    eyeFront(ctx, L, ex, ey, face, 1, 0.72);
  }
  blush(ctx, 9.5, 11.8, 5, 3);
  if (mouthHidden) return;
  // Burun ucu profilde
  ctx.globalAlpha = 0.5;
  strokeCurve(ctx, 24.6, 8.4, 26, 9.8, 24.8, 10.8, '#d8846e', 1.1);
  ctx.globalAlpha = 1;
  if (face === FACE.focus) {
    flat(ctx, rrect(18.8, 13, 4.4, 3.4, 1.2), '#ffffff', INK, 1);
    strokeLine(ctx, [19.2, 14.7, 22.8, 14.7], '#c8c0d8', 0.6);
  } else if (face === FACE.hurt) {
    flat(ctx, blob([19.5, 13, 22.6, 13.4, 21.6, 17, 19.6, 16.6]), '#b8344a', INK, 1.1);
  } else if (face === FACE.joy || face === FACE.cheer) {
    const m = blob([18.4, 13, 23.2, 12.8, 22.4, 16.6, 19.6, 17.2]);
    flat(ctx, m, '#a8283e', INK, 1.1);
    ctx.save();
    ctx.clip(m);
    ctx.fillStyle = '#ff8a94';
    ctx.fill(ell(20.6, 17, 2.2, 1.8));
    ctx.restore();
  } else {
    strokeCurve(ctx, 18.8, 14, 20.6, 15.6, 22.4, 13.6, INK, 1.4);
  }
}

/** Tel çizgilerinin açıları (radyan, girdaptan). */
const STRAND_A = [0.55, 1.05, 1.5, 1.95, 2.5, 3.6, 5.6] as const;

/** Saç kütlesinin çizimi sırasındaki görünüm (parlama halkasının yeri için). */
let hairView: HeroView = 'front';

/**
 * Saç kütlesi: hücre gölgesi + ışık hilali, üstüne kırık "melek halkası"
 * parlaması ve birkaç tel çizgisi. Hepsi kütlenin içine kırpılır, dışarı
 * taşmaz; küçük tutamlarda halka çoğu zaman görünmez.
 */
function hairMass(ctx: Ctx, path: Path2D, L: Look, sd: number): void {
  paint(ctx, path, L.hair, L.hairS, L.hairLine, sd, L.hairL);
  const v = hairView;
  const cx = v === 'side' ? -5 : 0, cy = v === 'back' ? -2 : -4;
  ctx.save();
  ctx.clip(path);
  // Tel çizgileri: tepedeki girdaptan dışa doğru kıvrılan kısa kavisler
  ctx.globalAlpha = 0.38;
  const ox = cx + (v === 'side' ? -6 : 0), oy = -30;
  for (let i = 0; i < STRAND_A.length; i++) {
    const a = STRAND_A[i] + (v === 'side' ? 0.35 : 0);
    const r0 = 10 + (i % 3) * 3, r1 = 26 + (i % 2) * 8;
    const ca = Math.cos(a), sa = Math.sin(a);
    strokeCurve(ctx, ox + ca * r0, oy + sa * r0, ox + ca * (r0 + r1) * 0.5 - sa * 4, oy + sa * (r0 + r1) * 0.5 + ca * 4,
      ox + ca * r1, oy + sa * r1, L.hairS, 1.15);
  }
  // Melek halkası (iki parça)
  ctx.globalAlpha = 0.9;
  ctx.lineCap = 'round';
  ctx.lineWidth = 3.4;
  ctx.strokeStyle = L.hairL;
  const a0 = v === 'back' ? 1.08 : 1.12;
  ctx.beginPath(); ctx.arc(cx, cy, 24.5, Math.PI * a0, Math.PI * 1.3); ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, 24.5, Math.PI * 1.36, Math.PI * 1.6); ctx.stroke();
  ctx.lineWidth = 1.3;
  ctx.strokeStyle = '#ffffff';
  ctx.globalAlpha = 0.7;
  ctx.beginPath(); ctx.arc(cx, cy, 25.2, Math.PI * 1.17, Math.PI * 1.26); ctx.stroke();
  ctx.restore();
}

// ---------- Baş ----------

/** Başın ten kısmı (baş merkezli). */
function headSkin(ctx: Ctx, L: Look, view: HeroView, ear = true): void {
  if (view === 'back') return;
  if (view === 'side') {
    // Yanakta hafif çıkıntı, çene öne
    const p = blob([-24, -4, -20, -18, -4, -24, 14, -21, 25, -8, 26.5, 6, 22, 18, 10, 24, -6, 23, -20, 14]);
    paint(ctx, p, L.skin, L.skinS, L.line, 2.2);
    fringeShade(ctx, p, L, 4, 13);
    if (ear) {
      // Kulak: küçük, iç kıvrımı yalnız gölgeyle
      paint(ctx, ell(-3, 5.5, 2.9, 3.8), L.skin, L.skinS, null, 1);
      ctx.lineWidth = 1.1;
      ctx.strokeStyle = L.skinS;
      ctx.beginPath(); ctx.ellipse(-3, 5.5, 2.9, 3.8, 0, Math.PI * 0.6, Math.PI * 1.5); ctx.stroke();
    }
    return;
  }
  const p = blob([0, -24, 18, -20, 26.5, -4, 25, 10, 16, 21, 0, 24.5, -16, 21, -25, 10, -26.5, -4, -18, -20]);
  paint(ctx, p, L.skin, L.skinS, L.line, 2.2);
  fringeShade(ctx, p, L, 0, -11);
}

/**
 * Saçın / başlığın alna düşürdüğü yumuşak gölge: kâkül sonra üstüne
 * çizilir, ucunun hemen altında ince bir gölge şeridi kalır. Yanakta da
 * sıcak bir ışık lekesi.
 */
function fringeShade(ctx: Ctx, skin: Path2D, L: Look, dx: number, cheekX: number): void {
  ctx.save();
  ctx.clip(skin);
  ctx.globalAlpha = 0.55;
  ctx.fillStyle = L.skinS;
  ctx.fill(ell(dx, -16.5, 31, 13.5));
  ctx.globalAlpha = 0.5;
  ctx.fillStyle = L.skinL;
  ctx.fill(ell(cheekX, 14, 6, 3.6));
  ctx.restore();
}

// ---------- Sınıfa özgü çizimler ----------

type Drawer = (ctx: Ctx, p: ChibiPose) => void;

type ClassArt = {
  /** Başın arkasında kalan saç / başlık (baş merkezli). */
  hairBack: Drawer;
  /** Yüzün üstündeki saç, şapka, başlık (baş merkezli). */
  hairFront: Drawer;
  /** Gövdenin arkasında kalanlar: pelerin, sadak, atkı ucu (ayak merkezli, gövde kaymalı). */
  behind: Drawer;
  /** Gövde (ayak merkezli, gövde kaymalı). */
  torso: Drawer;
  /** Kolların üstüne binenler (omuzluk, kemer eşyası). */
  over?: Drawer;
  /** Yüzün alt yarısını kapatır (Haydut maskesi). */
  mask?: boolean;
  /** Şapka/başlık tepesi baş merkezine göre ne kadar yukarıda (portre kadrajı için). */
  crown: number;
  /** Yan görünümde kulak görünür (başlık ya da uzun saç örtmüyorsa). */
  ear?: boolean;
};

// --- Gövde şablonları ---

function torsoShape(view: HeroView, flare = 0): Path2D {
  if (view === 'side') {
    return blob([-9, SHOULDER_Y + 1, 2, SHOULDER_Y - 1, 10, SHOULDER_Y + 4, 11 + flare * 0.5, HIP_Y - 2, 9 + flare, HIP_Y + 3, -9 - flare, HIP_Y + 3, -10, HIP_Y - 4]);
  }
  return blob([-12, SHOULDER_Y + 1, 0, SHOULDER_Y - 1.5, 12, SHOULDER_Y + 1, 14, SHOULDER_Y + 9, 12.5 + flare * 0.4, HIP_Y - 3, 14 + flare, HIP_Y + 3, 0, HIP_Y + 4.5, -14 - flare, HIP_Y + 3, -12.5 - flare * 0.4, HIP_Y - 3, -14, SHOULDER_Y + 9]);
}

/** Cübbe: omuzdan eteğe genişler, alt kenar dalgalı; ayaklar altından görünür. */
function robeShape(view: HeroView, sway: number): Path2D {
  const s = sway * 1.6;
  if (view === 'side') {
    return blob([-8, SHOULDER_Y + 1, 3, SHOULDER_Y - 1, 10, SHOULDER_Y + 5, 13 + s * 0.3, -18, 17 - s, -4, 12, -1.5, 2, -3, -10, -1.5, -17 - s, -3, -12, -20]);
  }
  return blob([-12, SHOULDER_Y + 1, 0, SHOULDER_Y - 1.5, 12, SHOULDER_Y + 1, 14, SHOULDER_Y + 10, 16 + s * 0.3, -16, 19.5 + s, -4, 12, -1.5, 0, -3, -12, -1.5, -19.5 + s, -4, -16 + s * 0.3, -16, -14, SHOULDER_Y + 10]);
}

// --- Savaşçı ---

const W = {
  steel: '#e4eaf5', steelS: '#93a2c2', steelD: '#55617f', steelL: '#ffffff',
  cape: '#ec3c4c', capeS: '#a8203e', capeL: '#ff7a7a',
  gold: '#ffd25e', goldS: '#cf8c22',
  band: '#3b4f8f',
};

const warrior: ClassArt = {
  crown: 42,
  ear: true,
  hairBack(ctx, p) {
    const L = LOOKS.warrior;
    if (p.view === 'back') {
      // Arkadan bütün baş saç: dikenli tepe
      const pts = [-27, 6, -29, -8, -34, -14, -26, -20, -30, -30, -16, -28, -14, -38, -3, -30, 4, -42, 9, -30, 20, -36, 18, -24, 31, -24, 26, -12, 32, -4, 27, 6, 20, 18, 0, 22, -20, 18];
      hairMass(ctx, blob(pts, true, 0.55), L, 3.2);
      // Alın bandı düğümü
      // Bandın uçları ensede, saçın altından sarkar
      const s = p.sway * 2;
      paint(ctx, blob([-1, 16, -5 + s, 28, -1.5 + s, 29, 1.5, 17]), W.band, '#26336a', L.line, 0.8);
      paint(ctx, blob([1, 16, 6 + s, 26, 8.5 + s, 24.5, 3, 15.5]), W.band, '#26336a', L.line, 0.8);
      return;
    }
    if (p.view === 'side') {
      const s = p.sway;
      hairMass(ctx, blob([-26 - s, 10, -31 - s, -2, -36 - s * 2, -10, -27, -16, -31 - s, -27, -17, -27, -10, -36, 0, -27], true, 0.55), L, 3);
    }
  },
  hairFront(ctx, p) {
    const L = LOOKS.warrior;
    if (p.view === 'back') return;
    if (p.view === 'side') {
      const pts = [-25, 12, -28, -6, -24, -18, -28, -28, -14, -27, -12, -38, 0, -29, 8, -38, 12, -26, 24, -28, 22, -18, 28, -10, 20, -9, 16, -4, 10, -9, 4, -6, -2, -8, -6, 4, -12, 4, -16, 14];
      hairMass(ctx, blob(pts, true, 0.5), L, 3);
      paint(ctx, poly([-6, -12, 27, -14, 27.5, -9, -6, -7]), W.band, '#26336a', L.line, 1.2);
      return;
    }
    // Dikenli kızıl saç + kâkül, alın bandı
    const pts = [-27, 10, -30, -4, -35, -12, -27, -19, -30, -31, -16, -28, -13, -39, -3, -30, 4, -42, 9, -30, 20, -37, 18, -24, 32, -26, 27, -14, 33, -5, 27, 9,
      24, 0, 20, -5, 16, 2, 11, -6, 5, 0, 0, -7, -5, 0, -11, -6, -16, 2, -20, -5, -24, 0];
    hairMass(ctx, blob(pts, true, 0.5), L, 3.2);
    // Saç parlaması
    paint(ctx, blob([-26, -9, 0, -11, 26, -9, 26.5, -4.5, 0, -6.5, -26.5, -4.5]), W.band, '#26336a', L.line, 1.4);
    flat(ctx, ell(0, -8.6, 2.6, 2.2), W.gold, L.line, 1);
  },
  behind(ctx, p) {
    const s = p.sway * 3;
    if (p.view === 'front') {
      // Pelerinin kenarları omuzların arkasından görünür
      paint(ctx, blob([-13, SHOULDER_Y, 13, SHOULDER_Y, 17 + s * 0.3, -14, 15 + s, -3, -15 + s, -3, -17 + s * 0.3, -14]), W.cape, W.capeS, LOOKS.warrior.line, 2.6);
    } else if (p.view === 'side') {
      paint(ctx, blob([4, SHOULDER_Y - 1, -4, SHOULDER_Y + 2, -14 - s, -18, -22 - s * 1.6, -4, -12 - s, -2, -2, -6, 2, -24]), W.cape, W.capeS, LOOKS.warrior.line, 2.6, W.capeL);
    }
  },
  torso(ctx, p) {
    const L = LOOKS.warrior;
    const v = p.view;
    if (v === 'back') {
      // Arkadan pelerin sırtı kaplar
      const s = p.sway * 3;
      paint(ctx, torsoShape(v), W.steel, W.steelS, L.line, 2);
      paint(ctx, blob([-14, SHOULDER_Y - 1, 0, SHOULDER_Y - 2.5, 14, SHOULDER_Y - 1, 18 + s * 0.3, -16, 17 + s, -3, 6, -1.5, -6, -2, -17 + s, -3, -18 + s * 0.3, -16]), W.cape, W.capeS, L.line, 3, W.capeL);
      // Kumaş kıvrımları
      ctx.globalAlpha = 0.5;
      strokeCurve(ctx, -5, -34, -6 + s * 0.3, -18, -7 + s, -4, W.capeS, 1.6);
      strokeCurve(ctx, 6, -34, 7 + s * 0.3, -18, 8 + s, -4, W.capeS, 1.6);
      ctx.globalAlpha = 1;
      return;
    }
    paint(ctx, torsoShape(v), W.steel, W.steelS, L.line, 3, W.steelL);
    if (v === 'front') {
      // Göğüs plakası çizgisi, kemer, arma
      strokeCurve(ctx, 0, SHOULDER_Y + 2, 0.5, -30, 0, -22, W.steelS, 1.2);
      paint(ctx, rrect(-13.5, -23, 27, 5.5, 2), '#6b4a2e', '#4a301c', L.line, 1.2);
      flat(ctx, rrect(-3.2, -23.4, 6.4, 6.3, 1.5), W.gold, L.line, 1.1);
      shine(ctx, -1.2, -21.6, 1);
      paint(ctx, blob([-5, -38, 5, -38, 4.5, -31, 0, -27, -4.5, -31]), W.cape, W.capeS, L.line, 1.2);
      // Etek plakaları
      paint(ctx, blob([-13, -18, 13, -18, 14, -12, 0, -11, -14, -12]), '#c6cfdf', W.steelS, L.line, 1.4);
    } else {
      paint(ctx, rrect(-10, -23, 21, 5.5, 2), '#6b4a2e', '#4a301c', L.line, 1.2);
      flat(ctx, rrect(5, -23.4, 5.5, 6.3, 1.5), W.gold, L.line, 1.1);
      shine(ctx, 6.6, -21.6, 0.9);
      paint(ctx, blob([-10, -18, 11, -18, 11, -12, -10, -12]), '#c6cfdf', W.steelS, L.line, 1.4);
    }
  },
  over(ctx, p) {
    const L = LOOKS.warrior;
    // Yuvarlak omuzluklar
    if (p.view === 'side') {
      paint(ctx, blob([-7, SHOULDER_Y + 1, 0, SHOULDER_Y - 3, 8, SHOULDER_Y + 1, 9, SHOULDER_Y + 7, -6, SHOULDER_Y + 8]), W.steel, W.steelS, L.line, 2.2, W.steelL);
      flat(ctx, rrect(-6, SHOULDER_Y + 5.5, 15, 2.2, 1), W.gold);
      return;
    }
    for (const sx of [-1, 1]) {
      const cx = sx * 14;
      paint(ctx, blob([cx - 7, SHOULDER_Y + 6, cx - 5, SHOULDER_Y - 1, cx + 2, SHOULDER_Y - 3, cx + 7, SHOULDER_Y + 2, cx + 7, SHOULDER_Y + 8, cx, SHOULDER_Y + 9]), W.steel, W.steelS, L.line, 2.2, W.steelL);
      flat(ctx, blob([cx - 6.5, SHOULDER_Y + 6.5, cx + 6.8, SHOULDER_Y + 6.5, cx + 6.5, SHOULDER_Y + 8.5, cx - 6, SHOULDER_Y + 8.5]), W.gold);
    }
  },
};

// --- Büyücü ---

const M = { robe: '#7a4fe0', robeS: '#5330a8', robeL: '#a585f5', hat: '#6c40d6', hatS: '#45238f', hatL: '#9a74f0', gold: '#ffcf4a', goldS: '#d08f22', star: '#fff4b0' };

function mageHat(ctx: Ctx, p: ChibiPose): void {
  const L = LOOKS.mage;
  const s = p.sway * 3;
  const v = p.view;
  const tipX = v === 'side' ? -22 - s : v === 'back' ? -14 - s : 16 + s;
  // Hızlanınca uç geriye yatar: yalnız geride kalmaz, biraz da alçalır.
  const tipY = -64 + Math.max(0, s - 2.4) * 1.6;
  // Koni (kıvrık uçlu)
  const coneL = v === 'side' ? -18 : -19, coneR = v === 'side' ? 16 : 19;
  const cone = blob([coneL, -17, coneL + 6, -34, (coneL + tipX) / 2 + 2, -50, tipX, tipY, tipX * 0.35 + 4, -46, coneR - 4, -32, coneR, -17], true, 0.8);
  paint(ctx, cone, M.hat, M.hatS, L.line, 3, M.hatL);
  // Bant
  const band = v === 'side'
    ? blob([-18.5, -19, 16.5, -19, 16, -25, -17.2, -25])
    : blob([-19.5, -18, 0, -16.5, 19.5, -18, 18.3, -24.5, 0, -23, -18.3, -24.5]);
  paint(ctx, band, M.gold, M.goldS, L.line, 1.4);
  if (v !== 'back') sparkle(ctx, v === 'side' ? 6 : 0, -21, 3.6, '#fff8d0');
  // Uçta küçük yıldız
  sparkle(ctx, tipX, tipY, 3.2, M.star);
}

function mageBrim(ctx: Ctx, p: ChibiPose, front: boolean): void {
  const L = LOOKS.mage;
  const v = p.view;
  const cx = v === 'side' ? -2 : 0;
  const rx = v === 'side' ? 33 : 37, ry = v === 'side' ? 7.5 : 8.5;
  if (!front) {
    paint(ctx, ell(cx, -15, rx, ry), M.hatS, '#2e1468', L.line, 1.5);
    return;
  }
  // Ön yarım: kenarın öne düşen kısmı yüzün üstüne biner
  ctx.save();
  const clip = new Path2D();
  clip.rect(-60, -15, 120, 40);
  ctx.clip(clip);
  paint(ctx, ell(cx, -15, rx, ry), M.hat, M.hatS, L.line, 2.2, M.hatL);
  ctx.restore();
  ctx.lineWidth = LW;
  ctx.strokeStyle = L.line;
  ctx.beginPath();
  ctx.ellipse(cx, -15, rx, ry, 0, 0, Math.PI);
  ctx.stroke();
}

const mage: ClassArt = {
  crown: 66,
  hairBack(ctx, p) {
    const L = LOOKS.mage;
    const s = p.sway * 2.5;
    mageBrim(ctx, p, false);
    if (p.view === 'side') {
      hairMass(ctx, blob([-24, -14, 4, -18, 2, 4, -6, 18, -16 - s, 34, -27 - s, 28, -28, 6]), L, 3);
      return;
    }
    // Uzun lavanta saç: omuzlara iner
    if (p.view === 'back') {
      hairMass(ctx, blob([-28, -12, 0, -20, 28, -12, 30, 10, 27 + s, 32, 10 + s, 36, -10 + s, 36, -27 + s, 32, -30, 10]), L, 3);
      return;
    }
    hairMass(ctx, blob([-27, -12, 0, -20, 27, -12, 29, 8, 28 + s, 30, 18 + s, 34, 12, 20, -12, 20, -18 + s, 34, -28 + s, 30, -29, 8]), L, 3);
  },
  hairFront(ctx, p) {
    const L = LOOKS.mage;
    if (p.view === 'front') {
      // Yanlarda iki tutam + kâkül
      hairMass(ctx, blob([-27, -12, -18, -16, -12, -4, -18, 6, -22, 18, -27, 24, -29, 8]), L, 2.4);
      hairMass(ctx, blob([27, -12, 18, -16, 12, -4, 18, 6, 22, 18, 27, 24, 29, 8]), L, 2.4);
      hairMass(ctx, blob([-24, -15, 0, -19, 24, -15, 20, -4, 13, -8, 7, -2, 0, -9, -6, -2, -12, -8, -20, -4], true, 0.6), L, 2.4);
    } else if (p.view === 'side') {
      hairMass(ctx, blob([-10, -18, 24, -16, 26, -6, 18, -9, 14, -3, 8, -10, -2, -2, -8, 6]), L, 2.4);
    } else {
      ctx.globalAlpha = 0.45;
      strokeCurve(ctx, -8, -12, -10, 8, -8, 32, L.hairS, 1.4);
      strokeCurve(ctx, 8, -12, 10, 8, 8, 32, L.hairS, 1.4);
      strokeCurve(ctx, 0, -14, 0, 8, 1, 34, L.hairS, 1.2);
      ctx.globalAlpha = 1;
    }
    mageHat(ctx, p);
    mageBrim(ctx, p, true);
  },
  behind(ctx, p) {
    if (p.view !== 'back') return;
  },
  torso(ctx, p) {
    const L = LOOKS.mage;
    const v = p.view;
    const r = robeShape(v, p.sway);
    paint(ctx, r, M.robe, M.robeS, L.line, 3, M.robeL);
    // Altın etek bordürü
    ctx.save();
    ctx.clip(r);
    ctx.fillStyle = M.gold;
    ctx.fillRect(-30, -6.5, 60, 2.6);
    if (v === 'front') {
      ctx.fillRect(-2, SHOULDER_Y, 4, 40);
    }
    // Kumaş kıvrımları: etekte iki yumuşak çizgi
    ctx.globalAlpha = 0.55;
    const fs = p.sway * 1.6;
    strokeCurve(ctx, -8, -26, -10 + fs * 0.3, -14, -12 + fs, -3, M.robeS, 1.2);
    strokeCurve(ctx, 8, -26, 10 + fs * 0.3, -14, 12 + fs, -3, M.robeS, 1.2);
    ctx.globalAlpha = 1;
    ctx.restore();
    if (v === 'front') {
      // Yaka ve yıldız benekleri
      paint(ctx, blob([-8, SHOULDER_Y - 0.5, 0, SHOULDER_Y + 7, 8, SHOULDER_Y - 0.5, 0, SHOULDER_Y + 2]), M.gold, M.goldS, L.line, 1);
      sparkle(ctx, -9, -14, 2.4, M.star);
      sparkle(ctx, 10, -24, 2, M.star);
      sparkle(ctx, 8, -10, 1.7, M.star);
      paint(ctx, rrect(-13, -27, 26, 3.6, 1.5), M.gold, M.goldS, L.line, 1);
    } else if (v === 'side') {
      sparkle(ctx, -6, -14, 2.2, M.star);
      sparkle(ctx, 6, -24, 1.8, M.star);
      paint(ctx, rrect(-10, -27, 21, 3.6, 1.5), M.gold, M.goldS, L.line, 1);
    } else {
      sparkle(ctx, -8, -20, 2.2, M.star);
      sparkle(ctx, 9, -12, 1.8, M.star);
    }
  },
};

// --- Okçu ---

const A = { hood: '#3fae6b', hoodS: '#26794d', hoodL: '#7ad89e', vest: '#a8743f', vestS: '#774c28', tunic: '#46b06f', strap: '#6a4224', quiver: '#8a5530', feather: '#ff6a5a', featherS: '#c43a3a' };

/** Başlığa takılı tüy: yaprak biçimi, ortasında sap. */
function feather(ctx: Ctx, x: number, y: number, angle: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  const vane = blob([0, 0, 6, -3.6, 14, -3.4, 19, -0.6, 14, 2.6, 6, 3]);
  paint(ctx, vane, A.feather, A.featherS, LOOKS.archer.line, 1.6, '#ffb0a0', 1.3);
  ctx.save();
  ctx.clip(vane);
  ctx.fillStyle = '#fff1d6';
  ctx.fillRect(13, -5, 8, 10);
  ctx.restore();
  ctx.lineWidth = 1.3;
  ctx.strokeStyle = LOOKS.archer.line;
  ctx.stroke(vane);
  strokeLine(ctx, [-1, 0.2, 16, -0.2], '#fff1d6', 0.9);
  ctx.restore();
}

const archer: ClassArt = {
  crown: 40,
  hairBack(ctx, p) {
    const L = LOOKS.archer;
    const s = p.sway * 2.5;
    // Başlık arkası (yüzü çevreler), sivri ucu ve tüyü
    const v = p.view;
    if (v === 'side') {
      paint(ctx, blob([-30, 6, -29, -14, -18, -27, 2, -29, 20, -22, 24, -8, 10, 22, -8, 26, -22 - s, 30, -36 - s, 30]), A.hood, A.hoodS, L.line, 3.2, A.hoodL);
      return;
    }
    paint(ctx, blob([-30, 6, -28, -16, -14, -28, 0, -30, 14, -28, 28, -16, 30, 6, 26, 22, 0, 28, -26, 22]), A.hood, A.hoodS, L.line, 3.2, A.hoodL);
  },
  hairFront(ctx, p) {
    const L = LOOKS.archer;
    const v = p.view;
    const s = p.sway * 2;
    if (v === 'back') {
      // Başlığın sivri ucu sırta düşer
      paint(ctx, blob([-30, 4, -28, -16, -14, -28, 0, -30, 14, -28, 28, -16, 30, 4, 18, 26, 0, 34 + s, -18, 26]), A.hood, A.hoodS, L.line, 3.2, A.hoodL);
      ctx.globalAlpha = 0.5;
      strokeCurve(ctx, 0, -28, 1, 0, 0, 30, A.hoodS, 1.4);
      ctx.globalAlpha = 1;
      // Tüy
      feather(ctx, 15, -23, -0.55 - s * 0.05);
      return;
    }
    if (v === 'side') {
      // Kâkül + başlık ön kenarı
      hairMass(ctx, blob([-6, -18, 22, -18, 26, -6, 20, -6, 16, 0, 12, -8, 4, -2, -2, -8]), L, 2.4);
      paint(ctx, blob([-30, 6, -29, -14, -18, -28, 4, -30, 22, -23, 26, -12, 20, -17, 4, -23, -12, -18, -18, 2, -14, 20, -24, 24]), A.hood, A.hoodS, L.line, 3.2, A.hoodL);
      feather(ctx, -14, -24, -2.55 + s * 0.05);
      return;
    }
    // Ön: sarı kâkül, başlığın yüz çerçevesi
    hairMass(ctx, blob([-21, -12, 0, -20, 21, -12, 21, -1, 15, -6, 10, 1, 4, -6, -2, 0, -8, -6, -14, 1, -20, -2], true, 0.6), L, 2.4);
    // Yanlarda iki tutam
    paint(ctx, blob([-22, -6, -18, -4, -17, 10, -20, 16, -23, 8]), L.hair, L.hairS, L.hairLine, 1.6);
    paint(ctx, blob([22, -6, 18, -4, 17, 10, 20, 16, 23, 8]), L.hair, L.hairS, L.hairLine, 1.6);
    // Başlık çerçevesi (yüz açıklığı)
    const frame = new Path2D();
    frame.addPath(blob([-30, 6, -28, -16, -14, -28, 0, -30, 14, -28, 28, -16, 30, 6, 27, 22, 14, 26, 0, 27, -14, 26, -27, 22]));
    frame.addPath(blob([-21, 0, -20, -13, -8, -19.5, 0, -20.5, 8, -19.5, 20, -13, 21, 0, 19, 16, 0, 24, -19, 16]));
    ctx.save();
    ctx.fillStyle = A.hood;
    ctx.fill(frame, 'evenodd');
    ctx.clip(frame, 'evenodd');
    ctx.fillStyle = A.hoodS;
    ctx.fill(shifted(blob([-21, 0, -20, -13, -8, -19.5, 0, -20.5, 8, -19.5, 20, -13, 21, 0, 19, 16, 0, 24, -19, 16]), -2, -2.5));
    ctx.restore();
    ctx.fillStyle = A.hood;
    // Dış kenarda gölge
    ctx.save();
    ctx.clip(frame, 'evenodd');
    const outer = blob([-30, 6, -28, -16, -14, -28, 0, -30, 14, -28, 28, -16, 30, 6, 27, 22, 14, 26, 0, 27, -14, 26, -27, 22]);
    const cut = new Path2D();
    cut.rect(-500, -500, 1000, 1000);
    cut.addPath(outer, new DOMMatrix([1, 0, 0, 1, -2, -3]));
    ctx.fillStyle = A.hoodS;
    ctx.fill(cut, 'evenodd');
    ctx.restore();
    ctx.lineWidth = LW;
    ctx.strokeStyle = L.line;
    ctx.stroke(frame);
    feather(ctx, 15, -23, -0.5 - s * 0.05);
  },
  behind(ctx, p) {
    const L = LOOKS.archer;
    // Sadak: sırtta çapraz, okların tüyleri omuzdan görünür
    if (p.view === 'front') {
      paint(ctx, rrect(8, SHOULDER_Y - 10, 7, 26, 3), A.quiver, '#5e3518', L.line, 1.5);
      for (let i = 0; i < 3; i++) flat(ctx, blob([9 + i * 2.4, SHOULDER_Y - 10, 11 + i * 2.4, SHOULDER_Y - 16, 13 + i * 2.4, SHOULDER_Y - 10]), i === 1 ? '#ffffff' : A.feather, L.line, 1);
    } else if (p.view === 'side') {
      ctx.save();
      ctx.translate(-8, -30);
      ctx.rotate(-0.35);
      paint(ctx, rrect(-4, -14, 8, 28, 3), A.quiver, '#5e3518', L.line, 1.5);
      for (let i = 0; i < 3; i++) flat(ctx, blob([-3.5 + i * 2.4, -14, -1.5 + i * 2.4, -20, 0.5 + i * 2.4, -14]), i === 1 ? '#ffffff' : A.feather, L.line, 1);
      ctx.restore();
    }
  },
  torso(ctx, p) {
    const L = LOOKS.archer;
    const v = p.view;
    paint(ctx, torsoShape(v, 1.5), A.tunic, '#2a7d4f', L.line, 3, '#7ad89e');
    if (v === 'front') {
      paint(ctx, blob([-12, SHOULDER_Y + 2, -4, SHOULDER_Y + 1, -2, -22, -13, -22]), A.vest, A.vestS, L.line, 1.6);
      paint(ctx, blob([12, SHOULDER_Y + 2, 4, SHOULDER_Y + 1, 2, -22, 13, -22]), A.vest, A.vestS, L.line, 1.6);
      strokeLine(ctx, [-11, SHOULDER_Y + 2, 11, -24], A.strap, 2.6);
      paint(ctx, rrect(-14, -23, 28, 4.6, 2), A.strap, '#3e2412', L.line, 1);
      flat(ctx, rrect(-2.4, -23.4, 4.8, 5.4, 1), '#ffd25e', L.line, 1);
      shine(ctx, -0.9, -21.8, 0.8);
    } else if (v === 'side') {
      paint(ctx, blob([-9, SHOULDER_Y + 2, 6, SHOULDER_Y + 1, 9, -22, -10, -22]), A.vest, A.vestS, L.line, 1.6);
      paint(ctx, rrect(-10.5, -23, 21, 4.6, 2), A.strap, '#3e2412', L.line, 1);
    } else {
      paint(ctx, rrect(-14, -23, 28, 4.6, 2), A.strap, '#3e2412', L.line, 1);
      // Sadak sırtta
      ctx.save();
      ctx.translate(2, -32);
      ctx.rotate(0.45);
      paint(ctx, rrect(-4.5, -16, 9, 30, 3.5), A.quiver, '#5e3518', L.line, 1.8);
      flat(ctx, rrect(-4.5, -9, 9, 2.4, 1), '#ffd25e');
      for (let i = 0; i < 3; i++) flat(ctx, blob([-4 + i * 2.6, -16, -1.8 + i * 2.6, -23, 0.4 + i * 2.6, -16]), i === 1 ? '#ffffff' : A.feather, L.line, 1);
      ctx.restore();
    }
  },
};

// --- Şifacı ---

const H = { robe: '#fdfcff', robeS: '#cfcae8', robeL: '#ffffff', gold: '#ffcf4a', goldS: '#cf8c22', teal: '#3cc9c0', tealS: '#1f8c8a' };

const healer: ClassArt = {
  crown: 34,
  hairBack(ctx, p) {
    const L = LOOKS.healer;
    const s = p.sway * 2.5;
    if (p.view === 'side') {
      hairMass(ctx, blob([-24, -18, 2, -26, 4, 0, -4, 20, -14 - s, 38, -28 - s, 32, -30, 4]), L, 3);
      return;
    }
    if (p.view === 'back') {
      hairMass(ctx, blob([-27, -16, 0, -27, 27, -16, 30, 10, 28 + s, 36, 12 + s, 41, -12 + s, 41, -28 + s, 36, -30, 10]), L, 3);
      return;
    }
    hairMass(ctx, blob([-27, -16, 0, -27, 27, -16, 30, 10, 28 + s, 36, 16 + s, 40, 12, 22, -12, 22, -16 + s, 40, -28 + s, 36, -30, 10]), L, 3);
  },
  hairFront(ctx, p) {
    const L = LOOKS.healer;
    const v = p.view;
    if (v === 'back') {
      ctx.globalAlpha = 0.45;
      strokeCurve(ctx, -9, -16, -11, 8, -10, 30, L.hairS, 1.3);
      strokeCurve(ctx, 9, -16, 11, 8, 10, 30, L.hairS, 1.3);
      ctx.globalAlpha = 1;
      paint(ctx, blob([-28, -8, 0, -11, 28, -8, 28, -4.5, 0, -7.5, -28, -4.5]), H.gold, H.goldS, L.line, 1.2);
      // Saç uçları ikiye ayrılır; ensede turkuaz kurdele
      ctx.globalAlpha = 0.6;
      strokeCurve(ctx, 0, 18, 1, 30, 0, 40, L.hairS, 1.4);
      ctx.globalAlpha = 1;
      const s = p.sway * 2;
      paint(ctx, blob([-1, 20, -5 + s, 34, -1.5 + s, 35, 1, 22]), H.teal, H.tealS, L.line, 1);
      paint(ctx, blob([1, 20, 5 + s, 33, 8 + s, 31.5, 2.5, 20]), H.teal, H.tealS, L.line, 1);
      paint(ctx, ell(-6, 18, 6, 3.6, 0.35), H.teal, H.tealS, L.line, 1.2, '#8ff0e6');
      paint(ctx, ell(6, 18, 6, 3.6, -0.35), H.teal, H.tealS, L.line, 1.2, '#8ff0e6');
      paint(ctx, ell(0, 18.6, 2.6, 2.6), H.teal, H.tealS, L.line, 0.8);
      return;
    }
    if (v === 'side') {
      hairMass(ctx, blob([-24, -12, -16, -24, 4, -27, 20, -21, 27, -6, 20, -8, 16, -2, 12, -10, 4, -4, -2, -12, -8, 6, -14, 16]), L, 2.6);
      paint(ctx, blob([-6, -14, 25, -15, 25.5, -11, -6, -10]), H.gold, H.goldS, L.line, 1.1);
      flat(ctx, ell(23.5, -12.5, 2.4, 2.8), H.teal, L.line, 1);
      return;
    }
    // Uzun yan tutamlar + ayrık kâkül
    hairMass(ctx, blob([-27, -12, -18, -16, -14, -2, -19, 12, -21, 26, -27, 30, -30, 10]), L, 2.4);
    hairMass(ctx, blob([27, -12, 18, -16, 14, -2, 19, 12, 21, 26, 27, 30, 30, 10]), L, 2.4);
    hairMass(ctx, blob([-26, -12, -20, -24, 0, -27.5, 20, -24, 26, -12, 22, -2, 16, -7, 10, 0, 3, -9, 0, -6, -3, -9, -10, 0, -16, -7, -22, -2], true, 0.6), L, 2.6);
    // Taç: altın şerit, ortada turkuaz taş
    paint(ctx, blob([-24, -13, 0, -16, 24, -13, 24.4, -10, 0, -12.6, -24.4, -10]), H.gold, H.goldS, L.line, 1.1);
    paint(ctx, blob([0, -19.5, 3.4, -14.5, 0, -10, -3.4, -14.5]), H.teal, H.tealS, L.line, 1);
    flat(ctx, ell(-0.8, -16, 0.9, 1.3), '#ffffff');
  },
  behind(ctx, p) {
    if (p.view === 'side') {
      const s = p.sway * 2;
      paint(ctx, blob([4, SHOULDER_Y, -6, SHOULDER_Y + 2, -12 - s, -22, -9 - s, -12, 0, -16]), H.gold, H.goldS, LOOKS.healer.line, 2);
    }
  },
  torso(ctx, p) {
    const L = LOOKS.healer;
    const v = p.view;
    const r = robeShape(v, p.sway);
    paint(ctx, r, H.robe, H.robeS, L.line, 3, H.robeL);
    ctx.save();
    ctx.clip(r);
    ctx.fillStyle = H.gold;
    ctx.fillRect(-30, -6.5, 60, 2.4);
    // Kumaş kıvrımları
    ctx.globalAlpha = 0.6;
    const fs = p.sway * 1.6;
    strokeCurve(ctx, -7, -24, -9 + fs * 0.3, -14, -11 + fs, -3, H.robeS, 1.2);
    strokeCurve(ctx, 7, -24, 9 + fs * 0.3, -14, 11 + fs, -3, H.robeS, 1.2);
    ctx.globalAlpha = 1;
    if (v === 'front') {
      ctx.fillStyle = H.teal;
      ctx.fillRect(-2.2, -26, 4.4, 24);
      ctx.fillStyle = H.gold;
      ctx.fillRect(-0.7, -26, 1.4, 24);
    }
    ctx.restore();
    if (v === 'front') {
      // Altın yakalık (stola)
      paint(ctx, blob([-13, SHOULDER_Y + 1, 0, SHOULDER_Y + 9, 13, SHOULDER_Y + 1, 12, SHOULDER_Y - 1, 0, SHOULDER_Y + 4, -12, SHOULDER_Y - 1]), H.gold, H.goldS, L.line, 1.2);
      paint(ctx, rrect(-13, -28, 26, 4, 2), H.teal, H.tealS, L.line, 1);
      // Kutsal haç
      flat(ctx, poly([-1.3, SHOULDER_Y + 8, 1.3, SHOULDER_Y + 8, 1.3, SHOULDER_Y + 10.5, 3.6, SHOULDER_Y + 10.5, 3.6, SHOULDER_Y + 13, 1.3, SHOULDER_Y + 13, 1.3, SHOULDER_Y + 17, -1.3, SHOULDER_Y + 17, -1.3, SHOULDER_Y + 13, -3.6, SHOULDER_Y + 13, -3.6, SHOULDER_Y + 10.5, -1.3, SHOULDER_Y + 10.5]), H.gold, L.line, 0.9);
    } else if (v === 'side') {
      paint(ctx, rrect(-10, -28, 21, 4, 2), H.teal, H.tealS, L.line, 1);
      paint(ctx, blob([-8, SHOULDER_Y, 4, SHOULDER_Y - 1, 10, SHOULDER_Y + 4, 2, SHOULDER_Y + 7, -8, SHOULDER_Y + 4]), H.gold, H.goldS, L.line, 1.2);
    } else {
      paint(ctx, blob([-13, SHOULDER_Y + 1, 0, SHOULDER_Y + 6, 13, SHOULDER_Y + 1, 12, SHOULDER_Y - 1, -12, SHOULDER_Y - 1]), H.gold, H.goldS, L.line, 1.2);
      paint(ctx, rrect(-13, -28, 26, 4, 2), H.teal, H.tealS, L.line, 1);
    }
  },
};

// --- Haydut ---

const R = { hood: '#2e3754', hoodS: '#1b2136', hoodL: '#4b5a82', mask: '#e2344c', maskS: '#a01d38', tunic: '#2c6c7e', tunicS: '#1b4554', strap: '#8a5a34', scarf: '#e2344c' };

const rogue: ClassArt = {
  crown: 38,
  mask: true,
  hairBack(ctx, p) {
    const L = LOOKS.rogue;
    if (p.view === 'side') {
      paint(ctx, blob([-30, 8, -30, -14, -16, -30, 4, -32, 20, -24, 24, -8, 10, 24, -10, 26, -26, 22]), R.hood, R.hoodS, L.line, 3.2, R.hoodL);
      return;
    }
    paint(ctx, blob([-30, 8, -28, -16, -12, -30, 0, -36, 12, -30, 28, -16, 30, 8, 24, 24, 0, 28, -24, 24]), R.hood, R.hoodS, L.line, 3.2, R.hoodL);
  },
  hairFront(ctx, p) {
    const L = LOOKS.rogue;
    const v = p.view;
    if (v === 'back') {
      paint(ctx, blob([-30, 6, -28, -16, -12, -30, 0, -37, 12, -30, 28, -16, 30, 6, 22, 26, 0, 30, -22, 26]), R.hood, R.hoodS, L.line, 3.2, R.hoodL);
      ctx.globalAlpha = 0.6;
      strokeCurve(ctx, 0, -35, 1, -4, 0, 26, R.hoodS, 1.5);
      ctx.globalAlpha = 1;
      // Maske düğümü
      const s = p.sway * 3;
      paint(ctx, ell(0, 10, 4, 3), R.mask, R.maskS, L.line, 1);
      paint(ctx, blob([-1, 11, -6 + s, 24, -2 + s, 25, 1, 13]), R.mask, R.maskS, L.line, 1);
      paint(ctx, blob([1, 11, 5 + s, 22, 8 + s, 21, 3, 11]), R.mask, R.maskS, L.line, 1);
      return;
    }
    if (v === 'side') {
      // Beyaz perçem, başlık ön kenarı, kırmızı maske
      hairMass(ctx, blob([-2, -20, 22, -18, 26, -10, 18, -11, 14, -6, 10, -13, 2, -8]), L, 2.2);
      paint(ctx, blob([-30, 6, -30, -14, -16, -30, 4, -33, 22, -24, 26, -12, 18, -19, 2, -25, -12, -19, -16, 4, -12, 22, -26, 22]), R.hood, R.hoodS, L.line, 3.2, R.hoodL);
      paint(ctx, blob([-2, 11, 27, 10, 27, 16, 20, 23, 6, 25, -4, 19]), R.mask, R.maskS, L.line, 2);
      return;
    }
    hairMass(ctx, blob([-20, -12, -6, -21, 12, -20, 20, -12, 16, -7, 10, -13, 4, -7, -2, -14, -8, -8, -14, -12, -17, -6], true, 0.6), L, 2.2);
    const frame = new Path2D();
    const outer = blob([-30, 8, -28, -16, -12, -30, 0, -37, 12, -30, 28, -16, 30, 8, 26, 23, 14, 27, 0, 28, -14, 27, -26, 23]);
    const inner = blob([-21, 2, -20, -12, -8, -20, 0, -21, 8, -20, 20, -12, 21, 2, 19, 16, 0, 24, -19, 16]);
    frame.addPath(outer);
    frame.addPath(inner);
    ctx.save();
    ctx.fillStyle = R.hood;
    ctx.fill(frame, 'evenodd');
    ctx.clip(frame, 'evenodd');
    ctx.fillStyle = R.hoodS;
    ctx.fill(shifted(inner, -2, -2.5));
    const cut = new Path2D();
    cut.rect(-500, -500, 1000, 1000);
    cut.addPath(outer, new DOMMatrix([1, 0, 0, 1, -2, -3]));
    ctx.fill(cut, 'evenodd');
    ctx.restore();
    ctx.lineWidth = LW;
    ctx.strokeStyle = L.line;
    ctx.stroke(frame);
    // Maske: yüzün alt yarısı
    paint(ctx, blob([-21, 11, 0, 10, 21, 11, 19, 19, 10, 24.5, 0, 26, -10, 24.5, -19, 19]), R.mask, R.maskS, L.line, 2, '#ff7a86');
    ctx.globalAlpha = 0.6;
    strokeCurve(ctx, -10, 18, 0, 21, 10, 18, R.maskS, 1.1);
    ctx.globalAlpha = 1;
  },
  behind(ctx, p) {
    const L = LOOKS.rogue;
    const s = p.sway * 4;
    // Atkı uçları rüzgârda
    if (p.view === 'side') {
      paint(ctx, blob([0, SHOULDER_Y - 1, -12 - s, SHOULDER_Y + 2 - s, -24 - s * 1.5, SHOULDER_Y + 6 - s, -22 - s, SHOULDER_Y + 10, -10, SHOULDER_Y + 6]), R.scarf, R.maskS, L.line, 1.8);
    } else if (p.view === 'front') {
      paint(ctx, blob([8, SHOULDER_Y, 18 + s, SHOULDER_Y + 6, 24 + s, SHOULDER_Y + 16, 19 + s, SHOULDER_Y + 18, 12, SHOULDER_Y + 8]), R.scarf, R.maskS, L.line, 1.8);
    }
  },
  torso(ctx, p) {
    const L = LOOKS.rogue;
    const v = p.view;
    paint(ctx, torsoShape(v), R.tunic, R.tunicS, L.line, 3, '#4a96a8');
    if (v === 'front') {
      strokeLine(ctx, [-11, SHOULDER_Y + 3, 10, -22], R.strap, 2.4);
      strokeLine(ctx, [11, SHOULDER_Y + 3, -10, -22], R.strap, 2.4);
      flat(ctx, ell(0, -32.5, 2.2, 2.2), '#ffd25e', L.line, 1);
      shine(ctx, -0.7, -33.2, 0.7);
      paint(ctx, rrect(-14, -22, 28, 4.4, 2), '#4a3020', '#2e1c12', L.line, 1);
      // Atkı boyunda
      paint(ctx, blob([-11, SHOULDER_Y - 1, 0, SHOULDER_Y - 3, 11, SHOULDER_Y - 1, 9, SHOULDER_Y + 4, 0, SHOULDER_Y + 5, -9, SHOULDER_Y + 4]), R.scarf, R.maskS, L.line, 1.5);
      // Bel hançer kını
      paint(ctx, rrect(7, -22, 4, 10, 1.6), '#3a2416', '#221208', L.line, 1);
    } else if (v === 'side') {
      strokeLine(ctx, [-8, SHOULDER_Y + 2, 8, -22], R.strap, 2.4);
      paint(ctx, rrect(-10.5, -22, 21, 4.4, 2), '#4a3020', '#2e1c12', L.line, 1);
      paint(ctx, blob([-9, SHOULDER_Y - 1, 4, SHOULDER_Y - 3, 10, SHOULDER_Y + 2, 2, SHOULDER_Y + 5, -8, SHOULDER_Y + 4]), R.scarf, R.maskS, L.line, 1.5);
    } else {
      strokeLine(ctx, [-11, SHOULDER_Y + 3, 10, -22], R.strap, 2.4);
      strokeLine(ctx, [11, SHOULDER_Y + 3, -10, -22], R.strap, 2.4);
      paint(ctx, rrect(-14, -22, 28, 4.4, 2), '#4a3020', '#2e1c12', L.line, 1);
      paint(ctx, blob([-11, SHOULDER_Y - 1, 0, SHOULDER_Y - 3, 11, SHOULDER_Y - 1, 9, SHOULDER_Y + 4, -9, SHOULDER_Y + 4]), R.scarf, R.maskS, L.line, 1.5);
      const s = p.sway * 3;
      paint(ctx, blob([-2, SHOULDER_Y + 2, -7 + s, SHOULDER_Y + 16, -3 + s, SHOULDER_Y + 18, 2, SHOULDER_Y + 4]), R.scarf, R.maskS, L.line, 1.2);
    }
  },
};

// --- Simyacı ---

const C = { coat: '#f4b84a', coatS: '#c98426', coatL: '#ffe09a', lapel: '#6a4630', brass: '#e0a83e', brassS: '#9a6a1c', lens: '#5fe6d6', lensS: '#1f9a90', bag: '#7a5238', vial: '#9cff6a' };

function goggles(ctx: Ctx, view: HeroView): void {
  const L = LOOKS.alchemist;
  if (view === 'back') {
    paint(ctx, blob([-27, -14, 0, -18, 27, -14, 27, -10.5, 0, -14.5, -27, -10.5]), '#5a3a26', '#3a2416', L.line, 1);
    paint(ctx, rrect(-3.5, -18.5, 7, 5, 1.4), C.brass, C.brassS, L.line, 0.8);
    return;
  }
  if (view === 'side') {
    paint(ctx, blob([-8, -14, 22, -16, 22, -10, -8, -9]), '#5a3a26', '#3a2416', L.line, 1);
    paint(ctx, ell(17, -16, 6, 6.2), C.brass, C.brassS, L.line, 1.4);
    paint(ctx, ell(17.5, -16, 3.8, 4), C.lens, C.lensS, L.line, 1, '#c8fff8');
    flat(ctx, ell(16, -17.6, 1.2, 1.4), '#ffffff');
    return;
  }
  paint(ctx, blob([-27, -13, 0, -16, 27, -13, 27, -8.5, 0, -11.5, -27, -8.5]), '#5a3a26', '#3a2416', L.line, 1.1);
  for (const sx of [-1, 1]) {
    paint(ctx, ell(sx * 9.5, -15, 7.6, 7), C.brass, C.brassS, L.line, 1.6);
    paint(ctx, ell(sx * 9.5, -15, 5, 4.6), C.lens, C.lensS, L.line, 1.2, '#c8fff8');
    flat(ctx, ell(sx * 9.5 - 2, -16.8, 1.5, 1.3), '#ffffff');
  }
  flat(ctx, rrect(-2.6, -16.5, 5.2, 3, 1.2), C.brassS, L.line, 0.9);
}

const alchemist: ClassArt = {
  crown: 41,
  ear: true,
  hairBack(ctx, p) {
    const L = LOOKS.alchemist;
    if (p.view === 'back') {
      hairMass(ctx, blob([-27, 8, -31, -6, -36, -16, -27, -20, -28, -32, -14, -28, -8, -40, 2, -30, 12, -38, 16, -26, 30, -28, 28, -14, 34, -4, 28, 8, 22, 20, 0, 23, -22, 20], true, 0.55), L, 3.2);
      goggles(ctx, 'back');
      return;
    }
    if (p.view === 'side') {
      const s = p.sway;
      hairMass(ctx, blob([-26 - s, 12, -32 - s, 0, -37 - s * 2, -12, -27, -16, -30 - s, -30, -16, -28, -6, -38, 2, -26], true, 0.55), L, 3);
    }
  },
  hairFront(ctx, p) {
    const L = LOOKS.alchemist;
    if (p.view === 'back') return;
    if (p.view === 'side') {
      hairMass(ctx, blob([-25, 12, -28, -6, -24, -20, -28, -30, -14, -28, -8, -40, 2, -29, 12, -38, 14, -26, 26, -26, 22, -16, 27, -6, 20, -8, 15, -2, 10, -10, 2, -4, -4, -9, -6, 4, -12, 6, -16, 16], true, 0.5), L, 3);
      goggles(ctx, 'side');
      return;
    }
    // Dağınık yeşil saç, alında gözlük
    const pts = [-27, 10, -31, -4, -37, -14, -27, -20, -29, -33, -14, -28, -9, -41, 1, -30, 11, -39, 15, -27, 30, -29, 27, -16, 34, -6, 27, 10,
      24, 2, 21, -2, 17, 4, 12, -2, 6, 3, 1, -3, -4, 3, -10, -2, -15, 4, -20, -2, -24, 2];
    hairMass(ctx, blob(pts, true, 0.5), L, 3.2);
    goggles(ctx, 'front');
    // Burunda küçük bir is lekesi
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = '#7a5a40';
    ctx.fill(ell(12, 14, 2.2, 1.2));
    ctx.globalAlpha = 1;
  },
  behind(ctx, p) {
    const L = LOOKS.alchemist;
    if (p.view === 'side') {
      // Sırt çantası
      paint(ctx, rrect(-16, -40, 10, 20, 4), C.bag, '#4e3220', L.line, 2);
      flat(ctx, rrect(-16, -36, 10, 3, 1), '#4e3220');
    }
  },
  torso(ctx, p) {
    const L = LOOKS.alchemist;
    const v = p.view;
    // Önlük-palto: ete doğru açılır
    const coat = v === 'side'
      ? blob([-9, SHOULDER_Y + 1, 2, SHOULDER_Y - 1, 10, SHOULDER_Y + 4, 11, -20, 13 + p.sway, -9, -11 + p.sway, -9, -10, -22])
      : blob([-12, SHOULDER_Y + 1, 0, SHOULDER_Y - 1.5, 12, SHOULDER_Y + 1, 14, SHOULDER_Y + 9, 13, -22, 16 + p.sway, -9, 0, -10, -16 + p.sway, -9, -13, -22, -14, SHOULDER_Y + 9]);
    paint(ctx, coat, C.coat, C.coatS, L.line, 3, C.coatL);
    if (v === 'front') {
      // Koyu iç gömlek ve yakalar
      paint(ctx, blob([-5, SHOULDER_Y, 5, SHOULDER_Y, 4, -10.5, -4, -10.5]), '#3e5a3a', '#2a3e28', L.line, 1);
      paint(ctx, blob([-9, SHOULDER_Y, -3, SHOULDER_Y + 1, -2, -26, -7, -30]), C.lapel, '#45291a', L.line, 1);
      paint(ctx, blob([9, SHOULDER_Y, 3, SHOULDER_Y + 1, 2, -26, 7, -30]), C.lapel, '#45291a', L.line, 1);
      paint(ctx, rrect(-13.5, -24, 27, 4.4, 2), '#5a3a26', '#3a2416', L.line, 1);
      // Kemerde iki küçük şişe
      for (const [x, c] of [[-9, C.vial], [9, '#ff8a3c']] as const) {
        paint(ctx, rrect(x - 2.2, -23, 4.4, 6, 2), c, mix(c, '#000000', 0.35), L.line, 1, '#ffffff');
        flat(ctx, rrect(x - 1.2, -25, 2.4, 2.4, 0.6), '#a8703f', L.line, 0.8);
      }
    } else if (v === 'side') {
      paint(ctx, rrect(-10.5, -24, 21, 4.4, 2), '#5a3a26', '#3a2416', L.line, 1);
      paint(ctx, rrect(4, -23, 4.4, 6, 2), C.vial, '#5aa83a', L.line, 1);
      paint(ctx, blob([4, SHOULDER_Y, 9, SHOULDER_Y + 3, 8, -28, 5, -30]), C.lapel, '#45291a', L.line, 1);
    } else {
      paint(ctx, rrect(-13.5, -24, 27, 4.4, 2), '#5a3a26', '#3a2416', L.line, 1);
      // Sırt çantası
      paint(ctx, rrect(-8, -42, 16, 18, 5), C.bag, '#4e3220', L.line, 2.4, '#a07050');
      paint(ctx, rrect(-8, -42, 16, 7, 4), '#8a6040', '#4e3220', L.line, 1.4);
      flat(ctx, rrect(-1.6, -37, 3.2, 3, 1), C.brass, L.line, 0.8);
      ctx.globalAlpha = 0.5;
      strokeLine(ctx, [-5, -42, -10, -44], '#4e3220', 2);
      ctx.globalAlpha = 1;
    }
  },
};

const ART: Readonly<Record<PlayerClass, ClassArt>> = { warrior, mage, archer, healer, rogue, alchemist };

// ---------- Görünümler (kozmetik: shared/cosmetics.ts) ----------
//
// Bir görünüm sınıfın paletinin (LOOKS + sınıf renkleri W/M/A/H/R/C) üstüne
// yazılan renkler ve isteğe bağlı küçük bir aksesuardır. Pişirici her kareyi
// çizmeden önce `applyChibiSkin(cls, i)` çağırır; çizim fonksiyonları paleti
// doğrudan okuduğu için hiçbirine dokunulmaz. Oyun döngüsünde ÇALIŞMAZ.

type Pal = Record<string, string>;
type Accessory = 'none' | 'laurel' | 'moon' | 'leaf' | 'flower' | 'ears';
type Skin = { look?: Partial<Look>; art?: Pal; acc?: Accessory };

const CLASS_PAL: Readonly<Record<PlayerClass, Pal>> = { warrior: W, mage: M, archer: A, healer: H, rogue: R, alchemist: C };
const BASE_LOOK: Readonly<Record<PlayerClass, Look>> = {
  warrior: { ...LOOKS.warrior }, mage: { ...LOOKS.mage }, archer: { ...LOOKS.archer },
  healer: { ...LOOKS.healer }, rogue: { ...LOOKS.rogue }, alchemist: { ...LOOKS.alchemist },
};
const BASE_PAL: Readonly<Record<PlayerClass, Pal>> = {
  warrior: { ...W }, mage: { ...M }, archer: { ...A }, healer: { ...H }, rogue: { ...R }, alchemist: { ...C },
};

/** Sıra `CLASS_COSMETICS` ile aynı: 0 varsayılan (boş). */
const SKINS: Readonly<Record<PlayerClass, readonly Skin[]>> = {
  warrior: [
    {},
    { // Gece Nöbetçisi: karartılmış çelik, gece mavisi pelerin, buz mavisi süs
      look: {
        hair: '#40486a', hairS: '#262c48', hairL: '#7480a8', hairLine: '#141a30', eye: '#ffcf4a', eyeD: '#a0640c',
        sleeve: '#2c3350', sleeveS: '#1c2238', hand: '#3a4260', handS: '#232842', pant: '#262c44', pantS: '#181c2e',
        boot: '#6a7696', bootS: '#3e4664', bootL: '#9aa6c6', bootCuff: '#9fd8ff', back: '#2f4590', backS: '#1d2a62', spark: '#9fd8ff',
      },
      art: {
        steel: '#8a96b6', steelS: '#55607e', steelD: '#2e3550', steelL: '#c8d2ec', cape: '#2f4590', capeS: '#1d2a62', capeL: '#5a74c8',
        gold: '#9fd8ff', goldS: '#4a8ac0', band: '#1d2a62',
      },
    },
    { // Altın Şampiyon: altın zırh, beyaz pelerin, kızıl süs, defne tacı
      look: {
        hair: '#fff0b0', hairS: '#e0b85a', hairL: '#ffffff', hairLine: '#8a6420',
        sleeve: '#c9343f', sleeveS: '#8e2030', cuff: '#fff6d0', pant: '#7a2a34', pantS: '#561c26',
        boot: '#ffe08a', bootS: '#c99a32', bootL: '#fffbe0', bootCuff: '#e2344c', back: '#fbfaff', backS: '#c8c3e0', spark: '#fff0a0',
      },
      art: {
        steel: '#ffe08a', steelS: '#c99a32', steelD: '#8a6418', steelL: '#fffbe0', cape: '#fbfaff', capeS: '#c8c3e0', capeL: '#ffffff',
        gold: '#e2344c', goldS: '#a01d38', band: '#c9343f',
      },
      acc: 'laurel',
    },
  ],
  mage: [
    {},
    { // Kor Cadısı: kızıl cübbe, kara şapka, kor saç
      look: {
        hair: '#ff9a4a', hairS: '#d8542a', hairL: '#ffd08a', hairLine: '#7a2418', eye: '#ffd24a', eyeD: '#a0480c',
        sleeve: '#c8343a', sleeveS: '#8a1f2c', cuff: '#ffb03a', pant: '#5a1a22', pantS: '#3a0e16',
        boot: '#3a2a40', bootS: '#1e1424', bootL: '#5e4a66', bootCuff: '#ffb03a', back: '#c8343a', backS: '#8a1f2c', spark: '#ffb08a',
      },
      art: {
        robe: '#c8343a', robeS: '#8a1f2c', robeL: '#f06a5a', hat: '#3a2a40', hatS: '#1e1424', hatL: '#5e4a66',
        gold: '#ffb03a', goldS: '#c86a12', star: '#ffd890',
      },
    },
    { // Yıldız Kâhini: gece mavisi cübbe, gümüş süs, ay tokası
      look: {
        hair: '#eef2ff', hairS: '#b0bce0', hairL: '#ffffff', hairLine: '#4a5280', eye: '#7ad8ff', eyeD: '#1f6a9a',
        sleeve: '#2c3f8c', sleeveS: '#1a275e', cuff: '#dfe8ff', pant: '#1a2050', pantS: '#10143a',
        boot: '#1e2c6a', bootS: '#111a44', bootL: '#4a5ea8', bootCuff: '#dfe8ff', back: '#2c3f8c', backS: '#1a275e', spark: '#bfe0ff',
      },
      art: {
        robe: '#2c3f8c', robeS: '#1a275e', robeL: '#5a74c8', hat: '#1e2c6a', hatS: '#111a44', hatL: '#4a5ea8',
        gold: '#dfe8ff', goldS: '#8a9ac8', star: '#ffffff',
      },
      acc: 'moon',
    },
  ],
  archer: [
    {},
    { // Güz Avcısı: turuncu başlık, kızıl saç, sarı tüy, akçaağaç yaprağı
      look: {
        hair: '#d8502e', hairS: '#9a2e1c', hairL: '#f8885a', hairLine: '#5a1a12', eye: '#d89a2a', eyeD: '#7a4a0c',
        sleeve: '#c8a046', sleeveS: '#94742a', back: '#d9782e', backS: '#a04e1a', spark: '#ffd08a',
      },
      art: {
        hood: '#d9782e', hoodS: '#a04e1a', hoodL: '#f5a860', vest: '#7a4a2a', vestS: '#54301a', tunic: '#c8a046',
        strap: '#4a2c18', quiver: '#6a3a20', feather: '#ffe066', featherS: '#c8962a',
      },
      acc: 'leaf',
    },
    { // Kar Tilkisi: beyaz başlık, buz mavisi tüy
      look: {
        hair: '#d8e4f4', hairS: '#9aaccb', hairL: '#ffffff', hairLine: '#4a5a7a', eye: '#4a9cff', eyeD: '#173f96',
        sleeve: '#8fb8d8', sleeveS: '#5e86a8', cuff: '#e8eef8', hand: '#8a9ab8', handS: '#5a6a8a', pant: '#5a6680', pantS: '#3e485e',
        boot: '#e8eef8', bootS: '#a8b8d4', bootL: '#ffffff', bootCuff: '#7ad8ff', back: '#e8eef8', backS: '#a8b8d4', spark: '#c8f0ff',
      },
      art: {
        hood: '#eef3fa', hoodS: '#a8b8d4', hoodL: '#ffffff', vest: '#6a7ea0', vestS: '#48587a', tunic: '#8fb8d8',
        strap: '#3a4a68', quiver: '#5a6a8a', feather: '#7ad8ff', featherS: '#2a8ac0',
      },
    },
  ],
  healer: [
    {},
    { // Gül Şifacı: pembe cübbe, gül saç, çiçek tokası
      look: {
        hair: '#ff9ec4', hairS: '#e06a9a', hairL: '#ffd8ea', hairLine: '#8a2a5a', eye: '#e8507a', eyeD: '#8a1a42',
        sleeve: '#ffd8e6', sleeveS: '#e8a0bc', pant: '#ffe8f0', pantS: '#e8b8cc', back: '#ffd8e6', backS: '#e8a0bc', spark: '#ffc0d8',
      },
      art: { robe: '#ffe0ec', robeS: '#eba6c2', robeL: '#fff4f8', teal: '#e8507a', tealS: '#a82a52' },
      acc: 'flower',
    },
    { // Ay Rahibesi: gece moru cübbe, lacivert saç, gümüş süs, ay tokası
      look: {
        hair: '#2e3f86', hairS: '#1a2554', hairL: '#6078c8', hairLine: '#0e1636', eye: '#c8b8ff', eyeD: '#5a48a8',
        sleeve: '#3a3270', sleeveS: '#241e50', cuff: '#dfe4ff', pant: '#2e2860', pantS: '#1e1a44',
        boot: '#dfe4ff', bootS: '#9aa2d0', bootL: '#ffffff', bootCuff: '#9c8fe0', back: '#3a3270', backS: '#241e50', spark: '#d8d0ff',
      },
      art: { robe: '#3a3270', robeS: '#241e50', robeL: '#5e54a0', gold: '#dfe4ff', goldS: '#9aa2d0', teal: '#9c8fe0', tealS: '#6a5cb8' },
      acc: 'moon',
    },
  ],
  rogue: [
    {},
    { // Kızıl Tilki: kızıl başlık, tilki kulakları, kara maske
      look: {
        hair: '#ff8a4a', hairS: '#c85a2a', hairL: '#ffc08a', hairLine: '#6a2a14', eye: '#ffcf4a', eyeD: '#a0640c',
        sleeve: '#5a2a2e', sleeveS: '#3a181c', cuff: '#c89a5a', hand: '#3a1a22', handS: '#200c14', pant: '#2e1c22', pantS: '#1c1014',
        boot: '#3a222a', bootS: '#200c14', bootL: '#6a3a48', bootCuff: '#ffcf4a', back: '#a8283c', backS: '#6e1828', spark: '#ffb08a',
      },
      art: {
        hood: '#a8283c', hoodS: '#6e1828', hoodL: '#d85a6a', mask: '#2a1a22', maskS: '#140c12',
        tunic: '#5a2a2e', tunicS: '#3a181c', strap: '#c89a5a', scarf: '#2a1a22',
      },
      acc: 'ears',
    },
    { // Zümrüt Yılan: yeşil başlık, altın maske, kara saç
      look: {
        hair: '#2a2e36', hairS: '#14161c', hairL: '#5a626e', hairLine: '#08090c', eye: '#9cff6a', eyeD: '#3a8a1a',
        sleeve: '#2a3a30', sleeveS: '#18241e', cuff: '#5a3a24', hand: '#1e2a24', handS: '#101814', pant: '#1e2622', pantS: '#121814',
        boot: '#2a3a30', bootS: '#18241e', bootL: '#4a6252', bootCuff: '#e0b040', back: '#1f5a4a', backS: '#103a30', spark: '#b8ff9a',
      },
      art: {
        hood: '#1f5a4a', hoodS: '#103a30', hoodL: '#3a8a72', mask: '#e0b040', maskS: '#9a7018',
        tunic: '#2a3a30', tunicS: '#18241e', strap: '#5a3a24', scarf: '#e0b040',
      },
    },
  ],
  alchemist: [
    {},
    { // Erik İksirci: erik paltosu, pembe saç, pembe mercek, çiçek
      look: {
        hair: '#ff9ad8', hairS: '#d05aa8', hairL: '#ffd0ee', hairLine: '#6a1e52', eye: '#c05ab8', eyeD: '#5a1a58',
        sleeve: '#8a3f8c', sleeveS: '#5e2462', cuff: '#3a2030', back: '#8a3f8c', backS: '#5e2462', spark: '#ffb0e8',
      },
      art: {
        coat: '#8a3f8c', coatS: '#5e2462', coatL: '#c070c2', lapel: '#3a2030', lens: '#ff9ad8', lensS: '#b04a90', bag: '#4a2a38', vial: '#ff7ad8',
      },
      acc: 'flower',
    },
    { // Zehir Ustası: koyu camgöbeği palto, gümüş saç, mor mercek
      look: {
        hair: '#eef4ee', hairS: '#b0c4b8', hairL: '#ffffff', hairLine: '#3a4a44', eye: '#c870ff', eyeD: '#5a1a8a',
        sleeve: '#1e6b6a', sleeveS: '#114544', cuff: '#1a2a2a', pant: '#2a3434', pantS: '#1a2222',
        boot: '#2a3434', bootS: '#1a2222', bootL: '#4a5a5a', bootCuff: '#c870ff', back: '#1e6b6a', backS: '#114544', spark: '#d8a8ff',
      },
      art: {
        coat: '#1e6b6a', coatS: '#114544', coatL: '#3fa8a4', lapel: '#1a2a2a', brass: '#b8c4cc', brassS: '#6a7a84',
        lens: '#c870ff', lensS: '#7a2ab8', bag: '#2a3434', vial: '#c870ff',
      },
    },
  ],
};

let skinAcc: Accessory = 'none';
const appliedSkin: Record<PlayerClass, number> = { warrior: 0, mage: 0, archer: 0, healer: 0, rogue: 0, alchemist: 0 };

/** Sınıfın paletini `i`. görünüme çevirir (0 varsayılan). Yalnız pişirmede. */
export function applyChibiSkin(cls: PlayerClass, i: number): void {
  const list = SKINS[cls];
  const idx = i > 0 && i < list.length ? i : 0;
  const sk = list[idx];
  skinAcc = sk.acc ?? 'none';
  if (appliedSkin[cls] === idx) return;
  appliedSkin[cls] = idx;
  Object.assign(LOOKS[cls], BASE_LOOK[cls], sk.look ?? {});
  Object.assign(CLASS_PAL[cls], BASE_PAL[cls], sk.art ?? {});
}

/** Aksesuarın baş içindeki yeri (baş merkezli tb): ön x, y, yan x, y. Arka görünüm önün aynası. */
const ACC_AT: Readonly<Record<PlayerClass, readonly [number, number, number, number]>> = {
  warrior: [-22, -14, -14, -16],
  mage: [11, -21, 4, -22],
  archer: [-19, -20, -12, -22],
  healer: [-22, -12, -14, -12],
  rogue: [-19, -18, -12, -20],
  alchemist: [-23, -12, -16, -14],
};

function leafShape(ctx: Ctx, x: number, y: number, a: number, len: number, c: string, cs: string): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(a);
  paint(ctx, blob([0, 0, len * 0.45, -len * 0.28, len, 0, len * 0.45, len * 0.28]), c, cs, INK, 1, null, 1);
  ctx.restore();
}

/** Küçük aksesuar: başın üstünde, saçtan sonra (baş merkezli). */
function drawAccessory(ctx: Ctx, cls: PlayerClass, view: HeroView): void {
  const acc = skinAcc;
  if (acc === 'none') return;
  const at = ACC_AT[cls];
  const side = view === 'side';
  const x = side ? at[2] : view === 'back' ? -at[0] : at[0];
  const y = side ? at[3] : at[1];
  const L = LOOKS[cls];
  if (acc === 'laurel') {
    // Defne tacı: alnın iki yanında altın yapraklar
    const gold = '#ffd25e', goldS = '#c98a22';
    if (view === 'back') {
      for (let k = 0; k < 4; k++) leafShape(ctx, -16 + k * 10, -18 + Math.abs(k - 1.5) * 1.5, -0.2 + k * 0.1, 8, gold, goldS);
      return;
    }
    if (side) {
      for (let k = 0; k < 3; k++) leafShape(ctx, -16 + k * 7, -19 - k * 0.6, 0.15 * k - 0.5, 8, gold, goldS);
      return;
    }
    for (const sx of [-1, 1]) {
      for (let k = 0; k < 3; k++) leafShape(ctx, sx * (26 - k * 6), -12 - k * 4.2, sx > 0 ? PI + 0.9 - k * 0.35 : -0.9 + k * 0.35, 8, gold, goldS);
    }
    return;
  }
  if (acc === 'ears') {
    // Tilki kulakları başlığın tepesinde
    const pal = CLASS_PAL[cls];
    const hood = pal.hood ?? L.back;
    const hoodS = pal.hoodS ?? L.backS;
    const inner = '#ffd0b0';
    const ear = (ex: number, lean: number, far: boolean): void => {
      paint(ctx, blob([ex - 8, -20, ex + lean, -38, ex + 9, -19], true, 0.35), far ? hoodS : hood, hoodS, INK, 1.4, null, 1.3);
      flat(ctx, blob([ex - 3.6, -22, ex + lean * 0.75, -33, ex + 4.4, -21.5], true, 0.35), inner);
    };
    if (side) { ear(-12, -5, true); ear(-2, -3, false); return; }
    ear(-13, -5, false);
    ear(13, 5, false);
    return;
  }
  if (acc === 'moon') {
    ctx.save();
    ctx.translate(x, y);
    const moon = new Path2D();
    moon.arc(0, 0, 4.6, 0, PI * 2);
    moon.arc(2.1, -1.4, 3.8, 0, PI * 2, true);
    flat(ctx, moon, '#fff4c8', INK, 1);
    ctx.restore();
    sparkle(ctx, x + 5, y - 4, 2.2, '#ffffff');
    return;
  }
  if (acc === 'leaf') {
    leafShape(ctx, x - 2, y + 2, side ? -2.4 : -2.2, 13, '#b8242a', '#7a1218');
    leafShape(ctx, x - 1, y + 1, side ? -1.5 : -1.4, 11, '#ffe066', '#c8962a');
    return;
  }
  // flower
  ctx.save();
  ctx.translate(x, y);
  const petal = L.spark;
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * PI * 2 - PI / 2;
    paint(ctx, ell(Math.cos(a) * 3.2, Math.sin(a) * 3.2, 2.7, 2.7), petal, mix(petal, '#7a2a5a', 0.35), INK, 0.8, null, 0.9);
  }
  flat(ctx, ell(0, 0, 1.9, 1.9), '#ffd25e', INK, 0.8);
  ctx.restore();
}

/** Şapka/başlık dahil başın en üst noktası (yerden, tb). Portre kadrajı için. */
export const chibiCrown = (cls: PlayerClass): number => -(-HEAD_Y + ART[cls].crown);

// ---------- Uzuvlar ----------

/**
 * Yürüyüş döngüsü (8 kare): `step` 0..7, temas kareleri 1 ve 5 (ayaklar en
 * açık, gövde en alçak), geçiş kareleri 3 ve 7 (havadaki ayak en yüksek).
 * Yakın ayak 1'de önde, 5'te arkada.
 */
export function stride(step: number): number {
  return step < 0 ? 0 : Math.cos((step - 1) * Math.PI / 4);
}
function liftOf(step: number, near: boolean): number {
  if (step < 0) return 0;
  const s = Math.sin((step - 1) * Math.PI / 4);
  return Math.max(0, near ? -s : s);
}

/** Çizme tabanı: koyu taban şeridi ve burunda küçük parıltı. */
function soleAndShine(ctx: Ctx, boot: Path2D, L: Look, x: number, footY: number, dark: boolean, toeX: number): void {
  ctx.save();
  ctx.clip(boot);
  ctx.fillStyle = mix(L.bootS, '#000000', dark ? 0.45 : 0.3);
  ctx.fillRect(x - 12, footY - 1.7, 24, 4);
  if (!dark) {
    ctx.globalAlpha = 0.75;
    ctx.fillStyle = L.bootL;
    ctx.fill(ell(toeX, footY - 5.4, 2, 1.2, -0.3));
  }
  ctx.restore();
  ctx.lineWidth = LW;
  ctx.strokeStyle = L.line;
  ctx.lineJoin = 'round';
  ctx.stroke(boot);
}

function legFront(ctx: Ctx, L: Look, x: number, lift: number, outer: number, near: number): void {
  const top = HIP_Y - 1;
  const footY = -lift + near;
  // Pantolon: dizde hafif kırışık
  const pant = rrect(x - 4.6, top, 9.2, footY - 5 - top + 1, 3.5);
  paint(ctx, pant, L.pant, L.pantS, L.line, 2);
  ctx.globalAlpha = 0.5;
  strokeCurve(ctx, x - 2.6 * outer, top + 6, x, top + 7.4, x + 2.4 * outer, top + 6.2, L.pantS, 1);
  ctx.globalAlpha = 1;
  // Çizme: burnu dışa dönük yuvarlak
  const bx = x + outer * 1.2;
  const boot = blob([bx - 6, footY - 1, bx - 5.6, footY - 8, bx, footY - 9.5, bx + 5.6, footY - 8, bx + 6.4, footY - 1, bx, footY + 0.6]);
  paint(ctx, boot, L.boot, L.bootS, null, 2.2, L.bootL);
  soleAndShine(ctx, boot, L, bx, footY, false, bx - 2);
  flat(ctx, rrect(x - 5.4, footY - 9.5, 10.8, 2.6, 1.3), L.bootCuff, L.line, 1);
}

function legSide(ctx: Ctx, L: Look, hipX: number, dx: number, lift: number, far: boolean): void {
  const top = HIP_Y - 1;
  const fx = hipX + dx, fy = -lift;
  const pant = far ? L.pantS : L.pant;
  // Diz öne bükülür; ayak kalkınca daha çok
  const kneeX = (hipX + fx) / 2 + 1.5 + lift * 0.9, kneeY = (top + fy) / 2;
  // Bacak: kalın yuvarlak uçlu çizgi
  strokeCurve(ctx, hipX, top + 2, kneeX, kneeY, fx, fy - 6, L.line, 9.6 + LW * 2);
  strokeCurve(ctx, hipX, top + 2, kneeX, kneeY, fx, fy - 6, pant, 9.6);
  if (!far) {
    ctx.globalAlpha = 0.35;
    strokeCurve(ctx, hipX - 2.4, top + 3, kneeX - 2.6, kneeY, fx - 2.4, fy - 6, L.pantS, 2.4);
    ctx.globalAlpha = 1;
  }
  // Havadaki ayağın burnu hafif aşağı bakar
  const tip = lift > 1 ? 1.4 : 0;
  const boot = blob([fx - 5, fy - 0.5, fx - 5, fy - 8.5, fx + 1, fy - 9.5, fx + 4, fy - 5.5, fx + 8.5, fy - 3.5 + tip, fx + 8.5, fy - 0.2 + tip, fx + 2, fy + 0.6]);
  paint(ctx, boot, far ? L.bootS : L.boot, far ? mix(L.bootS, '#000000', 0.25) : L.bootS, null, 2, far ? null : L.bootL);
  soleAndShine(ctx, boot, L, fx, fy + tip * 0.5, far, fx + 5);
  flat(ctx, rrect(fx - 5.4, fy - 10, 10, 2.6, 1.3), far ? mix(L.bootCuff, '#000000', 0.25) : L.bootCuff, L.line, 1);
}

function legs(ctx: Ctx, L: Look, p: ChibiPose): void {
  const s = p.step;
  const st = stride(s);
  if (p.view === 'side') {
    const hip = -1;
    // Arka bacak önce
    const nd = s < 0 ? -2.5 : 7.5 * st, fd = s < 0 ? 2.5 : -7.5 * st;
    legSide(ctx, L, hip + 2, fd, 4.5 * liftOf(s, false), true);
    legSide(ctx, L, hip, nd, 4.5 * liftOf(s, true), false);
    return;
  }
  // Önden: öndeki ayak izleyiciye yakın (biraz aşağıda), havadaki kalkar.
  const k = p.view === 'back' ? -1 : 1;
  legFront(ctx, L, -6, 3.4 * liftOf(s, true), -1, 1.3 * st * k);
  legFront(ctx, L, 6, 3.4 * liftOf(s, false), 1, -1.3 * st * k);
}

function robeFeet(ctx: Ctx, L: Look, p: ChibiPose): void {
  const s = p.step;
  const st = stride(s);
  const boot = (x: number, y: number, lift: number, dark: boolean, side: boolean): void => {
    const b = side
      ? blob([x - 5, y - lift, x - 4.6, y - 6 - lift, x + 3, y - 6.4 - lift, x + 7.4, y - 2.6 - lift, x + 7, y - lift + 0.4, x, y + 0.8 - lift])
      : blob([x - 5.5, y - lift, x - 5, y - 6 - lift, x + 5, y - 6 - lift, x + 5.8, y - lift, x, y + 0.8 - lift]);
    paint(ctx, b, dark ? L.bootS : L.boot, dark ? mix(L.bootS, '#000000', 0.3) : L.bootS, null, 1.8, dark ? null : L.bootL);
    soleAndShine(ctx, b, L, x, y - lift, dark, side ? x + 4 : x - 2);
  };
  if (p.view === 'side') {
    boot(-6 * st - 1, 0, 2.6 * liftOf(s, false), true, true);
    boot(6.5 * st + 1.5, 0, 2.6 * liftOf(s, true), false, true);
    return;
  }
  const k = p.view === 'back' ? -1 : 1;
  boot(-6, 1.1 * st * k, 2.6 * liftOf(s, true), false, false);
  boot(6, -1.1 * st * k, 2.6 * liftOf(s, false), false, false);
}

function arm(ctx: Ctx, L: Look, sx: number, sy: number, hx: number, hy: number, dark: boolean, wide: boolean): void {
  // Omuzdan bileğe hafif kavisli kol; bükülme dışa doğru
  const dx = hx - sx, dy = hy - sy;
  const len = Math.hypot(dx, dy) || 1;
  const bend = 2.4;
  const nx = -dy / len, ny = dx / len;
  const side = sx < 0 ? -1 : 1;
  const cx = (sx + hx) / 2 + nx * bend * side, cy = (sy + hy) / 2 + ny * bend * side;
  const sleeve = dark ? L.sleeveS : L.sleeve;
  const wr = wide ? 9.6 : 8;
  strokeCurve(ctx, sx, sy, cx, cy, hx, hy, L.line, wr + LW * 2);
  strokeCurve(ctx, sx, sy, cx, cy, hx, hy, sleeve, wr);
  const qx = (t: number): number => (1 - t) * (1 - t) * sx + 2 * (1 - t) * t * cx + t * t * hx;
  const qy = (t: number): number => (1 - t) * (1 - t) * sy + 2 * (1 - t) * t * cy + t * t * hy;
  // Kolun gölge yanı ve dirsek kırışığı
  if (!dark) {
    ctx.globalAlpha = 0.45;
    const ox = nx * wr * 0.28 * -side, oy = ny * wr * 0.28 * -side;
    strokeCurve(ctx, sx + ox, sy + oy, cx + ox, cy + oy, qx(0.7) + ox, qy(0.7) + oy, L.sleeveS, wr * 0.38);
    ctx.globalAlpha = 0.55;
    strokeLine(ctx, [qx(0.45) - nx * 2.4, qy(0.45) - ny * 2.4, qx(0.5) + nx * 1.6, qy(0.5) + ny * 1.6], L.sleeveS, 1);
    ctx.globalAlpha = 1;
  }
  // Manşet: bileğe yakın kısa şerit
  const t0 = 0.72;
  strokeLine(ctx, [qx(t0), qy(t0), qx(0.9), qy(0.9)], dark ? mix(L.cuff, '#000000', 0.25) : L.cuff, wide ? 10.4 : 8.4, 'butt');
  hand(ctx, L, hx, hy, dark);
}

function hand(ctx: Ctx, L: Look, x: number, y: number, dark = false): void {
  paint(ctx, ell(x, y, 4.4, 4.4), dark ? L.handS : L.hand, dark ? mix(L.handS, '#000000', 0.25) : L.handS, L.line, 1.6);
  if (!dark) {
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = mix(L.hand, '#ffffff', 0.55);
    ctx.fill(ell(x - 1.4, y - 1.6, 1.4, 1));
    ctx.globalAlpha = 1;
  }
}

// ---------- Silahlar (yerel: sap orijinde, +x silahın ucuna doğru) ----------

const ST = { m: '#d6deec', l: '#ffffff', s: '#8a98b6', d: '#4a5574' };
const WD = { m: '#8a5a32', s: '#5a361c', l: '#b8844c' };
const GD = { m: '#ffd25e', s: '#cf8c22', l: '#fff0a8' };
const WL = '#2a1a33';

function blade(ctx: Ctx, from: number, to: number, w: number, curve = 0): void {
  const p = new Path2D();
  p.moveTo(from, -w / 2);
  p.quadraticCurveTo((from + to) / 2, -w / 2 - curve, to - w * 0.9, -w / 2 - curve * 0.6);
  p.lineTo(to, -curve * 0.4);
  p.lineTo(to - w * 0.9, w / 2 - curve * 0.6);
  p.quadraticCurveTo((from + to) / 2, w / 2 - curve, from, w / 2);
  p.closePath();
  ctx.fillStyle = ST.m;
  ctx.fill(p);
  ctx.save();
  ctx.clip(p);
  ctx.fillStyle = ST.s;
  ctx.fillRect(from, 0 - curve * 0.6, to - from, w);
  ctx.fillStyle = ST.l;
  ctx.fillRect(from + 2, -w / 2 - curve - 1, to - from, w * 0.32 + curve * 0.2);
  ctx.restore();
  ctx.lineWidth = 1.3;
  ctx.strokeStyle = WL;
  ctx.lineJoin = 'round';
  ctx.stroke(p);
  // Metal parlaması: bıçağın üst kenarında küçük yıldız
  sparkle(ctx, from + (to - from) * 0.66, -w * 0.28 - curve * 0.7, Math.min(3, w * 0.5), '#ffffff');
}

/** Küçük metal/toka parlaması: beyaz nokta ve yanında minik ikinci nokta. */
function shine(ctx: Ctx, x: number, y: number, r = 1): void {
  ctx.fillStyle = '#ffffff';
  ctx.fill(ell(x, y, r, r * 0.8));
  ctx.globalAlpha = 0.7;
  ctx.fill(ell(x + r * 1.6, y + r * 1.2, r * 0.45, r * 0.45));
  ctx.globalAlpha = 1;
}

function stick(ctx: Ctx, a: number, b: number, w: number, c: { m: string; s: string; l: string }): void {
  const p = rrect(a, -w / 2, b - a, w, w / 2);
  paint(ctx, p, c.m, c.s, WL, w * 0.35, c.l, 1.2);
}

function drawSword(ctx: Ctx): void {
  stick(ctx, -7, 3, 3.6, WD);
  flat(ctx, ell(-7.5, 0, 2.4, 2.4), GD.m, WL, 1.1);
  blade(ctx, 4, 36, 6);
  ctx.globalAlpha = 0.6;
  strokeLine(ctx, [7, 0, 28, 0], ST.s, 1);
  ctx.globalAlpha = 1;
  paint(ctx, rrect(2, -7.5, 4, 15, 2), GD.m, GD.s, WL, 1.2, GD.l);
  flat(ctx, ell(4, 0, 1.4, 1.4), '#e2344c');
}

function drawAxe(ctx: Ctx): void {
  stick(ctx, -8, 34, 4, WD);
  // Hilal ağız
  const head = blob([22, -2.5, 20, -12, 26, -19, 36, -17, 38, -6, 33, -2.5]);
  paint(ctx, head, ST.m, ST.s, WL, 2, ST.l, 1.3);
  const spike = poly([22, 2, 32, 2, 27, 8]);
  paint(ctx, spike, ST.m, ST.s, WL, 1.2, null, 1.2);
  flat(ctx, rrect(21, -3, 13, 6, 2), GD.m, WL, 1.1);
  ctx.globalAlpha = 0.8;
  strokeCurve(ctx, 27.5, -18, 34, -14, 36.5, -6.5, '#ffffff', 1.2);
  ctx.globalAlpha = 1;
}

function drawSpear(ctx: Ctx): void {
  stick(ctx, -26, 44, 3.6, WD);
  const tip = blob([42, 0, 47, -5, 59, 0, 47, 5]);
  paint(ctx, tip, ST.m, ST.s, WL, 1.5, ST.l, 1.3);
  flat(ctx, rrect(40, -2.8, 4, 5.6, 1.2), GD.m, WL, 1);
  // Kırmızı püskül
  paint(ctx, blob([39, 1, 36, 9, 33, 8, 37, 1]), '#e2344c', '#a01d38', WL, 1, null, 1);
}

/**
 * [staff] Asa: kahramanın boyuna yakın, kalın gövde, altın uç ve bağ (9 Ara 2026, sahibi: "büyücünün elinde asa
 * olsun"; eski 60 tb'lik ince gövde oyun boyunda değnek gibi okunuyordu).
 */
function staffShaft(ctx: Ctx, c: { m: string; s: string; l: string }): void {
  stick(ctx, -40, 34, 4.8, c);
  // Alt uç ve tutamak bağı.
  flat(ctx, rrect(-42, -3, 5, 6, 1.6), GD.m, WL, 1);
  flat(ctx, rrect(-4, -3.1, 7, 6.2, 1.4), GD.s, WL, 1);
  flat(ctx, rrect(29, -3.4, 4.5, 6.8, 1.4), GD.m, WL, 1);
}

function drawFireStaff(ctx: Ctx, glow: boolean): void {
  staffShaft(ctx, WD);
  // Kıvrık baş, ortasında kor küre
  ctx.lineCap = 'round';
  strokeCurve(ctx, 32, -1, 48, -16, 51, 3, WL, 7.4);
  strokeCurve(ctx, 32, -1, 48, -16, 51, 3, WD.m, 4.6);
  if (glow) glowDot(ctx, 42, 0, 22, '#ffb03a', 0.75);
  paint(ctx, ell(42, 0, 7.2, 7.2), '#ff7a2a', '#d23a1a', WL, 2.2, '#ffe08a', 1.4);
  flat(ctx, ell(40, -2.2, 2.2, 2.2), '#fff6d0');
}

function drawFrostStaff(ctx: Ctx, glow: boolean): void {
  staffShaft(ctx, { m: '#b8d0ea', s: '#6a86b0', l: '#eef6ff' });
  if (glow) glowDot(ctx, 43, 0, 22, '#9ae6ff', 0.75);
  paint(ctx, poly([34, 0, 42, -8.5, 56, 0, 42, 8.5]), '#9ae6ff', '#3c9ad8', WL, 2.2, '#e8fbff', 1.4);
  paint(ctx, poly([35, -2.5, 37, -13, 42, -5]), '#c8f4ff', '#5ab4e6', WL, 1.1, null, 1);
  paint(ctx, poly([35, 2.5, 37, 13, 42, 5]), '#c8f4ff', '#5ab4e6', WL, 1.1, null, 1);
  flat(ctx, ell(43, -2, 1.8, 1.8), '#ffffff');
}

function drawHolyStaff(ctx: Ctx, glow: boolean): void {
  staffShaft(ctx, { m: '#fdfcff', s: '#bcb6d8', l: '#ffffff' });
  if (glow) glowDot(ctx, 44, 0, 22, '#fff3a0', 0.8);
  // Altın halka, ortada turkuaz taş, yanlarda kanatçık
  ctx.lineWidth = 5.6;
  ctx.strokeStyle = WL;
  ctx.beginPath(); ctx.ellipse(44, 0, 9.5, 9.5, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.lineWidth = 3.2;
  ctx.strokeStyle = GD.m;
  ctx.stroke();
  paint(ctx, poly([39, 0, 44, -5.5, 49, 0, 44, 5.5]), '#3cc9c0', '#1f8c8a', WL, 1.3, '#b8fff6', 1);
  paint(ctx, blob([35, -5, 31, -15, 38, -10]), '#ffffff', '#c8c2e0', WL, 0.9, null, 1);
  paint(ctx, blob([35, 5, 31, 15, 38, 10]), '#ffffff', '#c8c2e0', WL, 0.9, null, 1);
}

function drawMace(ctx: Ctx, glow: boolean): void {
  stick(ctx, -6, 18, 3.6, WD);
  flat(ctx, ell(-6.5, 0, 2.4, 2.4), GD.m, WL, 1);
  if (glow) glowDot(ctx, 23, 0, 14, '#fff3a0', 0.65);
  // Güneş: ışınlı topuz
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    ctx.save();
    ctx.translate(23, 0);
    ctx.rotate(a);
    paint(ctx, poly([5, -2.4, 10, 0, 5, 2.4]), GD.m, GD.s, WL, 0.8, null, 1);
    ctx.restore();
  }
  paint(ctx, ell(23, 0, 6.4, 6.4), GD.m, GD.s, WL, 2, GD.l, 1.3);
  flat(ctx, ell(23, 0, 2.4, 2.4), '#ff9a3a');
}

function drawDagger(ctx: Ctx): void {
  stick(ctx, -4, 2, 3.2, { m: '#3a2a3a', s: '#20141f', l: '#5a4a5a' });
  blade(ctx, 3, 17, 4.6);
  paint(ctx, rrect(1.5, -5, 3, 10, 1.4), '#3fc4d6', '#1f8090', WL, 0.8, null, 1);
}

function drawSaber(ctx: Ctx): void {
  stick(ctx, -6, 2, 3.4, { m: '#3a2a3a', s: '#20141f', l: '#5a4a5a' });
  blade(ctx, 3, 31, 5.6, 6);
  // Çanak siper
  paint(ctx, blob([0, -5, 4, -6, 5, 6, 0, 6.5, -6, 3]), GD.m, GD.s, WL, 1, GD.l, 1.1);
}

function bowShape(ctx: Ctx, drawn: boolean, tint: { m: string; s: string; l: string }, offset: number, arrow: boolean): void {
  // Yayın ekseni y; uçlar geriye (−x) kıvrılır, kiriş düz ya da gerili.
  const ty = 26;
  const pull = drawn ? -14 : -6.5;
  ctx.save();
  ctx.translate(offset, 0);
  const limb = new Path2D();
  limb.moveTo(-6, -ty);
  limb.bezierCurveTo(4, -ty * 0.6, 4, -6, 1, 0);
  limb.bezierCurveTo(4, 6, 4, ty * 0.6, -6, ty);
  // Kiriş
  ctx.beginPath();
  ctx.moveTo(-6, -ty);
  ctx.lineTo(pull, 0);
  ctx.lineTo(-6, ty);
  ctx.lineWidth = 1;
  ctx.strokeStyle = '#f4ecd8';
  ctx.stroke();
  ctx.lineCap = 'round';
  ctx.lineWidth = 5.2;
  ctx.strokeStyle = WL;
  ctx.stroke(limb);
  ctx.lineWidth = 3;
  ctx.strokeStyle = tint.m;
  ctx.stroke(limb);
  ctx.lineWidth = 1;
  ctx.strokeStyle = tint.l;
  ctx.stroke(shifted(limb, -0.6, -0.4));
  flat(ctx, rrect(-1, -4, 5, 8, 2), '#6a4224', WL, 1);
  if (drawn && arrow) {
    strokeLine(ctx, [pull, 0, 16, 0], WL, 2.8);
    strokeLine(ctx, [pull, 0, 16, 0], '#d8b07a', 1.4);
    paint(ctx, poly([14, -2.8, 21, 0, 14, 2.8]), ST.m, ST.s, WL, 1, null, 1);
    flat(ctx, poly([pull - 1, -3, pull + 5, 0, pull - 1, 3, pull + 1, 0]), '#ff6a5a', WL, 0.8);
  }
  ctx.restore();
}

function drawBow(ctx: Ctx, drawn: boolean): void {
  bowShape(ctx, drawn, WD, 0, true);
}

function drawTwinBow(ctx: Ctx, drawn: boolean): void {
  const tint = { m: '#2fa89a', s: '#1a6a62', l: '#8ff0e0' };
  bowShape(ctx, drawn, tint, -3.5, false);
  bowShape(ctx, drawn, tint, 0, true);
  if (drawn) {
    ctx.save();
    ctx.translate(0, 4.5);
    strokeLine(ctx, [-12, 0, 14, 0], WL, 2.6);
    strokeLine(ctx, [-12, 0, 14, 0], '#d8b07a', 1.2);
    paint(ctx, poly([12, -2.6, 18.5, 0, 12, 2.6]), ST.m, ST.s, WL, 1, null, 1);
    ctx.restore();
  }
}

function drawCrossbow(ctx: Ctx, drawn: boolean): void {
  // Kundak boyunca x; yay ucunda
  paint(ctx, rrect(-10, -3, 26, 6, 2.5), WD.m, WD.s, WL, 1.6, WD.l, 1.2);
  const prod = new Path2D();
  prod.moveTo(10, -15);
  prod.quadraticCurveTo(18, 0, 10, 15);
  ctx.beginPath();
  ctx.moveTo(10, -15);
  ctx.lineTo(drawn ? 2 : 8, 0);
  ctx.lineTo(10, 15);
  ctx.lineWidth = 1;
  ctx.strokeStyle = '#f4ecd8';
  ctx.stroke();
  ctx.lineCap = 'round';
  ctx.lineWidth = 5;
  ctx.strokeStyle = WL;
  ctx.stroke(prod);
  ctx.lineWidth = 3;
  ctx.strokeStyle = ST.s;
  ctx.stroke(prod);
  ctx.lineWidth = 1.1;
  ctx.strokeStyle = ST.l;
  ctx.stroke(shifted(prod, -0.5, 0));
  if (drawn) {
    strokeLine(ctx, [2, 0, 22, 0], WL, 2.8);
    strokeLine(ctx, [2, 0, 22, 0], '#9a7a5a', 1.4);
    paint(ctx, poly([21, -2.6, 26, 0, 21, 2.6]), ST.m, ST.s, WL, 1, null, 1);
  }
  flat(ctx, rrect(-2, 2, 3, 6, 1), '#4a2f1b', WL, 0.9);
}

function drawTome(ctx: Ctx, glow: boolean): void {
  if (glow) glowDot(ctx, 0, -2, 18, '#bfe4ff', 0.7);
  paint(ctx, rrect(-8, -10, 16, 19, 2.5), '#3d5ac8', '#24388a', WL, 2, '#7a98ff', 1.4);
  flat(ctx, rrect(6, -9, 2.6, 17, 1), '#f4ecd8', WL, 0.9);
  flat(ctx, rrect(-8, -10, 3.4, 19, 1.4), '#ffd25e', WL, 1);
  // Şimşek sembolü
  paint(ctx, poly([1, -7, -3.4, 0.5, 0, 0.5, -1.6, 6.5, 4, -1.6, 0.6, -1.6, 2.6, -7]), '#fff07a', '#e0a020', WL, 0.6, null, 0.9);
}

function drawLantern(ctx: Ctx, glow: boolean): void {
  // El üstte, fener aşağıda sallanır
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = WL;
  ctx.beginPath(); ctx.ellipse(0, 1, 3.6, 4, 0, Math.PI, 0); ctx.stroke();
  if (glow) glowDot(ctx, 0, 12, 18, '#ffe9a0', 0.75);
  else glowDot(ctx, 0, 12, 11, '#ffe9a0', 0.45);
  paint(ctx, rrect(-5.5, 4, 11, 3, 1.4), GD.m, GD.s, WL, 1, null, 1.1);
  paint(ctx, rrect(-5, 7, 10, 10, 2.5), '#fff3b0', '#ffc94a', WL, 1.6, '#ffffff', 1.2);
  flat(ctx, ell(0, 12, 2.2, 3), '#ff9a3a');
  flat(ctx, ell(0, 12.6, 1.1, 1.6), '#ffffff');
  paint(ctx, rrect(-6, 17, 12, 3, 1.4), GD.m, GD.s, WL, 1, null, 1.1);
}

function drawShuriken(ctx: Ctx): void {
  const p = new Path2D();
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 - Math.PI / 4;
    const b = a + Math.PI / 4;
    if (i === 0) p.moveTo(Math.cos(a) * 9, Math.sin(a) * 9); else p.lineTo(Math.cos(a) * 9, Math.sin(a) * 9);
    p.lineTo(Math.cos(b) * 3, Math.sin(b) * 3);
  }
  p.closePath();
  paint(ctx, p, ST.m, ST.s, WL, 1.4, ST.l, 1.2);
  flat(ctx, ell(0, 0, 1.8, 1.8), '#2a1a33');
}

function flask(ctx: Ctx, liquid: string, liquidS: string, wisp: string | null): void {
  if (wisp) glowDot(ctx, 0, 2, 12, wisp, 0.45);
  // Asit: yuvarlak dipli balon · ateş: konik (dibi geniş, boynu uzun) — elde iki ayrı siluet.
  const body = wisp
    ? poly([-8, 8, -2.4, -4, -2.4, -11, 2.4, -11, 2.4, -4, 8, 8])
    : blob([-7, 2, -5, -3, -2.2, -5, -2.2, -10, 2.2, -10, 2.2, -5, 5, -3, 7, 2, 5, 7.5, 0, 9, -5, 7.5]);
  ctx.fillStyle = '#e8f6ff';
  ctx.fill(body);
  ctx.save();
  ctx.clip(body);
  ctx.fillStyle = liquid;
  ctx.fillRect(-8, -1, 16, 12);
  ctx.fillStyle = liquidS;
  ctx.fillRect(1, -1, 8, 12);
  ctx.globalAlpha = 0.7;
  ctx.fillStyle = '#ffffff';
  ctx.fill(ell(-3.2, 1.6, 1.4, 2.6));
  ctx.restore();
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = WL;
  ctx.lineJoin = 'round';
  ctx.stroke(body);
  flat(ctx, rrect(-2.8, -14, 5.6, 4, 1.2), '#b8844c', WL, 1);
  if (!inHand) return;
  if (wisp) {
    // Ağızdan tüten küçük alev (yalnız elde; ikon kadrajına sığmaz)
    paint(ctx, blob([-2.4, -14, 0, -21, 2.6, -14.5, 0.4, -13]), '#ffb050', '#e0461e', WL, 1, '#fff0a8', 1);
  } else {
    // Asidin kabarcıkları
    flat(ctx, ell(-1.5, -14.5, 1.3, 1.3), liquid, WL, 0.8);
    flat(ctx, ell(1.8, -17.5, 1, 1), liquid, WL, 0.8);
  }
}

function drawBomb(ctx: Ctx): void {
  // Küçük demir kazan bombası: kulplu, fitilli
  paint(ctx, ell(0, 2, 8.2, 7.6), '#4a4a62', '#26263a', WL, 2.4, '#8a8aa8', 1.4);
  flat(ctx, rrect(-6, -5.5, 12, 3, 1.2), '#6a6a86', WL, 1);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = WL;
  ctx.beginPath(); ctx.ellipse(0, -4, 7, 5, 0, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
  strokeCurve(ctx, 0, -6, 3, -10, 5.5, -11, '#c8a070', 1.6);
  glowDot(ctx, 6, -11.5, 6, '#ffd060', 0.8);
  sparkle(ctx, 6, -11.5, 3.2, '#ffcc4a');
  flat(ctx, ell(-3, -0.5, 1.6, 1.2), '#c8c8e0');
}

export function drawWeapon(ctx: Ctx, kind: WeaponKind, drawn: boolean, glow: boolean): void {
  switch (kind) {
    case 'sword': drawSword(ctx); break;
    case 'axe': drawAxe(ctx); break;
    case 'spear': drawSpear(ctx); break;
    case 'staff_fire': drawFireStaff(ctx, glow); break;
    case 'staff_frost': drawFrostStaff(ctx, glow); break;
    case 'staff_holy': drawHolyStaff(ctx, glow); break;
    case 'mace': drawMace(ctx, glow); break;
    case 'daggers': drawDagger(ctx); break;
    case 'saber': drawSaber(ctx); break;
    case 'bow': drawBow(ctx, drawn); break;
    case 'twin_bow': drawTwinBow(ctx, drawn); break;
    case 'crossbow': drawCrossbow(ctx, drawn); break;
    case 'tome': drawTome(ctx, glow); break;
    case 'lantern': drawLantern(ctx, glow); break;
    case 'shuriken': drawShuriken(ctx); break;
    case 'flask_acid': flask(ctx, '#9cff6a', '#5ac83a', null); break;
    case 'flask_fire': flask(ctx, '#ff8a3c', '#e0461e', '#ffb050'); break;
    case 'bomb': drawBomb(ctx); break;
  }
}

/** Her silah türünün çizimi var mı (doğrulama için). */
export const CHIBI_WEAPON_KINDS: readonly WeaponKind[] = [
  'sword', 'axe', 'spear', 'staff_fire', 'staff_frost', 'staff_holy', 'mace', 'daggers', 'saber',
  'bow', 'twin_bow', 'crossbow', 'tome', 'lantern', 'shuriken', 'flask_acid', 'flask_fire', 'bomb',
];

// ---------- Kalkan ----------

function shield(ctx: Ctx, x: number, y: number, view: HeroView): void {
  const L = LOOKS.warrior;
  ctx.save();
  ctx.translate(x, y);
  if (view === 'side') ctx.scale(0.5, 1);
  const s = blob([0, -12, 10, -10.5, 11, 0, 7, 9, 0, 14, -7, 9, -11, 0, -10, -10.5], true, 0.9);
  if (view === 'back') {
    paint(ctx, s, '#8a6040', '#5a3a24', L.line, 2, '#a87850');
    strokeLine(ctx, [-6, -4, 6, -4], '#3a2416', 2.4);
    strokeLine(ctx, [-6, 4, 6, 4], '#3a2416', 2.4);
  } else {
    paint(ctx, s, W.cape, W.capeS, L.line, 2.6, W.capeL);
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = W.gold;
    ctx.stroke(blob([0, -9.5, 7.8, -8.4, 8.6, 0, 5.4, 7.2, 0, 11, -5.4, 7.2, -8.6, 0, -7.8, -8.4], true, 0.9));
    // Altın arma: küçük taç-yıldız
    paint(ctx, poly([0, -5, 1.6, -1.4, 5, -1, 2.4, 1.4, 3.2, 5, 0, 3, -3.2, 5, -2.4, 1.4, -5, -1, -1.6, -1.4]), W.gold, W.goldS, L.line, 0.8, null, 0.9);
  }
  ctx.restore();
}

// ---------- Poz çözümü ----------

type Grip = {
  wx: number; wy: number; wa: number;
  ox: number; oy: number; oa: number;
  /** Silah gövdenin arkasında. */
  behind: boolean;
  /** Elde nesne görünür. */
  item: boolean;
  drawn: boolean;
  glow: boolean;
  /** İkinci hançer görünür. */
  off: boolean;
};

const G: Grip = { wx: 0, wy: 0, wa: 0, ox: 0, oy: 0, oa: 0, behind: false, item: true, drawn: false, glow: false, off: false };
const PI = Math.PI;

/** Ön görünümde silah eli ekranın solunda (kahramanın sağ eli). Arka görünüm aynası. */
function solveGrip(kind: WeaponKind, p: ChibiPose): Grip {
  const g = G;
  const v = p.view;
  const fam = WEAPON_FAMILY[kind];
  const s = p.step;
  const swing = stride(s);
  const pole = isPolearm(kind);
  const item = isHandItem(kind);
  g.behind = false; g.item = true; g.drawn = false; g.glow = false; g.off = kind === 'daggers';
  // Mirror: arka görünüm öndekinin aynası
  const m = v === 'back' ? -1 : 1;

  // Duruş
  if (v === 'side') {
    g.wx = 5 + swing * 4; g.wy = -25; g.ox = -6 - swing * 4; g.oy = -26;
    if (pole) { g.wx = 14; g.wy = -25; g.wa = -PI / 2 + 0.62; }
    else if (fam === 'shoot') { g.wx = 9; g.wy = -28; g.wa = kind === 'crossbow' ? 0.35 : 0.5; }
    else if (item) { g.wa = 0; }
    else if (kind === 'daggers') { g.wa = 0.25; g.oa = 0.5; }
    else { g.wa = -0.95; }
  } else {
    g.wx = -18 * m; g.wy = -25 - swing * 2 * m; g.ox = 18 * m; g.oy = -25 + swing * 2 * m;
    if (pole) { g.wx = -20 * m; g.wy = -26; g.wa = -PI / 2 - 0.3 * m; }
    else if (fam === 'shoot') { g.wx = -19 * m; g.wy = -27; g.wa = kind === 'crossbow' ? (m > 0 ? PI - 0.5 : 0.5) : (m > 0 ? PI : 0); }
    else if (item) { g.wa = 0; }
    else if (kind === 'daggers') { g.wa = m > 0 ? 2.3 : 0.84; g.oa = m > 0 ? 0.84 : 2.3; }
    else { g.wa = m > 0 ? -2.15 : -0.99; }
  }

  if (p.act === 4 && (p.pulse & CAST_GATHER) !== 0) {
    // [skill-fx] Hazırlık: eller göğüste toplanır, silah aşağı-öne; güç avuçta birikir.
    g.glow = true;
    if (v === 'side') { g.wx = 10; g.wy = -30; g.ox = 6; g.oy = -33; }
    else { g.wx = -9 * m; g.wy = -31; g.ox = 9 * m; g.oy = -33; }
    if (!item && fam !== 'shoot') g.wa = v === 'side' ? 0.55 : (m > 0 ? 2.1 : 1.04);
    if (kind === 'daggers') g.oa = v === 'side' ? 0.7 : (m > 0 ? 1.0 : 2.1);
    return g;
  }
  if (p.act === 4 && (p.pulse & CAST_THRUST) !== 0) {
    // [skill-fx] İkinci yetenek: silah eli nişana uzanır (atış / itiş), öbür el dengede geride.
    g.glow = true;
    if (v === 'side') { g.wx = 26; g.wy = -36; g.ox = -8; g.oy = -40; }
    else { g.wx = -14 * m; g.wy = -36; g.ox = 20 * m; g.oy = -44; }
    if (!item && fam !== 'shoot') g.wa = v === 'side' ? -0.15 : (m > 0 ? -2.5 : -0.64);
    if (fam === 'shoot') g.wa = v === 'side' ? 0 : -PI / 2;
    if (kind === 'daggers') g.oa = v === 'side' ? 0.3 : -PI / 2 - 0.4 * m;
    return g;
  }
  if (p.act === 4) {
    // Yetenek: silah yukarı, öbür el havada
    g.glow = true;
    if (v === 'side') { g.wx = 14; g.wy = -48; g.ox = 6; g.oy = -46; }
    else { g.wx = -20 * m; g.wy = -50; g.ox = 19 * m; g.oy = -50; }
    if (!item && fam !== 'shoot') g.wa = -PI / 2 + (v === 'side' ? 0.55 : -0.3 * m);
    if (fam === 'shoot') g.wa = -PI / 2;
    if (kind === 'daggers') g.oa = -PI / 2 - 0.3 * m;
    return g;
  }
  if (p.act === ACT_WAVE) {
    // Selam: boştaki el başın yanında sallanır, silah yerinde.
    const w = WAVE_X[p.pulse & 3];
    if (v === 'side') { g.ox = 8 + w * 0.5; g.oy = -60; }
    else { g.ox = (30 + w) * m; g.oy = -57 - Math.abs(w) * 0.5; }
    if (kind === 'daggers') g.oa = -PI / 2 + w * 0.08 * m;
    return g;
  }
  if (p.act === ACT_DIVE) {
    // Takla başlangıcı: iki el öne uzanır, silah gövdeye yaslanır.
    if (v === 'side') { g.wx = 16; g.wy = -30; g.ox = 12; g.oy = -27; g.wa = fam === 'shoot' ? 0.3 : 0.1; }
    else { g.wx = -11 * m; g.wy = -21; g.ox = 11 * m; g.oy = -21; }
    if (kind === 'daggers') g.oa = g.wa;
    return g;
  }
  if (p.act === ACT_LAND) {
    // İniş: eller dengede, yana açık.
    if (v === 'side') { g.wx = 12; g.wy = -22; g.ox = -10; g.oy = -30; }
    else { g.wx = -21 * m; g.wy = -22; g.ox = 21 * m; g.oy = -22; }
    return g;
  }
  if (p.act === ACT_HURT) {
    // İrkilme: silah eli aşağı-geri savrulur, boştaki el yüzün önünde.
    if (v === 'side') {
      g.wx = -7; g.wy = -23; g.ox = 9; g.oy = -47;
      if (!item && fam !== 'shoot') g.wa = pole ? -PI / 2 - 0.5 : 2.3;
      if (kind === 'daggers') g.oa = -2.2;
    } else {
      g.wx = -22 * m; g.wy = -22; g.ox = 8 * m; g.oy = -45;
      if (!item && fam !== 'shoot' && !pole) g.wa = m > 0 ? 2.45 : 0.69;
      if (kind === 'daggers') g.oa = -PI / 2 - 0.5 * m;
    }
    return g;
  }
  if (p.act === ACT_CHEER) {
    // Zafer: iki el başın iki yanında havada, silah yukarı; tek karede el biraz daha yüksek.
    const hop = p.pulse & 1;
    // Yanda yumruk yüzün önünde, çenenin altından ileri-yukarı kalkar (yüzü örtmez);
    // boştaki el başın arkasından görünür.
    if (v === 'side') { g.wx = item ? 33 : 31; g.wy = (item ? -47 : -51) - hop * 3; g.ox = -20; g.oy = -66 - hop * 2; }
    else { g.wx = -30 * m; g.wy = -57 - hop * 3; g.ox = 30 * m; g.oy = -57 + hop * 2; }
    if (!item && fam !== 'shoot') g.wa = -PI / 2 + (v === 'side' ? 0.35 : -0.35 * m);
    if (fam === 'shoot') g.wa = v === 'side' ? -0.35 : -PI / 2 - 0.2 * m;
    if (kind === 'daggers') g.oa = -PI / 2 + 0.35 * m;
    return g;
  }
  if (p.act === 0) return g;

  const a = p.act - 1;
  // Ters vuruş (zincirin ikinci adımı): aşağıdan yukarı kalkan yay.
  const rev = (p.pulse & 1) === 1;
  if (fam === 'swing' && rev) {
    if (v === 'side') {
      g.wx = [-6, 18, 6][a]; g.wy = [-20, -40, -60][a]; g.wa = [2.3, -0.55, -1.9][a];
      g.ox = [4, -6, -4][a]; g.oy = [-30, -28, -30][a];
      if (kind === 'daggers') g.oa = [1.8, 0.0, -1.2][a];
    } else if (v === 'front') {
      g.wx = [14, -4, -18][a]; g.wy = [-21, -36, -56][a]; g.wa = [1.4, -0.3, -1.9][a];
      g.ox = [17, 18, 17][a]; g.oy = [-32, -27, -25][a];
      if (kind === 'daggers') g.oa = [1.6, -0.2, -1.4][a];
    } else {
      g.wx = [-8, 12, 18][a]; g.wy = [-28, -46, -54][a]; g.wa = [2.4, -0.8, -1.6][a];
      g.behind = a >= 1;
      if (kind === 'daggers') g.oa = [2.2, -1.2, -1.9][a];
    }
  } else if (fam === 'swing') {
    if (v === 'side') {
      g.wx = [-8, 17, 13][a]; g.wy = [-55, -33, -20][a]; g.wa = [-2.3, -0.05, 1.0][a];
      g.ox = [4, -6, -6][a]; g.oy = [-33, -28, -26][a];
      if (kind === 'daggers') g.oa = [-1.6, 0.2, 0.6][a];
    } else if (v === 'front') {
      g.wx = [-17, -6, 10][a]; g.wy = [-55, -28, -21][a]; g.wa = [-1.95, 0.55, 1.25][a];
      g.ox = [17, 18, 17][a]; g.oy = [-32, -27, -25][a];
      if (kind === 'daggers') g.oa = [-1.2, 0.7, 1.4][a];
    } else {
      g.wx = [18, 14, -6][a]; g.wy = [-30, -57, -52][a]; g.wa = [0.45, -1.4, -2.4][a];
      g.behind = a >= 1;
      if (kind === 'daggers') g.oa = [2.6, -1.8, -0.8][a];
    }
  } else if (fam === 'thrust') {
    if (v === 'side') {
      // Ters adım: alçaktan yukarı doğru dürtüş.
      g.wx = [-6, 17, 9][a]; g.wy = rev ? [-24, -36, -32][a] : -31; g.wa = rev ? [0.25, -0.2, -0.1][a] : 0;
      g.ox = [3, 24, 16][a]; g.oy = rev ? g.wy : -31;
    } else if (v === 'front') {
      g.wx = -14; g.wy = [-44, -22, -32][a]; g.wa = PI / 2 - 0.12;
    } else {
      g.wx = 14; g.wy = [-22, -48, -36][a]; g.wa = -PI / 2; g.behind = true;
    }
  } else if (fam === 'cast') {
    g.glow = a >= 1;
    if (v === 'side') {
      g.wx = [4, 14, 8][a]; g.wy = [-30, -46, -32][a];
      if (!item) g.wa = [-PI / 2, -1.05, -1.35][a];
      if (a === 1) { g.ox = 10; g.oy = -40; }
    } else {
      g.wx = -17 * m; g.wy = [-32, -50, -34][a];
      if (!item) g.wa = -PI / 2 - (a === 1 ? 0.4 : 0.3) * m;
      if (a === 1) { g.ox = 15 * m; g.oy = -42; }
    }
  } else if (fam === 'shoot') {
    g.drawn = a === 0;
    if (v === 'side') {
      g.wx = 17; g.wy = -34; g.wa = 0;
      g.ox = a === 0 ? 2 : a === 1 ? -4 : 6; g.oy = a === 0 ? -34 : -36;
    } else if (v === 'front') {
      g.wx = -2; g.wy = -30; g.wa = PI / 2;
      g.ox = a === 0 ? 4 : 14; g.oy = a === 0 ? -38 : -30;
    } else {
      g.wx = 10; g.wy = -42; g.wa = -PI / 2;
      g.ox = a === 0 ? 10 : 16; g.oy = a === 0 ? -32 : -30;
    }
  } else {
    g.item = a === 0;
    if (v === 'side') { g.wx = [-8, 18, 12][a]; g.wy = [-56, -36, -26][a]; }
    else if (v === 'front') { g.wx = [-17, -6, -14][a]; g.wy = [-56, -24, -27][a]; }
    else { g.wx = [16, 14, 14][a]; g.wy = [-30, -56, -40][a]; g.behind = a >= 1; }
  }
  return g;
}

const HAND_ITEM_SCALE = 1.2;
/** Silah kahramanın elinde çiziliyor (ikonda değil): elde ek ayrıntılar. */
let inHand = false;

function weaponAt(ctx: Ctx, kind: WeaponKind, x: number, y: number, angle: number, g: Grip): void {
  ctx.save();
  ctx.translate(x, y);
  if (isHandItem(kind)) {
    // Nesne elde, dik durur; fener elden sarkar. Oyun boyunda okunsun diye biraz iri.
    const dy = kind === 'lantern' ? -1 : kind === 'tome' ? -2 : -6;
    ctx.translate(0, dy);
    ctx.scale(HAND_ITEM_SCALE, HAND_ITEM_SCALE);
  } else {
    ctx.rotate(angle);
  }
  inHand = true;
  drawWeapon(ctx, kind, g.drawn, g.glow);
  inHand = false;
  ctx.restore();
}

// ---------- Figür ----------

/**
 * Bir kareyi tasarım birimlerinde çizer. ctx: orijin ayak ortasında, 1 birim
 * = 1 tb; yan görünüm sağa bakar.
 */
export function drawChibi(ctx: Ctx, cls: PlayerClass, kind: WeaponKind, p: ChibiPose): void {
  const L = LOOKS[cls];
  const art = ART[cls];
  const v = p.view;
  const g = solveGrip(kind, p);
  const showW = !p.noWeapon;
  // Selam ve zaferde boştaki kol başın önüne biner (baştan sonra çizilir).
  const waving = p.act === ACT_WAVE || p.act === ACT_CHEER;
  const sideCheer = p.act === ACT_CHEER && v === 'side';
  // Selamda / zaferde kalkan sırta asılır; el boş kalsın.
  const shielded = cls === 'warrior' && kind === 'sword' && showW && !waving;
  const wide = L.robe;
  const lean = v === 'side' ? (p.act === 1 ? -0.08 : p.act === 2 ? 0.14 : p.act === 3 ? 0.07 : p.act === ACT_HURT ? -0.16 : 0) + p.lean : 0;
  const headDx = v === 'side' ? (p.act === 2 ? 2 : p.act === 1 ? -1.5 : p.act === ACT_HURT ? -2.5 : 0) : 0;
  // İrkilmede baş geriye atılır ve hafif yana yatar.
  const headDy = p.act === 2 ? 1 : p.act === ACT_HURT ? -1.5 : 0;
  const headTilt = p.act === ACT_HURT ? (v === 'side' ? -0.12 : 0.1) : p.act === ACT_CHEER && v !== 'side' ? -0.05 * ((p.pulse & 1) * 2 - 1) : 0;

  // Üst gövde dönüşümü: kalça çevresinde eğilme + nefes
  const upper = (): void => {
    ctx.translate(0, HIP_Y + p.bob);
    ctx.rotate(lean);
    ctx.scale(1, p.breath);
    ctx.translate(0, -HIP_Y);
  };

  const weaponMain = (): void => {
    if (!showW || !g.item) return;
    weaponAt(ctx, kind, g.wx, g.wy, g.wa, g);
  };
  const weaponOff = (): void => {
    if (!showW || !g.off) return;
    weaponAt(ctx, kind, g.ox, g.oy, g.oa, g);
  };

  const sW = v === 'side' ? 1 : v === 'front' ? -13 : 13;
  const sO = v === 'side' ? -3 : v === 'front' ? 13 : -13;
  const armW = (dark: boolean): void => arm(ctx, L, sW, SHOULDER_Y + 3, g.wx, g.wy, dark, wide);
  const armO = (dark: boolean): void => arm(ctx, L, sO, SHOULDER_Y + 3, g.ox, g.oy, dark, wide);

  const head = (): void => {
    ctx.save();
    ctx.translate(headDx, HEAD_Y + headDy);
    if (headTilt !== 0) ctx.rotate(headTilt);
    hairView = v;
    art.hairBack(ctx, p);
    headSkin(ctx, L, v, art.ear === true);
    if (v === 'front') faceFront(ctx, L, p.face, art.mask === true);
    else if (v === 'side') faceSide(ctx, L, p.face, art.mask === true);
    art.hairFront(ctx, p);
    drawAccessory(ctx, cls, v);
    // Acı ve eforda şakakta ter damlası (saçın üstünde, okunsun diye)
    if ((p.face === FACE.hurt || p.face === FACE.focus) && v !== 'back') sweatDrop(ctx, v === 'side' ? 4 : 22, -4);
    if (v === 'front') browsFront(ctx, p.face);
    else if (v === 'side') browsSide(ctx, p.face);
    ctx.restore();
  };

  // 1) Gövdenin arkasında kalanlar
  ctx.save();
  upper();
  if (v === 'back' && g.behind) { weaponMain(); }
  if (v === 'back') weaponOff();
  art.behind(ctx, p);
  if (v === 'side') {
    weaponOff();
    armO(true);
    if (shielded) shield(ctx, g.ox - 2, g.oy - 2, 'side');
  }
  if (v === 'back') { armO(false); }
  ctx.restore();

  // 2) Bacaklar
  if (L.robe) robeFeet(ctx, L, p);
  else legs(ctx, L, p);
  // Etek / tunik altında bacakların üstü gölgede kalır
  occlude(ctx, 0, HIP_Y + 2.5, 14, 5, 0.3);

  // 3) Gövde, kollar, baş
  ctx.save();
  upper();
  art.torso(ctx, p);
  if (v === 'front' && !waving) armO(false);
  if (v === 'back') armW(false);
  if (art.over) art.over(ctx, p);
  if (v === 'back' && shielded) shield(ctx, g.ox, g.oy - 1, 'back');
  if (v === 'front' && shielded) shield(ctx, g.ox + 1, g.oy - 1, 'front');
  if (v === 'front' && !waving) { weaponOff(); if (g.off) hand(ctx, L, g.ox, g.oy); }
  // Başın boyna ve omuzlara düşürdüğü gölge
  occlude(ctx, headDx, SHOULDER_Y + 1.5, 15, 5.5, 0.32);
  // Yandan zaferde kol başın altından geçer: baştan önce çizilir, yüzü hiç örtmez.
  if (sideCheer) { armW(false); weaponMain(); hand(ctx, L, g.wx, g.wy); }
  ctx.restore();

  ctx.save();
  ctx.translate(0, p.bob * 1.1);
  if (v === 'side') { ctx.translate(lean * 22, 0); }
  head();
  ctx.restore();

  // 4) Silah ve silah eli en üstte
  ctx.save();
  upper();
  if ((v !== 'back' || !g.behind) && !sideCheer) {
    if (v !== 'back') armW(false);
    weaponMain();
    hand(ctx, L, g.wx, g.wy);
  }
  if (p.act === 4 && v === 'side') hand(ctx, L, g.ox, g.oy);
  if (waving && v === 'front') { armO(false); weaponOff(); if (g.off) hand(ctx, L, g.ox, g.oy); }
  ctx.restore();
}

/** Yumuşak ortam gölgesi: yalnız zaten boyalı piksellerin üstüne düşer. */
function occlude(ctx: Ctx, x: number, y: number, rx: number, ry: number, a: number): void {
  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';
  const g = ctx.createRadialGradient(x, y, 0, x, y, rx);
  g.addColorStop(0, `rgba(30, 16, 50, ${a})`);
  g.addColorStop(0.6, `rgba(30, 16, 50, ${a * 0.7})`);
  g.addColorStop(1, 'rgba(30, 16, 50, 0)');
  ctx.fillStyle = g;
  ctx.translate(x, y);
  ctx.scale(1, ry / rx);
  ctx.translate(-x, -y);
  ctx.fill(ell(x, y, rx, rx));
  ctx.restore();
}

// ---------- Efektler (konturdan sonra) ----------

function arc(ctx: Ctx, cx: number, cy: number, r: number, a0: number, a1: number, color: string): void {
  // Ortası kalın, uçları incelen hilal: dış yay r, iç yay merkezi ortaya doğru kaydırılmış.
  const ccw = a1 < a0;
  const mid = (a0 + a1) / 2;
  const t = 9;
  const ox = -Math.cos(mid) * t, oy = -Math.sin(mid) * t;
  const p = new Path2D();
  p.arc(cx, cy, r, a0, a1, ccw);
  p.arc(cx + ox, cy + oy, r - 1, a1, a0, !ccw);
  p.closePath();
  const g = ctx.createLinearGradient(cx + Math.cos(a0) * r, cy + Math.sin(a0) * r, cx + Math.cos(a1) * r, cy + Math.sin(a1) * r);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(0.55, color);
  g.addColorStop(1, '#ffffff');
  ctx.globalAlpha = 0.8;
  ctx.fillStyle = g;
  ctx.fill(p);
  ctx.globalAlpha = 1;
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(cx, cy, r, a0 + (a1 - a0) * 0.4, a1, ccw);
  ctx.stroke();
}

const SPARK_X = [-30, 28, -20, 33, -36, 19, 2, -9] as const;
const SPARK_Y = [-56, -70, -88, -44, -32, -94, -106, -22] as const;

export function drawChibiFx(ctx: Ctx, cls: PlayerClass, kind: WeaponKind, p: ChibiPose): void {
  const tint = LOOKS[cls].spark;
  const v = p.view;
  if (p.act === 2 && !p.noWeapon) {
    const fam = WEAPON_FAMILY[kind];
    if (fam === 'swing' && (p.pulse & 1) === 1) {
      if (v === 'side') arc(ctx, 6, -36, 36, 1.2, -1.45, tint);
      else if (v === 'front') arc(ctx, 0, -32, 30, 0.6, -2.6, tint);
      else arc(ctx, 2, -44, 34, -2.0, 0.6, tint);
    } else if (fam === 'swing') {
      if (v === 'side') arc(ctx, 6, -34, 36, -1.5, 1.15, tint);
      else if (v === 'front') arc(ctx, 0, -28, 30, 3.75, 0.35, tint);
      else arc(ctx, 2, -46, 34, 0.5, -2.0, tint);
    } else if (fam === 'thrust') {
      const g = solveGrip(kind, p);
      ctx.save();
      ctx.translate(g.wx, g.wy);
      ctx.rotate(g.wa);
      for (let i = 0; i < 3; i++) {
        ctx.globalAlpha = 0.5 + i * 0.15;
        strokeLine(ctx, [44 + i * 6, -7 + i * 7, 66 + i * 4, -7 + i * 7], i === 1 ? '#ffffff' : tint, 2);
      }
      ctx.globalAlpha = 1;
      ctx.restore();
    }
  }
  if (p.act === ACT_CHEER && p.pulse >= 2) {
    // Seviye atlama: altın yıldızlar başın çevresinde yükselir.
    const rise = (p.pulse & 1) * 6;
    for (let k = 0; k < SPARK_X.length; k++) {
      if (((k + p.pulse) % 3) === 0) continue;
      glowDot(ctx, SPARK_X[k] * 1.1, SPARK_Y[k] - rise, 7, '#ffe27a', 0.5);
      sparkle(ctx, SPARK_X[k] * 1.1, SPARK_Y[k] - rise, k & 1 ? 5.4 : 3.8, k & 1 ? '#fff4c0' : '#ffd25e');
    }
  }
  if (p.act === 4 && (p.pulse & (CAST_GATHER | CAST_THRUST)) !== 0) {
    // [skill-fx] Hazırlıkta avuçta biriken ışık; itişte silah ucunda patlayan parıltı.
    const g = solveGrip(kind, p);
    const gather = (p.pulse & CAST_GATHER) !== 0;
    const hx = gather ? (g.wx + g.ox) / 2 : g.wx + (v === 'side' ? 10 : 0);
    const hy = gather ? (g.wy + g.oy) / 2 : g.wy - (v === 'side' ? 2 : 8);
    glowDot(ctx, hx, hy, gather ? 13 : 16, tint, gather ? 0.6 : 0.7);
    glowDot(ctx, hx, hy, gather ? 6 : 8, '#ffffff', 0.85);
    sparkle(ctx, hx, hy, gather ? 6 : 9, '#ffffff');
    for (let k = 0; k < 4; k++) {
      const a = k * PI / 2 + (gather ? 0.4 : 0);
      sparkle(ctx, hx + Math.cos(a) * (gather ? 15 : 20), hy + Math.sin(a) * (gather ? 15 : 20), 3.2, tint);
    }
  } else if (p.act === 4) {
    for (let k = 0; k < SPARK_X.length; k++) {
      if (((k + p.pulse) & 1) === 0) continue;
      glowDot(ctx, SPARK_X[k], SPARK_Y[k] - p.pulse * 3, 7, tint, 0.5);
      sparkle(ctx, SPARK_X[k], SPARK_Y[k] - p.pulse * 3, 5, tint);
    }
  }
}

// ---------- Takla ve yere serilme ----------

/** Takla topunun merkezi (yerden, tb) ve ölçeği. */
export const TUCK_Y = 30;
const TUCK_S = 1.32;

/**
 * Toplanmış takla topu; merkez (0, -TUCK_Y), yan görünümde sağa yuvarlanır.
 * Baş küçültülüp öne-aşağı gömülür; sırt (pelerin / cübbe) topun üst
 * yarısını, dizler ve iki çizme alt-ön yarısını, kollar dizleri sarar —
 * top "dönen bir baş" değil, kıvrılmış bir beden gibi okunsun.
 */
export function drawChibiTuck(ctx: Ctx, cls: PlayerClass, view: HeroView): void {
  const L = LOOKS[cls];
  const art = ART[cls];
  const pose = newPose();
  pose.view = view === 'back' ? 'back' : 'side';
  pose.face = FACE.blink;
  ctx.save();
  // Top ayakta duran figürün gövde+baş kütlesine yakın boyda: takla boyunca küçülüp büyümesin.
  ctx.translate(0, -TUCK_Y);
  ctx.scale(TUCK_S, TUCK_S);
  // Uzak çizme (sırtın arkasından görünen)
  paint(ctx, blob([0, 13, 2, 7, 10, 7, 13, 12, 7, 15]), L.bootS, mix(L.bootS, '#000000', 0.3), L.line, 1.6);
  // Sırt: topun büyük, yuvarlak kütlesi
  const back = blob([-19, 4, -16, -10, -6, -17, 6, -15, 14, -6, 15, 6, 8, 15, -4, 18, -15, 14]);
  paint(ctx, back, L.back, L.backS, L.line, 3.2);
  ctx.save();
  ctx.clip(back);
  ctx.globalAlpha = 0.5;
  strokeCurve(ctx, -14, -8, -18, 4, -10, 15, L.backS, 1.6);
  strokeCurve(ctx, -6, -14, -12, 2, -2, 17, L.backS, 1.3);
  ctx.globalAlpha = 0.6;
  ctx.lineWidth = 2.6;
  ctx.strokeStyle = mix(L.back, '#ffffff', 0.45);
  ctx.beginPath(); ctx.arc(-2, 2, 15, PI * 1.08, PI * 1.45); ctx.stroke();
  ctx.restore();
  // Baş: göğse gömülü, öne-aşağı
  ctx.save();
  ctx.translate(5, -6);
  ctx.rotate(0.35);
  ctx.scale(0.68, 0.68);
  hairView = pose.view;
  art.hairBack(ctx, pose);
  headSkin(ctx, L, pose.view, art.ear === true);
  if (pose.view === 'side') faceSide(ctx, L, FACE.blink, art.mask === true);
  art.hairFront(ctx, pose);
  ctx.restore();
  // Diz ve yakın çizme önde
  paint(ctx, ell(10, 8, 7.5, 6.5, -0.4), L.robe ? L.back : L.pant, L.robe ? L.backS : L.pantS, L.line, 2);
  const boot = blob([7, 15, 9, 9, 17, 8, 21, 13, 14, 17]);
  paint(ctx, boot, L.boot, L.bootS, null, 2, L.bootL);
  soleAndShine(ctx, boot, L, 14, 17, false, 17);
  // Kol dizleri sarar
  strokeCurve(ctx, -6, 2, 2, 14, 13, 6, L.line, 8 + LW * 2);
  strokeCurve(ctx, -6, 2, 2, 14, 13, 6, L.sleeve, 8);
  hand(ctx, L, 13, 6);
  ctx.restore();
}

/** Takla izi: topun arkasında iki hız yayı (konturdan sonra). `dir` 0 yana, 1 aşağı, -1 yukarı. */
export function drawChibiRollFx(ctx: Ctx, cls: PlayerClass, dir: number, phase: number): void {
  const tint = LOOKS[cls].spark;
  const base = dir === 0 ? PI * 0.62 : dir > 0 ? PI * 1.18 : PI * 0.18;
  const len = phase === 2 ? 0.62 : 0.5;
  for (let i = 0; i < 2; i++) {
    const r = 34 + i * 8;
    const a0 = base + i * 0.08, a1 = a0 + PI * (len - i * 0.12);
    const p = new Path2D();
    p.arc(0, -TUCK_Y, r, a0, a1);
    p.arc(0, -TUCK_Y, r - 3.6 + i, a1, a0, true);
    p.closePath();
    const g = ctx.createLinearGradient(Math.cos(a0) * r, -TUCK_Y + Math.sin(a0) * r, Math.cos(a1) * r, -TUCK_Y + Math.sin(a1) * r);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.6, tint);
    g.addColorStop(1, '#ffffff');
    ctx.globalAlpha = 0.75 - i * 0.25;
    ctx.fillStyle = g;
    ctx.fill(p);
  }
  // Yerden kalkan toz
  ctx.globalAlpha = 0.5;
  ctx.fillStyle = '#e8dcc8';
  const dx = dir === 0 ? -1 : 0;
  ctx.fill(ell(-20 * (dx || 0.6), -3, 5, 3));
  ctx.fill(ell(-27 * (dx || -0.6), -6, 3.4, 2.2));
  ctx.globalAlpha = 1;
}

export function drawChibiDowned(ctx: Ctx, cls: PlayerClass, kind: WeaponKind): void {
  const pose = newPose();
  pose.view = 'side';
  pose.face = FACE.ko;
  pose.noWeapon = true;
  ctx.save();
  // Sırtüstü yatar: yan görünüm saat yönünün tersine çeyrek tur
  ctx.translate(56, -15);
  ctx.rotate(-PI / 2);
  drawChibi(ctx, cls, kind, pose);
  ctx.restore();
  // Başın üstünde dönen iki yıldız (sersemlik)
  sparkle(ctx, -22, -46, 4.2, '#ffe27a');
  sparkle(ctx, -4, -50, 3.2, '#fff4c0');
  // Silah gövdeden ayrı, önde yerde: bacakların altında (ekranda önde), başa binmez.
  ctx.save();
  const item = isHandItem(kind);
  ctx.translate(item ? 72 : kind === 'spear' ? 22 : 16, item ? -4 : 9);
  if (!item) ctx.rotate(WEAPON_FAMILY[kind] === 'shoot' ? PI / 2 - 0.15 : -0.08);
  ctx.scale(0.9, 0.9);
  drawWeapon(ctx, kind, false, false);
  ctx.restore();
}

/**
 * Doğrulama (tuval gerektirmez, `check:classes` çalıştırır): her sınıfın
 * paleti ve çizim parçaları var mı, renkler geçerli mi, her silah türünün
 * çizimi var mı. Çizimin kendisi `scripts/hero-sheet.mjs` ile görülür.
 */
export function validateChibi(classes: readonly PlayerClass[] = Object.keys(ART) as PlayerClass[]): string[] {
  const problems: string[] = [];
  for (const c of classes) {
    const L = LOOKS[c];
    if (!L || !ART[c]) { problems.push(`${c}: chibi çizimi yok (ChibiHero.ts → LOOKS / ART)`); continue; }
    for (const [k, val] of Object.entries(L)) {
      if (typeof val === 'string' && val !== '' && !/^#[0-9a-f]{6}$/i.test(val)) problems.push(`${c}.${k}: renk değil (${val})`);
    }
    if (!ART[c].hairBack || !ART[c].hairFront || !ART[c].torso || !ART[c].behind) problems.push(`${c}: çizim parçası eksik`);
  }
  for (const k of Object.keys(WEAPON_FAMILY) as WeaponKind[]) {
    if (!CHIBI_WEAPON_KINDS.includes(k)) problems.push(`silah çizimi yok: ${k}`);
  }
  // Görünümler: her kimliğin bir çizimi var, renkler geçerli, palet anahtarları sınıfınkiler.
  for (const c of classes) {
    const list = SKINS[c];
    if (!list) continue;
    if (list.length !== CLASS_COSMETICS[c].length) problems.push(`${c}: ${CLASS_COSMETICS[c].length} görünüm tanımlı, ${list.length} çizim var (ChibiHero.ts → SKINS)`);
    if (list.length > MAX_COSMETICS_PER_CLASS) problems.push(`${c}: görünüm sayısı önbellek sınırını aşıyor`);
    list.forEach((sk, i) => {
      for (const [k, val] of Object.entries(sk.look ?? {})) {
        if (!(k in BASE_LOOK[c])) problems.push(`${c} görünüm ${i}: bilinmeyen alan ${k}`);
        if (typeof val === 'string' && !/^#[0-9a-f]{6}$/i.test(val)) problems.push(`${c} görünüm ${i}.${k}: renk değil (${val})`);
      }
      for (const [k, val] of Object.entries(sk.art ?? {})) {
        if (!(k in BASE_PAL[c])) problems.push(`${c} görünüm ${i}: sınıf paletinde olmayan renk ${k}`);
        if (!/^#[0-9a-f]{6}$/i.test(val)) problems.push(`${c} görünüm ${i}.${k}: renk değil (${val})`);
      }
    });
  }
  return problems;
}
