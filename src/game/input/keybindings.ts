// ==========================================
// Dungeon Mates — Tuş atamaları (tek kaynak)
//
// Oyuncunun değiştirebildiği eylemler ve varsayılan tuşları burada. InputManager,
// HUD tuş kapakları, duraklatma menüsü ve `src/lib/keybind-store.ts` (kayıt)
// buradan okur. Saf modül: React ve `window` yok, node'da da çalışır (check:keybind).
//
// İki hazır düzen var (`KEY_LAYOUTS`): "WASD" ve "Yön Tuşları" (sağ el oklarda,
// sol el alt sırada: Z saldırı, X yetenek, C ikinci yetenek, F ulti — WASD'deki
// gibi —, Boşluk takla, Shift koş, A etkileşim; W/S/D boş, kahramanı yürütmez).
// Oyuncunun tek tek değişiklikleri seçili düzenin üstüne yazılır.
//
// Sabit kalanlar (değiştirilemez): ok tuşları (her düzende yürür), Tab
// (karakter sayfası), Esc (menü), Enter (sohbet), 1-4 (kart şeridi), V (co-op oy),
// fare sol/sağ tık (saldırı / ikinci yetenek), gamepad.
// ==========================================

export type BindAction =
  | 'up' | 'down' | 'left' | 'right'
  | 'attack' | 'ability' | 'skill2' | 'ultimate' | 'dodge' | 'sprint' | 'interact'
  | 'map' | 'inventory' | 'cards' | 'ping' | 'lock' | 'revive';

export type Bindings = Readonly<Record<BindAction, string>>;

export type KeyLayout = 'wasd' | 'arrows';

/** "WASD" düzeni: oyunun varsayılan tuşları (`KeyboardEvent.code`). Shift solu/sağı aynı sayılır. */
export const DEFAULT_BINDINGS: Bindings = {
  up: 'KeyW',
  down: 'KeyS',
  left: 'KeyA',
  right: 'KeyD',
  attack: 'Space',
  ability: 'KeyE',
  skill2: 'KeyC',
  ultimate: 'KeyF',
  dodge: 'KeyQ',
  sprint: 'ShiftLeft',
  interact: 'KeyR',
  map: 'KeyM',
  inventory: 'KeyI',
  cards: 'KeyB',
  ping: 'KeyG',
  lock: 'KeyT',
  // [revive-key] 10 Ara 2026, sahibi: "ölene kaldırma mekaniği … h tuşu olsun".
  revive: 'KeyH',
};

/**
 * "Yön Tuşları" düzeni: yürüme oklarda, sol el alt sırada. V co-op oyuna ayrılı
 * olduğu için ulti WASD'deki gibi F'de kalır.
 */
export const ARROW_BINDINGS: Bindings = {
  up: 'ArrowUp',
  down: 'ArrowDown',
  left: 'ArrowLeft',
  right: 'ArrowRight',
  attack: 'KeyZ',
  ability: 'KeyX',
  skill2: 'KeyC',
  ultimate: 'KeyF',
  dodge: 'Space',
  sprint: 'ShiftLeft',
  interact: 'KeyA',
  map: 'KeyM',
  inventory: 'KeyI',
  cards: 'KeyB',
  ping: 'KeyG',
  lock: 'KeyT',
  // [revive-key] 10 Ara 2026, sahibi: "ölene kaldırma mekaniği … h tuşu olsun".
  revive: 'KeyH',
};

export const KEY_LAYOUTS: Readonly<Record<KeyLayout, Bindings>> = { wasd: DEFAULT_BINDINGS, arrows: ARROW_BINDINGS };
export const KEY_LAYOUT_IDS: readonly KeyLayout[] = ['wasd', 'arrows'];
export const KEY_LAYOUT_LABELS: Readonly<Record<KeyLayout, string>> = { wasd: 'WASD', arrows: 'Yön Tuşları' };

export const BIND_ACTIONS = Object.keys(DEFAULT_BINDINGS) as BindAction[];

const MOVE_ACTIONS: ReadonlySet<BindAction> = new Set<BindAction>(['up', 'down', 'left', 'right']);
export function isMoveAction(a: BindAction): boolean {
  return MOVE_ACTIONS.has(a);
}

