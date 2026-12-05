'use client';

import { useMemo, useState, useCallback, useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import type { PlayerState, GameState, PlayerClass, MonsterType, FloorModifier, DifficultyId, BlessingId } from '../../../shared/types';
import { CLASS_SKILLS, CLASS_STATS, DEFAULT_DIFFICULTY, DEFAULT_MODE, SECONDARY_MANA_COSTS, SECONDARY_MAX_COOLDOWNS, TICK_RATE, WEAPON_RARITY, difficultyDef, floorTheme, monsterDisplay, resolveWeapon } from '../../../shared/types';
import { KillFeed, createKillFeedEntry } from './KillFeed';
import type { KillFeedEntry } from './KillFeed';
import { ModeTag } from './ModeTag';
import { RoomStatus } from './hud/RoomStatus';
import { Minimap } from './hud/Minimap';
import { WeaponHud, WeaponIcon } from './hud/WeaponHud';
import { FloorHeader } from './hud/FloorHeader';
import { ModeHud } from './hud/ModeHud';
import { AbilityBar, type AbilitySlot } from './hud/AbilityBar';
import { BossBar, PartyFrames, PlayerFrame, findBoss, findMiniBoss } from './hud/Frames';
import { Panel, Icon, SkillIcon, type IconName } from './ui';
import { classSkillIcon } from '@/game/ui/skillIcons';

const EASE = [0.22, 1, 0.36, 1] as const;
const TOAST_DURATION = 2400;
const MAX_TOASTS = 3;
const COMBO_WINDOW_MS = 3000;
/** Level at which the ultimate unlocks (server/entities/Player.ts). */
const ULTIMATE_LEVEL = 5;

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

export type HUDEvent =
  | { type: 'room_cleared'; roomId: number }
  | { type: 'level_up'; level: number }
  | { type: 'loot_pickup'; lootType: string; value: number }
  | { type: 'monster_killed'; playerName: string; playerClass: string; monsterName: string; xp: number };

function useToasts() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const addToast = useCallback((text: string, icon: IconName, tone: ToastTone) => {
    toastIdCounter += 1;
    const id = `toast_${toastIdCounter}`;
    setToasts((prev) => [...prev.slice(-(MAX_TOASTS - 1)), { id, text, icon, tone }]);
    const timer = setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
      timersRef.current.delete(id);
    }, TOAST_DURATION);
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

// --- Layout ---

type HudLayout = 'wide' | 'portrait' | 'landscape';

/**
 * Which arrangement the screen can hold. `portrait` is a phone held upright:
 * the floor header drops under the player frame. `landscape` is a short, wide
 * phone: everything stays in the top row and the map shrinks.
 */
function useHudLayout(): HudLayout {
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
};

export function HUD({
  player, gameState, fps, showFps = false, attackCooldownPct = 0, dodgeCooldownPct = 0, colorSafe = false,
  abilityCooldownPct = 0, abilityActive = false, playerClass, monsterKillEvents, lootPickupEvents,
  isTouchDevice = false, bossDialogue, floorModifiers = [], difficulty = DEFAULT_DIFFICULTY, blessings,
  onPause, extraSlots, headerExtra, trackerSlot,
}: HUDProps) {
  const { toasts, addToast } = useToasts();
  const layout = useHudLayout();
  const [killFeedEntries, setKillFeedEntries] = useState<KillFeedEntry[]>([]);
  const [comboCount, setComboCount] = useState(0);
  const comboTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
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

  const mates = useMemo(
    () => Object.values(gameState.players).filter((p) => p.id !== player.id),
    [gameState.players, player.id],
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

  // Kuşatma'nın boss dalgası faz değiştirmez (yükleme ekranı açılmasın); çubuk yine görünür.
  const boss = isBossPhase || mode === 'horde' ? findBoss(gameState) : findMiniBoss(gameState, player.position);

  // Combo counter from kill events
  useEffect(() => {
    if (!monsterKillEvents || monsterKillEvents.length === 0) return;
    setComboCount((prev) => prev + 1);
    if (comboTimerRef.current) clearTimeout(comboTimerRef.current);
    comboTimerRef.current = setTimeout(() => setComboCount(0), COMBO_WINDOW_MS);
  }, [monsterKillEvents?.length]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => { if (comboTimerRef.current) clearTimeout(comboTimerRef.current); }, []);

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
      // Mirrors SOLO_RESPAWN_DELAY_TICKS / RESPAWN_DELAY_TICKS in server/entities/Player.ts
      setRespawnCountdown(gameState.isSolo ? 3 : 5);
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

  // Kill events → kill feed
  const prevKillLenRef = useRef(monsterKillEvents?.length ?? 0);
  useEffect(() => {
    if (!monsterKillEvents || monsterKillEvents.length <= prevKillLenRef.current) return;
    const fresh = monsterKillEvents.slice(prevKillLenRef.current);
    prevKillLenRef.current = monsterKillEvents.length;
    for (const event of fresh) {
      const killer = gameState.players[event.killerId];
      if (!killer) continue;
      const entry = createKillFeedEntry(killer.name, killer.class, monsterDisplay(event.monsterType).name, event.xp);
      setKillFeedEntries((prev) => [...prev.slice(-2), entry]);
    }
  }, [monsterKillEvents, gameState.players]);

  // Loot pickups → toasts
  const prevLootLenRef = useRef(lootPickupEvents?.length ?? 0);
  useEffect(() => {
    if (!lootPickupEvents || lootPickupEvents.length <= prevLootLenRef.current) return;
    const fresh = lootPickupEvents.slice(prevLootLenRef.current);
    prevLootLenRef.current = lootPickupEvents.length;
    for (const event of fresh) {
      if (event.playerId !== player.id) continue;
      const msg = LOOT_TOAST[event.lootType];
      if (msg) addToast(msg.text(event.value), msg.icon, msg.tone);
    }
  }, [lootPickupEvents, player.id, addToast]);

  // --- Action bar: plain data, one entry per action ---
  const skills = CLASS_SKILLS[cls];
  const classColor = CLASS_STATS[cls].color;
  const abilitySecs = Math.ceil(player.abilityCooldownTicks / TICK_RATE);
  const ultimateSecs = Math.ceil(player.ultimateCooldownTicks / TICK_RATE);
  // Second skill (C / right click): its own cooldown, and it needs mana.
  const skill2Ticks = player.skill2CooldownTicks ?? 0;
  const skill2Pct = Math.min(1, skill2Ticks / SECONDARY_MAX_COOLDOWNS[cls]);
  const skill2Secs = Math.ceil(skill2Ticks / TICK_RATE);
  const skill2Cost = SECONDARY_MANA_COSTS[cls];
  const skill2Starved = skill2Ticks <= 0 && player.mana < skill2Cost;
  const ultimateLocked = player.level < ULTIMATE_LEVEL;
  const weapon = resolveWeapon(cls, player.weapon);
  const rarity = WEAPON_RARITY[weapon.rarity];
  const slots = useMemo<AbilitySlot[]>(() => [
    {
      // The attack slot is the weapon: its own vector icon, its rarity on hover.
      id: 'attack', keyLabel: 'Boşluk', label: 'Saldırı', color: classColor, primary: true, wide: true,
      iconNode: <WeaponIcon id={weapon.id} scale={1.625} />,
      cooldown: attackCooldownPct, codes: ['Space'], buttons: [0],
      name: `${weapon.name} · ${rarity.label}`,
      title: `${weapon.name}: ${skills.attack}${weapon.effect ? ` ${weapon.effect}` : ''}`,
    },
    {
      id: 'ability', keyLabel: 'E', label: skills.ability.short, skill: classSkillIcon(cls, 'ability'), color: classColor,
      cooldown: abilityCooldownPct, seconds: abilitySecs, active: abilityActive, codes: ['KeyE'],
      title: `${skills.ability.name}: ${skills.ability.description}`,
    },
    {
      id: 'secondary', keyLabel: 'C', label: skills.secondary.short, skill: classSkillIcon(cls, 'secondary'), color: classColor,
      cooldown: skill2Pct, seconds: skill2Secs, starved: skill2Starved ? 'Mana Yok' : undefined, codes: ['KeyC'], buttons: [2],
      name: `${skills.secondary.name} · ${skill2Cost} Mana`,
      title: `${skills.secondary.name}: ${skills.secondary.description} C ya da sağ tık.`,
    },
    ...(extraSlots ?? []),
    {
      id: 'ultimate', keyLabel: 'F', label: skills.ultimate.short, skill: classSkillIcon(cls, 'ultimate'), color: '#f5c04a',
      cooldown: ultimateLocked || player.ultimateReady ? 0 : 1, seconds: ultimateSecs, codes: ['KeyF'],
      locked: ultimateLocked ? `Sv ${ULTIMATE_LEVEL}` : undefined,
      title: `${skills.ultimate.name}: ${skills.ultimate.description}`,
    },
  ], [cls, classColor, skills, weapon, rarity, attackCooldownPct, abilityCooldownPct, abilitySecs, abilityActive, skill2Pct, skill2Secs, skill2Starved, skill2Cost, extraSlots,
    ultimateLocked, player.ultimateReady, ultimateSecs]);
  const movement = useMemo<AbilitySlot[]>(() => [
    {
      id: 'dodge', keyLabel: 'Q', label: 'Takla', skill: 'dodge', color: '#67d6f0', small: true,
      cooldown: dodgeCooldownPct, codes: ['KeyQ'], title: 'Takla: kısa bir an hasar almadan yuvarlanırsın',
    },
    {
      id: 'run', keyLabel: 'Shift', label: 'Koş', skill: 'run', color: '#ffb85c', small: true, wide: true,
      cooldown: 0, title: 'Koş: basılı tutunca hızlanırsın, koşarken saldıramazsın',
    },
  ], [dodgeCooldownPct]);

  // HUD frames take the floor's own stone, the way the landing sections do.
  const theme = floorTheme(floor);
  const themeVars = {
    ['--gu-stone' as string]: theme.wall[1],
    ['--gu-stone-hi' as string]: theme.wall[3],
    ['--gu-stone-lo' as string]: theme.floor[0],
  } as CSSProperties;

  const tier = difficultyDef(difficulty);
  const serverCombo = player.comboCount ?? 0;
  const combo = Math.max(serverCombo, comboCount);
  const comboTier = combo >= 10 ? 3 : combo >= 6 ? 2 : combo >= 4 ? 1 : 0;
  const comboLook = [
    { color: '#f3ead6', label: 'Kombo' },
    { color: '#ffd98a', label: 'Kombo' },
    { color: '#ffb85c', label: 'Süper Kombo' },
    { color: '#ff7b6b', label: 'Katliam' },
  ][comboTier];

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
      {boss && <BossBar boss={boss} dialogue={bossDialogue?.dialogue} />}
      <RoomStatus gameState={gameState} player={player} blessings={blessings} isTouchDevice={isTouchDevice} />
    </>
  );

  const mapSize = isTouchDevice || layout !== 'wide' ? (layout === 'landscape' ? 96 : 112) : 168;
  const minimap = (
    <Minimap
      gameState={gameState}
      localPlayerId={player.id}
      size={mapSize}
      scale={mapSize >= 168 ? 6 : mapSize >= 112 ? 5 : 4}
      colorSafe={colorSafe}
      compact={mapSize < 168}
    />
  );
  const mapOnTop = isTouchDevice || layout !== 'wide';

  return (
    <div
      className="gu gu-hud hud-compact"
      style={themeVars}
      data-touch={isTouchDevice ? '' : undefined}
      data-layout={layout}
    >
      {/* Top-left: you, then (on an upright phone) the floor, then the party */}
      <div className="gu-hud-tl">
        <PlayerFrame player={player} compact={layout !== 'wide'} />
        {layout === 'portrait' && <div className="gu-hud-inline">{header}</div>}
        <PartyFrames mates={mates} compact={isTouchDevice || layout !== 'wide'} />
      </div>

      {/* Top-centre: floor, boss, room status */}
      {layout !== 'portrait' && <div className="gu-hud-tc">{header}</div>}

      {/* Top-right: lives and gold, pause, (map on small screens), toasts */}
      <div className="gu-hud-tr">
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
          {onPause && (
            <button type="button" className="gh-round gu-hud-tap" onClick={onPause} aria-label="Duraklat ve Ayarlar" title="Duraklat (Esc)">
              <SkillIcon name="gear" size={layout === 'wide' ? 20 : 18} />
            </button>
          )}
        </div>

        {mapOnTop && <div className="gu-hud-map">{minimap}</div>}

        {/* Challenge tracker, docked here so it never covers the map or the toasts */}
        <div ref={trackerSlot} className="gu-hud-tracker gu-hud-tap" />

        <div className="gu-toasts" aria-live="polite">
          <AnimatePresence mode="popLayout">
            {toasts.slice(isTouchDevice ? -1 : -MAX_TOASTS).map((toast) => (
              <motion.div
                key={toast.id}
                layout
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

      <WeaponHud player={player} loot={gameState.loot} isTouchDevice={isTouchDevice} />

      {/* Bottom-right: kill feed */}
      {!isTouchDevice && (
        <div className="gu-hud-br" style={{ bottom: gameState.isSolo ? undefined : 'calc(var(--sb) + 58px)' }}>
          <KillFeed entries={killFeedEntries} onExpire={handleKillFeedExpire} />
        </div>
      )}

      {/* Combo */}
      <AnimatePresence>
        {combo >= 2 && (
          <motion.div
            key={`combo-${comboTier}`}
            className="pointer-events-none absolute right-[max(24px,6vw)] top-[38%] z-30 text-right"
            initial={{ scale: 0.6, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.18, ease: EASE }}
          >
            <motion.div
              key={combo}
              initial={{ scale: 1.25 }}
              animate={{ scale: 1 }}
              transition={{ type: 'spring', stiffness: 420, damping: 16 }}
              className="gh-combo"
              style={{ color: comboLook.color, transformOrigin: 'right center' }}
            >
              <b>{combo}×</b>
              <span>{comboLook.label}</span>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Level up */}
      <AnimatePresence>
        {showLevelUp && (
          <motion.div
            className="pointer-events-none absolute inset-x-0 top-[24%] z-40 flex justify-center"
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -14 }}
            transition={{ duration: 0.3, ease: EASE }}
            role="status"
          >
            <div className="gh-frame gh-orn flex items-center gap-4 px-6 pb-3 pt-2.5" style={{ ['--gh-edge' as string]: 'rgba(240, 192, 90, 0.6)' } as CSSProperties}>
              <SkillIcon name="h_ultimate" size={40} />
              <div>
                <p className="gu-display text-[36px] leading-none" style={{ color: 'var(--gh-gold-hi)', textShadow: '0 2px 0 #2a1a06' }}>Seviye {player.level}</p>
                <p className="gu-text">Güçlerin Arttı</p>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Downed */}
      {!player.alive && <DownedCard lastKiller={lastKiller} respawnCountdown={respawnCountdown} isSolo={gameState.isSolo} />}
    </div>
  );
}

/** The downed card: who dropped you and when you get back up. */
export function DownedCard({ lastKiller, respawnCountdown, isSolo }: { lastKiller?: string | null; respawnCountdown: number; isSolo: boolean }) {
  return (
    <div
      className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center px-4"
      style={{ background: 'radial-gradient(ellipse 70% 60% at 50% 50%, rgba(60, 8, 10, 0.35), rgba(10, 2, 4, 0.62))' }}
      role="status"
    >
      <Panel tone="danger" className="gu-pop flex w-full max-w-[400px] flex-col items-center gap-2.5 px-6 pb-5 pt-5 text-center">
        <Icon name="skull" size={34} color="var(--gu-danger-hi)" />
        <p className="gu-title gu-title--md">Yere Düştün</p>
        {lastKiller && <p className="gu-text -mt-1">Seni {lastKiller} indirdi.</p>}
        {respawnCountdown > 0 ? (
          <p className="gu-text flex items-baseline gap-2 text-[color:var(--gu-parch)]">
            Yeniden doğmana
            <span className="gu-figure text-[30px] leading-none text-[color:var(--gu-torch)]">{respawnCountdown}</span>
            saniye
          </p>
        ) : (
          <p className="gu-text gu-blink text-[color:var(--gu-parch)]">Yeniden doğuyorsun</p>
        )}
        {!isSolo && (
          <p className="gu-label border-t border-[color:var(--gu-line)] pt-2.5">Yanına gelen bir arkadaşın R tuşunu basılı tutarak seni daha erken kaldırabilir.</p>
        )}
      </Panel>
    </div>
  );
}
