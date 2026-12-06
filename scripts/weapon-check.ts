/**
 * Weapon checks — server-side, no network.
 *
 *   npx tsx scripts/weapon-check.ts      (npm run check:weapons)
 *
 * Drives the real GameRoom with a recording stand-in for Socket.IO on a flattened
 * floor with inert target dummies, and asserts that
 *   - the weapon table is complete (three per class, a neutral default first)
 *   - every weapon's damage, cooldown and range multiplier changes the outcome
 *   - every special does what its text says
 *   - a run starts with the default weapon; walking up to a weapon equips it (old one to the
 *     inventory), inventory switch, magnet pickup and the class restriction work; drops and the shop only offer what the party can use
 */
import type { Server, Socket } from 'socket.io';
import { GameRoom } from '../server/GameRoom';
import { Monster } from '../server/entities/Monster';
import type { Player } from '../server/entities/Player';
import type { Projectile } from '../server/entities/Projectile';
import {
  CLASS_ORDER,
  CLASS_WEAPONS,
  DEFAULT_WEAPON,
  WEAPONS,
  WEAPON_BY_ID,
  WEAPON_RARITY,
  WEAPON_SWAP_COOLDOWN_TICKS,
  WEAPON_AUTO_EQUIP,
  LOOT_MAGNET,
  isWeaponUpgrade,
  lootWanted,
  WEAPON_TUNING,
  PASSIVE_TUNING,
  resolveWeapon,
  rollWeaponDrop,
  type DamageEventMeta,
  type DungeonRoom,
  type LootState,
  type MonsterType,
  type PlayerClass,
  type PlayerInput,
  type ShopItem,
  type TileType,
  type Vec2,
  type WeaponDef,
} from '../shared/types';

import { check, section, finish } from './lib/check';
const near = (a: number, b: number, tol: number): boolean => Math.abs(a - b) <= tol * Math.max(Math.abs(b), 0.0001);

