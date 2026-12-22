// ==========================================
// Dungeon Mates — Etkileşim menzili [touch-interact]
//
// "Şu an etkileşim tuşuna basarsam bir şey olur mu, ne olur?" sorusunun tek cevabı.
// Dokunmatik etkileşim düğmesi bundan görünür: düğme yalnız sandık, merdiven ve düşen
// arkadaşı tanıyordu; sunak, kuyu, meydan ateşi, olaylar, kat keşfi ve bulmaca parçaları
// telefonda kullanılamıyordu (22 Ara 2026). Kural sonucu yine sunucunun: burası yalnız
// aynı menzilleri okur (GameRoom, PuzzleDirector, CoopDirector, EventDirector, FloorDirector).
// Yeni bir etkileşimli nesne eklenince buraya da eklenir; `check:floors` düğmeyi sınar.
// ==========================================

import type { GameState, PlayerState } from './entities';
import { TILE_INTERACT_RADIUS } from './constants';
import { COOP_ROOM_READY, COOP_ROOM_TUNING, REVIVE_TUNING } from './coop';
import { SET_PIECE_TUNING } from './floors';
import {
  FOOT_DX, FOOT_DY, PUZZLE_ACTIVE, PUZZLE_IDLE, PUZZLE_INTERACT_RADIUS, footNearTile, footTileX, footTileY,
} from './puzzles';
import { ROOM_PROP_INTERACT_RADIUS, roomHasCenterProp } from './rooms';
import { RUN_PROP_INTERACT_RADIUS } from './run-events';

/** Düğmenin altındaki tek sözcük. */
export type InteractVerb = 'Kaldır' | 'İn' | 'Aç' | 'Başla' | 'Kullan' | 'Çek' | 'Al' | 'Dua Et' | 'Dilek' | 'Yak' | 'Kır';

const within = (ax: number, ay: number, bx: number, by: number, r: number): boolean =>
  (ax - bx) * (ax - bx) + (ay - by) * (ay - by) <= r * r;

function reviveNear(state: GameState, me: PlayerState): boolean {
  const coop = state.coop;
  if (!coop || !(me.alive || (!me.ghost && (coop.lastStand ?? 0) > 0))) return false;
  for (const id in state.players) {
    const mate = state.players[id];
    if (mate.id === me.id || mate.alive || mate.ghost) continue;
    if (within(mate.position.x, mate.position.y, me.position.x, me.position.y, REVIVE_TUNING.radius)) return true;
  }
  return false;
}

function puzzleVerb(state: GameState, me: PlayerState): InteractVerb | null {
  if (!state.puzzles) return null;
  const tx = footTileX(me.position);
  const ty = footTileY(me.position);
  for (const room of state.dungeon.rooms) {
    const l = room.puzzle;
    const s = l ? state.puzzles[room.id] : undefined;
    if (!l || !s || (s.status !== PUZZLE_IDLE && s.status !== PUZZLE_ACTIVE)) continue;
    if (tx < l.rx || ty < l.ry || tx >= l.rx + l.rw || ty >= l.ry + l.rh) continue;
    const near = (x: number, y: number): boolean => footNearTile(me.position, x, y, PUZZLE_INTERACT_RADIUS);
    if (near(l.sx, l.sy)) {
      if (s.status === PUZZLE_IDLE) return 'Başla';
      if (l.kind === 'blocks') return 'Kullan';
    }
    if (s.status === PUZZLE_ACTIVE && l.gx >= 0 && near(l.gx, l.gy)) return 'Çek';
    if ((l.kind === 'braziers' || l.kind === 'mirror') && l.pts) {
      for (let i = 0; i < l.pts.length; i += 2) {
        if (l.kind === 'braziers' && (s.mask & (1 << (i >> 1)))) continue;
        if (near(l.pts[i], l.pts[i + 1])) return l.kind === 'braziers' ? 'Yak' : 'Çek';
      }
    }
    return null;
  }
  return null;
}

function coopVerb(state: GameState, me: PlayerState): InteractVerb | null {
  const rooms = state.coop?.rooms;
  if (!rooms) return null;
  for (const cr of rooms) {
    if (cr.kind !== 'sync' || cr.status !== COOP_ROOM_READY) continue;
    for (let i = 0; i < 4; i += 2) {
      if (within(me.position.x + FOOT_DX, me.position.y + FOOT_DY, cr.pts[i] + 0.5, cr.pts[i + 1] + 0.5, COOP_ROOM_TUNING.interactRadius)) return 'Çek';
    }
  }
  return null;
}

function tileVerb(state: GameState, me: PlayerState): InteractVerb | null {
  const tiles = state.dungeon.tiles;
  const tx = footTileX(me.position);
  const ty = footTileY(me.position);
  let chest = false;
  for (let y = ty - 2; y <= ty + 2; y++) {
    for (let x = tx - 2; x <= tx + 2; x++) {
      const t = tiles[y]?.[x];
      if ((t !== 'stairs' && t !== 'chest') || !footNearTile(me.position, x, y, TILE_INTERACT_RADIUS)) continue;
      if (t === 'stairs') return 'İn';
      chest = true;
    }
  }
  return chest ? 'Aç' : null;
}

function eventVerb(state: GameState, me: PlayerState): InteractVerb | null {
  for (const p of state.runEvents?.props ?? []) {
    if (p.status !== 'idle') continue;
    if (!within(p.x, p.y, me.position.x, me.position.y, RUN_PROP_INTERACT_RADIUS)) continue;
    return p.kind === 'merchant' ? 'Al' : p.kind === 'trial' ? 'Başla' : p.kind === 'cursed_chest' ? 'Aç' : 'Kullan';
  }
  return null;
}

function floorVerb(state: GameState, me: PlayerState): InteractVerb | null {
  const floor = state.floor;
  if (!floor) return null;
  for (const p of floor.props) {
    if (p.status === 'done') continue;
    if (p.kind !== 'crack' && p.kind !== 'crystal' && p.kind !== 'vent' && p.kind !== 'sarcophagus') continue;
    if (!within(p.x, p.y, me.position.x, me.position.y, SET_PIECE_TUNING.interactRadius)) continue;
    if (p.kind !== 'sarcophagus') return 'Kır';
    if (state.dungeon.rooms.find((r) => r.id === floor.setPiece?.roomId)?.cleared) return 'Aç';
  }
  return null;
}

function centerPropVerb(state: GameState, me: PlayerState): InteractVerb | null {
  for (const room of state.dungeon.rooms) {
    if (room.featureUsed || !roomHasCenterProp(room.category)) continue;
    if (!within(room.centerX + 0.5, room.centerY + 0.5, me.position.x, me.position.y, ROOM_PROP_INTERACT_RADIUS)) continue;
    if (room.category === 'shrine') return 'Dua Et';
    if (room.category === 'well') return 'Dilek';
    if (room.cleared && !(room.arenaWave && room.arenaWave > 0)) return 'Yak';
  }
  return null;
}

/** Etkileşim tuşunun şu an yapacağı iş; yoksa null. Sıra sunucunun basışı tükettiği sıradır. */
export function interactVerb(state: GameState, me: PlayerState): InteractVerb | null {
  if (reviveNear(state, me)) return 'Kaldır';
  if (!me.alive) return null;
  return puzzleVerb(state, me) ?? coopVerb(state, me) ?? eventVerb(state, me)
    ?? tileVerb(state, me) ?? floorVerb(state, me) ?? centerPropVerb(state, me);
}
