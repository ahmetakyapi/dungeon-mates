/**
 * Revive-channel checks against the real Player class.
 *
 *   npx tsx scripts/revive-check.ts
 */
import type { Server, Socket } from 'socket.io';
import { Player } from '../server/entities/Player';
import { GameRoom } from '../server/GameRoom';
import type { CoopDirector } from '../server/CoopDirector';
import { TICK_RATE, DOWN_TUNING, GHOST_TUNING, DIFFICULTY_ORDER, LAST_STAND_TICKS, LAST_STAND_TUNING, bleedTicksFor, type DungeonRoom, type PlayerInput } from '../shared/types';

import { REVIVE_TUNING, PLAYER_SPACING } from '../shared/coop';
import { check, finish } from './lib/check';

const downed = () => {
  const p = new Player('p1', 'Test', { x: 5, y: 5 });
  p.selectClass('warrior');
  // Enough to go through any amount of mitigation.
  p.takeDamage(100000);
  return p;
};

console.log('\nRevive channel');

// --- a downed player is revivable and starts at zero progress ---
{
  const p = downed();
  check('damage downs the player', !p.state.alive);
  check('downed player can be revived', p.canBeRevived());
  check('progress starts at zero', p.getState().reviveProgress === 0, String(p.getState().reviveProgress));
}

// --- the channel takes a real, bounded number of ticks ---
{
  const p = downed();
  let ticks = 0;
  let done = false;
  while (ticks < 200 && !done) { done = p.tickReviveChannel(); ticks++; }
  check('channel completes', done, `${ticks} ticks`);
  check('channel is not instant', ticks > 1, `${ticks} ticks`);
  // Long enough to be a commitment, short enough to attempt mid-fight.
  const seconds = ticks / TICK_RATE;
  check('channel lasts 0.5–3s', seconds >= 0.5 && seconds <= 3, `${seconds.toFixed(2)}s`);
}

// --- progress is reported to the client while channelling ---
{
  const p = downed();
  for (let i = 0; i < 10; i++) p.tickReviveChannel();
  const mid = p.getState().reviveProgress;
  check('progress is reported mid-channel', mid > 0 && mid < 1, String(mid.toFixed(2)));
}

// --- abandoning drains rather than resetting ---
{
  const p = downed();
  for (let i = 0; i < 10; i++) p.tickReviveChannel();
  const before = p.getState().reviveProgress;
  p.decayReviveChannel();
  const after = p.getState().reviveProgress;
  check('abandoning drains progress', after < before && after > 0, `${before.toFixed(2)} -> ${after.toFixed(2)}`);

  for (let i = 0; i < 40; i++) p.decayReviveChannel();
  check('progress drains to zero', p.getState().reviveProgress === 0);
  check('drain does not revive', !p.state.alive);
}

// --- a dodge mid-channel should not throw the whole rescue away ---
{
  const p = downed();
  for (let i = 0; i < 20; i++) p.tickReviveChannel();
  const before = p.getState().reviveProgress;
  // Six ticks away is roughly a dodge roll.
  for (let i = 0; i < 6; i++) p.decayReviveChannel();
  check('a brief interruption keeps most progress', p.getState().reviveProgress > before * 0.4,
    `${before.toFixed(2)} -> ${p.getState().reviveProgress.toFixed(2)}`);
}

// --- [revive-key] easier and steadier: a reviver can step away and come back, and team
// spacing never pushes them out of reach ---
{
  const p = downed();
  for (let i = 0; i < 20; i++) p.tickReviveChannel();
  const before = p.getState().reviveProgress;
  for (let i = 0; i < 30; i++) p.decayReviveChannel(); // 1.5 s away
  check('stepping away for 1.5 s keeps over half the progress [revive-key]', p.getState().reviveProgress > before * 0.5,
    `${before.toFixed(2)} -> ${p.getState().reviveProgress.toFixed(2)}`);
  check('revive reach clears team spacing by half a tile [revive-key]', REVIVE_TUNING.radius >= PLAYER_SPACING.minDist + 0.5,
    `${REVIVE_TUNING.radius} vs ${PLAYER_SPACING.minDist}`);
}

// --- completing the channel actually revives, and beats waiting it out ---
{
  const p = downed();
  const maxHp = p.state.maxHp;
  let done = false;
  for (let i = 0; i < 200 && !done; i++) done = p.tickReviveChannel();
  p.revive();
  check('revive brings the player back', p.state.alive);
  check('revive resets progress', p.getState().reviveProgress === 0);
  // The auto-respawn hands back 50%; a rescue has to beat it or nobody bothers.
  check('revive beats a ghost return and the next floor', p.state.hp > maxHp * Math.max(GHOST_TUNING.returnHp, GHOST_TUNING.floorReturnHp),
    `${p.state.hp}/${maxHp}`);
  check('revive grants brief immunity', p.state.alive && p.canBeRevived() === false);
}

// --- a living player cannot be channelled ---
{
  const p = new Player('p2', 'Alive', { x: 1, y: 1 });
  p.selectClass('mage');
  check('living player is not revivable', !p.canBeRevived());
  check('channel on a living player never completes', p.tickReviveChannel() === false);
}


