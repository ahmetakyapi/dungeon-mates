/**
 * Takım sistemleri denetimi — sunucusuz: `npm run check:coopsys`
 *
 * Gerçek GameRoom'u (kayıt tutan Socket.IO yerine geçen nesneyle, ağsız)
 * sürer ve server/CoopDirector.ts'in sözünü sınar:
 *
 *   - uyumlar: dostun alanından geçen mermi (Kor Mermi), Ortak Hamle (ikiliye
 *     özgü ad, çekip vurma), Arınma (arındırır + kalkan), Çapraz Ateş
 *   - işaretler: jeton kovası sınırı, bağlam (canavar → saldır), yerdeki
 *     oyuncu işaret koyabilir, kişi başı tavan, botlar işaretli canavara döner
 *   - sözler: bekleme süresi
 *   - canlandırma: iki kişi daha hızlı, yerdeki oyuncu sürünür
 *   - Takım Hedefi: Kimse Düşmesin (kazanılır / bozulur), Uyum, oylama (botlar
 *     oy verir, ödül uygulanır)
 *   - ganimet: altın bölünür, aynı sınıftan iki kişi için zar, tek sahibe
 *     ayrılan silah, bağış
 *   - takım odaları: İkiz Mühür ve Eş Kollar bir insan + bir botla açılır
 *   - sefer sonu: takım ödülleri dostça dağılır, tek kişide takım durumu yok
 *   - gerçek kat: bir insan + iki bot birkaç yüz tick hatasız
 *
 * Math.random tohumlu; bir hata aynen tekrarlanır.
 */
import type { Server, Socket } from 'socket.io';
import { GameRoom } from '../server/GameRoom';
import type { Monster } from '../server/entities/Monster';
import type { Player } from '../server/entities/Player';
import { Projectile } from '../server/entities/Projectile';
import type { CoopDirector } from '../server/CoopDirector';
import type { BotController } from '../server/BotController';
import {
  COOP_ROOM_DONE, COOP_ROOM_READY, FOOT_DX, FOOT_DY, GOAL_DONE, GOAL_FAILED, PING_TUNING, PLAYER_BODY_RADIUS, PLAYER_SPACING, REVIVE_TUNING, STAIRS_GATHER,
  TEAM_REWARD_IDS, TICK_RATE, WEAPONS, computeTeamAwards, createRng, jointMoveFor,
  type CoopPlayerStats, type CoopState, type DungeonRoom, type GameState, type GroundZoneState, type LootState,
  type MonsterType, type PlayerClass, type PlayerInput, type TileType,
} from '../shared/types';

const SEED = Number(process.env.COOP_SEED) || 20261206;
let rng = createRng(SEED);
Math.random = () => rng();
const reseed = (n: number): void => { rng = createRng(SEED + n * 7919); };

import { check, section, finish } from './lib/check';

// --- socket stand-in --------------------------------------------------------
type Sent = { event: string; data: unknown };
let broadcasts: Sent[] = [];
const io: Server = Object.assign(Object.create(null), {
  to: () => ({ emit: (event: string, data: unknown) => { broadcasts.push({ event, data }); } }),
});
const socket = (id: string): Socket => Object.assign(Object.create(null), { id, join: () => {}, emit: () => {} });

// --- reaching into the room -------------------------------------------------
const playersOf = (room: GameRoom): Map<string, Player> => room['players'] as Map<string, Player>;
const monstersOf = (room: GameRoom): Map<string, Monster> => room['monsters'] as Map<string, Monster>;
const lootOf = (room: GameRoom): Map<string, LootState> => room['loot'] as Map<string, LootState>;
const inputsOf = (room: GameRoom): Map<string, PlayerInput> => room['playerInputs'] as Map<string, PlayerInput>;
const coopOf = (room: GameRoom): CoopDirector => room['coop'] as CoopDirector;
const botsOf = (room: GameRoom): Map<string, BotController> => room['bots'] as Map<string, BotController>;
const tick = (room: GameRoom, n = 1): void => { for (let i = 0; i < n; i++) room['gameTick'](); };
const nowTick = (room: GameRoom): number => room['tick'] as number;
const state = (room: GameRoom): CoopState => coopOf(room).getState() as CoopState;
const p = (room: GameRoom, id: string): Player => playersOf(room).get(id) as Player;
const heal = (pl: Player): void => { pl.state.alive = true; pl.state.hp = pl.state.maxHp; pl.state.mana = pl.state.maxMana; };

