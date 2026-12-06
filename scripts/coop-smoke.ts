// Co-op end-to-end check. Drives a real three-player room over Socket.IO against
// a running server and asserts the things friends actually hit: everyone gets
// into the same run, monsters are scaled for the party, a player who drops can
// come back to the same character, and a stranger cannot barge into a run.
//
//   npm run dev:server                 # in one shell
//   npm run check:coop                 # in another (DM_SERVER=… for other ports)
import { io, type Socket } from 'socket.io-client';
import { MONSTER_STATS } from '../shared/types';
import type { GameState, MonsterType } from '../shared/types';
import { applyStateFrame, type StateFrame } from '../shared/state-frame';
import { check, finish } from './lib/check';

const SERVER = process.env.DM_SERVER ?? 'http://localhost:3001';
const CLASSES = ['warrior', 'healer', 'archer'] as const;
const WALKABLE = new Set(['floor', 'door', 'stairs', 'lava', 'water']);

type Bot = {
  name: string;
  socket: Socket;
  id: string;
  ticks: number;
  phases: Set<string>;
  last: GameState | null;
  errors: string[];
  joinedEvents: number;
  leftEvents: number;
  active: boolean;
  stuckAt: { x: number; y: number };
  stuckTicks: number;
  shake: number;
  shakeDir: { x: number; y: number };
  /** The leader waits at a room's doorway for the others; this caps the wait. */
  waitTicks: number;
};

const facts = {
  roomCode: '',
  maxPlayersSeen: 0,
  kills: 0,
  hpRatioSamples: [] as number[],
  monstersAtStart: 0,
  dropSeenByOthers: false,
  bodyKeptWhileAway: false,
  rejoinLevelBefore: 0,
  rejoinLevelAfter: -1,
  rejoinXpBefore: 0,
  rejoinXpAfter: -1,
  rejoinTicks: 0,
  strangerRejected: false,
  downedSeen: false,
  revivedSeen: false,
  damageByPlayer: new Map<string, number>(),
};

/** One step toward the nearest REACHABLE goal tile (a flood from the bot outward). */
function bfsStep(state: GameState, from: { x: number; y: number }, goals: { x: number; y: number }[]) {
  const tiles = state.dungeon.tiles;
  const h = tiles.length;
  const w = tiles[0]?.length ?? 0;
  const sx = Math.floor(from.x), sy = Math.floor(from.y);
  const goal = new Uint8Array(w * h);
  for (const g of goals) goal[Math.floor(g.y) * w + Math.floor(g.x)] = 1;
  if (goal[sy * w + sx]) return null;
  const prev = new Int32Array(w * h).fill(-1);
  const seen = new Uint8Array(w * h);
  const queue = [sy * w + sx];
  seen[sy * w + sx] = 1;
  let head = 0;
  let found = -1;
  while (head < queue.length) {
    const cur = queue[head++];
    if (goal[cur]) { found = cur; break; }
    const cx = cur % w, cy = (cur - cx) / w;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + dx, ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const idx = ny * w + nx;
      if (seen[idx] || !WALKABLE.has(tiles[ny]?.[nx])) continue;
      seen[idx] = 1;
      prev[idx] = cur;
      queue.push(idx);
    }
  }
  if (found < 0) return null;
  let node = found;
  while (prev[node] !== -1 && prev[node] !== sy * w + sx) node = prev[node];
  const nx = node % w, ny = (node - nx) / w;
  const dx = nx + 0.5 - from.x, dy = ny + 0.5 - from.y;
  const mag = Math.hypot(dx, dy) || 1;
  // Path length in tiles, for "is it close enough to bother".
  let len = 1;
  for (let n = found; prev[n] !== -1 && prev[n] !== sy * w + sx; n = prev[n]) len++;
  return { x: dx / mag, y: dy / mag, tx: nx, ty: ny, len };
}

function roomAt(state: GameState, x: number, y: number) {
  for (const r of state.dungeon.rooms) {
    if (x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height) return r;
  }
  return undefined;
}

/** All bots of the test, the leader (Ada) first: the party moves as one. */
const team: Bot[] = [];

