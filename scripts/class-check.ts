// Class completeness + balance checks. Server-less: drives Player and
// SkillEffects directly against a mock room.
//
//   npx tsx scripts/class-check.ts
//
// Asserts, for EVERY class in CLASS_ORDER:
//   - stats, role, ability cooldown and skill texts exist
//   - a full talent tree: three branches × levels 2-7, unique ids, and every
//     effect key is one Player actually reads
//   - basic attack, ability, second skill and ultimate execute without throwing
//   - the second skill enforces its cooldown and mana cost from the shared tables
// and that each second skill and class passive does what its text says.
import {
  ABILITY_MAX_COOLDOWNS,
  AIM_SHAPES,
  SKILL_GEO,
  CLASS_ORDER,
  CLASS_ROLES,
  CLASS_SKILLS,
  CLASS_STATS,
  DEF_K,
  PASSIVE_TUNING,
  PLAYER_BODY_RADIUS,
  SECONDARY_MANA_COSTS,
  SECONDARY_MAX_COOLDOWNS,
  SECONDARY_TUNING,
  TALENT_BRANCH_NAMES,
  TALENT_TREE,
  TICK_RATE,
  totalXpForLevel,
  type PlayerClass,
  type PlayerInput,
  type TalentBranch,
  type TileType,
} from '../shared/types';
import { Player, ROGUE_OPPORTUNITY_MULT } from '../server/entities/Player';
import { Monster } from '../server/entities/Monster';
import { Projectile } from '../server/entities/Projectile';
import { SkillEffects, type SkillHost } from '../server/SkillEffects';
import { validateChibi } from '../src/game/renderer/ChibiHero';
import { HERO_ACTION, TRAIL_BURST, TRAIL_FAST, heroPose, type HeroPoseKind } from '../src/game/renderer/HeroSprites';
import {
  CLASS_COSMETICS, COSMETICS, COSMETIC_IDS, cosmeticIndex, isCosmeticFor, isCosmeticId,
} from '../shared/cosmetics';
import { cosmeticRequirement, cosmeticUnlocked, emptyChallengeState, ACHIEVEMENTS } from '../shared/progression';

import { check, finish } from './lib/check';
const ok = (cond: boolean, label: string): void => { check(label, cond); };

const SIZE = 32;
const tiles: TileType[][] = Array.from({ length: SIZE }, (_, y) =>
  Array.from({ length: SIZE }, (_, x): TileType =>
    x === 0 || y === 0 || x === SIZE - 1 || y === SIZE - 1 ? 'wall' : 'floor'));

const BRANCHES: TalentBranch[] = ['branch_a', 'branch_b', 'branch_c'];
const KNOWN_EFFECTS = new Set([
  'maxHp', 'maxMana', 'attack', 'defense', 'speed', 'lifesteal', 'manaCostReduction',
  'abilityDamageBonus', 'shieldDmgReduction', 'thornsDamage', 'critChance', 'critMultiplier',
  'dodgeChance', 'manaRegen', 'hpRegen', 'fireInfusion', 'iceInfusion', 'poisonInfusion',
  'killRefund', 'auraBoost', 'ultimateCdr',
]);

const idleInput = (): PlayerInput => ({ dx: 0, dy: 0, attack: false, ability: false });

function makePlayer(cls: PlayerClass, level = 1): Player {
  const p = new Player(`p_${cls}`, cls, { x: 10, y: 10 });
  p.isSolo = true;
  p.selectClass(cls);
  if (level > 1) p.addXp(totalXpForLevel(level));
  return p;
}

type Room = {
  monsters: Map<string, Monster>;
  players: Map<string, Player>;
  skills: SkillEffects;
  hits: { monsterId: string; damage: number; type: string }[];
  heals: { id: string; amount: number }[];
};

function makeRoom(players: Player[]): Room {
  const monsters = new Map<string, Monster>();
  const playerMap = new Map<string, Player>();
  for (const p of players) playerMap.set(p.state.id, p);
  const hits: Room['hits'] = [];
  const heals: Room['heals'] = [];
  const host: SkillHost = {
    monsters,
    players: playerMap,
    findPlayer: (id) => playerMap.get(id),
    hitMonster: (monsterId, monster, rawDamage, owner, ownerId, opts) => {
      let dmg = rawDamage;
      if (owner && opts.canCrit) {
        dmg = Math.floor(dmg * owner.getOpportunityMult(monster.state.attackPhase, monster.state.staggerTicks));
      }
      const actual = monster.takeDamage(dmg, opts.severity, opts.damageType, ownerId);
      hits.push({ monsterId, damage: actual, type: opts.damageType });
    },
    healPlayer: (target, amount) => {
      const before = target.state.hp;
      target.state.hp = Math.min(target.state.maxHp, target.state.hp + amount);
      heals.push({ id: target.state.id, amount: target.state.hp - before });
    },
  };
  return { monsters, players: playerMap, skills: new SkillEffects(host), hits, heals };
}

function addMonster(room: Room, x: number, y: number, type = 'skeleton'): Monster {
  const m = new Monster(type as never, { x, y }, 0);
  m.state.hp = m.state.maxHp = 100000; // a training dummy: never dies, so totals are comparable
  room.monsters.set(m.state.id, m);
  return m;
}

const targetsOf = (room: Room) => [...room.monsters.values()].map((m) => ({ position: m.state.position, alive: m.state.alive }));

