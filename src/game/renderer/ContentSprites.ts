// Procedural pixel sprites for the content pack: five monsters, their three
// projectiles, and the two room props (Sunak altar, Meydan brazier).
//
// Same rules as SpriteRenderer: fillRect only, integer pixels, no allocation.
// Monster functions draw into the sprite cache, inside a box of
// floor(16 × MONSTER_STATS.size) pixels whose top-left is (x, y).
//
// Frame convention (see SpriteRenderer.drawMonster → CONTENT_MONSTERS):
//   0..11  movement / attack cycle
//   12..17 idle loop (slower, six steps)
import type { Direction } from '../../../shared/types';
import { TAU, dot, shadow } from './VectorDraw';

const px = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string): void => {
  ctx.fillStyle = color;
  ctx.fillRect(Math.floor(x), Math.floor(y), w, h);
};

/** First frame index of the idle loop, and its length. */
export const CONTENT_IDLE_BASE = 12;
export const CONTENT_IDLE_FRAMES = 6;

const STEP = [0, -1, 0, 1] as const;
const BREATH = [0, 0, 1, 1, 1, 0] as const;
const HOVER = [0, -1, -1, 0, 1, 1] as const;

// ---------------------------------------------------------------------------
// Fitilci (bomber) — 12×12. A hooded runt hauling a bomb bigger than its head.
// Windup: the bomb strobes red/white and the body shakes.
export function drawBomber(ctx: CanvasRenderingContext2D, x: number, y: number, frame: number, attacking: boolean): void {
  const idle = frame >= CONTENT_IDLE_BASE;
  const t = idle ? frame - CONTENT_IDLE_BASE : frame;
  const bob = idle ? BREATH[t % 6] : STEP[t % 4];
  const shake = attacking ? (t % 2 === 0 ? -1 : 1) : 0;
  const bx = x + shake;

  // Legs
  if (idle) {
    px(ctx, bx + 4, y + 10, 1, 2, '#78350f');
    px(ctx, bx + 7, y + 10, 1, 2, '#78350f');
  } else {
    const stride = t % 4 < 2 ? 0 : 1;
    px(ctx, bx + 4 - stride, y + 10, 1, 2 - stride, '#78350f');
    px(ctx, bx + 7 + stride, y + 10 + stride, 1, 2 - stride, '#78350f');
  }

  // Body — amber hood, dark face slit, two eyes
  px(ctx, bx + 3, y + 6 + bob, 6, 4, '#b45309');
  px(ctx, bx + 4, y + 5 + bob, 4, 1, '#d97706');
  px(ctx, bx + 3, y + 9 + bob, 6, 1, '#92400e');
  px(ctx, bx + 4, y + 7 + bob, 4, 1, '#1c1917');
  px(ctx, bx + 4, y + 7 + bob, 1, 1, attacking ? '#ffffff' : '#fde68a');
  px(ctx, bx + 7, y + 7 + bob, 1, 1, attacking ? '#ffffff' : '#fde68a');
  // Arms up, holding the bomb
  px(ctx, bx + 2, y + 4 + bob, 1, 3, '#d97706');
  px(ctx, bx + 9, y + 4 + bob, 1, 3, '#d97706');

  // Bomb
  const hot = attacking && t % 2 === 0;
  const shell = hot ? '#ef4444' : '#18181b';
  px(ctx, bx + 3, y + 1 + bob, 6, 4, shell);
  px(ctx, bx + 4, y + bob, 4, 1, shell);
  px(ctx, bx + 4, y + 5 + bob, 4, 1, hot ? '#b91c1c' : '#09090b');
  px(ctx, bx + 4, y + 1 + bob, 1, 1, hot ? '#fecaca' : '#52525b');
  if (attacking && !hot) px(ctx, bx + 5, y + 2 + bob, 2, 2, '#fca5a5');
  // Fuse + spark
  px(ctx, bx + 7, y - 1 + bob < y ? y : y - 1 + bob, 1, 1, '#a16207');
  const spark = t % 3;
  px(ctx, bx + 8, y + (spark === 0 ? 0 : spark === 1 ? 1 : 0) + (bob > 0 ? bob : 0), 1, 1, spark === 1 ? '#ffffff' : '#fbbf24');
  if (spark === 2 || attacking) px(ctx, bx + 9, y + (bob > 0 ? bob : 0), 1, 1, '#f97316');
}

