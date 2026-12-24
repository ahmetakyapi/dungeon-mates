'use client';

import { useMemo, useState, useCallback, useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import type { PlayerState, GameState, PlayerClass, MonsterType, FloorModifier, DifficultyId, BlessingId } from '../../../shared/types';
import { ABILITY_MANA_COSTS, BASIC_ATTACK_MANA, DODGE_MANA_COST, CLASS_SKILLS, CLASS_STATS, DEFAULT_DIFFICULTY, DEFAULT_MODE, isBossMonster, SECONDARY_MANA_COSTS, SECONDARY_MAX_COOLDOWNS, TICK_RATE, WEAPON_RARITY, difficultyDef, floorTheme, monsterDisplay, resolveWeapon, ULTIMATE_UNLOCK_LEVEL } from '../../../shared/types';
import { KillFeed, createKillFeedEntry } from './KillFeed';
import type { KillFeedEntry } from './KillFeed';
import { ModeTag } from './ModeTag';
import { RoomStatus } from './hud/RoomStatus';
import { Minimap } from './hud/Minimap';
import { WeaponHud, WeaponIcon } from './hud/WeaponHud';
import { WeaponInventory } from './hud/WeaponInventory';
import { MoveHud } from './hud/MoveHud';
import { FloorHeader } from './hud/FloorHeader';
import { ModeHud } from './hud/ModeHud';
import { DuelScore } from './arena/DuelHud';
import { PowerHud } from './hud/PowerHud';
import { LockChip } from './hud/LockChip';
import { BossPhaseCard } from './hud/BossPhaseCard';
import { AbilityBar, type AbilitySlot } from './hud/AbilityBar';
import { BossBar, PartyFrames, PlayerFrame, findBoss, findMiniBoss } from './hud/Frames';
import { Icon, SkillIcon, type IconName } from './ui';
import { classSkillIcon } from '@/game/ui/skillIcons';
import { useKeyBindings, useKeyLabel, usePadInUse } from '@/hooks/useKeyBinding';
import { actionLabel } from '@/lib/keybind-store';
import { useLayoutSuggest } from '@/hooks/useLayoutSuggest';
import { clearHudBand, hudBand, writeHudColumn } from '@/game/renderer/hudBand';

const EASE = [0.22, 1, 0.36, 1] as const;
const TOAST_DURATION = 2400;
/** A toast that asks the player to do something reads longer. */
const TOAST_DURATION_LONG = 7000;
const MAX_TOASTS = 3;
/** Level at which the ultimate unlocks (server/entities/Player.ts). */
const ULTIMATE_LEVEL = ULTIMATE_UNLOCK_LEVEL;

// --- Toasts ---

type ToastTone = 'info' | 'good' | 'gold' | 'danger';
type Toast = { id: string; text: string; icon: IconName; tone: ToastTone };

const TOAST_COLOR: Record<ToastTone, string> = {
  info: 'var(--gu-mana)',
  good: 'var(--gu-good)',
  gold: 'var(--gu-gold)',
  danger: 'var(--gu-danger-hi)',
};

let toastIdCounter = 0;

function useToasts() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const addToast = useCallback((text: string, icon: IconName, tone: ToastTone, long = false) => {
    toastIdCounter += 1;
    const id = `toast_${toastIdCounter}`;
    setToasts((prev) => [...prev.slice(-(MAX_TOASTS - 1)), { id, text, icon, tone }]);
    const timer = setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
      timersRef.current.delete(id);
    }, long ? TOAST_DURATION_LONG : TOAST_DURATION);
    timersRef.current.set(id, timer);
  }, []);

  useEffect(() => {
    const timers = timersRef.current;
    return () => { for (const timer of timers.values()) clearTimeout(timer); };
  }, []);

  return { toasts, addToast };
}

/** What a picked-up item says. Numbers come from the server's event. */
const LOOT_TOAST: Record<string, { text: (v: number) => string; icon: IconName; tone: ToastTone }> = {
  health_potion: { text: (v) => `Can İksiri +${v}`, icon: 'heart', tone: 'good' },
  mana_potion: { text: (v) => `Mana İksiri +${v}`, icon: 'drop', tone: 'info' },
  damage_boost: { text: (v) => `Güç Artışı +${v} Saldırı`, icon: 'sword', tone: 'gold' },
  speed_boost: { text: () => 'Hız Artışı', icon: 'dash', tone: 'info' },
  gold: { text: (v) => `+${v} Altın`, icon: 'coin', tone: 'gold' },
};

/**
 * Events already shown, by identity. Seeded with whatever the list holds when
 * the HUD mounts, so a remount (shop, reconnect) does not replay old events.
 */
function useSeen<T extends object>(list: readonly T[] | undefined): WeakSet<T> {
  const ref = useRef<WeakSet<T> | null>(null);
  if (!ref.current) {
    ref.current = new WeakSet<T>();
    if (list) for (const e of list) ref.current.add(e);
  }
  return ref.current;
}

// --- Layout ---

export type HudLayout = 'wide' | 'portrait' | 'landscape';

/**
 * Which arrangement the screen can hold. `portrait` is a phone held upright:
 * the floor header drops under the player frame. `landscape` is a short, wide
 * phone: everything stays in the top row and the map shrinks.
 */
