/**
 * Audio checks.
 *
 *   npx tsx scripts/audio-check.ts      (npm run check:audio)
 *
 * No browser, no speakers. Three layers:
 *  1. Harmony and composition — the pure theory, sequencer and director
 *     functions: chords parse, melodies sit on chord tones, pads voice-lead,
 *     forms and boss phases behave, the director picks the right theme.
 *  2. The real SoundManager / MusicEngine against a stub Web Audio API that
 *     records every node, connection and automation event: bus wiring, the
 *     limiter, ducking, the voice budgets, click-free envelopes, crossfades,
 *     intensity layers, never scheduling in the past.
 *  3. Regressions kept from the previous suite (first play of a throttled
 *     sound is audible, footsteps do not duck).
 *
 * The audible check — rendering every theme offline to WAV — needs a real
 * AudioContext and lives outside CI (see the commit message for how it ran).
 */
import {
  chordPitchClasses, chordScale, degreeToMidi, mod, parseChord, rootNear, voiceLead, SCALES,
} from '../src/game/audio/music/theory';
import { THEMES, THEME_IDS, STINGERS, actThemeFor, bossThemeFor, type LayerId } from '../src/game/audio/music/themes';
import { Sequencer, renderBars } from '../src/game/audio/music/sequencer';
import { directMusic, smoothIntensity, TelegraphWatcher, INTENSITY_EXPLORE } from '../src/game/audio/music/director';
import { layerLevel } from '../src/game/audio/engine/MusicEngine';
import type { GameState, MonsterState, PlayerState } from '../shared/types';

let failures = 0;
const check = (name: string, cond: boolean, detail = '') => {
  if (cond) { console.log(`  ok   ${name}`); return; }
  failures++;
  console.log(`  FAIL ${name}${detail ? ' — ' + detail : ''}`);
};

// ===========================================================================
// 1. Theory
// ===========================================================================
console.log('\nTheory');
{
  const c = parseChord('bVI');
  check('bVI is a major chord 8 semitones up', c.root === 8 && c.quality === 'maj', JSON.stringify(c));
  check('v7 is minor seventh on 7', parseChord('v7').quality === 'min7' && parseChord('v7').root === 7);
  check('V7 is dominant seventh', parseChord('V7').quality === 'dom7');
  check('bVIImaj7 parses (longest numeral wins)', parseChord('bVIImaj7').root === 10 && parseChord('bVIImaj7').quality === 'maj7');
  check('iv°/dim parses', parseChord('ivdim').quality === 'dim');
  let threw = false;
  try { parseChord('X'); } catch { threw = true; }
  check('nonsense chord throws', threw);

  // Every chord in every theme: even melody degrees land on chord tones.
  let bad = 0; let total = 0; const where: string[] = [];
  for (const id of THEME_IDS) {
    const th = THEMES[id];
    for (const sec of th.sections) for (const sym of sec.chords) for (const part of sym.split('|')) {
      const ch = parseChord(part);
      const cs = chordScale(ch, th.scale);
      const pcs = chordPitchClasses(ch).map((p) => mod(p - ch.root, 12));
      for (const deg of [0, 2, 4]) {
        total++;
        if (!pcs.includes(mod(cs[deg], 12))) { bad++; where.push(`${id}:${part}:${deg}`); }
      }
      // Strictly ascending walk within an octave (sus chords may double a step).
      for (let i = 1; i < 7; i++) if (cs[i] < cs[i - 1] || cs[6] > 11) { bad++; where.push(`${id}:${part}:order`); break; }
    }
  }
  check(`even degrees are chord tones across all themes (${total} checked)`, bad === 0, where.slice(0, 6).join(', '));

  // Voice leading: i → bVI in A minor moves a single voice by a semitone.
  const am = voiceLead(57, parseChord('i'), 62, null);
  const f = voiceLead(57, parseChord('bVI'), 62, am);
  const moved = am.reduce((s, m, i) => s + Math.abs(m - f[i]), 0);
  check('i → bVI voice-leads with ≤ 2 semitones of motion', moved <= 2, `${am} → ${f}`);
  const chordsOk = f.every((m) => chordPitchClasses(parseChord('bVI')).includes(mod(m - 57, 12)));
  check('voiced notes belong to the chord', chordsOk);
  check('rootNear stays within the register', Math.abs(rootNear(57, parseChord('bVI'), 72) - 72) <= 8);
  check('degreeToMidi octave wraps', degreeToMidi(60, SCALES.major, 7) === 72 && degreeToMidi(60, SCALES.major, -1) === 59);
}

