'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { usePickRetry } from './usePickRetry';
import type { BuildOfferState, PlayerState, RelicTag, TalentBranch } from '../../../shared/types';
import {
  OFFER_SOURCE_LABEL, RELIC_MAX_RANK, RELIC_TAGS, RELIC_TAG_INFO, TALENT_BRANCH_NAMES,
  computeBuild, decodeRelics, describeCard, type CardView,
} from '../../../shared/types';
import { Button, Chip, KeyHint, Modal, Icon, type IconName } from './ui';

type BuildPickProps = {
  offer: BuildOfferState;
  player: PlayerState;
  onPick: (cardId: string) => void;
  onReroll: () => void;
  /** Close without choosing; the offer waits on the server (chip in the HUD). */
  onDefer: () => void;
};

const SET_MAX = 3;

/** The branch choice keeps the branch colours the talent tree always had. */
const BRANCH_COLOR: Record<TalentBranch, string> = {
  branch_a: '#ff8f8a',
  branch_b: '#7fb4ff',
  branch_c: '#6cc47a',
};

/**
 * Güç seçimi — one of three cards: the branch's next talent, a relic (new or
 * a rank up) or a small boon. Level-ups and relic rewards (treasure, champion,
 * boss, altar) share it. No countdown: the offer waits on the server, the
 * dungeon never pauses for it, and it only opens by itself when no monster is
 * close (page.tsx). Esc puts it away for later.
 */