// ---------------------------------------------------------------------------
console.log('— data completeness —');
for (const cls of CLASS_ORDER) {
  const stats = CLASS_STATS[cls];
  ok(Boolean(stats) && stats.maxHp > 0 && stats.attack > 0 && stats.speed > 0 && stats.attackCooldown > 0, `${cls}: stats`);
  ok(Boolean(stats?.label) && Boolean(stats?.color) && Boolean(stats?.emoji), `${cls}: label/color/emoji`);
  ok(typeof CLASS_ROLES[cls] === 'string' && CLASS_ROLES[cls].length > 0, `${cls}: role`);
  ok(ABILITY_MAX_COOLDOWNS[cls] > 0, `${cls}: ability cooldown`);
  const skills = CLASS_SKILLS[cls];
  ok(Boolean(skills?.tagline && skills.attack), `${cls}: tagline/attack text`);
  for (const key of ['ability', 'secondary', 'ultimate'] as const) {
    const sk = skills?.[key];
    ok(Boolean(sk?.name && sk.short && sk.icon && sk.description), `${cls}: ${key} text`);
  }
  ok(Boolean(skills?.passive?.name && skills.passive.icon && skills.passive.description), `${cls}: passive text`);
  ok(SECONDARY_MAX_COOLDOWNS[cls] > 0, `${cls}: second skill cooldown`);
  ok(SECONDARY_MANA_COSTS[cls] > 0 && SECONDARY_MANA_COSTS[cls] <= CLASS_STATS[cls].maxMana, `${cls}: second skill is castable from the base mana pool`);
  ok(skills.secondary.name !== skills.ability.name, `${cls}: second skill is not the first one renamed`);

  const tree = TALENT_TREE[cls] ?? [];
  const ids = new Set(tree.map((t) => t.id));
  ok(ids.size === tree.length, `${cls}: talent ids unique`);
  ok(tree.length === 18, `${cls}: 18 talents (has ${tree.length})`);
  for (const branch of BRANCHES) {
    const meta = TALENT_BRANCH_NAMES[cls]?.[branch];
    ok(Boolean(meta?.name && meta.emoji && meta.description), `${cls}: ${branch} name`);
    for (let level = 2; level <= 7; level++) {
      const found = tree.filter((t) => t.branch === branch && t.level === level);
      ok(found.length === 1, `${cls}: ${branch} level ${level} has exactly one talent`);
      for (const t of found) {
        ok(t.name.length > 0 && t.description.length > 0, `${cls}: ${t.id} text`);
        const keys = Object.keys(t.effects);
        ok(keys.length > 0, `${cls}: ${t.id} has effects`);
        for (const k of keys) ok(KNOWN_EFFECTS.has(k), `${cls}: ${t.id} effect "${k}" is read by Player`);
      }
    }
  }
}
const allIds = CLASS_ORDER.flatMap((c) => TALENT_TREE[c].map((t) => t.id));
ok(new Set(allIds).size === allIds.length, 'talent ids unique across classes');
console.log(`  ${CLASS_ORDER.length} classes, ${allIds.length} talents`);

// ---------------------------------------------------------------------------
console.log('— every class: attack / ability / ultimate / full talent branch —');
for (const cls of CLASS_ORDER) {
  for (const branch of BRANCHES) {
    try {
      const p = makePlayer(cls, 1);
      // Walk a whole branch the way a run does: level up, pick, repeat.
      for (let level = 2; level <= 7; level++) {
        p.addXp(totalXpForLevel(level) - p.state.xp);
        const offered = p.getAvailableTalents().filter((t) => t.branch === branch);
        ok(offered.length === 1, `${cls}/${branch}: level ${level} offers a talent`);
        if (offered[0]) ok(p.selectTalent(offered[0].id), `${cls}/${branch}: ${offered[0].id} selectable`);
      }
      ok(p.state.talents.length === 6, `${cls}/${branch}: six talents taken`);
      ok(p.state.maxHp > 0 && p.state.attack > 0, `${cls}/${branch}: stats sane after talents`);

      const room = makeRoom([p]);
      addMonster(room, 11.2, 10);
      p.state.mana = p.state.maxMana;

      const input = idleInput();
      input.attack = true;
      const proj = p.processInput(input, tiles, 100, targetsOf(room));
      ok(proj instanceof Projectile, `${cls}/${branch}: basic attack produces a projectile`);

      const ability = p.useAbility(targetsOf(room), undefined, tiles);
      ok(ability !== null, `${cls}/${branch}: ability fires`);
      if (ability) room.skills.resolveAbility(p, ability);
      ok(p.getState().abilityCooldownTicks === ABILITY_MAX_COOLDOWNS[cls], `${cls}/${branch}: ability cooldown matches shared table`);

      // Second skill: fires, charges the shared cooldown and the (talent-reduced) cost.
      p.state.mana = p.state.maxMana;
      const cost = p.getSecondaryManaCost();
      ok(cost <= SECONDARY_MANA_COSTS[cls], `${cls}/${branch}: mana talents never raise the second skill's cost`);
      const second = p.useSecondary(targetsOf(room), undefined, tiles, room.players.values());
      ok(second !== null, `${cls}/${branch}: second skill fires`);
      if (second) room.skills.resolveSecondary(p, second);
      ok(p.getState().skill2CooldownTicks === SECONDARY_MAX_COOLDOWNS[cls], `${cls}/${branch}: second skill cooldown matches shared table`);
      ok(Math.abs(p.state.maxMana - p.state.mana - cost) < 0.001, `${cls}/${branch}: second skill spends its mana cost`);
      ok(p.useSecondary(targetsOf(room), undefined, tiles, room.players.values()) === null, `${cls}/${branch}: second skill refused while on cooldown`);

      p.state.mana = p.state.maxMana;
      const ult = p.useUltimate(targetsOf(room), undefined, tiles);
      ok(ult !== null, `${cls}/${branch}: ultimate fires at level 7`);
      if (ult) room.skills.resolveUltimate(p, ult);
      for (let i = 0; i < 340; i++) room.skills.update();
      ok(room.skills.getZoneCount() === 0, `${cls}/${branch}: zones expire`);
      ok(Number.isFinite(p.state.position.x) && Number.isFinite(p.state.position.y), `${cls}/${branch}: position finite`);
    } catch (err) {
      ok(false, `${cls}/${branch}: threw ${(err as Error).message}`);
    }
  }
}