/** Humans h0..hn with the given classes, then bots. */
function startRun(humans: PlayerClass[], bots: PlayerClass[] = []): GameRoom {
  const room = new GameRoom(io, 'COOP', () => {});
  room.addPlayer(socket('h0'), 'Ahmet');
  for (let i = 1; i < humans.length; i++) room.addPlayer(socket(`h${i}`), `Oyuncu ${i + 1}`);
  const solo = humans.length === 1 && bots.length === 0;
  room.isSolo = solo;
  if (solo) room.skipToClassSelect();
  for (const cls of bots) room.addBot('h0', cls);
  if (!solo) room.startClassSelect('h0');
  for (let i = 0; i < humans.length; i++) room.handleClassSelect(`h${i}`, humans[i]);
  // [unique-class] The lobby refuses a held class; the loot-roll cases still need two of a
  // kind (a resumed or older room can hold them), so the test sets the class directly.
  for (let i = 0; i < humans.length; i++) room['players'].get(`h${i}`)?.selectClass(humans[i]);
  for (let i = 0; i < humans.length; i++) room.handleReady(`h${i}`);
  room['stopGameLoop']();
  return room;
}

/** One big hall: a start room on the left and a 'normal' room on the right, joined. */
function arena(room: GameRoom): { start: DungeonRoom; hall: DungeonRoom } {
  const W = 40;
  const H = 20;
  const tiles: TileType[][] = Array.from({ length: H }, (_, y) =>
    Array.from({ length: W }, (_, x): TileType => (x === 0 || y === 0 || x === W - 1 || y === H - 1 ? 'wall' : 'floor')));
  for (let y = 1; y < H - 1; y++) if (y < 8 || y > 11) tiles[y][16] = 'wall';
  const start: DungeonRoom = {
    id: 0, x: 0, y: 0, width: 17, height: H, centerX: 8, centerY: 10,
    isBossRoom: false, isStartRoom: true, locked: false, wavesRemaining: 0, category: 'start', cleared: true, monsterIds: [],
  };
  const hall: DungeonRoom = {
    id: 1, x: 16, y: 0, width: 24, height: H, centerX: 28, centerY: 10,
    isBossRoom: false, isStartRoom: false, locked: false, wavesRemaining: 0, category: 'normal', cleared: true, monsterIds: [],
  };
  room['tiles'] = tiles;
  room['rooms'] = [start, hall];
  monstersOf(room).clear();
  lootOf(room).clear();
  (room['projectiles'] as Map<string, unknown>).clear();
  room['_cachedDungeon'] = null;
  room['buildTileRoomGrid'](W, H);
  room['buildRoomSpawnTiles']();
  room['bossRoomOpened'] = true;
  const world = room['botWorld'] as { stairsX: number; stairsWaitTicks: number };
  world.stairsX = -1;
  world.stairsWaitTicks = 0;
  (room['humanRooms'] as Set<number>).clear();
  (room['humanRooms'] as Set<number>).add(0);
  (room['humanRooms'] as Set<number>).add(1);
  coopOf(room)['rooms'] = [];
  for (const bot of botsOf(room).values()) bot.onFloorChanged();
  return { start, hall };
}

const place = (pl: Player, x: number, y: number): void => {
  pl.state.position.x = x;
  pl.state.position.y = y;
  pl.setSpawnPosition({ x, y });
};
/** Put the feet on a tile's centre. */
const stand = (pl: Player, tx: number, ty: number): void => place(pl, tx + 0.5 - FOOT_DX, ty + 0.5 - FOOT_DY);

function spawn(room: GameRoom, type: MonsterType, x: number, y: number, hp = 0): Monster {
  const rooms = room['rooms'] as DungeonRoom[];
  const m = room['createScaledMonster'](type, { x, y }, rooms[rooms.length - 1]) as Monster;
  if (hp > 0) { m.state.maxHp = hp; m.state.hp = hp; }
  m.update = () => null; // stand still: these checks are about the party
  return m;
}
const downed = (pl: Player): void => { pl.takeDamage(1e7); };
const input = (room: GameRoom, id: string): PlayerInput => {
  let inp = inputsOf(room).get(id);
  if (!inp) { inp = { dx: 0, dy: 0, attack: false, ability: false }; inputsOf(room).set(id, inp); }
  return inp;
};
const fxIds = (room: GameRoom): string[] => state(room).fx.map((f) => f.id);

