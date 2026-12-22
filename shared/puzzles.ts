// ==========================================
// Dungeon Mates — Bulmaca ve Zamanlama Odaları
//
// Kendi başına duran, 20-60 saniyelik isteğe bağlı odalar. Her birinin ortada
// görünen bir ödül sandığı, girişte gösterilen tek cümlelik bir kuralı ve
// parlayan bir başlangıç taşı vardır: bir oyuncu taşa basınca oda başlar.
// Başarı sandığı açar; sandığın kalitesi hıza ve hasar almamaya bağlıdır.
// Başarısızlık yalnız ödülü kapatır — oda baştan temiz sayılır (`cleared`),
// katın bitmesini hiçbir zaman engellemez.
//
//   Bulmaca (puzzle)
//     plates    Basınç Taşları : bütün taşlar aynı anda basılı olmalı. Odadaki
//                                kişi sayısı kadar taş (2-3); yalnızken taş
//                                bırakıldıktan sonra uzun süre yanık kalır.
//     blocks    Taş İtme       : iki bloğu iki işarete it (sokoban). Başlangıç
//                                taşında R bloklar geri döner.
//     braziers  Mangal Sırası  : ortadaki taş yazıt sırayı rünlerle söyler;
//                                mangalları o sırayla yak (R). Üç yanlış biter.
//     mirror    Işık Aynası    : aynaları çevir (R), ışın kristale değsin.
//     memory    Hafıza Karoları: yanan karoları aynı sırayla ez. Üç yanlış biter.
//   Zamanlama (timing)
//     spikes    Diken Koridoru : dikenler ritimle kalkar; kolu süre bitmeden çek.
//     flames    Alev Çarkı     : ortadaki çarkın alev kolları döner; kola ulaş.
//     boulders  Kaya Yağmuru   : odada kal, yuvarlanan kayalardan kaç.
//     collapse  Çöken Zemin    : zemin arkandan çöküyor; kola koş.
//     turret    Sekme Kulesi   : kulenin mermilerini tam vaktinde vurarak geri sek.
//
// Koordinatlar: her şey "ayak uzayında" hesaplanır. Bir oyuncunun sunucu konumu
// sprite'ının sol üst köşesidir (renderer/SkillFx.ts → GROUND_OFFSET), ayağı
// konumun yarım kare sağında ve biraz aşağısındadır. Karo (tx, ty) ayak
// uzayında [tx, tx+1) × [ty, ty+1) aralığıdır; ekrandaki karoyla birebir aynı.
// Bu yüzden istemci karoya bağlı her şeyi tam karonun üstüne çizer ve sunucu
// "bu taşın üstünde mi" sorusunu oyuncunun gördüğü yerle aynı cevaplar.
//
// Buradaki fonksiyonlar saftır ve istemci her karede çağırır: hiçbiri bellek
// ayırmaz. Yerleşimi sunucu kurar (server/PuzzleLayouts.ts), oda içi akışı
// server/PuzzleDirector.ts yürütür.
// ==========================================

import type { GameModeId } from './modes';
import type { Vec2 } from './entities';

export type PuzzleKind =
  | 'plates' | 'blocks' | 'braziers' | 'mirror' | 'memory'
  | 'spikes' | 'flames' | 'boulders' | 'collapse' | 'turret';

export type PuzzleFamily = 'puzzle' | 'timing';

export const PUZZLE_KINDS: readonly PuzzleKind[] = [
  'plates', 'blocks', 'braziers', 'mirror', 'memory',
  'spikes', 'flames', 'boulders', 'collapse', 'turret',
];

export function isPuzzleKind(v: unknown): v is PuzzleKind {
  return typeof v === 'string' && (PUZZLE_KINDS as readonly string[]).includes(v);
}

export type PuzzleInfo = {
  name: string;
  family: PuzzleFamily;
  /** Girişte gösterilen tek cümle — oyunun kuralı. */
  rule: string;
  /** Süre sınırı (sn). Kaya Yağmuru'nda dayanılacak süre. */
  limitSec: number;
  /** Altın sandık için hedef süre (sn); 0 = süreye bakılmaz. */
  parSec: number;
  /** Oyun alanının uzun ve kısa kenarı için en küçük ölçü (karo). */
  minLong: number;
  minShort: number;
};

