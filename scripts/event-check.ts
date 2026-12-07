/**
 * In-run event checks — sunucusuz: `npm run check:events`
 *
 * Drives the real GameRoom (recording stand-in for Socket.IO) through each
 * sefer olayı: kat olayı çarpanları, Gezgin Tüccar'ın çarkı, Lanetli Sandık'ın
 * pususu ve ödülü, Sınav Taşı'nın iki türü, Diriliş Totemi (solo ve co-op),
 * kaçan Hazine Cücesi. Also the pure tables in shared/run-events.ts.
 */
import type { Server, Socket } from 'socket.io';
import { GameRoom } from '../server/GameRoom';
import type { Monster } from '../server/entities/Monster';
import type { Player } from '../server/entities/Player';
import {
  FLOOR_EVENTS, FLOOR_EVENT_ORDER, MERCHANT_OUTCOMES, rollMerchantOutcome, merchantCost, eventsAllowed,
  GOBLIN_LIFETIME_TICKS, TRIAL_TICKS, ambushCount, trialCount, formatRushTime, formatRushDelta,
  type GameModeId, type GameState, type PlayerClass, type RunEventPayload, type RunSummary, type MerchantOutcome,
  type DungeonRoom, type LootState, type RunPropState, type FloorEventId,
  LAST_STAND_TICKS,
} from '../shared/types';

import { check, section, finish } from './lib/check';

const broadcasts: Array<{ event: string; data: unknown }> = [];
const io: Server = Object.assign(Object.create(null), {
  to: () => ({ emit: (event: string, data: unknown) => { broadcasts.push({ event, data }); } }),
});
const socket = (id: string): Socket => Object.assign(Object.create(null), { id, emit: () => {}, join: () => {} });
const eventsOf = <T>(event: string): T[] => broadcasts.filter((b) => b.event === event).map((b) => b.data as T);
const runEvents = (kind?: string): RunEventPayload[] => eventsOf<RunEventPayload>('game:run_event').filter((e) => !kind || e.kind === kind);

function startRun(mode: GameModeId, players: Array<[string, PlayerClass]>, solo = false): GameRoom {
  const room = new GameRoom(io, 'EVT', () => {});
  room.isSolo = solo;
  for (const [id] of players) room.addPlayer(socket(id), `P-${id}`);
  if (solo) room.skipToClassSelect(); else room.startClassSelect(players[0][0]);
  room.handleSetMode(players[0][0], mode);
  for (const [id, cls] of players) { room.handleClassSelect(id, cls); room.handleReady(id); }
  return room;
}
const tick = (room: GameRoom, n = 1): void => { for (let i = 0; i < n; i++) room['gameTick'](); };
const players = (room: GameRoom): Map<string, Player> => room['players'] as Map<string, Player>;
const monsters = (room: GameRoom): Map<string, Monster> => room['monsters'] as Map<string, Monster>;
const loot = (room: GameRoom): Map<string, LootState> => room['loot'] as Map<string, LootState>;
const startRoom = (room: GameRoom): DungeonRoom => (room['rooms'] as DungeonRoom[]).find((r) => r.isStartRoom)!;
const props = (room: GameRoom): ReadonlyArray<RunPropState> => room['events'].debugProps();
const sustain = (room: GameRoom): void => { for (const p of players(room).values()) { p.state.alive = true; p.state.hp = p.state.maxHp; } };

