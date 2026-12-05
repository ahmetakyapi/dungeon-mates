// ==========================================
// Dungeon Mates — Silah sprite'ları
//
// 18 silahın (sınıf başına üç) piksel çizimi. Saplı silahlar sekiz yönde
// prosedürel çizilir: kabza noktası + yön verilir, namlu/sap o yöne uzanır.
// Kitap, fener, şişe gibi yönsüz olanlar elin çevresine ekran uzayında çizilir.
// Buradaki her şey pişirme anında çalışır (HeroSprites önbelleğe alır); kare
// başına çağrılmaz.
// ==========================================

import { WEAPON_BY_ID, WEAPONS, type WeaponKind } from '../../../shared/types';

type Ctx = CanvasRenderingContext2D;

const px = (ctx: Ctx, x: number, y: number, w: number, h: number, color: string): void => {
  ctx.fillStyle = color;
  ctx.fillRect(Math.floor(x), Math.floor(y), w, h);
};

/** Yönler: 0 K, 1 KD, 2 D, 3 GD, 4 G, 5 GB, 6 B, 7 KB. */
export const DIR_X = [0, 1, 1, 1, 0, -1, -1, -1] as const;
export const DIR_Y = [-1, -1, 0, 1, 1, 1, 0, -1] as const;

/**
 * Kabzadan `i` piksel ileride, eksene dik `j` piksel yanda tek nokta.
 * Çapraz yönlerde (i, j) kafesi piksellerin yalnız yarısını örttüğü için
 * `fill` verilirse nokta 1×2 çizilir; dolu yüzeyler (namlu, balta ağzı) böyle
 * deliksiz çıkar, tek piksellik saplar ise ince kalır.
 */
const dot = (ctx: Ctx, x: number, y: number, d: number, i: number, j: number, color: string, fill = false): void => {
  const dx = DIR_X[d], dy = DIR_Y[d];
  const X = x + dx * i - dy * j;
  const Y = y + dy * i + dx * j;
  px(ctx, X, Y, 1, fill && (d & 1) === 1 ? 2 : 1, color);
};
const line = (ctx: Ctx, x: number, y: number, d: number, a: number, b: number, j: number, color: string, fill = false): void => {
  for (let i = a; i <= b; i++) dot(ctx, x, y, d, i, j, color, fill);
};
const atX = (x: number, d: number, i: number, j = 0): number => x + DIR_X[d] * i - DIR_Y[d] * j;
const atY = (y: number, d: number, i: number, j = 0): number => y + DIR_Y[d] * i + DIR_X[d] * j;

const STEEL = { d: '#56637d', m: '#aab7cc', l: '#dfe7f2', hi: '#ffffff' } as const;
const WOOD = { d: '#4a2f1b', m: '#7a5230', l: '#a97a48' } as const;
const GOLD = { d: '#a8741a', m: '#f2bd3c', l: '#ffe89a' } as const;

export type WeaponDrawOpts = {
  /** Yay/arbalet: kiriş gerili ve ok takılı. */
  drawn?: boolean;
  /** Asa/kitap/fener: büyü anı — uç parlar. */
  glow?: boolean;
  /** 1: figür ölçeğinde uzun silah (kahramanın elinde); 0: ikon ölçeği. */
  ext?: number;
};

/** Saldırı animasyonu ailesi. */
export type WeaponFamily = 'swing' | 'thrust' | 'cast' | 'shoot' | 'throw';

export const WEAPON_FAMILY: Readonly<Record<WeaponKind, WeaponFamily>> = {
  sword: 'swing', axe: 'swing', spear: 'thrust',
  staff_fire: 'cast', staff_frost: 'cast', tome: 'cast',
  bow: 'shoot', crossbow: 'shoot', twin_bow: 'shoot',
  staff_holy: 'cast', mace: 'swing', lantern: 'cast',
  daggers: 'swing', saber: 'swing', shuriken: 'throw',
  flask_acid: 'throw', flask_fire: 'throw', bomb: 'throw',
};

/** Elde dik tutulan uzun saplılar (asa, mızrak). */
export const isPolearm = (k: WeaponKind): boolean =>
  k === 'staff_fire' || k === 'staff_frost' || k === 'staff_holy' || k === 'spear';
