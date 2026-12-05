'use client';

import { useEffect, useRef } from 'react';
import { TILE_SIZE, hazardForFloor, type TileType } from '../../../shared/types';
import { sharedSprites } from './SpriteCanvas';
import { HD, blitLayer, createLighting, drawTorch, paintTiles, setTile, watchArt, type Lighting } from './scene/kit';

/*
 * Real dungeon masonry as page furniture.
 *
 * Both pieces call the same drawTile() the game calls, with the floor's own
 * palette and the autotiler's neighbour mask, so if a floor theme changes the
 * page changes with it. Nothing here animates: each is painted at the
 * renderer's HD density (16 logical pixels per tile, three backing pixels per
 * logical one), repainted when a painted texture arrives, and shown at a
 * whole-number scale, cropped by the layout rather than stretched.
 */

const STRIP_COLS = 60;

let lighting: Lighting | null = null;

/** A lit cross-section of one floor: a course of wall, the walkable floor under it. */
export function FloorStrip({ floor, rows = 3, className = '' }: { floor: number; rows?: number; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const W = STRIP_COLS * TILE_SIZE;
    const H = rows * TILE_SIZE;
    canvas.width = W * HD;
    canvas.height = H * HD;

    const tiles: TileType[][] = [];
    for (let y = 0; y < rows; y++) {
      const row: TileType[] = [];
      for (let x = 0; x < STRIP_COLS; x++) row.push(y === 0 ? 'wall' : 'floor');
      tiles.push(row);
    }
    // Pillars, so the autotiler has corners and seams to show.
    for (let x = 4 + (floor % 3); x < STRIP_COLS; x += 13) setTile(tiles, x, 1, 'wall');
    // The floors that carry a hazard in the game carry it here (shared/hazards.ts).
    const hazard = hazardForFloor(floor);
    if (hazard) {
      for (const start of [20, 41]) {
        for (let x = start; x < start + 4; x++) setTile(tiles, x, rows - 1, hazard.type);
        if (rows > 2) { setTile(tiles, start + 1, rows - 2, hazard.type); setTile(tiles, start + 2, rows - 2, hazard.type); }
      }
    }
    setTile(tiles, 36 - (floor % 4), 1, 'chest');
    if (floor === 10) setTile(tiles, 33, rows - 1, 'stairs');

    const sprites = sharedSprites();
    const torches: number[] = [];
    for (let x = 2; x < STRIP_COLS; x += 7) if (tiles[1][x] === 'floor') torches.push(x);
    let layer: HTMLCanvasElement | undefined;

    const paint = () => {
      layer = paintTiles(sprites, tiles, floor, layer);
      ctx.setTransform(HD, 0, 0, HD, 0, 0);
      ctx.clearRect(0, 0, W, H);
      blitLayer(ctx, layer);
      lighting ??= createLighting();
      lighting.begin(W, H, 0.62);
      for (const x of torches) {
        lighting.cut(x * TILE_SIZE + 8, 18, 46);
        lighting.glow(x * TILE_SIZE + 8, 10, 26);
      }
      lighting.apply(ctx);
      torches.forEach((x, i) => drawTorch(ctx, sprites, x * TILE_SIZE + 8, 3, i, i));
    };
    paint();
    return watchArt(paint);
  }, [floor, rows]);

  return (
    <div className={`lp-strip ${className}`} style={{ ['--strip-rows' as string]: rows }} aria-hidden>
      <canvas ref={ref} className="lp-hd" style={{ aspectRatio: `${STRIP_COLS} / ${rows}` }} />
    </div>
  );
}

/** A slab of wall between two parts of the page: the ceiling of the floor below. */
export function WallBand({ floor, className = '' }: { floor: number; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    canvas.width = STRIP_COLS * TILE_SIZE * HD;
    canvas.height = 2 * TILE_SIZE * HD;
    const tiles: TileType[][] = [0, 1, 2].map((y) => Array.from({ length: STRIP_COLS }, () => (y < 2 ? 'wall' : 'floor') as TileType));
    let layer: HTMLCanvasElement | undefined;
    // The layer is a row taller than the band; the canvas crops it 1:1.
    const paint = () => {
      layer = paintTiles(sharedSprites(), tiles, floor, layer);
      ctx.drawImage(layer, 0, 0);
    };
    paint();
    return watchArt(paint);
  }, [floor]);

  return (
    <div className={`lp-band ${className}`} aria-hidden>
      <canvas ref={ref} className="lp-hd" />
    </div>
  );
}
