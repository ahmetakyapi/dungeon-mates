/**
 * Düello denetimi — sunucusuz: `npm run check:duel`
 *
 * Gerçek GameRoom'u (Socket.IO yerine kayıt tutan nesneyle, ağsız) sürer ve
 * server/DuelDirector.ts'in sözünü sınar ([duel]):
 *
 *   - kuruluş: 1v1 tek kişiyle açılınca boş koltuğa bot, 2v2'de dört koltuk, takımlar dengeli,
 *     lobide ve sınıf seçiminde seçilen takım tutulur ("Hazırım"dan sonra kilitli), tek salon, canavar yok, vekiller istemciye gitmez
 *   - geri sayım: girdi donar, kimse vuramaz
 *   - PvP hasar yolu: rakibin vuruşu kahramana PvP çarpanıyla geçer; takımdaşın ve kendi
 *     vuruşu hiç işlemez; rakibe şifa yok
 *   - raunt: düşen ruh olur, takım tükenince raunt karşıya yazılır, raunt sonunda herkes tam
 *     canla yerine döner ve tılsım teklifi gelir; 3 raunt alan maçı alır, sonuç `ModeResult`
 *   - halka: dövüşte daralır, dışarıda yakar
 *   - botlar düello yapar: bot-bot 1v1 ve 2v2 maçları biter (sınıf dengesi: `check:duelsim`)
 *
 * Math.random tohumlu; bir hata aynen tekrarlanır.
 */
import type { Server, Socket } from 'socket.io';
import { check, section, finish, seedRandom } from './lib/check';
import { botMatch } from './lib/duel-room';
import { GameRoom } from '../server/GameRoom';
import type { Player } from '../server/entities/Player';
import type { Monster } from '../server/entities/Monster';
import type { DuelDirector } from '../server/DuelDirector';
import {
  DUEL_TUNING, TICK_RATE, duelRingRadius,
  type DuelState, type GameModeId, type GameState, type PlayerClass, type PlayerInput, type RunSummary,
} from '../shared/types';

// --- socket stand-in --------------------------------------------------------
type Sent = { event: string; data: unknown };
let broadcasts: Sent[] = [];
const io: Server = Object.assign(Object.create(null), {
  to: () => ({ emit: (event: string, data: unknown) => { broadcasts.push({ event, data }); } }),
});
const socket = (id: string): Socket => Object.assign(Object.create(null), { id, join: () => {}, emit: () => {} });

const playersOf = (room: GameRoom): Map<string, Player> => room['players'] as Map<string, Player>;
const monstersOf = (room: GameRoom): Map<string, Monster> => room['monsters'] as Map<string, Monster>;
const inputsOf = (room: GameRoom): Map<string, PlayerInput> => room['playerInputs'] as Map<string, PlayerInput>;
const duelOf = (room: GameRoom): DuelDirector => room['duel'] as DuelDirector;
const tick = (room: GameRoom, n = 1): void => { for (let i = 0; i < n; i++) room['gameTick'](); };
const duel = (room: GameRoom): DuelState => duelOf(room).state() as DuelState;
const phaseOf = (room: GameRoom): string => room['phase'] as string;
const lastState = (room: GameRoom): GameState => {
  room['broadcastState']();
  for (let i = broadcasts.length - 1; i >= 0; i--) if (broadcasts[i].event === 'game:state') return broadcasts[i].data as GameState;
  throw new Error('durum yayını yok');
};
const summaryOf = (): RunSummary | undefined => {
  for (let i = broadcasts.length - 1; i >= 0; i--) if (broadcasts[i].event === 'game:run_summary') return broadcasts[i].data as RunSummary;
  return undefined;
};

/** Tek insan (h0) bu modda, isterse insan rakip h1 ile. */
function startDuel(mode: GameModeId, humans: PlayerClass[], prefs: Array<0 | 1 | undefined> = []): GameRoom {
  broadcasts = [];
  const room = new GameRoom(io, 'DUEL', () => {});
  room.addPlayer(socket('h0'), 'Ahmet');
  for (let i = 1; i < humans.length; i++) room.addPlayer(socket(`h${i}`), `Oyuncu ${i + 1}`);
  const solo = humans.length === 1;
  room.isSolo = solo;
  if (solo) room.skipToClassSelect();
  else room.startClassSelect('h0');
  room.handleSetMode('h0', mode);
  for (let i = 0; i < humans.length; i++) if (prefs[i] !== undefined) room.handleDuelTeam(`h${i}`, prefs[i]);
  for (let i = 0; i < humans.length; i++) room.handleClassSelect(`h${i}`, humans[i]);
  for (let i = 0; i < humans.length; i++) room.handleReady(`h${i}`);
  room['stopGameLoop']();
  return room;
}

