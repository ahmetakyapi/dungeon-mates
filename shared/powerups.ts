// ==========================================
// Güç Küreleri — sefer içi, süreli takviyeler
// ==========================================
//
// Elitler, şampiyonlar ve bossların faz geçişleri yere bir küre bırakır. Küreye
// basan oyuncu takviyeyi tam süreyle alır; yakınındaki takım arkadaşları da
// (`POWER_TUNING.shareRadius`) aynı takviyeyi kısaltılmış süreyle kapar — küre
// bir "aura" anıdır, takım bir araya gelince ödüllenir.
//
// Sayıların hepsi burada. Sunucu `server/PowerUpDirector.ts`, istemci
// `renderer/PowerFx.ts` (küre, aura, iz) + `hud/PowerHud.tsx` (süre çipi).
// Görsel ve ses durum farkından türetilir; ayrı socket olayı yok.

import { TICK_RATE } from './constants';

export type PowerUpId = 'fury' | 'gale' | 'magnet' | 'aegis' | 'crit_storm' | 'time_slow';

export const POWER_UP_ORDER: readonly PowerUpId[] = ['fury', 'gale', 'magnet', 'aegis', 'crit_storm', 'time_slow'];

export type PowerUpDef = {
  name: string;
  /** Çipte ve küre etiketinde tek satırlık açıklama. */
  desc: string;
  /** Küre ve aura rengi (çizim; token değil, oyun içi efekt). */
  color: string;
  /** Çipteki kısa işaret. */
  glyph: string;
  durationTicks: number;
  /** Rastgele küre seçiminde ağırlık. */
  weight: number;
};

export const POWER_UPS: Record<PowerUpId, PowerUpDef> = {
  fury: {
    name: 'Öfke', desc: 'Saldırı hızı artar',
    color: '#ff6a3d', glyph: '⚔', durationTicks: 12 * TICK_RATE, weight: 3,
  },
  gale: {
    name: 'Rüzgâr', desc: 'Koşu hızı artar, arkanda iz kalır',
    color: '#7fe0ff', glyph: '≋', durationTicks: 12 * TICK_RATE, weight: 3,
  },
  magnet: {
    name: 'Mıknatıs', desc: 'Altın sana doğru akar',
    color: '#ffd45e', glyph: '◎', durationTicks: 20 * TICK_RATE, weight: 2,
  },
  aegis: {
    name: 'Kalkan Küresi', desc: 'Hasarı emen bir kalkan',
    color: '#9fb7ff', glyph: '◈', durationTicks: 10 * TICK_RATE, weight: 2,
  },
  crit_storm: {
    name: 'Kritik Fırtınası', desc: 'Kritik vuruş şansı artar',
    color: '#ff5fd2', glyph: '✦', durationTicks: 10 * TICK_RATE, weight: 2,
  },
  time_slow: {
    name: 'Zaman Yavaşlatma', desc: 'Çevrendeki canavarlar ağırlaşır',
    color: '#b59cff', glyph: '◷', durationTicks: 8 * TICK_RATE, weight: 2,
  },
};

export const POWER_TUNING = {
  /** Öfke: temel saldırı beklemesinin çarpanı. */
  furyCooldownMult: 0.65,
  /** Rüzgâr: koşu hızı çarpanı. */
  galeSpeedMult: 1.3,
  /** Mıknatıs: çekme yarıçapı (karo) ve hızı (karo/sn). */
  magnetRadius: 7,
  magnetPullSpeed: 9,
  /** Kalkan Küresi: azami canın bu oranı kadar kalkan. */
  aegisBarrierFraction: 0.35,
  /** Kritik Fırtınası: düz kritik şansı. */
  critStormChance: 0.35,
  /** Zaman Yavaşlatma: yarıçap ve canavar hız çarpanı. */
  timeSlowRadius: 5,
  timeSlowMult: 0.55,
  /** Küreyi alanın yakınındaki takım arkadaşları da alır, bu kadar süreyle. */
  shareRadius: 4,
  shareDurationMult: 0.6,
  /** Küre yere düştükten sonra bu kadar durur. */
  orbLifetimeTicks: 25 * TICK_RATE,
  /** Son saniyelerde yanıp söner. */
  orbBlinkTicks: 4 * TICK_RATE,
  orbPickupRadius: 0.9,
  /** Kaynağa göre düşme olasılığı. */
  dropChanceElite: 0.3,
  dropChanceChampion: 1,
  dropChanceNormal: 0.015,
  /** Bir katta yerde aynı anda en çok bu kadar küre. */
  maxOrbs: 6,
} as const;

/** Yerdeki küre. */
export type PowerOrbState = {
  id: string;
  kind: PowerUpId;
  x: number;
  y: number;
  ticksLeft: number;
};

/** Oyuncunun etkin takviyeleri: kalan tick. */
export type PlayerPowers = Partial<Record<PowerUpId, number>>;

export function isPowerUpId(v: unknown): v is PowerUpId {
  return typeof v === 'string' && v in POWER_UPS;
}

/** Ağırlıklı seçim; `roll` 0..1 (sunucu `Math.random`, denetim betiği sabit değer verir). */
export function pickPowerUp(roll: number): PowerUpId {
  let total = 0;
  for (const id of POWER_UP_ORDER) total += POWER_UPS[id].weight;
  let r = Math.max(0, Math.min(0.999999, roll)) * total;
  for (const id of POWER_UP_ORDER) {
    r -= POWER_UPS[id].weight;
    if (r < 0) return id;
  }
  return POWER_UP_ORDER[0];
}