// ---------------------------------------------------------------------------
console.log('— Haydut —');
{
  const p = makePlayer('rogue', 5);
  ok(p.getOpportunityMult('windup', 0) === ROGUE_OPPORTUNITY_MULT, 'opportunity on windup');
  ok(p.getOpportunityMult('recovery', 0) === ROGUE_OPPORTUNITY_MULT, 'opportunity on recovery');
  ok(p.getOpportunityMult('idle', 5) === ROGUE_OPPORTUNITY_MULT, 'opportunity on stagger');
  ok(p.getOpportunityMult('idle', 0) === 1, 'no opportunity on an idle monster');
  ok(makePlayer('warrior').getOpportunityMult('windup', 0) === 1, 'other classes get no opportunity bonus');

  let crits = 0;
  for (let i = 0; i < 4000; i++) if (p.rollCrit().isCrit) crits++;
  ok(crits > 450 && crits < 760, `base crit ≈ 15% (got ${(crits / 40).toFixed(1)}%)`);

  // Shadow Step: moves, cuts what it passes, ignores what it does not.
  const room = makeRoom([p]);
  const inPath = addMonster(room, 12, 10);
  const offPath = addMonster(room, 12, 14);
  p.state.facing = 'right';
  const res = p.useAbility([{ position: inPath.state.position, alive: true }], 0, tiles);
  ok(res?.type === 'shadow_step', 'ability is shadow_step');
  // [dash-glide] The dash travels over a few ticks.
  for (let i = 1; i <= 6; i++) p.processInput(idleInput(), tiles, i, []);
  if (res?.type === 'shadow_step') {
    ok(Math.abs(res.to.x - p.state.position.x) < 0.01 && Math.abs(p.state.position.x - 13.2) < 0.25 && Math.abs(p.state.position.y - 10) < 0.01, `dashes ~3.2 tiles over a few ticks (x=${p.state.position.x.toFixed(2)})`);
    room.skills.resolveAbility(p, res);
    ok(room.hits.some((h) => h.monsterId === inPath.state.id), 'monster in the path is hit');
    ok(!room.hits.some((h) => h.monsterId === offPath.state.id), 'monster off the path is not');
  }
  const hpBefore = p.state.hp;
  p.takeDamage(50);
  ok(p.state.hp === hpBefore, 'invulnerable right after the dash');

  // Dash stops at a wall instead of tunnelling through it.
  const q = makePlayer('rogue');
  q.state.position = { x: 2, y: 2 };
  q.useAbility([], Math.PI, tiles);
  for (let i = 1; i <= 6; i++) q.processInput(idleInput(), tiles, i, []);
  ok(q.state.position.x >= 1.4 && q.state.position.x < 2, `dash stops at the wall (x=${q.state.position.x.toFixed(2)})`);

  // Blade Storm: a full ring.
  p.state.mana = p.state.maxMana;
  const ult = p.useUltimate([], undefined, tiles);
  ok(ult?.type === 'blade_storm' && ult.projectiles.length === 12, 'blade storm throws 12 knives');
  if (ult?.type === 'blade_storm') {
    const sum = ult.projectiles.reduce((acc, k) => ({ x: acc.x + k.state.direction.x, y: acc.y + k.state.direction.y }), { x: 0, y: 0 });
    ok(Math.abs(sum.x) < 0.001 && Math.abs(sum.y) < 0.001, 'knives are evenly spread');
    ok(ult.projectiles.every((k) => k.pierceRemaining > 0), 'knives pierce');
  }
}

// ---------------------------------------------------------------------------
console.log('— Simyacı —');
{
  const p = makePlayer('alchemist', 5);
  const ally = makePlayer('warrior');
  ally.state.id = 'ally';
  const far = makePlayer('mage');
  far.state.id = 'far';
  far.state.position = { x: 28, y: 28 };
  const room = makeRoom([p, ally, far]);
  const inPool = addMonster(room, 13, 10);
  const outside = addMonster(room, 20, 20);

  const res = p.useAbility(targetsOf(room), undefined, tiles);
  ok(res?.type === 'acid_flask', 'ability is acid_flask');
  if (res?.type === 'acid_flask') {
    ok(Math.hypot(res.position.x - 13, res.position.y - 10) < 0.4, 'pool lands on the nearest enemy');
    room.skills.resolveAbility(p, res);
    ok(room.skills.getZoneCount() === 1, 'pool exists');
    const zone = Object.values(room.skills.getZonesRecord() ?? {})[0];
    ok(zone?.kind === 'acid' && zone.totalTicks === 5 * TICK_RATE, 'pool lasts 5s');
    const splashHits = room.hits.length;
    ok(splashHits === 1, 'landing splash hits the monster in it');
    for (let i = 0; i < 5 * TICK_RATE; i++) room.skills.update();
    const poolHits = room.hits.filter((h) => h.monsterId === inPool.state.id).length - splashHits;
    ok(poolHits === 10, `pool ticks 10 times over its life (got ${poolHits})`);
    ok(!room.hits.some((h) => h.monsterId === outside.state.id), 'monster outside the pool is untouched');
    ok(inPool.slowMultiplier < 1, 'pool slows');
    ok(inPool.state.poisonTicks > 0, 'pool poisons');
    ok(room.skills.getZoneCount() === 0, 'pool is gone after 5s');
  }

  // Flask that hits nothing still bursts where it lands.
  room.hits.length = 0;
  const flask = new Projectile(p.state.id, { x: 12.2, y: 10.4 }, { x: 1, y: 0 }, 20, 'flask');
  room.skills.onProjectileExpired(flask);
  ok(room.hits.some((h) => h.monsterId === inPool.state.id), 'ground burst splashes a nearby monster');
  room.hits.length = 0;
  room.skills.onProjectileExpired(new Projectile(p.state.id, { x: 12.2, y: 10.4 }, { x: 1, y: 0 }, 20, 'arrow'));
  ok(room.hits.length === 0, 'other projectiles do not burst');

  // Grand Mixture: nothing until the fuse ends, then damage + heal + haste.
  p.state.mana = p.state.maxMana;
  ally.state.position = { x: 12.5, y: 10.5 };
  ally.state.hp = 40;
  far.state.hp = 20;
  const ult = p.useUltimate(targetsOf(room), undefined, tiles);
  ok(ult?.type === 'grand_mixture', 'ultimate is grand_mixture');
  if (ult?.type === 'grand_mixture') {
    room.skills.resolveUltimate(p, ult);
    for (let i = 0; i < ult.fuseTicks - 1; i++) room.skills.update();
    ok(room.hits.length === 0 && room.heals.length === 0, 'nothing happens while the fuse burns');
    ok(room.skills.getZoneCount() === 1, 'the brew is telegraphed as a zone');
    room.skills.update();
    ok(room.hits.some((h) => h.monsterId === inPool.state.id && h.type === 'fire'), 'blast damages monsters in the radius');
    ok(room.heals.some((h) => h.id === 'ally' && h.amount > 0), 'blast heals an ally in the radius');
    ok(!room.heals.some((h) => h.id === 'far'), 'ally outside the radius is not healed');
    ok(ally.getState().speedBoosted, 'ally in the radius is hasted');
    ok(room.skills.getZoneCount() === 0, 'brew is consumed');
  }
}