export function BuildPick({ offer, player, onPick, onReroll, onDefer }: BuildPickProps) {
  const [chosen, setChosen] = useState<string | null>(null);
  const pickedRef = useRef(false);
  const owned = useMemo(() => decodeRelics(player.relics), [player.relics]);
  const counts = useMemo(() => computeBuild(owned).tagCounts, [owned]);
  const offerKey = `${offer.seq}|${offer.cards.join(',')}`;

  // A new offer (next in the queue, or a reroll) unlocks the hand.
  useEffect(() => {
    pickedRef.current = false;
    setChosen(null);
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
    onPick(id);
  }, [onPick]);

  // A pick the server never acknowledged (dropped event): send it again, then free the hand.
  const unlockHand = useCallback(() => { pickedRef.current = false; setChosen(null); }, []);
  usePickRetry(offerKey, chosen, onPick, unlockHand);

  const canReroll = offer.rerollable && offer.rerolls > 0 && chosen === null;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const idx = e.key === '1' ? 0 : e.key === '2' ? 1 : e.key === '3' ? 2 : -1;
      if (idx >= 0 && idx < views.length) { e.preventDefault(); choose(views[idx].id); return; }
      if (e.code === 'KeyR' && canReroll) { e.preventDefault(); onReroll(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [views, choose, canReroll, onReroll]);

  if (views.length === 0) return null;

  const branchPick = player.talentBranch === null && views.every((v) => v.kind === 'talent');
  const isLevel = offer.source === 'level';
  const title = branchPick ? 'Yolunu Seç' : isLevel ? 'Gücünü Seç' : 'Tılsım Seç';
  const lede = branchPick
    ? 'Bu seçim seferin sonuna kadar geçerli; sonraki ustalıkların bu daldan gelir.'
    : isLevel
      ? 'Bir ustalık, bir tılsım ya da küçük bir lütuf. Aynı türden tılsımlar set olur.'
      : 'Üçünden birini al. Aynı türden iki ve üç tılsım set bonusu açar.';
  const heldTags = RELIC_TAGS.filter((t) => counts[t] > 0);

  return (
    <Modal open onClose={onDefer} labelledBy="build-pick-title" width={1000}>
      <div className="bp-root flex max-h-[calc(100dvh-24px)] flex-col gap-4 overflow-y-auto p-2 sm:gap-6">
        <header className="flex flex-col items-center gap-1.5 text-center sm:gap-2">
          <div className="flex flex-wrap items-center justify-center gap-1">
            <Chip color="var(--gu-gold)" solid>
              <Icon name={isLevel ? 'up' : offer.source === 'boss' ? 'crown' : 'chest'} size={16} />
              {isLevel ? `Seviye ${player.level}` : OFFER_SOURCE_LABEL[offer.source]}
            </Chip>
            {offer.queued > 0 && <Chip color="var(--gu-dim)">Sırada {offer.queued} seçim daha</Chip>}
          </div>
          <h2 id="build-pick-title" className="gu-title gu-title--lg">{title}</h2>
          <p className="bp-lede gu-lede max-w-[56ch] max-sm:text-[15px]">{lede}</p>
        </header>

        <div className="grid items-stretch gap-3 sm:grid-cols-3 sm:gap-4">
          {views.map((v, i) => (
            <PickCard
              key={v.id}
              view={v}
              index={i}
              player={player}
              counts={counts}
              branchPick={branchPick}
              selected={chosen === v.id}
              disabled={chosen !== null && chosen !== v.id}
              onChoose={choose}
            />
          ))}
        </div>

        <footer className="flex flex-col items-center gap-2.5 sm:flex-row sm:justify-between">
          <div className="flex min-h-[30px] flex-wrap items-center justify-center gap-0.5 sm:justify-start">
            {heldTags.length === 0 ? (
              <span className="gu-label">Henüz setin yok: aynı türden üç tılsım topla.</span>
            ) : (
              <>
                <span className="gu-label mr-1">Setlerin</span>
                {heldTags.map((t) => (
                  <Chip key={t} color={RELIC_TAG_INFO[t].color}>
                    <Icon name={RELIC_TAG_INFO[t].icon as IconName} size={16} />
                    {RELIC_TAG_INFO[t].name} <span className="gu-num">{Math.min(counts[t], SET_MAX)}/{SET_MAX}</span>
                  </Chip>
                ))}
              </>
            )}
          </div>
          <div className="flex flex-none flex-wrap items-center justify-center gap-2">
            <Button size="sm" variant="quiet" onClick={onDefer}>
              Sonra Seç <span className="max-sm:hidden"><KeyHint>Esc</KeyHint></span>
            </Button>
            {offer.rerollable && (
              <Button size="sm" onClick={onReroll} disabled={!canReroll} aria-label={`Yeniden Çek, ${offer.rerolls} hak`}>
                <Icon name="copy" size={16} />
                Yeniden Çek <span className="gu-num">({offer.rerolls})</span>
                <span className="max-sm:hidden"><KeyHint>R</KeyHint></span>
              </Button>
            )}
          </div>
        </footer>
      </div>
    </Modal>
  );
}

function PickCard({
  view, index, player, counts, branchPick, selected, disabled, onChoose,
}: {
  view: CardView;
  index: number;
  player: PlayerState;
  counts: Record<RelicTag, number>;
  branchPick: boolean;
  selected: boolean;
  disabled: boolean;
  onChoose: (id: string) => void;
}) {
  const branchInfo = view.talent ? TALENT_BRANCH_NAMES[player.class][view.talent.branch] : null;
  const color = branchPick && view.talent ? BRANCH_COLOR[view.talent.branch] : view.color;
  return (
    <button
      type="button"
      onClick={() => onChoose(view.id)}
      disabled={disabled}
      className="bp-card gu-panel gu-card h-full gap-2.5 p-4 sm:p-5"
      data-tone="class"
      data-chosen={selected ? '' : undefined}
      style={{ ['--c' as string]: color } as CSSProperties}
    >
      <span className="flex w-full items-center gap-2.5">
        <span className="bp-avatar gu-avatar max-sm:!h-10 max-sm:!w-10" style={{ ['--c' as string]: selected ? 'var(--gu-gold)' : color } as CSSProperties}>
          <Icon name={(selected ? 'check' : view.icon) as IconName} size={24} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-semibold leading-tight" style={{ color }}>
            {branchPick && branchInfo ? `${branchInfo.name} Dalı` : view.badge}
          </span>
          {view.kind === 'relic' && view.rank !== undefined && (
            <span className="gu-rank mt-1.5" aria-label={`Derece ${view.rank} / ${RELIC_MAX_RANK}`}>
              {Array.from({ length: RELIC_MAX_RANK }, (_, r) => <i key={r} data-on={r < view.rank! ? '' : undefined} />)}
            </span>
          )}
        </span>
        <span className="max-sm:hidden"><KeyHint>{index + 1}</KeyHint></span>
      </span>
      <span className="bp-name gu-name mt-1 text-[23px] sm:text-[25px]">{view.name}</span>
      <span className="bp-text text-[15px] leading-relaxed text-[color:var(--gu-dim)]">{view.text}</span>
      {branchPick && branchInfo && <span className="gu-label">{branchInfo.description}</span>}
      {view.tags.length > 0 && (
        <span className="mt-auto flex flex-wrap gap-0.5 pt-1">
          {view.tags.map((t) => {
            const now = counts[t];
            const after = view.upgrade ? now : now + 1;
            return (
              <Chip key={t} color={RELIC_TAG_INFO[t].color}>
                <Icon name={RELIC_TAG_INFO[t].icon as IconName} size={16} />
                {RELIC_TAG_INFO[t].name}
                <span className="gu-num">{Math.min(after, SET_MAX)}/{SET_MAX}</span>
              </Chip>
            );
          })}
        </span>
      )}
      {view.setHint && (
        <span className="gu-well block w-full px-3 py-2 text-[13px] font-semibold leading-snug text-[color:var(--gu-good)]">
          Set: {view.setHint}
        </span>
      )}
      {view.evolutionHint && (
        <span className="gu-well block w-full px-3 py-2 text-[13px] font-semibold leading-snug text-[color:var(--gu-gold)]">
          {view.evolutionHint}
        </span>
      )}
    </button>
  );
}

/** HUD chip while an offer waits (monsters were near, or the player put it away). */
export function BuildPickChip({ offer, onOpen }: { offer: BuildOfferState; onOpen: () => void }) {
  const label = offer.source === 'level' ? 'Güç Seçimi Bekliyor' : 'Tılsım Seçimi Bekliyor';
  const count = offer.queued + 1;
  return (
    <button type="button" className="gu-chip gu-ready pointer-events-auto" style={{ ['--c' as string]: 'var(--gu-gold)' } as CSSProperties} onClick={onOpen}>
      <Icon name="up" size={16} />
      {label}
      {count > 1 && <span className="gu-num">×{count}</span>}
      {/* No keyboard on a touch device: the chip itself is the button. */}
      <span className="gu-keyonly max-sm:hidden"><KeyHint>B</KeyHint></span>
    </button>
  );
}
