/**
 * [spacing] Takım ayrışması: ayaktaki kahramanlar aynı karoya yığılmasın.
 *
 * MonsterNav.separate gibi: üst üste binen çiftlerden örtüşmeyle orantılı,
 * tick başına bütçeli küçük itme. Bot insana yol verir (itmenin çoğunu bot
 * alır). Takla atan, yerde kanayan, ruh olan, uzakta (`away`) olan itmez ve
 * itilmez. Duvara, lava ve kilitli kapıya asla girmez (`Player.nudge`).
 * Sıcak döngü: bellek ayırmaz (dış tampon), en çok 4 oyuncu → n² önemsiz.
 */

import { PLAYER_SPACING } from '../shared/types';
import type { TileType } from '../shared/types';
import type { Player } from './entities/Player';

/** Bot–insan çiftinde itmenin insana düşen payı. */
const HUMAN_SHARE_VS_BOT = 0.25;

const fxBuf: number[] = [];
const fyBuf: number[] = [];

function movable(p: Player): boolean {
  return p.state.alive && !p.ghost && !p.away && !p.isDodging();
}

export function separatePlayers(players: Iterable<Player>, tiles: TileType[][], buf: Player[]): void {
  buf.length = 0;
  for (const p of players) if (movable(p)) buf.push(p);
  const n = buf.length;
  if (n < 2) return;
  const minD = PLAYER_SPACING.minDist;
  for (let i = 0; i < n; i++) { fxBuf[i] = 0; fyBuf[i] = 0; }
  for (let i = 0; i < n; i++) {
    const a = buf[i];
    for (let j = i + 1; j < n; j++) {
      const b = buf[j];
      const dx = a.state.position.x - b.state.position.x;
      const dy = a.state.position.y - b.state.position.y;
      const d2 = dx * dx + dy * dy;
      if (d2 >= minD * minD) continue;
      // Kim ne kadar itilir: eşitse yarı yarıya; bot insana yol verir.
      let shareA = 0.5;
      if (a.state.isBot !== b.state.isBot) shareA = a.state.isBot ? 1 - HUMAN_SHARE_VS_BOT : HUMAN_SHARE_VS_BOT;
      const shareB = 1 - shareA;
      let ux: number;
      let uy: number;
      let overlap: number;
      if (d2 < 1e-6) {
        // Tam üst üste: çiftin sırasından sabit bir yöne ayrıl (titreme yok).
        const ang = ((i * 4 + j) * 2.399963) % (Math.PI * 2);
        ux = Math.cos(ang);
        uy = Math.sin(ang);
        overlap = minD;
      } else {
        const d = Math.sqrt(d2);
        ux = dx / d;
        uy = dy / d;
        overlap = minD - d;
      }
      fxBuf[i] += ux * overlap * shareA;
      fyBuf[i] += uy * overlap * shareA;
      fxBuf[j] -= ux * overlap * shareB;
      fyBuf[j] -= uy * overlap * shareB;
    }
  }
  const max = PLAYER_SPACING.maxPush;
  for (let i = 0; i < n; i++) {
    let fx = fxBuf[i] * PLAYER_SPACING.strength;
    let fy = fyBuf[i] * PLAYER_SPACING.strength;
    if (fx === 0 && fy === 0) continue;
    const len = Math.sqrt(fx * fx + fy * fy);
    if (len > max) { fx = (fx / len) * max; fy = (fy / len) * max; }
    buf[i].nudge(fx, fy, tiles);
  }
  buf.length = 0;
}
