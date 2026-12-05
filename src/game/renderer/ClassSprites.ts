// ==========================================
// Dungeon Mates — Haydut & Simyacı sprite'ları
//
// SpriteRenderer'daki drawWarrior/drawMage ile aynı sözleşme: (x, y) 16×16
// hücrenin sol üst köşesi, gövde walkY ile sallanır, baş sabit kalır; çıktı
// SpriteRenderer'ın önbelleğinde pişirilir ve 1px koyu kontur orada eklenir.
// Bu yüzden buradaki her şey saf çizimdir: durum tutmaz, allocate etmez.
//
// Palet disiplini: malzeme başına 3-4 ton, gölgeler renk tonu kaydırılmış
// (pelerin gölgesi maviye, deri gölgesi kırmızı-kahveye). Kimlik:
//   Haydut  — koyu petrol/kömür, kırmızı atkı, buz mavisi göz ve çelik
//   Simyacı — zeytin palto, deri önlük, pirinç gözlük, fosforlu yeşil şişe
// ==========================================

import type { Direction, GroundZoneState } from '../../../shared/types';
import { TILE_SIZE } from '../../../shared/types';

const WALK_OFFSETS = [0, -1, 0, 1] as const;
const LEG_CYCLE = [0, 1, 2, 1] as const;

const px = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string): void => {
  ctx.fillStyle = color;
  ctx.fillRect(Math.floor(x), Math.floor(y), w, h);
};

// ---------- Haydut ----------
const R = {
  cloakD: '#0f2a36', cloakM: '#17424f', cloakL: '#22606e', cloakHi: '#3a8c99',
  leatherD: '#161d26', leatherM: '#27323d', leatherL: '#3a4856',
  scarfD: '#7f1d1d', scarfM: '#c0262d', scarfL: '#f05252',
  strap: '#6b4423', buckle: '#fbbf24',
  skin: '#e2b08a', browShade: '#0a1b22',
  eye: '#a5f3fc',
  steelD: '#64748b', steelM: '#cbd5e1', steelHi: '#f8fafc',
  trail: '#a5f3fc',
} as const;