/** Oyuncuya görünen eylem adı (menü satırı ve takas bildirimi). */
export const BIND_ACTION_LABELS: Readonly<Record<BindAction, string>> = {
  up: 'Yukarı',
  down: 'Aşağı',
  left: 'Sola',
  right: 'Sağa',
  attack: 'Saldırı',
  ability: 'Yetenek',
  skill2: 'İkinci Yetenek',
  ultimate: 'Ulti',
  dodge: 'Takla',
  sprint: 'Koş',
  interact: 'Etkileşim',
  map: 'Harita',
  inventory: 'Silah Envanteri',
  cards: 'Güç Kartları',
  ping: 'İşaret',
  lock: 'Kilitlen',
  revive: 'Arkadaşı Kaldır',
};

/** Yürüme eylemlerinin sabit ikinci tuşu. */
export const ARROW_FALLBACK: Readonly<Partial<Record<BindAction, string>>> = {
  up: 'ArrowUp',
  down: 'ArrowDown',
  left: 'ArrowLeft',
  right: 'ArrowRight',
};

/** ShiftRight → ShiftLeft: iki Shift tek tuş sayılır. */
export function canonicalCode(code: string): string {
  return code === 'ShiftRight' ? 'ShiftLeft' : code;
}

/** `code` bu eyleme bağlı tuş mu (ok tuşları dahil)? Bellek ayırmaz. */
export function matchesBinding(bindings: Bindings, action: BindAction, code: string): boolean {
  const bound = bindings[action];
  if (code === bound) return true;
  if (bound === 'ShiftLeft' && code === 'ShiftRight') return true;
  return arrowFallback(bindings, action) === code;
}

/**
 * Yürüme eyleminin sabit ok tuşu; o ok başka bir yürüme eylemine elle
 * atanmışsa yok (iki yöne birden yürütmesin).
 */
export function arrowFallback(b: Bindings, action: BindAction): string | null {
  const arrow = ARROW_FALLBACK[action];
  if (!arrow) return null;
  if (b.up === arrow || b.down === arrow || b.left === arrow || b.right === arrow) return b[action] === arrow ? arrow : null;
  return arrow;
}

const RESERVED = new Set([
  'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'MetaLeft', 'MetaRight',
  'OSLeft', 'OSRight', 'CapsLock', 'ContextMenu', 'Fn', 'Backspace',
]);

/** Bu tuş bu eyleme atanamıyorsa nedeni (Türkçe), atanabiliyorsa null. */
export function rejectReason(action: BindAction, rawCode: string): string | null {
  const code = canonicalCode(rawCode);
  if (!code || code === 'Unidentified') return 'Bu tuş tanınmadı';
  if (code === 'Escape' || code === 'Enter' || code === 'NumpadEnter') return 'Esc ve Enter ayrılmış';
  if (/^(Digit|Numpad)[1-4]$/.test(code)) return '1-4 kart seçimine ayrılmış';
  if (code.startsWith('Arrow') && !isMoveAction(action)) return 'Ok tuşları yürümeye ayrılmış';
  if (code === 'Tab') return 'Tab karakter sayfasına ayrılmış';
  if (code === 'KeyV') return 'V takım oyuna ayrılmış';
  if (/^F\d+$/.test(code)) return 'F1-F12 tarayıcıya ayrılmış';
  if (RESERVED.has(code)) return 'Bu tuş atanamaz';
  return null;
}

export type AssignResult =
  | { ok: true; bindings: Bindings; swapped: { action: BindAction; code: string } | null }
  | { ok: false; reason: string };

/**
 * `action`'a `code`'u atar. Tuş başka bir eylemdeyse ikisi yer değiştirir
 * (o eylem bu eylemin eski tuşunu alır): atamalar hep benzersiz kalır.
 */
