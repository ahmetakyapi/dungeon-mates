/**
 * Content checks — sunucusuz. Covers the gameplay content pack end to end:
 * difficulty tiers, the five behaviour monsters, elite affixes, shrine / arena /
 * champion rooms, status combos, and run statistics.
 *
 * Data checks read shared/ directly; behaviour checks drive the real Monster,
 * DungeonGenerator and GameRoom classes with a recording stand-in for Socket.IO.
 *
 *   npx tsx scripts/content-check.ts
 */
import type { Server, Socket } from 'socket.io';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { GameRoom } from '../server/GameRoom';
import { Monster } from '../server/entities/Monster';
import { DungeonGenerator } from '../server/dungeon/DungeonGenerator';
import {
  MONSTER_STATS, ATTACK_PROFILES, MONSTER_NAMES, MONSTER_POOL_BY_FLOOR, MONSTER_PROJECTILES,
  MONSTER_BEHAVIOR, RANGED_MONSTERS, firstSpawnFloor, isBossMonster, canBeElite,
  TELEGRAPH_NONE, TELEGRAPH_CIRCLE,
  DIFFICULTIES, DIFFICULTY_ORDER, isDifficultyId, ELITE_CHANCE_CAP,
  ELITE_AFFIXES, ELITE_AFFIX_POOL, eliteAffixPoolSize, CHAMPION_TITLES,
  BLESSINGS, BLESSING_IDS, BLESSING_OFFER_SIZE, rollBlessingOffer, applyBlessing, createBlessingMods, isBlessingId,
  ROOM_CATEGORY_INFO, ARENA_WAVES, WELL_TUNING, WELL_OUTCOME_INFO, rollWellOutcome, minPlainCombatRooms,
  STATUS_COMBOS, COMBAT_LABELS, SHATTER_CHILLED_MULT,
  computeRunAwards,
  SUMMON_ONLY_MONSTERS, MONSTER_ROLE, composePack, TELEGRAPH_LINE, dangerContains, DANGER_CIRCLE, DANGER_LINE,
  MINI_BOSS_BY_FLOOR, isMiniBoss, bossLore, BOSS_LAST_STAND_LINES,
  type MonsterType, type TileType, type DungeonRoom, type PlayerRunStats, type RunSummary, type RoomCategory,
  LAST_STAND_TICKS, isHeavyTell,
} from '../shared/types';

import { check, section, finish } from './lib/check';

const ALL_TYPES = Object.keys(MONSTER_STATS) as MonsterType[];
const NEW_TYPES: MonsterType[] = ['bomber', 'bone_mage', 'shield_bearer', 'frost_spirit', 'fire_imp'];
const openFloor = (size = 40): TileType[][] =>
  Array.from({ length: size }, () => Array.from({ length: size }, () => 'floor' as TileType));
const target = (x: number, y: number, id = 'p1') => ({ id, position: { x, y }, alive: true });

// ---------------------------------------------------------------------------
section('Monster catalogue');
{
  for (const type of ALL_TYPES) {
    const stats = MONSTER_STATS[type];
    const profile = ATTACK_PROFILES[type];
    const problems: string[] = [];
    if (!(stats.hp > 0 && stats.attack > 0 && stats.speed > 0 && stats.xp > 0 && stats.size > 0)) problems.push('stats');
    if (!profile || profile.windupTicks < 1 || profile.range <= 0) problems.push('attack profile');
    if (!MONSTER_NAMES[type]?.name) problems.push('name');
    if (!isBossMonster(type) && !SUMMON_ONLY_MONSTERS.has(type) && firstSpawnFloor(type) === 0) problems.push('no spawn floor');
    if (RANGED_MONSTERS.has(type) && !MONSTER_PROJECTILES[type]) problems.push('no projectile');
    check(`${type} is complete`, problems.length === 0, problems.join(', '));
  }
  // One name per boss: the health bar (monster-names) and the story (lore) agree.
  const misnamed = ALL_TYPES.filter((t) => isBossMonster(t) && (!bossLore(t) || bossLore(t)?.name !== MONSTER_NAMES[t].name));
  check('every boss has lore and the same name in lore and on the bar', misnamed.length === 0, misnamed.join(', '));
  check('every boss has an intro, a fall line and a last stand', ALL_TYPES.filter(isBossMonster).every((t) => {
    const l = bossLore(t);
    return !!l && l.intro.length > 0 && l.fall.length > 0 && !!BOSS_LAST_STAND_LINES[t];
  }));
  check('five new monster types exist', NEW_TYPES.every((t) => ALL_TYPES.includes(t)));
  const acts = NEW_TYPES.map((t) => {
    const f = firstSpawnFloor(t);
    return f <= 4 ? 1 : f <= 7 ? 2 : 3;
  });
  check('new monsters are spread over all three acts', new Set(acts).size === 3, acts.join(','));
  check('floor 1 stays the tutorial floor', MONSTER_POOL_BY_FLOOR[1].every((e) => !NEW_TYPES.includes(e.type)));
  for (let floor = 1; floor <= 10; floor++) {
    const pool = MONSTER_POOL_BY_FLOOR[floor];
    check(`floor ${floor} has a pool with an elite candidate`, !!pool && pool.length > 0 && pool.some((e) => canBeElite(e.type)));
  }
  check('bomber can never be an elite', !canBeElite('bomber'));
  // Dodgeable: every new attack has a visible telegraph and a real windup.
  for (const type of NEW_TYPES) {
    const p = ATTACK_PROFILES[type];
    check(`${type} attack is telegraphed (≥0.4s windup)`, p.telegraph !== TELEGRAPH_NONE && p.windupTicks >= 8, `${p.windupTicks} ticks`);
  }
}

// ---------------------------------------------------------------------------
section('Monster behaviour');
{
  // Bomber: telegraphed circle, hits only who stays, and dies with the blast.
  const tiles = openFloor();
  const run = (flee: boolean, killDuringFuse = false) => {
    const m = new Monster('bomber', { x: 10, y: 10 }, 0);
    const players = [target(11, 10)];
    let hits = 0; let sawCircle = false; let fuseTicks = 0;
    for (let i = 0; i < 80 && m.state.alive; i++) {
      if (m.pendingAoe) {
        fuseTicks++;
        if (flee) players[0].position.x = 20;
        if (killDuringFuse) m.takeDamage(100000, 'normal', 'physical', 'p1');
      }
      m.update(players, tiles);
      if (m.state.telegraphKind === TELEGRAPH_CIRCLE) sawCircle = true;
      hits += m.aoeHits.length;
    }
    return { hits, sawCircle, fuseTicks, dead: !m.state.alive, selfDestructed: m.selfDestructed };
  };
  const stay = run(false);
  check('bomber shows a circle telegraph', stay.sawCircle);
  check('bomber fuse is a real windup', stay.fuseTicks >= ATTACK_PROFILES.bomber.windupTicks - 1, `${stay.fuseTicks} ticks`);
  check('bomber hits a player who stays', stay.hits === 1, String(stay.hits));
  check('bomber dies with its own blast', stay.dead && stay.selfDestructed);
  check('bomber misses a player who leaves the circle', run(true).hits === 0);
  const killed = run(false, true);
  check('a bomber killed during the fuse never explodes', killed.hits === 0 && !killed.selfDestructed);
}
{
  // Bone mage: raises after a cast, and the cast can be broken.
  const tiles = openFloor();
  const m = new Monster('bone_mage', { x: 10, y: 10 }, 0);
  const players = [target(15, 10)];
  let castSeen = 0; let summoned = 0; let shots = 0;
  for (let i = 0; i < 400; i++) {
    m.update(players, tiles);
    if (m.raiseCastTicks > 0) castSeen++;
    if (m.shouldSummon) { summoned++; m.raisedAlive++; }
    if (m.pendingProjectile) shots++;
  }
  check('bone mage fires bone bolts', shots > 0, String(shots));
  check('bone mage channels a visible raise cast', castSeen >= MONSTER_BEHAVIOR.bone_mage.raiseCastTicks - 1, String(castSeen));
  check('bone mage raises skeletons, capped', summoned === MONSTER_BEHAVIOR.bone_mage.maxRaised, String(summoned));

  const m2 = new Monster('bone_mage', { x: 10, y: 10 }, 0);
  let raised2 = 0; let interrupted = false;
  for (let i = 0; i < 200; i++) {
    m2.update(players, tiles);
    if (m2.raiseCastTicks > 0 && !interrupted) {
      m2.takeDamage(60, 'normal', 'physical', 'p1');
      interrupted = m2.raiseCastTicks === 0;
      break;
    }
    if (m2.shouldSummon) raised2++;
  }
  check('damage breaks the raise cast', interrupted && raised2 === 0 && m2.state.staggerTicks > 0);
}
{
  // Shield bearer: blocks the front, not the back, not while recovering.
  const hit = (fromX: number, phase: 'idle' | 'recovery' = 'idle') => {
    const m = new Monster('shield_bearer', { x: 10, y: 10 }, 0);
    m.faceAngle = 0; // facing +x
    m.state.attackPhase = phase;
    const dealt = m.takeDamage(100, 'normal', 'physical', 'p1', { hitFrom: { x: fromX, y: 10 } });
    return { dealt, blocked: m.lastBlocked };
  };
  const front = hit(12);
  const back = hit(8);
  const recovering = hit(12, 'recovery');
  check('shield bearer blocks a frontal hit', front.blocked && front.dealt < back.dealt * 0.4, `${front.dealt} vs ${back.dealt}`);
  check('shield bearer takes full damage from behind', !back.blocked);
  check('shield drops during its recovery', !recovering.blocked && recovering.dealt === back.dealt);

  // It turns slowly enough to be flanked: a target behind it is not attacked at once.
  const tiles = openFloor();
  const m = new Monster('shield_bearer', { x: 10, y: 10 }, 0);
  m.faceAngle = 0;
  const behind = [target(8.8, 10)];
  m.update(behind, tiles);
  check('shield bearer does not swing at someone behind it', m.state.attackPhase === 'idle');
  let turned = 0;
  for (let i = 0; i < 80 && m.state.attackPhase === 'idle'; i++) { m.update(behind, tiles); turned++; }
  check('…but turns to face them and then attacks', m.state.attackPhase !== 'idle' && turned > 10, `${turned} ticks`);
}
{
  // Frost spirit: keeps moving around its target, fires, and its bolt is a frost bolt.
  const tiles = openFloor();
  const m = new Monster('frost_spirit', { x: 20, y: 15 }, 0);
  const players = [target(20, 20)];
  const angles: number[] = []; let shots = 0; let minDist = Infinity;
  for (let i = 0; i < 300; i++) {
    m.update(players, tiles);
    const dx = m.state.position.x - 20; const dy = m.state.position.y - 20;
    angles.push(Math.atan2(dy, dx));
    minDist = Math.min(minDist, Math.hypot(dx, dy));
    if (m.pendingProjectile) shots++;
  }
  const sweep = Math.max(...angles) - Math.min(...angles);
  check('frost spirit circles its target', sweep > 1.0, `${sweep.toFixed(2)} rad`);
  check('frost spirit keeps its distance', minDist > 2.5, minDist.toFixed(2));
  check('frost spirit fires', shots > 0, String(shots));
  check('frost bolt slows (config)', MONSTER_PROJECTILES.frost_spirit === 'frost_bolt' && MONSTER_BEHAVIOR.frost_spirit.slowMult < 1);
}
{
  // Fire imp: blinks (untargetable only while mid-blink), then winds up a shot.
  const tiles = openFloor();
  const m = new Monster('fire_imp', { x: 20, y: 14 }, 0);
  const players = [target(20, 20)];
  let blinks = 0; let shots = 0; let phasedTicks = 0; let immune = false; let prev = { ...m.state.position };
  let shotWhilePhased = 0;
  for (let i = 0; i < 400; i++) {
    m.update(players, tiles);
    const jump = Math.hypot(m.state.position.x - prev.x, m.state.position.y - prev.y);
    if (jump > 1.5) blinks++;
    prev = { ...m.state.position };
    if (m.isPhased()) {
      phasedTicks++;
      if (!immune) immune = m.takeDamage(50, 'normal', 'physical', 'p1') === 0;
      if (m.pendingProjectile) shotWhilePhased++;
    }
    if (m.pendingProjectile) shots++;
  }
  check('fire imp blinks', blinks >= 2, String(blinks));
  check('fire imp is untargetable only mid-blink', immune && phasedTicks > 0 && phasedTicks < 120, String(phasedTicks));
  check('fire imp throws fireballs between blinks', shots > 0 && shotWhilePhased === 0, String(shots));
}

