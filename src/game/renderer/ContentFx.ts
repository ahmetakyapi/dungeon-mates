// ==========================================
// Dungeon Mates — İçerik paketi 2 görselleri
//
// Canavarların ve boss'ların yere bıraktığı tehlike alanları (`GameState.dangers`),
// bağlar (sülüğün emişi, çırağın kalkanı, filizin kökü), lanetli kafatasının
// halkası ve çizimi henüz olmayan türler için basit gövde.
//
// Buradaki her şey saf çizimdir: durum tutulmaz, kare başına hiçbir şey
// allocate edilmez. Alanın şekli sunucunun sınadığı şekille birebir aynıdır
// (`shared/dangers.ts` → `dangerContains`).
// ==========================================

import { softDot } from './WorldFx';
import type { DangerState, GameState, MonsterState } from '../../../shared/types';
import { TILE_SIZE, TICK_MS, DANGER_LINE, DANGER_RING, DANGER_COLORS, HEAVY_TELL_TUNING, BLAST_READ, dangerExplodes, fuseBlinkOn } from '../../../shared/types';
import { GROUND_OFFSET_X, GROUND_OFFSET_Y } from './SkillFx';

const TAU = Math.PI * 2;
const DASH_ARM: number[] = [3, 2];
const DASH_LINK: number[] = [2, 2];
const NO_DASH: number[] = [];

/** Renk körlüğü dostu çift (GameRenderer telegraph'larıyla aynı). */
const HC_ARM = '#38bdf8';
const HC_NOW = '#fde047';

/**
 * Sıcak zemin (lav perdesi): turuncu/kırmızı kenar turuncu zeminde kaybolur.
 * Açıkken her tehlike kenarının altına koyu, biraz kalın bir çizgi çekilir —
 * çift kenar her zeminde okunur. GameRenderer kat başına ayarlar.
 */
let hotGround = false;
const HOT_UNDER = '#120403';
/** [readability] Bright core line drawn inside every edge on hot ground. */
const HOT_CORE = '#fff7ed';

export function setHotGround(on: boolean): void {
  hotGround = on;
}

/**
 * [blast-read] Ticks since the state arrived (0..1): `armLeft` steps at 20 Hz,
 * so the countdown disc moved in 50 ms jumps. The renderer sets it each frame;
 * every arming fill and the final beat read the smoothed progress.
 */
let armAge = 0;
export function setArmAge(ticks: number): void {
  armAge = ticks < 0 ? 0 : ticks > 1 ? 1 : ticks;
}

/** Arming progress 0..1, smoothed between server ticks. */
function armProgress(d: DangerState): number {
  if (d.armTotal <= 0) return 1;
  const left = d.armLeft - armAge;
  return 1 - (left > 0 ? left : 0) / d.armTotal;
}


/**
 * Stroke the current path. On hot ground (lava act) an edge is three lines:
 * a dark, wide outer band, the edge colour, and a thin bright core — red on
 * red lava read as nothing; dark + bright reads on any floor.
 */
export function strokeEdge(ctx: CanvasRenderingContext2D): void {
  if (hotGround) {
    const style = ctx.strokeStyle;
    const lw = ctx.lineWidth;
    const a = ctx.globalAlpha;
    ctx.strokeStyle = HOT_UNDER;
    ctx.lineWidth = lw + 2.2;
    ctx.globalAlpha = Math.min(1, a * 0.95 + 0.15);
    ctx.stroke();
    ctx.strokeStyle = style;
    ctx.lineWidth = lw + 0.4;
    ctx.globalAlpha = Math.min(1, a + 0.1);
    ctx.stroke();
    ctx.strokeStyle = HOT_CORE;
    ctx.lineWidth = Math.max(0.35, lw * 0.4);
    ctx.globalAlpha = a * 0.85;
    ctx.stroke();
    ctx.strokeStyle = style;
    ctx.lineWidth = lw;
    ctx.globalAlpha = a;
    return;
  }
  ctx.stroke();
}

/**
 * [readability] On hot ground the warm arming colours (blast, fire, brand,
 * burrow: the boss stamps and the fire trails) turn to a cold accent while they
 * arm: orange-on-lava was the one place a danger shape could vanish. Once
 * landed, a lingering zone keeps its own colour.
 */
