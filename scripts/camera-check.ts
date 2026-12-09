// Kamera çerçevesi ve kalite kademesi: tarayıcısız, saf sınıflar (Camera, QualityGovernor).
//
//   npm run check:camera
//
// Takım dövüşünde yakınlık (tek kişide değişmez), boss dövüşünde daha geniş açı,
// arkadaş etiketlerini sadeleştiren `partyFight`; kalite kademesinin yük altında
// ne zaman indiği. Kare süresinin kendisi tarayıcıda ölçülür: `npm run build:bench` +
// `npm run bench` (.claude/rules/rendering.md).
import { check, section, finish } from './lib/check';
import { Camera } from '../src/game/renderer/Camera';
import { QualityGovernor } from '../src/game/renderer/Quality';
import { InterpBuffer } from '../src/game/renderer/Interp';
import { ParticleSystem } from '../src/game/renderer/ParticleSystem';
import { LocalPredictor } from '../src/game/renderer/LocalPredict';
import { inputLog } from '../src/game/inputLog';
import { moveBody } from '../shared/movement';
import { DODGE_DURATION_TICKS, DODGE_SPEED_CURVE, DODGE_SPEED_MULT, PLAYER_BODY_RADIUS, PLAYER_HITSTOP_TICKS, PLAYER_KNOCKBACK, PLAYER_SPEED, TICK_MS } from '../shared/constants';
import { bodyHitsWall } from '../shared/movement';
import { CLASS_STATS } from '../shared/types';
import type { TileType } from '../shared/types';
import type { PredictedHero } from '../src/game/renderer/LocalPredict';

/** Masaüstü mantıksal kare (1440×900 → 432×270) ve taban yakınlık. */
const W = 432;
const H = 270;
const BASE = 1.12;

type Pt = [number, number];
function settle(opts: { mates: Pt[]; threat: number; boss?: Pt; arena?: boolean; phone?: boolean; explore?: number }): Camera {
  const cam = new Camera(W, H);
  cam.setBaseZoom(opts.phone ? 1.06 : BASE);
  if (opts.explore) cam.setExploreMult(opts.explore);
  // GameRenderer: phones take ~half the party pull-back (PHONE_PARTY_STRENGTH).
  if (opts.phone) cam.setPartyStrength(0.55);
  cam.setBounds(120, 120);
  for (let i = 0; i < 400; i++) {
    cam.clearFrame();
    cam.follow({ x: 60, y: 60 });
    for (const [x, y] of opts.mates) cam.addFramePoint(x, y);
    if (opts.boss) cam.setBossPoint(opts.boss[0], opts.boss[1], opts.boss[1] - 3);
    cam.setArena(opts.arena ? 50 : 0, opts.arena ? 50 : 0, opts.arena ? 22 : 0, opts.arena ? 18 : 0);
    cam.setThreat(opts.threat);
    cam.update(1 / 60);
  }
  return cam;
}
const near = (a: number, b: number, tol: number): boolean => Math.abs(a - b) <= tol;
const party: Pt[] = [[57, 59], [63, 59], [60, 63]];

// ---------------------------------------------------------------------------
section('Takım dövüşünde kamera ([camera-party])');
{
  const solo = settle({ mates: [], threat: 3 });
  check('tek kişi dövüşte eskisi gibi (taban × 0,93)', near(solo.zoom, BASE * 0.93, 0.01), solo.zoom.toFixed(3));
  check('tek kişide arkadaş sadeleştirmesi yok', solo.partyFight === 0);
  const four = settle({ mates: party, threat: 3 });
  check('dört kişi dövüşte ~0,80', near(four.zoom, 0.8, 0.03), four.zoom.toFixed(3));
  check('dört kişi dövüşte arkadaş etiketleri sadeleşir', four.partyFight > 0.9, four.partyFight.toFixed(2));
  const two = settle({ mates: [[63, 60]], threat: 3 });
  check('iki kişi tek kişiyle dört kişinin arasında', two.zoom < solo.zoom - 0.02 && two.zoom > four.zoom + 0.05, two.zoom.toFixed(3));
  const knot = settle({ mates: [[61, 60], [60, 61], [61, 61]], threat: 3 });
  check('sıkı yumak dağınık takımdan az açılır', knot.zoom > four.zoom + 0.02, `${knot.zoom.toFixed(3)} > ${four.zoom.toFixed(3)}`);
  const boss = settle({ mates: party, threat: 3, boss: [60, 55] });
  check('dört kişi boss dövüşünde ~0,75', near(boss.zoom, 0.75, 0.03), boss.zoom.toFixed(3));
  const arena = settle({ mates: party, threat: 3, boss: [60, 55], arena: true });
  check('sığan arenada boss dövüşü arenayı çerçeveler (takım açısından yakın, tabandan uzak)', arena.zoom > boss.zoom + 0.03 && arena.zoom <= BASE + 0.001, arena.zoom.toFixed(3));
  const phone = settle({ mates: party, threat: 3, phone: true });
  check('yatay telefonda dört kişi dövüşte ~0,86 (yarım açılma)', near(phone.zoom, 0.86, 0.03), phone.zoom.toFixed(3));
  const explore = settle({ mates: party, threat: 0 });
  check('keşifte takım yakınlığı değişmez', near(explore.zoom, BASE, 0.01) && explore.partyFight === 0, explore.zoom.toFixed(3));
  // [camera-focus] The calm view sits a step closer; the fight pulls back exactly as before.
  const calm = settle({ mates: [], threat: 0, explore: 1.08 });
  check('keşifte görüntü bir adım yakın (×1,08)', near(calm.zoom, BASE * 1.08, 0.01), calm.zoom.toFixed(3));
  const calmFight = settle({ mates: [], threat: 3, explore: 1.08 });
  check('yakın keşif dövüş yakınlığını değiştirmez', near(calmFight.zoom, BASE * 0.93, 0.01), calmFight.zoom.toFixed(3));
}

