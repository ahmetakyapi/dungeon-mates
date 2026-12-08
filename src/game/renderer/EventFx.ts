// ==========================================
// Dungeon Mates — sefer olayları ve Kuşatma çizimleri
//
// Gezgin tüccar, lanetli sandık, sınav taşı, diriliş totemi (GameState.runEvents),
// hazine cücesinin altın parıltısı, Kuşatma'nın doğma işaretleri ve XP taşları
// (GameState.horde). Hepsi zeminde, varlıkların altında; durumun kendisi sunucudan.
// Karede ayırma yok; olay nesneleri vektör ([event-vector]: yuvarlak şekil, gölge), sabit renkler.
// ==========================================

import type { GameState, RunPropState } from '../../../shared/types';
import { TILE_SIZE, HORDE_TELEGRAPH_TICKS, RUN_PROP_INFO } from '../../../shared/types';
import type { Camera } from './Camera';
import { TAU, dot, rr, rrLine, shadow } from './VectorDraw';

const T = TILE_SIZE;

/** Damla biçimli alev: (cx, by) tabanın ortası, h boy, w en. */
function flame(ctx: CanvasRenderingContext2D, cx: number, by: number, w: number, h: number, color: string): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(cx, by - h);
  ctx.quadraticCurveTo(cx + w, by - h * 0.35, cx, by);
  ctx.quadraticCurveTo(cx - w, by - h * 0.35, cx, by - h);
  ctx.fill();
}

/** Tüccar: kukuletalı pelerinli figür, elinde altın fener. (sx, sy) = karonun sol üstü. [event-vector] */
function drawMerchant(ctx: CanvasRenderingContext2D, sx: number, sy: number, frame: number, done: boolean): void {
  const bob = done ? 0 : Math.sin(frame * 0.12) * 0.8;
  const cx = sx + 7.5;
  const y = sy + bob;
  shadow(ctx, sx + 8, sy + T - 1.5, 6, 2);
  // pelerin: omuzdan etek ucuna genişleyen yumuşak çan
  ctx.fillStyle = done ? '#4a3f5a' : '#6d4aa8';
  ctx.beginPath();
  ctx.moveTo(cx - 3, y + 5);
  ctx.quadraticCurveTo(cx - 6, y + 11, cx - 5.5, y + 14.5);
  ctx.lineTo(cx + 5.5, y + 14.5);
  ctx.quadraticCurveTo(cx + 6, y + 11, cx + 3, y + 5);
  ctx.closePath();
  ctx.fill();
  // etek gölgesi ve ön yırtmaç
  rr(ctx, cx - 5.5, y + 12.5, 11, 2, 1, done ? '#3a3248' : '#4f3480');
  ctx.globalAlpha = 0.5;
  ctx.strokeStyle = done ? '#2c2538' : '#3d2766';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(cx, y + 7);
  ctx.lineTo(cx, y + 14);
  ctx.stroke();
  ctx.globalAlpha = 1;
  // kukuleta ve yüz
  dot(ctx, cx, y + 4.2, 3.6, done ? '#55496a' : '#7c5ac0');
  ctx.fillStyle = '#e9c39b';
  ctx.beginPath();
  ctx.ellipse(cx, y + 5, 2.2, 1.7, 0, 0, TAU);
  ctx.fill();
  dot(ctx, cx - 0.9, y + 4.9, 0.45, '#1b1424');
  dot(ctx, cx + 0.9, y + 4.9, 0.45, '#1b1424');
  // fener: sap, gövde, ışık
  const fx = sx + 13.5;
  const fy = y + 9;
  ctx.strokeStyle = '#3b2610';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(cx + 3.5, y + 8);
  ctx.lineTo(fx, fy - 1.5);
  ctx.stroke();
  if (!done) {
    ctx.globalAlpha = 0.22 + Math.sin(frame * 0.1) * 0.08;
    dot(ctx, fx, fy + 1.5, 3.4, '#facc15');
    ctx.globalAlpha = 1;
  }
  rr(ctx, fx - 1.6, fy - 0.5, 3.2, 4, 1, '#5b3a14');
  rr(ctx, fx - 0.9, fy + 0.3, 1.8, 2.4, 0.8, done ? '#7a6a3a' : '#ffe08a');
}

