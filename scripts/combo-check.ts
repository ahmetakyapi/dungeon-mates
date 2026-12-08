/**
 * Hamleler checks — server-side, no network.
 *
 *   npx tsx scripts/combo-check.ts      (npm run check:combo)
 *
 * Drives the real GameRoom (recording stand-in for Socket.IO, flattened floor,
 * inert target dummies) and asserts that the moves in shared/moves.ts do what
 * their text says:
 *   - every class and weapon has a three-step chain whose third step is its
 *     finisher; the chain lapses when the window passes
 *   - the finisher hits harder and takes its shape (pierce, extra shots, stun)
 *   - a dodge cancels the attack cooldown (Kaçış İptali)
 *   - Kusursuz Kaçış: only an attack in the first ticks of a roll, never a DoT;
 *     focus turns the next attack into a sure-crit finisher
 *   - Savuşturma: a fresh Kalkan Duvarı turns the blow and stuns the attacker
 *   - Ritim: a sure crit every Nth hit, tier bonuses
 *   - class links: Gölge İşareti → İnfaz, Işık Patlaması, Kaynatma,
 *     Arkan Sıçrayışı, Çakılı Hedef
 */
import type { Server, Socket } from 'socket.io';
import { GameRoom } from '../server/GameRoom';
import { Monster } from '../server/entities/Monster';
import type { Player } from '../server/entities/Player';
import type { Projectile } from '../server/entities/Projectile';
import type { SkillEffects } from '../server/SkillEffects';
import { weaponPreHitMult } from '../server/WeaponEffects';
import {
  CHAIN_FINISHERS,
  CHAIN_LENGTH,
  CHAIN_TUNING,
  CLASS_LINKS,
  CLASS_ORDER,
  CLASS_TECHS,
  CLASS_TECH_TUNING,
  DODGE_COOLDOWN_TICKS,
  DODGE_DURATION_TICKS,
  MELT_CHILLED_MULT,
  CLASS_WEAPONS,
  COMBAT_LABELS,
  COMBO_TIERS,
  COMBO_TUNING,
  PARRY,
  PERFECT_DODGE,
  PASSIVE_TUNING,
  SKILL_LINKS,
  WEAPON_FINISHERS,
  chainDamageFactor,
  comboDamageMult,
  comboTierOf,
  finisherFor,
  type DungeonRoom,
  type MonsterType,
  type PlayerClass,
  type PlayerInput,
  type TileType,
  type Vec2,
} from '../shared/types';

import { check, section, finish } from './lib/check';

// ---------- stand-in for Socket.IO ----------
const broadcasts: Array<{ event: string; data: unknown }> = [];
const io: Server = Object.assign(Object.create(null), {
  to: () => ({
    emit: (event: string, data: unknown) => {
      broadcasts.push({ event, data: Array.isArray(data) ? data.slice() : data });
    },
  }),
});
const socket = (id: string): Socket => Object.assign(Object.create(null), { id, emit: () => {}, join: () => {} });

/** A target that never moves or attacks, but whose statuses tick like any monster's. */
class Dummy extends Monster {
  constructor(pos: Vec2, type: MonsterType = 'skeleton') {
    super(type, pos, 0);
    this.state.hp = 1_000_000;
    this.state.maxHp = 1_000_000;
    this.scaledDefense = 0;
  }

  override update(_players: ReadonlyArray<{ id: string; position: Vec2; alive: boolean }>, tiles: TileType[][]): null {
    const x = this.state.position.x;
    const y = this.state.position.y;
    super.update([], tiles);
    this.state.position.x = x;
    this.state.position.y = y;
    this.state.knockbackTicks = 0;
    return null;
  }

  lost(): number { return this.state.maxHp - this.state.hp; }
}

// ---------- arena ----------
const ORIGIN: Vec2 = { x: 6.5, y: 0 };

type Arena = {
  room: GameRoom;
  ids: string[];
  players: Player[];
  monsters: Map<string, Monster>;
  projectiles: Map<string, Projectile>;
  skills: SkillEffects;
};