// =============================================================================
section('Uyumlar');
// =============================================================================
{
  reseed(1);
  const room = startRun(['mage', 'archer']);
  arena(room);
  const mage = p(room, 'h0');
  const archer = p(room, 'h1');
  place(mage, 20, 6);
  place(archer, 20, 10);
  const m = spawn(room, 'skeleton', 27, 10, 5000);
  // An ember patch of the mage's in the arrow's path.
  const zone: GroundZoneState = { id: 'z1', ownerId: mage.state.id, kind: 'ember', position: { x: 23, y: 10 }, radius: 1.2, ticksLeft: 60, totalTicks: 60 };
  (room['skills'] as { getZonesRecord: () => unknown }).getZonesRecord = () => ({ z1: zone });
  const arrow = new Projectile(archer.state.id, { x: 21, y: 10 }, { x: 1, y: 0 }, 20, 'arrow');
  (room['projectiles'] as Map<string, Projectile>).set(arrow.state.id, arrow);
  const hp0 = m.state.hp;
  for (let i = 0; i < 40 && (room['projectiles'] as Map<string, Projectile>).has(arrow.state.id); i++) tick(room);
  check('Kor Mermi: alevden geçen ok ateşe döner', arrow.damageType === 'fire', String(arrow.damageType));
  check('Kor Mermi: ok sertleşir', arrow.state.damage > 20, String(arrow.state.damage));
  check('Kor Mermi: canavar yanar', m.state.burnTicks > 0 && m.state.hp < hp0, `burn ${m.state.burnTicks}`);
  check('Kor Mermi duyurusu (iki isim)', state(room).fx.some((f) => f.id === 'kor_mermi' && f.a === archer.state.id && f.b === mage.state.id));
  // Own zone does nothing.
  const own = new Projectile(mage.state.id, { x: 21, y: 10 }, { x: 1, y: 0 }, 20, 'fireball');
  (room['projectiles'] as Map<string, Projectile>).set(own.state.id, own);
  tick(room, 3);
  check('kendi alanından geçen mermi güçlenmez', own.state.damage === 20, String(own.state.damage));
  room.destroy();
}
{
  reseed(2);
  const room = startRun(['warrior', 'mage']);
  arena(room);
  const w = p(room, 'h0');
  const mg = p(room, 'h1');
  place(w, 24, 8);
  place(mg, 24, 12);
  const mons = [spawn(room, 'skeleton', 27, 10, 9000), spawn(room, 'slime', 21, 10, 9000)];
  const d0 = Math.hypot(mons[0].state.position.x - 24, mons[0].state.position.y - 10);
  const coop = coopOf(room);
  coop.onSkillUsed(w);
  room['tick'] = nowTick(room) + 10;
  coop.onSkillUsed(mg);
  const fx = state(room).fx.find((f) => f.id === 'ortak_hamle');
  check('Ortak Hamle: iki yetenek pencere içinde', !!fx);
  check('Ortak Hamle: ikiliye özgü ad', fx?.name === jointMoveFor('warrior', 'mage').name, fx?.name);
  check('Örs ve Çekiç canavarları ortaya çeker', Math.hypot(mons[0].state.position.x - 24, mons[0].state.position.y - 10) < d0);
  check('Ortak Hamle hasar verir', mons.every((m) => m.state.hp < 9000), mons.map((m) => m.state.hp).join('/'));
  room['tick'] = nowTick(room) + 5;
  coop.onSkillUsed(w);
  coop.onSkillUsed(mg);
  check('Ortak Hamle takım beklemesinde tekrar çıkmaz', state(room).fx.filter((f) => f.id === 'ortak_hamle').length === 1);
  // Too far apart.
  room['tick'] = nowTick(room) + 400;
  place(mg, 2, 2);
  coop.onSkillUsed(w);
  coop.onSkillUsed(mg);
  check('uzaktaki iki oyuncu hamle yapmaz', state(room).fx.filter((f) => f.id === 'ortak_hamle').length === 1);
  room.destroy();
}
{
  reseed(3);
  const room = startRun(['healer', 'warrior']);
  arena(room);
  const healer = p(room, 'h0');
  const w = p(room, 'h1');
  place(healer, 22, 10);
  place(w, 23, 10);
  w.applyPoison(80);
  w.applySlow(0.5, 80);
  coopOf(room).onHealWave(healer, healer.state.position, 3);
  check('Arınma: zehir ve yavaşlama silinir', !w.getState().poisoned && !w.getState().slowed);
  check('Arınma: dosta kalkan', w.getBarrierHp() > 0, String(w.getBarrierHp()));
  check('Arınma duyurusu', fxIds(room).includes('arinma'));
  room.destroy();
}
{
  reseed(4);
  const room = startRun(['archer', 'rogue']);
  arena(room);
  const a = p(room, 'h0');
  const b = p(room, 'h1');
  place(a, 20, 10);
  place(b, 30, 10);
  const m = spawn(room, 'skeleton', 25, 10, 9000);
  const shot = new Projectile(a.state.id, { x: 25, y: 10 }, { x: 1, y: 0 }, 30, 'arrow');
  const coop = coopOf(room);
  coop.onProjectileHit(a, m.state.id, m, 30, shot);
  const hp0 = m.state.hp;
  room['tick'] = nowTick(room) + 5;
  coop.onProjectileHit(b, m.state.id, m, 30, shot);
  check('Çapraz Ateş: iki yandan vuruş fazladan yara', m.state.hp < hp0, `${hp0} → ${m.state.hp}`);
  check('Çapraz Ateş: canavar sendeler', m.state.staggerTicks > 0);
  check('Çapraz Ateş duyurusu', fxIds(room).includes('capraz_ates'));
  room.destroy();
}
{
  reseed(5);
  const room = startRun(['warrior', 'archer']);
  arena(room);
  const w = p(room, 'h0');
  const a = p(room, 'h1');
  place(w, 24, 10);
  place(a, 20, 10);
  const m = spawn(room, 'skeleton', 25, 10, 9000);
  const shot = new Projectile(a.state.id, { x: 25, y: 10 }, { x: 1, y: 0 }, 30, 'arrow');
  const coop = coopOf(room);
  // Kendi sersemlettiğine vuran fırsat almaz.
  m.applyStun(20, a.state.id);
  const hpSelf = m.state.hp;
  coop.onProjectileHit(a, m.state.id, m, 30, shot);
  check('Fırsat Vuruşu: kendi sersemletmesi sayılmaz', m.state.hp === hpSelf && !fxIds(room).includes('firsat'));
  m.applyStun(20, w.state.id);
  const hp0 = m.state.hp;
  coop.onProjectileHit(a, m.state.id, m, 30, shot);
  check('Fırsat Vuruşu: dostun sersemlettiğine ek yara', m.state.hp < hp0, `${hp0} → ${m.state.hp}`);
  check('Fırsat Vuruşu duyurusu', fxIds(room).includes('firsat'));
  const hp1 = m.state.hp;
  coop.onProjectileHit(a, m.state.id, m, 30, shot);
  check('Fırsat Vuruşu: canavar başına bekleme', m.state.hp === hp1);
  room.destroy();
}