export function assignBinding(bindings: Bindings, action: BindAction, rawCode: string, layout: KeyLayout = 'wasd'): AssignResult {
  const reason = rejectReason(action, rawCode);
  if (reason) return { ok: false, reason };
  const code = canonicalCode(rawCode);
  const old = bindings[action];
  if (old === code) return { ok: true, bindings, swapped: null };
  const next: Record<BindAction, string> = { ...bindings };
  let swapped: { action: BindAction; code: string } | null = null;
  for (const other of BIND_ACTIONS) {
    if (other !== action && next[other] === code) {
      // The displaced action takes the old key; if it may not hold it (an arrow
      // or Shift on a non-movement action), it falls back to its layout key.
      let give = old;
      if (rejectReason(other, give) !== null) {
        give = KEY_LAYOUTS[layout][other];
        const taken = BIND_ACTIONS.some((a) => a !== other && a !== action && next[a] === give) || give === code;
        if (taken || rejectReason(other, give) !== null) {
          return { ok: false, reason: `${BIND_ACTION_LABELS[other]} için boş tuş kalmıyor` };
        }
      }
      next[other] = give;
      swapped = { action: other, code: give };
      break;
    }
  }
  next[action] = code;
  return { ok: true, bindings: next, swapped };
}

/** Kayıttan okunan değeri doğrular: eksik/geçersiz/çakışan olursa varsayılan. */
export function sanitizeBindings(raw: unknown, layout: KeyLayout = 'wasd'): Bindings {
  const base = KEY_LAYOUTS[layout];
  if (!raw || typeof raw !== 'object') return base;
  const src = raw as Partial<Record<string, unknown>>;
  const out: Record<BindAction, string> = { ...base };
  for (const a of BIND_ACTIONS) {
    const v = src[a];
    if (typeof v === 'string' && rejectReason(a, v) === null) out[a] = canonicalCode(v);
  }
  return hasDuplicates(out) ? base : out;
}

/** İki atama aynı mı? */
export function sameBindings(a: Bindings, b: Bindings): boolean {
  for (const k of BIND_ACTIONS) if (a[k] !== b[k]) return false;
  return true;
}

/** Bu tuş (ok tuşu yedekleri dahil) hangi eylemi yürütür? Yoksa null. */
export function actionForCode(b: Bindings, code: string): BindAction | null {
  for (const a of BIND_ACTIONS) if (matchesBinding(b, a, code)) return a;
  return null;
}

export function hasDuplicates(b: Bindings): boolean {
  const seen = new Set<string>();
  for (const a of BIND_ACTIONS) {
    if (seen.has(b[a])) return true;
    seen.add(b[a]);
  }
  return false;
}

const NAMED_KEYS: Readonly<Record<string, string>> = {
  Space: 'Boşluk',
  ShiftLeft: 'Shift',
  ShiftRight: 'Shift',
  Tab: 'Tab',
  Escape: 'Esc',
  Enter: 'Enter',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  Backquote: '"',
  Minus: '*',
  Equal: '-',
  BracketLeft: 'Ğ',
  BracketRight: 'Ü',
  Semicolon: 'Ş',
  Quote: 'İ',
  Backslash: ',',
  Comma: 'Ö',
  Period: 'Ç',
  Slash: '.',
  IntlBackslash: '<',
  Delete: 'Sil',
  Insert: 'Ins',
  Home: 'Home',
  End: 'End',
  PageUp: 'PgUp',
  PageDown: 'PgDn',
};

/**
 * Kapakta yazacak ad: harfler büyük ("E"), rakamlar ("5"), özel tuşlar Türkçe
 * ("Boşluk", "Shift", oklar ↑↓←→). Noktalama Türkçe Q klavye dizilimine göre.
 */
export function keyLabel(code: string): string {
  if (code.startsWith('Key') && code.length === 4) {
    return code[3];
  }
  if (code.startsWith('Digit') && code.length === 6) return code[5];
  if (code.startsWith('Numpad')) return `Num ${code.slice(6)}`;
  return NAMED_KEYS[code] ?? code;
}

/** Hareket tuşlarının birleşik adı: "WASD", "↑←↓→" ya da dört tuş. */
export function movementLabel(b: Bindings): string {
  return `${keyLabel(b.up)}${keyLabel(b.left)}${keyLabel(b.down)}${keyLabel(b.right)}`;
}

/** Hareket tuşlarının kapakları (tek tek): oklarda ↑←↓→, harflerde W A S D sırası. */
export function movementKeys(b: Bindings): string[] {
  return [keyLabel(b.up), keyLabel(b.left), keyLabel(b.down), keyLabel(b.right)];
}