export const PUZZLE_INFO: Record<PuzzleKind, PuzzleInfo> = {
  plates: {
    name: 'Basınç Taşları', family: 'puzzle', limitSec: 45, parSec: 14, minLong: 7, minShort: 5,
    rule: 'Bütün basınç taşları aynı anda basılı kalsın',
  },
  blocks: {
    name: 'Taş İtme', family: 'puzzle', limitSec: 70, parSec: 28, minLong: 7, minShort: 6,
    rule: 'Blokları işaretli taşlara it, başlangıç taşında R ile sıfırla',
  },
  braziers: {
    name: 'Mangal Sırası', family: 'puzzle', limitSec: 45, parSec: 16, minLong: 7, minShort: 5,
    rule: 'Yazıttaki rün sırasıyla mangalları yak, üç yanlışta söner',
  },
  mirror: {
    name: 'Işık Aynası', family: 'puzzle', limitSec: 50, parSec: 16, minLong: 7, minShort: 6,
    rule: 'Aynaları R ile çevir, ışını kristale ulaştır',
  },
  memory: {
    name: 'Hafıza Karoları', family: 'puzzle', limitSec: 60, parSec: 24, minLong: 7, minShort: 5,
    rule: 'Yanan karoları aynı sırayla ez, üç yanlışta biter',
  },
  spikes: {
    name: 'Diken Koridoru', family: 'timing', limitSec: 30, parSec: 9, minLong: 9, minShort: 3,
    rule: 'Dikenler ritimle kalkar, süre bitmeden karşıdaki kolu çek',
  },
  flames: {
    name: 'Alev Çarkı', family: 'timing', limitSec: 30, parSec: 9, minLong: 7, minShort: 7,
    rule: 'Dönen alev kollarının arasından geçip kolu çek',
  },
  boulders: {
    name: 'Kaya Yağmuru', family: 'timing', limitSec: 20, parSec: 0, minLong: 7, minShort: 7,
    rule: 'Yirmi saniye odada kal, işaretli hatlardan kaya yuvarlanır',
  },
  collapse: {
    name: 'Çöken Zemin', family: 'timing', limitSec: 0, parSec: 0, minLong: 9, minShort: 4,
    rule: 'Zemin arkandan çöküyor, deliklere basmadan kola koş',
  },
  turret: {
    name: 'Sekme Kulesi', family: 'timing', limitSec: 45, parSec: 22, minLong: 7, minShort: 7,
    rule: 'Mermi yaklaşınca saldır: geri seken mermi kuleyi kırar',
  },
};

// --- Durum ---
export const PUZZLE_IDLE = 0;
export const PUZZLE_ACTIVE = 1;
export const PUZZLE_WON = 2;
export const PUZZLE_FAILED = 3;
export type PuzzleStatus = typeof PUZZLE_IDLE | typeof PUZZLE_ACTIVE | typeof PUZZLE_WON | typeof PUZZLE_FAILED;

/** Sandık kademesi: 0 yok, 1 bronz, 2 gümüş, 3 altın. */
export const PUZZLE_TIER_NAMES = ['', 'Bronz', 'Gümüş', 'Altın'] as const;
export const PUZZLE_TIER_COLORS = ['#9ca3af', '#d08a52', '#d7dde6', '#f5c04a'] as const;

/**
 * Bir odanın değişmeyen yerleşimi (DungeonRoom.puzzle). Kat kurulurken bir kez
 * üretilir; tohumlu modlarda aynı tohum aynı odayı verir. Düz sayı listeleri
 * ağ paketini küçük tutar: `[x0, y0, x1, y1, …]`.
 */
