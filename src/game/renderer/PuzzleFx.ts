// ==========================================
// Dungeon Mates — Bulmaca ve zamanlama odaları çizimi
//
// `DungeonRoom.puzzle` (değişmeyen yerleşim) + `GameState.puzzles` (canlı
// durum) → boyalı zeminin üstünde okunur parçalar:
//   zemin katmanı   başlangıç taşı, ödül sandığı, kol, basınç taşları, blok
//                   işaretleri, hafıza karoları, diken delikleri / dikenler,
//                   çöken zemin, kaya hatlarının uyarısı, ışın, rünler
//   nesne katmanı   bloklar, mangallar, aynalar, kristal, alev çarkı, kayalar,
//                   kule ve mermileri, sonuç parıltısı
//
// Karoya bağlı her şey tam karonun üstüne çizilir; sunucu da "üstünde mi"
// sorusunu oyuncunun ayağıyla cevaplar (shared/puzzles.ts → FOOT_DX/DY), yani
// görülen yer ile sayılan yer aynıdır. Zaman fonksiyonları saftır ve sunucuyla
// aynıdır (spikeState, flameArmAngle, boulderX…).
//
// Kare başına hiçbir şey ayrılmaz: ışın noktaları sabit bir tamponda.
// ==========================================

import type { DungeonRoom, GameState, PuzzleLayout, PuzzleState, TileType } from '../../../shared/types';
import {
  TILE_SIZE,
  PUZZLE_ACTIVE,
  PUZZLE_IDLE,
  PUZZLE_WON,
  PUZZLE_FAILED,
  PUZZLE_RUNES,
  PUZZLE_RUNE_COLORS,
  PUZZLE_TIER_COLORS,
  PUZZLE_INTERACT_RADIUS,
  FOOT_DX,
  FOOT_DY,
  FLAME_HALF_WIDTH,
  FLAME_HUB,
  BOULDER_RADIUS,
  BOULDER_FIELDS,
  boulderCount,
  boulderPhase,
  boulderX,
  boulderY,
  collapseHole,
  collapseState,
  courseU,
  flameArmAngle,
  flamePivotX,
  flamePivotY,
  inArea,
  memoryTileX,
  memoryTileY,
  spikeState,
  spikeStripAt,
  traceBeam,
} from '../../../shared/types';
import { drawArenaBrazier } from './ContentSprites';

const T = TILE_SIZE;
const TAU = Math.PI * 2;
const ACCENT = '#5ec8f0';
const ACCENT_HI = '#c8f1ff';
const STONE = '#3b3a45';
const STONE_HI = '#5b5a68';
const STONE_LO = '#24232c';
const DANGER = '#ef4444';
const WARN = '#fb923c';
const BEAM_BUF = new Float32Array(64);
const DASH: number[] = [3, 3];
const NO_DASH: number[] = [];

const px = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string): void => {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
};

function walkable(t: TileType | undefined): boolean {
  return t === 'floor' || t === 'door' || t === 'door_locked' || t === 'water' || t === 'lava' || t === 'chest' || t === 'stairs';
}

/** Ekrana yakın mı (oda dikdörtgeni + pay). */
function roomVisible(l: PuzzleLayout, camX: number, camY: number, viewW: number, viewH: number): boolean {
  const x0 = l.rx * T - camX - T * 2;
  const y0 = l.ry * T - camY - T * 2;
  return x0 < viewW && y0 < viewH && x0 + (l.rw + 4) * T > 0 && y0 + (l.rh + 4) * T > 0;
}

// ---------------------------------------------------------------------------
// Zemin katmanı
// ---------------------------------------------------------------------------

export function renderPuzzleGround(
  ctx: CanvasRenderingContext2D, state: GameState, camX: number, camY: number,
  viewW: number, viewH: number, frame: number, localPlayerId: string,
): void {
  const puzzles = state.puzzles;
  if (!puzzles) return;
  const rooms = state.dungeon.rooms;
  const tiles = state.dungeon.tiles;
  const local = state.players[localPlayerId];
  for (let i = 0; i < rooms.length; i++) {
    const room = rooms[i];
    const l = room.puzzle;
    const s = puzzles[room.id];
    if (!l || !s) continue;
    if (!roomVisible(l, camX, camY, viewW, viewH)) continue;
    const e = s.status === PUZZLE_ACTIVE ? state.tick - s.t0 : 0;
    switch (l.kind) {
      case 'plates': drawPlates(ctx, l, s, camX, camY, frame); break;
      case 'blocks': drawBlockTargets(ctx, l, s, camX, camY, frame); break;
      case 'braziers': drawBrazierRunes(ctx, l, s, camX, camY, frame); break;
      case 'mirror': drawBeam(ctx, l, s, camX, camY, frame); break;
      case 'memory': drawMemory(ctx, l, s, camX, camY, frame); break;
      case 'spikes': drawSpikes(ctx, l, s, tiles, e, camX, camY, frame); break;
      case 'collapse': drawCollapse(ctx, l, s, tiles, e, camX, camY, frame); break;
      case 'boulders': drawBoulderLanes(ctx, l, s, e, camX, camY, frame); break;
      case 'flames': drawFlameGuide(ctx, l, s, camX, camY); break;
      default: break;
    }
    drawStartStone(ctx, l, s, camX, camY, frame);
    if (l.gx >= 0) drawLever(ctx, l, s, camX, camY, frame);
    drawChest(ctx, l, s, camX, camY, frame);
    // R ipucu: boştaki odanın taşına ya da bir parçaya yakınken.
    if (local?.alive) drawPrompt(ctx, room, l, s, local.position.x + FOOT_DX, local.position.y + FOOT_DY, camX, camY, frame);
  }
}