/** Yönü olmayan, elin yanında duran nesneler. */
export const isHandItem = (k: WeaponKind): boolean =>
  k === 'tome' || k === 'lantern' || k === 'shuriken' || k === 'flask_acid' || k === 'flask_fire' || k === 'bomb';

// ---------- Saplı / namlulu silahlar ----------

function drawSword(ctx: Ctx, x: number, y: number, d: number, e: number): void {
  const diag = (d & 1) === 1;
  const n = e * 4;
  dot(ctx, x, y, d, -2, 0, GOLD.m);
  line(ctx, x, y, d, -1, 0, 0, '#6b2d2d');
  line(ctx, x, y, d, 2, 11 + n, 0, STEEL.m, true);
  line(ctx, x, y, d, 2, 10 + n, 0, STEEL.l);
  if (!diag) line(ctx, x, y, d, 2, 9 + n, 1, STEEL.d);
  dot(ctx, x, y, d, 12 + n, 0, STEEL.hi);
  dot(ctx, x, y, d, 5, 0, STEEL.hi);
  dot(ctx, x, y, d, 6, 0, STEEL.hi);
  if (e > 0) { dot(ctx, x, y, d, 7, 0, STEEL.hi); dot(ctx, x, y, d, 12, 0, STEEL.hi); }
  for (let j = -2; j <= (diag ? 2 : 3); j++) dot(ctx, x, y, d, 1, j, j === -2 || j >= 2 ? GOLD.d : GOLD.m, true);
}

const AXE_REACH = [2, 4, 5, 5, 4, 2] as const;
const AXE_REACH_BIG = [2, 4, 5, 6, 5, 4, 2] as const;

function drawAxe(ctx: Ctx, x: number, y: number, d: number, e: number): void {
  const n = e * 3;
  line(ctx, x, y, d, -3 - e, 11 + n, 0, WOOD.m);
  line(ctx, x, y, d, -3 - e, -2, 0, WOOD.d);
  dot(ctx, x, y, d, 12 + n, 0, GOLD.m);
  // Çift ağızlı baş: iki yana hilal.
  const reach = e > 0 ? AXE_REACH_BIG : AXE_REACH;
  for (let k = 0; k < reach.length; k++) {
    const i = 5 + n - e + k;
    for (let j = 1; j <= reach[k]; j++) {
      const edge = j === reach[k];
      dot(ctx, x, y, d, i, j, edge ? STEEL.hi : j === 1 ? STEEL.d : STEEL.m, true);
      dot(ctx, x, y, d, i, -j, edge ? STEEL.l : j === 1 ? STEEL.d : STEEL.m, true);
    }
  }
  dot(ctx, x, y, d, 7 + n, 0, GOLD.m, true);
  dot(ctx, x, y, d, 8 + n, 0, GOLD.l, true);
}

function drawSpear(ctx: Ctx, x: number, y: number, d: number, e: number): void {
  const n = e * 3;
  line(ctx, x, y, d, -8 - e * 4, 12 + n, 0, WOOD.m);
  line(ctx, x, y, d, -8 - e * 4, -7 - e * 4, 0, STEEL.d);
  dot(ctx, x, y, d, 11 + n, 1, '#e23b3b', true);
  dot(ctx, x, y, d, 11 + n, -1, '#e23b3b', true);
  dot(ctx, x, y, d, 10 + n, 1, '#9c1f2c', true);
  dot(ctx, x, y, d, 12 + n, 0, GOLD.m, true);
  for (let i = 13 + n; i <= 17 + n + e; i++) {
    const half = i <= 14 + n + e ? 1 : 0;
    for (let j = -half; j <= half; j++) dot(ctx, x, y, d, i, j, j === 0 ? STEEL.l : STEEL.m, true);
  }
  dot(ctx, x, y, d, 17 + n + e, 0, STEEL.hi);
}

function staffHead(ctx: Ctx, x: number, y: number, d: number, at: number): { hx: number; hy: number } {
  return { hx: atX(x, d, at), hy: atY(y, d, at) };
}