const HOT_ARM = { arm: '#67e8f9', core: '#cffafe', glow: '#ffffff' };
function armPalette(kind: DangerState['kind']): { arm: string; core: string; glow: string } {
  if (hotGround && (kind === 'blast' || kind === 'fire' || kind === 'brand' || kind === 'burrow')) return HOT_ARM;
  return DANGER_COLORS[kind];
}

/**
 * [calm-telegraph] Many shapes at once (Kael's spinning arms and the fire pools
 * they leave, a ring of stamps, Dorvan's circle on every hero): each with the
 * hot three-line edge and a marching dash, eight overlapping lanes read as a
 * tangle. Above `CALM_DANGERS` shapes in view the frame goes calm: lanes become soft
 * filled bands with one thin solid edge, small circles one thin edge; only a
 * large circle (`CALM_BIG_R` tiles and up) keeps the three-line edge. The cold
 * arming accent stays. Set once per frame by `renderDangers`, read by the edge pass.
 */
const CALM_DANGERS = 3;
const CALM_BIG_R = 2.5;
const CALM_LANE_FILL = 0.55;
const CALM_EDGE_W = 0.75;
let calm = false;

/** Stroke an edge: the hot three-line edge, or (calm frame, small shape) one thin line. */
function edgeStroke(ctx: CanvasRenderingContext2D, big: boolean): void {
  if (!calm || big) { strokeEdge(ctx); return; }
  const lw = ctx.lineWidth;
  ctx.lineWidth = CALM_EDGE_W;
  ctx.stroke();
  ctx.lineWidth = lw;
}

/** [calm-telegraph] Is this frame calm (set by `renderDangers`)? GameRenderer's landing flash reads it. */
export function dangerFrameCalm(): boolean {
  return calm;
}

/**
 * [heavy-tell] Every arming ground shape is a heavy hit on the server (`heavyHitMult`): over the last 30%
 * of its arming it pulses red-white like a heavy monster telegraph, quickening toward the landing.
 * Fuse kinds (blast, fire, brand, burrow) keep their own countdown look. Calm frame: only big circles.
 * GameRenderer sets the clock once per frame.
 */
let tellNowMs = 0;
let tellReduced = false;
export function setTellClock(nowMs: number, reducedMotion: boolean): void {
  tellNowMs = nowMs;
  tellReduced = reducedMotion;
}
/** [heavy-tell] Kinds that pulse and flash on landing (the fuse kinds are another look). */
export function isTellDanger(kind: DangerState['kind']): boolean {
  return kind !== 'blast' && kind !== 'fire' && kind !== 'brand' && kind !== 'burrow';
}
function dangerPulse(d: DangerState, p: number, big: boolean): number {
  const T = HEAVY_TELL_TUNING;
  if (p < T.pulseFrom || !isTellDanger(d.kind)) return 0;
  if (calm && (!big || d.shape === DANGER_LINE)) return 0;
  if (tellReduced) return 0.6;
  const u = (p - T.pulseFrom) / (1 - T.pulseFrom);
  return 0.5 + 0.5 * Math.sin(tellNowMs * 0.001 * (T.pulseRate0 + (T.pulseRate1 - T.pulseRate0) * u));
}

function strokeRectEdge(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  edgeStroke(ctx, false);
}

/** Deterministik 0..1. */
const hash01 = (n: number): number => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/** id'den sabit bir tohum — aynı alan her karede aynı benekleri çizer. */
const seedOf = (id: string): number => {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) & 0xffff;
  return h;
};

