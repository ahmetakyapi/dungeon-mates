// Tuş atamaları: iki hazır düzen (WASD, Yön Tuşları), tek tek değiştirme,
// çakışmada yer değiştirme, ayrılmış tuşlar, varsayılana dönüş ve kayıt.
// Saf modül (`src/game/input/keybindings.ts`) ve kayıt (`src/lib/keybind-store.ts`)
// node'da, `window` olmadan çalışır.
//
//   npm run check:keybind
import { check, section, finish } from './lib/check';
import {
  ARROW_BINDINGS, BIND_ACTIONS, DEFAULT_BINDINGS, KEY_LAYOUTS, KEY_LAYOUT_IDS,
  actionForCode, assignBinding, hasDuplicates, keyLabel, matchesBinding, movementLabel,
  rejectReason, sameBindings, sanitizeBindings, type Bindings,
} from '../src/game/input/keybindings';
import {
  __resetKeybindStoreForTests, assignKey, getBindings, getLayout, isBound, isCustomized,
  liveKeyCaps, resetBindings, setLayout, subscribeBindings,
} from '../src/lib/keybind-store';
import { PAD, PadReader, type PadAction } from '../src/game/input/PadReader';

const unique = (b: Bindings): boolean => !hasDuplicates(b);

// ---------------------------------------------------------------------------
section('Hazır düzenler');
for (const id of KEY_LAYOUT_IDS) {
  const b = KEY_LAYOUTS[id];
  check(`${id}: tuşlar benzersiz`, unique(b));
  check(`${id}: her eylemin tuşu var`, BIND_ACTIONS.every((a) => typeof b[a] === 'string' && b[a].length > 0));
  check(`${id}: hiçbir tuş ayrılmış değil`, BIND_ACTIONS.every((a) => rejectReason(a, b[a]) === null),
    BIND_ACTIONS.filter((a) => rejectReason(a, b[a]) !== null).join(', '));
  check(`${id}: kayıttan aynen geri okunur`, sameBindings(sanitizeBindings({ ...b }, id), b));
}
check('WASD düzeni eski tuşlar: W A S D, Boşluk, E, C, F, Q, Shift, R, M, I, B, G',
  DEFAULT_BINDINGS.up === 'KeyW' && DEFAULT_BINDINGS.left === 'KeyA' && DEFAULT_BINDINGS.down === 'KeyS'
  && DEFAULT_BINDINGS.right === 'KeyD' && DEFAULT_BINDINGS.attack === 'Space' && DEFAULT_BINDINGS.ability === 'KeyE'
  && DEFAULT_BINDINGS.skill2 === 'KeyC' && DEFAULT_BINDINGS.ultimate === 'KeyF' && DEFAULT_BINDINGS.dodge === 'KeyQ'
  && DEFAULT_BINDINGS.sprint === 'ShiftLeft' && DEFAULT_BINDINGS.interact === 'KeyR' && DEFAULT_BINDINGS.map === 'KeyM'
  && DEFAULT_BINDINGS.inventory === 'KeyI' && DEFAULT_BINDINGS.cards === 'KeyB' && DEFAULT_BINDINGS.ping === 'KeyG');
check('Kilitlen iki düzende de T [lock-on]', DEFAULT_BINDINGS.lock === 'KeyT' && ARROW_BINDINGS.lock === 'KeyT');
check('Arkadaşı Kaldır iki düzende de H [revive-key]', DEFAULT_BINDINGS.revive === 'KeyH' && ARROW_BINDINGS.revive === 'KeyH');
check('WASD: oklar da yürütür', matchesBinding(DEFAULT_BINDINGS, 'up', 'ArrowUp') && matchesBinding(DEFAULT_BINDINGS, 'right', 'ArrowRight'));
check('WASD: iki Shift de koşturur', matchesBinding(DEFAULT_BINDINGS, 'sprint', 'ShiftLeft') && matchesBinding(DEFAULT_BINDINGS, 'sprint', 'ShiftRight'));