function drawFireStaff(ctx: Ctx, x: number, y: number, d: number, glow: boolean, e: number): void {
  const n = e * 3;
  line(ctx, x, y, d, -8 - e * 4, 10 + n, 0, '#5b3320');
  line(ctx, x, y, d, -2, 0, 0, '#8a5a34');
  dot(ctx, x, y, d, 10 + n, 1, GOLD.m, true); dot(ctx, x, y, d, 10 + n, -1, GOLD.m, true);
  dot(ctx, x, y, d, 11 + n, 2, GOLD.l, true); dot(ctx, x, y, d, 11 + n, -2, GOLD.l, true);
  dot(ctx, x, y, d, 12 + n, 2, GOLD.m, true); dot(ctx, x, y, d, 12 + n, -2, GOLD.m, true);
  const { hx, hy } = staffHead(ctx, x, y, d, 13 + n);
  if (glow) {
    ctx.globalAlpha = 0.55;
    px(ctx, hx - 3, hy - 2, 7, 5, '#ffb347'); px(ctx, hx - 2, hy - 3, 5, 7, '#ffb347');
    ctx.globalAlpha = 1;
  }
  px(ctx, hx - 1, hy - 2, 3, 5, '#e2451f'); px(ctx, hx - 2, hy - 1, 5, 3, '#e2451f');
  px(ctx, hx - 1, hy - 1, 3, 3, '#ff8a2a');
  px(ctx, hx - 1, hy - 1, 2, 2, '#ffd75e'); px(ctx, hx - 1, hy - 1, 1, 1, '#ffffff');
  if (glow) { px(ctx, hx, hy - 4, 1, 1, '#fff2a8'); px(ctx, hx + 3, hy - 3, 1, 1, '#ffd75e'); px(ctx, hx - 3, hy + 2, 1, 1, '#ffd75e'); }
}

function drawFrostStaff(ctx: Ctx, x: number, y: number, d: number, glow: boolean, e: number): void {
  const n = e * 3;
  line(ctx, x, y, d, -8 - e * 4, 10 + n, 0, '#8fa3c2');
  line(ctx, x, y, d, -2, 0, 0, '#dbe6f5');
  dot(ctx, x, y, d, 10 + n, 1, '#dbe6f5', true); dot(ctx, x, y, d, 10 + n, -1, '#dbe6f5', true);
  const { hx, hy } = staffHead(ctx, x, y, d, 14 + n);
  if (glow) {
    ctx.globalAlpha = 0.5;
    px(ctx, hx - 3, hy - 3, 7, 7, '#9be7ff');
    ctx.globalAlpha = 1;
  }
  // Elmas biçimli buz kristali + iki yan diken.
  px(ctx, hx, hy - 4, 1, 9, '#2f8fd6');
  px(ctx, hx - 1, hy - 3, 3, 6, '#49b6f0');
  px(ctx, hx - 2, hy - 1, 5, 3, '#49b6f0');
  px(ctx, hx - 1, hy - 2, 2, 3, '#b8ecff'); px(ctx, hx - 1, hy - 3, 1, 2, '#ffffff');
  px(ctx, hx + 1, hy + 1, 1, 2, '#2f8fd6');
  px(ctx, hx - 3, hy, 1, 1, '#b8ecff'); px(ctx, hx + 3, hy, 1, 1, '#b8ecff');
  if (glow) { px(ctx, hx - 3, hy - 4, 1, 1, '#ffffff'); px(ctx, hx + 3, hy - 3, 1, 1, '#ffffff'); px(ctx, hx + 2, hy + 4, 1, 1, '#b8ecff'); }
}

function drawHolyStaff(ctx: Ctx, x: number, y: number, d: number, glow: boolean, e: number): void {
  const n = e * 3;
  line(ctx, x, y, d, -8 - e * 4, 10 + n, 0, '#e9e4f2');
  line(ctx, x, y, d, -8 - e * 4, -7 - e * 4, 0, GOLD.m);
  line(ctx, x, y, d, -1, 0, 0, GOLD.m);
  dot(ctx, x, y, d, 9 + n, 0, GOLD.d);
  const { hx, hy } = staffHead(ctx, x, y, d, 13 + n);
  if (glow) {
    ctx.globalAlpha = 0.5;
    px(ctx, hx - 4, hy - 3, 9, 7, '#fff3a8'); px(ctx, hx - 3, hy - 4, 7, 9, '#fff3a8');
    ctx.globalAlpha = 1;
  }
  // Altın halka, ortasında taş; üstte küçük hilal uçlar.
  px(ctx, hx - 1, hy - 3, 3, 1, GOLD.l); px(ctx, hx - 1, hy + 3, 3, 1, GOLD.d);
  px(ctx, hx - 3, hy - 1, 1, 3, GOLD.m); px(ctx, hx + 3, hy - 1, 1, 3, GOLD.d);
  px(ctx, hx - 2, hy - 2, 1, 1, GOLD.l); px(ctx, hx + 2, hy - 2, 1, 1, GOLD.m);
  px(ctx, hx - 2, hy + 2, 1, 1, GOLD.m); px(ctx, hx + 2, hy + 2, 1, 1, GOLD.d);
  px(ctx, hx - 1, hy - 1, 3, 3, '#3fcfc0'); px(ctx, hx - 1, hy - 1, 1, 1, '#eafffb'); px(ctx, hx + 1, hy + 1, 1, 1, '#1f8f88');
  px(ctx, hx - 3, hy - 4, 1, 2, GOLD.l); px(ctx, hx + 3, hy - 4, 1, 2, GOLD.l);
  if (glow) { px(ctx, hx, hy - 6, 1, 2, '#ffffff'); px(ctx, hx - 5, hy, 1, 1, '#ffffff'); px(ctx, hx + 5, hy, 1, 1, '#ffffff'); }
}

