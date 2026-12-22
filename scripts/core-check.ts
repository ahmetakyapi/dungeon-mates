// Çekirdek denetimler: saldırı anatomisi, tehdit hedeflemesi, koşma, karşılaşma
// yapısı ve kat paletleri. Eskiden dört ayrı betikti (combat / threat / encounter /
// visual) ve yalnız ekrana yazıyordu, hiç başarısız olmuyordu; şimdi iddia ediyor.
//
//   npm run check:core
import { check, section, finish } from './lib/check';
import { Monster } from '../server/entities/Monster';
import { Player } from '../server/entities/Player';
import { DungeonGenerator } from '../server/dungeon/DungeonGenerator';
import { ELITE_AFFIXES, floorTheme, rollEliteAffix, TELEGRAPH_NONE, type MonsterType, type TileType } from '../shared/types';
import { CLASS_STATS, FOOT_DX, FOOT_DY, TILE_INTERACT_RADIUS, footNearTile, DODGE_SPEED_MULT, PLAYER_SPEED, TICK_RATE } from '../shared/types';

const open = (size: number): TileType[][] =>
  Array.from({ length: size }, () => Array.from({ length: size }, (): TileType => 'floor'));
const tiles = open(32);

// ---------------------------------------------------------------------------
section('Saldırı anatomisi (hazırlık → vuruş → toparlanma)');
for (const type of ['skeleton', 'dark_knight', 'gargoyle', 'phantom'] as MonsterType[]) {
  const m = new Monster(type, { x: 10, y: 10 }, 0);
  const players = [{ id: 'p1', position: { x: 10.8, y: 10 }, alive: true }];
  const phases = new Set<string>();
  let telegraphs = 0;
  let hits = 0;
  for (let i = 0; i < 120; i++) {
    const r = m.update(players, tiles);
    phases.add(m.state.attackPhase);
    if (m.state.telegraphKind !== TELEGRAPH_NONE) telegraphs++;
    if (r || m.pendingProjectile) hits++;
  }
  check(`${type}: hazırlık, vuruş ve toparlanma fazlarından geçer`,
    phases.has('windup') && phases.has('active') && phases.has('recovery'), [...phases].join('/'));
  check(`${type}: telegraf gösterir ve vurur`, telegraphs > 0 && hits > 0, `telegraf ${telegraphs} tick, vuruş ${hits}`);
}

{
  const boss = new Monster('boss_forge_guardian' as MonsterType, { x: 10, y: 10 }, 0);
  const near = [{ id: 'p1', position: { x: 11.5, y: 10 }, alive: true }];
  let telegraphed = false;
  let resolvedAt = -1;
  for (let i = 0; i < 200; i++) {
    boss.update(near, tiles);
    if (boss.state.telegraphKind !== TELEGRAPH_NONE) telegraphed = true;
    if (boss.aoeHits.length > 0 && resolvedAt < 0) resolvedAt = i;
  }
  check('Demirci Koruyucu alan vuruşu önce telegraflanır, sonra iner', telegraphed && resolvedAt > 0, `iniş tick ${resolvedAt}`);

  const boss2 = new Monster('boss_forge_guardian' as MonsterType, { x: 10, y: 10 }, 0);
  const mover = [{ id: 'p1', position: { x: 11.5, y: 10 }, alive: true }];
  let hitsWhileFleeing = 0;
  for (let i = 0; i < 200; i++) {
    if (boss2.pendingAoe) mover[0].position.x = 30; // hazırlıkta uzaklaş
    boss2.update(mover, tiles);
    hitsWhileFleeing += boss2.aoeHits.length;
  }
  check('telegraf sırasında çemberden çıkan oyuncu vurulmaz', hitsWhileFleeing === 0, `isabet ${hitsWhileFleeing}`);
}

// ---------------------------------------------------------------------------
section('Tehdit hedeflemesi');
{
  // Canavar sabit tutulur; yoksa hedefine yürüyüp ona en yakın olur ve sınama anlamını yitirir.
  const squishy = { id: 'mage', position: { x: 10.5, y: 10 }, alive: true };
  const tank = { id: 'warrior', position: { x: 13, y: 10 }, alive: true };
  const players = [squishy, tank];
  const m = new Monster('skeleton', { x: 10, y: 10 }, 0);
  const settle = (ticks: number): string | null => {
    for (let i = 0; i < ticks; i++) {
      m.state.position.x = 10;
      m.state.position.y = 10;
      m.update(players, tiles);
    }
    return m.state.targetPlayerId;
  };
  check('tehdit yokken en yakın hedeflenir', settle(30) === 'mage');
  m.addThreat('warrior', 260);
  check('tank tehdidi en yakını geçer', settle(30) === 'warrior');
  check('tehdit sönünce yine en yakın', settle(600) === 'mage');
}

