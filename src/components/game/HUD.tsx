'use client';

import { useMemo, useState, useCallback, useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import type { PlayerState, GameState, PlayerClass, MonsterType, FloorModifier, DifficultyId, BlessingId } from '../../../shared/types';
import { CLASS_SKILLS, CLASS_STATS, DEFAULT_DIFFICULTY, DEFAULT_MODE, SECONDARY_MANA_COSTS, SECONDARY_MAX_COOLDOWNS, TICK_RATE, difficultyDef, floorTheme, monsterDisplay } from '../../../shared/types';
import { KillFeed, createKillFeedEntry } from './KillFeed';
import type { KillFeedEntry } from './KillFeed';
import { ModeTag } from './ModeTag';
import { RoomStatus } from './hud/RoomStatus';
import { Minimap } from './hud/Minimap';
import { WeaponHud, WeaponSlot } from './hud/WeaponHud';
import { FloorHeader } from './hud/FloorHeader';
import { AbilityBar, type AbilitySlot } from './hud/AbilityBar';
import { BossBar, PartyFrames, PlayerFrame, findBoss } from './hud/Frames';
import { Button, Panel, PixelIcon, CLASS_ICON, iconForEmoji, type IconName } from './ui';

const EASE = [0.22, 1, 0.36, 1] as const;
const TOAST_DURATION = 3000;
const MAX_TOASTS = 4;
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
};