// ---------------------------------------------------------------------------
// Kemik Büyücüsü (bone mage) — 16×16. Hooded skull, violet robe, a staff topped
// with a skull-light. Attacking / casting: both arms up, the light flares.
export function drawBoneMage(ctx: CanvasRenderingContext2D, x: number, y: number, frame: number, attacking: boolean): void {
  const idle = frame >= CONTENT_IDLE_BASE;
  const t = idle ? frame - CONTENT_IDLE_BASE : frame;
  const bob = idle ? BREATH[t % 6] : STEP[t % 4];
  const sway = idle ? 0 : (t % 4 < 2 ? 0 : 1);

  // Robe
  px(ctx, x + 4, y + 7 + bob, 8, 7 - bob, '#4c1d95');
  px(ctx, x + 3, y + 11, 10, 3, '#4c1d95');
  px(ctx, x + 5, y + 7 + bob, 1, 7 - bob, '#5b21b6');
  px(ctx, x + 10, y + 8 + bob, 1, 6 - bob, '#3b0764');
  // Tattered hem — sways when walking
  px(ctx, x + 3 + sway, y + 14, 2, 1, '#3b0764');
  px(ctx, x + 7 - sway, y + 14, 2, 1, '#3b0764');
  px(ctx, x + 11 + sway, y + 14, 2, 1, '#3b0764');
  // Rib sash
  px(ctx, x + 6, y + 9 + bob, 4, 1, '#e5e7eb');
  px(ctx, x + 7, y + 10 + bob, 2, 1, '#d1d5db');

  // Hood + skull
  px(ctx, x + 4, y + 1 + bob, 8, 6, '#3b0764');
  px(ctx, x + 5, y + bob, 6, 1, '#4c1d95');
  px(ctx, x + 5, y + 2 + bob, 6, 4, '#e5e7eb');
  px(ctx, x + 6, y + 6 + bob, 4, 1, '#d1d5db');
  px(ctx, x + 6, y + 3 + bob, 1, 2, '#1e1b4b');
  px(ctx, x + 9, y + 3 + bob, 1, 2, '#1e1b4b');
  px(ctx, x + 6, y + 3 + bob, 1, 1, attacking ? '#f0abfc' : '#a78bfa');
  px(ctx, x + 9, y + 3 + bob, 1, 1, attacking ? '#f0abfc' : '#a78bfa');
  px(ctx, x + 7, y + 6 + bob, 1, 1, '#1e1b4b');

  // Staff (right hand)
  const raise = attacking ? -2 : 0;
  px(ctx, x + 13, y + 3 + raise, 1, 11 - raise, '#78716c');
  px(ctx, x + 12, y + 8 + bob + raise, 1, 1, '#e5e7eb');
  // Skull-light on the staff
  const glow = idle ? HOVER[t % 6] : 0;
  px(ctx, x + 12, y + 1 + raise + (glow > 0 ? 0 : glow) + 1, 3, 2, '#e5e7eb');
  px(ctx, x + 13, y + 2 + raise, 1, 1, attacking || t % 3 === 0 ? '#f0abfc' : '#c084fc');
  if (attacking) {
    ctx.globalAlpha = 0.5;
    px(ctx, x + 11, y + raise + 1, 5, 4, '#c084fc');
    ctx.globalAlpha = 1;
    px(ctx, x + 13, y + 2 + raise, 1, 1, '#ffffff');
    // Left arm raised too
    px(ctx, x + 2, y + 5 + bob, 1, 3, '#4c1d95');
    px(ctx, x + 2, y + 4 + bob, 1, 1, '#e5e7eb');
  } else {
    px(ctx, x + 3, y + 8 + bob, 1, 3, '#4c1d95');
    px(ctx, x + 3, y + 11 + bob, 1, 1, '#e5e7eb');
  }
}