function makeArena(classes: PlayerClass[]): Arena {
  const room = new GameRoom(io, 'CMB', () => {});
  const ids = classes.map((_, i) => `c${i}`);
  room.isSolo = classes.length === 1;
  for (const id of ids) room.addPlayer(socket(id), `P-${id}`);
  if (room.isSolo) room.skipToClassSelect(); else room.startClassSelect(ids[0]);
  classes.forEach((cls, i) => { room.handleClassSelect(ids[i], cls); room.handleReady(ids[i]); });
  const tiles = room['tiles'] as TileType[][];
  for (let y = 1; y < tiles.length - 1; y++) {
    for (let x = 1; x < tiles[y].length - 1; x++) tiles[y][x] = 'floor';
  }
  for (const r of room['rooms'] as DungeonRoom[]) {
    r.monsterIds = [];
    r.cleared = true;
    r.category = 'normal';
  }
  const monsters = room['monsters'] as Map<string, Monster>;
  monsters.clear();
  ORIGIN.y = Math.floor(tiles.length / 2) + 0.5;
  const playerMap = room['players'] as Map<string, Player>;
  const players = ids.map((id) => {
    const p = playerMap.get(id);
    if (!p) throw new Error(`player ${id} missing`);
    return p;
  });
  players.forEach((p, i) => { p.state.position = { x: ORIGIN.x, y: ORIGIN.y + i * 0.01 }; });
  return {
    room, ids, players, monsters,
    projectiles: room['projectiles'] as Map<string, Projectile>,
    skills: room['skills'] as SkillEffects,
  };
}

const inputOf = (a: Arena, i: number): PlayerInput => {
  const inputs = a.room['playerInputs'] as Map<string, PlayerInput>;
  let input = inputs.get(a.ids[i]);
  if (!input) {
    input = { dx: 0, dy: 0, attack: false, ability: false };
    inputs.set(a.ids[i], input);
  }
  return input;
};

type Press = { attack?: boolean; ability?: boolean; dodge?: boolean; skill2?: boolean; aim?: number };

/** One tick. Player 0 presses what it is told; everyone stays put and topped up. */
function tick(a: Arena, press: Press = {}, safe = true): void {
  a.players.forEach((p, i) => {
    const input = inputOf(a, i);
    const me = i === 0;
    input.dx = 0;
    input.dy = 0;
    input.attack = me && !!press.attack;
    input.ability = me && !!press.ability;
    input.dodge = me && !!press.dodge;
    input.skill2 = me && !!press.skill2;
    input.aimAngle = me && press.aim !== undefined ? press.aim : (me && press.attack ? 0 : undefined);
    p.state.mana = p.state.maxMana;
    p.state.alive = true;
    if (safe) p.grantImmunity(5);
  });
  a.room['gameTick']();
}

const settle = (a: Arena, n: number): void => { for (let i = 0; i < n; i++) tick(a); };

function place(a: Arena, dx: number, dy = 0, type: MonsterType = 'skeleton'): Dummy {
  const d = new Dummy({ x: ORIGIN.x + dx, y: ORIGIN.y + dy }, type);
  a.monsters.set(d.state.id, d);
  return d;
}

function reset(a: Arena, weapon?: string): Player {
  a.monsters.clear();
  a.projectiles.clear();
  a.skills.clear();
  const p = a.players[0];
  if (weapon) p.state.weapon = weapon;
  p.state.position = { x: ORIGIN.x, y: ORIGIN.y };
  p.state.comboCount = 0;
  p['basicAttackCount'] = 0;
  p['focusTicks'] = 0;
  p['critPending'] = false;
  settle(a, 60);
  p['chainStep'] = 0;
  return p;
}

/** Hold attack until `n` attacks went out; returns the chain step each one had. */
function swing(a: Arena, n: number): number[] {
  const p = a.players[0];
  const steps: number[] = [];
  let last = p.state.lastAttackTime;
  for (let i = 0; i < 400 && steps.length < n; i++) {
    tick(a, { attack: true });
    if (p.state.lastAttackTime !== last) {
      last = p.state.lastAttackTime;
      steps.push(p.getChainStep());
    }
  }
  return steps;
}

/** The next press will be the chain's third step: two blows just landed, in rhythm. */
function primeFinisher(a: Arena, p: Player): void {
  p['chainStep'] = CHAIN_LENGTH - 1;
  p['lastWasFinisher'] = false;
  p['cancelTick'] = -1e9;
  p.state.lastAttackTime = (a.room['tick'] as number) - p.getAttackCooldownTicks();
}