// ---------------------------------------------------------------------------
section('Telefonda güvenli bant: üst HUD ile dokunma kontrolleri arası ([camera-safe])');
{
  const T = 16;
  type Opts = {
    w: number; h: number; base: number; mates: Pt[]; threat: number;
    cols: number[]; touch?: [number, number, number, number]; tagPad?: number;
    boss?: Pt; arena?: [number, number, number, number]; bar?: [number, number]; party?: number;
  };
  const run = (o: Opts): Camera => {
    const cam = new Camera(o.w, o.h);
    cam.setBaseZoom(o.base);
    if (o.party !== undefined) cam.setPartyStrength(o.party);
    cam.setBounds(120, 120);
    const c = o.cols;
    cam.setHudColumns(c[0], c[1], c[2], c[3], c[4], c[5], c[6], c[7], c[8]);
    if (o.touch) cam.setTouchZone(o.touch[0], o.touch[1], o.touch[2], o.touch[3]);
    if (o.tagPad) cam.setTagPad(o.tagPad);
    if (o.bar) cam.setBottomBar(o.bar[0], o.bar[1]);
    for (let i = 0; i < 400; i++) {
      cam.clearFrame();
      cam.follow({ x: 60, y: 60 });
      for (const [x, y] of o.mates) cam.addFramePoint(x, y);
      if (o.boss) cam.setBossPoint(o.boss[0], o.boss[1], o.boss[1] - 3);
      if (o.arena) cam.setArena(o.arena[0], o.arena[1], o.arena[2], o.arena[3]); else cam.setArena(0, 0, 0, 0);
      cam.setThreat(o.threat);
      cam.update(1 / 60);
    }
    return cam;
  };
  // Screen share (0..1 of the view height) of a world y in tiles.
  const sy = (cam: Camera, h: number, ty: number): number => cam.screenY(ty * T) / h;
  // The local hero's drawn top (name pill) and feet, as screen shares.
  const heroTop = (cam: Camera, h: number, pad: number): number => sy(cam, h, 60 - 2.3) - pad;
  const heroFeet = (cam: Camera, h: number): number => sy(cam, h, 60 + 1.4);

  // iPhone 13 upright: 390×664 CSS → 240×409 logical. HUD left column to 30 %, right to 28 %;
  // joystick right edge 38 %, top 75 %; the arc from 52 %, top 69 %.
  const PW = 240, PH = 409;
  const pCols = [0, 0.57, 0.3, 0, 0, 0, 0.58, 1, 0.28];
  const pTouch: [number, number, number, number] = [0.38, 0.75, 0.52, 0.69];
  const pPad = 14 / 664;
  const pParty: Pt[] = [[59, 61], [61, 62], [60, 63]];
  const port = run({ w: PW, h: PH, base: 1.1, party: 0.55, mates: pParty, threat: 3, cols: pCols, touch: pTouch, tagPad: pPad });
  const pTop = heroTop(port, PH, pPad), pFeet = heroFeet(port, PH);
  check('dikte yerel kahramanın ad etiketi üst HUD bandının altında', pTop >= 0.3 - 0.005, `${pTop.toFixed(3)} ≥ 0.30`);
  check('dikte yerel kahraman düğme yayının üstünde', pFeet <= 0.69 + 0.005, `${pFeet.toFixed(3)} ≤ 0.69`);
  let pLow = 0;
  for (const [, y] of pParty) pLow = Math.max(pLow, sy(port, PH, y + 1.4));
  check('dikte takımın ayakları dokunma kontrollerinin üstünde', pLow <= 0.69 + 0.01, `${pLow.toFixed(3)} ≤ 0.69`);

  // iPhone 13 sideways: 844×390 CSS → 519×240 logical. Centre column (floor title + team chip) to 27 %;
  // joystick to 20 % / top 52 %, arc from 72 % / top 36 %.
  const LW = 519, LH = 240;
  const lCols = [0, 0.3, 0.5, 0.31, 0.57, 0.27, 0.64, 1, 0.34];
  const lTouch: [number, number, number, number] = [0.2, 0.52, 0.72, 0.36];
  const lPad = 14 / 390;
  const land = run({ w: LW, h: LH, base: 1.06, party: 0.55, mates: [[57, 59], [63, 59], [60, 63]], threat: 3, cols: lCols, touch: lTouch, tagPad: lPad });
  const lTop = heroTop(land, LH, lPad);
  check('yatayda yerel kahramanın ad etiketi orta sütunun (takım çipi dahil) altında', lTop >= 0.27 - 0.005, `${lTop.toFixed(3)} ≥ 0.27`);
  check('yatayda yerel kahramanın ayağı ekranın içinde', heroFeet(land, LH) <= 0.97, heroFeet(land, LH).toFixed(3));
  // Party above the hero, near the top: the hero still wins (never under the band).
  const landUp = run({ w: LW, h: LH, base: 1.06, party: 0.55, mates: [[60, 55], [61, 55]], threat: 3, cols: lCols, touch: lTouch, tagPad: lPad });
  const luTop = heroTop(landUp, LH, lPad);
  check('yatayda takım yukarıdayken de yerel kahraman bandın altında', luTop >= 0.27 - 0.005, luTop.toFixed(3));
}

