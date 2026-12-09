/**
 * The soundtrack, as data.
 *
 * Every piece is written the way a person would sketch it: a key, a tempo, a
 * chord progression per section, a form, a handful of melodic motifs, and
 * one-bar patterns for bass, arpeggio, counter-line and drums. The sequencer
 * (`sequencer.ts`) turns that into notes; nothing here touches Web Audio.
 *
 * Motif degrees are relative to the chord under them (0 root, 2 third, 4 fifth,
 * 7 octave, odd numbers are passing tones), so one motif moves with the
 * harmony the way a real melody sequence does.
 *
 * Layers fade in with the music intensity (0..1): `layers[id] = [start, full]`.
 * Exploration sits near 0.15, a fight 0.45–0.85, a boss 0.65–1.
 */
import type { ScaleName } from './theory';

export type LayerId = 'pad' | 'bass' | 'lead' | 'arp' | 'counter' | 'drums' | 'perc' | 'fx';
export const LAYER_IDS: readonly LayerId[] = ['pad', 'bass', 'lead', 'arp', 'counter', 'drums', 'perc', 'fx'];

export type InstrumentId =
  | 'pad_warm' | 'pad_dark' | 'choir' | 'organ' | 'strings'
  | 'epiano' | 'bell' | 'pluck' | 'marimba' | 'flute' | 'lead_saw' | 'brass'
  | 'bass_sub' | 'bass_pluck' | 'bass_saw';

export type DrumId =
  | 'kick' | 'snare' | 'hat' | 'ohat' | 'tom_hi' | 'tom_lo' | 'taiko'
  | 'shaker' | 'clap' | 'rim' | 'crash' | 'anvil' | 'timp' | 'boom';

/** [step, degree, length in steps, velocity 0..1 (default 0.8)] */
export type MotifNote = readonly [number, number, number, number?];

export type Section = {
  /** One chord per bar; "iv|V" splits the bar in half. */
  chords: readonly string[];
  /** Motif id per bar, '-' for a rest bar (the counter-line answers there). */
  lead: readonly string[];
};

export type Part = {
  inst: InstrumentId;
  /** Register centre, MIDI. */
  center: number;
  vel: number;
};

/** Pattern chars — bass: R root, 5 fifth, O octave, 3 third, A approach to next root, - hold, . rest. */
export type PatternPart = Part & { pattern: string };

export type DrumLine = {
  id: DrumId;
  layer: 'drums' | 'perc';
  /** X accent, x hit, o ghost, . rest. One or two bars long. */
  pat: string;
};

export type BossPhaseDef = {
  /** Section order while in this phase. */
  form: readonly number[];
  /** Key change in semitones (Karanmir's last phase lifts a semitone). */
  transpose: number;
  bpmMul: number;
  /** Intensity never drops below this in the phase. */
  floor: number;
};

export type ThemeId =
  | 'menu' | 'shop' | 'surface' | 'depths' | 'inferno'
  | 'boss_iron' | 'boss_wild' | 'boss_flame' | 'boss_final';

export type ThemeDef = {
  id: ThemeId;
  title: string;
  bpm: number;
  /** Delay of every off 16th, as a fraction of a step (0 straight, 0.33 hard shuffle). */
  swing: number;
  /** Steps per bar: 16 (4/4 in 16ths) or 12 (12/8). */
  meter: 16 | 12;
  /** Tonic, MIDI. */
  key: number;
  scale: ScaleName;
  sections: readonly Section[];
  form: readonly number[];
  motifs: Readonly<Record<string, readonly MotifNote[]>>;
  lead: Part & { humanize: number };
  /** `rhythm` W = one sustained chord per chord change, else a stab pattern. */
  pad: Part & { rhythm: string };
  bass: PatternPart;
  /** Digits index the pad voicing stacked upward over two octaves. */
  arp?: PatternPart;
  /** Digits are degrees over the chord (like motifs), '-' holds. */
  counter?: PatternPart;
  drums: readonly DrumLine[];
  layers: Readonly<Partial<Record<LayerId, readonly [number, number]>>>;
  /** Reverb send and lead delay send, 0..1. */
  fx: { reverb: number; delay: number };
  /** Per-floor variety for act themes: transposition by variant index. */
  variants?: readonly number[];
  phases?: readonly BossPhaseDef[];
};

