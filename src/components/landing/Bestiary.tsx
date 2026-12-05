'use client';

import {
  ATTACK_PROFILES, bossLore, MONSTER_STATS, TELEGRAPH_CIRCLE, TELEGRAPH_CONE, TELEGRAPH_LINE,
  floorTheme, isBossType, monsterDisplay, type MonsterType,
} from '../../../shared/types';
import { SpriteCanvas } from './SpriteCanvas';

/*
 * Everything that lives down there, read straight out of shared/monsters.ts.
 *
 * The grid is the MONSTER_STATS table, weakest first, so a monster added to
 * the game appears here on its own. What each one is tagged with is the shape
 * of its attack telegraph (shared/combat.ts), because that is the thing a
 * player actually has to learn about it.
 *
 * The figures are the game's painted illustrations, drawn by its own renderer
 * and given the room to be looked at: each stands whole in its pen, sized by
 * its height (bigger monsters stand taller, within reason) and breathing.
 */

const TYPES = Object.keys(MONSTER_STATS) as MonsterType[];

export const MONSTERS = TYPES
  .filter((t) => !isBossType(t))
  .sort((a, b) => MONSTER_STATS[a].hp - MONSTER_STATS[b].hp);

export const BOSSES = TYPES
  .filter(isBossType)
  .sort((a, b) => (bossLore(a)?.floor ?? 99) - (bossLore(b)?.floor ?? 99));

/** Figure height in CSS pixels: the game's relative sizes, compressed so the smallest still reads. */
const figureFor = (type: MonsterType) => Math.round(92 + Math.min(1, (MONSTER_STATS[type].size - 0.5) / 0.8) * 40);

type Shape = 'none' | 'cone' | 'circle' | 'line';

function attackShape(type: MonsterType): { shape: Shape; label: string } {
  switch (ATTACK_PROFILES[type]?.telegraph) {
    case TELEGRAPH_CONE: return { shape: 'cone', label: 'Önüne Doğru Vurur' };
    case TELEGRAPH_CIRCLE: return { shape: 'circle', label: 'Çevresine Vurur' };
    case TELEGRAPH_LINE: return { shape: 'line', label: 'Uzaktan Ateş Eder' };
    default: return { shape: 'none', label: 'Uyarı Vermeden Vurur' };
  }
}

/** The danger area, as the tiny glyph it is on the floor. */
function ShapeGlyph({ shape }: { shape: Shape }) {
  return (
    <svg className="lp-shape" viewBox="0 0 16 16" aria-hidden>
      {shape === 'cone' && <path d="M2 8 L14 2 L14 14 Z" />}
      {shape === 'circle' && <circle cx="8" cy="8" r="6" />}
      {shape === 'line' && <rect x="1" y="6" width="14" height="4" />}
      {shape === 'none' && <path d="M3 3 L13 13 M13 3 L3 13" fill="none" strokeWidth="2.5" />}
    </svg>
  );
}

export function MonsterGrid() {
  return (
    <ul className="lp-beasts">
      {MONSTERS.map((type) => {
        const stats = MONSTER_STATS[type];
        const { shape, label } = attackShape(type);
        return (
          <li key={type} className="lp-beast" style={{ ['--tone' as string]: stats.color }}>
            <div className="lp-beast-pen">
              <SpriteCanvas kind="monster" type={type} color={stats.color} facing="left" figure={figureFor(type)} moving={false} />
            </div>
            <h3>{monsterDisplay(type).name}</h3>
            <p className="lp-beast-shape" data-shape={shape}><ShapeGlyph shape={shape} />{label}</p>
            <dl className="lp-beast-stats">
              <div><dt>Can</dt><dd>{stats.hp}</dd></div>
              <div><dt>Saldırı</dt><dd>{stats.attack}</dd></div>
            </dl>
          </li>
        );
      })}
    </ul>
  );
}

export function BossLineup() {
  return (
    <ul className="lp-bosses">
      {BOSSES.map((type) => {
        const lore = bossLore(type);
        const stats = MONSTER_STATS[type];
        const theme = floorTheme(lore?.floor ?? 1);
        return (
          <li
            key={type}
            className="lp-boss"
            style={{
              ['--tone' as string]: theme.accent,
              ['--stone' as string]: theme.wall[0],
              ['--light' as string]: theme.light,
            }}
          >
            <div className="lp-boss-pen">
              <SpriteCanvas kind="monster" type={type} color={stats.color} facing="left" figure={200} moving={false} />
            </div>
            {lore && <p className="lp-boss-floor">Kat {lore.floor}</p>}
            <h4>{lore?.name ?? monsterDisplay(type).name}</h4>
            {lore && <p className="lp-boss-title">{lore.title}</p>}
            <dl className="lp-beast-stats">
              <div><dt>Can</dt><dd>{stats.hp}</dd></div>
              <div><dt>Saldırı</dt><dd>{stats.attack}</dd></div>
            </dl>
          </li>
        );
      })}
    </ul>
  );
}
