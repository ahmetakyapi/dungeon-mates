// ==========================================
// Dungeon Mates — Pencerelerde oyun kolu [pad]
//
// Açık bir pencerede (duraklatma, tüccar, sefer sonu…) yön tuşları ya da sol çubuk odağı o yöndeki en yakın düğmeye
// taşır, A basar, B kapatır; kaydırıcıda sağ/sol değeri değiştirir. Odak halkası `:root[data-dm-pad]` (game-ui.css).
// ==========================================
import type { PadReader } from './PadReader';

const TARGETS = 'button:not([disabled]), [href], input:not([disabled]), [role="tab"]';
/** Yön basılı tutulunca: ilk yineleme ve sonrakiler (ms). */
const REPEAT_FIRST_MS = 380;
const REPEAT_MS = 130;
/** Yana kayma, ileri gitmekten bu kadar pahalı (aynı sıradaki düğme önce gelir). */
const SIDE_COST = 2.2;

let nextAt = 0;
let lastX = 0;
let lastY = 0;

const usable = (el: HTMLElement): boolean => el.offsetParent !== null && getComputedStyle(el).visibility !== 'hidden';

function move(dialog: Element, dx: number, dy: number): void {
  const items = Array.from(dialog.querySelectorAll<HTMLElement>(TARGETS)).filter(usable);
  const cur = document.activeElement;
  if (!(cur instanceof HTMLElement) || !items.includes(cur)) { focus(items[0]); return; }
  if (dx !== 0 && cur instanceof HTMLInputElement && cur.type === 'range') {
    if (dx > 0) cur.stepUp(5); else cur.stepDown(5);
    cur.dispatchEvent(new Event('input', { bubbles: true }));
    return;
  }
  const a = cur.getBoundingClientRect();
  let best: HTMLElement | undefined;
  let bestCost = Infinity;
  for (const el of items) {
    if (el === cur) continue;
    const b = el.getBoundingClientRect();
    const ex = (b.left + b.right - a.left - a.right) / 2, ey = (b.top + b.bottom - a.top - a.bottom) / 2;
    const ahead = ex * dx + ey * dy;
    if (ahead < 4) continue;
    const cost = ahead + Math.abs(ex * dy - ey * dx) * SIDE_COST;
    if (cost < bestCost) { bestCost = cost; best = el; }
  }
  focus(best);
}

function focus(el: HTMLElement | undefined): void {
  if (!el) return;
  el.focus({ preventScroll: true });
  el.scrollIntoView({ block: 'nearest' });
}

/** Açık pencereye kolun bu karedeki hâlini uygular. `close`: B'nin yolladığı Esc. */
export function drivePadMenu(dialog: Element, pad: PadReader, close: () => void): void {
  if (pad.pressed('ability')) { close(); return; }
  if (pad.pressed('confirm')) {
    const cur = document.activeElement;
    if (cur instanceof HTMLElement && cur !== dialog && dialog.contains(cur)) cur.click();
    else move(dialog, 0, 1);
    return;
  }
  const x = pad.held('card3') || pad.dx > 0.6 ? 1 : pad.held('card1') || pad.dx < -0.6 ? -1 : 0;
  const y = x !== 0 ? 0 : pad.held('reroll') || pad.dy > 0.6 ? 1 : pad.held('card2') || pad.dy < -0.6 ? -1 : 0;
  const now = performance.now();
  const fresh = x !== lastX || y !== lastY;
  lastX = x; lastY = y;
  if ((x === 0 && y === 0) || (!fresh && now < nextAt)) return;
  nextAt = now + (fresh ? REPEAT_FIRST_MS : REPEAT_MS);
  move(dialog, x, y);
}
