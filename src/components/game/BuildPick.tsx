'use client';

import { hudBand } from '@/game/renderer/hudBand';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { usePickRetry } from './usePickRetry';
import type { BuildOfferState, PlayerClass, PlayerState, RelicTag, TalentBranch } from '../../../shared/types';
import {
  OFFER_SOURCE_LABEL, RELIC_MAX_RANK, RELIC_TAG_INFO, TALENT_BRANCH_NAMES, TALENT_TREE,
  computeBuild, decodeRelics, describeCard, type CardView,
} from '../../../shared/types';
import { KeyHint, Icon, type IconName } from './ui';
import type { UiIconName } from '@/game/ui/skillIcons';
import { useSound } from '@/hooks/useSound';
import { isBound } from '@/lib/keybind-store';
import { useKeyLabel, usePadInUse } from '@/hooks/useKeyBinding';

export type BuildPickLayout = 'wide' | 'landscape' | 'portrait';

type BuildPickProps = {
  offer: BuildOfferState;
  player: PlayerState;
  onPick: (cardId: string) => void;
  onReroll: () => void;
  /** Put away without choosing; the offer waits on the server (chip in the HUD). */
  onDefer: () => void;
  layout: BuildPickLayout;
  touch: boolean;
  /**
   * Solo, opened by hand: the world waits while the strip is up. The strip says
   * so, and a movement key (or a tap on the game, touch) folds it back to the
   * chip so the hero moves again.
   */
  paused?: boolean;
};

const SET_MAX = 3;
/** Holding a card this long opens its details instead of picking it (touch). */
const LONG_PRESS_MS = 380;

/** The branch choice keeps the branch colours the talent tree always had. */
const BRANCH_COLOR: Record<TalentBranch, string> = {
  branch_a: '#ff8f8a',
  branch_b: '#7fb4ff',
  branch_c: '#6cc47a',
};

/** [branch-icon] One mark per branch, so the three paths are told apart before a word is read (all three wore the same book). */
const BRANCH_ICON: Record<PlayerClass, Record<TalentBranch, IconName | UiIconName>> = {
  warrior: { branch_a: 'shield', branch_b: 'axe', branch_c: 'crown' },
  mage: { branch_a: 'flame', branch_b: 'snow', branch_c: 'star' },
  archer: { branch_a: 'target', branch_b: 'trap', branch_c: 'eye' },
  healer: { branch_a: 'spark', branch_b: 'armor', branch_c: 'link' },
  rogue: { branch_a: 'dagger', branch_b: 'ghost', branch_c: 'venom' },
  alchemist: { branch_a: 'bomb', branch_b: 'plus', branch_c: 'drop' },
};

/** Card keys: the digit row and the keypad. Nothing in InputManager uses them. */
const PICK_CODES: Record<string, number> = {
  Digit1: 0, Digit2: 1, Digit3: 2, Numpad1: 0, Numpad2: 1, Numpad3: 2,
};
/** [pad] Kartların kol düğmeleri (InputManager rakam tuşuna çevirir). */
const PAD_CARDS = ['◀', '▲', '▶'];
const REROLL_CODES = new Set(['Digit4', 'Numpad4']);
/** Movement keys: while the strip pauses the world (solo, opened by hand) they fold it. */
/** Any movement key (the player's bindings, arrows always). */
const isMoveKey = (code: string): boolean =>
  isBound('up', code) || isBound('down', code) || isBound('left', code) || isBound('right', code);

function typing(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
}

/**
 * Güç seçimi — one of three cards: the branch's next talent, a relic (new or
 * a rank up) or a small boon. Level-ups and relic rewards (treasure, champion,
 * boss, altar) share it. [pick-center] (10 Ara 2026, sahibi: "yetenek seçimi gelince
 * ekranın ortasında yan yana çıksın alt tarafta değil daha güzel kart tasarımları
 * yapalım"): three upright cards side by side in the middle of the screen over a
 * soft veil; on desktop each card carries its whole text, on phones the text opens
 * with a long press. The hero keeps moving while it is up (it listens only to
 * 1/2/3, 4 and Esc). No countdown: the offer waits on the server. Esc puts it away (chip, B).
 */
