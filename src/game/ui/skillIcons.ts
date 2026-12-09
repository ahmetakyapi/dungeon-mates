// ==========================================
// Dungeon Mates — vektör yetenek ikonları
//
// Bir ikon, 24×24 birimlik ızgarada birkaç katmandır (SVG yol dizesi + ton).
// Aynı veri iki yerde çizilir: HUD'da <SkillIcon> (SVG), dokunmatik
// düğmelerde `drawSkillIcon` (tuval, Path2D önbellekli). Böylece klavye ve
// telefon oyuncusu aynı ikonu görür.
//
// Üslup: her katmanın altında koyu bir kontur (kalınlık OUTLINE), üstünde düz
// dolgu; tonlar ikonun kendi rengi (`hue`) ve ortak bir metal/parşömen
// gamından türetilir. Gradyan, gölge, emoji yok — küçük boyda net kalsın.
// ==========================================

import type { PlayerClass } from '../../../shared/types';

/**
 * Katman tonu: a = ikonun rengi, aH açık, aD koyu; m metal/parşömen, mH parlak,
 * mD gölgeli metal; w sıcak beyaz parıltı; k koyu deri.
 */
export type IconTone = 'a' | 'aH' | 'aD' | 'm' | 'mH' | 'mD' | 'w' | 'k';

export type IconLayer = {
  d: string;
  t: IconTone;
  /** Katman saydamlığı (0-1). */
  o?: number;
  /** Verilirse yol doldurulmaz, bu kalınlıkta çizgi olarak çizilir. */
  s?: number;
  /** Konturu yok (parıltı, arka hale). */
  bare?: boolean;
};

export type SkillIconDef = { hue: string; layers: IconLayer[] };

/** Kontur kalınlığı (ızgara birimi). */
export const OUTLINE = 2.2;
export const OUTLINE_COLOR = '#0b0a0f';

// --- Geometri yardımcıları (yalnız modül yüklenirken çalışır) ---

const f = (n: number): string => (Math.round(n * 100) / 100).toString();

function poly(...pts: number[]): string {
  let d = `M${f(pts[0])} ${f(pts[1])}`;
  for (let i = 2; i < pts.length; i += 2) d += `L${f(pts[i])} ${f(pts[i + 1])}`;
  return `${d}Z`;
}

function line(x0: number, y0: number, x1: number, y1: number): string {
  return `M${f(x0)} ${f(y0)}L${f(x1)} ${f(y1)}`;
}

function circ(cx: number, cy: number, r: number): string {
  return `M${f(cx - r)} ${f(cy)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0Z`;
}

function ellipse(cx: number, cy: number, rx: number, ry: number): string {
  return `M${f(cx - rx)} ${f(cy)}a${f(rx)} ${f(ry)} 0 1 0 ${f(2 * rx)} 0a${f(rx)} ${f(ry)} 0 1 0 ${f(-2 * rx)} 0Z`;
}

/** Açık yay (derece; 0 = sağ, saat yönü). */
function arc(cx: number, cy: number, r: number, a0: number, a1: number): string {
  const r0 = (a0 * Math.PI) / 180;
  const r1 = (a1 * Math.PI) / 180;
  const large = Math.abs(a1 - a0) > 180 ? 1 : 0;
  const sweep = a1 > a0 ? 1 : 0;
  return `M${f(cx + Math.cos(r0) * r)} ${f(cy + Math.sin(r0) * r)}A${f(r)} ${f(r)} 0 ${large} ${sweep} ${f(cx + Math.cos(r1) * r)} ${f(cy + Math.sin(r1) * r)}`;
}

