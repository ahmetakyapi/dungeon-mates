/**
 * Crowd + enemy AI checks — sunucusuz.
 *
 *   1. Oda nüfusu: gerçek kat üreticisiyle 1/2/4 oyuncu — kat başına gövde,
 *      oda tavanı (sürü üyeleri dahil), sürü boyu.
 *   2. Yön bulma (server/entities/MonsterNav.ts): duvarın arkasındaki oyuncuya
 *      dolaşarak varmak, ayrışma (üst üste binmek yok), kuşatma yuvaları,
 *      görüşü kapalı menzillinin yer değiştirmesi, korkak kaçışı ve bütçesi.
 *   3. Bedel: yön bulucu tick başına ucuz kalır.
 *
 *   npx tsx scripts/crowd-check.ts      (npm run check:crowd)
 */
import type { Server, Socket } from 'socket.io';
import { GameRoom } from '../server/GameRoom';
import { Monster } from '../server/entities/Monster';
import { MonsterNav } from '../server/entities/MonsterNav';
import {
  MAX_MONSTERS_PER_ROOM, MONSTER_GROUP_SIZE, ATTACK_PROFILES, ATTACK_TOKENS, CROWD_BY_PLAYERS, FLEE_TUNING, waveMonsterCount, createRng,
  type DungeonRoom, type MonsterType, type PlayerClass, type TileType, type Vec2,
} from '../shared/types';

import { check, section, finish } from './lib/check';

let rng = createRng(20261206);
Math.random = () => rng();

const io: Server = Object.assign(Object.create(null), { to: () => ({ emit: () => {} }) });
const sock = (id: string): Socket => Object.assign(Object.create(null), { id, emit: () => {}, join: () => {} });
const CLASSES: PlayerClass[] = ['warrior', 'mage', 'archer', 'healer'];

function floorStats(party: number, floor: number, seeds: number): { avg: number; maxRoom: number; maxSwarm: number } {
  let total = 0;
  let maxRoom = 0;
  for (let s = 0; s < seeds; s++) {
    rng = createRng(1000 + party * 97 + floor * 13 + s);
    const room = new GameRoom(io, 'CRWD', () => {});
    room.isSolo = party === 1;
    for (let i = 0; i < party; i++) room.addPlayer(sock(`p${i}`), `P${i}`);
    if (party === 1) room.skipToClassSelect(); else room.startClassSelect('p0');
    for (let i = 0; i < party; i++) { room.handleClassSelect(`p${i}`, CLASSES[i]); room.handleReady(`p${i}`); }
    room['currentFloor'] = floor;
    room['currentFloorModifiers'] = [];
    room['generateFloor'](floor);
    total += (room['monsters'] as Map<string, Monster>).size;
    for (const r of room['rooms'] as DungeonRoom[]) {
      if (r.isBossRoom || r.category !== 'normal') continue;
      maxRoom = Math.max(maxRoom, r.monsterIds.length);
    }
    room.destroy();
  }
  let maxSwarm = 0;
  for (const g of Object.values(MONSTER_GROUP_SIZE)) if (g) maxSwarm = Math.max(maxSwarm, g[1]);
  return { avg: total / seeds, maxRoom, maxSwarm };
}

// ---------------------------------------------------------------------------
section('Oda nüfusu (gerçek kat üreticisi)');
{
  const solo1 = floorStats(1, 1, 6);
  const duo1 = floorStats(2, 1, 6);
  const four1 = floorStats(4, 1, 6);
  const four5 = floorStats(4, 5, 6);
  console.log(`  kat 1: tek ${solo1.avg.toFixed(0)} · iki ${duo1.avg.toFixed(0)} · dört ${four1.avg.toFixed(0)} canavar (oda tavanı ${four1.maxRoom}); kat 5 dört kişi ${four5.avg.toFixed(0)}`);
  check('4 kişilik 1. kat kalabalık değil (≤ 60 canavar; eskiden 115-140)', four1.avg <= 60, four1.avg.toFixed(0));
  check('tek kişilik 1. kat boş değil (≥ 6 canavar)', solo1.avg >= 6, solo1.avg.toFixed(0));
  // Sıradan oda: gövde tavanı + bir elit.
  check('sıradan odada gövde tavanı tutar (sürü üyeleri dahil, + 1 elit)', Math.max(four1.maxRoom, four5.maxRoom) <= MAX_MONSTERS_PER_ROOM + 1,
    `${Math.max(four1.maxRoom, four5.maxRoom)} / ${MAX_MONSTERS_PER_ROOM}+1`);
  check('sürüler küçük (grup en çok 2)', four1.maxSwarm <= 2, String(four1.maxSwarm));
  check('parti büyüdükçe nüfus yumuşak artar (4 kişi ≤ 2× tek kişi oranı)', CROWD_BY_PLAYERS[4] / CROWD_BY_PLAYERS[1] <= 2,
    (CROWD_BY_PLAYERS[4] / CROWD_BY_PLAYERS[1]).toFixed(2));
  check('takviye dalgası küçük (10. kat 4 kişi ≤ 7)', waveMonsterCount(10, 4) <= 7 && waveMonsterCount(1, 1) >= 2,
    `${waveMonsterCount(1, 1)}…${waveMonsterCount(10, 4)}`);
}

