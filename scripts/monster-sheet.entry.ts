// Geliştirme aracı: boyama canavarların hareket ailelerini kare kare çizer.
// `node scripts/monster-sheet.mjs <dizin>` bunu paketleyip, görselleri sunan bir
// Next sunucusunda (MONSTER_SHEET_URL) Playwright ile PNG'ye döker.
import type { MonsterType } from '../shared/types';
import { MONSTER_STATS, TILE_SIZE } from '../shared/types';
import {
  initEntityArt, resetArtPose, solveArtPose, drawSolvedArt, setArtDensity, monsterArtKey,
  motionFamily, deathStyle, artAspect, DEATH_SHATTER, clearDeferred, type ArtPose,
} from '../src/game/renderer/EntityArt';
import { CombatFx } from '../src/game/renderer/CombatFx';

const SCALE = 3;
const CELL_W = 64;
const CELL_H = 58;
const FAMILIES: Array<[string, MonsterType[]]> = [
  ['slime', ['slime', 'lava_slime', 'deep_spawner']],
  ['skeletal', ['skeleton', 'plague_zombie']],
  ['flyer', ['bat', 'fire_imp', 'gargoyle']],
  ['ghost', ['wraith', 'frost_spirit']],
  ['heavy', ['minotaur', 'crystal_golem', 'chain_jailer']],
  ['caster', ['dark_nun', 'heresiarch', 'ember_elemental']],
  ['quad', ['grave_hound', 'spider', 'rat']],
  ['biped', ['goblin', 'rift_assassin']],
  ['boss', ['boss_stone_warden', 'boss_spider_queen']],
];

type Cell = { label: string; set: (p: ArtPose) => void; moving?: boolean; attacking?: boolean; faceLeft?: boolean; t: number; death?: number };

function rowsFor(): Array<{ name: string; cells: Cell[] }> {
  const rows: Array<{ name: string; cells: Cell[] }> = [];
  const idle: Cell[] = []; for (let i = 0; i < 8; i++) idle.push({ label: '', set: () => {}, t: i * 0.25 });
  rows.push({ name: 'idle', cells: idle });
  const walk: Cell[] = []; for (let i = 0; i < 8; i++) walk.push({ label: '', set: () => {}, moving: true, t: i * 0.06 });
  rows.push({ name: 'walk', cells: walk });
  const atk: Cell[] = [];
  for (const w of [0.2, 0.5, 0.8, 0.98]) atk.push({ label: '', set: (p) => { p.windup = w; }, t: 1 });
  for (const s of [1, 0.6]) atk.push({ label: '', set: (p) => { p.strike = s; }, attacking: true, t: 1 });
  for (const r of [0.8, 0.3]) atk.push({ label: '', set: (p) => { p.recover = r; }, attacking: true, t: 1 });
  rows.push({ name: 'attack', cells: atk });
  const hurt: Cell[] = [];
  for (const h of [1, 0.6, 0.3]) hurt.push({ label: '', set: (p) => { p.hit = h; p.hitDX = 1; p.flash = h > 0.7 ? 1 : 0; p.offX = 3 * h * h; }, t: 1 });
  for (const f of [0.9, 0.6, 0.4, 0.1]) hurt.push({ label: '', set: (p) => { p.flip = f; }, t: 1 });
  hurt.push({ label: '', set: (p) => { p.knock = 1; }, t: 1 });
  rows.push({ name: 'hit/turn/knock', cells: hurt });
  const ex: Cell[] = [];
  for (let i = 0; i < 4; i++) ex.push({ label: '', set: (p) => { p.exposed = 1; }, t: i * 0.2 });
  for (let i = 0; i < 4; i++) ex.push({ label: '', set: (p) => { p.exposed = 2; }, t: i * 0.15 });
  rows.push({ name: 'exposed', cells: ex });
  const st: Cell[] = [];
  for (const k of ['burn', 'poison', 'freeze', 'enrage'] as const) for (const t of [0, 0.4]) st.push({ label: '', set: (p) => { p[k] = 1; }, t });
  rows.push({ name: 'burn/poison/freeze/enrage', cells: st });
  const death: Cell[] = []; for (let i = 0; i < 8; i++) death.push({ label: '', set: () => {}, t: 0, death: i * 0.09 });
  rows.push({ name: 'death', cells: death });
  return rows;
}

