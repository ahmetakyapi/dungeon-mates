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
import { liveKeyCaps } from '../../lib/keybind-store';
import { TAU, dot, rr, rrLine, shadow } from './VectorDraw';
import { TextKind, type WorldText } from './WorldText';

const T = TILE_SIZE;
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

/** A carved stone slab on one tile: dark rim, body, lit top edge. */
function slab(ctx: CanvasRenderingContext2D, x: number, y: number, body: string): void {
  rr(ctx, x + 1, y + 2, 14, 13, 3.5, STONE_LO);
  rr(ctx, x + 1, y + 1, 14, 12.5, 3.5, body);
  ctx.globalAlpha = 0.55;
  ctx.strokeStyle = STONE_HI;
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(x + 3.5, y + 1.9);
  ctx.lineTo(x + 12.5, y + 1.9);
  ctx.stroke();
  ctx.globalAlpha = 1;
}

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
  viewW: number, viewH: number, frame: number, localPlayerId: string, text: WorldText,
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
      case 'braziers': drawBrazierRunes(ctx, l, s, tiles, camX, camY, frame); break;
      case 'mirror': drawBeam(ctx, l, s, camX, camY, frame); break;
      case 'memory': drawMemory(ctx, l, s, camX, camY, frame); break;
      case 'spikes': drawSpikes(ctx, l, s, tiles, e, camX, camY, frame); break;
      case 'collapse': drawCollapse(ctx, l, s, tiles, e, camX, camY, frame); break;
      case 'boulders': drawBoulderLanes(ctx, l, s, e, camX, camY, frame); break;
      case 'flames': drawFlameGuide(ctx, l, s, camX, camY); break;
      default: break;
    }
    const near = !!local?.alive && nearTile(local.position.x + FOOT_DX, local.position.y + FOOT_DY, l.sx, l.sy);
    drawStartStone(ctx, l, s, camX, camY, frame, text, near);
    if (l.gx >= 0) drawLever(ctx, l, s, camX, camY, frame);
    drawChest(ctx, l, s, camX, camY, frame);
    // R ipucu: boştaki odanın taşına ya da bir parçaya yakınken.
    if (local?.alive) drawPrompt(ctx, room, l, s, local.position.x + FOOT_DX, local.position.y + FOOT_DY, camX, camY, frame, text);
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