export type PuzzleLayout = {
  kind: PuzzleKind;
  /** Oyun alanı (karo, hepsi zemin): x..x+w-1, y..y+h-1. */
  ax: number; ay: number; aw: number; ah: number;
  /** Parkurun ekseni: 0 = x boyunca, 1 = y boyunca. dir: başlangıç alçak (1) ya da yüksek (-1) uçta. */
  axis: 0 | 1;
  dir: 1 | -1;
  /** Başlangıç taşı, ödül sandığı, kol (zamanlama odaları; yoksa -1). */
  sx: number; sy: number;
  cx: number; cy: number;
  gx: number; gy: number;
  /** Odaya özgü tohum (Hafıza dizisi, Sekme Kulesi'nin hedefleri). */
  seed: number;
  /** plates: taşlar · blocks: işaretler · braziers: mangallar · mirror: aynalar · collapse: delikler. */
  pts?: number[];
  /** blocks: blokların ilk yerleri · braziers: her mangalın rünü · mirror: çözüm (yön bitleri) tek sayı. */
  aux?: number[];
  /** braziers: yakma sırası (mangal indisleri). */
  order?: number[];
  /** mirror: [yayıcı x, y, yön 0-3, kristal x, y, başlangıç maskesi]. */
  beam?: number[];
  /** memory: [ilk karo x, y, sütun, satır, adım, dizi boyu]. */
  grid?: number[];
  /** spikes: diken şeritlerinin parkur indisleri (u) · faz kaydırmaları ayrı listede. */
  strips?: number[];
  phases?: number[];
  /** spikes: bir tam ritim (tick). collapse: bir karonun çökme aralığı (tick). flames: bir tur (tick). */
  period?: number;
  /** flames: kol sayısı ve boyu (karo). */
  arms?: number;
  armLen?: number;
  /** boulders: [başlangıç tick'i, eksen, hat (mutlak karo), yön] × n. */
  rolls?: number[];
  /** Odanın dikdörtgeni — şeritler ve kayalar odanın bütün kesitini tutar. */
  rx: number; ry: number; rw: number; rh: number;
};

/**
 * Bir odanın canlı durumu (GameState.puzzles[oda id]). Her tick gönderilir;
 * yalnız katta bulmaca odası varken pakette yer alır.
 */
export type PuzzleState = {
  status: PuzzleStatus;
  /** Başladığı tick (boştayken 0). */
  t0: number;
  /** Süre sınırının dolduğu tick; 0 = yok. */
  end: number;
  /** Sonuçlandığı tick. */
  done: number;
  /** İnsan oyuncuların aldığı vuruş / yaptığı yanlış. Botlar sayılmaz. */
  hits: number;
  miss: number;
  /** Kazanınca sandık kademesi (1-3). */
  tier: number;
  /** Gereken (taş, sekme) ve tamamlanan sayı. */
  need: number;
  prog: number;
  /** plates: yanan taşlar · braziers: yanan mangallar · mirror: ayna yönleri. */
  mask: number;
  /** memory: şu an yanan karo (-1 yok); 0 = gösteriliyor, 1 = sıra oyuncuda. */
  lit: number;
  stage: number;
  /** blocks: blokların şimdiki yerleri [x0, y0, x1, y1]. */
  blocks?: number[];
  /** turret: mermiler [x, y, geri sekti (0/1)] × n, ayak uzayında. */
  bolts?: number[];
  /** turret: kulenin şarjı 0..1 ve nişan açısı. */
  charge?: number;
  aim?: number;
};

// --- Koordinat ---
/** Oyuncunun ayağı: sunucu konumu + bu kaydırma (renderer/SkillFx.ts → GROUND_OFFSET ile aynı). */
export const FOOT_DX = 0.5;
export const FOOT_DY = 0.65;

export function footTileX(pos: Vec2): number { return Math.floor(pos.x + FOOT_DX); }
export function footTileY(pos: Vec2): number { return Math.floor(pos.y + FOOT_DY); }
/**
 * [foot-reach] Kahramanın ayağı (tx, ty) karosunun ortasına `r` karo kadar yakın mı. Merdiven ve sandık menzili
 * konumu (sprite'ın sol üstü) karo ortasıyla ölçüyordu: soldan 1,1 karoda "Aşağı İn" çıkmıyor, sağdan 1,7 karoda çıkıyordu.
 */
export function footNearTile(pos: Vec2, tx: number, ty: number, r: number): boolean {
  const dx = pos.x + FOOT_DX - (tx + 0.5);
  const dy = pos.y + FOOT_DY - (ty + 0.5);
  return dx * dx + dy * dy <= r * r;
}