/** Every projectile the hero's basic attacks build, whether or not it outlives the tick. */
function spyAttacks(p: Player, out: Projectile[]): void {
  const original = p['createAttack'].bind(p) as (aim?: Vec2, step?: number) => Projectile | null;
  p['createAttack'] = (aim?: Vec2, step?: number): Projectile | null => {
    const made = original(aim, step);
    if (made) out.push(made, ...p.extraProjectiles);
    return made;
  };
}

// Quiet dice: no random crits, procs or talent dodges blur the numbers.
let dice = 0.999;
Math.random = () => dice;

// =====================================================================
section('Table');
// =====================================================================
check('chain is three steps', CHAIN_LENGTH === 3);
for (const cls of CLASS_ORDER) {
  const base = CHAIN_FINISHERS[cls];
  check(`${cls}: finisher has a name and a text`, base.name.length > 3 && base.text.length > 20);
  check(`${cls}: finisher name is Title Case`, base.name.split(' ').every((w) => w[0] === w[0].toLocaleUpperCase('tr-TR')));
  check(`${cls}: class link is described`, CLASS_LINKS[cls].name.length > 3 && CLASS_LINKS[cls].text.length > 30);
  for (const w of CLASS_WEAPONS[cls]) {
    const f = finisherFor(cls, w.id);
    const factor = chainDamageFactor(cls, w.id);
    check(`${w.id}: chain factor stays modest (${factor.toFixed(2)})`, factor >= 1.04 && factor <= 1.3);
    if (WEAPON_FINISHERS[w.id]) check(`${w.id}: weapon changes the finisher`, f.name !== base.name, f.name);
    check(`${w.id}: finisher is frozen and cached`, Object.isFrozen(f) && finisherFor(cls, w.id) === f);
  }
}
check('Ritim tiers rise', COMBO_TIERS.every((t, i) => i === 0 || (t.at > COMBO_TIERS[i - 1].at && t.damagePct > COMBO_TIERS[i - 1].damagePct)));
check('Ritim tier lookup', comboTierOf(0) === 0 && comboTierOf(COMBO_TIERS[0].at) === 1 && comboTierOf(999) === COMBO_TIERS.length);
check('Ritim bonus applies only from the first tier', comboDamageMult(COMBO_TIERS[0].at - 1) === 1 && comboDamageMult(COMBO_TIERS[0].at) > 1);
for (const label of ['perfect', 'parry', 'execute', 'ward_burst', 'catalyst'] as const) {
  check(`label ${label} exists`, !!COMBAT_LABELS[label]?.text);
}

// =====================================================================
section('Chain: 1 → 2 → 3 (finisher) → 1, per class and weapon');
// =====================================================================
for (const cls of CLASS_ORDER) {
  const a = makeArena([cls]);
  const built: Projectile[] = [];
  spyAttacks(a.players[0], built);
  for (const w of CLASS_WEAPONS[cls]) {
    reset(a, w.id);
    place(a, 1.2);
    built.length = 0;
    const seen = swing(a, 6);
    check(`${w.id}: steps 1,2,3,1,2,3`, seen.join(',') === '1,2,3,1,2,3', seen.join(','));
    const chains = built.filter((pr) => pr.state.ownerId === a.players[0].state.id && !pr.finisher).map((pr) => pr.state.chain);
    check(`${w.id}: openers are steps 1 and 2`, chains.includes(1) && chains.includes(2), chains.join(','));
    check(`${w.id}: the third attack carries its finisher`, built.some((pr) => pr.finisher !== null && pr.state.chain === CHAIN_LENGTH));
    const fin = finisherFor(cls, w.id);
    if (fin.shots) {
      check(`${w.id}: the finisher adds its ${fin.shots.count} extra shot(s)`, built.filter((pr) => pr.finisher === null && pr.state.chain === CHAIN_LENGTH).length === fin.shots.count * 2);
    }
  }
  // The window: wait past it and the chain starts over.
  const p = reset(a, CLASS_WEAPONS[cls][0].id);
  place(a, 1.2);
  swing(a, 1);
  const cd = p.getAttackCooldownTicks();
  settle(a, cd + CHAIN_TUNING.windowTicks + 6);
  check(`${cls}: chain lapses after the window`, p.getChainStep() === 0, `${p.getChainStep()}`);
  const next = swing(a, 1);
  check(`${cls}: a late press starts at step 1`, next[0] === 1, `${next[0]}`);
}

