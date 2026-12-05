/**
 * Music theory helpers — pure functions, no Web Audio.
 *
 * The composition engine thinks in MIDI note numbers and roman-numeral chords;
 * everything here turns those into concrete pitches. Kept free of side effects
 * so `scripts/audio-check.ts` can test harmony without a browser.
 */

export type ScaleName =
  | 'major' | 'lydian' | 'mixolydian' | 'dorian' | 'aeolian' | 'phrygian'
  | 'harmonicMinor' | 'phrygianDominant';

export const SCALES: Readonly<Record<ScaleName, readonly number[]>> = {
  major: [0, 2, 4, 5, 7, 9, 11],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  aeolian: [0, 2, 3, 5, 7, 8, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  harmonicMinor: [0, 2, 3, 5, 7, 8, 11],
  phrygianDominant: [0, 1, 4, 5, 7, 8, 10],
};

export type ChordQuality =
  | 'maj' | 'min' | 'dim' | 'aug' | 'sus2' | 'sus4'
  | 'maj7' | 'min7' | 'dom7' | 'hdim7' | 'add9' | 'min9' | 'minMaj7';

/** Intervals of each chord above its root, ascending. */
export const CHORD_TONES: Readonly<Record<ChordQuality, readonly number[]>> = {
  maj: [0, 4, 7],
  min: [0, 3, 7],
  dim: [0, 3, 6],
  aug: [0, 4, 8],
  sus2: [0, 2, 7],
  sus4: [0, 5, 7],
  maj7: [0, 4, 7, 11],
  min7: [0, 3, 7, 10],
  dom7: [0, 4, 7, 10],
  hdim7: [0, 3, 6, 10],
  add9: [0, 4, 7, 14],
  min9: [0, 3, 7, 14],
  minMaj7: [0, 3, 7, 11],
};

export type Chord = {
  /** Semitones above the key's tonic, 0..11. */
  root: number;
  quality: ChordQuality;
  /** The symbol it was parsed from, for debugging and tests. */
  symbol: string;
};

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export const mod = (n: number, m: number): number => ((n % m) + m) % m;

const NUMERALS: readonly string[] = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii'];
/** Major-scale semitone of each numeral; flats/sharps move it. */
const NUMERAL_SEMITONES: readonly number[] = [0, 2, 4, 5, 7, 9, 11];

const SUFFIXES: ReadonlyArray<[string, (upper: boolean) => ChordQuality]> = [
  // Longest first so "maj7" is not read as "m" + "aj7".
  ['minmaj7', () => 'minMaj7'],
  ['maj7', () => 'maj7'],
  ['add9', (u) => (u ? 'add9' : 'min9')],
  ['sus2', () => 'sus2'],
  ['sus4', () => 'sus4'],
  ['m7b5', () => 'hdim7'],
  ['ø', () => 'hdim7'],
  ['dim', () => 'dim'],
  ['°', () => 'dim'],
  ['aug', () => 'aug'],
  ['+', () => 'aug'],
  ['9', (u) => (u ? 'add9' : 'min9')],
  ['7', (u) => (u ? 'dom7' : 'min7')],
  ['', (u) => (u ? 'maj' : 'min')],
];

/**
 * Parse a roman-numeral chord: "i", "bVI", "V7", "ivadd9", "IVmaj7", "#iv°",
 * "bIIsus2". Upper case is major, lower case minor; the numeral counts from
 * the tonic's major scale, so in A minor the relative major is "bIII".
 */
export function parseChord(symbol: string): Chord {
  let s = symbol.trim();
  let accidental = 0;
  while (s.startsWith('b') || s.startsWith('#')) {
    accidental += s[0] === 'b' ? -1 : 1;
    s = s.slice(1);
  }
  const lower = s.toLowerCase();
  // Find the longest numeral at the start (vii before vi before v).
  let idx = -1;
  let len = 0;
  for (let i = 0; i < NUMERALS.length; i++) {
    const n = NUMERALS[i];
    if (lower.startsWith(n) && n.length > len) { idx = i; len = n.length; }
  }
  if (idx < 0) throw new Error(`Bad chord symbol: ${symbol}`);
  const numeral = s.slice(0, len);
  const upper = numeral === numeral.toUpperCase();
  const suffix = s.slice(len).toLowerCase();
  let quality: ChordQuality | null = null;
  for (const [suf, q] of SUFFIXES) {
    if (suffix === suf) { quality = q(upper); break; }
  }
  if (!quality) throw new Error(`Bad chord suffix in ${symbol}`);
  return { root: mod(NUMERAL_SEMITONES[idx] + accidental, 12), quality, symbol };
}

/** Pitch classes (0..11, relative to the key's tonic) of a chord. */
export function chordPitchClasses(chord: Chord): number[] {
  return CHORD_TONES[chord.quality].map((iv) => mod(chord.root + iv, 12));
}

/**
 * The seven-note scale a melody walks over one chord, as intervals above the
 * chord root. It is the key's scale rotated to the chord root, with the chord's
 * own third/fifth/seventh forced in — so a V chord in a minor key gets its
 * raised third, and even degrees (0, 2, 4, 6) are always chord tones.
 */
export function chordScale(chord: Chord, scale: ScaleName): number[] {
  const sc = SCALES[scale];
  let base: number[];
  const pos = sc.indexOf(chord.root);
  if (pos >= 0) {
    base = [];
    for (let i = 0; i < 7; i++) base.push(mod(sc[(pos + i) % 7] - chord.root, 12));
  } else {
    // Borrowed chord: pick a mode that fits its quality.
    const tones = CHORD_TONES[chord.quality];
    const third = tones[1] ?? 4;
    if (chord.quality === 'dim' || chord.quality === 'hdim7') base = [0, 1, 3, 5, 6, 8, 10];
    else if (third === 3) base = [...SCALES.aeolian];
    else base = [...SCALES.mixolydian];
  }
  const tones = CHORD_TONES[chord.quality];
  // Suspended chords have no third: the step that would carry it doubles the
  // suspension, so a melody never plays a third against a sus chord.
  if (chord.quality === 'sus2' || chord.quality === 'sus4') {
    const sus = chord.quality === 'sus2' ? 2 : 5;
    base[1] = 2; base[2] = sus; base[3] = sus === 2 ? 5 : 7; base[4] = 7;
    if (base[5] <= 7) base[5] = 9;
    if (base[6] <= base[5]) base[6] = Math.min(11, base[5] + 1);
    return base;
  }
  // Force chord tones into the even positions.
  const fifth = tones[2] % 12;
  base[2] = tones[1] % 12;
  base[4] = fifth;
  if (tones.length > 3 && tones[3] % 12 > fifth && tones[3] < 12) base[6] = tones[3];
  // Keep the walk strictly ascending: passing tones sit between their neighbours.
  for (let i = 1; i < 7; i++) {
    if (base[i] <= base[i - 1]) base[i] = base[i - 1] + 1;
  }
  for (let i = 5; i >= 1; i--) {
    if (base[i] >= base[i + 1]) base[i] = base[i + 1] - 1;
  }
  if (base[6] >= 12) base[6] = 11;
  return base;
}

/** Midi of the chord root placed at or just below `center`. */
export function rootNear(keyMidi: number, chord: Chord, center: number): number {
  const pc = mod(keyMidi + chord.root, 12);
  let m = center - mod(center - pc, 12);
  // Put the root in [center-8, center+3] so a melody built on it stays in range.
  if (center - m > 8) m += 12;
  return m;
}

/**
 * A melody degree over a chord. Degree 0 is the root, 2 the third, 4 the fifth,
 * 7 the root an octave up, -3 the fifth below; odd degrees are passing tones.
 */
export function degreeToMidi(rootMidi: number, cs: readonly number[], degree: number): number {
  const oct = Math.floor(degree / 7);
  const idx = mod(degree, 7);
  return rootMidi + cs[idx] + 12 * oct;
}

/**
 * Voice a chord near `center`, moving as little as possible from `prev`.
 * Close voicings across inversions and octaves are tried; the one with the
 * least total motion wins, ties broken by distance to the centre. Smooth
 * voice leading is most of why a pad sounds like an arrangement and not like
 * a preset being retriggered.
 */
export function voiceLead(
  keyMidi: number, chord: Chord, center: number, prev: readonly number[] | null, maxNotes = 4,
): number[] {
  const ivs = CHORD_TONES[chord.quality].slice(0, maxNotes).map((x) => x % 12);
  const n = ivs.length;
  const rootPc = mod(keyMidi + chord.root, 12);
  let best: number[] = [];
  let bestScore = Infinity;
  for (let inv = 0; inv < n; inv++) {
    // Pitch classes in this inversion's order, stacked upward.
    const pcs: number[] = [];
    for (let i = 0; i < n; i++) pcs.push(mod(rootPc + ivs[(inv + i) % n], 12));
    for (let oct = -1; oct <= 1; oct++) {
      const bottom = center - 6 + oct * 12;
      const voicing: number[] = [];
      let last = bottom - 1;
      for (let i = 0; i < n; i++) {
        let m = last + 1 + mod(pcs[i] - (last + 1), 12);
        voicing.push(m);
        last = m;
      }
      const mean = voicing.reduce((a, b) => a + b, 0) / n;
      let score = Math.abs(mean - center) * 0.35;
      if (prev && prev.length > 0) {
        for (let i = 0; i < n; i++) {
          const p = prev[Math.min(i, prev.length - 1)];
          score += Math.abs(voicing[i] - p);
        }
      }
      // Muddy low voicings are penalised hard.
      if (voicing[0] < 48 && voicing[1] - voicing[0] < 5) score += 6;
      if (score < bestScore) { bestScore = score; best = voicing; }
    }
  }
  return best;
}

/** Small deterministic PRNG (mulberry32) so loops vary but stay repeatable. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
