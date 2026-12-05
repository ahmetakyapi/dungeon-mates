/**
 * 7×7 pixel glyphs for the minimap: room types, stairs, chests, sealed doors.
 * One source for the canvas (drawGlyph) and for the legend (<MapGlyph/>).
 */
export const GLYPHS = {
  start: ['...X...', '..XXX..', '.XXXXX.', 'XXXXXXX', '.XX.XX.', '.XX.XX.', '.XXXXX.'],
  boss: ['.XXXXX.', 'XXXXXXX', 'X.XXX.X', 'X.XXX.X', 'XXXXXXX', '.XX.XX.', '.X.X.X.'],
  treasure: ['...X...', '..XXX..', '.XXXXX.', 'XXXXXXX', '.XXXXX.', '..XXX..', '...X...'],
  rest: ['.XX.XX.', 'XXXXXXX', 'XXXXXXX', 'XXXXXXX', '.XXXXX.', '..XXX..', '...X...'],
  trap: ['...X...', '..XXX..', '..X.X..', '.XX.XX.', '.XXXXX.', 'XXX.XXX', 'XXXXXXX'],
  shrine: ['...X...', '...X...', '..XXX..', 'XXXXXXX', '..XXX..', '...X...', '...X...'],
  arena: ['X.....X', 'XX...XX', '.XX.XX.', '..XXX..', '.XX.XX.', 'XX...XX', 'X.....X'],
  champion: ['.......', 'X..X..X', 'X.XXX.X', 'XXXXXXX', 'XXXXXXX', 'XXXXXXX', '.......'],
  // Bulmaca: dört parçalı rün taşı · zamanlama: kum saati.
  puzzle: ['XXX.XXX', 'X.X.X.X', 'XXX.XXX', '.......', 'XXX.XXX', 'X.X.X.X', 'XXX.XXX'],
  timing: ['XXXXXXX', '.X...X.', '..XXX..', '...X...', '..X.X..', '.XXXXX.', 'XXXXXXX'],
  stairs: ['XX.....', 'XX.....', 'XXXX...', 'XXXX...', 'XXXXXX.', 'XXXXXX.', 'XXXXXXX'],
  chest: ['.......', '.XXXXX.', 'XXXXXXX', 'XXX.XXX', 'XXXXXXX', 'XXXXXXX', '.......'],
  lock: ['..XXX..', '.X...X.', '.X...X.', 'XXXXXXX', 'XXX.XXX', 'XXXXXXX', 'XXXXXXX'],
} as const;

export type GlyphName = keyof typeof GLYPHS;

/** Each glyph as a 49-bit row mask list, so drawing never touches a string. */
const MASKS: Record<string, Uint8Array> = {};
for (const name of Object.keys(GLYPHS) as GlyphName[]) {
  const rows = GLYPHS[name];
  const m = new Uint8Array(7);
  for (let y = 0; y < 7; y++) {
    let bits = 0;
    for (let x = 0; x < 7; x++) if (rows[y][x] === 'X') bits |= 1 << x;
    m[y] = bits;
  }
  MASKS[name] = m;
}

/** 3×5 digits for the per-room monster count. */
const DIGITS: ReadonlyArray<readonly number[]> = [
  [7, 5, 5, 5, 7], [2, 6, 2, 2, 7], [7, 1, 7, 4, 7], [7, 1, 7, 1, 7], [5, 5, 7, 1, 1],
  [7, 4, 7, 1, 7], [7, 4, 7, 5, 7], [7, 1, 1, 1, 1], [7, 5, 7, 5, 7], [7, 5, 7, 1, 7],
];

/**
 * Draw a glyph centred on (cx, cy) with a dark plate behind it so it reads on
 * any floor colour. `k` is the pixel size of one glyph cell.
 */
export function drawGlyph(
  ctx: CanvasRenderingContext2D, name: GlyphName, cx: number, cy: number, k: number, color: string, plate: string,
): void {
  const m = MASKS[name];
  const x0 = cx - Math.floor((7 * k) / 2);
  const y0 = cy - Math.floor((7 * k) / 2);
  ctx.fillStyle = plate;
  ctx.fillRect(x0 - k, y0 - k, 9 * k, 9 * k);
  ctx.fillStyle = color;
  for (let y = 0; y < 7; y++) {
    const bits = m[y];
    if (bits === 0) continue;
    for (let x = 0; x < 7; x++) {
      if (bits & (1 << x)) ctx.fillRect(x0 + x * k, y0 + y * k, k, k);
    }
  }
}

/** Draw a 1–2 digit number centred on (cx, cy). */
export function drawCount(
  ctx: CanvasRenderingContext2D, n: number, cx: number, cy: number, k: number, color: string, plate: string,
): void {
  const v = n > 99 ? 99 : n;
  const two = v >= 10;
  const w = (two ? 7 : 3) * k;
  const x0 = cx - Math.floor(w / 2);
  const y0 = cy - Math.floor((5 * k) / 2);
  ctx.fillStyle = plate;
  ctx.fillRect(x0 - k, y0 - k, w + 2 * k, 7 * k);
  ctx.fillStyle = color;
  const tens = Math.floor(v / 10);
  const ones = v % 10;
  for (let d = 0; d < (two ? 2 : 1); d++) {
    const rows = DIGITS[two ? (d === 0 ? tens : ones) : ones];
    const dx = x0 + d * 4 * k;
    for (let y = 0; y < 5; y++) {
      const bits = rows[y];
      for (let x = 0; x < 3; x++) {
        if (bits & (4 >> x)) ctx.fillRect(dx + x * k, y0 + y * k, k, k);
      }
    }
  }
}
