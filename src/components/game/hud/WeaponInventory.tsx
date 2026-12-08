'use client';

// Silah envanteri — sağ sütunda küçük çip ("Envanter · n", I) ve açılınca panel:
// elindeki silah + envanterdekiler (`PlayerState.weaponBag`, en çok `WEAPON_BAG_SIZE`).
// Bir yuvanın üstüne gelince / dokununca iki sütunlu karşılaştırma açılır; tık (ya da
// 1/2/3, kart şeridi açık değilken) kuşanır: `player:equip_weapon`, kural sunucuda
// (`server/LootDirector.ts`). Panel hareketi kesmez ve dünyayı durdurmaz; I, Esc ya da
// kapatma düğmesi kapatır. Envanter boşken çip de yok (HUD sade kalır).

import type { CSSProperties } from 'react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  WEAPON_BY_ID,
  WEAPON_RARITY,
  resolveWeapon,
  sanitizeWeaponBag,
  type PlayerState,
} from '../../../../shared/types';
import { useHudWindow } from '@/lib/hud-windows';
import { Icon, KeyHint } from '../ui';
import { WeaponCompareCard, WeaponIcon } from './WeaponHud';
import { compareWeapons } from './weaponCompare';
import { isBound } from '@/lib/keybind-store';
import { useKeyLabel } from '@/hooks/useKeyBinding';

const SLOT_CODES: Record<string, number> = { Digit1: 0, Digit2: 1, Digit3: 2, Numpad1: 0, Numpad2: 1, Numpad3: 2 };

function typing(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
}

/** Another dialog owns the keys (card strip, pause, shop…). */
function keysTaken(): boolean {
  const root = document.documentElement;
  return root.hasAttribute('data-dm-pick') || !!document.querySelector('[role="dialog"][aria-modal="true"]');
}

type Props = {
  player: PlayerState;
  isTouchDevice: boolean;
  onEquip: (weaponId: string) => void;
};

