// ==========================================
// Dungeon Mates — Kahraman sprite'ları (vektör chibi, pişirilmiş)
//
// Altı sınıfın figürü `ChibiHero.ts` içinde canvas yollarıyla çizilir; bu
// dosya o çizimi bitmap'e pişirir, önbellekte tutar ve oyun döngüsüne tek bir
// `drawImage` olarak verir.
//
// Sözleşme:
//   - (x, y) varlığın 16×16 karosunun sol üst köşesidir; ayaklar karonun
//     altında, figür yukarı taşar. Vuruş kutusu ve oynanış değişmez.
//   - Her kare (sınıf × silah × yön × eylem × faz × vuruş parlaması ×
//     yoğunluk) bir kez pişirilir: dış kontur, kenar ışığı ve efektler o anda
//     eklenir, boş kenarlar kırpılır. Kare başına yalnız `drawImage` çalışır;
//     anahtar sayıdır, dize üretilmez, döngüde nesne yaratılmaz.
//   - Pişirme yoğunluğu (`setHeroDensity`) çizilecek tuvalin cihaz pikseli /
//     mantıksal piksel oranıdır: oyun her karede kendi ölçeğini bildirir,
//     landing tuvalleri kendininkini. Kare o yoğunlukta pişer, yumuşatma açık
//     çizilir; 1×'ten 3×'e ve landing'in büyük vitrinine kadar net kalır.
//   - Önbellek piksel bütçesiyle sınırlı iki LRU'dur (oyun boyları ve büyük
//     vitrin boyları ayrı); yalnız kullanılan sınıf/kare pişer.
//   - Sol görünüm sağın aynasıdır ama ışık aynalanmaz: kontur ve kenar ışığı
//     aynadan sonra hesaplanır.
//   - Görünüm (kozmetik, `shared/cosmetics.ts`) anahtarın parçasıdır: sınıf
//     içindeki sırası `setHeroSkin` ile (oyuncu başına, çizmeden önce) ya da
//     `getHeroFrame(…, skin)` ile verilir; 0 varsayılan.
//   - Poz adları `heroPose(kind, t)` ile eylem + faza çevrilir (saldırı
//     zinciri adımları, irkilme, zafer, seviye, diriliş); eski sayısal
//     `HERO_ACTION` çağrıları aynen çalışır.
// ==========================================

import type { Direction, PlayerClass } from '../../../shared/types';
import { CLASS_ORDER, WEAPONS, resolveWeapon, type WeaponKind } from '../../../shared/types';
import { MAX_COSMETICS_PER_CLASS } from '../../../shared/cosmetics';
import {
  ACT_CHEER, ACT_DIVE, ACT_HURT, ACT_LAND, ACT_WAVE, CAST_GATHER, CAST_THRUST, FACE, TUCK_Y, applyChibiSkin, drawChibi, drawChibiDowned, drawChibiFx,
  drawChibiRollFx, drawChibiTuck, newPose, type HeroView,
} from './ChibiHero';

type Ctx = CanvasRenderingContext2D;

/** Pişirilen hücre (mantıksal px) ve karonun hücre içindeki yeri. */
export const HERO_CELL = 84;
export const HERO_OX = 34;
export const HERO_OY = 52;
/** Ayak tabanından saçın tepesine figür boyu (şapka ve tüy hariç), mantıksal px. */
export const HERO_HEIGHT = 36;
/** Figürün karo üstünden yukarı taşan yüksekliği (isim etiketi, can çubuğu için). */
export const HERO_HEAD_ROOM = 24;

/** Mantıksal px / tasarım birimi. ChibiHero figürü ~100 tb boyundadır. */
const DU = HERO_HEIGHT / 100;
/** Ayak ortasının hücre içindeki yeri. */
const FX = HERO_OX + 8;
const FY = HERO_OY + 16;

export const HERO_ACTION = {
  idle: 0, walk: 1, attack: 2, cast: 3, dodge: 4, downed: 5,
  /** Vitrin ve menüler: boştaki el sallanır (faz 0..3). Oyunda kullanılmaz. */
  wave: 6,
  /** Vuruş yeme: 0 irkilme, 1 toparlanma. */
  hurt: 7,
  /** Zafer: iki el havada, 0..3 zıplama döngüsü. */
  cheer: 8,
  /** Seviye atlama: 0 çömelme, 1-3 sıçrayış + altın yıldızlar. */
  levelup: 9,
  /** Diriliş: 0 diz çökmüş, 1 doğruluyor, 2 ayakta, 3 yumruk havada. */
  revive: 10,
  /** Durunca pelerin/saç/şapka ucunun salınıp oturması (0..3). */
  settle: 11,
} as const;
/**
 * [roll-anim] Takla topunun dönmesiz, izsiz karesi (dodge fazı 4). Oyun onu kare saatine göre
 * sürekli döndürür (`setHeroSpin`); 0-3 vitrin ve sayfalar için pişmiş dört aşama olarak kalır.
 */
export const DODGE_SPIN_PHASE = 4;
/** [skill-fx] Yetenek pozunun hazırlık (E, C, F'nin ilk ~90 ms'i) ve nişana itiş (C) fazları. */
export const CAST_PHASE_GATHER = 2;
export const CAST_PHASE_THRUST = 3;
/** Takla topunun merkezi ayak tabanından yukarı, mantıksal px (dönme ekseni). */
export const HERO_TUCK_LIFT = TUCK_Y * (HERO_HEIGHT / 100);
/** Eylem sayısı (anahtar uzayı). */
const ACTION_SLOTS = 12;
/** Yürüyüş döngüsünün kare sayısı. */
export const HERO_WALK_FRAMES = 8;
/** Yürüyüş karesi süresi (ms): sekiz kare ≈ 0,58 sn'lik iki adım. */
export const HERO_WALK_MS = 72;
export type HeroAction = (typeof HERO_ACTION)[keyof typeof HERO_ACTION];

/** Pişmiş kare: kırpılmış bitmap ve karonun sol üstüne göre mantıksal yeri/boyu. */
export type HeroFrame = {
  canvas: HTMLCanvasElement;
  x: number; y: number; w: number; h: number;
  /** Pişirildiği yoğunluk. */
  k: number;
};

// ---------- Yoğunluk ----------

/** Pişirme yoğunlukları; istenen değer bir üstteki basamağa yuvarlanır. */
const DENSITIES = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 12, 14, 16] as const;
const MAX_DENSITY = 16;
let density = 1;
let densityIdx = 0;

