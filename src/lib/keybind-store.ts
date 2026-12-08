// ==========================================
// Dungeon Mates — Tuş atamaları (yerel kayıt)
//
// Oyuncunun duraklatma menüsünde seçtiği klavye düzeni ("WASD" / "Yön Tuşları")
// ve onun üstüne tek tek değiştirdiği tuşlar tarayıcıda tutulur. Eylemler,
// düzenler ve varsayılanlar `src/game/input/keybindings.ts`'te (tek kaynak);
// burada yalnız kayıt ve dinleyiciler. InputManager ve bileşenler
// `subscribeBindings` ile canlı güncellenir. `window` yoksa (node, sunucu
// derlemesi) kayıt yazılmaz/okunmaz, varsayılanlarla çalışır.
// ==========================================

import {
  DEFAULT_BINDINGS, KEY_LAYOUTS, assignBinding, keyLabel, matchesBinding, movementLabel, sameBindings, sanitizeBindings,
  type AssignResult, type BindAction, type Bindings, type KeyLayout,
} from '../game/input/keybindings';

const STORAGE_KEY = 'dungeon-mates-keybinds-v1';
const SUGGEST_KEY = 'dungeon-mates-layout-suggested-v1';

type Saved = { layout: KeyLayout; chosen: boolean; bindings: Bindings };

let layout: KeyLayout = 'wasd';
/** Oyuncu bir düzeni kendisi seçti mi (öneri bir daha çıkmaz). */
let chosen = false;
let current: Bindings = DEFAULT_BINDINGS;
let loaded = false;
const listeners = new Set<() => void>();

/**
 * Tuval yazıları için hazır kapak adları (rehber ipuçları): yalnız atama
 * değişince yazılır, kare döngüsü yalnız okur (bellek ayırmaz).
 */
const caps = { move: 'WASD', attack: 'Boşluk', dodge: 'Q', interact: 'R' };

function refreshCaps(): void {
  caps.move = movementLabel(current);
  caps.attack = keyLabel(current.attack);
  caps.dodge = keyLabel(current.dodge);
  caps.interact = keyLabel(current.interact);
}

/** Geçerli tuşların kapak adları; nesne hep aynı, alanları değişir. */
export function liveKeyCaps(): Readonly<typeof caps> {
  ensureLoaded();
  return caps;
}

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

function ensureLoaded(): void {
  if (loaded) return;
  loaded = true;
  const ls = storage();
  if (!ls) return;
  try {
    const raw = ls.getItem(STORAGE_KEY);
    if (!raw) return;
    const saved = JSON.parse(raw) as Partial<Saved> | null;
    if (!saved || typeof saved !== 'object') return;
    layout = saved.layout === 'arrows' ? 'arrows' : 'wasd';
    chosen = saved.chosen === true;
    current = sanitizeBindings(saved.bindings, layout);
    if (sameBindings(current, KEY_LAYOUTS[layout])) current = KEY_LAYOUTS[layout];
  } catch {
    layout = 'wasd';
    current = DEFAULT_BINDINGS;
  }
  refreshCaps();
}

function persist(): void {
  const ls = storage();
  if (!ls) return;
  try {
    const saved: Saved = { layout, chosen, bindings: current };
    ls.setItem(STORAGE_KEY, JSON.stringify(saved));
  } catch { /* gizli pencere */ }
}

function commit(next: Bindings): void {
  current = next;
  refreshCaps();
  persist();
  for (const l of listeners) l();
}

/** Geçerli atamalar. Değişince yeni nesne döner (useSyncExternalStore uyumlu). */
export function getBindings(): Bindings {
  ensureLoaded();
  return current;
}

/** Sunucu çiziminde ve ilk hidrasyonda kullanılan atamalar. */
export function getDefaultBindings(): Bindings {
  return DEFAULT_BINDINGS;
}

export function getLayout(): KeyLayout {
  ensureLoaded();
  return layout;
}

/** Oyuncu düzeni kendisi seçti mi? */
export function layoutChosen(): boolean {
  ensureLoaded();
  return chosen;
}

export function subscribeBindings(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** `code` şu an bu eylemin tuşu mu? Klavye dinleyicilerinde kullanılır. */
export function isBound(action: BindAction, code: string): boolean {
  return matchesBinding(getBindings(), action, code);
}

/** Tuşu eyleme atar; başka eylemdeyse yer değiştirir. */
export function assignKey(action: BindAction, code: string): AssignResult {
  const res = assignBinding(getBindings(), action, code, getLayout());
  if (res.ok && res.bindings !== current) commit(res.bindings);
  return res;
}

/** Hazır düzeni seçer: tek tek değişiklikler silinir. */
export function setLayout(next: KeyLayout): void {
  ensureLoaded();
  layout = next;
  chosen = true;
  commit(KEY_LAYOUTS[next]);
}

/** Seçili düzenin varsayılanlarına döner. */
export function resetBindings(): void {
  ensureLoaded();
  commit(KEY_LAYOUTS[layout]);
}

/** Atamalar seçili düzenden farklı mı ("Özel")? */
export function isCustomized(): boolean {
  return !sameBindings(getBindings(), KEY_LAYOUTS[getLayout()]);
}

/** "Yön tuşlarıyla mı oynuyorsun?" önerisi bu cihazda gösterildi mi? */
export function layoutSuggested(): boolean {
  const ls = storage();
  if (!ls) return true;
  try { return ls.getItem(SUGGEST_KEY) === '1'; } catch { return true; }
}

export function markLayoutSuggested(): void {
  const ls = storage();
  if (!ls) return;
  try { ls.setItem(SUGGEST_KEY, '1'); } catch { /* gizli pencere */ }
}

const AUTO_RUN_KEY = 'dm-auto-run-v1';
let autoRun: boolean | null = null;
/** [auto-run] Yön tuşu basılı kalınca kendiliğinden koşu (varsayılan açık). */
export function getAutoRun(): boolean {
  if (autoRun === null) {
    const ls = storage();
    let v: string | null = null;
    if (ls) { try { v = ls.getItem(AUTO_RUN_KEY); } catch { v = null; } }
    autoRun = v !== '0';
  }
  return autoRun;
}
export function setAutoRun(on: boolean): void {
  autoRun = on;
  const ls = storage();
  if (ls) { try { ls.setItem(AUTO_RUN_KEY, on ? '1' : '0'); } catch { /* gizli pencere */ } }
}

/** Yalnız denetimler için: modül durumunu baştan kurar. */
export function __resetKeybindStoreForTests(): void {
  layout = 'wasd';
  chosen = false;
  current = DEFAULT_BINDINGS;
  loaded = true;
  refreshCaps();
}
