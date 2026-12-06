// Geliştirme aracı: kahraman sprite sayfalarını tarayıcıda çizer.
// `node scripts/hero-sheet.mjs` bunu paketleyip Playwright ile PNG'ye döker.
import { CLASS_COSMETICS, CLASS_ORDER, CLASS_WEAPONS, WEAPONS, type PlayerClass, type Direction } from '../shared/types';
import {
  HERO_ACTION, HERO_CELL, HERO_OX, HERO_OY, clearHeroCache, getHeroFrame, getHeroSprite, heroCacheStats, type HeroAction,
} from '../src/game/renderer/HeroSprites';
import { validateChibi } from '../src/game/renderer/ChibiHero';
import { WEAPON_ICON_SIZE, drawWeaponIcon, getWeaponIcon } from '../src/game/renderer/HeroWeapons';
import { drawPortrait, PORTRAIT_W, PORTRAIT_H } from '../src/game/renderer/PortraitRenderer';

type Cell = { cls: PlayerClass; facing: Direction; action: HeroAction; phase: number; weapon?: string; flash?: boolean; skin?: number; trail?: number };

type Crop = { x: number; y: number; w: number; h: number };
const FULL: Crop = { x: 0, y: 0, w: HERO_CELL, h: HERO_CELL };

function sheet(id: string, rows: Cell[][], scale: number, bg = '#3b3648', crop: Crop = FULL): void {
  const cols = Math.max(...rows.map((r) => r.length));
  const c = document.createElement('canvas');
  c.id = id;
  c.width = cols * crop.w * scale;
  c.height = rows.length * crop.h * scale;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, c.width, c.height);
  rows.forEach((row, r) => row.forEach((cell, i) => {
    const x = i * crop.w * scale, y = r * crop.h * scale;
    ctx.fillStyle = (i + r) % 2 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.10)';
    ctx.fillRect(x, y, crop.w * scale, crop.h * scale);
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.strokeRect(x + (HERO_OX - crop.x) * scale + 0.5, y + (HERO_OY - crop.y) * scale + 0.5, 16 * scale, 16 * scale);
    // Pişirme yoğunluğu = sayfa ölçeği: kare 1:1 cihaz pikseliyle çizilir.
    const s = getHeroSprite(cell.cls, cell.facing, cell.action, cell.phase, cell.weapon, cell.flash, scale, cell.skin ?? 0, cell.trail ?? 0);
    ctx.drawImage(s, crop.x * scale, crop.y * scale, crop.w * scale, crop.h * scale, x, y, crop.w * scale, crop.h * scale);
  }));
  document.body.appendChild(c);
}

const A = HERO_ACTION;
const problems = validateChibi();
(window as Window & { __problems?: string[] }).__problems = problems;