/** Clear the floor's own monsters so only what the event spawns remains. */
function quiet(room: GameRoom): void {
  for (const m of monsters(room).values()) m.state.alive = false;
  monsters(room).clear();
}
/** Put an event right next to player `id` in the start room and press R. */
function placeAndUse(room: GameRoom, kind: RunPropState['kind'], id = 'a'): RunPropState {
  const p = players(room).get(id)!;
  const s = startRoom(room);
  p.state.position.x = s.centerX + 0.5;
  p.state.position.y = s.centerY + 0.5;
  room['events'].debugAddProp(kind, { x: s.centerX + 1.5, y: s.centerY + 0.5 });
  const prop = props(room)[props(room).length - 1];
  room.handleInteract(id);
  tick(room, 1);
  return prop;
}
const killAll = (room: GameRoom, by = 'a'): void => {
  for (const m of monsters(room).values()) {
    if (!m.state.alive) continue;
    m.state.alive = false; m.state.hp = 0;
    room['handleMonsterKilled'](m, by);
  }
};

// ---------------------------------------------------------------------------
section('Tables');
{
  check('every floor event in the draw order, each with a name and a line', FLOOR_EVENT_ORDER.length === Object.keys(FLOOR_EVENTS).length && FLOOR_EVENT_ORDER.length >= 5 && FLOOR_EVENT_ORDER.every((id) => FLOOR_EVENTS[id].name && FLOOR_EVENTS[id].description));
  check('Fısıltı Gecesi: frailer but harder-hitting monsters, more XP', FLOOR_EVENTS.whisper_night.monsterHp < 1 && FLOOR_EVENTS.whisper_night.monsterDamage > 1 && FLOOR_EVENTS.whisper_night.xp > 1);
  check('Kan Ayı: harder hits, double gold', FLOOR_EVENTS.blood_moon.monsterDamage > 1 && FLOOR_EVENTS.blood_moon.gold === 2);
  const seen = new Set<MerchantOutcome>();
  for (let i = 0; i < 1000; i++) seen.add(rollMerchantOutcome(i / 1000));
  check('every wheel outcome can come up', seen.size === Object.keys(MERCHANT_OUTCOMES).length, [...seen].join(','));
  check('the wheel is clamped at both ends', rollMerchantOutcome(-1) === rollMerchantOutcome(0) && !!rollMerchantOutcome(1.5));
  check('the wheel costs more each spin and deeper down', merchantCost(1, 1) > merchantCost(1, 0) && merchantCost(8, 0) > merchantCost(2, 0));
  check('no field events in Boss Koşusu or Kuşatma rooms', !eventsAllowed('bossrush') && !eventsAllowed('horde') && eventsAllowed('timerush') && eventsAllowed('cursed'));
  check('ambushes and trials grow with the party', ambushCount(4) > ambushCount(1) && trialCount(4) > trialCount(1));
  check('clock labels', formatRushTime(67_400) === '1:07.4' && formatRushTime(5_000, false) === '0:05' && formatRushDelta(-1200) === '-1.2' && formatRushDelta(3000) === '+3.0');
}

// ---------------------------------------------------------------------------
section('Rolling');
{
  // Across many floors of a story run some of everything turns up, never more than two props.
  const counts: Record<string, number> = {};
  let tooMany = 0; let onFloor1 = 0;
  const room = startRun('story', [['a', 'warrior']], true);
  for (let i = 0; i < 160; i++) {
    const floor = 1 + (i % 10);
    room['currentFloor'] = floor;
    room['generateFloor'](floor);
    const ps = props(room);
    if (ps.length > 2) tooMany++;
    for (const p of ps) { counts[p.kind] = (counts[p.kind] ?? 0) + 1; if (floor === 1 && p.kind !== 'merchant') onFloor1++; }
    const fe = room['events'].debugFloorEvent() as FloorEventId | null;
    if (fe) counts[fe] = (counts[fe] ?? 0) + 1;
    if (floor === 1 && fe) onFloor1++;
    // Every prop stands on open floor.
    const tiles = room['tiles'] as string[][];
    for (const p of ps) if (tiles[Math.floor(p.y)][Math.floor(p.x)] !== 'floor') tooMany += 100;
  }
  check('merchants, cursed chests, trials and totems all appear', ['merchant', 'cursed_chest', 'trial', 'totem'].every((k) => (counts[k] ?? 0) > 3), JSON.stringify(counts));
  check('floor events appear', FLOOR_EVENT_ORDER.filter((id) => (counts[id] ?? 0) > 0).length >= 3, JSON.stringify(counts));
  check('at most two props a floor, all on open floor', tooMany === 0, String(tooMany));
  check('floor 1 stays gentle (no event, merchant only)', onFloor1 === 0);
  room.destroy();
  const rush = startRun('bossrush', [['a', 'warrior']], true);
  check('Boss Koşusu rolls nothing', props(rush).length === 0 && rush['events'].debugFloorEvent() === null);
  rush.destroy();
  const horde = startRun('horde', [['a', 'warrior']], true);
  check('Kuşatma keeps a merchant at the arena edge', props(horde).length === 1 && props(horde)[0].kind === 'merchant');
  horde.destroy();
}

