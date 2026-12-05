// ==========================================
// Dungeon Mates — Kahraman sprite'ları (chibi)
//
// Altı sınıfın oyun içi figürü: ~36 px boyunda, başı boyunun yarısına yakın
// chibi figürler. Ayaklar varlığın 16×16 karosunda kalır, gövde ve baş yukarı
// taşar; vuruş kutusu ve oynanış değişmez.
//
// Sözleşme:
//   - Her kare (sınıf × silah × yön × eylem × faz × vuruş parlaması) bir kez
//     72×72 tuvale pişirilir; kenar ışığı ve seçici kontur orada eklenir ve
//     sınırlı bir LRU önbellekte durur. Kare başına yalnız `drawImage` çalışır;
//     anahtar sayıdır, dize üretilmez.
//   - Sol görünüm sağın aynasıdır ama ışık aynalanmaz: kontur ve kenar ışığı
//     aynadan sonra hesaplanır. Arka görünüm ayrı çizilir.
//   - Baş ve gövde haritaları `HeroArt.ts`, silahlar `HeroWeapons.ts`; kollar
//     ve bacaklar burada parametrik çizilir.
// ==========================================

import type { Direction, PlayerClass } from '../../../shared/types';
import { CLASS_ORDER, WEAPONS, resolveWeapon, type WeaponKind } from '../../../shared/types';
import { HERO_ART, type HeadMap, type HeroView, type Part } from './HeroArt';
import {
  DIR_X, DIR_Y, WEAPON_FAMILY, drawWeaponSprite, isHandItem, isPolearm,
} from './HeroWeapons';

type Ctx = CanvasRenderingContext2D;

/** Pişirilen hücre ve karonun hücre içindeki yeri. */
export const HERO_CELL = 72;
export const HERO_OX = 28;
export const HERO_OY = 40;
/** Figürün karo üstünden yukarı taşan yüksekliği (isim etiketi, can çubuğu için). */
export const HERO_HEAD_ROOM = 22;
/** Ayak tabanından saçın tepesine figür boyu (şapka ve tüy hariç). */
export const HERO_HEIGHT = 36;

const CX = HERO_OX + 8;
const GY = HERO_OY + 16;
/** Gövdenin üst satırı yerden bu kadar yukarıda; çene bir satır üstünde. */
const TORSO_RISE = 19;

export const HERO_ACTION = {
  idle: 0, walk: 1, attack: 2, cast: 3, dodge: 4, downed: 5,
} as const;
export type HeroAction = (typeof HERO_ACTION)[keyof typeof HERO_ACTION];

const px = (ctx: Ctx, x: number, y: number, w: number, h: number, color: string): void => {
  ctx.fillStyle = color;
  ctx.fillRect(Math.floor(x), Math.floor(y), w, h);
};

// ---------- Sınıf kıyafet paletleri (kol, bacak, el) ----------

type Kit = {
  sleeveL: string; sleeveM: string; sleeveD: string; cuff: string;
  hand: string; handL: string; handD: string;
  pantL: string; pantM: string; pantD: string;
  bootL: string; bootM: string; bootD: string; bootCuff: string; sole: string;
  /** Büyü/yetenek parıltısı. */
  spark: string;
  robe: boolean;
};

const SKIN = { hand: '#fcd7b2', handL: '#fff0dc', handD: '#eba88a' } as const;

const KITS: Readonly<Record<PlayerClass, Kit>> = {
  warrior: {
    sleeveL: '#51649a', sleeveM: '#39446e', sleeveD: '#252b4d', cuff: '#cbd6e8',
    hand: '#9a683c', handL: '#c9925a', handD: '#633f26',
    pantL: '#4a5680', pantM: '#343d62', pantD: '#232846',
    bootL: '#f8fbff', bootM: '#919fba', bootD: '#586482', bootCuff: '#cbd6e8', sole: '#343b5c',
    spark: '#ffb09a', robe: false,
  },
  mage: {
    sleeveL: '#a077f2', sleeveM: '#6d3fc8', sleeveD: '#44248e', cuff: '#ffdd6e',
    ...SKIN,
    pantL: '#44248e', pantM: '#44248e', pantD: '#2a1560',
    bootL: '#6d3fc8', bootM: '#44248e', bootD: '#2a1560', bootCuff: '#f0a92e', sole: '#1c0f3d',
    spark: '#d9b8ff', robe: true,
  },
  archer: {
    sleeveL: '#63c987', sleeveM: '#3fa868', sleeveD: '#237a55', cuff: '#98693b',
    hand: '#cfa069', handL: '#ecc892', handD: '#98693b',
    pantL: '#7d745c', pantM: '#5c5444', pantD: '#3d3731',
    bootL: '#cfa069', bootM: '#98693b', bootD: '#603e22', bootCuff: '#ece2c6', sole: '#3b2519',
    spark: '#a8f0c0', robe: false,
  },
  healer: {
    sleeveL: '#ffffff', sleeveM: '#eeecf8', sleeveD: '#c6c1e2', cuff: '#f0a92e',
    ...SKIN,
    pantL: '#eeecf8', pantM: '#c6c1e2', pantD: '#9892c0',
    bootL: '#ffdd6e', bootM: '#f0a92e', bootD: '#a8641a', bootCuff: '#ffdd6e', sole: '#7a4612',
    spark: '#fff3a8', robe: true,
  },
  rogue: {
    sleeveL: '#3f8ea0', sleeveM: '#27586a', sleeveD: '#183a48', cuff: '#8a5c34',
    hand: '#2f3b50', handL: '#586d8a', handD: '#171d2c',
    pantL: '#3c4a61', pantM: '#273144', pantD: '#171d2c',
    bootL: '#586d8a', bootM: '#2f3b50', bootD: '#171d2c', bootCuff: '#3fb8cb', sole: '#0c0f18',
    spark: '#9cf3ff', robe: false,
  },
  alchemist: {
    sleeveL: '#ffe394', sleeveM: '#f4bc4e', sleeveD: '#cc882c', cuff: '#51392c',
    hand: '#9a683c', handL: '#c9925a', handD: '#633f26',
    pantL: '#7d5c46', pantM: '#5c4233', pantD: '#3d2a22',
    bootL: '#8f6e50', bootM: '#51392c', bootD: '#35241d', bootCuff: '#f0c058', sole: '#1f1611',
    spark: '#c9ff7a', robe: false,
  },
};

