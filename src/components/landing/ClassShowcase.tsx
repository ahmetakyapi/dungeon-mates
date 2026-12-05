'use client';

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import * as shared from '../../../shared/types';
import { CLASS_ROLES, CLASS_STATS, TALENT_BRANCH_NAMES, TILE_SIZE, type TileType } from '../../../shared/types';
import { formatStat } from '@/lib/format';
import { SpriteCanvas, sharedSprites } from './SpriteCanvas';
import { ClassPortrait } from './ClassPortrait';
import { HD, INK, blitLayer, drawTorch, paintTiles, watchArt } from './scene/kit';

/*
 * The party, one hero at a time.
 *
 * The roster is whatever shared/classes.ts holds: the list, labels, roles,
 * colours, numbers and talent branches are all read from there, so a class
 * added to the game shows up here without touching this file. The only copy
 * kept locally is one sentence and the signature ability per class, and both
 * are optional. A class whose sprite is not drawn yet gets a silhouette.
 */

type ClassKey = keyof typeof CLASS_STATS;

/*
 * The game's class module is growing an ordered list and a skill sheet
 * (CLASS_ORDER, CLASS_SKILLS). They are looked up by name at runtime rather
 * than imported, so this file works whether or not they exist yet, and picks
 * them up the moment they do.
 */
type Skill = { name: string; description: string };
type SkillSheet = { tagline?: string; ability?: Skill; secondary?: Skill; ultimate?: Skill; passive?: Skill };
const extras: Record<string, unknown> = { ...shared };

const isKey = (k: unknown): k is ClassKey => typeof k === 'string' && k in CLASS_STATS;
const ordered = Array.isArray(extras.CLASS_ORDER) ? extras.CLASS_ORDER.filter(isKey) : [];
const CLASS_KEYS: ClassKey[] = [...ordered, ...(Object.keys(CLASS_STATS) as ClassKey[]).filter((k) => !ordered.includes(k))];

const SKILLS: Record<string, SkillSheet | undefined> =
  typeof extras.CLASS_SKILLS === 'object' && extras.CLASS_SKILLS !== null
    ? (extras.CLASS_SKILLS as Record<string, SkillSheet | undefined>)
    : {};

/** Used only until the game's own skill sheet covers a class. */
const FALLBACK: Record<string, SkillSheet | undefined> = {
  warrior: {
    tagline: 'Düşmanı üstüne çeker, arkadakilere vuracak zaman kazandırır. İlk iniş için en affedici sınıf.',
    ability: { name: 'Kalkan Duvarı', description: 'Dört saniye boyunca aldığı hasar yüzde 70 azalır.' },
  },
  mage: {
    tagline: 'Canı azdır ama kalabalığı tek başına eritir. Önünde biri durursa en çok hasarı o verir.',
    ability: { name: 'Buz Fırtınası', description: 'Çevresindeki düşmanlara hasar verir ve onları yavaşlatır.' },
  },
  archer: {
    tagline: 'En hızlı sınıf. Uzaktan vurur, yeri daralınca koşarak açılır.',
    ability: { name: 'Ok Yağmuru', description: 'Yelpaze şeklinde beş ok birden fırlatır.' },
  },
  healer: {
    tagline: 'Takımı ayakta tutan kişi. Dört kişilik inişlerde farkı en çok o yaratır.',
    ability: { name: 'Şifa Dalgası', description: 'Yakınındaki bütün takım arkadaşlarını iyileştirir.' },
  },
};

const sheetFor = (key: string): SkillSheet => SKILLS[key] ?? FALLBACK[key] ?? {};

const STATS = [
  ['Can', 'maxHp'], ['Mana', 'maxMana'], ['Saldırı', 'attack'],
  ['Savunma', 'defense'], ['Hız', 'speed'], ['Menzil', 'attackRange'],
] as const;
type StatKey = (typeof STATS)[number][1];

/** Bars are relative to the best class in each stat, so they compare at a glance. */
const MAX = Object.fromEntries(
  STATS.map(([, k]) => [k, Math.max(...CLASS_KEYS.map((c) => CLASS_STATS[c][k]))]),
) as Record<StatKey, number>;

const STAGE_COLS = 4;
const STAGE_ROWS = 3;