// ---------------------------------------------------------------------------
section('Boss fazında arena çerçevesi ([camera-arena])');
{
  const T = 16;
  // Desktop 432×270, Dorvan-sized arena (11×10 tiles), boss bar + phase card to 22 %, ability bar 11 %.
  const cam = new Camera(W, H);
  cam.setBaseZoom(BASE);
  cam.setBounds(120, 120);
  cam.setHudColumns(0, 0.22, 0.3, 0.28, 0.72, 0.22, 0.86, 1, 0.14);
  cam.setBottomBar(0.107, 0.18);
  const ax = 55, ay = 54, aw = 11, ah = 10;
  for (let i = 0; i < 400; i++) {
    cam.clearFrame();
    cam.follow({ x: 58, y: 61 });
    for (const [x, y] of [[59, 61], [61, 62], [63, 61]] as Pt[]) cam.addFramePoint(x, y);
    cam.setBossPoint(60.5, 57.5, 54);
    cam.setArena(ax, ay, aw, ah);
    cam.setThreat(3);
    cam.update(1 / 60);
  }
  const l = cam.screenX(ax * T) / W, r = cam.screenX((ax + aw) * T) / W;
  const t = cam.screenY(ay * T) / H, b = cam.screenY((ay + ah) * T) / H;
  check('arena duvarları ekranda (sol/sağ)', l >= 0 && r <= 1, `${l.toFixed(2)}..${r.toFixed(2)}`);
  check('arena üst bant ile aksiyon çubuğu arasında', t >= 0.2 && b <= 0.9, `${t.toFixed(2)}..${b.toFixed(2)}`);
  const mid = (l + r) / 2;
  check('arena yatayda ortada (koridor yarım ekranı kaplamaz)', Math.abs(mid - 0.5) < 0.03, mid.toFixed(3));
  check('arena serbest bandın yüksekliğini doldurur (eskiden ~0,75 yakınlıkta küçük kalıyordu)', b - t > 0.5, (b - t).toFixed(2));
  // A big arena that does not fit keeps the party framing (no zoom-in beyond it).
  const big = new Camera(W, H);
  big.setBaseZoom(BASE);
  big.setBounds(120, 120);
  big.setBottomBar(0.107, 0.18);
  for (let i = 0; i < 400; i++) {
    big.clearFrame();
    big.follow({ x: 60, y: 60 });
    for (const [x, y] of party) big.addFramePoint(x, y);
    big.setBossPoint(60, 55, 52);
    big.setArena(40, 40, 40, 36);
    big.setThreat(3);
    big.update(1 / 60);
  }
  check('büyük arenada takım çerçevesi kalır (~0,75)', near(big.zoom, 0.75, 0.04), big.zoom.toFixed(3));

  // The hero steps out of the arena into the doorway / corridor beside it during the boss phase:
  // the arena stays framed (the renderer sends it only while the hero is inside).
  const door = (bossPhase: boolean): number => {
    const c = new Camera(W, H);
    c.setBaseZoom(BASE);
    c.setBounds(120, 120);
    c.setBottomBar(0.107, 0.18);
    if (bossPhase) c.enterBossRoom();
    for (let i = 0; i < 400; i++) {
      const inside = i < 200;
      c.clearFrame();
      c.follow(inside ? { x: 56, y: 58 } : { x: 53, y: 58 });
      c.setBossPoint(60.5, 57.5, 54);
      if (inside) c.setArena(ax, ay, aw, ah); else c.setArena(0, 0, 0, 0);
      c.setThreat(3);
      c.update(1 / 60);
    }
    return c.screenX((ax + aw / 2) * T) / W;
  };
  const kept = door(true), lost = door(false);
  check('boss fazında kapıya çıkınca arena çerçevede kalır (koridora kaymaz)', kept < lost - 0.05 && kept < 0.7, `${kept.toFixed(2)} < ${lost.toFixed(2)}`);
}

// ---------------------------------------------------------------------------
section('Kalite kademesi yük altında iner (Quality.ts)');
{
  const feed = (g: QualityGovernor, gap: number, ms: number, t0: number): number => {
    let t = t0;
    for (let i = 0; t < t0 + ms; i++) { t += gap; if (g.sample(4, gap, 16.7, t)) return t - t0; }
    return -1;
  };
  const severe = new QualityGovernor('high');
  const tSevere = feed(severe, 30, 4000, 0);
  check('1,8× geç karede tek pencerede iner', severe.tier === 'medium' && tSevere > 0 && tSevere < 2300, `${tSevere} ms`);
  const bad = new QualityGovernor('high');
  const tBad = feed(bad, 22, 5000, 0);
  check('1,3× geç karede iki pencerede iner', bad.tier === 'medium' && tBad > 1500 && tBad < 3300, `${tBad} ms`);
  const fine = new QualityGovernor('high');
  feed(fine, 16.7, 8000, 0);
  check('yük yokken kademe yerinde kalır', fine.tier === 'high');
  const locked = new QualityGovernor('high');
  locked.lock('high');
  feed(locked, 40, 4000, 0);
  check('kilitli kademe inmez (bench, duraklatma menüsü)', locked.tier === 'high');
  // [low-floor] Still struggling at the bottom tier: one more step (1× frame on dense phones), then back.
  const floor = new QualityGovernor('low');
  let tf = 0;
  for (let i = 0; i < 4000 / 30; i++) { tf += 30; floor.sample(4, 30, 16.7, tf); }
  const dropped = floor.lowFloor && floor.tier === 'low';
  for (let i = 0; i < 9000 / 16.7; i++) { tf += 16.7; floor.sample(1, 16.7, 16.7, tf); }
  check('en düşük kademede zorlanınca kare 1×e iner, sakinleşince geri döner [low-floor]', dropped && !floor.lowFloor && floor.tier === 'low', `${dropped} ${floor.lowFloor} ${floor.tier}`);
  // [slow-device] A 3-4 fps device: every gap is over the hitch bar, but a run of them is the frame rate.
  const crawl = new QualityGovernor('medium');
  const tCrawl = feed(crawl, 300, 12000, 0);
  const crawlFloor = new QualityGovernor('low');
  let tc = 0;
  for (let i = 0; i < 12000 / 300 && !crawlFloor.lowFloor; i++) { tc += 300; crawlFloor.sample(30, 300, 33.3, tc); }
  check('3 fps cihazda kademe ve en dip basamak birkaç saniyede iner (uzun kareler takılma sayılmaz) [slow-device]',
    crawl.tier === 'low' && tCrawl > 0 && tCrawl < 4000 && crawlFloor.lowFloor && tc < 5000, `${tCrawl} ms, dip ${tc} ms`);
  const hitchy = new QualityGovernor('high');
  let th = 0;
  for (let i = 0; i < 6000 / 16.7; i++) { th += i % 40 === 0 ? 400 : 16.7; hitchy.sample(4, i % 40 === 0 ? 400 : 16.7, 16.7, th); }
  check('tek tük takılma (GC, pişirme) kademeyi indirmez', hitchy.tier === 'high');
}

