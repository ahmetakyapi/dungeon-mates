// ==========================================
// Dungeon Mates — Bağlamsal ipuçları (yerel kayıt)
//
// İlk seferlerde, bir şey ilk kez göründüğünde tek satırlık bir ipucu: çatlak
// duvar, kayıp sayfa, perde odası, yol seçimi, yol rüzgârı… Her ipucu bu
// cihazda bir kez gösterilir; modal yok, oyunu durdurmaz. Anahtar sürümlü,
// her erişim try/catch içinde (gizli sekme oyunu durdurmaz).
// ==========================================

const KEY = 'dungeon-mates-hints-v1';

let seen: Set<string> | null = null;

function load(): Set<string> {
  if (seen) return seen;
  seen = new Set();
  if (typeof window === 'undefined') return seen;
  try {
    const raw = window.localStorage.getItem(KEY);
    const list: unknown = raw ? JSON.parse(raw) : [];
    if (Array.isArray(list)) for (const id of list) if (typeof id === 'string') seen.add(id);
  } catch {
    // bozuk kayıt: ipuçları baştan
  }
  return seen;
}

export function hintSeen(id: string): boolean {
  return load().has(id);
}

export function markHint(id: string): void {
  const s = load();
  if (s.has(id)) return;
  s.add(id);
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(Array.from(s)));
  } catch {
    // kota / gizli sekme
  }
}

// Başlangıç Lütfu tercihi (rütbe ödülü açıksa varsayılan açık).
const BOON_KEY = 'dungeon-mates-start-boon-v1';

export function startBoonPref(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return window.localStorage.getItem(BOON_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function setStartBoonPref(on: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(BOON_KEY, on ? 'on' : 'off');
  } catch {
    // kota / gizli sekme
  }
}