// =============================================================================
section('İşaretler ve sözler');
// =============================================================================
{
  reseed(5);
  const room = startRun(['archer'], ['warrior']);
  arena(room);
  const h = p(room, 'h0');
  place(h, 20, 10);
  const m = spawn(room, 'skeleton', 26, 10, 9000);
  const ok: boolean[] = [];
  for (let i = 0; i < PING_TUNING.bucket + 1; i++) ok.push(room.handleCoopAction('h0', { t: 'ping', kind: 'auto', x: 22 + i, y: 4 }));
  check('jeton kovası: ilk üç işaret kabul', ok.slice(0, PING_TUNING.bucket).every(Boolean));
  check('jeton kovası: hemen dördüncüsü reddedilir', ok[PING_TUNING.bucket] === false);
  tick(room, PING_TUNING.refillTicks + 1);
  check('jeton dolunca yeniden işaret', room.handleCoopAction('h0', { t: 'ping', kind: 'auto', x: 26.5, y: 10.5 }));
  const mine = state(room).pings.filter((x) => x.by === 'h0');
  check('kişi başı tavan', mine.length <= PING_TUNING.maxPerPlayer, String(mine.length));
  const last = mine[mine.length - 1];
  check('bağlam: canavarın üstü "saldır"', last?.kind === 'attack' && last.on === 'monster' && last.target === m.state.id, `${last?.kind}/${last?.on}`);
  check('botlar işaretli canavarı görür', coopOf(room).attackPingTarget() === m.state.id);
  check('geçersiz konum reddedilir', !room.handleCoopAction('h0', { t: 'ping', kind: 'here', x: -5, y: 3 }));
  check('bilinmeyen tür reddedilir', !room.handleCoopAction('h0', { t: 'ping', kind: 'nuke' as 'here', x: 3, y: 3 }));
  tick(room, PING_TUNING.ttlTicks + 2);
  check('işaretler süresi dolunca silinir', state(room).pings.length === 0);
  // Downed players still call for help.
  downed(h);
  tick(room, PING_TUNING.refillTicks * 3);
  check('yerdeki oyuncu işaret koyabilir', room.handleCoopAction('h0', { t: 'ping', kind: 'auto', x: 5, y: 5 }));
  check('yerdekinin boş işareti "yardım"', state(room).pings.at(-1)?.kind === 'help');
  check('haritadan işaret', room.handleCoopAction('h0', { t: 'ping', kind: 'here', x: 30, y: 15, map: true })
    && state(room).pings.at(-1)?.map === 1);
  heal(h);
  check('söz kabul', room.handleCoopAction('h0', { t: 'emote', id: 'thanks' }));
  check('söz beklemesi', !room.handleCoopAction('h0', { t: 'emote', id: 'nice' }));
  check('bilinmeyen söz reddedilir', !room.handleCoopAction('h0', { t: 'emote', id: 'xyz' as 'nice' }));
  tick(room, 30);
  check('beklemeden sonra yeni söz eskisinin yerini alır',
    room.handleCoopAction('h0', { t: 'emote', id: 'nice' }) && state(room).emotes.filter((e) => e.by === 'h0').length === 1);
  room.destroy();
}

