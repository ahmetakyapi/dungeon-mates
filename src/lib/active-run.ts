// ==========================================
// [rejoin] Yarım kalan sefer (10 Ara 2026, sahibi: "oyuna tekrar bağlanma seçeneği de ekleyelim")
//
// Sürmekte olan seferin odası, oyuncu adı ve son kat başı kaydı cihazda durur: sayfa yenilenince,
// sekme kapanıp açılınca ya da bağlantı uzun süre gidince oyuncu "Seferine Dön" ile geri girer.
// Sunucu kopan kahramanı RECONNECT_WINDOW_MS bekler; kat başı kaydı (imzalı, sunucu doğrular)
// varsa oda gitmiş olsa da sefer o katın başından kurulur (CHECKPOINT_MAX_AGE_MS'e kadar).
// ==========================================

import { CHECKPOINT_MAX_AGE_MS } from '@shared/checkpoint';
import { RECONNECT_WINDOW_MS } from '@shared/constants';
import { CLASS_STATS } from '@shared/classes';
import { GAME_MODES } from '@shared/modes';
import type { GameModeId, PlayerClass } from '@shared/types';

const KEY = 'dungeon-mates-active-run-v1';
/** Bu sekmenin oynadığı oda: yenilemede seçim sormadan döner. */
const TAB_KEY = 'dungeon-mates-run-tab';

export interface ActiveRun {
  room: string;
  name: string;
  solo: boolean;
  /** Son görülen kat (kart için). */
  floor: number;
  cls?: PlayerClass;
  mode?: GameModeId;
  /** Oyuncunun seferde son görüldüğü an (ms). */
  at: number;
  cp?: { blob: string; sig: string; at: number };
}

/** Sefer dönülebilir mi: sunucunun bekleme penceresi ya da kayıt ömrü içinde. */
export function isRunFresh(run: ActiveRun, now: number): boolean {
  if (now - run.at < RECONNECT_WINDOW_MS - 5_000) return true;
  return !!run.cp && now - run.cp.at < CHECKPOINT_MAX_AGE_MS - 60_000;
}

export function loadActiveRun(): ActiveRun | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const run = JSON.parse(raw) as ActiveRun;
    if (!run || typeof run.room !== 'string' || typeof run.name !== 'string' || typeof run.at !== 'number') return null;
    if (!isRunFresh(run, Date.now())) {
      localStorage.removeItem(KEY);
      return null;
    }
    return run;
  } catch {
    return null;
  }
}

/** Kaydı günceller; oda değişirse eskisinin üstüne yazar. */
export function saveActiveRun(patch: Partial<ActiveRun> & { room: string }): void {
  try {
    const raw = localStorage.getItem(KEY);
    const prev = raw ? (JSON.parse(raw) as ActiveRun) : null;
    const base: ActiveRun = prev && prev.room === patch.room
      ? prev
      : { room: patch.room, name: '', solo: false, floor: 1, at: Date.now() };
    const next: ActiveRun = { ...base, ...patch, at: Date.now() };
    localStorage.setItem(KEY, JSON.stringify(next));
    sessionStorage.setItem(TAB_KEY, patch.room);
  } catch { /* private mode */ }
}

/** Oyuncu seferde: son görülme anını tazeler (pencere buradan sayılır). */
export function touchActiveRun(room: string): void {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return;
    const run = JSON.parse(raw) as ActiveRun;
    if (run.room !== room) return;
    run.at = Date.now();
    localStorage.setItem(KEY, JSON.stringify(run));
  } catch { /* private mode */ }
}

export function clearActiveRun(): void {
  try {
    localStorage.removeItem(KEY);
    sessionStorage.removeItem(TAB_KEY);
  } catch { /* private mode */ }
}

/** Bu sekme bu seferi oynuyordu (yenileme): sormadan döner. */
export function isRunTab(run: ActiveRun): boolean {
  try { return sessionStorage.getItem(TAB_KEY) === run.room; } catch { return false; }
}

/** Kartın satırı: "Kat 3 · Savaşçı · Sefer · 2 dk önce". */
export function runLine(run: ActiveRun, now: number): string {
  const parts = [`Kat ${run.floor}`];
  const cls = run.cls ? CLASS_STATS[run.cls] : undefined;
  if (cls) parts.push(cls.label);
  const mode = run.mode ? GAME_MODES[run.mode] : undefined;
  if (mode) parts.push(mode.name);
  parts.push(agoText(now - run.at));
  return parts.join(' · ');
}

function agoText(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return 'az önce';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} dk önce`;
  return `${Math.round(m / 60)} sa önce`;
}