for (const cls of CLASS_ORDER) {
  const w = CLASS_WEAPONS[cls];
  sheet(`cls_${cls}`, [
    [
      { cls, facing: 'down', action: A.idle, phase: 0 }, { cls, facing: 'right', action: A.idle, phase: 0 },
      { cls, facing: 'up', action: A.idle, phase: 0 }, { cls, facing: 'left', action: A.idle, phase: 1 },
      { cls, facing: 'down', action: A.idle, phase: 4 }, { cls, facing: 'down', action: A.cast, phase: 0 },
    ],
    [0, 1, 2, 3, 4, 5, 6, 7].map((phase) => ({ cls, facing: 'right' as Direction, action: A.walk, phase })),
    [
      { cls, facing: 'down', action: A.walk, phase: 1 }, { cls, facing: 'down', action: A.walk, phase: 3 },
      { cls, facing: 'down', action: A.walk, phase: 5 }, { cls, facing: 'up', action: A.walk, phase: 1 },
      { cls, facing: 'down', action: A.wave, phase: 0 }, { cls, facing: 'down', action: A.wave, phase: 1 },
      { cls, facing: 'down', action: A.wave, phase: 3 }, { cls, facing: 'right', action: A.wave, phase: 1 },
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

// Yeni pozlar: ters vuruş, irkilme, zafer, seviye, diriliş, durma salınımı.
for (const cls of CLASS_ORDER) {
  const R = (facing: Direction, action: HeroAction, phases: number[]): Cell[] => phases.map((phase) => ({ cls, facing, action, phase }));
  sheet(`poses_${cls}`, [
    [...R('right', A.attack, [4, 5, 6]), ...R('down', A.attack, [4, 5, 6]), ...R('up', A.attack, [5])],
    [...R('right', A.hurt, [0, 1]), ...R('down', A.hurt, [0, 1]), ...R('up', A.hurt, [0]), ...R('right', A.settle, [0, 1, 2])],
    [...R('down', A.cheer, [0, 1, 2]), ...R('right', A.cheer, [1, 2]), ...R('up', A.cheer, [1]), ...R('left', A.cheer, [2])],
    [...R('down', A.levelup, [0, 1, 2]), ...R('right', A.levelup, [1]), ...R('down', A.revive, [0, 1, 2, 3]), ...R('right', A.revive, [0])],
  ], 3);
}

// Görünümler: sınıf × görünüm, üç yön + saldırı + zafer (3×), oyun boyu (1×).
for (const scale of [3, 1] as const) {
  sheet(`skins_${scale}x`, CLASS_ORDER.flatMap((cls) => CLASS_COSMETICS[cls].map((_, skin) => [
    { cls, facing: 'down' as Direction, action: A.idle, phase: 0, skin },
    { cls, facing: 'right' as Direction, action: A.walk, phase: 1, skin },
    { cls, facing: 'up' as Direction, action: A.idle, phase: 0, skin },
    { cls, facing: 'right' as Direction, action: A.attack, phase: 1, skin },
    { cls, facing: 'down' as Direction, action: A.cheer, phase: 1, skin },
    { cls, facing: 'right' as Direction, action: A.dodge, phase: 1, skin },
    { cls, facing: 'right' as Direction, action: A.downed, phase: 0, skin },
  ])), scale);
}
// Oyun boyunda 1:1 piksel: altı sınıf × üç görünüm yan yana.
sheet('skins_lineup', [0, 1, 2].map((skin) => CLASS_ORDER.map((cls) => ({ cls, facing: 'down' as Direction, action: A.idle, phase: 0, skin }))), 2, '#2a2633');

// Oyun ölçeği: altı sınıf yan yana, 3× — ekranda göründüğü boy.
for (const [id, bg] of [['lineup_dark', '#2a2633'], ['lineup_light', '#8a8172']] as const) {
  sheet(id, [
    CLASS_ORDER.map((cls) => ({ cls, facing: 'down' as Direction, action: A.idle, phase: 0 })),
    CLASS_ORDER.map((cls) => ({ cls, facing: 'right' as Direction, action: A.walk, phase: 1 })),
    CLASS_ORDER.map((cls) => ({ cls, facing: 'up' as Direction, action: A.idle, phase: 0 })),
  ], 3, bg);
}

// Oyun ölçeği (1× ve 2×): duruş, yürüyüş, vuruş, acı, sevinç, seviye — gölge, kontur ve yüz okunuyor mu?
for (const scale of [1, 2] as const) {
  sheet(`game_${scale}x`, [
    CLASS_ORDER.map((cls) => ({ cls, facing: 'down' as Direction, action: A.idle, phase: 0 })),
    CLASS_ORDER.map((cls) => ({ cls, facing: 'right' as Direction, action: A.walk, phase: 1 })),
    CLASS_ORDER.map((cls) => ({ cls, facing: 'down' as Direction, action: A.attack, phase: 2 })),
    CLASS_ORDER.map((cls) => ({ cls, facing: 'down' as Direction, action: A.hurt, phase: 0 })),
    CLASS_ORDER.map((cls) => ({ cls, facing: 'down' as Direction, action: A.cheer, phase: 1 })),
    CLASS_ORDER.map((cls) => ({ cls, facing: 'right' as Direction, action: A.cheer, phase: 1 })),
    CLASS_ORDER.map((cls) => ({ cls, facing: 'down' as Direction, action: A.levelup, phase: 2 })),
  ], scale, '#2a2633');
}

// Yakın plan: üç görünüm, göz kırpma, büyü, takla — yüzleri ve ayrıntıyı denetlemek için.
const CLOSE: Crop = { x: 14, y: 4, w: 56, h: 72 };
for (const [tag, list] of [['a', CLASS_ORDER.slice(0, 3)], ['b', CLASS_ORDER.slice(3)]] as const) sheet(`faces_${tag}`, list.map((cls) => [
  { cls, facing: 'down' as Direction, action: A.idle, phase: 0 },
  { cls, facing: 'right' as Direction, action: A.idle, phase: 0 },
  { cls, facing: 'up' as Direction, action: A.idle, phase: 0 },
  { cls, facing: 'down' as Direction, action: A.idle, phase: 4 },
  { cls, facing: 'left' as Direction, action: A.idle, phase: 6 },
  { cls, facing: 'right' as Direction, action: A.cast, phase: 1 },
]), 6, '#3b3648', CLOSE);

// İfadeler yakından: göz kırpma, efor (vuruş), acı, sevinç (ön ve yan), yere serilme.
sheet('expr', CLASS_ORDER.map((cls) => [
  { cls, facing: 'down' as Direction, action: A.idle, phase: 4 },
  { cls, facing: 'down' as Direction, action: A.attack, phase: 1 },
  { cls, facing: 'down' as Direction, action: A.hurt, phase: 0 },
  { cls, facing: 'right' as Direction, action: A.hurt, phase: 0 },
  { cls, facing: 'down' as Direction, action: A.cheer, phase: 1 },
  { cls, facing: 'right' as Direction, action: A.cheer, phase: 1 },
  { cls, facing: 'left' as Direction, action: A.cheer, phase: 2 },
  { cls, facing: 'down' as Direction, action: A.downed, phase: 0 },
]), 4, '#3b3648', CLOSE);

// Hız kovaları: yürüyüş / koşu / kalkış — pelerin, saç, şapka ucu ve kurdele ne kadar geride.
sheet('trail', CLASS_ORDER.map((cls) => [
  { cls, facing: 'right' as Direction, action: A.walk, phase: 2, trail: 0 },
  { cls, facing: 'right' as Direction, action: A.walk, phase: 2, trail: 1 },
  { cls, facing: 'right' as Direction, action: A.walk, phase: 2, trail: 2 },
  { cls, facing: 'down' as Direction, action: A.walk, phase: 2, trail: 0 },
  { cls, facing: 'down' as Direction, action: A.walk, phase: 2, trail: 1 },
  { cls, facing: 'up' as Direction, action: A.walk, phase: 2, trail: 0 },
  { cls, facing: 'up' as Direction, action: A.walk, phase: 2, trail: 1 },
]), 3);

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
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(getWeaponIcon(w.id, scale), col * WEAPON_ICON_SIZE * scale, row * WEAPON_ICON_SIZE * scale, WEAPON_ICON_SIZE * scale, WEAPON_ICON_SIZE * scale);
  });
  document.body.appendChild(c);
  // HUD ve zemin boyu: 24 ve 48 CSS px, 2× cihaz yoğunluğunda
  const s = document.createElement('canvas');
  s.id = 'icons_small';
  s.width = 18 * 48 * 2;
  s.height = (48 + 24) * 2 + 8;
  const sctx = s.getContext('2d')!;
  sctx.fillStyle = '#2a2633';
  sctx.fillRect(0, 0, s.width, s.height);
  sctx.scale(2, 2);
  WEAPONS.forEach((w, i) => {
    drawWeaponIcon(sctx, w.id, i * 48, 0, 2, 2);
    drawWeaponIcon(sctx, w.id, i * 48 + 12, 52, 1, 2);
  });
  document.body.appendChild(s);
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
    tmp.width = PORTRAIT_W * scale; tmp.height = PORTRAIT_H * scale;
    const tctx = tmp.getContext('2d')!;
    CLASS_ORDER.forEach((cls, i) => {
      drawPortrait(tctx, cls, t);
      ctx.drawImage(tmp, i * PORTRAIT_W * scale, 0, PORTRAIT_W * scale, PORTRAIT_H * scale);
    });
    document.body.appendChild(c);
  }
}

