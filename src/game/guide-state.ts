// ==========================================
// Dungeon Mates — where the guide is pointing
//
// One mutable record shared by the in-world guide (renderer/GameGuide.ts,
// writes) and the minimap (game/minimap, reads): the current objective and
// the walking route to it, so the map draws the same way the chevron points.
// Fixed typed arrays, no allocation; `version` bumps on every change.
//
// The "Yön İşaretleri" preference (default on) lives here too: the map
// dialog toggles it, the guide and the map read it.
// ==========================================

export const GUIDE_NONE = 0;
export const GUIDE_STAIRS = 1;
export const GUIDE_BOSS = 2;
export const GUIDE_ROOM = 3;

/** Route tiles kept for the map (from the hero toward the target). */
export const GUIDE_ROUTE_MAX = 512;

export const guideState = {
  kind: GUIDE_NONE as number,
  /** Target tile. */
  x: 0,
  y: 0,
  /** Index into dungeon.rooms of the target room (GUIDE_ROOM / GUIDE_BOSS), -1 otherwise. */
  roomIndex: -1,
  /** Rooms the route still enters before (and including) the target. */
  roomsAhead: 0,
  routeX: new Int16Array(GUIDE_ROUTE_MAX),
  routeY: new Int16Array(GUIDE_ROUTE_MAX),
  routeN: 0,
  version: 0,
};

const PREF_KEY = 'dm-guide-on';
let prefLoaded = false;
let prefOn = true;
const listeners = new Set<(on: boolean) => void>();

/** "Yön İşaretleri": the objective chevron, edge marker, door glow and map route. */
export function guideEnabled(): boolean {
  if (!prefLoaded) {
    prefLoaded = true;
    try { prefOn = localStorage.getItem(PREF_KEY) !== '0'; } catch { /* private mode */ }
  }
  return prefOn;
}

export function setGuideEnabled(on: boolean): void {
  prefLoaded = true;
  prefOn = on;
  try { localStorage.setItem(PREF_KEY, on ? '1' : '0'); } catch { /* private mode */ }
  guideState.version++;
  listeners.forEach((fn) => fn(on));
}

export function onGuideEnabled(fn: (on: boolean) => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
