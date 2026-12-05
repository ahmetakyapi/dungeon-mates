// ==========================================
// Dungeon Mates — a room's state stream (keyframe + deltas)
//
// GameRoom builds the full GameState every tick as before; this turns it into
// `game:frame` packets (shared/state-frame.ts): a keyframe for the first frame
// and for any socket that asked (`state:resync`: fresh join, reconnect, missed
// base), deltas for everyone else. One encode per room per tick, broadcast once.
// ==========================================

import type { Server } from 'socket.io';
import type { ClientEvents, ServerEvents, GameState } from '../shared/types';
import { StateEncoder } from '../shared/state-frame';

const MEASURE = process.env.DM_PERF === '1';

export class StateStream {
  private readonly enc = new StateEncoder();
  private readonly wantKey = new Set<string>();

  constructor(
    private readonly io: Server<ClientEvents, ServerEvents>,
    private readonly roomCode: string,
  ) {}

  /** This socket gets a keyframe with the next tick. */
  requestKeyframe(socketId: string): void {
    this.wantKey.add(socketId);
  }

  /** Send this tick's state. Returns the bytes of the delta under DM_PERF. */
  send(state: GameState): number | void {
    const want = this.wantKey.size > 0;
    const { delta, key } = this.enc.encode(state, want);
    if (!delta) {
      this.wantKey.clear();
      if (key) this.io.to(this.roomCode).emit('game:frame', key);
      return MEASURE && key ? JSON.stringify(key).length : undefined;
    }
    if (want && key) {
      const ids = Array.from(this.wantKey);
      this.wantKey.clear();
      this.io.to(this.roomCode).except(ids).emit('game:frame', delta);
      for (const id of ids) this.io.to(id).emit('game:frame', key);
    } else {
      this.io.to(this.roomCode).emit('game:frame', delta);
    }
    return MEASURE ? JSON.stringify(delta).length : undefined;
  }
}
