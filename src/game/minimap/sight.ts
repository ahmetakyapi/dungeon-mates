/**
 * Line of sight shared by the fog of war (GameRenderer) and the minimap.
 *
 * The renderer keeps its own per-frame fog grid; the minimap keeps a bitmap of
 * everything the party has ever seen. Both must agree on how far a player
 * sees, so the radii live here.
 */
export const VISION_RADIUS = 11;
/** Under the "Karanlık" floor modifier. */
export const VISION_RADIUS_DARKNESS = 6;

/** Tile codes the minimap stores (one byte per tile). */
export const T_WALL = 0;
export const T_FLOOR = 1;
export const T_DOOR = 2;
export const T_DOOR_LOCKED = 3;
export const T_DOOR_SEALED = 4;
export const T_STAIRS = 5;
export const T_CHEST = 6;
export const T_VOID = 7;
export const T_LAVA = 8;
export const T_WATER = 9;

const OCTANTS: ReadonlyArray<readonly [number, number, number, number]> = [
  [1, 0, 0, 1], [0, 1, 1, 0], [0, -1, 1, 0], [-1, 0, 0, 1],
  [-1, 0, 0, -1], [0, -1, -1, 0], [0, 1, -1, 0], [1, 0, 0, -1],
];

/**
 * Recursive shadowcasting over one octant, on a flat grid of tile codes.
 * Sets `seen[i] = 1` for every tile visible from (cx, cy) and returns how many
 * of them were new. Walls stop sight but are themselves seen. Same rule as
 * GameRenderer.castSight, so the minimap never shows more than the screen did.
 */
function castOctant(
  codes: Uint8Array, seen: Uint8Array, dw: number, dh: number,
  cx: number, cy: number, row: number, start: number, end: number, radius: number,
  xx: number, xy: number, yx: number, yy: number,
): number {
  if (start < end) return 0;
  const r2 = radius * radius;
  let fresh = 0;
  let newStart = 0;
  for (let j = row; j <= radius; j++) {
    let dx = -j - 1;
    const dy = -j;
    let blocked = false;
    while (dx <= 0) {
      dx++;
      const X = cx + dx * xx + dy * xy;
      const Y = cy + dx * yx + dy * yy;
      const lSlope = (dx - 0.5) / (dy + 0.5);
      const rSlope = (dx + 0.5) / (dy - 0.5);
      if (start < rSlope) continue;
      if (end > lSlope) break;
      const inside = X >= 0 && Y >= 0 && X < dw && Y < dh;
      const i = Y * dw + X;
      if (inside && dx * dx + dy * dy <= r2 && seen[i] === 0) { seen[i] = 1; fresh++; }
      const t = inside ? codes[i] : T_VOID;
      const opaque = t === T_WALL || t === T_VOID;
      if (blocked) {
        if (opaque) { newStart = rSlope; continue; }
        blocked = false;
        start = newStart;
      } else if (opaque && j < radius) {
        blocked = true;
        fresh += castOctant(codes, seen, dw, dh, cx, cy, j + 1, start, lSlope, radius, xx, xy, yx, yy);
        newStart = rSlope;
      }
    }
    if (blocked) break;
  }
  return fresh;
}

/** Reveal everything visible from one tile. Returns the number of newly seen tiles. */
export function revealFrom(
  codes: Uint8Array, seen: Uint8Array, dw: number, dh: number, cx: number, cy: number, radius: number,
): number {
  if (cx < 0 || cy < 0 || cx >= dw || cy >= dh) return 0;
  let fresh = 0;
  const i = cy * dw + cx;
  if (seen[i] === 0) { seen[i] = 1; fresh++; }
  for (let o = 0; o < 8; o++) {
    const oct = OCTANTS[o];
    fresh += castOctant(codes, seen, dw, dh, cx, cy, 1, 1, 0, radius, oct[0], oct[1], oct[2], oct[3]);
  }
  return fresh;
}