// ---------------------------------------------------------------------------
// Menü / Lobi — "Kamp Ateşi": D dorian, slow, swung electric piano by a fire.
// ---------------------------------------------------------------------------
const MENU: ThemeDef = {
  id: 'menu', title: 'Kamp Ateşi',
  bpm: 82, swing: 0.16, meter: 16, key: 50, scale: 'dorian',
  sections: [
    { chords: ['i9', 'IV', 'bVIImaj7', 'i9'], lead: ['a', 'a2', 'b', 'c'] },
    { chords: ['bIIImaj7', 'bVII', 'IV', 'v7'], lead: ['b', '-', 'a2', 'c'] },
  ],
  form: [0, 0, 1, 0],
  motifs: {
    a: [[0, 4, 3], [3, 2, 1, 0.6], [4, 4, 4], [8, 7, 2], [10, 6, 2, 0.7], [12, 4, 4]],
    a2: [[0, 4, 3], [3, 2, 1, 0.6], [4, 4, 2], [6, 5, 2, 0.6], [8, 4, 2], [10, 2, 2], [12, 0, 4]],
    b: [[0, 2, 2], [2, 4, 2], [4, 7, 6], [12, 6, 2, 0.6], [14, 4, 2]],
    c: [[0, 4, 4], [4, 2, 4], [8, 1, 3, 0.6], [11, 0, 5]],
  },
  lead: { inst: 'flute', center: 72, vel: 0.5, humanize: 0.012 },
  pad: { inst: 'pad_warm', center: 62, vel: 0.42, rhythm: 'W' },
  bass: { inst: 'bass_sub', center: 41, vel: 0.62, pattern: 'R-----.R--5-----' },
  arp: { inst: 'epiano', center: 62, vel: 0.36, pattern: '0..2..1.3..2..1.' },
  counter: { inst: 'bell', center: 79, vel: 0.22, pattern: '........4-------' },
  drums: [
    { id: 'kick', layer: 'drums', pat: 'X.........x.....' },
    { id: 'rim', layer: 'drums', pat: '....x.......x..o' },
    { id: 'shaker', layer: 'perc', pat: 'x.o.x.o.x.o.x.oo' },
  ],
  layers: { pad: [0, 0.05], arp: [0, 0.1], bass: [0.05, 0.2], lead: [0.2, 0.4], drums: [0.25, 0.5], perc: [0.4, 0.7], counter: [0.5, 0.8], fx: [0, 0] },
  fx: { reverb: 0.42, delay: 0.22 },
};

// ---------------------------------------------------------------------------
// Dükkân — "Tüccarın Çadırı": F major shuffle, marimba over a walking bass.
// ---------------------------------------------------------------------------
const SHOP: ThemeDef = {
  id: 'shop', title: 'Tüccarın Çadırı',
  bpm: 104, swing: 0.24, meter: 16, key: 53, scale: 'major',
  sections: [
    { chords: ['Imaj7', 'vi7', 'ii7', 'V7'], lead: ['a', 'b', 'a', 'c'] },
    { chords: ['IVmaj7', 'iii7', 'ii7', 'V7'], lead: ['b', 'a', '-', 'c'] },
  ],
  form: [0, 0, 1, 0],
  motifs: {
    a: [[0, 4, 2], [2, 2, 2, 0.6], [4, 0, 2], [6, 2, 2, 0.6], [8, 4, 4], [14, 6, 2, 0.6]],
    b: [[0, 7, 2], [3, 6, 1, 0.5], [4, 4, 2], [6, 2, 2, 0.6], [8, 3, 2, 0.6], [10, 4, 6]],
    c: [[0, 2, 2], [2, 4, 2], [4, 6, 2], [6, 4, 2, 0.6], [8, 1, 2, 0.7], [10, 2, 6]],
  },
  lead: { inst: 'marimba', center: 74, vel: 0.62, humanize: 0.01 },
  pad: { inst: 'epiano', center: 62, vel: 0.36, rhythm: '..x...x...x...x.' },
  bass: { inst: 'bass_pluck', center: 41, vel: 0.62, pattern: 'R...3...5...A...' },
  counter: { inst: 'flute', center: 79, vel: 0.26, pattern: '4-------2-------' },
  drums: [
    { id: 'kick', layer: 'drums', pat: 'X.......x.x.....' },
    { id: 'hat', layer: 'drums', pat: 'x.ox.ox.x.ox.ox.' },
    { id: 'rim', layer: 'drums', pat: '....x.......x...' },
    { id: 'shaker', layer: 'perc', pat: 'oxoxoxoxoxoxoxox' },
  ],
  layers: { pad: [0, 0.05], bass: [0, 0.1], lead: [0.1, 0.3], drums: [0.2, 0.4], counter: [0.5, 0.8], perc: [0.45, 0.7], fx: [0, 0] },
  fx: { reverb: 0.28, delay: 0.12 },
};

