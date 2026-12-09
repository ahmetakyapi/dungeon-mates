/**
 * Düello denetimlerinin ortak yardımcısı ([duel]): `check:duel` ve `check:duelsim`.
 * Bütün koltukları botların oynadığı bir düello maçı kurar ve sonuna dek sürer.
 */
import type { Server, Socket } from 'socket.io';
import { GameRoom } from '../../server/GameRoom';
import { BotController } from '../../server/BotController';
import type { Player } from '../../server/entities/Player';
import type { DuelDirector } from '../../server/DuelDirector';
import type { RelicEffects } from '../../server/RelicEffects';
import { TICK_RATE, type DuelState, type DuelTeam, type GameModeId, type PlayerClass } from '../../shared/types';

const io: Server = Object.assign(Object.create(null), { to: () => ({ emit: () => {} }) });
const socket = (id: string): Socket => Object.assign(Object.create(null), { id, join: () => {}, emit: () => {} });

export type BotMatch = {
  done: boolean;
  /** Dövüş fazının süresi, raunt başına (sn). */
  roundsSec: number[];
  /** Raunt başına kazanan takım (-1 berabere). */
  roundWinners: Array<DuelTeam | -1>;
  winner: DuelTeam | null;
  /** Sınıf → takım. */
  classTeam: Map<PlayerClass, DuelTeam>;
};

/**
 * `classes[0]` insan koltuğu (h0) ama o da bir BotController'la oynar ve kartlarını bot gibi seçer;
 * kalan sınıflar `addBot`. Takımlar DuelDirector'ın kendi kuralıyla (sırayla) kurulur.
 */
export function botMatch(mode: GameModeId, classes: PlayerClass[], maxSec = 600): BotMatch {
  const room = new GameRoom(io, 'BOTS', () => {});
  room.addPlayer(socket('h0'), 'Ahmet');
  room.isSolo = true;
  room.skipToClassSelect();
  room.handleSetMode('h0', mode);
  for (let i = 1; i < classes.length; i++) room.addBot('h0', classes[i]);
  room.handleClassSelect('h0', classes[0]);
  room.handleReady('h0');
  room['stopGameLoop']();
  const players = room['players'] as Map<string, Player>;
  const human = players.get('h0') as Player;
  // İnsan koltuğu da bot: kartları kendiliğinden seçsin, oda "insansız" sayılıp durmasın.
  human.state.isBot = true;
  room['hasPresentHuman'] = (): boolean => true;
  (room['relics'] as RelicEffects).syncLevelPicks(human);
  (room['bots'] as Map<string, BotController>).set('h0', new BotController(human, false));
  const duel = (): DuelState => (room['duel'] as DuelDirector).state() as DuelState;
  const roundsSec: number[] = [];
  const roundWinners: Array<DuelTeam | -1> = [];
  let fightStart = -1;
  for (let t = 0; t < maxSec * TICK_RATE; t++) {
    room['gameTick']();
    if (room['phase'] !== 'playing') break;
    const d = duel();
    if (d.phase === 'fight' && fightStart < 0) fightStart = t;
    if (d.phase !== 'fight' && fightStart >= 0) {
      roundsSec.push((t - fightStart) / TICK_RATE);
      roundWinners.push(d.roundWinner ?? -1);
      fightStart = -1;
    }
  }
  const d = duel();
  const classTeam = new Map<PlayerClass, DuelTeam>();
  for (const p of players.values()) {
    const t = d.teams[p.state.id];
    if (t !== undefined) classTeam.set(p.state.class, t);
  }
  return { done: room['phase'] === 'victory', roundsSec, roundWinners, winner: d.winner, classTeam };
}