/** A small lit alcove for the hero to stand in; repainted only when a texture arrives. */
function Stage() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const W = STAGE_COLS * TILE_SIZE;
    const H = STAGE_ROWS * TILE_SIZE;
    canvas.width = W * HD;
    canvas.height = H * HD;
    const tiles: TileType[][] = Array.from({ length: STAGE_ROWS }, (_, y) =>
      Array.from({ length: STAGE_COLS }, () => (y === 0 ? 'wall' : 'floor') as TileType));
    const sprites = sharedSprites();
    let layer: HTMLCanvasElement | undefined;
    const paint = () => {
      layer = paintTiles(sprites, tiles, 2, layer);
      ctx.setTransform(HD, 0, 0, HD, 0, 0);
      blitLayer(ctx, layer);
      // A flat dusk rather than banded light: at this magnification the bands turn to noise.
      ctx.globalAlpha = 0.1;
      ctx.fillStyle = INK;
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 1;
      drawTorch(ctx, sprites, 8, 3, 0, 0);
      drawTorch(ctx, sprites, (STAGE_COLS - 1) * TILE_SIZE + 8, 3, 1, 1);
    };
    paint();
    return watchArt(paint);
  }, []);
  return <canvas ref={ref} aria-hidden className="lp-class-room lp-hd" />;
}

export function ClassShowcase() {
  const [active, setActive] = useState<ClassKey>(CLASS_KEYS[0]);
  const tabs = useRef<Array<HTMLButtonElement | null>>([]);
  const s = CLASS_STATS[active];
  const sheet = sheetFor(active);
  const branches = TALENT_BRANCH_NAMES[active] ? Object.values(TALENT_BRANCH_NAMES[active]) : [];

  const onKey = (e: KeyboardEvent, i: number) => {
    const step = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = (i + step + CLASS_KEYS.length) % CLASS_KEYS.length;
    setActive(CLASS_KEYS[next]);
    tabs.current[next]?.focus();
  };

  return (
    <div className="lp-classes" style={{ ['--cls' as string]: s.color }}>
      <div className="lp-class-left">
        <div className="lp-class-stage lp-px">
          <Stage />
          <SpriteCanvas
            key={active} kind="player" type={active} color={s.color} attackEvery={14} heroBox="full"
            className="lp-class-hero"
          />
        </div>

        <div className="lp-roster" role="tablist" aria-label="Sınıflar" style={{ ['--cols' as string]: CLASS_KEYS.length <= 4 ? 2 : 3 }}>
          {CLASS_KEYS.map((key, i) => {
            const c = CLASS_STATS[key];
            const on = key === active;
            return (
              <button
                key={key}
                ref={(el) => { tabs.current[i] = el; }}
                type="button" role="tab" id={`cls-tab-${key}`}
                aria-selected={on} aria-controls="cls-panel" tabIndex={on ? 0 : -1}
                className="lp-roster-item"
                style={{ ['--cls' as string]: c.color }}
                onClick={() => setActive(key)}
                onKeyDown={(e) => onKey(e, i)}
              >
                <SpriteCanvas kind="player" type={key} color={c.color} scale={2} facing="left" moving={on} />
                <span className="lp-roster-text">
                  <span className="lp-roster-name">{c.label}</span>
                  <span className="lp-roster-role">{CLASS_ROLES[key] ?? ''}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="lp-class-sheet" role="tabpanel" id="cls-panel" aria-labelledby={`cls-tab-${active}`}>
        <div className="lp-class-head">
          <div>
            <p className="lp-class-role">{CLASS_ROLES[active] ?? ''}</p>
            <h3 className="lp-display lp-class-name">{s.label}</h3>
            {sheet.tagline && <p className="lp-class-line">{sheet.tagline}</p>}
          </div>
          <ClassPortrait key={active} cls={active} height={144} className="lp-class-face" />
        </div>

        {(sheet.ability || sheet.secondary || sheet.ultimate) && (
          <ul className="lp-abilities">
            {sheet.ability && (
              <li><span className="lp-key">E</span><p><strong>{sheet.ability.name}</strong>{sheet.ability.description}</p></li>
            )}
            {sheet.secondary && (
              <li><span className="lp-key">C</span><p><strong>{sheet.secondary.name}</strong>{sheet.secondary.description}</p></li>
            )}
            {sheet.ultimate && (
              <li><span className="lp-key">F</span><p><strong>{sheet.ultimate.name}</strong>{sheet.ultimate.description}</p></li>
            )}
            {sheet.passive && (
              <li><span className="lp-key" aria-label="Pasif">✦</span><p><strong>{sheet.passive.name}</strong>{sheet.passive.description}</p></li>
            )}
          </ul>
        )}

        <dl className="lp-stats">
          {STATS.map(([label, k]) => (
            <div key={k}>
              <dt>{label}</dt>
              <dd>{formatStat(s[k])}</dd>
              <span className="lp-stat-bar" aria-hidden>
                <span style={{ transform: `scaleX(${s[k] / MAX[k]})` }} />
              </span>
            </div>
          ))}
        </dl>

        {branches.length > 0 && (
          <ul className="lp-branches" aria-label="Yetenek dalları">
            {branches.map((b) => (
              <li key={b.name}><strong>{b.name}</strong>{b.description}</li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export const CLASS_COUNT = CLASS_KEYS.length;
export const PARTY_PREVIEW = CLASS_KEYS.slice(0, 4);
