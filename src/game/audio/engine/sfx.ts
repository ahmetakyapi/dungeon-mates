/**
 * Building blocks for sound effects. Each returns the time it falls silent so a
 * voice knows when it is free.
 *
 * Good impact sounds are layered: a *transient* (a few ms of bright noise, the
 * "crack" the ear locks onto), a *body* (a pitched thump that gives weight) and
 * a *tail* (filtered noise or a ring that says what was hit). The helpers here
 * are those layers; `SoundManager` stacks them per sound.
 */
import type { AudioKit } from './kit';

const SILENT = 0.0001;

function env(g: AudioParam, t: number, attack: number, peak: number, decay: number): number {
  g.setValueAtTime(0, t);
  g.linearRampToValueAtTime(Math.max(SILENT * 2, peak), t + attack);
  g.exponentialRampToValueAtTime(SILENT, t + attack + decay);
  return t + attack + decay;
}

/** A pitched sweep with a percussive envelope. */
export function tone(
  k: AudioKit, out: AudioNode, t: number, type: OscillatorType,
  f0: number, f1: number, dur: number, vol: number, attack = 0.002,
): number {
  const ctx = k.ctx;
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(Math.max(20, f0), t);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + Math.max(0.01, dur));
  const g = ctx.createGain();
  const end = env(g.gain, t, attack, vol, dur);
  o.connect(g); g.connect(out);
  o.start(t); o.stop(end + 0.02);
  return end;
}

/** Filtered noise burst; the filter can sweep from `freq` to `freqEnd`. */
export function noise(
  k: AudioKit, out: AudioNode, t: number, dur: number, vol: number,
  type: BiquadFilterType, freq: number, q = 0.8, freqEnd?: number, attack = 0.001,
): number {
  const ctx = k.ctx;
  const src = k.noiseSource(t, attack + dur);
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.Q.value = q;
  f.frequency.setValueAtTime(freq, t);
  if (freqEnd !== undefined && freqEnd !== freq) f.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t + attack + dur);
  const g = ctx.createGain();
  const end = env(g.gain, t, attack, vol, dur);
  src.connect(f); f.connect(g); g.connect(out);
  return end;
}

/**
 * Two-operator FM. Inharmonic ratios (1.41, 2.76, 3.5) give metal and glass;
 * the index (brightness) decays with the note like a struck object's partials.
 */
export function fm(
  k: AudioKit, out: AudioNode, t: number, f: number, ratio: number, index: number, dur: number, vol: number, attack = 0.001,
): number {
  const ctx = k.ctx;
  const car = ctx.createOscillator();
  car.frequency.value = f;
  const mod = ctx.createOscillator();
  mod.frequency.value = f * ratio;
  const mg = ctx.createGain();
  mg.gain.setValueAtTime(f * index, t);
  mg.gain.exponentialRampToValueAtTime(Math.max(1, f * index * 0.08), t + dur);
  mod.connect(mg); mg.connect(car.frequency);
  const g = ctx.createGain();
  const end = env(g.gain, t, attack, vol, dur);
  car.connect(g); g.connect(out);
  car.start(t); mod.start(t);
  car.stop(end + 0.02); mod.stop(end + 0.02);
  return end;
}

/** A rise that peaks at `t + dur` and cuts off fast — for risers and warnings. */
export function swell(
  k: AudioKit, out: AudioNode, t: number, type: OscillatorType, f0: number, f1: number, dur: number, vol: number,
): number {
  const ctx = k.ctx;
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(Math.max(20, f0), t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol * 0.15, t + dur * 0.4);
  g.gain.exponentialRampToValueAtTime(Math.max(SILENT * 2, vol), t + dur);
  g.gain.exponentialRampToValueAtTime(SILENT, t + dur + 0.06);
  o.connect(g); g.connect(out);
  o.start(t); o.stop(t + dur + 0.08);
  return t + dur + 0.06;
}

/** Noise rising into `t + dur` (reverse-cymbal feel). */
export function noiseSwell(
  k: AudioKit, out: AudioNode, t: number, dur: number, vol: number, type: BiquadFilterType, f0: number, f1: number, q = 0.8,
): number {
  const ctx = k.ctx;
  const src = k.noiseSource(t, dur + 0.1);
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.Q.value = q;
  f.frequency.setValueAtTime(f0, t);
  f.frequency.exponentialRampToValueAtTime(f1, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol * 0.1, t + dur * 0.5);
  g.gain.exponentialRampToValueAtTime(Math.max(SILENT * 2, vol), t + dur);
  g.gain.exponentialRampToValueAtTime(SILENT, t + dur + 0.08);
  src.connect(f); f.connect(g); g.connect(out);
  return t + dur + 0.08;
}

/** The few-millisecond crack at the front of an impact. */
export function transient(k: AudioKit, out: AudioNode, t: number, vol: number, freq = 2600): number {
  return noise(k, out, t, 0.012, vol, 'highpass', freq, 0.7);
}