// ---------------------------------------------------------------------------
// Nesne katmanı
// ---------------------------------------------------------------------------

export function renderPuzzleObjects(
  ctx: CanvasRenderingContext2D, state: GameState, camX: number, camY: number,
  viewW: number, viewH: number, frame: number,
): void {
  const puzzles = state.puzzles;
  if (!puzzles) return;
  const rooms = state.dungeon.rooms;
  for (let i = 0; i < rooms.length; i++) {
    const room = rooms[i];
    const l = room.puzzle;
    const s = puzzles[room.id];
    if (!l || !s) continue;
    if (!roomVisible(l, camX, camY, viewW, viewH)) continue;
    const e = s.status === PUZZLE_ACTIVE ? state.tick - s.t0 : 0;
    switch (l.kind) {
      case 'blocks': drawBlocks(ctx, l, s, camX, camY); break;
      case 'braziers': drawBraziers(ctx, l, s, camX, camY, frame); break;
      case 'mirror': drawMirrors(ctx, l, s, camX, camY, frame); break;
      case 'flames': drawFlames(ctx, l, s, e, camX, camY, frame); break;
      case 'boulders': drawBoulders(ctx, l, s, e, camX, camY); break;
      case 'turret': drawTurret(ctx, l, s, camX, camY, frame); break;
      default: break;
    }
    if (s.status === PUZZLE_WON || s.status === PUZZLE_FAILED) drawResult(ctx, l, s, state.tick, camX, camY);
  }
}

// ---------------------------------------------------------------------------
// Ortak parçalar
// ---------------------------------------------------------------------------

function drawStartStone(ctx: CanvasRenderingContext2D, l: PuzzleLayout, s: PuzzleState, camX: number, camY: number, frame: number): void {
  const x = Math.floor(l.sx * T - camX);
  const y = Math.floor(l.sy * T - camY);
  const idle = s.status === PUZZLE_IDLE;
  px(ctx, x + 1, y + 2, 14, 13, STONE_LO);
  px(ctx, x + 1, y + 1, 14, 12, STONE);
  px(ctx, x + 1, y + 1, 14, 1, STONE_HI);
  const glow = idle ? 0.55 + Math.sin(frame * 0.18) * 0.3 : s.status === PUZZLE_ACTIVE ? 0.5 : 0.2;
  ctx.globalAlpha = glow;
  ctx.strokeStyle = idle ? ACCENT_HI : ACCENT;
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 3.5, y + 3.5, 9, 7);
  // Rün: içte küçük bir elmas.
  px(ctx, x + 7, y + 5, 2, 1, ACCENT_HI);
  px(ctx, x + 6, y + 6, 4, 2, ACCENT_HI);
  px(ctx, x + 7, y + 8, 2, 1, ACCENT_HI);
  ctx.globalAlpha = 1;
  if (idle) {
    // Davet halkası.
    const r = 8 + ((frame >> 1) % 10);
    ctx.globalAlpha = 0.35 * (1 - ((frame >> 1) % 10) / 10);
    ctx.strokeStyle = ACCENT;
    ctx.beginPath();
    ctx.arc(x + 8, y + 7, r, 0, TAU);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
}

function drawLever(ctx: CanvasRenderingContext2D, l: PuzzleLayout, s: PuzzleState, camX: number, camY: number, frame: number): void {
  const x = Math.floor(l.gx * T - camX);
  const y = Math.floor(l.gy * T - camY);
  const active = s.status === PUZZLE_ACTIVE;
  const pulled = s.status === PUZZLE_WON;
  if (active) {
    ctx.globalAlpha = 0.25 + Math.sin(frame * 0.3) * 0.12;
    px(ctx, x, y, T, T, '#facc15');
    ctx.globalAlpha = 1;
  }
  px(ctx, x + 4, y + 11, 8, 4, STONE_LO);
  px(ctx, x + 4, y + 10, 8, 3, STONE_HI);
  // Kol: çekilince yatık.
  if (pulled) {
    px(ctx, x + 8, y + 9, 6, 2, '#a16207');
    px(ctx, x + 13, y + 8, 2, 3, '#fde047');
  } else {
    px(ctx, x + 7, y + 3, 2, 8, '#a16207');
    px(ctx, x + 6, y + 2, 4, 3, active ? '#fde047' : '#ca8a04');
  }
}

function drawChest(ctx: CanvasRenderingContext2D, l: PuzzleLayout, s: PuzzleState, camX: number, camY: number, frame: number): void {
  const x = Math.floor(l.cx * T - camX);
  const y = Math.floor(l.cy * T - camY);
  ctx.globalAlpha = 0.35;
  px(ctx, x + 2, y + 13, 12, 2, '#000000');
  ctx.globalAlpha = 1;
  if (s.status === PUZZLE_FAILED) {
    px(ctx, x + 2, y + 6, 12, 8, '#3f3f46');
    px(ctx, x + 2, y + 4, 12, 3, '#52525b');
    // Zincir çarpısı.
    for (let k = 0; k < 10; k += 2) {
      px(ctx, x + 3 + k, y + 4 + k * 0.9, 2, 1, '#9ca3af');
      px(ctx, x + 12 - k, y + 4 + k * 0.9, 2, 1, '#9ca3af');
    }
    return;
  }
  const won = s.status === PUZZLE_WON;
  const tier = PUZZLE_TIER_COLORS[s.tier] ?? PUZZLE_TIER_COLORS[0];
  if (!won) {
    const g = 0.18 + Math.sin(frame * 0.15) * 0.08;
    ctx.globalAlpha = g;
    px(ctx, x - 1, y + 2, T + 2, T - 1, '#facc15');
    ctx.globalAlpha = 1;
  }
  // Gövde.
  px(ctx, x + 2, y + 7, 12, 7, '#7c4a1e');
  px(ctx, x + 2, y + 7, 12, 1, '#a1632a');
  px(ctx, x + 2, y + 10, 12, 1, '#e0a83a');
  if (won) {
    // Açık kapak ve ışık.
    px(ctx, x + 2, y + 3, 12, 3, '#5e3614');
    px(ctx, x + 3, y + 6, 10, 1, tier);
    ctx.globalAlpha = 0.5;
    px(ctx, x + 4, y, 8, 6, tier);
    ctx.globalAlpha = 1;
  } else {
    px(ctx, x + 2, y + 4, 12, 3, '#8f5524');
    px(ctx, x + 2, y + 4, 12, 1, '#b97a3a');
    px(ctx, x + 7, y + 8, 2, 3, '#fde047');
  }
}

