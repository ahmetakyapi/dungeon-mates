// ==========================================================================
// Boss imza hamleleri — üçüncü tur
//
// Her boss kendi dosyasındaki (BossAI.ts / BossMechanics.ts) dövüşünü yürütür;
// bu dosya onun ÜSTÜNE, faza göre açılan imza hamlelerini koyar. Hamleler
// yalnız tehlike/çağrı isteği bırakır (kurulur → vurur), sayılar
// shared/bosses.ts → BOSS_TUNING. Monster.update her boss için AI'dan sonra
// `bossSignature` çağırır (faz geçişi anında ve gizliyken çağrılmaz).
//
// Kural: kalabalık takım ve yüksek zorluk ŞEKİL SAYISINI artırır
// (`bossExtra`), okuma süresini kısaltan tek şey zorluk kademesidir ve onun da
// tabanı vardır (TELEGRAPH_MIN_TICKS).
// ==========================================================================
import {
  BOSS_TUNING,
  SOLO_BOSS_TUNING,
  DANGER_CIRCLE,
  isDesperationPhase,
  type MonsterType,
  type TileType,
  type Vec2,
} from '../../shared/types';
import type { MonsterContext, NearestPlayer } from './MonsterAI';
import { bossExtra, blastOnPlayers, lane, lanesFrom } from './BossMechanics';
import { ringWave } from './EnemyAI';

type PlayerRef = { id: string; position: Vec2; alive: boolean };

const T = BOSS_TUNING;

/**
 * A signature clock. The clocks themselves already run faster with the
 * difficulty's ability haste and in Çaresizlik (Monster.tickAbilityClocks);
 * Derin Zindan trims them a little more.
 */
function cd(m: MonsterContext, ticks: number): number {
  return Math.max(20, Math.floor(ticks * (m.abyssal ? 0.85 : 1)));
}

function dmg(m: MonsterContext, mult: number): number {
  return Math.max(1, Math.floor(m.scaledAttack * mult));
}

/**
 * A rotating fan: `arms` lanes that come up one after another, `stepTicks`
 * apart, each turned a bit further — reads as a clock hand sweeping the room.
 */
function sweep(
  m: MonsterContext, tiles: TileType[][], steps: number, arms: number, base: number, turn: number,
  stepTicks: number, armTicks: number, length: number, kind: 'fire' | 'rock' | 'venom' | 'void' | 'hex' | 'root',
  damage: number, lingerTicks = 0,
): void {
  for (let s = 0; s < steps; s++) {
    for (let a = 0; a < arms; a++) {
      const angle = base + s * turn + (a / arms) * Math.PI * 2;
      lane(m, tiles, m.state.position.x, m.state.position.y, angle, {
        kind, length, halfWidth: 0.55, armTicks: armTicks + s * stepTicks, damage,
        lingerTicks: lingerTicks > 0 ? lingerTicks : undefined,
        tickDamage: lingerTicks > 0 ? Math.max(1, Math.floor(damage * 0.15)) : undefined,
        damageType: kind === 'fire' ? 'fire' : kind === 'venom' ? 'poison' : undefined,
      });
    }
  }
}

/** Brand on `count` players — farthest-from-the-boss first (spread pressure). */
function brands(
  m: MonsterContext, players: ReadonlyArray<PlayerRef>, count: number, radius: number,
  armTicks: number, lockTicks: number, damage: number,
): void {
  let placed = 0;
  // Two passes, no allocation: first the one farthest away, then the rest in order.
  let far: PlayerRef | null = null;
  let best = -1;
  for (const p of players) {
    if (!p.alive) continue;
    const dx = p.position.x - m.state.position.x;
    const dy = p.position.y - m.state.position.y;
    const d = dx * dx + dy * dy;
    if (d > best && d < 16 * 16) { best = d; far = p; }
  }
  if (!far) return;
  const push = (p: PlayerRef) => {
    m.dangerRequests.push({
      kind: 'brand', shape: DANGER_CIRCLE, x: p.position.x, y: p.position.y, radius,
      armTicks, damage, followId: p.id, lockTicks, damageType: 'fire', knockback: 5,
    });
    placed++;
  };
  push(far);
  for (const p of players) {
    if (placed >= count) break;
    if (p === far || !p.alive) continue;
    const dx = p.position.x - m.state.position.x;
    const dy = p.position.y - m.state.position.y;
    if (dx * dx + dy * dy > 16 * 16) continue;
    push(p);
  }
}

