'use client';

// Silah arayüzü: yerdeki silahın karşılaştırma kartı (yalnız kendiliğinden
// alınamayan silah için: başka sınıfın, co-op'ta zarı süren ya da başkasına
// ayrılmış), kuşanma / envantere ekleme bildirimi ve karşılaştırma kartı
// (`WeaponCompareCard`, envanter paneli de kullanır). Silahın kendisi sunucuda
// kendiliğinden alınır (`server/LootDirector.ts`); burası yalnız gösterir.
// Ad, nadirlik, etki satırı ve formüller `shared/weapons.ts`'ten okunur.

import type { CSSProperties } from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  CLASS_STATS,
  WEAPON_BY_ID,
  WEAPON_PICKUP_RADIUS,
  WEAPON_RARITY,
  resolveWeapon,
  sanitizeWeaponBag,
  type CoopState,
  type LootState,
  type PlayerState,
  type WeaponDef,
} from '../../../../shared/types';
import { WEAPON_ICON_SIZE, drawWeaponIcon } from '@/game/renderer/HeroWeapons';
import { useSound } from '@/hooks/useSound';
import { compareWeapons } from './weaponCompare';
import { useKeyLabel } from '@/hooks/useKeyBinding';

const TOAST_MS = 3200;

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

const ARROW = { 1: '▲', [-1]: '▼', 0: '' } as const;

/**
 * İki sütunlu karşılaştırma: solda "Şu an" (elindeki), sağda yeni (yerdeki ya da
 * envanterdeki). Üstte tek satır hüküm, satırlarda iki tarafın mutlak değerleri,
 * yeni tarafta oyuncunun gözünden ▲/▼ (bekleme kısalırsa yeşil). Telefonda
 * (`compact`) etki metni yok, yalnız satırlar.
 */
export function WeaponCompareCard({
  player, next, nextLabel = 'Yeni', compact = false, status,
}: {
  player: PlayerState;
  next: WeaponDef;
  nextLabel?: string;
  compact?: boolean;
  /** Kartın altında tek satır (ör. "Zar Sürüyor"). */
  status?: string;
}) {
  const cur = resolveWeapon(player.class, player.weapon);
  const cmp = useMemo(() => compareWeapons(player.class, player.attack, cur, next), [player.class, player.attack, cur, next]);
  const curR = WEAPON_RARITY[cur.rarity];
  const nextR = WEAPON_RARITY[next.rarity];
  return (
    <div className="gh-wcmp" data-compact={compact ? '' : undefined} data-testid="weapon-compare"
      style={{ ['--c' as string]: nextR.color, ['--g' as string]: nextR.glow } as CSSProperties}>
      <p className="gh-wcmp-verdict" data-up={cmp.upgrade ? '' : undefined}>
        <span aria-hidden>{cmp.upgrade ? '▲' : '▼'}</span>
        <b>{cmp.verdict}</b>
        <span className="gh-wcmp-detail">{cmp.detail}</span>
      </p>
      <div className="gh-wcmp-grid">
        <span />
        <div className="gh-wcmp-head" style={{ ['--c' as string]: curR.color } as CSSProperties}>
          <span className="gh-wcmp-tag">Şu an</span>
          <span className="gh-wcmp-name"><WeaponIcon id={cur.id} scale={compact ? 1 : 1.5} /><b>{cur.name}</b></span>
          {!compact && <span className="gh-wcmp-rarity">{curR.label}</span>}
        </div>
        <div className="gh-wcmp-head" data-new="">
          <span className="gh-wcmp-tag">{nextLabel}</span>
          <span className="gh-wcmp-name"><WeaponIcon id={next.id} scale={compact ? 1 : 1.5} /><b>{next.name}</b></span>
          {!compact && <span className="gh-wcmp-rarity">{nextR.label}</span>}
        </div>
        {!compact && (<>
          <span />
          <span className="gh-wcmp-effect">{cur.effect}</span>
          <span className="gh-wcmp-effect">{next.effect}</span>
        </>)}
        {cmp.rows.map((row) => (
          <div key={row.label} className="contents">
            <span className="gh-wcmp-label">{row.label}{compact && row.unit && <small> ({row.unit})</small>}</span>
            <span className="gh-wcmp-val">{row.cur}{!compact && row.unit && ` ${row.unit}`}</span>
            <span className="gh-wcmp-val" data-dir={row.dir}>
              {row.next}{!compact && row.unit && ` ${row.unit}`}{row.dir !== 0 && <i aria-label={row.dir > 0 ? 'daha iyi' : 'daha kötü'}>{ARROW[row.dir]}</i>}
            </span>
          </div>
        ))}
      </div>
      {status && <p className="gh-wcmp-status">{status}</p>}
    </div>
  );
}

