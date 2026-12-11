'use client';

import { useState, useCallback, useRef, useEffect, useMemo, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode, type RefObject } from 'react';
import { ClassPortrait } from '@/components/landing/ClassPortrait';
import { formatStat } from '@/lib/format';
import { loadCosmetic, saveCosmetic } from '@/lib/cosmetic-store';
import { useChallenges } from '@/lib/challenge-store';
import {
  CLASS_LINKS,
  CLASS_TECHS,
  CLASS_ORDER,
  CLASS_ROLES,
  CLASS_PLAYSTYLE,
  CLASS_LORE,
  CLASS_SKILLS,
  CLASS_STATS,
  finisherFor,
  type PlayerClass,
  type PlayerState,
  CLASS_COSMETICS,
  COSMETICS,
  cosmeticIndex,
  cosmeticRequirement,
  cosmeticUnlocked,
  type ChallengeState,
  type CosmeticId, ULTIMATE_UNLOCK_LEVEL } from '../../../shared/types';
import { Bar, Button, Chip, KeyHint, Panel, Icon, Screen, SkillIcon, CLASS_ICON, iconForEmoji, type IconName } from './ui';
import { keyLabel } from '@/game/input/keybindings';
import { useKeyBindings } from '@/hooks/useKeyBinding';
import { classSkillIcon, type SkillIconName } from '@/game/ui/skillIcons';

const COUNTDOWN_SECONDS = 15;
/**
 * Hover intent (ms): the detail panel follows the pointer only after it rests
 * on a card this long, and goes back to the pick this long after it leaves.
 * Sweeping across the roster used to swap the whole panel on every card.
 * Click and keyboard focus switch at once.
 */
const HOVER_INTENT_MS = 180;

// The roster, its order and every skill text come from shared/classes.ts — a
// new class shows up here by being added there, not by editing this file.
const CLASSES = CLASS_ORDER;

/** Level at which the ultimate unlocks (server: ULTIMATE_UNLOCK_LEVEL). */
const ULTIMATE_LEVEL = ULTIMATE_UNLOCK_LEVEL;

/**
 * The most forgiving class for a first run (highest health and defence). This
 * badge said "Popüler", a claim with no play data behind it.
 */
const BEGINNER_CLASS: PlayerClass = 'warrior';

/** Stat rows, in the landing's wording. Bars compare against the best class. */
const STAT_ROWS = [
  { label: 'Can', key: 'maxHp', color: '#e5484d' },
  { label: 'Saldırı', key: 'attack', color: '#ff8a3d' },
  { label: 'Savunma', key: 'defense', color: '#4a90e8' },
  { label: 'Hız', key: 'speed', color: '#6cc47a' },
  { label: 'Menzil', key: 'attackRange', color: '#c9a0ff' },
] as const;
const STAT_MAX = Object.fromEntries(
  STAT_ROWS.map(({ key }) => [key, Math.max(...Object.values(CLASS_STATS).map((c) => c[key]))]),
) as Record<(typeof STAT_ROWS)[number]['key'], number>;

/**
 * One stat in the band: label and number on top, a segmented bar against the
 * best class below. While another class is previewed over the picked one, the
 * difference to the pick sits beside the number. The bar stays mounted across
 * classes, so its fill slides from the old value to the new one.
 */
function StatCell({ label, value, max, color, delta }: { label: string; value: number; max: number; color: string; delta: number | null }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[14px] text-[color:var(--gu-dim)]">{label}</span>
        <span className="flex items-baseline gap-1.5">
          {delta !== null && delta !== 0 && (
            <span className="gu-num text-[13px] font-semibold" style={{ color: delta > 0 ? 'var(--gu-good)' : 'var(--gu-danger-hi)' }}>
              {delta > 0 ? '+' : '−'}{formatStat(Math.abs(Math.round(delta * 10) / 10))}
            </span>
          )}
          <span className="gu-num text-[15px] font-semibold">{formatStat(value)}</span>
        </span>
      </div>
      <Bar value={value} max={max} color={color} height={10} ticks label={label} />
    </div>
  );
}