export function HUD({
  player, gameState, fps, showFps = false, attackCooldownPct = 0, dodgeCooldownPct = 0, colorSafe = false,
  abilityCooldownPct = 0, abilityActive = false, playerClass, monsterKillEvents, lootPickupEvents,
  isTouchDevice = false, bossDialogue, floorModifiers = [], difficulty = DEFAULT_DIFFICULTY, blessings,
  onPause, extraSlots, headerExtra,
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

  const boss = isBossPhase ? findBoss(gameState) : null;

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
  const slots = useMemo<AbilitySlot[]>(() => [
    {
      id: 'attack', keyLabel: 'Boşluk', label: 'Saldırı', icon: CLASS_ICON[cls], color: classColor,
      cooldown: attackCooldownPct, primary: true, title: skills.attack,
    },
    {
      id: 'ability', keyLabel: 'E', label: skills.ability.short, icon: iconForEmoji(skills.ability.icon, 'spark'), color: '#6cc47a',
      cooldown: abilityCooldownPct, seconds: abilitySecs, active: abilityActive,
      title: `${skills.ability.name}: ${skills.ability.description}`,
    },
    {
      id: 'secondary', keyLabel: 'C', label: skills.secondary.short, icon: iconForEmoji(skills.secondary.icon, 'spark'), color: '#7fb4ff',
      cooldown: skill2Pct, seconds: skill2Secs, starved: skill2Starved ? 'Mana Yok' : undefined,
      title: `${skills.secondary.name} (C ya da Sağ Tık, ${skill2Cost} mana): ${skills.secondary.description}`,
    },
    ...(extraSlots ?? []),
    {
      id: 'ultimate', keyLabel: 'F', label: skills.ultimate.short, icon: iconForEmoji(skills.ultimate.icon, 'star'), color: '#f5c04a',
      cooldown: ultimateLocked || player.ultimateReady ? 0 : 1, seconds: ultimateSecs,
      locked: ultimateLocked ? `Sv ${ULTIMATE_LEVEL}` : undefined,
      title: `${skills.ultimate.name}: ${skills.ultimate.description}`,
    },
    {
      id: 'dodge', keyLabel: 'Q', label: 'Takla', icon: 'dash', color: '#7fd1ff',
      cooldown: dodgeCooldownPct, title: 'Takla: kısa bir an hasar almadan yuvarlanırsın',
    },
  ], [cls, classColor, skills, attackCooldownPct, abilityCooldownPct, abilitySecs, abilityActive, skill2Pct, skill2Secs, skill2Starved, skill2Cost, extraSlots,
    ultimateLocked, player.ultimateReady, ultimateSecs, dodgeCooldownPct]);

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
    { color: '#f1e7d0', label: 'Kombo' },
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
        compact={!!boss || layout === 'landscape'}
        extra={<>{mode !== DEFAULT_MODE && <ModeTag mode={mode} />}{headerExtra}</>}
      />
      {boss && <BossBar boss={boss} dialogue={bossDialogue?.dialogue} />}
      <RoomStatus gameState={gameState} player={player} blessings={blessings} isTouchDevice={isTouchDevice} />
    </>
  );

  const mapSize = isTouchDevice || layout !== 'wide' ? (layout === 'landscape' ? 88 : 112) : 168;
  const minimap = (
    <Minimap
      gameState={gameState}
      localPlayerId={player.id}
      size={mapSize}
      scale={mapSize >= 168 ? 5 : mapSize >= 112 ? 4 : 3}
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
        {layout !== 'portrait' && <WeaponSlot player={player} compact={layout !== 'wide'} />}
        {layout === 'portrait' && <div className="gu-hud-inline">{header}</div>}
        <PartyFrames mates={mates} compact={isTouchDevice || layout !== 'wide'} />
      </div>

      {/* Top-centre: floor, boss, room status */}
      {layout !== 'portrait' && <div className="gu-hud-tc">{header}</div>}

      {/* Top-right: lives and gold, pause, (map on small screens), toasts */}
      <div className="gu-hud-tr">
        <div className="flex items-center gap-2.5">
          <Panel hud className="gu-res hud-score">
            {gameState.isSolo ? (
              <span className="gu-res-item" role="img" aria-label={`${gameState.soloDeathsRemaining} can hakkı kaldı`}>
                {Array.from({ length: tier.soloLives }).map((_, i) => (
                  <PixelIcon
                    key={i}
                    name={i < gameState.soloDeathsRemaining ? 'heart' : 'heartOff'}
                    size={layout === 'wide' ? 24 : 12}
                    color={i < gameState.soloDeathsRemaining ? 'var(--gu-hp)' : '#4a4f63'}
                  />
                ))}
              </span>
            ) : (
              <span className="gu-res-item" title="Öldürdüğün canavar">
                <PixelIcon name="skull" size={12} color="var(--gu-dim)" />
                <span className="sr-only">Öldürme </span>{player.score}
              </span>
            )}
            <span className="gu-res-item text-[color:var(--gu-gold)]" title="Altın">
              <PixelIcon name="coin" size={layout === 'wide' ? 24 : 12} />
              <span className="sr-only">Altın </span>{player.gold}
            </span>
          </Panel>
          {onPause && (
            <Button
              className="gu-hud-tap"
              size={layout === 'wide' ? 'md' : 'sm'}
              iconOnly
              onClick={onPause}
              aria-label="Duraklat ve Ayarlar"
              title="Duraklat (Esc)"
            >
              <PixelIcon name="gear" size={24} />
            </Button>
          )}
        </div>

        {mapOnTop && minimap}
        {layout === 'portrait' && <WeaponSlot player={player} compact />}

        <div className="flex flex-col items-end gap-2" aria-live="polite">
          <AnimatePresence mode="popLayout">
            {toasts.map((toast) => (
              <motion.div
                key={toast.id}
                layout
                initial={{ x: 40, opacity: 0 }}
                animate={{ x: 0, opacity: 1 }}
                exit={{ x: 40, opacity: 0 }}
                transition={{ duration: 0.22, ease: EASE }}
              >
                <Panel hud className="gu-toast" style={{ color: TOAST_COLOR[toast.tone] }}>
                  <PixelIcon name={toast.icon} size={12} />
                  <span className="text-[color:var(--gu-parch)]">{toast.text}</span>
                </Panel>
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
          <AbilityBar slots={slots} />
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
              style={{ color: comboLook.color, transformOrigin: 'right center' }}
            >
              <span className="gu-display block text-[64px] leading-[0.8]" style={{ textShadow: '3px 3px 0 #05060b' }}>{combo}×</span>
              <span className="gu-display block text-[26px]" style={{ textShadow: '2px 2px 0 #05060b' }}>{comboLook.label}</span>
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
            <Panel tone="gold" className="flex items-center gap-4 px-6 pb-3 pt-2">
              <PixelIcon name="up" size={36} color="var(--gu-gold)" />
              <div>
                <p className="gu-title gu-title--md" style={{ color: 'var(--gu-gold)' }}>Seviye {player.level}</p>
                <p className="gu-text">Güçlerin arttı</p>
              </div>
            </Panel>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Downed */}
      {!player.alive && (
        <div className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center bg-[rgba(22,4,6,0.5)] px-4" role="status">
          <Panel tone="danger" className="gu-pop flex w-full max-w-[380px] flex-col items-center gap-2 px-6 pb-5 pt-4 text-center">
            <PixelIcon name="skull" size={48} color="var(--gu-danger-hi)" />
            <p className="gu-title gu-title--md">Yere Düştün</p>
            {lastKiller && <p className="gu-text">Seni {lastKiller} indirdi.</p>}
            {respawnCountdown > 0 ? (
              <p className="gu-text flex items-center gap-2 text-[color:var(--gu-parch)]">
                Yeniden doğmana
                <span className="gu-display text-[34px] leading-none text-[color:var(--gu-torch)]">{respawnCountdown}</span>
                saniye
              </p>
            ) : (
              <p className="gu-text gu-blink text-[color:var(--gu-parch)]">Yeniden doğuyorsun</p>
            )}
            {!gameState.isSolo && (
              <p className="gu-label">Yanına gelen bir arkadaşın R tuşunu basılı tutarak seni daha erken kaldırabilir.</p>
            )}
          </Panel>
        </div>
      )}
    </div>
  );
}
