/**
 * Plays themes against the audio clock.
 *
 * "A tale of two clocks": a coarse JS timer wakes every ~40 ms and schedules
 * every note that falls in the next ~300 ms with sample-accurate audio-clock
 * times. JS jank only shrinks the safety margin; it never makes notes late.
 *
 * A theme plays on a *deck*: its own output gain plus one gain per layer
 * (pad, bass, lead, arp, counter, drums, perc, fx). Intensity moves the layer
 * gains with `setTargetAtTime`, so layers swell in and out instead of popping.
 * Switching theme starts a new deck on the old one's next beat and crossfades.
 *
 *   deck layers ─→ deck out ─┬─→ engine in ─→ low-health low-pass ─→ out
 *                            ├─→ reverb send (theme amount)
 *   lead layer ──→ delay send ─→ shared tempo-synced delay ─→ engine in
 */
import { AudioKit, VoiceLimiter, playDrum, playInstrument } from './kit';
import { Sequencer } from '../music/sequencer';
import {
  LAYER_IDS, STINGERS, THEMES,
  type DrumId, type InstrumentId, type LayerId, type StingerId, type ThemeDef, type ThemeId,
} from '../music/themes';
import type { ScaleName } from '../music/theory';

const DRUMS: ReadonlySet<string> = new Set<DrumId>([
  'kick', 'snare', 'hat', 'ohat', 'tom_hi', 'tom_lo', 'taiko', 'shaker', 'clap', 'rim', 'crash', 'anvil', 'timp', 'boom',
]);

/** Mix level of each layer at full intensity — the arrangement's balance. */
const LAYER_TRIM: Readonly<Record<LayerId, number>> = {
  pad: 0.8, bass: 0.9, lead: 0.85, arp: 0.6, counter: 0.6, drums: 0.85, perc: 0.6, fx: 0.9,
};

/** Lower is dropped first when the voice budget is full. */
const LAYER_PRIORITY: Readonly<Record<LayerId, number>> = {
  fx: 5, bass: 4, lead: 4, drums: 3, pad: 2, counter: 2, arp: 1, perc: 1,
};

type Deck = {
  theme: ThemeDef;
  variant: number;
  seq: Sequencer;
  out: GainNode;
  send: GainNode;
  delaySend: GainNode;
  layers: Record<LayerId, GainNode>;
  /** Audio time the current bar started (−1 before the first bar). */
  barStart: number;
  barDur: number;
  evIdx: number;
  startAt: number;
  /** When the fade-out ends; Infinity while live. */
  endAt: number;
};

export type MusicEngineOptions = {
  /** Most simultaneous music voices. */
  voiceCap?: number;
  /** Render mode: schedule notes even for silent layers (automation may raise them later). */
  offline?: boolean;
  /**
   * How far ahead (s) the realtime scheduler books notes. The scheduler runs
   * on the main thread; a longer horizon rides out a busy frame on a slow
   * phone without a gap in the music, at the cost of slower reactions.
   */
  lookahead?: number;
};

/** Smoothstep of intensity across a layer's fade range. */
export function layerLevel(range: readonly [number, number] | undefined, intensity: number): number {
  if (!range) return 0;
  const [a, b] = range;
  if (b <= a) return intensity >= a ? 1 : 0;
  const x = Math.max(0, Math.min(1, (intensity - a) / (b - a)));
  return x * x * (3 - 2 * x);
}

export class MusicEngine {
  readonly kit: AudioKit;
  readonly input: GainNode;
  readonly lowpass: BiquadFilterNode;
  private readonly ctx: BaseAudioContext;
  private readonly verb: AudioNode;
  private readonly delay: DelayNode;
  private readonly delayIn: GainNode;
  private readonly stingerBus: GainNode;
  private readonly voices: VoiceLimiter;
  private readonly offline: boolean;
  private decks: Deck[] = [];
  private intensity = 0;
  private bossPhase = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private readonly lookahead: number;

  constructor(kit: AudioKit, out: AudioNode, reverbIn: AudioNode, opts: MusicEngineOptions = {}) {
    this.kit = kit;
    this.ctx = kit.ctx;
    this.verb = reverbIn;
    this.offline = !!opts.offline;
    this.voices = new VoiceLimiter(opts.voiceCap ?? 40);
    this.lookahead = opts.lookahead ?? 0.3;
    const ctx = this.ctx;

    this.input = ctx.createGain();
    this.lowpass = ctx.createBiquadFilter();
    this.lowpass.type = 'lowpass';
    this.lowpass.frequency.value = 20000;
    this.lowpass.Q.value = 0.5;
    this.input.connect(this.lowpass);
    this.lowpass.connect(out);

    // Tempo-synced echo for the lead (dotted eighth), darkened each repeat.
    this.delayIn = ctx.createGain();
    this.delay = ctx.createDelay(2);
    this.delay.delayTime.value = 0.4;
    const fb = ctx.createGain();
    fb.gain.value = 0.32;
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = 2600;
    this.delayIn.connect(this.delay);
    this.delay.connect(tone);
    tone.connect(fb);
    fb.connect(this.delay);
    tone.connect(this.input);

    this.stingerBus = ctx.createGain();
    this.stingerBus.connect(this.input);
    const stSend = ctx.createGain();
    stSend.gain.value = 0.45;
    this.stingerBus.connect(stSend);
    stSend.connect(this.verb);
  }

