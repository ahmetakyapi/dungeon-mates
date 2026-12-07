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

function markId(act: number): void {
  const seen = read();
  if (seen.includes(act)) return;
  seen.push(act);
  try { localStorage.setItem(KEY, JSON.stringify(seen)); } catch { /* private mode */ }
}
