/**
 * Gerçek boss dövüşü simülasyonu — sunucusuz: `npm run check:bossfight`
 *
 * check:power boss sürelerini bir modelden hesaplar; bu betik aynı dövüşleri
 * gerçek GameRoom'da oynatır ve modelin doğru olup olmadığını söyler. Takım
 * kat boyunca kazanacağı seviyeye, tılsıma ve dükkân istatistiğine getirilir,
 * gerçek üreticinin kurduğu boss odasına (ya da Bekçi'nin Şampiyon odasına)
 * konur; "insan" da bir BotController'la oynar (telegrafı okur, kaçar, kaldırır
 * — tarayıcı denemesindeki otomatik pilot gibi), yanındakiler gerçek botlar.
 *
 * Ölçülen: boss'u öldürme süresi, takımın can kaybı (alınan hasar / azami can),
 * düşüşler, takımın silinmesi (yenilgi), oyuncu başına hasar. Tek kişide "silinme"
 * oyunun gerçekten bittiği andır: zorluğun can hakkı (Normal'de 2, soloLives) dövüşte
 * tükenir; araya giren yeniden doğuşlar (SOLO_RESPAWN) oynanır. Bantlar:
 *   - takım: ara boss 4 kişi Normal'de 60-110 sn, Bekçi (2/4/6/9) 40-110 sn (check:power ile aynı),
 *     final 120-180 sn
 *   - 2. kat Bekçi'si Normal'de koşuların çoğunda takımı silmez
 *   - takım ölçeği: 4 kişinin süresi 1-2 kişinin ±%35'i
 *   - tek kişi (bot yok) 2-10. kat × 32 koşu: silinme ≤ 1/8 (oran: 32 koşuda ≤ 4), kazanılan dövüş medyanı ara boss/Bekçi 40-110 sn,
 *     final 90-180 sn
 *   - takım baskısı: 4 kişi Normal hikâye boss'unda (3. kattan, 3/5/7/8/10) takım ortalama canının
 *     ≤ %100'ünü (final ≤ %150; tablodaki 3. kattan her 4 kişilik dövüş, Bekçi dahil) ve
 *     ≥ %30'unu kaybeder (kat başına); FIGHT_FLOORS'ta olmayan hikâye katları yalnız 4 kişiyle koşar
 *   - yerinde duran tek kişi (yürümez, takla atmaz): 2-5. katta koşuların ≥ %35'inde, 6-10. katta
 *     ≥ %65'inde silinir ve hareket edenin ≥ 2,5 katı can kaybeder
 *   - boss'a sarılan savaşçı (4 kişi, 6/8/10. kat, `FIGHT_HUG_RUNS` 4, `FIGHT_HUG_FLOORS`): ilk 60 sn'de
 *     azami canının ≥ %75'i kadar hasar alır (Yakın Nabız)
 *
 * `FIGHT_RUNS=n` kat × takım başına koşu (varsayılan 8), `FIGHT_FLOORS=2,3,5`
 * katlar, `FIGHT_PARTIES=1,2,4`, `FIGHT_SOLO_RUNS` (32) / `FIGHT_SOLO_FLOORS` (2-10) tek kişi
 * taraması (`FIGHT_SOLO_RUNS=0` kapatır), `FIGHT_STILL_RUNS` (16) yerinde duran tarama,
 * `FIGHT_PRESSURE_FLOORS` (3,5,7,8,10) takım baskısı katları,
 * `FIGHT_VERBOSE=1` her koşunun satırı, `FIGHT_LEVEL` / `FIGHT_RELICS` takımı başka bir seviye / tılsım
 * sayısıyla kurar (deneme; bantlar beklenen seviyeye göre). Math.random her koşuda sabit tohumla yeniden kurulur
 * (kat × takım × koşu), aynı tablo her seferinde aynı çıkar.
 */
import type { Server, Socket } from 'socket.io';
import { GameRoom, resetLootIds } from '../server/GameRoom';
import { Monster, resetMonsterIds } from '../server/entities/Monster';
import type { Player } from '../server/entities/Player';
import { BotController, botPickCard, resetBotScratch, type BotWorld } from '../server/BotController';
import { resetProjectileIds } from '../server/entities/Projectile';
import { resetZoneIds } from '../server/SkillEffects';
import type { RelicEffects } from '../server/RelicEffects';
import {
  CLASS_ORDER, MINI_BOSS_BY_FLOOR, TALENT_TREE, cardKind, cardPayload, type TalentBranch, TICK_RATE, createRng, difficultyDef, isFinalFloor, isBossMonster, isMiniBoss, totalXpForLevel,
  type DifficultyId, type DungeonRoom, type PlayerClass, type PlayerInput,
} from '../shared/types';