type NearWeapon = { lootId: string; def: WeaponDef; usable: boolean };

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
      best = { lootId: id, def, usable };
    }
  }
  return best;
}

/** Kendi sınıfının silahı neden kendiliğinden alınmıyor? (co-op zarı / ayırma) Yoksa null: alınacak. */
function blockedReason(lootId: string, playerId: string, coop: CoopState | undefined, tick: number,
  players: Record<string, PlayerState>): string | null {
  if (!coop) return null;
  for (const r of coop.rolls) {
    if (r.lootId === lootId && r.roll === 0) return 'Zar Sürüyor · İhtiyaç ya da Pas Seç';
  }
  for (const c of coop.claims) {
    if (c.lootId === lootId && c.until > tick && c.owner !== playerId) {
      return `${players[c.owner]?.name ?? 'Arkadaşın'} İçin Ayrıldı`;
    }
  }
  return null;
}

type Toast = { key: string; def: WeaponDef; kind: 'equipped' | 'bagged'; other?: WeaponDef; short: string; up: boolean };

type WeaponHudProps = {
  player: PlayerState;
  loot: Record<string, LootState>;
  coop?: CoopState;
  tick: number;
  players: Record<string, PlayerState>;
  isTouchDevice?: boolean;
};

export function WeaponHud({ player, loot, coop, tick, players, isTouchDevice = false }: WeaponHudProps) {
  const invKey = useKeyLabel('inventory');
  const current = resolveWeapon(player.class, player.weapon);
  const sound = useSound();

  const nearby = useMemo(
    () => (player.alive ? findNearWeapon(player, loot) : null),
    // Position and loot change every state packet; the scan is a handful of items.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [player.position.x, player.position.y, player.class, player.alive, loot],
  );
  // Only a weapon that will not be taken on its own gets a card: another class's,
  // or (co-op) one under a roll or reserved for someone else.
  const blocked = nearby?.usable ? blockedReason(nearby.lootId, player.id, coop, tick, players) : null;
  const prompt = nearby && (!nearby.usable || blocked) ? nearby : null;

  // Kuşanma / envanter bildirimi: durum farkından (sınıf aynıyken silah ya da envanter değişirse).
  const bagKey = (player.weaponBag ?? []).join(',');
  const [toast, setToast] = useState<Toast | null>(null);
  const prevRef = useRef<{ cls: string; id: string; bag: string[] }>({ cls: player.class, id: current.id, bag: player.weaponBag ?? [] });
  useEffect(() => {
    const prev = prevRef.current;
    const bag = sanitizeWeaponBag(player.class, current.id, player.weaponBag);
    prevRef.current = { cls: player.class, id: current.id, bag };
    if (prev.cls !== player.class) return;
    let next: Toast | null = null;
    if (prev.id !== current.id) {
      const old = WEAPON_BY_ID[prev.id];
      const cmp = old ? compareWeapons(player.class, player.attack, old, current) : null;
      next = {
        key: `e:${current.id}:${Date.now()}`, def: current, kind: 'equipped',
        other: old && bag.includes(old.id) ? old : undefined, short: cmp?.short ?? '', up: cmp ? cmp.dpsPct >= 0 : true,
      };
    } else {
      const added = bag.find((id) => !prev.bag.includes(id));
      const def = added ? WEAPON_BY_ID[added] : undefined;
      if (def) {
        const cmp = compareWeapons(player.class, player.attack, current, def);
        next = { key: `b:${def.id}:${Date.now()}`, def, kind: 'bagged', short: cmp.short, up: cmp.dpsPct >= 0 };
      }
    }
    if (!next) return;
    setToast(next);
    // The jingle says how good the find was: two notes, an arpeggio, a fanfare.
    sound.playLootJingle(next.def.rarity);
    const timer = setTimeout(() => setToast(null), TOAST_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current.id, player.class, bagKey]);

  const promptRarity = prompt ? WEAPON_RARITY[prompt.def.rarity] : null;

  return (
    <>
      {/* Alınamayan silahın kartı. The wrapper centres; the card only animates (motion owns its transform).
          On touch the bottom half belongs to the on-canvas buttons, so it hangs just under the HUD band. */}
      <div
        className={`pointer-events-none absolute inset-x-0 z-30 flex justify-center ${isTouchDevice ? '' : 'bottom-[17%]'}`}
        style={isTouchDevice ? { top: 'calc(var(--hud-band-end, 22%) + 6px)' } : undefined}
        data-weapon-prompt-slot
        data-touch={isTouchDevice ? '' : undefined}
      >
      <AnimatePresence>
        {prompt && promptRarity && (
          <motion.div
            key={prompt.def.id}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6 }}
            transition={{ duration: 0.16 }}
            className="pointer-events-none"
            data-testid="weapon-prompt"
          >
            {prompt.usable ? (
              <WeaponCompareCard player={player} next={prompt.def} compact={isTouchDevice} status={blocked ?? undefined} />
            ) : (
              <div className="gh-wcmp-foreign" style={{ ['--c' as string]: promptRarity.color } as CSSProperties}>
                <WeaponIcon id={prompt.def.id} scale={1} />
                <b>{prompt.def.name}</b>
                <span>· Yalnız {CLASS_STATS[prompt.def.class].label} Kuşanabilir</span>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
      </div>

      {/* Kuşanma / envanter bildirimi */}
      {/* Desktop: above the action bar, where the weapon card sits (the top belongs to floor and story cards). */}
      {/* Touch: just under the HUD band (the bottom belongs to the thumb controls and the floor card). */}
      <div className={`pointer-events-none absolute inset-x-0 z-30 flex justify-center ${isTouchDevice ? '' : 'bottom-[17%]'}`}
        style={isTouchDevice ? { top: 'calc(var(--hud-band-end, 22%) + 6px)' } : undefined}
        data-weapon-prompt-slot={isTouchDevice ? undefined : ''}>
      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast.key}
            initial={{ opacity: 0, y: -10, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            className="gh-wtoast"
            style={{ ['--c' as string]: WEAPON_RARITY[toast.def.rarity].color } as CSSProperties}
            role="status"
            data-testid="weapon-toast"
          >
            <WeaponIcon id={toast.def.id} scale={1} />
            <span>
              {toast.kind === 'equipped' ? 'Kuşanıldı: ' : 'Envantere Eklendi: '}
              <b>{toast.def.name}</b>
              {toast.short && <em data-up={toast.up ? '' : undefined}> {toast.up ? '▲' : '▼'} {toast.short}</em>}
              {toast.kind === 'equipped' && toast.other && <span className="gh-wtoast-dim"> · Envanterde: {toast.other.name}</span>}
              {toast.kind === 'bagged' && <span className="gh-wtoast-dim"> · {isTouchDevice ? 'Envanterden seç' : `${invKey} ile seç`}</span>}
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