// ---------------------------------------------------------------------------
section('Kat olayı');
{
  broadcasts.length = 0;
  const room = startRun('story', [['a', 'warrior']], true);
  quiet(room);
  room['events']['floorEvent'] = 'blood_moon';
  room['events']['announceTick'] = room['tick'] + 2;
  room['events']['tagged'] = new WeakSet();
  const s = startRoom(room);
  const m = room['createScaledMonster']('skeleton', { x: s.centerX + 4, y: s.centerY + 0.5 }, s) as Monster;
  const atk = m.scaledAttack;
  tick(room, 3);
  check('the banner goes out a moment into the floor', runEvents('floor_event').some((e) => e.major && e.title === FLOOR_EVENTS.blood_moon.name));
  check('Kan Ayı sharpens the monsters', m.scaledAttack === Math.round(atk * FLOOR_EVENTS.blood_moon.monsterDamage), `${atk} → ${m.scaledAttack}`);
  check('…and doubles the gold', room['runMult']('gold') === 2);
  const st = eventsOf<GameState>('game:state').pop();
  check('the state names the floor event', st?.runEvents?.floorEvent === 'blood_moon');
  room.destroy();
}

// ---------------------------------------------------------------------------
section('Gezgin Tüccar');
{
  broadcasts.length = 0;
  const room = startRun('story', [['a', 'warrior']], true);
  quiet(room);
  const p = players(room).get('a')!;
  p.state.gold = 0;
  const prop = placeAndUse(room, 'merchant');
  check('no gold, no spin', prop.status === 'idle' && runEvents('merchant_spin').some((e) => !e.outcome && e.playerId === 'a'));
  p.state.gold = 100_000;
  const outcomes = new Set<string>();
  let paid = true;
  let guard = 0;
  while (prop.status !== 'done' && guard++ < 20) {
    const cost = prop.cost!;
    const gold = p.state.gold;
    sustain(room);
    room.handleInteract('a');
    tick(room, 1);
    const ev = runEvents('merchant_spin').pop()!;
    outcomes.add(ev.outcome ?? 'none');
    const won = ev.outcome === 'jackpot' ? cost * 3 : 0;
    if (p.state.gold !== gold - cost + won) paid = false;
  }
  check('each spin charges the posted price', paid);
  check('the merchant packs up after his spins', prop.status === 'done' && guard <= 6, `${guard} spins`);
  check('spins land on the wheel table', [...outcomes].every((o) => o in MERCHANT_OUTCOMES), [...outcomes].join(','));
  room.destroy();
}

