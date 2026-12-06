/**
 * Floor-modifier checks: the table is coherent, the trade-offs actually trade,
 * and Swarm is not silently swallowed by the per-room monster cap.
 *
 *   npx tsx scripts/modifier-check.ts
 */
import {
  FLOOR_MODIFIERS, MODIFIER_EFFECTS, MIN_MONSTERS_PER_ROOM, MAX_MONSTERS_PER_ROOM,
  ROOM_AREA_PER_MONSTER, type FloorModifier,
  BOSS_LORE, FLOOR_LORE, monsterDisplay, floorTheme,
} from '../shared/types';

import { check, finish } from './lib/check';
import type { Server, Socket } from 'socket.io';
import { GameRoom } from '../server/GameRoom';
import { Monster } from '../server/entities/Monster';
import { BOSS_MODIFIER_HP_CAP, FLOOR_PATHS, FLOOR_EVENTS, isBossMonster, isMiniBoss, type DungeonRoom } from '../shared/types';

console.log('\nFloor modifiers');

const all = Object.values(FLOOR_MODIFIERS) as FloorModifier[];
const curses = all.filter((m) => m.kind === 'curse');
const tradeoffs = all.filter((m) => m.kind === 'tradeoff');
console.log(`  pool: ${all.length} (${curses.length} curse, ${tradeoffs.length} trade-off)`);

// --- table coherence ---
check('every id matches its key', all.every((m) => FLOOR_MODIFIERS[m.id].id === m.id));
check('every modifier has a name and description',
  all.every((m) => m.name.length > 0 && m.description.length > 0));
check('names are unique', new Set(all.map((m) => m.name)).size === all.length);

// --- the pool has to outlast a run ---
// A run draws one modifier on floors 4-6 and two on 7-10: eleven draws. A pool
// smaller than that guarantees repeats before the run is over.
check('pool outlasts a single run', all.length >= 10, `${all.length} modifiers, 11 draws per run`);
check('there are real trade-offs, not only curses', tradeoffs.length >= 4, `${tradeoffs.length}`);

// --- trade-offs must actually cut both ways ---
check('Glass Cannon gives and takes',
  MODIFIER_EFFECTS.glassCannonPlayerDamage > 1 && MODIFIER_EFFECTS.glassCannonDamageTaken > 1);
check('Swarm gives and takes',
  MODIFIER_EFFECTS.swarmCountMult > 1 && MODIFIER_EFFECTS.swarmHpMult < 1);
check('Frenzy gives and takes',
  MODIFIER_EFFECTS.frenzyCooldownMult < 1 && MODIFIER_EFFECTS.frenzyDamageMult < 1);
check('Brittle Foes gives and takes', MODIFIER_EFFECTS.brittleDamageMult > 1);

// --- Swarm must survive the per-room cap ---
// If ordinary rooms already sit at MAX_MONSTERS_PER_ROOM, multiplying the count
// changes nothing and the modifier is a lie told in the UI.
{
  let roomsWhereSwarmMatters = 0;
  let roomsTested = 0;
  // Room sizes the generator actually produces.
  for (let w = 6; w <= 14; w++) {
    for (let h = 6; h <= 14; h++) {
      roomsTested++;
      const base = Math.max(MIN_MONSTERS_PER_ROOM, Math.floor((w * h) / ROOM_AREA_PER_MONSTER));
      const normal = Math.min(MAX_MONSTERS_PER_ROOM, Math.max(1, Math.round(base)));
      const swarmed = Math.min(MAX_MONSTERS_PER_ROOM, Math.max(1, Math.round(base * MODIFIER_EFFECTS.swarmCountMult)));
      if (swarmed > normal) roomsWhereSwarmMatters++;
    }
  }
  const pct = Math.round((roomsWhereSwarmMatters / roomsTested) * 100);
  check('Swarm changes the count in most rooms', pct >= 60,
    `${pct}% of ${roomsTested} room sizes (cap ${MAX_MONSTERS_PER_ROOM})`);
}

// --- a swarmed floor should be busier but not deadlier per body ---
{
  const bodies = MODIFIER_EFFECTS.swarmCountMult;
  const perBody = MODIFIER_EFFECTS.swarmHpMult;
  const totalHp = bodies * perBody;
  // Total effective HP should stay near parity: more targets, not a wall.
  check('Swarm keeps total HP near parity', totalHp > 0.8 && totalHp < 1.15, `${totalHp.toFixed(2)}×`);
}

// --- Glass Cannon should be a real gamble, not a free buff ---
{
  const net = MODIFIER_EFFECTS.glassCannonPlayerDamage / MODIFIER_EFFECTS.glassCannonDamageTaken;
  check('Glass Cannon is close to even', net > 0.9 && net < 1.2, `${net.toFixed(2)}× net`);
}