// ---------------------------------------------------------------------------
console.log('— ikinci yetenekler: bekleme süresi ve mana —');
for (const cls of CLASS_ORDER) {
  const p = makePlayer(cls);
  const room = makeRoom([p]);
  addMonster(room, 12, 10);
  const cast = () => p.useSecondary(targetsOf(room), 0, tiles, room.players.values());

  // Not enough mana: refused, nothing spent, no cooldown started.
  p.state.mana = SECONDARY_MANA_COSTS[cls] - 1;
  ok(cast() === null, `${cls}: refused without mana`);
  ok(p.state.mana === SECONDARY_MANA_COSTS[cls] - 1, `${cls}: a refused cast spends nothing`);
  ok(p.getState().skill2CooldownTicks === 0, `${cls}: a refused cast starts no cooldown`);

  // Exactly enough: fires once.
  p.state.mana = SECONDARY_MANA_COSTS[cls];
  const first = cast();
  ok(first !== null, `${cls}: fires with exactly the listed cost`);
  if (first) room.skills.resolveSecondary(p, first);
  ok(p.state.mana < 0.001, `${cls}: cost deducted in full`);

  // Cooldown holds for its whole length, then releases.
  p.state.mana = p.state.maxMana;
  const idle = idleInput();
  for (let i = 0; i < SECONDARY_MAX_COOLDOWNS[cls] - 1; i++) p.processInput(idle, tiles, 1000 + i, []);
  ok(p.getState().skill2CooldownTicks === 1, `${cls}: cooldown counts down one tick at a time`);
  ok(cast() === null, `${cls}: still refused on the last cooldown tick`);
  p.processInput(idle, tiles, 5000, []);
  p.state.mana = p.state.maxMana;
  ok(cast() !== null, `${cls}: fires again once the cooldown ends`);

  // Dead players cast nothing.
  const dead = makePlayer(cls);
  dead.state.alive = false;
  ok(dead.useSecondary([], 0, tiles) === null, `${cls}: dead players cannot cast`);
}

// ---------------------------------------------------------------------------
console.log('— Savaşçı: Yer Sarsıntısı + Sarsılmaz Saf —');
{
  const p = makePlayer('warrior');
  const room = makeRoom([p]);
  const near = addMonster(room, 12.5, 10);
  const far = addMonster(room, 20, 20);
  const res = p.useSecondary(targetsOf(room), 0, tiles);
  ok(res?.type === 'ground_slam', 'second skill is ground_slam');
  if (res?.type === 'ground_slam') {
    ok(p.state.position.x === 10, 'the hop glides: it has not teleported on the cast tick');
    const still: PlayerInput = { dx: 0, dy: 0, attack: false, ability: false, interact: false };
    for (let t = 1; t <= 4; t++) p.processInput({ ...still }, tiles, t, []); // [dash-glide] travel
    ok(p.state.position.x > 10.5 && p.state.position.x < 12.5 - 0.5, `leaps toward the target without passing it (x=${p.state.position.x.toFixed(2)})`);
    room.skills.resolveSecondary(p, res);
    ok(room.hits.some((h) => h.monsterId === near.state.id && h.type === 'physical'), 'slam hits the monster in range');
    ok(!room.hits.some((h) => h.monsterId === far.state.id), 'slam leaves a distant monster alone');
    ok(near.state.staggerTicks >= SECONDARY_TUNING.quake.stunTicks, 'slam stuns');
    ok(far.state.staggerTicks === 0, 'distant monster is not stunned');
    ok(Object.values(room.skills.getZonesRecord() ?? {}).some((z) => z.kind === 'quake'), 'slam leaves a visual marker');
  }
  const boss = new Monster('boss_demon' as never, { x: 5, y: 5 }, 0);
  ok(boss.applyStun(20) === false && boss.state.staggerTicks === 0, 'bosses cannot be stunned');

  // Leap stops at a wall.
  const w = makePlayer('warrior');
  w.state.position = { x: 2, y: 2 };
  w.useSecondary([], Math.PI, tiles);
  ok(w.state.position.x >= 1.4 && w.state.position.x <= 2, `leap stops at the wall (x=${w.state.position.x.toFixed(2)})`);

  // Passive: 10% alone, 20% beside an ally. Compare against a non-warrior
  // with identical defense so only the passive differs.
  const base = makePlayer('mage');
  base.state.defense = p.state.defense;
  base.state.hp = base.state.maxHp = 1000;
  const solo = makePlayer('warrior');
  solo.state.hp = solo.state.maxHp = 1000;
  const paired = makePlayer('warrior');
  paired.state.hp = paired.state.maxHp = 1000;
  paired.allyNear = true;
  const d0 = base.takeDamage(200).effectiveDamage;
  const d1 = solo.takeDamage(200).effectiveDamage;
  const d2 = paired.takeDamage(200).effectiveDamage;
  ok(Math.abs(d1 / d0 - (1 - PASSIVE_TUNING.warrior.soloReduction)) < 0.02, `takes ${PASSIVE_TUNING.warrior.soloReduction * 100}% less alone (${d1}/${d0})`);
  ok(Math.abs(d2 / d0 - (1 - PASSIVE_TUNING.warrior.allyReduction)) < 0.02, `takes ${PASSIVE_TUNING.warrior.allyReduction * 100}% less beside an ally (${d2}/${d0})`);
  ok(solo.getThreatMult() === PASSIVE_TUNING.warrior.threatMult && base.getThreatMult() === 1, 'only the warrior generates extra threat');
}

