/**
 * Game mode checks — sunucusuz: `npm run check:modes`
 *
 * Drives the real GameRoom with a recording stand-in for Socket.IO through each
 * mode's floor flow: Sefer ends at Karanmir, Sonsuz Derinlik keeps going past
 * floor 10, Boss Koşusu walks its five arenas with levels and talents granted,
 * and two Günlük Sefer rooms started on the same day get the same dungeon.
 * Also checks that nothing ever spawns inside a wall on the new layouts.
 */
import type { Server, Socket } from 'socket.io';
import { GameRoom } from '../server/GameRoom';
import { Monster } from '../server/entities/Monster';
import type { Player } from '../server/entities/Player';
import {
  GAME_MODES, MODE_ORDER, DEFAULT_MODE, isGameModeId, themeFloorOf, nextFloor, isBossFloor, isFinalFloor,
  floorLabel, modifierCount, endlessHpMult, floorLore, FLOOR_LORE, BOSS_RUSH_FLOORS, BOSS_RUSH_LEVEL_BY_FLOOR,
  BOSS_RUSH_START_GOLD, DAILY_DIFFICULTY, isBossMonster, dailyKey, createRng, hashSeed,
  type GameModeId, type GameState, type TileType, type RunSummary, type TalentDef, type PlayerClass, type LayoutId,
  BOSS_RUSH_POOL,
} from '../shared/types';

let failures = 0;
const check = (name: string, cond: boolean, detail = ''): void => {
  if (cond) { console.log(`  ok   ${name}`); return; }
  failures++;
  console.log(`  FAIL ${name}${detail ? ' — ' + detail : ''}`);
};
const section = (title: string): void => console.log(`\n${title}`);

const broadcasts: Array<{ event: string; data: unknown }> = [];
const io: Server = Object.assign(Object.create(null), {
  to: () => ({ emit: (event: string, data: unknown) => { broadcasts.push({ event, data }); } }),
});
const socket = (id: string): Socket => Object.assign(Object.create(null), { id, emit: () => {}, join: () => {} });
const eventsOf = <T>(event: string): T[] => broadcasts.filter((b) => b.event === event).map((b) => b.data as T);

function startRun(mode: GameModeId, players: Array<[string, PlayerClass]>, solo = false): GameRoom {
  const room = new GameRoom(io, 'MODE', () => {});
  room.isSolo = solo;
  for (const [id] of players) room.addPlayer(socket(id), `P-${id}`);
  if (solo) room.skipToClassSelect(); else room.startClassSelect(players[0][0]);
  room.handleSetMode(players[0][0], mode);
  for (const [id, cls] of players) { room.handleClassSelect(id, cls); room.handleReady(id); }
  return room;
}
const tick = (room: GameRoom, n = 1): void => { for (let i = 0; i < n; i++) room['gameTick'](); };
const floorOf = (room: GameRoom): number => room['currentFloor'] as number;
const monstersOf = (room: GameRoom): Map<string, Monster> => room['monsters'] as Map<string, Monster>;

/** Keep the party alive and healthy: these checks are about flow, not balance. */
function sustain(room: GameRoom): void {
  for (const p of (room['players'] as Map<string, { state: { hp: number; maxHp: number; alive: boolean } }>).values()) {
    p.state.alive = true;
    p.state.hp = p.state.maxHp;
  }
}

/**
 * Finish the current floor the way players would: every monster dies (waves
 * included), then the boss room clears or someone takes the stairs. Leaves the
 * room in `shopping`, `victory`, or on the same floor if something is wrong.
 */
