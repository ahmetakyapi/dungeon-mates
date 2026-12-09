/**
 * Antrenman denetimi — sunucusuz: `npm run check:training`
 *
 * Gerçek GameRoom'u (Socket.IO yerine kayıt tutan nesneyle, ağsız) sürer ve
 * server/TrainingDirector.ts'in sözünü sınar ([training]):
 *
 *   - kuruluş: tek salon, başta dört kukla (durağan, zırhlı, gezen, karşılık veren), canavar yok
 *   - kukla ölmez, sakinleşince tam cana döner; saniyede hasar / son isabet / zincir sayaçları
 *   - zırhlı kukla daha az hasar alır, gezen kukla yürür, durağan kukla yerinde durur
 *   - panel: sınıf değişir (tılsımlar kalır), seviye, tılsım ekle/çıkar, silah (başka sınıfın
 *     silahı sınıfı da değiştirir), can/mana, bekleme, ölümsüzlük, kukla ekle/temizle, canavar çağır
 *   - düşen kahraman yerinde kalkar; sefer bitmez, sıralama ve mücadele sayacı yok
 *   - geçersiz yük reddedilir, başka modda panel çalışmaz
 *
 * Math.random tohumlu; bir hata aynen tekrarlanır.
 */
import type { Server, Socket } from 'socket.io';
import { check, section, finish } from './lib/check';
import { GameRoom } from '../server/GameRoom';
import type { Player } from '../server/entities/Player';
import { Monster as MonsterClass, type Monster } from '../server/entities/Monster';
import { FLOOR_CONFIG } from '../server/dungeon/DungeonGenerator';
import type { RelicEffects } from '../server/RelicEffects';
import {
  TICK_RATE, TRAINING_TUNING, WEAPONS, sanitizeTrainingAction,
  type GameState, type PlayerClass, type TrainingState,
} from '../shared/types';

type Sent = { event: string; data: unknown };
let broadcasts: Sent[] = [];
const io: Server = Object.assign(Object.create(null), {
  to: () => ({ emit: (event: string, data: unknown) => { broadcasts.push({ event, data }); } }),
});
const socket = (id: string): Socket => Object.assign(Object.create(null), { id, join: () => {}, emit: () => {} });

const playersOf = (room: GameRoom): Map<string, Player> => room['players'] as Map<string, Player>;
const monstersOf = (room: GameRoom): Map<string, Monster> => room['monsters'] as Map<string, Monster>;
const tick = (room: GameRoom, n = 1): void => { for (let i = 0; i < n; i++) room['gameTick'](); };
const lastState = (room: GameRoom): GameState => {
  room['broadcastState']();
  for (let i = broadcasts.length - 1; i >= 0; i--) if (broadcasts[i].event === 'game:state') return broadcasts[i].data as GameState;
  throw new Error('durum yayını yok');
};
const training = (room: GameRoom): TrainingState => lastState(room).training as TrainingState;
const dummies = (room: GameRoom): Monster[] => [...monstersOf(room).values()].filter((m) => m.state.dummy && m.state.alive);

function startTraining(cls: PlayerClass = 'warrior', mode: 'training' | 'normal' = 'training'): GameRoom {
  broadcasts = [];
  const room = new GameRoom(io, 'TRN', () => {});
  room.addPlayer(socket('h0'), 'Ahmet');
  room.isSolo = true;
  room.skipToClassSelect();
  if (mode === 'training') room.handleSetMode('h0', 'training');
  room.handleClassSelect('h0', cls);
  room.handleReady('h0');
  room['stopGameLoop']();
  return room;
}

/** Oyuncunun kuklaya gerçek vuruşu (GameRoom'un yetenek yolu: çarpanlar, sayı, sayaç). */
function hit(room: GameRoom, m: Monster, raw: number): void {
  const p = playersOf(room).get('h0') as Player;
  room['skillHitMonster'](m.state.id, m, raw, p, 'h0', {
    damageType: 'physical', severity: 'normal', kx: 0, ky: 0, knockback: 0, shake: 0, canCrit: false,
  });
}

// ---------------------------------------------------------------------------
section('Kuruluş');
{
  const room = startTraining();
  const st = training(room);
  check('tek salon', room['rooms'].length === 1, `${room['rooms'].length} oda`);
  check('başta dört kukla', st.dummies.length === TRAINING_TUNING.startDummies.length && dummies(room).length === 4, `${st.dummies.length}`);
  check('kukladan başka canavar yok', monstersOf(room).size === 4, `${monstersOf(room).size}`);
  check('kukla davranışları: durağan, zırhlı, gezen, karşılık veren',
    st.dummies.map((d) => `${d.behavior}${d.armored ? '+z' : ''}`).join(',') === 'still,still+z,move,fight',
    st.dummies.map((d) => `${d.behavior}${d.armored ? '+z' : ''}`).join(','));
  check('kuklalar istemciye "kukla" işaretiyle gider', Object.values(lastState(room).monsters).filter((m) => m.dummy).length === 4);
}