// =====================================================================
section('Finisher: harder, and shaped');
// =====================================================================
{
  const a = makeArena(['warrior']);
  const p = reset(a, 'warrior_sword');
  const d = place(a, 1.0);
  const hits: number[] = [];
  let lost = 0;
  let last = p.state.lastAttackTime;
  for (let i = 0; i < 200 && hits.length < 3; i++) {
    tick(a, { attack: true });
    if (p.state.lastAttackTime !== last) {
      last = p.state.lastAttackTime;
      settle(a, 3);
      hits.push(d.lost() - lost);
      lost = d.lost();
      last = p.state.lastAttackTime;
    }
  }
  check('warrior: Ağır Darbe hits harder than the opener', hits.length === 3 && hits[2] > hits[0] * 1.3, hits.join(' / '));
  check('warrior: Ağır Darbe staggers', d.state.staggerTicks > 0 || hits.length < 3, `${d.state.staggerTicks}`);
}
{
  const a = makeArena(['archer']);
  const p = reset(a, 'archer_bow');
  // Three in a line: the opener stops at the first, the finisher goes through.
  const line = [place(a, 2), place(a, 3), place(a, 4)];
  swing(a, 1);
  settle(a, 20);
  const openerReach = line.filter((d) => d.lost() > 0).length;
  line.forEach((d) => { d.state.hp = d.state.maxHp; });
  settle(a, 30);
  primeFinisher(a, p);
  swing(a, 1);
  settle(a, 20);
  const finisherReach = line.filter((d) => d.lost() > 0).length;
  check('archer: Delici Ok pierces', finisherReach > openerReach, `${openerReach} → ${finisherReach}`);
}
{
  const a = makeArena(['mage']);
  const p = reset(a, 'mage_fire_staff');
  primeFinisher(a, p);
  p['basicAttackCount'] = 0;
  const before = a.projectiles.size;
  tick(a, { attack: true });
  check('mage: Kıvılcım Dağılımı throws extra sparks', a.projectiles.size - before === 1 + (CHAIN_FINISHERS.mage.shots?.count ?? 0), `${a.projectiles.size - before}`);
}

// =====================================================================
section('Kaçış İptali: a roll ends ready to strike');
// =====================================================================
{
  const a = makeArena(['warrior']);
  const p = reset(a, 'warrior_sword');
  place(a, 1.2);
  swing(a, 1);
  const first = p.state.lastAttackTime;
  const cd = p.getAttackCooldownTicks();
  tick(a, { dodge: true });
  let second = -1;
  for (let i = 0; i < 40 && second < 0; i++) {
    tick(a, { attack: true });
    if (p.state.lastAttackTime !== first) second = p.state.lastAttackTime;
  }
  check('the attack after a roll comes no later than the plain cooldown', second > 0 && second - first <= cd, `${second - first} vs cd ${cd}`);
  check('and keeps the chain going', p.getChainStep() === 2, `${p.getChainStep()}`);
}