function drawStartStone(
  ctx: CanvasRenderingContext2D, l: PuzzleLayout, s: PuzzleState, camX: number, camY: number, frame: number,
  text: WorldText, near: boolean,
): void {
  const x = l.sx * T - camX;
  const y = l.sy * T - camY;
  const cx = x + 8;
  const cy = y + 7.5;
  const idle = s.status === PUZZLE_IDLE;
  if (idle) {
    // Davet: zeminde yumuşak hale + dışa yayılan iki halka (sakin, düzgün).
    ctx.globalAlpha = 0.16 + Math.sin(frame * 0.06) * 0.06;
    dot(ctx, cx, cy, 13, ACCENT);
    for (let k = 0; k < 2; k++) {
      const p = (frame * 0.012 + k * 0.5) % 1;
      ctx.globalAlpha = 0.4 * (1 - p);
      ctx.strokeStyle = ACCENT_HI;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, 8 + p * 10, 0, TAU);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  slab(ctx, x, y, STONE);
  const glow = idle ? 0.75 + Math.sin(frame * 0.08) * 0.2 : s.status === PUZZLE_ACTIVE ? 0.6 : 0.25;
  ctx.globalAlpha = glow;
  // Rün: halka içinde elmas.
  ctx.strokeStyle = idle ? ACCENT_HI : ACCENT;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(cx, cy, 4.6, 0, TAU);
  ctx.stroke();
  ctx.fillStyle = ACCENT_HI;
  ctx.beginPath();
  ctx.moveTo(cx, cy - 3);
  ctx.lineTo(cx + 2.4, cy);
  ctx.lineTo(cx, cy + 3);
  ctx.lineTo(cx - 2.4, cy);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 1;
  // [puzzle-text] Etiket keskin yazı katmanında (WorldText, ad etiketiyle aynı yazı ve boy sınırı); kahraman taşın
  // yanındayken yerini R ipucuna bırakır (eskiden dünya tuvaline 5,6 px çizilip ~17 px'e gerilen bulanık levha kahramanın
  // başını örtüyordu).
  if (idle && !near) text.push(TextKind.Tag, cx, y - 4 + Math.sin(frame * 0.05) * 0.6, 4.2, START_LABEL, ACCENT_HI, ACCENT);
}

function drawLever(ctx: CanvasRenderingContext2D, l: PuzzleLayout, s: PuzzleState, camX: number, camY: number, frame: number): void {
  const x = l.gx * T - camX;
  const y = l.gy * T - camY;
  const active = s.status === PUZZLE_ACTIVE;
  const pulled = s.status === PUZZLE_WON;
  if (active) {
    ctx.globalAlpha = 0.22 + Math.sin(frame * 0.12) * 0.1;
    dot(ctx, x + 8, y + 9, 9, '#facc15');
    ctx.globalAlpha = 1;
  }
  shadow(ctx, x + 8, y + 14, 6, 1.8);
  rr(ctx, x + 3.5, y + 10, 9, 4.5, 2, STONE_LO);
  rr(ctx, x + 3.5, y + 9.5, 9, 3.5, 2, STONE_HI);
  // Kol: çekilince yatık.
  const ang = pulled ? 0.15 : -1.35;
  const hx = x + 8 + Math.cos(ang) * 7;
  const hy = y + 10.5 + Math.sin(ang) * 7;
  ctx.strokeStyle = '#8a5a14';
  ctx.lineWidth = 1.8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x + 8, y + 10.5);
  ctx.lineTo(hx, hy);
  ctx.stroke();
  ctx.lineCap = 'butt';
  dot(ctx, hx, hy, 2, pulled || active ? '#fde047' : '#ca8a04');
}

function drawChest(ctx: CanvasRenderingContext2D, l: PuzzleLayout, s: PuzzleState, camX: number, camY: number, frame: number): void {
  const x = l.cx * T - camX;
  const y = l.cy * T - camY;
  shadow(ctx, x + 8, y + 14.2, 7, 1.8);
  if (s.status === PUZZLE_FAILED) {
    // [loot-reach] (9 Ara 2026): mühürlü sandık kapalı ve zincirli çizildiğinde "açılamayan sandık" gibi
    // duruyordu. Artık soluk, kapağı devrik, içi boş ve küllü: tükendiği bir bakışta okunur.
    ctx.globalAlpha = 0.55;
    rr(ctx, x + 2, y + 7, 12, 7, 1.8, '#3f3f46');
    rr(ctx, x + 3, y + 7.6, 10, 2.6, 1, '#18181b');
    ctx.fillStyle = '#52525b';
    ctx.fillRect(x + 2, y + 10.6, 12, 0.9);
    // Devrik kapak arkada, yarı açık.
    rr(ctx, x + 2.6, y + 3.4, 10.8, 3, 1.4, '#52525b');
    ctx.globalAlpha = 1;
    return;
  }
  const won = s.status === PUZZLE_WON;
  const tier = PUZZLE_TIER_COLORS[s.tier] ?? PUZZLE_TIER_COLORS[0];
  if (!won) {
    ctx.globalAlpha = 0.16 + Math.sin(frame * 0.07) * 0.06;
    dot(ctx, x + 8, y + 9, 10, '#facc15');
    ctx.globalAlpha = 1;
  }
  // Gövde: ahşap, pirinç bant ve kilit.
  rr(ctx, x + 2, y + 7, 12, 7.5, 1.8, '#6b3f17');
  rr(ctx, x + 2, y + 7, 12, 6.5, 1.8, '#8a5424');
  ctx.fillStyle = '#e0a83a';
  ctx.fillRect(x + 2, y + 9.6, 12, 1.1);
  if (won) {
    // Açık kapak ve kademe renginde ışık.
    rr(ctx, x + 2, y + 2.6, 12, 3.4, 1.6, '#5e3614');
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = tier;
    ctx.beginPath();
    ctx.moveTo(x + 3.5, y + 7);
    ctx.lineTo(x + 12.5, y + 7);
    ctx.lineTo(x + 14, y - 2);
    ctx.lineTo(x + 2, y - 2);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
    rr(ctx, x + 3, y + 6, 10, 1.4, 0.7, tier);
  } else {
    // Kubbeli kapak.
    ctx.fillStyle = '#9a5e2a';
    ctx.beginPath();
    ctx.moveTo(x + 2, y + 7.4);
    ctx.lineTo(x + 2, y + 5.6);
    ctx.quadraticCurveTo(x + 8, y + 2, x + 14, y + 5.6);
    ctx.lineTo(x + 14, y + 7.4);
    ctx.closePath();
    ctx.fill();
    rr(ctx, x + 6.8, y + 8.2, 2.4, 3.2, 0.8, '#fde047');
  }
}

