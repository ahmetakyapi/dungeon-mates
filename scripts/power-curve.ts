/**
 * Güç eğrisi ve kalıntı denetimi — sunucusuz: `npm run check:power`
 *
 * İki parça:
 *
 * 1. Kalıntı verisi ve akışı (eski adıyla check:relics): her kalıntının her
 *    derecesi geçerli, set eşikleri ve evrimler tutarlı, kart kodlaması gidip
 *    geliyor, teklif → seçim → yeniden çekme akışı gerçek RelicEffects ile
 *    çalışıyor, bot mantıklı seçiyor, sunucu etkileri (ruh, patlama, kalkan,
 *    yakınlık) gerçek GameRoom içinde tetikleniyor.
 *
 * 2. Güç eğrisi modeli: GERÇEK kat üreticisinin (GameRoom.generateFloor) koyduğu
 *    canavarlardan kat başına canavar canı/hasarı, GERÇEK Player + RelicEffects
 *    ile kat başına oyuncu değerleri. Her (oyuncu sayısı × zorluk × kat) için
 *    beklenen seviye, üç build (çıplak = yalnız ustalık, olağan = botun seçtiği,
 *    odaklı = sınıfın sinerji etiketleri) için DPS / EHP, oda temizleme süresi,
 *    odada kaybedilen can oranı ve boss süresi. Sonra sınırları doğrular:
 *    1. kat çabuk, 10. kat ne bedava ne imkânsız, build fark yaratıyor, tek
 *    kalıntı DPS'i bir sınırın üstüne çıkarmıyor, zorluk sırası tutuyor.
 *
 * Model kaba ve bilerek basit: isabet oranı, alınan darbe oranı, yetenek payı
 * ve dükkân alımı sabit varsayımlar (aşağıda MODEL). Mutlak saniyeleri değil,
 * katlar / buildler / zorluklar arasındaki ORANLARI korumak için var.
 * `POWER_VERBOSE=1` her sınıfın satırını da basar.
 */
import type { Server, Socket } from 'socket.io';
import { GameRoom } from '../server/GameRoom';
import { Player } from '../server/entities/Player';
import type { Monster } from '../server/entities/Monster';
import type { DungeonRoom } from '../shared/types';
import { RelicEffects, basicDps, type RelicHost } from '../server/RelicEffects';
import { botCardScore, botPickCard } from '../server/BotController';
import {
  ATTACK_PROFILES, BOON_IDS, BUILD_TUNING, CLASS_ORDER, CHAMPION_XP_MULT, DEF_K, DIFFICULTIES, DIFFICULTY_ORDER,
  DETONATE_DAMAGE_MULT, DETONATE_FLOOR_BONUS, EVOLUTIONS, EVOLUTION_IDS, MONSTER_STATS, RELICS, RELIC_IDS,
  RELIC_MAX_RANK, RELIC_TAGS, SET_BONUSES, SHATTER_CHILLED_MULT, TICK_RATE, TALENT_TREE, WEAPON_BY_ID,
  cardKind, cardPayload, computeBuild, decodeBoons, decodeRelics, describeCard, encodeBoons, encodeRelics,
  evolutionFor, isBossMonster, levelFromXp, rollLevelCards, rollRelicCards, createRng,
  type BuildOfferSource, type ComputedBuild, type DifficultyId, type PlayerClass, type RelicId, type RelicTag,
  type TalentBranch,
  COMBO_TIERS, COMBO_TUNING, CLASS_WEAPONS, chainDamageFactor,
} from '../shared/types';

let failures = 0;
const check = (name: string, cond: boolean, detail = ''): void => {
  if (cond) { console.log(`  ok   ${name}${detail && process.env.POWER_VERBOSE ? ' — ' + detail : ''}`); return; }
  failures++;
  console.log(`  FAIL ${name}${detail ? ' — ' + detail : ''}`);
};
const section = (t: string): void => console.log(`\n${t}`);
const verbose = !!process.env.POWER_VERBOSE;

// Deterministic: Math.random drives the floor generator and the relic dice.
let rngState = createRng(20261205);
Math.random = () => rngState();
const reseed = (n: number): void => { rngState = createRng(n); };

// ===========================================================================
section('Kalıntı verisi');
{
  check(`30-40 kalıntı (${RELIC_IDS.length})`, RELIC_IDS.length >= 30 && RELIC_IDS.length <= 40);
  const names = new Set(RELIC_IDS.map((id) => RELICS[id].name));
  check('adlar benzersiz', names.size === RELIC_IDS.length);
  const rarities = { common: 0, rare: 0, epic: 0, legendary: 0 };
  for (const id of RELIC_IDS) rarities[RELICS[id].rarity] += 1;
  check('her nadirlikten var, efsaneler seyrek', rarities.common >= 6 && rarities.rare >= 10 && rarities.epic >= 6 && rarities.legendary >= 2 && rarities.legendary <= 5, JSON.stringify(rarities));
  let effectsOk = true;
  let textOk = true;
  for (const id of RELIC_IDS) {
    const def = RELICS[id];
    if (def.id !== id || def.tags.length === 0) effectsOk = false;
    for (let r = 1; r <= RELIC_MAX_RANK; r++) {
      const block = def.effect(r);
      const values = [...Object.values(block.stats ?? {}), ...Object.values(block.pct ?? {}), ...Object.values(block.procs ?? {})];
      if (values.some((v) => typeof v === 'number' && !Number.isFinite(v))) effectsOk = false;
      const text = def.describe(r);
      if (text.length < 12 || text.length > 140 || /NaN|undefined/.test(text)) textOk = false;
    }
    // Rank must never weaken a relic.
    const a = computeBuild([{ id, rank: 1 }]);
    const c = computeBuild([{ id, rank: 3 }]);
    for (const k of Object.keys(a.procs) as Array<keyof typeof a.procs>) {
      const va = a.procs[k]; const vc = c.procs[k];
      if (typeof va === 'number' && typeof vc === 'number' && Math.abs(vc) + 1e-9 < Math.abs(va)) effectsOk = false;
    }
  }
  check('her derecede sayılar sonlu, büyüdükçe zayıflamıyor', effectsOk);
  check('açıklamalar okunur uzunlukta', textOk);
  const perTag = Object.fromEntries(RELIC_TAGS.map((t) => [t, RELIC_IDS.filter((id) => RELICS[id].tags.includes(t)).length]));
  check('her etikette set kurulabilecek kadar kalıntı (≥4)', RELIC_TAGS.every((t) => perTag[t] >= 4), JSON.stringify(perTag));
  check('her etiketin 2 ve 3 eşiği var', RELIC_TAGS.every((t) => SET_BONUSES[t][0].need === 2 && SET_BONUSES[t][1].need === 3));
  const evoOk = EVOLUTION_IDS.every((id) => {
    const e = EVOLUTIONS[id];
    return !!WEAPON_BY_ID[e.weaponId] && !!RELICS[e.relicId] && WEAPON_BY_ID[e.weaponId].id !== undefined;
  });
  check(`evrimler gerçek silah + kalıntı (${EVOLUTION_IDS.length})`, evoOk && EVOLUTION_IDS.length >= 5);
  const evoClasses = new Set(EVOLUTION_IDS.map((id) => WEAPON_BY_ID[EVOLUTIONS[id].weaponId].class));
  check('her sınıfın bir evrimi var', CLASS_ORDER.every((c) => evoClasses.has(c)));
  check('evrim yalnız doğru silahla', evolutionFor('mage_fire_staff', [{ id: 'ejder_yuregi', rank: 1 }])?.id === 'gunes_asasi'
    && evolutionFor('mage_frost_staff', [{ id: 'ejder_yuregi', rank: 1 }]) === null);
  const twoFire = computeBuild([{ id: 'kor_tasi', rank: 1 }, { id: 'ejder_yuregi', rank: 1 }]);
  const threeFire = computeBuild([{ id: 'kor_tasi', rank: 1 }, { id: 'ejder_yuregi', rank: 1 }, { id: 'barut_fici', rank: 1 }]);
  check('ateş 2/3 seti açılır', twoFire.sets.fire === 2 && threeFire.sets.fire === 3 && threeFire.procs.burningExplode && !twoFire.procs.burningExplode);
  check('derece set sayısını şişirmez', computeBuild([{ id: 'kor_tasi', rank: 3 }]).sets.fire === 0);
  const enc = encodeRelics([{ id: 'kor_tasi', rank: 2 }, { id: 'sans_zari', rank: 1 }]);
  check('kodlama gidip geliyor', JSON.stringify(decodeRelics(enc)) === JSON.stringify([{ id: 'kor_tasi', rank: 2 }, { id: 'sans_zari', rank: 1 }])
    && decodeBoons(encodeBoons({ guc: 2, odak: 1 })).guc === 2 && decodeRelics('bogus:9,kor_tasi:7')[0]?.rank === 3);
  check('kart görünümü her türde', !!describeCard('r:kor_tasi', { cls: 'mage', owned: [] }) && describeCard('r:kor_tasi', { cls: 'mage', owned: [{ id: 'kor_tasi', rank: 1 }] })?.upgrade === true
    && describeCard('t:m_a2', { cls: 'mage', owned: [] })?.kind === 'talent' && describeCard('b:guc', { cls: 'mage', owned: [] })?.kind === 'boon'
    && describeCard('r:ejder_yuregi', { cls: 'mage', owned: [], weaponId: 'mage_fire_staff' })?.evolutionHint !== undefined);
}