function nearTile(fx: number, fy: number, x: number, y: number): boolean {
  const dx = fx - (x + 0.5);
  const dy = fy - (y + 0.5);
  return dx * dx + dy * dy <= PUZZLE_INTERACT_RADIUS * PUZZLE_INTERACT_RADIUS;
}

function drawPrompt(
  ctx: CanvasRenderingContext2D, room: DungeonRoom, l: PuzzleLayout, s: PuzzleState,
  fx: number, fy: number, camX: number, camY: number, frame: number,
): void {
  if (s.status === PUZZLE_WON || s.status === PUZZLE_FAILED) return;
  if (Math.floor(fx) < room.x || Math.floor(fy) < room.y || Math.floor(fx) >= room.x + room.width || Math.floor(fy) >= room.y + room.height) return;
  let tx = -1;
  let ty = -1;
  if (s.status === PUZZLE_IDLE && nearTile(fx, fy, l.sx, l.sy)) { tx = l.sx; ty = l.sy; }
  if (s.status === PUZZLE_ACTIVE && l.kind === 'blocks' && nearTile(fx, fy, l.sx, l.sy)) { tx = l.sx; ty = l.sy; }
  if (l.kind === 'braziers' || l.kind === 'mirror') {
    const pts = l.pts ?? [];
    for (let i = 0; i < pts.length; i += 2) {
      if (l.kind === 'braziers' && (s.mask & (1 << (i >> 1)))) continue;
      if (nearTile(fx, fy, pts[i], pts[i + 1])) { tx = pts[i]; ty = pts[i + 1]; break; }
    }
  }
  if (tx < 0) return;
  const sx = Math.floor(tx * T - camX);
  const sy = Math.floor(ty * T - camY);
  const bob = Math.floor(Math.sin(frame * 0.25) * 1.5);
  ctx.globalAlpha = 0.75 + Math.sin(frame * 0.3) * 0.2;
  ctx.strokeStyle = ACCENT_HI;
  ctx.lineWidth = 1;
  ctx.strokeRect(sx - 1.5, sy - 1.5, T + 3, T + 3);
  ctx.globalAlpha = 1;
  // [item-art] Key cap with a smooth letter (no pixel font): reads at any zoom.
  const kx = sx + T / 2;
  const ky = sy - 6 + bob;
  ctx.fillStyle = 'rgba(12, 10, 8, 0.82)';
  ctx.beginPath();
  ctx.roundRect(kx - 5, ky - 5, 10, 10, 2.5);
  ctx.fill();
  ctx.strokeStyle = ACCENT_HI;
  ctx.lineWidth = 0.9;
  ctx.stroke();
  ctx.fillStyle = ACCENT_HI;
  ctx.font = KEY_FONT;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('R', kx, ky + 0.5);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
}

const KEY_FONT = '700 7.5px Nunito, system-ui, sans-serif';

// ---------------------------------------------------------------------------
// Bulmaca türleri
// ---------------------------------------------------------------------------

function drawPlates(ctx: CanvasRenderingContext2D, l: PuzzleLayout, s: PuzzleState, camX: number, camY: number, frame: number): void {
  const pts = l.pts ?? [];
  const active = s.status === PUZZLE_ACTIVE;
  const n = active || s.status === PUZZLE_WON ? s.need : pts.length / 2;
  for (let i = 0; i < pts.length / 2; i++) {
    const x = Math.floor(pts[i * 2] * T - camX);
    const y = Math.floor(pts[i * 2 + 1] * T - camY);
    const used = i < n;
    const lit = s.status === PUZZLE_WON || (active && (s.mask & (1 << i)) !== 0);
    px(ctx, x + 1, y + 1, 14, 14, STONE_LO);
    px(ctx, x + 2, y + 2, 12, 11, used ? STONE_HI : STONE);
    px(ctx, x + 2, y + 12, 12, 2, STONE_LO);
    if (!used) continue;
    if (lit) {
      ctx.globalAlpha = 0.85;
      px(ctx, x + 3, y + 3, 10, 9, ACCENT);
      ctx.globalAlpha = 0.35;
      px(ctx, x - 1, y - 1, T + 2, T + 2, ACCENT_HI);
      ctx.globalAlpha = 1;
      px(ctx, x + 6, y + 6, 4, 3, ACCENT_HI);
    } else {
      // Boş taş: parlak çerçeve + çökük orta + ayak izi; loş zeminde de seçilsin.
      ctx.globalAlpha = active ? 0.8 + Math.sin(frame * 0.2 + i) * 0.2 : 0.75;
      ctx.strokeStyle = ACCENT;
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 2.5, y + 2.5, 11, 10);
      ctx.globalAlpha = 1;
      px(ctx, x + 4, y + 4, 8, 7, STONE_LO);
      px(ctx, x + 6, y + 5, 2, 3, ACCENT);
      px(ctx, x + 9, y + 7, 2, 3, ACCENT);
    }
  }
  // Taşlar arası ince ışık hattı: hangilerinin birlikte basılacağı görünsün.
  if (active && n >= 2) {
    ctx.globalAlpha = 0.25;
    ctx.strokeStyle = ACCENT;
    ctx.setLineDash(DASH);
    ctx.lineDashOffset = -frame * 0.4;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const cx = pts[i * 2] * T + 8 - camX;
      const cy = pts[i * 2 + 1] * T + 8 - camY;
      if (i === 0) ctx.moveTo(cx, cy); else ctx.lineTo(cx, cy);
    }
    ctx.closePath();
    ctx.stroke();
    ctx.setLineDash(NO_DASH);
    ctx.globalAlpha = 1;
  }
}

