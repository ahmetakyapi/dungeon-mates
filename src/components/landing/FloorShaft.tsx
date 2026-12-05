'use client';

import { ACTS, BOSS_LORE, FLOOR_LORE, MONSTER_STATS, floorTheme, type MonsterType } from '../../../shared/types';
import { FloorStrip } from './TileStrips';
import { SpriteCanvas } from './SpriteCanvas';

/*
 * The ten floors as a vertical shaft, grouped by act.
 *
 * A dungeon is a descent, so the floors stack the way they are played: one
 * under the other, each in its own stone (the strip is the game's real tiles
 * in that floor's palette). The act a floor belongs to stays pinned beside it
 * with plain `position: sticky`; nothing here listens to scroll.
 *
 * Names, lore, acts and bosses all come from shared/lore.ts.
 */

/** The landing's depth scale: every floor is 24 metres further down. */
const METERS_PER_FLOOR = 24;

/** The lore keeps plain ASCII quotes; in running text they read better curled. */
const curly = (text: string) => text.replace(/"([^"]*)"/g, '“$1”');

const BOSS_BY_FLOOR = new Map<number, MonsterType>(
  Object.entries(BOSS_LORE)
    .filter(([type]) => type in MONSTER_STATS)
    .map(([type, lore]) => [lore.floor, type as MonsterType]),
);

/** The line a boss actually says, without the stage direction around it. */
function bossLine(type: MonsterType): string | null {
  const said = BOSS_LORE[type]?.intro.find((l) => l.startsWith('"'));
  return said ? curly(said) : null;
}

export function FloorShaft() {
  return (
    <div className="lp-shaft">
      {ACTS.map((act) => (
        <section key={act.id} className="lp-act" aria-label={`${act.roman}: ${act.name}`}>
          <header className="lp-act-head">
            <p className="lp-act-roman">{act.roman}</p>
            <h3 className="lp-display">{act.name}</h3>
            <p className="lp-act-q">{act.question}</p>
            <p className="lp-act-range">
              Kat {act.floors[0]}–{act.floors[act.floors.length - 1]}
            </p>
          </header>

          <ol className="lp-floors" start={act.floors[0]}>
            {act.floors.map((f) => {
              const theme = floorTheme(f);
              const lore = FLOOR_LORE[f];
              const boss = BOSS_BY_FLOOR.get(f);
              const line = boss ? bossLine(boss) : null;
              return (
                <li
                  key={f}
                  className="lp-floor lp-px"
                  style={{
                    ['--tone' as string]: theme.accent,
                    ['--light' as string]: theme.light,
                    ['--stone' as string]: theme.wall[1],
                    ['--stone-lo' as string]: theme.mortar,
                  }}
                >
                  <div className="lp-floor-view">
                    <FloorStrip floor={f} />
                    {boss && (
                      <SpriteCanvas
                        kind="monster" type={boss} color={MONSTER_STATS[boss].color} facing="left" moving={false}
                        className="lp-floor-boss"
                      />
                    )}
                  </div>
                  <div className="lp-floor-body">
                    <span className="lp-floor-num lp-display" aria-hidden>{f}</span>
                    <div className="lp-floor-text">
                      <h4>{theme.name}</h4>
                      {lore && <p>{curly(lore.lore)}</p>}
                      {boss && (
                        <p className="lp-floor-bossline">
                          <strong>{BOSS_LORE[boss].name}</strong>
                          {line ?? BOSS_LORE[boss].title}
                        </p>
                      )}
                    </div>
                    <span className="lp-floor-depth">−{f * METERS_PER_FLOOR} m</span>
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      ))}
    </div>
  );
}