function finishFloor(room: GameRoom): void {
  const startFloor = floorOf(room);
  const actor = (room['players'] as Map<string, { state: { position: { x: number; y: number } } }>).keys().next().value as string;
  for (let round = 0; round < 40; round++) {
    if (room.getPhase() !== 'playing' && room.getPhase() !== 'boss') return;
    if (floorOf(room) !== startFloor) return;
    sustain(room);
    for (const m of monstersOf(room).values()) m.state.alive = false;
    // Park the party in the start room so no arena or shrine gets triggered.
    const start = (room['rooms'] as Array<{ isStartRoom: boolean; centerX: number; centerY: number }>).find((r) => r.isStartRoom)!;
    for (const p of (room['players'] as Map<string, { state: { position: { x: number; y: number } } }>).values()) {
      p.state.position.x = start.centerX + 0.5;
      p.state.position.y = start.centerY + 0.5;
    }
    tick(room, 2);
    const rooms = room['rooms'] as Array<{ cleared: boolean; isStartRoom: boolean }>;
    if (room.getPhase() !== 'playing' && room.getPhase() !== 'boss') return;
    if (!rooms.every((r) => r.cleared || r.isStartRoom)) continue;
    // All clear and still here: this floor has stairs.
    const tiles = room['tiles'] as TileType[][];
    for (let y = 0; y < tiles.length; y++) {
      const x = tiles[y].indexOf('stairs');
      if (x < 0) continue;
      const p = (room['players'] as Map<string, { state: { position: { x: number; y: number } } }>).get(actor)!;
      p.state.position.x = x + 0.5;
      p.state.position.y = y + 0.5;
      room.handleInteract(actor);
      tick(room, 2);
      return;
    }
  }
}

/** Leave the shop and land on the next floor. */
function leaveShop(room: GameRoom): void {
  if (room.getPhase() !== 'shopping') return;
  for (const id of (room['players'] as Map<string, unknown>).keys()) room.handleShopDone(id);
  if (room.getPhase() === 'shopping') room['endShoppingPhase']();
}

/** Every monster and player stands on open ground. */
function spawnProblems(room: GameRoom): number {
  const tiles = room['tiles'] as TileType[][];
  let bad = 0;
  for (const m of monstersOf(room).values()) {
    if (m['collidesWithWall'](m.state.position.x, m.state.position.y, tiles)) {
      bad++;
      console.log(`    monster ${m.state.type} in a wall at ${m.state.position.x.toFixed(2)},${m.state.position.y.toFixed(2)} (floor ${floorOf(room)}, ${String(room['currentLayout'])})`);
    }
  }
  for (const p of (room['players'] as Map<string, { state: { position: { x: number; y: number } } }>).values()) {
    const t = tiles[Math.floor(p.state.position.y)]?.[Math.floor(p.state.position.x)];
    if (t !== 'floor' && t !== 'door') { bad++; console.log(`    player on ${String(t)} (floor ${floorOf(room)}, ${String(room['currentLayout'])})`); }
  }
  return bad;
}

// ---------------------------------------------------------------------------
section('Mode data');
{
  check('five modes, Sefer is the default', MODE_ORDER.length === 5 && DEFAULT_MODE === 'story' && MODE_ORDER.every((id) => !!GAME_MODES[id]?.name));
  check('mode ids are validated', isGameModeId('endless') && !isGameModeId('speedrun') && !isGameModeId(undefined) && !isGameModeId('toString'));
  check('themes loop after floor 10', themeFloorOf(10) === 10 && themeFloorOf(11) === 1 && themeFloorOf(20) === 10 && themeFloorOf(23) === 3);
  check('story ends at floor 10', nextFloor('story', 9) === 10 && nextFloor('story', 10) === null && isFinalFloor('story', 10));
  check('endless never ends', nextFloor('endless', 10) === 11 && nextFloor('endless', 99) === 100 && !isFinalFloor('endless', 10));
  check('boss rush walks the five boss floors', BOSS_RUSH_FLOORS.join() === '3,5,7,8,10' && nextFloor('bossrush', 3) === 5 && nextFloor('bossrush', 8) === 10 && nextFloor('bossrush', 10) === null);
  check('endless: a boss every third floor past 10', [11, 12, 13, 14, 15, 18].map((f) => isBossFloor('endless', f)).join() === 'false,true,false,false,true,true');
  check('endless: story bosses stay where they were', [3, 5, 7, 8, 10].every((f) => isBossFloor('endless', f)) && !isBossFloor('endless', 4));
  check('endless: modifiers stack with depth', modifierCount('endless', 10) === 2 && modifierCount('endless', 13) === 3 && modifierCount('endless', 16) === 4 && modifierCount('endless', 60) === 5);
  check('boss rush has no floor modifiers', modifierCount('bossrush', 10) === 0);
  check('endless: monsters keep getting tougher', endlessHpMult(10) === 1 && endlessHpMult(11) > 1 && endlessHpMult(20) > endlessHpMult(15));
  check('progress labels', floorLabel('story', 3) === 'Kat 3/10' && floorLabel('endless', 14) === 'Derinlik 14' && floorLabel('bossrush', 7) === 'Boss 3/5');
  const names = new Set<string>();
  let namesOk = true;
  for (let f = 1; f <= 45; f++) {
    const lore = floorLore(f);
    if (!lore.name || !lore.lore || !lore.reveal || !lore.icon) namesOk = false;
    names.add(lore.name);
  }
  check('every floor up to 45 has a name and lore', namesOk);
  check('generated names are distinct', names.size === 45, `${names.size}/45`);
  check('floor 11 is named after floor 1', floorLore(11).name.startsWith(FLOOR_LORE[1].name) && floorLore(11).name !== FLOOR_LORE[1].name, floorLore(11).name);
  check('daily mode fixes the difficulty', GAME_MODES.daily.fixedDifficulty === DAILY_DIFFICULTY);
  check('daily key is a UTC date', /^\d{4}-\d{2}-\d{2}$/.test(dailyKey()) && dailyKey(new Date(Date.UTC(2026, 11, 5, 23, 59))) === '2026-12-05');
  check('seeded rng repeats', (() => { const a = createRng(hashSeed('x')); const b = createRng(hashSeed('x')); return [a(), a(), a()].join() === [b(), b(), b()].join(); })());
}

