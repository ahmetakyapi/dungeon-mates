// ==========================================
// Dungeon Mates — Silah ikonları ve saldırı aileleri
//
// 18 silahın (sınıf başına üç) ikonu: HUD yuvası, dükkân kartı ve yerdeki
// silah (`WeaponHud`, `WeaponShopCard`, `WeaponFx`). İkon, kahramanın elindeki
// vektör silahın kendisidir (`ChibiHero.drawWeapon`): 24×24 mantıksal kutuya
// oturtulur, dış kontur ve yumuşak kenar ışığıyla istenen yoğunlukta bir kez
// pişirilir. Kare başına yalnız `drawImage` çalışır; önbellek (silah ×
// yoğunluk basamağı) sınırlıdır.
//
// Buradan ayrıca saldırı ailesi (`WEAPON_FAMILY`) ve tür yardımcıları
// (`isPolearm`, `isHandItem`) okunur.
// ==========================================

import { WEAPON_BY_ID, WEAPONS, type WeaponKind } from '../../../shared/types';
import { drawWeapon } from './ChibiHero';

type Ctx = CanvasRenderingContext2D;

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

// ---------- İkonlar ----------

export const WEAPON_ICON_SIZE = 24;

/**
 * İkon kadrajı: silahın yerel koordinatındaki (mx, my) noktası kutunun
 * ortasına gelir, `a` açısıyla döner, `s` mantıksal px / tasarım birimi.
 * `twin` iki tane, aynalı çapraz (hançerler).
 */
type IconLayout = { mx: number; my: number; a: number; s: number; drawn?: boolean; glow?: boolean; twin?: boolean };
const DIAG = -Math.PI / 4;

const LAYOUT: Readonly<Record<WeaponKind, IconLayout>> = {
  sword: { mx: 13, my: 0, a: DIAG, s: 0.6 },
  axe: { mx: 15, my: -5, a: DIAG, s: 0.56 },
  spear: { mx: 17, my: 0, a: DIAG, s: 0.36 },
  staff_fire: { mx: 7, my: 0, a: DIAG, s: 0.38, glow: true },
  staff_frost: { mx: 8, my: 0, a: DIAG, s: 0.38, glow: true },
  staff_holy: { mx: 7, my: 0, a: DIAG, s: 0.37, glow: true },
  mace: { mx: 11, my: 0, a: DIAG, s: 0.62, glow: true },
  daggers: { mx: 6, my: 0, a: DIAG, s: 0.78, twin: true },
  saber: { mx: 12, my: -2, a: DIAG, s: 0.62 },
  bow: { mx: 3, my: 0, a: DIAG, s: 0.41, drawn: true },
  twin_bow: { mx: 2, my: 2, a: DIAG, s: 0.4, drawn: true },
  crossbow: { mx: 7, my: 0, a: DIAG, s: 0.62, drawn: true },
  tome: { mx: 0, my: -0.5, a: 0, s: 0.98 },
  lantern: { mx: 0, my: 9, a: 0, s: 0.86 },
  shuriken: { mx: 0, my: 0, a: 0.25, s: 1.1 },
  flask_acid: { mx: 0, my: -1.5, a: 0, s: 0.92 },
  flask_fire: { mx: 0, my: -1.5, a: 0, s: 0.92 },
  bomb: { mx: 0, my: -2, a: 0, s: 0.86 },
};

const OUTLINE = '#1e1428';
const OUTLINE_STEPS = 12;
/** Pişirme yoğunluğu basamakları (HeroSprites ile aynı mantık). */
const ICON_DENSITIES = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8] as const;

function iconBucket(k: number): number {
  const v = Math.min(8, Math.max(1, k));
  for (let i = 0; i < ICON_DENSITIES.length; i++) if (ICON_DENSITIES[i] >= v - 0.01) return i;
  return ICON_DENSITIES.length - 1;
}

/** Silah sırası × yoğunluk basamağı → pişmiş ikon. En çok 18 × 9 tuval, küçükler. */
const iconCache = new Map<number, HTMLCanvasElement>();
const WEAPON_INDEX = new Map<string, number>();
for (let i = 0; i < WEAPONS.length; i++) WEAPON_INDEX.set(WEAPONS[i].id, i);

let scratchA: HTMLCanvasElement | null = null;

