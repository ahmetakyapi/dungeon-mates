/**
 * Bar-by-bar note generator. Pure: a theme in, timed note events out.
 *
 * One `Sequencer` plays one theme. Each `nextBar()` writes that bar's notes
 * into a reused event pool (no per-bar allocation once warm) and returns the
 * bar's timing. The engine schedules the events against the audio clock; tests
 * read them directly.
 *
 * What makes it sound composed rather than random:
 *  - harmony comes from a written progression and form (A A B A …);
 *  - melodies are motifs placed on chord degrees, so they follow the chords;
 *  - the pad voice-leads (each chord moves the fewest semitones);
 *  - on repeat passes motifs are ornamented (neighbour tones, octave leaps),
 *    seeded per bar so a loop evolves but is reproducible;
 *  - swing on the off-16ths, and small timing/velocity humanisation;
 *  - a tom fill at the end of the form, a crash at the top of it.
 */
import {
  chordScale, degreeToMidi, hashString, mod, parseChord, rng, rootNear, voiceLead,
  CHORD_TONES, type Chord,
} from './theory';
import type { DrumId, InstrumentId, LayerId, ThemeDef } from './themes';

export type NoteEvent = {
  /** Seconds after the bar start. */
  t: number;
  layer: LayerId;
  inst: InstrumentId | DrumId;
  drum: boolean;
  midi: number;
  /** Seconds the note is held (release comes after). */
  dur: number;
  vel: number;
};

export type BarInfo = {
  /** Bars generated so far by this sequencer, 0-based. */
  bar: number;
  section: number;
  steps: number;
  stepDur: number;
  barDur: number;
  bpm: number;
  /** Key tonic in effect for this bar (theme key + variant + boss phase). */
  key: number;
  phase: number;
  phaseChanged: boolean;
  chords: string;
};

const VEL: Record<string, number> = { X: 1, x: 0.72, o: 0.36 };

type BarChords = { a: Chord; b: Chord | null };

export class Sequencer {
  readonly theme: ThemeDef;
  readonly events: NoteEvent[] = [];
  count = 0;

  private readonly chords: BarChords[][];
  private readonly seed: number;
  private readonly variantTranspose: number;
  private readonly variant: number;
  private totalBars = 0;
  private formPos = 0;
  private barInSection = 0;
  private passes = 0;
  private phase = 0;
  private pendingPhase = 0;
  private padPrev: number[] | null = null;
  private arpPrev: number[] | null = null;
  private leadPrev: number | null = null;

  constructor(theme: ThemeDef, variant = 0, seed = 0) {
    this.theme = theme;
    this.variant = variant;
    this.variantTranspose = theme.variants ? theme.variants[mod(variant, theme.variants.length)] : 0;
    this.seed = (hashString(theme.id) ^ Math.imul(variant + 1, 7919) ^ Math.imul(seed, 104729)) >>> 0;
    this.chords = theme.sections.map((s) => s.chords.map((sym) => {
      const [a, b] = sym.split('|');
      return { a: parseChord(a), b: b ? parseChord(b) : null };
    }));
  }

  /** Boss phase (0-based). Takes effect at the next bar, restarting that phase's form. */
  setPhase(phase: number): void {
    const max = (this.theme.phases?.length ?? 1) - 1;
    this.pendingPhase = Math.max(0, Math.min(max, Math.floor(phase)));
  }

  getPhase(): number { return this.pendingPhase; }

  private form(): readonly number[] {
    return this.theme.phases?.[this.phase]?.form ?? this.theme.form;
  }

  private bpm(): number {
    return this.theme.bpm * (this.theme.phases?.[this.phase]?.bpmMul ?? 1) * (1 + this.variant * 0.02);
  }

  key(): number {
    return this.theme.key + this.variantTranspose + (this.theme.phases?.[this.phase]?.transpose ?? 0);
  }

  private push(t: number, layer: LayerId, inst: InstrumentId | DrumId, drum: boolean, midi: number, dur: number, vel: number): void {
    let e = this.events[this.count];
    if (!e) {
      e = { t: 0, layer, inst, drum, midi, dur, vel };
      this.events.push(e);
    }
    e.t = t < 0 ? 0 : t;
    e.layer = layer;
    e.inst = inst;
    e.drum = drum;
    e.midi = midi;
    e.dur = dur;
    e.vel = vel;
    this.count++;
  }

