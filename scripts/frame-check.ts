/**
 * State stream checks — sunucusuz: `npm run check:frames`
 *
 * Plays a real GameRoom (one scripted human + three bots, floors 1-2, plus a
 * Kuşatma wave) and pushes every tick's GameState through the server encoder
 * (shared/state-frame.ts) and the client decoder, asserting:
 *
 *   - the decoded state equals the real one every tick (numbers within the
 *     1/1000 rounding), across floor changes, deaths, loot, doors and chests
 *   - a delta that does not fit (no state, wrong base) is refused, and a
 *     keyframe mid-stream re-bases a late joiner who then decodes exactly
 *   - unchanged parts keep their identity (React/renderer see stable objects)
 *   - and how many bytes the stream saves against full states.
 */
import type { Server, Socket } from 'socket.io';
import { GameRoom } from '../server/GameRoom';
import { StateEncoder, applyStateFrame, type StateFrame } from '../shared/state-frame';
import { createRng, type GameState, type PlayerInput } from '../shared/types';

let rng = createRng(4242);
Math.random = () => rng();

let failures = 0;
const check = (name: string, cond: boolean, detail = ''): void => {
  if (cond) { console.log(`  ok   ${name}${detail ? ' — ' + detail : ''}`); return; }
  failures++;
  console.log(`  FAIL ${name}${detail ? ' — ' + detail : ''}`);
};

let last: GameState | null = null;
const io: Server = Object.assign(Object.create(null), {
  to: () => ({ emit: (event: string, data: unknown) => { if (event === 'game:state') last = data as GameState; } }),
});
const socket = (id: string): Socket => Object.assign(Object.create(null), { id, join: () => {}, emit: () => {} });

/** First difference between the decoded and the real state, or null. */
function diff(a: unknown, b: unknown, path: string): string | null {
  if (typeof b === 'number' && typeof a === 'number') return Math.abs(a - b) <= 0.0011 ? null : `${path}: ${a} vs ${b}`;
  if (a === b) return null;
  if (b === undefined || a === undefined) return `${path}: ${JSON.stringify(a)?.slice(0, 60)} vs ${JSON.stringify(b)?.slice(0, 60)}`;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return `${path}: ${String(a)} vs ${String(b)}`;
  if (Array.isArray(a) !== Array.isArray(b)) return `${path}: array mismatch`;
  const ka = Object.keys(a as object).filter((k) => (a as Record<string, unknown>)[k] !== undefined);
  const kb = Object.keys(b as object).filter((k) => (b as Record<string, unknown>)[k] !== undefined);
  if (ka.length !== kb.length) return `${path}: keys ${ka.length} vs ${kb.length} (${kb.filter((k) => !ka.includes(k)).concat(ka.filter((k) => !kb.includes(k))).join(',')})`;
  for (const k of kb) {
    const r = diff((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], `${path}.${k}`);
    if (r) return r;
  }
  return null;
}