function drawMace(ctx: Ctx, x: number, y: number, d: number, glow: boolean, e: number): void {
  const n = e * 2;
  line(ctx, x, y, d, -2, 6 + n, 0, '#e9e4f2');
  line(ctx, x, y, d, -2, -1, 0, GOLD.d);
  dot(ctx, x, y, d, 3, 0, GOLD.m);
  const hx = atX(x, d, 9 + n), hy = atY(y, d, 9 + n);
  if (glow) {
    ctx.globalAlpha = 0.45;
    px(ctx, hx - 4, hy - 4, 9, 9, '#fff3a8');
    ctx.globalAlpha = 1;
  }
  // Kanatlı altın baş: 5×5 gövde + dört yöne diş.
  px(ctx, hx - 2, hy - 2, 5, 5, GOLD.m);
  px(ctx, hx - 2, hy + 1, 5, 2, GOLD.d);
  px(ctx, hx - 1, hy - 2, 2, 2, GOLD.l); px(ctx, hx - 1, hy - 2, 1, 1, '#ffffff');
  px(ctx, hx, hy - 4, 1, 2, GOLD.l); px(ctx, hx, hy + 3, 1, 2, GOLD.d);
  px(ctx, hx - 4, hy, 2, 1, GOLD.m); px(ctx, hx + 3, hy, 2, 1, GOLD.d);
  px(ctx, hx - 3, hy - 3, 1, 1, GOLD.l); px(ctx, hx + 3, hy - 3, 1, 1, GOLD.m);
  px(ctx, hx - 3, hy + 3, 1, 1, GOLD.d); px(ctx, hx + 3, hy + 3, 1, 1, GOLD.d);
  px(ctx, hx, hy, 1, 1, '#ff7a3a');
}

function drawDagger(ctx: Ctx, x: number, y: number, d: number, e: number): void {
  line(ctx, x, y, d, -1, 0, 0, '#1c2530');
  dot(ctx, x, y, d, -2, 0, '#58e0f0');
  for (let j = -1; j <= 1; j++) dot(ctx, x, y, d, 1, j, GOLD.d, true);
  line(ctx, x, y, d, 2, 6 + e * 2, 0, STEEL.m, true);
  line(ctx, x, y, d, 2, 5 + e * 2, 0, STEEL.l);
  dot(ctx, x, y, d, 7 + e * 2, 0, STEEL.hi);
}

const SABER_CURVE = [0, 0, 0, 0, 0, -1, -1, -2, -2, -3] as const;
const SABER_CURVE_BIG = [0, 0, 0, 0, 0, 0, -1, -1, -1, -2, -2, -3, -4] as const;

function drawSaber(ctx: Ctx, x: number, y: number, d: number, e: number): void {
  line(ctx, x, y, d, -2, 0, 0, '#7a1f2c');
  dot(ctx, x, y, d, -3, 0, GOLD.m);
  for (let j = -1; j <= 2; j++) dot(ctx, x, y, d, 1, j, j === 2 ? GOLD.l : GOLD.m, true);
  dot(ctx, x, y, d, 0, 2, GOLD.d, true); // el koruması
  // Ucu geriye kıvrılan geniş ağız.
  const curve = e > 0 ? SABER_CURVE_BIG : SABER_CURVE;
  const last = curve.length - 1;
  for (let k = 0; k < curve.length; k++) {
    const i = 2 + k, j = curve[k];
    dot(ctx, x, y, d, i, j, STEEL.l, true);
    if (k >= 1 && k <= last - 1) dot(ctx, x, y, d, i, j + 1, k >= 3 && k <= last - 2 ? STEEL.hi : STEEL.m, true);
    if (k >= 4 && k <= last - 2) dot(ctx, x, y, d, i, j + 2, STEEL.m, true);
    if (k >= 2) dot(ctx, x, y, d, i, j - 1, STEEL.d, true);
  }
  dot(ctx, x, y, d, 3 + last, curve[last], STEEL.hi);
}