// ---------- Poz ----------

type Pose = {
  view: HeroView;
  /** -1 duruyor; 0/2 geçiş, 1 ve 3 temas (karşıt bacaklar). */
  step: number;
  /** Üst gövdenin dikey kayması (nefes, adım). */
  bob: number;
  /** Saç ve kumaşın geride kalma miktarı, -1..1. */
  sway: number;
  blink: boolean;
  /** 0 yok · 1 hazırlık · 2 vuruş · 3 toparlanma · 4 büyü */
  act: number;
  /** Büyü parıltısının iki karesi. */
  pulse: number;
  noWeapon: boolean;
};

// ---------- Harita çizimi ----------

/** Sallanan bölgedeki satırın kayma çarpanı: uca doğru büyür. */
const swayAmp = (k: number, zone: number): number => (zone >= 4 && k * 2 >= zone ? 2 : 1);

function drawPart(ctx: Ctx, pal: Readonly<Record<string, string>>, part: Part, cx: number, ty: number, sway: number, maxRows = 99): void {
  const rows = part.rows;
  const n = Math.min(rows.length, maxRows);
  const zone = part.sway ?? 0;
  const from = rows.length - zone;
  for (let r = 0; r < n; r++) {
    const row = rows[r];
    const off = r >= from ? sway * swayAmp(r - from, zone) : 0;
    const y = ty + part.y + r;
    const x0 = cx + part.x + off;
    for (let c = 0; c < row.length; c++) {
      const ch = row[c];
      if (ch !== '.') px(ctx, x0 + c, y, 1, 1, pal[ch]);
    }
  }
}

function drawHead(ctx: Ctx, cls: PlayerClass, map: HeadMap, cx: number, chinY: number, blink: boolean, sway: number): void {
  const pal = HERO_ART[cls].pal;
  const rows = map.rows;
  const n = rows.length;
  const w = rows[0].length;
  const left = cx - (w >> 1) + (map.dx ?? 0);
  const top = chinY + map.drop - (n - 1);
  const zone = map.sway ?? 0;
  const from = n - zone;
  const topZone = map.swayTop ?? 0;
  const bl = blink ? map.blink : undefined;
  for (let r = 0; r < n; r++) {
    let row = rows[r];
    if (bl && r >= bl.at && r < bl.at + bl.rows.length) row = bl.rows[r - bl.at];
    let off = 0;
    if (r >= from) off = sway * swayAmp(r - from, zone);
    else if (r < topZone) off = -sway * swayAmp(topZone - 1 - r, topZone);
    for (let c = 0; c < row.length; c++) {
      const ch = row[c];
      if (ch !== '.') px(ctx, left + c + off, top + r, 1, 1, pal[ch]);
    }
  }
}

// ---------- Kol ve el ----------

function drawHand(ctx: Ctx, x: number, y: number, kit: Kit): void {
  px(ctx, x, y, 3, 3, kit.hand);
  px(ctx, x, y, 2, 1, kit.handL);
  px(ctx, x + 2, y + 1, 1, 2, kit.handD);
  px(ctx, x + 1, y + 2, 1, 1, kit.handD);
}

/** Omuzdan ele üç piksel kalınlığında kol; (sx, sy) ve (hx, hy) 3×3 blokların sol üstü. */
function drawArm(ctx: Ctx, sx: number, sy: number, hx: number, hy: number, kit: Kit): void {
  const dx = Math.abs(hx - sx), dy = Math.abs(hy - sy);
  const stepX = sx < hx ? 1 : -1, stepY = sy < hy ? 1 : -1;
  const n = Math.max(dx, dy);
  const steep = dy >= dx;
  // Önce dolgu, sonra aydınlık ve gölge kenarlar: kol hangi yöne uzanırsa uzansın
  // ışık üstten/soldan gelir.
  for (let pass = 0; pass < 2; pass++) {
    let x = sx, y = sy, err = dx - dy;
    for (let k = 0; k <= n; k++) {
      const cuff = k >= n - 2 && k < n;
      if (pass === 0) {
        px(ctx, x, y, 3, 3, cuff ? kit.cuff : kit.sleeveM);
      } else if (!cuff) {
        if (steep) { px(ctx, x, y, 1, 1, kit.sleeveL); px(ctx, x + 2, y, 1, 2, kit.sleeveD); }
        else { px(ctx, x, y, 1, 1, kit.sleeveL); px(ctx, x, y + 2, 2, 1, kit.sleeveD); }
      }
      if (x === hx && y === hy) break;
      const e2 = err * 2;
      if (e2 > -dy) { err -= dy; x += stepX; }
      if (e2 < dx) { err += dx; y += stepY; }
    }
  }
  drawHand(ctx, hx, hy, kit);
}

// ---------- Bacaklar ----------

/** Ön/arka görünüm bacağı. `lift`: adımda geride kalan bacak kısalır. */
function drawLegFB(ctx: Ctx, x: number, lift: number, outer: number, kit: Kit): void {
  const top = GY - 9;
  const pantH = 4 - (lift > 0 ? 1 : 0);
  px(ctx, x, top, 4, pantH, kit.pantM);
  px(ctx, x, top, 1, pantH, kit.pantL);
  px(ctx, x + 3, top, 1, pantH, kit.pantD);
  px(ctx, x + 1, top + pantH - 1, 2, 1, kit.pantD);
  const by = top + pantH;
  const bootH = 5 - (lift > 0 ? lift - 1 : 0);
  px(ctx, x, by, 4, bootH, kit.bootM);
  px(ctx, x, by, 4, 1, kit.bootCuff);
  px(ctx, x, by + 1, 1, bootH - 2, kit.bootL);
  px(ctx, x + 3, by + 1, 1, bootH - 1, kit.bootD);
  // Burun dışa doğru bir piksel taşar
  const tx = outer < 0 ? x - 1 : x;
  px(ctx, tx, by + bootH - 2, 5, 1, kit.bootM);
  px(ctx, tx, by + bootH - 2, 1, 1, kit.bootL);
  px(ctx, tx, by + bootH - 1, 5, 1, kit.sole);
}

