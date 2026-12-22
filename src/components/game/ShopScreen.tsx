'use client';

import { useState, useEffect, useCallback, type CSSProperties, type ReactNode } from 'react';
import type { PlayerClass, ShopItem } from '../../../shared/types';
import { WeaponShopCard } from './WeaponShopCard';
import { shopRarity, RARITY_STYLE, merchantLine, RELICS, RELIC_RARITY, RELIC_TAG_INFO, isRelicId } from '../../../shared/types';
import { formatCount } from '@/lib/format';
import { Bar, Button, Chip, Modal, Panel, Icon, iconForEmoji, type IconName } from './ui';

type ShopScreenProps = {
  items: ShopItem[];
  playerGold: number;
  playerLevel: number;
  /** For the weapon on the counter: only its own class can buy it. */
  playerClass?: PlayerClass;
  playerWeapon?: string;
  floor: number;
  /** Cost of the next re-roll; escalates within a visit. */
  rerollCost: number;
  onBuy: (itemId: string) => void;
  onReroll: () => void;
  onContinue: () => void;
  /** Tezgâhın üstünde: sonraki katın yol oylaması (floors/PathChoice). */
  pathChoice?: ReactNode;
  /** [descent] "Yola Devam" pressed: the shop stays up (no flash of the old floor) until the next floor comes. */
  waiting?: boolean;
  /** Co-op: others are still shopping. */
  waitingForTeam?: boolean;
};

const SHOP_SECONDS = 30;