  // ---------------------------------------------------------------------------
  // Control
  // ---------------------------------------------------------------------------

  /** Start the realtime scheduler (not used offline). */
  start(): void {
    if (this.timer || this.offline) return;
    this.timer = setInterval(() => this.pump(this.ctx.currentTime + this.lookahead), 40);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  currentTheme(): ThemeId | null {
    const d = this.liveDeck();
    return d ? d.theme.id : null;
  }

  private liveDeck(): Deck | null {
    for (let i = this.decks.length - 1; i >= 0; i--) if (this.decks[i].endAt === Infinity) return this.decks[i];
    return null;
  }

  /** Tonic and scale of what is playing, so jingles can be in key. */
  currentKey(): { tonic: number; scale: ScaleName } {
    const d = this.liveDeck();
    if (!d) return { tonic: 60, scale: 'major' };
    return { tonic: d.seq.key(), scale: d.theme.scale };
  }

  /**
   * Crossfade to a theme (or to silence with `null`). The new deck enters on the
   * old deck's next beat when that is close, so a change lands in time.
   */
  setTheme(id: ThemeId | null, variant = 0, fade = 2.2, at?: number): void {
    const now = at ?? this.ctx.currentTime;
    const live = this.liveDeck();
    if (live && id && live.theme.id === id && live.variant === variant) return;
    if (!live && !id) return;

    let start = now + 0.06;
    if (live && live.barStart >= 0) {
      const beat = live.barDur / 4;
      const next = live.barStart + Math.ceil((now + 0.06 - live.barStart) / beat) * beat;
      if (next - now < 0.7) start = next;
    }
    for (const d of this.decks) {
      if (d.endAt !== Infinity) continue;
      d.out.gain.cancelScheduledValues(start);
      d.out.gain.setTargetAtTime(0, start, fade / 4);
      d.endAt = start + fade;
    }
    // Never more than three decks alive: cut the oldest fading one short.
    while (this.decks.length >= 3) this.killDeck(this.decks[0], now);
    if (!id) return;

    const theme = THEMES[id];
    const ctx = this.ctx;
    const out = ctx.createGain();
    out.gain.value = 0;
    out.gain.setValueAtTime(0, start);
    out.gain.linearRampToValueAtTime(1, start + Math.max(0.05, fade * 0.6));
    out.connect(this.input);
    const send = ctx.createGain();
    send.gain.value = theme.fx.reverb;
    out.connect(send);
    send.connect(this.verb);
    const delaySend = ctx.createGain();
    delaySend.gain.value = theme.fx.delay;
    delaySend.connect(this.delayIn);
    const layers = {} as Record<LayerId, GainNode>;
    for (const l of LAYER_IDS) {
      const g = ctx.createGain();
      g.gain.value = this.levelFor(theme, l) * LAYER_TRIM[l];
      g.connect(out);
      if (l === 'lead') g.connect(delaySend);
      layers[l] = g;
    }
    const seq = new Sequencer(theme, variant);
    if (theme.phases) seq.setPhase(this.bossPhase);
    this.decks.push({
      theme, variant, seq, out, send, delaySend, layers,
      barStart: -1, barDur: 0, evIdx: 0, startAt: start, endAt: Infinity,
    });
    // Dotted eighth at the new tempo.
    this.delay.delayTime.setValueAtTime(Math.min(1.5, (60 / theme.bpm) * 0.75), start);
  }

  /** 0..1. Layers follow over ~0.5 s. */
  setIntensity(v: number, at?: number): void {
    this.intensity = Math.max(0, Math.min(1, v));
    const t = at ?? this.ctx.currentTime;
    for (const d of this.decks) {
      if (d.endAt !== Infinity) continue;
      for (const l of LAYER_IDS) {
        d.layers[l].gain.setTargetAtTime(this.levelFor(d.theme, l) * LAYER_TRIM[l], t, 0.5);
      }
    }
  }

  getIntensity(): number { return this.intensity; }

  /** Boss phase, 0-based. Changes form/key/tempo at the next bar with a hit. */
  setBossPhase(phase: number, at?: number): void {
    if (phase === this.bossPhase) return;
    this.bossPhase = Math.max(0, phase);
    const d = this.liveDeck();
    if (d && d.theme.phases) d.seq.setPhase(this.bossPhase);
    // The intensity floor of the new phase applies right away.
    this.setIntensity(this.intensity, at);
  }

  /** 0 = healthy, 1 = near death: the score closes down to a muffled low-pass. */
  setLowHealth(severity: number, at?: number): void {
    const s = Math.max(0, Math.min(1, severity));
    const f = 20000 * Math.pow(650 / 20000, s);
    this.lowpass.frequency.setTargetAtTime(f, at ?? this.ctx.currentTime, 0.35);
  }

  private levelFor(theme: ThemeDef, layer: LayerId): number {
    const floor = theme.phases?.[Math.min(this.bossPhase, theme.phases.length - 1)]?.floor ?? 0;
    return layerLevel(theme.layers[layer], Math.max(this.intensity, floor));
  }

  // ---------------------------------------------------------------------------
  // Scheduling
  // ---------------------------------------------------------------------------

  /** Schedule every note that starts before `horizon` (audio time). */
  pump(horizon: number): void {
    const now = this.ctx.currentTime;
    for (let di = 0; di < this.decks.length; di++) {
      const d = this.decks[di];
      if (d.endAt !== Infinity && now > d.endAt + 0.5) {
        this.killDeck(d, now);
        di--;
        continue;
      }
      this.pumpDeck(d, horizon, now);
    }
  }

  private pumpDeck(d: Deck, horizon: number, now: number): void {
    const seq = d.seq;
    // Bounded: never schedule more than a few bars in one call.
    for (let guard = 0; guard < 4096; guard++) {
      if (d.evIdx >= seq.count) {
        const nextStart = d.barStart < 0 ? d.startAt : d.barStart + d.barDur;
        if (nextStart > horizon || nextStart > d.endAt) return;
        // Fell far behind (tab was throttled): resync rather than burst.
        d.barStart = nextStart < now - 0.5 ? now + 0.05 : nextStart;
        const info = seq.nextBar();
        d.barDur = info.barDur;
        d.evIdx = 0;
        continue;
      }
      const e = seq.events[d.evIdx];
      const at = d.barStart + e.t;
      if (at > horizon) return;
      d.evIdx++;
      if (at < now - 0.01 || at > d.endAt) continue;
      const level = d.layers[e.layer].gain.value;
      if (!this.offline && level < 0.004 && this.levelFor(d.theme, e.layer) < 0.004) continue;
      this.playEvent(d.layers[e.layer], e.layer, e.inst, e.drum, at, e.midi, e.dur, e.vel);
    }
  }

  private playEvent(dest: AudioNode, layer: LayerId, inst: InstrumentId | DrumId, drum: boolean, at: number, midi: number, dur: number, vel: number): void {
    // Estimated voice end for the budget (release tails included roughly).
    const end = at + dur + (drum ? 0.4 : 0.9);
    const prio = LAYER_PRIORITY[layer];
    if (!this.voices.tryAcquire(at, end)) {
      // Full: important layers still play if the budget is only just over.
      if (prio < 4 || this.voices.active(at) > this.voices.size + 8) return;
    }
    if (drum) playDrum(this.kit, inst as DrumId, dest, at, vel, midi);
    else playInstrument(this.kit, inst as InstrumentId, dest, at, midi, dur, vel);
  }

  private killDeck(d: Deck, now: number): void {
    const i = this.decks.indexOf(d);
    if (i >= 0) this.decks.splice(i, 1);
    d.out.gain.cancelScheduledValues(now);
    d.out.gain.setValueAtTime(d.out.gain.value, now);
    d.out.gain.linearRampToValueAtTime(0, now + 0.05);
    const ctx = this.ctx;
    // Disconnect after the short fade (setTimeout is fine: realtime only).
    const disconnect = () => {
      d.out.disconnect(); d.send.disconnect(); d.delaySend.disconnect();
      for (const l of LAYER_IDS) d.layers[l].disconnect();
    };
    if (this.offline || typeof setTimeout === 'undefined') disconnect();
    else setTimeout(disconnect, 200 + Math.max(0, (now - ctx.currentTime) * 1000));
  }

  /** One-shot composed phrase. `fadeMusic` fades the theme out under it. */
  playStinger(id: StingerId, opts: { at?: number; fadeMusic?: boolean; inKey?: boolean } = {}): number {
    const def = STINGERS[id];
    const t0 = (opts.at ?? this.ctx.currentTime) + 0.03;
    // Stingers are written in C major. In key: moved to the playing key's major
    // (the relative major for minor modes), by the shortest interval.
    let tr = 0;
    if (opts.inKey) {
      const { tonic, scale } = this.currentKey();
      const minor = scale !== 'major' && scale !== 'lydian' && scale !== 'mixolydian' && scale !== 'phrygianDominant';
      tr = (((tonic + (minor ? 3 : 0) - 60) % 12) + 12) % 12;
      if (tr > 5) tr -= 12;
    }
    if (opts.fadeMusic) this.setTheme(null, 0, 0.6, t0);
    const beat = 60 / def.bpm;
    let end = t0;
    for (const [b, inst, notes, len, vel] of def.notes) {
      const t = t0 + b * beat;
      for (const m of notes) {
        const e = DRUMS.has(inst)
          ? playDrum(this.kit, inst as DrumId, this.stingerBus, t, vel, m + tr)
          : playInstrument(this.kit, inst as InstrumentId, this.stingerBus, t, m + tr, len * beat, vel);
        if (e > end) end = e;
      }
    }
    return end;
  }

  /** Voices currently sounding (approximate, from the budget). */
  activeVoices(): number { return this.voices.active(this.ctx.currentTime); }

  dispose(): void {
    this.stop();
    const now = this.ctx.currentTime;
    while (this.decks.length) this.killDeck(this.decks[0], now);
  }
}