/**
 * Yan görünüm bacağı: kalçadan ayağa eğri. `dx` ayağın ileri/geri kayması,
 * `lift` yerden yüksekliği, `knee` dizin öne bükülmesi.
 */
function drawLegSide(ctx: Ctx, hipX: number, dx: number, lift: number, knee: number, far: boolean, kit: Kit): void {
  const top = GY - 9;
  const len = 9 - lift;
  const pantRows = len - 4;
  const m = far ? kit.pantD : kit.pantM;
  for (let r = 0; r < len; r++) {
    const t = r / (len - 1);
    const x = hipX + Math.round(dx * t + knee * 4 * t * (1 - t));
    const y = top + r;
    if (r < pantRows) {
      px(ctx, x, y, 4, 1, m);
      if (!far) { px(ctx, x, y, 1, 1, kit.pantL); px(ctx, x + 3, y, 1, 1, kit.pantD); }
    } else if (r === pantRows) {
      px(ctx, x, y, 4, 1, far ? kit.bootD : kit.bootCuff);
    } else if (r < len - 1) {
      px(ctx, x, y, r === len - 2 ? 5 : 4, 1, far ? kit.bootD : kit.bootM);
      if (!far) { px(ctx, x, y, 1, 1, kit.bootL); px(ctx, x + 3, y, 1, 1, kit.bootD); }
    } else {
      px(ctx, x, y, 5, 1, kit.sole);
    }
  }
}

function drawLegs(ctx: Ctx, cx: number, kit: Kit, pose: Pose): void {
  const s = pose.step;
  if (pose.view === 'side') {
    const hip = cx - 2;
    if (s === 1) { drawLegSide(ctx, hip + 1, -3, 1, 0, true, kit); drawLegSide(ctx, hip, 3, 0, 0, false, kit); }
    else if (s === 3) { drawLegSide(ctx, hip + 1, 3, 0, 0, true, kit); drawLegSide(ctx, hip, -3, 1, 0, false, kit); }
    else if (s === 0) { drawLegSide(ctx, hip + 1, 1, 2, 1, true, kit); drawLegSide(ctx, hip, 0, 0, 0, false, kit); }
    else if (s === 2) { drawLegSide(ctx, hip + 1, 0, 0, 0, true, kit); drawLegSide(ctx, hip, 1, 2, 1, false, kit); }
    else { drawLegSide(ctx, hip + 1, 1, 0, 0, true, kit); drawLegSide(ctx, hip, -1, 0, 0, false, kit); }
    return;
  }
  drawLegFB(ctx, cx - 5, s === 1 ? 2 : 0, -1, kit);
  drawLegFB(ctx, cx + 1, s === 3 ? 2 : 0, 1, kit);
}

/** Cübbenin eteğinden görünen ayaklar. */
function drawRobeFeet(ctx: Ctx, cx: number, kit: Kit, pose: Pose): void {
  const s = pose.step;
  const y = GY - 2;
  if (pose.view === 'side') {
    const a = s === 1 ? 3 : s === 3 ? -2 : 1;
    const b = s === 1 ? -2 : s === 3 ? 3 : -1;
    px(ctx, cx + b, y, 4, 2, kit.bootD);
    px(ctx, cx + a, y, 4, 1, kit.bootM); px(ctx, cx + a, y, 1, 1, kit.bootCuff); px(ctx, cx + a, y + 1, 4, 1, kit.sole);
    return;
  }
  if (s !== 3) { px(ctx, cx - 4, y, 3, 1, kit.bootM); px(ctx, cx - 4, y, 1, 1, kit.bootCuff); px(ctx, cx - 4, y + 1, 3, 1, kit.sole); }
  if (s !== 1) { px(ctx, cx + 1, y, 3, 1, kit.bootM); px(ctx, cx + 1, y, 1, 1, kit.bootCuff); px(ctx, cx + 1, y + 1, 3, 1, kit.sole); }
}

// ---------- El konumları ----------

type Hands = {
  /** Silah eli (3×3 bloğun sol üstü), gövdeye göreli. */
  wx: number; wy: number; dir: number;
  /** Öbür el. */
  ox: number; oy: number;
  /** Silah gövdenin arkasında çizilir (arka görünümde ileri uzanan silah). */
  behind: boolean;
  item: boolean;
  drawn: boolean;
  glow: boolean;
  /** Figür ölçeğinde uzun silah. */
  ext: number;
  /** İkinci hançerin yönü; -1 yok. */
  offDir: number;
};

const HANDS: Hands = { wx: 0, wy: 0, dir: 0, ox: 0, oy: 0, behind: false, item: true, drawn: false, glow: false, ext: 1, offDir: -1 };