export function BuildPick({ offer, player, onPick, onReroll, onDefer, layout, touch, paused = false }: BuildPickProps) {
  const pad = usePadInUse();
  const [chosen, setChosen] = useState<string | null>(null);
  const [peek, setPeek] = useState<number | null>(null);
  const pickedRef = useRef(false);
  const owned = useMemo(() => decodeRelics(player.relics), [player.relics]);
  const counts = useMemo(() => computeBuild(owned).tagCounts, [owned]);
  const offerKey = `${offer.seq}|${offer.cards.join(',')}`;
  const sound = useSound();

  // Arrival cue: once per offer (not per reroll), so a new pick is heard even mid-run.
  useEffect(() => {
    sound.playMenuOpen();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offer.seq]);

  // A new offer (next in the queue, or a reroll) unlocks the hand.
  useEffect(() => {
    pickedRef.current = false;
    setChosen(null);
    setPeek(null);
  }, [offerKey]);

  const views = useMemo(
    () => offer.cards
      .map((id) => describeCard(id, { cls: player.class, owned, weaponId: player.weapon }))
      .filter((v): v is CardView => v !== null),
    [offer.cards, player.class, player.weapon, owned],
  );

  const choose = useCallback((id: string) => {
    if (pickedRef.current) return;
    pickedRef.current = true;
    setChosen(id);
    sound.playButtonClick();
    onPick(id);
  }, [onPick, sound]);

  // A pick the server never acknowledged (dropped event): send it again, then free the hand.
  const unlockHand = useCallback(() => { pickedRef.current = false; setChosen(null); }, []);
  usePickRetry(offerKey, chosen, onPick, unlockHand);

  const canReroll = offer.rerollable && offer.rerolls > 0 && chosen === null;

  // Keys: 1/2/3 pick, 4 rerolls, Esc puts the strip away. Movement, attack and
  // skills (WASD, Space, E, C, Q, F, R, Shift) are left to the game.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return;
      const idx = PICK_CODES[e.code];
      if (idx !== undefined && idx < views.length) { e.preventDefault(); choose(views[idx].id); return; }
      if (REROLL_CODES.has(e.code) && canReroll) { e.preventDefault(); onReroll(); }
    };
    // Capture: Esc closes the strip before the pause menu's handler sees it.
    const onEsc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.repeat || typing(e.target)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      onDefer();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keydown', onEsc, true);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keydown', onEsc, true);
    };
  }, [views, choose, canReroll, onReroll, onDefer]);

  // Paused (solo, by hand): moving means "later". Any movement key folds the
  // strip and the world resumes; on touch a press anywhere outside the strip.
  useEffect(() => {
    if (!paused) return;
    const onMove = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || typing(e.target) || !isMoveKey(e.code)) return;
      onDefer();
    };
    const onPress = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') return;
      const root = rootRef.current;
      if (root && e.target instanceof Node && root.contains(e.target)) return;
      onDefer();
    };
    window.addEventListener('keydown', onMove);
    window.addEventListener('pointerdown', onPress, true);
    return () => {
      window.removeEventListener('keydown', onMove);
      window.removeEventListener('pointerdown', onPress, true);
    };
  }, [paused, onDefer]);

  const rootRef = useRef<HTMLDivElement | null>(null);

  // The coach and the active-power row step aside while the strip is up (game-ui.css).
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-dm-pick', '');
    hudBand.pick = true; // [pick-clear] the in-world edge marker waits too
    return () => { root.removeAttribute('data-dm-pick'); hudBand.pick = false; };
  }, []);

  if (views.length === 0) return null;

  const branchPick = player.talentBranch === null && views.every((v) => v.kind === 'talent');
  const isLevel = offer.source === 'level';
  const title = branchPick ? 'Yolunu Seç' : isLevel ? 'Gücünü Seç' : 'Tılsım Seç';
  const source = isLevel ? `Seviye ${player.level}` : OFFER_SOURCE_LABEL[offer.source];
  const compact = layout !== 'wide';

  return (
    <div
      ref={rootRef}
      className="gu bp-strip"
      data-layout={layout}
      data-touch={touch ? '' : undefined}
      data-paused={paused ? '' : undefined}
      data-branch={branchPick ? '' : undefined}
      role="dialog"
      aria-label={`${source}: ${title}`}
    >
      <div className="bp-veil" aria-hidden />
      <div className="bp-stage">
        {paused && (
          <div className="bp-strip-paused" role="status">
            <Icon name="pause" size={14} />
            <span>Oyun Durdu · Kartını Seç</span>
            <span className="bp-strip-paused-hint">{touch ? 'Oyuna dokun ve devam et' : 'Yürü ve devam et'}</span>
          </div>
        )}
        <div className="bp-strip-head">
          <span className="bp-strip-source">
            <Icon name={isLevel ? 'up' : offer.source === 'boss' ? 'crown' : 'chest'} size={compact ? 14 : 16} />
            {source}
            {offer.queued > 0 && <span className="bp-strip-queue">· <span className="gu-num">+{offer.queued}</span> sırada</span>}
          </span>
          <h2 className="bp-strip-title">{title}</h2>
          <span className="bp-strip-rule" aria-hidden />
          {branchPick && <span className="bp-strip-lede">Seferin sonuna kadar geçerli</span>}
        </div>

        <div key={offer.seq} className="bp-strip-cards" onPointerLeave={(e) => { if (e.pointerType === 'mouse') setPeek(null); }}>
          {views.map((v, i) => (
            <StripCard
              key={v.id}
              view={v}
              index={i}
              player={player}
              counts={counts}
              branchPick={branchPick}
              selected={chosen === v.id}
              disabled={chosen !== null && chosen !== v.id}
              open={peek === i}
              compact={compact}
              touch={touch}
              onPeek={setPeek}
              onChoose={choose}
            />
          ))}
        </div>

        <div className="bp-strip-foot">
          {!touch && <span className="bp-strip-lede">Birini seç · {PAD_CARDS.map((c, i) => <KeyHint key={c}>{pad ? c : i + 1}</KeyHint>)}</span>}
          {touch && compact && <span className="bp-strip-lede">Dokun ve seç · basılı tut ve oku</span>}
          <span className="bp-strip-actions">
            {offer.rerollable && (
              <button type="button" className="bp-strip-btn" onClick={onReroll} disabled={!canReroll}
                onMouseDown={(e) => e.preventDefault()} aria-label={`Yeniden Çek, ${offer.rerolls} hak`}>
                <Icon name="copy" size={16} />
                <span>Yeniden Çek</span>
                <span className="gu-num">{offer.rerolls}</span>
                {!touch && <KeyHint>{pad ? '▼' : '4'}</KeyHint>}
              </button>
            )}
            <button type="button" className="bp-strip-btn" onClick={onDefer} onMouseDown={(e) => e.preventDefault()}
              aria-label="Sonra Seç">
              <span>Sonra Seç</span>
              {!touch && <KeyHint>{pad ? 'Başlat' : 'Esc'}</KeyHint>}
            </button>
          </span>
        </div>
      </div>
    </div>
  );
}

