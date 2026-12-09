// ==========================================
// Dungeon Mates — Düello (1v1 / 2v2 arena)
//
// [duel] 10 Ara 2026, sahibi: "bir de 1v1 ve 2v2 modu da ekleyelim arena düello tarzında olsun",
// "düello modu falan da çok keyifli olmalı beraber oynayarak eğlenebilmeliyiz".
//
// Kapalı arenada takımlar raunt raunt dövüşür: geri sayım → dövüş → raunt sonu. Üç raunt alan
// kazanır. Raunt ilerledikçe güvenli halka daralır (dışarısı yakar), ortaya güç küreleri düşer,
// her raunt sonunda herkese bir tılsım teklifi gelir. Boş koltuğu bot doldurur.
//
// Hasar yolu: her kahramanın görünmeyen bir "vekili" (server/DuelDirector.ts) canavar gibi
// vurulur; sefer dövüşünün bütün kuralları (kritik, durum komboları, tılsım, silah etkisi)
// aynen işler, vekile düşen hasar PvP çarpanıyla kahramana geçer. Sayıların hepsi burada.
// ==========================================

import { TICK_RATE } from './constants';
import type { PowerUpId } from './powerups';
import type { PlayerClass } from './classes';

export type DuelTeam = 0 | 1;
export type DuelPhase = 'countdown' | 'fight' | 'round_end' | 'over';

export const DUEL_TEAM_INFO: Record<DuelTeam, { name: string; color: string }> = {
  0: { name: 'Mavi Takım', color: '#38bdf8' },
  1: { name: 'Kızıl Takım', color: '#f87171' },
};

export const DUEL_TUNING = {
  /** Maçı kazanmak için gereken raunt. */
  roundsToWin: 3,
  /** Maç başı seviye (ulti açık) ve seviye kartları için ilk geri sayım. */
  startLevel: 6,
  firstCountdownTicks: TICK_RATE * 7,
  countdownTicks: TICK_RATE * 4,
  roundEndTicks: Math.round(TICK_RATE * 3.5),
  /** Son raunttan sonra sonuç ekranına geçmeden önce. */
  overTicks: TICK_RATE * 3,
  /**
   * Vekile düşen (canavar savunması olmadan) hasarın kahramana geçen oranı. Kahraman canı
   * canavarlarınkinin onda biri kadar: çarpan olmadan bir raunt 3-5 sn sürüyordu.
   * Hedef raunt 20-40 sn (`check:duel` sınıf eşleşmeleri ölçer).
   */
  damageMult: 0.18,
  /**
   * Bütün şifa (yetenek, can yenilenmesi, aura, tılsım, can çalma) bu oranla işler: vuruşlar
   * `damageMult` ile küçülürken şifa küçülmezse şifacı ölümsüz kalıyordu (her raunt süre doldu).
   */
  healMult: 0.2,
  /**
   * Sınıfa göre alınan PvP vuruş çarpanı (`damageMult`'un üstüne). Sefer sınıfları canavara
   * göre dengeli; birbirine karşı değil: 6. seviyede Savaşçının canı ötekilerin iki katı,
   * menzilli (Okçu, Büyücü) yakın dövüşçüyü (Haydut) ve alan/destek kitlerini (Simyacı, Şifacı)
   * yaklaştırmadan eritiyordu. Sayılar bot-bot eşleşmelerinden (her sınıf çifti, iki yönde)
   * raunt kazanma payı ~%50 olacak biçimde ölçüldü (`check:duel`); insan oyunuyla yeniden bakılmalı.
   */
  classTaken: { warrior: 1.71, rogue: 0.38, archer: 3.1, mage: 2.98, alchemist: 0.47, healer: 0.41 } as Record<PlayerClass, number>,
  /** Vekil canı (hiç ölmez; her tick doldurulur). */
  proxyHp: 1_000_000,
  /** Güvenli halka: dövüş başladıktan bu kadar sonra daralmaya başlar, bu sürede en dara iner. */
  ringDelayTicks: TICK_RATE * 18,
  ringShrinkTicks: TICK_RATE * 16,
  /** Halkanın başlangıç ve en dar yarıçapı (karo). */
  ringStartR: 17,
  ringMinR: 3.2,
  /** Halka dışında saniyede azami canın bu oranı; en dara indikten sonra her saniye artar. */
  ringDamagePct: 0.07,
  ringDamageGrowth: 0.02,
  /** Güç küreleri: ilki dövüşün bu anında, sonra aralıklarla; aynı anda en çok. */
  orbFirstTicks: TICK_RATE * 5,
  orbEveryTicks: TICK_RATE * 9,
  orbMax: 2,
  orbKinds: ['fury', 'gale', 'aegis', 'crit_storm'] as readonly PowerUpId[],
  /** Raunt başında kısa dokunulmazlık (doğuş koruması). */
  spawnImmunityTicks: TICK_RATE,
  /** Yere seriliş anı: istemci gösterisi için bu kadar tick tutulur. */
  killShowTicks: TICK_RATE * 2,
  /** Arena boyutu (karo) ve takımların doğuş uzaklığı (merkezden). */
  arenaW: 40,
  arenaH: 28,
  spawnOffset: 9,
  /** Raunt hiç bitmezse (iki taraf da kaçarsa) bu sürede en canlı takım alır. */
  roundMaxTicks: TICK_RATE * 75,
} as const;

/** Bir yere seriliş: gösteri ve skor akışı için. */
export type DuelKill = { killerId: string; victimId: string; tick: number; x: number; y: number };

export type DuelPlayerStats = { kills: number; deaths: number; damage: number };

export type DuelState = {
  /** Takım başına oyuncu (1 ya da 2). */
  format: 1 | 2;
  round: number;
  phase: DuelPhase;
  /** Geri sayımın / raunt sonunun bittiği tick (dövüşte 0). */
  phaseEndTick: number;
  /** Dövüşün başladığı tick. */
  fightTick: number;
  scores: [number, number];
  teams: Record<string, DuelTeam>;
  /** Güvenli halka (merkez ve şimdiki yarıçap, karo). */
  ring: { x: number; y: number; r: number };
  /** Raunt sonunda kazanan (-1 berabere, null sürüyor). */
  roundWinner: DuelTeam | -1 | null;
  /** Maçın kazananı (bitince). */
  winner: DuelTeam | null;
  /** Son yere serilişler (en çok 4, en yenisi sonda). */
  kills: DuelKill[];
  stats: Record<string, DuelPlayerStats>;
};

/** Halkanın o anki yarıçapı: dövüşün başından geçen tick'e göre. */
export function duelRingRadius(sinceFight: number): number {
  const t = (sinceFight - DUEL_TUNING.ringDelayTicks) / DUEL_TUNING.ringShrinkTicks;
  if (t <= 0) return DUEL_TUNING.ringStartR;
  const k = Math.min(1, t);
  return DUEL_TUNING.ringStartR + (DUEL_TUNING.ringMinR - DUEL_TUNING.ringStartR) * (k * (2 - k));
}

/** Halka dışında saniyede azami canın oranı. */
export function duelRingDamagePct(sinceFight: number): number {
  const over = sinceFight - DUEL_TUNING.ringDelayTicks - DUEL_TUNING.ringShrinkTicks;
  return DUEL_TUNING.ringDamagePct + (over > 0 ? Math.floor(over / TICK_RATE) * DUEL_TUNING.ringDamageGrowth : 0);
}

export function isDuelTeam(v: unknown): v is DuelTeam {
  return v === 0 || v === 1;
}