// ===========================================================================
// 1b. Sequencer
// ===========================================================================
console.log('\nSequencer');
{
  for (const id of THEME_IDS) {
    const th = THEMES[id];
    const bars = renderBars(th, 24);
    let sorted = true; let inBar = true; let range = true; let silentLayer = '';
    const seen = new Set<LayerId>();
    for (const { info, events } of bars) {
      for (let i = 0; i < events.length; i++) {
        const e = events[i];
        seen.add(e.layer);
        if (i > 0 && events[i - 1].t > e.t + 1e-9) sorted = false;
        if (e.t < 0 || e.t >= info.barDur) inBar = false;
        if (!e.drum && (e.midi < 24 || e.midi > 100)) range = false;
        if (!(e.dur > 0) || !(e.vel > 0)) range = false;
      }
    }
    for (const l of ['pad', 'bass', 'drums'] as LayerId[]) if (!seen.has(l)) silentLayer = l;
    const leadOk = seen.has('lead');
    check(`${id}: events sorted, inside their bar, sane ranges`, sorted && inBar && range);
    check(`${id}: plays pad, bass, drums and a melody`, !silentLayer && leadOk, silentLayer);

    // Melody is in key: lead notes are scale tones or chord tones of their chord.
    let out = 0; let n = 0;
    const seq = new Sequencer(th);
    for (let b = 0; b < 16; b++) {
      seq.nextBar();
      for (let i = 0; i < seq.count; i++) {
        const e = seq.events[i];
        if (e.layer !== 'lead') continue;
        n++;
        const pc = mod(e.midi - seq.key(), 12);
        if (!SCALES[th.scale].includes(pc)) out++;
      }
    }
    // Borrowed chords (V in minor, bII, bVII…) legitimately leave the scale; most notes should not.
    check(`${id}: ≥ 80% of melody notes in the key's scale`, n > 0 && out / n <= 0.2, `${out}/${n} outside`);
  }

  // Determinism and evolution.
  const a = renderBars(THEMES.surface, 20).map((b) => b.events.map((e) => `${e.midi}@${e.t.toFixed(4)}`).join(','));
  const b = renderBars(THEMES.surface, 20).map((x) => x.events.map((e) => `${e.midi}@${e.t.toFixed(4)}`).join(','));
  check('same theme renders identically twice (seeded)', a.join('|') === b.join('|'));
  const formLen = THEMES.surface.form.length * 4;
  const pass1 = a.slice(0, formLen).join('|');
  const pass2 = a.slice(formLen, formLen * 2).join('|');
  check('second pass of the form is ornamented, not a copy', pass1 !== pass2);
  const v0 = renderBars(THEMES.surface, 1, { variant: 0 })[0];
  const v1 = renderBars(THEMES.surface, 1, { variant: 1 })[0];
  check('floor variants change key and tempo', v0.info.key !== v1.info.key && v0.info.bpm !== v1.info.bpm);

  // Drum fill on the last bar of the form, crash on the next.
  const bars = renderBars(THEMES.inferno, THEMES.inferno.form.length * 4 + 1);
  const last = bars[THEMES.inferno.form.length * 4 - 1];
  check('tom fill closes the form', last.events.some((e) => e.inst === 'tom_hi') && last.events.some((e) => e.inst === 'tom_lo'));
  check('crash opens the next pass', bars[bars.length - 1].events.some((e) => e.inst === 'crash'));

  // Swing pushes odd 16ths late.
  const shop = renderBars(THEMES.shop, 1)[0];
  const step = shop.info.stepDur;
  const hats = shop.events.filter((e) => e.inst === 'hat');
  const offbeat = hats.find((e) => Math.round(e.t / step - 0.3) % 2 === 1);
  check('swing delays off-16ths', !!offbeat && offbeat.t / step - Math.floor(offbeat.t / step) > 0.15);

  // Boss phases: form/tempo/key change at the bar, with a hit.
  const seq = new Sequencer(THEMES.boss_final);
  const p0 = seq.nextBar();
  seq.setPhase(3);
  const p3 = seq.nextBar();
  check('final boss phase 3 lifts a semitone and speeds up', p3.key === p0.key + 1 && p3.bpm > p0.bpm * 1.1, `${p0.key}/${p0.bpm} → ${p3.key}/${p3.bpm}`);
  check('phase change lands a boom + crash on the downbeat', p3.phaseChanged
    && seq.events.slice(0, seq.count).some((e) => e.inst === 'boom' && e.t === 0 && e.layer === 'fx'));
  seq.setPhase(9);
  check('phase is clamped to the theme', seq.getPhase() === THEMES.boss_final.phases!.length - 1);

  // Stingers are valid.
  let stOk = true;
  for (const [id, st] of Object.entries(STINGERS)) {
    for (const [beat, , notes, len, vel] of st.notes) if (beat < 0 || len <= 0 || vel <= 0 || notes.length === 0) { stOk = false; console.log('   bad', id); }
  }
  check('stingers are well formed', stOk);

  // Layer levels.
  check('layer level: below range is silent', layerLevel([0.3, 0.5], 0.2) === 0);
  check('layer level: above range is full', layerLevel([0.3, 0.5], 0.6) === 1);
  check('layer level: smooth in between', layerLevel([0.3, 0.5], 0.4) > 0.4 && layerLevel([0.3, 0.5], 0.4) < 0.6);
  check('layer level: [0,0] means always on', layerLevel([0, 0], 0) === 1);
}