// ---------------------------------------------------------------------------
const room = (w: number, h: number, paint?: (t: TileType[][]) => void): TileType[][] => {
  const t: TileType[][] = Array.from({ length: h }, (_, y) =>
    Array.from({ length: w }, (_, x): TileType => (x === 0 || y === 0 || x === w - 1 || y === h - 1 ? 'wall' : 'floor')));
  paint?.(t);
  return t;
};
type Ref = { id: string; position: Vec2; alive: boolean };
function sim(tiles: TileType[][], monsters: Monster[], players: Ref[], ticks: number, each?: (t: number) => void): MonsterNav {
  const nav = new MonsterNav();
  const map = new Map<string, Monster>();
  for (const m of monsters) map.set(m.state.id, m);
  for (let t = 0; t < ticks; t++) {
    nav.beginTick(t, tiles, players, map);
    for (const m of monsters) if (m.state.alive) m.update(players, tiles);
    each?.(t);
  }
  return nav;
}
const d = (a: Vec2, b: Vec2): number => Math.hypot(a.x - b.x, a.y - b.y);

section('Yön bulma');
{
  // A long wall between monster and player, open only at the far end: the
  // straight line is blocked, the way round is ~20 tiles.
  const tiles = room(24, 16, (t) => { for (let y = 1; y < 12; y++) t[y][12] = 'wall'; });
  const player: Ref = { id: 'p1', position: { x: 16.5, y: 3.5 }, alive: true };
  const sk = new Monster('skeleton', { x: 10.5, y: 3.5 }, 0);
  let reached = -1;
  sim(tiles, [sk], [player], 400, (t) => { if (reached < 0 && d(sk.state.position, player.position) < 1.6) reached = t; });
  check('duvarın arkasındaki oyuncuya dolaşarak varır', reached >= 0, reached >= 0 ? `${(reached / 20).toFixed(1)} sn` : `kaldı: ${d(sk.state.position, player.position).toFixed(1)} karo`);

  // A pillar in the way: no blind sliding, still arrives quickly.
  const pillar = room(20, 14, (t) => { for (let y = 5; y <= 8; y++) for (let x = 9; x <= 10; x++) t[y][x] = 'wall'; });
  const p2: Ref = { id: 'p1', position: { x: 13.5, y: 6.5 }, alive: true };
  const rat = new Monster('slime', { x: 7.5, y: 6.5 }, 0);
  let got = -1;
  sim(pillar, [rat], [p2], 300, (t) => { if (got < 0 && d(rat.state.position, p2.position) < 1.4) got = t; });
  check('sütunun etrafından dolanır', got >= 0, got >= 0 ? `${(got / 20).toFixed(1)} sn` : 'takıldı');
}

section('Ayrışma ve kuşatma');
{
  const tiles = room(30, 30);
  const player: Ref = { id: 'p1', position: { x: 15.5, y: 15.5 }, alive: true };
  const pack: Monster[] = [];
  for (let i = 0; i < 4; i++) pack.push(new Monster('skeleton', { x: 10.5, y: 15.5 }, 0));
  let minPair = Infinity;
  sim(tiles, pack, [player], 160, (t) => {
    if (t < 100) return;
    for (let i = 0; i < pack.length; i++) for (let j = i + 1; j < pack.length; j++) minPair = Math.min(minPair, d(pack[i].state.position, pack[j].state.position));
  });
  check('aynı karede doğan dört iskelet üst üste kalmaz', minPair > 0.45, `en yakın çift ${minPair.toFixed(2)} karo`);
  // Surround: the pack is spread round the player, not queued on one side.
  let cs = 0;
  let sn = 0;
  for (const m of pack) {
    const a = Math.atan2(m.state.position.y - player.position.y, m.state.position.x - player.position.x);
    cs += Math.cos(a);
    sn += Math.sin(a);
  }
  const bunching = Math.hypot(cs, sn) / pack.length; // 1 = all on one side, 0 = evenly round
  check('yakın dövüşçüler oyuncunun çevresine dağılır', bunching < 0.6, `toplanma ${bunching.toFixed(2)} (1 = tek yanda)`);
  const close = pack.filter((m) => d(m.state.position, player.position) < 1.6).length;
  check('kuşatanlar vuruş menzilinde kalır', close >= 3, `${close}/4 menzilde`);
}

