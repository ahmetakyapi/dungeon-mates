// Geliştirme aracı: kahraman sprite sayfalarını tarayıcıda çizer.
// `node scripts/hero-sheet.mjs` bunu paketleyip Playwright ile PNG'ye döker.
import { CLASS_ORDER, CLASS_WEAPONS, WEAPONS, type PlayerClass, type Direction } from '../shared/types';
import { HERO_ACTION, HERO_CELL, HERO_OX, HERO_OY, getHeroSprite, type HeroAction } from '../src/game/renderer/HeroSprites';
import { validateHeroArt } from '../src/game/renderer/HeroArt';
import { WEAPON_ICON_SIZE, getWeaponIcon } from '../src/game/renderer/HeroWeapons';
import { drawPortrait, PORTRAIT_W, PORTRAIT_H } from '../src/game/renderer/PortraitRenderer';

type Cell = { cls: PlayerClass; facing: Direction; action: HeroAction; phase: number; weapon?: string; flash?: boolean };

type Crop = { x: number; y: number; w: number; h: number };
const FULL: Crop = { x: 0, y: 0, w: HERO_CELL, h: HERO_CELL };

function sheet(id: string, rows: Cell[][], scale: number, bg = '#3b3648', crop: Crop = FULL): void {
  const cols = Math.max(...rows.map((r) => r.length));
  const c = document.createElement('canvas');
  c.id = id;
  c.width = cols * crop.w * scale;
  c.height = rows.length * crop.h * scale;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, c.width, c.height);
  rows.forEach((row, r) => row.forEach((cell, i) => {
    const x = i * crop.w * scale, y = r * crop.h * scale;
    ctx.fillStyle = (i + r) % 2 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.10)';
    ctx.fillRect(x, y, crop.w * scale, crop.h * scale);
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.strokeRect(x + (HERO_OX - crop.x) * scale + 0.5, y + (HERO_OY - crop.y) * scale + 0.5, 16 * scale, 16 * scale);
    const s = getHeroSprite(cell.cls, cell.facing, cell.action, cell.phase, cell.weapon, cell.flash);
    ctx.drawImage(s, crop.x, crop.y, crop.w, crop.h, x, y, crop.w * scale, crop.h * scale);
  }));
  document.body.appendChild(c);
}

const A = HERO_ACTION;
const problems = validateHeroArt();
(window as Window & { __problems?: string[] }).__problems = problems;

for (const cls of CLASS_ORDER) {
  const w = CLASS_WEAPONS[cls];
  sheet(`cls_${cls}`, [
    [
      { cls, facing: 'down', action: A.idle, phase: 0 }, { cls, facing: 'right', action: A.idle, phase: 0 },
      { cls, facing: 'up', action: A.idle, phase: 0 }, { cls, facing: 'left', action: A.idle, phase: 1 },
      { cls, facing: 'down', action: A.idle, phase: 4 }, { cls, facing: 'down', action: A.cast, phase: 0 },
    ],
    [
      { cls, facing: 'right', action: A.walk, phase: 0 }, { cls, facing: 'right', action: A.walk, phase: 1 },
      { cls, facing: 'right', action: A.walk, phase: 2 }, { cls, facing: 'right', action: A.walk, phase: 3 },
      { cls, facing: 'down', action: A.walk, phase: 1 }, { cls, facing: 'up', action: A.walk, phase: 3 },
    ],
    [
      { cls, facing: 'right', action: A.attack, phase: 0 }, { cls, facing: 'right', action: A.attack, phase: 1 },
      { cls, facing: 'right', action: A.attack, phase: 2 }, { cls, facing: 'down', action: A.attack, phase: 0 },
      { cls, facing: 'down', action: A.attack, phase: 1 }, { cls, facing: 'down', action: A.attack, phase: 2 },
    ],
    [
      { cls, facing: 'up', action: A.attack, phase: 0 }, { cls, facing: 'up', action: A.attack, phase: 1 },
      { cls, facing: 'up', action: A.attack, phase: 2 }, { cls, facing: 'right', action: A.dodge, phase: 1 },
      { cls, facing: 'right', action: A.downed, phase: 0 }, { cls, facing: 'right', action: A.idle, phase: 0, flash: true },
    ],
    [
      { cls, facing: 'down', action: A.idle, phase: 0, weapon: w[1].id }, { cls, facing: 'right', action: A.idle, phase: 0, weapon: w[1].id },
      { cls, facing: 'right', action: A.attack, phase: 1, weapon: w[1].id }, { cls, facing: 'down', action: A.idle, phase: 0, weapon: w[2].id },
      { cls, facing: 'right', action: A.idle, phase: 0, weapon: w[2].id }, { cls, facing: 'right', action: A.attack, phase: 1, weapon: w[2].id },
    ],
  ], 3);
}

