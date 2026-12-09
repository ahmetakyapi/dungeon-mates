// ==========================================
// Dungeon Mates — Mücadele Durumu (yerel kayıt)
//
// Hesap yok: günlük/haftalık ilerleme, rütbe XP'si, seri, başarımlar ve seçili
// unvan bu cihazda durur. Kurallar shared/challenges.ts ve shared/progression.ts
// içindeki saf fonksiyonlardır; burası yalnız okur, yazar ve bileşenlere haber
// verir. Kadim altın meta ilerlemenin kendi kaydında kalır (meta-progression.ts) —
// oradaki anahtar ve veriler değişmez, yalnız üstüne eklenir.
//
// Her localStorage erişimi try/catch içindedir: gizli sekme, dolu kota ya da
// bozuk veri oyunu durdurmaz. Anahtarlar sürümlüdür.
// ==========================================

import { useSyncExternalStore } from 'react';
import type { RunProgress, RunSummary } from '../../shared/types';
import { isArenaMode } from '../../shared/types';
import {
  applyRun, createInitialState, normalizeChallengeState, rollPeriods, selectTitle, swapChallenge,
  type ApplyRunResult, type ChallengeScope, type ChallengeState, type TitleId,
} from '../../shared/types';
import { grantShards, loadMeta, saveMeta } from './meta-progression';

const STORAGE_KEY = 'dungeon-mates-challenges-v1';
/** Yarıda kalan seferin son sayaçları: sekme kapanırsa ilerleme yanmasın diye. */
const PENDING_KEY = 'dungeon-mates-challenge-pending-v1';
/** Yarıda kalan sefer bu kadar sessiz kaldıysa bitmiş sayılır (yeniden bağlanma payı). */
const PENDING_SETTLE_MS = 10 * 60_000;

type PendingRun = { at: number; playerId: string; progress: RunProgress };

export type LastRun = { runId: string; result: ApplyRunResult };

let cache: ChallengeState | null = null;
let lastRun: LastRun | null = null;
/** Değişiklik sayacı: `useSyncExternalStore` anlık görüntüsü bununla yenilenir. */
let version = 0;
const listeners = new Set<() => void>();

function notify(): void {
  version += 1;
  for (const cb of listeners) cb();
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  return () => { listeners.delete(cb); };
}

function readJson(key: string): unknown {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  if (typeof window === 'undefined') return;
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Gizli sekme / kota: mücadeleler bir güzellik, şart değil.
  }
}

function addShards(amount: number): void {
  if (amount <= 0) return;
  saveMeta(grantShards(loadMeta(), amount));
}

function persist(state: ChallengeState): void {
  cache = state;
  writeJson(STORAGE_KEY, state);
}

/**
 * Durumu yükle. İlk kez açılıyorsa mevcut meta kayıttan (rekorlar, son seferler)
 * başlangıç durumu kurulur ve hak edilmiş başarımların kadim altını eklenir; oyuncunun
 * eski kadim altını ve kayıtları olduğu gibi kalır.
 */
export function loadChallenges(now: Date = new Date()): ChallengeState {
  if (cache) {
    const rolled = rollPeriods(cache, now);
    if (rolled !== cache) persist(rolled);
    return rolled;
  }
  if (typeof window === 'undefined') return normalizeChallengeState(null, now);
  const raw = readJson(STORAGE_KEY);
  if (raw === null) {
    const initial = createInitialState(loadMeta(), now);
    addShards(initial.shards);
    persist(initial.state);
  } else {
    persist(normalizeChallengeState(raw, now));
  }
  settlePending(now, false);
  return cache ?? normalizeChallengeState(null, now);
}

function readPending(): PendingRun | null {
  const raw = readJson(PENDING_KEY);
  if (typeof raw !== 'object' || raw === null) return null;
  const p = raw as Partial<PendingRun>;
  if (typeof p.at !== 'number' || typeof p.playerId !== 'string' || !p.progress || typeof p.progress.runId !== 'string') return null;
  if (!Array.isArray(p.progress.players) || !p.progress.party) return null;
  return { at: p.at, playerId: p.playerId, progress: p.progress };
}

/**
 * Yarıda bırakılmış bir seferin son bilinen sayaçlarını yenilgi olarak işle.
 * `force`: yeni bir sefer başladı, eskisi artık dönemez.
 */
function settlePending(now: Date, force: boolean): void {
  const pending = readPending();
  if (!pending) return;
  if (!force && now.getTime() - pending.at < PENDING_SETTLE_MS) return;
  writeJson(PENDING_KEY, null);
  commitRun({ ...pending.progress, outcome: 'defeat', awards: [] }, pending.playerId, now);
}

function commitRun(summary: RunSummary, playerId: string, now: Date): ApplyRunResult | null {
  if (isArenaMode(summary.mode)) return null; // [training] [duel] mücadele ilerlemesi yok
  const state = cache ?? loadChallenges(now);
  let result: ApplyRunResult;
  try {
    result = applyRun(state, summary, playerId, now);
  } catch {
    // Eski bir sunucudan gelen eksik özet: ilerleme yok, oyun sürer.
    return null;
  }
  if (!result.applied) return null;
  persist(result.state);
  addShards(result.shards);
  return result;
}

/** Süren seferin sayaçlarını not et (sekme kapanırsa kaybolmasın). */
export function notePendingRun(progress: RunProgress, playerId: string): void {
  const pending = readPending();
  if (pending && pending.progress.runId !== progress.runId) settlePending(new Date(), true);
  writeJson(PENDING_KEY, { at: Date.now(), playerId, progress } satisfies PendingRun);
}

/**
 * Biten seferin özetini işle: ilerleme, ödüller, seri, başarımlar. Aynı özet
 * ikinci kez gelirse (yeniden çizim, yeniden bağlanma) hiçbir şey olmaz.
 */
export function applyRunSummary(summary: RunSummary, playerId: string): ApplyRunResult | null {
  const now = new Date();
  loadChallenges(now);
  const pending = readPending();
  if (pending && pending.progress.runId !== summary.runId) settlePending(now, true);
  else writeJson(PENDING_KEY, null);
  const result = commitRun(summary, playerId, now);
  if (result) {
    lastRun = { runId: summary.runId, result };
    notify();
  }
  return result;
}

export function chooseTitle(title: TitleId | null): void {
  const next = selectTitle(loadChallenges(), title);
  persist(next);
  notify();
}

export function swapActiveChallenge(scope: ChallengeScope, slot: number): void {
  persist(swapChallenge(loadChallenges(), scope, slot));
  notify();
}

/** Kaydı yeniden oku (başka sekme yazmış olabilir) ve dönemleri güncelle. */
export function refreshChallenges(): void {
  cache = null;
  loadChallenges();
  notify();
}

type Snapshot = { state: ChallengeState; lastRun: LastRun | null; version: number };
let snapshot: Snapshot | null = null;

function getSnapshot(): Snapshot | null {
  if (!snapshot || snapshot.version !== version || snapshot.state !== cache) {
    snapshot = { state: loadChallenges(), lastRun, version };
  }
  return snapshot;
}

const getServerSnapshot = (): Snapshot | null => null;

/** Mücadele durumu; sunucuda ve ilk boyamada null (localStorage istemciye ait). */
export function useChallenges(): ChallengeState | null {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)?.state ?? null;
}

/** Bu oturumda işlenen son seferin sonucu (oyun sonu bloğu ve bildirimler için). */
export function useLastRun(): LastRun | null {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)?.lastRun ?? null;
}
