/**
 * [spacing] Takım ayrışması: kahramanlar aynı karoya yığılmasın.
 *
 * MonsterNav.separate gibi: üst üste binen çiftlerden örtüşmeyle orantılı,
 * tick başına bütçeli küçük itme. Bot insana yol verir (itmenin çoğunu bot
 * alır). İki grup ayrı ayrı ayrışır:
 *  - ayaktakiler (`minDist`, çizilen kahraman genişliğinden biraz fazla);
 *  - yerde kanayanlar birbirinden (`downedDist`) — kaldıran ayaktaki kahraman
 *    yerdekinin üstünde durabilir, ayakta–yerde çifti itilmez.
 * Takla atan, ruh olan, uzakta (`away`) olan itmez ve itilmez.
 *
 * Koridor: itme bir eksende duvara / lava / kilitli kapıya çarparsa aynı büyüklük
 * serbest eksene aktarılır — dar geçitte kahramanlar yan yana / ard arda dizilir.
 * Duvara asla girmez (`Player.nudge`). Sıcak döngü: bellek ayırmaz (dış tampon),
 * en çok 4 oyuncu → n² önemsiz.
 */

import { PLAYER_SPACING } from '../shared/types';
import type { TileType } from '../shared/types';
import type { Player } from './entities/Player';

/** Bot–insan çiftinde itmenin insana düşen payı. */
const HUMAN_SHARE_VS_BOT = 0.25;

const fxBuf: number[] = [];
const fyBuf: number[] = [];
const downBuf: Player[] = [];

function standing(p: Player): boolean {
  return p.state.alive && !p.ghost && !p.away && !p.isDodging();
}

function walking(p: Player): boolean {
  const v = p.state.velocity;
  return v.x !== 0 || v.y !== 0;
}

function lying(p: Player): boolean {
  return !p.away && p.canBeRevived();
}

export function separatePlayers(players: Iterable<Player>, tiles: TileType[][], buf: Player[]): void {
  buf.length = 0;
  downBuf.length = 0;
  for (const p of players) {
    if (standing(p)) buf.push(p);
    else if (lying(p)) downBuf.push(p);
  }
  if (buf.length >= 2) separateGroup(buf, PLAYER_SPACING.minDist, PLAYER_SPACING.vertical, tiles);
  if (downBuf.length >= 2) separateGroup(downBuf, PLAYER_SPACING.downedDist, 1, tiles);
  buf.length = 0;
  downBuf.length = 0;
}

/**
 * `vert`: vertical distances count only this much (a standing hero is taller
 * than wide: one directly above another still covers it at `minD`).
 */
function separateGroup(group: Player[], minD: number, vert: number, tiles: TileType[][]): void {
  const n = group.length;
  for (let i = 0; i < n; i++) { fxBuf[i] = 0; fyBuf[i] = 0; }
  for (let i = 0; i < n; i++) {
    const a = group[i];
    for (let j = i + 1; j < n; j++) {
      const b = group[j];
      const dx = a.state.position.x - b.state.position.x;
      const dy = (a.state.position.y - b.state.position.y) * vert;
      const d2 = dx * dx + dy * dy;
      if (d2 >= minD * minD) continue;
      // Kim ne kadar itilir: eşitse yarı yarıya; bot insana yol verir.
      let shareA = 0.5;
      if (a.state.isBot !== b.state.isBot) {
        // [smooth] A human walking on their own input is never shoved by a bot:
        // the 25% share, every tick a bot was near, made the human's own path
        // wobble (±25% speed tick to tick) and walking felt like stuttering.
        const human = a.state.isBot ? b : a;
        const share = walking(human) ? 0 : HUMAN_SHARE_VS_BOT;
        shareA = a.state.isBot ? 1 - share : share;
      }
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
      if (vert !== 1) {
        // Back to tile space: the vertical push covers the scaled gap.
        uy /= vert;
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
    const p = group[i];
    const blocked = p.nudge(fx, fy, tiles);
    // Koridor: kapalı eksenin itmesi serbest eksene geçer. Yön o eksendeki
    // kendi itmesinden; o da sıfırsa sıradan (çiftin iki ucu zıt yöne).
    const tie = (i & 1) === 0 ? 1 : -1;
    if ((blocked & 1) !== 0 && (blocked & 2) === 0) {
      const s = fy > 0 ? 1 : fy < 0 ? -1 : tie;
      p.nudge(0, s * Math.abs(fx) * PLAYER_SPACING.slide, tiles);
    } else if ((blocked & 2) !== 0 && (blocked & 1) === 0) {
      const s = fx > 0 ? 1 : fx < 0 ? -1 : tie;
      p.nudge(s * Math.abs(fy) * PLAYER_SPACING.slide, 0, tiles);
    }
  }
}