/** Parkur koordinatı (u: başlangıçtan uzaklık, v: kesit) → karo x. */
export function courseX(l: PuzzleLayout, u: number, v: number): number {
  if (l.axis === 0) return l.dir > 0 ? l.ax + u : l.ax + l.aw - 1 - u;
  return l.ax + v;
}
export function courseY(l: PuzzleLayout, u: number, v: number): number {
  if (l.axis === 1) return l.dir > 0 ? l.ay + u : l.ay + l.ah - 1 - u;
  return l.ay + v;
}
/** Karonun parkur indisi (u); oyun alanının dışında da tanımlı (negatif / L'den büyük). */
export function courseU(l: PuzzleLayout, x: number, y: number): number {
  if (l.axis === 0) return l.dir > 0 ? x - l.ax : l.ax + l.aw - 1 - x;
  return l.dir > 0 ? y - l.ay : l.ay + l.ah - 1 - y;
}
export function courseLength(l: PuzzleLayout): number { return l.axis === 0 ? l.aw : l.ah; }
export function courseWidth(l: PuzzleLayout): number { return l.axis === 0 ? l.ah : l.aw; }

export function inArea(l: PuzzleLayout, x: number, y: number): boolean {
  return x >= l.ax && y >= l.ay && x < l.ax + l.aw && y < l.ay + l.ah;
}
export function inRoomRect(l: PuzzleLayout, x: number, y: number): boolean {
  return x >= l.rx && y >= l.ry && x < l.rx + l.rw && y < l.ry + l.rh;
}

// --- Ayarlar ---
/** Başlangıç taşı, kol ve etkileşim yarıçapı (karo, ayak uzayında). */
export const PUZZLE_INTERACT_RADIUS = 1.35;
/** Yalnızken (taş sayısından az kişi varken) bırakılan taş bu kadar yanık kalır. */
export const PLATE_LATCH_SOLO_TICKS = 120;
export const PLATE_LATCH_COOP_TICKS = 16;
/** Bloğun kaymasına yetecek itme süresi (tick). */
export const BLOCK_PUSH_TICKS = 5;
/** Hafıza: bir karonun yanık kaldığı ve iki karo arası süre, gösterim öncesi bekleme. */
export const MEMORY_LIT_TICKS = 16;
export const MEMORY_GAP_TICKS = 8;
export const MEMORY_LEAD_TICKS = 20;
/** Bir karoyu ezmiş sayılmak için üstünde durma süresi (tick) — geçip giderken yanlış sayılmasın. */
export const MEMORY_STEP_TICKS = 3;
/** Mangal ve hafızada izin verilen yanlış. */
export const PUZZLE_MAX_MISSES = 3;
/** Diken: uyarı ve kalkık kalma süresi (tick). */
export const SPIKE_WARN_TICKS = 10;
export const SPIKE_UP_TICKS = 12;
/** Alev kolunun yarı genişliği ve göbeğin boş yarıçapı (karo). */
export const FLAME_HALF_WIDTH = 0.42;
export const FLAME_HUB = 0.7;
/** Kaya: uyarı süresi (tick), hız (karo/tick), yarıçap (karo). */
export const BOULDER_WARN_TICKS = 22;
export const BOULDER_SPEED = 0.28;
export const BOULDER_RADIUS = 0.5;
/** Çöken zemin: ilk çöküşe kadar bekleme ve çatlağın önden gelişi (karo). */
export const COLLAPSE_DELAY_TICKS = 34;
export const COLLAPSE_CRACK_LEAD = 1;
/** Kule: şarj süresi, mermi hızları, sekme menzili ve vuruş yarıçapı. */
export const TURRET_CHARGE_TICKS = 16;
export const TURRET_BOLT_SPEED = 0.19;
export const TURRET_RETURN_SPEED = 0.42;
export const TURRET_PARRY_RANGE = 1.6;
export const TURRET_PARRY_WINDOW = 4;
export const TURRET_HIT_RADIUS = 0.45;
/** Aynı oyuncunun aynı tehlikeden iki vuruş arasındaki en kısa süre (tick). */
export const PUZZLE_HIT_COOLDOWN = 18;
/** Kaya Yağmuru: odada hiç insan kalmazsa bu kadar tick sonra biter. */
export const PUZZLE_ABANDON_TICKS = 50;

