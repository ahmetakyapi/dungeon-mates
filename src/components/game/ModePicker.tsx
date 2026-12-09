'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { GAME_MODES, MODE_ORDER, DIFFICULTIES, POSTGAME_MODES, STORY_FLOORS, BOSS_RUSH_FLOORS, dailyKey, isArenaMode } from '../../../shared/types';
import type { CurseLoadout, GameModeId } from '../../../shared/types';
import { loadMeta, type MetaState } from '@/lib/meta-progression';
import { loadModeRecords, type ModeRecords } from '@/lib/mode-records';
import { formatRushTime } from '../../../shared/types';
import { CursePicker } from './CursePicker';
import { Button, Panel, Icon } from './ui';

type ModePickerProps = {
  value: GameModeId;
  /** Only the host (or a solo player) may change the mode; everyone else sees it. */
  canEdit: boolean;
  onChange: (mode: GameModeId) => void;
  /** Tighter variant for the class-select overlay. */
  compact?: boolean;
  className?: string;
  /** Lanetli Sefer'in lanetleri; verilmezse seçici görünmez. */
  curses?: CurseLoadout;
  onCursesChange?: (curses: CurseLoadout) => void;
};

/** The player's own record in a mode, from local storage ('' if none yet). */
function personalBest(meta: MetaState | null, mode: GameModeId, records: ModeRecords | null): string {
  if (!meta) return '';
  if (mode === 'horde') return records && records.hordeBestWaves > 0 ? `Rekorun: ${records.hordeBestWaves} dalga` : '';
  if (mode === 'timerush') return records && records.rushBestMs > 0 ? `Rekorun: ${formatRushTime(records.rushBestMs)}` : '';
  if (mode === 'endless') return meta.bestEndless > 0 ? `Rekorun: Derinlik ${meta.bestEndless}` : '';
  if (mode === 'bossrush') return meta.bestBossRush > 0 ? `Rekorun: ${meta.bestBossRush} boss` : '';
  if (mode === 'daily') {
    const today = meta.daily[dailyKey()];
    if (!today) return 'Bugün henüz denemedin';
    return today.outcome === 'victory' ? 'Bugünün seferini tamamladın' : `Bugünkü en iyin: Kat ${today.floors}`;
  }
  if (mode === 'weekly') return 'Mutatörler ve en iyi sonucun Mücadeleler panelinde';
  if (mode === 'abyss' || isArenaMode(mode)) return ''; // [training] [duel] rekor yok
  return meta.bestFloor > 0 ? `En iyi kat: ${Math.min(10, meta.bestFloor)}/10` : '';
}

/** Derin Zindan opens once Karanmir has fallen: a story win, or a full Boss Koşusu. */
function postgameOpen(meta: MetaState | null): boolean {
  if (!meta) return false;
  return (meta.victories > 0 && meta.bestFloor >= STORY_FLOORS) || meta.bestBossRush >= BOSS_RUSH_FLOORS.length;
}

/**
 * The game modes as a radio group — same shape and frame as DifficultyPicker, and like it
 * every word comes from shared/ (shared/modes.ts), so the picker can never
 * describe a rule the server does not run.
 */
export function ModePicker({ value, canEdit, onChange, compact = false, className = '', curses, onCursesChange }: ModePickerProps) {
  const active = GAME_MODES[value] ?? GAME_MODES.story;
  // localStorage is client-only: read it after mount.
  const [meta, setMeta] = useState<MetaState | null>(null);
  const [records, setRecords] = useState<ModeRecords | null>(null);
  useEffect(() => { setMeta(loadMeta()); setRecords(loadModeRecords()); }, []);
  const best = personalBest(meta, value, records);
  const postgame = postgameOpen(meta);

  return (
    <div className={`w-full ${className}`}>
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <p className="text-[15px] font-semibold text-[color:var(--gu-parch)]">Mod</p>
        {!canEdit && <p className="gu-label">Oda sahibi belirler</p>}
      </div>

      <div role="radiogroup" aria-label="Oyun modu" className="gu-seg gu-seg--wrap" data-cols={compact ? 2 : undefined} data-odd={MODE_ORDER.length % 2 ? '' : undefined}>
        {MODE_ORDER.map((id) => {
          const def = GAME_MODES[id];
          const selected = id === value;
          const locked = POSTGAME_MODES.has(id) && !postgame && !selected;
          return (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={!canEdit || locked}
              title={locked ? 'Karanmir\'i yenince açılır' : undefined}
              aria-label={locked ? `${def.name}, kilitli: Karanmir'i yenince açılır` : undefined}
              onClick={() => { if (canEdit && !selected && !locked) onChange(id); }}
              className="gu-seg-btn"
              style={{ ['--c' as string]: def.color, minHeight: compact ? 36 : undefined, opacity: locked ? 0.6 : undefined } as CSSProperties}
            >
              {/* [mode-lock] Kilit yazı değil ikon: "Derin Zindan · Kilitli" masaüstü ızgarasında iki satıra sıkışıyordu (neden title ve aria'da). */}
              {locked && <Icon name="lock" size={14} className="mr-1 inline-block align-[-2px]" />}
              {def.name}
            </button>
          );
        })}
      </div>

      <p className="gu-text mt-2.5 text-[color:var(--gu-parch)]" aria-live="polite">{active.description}</p>
      <p className="gu-label mt-1.5">
        {active.rules}
        {active.fixedDifficulty ? ` (${DIFFICULTIES[active.fixedDifficulty].name})` : ''}
      </p>
      {best && <p className="gu-label mt-1 text-[color:var(--gu-dim)]">{best}</p>}
      {value === 'cursed' && curses && onCursesChange && (
        <CursePicker value={curses} canEdit={canEdit} onChange={onCursesChange} />
      )}
    </div>
  );
}

type ModeBadgeProps = {
  value: GameModeId;
  canEdit: boolean;
  onChange: (mode: GameModeId) => void;
  curses?: CurseLoadout;
  onCursesChange?: (curses: CurseLoadout) => void;
};

/**
 * The run's mode as a button in the class-select header, beside the difficulty
 * badge: shows the mode, opens the picker in a panel that hangs under it. Solo has no lobby, so this is where a solo
 * player chooses.
 */
export function ModeBadge({ value, canEdit, onChange, curses, onCursesChange }: ModeBadgeProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const def = GAME_MODES[value] ?? GAME_MODES.story;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    const onDown = (e: PointerEvent) => {
      if (rootRef.current && e.target instanceof Node && !rootRef.current.contains(e.target)) setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <Button
        aria-expanded={open}
        aria-controls="mode-panel"
        className="gu-run-seg"
        style={{ ['--c' as string]: def.color } as CSSProperties}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="gu-run-ico"><Icon name="map" size={18} /></span>
        <span className="gu-run-txt"><span className="gu-run-k">Mod</span><span className="gu-run-v">{def.name}</span></span>
        <Icon name={open ? 'chevronUp' : 'chevronDown'} size={14} className="gu-run-chev" />
      </Button>
      {open && (
        <Panel
          id="mode-panel"
          className={`gu-pop absolute right-0 top-full z-40 mt-3 p-4 max-sm:left-0 max-sm:right-auto overflow-y-auto max-h-[calc(100dvh-7rem)] ${value === 'cursed' ? 'w-[min(36rem,calc(100vw-1.75rem))]' : 'w-[min(26rem,calc(100vw-1.75rem))]'}`}
        >
          <ModePicker compact value={value} canEdit={canEdit} onChange={onChange} curses={curses} onCursesChange={onCursesChange} />
        </Panel>
      )}
    </div>
  );
}