// ---------------------------------------------------------------------------
section('Choosing a mode');
{
  const room = new GameRoom(io, 'PICK', () => {});
  room.addPlayer(socket('a'), 'Ali');
  room.addPlayer(socket('b'), 'Veli');
  check('a room starts in Sefer', room.getMode() === 'story');
  check('a guest cannot change the mode', !room.handleSetMode('b', 'endless') && room.getMode() === 'story');
  broadcasts.length = 0;
  check('the host can', room.handleSetMode('a', 'endless') && room.getMode() === 'endless');
  const sent = eventsOf<{ mode: string; hostId: string }>('room:difficulty').pop();
  check('the change is broadcast with the settings', sent?.mode === 'endless' && sent.hostId === 'a');
  room.handleSetDifficulty('a', 'easy');
  check('Günlük Sefer forces its tier', room.handleSetMode('a', 'daily') && room.getDifficulty() === DAILY_DIFFICULTY);
  check('…and the tier cannot be changed while it is selected', !room.handleSetDifficulty('a', 'easy') && room.getDifficulty() === DAILY_DIFFICULTY);
  check('leaving the daily mode frees the tier again', room.handleSetMode('a', 'story') && room.handleSetDifficulty('a', 'normal'));
  room.startClassSelect('a');
  for (const id of ['a', 'b']) { room.handleClassSelect(id, 'warrior'); room.handleReady(id); }
  check('the mode is locked once the run starts', !room.handleSetMode('a', 'bossrush') && room.getMode() === 'story');
  broadcasts.length = 0;
  tick(room);
  const state = eventsOf<GameState>('game:state').pop();
  check('game state carries the mode and the layout', state?.mode === 'story' && state.dungeon.layout === 'classic', `${state?.mode} ${state?.dungeon.layout}`);
  room.destroy();
}

// ---------------------------------------------------------------------------
section('Sefer (story)');
{
  const room = startRun('story', [['a', 'warrior']], true);
  check('starts on floor 1', floorOf(room) === 1);
  let spawnBad = spawnProblems(room);
  const layouts = new Set<LayoutId>();
  let stuck = 0;
  for (let f = 1; f < 10; f++) {
    finishFloor(room);
    if (room.getPhase() !== 'shopping') { stuck = f; break; }
    leaveShop(room);
    spawnBad += spawnProblems(room);
    layouts.add(room['currentLayout'] as LayoutId);
  }
  check('floors 1-9 each lead to the shop and the next floor', stuck === 0 && floorOf(room) === 10, stuck ? `stuck on floor ${stuck}` : `floor ${floorOf(room)}`);
  check('nothing spawns inside a wall', spawnBad === 0, String(spawnBad));
  check('a run sees several different layouts', layouts.size >= 3, [...layouts].join(', '));
  const boss = [...monstersOf(room).values()].find((m) => isBossMonster(m.state.type));
  check('floor 10 is Karanmir', boss?.state.type === 'boss_demon', boss?.state.type);
  broadcasts.length = 0;
  finishFloor(room);
  const summary = eventsOf<RunSummary>('game:run_summary').pop();
  check('killing him wins the run', room.getPhase() === 'victory' && summary?.outcome === 'victory' && summary.mode === 'story' && summary.floor === 10);
  room.destroy();
}