function drawDanger(
  ctx: CanvasRenderingContext2D, d: DangerState, sx: number, sy: number, frame: number, highContrast: boolean,
): void {
  const arming = d.armLeft > 0;
  const pal = arming ? armPalette(d.kind) : DANGER_COLORS[d.kind];
  const p = armProgress(d);
  const imminent = arming && p > 0.8;
  const r = d.radius * TILE_SIZE;
  const seed = seedOf(d.id);

  let edge: string;
  let fill: string;
  let fillAlpha: number;
  let edgeAlpha: number;
  if (arming) {
    // [blast-read] A bomb blinks faster and faster (steady at the end): the edge
    // flicks to its bright colour on each beat. Calm frame: only the last 30%.
    const blink = dangerExplodes(d.kind) && (!calm || p > 0.7) && fuseBlinkOn(p, d.armTotal * TICK_MS);
    edge = highContrast ? (imminent || blink ? HC_NOW : HC_ARM) : (imminent || blink ? pal.glow : pal.arm);
    fill = highContrast ? HC_ARM : pal.arm;
    fillAlpha = 0.10 + p * 0.22 + (blink ? 0.05 : 0);
    edgeAlpha = imminent || blink ? 0.95 : 0.5 + p * 0.3;
  } else {
    // Kalıcı alan: sönerken solar, kenarı nabız gibi atar.
    const left = d.lingerTotal > 0 ? d.lingerLeft / d.lingerTotal : 0;
    edge = pal.core;
    fill = pal.arm;
    fillAlpha = 0.16 + Math.min(1, left * 3) * 0.16;
    edgeAlpha = 0.35 + Math.sin(frame * 0.2 + seed) * 0.12;
  }

  ctx.save();
  if (d.shape === DANGER_LINE) {
    const len = d.length * TILE_SIZE;
    ctx.translate(sx, sy);
    ctx.rotate(Math.atan2(d.dirY, d.dirX));
    // [calm-telegraph] Overlapping lanes: lighter fill (stacks stay soft), no marching dash.
    const laneFill = calm ? fillAlpha * CALM_LANE_FILL : fillAlpha;
    ctx.globalAlpha = laneFill;
    ctx.fillStyle = fill;
    ctx.fillRect(0, -r, len, r * 2);
    if (arming) {
      // Dolgu baştan uca ilerler; uca vardığında vurur.
      ctx.globalAlpha = laneFill + (calm ? 0.12 : 0.18);
      ctx.fillRect(0, -r, len * p, r * 2);
      if (!calm) {
        ctx.setLineDash(DASH_ARM);
        ctx.lineDashOffset = -frame * 0.6;
      }
    } else {
      ctx.globalAlpha = 0.55;
      const bubble = softDot(pal.glow);
      for (let i = 0; i < 6; i++) {
        const u = hash01(seed + i * 7.3);
        const v = hash01(seed + i * 3.1 + 5);
        const bob = (frame * 0.4 + i * 5) % 6;
        if (bubble) ctx.drawImage(bubble, u * len - 1.1, (v * 2 - 1) * r - bob * 0.5 - 1.1, 2.2, 2.2);
      }
    }
    ctx.globalAlpha = calm ? edgeAlpha * 0.8 : edgeAlpha;
    ctx.strokeStyle = edge;
    ctx.lineWidth = 1;
    strokeRectEdge(ctx, 0.5, -r + 0.5, len - 1, r * 2 - 1);
  } else if (d.shape === DANGER_RING) {
    // Halka: iç daire güvenli. Dolgu içten dışa kalınlaşır; dış kenara değince vurur.
    const ri = (d.inner ?? 0) * TILE_SIZE;
    ctx.globalAlpha = fillAlpha;
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, TAU);
    ctx.arc(sx, sy, ri, 0, TAU, true);
    ctx.fill();
    if (arming) {
      ctx.globalAlpha = fillAlpha + 0.2;
      ctx.beginPath();
      ctx.arc(sx, sy, ri + (r - ri) * p, 0, TAU);
      ctx.arc(sx, sy, ri, 0, TAU, true);
      ctx.fill();
      ctx.setLineDash(DASH_ARM);
      ctx.lineDashOffset = -frame * 0.6;
    }
    const bigRing = d.radius >= CALM_BIG_R;
    ctx.globalAlpha = edgeAlpha;
    ctx.strokeStyle = edge;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, TAU);
    edgeStroke(ctx, bigRing);
    ctx.beginPath();
    ctx.arc(sx, sy, ri, 0, TAU);
    edgeStroke(ctx, bigRing);
  } else {
    ctx.globalAlpha = fillAlpha;
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, TAU);
    ctx.fill();
    if (arming) {
      // İç disk büyür; kenara değdiği an vuruş anıdır.
      ctx.globalAlpha = fillAlpha + 0.18;
      ctx.beginPath();
      ctx.arc(sx, sy, r * p, 0, TAU);
      ctx.fill();
      ctx.setLineDash(DASH_ARM);
      ctx.lineDashOffset = -frame * 0.6;
    } else {
      ctx.globalAlpha = 0.6;
      const bubble = softDot(pal.glow);
      for (let i = 0; i < 7; i++) {
        const a = hash01(seed + i * 2.7) * TAU + frame * 0.01;
        const rr = Math.sqrt(hash01(seed + i * 9.1)) * (r - 1);
        const bob = (frame * 0.4 + i * 4) % 5;
        if (bubble) ctx.drawImage(bubble, sx + Math.cos(a) * rr - 1.1, sy + Math.sin(a) * rr - bob * 0.6 - 1.1, 2.2, 2.2);
      }
    }
    ctx.globalAlpha = edgeAlpha;
    ctx.strokeStyle = edge;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, TAU);
    edgeStroke(ctx, d.radius >= CALM_BIG_R);
    // Damga: dönen dört çentik; kilitlenince (artık takip etmiyor) dolu çarpı.
    if (d.kind === 'brand' && arming) {
      const locked = d.lockAt !== undefined && d.armLeft <= d.lockAt;
      ctx.setLineDash(NO_DASH);
      ctx.globalAlpha = locked ? 0.95 : 0.7;
      ctx.strokeStyle = locked ? pal.glow : pal.core;
      const spin = locked ? 0 : frame * 0.08;
      ctx.beginPath();
      for (let i = 0; i < 4; i++) {
        const a = spin + (i * TAU) / 4;
        ctx.moveTo(sx + Math.cos(a) * r * 0.35, sy + Math.sin(a) * r * 0.35);
        ctx.lineTo(sx + Math.cos(a) * r * 0.75, sy + Math.sin(a) * r * 0.75);
      }
      ctx.stroke();
    }
  }
  ctx.setLineDash(NO_DASH);
  ctx.lineDashOffset = 0;
  ctx.restore();
  ctx.globalAlpha = 1;
}