// ---------------------------------------------------------------------------
console.log('— Büyücü: Işınlanma + Arkan Birikimi —');
{
  const p = makePlayer('mage');
  const room = makeRoom([p]);
  const atOrigin = addMonster(room, 10.5, 10.5);
  const res = p.useSecondary(targetsOf(room), 0, tiles);
  ok(res?.type === 'blink', 'second skill is blink');
  if (res?.type === 'blink') {
    ok(Math.abs(p.state.position.x - (10 + SECONDARY_TUNING.blink.distance)) < 0.25, `blinks ~${SECONDARY_TUNING.blink.distance} tiles along the aim (x=${p.state.position.x.toFixed(2)})`);
    room.skills.resolveSecondary(p, res);
    const kinds = Object.values(room.skills.getZonesRecord() ?? {}).map((z) => z.kind);
    ok(kinds.includes('ember') && kinds.includes('blink'), 'leaves a fire patch at the origin and an arrival marker');
    for (let i = 0; i < SECONDARY_TUNING.blink.emberTicks; i++) room.skills.update();
    const burns = room.hits.filter((h) => h.monsterId === atOrigin.state.id && h.type === 'fire').length;
    ok(burns >= 5, `fire patch burns what stands in it (${burns} ticks)`);
    ok(atOrigin.state.burnTicks > 0, 'fire patch sets targets burning');
    ok(room.skills.getZoneCount() === 0, 'fire patch burns out');
  }
  // With no mouse aim it follows movement, never the nearest enemy.
  const q = makePlayer('mage');
  q.state.velocity = { x: 0, y: -0.1 };
  q.useSecondary([{ position: { x: 12, y: 10 }, alive: true }], undefined, tiles);
  ok(q.state.position.y < 10 - 3 && Math.abs(q.state.position.x - 10) < 0.01, 'without aim it blinks along the movement direction');
  // Blink stops at a wall.
  const w = makePlayer('mage');
  w.state.position = { x: 3, y: 3 };
  w.useSecondary([], Math.PI, tiles);
  ok(w.state.position.x >= 1 + PLAYER_BODY_RADIUS - 1e-6 && w.state.position.x < 3, `blink stops at the wall (x=${w.state.position.x.toFixed(2)})`);

  // Passive: every 4th fireball is empowered.
  const m = makePlayer('mage');
  const flags: boolean[] = [];
  const dmg: number[] = [];
  for (let i = 0; i < 8; i++) {
    m.state.mana = m.state.maxMana;
    const input = idleInput();
    input.attack = true;
    const shot = m.processInput(input, tiles, 1000 + i * 40, []);
    flags.push(Boolean(shot?.state.empowered));
    dmg.push(shot?.state.damage ?? 0);
  }
  ok(flags.join() === [false, false, false, true, false, false, false, true].join(), `every ${PASSIVE_TUNING.mage.every}th fireball is empowered (${flags.map((f) => (f ? 'X' : '.')).join('')})`);
  ok(dmg[3] === Math.floor(dmg[0] * PASSIVE_TUNING.mage.damageMult), 'empowered fireball hits harder');
}

// ---------------------------------------------------------------------------
console.log('— Okçu: Tuzak + Uzak Nişan —');
{
  const p = makePlayer('archer');
  const room = makeRoom([p]);
  const res = p.useSecondary([], undefined, tiles);
  ok(res?.type === 'snare', 'second skill is snare');
  if (res?.type === 'snare') {
    room.skills.resolveSecondary(p, res);
    for (let i = 0; i < 60; i++) room.skills.update();
    ok(room.hits.length === 0 && room.skills.getZoneCount() === 1, 'an untouched trap waits');
    const walker = addMonster(room, 10.3, 10);
    const beside = addMonster(room, 11.2, 10.4);
    const away = addMonster(room, 16, 10);
    room.skills.update();
    ok(room.hits.some((h) => h.monsterId === walker.state.id && h.type === 'poison'), 'the monster that steps on it is hit');
    ok(room.hits.some((h) => h.monsterId === beside.state.id), 'so is one standing beside it');
    ok(!room.hits.some((h) => h.monsterId === away.state.id), 'one across the room is not');
    ok((walker.state.rootTicks ?? 0) > 0 && walker.state.poisonTicks > 0, 'trap roots and poisons');
    // Rooted monsters do not move.
    const x0 = walker.state.position.x;
    for (let i = 0; i < 10; i++) walker.update([{ id: 'p_archer', position: { x: 20, y: 10 }, alive: true }], tiles);
    ok(walker.state.position.x === x0, 'a rooted monster stays put');
    const hitsAfterSpring = room.hits.length;
    for (let i = 0; i < 20; i++) room.skills.update();
    ok(room.hits.length === hitsAfterSpring, 'a trap springs once');
    ok(room.skills.getZoneCount() === 0, 'a sprung trap is removed');
    // Sets up Patlama: fire on the poisoned target detonates.
    walker.takeDamage(10, 'normal', 'fire', p.state.id);
    ok(walker.lastCombo === 'detonate', 'fire on a trapped target triggers Patlama');
  }
  // A trap nobody steps on expires.
  const room2 = makeRoom([p]);
  p.processInput(idleInput(), tiles, 1, []);
  const q = makePlayer('archer');
  const res2 = q.useSecondary([], undefined, tiles);
  if (res2) room2.skills.resolveSecondary(q, res2);
  for (let i = 0; i < SECONDARY_TUNING.snare.lifeTicks; i++) room2.skills.update();
  ok(room2.skills.getZoneCount() === 0, 'an unused trap expires');

  ok(p.getRangeBonusMult(1) === 1, 'no range bonus up close');
  ok(Math.abs(p.getRangeBonusMult(PASSIVE_TUNING.archer.maxDist) - (1 + PASSIVE_TUNING.archer.maxBonus)) < 0.001, 'full range bonus at max distance');
  ok(p.getRangeBonusMult(4) > 1 && p.getRangeBonusMult(4) < p.getRangeBonusMult(6), 'range bonus grows with distance');
  ok(p.getRangeBonusMult(40) === p.getRangeBonusMult(PASSIVE_TUNING.archer.maxDist), 'range bonus is capped');
  ok(makePlayer('mage').getRangeBonusMult(6) === 1, 'other classes get no range bonus');
}

