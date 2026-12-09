/**
 * Synth instruments and drums for the score. All synthesis, no samples.
 *
 * Works on any BaseAudioContext, so the same code plays live in the game and
 * renders offline (OfflineAudioContext) for checks.
 *
 * Every voice starts at gain 0 and ends on an exponential ramp to -80 dB before
 * its oscillators stop: no voice ever starts or stops on a non-zero sample, which
 * is where synth clicks come from.
 */
import { midiToFreq } from '../music/theory';
import type { DrumId, InstrumentId } from '../music/themes';

const SILENT = 0.0001;

/** Shared, per-context resources: noise, wavetables, one vibrato LFO. */
export class AudioKit {
  readonly ctx: BaseAudioContext;
  readonly noise: AudioBuffer;
  readonly organWave: PeriodicWave;
  readonly hollowWave: PeriodicWave;
  /** Output of a 5.3 Hz sine, ±7 cents, for osc.detune. */
  readonly vibrato: GainNode;
  private vibratoOsc: OscillatorNode;

  constructor(ctx: BaseAudioContext) {
    this.ctx = ctx;
    const len = Math.floor(ctx.sampleRate * 2);
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    // Drawbar organ: 8', 4', 2 2/3', 2', 1 3/5', 1'.
    const organ = new Float32Array(12);
    organ[1] = 1; organ[2] = 0.62; organ[3] = 0.45; organ[4] = 0.32; organ[5] = 0.14; organ[6] = 0.18; organ[8] = 0.12;
    this.organWave = ctx.createPeriodicWave(new Float32Array(12), organ);
    // Hollow, clarinet-like: odd harmonics, rolled off.
    const hollow = new Float32Array(16);
    for (let h = 1; h < 16; h += 2) hollow[h] = 1 / (h * h * 0.6 + 0.4);
    this.hollowWave = ctx.createPeriodicWave(new Float32Array(16), hollow);

    this.vibratoOsc = ctx.createOscillator();
    this.vibratoOsc.frequency.value = 5.3;
    this.vibrato = ctx.createGain();
    this.vibrato.gain.value = 7;
    this.vibratoOsc.connect(this.vibrato);
    this.vibratoOsc.start();
  }

  /** Connect the shared vibrato to an oscillator, released when it ends. */
  addVibrato(osc: OscillatorNode): void {
    this.vibrato.connect(osc.detune);
    const v = this.vibrato;
    osc.onended = () => { try { v.disconnect(osc.detune); } catch { /* already gone */ } };
  }

  noiseSource(t: number, dur: number): AudioBufferSourceNode {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    // A random offset into the buffer: every hit has a slightly different grain.
    const off = Math.random() * (this.noise.duration - dur - 0.05);
    src.start(t, Math.max(0, off), dur + 0.02);
    return src;
  }

  dispose(): void {
    try { this.vibratoOsc.stop(); } catch { /* offline contexts may be finished */ }
    this.vibratoOsc.disconnect();
  }
}

/**
 * Fixed-size voice budget. A note asks for a slot from `t` to `end`; when every
 * slot is still busy at `t` the note is dropped. No allocation per note.
 */
export class VoiceLimiter {
  private ends: Float64Array;
  constructor(readonly size: number) { this.ends = new Float64Array(size); }
  tryAcquire(t: number, end: number): boolean {
    const e = this.ends;
    for (let i = 0; i < e.length; i++) {
      if (e[i] <= t) { e[i] = end; return true; }
    }
    return false;
  }
  /** Voices still sounding at `t`. */
  active(t: number): number {
    let n = 0;
    for (let i = 0; i < this.ends.length; i++) if (this.ends[i] > t) n++;
    return n;
  }
  reset(): void { this.ends.fill(0); }
}

// ---------------------------------------------------------------------------
// Envelope helpers
// ---------------------------------------------------------------------------

/** Attack, then exponential decay to silence. Returns the end time. */
function percEnv(g: AudioParam, t: number, attack: number, peak: number, decay: number): number {
  g.setValueAtTime(0, t);
  g.linearRampToValueAtTime(peak, t + attack);
  g.exponentialRampToValueAtTime(SILENT, t + attack + decay);
  return t + attack + decay;
}