export function drawRogue(
  ctx: CanvasRenderingContext2D,
  x: number, y: number,
  facing: Direction,
  attacking: boolean,
  frame: number,
): void {
  const walkY = WALK_OFFSETS[frame % 4];
  const legL = LEG_CYCLE[frame % 4];
  const legR = LEG_CYCLE[(frame + 2) % 4];
  const isHoriz = facing === 'left' || facing === 'right';
  const facingRight = facing === 'right';
  const facingUp = facing === 'up';
  const dirX = facingRight ? 1 : facing === 'left' ? -1 : 0;
  // A strike leans the whole figure one pixel into it.
  const lean = attacking ? dirX : 0;
  const bx = x + lean;
  const by = y + walkY + (attacking && !isHoriz ? (facingUp ? -1 : 1) : 0);
  const hx = x + lean;

  // Scarf tail streaming behind (drawn first so the body overlaps its root).
  if (!facingUp) {
    const side = facingRight ? -1 : 1;
    const ax = side > 0 ? bx + 11 : bx + 4;
    for (let i = 0; i < 4; i++) {
      const wave = Math.round(Math.sin(frame * 0.9 + i * 0.9));
      px(ctx, ax + side * (1 + i), by + 6 + wave + (i >> 1), 1, 2, i < 2 ? R.scarfM : R.scarfD);
    }
    px(ctx, ax + side, by + 6 + Math.round(Math.sin(frame * 0.9)), 1, 1, R.scarfL);
  }

  // Soft boots — quiet soles, no metal
  px(ctx, x + 4, y + 13 + legL, 3, 2, R.leatherD);
  px(ctx, x + 9, y + 13 + legR, 3, 2, R.leatherD);
  px(ctx, x + 4, y + 13 + legL, 1, 1, R.leatherL);
  px(ctx, x + 9, y + 13 + legR, 1, 1, R.leatherL);
  // Legs — dark wraps with a teal knee band
  px(ctx, x + 5, y + 11, 2, 3 + legL, R.leatherM);
  px(ctx, x + 9, y + 11, 2, 3 + legR, R.leatherM);
  px(ctx, x + 5, y + 12, 2, 1, R.cloakM);
  px(ctx, x + 9, y + 12, 2, 1, R.cloakM);

  if (!facingUp) {
    // Short cloak showing either side of the torso, ragged at the hem
    const flutter = Math.round(Math.sin(frame * 0.5) * 0.6);
    px(ctx, bx + 3, by + 6, 1, 6, R.cloakD);
    px(ctx, bx + 12, by + 6, 1, 6, R.cloakD);
    px(ctx, bx + 3, by + 11 + flutter, 2, 1, R.cloakD);
    px(ctx, bx + 11, by + 11 - flutter, 2, 1, R.cloakD);

    // Leather jerkin
    px(ctx, bx + 4, by + 6, 8, 5, R.leatherM);
    px(ctx, bx + 11, by + 6, 1, 5, R.leatherD);
    px(ctx, bx + 5, by + 7, 4, 1, R.leatherL);
    // Bandolier with a spare knife
    px(ctx, bx + 5, by + 7, 1, 1, R.strap);
    px(ctx, bx + 6, by + 8, 1, 1, R.strap);
    px(ctx, bx + 7, by + 9, 1, 1, R.strap);
    px(ctx, bx + 9, by + 7, 1, 2, R.steelM);
    px(ctx, bx + 9, by + 7, 1, 1, R.steelHi);
    // Belt
    px(ctx, bx + 4, by + 10, 8, 1, '#3d2814');
    px(ctx, bx + 7, by + 10, 2, 1, R.buckle);
    // Scarf draped over the collar
    px(ctx, bx + 4, by + 6, 8, 1, R.scarfD);
    px(ctx, bx + 5, by + 6, 3, 1, R.scarfM);
  } else {
    // From behind: the cloak covers the back
    px(ctx, bx + 3, by + 6, 10, 5, R.cloakD);
    px(ctx, bx + 4, by + 6, 8, 5, R.cloakM);
    px(ctx, bx + 5, by + 7, 1, 4, R.cloakL);
    px(ctx, bx + 10, by + 7, 1, 4, R.cloakD);
    const flutter = Math.round(Math.sin(frame * 0.5) * 0.6);
    px(ctx, bx + 3, by + 11 + flutter, 2, 1, R.cloakD);
    px(ctx, bx + 6, by + 11, 1, 1, R.cloakM);
    px(ctx, bx + 9, by + 11, 1, 1, R.cloakM);
    px(ctx, bx + 11, by + 11 - flutter, 2, 1, R.cloakD);
    // Scarf tail hanging down the back
    const sway = Math.round(Math.sin(frame * 0.7));
    px(ctx, bx + 7, by + 5, 2, 3, R.scarfM);
    px(ctx, bx + 7 + sway, by + 8, 2, 2, R.scarfD);
    px(ctx, bx + 7, by + 5, 1, 1, R.scarfL);
  }

  // Arms
  if (attacking && isHoriz) {
    // Both arms thrown forward
    const armX = facingRight ? bx + 11 : bx + 2;
    px(ctx, armX, by + 6, 3, 2, R.cloakM);
    px(ctx, armX, by + 9, 3, 2, R.cloakM);
    px(ctx, armX, by + 6, 3, 1, R.cloakL);
    px(ctx, facingRight ? armX + 2 : armX, by + 7, 1, 1, R.leatherD);
    px(ctx, facingRight ? armX + 2 : armX, by + 10, 1, 1, R.leatherD);
  } else {
    px(ctx, bx + 2, by + 6, 2, 4, R.cloakM);
    px(ctx, bx + 12, by + 6, 2, 4, R.cloakM);
    px(ctx, bx + 2, by + 6, 2, 1, R.cloakL);
    px(ctx, bx + 12, by + 6, 2, 1, R.cloakL);
    px(ctx, bx + 13, by + 7, 1, 3, R.cloakD);
    px(ctx, bx + 2, by + 10, 2, 1, R.leatherD);
    px(ctx, bx + 12, by + 10, 2, 1, R.leatherD);
  }

  // Head + hood
  if (!facingUp) {
    px(ctx, hx + 5, y + 2, 6, 4, R.skin);
    // Hood
    px(ctx, hx + 4, y + 0, 8, 2, R.cloakM);
    px(ctx, hx + 5, y - 1, 6, 1, R.cloakM);
    px(ctx, hx + 5, y - 1, 3, 1, R.cloakL);
    px(ctx, hx + 4, y + 0, 2, 1, R.cloakL);
    px(ctx, hx + 6, y - 1, 1, 1, R.cloakHi);
    // Hood peak, tipped back
    px(ctx, hx + (facingRight ? 5 : facing === 'left' ? 9 : 7), y - 2, 2, 1, R.cloakM);
    // Hood sides — the far side is deeper in profile
    px(ctx, hx + 4, y + 2, facingRight ? 2 : 1, 4, R.cloakD);
    px(ctx, hx + (facing === 'left' ? 10 : 11), y + 2, facing === 'left' ? 2 : 1, 4, R.cloakD);
    // The hood throws the brow into shadow
    px(ctx, hx + 5, y + 2, 6, 1, R.browShade);
    // Mask: the red scarf pulled over nose and mouth
    px(ctx, hx + 5, y + 4, 6, 2, R.scarfM);
    px(ctx, hx + 5, y + 4, 3, 1, R.scarfL);
    px(ctx, hx + 9, y + 5, 2, 1, R.scarfD);
    // Eyes — the one bright note in the face
    const e1 = facingRight ? 8 : facing === 'left' ? 5 : 6;
    const e2 = facingRight ? 10 : facing === 'left' ? 7 : 9;
    px(ctx, hx + e1, y + 3, 1, 1, R.eye);
    px(ctx, hx + e2, y + 3, 1, 1, R.eye);
    ctx.globalAlpha = 0.25 + Math.sin(frame * 0.4) * 0.12;
    px(ctx, hx + e1 - 1, y + 3, 1, 1, R.eye);
    px(ctx, hx + e2 + 1, y + 3, 1, 1, R.eye);
    ctx.globalAlpha = 1;
  } else {
    px(ctx, hx + 4, y + 0, 8, 6, R.cloakM);
    px(ctx, hx + 5, y - 1, 6, 1, R.cloakM);
    px(ctx, hx + 7, y - 2, 2, 1, R.cloakM);
    px(ctx, hx + 4, y + 0, 1, 5, R.cloakL);
    px(ctx, hx + 5, y - 1, 2, 1, R.cloakL);
    px(ctx, hx + 11, y + 1, 1, 5, R.cloakD);
    px(ctx, hx + 7, y + 1, 1, 4, R.cloakD);
    // Scarf knot at the nape
    px(ctx, hx + 6, y + 5, 4, 1, R.scarfM);
  }

  // Daggers
  if (attacking) {
    // Alternating thrusts: one blade long, the other drawn back, swapping.
    const lead = frame % 2 === 0;
    const lenA = lead ? 6 : 3;
    const lenB = lead ? 3 : 6;
    if (isHoriz) {
      const ax = facingRight ? bx + 14 : bx + 2 - lenA;
      const bxx = facingRight ? bx + 14 : bx + 2 - lenB;
      ctx.globalAlpha = 0.28;
      px(ctx, facingRight ? ax - 2 : ax, by + 5, lenA + 2, 3, R.trail);
      px(ctx, facingRight ? bxx - 2 : bxx, by + 8, lenB + 2, 3, R.trail);
      ctx.globalAlpha = 1;
      px(ctx, ax, by + 6, lenA, 1, R.steelM);
      px(ctx, bxx, by + 9, lenB, 1, R.steelM);
      px(ctx, facingRight ? ax + lenA - 1 : ax, by + 6, 1, 1, R.steelHi);
      px(ctx, facingRight ? bxx + lenB - 1 : bxx, by + 9, 1, 1, R.steelHi);
      // Crossed cut at the point of contact
      if (frame % 4 < 2) {
        const cx = facingRight ? bx + 21 : bx - 6;
        ctx.globalAlpha = 0.85;
        for (let i = 0; i < 5; i++) {
          px(ctx, cx - 2 + i, by + 5 + i, 1, 1, '#ecfeff');
          px(ctx, cx + 2 - i, by + 5 + i, 1, 1, R.trail);
        }
        ctx.globalAlpha = 1;
      }
    } else {
      const down = facing === 'down';
      const ay = down ? by + 11 : by + 6 - lenA;
      const byy = down ? by + 11 : by + 6 - lenB;
      ctx.globalAlpha = 0.28;
      px(ctx, bx + 1, down ? ay - 2 : ay, 3, lenA + 2, R.trail);
      px(ctx, bx + 12, down ? byy - 2 : byy, 3, lenB + 2, R.trail);
      ctx.globalAlpha = 1;
      px(ctx, bx + 2, ay, 1, lenA, R.steelM);
      px(ctx, bx + 13, byy, 1, lenB, R.steelM);
      px(ctx, bx + 2, down ? ay + lenA - 1 : ay, 1, 1, R.steelHi);
      px(ctx, bx + 13, down ? byy + lenB - 1 : byy, 1, 1, R.steelHi);
      if (frame % 4 < 2) {
        const cy = down ? by + 18 : by - 5;
        ctx.globalAlpha = 0.85;
        for (let i = 0; i < 5; i++) {
          px(ctx, bx + 5 + i, cy + i, 1, 1, '#ecfeff');
          px(ctx, bx + 10 - i, cy + i, 1, 1, R.trail);
        }
        ctx.globalAlpha = 1;
      }
    }
  } else if (isHoriz) {
    // Lead hand low and forward, off hand reversed behind the hip
    const fx = facingRight ? bx + 14 : bx - 1;
    px(ctx, facingRight ? fx : fx - 1, by + 10, 3, 1, R.steelM);
    px(ctx, facingRight ? fx + 2 : fx - 1, by + 10, 1, 1, R.steelHi);
    px(ctx, facingRight ? bx + 13 : bx + 2, by + 10, 1, 1, R.steelD);
    px(ctx, facingRight ? bx + 2 : bx + 13, by + 11, 1, 3, R.steelD);
    px(ctx, facingRight ? bx + 2 : bx + 13, by + 13, 1, 1, R.steelM);
  } else {
    // Reverse grip at both hips, points down
    px(ctx, bx + 1, by + 10, 1, 1, R.steelD);
    px(ctx, bx + 14, by + 10, 1, 1, R.steelD);
    px(ctx, bx + 1, by + 11, 1, 3, R.steelM);
    px(ctx, bx + 14, by + 11, 1, 3, R.steelM);
    // A glint that runs down one blade, then the other
    const g = frame % 12;
    if (g < 3) px(ctx, bx + 1, by + 11 + g, 1, 1, R.steelHi);
    else if (g >= 6 && g < 9) px(ctx, bx + 14, by + 11 + (g - 6), 1, 1, R.steelHi);
  }
}