// Yay: kabza eksen üstünde, kollar geriye kıvrılır. Yalnız dik yönlerde çizilir.
const BOW_CURVE = [0, 0, 0, 1, 1, 2, 3] as const;
const BOW_CURVE_BIG = [0, 0, 0, 0, 1, 1, 1, 2, 3] as const;

function drawBow(ctx: Ctx, x: number, y: number, d: number, drawn: boolean, twin: boolean, e: number): void {
  const curve = e > 0 ? BOW_CURVE_BIG : BOW_CURVE;
  const half = curve.length - 1;
  const back = curve[half];
  const wood = twin ? '#1f7a72' : WOOD.m;
  const woodL = twin ? '#5fd6c4' : WOOD.l;
  for (let j = -half; j <= half; j++) {
    const a = -curve[Math.abs(j)];
    dot(ctx, x, y, d, a, j, Math.abs(j) <= 1 ? (twin ? GOLD.m : WOOD.d) : j < 0 ? woodL : wood);
    if (twin && Math.abs(j) >= 2 && Math.abs(j) < half) dot(ctx, x, y, d, a - 1, j, GOLD.m);
  }
  dot(ctx, x, y, d, -back, -half, GOLD.l); dot(ctx, x, y, d, -back, half, GOLD.d);
  // Kiriş
  ctx.globalAlpha = 0.9;
  for (let j = 1 - half; j <= half - 1; j++) {
    const pull = drawn ? Math.round((half - 1 - Math.abs(j)) * 0.8) : 0;
    dot(ctx, x, y, d, -back - pull, j, '#efe9d6');
  }
  ctx.globalAlpha = 1;
  if (drawn) {
    const tail = -back - 3 - e * 2;
    for (let k = 0; k < (twin ? 2 : 1); k++) {
      const j = twin ? (k === 0 ? -2 : 2) : 0;
      line(ctx, x, y, d, tail, 3 + e, j, '#d9c7a0');
      dot(ctx, x, y, d, 4 + e, j, STEEL.l); dot(ctx, x, y, d, 5 + e, j, STEEL.hi);
      dot(ctx, x, y, d, tail, j, '#e23b3b'); dot(ctx, x, y, d, tail + 1, j, '#ffffff');
    }
  }
}

function drawCrossbow(ctx: Ctx, x: number, y: number, d: number, drawn: boolean, e: number): void {
  line(ctx, x, y, d, -4 - e, 6, 0, WOOD.m);
  line(ctx, x, y, d, -4 - e, 4, 1, WOOD.d);
  line(ctx, x, y, d, -4 - e, -3, 0, WOOD.l);
  dot(ctx, x, y, d, 7, 0, STEEL.m); dot(ctx, x, y, d, 7, 1, STEEL.d);
  // Çelik kollar
  const arm = 5 + e;
  for (let j = -arm; j <= arm; j++) {
    const back = Math.abs(j) >= 5 ? 2 : Math.abs(j) >= 3 ? 1 : 0;
    dot(ctx, x, y, d, 5 - back, j, Math.abs(j) >= 4 ? STEEL.l : STEEL.d);
    if (e > 0 && Math.abs(j) >= 2) dot(ctx, x, y, d, 6 - back, j, STEEL.d);
  }
  // Kiriş
  ctx.globalAlpha = 0.9;
  for (let j = -4; j <= 4; j++) {
    const pull = drawn ? Math.round((4 - Math.abs(j)) * 0.9) : 0;
    dot(ctx, x, y, d, 2 - pull, j, '#efe9d6');
  }
  ctx.globalAlpha = 1;
  if (drawn) {
    line(ctx, x, y, d, -1, 7, -1, '#d9c7a0');
    dot(ctx, x, y, d, 8, -1, STEEL.hi); dot(ctx, x, y, d, -1, -1, '#e23b3b');
  }
}