/** Attack → decay to sustain → hold until `hold` → exponential release. Returns end time. */
function adsr(g: AudioParam, t: number, a: number, d: number, peak: number, sus: number, hold: number, r: number): number {
  const s = Math.max(SILENT * 2, peak * sus);
  g.setValueAtTime(0, t);
  g.linearRampToValueAtTime(peak, t + a);
  const decEnd = t + a + d;
  if (hold <= decEnd) {
    g.exponentialRampToValueAtTime(SILENT, Math.max(t + a + 0.01, hold) + r);
    return Math.max(t + a + 0.01, hold) + r;
  }
  g.exponentialRampToValueAtTime(s, decEnd);
  g.setValueAtTime(s, hold);
  g.exponentialRampToValueAtTime(SILENT, hold + r);
  return hold + r;
}

function osc(ctx: BaseAudioContext, type: OscillatorType, f: number, detune = 0): OscillatorNode {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.value = f;
  if (detune) o.detune.value = detune;
  return o;
}

function run(oscs: AudioScheduledSourceNode[], t: number, end: number): void {
  for (let i = 0; i < oscs.length; i++) {
    oscs[i].start(t);
    oscs[i].stop(end + 0.02);
  }
}

// ---------------------------------------------------------------------------
// Pitched instruments
// ---------------------------------------------------------------------------