// ===========================================================================
// 1c. Director
// ===========================================================================
console.log('\nDirector');
function mkPlayer(over: Partial<PlayerState> = {}): PlayerState {
  return { id: 'p1', position: { x: 10, y: 10 }, hp: 100, maxHp: 100, alive: true, dodging: false, ...over } as PlayerState;
}
function mkMonster(id: string, over: Partial<MonsterState> = {}): MonsterState {
  return {
    id, type: 'goblin', position: { x: 12, y: 10 }, hp: 10, maxHp: 10, alive: true, targetPlayerId: null,
    isElite: false, championName: '', bossPhase: 0, enraged: false, attackPhase: 'idle', attackProgress: 0,
    telegraphKind: 0, ...over,
  } as MonsterState;
}
function mkState(floor: number, monsters: MonsterState[], player = mkPlayer()): GameState {
  const ms: Record<string, MonsterState> = {};
  for (const m of monsters) ms[m.id] = m;
  return { players: { p1: player }, monsters: ms, dungeon: { currentFloor: floor } } as unknown as GameState;
}
{
  check('lobby → menu theme', directMusic('lobby', null, null).theme === 'menu');
  check('class select → menu theme', directMusic('class_select', null, null).theme === 'menu');
  check('shop → shop theme', directMusic('shopping', null, null).theme === 'shop');
  const quiet = directMusic('playing', mkState(2, [mkMonster('a')]), 'p1');
  check('floor 2, nothing awake → surface, exploring', quiet.theme === 'surface' && quiet.intensity === INTENSITY_EXPLORE && quiet.variant === 1);
  const fight = directMusic('playing', mkState(6, [mkMonster('a', { targetPlayerId: 'p1' }), mkMonster('b', { targetPlayerId: 'p1' })]), 'p1');
  check('floor 6, two awake → depths, fighting', fight.theme === 'depths' && fight.intensity > 0.5);
  const more = directMusic('playing', mkState(6, [1, 2, 3, 4, 5].map((i) => mkMonster(`m${i}`, { targetPlayerId: 'p1' }))), 'p1');
  check('more monsters → more intensity', more.intensity > fight.intensity);
  check('act themes by floor', actThemeFor(1).theme === 'surface' && actThemeFor(4).theme === 'surface'
    && actThemeFor(5).theme === 'depths' && actThemeFor(7).theme === 'depths' && actThemeFor(8).theme === 'inferno' && actThemeFor(10).theme === 'inferno');
  const endless = directMusic('playing', mkState(14, []), 'p1');
  check('endless floor 14 folds to floor 4 (surface)', endless.theme === 'surface' && endless.variant === 3);
  check('boss families', bossThemeFor('boss_demon') === 'boss_final' && bossThemeFor('boss_spider_queen') === 'boss_wild'
    && bossThemeFor('boss_flame_knight') === 'boss_flame' && bossThemeFor('boss_forge_guardian') === 'boss_iron'
    && bossThemeFor('boss_goblin_king') === 'boss_iron' && bossThemeFor('boss_cinder_dragon') === 'boss_flame');
  const boss = directMusic('boss', mkState(10, [mkMonster('k', { type: 'boss_demon', bossPhase: 2, hp: 500, maxHp: 3500 } as Partial<MonsterState>)]), 'p1');
  check('Karanmir → final theme with its phase', boss.theme === 'boss_final' && boss.bossPhase === 2 && boss.intensity > 0.8);
  const miniAsleep = directMusic('playing', mkState(2, [mkMonster('g', { type: 'boss_goblin_king', position: { x: 40, y: 40 } } as Partial<MonsterState>)]), 'p1');
  check('sleeping, distant mini-boss leaves the act theme playing', miniAsleep.theme === 'surface');
  const miniAwake = directMusic('playing', mkState(2, [mkMonster('g', { type: 'boss_goblin_king', targetPlayerId: 'p1' } as Partial<MonsterState>)]), 'p1');
  check('awake, near mini-boss takes over with its family theme', miniAwake.theme === 'boss_iron');
  const hurt = directMusic('playing', mkState(1, [], mkPlayer({ hp: 10 })), 'p1');
  const fine = directMusic('playing', mkState(1, [], mkPlayer({ hp: 80 })), 'p1');
  check('low health closes the music down', hurt.lowHealth > 0.5 && fine.lowHealth === 0);
  const up = smoothIntensity(0.1, 0.8, 0.5);
  const down = smoothIntensity(0.8, 0.1, 0.5);
  check('intensity rises faster than it falls', up - 0.1 > 0.8 - down, `up ${up.toFixed(2)} down ${down.toFixed(2)}`);

  const tw = new TelegraphWatcher();
  const ogre = mkMonster('o', { type: 'boss_forge_guardian' } as Partial<MonsterState>);
  tw.update(mkState(3, [ogre]), 10, 10);
  ogre.attackPhase = 'windup'; ogre.attackProgress = 0.1;
  const n1 = tw.update(mkState(3, [ogre]), 10, 10);
  const lead = tw.cues[0]?.lead ?? 0;
  const n2 = tw.update(mkState(3, [ogre]), 10, 10);
  check('telegraph: one cue on windup start, none while it holds', n1 === 1 && n2 === 0);
  check('telegraph: lead time is the rest of the windup', lead > 0.15 && lead <= 2);
  const rat = mkMonster('r', { type: 'goblin' });
  tw.update(mkState(1, [rat]), 10, 10);
  rat.attackPhase = 'windup';
  check('telegraph: a quick untelegraphed jab gets no cue', tw.update(mkState(1, [rat]), 10, 10) === 0);
}