// =============================================================================
section('Canlandırma ve son nefes');
// =============================================================================
function reviveTicks(revivers: number): number {
  const room = startRun(['warrior', 'mage', 'archer']);
  arena(room);
  const d = p(room, 'h0');
  place(d, 22, 10);
  place(p(room, 'h1'), 23, 10);
  place(p(room, 'h2'), 21.5, 10);
  downed(d);
  for (let i = 1; i <= revivers; i++) input(room, `h${i}`).interactHeld = true;
  let n = 0;
  while (!d.state.alive && n < 200) { tick(room); n++; }
  room.destroy();
  return n;
}
{
  reseed(6);
  const one = reviveTicks(1);
  const two = reviveTicks(2);
  check('tek kişi canlandırır', one < 200, `${one} tick`);
  check('iki kişi daha hızlı (Omuz Omuza)', two < one * 0.75, `${one} → ${two} tick`);
  const room = startRun(['warrior', 'mage']);
  arena(room);
  const d = p(room, 'h0');
  place(d, 22, 10);
  downed(d);
  input(room, 'h0').dx = 1;
  tick(room, 20);
  check('yerdeki oyuncu sürünür', d.state.position.x > 22.3 && d.state.position.x < 22 + REVIVE_TUNING.crawlSpeed * 21,
    d.state.position.x.toFixed(2));
  room.destroy();
}

// =============================================================================
section('Takım Hedefi ve oylama');
// =============================================================================
{
  reseed(7);
  const room = startRun(['warrior'], ['healer']);
  arena(room);
  const coop = coopOf(room);
  coop.forceGoal('flawless');
  room['countFloorCleared'](1);
  check('Kimse Düşmesin: düşüşsüz kat kazanılır', state(room).goal?.status === GOAL_DONE);
  check('hedef tamamlanınca oylama açılır', !!state(room).vote && state(room).vote?.result === -1);
  const v = state(room).vote as NonNullable<CoopState['vote']>;
  const goldBefore = p(room, 'h0').state.gold;
  check('oy kabul', room.handleCoopAction('h0', { t: 'vote', id: v.id, option: TEAM_REWARD_IDS.indexOf('kese') }));
  check('geçersiz seçenek reddedilir', !room.handleCoopAction('h0', { t: 'vote', id: v.id, option: 9 }));
  tick(room, 45);
  const res = state(room).vote;
  check('bot oy verir, oylama sonuçlanır', res?.result === TEAM_REWARD_IDS.indexOf('kese'), String(res?.result));
  check('Ortak Kese uygulanır', p(room, 'h0').state.gold > goldBefore, `${goldBefore} → ${p(room, 'h0').state.gold}`);
  coop.forceGoal('flawless');
  downed(p(room, 'h0'));
  room['handlePlayerDeath'](p(room, 'h0'));
  check('Kimse Düşmesin: düşüş bozar', state(room).goal?.status === GOAL_FAILED);
  heal(p(room, 'h0'));
  coop.forceGoal('synergy', 2);
  const w = p(room, 'h0');
  const hl = [...playersOf(room).values()].find((x) => x.state.isBot) as Player;
  place(w, 22, 10);
  place(hl, 23, 10);
  coop.onHealWave(hl, hl.state.position, 3);
  room['tick'] = nowTick(room) + 200;
  coop.onHealWave(hl, hl.state.position, 3);
  check('Uyum hedefi uyumlarla dolar', state(room).goal?.status === GOAL_DONE, `${state(room).goal?.prog}/${state(room).goal?.target}`);
  room.destroy();
}

