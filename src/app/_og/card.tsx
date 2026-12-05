import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { ReactNode } from 'react';
import { MARK_PATHS, MARK_TONES } from '@/components/brand/BrandMark';
import { BRAND, COUNTS, SITE_NAME } from '@/lib/site-meta';

/*
 * Share cards (1200×630) for the landing, invite links and the credits page.
 *
 * The cards speak the landing's "Derinlik" language: warm black, parchment
 * text, one ember accent, Fraunces headline, Space Grotesk body, Plex Mono
 * figures, and the only gradients are light sources (the torch pool behind the
 * party). The heroes are frames baked from the game's own chibi renderer
 * (HeroSprites, density 5); Karanmir and the monsters are the painted CC-BY
 * tokens credited in public/art/CREDITS.md.
 *
 * Fonts are the OFL files in ./fonts (full Latin + Latin Extended, so ş ğ ı İ
 * ç ö ü render). Files are read relative to the project root: Next's file
 * tracing follows `join(process.cwd(), …)` into the serverless bundle.
 */

export const OG_SIZE = { width: 1200, height: 630 } as const;

const DIR = join(process.cwd(), 'src', 'app', '_og');

let fontsP: Promise<{ name: string; data: Buffer; weight: 400 | 500; style: 'normal' | 'italic' }[]> | null = null;
export function ogFonts() {
  fontsP ??= Promise.all([
    readFile(join(DIR, 'fonts', 'fraunces-400.ttf')),
    readFile(join(DIR, 'fonts', 'fraunces-400-italic.ttf')),
    readFile(join(DIR, 'fonts', 'space-grotesk-400.ttf')),
    readFile(join(DIR, 'fonts', 'space-grotesk-500.ttf')),
    readFile(join(DIR, 'fonts', 'plex-mono-500.ttf')),
  ]).then(([serif, serifIt, sans, sansMd, mono]) => [
    { name: 'Fraunces', data: serif, weight: 400, style: 'normal' },
    { name: 'Fraunces', data: serifIt, weight: 400, style: 'italic' },
    { name: 'Space Grotesk', data: sans, weight: 400, style: 'normal' },
    { name: 'Space Grotesk', data: sansMd, weight: 500, style: 'normal' },
    { name: 'Plex Mono', data: mono, weight: 500, style: 'normal' },
  ]);
  return fontsP;
}

const artCache = new Map<string, Promise<string>>();
/** A PNG from ./art as a data URI (satori embeds images inline). */
export function art(name: string): Promise<string> {
  let p = artCache.get(name);
  if (!p) {
    p = readFile(join(DIR, 'art', `${name}.png`)).then((b) => `data:image/png;base64,${b.toString('base64')}`);
    artCache.set(name, p);
  }
  return p;
}

/**
 * Baked hero frames: size and where the feet are inside the frame (px), so a
 * row of heroes stands on one floor line whatever their hats and weapons.
 */
export const HEROES = {
  warrior: { w: 147, h: 214, footX: 73, footY: 207 },
  mage: { w: 145, h: 259, footX: 73, footY: 249 },
  archer: { w: 122, h: 197, footX: 60, footY: 190 },
  healer: { w: 138, h: 189, footX: 78, footY: 179 },
  rogue: { w: 122, h: 204, footX: 61, footY: 197 },
  alchemist: { w: 146, h: 212, footX: 72, footY: 205 },
} as const;
export type HeroId = keyof typeof HEROES;

export const TOKENS = {
  boss_demon: { w: 440, h: 436 },
  mon_minotaur: { w: 220, h: 188 },
  mon_slime: { w: 220, h: 267 },
  mon_naga: { w: 220, h: 256 },
  mon_mimic: { w: 220, h: 223 },
  mon_boss_spider_queen: { w: 220, h: 195 },
  mon_boss_flame_knight: { w: 220, h: 216 },
} as const;

/** A hero standing with its feet at (x, floor), scaled by s. */
export function Hero({ id, src, x, floor, s = 1 }: { id: HeroId; src: string; x: number; floor: number; s?: number }) {
  const h = HEROES[id];
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      width={h.w * s}
      height={h.h * s}
      style={{ position: 'absolute', left: x - h.footX * s, top: floor - h.footY * s }}
    />
  );
}

/** Soft dark ellipse the party stands on. */
export function FloorShadow({ x, y, w, h }: { x: number; y: number; w: number; h: number }) {
  return (
    <div
      style={{
        position: 'absolute', left: x - w / 2, top: y - h / 2, width: w, height: h, borderRadius: '50%',
        backgroundImage: 'radial-gradient(closest-side, rgba(0,0,0,0.65), rgba(0,0,0,0))',
      }}
    />
  );
}

export function Mark({ size }: { size: number }) {
  const c = MARK_TONES.dark;
  return (
    <svg viewBox="0 0 32 32" width={size} height={size}>
      <path fill={c.arch} d={MARK_PATHS.arch} />
      <path fill={c.arch} d={MARK_PATHS.sill} />
      <path fill={c.flame} d={MARK_PATHS.flame} />
      <path fill={c.core} d={MARK_PATHS.core} />
    </svg>
  );
}

/** Mark + name, top-left of every card. */
export function Lockup() {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
      <Mark size={52} />
      <span style={{ fontFamily: 'Fraunces', fontSize: 34, color: BRAND.text, letterSpacing: '-0.01em' }}>{SITE_NAME}</span>
    </div>
  );
}

/** The card's frame: background, torch pool, left text column, art layer. */
export function Card({ art: artLayer, children, pool = { x: 880, y: 500 } }: { art: ReactNode; children: ReactNode; pool?: { x: number; y: number } }) {
  return (
    <div
      style={{
        width: '100%', height: '100%', display: 'flex', position: 'relative', overflow: 'hidden',
        backgroundColor: BRAND.bg, color: BRAND.text, fontFamily: 'Space Grotesk',
      }}
    >
      <div
        style={{
          position: 'absolute', left: pool.x - 520, top: pool.y - 420, width: 1040, height: 840, display: 'flex',
          backgroundImage: `radial-gradient(closest-side, rgba(255,138,61,0.30), rgba(255,138,61,0.10) 45%, rgba(255,138,61,0) 100%)`,
        }}
      />
      {artLayer}
      <div
        style={{
          position: 'absolute', left: 0, top: 0, bottom: 0, width: 640, display: 'flex', flexDirection: 'column',
          justifyContent: 'space-between', padding: '64px 0 60px 72px',
        }}
      >
        {children}
      </div>
    </div>
  );
}

export function Figures({ items }: { items: [number | string, string][] }) {
  return (
    <div style={{ display: 'flex', gap: 30, alignItems: 'baseline' }}>
      {items.map(([v, l]) => (
        <div key={l} style={{ display: 'flex', alignItems: 'baseline', gap: 9 }}>
          <span style={{ fontFamily: 'Plex Mono', fontSize: 34, color: BRAND.ember }}>{v}</span>
          <span style={{ fontSize: 22, color: BRAND.text2 }}>{l}</span>
        </div>
      ))}
    </div>
  );
}


export const LANDING_FIGURES: [number, string][] = [
  [COUNTS.floors, 'kat'],
  [COUNTS.classes, 'sınıf'],
  [COUNTS.monsters, 'canavar'],
  [COUNTS.bosses, 'boss'],
];