function drawBlockTargets(ctx: CanvasRenderingContext2D, l: PuzzleLayout, s: PuzzleState, camX: number, camY: number, frame: number): void {
  const t = l.pts ?? [];
  const b = s.blocks ?? [];
  for (let i = 0; i < t.length; i += 2) {
    const x = Math.floor(t[i] * T - camX);
    const y = Math.floor(t[i + 1] * T - camY);
    const filled = (b[0] === t[i] && b[1] === t[i + 1]) || (b[2] === t[i] && b[3] === t[i + 1]);
    ctx.globalAlpha = filled ? 0.9 : 0.55 + Math.sin(frame * 0.2 + i) * 0.2;
    ctx.strokeStyle = filled ? '#fde047' : '#facc15';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 1.5, y + 1.5, 13, 13);
    // Köşe çentikleri.
    px(ctx, x + 1, y + 1, 3, 1, '#fde047');
    px(ctx, x + 12, y + 14, 3, 1, '#fde047');
    px(ctx, x + 1, y + 14, 3, 1, '#fde047');
    px(ctx, x + 12, y + 1, 3, 1, '#fde047');
    ctx.globalAlpha = 1;
  }
}

function drawBlocks(ctx: CanvasRenderingContext2D, l: PuzzleLayout, s: PuzzleState, camX: number, camY: number): void {
  const b = s.blocks ?? [];
  const t = l.pts ?? [];
  for (let k = 0; k < b.length; k += 2) {
    const x = Math.floor(b[k] * T - camX);
    const y = Math.floor(b[k + 1] * T - camY);
    const onTarget = (t[0] === b[k] && t[1] === b[k + 1]) || (t[2] === b[k] && t[3] === b[k + 1]);
    ctx.globalAlpha = 0.4;
    px(ctx, x + 1, y + 13, 15, 3, '#000000');
    ctx.globalAlpha = 1;
    px(ctx, x + 1, y, 14, 14, '#6b6577');
    px(ctx, x + 1, y, 14, 2, '#9a93a8');
    px(ctx, x + 1, y + 11, 14, 3, '#4a4555');
    px(ctx, x + 1, y, 1, 14, '#857e93');
    px(ctx, x + 14, y, 1, 14, '#3d3947');
    // Taş çizgileri ve rün.
    px(ctx, x + 4, y + 5, 8, 1, '#4a4555');
    px(ctx, x + 7, y + 3, 1, 7, '#4a4555');
    if (onTarget) {
      px(ctx, x + 5, y + 4, 6, 1, '#fde047');
      px(ctx, x + 7, y + 3, 2, 7, '#fde047');
    }
  }
}

function drawRune(ctx: CanvasRenderingContext2D, rune: number, x: number, y: number, scale: number, color: string): void {
  const rows = PUZZLE_RUNES[rune] ?? PUZZLE_RUNES[0];
  ctx.fillStyle = color;
  for (let r = 0; r < 5; r++) {
    const row = rows[r];
    for (let c = 0; c < 5; c++) if (row.charCodeAt(c) === 88) ctx.fillRect(x + c * scale, y + r * scale, scale, scale);
  }
}

/** Mangalların önündeki rünler ve ortadaki yazıt. */
function drawBrazierRunes(ctx: CanvasRenderingContext2D, l: PuzzleLayout, s: PuzzleState, camX: number, camY: number, frame: number): void {
  const pts = l.pts ?? [];
  const runes = l.aux ?? [];
  const order = l.order ?? [];
  // Yazıt: alanın ortasındaki karo, üstünde rün sırası.
  const stx = l.ax + Math.floor(l.aw / 2);
  const sty = l.ay + Math.floor(l.ah / 2);
  const x = Math.floor(stx * T - camX);
  const y = Math.floor(sty * T - camY);
  px(ctx, x + 3, y + 3, 10, 12, STONE_LO);
  px(ctx, x + 3, y + 2, 10, 11, '#6b6577');
  px(ctx, x + 3, y + 2, 10, 1, '#9a93a8');
  const n = order.length;
  const w = n * 12 + 4;
  const bx = x + 8 - Math.floor(w / 2);
  const by = y - 12;
  ctx.globalAlpha = 0.82;
  px(ctx, bx, by, w, 14, '#0b0910');
  ctx.globalAlpha = 1;
  ctx.strokeStyle = '#6b6577';
  ctx.lineWidth = 1;
  ctx.strokeRect(bx + 0.5, by + 0.5, w - 1, 13);
  for (let k = 0; k < n; k++) {
    const idx = order[k];
    const done = s.status === PUZZLE_WON || (s.status === PUZZLE_ACTIVE && k < s.prog);
    const next = s.status === PUZZLE_ACTIVE && k === s.prog;
    const color = done ? '#4b5563' : PUZZLE_RUNE_COLORS[runes[idx]] ?? '#ffffff';
    drawRune(ctx, runes[idx], bx + 3 + k * 12, by + 2, 2, color);
    if (next) {
      ctx.globalAlpha = 0.6 + Math.sin(frame * 0.3) * 0.3;
      px(ctx, bx + 3 + k * 12, by + 12, 10, 1, '#ffffff');
      ctx.globalAlpha = 1;
    }
  }
  // Her mangalın önünde kendi rünü.
  for (let i = 0; i < pts.length; i += 2) {
    const rx = Math.floor(pts[i] * T - camX);
    const ry = Math.floor(pts[i + 1] * T - camY);
    const lit = (s.mask & (1 << (i >> 1))) !== 0 || s.status === PUZZLE_WON;
    const rune = runes[i >> 1];
    ctx.globalAlpha = 0.85;
    px(ctx, rx + 2, ry + 15, 12, 12, '#0b0910');
    ctx.globalAlpha = 1;
    drawRune(ctx, rune, rx + 3, ry + 16, 2, lit ? '#4b5563' : PUZZLE_RUNE_COLORS[rune]);
  }
}