// ---------------------------------------------------------------------------
section('Kuklalar');
{
  const room = startTraining();
  const [still, armored, mover] = dummies(room);
  for (let i = 0; i < 40; i++) { hit(room, still, 50000); tick(room); }
  check('kukla ölmez', still.state.alive && still.state.hp >= 1, `can ${still.state.hp}`);
  const s0 = training(room).dummies.find((d) => d.id === still.state.id);
  check('saniyede hasar sayılır', !!s0 && s0.dps > 0, `${s0?.dps}`);
  check('son isabet ve zincir sayılır', !!s0 && s0.last > 0 && s0.combo >= 40, `son ${s0?.last} · zincir ${s0?.combo}`);
  check('en büyük isabet ve toplam', !!s0 && s0.best >= s0.last && s0.total >= s0.last * 10, `en büyük ${s0?.best} · toplam ${s0?.total}`);
  tick(room, TRAINING_TUNING.resetAfterTicks + 2);
  check('sakinleşince tam can', still.state.hp === still.state.maxHp, `${still.state.hp}/${still.state.maxHp}`);
  const s1 = training(room).dummies.find((d) => d.id === still.state.id);
  check('sakinleşince saniyede hasar sıfırlanır', s1?.dps === 0, `${s1?.dps}`);
  // Zırh.
  const before = [still.state.hp, armored.state.hp];
  hit(room, still, 300);
  hit(room, armored, 300);
  const lostPlain = before[0] - still.state.hp;
  const lostArmored = before[1] - armored.state.hp;
  check('zırhlı kukla daha az hasar alır', lostArmored < lostPlain, `${lostPlain} → ${lostArmored}`);
  // Hareket.
  const sx = still.state.position.x; const sy = still.state.position.y;
  const mx = mover.state.position.x; const my = mover.state.position.y;
  tick(room, 40);
  check('durağan kukla yerinde durur', still.state.position.x === sx && still.state.position.y === sy);
  const moved = Math.hypot(mover.state.position.x - mx, mover.state.position.y - my);
  check('gezen kukla yürür', moved > 0.5, `${moved.toFixed(2)} karo`);
  // Karşılık veren kukla: kahramana yakınken vurur (yumuşak).
  const p = playersOf(room).get('h0') as Player;
  const fighter = dummies(room)[3];
  p.state.position = { x: fighter.state.position.x - 3, y: fighter.state.position.y };
  const hp0 = p.state.hp;
  tick(room, TICK_RATE * 8);
  check('karşılık veren kukla vurur', p.state.hp < hp0 || p.totalDeaths > 0, `${hp0} → ${p.state.hp}`);
}