// ---------------------------------------------------------------------------
// I. Perde · Yüzey (kat 1-4) — "Fener Yolu": A aeolian folk march; harp-like
// plucks and a flute tune when exploring, drums and a driving arpeggio in a fight.
// ---------------------------------------------------------------------------
const SURFACE: ThemeDef = {
  id: 'surface', title: 'Fener Yolu',
  bpm: 96, swing: 0.08, meter: 16, key: 57, scale: 'aeolian',
  sections: [
    { chords: ['i', 'bVI', 'bIII', 'bVII'], lead: ['a', 'a2', 'a', 'b'] },
    { chords: ['iv', 'i', 'bVI', 'V'], lead: ['b', 'a2', '-', 'c'] },
  ],
  form: [0, 0, 1, 0, 1],
  motifs: {
    a: [[0, 0, 2], [2, 2, 2], [4, 4, 4], [8, 5, 2, 0.65], [10, 4, 2], [12, 2, 4]],
    a2: [[0, 0, 2], [2, 2, 2], [4, 4, 3], [7, 7, 1, 0.6], [8, 6, 2, 0.65], [10, 4, 2], [12, 4, 4]],
    b: [[0, 4, 6], [6, 5, 2, 0.6], [8, 4, 2], [10, 2, 2], [12, 1, 2, 0.6], [14, 2, 2]],
    c: [[0, 4, 3], [3, 2, 1, 0.6], [4, 0, 4], [8, 2, 4], [12, 4, 4]],
  },
  lead: { inst: 'flute', center: 74, vel: 0.5, humanize: 0.01 },
  pad: { inst: 'strings', center: 62, vel: 0.36, rhythm: 'W' },
  bass: { inst: 'bass_pluck', center: 40, vel: 0.66, pattern: 'R..R..5.R..O..5.' },
  arp: { inst: 'pluck', center: 64, vel: 0.4, pattern: '0.1.2.1.3.1.2.1.' },
  counter: { inst: 'brass', center: 67, vel: 0.3, pattern: '2-------4---2---' },
  drums: [
    { id: 'kick', layer: 'drums', pat: 'X......x..X.....' },
    { id: 'snare', layer: 'drums', pat: '....X.......X..o' },
    { id: 'hat', layer: 'drums', pat: 'x.o.x.o.x.o.x.ox' },
    { id: 'shaker', layer: 'perc', pat: '..o...o...o...o.' },
    { id: 'tom_lo', layer: 'perc', pat: 'X.....x.........X.....x...x.x...' },
  ],
  layers: { pad: [0, 0.05], bass: [0.02, 0.12], lead: [0.04, 0.16], perc: [0.1, 0.3], drums: [0.25, 0.5], arp: [0.3, 0.55], counter: [0.62, 0.88], fx: [0, 0] },
  fx: { reverb: 0.32, delay: 0.2 },
  variants: [0, -2, 1, -1],
};

// ---------------------------------------------------------------------------
// II. Perde · Derinlikler (kat 5-7) — "Yankı Mağaraları": D phrygian, slow,
// a glassy bell tune in a cave of reverb; taiko heartbeat when monsters wake.
// ---------------------------------------------------------------------------
const DEPTHS: ThemeDef = {
  id: 'depths', title: 'Yankı Mağaraları',
  bpm: 74, swing: 0, meter: 16, key: 50, scale: 'phrygian',
  sections: [
    { chords: ['i', 'bII', 'i', 'bVII'], lead: ['a', '-', 'b', 'c'] },
    { chords: ['bVImaj7', 'bII', 'iv', 'bVII'], lead: ['b', 'a', '-', 'c'] },
  ],
  form: [0, 1, 0, 1],
  motifs: {
    a: [[0, 4, 6], [6, 5, 2, 0.6], [8, 4, 8]],
    b: [[0, 7, 4], [4, 5, 4, 0.7], [8, 4, 4], [12, 1, 4, 0.7]],
    c: [[2, 2, 6], [8, 1, 4, 0.7], [12, 0, 4]],
  },
  lead: { inst: 'bell', center: 74, vel: 0.46, humanize: 0.014 },
  pad: { inst: 'pad_dark', center: 57, vel: 0.44, rhythm: 'W' },
  bass: { inst: 'bass_sub', center: 38, vel: 0.68, pattern: 'R-------5-------' },
  arp: { inst: 'pluck', center: 62, vel: 0.32, pattern: '0..2..1..3..2...' },
  counter: { inst: 'choir', center: 69, vel: 0.3, pattern: '4---------------' },
  drums: [
    { id: 'taiko', layer: 'drums', pat: 'X.........x.....' },
    { id: 'kick', layer: 'drums', pat: 'X..x............' },
    { id: 'rim', layer: 'drums', pat: '........x.....o.' },
    { id: 'hat', layer: 'perc', pat: 'o...o...o...o.oo' },
    { id: 'tom_lo', layer: 'perc', pat: '......x.......x.' },
  ],
  layers: { pad: [0, 0.05], bass: [0, 0.1], lead: [0.05, 0.18], counter: [0.2, 0.5], drums: [0.3, 0.55], arp: [0.4, 0.65], perc: [0.55, 0.8], fx: [0, 0] },
  fx: { reverb: 0.62, delay: 0.3 },
  variants: [0, 2, -1],
};