// [smooth] Snapshot interpolation (renderer/Interp.ts): 20 Hz server steps,
// 60 Hz frames with ±8 ms arrival jitter → the drawn hero moves at a constant
// speed (the old per-frame exponential surged and settled every tick, ±80%).
section('Varlık ara değerlemesi sabit hızlı (Interp.ts)');
{
  const run = (frameMs: number, jitter: number) => {
    const b = new InterpBuffer();
    let now = 1000, tick = 100, x = 0, nextArr = now;
    const xs: number[] = [];
    for (let f = 0; f < Math.max(240, 4000 / frameMs); f++) {
      now += frameMs;
      while (now >= nextArr) {
        tick++; x += 0.25; // 5 karo/sn
        b.beginSnapshot(tick, nextArr);
        b.push('a', tick, x, 0, 'right');
        nextArr += 50 + (Math.random() * 2 - 1) * jitter;
      }
      b.advance(frameMs, now);
      b.sample('a');
      xs.push(b.out.x);
    }
    const v: number[] = [];
    for (let i = Math.ceil(1000 / frameMs); i < xs.length; i++) v.push((xs[i] - xs[i - 1]) / frameMs * 1000);
    const mean = v.reduce((s, a) => s + a, 0) / v.length;
    const sd = Math.sqrt(v.reduce((s, a) => s + (a - mean) ** 2, 0) / v.length);
    return { mean, cv: sd / mean, delay: b.delayMs };
  };
  const a = run(16.67, 8);
  check('60 Hz, ±8 ms titreme: hız sabit (sapma < %6)', a.cv < 0.06 && Math.abs(a.mean - 5) < 0.3, `${a.mean.toFixed(2)} karo/sn, sapma %${(a.cv * 100).toFixed(1)}, gecikme ${a.delay.toFixed(0)} ms`);
  const c = run(6.94, 4);
  check('144 Hz: hız sabit', c.cv < 0.06, `sapma %${(c.cv * 100).toFixed(1)}`);
  const d = run(4.17, 4);
  check('240 Hz: hız sabit', d.cv < 0.06 && Math.abs(d.mean - 5) < 0.3, `${d.mean.toFixed(2)} karo/sn, sapma %${(d.cv * 100).toFixed(1)}`);
  const e = run(33.3, 8);
  check('30 Hz: hız sabit', e.cv < 0.06 && Math.abs(e.mean - 5) < 0.3, `${e.mean.toFixed(2)} karo/sn, sapma %${(e.cv * 100).toFixed(1)}`);
  check('gecikme bir tick ile 160 ms arasında', a.delay >= 50 && a.delay <= 160, `${a.delay.toFixed(0)} ms`);
  // A jump of more than three tiles in one tick (floor, revive) is drawn at once.
  const b = new InterpBuffer();
  b.beginSnapshot(10, 0); b.push('a', 10, 0, 0, 'down');
  b.beginSnapshot(11, 50); b.push('a', 11, 20, 0, 'down');
  b.advance(16, 60); b.sample('a');
  check('ışınlanma kaydırılmadan çizilir', b.out.x === 20, `x ${b.out.x}`);
  // Facing follows the drawn path: the tick that turns the hero lands when the body gets there.
  const f = new InterpBuffer();
  let t = 0;
  for (let k = 0; k < 6; k++) { f.beginSnapshot(k, t); f.push('a', k, k * 0.25, 0, k < 5 ? 'right' : 'left'); t += 50; }
  f.advance(1, t - 50); f.sample('a');
  check('yön, çizilen konumla birlikte döner (bir tick erken değil)', f.out.facing === 'right', f.out.facing);
}