// ===========================================================================
// 2. Real engine on a recording stub
// ===========================================================================
type Ev = { type: string; value: number; time: number };
type AudioParamStub = { value: number; min: number; events: Ev[] };
type StubNode = {
  kind: string; id: number; connectedTo: Array<StubNode | AudioParamStub>; params: Record<string, AudioParamStub>;
  starts: number[]; isModulator: boolean;
};

const created: StubNode[] = [];
const stubCtx = { currentTime: 0 };
function mkNode(kind: string, params: Record<string, number> = {}): StubNode {
  const p: Record<string, AudioParamStub> = {};
  for (const [k, v] of Object.entries(params)) {
    const param: AudioParamStub = { value: v, min: v, events: [] };
    const rec = (type: string) => (x: number, time: number) => {
      param.value = x; param.min = Math.min(param.min, x); param.events.push({ type, value: x, time });
    };
    Object.assign(param, {
      cancelScheduledValues() { param.events.push({ type: 'cancel', value: param.value, time: 0 }); },
      setValueAtTime: rec('set'),
      linearRampToValueAtTime: rec('linear'),
      exponentialRampToValueAtTime: (x: number, time: number) => {
        if (!(x > 0)) throw new Error('exponentialRamp to non-positive value');
        rec('exp')(x, time);
      },
      setTargetAtTime: rec('target'),
    });
    p[k] = param;
  }
  const n: StubNode = { kind, id: created.length, connectedTo: [], params: p, starts: [], isModulator: false };
  created.push(n);
  return Object.assign(n, {
    connect(dest: StubNode | AudioParamStub) {
      n.connectedTo.push(dest);
      if ((dest as AudioParamStub).events) n.isModulator = true;
      return dest;
    },
    disconnect() {},
    start(t = stubCtx.currentTime) {
      if (t < stubCtx.currentTime - 1e-9) throw new Error(`${kind} started in the past (${t} < ${stubCtx.currentTime})`);
      n.starts.push(t);
    },
    stop() {},
    setPeriodicWave() {},
    onended: null,
    ...p,
  }) as unknown as StubNode;
}