// ---------------------------------------------------------------------------
section('Lanetli Sandık');
{
  broadcasts.length = 0;
  const room = startRun('story', [['a', 'warrior'], ['b', 'mage']]);
  quiet(room);
  const prop = placeAndUse(room, 'cursed_chest');
  check('opening it springs an ambush', prop.status === 'active' && monsters(room).size >= ambushCount(2) && runEvents('chest_ambush').length === 1,
    `${monsters(room).size} monsters`);
  check('one of them is an elite', [...monsters(room).values()].some((m) => m.state.isElite));
  room.handleInteract('a');
  tick(room, 1);
  check('pressing again does nothing mid-ambush', runEvents('chest_ambush').length === 1);
  const lootBefore = loot(room).size;
  killAll(room);
  // Step the heroes clear of the chest so nothing is picked up (an elite can drop
  // a Mıknatıs orb that pulls loot in) before the payout is counted.
  for (const p of players(room).values()) { p.state.powers = undefined; p.state.position.y += 40; }
  tick(room, 1);
  check('clearing it pays out', prop.status === 'done' && runEvents('chest_reward').length === 1 && loot(room).size > lootBefore + 3,
    `${lootBefore} → ${loot(room).size}`);
  for (const pl of players(room).values()) { pl.state.alive = false; pl.state.hp = 0; pl['respawnTimer'] = 9999; }
  for (let i = 0; i <= LAST_STAND_TICKS + 2 && room.getPhase() !== 'defeat'; i++) tick(room); // Son Direniş penceresi
  const summary = eventsOf<RunSummary>('game:run_summary').pop();
  check('it counts as a completed event', (summary?.party.eventsCompleted ?? 0) === 1);
  room.destroy();
}

// ---------------------------------------------------------------------------
section('Sınav Taşı');
{
  const trial = (variant: 'swift' | 'unscathed', fail: 'none' | 'time' | 'hit'): { status: string; events: string[] } => {
    broadcasts.length = 0;
    const room = startRun('story', [['a', 'warrior']], true);
    quiet(room);
    // Sınav türü olay yönetmeninin kendi üretecinden gelir: o üreteci sabitle.
    const director = room['events'];
    const orig = director['live'];
    director['live'] = () => (variant === 'swift' ? 0.1 : 0.9);
    const prop = placeAndUse(room, 'trial');
    director['live'] = orig;
    const okStart = prop.status === 'active' && prop.trial === variant && monsters(room).size === trialCount(1);
    if (fail === 'time') { for (let i = 0; i < TRIAL_TICKS + 2; i++) { sustain(room); tick(room, 1); } }
    if (fail === 'hit') { players(room).get('a')!.takeDamage(5); tick(room, 1); }
    killAll(room);
    tick(room, 1);
    const out = { status: okStart ? prop.status : 'bad-start', events: runEvents().map((e) => e.kind) };
    room.destroy();
    return out;
  };
  const a = trial('swift', 'none');
  check('Hız Sınavı: kill them in time, earn the reward', a.status === 'done' && a.events.includes('trial_start') && a.events.includes('trial_success'), JSON.stringify(a));
  const b = trial('swift', 'time');
  check('…too slow and it fails', b.events.includes('trial_fail') && !b.events.includes('trial_success'), JSON.stringify(b));
  const c = trial('unscathed', 'hit');
  check('Dokunulmazlık Sınavı: one hit fails it', c.events.includes('trial_fail') && !c.events.includes('trial_success'), JSON.stringify(c));
  const d = trial('unscathed', 'none');
  check('…untouched passes', d.events.includes('trial_success'), JSON.stringify(d));
}

