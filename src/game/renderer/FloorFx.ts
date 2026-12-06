// ==========================================
// Dungeon Mates — kat keşfi çizimleri
//
// GameState.floor (shared/floors.ts): çatlak duvarlar, Kayıp Sayfalar, perde
// odası parçaları (lahit, kristal, kor bacası), Gezgin Ruh ve telegraflı vuruşlar
// (sarkıt, kor püskürmesi). Zemindekiler varlıkların altında
// (`renderFloorGround`), ayakta duranlar canavarlardan sonra
// (`renderFloorObjects`). Karede ayırma yok: fillRect, arc ve sabit renkler.
// ==========================================

import type { FloorPropState, GameState } from '../../../shared/types';
import { TILE_SIZE } from '../../../shared/types';

const T = TILE_SIZE;

function rect(ctx: CanvasRenderingContext2D, color: string, x: number, y: number, w: number, h: number): void {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

function visible(sx: number, sy: number, w: number, h: number, pad: number): boolean {
  return sx > -pad && sy > -pad && sx < w + pad && sy < h + pad;
}

/** Çatlak: duvar karosunun yüzünde kırık çizgiler; vuruldukça çoğalır. */
function drawCrack(ctx: CanvasRenderingContext2D, p: FloorPropState, sx: number, sy: number, frame: number): void {
  const x = sx - T / 2;
  const y = sy - T / 2;
  if (p.status === 'done') {
    // Yıkıntı: zeminde taş kırıkları.
    rect(ctx, 'rgba(0,0,0,0.35)', x + 2, y + T - 4, T - 4, 3);
    rect(ctx, '#7c6a58', x + 3, y + T - 6, 3, 2);
    rect(ctx, '#5f5145', x + 8, y + T - 5, 4, 2);
    rect(ctx, '#8d7a66', x + 11, y + T - 7, 2, 2);
    return;
  }
  const dmg = (p.maxHp ?? 3) - (p.hp ?? 3);
  const dark = '#1a1310';
  const lite = '#c8a27a';
  // Ana çatlak: her zaman görünür ama ince — dikkatli göz fark eder.
  rect(ctx, dark, x + 7, y + 2, 1, 3);
  rect(ctx, dark, x + 8, y + 5, 1, 2);
  rect(ctx, dark, x + 7, y + 7, 1, 3);
  rect(ctx, dark, x + 6, y + 10, 1, 3);
  rect(ctx, lite, x + 8, y + 2, 1, 2);
  rect(ctx, lite, x + 9, y + 6, 1, 1);
  if (dmg >= 1) {
    rect(ctx, dark, x + 4, y + 5, 3, 1);
    rect(ctx, dark, x + 9, y + 8, 3, 1);
    rect(ctx, dark, x + 11, y + 9, 1, 2);
  }
  if (dmg >= 2) {
    rect(ctx, dark, x + 3, y + 9, 3, 1);
    rect(ctx, dark, x + 10, y + 3, 2, 1);
    rect(ctx, '#2a1e18', x + 6, y + 6, 3, 3);
  }
  // Arada bir toz sızar: "ardı boş".
  const k = (frame + p.id * 37) % 160;
  if (k < 24 || p.revealed) {
    ctx.globalAlpha = p.revealed ? 0.35 + Math.sin(frame * 0.15) * 0.2 : (24 - k) / 48;
    rect(ctx, p.revealed ? '#b9f3ff' : '#d9c3a3', x + 7, y + T - 2 + ((k >> 3) & 1), 2, 1);
    rect(ctx, p.revealed ? '#b9f3ff' : '#d9c3a3', x + 9, y + T - 1, 1, 1);
    if (p.revealed) {
      ctx.strokeStyle = '#b9f3ff';
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, y + 0.5, T - 1, T - 1);
    }
    ctx.globalAlpha = 1;
  }
}