// ---------------------------------------------------------------------------
section('Panel');
{
  const room = startTraining('warrior');
  const p = playersOf(room).get('h0') as Player;
  const relics = room['relics'] as RelicEffects;
  check('tılsım eklenir', room.handleTrainingAction('h0', { t: 'relic', id: 'kor_tasi', add: true }) && relics.relicsOf(p).some((r) => r.id === 'kor_tasi'));
  check('sınıf anında değişir', room.handleTrainingAction('h0', { t: 'class', cls: 'mage' }) && p.state.class === 'mage', p.state.class);
  check('sınıf değişince tılsımlar kalır', relics.relicsOf(p).some((r) => r.id === 'kor_tasi'));
  check('yeni sınıfın silahı', WEAPONS.find((w) => w.id === p.state.weapon)?.class === 'mage' || !p.state.weapon, p.state.weapon ?? '—');
  check('seviye', room.handleTrainingAction('h0', { t: 'level', level: 9 }) && p.state.level === 9, `${p.state.level}`);
  check('seviye geri de iner', room.handleTrainingAction('h0', { t: 'level', level: 3 }) && p.state.level === 3, `${p.state.level}`);
  check('tılsım çıkar', room.handleTrainingAction('h0', { t: 'relic', id: 'kor_tasi', add: false }) && !relics.relicsOf(p).some((r) => r.id === 'kor_tasi'));
  const archerWeapon = WEAPONS.find((w) => w.class === 'archer' && w.id !== p.state.weapon);
  check('başka sınıfın silahı sınıfı da değiştirir', !!archerWeapon && room.handleTrainingAction('h0', { t: 'weapon', id: archerWeapon.id })
    && p.state.class === 'archer' && p.state.weapon === archerWeapon.id, `${p.state.class} · ${p.state.weapon}`);
  p.state.hp = 5; p.state.mana = 0;
  check('can/mana dolar', room.handleTrainingAction('h0', { t: 'refill' }) && p.state.hp === p.state.maxHp && p.state.mana === p.state.maxMana);
  p['abilityCooldownTicks'] = 200;
  p['ultimateCooldownTicks'] = 200;
  check('bekleme sıfırlanır', room.handleTrainingAction('h0', { t: 'cooldowns' }) && p.getState().abilityCooldownTicks === 0
    && p['ultimateCooldownTicks'] === 0);
  room.handleTrainingAction('h0', { t: 'god', on: true });
  p.state.hp = 1;
  tick(room);
  check('ölümsüzlük: can hep dolu', p.state.hp === p.state.maxHp && training(room).god.includes('h0'));
  room.handleTrainingAction('h0', { t: 'god', on: false });
  check('kukla eklenir', room.handleTrainingAction('h0', { t: 'dummy', behavior: 'move', element: 'chill', armored: false }) && dummies(room).length === 5);
  tick(room, TRAINING_TUNING.elementTicks + 1);
  const chilly = dummies(room).find((m) => training(room).dummies.find((d) => d.id === m.state.id)?.element === 'chill');
  check('durumlu kukla (üşümüş) durumunu korur', !!chilly && chilly.state.chillTicks > 0, `${chilly?.state.chillTicks}`);
  check('kukla tavanı', (() => { for (let i = 0; i < 10; i++) room.handleTrainingAction('h0', { t: 'dummy', behavior: 'still', element: 'none', armored: false }); return dummies(room).length === TRAINING_TUNING.maxDummies; })(),
    `${dummies(room).length}`);
  check('canavar çağrılır', room.handleTrainingAction('h0', { t: 'monster', type: 'goblin' })
    && [...monstersOf(room).values()].some((m) => m.state.type === 'goblin' && m.state.alive) && training(room).monsters === 1);
  {
    // [training] Tek ölçek geçişi: çağrılan canavar, kahramanın seviyesine denk katta bir kez ölçeklenmiş eşiyle aynı can.
    const gob = [...monstersOf(room).values()].find((m) => m.state.type === 'goblin' && m.state.alive) as Monster;
    const f = Math.max(1, Math.min(10, Math.ceil(p.state.level / 1.5)));
    const twin = new MonsterClass('goblin', { x: 0, y: 0 }, 0);
    twin.scaleForFloor(FLOOR_CONFIG[f].hpMultiplier, FLOOR_CONFIG[f].attackMultiplier, f);
    if (room['isSolo']) twin.scaleForSolo();
    twin.scaleForPlayerCount(Math.max(1, Math.min(4, room['playerCount'] as number)));
    check('çağrılan canavar bir kez ölçeklenir', !!gob && gob.state.maxHp === twin.state.maxHp && gob['scaledAttack'] === twin['scaledAttack'],
      `${gob?.state.maxHp}/${twin.state.maxHp} · ${gob?.['scaledAttack']}/${twin['scaledAttack']}`);
  }
  check('temizle: kukla ve canavar gider', room.handleTrainingAction('h0', { t: 'clear' })
    && [...monstersOf(room).values()].every((m) => !m.state.alive || false) && dummies(room).length === 0, `${monstersOf(room).size}`);
}

// ---------------------------------------------------------------------------
section('Düşüş, sefer ve güvenlik');
{
  const room = startTraining('rogue');
  const p = playersOf(room).get('h0') as Player;
  p['immunityTicks'] = 0;
  p.takeDamage(99999, 'boss');
  room['handlePlayerDeath'](p);
  check('düşen kahraman yerinde kalkar', p.state.alive && p.state.hp === p.state.maxHp);
  tick(room, 40);
  check('sefer sürer (yenilgi yok)', room['phase'] === 'playing', room['phase'] as string);
  check('sefer sayaçları gönderilmez (mücadele ilerlemesi yok)', !broadcasts.some((b) => b.event === 'game:run_progress'));
  check('geçersiz yük reddedilir', sanitizeTrainingAction({ t: 'class', cls: 'dragon' }) === null
    && sanitizeTrainingAction({ t: 'relic', id: 'yok_boyle' }) === null && sanitizeTrainingAction(null) === null
    && !room.handleTrainingAction('h0', { t: 'monster', type: 'boss_karanmir' }));
  check('seviye sınırlanır', sanitizeTrainingAction({ t: 'level', level: 999 })?.t === 'level'
    && (sanitizeTrainingAction({ t: 'level', level: 999 }) as { level: number }).level === TRAINING_TUNING.maxLevel);
  const normal = startTraining('warrior', 'normal');
  check('başka modda panel çalışmaz', !normal.handleTrainingAction('h0', { t: 'refill' }) && !lastState(normal).training);
}

finish('training');