// =====================================================================
section('Kusursuz Kaçış');
// =====================================================================
{
  const a = makeArena(['rogue']);
  let p = reset(a, 'rogue_daggers');
  const d = place(a, 1.5);
  tick(a, { dodge: true }, false);
  const res = p.takeDamage(30);
  check('a hit early in the roll is dodged', res.dodged);
  check('and lights focus', p.getFocusTicks() === PERFECT_DODGE.focusTicks, `${p.getFocusTicks()}`);
  check('and feeds the Ritim streak', p.state.comboCount >= PERFECT_DODGE.comboHits, `${p.state.comboCount}`);
  {
    const pending = p['critPending'];
    p['critPending'] = true;
    const roll = p.rollCrit();
    check('the focused crit hits harder than a plain crit', roll.isCrit && roll.multiplier > p['talentBonuses'].critMultiplier * 1.2, `${roll.multiplier}`);
    p['critPending'] = pending;
  }
  tick(a, {}, false);
  check('the room slows what stands near', (d['slowTicks'] as number) > 0, `${d['slowTicks']}`);
  check('the hero gets the Kusursuz! word', broadcasts.some((b) => Array.isArray(b.data) && (b.data as Array<{ label?: string }>).some((e) => e?.label === 'perfect')));
  // Focus: the next attack is a sure-crit finisher.
  settle(a, 8);
  const steps = swing(a, 1);
  check('focus jumps the chain to the finisher', steps[0] === CHAIN_LENGTH, `${steps[0]}`);
  check('focus is spent', p.getFocusTicks() === 0);

  p = reset(a, 'rogue_daggers');
  tick(a, { dodge: true }, false);
  p.takeDamage(10, 'normal', 'dot');
  check('a DoT never counts as a perfect dodge', p.getFocusTicks() === 0);
  p = reset(a, 'rogue_daggers');
  tick(a, { dodge: true }, false);
  for (let i = 0; i < PERFECT_DODGE.windowTicks + 1; i++) tick(a, {}, false);
  if (p['dodging']) p.takeDamage(10);
  check('a hit late in the roll is dodged but not perfect', p.getFocusTicks() === 0, `${p.getFocusTicks()}`);
  p = reset(a, 'rogue_daggers');
  tick(a, { dodge: true }, false);
  p.takeDamage(10);
  p.takeDamage(10);
  check('one roll rewards once', p.moveEvents.filter((e) => e.kind === 'perfect').length <= 1);
}

// =====================================================================
section('Savuşturma (Savaşçı)');
// =====================================================================
{
  const a = makeArena(['warrior']);
  const p = reset(a, 'warrior_sword');
  const d = place(a, 1.2);
  p['abilityCooldownTicks'] = 0;
  p['immunityTicks'] = 0;
  tick(a, { ability: true }, false);
  check('Kalkan Duvarı opens the parry window', p.getGuardTicks() > 0 && p.getGuardTicks() <= PARRY.windowTicks, `${p.getGuardTicks()}`);
  const cdBefore = p['abilityCooldownTicks'] as number;
  const res = p.takeDamage(40);
  check('a blow in the window is turned', res.dodged && res.effectiveDamage === 0);
  check('it lights focus and gives back some cooldown', p.getFocusTicks() === PARRY.focusTicks && (p['abilityCooldownTicks'] as number) < cdBefore);
  tick(a, {}, false);
  check('the attacker reels, stunned', d.state.staggerTicks > 0, `${d.state.staggerTicks}`);
  for (let i = 0; i < PARRY.windowTicks + 2; i++) tick(a, {}, false);
  const late = p.takeDamage(40);
  check('after the window the shield only blocks', !late.dodged && late.effectiveDamage > 0, `${late.effectiveDamage}`);
}

// =====================================================================
section('Ritim');
// =====================================================================
{
  const a = makeArena(['archer']);
  const p = reset(a, 'archer_bow');
  const crits: number[] = [];
  for (let i = 1; i <= 12; i++) if (p.registerComboHit(1000 + i)) crits.push(i);
  check('a sure crit every Nth hit', crits.join(',') === [4, 8, 12].join(','), crits.join(','));
  check('the streak breaks after the expiry', (p.registerComboHit(1012 + COMBO_TUNING.expiryTicks + 1), p.state.comboCount === 1));
  p['ultimateCooldownTicks'] = 500;
  p.state.comboCount = COMBO_TIERS[COMBO_TIERS.length - 1].at;
  p.state.comboExpiry = 5000;
  p.registerComboHit(4000);
  check('top tier shaves the ultimate', (p['ultimateCooldownTicks'] as number) === 500 - COMBO_TUNING.ultTicksPerHit);
}