const SEED = Number(process.env.FIGHT_SEED) || 20261206;
let rng = createRng(SEED);
Math.random = () => rng();
const reseed = (n: number): void => {
  rng = createRng(SEED + n * 7919);
  resetMonsterIds();
  resetProjectileIds();
  resetZoneIds();
  resetLootIds();
  resetBotScratch();
};

/** 4 kişi Normal'de boss süresi bantları (sn): ara boss / Bekçi / final. */
const MID_BAND: readonly [number, number] = [60, 110];
const KEEPER_BAND: readonly [number, number] = [40, 110];
const FINAL_BAND: readonly [number, number] = [120, 180];
/** Tek kişi (bot yok) Normal: kazanılan dövüşün medyanı, ara boss + Bekçi / final. */
const SOLO_MID_BAND: readonly [number, number] = [40, 110];
const SOLO_FINAL_BAND: readonly [number, number] = [90, 180];
/** Tek kişi Normal: kat başına en çok bu oranda silinme (gerçekten biten sefer). */
const SOLO_WIPE_MAX = 1 / 8;
/** Yerinde duran tek kişi: en az bu oranda silinme — 2-5. kat / 6-10. kat (Derinlikler, Ateşin Kalbi). */
const STILL_WIPE_EARLY = 0.35;
const STILL_WIPE_LATE = 0.65;
const STILL_LATE_FROM = 6;
/** 4 kişi Normal hikâye boss'u (3. kattan): takımın ortalama can kaybı en az bu (alınan hasar / azami can). */
const PARTY_PRESSURE_MIN = 0.3;
/**
 * …ve en çok bu: ara boss / Bekçi (3-9. kat) ve final. Can kaybı kat kat düzgün artsın — 2. kattan
 * 3. kata takım canının yarısından bir buçuk katına sıçrıyordu, finalde 2,5 katına.
 */
const PARTY_PRESSURE_MAX = 1;
/**
 * Boss'a sarılan yakın dövüşçü (4 kişi Normal, 6-10. kat; yürür, dibinde kalır, vurur, kaçmaz):
 * ilk 60 sn'de aldığı hasar azami canının en az bu katı. Canlı denetimde Karanmir'in dibinde duran
 * savaşçı açılış fazında can kaybetmiyordu; Yakın Nabız (`BOSS_TUNING.hug*`) bunu bağlar.
 */
const HUG_LOSS_MIN = 0.75;
const PARTY_PRESSURE_MAX_FINAL = 1.5;

import { check, finish } from './lib/check';
const verbose = !!process.env.FIGHT_VERBOSE;

const io: Server = Object.assign(Object.create(null), { to: () => ({ emit: () => {} }) });
const sock = (id: string): Socket => Object.assign(Object.create(null), { id, emit: () => {}, join: () => {} });
const HUMAN = 'human';

/**
 * Takımın o kattaki boss'a vardığında beklenen seviyesi ve tılsım sayısı
 * (kat × takım boyu). check:bots'un 1-3. kat koşularından (4 kişi: 2. kata
 * 4. seviyede, 3. kata 7 / 2 tılsımla varır) ve check:power'ın seviye
 * eğrisinden; Bekçi katın ortasında, kat boss'u sonunda karşılanır.
 */
const EXPECT: Record<number, Record<number, { level: number; relics: number }>> = {
  1: { 2: { level: 4, relics: 0 }, 3: { level: 6, relics: 1 }, 4: { level: 8, relics: 2 }, 5: { level: 9, relics: 4 }, 6: { level: 11, relics: 5 }, 7: { level: 12, relics: 7 }, 8: { level: 13, relics: 8 }, 9: { level: 14, relics: 10 }, 10: { level: 14, relics: 11 } },
  2: { 2: { level: 4, relics: 0 }, 3: { level: 7, relics: 1 }, 4: { level: 9, relics: 3 }, 5: { level: 10, relics: 5 }, 6: { level: 12, relics: 6 }, 7: { level: 13, relics: 8 }, 8: { level: 14, relics: 10 }, 9: { level: 15, relics: 11 }, 10: { level: 15, relics: 13 } },
  4: { 2: { level: 5, relics: 0 }, 3: { level: 7, relics: 2 }, 4: { level: 9, relics: 4 }, 5: { level: 10, relics: 5 }, 6: { level: 12, relics: 7 }, 7: { level: 13, relics: 8 }, 8: { level: 14, relics: 10 }, 9: { level: 15, relics: 12 }, 10: { level: 16, relics: 13 } },
};
/** Geride kalan her kat için dükkândan alınan kalıcı istatistik (check:power MODEL.shopPerFloor). */
const SHOP_PER_FLOOR = { attack: 1.6, defense: 1.6, maxHp: 6 };