function nearTile(fx: number, fy: number, x: number, y: number): boolean {
  const dx = fx - (x + 0.5);
  const dy = fy - (y + 0.5);
  return dx * dx + dy * dy <= PUZZLE_INTERACT_RADIUS * PUZZLE_INTERACT_RADIUS;
}

function drawPrompt(
  ctx: CanvasRenderingContext2D, room: DungeonRoom, l: PuzzleLayout, s: PuzzleState,
  fx: number, fy: number, camX: number, camY: number, frame: number, text: WorldText,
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
  const sx = tx * T - camX;
  const sy = ty * T - camY;
  const bob = Math.sin(frame * 0.08) * 1.2;
  ctx.globalAlpha = 0.75 + Math.sin(frame * 0.12) * 0.2;
  rrLine(ctx, sx - 1.5, sy - 1.5, T + 3, T + 3, 4, ACCENT_HI, 1);
  ctx.globalAlpha = 1;
  // [puzzle-text] Tuş başlığı keskin yazı katmanında, sandık ve kapı ipucuyla aynı biçim.
  text.push(TextKind.Key, sx + T / 2, sy - 6 + bob, 4, liveKeyCaps().interact, ACCENT_HI);
}

const START_LABEL = 'Buradan Başla';

// ---------------------------------------------------------------------------
// Bulmaca türleri
// ---------------------------------------------------------------------------

function drawPlates(ctx: CanvasRenderingContext2D, l: PuzzleLayout, s: PuzzleState, camX: number, camY: number, frame: number): void {
  const pts = l.pts ?? [];
  const active = s.status === PUZZLE_ACTIVE;
  const n = active || s.status === PUZZLE_WON ? s.need : pts.length / 2;
  for (let i = 0; i < pts.length / 2; i++) {
    const x = pts[i * 2] * T - camX;
    const y = pts[i * 2 + 1] * T - camY;
    const used = i < n;
    const lit = s.status === PUZZLE_WON || (active && (s.mask & (1 << i)) !== 0);
    if (lit) {
      ctx.globalAlpha = 0.3;
      dot(ctx, x + 8, y + 8, 11, ACCENT_HI);
      ctx.globalAlpha = 1;
    }
    slab(ctx, x, y, used ? STONE_HI : STONE);
    if (!used) continue;
    if (lit) {
      rr(ctx, x + 3, y + 3, 10, 8.5, 2.5, ACCENT);
      dot(ctx, x + 8, y + 7.2, 2, ACCENT_HI);
    } else {
      // Boş taş: parlak çerçeve + çökük orta + ayak izi; loş zeminde de seçilsin.
      ctx.globalAlpha = active ? 0.8 + Math.sin(frame * 0.1 + i) * 0.2 : 0.75;
      rrLine(ctx, x + 2.5, y + 2.5, 11, 9.5, 2.5, ACCENT, 1);
      ctx.globalAlpha = 1;
      rr(ctx, x + 4, y + 4, 8, 6.5, 2, STONE_LO);
      ctx.fillStyle = ACCENT;
      ctx.beginPath();
      ctx.ellipse(x + 6.6, y + 6.4, 1, 1.6, -0.2, 0, TAU);
      ctx.ellipse(x + 9.6, y + 8.2, 1, 1.6, -0.2, 0, TAU);
      ctx.fill();
    }
  }
  // Taşlar arası ince ışık hattı: hangilerinin birlikte basılacağı görünsün.
  if (active && n >= 2) {
    ctx.globalAlpha = 0.25;
    ctx.strokeStyle = ACCENT;
    ctx.lineWidth = 1;
    ctx.setLineDash(DASH);
    ctx.lineDashOffset = -frame * 0.25;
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
    const x = t[i] * T - camX;
    const y = t[i + 1] * T - camY;
    const filled = (b[0] === t[i] && b[1] === t[i + 1]) || (b[2] === t[i] && b[3] === t[i + 1]);
    ctx.globalAlpha = filled ? 0.9 : 0.55 + Math.sin(frame * 0.1 + i) * 0.2;
    rrLine(ctx, x + 1.5, y + 1.5, 13, 13, 3, filled ? '#fde047' : '#facc15', 1);
    ctx.setLineDash(DASH);
    rrLine(ctx, x + 4, y + 4, 8, 8, 2, '#fde047', 0.7);
    ctx.setLineDash(NO_DASH);
    ctx.globalAlpha = 1;
  }
}