// ---------------------------------------------------------------------------
// III. Perde · Ateşin Kalbi (kat 8-10) — "Kor Yürüyüşü": E harmonic minor,
// galloping saw bass, war drums, a sawtooth lead and brass stabs.
// ---------------------------------------------------------------------------
const INFERNO: ThemeDef = {
  id: 'inferno', title: 'Kor Yürüyüşü',
  bpm: 116, swing: 0, meter: 16, key: 52, scale: 'harmonicMinor',
  sections: [
    { chords: ['i', 'bVI', 'iv', 'V'], lead: ['a', 'a2', 'b', 'c'] },
    { chords: ['i', 'bVII', 'bVI', 'V7'], lead: ['a2', '-', 'b', 'c'] },
  ],
  form: [0, 0, 1, 0],
  motifs: {
    a: [[0, 0, 2], [2, 2, 2], [4, 4, 2], [6, 7, 4], [10, 6, 2, 0.65], [12, 4, 4]],
    a2: [[0, 7, 3], [3, 6, 1, 0.6], [4, 4, 2], [6, 2, 2], [8, 4, 4], [12, 1, 2, 0.6], [14, 2, 2]],
    b: [[0, 4, 4], [4, 5, 2, 0.6], [6, 4, 2], [8, 2, 4], [12, 0, 4]],
    c: [[0, 2, 2], [2, 4, 2], [4, 2, 2, 0.6], [6, 1, 2, 0.6], [8, 0, 8]],
  },
  lead: { inst: 'lead_saw', center: 69, vel: 0.36, humanize: 0.006 },
  pad: { inst: 'strings', center: 60, vel: 0.36, rhythm: 'W' },
  bass: { inst: 'bass_saw', center: 40, vel: 0.6, pattern: 'R.RR.RR.R.RR5.O.' },
  arp: { inst: 'pluck', center: 64, vel: 0.32, pattern: '0101210101213121' },
  counter: { inst: 'brass', center: 64, vel: 0.36, pattern: '0..0..2.........' },
  drums: [
    { id: 'kick', layer: 'drums', pat: 'X...x...X..x.x..' },
    { id: 'snare', layer: 'drums', pat: '....X.......X..x' },
    { id: 'hat', layer: 'drums', pat: 'x.x.x.x.x.x.x.xx' },
    { id: 'taiko', layer: 'perc', pat: 'X..X..X.X..X..X.' },
    { id: 'ohat', layer: 'perc', pat: '..x...x...x...x.' },
  ],
  layers: { pad: [0, 0.05], bass: [0.0, 0.12], lead: [0.1, 0.25], drums: [0.22, 0.45], arp: [0.35, 0.6], perc: [0.5, 0.75], counter: [0.6, 0.85], fx: [0, 0] },
  fx: { reverb: 0.3, delay: 0.16 },
  variants: [0, 1, 3],
};