// ---------------------------------------------------------------------------
console.log('— Şifacı: Kutsal Kalkan + Şifalı Dokunuş —');
{
  const p = makePlayer('healer');
  const hurt = makePlayer('warrior');
  hurt.state.id = 'hurt';
  hurt.state.position = { x: 12, y: 10 };
  hurt.state.hp = 30;
  const fine = makePlayer('archer');
  fine.state.id = 'fine';
  fine.state.position = { x: 11, y: 11 };
  const distant = makePlayer('mage');
  distant.state.id = 'distant';
  distant.state.position = { x: 28, y: 28 };
  distant.state.hp = 5;
  const room = makeRoom([p, hurt, fine, distant]);
  const res = p.useSecondary([], undefined, tiles, room.players.values());
  ok(res?.type === 'holy_ward' && res.targetId === 'hurt', 'shield goes to the lowest-HP ally in range, not one across the map');
  if (res?.type === 'holy_ward') {
    ok(hurt.getState().barrierHp === res.amount && res.amount > 0, 'ally carries the barrier');
    ok(!fine.getState().barrierHp && !p.getState().barrierHp, 'nobody else is shielded');
    const hp = hurt.state.hp;
    const soaked = hurt.takeDamage(20);
    ok(hurt.state.hp === hp && soaked.effectiveDamage === 0 && (soaked.absorbed ?? 0) > 0, 'barrier absorbs a hit entirely');
    hurt.takeDamage(5000);
    ok(hurt.state.hp < hp && hurt.getState().barrierHp === 0, 'barrier breaks under a big hit and the rest goes through');
  }
  // Alone, it shields the healer; and it runs out.
  const solo = makePlayer('healer');
  const self = solo.useSecondary([], undefined, tiles, [solo]);
  ok(self?.type === 'holy_ward' && self.targetId === solo.state.id && (solo.getState().barrierHp ?? 0) > 0, 'alone, the healer shields themself');
  for (let i = 0; i < SECONDARY_TUNING.ward.ticks; i++) solo.processInput(idleInput(), tiles, 2000 + i, []);
  ok(solo.getState().barrierHp === 0, 'barrier expires after its duration');

  ok(p.getTouchHeal() === Math.floor(PASSIVE_TUNING.healer.base + p.state.attack * PASSIVE_TUNING.healer.attackMult), 'touch heal matches shared tuning');
  ok(makePlayer('mage').getTouchHeal() === 0, 'other classes have no touch heal');
}

// ---------------------------------------------------------------------------
console.log('— Haydut: Sis Bombası —');
{
  const p = makePlayer('rogue');
  const room = makeRoom([p]);
  const inside = addMonster(room, 11, 10);
  const outside = addMonster(room, 18, 10);
  inside.addThreat(p.state.id, 500);
  const res = p.useSecondary([], undefined, tiles);
  ok(res?.type === 'smoke_bomb', 'second skill is smoke_bomb');
  if (res?.type === 'smoke_bomb') {
    room.skills.resolveSecondary(p, res);
    ok(inside.isBlinded() && !outside.isBlinded(), 'monsters in the cloud are blinded, others are not');
    for (let i = 0; i < 20; i++) { room.skills.update(); inside.update([], tiles); outside.update([], tiles); }
    ok(inside.isBlinded(), 'blindness holds while the monster stays in the cloud');
    ok(p.getState().ambushReady === true, 'ambush is primed');
    ok(p.rollCrit().isCrit, 'the next hit is a guaranteed crit');
    ok(p.getState().ambushReady === false, 'ambush is spent after one hit');
    for (let i = 0; i < SECONDARY_TUNING.smoke.ticks; i++) { room.skills.update(); inside.update([], tiles); }
    ok(room.skills.getZoneCount() === 0 && !inside.isBlinded(), 'the cloud clears and sight returns');
  }
}

// ---------------------------------------------------------------------------
console.log('— Simyacı: Buz Şişesi + Damıtma Artığı —');
{
  const p = makePlayer('alchemist');
  const ally = makePlayer('warrior');
  ally.state.id = 'ally';
  ally.state.position = { x: 12.5, y: 10.5 };
  ally.state.hp = 40;
  ally.state.mana = 0;
  const room = makeRoom([p, ally]);
  const target = addMonster(room, 13, 10);
  const outside = addMonster(room, 20, 20);
  const res = p.useSecondary(targetsOf(room), undefined, tiles);
  ok(res?.type === 'frost_flask', 'second skill is frost_flask');
  if (res?.type === 'frost_flask') {
    ok(Math.hypot(res.position.x - 13, res.position.y - 10) < 0.4, 'flask lands on the nearest enemy');
    room.skills.resolveSecondary(p, res);
    ok(room.hits.some((h) => h.monsterId === target.state.id && h.type === 'ice'), 'flask deals ice damage');
    ok(target.state.chillTicks > 0 && target.slowMultiplier < 1, 'target is chilled and slowed');
    ok(outside.state.chillTicks === 0, 'monster outside is not chilled');
    // Kırılma: a physical hit on the chilled target shatters.
    target.takeDamage(10, 'normal', 'physical', ally.state.id);
    ok(target.lastCombo === 'shatter' && target.state.chillTicks === 0, 'physical hit on the chilled target triggers Kırılma');
    // The frost patch re-chills what stays in it.
    for (let i = 0; i < 10; i++) room.skills.update();
    ok(target.state.chillTicks > 0, 'frost patch chills again');

    // Passive: a kill inside the zone releases a healing, mana-giving puff.
    target.state.alive = false;
    room.skills.onMonsterKilled(target);
    ok(room.heals.some((h) => h.id === 'ally' && h.amount > 0), 'kill inside the zone heals a nearby ally');
    ok(ally.state.mana === PASSIVE_TUNING.alchemist.mana, 'and gives them mana');
    ok(Object.values(room.skills.getZonesRecord() ?? {}).some((z) => z.kind === 'puff'), 'the puff is visible');
    const healsBefore = room.heals.length;
    outside.state.alive = false;
    room.skills.onMonsterKilled(outside);
    ok(room.heals.length === healsBefore, 'a kill outside any zone releases nothing');
    for (let i = 0; i < 80; i++) room.skills.update();
    ok(room.skills.getZoneCount() === 0, 'frost and puff expire');
  }
  // Another class's zone never produces a puff.
  const rogue = makePlayer('rogue');
  const room2 = makeRoom([rogue]);
  const m = addMonster(room2, 10.5, 10);
  const smoke = rogue.useSecondary([], undefined, tiles);
  if (smoke) room2.skills.resolveSecondary(rogue, smoke);
  m.state.alive = false;
  room2.skills.onMonsterKilled(m);
  ok(room2.heals.length === 0, 'only the alchemist\'s zones release a puff');
}