// ---------- Elde duran nesneler (ekran uzayı) ----------

function drawTome(ctx: Ctx, x: number, y: number, glow: boolean): void {
  // Açık kitap: iki sayfa, lacivert kapak, altın şimşek.
  px(ctx, x - 4, y - 4, 9, 6, '#2b2f8f');
  px(ctx, x - 4, y + 1, 9, 1, '#1a1c5c');
  px(ctx, x - 3, y - 4, 3, 5, '#f4edd8'); px(ctx, x + 1, y - 4, 3, 5, '#e2d8bd');
  px(ctx, x, y - 4, 1, 6, '#1a1c5c');
  px(ctx, x - 2, y - 3, 1, 1, '#8b7fd6'); px(ctx, x - 3, y - 1, 2, 1, '#8b7fd6');
  px(ctx, x + 2, y - 3, 1, 1, '#f2bd3c'); px(ctx, x + 1, y - 2, 2, 1, '#f2bd3c'); px(ctx, x + 2, y - 1, 1, 1, '#f2bd3c');
  px(ctx, x - 4, y - 4, 1, 1, GOLD.m); px(ctx, x + 4, y - 4, 1, 1, GOLD.m);
  if (glow) {
    // Sayfalardan yükselen şimşek
    px(ctx, x, y - 7, 1, 2, '#fff7a8'); px(ctx, x + 1, y - 9, 1, 2, '#ffffff'); px(ctx, x, y - 11, 1, 2, '#fff7a8');
    px(ctx, x - 1, y - 12, 1, 1, '#9be7ff');
    px(ctx, x - 3, y - 7, 1, 1, '#9be7ff'); px(ctx, x + 3, y - 8, 1, 1, '#9be7ff');
  }
}

function drawLantern(ctx: Ctx, x: number, y: number, glow: boolean): void {
  // Elden kısa bir zincirle sarkar.
  px(ctx, x, y + 1, 1, 2, GOLD.d);
  if (glow) {
    ctx.globalAlpha = 0.4;
    px(ctx, x - 5, y + 2, 11, 10, '#b8ffb0'); px(ctx, x - 4, y + 1, 9, 12, '#b8ffb0');
    ctx.globalAlpha = 1;
  } else {
    ctx.globalAlpha = 0.22;
    px(ctx, x - 4, y + 3, 9, 8, '#b8ffb0');
    ctx.globalAlpha = 1;
  }
  px(ctx, x - 1, y + 3, 3, 1, GOLD.l);
  px(ctx, x - 2, y + 4, 5, 1, GOLD.m);
  px(ctx, x - 2, y + 5, 5, 4, '#d8ffc2');
  px(ctx, x - 1, y + 5, 3, 4, '#f6ffd9'); px(ctx, x, y + 6, 1, 2, '#ffffff');
  px(ctx, x - 2, y + 5, 1, 4, GOLD.d); px(ctx, x + 2, y + 5, 1, 4, GOLD.d);
  px(ctx, x - 2, y + 9, 5, 1, GOLD.m); px(ctx, x - 1, y + 10, 3, 1, GOLD.d);
}

function drawShuriken(ctx: Ctx, x: number, y: number): void {
  px(ctx, x, y - 3, 1, 7, STEEL.m); px(ctx, x - 3, y, 7, 1, STEEL.m);
  px(ctx, x - 1, y - 1, 3, 3, STEEL.d);
  px(ctx, x, y - 3, 1, 1, STEEL.hi); px(ctx, x - 3, y, 1, 1, STEEL.hi); px(ctx, x + 3, y, 1, 1, STEEL.l); px(ctx, x, y + 3, 1, 1, STEEL.l);
  px(ctx, x - 1, y - 2, 1, 1, STEEL.l); px(ctx, x + 1, y + 2, 1, 1, STEEL.l); px(ctx, x + 2, y - 1, 1, 1, STEEL.l); px(ctx, x - 2, y + 1, 1, 1, STEEL.l);
  px(ctx, x, y, 1, 1, '#58e0f0');
}

