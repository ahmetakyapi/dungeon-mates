// ==========================================
// Dungeon Mates — sefer olayları ve Kuşatma çizimleri
//
// Gezgin tüccar, lanetli sandık, sınav taşı, diriliş totemi (GameState.runEvents),
// hazine cücesinin altın parıltısı, Kuşatma'nın doğma işaretleri ve XP taşları
// (GameState.horde). Hepsi zeminde, varlıkların altında; durumun kendisi sunucudan.
// Karede ayırma yok: yalnız fillRect / strokeRect ve sabit renkler.
// ==========================================

import type { GameState, RunPropState } from '../../../shared/types';
import { TILE_SIZE, HORDE_TELEGRAPH_TICKS, RUN_PROP_INFO } from '../../../shared/types';
import type { Camera } from './Camera';

const T = TILE_SIZE;

function rect(ctx: CanvasRenderingContext2D, color: string, x: number, y: number, w: number, h: number): void {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

/** Tüccar: pelerinli figür ve önünde çark sandığı. (sx, sy) = karonun sol üstü. */
function drawMerchant(ctx: CanvasRenderingContext2D, sx: number, sy: number, frame: number, done: boolean): void {
  const bob = done ? 0 : Math.floor(Math.sin(frame * 0.12) * 1);
  rect(ctx, 'rgba(0,0,0,0.35)', sx + 2, sy + T - 3, T - 4, 3);
  // pelerin
  rect(ctx, done ? '#4a3f5a' : '#6d4aa8', sx + 4, sy + 3 + bob, 8, 11);
  rect(ctx, done ? '#3a3248' : '#4f3480', sx + 4, sy + 10 + bob, 8, 4);
  // başlık ve yüz
  rect(ctx, done ? '#4a3f5a' : '#7c5ac0', sx + 5, sy + 0 + bob, 6, 4);
  rect(ctx, '#e9c39b', sx + 6, sy + 2 + bob, 4, 2);
  rect(ctx, '#1b1424', sx + 7, sy + 2 + bob, 1, 1);
  // altın çark (fener)
  const glow = done ? '#7a6a3a' : (frame >> 3) & 1 ? '#ffe08a' : '#facc15';
  rect(ctx, '#5b3a14', sx + 11, sy + 7 + bob, 4, 4);
  rect(ctx, glow, sx + 12, sy + 8 + bob, 2, 2);
}

/** Lanetli sandık: mor kilitli sandık, üstünde göz. */
function drawCursedChest(ctx: CanvasRenderingContext2D, sx: number, sy: number, frame: number, status: RunPropState['status']): void {
  rect(ctx, 'rgba(0,0,0,0.35)', sx + 1, sy + T - 3, T - 2, 3);
  const body = status === 'done' ? '#3d2f44' : '#5a2a6e';
  const trim = status === 'done' ? '#6b5a4a' : '#c58b2a';
  rect(ctx, body, sx + 2, sy + 6, T - 4, 8);
  rect(ctx, trim, sx + 2, sy + 6, T - 4, 1);
  rect(ctx, trim, sx + 2, sy + 9, T - 4, 1);
  rect(ctx, trim, sx + 7, sy + 8, 2, 4);
  if (status === 'done') {
    // açılmış kapak
    rect(ctx, '#2a2030', sx + 3, sy + 3, T - 6, 3);
    return;
  }
  rect(ctx, '#3a1846', sx + 2, sy + 4, T - 4, 2);
  // göz
  const open = status === 'active' || ((frame >> 4) % 6) !== 0;
  rect(ctx, open ? '#f0abfc' : '#3a1846', sx + 6, sy + 1, 4, 2);
  if (open) rect(ctx, '#1a0a22', sx + 7, sy + 1, 2, 2);
  if (status === 'active') {
    ctx.globalAlpha = 0.35 + Math.sin(frame * 0.3) * 0.2;
    rect(ctx, '#e879f9', sx - 1, sy + 3, T + 2, 12);
    ctx.globalAlpha = 1;
  }
}

/** Sınav taşı: oyma dikili taş, rünü durumuna göre yanar. */
function drawTrialStone(ctx: CanvasRenderingContext2D, sx: number, sy: number, frame: number, status: RunPropState['status']): void {
  rect(ctx, 'rgba(0,0,0,0.35)', sx + 2, sy + T - 3, T - 4, 3);
  rect(ctx, '#5b5f73', sx + 4, sy + 1, 8, 14);
  rect(ctx, '#7a7f96', sx + 4, sy + 1, 8, 2);
  rect(ctx, '#41445a', sx + 10, sy + 3, 2, 12);
  const rune = status === 'done' ? '#4b5563' : status === 'active'
    ? ((frame >> 2) & 1 ? '#fde68a' : '#f59e0b')
    : '#93c5fd';
  rect(ctx, rune, sx + 7, sy + 4, 2, 6);
  rect(ctx, rune, sx + 6, sy + 6, 4, 1);
  rect(ctx, rune, sx + 6, sy + 11, 4, 1);
}

/** Diriliş totemi: oyma direk, tepesinde kalp alevi. */
function drawTotem(ctx: CanvasRenderingContext2D, sx: number, sy: number, frame: number, status: RunPropState['status']): void {
  rect(ctx, 'rgba(0,0,0,0.35)', sx + 3, sy + T - 3, T - 6, 3);
  rect(ctx, '#6b4423', sx + 6, sy + 4, 4, 11);
  rect(ctx, '#8a5a30', sx + 5, sy + 7, 6, 2);
  rect(ctx, '#8a5a30', sx + 5, sy + 11, 6, 2);
  if (status === 'done') {
    rect(ctx, '#3f3f46', sx + 6, sy + 1, 4, 3);
    return;
  }
  const flick = (frame >> 2) & 1;
  const flame = status === 'active' ? '#4ade80' : '#f87171';
  rect(ctx, flame, sx + 6, sy + 1 - flick, 4, 3 + flick);
  rect(ctx, '#fff1f2', sx + 7, sy + 2, 2, 1);
  if (status === 'active') {
    ctx.globalAlpha = 0.25 + Math.sin(frame * 0.2) * 0.12;
    ctx.strokeStyle = '#4ade80';
    ctx.lineWidth = 1;
    ctx.strokeRect(sx - 3.5, sy - 3.5, T + 7, T + 7);
    ctx.globalAlpha = 1;
  }
}

/** Sefer olaylarının nesneleri, zemin katmanında. */
export function renderRunProps(ctx: CanvasRenderingContext2D, state: GameState, camera: Camera, camX: number, camY: number, frame: number): void {
  const ev = state.runEvents;
  if (!ev) return;
  const props = ev.props;
  for (let i = 0; i < props.length; i++) {
    const p = props[i];
    const wx = p.x * T - T / 2;
    const wy = p.y * T - T / 2;
    if (!camera.isVisible(wx - 8, wy - 8, T + 16, T + 16)) continue;
    const sx = Math.floor(wx - camX);
    const sy = Math.floor(wy - camY);
    // Bekleyen nesnenin altında renkli halka: "buraya gel" işareti.
    if (p.status === 'idle') {
      ctx.globalAlpha = 0.28 + Math.sin(frame * 0.15 + i) * 0.12;
      ctx.strokeStyle = RUN_PROP_INFO[p.kind].color;
      ctx.lineWidth = 1;
      ctx.strokeRect(sx - 1.5, sy + T - 4.5, T + 3, 5);
      ctx.globalAlpha = 1;
    }
    if (p.kind === 'merchant') drawMerchant(ctx, sx, sy, frame, p.status === 'done');
    else if (p.kind === 'cursed_chest') drawCursedChest(ctx, sx, sy, frame, p.status);
    else if (p.kind === 'trial') drawTrialStone(ctx, sx, sy, frame, p.status);
    else drawTotem(ctx, sx, sy, frame, p.status);
  }
}

/** Hazine cücesinin altında altın parıltı: kaçan hedef uzaktan da seçilsin. */
export function renderGoblinGlow(ctx: CanvasRenderingContext2D, state: GameState, camX: number, camY: number, frame: number): void {
  const id = state.runEvents?.goblinId;
  if (!id) return;
  const m = state.monsters[id];
  if (!m || !m.alive) return;
  const sx = Math.floor(m.position.x * T - camX);
  const sy = Math.floor(m.position.y * T - camY);
  const r = 9 + ((frame >> 2) & 1);
  ctx.globalAlpha = 0.35;
  rect(ctx, '#facc15', sx - r, sy + 2, r * 2, 3);
  ctx.globalAlpha = 0.6 + Math.sin(frame * 0.4) * 0.3;
  // dört köşede parıltı
  rect(ctx, '#fff7cc', sx - 7, sy - 10 + ((frame >> 3) & 1), 1, 1);
  rect(ctx, '#fff7cc', sx + 6, sy - 6 - ((frame >> 3) & 1), 1, 1);
  rect(ctx, '#ffe08a', sx - 9, sy - 2, 1, 1);
  rect(ctx, '#ffe08a', sx + 8, sy - 12, 1, 1);
  ctx.globalAlpha = 1;
}

/** Kuşatma: doğma işaretleri (kırmızı, elit altın, boss büyük) ve XP taşları. */
export function renderHorde(ctx: CanvasRenderingContext2D, state: GameState, camera: Camera, camX: number, camY: number, frame: number, colorSafe: boolean): void {
  const h = state.horde;
  if (!h) return;
  const tels = h.telegraphs;
  for (let i = 0; i < tels.length; i++) {
    const t = tels[i];
    const wx = t.x * T;
    const wy = t.y * T;
    const size = t.boss ? 22 : t.elite ? 12 : 8;
    if (!camera.isVisible(wx - size, wy - size, size * 2, size * 2)) continue;
    const sx = Math.floor(wx - camX);
    const sy = Math.floor(wy - camY);
    const total = t.boss ? HORDE_TELEGRAPH_TICKS * 2 : t.elite ? HORDE_TELEGRAPH_TICKS + 8 : HORDE_TELEGRAPH_TICKS;
    const k = 1 - Math.max(0, Math.min(1, t.t / total)); // 0 → 1 doğuma yaklaştıkça
    const color = t.boss ? '#f43f5e' : t.elite ? '#facc15' : colorSafe ? '#ffffff' : '#ef4444';
    const r = Math.max(2, Math.floor(size * (1 - k * 0.55)));
    ctx.globalAlpha = 0.18 + k * 0.32;
    rect(ctx, color, sx - r, sy - Math.floor(r / 2), r * 2, r);
    ctx.globalAlpha = 0.55 + k * 0.45;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.strokeRect(sx - size + 0.5, sy - Math.floor(size / 2) + 0.5, size * 2 - 1, size - 1);
    // ortada çarpı: yer işareti
    rect(ctx, color, sx - 1, sy - 1, 2, 2);
    if (t.boss && (frame >> 2) & 1) {
      ctx.strokeRect(sx - size - 2.5, sy - Math.floor(size / 2) - 2.5, size * 2 + 5, size + 5);
    }
    ctx.globalAlpha = 1;
  }

  const gems = h.gems;
  for (let i = 0; i < gems.length; i++) {
    const g = gems[i];
    const wx = g.x * T;
    const wy = g.y * T;
    if (!camera.isVisible(wx - 4, wy - 6, 8, 10)) continue;
    const sx = Math.floor(wx - camX);
    const bob = Math.floor(Math.sin(frame * 0.18 + g.id) * 1.5);
    const sy = Math.floor(wy - camY) + bob;
    const big = g.v >= 10;
    const body = big ? '#60a5fa' : '#34d399';
    const hi = big ? '#dbeafe' : '#d1fae5';
    rect(ctx, 'rgba(0,0,0,0.3)', sx - 2, sy + 4 - bob, 4, 1);
    // elmas
    rect(ctx, body, sx - 1, sy - 3, 2, 1);
    rect(ctx, body, sx - 2, sy - 2, 4, 3);
    rect(ctx, body, sx - 1, sy + 1, 2, 1);
    rect(ctx, hi, sx - 1, sy - 2, 1, 1);
    if (big) rect(ctx, body, sx - 3, sy - 1, 6, 1);
  }
}