/** Durana ceza bookkeeping, per boss and player: where they stood, how long, cooldown. */
type StillTrack = { x: number; y: number; ticks: number; cd: number; reachCd: number; chain: number; since: number };
const STILL = new WeakMap<object, Map<string, StillTrack>>();
/** [reach-open] Hücumu olmayan, yavaş boss'lar: takımda Uzak Erişim açılış fazından. */
const REACH_FROM_OPENING: ReadonlySet<string> = new Set(['boss_forge_guardian', 'boss_stone_warden']);
/** Uzak Erişim clock per boss (ticks until the next reach). */
const REACH = new WeakMap<object, { cd: number }>();

/**
 * Durana ceza (BOSS_TUNING.still*): from phase `stillMinPhase`, a player who has
 * stayed within `stillMoveTiles` of one spot for `stillTicks` gets a telegraphed
 * circle under their feet. Runs every tick for every boss after its signature
 * moves; no allocation once each player has an entry.
 */
export function bossPressure(m: MonsterContext, players: ReadonlyArray<PlayerRef>, tiles: TileType[][]): void {
  let track = STILL.get(m);
  if (!track) { track = new Map(); STILL.set(m, track); }
  if (m.state.bossPhase < (m.soloBoss ? SOLO_BOSS_TUNING.stillMinPhase : T.stillMinPhase)) {
    // [reach-open] Yavaş yürüyen, hücumu olmayan boss'lar (Dorvan, Miran) takımda açılış fazında menzilliye cevapsızdı:
    // Uzak Erişim onlarda faz 0'dan çalışır (durana ceza yine faz 1'den).
    if (!m.soloBoss && REACH_FROM_OPENING.has(m.state.type)) reachFar(m, players, tiles, track, false);
    return;
  }
  const desperate = isDesperationPhase(m.state.type as MonsterType, m.state.bossPhase);
  // Tek kişide sabır biraz daha uzun (SOLO_BOSS_TUNING.stillPatience): ağlar ve
  // yavaşlatan zeminler tek kahramanı yerinde tutar; ceza yine gelir.
  // From floor stillLateFloor (Derinlikler, Ateşin Kalbi) the boss runs out of patience sooner and burns harder.
  const late = m.spawnFloor >= T.stillLateFloor;
  const base = late ? (desperate ? T.stillTicksDesperateLate : T.stillTicksLate) : (desperate ? T.stillTicksDesperate : T.stillTicks);
  const patience = Math.round(base * (m.soloBoss ? SOLO_BOSS_TUNING.stillPatience : 1));
  const stillMult = (late ? T.stillDamageMultLate : T.stillDamageMult) * (m.soloBoss ? SOLO_BOSS_TUNING.stillDamage : 1);
  const reachSq = T.stillReach * T.stillReach;
  const moveSq = T.stillMoveTiles * T.stillMoveTiles;
  for (const p of players) {
    if (!p.alive) continue;
    let t = track.get(p.id);
    if (!t) { t = { x: p.position.x, y: p.position.y, ticks: 0, cd: 0, reachCd: 0, chain: 0, since: 0 }; track.set(p.id, t); }
    if (t.cd > 0) t.cd -= 1;
    // A gap long enough to have walked off forgives the chain (stillChainWindow).
    if (t.chain > 0 && ++t.since > T.stillChainWindow) { t.chain = 0; t.since = 0; }
    if (t.reachCd > 0) t.reachCd -= 1;
    const bx = p.position.x - m.state.position.x;
    const by = p.position.y - m.state.position.y;
    const dx = p.position.x - t.x;
    const dy = p.position.y - t.y;
    if (bx * bx + by * by > reachSq || dx * dx + dy * dy > moveSq) {
      t.x = p.position.x; t.y = p.position.y; t.ticks = 0;
      continue;
    }
    t.ticks += 1;
    if (t.ticks < patience || t.cd > 0) continue;
    t.ticks = 0;
    t.cd = T.stillCooldown;
    // Solo: each circle in a row (no gap of stillChainWindow between them) bites harder.
    const chainMult = m.soloBoss ? 1 + SOLO_BOSS_TUNING.stillChainStep * Math.min(t.chain, SOLO_BOSS_TUNING.stillChainMax) : 1;
    t.chain += 1;
    t.since = 0;
    m.dangerRequests.push({
      kind: 'void', shape: DANGER_CIRCLE, x: p.position.x, y: p.position.y, radius: T.stillRadius,
      armTicks: T.stillArmTicks, damage: dmg(m, stillMult * chainMult), damageType: 'fire', knockback: 3,
    });
  }
  reachFar(m, players, tiles, track, desperate);
}