export type FightResult = {
  floor: number; party: number; boss: string; won: boolean; wiped: boolean; sec: number;
  /** Takımın aldığı hasar / takımın azami canı. */
  hpLoss: number; downs: number; bossHp: number;
  /** Oyuncu başına verilen hasar ve sınıfı (ilk sıradaki insan). */
  damage: number[]; classes: PlayerClass[];
  /** İnsanın aldığı hasar / azami canı, ilk 60 sn'de ve bütün dövüşte; insanın düşüşleri. */
  humanLoss60: number; humanLoss: number; humanDowns: number;
};

/**
 * The human's talent branch: a player who came to fight takes the damage branch
 * (check:power DPS_BRANCH); bots keep their own (shared/bots.ts → BOT_TALENT_BRANCH).
 */
const HUMAN_BRANCH: Record<PlayerClass, TalentBranch> = {
  warrior: 'branch_b', mage: 'branch_a', archer: 'branch_a', healer: 'branch_a', rogue: 'branch_a', alchemist: 'branch_a',
};

function drainOffers(room: GameRoom): void {
  const fx = room['relics'] as RelicEffects;
  for (const p of (room['players'] as Map<string, Player>).values()) {
    for (let guard = 0; guard < 40; guard++) {
      const offer = fx.activeOffer(p);
      if (!offer) break;
      const own = p.state.isBot ? undefined : offer.cards.find((c) => cardKind(c) === 'talent'
        && TALENT_TREE[p.state.class].find((t) => t.id === cardPayload(c))?.branch === HUMAN_BRANCH[p.state.class]);
      const pick = own ?? botPickCard(p, offer.cards, fx.relicsOf(p)) ?? offer.cards[0];
      if (!room.handlePickCard(p.state.id, pick)) break;
    }
  }
}