// =============================================================================
section('Ganimet');
// =============================================================================
{
  reseed(8);
  const room = startRun(['archer', 'archer', 'warrior']);
  arena(room);
  const [a, b, c] = ['h0', 'h1', 'h2'].map((id) => p(room, id));
  place(a, 20, 10); place(b, 30, 10); place(c, 25, 4);
  const g0 = [a, b, c].map((x) => x.state.gold);
  room['spawnLoot']('gold', { x: 20, y: 10 }, 90);
  tick(room);
  const gained = [a, b, c].map((x, i) => x.state.gold - g0[i]);
  check('altın takıma eşit bölünür', gained.every((g) => g > 0) && Math.max(...gained) - Math.min(...gained) <= 2, gained.join('/'));
  // Gift
  const before = c.state.gold;
  check('altın bağışı', room.handleCoopAction('h0', { t: 'give', to: 'h2' }) && c.state.gold > before);
  check('bağış beklemesi', !room.handleCoopAction('h0', { t: 'give', to: 'h2' }));
  // Archer weapon: two archers → İhtiyaç / Pas.
  const bow = WEAPONS.find((w) => w.class === 'archer' && w.rarity !== 'common') as (typeof WEAPONS)[number];
  room['spawnWeaponLoot'](bow.id, { x: 25, y: 10 });
  tick(room, 5);
  const roll = state(room).rolls.find((r) => r.weaponId === bow.id);
  check('aynı sınıftan iki kişi: zar açılır', !!roll && Object.keys(roll.choices).length === 2);
  const lootId = roll?.lootId as string;
  place(a, 25, 10);
  tick(room, 15);
  check('zar sürerken silah alınamaz (üstünde dursa da)', lootOf(room).has(lootId) && a.getWeapon().id !== bow.id);
  place(a, 20, 4); // the winner walks up later (standing on it, the claim would equip at once)
  room.handleCoopAction('h0', { t: 'roll', id: roll?.id as number, need: true });
  room.handleCoopAction('h1', { t: 'roll', id: roll?.id as number, need: false });
  tick(room);
  const after = state(room).rolls.find((r) => r.id === roll?.id);
  check('ihtiyaç diyen kazanır', after?.winner === 'h0' && (after?.roll ?? 0) > 0, `${after?.winner} ${after?.roll}`);
  place(b, 25, 10);
  place(a, 20, 4);
  tick(room, 15);
  check('kazanana ayrılan silahı başkası alamaz (kendiliğinden de)', lootOf(room).has(lootId) && b.getWeapon().id !== bow.id);
  place(a, 25, 10);
  place(b, 30, 10);
  room['tick'] = nowTick(room) + 20;
  tick(room);
  check('kazanan yanına yürüyünce silahı kendiliğinden kuşanır, eskisi envantere', a.getWeapon().id === bow.id
    && (a.state.weaponBag ?? []).includes('archer_bow'), `${a.getWeapon().id} / ${(a.state.weaponBag ?? []).join()}`);
  // Warrior weapon: a single heir → reserved.
  const blade = WEAPONS.find((w) => w.class === 'warrior' && w.rarity !== 'common') as (typeof WEAPONS)[number];
  room['spawnWeaponLoot'](blade.id, { x: 22, y: 14 });
  tick(room, 5);
  check('tek hak sahibine ayrılır', state(room).claims.some((cl) => cl.owner === 'h2'));
  // Everyone passes → free.
  const bow2 = WEAPONS.find((w) => w.class === 'archer' && w.id !== bow.id && w.rarity !== 'common') as (typeof WEAPONS)[number];
  room['spawnWeaponLoot'](bow2.id, { x: 34, y: 14 });
  tick(room, 5);
  const r2 = state(room).rolls.find((r) => r.weaponId === bow2.id);
  room.handleCoopAction('h0', { t: 'roll', id: r2?.id as number, need: false });
  room.handleCoopAction('h1', { t: 'roll', id: r2?.id as number, need: false });
  tick(room);
  check('herkes pas: silah serbest', coopOf(room).mayTakeLoot(a, r2?.lootId as string) && coopOf(room).mayTakeLoot(b, r2?.lootId as string));
  room.destroy();
}

// =============================================================================
section('Takım odaları (insan + bot)');
// =============================================================================
for (const kind of ['twin', 'sync'] as const) {
  reseed(kind === 'twin' ? 9 : 10);
  const room = startRun(['archer'], ['warrior']);
  const { hall } = arena(room);
  const coop = coopOf(room);
  const cr = coop.placeIn(hall, kind);
  check(`${kind}: oda kurulur`, !!cr);
  if (!cr) { room.destroy(); continue; }
  check(`${kind}: iki nokta yeterince uzak`, Math.hypot(cr.pts[0] - cr.pts[2], cr.pts[1] - cr.pts[3]) >= 5);
  check(`${kind}: temiz odada hazır`, state(room).rooms[0].status === COOP_ROOM_READY);
  const h = p(room, 'h0');
  const bot = [...playersOf(room).values()].find((x) => x.state.isBot) as Player;
  stand(h, cr.pts[0], cr.pts[1]);
  place(bot, 18, 10);
  const lootBefore = lootOf(room).size;
  let done = false;
  for (let i = 0; i < 600 && !done; i++) {
    heal(h);
    stand(h, cr.pts[0], cr.pts[1]);
    // The human pulls the lever now and then; the bot must answer in time.
    if (kind === 'sync' && i % 25 === 0) input(room, 'h0').interact = true;
    tick(room);
    done = state(room).rooms[0].status === COOP_ROOM_DONE;
  }
  check(`${kind}: insan + bot odayı açar`, done, `ilerleme ${state(room).rooms[0].prog}/${state(room).rooms[0].need}`);
  check(`${kind}: ödül düşer`, lootOf(room).size > lootBefore);
  room.destroy();
}
{
  // A lone pull does nothing; two pulls far apart in time do not count.
  reseed(11);
  const room = startRun(['archer', 'mage']);
  const { hall } = arena(room);
  const cr = coopOf(room).placeIn(hall, 'sync');
  if (cr) {
    const a = p(room, 'h0');
    const b = p(room, 'h1');
    stand(a, cr.pts[0], cr.pts[1]);
    stand(b, cr.pts[2], cr.pts[3]);
    input(room, 'h0').interact = true;
    tick(room);
    tick(room, 30);
    input(room, 'h1').interact = true;
    tick(room);
    check('Eş Kollar: geç çekiş tur saymaz', state(room).rooms[0].prog === 0);
    input(room, 'h0').interact = true;
    input(room, 'h1').interact = true;
    tick(room);
    check('Eş Kollar: aynı anda çekiş tur sayar', state(room).rooms[0].prog === 1);
  }
  room.destroy();
}