// =====================================================================
section('Class links');
// =====================================================================
{
  // Gölge İşareti → İnfaz
  const a = makeArena(['rogue']);
  const p = reset(a, 'rogue_daggers');
  const d = place(a, 2.0);
  p['abilityCooldownTicks'] = 0;
  tick(a, { ability: true, aim: 0 });
  settle(a, 7); // [dash-glide] the dash lands over a few ticks
  check('Gölge Adımı marks what it cuts', (d.state.markTicks ?? 0) > 0 && d.state.markBy === p.state.id, `${d.state.markTicks}`);
  // Real finisher on the marked dummy.
  const cdBefore = p['abilityCooldownTicks'] as number;
  const lostBefore = d.lost();
  p.state.position = { x: d.state.position.x - 1, y: d.state.position.y };
  primeFinisher(a, p);
  swing(a, 1);
  settle(a, 3);
  check('a finisher on the mark is an İnfaz (mark spent)', d.state.markTicks === undefined && d.lost() > lostBefore);
  check('İnfaz shortens Gölge Adımı', (p['abilityCooldownTicks'] as number) < cdBefore, `${cdBefore} → ${p['abilityCooldownTicks']}`);
}
{
  // Işık Patlaması: a ward the healer cast bursts when a blow breaks it.
  const a = makeArena(['healer', 'warrior']);
  reset(a, 'healer_holy_staff');
  const ally = a.players[1];
  ally.state.position = { x: ORIGIN.x + 3, y: ORIGIN.y };
  const d = place(a, 4);
  ally.grantBarrier(20, 100, a.players[0].state.id);
  ally['immunityTicks'] = 0;
  ally.takeDamage(500);
  a.room['gameTick']();
  check('a broken Kutsal Kalkan bursts and hurts what stands near', d.lost() > 0 && d.state.staggerTicks > 0, `${d.lost()}`);
  const zones = a.room['skills']['zones'] as Map<string, { state: { kind: string } }>;
  check('the burst leaves its marker', [...zones.values()].some((z) => z.state.kind === 'ward_burst'));
}
{
  // Kaynatma: a finisher flask into the alchemist's own acid pool.
  const a = makeArena(['alchemist']);
  const p = reset(a, 'alchemist_acid_flask');
  const d = place(a, 3);
  p['abilityCooldownTicks'] = 0;
  tick(a, { ability: true, aim: 0 });
  settle(a, 4);
  const zones = a.skills['zones'] as Map<string, { state: { kind: string; ticksLeft: number; position: Vec2 } }>;
  const pool = [...zones.values()].find((z) => z.state.kind === 'acid');
  check('Asit Havuzu is on the floor', !!pool);
  if (pool) {
    settle(a, 20);
    const left = pool.state.ticksLeft;
    const lost = d.lost();
    const hit = a.skills.catalyze(pool.state.position, p.state.id);
    check('Kaynatma refreshes the pool', hit && pool.state.ticksLeft > left, `${left} → ${pool.state.ticksLeft}`);
    check('and boils what stands in it at once', d.lost() > lost);
    check('it marks the spot', [...zones.values()].some((z) => z.state.kind === 'catalyst'));
    check('someone else\'s finisher does nothing to it', !a.skills.catalyze(pool.state.position, 'nobody'));
  }
}
{
  // Arkan Sıçrayışı: Işınlanma charges the next fireball.
  const a = makeArena(['mage']);
  const p = reset(a, 'mage_fire_staff');
  p['skill2CooldownTicks'] = 0;
  tick(a, { skill2: true, aim: 0 });
  check('Işınlanma charges Arkan Birikimi', p.getState().empoweredNext === true || (p['basicAttackCount'] as number) === PASSIVE_TUNING.mage.every - 1, `${p['basicAttackCount']}`);
}
{
  // Çakılı Hedef: arrows hit rooted targets harder.
  const a = makeArena(['archer']);
  const p = reset(a, 'archer_bow');
  const d = place(a, 3);
  swing(a, 1);
  const arrow = [...a.projectiles.values()].find((pr) => pr.state.ownerId === p.state.id);
  check('an arrow is in flight', !!arrow);
  if (arrow) {
    const free = weaponPreHitMult(arrow, d, p);
    d.applyRoot(20);
    const rooted = weaponPreHitMult(arrow, d, p);
    check('a rooted target takes the Çakılı Hedef bonus', Math.abs(rooted / free - SKILL_LINKS.archerRootedMult) < 1e-6, `${free} → ${rooted}`);
  }
}