// ---------- Simyacı ----------
const A = {
  coatD: '#3f3a14', coatM: '#625a1f', coatL: '#857b2c', coatHi: '#a89c3e',
  apronD: '#3b2412', apronM: '#5a3a1c', apronL: '#7a5228',
  bootD: '#22160a',
  brassD: '#8a5a12', brass: '#c98a1e', brassHi: '#f0c35a',
  skin: '#e8b98f', skinShade: '#c48f66',
  hair: '#d9d2c0',
  glass: '#ecfccb', liquidD: '#3f6212', liquid: '#84cc16', liquidHi: '#d9f99d',
  ember: '#fb923c',
} as const;

/** Round flask, 3×4 including the neck. (fx, fy) is the top-left of the bulb. */
const drawHeldFlask = (ctx: CanvasRenderingContext2D, fx: number, fy: number, frame: number): void => {
  ctx.globalAlpha = 0.22 + Math.sin(frame * 0.5) * 0.08;
  px(ctx, fx - 1, fy - 1, 5, 5, A.liquid);
  ctx.globalAlpha = 1;
  px(ctx, fx + 1, fy - 1, 1, 1, A.brass); // cork
  px(ctx, fx, fy, 3, 3, A.liquid);
  px(ctx, fx, fy + 2, 3, 1, A.liquidD);
  px(ctx, fx, fy, 1, 1, A.glass);
  // A bubble climbing the bulb
  px(ctx, fx + 1 + (frame % 6 < 3 ? 0 : 1), fy + 1 - (frame % 3 === 0 ? 1 : 0), 1, 1, A.liquidHi);
};