// ===========================================================================
section('Teklifler: seviye kartı, kalıntı ödülü, nadirlik');
{
  reseed(11);
  const first = rollLevelCards({ floor: 1, partySize: 1, owned: [], cls: 'archer', level: 2, talents: [], branch: null });
  check('ilk seviye: üç dal kartı, yeniden çekilmez', first.cards.length === 3 && first.cards.every((c) => c.startsWith('t:')) && !first.rerollable);
  const later = rollLevelCards({ floor: 3, partySize: 1, owned: [{ id: 'kor_tasi', rank: 1 }], cls: 'archer', level: 3, talents: ['a_a2'], branch: 'branch_a' });
  check('sonraki seviyeler: dalın ustalığı + iki kart', later.cards.length === 3 && later.cards[0] === 't:a_a3' && new Set(later.cards).size === 3);
  let soloCoop = 0; let party = 0;
  let legendaryEarly = 0; let legendaryLate = 0; let bossHigh = 0;
  for (let i = 0; i < 600; i++) {
    const solo = rollRelicCards({ floor: 5, partySize: 1, owned: [] }, 'treasure');
    if (solo.some((c) => RELICS[cardPayload(c) as RelicId]?.partyOnly)) soloCoop++;
    const duo = rollRelicCards({ floor: 5, partySize: 3, owned: [] }, 'treasure');
    if (duo.some((c) => RELICS[cardPayload(c) as RelicId]?.partyOnly)) party++;
    if (rollRelicCards({ floor: 1, partySize: 1, owned: [] }, 'treasure').some((c) => RELICS[cardPayload(c) as RelicId].rarity === 'legendary')) legendaryEarly++;
    if (rollRelicCards({ floor: 10, partySize: 1, owned: [] }, 'treasure').some((c) => RELICS[cardPayload(c) as RelicId].rarity === 'legendary')) legendaryLate++;
    const boss = rollRelicCards({ floor: 3, partySize: 1, owned: [] }, 'boss');
    if (boss.some((c) => ['epic', 'legendary'].includes(RELICS[cardPayload(c) as RelicId].rarity))) bossHigh++;
  }
  check('yoldaş kalıntıları tek başına sunulmaz', soloCoop === 0 && party > 0, `solo ${soloCoop}, grup ${party}`);
  check('efsane geç katta daha olası', legendaryLate > legendaryEarly * 1.8, `kat 1: ${legendaryEarly}/600, kat 10: ${legendaryLate}/600`);
  check('boss ödülünde her zaman destansı+', bossHigh === 600);
  const allOwned = RELIC_IDS.map((id) => ({ id, rank: RELIC_MAX_RANK }));
  const full = rollRelicCards({ floor: 6, partySize: 2, owned: allOwned }, 'treasure');
  check('her şey elde ve azamideyse lütuf gelir', full.length === 3 && full.every((c) => cardKind(c) === 'boon'));
}

// ===========================================================================
// A minimal host so the real RelicEffects can be driven without a room.
function soloHost(players: Map<string, Player>, floor: () => number, monsters = new Map<string, Monster>()): RelicHost {
  return {
    monsters, players,
    findPlayer: (id) => players.get(id),
    hitMonster: (_id, m, raw) => { m.takeDamage(raw, 'normal', 'physical'); },
    healPlayer: (t, amount) => { t.state.hp = Math.min(t.state.maxHp, t.state.hp + amount); },
    floor, partySize: () => players.size,
    chat: () => {}, emitBuildPick: () => {}, emitEvolution: () => {},
  };
}

