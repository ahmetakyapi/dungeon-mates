// ==========================================
// Dungeon Mates — Gizli kasa oyma
//
// Üretici (DungeonGenerator) bittikten sonra çalışır, onun sözleşmesine
// dokunmaz: oda listesi aynı kalır, kasa bir oda değildir. Bir odanın düz
// duvarının ardında, tamamen boşluk (void) olan bir dikdörtgen bulunur;
// içi zemin, çevresi duvar olur, ortasına sandık konur. Odayla kasa arasındaki
// tek duvar karosu çatlaktır: kırılana kadar 'wall' kalır (çarpışma, ışık,
// mini harita onu duvar sayar), kırılınca 'floor' olur.
//
// Saf: karoları yerinde değiştirir, Math.random kullanmaz (rng dışarıdan).
// ==========================================

import type { DungeonRoom, TileType } from '../../shared/types';
import { SECRET_TUNING } from '../../shared/types';

export type SecretVault = {
  /** Çatlak duvar karosu. */
  crackX: number;
  crackY: number;
  /** Kasa yönü: 0 yukarı, 1 sağ, 2 aşağı, 3 sol (odadan dışarı). */
  dir: number;
  /** Kasanın içi (sol üst, ölçü). */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Sandığın karosu. */
  chestX: number;
  chestY: number;
  roomId: number;
};

const DIRS: ReadonlyArray<readonly [number, number]> = [[0, -1], [1, 0], [0, 1], [-1, 0]];

function at(tiles: TileType[][], x: number, y: number): TileType | undefined {
  return tiles[y]?.[x];
}

type Candidate = { room: DungeonRoom; dir: number; ex: number; ey: number };

/**
 * Bir odanın kenarındaki zemin karosu (ex, ey) ve dışa doğru `dir` için kasa
 * sığar mı? Sığarsa yerleşimi döndürür (karolara dokunmadan).
 */
function fit(tiles: TileType[][], c: Candidate, width: number, depth: number): SecretVault | null {
  const [nx, ny] = DIRS[c.dir];
  // Duvar boyunca eksen: dikey duvarda y, yatayda x.
  const ux = ny !== 0 ? 1 : 0;
  const uy = nx !== 0 ? 1 : 0;
  const half = Math.floor(width / 2);
  // Odanın kendisi: kenarda ve iki yanında zemin (kapı ağzı değil, düz kenar).
  for (let u = -1; u <= 1; u++) {
    if (at(tiles, c.ex + ux * u, c.ey + uy * u) !== 'floor') return null;
  }
  // Duvar sırası (v = 1): kasa genişliği + bir pay boyunca düz duvar.
  for (let u = -half - 1; u <= half + 1; u++) {
    if (at(tiles, c.ex + nx + ux * u, c.ey + ny + uy * u) !== 'wall') return null;
  }
  // İç (v = 2..depth+1) tamamen boşluk; çevre halkası (v = depth+2 ve yanlar) boşluk ya da duvar.
  for (let v = 2; v <= depth + 2; v++) {
    for (let u = -half - 1; u <= half + 1; u++) {
      const t = at(tiles, c.ex + nx * v + ux * u, c.ey + ny * v + uy * u);
      if (t === undefined) return null;
      const ring = v === depth + 2 || u === -half - 1 || u === half + 1;
      if (ring ? (t !== 'void' && t !== 'wall') : t !== 'void') return null;
    }
  }
  // Halkanın bir dışı da yürünür olmasın: kasa başka bir koridora yaslanmasın.
  for (let v = 2; v <= depth + 3; v++) {
    for (let u = -half - 2; u <= half + 2; u++) {
      if (v <= depth + 2 && u >= -half - 1 && u <= half + 1) continue;
      const t = at(tiles, c.ex + nx * v + ux * u, c.ey + ny * v + uy * u);
      if (t !== undefined && t !== 'void' && t !== 'wall') return null;
    }
  }
  const x0 = Math.min(c.ex + nx * 2 + ux * -half, c.ex + nx * (depth + 1) + ux * half);
  const y0 = Math.min(c.ey + ny * 2 + uy * -half, c.ey + ny * (depth + 1) + uy * half);
  const w = nx !== 0 ? depth : width;
  const h = nx !== 0 ? width : depth;
  return {
    crackX: c.ex + nx, crackY: c.ey + ny, dir: c.dir,
    x: x0, y: y0, w, h,
    chestX: c.ex + nx * (depth + 1), chestY: c.ey + ny * (depth + 1),
    roomId: c.room.id,
  };
}

/** Kasanın sığabileceği bütün yerler (karoları değiştirmez). */
export function findVaultSites(
  tiles: TileType[][], rooms: readonly DungeonRoom[],
  width: number = SECRET_TUNING.width, depth: number = SECRET_TUNING.depth,
): SecretVault[] {
  const out: SecretVault[] = [];
  for (const room of rooms) {
    if (room.isBossRoom || room.category === 'puzzle' || room.category === 'arena') continue;
    const x0 = room.x;
    const y0 = room.y;
    const x1 = room.x + room.width - 1;
    const y1 = room.y + room.height - 1;
    const edges: Array<Candidate> = [];
    for (let x = x0 + 1; x < x1; x++) {
      edges.push({ room, dir: 0, ex: x, ey: y0 });
      edges.push({ room, dir: 2, ex: x, ey: y1 });
    }
    for (let y = y0 + 1; y < y1; y++) {
      edges.push({ room, dir: 3, ex: x0, ey: y });
      edges.push({ room, dir: 1, ex: x1, ey: y });
    }
    for (const c of edges) {
      const site = fit(tiles, c, width, depth);
      // A shaped room (cave) keeps rock inside its footprint: never dig into another room's rectangle.
      if (site && !rooms.some((r) => site.x < r.x + r.width && site.x + site.w > r.x && site.y < r.y + r.height && site.y + site.h > r.y)) out.push(site);
    }
  }
  return out;
}

/** Kasayı oy: iç zemin, halka duvar, ortada sandık. Çatlak duvar kalır. */
export function carveVault(tiles: TileType[][], v: SecretVault): void {
  for (let y = v.y - 1; y <= v.y + v.h; y++) {
    for (let x = v.x - 1; x <= v.x + v.w; x++) {
      if (!tiles[y] || tiles[y][x] === undefined) continue;
      const inside = x >= v.x && x < v.x + v.w && y >= v.y && y < v.y + v.h;
      if (inside) tiles[y][x] = 'floor';
      else if (tiles[y][x] === 'void') tiles[y][x] = 'wall';
    }
  }
  if (tiles[v.chestY]?.[v.chestX] === 'floor') tiles[v.chestY][v.chestX] = 'chest';
}

/**
 * En çok `count` kasa oy, birbirine ve aynı odaya düşmeden. Yerleşen kasaları
 * döndürür (yer yoksa daha az).
 */
export function placeVaults(tiles: TileType[][], rooms: readonly DungeonRoom[], count: number, rng: () => number): SecretVault[] {
  const placed: SecretVault[] = [];
  for (let i = 0; i < count; i++) {
    // Her oyuştan sonra yeniden ara: önceki kasa yeni duvarlar getirdi.
    const sites = findVaultSites(tiles, rooms).filter((s) => !placed.some((p) => p.roomId === s.roomId));
    if (sites.length === 0) break;
    const pick = sites[Math.floor(rng() * sites.length)];
    carveVault(tiles, pick);
    placed.push(pick);
  }
  return placed;
}