export function drawAlchemist(
  ctx: CanvasRenderingContext2D,
  x: number, y: number,
  facing: Direction,
  attacking: boolean,
  frame: number,
): void {
  const walkY = WALK_OFFSETS[frame % 4];
  const legL = LEG_CYCLE[frame % 4];
  const legR = LEG_CYCLE[(frame + 2) % 4];
  const isHoriz = facing === 'left' || facing === 'right';
  const facingRight = facing === 'right';
  const facingUp = facing === 'up';
  const by = y + walkY;
  // The alembic rides on the shoulder away from the throwing arm.
  const packLeft = facing !== 'left';
  const throwRight = facing !== 'left';

  // --- Back-mounted alembic (behind the body unless seen from behind) ---
  const drawPack = (): void => {
    const pxX = facingUp ? x + 6 : packLeft ? x + 1 : x + 12;
    const w = facingUp ? 4 : 3;
    // Brass frame and strap
    px(ctx, pxX, by + 4, w, 5, A.brassD);
    px(ctx, pxX, by + 4, 1, 5, A.brass);
    // Glass bulb rising over the shoulder
    px(ctx, pxX, by + 0, w, 4, A.liquid);
    px(ctx, pxX, by + 3, w, 1, A.liquidD);
    px(ctx, pxX, by + 0, w, 1, A.glass);
    px(ctx, pxX, by + 1, 1, 1, A.liquidHi);
    px(ctx, pxX + 1, by - 1, 1, 1, A.brass); // stopper
    // Bubbles rising inside, and a wisp of vapour off the top
    const b = frame % 6;
    px(ctx, pxX + 1 + (b < 3 ? 0 : w - 2), by + 2 - (b % 3 === 2 ? 1 : 0), 1, 1, A.liquidHi);
    ctx.globalAlpha = 0.35 - (frame % 4) * 0.07;
    px(ctx, pxX + 1 + (frame % 2), by - 2 - (frame % 4), 1, 1, A.liquidHi);
    ctx.globalAlpha = 1;
  };

  if (!facingUp) drawPack();

  // Heavy boots
  px(ctx, x + 4, y + 13 + legL, 3, 2, A.bootD);
  px(ctx, x + 9, y + 13 + legR, 3, 2, A.bootD);
  px(ctx, x + 4, y + 13 + legL, 1, 1, A.apronL);
  px(ctx, x + 9, y + 13 + legR, 1, 1, A.apronL);
  // Trousers
  px(ctx, x + 5, y + 11, 2, 3 + legL, A.apronD);
  px(ctx, x + 9, y + 11, 2, 3 + legR, A.apronD);

  // Long coat: skirts split at the front and sway with the stride
  const sway = Math.round(Math.sin(frame * 0.6));
  px(ctx, x + 3, by + 10, 10, 3, A.coatD);
  px(ctx, x + 3 - (sway > 0 ? 1 : 0), by + 12, 3, 1, A.coatD);
  px(ctx, x + 10 + (sway < 0 ? 1 : 0), by + 12, 3, 1, A.coatD);
  px(ctx, x + 3, by + 10, 1, 3, A.coatM);
  if (!facingUp) px(ctx, x + 7, by + 11, 2, 2, A.apronD);

  // Coat body
  px(ctx, x + 4, by + 6, 8, 5, A.coatM);
  px(ctx, x + 4, by + 6, 1, 5, A.coatL);
  px(ctx, x + 11, by + 6, 1, 5, A.coatD);
  px(ctx, x + 5, by + 6, 6, 1, A.coatL);

  if (!facingUp) {
    // Leather apron
    px(ctx, x + 6, by + 7, 4, 5, A.apronM);
    px(ctx, x + 6, by + 7, 4, 1, A.apronL);
    px(ctx, x + 9, by + 8, 1, 4, A.apronD);
    // Vials on the bandolier — two green, one ember
    const glow = 0.75 + Math.sin(frame * 0.35) * 0.25;
    px(ctx, x + 5, by + 8, 1, 2, A.brassD);
    px(ctx, x + 10, by + 8, 1, 2, A.brassD);
    ctx.globalAlpha = glow;
    px(ctx, x + 6, by + 9, 1, 1, A.liquidHi);
    px(ctx, x + 8, by + 10, 1, 1, A.liquid);
    ctx.globalAlpha = 1;
    px(ctx, x + 7, by + 9, 1, 1, A.ember);
    // High collar
    px(ctx, x + 5, by + 5, 6, 1, A.coatL);
    px(ctx, x + 5, by + 5, 1, 1, A.coatHi);
    px(ctx, x + 10, by + 5, 1, 1, A.coatHi);
  } else {
    // Back seam and the pack straps crossing it
    px(ctx, x + 7, by + 7, 1, 5, A.coatD);
    px(ctx, x + 5, by + 6, 1, 4, A.brassD);
    px(ctx, x + 10, by + 6, 1, 4, A.brassD);
  }

  // Arms + thick gloves
  const armRX = x + 12;
  const armLX = x + 2;
  if (attacking) {
    // Throwing arm cocked overhead, the other steadying a vial at the belt
    const tx = throwRight ? armRX : armLX;
    const ox = throwRight ? armLX : armRX;
    px(ctx, tx, by + 3, 2, 4, A.coatM);
    px(ctx, tx, by + 3, 2, 1, A.coatL);
    px(ctx, tx, by + 2, 2, 1, A.apronD); // glove
    px(ctx, ox, by + 6, 2, 4, A.coatM);
    px(ctx, ox, by + 10, 2, 1, A.apronD);
  } else {
    px(ctx, armLX, by + 6, 2, 4, A.coatM);
    px(ctx, armRX, by + 6, 2, 4, A.coatM);
    px(ctx, armLX, by + 6, 2, 1, A.coatL);
    px(ctx, armRX, by + 6, 2, 1, A.coatL);
    px(ctx, armRX + 1, by + 7, 1, 3, A.coatD);
    px(ctx, armLX, by + 10, 2, 1, A.apronD);
    px(ctx, armRX, by + 10, 2, 1, A.apronD);
  }

  // Head
  if (!facingUp) {
    px(ctx, x + 5, y + 2, 6, 4, A.skin);
    px(ctx, x + 6, y + 5, 4, 1, A.skinShade);
    // Wild pale hair escaping the cap
    px(ctx, x + 4, y + 2, 1, 3, A.hair);
    px(ctx, x + 11, y + 2, 1, 3, A.hair);
    px(ctx, x + 3, y + 3, 1, 1, A.hair);
    px(ctx, x + 12, y + 2, 1, 1, A.hair);
    // Leather cap
    px(ctx, x + 4, y + 0, 8, 2, A.apronM);
    px(ctx, x + 5, y - 1, 6, 1, A.apronM);
    px(ctx, x + 5, y - 1, 3, 1, A.apronL);
    px(ctx, x + 4, y + 1, 8, 1, A.apronD);
    // Brass goggles — the face of the class
    const gShift = isHoriz ? (facingRight ? 1 : -1) : 0;
    px(ctx, x + 5 + gShift, y + 2, 6, 2, A.brass);
    px(ctx, x + 5 + gShift, y + 2, 6, 1, A.brassHi);
    px(ctx, x + 5 + gShift, y + 3, 2, 1, A.liquidHi);
    px(ctx, x + 9 + gShift, y + 3, 2, 1, A.liquidHi);
    px(ctx, x + 7 + gShift, y + 3, 2, 1, A.brassD);
    // Lens flash sweeping across both
    const flash = frame % 12;
    if (flash < 2) px(ctx, x + 5 + gShift + flash, y + 3, 1, 1, '#ffffff');
    else if (flash >= 4 && flash < 6) px(ctx, x + 9 + gShift + (flash - 4), y + 3, 1, 1, '#ffffff');
    // Lens glow
    ctx.globalAlpha = 0.18 + Math.sin(frame * 0.4) * 0.08;
    px(ctx, x + 4 + gShift, y + 2, 8, 3, A.liquid);
    ctx.globalAlpha = 1;
  } else {
    px(ctx, x + 5, y + 2, 6, 4, A.hair);
    px(ctx, x + 4, y + 2, 1, 4, A.hair);
    px(ctx, x + 11, y + 2, 1, 4, A.hair);
    px(ctx, x + 6, y + 4, 1, 2, '#b8b09c');
    px(ctx, x + 9, y + 3, 1, 3, '#b8b09c');
    px(ctx, x + 4, y + 0, 8, 2, A.apronM);
    px(ctx, x + 5, y - 1, 6, 1, A.apronM);
    px(ctx, x + 4, y + 1, 8, 1, A.apronD);
    // Goggle strap
    px(ctx, x + 4, y + 2, 8, 1, A.brassD);
  }

  if (facingUp) drawPack();

  // Flask in hand
  if (attacking) {
    const tx = throwRight ? x + 12 : x + 1;
    // Leaving the hand, with a short green arc behind it
    drawHeldFlask(ctx, tx, by - 2, frame);
    ctx.globalAlpha = 0.4;
    const dir = throwRight ? -1 : 1;
    px(ctx, tx + 1 + dir * 2, by + 1, 1, 1, A.liquidHi);
    px(ctx, tx + 1 + dir * 3, by + 3, 1, 1, A.liquid);
    ctx.globalAlpha = 1;
  } else {
    const hxp = facing === 'left' ? x + 0 : x + 13;
    drawHeldFlask(ctx, hxp, by + 8, frame);
  }
}