  /** Generate the next bar's events into `events[0..count)`, sorted by time. */
  nextBar(): BarInfo {
    const th = this.theme;
    this.count = 0;

    let phaseChanged = false;
    if (this.pendingPhase !== this.phase) {
      this.phase = this.pendingPhase;
      this.formPos = 0;
      this.barInSection = 0;
      phaseChanged = true;
    }

    const form = this.form();
    const section = form[this.formPos % form.length];
    const sec = th.sections[section];
    const barCh = this.chords[section][this.barInSection % this.chords[section].length];
    const steps = th.meter;
    const bpm = this.bpm();
    const stepDur = 60 / bpm / (steps === 16 ? 4 : 3);
    const barDur = steps * stepDur;
    const half = steps / 2;
    const key = this.key();
    const r = rng(this.seed ^ Math.imul(this.totalBars + 1, 2654435761));
    const swingOf = (s: number): number => (steps === 16 && s % 2 === 1 ? th.swing * stepDur : 0);
    const chordAt = (s: number): Chord => (s >= half && barCh.b ? barCh.b : barCh.a);

    // Next bar's first chord, for bass approach notes.
    const nextBarIdx = this.barInSection + 1;
    let nextChord: Chord;
    if (nextBarIdx < this.chords[section].length) nextChord = this.chords[section][nextBarIdx].a;
    else nextChord = this.chords[form[(this.formPos + 1) % form.length]][0].a;

    const lastBarOfForm = this.formPos === form.length - 1 && this.barInSection === sec.chords.length - 1;
    const firstBarOfForm = this.formPos === 0 && this.barInSection === 0;

    // --- Phase change hit ---
    if (phaseChanged && this.totalBars > 0) {
      this.push(0, 'fx', 'boom', true, key - 24, 1.5, 0.9);
      this.push(0, 'fx', 'crash', true, 0, 2.5, 0.8);
    } else if (firstBarOfForm && this.totalBars > 0) {
      this.push(0, 'perc', 'crash', true, 0, 2, 0.55);
    }

    // --- Pad ---
    const pad = th.pad;
    if (pad.rhythm === 'W') {
      const segs = barCh.b ? 2 : 1;
      for (let sgi = 0; sgi < segs; sgi++) {
        const chord = sgi === 0 ? barCh.a : barCh.b!;
        const v = voiceLead(key, chord, pad.center, this.padPrev);
        this.padPrev = v;
        const segLen = (segs === 2 ? half : steps) * stepDur;
        for (let i = 0; i < v.length; i++) {
          this.push(sgi * half * stepDur + i * 0.004, 'pad', pad.inst, false, v[i], segLen + 0.04, pad.vel * (i === 0 ? 0.9 : 1));
        }
      }
    } else {
      for (let s = 0; s < steps; s++) {
        const ch = pad.rhythm[s % pad.rhythm.length];
        if (ch === '.') continue;
        const v = voiceLead(key, chordAt(s), pad.center, this.padPrev);
        this.padPrev = v;
        const vel = pad.vel * (VEL[ch] ?? 0.72) * (0.92 + r() * 0.16);
        for (let i = 0; i < v.length; i++) {
          this.push(s * stepDur + swingOf(s) + i * 0.006, 'pad', pad.inst, false, v[i], stepDur * 1.8, vel);
        }
      }
    }

    // --- Bass ---
    this.patternLine(th.bass.pattern, steps, (s, ch, len) => {
      const chord = chordAt(s);
      const root = rootNear(key, chord, th.bass.center + 3);
      let m: number;
      switch (ch) {
        case 'R': m = root; break;
        case '5': m = root + 7 > th.bass.center + 9 ? root - 5 : root + 7; break;
        case 'O': m = root + 12; break;
        case '3': m = root + CHORD_TONES[chord.quality][1]; break;
        case 'A': {
          const nr = rootNear(key, nextChord, th.bass.center + 3);
          m = nr === root ? root + 7 : nr - 1;
          break;
        }
        default: return;
      }
      const t = s * stepDur + swingOf(s);
      this.push(t, 'bass', th.bass.inst, false, m, len * stepDur * (len >= 4 ? 0.99 : 0.9), th.bass.vel * (s % 4 === 0 ? 1 : 0.86));
    });

    // --- Lead (motif on chord degrees) ---
    // [music-breath] (10 Ara 2026, sahibi: "müzik çok sinir bozucu, bir tık iyileştir"): an act or menu
    // theme sang its tune every pass, so the same ~50 s melody looped for a whole floor. Every other
    // pass the melody rests and pad, bass and arpeggio carry the piece. Boss themes keep singing.
    const breath = !th.phases && this.passes % 2 === 1;
    const motifId = breath ? undefined : sec.lead[this.barInSection % sec.lead.length];
    const motif = motifId && motifId !== '-' ? th.motifs[motifId] : undefined;
    if (motif) {
      const vary = this.passes > 0 ? 0.45 : 0.15;
      const nudgeIdx = motif.length > 2 && r() < vary ? 1 + Math.floor(r() * (motif.length - 2)) : -1;
      const nudge = r() < 0.5 ? -1 : 1;
      const leapLast = this.passes > 0 && r() < 0.18;
      const hum = th.lead.humanize;
      // Melodic voice-leading: the whole bar moves by an octave if that lands
      // its first note nearer the last note played, so a motif that follows
      // the chords does not leap a seventh every time the root moves.
      let lo = Infinity, hi = -Infinity, sum = 0, firstP = 0;
      for (let i = 0; i < motif.length; i++) {
        const ch = chordAt(motif[i][0]);
        const p = degreeToMidi(rootNear(key, ch, th.lead.center), chordScale(ch, th.scale), motif[i][1]);
        if (i === 0) firstP = p;
        if (p < lo) lo = p;
        if (p > hi) hi = p;
        sum += p;
      }
      const mean = sum / motif.length;
      // Score each octave by closeness to the last note and the bar's centre to the register.
      let shift = 0;
      let best = Infinity;
      for (let o = -24; o <= 24; o += 12) {
        if (hi + o > th.lead.center + 14 || lo + o < th.lead.center - 12) continue;
        const score = (this.leadPrev === null ? 0 : 0.7 * Math.abs(firstP + o - this.leadPrev)) + Math.abs(mean + o - th.lead.center);
        if (score < best) { best = score; shift = o; }
      }
      for (let i = 0; i < motif.length; i++) {
        const [s, deg0, len, v = 0.8] = motif[i];
        const chord = chordAt(s);
        const root = rootNear(key, chord, th.lead.center) + shift;
        const cs = chordScale(chord, th.scale);
        let deg = deg0;
        if (i === nudgeIdx) deg += nudge;
        let m = degreeToMidi(root, cs, deg);
        if (leapLast && i === motif.length - 1 && m + 12 <= th.lead.center + 17) m += 12;
        const t = s * stepDur + swingOf(s) + (r() - 0.5) * 2 * hum;
        this.push(t, 'lead', th.lead.inst, false, m, len * stepDur * 0.94, th.lead.vel * v * (0.92 + r() * 0.14));
        this.leadPrev = m;
      }
    }

    // --- Arpeggio ---
    if (th.arp) {
      const arp = th.arp;
      let lastChord: Chord | null = null;
      let ext: number[] = [];
      this.patternLine(arp.pattern, steps, (s, ch, len) => {
        const idx = ch.charCodeAt(0) - 48;
        if (idx < 0 || idx > 9) return;
        const chord = chordAt(s);
        if (chord !== lastChord) {
          const v = voiceLead(key, chord, arp.center, this.arpPrev, 3);
          this.arpPrev = v;
          ext = [v[0], v[1], v[2], v[0] + 12, v[1] + 12, v[2] + 12, v[0] + 24, v[1] + 24, v[2] + 24, v[0] + 36];
          lastChord = chord;
        }
        const accent = s % 4 === 0 ? 1 : 0.78;
        this.push(s * stepDur + swingOf(s), 'arp', arp.inst, false, ext[idx], Math.max(1.4, len) * stepDur, arp.vel * accent * (0.9 + r() * 0.15));
      });
    }

    // --- Counter-line (degrees, held) ---
    if (th.counter) {
      const c = th.counter;
      this.patternLine(c.pattern, steps, (s, ch, len) => {
        const deg = ch.charCodeAt(0) - 48;
        if (deg < 0 || deg > 9) return;
        const chord = chordAt(s);
        const m = degreeToMidi(rootNear(key, chord, c.center), chordScale(chord, th.scale), deg);
        this.push(s * stepDur + swingOf(s), 'counter', c.inst, false, m, len * stepDur * 0.96, c.vel);
      });
    }

    // --- Drums ---
    const fillFrom = lastBarOfForm ? steps - (steps === 16 ? 4 : 3) : steps;
    for (let li = 0; li < th.drums.length; li++) {
      const line = th.drums[li];
      const pat = line.pat;
      const off = pat.length >= steps * 2 ? (this.totalBars % 2) * steps : 0;
      for (let s = 0; s < steps; s++) {
        // The fill replaces snares and hats in the last beat of the form.
        if (s >= fillFrom && line.layer === 'drums' && line.id !== 'kick') continue;
        const ch = pat[(off + s) % pat.length];
        const vel = VEL[ch];
        if (!vel) continue;
        const jitter = line.id === 'kick' && s % 4 === 0 ? 0 : (r() - 0.5) * 0.006;
        const midi = line.id === 'timp' ? rootNear(key, chordAt(s), 42) : key;
        this.push(s * stepDur + swingOf(s) + jitter, line.layer, line.id, true, midi, stepDur, vel * (0.9 + r() * 0.16));
      }
    }
    if (lastBarOfForm) {
      for (let s = fillFrom; s < steps; s++) {
        const k = s - fillFrom;
        const id: DrumId = k < (steps - fillFrom) / 2 ? 'tom_hi' : 'tom_lo';
        this.push(s * stepDur + swingOf(s), 'drums', id, true, key, stepDur, 0.62 + 0.12 * k);
      }
    }

    // Sort by time (insertion sort: small n, pool objects only swap).
    const ev = this.events;
    for (let i = 1; i < this.count; i++) {
      const e = ev[i];
      let j = i - 1;
      while (j >= 0 && ev[j].t > e.t) { ev[j + 1] = ev[j]; j--; }
      ev[j + 1] = e;
    }

    const info: BarInfo = {
      bar: this.totalBars, section, steps, stepDur, barDur, bpm, key,
      phase: this.phase, phaseChanged,
      chords: barCh.b ? `${barCh.a.symbol}|${barCh.b.symbol}` : barCh.a.symbol,
    };

    // Advance the form.
    this.totalBars++;
    this.barInSection++;
    if (this.barInSection >= sec.chords.length) {
      this.barInSection = 0;
      this.formPos++;
      if (this.formPos >= form.length) { this.formPos = 0; this.passes++; }
    }
    return info;
  }

  /** Walk a pattern string for this bar, calling `fn(step, char, lengthInSteps)` for each onset. */
  private patternLine(pattern: string, steps: number, fn: (s: number, ch: string, len: number) => void): void {
    const off = pattern.length >= steps * 2 ? (this.totalBars % 2) * steps : 0;
    for (let s = 0; s < steps; s++) {
      const ch = pattern[(off + s) % pattern.length];
      if (ch === '.' || ch === '-') continue;
      let len = 1;
      while (s + len < steps && pattern[(off + s + len) % pattern.length] === '-') len++;
      fn(s, ch, len);
    }
  }
}

/** Convenience for tests: the next `bars` bars as plain arrays. */
export function renderBars(theme: ThemeDef, bars: number, opts: { variant?: number; phase?: number } = {}): Array<{ info: BarInfo; events: NoteEvent[] }> {
  const seq = new Sequencer(theme, opts.variant ?? 0);
  if (opts.phase) seq.setPhase(opts.phase);
  const out: Array<{ info: BarInfo; events: NoteEvent[] }> = [];
  for (let i = 0; i < bars; i++) {
    const info = seq.nextBar();
    out.push({ info, events: seq.events.slice(0, seq.count).map((e) => ({ ...e })) });
  }
  return out;
}