/** Zemin katmanı: tüm tehlike alanları. Varlıklardan önce çizilir. */
export function renderDangers(
  ctx: CanvasRenderingContext2D, state: GameState, camX: number, camY: number,
  viewW: number, viewH: number, frame: number, highContrast: boolean,
): void {
  const dangers = state.dangers;
  calm = false;
  if (!dangers) return;
  // [calm-telegraph] Count the shapes in view first (arming and lingering: a
  // dozen fire pools left by Kael's arms each with a three-line edge stacked
  // into red concentric rings): many at once → calm frame.
  let shown = 0;
  for (const id in dangers) {
    const d = dangers[id];
    const sx = Math.floor(d.position.x * TILE_SIZE - camX) + GROUND_OFFSET_X;
    const sy = Math.floor(d.position.y * TILE_SIZE - camY) + GROUND_OFFSET_Y;
    const reach = (d.shape === DANGER_LINE ? d.length + d.radius : d.radius) * TILE_SIZE;
    if (sx + reach < 0 || sy + reach < 0 || sx - reach > viewW || sy - reach > viewH) continue;
    shown++;
  }
  calm = shown > CALM_DANGERS;
  for (const id in dangers) {
    const d = dangers[id];
    const sx = Math.floor(d.position.x * TILE_SIZE - camX) + GROUND_OFFSET_X;
    const sy = Math.floor(d.position.y * TILE_SIZE - camY) + GROUND_OFFSET_Y;
    const reach = (d.shape === DANGER_LINE ? d.length + d.radius : d.radius) * TILE_SIZE;
    if (sx + reach < 0 || sy + reach < 0 || sx - reach > viewW || sy - reach > viewH) continue;
    drawDanger(ctx, d, sx, sy, frame, highContrast);
  }
}

/**
 * Okunabilirlik geçişi: kurulmakta olan tehlike alanlarının yalnız kenarı,
 * parçacık ve vuruş efektlerinin ÜSTÜNE yeniden çizilir. Ne kadar efekt
 * patlarsa patlasın kırmızı alanın sınırı görünür kalır.
 */