// ---------------------------------------------------------------------------
// Boss · Demir ve Taş — Dorvan, Miran, Gorbak Reis.
// D minor, heavy and square: brass melody, anvil on the off-beats.
// ---------------------------------------------------------------------------
const BOSS_IRON: ThemeDef = {
  id: 'boss_iron', title: 'Örs ve Taş',
  bpm: 108, swing: 0, meter: 16, key: 50, scale: 'aeolian',
  sections: [
    { chords: ['i', 'i', 'bVI', 'bVII'], lead: ['a', 'b', 'a', 'c'] },
    { chords: ['i', 'bII', 'bVI', 'V'], lead: ['b', 'a', 'b', 'c'] },
    { chords: ['iv', 'bVI', 'bVII', 'V7'], lead: ['d', 'd', 'b', 'c'] },
  ],
  form: [0, 0, 1, 0],
  motifs: {
    a: [[0, 0, 4], [4, 4, 4], [8, 3, 2, 0.65], [10, 2, 2], [12, 0, 4]],
    b: [[0, 4, 6], [6, 5, 2, 0.65], [8, 7, 8]],
    c: [[0, 4, 2], [2, 2, 2], [4, 1, 4, 0.7], [8, 0, 8]],
    d: [[0, 7, 2], [2, 6, 2, 0.6], [4, 4, 2], [6, 2, 2, 0.6], [8, 4, 6], [14, 5, 2, 0.6]],
  },
  lead: { inst: 'brass', center: 67, vel: 0.5, humanize: 0.006 },
  pad: { inst: 'pad_dark', center: 57, vel: 0.36, rhythm: 'W' },
  bass: { inst: 'bass_saw', center: 38, vel: 0.68, pattern: 'R.R..R.RR..R.5O.' },
  counter: { inst: 'choir', center: 64, vel: 0.3, pattern: '0-------2-------' },
  arp: { inst: 'pluck', center: 62, vel: 0.28, pattern: '0.0.1.0.2.0.1.0.' },
  drums: [
    { id: 'kick', layer: 'drums', pat: 'X..X..X.X..X..X.' },
    { id: 'snare', layer: 'drums', pat: '....X.......X...' },
    { id: 'anvil', layer: 'drums', pat: '..X...X...X...X.' },
    { id: 'taiko', layer: 'perc', pat: 'X.......X.X.....' },
    { id: 'hat', layer: 'perc', pat: 'x.x.x.x.x.x.x.x.' },
  ],
  layers: { pad: [0, 0.05], bass: [0, 0.1], lead: [0.2, 0.4], drums: [0.3, 0.5], counter: [0.55, 0.8], perc: [0.6, 0.85], arp: [0.8, 1], fx: [0, 0] },
  fx: { reverb: 0.34, delay: 0.1 },
  phases: [
    { form: [0, 0, 1, 0], transpose: 0, bpmMul: 1, floor: 0.6 },
    { form: [1, 1, 0, 1], transpose: 0, bpmMul: 1.04, floor: 0.78 },
    { form: [2, 1, 2, 1], transpose: 1, bpmMul: 1.08, floor: 0.95 },
  ],
};

// ---------------------------------------------------------------------------
// Boss · Vahşi Dokuma — Selvira, Morvena, Veylin. B harmonic minor in
// 12/8: a witch's dance, choir and bells over triplet shakers.
// ---------------------------------------------------------------------------
const BOSS_WILD: ThemeDef = {
  id: 'boss_wild', title: 'Cadının Dokuması',
  bpm: 112, swing: 0, meter: 12, key: 47, scale: 'harmonicMinor',
  sections: [
    { chords: ['i', 'iv', 'bVI', 'V'], lead: ['a', 'b', 'a', 'c'] },
    { chords: ['i', 'bII', 'V', 'i'], lead: ['b', 'a', 'c', '-'] },
    { chords: ['iv', 'V', 'bVI', 'V7'], lead: ['d', 'd', 'b', 'c'] },
  ],
  form: [0, 0, 1, 0],
  motifs: {
    a: [[0, 4, 3], [3, 5, 2, 0.65], [5, 4, 1, 0.55], [6, 2, 3], [9, 1, 3, 0.7]],
    b: [[0, 7, 6], [6, 6, 3, 0.65], [9, 4, 3]],
    c: [[0, 2, 3], [3, 1, 3, 0.7], [6, 0, 6]],
    d: [[0, 4, 2], [2, 5, 1, 0.55], [3, 7, 3], [6, 6, 2, 0.6], [8, 5, 1, 0.55], [9, 4, 3]],
  },
  lead: { inst: 'bell', center: 74, vel: 0.5, humanize: 0.01 },
  pad: { inst: 'choir', center: 59, vel: 0.36, rhythm: 'W' },
  bass: { inst: 'bass_pluck', center: 38, vel: 0.66, pattern: 'R..5..R..A..' },
  arp: { inst: 'pluck', center: 62, vel: 0.34, pattern: '012120123210' },
  counter: { inst: 'strings', center: 67, vel: 0.3, pattern: '4-----2-----' },
  drums: [
    { id: 'kick', layer: 'drums', pat: 'X.....X..x..' },
    { id: 'snare', layer: 'drums', pat: '...X.....X..' },
    { id: 'shaker', layer: 'drums', pat: 'xooxooxooxoo' },
    { id: 'taiko', layer: 'perc', pat: 'X..x..X..x.x' },
    { id: 'tom_hi', layer: 'perc', pat: '.....x.....x' },
  ],
  layers: { pad: [0, 0.05], bass: [0, 0.1], lead: [0.15, 0.35], drums: [0.3, 0.5], arp: [0.5, 0.75], counter: [0.6, 0.85], perc: [0.7, 0.95], fx: [0, 0] },
  fx: { reverb: 0.48, delay: 0.24 },
  phases: [
    { form: [0, 0, 1, 0], transpose: 0, bpmMul: 1, floor: 0.6 },
    { form: [1, 0, 1, 2], transpose: 0, bpmMul: 1.05, floor: 0.8 },
    { form: [2, 2, 1, 2], transpose: 2, bpmMul: 1.1, floor: 0.95 },
  ],
};