// ---------------------------------------------------------------------------
// Kalkanlı Muhafız (shield bearer) — 19×19, directional. The tower shield is the
// read: it sits on the side the monster faces, so players can see where "behind"
// is. Attacking: the mace comes up and the shield is pulled aside.
export function drawShieldBearer(
  ctx: CanvasRenderingContext2D, x: number, y: number, facing: Direction, frame: number, attacking: boolean,
): void {
  const idle = frame >= CONTENT_IDLE_BASE;
  const t = idle ? frame - CONTENT_IDLE_BASE : frame;
  const bob = idle ? BREATH[t % 6] : STEP[t % 4];
  const stride = idle ? 0 : (t % 4 < 2 ? 0 : 1);

  // Boots
  px(ctx, x + 6 - stride, y + 16, 3, 2, '#1e293b');
  px(ctx, x + 10 + stride, y + 16, 3, 2, '#1e293b');
  // Legs
  px(ctx, x + 7, y + 13, 2, 3, '#334155');
  px(ctx, x + 10, y + 13, 2, 3, '#334155');
  // Torso — plate
  px(ctx, x + 5, y + 7 + bob, 9, 7 - bob, '#475569');
  px(ctx, x + 6, y + 8 + bob, 7, 1, '#64748b');
  px(ctx, x + 5, y + 12, 9, 1, '#334155');
  px(ctx, x + 9, y + 9 + bob, 1, 3, '#334155');
  // Pauldrons
  px(ctx, x + 4, y + 6 + bob, 3, 2, '#64748b');
  px(ctx, x + 12, y + 6 + bob, 3, 2, '#64748b');
  // Helmet
  px(ctx, x + 6, y + 1 + bob, 7, 6, '#64748b');
  px(ctx, x + 7, y + bob, 5, 1, '#94a3b8');
  px(ctx, x + 6, y + 1 + bob, 1, 5, '#94a3b8');
  // Crest
  px(ctx, x + 9, y + bob - 1 < y ? y : y + bob - 1, 1, 2, '#b91c1c');

  const shieldMain = '#94a3b8';
  const shieldDark = '#475569';
  const shieldRim = '#e2e8f0';
  const emblem = '#f59e0b';

  if (facing === 'up') {
    // Back view: no visor; shield top edge shows above the shoulders.
    px(ctx, x + 7, y + 3 + bob, 5, 1, '#475569');
    px(ctx, x + 4, y + 4 + bob, 11, 1, shieldRim);
    px(ctx, x + 4, y + 5 + bob, 1, 6, shieldDark);
    px(ctx, x + 14, y + 5 + bob, 1, 6, shieldDark);
    // Cloak down the back — the soft target
    px(ctx, x + 7, y + 8 + bob, 5, 6 - bob, '#7f1d1d');
    px(ctx, x + 8, y + 9 + bob, 1, 4, '#991b1b');
  } else {
    // Visor slit + eyes
    const vx = facing === 'left' ? x + 6 : facing === 'right' ? x + 9 : x + 7;
    const vw = facing === 'down' ? 5 : 4;
    px(ctx, vx, y + 3 + bob, vw, 1, '#0f172a');
    px(ctx, vx + (facing === 'right' ? vw - 2 : 0) + (facing === 'down' ? 1 : 0), y + 3 + bob, 1, 1, '#fbbf24');
    if (facing === 'down') px(ctx, vx + 3, y + 3 + bob, 1, 1, '#fbbf24');

    if (facing === 'down') {
      // Shield square in front, covering chest to knees (pulled left on attack).
      const sx = attacking ? x + 2 : x + 5;
      px(ctx, sx, y + 7 + bob, 9, 9 - bob, shieldMain);
      px(ctx, sx, y + 7 + bob, 9, 1, shieldRim);
      px(ctx, sx, y + 7 + bob, 1, 9 - bob, shieldRim);
      px(ctx, sx + 8, y + 8 + bob, 1, 8 - bob, shieldDark);
      px(ctx, sx + 1, y + 15, 7, 1, shieldDark);
      px(ctx, sx + 4, y + 9 + bob, 1, 5, emblem);
      px(ctx, sx + 2, y + 11 + bob, 5, 1, emblem);
    } else {
      // Side view: a tall slab on the facing side.
      const left = facing === 'left';
      const sx = left ? x + (attacking ? 0 : 1) : x + (attacking ? 16 : 15);
      px(ctx, sx, y + 4 + bob, 3, 13 - bob, shieldMain);
      px(ctx, left ? sx : sx + 2, y + 4 + bob, 1, 13 - bob, shieldRim);
      px(ctx, left ? sx + 2 : sx, y + 5 + bob, 1, 12 - bob, shieldDark);
      px(ctx, sx + 1, y + 9 + bob, 1, 3, emblem);
      // Arm to the shield
      px(ctx, left ? x + 4 : x + 13, y + 9 + bob, 2, 1, '#64748b');
    }
  }

  // Mace — on the off side; raised overhead during the windup.
  const maceX = facing === 'left' ? x + 15 : facing === 'right' ? x + 3 : x + 15;
  if (attacking) {
    px(ctx, maceX, y + 3, 1, 6, '#78716c');
    px(ctx, maceX - 1, y, 3, 3, '#cbd5e1');
    px(ctx, maceX, y + 1, 1, 1, '#ffffff');
  } else {
    px(ctx, maceX, y + 9 + bob, 1, 5, '#78716c');
    px(ctx, maceX - 1, y + 13 + bob, 3, 3, '#94a3b8');
    px(ctx, maceX, y + 14 + bob, 1, 1, '#e2e8f0');
  }
}

