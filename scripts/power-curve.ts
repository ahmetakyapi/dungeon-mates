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
 *
 * Örneklem (6 Ara 2026, büyütüldü): oyuncu sayısı başına `PF_SEEDS` (64) kat tohumu,
 * `PF_SEED_BASE` (1000) tabanından; her eğride sınıf başına `PF_WALKS` (12) yürüyüş, sınıf tablosunda
 * takım boyu başına `PF_CLASS_SEEDS` (8). Yürüyüşlerin XP'si ±`XP_SPREAD` (%15, `PF_XP_SPREAD`) yayılır,
 * tılsım tekliflerinin kesirli sayısı farklı evreden başlar: tek bir XP toplamı seviye eşiğinin bir
 * yanına düşüp bütün eğriyi bir seviye kaydırıyordu. Eski 6 tohum × 6 yürüyüşte değişmemiş kod başka
 * tabanda 6-10 denetimden düşüyordu (bantlar tek örnekleme oturmuştu); şimdi 1000-23000 arası 12
 * tabanın 11'i yeşil (19000'de "kan_kokusu işe yarar" denetimi tek çıplak yürüyüşe bağlı, açık).
 * Bir değişikliği en az üç tabanda (PF_SEED_BASE=1000/3000/5000) dene; süre ~15-20 sn.
 */
import type { Server, Socket } from 'socket.io';
import { GameRoom } from '../server/GameRoom';
import { Player } from '../server/entities/Player';
import type { Monster } from '../server/entities/Monster';
import type { DungeonRoom } from '../shared/types';
import { RelicEffects, basicDps, type RelicHost } from '../server/RelicEffects';
import { splashCrowdMult } from '../server/WeaponEffects';
import { botCardScore, botPickCard } from '../server/BotController';
import {
  ATTACK_PROFILES, BOON_IDS, BUILD_TUNING, CLASS_ORDER, CHAMPION_XP_MULT, DEF_K, DIFFICULTIES, DIFFICULTY_ORDER,
  DETONATE_DAMAGE_MULT, DETONATE_FLOOR_BONUS, EVOLUTIONS, EVOLUTION_IDS, MONSTER_STATS, RELICS, RELIC_IDS,
  RELIC_MAX_RANK, RELIC_TAGS, SET_BONUSES, CLASS_RESONANCE, RESONANCE_TAG_NEED, SHATTER_CHILLED_MULT, TICK_RATE, TALENT_TREE, WEAPON_BY_ID,
  cardKind, cardPayload, computeBuild, decodeBoons, decodeRelics, describeCard, encodeBoons, encodeRelics,
  evolutionFor, isBossMonster, isMiniBoss, levelFromXp, rollLevelCards, rollRelicCards, createRng,
  type BuildOfferSource, type ComputedBuild, type DifficultyId, type MonsterType, type PlayerClass, type RelicId, type RelicTag,
  type TalentBranch,
  COMBO_TIERS, COMBO_TUNING, CLASS_WEAPONS, chainDamageFactor,
  ABILITY_MAX_COOLDOWNS, SECONDARY_MAX_COOLDOWNS, SECONDARY_TUNING, BOSS_POISE, BOSS_TUNING, WEAPON_TUNING, MINI_BOSS_BY_FLOOR,
  waveMonsterCount, MONSTER_XP_MULT, XP_SHARE_BY_PLAYERS, TELEGRAPH_WEIGHT, BOSS_PHASES,
  difficultyFloorDamage, CLASS_TECH_TUNING, DODGE_COOLDOWN_TICKS, PASSIVE_TUNING,
} from '../shared/types';
import {
  BOSS_CHARGE_DAMAGE_MULT, DEMON_CHARGE_DAMAGE_MULT, DEMON_PHASE_ATTACK_MULT, FLAME_SPIN_DAMAGE_MULT, FORGE_OVERHEAT_ATTACK_MULT, FORGE_SLAM_DAMAGE_MULT, SUNBURST_DAMAGE_MULT,
} from '../server/entities/BossAI';

import { check, section, finish } from './lib/check';
const verbose = !!process.env.POWER_VERBOSE;

// Deterministic: Math.random drives the floor generator and the relic dice.
let rngState = createRng(20261205);
Math.random = () => rngState();
const reseed = (n: number): void => { rngState = createRng(n); };
/** Güç eğrisinin koşuları XP'yi bu oranda yayar (seviye eşiğine oturan tek XP toplamı yerine). */
const XP_SPREAD = Number(process.env.PF_XP_SPREAD ?? 0.15);
/** Walks per class and party size in the class-balance table (PF_CLASS_SEEDS). */
const CLASS_SEEDS = Math.max(2, Number(process.env.PF_CLASS_SEEDS ?? 8));
/** Focused walks per class in the Sınıf Uyumu check. */
const RESONANCE_WALKS = 16;
/** Walks per class in each curve (PF_WALKS): XP and relic offers jittered across them. */
const WALKS = Math.max(2, Number(process.env.PF_WALKS ?? 12));
/** Tek kişi 1-3. kat oda kaybının alt sınırı (bkz. beceri denetimi). */
const SOLO_EARLY_LOSS_MIN = 0.04;

// ===========================================================================
section('Kalıntı verisi');
{
  check(`30-45 kalıntı (${RELIC_IDS.length})`, RELIC_IDS.length >= 30 && RELIC_IDS.length <= 45);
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
  // Teklif uyumu: sınıfın Uyum etiketleri ve silahın evrim tılsımı daha sık gelir (zar yine zar).
  let evoPlain = 0; let evoArmed = 0; let tagPlain = 0; let tagClass = 0;
  const alchTags = CLASS_RESONANCE.alchemist.tags;
  for (let i = 0; i < 1200; i++) {
    const base = { floor: 5, partySize: 1, owned: [] as { id: RelicId; rank: number }[] };
    if (rollRelicCards(base, 'treasure').includes('r:ejder_yuregi')) evoPlain++;
    if (rollRelicCards({ ...base, cls: 'mage', weaponId: 'mage_fire_staff' }, 'treasure').includes('r:ejder_yuregi')) evoArmed++;
    const hits = (cards: string[]): number => cards.filter((c) => cardKind(c) === 'relic' && RELICS[cardPayload(c) as RelicId].tags.some((t) => alchTags.includes(t))).length;
    tagPlain += hits(rollRelicCards(base, 'treasure'));
    tagClass += hits(rollRelicCards({ ...base, cls: 'alchemist' }, 'treasure'));
  }
  check('silahın evrim tılsımı teklifte öne çıkar', evoArmed > evoPlain * 1.3, `silahsız ${evoPlain}, ateş asasıyla ${evoArmed} / 1200`);
  check('sınıfın Uyum etiketleri teklifte öne çıkar ama tekel olmaz', tagClass > tagPlain * 1.15 && tagClass < 1200 * 3 * 0.85, `bağlamsız ${tagPlain}, simyacı ${tagClass} kart`);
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
  // The picks above are random: the eye may already be in hand (then it ranks up).
  const eyeRank = fx.relicsOf(p).find((r) => r.id === 'kartal_gozu')?.rank ?? 0;
  fx.addRelic(p, 'kartal_gozu');
  check('Kartal Gözü kritiği artırır', eyeRank >= 3 || p.getCritStats().chance > crit0 + (eyeRank === 0 ? 0.05 : 0.03), `${crit0.toFixed(3)} → ${p.getCritStats().chance.toFixed(3)} (derece ${eyeRank})`);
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
  // Rooms count as already cleared: emptying them must not pay room rewards (a treasure
  // room's relic offer would break the idle-offer check below).
  for (const r of room['rooms'] as DungeonRoom[]) r.cleared = true;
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
  check('oyun durumu teklif taşımıyor (boşta)', Object.keys(offers).length === 0, JSON.stringify(offers));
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
  /** …on a player who reads the telegraphs and steps out (the skill the curve rewards). */
  hitTakenDodging: 0.15,
  /** …on a careless player who never dodges (boss pressure check). */
  hitTakenCareless: 0.6,
  /** At most this many monsters are on one player at a time. */
  engagedPerPlayer: 2.5,
  /** Skills (E, C, ultimate) as a share of basic attack damage, before ability bonus. */
  abilityShare: { warrior: 0.3, mage: 0.45, archer: 0.35, healer: 0.25, rogue: 0.4, alchemist: 0.5 } as Record<PlayerClass, number>,
  /**
   * Sınıf teknikleri (shared/moves.ts → CLASS_TECH_TUNING), 10 Ara 2026: how often each one is up.
   * Arkadan Vuruş: share of hits from behind. Sıçrama Atışı: a dodge every this many seconds.
   * Kalkan İtmesi: share of finishers thrown with the shield up. Arkan Mızrağı: share of the big
   * shots fired at a lone target (≤ 2 around it). Erime is a status combo, Donmuş Asit and Vur-Kaç
   * are control and tempo: not counted as damage.
   */
  tech: { backstabUptime: 0.3, archerDodgeSec: 4, shieldBashUptime: 0.25, lanceSoloShare: 0.5 },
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
  /** Monsters around the target in a crowd fight (class balance). */
  crowdSize: 4,
  /** Splash share of a basic hit before the crowd bonus (GameRoom AOE_DAMAGE_MULTIPLIER). */
  splashMult: 0.6,
  /** Monsters a class's skills catch in a crowd. */
  abilityTargets: { warrior: 2.5, mage: 3.2, archer: 2.2, healer: 1.5, rogue: 2, alchemist: 3.2 } as Record<PlayerClass, number>,
  /** Share of healing that lands on someone who needed it. */
  healEfficiency: 0.6,
  /**
   * Boss fights: share of the fight a typical player is hitting the boss — the
   * rest goes to dodging patterns, adds, phase roars and walking back in.
   * Calibrated against the real fights in check:bossfight (scripts/bossfight-sim.ts:
   * the actual GameRoom, a bot-piloted "human" + bots, Normal): a bigger party
   * spends more of the fight spread out, reviving and out of reach, so uptime
   * falls with party size. Bekçi fights (champion room, adds, the gang) another
   * `miniUptimeMult` lower.
   */
  bossUptimeByParty: { 1: 0.4, 2: 0.33, 3: 0.25, 4: 0.18 } as Record<number, number>,
  miniUptimeMult: 0.8,
  /**
   * Per-floor pace of a party's real boss / Bekçi fight against this model (uptime
   * multiplier, index = floor - 1; 3 players halfway between 2 and 4). A boss is no
   * longer held still by being hit (hit-stop / knock-back do not stop its AI), so a
   * party's late fights run at a pace the flat uptime does not see; the values are
   * model ÷ real fight time from check:bossfight (12 runs, Normal). Recalibrated 10 Dec 2026 after the
   * party boss-HP cut (BOSS_PARTY_HP_WEIGHT): FIGHT_SEED 20261206 / 7 / 11 × 8 runs, mean of medians
   * (the old row ran 20-35% fast at the late floors: 2-person final 126 s modelled vs 192 s real).
   */
  bossPartyPace: {
    2: [1, 1.44, 0.77, 0.45, 0.56, 1.57, 1.23, 1.49, 1.68, 1.24],
    4: [1, 1.11, 1.64, 0.68, 0.63, 2.58, 1.59, 1.77, 3.63, 2.32],
  } as Record<number, readonly number[]>,
  /** While a boss reels (exhausted / poise broken) the party is on it this much. */
  reelUptime: 0.8,
};