function solveHands(kind: WeaponKind, pose: Pose): Hands {
  const h = HANDS;
  const v = pose.view;
  const fam = WEAPON_FAMILY[kind];
  const act = pose.act;
  const s = pose.step;
  // Kollar bacakların tersine sallanır.
  const swing = s === 1 ? -1 : s === 3 ? 1 : 0;
  h.behind = false; h.item = true; h.drawn = false; h.glow = false; h.offDir = -1;

  // Öbür elin duruşu
  if (v === 'front') { h.ox = 5; h.oy = 7 - swing; }
  else if (v === 'back') { h.ox = -8; h.oy = 7 - swing; }
  else { h.ox = -2 - swing * 2; h.oy = 7 - Math.abs(swing); }

  const pole = isPolearm(kind);
  const item = isHandItem(kind);

  // Duruş
  if (v === 'front') {
    if (pole) { h.wx = -12; h.wy = 5; h.dir = 0; }
    else if (fam === 'shoot') { h.wx = -13; h.wy = 5; h.dir = 6; }
    else if (item) { h.wx = -10; h.wy = 5 + swing; h.dir = 0; }
    else { h.wx = -9; h.wy = 7 + swing; h.dir = 7; }
  } else if (v === 'back') {
    if (pole) { h.wx = 9; h.wy = 5; h.dir = 0; }
    else if (fam === 'shoot') { h.wx = 11; h.wy = 5; h.dir = 2; }
    else if (item) { h.wx = 7; h.wy = 5 + swing; h.dir = 0; }
    else { h.wx = 6; h.wy = 7 + swing; h.dir = 1; }
  } else {
    if (pole) { h.wx = 7; h.wy = 5; h.dir = 0; }
    else if (fam === 'shoot') { h.wx = 10; h.wy = 4; h.dir = 2; }
    else if (item) { h.wx = 5 + swing; h.wy = 5; h.dir = 0; }
    else { h.wx = 3 + swing * 2; h.wy = 6 - Math.abs(swing); h.dir = 1; }
  }
  if (kind === 'daggers') {
    if (v === 'front') { h.dir = 5; h.offDir = 3; }
    else if (v === 'back') { h.dir = 1; h.offDir = 7; }
    else { h.dir = 2; h.offDir = 6; }
  }

  if (act === 4) {
    // Büyü: silah yukarı, öbür el de havada.
    h.glow = true;
    if (v === 'front') { h.wx = -11; h.wy = -3; h.ox = 8; h.oy = -2; }
    else if (v === 'back') { h.wx = 8; h.wy = -3; h.ox = -11; h.oy = -2; }
    else { h.wx = 6; h.wy = -3; h.ox = 2; h.oy = -2; }
    if (!item && fam !== 'shoot') h.dir = 0;
    return h;
  }
  if (act === 0) return h;

  const a = act - 1; // 0 hazırlık, 1 vuruş, 2 toparlanma
  if (fam === 'swing') {
    if (v === 'front') {
      if (a === 0) { h.wx = -11; h.wy = -3; h.dir = 0; h.ox = 3; h.oy = 5; }
      else if (a === 1) { h.wx = -5; h.wy = 8; h.dir = 4; h.ox = 7; h.oy = 5; }
      else { h.wx = 1; h.wy = 9; h.dir = 3; h.ox = 7; h.oy = 6; }
    } else if (v === 'side') {
      if (a === 0) { h.wx = -4; h.wy = -3; h.dir = 7; h.ox = 3; h.oy = 4; }
      else if (a === 1) { h.wx = 8; h.wy = 2; h.dir = 2; h.ox = -4; h.oy = 5; }
      else { h.wx = 6; h.wy = 8; h.dir = 3; h.ox = -3; h.oy = 6; }
    } else {
      if (a === 0) { h.wx = 9; h.wy = 4; h.dir = 2; }
      else if (a === 1) { h.wx = 10; h.wy = -2; h.dir = 0; h.behind = true; }
      else { h.wx = -3; h.wy = 0; h.dir = 7; h.behind = true; }
    }
    if (kind === 'daggers') {
      // İki hançer: biri keser, öbürü ardından gelir.
      if (v === 'side') h.offDir = a === 0 ? 0 : a === 1 ? 2 : 3;
      else if (v === 'front') h.offDir = a === 0 ? 3 : 4;
      else h.offDir = a === 0 ? 7 : 0;
    }
  } else if (fam === 'thrust') {
    if (v === 'front') {
      h.dir = 4; h.wx = -9; h.wy = a === 0 ? -2 : a === 1 ? 7 : 4;
    } else if (v === 'side') {
      h.dir = 2; h.wy = 4; h.wx = a === 0 ? -5 : a === 1 ? 8 : 3;
      h.ox = a === 0 ? 2 : a === 1 ? 3 : 0; h.oy = 5;
    } else {
      h.dir = 0; h.behind = true; h.wx = 10; h.wy = a === 0 ? 9 : a === 1 ? 0 : 4;
    }
  } else if (fam === 'cast') {
    h.glow = a >= 1;
    if (v === 'front') {
      h.wx = -10; h.wy = a === 0 ? 3 : a === 1 ? -2 : 3;
      if (a === 1) { h.ox = 8; h.oy = 1; }
    } else if (v === 'side') {
      if (a === 1) { h.wx = 9; h.wy = 1; if (pole) h.dir = 1; h.ox = 4; h.oy = 3; }
      else { h.wx = a === 0 ? 3 : 6; h.wy = a === 0 ? 3 : 4; }
    } else {
      h.wx = 8; h.wy = a === 0 ? 3 : a === 1 ? -2 : 3;
      if (a === 1) { h.ox = -11; h.oy = 1; }
    }
  } else if (fam === 'shoot') {
    h.drawn = a === 0;
    if (v === 'front') { h.wx = -2; h.wy = 9; h.dir = 4; h.ox = a === 0 ? -2 : 0; h.oy = a === 0 ? 3 : 6; }
    else if (v === 'side') { h.wx = 11; h.wy = 3; h.dir = 2; h.ox = a === 0 ? 1 : 6; h.oy = 3; }
    else { h.wx = 11; h.wy = 0; h.dir = 0; h.behind = false; h.ox = 11; h.oy = a === 0 ? 8 : 5; }
  } else {
    // Fırlatma: hazırlıkta nesne havada, vuruşta el boş.
    h.item = a === 0;
    if (v === 'front') {
      if (a === 0) { h.wx = -11; h.wy = -5; } else if (a === 1) { h.wx = -5; h.wy = 9; } else { h.wx = -9; h.wy = 7; }
    } else if (v === 'side') {
      if (a === 0) { h.wx = -5; h.wy = -5; } else if (a === 1) { h.wx = 10; h.wy = 1; } else { h.wx = 7; h.wy = 6; }
    } else {
      if (a === 0) { h.wx = 9; h.wy = 6; } else if (a === 1) { h.wx = 10; h.wy = -5; } else { h.wx = 8; h.wy = 3; }
    }
  }
  return h;
}

