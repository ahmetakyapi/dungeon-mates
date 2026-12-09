// Static ground, baked in chunks.
//
// Floors and walls never change during a floor, and neither does the room
// dressing, so instead of ~600 tile drawImage calls a frame the world is baked
// into 8×8-tile chunks (tiles + decor + occlusion) and a frame draws ~20 of
// them. Anything that does change or animate — doors, chests, stairs, liquids,
// and any tile type this file does not know — is still drawn per frame on top
// by the caller.
//
// A chunk records a checksum of its tile layout; one chunk per frame is
// re-verified so a runtime change to walls (a future secret passage, say)
// re-bakes it instead of leaving stale stone behind.
import type { TileType } from '../../../shared/types';
import { TILE_SIZE } from '../../../shared/types';
import type { SpriteRenderer } from './SpriteRenderer';
import type { Decor } from './Decor';
import { shadeGround } from './GroundShade';
import { paintedAct, blendWear, tintGround } from './PaintedWorld';

export const CHUNK_TILES = 8;
const CHUNK_PX = CHUNK_TILES * TILE_SIZE;
/** Chunks kept alive. A desktop screen shows ~4×3(+1) chunks; boss zoom a few more. */
const MAX_CHUNKS = 48;
/** Bakes allowed per frame once the first screen is up; spreads the cost of walking. */
const BAKES_PER_FRAME = 3;
/**
 * [rescale-spread] (10 Ara 2026, sahibi: "geçiş takılmasını da düzelt, kareleri yay"): chunks re-baked per frame
 * after a render-scale change. The old chunks stay on screen, stretched to the same world box, until their turn.
 */
const REBAKES_PER_FRAME = 1;

type Chunk = { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; sig: number; used: number; scale: number };

/** Tiles the chunk owns outright; everything else is drawn per frame. */
export function isStaticTile(t: TileType | undefined): boolean {
  return t === 'floor' || t === 'wall' || t === 'void';
}

/** Tiles that need the ground baked under them (they draw their own top). */
function wantsFloorUnder(t: TileType | undefined): boolean {
  return t !== undefined && t !== 'wall' && t !== 'void';
}

/**
 * Karo, zeminin aşınma ve renk katmanını alır mı: zemin ve üstüne zemin çizilen kapı, merdiven, sandık.
 * Eskiden yalnız 'floor' alıyordu; kapı sırası katmansız kalıp oda kenarında açık, sert kenarlı şerit oluyordu.
 */
function takesGroundTint(t: TileType | undefined): boolean {
  return t === 'floor' || t === 'door' || t === 'door_locked' || t === 'door_sealed' || t === 'stairs' || t === 'chest';
}

function tileCode(t: TileType | undefined): number {
  if (t === 'wall') return 1;
  if (t === 'void' || t === undefined) return 2;
  if (t === 'lava') return 3;
  if (t === 'water') return 4;
  return 5;
}

export class GroundCache {
  private readonly chunks = new Map<number, Chunk>();
  private readonly pool: Chunk[] = [];
  private scale = 0;
  private key = 0;
  private frame = 0;
  private verifyCursor = 0;
  private bakedThisFrame = 0;
  private firstScreen = true;

  /** Drop everything (new floor, textures arrived). A new render scale keeps the old bakes ([rescale-spread]). */
  invalidate(): void {
    for (const c of this.chunks.values()) this.pool.push(c);
    this.chunks.clear();
    this.firstScreen = true;
  }