// [predict] Local hero prediction against a simulated 20 Hz server: inputs go
// out every ~45 ms, reach the server 40 ms later, snapshots come back 40 ms
// after the tick. The drawn hero must start on the press, never jump, and stop
// without sliding back.
{
  section('Yerel kahraman tahmini');
  const N = 40;
  const tiles: TileType[][] = [];
  for (let y = 0; y < N; y++) { const row: TileType[] = []; for (let x = 0; x < N; x++) row.push(x === 0 || y === 0 || x === N - 1 || y === N - 1 ? 'wall' : 'floor'); tiles.push(row); }
  const UNIT = CLASS_STATS.warrior.speed * PLAYER_SPEED; // tiles/s, what the predictor starts from
  // [fps] The same walk at 60, 144 and 240 Hz: prediction must not depend on the display.
  for (const hz of [60, 144, 240]) {
  const FRAME = 1000 / hz;
  let firstWorst = 0, stepWorst = 0, backWorst = 0, restWorst = 0;
  for (const phase of [0, 9, 21, 33, 46]) {
    const LAT = 40;
    inputLog.reset();
    const pred = new LocalPredictor();
    const srv = { x: 10.5, y: 20.5 };
    const sent: { t: number; seq: number; dx: number }[] = [];
    const snaps: { at: number; tick: number; x: number; y: number; seq: number; vx: number }[] = [];
    let appliedSeq = -1, appliedDx = 0, tick = 0, lastSend = -1e9, lastDx = 0;
    const p: PredictedHero = {
      id: 'me', class: 'warrior', alive: true, dodging: false, stunTicks: 0, knockbackTicks: 0, hitStopTicks: 0,
      sprinting: false, position: { x: srv.x, y: srv.y }, velocity: { x: 0, y: 0 }, inputSeq: -1,
      dodgeCooldownTicks: 0, mana: 100, facing: 'right',
    };
    let shown = 0, have = false, cur = -1, maxStep = 0, back = 0, firstMoveAt = -1;
    const pressAt = 1000 + phase, releaseAt = 2200 + phase * 1.7;
    let restX = 0;
    for (let t = 0; t < 4800; t += FRAME) {
      const dx = t >= pressAt && t < releaseAt ? 1 : 0;
      // client sends (steer immediately, else every 45 ms)
      if ((dx !== lastDx && t - lastSend >= 16) || t - lastSend >= 45) {
        const seq = inputLog.nextSeq();
        inputLog.record(seq, dx, 0, false, t);
        sent.push({ t, seq, dx }); lastSend = t; lastDx = dx;
      }
      // server ticks
      while ((tick + 1) * TICK_MS <= t) {
        tick++;
        const tt = tick * TICK_MS;
        for (const s of sent) if (s.t + LAT <= tt && s.seq > appliedSeq) { appliedSeq = s.seq; appliedDx = s.dx; }
        if (appliedDx !== 0) moveBody(tiles, srv, appliedDx, 0, UNIT / 20, PLAYER_BODY_RADIUS);
        snaps.push({ at: tt + LAT, tick, x: srv.x, y: srv.y, seq: appliedSeq, vx: appliedDx * UNIT / 20 });
      }
      while (cur + 1 < snaps.length && snaps[cur + 1].at <= t) cur++;
      if (cur < 0) continue;
      const s = snaps[cur];
      p.position.x = s.x; p.position.y = s.y; p.velocity.x = s.vx; p.inputSeq = s.seq;
      if (!pred.update(p, s.tick, tiles, s.at, t, FRAME)) continue;
      const x = pred.out.x;
      if (have) {
        const step = x - shown;
        if (Math.abs(step) > maxStep) maxStep = Math.abs(step);
        if (t > releaseAt && -step * hz > back) back = -step * hz;
        if (firstMoveAt < 0 && t >= pressAt && step > 1e-3) firstMoveAt = t;
      }
      shown = x; have = true; restX = srv.x;
    }

    firstWorst = Math.max(firstWorst, firstMoveAt < 0 ? 1e9 : firstMoveAt - pressAt);
    stepWorst = Math.max(stepWorst, maxStep);
    backWorst = Math.max(backWorst, back);
    restWorst = Math.max(restWorst, Math.abs(shown - restX));
  }
  const nominal = UNIT / hz;
  const at = hz === 60 ? '' : ` (${hz} Hz)`;
  check('tuşa basıldığı karede yürür (sunucuyu beklemez)' + at, firstWorst < 40, `${firstWorst.toFixed(0)} ms`);
  check('hiçbir karede sıçramaz (adım ≤ 1,35 × yürüyüş)' + at, stepWorst <= nominal * 1.35, `en büyük ${(stepWorst / nominal).toFixed(2)}×`);
  // The server walks whole ticks, so a stop can land up to a tick short: that
  // is absorbed as a slow creep, never a visible slide back.
  check('dururken geri kaymaz (geri hız ≤ 0,35 karo/sn)' + at, backWorst <= 0.35, `${backWorst.toFixed(2)} karo/sn`);
  check('sonunda sunucunun konumunda durur' + at, restWorst < 0.01, `fark ${restWorst.toFixed(3)}`);
  }
}

