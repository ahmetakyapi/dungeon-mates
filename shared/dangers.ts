// ==========================================
// Dungeon Mates — Tehlike Alanları
//
// Canavarların ve boss'ların yere bıraktığı, önce dolan sonra vuran alanlar.
// Oyuncuların zemin alanlarının (GroundZoneState) düşman tarafındaki karşılığı;
// ayrı tutulur çünkü kuralı farklı: bunlar OYUNCUYA zarar verir ve her biri
// vurmadan önce bir "kurulma" süresi gösterir.
//
//   kurulma (arm)  : alan görünür, içi dolar. Hasar YOK. Kaçma penceresi bu.
//   vuruş          : kurulma bittiği tick, o an içinde duranlara bir kez vurur.
//   kalıcılık      : bazı alanlar vurduktan sonra yerde kalır (zehir gölü, ağ,
//                    alev) ve içinde durana aralıklı etki eder.
//
// İstemci şekli sunucunun sınadığı şekliyle birebir çizer (renderer/ContentFx.ts):
// "kırmızının dışına çık" sözü tutulur.
// ==========================================

import type { Vec2 } from './entities';

/** Görsel tema + davranış ailesi. Ne yaptığını sunucudaki tanım söyler. */
export type DangerKind =
  | 'blast'   // patlama (bomba, darbe)
  | 'fire'    // alev sütunu / alev hattı — kalırsa yakar
  | 'venom'   // zehir gölü — yavaşlatır, zehirler
  | 'plague'  // veba bulutu
  | 'web'     // ağ — yalnızca yavaşlatır
  | 'rock'    // göçük — sersemletir
  | 'root'    // kök — yere bağlar
  | 'hex'     // lanet lekesi — yavaşlatır, yakar
  | 'burrow'  // yerin altından / tavandan gelen şey
  | 'brand'   // damga: bir oyuncunun peşinden yürür, sonra onun üstünde patlar
  | 'crystal' // kristal dalgası — halka halka dışarı yürür
  | 'void';   // Ateş-i Kadim'in kökü (Derin Zindan): hiçlik çatlağı

export const DANGER_CIRCLE = 0;
export const DANGER_LINE = 1;
/** Halka: `radius` dış, `inner` iç yarıçap. İçi güvenli — dalganın arasında durulur. */
export const DANGER_RING = 2;
export type DangerShape = typeof DANGER_CIRCLE | typeof DANGER_LINE | typeof DANGER_RING;

export type DangerState = {
  id: string;
  kind: DangerKind;
  shape: DangerShape;
  /** Daire: merkez. Çizgi: başlangıç noktası. */
  position: Vec2;
  /** Daire: yarıçap. Çizgi: yarı genişlik (kare). */
  radius: number;
  /** Çizgi yönü (normalize) ve boyu; dairede 0. */
  dirX: number;
  dirY: number;
  length: number;
  /** Vuruşa kalan tick; 0 = kuruldu. */
  armLeft: number;
  armTotal: number;
  /** Vurduktan sonra yerde kalacağı süre (kalan / toplam); 0 = kalmaz. */
  lingerLeft: number;
  lingerTotal: number;
  /** Halkanın iç yarıçapı (yalnız DANGER_RING). */
  inner?: number;
  /**
   * Damga: bu oyuncunun peşinden yürür; kurulmanın son `lockLeft` tick'inde
   * durur ki kaçma payı kalsın. İstemci yalnız çizer.
   */
  followId?: string;
  /** Takip bu tick sayısı kalınca biter (armLeft ≤ lockAt). */
  lockAt?: number;
};