function drawAcidFlask(ctx: Ctx, x: number, y: number): void {
  px(ctx, x - 1, y - 6, 2, 1, '#8a5f1e');
  px(ctx, x - 1, y - 5, 2, 2, '#d7f5e6');
  px(ctx, x - 2, y - 3, 4, 4, '#6fd42a'); px(ctx, x - 3, y - 2, 6, 2, '#6fd42a');
  px(ctx, x - 2, y - 3, 4, 1, '#d7f5e6');
  px(ctx, x - 2, y, 4, 1, '#3f8f1c');
  px(ctx, x - 2, y - 2, 1, 1, '#eaffb0'); px(ctx, x + 1, y - 1, 1, 1, '#c6f76a');
}

function drawFireFlask(ctx: Ctx, x: number, y: number): void {
  // Uzun boyunlu şişe, ağzında yanan bez.
  px(ctx, x - 1, y - 9, 1, 1, '#fff2a8'); px(ctx, x, y - 8, 1, 1, '#ffb347'); px(ctx, x - 1, y - 8, 1, 1, '#ff7a2a');
  px(ctx, x - 1, y - 7, 2, 1, '#e9e4d0');
  px(ctx, x - 1, y - 6, 2, 2, '#f7d9c0');
  px(ctx, x - 2, y - 4, 4, 5, '#e2451f');
  px(ctx, x - 2, y - 4, 4, 1, '#f7d9c0');
  px(ctx, x - 2, y - 3, 4, 2, '#ff8a2a');
  px(ctx, x - 2, y, 4, 1, '#9c2414');
  px(ctx, x - 2, y - 3, 1, 2, '#ffd75e');
}

function drawBomb(ctx: Ctx, x: number, y: number): void {
  px(ctx, x - 2, y - 6, 5, 7, '#2b2f3a'); px(ctx, x - 3, y - 5, 7, 5, '#2b2f3a');
  px(ctx, x - 2, y - 5, 2, 2, '#5d6577'); px(ctx, x - 2, y - 5, 1, 1, '#9aa3b5');
  px(ctx, x - 3, y - 2, 7, 1, '#b8862c');
  px(ctx, x + 1, y - 1, 2, 1, '#14161d');
  px(ctx, x, y - 7, 1, 1, '#8a5f1e'); px(ctx, x + 1, y - 8, 1, 1, '#8a5f1e');
  px(ctx, x + 2, y - 9, 1, 1, '#ffd75e'); px(ctx, x + 2, y - 10, 1, 1, '#ffffff'); px(ctx, x + 3, y - 9, 1, 1, '#ff7a2a');
}

/**
 * Bir silahı kabza noktası (x, y) ve yönüyle çizer. Yönsüz nesneler yönü
 * yok sayar.
 */
export function drawWeaponSprite(
  ctx: Ctx, kind: WeaponKind, x: number, y: number, dir: number, opts?: WeaponDrawOpts,
): void {
  const glow = opts?.glow ?? false;
  const drawn = opts?.drawn ?? false;
  const e = opts?.ext ?? 0;
  switch (kind) {
    case 'sword': drawSword(ctx, x, y, dir, e); break;
    case 'axe': drawAxe(ctx, x, y, dir, e); break;
    case 'spear': drawSpear(ctx, x, y, dir, e); break;
    case 'staff_fire': drawFireStaff(ctx, x, y, dir, glow, e); break;
    case 'staff_frost': drawFrostStaff(ctx, x, y, dir, glow, e); break;
    case 'staff_holy': drawHolyStaff(ctx, x, y, dir, glow, e); break;
    case 'mace': drawMace(ctx, x, y, dir, glow, e); break;
    case 'daggers': drawDagger(ctx, x, y, dir, e); break;
    case 'saber': drawSaber(ctx, x, y, dir, e); break;
    case 'bow': drawBow(ctx, x, y, dir, drawn, false, e); break;
    case 'twin_bow': drawBow(ctx, x, y, dir, drawn, true, e); break;
    case 'crossbow': drawCrossbow(ctx, x, y, dir, drawn, e); break;
    case 'tome': drawTome(ctx, x, y, glow); break;
    case 'lantern': drawLantern(ctx, x, y, glow); break;
    case 'shuriken': drawShuriken(ctx, x, y); break;
    case 'flask_acid': drawAcidFlask(ctx, x, y); break;
    case 'flask_fire': drawFireFlask(ctx, x, y); break;
    case 'bomb': drawBomb(ctx, x, y); break;
  }
}

// ---------- Kontur ----------

