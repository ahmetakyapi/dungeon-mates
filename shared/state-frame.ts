// ==========================================
// Dungeon Mates — durum akışı (keyframe + delta)
//
// The server used to send the whole GameState 20 times a second: every
// monster on the floor (sleeping ones in rooms nobody has seen included) and
// the full tile grid, ~30-100 KB a tick, 0.6-2 MB/s per client, and the same
// amount of JSON.parse on every phone. Now a room's stream is one full
// keyframe followed by deltas against the previous frame:
//
//   - entity records (players, monsters, projectiles, loot, zones, dangers):
//     only added entities in full, removed ids, and the changed fields of the
//     rest — an idle monster costs nothing;
//   - the tile grid: changed cells only (doors, opened chests), the whole
//     dungeon again when the floor changes;
//   - every other top-level field: sent when it differs.
//
// Socket.IO delivers in order over one connection, so a delta always applies to
// the frame before it. A client that misses its base (fresh join, reconnect)
// asks for a keyframe with `state:resync` and ignores deltas until it arrives.
// Fractional numbers in deltas are rounded to 1/FRAME_QUANT (100; positions are in tiles:
// 0.16 px, below anything drawn after interpolation), which is most of the remaining size.
// [frame-quant] 10 Ara 2026: 1/1000 → 1/100, crowd stream 1.34 → 1.21 KB/tick.
//
// Pure functions only; the server's encoder lives in `server/StateStream.ts`,
// the client decodes with `applyStateFrame` (useGameSocket, smoke scripts).
// ==========================================

import type { GameState } from './entities';

/** Entity records diffed per entity and per field. */
export const FRAME_RECORD_KEYS = ['players', 'monsters', 'projectiles', 'loot', 'zones', 'dangers'] as const;
type RecordKey = typeof FRAME_RECORD_KEYS[number];

type Json = unknown;
type Obj = Record<string, Json>;

/** Changes of one entity record. */
export type RecordDelta = {
  /** Added (or re-added) entities, in full. */
  a?: Record<string, Obj>;
  /** Changed fields of existing entities; `~` lists fields that went away. */
  u?: Record<string, Obj>;
  /** Removed ids. */
  x?: string[];
  /** The record itself went away (optional records: zones, dangers). */
  z?: 1;
};

export type StateDelta = {
  /** Top-level fields that changed (non-record, non-dungeon), whole. */
  v?: Obj;
  /** Top-level optional fields that went away. */
  vx?: string[];
  r?: Partial<Record<RecordKey, RecordDelta>>;
  /** Tile changes, flat: x, y, tile, x, y, tile… */
  t?: Array<number | string>;
  /** Dungeon fields other than tiles that changed (rooms, floor…). */
  dg?: Obj;
};

export type StateFrame = {
  /** Sequence number of this frame. */
  s: number;
  /** Keyframe: the whole state. */
  f?: GameState;
  /** Delta: the frame it applies to. */
  b?: number;
  d?: StateDelta;
};


/** Deep equality for JSON values; `undefined` fields count as absent. */
export function jsonEqual(a: Json, b: Json): boolean {
  if (a === b) return true;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object') {
    // NaN never survives JSON anyway; numbers compare by value above.
    return false;
  }
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!jsonEqual(a[i], b[i])) return false;
    return true;
  }
  if (Array.isArray(b)) return false;
  const ao = a as Obj, bo = b as Obj;
  let na = 0;
  for (const k in ao) {
    if (ao[k] === undefined) continue;
    na++;
    if (!jsonEqual(ao[k], bo[k])) return false;
  }
  let nb = 0;
  for (const k in bo) if (bo[k] !== undefined) nb++;
  return na === nb;
}

/** Round a fractional number to 1/FRAME_QUANT; integers pass through. */
/** [frame-quant] Rounding step of fractional numbers (1/FRAME_QUANT). */
export const FRAME_QUANT = 100;
export function quant(n: number): number {
  return Number.isInteger(n) ? n : Math.round(n * FRAME_QUANT) / FRAME_QUANT;
}

/** Deep copy of a JSON value with fractional numbers rounded (`quant`). */
export function quantClone(v: Json): Json {
  if (typeof v === 'number') return quant(v);
  if (typeof v !== 'object' || v === null) return v;
  if (Array.isArray(v)) {
    const out = new Array(v.length);
    for (let i = 0; i < v.length; i++) out[i] = quantClone(v[i]);
    return out;
  }
  const out: Obj = {};
  for (const k in v as Obj) {
    const x = (v as Obj)[k];
    if (x !== undefined) out[k] = quantClone(x);
  }
  return out;
}

