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

/** Masaüstü mantıksal kare (1440×900 → 432×270) ve taban yakınlık. */
const W = 432;
const H = 270;
const BASE = 1.12;

type Pt = [number, number];
function settle(opts: { mates: Pt[]; threat: number; boss?: Pt; arena?: boolean; phone?: boolean }): Camera {
  const cam = new Camera(W, H);
  cam.setBaseZoom(opts.phone ? 1.06 : BASE);
  // GameRenderer: phones take ~half the party pull-back (PHONE_PARTY_STRENGTH).
  if (opts.phone) cam.setPartyStrength(0.55);
  cam.setBounds(120, 120);
  for (let i = 0; i < 400; i++) {
    cam.clearFrame();
    cam.follow({ x: 60, y: 60 }, 'down');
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
  const boss = settle({ mates: party, threat: 3, boss: [60, 55], arena: true });
  check('dört kişi boss dövüşünde ~0,75', near(boss.zoom, 0.75, 0.03), boss.zoom.toFixed(3));
  const phone = settle({ mates: party, threat: 3, phone: true });
  check('yatay telefonda dört kişi dövüşte ~0,86 (yarım açılma)', near(phone.zoom, 0.86, 0.03), phone.zoom.toFixed(3));
  const explore = settle({ mates: party, threat: 0 });
  check('keşifte takım yakınlığı değişmez', near(explore.zoom, BASE, 0.01) && explore.partyFight === 0, explore.zoom.toFixed(3));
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
}

finish('camera');