section('Akış: seçim, yeniden çekme, bot');
{
  reseed(21);
  const p = new Player('p1', 'Deneme', { x: 5, y: 5 });
  p.selectClass('mage');
  const players = new Map([['p1', p]]);
  const fx = new RelicEffects(soloHost(players, () => 4));
  p.addXp(2000); // several levels at once
  fx.syncLevelPicks(p);
  const owed = p.state.level - 1;
  const firstOffer = fx.activeOffer(p);
  check('birikmiş seviyeler kuyruğa girer, ilki dal seçimi', !!firstOffer && firstOffer.cards.length === 3 && !firstOffer.rerollable && p.state.pendingTalentChoice);
  check('teklifte olmayan kart alınmaz', !fx.pick(p, 'r:sans_zari') && !fx.pick(p, 't:w_a2'));
  fx.pick(p, 't:m_a2');
  const second = fx.activeOffer(p)!;
  const before = second.cards.join();
  const rerolled = fx.reroll(p);
  const after = fx.activeOffer(p)!;
  check('yeniden çekme ustalığı tutar, kalanı değiştirir', rerolled && after.cards[0] === 't:m_a3' && after.cards.join() !== before);
  check('hak bitince yeniden çekilmez', !fx.reroll(p));
  let guard = 0;
  while (fx.activeOffer(p) && guard++ < 20) fx.pick(p, fx.activeOffer(p)!.cards[0]);
  check(`borçlu her seviye alındı (${owed})`, fx.picksTaken(p) === owed && !p.state.pendingTalentChoice);

  // Relic picks move real stats.
  const atk0 = p.state.attack; const hp0 = p.state.maxHp;
  fx.addRelic(p, 'dev_kemeri');
  check('Dev Kemeri canı artırır', p.state.maxHp > hp0);
  const crit0 = p.getCritStats().chance;
  fx.addRelic(p, 'kartal_gozu');
  check('Kartal Gözü kritiği artırır', p.getCritStats().chance > crit0 + 0.05);
  fx.addRelic(p, 'kartal_gozu'); fx.addRelic(p, 'kartal_gozu');
  check('azami dereceden sonra büyümez', !fx.addRelic(p, 'kartal_gozu') && fx.relicsOf(p).find((r) => r.id === 'kartal_gozu')?.rank === 3);
  check('saldırı kalıntısız değişmedi', p.state.attack === atk0);
  check('durum kodlaması oyuncuda', decodeRelics(p.state.relics).length === fx.relicsOf(p).length && fx.relicsOf(p).some((r) => r.id === 'dev_kemeri'));
  fx.addRelic(p, 'anka_tuyu');
  check('Anka Tüyü bir kez ölümden döndürür', p.blessingMods.phoenixCharges === 1);
  fx.addRelic(p, 'anka_tuyu');
  check('…derece atlayınca ikinci hak gelmez', p.blessingMods.phoenixCharges === 1);
  const fireStaffMage = new Player('p2', 'Evrim', { x: 1, y: 1 });
  fireStaffMage.selectClass('mage');
  const fx2 = new RelicEffects(soloHost(new Map([['p2', fireStaffMage]]), () => 3));
  fx2.addRelic(fireStaffMage, 'ejder_yuregi');
  check('Kor Asası + Ejder Yüreği → Güneş Asası', fireStaffMage.state.evolved === 'gunes_asasi');
  fireStaffMage.equipWeapon('mage_frost_staff');
  fx2.checkEvolution(fireStaffMage);
  check('silah değişince evrim düşer', fireStaffMage.state.evolved === undefined);

  // Bots: sensible picks.
  const bot = new Player('b1', 'Bot', { x: 1, y: 1 });
  bot.selectClass('archer'); bot.state.isBot = true; bot.equipWeapon('archer_crossbow');
  const scoreEvo = botCardScore(bot, 'r:kartal_gozu', []);
  const scoreOther = botCardScore(bot, 'r:buzul_zirhi', []);
  check('bot evrimi açan kalıntıyı seçer', botPickCard(bot, ['b:hazine', 'r:buzul_zirhi', 'r:kartal_gozu'], []) === 'r:kartal_gozu' && scoreEvo > scoreOther);
  check('bot set tamamlayanı yeğler', botPickCard(bot, ['r:tas_kabuk', 'r:keskin_tas'], [{ id: 'kan_kokusu', rank: 1 }]) === 'r:keskin_tas');
  check('bot azamideki kalıntıyı büyütmez', botCardScore(bot, 'r:keskin_tas', [{ id: 'keskin_tas', rank: 3 }]) === 0);
  const botFx = new RelicEffects(soloHost(new Map([['b1', bot]]), () => 2));
  bot.addXp(800);
  botFx.syncLevelPicks(bot);
  botFx.offerRelics(bot, 'treasure');
  check('bot kuyruğu anında boşaltır', botFx.activeOffer(bot) === null && botFx.picksTaken(bot) === bot.state.level - 1 + 1 && bot.state.talentBranch !== null);
}

// ===========================================================================
// Real room: server effects fire inside GameRoom.
const io: Server = Object.assign(Object.create(null), { to: () => ({ emit: () => {} }) });
const sock = (id: string): Socket => Object.assign(Object.create(null), { id, emit: () => {}, join: () => {} });

function startRoom(classes: PlayerClass[], difficulty: DifficultyId = 'normal'): GameRoom {
  const room = new GameRoom(io, 'PWR', () => {});
  const solo = classes.length === 1;
  room.isSolo = solo;
  classes.forEach((_, i) => room.addPlayer(sock(`p${i}`), `P${i}`));
  if (solo) room.skipToClassSelect(); else room.startClassSelect('p0');
  room.handleSetDifficulty('p0', difficulty);
  classes.forEach((cls, i) => { room.handleClassSelect(`p${i}`, cls); room.handleReady(`p${i}`); });
  return room;
}

section('Sunucu etkileri gerçek odada');
{
  reseed(31);
  const room = startRoom(['mage', 'warrior']);
  const players = room['players'] as Map<string, Player>;
  const monsters = room['monsters'] as Map<string, Monster>;
  const fx = room['relics'] as RelicEffects;
  const mage = players.get('p0')!;
  const warrior = players.get('p1')!;
  // Park everything in the start room and keep one dummy monster next to the mage.
  for (const m of monsters.values()) m.state.alive = false;
  const start = (room['rooms'] as DungeonRoom[]).find((r) => r.isStartRoom)!;
  mage.state.position = { x: start.centerX + 0.5, y: start.centerY + 0.5 };
  warrior.state.position = { x: start.centerX + 1.5, y: start.centerY + 0.5 };
  const dummy = room['createScaledMonster']('skeleton', { x: start.centerX + 2.5, y: start.centerY + 0.5 }, start) as Monster;
  dummy.state.maxHp = dummy.state.hp = 1e7;
  dummy.update = () => null;
  const tick = (n: number): void => { for (let i = 0; i < n; i++) room['gameTick'](); };

  fx.addRelic(mage, 'ruh_feneri');
  const hp0 = dummy.state.hp;
  tick(60);
  check('ruh kendiliğinden vurur', dummy.state.hp < hp0 && mage.state.wisps === 1);

  fx.addRelic(mage, 'kalkan_kirigi');
  tick(5);
  check('Kalkan Kırığı kalkan verir', mage.getBarrierHp() > 0);

  const wAtk = warrior.state.attack;
  fx.addRelic(mage, 'ortak_ocak');
  tick(10);
  check('Ortak Ocak yanındaki dosta saldırı verir', warrior.state.attack > wAtk);
  warrior.state.position = { x: start.centerX + 0.5 + 30, y: start.centerY };
  tick(10);
  check('…uzaklaşınca geri alır', warrior.state.attack === wAtk);

  // Kill explosion: guaranteed via the fire set's burning explode.
  fx.addRelic(mage, 'kor_tasi'); fx.addRelic(mage, 'ejder_yuregi'); fx.addRelic(mage, 'barut_fici');
  const victim = room['createScaledMonster']('rat', { x: start.centerX + 3.2, y: start.centerY + 0.5 }, start) as Monster;
  victim.state.burnTicks = 40;
  const before = dummy.state.hp;
  room['handleMonsterKilled'](victim, mage.state.id);
  check('yanan düşman ölünce patlar', dummy.state.hp < before);
  check('Güneş Asası evrimi odada da açılır', mage.state.evolved === 'gunes_asasi');
  const offers = fx.offersRecord(players);
  check('oyun durumu teklif taşımıyor (boşta)', Object.keys(offers).length === 0);
  room['relics'].offerRelicsToAll('treasure');
  const rec = fx.offersRecord(players);
  check('hazine ödülü herkese ayrı teklif', !!rec.p0 && !!rec.p1 && rec.p0.cards.length === 3);
  check('oyuncunun kendi kartını alır', room.handlePickCard('p0', rec.p0.cards[0]) && !room.handlePickCard('p0', rec.p1.cards[0] === rec.p0.cards[0] ? 'x' : rec.p1.cards[0]));
  room.destroy();
}