// ---------------------------------------------------------------------------
// Ayaz Ruhu (frost spirit) — 14×14. A legless teardrop of ice with a trailing
// tail and two shards orbiting it. Attacking: the core goes white.
export function drawFrostSpirit(ctx: CanvasRenderingContext2D, x: number, y: number, frame: number, attacking: boolean): void {
  const idle = frame >= CONTENT_IDLE_BASE;
  const t = idle ? frame - CONTENT_IDLE_BASE : frame;
  const hover = idle ? HOVER[t % 6] : STEP[t % 4];
  const by = y + 1 + hover;

  // Tail — three shrinking wisps, drifting side to side
  const drift = t % 4 < 2 ? 0 : 1;
  ctx.globalAlpha = 0.75;
  px(ctx, x + 5, by + 8, 4, 2, '#38bdf8');
  ctx.globalAlpha = 0.55;
  px(ctx, x + 6 - drift, by + 10, 2, 1, '#7dd3fc');
  ctx.globalAlpha = 0.35;
  px(ctx, x + 6 + drift, by + 11, 1, 1, '#bae6fd');
  ctx.globalAlpha = 1;

  // Body
  px(ctx, x + 4, by + 2, 6, 6, '#38bdf8');
  px(ctx, x + 5, by + 1, 4, 1, '#7dd3fc');
  px(ctx, x + 3, by + 3, 1, 4, '#0ea5e9');
  px(ctx, x + 10, by + 3, 1, 4, '#0ea5e9');
  // Icy crown
  px(ctx, x + 5, by, 1, 1, '#e0f2fe');
  px(ctx, x + 8, by, 1, 1, '#e0f2fe');
  // Core
  px(ctx, x + 5, by + 3, 4, 4, attacking ? '#ffffff' : '#bae6fd');
  px(ctx, x + 6, by + 4, 2, 2, attacking ? '#ffffff' : '#e0f2fe');
  // Eyes
  px(ctx, x + 5, by + 4, 1, 1, '#0c4a6e');
  px(ctx, x + 8, by + 4, 1, 1, '#0c4a6e');

  // Two orbiting shards, opposite each other (8-step orbit)
  const o = (idle ? t : t % 8) % 8;
  const ox = o === 0 ? 0 : o === 1 ? 2 : o === 2 ? 3 : o === 3 ? 2 : o === 4 ? 0 : o === 5 ? -2 : o === 6 ? -3 : -2;
  const oy = o < 2 ? -1 : o < 4 ? 1 : o < 6 ? 2 : 0;
  const cx = x + 7;
  const cy = by + 4;
  const s1x = cx + ox * 2;
  const s2x = cx - ox * 2;
  if (s1x >= x && s1x < x + 13) px(ctx, s1x, cy + oy, 1, 2, '#e0f2fe');
  if (s2x >= x && s2x < x + 13) px(ctx, s2x, cy + 2 - oy, 1, 2, '#bae6fd');

  if (attacking) {
    ctx.globalAlpha = 0.35;
    px(ctx, x + 4, by, 6, 10, '#e0f2fe');
    px(ctx, x + 2, by + 2, 10, 6, '#e0f2fe');
    ctx.globalAlpha = 1;
  }
}