function makeBot(name: string, classIdx: number): Bot {
  const socket = io(SERVER, { transports: ['polling', 'websocket'], reconnection: false });
  const bot: Bot = {
    name, socket, id: '', ticks: 0, phases: new Set(), last: null, errors: [],
    joinedEvents: 0, leftEvents: 0, active: true,
    stuckAt: { x: 0, y: 0 }, stuckTicks: 0, shake: 0, shakeDir: { x: 0, y: 0 }, waitTicks: 0,
  };
  team.push(bot);
  socket.on('room:created', (d: { roomCode: string; playerId: string }) => { bot.id = d.playerId; facts.roomCode = d.roomCode; });
  socket.on('room:joined', (d: { playerId: string }) => { bot.id = d.playerId; bot.joinedEvents += 1; });
  socket.on('room:error', (d: { message: string }) => { bot.errors.push(d.message); });
  socket.on('room:player_left', () => { bot.leftEvents += 1; });
  socket.on('game:monster_killed', () => { if (name === 'Ada') facts.kills += 1; });
  socket.on('game:phase_change', (d: { phase: string }) => {
    bot.phases.add(d.phase);
    if (d.phase === 'class_select') {
      socket.emit('player:class_select', { playerClass: CLASSES[classIdx] });
      setTimeout(() => socket.emit('player:ready'), 150);
    }
    if (d.phase === 'shopping') setTimeout(() => socket.emit('player:shop_done'), 300);
  });
  let lastOfferSeq = -1;
  socket.on('game:damage_batch', (batch: { targetId: string; sourceId?: string; damage: number }[]) => {
    if (name !== 'Ada') return;
    for (const d of batch) {
      if (d.sourceId && bot.last?.players[d.sourceId]) facts.damageByPlayer.set(d.sourceId, (facts.damageByPlayer.get(d.sourceId) ?? 0) + d.damage);
    }
  });
  // The live server streams keyframes + deltas (shared/state-frame.ts).
  let frameState: GameState | null = null;
  let frameSeq = -1;
  socket.on('game:frame', (frame: StateFrame) => {
    const next = applyStateFrame(frameState, frameSeq, frame);
    if (!next) { socket.emit('state:resync'); return; }
    frameState = next;
    frameSeq = frame.s;
    onState(next);
  });
  const onState = (state: GameState): void => {
    bot.ticks += 1;
    bot.last = state;
    const playerCount = Object.keys(state.players).length;
    facts.maxPlayersSeen = Math.max(facts.maxPlayersSeen, playerCount);
    const me = state.players[bot.id];
    if (!me || !bot.active) return;
    // Level-up / relic cards wait in the state until taken: take the first.
    const offer = state.buildOffers?.[bot.id];
    if (offer && offer.seq !== lastOfferSeq && offer.cards.length > 0) {
      lastOfferSeq = offer.seq;
      socket.emit('player:pick_card', { cardId: offer.cards[0] });
    }

    for (const id in state.players) {
      const p = state.players[id];
      if (!p.alive && p.hp <= 0) facts.downedSeen = true;
    }

    // Help a downed friend first, otherwise hunt a monster the bot can walk to.
    // The party moves as one, the way friends survive (and the way a sealed
    // combat room works: the first one in shuts the doors): the leader waits
    // at the doorway of a fresh fight room until the others are close, the
    // others hunt near the leader and otherwise follow it.
    const leader = team[0];
    const isLeader = leader === bot;
    const lead = leader.active ? state.players[leader.id] : undefined;
    const goals: { x: number; y: number }[] = [];
    for (const id in state.players) {
      const p = state.players[id];
      // A ghost (Son nefes ran out) cannot be channelled; it returns on a room clear.
      if (id !== bot.id && !p.alive && !p.ghost) goals.push(p.position);
    }
    let step: { x: number; y: number; tx?: number; ty?: number; len?: number } | null = goals.length ? bfsStep(state, me.position, goals) : null;
    // A friend who bled out behind a shut door cannot be reached: hunt instead
    // of standing still until the bleed runs out.
    let onGoal = goals.some((g) => Math.hypot(g.x - me.position.x, g.y - me.position.y) < 1.5);
    if (!step && !onGoal) {
      goals.length = 0;
      for (const id in state.monsters) {
        const m = state.monsters[id];
        if (!m.alive) continue;
        // Followers only take fights the leader is part of (or that come to them).
        if (!isLeader && lead && lead.alive
          && Math.hypot(m.position.x - lead.position.x, m.position.y - lead.position.y) > 7
          && Math.hypot(m.position.x - me.position.x, m.position.y - me.position.y) > 4) continue;
        goals.push(m.position);
      }
      step = goals.length ? bfsStep(state, me.position, goals) : null;
      onGoal = goals.some((g) => Math.hypot(g.x - me.position.x, g.y - me.position.y) < 1.5);
      if (!step && !onGoal && !isLeader && lead) {
        // Nothing to hunt nearby: keep up with the leader.
        const far = Math.hypot(lead.position.x - me.position.x, lead.position.y - me.position.y) > 2;
        step = far ? bfsStep(state, me.position, [lead.position]) : null;
        onGoal = !far;
      }
    }
    // The leader holds at the threshold of an unsealed fight room until the
    // party is within a few tiles (at most ~4 s, so nobody waits forever).
    if (isLeader && step && step.tx !== undefined && step.ty !== undefined) {
      const here = roomAt(state, me.position.x, me.position.y);
      const next = roomAt(state, step.tx, step.ty);
      if (next && next !== here && !next.cleared && !next.locked && !next.isStartRoom && next.monsterIds.length > 0) {
        let together = true;
        for (const b of team) {
          if (b === bot || !b.active) continue;
          const p = state.players[b.id];
          if (p && p.alive && Math.hypot(p.position.x - me.position.x, p.position.y - me.position.y) > 3) together = false;
        }
        if (!together && bot.waitTicks < 80) { bot.waitTicks += 1; step = null; onGoal = true; }
      } else {
        bot.waitTicks = 0;
      }
    }
    // Nothing reachable at all (a shut combat door): wander until something is.
    // Pillars and rubble can pin a bot that steers by tile centres. If it has
    // not moved for half a second, shove off in a random direction briefly.
    if (Math.hypot(me.position.x - bot.stuckAt.x, me.position.y - bot.stuckAt.y) > 0.15) {
      bot.stuckAt = { x: me.position.x, y: me.position.y };
      bot.stuckTicks = 0;
    } else if ((step || !onGoal) && ++bot.stuckTicks > 10) {
      const a = Math.random() * Math.PI * 2;
      bot.shakeDir = { x: Math.cos(a), y: Math.sin(a) };
      bot.shake = 8;
      bot.stuckTicks = 0;
    }
    if (bot.shake > 0) { bot.shake -= 1; step = bot.shakeDir; }
    socket.emit('player:input', {
      dx: step?.x ?? 0, dy: step?.y ?? 0, attack: false, ability: false, interact: true, interactHeld: true,
    });
    socket.emit('player:attack');
    if (bot.ticks % 40 === 0) socket.emit('player:use_ability');
    socket.emit('player:interact');
  };
  return bot;
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const ada = makeBot('Ada', 0);
  await wait(600);
  ada.socket.emit('room:create', { playerName: 'Ada' });
  await wait(600);
  if (!facts.roomCode) { check('room was created (is the server running?)', false); return finish('coop'); }

  const bora = makeBot('Bora', 1);
  const cem = makeBot('Cem', 2);
  await wait(600);
  bora.socket.emit('room:join', { roomCode: facts.roomCode, playerName: 'Bora' });
  cem.socket.emit('room:join', { roomCode: facts.roomCode, playerName: 'Cem' });
  await wait(600);
  ada.socket.emit('room:set_difficulty', { difficulty: 'normal' });
  ada.socket.emit('room:start');

  // Let the run get going, then sample how the monsters were scaled.
  await wait(process.env.DM_DEBUG ? 3000 : 7000);
  const s0 = ada.last;
  if (s0) {
    const ms = Object.values(s0.monsters).filter((m) => m.alive && !m.isElite);
    facts.monstersAtStart = Object.values(s0.monsters).length;
    for (const m of ms) {
      const base = MONSTER_STATS[m.type as MonsterType]?.hp;
      if (base && m.hp === m.maxHp) facts.hpRatioSamples.push(m.maxHp / base);
    }
  }

  // Fight for at least 18 s and until the party has kills from more than one
  // hand (up to 45 s): a small or slow first room no longer fails the check.
  for (let i = 0; i < 45; i++) {
    if (i >= 18 && facts.kills > 0 && facts.damageByPlayer.size >= 2) break;
    await wait(1000);
    if (process.env.DM_DEBUG) {
      const st = ada.last;
      const me = st?.players[ada.id];
      if (st && me) {
        let best = Infinity; let bm = null as null | { x: number; y: number };
        for (const m of Object.values(st.monsters)) { if (!m.alive) continue; const d = Math.hypot(m.position.x - me.position.x, m.position.y - me.position.y); if (d < best) { best = d; bm = m.position; } }
        const step = bm ? bfsStep(st, me.position, [bm]) : null;
        const tile = st.dungeon.tiles[Math.floor(me.position.y)]?.[Math.floor(me.position.x)];
        let near = 0; for (const m of Object.values(st.monsters)) if (m.alive && Math.hypot(m.position.x - me.position.x, m.position.y - me.position.y) < 4) near++;
        console.log('dbg t', i, 'near4', near, 'nearest', best.toFixed(1), Object.values(st.players).map((p) => `${p.class?.slice(0, 3)} ${p.hp}/${p.maxHp}${p.alive ? '' : ' DOWN'}`).join(' | '), st.phase, 'room', me.position.x.toFixed(0), me.position.y.toFixed(0));
      }
    }
  }

  // Cem's connection drops mid-run.
  const before = ada.last?.players[cem.id];
  facts.rejoinLevelBefore = before?.level ?? 0;
  facts.rejoinXpBefore = before?.xp ?? 0;
  const leftBefore = ada.leftEvents;
  const cemOldId = cem.id;
  cem.active = false;
  cem.socket.disconnect();
  await wait(3000);
  facts.dropSeenByOthers = ada.leftEvents > leftBefore;
  facts.bodyKeptWhileAway = !!ada.last?.players[cemOldId];

  // A stranger tries the room code while the run is on.
  const stranger = makeBot('Yabancı', 0);
  await wait(500);
  stranger.socket.emit('room:join', { roomCode: facts.roomCode, playerName: 'Yabancı' });
  await wait(1000);
  facts.strangerRejected = stranger.errors.length > 0 && stranger.joinedEvents === 0;
  stranger.socket.disconnect();

  // Cem comes back under the same name.
  const cem2 = makeBot('Cem', 2);
  await wait(500);
  cem2.socket.emit('room:join', { roomCode: facts.roomCode, playerName: 'Cem' });
  await wait(4000);
  const after = ada.last?.players[cem2.id];
  facts.rejoinLevelAfter = after?.level ?? -1;
  facts.rejoinXpAfter = after?.xp ?? -1;
  facts.rejoinTicks = cem2.ticks;

  await wait(20000);

  for (const id in ada.last?.players ?? {}) {
    // A player seen downed earlier and alive now was revived.
    if (facts.downedSeen && ada.last?.players[id].alive) facts.revivedSeen = true;
  }

  const ok = (label: string, cond: boolean) => check(label, cond);
  const avgRatio = facts.hpRatioSamples.length
    ? facts.hpRatioSamples.reduce((a, b) => a + b, 0) / facts.hpRatioSamples.length
    : 0;
  console.log('--- room:', facts.roomCode, '| ticks:', ada.ticks, bora.ticks, cem.ticks + cem2.ticks);
  console.log('--- monsters at start:', facts.monstersAtStart, '| avg maxHp / base:', avgRatio.toFixed(2), `(${facts.hpRatioSamples.length} samples)`);
  console.log('--- kills:', facts.kills, '| floor:', ada.last?.dungeon.currentFloor, '| phases:', [...ada.phases].join(', '));
  console.log('--- damage by player:', [...facts.damageByPlayer.entries()].map(([k, v]) => `${k.slice(0, 4)}=${v}`).join(' '));
  console.log('--- Cem before drop: lv', facts.rejoinLevelBefore, 'xp', facts.rejoinXpBefore, '| after rejoin: lv', facts.rejoinLevelAfter, 'xp', facts.rejoinXpAfter);
  console.log('--- players:', Object.values(ada.last?.players ?? {}).map((p) => `${p.name} hp ${p.hp}/${p.maxHp} alive ${p.alive}`).join(' | '));
  console.log('--- downed seen:', facts.downedSeen, '| revived seen:', facts.revivedSeen, '| stranger errors:', stranger.errors.join(' / '));
  console.log('');
  ok('three players share one run', facts.maxPlayersSeen === 3);
  ok('every client reached playing', ada.phases.has('playing') && bora.phases.has('playing') && cem.phases.has('playing'));
  ok('every client streams state', ada.ticks > 200 && bora.ticks > 200 && cem.ticks > 100);
  ok('monsters are tougher than their solo base', avgRatio > 1.3);
  ok('the party kills things', facts.kills > 0);
  ok('more than one player deals damage', facts.damageByPlayer.size >= 2);
  ok('others are told when a player drops', facts.dropSeenByOthers);
  ok('the dropped hero is kept for a rejoin', facts.bodyKeptWhileAway);
  ok('a stranger cannot join a running game', facts.strangerRejected);
  ok('rejoining by name restores the same hero', facts.rejoinLevelAfter >= facts.rejoinLevelBefore && facts.rejoinLevelAfter > 0);
  ok('the rejoined client streams state again', facts.rejoinTicks > 30);
  finish('coop');
}

main();