// ===========================================================================
// Power curve
// ===========================================================================
const MODEL = {
  /** Share of basic attacks that connect (aim, movement, target swaps). */
  hitRate: 0.85,
  /** Share of a monster's swings that land on a player who plays reasonably. */
  hitTaken: 0.3,
  /** At most this many monsters are on one player at a time. */
  engagedPerPlayer: 2.5,
  /** Skills (E, C, ultimate) as a share of basic attack damage, before ability bonus. */
  abilityShare: { warrior: 0.3, mage: 0.45, archer: 0.35, healer: 0.25, rogue: 0.4, alchemist: 0.5 } as Record<PlayerClass, number>,
  /** Permanent shop stats bought per floor already behind you (rough gold model). */
  shopPerFloor: { attack: 1.6, defense: 1.6, maxHp: 6 },
  /** XP actually shared (not everyone is near every kill). */
  xpShare: 0.85,
  /** Share of a fight spent with a live Ritim streak (shared/moves.ts → COMBO_TUNING). */
  streakUptime: 0.3,
  /** Neighbours caught by an on-kill explosion. */
  blastNeighbours: 1.2,
  movingUptime: 0.5,
  highManaUptime: 0.5,
  allyUptime: 0.7,
  eliteShare: 0.25,
  /** Potions, rest rooms and room-clear top-ups heal this share of max HP per room. */
  roomHeal: 0.12,
};

const DPS_BRANCH: Record<PlayerClass, TalentBranch> = {
  warrior: 'branch_b', mage: 'branch_a', archer: 'branch_a', healer: 'branch_a', rogue: 'branch_a', alchemist: 'branch_a',
};
const FOCUS: Record<PlayerClass, readonly RelicTag[]> = {
  warrior: ['crit', 'fire'], mage: ['fire', 'mana'], archer: ['crit', 'speed'],
  healer: ['summon', 'mana'], rogue: ['poison', 'crit'], alchemist: ['fire', 'poison'],
};

type FloorStats = {
  /** Mean effective HP (defense folded in) of a normal monster. */
  mobEhp: number;
  /** Raw damage per second of a normal monster if every swing landed. */
  mobDps: number;
  /** Effective HP of a whole room (initial monsters + waves). */
  roomEhp: number;
  roomMobs: number;
  bossEhp: number;
  bossDps: number;
  xp: number;
  relicOffers: number;
};

/** Floors generated by the real GameRoom, at Normal; difficulty is a scale on top. */
function measureFloors(party: number, seeds: number): FloorStats[] {
  const out: FloorStats[] = [];
  for (let f = 1; f <= 10; f++) out.push({ mobEhp: 0, mobDps: 0, roomEhp: 0, roomMobs: 0, bossEhp: 0, bossDps: 0, xp: 0, relicOffers: 0 });
  for (let seed = 0; seed < seeds; seed++) {
    reseed(1000 + party * 31 + seed);
    const room = startRoom(Array.from({ length: party }, (_, i) => CLASS_ORDER[i % CLASS_ORDER.length]));
    for (let f = 1; f <= 10; f++) {
      room['currentFloor'] = f;
      room['currentFloorModifiers'] = [];
      room['generateFloor'](f);
      const monsters = [...(room['monsters'] as Map<string, Monster>).values()];
      const rooms = room['rooms'] as Array<{ id: number; category: string; isStartRoom: boolean; isBossRoom: boolean; wavesRemaining: number; monsterIds: string[] }>;
      const ehp = (m: Monster): number => m.state.maxHp * (DEF_K + m.scaledDefense) / DEF_K;
      const dps = (m: Monster): number => {
        const a = ATTACK_PROFILES[m.state.type];
        const period = (a.windupTicks + a.activeTicks + a.recoveryTicks + a.cooldownTicks) / TICK_RATE;
        return m.scaledAttack / Math.max(0.5, period);
      };
      const normals = monsters.filter((m) => !isBossMonster(m.state.type));
      const boss = monsters.find((m) => isBossMonster(m.state.type) && rooms.find((r) => r.id === m.roomId)?.isBossRoom);
      const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
      const plain = normals.filter((m) => !m.state.isElite);
      const mobEhp = mean(plain.map(ehp));
      const fightRooms = rooms.filter((r) => !r.isStartRoom && !r.isBossRoom && r.monsterIds.length > 0);
      const waveCount = Math.max(2, Math.round((2 + f * 0.3) * (party > 1 ? 1.4 : 1)));
      let roomEhp = 0; let roomMobs = 0; let xp = 0;
      for (const r of fightRooms) {
        const ms = r.monsterIds.map((id) => monsters.find((m) => m.state.id === id)).filter((m): m is Monster => !!m);
        roomEhp += ms.reduce((a, m) => a + ehp(m), 0) + r.wavesRemaining * waveCount * mobEhp;
        roomMobs += ms.length + r.wavesRemaining * waveCount;
        for (const m of ms) {
          const mult = m.isChampion() ? CHAMPION_XP_MULT : m.state.isElite ? 3 : 1;
          xp += MONSTER_STATS[m.state.type].xp * mult;
        }
        xp += r.wavesRemaining * waveCount * mean(plain.map((m) => MONSTER_STATS[m.state.type].xp));
      }
      if (boss) xp += MONSTER_STATS[boss.state.type].xp;
      const s = out[f - 1];
      s.mobEhp += mobEhp / seeds;
      s.mobDps += mean(plain.map(dps)) / seeds;
      s.roomEhp += roomEhp / Math.max(1, fightRooms.length) / seeds;
      s.roomMobs += roomMobs / Math.max(1, fightRooms.length) / seeds;
      s.bossEhp += (boss ? ehp(boss) : 0) / seeds;
      s.bossDps += (boss ? dps(boss) : 0) / seeds;
      s.xp += xp / seeds;
      const treasure = rooms.filter((r) => r.category === 'treasure').length;
      const champion = rooms.filter((r) => r.category === 'champion').length;
      const shrines = rooms.filter((r) => r.category === 'shrine').length;
      s.relicOffers += (treasure * BUILD_TUNING.treasureRelicChance + champion * BUILD_TUNING.championRelicChance + shrines * BUILD_TUNING.altarRelicChance + (boss ? 1 : 0)) / seeds;
    }
    room.destroy();
  }
  return out;
}

/** Hamleler (zincir + Ritim) modelde açık mı — sınıf dengesi bölümü kapatıp karşılaştırır. */
let movesOn = true;