// ---------- Mermiler ----------

/** Haydut'un hançer kesiği: küçük, çapraz iki çizgi. (x, y) merkez. */
export function drawDaggerSlashProjectile(
  ctx: CanvasRenderingContext2D, x: number, y: number, frame: number, dirX: number, dirY: number,
): void {
  const phase = frame % 3;
  const angle = Math.atan2(dirY || 0, dirX || 1);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const cx = x + cos * 4;
  const cy = y + sin * 4;
  const len = 5 + phase;
  ctx.globalAlpha = 0.9 - phase * 0.22;
  for (let i = -len; i <= len; i++) {
    // Two cuts crossing at ±40° to the strike direction
    const a1 = angle + 0.7;
    const a2 = angle - 0.7;
    px(ctx, cx + Math.cos(a1) * i, cy + Math.sin(a1) * i, 1, 1, i > 0 ? '#ecfeff' : '#a5f3fc');
    px(ctx, cx + Math.cos(a2) * i, cy + Math.sin(a2) * i, 1, 1, i > 0 ? '#ffffff' : '#67e8f9');
  }
  if (phase === 0) {
    ctx.globalAlpha = 0.6;
    px(ctx, cx - 1, cy - 1, 3, 3, '#ffffff');
  }
  ctx.globalAlpha = 1;
}