// Pişirme süresi ve önbellek boyu: oyun yoğunluğunda (3×) bir sınıfın bütün kareleri.
{
  clearHeroCache();
  const t0 = performance.now();
  let n = 0;
  for (const facing of ['down', 'up', 'right', 'left'] as Direction[]) {
    for (let ph = 0; ph < 8; ph++) { getHeroFrame('warrior', facing, A.idle, ph, undefined, false, 3); n++; }
    for (let ph = 0; ph < 8; ph++) { getHeroFrame('warrior', facing, A.walk, ph, undefined, false, 3); n++; }
    for (let ph = 0; ph < 3; ph++) { getHeroFrame('warrior', facing, A.attack, ph, undefined, false, 3); n++; }
    for (let ph = 0; ph < 2; ph++) { getHeroFrame('warrior', facing, A.cast, ph, undefined, false, 3); n++; }
  }
  const t1 = performance.now();
  const s = heroCacheStats();
  const t2 = performance.now();
  for (let i = 0; i < 10000; i++) getHeroFrame('warrior', 'right', A.walk, i & 3, undefined, false, 3);
  const t3 = performance.now();
  getHeroFrame('mage', 'right', A.walk, 1, undefined, false, 16);
  const t4 = performance.now();
  const b = heroCacheStats();
  (window as Window & { __stats?: string }).__stats =
    `3×: ${n} kare ${(t1 - t0).toFixed(0)} ms (kare başı ${((t1 - t0) / n).toFixed(1)} ms), ` +
    `${s.pixels} px (${(s.pixels / n).toFixed(0)} px/kare, ~${((s.pixels * 4) / 1048576).toFixed(1)} MB) · ` +
    `önbellekten 10k bakış ${(t3 - t2).toFixed(1)} ms · 16× tek kare ${(t4 - t3).toFixed(0)} ms, ${b.largePixels} px`;
}
