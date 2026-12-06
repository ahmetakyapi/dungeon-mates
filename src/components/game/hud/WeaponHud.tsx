'use client';

// Silah arayüzü — tek parça, kendi içinde: kuşanılı silah yuvası, yerdeki
// silahın karşılaştırma ipucu ve kuşanma bildirimi. HUD yalnız bunu monte eder.
// Ad, nadirlik, etki satırı ve çarpanlar `shared/weapons.ts`'ten okunur.

import type { CSSProperties } from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  CLASS_STATS,
  WEAPON_BY_ID,
  WEAPON_PICKUP_RADIUS,
  WEAPON_RARITY,
  formatWeaponMult,
  resolveWeapon,
  type LootState,
  type PlayerState,
  type WeaponDef,
} from '../../../../shared/types';
import { WEAPON_ICON_SIZE, drawWeaponIcon } from '@/game/renderer/HeroWeapons';
import { useSound } from '@/hooks/useSound';

const TOAST_MS = 2600;

/**
 * 24×24 silah ikonu, `scale` büyütmeyle. Vektör ikon cihaz yoğunluğunda
 * pişer (önbellekli); kimlik ya da boy değişince bir kez çizilir.
 */
export function WeaponIcon({ id, scale = 2 }: { id: string; scale?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const size = WEAPON_ICON_SIZE * scale;
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);
    drawWeaponIcon(ctx, id, 0, 0, scale, dpr);
  }, [id, scale, size]);
  return (
    <canvas
      ref={ref}
      width={size}
      height={size}
      aria-hidden
      className="block shrink-0"
      style={{ width: size, height: size }}
    />
  );
}

/** "Hasar +%45 · Bekleme +%50 · Menzil −%15" — yalnız değişenler. */
function statParts(def: WeaponDef, current: WeaponDef): { label: string; text: string; better: boolean }[] {
  const parts: { label: string; text: string; better: boolean }[] = [];
  const add = (label: string, next: number, prev: number, higherIsBetter: boolean): void => {
    const text = formatWeaponMult(next / prev);
    if (text) parts.push({ label, text, better: next > prev === higherIsBetter });
  };
  add('Hasar', def.damageMult, current.damageMult, true);
  add('Bekleme', def.cooldownMult, current.cooldownMult, false);
  add('Menzil', def.rangeMult, current.rangeMult, true);
  return parts;
}

type NearWeapon = { def: WeaponDef; usable: boolean };

function findNearWeapon(player: PlayerState, loot: Record<string, LootState>): NearWeapon | null {
  let best: NearWeapon | null = null;
  let bestScore = Infinity;
  const maxSq = WEAPON_PICKUP_RADIUS * WEAPON_PICKUP_RADIUS;
  for (const id in loot) {
    const item = loot[id];
    if (item.type !== 'weapon' || !item.weaponId) continue;
    const def = WEAPON_BY_ID[item.weaponId];
    if (!def) continue;
    const dx = item.position.x - player.position.x;
    const dy = item.position.y - player.position.y;
    const dSq = dx * dx + dy * dy;
    if (dSq > maxSq) continue;
    const usable = def.class === player.class;
    // A weapon this player can take always wins over one they cannot.
    const score = dSq + (usable ? 0 : 100);
    if (score < bestScore) {
      bestScore = score;
      best = { def, usable };
    }
  }
  return best;
}

type WeaponHudProps = {
  player: PlayerState;
  loot: Record<string, LootState>;
  isTouchDevice?: boolean;
};