// Oyun ölçeği: altı sınıf yan yana, 3× — ekranda göründüğü boy.
for (const [id, bg] of [['lineup_dark', '#2a2633'], ['lineup_light', '#8a8172']] as const) {
  sheet(id, [
    CLASS_ORDER.map((cls) => ({ cls, facing: 'down' as Direction, action: A.idle, phase: 0 })),
    CLASS_ORDER.map((cls) => ({ cls, facing: 'right' as Direction, action: A.walk, phase: 1 })),
    CLASS_ORDER.map((cls) => ({ cls, facing: 'up' as Direction, action: A.idle, phase: 0 })),
  ], 3, bg);
}

// Yakın plan: üç görünüm, göz kırpma, büyü, takla — yüzleri ve ayrıntıyı denetlemek için.
const CLOSE: Crop = { x: 13, y: 8, w: 46, h: 52 };
for (const [tag, list] of [['a', CLASS_ORDER.slice(0, 3)], ['b', CLASS_ORDER.slice(3)]] as const) sheet(`faces_${tag}`, list.map((cls) => [
  { cls, facing: 'down' as Direction, action: A.idle, phase: 0 },
  { cls, facing: 'right' as Direction, action: A.idle, phase: 0 },
  { cls, facing: 'up' as Direction, action: A.idle, phase: 0 },
  { cls, facing: 'down' as Direction, action: A.idle, phase: 4 },
  { cls, facing: 'left' as Direction, action: A.idle, phase: 6 },
  { cls, facing: 'right' as Direction, action: A.cast, phase: 1 },
]), 7, '#3b3648', CLOSE);

// Takla (dört faz × üç yön) ve yere serilme.
sheet('roll', CLASS_ORDER.map((cls) => [
  { cls, facing: 'right' as Direction, action: A.dodge, phase: 0 }, { cls, facing: 'right' as Direction, action: A.dodge, phase: 1 },
  { cls, facing: 'right' as Direction, action: A.dodge, phase: 2 }, { cls, facing: 'right' as Direction, action: A.dodge, phase: 3 },
  { cls, facing: 'down' as Direction, action: A.dodge, phase: 0 }, { cls, facing: 'up' as Direction, action: A.dodge, phase: 1 },
  { cls, facing: 'left' as Direction, action: A.downed, phase: 0 }, { cls, facing: 'up' as Direction, action: A.cast, phase: 0 },
]), 3);

// 18 silah × üç yön: duruş ve vuruş anı.
sheet('weapons', WEAPONS.map((w) => {
  const cls = CLASS_ORDER.find((c) => CLASS_WEAPONS[c].some((x) => x.id === w.id)) ?? 'warrior';
  return [
    { cls, facing: 'down' as Direction, action: A.idle, phase: 0, weapon: w.id },
    { cls, facing: 'right' as Direction, action: A.idle, phase: 0, weapon: w.id },
    { cls, facing: 'up' as Direction, action: A.idle, phase: 0, weapon: w.id },
    { cls, facing: 'down' as Direction, action: A.attack, phase: 0, weapon: w.id },
    { cls, facing: 'down' as Direction, action: A.attack, phase: 1, weapon: w.id },
    { cls, facing: 'right' as Direction, action: A.attack, phase: 0, weapon: w.id },
    { cls, facing: 'right' as Direction, action: A.attack, phase: 1, weapon: w.id },
    { cls, facing: 'right' as Direction, action: A.attack, phase: 2, weapon: w.id },
    { cls, facing: 'up' as Direction, action: A.attack, phase: 1, weapon: w.id },
    { cls, facing: 'left' as Direction, action: A.walk, phase: 1, weapon: w.id },
  ];
}), 2);

// Silah ikonları
{
  const scale = 5;
  const c = document.createElement('canvas');
  c.id = 'icons';
  c.width = 6 * WEAPON_ICON_SIZE * scale;
  c.height = 3 * WEAPON_ICON_SIZE * scale;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = '#2a2633';
  ctx.fillRect(0, 0, c.width, c.height);
  WEAPONS.forEach((w, i) => {
    const col = Math.floor(i / 3), row = i % 3;
    ctx.drawImage(getWeaponIcon(w.id), col * WEAPON_ICON_SIZE * scale, row * WEAPON_ICON_SIZE * scale, WEAPON_ICON_SIZE * scale, WEAPON_ICON_SIZE * scale);
  });
  document.body.appendChild(c);
}

// Portreler
{
  const scale = 4;
  for (const [tag, t] of [['a', 0.6], ['b', 3.05]] as const) {
    const c = document.createElement('canvas');
    c.id = `portraits_${tag}`;
    c.width = 6 * PORTRAIT_W * scale;
    c.height = PORTRAIT_H * scale;
    const ctx = c.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#15121c';
    ctx.fillRect(0, 0, c.width, c.height);
    const tmp = document.createElement('canvas');
    tmp.width = PORTRAIT_W; tmp.height = PORTRAIT_H;
    const tctx = tmp.getContext('2d')!;
    CLASS_ORDER.forEach((cls, i) => {
      drawPortrait(tctx, cls, t);
      ctx.drawImage(tmp, i * PORTRAIT_W * scale, 0, PORTRAIT_W * scale, PORTRAIT_H * scale);
    });
    document.body.appendChild(c);
  }
}