function bucket(k: number): number {
  const v = Math.min(MAX_DENSITY, Math.max(1, k));
  for (let i = 0; i < DENSITIES.length; i++) if (DENSITIES[i] >= v - 0.01) return i;
  return DENSITIES.length - 1;
}

/**
 * Sonraki `drawHero` çağrılarının hedef yoğunluğu (cihaz px / mantıksal px).
 * Oyun her karede, landing tuvalleri çizmeden önce çağırır; değişmezse iş yok.
 */
export function setHeroDensity(k: number): void {
  if (k === density) return;
  density = k > 0 ? k : 1;
  densityIdx = bucket(density);
}

export const heroDensity = (): number => density;

// ---------- Poz ----------

const POSE = newPose();
/** Durunca ikincil hareketin (pelerin, saç, şapka ucu) sönen salınımı. */
const SETTLE_SWAY = [1.5, -0.9, 0.45, -0.15] as const;
const CHEER_BOB = [0, -4.5, -6, -3] as const;
const IDLE_BOB = [0, -0.6, -1.1, -0.6] as const;
const IDLE_BREATH = [1, 1.008, 1.016, 1.008] as const;
const IDLE_SWAY = [0, 0.35, 0.7, 0.35] as const;

type FrameKind = 'figure' | 'tuck' | 'downed';

/** Eylem ve fazdan pozu kurar; çizimin türünü döndürür. */
function poseFor(view: HeroView, action: HeroAction, phase: number, flash: boolean, trail = 0): FrameKind {
  const p = POSE;
  p.view = view; p.bob = 0; p.lean = 0; p.sway = 0; p.step = -1; p.face = FACE.normal;
  p.act = 0; p.pulse = 0; p.noWeapon = false; p.breath = 1;
  let kind: FrameKind = 'figure';
  if (action === HERO_ACTION.idle) {
    const loop = phase & 3;
    p.bob = IDLE_BOB[loop];
    p.breath = IDLE_BREATH[loop];
    p.sway = IDLE_SWAY[loop];
    if ((phase & 4) !== 0) p.face = FACE.blink;
  } else if (action === HERO_ACTION.walk) {
    p.step = phase & 7;
    // Temas karelerinde (1, 5) gövde alçalır, geçişte (3, 7) yükselir.
    const t = (p.step - 1) * Math.PI / 4;
    p.bob = 0.2 + 1.4 * Math.cos(2 * t);
    p.lean = view === 'side' ? 0.07 : 0;
    p.sway = view === 'side' ? 0.8 - 0.25 * Math.cos(2 * t) : 0.8 * Math.sin(t);
    p.breath = 1 - 0.012 * Math.cos(2 * t);
    if (trail === TRAIL_FAST) {
      // Koşu: pelerin, saç ve şapka ucu geride uçar, gövde öne yatar.
      p.lean += view === 'side' ? 0.07 : 0;
      p.sway = view === 'side' ? p.sway + 0.9 : p.sway * 1.6;
      p.bob += 0.4;
    } else if (trail === TRAIL_BURST) {
      // Kalkış: gövde ileri atılır, sarkan her şey bir an geride kalır.
      p.lean += view === 'side' ? 0.13 : 0;
      p.sway = view === 'side' ? p.sway + 1.4 : p.sway * 1.3 + 0.5;
      p.bob += 1;
      p.breath *= 0.985;
    }
  } else if (action === HERO_ACTION.wave) {
    p.act = ACT_WAVE;
    p.pulse = phase & 3;
    p.bob = (phase & 1) === 1 ? -0.8 : 0;
    p.sway = (phase & 1) === 1 ? 0.5 : 0;
    p.face = FACE.cheer;
  } else if (action === HERO_ACTION.attack) {
    // 0-2 aşağı inen vuruş (hazırlık, vuruş, toparlanma) · 4-6 ters vuruş · 3/7 = 2/6
    const a = Math.min(2, phase & 3);
    const rev = (phase & 4) !== 0;
    p.act = 1 + a;
    p.pulse = rev ? 1 : 0;
    p.step = a === 1 ? (rev ? 5 : 1) : -1;
    p.sway = a === 0 ? -0.7 : a === 1 ? 1 : 0.4;
    p.bob = a === 1 ? (rev ? 0.4 : 1.4) : a === 0 ? (rev ? 1.2 : -0.6) : (rev ? -0.8 : 0.6);
    p.face = a === 2 ? FACE.normal : FACE.focus;
  } else if (action === HERO_ACTION.hurt) {
    const h = phase & 1;
    p.act = h === 0 ? ACT_HURT : 0;
    p.face = FACE.hurt;
    p.bob = h === 0 ? 1.6 : 0.6;
    p.breath = h === 0 ? 0.95 : 0.985;
    p.sway = h === 0 ? 1.4 : 0.8;
    p.lean = view === 'side' && h === 1 ? -0.06 : 0;
  } else if (action === HERO_ACTION.cheer || action === HERO_ACTION.levelup) {
    const c = phase & 3;
    if (action === HERO_ACTION.levelup && c === 0) {
      // Çömelip güç topla
      p.act = ACT_LAND; p.bob = 5; p.breath = 0.92; p.face = FACE.focus; p.sway = -0.5;
    } else {
      p.act = ACT_CHEER;
      p.pulse = (action === HERO_ACTION.levelup ? 2 : 0) | (c & 1);
      p.bob = CHEER_BOB[c];
      p.breath = c === 2 ? 1.03 : 1;
      p.sway = c === 2 ? -0.6 : 0.5;
      p.face = FACE.cheer;
    }
  } else if (action === HERO_ACTION.revive) {
    const r = phase & 3;
    if (r <= 1) {
      p.act = ACT_LAND; p.bob = r === 0 ? 9 : 4.5; p.breath = r === 0 ? 0.86 : 0.94;
      p.face = r === 0 ? FACE.blink : FACE.hurt; p.lean = view === 'side' ? 0.22 - r * 0.1 : 0; p.sway = -0.4;
      p.step = view === 'side' ? 5 : -1;
    } else if (r === 2) {
      p.bob = -1; p.face = FACE.joy; p.sway = 0.6;
    } else {
      p.act = ACT_CHEER; p.pulse = 1; p.bob = -3; p.face = FACE.cheer; p.sway = 0.4;
    }
  } else if (action === HERO_ACTION.settle) {
    p.sway = SETTLE_SWAY[phase & 3];
    p.bob = (phase & 3) === 0 ? 0.8 : 0;
    p.breath = (phase & 3) === 0 ? 0.985 : 1;
  } else if (action === HERO_ACTION.cast) {
    // [skill-fx] 0-1 yukarı kalkmış silah (parıltı döngüsü) · 2 hazırlık: çömelip eller göğüste ·
    // 3 ikinci yetenek: silah nişana uzanır.
    p.act = 4;
    if (phase === CAST_PHASE_GATHER) {
      p.pulse = CAST_GATHER; p.bob = 3.2; p.breath = 0.94; p.sway = 0.7; p.face = FACE.focus;
      p.lean = view === 'side' ? -0.08 : 0;
    } else if (phase === CAST_PHASE_THRUST) {
      p.pulse = CAST_THRUST; p.bob = -0.6; p.sway = -0.9; p.face = FACE.focus;
      p.lean = view === 'side' ? 0.16 : 0; p.step = view === 'side' ? 1 : -1;
    } else {
      p.pulse = phase & 1;
      p.bob = -1.4 * (phase & 1);
      p.sway = (phase & 1) === 0 ? 0.8 : -0.6;
      p.face = FACE.joy;
    }
  } else if (action === HERO_ACTION.dodge) {
    // 0 atılış (öne eğik, eller önde) · 1-2 toplanmış takla · 3 iniş (çömelik)
    const d = phase & 3;
    if (phase === DODGE_SPIN_PHASE) {
      kind = 'tuck';
    } else if (d === 0) {
      p.act = ACT_DIVE; p.bob = 6; p.lean = view === 'side' ? 0.55 : 0; p.step = 1; p.sway = 1; p.face = FACE.focus;
      p.breath = view === 'side' ? 1 : 0.92;
    } else if (d === 3) {
      p.act = ACT_LAND; p.bob = 7; p.breath = 0.9; p.sway = -0.6; p.lean = view === 'side' ? 0.2 : 0; p.step = view === 'side' ? 5 : -1;
    } else {
      kind = 'tuck';
    }
  } else {
    kind = 'downed';
  }
  if (flash && kind === 'figure') p.face = FACE.hurt;
  return kind;
}

