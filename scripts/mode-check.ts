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
import type { RelicEffects } from '../server/RelicEffects';
import {
  GAME_MODES, firstFloor, MODE_ORDER, DEFAULT_MODE, isGameModeId, themeFloorOf, nextFloor, previousFloor, isBossFloor, isFinalFloor,
  floorLabel, modifierCount, endlessHpMult, floorLore, FLOOR_LORE, BOSS_RUSH_FLOORS, BOSS_RUSH_LEVEL_BY_FLOOR,
  BOSS_RUSH_START_GOLD, DAILY_DIFFICULTY, isBossMonster, dailyKey, createRng, hashSeed,
  type GameModeId, type GameState, type TileType, type RunSummary, type PlayerClass, type LayoutId,
  BOSS_RUSH_POOL,
  HORDE_WAVES, HORDE_FIRST_BREAK_TICKS, HORDE_TELEGRAPH_TICKS, HORDE_SPAWN_MIN_DIST, HORDE_BOSS_EVERY, HORDE_ELITE_EVERY,
  HORDE_WAVE_TICKS, hordeBossFor, hordeWaveCount, TIMERUSH_FLOORS, TIMERUSH_START_SEC, TIMERUSH_ROOM_BONUS_SEC,
  TIMERUSH_FINAL_BOSS, TICK_RATE, heatOf, curseShards, factsFor, dailyChallenges, DAILY_POOL, WEEKLY_POOL,
  challengeGain, type ChallengeInstance, type HordeState, type RunEventPayload, type TimeRushState,
  LAST_STAND_TICKS,
} from '../shared/types';