export function renderDangerEdges(
  ctx: CanvasRenderingContext2D, state: GameState, camX: number, camY: number,
  viewW: number, viewH: number, highContrast: boolean,
): void {
  const dangers = state.dangers;
  if (!dangers) return;
  for (const id in dangers) {
    const d = dangers[id];
    if (d.armLeft <= 0) continue;
    const sx = Math.floor(d.position.x * TILE_SIZE - camX) + GROUND_OFFSET_X;
    const sy = Math.floor(d.position.y * TILE_SIZE - camY) + GROUND_OFFSET_Y;
    const r = d.radius * TILE_SIZE;
    const reach = (d.shape === DANGER_LINE ? d.length + d.radius : d.radius) * TILE_SIZE;
    if (sx + reach < 0 || sy + reach < 0 || sx - reach > viewW || sy - reach > viewH) continue;
    const p = armProgress(d);
    const imminent = p > 0.8;
    // [calm-telegraph] In a calm frame only lanes about to land are redrawn over the effects.
    if (calm && d.shape === DANGER_LINE && !imminent) continue;
    const pal = armPalette(d.kind);
    const big = d.radius >= CALM_BIG_R;
    // [blast-read] Final beat: the whole shape goes white just before it blows — "now".
    if (dangerExplodes(d.kind)) {
      const remMs = (1 - p) * d.armTotal * TICK_MS;
      if (remMs <= BLAST_READ.finalBeatMs) {
        ctx.globalAlpha = (0.16 + (1 - remMs / BLAST_READ.finalBeatMs) * 0.4) * (calm ? 0.7 : 1);
        ctx.fillStyle = highContrast ? HC_NOW : '#ffffff';
        if (d.shape === DANGER_LINE) {
          ctx.save();
          ctx.translate(sx, sy);
          ctx.rotate(Math.atan2(d.dirY, d.dirX));
          ctx.fillRect(0, -r, d.length * TILE_SIZE, r * 2);
          ctx.restore();
        } else {
          ctx.beginPath();
          ctx.arc(sx, sy, r, 0, TAU);
          ctx.fill();
        }
      }
    }
    // [heavy-tell] A pulsing shape keeps its arming colour: the white pulse is its "now".
    const pulse = dangerPulse(d, p, big);
    const now = imminent && pulse <= 0;
    ctx.strokeStyle = highContrast ? (now ? HC_NOW : HC_ARM) : (now ? pal.glow : pal.arm);
    ctx.globalAlpha = calm ? (imminent ? 0.75 : 0.45) : (imminent ? 0.9 : 0.55);
    ctx.lineWidth = pulse > 0 ? 1.3 : 1;
    if (d.shape === DANGER_LINE) {
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(Math.atan2(d.dirY, d.dirX));
      strokeRectEdge(ctx, 0.5, -r + 0.5, d.length * TILE_SIZE - 1, r * 2 - 1);
      if (pulse > 0) {
        ctx.globalAlpha = 0.2 + pulse * 0.65;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      ctx.restore();
      continue;
    } else if (d.shape === DANGER_RING) {
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, TAU);
      edgeStroke(ctx, big);
      ctx.beginPath();
      ctx.arc(sx, sy, (d.inner ?? 0) * TILE_SIZE, 0, TAU);
      edgeStroke(ctx, big);
    } else {
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, TAU);
      edgeStroke(ctx, big);
    }
    if (pulse > 0) {
      ctx.globalAlpha = 0.2 + pulse * 0.65;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, TAU);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
}

const LINK_COLOR: Readonly<Record<string, string>> = {
  dark_nun: '#86efac',
  void_leech: '#c084fc',
  cultist: '#a78bfa',
  mushroom: '#4ade80',
};

/**
 * Zemin katmanı: bağlar ve halkalar. Bağ, kaynağı vurarak kesilir; çizgi
 * oyuncuya kimi vurması gerektiğini gösterir.
 */