// ---------- Pişirme ----------

/** Pişirmede yeniden kullanılan geçici tuvaller (oyun döngüsünde dokunulmaz). */
type ScratchPool = Map<number, HTMLCanvasElement>;
/**
 * [bake-pool] (10 Ara 2026, sahibi: "her cihazda … kusursuz takılmadan"): one scratch canvas per size, a few
 * sizes kept. The game bakes at two densities at once (the frame and the screen-density hero overlay, plus the
 * HUD portraits): a single scratch was resized on every other bake, and a resized canvas reallocates its
 * backing on the next draw (~25 ms for one 336-px copy on a throttled phone in the bench).
 */
const SCRATCH_SIZES = 4;
/** Showcase sizes (landing, ≥5× density) are megapixels: only one of them is kept per pool. */
const SCRATCH_BIG = 420;
const scrFig: ScratchPool = new Map();
const scrOut: ScratchPool = new Map();
/** [perf-trim] Coarse copy the trim box is read from. */
const scrTrim: ScratchPool = new Map();
const scrHalf: ScratchPool = new Map();
const TRIM_STEP = 4;
const scrTmp: ScratchPool = new Map();

function scratch(pool: ScratchPool, size: number): HTMLCanvasElement {
  let cv = pool.get(size);
  if (!cv) {
    if (size > SCRATCH_BIG) pool.forEach((_c, s) => { if (s > SCRATCH_BIG) pool.delete(s); });
    if (pool.size >= SCRATCH_SIZES) {
      const oldest = pool.keys().next().value;
      if (oldest !== undefined) pool.delete(oldest);
    }
    cv = document.createElement('canvas');
    cv.width = size; cv.height = size;
    pool.set(size, cv);
  }
  // The bake scratches are CPU-backed: the result is read back (trim →
  // getImageData) on every bake, and mixing GPU and CPU canvases in one bake
  // would stall on a GPU→CPU copy per drawImage.
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  if (ctx) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.clearRect(0, 0, size, size); }
  return cv;
}

const OUTLINE = '#1e1428';
const RIM_COOL = '#a8d4ff';
const RIM_WARM = '#ffe6b0';
const ANGLES = 12;

/** Figür tuvaline kenar ışığı: sağ kenarda serin hilal, sol üstte ılık parıltı. */
function rimLight(fig: HTMLCanvasElement, size: number, r: number): void {
  const fctx = fig.getContext('2d');
  if (!fctx) return;
  const tmp = scratch(scrTmp, size);
  const t = tmp.getContext('2d');
  if (!t) return;
  const pass = (dx: number, dy: number, color: string, alpha: number): void => {
    t.globalCompositeOperation = 'source-over';
    t.clearRect(0, 0, size, size);
    t.drawImage(fig, 0, 0);
    t.globalCompositeOperation = 'destination-out';
    t.drawImage(fig, dx, dy);
    t.globalCompositeOperation = 'source-in';
    t.fillStyle = color;
    t.fillRect(0, 0, size, size);
    fctx.globalCompositeOperation = 'source-atop';
    fctx.globalAlpha = alpha;
    fctx.drawImage(tmp, 0, 0);
    fctx.globalAlpha = 1;
  };
  // Yumuşak ılık tepe ışığı (meşale yukarıda) ve sağ kenarda soluk serin karşı ışık.
  pass(r * 0.35, r * 1.15, RIM_WARM, 0.5);
  pass(-r, r * 0.35, RIM_COOL, 0.3);
  // Ayaklara doğru hafif koyulaşma: figür yere otursun.
  const g = fctx.createLinearGradient(0, FY * (size / HERO_CELL) - 50 * DU * (size / HERO_CELL), 0, FY * (size / HERO_CELL));
  g.addColorStop(0, 'rgba(30, 16, 50, 0)');
  g.addColorStop(1, 'rgba(30, 16, 50, 0.22)');
  fctx.globalCompositeOperation = 'source-atop';
  fctx.fillStyle = g;
  fctx.fillRect(0, 0, size, size);
  fctx.globalCompositeOperation = 'source-over';
}