// ---------- stand-in for Socket.IO ----------
const broadcasts: Array<{ event: string; data: unknown }> = [];
const io: Server = Object.assign(Object.create(null), {
  // The room reuses its damage array between ticks, so keep a copy.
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

  lost(): number {
    return this.state.maxHp - this.state.hp;
  }

  reset(): void {
    this.state.hp = this.state.maxHp;
  }
}

// ---------- arena ----------
const ORIGIN: Vec2 = { x: 6.5, y: 0 };

type Arena = {
  room: GameRoom;
  ids: string[];
  players: Player[];
  monsters: Map<string, Monster>;
  projectiles: Map<string, Projectile>;
  loot: Map<string, LootState>;
};

function makeArena(classes: PlayerClass[]): Arena {
  const room = new GameRoom(io, 'WPN', () => {});
  const ids = classes.map((_, i) => `w${i}`);
  room.isSolo = classes.length === 1;
  for (const id of ids) room.addPlayer(socket(id), `P-${id}`);
  if (room.isSolo) room.skipToClassSelect(); else room.startClassSelect(ids[0]);
  classes.forEach((cls, i) => { room.handleClassSelect(ids[i], cls); room.handleReady(ids[i]); });

  // Flatten the floor: one open hall, no doors to seal, nothing left alive.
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
    loot: room['loot'] as Map<string, LootState>,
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

/** One tick. Players stay put, topped up and untouchable — this is not a balance test. */
function tick(a: Arena, attacker = -1, interact = -1): void {
  a.players.forEach((p, i) => {
    const input = inputOf(a, i);
    input.dx = 0;
    input.dy = 0;
    input.attack = i === attacker;
    input.aimAngle = i === attacker ? 0 : undefined;
    input.interact = i === interact;
    p.state.mana = p.state.maxMana;
    p.state.alive = true;
    p.grantImmunity(5);
  });
  a.room['gameTick']();
}

const settle = (a: Arena, n: number): void => { for (let i = 0; i < n; i++) tick(a); };

function place(a: Arena, dx: number, dy = 0, type: MonsterType = 'skeleton'): Dummy {
  const d = new Dummy({ x: ORIGIN.x + dx, y: ORIGIN.y + dy }, type);
  a.monsters.set(d.state.id, d);
  return d;
}

function clearField(a: Arena): void {
  a.monsters.clear();
  a.projectiles.clear();
  a.loot.clear();
  a.room['skills'].clear();
}

/** Equip, wait out the cooldown, swing once and let the projectile resolve. */
function strike(a: Arena, weaponId: string, wait = 40): void {
  const p = a.players[0];
  p.state.weapon = weaponId;
  p.state.position = { x: ORIGIN.x, y: ORIGIN.y };
  p.state.comboCount = 0;
  // Büyücü pasifi: every Nth cast is empowered — keep it out of the ratios.
  p['basicAttackCount'] = 0;
  settle(a, 45);
  tick(a, 0);
  settle(a, wait);
}

// Crits and elemental procs would blur the ratios; everything below needs a
// quiet dice. Drop and shop rolls set their own value where they need one.
const realRandom = Math.random;
let dice = 0.999;
Math.random = () => dice;

// =====================================================================
section('Table');
// =====================================================================
check('eighteen weapons', WEAPONS.length === 18, `${WEAPONS.length}`);
for (const cls of CLASS_ORDER) {
  const list = CLASS_WEAPONS[cls];
  check(`${cls}: three weapons`, list.length === 3, `${list.length}`);
  const def = list[0];
  check(`${cls}: default is first and neutral`,
    def.id === DEFAULT_WEAPON[cls] && def.damageMult === 1 && def.cooldownMult === 1 && def.rangeMult === 1
    && def.special === 'none' && def.rarity === 'common');
  check(`${cls}: the other two are found, not given`, list.slice(1).every((w) => w.rarity !== 'common' && w.special !== 'none'));
  check(`${cls}: three different specials`, new Set(list.map((w) => w.special)).size === 3);
  check(`${cls}: resolveWeapon falls back to the default`,
    resolveWeapon(cls, 'nope').id === DEFAULT_WEAPON[cls] && resolveWeapon(cls, undefined).id === DEFAULT_WEAPON[cls]);
}
for (const w of WEAPONS) {
  check(`${w.id}: has a name, a description and an effect line`, w.name.length > 2 && w.description.length > 10 && w.effect.length > 8);
  check(`${w.id}: name is Title Case`, w.name.split(' ').every((word) => word[0] === word[0].toLocaleUpperCase('tr-TR')));
  check(`${w.id}: effect line has no trailing full stop`, !w.effect.endsWith('.'));
}
check('another class cannot resolve a foreign weapon', resolveWeapon('mage', 'warrior_axe').id === DEFAULT_WEAPON.mage);

// =====================================================================
section('Multipliers');
// =====================================================================
/** Damage of one basic attack on a target one tile ahead. */
const damageOf = (a: Arena, w: WeaponDef): number => {
  clearField(a);
  const d = place(a, 1.0);
  strike(a, w.id, 6);
  return d.lost();
};

/** Attacks made in a fixed window with the button held down. */
const swingsOf = (a: Arena, w: WeaponDef, ticks: number): number => {
  clearField(a);
  const p = a.players[0];
  p.state.weapon = w.id;
  settle(a, 45);
  let swings = 0;
  let last = p.state.lastAttackTime;
  for (let i = 0; i < ticks; i++) {
    tick(a, 0);
    if (p.state.lastAttackTime !== last) {
      swings++;
      last = p.state.lastAttackTime;
    }
  }
  return swings;
};

/** Farthest distance (tiles) at which one aimed attack still hurts a target. */
const reachOf = (a: Arena, w: WeaponDef): number => {
  let reach = 0;
  for (let dist = 0.75; dist <= 11; dist += 0.25) {
    clearField(a);
    const d = place(a, dist);
    strike(a, w.id, 34);
    if (d.lost() > 0) reach = dist;
    else if (reach > 0) break;
  }
  return reach;
};

const arenas = new Map<PlayerClass, Arena>();
for (const cls of CLASS_ORDER) arenas.set(cls, makeArena([cls]));
const arenaOf = (cls: PlayerClass): Arena => {
  const a = arenas.get(cls);
  if (!a) throw new Error(cls);
  return a;
};

for (const cls of CLASS_ORDER) {
  const a = arenaOf(cls);
  check(`${cls}: the run starts with the default weapon`, a.players[0].state.weapon === DEFAULT_WEAPON[cls], `${a.players[0].state.weapon}`);
  const [base, ...others] = CLASS_WEAPONS[cls];
  const baseDamage = damageOf(a, base);
  const baseSwings = swingsOf(a, base, 600);
  const baseReach = reachOf(a, base);
  check(`${base.id}: hits and has reach`, baseDamage > 0 && baseSwings > 0 && baseReach > 0, `dmg ${baseDamage} swings ${baseSwings} reach ${baseReach}`);

  for (const w of others) {
    // Çifte Yay looses two arrows; at one tile both land.
    const hits = w.special === 'double' ? 2 : 1;
    const damage = damageOf(a, w);
    check(`${w.id}: damage follows damageMult ${w.damageMult}`,
      near(damage / baseDamage, w.damageMult * hits, 0.1), `${damage} vs ${baseDamage} → ${(damage / baseDamage).toFixed(2)}`);

    const swings = swingsOf(a, w, 600);
    if (w.cooldownMult === 1) {
      check(`${w.id}: same attack rate as the default`, swings === baseSwings, `${swings} vs ${baseSwings}`);
    } else {
      check(`${w.id}: attack rate follows cooldownMult ${w.cooldownMult}`,
        near(baseSwings / swings, w.cooldownMult, 0.12), `${swings} vs ${baseSwings} → ${(baseSwings / swings).toFixed(2)}`);
    }

    const reach = reachOf(a, w);
    const detail = `${reach} vs ${baseReach}`;
    if (w.kind === 'mace') {
      check(`${w.id}: a melee weapon — far shorter than the staff`, reach > 0 && reach < baseReach * 0.5, detail);
    } else if (w.rangeMult > 1) {
      check(`${w.id}: reaches farther (rangeMult ${w.rangeMult})`, reach > baseReach, detail);
      check(`${w.id}: reach is in line with rangeMult`, near(reach / baseReach, w.rangeMult, 0.25), `${detail} → ${(reach / baseReach).toFixed(2)}`);
    } else if (w.rangeMult < 1) {
      check(`${w.id}: reaches less far (rangeMult ${w.rangeMult})`, reach < baseReach && reach > 0, detail);
      // The bomb's own wide blast gives back part of the distance its short throw loses.
      if (w.special !== 'splash_big') check(`${w.id}: reach is in line with rangeMult`, near(reach / baseReach, w.rangeMult, 0.25), `${detail} → ${(reach / baseReach).toFixed(2)}`);
    } else {
      check(`${w.id}: same reach as the default`, Math.abs(reach - baseReach) <= 0.5, detail);
    }
  }
}

// =====================================================================
section('Specials');
// =====================================================================
const hitCount = (list: Dummy[]): number => list.filter((d) => d.lost() > 0).length;

// --- cleave ---
{
  const a = arenaOf('warrior');
  const fan = (): Dummy[] => {
    clearField(a);
    return [-0.75, 0, 0.75].map((angle) => place(a, Math.cos(angle) * 1.25, Math.sin(angle) * 1.25));
  };
  let targets = fan();
  strike(a, 'warrior_sword', 8);
  check('sword: one target per swing', hitCount(targets) === 1, `${hitCount(targets)}`);
  targets = fan();
  strike(a, 'warrior_axe', 8);
  check('axe (cleave): every target in the arc', hitCount(targets) === 3, `${hitCount(targets)}`);
  check('axe (cleave): each takes the full blow', targets.every((d) => d.lost() === targets[0].lost()));

  clearField(a);
  const crowd: Dummy[] = [];
  for (let i = 0; i < 8; i++) crowd.push(place(a, 1.0 + (i % 2) * 0.1, (i - 3.5) * 0.12));
  strike(a, 'warrior_axe', 8);
  check('axe (cleave): capped at maxTargets', hitCount(crowd) === WEAPON_TUNING.cleave.maxTargets, `${hitCount(crowd)}`);
}

// --- pierce ---
{
  const a = arenaOf('warrior');
  const line = (dists: number[]): Dummy[] => { clearField(a); return dists.map((d) => place(a, d)); };
  let targets = line([1.0, 1.8, 2.5]);
  strike(a, 'warrior_sword', 8);
  check('sword: stops at the first enemy in a line', hitCount(targets) === 1, `${hitCount(targets)}`);
  targets = line([1.0, 1.8, 2.5]);
  strike(a, 'warrior_spear', 10);
  check('spear (pierce): runs the whole line through', hitCount(targets) === 3, `${hitCount(targets)}`);
  clearField(a);
  const side = place(a, 1.0, 1.25);
  const ahead = place(a, 1.2);
  strike(a, 'warrior_spear', 10);
  check('spear: a narrow thrust — misses what stands beside the line', ahead.lost() > 0 && side.lost() === 0);
  clearField(a);
  const sideSword = place(a, 1.0, 1.25);
  strike(a, 'warrior_sword', 8);
  check('sword: the wide swing catches that same flank', sideSword.lost() > 0);

  const b = arenaOf('archer');
  const row = (n: number): Dummy[] => {
    clearField(b);
    const out: Dummy[] = [];
    for (let i = 0; i < n; i++) out.push(place(b, 2 + i));
    return out;
  };
  let shots = row(6);
  strike(b, 'archer_bow', 30);
  check('bow: the arrow stops in the first enemy', hitCount(shots) === 1, `${hitCount(shots)}`);
  shots = row(6);
  strike(b, 'archer_crossbow', 30);
  check('crossbow (pierce): first target plus extraTargets',
    hitCount(shots) === 1 + WEAPON_TUNING.pierce.extraTargets, `${hitCount(shots)}`);
}

// --- double ---
{
  const a = arenaOf('archer');
  const volley = (id: string): number => {
    clearField(a);
    a.players[0].state.weapon = id;
    settle(a, 45);
    tick(a, 0);
    return a.projectiles.size;
  };
  check('bow: one arrow per draw', volley('archer_bow') === 1);
  check('twin bow (double): two arrows per draw', volley('archer_twin_bow') === 2);
}

// --- slow / no splash ---
{
  const a = arenaOf('mage');
  clearField(a);
  let target = place(a, 3);
  let beside = place(a, 3, 1.2);
  strike(a, 'mage_fire_staff', 30);
  check('fire staff: burns, does not chill', target.state.burnTicks > 0 && target.state.chillTicks === 0);
  check('fire staff: the blast splashes the neighbour', beside.lost() > 0);
  clearField(a);
  target = place(a, 3);
  beside = place(a, 3, 1.2);
  a.players[0].state.weapon = 'mage_frost_staff';
  a.players[0].state.position = { x: ORIGIN.x, y: ORIGIN.y };
  settle(a, 45);
  tick(a, 0);
  let chilled = 0;
  let slowed = 1;
  for (let i = 0; i < 30; i++) {
    tick(a);
    chilled = Math.max(chilled, target.state.chillTicks);
    slowed = Math.min(slowed, target['slowMultiplier'] as number);
  }
  check('frost staff (slow): chills for its own duration', chilled > 40 && chilled <= WEAPON_TUNING.slow.chillTicks, `${chilled}`);
  check('frost staff (slow): slows the target', slowed <= WEAPON_TUNING.slow.mult, `${slowed}`);
  check('frost staff: no splash — the trade-off', target.lost() > 0 && beside.lost() === 0);
}

// --- chain ---
{
  const a = arenaOf('mage');
  const setup = (): { target: Dummy; others: Dummy[]; far: Dummy } => {
    clearField(a);
    return {
      target: place(a, 3),
      others: [place(a, 3, 2.0), place(a, 3, -2.2), place(a, 3, 3.0)],
      far: place(a, 3, 5),
    };
  };
  let s = setup();
  strike(a, 'mage_fire_staff', 30);
  check('fire staff: nothing jumps to distant enemies', hitCount(s.others) === 0);
  s = setup();
  strike(a, 'mage_storm_tome', 3);
  // Read before the burn it leaves starts ticking.
  let n = 0;
  while (s.target.lost() === 0 && n++ < 30) tick(a);
  const jumped = s.others.filter((d) => d.lost() > 0);
  check('storm tome (chain): jumps to exactly `jumps` enemies', jumped.length === WEAPON_TUNING.chain.jumps, `${jumped.length}`);
  check('storm tome (chain): takes the nearest ones', s.others[0].lost() > 0 && s.others[1].lost() > 0 && s.others[2].lost() === 0);
  check('storm tome (chain): a jump deals damageMult of the bolt',
    jumped.every((d) => near(d.lost() / s.target.lost(), WEAPON_TUNING.chain.damageMult, 0.12)),
    `${jumped.map((d) => d.lost()).join(',')} vs ${s.target.lost()}`);
  check('storm tome (chain): out of radius is safe', s.far.lost() === 0);
}

// --- smite ---
{
  const a = arenaOf('healer');
  clearField(a);
  let target = place(a, 1.0);
  strike(a, 'healer_holy_staff', 0);
  let stagger = 0;
  for (let i = 0; i < 8; i++) { tick(a); stagger = Math.max(stagger, target.state.staggerTicks); }
  check('holy staff: does not stun', stagger === 0 && target.lost() > 0);

  clearField(a);
  target = place(a, 1.0);
  strike(a, 'healer_sun_mace', 0);
  stagger = 0;
  for (let i = 0; i < 8; i++) { tick(a); stagger = Math.max(stagger, target.state.staggerTicks); }
  const plain = target.lost();
  check('sun mace (smite): stuns on hit', stagger > 0 && stagger <= WEAPON_TUNING.smite.stunTicks, `${stagger}`);

  clearField(a);
  target = place(a, 1.0);
  a.players[0].state.weapon = 'healer_sun_mace';
  settle(a, 45);
  target.state.staggerTicks = 30;
  tick(a, 0);
  settle(a, 6);
  check('sun mace (smite): hits a staggered target harder',
    near(target.lost() / plain, WEAPON_TUNING.smite.staggeredMult, 0.08), `${target.lost()} vs ${plain}`);

  clearField(a);
  const boss = place(a, 1.2, 0, 'boss_forge_guardian');
  strike(a, 'healer_sun_mace', 4);
  check('sun mace (smite): bosses are not stunned', boss.lost() > 0 && boss.state.staggerTicks === 0);
}

// --- heal_bolt ---
{
  const a = makeArena(['healer', 'warrior']);
  const [healer, warrior] = a.players;
  const healsFrom = (weaponId: string): number => {
    clearField(a);
    place(a, 3);
    healer.state.weapon = weaponId;
    settle(a, 45);
    healer.state.hp = healer.state.maxHp;
    warrior.state.hp = 20;
    broadcasts.length = 0;
    tick(a, 0);
    settle(a, 25);
    let healed = 0;
    for (const b of broadcasts) {
      if (b.event !== 'game:damage_batch') continue;
      for (const e of b.data as DamageEventMeta[]) {
        if (e.isHeal && e.sourceId === a.ids[0] && e.targetId === a.ids[1]) healed += e.damage;
      }
    }
    return healed;
  };
  const touch = Math.floor(PASSIVE_TUNING.healer.base + healer.state.attack * PASSIVE_TUNING.healer.attackMult);
  const bolt = Math.floor(WEAPON_TUNING.heal_bolt.base + healer.state.attack * WEAPON_TUNING.heal_bolt.attackMult);
  const staff = healsFrom('healer_holy_staff');
  const lantern = healsFrom('healer_lantern');
  check('holy staff: only the passive heal', staff === touch, `${staff} vs ${touch}`);
  check('lantern (heal_bolt): heals the wounded ally on top of the passive', lantern === touch + bolt, `${lantern} vs ${touch + bolt}`);
  const maceHeal = healsFrom('healer_sun_mace');
  check('sun mace: out of reach, heals nothing', maceHeal === 0, `${maceHeal}`);
}

// --- bleed / ranged ---
{
  const a = arenaOf('rogue');
  const afterHit = (weaponId: string): { hit: number; later: number; d: Dummy } => {
    clearField(a);
    const d = place(a, 1.0);
    strike(a, weaponId, 4);
    const hit = d.lost();
    settle(a, 100);
    return { hit, later: d.lost() - hit, d };
  };
  const daggers = afterHit('rogue_daggers');
  check('daggers: a clean cut, nothing after', daggers.hit > 0 && daggers.later === 0, `${daggers.later}`);
  const saber = afterHit('rogue_saber');
  const perSecond = Math.floor(a.players[0].state.attack * WEAPON_TUNING.bleed.attackMult);
  const seconds = WEAPON_TUNING.bleed.ticks / 20;
  check('saber (bleed): keeps bleeding after the hit',
    saber.later >= perSecond * (seconds - 1) && saber.later <= perSecond * seconds, `${saber.later} (${perSecond}/s)`);
  check('saber (bleed): the wound closes', saber.d.bleedTicks === 0);

  clearField(a);
  const farTarget = place(a, 3.2);
  strike(a, 'rogue_daggers', 20);
  check('daggers: cannot reach three tiles', farTarget.lost() === 0);
  strike(a, 'rogue_shuriken', 20);
  check('shuriken (ranged): hits from three tiles', farTarget.lost() > 0);
  check('shuriken (ranged): thrown, the rogue does not lunge', Math.abs(a.players[0].state.position.x - ORIGIN.x) < 0.01);
}

// --- burn / splash_big ---
{
  const a = arenaOf('alchemist');
  const flask = (weaponId: string, sideDist: number): { target: Dummy; beside: Dummy } => {
    clearField(a);
    const target = place(a, 3);
    const beside = place(a, 3, sideDist);
    strike(a, weaponId, 3);
    let n = 0;
    while (target.lost() === 0 && n++ < 30) tick(a);
    return { target, beside };
  };
  const acid = flask('alchemist_acid_flask', 1.0);
  check('acid flask: poisons, does not burn', acid.target.state.poisonTicks > 0 && acid.target.state.burnTicks === 0);
  const fire = flask('alchemist_fire_flask', 1.0);
  check('fire flask (burn): a long burn on the target',
    fire.target.state.burnTicks > 40 && fire.target.state.burnTicks <= WEAPON_TUNING.burn.ticks, `${fire.target.state.burnTicks}`);
  check('fire flask (burn): the splash burns the neighbour as long',
    fire.beside.state.burnTicks > 40, `${fire.beside.state.burnTicks}`);
  const hitOnly = fire.target.lost();
  settle(a, 110);
  const fireDot = fire.target.lost() - hitOnly;
  const mage = arenaOf('mage');
  clearField(mage);
  const scorched = place(mage, 3);
  strike(mage, 'mage_fire_staff', 3);
  let n = 0;
  while (scorched.lost() === 0 && n++ < 30) tick(mage);
  const fireballHit = scorched.lost();
  settle(mage, 110);
  check('fire flask (burn): burns longer than an ordinary fire hit',
    fireDot > scorched.lost() - fireballHit, `${fireDot} vs ${scorched.lost() - fireballHit}`);

  // Missing still burns: the flask bursts where it lands.
  clearField(a);
  const lone = place(a, 4.4, 0.9);
  a.players[0].state.weapon = 'alchemist_fire_flask';
  a.players[0].state.position = { x: ORIGIN.x, y: ORIGIN.y };
  settle(a, 45);
  // Aim past it on purpose: no auto-snap, the flask lands beside the target.
  lone.state.position.y = ORIGIN.y + 2.4;
  tick(a, 0);
  lone.state.position.y = ORIGIN.y + 0.9;
  settle(a, 16);
  check('fire flask (burn): a ground burst burns too', lone.lost() > 0 && lone.state.burnTicks > 40, `lost ${lone.lost()} burn ${lone.state.burnTicks}`);

  const wideAcid = flask('alchemist_acid_flask', 1.95);
  check('acid flask: small splash', wideAcid.target.lost() > 0 && wideAcid.beside.lost() === 0);
  const bomb = flask('alchemist_bomb', 1.95);
  check('bomb (splash_big): the wide blast reaches it', bomb.target.lost() > 0 && bomb.beside.lost() > 0);
  check('bomb: iron, not acid — no poison', bomb.target.state.poisonTicks === 0);
}

// =====================================================================
section('Pickup, Swap, Class Restriction');
// =====================================================================
{
  const a = makeArena(['warrior', 'mage']);
  const [warrior, mage] = a.players;
  const spawn = (id: string, pos: Vec2): void => { a.room['spawnWeaponLoot'](id, pos); };
  const ground = (): string[] => [...a.loot.values()].filter((l) => l.type === 'weapon').map((l) => l.weaponId ?? '');

  const bag = (p: Player): string[] => p.state.weaponBag ?? [];
  const ageIn = (): void => settle(a, WEAPON_AUTO_EQUIP.minAgeTicks + 2);

  // Auto-equip: walking next to a better weapon of your class takes it; the old one goes to the bag.
  clearField(a);
  spawn('warrior_axe', { x: ORIGIN.x + 0.6, y: ORIGIN.y });
  tick(a);
  check('a fresh drop waits a moment on the ground', ground().join() === 'warrior_axe' && warrior.state.weapon === 'warrior_sword');
  broadcasts.length = 0;
  ageIn();
  check('another class never takes it', mage.state.weapon === DEFAULT_WEAPON.mage && bag(mage).length === 0);
  check('walking up to a better weapon equips it (no button)', warrior.state.weapon === 'warrior_axe', `${warrior.state.weapon}`);
  check('the old weapon goes to the inventory, nothing on the ground', bag(warrior).join() === 'warrior_sword' && ground().length === 0,
    `${bag(warrior).join()} / ${ground().join()}`);
  const state = broadcasts.filter((b) => b.event === 'game:state').pop()?.data as { players: Record<string, { weapon?: string; weaponBag?: string[] }> } | undefined;
  check('weapon and inventory are in the broadcast state',
    state?.players[a.ids[0]]?.weapon === 'warrior_axe' && state?.players[a.ids[0]]?.weaponBag?.join() === 'warrior_sword');

  // A weaker find goes straight to the bag (rare vs rare: lower damage per second).
  check('isWeaponUpgrade: rarity first, then damage per second',
    isWeaponUpgrade(WEAPON_BY_ID.warrior_axe, WEAPON_BY_ID.warrior_sword)
    && !isWeaponUpgrade(WEAPON_BY_ID.warrior_sword, WEAPON_BY_ID.warrior_axe)
    && isWeaponUpgrade(WEAPON_BY_ID.warrior_axe, WEAPON_BY_ID.warrior_spear) === (1.45 / 1.5 > 0.9));
  clearField(a);
  spawn('warrior_spear', { x: ORIGIN.x + 4, y: ORIGIN.y });
  ageIn();
  check('out of reach: nothing happens', warrior.state.weapon === 'warrior_axe' && ground().join() === 'warrior_spear');
  warrior.state.position = { x: ORIGIN.x + 3.2, y: ORIGIN.y };
  ageIn();
  warrior.state.position = { x: ORIGIN.x, y: ORIGIN.y };
  check('a weaker find goes to the inventory, the hand keeps the better one',
    warrior.state.weapon === 'warrior_axe' && bag(warrior).join() === 'warrior_sword,warrior_spear' && ground().length === 0,
    `${warrior.state.weapon} / ${bag(warrior).join()}`);
  check('drops skip what sits in an inventory', rollWeaponDrop(['warrior'], a.room['weaponsInPlay']() as Set<string>, realRandom) === null);

  // Inventory switch: the server event, the cooldown, validation.
  settle(a, WEAPON_SWAP_COOLDOWN_TICKS);
  check('equip from the bag swaps in place', a.room.handleEquipWeapon(a.ids[0], { weaponId: 'warrior_spear' })
    && warrior.state.weapon === 'warrior_spear' && bag(warrior).join() === 'warrior_sword,warrior_axe', `${warrior.state.weapon} / ${bag(warrior).join()}`);
  check('a doubled press does not swap straight back', !a.room.handleEquipWeapon(a.ids[0], { weaponId: 'warrior_axe' }) && warrior.state.weapon === 'warrior_spear');
  settle(a, WEAPON_SWAP_COOLDOWN_TICKS);
  check('a weapon not in the bag is refused', !a.room.handleEquipWeapon(a.ids[0], { weaponId: 'warrior_spear' })
    && !a.room.handleEquipWeapon(a.ids[0], { weaponId: 'mage_storm_tome' }) && !a.room.handleEquipWeapon(a.ids[0], 'warrior_axe')
    && !a.room.handleEquipWeapon(a.ids[1], { weaponId: 'warrior_axe' }) && warrior.state.weapon === 'warrior_spear');
  check('equip back', a.room.handleEquipWeapon(a.ids[0], { weaponId: 'warrior_sword' }) && warrior.state.weapon === 'warrior_sword');
  settle(a, WEAPON_SWAP_COOLDOWN_TICKS);
  a.room.handleEquipWeapon(a.ids[0], { weaponId: 'warrior_axe' });
  // Leave the arena as the old checks expect: default in hand, empty bag.
  warrior.state.weapon = 'warrior_sword';
  warrior.state.weaponBag = [];

  // Gold and potions: pulled in from LOOT_MAGNET.radius, a potion stays while its bar is full.
  clearField(a);
  a.room['spawnLoot']('gold', { x: ORIGIN.x + 2, y: ORIGIN.y + 0.8 }, 10);
  const goldBefore = warrior.state.gold;
  const firstPos = [...a.loot.values()][0]?.position.x ?? 0;
  tick(a);
  const pulled = [...a.loot.values()][0];
  check('gold inside the magnet slides toward the hero', !!pulled && pulled.position.x < firstPos, `${pulled?.position.x}`);
  settle(a, 20);
  check('…and is collected without a button', a.loot.size === 0 && warrior.state.gold > goldBefore, `${a.loot.size} ${warrior.state.gold}`);
  a.room['spawnLoot']('gold', { x: ORIGIN.x + LOOT_MAGNET.radius + 1.5, y: ORIGIN.y + 0.8 }, 10);
  settle(a, 20);
  check('gold out of the magnet stays put', a.loot.size === 1);
  clearField(a);
  a.room['spawnLoot']('health_potion', { x: ORIGIN.x + 0.2, y: ORIGIN.y + 0.4 }, 20);
  settle(a, 10);
  check('a health potion stays on the ground at full health', a.loot.size === 1);
  check('lootWanted: potions only when the bar is not full', !lootWanted('health_potion', { hp: 10, maxHp: 10, mana: 0, maxMana: 10 })
    && lootWanted('health_potion', { hp: 9, maxHp: 10, mana: 0, maxMana: 10 }) && lootWanted('gold', { hp: 10, maxHp: 10, mana: 10, maxMana: 10 }));
  clearField(a);

  check('equipWeapon refuses a foreign weapon', warrior.equipWeapon('mage_storm_tome') === null && warrior.state.weapon === 'warrior_sword');
  check('equipWeapon refuses an unknown id', warrior.equipWeapon('nope') === null);

  // --- drops ---
  clearField(a);
  let foreign = 0;
  let defaults = 0;
  let held = 0;
  warrior.state.weapon = 'warrior_axe';
  const seen = new Set<string>();
  for (let i = 0; i < 300; i++) {
    const def = rollWeaponDrop(['warrior', 'mage'], new Set(['warrior_axe']), realRandom);
    if (!def) continue;
    seen.add(def.id);
    if (def.class !== 'warrior' && def.class !== 'mage') foreign++;
    if (WEAPON_RARITY[def.rarity].weight === 0) defaults++;
    if (def.id === 'warrior_axe') held++;
  }
  check('drops: only the party\'s classes', foreign === 0);
  check('drops: never a default weapon', defaults === 0);
  check('drops: never one already in play', held === 0);
  check('drops: every other candidate turns up', seen.size === 3, [...seen].join());
  check('drops: nothing left to offer → no drop',
    rollWeaponDrop(['warrior'], new Set(['warrior_axe', 'warrior_spear']), realRandom) === null);

  dice = 0; // every chance roll succeeds
  clearField(a);
  const boss = place(a, 2, 0, 'boss_forge_guardian');
  boss.state.alive = false;
  a.room['handleMonsterKilled'](boss, a.ids[0]);
  const bossDrop = ground();
  check('a boss drops a weapon the party can use',
    bossDrop.length === 1 && ['warrior', 'mage'].includes(WEAPON_BY_ID[bossDrop[0]]?.class), bossDrop.join());
  check('…and not the one already held', bossDrop[0] !== 'warrior_axe');

  // --- shop ---
  const stock = a.room['rollStock']() as ShopItem[];
  const offer = stock.find((i) => i.type === 'weapon');
  check('the shop can stock a weapon for the party',
    !!offer?.weaponId && ['warrior', 'mage'].includes(WEAPON_BY_ID[offer.weaponId].class), offer?.id);
  dice = 0.999;
  check('…and often does not', !(a.room['rollStock']() as ShopItem[]).some((i) => i.type === 'weapon'));

  if (offer?.weaponId) {
    const def = WEAPON_BY_ID[offer.weaponId];
    const ownerIdx = def.class === 'warrior' ? 0 : 1;
    const owner = a.players[ownerIdx];
    const other = a.players[1 - ownerIdx];
    a.room['phase'] = 'shopping';
    a.room['shopStock'] = stock;
    owner.state.gold = 0;
    other.state.gold = 9999;
    const otherBefore = other.state.weapon;
    a.room.handleBuyItem(a.ids[1 - ownerIdx], offer.id);
    check('shop: another class cannot buy it', other.state.weapon === otherBefore && other.state.gold === 9999);
    a.room.handleBuyItem(a.ids[ownerIdx], offer.id);
    check('shop: not without the gold', owner.state.weapon !== def.id);
    owner.state.gold = offer.cost + 5;
    a.room.handleBuyItem(a.ids[ownerIdx], offer.id);
    check('shop: buying equips it, takes the gold, old one to the inventory', owner.state.weapon === def.id && owner.state.gold === 5
      && (owner.state.weaponBag ?? []).length === 1, `${owner.state.weapon} ${owner.state.gold}`);
    check('shop: sold once', !(a.room['shopStock'] as ShopItem[]).some((i) => i.id === offer.id));
    a.room['phase'] = 'playing';
  }

  // --- a new run starts clean ---
  warrior.state.weaponBag = ['warrior_axe'];
  warrior.selectClass('warrior');
  check('choosing a class resets the weapon and the inventory', warrior.state.weapon === DEFAULT_WEAPON.warrior && (warrior.state.weaponBag ?? []).length === 0);
  for (const arena of [a, ...arenas.values()]) arena.room.destroy();
}

Math.random = realRandom;
finish('weapons');
