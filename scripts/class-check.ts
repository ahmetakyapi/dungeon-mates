// Class completeness + balance checks. Server-less: drives Player and
// SkillEffects directly against a mock room.
//
//   npx tsx scripts/class-check.ts
//
// Asserts, for EVERY class in CLASS_ORDER:
//   - stats, role, ability cooldown and skill texts exist
//   - a full talent tree: three branches × levels 2-7, unique ids, and every
//     effect key is one Player actually reads
//   - basic attack, ability and ultimate execute without throwing
// and for the two newest classes, that their mechanics do what the text says.
import {
  ABILITY_MAX_COOLDOWNS,
  CLASS_ORDER,
  CLASS_ROLES,
  CLASS_SKILLS,
  CLASS_STATS,
  DEF_K,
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

let failures = 0;
const ok = (cond: boolean, label: string): void => {
  if (!cond) {
    failures++;
    console.error(`  FAIL  ${label}`);
  }
};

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
  for (const key of ['ability', 'ultimate'] as const) {
    const sk = skills?.[key];
    ok(Boolean(sk?.name && sk.short && sk.icon && sk.description), `${cls}: ${key} text`);
  }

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

      p.state.mana = p.state.maxMana;
      const ult = p.useUltimate(targetsOf(room), undefined, tiles);
      ok(ult !== null, `${cls}/${branch}: ultimate fires at level 7`);
      if (ult) room.skills.resolveUltimate(p, ult);
      for (let i = 0; i < 200; i++) room.skills.update();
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
  if (res?.type === 'shadow_step') {
    ok(Math.abs(p.state.position.x - 13.6) < 0.25 && Math.abs(p.state.position.y - 10) < 0.01, `dashes ~3.6 tiles (x=${p.state.position.x.toFixed(2)})`);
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
console.log('— attack buffer —');
{
  const p = makePlayer('warrior');
  const press = idleInput();
  press.attack = true;
  ok(p.processInput(press, tiles, 100, []) !== null, 'first swing fires');
  const cd = Math.ceil(CLASS_STATS.warrior.attackCooldown / (1000 / TICK_RATE));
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

if (failures > 0) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log('\nall class checks passed');