/** Dış kontur: figürün maskesi her yöne r kadar genişletilip koyu boyanır. */
function outline(fig: HTMLCanvasElement, out: HTMLCanvasElement, size: number, r: number): void {
  const o = out.getContext('2d');
  if (!o) return;
  for (let i = 0; i < ANGLES; i++) {
    const a = (i / ANGLES) * Math.PI * 2;
    o.drawImage(fig, Math.cos(a) * r, Math.sin(a) * r);
  }
  o.globalCompositeOperation = 'source-in';
  o.fillStyle = OUTLINE;
  o.fillRect(0, 0, size, size);
  o.globalCompositeOperation = 'source-over';
  o.drawImage(fig, 0, 0);
}

function designTransform(ctx: Ctx, k: number, flip: boolean): void {
  const s = k * DU;
  ctx.setTransform(flip ? -s : s, 0, 0, s, FX * k, FY * k);
}

function bake(cls: PlayerClass, kind: WeaponKind, facing: Direction, action: HeroAction, phase: number, flash: boolean, k: number, skin: number, trail: number): HeroFrame {
  applyChibiSkin(cls, skin);
  const f = bakeFigure(cls, kind, facing, action, phase, flash, k, trail);
  applyChibiSkin(cls, 0);
  return f;
}

function bakeFigure(cls: PlayerClass, kind: WeaponKind, facing: Direction, action: HeroAction, phase: number, flash: boolean, k: number, trail = 0): HeroFrame {
  const size = Math.ceil(HERO_CELL * k);
  const view: HeroView = facing === 'down' ? 'front' : facing === 'up' ? 'back' : 'side';
  const flip = facing === 'left';
  const figC = scratch(scrFig, size);
  const outC = scratch(scrOut, size);
  const fig = figC.getContext('2d');
  const out = outC.getContext('2d');
  if (!fig || !out) return { canvas: document.createElement('canvas'), x: 0, y: 0, w: 0, h: 0, k };

  const fk = poseFor(view, action, phase, flash, trail);
  designTransform(fig, k, flip);
  if (fk === 'figure') {
    drawChibi(fig, cls, kind, POSE);
  } else if (fk === 'tuck') {
    // Toplanmış beden öne yuvarlanır: 1. karede çeyrek turu geçmiş, 2.'de baş aşağı.
    // [roll-anim] DODGE_SPIN_PHASE: the ball upright and bare; the game turns it smoothly (setHeroSpin).
    const q = phase === DODGE_SPIN_PHASE ? 0 : ((phase & 3) === 1 ? 0.55 : 1.3) * (view === 'back' ? -1 : 1);
    fig.translate(0, -TUCK_Y);
    fig.rotate(q * Math.PI);
    fig.translate(0, TUCK_Y);
    drawChibiTuck(fig, cls, view);
  } else {
    drawChibiDowned(fig, cls, kind);
  }
  fig.setTransform(1, 0, 0, 1, 0, 0);

  // Dış kontur iç çizgilerden kalın (ChibiHero LW 1.25 tb).
  const lineR = Math.max(1, 2.1 * DU * k);
  rimLight(figC, size, Math.max(0.75, 1.5 * DU * k));
  outline(figC, outC, size, lineR);

  if (fk === 'figure' && (POSE.act === 2 || POSE.act === 4 || (POSE.act === ACT_CHEER && POSE.pulse >= 2))) {
    designTransform(out, k, flip);
    drawChibiFx(out, cls, kind, POSE);
    out.setTransform(1, 0, 0, 1, 0, 0);
  } else if (fk === 'tuck' && phase !== DODGE_SPIN_PHASE) {
    designTransform(out, k, flip);
    drawChibiRollFx(out, cls, view === 'side' ? 0 : view === 'front' ? 1 : -1, phase & 3);
    out.setTransform(1, 0, 0, 1, 0, 0);
  }
  if (flash) {
    out.globalCompositeOperation = 'source-atop';
    out.fillStyle = 'rgba(255, 186, 186, 0.62)';
    out.fillRect(0, 0, size, size);
    out.globalCompositeOperation = 'source-over';
  }
  return trim(outC, size, k);
}

