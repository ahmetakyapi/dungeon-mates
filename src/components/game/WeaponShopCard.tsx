'use client';

import {
  CLASS_STATS,
  WEAPON_BY_ID,
  WEAPON_RARITY,
  type PlayerClass,
  type ShopItem,
} from '../../../shared/types';
import type { CSSProperties } from 'react';
import { WeaponIcon } from './hud/WeaponHud';
import { PixelIcon } from './ui';
import { formatCount } from '@/lib/format';

type WeaponShopCardProps = {
  item: ShopItem;
  playerClass?: PlayerClass;
  playerWeapon?: string;
  canAfford: boolean;
  purchased: boolean;
  onBuy: () => void;
};

/** The weapon on the merchant's counter. Only its own class can buy it. */
export function WeaponShopCard({ item, playerClass, playerWeapon, canAfford, purchased, onBuy }: WeaponShopCardProps) {
  const def = item.weaponId ? WEAPON_BY_ID[item.weaponId] : undefined;
  if (!def) return null;
  const rarity = WEAPON_RARITY[def.rarity];
  const wrongClass = playerClass !== undefined && def.class !== playerClass;
  const owned = purchased || playerWeapon === def.id;
  const disabled = wrongClass || owned || !canAfford;
  const note = owned
    ? 'Kuşanıldı'
    : wrongClass
      ? `Yalnız ${CLASS_STATS[def.class].label} kuşanabilir`
      : 'Elindeki silahın yerini alır';

  return (
    <section>
      <div className="mb-2 flex flex-wrap items-baseline gap-x-3">
        <h3 className="gu-display text-[24px] text-[color:var(--gu-torch)]">Silah</h3>
        <p className="gu-label">Elindekinin yerini alır, yalnız kendi sınıfı kuşanır.</p>
      </div>
      <button
        type="button"
        onClick={onBuy}
        disabled={disabled}
        className="gu-panel gu-card w-full gap-1.5 p-3"
        data-tone="class"
        data-flat=""
        style={{ ['--c' as string]: owned ? 'var(--gu-good)' : disabled ? 'var(--gu-stone-lo)' : rarity.color } as CSSProperties}
      >
        <span className="flex w-full items-center gap-3">
          <span className="gu-avatar flex items-center justify-center" style={{ ['--c' as string]: rarity.color, width: 56, height: 56 } as CSSProperties}>
            <WeaponIcon id={def.id} scale={2} />
          </span>
          <span className="min-w-0 flex-1 text-left">
            <span className="flex items-baseline justify-between gap-2">
              <span className="text-[16px] font-semibold leading-tight" style={{ color: rarity.color }}>{def.name}</span>
              <span
                className="gu-num flex flex-none items-center gap-1 text-[15px] font-semibold"
                style={{ color: owned ? 'var(--gu-good)' : canAfford && !wrongClass ? 'var(--gu-gold)' : 'var(--gu-danger-hi)' }}
              >
                {owned ? 'Kuşanıldı' : <><PixelIcon name="coin" size={12} />{formatCount(item.cost)}</>}
              </span>
            </span>
            <span className="mt-0.5 block text-[14px] leading-snug text-[color:var(--gu-parch)]">{def.effect}</span>
            <span className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] font-medium">
              <span style={{ color: rarity.color }}>{rarity.label}</span>
              <span className="text-[color:var(--gu-dim)]">{CLASS_STATS[def.class].label}</span>
              {!owned && <span style={{ color: wrongClass ? 'var(--gu-danger-hi)' : 'var(--gu-dim)' }}>{note}</span>}
            </span>
          </span>
        </span>
      </button>
    </section>
  );
}