function play(mode: 'story' | 'horde', ticks: number): void {
  console.log(`\n${mode}: ${ticks} ticks`);
  const room = new GameRoom(io, 'FRAME', () => {});
  room.isSolo = true;
  room.addPlayer(socket('h'), 'Ahmet');
  room.skipToClassSelect();
  if (mode === 'horde') room.handleSetMode('h', 'horde');
  for (let i = 0; i < 3; i++) room.addBot('h');
  room.handleClassSelect('h', 'warrior');
  room.handleReady('h');

  const enc = new StateEncoder();
  let client: GameState | null = null, seq = -1;
  let late: GameState | null = null, lateSeq = -1;
  let fullBytes = 0, streamBytes = 0, firstBad = '', badTicks = 0, floors = new Set<number>();
  let tileDeltas = 0;
  let refusedNoBase = false, refusedWrongBase = false, stableIdentity = 0, identityChecks = 0;
  const inputs = room['playerInputs'] as Map<string, PlayerInput>;

  for (let t = 0; t < ticks; t++) {
    // The human wanders and swings; the bots do the real work.
    inputs.set('h', { dx: Math.cos(t / 40), dy: Math.sin(t / 53), attack: true, ability: t % 60 === 0, interact: t % 10 === 0 });
    // Doors seal and open, a new floor arrives: the tile grid moves.
    const grid = room['tiles'] as string[][];
    if (mode === 'story' && (t === 300 || t === 400)) {
      // A door seals, then opens again (whatever room it belongs to).
      const from = t === 300 ? 'door' : 'door_locked', to = t === 300 ? 'door_locked' : 'door';
      let n = 0;
      for (const row of grid) for (let x = 0; x < row.length && n < 3; x++) if (row[x] === from) { row[x] = to; n++; }
    }
    if (mode === 'story' && t === 1200) room['advanceToNextFloor']();
    if (room.getPhase() === 'shopping') room.handleShopDone('h');
    room['gameTick']();
    if (!last) continue;
    const state: GameState = last;
    last = null;
    floors.add(state.dungeon.currentFloor);
    const lateJoin = t === Math.floor(ticks / 3);
    const { delta, key } = enc.encode(state, lateJoin);
    const real = JSON.parse(JSON.stringify(state)) as GameState;
    fullBytes += JSON.stringify(state).length;
    const frame: StateFrame = delta ?? key!;
    streamBytes += JSON.stringify(frame).length;
    // Wire round trip, as Socket.IO would do it.
    const wire = JSON.parse(JSON.stringify(frame)) as StateFrame;
    const prev = client;
    const next = applyStateFrame(client, seq, wire);
    if (!next) { badTicks++; firstBad ||= `t${t}: frame refused`; continue; }
    client = next; seq = wire.s;
    const d = diff(client, real, 'state');
    if (d) { badTicks++; firstBad ||= `t${t}: ${d}`; }
    if (wire.d?.t) tileDeltas++;
    if (prev && wire.d && !wire.d.dg && !wire.d.t) {
      identityChecks++;
      if (prev.dungeon === client.dungeon) stableIdentity++;
    }

    if (t === 5) {
      refusedNoBase = applyStateFrame(null, -1, wire) === null;
      refusedWrongBase = !wire.f && applyStateFrame(client, wire.s + 7, wire) === null;
    }
    // A late joiner: refused until its keyframe, exact afterwards.
    if (lateJoin && key) {
      late = applyStateFrame(null, -1, JSON.parse(JSON.stringify(key)) as StateFrame);
      lateSeq = key.s;
    } else if (late && wire.d) {
      late = applyStateFrame(late, lateSeq, wire);
      lateSeq = wire.s;
    }
  }
  const lateDiff = late && client ? diff(late, client, 'late') : 'no late state';
  check('decoded state matches the real one every tick', badTicks === 0, firstBad || `${ticks} ticks, floors ${[...floors].join(',')}`);
  if (mode === 'story') check('tile changes travel as cell deltas and a new floor as a whole grid', tileDeltas >= 2 && floors.size >= 2, `${tileDeltas} tile deltas, floors ${[...floors].join(',')}`);
  check('a delta without a base is refused', refusedNoBase);
  check('a delta on the wrong base is refused', refusedWrongBase);
  check('a keyframe mid-stream re-bases a late joiner exactly', lateDiff === null, lateDiff ?? '');
  check('the dungeon keeps its identity while the tiles do not change', identityChecks > 0 && stableIdentity === identityChecks, `${stableIdentity}/${identityChecks}`);
  const ratio = streamBytes / Math.max(1, fullBytes);
  check('the stream is much smaller than full states', ratio < 0.35,
    `full ${(fullBytes / ticks / 1024).toFixed(1)} KB/tick → stream ${(streamBytes / ticks / 1024).toFixed(2)} KB/tick (${Math.round(ratio * 100)}%)`);
  room.destroy();
}

play('story', 2400);
rng = createRng(777);
play('horde', 1800);

console.log(failures === 0 ? '\nall frame checks passed' : `\n${failures} frame check(s) FAILED`);
process.exit(failures === 0 ? 0 : 1);