/** Boş kenarları atar; kare yalnız figürün kapladığı kutu kadar bellek tutar. */
function trim(src: HTMLCanvasElement, size: number, k: number): HeroFrame {
  const sctx = src.getContext('2d');
  const empty = (): HeroFrame => {
    const c = document.createElement('canvas');
    c.width = 1; c.height = 1;
    return { canvas: c, x: 0, y: 0, w: 1 / k, h: 1 / k, k };
  };
  if (!sctx) return empty();
  // [perf-trim] (10 Ara 2026, bench --profile: getImageData ~50 ms/s in the boss scene, every bake
  // read size² pixels back). The box is found on a TRIM_STEP-times smaller copy (1/16 of the read),
  // then widened by one coarse cell: a faint antialiased edge never falls outside it.
  // Two exact halvings (a 2× bilinear step averages each 2×2 block; one 4× step would sample only
  // the middle of each 4×4 block and could skip a thin blade).
  const hs = Math.max(1, Math.ceil(size / 2));
  const cs = Math.max(1, Math.ceil(size / TRIM_STEP));
  const half = scratch(scrHalf, hs);
  const coarse = scratch(scrTrim, cs);
  const hctx = half.getContext('2d');
  const tctx = coarse.getContext('2d');
  if (!tctx || !hctx) return empty();
  hctx.imageSmoothingEnabled = true;
  hctx.drawImage(src, 0, 0, hs * 2, hs * 2, 0, 0, hs, hs);
  tctx.imageSmoothingEnabled = true;
  tctx.drawImage(half, 0, 0, cs * 2, cs * 2, 0, 0, cs, cs);
  const data = tctx.getImageData(0, 0, cs, cs).data;
  let x0 = cs, y0 = cs, x1 = -1, y1 = -1;
  for (let y = 0; y < cs; y++) {
    const row = y * cs * 4;
    for (let x = 0; x < cs; x++) {
      if (data[row + x * 4 + 3] === 0) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  if (x1 >= 0) {
    x0 = Math.max(0, (x0 - 1) * TRIM_STEP);
    y0 = Math.max(0, (y0 - 1) * TRIM_STEP);
    x1 = Math.min(size - 1, (x1 + 2) * TRIM_STEP - 1);
    y1 = Math.min(size - 1, (y1 + 2) * TRIM_STEP - 1);
  }
  if (x1 < 0) return empty();
  const w = x1 - x0 + 1, h = y1 - y0 + 1;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  if (ctx) ctx.drawImage(src, x0, y0, w, h, 0, 0, w, h);
  return { canvas: c, x: x0 / k - HERO_OX, y: y0 / k - HERO_OY, w: w / k, h: h / k, k };
}

// ---------- Önbellek ----------

/** Silah kimliği → sıra. Anahtar üretirken dize birleştirmemek için. */
const WEAPON_INDEX = new Map<string, number>();
for (let i = 0; i < WEAPONS.length; i++) WEAPON_INDEX.set(WEAPONS[i].id, i);

const FACING_INDEX: Readonly<Record<Direction, number>> = { down: 0, up: 1, right: 2, left: 3 };

/**
 * İki LRU, piksel bütçeli. Oyun boyları (≤4×): 3× yoğunlukta kırpılmış bir
 * kare ~12-20 bin piksel; 9 M piksel (~36 MB) dört oyunculu odanın bütün
 * karelerine yeter. Büyük vitrin boyları (landing): kare başına ~0,5 M piksel;
 * 8 M piksel tek kahramanın yürüme + saldırı döngüsünü tutar.
 */
/** `?perf=1` aid: bakes so far (the bench reads it through `__dmPerf`); `sync` = bakes inside a frame with a budget set, `lastSync` its packed pose. */
export const heroBakeStats = { bakes: 0, lastDi: 0, sync: 0, lastSync: 0, small: (): number => SMALL.px, smallN: (): number => SMALL.map.size };

type Lru = { map: Map<number, HeroFrame>; px: number; budget: number };
const SMALL: Lru = { map: new Map(), px: 0, budget: 9_000_000 };
const LARGE: Lru = { map: new Map(), px: 0, budget: 8_000_000 };

const framePx = (f: HeroFrame): number => f.canvas.width * f.canvas.height;

function store(lru: Lru, key: number, f: HeroFrame): void {
  lru.map.set(key, f);
  lru.px += framePx(f);
  while (lru.px > lru.budget && lru.map.size > 1) {
    const oldest = lru.map.keys().next().value;
    if (oldest === undefined) break;
    const of = lru.map.get(oldest);
    lru.map.delete(oldest);
    if (of) lru.px -= framePx(of);
  }
}

const WEAPON_SLOTS = WEAPONS.length;
/** Anahtar: görünüm × silah × yön × eylem × faz × parlama × yoğunluk (çarpımla, dize yok; < 2^31). */
const keyOf = (wi: number, fi: number, action: number, phase: number, flash: number, di: number, sk = 0): number =>
  ((((((sk * WEAPON_SLOTS + wi) * 4 + fi) * ACTION_SLOTS + action) * 8 + phase) * 2 + flash) * 16) + di;

/** Anahtar uzayının boyu: hız kovası bunun katı olarak eklenir. */
const KEY_SPAN = MAX_COSMETICS_PER_CLASS * WEAPON_SLOTS * 4 * ACTION_SLOTS * 8 * 2 * 16;

// ---------- Hız kovası (ikincil hareket) ----------

/** Yürüyüşte sarkan parçaların (pelerin, saç, şapka ucu, kurdele) geride kalma kovası. */
export const TRAIL_WALK = 0;
/** Koşu (sprint ya da hız takviyesi): daha uzun iz, öne yatış. */
export const TRAIL_FAST = 1;
/** Kalkış anı (~200 ms): ivmeyle gövde ileri, parçalar geride. 4 fazla pişer. */
export const TRAIL_BURST = 2;
export const TRAIL_BUCKETS = 3;
let trailIdx = 0;
/**
 * Sonraki yürüyüş karelerinin hız kovası (oyuncu başına, çizmeden önce; sonra
 * 0). Yalnız `walk` eyleminde anahtara girer; bellek sınırlı kalır (kahraman
 * başına en çok 8 + 4 ek yürüyüş karesi × yön).
 */
export function setHeroTrail(i: number): void {
  trailIdx = i > 0 && i < TRAIL_BUCKETS ? i | 0 : 0;
}

// ---------- Görünüm ----------

let skinIdx = 0;
/**
 * Sonraki `drawHero` / `getHeroFrame` çağrılarının görünümü (sınıf içindeki
 * sıra, `shared/cosmetics.ts` → `cosmeticIndex`). Oyun her oyuncuyu çizmeden
 * önce kendi görünümünü bildirir, sonra 0'a döner.
 */
export function setHeroSkin(i: number): void {
  skinIdx = i > 0 && i < MAX_COSMETICS_PER_CLASS ? i | 0 : 0;
}

/**
 * Önbellekteki kareyi döndürür, yoksa pişirir. `phase` 0..7:
 *   idle — bit0-1 nefes döngüsü, bit2 göz kırpma · walk — adım (0..7; 1 ve
 *   5 temas) · attack — 0 hazırlık, 1 vuruş, 2 toparlanma (4-6: ters vuruş) · cast — parıltı
 *   (0..1; 2 hazırlık, 3 nişana itiş) · dodge — 0 atılış, 1-2 takla, 3 iniş, 4 dönmesiz top
 *   (oyun döndürür, `setHeroSpin`) · downed — 0 · wave — 0..3
 * `k` verilmezse son `setHeroDensity` değeri kullanılır.
 */
export function getHeroFrame(
  cls: PlayerClass, facing: Direction, action: HeroAction, phase: number, weaponId?: string, flash = false, k?: number, skin?: number, trail?: number,
): HeroFrame {
  const def = resolveWeapon(cls, weaponId);
  const wi = WEAPON_INDEX.get(def.id) ?? 0;
  const fi = FACING_INDEX[facing];
  const tr = action !== HERO_ACTION.walk ? 0 : trail === undefined ? trailIdx : trail > 0 && trail < TRAIL_BUCKETS ? trail | 0 : 0;
  let ph = action === HERO_ACTION.idle || action === HERO_ACTION.walk || action === HERO_ACTION.attack
    || action === HERO_ACTION.dodge || action === HERO_ACTION.cast ? phase & 7 : phase & 3;
  if (tr === TRAIL_BURST) ph &= 6;
  const di = k === undefined ? densityIdx : bucket(k);
  const sk = skin === undefined ? skinIdx : skin > 0 && skin < MAX_COSMETICS_PER_CLASS ? skin | 0 : 0;
  const key = keyOf(wi, fi, action, ph, flash ? 1 : 0, di, sk) + tr * KEY_SPAN;
  const dens = DENSITIES[di];
  const lru = dens > 4 ? LARGE : SMALL;
  let f = lru.map.get(key);
  standIn = false;
  if (f) {
    // LRU: en son kullanılan sona
    lru.map.delete(key);
    lru.map.set(key, f);
    return f;
  }
  // Over this frame's bake budget: draw the nearest frame already baked and
  // bake the real one when the main thread is free (no multi-bake hitches when
  // a fight starts, the density changes or four heroes appear at once).
  if (bakeDeadline > 0) {
    const now = performance.now();
    if (now >= bakeDeadline && now - bakeDeadline < STALE_FRAME_MS) {
      const stand = fallbackFrame(lru, wi, fi, action, ph, flash, di, sk);
      if (stand) {
        standIn = true;
        if (!pendingBakes.has(key)) {
          pendingBakes.add(key);
          warmQueue.unshift({ cls, weapon: def.id, facing, action, phase: ph, k: dens, flash, skin: sk, trail: tr });
          scheduleWarm();
        }
        return stand;
      }
    }
  }
  f = bake(cls, def.kind, facing, action, ph, flash, dens, sk, tr);
  heroBakeStats.bakes++;
  heroBakeStats.lastDi = di;
  if (bakeDeadline > 0) { heroBakeStats.sync++; heroBakeStats.lastSync = ((action * 8 + ph) * 16 + di) * 2 + (flash ? 1 : 0); }
  pendingBakes.delete(key);
  store(lru, key, f);
  // Oyun boylarında: bu kahramanın sık kullanılan karelerini boşta pişir,
  // yürüyüşe ya da saldırıya ilk geçişte kare takılmasın.
  if (dens <= 4) warmUp(cls, def.id, (sk * WEAPON_SLOTS + wi) * 16 + di, dens, sk);
  return f;
}

// ---------- Kare başına pişirme bütçesi ----------

let bakeDeadline = 0;
/**
 * A deadline older than this belongs to a game that is gone (landing, portraits bake freely). [bake-lean]
 * (10 Ara 2026) It was 250 ms: a slow phone's long frame passed it mid-frame, and from then on every miss
 * of that frame baked synchronously, making the long frame longer still.
 */
const STALE_FRAME_MS = 2000;
const pendingBakes = new Set<number>();

/**
 * The game calls this once per frame before drawing heroes: synchronous bakes
 * stop after `budgetMs`, later misses draw a stand-in frame (see getHeroFrame).
 * Callers that never call it (landing, portraits) bake without a budget.
 */
export function beginHeroFrame(budgetMs: number): void {
  bakeDeadline = performance.now() + budgetMs;
}

/** A baked frame close to the wanted one: same hero and facing, nearest match. */
function fallbackFrame(lru: Lru, wi: number, fi: number, action: number, ph: number, flash: boolean, di: number, sk: number): HeroFrame | null {
  const f = flash ? 1 : 0;
  // Nearest pose of the same look first; the walk / idle frame stands in for the new poses.
  const t0 = lru.map.get(keyOf(wi, fi, action, ph, 0, di, sk))
    ?? lru.map.get(keyOf(wi, fi, action, 0, f, di, sk))
    ?? lru.map.get(keyOf(wi, fi, action, 0, 0, di, sk))
    ?? lru.map.get(keyOf(wi, fi, HERO_ACTION.idle, 0, 0, di, sk));
  if (t0) return t0;
  // The same frame at another density (a tier change) scales well enough for a moment.
  for (let d = 0; d < DENSITIES.length; d++) {
    if (d === di) continue;
    const hit = SMALL.map.get(keyOf(wi, fi, action, ph, f, d, sk)) ?? SMALL.map.get(keyOf(wi, fi, HERO_ACTION.idle, 0, 0, d, sk));
    if (hit) return hit;
  }
  // [bake-lean] Still nothing (a hero turning to a side not baked yet): any side's standing frame for a
  // moment beats a whole-frame bake on a slow phone; the real one bakes in the next idle slot.
  for (let side = 0; side < 4; side++) {
    if (side === fi) continue;
    const any = lru.map.get(keyOf(wi, side, HERO_ACTION.idle, 0, 0, di, sk));
    if (any) return any;
  }
  return null;
}

// ---------- Boşta ön pişirme ----------

type WarmTask = { cls: PlayerClass; weapon: string; facing: Direction; action: HeroAction; phase: number; k: number; flash?: boolean; skin?: number; trail?: number; opt?: boolean };
const WARM_FACINGS: readonly Direction[] = ['down', 'right', 'left', 'up'];
const warmed = new Set<number>();
const warmQueue: WarmTask[] = [];
let warmScheduled = false;
/**
 * [bake-lean] (10 Ara 2026) The renderer sets this on the low tier: a device that has no idle time
 * does not bake the optional extras (run buckets, level-up / revive / cheer) ahead of use, and the
 * common frames are forced through a long idle timeout only every few seconds. On a throttled phone
 * four heroes' warm-up (~460 bakes) used to force one bake every 1.5 s for minutes, each a dropped frame.
 */
let warmLean = false;
export function setHeroWarmLean(on: boolean): void {
  warmLean = on;
}

type IdleWindow = Window & { requestIdleCallback?: (cb: (d: { timeRemaining(): number; didTimeout: boolean }) => void, o?: { timeout: number }) => number };

function warmStep(deadline?: { timeRemaining(): number; didTimeout?: boolean }): void {
  warmScheduled = false;
  // Kare başı ~5-8 ms: boş zaman yettikçe birer birer. A busy device never has
  // 9 ms idle; when the idle callback times out, bake one anyway so a stand-in
  // frame never stays forever.
  let forced = deadline?.didTimeout === true;
  while (warmQueue.length > 0 && (!deadline || forced || deadline.timeRemaining() > 9)) {
    forced = false;
    const t = warmQueue.shift() as WarmTask;
    // Optional extras (run buckets, rare poses) never push common frames out of
    // the cache: skipped once it is mostly full; they then bake on first use.
    if (t.opt && (warmLean || SMALL.px > SMALL.budget * 0.7)) continue;
    // Outside the game's frame: the budget does not apply here.
    const saved = bakeDeadline;
    bakeDeadline = 0;
    getHeroFrame(t.cls, t.facing, t.action, t.phase, t.weapon, t.flash ?? false, t.k, t.skin ?? 0, t.trail ?? 0);
    bakeDeadline = saved;
    if (!deadline) break;
  }
  if (warmQueue.length > 0) scheduleWarm();
}

/**
 * A stand-in waiting for its real frame forces the next idle bake soon (200 ms); on the low tier only every
 * second ([bake-lean]: at 6× CPU each forced bake is a ~60-100 ms frame, and stand-ins kept ~3 a second coming).
 */
function warmTimeout(): number {
  if (pendingBakes.size > 0) return warmLean ? 1000 : 200;
  return warmLean ? 5000 : 1500;
}

function scheduleWarm(): void {
  if (warmScheduled || typeof window === 'undefined') return;
  warmScheduled = true;
  const w = window as IdleWindow;
  if (w.requestIdleCallback) w.requestIdleCallback(warmStep, { timeout: warmTimeout() });
  else window.setTimeout(() => warmStep(), 50);
}

/** Kahraman + silah + yoğunluk ilk görüldüğünde bir kez: dört yönün durma, yürüme ve saldırı kareleri. */
function warmUp(cls: PlayerClass, weapon: string, groupKey: number, k: number, skin: number): void {
  if (warmed.has(groupKey) || typeof window === 'undefined') return;
  warmed.add(groupKey);
  // Order = likelihood of being needed: standing, walking, the first swing, then
  // the reactive poses (hurt, stop settle), the run / start-burst walk buckets,
  // and last the rare poses (level up, revive, cheer) so their first use never pops.
  // [bake-lean] First one standing frame per side: every later miss then has a stand-in.
  for (const facing of WARM_FACINGS) warmQueue.push({ cls, weapon, facing, action: HERO_ACTION.idle, phase: 0, k, skin });
  for (const facing of WARM_FACINGS) {
    for (let ph = 0; ph < 5; ph++) warmQueue.push({ cls, weapon, facing, action: HERO_ACTION.idle, phase: ph, k, skin });
    for (let ph = 0; ph < HERO_WALK_FRAMES; ph++) warmQueue.push({ cls, weapon, facing, action: HERO_ACTION.walk, phase: ph, k, skin });
    for (let ph = 0; ph < 3; ph++) warmQueue.push({ cls, weapon, facing, action: HERO_ACTION.attack, phase: ph, k, skin });
  }
  for (const facing of WARM_FACINGS) {
    for (let ph = 0; ph < 2; ph++) warmQueue.push({ cls, weapon, facing, action: HERO_ACTION.hurt, phase: ph, k, skin });
    for (let ph = 4; ph < 7; ph++) warmQueue.push({ cls, weapon, facing, action: HERO_ACTION.attack, phase: ph, k, skin });
    for (let ph = 0; ph < 4; ph++) warmQueue.push({ cls, weapon, facing, action: HERO_ACTION.settle, phase: ph, k, skin });
    // [roll-anim] Takla ve yetenek kareleri ilk kullanımda pişip yerine duruş karesi çizilmesin.
    warmQueue.push({ cls, weapon, facing, action: HERO_ACTION.dodge, phase: 0, k, skin });
    warmQueue.push({ cls, weapon, facing, action: HERO_ACTION.dodge, phase: DODGE_SPIN_PHASE, k, skin });
    warmQueue.push({ cls, weapon, facing, action: HERO_ACTION.dodge, phase: 3, k, skin });
    for (let ph = 0; ph < 4; ph++) warmQueue.push({ cls, weapon, facing, action: HERO_ACTION.cast, phase: ph, k, skin });
  }
  for (const facing of WARM_FACINGS) {
    for (let ph = 0; ph < HERO_WALK_FRAMES; ph += 2) warmQueue.push({ cls, weapon, facing, action: HERO_ACTION.walk, phase: ph, k, skin, trail: TRAIL_BURST, opt: true });
    for (let ph = 0; ph < HERO_WALK_FRAMES; ph++) warmQueue.push({ cls, weapon, facing, action: HERO_ACTION.walk, phase: ph, k, skin, trail: TRAIL_FAST, opt: true });
  }
  for (const facing of WARM_FACINGS) {
    for (let ph = 0; ph < 4; ph++) warmQueue.push({ cls, weapon, facing, action: HERO_ACTION.levelup, phase: ph, k, skin, opt: true });
    for (let ph = 0; ph < 4; ph++) warmQueue.push({ cls, weapon, facing, action: HERO_ACTION.revive, phase: ph, k, skin, opt: true });
  }
  for (let ph = 0; ph < 4; ph++) warmQueue.push({ cls, weapon, facing: 'down', action: HERO_ACTION.cheer, phase: ph, k, skin, opt: true });
  scheduleWarm();
}

/**
 * Kareyi HERO_CELL × HERO_CELL (× k) hücrenin tam yerine koyar: hücre
 * (x − HERO_OX, y − HERO_OY) noktasına HERO_CELL boyunda çizilince `drawHero`
 * ile aynı yere oturur. Kopya kaynak kare başına bir kez yaratılır (WeakMap);
 * sık çizimde `getHeroFrame` + (x + f.x, y + f.y, f.w, f.h) daha hafiftir.
 */
export function getHeroSprite(
  cls: PlayerClass, facing: Direction, action: HeroAction, phase: number, weaponId?: string, flash = false, k = 1, skin?: number, trail?: number,
): HTMLCanvasElement {
  const f = getHeroFrame(cls, facing, action, phase, weaponId, flash, k, skin, trail);
  const hit = cellCopies.get(f.canvas);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = Math.ceil(HERO_CELL * f.k);
  c.height = c.width;
  const ctx = c.getContext('2d');
  if (ctx) ctx.drawImage(f.canvas, (f.x + HERO_OX) * f.k, (f.y + HERO_OY) * f.k);
  cellCopies.set(f.canvas, c);
  return c;
}

/** Tam hücre kopyaları, kaynak kare önbellekten düşünce kendiliğinden gider. */
const cellCopies = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>();

/**
 * (x, y) varlığın 16×16 karosunun sol üst köşesi. Kare, son bildirilen
 * yoğunlukta pişmiş bitmap'tir; cihaz pikseline hizalanıp yumuşatmayla çizilir.
 * Etraftaki dönüşümler (ölçek, kayma, saydamlık) olduğu gibi uygulanır.
 */
export function drawHero(
  ctx: Ctx, x: number, y: number,
  cls: PlayerClass, facing: Direction, action: HeroAction, phase: number, weaponId?: string, flash = false,
): void {
  const f = getHeroFrame(cls, facing, action, phase, weaponId, flash);
  const spun = heroSpinOn(ctx, x, y);
  const d = density;
  const dx = spun ? x + f.x : Math.round((x + f.x) * d) / d;
  const dy = spun ? y + f.y : Math.round((y + f.y) * d) / d;
  const prev = ctx.imageSmoothingEnabled;
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(f.canvas, dx, dy, f.w, f.h);
  ctx.imageSmoothingEnabled = prev;
  if (spun) ctx.restore();
}

// ---------- [roll-anim] Takla dönüşü ----------

let spinA = 0;
let spinLift = 0;
/** The last `getHeroFrame` handed out a stand-in (not yet baked): a standing figure must not be spun. */
let standIn = false;
/**
 * Sonraki kahraman çizimlerinin (gövde, parlama, hayalet kopyaları) takla dönüşü: topun merkezi
 * çevresinde `a` radyan, `lift` px yukarı sıçrayış. Gölge `drawPlayer`'da yerde kalır. Çizimden
 * sonra (0, 0) ile kapatılır; kare saatinden gelir, 30-240 Hz aynı döner.
 */
export function setHeroSpin(a: number, lift = 0): void {
  spinA = a; spinLift = lift;
}

/** Dönüş açıksa save + dönüşüm (çağıran restore eder) ve true; değilse dokunmaz. */
export function heroSpinOn(ctx: Ctx, x: number, y: number): boolean {
  if ((spinA === 0 && spinLift === 0) || standIn) return false;
  const cx = x + 8, cy = y + 16 - HERO_TUCK_LIFT;
  ctx.save();
  ctx.translate(cx, cy - spinLift);
  if (spinA !== 0) ctx.rotate(spinA);
  ctx.translate(-cx, -cy);
  return true;
}

// ---------- Poz API'si ----------

/**
 * Adlı pozlar. Saldırı zinciri adımları `windup/strike/follow` (aşağı inen yay)
 * ve `windup2/strike2/follow2` (ters, yukarı kalkan yay) arasında gidip
 * gelebilir; `attack` / `attack2` tek bir 0..1 ilerlemeden üç kareyi seçer.
 */
export type HeroPoseKind =
  | 'idle' | 'walk' | 'settle'
  | 'windup' | 'strike' | 'follow' | 'attack'
  | 'windup2' | 'strike2' | 'follow2' | 'attack2'
  | 'cast' | 'dodge' | 'hurt' | 'downed' | 'revive' | 'cheer' | 'levelup' | 'wave'
  | 'run' | 'burst';

/** `trail`: yürüyüşün hız kovası (`getHeroFrame` son parametresi ya da `setHeroTrail`). */
export type HeroPoseRef = { action: HeroAction; phase: number; trail: number };

const POSE_OUT: HeroPoseRef = { action: HERO_ACTION.idle, phase: 0, trail: 0 };
/** Saldırı karesi sınırları (ilerleme 0..1): hazırlık → vuruş → toparlanma. */
const ATK_STRIKE_AT = 0.23;
const ATK_FOLLOW_AT = 0.63;
const q4 = (t: number): number => Math.min(3, Math.max(0, Math.floor(t * 4)));

/**
 * Poz adı + ilerleme (`t`, 0..1; döngülerde serbest) → `drawHero` /
 * `getHeroFrame` eylemi ve fazı. Sonuç paylaşılan bir nesnedir (bellek
 * ayrılmaz); hemen kullanın ya da `out` verin.
 */
export function heroPose(kind: HeroPoseKind, t = 0, out: HeroPoseRef = POSE_OUT): HeroPoseRef {
  const A = HERO_ACTION;
  const frac = t - Math.floor(t);
  out.trail = TRAIL_WALK;
  switch (kind) {
    case 'walk': out.action = A.walk; out.phase = Math.floor(frac * HERO_WALK_FRAMES) & 7; break;
    case 'run': out.action = A.walk; out.phase = Math.floor(frac * HERO_WALK_FRAMES) & 7; out.trail = TRAIL_FAST; break;
    case 'burst': out.action = A.walk; out.phase = Math.floor(frac * HERO_WALK_FRAMES) & 6; out.trail = TRAIL_BURST; break;
    case 'settle': out.action = A.settle; out.phase = q4(t); break;
    case 'windup': out.action = A.attack; out.phase = 0; break;
    case 'strike': out.action = A.attack; out.phase = 1; break;
    case 'follow': out.action = A.attack; out.phase = 2; break;
    case 'windup2': out.action = A.attack; out.phase = 4; break;
    case 'strike2': out.action = A.attack; out.phase = 5; break;
    case 'follow2': out.action = A.attack; out.phase = 6; break;
    case 'attack': case 'attack2':
      out.action = A.attack;
      out.phase = (t < ATK_STRIKE_AT ? 0 : t < ATK_FOLLOW_AT ? 1 : 2) + (kind === 'attack2' ? 4 : 0);
      break;
    case 'cast': out.action = A.cast; out.phase = t < 0.33 ? 0 : t < 0.66 ? 1 : 0; break;
    case 'dodge': out.action = A.dodge; out.phase = q4(t); break;
    case 'hurt': out.action = A.hurt; out.phase = t < 0.5 ? 0 : 1; break;
    case 'downed': out.action = A.downed; out.phase = 0; break;
    case 'revive': out.action = A.revive; out.phase = q4(t); break;
    case 'cheer': out.action = A.cheer; out.phase = Math.floor(frac * 4) & 3; break;
    case 'levelup': out.action = A.levelup; out.phase = t < 0.18 ? 0 : 1 + (Math.floor((t - 0.18) * 10) % 3); break;
    case 'wave': out.action = A.wave; out.phase = Math.floor(frac * 4) & 3; break;
    default: out.action = A.idle; out.phase = 0;
  }
  return out;
}

/**
 * Durma animasyonunun fazı: iki saniyelik nefes döngüsü (dört kare), birkaç
 * saniyede bir göz kırpma. Sınıflar aynı anda nefes almasın diye kaydırılır.
 */
export function heroIdlePhase(cls: PlayerClass, frame: number): number {
  const f = frame + CLASS_ORDER.indexOf(cls) * 5;
  const loop = (f >> 2) & 3;
  const blink = f % 27 === 26 ? 4 : 0;
  return loop | blink;
}

/** Önbellek istatistiği (geliştirme aracı ve testler için). */
export function heroCacheStats(): { frames: number; pixels: number; largeFrames: number; largePixels: number } {
  return { frames: SMALL.map.size, pixels: SMALL.px, largeFrames: LARGE.map.size, largePixels: LARGE.px };
}

/** Testler ve HMR için. */
export function clearHeroCache(): void {
  SMALL.map.clear(); SMALL.px = 0;
  LARGE.map.clear(); LARGE.px = 0;
  warmed.clear();
  warmQueue.length = 0;
}
