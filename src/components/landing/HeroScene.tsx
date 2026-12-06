'use client';

import { useEffect, useRef } from 'react';
import { SpriteRenderer } from '@/game/renderer/SpriteRenderer';
import { HERO_HEAD_ROOM, setHeroDensity } from '@/game/renderer/HeroSprites';
import {
  ATTACK_PROFILES, CLASS_STATS, TILE_SIZE,
  type LootType, type MonsterType,
} from '../../../shared/types';
import {
  ANIM_MS, MS_PER_TICK, blitLayer, buildRoom, canvasDprCap, clamp01, createLighting, densityFor, drawBanner, drawBrazier,
  drawDeath, drawEmbers, drawLitter, drawMarker, drawRing,
  drawSlash, drawTorch, easeOut, flicker, isScrolling, lerp, lowEnd, monsterArtState, monsterFigure, paintTiles, reducedMotion, setTile, span,
  sparks, sx, sy, telegraphShape, watchArt, watchScreen,
} from './scene/kit';

/*
 * The room above the fold.
 *
 * A full party mid-fight in the first floor's stone, drawn by the game's own
 * SpriteRenderer and lit the way a dungeon is lit: everything is dark except
 * where a torch, a fire bowl, a hero or a fireball reaches. On a mouse the
 * reader carries a torch of their own.
 *
 * The room is a fixed 40×26 grid and the choreography is a pure function of
 * time, so it loops seamlessly and reduced motion can hold one telling frame.
 * The canvas is the viewport at a whole CSS scale (three on a desktop, two on
 * a phone: the heroes are 36 pixels tall and the monsters are paintings, so
 * the room needs air around them), backed at the device's own density. A
 * camera crops the room around the fight. `framed` (the landing hero) fills
 * its own window instead of the viewport: the whole fight centred, at the
 * largest whole scale that fits.
 */

const COLS = 40;
const ROWS = 26;
const ROOM_W = COLS * TILE_SIZE;
const ROOM_H = ROWS * TILE_SIZE;
const FLOOR = 1;

/** The middle of the fight, in tiles. The camera keeps this in frame. */
const FOCUS = { x: 20.4, y: 9.4 };

const LOOP = 9600;
/** Minimum time between repaints: about 30 a second at rest, 20 on small devices, 9 while the page scrolls. */
const PAINT_MS = 32;
const PAINT_MS_LOW = 48;
const PAINT_MS_SCROLL = 110;
/** Backing-store budget: the room is decoration behind the copy, not a texture to inspect. */
const BACKING_BUDGET = 3_200_000;
/** How long a struck monster brightens, and how far (an additive wash of its own colours, not a white cut-out). */
const HIT_MS = 150;
const HIT_GLOW = 0.4;
const HOLD_AT = 2360;

// The heavy attack, at the game's own proportions, slowed so it can be read.
const SLOW = 2.2;
const KNIGHT = ATTACK_PROFILES.dark_knight;
const WIND = KNIGHT.windupTicks * MS_PER_TICK * SLOW;
const ACT = KNIGHT.activeTicks * MS_PER_TICK * SLOW;
const REC = KNIGHT.recoveryTicks * MS_PER_TICK * SLOW;
const KNIGHT_AT = [1100, 5900] as const;

// Tile centres of where each figure's feet stand. A hero is about 1.3 tiles
// wide and 2.3 tall, the knight nearer 2.4 square, so neighbours keep two
// tiles between them and rows step down the screen from back to front.
const POS = {
  archer: { x: 16.2, y: 6.6 },
  healer: { x: 17.6, y: 9.3 },
  warrior: { x: 21.1, y: 9.7 },
  warriorBack: { x: 19.3, y: 10.9 },
  knight: { x: 23.4, y: 9.5 },
  mage: { x: 16.0, y: 12.3 },
  slimeA: { x: 20.6, y: 13.0 },
  slimeB: { x: 23.6, y: 12.3 },
} as const;
/** The row the archer's targets walk in on. */
const LANE_Y = 6.5;