/** Splash attacks: share of the pack around the target a burst catches. */
const SPLASH_COVER: Partial<Record<string, number>> = {
  staff_fire: 0.5, flask_acid: 0.5, flask_fire: 0.55, bomb: 0.85,
};

const DPS_BRANCH: Record<PlayerClass, TalentBranch> = {
  warrior: 'branch_b', mage: 'branch_a', archer: 'branch_a', healer: 'branch_a', rogue: 'branch_a', alchemist: 'branch_a',
};
/** The focused build follows its class's Sınıf Uyumu path (shared/relics.ts → CLASS_RESONANCE). */
const FOCUS = {} as Record<PlayerClass, readonly RelicTag[]>;
for (const c of CLASS_ORDER) FOCUS[c] = [...CLASS_RESONANCE[c].tags, ...(CLASS_RESONANCE[c].depthTags ?? [])];

type FloorStats = {
  /** Mean effective HP (defense folded in) of a normal monster. */
  mobEhp: number;
  /** Raw damage per second of a normal monster if every swing landed. */
  mobDps: number;
  /** Damage-weighted telegraph weight of those swings (0 = all chip, 1 = all heavy). */
  heavyShare: number;
  /** Effective HP of a whole room (initial monsters + waves). */
  roomEhp: number;
  roomMobs: number;
  bossEhp: number;
  bossDps: number;
  /** Bekçi in the champion room (0 on floors without one, averaged over the seeds that had one). */
  miniEhp: number;
  miniSeen: number;
  /** Scaled attack of the floor boss / Bekçi (for the one-shot check) and their types. */
  bossAtk: number;
  miniAtk: number;
  bossType: MonsterType | null;
  miniType: MonsterType | null;
  xp: number;
  relicOffers: number;
};

/** Floors generated by the real GameRoom, at Normal; difficulty is a scale on top. */
function measureFloors(party: number, seeds: number): FloorStats[] {
  const out: FloorStats[] = [];
  for (let f = 1; f <= 10; f++) out.push({ mobEhp: 0, mobDps: 0, heavyShare: 0, roomEhp: 0, roomMobs: 0, bossEhp: 0, bossDps: 0, miniEhp: 0, miniSeen: 0, bossAtk: 0, miniAtk: 0, bossType: null, miniType: null, xp: 0, relicOffers: 0 });
  for (let seed = 0; seed < seeds; seed++) {
    reseed(Number(process.env.PF_SEED_BASE ?? 1000) + party * 31 + seed);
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
      const mini = monsters.find((m) => isMiniBoss(m.state.type) && !rooms.find((r) => r.id === m.roomId)?.isBossRoom);
      const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
      const plain = normals.filter((m) => !m.state.isElite);
      const mobEhp = mean(plain.map(ehp));
      const fightRooms = rooms.filter((r) => !r.isStartRoom && !r.isBossRoom && r.monsterIds.length > 0);
      const waveCount = waveMonsterCount(f, party);
      let roomEhp = 0; let roomMobs = 0; let xp = 0;
      for (const r of fightRooms) {
        // The Bekçi is its own fight (miniSec column); its room's escort still counts.
        const ms = r.monsterIds.map((id) => monsters.find((m) => m.state.id === id)).filter((m): m is Monster => !!m && !isMiniBoss(m.state.type));
        roomEhp += ms.reduce((a, m) => a + ehp(m), 0) + r.wavesRemaining * waveCount * mobEhp;
        roomMobs += ms.length + r.wavesRemaining * waveCount;
        for (const m of ms) {
          const mult = m.isChampion() ? CHAMPION_XP_MULT : m.state.isElite ? 3 : 1;
          xp += MONSTER_STATS[m.state.type].xp * mult * MONSTER_XP_MULT;
        }
        xp += r.wavesRemaining * waveCount * mean(plain.map((m) => MONSTER_STATS[m.state.type].xp)) * MONSTER_XP_MULT;
      }
      if (boss) xp += MONSTER_STATS[boss.state.type].xp;
      if (mini && fightRooms.some((r) => r.id === mini.roomId)) xp += MONSTER_STATS[mini.state.type].xp * (mini.isChampion() ? CHAMPION_XP_MULT : mini.state.isElite ? 3 : 1) * MONSTER_XP_MULT;
      const s = out[f - 1];
      s.mobEhp += mobEhp / seeds;
      s.mobDps += mean(plain.map(dps)) / seeds;
      // Damage-weighted share of telegraph weight (shared/difficulty.ts → telegraphHitMult is linear in it).
      const tw = (m: Monster): number => Math.max(0, Math.min(1, (ATTACK_PROFILES[m.state.type].windupTicks - TELEGRAPH_WEIGHT.chipTicks) / (TELEGRAPH_WEIGHT.heavyTicks - TELEGRAPH_WEIGHT.chipTicks)));
      s.heavyShare += plain.reduce((a, m) => a + dps(m) * tw(m), 0) / Math.max(1e-6, plain.reduce((a, m) => a + dps(m), 0)) / seeds;
      s.roomEhp += roomEhp / Math.max(1, fightRooms.length) / seeds;
      s.roomMobs += roomMobs / Math.max(1, fightRooms.length) / seeds;
      s.bossEhp += (boss ? ehp(boss) : 0) / seeds;
      s.bossDps += (boss ? dps(boss) : 0) / seeds;
      s.bossAtk += (boss ? boss.scaledAttack : 0) / seeds;
      if (boss) s.bossType = boss.state.type;
      if (mini) {
        // Averaged over the seeds that rolled a Bekçi (the rest hold a named champion).
        s.miniEhp += ehp(mini);
        s.miniAtk += mini.scaledAttack;
        s.miniSeen += 1;
        s.miniType = mini.state.type;
      }
      s.xp += xp / seeds;
      const treasure = rooms.filter((r) => r.category === 'treasure').length;
      const champion = rooms.filter((r) => r.category === 'champion').length;
      const shrines = rooms.filter((r) => r.category === 'shrine').length;
      s.relicOffers += (treasure * BUILD_TUNING.treasureRelicChance + champion * BUILD_TUNING.championRelicChance + shrines * BUILD_TUNING.altarRelicChance + (boss ? 1 : 0)) / seeds;
    }
    room.destroy();
  }
  for (const s of out) {
    if (s.miniSeen > 0) { s.miniEhp /= s.miniSeen; s.miniAtk /= s.miniSeen; }
  }
  return out;
}