// ---------------------------------------------------------------------------
// Kor İblisi (fire imp) — 12×12. Horns, bat wings, a forked tail, and a flame
// that grows in its raised hand during the windup.
export function drawFireImp(ctx: CanvasRenderingContext2D, x: number, y: number, frame: number, attacking: boolean): void {
  const idle = frame >= CONTENT_IDLE_BASE;
  const t = idle ? frame - CONTENT_IDLE_BASE : frame;
  const hover = idle ? HOVER[t % 6] : STEP[t % 4];
  const by = y + 1 + (hover < 0 ? 0 : hover);
  const flap = idle ? (t % 6 < 3 ? 0 : 1) : (t % 2);

  // Wings (behind)
  px(ctx, x + 1, by + 3 + flap, 2, 3 - flap, '#7f1d1d');
  px(ctx, x + 9, by + 3 + flap, 2, 3 - flap, '#7f1d1d');
  px(ctx, x, by + 3 + flap * 2, 1, 2, '#991b1b');
  px(ctx, x + 11, by + 3 + flap * 2, 1, 2, '#991b1b');

  // Tail
  px(ctx, x + 8, by + 8, 2, 1, '#b91c1c');
  px(ctx, x + 10, by + 7 + (t % 2), 1, 1, '#f97316');

  // Body
  px(ctx, x + 4, by + 5, 4, 4, '#dc2626');
  px(ctx, x + 5, by + 6, 2, 2, '#f87171');
  // Legs — dangle, kick when moving
  const kick = idle ? 0 : (t % 4 < 2 ? 0 : 1);
  px(ctx, x + 4, by + 9, 1, 1 + kick, '#991b1b');
  px(ctx, x + 7, by + 9, 1, 2 - kick, '#991b1b');

  // Head
  px(ctx, x + 3, by + 1, 6, 4, '#ef4444');
  px(ctx, x + 4, by + 5, 4, 1, '#b91c1c');
  // Horns
  px(ctx, x + 3, by, 1, 1, '#fde68a');
  px(ctx, x + 8, by, 1, 1, '#fde68a');
  // Eyes + grin
  px(ctx, x + 4, by + 2, 1, 1, '#fef08a');
  px(ctx, x + 7, by + 2, 1, 1, '#fef08a');
  px(ctx, x + 5, by + 4, 2, 1, '#450a0a');

  // Arms; the flame hand
  px(ctx, x + 3, by + 6, 1, 2, '#dc2626');
  if (attacking) {
    px(ctx, x + 8, by + 4, 1, 2, '#dc2626');
    const big = t % 2 === 0;
    px(ctx, x + 8, by + 1, 2, 3, '#f97316');
    px(ctx, x + 8, by + 2, 1, 1, '#fef08a');
    if (big) px(ctx, x + 9, by, 1, 1, '#fbbf24');
    ctx.globalAlpha = 0.35;
    px(ctx, x + 7, by, 4, 5, '#f97316');
    ctx.globalAlpha = 1;
  } else {
    px(ctx, x + 8, by + 6, 1, 2, '#dc2626');
  }
}

// ---------------------------------------------------------------------------
// Projectiles — drawn centred on (x, y), like the others in SpriteRenderer.

/** Kemik Büyücüsü: a small bone, tumbling end over end. */
export function drawBoneBolt(ctx: CanvasRenderingContext2D, x: number, y: number, frame: number): void {
  const spin = frame % 4;
  ctx.globalAlpha = 0.35;
  px(ctx, x - 2, y - 2, 5, 5, '#c084fc');
  ctx.globalAlpha = 1;
  if (spin === 0 || spin === 2) {
    px(ctx, x - 2, y, 5, 1, '#f5f5f4');
    px(ctx, x - 3, y - 1, 1, 3, '#e7e5e4');
    px(ctx, x + 3, y - 1, 1, 3, '#e7e5e4');
  } else {
    px(ctx, x, y - 2, 1, 5, '#f5f5f4');
    px(ctx, x - 1, y - 3, 3, 1, '#e7e5e4');
    px(ctx, x - 1, y + 3, 3, 1, '#e7e5e4');
  }
}

/** Ayaz Ruhu: an ice shard with a pale trail behind it. */
export function drawFrostBolt(ctx: CanvasRenderingContext2D, x: number, y: number, frame: number, vx: number, vy: number): void {
  const len = Math.hypot(vx, vy) || 1;
  const dx = vx / len;
  const dy = vy / len;
  ctx.globalAlpha = 0.3;
  px(ctx, x - dx * 5 - 1, y - dy * 5 - 1, 2, 2, '#bae6fd');
  ctx.globalAlpha = 0.55;
  px(ctx, x - dx * 3 - 1, y - dy * 3 - 1, 2, 2, '#7dd3fc');
  ctx.globalAlpha = 1;
  px(ctx, x - 1, y - 1, 3, 3, '#38bdf8');
  px(ctx, x, y, 1, 1, '#ffffff');
  px(ctx, x + dx * 2, y + dy * 2, 1, 1, '#e0f2fe');
  if (frame % 2 === 0) px(ctx, x - 1, y - 2, 1, 1, '#e0f2fe');
  else px(ctx, x + 1, y + 2, 1, 1, '#e0f2fe');
}