// ---------- Figür ----------

/** Son çizilen figürün gövde konumu ve elleri; efekt katmanı buradan okur. */
const LAST = { cx: 0, ty: 0 };

function drawFigure(ctx: Ctx, cls: PlayerClass, kind: WeaponKind, pose: Pose): void {
  const kit = KITS[cls];
  const art = HERO_ART[cls];
  const pal = art.pal;
  const v = pose.view;
  const act = pose.act;
  // Vuruşta gövde hamleye eğilir: hazırlıkta geri, vuruşta ileri.
  const lean = act === 1 ? -1 : act === 2 ? 2 : act === 3 ? 1 : 0;
  const cx = CX + (v === 'side' ? lean : 0);
  const dip = act === 2 ? 1 : 0;
  const ty = GY - TORSO_RISE + pose.bob + dip + (v === 'front' ? (lean > 0 ? 1 : lean) : v === 'back' ? (lean > 0 ? -1 : -lean) : 0);
  LAST.cx = cx; LAST.ty = ty;
  const body = art.body[v];
  const head = art.head[v];
  const hands = solveHands(kind, pose);
  const showWeapon = !pose.noWeapon;
  // Yan görünümde kumaş arkada (solda) kalır.
  const sway = v === 'side' ? -pose.sway : pose.sway;
  // Baş hamlede gövdenin önüne geçer.
  const headX = cx + (v === 'side' ? (act === 2 ? 1 : act === 1 ? -1 : 0) : 0);
  const chinY = ty - 1;

  const weapon = (): void => {
    if (!showWeapon) return;
    const gx = cx + hands.wx + 1, gy = ty + hands.wy + 1;
    if (isHandItem(kind)) {
      if (hands.item) drawWeaponSprite(ctx, kind, gx, gy + (kind === 'lantern' ? 1 : kind === 'tome' ? 0 : -1), 0, hands);
    } else {
      drawWeaponSprite(ctx, kind, gx, gy, hands.dir, hands);
    }
  };
  const offWeapon = (): void => {
    if (!showWeapon || hands.offDir < 0) return;
    drawWeaponSprite(ctx, kind, cx + hands.ox + 1, ty + hands.oy + 1, hands.offDir, hands);
  };
  const shoulderW = v === 'front' ? -8 : v === 'back' ? 5 : -1;
  const shoulderO = v === 'front' ? 5 : v === 'back' ? -8 : -1;
  const weaponArm = (): void => drawArm(ctx, cx + shoulderW, ty + 1, cx + hands.wx, ty + hands.wy, kit);
  const offArm = (): void => drawArm(ctx, cx + shoulderO, ty + 1, cx + hands.ox, ty + hands.oy, kit);
  const parts = (list: readonly Part[] | undefined): void => {
    if (!list) return;
    for (let i = 0; i < list.length; i++) drawPart(ctx, pal, list[i], cx, ty, sway);
  };
  const shield = cls === 'warrior' && kind === 'sword' && showWeapon && body.shield !== undefined;
  const drawShield = (): void => { if (shield && body.shield) drawPart(ctx, pal, body.shield, cx, ty, 0); };

  // 1) Gövdenin arkasında kalanlar
  if (v === 'back' && hands.behind) weapon();
  if (v === 'back') offWeapon();
  parts(body.behind);
  if (!head.over) drawHead(ctx, cls, head, headX, chinY, pose.blink, sway);
  if (v === 'side') {
    offWeapon();
    offArm();
    drawShield();
  }

  // 2) Bacaklar ve gövde
  if (kit.robe) drawRobeFeet(ctx, cx, kit, pose);
  else drawLegs(ctx, cx, kit, pose);
  drawPart(ctx, pal, body.torso, cx, ty, sway);

  // 3) Kollar, sırt eşyası, baş
  if (v === 'back') { offArm(); weaponArm(); }
  if (v === 'front') offArm();
  if (v !== 'back') weaponArm();
  parts(body.over);
  if (v === 'back') drawShield();
  if (v === 'front') { drawShield(); offWeapon(); if (hands.offDir >= 0) drawHand(ctx, cx + hands.ox, ty + hands.oy, kit); }
  if (head.over) drawHead(ctx, cls, head, headX, chinY, pose.blink, sway);

  // 4) Silah ve silah eli en üstte
  if (v !== 'back' || !hands.behind) {
    weapon();
    drawHand(ctx, cx + hands.wx, ty + hands.wy, kit);
  }
  // Havaya kalkan öbür el başın önünde kalır.
  if (act === 4 && v !== 'back') drawHand(ctx, cx + hands.ox, ty + hands.oy, kit);
}

// ---------- Efektler (konturdan sonra, üstüne) ----------

function drawArc(ctx: Ctx, ox: number, oy: number, r: number, a0: number, a1: number, color: string): void {
  const steps = Math.ceil(Math.abs(a1 - a0) * r);
  for (let k = 0; k <= steps; k++) {
    const t = k / steps;
    const a = a0 + (a1 - a0) * t;
    ctx.globalAlpha = 0.15 + t * 0.75;
    px(ctx, ox + Math.round(Math.cos(a) * r), oy + Math.round(Math.sin(a) * r), 1, 1, color);
    if (t > 0.3) px(ctx, ox + Math.round(Math.cos(a) * (r - 1)), oy + Math.round(Math.sin(a) * (r - 1)), 1, 1, '#ffffff');
    if (t > 0.6) px(ctx, ox + Math.round(Math.cos(a) * (r - 2)), oy + Math.round(Math.sin(a) * (r - 2)), 1, 1, color);
  }
  ctx.globalAlpha = 1;
}

const SPARK_X = [-13, 12, -8, 14, -15, 8, 0, -4] as const;
const SPARK_Y = [-8, -13, -21, -1, 3, -24, -29, 8] as const;