function bakeIcon(kind: WeaponKind, k: number): HTMLCanvasElement {
  const size = Math.ceil(WEAPON_ICON_SIZE * k);
  const out = document.createElement('canvas');
  out.width = size;
  out.height = size;
  const o = out.getContext('2d');
  if (!scratchA) scratchA = document.createElement('canvas');
  const fig = scratchA;
  fig.width = size;
  fig.height = size;
  const f = fig.getContext('2d');
  if (!o || !f) return out;
  const L = LAYOUT[kind];
  // Kontur payı: silah kutunun 1 px içinde kalsın.
  const pad = 1.1;
  const draw = (mirror: boolean, dx: number): void => {
    f.setTransform(k, 0, 0, k, 0, 0);
    f.translate(WEAPON_ICON_SIZE / 2 + dx, WEAPON_ICON_SIZE / 2);
    f.scale((WEAPON_ICON_SIZE - pad * 2) / WEAPON_ICON_SIZE, (WEAPON_ICON_SIZE - pad * 2) / WEAPON_ICON_SIZE);
    if (mirror) f.scale(-1, 1);
    f.rotate(L.a);
    f.scale(L.s, L.s);
    f.translate(-L.mx, -L.my);
    drawWeapon(f, kind, L.drawn === true, L.glow === true);
  };
  if (L.twin) {
    draw(false, -2.2);
    draw(true, 2.2);
  } else {
    draw(false, 0);
  }
  f.setTransform(1, 0, 0, 1, 0, 0);
  // Dış kontur: maskeyi her yöne genişlet, koyu boya, üstüne silahı koy.
  const r = Math.max(0.9, 0.85 * k);
  for (let i = 0; i < OUTLINE_STEPS; i++) {
    const a = (i / OUTLINE_STEPS) * Math.PI * 2;
    o.drawImage(fig, Math.cos(a) * r, Math.sin(a) * r);
  }
  o.globalCompositeOperation = 'source-in';
  o.fillStyle = OUTLINE;
  o.fillRect(0, 0, size, size);
  o.globalCompositeOperation = 'source-over';
  o.drawImage(fig, 0, 0);
  // Sol üstten ılık kenar ışığı
  o.globalCompositeOperation = 'source-atop';
  o.globalAlpha = 0.18;
  const g = o.createLinearGradient(0, 0, size, size);
  g.addColorStop(0, '#fff4dc');
  g.addColorStop(0.5, 'rgba(255,244,220,0)');
  o.fillStyle = g;
  o.fillRect(0, 0, size, size);
  o.globalAlpha = 1;
  o.globalCompositeOperation = 'source-over';
  return out;
}

/**
 * Önbelleğe alınmış ikon tuvali: 24×24 mantıksal kutu, `k` yoğunlukta
 * (tuval 24·k cihaz pikseli). Bilinmeyen kimlik ilk silaha düşer.
 */
export function getWeaponIcon(id: string, k = 1): HTMLCanvasElement {
  const def = WEAPON_BY_ID[id] ?? WEAPONS[0];
  const di = iconBucket(k);
  const key = (WEAPON_INDEX.get(def.id) ?? 0) * 16 + di;
  let c = iconCache.get(key);
  if (!c) {
    c = bakeIcon(def.kind, ICON_DENSITIES[di]);
    iconCache.set(key, c);
  }
  return c;
}

/**
 * Silah ikonunu çizer. (x, y) kutunun sol üst köşesi (bağlamın mantıksal
 * pikseli), `scale` büyütme, `k` hedefin cihaz px / mantıksal px oranı
 * (oyunda `heroDensity()`, HUD'da `devicePixelRatio`). İkon `scale · k`
 * yoğunlukta pişmiş olanı yumuşatmayla basılır: her boyda net.
 */
export function drawWeaponIcon(ctx: Ctx, id: string, x: number, y: number, scale = 1, k = 1): void {
  const icon = getWeaponIcon(id, scale * k);
  const prev = ctx.imageSmoothingEnabled;
  ctx.imageSmoothingEnabled = true;
  const d = Math.max(1, k);
  ctx.drawImage(icon, Math.round(x * d) / d, Math.round(y * d) / d, WEAPON_ICON_SIZE * scale, WEAPON_ICON_SIZE * scale);
  ctx.imageSmoothingEnabled = prev;
}

/** Testler ve HMR için. */
export function clearWeaponIcons(): void {
  iconCache.clear();
}