function drawBlocks(ctx: CanvasRenderingContext2D, l: PuzzleLayout, s: PuzzleState, camX: number, camY: number): void {
  const b = s.blocks ?? [];
  const t = l.pts ?? [];
  for (let k = 0; k < b.length; k += 2) {
    const x = b[k] * T - camX;
    const y = b[k + 1] * T - camY;
    const onTarget = (t[0] === b[k] && t[1] === b[k + 1]) || (t[2] === b[k] && t[3] === b[k + 1]);
    shadow(ctx, x + 8, y + 14.5, 7.5, 2, 0.4);
    rr(ctx, x + 1, y + 1, 14, 14, 3, '#4a4555');
    rr(ctx, x + 1, y, 14, 12.5, 3, '#6b6577');
    rr(ctx, x + 2, y + 0.8, 12, 3, 1.5, '#9a93a8');
    // Taş çizgisi ve rün.
    ctx.strokeStyle = onTarget ? '#fde047' : '#4a4555';
    ctx.lineWidth = onTarget ? 1.4 : 1;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x + 5, y + 6.5); ctx.lineTo(x + 11, y + 6.5);
    ctx.moveTo(x + 8, y + 4); ctx.lineTo(x + 8, y + 10);
    ctx.stroke();
    ctx.lineCap = 'butt';
  }
}

/**
 * [puzzle-vector] A 5×5 rune as carved strokes: neighbouring cells join with round-capped
 * lines (no square pixels), lone cells become dots.
 */
function drawRune(ctx: CanvasRenderingContext2D, rune: number, x: number, y: number, scale: number, color: string): void {
  const rows = PUZZLE_RUNES[rune] ?? PUZZLE_RUNES[0];
  const h = scale / 2;
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = scale * 0.95;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let r = 0; r < 5; r++) {
    const row = rows[r];
    for (let c = 0; c < 5; c++) {
      if (row.charCodeAt(c) !== 88) continue;
      const px0 = x + c * scale + h;
      const py0 = y + r * scale + h;
      let joined = false;
      if (c < 4 && row.charCodeAt(c + 1) === 88) { ctx.moveTo(px0, py0); ctx.lineTo(px0 + scale, py0); joined = true; }
      if (r < 4 && rows[r + 1].charCodeAt(c) === 88) { ctx.moveTo(px0, py0); ctx.lineTo(px0, py0 + scale); joined = true; }
      if (!joined && !(c > 0 && row.charCodeAt(c - 1) === 88) && !(r > 0 && rows[r - 1].charCodeAt(c) === 88)) {
        ctx.moveTo(px0 + h * 0.9, py0);
        ctx.arc(px0, py0, h * 0.9, 0, TAU);
      }
    }
  }
  ctx.stroke();
  ctx.lineCap = 'butt';
}