/** Kor İblisi: a small, fast ember — smaller and redder than the mage fireball. */
export function drawEmberBolt(ctx: CanvasRenderingContext2D, x: number, y: number, frame: number, vx: number, vy: number): void {
  const len = Math.hypot(vx, vy) || 1;
  const dx = vx / len;
  const dy = vy / len;
  ctx.globalAlpha = 0.4;
  px(ctx, x - dx * 4 - 1, y - dy * 4 - 1, 2, 2, '#b91c1c');
  ctx.globalAlpha = 0.7;
  px(ctx, x - dx * 2 - 1, y - dy * 2 - 1, 2, 2, '#f97316');
  ctx.globalAlpha = 1;
  px(ctx, x - 1, y - 1, 3, 3, '#ef4444');
  px(ctx, x - 1, y - 1, 2, 2, '#fb923c');
  px(ctx, x, y, 1, 1, frame % 2 === 0 ? '#fef08a' : '#ffffff');
}

// ---------------------------------------------------------------------------
// Room props — drawn straight to the world canvas, one tile (16×16) with (x, y)
// the tile's top-left. `frame` is the renderer's animation counter.

/** Two stacked ellipses on the floor — a soft pool of light without a gradient. */
function groundGlow(
  ctx: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number, color: string, alpha: number,
): void {
  ctx.fillStyle = color;
  ctx.globalAlpha = alpha * 0.6;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx * 0.6, ry * 0.6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
}

/** Sunak: a stone altar with a violet flame. Spent: the flame is gone, the runes dark. */
export function drawShrineAltar(ctx: CanvasRenderingContext2D, x: number, y: number, frame: number, used: boolean): void {
  // Ground glow
  if (!used) {
    groundGlow(ctx, x + 8, y + 13, 15, 6, '#a855f7', 0.16 + ((frame >> 2) % 4) * 0.02);
  }
  // Shadow
  ctx.globalAlpha = 0.35;
  px(ctx, x, y + 14, 16, 2, '#000000');
  ctx.globalAlpha = 1;
  // Steps
  px(ctx, x, y + 12, 16, 3, '#52525b');
  px(ctx, x, y + 12, 16, 1, '#71717a');
  px(ctx, x + 2, y + 9, 12, 3, '#71717a');
  px(ctx, x + 2, y + 9, 12, 1, '#a1a1aa');
  // Plinth
  px(ctx, x + 4, y + 3, 8, 6, '#a1a1aa');
  px(ctx, x + 4, y + 3, 1, 6, '#d4d4d8');
  px(ctx, x + 11, y + 3, 1, 6, '#71717a');
  px(ctx, x + 3, y + 2, 10, 1, '#d4d4d8');
  // Runes
  const rune = used ? '#52525b' : ((frame >> 3) % 2 === 0 ? '#e9d5ff' : '#c084fc');
  px(ctx, x + 6, y + 5, 1, 3, rune);
  px(ctx, x + 9, y + 5, 1, 3, rune);
  px(ctx, x + 7, y + 6, 2, 1, rune);
  if (used) {
    // Cold ash in the bowl
    px(ctx, x + 6, y + 1, 4, 1, '#3f3f46');
    return;
  }
  // Flame — three shapes cycling
  const f = (frame >> 2) % 3;
  px(ctx, x + 6, y - 1, 4, 3, '#a855f7');
  px(ctx, x + 7, y - 3 + (f === 1 ? 1 : 0), 2, 3, '#c084fc');
  px(ctx, x + 7 + (f === 2 ? 1 : 0), y - 5 + (f === 0 ? 1 : 0), 1, 2, '#e9d5ff');
  px(ctx, x + 7, y, 2, 1, '#ffffff');
  // Rising motes
  const m = (frame >> 1) % 8;
  ctx.globalAlpha = 0.8 - m * 0.09;
  px(ctx, x + 4 + (m % 3), y - 4 - m, 1, 1, '#e9d5ff');
  px(ctx, x + 10 - (m % 2), y - 2 - m, 1, 1, '#c084fc');
  ctx.globalAlpha = 1;
}

