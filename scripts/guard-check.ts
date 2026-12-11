/**
 * [guard] Socket yükü denetimi — sunucusuz: `npm run check:guard`
 *
 * İstemciden gelen her yük güvenilmez (server/SocketGuard.ts):
 *   - `player:input`: sayı olmayan / eksik eksen, dizi, null → tick NaN konum görmez, oda düşmez
 *   - gerçek istemcinin yükü (InputManager biçimi) aynen geçer
 *   - `guard`: işleyicideki hata dışarı taşmaz; `asRecord`: null yük boş nesne olur
 *   - sohbet jeton kovası: patlama, sonra saniyede bir
 *   - imzasız kat başı kaydı: `__proto__` / yöntem adı kahramanı bozmaz
 */
import type { Server, Socket } from 'socket.io';
import { GameRoom } from '../server/GameRoom';
import { Player } from '../server/entities/Player';
import { heroFromJson, heroToJson } from '../server/RunCheckpoint';
import { TokenBucket, asRecord, guard, sanitizeInput } from '../server/SocketGuard';
import { AIM_DIST_MAX, type PlayerInput } from '../shared/types';
import { check, finish, section } from './lib/check';

const io: Server = Object.assign(Object.create(null), {
  to: () => ({ emit: () => {} }),
  in: () => ({ disconnectSockets: () => {} }),
});
const socket = (id: string): Socket => Object.assign(Object.create(null), { id, join: () => {}, emit: () => {} });
const tick = (room: GameRoom, n = 1): void => { for (let i = 0; i < n; i++) room['gameTick'](); };
const inputsOf = (room: GameRoom): Map<string, PlayerInput> => room['playerInputs'] as Map<string, PlayerInput>;
const playersOf = (room: GameRoom): Map<string, Player> => room['players'] as Map<string, Player>;

section('player:input yükü');
{
  check('null / sayı / metin / dizi yük reddedilir', [null, undefined, 42, 'x', [1, 2]].every((v) => sanitizeInput(v) === null));
  const bad = sanitizeInput({ dx: 'abc', dy: {}, sprint: 'yes', seq: 1.5, aimAngle: 'x', aimDist: 999 });
  check('sayı olmayan eksen 0 olur', bad?.dx === 0 && bad.dy === 0, JSON.stringify(bad));
  check('true olmayan bayrak false olur', bad?.sprint === false);
  check('tamsayı olmayan seq düşer', bad?.seq === undefined);
  check('aimDist sınıra kırpılır', bad?.aimDist === AIM_DIST_MAX, String(bad?.aimDist));
  const big = sanitizeInput({ dx: 1e300, dy: -7 });
  check('büyük eksen [-1, 1] aralığına kırpılır', big?.dx === 1 && big.dy === -1);
  // Gerçek istemcinin yolladığı biçim (src/hooks/useGameSocket.ts → player:input).
  const real = {
    dx: 0.7071, dy: -0.7071, attack: false, ability: false, interact: true, interactHeld: true, sprint: true,
    dodge: true, toggleMap: false, ultimate: false, skill2: false, seq: 1234, aimAngle: 1.25, aimDist: 4.5,
  };
  const ok = sanitizeInput(real);
  check('gerçek istemci yükü aynen geçer', JSON.stringify(ok) === JSON.stringify(real), JSON.stringify(ok));
  const sparse = sanitizeInput({ dx: 1, dy: 0, attack: false, ability: false });
  check('aim alanı olmayan yükte aim yok (otomatik hedef)', sparse !== null && sparse.aimAngle === undefined && sparse.aimDist === undefined);
}

section('guard / asRecord');
{
  let threw = false;
  const wrapped = guard('test', (data: { a: number }) => { if (data.a === 1) throw new Error('boom'); });
  const origError = console.error;
  console.error = () => {};
  try { wrapped({ a: 1 }); } catch { threw = true; }
  console.error = origError;
  check('işleyicideki hata dışarı taşmaz', !threw);
  check('null yük boş nesne olur (yapı bozma patlamaz)', Object.keys(asRecord(null)).length === 0 && Object.keys(asRecord([1])).length === 0);
  check('düz nesne olduğu gibi kalır', asRecord({ playerName: 'Ali' }).playerName === 'Ali');
}

section('sohbet jeton kovası');
{
  const b = new TokenBucket(5, 1);
  let sent = 0;
  for (let i = 0; i < 20; i++) if (b.take('s', 1000)) sent++;
  check('aynı anda 5 mesaj geçer', sent === 5, `${sent}`);
  check('bir saniye sonra bir mesaj daha', b.take('s', 2000) && !b.take('s', 2000));
  check('başka soketin kovası ayrı', b.take('t', 2000));
  b.forget('s');
  check('unutulan soket dolu kovayla başlar', b.take('s', 2000));
}

section('bozuk girdi odayı düşürmez');
{
  const room = new GameRoom(io, 'GRD1', () => {});
  room.addPlayer(socket('a'), 'Ali');
  room.addPlayer(socket('b'), 'Veli');
  room.startClassSelect('a');
  room.handleClassSelect('a', 'warrior');
  room.handleClassSelect('b', 'mage');
  room.handleReady('a');
  room.handleReady('b');
  room['stopGameLoop']();
  check('sefer başladı', room.getPhase() === 'playing', room.getPhase());
  for (const raw of [{ dx: 'abc', dy: 0 }, {}, null, 7, { dx: [1], dy: { y: 1 } }, { dx: '1e9', dy: true }]) room.handleInput('a', raw);
  let error = '';
  try { tick(room, 80); } catch (err) { error = String(err); }
  check('80 tick hatasız geçer', error === '', error);
  const pos = playersOf(room).get('a')?.state.position;
  check('kahramanın konumu sonlu kalır', !!pos && Number.isFinite(pos.x) && Number.isFinite(pos.y), JSON.stringify(pos));
  check('saklanan girdi temiz', inputsOf(room).get('a')?.dx === 0);
  const before = playersOf(room).get('b')!.state.position.x;
  room.handleInput('b', { dx: 1, dy: 0, attack: false, ability: false, seq: 1 });
  tick(room, 10);
  const after = playersOf(room).get('b')!.state.position.x;
  check('geçerli girdi kahramanı yürütür', after > before, `${before.toFixed(2)} → ${after.toFixed(2)}`);
  check('seq yankılanır', inputsOf(room).get('b')?.seq === 1);
  room.destroy();
}

section('imzasız kat başı kaydı');
{
  const p = new Player('x', 'Ali', { x: 5, y: 5 });
  p.selectClass('warrior');
  const data = heroToJson(p) as Record<string, unknown>;
  const evil = JSON.parse(JSON.stringify(data).replace('{', '{"__proto__":{"polluted":1},"processInput":5,"constructor":1,')) as unknown;
  const evilState = JSON.parse(JSON.stringify(data).replace('"state":{', '"state":{"__proto__":{"polluted":1},')) as unknown;
  const back = heroFromJson('y', 'Ali', evil);
  check('yöntem adı yöntemi ezmez', typeof back?.processInput === 'function');
  check('__proto__ prototipi değiştirmez', !!back && Object.getPrototypeOf(back) === Player.prototype);
  const back2 = heroFromJson('y', 'Ali', evilState);
  check('durumdaki __proto__ yok sayılır', !!back2 && Object.getPrototypeOf(back2.state) === Object.prototype);
  check('olağan kayıt yine kurulur', back?.state.class === 'warrior' && back.state.id === 'y');
}

finish('guard');