// ---------------------------------------------------------------------------
// Boss · Alev Yemini — Kael, Vorag. E phrygian dominant, fast:
// galloping saw bass, sawtooth lead, brass hits.
// ---------------------------------------------------------------------------
const BOSS_FLAME: ThemeDef = {
  id: 'boss_flame', title: 'Alev Yemini',
  bpm: 136, swing: 0, meter: 16, key: 52, scale: 'phrygianDominant',
  sections: [
    { chords: ['I', 'bII', 'I', 'bvii'], lead: ['a', 'b', 'a', 'c'] },
    { chords: ['iv', 'bVI', 'bII', 'I'], lead: ['b', 'a', 'b', 'c'] },
    { chords: ['I', 'bII', 'bVII', 'bII'], lead: ['d', 'd', 'a', 'c'] },
  ],
  form: [0, 0, 1, 0],
  motifs: {
    a: [[0, 0, 2], [2, 1, 2], [4, 2, 2], [6, 4, 2], [8, 5, 4, 0.7], [12, 4, 4]],
    b: [[0, 7, 4], [4, 6, 2, 0.6], [6, 5, 2, 0.6], [8, 4, 8]],
    c: [[0, 4, 2], [2, 2, 2], [4, 1, 4], [8, 0, 8]],
    d: [[0, 7, 1], [1, 4, 1, 0.55], [2, 7, 1], [3, 4, 1, 0.55], [4, 8, 2], [6, 7, 2], [8, 5, 2], [10, 4, 6]],
  },
  lead: { inst: 'lead_saw', center: 69, vel: 0.38, humanize: 0.004 },
  pad: { inst: 'strings', center: 60, vel: 0.34, rhythm: 'W' },
  bass: { inst: 'bass_saw', center: 40, vel: 0.62, pattern: 'RRR.RR.RRRR.RO5.' },
  counter: { inst: 'brass', center: 64, vel: 0.4, pattern: '0..0..2.........' },
  arp: { inst: 'pluck', center: 64, vel: 0.3, pattern: '0121012101210123' },
  drums: [
    { id: 'kick', layer: 'drums', pat: 'X.x.X.x.X.x.X.xx' },
    { id: 'snare', layer: 'drums', pat: '....X.......X...' },
    { id: 'hat', layer: 'drums', pat: 'x.o.x.o.x.o.x.ox' }, // [music-breath] was sixteen straight hits
    { id: 'taiko', layer: 'perc', pat: 'X..X..X...X..X..' },
    { id: 'clap', layer: 'perc', pat: '....x.......x..x' },
  ],
  layers: { pad: [0, 0.05], bass: [0, 0.1], lead: [0.2, 0.4], drums: [0.25, 0.45], counter: [0.55, 0.8], arp: [0.65, 0.9], perc: [0.7, 0.95], fx: [0, 0] },
  fx: { reverb: 0.3, delay: 0.14 },
  phases: [
    { form: [0, 0, 1, 0], transpose: 0, bpmMul: 1, floor: 0.62 },
    { form: [1, 0, 1, 2], transpose: 0, bpmMul: 1.03, floor: 0.8 },
    { form: [2, 1, 2, 2], transpose: 1, bpmMul: 1.07, floor: 0.96 },
  ],
};

