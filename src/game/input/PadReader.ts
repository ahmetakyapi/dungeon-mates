// ==========================================
// Dungeon Mates — Oyun kolu okuma [pad]
//
// Standart düzen (W3C "standard" mapping): A 0 · B 1 · X 2 · Y 3 · LB 4 · RB 5 · LT 6 · RT 7 · Geri 8 · Başlat 9 ·
// R3 11 · yön tuşları 12-15. Kare başına bir kez okunur (`read`), kenarlar bit maskesiyle bulunur; bellek ayrılmaz.
// Saf modül: `window` istemez, `check:keybind` sahte kolla sınar.
// ==========================================

import type { BindAction } from './keybindings';

/** Kolun okunan parçası (tarayıcının Gamepad'i buna uyar; denetim sahtesini verir). */
export type PadLike = {
  readonly axes: readonly number[];
  readonly buttons: readonly { readonly pressed: boolean; readonly value?: number }[];
};

/** Düğmelerin oyundaki işi; menüdeki tablo da buradan okunur. */
export const PAD = {
  attack: [0, 7], ability: [1], interact: [2], skill2: [3], dodge: [4, 6], ultimate: [5],
  map: [8], pause: [9], lock: [11], card1: [14], card2: [12], card3: [15], reroll: [13],
  /** Pencerede "bas" (dövüşte saldırı). */
  confirm: [0],
} as const;
export type PadAction = keyof typeof PAD;

/** Menüde görünen satırlar (Xbox adları; PlayStation karşılığı ayraçta). */
export const PAD_ROWS: readonly { keys: readonly string[]; label: string; note?: string }[] = [
  { keys: ['Sol Çubuk'], label: 'Yürü' },
  { keys: ['Sağ Çubuk'], label: 'Nişan', note: 'Almazsan en yakın düşman' },
  { keys: ['A', 'RT'], label: 'Saldırı', note: "PlayStation'da ✕ ve R2" },
  { keys: ['LB', 'LT'], label: 'Takla', note: 'O an hasar almazsın' },
  { keys: ['B'], label: 'Yetenek', note: "PlayStation'da ○" },
  { keys: ['Y'], label: 'İkinci Yetenek', note: "PlayStation'da △" },
  { keys: ['RB'], label: 'Ulti' },
  { keys: ['X'], label: 'Etkileşim', note: 'Basılı tut: arkadaşı kaldır' },
  { keys: ['R3'], label: 'Kilitlen', note: 'Sağ çubuğa bas' },
  { keys: ['◀', '▲', '▶'], label: 'Kart Seç', note: '▼ açar, açıkken yeniden çeker' },
  { keys: ['Geri'], label: 'Harita' },
  { keys: ['Başlat'], label: 'Bu Menü' },
];

/** Eylemin kol kapağı (HUD, tuval ipuçları); listede olmayan eylemin kolda düğmesi yok, klavye tuşu yazılır. */
export const PAD_LABELS: Readonly<Partial<Record<BindAction, string>>> = {
  attack: 'RT', ability: 'B', skill2: 'Y', ultimate: 'RB', dodge: 'LT', interact: 'X', revive: 'X', lock: 'R3', map: 'Geri', cards: '▼',
};

/** Çubuğun ortasındaki ölü bölge ve nişanın devreye girdiği eğim. */
const DEAD = 0.18;
const FULL = 0.92;
const AIM_ON = 0.35;
/** Tetik bu kadar basılınca düğme sayılır. */
const TRIGGER_ON = 0.35;

export class PadReader {
  /** Sol çubuk: ölü bölgeden sonra 0..1'e yayılmış, boyu en çok 1. */
  dx = 0;
  dy = 0;
  /** Sağ çubuğun açısı; eğilmemişse undefined (kendiliğinden nişan). */
  aim: number | undefined = undefined;
  /** Son okumada bir düğmeye ya da çubuğa dokunuldu. */
  touched = false;
  private muted = false;
  private down = 0;
  private edge = 0;

  /** Kolun bu karedeki hâli; kol yoksa null verilir ve her şey bırakılır. */
  read(pad: PadLike | null): void {
    let now = 0;
    this.muted = false;
    this.dx = 0; this.dy = 0; this.aim = undefined;
    if (pad) {
      const n = Math.min(17, pad.buttons.length);
      for (let i = 0; i < n; i++) if (pad.buttons[i].pressed || (pad.buttons[i].value ?? 0) > TRIGGER_ON) now |= 1 << i;
      const lx = pad.axes[0] ?? 0, ly = pad.axes[1] ?? 0;
      const mag = Math.sqrt(lx * lx + ly * ly);
      if (mag > DEAD) {
        const k = Math.min(1, (mag - DEAD) / (FULL - DEAD)) / mag;
        this.dx = lx * k; this.dy = ly * k;
      }
      const rx = pad.axes[2] ?? 0, ry = pad.axes[3] ?? 0;
      if (rx * rx + ry * ry > AIM_ON * AIM_ON) this.aim = Math.atan2(ry, rx);
    }
    this.edge = now & ~this.down;
    this.down = now;
    this.touched = now !== 0 || this.dx !== 0 || this.dy !== 0 || this.aim !== undefined;
  }

  /** Pencere açık: oyun bu karede kolu görmez. Basılı düğmeler unutulmaz, yoksa her kare yeniden basılmış sayılır. */
  mute(): void { this.muted = true; this.dx = 0; this.dy = 0; this.aim = undefined; }

  held(a: PadAction): boolean { return this.any(a, this.down); }
  /** Bu karede basıldı (basılı tutmak yinelemez). */
  pressed(a: PadAction): boolean { return this.any(a, this.edge); }

  private any(a: PadAction, bits: number): boolean {
    if (this.muted) return false;
    const list = PAD[a];
    for (let i = 0; i < list.length; i++) if (bits & (1 << list[i])) return true;
    return false;
  }
}