// [predict-kb] Hit while walking: the server freezes the hero (PLAYER_HITSTOP_TICKS) and pushes it for 5 ticks
// while the walk goes on. The prediction carries the push (it used to stop and take it as 20 Hz jumps: "takılıyor
// sonra ışınlanıyor"), so the correction stays small.
{
  section('Vuruşla itilme tahmini');
  const N = 40;
  const tiles: TileType[][] = [];
  for (let y = 0; y < N; y++) { const row: TileType[] = []; for (let x = 0; x < N; x++) row.push(x === 0 || y === 0 || x === N - 1 || y === N - 1 ? 'wall' : 'floor'); tiles.push(row); }
  const UNIT = CLASS_STATS.warrior.speed * PLAYER_SPEED;
  const FRAME = 1000 / 60, LAT = 40;
  let worstOff = 0;
  for (const phase of [0, 13, 27, 41]) {
    inputLog.reset();
    const pred = new LocalPredictor();
    const srv = { x: 10.5, y: 20.5 };
    const sent: { t: number; seq: number }[] = [];
    const snaps: { at: number; tick: number; x: number; y: number; seq: number; vx: number; kvx: number; kvy: number; kt: number; hs: number }[] = [];
    let appliedSeq = -1, tick = 0, lastSend = -1e9, hs = 0, kt = 0, kvx = 0, kvy = 0;
    const p: PredictedHero = {
      id: 'me', class: 'warrior', alive: true, dodging: false, stunTicks: 0, knockbackTicks: 0, hitStopTicks: 0,
      sprinting: false, position: { x: srv.x, y: srv.y }, velocity: { x: 0, y: 0 }, inputSeq: -1,
      dodgeCooldownTicks: 0, mana: 100, facing: 'right', knockbackVx: 0, knockbackVy: 0,
    };
    let cur = -1;
    const hitTick = 30 + (phase % 3);
    for (let t = 0; t < 3200; t += FRAME) {
      if (t - lastSend >= 45) { const seq = inputLog.nextSeq(); inputLog.record(seq, 1, 0, false, t); sent.push({ t, seq }); lastSend = t; }
      while ((tick + 1) * TICK_MS <= t) {
        tick++;
        const tt = tick * TICK_MS;
        for (const s of sent) if (s.t + LAT <= tt && s.seq > appliedSeq) appliedSeq = s.seq;
        let vx = 0;
        if (hs > 0) hs--;
        else {
          if (kt > 0) {
            kt--;
            const nx = srv.x + kvx / 20; if (!bodyHitsWall(tiles, nx, srv.y, PLAYER_BODY_RADIUS)) srv.x = nx; else kvx = 0;
            const ny = srv.y + kvy / 20; if (!bodyHitsWall(tiles, srv.x, ny, PLAYER_BODY_RADIUS)) srv.y = ny; else kvy = 0;
            kvx *= PLAYER_KNOCKBACK.decay; kvy *= PLAYER_KNOCKBACK.decay;
            if (Math.abs(kvx) < PLAYER_KNOCKBACK.min) kvx = 0;
            if (Math.abs(kvy) < PLAYER_KNOCKBACK.min) kvy = 0;
            if (kt === 0) { kvx = 0; kvy = 0; }
          }
          if (appliedSeq >= 0) { moveBody(tiles, srv, 1, 0, UNIT / 20, PLAYER_BODY_RADIUS); vx = UNIT / 20; }
        }
        // A monster in front hits: freeze, then a push back and to the side.
        if (tick === hitTick) { hs = PLAYER_HITSTOP_TICKS.normal; kvx = -2.4; kvy = 1.8; kt = 5; }
        snaps.push({ at: tt + LAT, tick, x: srv.x, y: srv.y, seq: appliedSeq, vx, kvx, kvy, kt, hs });
      }
      while (cur + 1 < snaps.length && snaps[cur + 1].at <= t) cur++;
      if (cur < 0) continue;
      const s = snaps[cur];
      p.position.x = s.x; p.position.y = s.y; p.velocity.x = s.vx; p.inputSeq = s.seq;
      p.knockbackVx = s.kvx; p.knockbackVy = s.kvy; p.knockbackTicks = s.kt; p.hitStopTicks = s.hs;
      if (!pred.update(p, s.tick, tiles, s.at, t, FRAME)) continue;
      const pr = pred as unknown as { offX: number; offY: number };
      if (t > 1200) worstOff = Math.max(worstOff, Math.hypot(pr.offX, pr.offY));
    }
  }
  // The hit itself is known only when its snapshot lands (~1 round trip late): ~0.3 tile of it is unavoidable.
  // Before the push and the freeze were predicted: 0.48.
  check('itilen kahramanın düzeltmesi küçük (≤ 0,36 karo)', worstOff <= 0.36, `en büyük ${worstOff.toFixed(2)} karo`);
}