type BuildKind = 'bare' | 'typical' | 'focused';
const XP_SCALE: Record<number, number> = { 1: 1, 2: 0.75, 3: 0.6, 4: 0.5 };

type Snapshot = { level: number; relics: number; dps: number; ehp: number; maxHp: number; sustain: number; build: ComputedBuild; player: Player };

/**
 * Walk one class through ten floors and record its power at each. Picks go
 * through the real RelicEffects queue; `kind` decides how cards are chosen.
 */
function walkClass(cls: PlayerClass, party: number, diff: DifficultyId, floors: FloorStats[], kind: BuildKind, seed: number): Snapshot[] {
  reseed(seed);
  const D = DIFFICULTIES[diff];
  const p = new Player(`${cls}-${kind}`, cls, { x: 0, y: 0 });
  p.selectClass(cls);
  p.isSolo = party === 1;
  const players = new Map([[p.state.id, p]]);
  let floorNow = 1;
  const fx = new RelicEffects({ ...soloHost(players, () => floorNow), partySize: () => party });
  const branch = DPS_BRANCH[cls];
  const choose = (cards: string[]): string => {
    if (kind === 'bare') {
      const talent = cards.find((c) => cardKind(c) === 'talent' && TALENT_TREE[cls].find((t) => t.id === cardPayload(c))?.branch === branch)
        ?? cards.find((c) => cardKind(c) === 'talent');
      return talent ?? cards.find((c) => c === 'b:guc') ?? cards.find((c) => cardKind(c) === 'boon') ?? cards[0];
    }
    if (kind === 'focused') {
      // A player with a plan: always the DPS branch, then relics of the plan's tags.
      const own = cards.find((c) => cardKind(c) === 'talent' && TALENT_TREE[cls].find((t) => t.id === cardPayload(c))?.branch === branch);
      if (own) return own;
      let best = cards[0]; let bestScore = -Infinity;
      for (const c of cards) {
        let sc = botCardScore(p, c, fx.relicsOf(p));
        if (cardKind(c) === 'talent') sc = 5;
        if (cardKind(c) === 'relic') {
          const def = RELICS[cardPayload(c) as RelicId];
          if (def.tags.some((t) => FOCUS[cls].includes(t))) sc += 6;
          if (evoDef && def.id === evoDef.relicId) sc += 6;
        }
        if (sc > bestScore) { bestScore = sc; best = c; }
      }
      return best;
    }
    // typical: what a bot would take, but its own DPS branch for the talents.
    const t = cards.find((c) => cardKind(c) === 'talent');
    if (t && !p.state.talentBranch) return cards.find((c) => TALENT_TREE[cls].find((x) => x.id === cardPayload(c))?.branch === branch) ?? t;
    return botPickCard(p, cards, fx.relicsOf(p)) ?? cards[0];
  };
  const drain = (): void => {
    for (let guard = 0; guard < 40; guard++) {
      const offer = fx.activeOffer(p);
      if (!offer) return;
      if (kind === 'bare' && offer.source !== 'level') { fx['states'].get(p)!.active = null; fx['activate'](p); continue; }
      fx.pick(p, choose(offer.cards));
      // The focused build swaps to its evolution weapon once it holds the relic.
      if (kind === 'focused' && evoDef && p.getWeapon().id !== evoDef.weaponId && fx.relicsOf(p).some((r) => r.id === evoDef.relicId)) {
        p.equipWeapon(evoDef.weaponId);
        fx.checkEvolution(p);
      }
    }
  };
  // Typical weapon: the class default; the focused build hunts its evolution.
  const evoDef = EVOLUTION_IDS.map((id) => EVOLUTIONS[id]).find((e) => WEAPON_BY_ID[e.weaponId].class === cls);
  const shots: Snapshot[] = [];
  let xp = 0;
  let relicDebt = 0;
  for (let f = 1; f <= 10; f++) {
    floorNow = f;
    const fs = floors[f - 1];
    // Shop stats for every floor already behind.
    if (f > 1) p.buyShopItem({ attack: MODEL.shopPerFloor.attack, defense: MODEL.shopPerFloor.defense, maxHp: MODEL.shopPerFloor.maxHp }, 0);
    // Half this floor's XP is in hand by its middle.
    const gained = fs.xp * XP_SCALE[party] * D.xp * MODEL.xpShare;
    xp += gained / 2;
    const target = levelFromXp(xp);
    if (target > p.state.level) p.addXp(Math.max(0, xp - p.state.xp));
    fx.syncLevelPicks(p);
    drain();
    // Relic offers of floors already behind (fractional offers accumulate).
    if (f > 1) {
      relicDebt += floors[f - 2].relicOffers;
      while (relicDebt >= 1) {
        relicDebt -= 1;
        const src: BuildOfferSource = isBossFloorIndex(f - 1) && relicDebt < 1 ? 'boss' : 'treasure';
        fx.offerRelics(p, src);
        drain();
      }
    }
    shots.push(snapshot(p, fx, cls, party, f, fs));
    xp += gained / 2;
  }
  return shots;
}

const isBossFloorIndex = (f: number): boolean => [3, 5, 7, 8, 10].includes(f);