/** Bir noktanın alanın içinde olup olmadığı — sunucu ve denetimler aynı testi kullanır. */
export function dangerContains(d: DangerState, x: number, y: number): boolean {
  const dx = x - d.position.x;
  const dy = y - d.position.y;
  if (d.shape === DANGER_CIRCLE) return dx * dx + dy * dy <= d.radius * d.radius;
  if (d.shape === DANGER_RING) {
    const sq = dx * dx + dy * dy;
    const inner = d.inner ?? 0;
    return sq <= d.radius * d.radius && sq >= inner * inner;
  }
  const along = dx * d.dirX + dy * d.dirY;
  if (along < 0 || along > d.length) return false;
  const across = Math.abs(-dx * d.dirY + dy * d.dirX);
  return across <= d.radius;
}

/** Her tür için zemin rengi — istemci çizimi ve efsane buradan okur. */
export const DANGER_COLORS: Record<DangerKind, { arm: string; core: string; glow: string }> = {
  blast: { arm: '#ef4444', core: '#fca5a5', glow: '#fecaca' },
  fire: { arm: '#f97316', core: '#fdba74', glow: '#fde68a' },
  venom: { arm: '#84cc16', core: '#bef264', glow: '#d9f99d' },
  plague: { arm: '#a3a635', core: '#d9d36a', glow: '#ecfccb' },
  web: { arm: '#cbd5e1', core: '#e2e8f0', glow: '#f8fafc' },
  rock: { arm: '#a8a29e', core: '#d6d3d1', glow: '#f5f5f4' },
  root: { arm: '#4ade80', core: '#86efac', glow: '#bbf7d0' },
  hex: { arm: '#c084fc', core: '#e9d5ff', glow: '#f5d0fe' },
  burrow: { arm: '#d97706', core: '#fbbf24', glow: '#fde68a' },
  brand: { arm: '#dc2626', core: '#fb7185', glow: '#fecdd3' },
  crystal: { arm: '#38bdf8', core: '#bae6fd', glow: '#f0f9ff' },
  void: { arm: '#7c3aed', core: '#c4b5fd', glow: '#ede9fe' },
};

/**
 * [blast-read] Patlayacak şeylerin geri sayımı (sahibi, 10 Ara 2026: "patlayacak
 * şeyler … her şey daha iyi olmalı"). Fitilci, kurulan bomba/havan/varil/damga:
 * ilerleme p'de yanıp sönme evresi `blinkA·p + blinkB·p³` (her tam sayı bir yanış
 * — sona doğru hızlanır), hız `solidHz`'i aşınca kesintisiz yanar; patlamaya
 * `finalBeatMs` kala bütün şekil beyaza döner. Çizim (`renderer/BlastFx.ts`,
 * `ContentFx`) ve fitil bip sesi (`audio/cues.ts` → `fuseTick`) aynı saati okur.
 */
export const BLAST_READ = {
  blinkA: 2,
  blinkB: 5,
  solidHz: 9,
  finalBeatMs: 150,
  /** Bip yalnız yerel kahraman şeklin kenarına bu kadar karo yakınken. */
  beepReach: 3,
  /** Barut Kalpli elitin ölüm halkası bu can oranının altında görünür. */
  volatileWarnHp: 0.45,
} as const;

/** Patlayan tehlike türleri: yanıp söner, son vuruşta parlar, patlayınca is bırakır. */
export function dangerExplodes(kind: DangerKind): boolean {
  return kind === 'blast' || kind === 'brand';
}

/** Yanıp sönme evresi (bkz. `BLAST_READ`). */
export function fuseBlinkPhase(p: number): number {
  return BLAST_READ.blinkA * p + BLAST_READ.blinkB * p * p * p;
}

/** Bu ilerlemede (0..1) yanıyor mu? `durMs` kurulmanın toplam süresi. */
export function fuseBlinkOn(p: number, durMs: number): boolean {
  const hz = (BLAST_READ.blinkA + 3 * BLAST_READ.blinkB * p * p) / Math.max(0.05, durMs / 1000);
  if (hz >= BLAST_READ.solidHz) return true;
  const f = fuseBlinkPhase(p);
  return f - Math.floor(f) >= 0.5;
}
