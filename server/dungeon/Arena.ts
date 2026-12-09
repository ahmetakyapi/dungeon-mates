// ==========================================
// Dungeon Mates — tek salonluk arena ([training] [duel])
//
// Antrenman meydanı ve düello arenası: köşeleri kesik dikdörtgen tek oda, verilen
// sütunlar siper, zemine komşu boşluk duvar. Oda başlangıç odasıdır ve temiz sayılır:
// kilit, dalga ve temizleme kuralları burada işlemez (Kuşatma meydanı gibi).
// ==========================================

import type { DungeonRoom, TileType } from '../../shared/types';

export type ArenaLayout = { tiles: TileType[][]; rooms: DungeonRoom[]; width: number; height: number };

/**
 * `pillars`: merkeze göre karo cinsinden sol üst köşeleri verilen 2×2 sütunlar.
 * `cut`: köşe kesiği (sekizgen görünüm için).
 */
export function buildArenaHall(w: number, h: number, cut: number, pillars: ReadonlyArray<readonly [number, number]>): ArenaLayout {
  const tiles: TileType[][] = [];
  for (let y = 0; y < h; y++) {
    const row: TileType[] = [];
    for (let x = 0; x < w; x++) row.push('void');
    tiles.push(row);
  }
  const x0 = 2; const y0 = 2; const x1 = w - 3; const y1 = h - 3;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = Math.min(x - x0, x1 - x);
      const dy = Math.min(y - y0, y1 - y);
      if (dx + dy < cut) continue;
      tiles[y][x] = 'floor';
    }
  }
  const cx = Math.floor(w / 2);
  const cy = Math.floor(h / 2);
  for (const [px, py] of pillars) {
    for (let y = cy + py; y < cy + py + 2; y++) for (let x = cx + px; x < cx + px + 2; x++) {
      if (tiles[y]?.[x] === 'floor') tiles[y][x] = 'wall';
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (tiles[y][x] !== 'void') continue;
      let near = false;
      for (let dy = -1; dy <= 1 && !near; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (tiles[y + dy]?.[x + dx] === 'floor') { near = true; break; }
        }
      }
      if (near) tiles[y][x] = 'wall';
    }
  }
  const room: DungeonRoom = {
    id: 0, x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1, centerX: cx, centerY: cy,
    isBossRoom: false, isStartRoom: true, category: 'start', cleared: true, locked: false,
    wavesRemaining: 0, monsterIds: [],
  };
  return { tiles, rooms: [room], width: w, height: h };
}