/** Hamleler (zincir + Ritim) modelde açık mı — sınıf dengesi bölümü kapatıp karşılaştırır. */
let movesOn = true;

type BuildKind = 'bare' | 'typical' | 'plain' | 'focused';
const XP_SCALE: Record<number, number> = XP_SHARE_BY_PLAYERS;

type Snapshot = {
  level: number; relics: number; dps: number; ehp: number; maxHp: number; sustain: number; build: ComputedBuild; player: Player;
  /** DPS with a pack on the target (area attacks catch more), and HP/s this class restores to allies. */
  crowdDps: number; support: number;
  /** Share of an ally's damage this build adds to each nearby ally (aura buffs × allies × uptime). */
  allyBuff: number;
};

/**
 * Walk one class through ten floors and record its power at each. Picks go
 * through the real RelicEffects queue; `kind` decides how cards are chosen.
 */
function walkClass(cls: PlayerClass, party: number, diff: DifficultyId, floors: FloorStats[], kind: BuildKind, seed: number, xpMult = 1, relicPhase = 0): Snapshot[] {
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
          // The plan: fill each Sınıf Uyumu tag to its set first, then deepen them.
          const counts = fx.buildOf(p).tagCounts;
          const fresh = !fx.relicsOf(p).some((r) => r.id === def.id);
          let focus = 0;
          for (const t of def.tags) {
            if (!FOCUS[cls].includes(t)) continue;
            const core = CLASS_RESONANCE[cls].tags.includes(t);
            focus = Math.max(focus, core && fresh && counts[t] < RESONANCE_TAG_NEED ? 9 : 5);
          }
          sc += focus;
          if (evoDef && def.id === evoDef.relicId) sc += 6;
        }
        if (sc > bestScore) { bestScore = sc; best = c; }
      }
      return best;
    }
    // typical: what a bot would take, but its own DPS branch for the talents.
    // plain: a player without a class plan — the bot's card sense (talents, rarity,
    // set thresholds, evolution) minus its role taste, which already steers bots
    // toward their class's Sınıf Uyumu. The focused build is measured against it.
    const t = cards.find((c) => cardKind(c) === 'talent');
    if (t && !p.state.talentBranch) return cards.find((c) => TALENT_TREE[cls].find((x) => x.id === cardPayload(c))?.branch === branch) ?? t;
    if (kind === 'typical') return botPickCard(p, cards, fx.relicsOf(p)) ?? cards[0];
    let best = cards[0]; let bestScore = -Infinity;
    for (const c of cards) {
      const sc = plainCardScore(p, c, fx.relicsOf(p));
      if (sc > bestScore) { bestScore = sc; best = c; }
    }
    return best;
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
  // Fractional relic offers turn into whole offers at integer crossings; runs start at
  // different phases so the crossing does not land on the same floor for the whole sample.
  let relicDebt = relicPhase;
  for (let f = 1; f <= 10; f++) {
    floorNow = f;
    const fs = floors[f - 1];
    // Shop stats for every floor already behind.
    if (f > 1) p.buyShopItem({ attack: MODEL.shopPerFloor.attack, defense: MODEL.shopPerFloor.defense, maxHp: MODEL.shopPerFloor.maxHp }, 0);
    // Half this floor's XP is in hand by its middle.
    const gained = fs.xp * XP_SCALE[party] * D.xp * MODEL.xpShare * xpMult;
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

/** botCardScore without the role taste: what a planless player sees in a card. */
const PLAIN_RARITY: Record<string, number> = { common: 5, rare: 7, epic: 9, legendary: 12 };
function plainCardScore(p: Player, card: string, owned: readonly { id: RelicId; rank: number }[]): number {
  if (cardKind(card) !== 'relic') return botCardScore(p, card, owned);
  const id = cardPayload(card) as RelicId;
  const def = RELICS[id];
  const have = owned.find((r) => r.id === id);
  if (have && have.rank >= RELIC_MAX_RANK) return 0;
  let score = PLAIN_RARITY[def.rarity];
  if (have) return score + 0.5;
  const counts = computeBuild(owned).tagCounts;
  for (const tag of def.tags) if (SET_BONUSES[tag].some((b) => b.need === counts[tag] + 1)) score += 3;
  const evo = EVOLUTION_IDS.map((e) => EVOLUTIONS[e]).find((e) => e.relicId === id);
  if (evo && evo.weaponId === p.getWeapon().id) score += 8;
  return score;
}

const isBossFloorIndex = (f: number): boolean => [3, 5, 7, 8, 10].includes(f);

/** Damage per second against a typical target, and survivability, from the real stats. */
/**
 * Class techniques as extra basic damage: `single` on one target, `crowd` the extra
 * targets a piercing tech shot catches in a pack (share of basic damage).
 */
function techBonus(cls: PlayerClass, hitsPerSec: number): { single: number; crowd: number } {
  if (!movesOn) return { single: 0, crowd: 0 };
  const T = CLASS_TECH_TUNING;
  const M = MODEL.tech;
  switch (cls) {
    case 'warrior': return { single: (T.shieldBash.damageMult - 1) / 3 * M.shieldBashUptime, crowd: 0 };
    case 'rogue': return { single: (T.backstab.mult - 1) * M.backstabUptime, crowd: 0 };
    case 'archer': {
      const share = 1 / Math.max(1, hitsPerSec * Math.max(M.archerDodgeSec, DODGE_COOLDOWN_TICKS / TICK_RATE));
      return { single: (T.leapShot.damageMult - 1) * share, crowd: T.leapShot.pierce * T.leapShot.damageMult * share };
    }
    case 'mage': return { single: (T.arcaneLance.damageMult - PASSIVE_TUNING.mage.damageMult) / PASSIVE_TUNING.mage.every * M.lanceSoloShare, crowd: 0 };
    case 'healer': {
      const share = T.blessedShots.ticks / ABILITY_MAX_COOLDOWNS.healer;
      return { single: (T.blessedShots.damageMult - 1) * share, crowd: T.blessedShots.pierce * T.blessedShots.damageMult * share };
    }
    default: return { single: 0, crowd: 0 };
  }
}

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
  const tech = techBonus(cls, hitsPerSec);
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
  let dps = basic * (1 + tech.single) * (1 + cond) + ability * (1 + cond * 0.5) + shatter + detonate + dots + procHits + wisps + evoExtra;
  // On-kill blasts: chance × blast × neighbours per kill.
  const killsPerSec = dps / Math.max(1, fs.mobEhp);
  const blastChance = Math.min(1, pr.killExplodeChance + (pr.burningExplode ? burnUp : 0));
  dps += killsPerSec * blastChance * p.state.attack * 0.6 * MODEL.blastNeighbours;

  // Crowd: a pack of MODEL.crowdSize stands around the target. Splash attacks
  // catch part of it, and the splash grows with what it catches (SPLASH_CROWD).
  const splashCover = SPLASH_COVER[weapon.kind] ?? 0;
  let extraBasic = 0;
  if (splashCover > 0) {
    const caught = (MODEL.crowdSize - 1) * splashCover;
    extraBasic = caught * MODEL.splashMult * splashCrowdMult(Math.round(caught));
  } else if (weapon.special === 'cleave') extraBasic = Math.min(WEAPON_TUNING.cleave.maxTargets, MODEL.crowdSize) * 0.6 - 1 + 0.6;
  else if (weapon.special === 'pierce') extraBasic = 1;
  else if (weapon.special === 'chain') extraBasic = WEAPON_TUNING.chain.jumps * WEAPON_TUNING.chain.damageMult;
  const crowdDps = basic * (1 + extraBasic + tech.crowd) * (1 + cond) + ability * MODEL.abilityTargets[cls] * (1 + cond * 0.5)
    + shatter + detonate + dots * (1 + extraBasic) + procHits + wisps + evoExtra
    + Math.min(1, killsPerSec * MODEL.crowdSize) * blastChance * p.state.attack * 0.6 * MODEL.blastNeighbours;

  // Support: what this class restores to the rest of the party per second.
  let support = 0;
  if (cls === 'healer') {
    const abilityMult = 1 + t.abilityDamageBonus;
    const touch = p.getTouchHeal() * hitsPerSec * MODEL.hitRate;
    const wave = (20 + p.state.attack * 0.5) * abilityMult * (party - 1 + 1) / (ABILITY_MAX_COOLDOWNS.healer / TICK_RATE);
    const ult = (60 + p.state.attack * 1.2) * abilityMult * party / 45;
    const ward = (SECONDARY_TUNING.ward.base + p.state.attack * SECONDARY_TUNING.ward.attackMult) * abilityMult
      / (SECONDARY_MAX_COOLDOWNS.healer / TICK_RATE);
    support = (touch + wave + ult + ward) * MODEL.healEfficiency;
  }
  // Şifa Feneri heals the most hurt ally on every hit; Şafak Feneri also shields them.
  if (weapon.special === 'heal_bolt') {
    const perHit = WEAPON_TUNING.heal_bolt.base + p.state.attack * WEAPON_TUNING.heal_bolt.attackMult
      + (evo?.id === 'safak_feneri' ? p.state.maxHp * 0.03 : 0);
    support += perHit * hitsPerSec * MODEL.hitRate * MODEL.healEfficiency;
  }

  // Auras for the party (Ortak Ocak, the coop set, Işık Korosu): regen as support,
  // the attack/crit buff as a share of the allies' damage (buildPower folds it in).
  support += pr.allyRegen * allies * MODEL.allyUptime * MODEL.healEfficiency;
  const allyBuff = (pr.allyAttackPct + pr.allyCrit * 0.6) * allies * MODEL.allyUptime;

  // Survivability.
  const dr = (DEF_K / (DEF_K + p.state.defense)) * p.blessingMods.damageTakenMult * (1 - Math.min(0.5, t.dodgeChance));
  const barrierPerSec = pr.barrierEvery > 0 ? p.state.maxHp * pr.barrierPct / (pr.barrierEvery / TICK_RATE) : 0;
  const lifesteal = (t.lifesteal + p.blessingMods.lifesteal) * dps * 0.5;
  const regen = t.hpRegen * TICK_RATE;
  const critHeal = pr.critHealPct > 0 ? Math.min(2, crit.chance * hitsPerSec) * p.state.maxHp * pr.critHealPct : 0;
  const evoHeal = evo?.id === 'kan_hasadi' ? Math.min(hitsPerSec * 2, 4) * p.state.maxHp * 0.01 : 0;
  const sustain = lifesteal + regen + critHeal + evoHeal + barrierPerSec;
  const ehp = p.state.maxHp / dr;
  return { level: p.state.level, relics: fx.relicsOf(p).length, dps, ehp, maxHp: p.state.maxHp, sustain, build, player: p, crowdDps, support, allyBuff };
}