// ---------------------------------------------------------------------------
section('Difficulty');
{
  // [heavy-tell] The heavy look follows the server's heavy-hit weight: long melee, the aimed shot, bosses; not chips, casters or the fuse.
  const heavy = (Object.keys(ATTACK_PROFILES) as MonsterType[]).filter((t) => isHeavyTell(t));
  check('[heavy-tell] heavy tells: long melee, aimed shot and bosses',
    ['minotaur', 'crystal_golem', 'dark_knight', 'chain_jailer', 'deep_ranger', 'boss_demon'].every((t) => isHeavyTell(t)), heavy.join());
  check('[heavy-tell] chips, casters and the bomber fuse stay plain',
    ['skeleton', 'goblin', 'rat', 'cursed_skull', 'evoker', 'bomber', 'naga'].every((t) => !isHeavyTell(t)));
  check('four tiers', DIFFICULTY_ORDER.length === 4 && DIFFICULTY_ORDER.every((id) => !!DIFFICULTIES[id]));
  check('tier names', DIFFICULTY_ORDER.map((id) => DIFFICULTIES[id].name).join() === 'Kolay,Normal,Zor,Kâbus');
  const rising = (key: 'monsterHp' | 'monsterDamage' | 'eliteChance' | 'gold' | 'xp' | 'shardMult') =>
    DIFFICULTY_ORDER.every((id, i) => i === 0 || DIFFICULTIES[id][key] > DIFFICULTIES[DIFFICULTY_ORDER[i - 1]][key]);
  for (const key of ['monsterHp', 'monsterDamage', 'eliteChance', 'gold', 'xp', 'shardMult'] as const) {
    check(`${key} rises with every tier`, rising(key));
  }
  check('normal is the neutral tier', DIFFICULTIES.normal.monsterHp === 1 && DIFFICULTIES.normal.gold === 1 && DIFFICULTIES.normal.xp === 1);
  check('solo lives never rise with difficulty', DIFFICULTY_ORDER.every((id, i) => i === 0 || DIFFICULTIES[id].soloLives <= DIFFICULTIES[DIFFICULTY_ORDER[i - 1]].soloLives));
  check('every tier has a description', DIFFICULTY_ORDER.every((id) => DIFFICULTIES[id].description.length > 10));
  check('validator accepts only known ids', isDifficultyId('nightmare') && !isDifficultyId('godmode') && !isDifficultyId(3) && !isDifficultyId('constructor'));
  check('elite chance cap is sane', ELITE_CHANCE_CAP > 0.6 && ELITE_CHANCE_CAP < 1);
}

// --- Socket.IO stand-in shared by the GameRoom checks ---
const broadcasts: Array<{ event: string; data: unknown }> = [];
const io: Server = Object.assign(Object.create(null), {
  // Arrays are copied: GameRoom reuses its damage batch array after emitting.
  to: () => ({ emit: (event: string, data: unknown) => { broadcasts.push({ event, data: Array.isArray(data) ? data.slice() : data }); } }),
});
const socket = (id: string): Socket => Object.assign(Object.create(null), { id, emit: () => {}, join: () => {} });
const lastEvent = <T>(event: string): T | undefined => {
  for (let i = broadcasts.length - 1; i >= 0; i--) if (broadcasts[i].event === event) return broadcasts[i].data as T;
  return undefined;
};

/** A solo run already in `playing`, on the requested floor. */
function soloRun(difficulty: 'easy' | 'normal' | 'hard' | 'nightmare' = 'normal', playerClass: 'warrior' | 'mage' = 'warrior') {
  const room = new GameRoom(io, 'TEST', () => {});
  room.isSolo = true;
  room.addPlayer(socket('s'), 'Tek');
  room.skipToClassSelect();
  room.handleSetDifficulty('s', difficulty);
  room.handleClassSelect('s', playerClass);
  room.handleReady('s');
  return room;
}
/** A three-hero party (the well and other budget rooms are rare on small solo floors). */
function partyRun() {
  const room = new GameRoom(io, 'TEST', () => {});
  for (const id of ['s', 't', 'u']) room.addPlayer(socket(id), id);
  room.skipToClassSelect();
  room.handleSetDifficulty('s', 'normal');
  for (const id of ['s', 't', 'u']) { room.handleClassSelect(id, 'warrior'); room.handleReady(id); }
  return room;
}
/** Regenerate until the floor contains a room of `category` (or give up). */
function floorWith(room: GameRoom, floor: number, category: RoomCategory): DungeonRoom | null {
  for (let i = 0; i < 300; i++) {
    room['currentFloor'] = floor;
    room['generateFloor'](floor);
    const found = room['rooms'].find((r) => r.category === category);
    if (found) return found;
  }
  return null;
}
const standAt = (room: GameRoom, id: string, x: number, y: number) => {
  const p = room['players'].get(id)!;
  p.state.position.x = x; p.state.position.y = y;
  return p;
};
const tick = (room: GameRoom, n = 1) => { for (let i = 0; i < n; i++) room['gameTick'](); };
const interact = (room: GameRoom, id: string) => { room.handleInteract(id); tick(room); };

{
  const room = new GameRoom(io, 'DIFF', () => {});
  room.addPlayer(socket('a'), 'Ali');
  room.addPlayer(socket('b'), 'Veli');
  check('room starts on Normal with the first player as host', room.getDifficulty() === 'normal' && room.getHostId() === 'a');
  check('a guest cannot change difficulty', !room.handleSetDifficulty('b', 'hard') && room.getDifficulty() === 'normal');
  broadcasts.length = 0;
  check('the host can', room.handleSetDifficulty('a', 'hard') && room.getDifficulty() === 'hard');
  check('the change is broadcast to the room', lastEvent<{ difficulty: string }>('room:difficulty')?.difficulty === 'hard');
  room.removePlayer('a');
  check('host passes on when the host leaves', room.getHostId() === 'b');
  room.addPlayer(socket('c'), 'Ayşe');
  room.startClassSelect('b');
  for (const id of ['b', 'c']) { room.handleClassSelect(id, 'warrior'); room.handleReady(id); }
  check('difficulty is locked once the run starts', room.getPhase() === 'playing' && !room.handleSetDifficulty('b', 'easy'));
  room.destroy();

  const hp = (d: 'easy' | 'normal' | 'hard' | 'nightmare') => {
    const r = soloRun(d);
    const mult = r['monsterHpMult'];
    const dmg = r['monsterDamageMult']();
    const lives = r['players'].get('s')!.getSoloDeathsRemaining();
    r.destroy();
    return { mult, dmg, lives };
  };
  const easy = hp('easy'); const normal = hp('normal'); const night = hp('nightmare');
  check('monster HP multiplier is applied', easy.mult < normal.mult && normal.mult < night.mult, `${easy.mult} / ${normal.mult} / ${night.mult}`);
  check('monster damage multiplier is applied', easy.dmg < normal.dmg && normal.dmg < night.dmg);
  check('solo lives follow the tier', easy.lives === DIFFICULTIES.easy.soloLives && night.lives === DIFFICULTIES.nightmare.soloLives, `${easy.lives} / ${night.lives}`);
  const state = (() => { const r = soloRun('hard'); broadcasts.length = 0; tick(r); const s = lastEvent<{ difficulty: string; hostId: string }>('game:state'); r.destroy(); return s; })();
  check('game state carries the tier', state?.difficulty === 'hard' && state.hostId === 's');
}