/** Rün + kendi renginde yumuşak parıltı (yalnız birkaç rün: gölge bulanıklığı ucuz). */
function glowRune(ctx: CanvasRenderingContext2D, rune: number, x: number, y: number, scale: number, color: string, glow: boolean): void {
  if (glow) { ctx.shadowColor = color; ctx.shadowBlur = 4; }
  drawRune(ctx, rune, x, y, scale, color);
  if (glow) ctx.shadowBlur = 0;
}

/** Mangalların önündeki rünler ve ortadaki yazıt. */
function drawBrazierRunes(
  ctx: CanvasRenderingContext2D, l: PuzzleLayout, s: PuzzleState, tiles: TileType[][], camX: number, camY: number, frame: number,
): void {
  const pts = l.pts ?? [];
  const runes = l.aux ?? [];
  const order = l.order ?? [];
  // Yazıt: alanın ortasındaki karo, üstünde rün sırası.
  const stx = l.ax + Math.floor(l.aw / 2);
  const sty = l.ay + Math.floor(l.ah / 2);
  const x = stx * T - camX;
  const y = sty * T - camY;
  shadow(ctx, x + 8, y + 14.5, 6, 1.6);
  rr(ctx, x + 3, y + 3, 10, 12, 2.5, STONE_LO);
  rr(ctx, x + 3, y + 2, 10, 11, 2.5, '#6b6577');
  rr(ctx, x + 4, y + 2.6, 8, 2, 1, '#9a93a8');
  const n = order.length;
  const w = n * 12 + 6;
  const bx = x + 8 - w / 2;
  const by = y - 13;
  // [puzzle-text] Yazıt oyulmuş taş levha: dış kenar, koyu oyuk, üst ışık, ince altın çizgi
  // (eskiden siyah HUD kutusu gibi havada duruyordu).
  shadow(ctx, x + 8, by + 16.5, w / 2, 1.6);
  rr(ctx, bx - 1, by - 0.5, w + 2, 16.5, 4, STONE_LO);
  rr(ctx, bx - 1, by - 1, w + 2, 16, 4, '#57536a');
  rr(ctx, bx + 1, by + 1.2, w - 2, 12.6, 3, '#221f2b');
  rrLine(ctx, bx - 0.5, by - 0.5, w + 1, 15, 3.8, '#c9a468', 0.55);
  ctx.globalAlpha = 0.5;
  rr(ctx, bx + 3, by - 0.4, w - 6, 0.9, 0.45, '#9a93a8');
  ctx.globalAlpha = 1;
  for (let k = 0; k < n; k++) {
    const idx = order[k];
    const done = s.status === PUZZLE_WON || (s.status === PUZZLE_ACTIVE && k < s.prog);
    const next = s.status === PUZZLE_ACTIVE && k === s.prog;
    const color = done ? '#4b5563' : PUZZLE_RUNE_COLORS[runes[idx]] ?? '#ffffff';
    glowRune(ctx, runes[idx], bx + 4 + k * 12, by + 2.5, 2, color, !done);
    if (next) {
      ctx.globalAlpha = 0.6 + Math.sin(frame * 0.15) * 0.3;
      rr(ctx, bx + 4 + k * 12, by + 12.4, 10, 1.3, 0.65, '#ffffff');
      ctx.globalAlpha = 1;
    }
  }
  // Her mangalın önünde kendi rünü.
  for (let i = 0; i < pts.length; i += 2) {
    const rx = pts[i] * T - camX;
    const ry = pts[i + 1] * T - camY;
    const lit = (s.mask & (1 << (i >> 1))) !== 0 || s.status === PUZZLE_WON;
    const rune = runes[i >> 1];
    // Mangalın önünde yere gömülü yuvarlak rün taşı (siyah kare değil); yanınca rün söner, kenar kor rengi.
    // Altı duvarsa (oda kenarı) taş mangalın üstüne çıkar; duvarın üstüne binmesin.
    const below = walkable(tiles[pts[i + 1] + 1]?.[pts[i]]);
    const dx = rx + 8, dy = below ? ry + 22 : ry - 10;
    shadow(ctx, dx, dy + 6, 7, 1.5);
    dot(ctx, dx, dy + 0.8, 7.4, STONE_LO);
    dot(ctx, dx, dy, 7.2, '#57536a');
    dot(ctx, dx, dy + 0.4, 5.9, '#221f2b');
    ctx.strokeStyle = lit ? '#f59e0b' : '#c9a468';
    ctx.globalAlpha = lit ? 0.8 : 0.45;
    ctx.lineWidth = 0.7;
    ctx.beginPath(); ctx.arc(dx, dy, 6.8, 0, TAU); ctx.stroke();
    ctx.globalAlpha = 1;
    glowRune(ctx, rune, dx - 4.5, dy - 4.1, 1.8, lit ? '#6b7280' : PUZZLE_RUNE_COLORS[rune], !lit);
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
  const ex = b[0] * T - camX;
  const ey = b[1] * T - camY;
  rr(ctx, ex + 2, ey + 2, 12, 12, 3, STONE_LO);
  rr(ctx, ex + 3, ey + 3, 10, 10, 2.5, '#6b6577');
  dot(ctx, ex + 8, ey + 8, 2.4, lit ? '#fde68a' : '#78716c');
  // Kristal: yüzlü, açık tepe.
  const cx = b[3] * T - camX;
  const cy = b[4] * T - camY;
  const glow = won ? 0.55 + Math.sin(frame * 0.12) * 0.2 : 0.18;
  ctx.globalAlpha = glow;
  dot(ctx, cx + 8, cy + 7, 11, '#a5f3fc');
  ctx.globalAlpha = 1;
  shadow(ctx, cx + 8, cy + 14, 5, 1.4);
  ctx.fillStyle = '#0e7490';
  ctx.beginPath();
  ctx.moveTo(cx + 8, cy + 1); ctx.lineTo(cx + 12.5, cy + 6); ctx.lineTo(cx + 8, cy + 14); ctx.lineTo(cx + 3.5, cy + 6);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#22d3ee';
  ctx.beginPath();
  ctx.moveTo(cx + 8, cy + 1); ctx.lineTo(cx + 12.5, cy + 6); ctx.lineTo(cx + 8, cy + 8); ctx.lineTo(cx + 3.5, cy + 6);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ecfeff';
  ctx.beginPath();
  ctx.moveTo(cx + 8, cy + 1.6); ctx.lineTo(cx + 6, cy + 5.6); ctx.lineTo(cx + 8, cy + 6.6);
  ctx.closePath();
  ctx.fill();
}

function drawMirrors(ctx: CanvasRenderingContext2D, l: PuzzleLayout, s: PuzzleState, camX: number, camY: number, frame: number): void {
  const pts = l.pts ?? [];
  for (let i = 0; i < pts.length; i += 2) {
    const x = pts[i] * T - camX;
    const y = pts[i + 1] * T - camY;
    const slash = ((s.mask >> (i >> 1)) & 1) === 0;
    shadow(ctx, x + 8, y + 13.5, 6, 1.8, 0.4);
    // [puzzle-text] Yuvarlak taş kaide + bronz çerçeveli gümüş ayna (eskiden çıplak ince çizgi).
    ctx.fillStyle = STONE_LO;
    ctx.beginPath(); ctx.ellipse(x + 8, y + 12.6, 5.6, 2.2, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = STONE_HI;
    ctx.beginPath(); ctx.ellipse(x + 8, y + 12, 5.2, 1.9, 0, 0, TAU); ctx.fill();
    // Ayna: parlak çapraz levha, '/' ya da '\'.
    const ax = slash ? x + 3 : x + 13;
    const bx = slash ? x + 13 : x + 3;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#8a5a24';
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.moveTo(ax, y + 12);
    ctx.lineTo(bx, y + 1.5);
    ctx.stroke();
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(ax, y + 12);
    ctx.lineTo(bx, y + 1.5);
    ctx.stroke();
    ctx.strokeStyle = '#f1f5f9';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.lineCap = 'butt';
    if (s.status === PUZZLE_ACTIVE) {
      ctx.globalAlpha = 0.3 + Math.sin(frame * 0.1 + i) * 0.15;
      rrLine(ctx, x + 0.5, y + 0.5, T - 1, T - 1, 3, ACCENT, 1);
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
    const x = memoryTileX(l, i) * T - camX;
    const y = memoryTileY(l, i) * T - camY;
    const lit = s.lit === i && s.status === PUZZLE_ACTIVE;
    if (lit) {
      ctx.globalAlpha = 0.4;
      dot(ctx, x + 8, y + 8, 12, '#fde047');
      ctx.globalAlpha = 1;
    }
    slab(ctx, x, y, lit ? '#fde047' : s.status === PUZZLE_WON ? '#3f6212' : '#4b4a58');
    // [puzzle-text] Oyulmuş iç yüz + ortada küçük göz rünü: düz gri kare değil, basılacak bir taş.
    rr(ctx, x + 3.5, y + 3.2, 9, 8, 2, lit ? '#fef08a' : 'rgba(20,18,28,0.45)');
    ctx.strokeStyle = lit ? '#a16207' : 'rgba(200,190,230,0.5)';
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.ellipse(x + 8, y + 7.2, 2.6, 1.5, 0, 0, TAU);
    ctx.stroke();
    dot(ctx, x + 8, y + 7.2, 0.8, lit ? '#a16207' : 'rgba(200,190,230,0.6)');
    if (!lit && input) {
      ctx.globalAlpha = 0.45 + Math.sin(frame * 0.09) * 0.2;
      rrLine(ctx, x + 3, y + 3, 10, 9, 2.5, '#fde68a', 1);
      ctx.globalAlpha = 1;
    }
  }
  // İlerleme: ızgaranın üstünde nokta sırası.
  if (s.status === PUZZLE_ACTIVE) {
    const n = g[5];
    const w = n * 5;
    const bx = g[0] * T + ((g[2] - 1) * g[4] * T + T) / 2 - w / 2 - camX;
    const by = g[1] * T - camY - 6;
    for (let k = 0; k < n; k++) dot(ctx, bx + k * 5 + 1.5, by + 1.5, 1.6, k < s.prog ? '#fde047' : '#3f3f46');
  }
}

// ---------------------------------------------------------------------------
// Zamanlama türleri
// ---------------------------------------------------------------------------

function drawSpikes(
  ctx: CanvasRenderingContext2D, l: PuzzleLayout, s: PuzzleState, tiles: TileType[][],
  e: number, camX: number, camY: number, frame: number,
): void {
  const active = s.status === PUZZLE_ACTIVE;
  for (let y = l.ry; y < l.ry + l.rh; y++) {
    for (let x = l.rx; x < l.rx + l.rw; x++) {
      if (!walkable(tiles[y]?.[x])) continue;
      const i = spikeStripAt(l, courseU(l, x, y));
      if (i < 0) continue;
      const st = active ? spikeState(l, i, e) : 0;
      const sx = x * T - camX;
      const sy = y * T - camY;
      if (st === 1) {
        ctx.globalAlpha = 0.24 + Math.sin(frame * 0.35) * 0.1;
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
          // Diken: ince koni, açık yüz.
          ctx.fillStyle = '#9ca3af';
          ctx.beginPath();
          ctx.moveTo(hx + 0.2, hy + 2.6); ctx.lineTo(hx + 2, hy - 4); ctx.lineTo(hx + 3.8, hy + 2.6);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = '#f9fafb';
          ctx.beginPath();
          ctx.moveTo(hx + 1.2, hy + 2.4); ctx.lineTo(hx + 2, hy - 3.4); ctx.lineTo(hx + 2.4, hy + 2.4);
          ctx.closePath();
          ctx.fill();
        } else {
          ctx.fillStyle = '#111016';
          ctx.beginPath();
          ctx.ellipse(hx + 2, hy + 1, 2, 1.2, 0, 0, TAU);
          ctx.fill();
          if (st === 1) dot(ctx, hx + 2, hy + 0.8, 0.8, '#9ca3af');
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
      const sx = x * T - camX;
      const sy = y * T - camY;
      if ((hole && active) || st === 2) {
        px(ctx, sx, sy, T, T, '#050407');
        px(ctx, sx, sy, T, 2, '#2a2833');
        rr(ctx, sx + 2, sy + 4, 12, 9, 3, '#000000');
        continue;
      }
      // Çatlak (boştayken delikler de çatlak olarak görünür).
      const shake = st === 1 ? Math.sin(frame * 0.9) * 0.6 : 0;
      ctx.globalAlpha = st === 1 ? 0.35 : 0.2;
      px(ctx, sx, sy, T, T, st === 1 ? WARN : '#000000');
      ctx.globalAlpha = 1;
      ctx.strokeStyle = '#111016';
      ctx.lineWidth = 1;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(sx + 3 + shake, sy + 4.5);
      ctx.lineTo(sx + 7.5 + shake, sy + 5.5);
      ctx.lineTo(sx + 8 + shake, sy + 9.5);
      ctx.lineTo(sx + 13 + shake, sy + 10);
      ctx.moveTo(sx + 8 + shake, sy + 9.5);
      ctx.lineTo(sx + 4.5 + shake, sy + 12.5);
      ctx.stroke();
      ctx.lineJoin = 'miter';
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
    const shift = (frame * 0.5) % 4;
    ctx.strokeStyle = '#fee2e2';
    ctx.lineWidth = 1.3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let k = 0; k < count; k++) {
      const along = (k * 2 + 0.5) * T + (dir > 0 ? shift : -shift);
      const cx = horizontal ? x + (dir > 0 ? along : w - along) : x + 8;
      const cy = horizontal ? y + 8 : y + (dir > 0 ? along : h - along);
      const ax = horizontal ? dir : 0;
      const ay = horizontal ? 0 : dir;
      // Şerit okları: ucu kayanın gittiği yönde bir "›".
      ctx.moveTo(cx - ax * 1.5 - ay * 2.5, cy - ay * 1.5 - ax * 2.5);
      ctx.lineTo(cx + ax * 1.5, cy + ay * 1.5);
      ctx.lineTo(cx - ax * 1.5 + ay * 2.5, cy - ay * 1.5 + ax * 2.5);
    }
    ctx.stroke();
    ctx.lineCap = 'butt';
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
  const x = cx - 8;
  const y = cy - 12;
  shadow(ctx, cx, y + 19.5, 8, 2.2, 0.4);
  rr(ctx, x + 2, y + 6, 12, 14, 2.5, '#4a4555');
  rr(ctx, x + 2.5, y + 6, 11, 2, 1, '#6b6577');
  rr(ctx, x + 0.5, y + 2, 15, 5, 2, '#6b6577');
  rr(ctx, x + 1.5, y + 2.2, 13, 1.4, 0.7, '#9a93a8');
  const eye = s.status === PUZZLE_WON ? '#3f3f46' : active ? (charge > 0 ? '#f0abfc' : '#a855f7') : '#6d28d9';
  if (active && charge > 0) {
    ctx.globalAlpha = charge * 0.55;
    dot(ctx, cx, y + 11.5, 6.5, '#e879f9');
    ctx.globalAlpha = 1;
  }
  ctx.fillStyle = '#1e1b2e';
  ctx.beginPath();
  ctx.ellipse(cx, y + 11.5, 3.6, 2.8, 0, 0, TAU);
  ctx.fill();
  dot(ctx, cx, y + 11.5, 1.8, eye);
  // Kalan can: kulenin üstünde boncuklar.
  if (active) {
    const left = Math.max(0, s.need - s.prog);
    const w = s.need * 4;
    for (let k = 0; k < s.need; k++) dot(ctx, cx - w / 2 + k * 4 + 2, y - 2, 1.4, k < left ? '#e879f9' : '#3f3f46');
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