/** Bıçak Fırtınası bıçağı: yönüne dönük çelik, kırmızı kurdele. */
export function drawThrowingKnifeProjectile(
  ctx: CanvasRenderingContext2D, x: number, y: number, vx: number, vy: number,
): void {
  const mag = Math.sqrt(vx * vx + vy * vy) || 1;
  const cos = vx / mag;
  const sin = vy / mag;
  ctx.globalAlpha = 0.3;
  px(ctx, x - cos * 7, y - sin * 7, 1, 1, '#a5f3fc');
  px(ctx, x - cos * 5, y - sin * 5, 1, 1, '#a5f3fc');
  ctx.globalAlpha = 1;
  px(ctx, x - cos * 3, y - sin * 3, 1, 1, '#c0262d'); // ribbon
  px(ctx, x - cos * 2, y - sin * 2, 1, 1, '#6b4423'); // grip
  px(ctx, x - cos, y - sin, 1, 1, '#64748b');
  px(ctx, x, y, 1, 1, '#cbd5e1');
  px(ctx, x + cos, y + sin, 1, 1, '#cbd5e1');
  px(ctx, x + cos * 2, y + sin * 2, 1, 1, '#f8fafc');
  px(ctx, x + cos * 3, y + sin * 3, 1, 1, '#ffffff');
}

