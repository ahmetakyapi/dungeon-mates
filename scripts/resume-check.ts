/**
 * [resume] Kat başı kaydı denetimi — sunucusuz: `npm run check:resume`
 *
 * Gerçek bir botlu sefer birkaç kat ilerler; katın başında yazılan kayıt yeni bir GameRoom'a
 * kurulur ve şunlar sınanır: imza doğrulanır, bozulan kayıt imzasız sayılır, eski/yanlış kodlu
 * kayıt reddedilir; kahramanın sınıfı, seviyesi, altını, silahı, envanteri ve tılsımları aynen döner;
 * dönen oyuncu adıyla kahramanını alır; kurulan oda hatasız birkaç yüz tick oynar.
 */
import type { Server, Socket } from 'socket.io';
import { GameRoom } from '../server/GameRoom';
import type { Player } from '../server/entities/Player';
import { parseCheckpoint } from '../server/RunCheckpoint';
import { CHECKPOINT_MAX_AGE_MS, type RunCheckpoint } from '../shared/types';
import { check, section, finish } from './lib/check';

type Sent = { event: string; data: unknown };
let sent: Sent[] = [];
const io: Server = Object.assign(Object.create(null), {
  to: () => ({ emit: (event: string, data: unknown) => { sent.push({ event, data }); } }),
});
const socket = (id: string): Socket => Object.assign(Object.create(null), { id, join: () => {}, emit: () => {} });
const playersOf = (room: GameRoom): Map<string, Player> => room['players'] as Map<string, Player>;
const tick = (room: GameRoom, n: number): void => { for (let i = 0; i < n; i++) room['gameTick'](); };
const lastCheckpoint = (): { blob: string; sig: string } | null => {
  for (let i = sent.length - 1; i >= 0; i--) if (sent[i].event === 'run:checkpoint') return sent[i].data as { blob: string; sig: string };
  return null;
};

section('Kayıt yazılır');
const room = new GameRoom(io, 'RSME', () => {});
room.addPlayer(socket('h0'), 'Ahmet');
room.isSolo = true;
room.skipToClassSelect();
room.addBot('h0', 'healer');
room.handleClassSelect('h0', 'mage');
room.handleReady('h0');
room['stopGameLoop']();
check('sefer başında kayıt gider', !!lastCheckpoint());
tick(room, 200);
const hero = playersOf(room).get('h0')!;
hero.state.gold = 321;
hero.addXp(4000);
const relics = room['relics'] as { exportState(p: Player): unknown };
(room as unknown as { currentFloor: number }).currentFloor = 3;
sent = [];
room['generateNextFloor']();
const cp = lastCheckpoint();
check('kat geçişinde kayıt gider', !!cp);
const blob = cp!.blob;
const parsed = parseCheckpoint(blob, cp!.sig, 'RSME');
check('imza doğrulanır', !!parsed && parsed.signed);
check('kayıt boyutu makul', blob.length < 60_000, `${(blob.length / 1024).toFixed(1)} KB`);
check('bozulan kayıt imzasız sayılır', parseCheckpoint(blob.replace('"gold":321', '"gold":99999'), cp!.sig, 'RSME')?.signed === false);
check('başka oda kodu reddedilir', parseCheckpoint(blob, cp!.sig, 'XXXX') === null);
const old = JSON.parse(blob) as RunCheckpoint;
old.at -= CHECKPOINT_MAX_AGE_MS + 1000;
check('eski kayıt reddedilir', parseCheckpoint(JSON.stringify(old), cp!.sig, 'RSME') === null);
check('bozuk JSON reddedilir', parseCheckpoint('{nope', cp!.sig, 'RSME') === null);

section('Kayıttan kurulur');
const before = { cls: hero.state.class, level: hero.state.level, gold: hero.state.gold, weapon: hero.state.weapon, maxHp: hero.state.maxHp, attack: hero.state.attack };
const relicsBefore = JSON.stringify((relics.exportState(hero) as { relics?: unknown } | undefined)?.relics ?? []);
sent = [];
const back = new GameRoom(io, 'RSME', () => {});
check('kurulum başarılı', back.restoreCheckpoint(parsed!.cp, parsed!.signed));
back['stopGameLoop']();
check('kat aynı', back['currentFloor'] === 3, `${back['currentFloor']}`);
check('faz oynanıyor', back.getPhase() === 'playing');
check('bot ayakta ve botla sürülüyor', (back['bots'] as Map<string, unknown>).size === 1);
const id = back.addPlayer(socket('h9'), 'Ahmet');
check('oyuncu adıyla kahramanını alır', id === 'h9' && playersOf(back).has('h9'));
const h = playersOf(back).get('h9')!;
check('sınıf aynı', h.state.class === before.cls);
check('seviye aynı', h.state.level === before.level, `${h.state.level}`);
check('altın aynı', h.state.gold === before.gold, `${h.state.gold}`);
check('silah aynı', h.state.weapon === before.weapon);
check('güç aynı', h.state.attack === before.attack && h.state.maxHp === before.maxHp, `${h.state.attack}/${h.state.maxHp}`);
check('tılsımlar aynı', JSON.stringify((relics.exportState.call(back['relics'], h) as { relics?: unknown } | undefined)?.relics ?? []) === relicsBefore);
check('başka ad kahraman almaz', back.addPlayer(socket('h8'), 'Yabancı') === '');
let crashed = '';
try { tick(back, 400); } catch (e) { crashed = String(e); }
check('kurulan oda 400 tick hatasız oynar', !crashed, crashed);
check('kurulan oda da kat kaydı yollar', sent.some((x) => x.event === 'run:checkpoint'));

finish('resume');