function star(cx: number, cy: number, R: number, r: number, n: number, rot = -90): string {
  const pts: number[] = [];
  for (let i = 0; i < n * 2; i++) {
    const a = ((rot + (i * 180) / n) * Math.PI) / 180;
    const rad = i % 2 === 0 ? R : r;
    pts.push(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
  }
  return poly(...pts);
}

function rrect(x: number, y: number, w: number, h: number, r: number): string {
  return `M${f(x + r)} ${f(y)}H${f(x + w - r)}A${f(r)} ${f(r)} 0 0 1 ${f(x + w)} ${f(y + r)}V${f(y + h - r)}A${f(r)} ${f(r)} 0 0 1 ${f(x + w - r)} ${f(y + h)}H${f(x + r)}A${f(r)} ${f(r)} 0 0 1 ${f(x)} ${f(y + h - r)}V${f(y + r)}A${f(r)} ${f(r)} 0 0 1 ${f(x + r)} ${f(y)}Z`;
}

type BladeOpts = { len: number; w: number; guard?: number; grip?: number; tone?: IconTone; guardTone?: IconTone };

/** Bir bıçak: uç (tx, ty), uçtan kabzaya birim yön (ux, uy). */
function blade(tx: number, ty: number, ux: number, uy: number, o: BladeOpts): IconLayer[] {
  const nx = -uy;
  const ny = ux;
  const hw = o.w / 2;
  const sh = o.w * 0.95;
  const bx = tx + ux * o.len;
  const by = ty + uy * o.len;
  const out: IconLayer[] = [];
  out.push({
    t: o.tone ?? 'm',
    d: poly(tx, ty, tx + ux * sh + nx * hw, ty + uy * sh + ny * hw, bx + nx * hw, by + ny * hw, bx - nx * hw, by - ny * hw, tx + ux * sh - nx * hw, ty + uy * sh - ny * hw),
  });
  // Parlak yarı: bıçağın bir yüzü ışığı alır.
  out.push({ t: 'mH', bare: true, d: poly(tx, ty, tx + ux * sh + nx * hw, ty + uy * sh + ny * hw, bx + nx * hw, by + ny * hw, bx, by) });
  if (o.grip) {
    const gx = bx + ux * o.grip;
    const gy = by + uy * o.grip;
    const gw = 0.95;
    out.push({ t: 'k', d: poly(bx + nx * gw, by + ny * gw, gx + nx * gw, gy + ny * gw, gx - nx * gw, gy - ny * gw, bx - nx * gw, by - ny * gw) });
    out.push({ t: o.guardTone ?? 'a', d: circ(gx + ux * 0.9, gy + uy * 0.9, 1.5) });
  }
  if (o.guard) {
    const g = o.guard;
    const th = 0.95;
    out.push({
      t: o.guardTone ?? 'a',
      d: poly(bx + nx * g - ux * th, by + ny * g - uy * th, bx + nx * g + ux * th, by + ny * g + uy * th, bx - nx * g + ux * th, by - ny * g + uy * th, bx - nx * g - ux * th, by - ny * g - uy * th),
    });
  }
  return out;
}

/** Ok: kuyruk (x0, y0) → uç (x1, y1). */
function arrow(x0: number, y0: number, x1: number, y1: number, head = 4.2, fletch = true): IconLayer[] {
  const len = Math.hypot(x1 - x0, y1 - y0);
  const ux = (x1 - x0) / len;
  const uy = (y1 - y0) / len;
  const nx = -uy;
  const ny = ux;
  const hb = head * 0.62;
  const bx = x1 - ux * head;
  const by = y1 - uy * head;
  const out: IconLayer[] = [{ t: 'mD', s: 1.7, d: line(x0, y0, bx, by) }];
  out.push({ t: 'm', d: poly(x1, y1, bx + nx * hb, by + ny * hb, x1 - ux * head * 0.72, y1 - uy * head * 0.72, bx - nx * hb, by - ny * hb) });
  out.push({ t: 'mH', bare: true, d: poly(x1, y1, bx + nx * hb, by + ny * hb, x1 - ux * head * 0.72, y1 - uy * head * 0.72) });
  if (fletch) {
    const fl = 3.4;
    const fx = x0 + ux * fl;
    const fy = y0 + uy * fl;
    out.push({ t: 'a', d: poly(x0, y0, x0 + nx * 1.9 - ux * 0.6, y0 + ny * 1.9 - uy * 0.6, fx + nx * 1.6, fy + ny * 1.6, fx, fy) });
    out.push({ t: 'aD', d: poly(x0, y0, x0 - nx * 1.9 - ux * 0.6, y0 - ny * 1.9 - uy * 0.6, fx - nx * 1.6, fy - ny * 1.6, fx, fy) });
  }
  return out;
}

/** Yuvarlak dipli şişe; `liquid` sıvının tonu. */
function flask(cx: number, top: number, r: number, neck = 2.1, liquid: IconTone = 'a'): IconLayer[] {
  const ny = top + r * 0.95;
  const cy = ny + Math.sqrt(r * r - neck * neck);
  const ly = cy - r * 0.18;
  const lhw = Math.sqrt(r * r - (cy - ly) * (cy - ly));
  return [
    { t: 'mD', d: `M${f(cx - neck)} ${f(top)}H${f(cx + neck)}V${f(ny)}A${f(r)} ${f(r)} 0 1 1 ${f(cx - neck)} ${f(ny)}Z` },
    { t: 'aD', bare: true, o: 0.45, d: `M${f(cx - neck)} ${f(top)}H${f(cx + neck)}V${f(ny)}A${f(r)} ${f(r)} 0 1 1 ${f(cx - neck)} ${f(ny)}Z` },
    { t: liquid, bare: true, d: `M${f(cx - lhw)} ${f(ly)}A${f(r)} ${f(r)} 0 1 0 ${f(cx + lhw)} ${f(ly)}Z` },
    { t: 'aH', bare: true, d: ellipse(cx - lhw * 0.15, ly + 0.4, lhw * 0.62, 0.7), o: 0.7 },
    { t: 'w', s: 1.1, bare: true, d: arc(cx, cy, r - 1.6, 195, 250), o: 0.85 },
    { t: 'k', d: rrect(cx - neck - 0.7, top - 1.6, neck * 2 + 1.4, 2.2, 0.6) },
  ];
}

const D = Math.SQRT1_2;

// --- İkonlar ---

const sword = (): IconLayer[] => blade(22, 2, -D, D, { len: 18, w: 4, guard: 4.6, grip: 3.8 });

export const SKILL_ICONS = {
  // Savaşçı
  w_attack: { hue: '#e8b04a', layers: sword() },
  w_ability: {
    hue: '#d4473c',
    layers: [
      { t: 'm', d: 'M12 2.4L20.4 5.2V11.2C20.4 16.2 16.8 19.6 12 21.8C7.2 19.6 3.6 16.2 3.6 11.2V5.2Z' },
      { t: 'a', bare: true, d: 'M12 4.6L18.4 6.7V11.2C18.4 15.1 15.6 17.9 12 19.6C8.4 17.9 5.6 15.1 5.6 11.2V6.7Z' },
      { t: 'aD', bare: true, d: 'M12 4.6L18.4 6.7V11.2C18.4 15.1 15.6 17.9 12 19.6Z' },
      { t: 'm', d: poly(12, 7, 15.2, 11.5, 12, 16, 8.8, 11.5) },
      { t: 'mH', bare: true, d: poly(12, 7, 12, 16, 8.8, 11.5) },
    ],
  },
  w_secondary: {
    hue: '#ff9a3c',
    layers: [
      { t: 'aD', d: rrect(2.5, 17.4, 19, 3.6, 1) },
      { t: 'k', s: 1.2, bare: true, d: 'M12 17.6L10.8 19.2L12.6 21' },
      { t: 'aH', d: poly(5.5, 15.6, 2.8, 10.6, 7.6, 13.4) },
      { t: 'aH', d: poly(18.5, 15.6, 21.2, 10.6, 16.4, 13.4) },
      { t: 'a', d: poly(9, 2.6, 15, 2.6, 15, 7.6, 18.2, 7.6, 12, 14.6, 5.8, 7.6, 9, 7.6) },
      { t: 'aH', bare: true, d: poly(9, 2.6, 12, 2.6, 12, 14.6, 5.8, 7.6, 9, 7.6) },
    ],
  },
  w_ultimate: {
    hue: '#ff5a3c',
    layers: [
      { t: 'a', bare: true, o: 0.55, d: star(12, 12, 11.5, 5, 8) },
      ...blade(21, 3, -D, D, { len: 13.5, w: 3.2, guard: 3.6, grip: 3.2, guardTone: 'aH' }),
      ...blade(3, 3, D, D, { len: 13.5, w: 3.2, guard: 3.6, grip: 3.2, guardTone: 'aH' }),
    ],
  },

  // Büyücü
  m_attack: {
    hue: '#ff7a2f',
    layers: [
      { t: 'a', d: 'M7.4 20.4C3.6 17 3.8 11.6 7.8 8.4C8.6 10.4 10.2 10.9 10.9 9.8C10.8 6.6 13.6 3.6 20.4 2.8C17.8 5.4 18.8 7.6 18.3 10.2C17.8 14.2 15.2 17.4 12.8 20C11 21.6 9 21.7 7.4 20.4Z' },
      { t: 'aH', bare: true, d: circ(10.8, 15.6, 3.9) },
      { t: 'w', bare: true, d: circ(10.4, 16, 2) },
    ],
  },
  m_ability: {
    hue: '#7fd4ff',
    layers: (() => {
      const out: IconLayer[] = [];
      for (let k = 0; k < 6; k++) {
        const a = (k * Math.PI) / 3 - Math.PI / 2;
        const ex = 12 + Math.cos(a) * 9.6;
        const ey = 12 + Math.sin(a) * 9.6;
        out.push({ t: 'aH', s: 2, d: line(12, 12, ex, ey) });
        const bx = 12 + Math.cos(a) * 6.4;
        const by = 12 + Math.sin(a) * 6.4;
        for (const side of [-1, 1]) {
          const b = a + side * 0.75;
          out.push({ t: 'aH', s: 1.6, d: line(bx, by, bx + Math.cos(b) * 3, by + Math.sin(b) * 3) });
        }
      }
      out.push({ t: 'w', d: star(12, 12, 3.4, 1.9, 6, -90) });
      return out;
    })(),
  },
  m_secondary: {
    hue: '#a98bff',
    layers: [
      { t: 'aD', s: 2.4, d: arc(11, 13, 8.2, 150, 420) },
      { t: 'a', s: 2.2, d: arc(11, 13, 5.2, 300, 570) },
      { t: 'aH', d: circ(11, 13, 2.2) },
      { t: 'w', d: star(19, 5, 4, 1.2, 4) },
    ],
  },
  m_ultimate: {
    hue: '#e46cff',
    layers: [
      { t: 'a', d: star(12, 12, 11, 4.4, 8, -90) },
      { t: 'aH', bare: true, d: star(12, 12, 7, 3, 8, -67.5) },
      { t: 'w', bare: true, d: circ(12, 12, 2.6) },
    ],
  },

  // Okçu
  a_attack: { hue: '#5fc46d', layers: arrow(3.6, 20.4, 21, 3, 5.2) },
  a_ability: {
    hue: '#5fc46d',
    layers: [
      ...arrow(6.5, 21.5, 3.2, 4.8, 3.8),
      ...arrow(17.5, 21.5, 20.8, 4.8, 3.8),
      ...arrow(12, 22, 12, 2.4, 4.6),
    ],
  },
  a_secondary: {
    hue: '#8fdc5a',
    layers: (() => {
      const out: IconLayer[] = [
        { t: 'mD', d: rrect(8.6, 19.2, 6.8, 2.6, 0.8) },
        { t: 'mD', s: 2.2, d: arc(12, 12.6, 7.6, 180, 360) },
        { t: 'm', s: 2.2, d: arc(12, 12.6, 7.6, 0, 180) },
      ];
      for (let i = 0; i < 5; i++) {
        const a = ((200 + i * 35) * Math.PI) / 180;
        const bx = 12 + Math.cos(a) * 6.6;
        const by = 12.6 + Math.sin(a) * 6.6;
        const tx = 12 + Math.cos(a) * 3.6;
        const ty = 12.6 + Math.sin(a) * 3.6;
        const px = -Math.sin(a) * 1.1;
        const py = Math.cos(a) * 1.1;
        out.push({ t: 'mH', d: poly(bx + px, by + py, tx, ty, bx - px, by - py) });
      }
      out.push({ t: 'a', d: circ(12, 14.4, 2.6) });
      return out;
    })(),
  },
  a_ultimate: {
    hue: '#b5f06a',
    layers: [
      { t: 'aD', s: 1.6, d: line(2.4, 14.6, 8, 9) },
      { t: 'aD', s: 1.6, d: line(9, 21.6, 14.6, 16) },
      ...arrow(3, 21, 21.2, 2.8, 5.6),
      { t: 'w', bare: true, d: star(20.6, 3.4, 3.6, 1, 4, -45) },
    ],
  },

  // Şifacı
  h_attack: {
    hue: '#ffd66b',
    layers: [
      { t: 'a', bare: true, o: 0.35, d: circ(12, 12, 7) },
      { t: 'aH', d: star(12, 12, 10, 2.8, 4) },
      { t: 'w', bare: true, d: star(12, 12, 5, 1.6, 4) },
    ],
  },
  h_ability: {
    hue: '#5fd48a',
    layers: [
      { t: 'a', d: 'M12 20.8C6 16.4 2.8 13 2.8 9C2.8 6.1 5.1 3.8 7.9 3.8C9.7 3.8 11.2 4.8 12 6.3C12.8 4.8 14.3 3.8 16.1 3.8C18.9 3.8 21.2 6.1 21.2 9C21.2 13 18 16.4 12 20.8Z' },
      { t: 'aH', bare: true, d: ellipse(7.6, 7.8, 2.1, 1.5), o: 0.8 },
      { t: 'w', d: poly(10.8, 7.6, 13.2, 7.6, 13.2, 10.2, 15.8, 10.2, 15.8, 12.6, 13.2, 12.6, 13.2, 15.2, 10.8, 15.2, 10.8, 12.6, 8.2, 12.6, 8.2, 10.2, 10.8, 10.2) },
    ],
  },
  h_secondary: {
    hue: '#7fd1ff',
    layers: [
      { t: 'a', bare: true, o: 0.28, d: circ(12, 12, 9.4) },
      { t: 'a', s: 2, d: circ(12, 12, 9.4) },
      { t: 'w', s: 1.3, bare: true, d: arc(12, 12, 7.2, 200, 260), o: 0.9 },
      { t: 'aH', d: poly(10.8, 6.4, 13.2, 6.4, 13.2, 10.8, 17.6, 10.8, 17.6, 13.2, 13.2, 13.2, 13.2, 17.6, 10.8, 17.6, 10.8, 13.2, 6.4, 13.2, 6.4, 10.8, 10.8, 10.8) },
    ],
  },
  h_ultimate: {
    hue: '#ffcf5a',
    layers: [
      { t: 'a', d: star(12, 12, 11.6, 6.6, 12) },
      { t: 'aH', bare: true, d: circ(12, 12, 6.4) },
      { t: 'w', d: poly(10.9, 6.8, 13.1, 6.8, 13.1, 10.9, 17.2, 10.9, 17.2, 13.1, 13.1, 13.1, 13.1, 17.2, 10.9, 17.2, 10.9, 13.1, 6.8, 13.1, 6.8, 10.9, 10.9, 10.9) },
    ],
  },

  // Haydut
  r_attack: { hue: '#b48cff', layers: blade(20, 4, -D, D, { len: 11, w: 3.4, guard: 3.2, grip: 4.2 }) },
  r_ability: {
    hue: '#9a7bff',
    layers: [
      { t: 'aH', s: 1.8, o: 0.9, d: line(1.8, 8.5, 6.8, 8.5) },
      { t: 'aH', s: 1.8, o: 0.9, d: line(1, 12.5, 5.6, 12.5) },
      { t: 'aH', s: 1.8, o: 0.9, d: line(2.4, 16.5, 6.6, 16.5) },
      { t: 'a', d: 'M15.6 2.8A9.4 9.4 0 1 0 21.4 17.6A7.4 7.4 0 1 1 15.6 2.8Z' },
      { t: 'w', bare: true, d: star(18.8, 6.4, 2.6, 0.8, 4), o: 0.95 },
    ],
  },
  r_secondary: {
    hue: '#9fb7cc',
    layers: [
      { t: 'a', bare: true, o: 0.75, d: circ(17.6, 13.2, 3.6) },
      { t: 'a', bare: true, o: 0.6, d: circ(19.2, 8.6, 2.8) },
      { t: 'mD', d: circ(10.2, 14.4, 6.6) },
      { t: 'm', bare: true, d: arc(10.2, 14.4, 4.6, 200, 255), s: 1.4 },
      { t: 'k', d: rrect(12.2, 7, 3.2, 2.6, 0.6) },
      { t: 'aD', s: 1.2, d: 'M14.4 7.2C15 5.4 15.8 4.6 17.2 4.4' },
      { t: 'w', bare: true, d: star(17.8, 4, 2.6, 0.9, 4, -45) },
    ],
  },
  r_ultimate: {
    hue: '#c38cff',
    layers: (() => {
      const out: IconLayer[] = [{ t: 'a', s: 1.4, o: 0.9, d: circ(12, 12, 3.2) }];
      for (let k = 0; k < 6; k++) {
        const a = (k * Math.PI) / 3 - Math.PI / 2 + 0.28;
        const tx = 12 + Math.cos(a) * 11;
        const ty = 12 + Math.sin(a) * 11;
        out.push(...blade(tx, ty, -Math.cos(a - 0.2), -Math.sin(a - 0.2), { len: 5.6, w: 2.6, guard: 1.6, guardTone: 'a' }));
      }
      return out;
    })(),
  },

  // Simyacı
  c_attack: { hue: '#b6e04a', layers: flask(12, 3.8, 7) },
  c_ability: {
    hue: '#9be03c',
    layers: [
      { t: 'aD', d: ellipse(12, 19.2, 9.2, 2.8) },
      { t: 'a', d: 'M12 2.4C12 2.4 6.4 8.8 6.4 12.4A5.6 5.6 0 0 0 17.6 12.4C17.6 8.8 12 2.4 12 2.4Z' },
      { t: 'aH', bare: true, d: ellipse(9.8, 12.2, 1.2, 2.2), o: 0.85 },
      { t: 'aH', d: circ(4.6, 16.2, 1.3) },
      { t: 'aH', d: circ(19.6, 15.2, 1) },
    ],
  },
  c_secondary: {
    hue: '#86d8ff',
    layers: [
      ...flask(10.4, 5.4, 6.4),
      { t: 'w', d: star(19, 5, 4.4, 1.3, 6) },
    ],
  },
  c_ultimate: {
    hue: '#e0ff6a',
    layers: [
      { t: 'aH', bare: true, o: 0.75, d: star(12, 13, 11.6, 6.4, 10) },
      ...flask(12, 4.8, 6.8, 2.2, 'a'),
    ],
  },

  // Arayüz
  coin: {
    hue: '#f2c14e',
    layers: [
      { t: 'aD', d: circ(12, 12.8, 9) },
      { t: 'a', bare: true, d: circ(12, 11.8, 8.4) },
      { t: 'aD', s: 1.4, bare: true, d: circ(12, 11.8, 5.6) },
      { t: 'aH', bare: true, d: poly(10.6, 7.6, 13.4, 7.6, 13.4, 16, 10.6, 16), o: 0.9 },
      { t: 'w', s: 1.2, bare: true, d: arc(12, 11.8, 7, 200, 250), o: 0.9 },
    ],
  },
  heart: {
    hue: '#ef4b4b',
    layers: [
      { t: 'a', d: 'M12 20.8C6 16.4 2.8 13 2.8 9C2.8 6.1 5.1 3.8 7.9 3.8C9.7 3.8 11.2 4.8 12 6.3C12.8 4.8 14.3 3.8 16.1 3.8C18.9 3.8 21.2 6.1 21.2 9C21.2 13 18 16.4 12 20.8Z' },
      { t: 'aD', bare: true, d: 'M12 20.8C18 16.4 21.2 13 21.2 9C21.2 11.6 18.4 14.8 12 18.8C5.6 14.8 2.8 11.6 2.8 9C2.8 13 6 16.4 12 20.8Z' },
      { t: 'aH', bare: true, d: ellipse(7.6, 7.8, 2.1, 1.5), o: 0.85 },
    ],
  },
  heartEmpty: {
    hue: '#5a5560',
    layers: [
      { t: 'aD', d: 'M12 20.8C6 16.4 2.8 13 2.8 9C2.8 6.1 5.1 3.8 7.9 3.8C9.7 3.8 11.2 4.8 12 6.3C12.8 4.8 14.3 3.8 16.1 3.8C18.9 3.8 21.2 6.1 21.2 9C21.2 13 18 16.4 12 20.8Z' },
    ],
  },
  gear: {
    hue: '#d9cdb4',
    layers: [
      { t: 'a', d: `${star(12, 12, 10, 7.4, 8, -90)}` },
      { t: 'aD', bare: true, d: circ(12, 12, 5.6) },
      { t: 'a', bare: true, d: circ(12, 12, 4.4) },
      { t: 'k', d: circ(12, 12, 2.2) },
    ],
  },
  trophy: {
    hue: '#f2c14e',
    layers: [
      { t: 'a', s: 1.8, d: 'M6.4 6H3.6V8.4C3.6 10.6 5.2 12 7.4 12.2M17.6 6H20.4V8.4C20.4 10.6 18.8 12 16.6 12.2' },
      { t: 'a', d: 'M6 3.4H18V8.6C18 12.2 15.4 14.6 12 14.6C8.6 14.6 6 12.2 6 8.6Z' },
      { t: 'aH', bare: true, d: rrect(8, 5, 2, 6, 1), o: 0.8 },
      { t: 'aD', d: rrect(10.6, 14.4, 2.8, 3.4, 0.6) },
      { t: 'a', d: rrect(7.4, 17.6, 9.2, 3.2, 1) },
    ],
  },
  map: {
    hue: '#d9cdb4',
    layers: [
      { t: 'a', d: poly(3, 6, 8.6, 4, 15.4, 6.4, 21, 4.4, 21, 18, 15.4, 20, 8.6, 17.6, 3, 19.6) },
      { t: 'aD', bare: true, d: poly(8.6, 4, 15.4, 6.4, 15.4, 20, 8.6, 17.6) },
      { t: 'k', s: 1.2, bare: true, d: 'M11 9.4L13 11.4M13 9.4L11 11.4', o: 0.8 },
    ],
  },
  // Ortak
  dodge: {
    hue: '#67d6f0',
    layers: [
      { t: 'aD', s: 1.6, o: 0.9, d: line(1.6, 10, 5.4, 10) },
      { t: 'aD', s: 1.6, o: 0.9, d: line(1.2, 14.4, 4.6, 14.4) },
      { t: 'a', s: 2.6, d: arc(13.4, 12, 7.4, 140, 395) },
      { t: 'aH', d: poly(22.2, 18.2, 17.4, 19.8, 17, 13.8) },
    ],
  },
  run: {
    hue: '#ffb85c',
    layers: [
      { t: 'aD', s: 1.6, o: 0.9, d: line(1.4, 9.4, 5, 9.4) },
      { t: 'aD', s: 1.6, o: 0.9, d: line(1, 13.4, 4.4, 13.4) },
      { t: 'a', d: 'M8.8 3.4Q11.6 2.4 14.4 3.4L14.1 10.6Q14.2 11.8 15.6 12.3L19 13.4C20.8 14 21.6 15.2 21.6 16.8V18.4H7.4L8.2 10.8Z' },
      { t: 'aD', bare: true, d: rrect(7.4, 18.4, 14.2, 2.6, 1.3) },
      { t: 'aH', bare: true, d: rrect(9.6, 4.6, 1.6, 6, 0.8), o: 0.8 },
      { t: 'k', s: 1, bare: true, d: line(8.3, 9.6, 14.1, 9.6), o: 0.5 },
      { t: 'k', s: 1, bare: true, d: line(14.6, 11.8, 12.9, 13.8), o: 0.6 },
    ],
  },
  interact: {
    hue: '#9fc8ff',
    layers: [
      { t: 'm', s: 2.6, d: line(9, 6, 9, 12) },
      { t: 'm', s: 2.6, d: line(12, 4.4, 12, 11.6) },
      { t: 'm', s: 2.6, d: line(15, 5.4, 15, 12) },
      { t: 'm', s: 2.6, d: line(17.6, 8, 17.6, 13) },
      { t: 'm', s: 2.6, d: line(5.6, 12.4, 8.4, 15.6) },
      { t: 'm', d: 'M7.6 11H18.9V15.4C18.9 18.8 16.4 21 13.2 21C10.4 21 8.6 19.6 7.6 17.2Z' },
      { t: 'mH', bare: true, d: rrect(10.6, 13, 4.4, 1.4, 0.7), o: 0.6 },
    ],
  },
  lock: {
    hue: '#b9af9b',
    layers: [
      { t: 'mD', s: 2.4, d: 'M8 11V8.2A4 4 0 0 1 16 8.2V11' },
      { t: 'm', d: rrect(5.6, 10.6, 12.8, 10.2, 2) },
      { t: 'k', d: circ(12, 14.6, 1.5) },
      { t: 'k', d: rrect(11.3, 15, 1.4, 3.2, 0.5) },
    ],
  },
  potion: { hue: '#ef4b4b', layers: flask(12, 4, 7) },
  mana: { hue: '#4a90e8', layers: flask(12, 4, 7) },
} satisfies Record<string, SkillIconDef>;

export type SkillIconName = keyof typeof SKILL_ICONS;

type SlotKind = 'attack' | 'ability' | 'secondary' | 'ultimate';

const CLASS_PREFIX: Record<PlayerClass, string> = {
  warrior: 'w', mage: 'm', archer: 'a', healer: 'h', rogue: 'r', alchemist: 'c',
};

/** Sınıfın yuvası için ikon adı (saldırı, E, C, F). */
export function classSkillIcon(cls: PlayerClass, slot: SlotKind): SkillIconName {
  return `${CLASS_PREFIX[cls]}_${slot}` as SkillIconName;
}

// --- Tonlar ---

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mixHex(a: string, b: string, t: number): string {
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  const c = (x: number, y: number) => Math.round(x + (y - x) * t).toString(16).padStart(2, '0');
  return `#${c(ar, br)}${c(ag, bg)}${c(ab, bb)}`;
}

export type TonePalette = Record<IconTone, string>;

const paletteCache = new Map<string, TonePalette>();

/** Bir rengin ton gamı (önbellekli). */
export function tonePalette(hue: string): TonePalette {
  let p = paletteCache.get(hue);
  if (!p) {
    p = {
      a: hue,
      aH: mixHex(hue, '#ffffff', 0.45),
      aD: mixHex(hue, '#000000', 0.38),
      m: '#e6dfcf',
      mH: '#fffaf0',
      mD: '#8f897c',
      w: '#fff6dc',
      k: '#4a3a2c',
    };
    paletteCache.set(hue, p);
  }
  return p;
}

// --- Tuval ---

const pathCache = new Map<string, Path2D>();

function path2d(d: string): Path2D {
  let p = pathCache.get(d);
  if (!p) {
    p = new Path2D(d);
    pathCache.set(d, p);
  }
  return p;
}

/**
 * İkonu tuvale çizer: (cx, cy) merkez, `size` CSS px kenar. `hue` verilirse
 * ikonun kendi rengi yerine o kullanılır. Yol nesneleri ilk çizimde bir kez
 * kurulur; sonraki karelerde ayırma yok.
 */
export function drawSkillIcon(ctx: CanvasRenderingContext2D, name: SkillIconName, cx: number, cy: number, size: number, alpha = 1, hue?: string): void {
  const def: SkillIconDef = SKILL_ICONS[name];
  const pal = tonePalette(hue ?? def.hue);
  const k = size / 24;
  ctx.save();
  ctx.translate(cx - size / 2, cy - size / 2);
  ctx.scale(k, k);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = OUTLINE_COLOR;
  for (const l of def.layers) {
    if (l.bare) continue;
    ctx.lineWidth = (l.s ?? 0) + OUTLINE;
    ctx.stroke(path2d(l.d));
  }
  for (const l of def.layers) {
    ctx.globalAlpha = alpha * (l.o ?? 1);
    if (l.s) {
      ctx.strokeStyle = pal[l.t];
      ctx.lineWidth = l.s;
      ctx.stroke(path2d(l.d));
    } else {
      ctx.fillStyle = pal[l.t];
      ctx.fill(path2d(l.d));
    }
  }
  ctx.restore();
}

// --- Arayüz glifleri ---
//
// Menü ve HUD'daki küçük işaretler (kapı, saat, taç, onay…) ve verinin adını
// verdiği tılsım/etiket ikonları. Aynı katman dilinden, ama tek renkle çizilir
// (<Icon>, `currentColor`): tonlar o rengin açık/koyu karışımına dönüşür, kontur
// yok — düz bir düğmenin ya da çipin içinde yazıyla aynı ağırlıkta dursun.

const HEART_D = 'M12 20.8C6 16.4 2.8 13 2.8 9C2.8 6.1 5.1 3.8 7.9 3.8C9.7 3.8 11.2 4.8 12 6.3C12.8 4.8 14.3 3.8 16.1 3.8C18.9 3.8 21.2 6.1 21.2 9C21.2 13 18 16.4 12 20.8Z';
const FLAME_D = 'M12 2.4C13 6 17.8 8 17.8 14A5.8 5.8 0 0 1 6.2 14C6.2 10.8 8 9 9 7.4C9.4 9.4 10.4 10.4 11.2 10.6C11 7.6 11.2 4.8 12 2.4Z';

function octagon(cx: number, cy: number, r: number): string {
  const pts: number[] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 + Math.PI / 8;
    pts.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  return poly(...pts);
}

export const UI_ICONS = {
  sword: SKILL_ICONS.w_attack.layers,
  dagger: SKILL_ICONS.r_attack.layers,
  swords: [...blade(21, 3, -D, D, { len: 15, w: 3.4, guard: 3.6, grip: 2.6 }), ...blade(3, 3, D, D, { len: 15, w: 3.4, guard: 3.6, grip: 2.6 })],
  shield: [
    { t: 'a', d: 'M12 2.6L20 5.6V11.4C20 16.2 16.6 19.8 12 21.4C7.4 19.8 4 16.2 4 11.4V5.6Z' },
    { t: 'aD', bare: true, d: 'M12 2.6L20 5.6V11.4C20 16.2 16.6 19.8 12 21.4Z' },
  ],
  heart: SKILL_ICONS.heart.layers,
  heartOff: [{ t: 'a', s: 1.9, d: HEART_D }],
  drop: [
    { t: 'a', d: 'M12 2.8C12 2.8 18.4 10 18.4 14.4A6.4 6.4 0 0 1 5.6 14.4C5.6 10 12 2.8 12 2.8Z' },
    { t: 'aH', bare: true, d: ellipse(9.4, 14.6, 1.3, 2.4), o: 0.9 },
  ],
  coin: SKILL_ICONS.coin.layers,
  skull: [
    { t: 'a', d: 'M12 3C7.3 3 4 6.2 4 10.4C4 13 5.2 14.8 7 15.8V19.2C7 20 7.6 20.6 8.4 20.6H15.6C16.4 20.6 17 20 17 19.2V15.8C18.8 14.8 20 13 20 10.4C20 6.2 16.7 3 12 3Z' },
    { t: 'k', d: circ(8.7, 11, 2.2) },
    { t: 'k', d: circ(15.3, 11, 2.2) },
    { t: 'k', d: poly(12, 13.4, 10.7, 15.8, 13.3, 15.8) },
    { t: 'k', s: 1.1, d: 'M10.2 17.8V20.6M12 17.8V20.6M13.8 17.8V20.6' },
  ],
  gear: SKILL_ICONS.gear.layers,
  star: [
    { t: 'a', d: star(12, 12.6, 10, 4.4, 5) },
    { t: 'aH', bare: true, d: poly(12, 2.6, 12, 12.6, 2.5, 9.5, 9.4, 9), o: 0.55 },
  ],
  spark: [
    { t: 'a', d: star(12, 12, 10.4, 2.8, 4) },
    { t: 'aH', d: star(18.6, 5.4, 3.2, 0.9, 4), o: 0.9 },
  ],
  bolt: [{ t: 'a', d: poly(13.8, 2, 4.6, 13.6, 11, 13.6, 9.6, 22, 19.4, 9.6, 13, 9.6, 15.2, 2) }],
  flame: [
    { t: 'a', d: FLAME_D },
    { t: 'aH', bare: true, d: 'M12 12C13.4 13.6 14.6 14.6 14.6 16.4A2.6 2.6 0 0 1 9.4 16.4C9.4 14.8 10.8 13.6 12 12Z' },
  ],
  snow: [
    { t: 'a', s: 2, d: `${line(12, 2.4, 12, 21.6)}${line(3.7, 7.2, 20.3, 16.8)}${line(3.7, 16.8, 20.3, 7.2)}` },
    { t: 'a', s: 1.6, d: 'M9.4 3.8L12 6.2L14.6 3.8M9.4 20.2L12 17.8L14.6 20.2M3.4 10.4L6.8 9.4L6 6M20.6 13.6L17.2 14.6L18 18M3.4 13.6L6.8 14.6L6 18M20.6 10.4L17.2 9.4L18 6' },
  ],
  dash: SKILL_ICONS.dodge.layers,
  boot: SKILL_ICONS.run.layers,
  bow: [
    { t: 'a', s: 2.4, d: 'M7 2.6C14.6 5.4 14.6 18.6 7 21.4' },
    { t: 'mD', s: 1, d: line(7, 2.6, 7, 21.4) },
    ...arrow(3, 12, 21.4, 12, 4.4, true),
  ],
  orb: SKILL_ICONS.m_attack.layers,
  plus: [
    { t: 'a', d: rrect(9.3, 3.4, 5.4, 17.2, 1.4) },
    { t: 'a', d: rrect(3.4, 9.3, 17.2, 5.4, 1.4) },
  ],
  flask: SKILL_ICONS.c_attack.layers,
  potion: SKILL_ICONS.potion.layers,
  map: SKILL_ICONS.map.layers,
  chest: [
    { t: 'aD', d: 'M3 10.4V8.6C3 6.2 5 4.4 7.4 4.4H16.6C19 4.4 21 6.2 21 8.6V10.4Z' },
    { t: 'a', d: rrect(3, 10, 18, 10, 1.6) },
    { t: 'aD', bare: true, d: rrect(3, 13.6, 18, 1.6, 0) },
    { t: 'aH', d: rrect(10.4, 9, 3.2, 5, 0.8) },
  ],
  stairs: [{ t: 'a', d: poly(3, 20.4, 3, 15.4, 8, 15.4, 8, 10.4, 13, 10.4, 13, 5.4, 21, 5.4, 21, 20.4) }],
  lock: SKILL_ICONS.lock.layers,
  crown: [
    { t: 'a', d: poly(3, 7.6, 7.6, 12, 12, 4.6, 16.4, 12, 21, 7.6, 19.4, 17.6, 4.6, 17.6) },
    { t: 'aD', d: rrect(4.6, 18.2, 14.8, 2.8, 0.8) },
    { t: 'aH', bare: true, d: circ(12, 13.8, 1.4) },
  ],
  clock: [
    { t: 'a', s: 2, d: circ(12, 12, 8.8) },
    { t: 'a', s: 2.2, d: 'M12 6.8V12L15.6 14.2' },
  ],
  check: [{ t: 'a', s: 2.8, d: 'M4.6 12.8L9.6 17.6L19.4 6.6' }],
  x: [{ t: 'a', s: 2.8, d: 'M6.2 6.2L17.8 17.8M17.8 6.2L6.2 17.8' }],
  up: [{ t: 'a', d: poly(12, 3, 20.4, 11.6, 15.2, 11.6, 15.2, 20.8, 8.8, 20.8, 8.8, 11.6, 3.6, 11.6) }],
  down: [{ t: 'a', d: poly(12, 21, 20.4, 12.4, 15.2, 12.4, 15.2, 3.2, 8.8, 3.2, 8.8, 12.4, 3.6, 12.4) }],
  chevronDown: [{ t: 'a', s: 2.4, d: 'M6 9.4L12 15.4L18 9.4' }],
  chevronUp: [{ t: 'a', s: 2.4, d: 'M6 14.6L12 8.6L18 14.6' }],
  arrowRight: [{ t: 'a', s: 2.4, d: 'M4.6 12H19M13.4 6.4L19 12L13.4 17.6' }],
  link: [{ t: 'a', s: 2.2, d: 'M10.2 13.8L13.8 10.2M10.6 7.6L12.6 5.6A4 4 0 0 1 18.4 11.4L16.4 13.4M13.4 16.4L11.4 18.4A4 4 0 0 1 5.6 12.6L7.6 10.6' }],
  copy: [
    { t: 'aD', s: 1.9, d: 'M15.6 7.6V5.8A2 2 0 0 0 13.6 3.8H5.8A2 2 0 0 0 3.8 5.8V13.6A2 2 0 0 0 5.8 15.6H7.6' },
    { t: 'a', s: 1.9, d: rrect(8.4, 8.4, 11.8, 11.8, 2) },
  ],
  user: [
    { t: 'a', d: circ(12, 7.8, 4.2) },
    { t: 'a', d: 'M3.8 20.6C3.8 16.4 7.4 13.4 12 13.4C16.6 13.4 20.2 16.4 20.2 20.6Z' },
  ],
  trap: [
    { t: 'a', d: poly(3, 19.4, 6, 8.4, 9, 19.4) },
    { t: 'a', d: poly(9, 19.4, 12, 4.4, 15, 19.4) },
    { t: 'a', d: poly(15, 19.4, 18, 8.4, 21, 19.4) },
    { t: 'aD', d: rrect(2.4, 19, 19.2, 2.4, 0.6) },
  ],
  campfire: [
    { t: 'a', d: 'M12 2.6C13 5.8 16.6 7.4 16.6 11.8A4.6 4.6 0 0 1 7.4 11.8C7.4 9.4 8.8 8 9.4 6.6C9.8 8.2 10.6 9 11.2 9.2C11 6.8 11.2 4.6 12 2.6Z' },
    { t: 'aD', s: 2.2, d: 'M4.6 20.4L19.4 16.2M4.6 16.2L19.4 20.4' },
  ],
  door: [
    { t: 'a', d: 'M5 21V9.6A7 7 0 0 1 19 9.6V21Z' },
    { t: 'aD', bare: true, d: 'M8 21V10.2A4 4 0 0 1 16 10.2V21Z' },
    { t: 'aH', bare: true, d: circ(14, 15.6, 1) },
  ],
  eye: [
    { t: 'a', d: 'M2.2 12C4.6 7.4 8.1 5.2 12 5.2C15.9 5.2 19.4 7.4 21.8 12C19.4 16.6 15.9 18.8 12 18.8C8.1 18.8 4.6 16.6 2.2 12Z' },
    { t: 'k', d: circ(12, 12, 4) },
    { t: 'a', bare: true, d: circ(12, 12, 1.7) },
  ],
  gem: [
    { t: 'a', d: poly(7, 4, 17, 4, 21.2, 9.2, 12, 21, 2.8, 9.2) },
    { t: 'aD', bare: true, d: poly(2.8, 9.2, 21.2, 9.2, 12, 21) },
    { t: 'aH', bare: true, d: poly(7, 4, 12, 4, 9.2, 9.2, 2.8, 9.2), o: 0.75 },
  ],
  leaf: [
    { t: 'a', d: 'M3.6 20.4C3.6 11 9.4 3.6 20.4 3.6C20.4 14.4 13.2 20.4 3.6 20.4Z' },
    { t: 'aD', s: 1.5, bare: true, d: 'M4.4 19.6L14.4 9.6' },
  ],
  rock: [
    { t: 'a', d: poly(2.8, 18.4, 5, 10, 10, 5.2, 16.2, 6.4, 20.8, 11.2, 21.2, 18, 16, 20.6, 7, 20.6) },
    { t: 'aD', bare: true, d: poly(2.8, 18.4, 21.2, 15.6, 21.2, 18, 16, 20.6, 7, 20.6) },
    { t: 'aH', bare: true, d: poly(10, 5.2, 16.2, 6.4, 12.4, 9.6, 7.8, 9), o: 0.7 },
  ],
  axe: [
    { t: 'mD', s: 2.4, d: line(5, 21, 15.4, 6.4) },
    { t: 'a', d: 'M12.4 5.4C14.6 2.6 19.2 2.4 21.4 4.8C21.8 8.2 19.6 11.4 16.6 11.8Z' },
    { t: 'aH', bare: true, d: 'M14.4 5.2C16 3.8 18.6 3.6 20.2 4.6L15.6 7.8Z', o: 0.7 },
  ],
  armor: [
    { t: 'a', d: 'M7 3.6L12 5.6L17 3.6L21 6.8L19 11L17.4 10.2V20.4H6.6V10.2L5 11L3 6.8Z' },
    { t: 'aD', bare: true, d: 'M12 5.6L17 3.6L21 6.8L19 11L17.4 10.2V20.4H12Z' },
  ],
  ghost: [
    { t: 'a', d: 'M5 21V11A7 7 0 0 1 19 11V21L16.7 19L14.3 21L12 19L9.7 21L7.3 19Z' },
    { t: 'k', d: circ(9.4, 11.2, 1.6) },
    { t: 'k', d: circ(14.6, 11.2, 1.6) },
  ],
  chat: [
    { t: 'a', d: 'M3.6 6A2.8 2.8 0 0 1 6.4 3.2H17.6A2.8 2.8 0 0 1 20.4 6V13.6A2.8 2.8 0 0 1 17.6 16.4H10.4L5.6 20.4V16.4A2.8 2.8 0 0 1 3.6 13.6Z' },
    { t: 'k', d: circ(8.4, 9.8, 1.25) },
    { t: 'k', d: circ(12, 9.8, 1.25) },
    { t: 'k', d: circ(15.6, 9.8, 1.25) },
  ],
  play: [
    { t: 'a', d: poly(7, 4.4, 19.6, 12, 7, 19.6) },
    { t: 'aH', d: poly(7, 4.4, 13.3, 8.2, 7, 12) },
  ],
  pause: [
    { t: 'a', d: rrect(5.8, 4.4, 4.4, 15.2, 1.2) },
    { t: 'a', d: rrect(13.8, 4.4, 4.4, 15.2, 1.2) },
  ],
  home: [{ t: 'a', d: poly(12, 2.8, 21.2, 11.2, 18.4, 11.2, 18.4, 20.8, 14.2, 20.8, 14.2, 14.6, 9.8, 14.6, 9.8, 20.8, 5.6, 20.8, 5.6, 11.2, 2.8, 11.2) }],
  volume: [
    { t: 'a', d: poly(3, 9, 7.2, 9, 12.4, 4.4, 12.4, 19.6, 7.2, 15, 3, 15) },
    { t: 'a', s: 1.9, d: `${arc(12.4, 12, 4, -42, 42)}${arc(12.4, 12, 7.6, -48, 48)}` },
  ],
  plug: [
    { t: 'mD', s: 2.2, d: `${line(9, 2.4, 9, 7)}${line(15, 2.4, 15, 7)}` },
    { t: 'a', d: 'M5.4 6.8H18.6V10.6A6.6 6.6 0 0 1 5.4 10.6Z' },
    { t: 'aD', s: 2.2, d: line(12, 17.2, 12, 21.6) },
  ],
  target: [
    { t: 'a', s: 2, d: circ(12, 12, 9) },
    { t: 'a', s: 2, d: circ(12, 12, 5) },
    { t: 'a', d: circ(12, 12, 1.9) },
  ],
  venom: [
    { t: 'a', d: 'M10 5C10 5 15.8 11 15.8 15A5.8 5.8 0 0 1 4.2 15C4.2 11 10 5 10 5Z' },
    { t: 'aH', bare: true, d: ellipse(7.8, 15.2, 1.2, 2.2), o: 0.9 },
    { t: 'a', d: circ(17.8, 6.2, 2.4) },
    { t: 'a', d: circ(19.8, 12.4, 1.5) },
  ],
  moon: [{ t: 'a', d: 'M14.6 3A9.2 9.2 0 1 0 21 15.6A7.4 7.4 0 0 1 14.6 3Z' }],
  trophy: SKILL_ICONS.trophy.layers,
  help: [
    { t: 'a', d: circ(12, 12, 9.6) },
    { t: 'k', s: 2.3, d: 'M9.2 9.4A2.8 2.8 0 1 1 13.2 12C12.4 12.4 12 13 12 13.8' },
    { t: 'k', d: circ(12, 17.2, 1.4) },
  ],
  expand: [{ t: 'a', s: 2.2, d: 'M4 9.4V4H9.4M14.6 4H20V9.4M20 14.6V20H14.6M9.4 20H4V14.6' }],
  book: [
    { t: 'a', d: 'M12 6.4C9.8 4.8 6.8 4.2 3 4.6V18.6C6.8 18.2 9.8 18.8 12 20.4Z' },
    { t: 'aD', d: 'M12 6.4C14.2 4.8 17.2 4.2 21 4.6V18.6C17.2 18.2 14.2 18.8 12 20.4Z' },
  ],
  hammer: [
    { t: 'mD', d: rrect(10.6, 9.4, 2.8, 12, 1) },
    { t: 'a', d: rrect(4.4, 3.4, 15.2, 6.6, 1.4) },
    { t: 'aH', bare: true, d: rrect(5.6, 4.4, 4.4, 1.6, 0.8), o: 0.7 },
  ],
  web: [
    { t: 'a', s: 1.3, d: `${line(12, 2, 12, 22)}${line(2, 12, 22, 12)}${line(4.9, 4.9, 19.1, 19.1)}${line(19.1, 4.9, 4.9, 19.1)}` },
    { t: 'a', s: 1.3, d: `${octagon(12, 12, 4.4)}${octagon(12, 12, 8.4)}` },
  ],
  wing: [
    { t: 'a', d: 'M3 19.4C5 11 11 5.6 21.2 4.2C20.6 9 17.8 12 14.2 12.6C16.2 13.4 16.8 14.6 16.6 16C13.6 17.8 8.4 18.8 3 19.4Z' },
    { t: 'aD', bare: true, d: 'M3 19.4C8.4 18.8 13.6 17.8 16.6 16C14 16.6 10 16.8 6.6 16.4Z' },
  ],
  bomb: [
    { t: 'a', d: circ(10.4, 14, 7.4) },
    { t: 'aH', bare: true, d: ellipse(7.8, 11.4, 1.6, 2.2), o: 0.7 },
    { t: 'mD', s: 2.2, d: 'M15.4 8.8L17.8 6.4' },
    { t: 'aH', d: star(19.6, 4.4, 3, 1, 4) },
  ],
  scale: [
    { t: 'a', s: 1.8, d: `${line(12, 3.6, 12, 19.4)}${line(4.4, 6.8, 19.6, 6.8)}` },
    { t: 'aD', s: 1, d: 'M5.4 6.8L2.8 13M5.4 6.8L8 13M18.6 6.8L16 13M18.6 6.8L21.2 13' },
    { t: 'a', d: 'M2.2 13H8.6A3.2 3.2 0 0 1 2.2 13Z' },
    { t: 'a', d: 'M15.4 13H21.8A3.2 3.2 0 0 1 15.4 13Z' },
    { t: 'a', d: rrect(7.6, 19, 8.8, 2.4, 0.8) },
  ],
} satisfies Record<string, IconLayer[]>;

export type UiIconName = keyof typeof UI_ICONS;
