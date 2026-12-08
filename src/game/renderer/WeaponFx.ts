// ==========================================
// Dungeon Mates — Silah Görselleri (zemin ve mermi)
//
// Yerde duran silah: nadirlik renginde nabız atan hale + ikonun kendisi
// (`HeroWeapons.drawWeaponIcon`, oyunun yoğunluğunda pişmiş vektör ikon). Fırtına Kitabı'nın
// yıldırım oku da burada. Kare başına nesne üretilmez; parıltılar önbellekli sprite (`WorldFx`).
// ==========================================

import { TILE_SIZE, WEAPON_BY_ID, WEAPON_RARITY, type WeaponDef } from '../../../shared/types';
import { WEAPON_ICON_SIZE, drawWeaponIcon } from './HeroWeapons';
import { heroDensity } from './HeroSprites';
import { glowSprite, softDot } from './WorldFx';

type Ctx = CanvasRenderingContext2D;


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

  // [item-art] Soft glow pool on the floor (cached radial sprite, squashed into an ellipse) — no stepped pixel diamond.
  const glow = glowSprite(rarity.glow);
  if (glow) {
    ctx.globalAlpha = 0.45 + pulse * 0.25;
    ctx.drawImage(glow, cx - 15, baseY - 5, 30, 10);
  }
  ctx.globalAlpha = 0.55 + pulse * 0.35;
  ctx.strokeStyle = rarity.color;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.ellipse(cx, baseY, 8 + pulse, 2.6 + pulse * 0.4, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Destansı: ışık sütunu (yumuşak kenarlı)
  if (def.rarity === 'epic' && glow) {
    ctx.globalAlpha = 0.16 + pulse * 0.1;
    ctx.drawImage(glow, cx - 5, baseY - 38, 10, 40);
    ctx.globalAlpha = 0.28 + pulse * 0.14;
    ctx.fillStyle = rarity.color;
    ctx.fillRect(cx - 0.75, baseY - 34, 1.5, 34);
  }

  // İkon — hafifçe süzülür (alt piksel: yuvarlanmaz, basamaklanmaz)
  ctx.globalAlpha = 1;
  const bob = Math.sin(frame * 0.1) * 1.5;
  drawWeaponIcon(ctx, def.id, cx - WEAPON_ICON_SIZE / 2, baseY - WEAPON_ICON_SIZE + 2 + bob, 1, heroDensity());

  // Dönen iki ışık zerresi
  const a = frame * 0.09;
  const dot = softDot('#ffffff');
  const dot2 = softDot(rarity.color);
  ctx.globalAlpha = 0.9;
  if (dot) ctx.drawImage(dot, cx + Math.cos(a) * 9 - 2, baseY - 12 + Math.sin(a) * 5, 4, 4);
  if (dot2) ctx.drawImage(dot2, cx - Math.cos(a) * 9 - 2, baseY - 12 - Math.sin(a) * 5, 4, 4);
  ctx.globalAlpha = prevAlpha;
}

/** Fırtına Kitabı: kırık çizgili, titreyen bir yıldırım oku. */
export function drawSparkBolt(ctx: Ctx, x: number, y: number, frame: number, vx: number, vy: number): void {
  const len = Math.hypot(vx, vy) || 1;
  const dx = vx / len;
  const dy = vy / len;
  const jitter = frame % 2 === 0 ? 1 : -1;
  const prevAlpha = ctx.globalAlpha;
  // A jagged stroke (three kinks that flip every frame) and a hot soft core — no square dots.
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.globalAlpha = 0.45;
  ctx.strokeStyle = '#a78bfa';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x - dx * 9, y - dy * 9);
  ctx.lineTo(x - dx * 6 - dy * jitter * 2, y - dy * 6 + dx * jitter * 2);
  ctx.lineTo(x - dx * 3 + dy * jitter * 2, y - dy * 3 - dx * jitter * 2);
  ctx.lineTo(x, y);
  ctx.stroke();
  ctx.globalAlpha = 0.95;
  ctx.strokeStyle = '#ede9fe';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  const core = softDot('#fde047');
  ctx.globalAlpha = 1;
  if (core) ctx.drawImage(core, x - 3.5, y - 3.5, 7, 7);
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'miter';
  ctx.globalAlpha = prevAlpha;
}
