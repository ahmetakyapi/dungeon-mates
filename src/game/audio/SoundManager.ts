/**
 * SoundManager - Web Audio API based retro/8-bit sound synthesizer
 * Singleton pattern, lazy AudioContext initialization (requires user gesture)
 */

type NoteFrequency = number;

const NOTES: Record<string, NoteFrequency> = {
  C3: 130.81, D3: 146.83, E3: 164.81, F3: 174.61, G3: 196.00, A3: 220.00, B3: 246.94,
  C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.00, A4: 440.00, B4: 493.88,
  C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, A5: 880.00, B5: 987.77,
  C6: 1046.50,
  // Minor notes
  Eb3: 155.56, Ab3: 207.65, Bb3: 233.08,
  Eb4: 311.13, Ab4: 415.30, Bb4: 466.16,
  Eb5: 622.25,
} as const;

/**
 * How far each sound pushes the music down, 0..1.
 *
 * Anything not listed gets the default. Ambient and footsteps are deliberately
 * absent — a score that flinches every time you take a step is worse than no
 * ducking at all.
 */
const DUCK_DEPTH: Record<string, number> = {
  footstep: 0,
  buttonClick: 0,
  menuOpen: 0.1,
  menuClose: 0.1,
  hit: 0.18,
  monsterHurt: 0.18,
  playerHurt: 0.3,
  criticalHit: 0.28,
  levelUp: 0.4,
  bossAppear: 0.55,
  victory: 0.5,
  defeat: 0.5,
  roomCleared: 0.3,
};
const DUCK_DEPTH_DEFAULT = 0.14;
/** Seconds for the score to come back up. */
const DUCK_RELEASE_S = 0.45;

export class SoundManager {
  private static instance: SoundManager;
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private toneShelf: BiquadFilterNode | null = null;
  /** Sits between the music gain and the bus so SFX can dip the score. */
  private musicDuck: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private masterVolume = 0.5;
  private sfxVolume = 0.7;
  private musicVolume = 0.3;
  private muted = false;
  private musicIntervals: ReturnType<typeof setInterval>[] = [];
  private ambientIntervals: ReturnType<typeof setInterval>[] = [];
  private noiseBuffer: AudioBuffer | null = null;
  private lastPlayTime: Map<string, number> = new Map();

  private canPlay(id: string, cooldownMs: number): boolean {
    const now = performance.now();
    // Default must be -Infinity, not 0. performance.now() is milliseconds since
    // navigation start, so with a 0 default the very first play of every
    // throttled sound was suppressed for as long as its cooldown — a boss
    // appearing in the first second of a page made no sound at all.
    const last = this.lastPlayTime.get(id) ?? -Infinity;
    if (now - last < cooldownMs) return false;
    this.lastPlayTime.set(id, now);
    // Every SFX passes through here, so ducking hangs off it and no individual
    // sound has to remember to ask for it.
    this.duckForSfx(id);
    return true;
  }

  /**
   * Dip the music under a sound effect, then let it back up.
   *
   * Depth is per-sound: a footstep should not move the score at all, a boss
   * appearing should push it well down. The release is slow enough that a
   * flurry of hits reads as one sustained dip rather than a stutter.
   */
  private duckForSfx(id: string): void {
    const depth = DUCK_DEPTH[id] ?? DUCK_DEPTH_DEFAULT;
    if (depth <= 0 || !this.musicDuck) return;
    const ctx = this.ctx;
    if (!ctx) return;

    const now = ctx.currentTime;
    const target = 1 - depth;
    const g = this.musicDuck.gain;
    // Only deepen an existing duck; never cut one short.
    if (g.value <= target) return;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.linearRampToValueAtTime(target, now + 0.02);
    g.linearRampToValueAtTime(1, now + 0.02 + DUCK_RELEASE_S);
  }

  static getInstance(): SoundManager {
    if (!SoundManager.instance) {
      SoundManager.instance = new SoundManager();
    }
    return SoundManager.instance;
  }

  private constructor() {}

  private getContext(): AudioContext | null {
    if (!this.ctx) {
      try {
        this.ctx = new AudioContext();
      } catch {
        return null;
      }

      // --- Master bus ---
      //
      // Everything used to run straight into the destination with no limiter.
      // In a synth game that means overlapping sounds sum past full scale and
      // clip, and digital clipping is the harsh, gritty edge that makes a
      // soundtrack tiring within a few minutes. Signal path is now:
      //
      //   sources → sfx/music gain → shelf → limiter → master → out

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.masterVolume;
      this.masterGain.connect(this.ctx.destination);

      // Brick-wall-ish limiter. A high ratio with a low knee and a fast attack
      // catches transients (hits, crits) before they clip, without audibly
      // pumping the way a slow compressor would.
      this.limiter = this.ctx.createDynamicsCompressor();
      this.limiter.threshold.value = -8;
      this.limiter.knee.value = 4;
      this.limiter.ratio.value = 12;
      this.limiter.attack.value = 0.002;
      this.limiter.release.value = 0.14;
      this.limiter.connect(this.masterGain);

      // Square and sawtooth waves carry a lot of energy above 5kHz. Left alone
      // that is the "ice pick" quality of cheap chiptune; shelving it down
      // keeps the sounds bright without them being sharp.
      this.toneShelf = this.ctx.createBiquadFilter();
      this.toneShelf.type = 'highshelf';
      this.toneShelf.frequency.value = 5200;
      this.toneShelf.gain.value = -7;
      this.toneShelf.connect(this.limiter);

      // SFX gain
      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.sfxVolume;
      this.sfxGain.connect(this.toneShelf);

      // Music gain, via a duck stage so the score can step aside for combat
      // instead of competing with it. Raising SFX volume to be heard over the
      // music is what makes a mix loud and tiring; ducking makes it clear.
      this.musicDuck = this.ctx.createGain();
      this.musicDuck.gain.value = 1;
      this.musicDuck.connect(this.toneShelf);

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = this.musicVolume;
      this.musicGain.connect(this.musicDuck);

      // Pre-generate noise buffer
      this.noiseBuffer = this.createNoiseBuffer();
    }

    // Resume if suspended (browser autoplay policy)
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }

    return this.ctx;
  }

  private createNoiseBuffer(): AudioBuffer {
    const ctx = this.ctx!;
    const bufferSize = ctx.sampleRate * 0.5; // 500ms of noise
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private playNoise(duration: number, volume: number, filterFreq?: number, filterType?: BiquadFilterType, startTime?: number): void {
    const ctx = this.getContext();
    if (!ctx || !this.noiseBuffer || !this.sfxGain) return;

    const t0 = startTime ?? ctx.currentTime;
    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + duration);

    if (filterFreq !== undefined) {
      const filter = ctx.createBiquadFilter();
      filter.type = filterType ?? 'lowpass';
      filter.frequency.value = filterFreq;
      source.connect(filter);
      filter.connect(gain);
    } else {
      source.connect(gain);
    }

    gain.connect(this.sfxGain);
    source.start(t0);
    source.stop(t0 + duration);
  }

  private playTone(
    freq: number,
    duration: number,
    waveform: OscillatorType = 'square',
    volume: number = 0.3,
    freqEnd?: number,
    startTime?: number,
    destination?: AudioNode,
  ): OscillatorNode | null {
    const ctx = this.getContext();
    if (!ctx) return null;
    const dest = destination ?? this.sfxGain!;
    const start = startTime ?? ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = waveform;
    osc.frequency.setValueAtTime(freq, start);
    if (freqEnd !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(freqEnd, 20), start + duration);
    }

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + duration);

    osc.connect(gain);
    gain.connect(dest);
    osc.start(start);
    osc.stop(start + duration);

    return osc;
  }

  private playNotes(
    notes: NoteFrequency[],
    noteDuration: number,
    gap: number,
    waveform: OscillatorType = 'square',
    volume: number = 0.25,
  ): void {
    const ctx = this.getContext();
    if (!ctx) return;
    notes.forEach((freq, i) => {
      const startTime = ctx.currentTime + i * gap;
      this.playTone(freq, noteDuration, waveform, volume, undefined, startTime);
    });
  }

  // =====================
  // SFX - Attack Sounds
  // =====================

  playSwordSlash(): void {
    if (!this.canPlay('swordSlash', 150)) return;
    const variation = 0.9 + Math.random() * 0.2;
    const ctx = this.getContext();
    if (!ctx) return;
    // Warrior sword: low bass body + metal clank + air whoosh
    // Bass thump body
    this.playTone(140 * variation, 0.07, 'sine', 0.22, 70 * variation);
    // High metal clank (brown noise through highpass)
    this.playNoise(0.18, 0.15, 3500 * variation, 'highpass');
    // Swoosh — descending sweep
    this.playTone(900 * variation, 0.18, 'sawtooth', 0.14, 180 * variation);
    // Crisp metal click
    this.playTone(1500 * variation, 0.02, 'square', 0.1);
  }

  playArrowShoot(): void {
    if (!this.canPlay('arrowShoot', 100)) return;
    const variation = 0.9 + Math.random() * 0.2;
    const ctx = this.getContext();
    if (!ctx) return;
    // Archer bow: wood flex + ascending twang + whistle
    // Wood flex (short low triangle)
    this.playTone(220 * variation, 0.04, 'triangle', 0.18);
    // String release ascending
    this.playTone(420 * variation, 0.08, 'sine', 0.22, 1200 * variation);
    // Arrow whistle (high sine) — slight delay
    this.playTone(1800 * variation, 0.12, 'sine', 0.12, 2600 * variation, ctx.currentTime + 0.05);
    // Feather brush
    this.playNoise(0.06, 0.08, 5000 * variation, 'highpass', ctx.currentTime + 0.04);
  }

  playFireball(): void {
    if (!this.canPlay('fireball', 200)) return;
    const variation = 0.9 + Math.random() * 0.2;
    const ctx = this.getContext();
    if (!ctx) return;
    // Mage fireball: sawtooth drone + crackle + rising whine
    // Low rumble with sawtooth (grittier than sine)
    this.playTone(85 * variation, 0.3, 'sawtooth', 0.22, 420 * variation);
    // Crackle noise
    this.playNoise(0.16, 0.18, 900 * variation, 'lowpass', ctx.currentTime + 0.1);
    // Rising magical whine
    this.playTone(220 * variation, 0.35, 'sawtooth', 0.12, 680 * variation, ctx.currentTime + 0.05);
    // Ember sparks
    this.playNoise(0.05, 0.1, 6000 * variation, 'highpass', ctx.currentTime + 0.15);
  }

  /** Healer holy bolt — sine choir pad (C-E-G major triad) */
  playHolyBolt(): void {
    if (!this.canPlay('holyBolt', 150)) return;
    const variation = 0.95 + Math.random() * 0.1;
    const ctx = this.getContext();
    if (!ctx) return;
    const base = 440 * variation;
    // Major triad sine stack with slight detune for chorus effect
    this.playTone(base, 0.25, 'sine', 0.16);
    this.playTone(base * 1.26, 0.25, 'sine', 0.14, undefined, ctx.currentTime + 0.005);
    this.playTone(base * 1.5, 0.28, 'sine', 0.12, undefined, ctx.currentTime + 0.01);
    // Ascending shimmer
    this.playTone(base * 3, 0.15, 'sine', 0.1, base * 4, ctx.currentTime + 0.08);
  }

  // ----- Haydut -----

  /** Twin daggers — two thin, bright cuts a few milliseconds apart. No bass: the rogue's hits are quick, not heavy. */
  playDaggerSlash(): void {
    if (!this.canPlay('daggerSlash', 90)) return;
    const ctx = this.getContext();
    if (!ctx) return;
    const v = 0.9 + Math.random() * 0.25;
    this.playNoise(0.05, 0.12, 5200 * v, 'highpass');
    this.playTone(2100 * v, 0.05, 'triangle', 0.1, 900 * v);
    this.playNoise(0.05, 0.1, 6200 * v, 'highpass', ctx.currentTime + 0.045);
    this.playTone(2600 * v, 0.045, 'triangle', 0.08, 1100 * v, ctx.currentTime + 0.045);
  }

  /** Gölge Adımı — a breath of air sucked in, then a low reversed thump on arrival. */
  playShadowStep(): void {
    if (!this.canPlay('shadowStep', 200)) return;
    const ctx = this.getContext();
    if (!ctx) return;
    this.playNoise(0.16, 0.2, 1400, 'bandpass');
    this.playTone(520, 0.16, 'sine', 0.14, 90);
    this.playTone(70, 0.14, 'sine', 0.24, 45, ctx.currentTime + 0.1);
    this.playNoise(0.07, 0.14, 4800, 'highpass', ctx.currentTime + 0.12);
  }

  /** Bıçak Fırtınası — a rising whirl with a rattle of steel on top. */
  playBladeStorm(): void {
    if (!this.canPlay('bladeStorm', 400)) return;
    const ctx = this.getContext();
    if (!ctx) return;
    this.playTone(260, 0.4, 'sawtooth', 0.12, 1300);
    this.playNoise(0.4, 0.16, 3000, 'bandpass');
    for (let i = 0; i < 6; i++) {
      const t = ctx.currentTime + 0.03 + i * 0.045;
      this.playTone(1900 + i * 180, 0.04, 'triangle', 0.09, 1000, t);
      this.playNoise(0.03, 0.07, 6500, 'highpass', t);
    }
  }

  // ----- Simyacı -----

  /** Flask leaving the hand — a soft whoop and a slosh. */
  playFlaskThrow(): void {
    if (!this.canPlay('flaskThrow', 150)) return;
    const ctx = this.getContext();
    if (!ctx) return;
    const v = 0.92 + Math.random() * 0.16;
    this.playTone(300 * v, 0.14, 'sine', 0.16, 640 * v);
    this.playNoise(0.08, 0.07, 1800, 'bandpass', ctx.currentTime + 0.02);
    this.playTone(900 * v, 0.03, 'sine', 0.06, 1300 * v, ctx.currentTime + 0.07);
  }

  /** Glass breaking and the contents hissing out. */
  playFlaskBurst(): void {
    if (!this.canPlay('flaskBurst', 90)) return;
    const ctx = this.getContext();
    if (!ctx) return;
    const v = 0.9 + Math.random() * 0.2;
    this.playNoise(0.06, 0.22, 5500 * v, 'highpass');
    this.playTone(2400 * v, 0.04, 'square', 0.07, 1500 * v);
    this.playTone(3300 * v, 0.03, 'square', 0.05, 2100 * v, ctx.currentTime + 0.02);
    this.playNoise(0.22, 0.12, 2600, 'bandpass', ctx.currentTime + 0.03);
    this.playTone(160 * v, 0.1, 'triangle', 0.12, 70 * v);
  }

  /** Asit Havuzu spreading — a long sizzle with bubbles popping through it. */
  playAcidPool(): void {
    if (!this.canPlay('acidPool', 300)) return;
    const ctx = this.getContext();
    if (!ctx) return;
    this.playNoise(0.45, 0.16, 3200, 'bandpass');
    this.playTone(110, 0.3, 'triangle', 0.16, 60);
    for (let i = 0; i < 5; i++) {
      const t = ctx.currentTime + 0.06 + i * 0.07 + Math.random() * 0.03;
      const f = 380 + Math.random() * 420;
      this.playTone(f, 0.05, 'sine', 0.09, f * 1.9, t);
    }
  }

  /** Büyük Karışım going off — sub thump, glass, and a rising major shimmer for the heal. */
  playBrewBlast(): void {
    if (!this.canPlay('brewBlast', 400)) return;
    const ctx = this.getContext();
    if (!ctx) return;
    this.playTone(95, 0.4, 'sine', 0.34, 34);
    this.playNoise(0.35, 0.34, 1100, 'lowpass');
    this.playNoise(0.1, 0.2, 5000, 'highpass');
    this.playTone(240, 0.22, 'sawtooth', 0.14, 70);
    const base = 523;
    this.playTone(base, 0.3, 'sine', 0.1, undefined, ctx.currentTime + 0.12);
    this.playTone(base * 1.26, 0.3, 'sine', 0.09, undefined, ctx.currentTime + 0.18);
    this.playTone(base * 1.5, 0.36, 'sine', 0.09, undefined, ctx.currentTime + 0.24);
  }

  // ----- İkinci yetenekler (sağ tık / C) -----

  /** Yer Sarsıntısı — a body landing: sub thump, cracking stone, falling grit. */
  playGroundSlam(): void {
    if (!this.canPlay('groundSlam', 250)) return;
    const ctx = this.getContext();
    if (!ctx) return;
    this.playTone(120, 0.32, 'sine', 0.36, 30);
    this.playTone(70, 0.22, 'triangle', 0.22, 38);
    this.playNoise(0.2, 0.3, 700, 'lowpass');
    this.playNoise(0.07, 0.16, 3200, 'bandpass', ctx.currentTime + 0.03);
    for (let i = 0; i < 4; i++) {
      const t = ctx.currentTime + 0.1 + i * 0.05 + Math.random() * 0.02;
      this.playNoise(0.04, 0.07, 1800 + Math.random() * 1400, 'bandpass', t);
    }
  }

  /** Işınlanma — air folding shut, then a bright arrival two octaves up. */
  playBlink(): void {
    if (!this.canPlay('blink', 200)) return;
    const ctx = this.getContext();
    if (!ctx) return;
    this.playTone(880, 0.12, 'sine', 0.14, 180);
    this.playNoise(0.1, 0.1, 2600, 'bandpass');
    this.playTone(330, 0.14, 'triangle', 0.12, 1320, ctx.currentTime + 0.09);
    this.playTone(1760, 0.1, 'sine', 0.07, 2640, ctx.currentTime + 0.15);
    this.playNoise(0.2, 0.08, 900, 'lowpass', ctx.currentTime + 0.1);
  }

  /** Tuzak kuruluyor — a spring pulled back and a latch catching. */
  playTrapSet(): void {
    if (!this.canPlay('trapSet', 200)) return;
    const ctx = this.getContext();
    if (!ctx) return;
    this.playTone(240, 0.12, 'sawtooth', 0.07, 520);
    this.playTone(1500, 0.025, 'square', 0.09, 900, ctx.currentTime + 0.13);
    this.playNoise(0.03, 0.1, 5200, 'highpass', ctx.currentTime + 0.13);
    this.playTone(900, 0.02, 'square', 0.06, 700, ctx.currentTime + 0.19);
  }

  /** Tuzak kapanıyor — steel jaws, then the hiss of the poison. */
  playTrapSnap(): void {
    if (!this.canPlay('trapSnap', 150)) return;
    const ctx = this.getContext();
    if (!ctx) return;
    const v = 0.94 + Math.random() * 0.12;
    this.playTone(2100 * v, 0.05, 'square', 0.16, 700 * v);
    this.playNoise(0.05, 0.26, 4800, 'highpass');
    this.playTone(150, 0.12, 'triangle', 0.2, 60);
    this.playTone(3100 * v, 0.18, 'sine', 0.05, 2500 * v, ctx.currentTime + 0.03);
    this.playNoise(0.3, 0.09, 2800, 'bandpass', ctx.currentTime + 0.06);
  }

  /** Kutsal Kalkan — a bell-like fifth settling over a soft shimmer. */
  playHolyWard(): void {
    if (!this.canPlay('holyWard', 250)) return;
    const ctx = this.getContext();
    if (!ctx) return;
    const base = 587;
    this.playTone(base, 0.5, 'sine', 0.13);
    this.playTone(base * 1.5, 0.5, 'sine', 0.1, undefined, ctx.currentTime + 0.05);
    this.playTone(base * 2, 0.4, 'triangle', 0.06, undefined, ctx.currentTime + 0.1);
    this.playNoise(0.3, 0.05, 6000, 'highpass', ctx.currentTime + 0.02);
  }

  /** Kalkan kırıldı — the same bell, cracked and falling. */
  playWardBreak(): void {
    if (!this.canPlay('wardBreak', 200)) return;
    this.playTone(1174, 0.16, 'triangle', 0.1, 420);
    this.playNoise(0.08, 0.12, 5200, 'highpass');
  }

  /** Sis Bombası — a dull pop and a long exhale of smoke. */
  playSmokeBomb(): void {
    if (!this.canPlay('smokeBomb', 300)) return;
    const ctx = this.getContext();
    if (!ctx) return;
    this.playTone(180, 0.1, 'sine', 0.24, 55);
    this.playNoise(0.05, 0.2, 1200, 'lowpass');
    this.playNoise(0.7, 0.14, 1500, 'bandpass', ctx.currentTime + 0.04);
    this.playNoise(0.5, 0.06, 500, 'lowpass', ctx.currentTime + 0.1);
  }

  /** Buz Şişesi — glass, then the creak of a floor freezing over. */
  playFrostFlask(): void {
    if (!this.canPlay('frostFlask', 250)) return;
    const ctx = this.getContext();
    if (!ctx) return;
    const v = 0.92 + Math.random() * 0.16;
    this.playNoise(0.06, 0.2, 5800 * v, 'highpass');
    this.playTone(2600 * v, 0.04, 'square', 0.06, 1700 * v);
    for (let i = 0; i < 5; i++) {
      const t = ctx.currentTime + 0.04 + i * 0.05;
      this.playTone(1900 + i * 260, 0.07, 'sine', 0.07, 2600 + i * 300, t);
    }
    this.playNoise(0.35, 0.07, 4200, 'bandpass', ctx.currentTime + 0.05);
    this.playTone(140, 0.2, 'triangle', 0.1, 90, ctx.currentTime + 0.02);
  }

  /** Damıtma Artığı — a cork and a small rising major third. */
  playPotionPuff(): void {
    if (!this.canPlay('potionPuff', 250)) return;
    const ctx = this.getContext();
    if (!ctx) return;
    this.playTone(420, 0.05, 'sine', 0.12, 900);
    this.playNoise(0.2, 0.07, 2200, 'bandpass', ctx.currentTime + 0.03);
    this.playTone(660, 0.18, 'sine', 0.08, undefined, ctx.currentTime + 0.06);
    this.playTone(830, 0.22, 'sine', 0.07, undefined, ctx.currentTime + 0.13);
  }

  // =====================
  // SFX - Hit/Damage
  // =====================

  playHit(): void {
    if (!this.canPlay('hit', 80)) return;
    // Pitch + filter variation for organic per-hit feel
    const pitch = 0.8 + Math.random() * 0.35; // 80-115%
    const filterCut = 1600 + Math.random() * 900;
    // Short noise burst + square wave
    this.playNoise(0.08, 0.3, filterCut, 'lowpass');
    this.playTone(300 * pitch, 0.08, 'square', 0.2, 100 * pitch);
    // Low thump body
    this.playTone(90 * pitch, 0.05, 'sine', 0.15);
  }

  playCriticalHit(): void {
    if (!this.canPlay('criticalHit', 150)) return;
    const ctx = this.getContext();
    if (!ctx) return;
    const pitch = 0.95 + Math.random() * 0.1;
    // Louder hit + sub-bass thump for crit weight
    this.playNoise(0.12, 0.5, 2500, 'lowpass');
    this.playTone(400 * pitch, 0.1, 'square', 0.3, 150 * pitch);
    this.playTone(60, 0.12, 'sine', 0.28); // sub-bass
    // Shimmer arpeggio (C-E-G ascending)
    const base = 880 * pitch;
    this.playTone(base, 0.1, 'sine', 0.2, 1800, ctx.currentTime + 0.04);
    this.playTone(base * 1.26, 0.1, 'sine', 0.2, 2200, ctx.currentTime + 0.08);
    this.playTone(base * 1.5, 0.14, 'sine', 0.22, 2600, ctx.currentTime + 0.12);
  }

  // ===== Elemental hit SFX — Faz 4 =====

  playFireHit(): void {
    if (!this.canPlay('fireHit', 100)) return;
    const ctx = this.getContext();
    if (!ctx) return;
    const pitch = 0.9 + Math.random() * 0.2;
    // Low crackle + descending burst
    this.playNoise(0.12, 0.35, 900, 'bandpass');
    this.playTone(180 * pitch, 0.15, 'sawtooth', 0.22, 60 * pitch);
    // Spark snap
    this.playTone(1200 * pitch, 0.04, 'square', 0.14);
  }

  playIceHit(): void {
    if (!this.canPlay('iceHit', 100)) return;
    const ctx = this.getContext();
    if (!ctx) return;
    const pitch = 0.92 + Math.random() * 0.18;
    // High crystalline ping + shimmer
    this.playTone(1800 * pitch, 0.12, 'sine', 0.2, 2400 * pitch);
    this.playTone(2600 * pitch, 0.1, 'sine', 0.14, 3200 * pitch, ctx.currentTime + 0.02);
    this.playNoise(0.08, 0.2, 4500, 'highpass');
  }

  playPoisonHit(): void {
    if (!this.canPlay('poisonHit', 100)) return;
    const pitch = 0.85 + Math.random() * 0.2;
    // Low throb + bubbling noise
    this.playTone(140 * pitch, 0.22, 'triangle', 0.2, 80 * pitch);
    this.playNoise(0.1, 0.25, 700, 'lowpass');
  }

  playHolyHit(): void {
    if (!this.canPlay('holyHit', 100)) return;
    const ctx = this.getContext();
    if (!ctx) return;
    const pitch = 0.95 + Math.random() * 0.1;
    // Detuned sine stack — major triad C-E-G for choir feel
    const base = 520 * pitch;
    this.playTone(base, 0.3, 'sine', 0.15);
    this.playTone(base * 1.25, 0.3, 'sine', 0.12, undefined, ctx.currentTime + 0.01);
    this.playTone(base * 1.5, 0.3, 'sine', 0.1, undefined, ctx.currentTime + 0.02);
    // Sparkle
    this.playTone(base * 3, 0.1, 'sine', 0.08, base * 4, ctx.currentTime + 0.05);
  }

  playComboTier(tier: number): void {
    if (!this.canPlay(`combo_${tier}`, 200)) return;
    const ctx = this.getContext();
    if (!ctx) return;
    // Ascending notes per tier for escalating satisfaction
    const baseFreq = 440 * (1 + tier * 0.25);
    this.playTone(baseFreq, 0.08, 'sine', 0.18);
    this.playTone(baseFreq * 1.5, 0.08, 'sine', 0.15, undefined, ctx.currentTime + 0.05);
    if (tier >= 2) {
      this.playTone(baseFreq * 2, 0.12, 'sine', 0.13, undefined, ctx.currentTime + 0.1);
    }
  }

  playPlayerHurt(): void {
    if (!this.canPlay('playerHurt', 300)) return;
    // Descending square wave
    this.playTone(600, 0.25, 'square', 0.2, 150);
    this.playNoise(0.08, 0.15, 1000, 'lowpass');
  }

  playMonsterHurt(): void {
    if (!this.canPlay('monsterHurt', 100)) return;
    // Short low noise burst
    this.playNoise(0.06, 0.25, 600, 'lowpass');
    this.playTone(200, 0.06, 'square', 0.15, 80);
  }

  playDeath(): void {
    if (!this.canPlay('death', 1000)) return;
    const ctx = this.getContext();
    if (!ctx) return;
    // Long descending sweep
    this.playTone(800, 0.6, 'square', 0.2, 60);
    // Noise fade
    this.playNoise(0.5, 0.2, 1500, 'lowpass');
    // Secondary descending tone
    this.playTone(600, 0.8, 'sawtooth', 0.1, 30, ctx.currentTime + 0.15);
  }

  // =====================
  // SFX - Loot/Pickup
  // =====================

  playLootPickup(): void {
    if (!this.canPlay('lootPickup', 150)) return;
    // Quick ascending 3-note arpeggio (C-E-G)
    this.playNotes([NOTES.C5, NOTES.E5, NOTES.G5], 0.08, 0.065, 'square', 0.2);
  }

  playGoldPickup(): void {
    if (!this.canPlay('goldPickup', 100)) return;
    const ctx = this.getContext();
    if (!ctx) return;
    // Coin "ching" - high sine ping
    this.playTone(1400, 0.08, 'sine', 0.2);
    this.playTone(2100, 0.1, 'sine', 0.15, undefined, ctx.currentTime + 0.04);
  }

  playHealthPotion(): void {
    if (!this.canPlay('healthPotion', 300)) return;
    // Gentle ascending sweep
    this.playTone(300, 0.25, 'sine', 0.15, 800);
    const ctx = this.getContext();
    if (!ctx) return;
    this.playTone(500, 0.2, 'triangle', 0.1, 1000, ctx.currentTime + 0.1);
  }

  // =====================
  // SFX - UI
  // =====================

  playButtonClick(): void {
    if (!this.canPlay('buttonClick', 100)) return;
    this.playTone(800, 0.03, 'square', 0.15);
  }

  playMenuOpen(): void {
    if (!this.canPlay('menuOpen', 300)) return;
    this.playTone(400, 0.1, 'square', 0.12, 800);
  }

  playMenuClose(): void {
    if (!this.canPlay('menuClose', 300)) return;
    this.playTone(800, 0.1, 'square', 0.12, 400);
  }

  // =====================
  // SFX - Game Events
  // =====================

  playRoomCleared(): void {
    if (!this.canPlay('roomCleared', 1000)) return;
    // Victory fanfare: C-E-G-C(high)
    this.playNotes([NOTES.C4, NOTES.E4, NOTES.G4, NOTES.C5], 0.12, 0.12, 'square', 0.2);
  }

  playLevelUp(): void {
    if (!this.canPlay('levelUp', 1000)) return;
    const ctx = this.getContext();
    if (!ctx) return;
    // Ascending arpeggio with shimmer
    const notes = [NOTES.C4, NOTES.E4, NOTES.G4, NOTES.C5, NOTES.E5];
    notes.forEach((freq, i) => {
      const t = ctx.currentTime + i * 0.1;
      this.playTone(freq, 0.2, 'square', 0.18, undefined, t);
      // Shimmer overtone
      this.playTone(freq * 2, 0.15, 'sine', 0.06, undefined, t);
    });
  }

  playBossAppear(): void {
    if (!this.canPlay('bossAppear', 1000)) return;
    const ctx = this.getContext();
    if (!ctx) return;
    // Deep rumble
    this.playTone(50, 0.8, 'sawtooth', 0.25, 30);
    // Dramatic low note
    this.playTone(80, 0.6, 'square', 0.15, 40, ctx.currentTime + 0.3);
    // Noise rumble
    this.playNoise(0.8, 0.15, 200, 'lowpass');
    // Ominous high note
    this.playTone(NOTES.Eb4, 0.4, 'sawtooth', 0.08, undefined, ctx.currentTime + 0.6);
  }

  playFloorComplete(): void {
    if (!this.canPlay('floorComplete', 2000)) return;
    // Full ascending scale: C-D-E-F-G-A-B-C
    const notes = [NOTES.C4, NOTES.D4, NOTES.E4, NOTES.F4, NOTES.G4, NOTES.A4, NOTES.B4, NOTES.C5];
    this.playNotes(notes, 0.1, 0.09, 'square', 0.18);
  }

  playVictory(): void {
    if (!this.canPlay('victory', 2000)) return;
    const ctx = this.getContext();
    if (!ctx) return;
    // First arpeggio: C-E-G
    const arp1 = [NOTES.C4, NOTES.E4, NOTES.G4];
    arp1.forEach((freq, i) => {
      this.playTone(freq, 0.2, 'square', 0.2, undefined, ctx.currentTime + i * 0.12);
    });
    // Second arpeggio higher: C-E-G-C
    const arp2 = [NOTES.C5, NOTES.E5, NOTES.G5, NOTES.C6];
    arp2.forEach((freq, i) => {
      const t = ctx.currentTime + 0.5 + i * 0.12;
      this.playTone(freq, 0.25, 'square', 0.18, undefined, t);
      this.playTone(freq * 0.5, 0.2, 'triangle', 0.06, undefined, t);
    });
    // Final sustain chord
    const chordTime = ctx.currentTime + 1.1;
    [NOTES.C5, NOTES.E5, NOTES.G5].forEach((freq) => {
      this.playTone(freq, 0.5, 'sine', 0.1, undefined, chordTime);
    });
  }

  playDefeat(): void {
    if (!this.canPlay('defeat', 2000)) return;
    const ctx = this.getContext();
    if (!ctx) return;
    // Sad descending minor notes
    const notes = [NOTES.Eb4, NOTES.C4, NOTES.Ab3, NOTES.Eb3];
    notes.forEach((freq, i) => {
      this.playTone(freq, 0.25, 'square', 0.18, undefined, ctx.currentTime + i * 0.2);
    });
    // Low rumble at end
    this.playTone(60, 0.6, 'sawtooth', 0.08, 30, ctx.currentTime + 0.7);
  }

  playDoorOpen(): void {
    if (!this.canPlay('doorOpen', 500)) return;
    const ctx = this.getContext();
    if (!ctx) return;
    // Creaking: noise with filter sweep
    if (!this.noiseBuffer || !this.sfxGain) return;
    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(200, ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(800, ctx.currentTime + 0.3);
    filter.Q.value = 5;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    source.start(ctx.currentTime);
    source.stop(ctx.currentTime + 0.35);
  }

  playChestOpen(): void {
    if (!this.canPlay('chestOpen', 500)) return;
    const ctx = this.getContext();
    if (!ctx) return;
    // Creak
    this.playDoorOpen();
    // Magical shimmer
    const shimmerNotes = [NOTES.E5, NOTES.G5, NOTES.B5, NOTES.E5];
    shimmerNotes.forEach((freq, i) => {
      this.playTone(freq, 0.12, 'sine', 0.1, undefined, ctx.currentTime + 0.15 + i * 0.07);
    });
    // Coin sounds
    this.playTone(2000, 0.06, 'sine', 0.12, undefined, ctx.currentTime + 0.35);
    this.playTone(2400, 0.06, 'sine', 0.1, undefined, ctx.currentTime + 0.4);
  }

  playStairsDescend(): void {
    if (!this.canPlay('stairsDescend', 1000)) return;
    const ctx = this.getContext();
    if (!ctx) return;
    // Echoing descending notes
    const notes = [NOTES.G4, NOTES.E4, NOTES.C4, NOTES.G3, NOTES.E3, NOTES.C3];
    notes.forEach((freq, i) => {
      const t = ctx.currentTime + i * 0.09;
      this.playTone(freq, 0.2, 'triangle', 0.15 - i * 0.02, undefined, t);
    });
  }

  // =====================
  // SFX - Footsteps
  // =====================

  playFootstep(floor = 1): void {
    if (!this.canPlay('footstep', 220)) return;
    const ctx = this.getContext();
    if (!ctx || !this.noiseBuffer || !this.sfxGain) return;

    // Floor-themed footstep variation
    let freq = 400 + Math.random() * 400;
    let q = 2;
    let filterType: BiquadFilterType = 'bandpass';
    let duration = 0.05;
    let volume = 0.05;
    let addSizzle = false;
    let addReverbTail = false;

    if (floor === 5) {
      // Örümcek dokuyucunun evi: yumuşak crunch — lowpass + kısa silk rustle
      freq = 700 + Math.random() * 300;
      filterType = 'lowpass';
      q = 1.5;
      volume = 0.04;
    } else if (floor === 8) {
      // Lav nehirleri: sizzle katmanı
      freq = 500 + Math.random() * 300;
      addSizzle = true;
    } else if (floor === 9 || floor === 10) {
      // Ruhlar tapınağı / throne: echo reverb feel
      addReverbTail = true;
      duration = 0.08;
    }

    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    source.start();
    source.stop(ctx.currentTime + duration + 0.02);

    // Lava sizzle overlay
    if (addSizzle) {
      this.playNoise(0.03, 0.15, 3000, 'highpass', ctx.currentTime + 0.02);
    }
    // Echo tail for temple/throne
    if (addReverbTail) {
      this.playNoise(0.02, 0.3, 600, 'lowpass', ctx.currentTime + 0.15);
    }
  }

  // =====================
  // Audio Ducking
  // =====================

  /** Duck the music/ambience briefly — used on boss dialog, phase changes, crits */
  duckMusic(durationMs = 400, depth = 0.4): void {
    const ctx = this.getContext();
    if (!ctx || !this.musicDuck) return;
    const now = ctx.currentTime;
    const g = this.musicDuck.gain;
    const target = 1 - Math.max(0, Math.min(1, depth));
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.linearRampToValueAtTime(target, now + 0.08);
    g.linearRampToValueAtTime(1, now + durationMs / 1000);
  }

  // =====================
  // Music Helpers
  // =====================

  private playMusicNote(freq: number, type: OscillatorType, duration: number, volume: number): void {
    const ctx = this.getContext();
    if (!ctx || !this.musicGain) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(volume, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration / 1000);
    osc.connect(gain);
    gain.connect(this.musicGain);
    osc.start();
    osc.stop(ctx.currentTime + duration / 1000);
  }

  private playMusicPercussion(duration: number, volume: number): void {
    const ctx = this.getContext();
    if (!ctx || !this.noiseBuffer || !this.musicGain) return;
    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 1000;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration / 1000);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicGain);
    source.start();
    source.stop(ctx.currentTime + duration / 1000);
  }

  // =====================
  // Music
  // =====================

  playFloorMusic(floor: number): void {
    this.stopMusic();
    const ctx = this.getContext();
    if (!ctx || !this.musicGain) return;

    const tempo = 60 + Math.min(floor - 1, 8) * 3; // 60-84 BPM
    const stepMs = (60000 / tempo) / 2; // 8th notes

    // Base notes (C minor pentatonic)
    const baseNotes = [130.81, 155.56, 174.61, 196.00, 233.08]; // C3, Eb3, F3, G3, Bb3
    // Melody notes (higher octave)
    const melodyNotes = [261.63, 311.13, 349.23, 392.00, 466.16]; // C4, Eb4, F4, G4, Bb4

    let step = 0;
    const interval = setInterval(() => {
      if (this.muted || !this.musicGain) return;

      // Bass layer (all floors)
      if (step % 4 === 0) {
        this.playMusicNote(
          baseNotes[step % baseNotes.length] * (floor >= 5 ? 0.5 : 1),
          'triangle',
          stepMs * 3,
          0.12,
        );
      }

      // Melody layer (floor 3+)
      if (floor >= 3 && step % 2 === 0) {
        const noteIdx = (step + floor) % melodyNotes.length;
        this.playMusicNote(melodyNotes[noteIdx], 'sine', stepMs * 1.5, 0.06);
      }

      // Dissonance layer (floor 5+)
      if (floor >= 5 && step % 3 === 0) {
        this.playMusicNote(
          melodyNotes[step % melodyNotes.length] * 1.03,
          'sawtooth',
          stepMs,
          0.03,
        );
      }

      // Percussion (floor 7+)
      if (floor >= 7 && (step % 4 === 0 || (floor >= 9 && step % 2 === 0))) {
        this.playMusicPercussion(stepMs * 0.3, 0.08);
      }

      step++;
    }, stepMs);

    this.musicIntervals.push(interval);
  }

  playBossMusic(): void {
    this.stopMusic();
    const ctx = this.getContext();
    if (!ctx || !this.musicGain) return;

    // Intense, faster pattern
    const bassPattern = [NOTES.C3, NOTES.C3, NOTES.Eb3, NOTES.C3, NOTES.G3, NOTES.C3, NOTES.Eb3, NOTES.Bb3];
    const melodyPattern = [NOTES.C4, NOTES.Eb4, NOTES.G4, NOTES.Eb4, NOTES.C4, NOTES.Bb3, NOTES.Ab3, NOTES.G3];
    let step = 0;
    const bpm = 140;
    const stepDuration = 60 / bpm;

    const interval = setInterval(() => {
      if (this.muted || !this.musicGain) return;

      const bassFreq = bassPattern[step % bassPattern.length];
      const melFreq = melodyPattern[step % melodyPattern.length];

      // Aggressive bass
      this.playTone(bassFreq, stepDuration * 0.6, 'sawtooth', 0.07, undefined, undefined, this.musicGain!);

      // Melody
      this.playTone(melFreq, stepDuration * 0.4, 'square', 0.05, undefined, undefined, this.musicGain!);

      // Kick on even beats
      if (step % 2 === 0) {
        this.playTone(60, 0.08, 'sine', 0.06, 30, undefined, this.musicGain!);
      }

      step++;
    }, stepDuration * 1000);

    this.musicIntervals.push(interval);
  }

  stopMusic(): void {
    this.musicIntervals.forEach((id) => clearInterval(id));
    this.musicIntervals = [];
    this._bossPhase = 0;
  }

  // =====================
  // Boss Phase Music Layering — Faz 4
  // Phase 1 (100-66% HP): base bass + drum
  // Phase 2 (66-33%):     + melody layer
  // Phase 3 (33-0%):      + dissonant sawtooth enrage layer
  // =====================

  private _bossPhase = 0;

  /** Set current boss phase (1/2/3 escalating). Adds layers additively. */
  playBossPhaseMusic(phase: number): void {
    const ctx = this.getContext();
    if (!ctx || !this.musicGain) return;
    if (phase === this._bossPhase) return;

    // Keep phase 1 layer alive; add higher-phase layers incrementally
    if (phase >= 2 && this._bossPhase < 2) {
      // Add melody layer
      const stepMs = 60000 / 140 / 2;
      const melody = [NOTES.G4, NOTES.Bb4, NOTES.C5, NOTES.Bb4, NOTES.G4, NOTES.F4, NOTES.Eb4, NOTES.G4];
      let step = 0;
      const id = setInterval(() => {
        if (this.muted || !this.musicGain) return;
        this.playTone(melody[step % melody.length], 0.18, 'triangle', 0.05, undefined, undefined, this.musicGain);
        step++;
      }, stepMs);
      this.musicIntervals.push(id);
    }

    if (phase >= 3 && this._bossPhase < 3) {
      // Add enrage dissonant layer — detuned sawtooth + faster percussion
      const stepMs = 60000 / 140 / 2;
      const enrage = [NOTES.Db3, NOTES.C3, NOTES.Db3, NOTES.B2];
      let step = 0;
      const id = setInterval(() => {
        if (this.muted || !this.musicGain) return;
        this.playTone(enrage[step % enrage.length], 0.1, 'sawtooth', 0.055, undefined, undefined, this.musicGain);
        // Snare-like rasp on offbeat
        if (step % 2 === 1) {
          this.playNoise(0.04, 0.06, 3500, 'highpass');
        }
        step++;
      }, stepMs);
      this.musicIntervals.push(id);
      // Flash duck on phase 3 entry
      this.duckMusic(800, 0.5);
    }

    this._bossPhase = phase;
  }

  // =====================
  // Ambient Sounds
  // =====================

  startAmbience(floor: number): void {
    this.stopAmbience();
    if (!this.getContext()) return;
    if (!this.sfxGain) return;

    // Water drip — all floors, more frequent on deeper floors
    const dripInterval = setInterval(() => {
      if (this.muted) return;
      if (Math.random() < 0.3 + floor * 0.05) {
        this.playDrip();
      }
    }, 2000 + Math.random() * 3000);
    this.ambientIntervals.push(dripInterval);

    // Wind — floors 3+
    if (floor >= 3) {
      const windInterval = setInterval(() => {
        if (this.muted) return;
        this.playWind();
      }, 5000 + Math.random() * 5000);
      this.ambientIntervals.push(windInterval);
    }

    // Whispers — floors 6+
    if (floor >= 6) {
      const whisperInterval = setInterval(() => {
        if (this.muted) return;
        this.playWhisper();
      }, 8000 + Math.random() * 7000);
      this.ambientIntervals.push(whisperInterval);
    }

    // Heartbeat — floor 9+
    if (floor >= 9) {
      const heartbeatInterval = setInterval(() => {
        if (this.muted) return;
        this.playHeartbeat();
      }, 800);
      this.ambientIntervals.push(heartbeatInterval);
    }
  }

  stopAmbience(): void {
    this.ambientIntervals.forEach((id) => clearInterval(id));
    this.ambientIntervals = [];
  }

  private playDrip(): void {
    const ctx = this.getContext();
    if (!ctx || !this.sfxGain) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1200 + Math.random() * 800, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(400, ctx.currentTime + 0.08);
    gain.gain.setValueAtTime(0.04, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.1);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start();
    osc.stop(ctx.currentTime + 0.12);
  }

  private playWind(): void {
    const ctx = this.getContext();
    if (!ctx || !this.noiseBuffer || !this.sfxGain) return;
    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 300 + Math.random() * 200;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(0.03, ctx.currentTime + 0.5);
    gain.gain.linearRampToValueAtTime(0, ctx.currentTime + 2);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    source.start();
    source.stop(ctx.currentTime + 2.1);
  }

  private playWhisper(): void {
    const ctx = this.getContext();
    if (!ctx || !this.sfxGain) return;
    // Multiple detuned sine waves for eerie whisper
    for (let i = 0; i < 3; i++) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 200 + Math.random() * 300 + i * 50;
      gain.gain.setValueAtTime(0, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(0.015, ctx.currentTime + 0.3);
      gain.gain.linearRampToValueAtTime(0, ctx.currentTime + 1.5);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start();
      osc.stop(ctx.currentTime + 1.6);
    }
  }

  private playHeartbeat(): void {
    const ctx = this.getContext();
    if (!ctx || !this.sfxGain) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 40;
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.15);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start();
    osc.stop(ctx.currentTime + 0.2);
  }

  // =====================
  // Volume Control
  // =====================

  setMasterVolume(vol: number): void {
    this.masterVolume = Math.max(0, Math.min(1, vol));
    const ctx = this.getContext();
    if (this.masterGain && ctx) {
      this.masterGain.gain.setValueAtTime(this.muted ? 0 : this.masterVolume, ctx.currentTime);
    }
  }

  getMasterVolume(): number {
    return this.masterVolume;
  }

  setSfxVolume(vol: number): void {
    this.sfxVolume = Math.max(0, Math.min(1, vol));
    const ctx = this.getContext();
    if (this.sfxGain && ctx) {
      this.sfxGain.gain.setValueAtTime(this.sfxVolume, ctx.currentTime);
    }
  }

  getSfxVolume(): number {
    return this.sfxVolume;
  }

  setMusicVolume(vol: number): void {
    this.musicVolume = Math.max(0, Math.min(1, vol));
    const ctx = this.getContext();
    if (this.musicGain && ctx) {
      this.musicGain.gain.setValueAtTime(this.musicVolume, ctx.currentTime);
    }
  }

  getMusicVolume(): number {
    return this.musicVolume;
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    const ctx = this.getContext();
    if (this.masterGain && ctx) {
      this.masterGain.gain.setValueAtTime(
        this.muted ? 0 : this.masterVolume,
        ctx.currentTime,
      );
    }
    return this.muted;
  }

  isMutedState(): boolean {
    return this.muted;
  }

  destroy(): void {
    this.stopMusic();
    this.stopAmbience();
    if (this.ctx) {
      this.ctx.close();
      this.ctx = null;
    }
    this.masterGain = null;
    this.sfxGain = null;
    this.musicGain = null;
    this.noiseBuffer = null;
  }
}