/**
 * A build's power: √(DPS × survivability). DPS is half single target, half a
 * crowd (area attacks catch more of a pack); survivability counts the class's
 * own sustain and the HP it gives the rest of the party (10 s of either).
 */
function buildPower(s: Snapshot, allyDps = 0): number {
  return Math.sqrt(((s.dps + s.crowdDps) / 2 + s.allyBuff * allyDps) * (s.ehp + (s.sustain + s.support) * 10));
}

type Row = {
  floor: number; level: number; relics: number;
  dpsBare: number; dps: number; dpsFocused: number;
  /** Focused build's power over the planless (plain) build's, averaged per class (buildPower). */
  focusPower: number;
  /** The same, per class (CLASS_ORDER). */
  focusByClass: number[];
  ttkMob: number; roomSec: number; roomLoss: number;
  /** Room loss before the per-room top-up (MODEL.roomHeal): what the curve checks smooth. */
  roomGross: number; roomLossBare: number; bossSec: number;
  /** Room loss of a player who dodges (MODEL.hitTakenDodging). */
  roomLossDodge: number;
  /** Share of a careless player's EHP a floor boss takes over its fight (basic hits + Durana ceza). */
  bossCareless: number;
  /** Bekçi fight on this floor (0 if the floor has none). */
  miniSec: number;
};

/**
 * Boss fight length from the raw "everyone hits it all the time" time: the
 * party is on the boss MODEL.bossUptimeByParty of the fight, except while it reels
 * (BOSS_POISE: exhaustion after big moves, poise breaks), when it is on it
 * MODEL.reelUptime and the boss takes more. Solved by a few fixed-point steps
 * because the number of poise breaks depends on how long the fight is.
 */
function bossPace(party: number, floor: number): number {
  if (party <= 1) return 1;
  const at = (n: number): number => { const row = MODEL.bossPartyPace[n]; return row[Math.min(row.length, floor) - 1]; };
  return party === 3 ? (at(2) + at(4)) / 2 : at(party);
}

function bossFightSec(rawSec: number, mini: boolean, party: number, floor: number): number {
  if (rawSec <= 0) return 0;
  const uptime = MODEL.bossUptimeByParty[party] * (mini ? MODEL.miniUptimeMult : 1) * bossPace(party, floor);
  const P = BOSS_POISE;
  const exhaustShare = 0.85 * P.exhaustTicks / (P.exhaustGapTicks + P.exhaustTicks);
  // Poise breaks over one boss health bar: weighted damage (finishers, crits) fills the bar.
  const weight = 1.3;
  const frac: number = mini ? P.miniPoiseFrac : P.poiseFrac;
  let breaks = 0;
  let used = 0;
  let bar = frac;
  while (used + bar / weight <= 1 && breaks < 20) {
    used += bar / weight;
    breaks++;
    bar = Math.min(bar * P.poiseGrowth, frac * P.poiseGrowthMax);
  }
  // A break buys immunity first: at most one per (break + immune) span.
  const breakSpan = (P.breakTicks + P.breakImmuneTicks + P.breakTicks) / TICK_RATE;
  let sec = rawSec / uptime;
  for (let i = 0; i < 6; i++) {
    const n = Math.min(breaks, Math.floor(sec / breakSpan));
    const breakShare = Math.min(0.4, n * (P.breakTicks / TICK_RATE) / Math.max(1, sec));
    const reel = Math.min(0.6, exhaustShare + breakShare);
    const bonus = (exhaustShare * P.exhaustDamageTaken + breakShare * P.breakDamageTaken) / Math.max(1e-6, reel);
    const factor = (1 - reel) * uptime + reel * MODEL.reelUptime * bonus;
    sec = rawSec / factor;
  }
  return sec;
}