/** Tehlike hasarı (kat ölçekli, zorluk ve modifiye ediciler sunucuda ayrıca). */
export function puzzleDamage(kind: PuzzleKind, floor: number): number {
  switch (kind) {
    case 'spikes': return 5 + Math.floor(floor * 1.2);
    case 'flames': return 6 + floor;
    case 'boulders': return 7 + Math.floor(floor * 1.3);
    case 'collapse': return 6 + floor;
    case 'turret': return 5 + floor;
    default: return 0;
  }
}

// --- Yerleşim ağırlıkları ---
/** Tema katı başına bir bulmaca odasının çıkma olasılığı. */
export const PUZZLE_CHANCE_BY_FLOOR: Readonly<Record<number, number>> = {
  1: 0.35, 2: 0.6, 3: 0.5, 4: 0.65, 5: 0.55, 6: 0.7, 7: 0.6, 8: 0.55, 9: 0.7, 10: 0.45,
};
/** Bu kattan itibaren (3+ kişilik katlarda) ikinci bir oda da çıkabilir. */
export const PUZZLE_SECOND_MIN_FLOOR = 6;
export const PUZZLE_SECOND_CHANCE = 0.35;
/** Mod çarpanı: Boss Koşusu'nun ve Kuşatma'nın odası yok; Sonsuz Derinlik biraz daha az. */
export const PUZZLE_MODE_MULT: Readonly<Record<GameModeId, number>> = {
  story: 1, endless: 0.85, bossrush: 0, daily: 1, weekly: 1,
  // Kuşatma üreticiyi hiç çağırmaz; Hız Koşusu'nda oda saati yer, daha seyrek.
  horde: 0, timerush: 0.6, cursed: 1,
  // Derin Zindan: kısa ve sert; arada bir oda nefes aldırır.
  abyss: 0.6,
  // [training] [duel] Tek arena: üretici çağrılmaz.
  training: 0, duel1v1: 0, duel2v2: 0,
};
/**
 * Tema katına göre tür ağırlıkları. İlk katlar düşünmeye, sonrakiler
 * zamanlamaya yaslanır; her tür birden çok katta görünür.
 */
export const PUZZLE_KIND_WEIGHTS_BY_FLOOR: Readonly<Record<number, ReadonlyArray<readonly [PuzzleKind, number]>>> = {
  1: [['plates', 3], ['braziers', 3], ['spikes', 2]],
  2: [['plates', 2], ['braziers', 2], ['memory', 2], ['spikes', 2], ['blocks', 1]],
  3: [['blocks', 2], ['mirror', 2], ['memory', 1], ['spikes', 1], ['flames', 2]],
  4: [['mirror', 2], ['blocks', 2], ['plates', 1], ['flames', 2], ['boulders', 2]],
  5: [['memory', 2], ['braziers', 1], ['collapse', 2], ['boulders', 2], ['turret', 1]],
  6: [['blocks', 2], ['mirror', 1], ['plates', 1], ['collapse', 2], ['turret', 2], ['spikes', 1]],
  7: [['memory', 1], ['mirror', 2], ['flames', 2], ['turret', 2], ['boulders', 1]],
  8: [['braziers', 1], ['blocks', 1], ['flames', 2], ['collapse', 2], ['spikes', 2]],
  9: [['memory', 2], ['mirror', 1], ['turret', 2], ['boulders', 2], ['collapse', 1]],
  10: [['plates', 1], ['blocks', 1], ['flames', 2], ['turret', 2], ['spikes', 1], ['boulders', 1]],
};

/** Oyun alanı bu türe yeter mi? */
export function puzzleFits(kind: PuzzleKind, aw: number, ah: number): boolean {
  const info = PUZZLE_INFO[kind];
  const long = aw >= ah ? aw : ah;
  const short = aw >= ah ? ah : aw;
  return long >= info.minLong && short >= info.minShort;
}

// --- Saf zaman fonksiyonları (sunucu ve istemci aynı sonucu bulur) ---