function drawFx(ctx: Ctx, cls: PlayerClass, kind: WeaponKind, pose: Pose): void {
  const act = pose.act;
  const v = pose.view;
  const cx = LAST.cx, ty = LAST.ty;
  const tint = KITS[cls].spark;
  if (act === 2 && !pose.noWeapon) {
    const fam = WEAPON_FAMILY[kind];
    if (fam === 'swing') {
      if (v === 'side') drawArc(ctx, cx + 3, ty + 3, 18, -1.9, 0.75, tint);
      else if (v === 'front') drawArc(ctx, cx - 4, ty + 5, 17, Math.PI * 1.05, Math.PI * 0.2, tint);
      else drawArc(ctx, cx + 4, ty + 1, 18, Math.PI * 0.1, -Math.PI * 0.95, tint);
    } else if (fam === 'thrust') {
      const d = HANDS.dir;
      const hx = cx + HANDS.wx + 1, hy = ty + HANDS.wy + 1;
      for (let i = 8; i <= 20; i += 2) {
        ctx.globalAlpha = 0.25 + (i - 8) * 0.05;
        px(ctx, hx + DIR_X[d] * i - DIR_Y[d] * 3, hy + DIR_Y[d] * i + DIR_X[d] * 3, 1 + Math.abs(DIR_X[d]), 1 + Math.abs(DIR_Y[d]), '#ffffff');
        px(ctx, hx + DIR_X[d] * (i + 1) + DIR_Y[d] * 3, hy + DIR_Y[d] * (i + 1) - DIR_X[d] * 3, 1 + Math.abs(DIR_X[d]), 1 + Math.abs(DIR_Y[d]), tint);
      }
      ctx.globalAlpha = 1;
    }
  }
  if (act === 4) {
    for (let k = 0; k < SPARK_X.length; k++) {
      if (((k + pose.pulse) & 1) === 0) continue;
      const sx = cx + SPARK_X[k], sy = ty + SPARK_Y[k] + (pose.pulse ? -1 : 0);
      ctx.globalAlpha = 0.8;
      px(ctx, sx - 1, sy, 3, 1, tint); px(ctx, sx, sy - 1, 1, 3, tint);
      ctx.globalAlpha = 1;
      px(ctx, sx, sy, 1, 1, '#ffffff');
    }
  }
}

// ---------- Takla ve yere serilme ----------

/**
 * Toplanmış takla pozu (döndürülmeden): baş göğse gömülü, dizler karna
 * çekili, kol dizleri sarmış. Top (CX, GY − 11) çevresinde ~22 px.
 */
function drawTuck(ctx: Ctx, cls: PlayerClass, view: HeroView): void {
  const kit = KITS[cls];
  const art = HERO_ART[cls];
  const cx = CX, ty = GY - 16;
  const dir = view === 'back' ? -1 : 1;
  // Sırt ve göğüs: gövdenin üst yarısı
  drawPart(ctx, art.pal, art.body[view].torso, cx - (view === 'side' ? 2 : 0), ty, 0, 7);
  if (view === 'side') {
    // Karna çekili bacak: uyluk yatay, baldır aşağı, çizme topuğa yakın
    px(ctx, cx - 2, ty + 6, 8, 4, kit.pantM); px(ctx, cx - 2, ty + 6, 8, 1, kit.pantL); px(ctx, cx - 2, ty + 9, 8, 1, kit.pantD);
    px(ctx, cx + 3, ty + 9, 4, 3, kit.pantM); px(ctx, cx + 6, ty + 9, 1, 3, kit.pantD);
    px(ctx, cx + 1, ty + 11, 6, 3, kit.bootM); px(ctx, cx + 1, ty + 11, 6, 1, kit.bootCuff);
    px(ctx, cx + 1, ty + 12, 1, 1, kit.bootL); px(ctx, cx, ty + 13, 7, 1, kit.sole);
    drawHead(ctx, cls, art.head.side, cx + 2, ty + 3, true, 0);
    drawArm(ctx, cx - 3, ty + 4, cx + 4, ty + 6, kit);
    return;
  }
  // Ön/arka: iki diz yan yana, çizmeler altta
  px(ctx, cx - 6, ty + 6, 5, 5, kit.pantM); px(ctx, cx + 1, ty + 6, 5, 5, kit.pantM);
  px(ctx, cx - 6, ty + 6, 5, 1, kit.pantL); px(ctx, cx + 1, ty + 6, 5, 1, kit.pantL);
  px(ctx, cx - 2, ty + 7, 1, 4, kit.pantD); px(ctx, cx + 5, ty + 7, 1, 4, kit.pantD);
  px(ctx, cx - 6, ty + 11, 5, 3, kit.bootM); px(ctx, cx + 1, ty + 11, 5, 3, kit.bootM);
  px(ctx, cx - 6, ty + 11, 5, 1, kit.bootCuff); px(ctx, cx + 1, ty + 11, 5, 1, kit.bootCuff);
  px(ctx, cx - 6, ty + 13, 5, 1, kit.sole); px(ctx, cx + 1, ty + 13, 5, 1, kit.sole);
  drawHead(ctx, cls, art.head[view], cx, ty + 3, true, 0);
  drawArm(ctx, cx - 9 * dir - (dir > 0 ? 0 : 3), ty + 3, cx - 6, ty + 7, kit);
  drawArm(ctx, cx + 6 * dir + (dir > 0 ? 0 : -3), ty + 3, cx + 3, ty + 7, kit);
}

// ---------- Kontur ve kenar ışığı ----------

const NX = [0, 1, 0, -1] as const;
const NY = [-1, 0, 1, 0] as const;

/**
 * Pişirmenin son adımı. Işık sol üstten gelir:
 *   - figürün sol/üst kenarındaki pikseller sıcak beyaza açılır,
 *   - sağ kenardakiler soğuk maviyle parlar (kenar ışığı), alt kenar koyulaşır,
 *   - kontur komşu rengin koyusudur; aydınlık tarafta daha açık ve sıcak,
 *     gölge tarafında daha koyu ve soğuk — hiçbir yerde saf siyah değil.
 */