function curve(party: number, diff: DifficultyId, floors: FloorStats[], seeds = 3): Row[] {
  const D = DIFFICULTIES[diff];
  const rows: Row[] = [];
  const per: Record<BuildKind, Snapshot[][]> = { bare: [], typical: [], plain: [], focused: [] };
  for (const cls of CLASS_ORDER) {
    for (const kind of ['bare', 'typical', 'plain', 'focused'] as BuildKind[]) {
      const runs = kind === 'bare' ? 1 : seeds;
      // Runs spread their XP over ±XP_SPREAD: a real run's XP varies, and one shared XP total
      // sat on one side of a level threshold — the whole curve jumped a level with the sample.
      for (let s = 0; s < runs; s++) {
        const xpMult = runs > 1 ? 1 + XP_SPREAD * (2 * s / (runs - 1) - 1) : 1;
        const phase = runs > 1 ? ((s * 0.618034) % 1) * 0.999 : 0;
        per[kind].push(walkClass(cls, party, diff, floors, kind, 500 + s * 17 + CLASS_ORDER.indexOf(cls), xpMult, phase));
      }
    }
  }
  for (let f = 1; f <= 10; f++) {
    const fs = floors[f - 1];
    const avg = (kind: BuildKind, pick: (s: Snapshot) => number): number => {
      const xs = per[kind].map((run) => pick(run[f - 1]));
      return xs.reduce((a, b) => a + b, 0) / xs.length;
    };
    const dps = avg('typical', (s) => s.dps);
    const allyDps = avg('typical', (s) => (s.dps + s.crowdDps) / 2);
    const mobEhp = fs.mobEhp * D.monsterHp;
    const roomEhp = fs.roomEhp * D.monsterHp;
    const roomSec = roomEhp / (dps * party);
    // HP lost in a room: monsters on you × their damage × the share that lands, against your EHP and sustain.
    const loss = (kind: BuildKind, gross = false, hitTaken: number = MODEL.hitTaken): number => avg(kind, (s) => {
      const engaged = Math.min(MODEL.engagedPerPlayer, fs.roomMobs / party);
      const weight = D.chipHitMult + (D.heavyHitMult - D.chipHitMult) * fs.heavyShare;
      const incoming = engaged * fs.mobDps * D.monsterDamage * difficultyFloorDamage(D, f) * weight * hitTaken;
      const sec = roomEhp / (s.dps * party);
      const lost = incoming * sec * (s.maxHp / s.ehp) - s.sustain * sec;
      return gross ? lost / s.maxHp : Math.max(0, lost / s.maxHp - MODEL.roomHeal);
    });
    const bossSec = fs.bossEhp > 0 ? bossFightSec(fs.bossEhp * D.monsterHp / (dps * party), false, party, f) : 0;
    // A careless party: never dodges the boss's swings (split over the party) and
    // stands still, so Durana ceza drops a circle on each player every stillTicks
    // once the first phase is gone (BOSS_TUNING.still*).
    let bossCareless = 0;
    if (bossSec > 0 && fs.bossType) {
      const ehp = avg('typical', (s) => s.ehp);
      const heavy = D.monsterDamage * difficultyFloorDamage(D, f) * D.heavyHitMult;
      const swings = fs.bossDps * heavy * MODEL.hitTakenCareless / party * bossSec;
      const laterShare = 1 - (BOSS_PHASES[fs.bossType]?.[0] ?? 1);
      const late = f >= BOSS_TUNING.stillLateFloor;
      const patience = late ? BOSS_TUNING.stillTicksLate : BOSS_TUNING.stillTicks;
      const circles = bossSec * laterShare / (Math.max(patience, BOSS_TUNING.stillCooldown) / TICK_RATE);
      bossCareless = (swings + circles * fs.bossAtk * (late ? BOSS_TUNING.stillDamageMultLate : BOSS_TUNING.stillDamageMult) * heavy) / ehp;
    }
    rows.push({
      floor: f, level: avg('typical', (s) => s.level), relics: avg('typical', (s) => s.relics),
      dpsBare: avg('bare', (s) => s.dps), dps, dpsFocused: avg('focused', (s) => s.dps),
      focusByClass: CLASS_ORDER.map((_, ci) => {
        let sum = 0;
        for (let k = 0; k < seeds; k++) sum += buildPower(per.focused[ci * seeds + k][f - 1], allyDps) / buildPower(per.plain[ci * seeds + k][f - 1], allyDps);
        return sum / seeds;
      }),
      focusPower: per.focused.reduce((a, run, i) => a + buildPower(run[f - 1], allyDps) / buildPower(per.plain[i][f - 1], allyDps), 0) / per.focused.length,
      ttkMob: mobEhp / dps, roomSec, roomLoss: loss('typical'), roomGross: loss('typical', true), roomLossBare: loss('bare'),
      roomLossDodge: loss('typical', false, MODEL.hitTakenDodging), bossCareless,
      bossSec,
      miniSec: fs.miniEhp > 0 ? bossFightSec(fs.miniEhp * D.monsterHp / (dps * party), true, party, f) : 0,
    });
  }
  return rows;
}

function printCurve(title: string, rows: Row[]): void {
  console.log(`\n  ${title}`);
  console.log('  kat  sv  kal   DPS çıp/ola/odk     tek düşman  oda sn  oda can%  (çıplak)  boss sn  bekçi sn');
  for (const r of rows) {
    console.log(
      `  ${String(r.floor).padStart(3)} ${r.level.toFixed(1).padStart(4)} ${r.relics.toFixed(1).padStart(4)}  `
      + `${r.dpsBare.toFixed(0).padStart(5)}/${r.dps.toFixed(0).padStart(4)}/${r.dpsFocused.toFixed(0).padStart(4)}  `
      + `${r.ttkMob.toFixed(2).padStart(9)} s ${r.roomSec.toFixed(1).padStart(7)} ${(r.roomLoss * 100).toFixed(0).padStart(8)}% ${(r.roomLossBare * 100).toFixed(0).padStart(8)}%  `
      + `${r.bossSec > 0 ? r.bossSec.toFixed(0).padStart(6) : '     -'}  `
      + `${r.miniSec > 0 ? r.miniSec.toFixed(0).padStart(7) : '      -'}`,
    );
  }
}

section('Güç eğrisi (gerçek kat üreticisi + gerçek oyuncu değerleri)');
const floorsByParty: Record<number, FloorStats[]> = {};
// Six maps per party: rooms hold fewer, sturdier bodies now, so three maps left the
// per-floor monster mean at the mercy of one odd pack.
for (const party of [1, 2, 3, 4]) floorsByParty[party] = measureFloors(party, Number(process.env.PF_SEEDS ?? 64));
if (process.env.POWER_FLOORS) for (const party of [1, 4]) for (const [i, s] of floorsByParty[party].entries()) console.log(`  p${party} k${i + 1} mobEhp ${s.mobEhp.toFixed(0)} mobDps ${s.mobDps.toFixed(1)} roomEhp ${s.roomEhp.toFixed(0)} mobs ${s.roomMobs.toFixed(1)} xp ${s.xp.toFixed(0)} relic ${s.relicOffers.toFixed(2)}`);

const curves: Record<string, Row[]> = {};
for (const party of [1, 2, 3, 4]) {
  for (const diff of DIFFICULTY_ORDER) {
    curves[`${party}:${diff}`] = curve(party, diff, floorsByParty[party], WALKS);
  }
}
for (const party of [1, 2, 4]) printCurve(`${party} oyuncu · Normal`, curves[`${party}:normal`]);
printCurve('1 oyuncu · Kâbus', curves['1:nightmare']);
if (verbose) for (const key of Object.keys(curves)) printCurve(key, curves[key]);
// Compact view of the whole grid: room HP loss per floor (typical build) and time to kill one monster.
console.log('\n  oda can kaybı % / kat (olağan build), 1-4 oyuncu × 4 zorluk');
for (const key of Object.keys(curves)) {
  console.log(`  ${key.padEnd(12)} ${curves[key].map((r) => (r.roomLoss * 100).toFixed(0).padStart(3)).join(' ')}   ttk ${curves[key].map((r) => r.ttkMob.toFixed(1)).join(' ')}`);
}
if (verbose) console.log('  kalıntı sunumu/kat (1p): ' + floorsByParty[1].map((f) => f.relicOffers.toFixed(2)).join(' '));