// ---------------------------------------------------------------------------
section('Sonsuz Derinlik (endless)');
{
  const room = startRun('endless', [['a', 'mage'], ['b', 'healer']]);
  room['currentFloor'] = 10;
  room['generateFloor'](10);
  finishFloor(room);
  check('beating Karanmir does not end the run', room.getPhase() === 'shopping' && floorOf(room) === 11, `${room.getPhase()} floor ${floorOf(room)}`);
  const hp10 = 5.0;
  let ok = true;
  let spawnBad = 0;
  let bossFloors = 0;
  const bossTypes = new Set<string>();
  let modsOk = true;
  let lastHp = hp10;
  let hpGrows = true;
  for (let f = 11; f <= 32; f++) {
    leaveShop(room);
    if (floorOf(room) !== f || (room.getPhase() !== 'playing' && room.getPhase() !== 'boss')) { ok = false; break; }
    spawnBad += spawnProblems(room);
    const hasBossRoom = (room['rooms'] as Array<{ isBossRoom: boolean }>).some((r) => r.isBossRoom);
    if (hasBossRoom !== isBossFloor('endless', f)) ok = false;
    if (hasBossRoom) {
      bossFloors++;
      const boss = [...monstersOf(room).values()].find((m) => isBossMonster(m.state.type));
      if (boss) bossTypes.add(boss.state.type); else ok = false;
    }
    if ((room['currentFloorModifiers'] as unknown[]).length !== modifierCount('endless', f)) modsOk = false;
    const hp = room['floorHpMultiplier'] as number;
    if (!(hp > lastHp)) hpGrows = false;
    lastHp = hp;
    finishFloor(room);
    if (room.getPhase() !== 'shopping') { ok = false; break; }
  }
  check('floors 11-32 generate, clear and advance', ok, `stopped at floor ${floorOf(room)} in ${room.getPhase()}`);
  check('nothing spawns inside a wall', spawnBad === 0, String(spawnBad));
  check('bosses turn up every third floor', bossFloors === 7, String(bossFloors));
  check('deep bosses are drawn from the whole roster', bossTypes.size >= 3, [...bossTypes].join(', '));
  check('modifier count follows the table', modsOk);
  check('monster health rises every floor', hpGrows, `×${lastHp.toFixed(1)} on floor 32`);
  // The only way out is down.
  leaveShop(room);
  for (const p of (room['players'] as Map<string, Player>).values()) { p.state.alive = false; p.state.hp = 0; p.totalDeaths = 99; p['respawnTimer'] = 9999; }
  broadcasts.length = 0;
  tick(room, 2);
  const summary = eventsOf<RunSummary>('game:run_summary').pop();
  check('the run ends in defeat with the depth as its score', room.getPhase() === 'defeat' && summary?.mode === 'endless' && summary.floor === 33, `${room.getPhase()} ${summary?.floor}`);
  room.destroy();
}