function finishFigure(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width, h = canvas.height;
  const img = ctx.getImageData(0, 0, w, h);
  const src = img.data;
  const out = new Uint8ClampedArray(src);
  const solid = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < w && y < h && src[(y * w + x) * 4 + 3] > 200;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      if (src[o + 3] > 200) {
        const openL = !solid(x - 1, y), openT = !solid(x, y - 1);
        const openR = !solid(x + 1, y), openB = !solid(x, y + 1);
        if (openL || openT) {
          const k = openL && openT ? 0.34 : 0.2;
          out[o] = src[o] + (255 - src[o]) * k;
          out[o + 1] = src[o + 1] + (246 - src[o + 1]) * k;
          out[o + 2] = src[o + 2] + (220 - src[o + 2]) * k;
        } else if (openR) {
          const k = 0.26;
          out[o] = src[o] + (150 - src[o]) * k;
          out[o + 1] = src[o + 1] + (196 - src[o + 1]) * k;
          out[o + 2] = src[o + 2] + (255 - src[o + 2]) * k;
        } else if (openB) {
          out[o] = src[o] * 0.8; out[o + 1] = src[o + 1] * 0.8; out[o + 2] = src[o + 2] * 0.9;
        }
        continue;
      }
      if (src[o + 3] > 120) continue;
      let r = 0, g = 0, b = 0, n = 0, lit = 0;
      for (let k = 0; k < 4; k++) {
        const xx = x + NX[k], yy = y + NY[k];
        if (!solid(xx, yy)) continue;
        const p = (yy * w + xx) * 4;
        r += src[p]; g += src[p + 1]; b += src[p + 2]; n++;
        // Opak komşu sağda ya da alttaysa bu piksel figürün aydınlık kenarındadır.
        if (k === 1 || k === 2) lit++;
      }
      if (n === 0) continue;
      const f = lit > 0 ? 0.36 : 0.2;
      out[o] = (r / n) * f + (lit > 0 ? 18 : 6);
      out[o + 1] = (g / n) * f * 0.9 + (lit > 0 ? 8 : 4);
      out[o + 2] = (b / n) * (f + 0.06) + (lit > 0 ? 20 : 18);
      out[o + 3] = 255;
    }
  }
  img.data.set(out);
  ctx.putImageData(img, 0, 0);
}

// ---------- Pişirme ve önbellek ----------

const POSE: Pose = { view: 'front', step: -1, bob: 0, sway: 0, blink: false, act: 0, pulse: 0, noWeapon: false };

function makeCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = HERO_CELL;
  c.height = HERO_CELL;
  return c;
}

/** Pişirme sırasında kullanılan iki geçici tuval; her kare için yeniden yaratılmaz. */
let scratchA: HTMLCanvasElement | null = null;
let scratchB: HTMLCanvasElement | null = null;

function scratch(which: 0 | 1): Ctx | null {
  let c = which === 0 ? scratchA : scratchB;
  if (!c) {
    c = makeCanvas();
    if (which === 0) scratchA = c; else scratchB = c;
  }
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, HERO_CELL, HERO_CELL);
  return ctx;
}

/**
 * `src` tuvalindeki figürü çeyrek turlarla (saat yönünde) döndürüp `dst`e
 * koyar: sınır kutusunun ortası karo merkezine, altı `bottom` satırına oturur.
 * Böylece takla hangi fazda olursa olsun yere değer ve hücreden taşmaz.
 */