// ---------------------------------------------------------------------------
section('Elite affixes');
{
  check('three new affixes are defined', (['frost_aura', 'splitting', 'shielded'] as const).every((a) => !!ELITE_AFFIXES[a] && ELITE_AFFIX_POOL.includes(a)));
  check('every affix has a marker colour, name and champion title', ELITE_AFFIX_POOL.every((a) => !!ELITE_AFFIXES[a].color && !!ELITE_AFFIXES[a].name && !!CHAMPION_TITLES[a]));
  check('affix pool grows with depth', eliteAffixPoolSize(1) < eliteAffixPoolSize(4) && eliteAffixPoolSize(4) < eliteAffixPoolSize(8) && eliteAffixPoolSize(8) === ELITE_AFFIX_POOL.length);

  // Shielded: the barrier soaks hits, breaks, and comes back.
  const forced = (affix: 'shielded' | 'splitting' | 'frost_aura', floor = 8) => {
    for (let i = 0; i < 500; i++) {
      const m = new Monster('skeleton', { x: 10, y: 10 }, 0);
      m.makeElite(floor);
      if (m.state.eliteAffix === affix) return m;
    }
    throw new Error(`could not roll ${affix}`);
  };
  const tiles = openFloor();
  const far = [target(30, 30)];
  const shielded = forced('shielded');
  for (let i = 0; i < 60; i++) shielded.update(far, tiles);
  check('shielded elite raises a barrier', shielded.barrierHp > 0 && shielded.getState().shieldActive);
  const hpBefore = shielded.state.hp;
  const dealt = shielded.takeDamage(20, 'normal', 'physical', 'p1');
  check('barrier absorbs the hit', dealt === 0 && shielded.state.hp === hpBefore && shielded.lastAbsorbed);
  shielded.takeDamage(100000, 'normal', 'physical', 'p1');
  check('a big enough hit breaks it and bleeds through', shielded.barrierHp === 0);
  const s2 = forced('shielded');
  for (let i = 0; i < 60; i++) s2.update(far, tiles);
  const barrier = s2.barrierHp;
  // Chip it down exactly, then wait for the recharge.
  while (s2.barrierHp > 0) s2.takeDamage(8, 'normal', 'physical', 'p1');
  let recharge = 0;
  while (s2.barrierHp === 0 && recharge < 400) { s2.update(far, tiles); recharge++; }
  check('barrier recharges after a while', s2.barrierHp === barrier && recharge > 60, `${recharge} ticks`);

  // Champion: named, two different affixes.
  let ok = true; let sample = '';
  for (let i = 0; i < 50; i++) {
    const c = new Monster('goblin', { x: 5, y: 5 }, 0);
    c.makeChampion(6);
    sample = `${c.state.championName} [${c.state.eliteAffix}+${c.state.eliteAffix2}]`;
    if (!c.state.championName || !c.state.eliteAffix || !c.state.eliteAffix2 || c.state.eliteAffix === c.state.eliteAffix2) ok = false;
  }
  check('champions carry a name and two distinct affixes', ok, sample);

  // Splitting + frost aura need the room.
  const room = soloRun();
  const player = room['players'].get('s')!;
  const anyRoom = room['rooms'].find((r) => !r.isStartRoom)!;
  const splitter = forced('splitting');
  splitter.roomId = anyRoom.id;
  room['monsters'].set(splitter.state.id, splitter);
  anyRoom.monsterIds.push(splitter.state.id);
  const before = room['monsters'].size;
  splitter.takeDamage(1e9, 'normal', 'physical', 's');
  room['handleMonsterKilled'](splitter, 's');
  const pieces = [...room['monsters'].values()].slice(before);
  check('splitting elite splits into two plain copies', pieces.length === 2 && pieces.every((p) => p.state.type === 'skeleton' && !p.state.isElite && p.state.hp < splitter.state.maxHp));
  check('the pieces keep the room uncleared', pieces.every((p) => anyRoom.monsterIds.includes(p.state.id)));
  room['handleMonsterKilled'](splitter, 's');
  check('a kill is only ever paid out once', room['monsters'].size === before + 2);

  const frosty = forced('frost_aura');
  room['monsters'].clear();
  for (const r of room['rooms']) r.monsterIds.length = 0;
  frosty.roomId = anyRoom.id;
  frosty.state.position = { x: player.state.position.x + 1.5, y: player.state.position.y };
  room['monsters'].set(frosty.state.id, frosty);
  tick(room, 2);
  check('frost aura slows a player inside the ring', player.getState().slowed);
  room.destroy();
}

// ---------------------------------------------------------------------------
section('Blessings');
{
  check('at least nine blessings, some of them double-edged', BLESSING_IDS.length >= 9 && BLESSING_IDS.some((id) => BLESSINGS[id].kind === 'pact'));
  const base = createBlessingMods();
  let valid = true;
  for (const id of BLESSING_IDS) {
    const def = BLESSINGS[id];
    const keys = Object.keys(def.mods);
    if (def.id !== id || !def.name || !def.description || keys.length === 0) valid = false;
    if (!keys.every((k) => k in base)) valid = false;
    // A pact must cost something; a boon must not.
    const m = createBlessingMods();
    applyBlessing(m, id);
    const hurts = m.damageTakenMult > 1 || m.maxHpMult < 1;
    if ((def.kind === 'pact') !== hurts) valid = false;
  }
  check('every blessing is well-formed and its kind matches its effect', valid);
  let offersOk = true;
  for (let floor = 1; floor <= 10; floor++) {
    for (let i = 0; i < 40; i++) {
      const offer = rollBlessingOffer(floor);
      if (offer.length !== BLESSING_OFFER_SIZE || new Set(offer).size !== offer.length) offersOk = false;
      if (!offer.some((id) => BLESSINGS[id].kind === 'boon')) offersOk = false;
      if (!offer.every((id) => BLESSINGS[id].minFloor <= floor)) offersOk = false;
    }
  }
  check('offers are three distinct, floor-legal blessings with a safe option', offersOk);
  const stacked = createBlessingMods();
  applyBlessing(stacked, 'might'); applyBlessing(stacked, 'glass_blade');
  check('multipliers compound, additions add', Math.abs(stacked.attackMult - 1.18 * 1.35) < 1e-9 && stacked.damageTakenMult === 1.2);
  check('validator accepts only known ids', isBlessingId('phoenix') && !isBlessingId('toString') && !isBlessingId(null));
}