section('Dövüş dansı');
{
  // [spacing-dance] A skeleton beside the player: while its swing cools down it
  // circles instead of standing still, and still swings about as often.
  const tiles = room(30, 30);
  const player: Ref = { id: 'p1', position: { x: 15.5, y: 15.5 }, alive: true };
  const sk = new Monster('skeleton', { x: 17, y: 15.5 }, 0);
  let swings = 0;
  let prevPhase = 'idle';
  let turned = 0;
  let prevA = Math.atan2(sk.state.position.y - player.position.y, sk.state.position.x - player.position.x);
  let farthest = 0;
  const T = 400;
  sim(tiles, [sk], [player], T, (t) => {
    if (sk.state.attackPhase === 'windup' && prevPhase !== 'windup') swings++;
    prevPhase = sk.state.attackPhase;
    const a = Math.atan2(sk.state.position.y - player.position.y, sk.state.position.x - player.position.x);
    let da = a - prevA;
    if (da > Math.PI) da -= Math.PI * 2; else if (da < -Math.PI) da += Math.PI * 2;
    if (t > 40) { turned += Math.abs(da); farthest = Math.max(farthest, d(sk.state.position, player.position)); }
    prevA = a;
  });
  const p = ATTACK_PROFILES.skeleton;
  const cycle = p.windupTicks + p.activeTicks + p.recoveryTicks + p.cooldownTicks;
  const expected = (T - 40) / cycle;
  check('bekleme sırasında kahramanın çevresinde döner', turned > Math.PI, `${(turned * 180 / Math.PI).toFixed(0)}° dönüş`);
  check('dans saldırı sıklığını düşürmez', swings >= expected * 0.85, `${swings} savuruş / ~${expected.toFixed(1)} beklenen`);
  check('dansta kılıç erişiminde kalır', farthest < p.range + 0.6, `en uzak ${farthest.toFixed(2)} karo`);
}

section('Saldırı jetonu');
{
  // [attack-token] Six skeletons on one hero: at most ATTACK_TOKENS.perTarget wind up at once, and everyone still gets a turn.
  const tiles = room(30, 30);
  const player: Ref = { id: 'p1', position: { x: 15.5, y: 15.5 }, alive: true };
  const pack: Monster[] = [];
  for (let i = 0; i < 6; i++) pack.push(new Monster('skeleton', { x: 15.5 + Math.cos(i) * 1.4, y: 15.5 + Math.sin(i) * 1.4 }, 0));
  const map = new Map<string, Monster>();
  for (const m of pack) map.set(m.state.id, m);
  const nav = new MonsterNav();
  let peak = 0;
  const swung = new Set<string>();
  for (let t = 0; t < 400; t++) {
    nav.beginTick(t, tiles, [player], map);
    for (const m of pack) m.update([player], tiles);
    let w = 0;
    for (const m of pack) if (m.state.attackPhase === 'windup') { w++; swung.add(m.state.id); }
    peak = Math.max(peak, w);
  }
  check('bir kahramana aynı anda en çok üç sıradan yakın dövüşçü hazırlanır', peak <= ATTACK_TOKENS.perTarget && peak >= 2, `tepe ${peak}`);
  check('sırası gelmeyen de vurur (altısı da savurdu)', swung.size === 6, `${swung.size}/6`);
}

section('Boşta yaşam');
{
  // [idle-life] Nobody around: a monster rests part of the time, faces where it
  // strolls, and stays near its post instead of drifting across the room.
  const tiles = room(40, 40);
  const far: Ref = { id: 'p1', position: { x: 2.5, y: 2.5 }, alive: true };
  const mobs = [new Monster('skeleton', { x: 20, y: 20 }, 0), new Monster('goblin', { x: 24, y: 22 }, 0), new Monster('slime', { x: 18, y: 25 }, 0)];
  let still = 0;
  let total = 0;
  let drift = 0;
  const prev = mobs.map((m) => ({ x: m.state.position.x, y: m.state.position.y }));
  sim(tiles, mobs, [far], 1200, () => {
    mobs.forEach((m, i) => {
      const moved = d(m.state.position, prev[i]) > 1e-4;
      if (!moved) still++;
      total++;
      prev[i].x = m.state.position.x;
      prev[i].y = m.state.position.y;
      drift = Math.max(drift, d(m.state.position, m.spawnPosition));
    });
  });
  const share = still / total;
  check('fark etmeyen canavar arada durur', share > 0.25 && share < 0.8, `zamanın %${(share * 100).toFixed(0)}'i durarak`);
  check('dolaşırken yuvasının yakınında kalır', drift < 5, `en uzak ${drift.toFixed(2)} karo`);
}