/**
 * Apply a frame to the state the client holds. Returns the new state, or null
 * when the frame does not apply (no state yet, or the base is not the frame
 * the client has) — then ask for a keyframe.
 *
 * Immutable: unchanged records, entities and the dungeon keep their identity,
 * changed ones are new objects, so React and the renderer see the same kind of
 * value they always did.
 */
export function applyStateFrame(prev: GameState | null, prevSeq: number, frame: StateFrame): GameState | null {
  if (frame.f) return frame.f;
  const d = frame.d;
  if (!prev || !d || frame.b !== prevSeq) return null;
  const next = { ...prev } as unknown as Obj;

  if (d.v) for (const k in d.v) next[k] = d.v[k];
  if (d.vx) for (const k of d.vx) delete next[k];

  if (d.r) {
    for (const key of FRAME_RECORD_KEYS) {
      const rd = d.r[key];
      if (!rd) continue;
      if (rd.z) { delete next[key]; continue; }
      const rec: Record<string, Obj> = { ...((next[key] as Record<string, Obj> | undefined) ?? {}) };
      if (rd.x) for (const id of rd.x) delete rec[id];
      if (rd.u) {
        for (const id in rd.u) {
          const old = rec[id];
          if (!old) continue;
          const patch = rd.u[id];
          const ent: Obj = { ...old };
          for (const f in patch) {
            if (f === '~') continue;
            ent[f] = patch[f];
          }
          const gone = patch['~'];
          if (Array.isArray(gone)) for (const f of gone) delete ent[f as string];
          rec[id] = ent;
        }
      }
      if (rd.a) for (const id in rd.a) rec[id] = rd.a[id];
      next[key] = rec;
    }
  }

  if (d.t || d.dg) {
    const dungeon = { ...prev.dungeon } as GameState['dungeon'] & Obj;
    if (d.dg) for (const k in d.dg) (dungeon as Obj)[k] = d.dg[k];
    if (d.t && d.t.length > 0) {
      const tiles = dungeon.tiles.slice();
      const copied = new Set<number>();
      for (let i = 0; i + 2 < d.t.length; i += 3) {
        const x = d.t[i] as number, y = d.t[i + 1] as number;
        if (!tiles[y]) continue;
        if (!copied.has(y)) { tiles[y] = tiles[y].slice(); copied.add(y); }
        tiles[y][x] = d.t[i + 2] as GameState['dungeon']['tiles'][number][number];
      }
      dungeon.tiles = tiles;
    }
    next.dungeon = dungeon;
  }
  return next as unknown as GameState;
}

/**
 * The encoder's memory of what it last sent. Holds private copies (the
 * server's live entity objects are mutated in place between ticks).
 */
export class StateEncoder {
  // Random start: a client holding a frame from another room (or a restarted
  // server) can never match a base by accident.
  private seq = Math.floor(Math.random() * 1e9);
  private sent: Obj | null = null;
  private records: Record<string, Map<string, Obj>> = {};
  private tilesRef: unknown = null;
  private tiles: string[][] = [];
  private dungeonRest: Obj = {};

  get lastSeq(): number { return this.seq; }

  /** Forget everything: the next frame is a keyframe. */
  reset(): void {
    this.sent = null;
  }