{
  const n1 = curves['1:normal'];
  check('1. kat çabuk: tek düşman ≤ 1.3 sn', n1[0].ttkMob <= 1.3, `${n1[0].ttkMob.toFixed(2)} sn`);
  check('1-3. kat çabuk: tek düşman ≤ 1.0 sn, oda ≤ 8 sn', n1.slice(0, 3).every((r) => r.ttkMob <= 1.0 && r.roomSec <= 8), n1.slice(0, 3).map((r) => `${r.ttkMob.toFixed(2)}s/${r.roomSec.toFixed(1)}s`).join(' '));
  check('1. kat rahat: odada can kaybı ≤ %25', n1[0].roomLoss <= 0.25, `${(n1[0].roomLoss * 100).toFixed(0)}%`);
  // Floors 2-3 are the base game's hardest stretch in this model (monsters step up
  // before the first big talents); the build layer must not make them harder.
  check('erken katları kalıntı katmanı zorlaştırmaz (1-4. kat olağan ≤ çıplak + 3 puan)', n1.slice(0, 4).every((r) => r.roomLoss <= r.roomLossBare + 0.03));
  // Boss fights (bossFightSec: uptime, punish windows). Mid bosses are a real
  // fight, the final one the longest of the run. The binding bands live in
  // check:bossfight (the real GameRoom fight: 4 players, Normal — mid boss and
  // Bekçi 60-110 s, final 120-180 s); this model is calibrated to it and checked
  // with a little slack. The old model bands (Bekçi 20-70 s, mid 60-100 s for
  // every party size) were wrong: the real fights showed the floor-2 Bekçi ran
  // ~2× the model and a lone player's fight runs shorter than a party's.
  const bossBand = (floors: number[], lo4: number, hi4: number, lo: number, hi: number, pick: (r: Row) => number): [boolean, string] => {
    let ok = true;
    const parts: string[] = [];
    for (const f of floors) {
      const xs = [1, 2, 3, 4].map((n) => pick(curves[`${n}:normal`][f - 1]));
      xs.forEach((x, i) => {
        const [a, b] = i === 3 ? [lo4, hi4] : [lo, hi];
        if (x > 0 && (x < a || x > b)) ok = false;
      });
      parts.push(`k${f} ${xs.map((x) => x.toFixed(0)).join('/')}`);
    }
    return [ok, parts.join(' · ')];
  };
  const [midOk, midText] = bossBand([3, 5, 7, 8], 54, 110, 40, 130, (r) => r.bossSec);
  check('ara boss dövüşleri: 4 kişi 54-110 sn, 1-3 kişi 40-130 sn (3/5/7/8. kat, Normal)', midOk, midText);
  const [lateOk, lateText] = bossBand([10], 120, 180, 110, 200, (r) => r.bossSec);
  check('10. kat boss dövüşü: 4 kişi 120-180 sn, 1-3 kişi 110-200 sn (Normal)', lateOk, lateText);
  const miniFloors = Object.keys(MINI_BOSS_BY_FLOOR).map(Number);
  const [miniOk, miniText] = bossBand(miniFloors, 40, 110, 40, 130, (r) => r.miniSec);
  check('Bekçi dövüşleri: 4 kişi 40-110 sn, 1-3 kişi 40-130 sn (Normal)', miniOk, miniText);
  const escalate = [1, 2, 3, 4].every((n) => {
    const c = curves[`${n}:normal`];
    return c[9].bossSec > Math.max(c[2].bossSec, c[4].bossSec, c[6].bossSec, c[7].bossSec) * 1.3;
  });
  check('final belirgin en uzun dövüş (ara boss\'ların en uzununun ≥ 1.3 katı)', escalate);
  const notTrivial = [1, 2, 3, 4].every((n) => curves[`${n}:normal`][9].roomLoss >= 0.08);
  const notImpossible = [1, 2, 3, 4].every((n) => curves[`${n}:normal`][9].roomLoss <= 1.0);
  check('10. kat bedava değil (olağan build odada ≥ %8 can kaybeder)', notTrivial, [1, 2, 3, 4].map((n) => `${(curves[`${n}:normal`][9].roomLoss * 100).toFixed(1)}%`).join(' '));
  check('10. kat imkânsız değil (olağan build odada ≤ %100)', notImpossible);
  // Skill requirement: rooms cost real HP, a little early and a lot late, and
  // dodging (reading the telegraphs) clearly cuts it.
  const pctRow = (rows: Row[], pick: (r: Row) => number, a: number, b: number): string => rows.slice(a, b).map((r) => `${(pick(r) * 100).toFixed(0)}%`).join(' ');
  // Alt sınır %6'ydı; tek kişinin 1-2. katı SOLO_MOB_ATTACK_BY_FLOOR ile bilerek yumuşadı (yeni oyuncu
  // "biraz zor" buldu, 6 Ara 2026): ilk katlar artık %4'e kadar inebilir, üst sınır aynı.
  check(`beceri: tek kişi Normal oda kaybı 1-3. katta %${SOLO_EARLY_LOSS_MIN * 100}-12, 8-10. katta %15-25`,
    n1.slice(0, 3).every((r) => r.roomLoss >= SOLO_EARLY_LOSS_MIN && r.roomLoss <= 0.12) && n1.slice(7, 10).every((r) => r.roomLoss >= 0.15 && r.roomLoss <= 0.25),
    `${pctRow(n1, (r) => r.roomLoss, 0, 3)} … ${pctRow(n1, (r) => r.roomLoss, 7, 10)}`);
  const dodgeGap = [1, 2, 3, 4].every((n) => curves[`${n}:normal`].slice(2).every((r) => r.roomLossDodge <= r.roomLoss * 0.6));
  check('beceri: kaçan oyuncu odada belirgin az can kaybeder (3-10. kat, ≤ 0.6×, 1-4 oyuncu Normal)', dodgeGap,
    `tek: ${pctRow(n1, (r) => r.roomLossDodge, 0, 10)}`);
  const spike2 = [1, 2, 3, 4].filter((n) => { const c = curves[`${n}:normal`]; return c[1].roomLoss > Math.max(c[0].roomLoss, c[2].roomLoss) + 0.04; });
  check('2. katta sıçrama yok (Normal, 1-4 oyuncu: 2. kat ≤ komşularının en yükseği + 4 puan)', spike2.length === 0, spike2.map((n) => `${n}p`).join(' '));
  // Boss pressure: a party that never dodges and stands still loses real HP.
  const careless = [3, 5, 7, 8, 10].map((f) => curves['4:normal'][f - 1].bossCareless);
  check('boss baskısı: kaçmayan, yerinde duran 4 kişilik takım boss dövüşünde canının ≥ yarısını kaybeder (Normal)',
    careless.every((x) => x >= 0.5), careless.map((x, i) => `k${[3, 5, 7, 8, 10][i]} ${(x * 100).toFixed(0)}%`).join(' '));
  const buildGap = n1[9].dps / n1[9].dpsBare;
  check('build fark yaratır: 10. katta olağan ≥ 1.2× çıplak DPS', buildGap >= 1.2, `${buildGap.toFixed(2)}×`);
  // Averaged over party sizes: in solo the bot-like "typical" pick already
  // chases its evolution, so a single party size swings with the floor mix.
  const focusGap = [1, 2, 3, 4].map((n) => curves[`${n}:normal`][9]).reduce((a, r) => a + r.focusPower, 0) / 4;
  if (verbose) {
    for (const cls of CLASS_ORDER) {
      let tOn = 0; let fOn = 0;
      for (let k = 0; k < 8; k++) {
        if (walkClass(cls, 3, 'normal', floorsByParty[3], 'plain', 300 + k * 7)[9].build.resonance) tOn++;
        if (walkClass(cls, 3, 'normal', floorsByParty[3], 'focused', 300 + k * 7)[9].build.resonance) fOn++;
      }
      console.log(`    uyum ${cls}: plansız ${tOn}/8 · odaklı ${fOn}/8`);
    }
    for (const cls of CLASS_ORDER) {
      const t = walkClass(cls, 2, 'normal', floorsByParty[2], 'plain', 500 + CLASS_ORDER.indexOf(cls))[9];
      const f = walkClass(cls, 2, 'normal', floorsByParty[2], 'focused', 500 + CLASS_ORDER.indexOf(cls))[9];
      const sets = (b: ComputedBuild): string => Object.entries(b.tagCounts).filter(([, n]) => n >= 2).map(([k, n]) => `${k}${n}`).join(',');
      if (process.env.POWER_RELICS) console.log(`      olağan ${t.player.state.relics} res=${t.build.resonance} ehp ${t.ehp.toFixed(0)}\n      odaklı ${f.player.state.relics} res=${f.build.resonance} ehp ${f.ehp.toFixed(0)} dps ${t.dps.toFixed(0)}→${f.dps.toFixed(0)} crowd ${t.crowdDps.toFixed(0)}→${f.crowdDps.toFixed(0)}`);
      console.log(`    odak ${cls}: güç ${(buildPower(f) / buildPower(t)).toFixed(2)}× DPS ${(f.dps / t.dps).toFixed(2)}× · olağan ${t.relics} [${sets(t.build)}] ${t.player.state.evolved ?? '-'} · odaklı ${f.relics} [${sets(f.build)}] ${f.player.state.evolved ?? '-'} ${f.player.getWeapon().id}`);
    }
  }
  const focusCls = CLASS_ORDER.map((_, ci) => [1, 2, 3, 4].reduce((a, n) => a + curves[`${n}:normal`][9].focusByClass[ci], 0) / 4);
  console.log('  odaklı / plansız güç, 10. kat (1-4 oyuncu ortalaması): ' + CLASS_ORDER.map((c, i) => `${c} ${focusCls[i].toFixed(2)}`).join(' · '));
  check('odaklı build plansızdan belirgin güçlü: 10. katta güç ≥ 1.25× ortalama, her sınıf ≥ 1.15× (1-4 oyuncu ortalaması)',
    focusGap >= 1.25 && focusCls.every((x) => x >= 1.15) && n1[9].focusPower >= 1.05, `${focusGap.toFixed(2)}× (tek: ${n1[9].focusPower.toFixed(2)}×)`);
  // RESONANCE_WALKS jittered walks per class, ≥ 2/3 of them. The old "3 of 4 fixed walks" flipped on
  // one offer: on 16 jittered walks × 6 seed bases mage opens it in 69-81% of runs, archer 75-88%,
  // so a 3/4 cut on four walks was a coin toss for them, not a property of the build.
  const resonanceOn = CLASS_ORDER.map((c) => {
    let on = 0;
    for (let k = 0; k < RESONANCE_WALKS; k++) {
      const xpMult = 1 + XP_SPREAD * (2 * k / (RESONANCE_WALKS - 1) - 1);
      if (walkClass(c, 2, 'normal', floorsByParty[2], 'focused', 900 + k * 13 + CLASS_ORDER.indexOf(c), xpMult, ((k * 0.618034) % 1) * 0.999)[9].build.resonance) on++;
    }
    return on;
  });
  check('Sınıf Uyumu her sınıfın odaklı build\'inde 10. kata kadar açılır (çoğu koşu: ≥ 2/3)', resonanceOn.every((on) => on >= RESONANCE_WALKS * 2 / 3),
    CLASS_ORDER.map((c, i) => `${c} ${resonanceOn[i]}/${RESONANCE_WALKS}`).join(' · '));
  check('geç katta build ister: çıplak build 10. katta belirgin zorlanır', n1[9].roomLossBare >= n1[9].roomLoss * 1.25, `${(n1[9].roomLossBare * 100).toFixed(0)}% / ${(n1[9].roomLoss * 100).toFixed(0)}%`);
  check('erken katlarda build şart değil (1. kat çıplak ≈ olağan)', n1[0].dps / n1[0].dpsBare < 1.25);
  const monotonic = n1.every((r, i) => i === 0 || (r.dps > n1[i - 1].dps * 0.98 && floorsByParty[1][i].mobEhp > floorsByParty[1][i - 1].mobEhp));
  check('her katta oyuncu ve canavar güçlenir', monotonic);
  // Two percentage points of slack: the walks are seeded runs, not an average over many.
  const diffOrder = DIFFICULTY_ORDER.every((d, i) => i === 0 || curves[`1:${d}`][9].roomLoss >= curves[`1:${DIFFICULTY_ORDER[i - 1]}`][9].roomLoss - 0.02)
    && curves['1:nightmare'][9].roomLoss > curves['1:easy'][9].roomLoss + 0.1;
  check('zorluk sırası tutar (10. kat can kaybı)', diffOrder, DIFFICULTY_ORDER.map((d) => `${d} ${(curves[`1:${d}`][9].roomLoss * 100).toFixed(0)}%`).join(' '));
  // Kolay rises gently too (difficultyFloorDamage ramp): low early, a few points
  // more late, no floor-to-floor drop worth naming.
  const easyRise = [1, 2, 3, 4].every((n) => {
    const c = curves[`${n}:easy`].map((r) => r.roomLoss);
    const early = (c[0] + c[1] + c[2]) / 3;
    const late = (c[7] + c[8] + c[9]) / 3;
    return late >= early + 0.05 && late <= 0.2 && c.every((x, i) => i === 0 || x >= c[i - 1] - 0.04);
  });
  check('Kolay eğrisi hafifçe yükselir (1-4 oyuncu: 8-10. kat 1-3. kattan ≥ 5 puan yüksek, ≤ %20, kat arası düşüş ≤ 4 puan)', easyRise,
    [1, 2, 3, 4].map((n) => `${n}p ${curves[`${n}:easy`].map((r) => (r.roomLoss * 100).toFixed(0)).join('/')}`).join(' · '));
  const nm = curves['1:nightmare'][9];
  check('Kâbus 10. kat çok sert ama mümkün (odada ≤ %160)', nm.roomLoss <= 1.6, `${(nm.roomLoss * 100).toFixed(0)}%`);
  const party4 = curves['4:normal'][9].bossSec / curves['1:normal'][9].bossSec;
  check('4 kişide boss süresi tek kişiye yakın (0.6-1.6×)', party4 >= 0.6 && party4 <= 1.6, `${party4.toFixed(2)}×`);
  check('10. kata kadar ortalama 6+ kalıntı', n1[9].relics >= 6, `${n1[9].relics.toFixed(1)}`);

  // Smooth difficulty: the room HP loss of the typical build climbs floor by floor for
  // every party size and difficulty — small seeded noise allowed, no step down, no cliff.
  const bad = (pred: (key: string, prev: number, cur: number, i: number) => boolean): string[] => {
    const out: string[] = [];
    for (const key of Object.keys(curves)) {
      const c = curves[key];
      for (let i = 1; i < c.length; i++) if (pred(key, c[i - 1].roomLoss * 100, c[i].roomLoss * 100, i)) out.push(`${key} k${i}→${i + 1} ${(c[i - 1].roomLoss * 100).toFixed(0)}→${(c[i].roomLoss * 100).toFixed(0)}`);
    }
    return out;
  };
  const dips = bad((_, prev, cur) => cur < prev - Math.max(4, prev * 0.15));
  check('oda zorluğu kat kat yükselir (düşüş ≤ 4 puan ya da %15; 1-4 oyuncu × 4 zorluk)', dips.length === 0, dips.join(' · '));
  const cliffs = bad((_, prev, cur) => cur > Math.max(prev * 1.6, prev + 7));
  check('kat geçişinde uçurum yok (bir sonraki kat ≤ 1.6× ya da +7 puan)', cliffs.length === 0, cliffs.join(' · '));
  const rises = DIFFICULTY_ORDER.filter((d) => d !== 'easy').every((d) => [1, 2, 3, 4].every((n) => {
    const c = curves[`${n}:${d}`];
    return c[9].roomLoss >= c[0].roomLoss + 0.05 && c[9].roomLoss >= c[2].roomLoss;
  }));
  check('10. kat 1. ve 3. kattan belirgin zor (Normal ve üstü, 1-4 oyuncu)', rises);
  const unfair: string[] = [];
  for (const d of DIFFICULTY_ORDER) {
    for (let i = 0; i < 10; i++) {
      const solo = curves[`1:${d}`][i].roomLoss * 100;
      const four = curves[`4:${d}`][i].roomLoss * 100;
      if (Math.abs(four - solo) > Math.max(solo * 0.35, 5)) unfair.push(`${d} k${i + 1} ${solo.toFixed(0)}/${four.toFixed(0)}`);
    }
  }
  check('4 kişide oda zorluğu tek kişiye yakın (±%35 ya da ±5 puan, her kat ve zorluk)', unfair.length === 0, unfair.join(' · '));
  const ttkCliff: string[] = [];
  for (const key of Object.keys(curves)) {
    const c = curves[key];
    for (let i = 1; i < c.length; i++) if (c[i].ttkMob > c[i - 1].ttkMob * 1.6) ttkCliff.push(`${key} k${i + 1}`);
  }
  check('tek düşmanı öldürme süresi kattan kata ≤ 1.6× uzar', ttkCliff.length === 0, ttkCliff.join(' · '));
}