function drawBraziers(ctx: CanvasRenderingContext2D, l: PuzzleLayout, s: PuzzleState, camX: number, camY: number, frame: number): void {
  const pts = l.pts ?? [];
  for (let i = 0; i < pts.length; i += 2) {
    const x = Math.floor(pts[i] * T - camX);
    const y = Math.floor(pts[i + 1] * T - camY);
    const lit = (s.mask & (1 << (i >> 1))) !== 0 || s.status === PUZZLE_WON;
    drawArenaBrazier(ctx, x, y, frame + i * 3, lit ? 1 : 0);
  }
}

function drawBeam(ctx: CanvasRenderingContext2D, l: PuzzleLayout, s: PuzzleState, camX: number, camY: number, frame: number): void {
  const b = l.beam;
  if (!b) return;
  const n = traceBeam(l, s.mask, BEAM_BUF);
  const won = s.status === PUZZLE_WON;
  const lit = s.status === PUZZLE_ACTIVE || won;
  // Dış hale + çekirdek.
  for (let pass = 0; pass < 2; pass++) {
    ctx.globalAlpha = lit ? (pass === 0 ? 0.25 : 0.95) : (pass === 0 ? 0.08 : 0.3);
    ctx.strokeStyle = pass === 0 ? '#fde68a' : '#fffbeb';
    ctx.lineWidth = pass === 0 ? 4 + Math.sin(frame * 0.4) : 1;
    ctx.beginPath();
    for (let k = 0; k < n; k++) {
      const x = BEAM_BUF[k * 2] * T - camX;
      const y = BEAM_BUF[k * 2 + 1] * T - camY;
      if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.lineWidth = 1;
  // Yayıcı: duvar gözü.
  const ex = Math.floor(b[0] * T - camX);
  const ey = Math.floor(b[1] * T - camY);
  px(ctx, ex + 2, ey + 2, 12, 12, STONE_LO);
  px(ctx, ex + 3, ey + 3, 10, 10, '#6b6577');
  px(ctx, ex + 6, ey + 6, 4, 4, lit ? '#fde68a' : '#78716c');
  // Kristal.
  const cx = Math.floor(b[3] * T - camX);
  const cy = Math.floor(b[4] * T - camY);
  const glow = won ? 0.7 + Math.sin(frame * 0.3) * 0.2 : 0.2;
  ctx.globalAlpha = glow;
  px(ctx, cx - 2, cy - 2, T + 4, T + 4, '#a5f3fc');
  ctx.globalAlpha = 1;
  px(ctx, cx + 7, cy + 1, 2, 2, '#e0f2fe');
  px(ctx, cx + 5, cy + 3, 6, 4, '#67e8f9');
  px(ctx, cx + 4, cy + 7, 8, 3, '#22d3ee');
  px(ctx, cx + 5, cy + 10, 6, 2, '#0891b2');
  px(ctx, cx + 7, cy + 12, 2, 2, '#0e7490');
  px(ctx, cx + 6, cy + 4, 1, 4, '#ecfeff');
}

function drawMirrors(ctx: CanvasRenderingContext2D, l: PuzzleLayout, s: PuzzleState, camX: number, camY: number, frame: number): void {
  const pts = l.pts ?? [];
  for (let i = 0; i < pts.length; i += 2) {
    const x = Math.floor(pts[i] * T - camX);
    const y = Math.floor(pts[i + 1] * T - camY);
    const slash = ((s.mask >> (i >> 1)) & 1) === 0;
    ctx.globalAlpha = 0.4;
    px(ctx, x + 2, y + 12, 12, 3, '#000000');
    ctx.globalAlpha = 1;
    px(ctx, x + 3, y + 11, 10, 3, STONE_HI);
    px(ctx, x + 3, y + 11, 10, 1, '#9a93a8');
    // Ayna: iki piksel kalın çapraz çubuk, '/' ya da '\'.
    for (let k = 0; k < 11; k++) {
      const mx = slash ? x + 2 + k : x + 13 - k;
      const my = y + 12 - k;
      px(ctx, mx, my, 2, 1, '#e5e7eb');
      px(ctx, mx, my - 1, 1, 1, '#94a3b8');
    }
    if (s.status === PUZZLE_ACTIVE) {
      ctx.globalAlpha = 0.3 + Math.sin(frame * 0.2 + i) * 0.15;
      ctx.strokeStyle = ACCENT;
      ctx.strokeRect(x + 0.5, y + 0.5, T - 1, T - 1);
      ctx.globalAlpha = 1;
    }
  }
}

function drawMemory(ctx: CanvasRenderingContext2D, l: PuzzleLayout, s: PuzzleState, camX: number, camY: number, frame: number): void {
  const g = l.grid;
  if (!g) return;
  const count = g[2] * g[3];
  const input = s.status === PUZZLE_ACTIVE && s.stage === 1;
  for (let i = 0; i < count; i++) {
    const x = Math.floor(memoryTileX(l, i) * T - camX);
    const y = Math.floor(memoryTileY(l, i) * T - camY);
    const lit = s.lit === i && s.status === PUZZLE_ACTIVE;
    px(ctx, x, y + 1, 16, 15, STONE_LO);
    px(ctx, x + 1, y + 1, 14, 13, lit ? '#fde047' : s.status === PUZZLE_WON ? '#365314' : '#4b4a58');
    px(ctx, x + 1, y + 1, 14, 1, lit ? '#fef9c3' : STONE_HI);
    if (lit) {
      ctx.globalAlpha = 0.45;
      px(ctx, x - 2, y - 2, T + 4, T + 4, '#fde047');
      ctx.globalAlpha = 1;
    } else if (input) {
      ctx.globalAlpha = 0.45 + Math.sin(frame * 0.18) * 0.2;
      ctx.strokeStyle = '#fde68a';
      ctx.strokeRect(x + 2.5, y + 2.5, 10, 10);
      ctx.globalAlpha = 1;
    }
  }
  // İlerleme: ızgaranın üstünde nokta sırası.
  if (s.status === PUZZLE_ACTIVE) {
    const n = g[5];
    const w = n * 5;
    const bx = Math.floor(g[0] * T + ((g[2] - 1) * g[4] * T + T) / 2 - w / 2 - camX);
    const by = Math.floor(g[1] * T - camY) - 7;
    for (let k = 0; k < n; k++) px(ctx, bx + k * 5, by, 3, 3, k < s.prog ? '#fde047' : '#3f3f46');
  }
}

// ---------------------------------------------------------------------------
// Zamanlama türleri
// ---------------------------------------------------------------------------

function drawSpikes(
  ctx: CanvasRenderingContext2D, l: PuzzleLayout, s: PuzzleState, tiles: TileType[][],
  e: number, camX: number, camY: number, frame: number,
): void {
  const strips = l.strips ?? [];
  const active = s.status === PUZZLE_ACTIVE;
  for (let y = l.ry; y < l.ry + l.rh; y++) {
    for (let x = l.rx; x < l.rx + l.rw; x++) {
      if (!walkable(tiles[y]?.[x])) continue;
      const i = spikeStripAt(l, courseU(l, x, y));
      if (i < 0) continue;
      const st = active ? spikeState(l, i, e) : 0;
      const sx = Math.floor(x * T - camX);
      const sy = Math.floor(y * T - camY);
      if (st === 1) {
        ctx.globalAlpha = 0.22 + ((frame >> 1) % 2) * 0.16;
        px(ctx, sx, sy, T, T, WARN);
        ctx.globalAlpha = 1;
      } else if (st === 2) {
        ctx.globalAlpha = 0.3;
        px(ctx, sx, sy, T, T, DANGER);
        ctx.globalAlpha = 1;
      }
      // Dört delik ya da dört diken.
      for (let k = 0; k < 4; k++) {
        const hx = sx + 2 + (k % 2) * 8;
        const hy = sy + 3 + (k >> 1) * 7;
        if (st === 2) {
          px(ctx, hx + 1, hy - 3, 2, 5, '#d1d5db');
          px(ctx, hx + 1, hy - 3, 1, 5, '#f9fafb');
          px(ctx, hx + 2, hy - 4, 1, 1, '#ffffff');
          px(ctx, hx, hy + 2, 4, 1, '#4b5563');
        } else {
          px(ctx, hx, hy, 4, 2, '#111016');
          px(ctx, hx, hy + 2, 4, 1, STONE_HI);
          if (st === 1) px(ctx, hx + 1, hy, 2, 1, '#9ca3af');
        }
      }
    }
  }
}

function drawCollapse(
  ctx: CanvasRenderingContext2D, l: PuzzleLayout, s: PuzzleState, tiles: TileType[][],
  e: number, camX: number, camY: number, frame: number,
): void {
  const active = s.status === PUZZLE_ACTIVE;
  for (let y = l.ry; y < l.ry + l.rh; y++) {
    for (let x = l.rx; x < l.rx + l.rw; x++) {
      if (!walkable(tiles[y]?.[x])) continue;
      const hole = inArea(l, x, y) && collapseHole(l, x, y);
      const st = active ? collapseState(l, courseU(l, x, y), e) : 0;
      if (!hole && st === 0) continue;
      const sx = Math.floor(x * T - camX);
      const sy = Math.floor(y * T - camY);
      if ((hole && active) || st === 2) {
        px(ctx, sx, sy, T, T, '#050407');
        px(ctx, sx, sy, T, 2, '#2a2833');
        px(ctx, sx + 2, sy + 4, 12, 9, '#000000');
        continue;
      }
      // Çatlak (boştayken delikler de çatlak olarak görünür).
      const shake = st === 1 ? ((frame >> 1) % 2) : 0;
      ctx.globalAlpha = st === 1 ? 0.35 : 0.2;
      px(ctx, sx, sy, T, T, st === 1 ? WARN : '#000000');
      ctx.globalAlpha = 1;
      px(ctx, sx + 3 + shake, sy + 4, 5, 1, '#111016');
      px(ctx, sx + 7 + shake, sy + 5, 1, 4, '#111016');
      px(ctx, sx + 8 + shake, sy + 9, 5, 1, '#111016');
      px(ctx, sx + 4 + shake, sy + 10, 1, 3, '#111016');
    }
  }
}

function drawBoulderLanes(
  ctx: CanvasRenderingContext2D, l: PuzzleLayout, s: PuzzleState, e: number, camX: number, camY: number, frame: number,
): void {
  if (s.status !== PUZZLE_ACTIVE) return;
  const r = l.rolls;
  if (!r) return;
  const n = boulderCount(l);
  for (let i = 0; i < n; i++) {
    const ph = boulderPhase(l, i, e);
    if (ph < 0 || ph > 1) continue;
    const horizontal = r[i * BOULDER_FIELDS + 1] === 0;
    const lane = r[i * BOULDER_FIELDS + 2];
    const dir = r[i * BOULDER_FIELDS + 3];
    const x = Math.floor((horizontal ? l.rx : lane) * T - camX);
    const y = Math.floor((horizontal ? lane : l.ry) * T - camY);
    const w = horizontal ? l.rw * T : T;
    const h = horizontal ? T : l.rh * T;
    ctx.globalAlpha = 0.12 + ph * 0.25;
    px(ctx, x, y, w, h, DANGER);
    ctx.globalAlpha = 0.5 + ph * 0.4;
    ctx.strokeStyle = ph > 0.75 ? '#fecaca' : DANGER;
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    // Yön okları, kayanın geleceği uçtan ilerler.
    const count = Math.floor((horizontal ? l.rw : l.rh) / 2);
    const shift = (frame >> 1) % 4;
    ctx.fillStyle = '#fee2e2';
    for (let k = 0; k < count; k++) {
      const along = (k * 2 + 0.5) * T + (dir > 0 ? shift : -shift);
      const cx = horizontal ? x + (dir > 0 ? along : w - along) : x + 8;
      const cy = horizontal ? y + 8 : y + (dir > 0 ? along : h - along);
      const ax = horizontal ? dir : 0;
      const ay = horizontal ? 0 : dir;
      ctx.fillRect(cx + ax * 2 - 1, cy + ay * 2 - 1, 2, 2);
      ctx.fillRect(cx - 1 - ay * 2, cy - 1 - ax * 2, 2, 2);
      ctx.fillRect(cx - 1 + ay * 2, cy - 1 + ax * 2, 2, 2);
    }
    ctx.globalAlpha = 1;
  }
}

function drawBoulders(
  ctx: CanvasRenderingContext2D, l: PuzzleLayout, s: PuzzleState, e: number, camX: number, camY: number,
): void {
  if (s.status !== PUZZLE_ACTIVE) return;
  const n = boulderCount(l);
  const rad = BOULDER_RADIUS * T + 1;
  for (let i = 0; i < n; i++) {
    if (boulderPhase(l, i, e) !== 2) continue;
    const cx = boulderX(l, i, e) * T - camX;
    const cy = boulderY(l, i, e) * T - camY;
    ctx.globalAlpha = 0.4;
    ctx.fillStyle = '#000000';
    ctx.beginPath();
    ctx.ellipse(cx, cy + rad * 0.8, rad, rad * 0.4, 0, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#6b5f52';
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#8c7f6f';
    ctx.beginPath();
    ctx.arc(cx - 2, cy - 2, rad * 0.6, 0, TAU);
    ctx.fill();
    // Dönme çizgisi.
    const a = (e + i * 7) * 0.5;
    ctx.strokeStyle = '#3f372f';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * rad * 0.8, cy + Math.sin(a) * rad * 0.8);
    ctx.lineTo(cx - Math.cos(a) * rad * 0.8, cy - Math.sin(a) * rad * 0.8);
    ctx.stroke();
  }
}

/** Boştayken alev kollarının yolu: sönük bir halka ve göbek. */
function drawFlameGuide(ctx: CanvasRenderingContext2D, l: PuzzleLayout, s: PuzzleState, camX: number, camY: number): void {
  if (s.status === PUZZLE_ACTIVE) return;
  const cx = flamePivotX(l) * T - camX;
  const cy = flamePivotY(l) * T - camY;
  ctx.globalAlpha = 0.18;
  ctx.strokeStyle = WARN;
  ctx.setLineDash(DASH);
  ctx.beginPath();
  ctx.arc(cx, cy, Math.min(l.armLen ?? 4, Math.max(l.aw, l.ah) / 2) * T, 0, TAU);
  ctx.stroke();
  ctx.setLineDash(NO_DASH);
  ctx.globalAlpha = 1;
}

function drawFlames(
  ctx: CanvasRenderingContext2D, l: PuzzleLayout, s: PuzzleState, e: number, camX: number, camY: number, frame: number,
): void {
  const cx = flamePivotX(l) * T - camX;
  const cy = flamePivotY(l) * T - camY;
  const len = (l.armLen ?? 4) * T;
  const arms = l.arms ?? 2;
  const active = s.status === PUZZLE_ACTIVE;
  const half = FLAME_HALF_WIDTH * T;
  for (let k = 0; k < arms; k++) {
    const a = flameArmAngle(l, k, e);
    const ux = Math.cos(a);
    const uy = Math.sin(a);
    const x0 = cx + ux * FLAME_HUB * T;
    const y0 = cy + uy * FLAME_HUB * T;
    const x1 = cx + ux * len;
    const y1 = cy + uy * len;
    if (!active) {
      // Sönük boru: kolun nerede başlayacağını gösterir.
      ctx.globalAlpha = 0.5;
      ctx.strokeStyle = '#44403c';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(cx + ux * T * 1.6, cy + uy * T * 1.6);
      ctx.stroke();
      ctx.globalAlpha = 1;
      continue;
    }
    const flick = 0.85 + Math.sin(frame * 0.7 + k) * 0.15;
    ctx.globalAlpha = 0.28;
    ctx.strokeStyle = '#f97316';
    ctx.lineWidth = half * 2 + 4;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
    ctx.globalAlpha = 0.9 * flick;
    ctx.strokeStyle = '#fb923c';
    ctx.lineWidth = half * 2;
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = '#fde68a';
    ctx.lineWidth = 2;
    ctx.stroke();
    // Dönüş yönünde önde uyarı izi.
    const lead = a + 0.32;
    ctx.globalAlpha = 0.18;
    ctx.strokeStyle = DANGER;
    ctx.lineWidth = 1;
    ctx.setLineDash(DASH);
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(lead) * FLAME_HUB * T, cy + Math.sin(lead) * FLAME_HUB * T);
    ctx.lineTo(cx + Math.cos(lead) * len, cy + Math.sin(lead) * len);
    ctx.stroke();
    ctx.setLineDash(NO_DASH);
    ctx.globalAlpha = 1;
  }
  ctx.lineWidth = 1;
  // Göbek.
  ctx.fillStyle = '#292524';
  ctx.beginPath();
  ctx.arc(cx, cy, FLAME_HUB * T, 0, TAU);
  ctx.fill();
  ctx.fillStyle = active ? '#f97316' : '#57534e';
  ctx.beginPath();
  ctx.arc(cx, cy, FLAME_HUB * T * 0.5, 0, TAU);
  ctx.fill();
}

function drawTurret(ctx: CanvasRenderingContext2D, l: PuzzleLayout, s: PuzzleState, camX: number, camY: number, frame: number): void {
  const cx = flamePivotX(l) * T - camX;
  const cy = flamePivotY(l) * T - camY;
  const active = s.status === PUZZLE_ACTIVE;
  const charge = s.charge ?? 0;
  // Nişan çizgisi: şarj dolarken uzar.
  if (active && charge > 0) {
    const a = s.aim ?? 0;
    const len = (2 + charge * 6) * T;
    ctx.globalAlpha = 0.25 + charge * 0.5;
    ctx.strokeStyle = charge > 0.8 ? '#f5d0fe' : '#c084fc';
    ctx.lineWidth = 1;
    ctx.setLineDash(DASH);
    ctx.lineDashOffset = -frame;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len);
    ctx.stroke();
    ctx.setLineDash(NO_DASH);
    ctx.globalAlpha = 1;
  }
  // Kule: taş sütun ve göz.
  const x = Math.floor(cx - 8);
  const y = Math.floor(cy - 12);
  ctx.globalAlpha = 0.4;
  px(ctx, x + 1, y + 18, 15, 3, '#000000');
  ctx.globalAlpha = 1;
  px(ctx, x + 2, y + 6, 12, 14, '#4a4555');
  px(ctx, x + 2, y + 6, 12, 2, '#6b6577');
  px(ctx, x + 1, y + 2, 14, 5, '#6b6577');
  px(ctx, x + 1, y + 2, 14, 1, '#9a93a8');
  const eye = s.status === PUZZLE_WON ? '#3f3f46' : active ? (charge > 0 ? '#f0abfc' : '#a855f7') : '#6d28d9';
  px(ctx, x + 5, y + 9, 6, 5, '#1e1b2e');
  px(ctx, x + 6, y + 10, 4, 3, eye);
  if (active && charge > 0) {
    ctx.globalAlpha = charge * 0.6;
    px(ctx, x + 3, y + 7, 10, 9, '#e879f9');
    ctx.globalAlpha = 1;
  }
  // Kalan can: kulenin üstünde çentikler.
  if (active) {
    const left = Math.max(0, s.need - s.prog);
    const w = s.need * 4;
    for (let k = 0; k < s.need; k++) px(ctx, x + 8 - w / 2 + k * 4, y - 3, 3, 2, k < left ? '#e879f9' : '#3f3f46');
  }
  // Mermiler.
  const b = s.bolts;
  if (!b) return;
  for (let k = 0; k < b.length; k += 3) {
    const bx = b[k] * T - camX;
    const by = b[k + 1] * T - camY;
    const ref = b[k + 2] === 1;
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = ref ? '#fde047' : '#c084fc';
    ctx.beginPath();
    ctx.arc(bx, by, 5, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = ref ? '#fef9c3' : '#f5d0fe';
    ctx.beginPath();
    ctx.arc(bx, by, 2.5, 0, TAU);
    ctx.fill();
  }
}

/** Sonuç: kazanınca sandıktan kademe renginde halka, kaybedince gri duman. */
function drawResult(ctx: CanvasRenderingContext2D, l: PuzzleLayout, s: PuzzleState, tick: number, camX: number, camY: number): void {
  const age = tick - s.done;
  if (age < 0 || age > 40) return;
  const cx = l.cx * T + 8 - camX;
  const cy = l.cy * T + 8 - camY;
  const p = age / 40;
  const color = s.status === PUZZLE_WON ? PUZZLE_TIER_COLORS[s.tier] ?? '#ffffff' : '#6b7280';
  ctx.globalAlpha = (1 - p) * 0.8;
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, 6 + p * 40, 0, TAU);
  ctx.stroke();
  if (s.status === PUZZLE_WON) {
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, 4 + p * 24, 0, TAU);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.lineWidth = 1;
}