// ---------------------------------------------------------------------------
// Final · Karanmir — C harmonic minor; organ and choir, brass theme, timpani.
// Four phases, the last a semitone higher and faster, everything playing.
// ---------------------------------------------------------------------------
const BOSS_FINAL: ThemeDef = {
  id: 'boss_final', title: 'Ateş-i Kadim',
  bpm: 100, swing: 0, meter: 16, key: 48, scale: 'harmonicMinor',
  sections: [
    { chords: ['i', 'bVI', 'iv', 'V'], lead: ['a', 'a2', 'b', 'c'] },
    { chords: ['i', 'bII', 'bVI', 'V7'], lead: ['b', 'a', 'a2', 'c'] },
    { chords: ['bVI', 'bVII', 'i', 'i'], lead: ['d', 'd', 'b', '-'] },
    { chords: ['iv', 'bII', 'V', 'i'], lead: ['a2', 'b', 'c', 'a'] },
  ],
  form: [0, 0, 1, 0],
  motifs: {
    a: [[0, 0, 4], [4, 2, 4], [8, 4, 6], [14, 5, 2, 0.6]],
    a2: [[0, 4, 4], [4, 5, 2, 0.65], [6, 4, 2], [8, 2, 4], [12, 1, 4, 0.7]],
    b: [[0, 7, 8], [8, 6, 4, 0.7], [12, 4, 4]],
    c: [[0, 2, 4], [4, 1, 4, 0.7], [8, 0, 8]],
    d: [[0, 4, 2], [2, 4, 1, 0.6], [3, 4, 1, 0.6], [4, 7, 4], [8, 6, 2, 0.65], [10, 4, 2], [12, 2, 4]],
  },
  lead: { inst: 'brass', center: 67, vel: 0.52, humanize: 0.006 },
  pad: { inst: 'organ', center: 60, vel: 0.32, rhythm: 'W' },
  bass: { inst: 'bass_saw', center: 36, vel: 0.66, pattern: 'R-.R-.R.R-.R-.5.' },
  counter: { inst: 'choir', center: 67, vel: 0.36, pattern: '0-------4-------' },
  arp: { inst: 'strings', center: 72, vel: 0.24, pattern: '0123210123210123' },
  drums: [
    { id: 'timp', layer: 'drums', pat: 'X.......x.......' },
    { id: 'kick', layer: 'drums', pat: 'X...X...X...X.x.' },
    { id: 'snare', layer: 'drums', pat: '....X.......X..x' },
    { id: 'taiko', layer: 'perc', pat: 'X..X..X.X..X.XXX' },
    { id: 'hat', layer: 'perc', pat: 'x.x.x.x.x.x.x.x.' },
    { id: 'anvil', layer: 'perc', pat: '......X.......X.' },
  ],
  layers: { pad: [0, 0.05], bass: [0, 0.1], lead: [0.2, 0.4], counter: [0.4, 0.65], drums: [0.3, 0.5], arp: [0.6, 0.85], perc: [0.7, 0.95], fx: [0, 0] },
  fx: { reverb: 0.46, delay: 0.12 },
  phases: [
    { form: [0, 0, 1, 0], transpose: 0, bpmMul: 1, floor: 0.6 },
    { form: [1, 1, 0, 1], transpose: 0, bpmMul: 1.04, floor: 0.72 },
    { form: [2, 3, 2, 3], transpose: 0, bpmMul: 1.08, floor: 0.85 },
    { form: [3, 1, 2, 3], transpose: 1, bpmMul: 1.14, floor: 1 },
  ],
};

export const THEMES: Readonly<Record<ThemeId, ThemeDef>> = {
  menu: MENU, shop: SHOP, surface: SURFACE, depths: DEPTHS, inferno: INFERNO,
  boss_iron: BOSS_IRON, boss_wild: BOSS_WILD, boss_flame: BOSS_FLAME, boss_final: BOSS_FINAL,
};

export const THEME_IDS = Object.keys(THEMES) as ThemeId[];

/** Act theme of a story floor (1-10; deeper floors already folded by themeFloorOf). */
export function actThemeFor(themeFloor: number): { theme: ThemeId; variant: number } {
  if (themeFloor <= 4) return { theme: 'surface', variant: Math.max(0, themeFloor - 1) };
  if (themeFloor <= 7) return { theme: 'depths', variant: themeFloor - 5 };
  return { theme: 'inferno', variant: Math.min(2, themeFloor - 8) };
}