export function useHudLayout(): HudLayout {
  const [layout, setLayout] = useState<HudLayout>('wide');
  useEffect(() => {
    const read = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      setLayout(w < 700 && h >= w ? 'portrait' : h < 500 ? 'landscape' : 'wide');
    };
    read();
    window.addEventListener('resize', read);
    window.addEventListener('orientationchange', read);
    return () => {
      window.removeEventListener('resize', read);
      window.removeEventListener('orientationchange', read);
    };
  }, []);
  return layout;
}

/**
 * Publishes where the top HUD band ends, as CSS variables on <html>, so the
 * transient cards outside the HUD (floor notes, Kayıp Sayfa, "Oda Temizlendi",
 * toasts) sit under it instead of over the boss bar, the floor title or the map:
 * `--hud-tc-end` (bottom of the centre column: floor title + boss bar + room
 * status) and `--hud-band-end` (bottom of the whole top row, all three columns).
 */
function useHudBand(tl: HTMLElement | null, tc: HTMLElement | null, tr: HTMLElement | null): void {
  useEffect(() => {
    const root = document.documentElement;
    const els = [tl, tc, tr].filter((e): e is HTMLElement => !!e);
    if (els.length === 0) return;
    let raf = 0;
    const measure = () => {
      raf = 0;
      let band = 0;
      for (const e of els) band = Math.max(band, e.getBoundingClientRect().bottom);
      // Upright phone: the centre column lives inside the left one.
      const centre = tc ? tc.getBoundingClientRect().bottom : band;
      // [boss-side] Upright phone: the right column's chips (floor goal, Takım Hedefi,
      // Güç Küreleri) start below the boss bar and its phase card, which run under them
      // (they covered the bar's numbers). The map's own box ignores this margin: no loop.
      if (!tc && tl && tr) {
        const map = tr.querySelector('.gu-hud-map');
        let boss = 0;
        tl.querySelectorAll('.gh-boss, .gh-phase').forEach((b) => { boss = Math.max(boss, b.getBoundingClientRect().bottom); });
        const push = map && boss > 0 ? Math.max(0, Math.round(boss + 6 - map.getBoundingClientRect().bottom)) : 0;
        tr.style.setProperty('--tr-push', `${push}px`);
      }
      root.style.setProperty('--hud-tc-end', `${Math.round(centre)}px`);
      root.style.setProperty('--hud-band-end', `${Math.round(band)}px`);
      // The camera reads the same columns (renderer/hudBand.ts) and keeps the
      // local hero below them.
      hudBand.vw = window.innerWidth;
      hudBand.vh = window.innerHeight;
      writeHudColumn(hudBand.tl, tl);
      writeHudColumn(hudBand.tc, tc);
      writeHudColumn(hudBand.tr, tr);
      hudBand.version++;
    };
    const schedule = () => { if (!raf) raf = requestAnimationFrame(measure); };
    const ro = new ResizeObserver(schedule);
    for (const e of els) ro.observe(e);
    window.addEventListener('resize', schedule);
    measure();
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', schedule);
      if (raf) cancelAnimationFrame(raf);
      root.style.removeProperty('--hud-tc-end');
      root.style.removeProperty('--hud-band-end');
      clearHudBand();
    };
  }, [tl, tc, tr]);
}

// --- Main HUD ---

type HUDProps = {
  player: PlayerState;
  gameState: GameState;
  fps: number;
  showFps?: boolean;

  /** Remaining cooldown as a fraction, 0 = ready (matches abilityCooldownPct). */
  attackCooldownPct?: number;
  dodgeCooldownPct?: number;
  /** Swap the minimap's red danger marks for a colour-safe amber. */
  colorSafe?: boolean;
  abilityCooldownPct?: number;
  abilityActive?: boolean;
  playerClass?: PlayerClass;
  monsterKillEvents?: Array<{ monsterId: string; killerId: string; xp: number; monsterType: MonsterType }>;
  lootPickupEvents?: Array<{ playerId: string; lootType: string; value: number }>;
  isTouchDevice?: boolean;
  bossDialogue?: { bossType: string; dialogue: string; phase: number } | null;
  floorModifiers?: FloorModifier[];
  /** The run's difficulty tier, from game state. */
  difficulty?: DifficultyId;
  /** Blessings the local player has taken from shrines. */
  blessings?: BlessingId[];
  /** Opens the pause menu; the HUD draws the button so it lines up with its frames. */
  onPause?: () => void;
  /** Extra action-bar slots (an item, …) placed after the two class skills. */
  extraSlots?: AbilitySlot[];
  /** Extra chips for the floor header (the run's mode, …). */
  headerExtra?: ReactNode;
  /** Receives the right column's slot for the challenge tracker (ChallengeRuntime portals into it). */
  trackerSlot?: (el: HTMLDivElement | null) => void;
  /** [coop] Takım şeridi (hedef, uyum duyurusu, zar, oy, takım odası) — başlık sütununda, oda durumunun altında. */
  coopExtra?: ReactNode;
  /** [coop] Takım kararları (ödül oyu, silah zarı): sol sütunda parti çerçevelerinin altında (dik telefonda başlığın altında). */
  dockExtra?: ReactNode;
  /** [boss-fold] Sağ sütunda mücadele izleyicisinin altında (telefonda boss fazında Takım Hedefi). */
  sideExtra?: ReactNode;
  /** [loot] Envanterdeki silahı kuşan (`player:equip_weapon`). */
  onEquipWeapon?: (weaponId: string) => void;
  /** [coop] Sağ üst kümede duraklat düğmesinin yanındaki düğme (işaret çarkı). */
  topRightExtra?: ReactNode;
  /** [coop] Büyük haritaya tıklayınca takım işareti. */
  onMapPing?: (x: number, y: number) => void;
};