/** Flask lifetime in ticks, mirrored from the server's PROJECTILE_CONFIG (0.65s @ 20 TPS). */
const FLASK_LIFE_TICKS = 13;

/**
 * Simyacı'nın şişesi. Yerde bir gölge bırakır ve ömrü boyunca bir yay çizer:
 * "fırlatılmış" hissi tamamen bu sahte yükseklikten gelir.
 */
export function drawFlaskProjectile(
  ctx: CanvasRenderingContext2D, x: number, y: number, frame: number, life: number,
): void {
  const k = Math.max(0, Math.min(1, 1 - life / FLASK_LIFE_TICKS));
  const lift = Math.round(Math.sin(k * Math.PI) * 9);
  // Ground shadow shrinks as the flask climbs
  ctx.globalAlpha = 0.3;
  px(ctx, x - 2 + (lift > 5 ? 1 : 0), y + 2, lift > 5 ? 2 : 4, 1, '#000000');
  ctx.globalAlpha = 1;
  const fy = y - lift;
  // Tumbling: the cork swings round the bulb
  const spin = frame % 4;
  const cxo = spin === 0 ? 0 : spin === 1 ? 2 : spin === 2 ? 0 : -2;
  const cyo = spin === 0 ? -2 : spin === 1 ? 0 : spin === 2 ? 2 : 0;
  ctx.globalAlpha = 0.25;
  px(ctx, x - 3, fy - 3, 6, 6, A.liquid);
  ctx.globalAlpha = 1;
  px(ctx, x - 2, fy - 1, 4, 3, A.liquid);
  px(ctx, x - 1, fy - 2, 2, 5, A.liquid);
  px(ctx, x - 1, fy + 1, 2, 1, A.liquidD);
  px(ctx, x - 1, fy - 1, 1, 1, A.glass);
  px(ctx, x + cxo, fy + cyo, 1, 1, A.brass);
}

// ---------- Zemin alanları ----------

/** Position hash → 0..1, stable per zone so pools do not shimmer between frames. */
const hash01 = (n: number): number => {
  const s = Math.sin(n * 127.1) * 43758.5453;
  return s - Math.floor(s);
};

/**
 * Bir zemin alanını çizer. (sx, sy) alanın merkezinin ekran pikseli.
 *
 * acid — kenarı düzensiz, içi kabarcıklı piksel havuzu; son saniyede söner.
 * brew — dolan bir halka (telegraf) ve ortasında fitili yanan şişe.
 */