section('Menzilli ve korkak');
{
  // Caster behind a wall within range: walks out for a clear shot.
  const tiles = room(24, 16, (t) => { for (let y = 4; y <= 11; y++) t[y][12] = 'wall'; });
  const player: Ref = { id: 'p1', position: { x: 15.5, y: 7.5 }, alive: true };
  const garg = new Monster('gargoyle', { x: 9.5, y: 7.5 }, 0);
  let sightAt = -1;
  const probe = new MonsterNav();
  sim(tiles, [garg], [player], 120, (t) => {
    probe.beginTick(t, tiles, [player], new Map());
    if (sightAt < 0 && probe.clearPath(garg.state.position.x, garg.state.position.y, player.position.x, player.position.y, 0.2)) sightAt = t;
  });
  check('görüşü kapalı menzilli açık atış için yer değiştirir', sightAt >= 0,
    sightAt >= 0 ? `${(sightAt / 20).toFixed(1)} sn` : `@${garg.state.position.x.toFixed(1)},${garg.state.position.y.toFixed(1)}`);

  // Coward at low health runs, then (budget spent) turns to fight.
  const open = room(30, 30);
  const p2: Ref = { id: 'p1', position: { x: 15.5, y: 15.5 }, alive: true };
  const cult = new Monster('rat' as MonsterType, { x: 17, y: 15.5 }, 0);
  cult.state.hp = Math.max(1, Math.floor(cult.state.maxHp * 0.1));
  const start = d(cult.state.position, p2.position);
  let farthest = start;
  let fled = 0;
  sim(open, [cult], [p2], FLEE_TUNING.budgetTicks + 60, () => {
    farthest = Math.max(farthest, d(cult.state.position, p2.position));
    if (cult.aiState === 'retreat') fled++;
  });
  check('düşük canlı korkak kaçar', farthest > start + 1.5, `${start.toFixed(1)} → ${farthest.toFixed(1)} karo`);
  check('kaçış bütçesi sınırlı (sonsuz kovalamaca yok)', fled <= FLEE_TUNING.budgetTicks, `${fled} tick`);
  const brave = new Monster('rat' as MonsterType, { x: 17, y: 15.5 }, 0);
  brave.makeElite(3);
  brave.state.hp = Math.max(1, Math.floor(brave.state.maxHp * 0.1));
  let braveFled = 0;
  sim(open, [brave], [p2], 40, () => { if (brave.aiState === 'retreat') braveFled++; });
  check('elitler kaçmaz', braveFled === 0, `${braveFled} tick`);
}

section('Bedel');
{
  // A 72×72 open floor, four players, sixty monsters: the per-tick nav cost.
  const tiles = room(72, 72, (t) => { for (let y = 10; y < 60; y += 7) for (let x = 5; x < 66; x++) if (x % 9 !== 0) t[y][x] = 'wall'; });
  const players: Ref[] = [0, 1, 2, 3].map((i) => ({ id: `p${i}`, position: { x: 8.5 + i * 15, y: 4.5 }, alive: true }));
  const monsters: Monster[] = [];
  for (let i = 0; i < 60; i++) monsters.push(new Monster(i % 3 === 0 ? 'rat' : 'skeleton', { x: 3.5 + (i % 30) * 2, y: 20.5 + Math.floor(i / 30) * 20 }, 0));
  const nav = new MonsterNav();
  const map = new Map<string, Monster>();
  for (const m of monsters) map.set(m.state.id, m);
  const t0 = performance.now();
  const TICKS = 400;
  for (let t = 0; t < TICKS; t++) {
    for (const p of players) { p.position.x = 8.5 + ((t / 7) % 50); }
    nav.beginTick(t, tiles, players, map);
    for (const m of monsters) m.update(players, tiles);
  }
  const ms = (performance.now() - t0) / TICKS;
  check('60 canavar + 4 oyuncu tick başına ucuz (< 4 ms, yön bulma dahil)', ms < 4, `${ms.toFixed(2)} ms/tick`);
}

finish('crowd');