/**
 * Seçici kontur: saydam olup opak komşusu bulunan her piksel, o komşunun
 * renginin koyusuyla boyanır. Tek renk siyah çerçeveden yumuşak, ama figürü
 * her zeminden ayırmaya yeter. Pişirme anında bir kez çalışır.
 */
export function bakeSelout(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width, h = canvas.height;
  const img = ctx.getImageData(0, 0, w, h);
  const src = img.data;
  const out = new Uint8ClampedArray(src);
  const NX = [0, 1, 0, -1], NY = [-1, 0, 1, 0];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      if (src[o + 3] > 120) continue;
      let r = 0, g = 0, b = 0, n = 0;
      for (let k = 0; k < 4; k++) {
        const xx = x + NX[k], yy = y + NY[k];
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const p = (yy * w + xx) * 4;
        if (src[p + 3] > 200) { r += src[p]; g += src[p + 1]; b += src[p + 2]; n++; }
      }
      if (n === 0) continue;
      out[o] = (r / n) * 0.2 + 6;
      out[o + 1] = (g / n) * 0.16 + 4;
      out[o + 2] = (b / n) * 0.24 + 14;
      out[o + 3] = 255;
    }
  }
  img.data.set(out);
  ctx.putImageData(img, 0, 0);
}

// ---------- İkonlar ----------

export const WEAPON_ICON_SIZE = 24;
const iconCache = new Map<string, HTMLCanvasElement>();

function bakeIcon(kind: WeaponKind): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = WEAPON_ICON_SIZE;
  c.height = WEAPON_ICON_SIZE;
  const ctx = c.getContext('2d');
  if (!ctx) return c;
  ctx.imageSmoothingEnabled = false;
  const S = WEAPON_ICON_SIZE;
  switch (kind) {
    case 'sword': case 'saber': drawWeaponSprite(ctx, kind, 6, S - 7, 1); break;
    case 'axe': drawWeaponSprite(ctx, kind, 7, S - 7, 1); break;
    case 'daggers':
      drawWeaponSprite(ctx, kind, 5, S - 6, 1);
      drawWeaponSprite(ctx, kind, S - 6, S - 6, 7);
      break;
    case 'spear': drawWeaponSprite(ctx, kind, 9, S - 10, 1); break;
    case 'staff_fire': case 'staff_frost': case 'staff_holy': drawWeaponSprite(ctx, kind, 8, S - 9, 1, { glow: true }); break;
    case 'mace': drawWeaponSprite(ctx, kind, 6, S - 6, 1); break;
    case 'bow': case 'twin_bow': drawWeaponSprite(ctx, kind, 14, 12, 2, { drawn: true }); break;
    case 'crossbow': drawWeaponSprite(ctx, kind, 10, 12, 2, { drawn: true }); break;
    case 'tome': drawWeaponSprite(ctx, kind, 12, 16, 0, { glow: true }); break;
    case 'lantern': drawWeaponSprite(ctx, kind, 12, 5, 0, { glow: true }); break;
    case 'shuriken': drawWeaponSprite(ctx, kind, 12, 12, 0); break;
    case 'flask_acid': case 'flask_fire': drawWeaponSprite(ctx, kind, 12, 16, 0); break;
    case 'bomb': drawWeaponSprite(ctx, kind, 11, 18, 0); break;
  }
  bakeSelout(c);
  return c;
}

/** Önbelleğe alınmış 24×24 ikon tuvali (HUD, dükkân, ganimet için). */
export function getWeaponIcon(id: string): HTMLCanvasElement {
  const def = WEAPON_BY_ID[id] ?? WEAPONS[0];
  let c = iconCache.get(def.id);
  if (!c) {
    c = bakeIcon(def.kind);
    iconCache.set(def.id, c);
  }
  return c;
}

/**
 * Silah ikonunu tek başına çizer. (x, y) 24×24 kutunun sol üst köşesi,
 * `scale` tam sayı büyütme. Bilinmeyen kimlik ilk silaha düşer.
 */
export function drawWeaponIcon(ctx: Ctx, id: string, x: number, y: number, scale = 1): void {
  const icon = getWeaponIcon(id);
  const prev = ctx.imageSmoothingEnabled;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(icon, Math.floor(x), Math.floor(y), WEAPON_ICON_SIZE * scale, WEAPON_ICON_SIZE * scale);
  ctx.imageSmoothingEnabled = prev;
}