// ---------------------------------------------------------------------------
section('Room types');
{
  const cats: RoomCategory[] = ['normal', 'boss', 'start', 'treasure', 'rest', 'trap', 'shrine', 'arena', 'champion', 'well'];
  check('every category has minimap info', cats.every((c) => !!ROOM_CATEGORY_INFO[c]?.name));
  check('new rooms have distinct minimap glyphs', new Set(['shrine', 'arena', 'champion', 'treasure', 'rest', 'trap', 'boss', 'well'].map((c) => ROOM_CATEGORY_INFO[c as RoomCategory].glyph)).size === 8);

  const seen: Record<string, number> = {};
  let floor1Special = 0; let championOnBossFloor = 0; let propBlocked = 0; let propGated = 0; let tooFewPlain = 0; let exitTaken = 0;
  const bossFloors = new Set([3, 5, 7, 8, 10]);
  for (let floor = 1; floor <= 10; floor++) {
    for (let i = 0; i < 60; i++) {
      const players = 1 + (i % 4);
      const d = new DungeonGenerator().generate(floor, players);
      let plain = 0; let combatCapable = 0;
      for (const r of d.rooms) {
        seen[r.category] = (seen[r.category] ?? 0) + 1;
        const isNew = r.category === 'shrine' || r.category === 'arena' || r.category === 'champion' || r.category === 'well';
        if (floor === 1 && isNew) floor1Special++;
        if (r.category === 'champion' && bossFloors.has(floor)) championOnBossFloor++;
        if (r.category === 'shrine' || r.category === 'arena' || r.category === 'well') {
          if (d.tiles[r.centerY][r.centerX] !== 'floor') propBlocked++;
          if (!r.cleared) propGated++;
        }
        if (isNew && d.tiles[r.centerY][r.centerX] === 'stairs') exitTaken++;
        if (r.category === 'normal') plain++;
        if (!r.isStartRoom && !r.isBossRoom) combatCapable++;
      }
      // One of the non-start rooms is the exit/boss room, which is never special.
      const exitRooms = bossFloors.has(floor) ? 0 : 1;
      const candidates = combatCapable - exitRooms;
      const need = Math.min(candidates, minPlainCombatRooms(candidates));
      if (plain - exitRooms < need) tooFewPlain++;
    }
  }
  check('shrines, arenas, wells and champion rooms all generate', (seen.shrine ?? 0) > 0 && (seen.arena ?? 0) > 0 && (seen.champion ?? 0) > 0 && (seen.well ?? 0) > 0, JSON.stringify(seen));
  check('the original special rooms still generate', (seen.treasure ?? 0) > 0 && (seen.rest ?? 0) > 0 && (seen.trap ?? 0) > 0);
  check('floor 1 has none of the new rooms', floor1Special === 0, String(floor1Special));
  check('champions never share a floor with a boss', championOnBossFloor === 0, String(championOnBossFloor));
  check('altar / brazier tile is always clear floor', propBlocked === 0, String(propBlocked));
  check('shrine and arena never gate the stairs', propGated === 0, String(propGated));
  check('a new room never takes the exit room', exitTaken === 0, String(exitTaken));
  check('plain combat rooms always survive the hand-out', tooFewPlain === 0, String(tooFewPlain));
}
{
  // Shrine: one touch offers everyone, each player picks their own.
  const room = new GameRoom(io, 'SHRN', () => {});
  room.addPlayer(socket('a'), 'Ali');
  room.addPlayer(socket('b'), 'Veli');
  room.startClassSelect('a');
  for (const id of ['a', 'b']) { room.handleClassSelect(id, 'warrior'); room.handleReady(id); }
  const shrine = floorWith(room, 4, 'shrine');
  check('a shrine room can be found', !!shrine);
  if (shrine) {
    check('shrine room has no monsters', shrine.monsterIds.length === 0 && shrine.cleared);
    const a = standAt(room, 'a', shrine.centerX + 0.5, shrine.centerY + 1.2);
    const b = room['players'].get('b')!;
    broadcasts.length = 0;
    interact(room, 'a');
    const st = lastEvent<{ blessingOffers: Record<string, string[]>; blessings: Record<string, string[]> }>('game:state')!;
    check('touching the altar offers three blessings to the whole party', st.blessingOffers.a?.length === 3 && st.blessingOffers.b?.length === 3 && st.blessingOffers.a.join() === st.blessingOffers.b.join());
    check('the shrine is spent', shrine.featureUsed === true);
    const offer = st.blessingOffers.a;
    const notOffered = BLESSING_IDS.find((id) => !offer.includes(id))!;
    check('a blessing that was not offered is refused', !room.handleSelectBlessing('a', notOffered));
    const atkBefore = a.state.attack; const hpBefore = a.state.maxHp;
    const pick = offer[0] as typeof BLESSING_IDS[number];
    check('a player takes one', room.handleSelectBlessing('a', pick));
    check('…and cannot take a second from the same shrine', !room.handleSelectBlessing('a', offer[1] as typeof BLESSING_IDS[number]));
    const mods = BLESSINGS[pick].mods;
    const statMoved = (mods.attackMult ? a.state.attack !== atkBefore : true) && (mods.maxHpMult ? a.state.maxHp !== hpBefore : true);
    check('the blessing changes the player', statMoved && a.blessingMods !== undefined, pick);
    tick(room);
    const st2 = lastEvent<{ blessingOffers: Record<string, string[]>; blessings: Record<string, string[]> }>('game:state')!;
    check('picks are per player', st2.blessings.a?.[0] === pick && !st2.blessingOffers.a && st2.blessingOffers.b?.length === 3 && !st2.blessings.b);
    check('the other player still chooses freely', room.handleSelectBlessing('b', offer[2] as typeof BLESSING_IDS[number]) && b.blessingMods !== undefined);
    interact(room, 'a');
    tick(room);
    check('a spent shrine cannot be used again', !lastEvent<{ blessingOffers: Record<string, string[]> }>('game:state')!.blessingOffers.a);
  }
  room.destroy();
}
{
  // [well] Dilek Kuyusu: gold in, a wish out; spent after WELL_TUNING.wishes.
  const room = partyRun();
  const well = floorWith(room, 4, 'well');
  check('a wishing well room can be found', !!well);
  if (well) {
    check('well room has no monsters and does not gate the floor', well.monsterIds.length === 0 && well.cleared);
    check('the well carries its price', (well.wellCost ?? 0) > 0, String(well.wellCost));
    const p = standAt(room, 's', well.centerX + 0.5, well.centerY + 1.2);
    p.state.gold = 0;
    broadcasts.length = 0;
    interact(room, 's');
    const poor = broadcasts.find((b) => b.event === 'game:floor_note' && (b.data as { well?: string }).well === 'poor');
    check('no gold: the well says so and takes nothing', !!poor && (well.wellWishes ?? 0) === 0 && !well.featureUsed);
    const cost = well.wellCost ?? 0;
    p.state.gold = cost * WELL_TUNING.wishes + 7;
    const outcomes: string[] = [];
    let paid = true;
    for (let i = 0; i < WELL_TUNING.wishes; i++) {
      broadcasts.length = 0;
      room['loot'].clear(); // the gold outcome scatters piles the hero would pick up mid-test
      const before = p.state.gold;
      interact(room, 's');
      const note = broadcasts.find((b) => b.event === 'game:floor_note');
      const out = (note?.data as { well?: string } | undefined)?.well ?? '?';
      outcomes.push(out);
      if (p.state.gold - before !== -cost) paid = false;
    }
    check('each wish costs the price', paid, `${p.state.gold} (${outcomes.join(',')})`);
    check('every wish is announced with its outcome', outcomes.every((o) => o in WELL_OUTCOME_INFO && o !== 'poor'), outcomes.join(','));
    check('the well runs dry after its wishes', well.featureUsed === true && well.wellWishes === WELL_TUNING.wishes);
    broadcasts.length = 0;
    interact(room, 's');
    check('a dry well grants no more wishes', well.wellWishes === WELL_TUNING.wishes && !broadcasts.some((x) => x.event === 'game:floor_note'));
  }
  {
    // Solo floors run out of room budget: off the boss floors the well takes the rest room's place.
    const solo = soloRun('normal');
    const w = floorWith(solo, 9, 'well');
    check('a solo floor can hold a wishing well (in the rest room\'s place)', !!w && !solo['rooms'].some((r) => r.category === 'rest'));
    solo.destroy();
  }
  // The outcome roll covers every result.
  const seenOut = new Set<string>();
  for (let i = 0; i < 200; i++) seenOut.add(rollWellOutcome(i / 200));
  check('every wish outcome can roll', seenOut.size === 5, [...seenOut].join(','));
  room.destroy();
}
{
  // Arena: optional, three escalating waves, guaranteed reward.
  const room = soloRun('normal');
  const arena = floorWith(room, 5, 'arena');
  check('an arena room can be found', !!arena);
  if (arena) {
    check('arena starts empty and does not gate the floor', arena.monsterIds.length === 0 && arena.cleared);
    const player = standAt(room, 's', arena.centerX + 0.5, arena.centerY + 1.2);
    player.grantImmunity(1e9);
    broadcasts.length = 0;
    interact(room, 's');
    check('lighting the brazier starts wave 1', arena.arenaWave === 1 && !arena.cleared && arena.monsterIds.length > 0);
    check('the wave is on a clock', (arena.arenaDeadlineTick ?? 0) > room['tick']);
    const sizes: number[] = [];
    const killAll = () => {
      for (const id of arena.monsterIds) {
        const m = room['monsters'].get(id);
        if (m && m.state.alive) { m.takeDamage(1e9, 'normal', 'physical', 's'); room['handleMonsterKilled'](m, 's'); }
      }
    };
    let waveStart = 0;
    for (let w = 1; w <= ARENA_WAVES; w++) {
      sizes.push(arena.monsterIds.length - waveStart);
      waveStart = arena.monsterIds.length;
      killAll();
      tick(room);
      // Splitting elites in the final wave leave pieces behind.
      for (let guard = 0; guard < 6 && !arena.cleared && arena.arenaWave === w; guard++) { killAll(); tick(room); }
    }
    check('three waves, each bigger than the last', sizes.length === 3 && sizes[0] < sizes[1] && sizes[1] < sizes[2], sizes.join(' → '));
    check('the arena completes', arena.cleared && arena.featureUsed === true);
    const loot = [...room['loot'].values()].filter((l) => Math.hypot(l.position.x - arena.centerX, l.position.y - arena.centerY) < 4);
    check('reward is guaranteed: attack boost and gold', loot.some((l) => l.type === 'damage_boost') && loot.filter((l) => l.type === 'gold').length >= 3);
    check('completion is announced', broadcasts.some((b) => b.event === 'game:arena_cleared'));
    interact(room, 's');
    check('a finished arena cannot be restarted', arena.cleared && arena.arenaWave === ARENA_WAVES);
  }
  // The clock: an unfinished wave gets the next one stacked on top.
  const arena2 = floorWith(room, 7, 'arena');
  if (arena2) {
    standAt(room, 's', arena2.centerX + 0.5, arena2.centerY + 1.2);
    interact(room, 's');
    const firstWave = arena2.monsterIds.length;
    room['tick'] = (arena2.arenaDeadlineTick ?? 0) - 1;
    for (const m of room['monsters'].values()) m.state.freezeTicks = 1e6; // hold them still
    tick(room, 2);
    check('running out the clock stacks the next wave', arena2.arenaWave === 2 && arena2.monsterIds.length > firstWave);
  }
  room.destroy();
}
{
  // Champion room.
  const room = soloRun('normal');
  // Floor 4 may hand the room to a Bekçi instead; keep rolling until it holds a champion.
  let champRoom = floorWith(room, 4, 'champion');
  for (let i = 0; i < 60 && champRoom && !champRoom.monsterIds.some((id) => room['monsters'].get(id)?.isChampion()); i++) {
    champRoom = floorWith(room, 4, 'champion');
  }
  check('a champion room can be found', !!champRoom);
  if (champRoom) {
    const mobs = champRoom.monsterIds.map((id) => room['monsters'].get(id)!);
    const champs = mobs.filter((m) => m.isChampion());
    check('exactly one champion with an escort', champs.length === 1 && mobs.length >= 3, `${mobs.length} monsters`);
    check('champion room must be cleared', !champRoom.cleared);
    check('champion is far tougher than its escort', champs[0].state.maxHp > Math.max(...mobs.filter((m) => !m.isChampion()).map((m) => m.state.maxHp)) * 2);
    const player = room['players'].get('s')!;
    player.grantImmunity(1e9);
    const xpBefore = player.state.xp;
    for (let guard = 0; guard < 8 && !champRoom.cleared; guard++) {
      for (const id of champRoom.monsterIds) {
        const m = room['monsters'].get(id);
        if (m && m.state.alive) { m.takeDamage(1e9, 'normal', 'physical', 's'); room['handleMonsterKilled'](m, 's'); }
      }
      tick(room);
    }
    check('champion room clears and pays out', champRoom.cleared && player.state.xp > xpBefore
      && [...room['loot'].values()].some((l) => l.type === 'damage_boost'));
  }
  room.destroy();
}