function StripCard({
  view, index, player, counts, branchPick, selected, disabled, open, compact, touch, onPeek, onChoose,
}: {
  view: CardView;
  index: number;
  player: PlayerState;
  counts: Record<RelicTag, number>;
  branchPick: boolean;
  selected: boolean;
  disabled: boolean;
  open: boolean;
  compact: boolean;
  touch: boolean;
  onPeek: (i: number | null) => void;
  onChoose: (id: string) => void;
}) {
  const pad = usePadInUse();
  const branchInfo = view.talent ? TALENT_BRANCH_NAMES[player.class][view.talent.branch] : null;
  // [branch-path] The branch card shows where the path leads, not just a one-line motto.
  const path = useMemo(() => {
    if (!branchPick || !view.talent) return null;
    const t = view.talent;
    return TALENT_TREE[player.class].filter((d) => d.branch === t.branch && d.level >= t.level);
  }, [branchPick, view.talent, player.class]);
  const color = branchPick && view.talent ? BRANCH_COLOR[view.talent.branch] : view.color;
  const icon = branchPick && view.talent ? BRANCH_ICON[player.class][view.talent.branch] : (view.icon as IconName);
  const badge = branchPick && branchInfo ? `${branchInfo.name} Dalı` : view.badge;
  const name = branchPick && branchInfo ? branchInfo.name : view.name;
  // Frame glow by rarity: relics carry theirs; a talent reads as rare, a boon as common.
  const tier = view.rarity ?? (view.kind === 'talent' ? 'rare' : 'common');

  // Touch: a tap picks, a long press opens the details (release closes them, no pick).
  const pressTimer = useRef<number | null>(null);
  const longPressed = useRef(false);
  const clearPress = () => { if (pressTimer.current !== null) { window.clearTimeout(pressTimer.current); pressTimer.current = null; } };
  useEffect(() => clearPress, []);

  return (
    <div className="bp-slot" data-open={open ? '' : undefined}>
      <button
        type="button"
        className="bp-mini"
        disabled={disabled}
        data-chosen={selected ? '' : undefined}
        data-tier={tier}
        style={{ ['--c' as string]: color, ['--i' as string]: index } as CSSProperties}
        aria-describedby={`bp-detail-${index}`}
        onMouseDown={(e) => e.preventDefault()}
        onPointerEnter={(e) => { if (e.pointerType === 'mouse') onPeek(index); }}
        onFocus={() => onPeek(index)}
        onBlur={() => onPeek(null)}
        onPointerDown={(e) => {
          if (e.pointerType === 'mouse') return;
          longPressed.current = false;
          clearPress();
          pressTimer.current = window.setTimeout(() => { longPressed.current = true; onPeek(index); }, LONG_PRESS_MS);
        }}
        onPointerUp={(e) => { if (e.pointerType !== 'mouse') { clearPress(); if (longPressed.current) onPeek(null); } }}
        onPointerCancel={() => { clearPress(); if (longPressed.current) onPeek(null); }}
        onContextMenu={(e) => e.preventDefault()}
        onClick={() => {
          if (longPressed.current) { longPressed.current = false; return; }
          onChoose(view.id);
        }}
      >
        <span className="bp-mini-medal" style={{ ['--c' as string]: selected ? 'var(--gu-gold)' : color } as CSSProperties}>
          <Icon name={selected ? 'check' : icon} size={compact ? 22 : 32} />
        </span>
        {/* [branch-path] On phones the branch name already says "X Dalı"; the badge would only repeat it. */}
        {!(compact && path) && (
          <span className="bp-mini-badge" style={{ color }}>
            <span className="bp-mini-badge-text">{badge}</span>
            {view.kind === 'relic' && view.rank !== undefined && (
              <span className="gu-rank" aria-label={`Derece ${view.rank} / ${RELIC_MAX_RANK}`}>
                {Array.from({ length: RELIC_MAX_RANK }, (_, r) => <i key={r} data-on={r < view.rank! ? '' : undefined} />)}
              </span>
            )}
          </span>
        )}
        <span className="bp-mini-body">
          <span className="bp-mini-name">{name}</span>
          {compact && path && branchInfo && <span className="bp-mini-motto">{branchInfo.description}</span>}
          {!compact && <span className="bp-mini-rule" aria-hidden />}
          {!compact && <span className="bp-mini-text">{branchPick && branchInfo ? branchInfo.description : view.text}</span>}
          {path && path.length > 0 && (
            <span className="bp-path" style={{ ['--c' as string]: color } as CSSProperties}>
              <span className="bp-path-now"><b>Şimdi · {path[0].name}</b>{path[0].description}</span>
              {!compact && path.length > 1 && (
                <span className="bp-path-next" aria-label="Sonraki seviyeler">
                  {path.slice(1).map((d, i) => (
                    <span key={d.id} data-cap={i === path.length - 2 ? '' : undefined}>
                      <i>Sv {d.level}</i>{d.name}
                    </span>
                  ))}
                </span>
              )}
            </span>
          )}
        </span>
        {view.tags.length > 0 && (
          <span className="bp-mini-tags">
            {view.tags.slice(0, compact ? 2 : 3).map((t) => <TagCount key={t} tag={t} counts={counts} upgrade={!!view.upgrade} named={!compact} />)}
          </span>
        )}
        {(view.setHint || view.evolutionHint) && (compact
          ? <span className="bp-mini-spark"><Icon name="spark" size={14} color="var(--gu-gold)" /></span>
          : <span className="bp-mini-hint" data-tone={view.setHint ? 'set' : 'evo'}>
              <Icon name="spark" size={14} />{view.setHint ? `Set: ${view.setHint}` : view.evolutionHint}
            </span>)}
        {!touch && <KeyHint className="bp-mini-key">{pad ? PAD_CARDS[index] ?? index + 1 : index + 1}</KeyHint>}
      </button>

      {/* Details on phones (long press): the card there shows only icon, name and tags. */}
      <div id={`bp-detail-${index}`} className="bp-detail gh-frame" role="tooltip"
        style={{ ['--c' as string]: color } as CSSProperties}>
        <span className="bp-mini-badge" style={{ color }}>{badge}</span>
        <span className="bp-detail-name">{view.name}</span>
        <span className="bp-detail-text">{view.text}</span>
        {branchPick && branchInfo && <span className="bp-detail-note">{branchInfo.description} · seferin sonuna kadar geçerli</span>}
        {path && path.length > 1 && (
          <span className="bp-detail-note">Sonra: {path.slice(1).map((d) => `${d.name} (Sv ${d.level})`).join(' · ')}</span>
        )}
        {view.tags.length > 0 && (
          <span className="bp-mini-tags">
            {view.tags.map((t) => <TagCount key={t} tag={t} counts={counts} upgrade={!!view.upgrade} named />)}
          </span>
        )}
        {view.setHint && <span className="bp-detail-hint" data-tone="set">Set: {view.setHint}</span>}
        {view.evolutionHint && <span className="bp-detail-hint" data-tone="evo">{view.evolutionHint}</span>}
        {touch && <span className="bp-detail-note">Bırakınca kapanır · seçmek için dokun</span>}
      </div>
    </div>
  );
}