console.log('\nSon nefes → ruh (co-op)');
const STILL = { dx: 0, dy: 0 } as PlayerInput;
const idle = (p: Player): void => { p.processInput(STILL, [], 0); };

// --- co-op: no auto-respawn; bleed-out, then ghost ---
{
  const p = downed();
  const bleed = p.getBleedTicks();
  check('co-op death starts a bleed-out', bleed === bleedTicksFor(DOWN_TUNING.normal, 1), String(bleed));
  for (let i = 0; i < bleed - 1; i++) idle(p);
  check('still revivable just before the end', p.canBeRevived() && !p.ghost);
  idle(p);
  check('bleed-out ends in a ghost', p.ghost && !p.state.alive && !p.canBeRevived());
  for (let i = 0; i < 20 * TICK_RATE; i++) idle(p);
  check('a ghost does not respawn by itself', !p.state.alive && p.ghost);
  p.returnFromGhost({ x: 9, y: 9 }, GHOST_TUNING.returnHp);
  check('ghost returns where it is put, at low HP, immune for a moment',
    p.state.alive && !p.ghost && p.state.position.x === 9 && p.state.hp <= Math.ceil(p.state.maxHp * GHOST_TUNING.returnHp));
}

// --- a teammate channelling pauses the bleed ---
{
  const p = downed();
  const before = p.getBleedTicks();
  for (let i = 0; i < 10; i++) { p.tickReviveChannel(); idle(p); }
  check('bleed pauses while a teammate channels', p.getBleedTicks() === before, `${before} → ${p.getBleedTicks()}`);
}

// --- each down on the same floor bleeds out faster; tiers order ---
{
  const t = DOWN_TUNING.normal;
  check('escalating: later downs on a floor bleed shorter, never below the floor',
    bleedTicksFor(t, 1) > bleedTicksFor(t, 2) && bleedTicksFor(t, 2) > bleedTicksFor(t, 3) && bleedTicksFor(t, 50) === t.bleedMinSec * TICK_RATE);
  let ordered = true;
  for (let i = 1; i < DIFFICULTY_ORDER.length; i++) {
    const a = DOWN_TUNING[DIFFICULTY_ORDER[i - 1]];
    const b = DOWN_TUNING[DIFFICULTY_ORDER[i]];
    if (!(a.bleedSec >= b.bleedSec && a.roomReturns >= b.roomReturns)) ordered = false;
  }
  check('Kolay generous, Kâbus strict (bleed and returns)', ordered);
}

// --- solo keeps its lives and its short respawn ---
{
  const p = new Player('s1', 'Solo', { x: 5, y: 5 });
  p.selectClass('warrior');
  p.isSolo = true;
  p.soloMaxDeaths = 2;
  p.takeDamage(100000);
  for (let i = 0; i < 4 * TICK_RATE; i++) idle(p);
  check('solo: still respawns after its delay', p.state.alive && p.getSoloDeathsRemaining() === 1);
}