function sheet(id: string, types: MonsterType[]): void {
  const rows = rowsFor();
  const cols = 8;
  const c = document.createElement('canvas');
  c.id = id;
  c.width = cols * CELL_W * SCALE;
  c.height = rows.length * types.length * CELL_H * SCALE;
  document.body.appendChild(c);
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#2a2622';
  ctx.fillRect(0, 0, c.width, c.height);
  setArtDensity(SCALE);
  let r = 0;
  for (const type of types) {
    const size = TILE_SIZE * MONSTER_STATS[type].size;
    const rs = Math.floor(size);
    const artH = type.startsWith('boss_') ? rs * 2 : Math.max(26, rs * 1.9);
    const k = Math.min(1, 46 / artH);
    for (const row of rows) {
      for (let i = 0; i < row.cells.length; i++) {
        const cell = row.cells[i];
        const x0 = i * CELL_W;
        const y0 = r * CELL_H;
        ctx.save();
        ctx.scale(SCALE, SCALE);
        ctx.fillStyle = (i + r) % 2 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.08)';
        ctx.fillRect(x0, y0, CELL_W, CELL_H);
        const cx = x0 + CELL_W / 2;
        const foot = y0 + CELL_H - 6;
        ctx.translate(cx, foot);
        ctx.scale(k, k);
        ctx.translate(-cx, -foot);
        if (cell.death !== undefined) {
          const fx = new CombatFx();
          const key = monsterArtKey(type);
          const style = deathStyle(type);
          const ok = style !== DEATH_SHATTER
            ? fx.corpse(key, cx, foot, artH, artAspect(key), false, style, 1, motionFamily(type) === 3 ? artH * 0.15 : 0, '#a8a29e')
            : fx.shatter(key, cx, foot, artH, artAspect(key), false, 3, 4, 1, 0, 1, false);
          if (ok) {
            let tt = 0;
            while (tt < cell.death) { fx.update(1 / 60); tt += 1 / 60; }
            fx.renderShards(ctx, 0, 0);
            fx.render(ctx, 0, 0);
          }
        } else {
          clearDeferred();
          const p = resetArtPose(cell.t);
          p.fam = motionFamily(type);
          p.speed = 1;
          cell.set(p);
          if (solveArtPose(monsterArtKey(type), cx, foot, artH, !!cell.moving, !!cell.attacking, !!cell.faceLeft, 0, p)) {
            const air = Math.min(0.55, p.outLift / Math.max(1, artH * 0.32));
            ctx.fillStyle = `rgba(0,0,0,${0.35 * (1 - air * 0.5)})`;
            ctx.beginPath();
            ctx.ellipse(cx, foot, size * 0.36 * (1 - air), size * 0.1 * (1 - air) + 0.5, 0, 0, Math.PI * 2);
            ctx.fill();
            drawSolvedArt(ctx, p);
          }
        }
        ctx.restore();
      }
      ctx.fillStyle = '#e7e5e4';
      ctx.font = '22px sans-serif';
      ctx.fillText(`${type} · ${row.name}`, 8, r * CELL_H * SCALE + 24);
      r++;
    }
  }
}

initEntityArt();
const wait = (): Promise<void> => new Promise((res) => setTimeout(res, 200));
(async () => {
  for (let i = 0; i < 30; i++) await wait(); // the paintings load and bake
  for (const [name, types] of FAMILIES) sheet(`sheet_${name}`, types);
  (window as unknown as { __done: boolean }).__done = true;
})();