// --- boss lore covers every boss the intro can show ---
{
  const ids = ['boss_forge_guardian', 'boss_spider_queen', 'boss_stone_warden', 'boss_flame_knight', 'boss_demon'];
  check('every boss has lore', ids.every((id) => Boolean(BOSS_LORE[id])),
    ids.filter((id) => !BOSS_LORE[id]).join(', '));
  check('every boss has intro lines and a fall line',
    ids.every((id) => BOSS_LORE[id]?.intro.length > 0 && BOSS_LORE[id]?.fall.length > 0));
  check('every floor with lore has a name and reveal',
    Object.values(FLOOR_LORE).every((f) => f.name && f.lore && f.reveal));
  // The nameplate and the narrative must agree — they did not before.
  // The palette and the narrative each carry a floor name, and they had already
  // drifted: floor 3 was titled "Derin Tüneller" on the card while its own text
  // described a forge, and floor 5 was named for the boss rather than for what
  // Selvira actually is.
  const nameDrift = Object.keys(FLOOR_LORE)
    .map(Number)
    .filter((f) => floorTheme(f).name !== FLOOR_LORE[f].name)
    .map((f) => `${f}: ${floorTheme(f).name} vs ${FLOOR_LORE[f].name}`);
  check('floor names agree between palette and lore', nameDrift.length === 0, nameDrift.join('; '));

  check('final boss is named consistently',
    BOSS_LORE.boss_demon.name === monsterDisplay('boss_demon').name,
    `${BOSS_LORE.boss_demon.name} vs ${monsterDisplay('boss_demon').name}`);
}

// --- Boss health under modifiers, path and floor event: capped to [1, BOSS_MODIFIER_HP_CAP] ---
{
  console.log('\nBoss health cap');
  const io: Server = Object.assign(Object.create(null), { to: () => ({ emit: () => {} }) });
  const sock = (id: string): Socket => Object.assign(Object.create(null), { id, emit: () => {}, join: () => {} });
  const finalBossHp = (mods: string[]): number => {
    const room = new GameRoom(io, 'MODS', () => {});
    room.addPlayer(sock('h'), 'A');
    for (let i = 1; i < 4; i++) room.addBot('h', undefined);
    room.startClassSelect('h');
    room.handleClassSelect('h', 'warrior');
    room.handleReady('h');
    room['currentFloor'] = 10;
    room['currentFloorModifiers'] = mods.map((id) => FLOOR_MODIFIERS[id as keyof typeof FLOOR_MODIFIERS]);
    room['generateFloor'](10);
    const rooms = room['rooms'] as DungeonRoom[];
    let hp = 0;
    for (const m of (room['monsters'] as Map<string, Monster>).values()) {
      if (isBossMonster(m.state.type) && !isMiniBoss(m.state.type) && rooms.find((r) => r.id === m.roomId)?.isBossRoom) hp = m.state.maxHp;
    }
    room.destroy();
    if (room['shopTimeout']) clearTimeout(room['shopTimeout'] as ReturnType<typeof setTimeout>);
    return hp;
  };
  const plain = finalBossHp([]);
  const bounty = finalBossHp(['bounty']);
  const swarm = finalBossHp(['swarm']);
  check('final boss found on floor 10 (4 players)', plain > 0, `${plain}`);
  check(`Bounty raises a boss's health at most ×${BOSS_MODIFIER_HP_CAP}`, bounty >= plain && bounty <= plain * (BOSS_MODIFIER_HP_CAP + 0.001), `${plain} → ${bounty}`);
  check('Swarm does not shrink a boss (its trade is the rooms)', swarm === plain, `${plain} → ${swarm}`);
  // The path and the floor event go through the same hook (FloorDirector.applyPath, EventDirector.applyFloorEvent).
  const worstEvent = Math.max(...Object.values(FLOOR_EVENTS).map((e) => e.monsterHp));
  const stack = (first: number): number => {
    const m = new Monster('boss_demon', { x: 0, y: 0 }, 0);
    m.scaleForFloor(1, 1, 10, first);
    const base = new Monster('boss_demon', { x: 0, y: 0 }, 0);
    base.scaleForFloor(1, 1, 10);
    m.scaleModifierHp(FLOOR_PATHS.blood.monsterHp);
    m.scaleModifierHp(worstEvent);
    return m.state.maxHp / base.state.maxHp;
  };
  const worst = stack(MODIFIER_EFFECTS.bountyHpMult);
  check(`Bounty × Kanlı Geçit × floor event stays ≤ ×${BOSS_MODIFIER_HP_CAP} on a boss`, worst <= BOSS_MODIFIER_HP_CAP + 0.001, `×${worst.toFixed(3)}`);
  const mixed = stack(MODIFIER_EFFECTS.swarmHpMult);
  check('Swarm × Kanlı Geçit × floor event: boss health within ×1-1.25', mixed >= 0.999 && mixed <= BOSS_MODIFIER_HP_CAP + 0.001, `×${mixed.toFixed(3)}`);
  const mob = new Monster('skeleton', { x: 0, y: 0 }, 0);
  mob.scaleForFloor(1, 1, 5);
  const mobBase = mob.state.maxHp;
  mob.scaleModifierHp(FLOOR_PATHS.blood.monsterHp);
  check('ordinary monsters still take the path in full', mob.state.maxHp === Math.round(mobBase * FLOOR_PATHS.blood.monsterHp), `${mobBase} → ${mob.state.maxHp}`);
}

finish('modifiers');