/** Play one note. Returns when the voice falls silent. */
export function playInstrument(
  kit: AudioKit, inst: InstrumentId, dest: AudioNode, t: number, midi: number, dur: number, vel: number,
): number {
  const ctx = kit.ctx;
  const f = midiToFreq(midi);
  const v = Math.max(0.02, Math.min(1.2, vel));
  const out = ctx.createGain();
  out.connect(dest);
  const hold = t + dur;

  switch (inst) {
    case 'pad_warm':
    case 'pad_dark': {
      const dark = inst === 'pad_dark';
      const a = osc(ctx, 'sawtooth', f, dark ? -12 : -8);
      const b = dark ? osc(ctx, 'triangle', f / 2) : osc(ctx, 'sawtooth', f, 8);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.Q.value = 0.6;
      const cut = (dark ? 480 : 900) + v * (dark ? 300 : 700);
      lp.frequency.setValueAtTime(cut * 0.55, t);
      lp.frequency.linearRampToValueAtTime(cut, t + 0.8);
      a.connect(lp); b.connect(lp); lp.connect(out);
      const end = adsr(out.gain, t, dark ? 0.7 : 0.4, 0.5, (dark ? 0.085 : 0.1) * v, 0.8, hold, dark ? 1.5 : 1.0);
      run([a, b], t, end);
      return end;
    }
    case 'choir': {
      const a = osc(ctx, 'sawtooth', f, -6);
      const b = osc(ctx, 'sawtooth', f, 6);
      kit.addVibrato(a);
      const f1 = ctx.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.value = 760; f1.Q.value = 5;
      const f2 = ctx.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = 1180; f2.Q.value = 6;
      a.connect(f1); b.connect(f1); a.connect(f2); b.connect(f2);
      f1.connect(out); f2.connect(out);
      const end = adsr(out.gain, t, 0.45, 0.4, 0.24 * v, 0.85, hold, 1.1);
      run([a, b], t, end);
      return end;
    }
    case 'organ': {
      const a = ctx.createOscillator();
      a.setPeriodicWave(kit.organWave);
      a.frequency.value = f;
      kit.addVibrato(a);
      a.connect(out);
      const end = adsr(out.gain, t, 0.03, 0.1, 0.11 * v, 0.9, hold, 0.22);
      run([a], t, end);
      return end;
    }
    case 'strings': {
      const a = osc(ctx, 'sawtooth', f, -9);
      const b = osc(ctx, 'sawtooth', f, 9);
      kit.addVibrato(a);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1500 + v * 1600;
      lp.Q.value = 0.4;
      a.connect(lp); b.connect(lp); lp.connect(out);
      const att = dur < 0.4 ? 0.05 : 0.2;
      const end = adsr(out.gain, t, att, 0.3, 0.07 * v, 0.85, hold, 0.5);
      run([a, b], t, end);
      return end;
    }
    case 'epiano': {
      // Two-operator FM: a modulator at the same frequency whose index decays
      // fast gives the bark of a Rhodes tine settling into a near-sine.
      const car = osc(ctx, 'sine', f);
      const mod = osc(ctx, 'sine', f);
      const mg = ctx.createGain();
      mg.gain.setValueAtTime(f * (1.2 + v * 1.6), t);
      mg.gain.exponentialRampToValueAtTime(f * 0.12, t + 0.7);
      mod.connect(mg); mg.connect(car.frequency);
      car.connect(out);
      const end = percEnv(out.gain, t, 0.004, 0.17 * v, Math.max(1.1, dur + 0.7));
      run([car, mod], t, end);
      return end;
    }
    case 'bell': {
      const car = osc(ctx, 'sine', f);
      const mod = osc(ctx, 'sine', f * 3.5);
      const mg = ctx.createGain();
      mg.gain.setValueAtTime(f * 2.4, t);
      mg.gain.exponentialRampToValueAtTime(f * 0.15, t + 1.6);
      mod.connect(mg); mg.connect(car.frequency);
      const hi = osc(ctx, 'sine', f * 2);
      const hg = ctx.createGain();
      percEnv(hg.gain, t, 0.002, 0.35, 0.9);
      hi.connect(hg); hg.connect(out);
      car.connect(out);
      const end = percEnv(out.gain, t, 0.002, 0.1 * v, Math.max(2.2, dur + 1.4));
      run([car, mod, hi], t, end);
      return end;
    }
    case 'pluck': {
      const a = osc(ctx, 'sawtooth', f);
      const b = osc(ctx, 'triangle', f * 2, 3);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.Q.value = 1.6;
      lp.frequency.setValueAtTime(1200 + 4200 * v, t);
      lp.frequency.exponentialRampToValueAtTime(380, t + 0.22);
      const bg = ctx.createGain(); bg.gain.value = 0.35;
      a.connect(lp); b.connect(bg); bg.connect(lp); lp.connect(out);
      const end = percEnv(out.gain, t, 0.003, 0.13 * v, 0.45 + Math.min(0.6, dur * 0.4));
      run([a, b], t, end);
      return end;
    }
    case 'marimba': {
      const a = osc(ctx, 'sine', f);
      const b = osc(ctx, 'sine', f * 3.98);
      const bg = ctx.createGain();
      percEnv(bg.gain, t, 0.001, 0.4, 0.07);
      b.connect(bg); bg.connect(out); a.connect(out);
      const end = percEnv(out.gain, t, 0.002, 0.24 * v, 0.5);
      run([a, b], t, end);
      return end;
    }
    case 'flute': {
      const a = ctx.createOscillator();
      a.setPeriodicWave(kit.hollowWave);
      a.frequency.value = f;
      kit.addVibrato(a);
      const s = osc(ctx, 'sine', f * 2);
      const sg = ctx.createGain(); sg.gain.value = 0.12;
      s.connect(sg); sg.connect(out); a.connect(out);
      // Breath at the attack.
      const br = kit.noiseSource(t, 0.12);
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f * 2.2; bp.Q.value = 1.4;
      const bg = ctx.createGain();
      percEnv(bg.gain, t, 0.01, 0.5, 0.1);
      br.connect(bp); bp.connect(bg); bg.connect(out);
      const end = adsr(out.gain, t, 0.05, 0.15, 0.17 * v, 0.82, hold, 0.16);
      run([a, s], t, end);
      return end;
    }
    case 'lead_saw': {
      const a = osc(ctx, 'sawtooth', f);
      const b = osc(ctx, 'square', f, 7);
      kit.addVibrato(a);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.Q.value = 1.2;
      lp.frequency.setValueAtTime(1000 + 1700 * v, t); // [music-breath] softer edge (was 1400 + 2600 v)
      lp.frequency.exponentialRampToValueAtTime(950 + 650 * v, t + 0.25);
      const bg = ctx.createGain(); bg.gain.value = 0.3;
      a.connect(lp); b.connect(bg); bg.connect(lp); lp.connect(out);
      const end = adsr(out.gain, t, 0.008, 0.2, 0.065 * v, 0.75, hold, 0.12);
      run([a, b], t, end);
      return end;
    }
    case 'brass': {
      const a = osc(ctx, 'sawtooth', f, -5);
      const b = osc(ctx, 'sawtooth', f, 5);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.Q.value = 0.9;
      lp.frequency.setValueAtTime(320, t);
      lp.frequency.linearRampToValueAtTime(700 + 2300 * v, t + 0.07);
      lp.frequency.exponentialRampToValueAtTime(500 + 1300 * v, t + 0.35);
      a.connect(lp); b.connect(lp); lp.connect(out);
      const end = adsr(out.gain, t, 0.035, 0.25, 0.085 * v, 0.8, hold, 0.2);
      run([a, b], t, end);
      return end;
    }
    case 'bass_sub': {
      const a = osc(ctx, 'sine', f);
      const b = osc(ctx, 'triangle', f);
      const bg = ctx.createGain(); bg.gain.value = 0.35;
      b.connect(bg); bg.connect(out); a.connect(out);
      const end = adsr(out.gain, t, 0.01, 0.2, 0.17 * v, 0.85, hold, 0.14);
      run([a, b], t, end);
      return end;
    }
    case 'bass_pluck': {
      const a = osc(ctx, 'sawtooth', f);
      const sub = osc(ctx, 'sine', f);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.Q.value = 3;
      lp.frequency.setValueAtTime(500 + 1600 * v, t);
      lp.frequency.exponentialRampToValueAtTime(240, t + 0.16);
      const sg = ctx.createGain(); sg.gain.value = 0.9;
      a.connect(lp); lp.connect(out); sub.connect(sg); sg.connect(out);
      const end = adsr(out.gain, t, 0.004, 0.25, 0.19 * v, 0.55, hold, 0.08);
      run([a, sub], t, end);
      return end;
    }
    case 'bass_saw': {
      const a = osc(ctx, 'sawtooth', f, -7);
      const b = osc(ctx, 'sawtooth', f, 7);
      const sub = osc(ctx, 'sine', f);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.Q.value = 2.2;
      lp.frequency.setValueAtTime(380 + 1100 * v, t);
      lp.frequency.exponentialRampToValueAtTime(320 + 160 * v, t + 0.12);
      const sg = ctx.createGain(); sg.gain.value = 1.4;
      a.connect(lp); b.connect(lp); lp.connect(out); sub.connect(sg); sg.connect(out);
      const end = adsr(out.gain, t, 0.005, 0.15, 0.1 * v, 0.8, hold, 0.07);
      run([a, b, sub], t, end);
      return end;
    }
    default: {
      out.disconnect();
      return t;
    }
  }
}