/** Damage per second against a typical target, and survivability, from the real stats. */
function snapshot(p: Player, fx: RelicEffects, cls: PlayerClass, party: number, floor: number, fs: FloorStats): Snapshot {
  const build = fx.buildOf(p);
  const pr = build.procs;
  const weapon = p.getWeapon();
  const crit = p.getCritStats();
  const t = p.getTalentBonuses();
  const hitsPerSec = TICK_RATE / Math.max(1, p.getAttackCooldownTicks());
  // Hamleler (shared/moves.ts): the three-step chain with its finisher, and the
  // Ritim streak's every-Nth sure crit plus its first tier, for the share of a
  // fight a streak is alive.
  const chain = !movesOn ? 1 : chainDamageFactor(cls, weapon.id);
  const ritim = !movesOn ? 1 : 1 + MODEL.streakUptime * ((COMBO_TUNING.critMult * COMBO_TUNING.critBonus - 1) / COMBO_TUNING.critEvery + COMBO_TIERS[0].damagePct);
  const avgHit = p.state.attack * weapon.damageMult * chain * ritim * (1 + crit.chance * (crit.multiplier - 1));
  const basic = avgHit * hitsPerSec * MODEL.hitRate;
  const element = weapon.kind === 'staff_fire' || weapon.kind === 'flask_fire' ? 'fire' : weapon.kind === 'flask_acid' ? 'poison' : 'physical';
  const evo = evolutionFor(weapon.id, fx.relicsOf(p));
  const clamp01 = (x: number): number => Math.max(0, Math.min(1, x));
  const burnApps = pr.burnOnHit * hitsPerSec + (element === 'fire' ? hitsPerSec : 0) + (pr.wispFire ? 1 / 1.2 : 0) + (evo?.id === 'cehennem_kazani' ? hitsPerSec : 0);
  const chillApps = pr.chillOnHit * hitsPerSec + (weapon.special === 'slow' ? hitsPerSec : 0);
  const poisonApps = pr.poisonOnHit * hitsPerSec + (element === 'poison' ? hitsPerSec : 0) + (evo?.id === 'engerek_pala' ? hitsPerSec : 0);
  const burnUp = clamp01(burnApps * 2);
  const chillUp = clamp01(chillApps * 2);
  const poisonUp = clamp01(poisonApps * 3);
  const allies = Math.min(3, party - 1);
  let cond = (element === 'fire' ? pr.fireDamagePct : 0) + pr.vsBurningPct * burnUp + pr.vsChilledPct * chillUp
    + pr.vsPoisonedPct * poisonUp + pr.executePct * 0.3 + pr.vsElitePct * MODEL.eliteShare
    + pr.movingPct * MODEL.movingUptime + pr.highManaPct * MODEL.highManaUptime + pr.allyPct * allies * MODEL.allyUptime;
  if (evo) {
    cond += evo.damagePct;
    if (evo.id === 'engerek_pala') cond += 0.2 * poisonUp;
  }
  // Ally aura (Ortak Ocak and the coop set) is already in attack when allies stand near:
  // RelicEffects folds it in on proximity — not here, the model has no positions.
  const ability = basic * MODEL.abilityShare[cls] * (1 + t.abilityDamageBonus);
  // Combos: a chill set up then broken by a physical hit; fire meeting poison.
  const comboMult = p.blessingMods.comboDamageMult;
  const shatter = element === 'physical' ? Math.min(chillApps, hitsPerSec) * avgHit * (SHATTER_CHILLED_MULT - 1) * comboMult * MODEL.hitRate : 0;
  const detonate = Math.min(burnApps, poisonApps, hitsPerSec) * 0.5 * (avgHit * DETONATE_DAMAGE_MULT + floor * DETONATE_FLOOR_BONUS) * comboMult;
  const dots = burnUp * (4 + floor * 0.8) + poisonUp * (3 + floor * 0.5);
  const procHits = (pr.burnOnHit + pr.poisonOnHit) * hitsPerSec * p.state.attack * 0.15;
  const wisps = (pr.wispPower) * basicDps(p) / Math.max(0.5, pr.wispRateMult) * (pr.wispCrit ? 1 + crit.chance * (crit.multiplier - 1) : 1) * (pr.wispFire ? 1 + pr.fireDamagePct : 1);
  let evoExtra = 0;
  if (evo?.id === 'gunes_asasi') evoExtra = basic * 0.45 * 0.6;
  if (evo?.id === 'firtina_arbaleti') evoExtra = basic * crit.chance * 0.6 * 2 * 0.6;
  let dps = basic * (1 + cond) + ability * (1 + cond * 0.5) + shatter + detonate + dots + procHits + wisps + evoExtra;
  // On-kill blasts: chance × blast × neighbours per kill.
  const killsPerSec = dps / Math.max(1, fs.mobEhp);
  const blastChance = Math.min(1, pr.killExplodeChance + (pr.burningExplode ? burnUp : 0));
  dps += killsPerSec * blastChance * p.state.attack * 0.6 * MODEL.blastNeighbours;

  // Survivability.
  const dr = (DEF_K / (DEF_K + p.state.defense)) * p.blessingMods.damageTakenMult * (1 - Math.min(0.5, t.dodgeChance));
  const barrierPerSec = pr.barrierEvery > 0 ? p.state.maxHp * pr.barrierPct / (pr.barrierEvery / TICK_RATE) : 0;
  const lifesteal = (t.lifesteal + p.blessingMods.lifesteal) * dps * 0.5;
  const regen = t.hpRegen * TICK_RATE;
  const critHeal = pr.critHealPct > 0 ? Math.min(2, crit.chance * hitsPerSec) * p.state.maxHp * pr.critHealPct : 0;
  const evoHeal = evo?.id === 'kan_hasadi' ? Math.min(hitsPerSec * 2, 4) * p.state.maxHp * 0.01 : 0;
  const sustain = lifesteal + regen + critHeal + evoHeal + barrierPerSec;
  const ehp = p.state.maxHp / dr;
  return { level: p.state.level, relics: fx.relicsOf(p).length, dps, ehp, maxHp: p.state.maxHp, sustain, build, player: p };
}

type Row = {
  floor: number; level: number; relics: number;
  dpsBare: number; dps: number; dpsFocused: number;
  ttkMob: number; roomSec: number; roomLoss: number; roomLossBare: number; bossSec: number;
};

function curve(party: number, diff: DifficultyId, floors: FloorStats[], seeds = 3): Row[] {
  const D = DIFFICULTIES[diff];
  const rows: Row[] = [];
  const per: Record<BuildKind, Snapshot[][]> = { bare: [], typical: [], focused: [] };
  for (const cls of CLASS_ORDER) {
    for (const kind of ['bare', 'typical', 'focused'] as BuildKind[]) {
      const runs = kind === 'bare' ? 1 : seeds;
      for (let s = 0; s < runs; s++) per[kind].push(walkClass(cls, party, diff, floors, kind, 500 + s * 17 + CLASS_ORDER.indexOf(cls)));
    }
  }
  for (let f = 1; f <= 10; f++) {
    const fs = floors[f - 1];
    const avg = (kind: BuildKind, pick: (s: Snapshot) => number): number => {
      const xs = per[kind].map((run) => pick(run[f - 1]));
      return xs.reduce((a, b) => a + b, 0) / xs.length;
    };
    const dps = avg('typical', (s) => s.dps);
    const mobEhp = fs.mobEhp * D.monsterHp;
    const roomEhp = fs.roomEhp * D.monsterHp;
    const roomSec = roomEhp / (dps * party);
    // HP lost in a room: monsters on you × their damage × the share that lands, against your EHP and sustain.
    const loss = (kind: BuildKind): number => avg(kind, (s) => {
      const engaged = Math.min(MODEL.engagedPerPlayer, fs.roomMobs / party);
      const incoming = engaged * fs.mobDps * D.monsterDamage * MODEL.hitTaken;
      const sec = roomEhp / (s.dps * party);
      const lost = incoming * sec * (s.maxHp / s.ehp) - s.sustain * sec;
      return Math.max(0, lost / s.maxHp - MODEL.roomHeal);
    });
    rows.push({
      floor: f, level: avg('typical', (s) => s.level), relics: avg('typical', (s) => s.relics),
      dpsBare: avg('bare', (s) => s.dps), dps, dpsFocused: avg('focused', (s) => s.dps),
      ttkMob: mobEhp / dps, roomSec, roomLoss: loss('typical'), roomLossBare: loss('bare'),
      bossSec: fs.bossEhp > 0 ? fs.bossEhp * D.monsterHp / (dps * party) : 0,
    });
  }
  return rows;
}

function printCurve(title: string, rows: Row[]): void {
  console.log(`\n  ${title}`);
  console.log('  kat  sv  kal   DPS çıp/ola/odk     tek düşman  oda sn  oda can%  (çıplak)  boss sn');
  for (const r of rows) {
    console.log(
      `  ${String(r.floor).padStart(3)} ${r.level.toFixed(1).padStart(4)} ${r.relics.toFixed(1).padStart(4)}  `
      + `${r.dpsBare.toFixed(0).padStart(5)}/${r.dps.toFixed(0).padStart(4)}/${r.dpsFocused.toFixed(0).padStart(4)}  `
      + `${r.ttkMob.toFixed(2).padStart(9)} s ${r.roomSec.toFixed(1).padStart(7)} ${(r.roomLoss * 100).toFixed(0).padStart(8)}% ${(r.roomLossBare * 100).toFixed(0).padStart(8)}%  `
      + `${r.bossSec > 0 ? r.bossSec.toFixed(0).padStart(6) : '     -'}`,
    );
  }
}