class StubCtx {
  sampleRate = 48000;
  state = 'running';
  destination = mkNode('destination');
  get currentTime() { return stubCtx.currentTime; }
  createGain() { return mkNode('gain', { gain: 1 }); }
  createDynamicsCompressor() { return mkNode('compressor', { threshold: 0, knee: 0, ratio: 1, attack: 0, release: 0 }); }
  createBiquadFilter() { return Object.assign(mkNode('biquad', { frequency: 350, gain: 0, Q: 1 }), { type: 'lowpass' }); }
  createOscillator() { return Object.assign(mkNode('osc', { frequency: 440, detune: 0 }), { type: 'sine' }); }
  createBufferSource() { return Object.assign(mkNode('bufsrc', { playbackRate: 1 }), { buffer: null, loop: false }); }
  createBuffer(_c: number, len: number, sr: number) { return { getChannelData: () => new Float32Array(len), length: len, duration: len / sr }; }
  createPeriodicWave() { return {}; }
  createStereoPanner() { return mkNode('panner', { pan: 0 }); }
  createWaveShaper() { return Object.assign(mkNode('shaper'), { curve: null, oversample: 'none' }); }
  createConvolver() { return Object.assign(mkNode('convolver'), { buffer: null }); }
  createDelay() { return mkNode('delay', { delayTime: 0 }); }
  resume() { return Promise.resolve(); }
  suspend() { return Promise.resolve(); }
  close() { return Promise.resolve(); }
}

(globalThis as unknown as { AudioContext: unknown }).AudioContext = StubCtx;
(globalThis as unknown as { window: unknown }).window = globalThis;

/** Gain nodes created since `from` that carry audio (not FM depth) and are automated. */
function envelopeViolations(from: number): string[] {
  const bad: string[] = [];
  for (let i = from; i < created.length; i++) {
    const n = created[i];
    if (n.kind !== 'gain' || n.isModulator) continue;
    const ev = n.params.gain.events.filter((e) => e.type !== 'cancel');
    if (ev.length < 2) continue;
    // A voice envelope opens from silence and closes on (near) silence.
    const first = ev[0];
    const lastVal = ev[ev.length - 1].value;
    if (first.type !== 'set' || first.value > 0.001) bad.push(`#${n.id} opens at ${first.value}`);
    else if (lastVal > 0.001 && ev.length > 2) bad.push(`#${n.id} closes at ${lastVal}`);
  }
  return bad;
}