// ---------------------------------------------------------------------------
// Drums
// ---------------------------------------------------------------------------

function noiseHit(kit: AudioKit, out: AudioNode, t: number, type: BiquadFilterType, freq: number, q: number, peak: number, decay: number, attack = 0.001): number {
  const ctx = kit.ctx;
  const src = kit.noiseSource(t, attack + decay);
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = ctx.createGain();
  const end = percEnv(g.gain, t, attack, peak, decay);
  src.connect(f); f.connect(g); g.connect(out);
  return end;
}

function sweep(kit: AudioKit, out: AudioNode, t: number, type: OscillatorType, f0: number, f1: number, bend: number, peak: number, decay: number): number {
  const o = osc(kit.ctx, type, f0);
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + bend);
  const g = kit.ctx.createGain();
  const end = percEnv(g.gain, t, 0.002, peak, decay);
  o.connect(g); g.connect(out);
  run([o], t, end);
  return end;
}

export function playDrum(kit: AudioKit, id: DrumId, dest: AudioNode, t: number, vel: number, midi: number): number {
  const v = Math.max(0.05, Math.min(1.3, vel));
  switch (id) {
    case 'kick': {
      noiseHit(kit, dest, t, 'highpass', 1800, 0.7, 0.12 * v, 0.008);
      return sweep(kit, dest, t, 'sine', 155, 46, 0.11, 0.56 * v, 0.36);
    }
    case 'snare': {
      sweep(kit, dest, t, 'triangle', 200, 160, 0.06, 0.22 * v, 0.1);
      return noiseHit(kit, dest, t, 'bandpass', 1900, 0.75, 0.42 * v, 0.17);
    }
    case 'hat': return noiseHit(kit, dest, t, 'highpass', 7600, 0.8, 0.11 * v, 0.045);
    case 'ohat': return noiseHit(kit, dest, t, 'highpass', 7000, 0.8, 0.08 * v, 0.28);
    case 'tom_hi': {
      noiseHit(kit, dest, t, 'bandpass', 900, 1, 0.06 * v, 0.04);
      return sweep(kit, dest, t, 'sine', 240, 160, 0.18, 0.42 * v, 0.28);
    }
    case 'tom_lo': {
      noiseHit(kit, dest, t, 'bandpass', 600, 1, 0.06 * v, 0.05);
      return sweep(kit, dest, t, 'sine', 150, 92, 0.25, 0.48 * v, 0.38);
    }
    case 'taiko': {
      noiseHit(kit, dest, t, 'lowpass', 420, 0.7, 0.3 * v, 0.12);
      return sweep(kit, dest, t, 'sine', 100, 58, 0.22, 0.5 * v, 0.55);
    }
    case 'shaker': return noiseHit(kit, dest, t, 'bandpass', 6200, 1.2, 0.08 * v, 0.06, 0.012);
    case 'clap': {
      noiseHit(kit, dest, t, 'bandpass', 1400, 1.6, 0.22 * v, 0.012);
      noiseHit(kit, dest, t + 0.011, 'bandpass', 1400, 1.6, 0.22 * v, 0.012);
      return noiseHit(kit, dest, t + 0.022, 'bandpass', 1300, 1.4, 0.3 * v, 0.14);
    }
    case 'rim': {
      sweep(kit, dest, t, 'triangle', 850, 800, 0.02, 0.16 * v, 0.035);
      return noiseHit(kit, dest, t, 'bandpass', 2600, 2, 0.12 * v, 0.025);
    }
    case 'crash': {
      noiseHit(kit, dest, t, 'bandpass', 9000, 0.6, 0.07 * v, 1.2);
      return noiseHit(kit, dest, t, 'highpass', 4200, 0.5, 0.11 * v, 1.9, 0.004);
    }
    case 'anvil': {
      const ctx = kit.ctx;
      const car = osc(ctx, 'sine', 1240);
      const mod = osc(ctx, 'sine', 1240 * 2.41);
      const mg = ctx.createGain();
      mg.gain.setValueAtTime(1500, t);
      mg.gain.exponentialRampToValueAtTime(80, t + 0.3);
      mod.connect(mg); mg.connect(car.frequency);
      const g = ctx.createGain();
      const end = percEnv(g.gain, t, 0.001, 0.085 * v, 0.4);
      car.connect(g); g.connect(dest);
      run([car, mod], t, end);
      noiseHit(kit, dest, t, 'highpass', 3000, 0.7, 0.08 * v, 0.02);
      return end;
    }
    case 'timp': {
      const f = midiToFreq(midi);
      noiseHit(kit, dest, t, 'lowpass', 320, 0.7, 0.18 * v, 0.08);
      return sweep(kit, dest, t, 'sine', f * 1.03, f, 0.15, 0.5 * v, 1.0);
    }
    case 'boom': {
      noiseHit(kit, dest, t, 'lowpass', 220, 0.7, 0.32 * v, 0.7, 0.01);
      return sweep(kit, dest, t, 'sine', 72, 30, 0.9, 0.8 * v, 1.5);
    }
    default: return t;
  }
}