// ---------------------------------------------------------------------------
section('Koşma');
{
  const floor = open(24);
  const mk = (): Player => { const p = new Player('p', 'T', { x: 6, y: 6 }); p.selectClass('warrior'); return p; };
  const walk = (p: Player, sprint: boolean, ticks: number): number => {
    for (let i = 0; i < ticks; i++) p.processInput({ dx: 1, dy: 0, attack: false, ability: false, sprint }, floor, i, []);
    return p.state.position.x - 6;
  };
  const plain = walk(mk(), false, 20);
  const fast = walk(mk(), true, 20);
  check('koşan oyuncu en az %20 daha uzağa gider', fast > plain * 1.2, `${plain.toFixed(2)} → ${fast.toFixed(2)} karo`);
  // Shift held + attack: the swing stops the sprint (the press used to be swallowed).
  const runner = mk();
  const atkSprint = runner.processInput({ dx: 1, dy: 0, attack: true, ability: false, sprint: true }, floor, 99, []);
  const atkWalk = mk().processInput({ dx: 1, dy: 0, attack: true, ability: false, sprint: false }, floor, 99, []);
  check('koşarken saldırı koşuyu keser ve savurur', atkSprint !== null && atkWalk !== null && !runner.state.sprinting);
  const x0 = runner.state.position.x;
  runner.processInput({ dx: 1, dy: 0, attack: false, ability: false, sprint: true }, floor, 100, []);
  const swingStep = runner.state.position.x - x0;
  for (let i = 0; i < 8; i++) runner.processInput({ dx: 1, dy: 0, attack: false, ability: false, sprint: true }, floor, 101 + i, []);
  const x1 = runner.state.position.x;
  runner.processInput({ dx: 1, dy: 0, attack: false, ability: false, sprint: true }, floor, 110, []);
  check('savuruş bitince koşu kendiliğinden döner', runner.state.position.x - x1 > swingStep * 1.2 && runner.state.sprinting,
    `${swingStep.toFixed(3)} → ${(runner.state.position.x - x1).toFixed(3)} karo/tick`);
  // Roll: front-loaded speed, same distance as the old flat 3.5×.
  const roller = mk();
  const steps: number[] = [];
  let rx = roller.state.position.x;
  for (let i = 0; i < 6; i++) {
    roller.processInput({ dx: 1, dy: 0, attack: false, ability: false, dodge: i === 0 }, floor, 200 + i, []);
    steps.push(roller.state.position.x - rx); rx = roller.state.position.x;
  }
  const flat = CLASS_STATS.warrior.speed * PLAYER_SPEED * DODGE_SPEED_MULT / TICK_RATE;
  const dist = steps.slice(0, 5).reduce((a, b) => a + b, 0);
  check('takla öne yüklü: ilk adım en hızlı, son adım en yavaş, mesafe düz 3,5× ile aynı (±%2)',
    steps[0] > steps[2] && steps[2] > steps[4] && Math.abs(dist - flat * 5) <= flat * 5 * 0.02,
    steps.map((x) => x.toFixed(2)).join(' '));
}

// ---------------------------------------------------------------------------
section('Köşe kaydırma (koridor ağzı, kapı)');
{
  // Wall from x = 10 on, with a three-tile corridor mouth at rows 10-12.
  const grid = open(24);
  for (let y = 0; y < 24; y++) for (let x = 10; x < 24; x++) if (y < 10 || y > 12) grid[y][x] = 'wall';
  const enters = (startY: number, dx: number, dy: number): boolean => {
    const p = new Player('p', 'T', { x: 8, y: startY });
    p.selectClass('warrior');
    for (let i = 0; i < 60; i++) p.processInput({ dx, dy, attack: false, ability: false, sprint: false }, grid, i, []);
    return p.state.position.x > 11;
  };
  // The mouth admits a hero (radius 0.4) centred at y 10.4-12.6; 10.1 and 12.9 are 0.3 tile off.
  check('yarım karo kaçık düz yürüyen kahraman koridora köşeden kayıp girer', enters(10.1, 1, 0) && enters(12.9, 1, 0));
  check('düz duvara yürüyen kahraman yana kaymaz', !enters(7.5, 1, 0) && !enters(15.5, 1, 0));
  const still = new Player('p', 'T', { x: 9.5, y: 7.5 });
  still.selectClass('warrior');
  for (let i = 0; i < 30; i++) still.processInput({ dx: 1, dy: 0, attack: false, ability: false, sprint: false }, grid, i, []);
  check('duvara dayanan kahraman yerinde kalır (titremez)', Math.abs(still.state.position.y - 7.5) < 1e-6);
}