const RUN = (): void => {
  // ---------------------------------------------------------------------------
  section('Kuruluş');
  {
    const room = startDuel('duel1v1', ['warrior']);
    const players = playersOf(room);
    const d = duel(room);
    check('1v1 tek kişiyle açılınca rakip koltuğa bot oturur', players.size === 2, `oyuncu ${players.size}`);
    const t = Object.values(d.teams);
    check('iki takım, birer kişi', t.filter((x) => x === 0).length === 1 && t.filter((x) => x === 1).length === 1, JSON.stringify(d.teams));
    check('maç geri sayımla başlar', d.phase === 'countdown' && d.round === 1, `${d.phase} r${d.round}`);
    check('tek salon, canavar yok (vekiller dışında)', room['rooms'].length === 1
      && [...monstersOf(room).values()].every((m) => duelOf(room).isProxy(m)), `oda ${room['rooms'].length}`);
    const st = lastState(room);
    check('vekiller istemciye gitmez', Object.keys(st.monsters).length === 0, `${Object.keys(st.monsters).length} canavar`);
    check('durumda düello alanı var', !!st.duel && st.duel.format === 1);
    check('başlangıç seviyesi', [...players.values()].every((p) => p.state.level >= DUEL_TUNING.startLevel),
      [...players.values()].map((p) => p.state.level).join(','));

    const r2 = startDuel('duel2v2', ['mage', 'archer'], [1, 1]);
    const d2 = duel(r2);
    check('2v2: dört koltuk (iki insan + iki bot)', playersOf(r2).size === 4, `${playersOf(r2).size}`);
    check('2v2: lobide seçilen takım tutulur', d2.teams.h0 === 1 && d2.teams.h1 === 1, JSON.stringify(d2.teams));
    check('2v2: takımlar 2-2', Object.values(d2.teams).filter((x) => x === 0).length === 2);
  }

  // ---------------------------------------------------------------------------
  section('Geri sayım ve PvP hasar yolu');
  {
    const room = startDuel('duel1v1', ['warrior', 'rogue'], [0, 1]);
    const a = playersOf(room).get('h0') as Player;
    const b = playersOf(room).get('h1') as Player;
    const inA = inputsOf(room).get('h0') as PlayerInput;
    const startX = a.state.position.x;
    inA.dx = 1;
    tick(room, 10);
    check('geri sayımda kahraman yürümez', Math.abs(a.state.position.x - startX) < 1e-6, `${(a.state.position.x - startX).toFixed(3)}`);
    // Dövüşe geç.
    tick(room, DUEL_TUNING.firstCountdownTicks);
    check('geri sayım biter, dövüş başlar', duel(room).phase === 'fight', duel(room).phase);
    // Yan yana koy, bekleme ve dokunulmazlığı kaldır.
    b.state.position = { x: a.state.position.x + 1.2, y: a.state.position.y };
    a['immunityTicks'] = 0; b['immunityTicks'] = 0;
    duelOf(room).pin();
    const hp0 = b.state.hp;
    const raw = 400;
    const proxyB = [...monstersOf(room).values()].find((m) => duelOf(room).isProxy(m) && Math.abs(m.state.position.x - b.state.position.x) < 1e-6) as Monster;
    check('rakibin vekili kahramanın üstünde', !!proxyB);
    room['queueDamage'](proxyB.state.id, raw, 'h0', { kx: 1, ky: 0 });
    const lost = hp0 - b.state.hp;
    check('rakibin vuruşu kahramana PvP çarpanıyla geçer', lost > 0 && lost <= Math.ceil(raw * DUEL_TUNING.damageMult) + 1,
      `${raw} → ${lost} (çarpan ${DUEL_TUNING.damageMult})`);
    const hp1 = b.state.hp;
    room['queueDamage'](proxyB.state.id, raw, 'h1', { kx: 1, ky: 0 });
    check('kendi vuruşu kendine işlemez', b.state.hp === hp1, `${hp1} → ${b.state.hp}`);
    check('vekil kendi takımının kaynağından hasar almaz (pvpGuard)', proxyB.takeDamage(500, 'normal', 'physical', 'h1') === 0);
    // Gerçek vuruş: a, b'ye temel saldırı.
    const hp2 = b.state.hp;
    const inputA = inputsOf(room).get('h0') as PlayerInput;
    for (let i = 0; i < 40; i++) { inputA.dx = 0; inputA.attack = true; inputA.aimAngle = 0; tick(room); }
    check('temel saldırı rakibe gerçekten işler', b.state.hp < hp2, `${hp2} → ${b.state.hp}`);
    // Şifa yalnız takımdaşa.
    const healer = room['skillHost'] as { healPlayer(t: Player, n: number, s: string): void };
    b.state.hp = 50;
    healer.healPlayer(b, 100, 'h0');
    check('rakibe şifa yok', b.state.hp === 50, `${b.state.hp}`);
    healer.healPlayer(b, 100, 'h1');
    check('kendine şifa olur', b.state.hp > 50);
  }

  // ---------------------------------------------------------------------------
  section('Raunt, skor, zafer');
  {
    const room = startDuel('duel1v1', ['mage', 'archer'], [0, 1]);
    tick(room, DUEL_TUNING.firstCountdownTicks + 2);
    const a = playersOf(room).get('h0') as Player;
    const b = playersOf(room).get('h1') as Player;
    b['immunityTicks'] = 0;
    const proxyB = [...monstersOf(room).values()].find((m) => duelOf(room).isProxy(m) && m.state.position.x === b.state.position.x) as Monster;
    const queued = (): number => { const o = lastState(room).buildOffers?.h0; return o ? 1 + o.queued : 0; };
    const offersBefore = queued();
    room['queueDamage'](proxyB.state.id, 1e6, 'h0', { kx: 1, ky: 0 });
    check('ağır vuruşla rakip düşer', !b.state.alive, `can ${b.state.hp}`);
    check('düşen ruh olur (kaldırılamaz)', b.ghost === true);
    tick(room, 2);
    const d = duel(room);
    check('raunt yere seren takıma yazılır', d.phase === 'round_end' && d.roundWinner === 0 && d.scores[0] === 1, `${d.phase} ${d.scores.join('-')}`);
    check('yere seriliş kaydı (öldüren, düşen)', d.kills.length === 1 && d.kills[0].killerId === 'h0' && d.kills[0].victimId === 'h1');
    check('istatistik: öldürme ve düşüş', d.stats.h0.kills === 1 && d.stats.h1.deaths === 1);
    tick(room, DUEL_TUNING.roundEndTicks + 1);
    const d2 = duel(room);
    check('sonraki raunt geri sayımla başlar', d2.round === 2 && d2.phase === 'countdown', `r${d2.round} ${d2.phase}`);
    check('herkes tam canla ayakta', a.state.alive && b.state.alive && b.state.hp === b.state.maxHp && !b.ghost);
    check('raunt sonunda tılsım teklifi', queued() === offersBefore + 1, `${offersBefore} → ${queued()}`);
    check('raunt teklifi kendi başlığıyla (Sunak değil)', lastState(room).buildOffers?.h0?.source === 'duel', String(lastState(room).buildOffers?.h0?.source));
    // İki raunt daha.
    for (let r = 0; r < 2; r++) {
      tick(room, DUEL_TUNING.countdownTicks + 2);
      // Tek vuruşta ölmeme koruması olabilir: birkaç vuruş.
      for (let k = 0; k < 20 && b.state.alive; k++) {
        b['immunityTicks'] = 0;
        room['queueDamage'](proxyB.state.id, 1e6, 'h0', { kx: 1, ky: 0 });
        tick(room);
      }
      tick(room, DUEL_TUNING.roundEndTicks + 2);
    }
    const d3 = duel(room);
    check('3 raunt alan maçı alır', d3.phase === 'over' && d3.winner === 0 && d3.scores[0] === DUEL_TUNING.roundsToWin, `${d3.phase} ${d3.scores.join('-')}`);
    tick(room, DUEL_TUNING.overTicks + 2);
    check('maç sonu ekranı (zafer fazı)', phaseOf(room) === 'victory', phaseOf(room));
    const sum = summaryOf();
    const mr = sum?.modeResult;
    check('sonuç düello özeti taşır', mr?.kind === 'duel' && mr.winner === 0 && mr.scores[0] === 3, JSON.stringify(mr ?? null).slice(0, 120));
    check('düello sıralamaya girmez', sum?.ranked === false);
  }

  // ---------------------------------------------------------------------------
  section('Halka');
  {
    check('halka gecikmeden sonra daralır', duelRingRadius(0) === DUEL_TUNING.ringStartR
      && duelRingRadius(DUEL_TUNING.ringDelayTicks + DUEL_TUNING.ringShrinkTicks) <= DUEL_TUNING.ringMinR + 1e-6);
    const room = startDuel('duel1v1', ['warrior', 'healer'], [0, 1]);
    tick(room, DUEL_TUNING.firstCountdownTicks + 2);
    tick(room, DUEL_TUNING.ringDelayTicks + DUEL_TUNING.ringShrinkTicks);
    const d = duel(room);
    check('dövüşte halka en küçüğe iner', d.ring.r <= DUEL_TUNING.ringMinR + 0.01, d.ring.r.toFixed(2));
    const a = playersOf(room).get('h0') as Player;
    const b = playersOf(room).get('h1') as Player;
    b.state.position = { x: d.ring.x, y: d.ring.y };
    a.state.position = { x: d.ring.x + d.ring.r + 4, y: d.ring.y };
    const before = a.state.hp;
    const beforeB = b.state.hp;
    tick(room, TICK_RATE + 1);
    check('halkanın dışı yakar', a.state.hp < before || !a.state.alive, `${before} → ${a.state.hp}`);
    check('halkanın içi yakmaz', b.state.hp >= beforeB, `${beforeB} → ${b.state.hp}`);
  }

  // ---------------------------------------------------------------------------
  section('Botlar düello yapar');
  {
    seedRandom(7100);
    const m1 = botMatch('duel1v1', ['warrior', 'mage']);
    check('bot-bot 1v1 maçı biter', m1.done && m1.winner !== null, `${m1.roundsSec.length} raunt · ${m1.roundsSec.map((x) => x.toFixed(0)).join(' ')} sn`);
    seedRandom(7101);
    const m2 = botMatch('duel2v2', ['warrior', 'healer', 'archer', 'mage']);
    check('bot-bot 2v2 maçı biter', m2.done && m2.winner !== null, `${m2.roundsSec.length} raunt · ${m2.roundsSec.map((x) => x.toFixed(0)).join(' ')} sn`);
    check('2v2 takımlar karışık değil (sınıf başına bir takım, 2-2)', m2.classTeam.size === 4
      && [...m2.classTeam.values()].filter((t) => t === 0).length === 2);
  }

  // ---------------------------------------------------------------------------
  section('Sınıf seçiminde takım');
  {
    // [duel-team-cs] Sınıf seçiminde takım değişir; "Hazırım"dan sonra kilitli; botlar boşluğa dağılır.
    broadcasts = [];
    const r3 = new GameRoom(io, 'DUEL', () => {});
    r3.addPlayer(socket('h0'), 'Ahmet');
    r3.addPlayer(socket('h1'), 'Oyuncu 2');
    r3.startClassSelect('h0');
    r3.handleSetMode('h0', 'duel2v2');
    const inCs = phaseOf(r3) === 'class_select';
    const a1 = r3.handleDuelTeam('h0', 0);
    const a2 = r3.handleDuelTeam('h0', 1);
    r3.handleDuelTeam('h1', 1);
    const bad = r3.handleDuelTeam('h1', 2);
    check('2v2: sınıf seçiminde takım değişir, son seçim geçerli', inCs && a1 && a2 && !bad
      && duelOf(r3).teamPrefs()?.h0 === 1, `${phaseOf(r3)} ${JSON.stringify(duelOf(r3).teamPrefs())}`);
    const sentTeams = [...broadcasts].reverse().find((b) => b.event === 'room:difficulty')?.data as { duelTeams?: Record<string, number> } | undefined;
    check('2v2: sınıf seçimindeki takım herkese yayınlanır', sentTeams?.duelTeams?.h0 === 1, JSON.stringify(sentTeams?.duelTeams));
    r3.handleClassSelect('h0', 'mage');
    r3.handleReady('h0');
    check('2v2: "Hazırım" sonrası takım kilitli', !r3.handleDuelTeam('h0', 0) && duelOf(r3).teamPrefs()?.h0 === 1);
    r3.handleClassSelect('h1', 'archer');
    r3.handleReady('h1');
    r3['stopGameLoop']();
    const d3 = duel(r3);
    check('2v2: sınıf seçiminde seçilen takım tutulur, botlar karşıya', d3.teams.h0 === 1 && d3.teams.h1 === 1
      && Object.entries(d3.teams).filter(([id, x]) => id !== 'h0' && id !== 'h1' && x === 0).length === 2, JSON.stringify(d3.teams));

  }
};

RUN();
finish('duel');