// =============================================================================
section('Sefer sonu ve tek kişi');
// =============================================================================
{
  const mk = (id: string, o: Partial<CoopPlayerStats>): CoopPlayerStats => ({
    playerId: id, name: id, revives: 0, reviveAssists: 0, synergies: 0, pings: 0, goldGiven: 0, shieldGiven: 0,
    damageTaken: 0, healingDone: 0, goldCollected: 0, damageDealt: 0, kills: 0, ...o,
  });
  const awards = computeTeamAwards([
    mk('a', { revives: 3, damageDealt: 9000, kills: 40, goldCollected: 500 }),
    mk('b', { damageTaken: 4000, damageDealt: 2000 }),
    mk('c', { synergies: 6, goldCollected: 300 }),
    mk('d', { healingDone: 2500 }),
  ]);
  check('takım ödülleri: herkese bir', awards.length === 4 && new Set(awards.map((x) => x.playerId)).size === 4,
    awards.map((x) => `${x.playerName}:${x.title}`).join(', '));
  check('kimse eli boş kalmaz', computeTeamAwards([mk('a', { kills: 9 }), mk('b', {})]).some((x) => x.playerId === 'b' && x.id === 'yoldas'));
  check('tek kişiye takım ödülü yok', computeTeamAwards([mk('a', { kills: 9 })]).length === 0);

  const solo = startRun(['warrior']);
  arena(solo);
  check('tek kişide takım durumu gönderilmez', coopOf(solo).getState() === undefined);
  check('tek kişide işaret reddedilir', !solo.handleCoopAction('h0', { t: 'ping', kind: 'here', x: 5, y: 5 }));
  solo.destroy();
}

// =============================================================================
section('Takım ayrışması (aynı karoya yığılma yok)');
// =============================================================================
{
  reseed(11);
  const room = startRun(['warrior', 'archer', 'mage']);
  arena(room);
  const ids = ['h0', 'h1', 'h2'];
  for (const id of ids) { stand(p(room, id), 8, 10); heal(p(room, id)); input(room, id); }
  const minGap = (): number => {
    let m = Infinity;
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
      const a = p(room, ids[i]).state.position; const b = p(room, ids[j]).state.position;
      m = Math.min(m, Math.hypot(a.x - b.x, a.y - b.y));
    }
    return m;
  };
  const before = { ...p(room, 'h0').state.position };
  tick(room, 1);
  const step = Math.hypot(p(room, 'h0').state.position.x - before.x, p(room, 'h0').state.position.y - before.y);
  check('itme tick başına küçük (bütçeli)', step <= PLAYER_SPACING.maxPush + 1e-6, step.toFixed(3));
  tick(room, 60);
  check('üst üste duran üç kahraman ayrışır', minGap() >= PLAYER_SPACING.minDist * 0.9, minGap().toFixed(2));
  // Wall: two heroes stacked against the left wall never end up inside it.
  for (const id of ids) heal(p(room, id));
  place(p(room, 'h0'), 1.45, 5); place(p(room, 'h1'), 1.45, 5); place(p(room, 'h2'), 1.5, 5.05);
  tick(room, 60);
  let inWall = false;
  for (const id of ids) if (p(room, id).state.position.x < 1 + PLAYER_BODY_RADIUS - 0.01) inWall = true;
  check('duvara itilmez', !inWall, ids.map((id) => p(room, id).state.position.x.toFixed(2)).join(','));
  // Corridor: a one-tile passage — the push into its walls turns along it, so
  // three stacked heroes line up instead of staying a pile.
  const tl = room['tiles'] as TileType[][];
  for (let x = 12; x <= 21; x++) { tl[9][x] = 'wall'; tl[11][x] = 'wall'; tl[10][x] = 'floor'; }
  for (const id of ids) { heal(p(room, id)); place(p(room, id), 16.5, 10.5); }
  p(room, 'h1').state.position.y += 0.02; p(room, 'h2').state.position.y -= 0.02;
  tick(room, 80);
  let outOfLane = false;
  for (const id of ids) {
    const cy = p(room, id).state.position.y;
    if (cy < 10 + PLAYER_BODY_RADIUS - 0.01 || cy > 11 - PLAYER_BODY_RADIUS + 0.01) outOfLane = true;
  }
  check('koridorda ard arda dizilir', minGap() >= PLAYER_SPACING.minDist * 0.85 && !outOfLane,
    ids.map((id) => p(room, id).state.position.x.toFixed(2)).join(','));
  for (let x = 12; x <= 21; x++) { tl[9][x] = 'floor'; tl[11][x] = 'floor'; }
  tl[9][16] = 'floor'; tl[11][16] = 'floor';
  // A downed player is not pushed by the one standing over it (the reviver
  // stands on them), but two downed players do not pile up either.
  place(p(room, 'h0'), 8, 10); place(p(room, 'h1'), 8, 10);
  downed(p(room, 'h1'));
  const fell = { ...p(room, 'h1').state.position };
  tick(room, 20);
  check('kaldıranın altındaki yerdeki itilmez', Math.hypot(p(room, 'h1').state.position.x - fell.x, p(room, 'h1').state.position.y - fell.y) < 1e-6);
  place(p(room, 'h2'), 8.02, 10);
  downed(p(room, 'h2'));
  tick(room, 60);
  const dg = Math.hypot(p(room, 'h1').state.position.x - p(room, 'h2').state.position.x, p(room, 'h1').state.position.y - p(room, 'h2').state.position.y);
  check('yerdeki iki kahraman üst üste kalmaz', dg >= PLAYER_SPACING.downedDist * 0.85, dg.toFixed(2));
  room.destroy();
}