/** Kayıp Sayfa: yerde süzülen parşömen, altın parıltı. */
function drawLore(ctx: CanvasRenderingContext2D, sx: number, sy: number, frame: number): void {
  const bob = Math.round(Math.sin(frame * 0.09) * 1.5);
  ctx.globalAlpha = 0.28 + Math.sin(frame * 0.12) * 0.1;
  ctx.fillStyle = '#f3dfa2';
  ctx.beginPath();
  ctx.arc(sx, sy + 3, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  rect(ctx, 'rgba(0,0,0,0.35)', sx - 4, sy + 5, 8, 2);
  const y = sy - 6 + bob;
  rect(ctx, '#e9d7a8', sx - 4, y, 8, 9);
  rect(ctx, '#c9ae74', sx - 5, y, 1, 9);
  rect(ctx, '#c9ae74', sx + 4, y, 1, 9);
  rect(ctx, '#8a6a3c', sx - 3, y + 2, 6, 1);
  rect(ctx, '#8a6a3c', sx - 3, y + 4, 5, 1);
  rect(ctx, '#8a6a3c', sx - 3, y + 6, 4, 1);
  rect(ctx, '#b0412e', sx + 1, y + 7, 2, 2); // mühür
  if (((frame >> 3) & 3) === 0) rect(ctx, '#fff6d6', sx + 5, y - 2, 1, 1);
  if (((frame >> 3) & 3) === 2) rect(ctx, '#fff6d6', sx - 6, y + 1, 1, 1);
}

/** Lahit: taş sanduka; açılınca kapak kaymış, içi karanlık. */
function drawSarcophagus(ctx: CanvasRenderingContext2D, p: FloorPropState, sx: number, sy: number, frame: number): void {
  const x = sx - 8;
  const y = sy - 8;
  rect(ctx, 'rgba(0,0,0,0.4)', x + 1, y + 13, 15, 3);
  rect(ctx, '#6b6155', x + 1, y + 4, 14, 10);
  rect(ctx, '#4f473f', x + 1, y + 12, 14, 2);
  if (p.status === 'done') {
    rect(ctx, '#15110f', x + 3, y + 5, 10, 6);
    rect(ctx, '#8a7f70', x + 6, y + 1, 13, 4); // kaymış kapak
    rect(ctx, '#a39785', x + 6, y + 1, 13, 1);
    return;
  }
  rect(ctx, '#8a7f70', x, y + 2, 16, 4);
  rect(ctx, '#a39785', x, y + 2, 16, 1);
  // kapakta oyma: kollarını kavuşturmuş figür
  rect(ctx, '#5d5449', x + 6, y + 3, 4, 2);
  rect(ctx, '#d6c29a', x + 7, y + 7, 2, 4);
  rect(ctx, '#d6c29a', x + 6, y + 8, 4, 1);
  if (((frame + p.id * 23) % 120) < 10) {
    ctx.globalAlpha = 0.5;
    rect(ctx, '#d6c29a', x - 1, y + 1, 18, 1);
    ctx.globalAlpha = 1;
  }
}

/** Kristal: mavi küme; vuruldukça çatlar, kırılınca kırıklar. */
function drawCrystal(ctx: CanvasRenderingContext2D, p: FloorPropState, sx: number, sy: number, frame: number): void {
  if (p.status === 'done') {
    rect(ctx, '#3d6b80', sx - 5, sy + 2, 3, 2);
    rect(ctx, '#5fa9c8', sx + 1, sy + 3, 2, 1);
    rect(ctx, '#3d6b80', sx + 3, sy + 1, 2, 2);
    return;
  }
  const glow = 0.25 + Math.sin(frame * 0.1 + p.id) * 0.1;
  ctx.globalAlpha = glow;
  ctx.fillStyle = '#7fd6ff';
  ctx.beginPath();
  ctx.arc(sx, sy, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  rect(ctx, 'rgba(0,0,0,0.35)', sx - 6, sy + 4, 12, 3);
  // üç sivri
  rect(ctx, '#2f7fa8', sx - 1, sy - 11, 3, 15);
  rect(ctx, '#7fd6ff', sx, sy - 10, 1, 12);
  rect(ctx, '#2f7fa8', sx - 6, sy - 5, 3, 9);
  rect(ctx, '#a8e6ff', sx - 5, sy - 4, 1, 6);
  rect(ctx, '#2f7fa8', sx + 3, sy - 7, 3, 11);
  rect(ctx, '#a8e6ff', sx + 4, sy - 6, 1, 8);
  const dmg = (p.maxHp ?? 3) - (p.hp ?? 3);
  if (dmg >= 1) rect(ctx, '#e8fbff', sx - 1, sy - 4, 3, 1);
  if (dmg >= 2) { rect(ctx, '#e8fbff', sx + 3, sy - 1, 3, 1); rect(ctx, '#e8fbff', sx - 6, sy, 3, 1); }
  if (p.status === 'active' && ((frame >> 1) & 1)) {
    ctx.globalAlpha = 0.5;
    rect(ctx, '#ffffff', sx - 6, sy - 11, 12, 15);
    ctx.globalAlpha = 1;
  }
}

/** Kor bacası: yerde ızgara; mühürlenince soğuk taş ve rün. */
function drawVent(ctx: CanvasRenderingContext2D, p: FloorPropState, sx: number, sy: number, frame: number): void {
  const x = sx - 7;
  const y = sy - 6;
  rect(ctx, '#2a1d18', x, y, 14, 12);
  rect(ctx, '#4a342a', x, y, 14, 1);
  if (p.status === 'done') {
    rect(ctx, '#3b3533', x + 1, y + 1, 12, 10);
    rect(ctx, '#7fa6c8', x + 6, y + 3, 2, 6);
    rect(ctx, '#7fa6c8', x + 4, y + 5, 6, 1);
    return;
  }
  const hot = 0.6 + Math.sin(frame * 0.2 + p.id) * 0.25;
  ctx.globalAlpha = hot;
  rect(ctx, '#ff8a3d', x + 2, y + 2, 10, 8);
  ctx.globalAlpha = 1;
  for (let i = 0; i < 4; i++) rect(ctx, '#1a110d', x + 2 + i * 3, y + 1, 1, 10);
  rect(ctx, '#ffd59a', x + 5, y + 4 + ((frame >> 2) & 1), 1, 1);
  const dmg = (p.maxHp ?? 4) - (p.hp ?? 4);
  for (let i = 0; i < dmg; i++) rect(ctx, '#9aa7b3', x + 1 + i * 3, y + 11, 2, 1);
}

/** Gezgin Ruh: süzülen soluk alev, kuyruklu. */
function drawWisp(ctx: CanvasRenderingContext2D, sx: number, sy: number, frame: number): void {
  const bob = Math.sin(frame * 0.11) * 2;
  const y = sy - 10 + bob;
  ctx.globalAlpha = 0.3;
  ctx.fillStyle = '#b9f3ff';
  ctx.beginPath();
  ctx.arc(sx, y, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 0.85;
  ctx.beginPath();
  ctx.arc(sx, y, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  rect(ctx, '#ffffff', sx - 1, y - 1, 2, 2);
  // kuyruk
  for (let i = 1; i <= 4; i++) {
    ctx.globalAlpha = 0.5 - i * 0.1;
    rect(ctx, '#b9f3ff', sx - 1 + Math.round(Math.sin(frame * 0.2 + i) * 1.5), y + 3 + i * 2, 2, 2);
  }
  ctx.globalAlpha = 1;
  rect(ctx, 'rgba(0,0,0,0.25)', sx - 3, sy + 4, 6, 2);
}

/** Zemin katmanı: çatlaklar, bacalar, sayfalar ve telegraflar. */
export function renderFloorGround(
  ctx: CanvasRenderingContext2D, state: GameState, camX: number, camY: number, viewW: number, viewH: number, frame: number, colorSafe: boolean,
): void {
  const fl = state.floor;
  if (!fl) return;
  const props = fl.props;
  for (let i = 0; i < props.length; i++) {
    const p = props[i];
    if (p.kind !== 'crack' && p.kind !== 'vent' && p.kind !== 'lore') continue;
    const sx = Math.floor(p.x * T - camX);
    const sy = Math.floor(p.y * T - camY);
    if (!visible(sx, sy, viewW, viewH, 24)) continue;
    if (p.kind === 'crack') drawCrack(ctx, p, sx, sy, frame);
    else if (p.kind === 'vent') drawVent(ctx, p, sx, sy, frame);
    else drawLore(ctx, sx, sy, frame);
  }
  const hz = fl.hazards;
  for (let i = 0; i < hz.length; i++) {
    const h = hz[i];
    const sx = Math.floor(h.x * T - camX);
    const sy = Math.floor(h.y * T - camY);
    const r = h.r * T;
    if (!visible(sx, sy, viewW, viewH, r + 4)) continue;
    const left = Math.max(0, h.t - state.tick);
    const k = 1 - Math.min(1, left / Math.max(1, h.total)); // 0 → 1 vuruşa yaklaştıkça
    const color = h.kind === 'fire' ? (colorSafe ? '#ffffff' : '#ff8a3d') : (colorSafe ? '#ffffff' : '#c9b08a');
    ctx.globalAlpha = 0.14 + k * 0.3;
    ctx.fillStyle = h.kind === 'fire' ? '#ff5a1f' : '#000000';
    ctx.beginPath();
    ctx.arc(sx, sy, r * (0.35 + k * 0.65), 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.6 + k * 0.4;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.stroke();
    if (h.kind === 'rock') {
      // düşen sarkıtın gölgesi ve sarkıtın kendisi
      const fall = Math.floor((1 - k) * 36);
      rect(ctx, '#6f675d', sx - 2, sy - 8 - fall, 4, 7);
      rect(ctx, '#9a9184', sx - 1, sy - 8 - fall, 1, 5);
    } else if ((frame >> 1) & 1) {
      rect(ctx, '#ffd59a', sx - 1, sy - Math.floor(k * 6), 2, 2);
    }
    ctx.globalAlpha = 1;
  }
}

/** Ayakta duranlar: lahit, kristal, ruh. */
export function renderFloorObjects(ctx: CanvasRenderingContext2D, state: GameState, camX: number, camY: number, viewW: number, viewH: number, frame: number): void {
  const fl = state.floor;
  if (!fl) return;
  const props = fl.props;
  for (let i = 0; i < props.length; i++) {
    const p = props[i];
    if (p.kind !== 'sarcophagus' && p.kind !== 'crystal' && p.kind !== 'wisp') continue;
    const sx = Math.floor(p.x * T - camX);
    const sy = Math.floor(p.y * T - camY);
    if (!visible(sx, sy, viewW, viewH, 24)) continue;
    if (p.kind === 'sarcophagus') drawSarcophagus(ctx, p, sx, sy, frame);
    else if (p.kind === 'crystal') drawCrystal(ctx, p, sx, sy, frame);
    else if (p.status !== 'done') drawWisp(ctx, sx, sy, frame);
  }
}