// [dash-glide] A server dash (Gölge Adımı, 3,6 karo) glides over ~120 ms instead of
// jumping in one frame; a real teleport (floor change, 10 karo) is still taken at once.
{
  const N = 40;
  const tiles: TileType[][] = [];
  for (let y = 0; y < N; y++) { const row: TileType[] = []; for (let x = 0; x < N; x++) row.push(x === 0 || y === 0 || x === N - 1 || y === N - 1 ? 'wall' : 'floor'); tiles.push(row); }
  const run = (jump: number): { maxStep: number; settleMs: number } => {
    inputLog.reset();
    const pred = new LocalPredictor();
    const p: PredictedHero = {
      id: 'me', class: 'rogue', alive: true, dodging: false, stunTicks: 0, knockbackTicks: 0, hitStopTicks: 0,
      sprinting: false, position: { x: 10.5, y: 20.5 }, velocity: { x: 0, y: 0 }, inputSeq: 0,
      dodgeCooldownTicks: 0, mana: 100, facing: 'right',
    };
    inputLog.record(inputLog.nextSeq(), 0, 0, false, 0);
    let shown = -1, maxStep = 0, settleMs = -1, tick = 0;
    const jumpAt = 600;
    for (let t = 0; t < 1400; t += 1000 / 60) {
      while ((tick + 1) * TICK_MS <= t) tick++;
      p.position.x = t >= jumpAt ? 10.5 + jump : 10.5;
      if (!pred.update(p, tick, tiles, tick * TICK_MS, t, 1000 / 60)) continue;
      const x = pred.out.x;
      if (shown >= 0 && Math.abs(x - shown) > maxStep) maxStep = Math.abs(x - shown);
      if (t >= jumpAt && settleMs < 0 && Math.abs(x - (10.5 + jump)) < 0.02) settleMs = t - jumpAt;
      shown = x;
    }
    return { maxStep, settleMs };
  };
  const dash = run(3.6);
  check('Gölge Adımı kayar, tek karede atlamaz (kare adımı ≤ %40)', dash.maxStep <= 3.6 * 0.4, `en büyük adım ${dash.maxStep.toFixed(2)} karo`);
  check('kayış ~0,2 sn içinde hedefte biter', dash.settleMs >= 0 && dash.settleMs <= 200, `${dash.settleMs.toFixed(0)} ms`);
  const tp = run(10);
  check('gerçek ışınlanma (10 karo) anında kabul edilir', tp.maxStep >= 9.9, `adım ${tp.maxStep.toFixed(2)}`);

  // [lunge-glide] Standing still, the finisher's step (0.5 karo) arrives in the swing tick's snapshot:
  // it glides in quickly instead of creeping on the standing spring (~1 s); a non-swing jump still springs.
  const lungeRun = (swing: boolean): number => {
    inputLog.reset();
    const pred = new LocalPredictor();
    const p: PredictedHero = {
      id: 'me', class: 'warrior', alive: true, dodging: false, stunTicks: 0, knockbackTicks: 0, hitStopTicks: 0,
      sprinting: false, position: { x: 10.5, y: 20.5 }, velocity: { x: 0, y: 0 }, inputSeq: 0,
      dodgeCooldownTicks: 0, mana: 100, facing: 'right', lastAttackTime: -1,
    };
    inputLog.record(inputLog.nextSeq(), 0, 0, false, 0);
    let tick = 0, settle = -1;
    const at = 600;
    for (let t = 0; t < 2000; t += 1000 / 60) {
      while ((tick + 1) * TICK_MS <= t) tick++;
      if (t >= at && p.position.x === 10.5) { p.position.x = 11; if (swing) p.lastAttackTime = tick; }
      if (!pred.update(p, tick, tiles, tick * TICK_MS, t, 1000 / 60)) continue;
      if (t >= at && settle < 0 && Math.abs(pred.out.x - 11) < 0.03) settle = t - at;
    }
    return settle;
  };
  const lg = lungeRun(true), sp = lungeRun(false);
  check('Bitiriş atılması dururken çabuk kayar (≤ 0,2 sn)', lg >= 0 && lg <= 200, `${lg.toFixed(0)} ms (saldırısız aynı sıçrama ${sp.toFixed(0)} ms)`);
}

// [predict] The roll (Q): pressed while standing, the server rolls on the tick
// that takes the input, with the shared speed curve. The drawn hero must roll on
// the press, never jump, and end where the server ends.
{
  section('Yerel takla tahmini');
  const N = 40;
  const tiles: TileType[][] = [];
  for (let y = 0; y < N; y++) { const row: TileType[] = []; for (let x = 0; x < N; x++) row.push(x === 0 || y === 0 || x === N - 1 || y === N - 1 ? 'wall' : 'floor'); tiles.push(row); }
  const UNIT = CLASS_STATS.warrior.speed * PLAYER_SPEED;
  let firstWorst = 0, stepWorst = 0, restWorst = 0, poseLate = 0, refusedRest = 0;
  for (const [phase, refuse] of [[0, false], [13, false], [27, false], [41, false], [7, true]] as const) {
    const LAT = 40;
    inputLog.reset();
    const pred = new LocalPredictor();
    const srv = { x: 10.5, y: 20.5 };
    const sent: { t: number; seq: number; dodge: boolean }[] = [];
    const snaps: { at: number; tick: number; x: number; seq: number; vx: number; dodging: boolean }[] = [];
    let appliedSeq = -1, tick = 0, lastSend = -1e9, pendingDodge = false, dodgeTicks = 0;
    const p: PredictedHero = {
      id: 'me', class: 'warrior', alive: true, dodging: false, stunTicks: 0, knockbackTicks: 0, hitStopTicks: 0,
      sprinting: false, position: { x: srv.x, y: srv.y }, velocity: { x: 0, y: 0 }, inputSeq: -1,
      dodgeCooldownTicks: 0, mana: 100, facing: 'right',
    };
    let shown = 0, have = false, cur = -1, maxStep = 0, firstMoveAt = -1, poseAt = -1;
    const pressAt = 1000 + phase;
    let pressed = false;
    for (let t = 0; t < 3000; t += 1000 / 60) {
      const roll = !pressed && t >= pressAt;
      if (roll || t - lastSend >= 45) {
        const seq = inputLog.nextSeq();
        inputLog.record(seq, 0, 0, false, t, roll);
        sent.push({ t, seq, dodge: roll }); lastSend = t;
        if (roll) pressed = true;
      }
      while ((tick + 1) * TICK_MS <= t) {
        tick++;
        const tt = tick * TICK_MS;
        for (const q of sent) if (q.t + LAT <= tt && q.seq > appliedSeq) { appliedSeq = q.seq; if (q.dodge) pendingDodge = true; }
        let vx = 0;
        // The server refuses the roll in one run (cooldown the client could not see).
        if (pendingDodge && dodgeTicks <= 0 && !refuse) dodgeTicks = DODGE_DURATION_TICKS;
        pendingDodge = false;
        if (dodgeTicks > 0) {
          dodgeTicks--;
          if (dodgeTicks > 0) {
            vx = UNIT * DODGE_SPEED_MULT * (DODGE_SPEED_CURVE[DODGE_DURATION_TICKS - 1 - dodgeTicks] ?? 1) / 20;
            moveBody(tiles, srv, 1, 0, vx, PLAYER_BODY_RADIUS);
          }
        }
        snaps.push({ at: tt + LAT, tick, x: srv.x, seq: appliedSeq, vx, dodging: dodgeTicks > 0 });
      }
      while (cur + 1 < snaps.length && snaps[cur + 1].at <= t) cur++;
      if (cur < 0) continue;
      const q = snaps[cur];
      p.position.x = q.x; p.velocity.x = q.vx; p.inputSeq = q.seq; p.dodging = q.dodging;
      if (!pred.update(p, q.tick, tiles, q.at, t, 1000 / 60)) continue;
      const x = pred.out.x;
      if (have) {
        const step = Math.abs(x - shown);
        if (step > maxStep) maxStep = step;
        if (firstMoveAt < 0 && t >= pressAt && x - shown > 1e-3) firstMoveAt = t;
      }
      if (poseAt < 0 && t >= pressAt && (pred.dodging || p.dodging)) poseAt = t;
      shown = x; have = true;
    }
    if (refuse) { refusedRest = Math.abs(shown - srv.x); continue; }
    firstWorst = Math.max(firstWorst, firstMoveAt < 0 ? 1e9 : firstMoveAt - pressAt);
    poseLate = Math.max(poseLate, poseAt < 0 ? 1e9 : poseAt - pressAt);
    stepWorst = Math.max(stepWorst, maxStep);
    restWorst = Math.max(restWorst, Math.abs(shown - srv.x));
  }
  const peak = UNIT * DODGE_SPEED_MULT * DODGE_SPEED_CURVE[0] / 60;
  check('takla basıldığı karede başlar (yol ve poz)', firstWorst < 40 && poseLate < 40, `yol ${firstWorst.toFixed(0)} ms · poz ${poseLate.toFixed(0)} ms`);
  check('takla hiçbir karede sıçramaz (adım ≤ 1,35 × en hızlı takla adımı)', stepWorst <= peak * 1.35, `en büyük ${(stepWorst / peak).toFixed(2)}×`);
  check('takla sunucunun bittiği yerde biter', restWorst < 0.01, `fark ${restWorst.toFixed(3)}`);
  check('reddedilen takla geri alınır (sunucunun konumuna döner)', refusedRest < 0.01, `fark ${refusedRest.toFixed(3)}`);
}

