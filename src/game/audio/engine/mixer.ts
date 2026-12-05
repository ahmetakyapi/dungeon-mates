/**
 * The master bus. Built once per context and shared by music, SFX and ambience.
 *
 *   music decks ─→ musicIn(vol) ─→ musicDuck ─┐
 *   sfx voices ──→ sfxIn(vol) ────────────────┤
 *   ambience ────→ ambIn(vol·sfx) ────────────┼─→ glue comp ─→ shelf ─→ limiter ─→ master(vol) ─→ out
 *   sends ───────→ reverbIn (music sends via musicVerbIn, scaled with the music volume)
 *                  reverbIn ─→ convolver ─→ reverbReturn ┘
 *
 * The glue compressor gently holds the sum together; the limiter after it is a
 * brick wall so overlapping hits never clip. The reverb is a convolver fed an
 * impulse generated at start-up (filtered, decaying stereo noise with a few
 * early reflections) — a room, not a sample.
 */
export class Mixer {
  readonly ctx: BaseAudioContext;
  readonly master: GainNode;
  readonly limiter: DynamicsCompressorNode;
  readonly shelf: BiquadFilterNode;
  readonly glue: DynamicsCompressorNode;
  readonly bus: GainNode;
  readonly musicIn: GainNode;
  readonly musicDuck: GainNode;
  readonly sfxIn: GainNode;
  readonly ambIn: GainNode;
  readonly reverbIn: GainNode;
  readonly reverb: ConvolverNode;
  readonly reverbReturn: GainNode;
  /** SFX → reverb send (post SFX volume). */
  readonly sfxSend: GainNode;
  /** Music → reverb send input; its gain tracks the music volume. */
  readonly musicVerbIn: GainNode;

  /** `impulseSeconds`: reverb tail length; convolution cost on the audio thread grows with it. */
  constructor(ctx: BaseAudioContext, out: AudioNode = ctx.destination, impulseSeconds = 2.6) {
    this.ctx = ctx;
    // Limiter first: the test reads the first compressor created as the safety stage.
    this.limiter = ctx.createDynamicsCompressor();
    this.limiter.threshold.value = -2.5;
    this.limiter.knee.value = 0;
    this.limiter.ratio.value = 20;
    this.limiter.attack.value = 0.001;
    this.limiter.release.value = 0.12;

    this.master = ctx.createGain();
    this.limiter.connect(this.master);
    this.master.connect(out);

    // Square and saw energy above ~6 kHz is the "ice pick" of cheap chiptune.
    this.shelf = ctx.createBiquadFilter();
    this.shelf.type = 'highshelf';
    this.shelf.frequency.value = 6200;
    this.shelf.gain.value = -4.5;
    this.shelf.connect(this.limiter);

    this.glue = ctx.createDynamicsCompressor();
    this.glue.threshold.value = -18;
    this.glue.knee.value = 10;
    this.glue.ratio.value = 2.5;
    this.glue.attack.value = 0.012;
    this.glue.release.value = 0.25;
    this.glue.connect(this.shelf);

    this.bus = ctx.createGain();
    this.bus.connect(this.glue);

    this.musicDuck = ctx.createGain();
    this.musicDuck.connect(this.bus);
    this.musicIn = ctx.createGain();
    this.musicIn.connect(this.musicDuck);

    this.sfxIn = ctx.createGain();
    this.sfxIn.connect(this.bus);
    this.ambIn = ctx.createGain();
    this.ambIn.connect(this.bus);

    this.reverb = ctx.createConvolver();
    this.reverb.buffer = makeImpulse(ctx, impulseSeconds, 0.55, 7);
    this.reverbIn = ctx.createGain();
    this.reverbIn.connect(this.reverb);
    this.reverbReturn = ctx.createGain();
    this.reverbReturn.gain.value = 0.9;
    this.reverb.connect(this.reverbReturn);
    // The reverb return ducks with the music; SFX tails are short anyway.
    this.reverbReturn.connect(this.musicDuck);

    this.sfxSend = ctx.createGain();
    this.sfxSend.gain.value = 0.16;
    this.sfxIn.connect(this.sfxSend);
    this.sfxSend.connect(this.reverbIn);

    this.musicVerbIn = ctx.createGain();
    this.musicVerbIn.connect(this.reverbIn);

    // Ambience sits in the room too.
    const ambSend = ctx.createGain();
    ambSend.gain.value = 0.35;
    this.ambIn.connect(ambSend);
    ambSend.connect(this.reverbIn);
  }
}

/**
 * A stereo room impulse. Decorrelated noise per channel with an exponential
 * decay, darkened over time by a one-pole low-pass (high frequencies die
 * first, as in a stone room), and a few discrete early reflections.
 */
export function makeImpulse(ctx: BaseAudioContext, seconds: number, decay: number, seed: number): AudioBuffer {
  const sr = ctx.sampleRate;
  const len = Math.floor(sr * seconds);
  const buf = ctx.createBuffer(2, len, sr);
  let s = seed >>> 0;
  const rand = (): number => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (((t ^ (t >>> 14)) >>> 0) / 4294967296) * 2 - 1;
  };
  const preDelay = Math.floor(sr * 0.012);
  const early = [0.017, 0.023, 0.031, 0.042, 0.057, 0.071];
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let lp = 0;
    for (let i = preDelay; i < len; i++) {
      const tt = (i - preDelay) / sr;
      const env = Math.exp(-tt / decay);
      // Low-pass coefficient falls with time: bright at first, dark tail.
      const k = 0.62 * Math.exp(-tt * 1.6) + 0.08;
      lp += k * (rand() - lp);
      d[i] = lp * env * 0.9;
    }
    for (let e = 0; e < early.length; e++) {
      const idx = Math.floor((early[e] + (ch ? 0.0031 : 0)) * sr);
      if (idx < len) d[idx] += (e % 2 ? -1 : 1) * 0.5 * Math.exp(-early[e] * 9);
    }
    // Fade the very end so the tail never truncates.
    const fade = Math.floor(sr * 0.05);
    for (let i = 0; i < fade; i++) d[len - 1 - i] *= i / fade;
  }
  return buf;
}