/**
 * Meydan: an iron brazier. `state` 0 = unlit (embers, waiting), 1 = fight in
 * progress (roaring), 2 = finished (steady low fire).
 */
export function drawArenaBrazier(ctx: CanvasRenderingContext2D, x: number, y: number, frame: number, state: 0 | 1 | 2): void {
  // [puzzle-vector] (9 Ara 2026, sahibi: "bulmaca görsellerini çok daha iyi yapmalıyız"): piksel kareler yerine bronz
  // çanak, üç ayak ve yumuşak alev; sönükken gri masa gibi değil, içinde kor parlayan bir mangal.
  const cx = x + 8;
  if (state !== 0) {
    groundGlow(ctx, cx, y + 13, state === 1 ? 18 : 14, state === 1 ? 7 : 5, '#f97316', state === 1 ? 0.2 + ((frame >> 1) % 3) * 0.03 : 0.12);
  }
  shadow(ctx, cx, y + 14.6, 6.5, 1.6);
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#3a2614';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(cx - 4, y + 8.5); ctx.lineTo(cx - 5.8, y + 14.6);
  ctx.moveTo(cx + 4, y + 8.5); ctx.lineTo(cx + 5.8, y + 14.6);
  ctx.moveTo(cx, y + 9.5); ctx.lineTo(cx, y + 14.2);
  ctx.stroke();
  ctx.lineCap = 'butt';
  // Çanak: bronz yarım küre + açık ağız kenarı.
  ctx.fillStyle = '#6b4220';
  ctx.beginPath();
  ctx.moveTo(cx - 6.8, y + 5);
  ctx.quadraticCurveTo(cx - 6.4, y + 10.4, cx, y + 10.6);
  ctx.quadraticCurveTo(cx + 6.4, y + 10.4, cx + 6.8, y + 5);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#8c5a2c';
  ctx.beginPath();
  ctx.moveTo(cx - 5.6, y + 5.6);
  ctx.quadraticCurveTo(cx - 5, y + 8.6, cx - 1.5, y + 9.4);
  ctx.lineTo(cx - 3.5, y + 5.6);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#c08a48';
  ctx.beginPath(); ctx.ellipse(cx, y + 5, 7, 1.9, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#1f1611';
  ctx.beginPath(); ctx.ellipse(cx, y + 5, 5.7, 1.25, 0, 0, TAU); ctx.fill();

  if (state === 0) {
    // Sönük korlar: iki yavaş nabız — "beni yak".
    const p = 0.45 + Math.sin(frame * 0.07) * 0.25;
    ctx.globalAlpha = p;
    dot(ctx, cx - 2, y + 4.9, 1, '#f97316');
    ctx.globalAlpha = 1 - p * 0.6;
    dot(ctx, cx + 2.2, y + 5.1, 0.8, '#c2410c');
    ctx.globalAlpha = 1;
    return;
  }

  const tall = state === 1 ? 1 : 0.7;
  const sway = Math.sin(frame * 0.21) * 0.8;
  const flick = 1 + Math.sin(frame * 0.37) * 0.08;
  flame(ctx, cx, y + 5.2, 5.4, 9.5 * tall * flick, sway, '#ea580c');
  flame(ctx, cx, y + 5.2, 3.9, 7.4 * tall * flick, sway * 1.3, '#fb923c');
  flame(ctx, cx, y + 5.2, 2.2, 4.6 * tall, sway * 1.6, '#fde68a');
  if (state === 1) {
    for (let k = 0; k < 2; k++) {
      const ph = ((frame * 0.02) + k * 0.5) % 1;
      ctx.globalAlpha = 1 - ph;
      dot(ctx, cx - 2 + k * 4 + Math.sin(frame * 0.1 + k) * 1.5, y - 2 - ph * 9, 0.6, '#fbbf24');
    }
    ctx.globalAlpha = 1;
  }
}

/** Damla biçimli alev dili: tabanı `by`, boyu `h`, ucu `sway` kadar yana kayar. */
function flame(ctx: CanvasRenderingContext2D, cx: number, by: number, w: number, h: number, sway: number, color: string): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(cx - w, by);
  ctx.quadraticCurveTo(cx - w * 0.9, by - h * 0.55, cx + sway, by - h);
  ctx.quadraticCurveTo(cx + w * 0.9, by - h * 0.55, cx + w, by);
  ctx.quadraticCurveTo(cx, by + 1.2, cx - w, by);
  ctx.closePath();
  ctx.fill();
}