// ---------------------------------------------------------------------------
section('Status combos');
{
  check('combo labels are defined', !!STATUS_COMBOS.shatter.name && !!STATUS_COMBOS.detonate.name && !!COMBAT_LABELS.block.text);
  const plain = new Monster('skeleton', { x: 5, y: 5 }, 0);
  const baseline = plain.takeDamage(40, 'normal', 'physical', 'p1');

  const chilled = new Monster('skeleton', { x: 5, y: 5 }, 0);
  chilled.takeDamage(1, 'normal', 'ice', 'p2');
  check('ice chills', chilled.state.chillTicks > 0);
  const shattered = chilled.takeDamage(40, 'normal', 'physical', 'p1');
  check('a physical hit on a chilled target shatters', chilled.lastCombo === 'shatter' && shattered >= Math.floor(baseline * SHATTER_CHILLED_MULT) - 1, `${shattered} vs ${baseline}`);
  check('shatter consumes the chill', chilled.state.chillTicks === 0);
  chilled.takeDamage(40, 'normal', 'physical', 'p1');
  check('…so it cannot be repeated for free', chilled.lastCombo === null);

  const dot = new Monster('skeleton', { x: 5, y: 5 }, 0);
  dot.takeDamage(1, 'normal', 'ice', 'p2');
  dot.takeDamage(5, 'normal', 'physical');
  check('a damage-over-time tick never triggers a combo', dot.lastCombo === null && dot.state.chillTicks > 0);

  const frozen = new Monster('skeleton', { x: 5, y: 5 }, 0);
  frozen.takeDamage(1, 'normal', 'fire', 'p2');
  frozen.takeDamage(1, 'normal', 'ice', 'p2');
  check('ice on a burning target freezes it', frozen.lastCombo === 'freeze' && frozen.state.freezeTicks > 0);
  const big = frozen.takeDamage(40, 'normal', 'physical', 'p1');
  check('shattering a frozen target hits harder than a chilled one', frozen.lastCombo === 'shatter' && big > shattered, `${big} vs ${shattered}`);

  const resonant = new Monster('skeleton', { x: 5, y: 5 }, 0);
  resonant.takeDamage(1, 'normal', 'ice', 'p2');
  const boosted = resonant.takeDamage(40, 'normal', 'physical', 'p1', { comboMult: BLESSINGS.resonance.mods.comboDamageMult });
  check('Tepkime Ustası makes combos hit harder', boosted > shattered, `${boosted} vs ${shattered}`);

  // Detonate needs the room for its blast.
  const room = soloRun('normal', 'mage');
  const player = room['players'].get('s')!;
  room['monsters'].clear();
  const host = room['rooms'].find((r) => !r.isStartRoom)!;
  const spawn = (dx: number) => {
    const m = new Monster('goblin', { x: 20 + dx, y: 20 }, host.id);
    m.state.maxHp = 5000; m.state.hp = 5000;
    room['monsters'].set(m.state.id, m);
    return m;
  };
  const center = spawn(0); const near = spawn(1.2); const far = spawn(6); const chain = spawn(-1.3);
  center.takeDamage(1, 'normal', 'poison', 's');
  chain.takeDamage(1, 'normal', 'poison', 's');
  const hpNear = near.state.hp; const hpFar = far.state.hp;
  broadcasts.length = 0;
  const dealt = center.takeDamage(30, 'normal', 'fire', 's');
  const label = room['afterPlayerHit'](center, player, dealt);
  room['flushDamageBatch']();
  check('fire on a poisoned target detonates', label === 'detonate' && center.state.poisonTicks === 0);
  check('the blast hits neighbours, not distant monsters', near.state.hp < hpNear && far.state.hp === hpFar);
  check('a poisoned neighbour chains', chain.state.poisonTicks === 0);
  const batch = lastEvent<Array<{ label?: string }>>('game:damage_batch') ?? [];
  check('the chain is labelled for the client', batch.some((d) => d.label === 'detonate'));
  check('combos are counted for the run statistics', room['getRunData'](player).combos >= 2, String(room['getRunData'](player).combos));
  room.destroy();
}

// ---------------------------------------------------------------------------
section('Run statistics and awards');
{
  const mk = (over: Partial<PlayerRunStats>): PlayerRunStats => ({
    playerId: 'x', name: 'X', playerClass: 'warrior', level: 1, damageDealt: 0, damageTaken: 0, kills: 0, eliteKills: 0,
    healingDone: 0, revives: 0, goldCollected: 0, combosTriggered: 0, deaths: 1, blessings: [], secondaryUses: 0, ...over,
  });
  const party = [
    mk({ playerId: 'a', name: 'Ali', damageDealt: 9000, kills: 40, goldCollected: 120, damageTaken: 800 }),
    mk({ playerId: 'b', name: 'Veli', playerClass: 'healer', damageDealt: 2000, healingDone: 1500, revives: 2, goldCollected: 90 }),
    mk({ playerId: 'c', name: 'Ayşe', playerClass: 'archer', damageDealt: 7000, goldCollected: 400, combosTriggered: 6 }),
  ];
  const awards = computeRunAwards(party);
  const by = (id: string) => awards.find((a) => a.id === id)?.playerId;
  check('three or four awards for a party', awards.length >= 3 && awards.length <= 4, awards.map((a) => a.title).join(', '));
  check('En Çok Hasar goes to the top damage dealer', by('top_damage') === 'a');
  check('Koruyucu Melek goes to the reviver/healer', by('guardian_angel') === 'b');
  check('Hazine Avcısı goes to the richest', by('treasure_hunter') === 'c');
  check('an award nobody earned is not given', computeRunAwards([mk({ playerId: 'a' }), mk({ playerId: 'b' })]).length === 0);
  check('solo gets no comparison awards', computeRunAwards([party[0]]).every((a) => a.id === 'combo_master' || a.id === 'untouchable'));

  // The real payload: play a short co-op run into a defeat.
  const room = new GameRoom(io, 'STAT', () => {});
  room.addPlayer(socket('a'), 'Ali');
  room.addPlayer(socket('b'), 'Veli');
  room.handleSetDifficulty('a', 'hard');
  room.startClassSelect('a');
  room.handleClassSelect('a', 'warrior'); room.handleClassSelect('b', 'healer');
  room.handleReady('a'); room.handleReady('b');
  const a = room['players'].get('a')!; const b = room['players'].get('b')!;
  const victim = [...room['monsters'].values()][0];
  victim.takeDamage(1e9, 'normal', 'physical', 'a');
  room['handleMonsterKilled'](victim, 'a');
  a.state.totalDamageDealt += 321;
  room['queueDamage']('a', 55, 'b', { isHeal: true, damageType: 'holy' });
  room['queueDamage']('b', 10, 'b', { isHeal: true }); // passive regen: not counted
  a.takeDamage(40);
  // Down A, let B channel the revive.
  a.takeDamage(1e9);
  b.state.position = { x: a.state.position.x + 0.5, y: a.state.position.y };
  room['playerInputs'].get('b')!.interactHeld = true;
  for (let i = 0; i < 200 && !a.state.alive; i++) tick(room);
  room['playerInputs'].get('b')!.interactHeld = false;
  check('the revive lands', a.state.alive);
  broadcasts.length = 0;
  a['immunityTicks'] = 0; // the post-revive grace second
  a.takeDamage(1e9); b.takeDamage(1e9);
  for (let i = 0; i <= LAST_STAND_TICKS + 2 && room.getPhase() !== 'defeat'; i++) tick(room); // Son Direniş penceresi
  const summary = lastEvent<RunSummary>('game:run_summary');
  check('defeat sends a run summary', room.getPhase() === 'defeat' && !!summary && summary.outcome === 'defeat');
  if (summary) {
    const sa = summary.players.find((p) => p.playerId === 'a')!;
    const sb = summary.players.find((p) => p.playerId === 'b')!;
    check('summary carries the difficulty', summary.difficulty === 'hard');
    check('kills and damage are tracked per player', sa.kills === 1 && sa.damageDealt >= 321 && sb.kills === 0);
    check('damage taken is tracked', sa.damageTaken > 0 && sb.damageTaken > 0);
    check('healing counts abilities, not passive regen', sb.healingDone === 55, String(sb.healingDone));
    check('revives are tracked', sb.revives === 1, String(sb.revives));
    check('deaths are tracked', sa.deaths === 2 && sb.deaths === 1, `${sa.deaths}/${sb.deaths}`);
    check('awards are computed server-side', summary.awards.some((w) => w.id === 'guardian_angel' && w.playerId === 'b'), summary.awards.map((w) => w.id).join());
    check('the summary is sent exactly once', broadcasts.filter((x) => x.event === 'game:run_summary').length === 1);
  }
  room.destroy();
}
{
  // Anka Közü: one death undone, then spent.
  const room = soloRun('nightmare');
  const p = room['players'].get('s')!;
  applyBlessing(p.blessingMods, 'phoenix');
  p.takeDamage(1e9);
  room['handlePlayerDeath'](p);
  check('phoenix stands the player back up without spending a life', p.state.alive && p.getSoloDeathsRemaining() === DIFFICULTIES.nightmare.soloLives);
  p['immunityTicks'] = 0;
  p.takeDamage(1e9);
  room['handlePlayerDeath'](p);
  check('…but only once', !p.state.alive && p.blessingMods.phoenixCharges === 0);
  room.destroy();
}