console.log('\nAudio bus (real SoundManager on a stub)');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { SoundManager } = require('../src/game/audio/SoundManager') as typeof import('../src/game/audio/SoundManager');
const sm = SoundManager.getInstance();
sm.unlock();
const internals = sm as unknown as { music: import('../src/game/audio/engine/MusicEngine').MusicEngine; mixer: import('../src/game/audio/engine/mixer').Mixer; slots: unknown[] };
internals.music.stop(); // the test drives the scheduler by hand
const byKind = (k: string) => created.filter((n) => n.kind === k);

{
  const comps = byKind('compressor');
  const lim = comps.find((c) => c.params.ratio.value >= 8);
  check('a limiter exists on the bus', Boolean(lim));
  check('limiter threshold is below full scale', !!lim && lim.params.threshold.value < 0);
  check('limiter attack is fast enough for transients', !!lim && lim.params.attack.value <= 0.01);
  const glue = comps.find((c) => c !== lim);
  check('a gentle glue compressor sits before it', !!glue && glue.params.ratio.value > 1 && glue.params.ratio.value < 5);
  const shelf = byKind('biquad').find((n) => (n as unknown as { type: string }).type === 'highshelf');
  check('harshness shelf cuts rather than boosts', !!shelf && shelf.params.gain.value < 0);
  check('a convolution reverb is on the bus', byKind('convolver').length > 0);
}