// ---------------------------------------------------------------------------
section('Diriliş Totemi');
{
  broadcasts.length = 0;
  const solo = startRun('story', [['a', 'warrior']], true);
  quiet(solo);
  const p = players(solo).get('a')!;
  const lives = p.getSoloDeathsRemaining();
  const prop = placeAndUse(solo, 'totem');
  check('solo: one more life', p.getSoloDeathsRemaining() === lives + 1 && prop.status === 'done');
  solo.destroy();

  broadcasts.length = 0;
  const room = startRun('story', [['a', 'warrior'], ['b', 'healer']]);
  quiet(room);
  const b = players(room).get('b')!;
  b.state.alive = false; b.state.hp = 0; b['respawnTimer'] = 9999;
  const totem = placeAndUse(room, 'totem');
  check('co-op: waking it raises the fallen', b.state.alive && totem.status === 'active');
  for (const pl of players(room).values()) { pl.state.alive = false; pl.state.hp = 0; pl['respawnTimer'] = 9999; }
  tick(room, 1);
  check('a wipe is caught once by the totem', room.getPhase() === 'playing' && [...players(room).values()].every((pl) => pl.state.alive) && totem.status === 'done');
  for (const pl of players(room).values()) { pl.state.alive = false; pl.state.hp = 0; pl['respawnTimer'] = 9999; }
  tick(room, 1);
  check('…the second wipe opens Son Direniş, not an instant defeat', room.getPhase() !== 'defeat');
  for (let i = 0; i <= LAST_STAND_TICKS + 2 && room.getPhase() !== 'defeat'; i++) tick(room); // Son Direniş penceresi
  check('…the second wipe ends the run', room.getPhase() === 'defeat');
  room.destroy();
}

// ---------------------------------------------------------------------------
section('Hazine Cücesi');
{
  broadcasts.length = 0;
  const room = startRun('story', [['a', 'rogue']], true);
  quiet(room);
  const p = players(room).get('a')!;
  const s = startRoom(room);
  p.state.position.x = s.centerX + 0.5; p.state.position.y = s.centerY + 0.5;
  room['events'].debugForceGoblin();
  tick(room, 1);
  const id = (eventsOf<GameState>('game:state').pop()?.runEvents?.goblinId) ?? null;
  const g = id ? monsters(room).get(id) : undefined;
  check('it appears near the party with a banner', !!g && runEvents('goblin_spawn').some((e) => e.major));
  if (g) {
    check('it does not hold up the room', !s.monsterIds.includes(g.state.id));
    const d0 = Math.hypot(g.state.position.x - p.state.position.x, g.state.position.y - p.state.position.y);
    tick(room, 10);
    const d1 = Math.hypot(g.state.position.x - p.state.position.x, g.state.position.y - p.state.position.y);
    check('it runs away', d1 > d0 + 0.3, `${d0.toFixed(2)} → ${d1.toFixed(2)}`);
    const goldBefore = [...loot(room).values()].filter((l) => l.type === 'gold').length;
    g.state.hp = Math.floor(g.state.maxHp * 0.6);
    tick(room, 1);
    const goldAfter = [...loot(room).values()].filter((l) => l.type === 'gold').length;
    check('hits make it spill gold', goldAfter >= goldBefore + 3, `${goldBefore} → ${goldAfter}`);
    g.state.alive = false; g.state.hp = 0;
    room['handleMonsterKilled'](g, 'a');
    tick(room, 1);
    check('catching it pays the hoard', runEvents('goblin_caught').length === 1 && room['events'].partyFacts().goblinsCaught === 1);
  }
  // One that gets away.
  broadcasts.length = 0;
  room['events'].debugForceGoblin();
  tick(room, 1);
  const id2 = eventsOf<GameState>('game:state').pop()?.runEvents?.goblinId ?? null;
  tick(room, GOBLIN_LIFETIME_TICKS + 2);
  check('left alone it escapes and is gone', !!id2 && !monsters(room).has(id2) && runEvents('goblin_escaped').length === 1 && runEvents('goblin_caught').length === 0);
  room.destroy();
}

// ---------------------------------------------------------------------------
section('Hız Koşusu bonus');
{
  broadcasts.length = 0;
  const room = startRun('timerush', [['a', 'warrior']], true);
  quiet(room);
  const before = room['modes']['rush']!.remaining as number;
  const prop = placeAndUse(room, 'cursed_chest');
  killAll(room);
  tick(room, 1);
  const after = room['modes']['rush']!.remaining as number;
  check('a finished event adds time in the rush', prop.status === 'done' && after > before + 10 * 20 - 10, `${before} → ${after}`);
  room.destroy();
}

void sustain;
finish('events');