// ---------------------------------------------------------------------------
section('Boss Koşusu (boss rush)');
{
  broadcasts.length = 0;
  const room = startRun('bossrush', [['a', 'warrior'], ['b', 'archer']]);
  const players = room['players'] as Map<string, { state: { level: number; gold: number; talents: string[]; pendingTalentChoice: boolean } }>;
  const a = players.get('a')!;
  check('starts at the first boss floor in a gauntlet', floorOf(room) === 3 && room['currentLayout'] === 'gauntlet');
  check('players start at the stage level with gold', a.state.level === BOSS_RUSH_LEVEL_BY_FLOOR[3] && a.state.gold === BOSS_RUSH_START_GOLD, `lvl ${a.state.level} gold ${a.state.gold}`);
  const firstOffers = eventsOf<{ playerId: string; talents: TalentDef[] }>('game:talent_choice');
  check('each player is offered a talent straight away', ['a', 'b'].every((id) => firstOffers.some((o) => o.playerId === id && o.talents.length > 0)));
  // Take every pick that is owed.
  let picks = 0;
  for (let i = 0; i < 12; i++) {
    const offer = eventsOf<{ playerId: string; talents: TalentDef[] }>('game:talent_choice').filter((o) => o.playerId === 'a').pop();
    if (!offer || a.state.talents.includes(offer.talents[0].id)) break;
    room.handleSelectTalent('a', offer.talents[0].id);
    picks++;
  }
  check('all talent tiers up to the start level can be taken', picks === BOSS_RUSH_LEVEL_BY_FLOOR[3] - 1 && !a.state.pendingTalentChoice, `${picks} picks`);
  const rooms = room['rooms'] as Array<{ category: string }>;
  check('the arena is entry, shrine, boss', rooms.length === 3 && rooms.map((r) => r.category).sort().join() === 'boss,shrine,start');
  check('no floor modifiers', (room['currentFloorModifiers'] as unknown[]).length === 0);

  const order: string[] = [];
  let spawnBad = spawnProblems(room);
  let flowOk = true;
  for (let stage = 0; stage < BOSS_RUSH_FLOORS.length; stage++) {
    const f = BOSS_RUSH_FLOORS[stage];
    if (floorOf(room) !== f) { flowOk = false; break; }
    const boss = [...monstersOf(room).values()].find((m) => isBossMonster(m.state.type));
    order.push(boss?.state.type ?? 'none');
    if (a.state.level < BOSS_RUSH_LEVEL_BY_FLOOR[f]) flowOk = false;
    broadcasts.length = 0;
    finishFloor(room);
    if (stage < BOSS_RUSH_FLOORS.length - 1) {
      if (room.getPhase() !== 'shopping') { flowOk = false; break; }
      leaveShop(room);
      spawnBad += spawnProblems(room);
    }
  }
  check('five bosses, each from its stop\'s pool, Karanmir last',
    order.length === 5 && order.every((t, i) => BOSS_RUSH_POOL[BOSS_RUSH_FLOORS[i]].some((b) => b === t)) && order[4] === 'boss_demon', order.join());
  check('a shop between every two bosses, levels granted on the way', flowOk);
  check('nothing spawns inside a wall', spawnBad === 0, String(spawnBad));
  const summary = eventsOf<RunSummary>('game:run_summary').pop();
  check('the fifth boss wins the run', room.getPhase() === 'victory' && summary?.mode === 'bossrush' && summary.outcome === 'victory');
  room.destroy();
}

// ---------------------------------------------------------------------------
section('Günlük Sefer (daily)');
{
  const snapshot = (room: GameRoom): string =>
    (room['tiles'] as TileType[][]).map((r) => r.join(',')).join('\n') + '|' +
    (room['rooms'] as Array<{ category: string; x: number; y: number }>).map((r) => `${r.category}@${r.x},${r.y}`).join(';');
  const mods = (room: GameRoom): string => (room['currentFloorModifiers'] as Array<{ id: string }>).map((m) => m.id).join(',');
  const one = startRun('daily', [['a', 'warrior']], true);
  const two = startRun('daily', [['x', 'mage']], true);
  check('difficulty is Zor', one.getDifficulty() === DAILY_DIFFICULTY);
  check('two rooms get the same first floor', snapshot(one) === snapshot(two));
  let same = true;
  let modsSame = true;
  let sawMods = false;
  for (let f = 1; f < 6; f++) {
    finishFloor(one); leaveShop(one);
    finishFloor(two); leaveShop(two);
    if (floorOf(one) !== f + 1 || snapshot(one) !== snapshot(two)) same = false;
    if (mods(one) !== mods(two)) modsSame = false;
    if (mods(one) !== '') sawMods = true;
  }
  check('…and the same floors 2-6', same, `floor ${floorOf(one)} / ${floorOf(two)}`);
  check('…and the same floor modifiers', modsSame && sawMods, mods(one));
  const story = startRun('story', [['s', 'warrior']], true);
  check('an ordinary run does not share the daily dungeon', snapshot(story) !== snapshot(startRun('daily', [['d', 'warrior']], true)));
  broadcasts.length = 0;
  for (const p of (one['players'] as Map<string, Player>).values()) {
    p.state.alive = false; p.state.hp = 0; p.totalDeaths = 99; p['respawnTimer'] = 9999;
  }
  tick(one, 3);
  const summary = eventsOf<RunSummary>('game:run_summary').pop();
  check('the summary names the day it was seeded with', summary !== undefined && (summary.mode === 'daily' && summary.dailySeed === dailyKey()), JSON.stringify(summary?.dailySeed));
  one.destroy(); two.destroy(); story.destroy();
}

console.log(failures === 0 ? '\nAll mode checks passed.\n' : `\n${failures} mode check(s) failed.\n`);
process.exit(failures === 0 ? 0 : 1);