/** Lanetli sandık: mor kubbeli sandık, kapağında kırpışan göz. */
function drawCursedChest(ctx: CanvasRenderingContext2D, sx: number, sy: number, frame: number, status: RunPropState['status']): void {
  shadow(ctx, sx + 8, sy + T - 1.5, 7, 2);
  const done = status === 'done';
  const body = done ? '#3d2f44' : '#5a2a6e';
  const trim = done ? '#6b5a4a' : '#c58b2a';
  if (status === 'active') {
    ctx.globalAlpha = 0.3 + Math.sin(frame * 0.3) * 0.15;
    ctx.fillStyle = '#e879f9';
    ctx.beginPath();
    ctx.ellipse(sx + 8, sy + 9, 9.5, 7.5, 0, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  // gövde
  rr(ctx, sx + 2, sy + 7.5, 12, 7, 1.8, body);
  rr(ctx, sx + 2, sy + 12.5, 12, 2, 1, done ? '#2e2334' : '#43205a');
  if (done) {
    // geriye devrilmiş kapak, içi boş
    rr(ctx, sx + 3, sy + 6.5, 10, 2, 1, '#1a1320');
    rr(ctx, sx + 2.5, sy + 2.5, 11, 4, 2, '#2a2030');
    rrLine(ctx, sx + 2.5, sy + 2.5, 11, 4, 2, trim, 0.8);
  } else {
    // kubbeli kapak
    ctx.fillStyle = '#3a1846';
    ctx.beginPath();
    ctx.moveTo(sx + 2, sy + 8);
    ctx.quadraticCurveTo(sx + 8, sy + 1.5, sx + 14, sy + 8);
    ctx.closePath();
    ctx.fill();
  }
  // kuşaklar ve kilit
  ctx.strokeStyle = trim;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(sx + 2.5, sy + 8);
  ctx.lineTo(sx + 13.5, sy + 8);
  ctx.moveTo(sx + 5, sy + 8);
  ctx.lineTo(sx + 5, sy + 14);
  ctx.moveTo(sx + 11, sy + 8);
  ctx.lineTo(sx + 11, sy + 14);
  ctx.stroke();
  rr(ctx, sx + 6.8, sy + 8.5, 2.4, 3, 0.8, trim);
  if (done) return;
  // göz: badem biçimi, ara ara kırpar; etkinken hep açık
  const open = status === 'active' || ((frame >> 4) % 6) !== 0;
  ctx.fillStyle = open ? '#f0abfc' : '#5b2a6e';
  ctx.beginPath();
  ctx.ellipse(sx + 8, sy + 5, 2.4, open ? 1.2 : 0.35, 0, 0, TAU);
  ctx.fill();
  if (open) dot(ctx, sx + 8, sy + 5, 0.8, '#1a0a22');
}

/** Sınav taşı: oyma dikili taş, rünü durumuna göre yanar. */
function drawTrialStone(ctx: CanvasRenderingContext2D, sx: number, sy: number, frame: number, status: RunPropState['status']): void {
  shadow(ctx, sx + 8, sy + T - 1.5, 5.5, 2);
  // yuvarlak tepeli taş ve sağ yanın gölgesi
  ctx.fillStyle = '#5b5f73';
  ctx.beginPath();
  ctx.moveTo(sx + 3.5, sy + 15);
  ctx.lineTo(sx + 4, sy + 4);
  ctx.quadraticCurveTo(sx + 8, sy - 1, sx + 12, sy + 4);
  ctx.lineTo(sx + 12.5, sy + 15);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#41445a';
  ctx.beginPath();
  ctx.moveTo(sx + 10.5, sy + 15);
  ctx.lineTo(sx + 10.5, sy + 3);
  ctx.quadraticCurveTo(sx + 11.6, sy + 3.4, sx + 12, sy + 4);
  ctx.lineTo(sx + 12.5, sy + 15);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 0.6;
  ctx.strokeStyle = '#8a8fa6';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(sx + 5, sy + 3.6);
  ctx.quadraticCurveTo(sx + 7.5, sy + 1.2, sx + 9.5, sy + 2.4);
  ctx.stroke();
  ctx.globalAlpha = 1;
  const rune = status === 'done' ? '#4b5563' : status === 'active'
    ? ((frame >> 2) & 1 ? '#fde68a' : '#f59e0b')
    : '#93c5fd';
  if (status !== 'done') {
    ctx.globalAlpha = 0.25 + Math.sin(frame * 0.12) * 0.1;
    dot(ctx, sx + 7.8, sy + 8, 4, rune);
    ctx.globalAlpha = 1;
  }
  // rün: dikey çizgi, iki kol, alt çizgi
  ctx.strokeStyle = rune;
  ctx.lineWidth = 1.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(sx + 7.8, sy + 4.5);
  ctx.lineTo(sx + 7.8, sy + 10.5);
  ctx.moveTo(sx + 5.8, sy + 6);
  ctx.lineTo(sx + 7.8, sy + 7.5);
  ctx.lineTo(sx + 9.8, sy + 6);
  ctx.moveTo(sx + 6, sy + 12);
  ctx.lineTo(sx + 9.6, sy + 12);
  ctx.stroke();
  ctx.lineCap = 'butt';
}

/** Diriliş totemi: oyma direk, tepesinde kalp alevi. */
function drawTotem(ctx: CanvasRenderingContext2D, sx: number, sy: number, frame: number, status: RunPropState['status']): void {
  shadow(ctx, sx + 8, sy + T - 1.5, 4.5, 1.8);
  if (status === 'active') {
    ctx.globalAlpha = 0.28 + Math.sin(frame * 0.2) * 0.12;
    ctx.strokeStyle = '#4ade80';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(sx + 8, sy + T - 2, 9, 3.5, 0, 0, TAU);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  // direk, oyma halkalar, kanatlar
  rr(ctx, sx + 5.8, sy + 4, 4.4, 11.5, 1.6, '#6b4423');
  rr(ctx, sx + 4.6, sy + 7, 6.8, 2.2, 1.1, '#8a5a30');
  rr(ctx, sx + 4.6, sy + 11, 6.8, 2.2, 1.1, '#8a5a30');
  dot(ctx, sx + 7.1, sy + 5.6, 0.5, '#2a1a0c');
  dot(ctx, sx + 8.9, sy + 5.6, 0.5, '#2a1a0c');
  if (status === 'done') {
    dot(ctx, sx + 8, sy + 3, 1.6, '#3f3f46');
    return;
  }
  const lick = Math.sin(frame * 0.3) * 0.7;
  const col = status === 'active' ? '#4ade80' : '#f87171';
  ctx.globalAlpha = 0.3;
  dot(ctx, sx + 8, sy + 2, 3.5, col);
  ctx.globalAlpha = 1;
  flame(ctx, sx + 8, sy + 4.2, 2.6, 4.6 + lick, col);
  flame(ctx, sx + 8, sy + 4, 1.1, 2.2 + lick * 0.5, '#fff1f2');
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
      ctx.beginPath();
      ctx.ellipse(sx + T / 2, sy + T - 1.5, T / 2 + 2, 3, 0, 0, TAU);
      ctx.stroke();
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
  const sx = m.position.x * T - camX;
  const sy = m.position.y * T - camY;
  const r = 9 + Math.sin(frame * 0.2) * 0.8;
  ctx.globalAlpha = 0.35;
  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.ellipse(sx, sy + 3.5, r, 2.6, 0, 0, TAU);
  ctx.fill();
  // dört köşede parıltı: küçük yıldızlar
  const tw = Math.sin(frame * 0.15) * 0.8;
  ctx.globalAlpha = 0.6 + Math.sin(frame * 0.4) * 0.3;
  sparkle(ctx, sx - 7, sy - 10 + tw, 1.6, '#fff7cc');
  sparkle(ctx, sx + 6.5, sy - 6 - tw, 1.3, '#fff7cc');
  sparkle(ctx, sx - 9, sy - 2, 1.1, '#ffe08a');
  sparkle(ctx, sx + 8.5, sy - 12, 1.2, '#ffe08a');
  ctx.globalAlpha = 1;
}

/** Dört köşeli küçük parıltı. */
function sparkle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y - r * 1.6);
  ctx.quadraticCurveTo(x, y, x + r * 1.6, y);
  ctx.quadraticCurveTo(x, y, x, y + r * 1.6);
  ctx.quadraticCurveTo(x, y, x - r * 1.6, y);
  ctx.quadraticCurveTo(x, y, x, y - r * 1.6);
  ctx.fill();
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
    const sx = wx - camX;
    const sy = wy - camY;
    const total = t.boss ? HORDE_TELEGRAPH_TICKS * 2 : t.elite ? HORDE_TELEGRAPH_TICKS + 8 : HORDE_TELEGRAPH_TICKS;
    const k = 1 - Math.max(0, Math.min(1, t.t / total)); // 0 → 1 doğuma yaklaştıkça
    const color = t.boss ? '#f43f5e' : t.elite ? '#facc15' : colorSafe ? '#ffffff' : '#ef4444';
    // daralan dolu leke + sabit dış halka (yer işareti, elips: zemine yatık)
    const r = Math.max(2, size * (1 - k * 0.55));
    ctx.globalAlpha = 0.18 + k * 0.32;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(sx, sy, r, r / 2, 0, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 0.55 + k * 0.45;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(sx, sy, size - 0.5, size / 2 - 0.5, 0, 0, TAU);
    ctx.stroke();
    dot(ctx, sx, sy, 1.2, color);
    if (t.boss && (frame >> 2) & 1) {
      ctx.beginPath();
      ctx.ellipse(sx, sy, size + 3, size / 2 + 3, 0, 0, TAU);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  const gems = h.gems;
  for (let i = 0; i < gems.length; i++) {
    const g = gems[i];
    const wx = g.x * T;
    const wy = g.y * T;
    if (!camera.isVisible(wx - 4, wy - 6, 8, 10)) continue;
    const sx = wx - camX;
    const bob = Math.sin(frame * 0.18 + g.id) * 1.5;
    const sy = wy - camY + bob;
    const big = g.v >= 10;
    const body = big ? '#60a5fa' : '#34d399';
    const hi = big ? '#dbeafe' : '#d1fae5';
    const w = big ? 3.2 : 2.3;
    shadow(ctx, sx, sy + 4.5 - bob, w * 0.8, 0.9, 0.3);
    // elmas: dört köşeli taş, üst yüzde parlak yüz
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(sx, sy - 3.5);
    ctx.lineTo(sx + w, sy - 0.5);
    ctx.lineTo(sx, sy + 2.5);
    ctx.lineTo(sx - w, sy - 0.5);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = hi;
    ctx.beginPath();
    ctx.moveTo(sx, sy - 3.5);
    ctx.lineTo(sx + w * 0.45, sy - 1.6);
    ctx.lineTo(sx, sy - 0.5);
    ctx.lineTo(sx - w * 0.45, sy - 1.6);
    ctx.closePath();
    ctx.fill();
  }
}
