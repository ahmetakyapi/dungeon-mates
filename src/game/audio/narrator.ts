// ==========================================
// Dungeon Mates — seslendirme (anlatıcı ve Karanmir)
//
// Oyunda ses dosyası yok (bütün sesler sentez); seslendirme tarayıcının
// kendi konuşma sentezini (Web Speech API) kullanır. Yalnız Türkçe bir ses
// (tr-TR) varsa konuşur: Türkçeyi İngilizce sesle okutmak anlatıyı bozar,
// o zaman altyazı tek başına kalır. Ses cihazdan cihaza değişir.
//
// Kim konuşur: önsöz filmi (anlatıcı + Karanmir'in sesi), perde kartı ve
// boss replikleri. Ayar: duraklatma menüsü → Ses → "Seslendirme".
// Ana ses / sessiz SoundManager'dan gelir (`setNarratorLevel`).
// ==========================================

export type NarratorVoice = 'narration' | 'voice' | 'boss';

/** Konuşma rengi: anlatıcı sakin, kral derin ve yavaş, boss sert. */
const VOICES: Record<NarratorVoice, { rate: number; pitch: number; gain: number }> = {
  narration: { rate: 0.94, pitch: 0.95, gain: 1 },
  voice: { rate: 0.86, pitch: 0.62, gain: 1 },
  boss: { rate: 0.92, pitch: 0.5, gain: 1 },
};

const KEY = 'dungeon-mates-narration-v1';

let enabled = true;
let level = 0.5;
let muted = false;
let voice: SpeechSynthesisVoice | null = null;
let looked = false;

if (typeof window !== 'undefined') {
  try { enabled = window.localStorage.getItem(KEY) !== '0'; } catch { /* private mode */ }
}

function synth(): SpeechSynthesis | null {
  return typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null;
}

function pickVoice(): SpeechSynthesisVoice | null {
  const s = synth();
  if (!s) return null;
  const all = s.getVoices();
  if (all.length === 0) return null;
  looked = true;
  const tr = all.filter((v) => v.lang?.toLowerCase().startsWith('tr'));
  if (tr.length === 0) return null;
  // Prefer the richer engines where a device offers several.
  return tr.find((v) => /natural|neural|online|google|premium|enhanced/i.test(v.name)) ?? tr[0];
}

if (typeof window !== 'undefined') {
  const s = synth();
  if (s) {
    voice = pickVoice();
    s.addEventListener?.('voiceschanged', () => { voice = pickVoice(); });
  }
}

/** True when this device can speak Turkish. */
export function narratorAvailable(): boolean {
  if (!voice && !looked) voice = pickVoice();
  return !!voice;
}

export function narratorEnabled(): boolean { return enabled; }

export function setNarratorEnabled(on: boolean): void {
  enabled = on;
  try { window.localStorage.setItem(KEY, on ? '1' : '0'); } catch { /* private mode */ }
  if (!on) stopNarration();
}

/** Called by SoundManager when the master volume or mute changes. */
export function setNarratorLevel(master: number, isMuted: boolean): void {
  level = master;
  muted = isMuted;
  if (muted) stopNarration();
}

/**
 * Speak one line (queued after the current one unless `cut`). Returns false when
 * nothing will be said (no Turkish voice, off, muted); `onEnd` then never fires.
 */
export function speak(text: string, kind: NarratorVoice = 'narration', cut = false, onEnd?: () => void): boolean {
  const s = synth();
  if (!s || !enabled || muted || level <= 0.01) return false;
  if (!voice) voice = pickVoice();
  if (!voice) return false;
  if (cut) s.cancel();
  const u = new SpeechSynthesisUtterance(text.replace(/[“”"]/g, ''));
  const v = VOICES[kind];
  u.voice = voice;
  u.lang = voice.lang;
  u.rate = v.rate;
  u.pitch = v.pitch;
  // Speech sits above the synth mix: a quiet master still leaves it audible.
  u.volume = Math.min(1, 0.35 + level * 1.3) * v.gain;
  if (onEnd) { u.onend = onEnd; u.onerror = onEnd; }
  s.speak(u);
  return true;
}

export function stopNarration(): void {
  synth()?.cancel();
}

/**
 * Speak a line that mixes narration and speech: the parts in quotes go to
 * `quoted` (a boss, the king), the rest to the narrator. Returns false when
 * nothing will be said.
 */
export function speakScene(text: string, quoted: NarratorVoice = 'boss', cut = false): boolean {
  const parts = text.split(/(["“][^"”]+["”])/);
  let first = cut;
  let any = false;
  for (const raw of parts) {
    const part = raw.trim();
    if (!part) continue;
    const isQuote = /^["“]/.test(part);
    if (!speak(part, isQuote ? quoted : 'narration', first)) return any;
    first = false;
    any = true;
  }
  return any;
}