/** A tag with the set progress this card would reach (n/3). */
function TagCount({ tag, counts, upgrade, named = false }: { tag: RelicTag; counts: Record<RelicTag, number>; upgrade: boolean; named?: boolean }) {
  const info = RELIC_TAG_INFO[tag];
  const after = upgrade ? counts[tag] : counts[tag] + 1;
  const shown = Math.min(after, SET_MAX);
  // This card reaches a set threshold (2 or 3 relics of the tag): the badge lights up.
  const reaches = !upgrade && (after === 2 || after === SET_MAX);
  return (
    <span className="bp-tag" data-set={reaches ? '' : undefined} style={{ ['--c' as string]: info.color } as CSSProperties}
      title={`${info.name} seti ${shown}/${SET_MAX}`}>
      <Icon name={info.icon as IconName} size={14} />
      {named && info.name}
      <span className="gu-num">{shown}/{SET_MAX}</span>
    </span>
  );
}

/** HUD chip while an offer waits (monsters were near, or the player put it away). */
export function BuildPickChip({ offer, onOpen }: { offer: BuildOfferState; onOpen: () => void }) {
  const label = offer.source === 'level' ? 'Yeni Güç Seç' : 'Tılsım Seç';
  const count = offer.queued + 1;
  const cardsKey = useKeyLabel('cards');
  return (
    <button type="button" className="gu-chip gu-ready pointer-events-auto" style={{ ['--c' as string]: 'var(--gu-gold)' } as CSSProperties}
      onClick={onOpen} onMouseDown={(e) => e.preventDefault()}>
      <Icon name="up" size={16} />
      {label}
      {count > 1 && <span className="gu-num">×{count}</span>}
      {/* No keyboard on a touch device: the chip itself is the button. */}
      <span className="gu-keyonly max-sm:hidden"><KeyHint>{cardsKey}</KeyHint></span>
    </button>
  );
}
