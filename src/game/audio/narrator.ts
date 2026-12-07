// ==========================================
// Dungeon Mates — seslendirme (anlatıcı ve Karanmir)
//
// Oyunda ses dosyası yok (bütün sesler sentez); seslendirme tarayıcının
// kendi konuşma sentezini (Web Speech API) kullanır. Yalnız Türkçe bir ses
// (tr-TR) varsa konuşur: Türkçeyi İngilizce sesle okutmak anlatıyı bozar,
// o zaman altyazı tek başına kalır. Ses cihazdan cihaza değişir.
//
// Kim konuşur: önsöz ve sonsöz filmleri (anlatıcı ve her karakter kendi
// sesiyle, `speakAs`), perde kartı ve boss replikleri. Ayar: duraklatma menüsü → Ses → "Seslendirme".
// Ana ses / sessiz SoundManager'dan gelir (`setNarratorLevel`).
// ==========================================

import type { CinemaActorId } from '../../../shared/lore';

export type NarratorVoice = 'narration' | 'voice' | 'boss';

/** Konuşma rengi: anlatıcı sakin, kral derin ve yavaş, boss sert. */
const VOICES: Record<NarratorVoice, { rate: number; pitch: number; gain: number }> = {
  narration: { rate: 0.94, pitch: 0.95, gain: 1 },
  voice: { rate: 0.86, pitch: 0.62, gain: 1 },
  boss: { rate: 0.92, pitch: 0.5, gain: 1 },
};

/**
 * Ara sahne karakterleri: her biri kendi perdesi ve hızıyla. Cihazda birden çok
 * Türkçe ses varsa (ör. Edge'de Ahmet/Emel) karakterin cinsine uyan seçilir;
 * tek ses varsa ayrım perde ve hızla yapılır.
 */
type ActorVoice = { rate: number; pitch: number; tone: 'low' | 'high' };
const ACTOR_VOICES: Record<CinemaActorId, ActorVoice> = {
  karanmir: { rate: 0.84, pitch: 0.6, tone: 'low' },
  morvena: { rate: 0.8, pitch: 1.3, tone: 'high' },
  selvira: { rate: 0.9, pitch: 1.08, tone: 'high' },
  priest: { rate: 0.88, pitch: 0.78, tone: 'low' },
  arin: { rate: 0.94, pitch: 0.72, tone: 'low' },
  gatekeeper: { rate: 0.9, pitch: 0.82, tone: 'low' },
  warrior: { rate: 1.02, pitch: 0.86, tone: 'low' },
  mage: { rate: 0.9, pitch: 0.74, tone: 'low' },
  archer: { rate: 1.0, pitch: 1.14, tone: 'high' },
  healer: { rate: 0.95, pitch: 1.2, tone: 'high' },
  rogue: { rate: 1.08, pitch: 1.06, tone: 'high' },
  alchemist: { rate: 1.04, pitch: 0.94, tone: 'low' },
};
/** Bilinen Türkçe ses adları (Edge, Windows, macOS, Android). */
const LOW_NAMES = /ahmet|tolga|cem|emre|kerem|male|erkek/i;
const HIGH_NAMES = /emel|yelda|seda|filiz|ay[sş]e|female|kad[ıi]n/i;

const KEY = 'dungeon-mates-narration-v1';

let enabled = true;
let level = 0.5;
let muted = false;
let voice: SpeechSynthesisVoice | null = null;
let lowVoice: SpeechSynthesisVoice | null = null;
let highVoice: SpeechSynthesisVoice | null = null;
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
  const rich = (v: SpeechSynthesisVoice) => /natural|neural|online|google|premium|enhanced/i.test(v.name);
  const best = (list: SpeechSynthesisVoice[]) => list.find(rich) ?? list[0] ?? null;
  lowVoice = best(tr.filter((v) => LOW_NAMES.test(v.name)));
  highVoice = best(tr.filter((v) => HIGH_NAMES.test(v.name)));
  return best(tr);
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

/**
 * Bir ara sahne karakterinin satırı (her zaman öncekini keser: film satır satır
 * ilerler). Karakterin cinsine uyan ses varsa o, yoksa ortak ses kendi
 * perdesiyle. Hiçbir şey söylenmeyecekse false; `onEnd` o zaman gelmez.
 */
export function speakAs(text: string, actor: CinemaActorId | 'narrator', onEnd?: () => void): boolean {
  if (actor === 'narrator') return speak(text, 'narration', true, onEnd);
  const s = synth();
  if (!s || !enabled || muted || level <= 0.01) return false;
  if (!voice) voice = pickVoice();
  if (!voice) return false;
  s.cancel();
  const a = ACTOR_VOICES[actor];
  const own = a.tone === 'low' ? lowVoice : highVoice;
  const u = new SpeechSynthesisUtterance(text.replace(/[“”"]/g, ''));
  u.voice = own ?? voice;
  u.lang = u.voice.lang;
  u.rate = a.rate;
  // A voice of the right register needs only a nudge; the shared voice carries the whole difference.
  u.pitch = own ? 1 + (a.pitch - (a.tone === 'low' ? 0.8 : 1.1)) * 0.6 : a.pitch;
  u.volume = Math.min(1, 0.35 + level * 1.3);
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