const TORCH_COLS = [5, 10, 15, 20, 25, 30, 35] as const;
const BRAZIERS = [{ x: 14.4, y: 9.9 }, { x: 25.6, y: 7.4 }, { x: 8.6, y: 12.4 }, { x: 28.4, y: 13.6 }] as const;
const LOOT: ReadonlyArray<{ type: LootType; x: number; y: number }> = [
  { type: 'gold', x: 26.0, y: 4.4 },
  { type: 'health_potion', x: 28.2, y: 4.9 },
  { type: 'mana_potion', x: 26.6, y: 15.4 },
];

// The archer's lane: one enemy at a time walks in through the east door.
const LANE: ReadonlyArray<{ type: MonsterType; at: number }> = [
  { type: 'skeleton', at: 0 },
  { type: 'goblin', at: 4800 },
];
const LANE_WALK = 3300;
const ARROWS = [700, 1700, 2700] as const;
const ARROW_FLIGHT = 480;
const LANE_DEATH = 620;

// The mage's fireballs. `b` targets the second slime.
const CASTS: ReadonlyArray<{ at: number; b: boolean }> = [
  { at: 400, b: false }, { at: 2600, b: true }, { at: 4900, b: false }, { at: 7100, b: true },
];
const CAST_FLIGHT = 650;
const SLIME_A_DIES = 4900 + CAST_FLIGHT;
const SLIME_A_BACK = 8300;

const HEALS = [3300, 8100] as const;

function monsterBox(type: MonsterType): number {
  return monsterFigure(type).box;
}
/** Top-left pixel for a monster whose feet stand where a hero's would at this tile centre. */
const mx = (type: MonsterType, tileX: number) => Math.round(tileX * TILE_SIZE - monsterBox(type) / 2);
const my = (type: MonsterType, tileY: number) => Math.round(tileY * TILE_SIZE + TILE_SIZE / 2 - monsterBox(type));

const laneX = (local: number) => lerp(30.5, 22.8, clamp01(local / LANE_WALK));