// ===========================================================================
// Content pack 2 — eleven new regular monsters, two summon-only ones, ground
// dangers and the Bekçi mini-bosses. (Boss phases live in boss-check.ts.)
// ===========================================================================
const PACK2: MonsterType[] = [
  'plague_zombie', 'ghoul', 'cursed_skull', 'mimic', 'minotaur', 'deep_ranger',
  'naga', 'cultist', 'evoker', 'void_leech', 'chaos_spawn', 'chaos_mite',
];
const PACK2_BOSSES: MonsterType[] = ['boss_goblin_king', 'boss_hag', 'boss_spriggan', 'boss_cinder_dragon'];

section('Content pack 2 — catalogue');
{
  check('twelve new monster types and four new bosses exist', [...PACK2, ...PACK2_BOSSES].every((t) => ALL_TYPES.includes(t)));
  for (const t of [...PACK2, ...PACK2_BOSSES]) {
    const file = join(__dirname, '..', 'public', 'art', 'tokens', `mon_${t}.webp`);
    check(`${t} has a token on disk and a role`, existsSync(file) && !!MONSTER_ROLE[t], file);
  }
  const pooled = PACK2.filter((t) => !SUMMON_ONLY_MONSTERS.has(t));
  check('ten of them live in the floor pools; mimic and mite are summon-only', pooled.length === 10
    && pooled.every((t) => firstSpawnFloor(t) > 0) && firstSpawnFloor('mimic') === 0 && firstSpawnFloor('chaos_mite') === 0);
  const acts = [1, 2, 3].map((a) => pooled.filter((t) => { const f = firstSpawnFloor(t); return (f <= 4 ? 1 : f <= 7 ? 2 : 3) === a; }).length);
  check('every act introduces at least two of them', acts.every((n) => n >= 2), acts.join('/'));
  check('floor 1 is untouched: rat, slime, bat', MONSTER_POOL_BY_FLOOR[1].map((e) => e.type).sort().join() === 'bat,rat,slime');
  check('nothing new arrives before floor 2, one at a time early on',
    MONSTER_POOL_BY_FLOOR[2].filter((e) => PACK2.includes(e.type)).length === 1);
  for (let floor = 2; floor <= 10; floor++) {
    const pool = MONSTER_POOL_BY_FLOOR[floor];
    const roles = new Set(pool.map((e) => MONSTER_ROLE[e.type]));
    check(`floor ${floor} pool can field a front line${floor >= 4 ? ' and a back line' : ''}`,
      roles.has('front') && (floor < 4 || roles.has('ranged') || roles.has('support')), [...roles].join());
  }
  // Mixed packs: support is capped and never left without a front line.
  let bad = 0; let mixed = 0; let total = 0;
  for (let floor = 4; floor <= 10; floor++) {
    for (let i = 0; i < 300; i++) {
      const pack = composePack(MONSTER_POOL_BY_FLOOR[floor], 5);
      const front = pack.filter((t) => MONSTER_ROLE[t] === 'front').length;
      const support = pack.filter((t) => MONSTER_ROLE[t] === 'support').length;
      const back = pack.filter((t) => MONSTER_ROLE[t] === 'ranged' || MONSTER_ROLE[t] === 'support').length;
      total++;
      if (support > 1 || (back > 0 && front === 0)) bad++;
      if (front > 0 && back > 0) mixed++;
    }
  }
  check('composed packs never break the rules (≤1 support, a front line for any back line)', bad === 0, `${bad}/${total}`);
  check('most rooms from floor 4 on are mixed packs', mixed / total > 0.6, `${Math.round(100 * mixed / total)}%`);
  check('support and summon-only types can never be elites',
    !canBeElite('cursed_skull') && !canBeElite('cultist') && !canBeElite('chaos_mite') && !canBeElite('mimic'));
  // Stat curve: nothing new on a floor out-hits what was already there by a mile.
  for (const t of pooled) {
    const f = firstSpawnFloor(t);
    const peers = MONSTER_POOL_BY_FLOOR[f].filter((e) => !PACK2.includes(e.type)).map((e) => MONSTER_STATS[e.type]);
    const maxHp = Math.max(...peers.map((x) => x.hp)); const maxAtk = Math.max(...peers.map((x) => x.attack));
    check(`${t} fits floor ${f}'s curve`, MONSTER_STATS[t].hp <= maxHp * 1.6 && MONSTER_STATS[t].attack <= maxAtk * 1.6,
      `hp ${MONSTER_STATS[t].hp}/${maxHp} atk ${MONSTER_STATS[t].attack}/${maxAtk}`);
  }
}

section('Content pack 2 — behaviour');
{
  // Minotor: a lane lights up, then he runs it. Sidestep and he hits the wall.
  const walled = openFloor();
  for (let y = 0; y < 40; y++) walled[y][17] = 'wall';
  const run = (sidestep: boolean) => {
    const m = new Monster('minotaur', { x: 10.5, y: 10.5 }, 0);
    m.abilityCd = 0;
    const players = [target(15.5, 10.5)];
    let laneTicks = 0; let hits = 0; let stunned = false; let charged = false;
    for (let i = 0; i < 120; i++) {
      m.update(players, walled);
      if (m.castTicks > 0 && m.state.telegraphKind === TELEGRAPH_LINE) { laneTicks++; if (sidestep) players[0].position.y = 14.5; }
      if (m.aiState === 'charge') charged = true;
      if (charged && m.state.staggerTicks > 0) stunned = true;
      hits += m.aoeHits.length;
      if (charged && m.abilityTicks === 0) break;
    }
    return { laneTicks, hits, stunned, x: m.state.position.x };
  };
  const stood = run(false); const dodged = run(true);
  check('minotaur shows its lane for the whole windup', stood.laneTicks >= MONSTER_BEHAVIOR.minotaur.chargeWindupTicks - 1, `${stood.laneTicks} ticks`);
  check('minotaur tramples a player who stays in the lane', stood.hits === 1, String(stood.hits));
  check('a sidestep avoids the charge', dodged.hits === 0, String(dodged.hits));
  check('…and he stuns himself on the wall', dodged.stunned && dodged.x > 15, `x=${dodged.x.toFixed(1)}`);
}
{
  // Derin Nişancı: a long aim that a hit, or cover, breaks.
  const cfg = MONSTER_BEHAVIOR.deep_ranger;
  const run = (mode: 'stand' | 'hit' | 'cover') => {
    const tiles = openFloor();
    const m = new Monster('deep_ranger', { x: 10.5, y: 10.5 }, 0);
    m.abilityCd = 0;
    const players = [target(16.5, 10.5)];
    let aim = 0; let shots = 0; let dmg = 0;
    for (let i = 0; i < 70; i++) {
      m.update(players, tiles);
      if (m.castTicks > 0 && m.state.telegraphKind === TELEGRAPH_LINE) {
        aim++;
        if (mode === 'hit' && aim === 5) m.takeDamage(cfg.aimPoise + 5, 'normal', 'physical', 'p1');
        if (mode === 'cover' && aim === 5) for (let y = 8; y < 14; y++) tiles[y][13] = 'wall';
      }
      if (m.pendingProjectile) { shots++; dmg = m.pendingProjectile.damage; m.pendingProjectile = null; }
    }
    return { aim, shots, dmg };
  };
  const stand = run('stand');
  check('deep ranger aims for over a second before firing', stand.aim >= cfg.aimTicks - 1 && cfg.aimTicks >= 24 && stand.shots === 1, `${stand.aim} ticks, ${stand.shots} shots`);
  check('the shot is worth dodging', stand.dmg >= MONSTER_STATS.deep_ranger.attack);
  check('hitting the ranger breaks the aim', run('hit').shots === 0);
  check('breaking line of sight breaks the aim', run('cover').shots === 0);
  check('the aim locks before release, so a late dodge works', cfg.lockTicks >= 6);
}
{
  // Şahmeran Kızı and the Çağırıcı put their threat on the ground, with time to leave.
  const tiles = openFloor();
  const naga = new Monster('naga', { x: 10.5, y: 10.5 }, 0);
  naga.abilityCd = 0;
  const players = [target(14.5, 10.5)];
  let pool: { armTicks: number; lingerTicks?: number; x: number } | null = null;
  for (let i = 0; i < 80 && !pool; i++) { naga.update(players, tiles); if (naga.dangerRequests.length > 0) pool = naga.dangerRequests[0]; }
  check('naga spits a venom pool where the player stood', !!pool && Math.abs(pool.x - 14.5) < 0.01 && pool.armTicks >= 10 && (pool.lingerTicks ?? 0) > 40,
    JSON.stringify(pool));

  const evoker = new Monster('evoker', { x: 10.5, y: 10.5 }, 0);
  evoker.abilityCd = 0;
  const party = [target(14.5, 10.5, 'a'), target(13.5, 13.5, 'b'), target(30, 30, 'far')];
  let pillars = 0; let minArm = 99; let castTicks = 0;
  for (let i = 0; i < 80 && pillars === 0; i++) {
    evoker.update(party, tiles);
    if (evoker.castTicks > 0) castTicks++;
    pillars = evoker.dangerRequests.length;
    for (const d of evoker.dangerRequests) minArm = Math.min(minArm, d.armTicks);
  }
  check('evoker raises a fire pillar under each player in range', pillars === 2, String(pillars));
  check('…after a visible cast, with time to step out', castTicks >= 8 && minArm >= 14, `cast ${castTicks}, arm ${minArm}`);
}
{
  // Hiçlik Sülüğü: tether, drain, and three ways out.
  const cfg = MONSTER_BEHAVIOR.void_leech;
  const run = (mode: 'stay' | 'walk' | 'hit') => {
    const tiles = openFloor();
    const m = new Monster('void_leech', { x: 10.5, y: 10.5 }, 0);
    m.abilityCd = 0;
    m.state.hp = Math.floor(m.state.maxHp * 0.5);
    const players = [target(14, 10.5)];
    let cast = 0; let drains = 0; let tethered = 0; let hpGain = 0;
    for (let i = 0; i < 160; i++) {
      const before = m.state.hp;
      m.update(players, tiles);
      if (m.castTicks > 0) cast++;
      if (m.tetherPlayerId) {
        tethered++;
        if (mode === 'walk' && tethered === 5) players[0].position.x = 10.5 + cfg.tetherBreakRange + 2;
        if (mode === 'hit' && tethered === 5) m.takeDamage(cfg.tetherPoise + 5, 'normal', 'physical', 'p1');
      }
      drains += m.manaDrains.length;
      if (mode === 'stay') hpGain += Math.max(0, m.state.hp - before);
    }
    return { cast, drains, tethered, hpGain, tetherId: m.getState().tetherId };
  };
  const stay = run('stay');
  check('void leech shows the tether while it casts', stay.cast >= cfg.tetherCastTicks - 1 && stay.cast >= 10, `${stay.cast} ticks`);
  check('a held tether drains mana and feeds the leech', stay.drains >= 5 && stay.hpGain > 0, `${stay.drains} drains, +${stay.hpGain} hp`);
  const walk = run('walk'); const hit = run('hit');
  check('walking out of range snaps the tether', walk.drains < stay.drains / 2, `${walk.drains} vs ${stay.drains}`);
  check('hitting the leech snaps the tether', hit.drains < stay.drains / 2, `${hit.drains} vs ${stay.drains}`);
}
{
  // Gulyabani: digs under the front line and comes up under the back line.
  const cfg = MONSTER_BEHAVIOR.ghoul;
  const tiles = openFloor();
  const m = new Monster('ghoul', { x: 10.5, y: 10.5 }, 0);
  m.abilityCd = 0;
  const players = [target(12, 10.5, 'tank'), target(16.5, 10.5, 'healer')];
  let hiddenTicks = 0; let warn: { x: number; armTicks: number; radius: number } | null = null; let stagger = 0; let untouchable = false;
  for (let i = 0; i < 120; i++) {
    m.update(players, tiles);
    if (m.hidden) { hiddenTicks++; if (m.isPhased() && m.getState().hidden) untouchable = true; }
    if (m.dangerRequests.length > 0 && !warn) warn = m.dangerRequests[0];
    if (warn && !m.hidden) { stagger = m.state.staggerTicks; break; }
  }
  check('ghoul burrows and cannot be hit underground', hiddenTicks >= cfg.digTicks && untouchable, `${hiddenTicks} ticks`);
  check('it surfaces under the far player, behind a warning circle', !!warn && Math.abs(warn.x - 16.5) < 0.01 && warn.armTicks >= 12
    && Math.abs(m.state.position.x - 16.5) < 0.01, JSON.stringify(warn));
  check('it is open to a counter-hit as it climbs out', stagger >= 8, String(stagger));
  // Alone with one player in melee there is nobody to dive: it just fights.
  const solo = new Monster('ghoul', { x: 10.5, y: 10.5 }, 0);
  solo.abilityCd = 0;
  let dived = false;
  for (let i = 0; i < 100; i++) { solo.update([target(11.5, 10.5)], tiles); if (solo.hidden) dived = true; }
  check('a ghoul already in melee does not burrow', !dived);
}
{
  // Kül Çırağı: wards its biggest ally; cut the ward by hitting the cultist.
  const cfg = MONSTER_BEHAVIOR.cultist;
  const tiles = openFloor();
  const cultist = new Monster('cultist', { x: 10.5, y: 10.5 }, 0);
  const brute = new Monster('minotaur', { x: 12.5, y: 10.5 }, 0);
  cultist.abilityCd = 0;
  cultist.supportTarget = brute;
  const players = [target(20, 10.5)];
  for (let i = 0; i < 5; i++) cultist.update(players, tiles);
  const st = cultist.getState();
  check('cultist channels a ward onto its ally', brute.wardTicks > 0 && st.tetherId === brute.state.id && st.casting === true && brute.getState().warded === true);
  const hpBefore = brute.state.hp;
  brute.takeDamage(100, 'normal', 'physical', 'p1');
  const warded = hpBefore - brute.state.hp;
  check('a warded monster shrugs off most of a hit', warded > 0 && warded <= 100 * cfg.wardDamageMult + 1, `${warded} of 100`);
  cultist.takeDamage(cfg.wardPoise * 3, 'normal', 'physical', 'p1');
  for (let i = 0; i < 6; i++) { cultist.update(players, tiles); brute.update(players, tiles); }
  check('hitting the cultist cuts the ward', !cultist.channeling && brute.wardTicks === 0 && cultist.getState().tetherId === undefined);
  const hp2 = brute.state.hp;
  brute.takeDamage(100, 'normal', 'physical', 'p1');
  check('…and the ally takes full damage again', hp2 - brute.state.hp > warded * 2, `${hp2 - brute.state.hp}`);
  check('the ward stays down for a while', cultist.abilityCd >= cfg.wardBreakCooldownTicks - 10, String(cultist.abilityCd));
}

