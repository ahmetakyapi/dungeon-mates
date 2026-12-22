// ==========================================
// Dungeon Mates — Kodeks (yerel kayıt)
//
// Görülen canavarlar, bulunan tılsımlar, silahlar ve Kayıp Sayfalar bu cihazda
// durur. Kurallar shared/codex.ts'te (saf); burası yalnız okur, yazar ve
// bileşenlere haber verir. İlerleme yalnız sunucunun sefer sayaçlarından
// (`RunSummary.party.floors` ya da yarıda kalan seferin son `RunProgress`'i).
// Kendi anahtarı var; başka hiçbir kayda dokunmaz, hiçbir şey silmez.
// ==========================================

import { useSyncExternalStore } from 'react';
import type { RunProgress, RunSummary } from '../../shared/types';
import { applyRunToCodex, normalizeCodex, type CodexReveal, type CodexState } from '../../shared/types';

const STORAGE_KEY = 'dungeon-mates-codex-v1';

let cache: CodexState | null = null;
type RunReveal = { runId: string; reveal: CodexReveal };
let lastReveal: RunReveal | null = null;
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

export function loadCodex(): CodexState {
  if (cache) return cache;
  if (typeof window === 'undefined') return normalizeCodex(null);
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    cache = normalizeCodex(raw ? JSON.parse(raw) : null);
  } catch {
    cache = normalizeCodex(null);
  }
  return cache;
}

function persist(state: CodexState): void {
  cache = state;
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Gizli sekme / kota: Kodeks bir güzellik, şart değil.
  }
}

/** Bu seferde (runId) Kodeks'e giren her şey: ara sayaçlardan ve bitişten birikir. */
const runReveals = new Map<string, CodexReveal>();

function mergeReveal(runId: string, add: CodexReveal): CodexReveal {
  const cur = runReveals.get(runId) ?? { monsters: [], bosses: [], relics: [], weapons: [], pages: [], memories: [] };
  const next: CodexReveal = {
    monsters: cur.monsters.concat(add.monsters.filter((x) => !cur.monsters.includes(x))),
    bosses: cur.bosses.concat(add.bosses.filter((x) => !cur.bosses.includes(x))),
    relics: cur.relics.concat(add.relics.filter((x) => !cur.relics.includes(x))),
    weapons: cur.weapons.concat(add.weapons.filter((x) => !cur.weapons.includes(x))),
    pages: cur.pages.concat(add.pages.filter((x) => !cur.pages.includes(x))),
    memories: cur.memories.concat(add.memories.filter((x) => !cur.memories.includes(x))),
  };
  runReveals.set(runId, next);
  return next;
}

/** Süren seferin ara sayaçları: kümeler birleşir (tekrar edilebilir), sayılar beklenir. */
export function noteCodexProgress(progress: RunProgress): void {
  let result;
  try {
    result = applyRunToCodex(loadCodex(), progress, false);
  } catch {
    return;
  }
  if (!result.applied) return;
  persist(result.state);
  mergeReveal(progress.runId, result.reveal);
  notify();
}

/** Biten seferi Kodeks'e işle; aynı sefer ikinci kez gelirse bir şey olmaz. */
export function applyCodexRun(run: Pick<RunSummary, 'runId' | 'party'>): CodexReveal | null {
  let result;
  try {
    result = applyRunToCodex(loadCodex(), run, true);
  } catch {
    return null;
  }
  if (!result.applied) return null;
  persist(result.state);
  const reveal = mergeReveal(run.runId, result.reveal);
  lastReveal = { runId: run.runId, reveal };
  notify();
  return reveal;
}

/** Kaydı yeniden oku (başka sekme yazmış olabilir). */
export function refreshCodex(): void {
  cache = null;
  loadCodex();
  notify();
}

type Snapshot = { state: CodexState; reveal: RunReveal | null; version: number };
let snapshot: Snapshot | null = null;

function getSnapshot(): Snapshot | null {
  if (!snapshot || snapshot.version !== version || snapshot.state !== cache) {
    snapshot = { state: loadCodex(), reveal: lastReveal, version };
  }
  return snapshot;
}

const getServerSnapshot = (): Snapshot | null => null;

/** Kodeks durumu; sunucuda ve ilk boyamada null. */
export function useCodex(): CodexState | null {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)?.state ?? null;
}

/** Bu oturumda işlenen son seferin Kodeks'e kattıkları. */
export function useCodexReveal(): RunReveal | null {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)?.reveal ?? null;
}