// =============================================================================
section('Gerçek kat: bir insan + iki bot');
// =============================================================================
{
  reseed(12);
  broadcasts = [];
  const room = startRun(['archer'], ['warrior', 'healer']);
  const h = p(room, 'h0');
  let threw = '';
  try {
    for (let i = 0; i < 600; i++) {
      heal(h);
      tick(room);
    }
  } catch (e) {
    threw = String((e as Error).stack ?? e);
  }
  check('600 tick hatasız', threw === '', threw.slice(0, 300));
  const st = broadcasts.filter((b) => b.event === 'game:state').at(-1)?.data as GameState | undefined;
  check('durumda takım alanı', !!st?.coop, st ? Object.keys(st).join(',') : 'durum yok');
  check('katın bir Takım Hedefi var', !!st?.coop?.goal, st?.coop?.goal?.id);
  room['emitRunSummary']('defeat');
  const summary = broadcasts.find((b) => b.event === 'game:run_summary')?.data as { coop?: { awards: unknown[] } } | undefined;
  check('sefer özetinde takım ödülleri', !!summary?.coop && summary.coop.awards.length > 0, String(summary?.coop?.awards.length));
  room.destroy();
}

// =============================================================================
section('Takla tek seferlik');
// =============================================================================
{
  // One Q press (one input with dodge: true, then inputs without it) is one
  // roll. handleInput OR'ed the flag and nothing cleared it, so the hero
  // rolled again every time the cooldown ended, forever.
  reseed(13);
  const room = startRun(['warrior']);
  arena(room);
  const h = p(room, 'h0');
  stand(h, 8, 10); heal(h);
  const base = { dx: 0, dy: 0, attack: false, ability: false };
  room.handleInput('h0', { ...base, dodge: true });
  let starts = 0;
  let was = false;
  for (let i = 0; i < 160; i++) {
    room.handleInput('h0', { ...base, dodge: false });
    h.state.mana = h.state.maxMana;
    tick(room);
    if (h.state.dodging && !was) starts++;
    was = h.state.dodging;
  }
  check('bir basış bir takla', starts === 1, `${starts} takla`);
  room.destroy();
}

void TICK_RATE;
section('Merdiven Çağrısı');
{
  reseed(91);
  const room = startRun(['warrior', 'mage']);
  const coop = coopOf(room);
  const a = p(room, 'h0');
  const b = p(room, 'h1');
  a.state.position.x = 20.5; a.state.position.y = 20.5;
  b.state.position.x = 40.5; b.state.position.y = 20.5;
  const first = coop.requestDescend('h0', a.state.name, 20.5, 20.5);
  const d = state(room).descend;
  check('dağınık takımda merdivene basmak herkesi sürüklemez: geri sayım başlar', first === false && !!d && d.secs === STAIRS_GATHER.seconds && d.by === a.state.name, JSON.stringify(d));
  let fired = false; let n = 0;
  for (; n < STAIRS_GATHER.seconds * TICK_RATE + 5 && !fired; n++) fired = coop.tickDescend();
  check('süre dolunca inilir', fired && n >= STAIRS_GATHER.seconds * TICK_RATE - 1, `${n} tick`);
  coop.requestDescend('h0', a.state.name, 20.5, 20.5);
  b.state.position.x = 22.5;
  check('takım toplanınca beklemeden inilir', coop.tickDescend() === true && !state(room).descend);
  b.state.position.x = 40.5;
  coop.requestDescend('h0', a.state.name, 20.5, 20.5);
  a.state.position.x = 20.5 + STAIRS_GATHER.cancelRadius + 1;
  check('çağıran merdivenden uzaklaşırsa çağrı düşer', coop.tickDescend() === false && !state(room).descend);
  a.state.position.x = 20.5; b.state.position.x = 21.5;
  check('herkes yanındaysa hemen inilir', coop.requestDescend('h0', a.state.name, 20.5, 20.5) === true);
  b.state.alive = false; b.state.position.x = 40.5;
  check('yerdeki arkadaş beklenmez', coop.requestDescend('h0', a.state.name, 20.5, 20.5) === true);
  const solo = startRun(['warrior'], ['mage']);
  const sp = p(solo, 'h0');
  check('tek insan + bot: bekleme yok', coopOf(solo).requestDescend('h0', sp.state.name, sp.state.position.x + 30, sp.state.position.y) === true);
}

finish('coopsys');