export function WeaponHud({ player, loot, isTouchDevice = false }: WeaponHudProps) {
  const current = resolveWeapon(player.class, player.weapon);
  const rarity = WEAPON_RARITY[current.rarity];
  const sound = useSound();

  const nearby = useMemo(
    () => (player.alive ? findNearWeapon(player, loot) : null),
    // Position and loot change every state packet; the scan is a handful of items.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [player.position.x, player.position.y, player.class, player.alive, loot],
  );

  // Kuşanma bildirimi: sınıf aynıyken silah değişirse (ilk yükleme ve sınıf seçimi hariç).
  const [toast, setToast] = useState<WeaponDef | null>(null);
  const prevRef = useRef<{ cls: string; id: string }>({ cls: player.class, id: current.id });
  useEffect(() => {
    const prev = prevRef.current;
    prevRef.current = { cls: player.class, id: current.id };
    if (prev.cls !== player.class || prev.id === current.id) return;
    setToast(current);
    // The jingle says how good the find was: two notes, an arpeggio, a fanfare.
    sound.playLootJingle(current.rarity);
    const timer = setTimeout(() => setToast(null), TOAST_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current.id, player.class]);

  const parts = nearby ? statParts(nearby.def, current) : [];
  const nearRarity = nearby ? WEAPON_RARITY[nearby.def.rarity] : null;

  return (
    <>
      {/* Yerdeki silahın ipucu */}
      {/* The wrapper centres; the card only animates (motion owns its transform).
          On touch the bottom half belongs to the on-canvas buttons, so a compact one-line card hangs
          just under the HUD band (the full card covered the hero and stacked with story cards). */}
      <div
        className={`pointer-events-none absolute inset-x-0 z-30 flex justify-center ${isTouchDevice ? '' : 'bottom-[17%]'}`}
        style={isTouchDevice ? { top: 'calc(var(--hud-band-end, 22%) + 6px)' } : undefined}
        data-weapon-prompt-slot
        data-touch={isTouchDevice ? '' : undefined}
      >
      <AnimatePresence>
        {nearby && nearRarity && (
          <motion.div
            key={nearby.def.id}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6 }}
            transition={{ duration: 0.16 }}
            className={`pointer-events-none border-2 bg-[#0b0d14]/95 ${isTouchDevice ? 'w-auto max-w-[min(26rem,calc(100vw-1.5rem))] px-2.5 py-1.5' : 'w-[min(21rem,calc(100vw-1.5rem))] p-3'}`}
            style={{ borderColor: nearRarity.color, boxShadow: `0 0 0 2px #05060a, 0 0 18px ${nearRarity.glow}66` }}
            data-testid="weapon-prompt"
          >
            {isTouchDevice ? (
              <div className="flex items-center gap-2">
                <WeaponIcon id={nearby.def.id} scale={1} />
                <span className="font-body text-[13.5px] font-bold leading-tight" style={{ color: nearRarity.color }}>{nearby.def.name}</span>
                {parts.length > 0 && (
                  <span className="dm-label flex gap-x-2 font-mono">
                    {parts.map((part) => (
                      <span key={part.label} className={part.better ? 'text-emerald-300' : 'text-rose-300'}>{part.label} {part.text}</span>
                    ))}
                  </span>
                )}
                <span className="dm-label shrink-0 font-semibold text-zinc-100">
                  {nearby.usable ? '· El düğmesiyle kuşan' : `· Yalnız ${CLASS_STATS[nearby.def.class].label}`}
                </span>
              </div>
            ) : (<>
            <div className="flex items-start gap-3">
              <WeaponIcon id={nearby.def.id} scale={2} />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-body text-[15px] font-bold leading-tight" style={{ color: nearRarity.color }}>
                    {nearby.def.name}
                  </span>
                  <span className="dm-label shrink-0" style={{ color: nearRarity.color }}>{nearRarity.label}</span>
                </div>
                <p className="dm-label mt-0.5 text-zinc-200">{nearby.def.effect}</p>
                {parts.length > 0 && (
                  <p className="dm-label mt-1 flex flex-wrap gap-x-3 font-mono">
                    {parts.map((part) => (
                      <span key={part.label} className={part.better ? 'text-emerald-300' : 'text-rose-300'}>
                        {part.label} {part.text}
                      </span>
                    ))}
                  </p>
                )}
              </div>
            </div>
            <div className="mt-2 flex items-center gap-2 border-t border-white/10 pt-2">
              <WeaponIcon id={current.id} scale={1} />
              <p className="dm-label min-w-0 flex-1 text-zinc-400">
                <span className="text-zinc-300">Şu an: </span>
                <span style={{ color: rarity.color }}>{current.name}</span>
                <span> · {current.effect}</span>
              </p>
            </div>
            <p className="dm-label mt-2 text-center font-semibold text-zinc-100">
              {nearby.usable
                ? '[R] Kuşan, eskisi yerde kalır'
                : `Yalnız ${CLASS_STATS[nearby.def.class].label} kuşanabilir`}
            </p>
            </>)}
          </motion.div>
        )}
      </AnimatePresence>
      </div>

      {/* Kuşanma bildirimi */}
      <div className={`pointer-events-none absolute inset-x-0 z-30 flex justify-center ${isTouchDevice ? 'top-[58%]' : 'top-[22%]'}`}>
      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, y: -10, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            className="pointer-events-none flex items-center gap-2 border-2 bg-[#0b0d14]/95 py-1.5 pl-2 pr-4"
            style={{ borderColor: WEAPON_RARITY[toast.rarity].color }}
            role="status"
            data-testid="weapon-toast"
          >
            <WeaponIcon id={toast.id} scale={1} />
            <span className="dm-label font-semibold text-zinc-100">
              Kuşandın: <span style={{ color: WEAPON_RARITY[toast.rarity].color }}>{toast.name}</span>
            </span>
          </motion.div>
        )}
      </AnimatePresence>
      </div>
    </>
  );
}

/** The equipped weapon, in flow inside a HUD column (under the player frame, or the map on a phone). */
export function WeaponSlot({ player, compact = false }: { player: PlayerState; compact?: boolean }) {
  const current = resolveWeapon(player.class, player.weapon);
  const rarity = WEAPON_RARITY[current.rarity];
  return (
    <div
      className="gu-panel gu-weapon"
      data-hud=""
      data-compact={compact ? '' : undefined}
      style={{ ['--c' as string]: rarity.color } as CSSProperties}
      data-testid="weapon-slot"
      title={`${current.name} · ${rarity.label}${current.effect ? ` · ${current.effect}` : ''}`}
    >
      <span className="gu-weapon-icon"><WeaponIcon id={current.id} scale={compact ? 1 : 2} /></span>
      <span className="min-w-0">
        <span className="gu-weapon-name">{current.name}</span>
        {!compact && <span className="gu-weapon-rarity">{rarity.label}</span>}
      </span>
    </div>
  );
}
