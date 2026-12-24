/**
 * SoundManager — the game's whole audio: score, sound effects, ambience.
 *
 * All synthesis (Web Audio), no samples. Singleton, created lazily; the
 * AudioContext itself is only created by a user gesture (`unlock`, or the first
 * sound a click plays) because browsers — iOS above all — refuse to start one
 * otherwise.
 *
 * Pieces:
 *   engine/mixer.ts       master bus: glue compressor, shelf, limiter, reverb
 *   engine/MusicEngine.ts themes on decks, look-ahead scheduler, crossfades
 *   engine/kit.ts         instruments and drums shared by music and jingles
 *   engine/sfx.ts         transient / body / tail building blocks
 *   music/director.ts     game state → theme, intensity, boss phase, low health
 *
 * SFX discipline: every effect goes through `begin()`, which applies its
 * cooldown, ducks the score by a per-sound amount, pans and attenuates by world
 * position, and takes a slot from a fixed voice budget (stealing the oldest
 * with a 15 ms fade when full). Pitch is varied a few percent and some sounds
 * round-robin between timbres, so the hundredth hit does not sound like the first.
 */
import { AudioKit, playInstrument } from './engine/kit';
import { Mixer } from './engine/mixer';
import { MusicEngine } from './engine/MusicEngine';
import { fm, noise, noiseSwell, swell, tone, transient } from './engine/sfx';
import { directMusic, smoothIntensity, TelegraphWatcher, type MusicDirection } from './music/director';
import { CueWatcher, IMPACT_KINDS, type Cue } from './cues';
import { actThemeFor, bossThemeFor, type StingerId, type ThemeId } from './music/themes';
import type { GamePhase, GameState } from '../../../shared/types';
import { COOP_ROOM_DONE } from '../../../shared/coop';
import { CHAIN_LENGTH } from '../../../shared/moves';
import { POWER_UP_ORDER } from '../../../shared/powerups';
import type { WeaponKind, WeaponRarity } from '../../../shared/weapons';

/**
 * How far each sound pushes the music down, 0..1. Anything not listed gets the
 * default. Footsteps and UI ticks are 0 — a score that flinches every time you
 * take a step is worse than no ducking at all.
 */
const DUCK_DEPTH: Record<string, number> = {
  footstep: 0,
  buttonClick: 0,
  uiHover: 0,
  deny: 0,
  telegraph: 0,
  telegraphHeavy: 0.06,
  heartbeat: 0,
  menuOpen: 0.1,
  menuClose: 0.1,
  hit: 0.12,
  monsterHurt: 0.16,
  playerHurt: 0.32,
  criticalHit: 0.3,
  block: 0.22,
  levelUp: 0.4,
  ultimate: 0.5,
  bossAppear: 0.6,
  brewBlast: 0.35,
  groundSlam: 0.32,
  lootEpic: 0.35,
  roomCleared: 0.25,
  // State cues: the big moments push the score down, the swarm tells barely do.
  poiseBreak: 0.5,
  phaseCard: 0.45,
  bossExhaust: 0.2,
  dangerImpact: 0.14,
  rankSting: 0.5,
  ghostReturn: 0.3,
  reviveDone: 0.3,
  killConfirm: 0.06,
  bleedBeat: 0,
  allyBeat: 0,
  ghostAmb: 0,
  reviveTick: 0,
  orbSpawn: 0.04,
  fuseTick: 0,
};
/**
 * How many voices of one sound may ring at once. In a swarm the same cue
 * fires many times within its cooldown window across ids (hits on different
 * targets); past this many the newcomer is dropped instead of stealing a slot.
 */
const MAX_SAME_DEFAULT = 3;
const MAX_SAME: Record<string, number> = {
  hit: 4, monsterHurt: 3, killConfirm: 2, houndLeap: 2, brood: 2, crystalRing: 2, dangerImpact: 3,
  orbSpawn: 1, orbExpire: 1, memoryRise: 1, memoryLine: 1, orbTaken: 1, emberPulse: 2, telegraph: 3, telegraphHeavy: 1, fuseTick: 2,
};
const DUCK_DEPTH_DEFAULT = 0.1;
/** Seconds for the score to come back up after a duck. */
const DUCK_RELEASE_S = 0.45;

type SfxOpts = { x?: number; y?: number; vol?: number; variation?: number };
type Slot = { g: GainNode | null; start: number; end: number; id: string };
type Voice = { t: number; out: GainNode; p: number; rr: number; k: AudioKit; slot: Slot };

const PENTA = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
const midiToHz = (m: number): number => 440 * Math.pow(2, (m - 69) / 12);

export class SoundManager {
  private static instance: SoundManager;

  private ctx: AudioContext | null = null;
  private mixer: Mixer | null = null;
  private kit: AudioKit | null = null;
  private music: MusicEngine | null = null;

  private masterVolume = 0.5;
  private sfxVolume = 0.7;
  private musicVolume = 0.3;
  private muted = false;
  private hidden = false;

  private lastPlayTime: Map<string, number> = new Map();
  private slots: Slot[] = [];
  private rr = 0;

  // Listener (local player) in tiles.
  private lx = 0;
  private ly = 0;
  private hasListener = false;

  // Music direction.
  private dir: MusicDirection | null = null;
  private appliedTheme: ThemeId | null = null;
  private appliedVariant = 0;
  private appliedBossType = '';
  private smoothed = 0;
  private appliedIntensity = -1;
  private appliedLowHealth = -1;
  private lastSyncMs = 0;
  private holdUntilMs = 0;
  private lastPhase: GamePhase | null = null;
  private manualTheme: { theme: ThemeId | null; variant: number } | null = null;
  private telegraphs = new TelegraphWatcher();
  /** Gameplay cues read off state differences (cues.ts). */
  private cueWatch = new CueWatcher();
  private cueTick = 0;
  private wasDodging = false;
  /** Co-op cues already played (state diff): last ping id, synergy seq, emote seq, vote / roll / room. */
  private coopPing = 0;
  private coopFx = 0;
  private coopEmote = 0;
  private coopVote = -2;
  private coopRollDone = 0;
  private coopRoomsDone = 0;
  private coopTick = 0;
  // Hamleler: rising edges read from the state (no socket event).
  private wasFocus = 0;
  private lastAttackSeen = 0;
  /** Güç Küreleri: bitmask of the local player's active powers last sync. */
  private powerMask = 0;
  /** Boss phase-change beat already voiced for this boss phase. */
  private phaseShiftKey = '';
  private lastHeartbeatMs = 0;

  // Ambience.
  private ambTimers: ReturnType<typeof setTimeout>[] = [];
  private roomTone: { src: AudioBufferSourceNode; g: GainNode } | null = null;
  private ambFloor = 0;

  private unlockHandler: (() => void) | null = null;
  private visHandler: (() => void) | null = null;

  static getInstance(): SoundManager {
    if (!SoundManager.instance) SoundManager.instance = new SoundManager();
    return SoundManager.instance;
  }

  private constructor() {}

  // ===========================================================================
  // Context and bus
  // ===========================================================================

  private isCoarse(): boolean {
    return typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  }

  private getContext(): AudioContext | null {
    if (!this.ctx) {
      // Safari before 14.1 only has the prefixed constructor.
      const AC: typeof AudioContext | undefined = typeof AudioContext !== 'undefined'
        ? AudioContext
        : (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      try {
        this.ctx = new AC({ latencyHint: 'interactive' });
      } catch {
        try { this.ctx = new AC(); } catch { return null; }
      }
      const ctx = this.ctx;
      const coarse = this.isCoarse();
      this.lastPlayTime.clear();
      // Phones: a shorter reverb tail (convolution is the audio thread's
      // biggest cost), fewer music voices, and a longer scheduling horizon so
      // a slow frame does not leave a gap in the music.
      this.mixer = new Mixer(ctx, ctx.destination, coarse ? 1.4 : 2.6);
      this.kit = new AudioKit(ctx);
      this.music = new MusicEngine(this.kit, this.mixer.musicIn, this.mixer.musicVerbIn, { voiceCap: coarse ? 24 : 44, lookahead: coarse ? 0.45 : 0.3 });
      const cap = coarse ? 16 : 24;
      for (let i = 0; i < cap; i++) this.slots.push({ g: null, start: 0, end: 0, id: '' });
      this.applyVolumes(true);
      this.music.start();
      this.installLifecycle();
      // Anything decided before the context existed applies now.
      if (this.dir) this.applyDirection(this.dir, 0);
      else if (this.manualTheme) this.music.setTheme(this.manualTheme.theme, this.manualTheme.variant, 1.5);
    }
    if (this.ctx.state === 'suspended' && !this.hidden) {
      void this.ctx.resume().catch(() => undefined);
    }
    return this.ctx;
  }

  /**
   * Create/resume the context inside a user gesture. iOS also wants a buffer
   * played from inside the gesture before it lets the context make sound.
   */
  unlock(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    try {
      const b = ctx.createBuffer(1, 1, ctx.sampleRate);
      const s = ctx.createBufferSource();
      s.buffer = b;
      s.connect(ctx.destination);
      s.start(0);
    } catch { /* ignore */ }
  }

  private installLifecycle(): void {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    // Resume on any later gesture too (iOS suspends on interruptions, calls, etc.).
    const onGesture = () => {
      if (this.ctx && this.ctx.state !== 'running' && !this.hidden) void this.ctx.resume().catch(() => undefined);
    };
    this.unlockHandler = onGesture;
    window.addEventListener('pointerdown', onGesture, { passive: true });
    window.addEventListener('touchend', onGesture, { passive: true });
    window.addEventListener('keydown', onGesture);
    // A hidden tab goes quiet and suspends the context (saves battery on phones).
    const onVis = () => {
      const ctx = this.ctx;
      if (!ctx || !this.mixer) return;
      this.hidden = document.visibilityState === 'hidden';
      const g = this.mixer.master.gain;
      const now = ctx.currentTime;
      g.cancelScheduledValues(now);
      g.setValueAtTime(g.value, now);
      if (this.hidden) {
        g.linearRampToValueAtTime(0, now + 0.08);
        setTimeout(() => { if (this.hidden && this.ctx) void this.ctx.suspend().catch(() => undefined); }, 120);
      } else {
        void ctx.resume().catch(() => undefined);
        g.linearRampToValueAtTime(this.muted ? 0 : this.masterVolume, now + 0.25);
      }
    };
    this.visHandler = onVis;
    document.addEventListener('visibilitychange', onVis);
  }

  private applyVolumes(immediate = false): void {
    const ctx = this.ctx;
    const m = this.mixer;
    if (!ctx || !m) return;
    const now = ctx.currentTime;
    const set = (p: AudioParam, v: number) => {
      if (immediate) { p.value = v; return; }
      p.cancelScheduledValues(now);
      p.setValueAtTime(p.value, now);
      p.setTargetAtTime(v, now, 0.04);
    };
    set(m.master.gain, this.muted || this.hidden ? 0 : this.masterVolume);
    set(m.sfxIn.gain, this.sfxVolume);
    set(m.ambIn.gain, this.sfxVolume * 0.8);
    // Music volume curve: the slider is perceptual, gain is not.
    const mv = (this.musicVolume * this.musicVolume * 1.6 + this.musicVolume * 0.4) * 0.85; // [music-breath] a notch under the effects
    set(m.musicIn.gain, mv);
    set(m.musicVerbIn.gain, mv);
  }

  // ===========================================================================
  // Voices
  // ===========================================================================

  /**
   * Milliseconds on the audio clock once the context exists (sounds are
   * scheduled on it, so cooldowns should be measured on it too), else wall time.
   */
  private clockMs(): number {
    if (this.ctx) return this.ctx.currentTime * 1000;
    return typeof performance !== 'undefined' ? performance.now() : Date.now();
  }

  private canPlay(id: string, cooldownMs: number): boolean {
    const now = this.clockMs();
    // Default must be -Infinity, not 0: the clock counts from its own start, so
    // a 0 default swallowed the first play of every throttled sound.
    const last = this.lastPlayTime.get(id) ?? -Infinity;
    if (now - last < cooldownMs) return false;
    this.lastPlayTime.set(id, now);
    return true;
  }

  /** Dip the score under a sound; only ever deepens an existing duck. */
  private duckForSfx(id: string): void {
    const depth = DUCK_DEPTH[id] ?? DUCK_DEPTH_DEFAULT;
    if (depth <= 0) return;
    this.duck(depth, DUCK_RELEASE_S, 0.02);
  }

  private duck(depth: number, release: number, attack: number): void {
    const ctx = this.ctx;
    const m = this.mixer;
    if (!ctx || !m) return;
    const now = ctx.currentTime;
    const target = 1 - clamp(depth, 0, 1);
    const g = m.musicDuck.gain;
    if (g.value <= target) return;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.linearRampToValueAtTime(target, now + attack);
    g.linearRampToValueAtTime(1, now + attack + release);
  }

  /** Duck the music/ambience briefly — boss dialogue, phase changes, ultimates. */
  duckMusic(durationMs = 400, depth = 0.4): void {
    if (!this.getContext()) return;
    this.duck(depth, Math.max(0.1, durationMs / 1000), 0.08);
  }

  /**
   * Open a voice for one sound effect. Applies cooldown, ducking, panning and
   * distance, and the voice budget. Returns null when the sound should not play.
   */
  private begin(id: string, cooldownMs: number, opts: SfxOpts = {}): Voice | null {
    const ctx = this.getContext();
    if (!ctx || !this.mixer || !this.kit || this.hidden) return null;
    // Same-sound cap: a swarm must not stack a dozen identical voices.
    const now0 = ctx.currentTime;
    const cap = MAX_SAME[id] ?? MAX_SAME_DEFAULT;
    let same = 0;
    for (let i = 0; i < this.slots.length; i++) if (this.slots[i].id === id && this.slots[i].end > now0) same++;
    if (same >= cap) return null;
    if (!this.canPlay(id, cooldownMs)) return null;
    let gain = opts.vol ?? 1;
    let pan = 0;
    if (opts.x !== undefined && opts.y !== undefined && this.hasListener) {
      const dx = opts.x - this.lx;
      const dy = opts.y - this.ly;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d > 26) return null;
      pan = clamp(dx / 11, -0.75, 0.75);
      gain *= 1 / (1 + Math.max(0, d - 5) / 9);
    }
    this.duckForSfx(id);
    const t = ctx.currentTime + 0.002;
    const out = ctx.createGain();
    out.gain.value = gain;
    if (pan !== 0 && typeof ctx.createStereoPanner === 'function') {
      const p = ctx.createStereoPanner();
      p.pan.value = pan;
      out.connect(p);
      p.connect(this.mixer.sfxIn);
    } else {
      out.connect(this.mixer.sfxIn);
    }
    const slot = this.takeSlot(t);
    slot.g = out;
    slot.start = t;
    slot.end = t + 0.5;
    slot.id = id;
    const variation = opts.variation ?? 0.06;
    return { t, out, p: 1 + (Math.random() * 2 - 1) * variation, rr: this.rr++ % 3, k: this.kit, slot };
  }