// ---------------------------------------------------------------------------
console.log('— attack buffer —');
{
  const p = makePlayer('warrior');
  const press = idleInput();
  press.attack = true;
  ok(p.processInput(press, tiles, 100, []) !== null, 'first swing fires');
  const cd = p.getAttackCooldownTicks(); // [level-rhythm] level 1 is a little slower
  // Press 2 ticks early; the swing should come out on the first legal tick.
  const early = idleInput();
  early.attack = true;
  ok(p.processInput(early, tiles, 100 + cd - 2, []) === null, 'early press does not fire yet');
  ok(p.processInput(idleInput(), tiles, 100 + cd - 1, []) === null, 'still on cooldown');
  ok(p.processInput(idleInput(), tiles, 100 + cd, []) !== null, 'buffered press fires when the cooldown ends');
  ok(p.processInput(idleInput(), tiles, 100 + cd * 2 + 1, []) === null, 'buffer does not repeat');
}

// ---------------------------------------------------------------------------
// Balance table — not asserted line by line, but the band is.
console.log('— balance (level 1, no talents) —');
const eff = (def: number): number => DEF_K / (DEF_K + def);
const rows = CLASS_ORDER.map((cls) => {
  const s = CLASS_STATS[cls];
  const base = (s.attack * 1000) / s.attackCooldown;
  // Sustained single-target DPS including innate modifiers.
  let dps = base;
  let note = '';
  if (cls === 'rogue') {
    // 15% crit at 1.5×, and Fırsat Vuruşu on roughly a third of hits.
    dps = base * (1 + 0.15 * 0.5) * (1 + (ROGUE_OPPORTUNITY_MULT - 1) / 3);
    note = 'crit + ~1/3 opportunity';
  }
  if (cls === 'mage') note = 'AoE 1.5t, mana-gated';
  if (cls === 'alchemist') note = 'AoE 1.25t + poison';
  if (cls === 'healer') note = 'mana-gated';
  const ehp = s.maxHp / eff(s.defense);
  return { cls, dps, ehp, range: s.attackRange, speed: s.speed, note };
});
for (const r of rows) {
  console.log(`  ${CLASS_STATS[r.cls].label.padEnd(8)} dps=${r.dps.toFixed(1).padStart(5)}  ehp=${r.ehp.toFixed(0).padStart(4)}  range=${String(r.range).padStart(3)}  speed=${r.speed}  ${r.note}`);
}
const dpsValues = rows.map((r) => r.dps);
const ehpValues = rows.map((r) => r.ehp);
ok(Math.max(...dpsValues) / Math.min(...dpsValues) < 3, 'no class has 3× another\'s base DPS');
const byCls = Object.fromEntries(rows.map((r) => [r.cls, r])) as Record<PlayerClass, (typeof rows)[number]>;
ok(byCls.rogue.dps > byCls.warrior.dps, 'rogue out-damages the warrior');
ok(byCls.rogue.ehp < byCls.warrior.ehp * 0.7, 'rogue is clearly more fragile than the warrior');
ok(byCls.alchemist.dps < byCls.archer.dps, 'alchemist single-target DPS stays under the archer');
ok(byCls.alchemist.range < byCls.mage.range && byCls.alchemist.range > byCls.rogue.range, 'alchemist sits at mid range');
ok(Math.max(...ehpValues) / Math.min(...ehpValues) < 2.2, 'EHP spread stays within 2.2×');

// Hero art: every class in CLASS_ORDER has a chibi figure (palette, parts) and
// every weapon kind a drawing. Pure data check; the drawing itself is looked at
// with `node scripts/hero-sheet.mjs`.
for (const problem of validateChibi(CLASS_ORDER)) ok(false, `hero art: ${problem}`);

// Cosmetics (shared/cosmetics.ts): three looks per class, the first open by
// default, every unlock condition names a real rank or achievement, and the
// server-side check accepts only a look of the chosen class.
for (const cls of CLASS_ORDER) {
  const list = CLASS_COSMETICS[cls];
  ok(list.length === 3, `${cls}: three looks`);
  ok(COSMETICS[list[0]].unlock.kind === 'default', `${cls}: first look is open by default`);
  list.forEach((id, i) => {
    ok(COSMETICS[id].cls === cls, `${id} belongs to ${cls}`);
    ok(cosmeticIndex(cls, id) === i, `${id} index ${i}`);
    ok(isCosmeticFor(id, cls), `${id} valid for ${cls}`);
  });
  ok(!isCosmeticFor(CLASS_COSMETICS[cls === 'warrior' ? 'mage' : 'warrior'][1], cls), `${cls}: another class's look is refused`);
  ok(cosmeticIndex(cls, 'nope') === 0 && cosmeticIndex(cls, undefined) === 0, `${cls}: unknown look draws the default`);
}
ok(!isCosmeticId('warrior_') && !isCosmeticId(42) && !isCosmeticId(null), 'garbage cosmetic ids are refused');
ok(new Set(COSMETIC_IDS).size === COSMETIC_IDS.length, 'cosmetic ids are unique');
{
  const fresh = emptyChallengeState();
  for (const id of COSMETIC_IDS) {
    const u = COSMETICS[id].unlock;
    if (u.kind === 'achievement') ok(ACHIEVEMENTS.some((a) => a.id === u.id), `${id}: unlock achievement ${u.id} exists`);
    ok(cosmeticUnlocked(fresh, id) === (u.kind === 'default'), `${id}: a fresh save has only the default looks`);
    ok(cosmeticRequirement(id).length > 0, `${id}: has a requirement text`);
  }
  const maxed = { ...fresh, xp: 1e9, achievements: ACHIEVEMENTS.map((a) => a.id) };
  ok(COSMETIC_IDS.every((id) => cosmeticUnlocked(maxed, id)), 'a maxed save opens every look');
}