/** Diken şeridi: 0 inik, 1 uyarı, 2 kalkık. `stripIdx` → layout.strips indisi. */
export function spikeState(l: PuzzleLayout, stripIdx: number, elapsed: number): number {
  const period = l.period ?? 36;
  const off = l.phases?.[stripIdx] ?? 0;
  let t = (elapsed + off) % period;
  if (t < 0) t += period;
  // Döngü: [0, period - warn - up) inik, sonra uyarı, sonra kalkık.
  const upAt = period - SPIKE_UP_TICKS;
  if (t >= upAt) return 2;
  if (t >= upAt - SPIKE_WARN_TICKS) return 1;
  return 0;
}

/** Parkur indisi u'daki şeridin listedeki yeri (yoksa -1). */
export function spikeStripAt(l: PuzzleLayout, u: number): number {
  const s = l.strips;
  if (!s) return -1;
  for (let i = 0; i < s.length; i++) if (s[i] === u) return i;
  return -1;
}

/** Alev Çarkı: k'ıncı kolun açısı (radyan). Başlangıçta kollar parkura dik durur. */
export function flameArmAngle(l: PuzzleLayout, k: number, elapsed: number): number {
  const arms = l.arms ?? 2;
  const period = l.period ?? 110;
  const base = l.axis === 0 ? Math.PI / 2 : 0;
  return base + (k / arms) * Math.PI * 2 + (elapsed / period) * Math.PI * 2;
}

/** Çarkın göbeği (ayak uzayında, karo merkezi). */
export function flamePivotX(l: PuzzleLayout): number { return l.ax + Math.floor(l.aw / 2) + 0.5; }
export function flamePivotY(l: PuzzleLayout): number { return l.ay + Math.floor(l.ah / 2) + 0.5; }

/** (x, y) bir alev kolunun içinde mi? */
export function flameHits(l: PuzzleLayout, elapsed: number, x: number, y: number, pad = 0): boolean {
  const px = flamePivotX(l);
  const py = flamePivotY(l);
  const dx = x - px;
  const dy = y - py;
  const len = l.armLen ?? 4;
  const d2 = dx * dx + dy * dy;
  if (d2 < FLAME_HUB * FLAME_HUB || d2 > (len + pad) * (len + pad)) return false;
  const arms = l.arms ?? 2;
  for (let k = 0; k < arms; k++) {
    const a = flameArmAngle(l, k, elapsed);
    const ux = Math.cos(a);
    const uy = Math.sin(a);
    const along = dx * ux + dy * uy;
    if (along < 0) continue;
    const across = Math.abs(-dx * uy + dy * ux);
    if (across <= FLAME_HALF_WIDTH + pad) return true;
  }
  return false;
}

export const BOULDER_FIELDS = 4;

/**
 * i'inci kayanın durumu: -1 henüz yok / bitti, 0..1 uyarı dolumu (yuvarlanmadan
 * önce), 2 yuvarlanıyor (konumu boulderX / boulderY verir).
 */
export function boulderPhase(l: PuzzleLayout, i: number, elapsed: number): number {
  const r = l.rolls;
  if (!r) return -1;
  const t = elapsed - r[i * BOULDER_FIELDS];
  if (t < 0) return -1;
  if (t < BOULDER_WARN_TICKS) return t / BOULDER_WARN_TICKS;
  const travel = (r[i * BOULDER_FIELDS + 1] === 0 ? l.rw : l.rh) + 2;
  if ((t - BOULDER_WARN_TICKS) * BOULDER_SPEED > travel) return -1;
  return 2;
}