  private takeSlot(t: number): Slot {
    let oldest = this.slots[0];
    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i];
      if (s.end <= t) return s;
      if (s.start < oldest.start) oldest = s;
    }
    // Budget full: steal the oldest voice with a short fade (no click).
    const g = oldest.g;
    if (g) {
      g.gain.cancelScheduledValues(t);
      g.gain.setValueAtTime(g.gain.value, t);
      g.gain.linearRampToValueAtTime(0, t + 0.015);
    }
    return oldest;
  }

  private done(v: Voice, end: number): void {
    v.slot.end = end;
  }

  /** Notes of the current key's major pentatonic, from `base` semitones above the tonic. */
  private keyNote(step: number, octave = 0): number {
    const tonic = this.music?.currentKey().tonic ?? 60;
    const t = 60 + (((tonic % 12) + 12) % 12);
    const s = PENTA[((step % PENTA.length) + PENTA.length) % PENTA.length] + Math.floor(step / PENTA.length) * 24;
    return t + s + octave * 12;
  }

  // ===========================================================================
  // Music direction
  // ===========================================================================

  /**
   * Call on every game state update. Picks the theme, eases intensity, follows
   * the boss phase and the local player's health, pans to the local player, and
   * fires the audio cues derived from state (attack telegraphs, dodge, heartbeat).
   */
  syncWithState(phase: GamePhase, state: GameState | null, localId: string | null): void {
    const me = state && localId ? state.players[localId] : undefined;
    if (me) {
      this.lx = me.position.x;
      this.ly = me.position.y;
      this.hasListener = true;
    }
    const dir = directMusic(phase, state, localId);
    this.lastPhase = phase;
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const dt = this.lastSyncMs ? Math.min(1, (nowMs - this.lastSyncMs) / 1000) : 0;
    this.lastSyncMs = nowMs;
    this.dir = dir;
    if (!this.ctx) return; // nothing audible before a gesture
    this.applyDirection(dir, dt);

    if (!state || !me || (phase !== 'playing' && phase !== 'boss')) return;
    // Attack telegraphs: an audio cue that lands on the hit.
    const n = this.telegraphs.update(state, this.lx, this.ly, localId ?? '');
    for (let i = 0; i < n && i < 3; i++) {
      const c = this.telegraphs.cues[i];
      this.playTelegraph(c.lead, c.x, c.y, c.boss, c.heavy);
    }
    if (state.coop) this.syncCoop(state);
    // Gameplay cues from state differences (monster tells, dangers, orbs, bosses, bleeding, ghosts, revives).
    if (state.tick < this.cueTick) this.cueWatch.reset();
    this.cueTick = state.tick;
    const nc = this.cueWatch.update(state, localId as string, nowMs);
    for (let i = 0; i < nc; i++) this.playCue(this.cueWatch.cues[i]);
    if (me.dodging && !this.wasDodging && me.alive) this.playDodge();
    this.wasDodging = me.dodging;
    // Hamleler: Kusursuz Kaçış / Savuşturma light up focus; a finisher is the
    // third step of the chain. Both read off the state, no event of their own.
    const focus = me.focus ?? 0;
    if (focus > this.wasFocus + 1 && me.alive) {
      if (me.dodging) this.playPerfectDodge(); else this.playParry();
    }
    this.wasFocus = focus;
    if (me.lastAttackTime !== this.lastAttackSeen) {
      if (this.lastAttackSeen !== 0 && me.chain === CHAIN_LENGTH && me.alive) this.playFinisher();
      this.lastAttackSeen = me.lastAttackTime;
    }
    // Güç Küreleri: a rising chime when a power arrives, a soft fall when it ends.
    let mask = 0;
    const powers = me.powers;
    if (powers) for (let i = 0; i < POWER_UP_ORDER.length; i++) if (powers[POWER_UP_ORDER[i]] !== undefined) mask |= 1 << i;
    if (mask !== this.powerMask) {
      if (mask & ~this.powerMask) this.playPowerUp();
      else if (this.powerMask & ~mask) this.playPowerDown();
      this.powerMask = mask;
    }
    // Boss phase change: a roar under the title card (the music cue comes from game:boss_phase).
    for (const id in state.monsters) {
      const m = state.monsters[id];
      if (m.phaseShift === undefined || !m.alive) continue;
      const key = `${id}:${m.bossPhase}`;
      if (key !== this.phaseShiftKey) {
        this.phaseShiftKey = key;
        this.playBossRoar(m.position.x, m.position.y, m.desperate === true);
      }
      break;
    }
    // Heartbeat under low health, faster as it drops.
    if (me.alive && dir.lowHealth > 0.3) {
      const period = 1050 - dir.lowHealth * 450;
      if (nowMs - this.lastHeartbeatMs > period) {
        this.lastHeartbeatMs = nowMs;
        this.playHeartbeat(dir.lowHealth);
      }
    }
  }

  /** Co-op cues from `state.coop` (no socket event): new ping, synergy, emote, vote result, roll result, room opened. */
  private syncCoop(state: GameState): void {
    const c = state.coop;
    if (!c) return;
    // A new room / run counts from zero again.
    if (state.tick < this.coopTick) {
      this.coopPing = 0; this.coopFx = 0; this.coopEmote = 0; this.coopVote = -2; this.coopRollDone = 0; this.coopRoomsDone = 0;
    }
    this.coopTick = state.tick;
    let newest = -1;
    for (let i = 0; i < c.pings.length; i++) if (c.pings[i].id > this.coopPing && (newest < 0 || c.pings[i].id > c.pings[newest].id)) newest = i;
    if (newest >= 0) {
      const pg = c.pings[newest];
      this.coopPing = pg.id;
      this.playPing(pg.kind === 'danger' || pg.kind === 'help', pg.x, pg.y);
    }
    for (let i = 0; i < c.fx.length; i++) {
      const f = c.fx[i];
      if (f.seq > this.coopFx) {
        this.coopFx = f.seq;
        this.playSynergy(f.id === 'ortak_hamle', f.x, f.y);
      }
    }
    for (let i = 0; i < c.emotes.length; i++) {
      const e = c.emotes[i];
      if (e.seq > this.coopEmote) {
        this.coopEmote = e.seq;
        this.playEmote();
      }
    }
    const vote = c.vote;
    const voteKey = vote ? (vote.result >= 0 ? vote.id * 2 + 1 : vote.id * 2) : -2;
    if (vote && voteKey !== this.coopVote) {
      if (vote.result < 0) this.playMenuOpen();
      else this.playLootJingle('rare');
    }
    this.coopVote = voteKey;
    for (let i = 0; i < c.rolls.length; i++) {
      const r = c.rolls[i];
      if (r.winner && r.id > this.coopRollDone) {
        this.coopRollDone = r.id;
        this.playLootJingle('common');
      }
    }
    let done = 0;
    for (let i = 0; i < c.rooms.length; i++) if (c.rooms[i].status === COOP_ROOM_DONE) done++;
    if (done > this.coopRoomsDone) this.playChestOpen();
    this.coopRoomsDone = done;
  }

  /** Ping: two soft bell notes in key (a warning falls, the rest rise). */
  playPing(warn = false, x?: number, y?: number): void {
    const v = this.begin('ping', 110, { x, y, variation: 0 });
    if (!v) return;
    const { k, out, t } = v;
    const a = this.keyNote(warn ? 5 : 2, 1);
    const b = this.keyNote(warn ? 2 : 5, 1);
    let end = playInstrument(k, 'bell', out, t, a, 0.12, 0.38);
    end = Math.max(end, playInstrument(k, 'bell', out, t + 0.09, b, 0.22, 0.42));
    this.done(v, end);
  }

  /** Team synergy: a bright chord swell; a joint move adds a low boom. */
  playSynergy(big = false, x?: number, y?: number): void {
    const v = this.begin('synergy', 260, { x, y, variation: 0 });
    if (!v) return;
    const { k, out, t } = v;
    const root = this.keyNote(0, 0);
    let end = t;
    for (const s of [0, 4, 7, 12]) end = Math.max(end, playInstrument(k, 'bell', out, t + (s === 12 ? 0.06 : 0), root + s, 0.35, 0.36));
    end = Math.max(end, noiseSwell(k, out, t, 0.25, 0.04, 'highpass', 3500, 9000));
    if (big) {
      transient(k, out, t, 0.25, 1200);
      end = Math.max(end, tone(k, out, t, 'sine', 90, 40, 0.45, 0.3));
      for (const s of [0, 7]) end = Math.max(end, playInstrument(k, 'brass', out, t + 0.03, root - 12 + s, 0.4, 0.5));
    }
    this.done(v, end);
  }

  /** Emote bubble: a short marimba blip. */
  playEmote(): void {
    const v = this.begin('emote', 200, { variation: 0.03 });
    if (!v) return;
    const { k, out, t } = v;
    this.done(v, playInstrument(k, 'marimba', out, t, this.keyNote(4, 1), 0.08, 0.32));
  }

  private applyDirection(dir: MusicDirection, dt: number): void {
    const music = this.music;
    if (!music) return;
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.smoothed = dt === 0 && this.appliedTheme === null ? dir.intensity : smoothIntensity(this.smoothed, dir.intensity, dt);

    const themeChanged = dir.theme !== this.appliedTheme || dir.variant !== this.appliedVariant;
    if (themeChanged) {
      const wasBoss = this.appliedTheme?.startsWith('boss_') ?? false;
      const isBoss = dir.theme?.startsWith('boss_') ?? false;
      const ending = this.lastPhase === 'victory' || this.lastPhase === 'defeat' || this.lastPhase === 'game_over';
      if (wasBoss && !isBoss && !ending && this.appliedBossType !== 'boss_demon') {
        // A boss just fell: a short brass "it's over", then the act theme returns.
        this.playStinger('bossDown', true);
        this.holdUntilMs = nowMs + 2600;
      }
      if (nowMs >= this.holdUntilMs) {
        const fade = isBoss ? 0.9 : wasBoss ? 2.4 : dir.theme === this.appliedTheme ? 3 : 1.8;
        if (isBoss) this.smoothed = Math.max(this.smoothed, dir.intensity);
        music.setIntensity(this.smoothed);
        this.appliedIntensity = this.smoothed;
        music.setBossPhase(dir.bossPhase);
        music.setTheme(dir.theme, dir.variant, fade);
        this.appliedTheme = dir.theme;
        this.appliedVariant = dir.variant;
        this.appliedBossType = dir.bossType;
      }
    }
    if (Math.abs(this.smoothed - this.appliedIntensity) > 0.015) {
      music.setIntensity(this.smoothed);
      this.appliedIntensity = this.smoothed;
    }
    if (this.appliedTheme?.startsWith('boss_')) music.setBossPhase(dir.bossPhase);
    if (Math.abs(dir.lowHealth - this.appliedLowHealth) > 0.04) {
      music.setLowHealth(dir.lowHealth);
      this.appliedLowHealth = dir.lowHealth;
    }
  }

  /** Composed one-shot over (or instead of) the score, transposed to the playing key. */
  private playStinger(id: StingerId, fadeMusic: boolean): void {
    const music = this.music;
    if (!music || this.hidden) return;
    music.playStinger(id, { fadeMusic });
    if (fadeMusic) {
      this.appliedTheme = null;
      this.appliedVariant = 0;
    }
  }

  // --- Legacy direct controls (the director normally drives these) ---

  playFloorMusic(floor: number): void {
    const a = actThemeFor(floor);
    this.manualTheme = { theme: a.theme, variant: a.variant };
    if (!this.dir && this.music) this.music.setTheme(a.theme, a.variant, 1.8);
  }

  playBossMusic(type = 'boss_forge_guardian'): void {
    const theme = bossThemeFor(type);
    this.manualTheme = { theme, variant: 0 };
    if (!this.dir && this.music) this.music.setTheme(theme, 0, 0.9);
  }

  playBossPhaseMusic(phase: number): void {
    // Same numbering as MonsterState.bossPhase (the event only fires for > 0).
    this.music?.setBossPhase(Math.max(0, phase));
    this.duck(0.35, 0.6, 0.05);
  }

  stopMusic(): void {
    this.manualTheme = null;
    this.music?.setTheme(null, 0, 1.2);
    this.appliedTheme = null;
  }

  // ===========================================================================
  // SFX — attacks
  // ===========================================================================

  /** The local player's basic attack, voiced per weapon. */
  playWeaponSwing(kind: WeaponKind, x?: number, y?: number): void {
    const v = this.begin('swing', 70, { x, y, variation: 0.07 });
    if (!v) return;
    const { k, out, t, p } = v;
    let end = t;
    const E = (e: number) => { if (e > end) end = e; };
    switch (kind) {
      case 'sword':
      case 'saber': {
        const hi = kind === 'saber' ? 1.3 : 1;
        E(noise(k, out, t, 0.13, 0.26, 'bandpass', 900 * p * hi, 1.1, 3400 * p * hi, 0.02));
        E(fm(k, out, t + 0.03, 1700 * p * hi, 1.41, 1.2, 0.2, 0.035));
        E(tone(k, out, t, 'sine', 190 * p, 90 * p, 0.07, 0.14));
        break;
      }
      case 'daggers': {
        E(noise(k, out, t, 0.06, 0.2, 'bandpass', 2200 * p, 1.4, 5200 * p, 0.01));
        E(noise(k, out, t + 0.07, 0.06, 0.18, 'bandpass', 2600 * p, 1.4, 5800 * p, 0.01));
        E(fm(k, out, t + 0.02, 3100 * p, 1.41, 0.8, 0.08, 0.02));
        break;
      }
      case 'axe':
      case 'mace': {
        E(noise(k, out, t, 0.24, 0.32, 'lowpass', 260 * p, 1.2, 1300 * p, 0.05));
        E(tone(k, out, t + 0.05, 'sine', 130 * p, 52 * p, 0.14, 0.22));
        if (kind === 'mace') E(fm(k, out, t + 0.06, 600 * p, 1.5, 1, 0.12, 0.03));
        break;
      }
      case 'spear': {
        E(noise(k, out, t, 0.1, 0.26, 'bandpass', 1600 * p, 1.2, 650 * p, 0.005));
        E(tone(k, out, t, 'triangle', 320 * p, 170 * p, 0.07, 0.12));
        E(tone(k, out, t + 0.01, 'sine', 2600 * p, 1800 * p, 0.09, 0.03));
        break;
      }
      case 'bow':
      case 'twin_bow': {
        const shots = kind === 'twin_bow' ? 2 : 1;
        for (let s = 0; s < shots; s++) {
          const ts = t + s * 0.055;
          const d = s ? 1.06 : 1;
          E(fm(k, out, ts, 205 * p * d, 2, 2.2, 0.16, 0.09));
          E(tone(k, out, ts, 'triangle', 410 * p * d, 395 * p * d, 0.1, 0.1));
          E(tone(k, out, ts + 0.03, 'sine', 2700 * p, 1900 * p, 0.14, 0.03));
          E(noise(k, out, ts + 0.02, 0.07, 0.06, 'highpass', 5200, 0.7));
        }
        break;
      }
      case 'crossbow': {
        E(transient(k, out, t, 0.3, 2400));
        E(noise(k, out, t, 0.035, 0.24, 'bandpass', 2500 * p, 2));
        E(tone(k, out, t, 'sine', 170 * p, 80 * p, 0.07, 0.2));
        E(fm(k, out, t + 0.01, 150 * p, 2, 2.5, 0.14, 0.07));
        break;
      }
      case 'staff_fire': {
        E(noise(k, out, t, 0.26, 0.26, 'lowpass', 420 * p, 1, 1900 * p, 0.03));
        E(tone(k, out, t, 'sawtooth', 95 * p, 300 * p, 0.24, 0.045, 0.03));
        for (let i = 0; i < 3; i++) E(noise(k, out, t + 0.05 + Math.random() * 0.15, 0.015, 0.1, 'highpass', 3200, 0.7));
        break;
      }
      case 'staff_frost': {
        E(fm(k, out, t, 1600 * p, 3.01, 2, 0.3, 0.05));
        E(noise(k, out, t, 0.2, 0.08, 'highpass', 6000, 0.7, undefined, 0.04));
        E(tone(k, out, t, 'sine', 2400 * p, 3300 * p, 0.15, 0.035));
        break;
      }
      case 'tome': {
        E(transient(k, out, t, 0.18, 3000));
        E(tone(k, out, t, 'square', 1300 * p, 320 * p, 0.12, 0.035));
        E(noise(k, out, t, 0.1, 0.16, 'bandpass', 3200 * p, 3));
        E(noise(k, out, t + 0.05, 0.06, 0.1, 'bandpass', 4200 * p, 3));
        break;
      }
      case 'staff_holy':
      case 'lantern': {
        const base = (kind === 'lantern' ? 660 : 520) * p;
        E(tone(k, out, t, 'sine', base, base, 0.3, 0.05, 0.02));
        E(tone(k, out, t + 0.01, 'sine', base * 1.26, base * 1.26, 0.3, 0.04, 0.02));
        E(tone(k, out, t + 0.02, 'sine', base * 1.5, base * 1.5, 0.32, 0.035, 0.02));
        E(noise(k, out, t, 0.2, 0.04, 'highpass', 7000, 0.7, undefined, 0.03));
        break;
      }
      case 'shuriken': {
        E(noise(k, out, t, 0.14, 0.24, 'bandpass', 3600 * p, 4, 2800 * p));
        E(tone(k, out, t, 'square', 900 * p, 1400 * p, 0.12, 0.016));
        E(transient(k, out, t, 0.1, 4000));
        break;
      }
      case 'flask_acid':
      case 'flask_fire':
      case 'bomb': {
        E(noise(k, out, t, 0.12, 0.28, 'bandpass', 800 * p, 1, 1700 * p, 0.01));
        E(fm(k, out, t + 0.02, 2800 * p, 1.5, 1, 0.08, 0.06));
        if (kind === 'bomb') E(noise(k, out, t, 0.25, 0.05, 'highpass', 5000, 0.7, undefined, 0.02));
        break;
      }
    }
    this.done(v, end);
  }

  playSwordSlash(): void { this.playWeaponSwing('sword'); }
  playArrowShoot(): void { this.playWeaponSwing('bow'); }
  playFireball(): void { this.playWeaponSwing('staff_fire'); }
  playHolyBolt(): void { this.playWeaponSwing('staff_holy'); }
  playDaggerSlash(): void { this.playWeaponSwing('daggers'); }
  playFlaskThrow(x?: number, y?: number): void { this.playWeaponSwing('flask_acid', x, y); }

  // ===========================================================================
  // SFX — skills (ClassFx)
  // ===========================================================================

  playShadowStep(x?: number, y?: number): void {
    const v = this.begin('shadowStep', 150, { x, y });
    if (!v) return;
    const { k, out, t, p } = v;
    noise(k, out, t, 0.2, 0.22, 'bandpass', 3200 * p, 1.5, 500 * p, 0.01);
    this.done(v, tone(k, out, t, 'sine', 420 * p, 110 * p, 0.22, 0.09));
  }

  playBladeStorm(x?: number, y?: number): void {
    const v = this.begin('bladeStorm', 400, { x, y });
    if (!v) return;
    const { k, out, t, p } = v;
    let end = t;
    for (let i = 0; i < 6; i++) {
      const ts = t + i * 0.06;
      end = Math.max(end, noise(k, out, ts, 0.07, 0.17, 'bandpass', (1800 + i * 300) * p, 1.4, (4800 + i * 200) * p, 0.008));
      if (i % 2 === 0) end = Math.max(end, fm(k, out, ts + 0.01, 2600 * p, 1.41, 0.8, 0.1, 0.025));
    }
    this.done(v, end);
  }

  playFlaskBurst(x?: number, y?: number): void {
    const v = this.begin('flaskBurst', 90, { x, y });
    if (!v) return;
    const { k, out, t, p } = v;
    fm(k, out, t, 3000 * p, 3.3, 2, 0.16, 0.05);
    transient(k, out, t, 0.18, 3500);
    this.done(v, noise(k, out, t + 0.01, 0.22, 0.2, 'lowpass', 1400 * p, 1, 300));
  }

  playAcidPool(x?: number, y?: number): void {
    const v = this.begin('acidPool', 150, { x, y });
    if (!v) return;
    const { k, out, t, p } = v;
    let end = noise(k, out, t, 0.5, 0.07, 'highpass', 3000, 0.7, undefined, 0.08);
    for (let i = 0; i < 4; i++) {
      const ts = t + 0.05 + i * 0.09 + Math.random() * 0.04;
      end = Math.max(end, tone(k, out, ts, 'sine', 300 * p * (1 + i * 0.15), 900 * p, 0.05, 0.05));
    }
    this.done(v, end);
  }

  playBrewBlast(x?: number, y?: number): void {
    const v = this.begin('brewBlast', 150, { x, y });
    if (!v) return;
    const { k, out, t, p } = v;
    transient(k, out, t, 0.35, 1800);
    tone(k, out, t, 'sine', 95 * p, 34, 0.5, 0.45);
    noise(k, out, t, 0.6, 0.38, 'lowpass', 1800 * p, 0.8, 200);
    for (let i = 0; i < 4; i++) noise(k, out, t + 0.08 + Math.random() * 0.3, 0.02, 0.08, 'highpass', 3000, 0.7);
    this.done(v, t + 0.62);
  }

  playGroundSlam(x?: number, y?: number): void {
    const v = this.begin('groundSlam', 150, { x, y });
    if (!v) return;
    const { k, out, t, p } = v;
    transient(k, out, t, 0.28, 1500);
    tone(k, out, t, 'sine', 72 * p, 30, 0.42, 0.55);
    noise(k, out, t, 0.36, 0.34, 'lowpass', 420, 0.8);
    for (let i = 0; i < 5; i++) noise(k, out, t + 0.1 + Math.random() * 0.25, 0.03, 0.06, 'bandpass', 1500 + Math.random() * 1500, 2);
    this.done(v, t + 0.45);
  }

  playBlink(x?: number, y?: number): void {
    const v = this.begin('blink', 120, { x, y });
    if (!v) return;
    const { k, out, t, p } = v;
    swell(k, out, t, 'sine', 600 * p, 2400 * p, 0.14, 0.06);
    noiseSwell(k, out, t, 0.14, 0.08, 'highpass', 2000, 8000);
    this.done(v, fm(k, out, t + 0.14, 1800 * p, 1.5, 1.2, 0.22, 0.04));
  }

  playTrapSet(x?: number, y?: number): void {
    const v = this.begin('trapSet', 120, { x, y });
    if (!v) return;
    const { k, out, t, p } = v;
    transient(k, out, t, 0.16, 3000);
    tone(k, out, t, 'square', 620 * p, 600 * p, 0.02, 0.03);
    this.done(v, transient(k, out, t + 0.07, 0.14, 3500));
  }

  playTrapSnap(x?: number, y?: number): void {
    const v = this.begin('trapSnap', 90, { x, y });
    if (!v) return;
    const { k, out, t, p } = v;
    noise(k, out, t, 0.05, 0.36, 'bandpass', 2100 * p, 1.2);
    tone(k, out, t, 'sine', 160 * p, 70, 0.08, 0.2);
    this.done(v, fm(k, out, t, 720 * p, 2.4, 2.2, 0.18, 0.07));
  }

  playHolyWard(x?: number, y?: number): void {
    const v = this.begin('holyWard', 200, { x, y });
    if (!v) return;
    const { k, out, t } = v;
    const root = this.keyNote(0, 0);
    let end = t;
    for (const iv of [0, 4, 7, 12]) end = Math.max(end, playInstrument(k, 'choir', out, t, root + iv, 0.35, 0.5));
    end = Math.max(end, playInstrument(k, 'bell', out, t + 0.05, root + 19, 0.2, 0.4));
    this.done(v, end);
  }

  playWardBreak(x?: number, y?: number): void {
    const v = this.begin('wardBreak', 150, { x, y });
    if (!v) return;
    const { k, out, t, p } = v;
    transient(k, out, t, 0.2, 4000);
    fm(k, out, t, 2400 * p, 3.1, 3, 0.3, 0.06);
    this.done(v, noise(k, out, t, 0.22, 0.14, 'highpass', 4500, 0.7, 2500));
  }

  playSmokeBomb(x?: number, y?: number): void {
    const v = this.begin('smokeBomb', 150, { x, y });
    if (!v) return;
    const { k, out, t, p } = v;
    tone(k, out, t, 'sine', 120 * p, 55, 0.12, 0.22);
    this.done(v, noise(k, out, t, 0.45, 0.26, 'lowpass', 1000 * p, 0.8, 280, 0.02));
  }

  playFrostFlask(x?: number, y?: number): void {
    const v = this.begin('frostFlask', 150, { x, y });
    if (!v) return;
    const { k, out, t, p } = v;
    fm(k, out, t, 2600 * p, 3.7, 2.5, 0.25, 0.05);
    let end = noise(k, out, t, 0.35, 0.08, 'highpass', 5500, 0.7, undefined, 0.02);
    for (let i = 0; i < 4; i++) end = Math.max(end, tone(k, out, t + 0.04 + i * 0.05, 'sine', (3000 + Math.random() * 1500) * p, 3600 * p, 0.04, 0.03));
    this.done(v, end);
  }

  playPotionPuff(x?: number, y?: number): void {
    const v = this.begin('potionPuff', 150, { x, y });
    if (!v) return;
    const { k, out, t, p } = v;
    noise(k, out, t, 0.2, 0.08, 'bandpass', 1200 * p, 1, 600, 0.02);
    tone(k, out, t + 0.03, 'sine', 380 * p, 820 * p, 0.05, 0.05);
    this.done(v, tone(k, out, t + 0.1, 'sine', 460 * p, 980 * p, 0.05, 0.04));
  }

  // ===========================================================================
  // SFX — impacts
  // ===========================================================================

  /** Plain physical hit: crack + pitched thump + a little crunch + a low tail. */
  playHit(x?: number, y?: number): void {
    const v = this.begin('hit', 55, { x, y, variation: 0.09 });
    if (!v) return;
    const { k, out, t, p, rr } = v;
    const body = [150, 128, 172][rr];
    transient(k, out, t, 0.32, 2400 + rr * 300);
    tone(k, out, t, 'sine', body * p, body * 0.42 * p, 0.09, 0.32);
    noise(k, out, t, 0.06, 0.22, 'bandpass', 1100 * p, 1.2);
    this.done(v, noise(k, out, t + 0.01, 0.16, 0.07, 'lowpass', 700, 0.7));
  }

  /** Critical: harder crack, sub thump, a metallic "shing" and a sparkle rising out of it. */
  playCriticalHit(x?: number, y?: number): void {
    const v = this.begin('criticalHit', 90, { x, y, variation: 0.04 });
    if (!v) return;
    const { k, out, t, p } = v;
    transient(k, out, t, 0.45, 3200);
    tone(k, out, t, 'sine', 115 * p, 40, 0.15, 0.46);
    noise(k, out, t, 0.08, 0.3, 'bandpass', 1600 * p, 1.1);
    fm(k, out, t + 0.005, 2200 * p, 2.76, 2.5, 0.38, 0.07);
    const end = tone(k, out, t + 0.03, 'sine', 1400 * p, 2900 * p, 0.12, 0.045);
    this.done(v, Math.max(end, t + 0.4));
  }

  /**
   * Sınıf teknikleri (CLASS_TECHS): her tekniğin adı yazıldığında kendi tınısı —
   * eskiden "Blok" sesini çalıyordu. kind: impact (Kalkan İtmesi), blade (Arkadan
   * Vuruş), whoosh (Vur-Kaç), pierce (Sıçrama Atışı, Arkan Mızrağı, Kutsanmış Ok),
   * frost (Donmuş Asit), steam (Erime).
   */
  playTechStrike(kind: 'impact' | 'blade' | 'whoosh' | 'pierce' | 'frost' | 'steam', x?: number, y?: number): void {
    const v = this.begin('tech_' + kind, 110, { x, y, variation: 0.03 });
    if (!v) return;
    const { k, out, t, p } = v;
    let end = t + 0.3;
    if (kind === 'impact') {
      transient(k, out, t, 0.5, 1400);
      tone(k, out, t, 'sine', 95 * p, 38, 0.22, 0.5);
      fm(k, out, t, 520 * p, 1.41, 3, 0.32, 0.16);
      end = noise(k, out, t, 0.14, 0.26, 'lowpass', 900 * p, 0.7, 240);
    } else if (kind === 'blade') {
      transient(k, out, t, 0.32, 4200);
      noise(k, out, t, 0.09, 0.28, 'bandpass', 5200 * p, 2.2, 1800);
      fm(k, out, t + 0.01, 1800 * p, 2.76, 2, 0.18, 0.1);
      end = tone(k, out, t + 0.02, 'triangle', 980 * p, 1960 * p, 0.1, 0.06);
    } else if (kind === 'whoosh') {
      end = noise(k, out, t, 0.2, 0.22, 'bandpass', 700 * p, 1.4, 3600, 0.03);
      tone(k, out, t + 0.04, 'sine', 660 * p, 990 * p, 0.12, 0.05);
    } else if (kind === 'pierce') {
      transient(k, out, t, 0.24, 5000);
      fm(k, out, t, 2400 * p, 3.5, 2.2, 0.26, 0.12);
      end = tone(k, out, t, 'sine', 1200 * p, 3400 * p, 0.16, 0.08);
      noise(k, out, t, 0.12, 0.12, 'highpass', 4500, 0.7);
    } else if (kind === 'frost') {
      transient(k, out, t, 0.26, 3800);
      fm(k, out, t, 2900 * p, 3.7, 3.4, 0.4, 0.12);
      fm(k, out, t + 0.06, 3700 * p, 3.7, 2.4, 0.32, 0.08);
      end = noise(k, out, t, 0.3, 0.12, 'highpass', 6000, 0.8);
    } else {
      transient(k, out, t, 0.22, 2400);
      tone(k, out, t, 'sine', 180 * p, 70, 0.16, 0.22);
      end = noise(k, out, t + 0.02, 0.34, 0.2, 'bandpass', 2400 * p, 0.9, 7000, 0.02);
    }
    this.done(v, Math.max(end, t + 0.3));
  }

  playFireHit(x?: number, y?: number): void {
    const v = this.begin('fireHit', 70, { x, y });
    if (!v) return;
    const { k, out, t, p } = v;
    transient(k, out, t, 0.22, 2000);
    tone(k, out, t, 'sine', 140 * p, 60, 0.1, 0.24);
    noise(k, out, t, 0.2, 0.24, 'bandpass', 950 * p, 1, 320);
    tone(k, out, t, 'sawtooth', 170 * p, 60 * p, 0.14, 0.04);
    this.done(v, noise(k, out, t + 0.05 + Math.random() * 0.05, 0.02, 0.12, 'highpass', 3200, 0.7));
  }

  playIceHit(x?: number, y?: number): void {
    const v = this.begin('iceHit', 70, { x, y });
    if (!v) return;
    const { k, out, t, p } = v;
    transient(k, out, t, 0.24, 3500);
    tone(k, out, t, 'sine', 170 * p, 80, 0.07, 0.2);
    fm(k, out, t, 2600 * p, 3.7, 3, 0.22, 0.06);
    let end = noise(k, out, t, 0.12, 0.14, 'highpass', 5000, 0.7);
    for (let i = 0; i < 3; i++) end = Math.max(end, tone(k, out, t + 0.02 + i * 0.03, 'sine', (3000 + i * 600) * p, 3400 * p, 0.04, 0.03));
    this.done(v, Math.max(end, t + 0.23));
  }

  playPoisonHit(x?: number, y?: number): void {
    const v = this.begin('poisonHit', 70, { x, y });
    if (!v) return;
    const { k, out, t, p } = v;
    transient(k, out, t, 0.18, 1800);
    noise(k, out, t, 0.14, 0.26, 'lowpass', 650 * p, 1.2, 200);
    tone(k, out, t, 'triangle', 210 * p, 90 * p, 0.18, 0.13);
    this.done(v, tone(k, out, t + 0.05, 'sine', 400 * p, 920 * p, 0.05, 0.045));
  }

  playHolyHit(x?: number, y?: number): void {
    const v = this.begin('holyHit', 70, { x, y });
    if (!v) return;
    const { k, out, t, p } = v;
    transient(k, out, t, 0.2, 3000);
    tone(k, out, t, 'sine', 160 * p, 75, 0.08, 0.2);
    this.done(v, fm(k, out, t, 1040 * p, 2, 1.5, 0.4, 0.05));
  }

  /** A blocked hit: a parry clang. */
  playBlock(x?: number, y?: number): void {
    const v = this.begin('block', 90, { x, y });
    if (!v) return;
    const { k, out, t, p } = v;
    transient(k, out, t, 0.36, 3000);
    fm(k, out, t, 900 * p, 2.76, 3, 0.45, 0.085);
    this.done(v, fm(k, out, t, 1350 * p, 1.41, 2, 0.3, 0.05));
  }

  /** An attack that whiffed (smoke, dodge). */
  playMiss(x?: number, y?: number): void {
    const v = this.begin('miss', 80, { x, y });
    if (!v) return;
    this.done(v, noise(v.k, v.out, v.t, 0.16, 0.24, 'bandpass', 700 * v.p, 1.3, 2600 * v.p, 0.03));
  }

  /** Hamleler — Kusursuz Kaçış: time catches its breath; a glassy rising shimmer. */
  playPerfectDodge(): void {
    const v = this.begin('perfectDodge', 250);
    if (!v) return;
    const { k, out, t } = v;
    noise(k, out, t, 0.3, 0.12, 'bandpass', 600, 1.4, 4200, 0.02);
    let end = t;
    for (let i = 0; i < 3; i++) {
      end = Math.max(end, playInstrument(k, 'bell', out, t + 0.04 + i * 0.06, this.keyNote(i * 2 + 4, 1), 0.14, 0.45));
    }
    this.done(v, end);
  }

  /** Hamleler — Savuşturma: a bright double clang with a ringing tail. */
  playParry(): void {
    const v = this.begin('parry', 250);
    if (!v) return;
    const { k, out, t, p } = v;
    transient(k, out, t, 0.5, 4200);
    fm(k, out, t, 1200 * p, 2.76, 4, 0.6, 0.1);
    fm(k, out, t + 0.05, 1800 * p, 1.41, 2.5, 0.5, 0.06);
    this.done(v, playInstrument(k, 'bell', out, t + 0.06, this.keyNote(7, 1), 0.2, 0.5));
  }

  /** Hamleler — Bitiriş: a low whoomp under the swing, so the third blow lands heavier. */
  playFinisher(): void {
    const v = this.begin('finisher', 120, { variation: 0.04 });
    if (!v) return;
    const { k, out, t, p } = v;
    tone(k, out, t, 'sine', 110 * p, 42, 0.16, 0.34);
    this.done(v, noise(k, out, t, 0.18, 0.2, 'bandpass', 380 * p, 1.1, 1500 * p, 0.02));
  }

  /** The local player's roll. */
  playDodge(): void {
    const v = this.begin('dodge', 150);
    if (!v) return;
    const { k, out, t, p } = v;
    noise(k, out, t, 0.2, 0.24, 'bandpass', 420 * p, 1.2, 1700 * p, 0.04);
    this.done(v, noise(k, out, t + 0.02, 0.08, 0.05, 'highpass', 3200, 0.7));
  }

  /** Rising arpeggio in key, one note more per tier. */
  playComboTier(tier: number): void {
    const v = this.begin('comboTier', 200);
    if (!v) return;
    const { k, out, t } = v;
    let end = t;
    const notes = 1 + clamp(tier, 1, 3);
    for (let i = 0; i < notes; i++) {
      end = Math.max(end, playInstrument(k, 'pluck', out, t + i * 0.055, this.keyNote(tier * 2 + i, 1), 0.12, 0.7));
    }
    end = Math.max(end, playInstrument(k, 'bell', out, t + notes * 0.055, this.keyNote(tier * 2 + notes, 1), 0.2, 0.45));
    this.done(v, end);
  }

  playPlayerHurt(): void {
    const v = this.begin('playerHurt', 160, { variation: 0.05 });
    if (!v) return;
    const { k, out, t, p } = v;
    transient(k, out, t, 0.3, 1600);
    tone(k, out, t, 'sine', 95 * p, 40, 0.16, 0.38);
    noise(k, out, t, 0.1, 0.2, 'lowpass', 1300, 0.8);
    // A grunt: a falling saw through a vowel-ish band.
    const ctx = k.ctx;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 750; bp.Q.value = 3;
    bp.connect(out);
    this.done(v, tone(k, bp, t + 0.01, 'sawtooth', 230 * p, 120 * p, 0.13, 0.1));
  }

  /** A monster died: a wet thud, a creature cry, and a soft in-key chime that says "kill". */
  playMonsterHurt(x?: number, y?: number): void {
    const v = this.begin('monsterHurt', 70, { x, y, variation: 0.1 });
    if (!v) return;
    const { k, out, t, p, rr } = v;
    tone(k, out, t, 'sine', 125 * p, 45, 0.2, 0.3);
    noise(k, out, t, 0.2, 0.2, 'lowpass', 900 * p, 0.9, 200);
    tone(k, out, t + 0.01, rr === 1 ? 'triangle' : 'square', (480 + rr * 90) * p, 120 * p, 0.15, 0.025);
    const chime = playInstrument(k, 'marimba', out, t + 0.04, this.keyNote(4 + rr, 1), 0.1, 0.32);
    this.done(v, Math.max(chime, t + 0.25));
  }

  playDeath(): void {
    const v = this.begin('death', 400);
    if (!v) return;
    const { k, out, t } = v;
    const root = this.keyNote(0, 0);
    tone(k, out, t, 'sine', 90, 30, 0.6, 0.4);
    let end = t;
    const minor = [12, 7, 3, 0];
    for (let i = 0; i < minor.length; i++) end = Math.max(end, playInstrument(k, 'bell', out, t + 0.12 * i, root + minor[i], 0.3, 0.45));
    this.done(v, end);
  }

  // ===========================================================================
  // SFX — loot and progress
  // ===========================================================================

  /** Rarity jingle in the playing key: common two notes, rare an arpeggio, epic a fanfare. */
  playLootJingle(rarity: WeaponRarity | 'common' = 'common'): void {
    const id = rarity === 'epic' ? 'lootEpic' : rarity === 'rare' ? 'lootRare' : 'lootCommon';
    const v = this.begin(id, 120, { variation: 0 });
    if (!v) return;
    const { k, out, t } = v;
    let end = t;
    if (rarity === 'common') {
      end = Math.max(end, playInstrument(k, 'marimba', out, t, this.keyNote(3, 1), 0.1, 0.6));
      end = Math.max(end, playInstrument(k, 'marimba', out, t + 0.07, this.keyNote(5, 1), 0.15, 0.65));
    } else if (rarity === 'rare') {
      const steps = [0, 2, 3, 5];
      for (let i = 0; i < steps.length; i++) end = Math.max(end, playInstrument(k, 'bell', out, t + i * 0.07, this.keyNote(steps[i], 1), 0.2, 0.5));
      end = Math.max(end, noise(k, out, t + 0.1, 0.4, 0.04, 'highpass', 7000, 0.7, undefined, 0.15));
    } else {
      const steps = [0, 2, 3, 5, 7, 8];
      for (let i = 0; i < steps.length; i++) end = Math.max(end, playInstrument(k, 'bell', out, t + i * 0.06, this.keyNote(steps[i], 1), 0.25, 0.5));
      for (const s of [0, 2, 3]) end = Math.max(end, playInstrument(k, 'strings', out, t + 0.3, this.keyNote(s, 0), 0.6, 0.6));
      end = Math.max(end, noiseSwell(k, out, t, 0.36, 0.06, 'highpass', 3000, 9000));
      end = Math.max(end, tone(k, out, t + 0.36, 'sine', 80, 40, 0.3, 0.2));
    }
    this.done(v, end);
  }

  playLootPickup(): void { this.playLootJingle('common'); }

  playGoldPickup(): void {
    const v = this.begin('goldPickup', 60, { variation: 0.02 });
    if (!v) return;
    const { k, out, t, p } = v;
    tone(k, out, t, 'triangle', 1976 * p, 1976 * p, 0.06, 0.07);
    fm(k, out, t + 0.05, 2637 * p, 2.0, 0.6, 0.18, 0.04);
    this.done(v, tone(k, out, t + 0.05, 'triangle', 2637 * p, 2637 * p, 0.16, 0.07));
  }

  /** Güç Küresi alındı: hızlı yükselen arpej + parıltı. */
  playPowerUp(): void {
    const v = this.begin('powerUp', 200, { variation: 0 });
    if (!v) return;
    const { k, out, t } = v;
    const root = this.keyNote(0, 1);
    let end = t;
    const arp = [0, 7, 12, 19];
    for (let i = 0; i < arp.length; i++) end = Math.max(end, playInstrument(k, 'bell', out, t + i * 0.05, root + arp[i], 0.35, 0.45));
    end = Math.max(end, noiseSwell(k, out, t, 0.25, 0.05, 'highpass', 4000, 9000));
    this.done(v, end);
  }

  /** Güç bitti: yumuşak, inen iki nota. */
  playPowerDown(): void {
    const v = this.begin('powerDown', 300, { variation: 0 });
    if (!v) return;
    const { k, out, t } = v;
    const root = this.keyNote(0, 0);
    let end = playInstrument(k, 'pluck', out, t, root + 7, 0.2, 0.35);
    end = Math.max(end, playInstrument(k, 'pluck', out, t + 0.09, root, 0.3, 0.3));
    this.done(v, end);
  }

  /** Boss faz geçişi: alçak kükreme, gürleme; Çaresizlikte daha sert. */
  playBossRoar(x?: number, y?: number, desperate = false): void {
    const v = this.begin('bossRoar', 900, { x, y, variation: 0 });
    if (!v) return;
    const { k, out, t } = v;
    tone(k, out, t, 'sawtooth', desperate ? 120 : 95, 40, 0.9, 0.22);
    tone(k, out, t, 'sine', 60, 28, 1.1, 0.5);
    noise(k, out, t, 0.8, 0.22, 'lowpass', 500, 0.9, 180, 0.03);
    const end = noiseSwell(k, out, t + 0.05, 0.7, 0.1, 'bandpass', 300, 1200);
    this.done(v, Math.max(t + 1.1, end));
  }

  playHealthPotion(): void {
    const v = this.begin('healthPotion', 150);
    if (!v) return;
    const { k, out, t, p } = v;
    for (let i = 0; i < 3; i++) tone(k, out, t + i * 0.07, 'sine', 300 * p * (1 + i * 0.12), 720 * p, 0.06, 0.07);
    const root = this.keyNote(0, 1);
    let end = t;
    for (const s of [0, 4, 7]) end = Math.max(end, playInstrument(k, 'bell', out, t + 0.22, root + s, 0.3, 0.32));
    this.done(v, end);
  }

  playLevelUp(): void {
    const v = this.begin('levelUp', 300, { variation: 0 });
    if (!v) return;
    const { k, out, t } = v;
    const root = this.keyNote(0, 0);
    const arp = [0, 4, 7, 12, 16, 19, 24];
    let end = t;
    for (let i = 0; i < arp.length; i++) end = Math.max(end, playInstrument(k, 'pluck', out, t + i * 0.045, root + arp[i], 0.15, 0.7));
    const tc = t + arp.length * 0.045;
    for (const s of [12, 16, 19, 24]) end = Math.max(end, playInstrument(k, 'bell', out, tc, root + s, 0.6, 0.4));
    end = Math.max(end, noiseSwell(k, out, t, 0.3, 0.05, 'highpass', 3000, 9000));
    end = Math.max(end, tone(k, out, tc, 'sine', 90, 45, 0.4, 0.22));
    this.done(v, end);
  }

  /** Ultimate: a boom, a crash and a brass chord in key. */
  playUltimate(x?: number, y?: number): void {
    const v = this.begin('ultimate', 300, { x, y, variation: 0 });
    if (!v) return;
    const { k, out, t } = v;
    const root = this.keyNote(0, -1);
    transient(k, out, t, 0.4, 1500);
    tone(k, out, t, 'sine', 80, 30, 0.9, 0.5);
    noise(k, out, t, 1.4, 0.1, 'highpass', 4200, 0.6, undefined, 0.004);
    noise(k, out, t, 0.3, 0.24, 'bandpass', 600, 1, 3000, 0.02);
    let end = t + 1.4;
    for (const s of [0, 7, 12, 16]) end = Math.max(end, playInstrument(k, 'brass', out, t + 0.02, root + s, 0.5, 0.75));
    this.done(v, end);
  }

  playRoomCleared(): void {
    if (!this.getContext() || this.hidden) return;
    if (!this.canPlay('roomCleared', 800)) return;
    this.duckForSfx('roomCleared');
    this.music?.playStinger('roomCleared', { inKey: true });
  }

  playFloorComplete(): void {
    if (!this.getContext() || this.hidden) return;
    if (!this.canPlay('floorComplete', 1500)) return;
    this.duck(0.5, 1.6, 0.1);
    this.music?.playStinger('floorComplete', { inKey: true });
  }

  /** Boss enters: boom, an accelerating timpani roll and a low brass cluster swelling up. */
  playBossAppear(): void {
    const v = this.begin('bossAppear', 1000, { variation: 0 });
    if (!v) return;
    const { k, out, t } = v;
    // Clear the floor for the entrance; the boss theme comes in after.
    this.music?.setTheme(null, 0, 0.5);
    this.appliedTheme = null;
    this.holdUntilMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) + 1400;
    tone(k, out, t, 'sine', 70, 28, 1.6, 0.6);
    noise(k, out, t, 0.9, 0.28, 'lowpass', 260, 0.8, undefined, 0.01);
    const roll = [0, 0.32, 0.56, 0.74, 0.86, 0.95, 1.02];
    let end = t + 1.6;
    for (let i = 0; i < roll.length; i++) {
      end = Math.max(end, tone(k, out, t + roll[i], 'sine', 74, 68, 0.35, 0.18 + i * 0.04));
    }
    for (const m of [38, 39, 45]) end = Math.max(end, playInstrument(k, 'brass', out, t + 0.1, m, 1.1, 0.7));
    end = Math.max(end, noiseSwell(k, out, t + 0.2, 0.9, 0.12, 'highpass', 1500, 7000));
    this.done(v, end);
  }

  playVictory(): void {
    if (!this.getContext()) return;
    if (!this.canPlay('victory', 3000)) return;
    this.duck(0.6, 3, 0.05);
    this.playStinger('victory', true);
    this.holdUntilMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) + 5500;
  }

  playDefeat(): void {
    if (!this.getContext()) return;
    if (!this.canPlay('defeat', 3000)) return;
    this.playStinger('defeat', true);
    this.holdUntilMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) + 8500;
  }

  playDoorOpen(): void {
    const v = this.begin('doorOpen', 300);
    if (!v) return;
    const { k, out, t, p } = v;
    noise(k, out, t, 0.45, 0.16, 'lowpass', 300 * p, 2, 650 * p, 0.12);
    this.done(v, tone(k, out, t + 0.45, 'sine', 85 * p, 48, 0.16, 0.24));
  }

  playChestOpen(): void {
    const v = this.begin('chestOpen', 300);
    if (!v) return;
    const { k, out, t, p } = v;
    const ctx = k.ctx;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 6;
    bp.connect(out);
    tone(k, bp, t, 'sawtooth', 180 * p, 260 * p, 0.26, 0.18, 0.05);
    tone(k, out, t + 0.26, 'sine', 120 * p, 60, 0.12, 0.22);
    this.done(v, transient(k, out, t + 0.26, 0.2, 2000));
    // The jingle is its own voice so it can overlap the lid.
    setTimeout(() => this.playLootJingle('rare'), 280);
  }

  playStairsDescend(): void {
    const v = this.begin('stairsDescend', 1000);
    if (!v) return;
    const { k, out, t } = v;
    let end = t;
    for (let i = 0; i < 4; i++) {
      end = Math.max(end, noise(k, out, t + i * 0.16, 0.06, 0.12 - i * 0.02, 'lowpass', 700 - i * 100, 1));
      end = Math.max(end, tone(k, out, t + i * 0.16, 'sine', 110 - i * 10, 60, 0.06, 0.14 - i * 0.025));
    }
    end = Math.max(end, noise(k, out, t, 0.8, 0.08, 'bandpass', 1600, 1, 300, 0.1));
    this.done(v, end);
  }

  /** Footsteps by floor material: earth, silk, embers, temple stone. */
  playFootstep(floor = 1): void {
    const v = this.begin('footstep', 220, { variation: 0.12 });
    if (!v) return;
    const { k, out, t, p, rr } = v;
    let end: number;
    if (floor === 5) {
      end = noise(k, out, t, 0.05, 0.045, 'lowpass', 800 * p, 1.4);
    } else if (floor >= 8) {
      end = noise(k, out, t, 0.05, 0.05, 'bandpass', 600 * p, 1.6);
      if (floor === 8) end = Math.max(end, noise(k, out, t + 0.02, 0.03, 0.06, 'highpass', 3200, 0.7));
      if (floor >= 9) end = Math.max(end, noise(k, out, t + 0.14, 0.03, 0.025, 'lowpass', 600, 0.8));
    } else {
      end = noise(k, out, t, 0.05, 0.055, 'bandpass', (420 + rr * 140) * p, 1.8);
    }
    end = Math.max(end, tone(k, out, t, 'sine', 95 * p, 70, 0.03, 0.05));
    this.done(v, end);
  }

  // ===========================================================================
  // SFX — UI
  // ===========================================================================

  playButtonClick(): void {
    const v = this.begin('buttonClick', 40, { variation: 0.03 });
    if (!v) return;
    const { k, out, t, p } = v;
    noise(k, out, t, 0.012, 0.05, 'highpass', 4000, 0.7);
    this.done(v, tone(k, out, t, 'sine', 1700 * p, 1150 * p, 0.035, 0.08));
  }

  playUiHover(): void {
    // Never the sound that creates the context: hovering is not a gesture.
    if (!this.ctx) return;
    const v = this.begin('uiHover', 45, { variation: 0.02 });
    if (!v) return;
    this.done(v, tone(v.k, v.out, v.t, 'sine', 2300 * v.p, 2200 * v.p, 0.025, 0.022));
  }

  /** Reddedilen yetenek basışı (bekleme, mana, kilit): kısık, tok bir "olmaz". */
  playDeny(): void {
    const v = this.begin('deny', 220, { vol: 0.7 });
    if (!v) return;
    const { k, out, t } = v;
    tone(k, out, t, 'triangle', 190, 150, 0.05, 0.07);
    this.done(v, tone(k, out, t + 0.07, 'triangle', 150, 118, 0.07, 0.06));
  }

  playMenuOpen(): void {
    const v = this.begin('menuOpen', 150);
    if (!v) return;
    const { k, out, t } = v;
    playInstrument(k, 'marimba', out, t, this.keyNote(2, 1), 0.08, 0.4);
    this.done(v, playInstrument(k, 'marimba', out, t + 0.06, this.keyNote(4, 1), 0.1, 0.42));
  }

  playMenuClose(): void {
    const v = this.begin('menuClose', 150);
    if (!v) return;
    const { k, out, t } = v;
    playInstrument(k, 'marimba', out, t, this.keyNote(4, 1), 0.08, 0.4);
    this.done(v, playInstrument(k, 'marimba', out, t + 0.06, this.keyNote(2, 1), 0.1, 0.38));
  }

  // ===========================================================================
  // Cues derived from state
  // ===========================================================================

  /**
   * An attack is winding up `lead` seconds before it lands. A rising tone peaks
   * on the impact with a short tick exactly then — the ear can time a dodge on
   * it even when the telegraph is off screen. Bosses get a deeper, two-voice cue.
   */
  playTelegraph(lead: number, x?: number, y?: number, boss = false, heavy = false): void {
    // [heavy-tell] A heavy blow aimed at you: its own voice (one at a time), so a swarm of jabs never masks it.
    const id = boss ? 'telegraphBoss' : heavy ? 'telegraphHeavy' : 'telegraph';
    const v = this.begin(id, boss ? 250 : heavy ? 200 : 120, { x, y, variation: 0.03 });
    if (!v) return;
    const { k, out, t, p } = v;
    const L = clamp(lead, 0.15, 2);
    let end: number;
    if (heavy && !boss) {
      // Two low warning knocks up front, then a growl rising under the bright riser,
      // and a harder crack on the landing than a chip's.
      tone(k, out, t, 'square', 196 * p, 180 * p, 0.05, 0.05);
      tone(k, out, t + 0.09, 'square', 247 * p, 230 * p, 0.05, 0.05);
      swell(k, out, t, 'sawtooth', 98 * p, 220 * p, L, 0.05);
      swell(k, out, t, 'triangle', 600 * p, 1700 * p, L, 0.06);
      end = noiseSwell(k, out, t, L, 0.08, 'bandpass', 800, 4200, 1.5);
      end = Math.max(end, transient(k, out, t + L - 0.01, 0.14, 4000));
      end = Math.max(end, tone(k, out, t + L - 0.01, 'sine', 120 * p, 55 * p, 0.14, 0.1));
      this.done(v, end);
      return;
    }
    if (boss) {
      swell(k, out, t, 'sawtooth', 70 * p, 140 * p, L, 0.05);
      swell(k, out, t, 'triangle', 500 * p, 1500 * p, L, 0.05);
      end = noiseSwell(k, out, t, L, 0.07, 'bandpass', 600, 3800, 1.4);
    } else {
      swell(k, out, t, 'triangle', 700 * p, 1500 * p, L, 0.06);
      end = noiseSwell(k, out, t, L, 0.07, 'bandpass', 1000, 4200, 1.6);
    }
    end = Math.max(end, transient(k, out, t + L - 0.01, boss ? 0.16 : 0.1, 4500));
    this.done(v, end);
  }

  private playHeartbeat(severity: number): void {
    const v = this.begin('heartbeat', 300, { variation: 0 });
    if (!v) return;
    const { k, out, t } = v;
    const vol = 0.18 + severity * 0.2;
    tone(k, out, t, 'sine', 62, 42, 0.12, vol);
    this.done(v, tone(k, out, t + 0.17, 'sine', 56, 40, 0.14, vol * 0.75));
  }

  // ===========================================================================
  // Gameplay cues read off state (cues.ts)
  // ===========================================================================

  private playCue(c: Cue): void {
    const x = Number.isNaN(c.x) ? undefined : c.x;
    const y = Number.isNaN(c.y) ? undefined : c.y;
    switch (c.id) {
      case 'houndLeap': this.playHoundLeap(x, y); break;
      case 'nunPrayer': this.playNunPrayer(x, y); break;
      case 'prayerBroken': this.playPrayerBroken(x, y); break;
      case 'chainThrow': this.playChainThrow(x, y); break;
      case 'spearThrust': this.playSpearThrust(x, y); break;
      case 'starCollapse': this.playStarCollapse(x, y); break;
      case 'chainDrag': this.playChainDrag(x, y); break;
      case 'mortarWhistle': this.playMortarWhistle(c.a, x, y); break;
      case 'brood': this.playBrood(x, y); break;
      case 'vanish': this.playVanish(c.a === 1, x, y); break;
      case 'appear': this.playAppear(c.a === 1, x, y); break;
      case 'crystalRing': this.playCrystalRing(x, y); break;
      case 'brandMark': this.playBrandMark(c.a === 1, x, y); break;
      case 'brandLock': this.playBrandLock(c.a === 1, x, y); break;
      case 'emberPulse': this.playEmberPulse(x, y); break;
      case 'dangerImpact': this.playDangerImpact(c.a, x, y); break;
      case 'fuseTick': this.playFuseTick(c.a, x, y); break;
      case 'orbSpawn': this.playOrbSpawn(x, y); break;
      case 'orbTaken': this.playOrbTaken(x, y); break;
      case 'orbExpire': this.playOrbExpire(x, y); break;
      case 'memoryRise': this.playMemoryRise(x, y); break;
      case 'memoryLine': this.playMemoryLine(c.a, x, y); break;
      case 'bossExhaust': this.playBossExhaust(x, y); break;
      case 'poiseBreak': this.playPoiseBreak(x, y); break;
      case 'phaseCard': this.playPhaseCard(c.a === 1); break;
      case 'bleedBeat': this.playBleedBeat(c.a); break;
      case 'allyBeat': this.playAllyBeat(x, y); break;
      case 'ghostAmb': this.playGhostAmbience(); break;
      case 'ghostReturn': this.playGhostReturn(c.a === 1, x, y); break;
      case 'reviveTick': this.playReviveTick(c.a, x, y); break;
      case 'reviveDone': this.playReviveDone(c.a === 1, x, y); break;
    }
  }

  /** Mezar Kurdu atılışı: kısa hırıltı + hava yarılması. */
  playHoundLeap(x?: number, y?: number): void {
    const v = this.begin('houndLeap', 90, { x, y, variation: 0.1 });
    if (!v) return;
    const { k, out, t, p } = v;
    const bp = k.ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 520; bp.Q.value = 2.5;
    bp.connect(out);
    tone(k, bp, t, 'sawtooth', 150 * p, 85 * p, 0.16, 0.12);
    this.done(v, noise(k, out, t + 0.03, 0.16, 0.1, 'bandpass', 900, 1.2, 2600));
  }

  /** Kara Rahibe duası: kısık, tondaki koro + nefes — "kes beni". */
  playNunPrayer(x?: number, y?: number): void {
    const v = this.begin('nunPrayer', 600, { x, y, variation: 0 });
    if (!v) return;
    const { k, out, t } = v;
    let end = t;
    const steps = [0, 2, 4];
    for (let i = 0; i < steps.length; i++) end = Math.max(end, playInstrument(k, 'choir', out, t + i * 0.05, this.keyNote(steps[i], -1), 0.7, 0.22));
    end = Math.max(end, noiseSwell(k, out, t, 0.6, 0.03, 'bandpass', 900, 2200, 1.2));
    this.done(v, end);
  }

  /** Dua kesildi: cam çatlaması, inen ton. */
  playPrayerBroken(x?: number, y?: number): void {
    const v = this.begin('prayerBroken', 200, { x, y, variation: 0.04 });
    if (!v) return;
    const { k, out, t, p } = v;
    transient(k, out, t, 0.18, 3800);
    fm(k, out, t, 1400 * p, 2.76, 3, 0.28, 0.08);
    this.done(v, tone(k, out, t + 0.02, 'triangle', 700 * p, 180 * p, 0.3, 0.08));
  }

  /** Zincir atışı: metal şakırtısı + savrulma. */
  playChainThrow(x?: number, y?: number): void {
    const v = this.begin('chainThrow', 250, { x, y, variation: 0.05 });
    if (!v) return;
    const { k, out, t, p } = v;
    let end = noise(k, out, t, 0.22, 0.09, 'bandpass', 700, 1, 2400);
    for (let i = 0; i < 5; i++) end = Math.max(end, fm(k, out, t + 0.02 + i * 0.032, (1900 + i * 140) * p, 3.5, 2, 0.07, 0.05 - i * 0.006));
    this.done(v, end);
  }

  /** Taht Muhafızı'nın mızrak hamlesi: kısa hava yırtığı + çelik çınlaması. */
  playSpearThrust(x?: number, y?: number): void {
    const v = this.begin('spearThrust', 220, { x, y, variation: 0.04 });
    if (!v) return;
    const { k, out, t, p } = v;
    let end = noise(k, out, t, 0.13, 0.1, 'bandpass', 2600, 1.2, 900);
    end = Math.max(end, fm(k, out, t + 0.07, 2300 * p, 2.7, 1.8, 0.16, 0.06));
    this.done(v, end);
  }

  /** Yıldız Ruhu'nun Çöken Yıldızı: içe doğru inen üç cam ton (dıştan çekirdeğe). */
  playStarCollapse(x?: number, y?: number): void {
    const v = this.begin('starCollapse', 600, { x, y, variation: 0.02 });
    if (!v) return;
    const { k, out, t } = v;
    let end = t;
    for (let i = 0; i < 3; i++) end = Math.max(end, fm(k, out, t + i * 0.16, 1320 / (1 + i * 0.26), 2.01, 1.4, 0.5, 0.05));
    this.done(v, end);
  }

  /** Zincir çekişi: taşta sürtünme + ağır halkalar. */
  playChainDrag(x?: number, y?: number): void {
    const v = this.begin('chainDrag', 300, { x, y, variation: 0.05 });
    if (!v) return;
    const { k, out, t, p } = v;
    let end = noise(k, out, t, 0.42, 0.08, 'lowpass', 1600, 1.4, 500, 0.03);
    for (let i = 0; i < 4; i++) end = Math.max(end, fm(k, out, t + i * 0.09, 1100 * p, 3.5, 1.6, 0.09, 0.045));
    this.done(v, end);
  }

  /** Goblin Topçu havanı: inen ıslık, inişin tam anında biter (patlama dangerImpact'te). */
  playMortarWhistle(lead: number, x?: number, y?: number): void {
    const v = this.begin('mortarWhistle', 120, { x, y, variation: 0.04 });
    if (!v) return;
    const { k, out, t, p } = v;
    const L = clamp(lead, 0.25, 2);
    const o = k.ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(2300 * p, t);
    o.frequency.exponentialRampToValueAtTime(650 * p, t + L);
    const g = k.ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.035, t + 0.08);
    g.gain.linearRampToValueAtTime(0.06, t + L * 0.9);
    g.gain.exponentialRampToValueAtTime(0.0001, t + L + 0.03);
    o.connect(g); g.connect(out);
    o.start(t); o.stop(t + L + 0.06);
    this.done(v, t + L + 0.03);
  }

  /** Derin Döl yavrusu: ıslak şapırtı. */
  playBrood(x?: number, y?: number): void {
    const v = this.begin('brood', 120, { x, y, variation: 0.12 });
    if (!v) return;
    const { k, out, t, p } = v;
    noise(k, out, t, 0.12, 0.12, 'bandpass', 620 * p, 4, 300);
    tone(k, out, t, 'sine', 320 * p, 110 * p, 0.12, 0.14);
    this.done(v, tone(k, out, t + 0.07, 'sine', 240 * p, 90 * p, 0.1, 0.09));
  }

  /** Gölge Suikastçı kayboluyor (ya da Gulyabani toprağa giriyor). */
  playVanish(burrow: boolean, x?: number, y?: number): void {
    const v = this.begin('vanish', 150, { x, y, variation: 0.05 });
    if (!v) return;
    const { k, out, t, p } = v;
    if (burrow) {
      noise(k, out, t, 0.3, 0.12, 'lowpass', 900, 0.9, 200, 0.02);
      this.done(v, tone(k, out, t, 'sine', 140 * p, 50, 0.28, 0.18));
      return;
    }
    noiseSwell(k, out, t, 0.2, 0.06, 'highpass', 2200, 6500);
    this.done(v, tone(k, out, t, 'sine', 950 * p, 180 * p, 0.24, 0.07));
  }

  /** …ve arkanda beliriyor: keskin ön vuruş + yükselen çınlama. */
  playAppear(burrow: boolean, x?: number, y?: number): void {
    const v = this.begin('appear', 150, { x, y, variation: 0.05 });
    if (!v) return;
    const { k, out, t, p } = v;
    if (burrow) {
      transient(k, out, t, 0.14, 1400);
      noise(k, out, t, 0.25, 0.16, 'lowpass', 1400, 0.9, 300);
      this.done(v, tone(k, out, t, 'sine', 90 * p, 40, 0.25, 0.25));
      return;
    }
    transient(k, out, t, 0.2, 3600);
    tone(k, out, t, 'triangle', 220 * p, 980 * p, 0.12, 0.08);
    this.done(v, noise(k, out, t, 0.1, 0.08, 'bandpass', 3200, 1.5));
  }

  /** Kristal Dev halkaları: dışarı yürüyen cam çanlar. */
  playCrystalRing(x?: number, y?: number): void {
    const v = this.begin('crystalRing', 160, { x, y, variation: 0.02 });
    if (!v) return;
    const { k, out, t } = v;
    let end = t;
    for (let i = 0; i < 3; i++) end = Math.max(end, fm(k, out, t + i * 0.11, 1760 * (1 + i * 0.335), 1.41, 1.6, 0.55, 0.05));
    this.done(v, end);
  }

  /** Sapkın damgası: alçak, uğursuz çan (hedef sensen daha yakın ve yüksek). */
  playBrandMark(mine: boolean, x?: number, y?: number): void {
    const v = this.begin('brandMark', 300, mine ? { variation: 0 } : { x, y, variation: 0 });
    if (!v) return;
    const { k, out, t } = v;
    fm(k, out, t, 110, 1.5, 3, 0.8, mine ? 0.16 : 0.1);
    this.done(v, playInstrument(k, 'bell', out, t + 0.05, this.keyNote(1, -1), 0.4, mine ? 0.45 : 0.3));
  }

  /**
   * [blast-read] Fitil bipi: patlayacak şeyin yanıp sönmesiyle aynı vuruşta kısa,
   * kuru bir bip; patlamaya yaklaştıkça tizleşir ve sertleşir (`urgency` 0..1).
   */
  playFuseTick(urgency: number, x?: number, y?: number): void {
    const v = this.begin('fuseTick', 45, { x, y, variation: 0 });
    if (!v) return;
    const { k, out, t } = v;
    const u = clamp(urgency, 0, 1);
    const f = 1150 + u * 900;
    tone(k, out, t, 'triangle', f, f * 0.98, 0.05, 0.035 + u * 0.025);
    this.done(v, fm(k, out, t, f * 2, 1.41, 0.8 + u * 1.2, 0.035, 0.012 + u * 0.012));
  }

  /** Damga kilitlendi: iki tonlu alarm — "şimdi kaç". */
  playBrandLock(mine: boolean, x?: number, y?: number): void {
    const v = this.begin('brandLock', 250, mine ? { variation: 0 } : { x, y, variation: 0 });
    if (!v) return;
    const { k, out, t } = v;
    const vol = mine ? 0.09 : 0.055;
    fm(k, out, t, 880, 3.5, 2.4, 0.18, vol);
    this.done(v, fm(k, out, t + 0.14, 660, 3.5, 2.4, 0.26, vol));
  }

  /** Kor Elementali nabzı: emen nefes + itici gümleme + çıtırtı. */
  playEmberPulse(x?: number, y?: number): void {
    const v = this.begin('emberPulse', 250, { x, y, variation: 0.06 });
    if (!v) return;
    const { k, out, t, p } = v;
    noiseSwell(k, out, t, 0.14, 0.08, 'lowpass', 300, 1800);
    tone(k, out, t + 0.14, 'sine', 120 * p, 48, 0.28, 0.3);
    this.done(v, noise(k, out, t + 0.14, 0.3, 0.07, 'highpass', 3200, 0.7, 1800));
  }

  /** Bir tehlike alanı vurdu: türüne göre gövde. */
  playDangerImpact(kindIdx: number, x?: number, y?: number): void {
    const v = this.begin('dangerImpact', 70, { x, y, variation: 0.08 });
    if (!v) return;
    const { k, out, t, p } = v;
    const kind = IMPACT_KINDS[kindIdx] ?? 'rock';
    let end: number;
    switch (kind) {
      case 'blast':
      case 'brand':
      case 'void':
        transient(k, out, t, 0.3, 1800);
        tone(k, out, t, 'sine', 85 * p, 32, 0.4, 0.4);
        end = noise(k, out, t, 0.42, 0.24, 'lowpass', 1300, 0.8, 180);
        if (kind !== 'blast') end = Math.max(end, fm(k, out, t, kind === 'void' ? 70 : 140, 1.5, 4, 0.5, 0.08));
        break;
      case 'fire':
        end = noise(k, out, t, 0.38, 0.16, 'bandpass', 700, 0.9, 1800, 0.02);
        end = Math.max(end, tone(k, out, t, 'sine', 110 * p, 55, 0.25, 0.18));
        break;
      case 'venom':
      case 'plague':
        noise(k, out, t, 0.22, 0.13, 'lowpass', 1600, 1.2, 400);
        end = tone(k, out, t, 'sine', 260 * p, 90 * p, 0.18, 0.12);
        break;
      case 'crystal':
        transient(k, out, t, 0.14, 5000);
        end = fm(k, out, t, 2600 * p, 2.76, 2.5, 0.32, 0.06);
        end = Math.max(end, noise(k, out, t, 0.2, 0.06, 'highpass', 5200, 0.7));
        break;
      case 'web':
      case 'root':
        end = noise(k, out, t, 0.2, 0.1, 'bandpass', 500, 2, 250);
        break;
      default:
        transient(k, out, t, 0.2, 1200);
        tone(k, out, t, 'sine', 72 * p, 34, 0.32, 0.36);
        end = noise(k, out, t, 0.32, 0.2, 'lowpass', 520, 0.9, 160);
        break;
    }
    this.done(v, end);
  }

  /** Güç Küresi düştü: yumuşak parıltı. */
  playOrbSpawn(x?: number, y?: number): void {
    const v = this.begin('orbSpawn', 300, { x, y, variation: 0 });
    if (!v) return;
    const { k, out, t } = v;
    playInstrument(k, 'bell', out, t, this.keyNote(4, 1), 0.3, 0.32);
    this.done(v, noiseSwell(k, out, t, 0.3, 0.03, 'highpass', 5000, 9000));
  }

  /** Bir takım arkadaşı küreyi aldı (senin alışın playPowerUp). */
  playOrbTaken(x?: number, y?: number): void {
    const v = this.begin('orbTaken', 200, { x, y, variation: 0 });
    if (!v) return;
    const { k, out, t } = v;
    playInstrument(k, 'marimba', out, t, this.keyNote(5, 1), 0.1, 0.3);
    this.done(v, playInstrument(k, 'marimba', out, t + 0.06, this.keyNote(7, 1), 0.15, 0.32));
  }

  /** Küre söndü: inen küçük fısıltı. */
  playOrbExpire(x?: number, y?: number): void {
    const v = this.begin('orbExpire', 200, { x, y, variation: 0 });
    if (!v) return;
    const { k, out, t } = v;
    fm(k, out, t, 1200, 2, 1.2, 0.25, 0.04);
    this.done(v, tone(k, out, t, 'sine', 1200, 380, 0.3, 0.05));
  }

  /** [memory] Köz Anısı uyanır: harlanan soluk, ardından uzak iki çan. */
  playMemoryRise(x?: number, y?: number): void {
    const v = this.begin('memoryRise', 800, { x, y, variation: 0 });
    if (!v) return;
    const { k, out, t } = v;
    noiseSwell(k, out, t, 1.1, 0.05, 'bandpass', 380, 1500);
    playInstrument(k, 'bell', out, t + 0.35, this.keyNote(0, 0), 1.1, 0.3);
    this.done(v, playInstrument(k, 'bell', out, t + 0.62, this.keyNote(4, 0), 1.3, 0.24));
  }

  /** [memory] Sıradaki söz: tek yumuşak tını, konuşan değiştikçe iki perde arasında. */
  playMemoryLine(line: number, x?: number, y?: number): void {
    const v = this.begin('memoryLine', 400, { x, y, variation: 0 });
    if (!v) return;
    const { k, out, t } = v;
    this.done(v, playInstrument(k, 'bell', out, t, this.keyNote(line % 2 === 0 ? 2 : 4, 0), 0.5, 0.16));
  }

  /** Boss yoruldu: inen soluk + alçak gövde — "şimdi vur". */
  playBossExhaust(x?: number, y?: number): void {
    const v = this.begin('bossExhaust', 600, { x, y, variation: 0 });
    if (!v) return;
    const { k, out, t } = v;
    const bp = k.ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 380; bp.Q.value = 2;
    bp.connect(out);
    tone(k, bp, t, 'sawtooth', 210, 95, 0.6, 0.12);
    tone(k, out, t, 'sine', 90, 48, 0.5, 0.22);
    this.done(v, playInstrument(k, 'bell', out, t + 0.12, this.keyNote(4, 0), 0.4, 0.35));
  }

  /** Denge kırıldı: büyük çatırtı, alçak gümleme, parlak ödül çanı. */
  playPoiseBreak(x?: number, y?: number): void {
    const v = this.begin('poiseBreak', 600, { x, y, variation: 0 });
    if (!v) return;
    const { k, out, t } = v;
    transient(k, out, t, 0.32, 2200);
    fm(k, out, t, 300, 1.41, 6, 0.5, 0.14);
    tone(k, out, t, 'sine', 62, 30, 0.7, 0.42);
    noise(k, out, t, 0.55, 0.22, 'lowpass', 3000, 0.8, 200);
    let end = t + 0.7;
    const steps = [0, 4, 7];
    for (let i = 0; i < steps.length; i++) end = Math.max(end, playInstrument(k, 'bell', out, t + 0.1 + i * 0.06, this.keyNote(steps[i], 1), 0.35, 0.4));
    this.done(v, end);
  }

  /** Faz kartı: davul gümlemesi + yükselen zil (kükreme ayrı, playBossRoar). */
  playPhaseCard(desperate = false): void {
    const v = this.begin('phaseCard', 900, { variation: 0 });
    if (!v) return;
    const { k, out, t } = v;
    noiseSwell(k, out, t, 0.35, 0.06, 'highpass', 2500, 8000);
    tone(k, out, t + 0.35, 'sine', desperate ? 62 : 55, 28, 1.0, 0.42);
    const end = noise(k, out, t + 0.35, 0.8, 0.07, 'highpass', 4200, 0.7, 2000, 0.01);
    this.done(v, Math.max(end, t + 1.35));
  }

  /** Kanarken kalp atışı: boğuk, sona yaklaştıkça sert. */
  private playBleedBeat(urgency: number): void {
    const v = this.begin('bleedBeat', 300, { variation: 0 });
    if (!v) return;
    const { k, out, t } = v;
    const lp = k.ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 240 + urgency * 200; lp.Q.value = 0.7;
    lp.connect(out);
    const vol = 0.3 + urgency * 0.22;
    tone(k, lp, t, 'triangle', 66, 42, 0.13, vol);
    this.done(v, tone(k, lp, t + 0.19, 'triangle', 58, 40, 0.15, vol * 0.75));
  }

  /** Yerdeki takım arkadaşının kalbi: daha yumuşak, onun yönünden. */
  private playAllyBeat(x?: number, y?: number): void {
    const v = this.begin('allyBeat', 600, { x, y, variation: 0, vol: 0.6 });
    if (!v) return;
    const { k, out, t } = v;
    tone(k, out, t, 'sine', 64, 44, 0.12, 0.2);
    this.done(v, tone(k, out, t + 0.18, 'sine', 56, 42, 0.13, 0.15));
  }

  /** Ruh hâli: uzak rüzgâr ve alçak, boş bir ton. */
  private playGhostAmbience(): void {
    const v = this.begin('ghostAmb', 1500, { variation: 0 });
    if (!v) return;
    const { k, out, t } = v;
    noiseSwell(k, out, t, 1.4, 0.035, 'bandpass', 500, 1500, 1.4);
    const f = midiToHz(this.keyNote(0, -1));
    this.done(v, swell(k, out, t + 0.3, 'sine', f, f * 1.01, 1.2, 0.04));
  }

  /** Ruh döndü: yükselen çan arpeji. */
  playGhostReturn(mine: boolean, x?: number, y?: number): void {
    const v = this.begin('ghostReturn', 400, mine ? { variation: 0 } : { x, y, variation: 0, vol: 0.7 });
    if (!v) return;
    const { k, out, t } = v;
    let end = noiseSwell(k, out, t, 0.3, 0.04, 'highpass', 3000, 9000);
    const steps = [0, 2, 4, 7];
    for (let i = 0; i < steps.length; i++) end = Math.max(end, playInstrument(k, 'bell', out, t + 0.2 + i * 0.07, this.keyNote(steps[i], 1), 0.35, 0.42));
    this.done(v, end);
  }

  /** Kaldırma ilerliyor: dörtte birde bir, basamak basamak yükselen tıngırtı. */
  playReviveTick(step: number, x?: number, y?: number): void {
    const v = this.begin('reviveTick', 80, { x, y, variation: 0 });
    if (!v) return;
    const { k, out, t } = v;
    this.done(v, playInstrument(k, 'pluck', out, t, this.keyNote(step * 2, 1), 0.12, 0.35));
  }

  /** Kaldırıldı: parlak akor. */
  playReviveDone(mine: boolean, x?: number, y?: number): void {
    const v = this.begin('reviveDone', 400, mine ? { variation: 0 } : { x, y, variation: 0 });
    if (!v) return;
    const { k, out, t } = v;
    let end = t;
    const steps = [0, 4, 7, 9];
    for (let i = 0; i < steps.length; i++) end = Math.max(end, playInstrument(k, 'bell', out, t + i * 0.035, this.keyNote(steps[i], 1), 0.4, 0.36));
    this.done(v, end);
  }

  /** Senin vuruşunla ölen canavar: kuru, parlak bir tık ve tondaki küçük nota (elitte çan). */
  playKillConfirm(big = false, x?: number, y?: number): void {
    const v = this.begin('killConfirm', 45, { x, y, variation: 0.03 });
    if (!v) return;
    const { k, out, t, rr } = v;
    transient(k, out, t, 0.12, 5200);
    let end = playInstrument(k, 'pluck', out, t + 0.01, this.keyNote(7 + rr, 1), 0.08, 0.3);
    if (big) end = Math.max(end, playInstrument(k, 'bell', out, t + 0.05, this.keyNote(9, 1), 0.3, 0.4));
    this.done(v, end);
  }

  /**
   * Liderlik sonucu (oyun sonu): birincilik fanfar, ilk on üç notalı çan,
   * gerisi iki yumuşak nota. `rank` 0 = sıralanmadı.
   */
  playRankSting(rank: number): void {
    const v = this.begin('rankSting', 1500, { variation: 0 });
    if (!v) return;
    const { k, out, t } = v;
    let end = t;
    if (rank === 1) {
      const steps = [0, 2, 4, 7, 9];
      for (let i = 0; i < steps.length; i++) end = Math.max(end, playInstrument(k, 'bell', out, t + i * 0.08, this.keyNote(steps[i], 1), 0.35, 0.45));
      for (const s of [0, 2, 4]) end = Math.max(end, playInstrument(k, 'strings', out, t + 0.4, this.keyNote(s, 0), 0.8, 0.5));
      end = Math.max(end, noiseSwell(k, out, t, 0.4, 0.04, 'highpass', 3000, 9000));
    } else if (rank > 0 && rank <= 10) {
      const steps = [0, 2, 4];
      for (let i = 0; i < steps.length; i++) end = Math.max(end, playInstrument(k, 'bell', out, t + i * 0.09, this.keyNote(steps[i], 1), 0.3, 0.42));
    } else {
      end = Math.max(end, playInstrument(k, 'marimba', out, t, this.keyNote(2, 1), 0.12, 0.45));
      end = Math.max(end, playInstrument(k, 'marimba', out, t + 0.1, this.keyNote(rank > 0 ? 4 : 1, 1), 0.2, 0.45));
    }
    this.done(v, end);
  }

  // ===========================================================================
  // Ambience
  // ===========================================================================

  /**
   * Room tone (looped noise shaped per act) plus sparse one-shots: drips,
   * draughts, far whispers, embers. One-shots are panned at random so the room
   * has width; timers re-arm themselves with fresh jitter, never a fixed beat.
   */
  startAmbience(floor: number): void {
    this.stopAmbience();
    const ctx = this.getContext();
    if (!ctx || !this.mixer || !this.kit) return;
    this.ambFloor = floor;
    const k = this.kit;
    const src = ctx.createBufferSource();
    src.buffer = k.noise;
    src.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = floor >= 8 ? 700 : floor >= 5 ? 240 : 420;
    lp.Q.value = 0.5;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, ctx.currentTime);
    g.gain.linearRampToValueAtTime(floor >= 5 ? 0.05 : 0.035, ctx.currentTime + 2.5);
    src.connect(lp); lp.connect(g); g.connect(this.mixer.ambIn);
    src.start();
    this.roomTone = { src, g };

    const arm = (fn: () => void, min: number, max: number) => {
      const tick = () => {
        if (!this.muted && !this.hidden) fn();
        const h = setTimeout(tick, min + Math.random() * (max - min));
        this.ambTimers.push(h);
        if (this.ambTimers.length > 32) this.ambTimers.splice(0, 16);
      };
      const h = setTimeout(tick, min * 0.5 + Math.random() * min);
      this.ambTimers.push(h);
    };
    arm(() => this.ambDrip(), 2200, 6000);
    if (floor >= 3) arm(() => this.ambWind(), 7000, 14000);
    if (floor >= 6) arm(() => this.ambWhisper(), 11000, 22000);
    if (floor >= 8) arm(() => this.ambEmber(), 1800, 5000);
  }

  stopAmbience(): void {
    for (const h of this.ambTimers) clearTimeout(h);
    this.ambTimers = [];
    const rt = this.roomTone;
    const ctx = this.ctx;
    if (rt && ctx) {
      const now = ctx.currentTime;
      rt.g.gain.cancelScheduledValues(now);
      rt.g.gain.setValueAtTime(rt.g.gain.value, now);
      rt.g.gain.linearRampToValueAtTime(0, now + 0.6);
      try { rt.src.stop(now + 0.7); } catch { /* already stopped */ }
    }
    this.roomTone = null;
  }

  /** A one-shot into the ambience bus, panned anywhere in the room. */
  private ambOut(): { out: GainNode; t: number; k: AudioKit } | null {
    const ctx = this.ctx;
    if (!ctx || !this.mixer || !this.kit || this.hidden) return null;
    const out = ctx.createGain();
    const pan = ctx.createStereoPanner();
    pan.pan.value = Math.random() * 1.6 - 0.8;
    out.connect(pan); pan.connect(this.mixer.ambIn);
    return { out, t: ctx.currentTime + 0.01, k: this.kit };
  }

  private ambDrip(): void {
    const a = this.ambOut();
    if (!a) return;
    const f = 1300 + Math.random() * 900;
    tone(a.k, a.out, a.t, 'sine', f, f * 0.4, 0.08, 0.035);
    if (Math.random() < 0.4) tone(a.k, a.out, a.t + 0.25 + Math.random() * 0.2, 'sine', f * 1.1, f * 0.45, 0.07, 0.015);
  }

  private ambWind(): void {
    const a = this.ambOut();
    if (!a) return;
    noiseSwell(a.k, a.out, a.t, 1.4 + Math.random(), 0.03, 'bandpass', 250, 700, 0.8);
  }

  private ambWhisper(): void {
    const a = this.ambOut();
    if (!a) return;
    // Formant-filtered noise rising and falling: a voice you cannot make out.
    const f = 600 + Math.random() * 500;
    noiseSwell(a.k, a.out, a.t, 0.8, 0.025, 'bandpass', f, f * 1.6, 6);
    noise(a.k, a.out, a.t + 0.8, 0.5, 0.02, 'bandpass', f * 1.6, 6, f, 0.01);
  }

  private ambEmber(): void {
    const a = this.ambOut();
    if (!a) return;
    const n = 1 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) noise(a.k, a.out, a.t + i * (0.04 + Math.random() * 0.08), 0.012, 0.05, 'highpass', 2500 + Math.random() * 2000, 0.7);
    if (this.ambFloor >= 9 && Math.random() < 0.25) tone(a.k, a.out, a.t, 'sine', 45, 32, 1.4, 0.06, 0.4);
  }

  // ===========================================================================
  // Volume
  // ===========================================================================

  setMasterVolume(vol: number): void {
    this.masterVolume = clamp(vol, 0, 1);
    this.applyVolumes();
  }

  getMasterVolume(): number { return this.masterVolume; }

  setSfxVolume(vol: number): void {
    this.sfxVolume = clamp(vol, 0, 1);
    this.applyVolumes();
  }

  getSfxVolume(): number { return this.sfxVolume; }

  setMusicVolume(vol: number): void {
    this.musicVolume = clamp(vol, 0, 1);
    this.applyVolumes();
  }

  getMusicVolume(): number { return this.musicVolume; }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.applyVolumes();
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    this.applyVolumes();
    return this.muted;
  }

  isMutedState(): boolean { return this.muted; }

  /** For debugging / tests: what the engine is doing. */
  debugState(): { theme: ThemeId | null; intensity: number; musicVoices: number; sfxVoices: number } {
    const now = this.ctx?.currentTime ?? 0;
    let sfx = 0;
    for (const s of this.slots) if (s.end > now) sfx++;
    return { theme: this.music?.currentTheme() ?? null, intensity: this.smoothed, musicVoices: this.music?.activeVoices() ?? 0, sfxVoices: sfx };
  }

  destroy(): void {
    this.stopAmbience();
    this.music?.dispose();
    this.kit?.dispose();
    if (typeof window !== 'undefined' && this.unlockHandler) {
      window.removeEventListener('pointerdown', this.unlockHandler);
      window.removeEventListener('touchend', this.unlockHandler);
      window.removeEventListener('keydown', this.unlockHandler);
    }
    if (typeof document !== 'undefined' && this.visHandler) document.removeEventListener('visibilitychange', this.visHandler);
    if (this.ctx) void this.ctx.close().catch(() => undefined);
    this.ctx = null;
    this.mixer = null;
    this.kit = null;
    this.music = null;
    this.slots = [];
  }
}