export function HUD({
  player, gameState, fps, showFps = false, attackCooldownPct = 0, dodgeCooldownPct = 0, colorSafe = false,
  abilityCooldownPct = 0, abilityActive = false, playerClass, monsterKillEvents, lootPickupEvents,
  isTouchDevice = false, bossDialogue, floorModifiers = [], difficulty = DEFAULT_DIFFICULTY, blessings,
  onPause, extraSlots, headerExtra, trackerSlot, coopExtra, dockExtra, sideExtra, onEquipWeapon, topRightExtra, onMapPing,
}: HUDProps) {
  const { toasts, addToast } = useToasts();
  const binds = useKeyBindings();
  const pad = usePadInUse(); // [pad] aygıt değişince yuva kapakları yeniden yazılır
  useLayoutSuggest(isTouchDevice, addToast);
  const layout = useHudLayout();
  const [tlEl, setTlEl] = useState<HTMLDivElement | null>(null);
  const [tcEl, setTcEl] = useState<HTMLDivElement | null>(null);
  const [trEl, setTrEl] = useState<HTMLDivElement | null>(null);
  useHudBand(tlEl, layout === 'portrait' ? null : tcEl, trEl);
  const [killFeedEntries, setKillFeedEntries] = useState<KillFeedEntry[]>([]);
  const [showLevelUp, setShowLevelUp] = useState(false);
  const [lastKiller, setLastKiller] = useState<string | null>(null);
  const [respawnCountdown, setRespawnCountdown] = useState(0);
  const wasAliveRef = useRef(player.alive);
  const prevLevelRef = useRef(player.level);

  const cls = playerClass ?? player.class;
  const isBossPhase = gameState.phase === 'boss';
  const floor = gameState.dungeon.currentFloor;
  const mode = gameState.mode ?? DEFAULT_MODE;
  const rooms = gameState.dungeon.rooms;

  const duelTeams = gameState.duel?.teams;
  const mates = useMemo(
    // [duel] Rakipler takım çerçevesinde değil (skor tablosu ve dünyadaki takım halkası onları gösterir).
    () => Object.values(gameState.players).filter((p) => p.id !== player.id
      && (!duelTeams || duelTeams[p.id] === duelTeams[player.id])),
    [gameState.players, player.id, duelTeams],
  );
  const playerCount = mates.length + 1;

  // The room the local player stands in — not the party's "current room".
  const hereIndex = useMemo(() => {
    const x = player.position.x;
    const y = player.position.y;
    for (let i = 0; i < rooms.length; i++) {
      const r = rooms[i];
      if (x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height) return i;
    }
    return -1;
  }, [rooms, player.position.x, player.position.y]);

  const monstersHere = useMemo(() => {
    const room = hereIndex >= 0 ? rooms[hereIndex] : null;
    if (!room) return 0;
    let n = 0;
    for (const id of room.monsterIds) if (gameState.monsters[id]?.alive) n++;
    return n;
  }, [rooms, hereIndex, gameState.monsters]);

  // In a fight the secondary panels (challenge list, floor-goal detail, coach
  // hints, team-room detail) fold into compact chips so the middle of the
  // screen stays the game's. Flag on <html> so panels outside the HUD can follow
  // (styles: game-ui.css `html[data-dm-combat]`). Released ~2.5 s after the
  // last awake monster nearby, so it doesn't flicker between swings.
  const awakeNear = useMemo(() => {
    if (isBossPhase) return true;
    const px = player.position.x, py = player.position.y;
    for (const id in gameState.monsters) {
      const m = gameState.monsters[id];
      if (!m.alive || m.targetPlayerId === null) continue;
      const dx = m.position.x - px, dy = m.position.y - py;
      if (dx * dx + dy * dy < 144) return true;
    }
    return false;
  }, [isBossPhase, gameState.monsters, player.position.x, player.position.y]);
  const [inCombat, setInCombat] = useState(false);
  useEffect(() => {
    if (awakeNear) { setInCombat(true); return; }
    const t = window.setTimeout(() => setInCombat(false), 2500);
    return () => window.clearTimeout(t);
  }, [awakeNear]);
  useEffect(() => {
    const root = document.documentElement;
    if (inCombat) root.setAttribute('data-dm-combat', '');
    else root.removeAttribute('data-dm-combat');
    return () => root.removeAttribute('data-dm-combat');
  }, [inCombat]);

  // Kuşatma'nın boss dalgası faz değiştirmez (yükleme ekranı açılmasın); çubuk yine görünür.
  const boss = isBossPhase || mode === 'horde' ? findBoss(gameState) : findMiniBoss(gameState, player.position);


  // Level up
  useEffect(() => {
    const prev = prevLevelRef.current;
    prevLevelRef.current = player.level;
    if (player.level > prev && prev > 0) {
      setShowLevelUp(true);
      const timer = setTimeout(() => setShowLevelUp(false), 2200);
      return () => clearTimeout(timer);
    }
  }, [player.level]);

  // Death: name the nearest living monster as the cause.
  useEffect(() => {
    if (!player.alive && wasAliveRef.current) {
      let nearest: string | null = null;
      let best = Infinity;
      for (const id in gameState.monsters) {
        const m = gameState.monsters[id];
        if (!m.alive) continue;
        const dx = m.position.x - player.position.x;
        const dy = m.position.y - player.position.y;
        const d = dx * dx + dy * dy;
        if (d < best) { best = d; nearest = m.championName || monsterDisplay(m.type).name; }
      }
      setLastKiller(nearest);
      // Mirrors SOLO_RESPAWN_DELAY_TICKS in server/entities/Player.ts; co-op has no
      // respawn — the bleed-out comes from the server (player.downTicks).
      setRespawnCountdown(gameState.isSolo ? 3 : 0);
    }
    wasAliveRef.current = player.alive;
  }, [player.alive, gameState.monsters, gameState.isSolo, player.position.x, player.position.y]);

  useEffect(() => {
    if (respawnCountdown <= 0) return;
    const timer = setTimeout(() => setRespawnCountdown((prev) => Math.max(0, prev - 1)), 1000);
    return () => clearTimeout(timer);
  }, [respawnCountdown]);

  const handleKillFeedExpire = useCallback((id: string) => {
    setKillFeedEntries((prev) => prev.filter((e) => e.id !== id));
  }, []);

  // Kill events → kill feed. Only kills worth a line: elites, champions and
  // bosses (a bat a teammate swatted is already a pop in the world and a tick
  // of the XP bar). The socket keeps the last ten events, so new ones are found
  // by identity, not by the list's length (that stopped after the tenth kill).
  const seenKills = useSeen(monsterKillEvents);
  useEffect(() => {
    if (!monsterKillEvents) return;
    for (const event of monsterKillEvents) {
      if (seenKills.has(event)) continue;
      seenKills.add(event);
      const killer = gameState.players[event.killerId];
      if (!killer) continue;
      const m = gameState.monsters[event.monsterId];
      const name = monsterDisplay(event.monsterType).name;
      const label = m?.championName ? m.championName : isBossMonster(event.monsterType) ? name : m?.eliteAffix ? `Elit ${name}` : null;
      if (!label) continue;
      const entry = createKillFeedEntry(killer.name, killer.class, label, event.xp);
      setKillFeedEntries((prev) => [...prev.slice(-2), entry]);
    }
  }, [monsterKillEvents, gameState.players, gameState.monsters, seenKills]);

  // Loot pickups → toasts (yours only; gold is left to the counter, which
  // already moves, so a magnet sweep does not stack "+3 Altın" lines).
  const seenLoot = useSeen(lootPickupEvents);
  useEffect(() => {
    if (!lootPickupEvents) return;
    for (const event of lootPickupEvents) {
      if (seenLoot.has(event)) continue;
      seenLoot.add(event);
      if (event.playerId !== player.id || event.lootType === 'gold') continue;
      const msg = LOOT_TOAST[event.lootType];
      if (msg) addToast(msg.text(event.value), msg.icon, msg.tone);
    }
  }, [lootPickupEvents, player.id, addToast, seenLoot]);

  // --- Action bar: plain data, one entry per action ---
  const skills = CLASS_SKILLS[cls];
  const classColor = CLASS_STATS[cls].color;
  const abilitySecs = Math.ceil(player.abilityCooldownTicks / TICK_RATE);
  const ultimateSecs = Math.ceil(player.ultimateCooldownTicks / TICK_RATE);
  // Second skill (C / right click): its own cooldown, and it needs mana.
  const ultimateLockedNow = player.level < ULTIMATE_LEVEL;
  const skill2Ticks = player.skill2CooldownTicks ?? 0;
  const skill2Pct = Math.min(1, skill2Ticks / SECONDARY_MAX_COOLDOWNS[cls]);
  const skill2Secs = Math.ceil(skill2Ticks / TICK_RATE);
  const skill2Cost = SECONDARY_MANA_COSTS[cls];
  // "Mana Yok" her yuvada gerçek bedelle (ustalık indirimi dahil): reddedilecek basış önceden görünür.
  const manaKeep = 1 - (player.manaCut ?? 0);
  const skill2Starved = skill2Ticks <= 0 && player.mana < Math.floor(skill2Cost * manaKeep);
  const abilityCost = Math.floor(ABILITY_MANA_COSTS[cls] * manaKeep);
  const abilityStarved = player.abilityCooldownTicks <= 0 && !abilityActive && player.mana < abilityCost;
  const attackStarved = player.mana < BASIC_ATTACK_MANA[cls];
  const dodgeStarved = player.mana < DODGE_MANA_COST;
  const ultimateStarved = !ultimateLockedNow && player.ultimateCooldownTicks <= 0 && !player.ultimateReady;
  const ultimateLocked = ultimateLockedNow;
  // A level gate opening is announced once (the slot itself plays its unlock
  // moment, AbilityBar): never on mount, so a reconnect at level 7 is quiet.
  const wasUltLocked = useRef(ultimateLocked);
  useEffect(() => {
    if (wasUltLocked.current && !ultimateLocked) addToast(`Yeni Yetenek: ${skills.ultimate.name}`, 'star', 'gold');
    wasUltLocked.current = ultimateLocked;
  }, [ultimateLocked, skills.ultimate.name, addToast]);
  const weapon = resolveWeapon(cls, player.weapon);
  const rarity = WEAPON_RARITY[weapon.rarity];
  const slots = useMemo<AbilitySlot[]>(() => [
    {
      // The attack slot is the weapon: its own vector icon, its rarity on hover.
      id: 'attack', keyLabel: actionLabel('attack'), label: 'Saldırı', color: classColor, primary: true, wide: true,
      iconNode: <WeaponIcon id={weapon.id} scale={1.875} />,
      cooldown: attackCooldownPct, starved: attackStarved ? 'Mana Yok' : undefined, quiet: true, codes: [binds.attack], buttons: [0],
      name: `${weapon.name} · ${rarity.label}`,
      title: `${weapon.name}: ${skills.attack}${weapon.effect ? ` ${weapon.effect}` : ''}`,
    },
    {
      id: 'ability', keyLabel: actionLabel('ability'), label: skills.ability.short, skill: classSkillIcon(cls, 'ability'), color: classColor,
      cooldown: abilityCooldownPct, seconds: abilitySecs, active: abilityActive, starved: abilityStarved ? 'Mana Yok' : undefined, codes: [binds.ability],
      name: `${skills.ability.name} · ${abilityCost} Mana`,
      title: `${skills.ability.name}: ${skills.ability.description}`,
    },
    {
      id: 'secondary', keyLabel: actionLabel('skill2'), label: skills.secondary.short, skill: classSkillIcon(cls, 'secondary'), color: classColor,
      cooldown: skill2Pct, seconds: skill2Secs, starved: skill2Starved ? 'Mana Yok' : undefined, codes: [binds.skill2], buttons: [2],
      name: `${skills.secondary.name} · ${skill2Cost} Mana`,
      title: `${skills.secondary.name}: ${skills.secondary.description} ${actionLabel('skill2')} ya da sağ tık.`,
    },
    ...(extraSlots ?? []),
    {
      id: 'ultimate', keyLabel: actionLabel('ultimate'), label: skills.ultimate.short, skill: classSkillIcon(cls, 'ultimate'), color: '#f5c04a',
      cooldown: ultimateLocked || player.ultimateCooldownTicks <= 0 ? 0 : 1, seconds: ultimateSecs, starved: ultimateStarved ? 'Mana Yok' : undefined, codes: [binds.ultimate],
      locked: ultimateLocked ? `Sv ${ULTIMATE_LEVEL}` : undefined,
      title: `${skills.ultimate.name}: ${skills.ultimate.description}`,
    },
  ], [cls, classColor, skills, weapon, rarity, attackCooldownPct, abilityCooldownPct, abilitySecs, abilityActive, skill2Pct, skill2Secs, skill2Starved, skill2Cost, extraSlots,
    ultimateLocked, player.ultimateCooldownTicks, ultimateStarved, abilityStarved, abilityCost, attackStarved, ultimateSecs, binds, pad]);
  const movement = useMemo<AbilitySlot[]>(() => [
    {
      id: 'dodge', keyLabel: actionLabel('dodge'), label: 'Takla', skill: 'dodge', color: '#67d6f0', small: true,
      cooldown: dodgeCooldownPct, starved: dodgeStarved ? 'Mana Yok' : undefined, codes: [binds.dodge], title: 'Takla: kısa bir an hasar almadan yuvarlanırsın',
    },
  ], [dodgeCooldownPct, dodgeStarved, binds, pad]);

  // HUD frames take the floor's own stone, the way the landing sections do.
  const theme = floorTheme(floor);
  const themeVars = {
    ['--gu-stone' as string]: theme.wall[1],
    ['--gu-stone-hi' as string]: theme.wall[3],
    ['--gu-stone-lo' as string]: theme.floor[0],
  } as CSSProperties;

  const tier = difficultyDef(difficulty);

  const header = (
    <>
      <FloorHeader
        floor={floor}
        mode={mode}
        rooms={rooms}
        hereIndex={hereIndex}
        monstersHere={monstersHere}
        playerCount={playerCount}
        difficulty={difficulty}
        modifiers={floorModifiers}
        isBoss={isBossPhase}
        compact={!!boss || layout === 'landscape' || layout === 'portrait' || mode === 'horde'}
        extra={<>{mode !== DEFAULT_MODE && <ModeTag mode={mode} />}{mode === 'cursed' && <ModeHud gameState={gameState} />}{headerExtra}</>}
      />
      {(gameState.horde || gameState.rush) && <ModeHud gameState={gameState} />}
      {gameState.duel && <DuelScore gameState={gameState} localId={player.id} />}{/* [duel] */}
      {boss && <BossBar boss={boss} dialogue={bossDialogue?.dialogue} />}
      {/* Phase title in the top band, right under the boss bar: never over the heroes. */}
      {boss && <BossPhaseCard gameState={gameState} />}
      <RoomStatus gameState={gameState} player={player} blessings={blessings} isTouchDevice={isTouchDevice} />
      {coopExtra}
      {layout === 'portrait' && dockExtra}
    </>
  );

  // Upright phone: a smaller map (the top band took ~40% of the screen).
  const mapSize = isTouchDevice || layout !== 'wide' ? (layout === 'landscape' ? 96 : layout === 'portrait' ? 88 : 112) : 168;
  const minimap = (
    <Minimap
      gameState={gameState}
      localPlayerId={player.id}
      size={mapSize}
      scale={mapSize >= 168 ? 6 : mapSize >= 112 ? 5 : 4}
      colorSafe={colorSafe}
      compact={mapSize < 168}
      onPing={onMapPing}
    />
  );
  const mapOnTop = isTouchDevice || layout !== 'wide';

  return (
    <div
      className="gu gu-hud hud-compact"
      style={themeVars}
      data-touch={isTouchDevice ? '' : undefined}
      data-layout={layout}
      data-combat={inCombat ? '' : undefined}
    >
      {/* Top-left: you, then (on an upright phone) the floor, then the party */}
      <div ref={setTlEl} className="gu-hud-tl">
        <PlayerFrame player={player} compact={layout !== 'wide'} />
        {layout === 'portrait' && <div className="gu-hud-inline">{header}</div>}
        <PartyFrames mates={mates} compact={isTouchDevice || layout !== 'wide'} />
        {layout !== 'portrait' && dockExtra}
        {isTouchDevice && layout !== 'portrait' && <MoveHud player={player} compact />}
      </div>

      {/* Upright phone: ritim and chain sit just above the joystick, not at the
          foot of the top band (they pushed it down past the middle of the screen). */}
      {isTouchDevice && layout === 'portrait' && <div className="gu-hud-move"><MoveHud player={player} compact /></div>}

      {/* Top-centre: floor, boss, room status */}
      {layout !== 'portrait' && <div ref={setTcEl} className="gu-hud-tc">{header}</div>}

      {/* Top-right: lives and gold, pause, (map on small screens), toasts */}
      <div ref={setTrEl} className="gu-hud-tr">
        <div className="gu-hud-res flex items-center gap-2">
          <div className="gh-res gh-frame">
            {gameState.isSolo && (
              <span className="gh-lives" role="img" aria-label={`${gameState.soloDeathsRemaining} can hakkı kaldı`}>
                {Array.from({ length: tier.soloLives }).map((_, i) => (
                  <SkillIcon key={i} name={i < gameState.soloDeathsRemaining ? 'heart' : 'heartEmpty'} size={layout === 'wide' ? 18 : 15} />
                ))}
              </span>
            )}
            <span className="gh-res-item gh-res-gold" title="Altın">
              <SkillIcon name="coin" size={layout === 'wide' ? 18 : 15} />
              <span className="sr-only">Altın </span>{player.gold}
            </span>
          </div>
          {topRightExtra}
          {onPause && (
            <button type="button" className="gh-round gu-hud-tap" onClick={onPause} aria-label="Duraklat ve Ayarlar" title="Duraklat (Esc)">
              <SkillIcon name="gear" size={layout === 'wide' ? 20 : 18} />
            </button>
          )}
        </div>

        {mapOnTop && <div className="gu-hud-map">{minimap}</div>}

        {/* Challenge tracker, docked here so it never covers the map or the toasts */}
        <div ref={trackerSlot} className="gu-hud-tracker gu-hud-tap" />

        {/* [lock-on] Hedef kilidi: kilitliyken ad, dokunmatikte boss varken "Kilitlen" düğmesi. */}
        <LockChip gameState={gameState} localId={player.id} isTouchDevice={isTouchDevice} />

        {/* [loot] Silah envanteri: çip (I) ve açılınca panel; envanter boşken hiçbir şey. */}
        {onEquipWeapon && <WeaponInventory player={player} isTouchDevice={isTouchDevice} onEquip={onEquipWeapon} />}

        {/* [boss-fold] Phone: chips that must stay out of the play field (Takım Hedefi in the
            boss phase), then the Güç Küreleri — a fixed 96px row used to sit on the boss
            bar's numbers; the left column runs down into the joystick. */}
        {(sideExtra || isTouchDevice) && (
          <div className="gu-hud-side">
            {sideExtra}
            {isTouchDevice && <div className="gh-pow-wrap" data-touch=""><PowerHud player={player} /></div>}
          </div>
        )}

        <div className="gu-toasts" aria-live="polite">
          <AnimatePresence mode="popLayout">
            {toasts.slice(isTouchDevice ? -1 : -MAX_TOASTS).map((toast) => (
              <motion.div
                key={toast.id}
                initial={{ x: 40, opacity: 0 }}
                animate={{ x: 0, opacity: 1 }}
                exit={{ x: 40, opacity: 0 }}
                transition={{ duration: 0.22, ease: EASE }}
              >
                <div className="gh-toast gh-frame" style={{ ['--c' as string]: TOAST_COLOR[toast.tone] } as CSSProperties}>
                  <i aria-hidden />
                  <span>{toast.text}</span>
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>

        {showFps && (
          <span
            className="gu-num px-1 text-[12.5px] font-semibold"
            style={{ color: fps >= 50 ? 'var(--gu-good)' : fps >= 30 ? 'var(--gu-gold)' : 'var(--gu-danger-hi)', textShadow: '0 1px 0 #05060b' }}
          >
            {fps} FPS
          </span>
        )}
      </div>

      {/* Bottom-left: the map (keyboard players) */}
      {!mapOnTop && <div className="gu-hud-bl">{minimap}</div>}

      {/* Bottom-centre: action bar (touch draws its own buttons with cooldowns) */}
      {!isTouchDevice && (
        <div className="gu-hud-bc">
          <AbilityBar slots={slots} movement={movement} />
        </div>
      )}

      <WeaponHud player={player} loot={gameState.loot} coop={gameState.coop} tick={gameState.tick} players={gameState.players} isTouchDevice={isTouchDevice} />
      {/* Güç Küreleri: active powers, above the action bar */}
      {!isTouchDevice && <div className="gh-pow-wrap"><PowerHud player={player} /></div>}

      {/* Bottom-right: kill feed */}
      {!isTouchDevice && (
        <div className="gu-hud-br" style={{ bottom: gameState.isSolo ? undefined : 'calc(var(--sb) + 58px)' }}>
          <KillFeed entries={killFeedEntries} onExpire={handleKillFeedExpire} />
        </div>
      )}

      {/* Hamleler: Ritim sayacı, zincir, Odak (shared/moves.ts) */}
      {!isTouchDevice && <MoveHud player={player} />}

      {/* Level up */}
      <AnimatePresence>
        {showLevelUp && (
          <motion.div
            className="gh-lvl-slot pointer-events-none absolute inset-x-0 z-40 flex justify-center"
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -14 }}
            transition={{ duration: 0.3, ease: EASE }}
            role="status"
          >
            <div className="gh-frame gh-lvl" aria-label={`Seviye ${player.level}`}>
              <motion.div
                className="gh-lvl-medal"
                aria-hidden
                initial={{ scale: 0.4, rotate: -12 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={{ type: 'spring', stiffness: 420, damping: 16, delay: 0.05 }}
              >
                <span className="gu-figure">{player.level}</span>
              </motion.div>
              <div>
                <p className="gu-name gh-lvl-title">Seviye Atladın</p>
                <p className="gu-text">Güçlerin Arttı</p>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Downed */}
      {!player.alive && <DownedCard lastKiller={lastKiller} respawnCountdown={gameState.isSolo && !gameState.coop ? respawnCountdown : Math.ceil((player.downTicks ?? 0) / TICK_RATE)} isSolo={gameState.isSolo && !gameState.coop} lastStand={!!gameState.coop} ghost={!!player.ghost} touch={isTouchDevice} layout={layout} ghostReturns={gameState.coop?.ghostReturns} standSecs={gameState.coop?.lastStand} duel={!!gameState.duel} />}
    </div>
  );
}

/**
 * The downed strip: never over the play centre or the map. Desktop: a modest
 * card in the upper third; phones: one line (landscape at the bottom between
 * the two touch controls, upright under the top row). Ghost text follows the
 * real rule (shared/coop.ts GHOST_TUNING, DOWN_TUNING.roomReturns): a ghost
 * cannot be lifted; it returns when the team clears a room or it has been calm
 * for a while, while the floor's returns last; else on the next floor or at a
 * Diriliş Totemi.
 */
export function DownedCard({ lastKiller, respawnCountdown, isSolo, lastStand = false, ghost = false, touch = false, layout = 'wide', ghostReturns, standSecs, duel = false }: {
  lastKiller?: string | null; respawnCountdown: number; isSolo: boolean;
  /** [duel] Düelloda düşen ruh olur ve raunt sonunda döner (kat ve totem kuralı yok). */
  duel?: boolean;
  /** [coop] Kanama bitti: ruh. Kaldırılamaz; oda temizlenince / sakinlikte ya da sonraki katta döner. */
  ghost?: boolean;
  /** [coop] Son nefes: yerdeki oyuncu sürünür ve işaret koyar. */
  lastStand?: boolean;
  touch?: boolean;
  layout?: HudLayout;
  /** [coop] Bu katta kalan ruh dönüş hakkı (sunucudan). */
  ghostReturns?: number;
  /** [coop] Son Direniş: bütün takım yerde, yenilgiden önce kalan saniye (sunucudan). */
  standSecs?: number;
}) {
  const rKey = useKeyLabel('revive') // [revive-key];
  const gKey = useKeyLabel('ping');
  // The ring drains from the first countdown seen (the server knows the bleed total).
  const totalRef = useRef(0);
  if (ghost) totalRef.current = 0;
  else if (respawnCountdown > totalRef.current) totalRef.current = respawnCountdown;
  const total = Math.max(1, totalRef.current);
  const pct = ghost ? 1 : Math.max(0, Math.min(1, respawnCountdown / total));
  const urgent = !ghost && !isSolo && pct <= 0.3;
  const returnsLeft = ghostReturns ?? 0;
  const unlimited = returnsLeft >= 50;
  const secs = ghost ? 0 : respawnCountdown;

  let title: string;
  let line: string;
  let short: string;
  let hint: string | null = null;
  if (ghost && duel) {
    title = 'Ruh Oldun';
    line = 'Raunt bitince tam canla dönersin';
    short = 'raunt bitince dönersin';
    hint = 'Takımdaşın ayakta kaldıkça raunt sürer.';
  } else if (ghost) {
    title = 'Ruh Oldun';
    if (returnsLeft > 0) {
      line = 'Ruh kaldırılamaz: takım bir odayı temizleyince ya da ortalık bir süre sakin kalınca az canla dönersin';
      short = 'oda temizlenince ya da sakinlikte dönersin';
      hint = unlimited ? 'Diriliş Totemi de seni hemen döndürür.' : `Bu katta takımın ${returnsLeft} dönüş hakkı kaldı · Diriliş Totemi de döndürür.`;
    } else {
      line = 'Bu katın dönüş hakları bitti: sonraki katta yarı canla dönersin';
      short = 'sonraki katta ya da totemle dönersin';
      hint = 'Takımın bir Diriliş Totemi bulursa hemen dönersin.';
    }
  } else if (isSolo) {
    title = 'Yere Düştün';
    line = secs > 0 ? `Yeniden doğmana ${secs} sn` : 'Yeniden doğuyorsun';
    short = 'yeniden doğuyorsun';
  } else {
    title = 'Yere Düştün';
    line = 'Yanına gelen bir arkadaşın seni kaldırabilir';
    short = 'arkadaşın kaldırabilir';
    hint = lastStand
      ? (touch ? 'Arkadaşına doğru sürün · işaret düğmesiyle yardım iste' : `Arkadaşına doğru sürün · ${gKey} ya da orta tıkla yardım iste · iki kişi daha hızlı kaldırır`)
      : `Arkadaşın yanına gelip ${rKey} tuşunu basılı tutarak seni kaldırabilir`;
  }
  // Son Direniş: the whole team is down; a downed hero can lift the one beside them.
  const standing = !isSolo && !duel && (standSecs ?? 0) > 0;
  if (standing && !ghost) {
    line = 'Bütün takım yerde: biri kalkarsa sefer sürer';
    short = touch ? 'yanındakini etkileşimle kaldır' : `yanındakini ${rKey} ile kaldır`;
    hint = touch
      ? 'Yerdeki arkadaşına sürün ve etkileşim düğmesini basılı tut'
      : `Yerdeki arkadaşına sürün ve ${rKey} tuşunu basılı tut`;
  }
  const strip = touch || layout !== 'wide';
  const R = 15;
  const C = 2 * Math.PI * R;

  return (
    <div className="gh-downed" data-strip={strip ? '' : undefined} data-layout={layout} data-ghost={ghost ? '' : undefined} data-urgent={urgent ? '' : undefined} role="status" aria-live="polite">
      {/* Wide screens: a chip over the card. Phones fold it into the card's one line (the bottom slot is shared). */}
      {standing && !strip && (
        <p className="gh-stand" data-layout={layout}>
          <Icon name="skull" size={16} />
          <b>Son Direniş</b>
          <span className="gu-num">{standSecs} sn</span>
          <span className="gh-stand-tail">· {ghost ? 'Yerdekiler Birbirini Kaldırabilir' : 'Birbirinizi Kaldırın'}</span>
        </p>
      )}
      <div className="gh-downed-card gh-frame">
        <span className="gh-downed-ring" aria-hidden>
          <svg viewBox="0 0 36 36" width="100%" height="100%">
            <circle cx="18" cy="18" r={R} className="gh-downed-track" />
            <circle cx="18" cy="18" r={R} className="gh-downed-fill" strokeDasharray={C} strokeDashoffset={C * (1 - pct)} transform="rotate(-90 18 18)" />
          </svg>
          {secs > 0 ? <b className="gu-num">{secs}</b> : <Icon name={ghost ? 'heart' : 'skull'} size={14} color={ghost ? '#a5d8ff' : 'var(--gu-danger-hi)'} />}
        </span>
        {strip ? (
          standing ? (
            <p className="gh-downed-line" data-stand="">
              <b>Son Direniş</b>
              <span className="gu-num"> · {standSecs} sn</span>
              <span> · {ghost ? 'yerdekiler birbirini kaldırabilir' : short}</span>
            </p>
          ) : (
            <p className="gh-downed-line">
              <b>{title}</b>
              {secs > 0 && <span className="gu-num"> · {secs} sn</span>}
              <span> · {short}</span>
            </p>
          )
        ) : (
          <div className="gh-downed-text">
            <p className="gh-downed-title"><b>{title}</b>{lastKiller && <span> · Seni {lastKiller} indirdi</span>}</p>
            <p className="gh-downed-sub">{line}{!ghost && !isSolo && secs > 0 && <> · ruh olmana <b className="gu-num">{secs}</b> sn</>}</p>
            {hint && <p className="gh-downed-hint">{hint}</p>}
          </div>
        )}
      </div>
    </div>
  );
}