export function drawGroundZone(
  ctx: CanvasRenderingContext2D, zone: GroundZoneState, sx: number, sy: number, frame: number,
): void {
  const r = zone.radius * TILE_SIZE;
  const seed = zone.position.x * 13.7 + zone.position.y * 7.3;

  if (zone.kind === 'acid') {
    const age = zone.totalTicks - zone.ticksLeft;
    // Spreads out over the first 4 ticks, dries up over the last 20.
    const grow = Math.min(1, age / 4);
    const fade = Math.min(1, zone.ticksLeft / 20);
    const rr = r * (0.55 + 0.45 * grow);
    const rows = Math.floor(rr);

    // Pool body, one scanline at a time, with a wobbling edge
    for (let dy = -rows; dy <= rows; dy++) {
      const half = Math.sqrt(rr * rr - dy * dy);
      const wob = Math.sin(dy * 0.9 + seed + frame * 0.12) * 1.5 + Math.sin(dy * 0.37 + seed * 2) * 1.5;
      const w = Math.floor(half + wob);
      if (w <= 0) continue;
      ctx.globalAlpha = 0.34 * fade;
      px(ctx, sx - w, sy + dy, w * 2, 1, '#3f6212');
      const inner = w - 3;
      if (inner > 0) {
        ctx.globalAlpha = 0.3 * fade;
        px(ctx, sx - inner, sy + dy, inner * 2, 1, '#65a30d');
      }
      // Bright rim pixels: what makes the edge readable on any floor theme
      ctx.globalAlpha = 0.75 * fade;
      px(ctx, sx - w, sy + dy, 1, 1, '#bef264');
      px(ctx, sx + w - 1, sy + dy, 1, 1, '#a3e635');
    }
    // Light streaks on the surface
    ctx.globalAlpha = 0.45 * fade;
    for (let i = 0; i < 5; i++) {
      const a = hash01(seed + i) * Math.PI * 2;
      const d = hash01(seed + i * 3.1) * rr * 0.6;
      px(ctx, sx + Math.cos(a) * d, sy + Math.sin(a) * d * 0.9, 3, 1, '#d9f99d');
    }
    // Bubbles: swell, pop, reappear somewhere else
    for (let i = 0; i < 6; i++) {
      const cycle = 14 + i * 3;
      const t = (frame + i * 5) % cycle;
      const gen = Math.floor((frame + i * 5) / cycle);
      const a = hash01(seed + i * 9.7 + gen) * Math.PI * 2;
      const d = hash01(seed + i * 4.3 + gen * 1.7) * rr * 0.75;
      const bx = sx + Math.cos(a) * d;
      const byy = sy + Math.sin(a) * d;
      if (t < cycle - 3) {
        ctx.globalAlpha = 0.8 * fade;
        px(ctx, bx, byy, 2, 2, '#bef264');
        px(ctx, bx, byy, 1, 1, '#f7fee7');
      } else {
        ctx.globalAlpha = 0.6 * fade;
        px(ctx, bx - 1, byy, 1, 1, '#d9f99d');
        px(ctx, bx + 2, byy, 1, 1, '#d9f99d');
        px(ctx, bx, byy - 1, 1, 1, '#d9f99d');
      }
    }
    ctx.globalAlpha = 1;
    return;
  }

  // brew — telegraph
  const progress = 1 - zone.ticksLeft / Math.max(1, zone.totalTicks);
  const urgent = zone.ticksLeft <= 6 && frame % 2 === 0;
  ctx.save();
  ctx.globalAlpha = 0.1 + progress * 0.12;
  ctx.fillStyle = '#84cc16';
  ctx.beginPath();
  ctx.arc(sx, sy, r, 0, Math.PI * 2);
  ctx.fill();
  // Fill grows from the centre: when it meets the ring, it goes off
  ctx.globalAlpha = 0.22 + progress * 0.2;
  ctx.fillStyle = urgent ? '#fef08a' : '#a3e635';
  ctx.beginPath();
  ctx.arc(sx, sy, Math.max(1, r * progress), 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 0.85;
  ctx.strokeStyle = urgent ? '#ffffff' : '#d9f99d';
  ctx.lineWidth = 1;
  ctx.setLineDash([3, 2]);
  ctx.lineDashOffset = -frame * 0.6;
  ctx.beginPath();
  ctx.arc(sx, sy, r - 0.5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // The big flask itself, sitting in the middle and swelling
  const swell = progress > 0.6 ? 1 : 0;
  px(ctx, sx - 3 - swell, sy - 3 - swell, 6 + swell * 2, 6 + swell * 2, '#3f6212');
  px(ctx, sx - 2 - swell, sy - 2 - swell, 4 + swell * 2, 4 + swell * 2, urgent ? '#fef08a' : '#84cc16');
  px(ctx, sx - 2 - swell, sy - 2 - swell, 2, 1, '#ecfccb');
  px(ctx, sx - 1, sy - 6 - swell, 2, 3, '#c98a1e');
  // Fuse spark
  const spark = frame % 3;
  px(ctx, sx - 1 + spark, sy - 8 - swell, 1, 1, '#ffffff');
  px(ctx, sx + (spark === 0 ? 1 : -1), sy - 7 - swell, 1, 1, '#fb923c');
}