/** Bir takım kur, kata kadar büyüt, boss odasına koy, dövüşü oyna. */
export function simulateBossFight(floor: number, party: number, humanClass: PlayerClass, difficulty: DifficultyId = 'normal', maxSec = 420, still: boolean | 'hug' = false): FightResult | null {
  const room = new GameRoom(io, 'FIGHT', () => {});
  const solo = party === 1;
  room.isSolo = solo;
  room.addPlayer(sock(HUMAN), 'Ahmet');
  if (solo) room.skipToClassSelect();
  for (let i = 1; i < party; i++) room.addBot(HUMAN, undefined);
  if (!solo) room.startClassSelect(HUMAN);
  room.handleClassSelect(HUMAN, humanClass);
  room['difficulty'] = difficulty;
  room['diff'] = difficultyDef(difficulty);
  room.handleReady(HUMAN);
  const players = room['players'] as Map<string, Player>;
  const fx = room['relics'] as RelicEffects;

  // Progression: level, shop stats for the floors behind, relic offers (bot taste).
  const expected = EXPECT[party]?.[floor] ?? EXPECT[4][floor];
  // FIGHT_LEVEL / FIGHT_RELICS: deneme için takımı başka bir seviye / tılsım sayısıyla kur (canlı denetimin az seviyeli takımı gibi).
  const want = {
    level: Number(process.env.FIGHT_LEVEL) || expected.level,
    relics: process.env.FIGHT_RELICS !== undefined ? Number(process.env.FIGHT_RELICS) : expected.relics,
  };
  for (const p of players.values()) {
    if (p.state.level < want.level) p.addXp(Math.max(0, totalXpForLevel(want.level) - p.state.xp));
    fx.syncLevelPicks(p);
    for (let f = 1; f < floor; f++) p.buyShopItem({ attack: SHOP_PER_FLOOR.attack, defense: SHOP_PER_FLOOR.defense, maxHp: SHOP_PER_FLOOR.maxHp }, 0);
  }
  drainOffers(room);
  for (let i = 0; i < want.relics; i++) {
    for (const p of players.values()) fx.offerRelics(p, i === want.relics - 1 && floor > 3 ? 'boss' : 'treasure');
    drainOffers(room);
  }
  for (const p of players.values()) { p.state.hp = p.state.maxHp; p.state.mana = p.state.maxMana; }

  // The floor, rebuilt until it holds the fight we want (a Bekçi is a roll).
  const miniType = MINI_BOSS_BY_FLOOR[floor];
  let boss: Monster | null = null;
  let arena: DungeonRoom | null = null;
  for (let attempt = 0; attempt < 30 && !boss; attempt++) {
    room['currentFloor'] = floor;
    room['currentFloorModifiers'] = [];
    room['generateFloor'](floor);
    const monsters = room['monsters'] as Map<string, Monster>;
    const rooms = room['rooms'] as DungeonRoom[];
    for (const m of monsters.values()) {
      const r = rooms.find((x) => x.id === m.roomId);
      if (miniType ? m.state.type === miniType && !r?.isBossRoom : isBossMonster(m.state.type) && !isMiniBoss(m.state.type) && r?.isBossRoom) {
        boss = m;
        arena = r ?? null;
      }
    }
  }
  if (!boss || !arena) { room.destroy(); return null; }
  const fightRoom = arena;
  const monsters = room['monsters'] as Map<string, Monster>;
  // Everything else on the floor is already behind the party.
  for (const r of room['rooms'] as DungeonRoom[]) {
    if (r === fightRoom) continue;
    r.cleared = true;
    r.wavesRemaining = 0;
    for (const id of r.monsterIds) monsters.delete(id);
    r.monsterIds.length = 0;
    r.locked = false;
  }
  // One tick so the boss room opens (rest cleared), then walk the party in.
  room['gameTick']();
  const safePoint = room['safePoint'].bind(room) as (r: DungeonRoom, p: { x: number; y: number }) => { x: number; y: number };
  let k = 0;
  const bx = boss.state.position.x;
  const by = boss.state.position.y;
  // Walk in: the party stands inside the room a few tiles from the boss (as
  // after stepping through the door), never on the rim or in the corridor.
  const tiles = room['tiles'] as string[][];
  const inside = (x: number, y: number): boolean => x >= fightRoom.x + 1.5 && x < fightRoom.x + fightRoom.width - 1.5
    && y >= fightRoom.y + 1.5 && y < fightRoom.y + fightRoom.height - 1.5 && tiles[Math.floor(y)]?.[Math.floor(x)] === 'floor';
  const spots: Array<{ x: number; y: number }> = [];
  for (const d of [4, 3.5, 3, 2.5, 4.5, 5]) {
    for (let i = 0; i < 16 && spots.length < party; i++) {
      const a = Math.PI / 2 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.3;
      const x = bx + Math.cos(a) * d;
      const y = by + Math.sin(a) * d;
      if (inside(x, y) && spots.every((q) => Math.hypot(q.x - x, q.y - y) > 0.9)) spots.push({ x: Math.floor(x) + 0.5, y: Math.floor(y) + 0.5 });
    }
    if (spots.length >= party) break;
  }
  for (const p of players.values()) {
    const spot = spots[k] ?? safePoint(fightRoom, { x: bx, y: by + 3 });
    p.state.position = { x: spot.x, y: spot.y };
    p.setSpawnPosition({ x: spot.x, y: spot.y });
    k++;
  }
  for (const b of (room['bots'] as Map<string, BotController>).values()) b.onFloorChanged();
  (room['humanRooms'] as Set<number>).add(fightRoom.id);

  if (process.env.FIGHT_STATS) {
    for (const p of players.values()) {
      const c = p.getCritStats();
      console.log(`    [stats] ${p.state.class} L${p.state.level} atk ${p.state.attack} def ${p.state.defense} hp ${p.state.maxHp} crit ${(c.chance * 100).toFixed(0)}%×${c.multiplier.toFixed(2)} cd ${p.getAttackCooldownTicks()} weapon ${p.getWeapon().id} branch ${p.state.talentBranch} relics ${fx.relicsOf(p).map((r) => r.id).join(',')} boss def ${boss.scaledDefense} atk ${boss.scaledAttack}`);
    }
  }
  const pilot = new BotController(players.get(HUMAN)!, false);
  const inputs = room['playerInputs'] as Map<string, PlayerInput>;
  const world = room['botWorld'] as BotWorld;
  const bossHp = boss.state.maxHp;
  const maxHpSum = [...players.values()].reduce((a, p) => a + p.state.maxHp, 0);
  for (const p of players.values()) { p.damageTakenTotal = 0; p.state.totalDamageDealt = 0; }
  if (process.env.FIGHT_STATS) console.log(`    [boss] ${boss.state.type} hp ${bossHp}`);
  let downs = 0;
  let humanDowns = 0;
  let humanLoss60 = -1;
  const wasAlive = new Map<Player, boolean>();
  for (const p of players.values()) wasAlive.set(p, true);
  let ticks = 0;
  let won = false;
  let wiped = false;
  const maxTicks = maxSec * TICK_RATE;
  for (; ticks < maxTicks; ticks++) {
    const input = inputs.get(HUMAN);
    // With no bots the room never refreshes the bot world itself.
    if (solo) room['updateBots']();
    if (input) pilot.update(world, input);
    // Yerinde duran oyuncu: vurur, yetenek atar ama hiç yürümez, takla atmaz.
    if (input && still === true) { input.dx = 0; input.dy = 0; input.dodge = false; input.sprint = false; }
    // Boss'a sarılan yakın dövüşçü: boss'un dibine yürür, orada kalır, vurur; kaçmaz, takla atmaz.
    if (input && still === 'hug' && boss.state.alive) {
      const me = players.get(HUMAN)!.state;
      const dx = boss.state.position.x - me.position.x;
      const dy = boss.state.position.y - me.position.y;
      const d = Math.hypot(dx, dy);
      const reach = boss.getRadius() + 0.7;
      input.dx = d > reach ? dx / d : 0;
      input.dy = d > reach ? dy / d : 0;
      input.aimAngle = Math.atan2(dy, dx);
      input.attack = true;
      input.dodge = false; input.sprint = false;
    }
    if (process.env.FIGHT_TRACE && ticks % Number(process.env.FIGHT_TRACE) === 0) console.log(`    [pilot] t${ticks} ${pilot.doing} d=${input?.dx.toFixed(1)},${input?.dy.toFixed(1)} atk ${input?.attack} dangers ${[...world.dangers()].map((d) => `${d.state.position.x.toFixed(1)},${d.state.position.y.toFixed(1)} a${d.state.armLeft}`).join(";")} me ${players.get(HUMAN)!.state.position.x.toFixed(1)},${players.get(HUMAN)!.state.position.y.toFixed(1)} wtick ${world.tick}`);
    drainOffers(room);
    if (process.env.FIGHT_GOD) for (const p of players.values()) if (p.state.alive) p.state.hp = p.state.maxHp;
    room['gameTick']();
    if (process.env.FIGHT_TRACE && ticks % Number(process.env.FIGHT_TRACE) === 0) {
      const ps = [...players.values()].map((p) => `${p.state.class.slice(0, 4)}${p.state.alive ? "" : "†"} ${Math.round(p.state.hp)} m${Math.round(p.state.mana)} @${p.state.position.x.toFixed(1)},${p.state.position.y.toFixed(1)}`).join(' | ');
      console.log(`    [trace] ${(ticks / TICK_RATE).toFixed(1)}s boss ${Math.round(boss.state.hp)} @${boss.state.position.x.toFixed(1)},${boss.state.position.y.toFixed(1)} phase ${room.getPhase()} · ${ps} · pilot ${pilot.doing} in ${JSON.stringify(inputs.get(HUMAN))}`);
    }
    for (const p of players.values()) {
      const alive = p.state.alive;
      if (wasAlive.get(p) && !alive) { downs++; if (p.state.id === HUMAN) humanDowns++; }
      wasAlive.set(p, alive);
    }
    if (ticks === 60 * TICK_RATE) humanLoss60 = players.get(HUMAN)!.damageTakenTotal / Math.max(1, players.get(HUMAN)!.state.maxHp);
    if (!boss.state.alive || !monsters.has(boss.state.id)) { won = true; break; }
    const phase = room.getPhase();
    if (phase === 'defeat') { wiped = true; break; }
  }
  const list = [...players.values()];
  const result: FightResult = {
    floor, party, boss: boss.state.type, won, wiped, sec: ticks / TICK_RATE,
    hpLoss: list.reduce((a, p) => a + p.damageTakenTotal, 0) / Math.max(1, maxHpSum),
    downs, bossHp,
    damage: list.map((p) => p.state.totalDamageDealt),
    classes: list.map((p) => p.state.class),
    humanLoss: players.get(HUMAN)!.damageTakenTotal / Math.max(1, players.get(HUMAN)!.state.maxHp),
    humanLoss60: 0, humanDowns,
  };
  result.humanLoss60 = humanLoss60 >= 0 ? humanLoss60 : result.humanLoss;
  room.destroy();
  if (room['shopTimeout']) clearTimeout(room['shopTimeout'] as ReturnType<typeof setTimeout>);
  return result;
}