function placeTurned(srcCtx: Ctx, src: HTMLCanvasElement, dst: Ctx, quarter: number, bottom: number): void {
  const data = srcCtx.getImageData(0, 0, HERO_CELL, HERO_CELL).data;
  let x0 = HERO_CELL, y0 = HERO_CELL, x1 = -1, y1 = -1;
  for (let y = 0; y < HERO_CELL; y++) {
    for (let x = 0; x < HERO_CELL; x++) {
      if (data[(y * HERO_CELL + x) * 4 + 3] < 128) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  if (x1 < 0) return;
  const w = x1 - x0 + 1, h = y1 - y0 + 1;
  const odd = (quarter & 1) === 1;
  const rw = odd ? h : w, rh = odd ? w : h;
  dst.translate(CX + ((rw & 1) === 1 ? 0.5 : 0), bottom - rh / 2);
  dst.rotate(quarter * Math.PI / 2);
  dst.drawImage(src, -(x0 + w / 2), -(y0 + h / 2));
  dst.setTransform(1, 0, 0, 1, 0, 0);
}

const IDLE_BOB = [0, 0, 1, 1] as const;
const IDLE_SWAY = [0, 1, 1, 0] as const;

/**
 * Bir kareyi pişirir. Figür sağa bakar (ya da ön/arka) çizilir; `flip` ile
 * aynalanır, kontur ve kenar ışığı aynadan SONRA hesaplanır ki ışık hep sol
 * üstten gelsin.
 */
function bakeFrame(cls: PlayerClass, kind: WeaponKind, view: HeroView, action: HeroAction, phase: number, flip: boolean): HTMLCanvasElement {
  const c = makeCanvas();
  const ctx = c.getContext('2d');
  const fig = scratch(0);
  if (!ctx || !fig || !scratchA) return c;
  ctx.imageSmoothingEnabled = false;
  const p = POSE;
  p.view = view; p.step = -1; p.bob = 0; p.sway = 0; p.blink = false; p.act = 0; p.pulse = 0; p.noWeapon = false;
  let fx = false;

  if (action === HERO_ACTION.idle) {
    // bit0-1 nefes döngüsü (saç ve kumaş çeyrek faz geriden gelir), bit2 göz kırpma
    const loop = phase & 3;
    p.bob = IDLE_BOB[loop];
    p.sway = IDLE_SWAY[loop];
    p.blink = (phase & 4) !== 0;
    drawFigure(fig, cls, kind, p);
  } else if (action === HERO_ACTION.walk) {
    p.step = phase & 3;
    // Temas karelerinde gövde alçalır, geçişte yükselir.
    p.bob = (p.step & 1) === 1 ? 1 : 0;
    p.sway = view === 'side' ? ((p.step & 1) === 1 ? 1 : 0) : p.step === 1 ? 1 : p.step === 3 ? -1 : 0;
    drawFigure(fig, cls, kind, p);
  } else if (action === HERO_ACTION.attack) {
    const a = Math.min(2, phase & 3);
    p.act = 1 + a;
    p.step = a === 1 ? 1 : -1;
    p.sway = a === 0 ? -1 : a === 1 ? 1 : 0;
    drawFigure(fig, cls, kind, p);
    fx = true;
  } else if (action === HERO_ACTION.cast) {
    p.act = 4;
    p.pulse = phase & 1;
    p.bob = -(phase & 1);
    p.sway = (phase & 1) === 0 ? 1 : -1;
    drawFigure(fig, cls, kind, p);
    fx = true;
  } else if (action === HERO_ACTION.dodge) {
    // Toplanmış figür dört karede bir tur döner.
    const tmp = scratch(1);
    if (tmp && scratchB) {
      drawTuck(tmp, cls, view);
      placeTurned(tmp, scratchB, fig, ((phase & 3) * (view === 'back' ? 3 : 1)) & 3, GY);
    }
  } else {
    // Yere serilmiş: yan görünüm sırtüstü yatar, gözler kapalı, silah yanında.
    const tmp = scratch(1);
    if (tmp && scratchB) {
      p.view = 'side'; p.blink = true; p.noWeapon = true;
      drawFigure(tmp, cls, kind, p);
      placeTurned(tmp, scratchB, fig, 3, GY + 1);
      if (!isHandItem(kind)) {
        drawWeaponSprite(fig, kind, CX - 6, GY + 4, WEAPON_FAMILY[kind] === 'shoot' ? 4 : 2, HANDS_REST);
      } else {
        drawWeaponSprite(fig, kind, CX + 16, GY + (kind === 'lantern' ? -9 : 3), 0, HANDS_REST);
      }
    }
  }

  if (flip) {
    // Karo merkezi (CX) çevresinde ayna: sütun x → 2·CX − 1 − x
    ctx.translate(CX * 2, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(scratchA, 0, 0);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  finishFigure(c);
  if (fx) {
    if (flip) { ctx.translate(CX * 2, 0); ctx.scale(-1, 1); }
    drawFx(ctx, cls, kind, p);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }
  return c;
}

const HANDS_REST = { drawn: false, glow: false, ext: 1 } as const;

function tintFlash(src: HTMLCanvasElement): HTMLCanvasElement {
  const c = makeCanvas();
  const ctx = c.getContext('2d');
  if (!ctx) return c;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(src, 0, 0);
  ctx.globalCompositeOperation = 'source-atop';
  ctx.fillStyle = 'rgba(255, 176, 176, 0.9)';
  ctx.fillRect(0, 0, HERO_CELL, HERO_CELL);
  ctx.globalCompositeOperation = 'source-over';
  return c;
}

/** Silah kimliği → sıra. Anahtar üretirken dize birleştirmemek için. */
const WEAPON_INDEX = new Map<string, number>();
for (let i = 0; i < WEAPONS.length; i++) WEAPON_INDEX.set(WEAPONS[i].id, i);

const FACING_INDEX: Readonly<Record<Direction, number>> = { down: 0, up: 1, right: 2, left: 3 };

/**
 * 18 silah × 4 yön × 6 eylem × 8 faz × 2 olası kare var; aynı anda gereken
 * birkaç yüz. 72×72 kare ~21 KB tutar: 420 kare ≈ 9 MB üst sınır, telefonda
 * dört oyunculu bir odada fiilen bunun çok altında kalır.
 */
const HERO_CACHE_MAX = 420;
const cache = new Map<number, HTMLCanvasElement>();

const keyOf = (weaponIdx: number, facingIdx: number, action: number, phase: number, flash: number): number =>
  ((((weaponIdx * 4 + facingIdx) * 6 + action) * 8 + phase) << 1) | flash;

function store(key: number, c: HTMLCanvasElement): void {
  if (cache.size >= HERO_CACHE_MAX) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, c);
}

/**
 * Önbellekteki kareyi döndürür, yoksa pişirir. `phase` 0..7:
 *   idle — bit0-1 nefes döngüsü, bit2 göz kırpma · walk — adım (0..3) ·
 *   attack — 0 hazırlık, 1 vuruş, 2 toparlanma · cast — parıltı (0..1) ·
 *   dodge — takla (0..3) · downed — 0
 */
export function getHeroSprite(
  cls: PlayerClass, facing: Direction, action: HeroAction, phase: number, weaponId?: string, flash = false,
): HTMLCanvasElement {
  const def = resolveWeapon(cls, weaponId);
  const wi = WEAPON_INDEX.get(def.id) ?? 0;
  const fi = FACING_INDEX[facing];
  const ph = action === HERO_ACTION.idle ? phase & 7 : phase & 3;
  const key = keyOf(wi, fi, action, ph, flash ? 1 : 0);
  let c = cache.get(key);
  if (c) {
    // LRU: en son kullanılan sona
    cache.delete(key);
    cache.set(key, c);
    return c;
  }
  if (flash) {
    c = tintFlash(getHeroSprite(cls, facing, action, ph, weaponId, false));
  } else {
    const view: HeroView = facing === 'down' ? 'front' : facing === 'up' ? 'back' : 'side';
    c = bakeFrame(cls, def.kind, view, action, ph, facing === 'left');
  }
  store(key, c);
  return c;
}

/** (x, y) varlığın 16×16 karosunun sol üst köşesi. */
export function drawHero(
  ctx: Ctx, x: number, y: number,
  cls: PlayerClass, facing: Direction, action: HeroAction, phase: number, weaponId?: string, flash = false,
): void {
  ctx.drawImage(getHeroSprite(cls, facing, action, phase, weaponId, flash), Math.floor(x) - HERO_OX, Math.floor(y) - HERO_OY);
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

/** Testler ve HMR için. */
export function clearHeroCache(): void {
  cache.clear();
}