section('Güç eğrisi (gerçek kat üreticisi + gerçek oyuncu değerleri)');
const floorsByParty: Record<number, FloorStats[]> = {};
for (const party of [1, 2, 3, 4]) floorsByParty[party] = measureFloors(party, 3);

const curves: Record<string, Row[]> = {};
for (const party of [1, 2, 3, 4]) {
  for (const diff of DIFFICULTY_ORDER) {
    curves[`${party}:${diff}`] = curve(party, diff, floorsByParty[party], 3);
  }
}
for (const party of [1, 2, 4]) printCurve(`${party} oyuncu · Normal`, curves[`${party}:normal`]);
printCurve('1 oyuncu · Kâbus', curves['1:nightmare']);
if (verbose) for (const key of Object.keys(curves)) printCurve(key, curves[key]);
if (verbose) console.log('  kalıntı sunumu/kat (1p): ' + floorsByParty[1].map((f) => f.relicOffers.toFixed(2)).join(' '));

{
  const n1 = curves['1:normal'];
  check('1. kat çabuk: tek düşman ≤ 1.3 sn', n1[0].ttkMob <= 1.3, `${n1[0].ttkMob.toFixed(2)} sn`);
  check('1-3. kat çabuk: tek düşman ≤ 1.0 sn, oda ≤ 8 sn', n1.slice(0, 3).every((r) => r.ttkMob <= 1.0 && r.roomSec <= 8), n1.slice(0, 3).map((r) => `${r.ttkMob.toFixed(2)}s/${r.roomSec.toFixed(1)}s`).join(' '));
  check('1. kat rahat: odada can kaybı ≤ %25', n1[0].roomLoss <= 0.25, `${(n1[0].roomLoss * 100).toFixed(0)}%`);
  // Floors 2-3 are the base game's hardest stretch in this model (monsters step up
  // before the first big talents); the build layer must not make them harder.
  check('erken katları kalıntı katmanı zorlaştırmaz (1-4. kat olağan ≤ çıplak + 3 puan)', n1.slice(0, 4).every((r) => r.roomLoss <= r.roomLossBare + 0.03));
  const lateOk = [1, 2, 3, 4].every((n) => {
    const r = curves[`${n}:normal`][9];
    return r.bossSec >= 30 && r.bossSec <= 170;
  });
  check('10. kat boss dövüşü 30-170 sn (1-4 oyuncu, Normal)', lateOk, [1, 2, 3, 4].map((n) => `${n}p ${curves[`${n}:normal`][9].bossSec.toFixed(0)}s`).join(' '));
  const notTrivial = [1, 2, 3, 4].every((n) => curves[`${n}:normal`][9].roomLoss >= 0.08);
  const notImpossible = [1, 2, 3, 4].every((n) => curves[`${n}:normal`][9].roomLoss <= 1.0);
  check('10. kat bedava değil (olağan build odada ≥ %8 can kaybeder)', notTrivial, [1, 2, 3, 4].map((n) => `${(curves[`${n}:normal`][9].roomLoss * 100).toFixed(0)}%`).join(' '));
  check('10. kat imkânsız değil (olağan build odada ≤ %100)', notImpossible);
  const buildGap = n1[9].dps / n1[9].dpsBare;
  check('build fark yaratır: 10. katta olağan ≥ 1.2× çıplak DPS', buildGap >= 1.2, `${buildGap.toFixed(2)}×`);
  // Averaged over party sizes: in solo the bot-like "typical" pick already
  // chases its evolution, so a single party size swings with the floor mix.
  const focusGap = [1, 2, 3, 4].map((n) => curves[`${n}:normal`][9]).reduce((a, r) => a + r.dpsFocused / r.dps, 0) / 4;
  check('odaklı build olağandan güçlü (1-4 oyuncu ortalaması)', focusGap >= 1.05 && n1[9].dpsFocused >= n1[9].dps, `${focusGap.toFixed(2)}× (tek: ${(n1[9].dpsFocused / n1[9].dps).toFixed(2)}×)`);
  check('geç katta build ister: çıplak build 10. katta belirgin zorlanır', n1[9].roomLossBare >= n1[9].roomLoss * 1.25, `${(n1[9].roomLossBare * 100).toFixed(0)}% / ${(n1[9].roomLoss * 100).toFixed(0)}%`);
  check('erken katlarda build şart değil (1. kat çıplak ≈ olağan)', n1[0].dps / n1[0].dpsBare < 1.25);
  const monotonic = n1.every((r, i) => i === 0 || (r.dps > n1[i - 1].dps * 0.98 && floorsByParty[1][i].mobEhp > floorsByParty[1][i - 1].mobEhp));
  check('her katta oyuncu ve canavar güçlenir', monotonic);
  // Two percentage points of slack: the walks are seeded runs, not an average over many.
  const diffOrder = DIFFICULTY_ORDER.every((d, i) => i === 0 || curves[`1:${d}`][9].roomLoss >= curves[`1:${DIFFICULTY_ORDER[i - 1]}`][9].roomLoss - 0.02)
    && curves['1:nightmare'][9].roomLoss > curves['1:easy'][9].roomLoss + 0.1;
  check('zorluk sırası tutar (10. kat can kaybı)', diffOrder, DIFFICULTY_ORDER.map((d) => `${d} ${(curves[`1:${d}`][9].roomLoss * 100).toFixed(0)}%`).join(' '));
  const nm = curves['1:nightmare'][9];
  check('Kâbus 10. kat çok sert ama mümkün (odada ≤ %160)', nm.roomLoss <= 1.6, `${(nm.roomLoss * 100).toFixed(0)}%`);
  const party4 = curves['4:normal'][9].bossSec / curves['1:normal'][9].bossSec;
  check('4 kişide boss süresi tek kişiye yakın (0.6-1.6×)', party4 >= 0.6 && party4 <= 1.6, `${party4.toFixed(2)}×`);
  check('10. kata kadar ortalama 6+ kalıntı', n1[9].relics >= 6, `${n1[9].relics.toFixed(1)}`);
}

