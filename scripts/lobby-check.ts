/**
 * Multiplayer lobby checks against the real GameRoom, with a recording stand-in
 * for Socket.IO. Guards the path a co-op run takes before the first tick:
 * lobby → class select → playing.
 *
 *   npx tsx scripts/lobby-check.ts
 */
import type { Server, Socket } from 'socket.io';
import { GameRoom } from '../server/GameRoom';

import { check, finish } from './lib/check';

/** Every room-wide emit, in order. */
const broadcasts: Array<{ event: string; data: unknown }> = [];
// Object.create(null) is `any`, so the stand-ins need no cast; GameRoom only
// touches io.to(...).emit and socket.{id, emit, join} on these paths.
const io: Server = Object.assign(Object.create(null), {
  to: () => ({ emit: (event: string, data: unknown) => { broadcasts.push({ event, data }); } }),
});

const socket = (id: string): Socket => Object.assign(Object.create(null), { id, emit: () => {}, join: () => {} });
const phaseChanges = () => broadcasts.filter((b) => b.event === 'game:phase_change').map((b) => (b.data as { phase: string }).phase);

console.log('\nMultiplayer lobby');

{
  broadcasts.length = 0;
  const room = new GameRoom(io, 'TEST', () => {});
  room.addPlayer(socket('a'), 'Ali');

  check('a lone player cannot start', !room.startClassSelect('a'));
  check('room stays in lobby', room.getPhase() === 'lobby', room.getPhase());

  room.addPlayer(socket('b'), 'Veli');
  check('a stranger cannot start the room', !room.startClassSelect('zzz'));
  check('the second player can start', room.startClassSelect('b'));
  check('room moved to class select', room.getPhase() === 'class_select', room.getPhase());
  check('the change was broadcast once', phaseChanges().join() === 'class_select', phaseChanges().join());
  check('a second press is a no-op', !room.startClassSelect('a') && phaseChanges().length === 1);

  room.addPlayer(socket('c'), 'Ayşe');
  check('a friend can still join during class select', room.getAllPlayers().c !== undefined);

  // [unique-class] No two players share a class; the clock running out picks a free one.
  room.handleClassSelect('a', 'warrior');
  room.handleClassSelect('b', 'warrior');
  const cls = (id: string) => room.getAllPlayers()[id]?.class;
  check('a class someone holds is refused (a fresh picker gets a free one)', cls('a') === 'warrior' && cls('b') !== 'warrior', `${cls('a')} ${cls('b')}`);
  const bBefore = cls('b');
  room.handleClassSelect('b', 'warrior');
  check('a player who already picked keeps their class', cls('b') === bBefore, `${cls('b')}`);
  room.handleReady('c');
  check('ready without a pick gets a random free class', !!cls('c') && cls('c') !== cls('a') && cls('c') !== cls('b'), `${cls('a')} ${cls('b')} ${cls('c')}`);
  check('the held flag reaches the clients', room.getAllPlayers().a?.classHeld === true);
  room.handleReady('a');
  check('the run waits for everyone to be ready', room.getPhase() === 'class_select', room.getPhase());
  room.handleReady('b');
  check('the run starts once all are ready', room.getPhase() === 'playing', room.getPhase());
  room.destroy();
}

{
  broadcasts.length = 0;
  const room = new GameRoom(io, 'BOTS', () => {});
  room.addPlayer(socket('h'), 'Ev');
  room.addPlayer(socket('g'), 'Misafir');
  room.startClassSelect('h');
  room.handleClassSelect('h', 'healer');
  const auto = room.addBot('h');
  const fixed = room.addBot('h', 'healer');
  const all = room.getAllPlayers();
  check('an auto bot steps around the humans', all[auto]?.class !== 'healer', all[auto]?.class);
  check('a host-chosen bot class already held falls back to a free one', all[fixed]?.class !== 'healer' && all[fixed]?.class !== all[auto]?.class, `${all[fixed]?.class} ${all[auto]?.class}`);
  room.handleClassSelect('g', all[auto]!.class);
  const after = room.getAllPlayers();
  check('a human may take an auto bot\'s class; the bot moves', after.g?.class === all[auto]?.class && after[auto]?.class !== after.g?.class, `${after.g?.class} ${after[auto]?.class}`);
  const classes = Object.values(after).map((p) => p.class);
  check('everyone in the room plays a different class', new Set(classes).size === classes.length, classes.join());
  room.destroy();
}

{
  broadcasts.length = 0;
  const room = new GameRoom(io, 'SOLO', () => {});
  room.isSolo = true;
  room.addPlayer(socket('s'), 'Tek');
  room.addPlayer(socket('t'), 'Fazla');
  check('a solo room ignores the lobby start', !room.startClassSelect('s'));
  room.destroy();
}

{
  // [ready-phase] [unique-name] (24 Ara 2026)
  broadcasts.length = 0;
  const room = new GameRoom(io, 'RDY1', () => {});
  room.addPlayer(socket('a'), 'Ada');
  room.addPlayer(socket('b'), 'Ada');
  room.addPlayer(socket('c'), 'Can');
  const names = [...room['players'].values()].map((p) => p.state.name);
  check('aynı adla giren ikinci oyuncu sıra numarası alır', names[0] === 'Ada' && names[1] === 'Ada 2', names.join(', '));
  room.startClassSelect('a');
  room.handleClassSelect('a', 'warrior'); room.handleReady('a');
  room.handleClassSelect('b', 'mage'); room.handleReady('b');
  check('biri hazır değilken sefer başlamaz', room['phase'] === 'class_select');
  room.removePlayer('c');
  check('hazır olmayan oyuncu çıkınca kalanlar sınıf seçiminde kilitli kalmaz', room['phase'] === 'playing', String(room['phase']));
  room['currentFloor'] = 4;
  room.handleReady('a');
  check('sefer ortasında gelen "hazır" seferi baştan başlatmaz', room['currentFloor'] === 4 && room['phase'] === 'playing');
  room.destroy();
}

finish('lobby');
