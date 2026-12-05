// ==========================================
// Dungeon Mates — Silah Görselleri (zemin ve mermi)
//
// Yerde duran silah: nadirlik renginde nabız atan hale + ikonun kendisi
// (`HeroWeapons.drawWeaponIcon`, oyunun yoğunluğunda pişmiş vektör ikon). Fırtına Kitabı'nın
// yıldırım oku da burada. Kare başına nesne üretilmez; yalnız dikdörtgen çizilir.
// ==========================================

import { TILE_SIZE, WEAPON_BY_ID, WEAPON_RARITY, type WeaponDef } from '../../../shared/types';
import { WEAPON_ICON_SIZE, drawWeaponIcon } from './HeroWeapons';
import { heroDensity } from './HeroSprites';

type Ctx = CanvasRenderingContext2D;

const px = (ctx: Ctx, x: number, y: number, w: number, h: number, color: string): void => {
  ctx.fillStyle = color;
  ctx.fillRect(Math.floor(x), Math.floor(y), w, h);
};

/** Halenin basamaklı elmas satırları: [yarı genişlik] — ortadan dışa. */
const HALO_ROWS = [11, 10, 8, 5, 2] as const;

/** Yerdeki silahın tanımı; bilinmeyen kimlikte `undefined`. */
export function groundWeaponDef(weaponId: string | undefined): WeaponDef | undefined {
  return weaponId ? WEAPON_BY_ID[weaponId] : undefined;
}

/**
 * Yerde duran silah. (x, y) karonun sol üst köşesi (diğer ganimetlerle aynı).
 * Nadirlik hale rengini ve yoğunluğunu belirler; destansı olanın üstünde ince
 * bir ışık sütunu yükselir ki odanın öbür ucundan seçilsin.
 */
export function drawGroundWeapon(ctx: Ctx, x: number, y: number, def: WeaponDef, frame: number): void {
  const rarity = WEAPON_RARITY[def.rarity];
  const cx = Math.floor(x + TILE_SIZE / 2);
  const baseY = Math.floor(y + TILE_SIZE - 3);
  const pulse = 0.5 + Math.sin(frame * 0.12) * 0.5;
  const prevAlpha = ctx.globalAlpha;

  // Zeminde nabız atan basamaklı hale
  ctx.globalAlpha = 0.26 + pulse * 0.2;
  for (let i = 0; i < HALO_ROWS.length; i++) {
    const half = HALO_ROWS[i];
    px(ctx, cx - half, baseY - i, half * 2, 1, rarity.glow);
    if (i > 0) px(ctx, cx - half, baseY + i, half * 2, 1, rarity.glow);
  }
  ctx.globalAlpha = 0.6 + pulse * 0.35;
  px(ctx, cx - 7, baseY, 14, 1, rarity.color);
  px(ctx, cx - 4, baseY - 1, 8, 1, rarity.color);

  // Destansı: ışık sütunu
  if (def.rarity === 'epic') {
    ctx.globalAlpha = 0.1 + pulse * 0.08;
    px(ctx, cx - 2, baseY - 30, 4, 30, rarity.glow);
    ctx.globalAlpha = 0.22 + pulse * 0.12;
    px(ctx, cx - 1, baseY - 34, 2, 34, rarity.color);
  }

  // İkon — hafifçe süzülür
  ctx.globalAlpha = 1;
  const bob = Math.round(Math.sin(frame * 0.1) * 1.5);
  drawWeaponIcon(ctx, def.id, cx - WEAPON_ICON_SIZE / 2, baseY - WEAPON_ICON_SIZE + 2 + bob, 1, heroDensity());

  // Dönen iki kıvılcım
  const a = frame * 0.09;
  ctx.globalAlpha = 0.9;
  px(ctx, cx + Math.cos(a) * 9, baseY - 10 + Math.sin(a) * 5, 1, 1, '#ffffff');
  px(ctx, cx - Math.cos(a) * 9, baseY - 10 - Math.sin(a) * 5, 1, 1, rarity.color);
  ctx.globalAlpha = prevAlpha;
}

/** Fırtına Kitabı: kırık çizgili, titreyen bir yıldırım oku. */
export function drawSparkBolt(ctx: Ctx, x: number, y: number, frame: number, vx: number, vy: number): void {
  const len = Math.hypot(vx, vy) || 1;
  const dx = vx / len;
  const dy = vy / len;
  const jitter = frame % 2 === 0 ? 1 : -1;
  const prevAlpha = ctx.globalAlpha;
  ctx.globalAlpha = 0.35;
  px(ctx, x - dx * 6 - dy * jitter, y - dy * 6 + dx * jitter, 2, 2, '#a78bfa');
  ctx.globalAlpha = 0.65;
  px(ctx, x - dx * 4 + dy * jitter, y - dy * 4 - dx * jitter, 2, 2, '#c4b5fd');
  px(ctx, x - dx * 2 - dy * jitter, y - dy * 2 + dx * jitter, 2, 2, '#ddd6fe');
  ctx.globalAlpha = 1;
  px(ctx, x - 1, y - 1, 3, 3, '#fde047');
  px(ctx, x, y, 1, 1, '#ffffff');
  px(ctx, x + dx * 2, y + dy * 2, 1, 1, '#fef9c3');
  ctx.globalAlpha = prevAlpha;
}