/** Yakın Nabız clock per boss: ticks someone has spent hugging, cooldown until the next pulse. */
const HUG = new WeakMap<object, { ticks: number; cd: number }>();

/**
 * Yakın Nabız (BOSS_TUNING.hug*): from floor `hugFromFloor`, a boss that has had
 * somebody pressed against its body (within `hugReach` of its radius) for
 * `hugTicks` — a tick counts while anyone is that close, and unwinds at
 * `hugUnwind` a tick while nobody is (a boss that charges about does not reset
 * it by stepping away) — puts a telegraphed circle around itself. Stepping out of
 * it is the read; the melee comes back in once it has burst. Every phase, every
 * party size. Monster.update calls it on every tick the boss is awake and not
 * staggered — swings and casts included, or a boss that is always mid-attack
 * would never get to it. No allocation.
 */
export function hugPulse(m: MonsterContext, players: ReadonlyArray<PlayerRef>): void {
  if (m.spawnFloor < T.hugFromFloor) return;
  let clock = HUG.get(m);
  if (!clock) { clock = { ticks: 0, cd: 0 }; HUG.set(m, clock); }
  if (clock.cd > 0) { clock.cd -= 1; return; }
  const reach = m.radius + T.hugReach;
  const reachSq = reach * reach;
  let hugged = false;
  for (const p of players) {
    if (!p.alive) continue;
    const dx = p.position.x - m.state.position.x;
    const dy = p.position.y - m.state.position.y;
    if (dx * dx + dy * dy <= reachSq) { hugged = true; break; }
  }
  if (!hugged) { if (clock.ticks > 0) clock.ticks = Math.max(0, clock.ticks - T.hugUnwind); return; }
  if (++clock.ticks < T.hugTicks) return;
  clock.ticks = 0;
  clock.cd = T.hugCooldown;
  m.dangerRequests.push({
    kind: 'rock', shape: DANGER_CIRCLE, x: m.state.position.x, y: m.state.position.y,
    radius: m.radius + T.hugRadius, armTicks: T.hugArmTicks, damage: dmg(m, T.hugDamageMult), knockback: 4,
  });
}

/**
 * Uzak Erişim (BOSS_TUNING.reach*): the answer to kiting at the room's edge.
 * Every `reachCooldown` the boss picks the farthest player beyond `reachMinDist`
 * — one not picked within `reachTargetCooldown` first — and throws a telegraphed
 * lane from itself to them, then a circle on their spot a beat later. Stepping
 * sideways out of both is the read. No allocation: one pass over the players.
 */
function reachFar(
  m: MonsterContext, players: ReadonlyArray<PlayerRef>, tiles: TileType[][],
  track: Map<string, StillTrack>, desperate: boolean,
): void {
  let clock = REACH.get(m);
  if (!clock) { clock = { cd: T.reachCooldown }; REACH.set(m, clock); }
  if (clock.cd > 0) { clock.cd -= 1; return; }
  const x = m.state.position.x;
  const y = m.state.position.y;
  const minSq = T.reachMinDist * T.reachMinDist;
  const maxSq = T.stillReach * T.stillReach;
  let pick: PlayerRef | null = null;
  let pickFresh = false;
  let pickD = -1;
  for (const p of players) {
    if (!p.alive) continue;
    const dx = p.position.x - x;
    const dy = p.position.y - y;
    const d = dx * dx + dy * dy;
    if (d < minSq || d > maxSq) continue;
    const t = track.get(p.id);
    const fresh = !t || t.reachCd <= 0;
    // A player not reached lately beats a closer-to-the-edge one who was.
    if (pick && (pickFresh && !fresh || (pickFresh === fresh && d <= pickD))) continue;
    pick = p; pickFresh = fresh; pickD = d;
  }
  if (!pick) return; // nobody far away: check again next tick
  clock.cd = desperate ? T.reachCooldownDesperate : T.reachCooldown;
  const t = track.get(pick.id);
  if (t) t.reachCd = T.reachTargetCooldown;
  const dist = Math.sqrt(pickD);
  const damage = dmg(m, T.reachDamageMult);
  lane(m, tiles, x, y, Math.atan2(pick.position.y - y, pick.position.x - x), {
    kind: 'void', length: dist + 1.5, halfWidth: T.reachHalfWidth, armTicks: T.reachArmTicks, damage,
  });
  m.dangerRequests.push({
    kind: 'void', shape: DANGER_CIRCLE, x: pick.position.x, y: pick.position.y, radius: T.reachCircleRadius,
    armTicks: T.reachArmTicks + T.reachCircleDelay, damage, knockback: 3,
  });
}