/** Yuvarlanan kayanın hat boyunca konumu (ayak uzayı, karo). */
function boulderAlong(l: PuzzleLayout, i: number, elapsed: number): number {
  const r = l.rolls as number[];
  const t = elapsed - r[i * BOULDER_FIELDS] - BOULDER_WARN_TICKS;
  const horizontal = r[i * BOULDER_FIELDS + 1] === 0;
  const dir = r[i * BOULDER_FIELDS + 3];
  const lo = (horizontal ? l.rx : l.ry) - 1;
  const hi = (horizontal ? l.rx + l.rw : l.ry + l.rh) + 1;
  const d = t * BOULDER_SPEED;
  return dir > 0 ? lo + d : hi - d;
}
export function boulderX(l: PuzzleLayout, i: number, elapsed: number): number {
  const r = l.rolls as number[];
  return r[i * BOULDER_FIELDS + 1] === 0 ? boulderAlong(l, i, elapsed) : r[i * BOULDER_FIELDS + 2] + 0.5;
}
export function boulderY(l: PuzzleLayout, i: number, elapsed: number): number {
  const r = l.rolls as number[];
  return r[i * BOULDER_FIELDS + 1] === 1 ? boulderAlong(l, i, elapsed) : r[i * BOULDER_FIELDS + 2] + 0.5;
}
export function boulderCount(l: PuzzleLayout): number {
  return l.rolls ? l.rolls.length / BOULDER_FIELDS : 0;
}

/**
 * Çöken zemin: parkur indisi u'nun durumu. 0 sağlam, 1 çatlıyor (az sonra
 * çöker), 2 çöktü. Önden giden cephe her `period` tick'te bir karo ilerler.
 */
export function collapseState(l: PuzzleLayout, u: number, elapsed: number): number {
  const per = l.period ?? 9;
  const front = (elapsed - COLLAPSE_DELAY_TICKS) / per; // bu u'dan küçükler çöktü
  if (u < front) return 2;
  if (u < front + COLLAPSE_CRACK_LEAD + 1) return 1;
  return 0;
}
/** Cephenin kola varacağı tick sayısı — süre sınırı bu. */
export function collapseDuration(l: PuzzleLayout): number {
  return COLLAPSE_DELAY_TICKS + (l.period ?? 9) * courseLength(l);
}
/** (x, y) baştan açık bir delik mi? */
export function collapseHole(l: PuzzleLayout, x: number, y: number): boolean {
  const p = l.pts;
  if (!p) return false;
  for (let i = 0; i < p.length; i += 2) if (p[i] === x && p[i + 1] === y) return true;
  return false;
}

// --- Işık Aynası ---
const BEAM_DX = [1, 0, -1, 0];
const BEAM_DY = [0, 1, 0, -1];

/** Aynanın indisi (yoksa -1). */
export function mirrorAt(l: PuzzleLayout, x: number, y: number): number {
  const p = l.pts;
  if (!p) return -1;
  for (let i = 0; i < p.length; i += 2) if (p[i] === x && p[i + 1] === y) return i >> 1;
  return -1;
}

/**
 * Işını izler. `mask` bit i = i'inci aynanın yönü (0 '/', 1 '\'). `out` verilirse
 * kırılma noktaları [x, y, …] (karo merkezi) yazılır; dönüş: kristale değdiyse
 * nokta sayısının negatifi değil — `hit` bayrağı için {@link beamHitsCrystal}.
 * Dönen değer yazılan nokta sayısıdır.
 */
export function traceBeam(l: PuzzleLayout, mask: number, out?: Float32Array | number[]): number {
  const b = l.beam;
  if (!b) return 0;
  let x = b[0];
  let y = b[1];
  let d = b[2];
  let n = 0;
  if (out) { out[0] = x + 0.5; out[1] = y + 0.5; }
  n = 1;
  for (let step = 0; step < 96; step++) {
    x += BEAM_DX[d];
    y += BEAM_DY[d];
    if (!inArea(l, x, y)) {
      if (out) { out[n * 2] = x + 0.5 - BEAM_DX[d] * 0.5; out[n * 2 + 1] = y + 0.5 - BEAM_DY[d] * 0.5; }
      return n + 1;
    }
    if (x === b[3] && y === b[4]) {
      if (out) { out[n * 2] = x + 0.5; out[n * 2 + 1] = y + 0.5; }
      return n + 1;
    }
    const m = mirrorAt(l, x, y);
    if (m >= 0) {
      if (out) { out[n * 2] = x + 0.5; out[n * 2 + 1] = y + 0.5; }
      n++;
      if (n >= 30) return n;
      const slash = ((mask >> m) & 1) === 0; // '/'
      // '/' : (dx,dy) → (-dy,-dx) · '\' : (dx,dy) → (dy,dx). Yönler 0 sağ, 1 aşağı, 2 sol, 3 yukarı.
      if (slash) d = d === 0 ? 3 : d === 1 ? 2 : d === 2 ? 1 : 0;
      else d = d === 0 ? 1 : d === 1 ? 0 : d === 2 ? 3 : 2;
    }
  }
  return n;
}