export type FightSummary = {
  floor: number; party: number; runs: number; wins: number; wipes: number;
  /** Median kill time over the won runs (999 when none was won). */
  medianSec: number; meanLoss: number; meanDowns: number; bossHp: number;
};

function median(xs: number[]): number {
  const s = xs.slice().sort((a, b) => a - b);
  return s.length === 0 ? 0 : s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
}

export function summarize(floor: number, party: number, runs: number, difficulty: DifficultyId = 'normal', log = verbose, still = false): FightSummary {
  const secs: number[] = [];
  let wins = 0; let wipes = 0; let loss = 0; let downs = 0; let hp = 0; let n = 0;
  for (let i = 0; i < runs; i++) {
    // Fixed seed per case (floor × party × run): the same table every time.
    reseed(floor * 1000 + party * 100 + i + (difficulty === 'normal' ? 0 : 50000));
    const cls = CLASS_ORDER[(i + floor) % CLASS_ORDER.length];
    const r = simulateBossFight(floor, party, cls, difficulty, 420, still);
    if (!r) continue;
    n++;
    if (r.won) wins++;
    if (r.wiped) wipes++;
    if (r.won) secs.push(r.sec);
    loss += r.hpLoss; downs += r.downs; hp += r.bossHp;
    if (log) {
      console.log(`    f${floor} ${party}p${still ? ' still' : ''} ${r.boss.padEnd(20)} ${r.won ? 'won ' : r.wiped ? 'WIPE' : 'time'} ${r.sec.toFixed(0).padStart(4)} s · hp ${r.bossHp} · loss ${(r.hpLoss * 100).toFixed(0)}% · downs ${r.downs} · ${r.classes.map((c, j) => `${c.slice(0, 4)} ${Math.round(r.damage[j])}`).join(' / ')}`);
    }
  }
  return { floor, party, runs: n, wins, wipes, medianSec: secs.length > 0 ? median(secs) : 999, meanLoss: loss / Math.max(1, n), meanDowns: downs / Math.max(1, n), bossHp: Math.round(hp / Math.max(1, n)) };
}