section('Content pack 2 — the room (dangers, deaths, summons)');
{
  const room = soloRun('normal');
  const content = room['content'];
  const p = room['players'].get('s')!;
  const home = { x: p.state.position.x, y: p.state.position.y };
  const here = room['rooms'].find((r) => r.id === room['getRoomAtPosition'](home))!;
  const reset = () => { p['immunityTicks'] = 0; p.state.hp = p.state.maxHp; p.state.position.x = home.x; p.state.position.y = home.y; };
  const freezeAll = () => { for (const m of room['monsters'].values()) m.state.freezeTicks = 1e6; };

  // A circle: nothing during the arm time, one hit at the end, nothing if you left.
  reset();
  const d = content.spawnDanger({ kind: 'blast', shape: DANGER_CIRCLE, x: home.x, y: home.y, radius: 1.5, armTicks: 20, damage: 20 }, 'test')!;
  tick(room, 10);
  check('a danger zone is in the state packet while it arms', !!content.getDangersRecord()?.[d.id]);
  check('an arming zone does no damage', p.state.hp === p.state.maxHp && d.armLeft > 0 && d.armLeft < 20, `armLeft ${d.armLeft}`);
  tick(room, 12);
  check('it hits whoever is still inside when it closes', p.state.hp < p.state.maxHp, `${p.state.hp}/${p.state.maxHp}`);
  check('a zone without linger is gone after the hit', content.getDangerCount() === 0, String(content.getDangerCount()));
  reset();
  content.spawnDanger({ kind: 'blast', shape: DANGER_CIRCLE, x: home.x, y: home.y, radius: 1.5, armTicks: 20, damage: 20 }, 'test');
  tick(room, 10);
  p.state.position.x = home.x + 2.2;
  tick(room, 12);
  check('stepping out before it closes avoids it entirely', p.state.hp === p.state.maxHp);

  // A lane: same test the client draws.
  reset();
  const lane = content.spawnDanger({ kind: 'root', shape: DANGER_LINE, x: home.x - 3, y: home.y, radius: 0.6, dirX: 1, dirY: 0, length: 6, armTicks: 10, damage: 10, stunTicks: 10 }, 'test')!;
  check('lane geometry: inside along the lane, outside beside and beyond it',
    dangerContains(lane, home.x, home.y) && !dangerContains(lane, home.x, home.y + 1) && !dangerContains(lane, home.x + 4, home.y) && !dangerContains(lane, home.x - 3.5, home.y));
  tick(room, 12);
  check('a root lane hits and holds the player', p.state.hp < p.state.maxHp);

  // A lingering pool ticks while you stand in it and stops when you leave.
  reset();
  content.spawnDanger({ kind: 'venom', shape: DANGER_CIRCLE, x: home.x, y: home.y, radius: 1.5, armTicks: 5, lingerTicks: 80, damage: 0, tickDamage: 4, tickInterval: 10 }, 'test');
  tick(room, 40);
  const inPool = p.state.maxHp - p.state.hp;
  p.state.position.x = home.x + 3; p['immunityTicks'] = 0;
  const hpOut = p.state.hp;
  tick(room, 30);
  check('a lingering pool hurts over time, only while inside', inPool > 0 && p.state.hp >= hpOut, `${inPool} then ${hpOut - p.state.hp}`);
  tick(room, 40);
  check('the pool dries up', content.getDangerCount() === 0);

  // Vebalı Hortlak: the cloud is where it died.
  reset();
  const spawn = (type: MonsterType, dx: number, dy = 0) => room['createScaledMonster'](type, { x: home.x + dx, y: home.y + dy }, here);
  const zombie = spawn('plague_zombie', 0.5);
  zombie.takeDamage(1e9, 'normal', 'physical', 's'); room['handleMonsterKilled'](zombie, 's');
  const cloud = Object.values(content.getDangersRecord() ?? {}).find((z) => z.kind === 'plague');
  check('a plague zombie leaves a cloud where it falls', !!cloud && cloud.armLeft >= 10 && cloud.lingerTotal >= 60, JSON.stringify(cloud));
  p['immunityTicks'] = 0; p.state.hp = p.state.maxHp;
  tick(room, 50);
  check('standing in the cloud hurts; it gives a moment first', p.state.hp < p.state.maxHp);
  tick(room, 200);

  // Kaos Dölü: two mites; the mites do not split again.
  const before = room['monsters'].size;
  const spawnling = spawn('chaos_spawn', 1);
  spawnling.takeDamage(1e9, 'normal', 'physical', 's'); room['handleMonsterKilled'](spawnling, 's');
  const mites = [...room['monsters'].values()].filter((m) => m.state.type === 'chaos_mite' && m.state.alive);
  check('a chaos spawn bursts into two mites', mites.length === MONSTER_BEHAVIOR.chaos_spawn.splitCount && room['monsters'].size >= before + 2, String(mites.length));
  for (const m of mites) { m.takeDamage(1e9, 'normal', 'physical', 's'); room['handleMonsterKilled'](m, 's'); }
  check('mites are the end of the line', [...room['monsters'].values()].filter((m) => m.state.type === 'chaos_mite' && m.state.alive).length === 0);

  // Lanetli Kafatası: its ring makes the pack hit harder; kill it and that ends.
  freezeAll();
  const skull = spawn('cursed_skull', 1);
  const grunt = spawn('goblin', 2);
  const farGrunt = spawn('goblin', 1 + MONSTER_BEHAVIOR.cursed_skull.auraRadius + 3);
  for (const m of [skull, grunt, farGrunt]) m.state.freezeTicks = 1e6;
  tick(room, 8);
  check('monsters inside the skull\'s ring are empowered', grunt.empowerTicks > 0 && grunt.damageOutMult() > 1 && grunt.getState().empowered === true
    && skull.getState().auraRadius === MONSTER_BEHAVIOR.cursed_skull.auraRadius);
  check('…those outside it are not', farGrunt.empowerTicks === 0 && farGrunt.damageOutMult() === 1);
  skull.takeDamage(1e9, 'normal', 'physical', 's'); room['handleMonsterKilled'](skull, 's');
  grunt.state.freezeTicks = 0;
  tick(room, MONSTER_BEHAVIOR.cursed_skull.empowerTicks + 8);
  check('killing the skull ends the buff', grunt.empowerTicks === 0);

  // Kül Çırağı picks the biggest non-boss ally by itself.
  const cultist = spawn('cultist', -1);
  cultist.abilityCd = 0;
  const brute = spawn('minotaur', -2);
  brute.state.freezeTicks = 1e6;
  tick(room, 10);
  check('the director hands the cultist its biggest ally', cultist.supportTarget === brute && brute.wardTicks > 0, cultist.supportTarget?.state.id ?? 'none');
  for (const m of [cultist, brute, grunt, farGrunt]) { m.takeDamage(1e9, 'normal', 'physical', 's'); if (m.state.alive) { m.wardTicks = 0; m.takeDamage(1e9, 'normal', 'physical', 's'); } room['handleMonsterKilled'](m, 's'); }

  // Hiçlik Sülüğü through the room: mana first, then health.
  reset();
  const leech = spawn('void_leech', 1.5);
  leech.abilityCd = 0;
  p.state.mana = Math.min(p.state.maxMana, 12);
  const manaBefore = p.state.mana;
  tick(room, 90);
  check('the leech empties the mana bar…', p.state.mana < manaBefore, `${manaBefore} → ${p.state.mana}`);
  p.state.mana = 0; p['immunityTicks'] = 0;
  const hpDry = p.state.hp;
  for (let i = 0; i < 200; i++) { p.state.mana = 0; if (!leech.tetherPlayerId && leech.castTicks === 0) leech.abilityCd = 0; tick(room); }
  check('…and bites health once it is dry', p.state.hp < hpDry, `${hpDry} → ${p.state.hp}`);
  leech.takeDamage(1e9, 'normal', 'physical', 's'); room['handleMonsterKilled'](leech, 's');

  // Yutan: a chest that bites — with a warning.
  reset();
  const tx = Math.floor(home.x) + 2; const ty = Math.floor(home.y);
  const lootBefore = room['loot'].size;
  check('a chest can turn out to be a Yutan', content.onChestOpened(tx, ty, true));
  const mimic = [...room['monsters'].values()].find((m) => m.state.type === 'mimic' && m.state.alive);
  const bite = Object.values(content.getDangersRecord() ?? {}).find((z) => z.kind === 'blast');
  check('the mimic wakes behind a warning ring and cannot act until it closes',
    !!mimic && !!bite && bite.armLeft >= 10 && mimic.state.staggerTicks >= bite.armLeft - 1, `${bite?.armLeft} / ${mimic?.state.staggerTicks}`);
  if (mimic) {
    mimic.takeDamage(1e9, 'normal', 'physical', 's'); room['handleMonsterKilled'](mimic, 's');
    check('a dead mimic pays out more than the chest would have', room['loot'].size >= lootBefore + 2
      && [...room['loot'].values()].some((l) => l.type === 'gold' && l.value > 1), `${room['loot'].size - lootBefore}`);
  }
  // On floor 1 a chest is always just a chest.
  room['currentFloor'] = 1;
  let early = 0;
  for (let i = 0; i < 300; i++) if (content.onChestOpened(tx, ty)) early++;
  check('no mimics on floor 1', early === 0, String(early));
  room.destroy();
}
{
  // Every pooled type really spawns on real floors; summon-only types never do.
  const room = soloRun('normal');
  const seen = new Set<MonsterType>();
  const firstSeen = new Map<MonsterType, number>();
  let floor1Bad = 0;
  for (let floor = 1; floor <= 10; floor++) {
    for (let i = 0; i < 40; i++) {
      room['currentFloor'] = floor;
      room['generateFloor'](floor);
      for (const m of room['monsters'].values()) {
        seen.add(m.state.type);
        if (!firstSeen.has(m.state.type)) firstSeen.set(m.state.type, floor);
        if (floor === 1 && PACK2.includes(m.state.type)) floor1Bad++;
      }
    }
  }
  const pooled = PACK2.filter((t) => !SUMMON_ONLY_MONSTERS.has(t));
  check('all ten pooled newcomers spawn on generated floors', pooled.every((t) => seen.has(t)), pooled.filter((t) => !seen.has(t)).join());
  check('each first appears on its listed floor', pooled.every((t) => firstSeen.get(t) === firstSpawnFloor(t)),
    pooled.map((t) => `${t}:${firstSeen.get(t)}/${firstSpawnFloor(t)}`).join(' '));
  check('summon-only types are never placed by the generator', !seen.has('mimic') && !seen.has('chaos_mite'));
  check('floor 1 never rolls a newcomer or a Bekçi', floor1Bad === 0 && firstSeen.get('boss_goblin_king') !== 1);
  room.destroy();
}