/** Bu ayna yönleriyle ışın kristale ulaşıyor mu? */
export function beamHitsCrystal(l: PuzzleLayout, mask: number): boolean {
  const b = l.beam;
  if (!b) return false;
  let x = b[0];
  let y = b[1];
  let d = b[2];
  for (let step = 0; step < 96; step++) {
    x += BEAM_DX[d];
    y += BEAM_DY[d];
    if (!inArea(l, x, y)) return false;
    if (x === b[3] && y === b[4]) return true;
    const m = mirrorAt(l, x, y);
    if (m >= 0) {
      const slash = ((mask >> m) & 1) === 0;
      if (slash) d = d === 0 ? 3 : d === 1 ? 2 : d === 2 ? 1 : 0;
      else d = d === 0 ? 1 : d === 1 ? 0 : d === 2 ? 3 : 2;
    }
  }
  return false;
}

/** Hafıza ızgarasının i'inci karosu. */
export function memoryTileX(l: PuzzleLayout, i: number): number {
  const g = l.grid as number[];
  return g[0] + (i % g[2]) * g[4];
}
export function memoryTileY(l: PuzzleLayout, i: number): number {
  const g = l.grid as number[];
  return g[1] + Math.floor(i / g[2]) * g[4];
}
export function memoryTileAt(l: PuzzleLayout, x: number, y: number): number {
  const g = l.grid;
  if (!g) return -1;
  const dx = x - g[0];
  const dy = y - g[1];
  if (dx < 0 || dy < 0 || dx % g[4] !== 0 || dy % g[4] !== 0) return -1;
  const c = dx / g[4];
  const r = dy / g[4];
  if (c >= g[2] || r >= g[3]) return -1;
  return r * g[2] + c;
}

/** Rün şekilleri (Mangal Sırası): 5×5 piksel, istemci çizer. */
export const PUZZLE_RUNES: readonly (readonly string[])[] = [
  ['..X..', '.X.X.', 'X...X', '.X.X.', '..X..'], // elmas
  ['X...X', '.X.X.', '..X..', '.X.X.', 'X...X'], // çarpı
  ['XXXXX', 'X...X', 'X.X.X', 'X...X', 'XXXXX'], // göz
  ['..X..', '..X..', 'XXXXX', '..X..', '..X..'], // haç
  ['X.X.X', 'X.X.X', 'XXXXX', '..X..', '..X..'], // çatal
  ['..X..', '.XXX.', 'XXXXX', '..X..', '.XXX.'], // ok
];
export const PUZZLE_RUNE_COLORS: readonly string[] = ['#7dd3fc', '#f9a8d4', '#fde047', '#86efac', '#fdba74', '#c4b5fd'];

/** Sandık kademesi: süre, yanlış ve vuruştan. */
export function puzzleTier(kind: PuzzleKind, seconds: number, hits: number, miss: number): number {
  const info = PUZZLE_INFO[kind];
  if (info.family === 'puzzle') {
    if (seconds <= info.parSec && miss === 0) return 3;
    if (seconds <= info.parSec * 2 && miss <= 1) return 2;
    return 1;
  }
  if (kind === 'boulders') return hits === 0 ? 3 : hits <= 2 ? 2 : 1;
  const parOk = info.parSec <= 0 || seconds <= info.parSec;
  if (hits === 0 && parOk) return 3;
  if (hits <= 2) return 2;
  return 1;
}

/** Ödül: kademe başına altın yığını ve çarpanı. Gümüş bir iksir, altın her oyuncuya güç ve bir silah ekler. */
export const PUZZLE_REWARD_PILES = [0, 2, 3, 3] as const;
export const PUZZLE_REWARD_GOLD_MULT = [0, 2, 2.5, 3] as const;