// ===========================================================================
section('Boss darbeleri tek vuruşta öldürmez (Normal, beklenen seviye, en kırılgan sınıf)');
{
  // The biggest single telegraphed hit each boss can land, as a multiple of its
  // scaled attack, read off the AI (BossAI / BossMechanics / BossSignatures):
  // the heaviest move × its phase multiplier × Çaresizlik's attack bump. The
  // soft enrage is left out on purpose — it is the "you took too long" clock.
  const desp = BOSS_TUNING.desperationAttackMult;
  const BIG_HIT: Partial<Record<MonsterType, number>> = {
    boss_demon: Math.max(SUNBURST_DAMAGE_MULT, DEMON_CHARGE_DAMAGE_MULT) * DEMON_PHASE_ATTACK_MULT[3] * desp,
    boss_forge_guardian: FORGE_SLAM_DAMAGE_MULT * FORGE_OVERHEAT_ATTACK_MULT * desp,
    boss_spider_queen: Math.max(BOSS_TUNING.queen.leapDamageMult, BOSS_CHARGE_DAMAGE_MULT) * desp,
    boss_stone_warden: 1.5 * desp,
    boss_flame_knight: Math.max(FLAME_SPIN_DAMAGE_MULT, BOSS_CHARGE_DAMAGE_MULT) * desp,
    boss_goblin_king: BOSS_TUNING.goblin.spinDamageMult * desp,
    boss_hag: BOSS_TUNING.hag.ringDamageMult * desp,
    boss_spriggan: BOSS_TUNING.spriggan.rootDamageMult * desp,
    boss_cinder_dragon: BOSS_TUNING.dragon.breathDamageMult * desp,
  };
  const CAP = 0.85;
  let worst = { ratio: 0, text: '' };
  const rows: string[] = [];
  for (const party of [1, 2, 3, 4]) {
    const floors = floorsByParty[party];
    const walks = CLASS_ORDER.map((cls) => walkClass(cls, party, 'normal', floors, 'typical', 1500 + CLASS_ORDER.indexOf(cls)));
    for (let f = 1; f <= 10; f++) {
      const fs = floors[f - 1];
      const frail = walks.reduce((best, run, i) => (run[f - 1].ehp < best.ehp ? { ehp: run[f - 1].ehp, cls: CLASS_ORDER[i] } : best), { ehp: Infinity, cls: '' as string });
      for (const [type, atk] of [[fs.bossType, fs.bossAtk], [fs.miniType, fs.miniAtk]] as Array<[MonsterType | null, number]>) {
        if (!type || atk <= 0) continue;
        // Big moves are telegraphed: they carry the heavy-hit weight (shared/difficulty.ts).
        const hit = atk * (BIG_HIT[type] ?? 2) * DIFFICULTIES.normal.monsterDamage * DIFFICULTIES.normal.heavyHitMult;
        const ratio = hit / frail.ehp;
        if (ratio > worst.ratio) worst = { ratio, text: `${party}p k${f} ${type}: ${hit.toFixed(0)} ham vs ${frail.cls} ${frail.ehp.toFixed(0)} EHP` };
        if (party === 2 || verbose) rows.push(`${verbose ? party + 'p ' : ''}k${f} ${type.replace('boss_', '')} ${(ratio * 100).toFixed(0)}%${verbose ? ` (atk ${atk.toFixed(0)}, ${frail.cls} ${frail.ehp.toFixed(0)})` : ''}`);
      }
    }
  }
  console.log('  2 oyuncu, en büyük darbe / en kırılgan sınıfın EHP\'si: ' + rows.join(' · '));
  check(`hiçbir boss darbesi tam candaki en kırılgan sınıfın EHP\'sinin %${CAP * 100}'ini geçmez`, worst.ratio <= CAP, `${(worst.ratio * 100).toFixed(0)}% — ${worst.text}`);
}