// =====================================================================
section('Class techs');
// =====================================================================
for (const cls of CLASS_ORDER) {
  const techs = CLASS_TECHS[cls];
  check(`${cls}: has at least one named technique`, techs.length >= 1 && techs.every((t) => t.name.length > 3 && t.text.length > 30));
  check(`${cls}: technique names are Title Case`, techs.every((t) => t.name.split(/[ -]/).every((w) => w[0] === w[0].toLocaleUpperCase('tr-TR'))));
}
for (const label of ['shield_bash', 'hit_run', 'backstab', 'leap_shot', 'lance', 'melt', 'blessed', 'frozen_acid'] as const) {
  check(`label "${label}" has a word`, COMBAT_LABELS[label].text.length > 3);
}
{
  // Erime: fire on a chilled target melts the ice.
  const a = makeArena(['mage']);
  reset(a, 'mage_fire_staff');
  const base = place(a, 3);
  const plain = base.takeDamage(100, 'normal', 'fire', 'c0');
  const chilled = place(a, 3, 2);
  chilled.state.chillTicks = 40;
  const melted = chilled.takeDamage(100, 'normal', 'fire', 'c0');
  check('fire on a chilled target is an Erime', chilled.lastCombo === 'melt' && melted >= Math.floor(plain * MELT_CHILLED_MULT) - 1, `${plain} → ${melted}`);
  check('…and the ice is spent', chilled.state.chillTicks === 0);
  const dot = place(a, 3, -2);
  dot.state.chillTicks = 40;
  dot.takeDamage(100, 'normal', 'fire');
  check('a sourceless fire tick never melts', dot.lastCombo !== 'melt' && dot.state.chillTicks > 0);
}
{
  // Arkan Mızrağı: the big shot at a lone target is a piercing lance.
  const a = makeArena(['mage']);
  let p = reset(a, 'mage_fire_staff');
  place(a, 3);
  const made: Projectile[] = [];
  spyAttacks(p, made);
  p['basicAttackCount'] = PASSIVE_TUNING.mage.every - 1;
  swing(a, 1);
  const lance = made[0];
  check('the big shot at a lone target is a lance', lance?.state.tech === 'lance' && !lance.getIsAoe() && lance.pierceRemaining >= CLASS_TECH_TUNING.arcaneLance.pierce, `${lance?.state.tech}`);
  p = reset(a, 'mage_fire_staff');
  for (let i = 0; i < 4; i++) place(a, 3 + (i % 2) * 0.6, (i - 1.5) * 0.6);
  made.length = 0;
  p['basicAttackCount'] = PASSIVE_TUNING.mage.every - 1;
  swing(a, 1);
  const blast = made[0];
  check('into a crowd it stays a blast', blast?.state.empowered === true && blast.state.tech === undefined && blast.getIsAoe(), `${blast?.state.tech}`);
  p = reset(a, 'mage_fire_staff');
  place(a, 3);
  made.length = 0;
  p['basicAttackCount'] = 0;
  swing(a, 1);
  check('an ordinary fireball is no lance', made[0]?.state.tech === undefined);
}
{
  // Sıçrama Atışı: the first arrow out of a roll pierces.
  const a = makeArena(['archer']);
  let p = reset(a, 'archer_bow');
  place(a, 4);
  const made: Projectile[] = [];
  spyAttacks(p, made);
  tick(a, { dodge: true, aim: Math.PI });
  for (let i = 0; i < DODGE_DURATION_TICKS; i++) tick(a);
  swing(a, 1);
  const leap = made[0];
  check('the first arrow out of a roll is a Sıçrama Atışı', leap?.state.tech === 'leap_shot' && leap.pierceRemaining >= CLASS_TECH_TUNING.leapShot.pierce, `${leap?.state.tech} pierce ${leap?.pierceRemaining}`);
  made.length = 0;
  swing(a, 1);
  check('the next arrow is an ordinary one', made[0] !== undefined && made[0].state.tech === undefined);
  p = reset(a, 'archer_bow');
  check('archer is reset', p.state.class === 'archer');
}
{
  // Vur-Kaç: rolling right after a landed hit gives back the roll's cooldown.
  const a = makeArena(['rogue']);
  const p = reset(a, 'rogue_daggers');
  place(a, 1.0);
  swing(a, 1);
  tick(a);
  p['abilityCooldownTicks'] = 100;
  tick(a, { dodge: true, aim: Math.PI });
  check('a roll right after a hit is a Vur-Kaç', (p['dodgeCooldownTicks'] as number) < DODGE_COOLDOWN_TICKS * 0.75 && (p['abilityCooldownTicks'] as number) < 99, `${p['dodgeCooldownTicks']} / ${DODGE_COOLDOWN_TICKS}`);
  tick(a);
  const p2 = reset(a, 'rogue_daggers');
  tick(a, { dodge: true, aim: Math.PI });
  check('a roll with no hit before it is an ordinary one', (p2['dodgeCooldownTicks'] as number) >= DODGE_COOLDOWN_TICKS - 2, `${p2['dodgeCooldownTicks']}`);
}
{
  // Arkadan Vuruş: a monster facing away takes more from the rogue.
  const a = makeArena(['rogue']);
  const p = reset(a, 'rogue_daggers');
  const d = place(a, 1.0);
  const made: Projectile[] = [];
  spyAttacks(p, made);
  swing(a, 1);
  const cut = made[0];
  check('a dagger cut was made', !!cut);
  if (cut) {
    d.state.facing = 'left'; // towards the rogue
    const front = weaponPreHitMult(cut, d, p);
    d.state.facing = 'right'; // away
    const back = weaponPreHitMult(cut, d, p);
    check('a cut in the back hits harder', Math.abs(back / front - CLASS_TECH_TUNING.backstab.mult) < 1e-6, `${front} → ${back}`);
  }
}
{
  // Kalkan İtmesi: a finisher behind the raised shield hits harder and stuns longer.
  const a = makeArena(['warrior']);
  const p = reset(a, 'warrior_sword');
  const d = place(a, 1.2);
  const made: Projectile[] = [];
  spyAttacks(p, made);
  primeFinisher(a, p);
  swing(a, 1);
  const fin = made.find((m) => m.finisher);
  check('a finisher was thrown', !!fin);
  if (fin) {
    p.shieldActive = false;
    const open = weaponPreHitMult(fin, d, p);
    p.shieldActive = true;
    const bash = weaponPreHitMult(fin, d, p);
    check('behind the shield the finisher is a Kalkan İtmesi', Math.abs(bash / open - CLASS_TECH_TUNING.shieldBash.damageMult) < 1e-6, `${open} → ${bash}`);
    d.state.staggerTicks = 0;
    tick(a);
    check('…and the target reels', d.state.staggerTicks >= CLASS_TECH_TUNING.shieldBash.stunTicks - 2, `${d.state.staggerTicks}`);
  }
}