  /**
   * Draw the static ground for the visible rect. Returns false for any chunk
   * it could not bake this frame; the caller then falls back to per-tile
   * drawing for that area (see `pending`).
   */
  render(
    ctx: CanvasRenderingContext2D, tiles: TileType[][], width: number, height: number,
    sprites: SpriteRenderer, decor: Decor, key: number, scale: number,
    camX: number, camY: number, viewX: number, viewY: number, viewW: number, viewH: number,
    fallback: (tx0: number, ty0: number, tx1: number, ty1: number) => void,
  ): void {
    if (key !== this.key) {
      this.invalidate();
      this.scale = scale;
      this.key = key;
    } else if (scale !== this.scale) {
      // [rescale-spread] Same ground, new density: keep drawing the old bakes, re-bake a few a frame.
      this.scale = scale;
    }
    this.frame++;
    this.bakedThisFrame = 0;
    const cx0 = Math.max(0, Math.floor(viewX / CHUNK_PX));
    const cy0 = Math.max(0, Math.floor(viewY / CHUNK_PX));
    const cx1 = Math.min(Math.ceil(width / CHUNK_TILES) - 1, Math.floor((viewX + viewW) / CHUNK_PX));
    const cy1 = Math.min(Math.ceil(height / CHUNK_TILES) - 1, Math.floor((viewY + viewH) / CHUNK_PX));
    const budget = this.firstScreen ? 64 : BAKES_PER_FRAME;
    // Tiles land on Math.floor(tileX - camX); a chunk origin is a multiple of the
    // tile size, so flooring the camera offset once keeps chunks and per-frame
    // tiles on exactly the same pixel grid.
    const ox = Math.floor(-camX);
    const oy = Math.floor(-camY);

    // Re-verify one visible chunk per frame against the live tile layout.
    const cols = cx1 - cx0 + 1;
    const rows = cy1 - cy0 + 1;
    if (cols > 0 && rows > 0) {
      const n = cols * rows;
      const i = this.verifyCursor++ % n;
      const vx = cx0 + (i % cols), vy = cy0 + Math.floor(i / cols);
      const c = this.chunks.get(vy * 4096 + vx);
      if (c && c.sig !== this.signature(tiles, vx, vy)) {
        this.chunks.delete(vy * 4096 + vx);
        this.pool.push(c);
      }
    }

    for (let cy = cy0; cy <= cy1; cy++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        const id = cy * 4096 + cx;
        let c = this.chunks.get(id);
        if (!c) {
          if (this.bakedThisFrame >= budget) {
            fallback(cx * CHUNK_TILES, cy * CHUNK_TILES, Math.min(width, (cx + 1) * CHUNK_TILES), Math.min(height, (cy + 1) * CHUNK_TILES));
            continue;
          }
          const made = this.bake(tiles, width, height, sprites, decor, cx, cy);
          if (!made) {
            fallback(cx * CHUNK_TILES, cy * CHUNK_TILES, Math.min(width, (cx + 1) * CHUNK_TILES), Math.min(height, (cy + 1) * CHUNK_TILES));
            continue;
          }
          c = made;
          this.bakedThisFrame++;
        }
        else if (c.scale !== this.scale && this.bakedThisFrame < REBAKES_PER_FRAME) {
          const made = this.bake(tiles, width, height, sprites, decor, cx, cy);
          if (made) { this.pool.push(c); c = made; this.bakedThisFrame++; }
        }
        c.used = this.frame;
        ctx.drawImage(c.canvas, cx * CHUNK_PX + ox, cy * CHUNK_PX + oy, CHUNK_PX, CHUNK_PX);
      }
    }
    this.firstScreen = false;
    this.evict();
  }

  private evict(): void {
    if (this.chunks.size <= MAX_CHUNKS) return;
    // Drop the least recently drawn chunks. Rare (walking into new ground), so a
    // scan is fine here.
    while (this.chunks.size > MAX_CHUNKS) {
      let oldestId = -1;
      let oldest = Infinity;
      for (const [id, c] of this.chunks) if (c.used < oldest) { oldest = c.used; oldestId = id; }
      const c = this.chunks.get(oldestId);
      if (!c) break;
      this.chunks.delete(oldestId);
      this.pool.push(c);
    }
  }

  private signature(tiles: TileType[][], cx: number, cy: number): number {
    let h = 17;
    const x0 = cx * CHUNK_TILES - 1, y0 = cy * CHUNK_TILES - 1;
    for (let y = y0; y <= y0 + CHUNK_TILES + 1; y++) {
      const row = tiles[y];
      for (let x = x0; x <= x0 + CHUNK_TILES + 1; x++) {
        h = (Math.imul(h, 31) + tileCode(row?.[x])) | 0;
      }
    }
    return h;
  }

  private bake(
    tiles: TileType[][], width: number, height: number,
    sprites: SpriteRenderer, decor: Decor, cx: number, cy: number,
  ): Chunk | null {
    if (typeof document === 'undefined') return null;
    const s = this.scale;
    let c = this.pool.pop();
    const size = CHUNK_PX * s;
    if (!c) {
      const canvas = document.createElement('canvas');
      const g = canvas.getContext('2d');
      if (!g) return null;
      c = { canvas, ctx: g, sig: 0, used: 0, scale: s };
    }
    if (c.canvas.width !== size) { c.canvas.width = size; c.canvas.height = size; }
    const g = c.ctx;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, size, size);
    const wx0 = cx * CHUNK_PX, wy0 = cy * CHUNK_PX;
    g.setTransform(s, 0, 0, s, -wx0 * s, -wy0 * s);
    // [world-surface] Tiles are rasterised at HD (3 px per world px); below
    // that density a nearest-neighbour copy dropped texels and the painted
    // stone read as pixel art. Each tile fills an exact integer rect, so a
    // filtered copy leaves no seams.
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';

    const tx1 = Math.min(width, (cx + 1) * CHUNK_TILES);
    const ty1 = Math.min(height, (cy + 1) * CHUNK_TILES);
    for (let ty = cy * CHUNK_TILES; ty < ty1; ty++) {
      const row = tiles[ty];
      if (!row) continue;
      for (let tx = cx * CHUNK_TILES; tx < tx1; tx++) {
        const t = row[tx];
        if (t === undefined || t === 'void') continue;
        const kind: TileType = t === 'wall' ? 'wall' : 'floor';
        if (t !== 'wall' && !wantsFloorUnder(t)) continue;
        sprites.drawTile(g, tx * TILE_SIZE, ty * TILE_SIZE, kind, false, tx, ty, tiles, width, height, 0);
      }
    }
    g.imageSmoothingEnabled = true;
    // [camera-guide] Second material through a soft mask: breaks the repeat.
    const act = paintedAct(sprites.getThemeFloor());
    const cx0 = cx * CHUNK_TILES, cy0 = cy * CHUNK_TILES;
    blendWear(g, act, s, cx0, cy0, tx1, ty1, (x, y) => takesGroundTint(tiles[y]?.[x]));
    // [verdant] Moss / lichen / ember dust and a lifting wash, per act.
    tintGround(g, act, s, cx0, cy0, tx1, ty1, (x, y) => takesGroundTint(tiles[y]?.[x]), sprites.getThemeFloor()); // [floor-mood]
    g.setTransform(s, 0, 0, s, -wx0 * s, -wy0 * s);
    shadeGround(g, tiles, width, height, cx * CHUNK_TILES, cy * CHUNK_TILES, tx1, ty1, sprites.getTheme(), paintedAct(sprites.getThemeFloor()));
    decor.bake(g, wx0, wy0, wx0 + CHUNK_PX, wy0 + CHUNK_PX, tiles);
    g.imageSmoothingEnabled = false;
    c.sig = this.signature(tiles, cx, cy);
    c.scale = s;
    this.chunks.set(cy * 4096 + cx, c);
    return c;
  }
}
