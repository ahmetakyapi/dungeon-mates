/**
 * Pixel glyphs for the touch buttons, drawn with fillRect so they match the
 * HUD's pixel icons instead of the platform's emoji font.
 */
export type TouchGlyph = 'sword' | 'spark' | 'hand' | 'star';

const BITMAPS: Record<TouchGlyph, readonly string[]> = {
  sword: [
    '.........XX',
    '........XXX',
    '.......XXX.',
    '......XXX..',
    '.....XXX...',
    'X...XXX....',
    'XX.XXX.....',
    '.XXXX......',
    '..XXX......',
    '.XX.XX.....',
    'XX...X.....',
  ],
  spark: [
    '.....X.....',
    '.....X.....',
    '....XXX....',
    '....XXX....',
    '..XXXXXXX..',
    'XXXXXXXXXXX',
    '..XXXXXXX..',
    '....XXX....',
    '....XXX....',
    '.....X.....',
    '.....X.....',
  ],
  hand: [
    '....XX.....',
    '....XX.XX..',
    '.XX.XX.XX..',
    '.XX.XX.XXXX',
    '.XX.XX.XXXX',
    '.XXXXXXXXXX',
    'XXXXXXXXXXX',
    'XXXXXXXXXXX',
    '.XXXXXXXXX.',
    '..XXXXXXX..',
    '..XXXXXXX..',
  ],
  star: [
    '.....X.....',
    '....XXX....',
    '....XXX....',
    'XXXXXXXXXXX',
    '.XXXXXXXXX.',
    '..XXXXXXX..',
    '..XXXXXXX..',
    '.XXXX.XXXX.',
    '.XXX...XXX.',
    'XX.......XX',
    '...........',
  ],
};

const SIZE = 11;

/** Draws a glyph centred on (cx, cy); `cell` is the size of one pixel. */
export function drawTouchGlyph(
  ctx: CanvasRenderingContext2D,
  name: TouchGlyph,
  cx: number,
  cy: number,
  cell: number,
  color: string,
): void {
  const rows = BITMAPS[name];
  const x0 = Math.round(cx - (SIZE * cell) / 2);
  const y0 = Math.round(cy - (SIZE * cell) / 2);
  ctx.fillStyle = color;
  for (let y = 0; y < SIZE; y++) {
    const row = rows[y];
    let run = -1;
    for (let x = 0; x <= SIZE; x++) {
      const on = x < SIZE && row.charCodeAt(x) === 88;
      if (on && run < 0) run = x;
      else if (!on && run >= 0) {
        ctx.fillRect(x0 + run * cell, y0 + y * cell, (x - run) * cell, cell);
        run = -1;
      }
    }
  }
}