// ---------------------------------------------------------------------------
section('Karşılaşma yapısı (10 kat)');
{
  const gen = new DungeonGenerator();
  let doors = 0;
  let chests = 0;
  for (let floor = 1; floor <= 10; floor++) {
    const d = gen.generate(floor, 1);
    for (const row of d.tiles) for (const t of row) {
      if (t === 'door') doors++;
      if (t === 'chest') chests++;
    }
  }
  check('kilitlenebilir kapı karoları oyulur', doors > 0, `${doors} kapı`);
  // Eskiden her odada 1-2 sandık vardı (kat başına 6-14 bedava sandık).
  check('sandık ekonomisi: kat başına ortalama 1-6 sandık', chests >= 10 && chests <= 60, `${(chests / 10).toFixed(1)}/kat`);

  const rolled = new Set<string>();
  for (let i = 0; i < 300; i++) rolled.add(rollEliteAffix(10));
  check('10. katta her elit özelliği çıkabilir', rolled.size === Object.keys(ELITE_AFFIXES).length,
    `${rolled.size}/${Object.keys(ELITE_AFFIXES).length}`);

  const base = new Monster('skeleton', { x: 5, y: 5 }, 0);
  const elite = new Monster('skeleton', { x: 5, y: 5 }, 0);
  elite.makeElite(10);
  check('elit daha dayanıklı ve sert vurur', elite.state.maxHp > base.state.maxHp && elite.scaledAttack > base.scaledAttack && !!elite.state.eliteAffix,
    `can ${base.state.maxHp}→${elite.state.maxHp}, saldırı ${base.scaledAttack}→${elite.scaledAttack}`);
}

// ---------------------------------------------------------------------------
section('Kat paletleri ve duvar döşemesi');
{
  const floors = new Set<string>();
  const walls = new Set<string>();
  for (let f = 1; f <= 10; f++) {
    const t = floorTheme(f);
    floors.add(t.floor[1]);
    walls.add(t.wall[1]);
  }
  check('her katın zemin rengi ayrı', floors.size === 10, `${floors.size}/10`);
  check('her katın duvar rengi ayrı', walls.size === 10, `${walls.size}/10`);

  const d = new DungeonGenerator().generate(3, 1);
  const solid = (t: string): boolean => t === 'wall' || t === 'void';
  const masks = new Set<number>();
  for (let y = 1; y < d.height - 1; y++) {
    for (let x = 1; x < d.width - 1; x++) {
      if (d.tiles[y][x] !== 'wall') continue;
      masks.add((solid(d.tiles[y - 1][x]) ? 1 : 0) | (solid(d.tiles[y][x + 1]) ? 2 : 0)
        | (solid(d.tiles[y + 1][x]) ? 4 : 0) | (solid(d.tiles[y][x - 1]) ? 8 : 0));
    }
  }
  check('duvar komşuluk maskesi çeşitli (otomatik döşeme)', masks.size > 6, `${masks.size} maske`);
}

section('[foot-reach] Merdiven ve sandık menzili');
{
  // Ayağı merdivenin dört yanına aynı uzaklığa koy: cevap yöne göre değişmez.
  const at = (dx: number, dy: number) => ({ x: 10.5 + dx - FOOT_DX, y: 10.5 + dy - FOOT_DY });
  const all = (d: number) => [[d, 0], [-d, 0], [0, d], [0, -d]].map(([x, y]) => footNearTile(at(x, y), 10, 10, TILE_INTERACT_RADIUS));
  check('menzil içinde dört yandan da açılır', all(TILE_INTERACT_RADIUS - 0.05).every(Boolean));
  check('menzil dışında hiçbir yandan açılmaz', !all(TILE_INTERACT_RADIUS + 0.05).some(Boolean));
}

finish('core');
