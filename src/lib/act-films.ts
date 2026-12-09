// Perde filmleri ve final karşılaşması cihazda birer kez oynar (sonra perde kartı / boss girişi).
import type { ActId } from '../../shared/types';

const KEY = 'dungeon-mates-act-films-v1';

function read(): number[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((n): n is number => typeof n === 'number') : [];
  } catch { return []; }
}

export function actFilmSeen(act: ActId): boolean {
  return read().includes(act);
}

const FINAL = 99;
export function finalFilmSeen(): boolean { return read().includes(FINAL); }
export function markFinalFilmSeen(): void { markId(FINAL); }

export function markActFilmSeen(act: ActId): void { markId(act); }

/**
 * [rejoin] (10 Ara 2026, sahibi: "kalanları da hallet"): the act card already shown in this room. Re-joining the run
 * (page reload, Seferine Dön) mounted the game anew and played the act card again; the room keeps its code across a
 * server restart, so room + act is enough. One entry: only the run in progress matters.
 */
const SHOWN_KEY = 'dungeon-mates-act-shown-v1';
export function actShownInRoom(room: string): number {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(SHOWN_KEY) ?? 'null');
    if (v && typeof v === 'object' && Reflect.get(v, 'room') === room) {
      const act = Reflect.get(v, 'act');
      return typeof act === 'number' ? act : 0;
    }
  } catch { /* unreadable: show it */ }
  return 0;
}
export function markActShownInRoom(room: string, act: ActId): void {
  try { localStorage.setItem(SHOWN_KEY, JSON.stringify({ room, act })); } catch { /* private mode */ }
}

function markId(act: number): void {
  const seen = read();
  if (seen.includes(act)) return;
  seen.push(act);
  try { localStorage.setItem(KEY, JSON.stringify(seen)); } catch { /* private mode */ }
}