export function HeroScene({ className = '', framed = false }: {
  className?: string;
  /** The room is a window of its own (the hero's frame): the whole fight, centred, at the largest whole scale that fits. */
  framed?: boolean;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const sprites = new SpriteRenderer();
    const tiles = buildRoom(COLS, ROWS, 2);
    for (const [x, y] of [[7, 6], [7, 7], [11, 15], [11, 16], [30, 9], [30, 10], [33, 17], [34, 17]]) setTile(tiles, x, y, 'wall');
    setTile(tiles, 27, 3, 'chest');
    setTile(tiles, 31, 14, 'stairs');
    setTile(tiles, COLS - 1, 6, 'door');
    setTile(tiles, 0, 9, 'door');
    // Dressing baked into the floor layer: banners between the torches, litter in the corners.
    const litter: ReadonlyArray<readonly [number, number]> = [
      [3.4, 4.2], [5.8, 12.6], [9.1, 7.3], [13.2, 14.6], [13.6, 4.6], [18.4, 15.2], [20.2, 3.4],
      [26.6, 11.1], [28.4, 6.9], [30.2, 4.1], [19.4, 4.9], [24.8, 15.4], [4.6, 9.8], [11.4, 10.3],
      [33.4, 12.2], [36.1, 7.6], [22.3, 18.4], [9.2, 19.3], [29.8, 19.1], [15.6, 21.2], [35.2, 21.6],
    ];
    const dress = (fctx: CanvasRenderingContext2D) => {
      for (const col of [7, 12, 17, 22, 27, 32]) drawBanner(fctx, col * TILE_SIZE + 5, 17, col % 2 ? '#a3312a' : '#7c2d6b', col % 2 ? '#6e1f1b' : '#4f1c45');
      litter.forEach(([lx, ly], i) => drawLitter(fctx, Math.round(lx * TILE_SIZE), Math.round(ly * TILE_SIZE), i));
    };
    const floorLayer = paintTiles(sprites, tiles, FLOOR, undefined, dress);
    const light = createLighting();
    const reduced = reducedMotion();

    let scale = 3;
    /** Backing pixels per logical pixel; the context is scaled by it every frame. */
    let dens = 4;
    let viewW = 0;
    let viewH = 0;
    let camX = 0;
    let camY = 0;
    /** Scroll offset past which the dusk veil has all but covered the room: painting stops there. */
    let fadeAt = Infinity;

    const fit = () => {
      const w = wrap.clientWidth;
      const h = wrap.clientHeight;
      if (!w || !h) return;
      const dense = (window.devicePixelRatio || 1) >= 2;
      const step = dense ? 2 : 1;
      const cover = Math.ceil(Math.max(w / ROOM_W, h / ROOM_H) * step) / step;
      let fx: number;
      let fy: number;
      if (framed) {
        // A window of its own: the whole fight (about 12 tiles across, 10
        // down) fits inside at the largest whole scale, centred. On a dense
        // phone screen one and a half CSS pixels per sprite pixel is still
        // three device pixels, so a small window keeps the whole party.
        const whole = Math.floor(Math.min(w / (12.5 * TILE_SIZE), h / (10 * TILE_SIZE)) * step) / step;
        scale = Math.max(cover, whole, dense ? 1.5 : 2);
        fx = 0.5;
        fy = 0.5;
      } else {
        // Stacked layouts (under 1024px) show the fight above the copy, where
        // it has less height: two CSS pixels per sprite pixel, or two and a
        // half where that is still a whole number of device pixels.
        const wide = w >= 1024;
        scale = Math.max(cover, wide ? 3 : w >= 640 && dense ? 2.5 : 2);
        // Wide screens keep the fight right of the copy; narrow ones centre it.
        fx = wide ? (w >= 1360 ? 0.7 : w >= 1180 ? 0.74 : 0.76) : 0.5;
        fy = wide ? 0.52 : 0.4;
      }
      viewW = Math.min(ROOM_W, Math.ceil(w / scale));
      viewH = Math.min(ROOM_H, Math.ceil(h / scale));
      dens = densityFor(scale, viewW, viewH, BACKING_BUDGET, canvasDprCap());
      // A framed window stops when it leaves the screen (watchScreen); a
      // full-bleed room stops once the dusk veil has covered it.
      fadeAt = framed ? Infinity : wrap.clientHeight * 0.72;
      canvas.width = Math.round(viewW * dens);
      canvas.height = Math.round(viewH * dens);
      canvas.style.width = `${viewW * scale}px`;
      canvas.style.height = `${viewH * scale}px`;
      camX = Math.round(Math.min(ROOM_W - viewW, Math.max(0, FOCUS.x * TILE_SIZE - fx * viewW)));
      // In a frame the party's heads (the archer stands highest) need the
      // room above them more than the floor below the slimes.
      const focusY = framed ? FOCUS.y - 0.5 : FOCUS.y;
      camY = Math.round(Math.min(ROOM_H - viewH, Math.max(0, focusY * TILE_SIZE - fy * viewH)));
      if (reduced) paint(HOLD_AT, 0, 0);
    };

    // The reader's torch (mouse only).
    let ptrOn = false;
    let ptrX = 0;
    let ptrY = 0;
    /** Canvas position, re-read only when the pointer moved or the page scrolled since the last paint. */
    let rectDirty = true;
    let rectL = 0;
    let rectT = 0;
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      ptrOn = true; ptrX = e.clientX; ptrY = e.clientY; rectDirty = true;
    };
    const onLeave = () => { ptrOn = false; };

    /**
     * A monster, and on a hit a short additive wash of its own colours over
     * it (`hit` 1 → 0 across the hit), so it brightens in its own hue
     * instead of turning into a white blob.
     */
    const monster = (
      type: MonsterType, x: number, y: number, facing: 'left' | 'right', frame: number,
      hit: number, attacking = false, moving = true,
    ) => {
      sprites.drawMonster(ctx, x, y, type, facing, frame, false, attacking, false, false, false, false, 0, 0, 0, moving);
      // Only over a painted figure: the procedural fallback's flash is a solid square.
      if (hit <= 0 || monsterArtState(type) !== 'ready') return;
      const ga = ctx.globalAlpha;
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = ga * HIT_GLOW * hit;
      sprites.drawMonster(ctx, x, y, type, facing, frame, true, attacking, false, false, false, false, 0, 0, 0, moving);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = ga;
    };
    /** 1 → 0 across [at, at + HIT_MS), else 0. */
    const hitOf = (t: number, at: number) => (t >= at && t < at + HIT_MS ? 1 - (t - at) / HIT_MS : 0);

    const paint = (t: number, frame: number, now: number) => {
      ctx.setTransform(dens, 0, 0, dens, 0, 0);
      setHeroDensity(dens);
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, viewW, viewH);
      ctx.translate(-camX, -camY);
      blitLayer(ctx, floorLayer);

      // ── knight: windup → active → recovery, twice a loop ──
      let phase: 'idle' | 'windup' | 'active' | 'recovery' = 'idle';
      let wind = 0;
      let rec = 0;
      for (const at of KNIGHT_AT) {
        const local = t - at;
        if (local < 0 || local >= WIND + ACT + REC) continue;
        if (local < WIND) { phase = 'windup'; wind = local / WIND; }
        else if (local < WIND + ACT) { phase = 'active'; wind = 1; }
        else { phase = 'recovery'; rec = (local - WIND - ACT) / REC; }
      }
      const kx = POS.knight.x * TILE_SIZE;
      const ky = POS.knight.y * TILE_SIZE;
      if (phase === 'windup' || phase === 'active') {
        telegraphShape(ctx, Math.round(kx), Math.round(ky + 4), KNIGHT.range * TILE_SIZE, wind, null, wind > 0.8);
      }

      // ── loot on the floor ──
      for (const l of LOOT) sprites.drawLoot(ctx, sx(l.x), sy(l.y), l.type, frame);

      // ── bat, circling the far torch ──
      const ba = (t / LOOP) * Math.PI * 4;
      sprites.drawMonster(ctx, mx('bat', 31.5 + Math.cos(ba) * 2.6), my('bat', 7.2 + Math.sin(ba) * 1.2), 'bat', Math.sin(ba) > 0 ? 'left' : 'right', frame);

      // ── archer's lane ──
      let archerShooting = false;
      for (const foe of LANE) {
        const local = t - foe.at;
        if (local < 0 || local >= 4800) continue;
        const lastHit = ARROWS[ARROWS.length - 1] + ARROW_FLIGHT;
        const dead = span(local, lastHit, lastHit + LANE_DEATH);
        const fy = LANE_Y + Math.sin(local * 0.004) * 0.08;
        const fxTile = laneX(Math.min(local, lastHit));
        let flash = 0;
        let knock = 0;
        for (const a of ARROWS) {
          const hit = a + ARROW_FLIGHT;
          if (local >= a - 140 && local < a + 160) archerShooting = true;
          const h = hitOf(local, hit);
          if (h > 0) { flash = h; knock = 2; }
          const k = span(local, a, hit);
          if (k > 0 && k < 1) {
            const tx = laneX(hit) - 0.6;
            const ax = lerp(POS.archer.x + 0.8, tx, k) * TILE_SIZE;
            sprites.drawProjectile(ctx, Math.round(ax), Math.round((LANE_Y - 0.45) * TILE_SIZE), 'arrow', frame, 1, 0, 1, 0);
          }
          if (local >= hit && local < hit + 240) {
            sparks(ctx, laneX(hit) * TILE_SIZE - 6, (LANE_Y - 0.45) * TILE_SIZE, (local - hit) / 240, 6, '#f1e7d0', 8);
          }
        }
        const px = mx(foe.type, fxTile) + knock;
        const py = my(foe.type, fy);
        if (dead > 0) {
          if (dead < 1) drawDeath(ctx, sprites, px, py, foe.type, 'left', frame, dead);
        } else {
          ctx.globalAlpha = clamp01(local / 260);
          monster(foe.type, px, py, 'left', frame, flash, false, local < LANE_WALK);
          ctx.globalAlpha = 1;
        }
      }
      sprites.drawPlayer(ctx, sx(POS.archer.x), sy(POS.archer.y), 'archer', archerShooting ? 'right' : 'down', archerShooting, frame, false, false, false, false, false, 0, false);

      drawBrazier(ctx, Math.round(BRAZIERS[1].x * TILE_SIZE), Math.round(BRAZIERS[1].y * TILE_SIZE), frame, 2);

      // ── healer: a wave over the front line, and a bolt between swings ──
      let healing = false;
      for (const at of HEALS) {
        const k = span(t, at, at + 900);
        if (k > 0 && k < 1) {
          healing = k < 0.4;
          drawRing(ctx, POS.healer.x * TILE_SIZE, POS.healer.y * TILE_SIZE + 4, 62, k, '#fde68a');
          sparks(ctx, POS.warrior.x * TILE_SIZE, POS.warrior.y * TILE_SIZE - 10, k, 6, '#86efac', 11);
        }
      }
      const boltK = span(t, 4650, 5150);
      if (boltK > 0 && boltK < 1) {
        healing = healing || boltK < 0.3;
        sprites.drawProjectile(
          ctx,
          Math.round(lerp(POS.healer.x + 0.7, POS.knight.x - 0.8, boltK) * TILE_SIZE),
          Math.round(lerp(POS.healer.y - 0.6, POS.knight.y - 0.9, boltK) * TILE_SIZE),
          'holy_bolt', frame, 1, 0.15, 1, 0.15,
        );
      }
      sparks(ctx, kx - 12, ky - 14, span(t, 5150, 5400), 7, '#fde68a', 11);
      sprites.drawPlayer(ctx, sx(POS.healer.x), sy(POS.healer.y), 'healer', 'down', healing, frame, false, false, false, false, false, 0, false);

      // ── the duel ──
      const knightHit = phase === 'recovery' && rec > 0.3 && rec < 0.4;
      const knightGlow = Math.max(knightHit ? 1 - (rec - 0.3) / 0.1 : 0, hitOf(t, 5150));
      ctx.save();
      if (phase === 'windup') {
        // Coils through the windup.
        ctx.translate(kx, ky + 8);
        ctx.scale(1 + wind * 0.12, 1 - wind * 0.1);
        ctx.translate(-kx, -(ky + 8));
      } else if (knightHit) {
        ctx.translate(2, 0);
      }
      monster('dark_knight', mx('dark_knight', POS.knight.x), my('dark_knight', POS.knight.y), 'left', frame, knightGlow, phase === 'active', false);
      ctx.restore();

      let rollK = 0;
      if (phase === 'windup') rollK = easeOut(clamp01((wind - 0.62) / 0.38));
      else if (phase === 'active') rollK = 1;
      else if (phase === 'recovery') rollK = 1 - easeOut(clamp01(rec / 0.22));
      const wx = lerp(POS.warrior.x, POS.warriorBack.x, rollK);
      const wy = lerp(POS.warrior.y, POS.warriorBack.y, rollK);
      const swing = phase === 'recovery' ? span(rec, 0.22, 0.5) : 0;
      const moving = rollK > 0.02 && rollK < 0.98;
      if (moving) {
        // An afterimage sells the roll at a glance.
        ctx.globalAlpha = 0.3;
        sprites.drawPlayer(ctx, sx(lerp(wx, POS.warrior.x, 0.25)), sy(lerp(wy, POS.warrior.y, 0.25)), 'warrior', 'right', false, frame);
        ctx.globalAlpha = 1;
      }
      sprites.drawPlayer(ctx, sx(wx), sy(wy), 'warrior', moving || swing > 0 ? 'right' : 'down', swing > 0.1 && swing < 0.7, frame, false, false, false, false, false, 0, moving);
      if (swing > 0) {
        drawSlash(ctx, sx(wx) + 14, sy(wy) - 2, 0, swing);
        sparks(ctx, kx - 14, ky - 8, span(rec, 0.3, 0.5), 8, '#ffb85c', 12);
      }

      drawBrazier(ctx, Math.round(BRAZIERS[0].x * TILE_SIZE), Math.round(BRAZIERS[0].y * TILE_SIZE), frame, 1);
      drawBrazier(ctx, Math.round(BRAZIERS[2].x * TILE_SIZE), Math.round(BRAZIERS[2].y * TILE_SIZE), frame, 3);
      drawBrazier(ctx, Math.round(BRAZIERS[3].x * TILE_SIZE), Math.round(BRAZIERS[3].y * TILE_SIZE), frame, 4);

      // ── mage and the slimes ──
      let casting = false;
      let ballX = 0;
      let ballY = 0;
      let ballOn = false;
      let flashA = 0;
      let flashB = 0;
      for (const c of CASTS) {
        if (t >= c.at - 160 && t < c.at + 180) casting = true;
        const target = c.b ? POS.slimeB : POS.slimeA;
        const k = span(t, c.at, c.at + CAST_FLIGHT);
        if (k > 0 && k < 1) {
          ballOn = true;
          ballX = lerp(POS.mage.x + 0.9, target.x - 0.3, k) * TILE_SIZE;
          ballY = lerp(POS.mage.y - 0.7, target.y - 0.5, k) * TILE_SIZE - Math.sin(k * Math.PI) * 4;
        }
        const hit = c.at + CAST_FLIGHT;
        const h = hitOf(t, hit);
        if (h > 0) { if (c.b) flashB = h; else flashA = h; }
        sparks(ctx, target.x * TILE_SIZE, (target.y - 0.4) * TILE_SIZE, span(t, hit, hit + 320), 10, '#ff8a3d', 14);
      }

      const hopB = Math.abs(Math.sin(t * 0.0065 + 1.3)) * 2;
      monster('slime', mx('slime', POS.slimeB.x) + (flashB ? 2 : 0), my('slime', POS.slimeB.y) - Math.round(hopB), 'left', frame, flashB);
      sprites.drawPlayer(ctx, sx(POS.mage.x), sy(POS.mage.y), 'mage', casting ? 'right' : 'down', casting, frame, false, false, false, false, false, 0, false);

      const dieA = span(t, SLIME_A_DIES, SLIME_A_DIES + 600);
      if (t < SLIME_A_DIES) {
        const hopA = Math.abs(Math.sin(t * 0.0065)) * 2;
        monster('slime', mx('slime', POS.slimeA.x) + (flashA ? 2 : 0), my('slime', POS.slimeA.y) - Math.round(hopA), 'left', frame, flashA);
      } else if (dieA < 1) {
        drawDeath(ctx, sprites, mx('slime', POS.slimeA.x), my('slime', POS.slimeA.y), 'slime', 'left', frame, dieA);
      } else if (t >= SLIME_A_BACK) {
        // The next one hops in from the dark corner; by the loop point it is in place.
        const k = easeOut(span(t, SLIME_A_BACK, LOOP - 100));
        const hop = Math.abs(Math.sin(t * 0.0065)) * 2;
        ctx.globalAlpha = clamp01((t - SLIME_A_BACK) / 300);
        sprites.drawMonster(
          ctx, mx('slime', lerp(25.4, POS.slimeA.x, k)), my('slime', lerp(15.8, POS.slimeA.y, k)) - Math.round(hop),
          'slime', 'left', frame,
        );
        ctx.globalAlpha = 1;
      }
      // What it dropped, and the mage collecting it.
      if (t >= SLIME_A_DIES + 300 && t < 8450) {
        const grab = span(t, 8000, 8450);
        const gx = lerp(POS.slimeA.x, POS.mage.x, grab * grab) * TILE_SIZE;
        const gy = lerp(POS.slimeA.y, POS.mage.y, grab * grab) * TILE_SIZE - Math.sin(grab * Math.PI) * 8;
        ctx.globalAlpha = 1 - grab * 0.6;
        sprites.drawLoot(ctx, Math.round(gx - 8), Math.round(gy - 8), 'gold', frame);
        ctx.globalAlpha = 1;
      }
      sparks(ctx, POS.mage.x * TILE_SIZE, POS.mage.y * TILE_SIZE, span(t, 8400, 8700), 6, '#fde68a', 9);
      if (ballOn) sprites.drawProjectile(ctx, Math.round(ballX), Math.round(ballY), 'fireball', frame, 1, 0, 1, 0);

      // ── light ──
      ctx.setTransform(dens, 0, 0, dens, 0, 0);
      light.begin(viewW, viewH, 0.82);
      for (let i = 0; i < TORCH_COLS.length; i++) {
        const tx = TORCH_COLS[i] * TILE_SIZE + 8 - camX;
        const ty = 22 - camY;
        const f = flicker(frame, i + 1);
        light.cut(tx, ty + 14, 68 * f);
        light.glow(tx, ty + 6, 54 * f);
      }
      for (let i = 0; i < BRAZIERS.length; i++) {
        const bx = BRAZIERS[i].x * TILE_SIZE - camX;
        const by = BRAZIERS[i].y * TILE_SIZE - camY;
        const f = flicker(frame, i + 7);
        light.cut(bx, by - 2, 62 * f);
        light.glow(bx, by - 5, 48 * f);
      }
      // The fight itself is plainly lit; the banding only shows where the room falls away.
      light.cut(FOCUS.x * TILE_SIZE - camX, FOCUS.y * TILE_SIZE - camY, 128);
      light.cut(POS.archer.x * TILE_SIZE - camX, (POS.archer.y - 0.8) * TILE_SIZE - camY, 44);
      light.cut(POS.healer.x * TILE_SIZE - camX, (POS.healer.y - 0.8) * TILE_SIZE - camY, 44);
      light.cut(wx * TILE_SIZE - camX, (wy - 0.8) * TILE_SIZE - camY, 46);
      light.cut(kx - camX, ky - 14 - camY, 48);
      light.cut(POS.mage.x * TILE_SIZE - camX, (POS.mage.y - 0.8) * TILE_SIZE - camY, 46);
      light.cut(27.5 * TILE_SIZE - camX, 3.9 * TILE_SIZE - camY, 26);
      light.cut(31.5 * TILE_SIZE - camX, 14.5 * TILE_SIZE - camY, 22);
      if (ballOn) { light.cut(ballX - camX, ballY - camY, 24); light.glow(ballX - camX, ballY - camY, 18); }
      for (const at of HEALS) {
        const k = span(t, at, at + 900);
        if (k > 0 && k < 1) light.cut(POS.healer.x * TILE_SIZE - camX, POS.healer.y * TILE_SIZE - camY, 30 + easeOut(k) * 22);
      }
      if (ptrOn && now) {
        if (rectDirty || isScrolling(now)) {
          const r = canvas.getBoundingClientRect();
          rectL = r.left; rectT = r.top; rectDirty = false;
        }
        const lx = (ptrX - rectL) / scale;
        const ly = (ptrY - rectT) / scale;
        if (lx > -40 && ly > -40 && lx < viewW + 40 && ly < viewH + 40) {
          const f = flicker(frame, 20);
          light.cut(lx, ly, 46 * f);
          light.glow(lx, ly, 26 * f);
        }
      }
      light.apply(ctx);

      // Flames sit above the dark: they are the light.
      ctx.translate(-camX, -camY);
      drawMarker(ctx, Math.round(POS.archer.x * TILE_SIZE), sy(POS.archer.y) - HERO_HEAD_ROOM, CLASS_STATS.archer.color, frame);
      drawMarker(ctx, Math.round(POS.healer.x * TILE_SIZE), sy(POS.healer.y) - HERO_HEAD_ROOM, CLASS_STATS.healer.color, frame + 2);
      drawMarker(ctx, Math.round(wx * TILE_SIZE), sy(wy) - HERO_HEAD_ROOM, CLASS_STATS.warrior.color, frame + 4);
      drawMarker(ctx, Math.round(POS.mage.x * TILE_SIZE), sy(POS.mage.y) - HERO_HEAD_ROOM - 3, CLASS_STATS.mage.color, frame + 6);
      for (let i = 0; i < TORCH_COLS.length; i++) {
        drawTorch(ctx, sprites, TORCH_COLS[i] * TILE_SIZE + 8, 20, frame, i);
        drawEmbers(ctx, TORCH_COLS[i] * TILE_SIZE + 8, 16, t, i);
      }
      for (let i = 0; i < BRAZIERS.length; i++) {
        drawEmbers(ctx, Math.round(BRAZIERS[i].x * TILE_SIZE), Math.round(BRAZIERS[i].y * TILE_SIZE) - 12, t, i + 5);
      }
    };

    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(wrap);
    // Painted stone and monsters arrive after mount: rebake the room, and
    // redraw the still frame if nothing else is going to.
    const offArt = watchArt(() => {
      paintTiles(sprites, tiles, FLOOR, floorLayer, dress);
      if (reduced && viewW) paint(HOLD_AT, 0, 0);
    });

    if (reduced) return () => { ro.disconnect(); offArt(); };

    const screen = watchScreen(wrap, 0);
    const restMs = lowEnd() ? PAINT_MS_LOW : PAINT_MS;
    const onScrollDirty = () => { rectDirty = true; };
    window.addEventListener('scroll', onScrollDirty, { passive: true });
    const fine = window.matchMedia?.('(pointer: fine)').matches ?? false;
    if (fine) {
      window.addEventListener('pointermove', onMove, { passive: true });
      document.documentElement.addEventListener('pointerleave', onLeave);
    }

    let raf = 0;
    let start = 0;
    let prev = 0;
    let acc = 0;
    let frame = 0;
    let lastPaint = 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (!start) { start = now; prev = now; }
      const dt = Math.min(64, now - prev);
      prev = now;
      if (!viewW || !screen.visible() || window.scrollY > fadeAt) return;
      acc += dt;
      while (acc >= ANIM_MS) { acc -= ANIM_MS; frame++; }
      // The room is a full-viewport canvas: thirty paints a second at rest
      // keep the projectiles smooth; while the page scrolls it drops to
      // about nine (the room is sliding away under the dusk veil anyway), so
      // the scroll-linked motion gets the frame.
      if (now - lastPaint < (isScrolling(now) ? PAINT_MS_SCROLL : restMs)) return;
      lastPaint = now;
      paint((now - start) % LOOP, frame, now);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      screen.stop();
      offArt();
      window.removeEventListener('scroll', onScrollDirty);
      window.removeEventListener('pointermove', onMove);
      document.documentElement.removeEventListener('pointerleave', onLeave);
    };
  }, [framed]);

  return (
    <div ref={wrapRef} className={className} aria-hidden>
      <canvas ref={canvasRef} className="lp-hd" style={{ display: 'block' }} />
    </div>
  );
}