// --- in a room: ghost returns on room clear (budget), defeat rules ---
{
  const io: Server = Object.assign(Object.create(null), { to: () => ({ emit: () => {} }) });
  const sock = (id: string): Socket => Object.assign(Object.create(null), { id, emit: () => {}, join: () => {} });
  const room = new GameRoom(io, 'REVV', () => {});
  room.addPlayer(sock('a'), 'A');
  room.addPlayer(sock('b'), 'B');
  room.startClassSelect('a');
  room.handleSetDifficulty('a', 'hard');
  room.handleClassSelect('a', 'warrior'); room.handleReady('a');
  room.handleClassSelect('b', 'mage'); room.handleReady('b');
  const players = room['players'] as Map<string, Player>;
  const coop = room['coop'] as CoopDirector;
  const a = players.get('a')!;
  const b = players.get('b')!;
  check('returns per floor come from the tier', coop.getGhostReturnsLeft() === DOWN_TUNING.hard.roomReturns, String(coop.getGhostReturnsLeft()));
  b.takeDamage(1e7);
  const bleedB = b.getBleedTicks();
  for (let i = 0; i <= bleedB; i++) idle(b);
  check('teammate bled out into a ghost', b.ghost);
  const fight = (room['rooms'] as DungeonRoom[]).find((r) => !r.isStartRoom && !r.isBossRoom && r.monsterIds.length > 0)!;
  coop.onRoomCleared(fight);
  check('room clear brings the ghost back beside a living teammate', b.state.alive && Math.hypot(b.state.position.x - a.state.position.x, b.state.position.y - a.state.position.y) < 3,
    `${b.state.alive} ${b.state.position.x.toFixed(1)},${b.state.position.y.toFixed(1)}`);
  check('…at low HP, spending a return', b.state.hp <= Math.ceil(b.state.maxHp * GHOST_TUNING.returnHp) && coop.getGhostReturnsLeft() === DOWN_TUNING.hard.roomReturns - 1);
  // Everyone down at once → Son Direniş, not an instant defeat (after the return immunity wears off).
  for (let i = 0; i <= GHOST_TUNING.returnImmunityTicks; i++) idle(b);
  a.takeDamage(1e7);
  b.takeDamage(1e7);
  room['checkGameEnd']();
  check('last human down: no instant defeat, the last stand opens', room.getPhase() !== 'defeat' && coop.getLastStandTicks() > 0,
    `${room.getPhase()} · ${coop.getLastStandTicks()} tick`);
  check('…and the HUD gets its seconds', coop.getState()?.lastStand === LAST_STAND_TUNING.windowSec, String(coop.getState()?.lastStand));
  check('…window is 5-8 s', LAST_STAND_TUNING.windowSec >= 5 && LAST_STAND_TUNING.windowSec <= 8);
  // B crawls next to A and holds R: a downed teammate lifts A inside the window.
  b.state.position = { x: a.state.position.x + 0.8, y: a.state.position.y };
  const inputs = room['playerInputs'] as Map<string, PlayerInput>;
  inputs.get('b')!.interactHeld = true;
  let liftedAt = -1;
  for (let i = 0; i < LAST_STAND_TICKS && room.getPhase() !== 'defeat'; i++) {
    idle(a); idle(b);
    coop.updateRevives();
    room['checkGameEnd']();
    if (a.state.alive && liftedAt < 0) liftedAt = i;
  }
  inputs.get('b')!.interactHeld = false;
  check('revive inside the window saves the run', a.state.alive && room.getPhase() !== 'defeat' && liftedAt >= 0 && liftedAt < LAST_STAND_TICKS,
    `${room.getPhase()} · lifted at ${(liftedAt / TICK_RATE).toFixed(1)} s`);
  check('…a downed lifter is slower than a standing one', liftedAt >= 30 / LAST_STAND_TUNING.downedReviveMult - 2, `${liftedAt} tick`);
  check('…and the window closes once someone stands', coop.getLastStandTicks() === 0 && coop.getState()?.lastStand === undefined);
  // A second wipe on the same floor: the window was spent (perFloor 1), defeat at once.
  for (let i = 0; i <= TICK_RATE; i++) idle(a);
  a.takeDamage(1e7);
  room['checkGameEnd']();
  check('second wipe on the floor: defeat at once', LAST_STAND_TUNING.perFloor === 1 && room.getPhase() === 'defeat', room.getPhase());
  room.destroy();
}

// --- Son Direniş: nobody gets up → defeat when the window runs out ---
{
  const io: Server = Object.assign(Object.create(null), { to: () => ({ emit: () => {} }) });
  const sock = (id: string): Socket => Object.assign(Object.create(null), { id, emit: () => {}, join: () => {} });
  const room = new GameRoom(io, 'REVL', () => {});
  room.addPlayer(sock('a'), 'A');
  room.addPlayer(sock('b'), 'B');
  room.startClassSelect('a');
  room.handleClassSelect('a', 'warrior'); room.handleReady('a');
  room.handleClassSelect('b', 'mage'); room.handleReady('b');
  const players = room['players'] as Map<string, Player>;
  const coop = room['coop'] as CoopDirector;
  const a = players.get('a')!;
  const b = players.get('b')!;
  // A held R from the client reaches the revive channel (it used to be copied only once).
  room.handleInput('b', { dx: 0, dy: 0, attack: false, ability: false, interactHeld: true } as PlayerInput);
  const held = (room['playerInputs'] as Map<string, PlayerInput>).get('b')?.interactHeld === true;
  room.handleInput('b', { dx: 0, dy: 0, attack: false, ability: false, interactHeld: false } as PlayerInput);
  check('a held interact key reaches the server input', held && (room['playerInputs'] as Map<string, PlayerInput>).get('b')?.interactHeld === false);
  b.state.position = { x: a.state.position.x + 6, y: a.state.position.y };
  a.takeDamage(1e7);
  room['checkGameEnd']();
  check('one of two down: the run goes on, no last stand yet', room.getPhase() !== 'defeat' && coop.getLastStandTicks() === 0);
  b.takeDamage(1e7);
  let endedAt = -1;
  for (let i = 0; i <= LAST_STAND_TICKS + 2 && endedAt < 0; i++) {
    room['checkGameEnd']();
    if (room.getPhase() === 'defeat') endedAt = i;
    idle(a); idle(b);
    coop.updateRevives();
  }
  check('no revive: defeat right when the window ends', endedAt >= LAST_STAND_TICKS - 1 && endedAt <= LAST_STAND_TICKS + 1,
    `${(endedAt / TICK_RATE).toFixed(2)} s (window ${LAST_STAND_TUNING.windowSec} s)`);
  room.destroy();
}

// --- solo keeps its rules: no last stand ---
{
  const io: Server = Object.assign(Object.create(null), { to: () => ({ emit: () => {} }) });
  const sock = (id: string): Socket => Object.assign(Object.create(null), { id, emit: () => {}, join: () => {} });
  const room = new GameRoom(io, 'REVS', () => {});
  room.isSolo = true;
  room.addPlayer(sock('s'), 'S');
  const coop = room['coop'] as CoopDirector;
  check('solo: the last stand never opens', coop.holdLastStand(true) === false && coop.getLastStandTicks() === 0);
  room.destroy();
}

finish('revive');