export function ShopScreen({ items, playerGold, playerLevel, playerClass, playerWeapon, floor, rerollCost, onBuy, onReroll, onContinue, pathChoice, waiting = false, waitingForTeam = false }: ShopScreenProps) {
  const [gold, setGold] = useState(playerGold);
  const [purchasedIds, setPurchasedIds] = useState<Set<string>>(new Set());
  const [timer, setTimer] = useState(SHOP_SECONDS);

  useEffect(() => {
    setGold(playerGold);
  }, [playerGold]);

  // The shop closes on its own so one player cannot hold the party.
  useEffect(() => {
    const interval = setInterval(() => {
      setTimer((prev) => {
        if (prev <= 1) {
          if (!waiting) onContinue();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [onContinue, waiting]);

  const handleBuy = useCallback((item: ShopItem) => {
    if (gold < item.cost) return;
    if ((item.type === 'upgrade' || item.type === 'relic') && purchasedIds.has(item.id)) return;
    if (item.levelRequirement && playerLevel < item.levelRequirement) return;
    onBuy(item.id);
    setGold((prev) => prev - item.cost);
    if (item.type !== 'consumable') {
      setPurchasedIds((prev) => new Set(prev).add(item.id));
    }
  }, [gold, purchasedIds, onBuy, playerLevel]);

  const consumables = items.filter((i) => i.type === 'consumable');
  const upgrades = items.filter((i) => i.type === 'upgrade');
  const weapons = items.filter((i) => i.type === 'weapon');
  const relicItems = items.filter((i) => i.type === 'relic');
  const urgent = timer <= 10;

  const renderGroup = (title: string, note: string, group: ShopItem[]) => group.length > 0 && (
    <section>
      <div className="mb-2.5 flex flex-wrap items-baseline gap-x-3">
        <h3 className="gu-h">{title}</h3>
        <p className="gu-label">{note}</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {group.map((item) => (
          <ShopItemCard
            key={item.id}
            item={item}
            canAfford={gold >= item.cost}
            purchased={purchasedIds.has(item.id)}
            levelLocked={!!item.levelRequirement && playerLevel < item.levelRequirement}
            onBuy={() => handleBuy(item)}
          />
        ))}
      </div>
    </section>
  );

  return (
    <Modal open labelledBy="shop-title" tone="gold" width={860}>
      <Panel size="lg" tone="gold" className="flex max-h-[calc(100dvh-32px)] flex-col">
        <header className="flex flex-none flex-wrap items-center gap-x-4 gap-y-3 p-4 pb-4 sm:p-6 sm:pb-5">
          <span className="gu-avatar" style={{ ['--c' as string]: 'var(--gu-gold)', width: 56, height: 56 } as CSSProperties}>
            <Icon name="scale" size={32} />
          </span>
          <div className="min-w-0 flex-1 basis-[240px]">
            <h2 id="shop-title" className="gu-title gu-title--md">Tüccar Arin</h2>
            <p className="gu-text mt-1.5 italic">&ldquo;{merchantLine(floor)}&rdquo;</p>
          </div>
          <div className="flex items-center gap-2">
            <Chip color="var(--gu-gold)" className="!min-h-[36px] !text-[16px]" aria-label={`${gold} altın`}>
              <Icon name="coin" size={16} />
              <span className="gu-num">{formatCount(gold)}</span> altın
            </Chip>
            <Chip color="var(--gu-dim)" className="!min-h-[36px]">Seviye {playerLevel}</Chip>
          </div>
        </header>

        <hr className="gu-orn-rule mx-4 flex-none sm:mx-6" />
        <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-4 pb-4 pt-5 sm:px-6">
          {pathChoice}
          {renderGroup('Hemen Kullanılanlar', 'Hemen kullanılır, tekrar alınabilir.', consumables)}
          {renderGroup('Kalıcı Yükseltme', 'Seferin sonuna kadar kalır, bir kez alınır.', upgrades)}
          {renderGroup('Sefer Tılsımları', 'Seferin sonuna kadar kalır; elindekini almak derecesini büyütür.', relicItems)}
          {weapons.map((item) => (
            <WeaponShopCard
              key={item.id}
              item={item}
              playerClass={playerClass}
              playerWeapon={playerWeapon}
              canAfford={gold >= item.cost}
              purchased={purchasedIds.has(item.id)}
              onBuy={() => handleBuy(item)}
            />
          ))}
          {items.length === 0 && <p className="gu-text py-6 text-center">Tezgâh boş. Yenilemeyi dene ya da yola devam et.</p>}
        </div>

        <footer className="flex flex-none flex-wrap items-center gap-x-4 gap-y-3 border-t border-[color:var(--gu-line)] p-4 max-sm:gap-x-2.5 max-sm:gap-y-2.5 max-sm:p-3 sm:px-6">
          <div className="flex min-w-[180px] flex-1 items-center gap-3 max-sm:basis-full" role="timer" aria-label={`Dükkân ${timer} saniye sonra kapanır`}>
            <Icon name="clock" size={16} color={urgent ? 'var(--gu-danger-hi)' : 'var(--gu-dim)'} />
            <Bar className="flex-1" value={timer} max={SHOP_SECONDS} height={10} color={urgent ? 'var(--gu-danger)' : 'var(--gu-torch)'} label="Kalan süre" />
            <span className="gu-num w-[44px] flex-none text-right text-[14px] font-semibold" style={{ color: urgent ? 'var(--gu-danger-hi)' : 'var(--gu-dim)' }}>{timer} sn</span>
          </div>
          <Button
            className="max-sm:min-w-0 max-sm:flex-1 max-sm:!px-3"
            onClick={() => { if (gold >= rerollCost) { setGold((g) => g - rerollCost); onReroll(); } }}
            disabled={gold < rerollCost}
            title="Tezgâhı yeniler; bedeli her seferinde artar"
          >
            <span className="max-[379px]:sr-only">Tezgâhı</span> Yenile
            <span className="gu-num flex items-center gap-1 text-[15px]"><Icon name="coin" size={16} color="var(--gu-gold)" />{formatCount(rerollCost)}</span>
          </Button>
          <Button variant="ember" className="max-sm:min-w-0 max-sm:flex-1 max-sm:!px-3" onClick={onContinue} disabled={waiting}>
            {waiting ? (waitingForTeam ? 'Takım Bekleniyor' : 'Aşağı İniliyor') : 'Yola Devam'}
          </Button>
        </footer>
      </Panel>
    </Modal>
  );
}

function ShopItemCard({
  item, canAfford, purchased, levelLocked, onBuy,
}: {
  item: ShopItem;
  canAfford: boolean;
  purchased: boolean;
  levelLocked: boolean;
  onBuy: () => void;
}) {
  const owned = purchased && (item.type === 'upgrade' || item.type === 'relic');
  const disabled = !canAfford || owned || levelLocked;
  // Rarity comes from shared/shop.ts (relics: shared/relics.ts) so the label and colour never drift.
  const relic = item.relicId && isRelicId(item.relicId) ? RELICS[item.relicId] : null;
  const tier = relic ? RELIC_RARITY[relic.rarity] : RARITY_STYLE[shopRarity(item)];

  return (
    <button
      type="button"
      onClick={onBuy}
      disabled={disabled}
      className="gu-panel gu-card gap-1.5 p-3.5"
      data-tone="class"
      data-flat=""
      style={{ ['--c' as string]: owned ? 'var(--gu-good)' : disabled ? 'var(--gu-stone-lo)' : tier.color } as CSSProperties}
    >
      <span className="flex w-full items-start gap-3">
        <span className="gu-avatar" style={{ ['--c' as string]: tier.color } as CSSProperties}>
          <Icon name={relic ? relic.icon as IconName : iconForEmoji(item.emoji)} size={24} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2">
            <span className="text-[15.5px] font-semibold leading-tight text-[color:var(--gu-parch)]">{item.name}</span>
            <span
              className="gu-num flex flex-none items-center gap-1 text-[15px] font-semibold"
              style={{ color: owned ? 'var(--gu-good)' : canAfford ? 'var(--gu-gold)' : 'var(--gu-danger-hi)' }}
            >
              {owned ? 'Alındı' : <><Icon name="coin" size={16} />{formatCount(item.cost)}</>}
            </span>
          </span>
          <span className="mt-0.5 block text-[14px] leading-snug text-[color:var(--gu-dim)]">{item.description}</span>
          <span className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] font-medium">
            {item.levelRequirement || relic ? <span style={{ color: tier.color }}>{tier.label}{relic ? ' Tılsım' : ''}</span> : null}
            {relic?.tags.map((t) => <span key={t} style={{ color: RELIC_TAG_INFO[t].color }}>{RELIC_TAG_INFO[t].name}</span>)}
            {levelLocked && item.levelRequirement && (
              <span className="flex items-center gap-1 text-[color:var(--gu-danger-hi)]"><Icon name="lock" size={16} />{item.levelRequirement}. seviyede açılır</span>
            )}
            {!levelLocked && !owned && !canAfford && <span className="text-[color:var(--gu-danger-hi)]">Altının yetmiyor</span>}
          </span>
        </span>
      </span>
    </button>
  );
}
