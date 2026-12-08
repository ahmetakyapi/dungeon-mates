// [aim] Nişan ve yetenek önizlemesi (9 Ara 2026, sahibi: "büyücünün nereye vurduğu, skillerin nereye
// düşeceği belli olmuyor").
//
// Yeteneklerin yerdeki ölçüleri tek kaynakta: sunucu (server/entities/Player.ts) bu sayılarla
// vurur, istemci (src/game/renderer/AimFx.ts) aynı sayılarla önizler. Atılan şeyler (asit, buz
// şişesi, büyük karışım) ve Işınlanma imlecin olduğu yere gider (`PlayerInput.aimDist`, menzil
// sınırında); imleç yoksa eski davranış: yöndeki en yakın düşman, o da yoksa `fallback` kadar öteye.

import { SECONDARY_TUNING, type PlayerClass } from './classes';
import { BERSERKER_RUSH, MELEE_SLASH_RADIUS } from './constants';

/** Yeteneklerin yerdeki ölçüleri (karo). */
export const SKILL_GEO = {
  /** Savaşçı — Kalkan Duvarı: üstüne çektiği düşmanların uzaklığı. */
  tauntRadius: 5,
  /** Haydut — Gölge Adımı: yol boyu ve kesiğin yarı genişliği. */
  shadowStep: { distance: 3.2, halfWidth: 0.85 },
  /** Büyücü — Buz Fırtınası, Şifacı — Şifa Dalgası: kahramanın çevresi. */
  iceStormRadius: 4,
  healWaveRadius: 4,
  /** Simyacı — Asit Havuzu ve Büyük Karışım atışı. */
  acid: { radius: 1.8, range: 5, fallback: 3 },
  brewRadius: 2.6,
  /** Okçu — Ok Yağmuru (5 ok, 60°) ve Delici Salvo (8 ok, 126°). */
  arrowRain: { count: 5, spread: Math.PI / 3 },
  salvo: { count: 8, spread: Math.PI * 0.7 },
  /** Büyücü — Arkan Nova. */
  novaRadius: 6,
  /** Haydut — Bıçak Fırtınası: her yöne bu kadar bıçak, ~3,8 karo uçar. */
  bladeStorm: { knives: 12, reach: 3.8 },
  /** Okun ve yetenek oklarının uçtuğu boy (karo; ok 8 karo/sn × 1,2 sn). */
  arrowReach: 9.6,
} as const;

/** İmleç mesafesinin alt sınırı: kahramanın dibine atılan şey ayağına düşer. */
export const AIM_DIST_MIN = 1;
/** Sunucunun kabul ettiği en uzak imleç mesafesi (karo); ötesi menzile kırpılır zaten. */
export const AIM_DIST_MAX = 16;
/** Işınlanmanın imleçle kısalabileceği en kısa boy. */
export const BLINK_MIN = 1.5;

/** Temel saldırının patlama yarıçapı (karo; 0 = tek hedef). Silah değiştirirse `BASIC_AOE_BY_WEAPON`. */
export const BASIC_AOE: Record<PlayerClass, number> = {
  warrior: 0, mage: 1.5, archer: 0, healer: 0, rogue: 0, alchemist: 1.25,
};
export const BASIC_AOE_BY_WEAPON: Readonly<Record<string, number>> = { mage_storm_tome: 0 };

export type AimSlot = 'ability' | 'skill2' | 'ultimate';

/**
 * Bir yeteneğin yerdeki şekli:
 * - `self`  : kahramanın çevresinde daire
 * - `throw` : imlece atılan daire (menzil `range`, yarıçap `r`)
 * - `blink` : imlece ışınlanma, çıkışta daire
 * - `leap`  : sabit boyda sıçrayıp çakılma, inişte daire
 * - `dash`  : nişan yönünde şerit (boy, yarı genişlik)
 * - `fan`   : yelpaze (ok sayısı, toplam açı, boy)
 * - `burst` : her yöne çizgiler (sayı, boy)
 * - `line`  : öne uzanan art arda darbeler (boy, yarı genişlik)
 * - `ally`  : takım arkadaşına (menzil halkası)
 */
export type AimShape =
  | { k: 'self'; r: number }
  | { k: 'throw'; range: number; r: number }
  | { k: 'blink'; dist: number; r: number }
  | { k: 'leap'; dist: number; r: number }
  | { k: 'dash'; dist: number; w: number }
  | { k: 'fan'; count: number; spread: number; len: number }
  | { k: 'burst'; count: number; len: number }
  | { k: 'line'; len: number; w: number }
  | { k: 'ally'; range: number };

const G = SKILL_GEO;

const sec = SECONDARY_TUNING;
/** Öfke Hücumu: atılım + beş kesiğin en uzağı + kesik yarıçapı. */
const RUSH_REACH = BERSERKER_RUSH.lunge + BERSERKER_RUSH.firstOffset + 4 * BERSERKER_RUSH.stepOffset;

/** Sınıf × yuva için önizleme şekli (sabit nesneler: karede bellek ayırmaz). */
export const AIM_SHAPES: Record<PlayerClass, Record<AimSlot, AimShape>> = {
  warrior: {
    ability: { k: 'self', r: G.tauntRadius },
    skill2: { k: 'leap', dist: sec.quake.leap, r: sec.quake.radius },
    ultimate: { k: 'line', len: RUSH_REACH, w: MELEE_SLASH_RADIUS.sword_slash },
  },
  mage: {
    ability: { k: 'self', r: G.iceStormRadius },
    skill2: { k: 'blink', dist: sec.blink.distance, r: sec.blink.emberRadius },
    ultimate: { k: 'self', r: G.novaRadius },
  },
  archer: {
    ability: { k: 'fan', count: G.arrowRain.count, spread: G.arrowRain.spread, len: 5 },
    skill2: { k: 'self', r: sec.snare.radius },
    ultimate: { k: 'fan', count: G.salvo.count, spread: G.salvo.spread, len: 5 },
  },
  healer: {
    ability: { k: 'self', r: G.healWaveRadius },
    skill2: { k: 'ally', range: sec.ward.range },
    ultimate: { k: 'self', r: 0 },
  },
  rogue: {
    ability: { k: 'dash', dist: G.shadowStep.distance, w: G.shadowStep.halfWidth },
    skill2: { k: 'self', r: sec.smoke.radius },
    ultimate: { k: 'burst', count: G.bladeStorm.knives, len: G.bladeStorm.reach },
  },
  alchemist: {
    ability: { k: 'throw', range: G.acid.range, r: G.acid.radius },
    skill2: { k: 'throw', range: sec.frost.range, r: sec.frost.radius },
    ultimate: { k: 'throw', range: G.acid.range, r: G.brewRadius },
  },
};