// ===========================================================================
if (process.argv[1]?.includes('bossfight-sim')) {
  const runs = Math.max(1, Number(process.env.FIGHT_RUNS) || 8);
  const floors = (process.env.FIGHT_FLOORS ?? '2,3,4,5').split(',').map(Number).filter((f) => f >= 2 && f <= 10);
  const parties = (process.env.FIGHT_PARTIES ?? '1,2,4').split(',').map(Number);
  console.log(`\nGerçek boss dövüşleri (Normal, ${runs} koşu / kat × takım)`);
  console.log('  kat  takım  boss can   süre (medyan)  kazanma  silinme  can kaybı  düşüş');
  const table: Record<string, FightSummary> = {};
  for (const f of floors) {
    for (const p of parties) {
      const s = summarize(f, p, runs);
      table[`${f}:${p}`] = s;
      console.log(`  ${String(f).padStart(3)}  ${String(p).padStart(5)}  ${String(s.bossHp).padStart(8)}   ${s.medianSec.toFixed(0).padStart(6)} sn       ${s.wins}/${s.runs}      ${s.wipes}/${s.runs}      ${(s.meanLoss * 100).toFixed(0).padStart(4)}%   ${s.meanDowns.toFixed(1)}`);
    }
  }
  console.log('');
  for (const f of floors) {
    const four = table[`${f}:4`];
    if (four) {
      const final = isFinalFloor('story', f);
      const keeper = !!MINI_BOSS_BY_FLOOR[f];
      const [lo, hi] = final ? FINAL_BAND : keeper ? KEEPER_BAND : MID_BAND;
      check(`${f}. kat: 4 kişi Normal ${final ? 'final' : keeper ? 'Bekçi' : 'ara boss'} süresi ${lo}-${hi} sn (gerçek dövüş)`, four.medianSec >= lo && four.medianSec <= hi, `${four.medianSec.toFixed(0)} sn`);
      const small = [table[`${f}:1`], table[`${f}:2`]].filter((x): x is FightSummary => !!x && x.wins > 0);
      if (small.length > 0) {
        const ref = small.reduce((a, s) => a + s.medianSec, 0) / small.length;
        check(`${f}. kat: takım ölçeği — 4 kişinin süresi 1-2 kişinin ±%35'i`, four.medianSec >= ref * 0.65 && four.medianSec <= ref * 1.35, `4 kişi ${four.medianSec.toFixed(0)} sn, 1-2 kişi ${ref.toFixed(0)} sn (${(four.medianSec / ref).toFixed(2)}×)`);
      }
    }
    if (f === 2) {
      for (const p of parties) {
        const s = table[`2:${p}`];
        if (s) check(`2. kat Bekçi'si (${p} kişi, Normal) koşuların çoğunda takımı silmez`, s.wipes * 2 < s.runs && s.wins * 2 > s.runs, `${s.wins}/${s.runs} kazandı, ${s.wipes} silinme`);
      }
    }
  }

  // --- Takım baskısı: 4 kişi Normal hikâye boss'u (3. kattan) takımın canının ≥ %30'unu alır ---
  if (parties.includes(4)) {
    const pressureFloors = (process.env.FIGHT_PRESSURE_FLOORS ?? '3,5,7,8,10').split(',').map(Number)
      .filter((f) => f >= 3 && f <= 10 && !MINI_BOSS_BY_FLOOR[f]);
    const extra = pressureFloors.filter((f) => !table[`${f}:4`]);
    if (extra.length > 0) {
      console.log(`\nTakım baskısı (4 kişi Normal, ${runs} koşu / kat)`);
      console.log('  kat  takım  boss can   süre (medyan)  kazanma  silinme  can kaybı  düşüş');
    }
    for (const f of extra) {
      const s = summarize(f, 4, runs);
      table[`${f}:4`] = s;
      console.log(`  ${String(f).padStart(3)}  ${String(4).padStart(5)}  ${String(s.bossHp).padStart(8)}   ${s.medianSec.toFixed(0).padStart(6)} sn       ${s.wins}/${s.runs}      ${s.wipes}/${s.runs}      ${(s.meanLoss * 100).toFixed(0).padStart(4)}%   ${s.meanDowns.toFixed(1)}`);
      const final = isFinalFloor('story', f);
      const [lo, hi] = final ? FINAL_BAND : MID_BAND;
      check(`${f}. kat: 4 kişi Normal ${final ? 'final' : 'ara boss'} süresi ${lo}-${hi} sn (gerçek dövüş)`, s.medianSec >= lo && s.medianSec <= hi, `${s.medianSec.toFixed(0)} sn`);
    }
    if (extra.length > 0) console.log('');
    for (const f of pressureFloors) {
      const s = table[`${f}:4`];
      if (s) check(`${f}. kat: takım baskısı — 4 kişi Normal hikâye boss'unda takım canının ≥ %${PARTY_PRESSURE_MIN * 100}'unu kaybeder`, s.meanLoss >= PARTY_PRESSURE_MIN, `${(s.meanLoss * 100).toFixed(0)}%`);
    }
    // Üst sınır: tablodaki her 4 kişilik dövüş (3. kattan, Bekçi dahil).
    for (let f = 3; f <= 10; f++) {
      const s = table[`${f}:4`];
      if (!s) continue;
      const final = isFinalFloor('story', f);
      const cap = final ? PARTY_PRESSURE_MAX_FINAL : PARTY_PRESSURE_MAX;
      check(`${f}. kat: 4 kişi Normal takım canının en çok %${cap * 100}'ünü kaybeder (kat kat düzgün artış)`, s.meanLoss <= cap, `${(s.meanLoss * 100).toFixed(0)}%`);
    }
  }

  // --- Boss'a sarılan yakın dövüşçü (4 kişi, geç katlar): dibinde durmak güvenli değil ---
  const hugRuns = Number(process.env.FIGHT_HUG_RUNS ?? 4);
  if (hugRuns > 0) {
    const hugFloors = (process.env.FIGHT_HUG_FLOORS ?? '6,8,10').split(',').map(Number).filter((f) => f >= 2 && f <= 10);
    const parts: string[] = [];
    for (const f of hugFloors) {
      let loss = 0; let n = 0; let downsH = 0;
      for (let i = 0; i < hugRuns; i++) {
        reseed(f * 1000 + 900 + i);
        const r = simulateBossFight(f, 4, 'warrior', 'normal', 120, 'hug');
        if (!r) continue;
        n++; loss += r.humanLoss60; downsH += r.humanDowns;
        if (verbose) console.log(`    f${f} 4p hug warrior ${r.boss.padEnd(20)} loss@60s ${(r.humanLoss60 * 100).toFixed(0)}% · downs ${r.humanDowns}`);
      }
      const mean = loss / Math.max(1, n);
      parts.push(`${f}: ${(mean * 100).toFixed(0)}% (düşüş ${(downsH / Math.max(1, n)).toFixed(1)})`);
      check(`${f}. kat: boss'a sarılan savaşçı (4 kişi, şifacı yanında) ilk 60 sn'de canının ≥ %${HUG_LOSS_MIN * 100}'ini kaybeder`, mean >= HUG_LOSS_MIN, `${(mean * 100).toFixed(0)}%`);
    }
    console.log(`  boss'a sarılan savaşçı, ilk 60 sn can kaybı — ${parts.join(' · ')}`);
  }

  // --- Tek kişi (bot yok): bütün katlar, daha çok koşu ---
  // 32 koşu, bant aynı oran (≤ 1/8 = 4 silinme). 16 koşuda gerçek oranı ~%17 olan bir kat
  // (eski 5. kat, 3 tohum × 32 koşuda 16/96) bir tohumda %47 olasılıkla geçiyordu; 32 koşuda %35,
  // ve tohum tabanı değişince yakalanıyor. %6'lık bir katı yanlışlıkla düşürme olasılığı %7 → %4.
  const soloRuns = Number(process.env.FIGHT_SOLO_RUNS ?? 32);
  if (soloRuns > 0) {
    const soloFloors = (process.env.FIGHT_SOLO_FLOORS ?? '2,3,4,5,6,7,8,9,10').split(',').map(Number).filter((f) => f >= 2 && f <= 10);
    console.log(`\nTek kişi (Normal, bot yok, ${soloRuns} koşu / kat; silinme = can hakları tükendi)`);
    console.log('  kat  boss can   süre (medyan)  kazanma  silinme  can kaybı  düşüş');
    const moving: FightSummary[] = [];
    for (const f of soloFloors) {
      const s = table[`${f}:1`]?.runs === soloRuns ? table[`${f}:1`] : summarize(f, 1, soloRuns);
      moving.push(s);
      console.log(`  ${String(f).padStart(3)}  ${String(s.bossHp).padStart(8)}   ${s.medianSec.toFixed(0).padStart(6)} sn       ${String(s.wins).padStart(2)}/${s.runs}    ${String(s.wipes).padStart(2)}/${s.runs}      ${(s.meanLoss * 100).toFixed(0).padStart(4)}%   ${s.meanDowns.toFixed(1)}`);
    }
    console.log('');
    for (const s of moving) {
      const final = isFinalFloor('story', s.floor);
      const [lo, hi] = final ? SOLO_FINAL_BAND : SOLO_MID_BAND;
      check(`${s.floor}. kat: tek kişi Normal silinme ≤ 1/8`, s.wipes <= s.runs * SOLO_WIPE_MAX, `${s.wipes}/${s.runs}`);
      check(`${s.floor}. kat: tek kişi Normal ${final ? 'final' : 'boss'} süresi ${lo}-${hi} sn`, s.medianSec >= lo && s.medianSec <= hi, `${s.medianSec.toFixed(0)} sn`);
    }
    // [solo-rise] (22 Ara 2026) Eğri finale doğru yükselir: 8-10. kat, 2-4. kattan kolay olamaz (kat başına yayılım büyük,
    // üçer katın ortalaması tohumdan tohuma oynamıyor).
    const meanOf = (lo: number, hi: number): number => {
      const g = moving.filter((m) => m.floor >= lo && m.floor <= hi);
      return g.length === hi - lo + 1 ? g.reduce((a, m) => a + m.meanLoss, 0) / g.length : NaN;
    };
    const early = meanOf(2, 4); const late3 = meanOf(8, 10);
    if (early === early && late3 === late3) check("tek kişi can kaybı finale doğru artar: 8-10. kat ortalaması ≥ 2-4. katın 1,1 katı", late3 >= early * 1.1, `%${(late3 * 100).toFixed(0)} / %${(early * 100).toFixed(0)}`);
    // Yerinde duran tek kişi: hâlâ cezalanır.
    // 16 koşu / kat: 6-10. kat oranı ~%70-80, 6 koşuda (30 dövüş) %65 sınırı tohuma göre düşüyordu (19/30).
    const stillRuns = Number(process.env.FIGHT_STILL_RUNS ?? 16);
    if (stillRuns > 0) {
      const wipes = [0, 0]; const n = [0, 0]; let stillLoss = 0; let moveLoss = 0;
      const perFloor: string[] = [];
      for (const m of moving) {
        const s = summarize(m.floor, 1, stillRuns, 'normal', verbose, true);
        const late = m.floor >= STILL_LATE_FROM ? 1 : 0;
        wipes[late] += s.wipes; n[late] += s.runs; stillLoss += s.meanLoss; moveLoss += m.meanLoss;
        perFloor.push(`${m.floor}: ${s.wipes}/${s.runs}`);
      }
      console.log(`  yerinde duran tek kişi, silinme kat kat — ${perFloor.join(' · ')}`);
      const ratio = stillLoss / Math.max(1e-6, moveLoss);
      if (n[0] > 0) check(`yerinde duran tek kişi (yürümez, takla atmaz) 2-${STILL_LATE_FROM - 1}. katta koşuların ≥ %${STILL_WIPE_EARLY * 100}'inde silinir`, wipes[0] >= n[0] * STILL_WIPE_EARLY, `${wipes[0]}/${n[0]}`);
      if (n[1] > 0) check(`yerinde duran tek kişi ${STILL_LATE_FROM}-10. katta koşuların ≥ %${STILL_WIPE_LATE * 100}'inde silinir`, wipes[1] >= n[1] * STILL_WIPE_LATE, `${wipes[1]}/${n[1]}`);
      check('yerinde duran tek kişi hareket edenin ≥ 2,5 katı can kaybeder', ratio >= 2.5, `${ratio.toFixed(2)}×`);
    }
  }

  finish('bossfight');
}