/** Which boss family a boss belongs to, by monster type. Unknown bosses fight to Örs ve Taş. */
export function bossThemeFor(monsterType: string): ThemeId {
  switch (monsterType) {
    case 'boss_demon': return 'boss_final';
    case 'boss_spider_queen':
    case 'boss_hag':
    case 'boss_spriggan': return 'boss_wild';
    case 'boss_flame_knight':
    case 'boss_cinder_dragon': return 'boss_flame';
    default: return 'boss_iron';
  }
}

// ---------------------------------------------------------------------------
// Stingers — short composed one-shots. [beat, instrument, midi notes, length in beats, velocity]
// ---------------------------------------------------------------------------
export type StingerId = 'victory' | 'defeat' | 'floorComplete' | 'roomCleared' | 'bossDown';
export type StingerNote = readonly [number, InstrumentId | DrumId, readonly number[], number, number];
export type StingerDef = { bpm: number; notes: readonly StingerNote[]; reverb: number };

export const STINGERS: Readonly<Record<StingerId, StingerDef>> = {
  // Ta-ta-taaa in C, then a held tonic with a bell line on top.
  victory: {
    bpm: 112, reverb: 0.5,
    notes: [
      [0, 'timp', [36], 0.5, 0.9], [0, 'crash', [0], 2, 0.6],
      [0, 'brass', [60, 64, 67], 0.3, 0.75], [0.33, 'brass', [60, 64, 67], 0.3, 0.6], [0.66, 'brass', [60, 64, 67], 0.3, 0.7],
      [1, 'brass', [65, 69, 72], 0.9, 0.8], [1, 'timp', [41], 0.5, 0.7],
      [2, 'brass', [67, 71, 74], 0.9, 0.8], [2, 'timp', [43], 0.5, 0.75],
      [3, 'brass', [60, 64, 67, 72], 4, 0.85], [3, 'strings', [48, 55, 64, 72], 4.5, 0.6], [3, 'timp', [36], 1, 1], [3, 'crash', [0], 3, 0.7],
      [3, 'bell', [84], 1, 0.55], [3.5, 'bell', [88], 1, 0.5], [4, 'bell', [91], 1, 0.5], [4.5, 'bell', [96], 3, 0.5],
      [3, 'bass_sub', [36], 4, 0.8],
    ],
  },
  // Dm → B♭ → A: a phrygian half cadence that never resolves, choir and a lone bell.
  defeat: {
    bpm: 64, reverb: 0.7,
    notes: [
      [0, 'timp', [38], 1, 0.8], [0, 'boom', [0], 2, 0.6],
      [0, 'choir', [50, 62, 65, 69], 2.6, 0.6], [0, 'bass_sub', [38], 2.6, 0.7],
      [2.5, 'choir', [46, 62, 65, 70], 2.6, 0.55], [2.5, 'bass_sub', [34], 2.6, 0.65],
      [5, 'choir', [45, 61, 64, 69], 4, 0.55], [5, 'bass_sub', [33], 4, 0.65],
      [0.5, 'bell', [74], 2, 0.4], [2, 'bell', [72], 1, 0.35], [3, 'bell', [70], 2, 0.35], [5.5, 'bell', [69], 4, 0.35],
    ],
  },
  floorComplete: {
    bpm: 120, reverb: 0.45,
    notes: [
      [0, 'pluck', [60], 0.5, 0.6], [0.25, 'pluck', [64], 0.5, 0.6], [0.5, 'pluck', [67], 0.5, 0.6], [0.75, 'pluck', [72], 1, 0.65],
      [1, 'bell', [76, 79, 84], 2.5, 0.45], [1, 'strings', [48, 60, 64, 67], 2.5, 0.45], [1, 'bass_sub', [36], 2, 0.6],
    ],
  },
  roomCleared: {
    bpm: 132, reverb: 0.4,
    notes: [
      [0, 'marimba', [67], 0.5, 0.6], [0.25, 'marimba', [72], 0.5, 0.65], [0.5, 'bell', [76, 79], 1.6, 0.4],
    ],
  },
  bossDown: {
    bpm: 96, reverb: 0.55,
    notes: [
      [0, 'boom', [0], 2, 0.8], [0, 'crash', [0], 3, 0.7], [0, 'timp', [36], 1, 1],
      [0.5, 'brass', [55, 60, 64], 1, 0.6], [1.5, 'brass', [57, 62, 65], 1, 0.6], [2.5, 'brass', [60, 64, 67, 72], 3, 0.75],
      [2.5, 'choir', [48, 60, 67, 76], 3.5, 0.5],
    ],
  },
};