section('Kamera kare hızından bağımsız ([fps])');
{
  // The hero walks 5 tiles/s for 1.5 s, a hit shakes the view, then he stops.
  // Sampled at the same moments, the view must be where the 60 Hz view is.
  const trace = (hz: number) => {
    const cam = new Camera(W, H);
    cam.setBaseZoom(BASE);
    cam.setBounds(200, 200);
    const dt = 1 / hz;
    const xs: number[] = [];
    const zs: number[] = [];
    let next = 0.6;
    let shook = false;
    for (let t = 0; t < 3.2; t += dt) {
      const hx = 40 + 5 * Math.max(0, Math.min(1.5, t - 0.5));
      cam.clearFrame();
      cam.follow({ x: hx, y: 60 });
      cam.setThreat(t > 1 && t < 2 ? 3 : 0);
      if (!shook && t >= 1.2) { cam.shake(4, 300); shook = true; }
      cam.update(dt);
      if (t + 1e-9 >= next) { xs.push(cam.scrollX + cam.subX); zs.push(cam.zoom); next += 0.1; }
    }
    return { xs, zs };
  };
  const ref = trace(60);
  for (const hz of [30, 144, 240]) {
    const r = trace(hz);
    let dx = 0, dz = 0;
    const n = Math.min(r.xs.length, ref.xs.length);
    for (let i = 0; i < n; i++) { dx = Math.max(dx, Math.abs(r.xs[i] - ref.xs[i])); dz = Math.max(dz, Math.abs(r.zs[i] - ref.zs[i])); }
    // One frame of the walk is at most 5 tiles/s × 33 ms ≈ 2.7 px; the sample moment itself drifts by a frame.
    check(`${hz} Hz: kamera 60 Hz ile aynı yolu izler (konum ≤ 4 px, yakınlık ≤ 0,01)`, dx <= 4 && dz <= 0.01, `konum ${dx.toFixed(2)} px · yakınlık ${dz.toFixed(4)}`);
  }
}

section('Parçacıklar kare hızından bağımsız ([fps])');
{
  // A spark thrown at 120 px/s with friction 0.88 must land in the same place
  // at 30, 60, 144 and 240 Hz (friction was applied raw per rendered frame).
  const at: number[] = [];
  for (const hz of [30, 60, 144, 240]) {
    const ps = new ParticleSystem();
    ps.emit({ x: 0, y: 0, count: 1, color: '#fff', speedMin: 120, speedMax: 120, sizeMin: 1, sizeMax: 1,
      lifeMin: 2, lifeMax: 2, friction: 0.88, angleMin: 0, angleMax: 0 });
    const dt = 1 / hz;
    for (let t = 0; t < 0.5 - 1e-9; t += dt) ps.update(dt);
    const out = { x: 0, y: 0 };
    at.push(ps.peekActive(out) ? out.x : NaN);
  }
  const ref = at[1];
  const worst = Math.max(...at.map((x) => Math.abs(x - ref) / ref));
  check('sürtünmeli kıvılcım 30/60/144/240 Hz’de aynı yere gider (±%12)', worst <= 0.12,
    at.map((x) => x.toFixed(1)).join(' / ') + ' px');
}

finish('camera');