/**
 * Desktop: the skill grid gets what is left of the panel's height. Each row's
 * description is clamped to the lines that row has room for (`--lines`); a
 * clamped row is focusable and shows its whole text in a card over its
 * neighbours on hover / focus (CSS, `[data-clip]`). Measured with every clamp
 * lifted first, so a taller window gives the lines back. Below lg the CSS
 * clamp does not apply and nothing is marked clipped.
 */
function useSkillClamp(ref: RefObject<HTMLUListElement | null>) {
  useEffect(() => {
    const list = ref.current;
    if (!list || typeof ResizeObserver === 'undefined') return;
    const fit = () => {
      const rows = Array.from(list.children) as HTMLElement[];
      const texts = rows.map((r) => r.querySelector<HTMLElement>('[data-clamp]'));
      for (const t of texts) t?.style.setProperty('--lines', '99');
      // Room for the text: from its top to the bottom of its row (fractional
      // rects; integer clientHeight rounding used to drop a line).
      const room = rows.map((r, i) => {
        const t = texts[i];
        return t ? r.getBoundingClientRect().bottom - t.getBoundingClientRect().top : 0;
      });
      const lines = room.map(() => 1);
      let lh = 21;
      rows.forEach((_, i) => {
        const text = texts[i];
        if (!text) return;
        lh = parseFloat(getComputedStyle(text).lineHeight) || 21;
        lines[i] = Math.max(1, Math.floor((room[i] + 2) / lh));
        text.style.setProperty('--lines', String(lines[i]));
      });
      // Clamped rows shrink to their lines, which can leave room at the bottom:
      // hand it back a line at a time to a grid row that is still clipped.
      const isClipped = (t: HTMLElement | null) => !!t && t.scrollHeight > t.clientHeight + 1;
      const fits = () => {
        const last = rows[rows.length - 1];
        return !last || last.getBoundingClientRect().bottom <= list.getBoundingClientRect().bottom + 0.5;
      };
      for (let pass = 0; pass < 8; pass++) {
        const i = texts.findIndex(isClipped);
        if (i < 0 || list.getBoundingClientRect().bottom - rows[rows.length - 1].getBoundingClientRect().bottom < lh - 1) break;
        // Both cells of that grid row (same top), so the row grows once.
        const top = rows[i].offsetTop;
        const pair = rows.flatMap((r, k) => (r.offsetTop === top && isClipped(texts[k]) ? [k] : []));
        for (const k of pair) texts[k]?.style.setProperty('--lines', String(++lines[k]));
        if (!fits()) {
          for (const k of pair) texts[k]?.style.setProperty('--lines', String(--lines[k]));
          break;
        }
      }
      rows.forEach((row, i) => {
        const text = texts[i];
        const clipped = !!text && text.scrollHeight > text.clientHeight + 1;
        row.toggleAttribute('data-clip', clipped);
        if (clipped) row.setAttribute('tabindex', '0');
        else row.removeAttribute('tabindex');
      });
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(list);
    return () => ro.disconnect();
  }, [ref]);
}

/** The class's skills (remounted per class, so it measures afresh). */
function SkillList({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLUListElement>(null);
  useSkillClamp(ref);
  return <ul ref={ref} className="gu-cs-swap gu-cs-skills">{children}</ul>;
}

/** One skill: icon, name (+ key or tag), description (see `useSkillClamp`). */
function SkillRow({ icon, skill, keyLabel, tag, name, color, up, children }: { icon?: IconName; /** Vector skill icon, as on the ability bar. */ skill?: SkillIconName; keyLabel?: string; /** For a skill with no key (the passive). */ tag?: string; name: string; color: string; /** Last row: the full-text card opens upwards. */ up?: boolean; children: ReactNode }) {
  const head = (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[15px] font-semibold leading-tight" style={{ color }}>
      {name}
      {keyLabel && <KeyHint>{keyLabel}</KeyHint>}
      {tag && <span className="text-[13px] font-medium text-[color:var(--gu-mute)]">{tag}</span>}
    </p>
  );
  const avatar = (
    <span className="gu-avatar gu-cs-skill-icon" style={{ ['--c' as string]: color } as CSSProperties}>
      {skill ? <SkillIcon name={skill} size={26} /> : <Icon name={icon ?? 'spark'} size={20} />}
    </span>
  );
  return (
    <li className="gu-cs-skill" data-up={up ? '' : undefined}>
      {avatar}
      <div className="min-w-0 flex-1">
        {head}
        <p className="gu-cs-skill-text" data-clamp="">{children}</p>
      </div>
      {/* The whole text, for a clamped row (shown by CSS on hover / focus). */}
      <div className="gu-cs-skill-full" aria-hidden>
        {avatar}
        <div className="min-w-0 flex-1">
          {head}
          <p className="gu-cs-skill-text">{children}</p>
        </div>
      </div>
    </li>
  );
}

// ─── LOOK PICKER ──────────────────────────────────────────

/**
 * The class's looks (`shared/cosmetics.ts`): a small portrait of each, the
 * name, and for a locked one the condition that opens it. Unlocks are local
 * (rank and achievements in the challenge store). Hovering or focusing a look
 * previews a locked one on the class's big tile (no hover preview).
 */
function LookPicker({ cls, value, preview, progress, disabled, onPick, onPreview }: {
  cls: PlayerClass; value: CosmeticId; preview: CosmeticId | null; progress: ChallengeState | null; disabled: boolean;
  onPick: (id: CosmeticId) => void; onPreview: (id: CosmeticId | null) => void;
}) {
  const color = CLASS_STATS[cls].color;
  const current = COSMETICS[preview ?? value];
  const previewLocked = preview !== null && !cosmeticUnlocked(progress, preview);
  return (
    <div className="flex flex-col gap-2">
      <p className="flex flex-wrap items-baseline gap-x-2 text-[15px] font-semibold text-[color:var(--gu-parch)]">
        Görünüm
        <span className="text-[14px] font-medium" style={{ color }}>{current.name}</span>
        {previewLocked && <span className="text-[13px] font-medium text-[color:var(--gu-dim)]">Önizleme, kilitli</span>}
      </p>
      <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label={`${CLASS_STATS[cls].label} görünümü`}>
        {CLASS_COSMETICS[cls].map((id, i) => {
          const def = COSMETICS[id];
          const open = cosmeticUnlocked(progress, id);
          const on = id === value;
          return (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={open ? def.name : `${def.name}, kilitli: ${cosmeticRequirement(id)}`}
              title={open ? def.name : cosmeticRequirement(id)}
              // Locked looks stay focusable (aria-disabled) so they can be previewed.
              disabled={disabled}
              aria-disabled={!open || undefined}
              // No hover preview: a locked look is previewed by clicking it (or keyboard focus).
              onClick={() => { if (open) onPick(id); else onPreview(id); }}
              onFocus={(e) => { if (e.currentTarget.matches(':focus-visible')) onPreview(id); }}
              onBlur={() => onPreview(null)}
              className="gu-panel gu-cs-look flex flex-col items-center gap-1 px-1.5 pb-2 pt-1.5 text-center"
              data-tone="class"
              data-flat={on ? undefined : ''}
              data-locked={open ? undefined : ''}
              style={{ ['--c' as string]: on ? color : 'rgba(239, 230, 214, 0.14)' } as CSSProperties}
            >
              <span className="gu-cs-look-portrait">
                <ClassPortrait cls={cls} height={64} skin={i} still greetOnMount={false} />
                {!open && <span className="gu-cs-look-lock"><Icon name="lock" size={16} /></span>}
              </span>
              <span className="flex items-center gap-1.5 text-[13px] font-semibold leading-tight" style={{ color: on ? color : 'var(--gu-parch)' }}>
                <span aria-hidden className="inline-block h-2.5 w-2.5 flex-none rounded-full" style={{ background: def.swatch, boxShadow: '0 0 0 1px rgba(0,0,0,0.6)' }} />
                {def.name}
              </span>
              {!open && <span className="text-[12.5px] leading-tight text-[color:var(--gu-dim)]">{cosmeticRequirement(id)}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ─── CLASS TILE ───────────────────────────────────────────
type ClassTileProps = {
  /** Place in the roster: staggers the cards' entrance. */
  index: number;
  cls: PlayerClass;
  isSelected: boolean;
  isShown: boolean;
  locked: boolean;
  /** Teammates who picked this class. */
  takenBy: string[];
  /** Look index in the class (portrait). */
  skin: number;
  onSelect: (cls: PlayerClass) => void;
  /** `now`: keyboard focus previews at once; the pointer waits (hover intent). */
  onHover: (cls: PlayerClass | null, now?: boolean) => void;
};

/** One class in the roster: portrait, name, role. The detail lives beside it. */
function ClassTile({ cls, index, isSelected, isShown, locked, takenBy, skin, onSelect, onHover }: ClassTileProps) {
  const stats = CLASS_STATS[cls];
  return (
    <button
      type="button"
      className="gu-panel gu-card gu-cs-tile items-center px-2 pb-2.5 pt-3 text-center"
      data-tone="class"
      data-flat={isSelected ? undefined : ''}
      data-sel={isSelected ? '' : undefined}
      data-shown={isShown ? '' : undefined}
      style={{
        ['--c' as string]: isSelected || isShown ? stats.color : 'rgba(239, 230, 214, 0.14)',
        ['--k' as string]: stats.color,
        ['--i' as string]: index,
        background: isSelected ? `linear-gradient(180deg, color-mix(in srgb, ${stats.color} 16%, #1d1819), #110f12 70%)` : undefined,
      } as CSSProperties}
      onClick={() => onSelect(cls)}
      // The pointer never swaps the detail panel (owner, 8 Ara 2026: "üstüne gelince
      // karakter değişmesin"): only a click, or keyboard focus, shows a class.
      onFocus={(e) => { if (e.currentTarget.matches(':focus-visible')) onHover(cls, true); }}
      onBlur={() => onHover(null)}
      disabled={locked && !isSelected}
      aria-pressed={isSelected}
    >
      {/* Portrait slot: one replaceable element, nothing layered on top of it. */}
      <span className="gu-cs-tile-emblem" aria-hidden><Icon name={CLASS_ICON[cls]} size={16} /></span>
      <span className="gu-cs-portrait">
        <ClassPortrait cls={cls} height={96} className="dm-cs-portrait" greet={isSelected || isShown} greetOnMount={false} skin={skin} />
      </span>
      <span className="gu-name mt-2 block text-[21px] sm:text-[23px]" style={{ color: isSelected || isShown ? stats.color : undefined }}>{stats.label}</span>
      <span className="gu-cs-tile-role mt-1">
        <span>{CLASS_ROLES[cls]}</span>
        <span className="gu-cs-tile-style">{CLASS_PLAYSTYLE[cls]}</span>
      </span>
      {isSelected && (
        <span className="gu-chip absolute left-1.5 top-1.5" data-solid="" style={{ ['--c' as string]: stats.color } as CSSProperties}>
          <Icon name="check" size={16} />Seçildi
        </span>
      )}
      {takenBy.length > 0 && (
        // [cs-taken] Köşede küçük çip: kartın akışında ek satır masaüstünün sabit kart boyunda kesiliyordu (tam liste üstteki takım çiplerinde).
        <span className="gu-cs-taken" data-below={isSelected ? '' : undefined}>{takenBy.join(', ')} seçti</span>
      )}
    </button>
  );
}

type ClassSelectProps = {
  players: Record<string, PlayerState>;
  localPlayerId: string;
  /** `cosmetic`: the look chosen for that class (validated by the server). */
  onSelectClass: (playerClass: PlayerClass, cosmetic?: CosmeticId) => void;
  onReady: () => void;
  isSolo?: boolean;
  /** Run settings shown beside the title (difficulty, mode). */
  headerSlot?: ReactNode;
  /** [duel-team-cs] Düello takım şeridi, ekibin satırında; `locked` "Hazırım"dan sonra. */
  teamSlot?: (locked: boolean) => ReactNode;
};

const EMPTY: string[] = [];

export function ClassSelect({
  players,
  localPlayerId,
  onSelectClass,
  onReady,
  isSolo = false,
  headerSlot,
  teamSlot,
}: ClassSelectProps) {
  const binds = useKeyBindings();
  const [selected, setSelected] = useState<PlayerClass | null>(null);
  const [isReady, setIsReady] = useState(false);
  /** Class previewed in the detail panel (pointer after hover intent, or focus). */
  const [hoveredClass, setHoveredClass] = useState<PlayerClass | null>(null);
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const previewClass = useCallback((cls: PlayerClass | null, now = false) => {
    if (hoverTimer.current) clearTimeout(hoverTimer.current);
    hoverTimer.current = null;
    if (now) setHoveredClass(cls);
    else hoverTimer.current = setTimeout(() => setHoveredClass(cls), HOVER_INTENT_MS);
  }, []);
  useEffect(() => () => { if (hoverTimer.current) clearTimeout(hoverTimer.current); }, []);
  // The pointer moving from a card into the detail panel (to pick one of that
  // class's looks) keeps the preview; leaving the panel goes back to the pick.
  const holdPreview = useCallback(() => {
    if (hoverTimer.current) clearTimeout(hoverTimer.current);
    hoverTimer.current = null;
  }, []);
  const [countdown, setCountdown] = useState(COUNTDOWN_SECONDS);
  const countdownRef = useRef<ReturnType<typeof setInterval> | null>(null);
  // The ready bar is sticky. Its fade is drawn only while it is actually stuck
  // over content: without one, card stats and the team hint showed through the
  // button; with one all the time, the fade sat on the vignette as a lighter
  // band whenever the page fitted the screen.
  const readyEndRef = useRef<HTMLDivElement>(null);
  const [readyStuck, setReadyStuck] = useState(false);
  // Chosen look per class, remembered locally; locked ones fall back to the default.
  const progress = useChallenges();
  const [looks, setLooks] = useState<Partial<Record<PlayerClass, CosmeticId>>>({});
  useEffect(() => {
    const next: Partial<Record<PlayerClass, CosmeticId>> = {};
    for (const c of CLASS_ORDER) next[c] = loadCosmetic(c, progress);
    setLooks(next);
  }, [progress]);
  const lookOf = useCallback((c: PlayerClass): CosmeticId => looks[c] ?? CLASS_COSMETICS[c][0], [looks]);
  /** Look under the cursor / focus in the picker: shown on that class's tile, never sent. */
  const [previewLook, setPreviewLook] = useState<CosmeticId | null>(null);
  useEffect(() => {
    const end = readyEndRef.current;
    if (!end || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([entry]) => setReadyStuck(!entry.isIntersecting));
    io.observe(end);
    return () => io.disconnect();
  }, []);

  // Countdown timer — multiplayer only. It keeps a room from waiting forever on
  // one undecided player; alone there is nobody to wait for, and solo players
  // were being started as a Warrior while still reading the cards.
  useEffect(() => {
    if (isSolo) return;
    countdownRef.current = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          if (countdownRef.current) clearInterval(countdownRef.current);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => {
      if (countdownRef.current) clearInterval(countdownRef.current);
    };
  }, [isSolo]);

  // Auto-ready when countdown reaches 0
  useEffect(() => {
    if (isSolo) return;
    if (countdown === 0 && !isReady) {
      // [unique-class] Nothing picked when the clock runs out: a random class nobody holds.
      if (!selected) {
        const free = CLASS_ORDER.filter((c) => !takenRef.current[c]);
        const pick = free[Math.floor(Math.random() * free.length)] ?? CLASS_ORDER[0];
        onSelectClass(pick, lookOf(pick));
        setSelected(pick);
      }
      setIsReady(true);
      onReady();
    }
  }, [isSolo, countdown, isReady, selected, onSelectClass, onReady, lookOf]);

  const handleSelect = useCallback(
    (cls: PlayerClass) => {
      if (isReady || takenRef.current[cls]) return;
      setSelected(cls);
      previewClass(cls, true);
      onSelectClass(cls, lookOf(cls));
    },
    [isReady, onSelectClass, lookOf, previewClass],
  );

  const handlePickLook = useCallback(
    (cls: PlayerClass, id: CosmeticId) => {
      if (isReady || takenRef.current[cls]) return;
      saveCosmetic(cls, id);
      setLooks((prev) => ({ ...prev, [cls]: id }));
      // Picking a look also picks the class, so the choice is never lost.
      setSelected(cls);
      onSelectClass(cls, id);
    },
    [isReady, onSelectClass],
  );

  const handleReady = useCallback(() => {
    if (!selected) return;
    setIsReady(true);
    onReady();
    if (countdownRef.current) clearInterval(countdownRef.current);
  }, [selected, onReady]);

  const otherPlayers = Object.values(players).filter(
    (p) => p.id !== localPlayerId,
  );

  const takenBy = useMemo(() => {
    const map: Partial<Record<PlayerClass, string[]>> = {};
    for (const p of otherPlayers) {
      if (!p.class) continue;
      (map[p.class] ??= []).push(p.name);
    }
    return map;
  }, [otherPlayers]);

  // [unique-class] Classes nobody else may take: a human's pick or a host-chosen bot class
  // (the server marks them; an auto bot moves out of the way, duels allow mirrors).
  const held = useMemo(() => {
    const map: Partial<Record<PlayerClass, true>> = {};
    for (const p of otherPlayers) if (p.classHeld) map[p.class] = true;
    return map;
  }, [otherPlayers]);
  const takenRef = useRef(held);
  takenRef.current = held;

  // Team composition hint
  const teamHint = useMemo((): { text: string; icon: IconName; color: string } | null => {
    if (isSolo || teamSlot) return null; // düelloda takım dengesi öğüdü geçmez
    const all = [...otherPlayers.map((p) => p.class), selected].filter(Boolean) as PlayerClass[];
    const hasTank = all.includes('warrior');
    const hasMage = all.includes('mage');
    const hasArcher = all.includes('archer');
    if (!hasTank && all.length >= 1) return { text: 'Takımda Savaşçı yok. Öne geçecek biri işinizi kolaylaştırır.', icon: 'shield', color: 'var(--gu-danger-hi)' };
    if (hasTank && hasMage && hasArcher) return { text: 'Dengeli bir takım: önde tank, arkada iki menzilli.', icon: 'check', color: 'var(--gu-good)' };
    if (!hasMage && all.length >= 2) return { text: 'Kalabalık odalar için bir Büyücü iyi gider.', icon: 'orb', color: '#c9a0ff' };
    return null;
  }, [isSolo, teamSlot, otherPlayers, selected]);

  const urgent = countdown <= 5;
  const shown: PlayerClass = hoveredClass ?? selected ?? BEGINNER_CLASS;
  const stats = CLASS_STATS[shown];
  const skills = CLASS_SKILLS[shown];
  const compare = selected && shown !== selected ? CLASS_STATS[selected] : null;

  return (
    <Screen className="gu-cs" density={selected ? 0.55 : 0.3}>
      {/* Desktop (lg): one screen, no page scroll — header, then the roster
          column (cards + ready button) beside the detail panel, both filling
          the height that is left. Phones stack and scroll, the ready bar
          riding along the bottom. */}
      <div className="gu-cs-frame flex w-full flex-col gap-4 sm:gap-5 lg:gap-4">
        <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div className="min-w-0">
            <h1 className="gu-title gu-title--lg">Sınıfını Seç</h1>
            <p className="gu-lede gu-cs-lede mt-1.5">
              {isSolo
                ? 'Zindana kiminle ineceksin? Acelen yok, sınıfları rahatça incele.'
                : 'Süre dolunca seçimin onaylanır; seçmezsen Savaşçı olursun.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {headerSlot}
            {!isSolo && !isReady && (
              <Panel
                tone={urgent ? 'danger' : 'stone'}
                size="sm"
                className="flex min-h-[46px] items-center gap-2 px-3.5"
                role="timer"
                aria-label={`Kalan süre ${countdown} saniye`}
              >
                <Icon name="clock" size={16} color={urgent ? 'var(--gu-danger-hi)' : 'var(--gu-torch)'} />
                <span className="gu-figure w-[2ch] text-center text-[22px]" style={{ color: urgent ? 'var(--gu-danger-hi)' : 'var(--gu-parch)' }}>{countdown}</span>
                <span className="gu-label">saniye</span>
              </Panel>
            )}
          </div>
        </header>

        {/* Team: who picked what (and in a duel, which side you are on) */}
        {((!isSolo && (otherPlayers.length > 0 || teamHint)) || teamSlot) && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            {teamSlot?.(isReady)}
            {!isSolo && otherPlayers.map((p) => (
              <Chip key={p.id} color={p.class ? CLASS_STATS[p.class].color : 'var(--gu-dim)'}>
                <Icon name={p.class ? CLASS_ICON[p.class] : 'user'} size={16} />
                {p.name}: {p.class ? CLASS_STATS[p.class].label : 'Seçiyor'}
              </Chip>
            ))}
            {teamHint && (
              <span className="flex items-center gap-2 text-[14px] font-medium" style={{ color: teamHint.color }}>
                <Icon name={teamHint.icon} size={16} />
                {teamHint.text}
              </span>
            )}
          </div>
        )}

        <div className="gu-cs-main">
          {/* Roster column: on phones its children join the page flow
              (display: contents) so the ready bar can come after the detail. */}
          <div className="gu-cs-side">
            <div className="gu-cs-roster" role="group" aria-label="Sınıflar">
              {CLASSES.map((cls, i) => (
                <ClassTile
                  key={cls}
                  cls={cls}
                  index={i}
                  isSelected={selected === cls}
                  // Only the pointer / focus lights a tile up besides the pick: the
                  // beginner preview in the detail panel used to colour the
                  // Savaşçı tile as if it were chosen while the button still
                  // said "Bir Sınıf Seç".
                  isShown={hoveredClass === cls}
                  locked={isReady || !!held[cls]}
                  takenBy={takenBy[cls] ?? EMPTY}
                  skin={cosmeticIndex(cls, previewLook !== null && cls === shown && COSMETICS[previewLook].cls === cls ? previewLook : lookOf(cls))}
                  onSelect={handleSelect}
                  onHover={previewClass}
                />
              ))}
            </div>

            {/* Ready: under the roster on desktop; on phones it rides along the
                bottom of the screen when the page scrolls. */}
            <div className="gu-cs-ready" data-stuck={readyStuck ? '' : undefined}>
              <p className="gu-text min-w-0 flex-1 text-[15px]" aria-live="polite">
                {isReady
                  ? (isSolo ? 'Zindan hazırlanıyor.' : 'Hazırsın. Diğerleri de seçince başlıyoruz.')
                  : selected
                    ? <>Seçimin: <strong style={{ color: CLASS_STATS[selected].color }}>{CLASS_STATS[selected].label}</strong></>
                    : 'Devam etmek için bir sınıf seç.'}
              </p>
              <Button variant="ember" size="lg" onClick={handleReady} disabled={!selected || isReady}>
                {isReady ? (isSolo ? 'Hazır' : 'Diğerleri Bekleniyor') : selected ? 'Hazırım' : 'Bir Sınıf Seç'}
              </Button>
            </div>
            {/* Where the ready bar would sit unstuck; out of view means it is stuck. */}
            <div ref={readyEndRef} aria-hidden className="gu-cs-ready-end h-0 w-px" />
          </div>

          {/* Detail of the class under the cursor, or the one picked. Wide
              rather than tall: who they are beside their looks, the stats in
              one band, the skills in two columns. */}
          <Panel
            size="lg"
            tone="class"
            color={stats.color}
            className="gu-cs-detail flex flex-col gap-3.5 p-4 sm:p-5"
            aria-live="polite"
            onPointerEnter={holdPreview}
            onPointerLeave={(e: ReactPointerEvent) => { if (e.pointerType === 'mouse' && hoveredClass) previewClass(null); }}
          >
            {/* Class crest, a faint watermark behind the head; and a glow band in the class colour. */}
            <span key={`crest-${shown}`} className="gu-cs-crest" aria-hidden><Icon name={CLASS_ICON[shown]} size={260} /></span>
            <div key={`head-${shown}`} className="gu-cs-swap gu-cs-head">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                  <h2 className="gu-title gu-title--md" style={{ color: stats.color }}>{stats.label}</h2>
                  {shown === BEGINNER_CLASS && <Chip color="var(--gu-gold)"><Icon name="star" size={16} />Yeni Başlayana Uygun</Chip>}
                </div>
                <p className="mt-1 text-[15px] font-semibold text-[color:var(--gu-parch)]">
                  {CLASS_ROLES[shown]} <span className="font-medium text-[color:var(--gu-dim)]">· {CLASS_PLAYSTYLE[shown]}</span>
                  {CLASS_LORE[shown] && <span className="font-[family-name:var(--font-serif)] font-normal italic text-[color:var(--gu-gold)]"> · {CLASS_LORE[shown].epithet}</span>}
                </p>
                <p className="gu-lede mt-2 text-[16px] leading-snug" title={CLASS_LORE[shown]?.line}>{skills.tagline}</p>
                {CLASS_LORE[shown] && <p className="gu-cs-lore mt-1.5 font-[family-name:var(--font-serif)] text-[15px] italic leading-snug text-[color:var(--gu-dim)]">{CLASS_LORE[shown].line}</p>}
              </div>
              <LookPicker
                cls={shown}
                value={lookOf(shown)}
                preview={previewLook !== null && COSMETICS[previewLook].cls === shown ? previewLook : null}
                progress={progress}
                disabled={isReady}
                onPick={(id) => handlePickLook(shown, id)}
                onPreview={setPreviewLook}
              />
            </div>

            {/* Stats in one band. The bars stay mounted, so moving between
                classes slides each fill to its new value. */}
            <div className="gu-cs-stats">
              <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-[13px] text-[color:var(--gu-mute)]">
                <span className="font-semibold text-[color:var(--gu-dim)]">Güç Değerleri</span>
                <span>{compare ? <>Seçtiğin <span style={{ color: compare.color }}>{compare.label}</span> ile fark</> : 'Çubuklar en güçlü sınıfa göre'}</span>
              </p>
              <div className="gu-cs-stat-grid">
                {STAT_ROWS.map(({ label, key, color }) => (
                  <StatCell key={key} label={label} value={stats[key]} max={STAT_MAX[key]} color={color} delta={compare ? stats[key] - compare[key] : null} />
                ))}
              </div>
            </div>

            <SkillList key={`skills-${shown}`}>
              <SkillRow skill={classSkillIcon(shown, 'attack')} name="Temel Saldırı" tag="Üç Vuruşluk Zincir" color="var(--gu-parch)">
                {skills.attack}.
                <span className="block"><strong className="text-[color:var(--gu-parch)]">{finisherFor(shown).name}</strong>: {finisherFor(shown).text}</span>
              </SkillRow>
              <SkillRow skill={classSkillIcon(shown, 'ability')} keyLabel={keyLabel(binds.ability)} name={skills.ability.name} color={stats.color}>{skills.ability.description}</SkillRow>
              <SkillRow skill={classSkillIcon(shown, 'secondary')} keyLabel={`${keyLabel(binds.skill2)} / Sağ Tık`} name={skills.secondary.name} color="#7fb4ff">{skills.secondary.description}</SkillRow>
              <SkillRow skill={classSkillIcon(shown, 'ultimate')} keyLabel={keyLabel(binds.ultimate)} name={skills.ultimate.name} tag={`${ULTIMATE_LEVEL}. seviyede açılır`} color="var(--gu-gold)">
                {skills.ultimate.description}
              </SkillRow>
              <SkillRow up icon={iconForEmoji(skills.passive.icon, 'shield')} tag="Pasif" name={skills.passive.name} color="var(--gu-dim)">{skills.passive.description}</SkillRow>
              {/* Bağ + sınıf teknikleri in one row (1280×720 has no room for another), one short line each. */}
              <SkillRow up icon="spark" name="Bağ ve Teknikler" color="var(--gu-torch)">
                {[CLASS_LINKS[shown], ...CLASS_TECHS[shown]].map((t) => (
                  <span key={t.name} className="block"><strong className="text-[color:var(--gu-parch)]">{t.name}</strong>: {t.text}</span>
                ))}
              </SkillRow>
            </SkillList>
          </Panel>
        </div>
      </div>
    </Screen>
  );
}