// ===========================================================================
section('Sınıf dengesi (hamleler dahil: zincir, Bitiriş, Ritim)');
{
  // Power = √(DPS × survivability) on floor 10 with the typical build. This
  // model counts neither the healer's healing nor how many targets an area
  // attack catches, so the absolute band is only a guard against a runaway
  // class. The real question for the moves is relative: with them on, does any
  // class gain markedly more than the others (1-4 players × 4 difficulties)?
  const powerTable = (): number[][] => {
    const out: number[][] = [];
    for (const party of [1, 2, 3, 4]) {
      for (const diff of DIFFICULTY_ORDER) {
        out.push(CLASS_ORDER.map((cls) => {
          const s = walkClass(cls, party, diff, floorsByParty[party], 'typical', 700 + CLASS_ORDER.indexOf(cls))[9];
          return Math.sqrt(s.dps * (s.ehp + s.sustain * 10));
        }));
      }
    }
    return out;
  };
  movesOn = false;
  const before = powerTable();
  movesOn = true;
  const after = powerTable();
  let worstHigh = 0;
  let worstLow = 9;
  let baseHigh = 0;
  let baseLow = 9;
  let shiftSpread = 0;
  let row = '';
  for (let k = 0; k < after.length; k++) {
    const mean = after[k].reduce((a, b) => a + b, 0) / after[k].length;
    const baseMean = before[k].reduce((a, b) => a + b, 0) / before[k].length;
    worstHigh = Math.max(worstHigh, Math.max(...after[k]) / mean);
    worstLow = Math.min(worstLow, Math.min(...after[k]) / mean);
    baseHigh = Math.max(baseHigh, Math.max(...before[k]) / baseMean);
    baseLow = Math.min(baseLow, Math.min(...before[k]) / baseMean);
    const gain = after[k].map((v, i) => v / before[k][i]);
    shiftSpread = Math.max(shiftSpread, Math.max(...gain) / Math.min(...gain));
    if (k === DIFFICULTY_ORDER.length + DIFFICULTY_ORDER.indexOf('normal')) {
      row = CLASS_ORDER.map((c, i) => `${c} ${(after[k][i] / mean).toFixed(2)} (+${((gain[i] - 1) * 100).toFixed(0)}%)`).join(' · ');
    }
  }
  console.log('  2 oyuncu · Normal, 10. kat güç / ortalama (hamlelerin kattığı): ' + row);
  check('hamleler hiçbir sınıfı kayırmaz (kazanç en çok / en az ≤ 1.12, 1-4 oyuncu × 4 zorluk)', shiftSpread <= 1.12, `${shiftSpread.toFixed(3)}`);
  check('hamleler sınıf farkını açmaz (en güçlü / en zayıf oranı hamlesiz hâlin ±0.05 içinde)',
    worstHigh <= baseHigh + 0.05 && worstLow >= baseLow - 0.05,
    `en güçlü ${baseHigh.toFixed(2)}→${worstHigh.toFixed(2)}×, en zayıf ${baseLow.toFixed(2)}→${worstLow.toFixed(2)}×`);
  for (const cls of CLASS_ORDER) {
    for (const w of CLASS_WEAPONS[cls]) {
      const f = chainDamageFactor(cls, w.id);
      check(`zincir çarpanı makul: ${w.name} ${f.toFixed(2)}`, f >= 1.04 && f <= 1.3, f.toFixed(2));
    }
  }
}

// ===========================================================================
section('Tek kalıntı sınırı (10. kat, çıplak build, 3. derece)');
{
  const CAP_DPS = 0.3;
  const CAP_EHP = 0.4;
  const floors = floorsByParty[2];
  let worst = { id: '', cls: '', gain: 0 };
  let worstEhp = { id: '', cls: '', gain: 0 };
  const table: Array<[string, number]> = [];
  for (const id of RELIC_IDS) {
    let best = 0;
    for (const cls of CLASS_ORDER) {
      const run = walkClass(cls, 2, 'normal', floors, 'bare', 900 + CLASS_ORDER.indexOf(cls));
      const base = run[9];
      const p = base.player;
      const fx = new RelicEffects({ ...soloHost(new Map([[p.state.id, p]]), () => 10), partySize: () => 2 });
      for (let r = 0; r < RELIC_MAX_RANK; r++) fx.addRelic(p, id);
      const after = snapshot(p, fx, cls, 2, 10, floors[9]);
      // Its evolution is judged separately (it needs the weapon too).
      const evo = EVOLUTION_IDS.some((e) => EVOLUTIONS[e].relicId === id && EVOLUTIONS[e].weaponId === p.getWeapon().id);
      const gain = after.dps / base.dps - 1;
      const ehpGain = (after.ehp + after.sustain * 10) / (base.ehp + base.sustain * 10) - 1;
      if (!evo && gain > worst.gain) worst = { id, cls, gain };
      if (ehpGain > worstEhp.gain) worstEhp = { id, cls, gain: ehpGain };
      if (!evo) best = Math.max(best, gain);
    }
    table.push([id, best]);
  }
  table.sort((a, b) => b[1] - a[1]);
  console.log('  en güçlü 8 (en iyi sınıfında DPS artışı, evrim hariç): ' + table.slice(0, 8).map(([id, g]) => `${RELICS[id as RelicId].name} +${(g * 100).toFixed(0)}%`).join(', '));
  check(`hiçbir kalıntı tek başına DPS'i %${CAP_DPS * 100}'dan fazla artırmaz`, worst.gain <= CAP_DPS, `${worst.id}/${worst.cls} +${(worst.gain * 100).toFixed(0)}%`);
  check(`hiçbir kalıntı tek başına dayanıklılığı %${CAP_EHP * 100}'tan fazla artırmaz`, worstEhp.gain <= CAP_EHP, `${worstEhp.id}/${worstEhp.cls} +${(worstEhp.gain * 100).toFixed(0)}%`);
  const useless = table.filter(([id, g]) => g < 0.005 && !['tas_kabuk', 'kalkan_kirigi', 'dikenli_halka', 'dev_kemeri', 'kan_kadehi', 'ruzgar_tuyu', 'golge_pelerini', 'mana_kristali', 'bekci_feneri', 'can_bagi', 'kum_saati', 'buzul_zirhi', 'kemik_muska', 'kara_lale', 'anka_tuyu', 'savas_davulu', 'ortak_ocak', 'veba_sisesi'].includes(id));
  check('saldırı kalıntılarının hepsi bir işe yarar', useless.length === 0, useless.map(([id]) => id).join(', '));
}

section('Evrimler');
{
  const floors = floorsByParty[1];
  for (const id of EVOLUTION_IDS) {
    const evo = EVOLUTIONS[id];
    const cls = WEAPON_BY_ID[evo.weaponId].class;
    const run = walkClass(cls, 1, 'normal', floors, 'bare', 1200);
    const p = run[9].player;
    p.equipWeapon(evo.weaponId);
    const fx = new RelicEffects({ ...soloHost(new Map([[p.state.id, p]]), () => 10), partySize: () => 1 });
    const base = snapshot(p, fx, cls, 1, 10, floors[9]);
    fx.addRelic(p, evo.relicId);
    const after = snapshot(p, fx, cls, 1, 10, floors[9]);
    const gain = after.dps / base.dps - 1;
    if (verbose) console.log(`    ${evo.name}: +${(gain * 100).toFixed(0)}% DPS`);
    check(`${evo.name} açılır ve %70'i aşmaz`, p.state.evolved === id && gain <= 0.7, `+${(gain * 100).toFixed(0)}%`);
  }
}

if (BOON_IDS.length < 3) failures++;
console.log(failures === 0 ? '\nAll power checks passed.' : `\n${failures} power check(s) FAILED.`);
process.exit(failures === 0 ? 0 : 1);