  /**
   * Encode the next frame. `keyframe` forces a full state (it also re-bases
   * the stream, so it is sent to everyone who gets the following deltas).
   * Returns the delta for this tick and, when asked, the matching keyframe;
   * both carry the same sequence number.
   */
  encode(state: GameState, wantKeyframe: boolean): { delta: StateFrame | null; key: StateFrame | null } {
    const base = this.seq;
    const s = ++this.seq;
    const st = state as unknown as Obj;
    if (!this.sent) {
      this.remember(st);
      return { delta: null, key: { s, f: state } };
    }
    const d: StateDelta = {};
    const prev = this.sent;

    // Top-level scalars and small objects.
    for (const k in st) {
      if (k === 'dungeon' || (FRAME_RECORD_KEYS as readonly string[]).includes(k)) continue;
      const v = st[k];
      if (v === undefined) continue;
      if (!jsonEqualQ(prev[k], v)) {
        (d.v ??= {})[k] = v;
        prev[k] = quantClone(v);
      }
    }
    for (const k in prev) {
      if (k === 'dungeon' || (FRAME_RECORD_KEYS as readonly string[]).includes(k)) continue;
      if (st[k] === undefined) { (d.vx ??= []).push(k); delete prev[k]; }
    }

    // Entity records.
    for (const key of FRAME_RECORD_KEYS) {
      const cur = st[key] as Record<string, Obj> | undefined;
      const mem = this.records[key];
      if (cur === undefined) {
        if (mem && mem.size > 0 || prev[key] !== undefined) {
          (d.r ??= {})[key] = { z: 1 };
          mem?.clear();
          delete prev[key];
        }
        continue;
      }
      prev[key] = true;
      const rd: RecordDelta = {};
      for (const id in cur) {
        const ent = cur[id];
        const old = mem.get(id);
        if (!old) {
          const copy = quantClone(ent) as Obj;
          mem.set(id, copy);
          (rd.a ??= {})[id] = copy;
          continue;
        }
        let patch: Obj | null = null;
        for (const f in ent) {
          const v = ent[f];
          if (v === undefined) continue;
          const q = typeof v === 'number' ? quant(v) : v;
          if (q === old[f]) continue;
          if (typeof q === 'object' && q !== null && jsonEqualQ(old[f], q)) continue;
          const c = typeof q === 'object' ? quantClone(q) : q;
          (patch ??= {})[f] = c;
          old[f] = c;
        }
        let gone: string[] | null = null;
        for (const f in old) {
          if (ent[f] === undefined) { (gone ??= []).push(f); delete old[f]; }
        }
        if (gone) (patch ??= {})['~'] = gone;
        if (patch) (rd.u ??= {})[id] = patch;
      }
      for (const id of mem.keys()) {
        if (!(id in cur)) { (rd.x ??= []).push(id); mem.delete(id); }
      }
      if (rd.a || rd.u || rd.x) (d.r ??= {})[key] = rd;
    }

    // Dungeon: a new grid (new floor) goes whole, otherwise changed cells.
    const dg = state.dungeon;
    if (dg.tiles !== this.tilesRef || dg.width !== this.dungeonRest.width || dg.height !== this.dungeonRest.height) {
      this.rememberDungeon(dg);
      d.dg = { ...dg } as unknown as Obj;
    } else {
      for (let y = 0; y < dg.tiles.length; y++) {
        const row = dg.tiles[y], mine = this.tiles[y];
        for (let x = 0; x < row.length; x++) {
          if (row[x] !== mine[x]) { (d.t ??= []).push(x, y, row[x]); mine[x] = row[x]; }
        }
      }
      for (const k in dg) {
        if (k === 'tiles') continue;
        const v = (dg as unknown as Obj)[k];
        if (!jsonEqualQ(this.dungeonRest[k], v)) {
          (d.dg ??= {})[k] = v;
          this.dungeonRest[k] = quantClone(v);
        }
      }
    }

    const delta: StateFrame = { s, b: base, d };
    return { delta, key: wantKeyframe ? { s, f: state } : null };
  }

  private remember(st: Obj): void {
    const prev: Obj = {};
    for (const k in st) {
      if (k === 'dungeon' || (FRAME_RECORD_KEYS as readonly string[]).includes(k)) continue;
      if (st[k] !== undefined) prev[k] = quantClone(st[k]);
    }
    for (const key of FRAME_RECORD_KEYS) {
      const m = new Map<string, Obj>();
      const cur = st[key] as Record<string, Obj> | undefined;
      if (cur) {
        prev[key] = true;
        for (const id in cur) m.set(id, quantClone(cur[id]) as Obj);
      }
      this.records[key] = m;
    }
    this.rememberDungeon((st as unknown as GameState).dungeon);
    this.sent = prev;
  }

  private rememberDungeon(dg: GameState['dungeon']): void {
    this.tilesRef = dg.tiles;
    this.tiles = dg.tiles.map((row) => row.slice());
    const rest: Obj = {};
    for (const k in dg) if (k !== 'tiles') rest[k] = quantClone((dg as unknown as Obj)[k]);
    this.dungeonRest = rest;
  }
}

/** jsonEqual against a stored (already rounded) copy, rounding the live side. */
function jsonEqualQ(stored: Json, live: Json): boolean {
  if (typeof live === 'number') return stored === quant(live);
  if (typeof live !== 'object' || live === null) return stored === live;
  if (typeof stored !== 'object' || stored === null) return false;
  if (Array.isArray(live)) {
    if (!Array.isArray(stored) || stored.length !== live.length) return false;
    for (let i = 0; i < live.length; i++) if (!jsonEqualQ(stored[i], live[i])) return false;
    return true;
  }
  if (Array.isArray(stored)) return false;
  const s = stored as Obj, l = live as Obj;
  let nl = 0;
  for (const k in l) {
    if (l[k] === undefined) continue;
    nl++;
    if (!jsonEqualQ(s[k], l[k])) return false;
  }
  let ns = 0;
  for (const k in s) if (s[k] !== undefined) ns++;
  return ns === nl;
}