export function renderMonsterLinks(
  ctx: CanvasRenderingContext2D, state: GameState, monsters: MonsterState[],
  camX: number, camY: number, frame: number,
): void {
  for (let i = 0; i < monsters.length; i++) {
    const m = monsters[i];
    if (!m.alive || m.hidden) continue;
    const mx = Math.floor(m.position.x * TILE_SIZE - camX) + GROUND_OFFSET_X;
    const my = Math.floor(m.position.y * TILE_SIZE - camY) + GROUND_OFFSET_Y;

    if (m.auraRadius !== undefined && m.auraRadius > 0) {
      ctx.globalAlpha = 0.07;
      ctx.fillStyle = '#a855f7';
      ctx.beginPath();
      ctx.arc(mx, my, m.auraRadius * TILE_SIZE, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = 0.45 + Math.sin(frame * 0.12) * 0.12;
      ctx.strokeStyle = '#d8b4fe';
      ctx.lineWidth = 1;
      ctx.setLineDash(DASH_LINK);
      ctx.lineDashOffset = frame * 0.3;
      ctx.beginPath();
      ctx.arc(mx, my, m.auraRadius * TILE_SIZE, 0, TAU);
      ctx.stroke();
      ctx.setLineDash(NO_DASH);
      ctx.lineDashOffset = 0;
      ctx.globalAlpha = 1;
    }

    const tid = m.tetherId;
    if (tid === undefined) continue;
    const target = state.players[tid] ?? state.monsters[tid];
    if (!target || !target.alive) continue;
    const tx = Math.floor(target.position.x * TILE_SIZE - camX) + GROUND_OFFSET_X;
    const ty = Math.floor(target.position.y * TILE_SIZE - camY) + GROUND_OFFSET_Y - 4;
    const color = LINK_COLOR[m.type] ?? '#e9d5ff';
    ctx.globalAlpha = 0.75;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.setLineDash(DASH_LINK);
    ctx.lineDashOffset = -frame * 0.8;
    ctx.beginPath();
    ctx.moveTo(mx, my - 4);
    ctx.lineTo(tx, ty);
    ctx.stroke();
    ctx.setLineDash(NO_DASH);
    ctx.lineDashOffset = 0;
    // Akan damla: kaynaktan hedefe (ya da hedeften kaynağa) ilerler.
    const t = (frame % 20) / 20;
    ctx.globalAlpha = 0.95;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(Math.floor(tx + (mx - tx) * t) - 1, Math.floor(ty + (my - 4 - ty) * t) - 1, 2, 2);
    ctx.globalAlpha = 1;
  }
}

/** Varlık üstü işaretler: kalkanlı (kalkan halkası) ve güçlenmiş (kızıl ok). */
export function drawMonsterMarks(
  ctx: CanvasRenderingContext2D, m: MonsterState, sx: number, sy: number, size: number, frame: number,
): void {
  if (m.warded) {
    const cx = sx + size / 2;
    const cy = sy + size / 2;
    ctx.globalAlpha = 0.55 + Math.sin(frame * 0.25) * 0.15;
    ctx.strokeStyle = '#c4b5fd';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(cx, cy, size * 0.75, size * 0.85, 0, 0, TAU);
    ctx.stroke();
    ctx.globalAlpha = 0.1;
    ctx.fillStyle = '#a78bfa';
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  if (m.empowered) {
    const cx = Math.floor(sx + size / 2);
    const top = Math.floor(sy - 6 - (frame % 12 < 6 ? 0 : 1));
    ctx.fillStyle = '#f0abfc';
    ctx.fillRect(cx, top, 1, 1);
    ctx.fillRect(cx - 1, top + 1, 3, 1);
    ctx.fillRect(cx - 2, top + 2, 5, 1);
  }
  if (m.casting && (m.type === 'deep_ranger' || m.type === 'cultist' || m.type === 'void_leech')) {
    // Kesilebilir büyü: başının üstünde yanıp sönen işaret — "şimdi vur".
    const cx = Math.floor(sx + size / 2);
    const top = Math.floor(sy - 9);
    ctx.fillStyle = frame % 8 < 4 ? '#fde047' : '#ffffff';
    ctx.fillRect(cx, top, 1, 3);
    ctx.fillRect(cx, top + 4, 1, 1);
  }
  // [poise-hud] (10 Ara 2026, sahibi: "bossun altındaki can falan da tuhaf oldu"): the poise line at the
  // feet read as a second, broken health bar; it lives under the HUD boss bar now (hud/Frames.tsx).
  if (m.exposed) drawBossExposed(ctx, m.exposed, sx, sy, size, frame);
}

/**
 * Boss açığı (BossPoise): başının üstünde dönen üç yıldız ve ayağında yanıp
 * sönen altın halka — "şimdi vur". Denge kırıldıysa (break) halka daha geniş
 * ve turuncu; yorgunlukta (exhaust) soluk altın.
 */
function drawBossExposed(
  ctx: CanvasRenderingContext2D, kind: 'exhaust' | 'break', sx: number, sy: number, size: number, frame: number,
): void {
  const cx = sx + size / 2;
  const broken = kind === 'break';
  ctx.globalAlpha = 0.45 + Math.sin(frame * 0.35) * 0.2;
  ctx.strokeStyle = broken ? '#fb923c' : '#fde68a';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.ellipse(cx, sy + size - 1, size * (broken ? 0.62 : 0.5), size * (broken ? 0.2 : 0.16), 0, 0, TAU);
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.fillStyle = broken ? '#fdba74' : '#fef3c7';
  const top = sy - 5;
  for (let i = 0; i < 3; i++) {
    const a = frame * 0.18 + (i * TAU) / 3;
    const x = Math.floor(cx + Math.cos(a) * size * 0.32);
    const y = Math.floor(top + Math.sin(a) * 2);
    ctx.fillRect(x, y - 1, 1, 3);
    ctx.fillRect(x - 1, y, 3, 1);
  }
}

/**
 * Boyalı görseli yüklenmemiş (ya da hiç olmayan) yeni türler için gövde:
 * türün rengiyle boyanmış, iki gözlü yuvarlak bir kütle. Önbelleğe çizilir.
 */
export function drawFallbackMonster(
  ctx: CanvasRenderingContext2D, x: number, y: number, size: number, color: string, frame: number,
): void {
  const bob = frame % 8 < 4 ? 0 : 1;
  const w = Math.max(6, Math.floor(size) - 4);
  const h = Math.max(6, Math.floor(size) - 4 - bob);
  const x0 = Math.floor(x) + 2;
  const y0 = Math.floor(y) + 2 + bob;
  ctx.fillStyle = '#0b0b12';
  ctx.fillRect(x0 + 1, y0 - 1, w - 2, h + 2);
  ctx.fillRect(x0 - 1, y0 + 1, w + 2, h - 2);
  ctx.fillStyle = color;
  ctx.fillRect(x0 + 1, y0, w - 2, h);
  ctx.fillRect(x0, y0 + 1, w, h - 2);
  ctx.globalAlpha = 0.3;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(x0 + 2, y0 + 1, Math.max(2, Math.floor(w / 3)), 1);
  ctx.fillStyle = '#000000';
  ctx.fillRect(x0 + 1, y0 + h - 2, w - 2, 1);
  ctx.globalAlpha = 1;
  const ey = y0 + Math.floor(h * 0.4);
  const gap = Math.max(1, Math.floor(w / 4));
  ctx.fillStyle = '#fef08a';
  ctx.fillRect(x0 + gap, ey, 2, 2);
  ctx.fillRect(x0 + w - gap - 2, ey, 2, 2);
  ctx.fillStyle = '#0b0b12';
  ctx.fillRect(x0 + gap + 1, ey + 1, 1, 1);
  ctx.fillRect(x0 + w - gap - 2, ey + 1, 1, 1);
}

/** Derin Nişancı'nın oku: ince, parlak, yönüne uzanan çizgi. */
export function drawSniperBolt(
  ctx: CanvasRenderingContext2D, x: number, y: number, vx: number, vy: number,
): void {
  const len = Math.hypot(vx, vy) || 1;
  const ux = vx / len;
  const uy = vy / len;
  ctx.fillStyle = '#7dd3fc';
  for (let i = 1; i <= 6; i++) {
    ctx.globalAlpha = 1 - i * 0.14;
    ctx.fillRect(Math.floor(x - ux * i * 1.5), Math.floor(y - uy * i * 1.5), 1, 1);
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#f0f9ff';
  ctx.fillRect(Math.floor(x) - 1, Math.floor(y) - 1, 2, 2);
}