export function WeaponInventory({ player, isTouchDevice, onEquip }: Props) {
  const current = resolveWeapon(player.class, player.weapon);
  const bagKey = (player.weaponBag ?? []).join(',');
  const bag = useMemo(
    () => sanitizeWeaponBag(player.class, current.id, player.weaponBag),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [player.class, current.id, bagKey],
  );
  const [open, setOpen] = useState(false);
  const invKey = useKeyLabel('inventory');
  const [focus, setFocus] = useState(0);
  const [sent, setSent] = useState<string | null>(null);
  // An open panel is a window: the card strip folds under it and comes back after.
  useHudWindow('inventory', open && bag.length > 0 && player.alive);

  // Empty bag (new run, other class) closes the panel.
  useEffect(() => { if (bag.length === 0) setOpen(false); }, [bag.length]);
  useEffect(() => { if (focus >= bag.length) setFocus(0); }, [bag.length, focus]);
  // The server answered (the weapon in hand changed): the hand is free again.
  useEffect(() => { setSent(null); }, [current.id]);

  const equip = useCallback((id: string) => {
    if (sent) return;
    setSent(id);
    onEquip(id);
    window.setTimeout(() => setSent((s) => (s === id ? null : s)), 900);
  }, [onEquip, sent]);

  // I toggles; while open 1/2/3 equip that slot (not while the card strip owns the digits), Esc closes.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return;
      if (isBound('inventory', e.code)) {
        if (!open && (bag.length === 0 || keysTaken())) return;
        e.preventDefault();
        setOpen((v) => !v);
        return;
      }
      if (!open) return;
      const idx = SLOT_CODES[e.code];
      if (idx !== undefined && idx < bag.length && !document.documentElement.hasAttribute('data-dm-pick')) {
        e.preventDefault();
        setFocus(idx);
        equip(bag[idx]);
      }
    };
    // Capture: Esc closes the panel before the pause menu's handler sees it.
    const onEsc = (e: KeyboardEvent) => {
      if (!open || e.key !== 'Escape' || e.repeat || typing(e.target)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keydown', onEsc, true);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keydown', onEsc, true);
    };
  }, [open, bag, equip]);

  if (bag.length === 0 || !player.alive) return null;

  const focusId = bag[Math.min(focus, bag.length - 1)];
  const focusDef = WEAPON_BY_ID[focusId];

  return (
    <div className="gh-inv-wrap" data-touch={isTouchDevice ? '' : undefined}>
      <button
        type="button"
        className="gu-chip gh-inv-chip gu-hud-tap pointer-events-auto"
        data-open={open ? '' : undefined}
        onClick={() => setOpen((v) => !v)}
        onMouseDown={(e) => e.preventDefault()}
        aria-expanded={open}
        aria-label={`Envanter, ${bag.length} silah`}
        data-testid="weapon-bag-chip"
        style={{ ['--c' as string]: WEAPON_RARITY[current.rarity].color } as CSSProperties}
      >
        <WeaponIcon id={current.id} scale={0.75} />
        <span>Envanter</span>
        <span className="gu-num">{bag.length}</span>
        {!isTouchDevice && <KeyHint>{invKey}</KeyHint>}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            className="gh-inv-panel gh-frame pointer-events-auto"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.16 }}
            role="region"
            aria-label="Silah Envanteri"
            data-testid="weapon-inventory"
          >
            <div className="gh-inv-head">
              <b>Silah Envanteri</b>
              <span className="gh-inv-sub">{isTouchDevice ? 'Seç, sonra Kuşan' : 'Tıkla ya da 1/2/3 ile kuşan'}</span>
              <button type="button" className="gh-inv-close" onClick={() => setOpen(false)} onMouseDown={(e) => e.preventDefault()}
                aria-label="Envanteri Kapat">
                <Icon name="x" size={14} />{!isTouchDevice && <KeyHint>{invKey}</KeyHint>}
              </button>
            </div>
            <div className="gh-inv-slots" style={{ gridTemplateColumns: `repeat(${bag.length + 1}, minmax(0, 1fr))` }}>
              <div className="gh-inv-slot" data-hand="" style={{ ['--c' as string]: WEAPON_RARITY[current.rarity].color } as CSSProperties}>
                <WeaponIcon id={current.id} scale={isTouchDevice ? 1 : 1.5} />
                <span className="gh-inv-slot-text"><b>{current.name}</b><span>Elde</span></span>
              </div>
              {bag.map((id, i) => {
                const def = WEAPON_BY_ID[id];
                if (!def) return null;
                const r = WEAPON_RARITY[def.rarity];
                const cmp = compareWeapons(player.class, player.attack, current, def);
                return (
                  <button
                    key={id}
                    type="button"
                    className="gh-inv-slot"
                    data-focus={i === focus ? '' : undefined}
                    data-busy={sent === id ? '' : undefined}
                    style={{ ['--c' as string]: r.color } as CSSProperties}
                    onMouseDown={(e) => e.preventDefault()}
                    onPointerEnter={(e) => { if (e.pointerType === 'mouse') setFocus(i); }}
                    onClick={() => {
                      // Touch: the first tap shows the comparison, the Kuşan button equips.
                      if (isTouchDevice && i !== focus) { setFocus(i); return; }
                      equip(id);
                    }}
                    aria-label={`${def.name} kuşan`}
                    data-testid="weapon-bag-slot"
                  >
                    <WeaponIcon id={id} scale={isTouchDevice ? 1 : 1.5} />
                    <span className="gh-inv-slot-text">
                      <b>{def.name}</b>
                      <span data-up={cmp.dpsPct >= 0 ? '' : undefined}>{cmp.dpsPct >= 0 ? '▲' : '▼'} {cmp.short}</span>
                    </span>
                    {!isTouchDevice && <KeyHint className="gh-inv-key">{i + 1}</KeyHint>}
                  </button>
                );
              })}
            </div>
            {focusDef && <WeaponCompareCard player={player} next={focusDef} nextLabel={isTouchDevice ? 'Seçili' : 'Envanterde'} compact={isTouchDevice} />}
            {isTouchDevice && focusDef && (
              <button type="button" className="gh-inv-equip" onClick={() => equip(focusId)} disabled={!!sent}>
                Kuşan: {focusDef.name}
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