section('Bekçi (mini-bosses)');
{
  const room = soloRun('normal');
  const findMini = (floor: number) => {
    for (let i = 0; i < 400; i++) {
      room['currentFloor'] = floor;
      room['generateFloor'](floor);
      const boss = [...room['monsters'].values()].find((m) => isMiniBoss(m.state.type));
      if (boss) return boss;
    }
    return null;
  };
  for (const [floorStr, type] of Object.entries(MINI_BOSS_BY_FLOOR)) {
    const floor = Number(floorStr);
    const boss = findMini(floor);
    check(`floor ${floor} can be guarded by ${bossLore(type)?.name}`, boss?.state.type === type, boss?.state.type ?? 'none');
    if (!boss) continue;
    const lair = room['rooms'].find((r) => r.id === boss.roomId)!;
    check(`…in the champion room, not a boss room, with at most a small escort`, lair.category === 'champion' && !lair.isBossRoom && lair.monsterIds.length <= 4,
      `${lair.category} ${lair.monsterIds.length}`);
  }
  // Frequency: floors with a champion room get a Bekçi most of the time, and the champion survives.
  let withRoom = 0; let mini = 0; let champ = 0;
  for (let i = 0; i < 200; i++) {
    room['currentFloor'] = 4;
    room['generateFloor'](4);
    const lair = room['rooms'].find((r) => r.category === 'champion');
    if (!lair) continue;
    withRoom++;
    const mobs = lair.monsterIds.map((id) => room['monsters'].get(id)!);
    if (mobs.some((m) => isMiniBoss(m.state.type))) mini++;
    if (mobs.some((m) => m.isChampion())) champ++;
  }
  console.log(`  floor 4: champion room on ${withRoom}/200 floors — Bekçi ${mini}, champion ${champ}`);
  check('the champion room is shared between Bekçi and champions', mini > champ && champ > 0 && mini + champ === withRoom, `${mini}/${champ}/${withRoom}`);

  // The fight itself: announced once, pays out, clears the room.
  const boss = findMini(2)!;
  const lair = room['rooms'].find((r) => r.id === boss.roomId)!;
  const p = standAt(room, 's', boss.state.position.x + 2, boss.state.position.y);
  p.grantImmunity(1e9);
  broadcasts.length = 0;
  tick(room, 30);
  const intro = broadcasts.filter((b) => b.event === 'game:boss_dialogue');
  check('a Bekçi introduces itself once when the party arrives', intro.length === 1, String(intro.length));
  check('the room stays in the exploring phase (no boss cinematic)', room['phase'] === 'playing', String(room['phase']));
  const lootBefore = room['loot'].size;
  for (let guard = 0; guard < 8 && !lair.cleared; guard++) {
    for (const id of lair.monsterIds) {
      const m = room['monsters'].get(id);
      if (m && m.state.alive) { m.takeDamage(1e9, 'normal', 'physical', 's'); room['handleMonsterKilled'](m, 's'); }
    }
    tick(room);
  }
  check('killing the Bekçi clears its room and pays out (gold, potion, boost)', lair.cleared && room['loot'].size >= lootBefore + 3
    && [...room['loot'].values()].some((l) => l.type === 'damage_boost'), `${room['loot'].size - lootBefore} loot`);
  room.destroy();
}
{
  // Party size reaches the monsters the room creates.
  const room = new GameRoom(io, 'PARTY', () => {});
  for (const id of ['a', 'b', 'c']) room.addPlayer(socket(id), id.toUpperCase());
  room.startClassSelect('a');
  for (const id of ['a', 'b', 'c']) { room.handleClassSelect(id, 'warrior'); room.handleReady(id); }
  let size = 0;
  for (const m of room['monsters'].values()) size = Math.max(size, m.partySize);
  check('monsters know the party size they were scaled for', size === 3, String(size));
  room.destroy();
}

finish('content');