// --- SFX envelopes, voice budget, ducking ---
{
  // The local player stands at (0, 0); positional sounds pan around it.
  sm.syncWithState('playing', mkState(1, [], mkPlayer({ position: { x: 0, y: 0 } })), 'p1');
  const mark = created.length;
  const calls: Array<() => void> = [
    () => sm.playHit(3, 0), () => sm.playCriticalHit(), () => sm.playFireHit(), () => sm.playIceHit(),
    () => sm.playPoisonHit(), () => sm.playHolyHit(), () => sm.playBlock(), () => sm.playMiss(), () => sm.playDodge(),
    () => sm.playMonsterHurt(-4, 2), () => sm.playPlayerHurt(), () => sm.playDeath(), () => sm.playComboTier(2),
    () => sm.playLootJingle('common'), () => sm.playLootJingle('rare'), () => sm.playLootJingle('epic'),
    () => sm.playGoldPickup(), () => sm.playHealthPotion(), () => sm.playLevelUp(), () => sm.playUltimate(),
    () => sm.playTelegraph(0.6, 2, 2, false), () => sm.playTelegraph(1, 2, 2, true), () => sm.playDoorOpen(),
    () => sm.playStairsDescend(), () => sm.playFootstep(8), () => sm.playButtonClick(), () => sm.playMenuOpen(),
    () => sm.playShadowStep(), () => sm.playBladeStorm(), () => sm.playFlaskBurst(), () => sm.playAcidPool(),
    () => sm.playBrewBlast(), () => sm.playGroundSlam(), () => sm.playBlink(), () => sm.playTrapSet(), () => sm.playTrapSnap(),
    () => sm.playHolyWard(), () => sm.playWardBreak(), () => sm.playSmokeBomb(), () => sm.playFrostFlask(), () => sm.playPotionPuff(),
  ];
  const kinds = ['sword', 'axe', 'spear', 'staff_fire', 'staff_frost', 'tome', 'bow', 'crossbow', 'twin_bow',
    'staff_holy', 'mace', 'lantern', 'daggers', 'saber', 'shuriken', 'flask_acid', 'flask_fire', 'bomb'] as const;
  for (const k of kinds) calls.push(() => sm.playWeaponSwing(k));
  let threw = '';
  for (const c of calls) {
    stubCtx.currentTime += 1; // one sound per second: no stealing, no cooldowns
    try { c(); } catch (e) { threw = String(e); }
  }
  check('every SFX builds without error (incl. 18 weapon swings)', !threw, threw);
  const bad = envelopeViolations(mark);
  check('every SFX voice opens from silence and closes on silence (click-free)', bad.length === 0, bad.slice(0, 5).join('; '));
  const panned = created.slice(mark).some((n) => n.kind === 'panner' && n.params.pan.value !== 0);
  check('positional SFX are panned by world position', panned);
}
{
  // Hammer the budget: dozens of different sounds in the same instant.
  const cap = internals.slots.length;
  stubCtx.currentTime += 5;
  const burst = [
    () => sm.playHit(1, 0), () => sm.playCriticalHit(), () => sm.playFireHit(), () => sm.playIceHit(), () => sm.playPoisonHit(),
    () => sm.playHolyHit(), () => sm.playBlock(), () => sm.playMiss(), () => sm.playDodge(), () => sm.playMonsterHurt(),
    () => sm.playPlayerHurt(), () => sm.playDeath(), () => sm.playComboTier(1), () => sm.playLootJingle('rare'),
    () => sm.playGoldPickup(), () => sm.playHealthPotion(), () => sm.playLevelUp(), () => sm.playUltimate(),
    () => sm.playTelegraph(0.5, 1, 1), () => sm.playDoorOpen(), () => sm.playStairsDescend(), () => sm.playShadowStep(),
    () => sm.playBladeStorm(), () => sm.playFlaskBurst(), () => sm.playAcidPool(), () => sm.playBrewBlast(),
    () => sm.playGroundSlam(), () => sm.playBlink(), () => sm.playTrapSnap(), () => sm.playWardBreak(), () => sm.playSmokeBomb(),
  ];
  for (const b of burst) b();
  const active = sm.debugState().sfxVoices;
  check(`SFX voice budget holds under a ${burst.length}-sound burst (${active} ≤ ${cap})`, active <= cap && active >= cap - 1);
}
{
  const duckGain = internals.mixer.musicDuck.gain as unknown as AudioParamStub;
  stubCtx.currentTime += 5;
  duckGain.events = []; duckGain.min = 1; duckGain.value = 1;
  sm.playBossAppear();
  check('a loud cue ducks the score', duckGain.min < 0.6, `min ${duckGain.min}`);
  stubCtx.currentTime += 5;
  duckGain.events = []; duckGain.min = 1; duckGain.value = 1;
  sm.playFootstep(1);
  check('footsteps do not duck the score', duckGain.events.length === 0);
}