// Pose API: every named pose maps to a real action and an in-range phase.
{
  const kinds: HeroPoseKind[] = ['idle', 'walk', 'settle', 'windup', 'strike', 'follow', 'attack', 'windup2', 'strike2', 'follow2', 'attack2',
    'cast', 'dodge', 'hurt', 'downed', 'revive', 'cheer', 'levelup', 'wave', 'run', 'burst'];
  const actions = Object.values(HERO_ACTION) as number[];
  for (const k of kinds) {
    for (const t of [0, 0.1, 0.3, 0.5, 0.7, 0.99, 1.4]) {
      const r = heroPose(k, t);
      ok(actions.includes(r.action) && r.phase >= 0 && r.phase < 8, `heroPose(${k}, ${t}) → valid frame`);
    }
  }
  ok(heroPose('strike2').phase === 5 && heroPose('attack2', 0.4).phase === 5 && heroPose('attack', 0.1).phase === 0, 'chain steps map to the two swing arcs');
  // Walk trail buckets: only the walk family carries one, and the start burst uses even phases.
  ok(heroPose('run', 0.3).trail === TRAIL_FAST && heroPose('burst', 0.3).trail === TRAIL_BURST && heroPose('walk', 0.3).trail === 0
    && heroPose('idle').trail === 0, 'run / burst poses carry their trail bucket, the others none');
  ok([0, 0.2, 0.45, 0.8].every((t) => (heroPose('burst', t).phase & 1) === 0), 'the start burst bakes four phases only');
}

// [aim] Throws land where the pointer is (within range), as the preview draws them; Işınlanma shortens.
{
  const open: TileType[][] = Array.from({ length: 30 }, () => Array.from({ length: 30 }, (): TileType => 'floor'));
  const al = makePlayer('alchemist', 5);
  al.aimDist = 2.5;
  const acid = al.useAbility([], 0, open);
  ok(!!acid && acid.type === 'acid_flask' && Math.abs(acid.position.x - 12.5) < 0.3 && Math.abs(acid.position.y - 10) < 0.01,
    'Asit Havuzu lands at the pointer distance (2,5 karo)');
  const far = makePlayer('alchemist', 5);
  far.aimDist = 12;
  const acid2 = far.useAbility([], 0, open);
  ok(!!acid2 && acid2.type === 'acid_flask' && acid2.position.x - 10 <= SKILL_GEO.acid.range + 0.01, 'a far pointer is clipped to the throw range');
  const mage = makePlayer('mage', 5);
  mage.aimDist = 2;
  mage.useSecondary([], 0, open, [mage].values());
  ok(Math.abs(mage.state.position.x - 12) < 0.3, 'Işınlanma stops at a nearer pointer');
  const shapes = CLASS_ORDER.every((c) => AIM_SHAPES[c].ability && AIM_SHAPES[c].skill2 && AIM_SHAPES[c].ultimate);
  ok(shapes, 'every class has an aim preview for E, C and F');
}

// [input-buffer] Yerdeki / sersem kahraman yetenek atamaz; donmada basılan saldırı ve takla yutulmaz; mühürlü kapı mermiyi durdurur.
{
  const open: TileType[][] = Array.from({ length: 30 }, () => Array.from({ length: 30 }, (): TileType => 'floor'));
  const idle: PlayerInput = { dx: 0, dy: 0, attack: false, ability: false, interact: false };
  for (const cls of CLASS_ORDER) {
    const down = makePlayer(cls, 6);
    down.state.alive = false;
    ok(down.useAbility([], 0, open) === null && down.useUltimate([], 0, open) === null, `${cls}: yerdeyken E ve F atılmaz`);
    const dazed = makePlayer(cls, 6);
    dazed.state.stunTicks = 20;
    const before = { x: dazed.state.position.x, y: dazed.state.position.y };
    ok(dazed.useAbility([], 0, open) === null && dazed.useUltimate([], 0, open) === null
      && dazed.state.position.x === before.x && dazed.state.position.y === before.y, `${cls}: sersemken E ve F atılmaz, kıpırdamaz`);
  }
  const w = makePlayer('warrior', 3);
  w.processInput({ ...idle }, open, 100, []);
  w.applyHitStop(3);
  w.processInput({ ...idle, attack: true, dodge: true }, open, 101, []);
  let swung = false;
  let rolled = false;
  for (let t = 102; t < 108; t++) {
    if (w.processInput({ ...idle }, open, t, [])) swung = true;
    if (w.state.dodging) rolled = true;
  }
  ok(swung || rolled, 'donmada basılan saldırı ya da takla donma bitince çıkar');
  ok(rolled, 'donmada basılan takla yutulmaz');
  const gate: TileType[][] = Array.from({ length: 12 }, () => Array.from({ length: 12 }, (): TileType => 'floor'));
  gate[5][7] = 'door_sealed';
  const arrow = new Projectile('p', { x: 5.5, y: 5.5 }, { x: 1, y: 0 }, 10, 'arrow');
  let alive = true;
  for (let i = 0; i < 20 && alive; i++) alive = arrow.update(gate);
  ok(!alive && arrow.state.position.x < 7.6, 'mühürlü kapı oku durdurur');
}

finish('classes');