{
  // Kutsanmış Oklar: holy bolts right after Şifa Dalgası pierce and hit harder.
  const a = makeArena(['healer']);
  const p = reset(a, 'healer_holy_staff');
  place(a, 3);
  const made: Projectile[] = [];
  spyAttacks(p, made);
  swing(a, 1);
  const plain = made[0];
  p['abilityCooldownTicks'] = 0;
  tick(a, { ability: true });
  made.length = 0;
  swing(a, 2);
  // The bolt has already struck by now: its pierce is spent on the dummy it passed through.
  const blessed = made[0];
  check('a bolt after Şifa Dalgası is blessed', blessed?.state.tech === 'blessed'
    && blessed.pierceRemaining + blessed.piercedIds.length >= CLASS_TECH_TUNING.blessedShots.pierce
    && blessed.state.damage >= Math.floor((plain?.state.damage ?? 0) * CLASS_TECH_TUNING.blessedShots.damageMult) - 1,
  `${plain?.state.damage} → ${blessed?.state.damage}`);
  check('…its word is said once per wave', p['blessedSaid'] === true && made[1]?.state.tech === 'blessed' && made[1].techAnnounced);
  settle(a, CLASS_TECH_TUNING.blessedShots.ticks + 5);
  made.length = 0;
  swing(a, 1);
  check('the blessing runs out', made[0] !== undefined && made[0].state.tech === undefined);
}
{
  // Donmuş Asit: Buz Şişesi on the alchemist's own acid pool freezes what stands in it.
  const a = makeArena(['alchemist']);
  const p = reset(a, 'alchemist_acid_flask');
  const inPool = place(a, 3);
  const outside = place(a, 3, 4);
  p['abilityCooldownTicks'] = 0;
  tick(a, { ability: true, aim: 0 });
  settle(a, 6);
  p['skill2CooldownTicks'] = 0;
  inPool.state.freezeTicks = 0;
  tick(a, { skill2: true, aim: 0 });
  settle(a, 2);
  check('frost on the acid pool freezes what stands in it', inPool.state.freezeTicks > 0, `${inPool.state.freezeTicks}`);
  check('…but nothing outside the acid', outside.state.freezeTicks === 0);
}

finish('combo');