// ===========================================================================
section('Sınıf dengesi (hamleler dahil: zincir, Bitiriş, Ritim)');
{
  // Power = √(DPS × survivability) on floor 10 with the typical build. DPS is
  // half single target, half a crowd (area attacks catch more of a pack);
  // survivability counts the class's own sustain and, for the healer, the HP it
  // gives the rest of the party (10 s of either, like the rest of the model).
  // Aura buffs count against the party's mean damage (the allies they land on).
  const meanDps = (xs: Snapshot[]): number => xs.reduce((a, s) => a + (s.dps + s.crowdDps) / 2, 0) / xs.length;
  const powerTable = (): number[][] => {
    const out: number[][] = [];
    for (const party of [1, 2, 3, 4]) {
      for (const diff of DIFFICULTY_ORDER) {
        const xs = CLASS_ORDER.map((cls) => walkClass(cls, party, diff, floorsByParty[party], 'typical', 700 + CLASS_ORDER.indexOf(cls))[9]);
        const ref = meanDps(xs);
        out.push(xs.map((x) => buildPower(x, ref)));
      }
    }
    return out;
  };
  // The class table itself (2-4 players, Normal: the co-op the game is built for).
  {
    const shots = new Map<PlayerClass, Snapshot[]>();
    for (const cls of CLASS_ORDER) {
      // CLASS_SEEDS walks per party size, XP and relic offers jittered like curve(): with three
      // fixed walks one lucky offer moved a class by ±0.05 (alchemist 0.80-0.88 across seed bases).
      shots.set(cls, [2, 3, 4].flatMap((party) => Array.from({ length: CLASS_SEEDS }, (_, k) => walkClass(cls, party, 'normal', floorsByParty[party], 'typical', 700 + k * 31 + CLASS_ORDER.indexOf(cls),
        1 + XP_SPREAD * (2 * k / (CLASS_SEEDS - 1) - 1), ((k * 0.618034) % 1) * 0.999)[9])));
    }
    const avg = (cls: PlayerClass, pick: (s: Snapshot) => number): number => {
      const xs = shots.get(cls)!;
      return xs.reduce((a, x) => a + pick(x), 0) / xs.length;
    };
    const nShots = shots.get(CLASS_ORDER[0])!.length;
    const refs = Array.from({ length: nShots }, (_, k) => meanDps(CLASS_ORDER.map((c) => shots.get(c)![k])));
    const pw = CLASS_ORDER.map((c) => shots.get(c)!.reduce((a, x, k) => a + buildPower(x, refs[k]), 0) / nShots);
    const mean = pw.reduce((a, b) => a + b, 0) / pw.length;
    const ehpMean = CLASS_ORDER.reduce((a, c) => a + avg(c, (s) => s.ehp), 0) / CLASS_ORDER.length;
    console.log('  2-4 oyuncu · Normal, 10. kat: sınıf   güç   tek/kalabalık DPS   EHP   destek/sn');
    CLASS_ORDER.forEach((c, i) => console.log(`    ${c.padEnd(9)} ${(pw[i] / mean).toFixed(2)}   ${avg(c, (s) => s.dps).toFixed(0).padStart(5)}/${avg(c, (s) => s.crowdDps).toFixed(0).padEnd(5)}  ${avg(c, (s) => s.ehp).toFixed(0).padStart(5)}  ${avg(c, (s) => s.support).toFixed(1)}`));
    if (verbose) {
      for (const c of CLASS_ORDER) {
        const p = shots.get(c)![0].player;
        const cr = p.getCritStats();
        console.log(`      ${c}: sv ${p.state.level} atk ${p.state.attack} cd ${p.getAttackCooldownTicks()} crit ${cr.chance.toFixed(2)}×${cr.multiplier.toFixed(2)} hp ${p.state.maxHp} def ${p.state.defense} talents ${p.state.talents?.join?.(',') ?? ''} relics ${p.state.relics}`);
      }
    }
    const band = CLASS_ORDER.map((c, i) => `${c} ${(pw[i] / mean).toFixed(2)}`).join(' · ');
    check('sınıflar dengede: güç ortalamanın 0.85-1.15\'i (2-4 oyuncu, Normal, 10. kat)', pw.every((x) => x / mean >= 0.85 && x / mean <= 1.15), band);
    const crowdGain = (c: PlayerClass): number => avg(c, (s) => s.crowdDps / s.dps);
    const area: PlayerClass[] = ['mage', 'alchemist'];
    const single: PlayerClass[] = ['archer', 'rogue'];
    check('alan sınıfları kalabalıkta belirgin güçlenir (kalabalık/tek ≥ 1.5, okçu ve haydudun üstünde)',
      area.every((c) => crowdGain(c) >= 1.5 && single.every((o) => crowdGain(c) > crowdGain(o) + 0.2)),
      CLASS_ORDER.map((c) => `${c} ${crowdGain(c).toFixed(2)}×`).join(' · '));
    check('okçu güçlü ama kırılgan: EHP ortalamanın altında', avg('archer', (s) => s.ehp) < ehpMean * 0.95,
      `${avg('archer', (s) => s.ehp).toFixed(0)} / ort. ${ehpMean.toFixed(0)}`);
  }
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

check('en az üç lütuf var', BOON_IDS.length >= 3);
finish('power');
