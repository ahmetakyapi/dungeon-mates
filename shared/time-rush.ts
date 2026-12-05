// ==========================================
// Dungeon Mates — Hız Koşusu
//
// Beş kısa kat, tek bir geri sayan saat. Saat sıfıra inerse sefer biter. Oda
// temizlemek süre kazandırır; odayı hızlı (`TIMERUSH_FAST_CLEAR_SEC` altında)
// ya da kimse hasar almadan bitirmek ek süre verir. Her katın bitişi bir ara
// zamandır (split); istemci kişisel rekorla karşılaştırır ve yerelde saklar.
// Dükkân ve kat geçişinde saat durur (oyun döngüsü o sırada işlemez).
//
// Kurallar `server/ModeDirector.ts`te; sayılar burada.
// ==========================================

import type { MonsterType } from './monsters';

export const TIMERUSH_FLOORS = 5;
/** Başlangıç süresi (saniye). */
export const TIMERUSH_START_SEC = 150;
/** Saatin taşabileceği en yüksek değer (saniye). */
export const TIMERUSH_MAX_SEC = 300;
/** Temizlenen her oda. */
export const TIMERUSH_ROOM_BONUS_SEC = 8;
/** Oda kapısı kapandıktan sonra bu sürenin altında temizlenirse ek bonus. */
export const TIMERUSH_FAST_CLEAR_SEC = 20;
export const TIMERUSH_FAST_BONUS_SEC = 5;
/** Oda kimse hasar almadan temizlenirse ek bonus. */
export const TIMERUSH_NOHIT_BONUS_SEC = 4;
/** Biten her kat. */
export const TIMERUSH_FLOOR_BONUS_SEC = 20;
/** Son katın boss'u (Karanmir değil: kısa koşunun finali Selvira). */
export const TIMERUSH_FINAL_BOSS: MonsterType = 'boss_spider_queen';

export type TimeRushBonusReason = 'room' | 'fast' | 'nohit' | 'floor' | 'event';

export const TIMERUSH_BONUS_LABEL: Record<TimeRushBonusReason, string> = {
  room: 'Oda Temizlendi',
  fast: 'Hızlı Temizlik',
  nohit: 'Hasarsız Oda',
  floor: 'Kat Bitti',
  event: 'Olay Ödülü',
};

/** "1:07.4" — saat ve ara zaman biçimi. */
export function formatRushTime(ms: number, tenths = true): string {
  const safe = Math.max(0, Math.round(ms));
  const totalSec = Math.floor(safe / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  const base = `${m}:${String(s).padStart(2, '0')}`;
  return tenths ? `${base}.${Math.floor((safe % 1000) / 100)}` : base;
}

/** "+3.2" / "-1.0" — rekora göre fark (ms). */
export function formatRushDelta(ms: number): string {
  const sign = ms > 0 ? '+' : ms < 0 ? '-' : '±';
  const abs = Math.abs(ms) / 1000;
  return `${sign}${abs.toFixed(1)}`;
}
