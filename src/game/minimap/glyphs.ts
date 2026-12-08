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
  well: ['.XXXXX.', '.X...X.', 'XXXXXXX', 'X.....X', 'X.XXX.X', 'X.....X', 'XXXXXXX'],
  // Bulmaca: dört parçalı rün taşı · zamanlama: kum saati.
  puzzle: ['XXX.XXX', 'X.X.X.X', 'XXX.XXX', '.......', 'XXX.XXX', 'X.X.X.X', 'XXX.XXX'],
  timing: ['XXXXXXX', '.X...X.', '..XXX..', '...X...', '..X.X..', '.XXXXX.', 'XXXXXXX'],
  stairs: ['XX.....', 'XX.....', 'XXXX...', 'XXXX...', 'XXXXXX.', 'XXXXXX.', 'XXXXXXX'],
  chest: ['.......', '.XXXXX.', 'XXXXXXX', 'XXX.XXX', 'XXXXXXX', 'XXXXXXX', '.......'],
  lock: ['..XXX..', '.X...X.', '.X...X.', 'XXXXXXX', 'XXX.XXX', 'XXXXXXX', 'XXXXXXX'],
} as const;

export type GlyphName = keyof typeof GLYPHS;