const moveActions = ['up', 'down', 'left', 'right'] as const;
check('Yön Tuşları: yürüme oklarda', ARROW_BINDINGS.up === 'ArrowUp' && ARROW_BINDINGS.down === 'ArrowDown'
  && ARROW_BINDINGS.left === 'ArrowLeft' && ARROW_BINDINGS.right === 'ArrowRight');
check('Yön Tuşları: W A S D kahramanı yürütmez',
  ['KeyW', 'KeyA', 'KeyS', 'KeyD'].every((code) => moveActions.every((a) => !matchesBinding(ARROW_BINDINGS, a, code))));
check('Yön Tuşları: sol el alt sırada (Z saldırı, X yetenek, C ikinci, Boşluk takla, A etkileşim)',
  ARROW_BINDINGS.attack === 'KeyZ' && ARROW_BINDINGS.ability === 'KeyX' && ARROW_BINDINGS.skill2 === 'KeyC'
  && ARROW_BINDINGS.dodge === 'Space' && ARROW_BINDINGS.interact === 'KeyA');
check('Her tuş en çok bir eylemi yürütür (iki düzende, oklar dahil)', KEY_LAYOUT_IDS.every((id) => {
  const b = KEY_LAYOUTS[id];
  const codes = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftRight', ...BIND_ACTIONS.map((a) => b[a])];
  return codes.every((code) => BIND_ACTIONS.filter((a) => matchesBinding(b, a, code)).length <= 1);
}));