import { MODE_ART } from '../src/components/landing/landing-data';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { check, section, finish } from './lib/check';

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
      // [stairs-gather] The party walks down together: a scattered party would get the countdown.
      for (const q of (room['players'] as Map<string, { state: { position: { x: number; y: number } } }>).values()) {
        q.state.position.x = x + 0.5;
        q.state.position.y = y + 0.5;
      }
      // A weapon or a floor piece underfoot takes the first press (as for a
      // player); press again until the stairs answer.
      for (let press = 0; press < 4 && floorOf(room) === startFloor && room.getPhase() !== 'shopping'; press++) {
        room.handleInteract(actor);
        tick(room, 2);
      }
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
  check('twelve modes (nine runs + Antrenman, Düello 1v1/2v2), Sefer is the default', MODE_ORDER.length === 12 && DEFAULT_MODE === 'story' && MODE_ORDER.every((id) => !!GAME_MODES[id]?.name && !!GAME_MODES[id].rules));
  check('Derin Zindan: floors 16-20, boss on 17/18/20, final on 20, themes loop to 6-10',
    firstFloor('abyss') === 16 && nextFloor('abyss', 19) === 20 && nextFloor('abyss', 20) === null
    && isBossFloor('abyss', 17) && isBossFloor('abyss', 18) && isBossFloor('abyss', 20) && !isBossFloor('abyss', 16)
    && themeFloorOf(16) === 6 && themeFloorOf(20) === 10 && floorLabel('abyss', 16) === 'Derin Kat 1/5');
  check('mode ids are unique and listed once', new Set(MODE_ORDER).size === MODE_ORDER.length && Object.keys(GAME_MODES).length === MODE_ORDER.length);
  check('Kuşatma is a single arena: no next floor, no boss floor, no modifiers',
    nextFloor('horde', 1) === null && !isBossFloor('horde', 1) && modifierCount('horde', 1) === 0 && floorLabel('horde', 1) === 'Kuşatma');
  check('Hız Koşusu is five floors, the boss on the last',
    nextFloor('timerush', 1) === 2 && nextFloor('timerush', TIMERUSH_FLOORS) === null && isBossFloor('timerush', TIMERUSH_FLOORS)
    && !isBossFloor('timerush', 3) && modifierCount('timerush', 4) === 0 && floorLabel('timerush', 2) === `Kat 2/${TIMERUSH_FLOORS}`);
  check('Lanetli Sefer walks the ten story floors', nextFloor('cursed', 10) === null && isBossFloor('cursed', 3) && modifierCount('cursed', 7) === 2);
  check('horde bosses every fifth wave, Karanmir last', hordeBossFor(HORDE_BOSS_EVERY) !== null && hordeBossFor(HORDE_BOSS_EVERY + 1) === null
    && hordeBossFor(HORDE_WAVES) === 'boss_demon');
  check('horde waves grow with depth and party', hordeWaveCount(10, 1) > hordeWaveCount(1, 1) && hordeWaveCount(5, 4) > hordeWaveCount(5, 1));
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
  for (let i = 0; i <= LAST_STAND_TICKS + 2 && room.getPhase() !== 'defeat'; i++) tick(room); // Son Direniş penceresi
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
  // Level-ups are build offers now (shared/relics.ts): the first one owed is the
  // branch choice, every one after carries the branch's next talent.
  const relicFx = room['relics'] as RelicEffects;
  const playerA = (room['players'] as Map<string, Player>).get('a')!;
  const playerB = (room['players'] as Map<string, Player>).get('b')!;
  const talentCard = (p: Player): string | undefined => relicFx.activeOffer(p)?.cards.find((c) => c.startsWith('t:'));
  check('each player is offered a talent straight away', [playerA, playerB].every((p) => talentCard(p) !== undefined));
  // Take every pick that is owed, always the talent.
  let picks = 0;
  for (let i = 0; i < 12; i++) {
    const card = talentCard(playerA);
    if (!card) break;
    room.handleSelectTalent('a', card.slice(2));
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

// ---------------------------------------------------------------------------
section('Kuşatma (horde)');
{
  broadcasts.length = 0;
  const room = startRun('horde', [['a', 'warrior'], ['b', 'mage']]);
  const rooms = room['rooms'] as Array<{ isStartRoom: boolean; width: number; height: number }>;
  const tiles = room['tiles'] as TileType[][];
  check('one big arena, no stairs', rooms.length === 1 && rooms[0].isStartRoom && rooms[0].width * rooms[0].height >= 900
    && !tiles.some((r) => r.includes('stairs')), `${rooms.length} rooms ${rooms[0]?.width}×${rooms[0]?.height}`);
  check('reported as the Arena layout', room['currentLayout'] === 'gauntlet');
  check('the arena starts empty', monstersOf(room).size === 0);
  const hordeOf = (): HordeState => eventsOf<GameState>('game:state').pop()!.horde!;
  tick(room, 1);
  check('state carries the horde in a break before wave 1', hordeOf()?.phase === 'break' && hordeOf().wave === 0);
  tick(room, HORDE_FIRST_BREAK_TICKS + 1);
  const ev = eventsOf<RunEventPayload>('game:run_event');
  check('wave 1 is announced', ev.some((e) => e.kind === 'horde_wave' && e.value === 1));
  const h1 = hordeOf();
  check('spawns are telegraphed before anything appears', h1.phase === 'wave' && h1.telegraphs.length > 0 && monstersOf(room).size === 0,
    `${h1.telegraphs.length} marks, ${monstersOf(room).size} monsters`);
  const players = room['players'] as Map<string, Player>;
  let minDist = Infinity;
  for (const t of h1.telegraphs) for (const p of players.values()) minDist = Math.min(minDist, Math.hypot(t.x - p.state.position.x, t.y - p.state.position.y));
  check('…away from the players', minDist >= HORDE_SPAWN_MIN_DIST - 0.01, minDist.toFixed(1));
  tick(room, HORDE_TELEGRAPH_TICKS + 1);
  check('…and become monsters', monstersOf(room).size > 0 && spawnProblems(room) === 0);

  // Play the waves: kill whatever is out, keep the party alive.
  const kill = (): number => {
    let n = 0;
    for (const m of monstersOf(room).values()) {
      if (!m.state.alive) continue;
      m.state.alive = false; m.state.hp = 0;
      room['handleMonsterKilled'](m, 'a');
      n++;
    }
    return n;
  };
  const a = players.get('a')!;
  const levelBefore = a.state.level;
  let sawElite = false; let sawBoss = false; let sawGems = false; let stackOk = true;
  let lastWave = 0; let guard = 0;
  while (room.getPhase() === 'playing' && guard++ < 40_000) {
    sustain(room);
    tick(room, 1);
    for (const m of monstersOf(room).values()) {
      if (m.state.alive && m.state.isElite) sawElite = true;
      if (m.state.alive && isBossMonster(m.state.type)) sawBoss = true;
    }
    const h = hordeOf();
    if (!h) break;
    if (h.gems.length > 0) sawGems = true;
    if (h.wave !== lastWave) {
      if (h.wave !== lastWave + 1) stackOk = false;
      lastWave = h.wave;
    }
    // Walk to the gems so they are picked up, then clear the field.
    if (h.gems.length > 0) { a.state.position.x = h.gems[0].x; a.state.position.y = h.gems[0].y; }
    if (h.telegraphs.length === 0) kill();
  }
  check('waves advance one by one to the last', stackOk && lastWave === HORDE_WAVES, `wave ${lastWave}`);
  check(`elites every ${HORDE_ELITE_EVERY} waves, a boss every ${HORDE_BOSS_EVERY}`, sawElite && sawBoss);
  check('kills drop XP gems that level the party', sawGems && a.state.level > levelBefore + 4, `lvl ${levelBefore} → ${a.state.level}`);
  const summary = eventsOf<RunSummary>('game:run_summary').pop();
  const mr = summary?.modeResult;
  check('clearing the last wave breaks the siege', room.getPhase() === 'victory' && summary?.outcome === 'victory'
    && mr?.kind === 'horde' && mr.wavesCleared === HORDE_WAVES && mr.won && summary.party.hordeWaves === HORDE_WAVES,
    `${room.getPhase()} ${JSON.stringify(mr)}`);
  room.destroy();
}
{
  // Not keeping up: the next wave lands on top, and a wipe ends it with the score.
  broadcasts.length = 0;
  const room = startRun('horde', [['a', 'archer']], true);
  tick(room, HORDE_FIRST_BREAK_TICKS + 2);
  const hordeOf = (): HordeState => eventsOf<GameState>('game:state').pop()!.horde!;
  for (let i = 0; i < HORDE_WAVE_TICKS + 5; i++) { sustain(room); tick(room, 1); }
  check('an unfinished wave gets the next one on top', hordeOf().wave === 2 && hordeOf().remaining > hordeWaveCount(2, 1), `wave ${hordeOf().wave} remaining ${hordeOf().remaining}`);
  for (const p of (room['players'] as Map<string, Player>).values()) { p.state.alive = false; p.state.hp = 0; p.totalDeaths = 99; p['respawnTimer'] = 9999; }
  for (let i = 0; i <= LAST_STAND_TICKS + 2 && room.getPhase() !== 'defeat'; i++) tick(room); // Son Direniş penceresi
  const summary = eventsOf<RunSummary>('game:run_summary').pop();
  check('a wipe ends the siege with the waves held as the score', room.getPhase() === 'defeat' && summary?.modeResult?.kind === 'horde'
    && summary.modeResult.wavesCleared === 0 && summary.modeResult.timeSec > 30, JSON.stringify(summary?.modeResult));
  room.destroy();
}

// ---------------------------------------------------------------------------
section('Hız Koşusu (time rush)');
{
  broadcasts.length = 0;
  const room = startRun('timerush', [['a', 'rogue']], true);
  const rushOf = (): TimeRushState => eventsOf<GameState>('game:state').pop()!.rush!;
  tick(room, 1);
  check('the clock starts full and runs', rushOf().remaining === TIMERUSH_START_SEC * TICK_RATE - 1 && rushOf().elapsed === 1);
  // A room cleared quickly, with nobody hit, earns every bonus.
  const rooms = room["rooms"] as Array<{ id: number; cleared: boolean; isStartRoom: boolean; isBossRoom: boolean; locked: boolean; monsterIds: string[]; category: string; wavesRemaining: number }>;
  const target = rooms.find((r) => !r.isStartRoom && !r.isBossRoom && r.category === 'normal' && r.monsterIds.length > 0)!;
  target.locked = true;
  tick(room, 1);
  const before = rushOf().remaining;
  target.wavesRemaining = 0;
  for (const id of target.monsterIds) { const m = monstersOf(room).get(id); if (m) { m.state.alive = false; } }
  tick(room, 1);
  const bonus = eventsOf<RunEventPayload>('game:run_event').filter((e) => e.kind === 'rush_bonus').pop();
  check('a fast, clean room clear adds time', target.cleared && (bonus?.value ?? 0) > TIMERUSH_ROOM_BONUS_SEC
    && rushOf().remaining > before, `${bonus?.value} s, ${bonus?.text}`);
  // Walk the five floors.
  let stuck = 0;
  for (let f = 1; f < TIMERUSH_FLOORS; f++) {
    finishFloor(room);
    if (room.getPhase() !== 'shopping') { stuck = f; break; }
    const pausedAt = rushOf().elapsed;
    leaveShop(room);
    if (rushOf().elapsed !== pausedAt) stuck = 100 + f;
  }
  check('floors 1-4 lead on through the shop; the clock waits in the shop', stuck === 0 && floorOf(room) === TIMERUSH_FLOORS, `stuck ${stuck}`);
  const boss = [...monstersOf(room).values()].find((m) => isBossMonster(m.state.type));
  check('the last floor holds Selvira, not Karanmir', boss?.state.type === TIMERUSH_FINAL_BOSS, boss?.state.type);
  broadcasts.length = 0;
  finishFloor(room);
  const summary = eventsOf<RunSummary>('game:run_summary').pop();
  const mr = summary?.modeResult;
  check('beating it wins with five splits', room.getPhase() === 'victory' && mr?.kind === 'timerush' && mr.splitsMs.length === TIMERUSH_FLOORS
    && mr.splitsMs.every((s, i) => i === 0 || s >= mr.splitsMs[i - 1]) && !mr.timedOut && mr.timeMs > 0, JSON.stringify(mr));
  room.destroy();
}
{
  broadcasts.length = 0;
  const room = startRun('timerush', [['a', 'warrior'], ['b', 'healer']]);
  room['modes']['rush']!.remaining = 5;
  sustain(room);
  tick(room, 6);
  const summary = eventsOf<RunSummary>('game:run_summary').pop();
  check('running out of time ends the run', room.getPhase() === 'defeat' && summary?.modeResult?.kind === 'timerush' && summary.modeResult.timedOut
    && eventsOf<RunEventPayload>('game:run_event').some((e) => e.kind === 'rush_timeout'));
  tick(room, 3);
  check('…exactly once', eventsOf<RunSummary>('game:run_summary').length === 1 && eventsOf('game:defeat').length === 1);
  room.destroy();
}

// ---------------------------------------------------------------------------
section('Lanetli Sefer (cursed)');
{
  const room = new GameRoom(io, 'CURSE', () => {});
  room.addPlayer(socket('a'), 'Ali');
  room.addPlayer(socket('b'), 'Veli');
  room.handleSetMode('a', 'cursed');
  check('a guest cannot pick the curses', !room.handleSetCurses('b', { thick_hide: 2 }));
  room.handleSetCurses('a', { thick_hide: 9, sharp_fangs: 2, endless_waves: 1, bogus: 3, dry_flasks: -1 });
  const loadout = room.getCurses();
  check('the loadout is clamped and cleaned', loadout.thick_hide === 3 && loadout.sharp_fangs === 2 && loadout.endless_waves === 1
    && !('bogus' in loadout) && loadout.dry_flasks === undefined, JSON.stringify(loadout));
  check('heat adds up rank × heat', heatOf(loadout) === 3 + 2 + 2);
  room.startClassSelect('a');
  for (const id of ['a', 'b']) { room.handleClassSelect(id, 'warrior'); room.handleReady(id); }
  check('curses are locked once the run starts', !room.handleSetCurses('a', {}));
  const rooms = room['rooms'] as Array<{ category: string; isBossRoom: boolean; wavesRemaining: number }>;
  check('Bitmeyen Dalga adds a wave to every combat room', rooms.filter((r) => r.category === 'normal' && !r.isBossRoom).every((r) => r.wavesRemaining >= 1));
  const sample = [...monstersOf(room).values()][0];
  const hpBefore = sample.state.maxHp; const atkBefore = sample.scaledAttack;
  broadcasts.length = 0;
  tick(room, 1);
  check('Kalın Deri and Keskin Diş land on the monsters once', sample.state.maxHp === Math.round(hpBefore * 1.6) && sample.scaledAttack === Math.round(atkBefore * 1.3), `${hpBefore}→${sample.state.maxHp}`);
  tick(room, 1);
  check('…and not twice', sample.state.maxHp === Math.round(hpBefore * 1.6));
  const st = eventsOf<GameState>('game:state').pop();
  check('the state carries the loadout', st?.curses?.thick_hide === 3);
  for (const p of (room['players'] as Map<string, Player>).values()) { p.state.alive = false; p.state.hp = 0; p['respawnTimer'] = 9999; }
  for (let i = 0; i <= LAST_STAND_TICKS + 2 && room.getPhase() !== 'defeat'; i++) tick(room); // Son Direniş penceresi
  const summary = eventsOf<RunSummary>('game:run_summary').pop()!;
  check('the summary carries the heat', summary.modeResult?.kind === 'cursed' && summary.modeResult.heat === 7 && summary.party.heat === 7);
  const facts = factsFor(summary, 'a')!;
  const hot = DAILY_POOL.find((d) => d.id === 'd_cursed')!;
  const inst: ChallengeInstance = { id: hot.id, def: hot, scope: 'daily', title: hot.title, description: hot.description, target: hot.target, reward: hot.reward };
  check('heat gates the cursed objectives', challengeGain(inst, { ...facts, floorsCleared: 5 }) === 5 && challengeGain(inst, { ...facts, floorsCleared: 5, heat: 1 }) === 0);
  check('more heat, more shards', curseShards(7, 10, true) > curseShards(3, 10, true) && curseShards(0, 10, true) === 0);
  check('the weekly heat objective exists', WEEKLY_POOL.some((d) => d.when?.minHeat && d.when.modes?.includes('cursed')));
  void dailyChallenges;
  room.destroy();
}
{
  // An uncursed mode ignores a loadout left over in the room.
  const room = new GameRoom(io, 'NOCURSE', () => {});
  room.addPlayer(socket('a'), 'Ali');
  room.isSolo = true;
  room.skipToClassSelect();
  room.handleSetCurses('a', { thick_hide: 3 });
  room.handleSetMode('a', 'story');
  room.handleClassSelect('a', 'warrior'); room.handleReady('a');
  const m = [...monstersOf(room).values()][0];
  const hp = m.state.maxHp;
  tick(room, 2);
  check('curses only apply in Lanetli Sefer', m.state.maxHp === hp);
  room.destroy();
}

// ---------------------------------------------------------------------------
section('Seeded events (daily)');
{
  const evs = (room: GameRoom): string => {
    const ev = room['events'];
    return `${ev.debugFloorEvent()}|${ev.debugProps().map((p: { kind: string; x: number; y: number }) => `${p.kind}@${p.x},${p.y}`).join(';')}`;
  };
  const one = startRun('daily', [['a', 'warrior']], true);
  const two = startRun('daily', [['x', 'mage']], true);
  let same = true; let any = false;
  for (let f = 1; f < 8; f++) {
    if (evs(one) !== evs(two)) same = false;
    if (evs(one) !== 'null|') any = true;
    finishFloor(one); leaveShop(one);
    finishFloor(two); leaveShop(two);
  }
  check('two daily rooms roll the same floor events and props', same && any);
  one.destroy(); two.destroy();
}

section('Landing kartları');
{
  const missing = Object.values(MODE_ART).flat().filter((src) => !existsSync(join(__dirname, '../public', src)));
  check('her modun kart görseli diskte', missing.length === 0, missing.join(', '));
}

section('Tüccarın baktığı kat');
check('dükkân temizlenen katın sözünü söyler: önceki kat', previousFloor('story', 5) === 4 && previousFloor('story', 1) === 1
  && previousFloor('abyss', 16) === 16 && previousFloor('bossrush', nextFloor('bossrush', firstFloor('bossrush')) ?? 0) === firstFloor('bossrush'));

finish('modes');