export function bossSignature(
  m: MonsterContext,
  nearest: NearestPlayer,
  players: ReadonlyArray<PlayerRef>,
  tiles: TileType[][],
): void {
  const type = m.state.type as MonsterType;
  const phase = m.state.bossPhase;
  const last = isDesperationPhase(type, phase);
  const extra = bossExtra(m);
  const x = m.state.position.x;
  const y = m.state.position.y;

  switch (type) {
    // --- Dorvan --------------------------------------------------
    // I: Örs Dalgası — after the slam the ground ripples outward; stand in the
    //    gap between the rings. II: the casting line sweeps the room like a
    //    clock hand. Son Döküm: both, faster, and the sweep leaves molten metal.
    case 'boss_forge_guardian': {
      if (phase >= 1 && m.sigCd <= 0) {
        m.sigCd = cd(m, 170);
        ringWave(m, x, y, T.forgeWaveRings + (last ? 1 : 0), 1.2, 1.9, 0.9, 18, 9,
          dmg(m, T.forgeWaveDamageMult), 'fire');
      }
      if (phase >= 2 && m.sigCd2 <= 0) {
        m.sigCd2 = cd(m, T.forgeSweepCooldown);
        const dir = Math.random() < 0.5 ? 1 : -1;
        sweep(m, tiles, T.forgeSweepArms, last ? 2 : 1, Math.random() * Math.PI * 2, dir * 0.42,
          T.forgeSweepStepTicks, 22, T.forgeSweepLength, 'fire', dmg(m, 0.68), last ? 40 : 0);
      }
      break;
    }

    // --- Selvira ------------------------------------------------------------
    // I+: Derin Döl keseleri — brood sacs that pump spiders until someone
    //    breaks them. Zehirli Taç (last): rotating venom lanes that linger.
    case 'boss_spider_queen': {
      if (phase >= 1 && m.sigCd2 <= 0 && m.raisedAlive < T.queenSacCount + extra) {
        m.sigCd2 = cd(m, T.queenSacCooldown);
        const count = Math.min(T.queenSacCount + extra - m.raisedAlive, 3);
        for (let i = 0; i < count; i++) {
          const a = Math.random() * Math.PI * 2;
          m.summonRequests.push({
            type: 'deep_spawner', count: 1, hpMult: 0.5, bound: true,
            x: x + Math.cos(a) * 4, y: y + Math.sin(a) * 4,
          });
        }
      }
      if (last && m.sigCd <= 0) {
        m.sigCd = cd(m, T.queenVenomCooldown);
        sweep(m, tiles, 3, T.queenVenomArms, Math.random() * Math.PI * 2, 0.3, 8, 24, 8, 'venom',
          dmg(m, 0.52), 60);
      }
      break;
    }

    // --- Miran --------------------------------------------------------
    // Mühür Taşları: crystal seals rise around the garden; while any of them
    // stands the warden's shield does not drop. The party has to split up.
    // II+: Toprak Dalgası rings. Bahçe Çöküyor (last): rock rain on top.
    case 'boss_stone_warden': {
      if (phase >= 1 && m.sigCd2 <= 0 && m.raisedAlive === 0) {
        m.sigCd2 = T.wardenSealReplantTicks;
        const seals = T.wardenSealCount + extra;
        const base = Math.random() * Math.PI * 2;
        for (let i = 0; i < seals; i++) {
          const a = base + (i / seals) * Math.PI * 2;
          m.summonRequests.push({
            type: 'crystal_golem', count: 1, hpMult: T.wardenSealHpMult, bound: true,
            x: x + Math.cos(a) * 5, y: y + Math.sin(a) * 5,
          });
        }
      }
      if (phase >= 1 && m.raisedAlive > 0) {
        m.shieldActive = true;
        m.shieldTicks = Math.max(m.shieldTicks, 2);
      }
      if (phase >= 2 && m.sigCd <= 0) {
        m.sigCd = cd(m, T.wardenWaveCooldown);
        ringWave(m, x, y, T.wardenWaveRings + (last ? 1 : 0), 1.0, 2.0, 1.0, 20, 10, dmg(m, 0.68), 'rock');
      }
      break;
    }

    // --- Kael -----------------------------------------------------
    // I+: Kor Mührü — a brand walks with a player and locks a moment before it
    //    bursts: the marked one leaves the group. II+: Kor Kasırgası.
    //    Söndürülemez (last): brands on more players, the storm comes faster.
    case 'boss_flame_knight': {
      if (phase >= 1 && m.sigCd <= 0) {
        m.sigCd = cd(m, T.knightBrandCooldown);
        brands(m, players, 1 + (last ? 1 : 0) + Math.min(1, extra), T.knightBrandRadius,
          T.knightBrandArmTicks, T.knightBrandLockTicks, dmg(m, 0.98));
      }
      if (phase >= 2 && m.sigCd2 <= 0) {
        m.sigCd2 = cd(m, T.knightCycloneCooldown);
        sweep(m, tiles, T.knightCycloneSteps, T.knightCycloneArms + (last ? 1 : 0),
          Math.random() * Math.PI * 2, 0.5, T.knightCycloneStepTicks, 22, 7, 'fire', dmg(m, 0.64), 30);
      }
      break;
    }

    // --- Karanmir -----------------------------------------------------------
    // II+: Ateş-i Kadim Damgası. III+: Kadim Halkalar. Son Nefes (last): the
    // sky burns — rain on everyone at a steady beat, and a rotating sweep.
    case 'boss_demon': {
      if (phase >= 2 && m.sigCd <= 0) {
        m.sigCd = cd(m, T.demonBrandCooldown);
        brands(m, players, 1 + Math.min(2, extra), T.knightBrandRadius + 0.3,
          T.knightBrandArmTicks, T.knightBrandLockTicks, dmg(m, 0.9));
      }
      if (phase >= 3 && m.sigCd2 <= 0) {
        m.sigCd2 = cd(m, last ? T.demonLastSweepCooldown : T.demonWaveCooldown);
        if (last && (m.sigStep & 1) === 1) {
          sweep(m, tiles, 6, 4, Math.random() * Math.PI * 2, 0.4, 5, 22, 9, 'void', dmg(m, 0.68), 0);
        } else {
          ringWave(m, x, y, T.demonWaveRings, 1.2, 2.1, 1.0, 20, 9, dmg(m, 0.75), 'void');
        }
        m.sigStep += 1;
      }
      if (last && m.sigCd3 <= 0) {
        m.sigCd3 = cd(m, T.demonLastRainInterval);
        blastOnPlayers(m, players, {
          kind: 'fire', radius: 1.4, armTicks: 22, damage: dmg(m, 0.6),
          lingerTicks: 30, tickDamage: dmg(m, 0.08), damageType: 'fire',
        }, 1 + extra, 3);
      }
      break;
    }

    // --- Gorbak Reis --------------------------------------------------------
    // I+: barrels rolled down lanes toward the party. Son Yağma: a fan of them.
    case 'boss_goblin_king': {
      if (phase >= 1 && m.sigCd <= 0) {
        m.sigCd = cd(m, T.goblinBarrelCooldown);
        const toward = Math.atan2(nearest.position.y - y, nearest.position.x - x);
        const count = 1 + extra + (last ? 2 : 0);
        for (let i = 0; i < count; i++) {
          const off = (i - (count - 1) / 2) * 0.45;
          lane(m, tiles, x, y, toward + off, {
            kind: 'blast', length: T.goblinBarrelLength, halfWidth: 0.6, armTicks: 24 + i * 3,
            damage: dmg(m, 0.75), damageType: 'fire',
          });
        }
      }
      break;
    }

    // --- Bekçilerin Çaresizliği --------------------------------------------
    case 'boss_hag': {
      if (last && m.sigCd <= 0) {
        m.sigCd = cd(m, T.keeperWaveCooldown);
        ringWave(m, x, y, 3, 1.2, 1.9, 0.9, 20, 9, dmg(m, 0.6), 'hex');
      }
      break;
    }
    case 'boss_spriggan': {
      if (last && m.sigCd <= 0) {
        m.sigCd = cd(m, T.keeperWaveCooldown);
        lanesFrom(m, tiles, 6 + extra, Math.random() * Math.PI * 2, {
          kind: 'root', length: 8, halfWidth: 0.5, armTicks: 24, damage: dmg(m, 0.6), stunTicks: 14,
        });
      }
      break;
    }
    case 'boss_cinder_dragon': {
      if (last && m.sigCd <= 0) {
        m.sigCd = cd(m, T.keeperWaveCooldown);
        blastOnPlayers(m, players, {
          kind: 'fire', radius: 1.5, armTicks: 24, damage: dmg(m, 0.68),
          lingerTicks: 40, tickDamage: dmg(m, 0.08), damageType: 'fire',
        }, 2 + extra, 3);
      }
      break;
    }
    default:
      break;
  }
}
