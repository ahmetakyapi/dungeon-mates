// ==========================================
// Dungeon Mates — Dokunsal geri bildirim
//
// Telefon titreşimi (`navigator.vibrate`) ve oyun kolunun motorları aynı adlardan beslenir. Küçük ekranda ekran
// sarsıntısı parmağın altında kalıyor; kolda da vuruşun ağırlığını el hisseder. iOS tarayıcıları titreşim vermez.
//
// Ekran sarsıntısı ayarı sıfırsa ikisi de susar: aynı "fiziksel geri bildirim istemiyorum" tercihi.
// ==========================================

type Feel = {
  /** Telefon: titreşim/duraklama dizisi (ms). */
  readonly phone: readonly number[];
  /** Kol: kalın motor, ince motor (0..1), süre (ms). */
  readonly pad: readonly [number, number, number];
  /** Süren kalıbı ancak eşit ya da daha önemlisi keser (öldürme, boss kükremesini susturmasın). */
  readonly rank: number;
};

const FEELS = {
  /** Hafif dokunuş — ganimet, etkileşim. */
  light: { phone: [8], pad: [0, 0.25, 50], rank: 0 },
  /** Temel vuruş isabeti: yalnız kolda (telefonda düğmenin kendi titreşimi var). */
  hit: { phone: [], pad: [0.05, 0.3, 45], rank: 0 },
  /** Yaratık öldürme — kısa ve tatmin edici. */
  kill: { phone: [14], pad: [0.25, 0.4, 80], rank: 1 },
  /** Bitiriş ya da kritik isabet — ağır ve tok. */
  finisher: { phone: [20], pad: [0.5, 0.5, 100], rank: 2 },
  /** Oyuncu hasar aldı. */
  hurt: { phone: [30], pad: [0.55, 0.2, 140], rank: 3 },
  /** Kusursuz Kaçış — ince, tek parıltı. */
  perfect: { phone: [10, 24, 10], pad: [0.1, 0.8, 90], rank: 3 },
  /** Savuşturma — kalkana çarpan darbe. */
  parry: { phone: [26, 18, 12], pad: [0.7, 0.8, 130], rank: 3 },
  /** Boss'un vuruşu yere indi. */
  slam: { phone: [36], pad: [0.8, 0.2, 180], rank: 3 },
  /** Can azaldı. Çift darbe. */
  critical: { phone: [22, 40, 22], pad: [0.7, 0.5, 220], rank: 4 },
  /** Seviye atlama — yükselen üçlü. */
  levelUp: { phone: [10, 30, 14, 30, 20], pad: [0.2, 0.6, 240], rank: 4 },
  /** Boss girişi — ağır ve yavaş. */
  boss: { phone: [60, 50, 60], pad: [0.9, 0.3, 420], rank: 5 },
  /** Ölüm. */
  death: { phone: [90], pad: [1, 0.4, 380], rank: 6 },
} as const satisfies Record<string, Feel>;

export type HapticPattern = keyof typeof FEELS;

let enabled = true;
let busyUntil = 0;
let busyRank = 0;
/** [pad] Titreyecek kolun sırası; yalnız son girdi koldan geldiyse (`InputManager`). */
let padIndex: number | null = null;

/** Titreşimi aç/kapat (ekran sarsıntısı ayarı). */
export function setHapticsEnabled(value: boolean): void { enabled = value; }

/** Oyuncu şu an bu kolla oynuyor; null: klavye, fare ya da dokunmatik. */
export function setHapticPad(index: number | null): void { padIndex = index; }

function vibrate(pattern: number | number[]): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(pattern);
  } catch {
    // Bazı tarayıcılar kullanıcı etkileşimi olmadan çağrılınca atar; yut.
  }
}

/** Dokunmatik düğmeye basıldı: verilen süre kadar kısa titreşim. */
export function hapticTap(ms: number): void {
  if (enabled && performance.now() >= busyUntil) vibrate(ms);
}

/** Bir kalıbı çal. Desteklenmiyorsa ya da kapalıysa sessizce hiçbir şey yapmaz. */
export function haptic(pattern: HapticPattern): void {
  if (!enabled) return;
  const f: Feel = FEELS[pattern];
  const now = performance.now();
  if (now < busyUntil && f.rank < busyRank) return;
  let ms = 0;
  if (padIndex !== null) {
    ms = f.pad[2];
    try {
      const motor = navigator.getGamepads()[padIndex]?.vibrationActuator;
      motor?.playEffect('dual-rumble', { duration: ms, strongMagnitude: f.pad[0], weakMagnitude: f.pad[1] })?.catch(() => undefined);
    } catch {
      // Titreşimsiz kol ya da eski tarayıcı.
    }
  } else if (f.phone.length > 0) {
    for (const p of f.phone) ms += p;
    vibrate([...f.phone]);
  }
  if (ms > 0) { busyUntil = now + ms; busyRank = f.rank; }
}