// --- Music engine: every theme, scheduling, voice cap, envelopes ---
console.log('\nMusic engine');
{
  const music = internals.music;
  const start = created.length;
  stubCtx.currentTime = 100;
  music.setIntensity(1);
  let pastErr = '';
  let maxVoices = 0;
  for (const id of THEME_IDS) {
    music.setTheme(id, 0, 0.5);
    for (let i = 0; i < 40; i++) { // 10 s per theme
      stubCtx.currentTime += 0.25;
      try { music.pump(stubCtx.currentTime + 0.3); } catch (e) { pastErr = String(e); }
      maxVoices = Math.max(maxVoices, music.activeVoices());
    }
  }
  const oscs = created.slice(start).filter((n) => n.kind === 'osc').length;
  check('all themes schedule notes without starting anything in the past', !pastErr && oscs > 500, pastErr || `${oscs} oscillators`);
  check(`music voice budget respected (peak ${maxVoices})`, maxVoices <= 44 + 8);
  const bad = envelopeViolations(start);
  check('every music voice is click-free (opens from 0, closes near 0)', bad.length === 0, bad.slice(0, 5).join('; '));
}
{
  // Crossfade: the old deck fades to 0, the new one rises from 0, and the old one is released.
  const music = internals.music;
  stubCtx.currentTime += 10;
  music.setTheme('surface', 0, 2);
  for (let i = 0; i < 8; i++) { stubCtx.currentTime += 0.25; music.pump(stubCtx.currentTime + 0.3); }
  type DeckView = { out: { gain: AudioParamStub }; endAt: number; startAt: number; barStart: number; barDur: number };
  const decks = (music as unknown as { decks: DeckView[] }).decks;
  const oldDeck = decks[decks.length - 1];
  stubCtx.currentTime += 0.1; // somewhere inside a beat
  music.setTheme('boss_iron', 0, 1);
  const newDeck = decks[decks.length - 1];
  const beats = (newDeck.startAt - oldDeck.barStart) / (oldDeck.barDur / 4);
  const oldTargets = oldDeck.out.gain.events.filter((e) => e.type === 'target');
  check('crossfade: outgoing deck heads to silence', oldTargets.length > 0 && oldTargets[oldTargets.length - 1].value === 0);
  check('crossfade: incoming deck rises from silence', newDeck.out.gain.events[0]?.value === 0 && newDeck.out.gain.events.some((e) => e.type === 'linear' && e.value === 1));
  for (let i = 0; i < 20; i++) { stubCtx.currentTime += 0.25; music.pump(stubCtx.currentTime + 0.3); }
  check('crossfade: faded deck is released', !decks.includes(oldDeck as never) && decks.length === 1);
  check('a theme change lands on a beat of the old deck', Math.abs(beats - Math.round(beats)) < 1e-6, `beats ${beats}`);

  // Intensity drives layers.
  const layers = (decks[0] as unknown as { layers: Record<LayerId, { gain: AudioParamStub }> }).layers;
  music.setIntensity(0.1);
  const lastTarget = (l: LayerId) => {
    const t = layers[l].gain.events.filter((e) => e.type === 'target');
    return t.length ? t[t.length - 1].value : layers[l].gain.value;
  };
  // boss_iron has a phase floor of 0.6, so even at 0.1 the drums are in; the arp is not.
  check('boss phase floor keeps the drums in', lastTarget('drums') > 0.3);
  check('top layer waits for high intensity', lastTarget('arp') === 0);
  music.setIntensity(1);
  check('full intensity opens every layer', (['pad', 'bass', 'lead', 'arp', 'counter', 'drums', 'perc'] as LayerId[]).every((l) => lastTarget(l) > 0.3));
  music.setLowHealth(1);
  const lp = music.lowpass.frequency as unknown as AudioParamStub;
  check('low health closes the music low-pass', lp.events[lp.events.length - 1].value < 1000);
  music.setLowHealth(0);
}

// --- Director through the manager: boss → boss theme, boss down → stinger + hold ---
{
  const music = internals.music;
  stubCtx.currentTime += 5;
  (sm as unknown as { holdUntilMs: number }).holdUntilMs = 0; // the boss-entrance hold from the duck test
  const boss = mkMonster('k', { type: 'boss_flame_knight', targetPlayerId: 'p1', hp: 1000, maxHp: 1800 } as Partial<MonsterState>);
  sm.syncWithState('boss', mkState(8, [boss]), 'p1');
  check('manager follows the director into the boss theme', music.currentTheme() === 'boss_flame', String(music.currentTheme()));
  boss.alive = false;
  sm.syncWithState('playing', mkState(8, [boss]), 'p1');
  check('a fallen boss hands over to a stinger, not straight to the act theme', music.currentTheme() === null);
}

// --- Regression: first play of a throttled sound must not be swallowed ---
{
  const fresh = new (SoundManager as unknown as { new (): typeof sm })();
  const before = created.length;
  (fresh as unknown as { playBossAppear(): void }).playBossAppear();
  check('first play of a throttled sound is audible', created.length > before, `${created.length - before} nodes created`);
  fresh.destroy();
}

sm.destroy();
console.log(failures === 0 ? '\nAll audio checks passed.\n' : `\n${failures} audio check(s) failed.\n`);
process.exit(failures === 0 ? 0 : 1);