// ---------------------------------------------------------------------------
section('Değiştirme ve yer değiştirme');
{
  const r = assignBinding(DEFAULT_BINDINGS, 'ability', 'KeyY');
  check('boş tuş atanır', r.ok && r.bindings.ability === 'KeyY' && r.swapped === null && unique(r.bindings));
  check('varsayılan nesne değişmez', DEFAULT_BINDINGS.ability === 'KeyE');
}
{
  const r = assignBinding(DEFAULT_BINDINGS, 'ability', 'KeyQ');
  check('dolu tuşta ikisi yer değiştirir (E ↔ Q)', r.ok && r.bindings.ability === 'KeyQ' && r.bindings.dodge === 'KeyE'
    && r.swapped?.action === 'dodge' && r.swapped.code === 'KeyE' && unique(r.bindings));
}
{
  const r = assignBinding(DEFAULT_BINDINGS, 'sprint', 'KeyQ');
  // [one-speed] Koşu yok, Shift serbest: takla Shift'i alır.
  check('Shift başka eyleme geçebilir (Q ↔ Shift)', r.ok && r.bindings.dodge === 'ShiftLeft' && unique(r.bindings));
}
{
  const r = assignBinding(ARROW_BINDINGS, 'up', 'KeyZ', 'arrows');
  // Ok tuşu saldırıya geçemez, saldırı düzenindeki tuşa (Z) dönemez (yukarının oldu) → reddedilir.
  check('ok tuşu yürüme dışına geçmez', !r.ok || BIND_ACTIONS.every((a) => !r.bindings[a].startsWith('Arrow') || moveActions.includes(a as typeof moveActions[number])));
}
{
  const r = assignBinding(ARROW_BINDINGS, 'left', 'ArrowUp', 'arrows');
  check('iki yön yer değiştirir ve tek tuş iki yöne yürütmez', r.ok && r.bindings.left === 'ArrowUp' && r.bindings.up === 'ArrowLeft'
    && moveActions.filter((a) => matchesBinding(r.bindings, a, 'ArrowUp')).length === 1);
}
{
  // Rastgele 400 atama: atamalar hep benzersiz, hiçbir tuş iki eylemi yürütmez.
  let b: Bindings = DEFAULT_BINDINGS;
  const pool = ['KeyQ', 'KeyE', 'KeyR', 'KeyT', 'KeyZ', 'KeyX', 'KeyC', 'KeyF', 'KeyM', 'KeyI', 'KeyB', 'KeyG', 'Space', 'ShiftLeft',
    'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'KeyH', 'KeyJ', 'Escape', 'Digit2', 'KeyV', 'Tab', 'ControlLeft'];
  let ok = true;
  for (let i = 0; i < 400; i++) {
    const action = BIND_ACTIONS[Math.floor(Math.random() * BIND_ACTIONS.length)];
    const code = pool[Math.floor(Math.random() * pool.length)];
    const r = assignBinding(b, action, code);
    if (r.ok) b = r.bindings;
    if (hasDuplicates(b)) { ok = false; break; }
    for (const c of pool) if (BIND_ACTIONS.filter((a) => matchesBinding(b, a, c)).length > 1) ok = false;
    if (!ok) break;
  }
  check('400 rastgele atamada atamalar benzersiz kalır', ok);
}

// ---------------------------------------------------------------------------
section('Ayrılmış tuşlar');
for (const code of ['Escape', 'Enter', 'NumpadEnter', 'Digit1', 'Digit4', 'Numpad3', 'Tab', 'KeyV', 'ControlLeft', 'AltLeft', 'MetaLeft', 'F5']) {
  check(`${code} atanamaz`, rejectReason('ability', code) !== null && !assignBinding(DEFAULT_BINDINGS, 'ability', code).ok);
}
check('Digit5 atanabilir', rejectReason('ability', 'Digit5') === null);
check('Koşu yok: Shift başka eyleme atanabilir', rejectReason('dodge', 'ShiftLeft') === null);
check('ok tuşu yalnız yürümeye', rejectReason('attack', 'ArrowUp') !== null && rejectReason('up', 'ArrowUp') === null);
check('ShiftRight kayıtta ShiftLeft olur', (() => { const r = assignBinding(ARROW_BINDINGS, 'sprint', 'ShiftRight', 'arrows'); return r.ok && r.bindings.sprint === 'ShiftLeft'; })());

// ---------------------------------------------------------------------------
section('Kayıt doğrulama ve adlar');
check('bozuk kayıt varsayılana düşer', sameBindings(sanitizeBindings('xx'), DEFAULT_BINDINGS) && sameBindings(sanitizeBindings(null, 'arrows'), ARROW_BINDINGS));
check('çakışan kayıt düzenin varsayılanına düşer', sameBindings(sanitizeBindings({ ...DEFAULT_BINDINGS, ability: 'KeyQ' }), DEFAULT_BINDINGS));
check('ayrılmış tuşlu alan düzenin tuşuna döner', sanitizeBindings({ ...DEFAULT_BINDINGS, map: 'Escape' }).map === 'KeyM');
check('kapak adları Türkçe', keyLabel('Space') === 'Boşluk' && keyLabel('ShiftLeft') === 'Shift' && keyLabel('KeyE') === 'E'
  && keyLabel('ArrowUp') === '↑' && keyLabel('Digit7') === '7' && keyLabel('Tab') === 'Tab');
check('hareket adı', movementLabel(DEFAULT_BINDINGS) === 'WASD' && movementLabel(ARROW_BINDINGS) === '↑←↓→', movementLabel(ARROW_BINDINGS));
check('tuştan eylem', actionForCode(DEFAULT_BINDINGS, 'KeyQ') === 'dodge' && actionForCode(ARROW_BINDINGS, 'KeyW') === null);

// ---------------------------------------------------------------------------
section('Kayıt deposu (window yok)');
__resetKeybindStoreForTests();
let notified = 0;
const off = subscribeBindings(() => { notified++; });
check('başta WASD', getLayout() === 'wasd' && sameBindings(getBindings(), DEFAULT_BINDINGS) && !isCustomized());
const before = getBindings();
const r1 = assignKey('ability', 'KeyQ');
check('atama dinleyiciye haber verir, yeni nesne döner', r1.ok && notified === 1 && getBindings() !== before);
check('atama canlı: isBound', isBound('ability', 'KeyQ') && isBound('dodge', 'KeyE') && !isBound('ability', 'KeyE'));
check('değişen düzen "Özel"', isCustomized());
check('tuval kapakları güncellenir', liveKeyCaps().dodge === 'E');
resetBindings();
check('Varsayılana Dön WASD tuşlarını geri getirir', sameBindings(getBindings(), DEFAULT_BINDINGS) && !isCustomized() && liveKeyCaps().dodge === 'Q');
setLayout('arrows');
check('Yön Tuşları düzeni seçilir', getLayout() === 'arrows' && sameBindings(getBindings(), ARROW_BINDINGS) && liveKeyCaps().move === '↑←↓→');
assignKey('attack', 'KeyJ');
check('düzenin üstüne tek tek değişiklik', getBindings().attack === 'KeyJ' && isCustomized());
resetBindings();
check('Varsayılana Dön seçili düzene döner (Yön Tuşları)', sameBindings(getBindings(), ARROW_BINDINGS) && getLayout() === 'arrows');
const n = notified;
const r2 = assignKey('ability', 'Escape');
check('reddedilen atama hiçbir şeyi değiştirmez', !r2.ok && notified === n && sameBindings(getBindings(), ARROW_BINDINGS));
off();
__resetKeybindStoreForTests();

// ---------------------------------------------------------------------------
section('Oyun kolu [pad]');
{
  const fake = (axes: number[], ...on: number[]) => ({ axes, buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: on.includes(i) })) });
  const pad = new PadReader();
  const speed = (deg: number): number => {
    const a = (deg * Math.PI) / 180;
    pad.read(fake([Math.cos(a), Math.sin(a), 0, 0]));
    return Math.hypot(pad.dx, pad.dy);
  };
  const speeds = [0, 15, 30, 45, 60, 90, 135, 200, 300].map(speed);
  check('çubuk her yönde aynı hızda yürütür (çapraz yavaşlamaz)', speeds.every((v) => Math.abs(v - 1) < 1e-6), speeds.map((v) => v.toFixed(2)).join(' '));
  pad.read(fake([0.1, -0.12, 0.2, 0.1]));
  check('ölü bölge: titreyen çubuk yürütmez, nişan almaz', pad.dx === 0 && pad.dy === 0 && pad.aim === undefined && !pad.touched);
  pad.read(fake([0.3, 0, 0, 0]));
  check('ölü bölgeden çıkış yumuşak (sıçrama yok)', pad.dx > 0 && pad.dx < 0.25, pad.dx.toFixed(2));
  pad.read(fake([0, 0, 0, -1]));
  check('sağ çubuk yukarı: nişan -90°', pad.aim !== undefined && Math.abs(pad.aim + Math.PI / 2) < 1e-6);
  pad.read(null);
  pad.read(fake([0, 0, 0, 0], 4));
  const first = pad.pressed('dodge');
  pad.read(fake([0, 0, 0, 0], 4));
  check('basılı tutulan takla yinelenmez', first && !pad.pressed('dodge') && pad.held('dodge'));
  pad.read({ axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: false, value: i === 7 ? 0.6 : 0 })) });
  check('yarım basılan tetik saldırır', pad.held('attack'));
  pad.read(null);
  check('kol çıkınca her şey bırakılır', !pad.touched && !pad.held('attack'));
  pad.read(fake([1, 0, 0, 0], 9));
  pad.mute();
  const muted = !pad.held('pause') && pad.dx === 0;
  pad.read(fake([0, 0, 0, 0], 9));
  check('pencere açıkken susan kol, basılı düğmeyi yeniden basılmış saymaz', muted && !pad.pressed('pause') && pad.held('pause'));
  const used = (Object.keys(PAD) as PadAction[]).filter((a) => a !== 'confirm').flatMap((a) => [...PAD[a]]);
  check('her düğmenin tek işi var', new Set(used).size === used.length, `${used.length} düğme`);
}

finish('keybind');
