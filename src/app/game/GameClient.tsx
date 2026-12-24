'use client';

import { inputLog } from '@/game/inputLog';
import { stateFeed } from '@/game/stateFeed';
import { markServerReady, useServerWake, wakeServer } from '@/lib/server-wake';
import { closeWaitStory, useWaitStory } from '@/lib/wait-story';

import { Suspense, useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';
import { motion, AnimatePresence, MotionConfig } from 'framer-motion';
import { useGameSocket } from '@/hooks/useGameSocket';
import { useGameLoop } from '@/hooks/useGameLoop';
import { useSound } from '@/hooks/useSound';
import { useKeyLabel } from '@/hooks/useKeyBinding'; // [revive-key]
import { HUD, useHudLayout } from '@/components/game/HUD';
import { ChallengeRuntime } from '@/components/game/challenges/ChallengeRuntime';
import { ChallengesButton } from '@/components/game/challenges/ChallengesButton';
import { CodexButton } from '@/components/game/codex/CodexButton';
import { RecordsLinks } from '@/components/records/RecordsLinks'; // [leaderboard]
import { applyCodexRun, noteCodexProgress } from '@/lib/codex-store';
import { StartBoonToggle } from '@/components/game/floors/StartBoonToggle';
import { setStartBoonPref, startBoonPref } from '@/lib/hints';
import { loadChallenges } from '@/lib/challenge-store';
import { useHudWindowOpen } from '@/lib/hud-windows';
import { ClassSelect } from '@/components/game/ClassSelect';
import { LoadingScreen } from '@/components/game/LoadingScreen';
import { WaitingScreen } from '@/components/game/WaitingScreen';
import { PauseMenu, type PauseRun } from '@/components/game/PauseMenu';
import { DisconnectOverlay } from '@/components/game/DisconnectOverlay';
import { ResumeRunPrompt } from '@/components/game/ResumeRunPrompt'; // [rejoin]
import { clearActiveRun, isRunTab, loadActiveRun, type ActiveRun } from '@/lib/active-run'; // [rejoin]
import { FloorTransition } from '@/components/game/FloorTransition';
import { CinematicWipe } from '@/components/game/CinematicWipe';
import { ChatBox } from '@/components/game/ChatBox';
import { Lobby } from '@/components/game/Lobby';
import { BuildPick, BuildPickChip } from '@/components/game/BuildPick';
import { BlessingSelect } from '@/components/game/BlessingSelect';
import { themeFloorOf, modeDef, dailyKey, isArenaMode, duelTeamSize, startBoonUnlocked, actForFloor, STORY_ENDING_MODES, ACT_FILMS, FINAL_BOSS_TYPE, isFinalFloor, firstFloor, nextFloor, previousFloor, isBossFloor, MONSTER_STATS, type ActId } from '../../../shared/types';
import { ActCard, BossFallBeat } from '@/components/game/StoryBeats';
import { actFilmSeen, actShownInRoom, finalFilmSeen, markActFilmSeen, markActShownInRoom, markFinalFilmSeen } from '@/lib/act-films';
import { DifficultyBadge } from '@/components/game/DifficultyBadge';
import { BotControls } from '@/components/game/BotControls';
import { ModePicker, ModeBadge } from '@/components/game/ModePicker';
import { DuelBanner, DuelSide } from '@/components/game/arena/DuelHud'; // [duel]
import { DuelTeamPicker } from '@/components/game/arena/DuelTeamPicker'; // [duel]
import { TrainingSide, TrainingPanel } from '@/components/game/arena/TrainingHud'; // [training]
import { EventBanner } from '@/components/game/hud/EventBanner';
import { FloorNotes } from '@/components/game/hud/FloorNotes';
import { PathChoice } from '@/components/game/floors/PathChoice';
import { BuildSheet } from '@/components/game/BuildSheet';
import { Panel, Icon } from '@/components/game/ui';
import { GameErrorBoundary } from '@/components/game/ErrorBoundary';
import { JoinPrompt } from '@/components/game/JoinPrompt';
import { useTransitionRouter } from '@/components/fx/PageTransition';
import { CoopDock, CoopGoalSide, CoopStrip } from '@/components/game/coop/CoopStrip';
import { PingButton, PingWheel } from '@/components/game/coop/PingWheel';
import type { CoopAction } from '../../../shared/types';
import type { PlayerInput, GamePhase, PlayerState, Direction, GameState } from '../../../shared/types';
import { CLASS_STATS, COMBAT_LABELS, ABILITY_MAX_COOLDOWNS, SECONDARY_MAX_COOLDOWNS, TICK_RATE, DODGE_COOLDOWN_TICKS, MIN_PLAYERS_TO_START, monsterDisplay, floorLore, resolveWeapon, interactVerb, comboTierOf, levelAttackMult } from '../../../shared/types';
import type { CombatLabel, CosmeticId, PlayerClass } from '../../../shared/types';
import { haptic, setHapticsEnabled } from '@/lib/haptics';
import { loadMeta, saveMeta, recordRun, metaBonuses, shardsForRun } from '@/lib/meta-progression';
import { loadSettings, saveSettings, prefersReducedMotion, DEFAULT_SETTINGS, type GameSettings, type GraphicsChoice } from '@/lib/settings';
import { cleanPlayerName, hasRoomEntry, inviteUrl, joinGameUrl, loadPlayerName, savePlayerName, soloGameUrl } from '@/lib/player-name';
import { isBound } from '@/lib/keybind-store';

/** Teknik etiketinin sesi (`SoundManager.playTechStrike`); tabloda olmayan etiket eski sesiyle. */
const TECH_SOUND: Partial<Record<CombatLabel, 'impact' | 'blade' | 'whoosh' | 'pierce' | 'frost' | 'steam'>> = {
  shield_bash: 'impact', backstab: 'blade', hit_run: 'whoosh', leap_shot: 'pierce', lance: 'pierce',
  blessed: 'pierce', frozen_acid: 'frost', melt: 'steam',
};

/** [predict] A server swing this soon after a predicted one was already voiced (ms). */
const PREDICTED_SWING_MS = 400;
/** [hit-predict] A server hit this soon after a predicted impact is that impact (renderer PRED_IMPACT_CONFIRM_MS). */
const PREDICTED_IMPACT_MS = 450;

// Screens seen once a run or less (cinematics, shop, game over) are their own
// chunks, so the first load of /game carries only what the first screen needs.
// They are fetched in the background soon after mount (preloadScreens), so
// opening one never waits on the network.
const loadGameOver = () => import('@/components/game/GameOverScreen').then((m) => m.GameOverScreen);
const loadTutorial = () => import('@/components/game/TutorialOverlay').then((m) => m.TutorialOverlay);
const loadStoryIntro = () => import('@/components/game/StoryIntro').then((m) => m.StoryIntro);
const loadPrologue = () => import('@/components/game/PrologueCinematic').then((m) => m.PrologueCinematic);
const loadFinalFilm = () => import('@/components/game/ActCinematic').then((m) => m.FinalBossCinematic);
const loadActFilm = () => import('@/components/game/ActCinematic').then((m) => m.ActCinematic);
const loadEpilogue = () => import('@/components/game/EpilogueCinematic').then((m) => m.EpilogueCinematic);
const loadBossIntro = () => import('@/components/game/BossIntro').then((m) => m.BossIntro);
const loadShop = () => import('@/components/game/ShopScreen').then((m) => m.ShopScreen);
const GameOverScreen = dynamic(loadGameOver, { ssr: false });
const TutorialOverlay = dynamic(loadTutorial, { ssr: false });
const StoryIntro = dynamic(loadStoryIntro, { ssr: false });
const PrologueCinematic = dynamic(loadPrologue, { ssr: false });
const EpilogueCinematic = dynamic(loadEpilogue, { ssr: false });
const ActCinematic = dynamic(loadActFilm, { ssr: false });
const FinalBossCinematic = dynamic(loadFinalFilm, { ssr: false });
const BossIntro = dynamic(loadBossIntro, { ssr: false });
const ShopScreen = dynamic(loadShop, { ssr: false });
function preloadScreens(): void {
  for (const load of [loadPrologue, loadEpilogue, loadActFilm, loadTutorial, loadBossIntro, loadShop, loadGameOver, loadStoryIntro]) void load().catch(() => undefined);
}


/** What to do next when the server refuses a join (keys are its room:error messages). */
const JOIN_FAILED_HINT: Record<string, string> = {
  'Oda bulunamadı': 'Bu oda artık yok; odadaki herkes çıkınca kapanıyor. Arkadaşından yeni bir kod iste ya da kendi odanı kur.',
  'Oda dolu': 'Bu odada dört kişi var. Başka bir oda kur ya da arkadaşlarınla yeni bir odada buluş.',
  'Oyun devam ediyor': 'Bu odadaki sefer başladı, yeni oyuncu alınmıyor. Bir sonraki oyunda katılabilirsin.',
  'Geçersiz oda kodu': 'Oda kodu dört harf ya da rakamdan oluşur. Kodu arkadaşından yeniden iste.',
};

const EASE = [0.22, 1, 0.36, 1] as const;

/** User-initiated exits climb back out through the pixel shutter. */
const EXIT_TO_MENU = { label: 'Yüzeye çıkılıyor', direction: 'up' } as const;



/** Solo duraklatma isteğinin yeniden bildirilme aralığı (düşen olay kalıcı olmasın). */
const PAUSE_HEARTBEAT_MS = 2500;


/** Yenilgi ekranında boss'u sebep saymak için yerel kahramana en çok bu kadar karo uzakta olmalı. */
const DEFEAT_BOSS_RANGE = 14;
export default function GamePageWrapper() {
  return (
    <GameErrorBoundary>
      <Suspense fallback={<div className="gu grid h-dvh place-items-center bg-[#07080f]"><span className="gu-title gu-title--md">Yükleniyor</span></div>}>
        <GamePage />
      </Suspense>
      <WaitStory />
    </GameErrorBoundary>
  );
}

/**
 * The prologue watched while the server wakes (WaitingScreen). Outside the
 * page's phase branches, so connecting does not cut the film off.
 */
function WaitStory() {
  const open = useWaitStory();
  const wake = useServerWake();
  if (!open) return null;
  return (
    <>
      <PrologueCinematic onComplete={closeWaitStory} />
      {wake.status === 'ready' && (
        <div className="gu gu-wait-ready" role="status">
          <Icon name="check" size={16} color="var(--gu-good)" />
          <span>Sunucu Hazır</span>
          <button type="button" className="gu-wait-ready-btn" onClick={closeWaitStory}>Oyuna Geç</button>
        </div>
      )}
    </>
  );
}

function GamePage() {
  const searchParams = useSearchParams();
  const router = useRouter();
  useEffect(() => {
    const t = window.setTimeout(preloadScreens, 1500);
    return () => window.clearTimeout(t);
  }, []);
  const { navigate } = useTransitionRouter();
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null);
  const roomParam = searchParams.get('room');
  // [clean-urls] The URL carries no name: an old link's `name` is still read once, otherwise the
  // remembered name — for a room only when this tab entered it from the landing (`hasRoomEntry`).
  // Resolved after mount (storage is not there on the server), then the join effect runs.
  const [nameParam, setNameParam] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    const legacy = cleanPlayerName(searchParams.get('name') ?? '');
    // Only `name` leaves the address bar: development aids (`perf`, `quality`, `bots`) stay —
    // the bench lost `?perf=1` here and could not measure.
    const rest = new URLSearchParams(window.location.search);
    for (const k of ['name', 'room', 'mode']) rest.delete(k);
    const tail = rest.toString();
    const withRest = (url: string) => (tail ? `${url}&${tail}` : url);
    if (legacy && roomParam) {
      // Old link with a name: remember it and drop it from the address bar.
      window.history.replaceState(window.history.state, '', withRest(joinGameUrl(roomParam, legacy)));
    } else if (legacy && modeParam === 'solo') {
      savePlayerName(legacy);
      window.history.replaceState(window.history.state, '', withRest(soloGameUrl()));
    }
    const stored = loadPlayerName();
    if (legacy) setNameParam(legacy);
    else if (modeParam === 'solo') setNameParam(stored || null);
    else setNameParam(hasRoomEntry(roomParam) && stored ? stored : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const nameReady = nameParam !== undefined;
  const modeParam = searchParams.get('mode');

  const {
    connectionState,
    serverRestarting,
    restartReason,
    gameState,
    playerId,
    players,
    phase,
    createRoom,
    createSoloRoom,
    addBot,
    removeBot,
    joinRoom,
    resumeRun,
    startRoom,
    selectClass,
    ready,
    sendInput,
    roomCode,
    error,
    isSolo,
    soloDeathsRemaining,
    monsterKillEvents,
    roomClearedEvents,
    playerDiedEvents,
    lootPickupEvents,
    lootPickupSeq,
    monsterKillSeq,
    roomClearedSeq,
    playerDiedSeq,
    chestOpenedSeq,
    stairsUsedSeq,
    ultimateActivatedSeq,
    chatMessages,
    sendChat,
    chestOpenedEvents,
    stairsUsedEvents,
    reconnectAttempt,
    retryConnection,
    shopOpenEvent,
    shopWaiting,
    levelUpEvent,
    floorModifiers,
    bossDialogue,
    pickCard,
    equipWeapon,
    setPaused,
    rerollCards,
    buyItem,
    shopDone,
    rerollShop,
    damageEvents,
    bossPhaseEvent,
    ultimateActivatedEvents,
    ping,
    difficulty,
    hostId,
    setDifficulty,
    mode,
    setMode,
    curses,
    setCurses,
    runEvents,
    floorNotes,
    pathOffer,
    pickPath,
    selectBlessing,
    runSummary,
    runProgress,
    setTitle,
    coopAction,
    trainingAction, // [training]
    duelTeams, // [duel]
    setDuelTeam, // [duel]
  } = useGameSocket();
  const [trainingOpen, setTrainingOpen] = useState(false); // [training]
  const openTraining = useCallback(() => setTrainingOpen(true), []);
  const closeTraining = useCallback(() => setTrainingOpen(false), []);
  const toggleTraining = useCallback(() => setTrainingOpen((v) => !v), []);

  const [gameOverStats, setGameOverStats] = useState<{
    phase: 'victory' | 'defeat';
    kills: number;
    damage: number;
    gold: number;
    floors: number;
    time: number;
    level: number;
    deaths: number;
    isMVP: boolean;
    floorHistory: Array<{ floor: number; kills: number; seconds: number }>;
    partyStats: Array<{ name: string; playerClass: string; kills: number; damage: number; gold: number }>;
    defeatCause: string | undefined;
  } | null>(null);

  const sound = useSound();

  const [showTutorial, setShowTutorial] = useState(false);
  const [showLoading, setShowLoading] = useState(false);
  const [loadingMessage, setLoadingMessage] = useState('Zindan hazırlanıyor');
  const [showPauseMenu, setShowPauseMenu] = useState(false);
  // Settings are persisted. Quality and the FPS toggle used to be plain useState,
  // so both reset on every page reload.
  const [settings, setSettings] = useState<GameSettings>(DEFAULT_SETTINGS);
  useEffect(() => { setSettings(loadSettings()); }, []);
  // Restore persisted volumes into the audio engine.
  useEffect(() => {
    // Screen shake and vibration are two faces of the same "no physical
    // feedback" preference, so turning the shake off silences the phone too.
    setHapticsEnabled(settings.screenShake > 0);
    sound.setMasterVolume(settings.masterVolume);
    sound.setSfxVolume(settings.sfxVolume);
    sound.setMusicVolume(settings.musicVolume);
  }, [settings.masterVolume, settings.sfxVolume, settings.musicVolume, sound]);
  const updateSettings = useCallback((patch: Partial<GameSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      return next;
    });
  }, []);
  const graphicsQuality = settings.graphics;
  const showFps = settings.showFps;
  const setGraphicsQuality = useCallback((q: GraphicsChoice) => updateSettings({ graphics: q }), [updateSettings]);
  const setShowFps = useCallback((v: boolean) => updateSettings({ showFps: v }), [updateSettings]);
  const [showFloorTransition, setShowFloorTransition] = useState(false);
  const [floorTransitionData, setFloorTransitionData] = useState({ completed: 1, next: 2, kills: 0, time: 0 });
  const [showStoryIntro, setShowStoryIntro] = useState(false);
  const [showPrologue, setShowPrologue] = useState(false);
  /** Hikâye zaferi: sonsöz filmi sonuç ekranından önce, bir kez. */
  const [epilogue, setEpilogue] = useState<{ lead: { cls: PlayerClass; name?: string }; party: PlayerClass[] } | null>(null);
  const [showBossIntro, setShowBossIntro] = useState(false);
  const storyShownRef = useRef(false);
  const [copied, setCopied] = useState(false);
  const [linkShared, setLinkShared] = useState<'copied' | 'shared' | null>(null);
  // An invite link carries only the room code; the name is asked for here.
  const isInvite = nameReady && !!roomParam && roomParam !== 'new' && !nameParam && modeParam !== 'solo';
  const [inviteName, setInviteName] = useState<string | null>(null);
  // Solo needs a name too: a link without one (and no remembered name) asks first.
  const [soloName, setSoloName] = useState<string | null>(null);
  const soloNeedsName = nameReady && modeParam === 'solo' && !nameParam;
  const awaitingName = (isInvite && inviteName === null) || (soloNeedsName && soloName === null);
  const [roomEntryFlash, setRoomEntryFlash] = useState<{ roomId: number; roomNum: number; total: number } | null>(null);
  const [showRoomCleared, setShowRoomCleared] = useState(false);
  const previousPhaseRef = useRef<GamePhase | null>(null);
  const previousFloorRef = useRef(1);
  /** The floor last seen in play ('playing' / 'boss'): a floor never played (DM_START_FLOOR) gets no "Temizlendi" card. */
  const playedFloorRef = useRef(0);
  const gameStartTime = useRef(Date.now());
  const floorStartTime = useRef(Date.now());
  const floorKillsRef = useRef(0);
  /** Per-floor kills and time, accumulated for the end-of-run breakdown. */
  const floorHistoryRef = useRef<Array<{ floor: number; kills: number; seconds: number }>>([]);
  const prevMonsterCountRef = useRef(0);
  const prevRoomIdRef = useRef<number | null>(null);
  const visitedRoomsRef = useRef<Set<number>>(new Set());
  const visitedFloorRef = useRef(-1);
  const prevHpRef = useRef<number | null>(null);
  const prevLevelRef = useRef<number | null>(null);
  const prevAttackingRef = useRef(false);
  const gameOverBuiltRef = useRef(false);
  const [earnedShards, setEarnedShards] = useState(0);
  const [bestFloorEver, setBestFloorEver] = useState(0);
  const [teammateNotice, setTeammateNotice] = useState<{ text: string; tone: 'good' | 'danger'; at: number } | null>(null);
  // Tab already reached the server as `toggleMap` but had no client handler at all.
  // It now opens the build sheet, which is the natural home for "what am I?".
  const [showBuildSheet, setShowBuildSheet] = useState(false);

  // Cinematics and blocking overlays must actually suspend control. Previously only
  // phase and the pause menu were checked, so the player kept moving — and could be
  // killed — behind the prologue, boss intro, tutorial and floor transition screens.
  // A shrine's offer waits on the server until this player picks.
  const blessingOffer = (playerId && gameState?.blessingOffers?.[playerId]) || null;
  // Level-up / relic cards wait in the state too (shared/relics.ts). The card
  // strip (BuildPick) opens by itself only when no monster is close and folds
  // back into the HUD chip when one comes near (unless opened by hand: B or the
  // chip); Esc puts it away for later. It never blocks movement (by hand in solo
  // it pauses visibly and a movement key folds it: see wantPause).
  const buildOffer = (playerId && (phase === 'playing' || phase === 'boss') && gameState?.buildOffers?.[playerId]) || null;
  const [buildPickSeq, setBuildPickSeq] = useState<number | null>(null);
  const [deferredBuildSeq, setDeferredBuildSeq] = useState<number | null>(null);
  const [buildPickManual, setBuildPickManual] = useState(false);
  const hudLayout = useHudLayout();
  const buildChainRef = useRef(false);
  const buildPickOpen = buildOffer !== null && buildPickSeq === buildOffer.seq;

  // Co-op: the boss intro is a short band over the running world, not a wall.
  const humans = gameState ? Object.values(gameState.players).filter((p) => !p.isBot).length : 0;
  const bossIntroCompact = humans > 1;
  const inputBlocked =
    showPauseMenu || showPrologue || (showBossIntro && !bossIntroCompact) || showTutorial ||
    showFloorTransition || showLoading || shopOpenEvent !== null ||
    showBuildSheet || blessingOffer !== null;

  // Read by the phase effects: in co-op the world never waits for one player.
  const humansRef = useRef(humans);
  humansRef.current = humans;

  // First-run tutorial opens before the run: in co-op it used to pop up mid-run
  // while monsters kept coming. Co-op shows it in the lobby (no clock there;
  // class select has a countdown), solo on its class select (no clock).
  // The co-op prologue also plays here, in the lobby (opaque, before the run):
  // in play the world does not wait for one player, so mid-run it never opens.
  useEffect(() => {
    // A solo room is a lobby for a moment before the server says so (isSolo
    // arrives with it): the co-op prologue branch used to mark the film seen
    // there and close it at class select, so a solo player never saw it.
    const soloRun = isSolo || modeParam === 'solo';
    const before = soloRun ? phase === 'class_select' : phase === 'lobby' && !!playerId;
    if (!before) return;
    if (!soloRun && !storyShownRef.current) {
      let prologueSeen = false;
      try { prologueSeen = localStorage.getItem('dungeon-mates-prologue-seen') === '1'; } catch { /* private mode */ }
      if (!prologueSeen) {
        storyShownRef.current = true;
        try { localStorage.setItem('dungeon-mates-prologue-seen', '1'); } catch { /* private mode */ }
        setShowPrologue(true);
        return; // the tutorial follows when the prologue ends (handlePrologueComplete)
      }
    }
    let seen = false;
    try { seen = localStorage.getItem('dungeon-mates-tutorial-seen') === '1'; } catch { /* private mode */ }
    if (!seen) setShowTutorial(true);
  }, [phase, isSolo, playerId, modeParam]);

  // Read by the Tab handler without re-binding it on every overlay change.
  const overlayOpenRef = useRef(false);
  overlayOpenRef.current = showPauseMenu || shopOpenEvent !== null || blessingOffer !== null;

  const handleInput = useCallback(
    (input: PlayerInput) => {
      if ((phase === 'playing' || phase === 'boss') && !inputBlocked) {
        sendInput(input);
      }
    },
    [phase, sendInput, inputBlocked],
  );

  const { engine, fps, isTouchDevice, setTouchCooldowns, setTouchInteractVerb, setTouchDodgeState, rendererRef } = useGameLoop({
    canvas,
    gameState,
    localPlayerId: playerId,
    onInput: handleInput,
    showFps: settings.showFps,
  });

  // [rejoin] Cihazda yarım kalan sefer: aynı sekme / aynı oda / `?resume=1` sormadan döner, başka bir girişte seçtirir.
  const [pendingRun, setPendingRun] = useState<ActiveRun | null>(null);

  // Auto-join or create room once the name is resolved
  useEffect(() => {
    if (!nameReady) return;
    const run = loadActiveRun();
    if (searchParams.get('resume') === '1') {
      if (run) resumeRun(run);
      else router.push('/');
      return;
    }
    if (run) {
      const sameRoom = !!roomParam && roomParam !== 'new' && run.room === roomParam.toUpperCase();
      if (sameRoom || isRunTab(run)) { resumeRun(run); return; }
      setPendingRun(run);
      return;
    }
    startEntry();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nameReady]);

  /** Adresin istediği giriş: tek kişilik sefer, oda kurma ya da katılma. */
  function startEntry(): void {
    // Solo mode
    if (modeParam === 'solo') {
      const name = nameParam ?? '';
      // No name anywhere: the prompt below asks, then handleSoloName starts the run.
      if (name) createSoloRoom(name, Number(searchParams.get('bots')) || 0);
      return;
    }

    if (!nameParam) {
      // Invite links land here without a name: JoinPrompt asks for one. They
      // used to be bounced to the landing, losing the room code on the way.
      if (isInvite) return;
      router.push('/');
      return;
    }

    if (roomParam === 'new') {
      createRoom(nameParam);
    } else if (roomParam) {
      joinRoom(roomParam, nameParam);
    }
  }

  const handleInviteJoin = useCallback((name: string) => {
    if (!roomParam) return;
    const code = roomParam.toUpperCase();
    setInviteName(name);
    // Saves the name and a tab ticket: a reload rejoins the same room under the same name.
    joinGameUrl(code, name);
    joinRoom(code, name);
  }, [roomParam, joinRoom]);

  const handleSoloName = useCallback((name: string) => {
    savePlayerName(name);
    setSoloName(name);
    createSoloRoom(name, Number(searchParams.get('bots')) || 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [createSoloRoom]);

  // Handle phase transitions
  useEffect(() => {
    const prevPhase = previousPhaseRef.current;
    previousPhaseRef.current = phase;

    if (!prevPhase || prevPhase === phase) return;

    // The run clock starts when play begins. It used to start at component mount,
    // so reported run time included lobby and class-select idling.
    if (phase === 'playing' && prevPhase !== 'playing' && prevPhase !== 'boss' && prevPhase !== 'shopping') {
      gameStartTime.current = Date.now();
    }

    // Show prologue cinematic when first entering playing phase
    // Co-op: a tutorial still open when the lobby moves on (class select has a
    // clock) or the run starts goes away; it was shown before the run and the
    // world does not wait. Solo pauses, so there it may stay.
    if ((prevPhase === 'lobby' && phase === 'class_select' && !isSolo)
      || (prevPhase === 'class_select' && phase === 'playing' && humansRef.current > 1)) {
      setShowTutorial((open) => {
        if (open) { try { localStorage.setItem('dungeon-mates-tutorial-seen', '1'); } catch { /* private mode */ } }
        return false;
      });
      setShowPrologue(false);
    }
    if (prevPhase === 'class_select' && phase === 'playing') {
      // Once per device: the prologue used to replay on every run (and in co-op
      // the player watching it stood still while the run went on).
      let prologueSeen = storyShownRef.current;
      try { prologueSeen ||= localStorage.getItem('dungeon-mates-prologue-seen') === '1'; } catch { /* private mode */ }
      // Co-op: never mid-run (it played in the lobby, or waits for a solo run).
      if (!prologueSeen && humansRef.current <= 1) {
        storyShownRef.current = true;
        try { localStorage.setItem('dungeon-mates-prologue-seen', '1'); } catch { /* private mode */ }
        setShowPrologue(true);
        return;
      }
      // Fallback (solo only, the world pauses): tutorial if it was never seen.
      const tutorialSeen = localStorage.getItem('dungeon-mates-tutorial-seen');
      if (!tutorialSeen && humansRef.current <= 1) {
        setShowTutorial(true);
        return;
      }
    }

    // Show boss intro when entering boss phase
    if (phase === 'boss' && prevPhase === 'playing') {
      setShowBossIntro(true);
      return;
    }

    // Show loading screen for phase transitions
    const LOADING_MESSAGES: Partial<Record<GamePhase, string>> = {
      playing: 'Zindan hazırlanıyor',
    } as const;

    const msg = LOADING_MESSAGES[phase];
    // [descent] Out of the shop the floor transition (descent film) is the one curtain;
    // the extra "Zindan hazırlanıyor" screen after it read as a second load.
    if (msg && prevPhase !== 'shopping') {
      setLoadingMessage(msg);
      setShowLoading(true);
      const timer = setTimeout(() => setShowLoading(false), 2000);
      // A phase change inside those 2 s (a run lost at once, a boss room at the
      // start) cancels the timer: the curtain must still lift, or it covers the
      // game-over screen for good.
      return () => { clearTimeout(timer); setShowLoading(false); };
    }
  }, [phase, isSolo]);

  // Track monster kills per floor
  useEffect(() => {
    if (!gameState) return;
    // Count alive monsters without allocating intermediate arrays
    let currentMonsterCount = 0;
    const monstersObj = gameState.monsters;
    for (const id in monstersObj) {
      if (monstersObj[id].alive) currentMonsterCount++;
    }
    if (prevMonsterCountRef.current > 0 && currentMonsterCount < prevMonsterCountRef.current) {
      floorKillsRef.current += prevMonsterCountRef.current - currentMonsterCount;
    }
    prevMonsterCountRef.current = currentMonsterCount;
  }, [gameState?.monsters]);

  // Floor transition — driven solely by the authoritative dungeon floor.
  // There used to be a second effect racing this one off `floorCompleteEvent`; the
  // two disagreed about the `next` floor number and only this one restarts the
  // music, so whichever won the race decided whether the soundtrack changed.
  useEffect(() => {
    if (!gameState) return;
    const currentFloor = gameState.dungeon.currentFloor;
    // Only a floor actually played can be "cleared": the dev start floor
    // (DM_START_FLOOR) jumped 1 → N before play and showed "Kat 1 Temizlendi · 0 canavar".
    const playedPrev = playedFloorRef.current === previousFloorRef.current;
    if (gameState.phase === 'playing' || gameState.phase === 'boss') playedFloorRef.current = currentFloor;
    if (currentFloor > previousFloorRef.current && !playedPrev) {
      floorKillsRef.current = 0;
      floorStartTime.current = Date.now();
      sound.startAmbience(themeFloorOf(currentFloor));
    } else if (currentFloor > previousFloorRef.current) {
      const floorTime = Math.floor((Date.now() - floorStartTime.current) / 1000);
      // Kept for the run summary — a total says how the run went, the breakdown
      // says where it went wrong.
      floorHistoryRef.current.push({
        floor: previousFloorRef.current,
        kills: floorKillsRef.current,
        seconds: floorTime,
      });
      setFloorTransitionData({
        completed: previousFloorRef.current,
        next: currentFloor,
        kills: floorKillsRef.current,
        time: floorTime,
      });
      setShowFloorTransition(true);
      floorKillsRef.current = 0;
      floorStartTime.current = Date.now();
      // Ambience for the new floor; the music director (syncWithState) moves the
      // score to the new floor's theme on its own.
      // themeFloorOf: past floor 10 (Sonsuz Derinlik) the soundtrack loops with the theme.
      sound.startAmbience(themeFloorOf(currentFloor));
    }
    previousFloorRef.current = currentFloor;
  }, [gameState?.dungeon.currentFloor, gameState]);

  // Act card: the first floor of a new act (Yüzey → Derinlikler → Ateşin Kalbi)
  // gets a short card once the floor transition and loading curtain are gone.
  // Modes without the story's floors (Boss Koşusu, Kuşatma) skip it.
  const lastActRef = useRef<ActId | 0>(0);
  const [pendingAct, setPendingAct] = useState<ActId | null>(null);
  const [actCard, setActCard] = useState<ActId | null>(null);
  const [actFilm, setActFilm] = useState<ActId | null>(null);
  const storyFloor = gameState?.dungeon.currentFloor;
  const runMode = gameState?.mode ?? mode;
  useEffect(() => {
    if (phase === 'lobby' || phase === 'class_select') { lastActRef.current = 0; setPendingAct(null); setActCard(null); setActFilm(null); return; }
    if (phase !== 'playing' || !storyFloor || runMode === 'bossrush' || runMode === 'horde' || isArenaMode(runMode)) return; // [training] [duel] perde kartı yok
    const act = actForFloor(storyFloor).id;
    if (act === lastActRef.current) return;
    lastActRef.current = act;
    setActCard(null); // kısa süren katta asılı kalan eski perde kartı yeni perdede çıkmasın
    if (roomCode && actShownInRoom(roomCode) === act) return; // [rejoin] already shown before the reload / return
    setPendingAct(act);
  }, [phase, storyFloor, runMode, roomCode]);
  // A boss down (server: boss_dialogue phase 99 = its fall line).
  const [fallBeat, setFallBeat] = useState<{ bossType: string; line: string; key: number } | null>(null);
  useEffect(() => {
    if (bossDialogue?.phase === 99) setFallBeat({ bossType: bossDialogue.bossType, line: bossDialogue.dialogue, key: Date.now() });
  }, [bossDialogue]);
  const closeFallBeat = useCallback(() => setFallBeat(null), []);
  const storyBeatBlocked = showFloorTransition || showLoading || showPrologue || showTutorial || showPauseMenu || actFilm !== null
    || (showBossIntro && !bossIntroCompact) || phase !== 'playing' || fallBeat !== null;
  useEffect(() => {
    if (pendingAct === null || storyBeatBlocked) return;
    // After the curtain lifts and the floor's own notes (path, objective) have faded:
    // the act card gets the band to itself.
    // Solo story: a new act opens with its short film once per device (the world
    // pauses); afterwards, and in co-op (the world does not wait), the act card.
    const film = humansRef.current === 1 && STORY_ENDING_MODES.has(runMode) && ACT_FILMS[pendingAct] && !actFilmSeen(pendingAct);
    const t = window.setTimeout(() => {
      if (film) { markActFilmSeen(pendingAct); setActFilm(pendingAct); } else setActCard(pendingAct);
      if (roomCode) markActShownInRoom(roomCode, pendingAct);
      setPendingAct(null);
    }, film ? 1200 : 3400);
    return () => window.clearTimeout(t);
  }, [pendingAct, storyBeatBlocked, runMode, roomCode]);
  const closeActCard = useCallback(() => setActCard(null), []);
  const closeActFilm = useCallback(() => setActFilm(null), []);

  const localPlayer = gameState?.players[playerId];
  // The boss on this floor, for the intro card (not tied to the floor number in every mode).
  const activeBossType = useMemo(() => {
    if (!gameState) return undefined;
    for (const id in gameState.monsters) {
      const m = gameState.monsters[id];
      if (m.type.startsWith('boss_')) return m.type;
    }
    return undefined;
  }, [gameState]);

  // Solo story: the meeting with Karanmir is a short film once per device (the
  // world pauses like the intro card); afterwards, and in co-op, the intro card.
  const [bossFilm, setBossFilm] = useState<'pending' | 'film' | 'card'>('pending');
  const runFloor = gameState?.dungeon.currentFloor ?? 0;
  useEffect(() => {
    if (!showBossIntro) { setBossFilm('pending'); return; }
    if (bossFilm !== 'pending') return;
    const finalBoss = activeBossType ? activeBossType === FINAL_BOSS_TYPE : isFinalFloor(runMode, runFloor);
    if (humans === 1 && STORY_ENDING_MODES.has(runMode) && finalBoss && !finalFilmSeen()) {
      markFinalFilmSeen();
      setBossFilm('film');
    } else setBossFilm('card');
  }, [showBossIntro, bossFilm, activeBossType, runMode, runFloor, humans]);

  // Any live monster within reach of the local player keeps the build picker shut.
  const BUILD_PICK_SAFE_TILES = 7;
  const threatNear = useMemo(() => {
    if (!gameState || !localPlayer) return false;
    if (gameState.duel?.phase === 'fight') return true; // [duel] raunt sürerken kart şeridi çipte bekler
    if (gameState.phase === 'boss') return true; // boss dövüşü sürerken uzaktaki boss da tehdittir: şerit dövüşü örtmesin
    const { x, y } = localPlayer.position;
    for (const id in gameState.monsters) {
      const m = gameState.monsters[id];
      if (!m.alive) continue;
      const dx = m.position.x - x;
      const dy = m.position.y - y;
      if (dx * dx + dy * dy < BUILD_PICK_SAFE_TILES * BUILD_PICK_SAFE_TILES) return true;
    }
    return false;
  }, [gameState, localPlayer]);

  // HUD windows (M full map, I inventory) count too: the strip folds under them and returns.
  const hudWindowOpen = useHudWindowOpen();
  const otherOverlay = showPauseMenu || showPrologue || showBossIntro || showTutorial || showFloorTransition
    || showLoading || shopOpenEvent !== null || blessingOffer !== null || showBuildSheet || hudWindowOpen;
  // Shown: requested, nothing else on screen, the hero standing, and calm (or opened by hand).
  const buildStripShown = buildPickOpen && localPlayer !== undefined && localPlayer.alive && !otherOverlay
    && !gameOverStats && (!threatNear || buildPickManual);
  useEffect(() => {
    if (!buildOffer) {
      if (buildPickSeq !== null) setBuildPickSeq(null);
      if (buildPickManual) setBuildPickManual(false);
      return;
    }
    if (buildPickSeq === buildOffer.seq || otherOverlay) return;
    // The next card in a queue follows straight on from the last pick.
    if (buildChainRef.current || (!threatNear && deferredBuildSeq !== buildOffer.seq)) {
      buildChainRef.current = false;
      setBuildPickSeq(buildOffer.seq);
    }
  }, [buildOffer, buildPickSeq, deferredBuildSeq, threatNear, otherOverlay]);

  // [level-feel] A strip put away ("Sonra Seç") stays a chip only for that fight: once the
  // fight is over it opens by itself again (8 picks waited unseen behind one early Esc).
  const hadThreatRef = useRef(false);
  useEffect(() => {
    if (threatNear) { hadThreatRef.current = true; return; }
    if (hadThreatRef.current) { hadThreatRef.current = false; setDeferredBuildSeq(null); }
  }, [threatNear]);

  const handlePickCard = useCallback((cardId: string) => {
    buildChainRef.current = (buildOffer?.queued ?? 0) > 0;
    pickCard(cardId);
  }, [buildOffer, pickCard]);
  const deferBuildPick = useCallback(() => {
    buildChainRef.current = false;
    setBuildPickManual(false);
    setDeferredBuildSeq(buildOffer?.seq ?? null);
    setBuildPickSeq(null);
  }, [buildOffer]);
  const openBuildPick = useCallback(() => {
    if (!buildOffer) return;
    setBuildPickManual(true);
    setBuildPickSeq(buildOffer.seq);
  }, [buildOffer]);

  // Solo pause: with one person in the room, an open menu, build sheet, blessing
  // or story beat stops the world on the server (bots wait too). The card strip
  // that opens by itself never does (the hero keeps moving; a frozen world with
  // no sign read as broken WASD). Opened by hand (B / the chip) in solo it
  // pauses, says so on the strip ("Oyun Durdu · Kartını Seç"), and any movement
  // key or a tap on the game folds it back to the chip (BuildPick `paused`).
  // Co-op never pauses.
  const stripPauses = humans === 1 && buildStripShown && buildPickManual;
  const wantPause = humans === 1 && (phase === 'playing' || phase === 'boss') &&
    (showPauseMenu || showPrologue || actFilm !== null || showBossIntro || showTutorial || stripPauses || showBuildSheet || blessingOffer !== null);
  useEffect(() => {
    setPaused(wantPause);
    // Heartbeat: a dropped pause/unpause event (rate limit, reconnect = new
    // socket id) must not leave the world frozen behind a closed menu or
    // running behind an open one. Re-assert the wish every few seconds.
    if (humans !== 1 || (phase !== 'playing' && phase !== 'boss')) return;
    const t = window.setInterval(() => setPaused(wantPause), PAUSE_HEARTBEAT_MS);
    return () => window.clearInterval(t);
  }, [wantPause, setPaused, humans, phase]);

  // B opens a waiting strip (also in a fight: by hand it stays up).
  useEffect(() => {
    if (!buildOffer || buildStripShown) return;
    const onKey = (e: KeyboardEvent) => {
      if (!isBound('cards', e.code) || e.repeat) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) return;
      if (overlayOpenRef.current) return;
      e.preventDefault();
      setShowBuildSheet(false);
      setBuildPickManual(true);
      setBuildPickSeq(buildOffer.seq);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [buildOffer, buildStripShown]);

  const abilityCooldownPct = useMemo(() => {
    if (!localPlayer || localPlayer.abilityCooldownTicks <= 0) return 0;
    const maxCd = ABILITY_MAX_COOLDOWNS[localPlayer.class];
    return Math.min(localPlayer.abilityCooldownTicks / maxCd, 1);
  }, [localPlayer?.abilityCooldownTicks, localPlayer?.class]);

  // Attack cooldown, derived from the class's attack rate and the last swing tick.
  // This was previously never computed, so every cooldown indicator in the game —
  // desktop radial and mobile arc alike — was permanently pinned at "ready".
  const attackCooldownPct = useMemo(() => {
    if (!localPlayer || !gameState) return 0;
    const cdMs = CLASS_STATS[localPlayer.class].attackCooldown
      * resolveWeapon(localPlayer.class, localPlayer.weapon).cooldownMult * levelAttackMult(localPlayer.level);
    const cdTicks = Math.ceil(cdMs / (1000 / TICK_RATE));
    const elapsed = gameState.tick - localPlayer.lastAttackTime;
    if (elapsed >= cdTicks) return 0;
    return Math.min(1, Math.max(0, 1 - elapsed / cdTicks));
  }, [localPlayer?.lastAttackTime, localPlayer?.class, localPlayer?.weapon, gameState?.tick]);

  const dodgeCooldownPct = useMemo(() => {
    if (!localPlayer) return 0;
    return Math.min(1, Math.max(0, localPlayer.dodgeCooldownTicks / DODGE_COOLDOWN_TICKS));
  }, [localPlayer?.dodgeCooldownTicks]);

  // [engine-life] Seçilmiş kalite her yeni motora yazılır (menüde "Düşük" yazıp oyunun otomatikte kaldığı oluyordu).
  useEffect(() => {
    const r = rendererRef.current as { setQuality?: (q: GraphicsChoice) => void } | null;
    if (graphicsQuality !== 'auto') r?.setQuality?.(graphicsQuality);
  }, [engine, graphicsQuality, rendererRef]);

  // Push accessibility preferences into the renderer whenever they change.
  useEffect(() => {
    const r = rendererRef.current as { setAccessibility?: (o: { screenShake: number; screenFlash: boolean; ambientEffects: boolean; highContrastTelegraph: boolean; reducedMotion: boolean }) => void } | null;
    r?.setAccessibility?.({
      screenShake: settings.screenShake,
      screenFlash: settings.screenFlash,
      ambientEffects: settings.ambientEffects,
      highContrastTelegraph: settings.highContrastTelegraph,
      // The setting, or the OS preference: either one calms the combat juice.
      reducedMotion: settings.reducedMotion || prefersReducedMotion(),
    });
  }, [
    settings.screenShake, settings.screenFlash, settings.ambientEffects,
    settings.highContrastTelegraph, settings.reducedMotion, rendererRef, engine, // [engine-life] yeni motora ayarlar yeniden yazılır
  ]);

  // === Sync touch controls with game state ===
  useEffect(() => {
    if (!isTouchDevice) return;
    const skill2Pct = localPlayer
      ? Math.min(1, (localPlayer.skill2CooldownTicks ?? 0) / SECONDARY_MAX_COOLDOWNS[localPlayer.class])
      : 0;
    setTouchCooldowns(attackCooldownPct, abilityCooldownPct, skill2Pct, localPlayer ? {
      cls: localPlayer.class,
      skillSecs: Math.ceil(localPlayer.abilityCooldownTicks / TICK_RATE),
      skill2Secs: Math.ceil((localPlayer.skill2CooldownTicks ?? 0) / TICK_RATE),
    } : undefined);
  }, [isTouchDevice, attackCooldownPct, abilityCooldownPct, localPlayer?.skill2CooldownTicks, localPlayer?.abilityCooldownTicks, localPlayer?.class, setTouchCooldowns]);

  useEffect(() => {
    if (!isTouchDevice) return;
    setTouchDodgeState(dodgeCooldownPct, localPlayer?.ultimateReady ?? false);
  }, [isTouchDevice, dodgeCooldownPct, localPlayer?.ultimateReady, setTouchDodgeState]);

  // [touch-interact] Dokunmatik etkileşim düğmesi: basış bir şey yapacaksa görünür, üstünde fiiliyle.
  const touchVerb = isTouchDevice && localPlayer && gameState ? interactVerb(gameState, localPlayer) : null;
  useEffect(() => { setTouchInteractVerb(touchVerb ?? ''); }, [touchVerb, setTouchInteractVerb]);

  // The server may be asleep: poke it alongside the socket (the wait screen
  // reads how long it has been waking, from the landing page on).
  useEffect(() => { wakeServer(); }, []);
  useEffect(() => { if (connectionState === 'connected') markServerReady(); }, [connectionState]);

  // === Sound Effects ===

  // Attack sound
  useEffect(() => {
    if (!localPlayer) return;
    const wasAttacking = prevAttackingRef.current;
    prevAttackingRef.current = localPlayer.attacking;

    // Only play on transition from false -> true. Voiced per weapon, not per class:
    // an axe and a spear should not share a swing.
    // [predict] A swing the renderer already voiced on the press is not voiced again.
    if (localPlayer.attacking && !wasAttacking && performance.now() - inputLog.swingPredAt > PREDICTED_SWING_MS) {
      sound.playWeaponSwing(resolveWeapon(localPlayer.class, localPlayer.weapon).kind);
    }
  }, [localPlayer?.attacking, localPlayer?.class, localPlayer?.weapon, sound]);

  // [predict] The renderer draws the local swing on the press; it is voiced then too.
  const swingKind = localPlayer ? resolveWeapon(localPlayer.class, localPlayer.weapon).kind : null;
  useEffect(() => {
    if (!swingKind) return;
    inputLog.onPredictedSwing = () => sound.playWeaponSwing(swingKind);
    // [hit-predict] The predicted melee impact is voiced on its strike frame.
    inputLog.onPredictedImpact = (x, y) => sound.playHit(x, y);
    return () => { inputLog.onPredictedSwing = null; inputLog.onPredictedImpact = null; };
  }, [swingKind, sound]);

  // The music director: theme, intensity (awake monsters, boss phase), low
  // health, listener position and state-derived cues (telegraphs, dodge).
  // [lean-hud] Fed from the state feed on every tick (not the React commit, which
  // the low tier thins to 10 Hz): state-diff cues never skip a tick.
  const hasState = !!gameState;
  useEffect(() => {
    const id = playerId ?? null;
    const sync = (s: GameState | null) => sound.syncWithState(phase, hasState ? s : null, id);
    sync(stateFeed.state);
    stateFeed.onPublish = sync;
    return () => { if (stateFeed.onPublish === sync) stateFeed.onPublish = null; };
  }, [phase, hasState, playerId, sound]);

  // Phase change sounds + floor ambience. Which theme plays is the director's
  // job (syncWithState above); these are the one-shots that mark the moment.
  useEffect(() => {
    if (phase === 'playing') {
      sound.startAmbience(themeFloorOf(gameState?.dungeon.currentFloor ?? 1));
    }
    if (phase === 'boss') {
      sound.stopAmbience();
      sound.playBossAppear();
      haptic('boss');
    }
    if (phase === 'victory') { sound.stopAmbience(); sound.playVictory(); }
    if (phase === 'defeat') { sound.stopAmbience(); sound.playDefeat(); }
    // The floor is read once on entering the phase; floor changes have their own effect.
  }, [phase, sound]); // eslint-disable-line react-hooks/exhaustive-deps

  // Monster kill sounds
  useEffect(() => {
    if (monsterKillEvents.length > 0) {
      const last = monsterKillEvents[monsterKillEvents.length - 1];
      const m = gameState?.monsters[last.monsterId];
      sound.playMonsterHurt(m?.position.x, m?.position.y);
      if (last.killerId === playerId) haptic('kill'); // arkadaşının öldürdüğü senin elini titretmez
    }
  }, [monsterKillSeq]); // eslint-disable-line react-hooks/exhaustive-deps

  // Loot pickup: sound plus a sparkle burst at the picker's feet.
  useEffect(() => {
    if (lootPickupEvents.length === 0) return;
    const latest = lootPickupEvents[lootPickupEvents.length - 1];
    if (latest.lootType === 'gold') sound.playGoldPickup();
    else if (latest.lootType === 'health_potion') sound.playHealthPotion();
    else sound.playLootPickup();
    if (latest.playerId === playerId) haptic('light');

    const picker = gameState?.players[latest.playerId];
    const r = rendererRef.current as { emitPickupBurst?: (x: number, y: number, t: string) => void } | null;
    if (picker && r?.emitPickupBurst) {
      r.emitPickupBurst(picker.position.x, picker.position.y, latest.lootType);
    }
  }, [lootPickupSeq]); // eslint-disable-line react-hooks/exhaustive-deps

  // Player damage sound
  useEffect(() => {
    if (!localPlayer) return;
    if (prevHpRef.current !== null && localPlayer.hp < prevHpRef.current) {
      sound.playPlayerHurt();
      // A double pulse below a quarter health — the phone has no room for a
      // vignette, so the warning has to be felt rather than seen.
      haptic(localPlayer.hp / localPlayer.maxHp <= 0.25 ? 'critical' : 'hurt');
    }
    if (prevHpRef.current !== null && prevHpRef.current > 0 && localPlayer.hp <= 0) haptic('death');
    prevHpRef.current = localPlayer.hp;
  }, [localPlayer?.hp, sound]);

  // Floor complete sound
  useEffect(() => {
    if (showFloorTransition) sound.playFloorComplete();
  }, [showFloorTransition, sound]);

  // Room cleared sound + banner
  useEffect(() => {
    if (roomClearedEvents.length > 0) {
      sound.playRoomCleared();
      setShowRoomCleared(true);
      const timer = setTimeout(() => setShowRoomCleared(false), 2000);
      // Son sıradan oda da temizlendiyse boss kapısının mührü kalkar: kapı sesi (durumdan türer, ayrı olay yok).
      const rooms = gameState?.dungeon.rooms;
      let bossShut = false, othersLeft = false;
      if (rooms) for (const r of rooms) { if (r.isBossRoom) bossShut = !r.cleared; else if (!r.cleared) othersLeft = true; }
      const door = bossShut && !othersLeft ? setTimeout(() => sound.playDoorOpen(), 650) : null;
      return () => { clearTimeout(timer); if (door) clearTimeout(door); };
    }
  }, [roomClearedSeq]); // eslint-disable-line react-hooks/exhaustive-deps

  // Room entry flash: only the LOCAL hero's own first entry into a room on this
  // floor (the server's currentRoomId follows the busiest room, so in co-op it
  // flashed whenever teammates moved, and its index did not match the map).
  // The number is the map's "entered" count; never during a boss fight.
  useEffect(() => {
    if (!gameState) return;
    const me = gameState.players[playerId];
    if (!me) return;
    const floor = gameState.dungeon.currentFloor;
    if (visitedFloorRef.current !== floor) {
      visitedFloorRef.current = floor;
      visitedRoomsRef.current.clear();
      prevRoomIdRef.current = null;
    }
    const rooms = gameState.dungeon.rooms;
    const px = me.position.x, py = me.position.y;
    let here: (typeof rooms)[number] | null = null;
    for (let i = 0; i < rooms.length; i++) {
      const r = rooms[i];
      if (px >= r.x && px < r.x + r.width && py >= r.y && py < r.y + r.height) { here = r; break; }
    }
    if (!here || here.id === prevRoomIdRef.current) return;
    const first = prevRoomIdRef.current === null;
    prevRoomIdRef.current = here.id;
    if (visitedRoomsRef.current.has(here.id)) return;
    visitedRoomsRef.current.add(here.id);
    if (first || phase === 'boss' || here.isBossRoom) return;
    setRoomEntryFlash({ roomId: here.id, roomNum: visitedRoomsRef.current.size, total: rooms.length });
  }, [gameState, playerId, phase]);
  useEffect(() => {
    if (!roomEntryFlash) return;
    const timer = setTimeout(() => setRoomEntryFlash(null), 1200);
    return () => clearTimeout(timer);
  }, [roomEntryFlash]);

  // Level up sound
  useEffect(() => {
    if (!localPlayer) return;
    if (prevLevelRef.current !== null && localPlayer.level > prevLevelRef.current) {
      sound.playLevelUp();
      haptic('levelUp');
    }
    prevLevelRef.current = localPlayer.level;
  }, [localPlayer?.level, sound]);

  // Chest opened sound
  const seenChestRef = useRef(new WeakSet<object>());
  useEffect(() => {
    if (chestOpenedEvents.length > 0) sound.playChestOpen();
    // [chest-open] Liste son 10 olayla sınırlı: her olay bir kez işlenir.
    const renderer = rendererRef.current as { triggerChestOpen?: (state: GameState, tx: number, ty: number) => void } | null;
    for (let i = 0; i < chestOpenedEvents.length; i++) {
      const ev = chestOpenedEvents[i];
      if (seenChestRef.current.has(ev)) continue;
      seenChestRef.current.add(ev);
      if (gameState && renderer?.triggerChestOpen) renderer.triggerChestOpen(gameState, ev.x, ev.y);
    }
  }, [chestOpenedSeq]); // eslint-disable-line react-hooks/exhaustive-deps

  // Stairs used sound
  useEffect(() => {
    if (stairsUsedEvents.length > 0) sound.playStairsDescend();
  }, [stairsUsedSeq]); // eslint-disable-line react-hooks/exhaustive-deps

  // Pause menu sound.
  //
  // Guarded on a ref rather than just the boolean: the effect also runs on
  // mount, when the menu is closed, and would fire a close chime at the moment
  // the player enters the dungeon.
  const pauseWasOpen = useRef(false);
  useEffect(() => {
    if (showPauseMenu) sound.playMenuOpen();
    else if (pauseWasOpen.current) sound.playMenuClose();
    pauseWasOpen.current = showPauseMenu;
  }, [showPauseMenu, sound]);

  const floorForSfx = gameState?.dungeon.currentFloor ?? 1;

  // Footsteps.
  //
  // Driven off the server's velocity rather than a timer, so the cadence
  // follows what the character is actually doing — it stops the instant the
  // player does, and it does not fire while stunned or knocked back into a
  // wall. playFootstep carries its own 220ms gate, so calling it on every
  // 20Hz state update is the intended usage rather than a spam risk.
  useEffect(() => {
    if (!localPlayer?.alive) return;
    const v = localPlayer.velocity;
    if (Math.abs(v.x) > 0.02 || Math.abs(v.y) > 0.02) sound.playFootstep(floorForSfx);
  }, [localPlayer?.position.x, localPlayer?.position.y, localPlayer?.alive, floorForSfx, sound]);

  // Stop music & ambience on unmount
  useEffect(() => {
    return () => { sound.stopMusic(); sound.stopAmbience(); };
  }, [sound]);

  const handleFloorTransitionContinue = useCallback(() => {
    setShowFloorTransition(false);
  }, []);

  const handlePrologueComplete = useCallback(() => {
    setShowPrologue(false);
    // Show tutorial after prologue if not seen: solo (the world pauses) or the
    // co-op lobby (nothing runs yet).
    const tutorialSeen = localStorage.getItem('dungeon-mates-tutorial-seen');
    if (!tutorialSeen && (humansRef.current <= 1 || previousPhaseRef.current === 'lobby')) {
      setShowTutorial(true);
    }
  }, []);

  const handleStoryIntroComplete = useCallback(() => {
    setShowStoryIntro(false);
    // Show tutorial after story if not seen
    const tutorialSeen = localStorage.getItem('dungeon-mates-tutorial-seen');
    if (!tutorialSeen && humansRef.current <= 1) {
      setShowTutorial(true);
    }
  }, []);

  const handleBossIntroComplete = useCallback(() => {
    setShowBossIntro(false);
  }, []);

  const handleTutorialComplete = useCallback(() => {
    setShowTutorial(false);
    localStorage.setItem('dungeon-mates-tutorial-seen', '1');
  }, []);

  // Pause menu via Escape key
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && (phase === 'playing' || phase === 'boss')) {
        e.preventDefault();
        setShowPauseMenu((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [phase]);

  // The HUD's right-column slot the challenge tracker docks into.
  const [trackerSlot, setTrackerSlot] = useState<HTMLDivElement | null>(null);

  // The touch controls live on their own fixed canvas above the page (z 50);
  // under the game-over screen they must not draw or catch taps.
  useEffect(() => {
    const root = document.documentElement;
    if (gameOverStats) root.setAttribute('data-dm-gameover', '');
    else root.removeAttribute('data-dm-gameover');
    return () => root.removeAttribute('data-dm-gameover');
  }, [gameOverStats]);

  // Handle game over. `game_over` was never handled, so that phase dropped through
  // to the live canvas with no summary and no way out.
  useEffect(() => {
    if (phase === 'victory' || phase === 'defeat' || phase === 'game_over') {
      // Snapshot once. gameState ticks at 20Hz, so without this guard the summary
      // rebuilt its stats object every tick and the elapsed `time` kept climbing
      // while the player was reading it.
      if (gameOverBuiltRef.current) return;
      gameOverBuiltRef.current = true;

      const localPlayer = gameState?.players[playerId];
      const allPlayers = gameState ? Object.values(gameState.players) : [];
      // The server's clock is the truth; the local one only stands in until the
      // summary arrives (a run that ends right after it starts read "1 sn").
      const runSeconds = (runSummary?.party?.durationSec || Math.floor((Date.now() - gameStartTime.current) / 1000));
      const maxScore = allPlayers.length > 0
        ? Math.max(...allPlayers.map((p) => p.score))
        : 0;
      const playerIsMVP = allPlayers.length > 1 && (localPlayer?.score ?? 0) >= maxScore;
      // Kills and downs come from the server's run counters: `score` also holds
      // gold shares and bonuses, and `alive` only says how the run ended.
      const rowOf = (id: string) => runSummary?.players.find((r) => r.playerId === id);
      const myRow = rowOf(playerId);

      // Build party stats
      const partyStats = allPlayers.map((p) => ({
        name: p.name,
        playerClass: p.class,
        kills: rowOf(p.id)?.kills ?? p.score,
        damage: p.totalDamageDealt,
        gold: p.goldCollected,
      }));

      // Defeat cause — check every boss, not just Karanmir. Dying to any of the
      // other four bosses used to report the generic "dungeon monsters" line.
      let defeatCause: string | undefined;
      if (phase !== 'victory') {
        // Yalnız yakındaki boss suçlanır: katın öbür ucundaki Bekçi, bir paketin sildiği takımı "yenmiş" görünüyordu.
        const me = localPlayer?.position;
        const bossAlive = gameState && me
          ? Object.values(gameState.monsters).find((m) => m.type.startsWith('boss_') && m.alive
            && Math.hypot(m.position.x - me.x, m.position.y - me.y) <= DEFEAT_BOSS_RANGE)
          : null;
        defeatCause = bossAlive
          ? `${monsterDisplay(bossAlive.type).name} seni yendi`
          : gameState?.rush && gameState.rush.remaining <= 0
            ? 'Süre doldu'
            : gameState?.horde
              ? `Kuşatmanın ${Math.max(1, gameState.horde.wave)}. dalgası seni yendi`
              : `${gameState?.dungeon.currentFloor ?? 1}. katın canavarları seni yendi`;
      }

      if (phase === 'victory' && STORY_ENDING_MODES.has(gameState?.mode ?? mode)) {
        setEpilogue({
          lead: { cls: (localPlayer?.class ?? 'warrior') as PlayerClass, name: localPlayer?.name },
          party: allPlayers.map((p) => p.class as PlayerClass),
        });
      }
      setGameOverStats({
        phase: phase === 'victory' ? 'victory' : 'defeat',
        kills: myRow?.kills ?? localPlayer?.score ?? 0,
        damage: localPlayer?.totalDamageDealt ?? 0,
        gold: localPlayer?.goldCollected ?? 0,
        floors: gameState?.dungeon.currentFloor ?? 1,
        time: runSeconds,
        level: localPlayer?.level ?? 1,
        deaths: myRow?.deaths ?? (localPlayer?.alive === false ? 1 : 0),
        isMVP: playerIsMVP,
        floorHistory: floorHistoryRef.current.slice(),
        partyStats,
        defeatCause,
      });

      // Persist the run and award meta currency. Guarded by gameOverBuiltRef above,
      // so this happens exactly once per run.
      const outcome: 'victory' | 'defeat' = phase === 'victory' ? 'victory' : 'defeat';
      const record = {
        at: Date.now(),
        outcome,
        playerClass: (localPlayer?.class ?? 'warrior') as PlayerClass,
        floors: gameState?.dungeon.currentFloor ?? 1,
        kills: myRow?.kills ?? localPlayer?.score ?? 0,
        damage: localPlayer?.totalDamageDealt ?? 0,
        gold: localPlayer?.goldCollected ?? 0,
        level: localPlayer?.level ?? 1,
        time: runSeconds,
        difficulty: gameState?.difficulty ?? difficulty,
        mode: gameState?.mode ?? mode,
        // The day the server seeded the dungeon with; today's key until the summary arrives.
        dailySeed: (gameState?.mode ?? mode) === 'daily' ? (runSummary?.dailySeed ?? dailyKey()) : undefined,
      };
      // [training] [duel] Arena modları ödülsüz: kayıt, kadim altın, rekor yok.
      if (!isArenaMode(record.mode)) {
        setEarnedShards(shardsForRun(record));
        const nextMeta = recordRun(loadMeta(), record);
        saveMeta(nextMeta);
        setBestFloorEver(nextMeta.bestFloor);
      } else setEarnedShards(0);
    }
  }, [phase, gameState, playerId, difficulty, mode, runSummary]);

  // Kodeks: yalnız sunucunun sefer sayaçlarından (ara sayaçlar birleşir, bitiş bir kez işlenir).
  useEffect(() => { if (runProgress) noteCodexProgress(runProgress); }, [runProgress]);
  useEffect(() => { if (runSummary && !isArenaMode(runSummary.mode)) applyCodexRun(runSummary); }, [runSummary]); // [training] [duel]
  // A summary that lands after the game-over snapshot still corrects kills and downs.
  useEffect(() => {
    if (!runSummary) return;
    const mine = runSummary.players.find((r) => r.playerId === playerId);
    if (!mine) return;
    const serverTime = runSummary.party?.durationSec ?? 0;
    setGameOverStats((prev) => {
      if (!prev) return prev;
      const time = serverTime > 0 ? serverTime : prev.time;
      return prev.kills !== mine.kills || prev.deaths !== mine.deaths || prev.time !== time
        ? { ...prev, kills: mine.kills, deaths: mine.deaths, time }
        : prev;
    });
  }, [runSummary, playerId]);

  // Hand the player's persistent bonuses to the server when the run starts.
  // Başlangıç Lütfu: rütbe ve tercih cihazda (anahtar yalnız rütbe yetince görünür);
  // sunucu bayrağı alan oyuncuya sefer başında tek bir tılsım teklifi açar.
  const [startBoon, setStartBoon] = useState(true);
  useEffect(() => { setStartBoon(startBoonPref()); }, []);
  const pickedClassRef = useRef<{ cls: PlayerClass; cosmetic?: CosmeticId } | null>(null);
  const handleSelectClass = useCallback((playerClass: PlayerClass, cosmetic?: CosmeticId) => {
    pickedClassRef.current = { cls: playerClass, cosmetic };
    selectClass(playerClass, { ...metaBonuses(loadMeta()), startBoon: startBoon && startBoonUnlocked(loadChallenges()) }, cosmetic);
  }, [selectClass, startBoon]);
  const toggleStartBoon = useCallback((on: boolean) => {
    setStartBoon(on);
    setStartBoonPref(on);
    // Sınıf zaten seçildiyse tercihi sunucuya yeniden bildir (seçim tekrarı zararsız).
    const picked = pickedClassRef.current;
    if (picked) selectClass(picked.cls, { ...metaBonuses(loadMeta()), startBoon: on && startBoonUnlocked(loadChallenges()) }, picked.cosmetic);
  }, [selectClass]);

  const handlePlayAgain = useCallback(() => {
    clearActiveRun(); // [rejoin]
    if (isSolo) {
      // Restart solo under the same name
      window.location.href = soloGameUrl();
    } else {
      navigate('/', EXIT_TO_MENU);
    }
  }, [navigate, isSolo]);

  const handleMainMenu = useCallback(() => {
    navigate('/', EXIT_TO_MENU);
  }, [navigate]);

  const handleCopyCode = useCallback(async () => {
    if (!roomCode) return;
    try {
      await navigator.clipboard.writeText(roomCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API not available
    }
  }, [roomCode]);

  // The invite used to end in `&name=`, which the page read as "no name" and
  // redirected home — every shared link dropped the friend on the landing.
  // Phones get the system share sheet (WhatsApp is where invites go); desktops
  // get the clipboard.
  const handleShareLink = useCallback(async () => {
    if (!roomCode) return;
    const url = inviteUrl(window.location.origin, roomCode);
    const touch = window.matchMedia?.('(pointer: coarse)').matches ?? false;
    if (touch && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: 'Dungeon Mates', text: `${roomCode} odasında seni bekliyorum.`, url });
        setLinkShared('shared');
        setTimeout(() => setLinkShared(null), 2000);
        return;
      } catch (e) {
        // The user closed the sheet: nothing to do. Anything else falls through
        // to the clipboard.
        if (e instanceof DOMException && e.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setLinkShared('copied');
      setTimeout(() => setLinkShared(null), 2000);
    } catch {
      // Clipboard API not available
    }
  }, [roomCode]);

  const handlePauseResume = useCallback(() => {
    setShowPauseMenu(false);
  }, []);

  const handleQualityChange = useCallback((q: GraphicsChoice) => {
    setGraphicsQuality(q);
    const renderer = rendererRef.current as { setQuality?: (q: string) => void } | null;
    if (renderer?.setQuality) {
      renderer.setQuality(q);
    }
  }, [rendererRef]);

  // Route server-side damage metadata into renderer for richer feedback (crit flash, element particles, shake)
  // Also trigger elemental SFX per damage event
  const lastDamageIdx = useRef(0);
  useEffect(() => {
    const renderer = rendererRef.current as {
      queueDamageMeta?: (id: string, meta: Record<string, unknown>) => void;
      addCombatLabel?: (id: string, text: string, color: string) => void;
    } | null;
    // Process only new events since last run
    // By arrival number, not index: the list is capped at 30 and pruned by
    // age, so an index stopped advancing after the 30th hit and every later
    // hit lost its crit flag, element, label and sound.
    const seen = lastDamageIdx.current;
    for (let i = 0; i < damageEvents.length; i++) {
      const ev = damageEvents[i];
      if (!ev?.targetId || ev.seq <= seen) continue;
      if (ev.seq > lastDamageIdx.current) lastDamageIdx.current = ev.seq;
      // A swing that missed (Sis Bombası) or was soaked whole (Kutsal Kalkan):
      // no damage happened, so only the word is shown.
      const tgt = gameState?.monsters[ev.targetId] ?? gameState?.players[ev.targetId];
      const tx = tgt?.position.x;
      const ty = tgt?.position.y;
      if (ev.value === 0 && ev.label) {
        const def = COMBAT_LABELS[ev.label];
        renderer?.addCombatLabel?.(ev.targetId, def.text, def.color);
        if (ev.label === 'miss') sound.playMiss(tx, ty);
        // Hamleler: Kusursuz/Savuşturma ring from the hero's own state edge,
        // Kaynatma/Işık Patlaması from their zone; İnfaz lands like a crit.
        else if (ev.label === 'execute') sound.playCriticalHit(tx, ty);
        else if (TECH_SOUND[ev.label]) sound.playTechStrike(TECH_SOUND[ev.label]!, tx, ty);
        else if (ev.label === 'parry') { if (ev.targetId !== playerId) sound.playBlock(tx, ty); }
        else if (ev.label !== 'perfect' && ev.label !== 'catalyst' && ev.label !== 'ward_burst') sound.playBlock(tx, ty);
        continue;
      }
      if (renderer?.queueDamageMeta) {
        renderer.queueDamageMeta(ev.targetId, {
          isCrit: ev.type === 'critical',
          isHeal: ev.type === 'heal',
          damageType: ev.damageType,
          kx: ev.kx,
          ky: ev.ky,
          shake: ev.shake,
          value: ev.value,
          sourceId: ev.sourceId,
        });
      }
      // Kırılma! / Patlama! / Blok — a word above the target, not just a number.
      if (ev.label && renderer?.addCombatLabel) {
        const def = COMBAT_LABELS[ev.label];
        renderer.addCombatLabel(ev.targetId, def.text, def.color);
      }
      // Sınıf tekniği isabetle birlikte gelirse (Erime) kendi tınısı da çalar.
      if (ev.label && TECH_SOUND[ev.label]) sound.playTechStrike(TECH_SOUND[ev.label]!, tx, ty);
      // Elemental SFX — type-aware variation (skip heals, they have own pickup sound)
      if (ev.type === 'heal') continue;
      // Panned and attenuated by where the hit landed.
      if (ev.label === 'block' || ev.label === 'barrier') {
        sound.playBlock(tx, ty);
      } else if (ev.type === 'critical') {
        sound.playCriticalHit(tx, ty);
      } else if (ev.damageType === 'fire') {
        sound.playFireHit(tx, ty);
      } else if (ev.damageType === 'ice') {
        sound.playIceHit(tx, ty);
      } else if (ev.damageType === 'poison') {
        sound.playPoisonHit(tx, ty);
      } else if (ev.damageType === 'holy') {
        sound.playHolyHit(tx, ty);
      } else {
        // Plain physical hits were silent — playHit() existed in useSound but had
        // no callers, so only elemental and critical damage made any sound.
        // [hit-predict] Own melee hits already voiced on the strike frame are not voiced twice.
        if (!(ev.sourceId === playerId && performance.now() - inputLog.impactPredAt < PREDICTED_IMPACT_MS)) sound.playHit(tx, ty);
      }
    }
  }, [damageEvents, rendererRef, sound]); // eslint-disable-line react-hooks/exhaustive-deps

  // Combo tier SFX — fires when local player hits a new combo threshold
  const prevComboTierRef = useRef(0);
  useEffect(() => {
    const localPlayer = playerId ? players[playerId] : undefined;
    if (!localPlayer) return;
    const combo = (localPlayer as PlayerState & { comboCount?: number }).comboCount ?? 0;
    const tier = comboTierOf(combo);
    if (tier > prevComboTierRef.current) {
      sound.playComboTier(tier);
    }
    prevComboTierRef.current = tier;
  }, [players, playerId, sound]);

  // Boss phase music layering + visual burst on phase transition.
  // Once per event: `gameState` is a dependency (for the boss position) and
  // changes every snapshot, which re-fired the burst 20 times a second for the
  // rest of the phase: stacked red shockwave rings round the boss, a red flash,
  // hitstop and a music duck on loop.
  const firedBossPhaseRef = useRef<typeof bossPhaseEvent>(null);
  useEffect(() => {
    if (!bossPhaseEvent || firedBossPhaseRef.current === bossPhaseEvent) return;
    firedBossPhaseRef.current = bossPhaseEvent;
    sound.playBossPhaseMusic(bossPhaseEvent.phase);
    sound.duckMusic(600, 0.35);

    // Visual burst at boss position
    const monster = gameState?.monsters[bossPhaseEvent.monsterId];
    const renderer = rendererRef.current as {
      triggerBossPhase?: (wx: number, wy: number, phase: number) => void;
    } | null;
    if (monster && renderer?.triggerBossPhase) {
      const TILE = 16;
      // [boss-bright] Centre of the boss's box (bosses are several tiles wide), not its corner tile.
      const half = MONSTER_STATS[monster.type].size / 2;
      renderer.triggerBossPhase(
        (monster.position.x + half) * TILE,
        (monster.position.y + half) * TILE,
        bossPhaseEvent.phase,
      );
    }
  }, [bossPhaseEvent, sound, gameState, rendererRef]);

  // Ultimate activation — visual burst at caster's position + audio fanfare
  // The event list is capped (last 8): an index into it stopped firing after
  // the 8th ultimate of a run. Each event object is handled once instead.
  const seenUltRef = useRef(new WeakSet<object>());
  useEffect(() => {
    const renderer = rendererRef.current as {
      triggerUltimateBurst?: (wx: number, wy: number, kind: string, playerClass: string, local?: boolean, facing?: Direction) => void;
    } | null;
    for (let i = 0; i < ultimateActivatedEvents.length; i++) {
      const ev = ultimateActivatedEvents[i];
      if (seenUltRef.current.has(ev)) continue;
      seenUltRef.current.add(ev);
      if (typeof window !== 'undefined' && (window as { __dmUltDebug?: boolean }).__dmUltDebug) console.log('ult-ev', ev.kind, !!renderer?.triggerUltimateBurst, !!gameState?.players[ev.playerId]);
      const caster = gameState?.players[ev.playerId];
      if (caster && renderer?.triggerUltimateBurst) {
        const TILE = 16;
        renderer.triggerUltimateBurst(
          caster.position.x * TILE + TILE / 2,
          caster.position.y * TILE + TILE / 2,
          ev.kind,
          ev.playerClass,
          ev.playerId === playerId,
          caster.facing,
        );
      }
      sound.playUltimate(caster?.position.x, caster?.position.y);
    }
  }, [ultimateActivatedSeq]); // eslint-disable-line react-hooks/exhaustive-deps

  // Teammate death feedback. `game:player_died` was populated and destructured but
  // never read, and playDeath() existed in useSound and was never called anywhere.
  const lastDeathIdxRef = useRef(0);
  const reviveKey = useKeyLabel('revive'); // [revive-key]
  useEffect(() => {
    if (playerDiedEvents.length <= lastDeathIdxRef.current) {
      lastDeathIdxRef.current = playerDiedEvents.length;
      return;
    }
    for (let i = lastDeathIdxRef.current; i < playerDiedEvents.length; i++) {
      const deadId = playerDiedEvents[i];
      sound.playDeath();
      if (deadId !== playerId) {
        const name = gameState?.players[deadId]?.name ?? 'Takım arkadaşı';
        // [revive-key] Say how to help, not only that it happened.
        const how = isTouchDevice ? 'yanına git, düğmeyi basılı tut' : `yanına git, ${reviveKey} basılı tut`;
        const solo = !gameState || gameState.isSolo || isArenaMode(gameState.mode);
        setTeammateNotice({ text: solo ? `${name} düştü!` : `${name} düştü · ${how}`, tone: 'danger', at: Date.now() });
      }
    }
    lastDeathIdxRef.current = playerDiedEvents.length;
  }, [playerDiedSeq]); // eslint-disable-line react-hooks/exhaustive-deps

  // Teammate level-ups — same story: the event existed, nothing consumed it.
  useEffect(() => {
    if (!levelUpEvent || levelUpEvent.playerId === playerId) return;
    const name = gameState?.players[levelUpEvent.playerId]?.name ?? 'Takım arkadaşı';
    setTeammateNotice({ text: `${name} seviye ${levelUpEvent.level}!`, tone: 'good', at: Date.now() });
  }, [levelUpEvent, playerId, gameState]);

  // Auto-dismiss the notice
  useEffect(() => {
    if (!teammateNotice) return;
    const t = setTimeout(() => setTeammateNotice(null), 2600);
    return () => clearTimeout(t);
  }, [teammateNotice]);

  useEffect(() => {
    if (phase !== 'playing' && phase !== 'boss') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Tab') return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) return;
      e.preventDefault();
      // Another dialog (pause, talent, shop, blessing) owns the screen.
      if (overlayOpenRef.current) return;
      setShowBuildSheet((v) => !v);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase]);

  const openPauseMenu = useCallback(() => setShowPauseMenu(true), []);
  // Pause menu's run card: snapshot when it opens (not re-rendered every tick).
  const pauseRun = useMemo<PauseRun | undefined>(() => {
    if (!showPauseMenu || !gameState || !playerId) return undefined;
    const me = gameState.players[playerId];
    if (!me) return undefined;
    const floor = gameState.dungeon.currentFloor;
    // [pause-menu] The run's floor path for the progress strip (none for open-ended modes).
    const mode = gameState.mode;
    const path: PauseRun['path'] = [];
    if (mode !== 'endless' && mode !== 'horde') {
      for (let f: number | null = firstFloor(mode); f !== null && path.length < 12; f = nextFloor(mode, f)) {
        path.push({ floor: f, boss: isBossFloor(mode, f) });
      }
    }
    return {
      floor,
      path,
      floorName: floorLore(floor, gameState.mode).name,
      cls: me.class,
      weaponName: resolveWeapon(me.class, me.weapon).name,
      className: CLASS_STATS[me.class].label,
      classColor: CLASS_STATS[me.class].color,
      level: me.level,
      gold: me.gold,
      seconds: Math.floor((Date.now() - gameStartTime.current) / 1000),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- snapshot on open only
  }, [showPauseMenu]);

  const handleToggleFps = useCallback(() => {
    setShowFps(!showFps);
  }, [setShowFps, showFps]);

  const handlePauseRestart = useCallback(() => {
    clearActiveRun(); // [rejoin] baştan başlayan eski seferi bırakır
    window.location.href = soloGameUrl();
  }, []);

  const handlePauseLeave = useCallback(() => {
    clearActiveRun(); // [rejoin] bilerek çıkan oyuncuya "Seferine Dön" sorulmaz
    navigate('/', EXIT_TO_MENU);
  }, [navigate]);

  const playerList = useMemo(() => Object.values(players), [players]);
  // Chat is for people: with only bots alongside, it would just cover the screen.
  const hasHumanMates = useMemo(() => playerList.some((p) => p.id !== playerId && !p.isBot), [playerList, playerId]);

  // ====== CO-OP: pings, emote wheel, team strip (shared/coop.ts) ======
  const coopStateRef = useRef(gameState);
  coopStateRef.current = gameState;
  const [pingWheelSignal, setPingWheelSignal] = useState(0);
  const coopLive = !!gameState?.coop && (phase === 'playing' || phase === 'boss') && !gameOverStats;
  const coopToWorld = useCallback((clientX: number, clientY: number) => {
    const r = rendererRef.current as { screenToWorld?: (x: number, y: number) => { x: number; y: number } | null } | null;
    return r?.screenToWorld ? r.screenToWorld(clientX, clientY) : null;
  }, [rendererRef]);
  const coopSelfPos = useCallback(() => {
    const me = coopStateRef.current?.players[playerId];
    return me ? { x: me.position.x + 0.5, y: me.position.y + 0.5 } : null;
  }, [playerId]);
  const handleCoopAction = useCallback((action: CoopAction) => {
    coopAction(action);
  }, [coopAction]);
  const handleMapPing = useCallback((x: number, y: number) => {
    coopAction({ t: 'ping', kind: 'here', x, y, map: true });
  }, [coopAction]);
  const openPingWheel = useCallback(() => setPingWheelSignal((n) => n + 1), []);

  // ====== INVITE: ASK FOR A NAME ======
  if (awaitingName && (roomParam || modeParam === 'solo')) {
    return (
      <MotionConfig reducedMotion={settings.reducedMotion ? 'always' : 'user'}>
        {modeParam === 'solo'
          ? <JoinPrompt solo onJoin={handleSoloName} onBack={handleMainMenu} />
          : <JoinPrompt roomCode={roomParam ?? ''} onJoin={handleInviteJoin} onBack={handleMainMenu} />}
      </MotionConfig>
    );
  }

  // ====== [rejoin] YARIM KALAN SEFER ======
  if (pendingRun) {
    return (
      <MotionConfig reducedMotion={settings.reducedMotion ? 'always' : 'user'}>
        <ResumeRunPrompt
          run={pendingRun}
          onResume={() => { const run = pendingRun; setPendingRun(null); resumeRun(run); }}
          onNew={() => { clearActiveRun(); setPendingRun(null); startEntry(); }}
        />
      </MotionConfig>
    );
  }

  // ====== CONNECTING / COLD START ======
  // Only show WaitingScreen in pre-game phases (lobby, class_select).
  // During gameplay (playing/boss/victory/defeat), let the game view render
  // with DisconnectOverlay on top so the player doesn't lose the game view.
  // `shopping` and `game_over` belong here too — leaving them out meant a transient
  // disconnect mid-shop replaced the whole screen with WaitingScreen and destroyed
  // the open ShopScreen.
  const hasActiveGameView = phase === 'playing' || phase === 'boss' || phase === 'victory'
    || phase === 'defeat' || phase === 'shopping' || phase === 'game_over';
  if ((connectionState === 'connecting' || connectionState === 'disconnected') && !hasActiveGameView) {
    return (
      <MotionConfig reducedMotion={settings.reducedMotion ? 'always' : 'user'}>
        <WaitingScreen
          connectionState={connectionState}
          reconnectAttempt={reconnectAttempt}
          error={error}
          onRetry={retryConnection}
          onBack={handleMainMenu}
        />
      </MotionConfig>
    );
  }

  // ====== LOBBY PHASE ======
  if (phase === 'lobby') {
    // The server turned the join down (a stale invite, a full room, a run that
    // already started), so this player is in no room.
    const joinFailed = !isSolo && !!error && !playerId;

    return (
      <MotionConfig reducedMotion={settings.reducedMotion ? 'always' : 'user'}>
        <Lobby
          isSolo={isSolo}
          joinFailed={joinFailed}
          error={error}
          errorHint={error ? JOIN_FAILED_HINT[error] : undefined}
          roomCode={roomCode}
          players={playerList}
          playerId={playerId}
          hostId={hostId}
          difficulty={difficulty}
          onDifficultyChange={setDifficulty}
          difficultyLocked={!!modeDef(mode).fixedDifficulty}
          rulesExtra={<><ModePicker value={mode} canEdit={hostId === playerId} onChange={setMode} curses={curses} onCursesChange={setCurses} />{playerId && <DuelTeamPicker mode={mode} players={playerList} playerId={playerId} teams={duelTeams} onPick={setDuelTeam} />}</>}
          headerExtra={<><ChallengesButton compact /><CodexButton compact /><RecordsLinks newTab /></>} // [leaderboard] RecordsLinks
          playersExtra={playerId ? <BotControls players={players} canEdit={hostId === playerId} onAdd={addBot} onRemove={removeBot} /> : undefined}
          minPlayers={MIN_PLAYERS_TO_START}
          onStart={startRoom}
          onCopyCode={handleCopyCode}
          copied={copied}
          onShareLink={handleShareLink}
          linkShared={linkShared}
          onMainMenu={handleMainMenu}
          chatMessages={chatMessages}
          onSendChat={sendChat}
        />
        <ChallengeRuntime playerId={playerId} phase={phase} runSummary={runSummary} runProgress={runProgress} onTitle={setTitle} />
        {/* Co-op first-run prologue, then the tutorial: before the run, while friends gather. */}
        <AnimatePresence>
          {showPrologue && <PrologueCinematic onComplete={handlePrologueComplete} />}
        </AnimatePresence>
        {showTutorial && !showPrologue && <TutorialOverlay onComplete={handleTutorialComplete} beforeRun />}
      </MotionConfig>
    );
  }

  // ====== CLASS SELECT PHASE ======
  if (phase === 'class_select') {
    return (
      <MotionConfig reducedMotion={settings.reducedMotion ? 'always' : 'user'}>
        <ClassSelect
          players={players}
          localPlayerId={playerId}
          onSelectClass={handleSelectClass}
          onReady={ready}
          isSolo={isSolo}
          teamSlot={playerId && duelTeamSize(mode) > 0
            ? (locked) => <DuelTeamPicker variant="bar" locked={locked} mode={mode} players={playerList} playerId={playerId} teams={duelTeams} onPick={setDuelTeam} />
            : undefined}
          // Solo has no lobby, so the tier is chosen here; in co-op the host can
          // still change it until the run starts.
          headerSlot={(
            <div className="gu-cs-run" role="group" aria-label="Sefer ayarları">
              <ModeBadge value={mode} canEdit={isSolo || hostId === playerId} onChange={setMode} curses={curses} onCursesChange={setCurses} />
              <StartBoonToggle on={startBoon} onChange={toggleStartBoon} />
              <BotControls variant="badge" players={players} canEdit={hostId === playerId} onAdd={addBot} onRemove={removeBot} />
              <DifficultyBadge
                value={difficulty}
                canEdit={(isSolo || hostId === playerId) && !modeDef(mode).fixedDifficulty}
                onChange={setDifficulty}
              />
            </div>
          )}
        />
        <ChallengeRuntime playerId={playerId} phase={phase} runSummary={runSummary} runProgress={runProgress} onTitle={setTitle} />
        {/* First-run tutorial, before the run starts (nothing is waiting on it here). */}
        {showTutorial && <TutorialOverlay onComplete={handleTutorialComplete} beforeRun />}
      </MotionConfig>
    );
  }

  // ====== MAIN GAME VIEW (playing/boss) ======
  return (
    <MotionConfig reducedMotion={settings.reducedMotion ? 'always' : 'user'}>
    <main className="relative h-dvh w-dvw overflow-hidden bg-dm-bg">
      {/* Canvas — full screen */}
      <canvas
        ref={setCanvas}
        className="absolute inset-0 h-full w-full"
        style={{ imageRendering: 'pixelated' }}
      />

      {/* HUD overlay — not under the game-over screen */}
      {localPlayer && gameState && !gameOverStats && (
        <HUD
          player={localPlayer}
          gameState={gameState}
          fps={fps}
          showFps={showFps}
          abilityCooldownPct={abilityCooldownPct}
          attackCooldownPct={attackCooldownPct}
          dodgeCooldownPct={dodgeCooldownPct}
          colorSafe={settings.highContrastTelegraph}
          abilityActive={localPlayer.abilityActive}
          playerClass={localPlayer.class}
          monsterKillEvents={monsterKillEvents}
          lootPickupEvents={lootPickupEvents}
          isTouchDevice={isTouchDevice}
          bossDialogue={bossDialogue}
          floorModifiers={floorModifiers}
          difficulty={gameState.difficulty ?? difficulty}
          blessings={gameState.blessings?.[playerId]}
          onPause={phase === 'playing' || phase === 'boss' ? openPauseMenu : undefined}
          trackerSlot={setTrackerSlot}
          coopExtra={gameState.coop ? (
            <CoopStrip gameState={gameState} localId={playerId} compact={isTouchDevice} onAction={handleCoopAction}
              fold={phase === 'boss' ? (isTouchDevice ? 'bossPhone' : 'boss') : 'none'} />
          ) : undefined}
          dockExtra={(gameState.coop || teammateNotice || (buildOffer && localPlayer && !buildStripShown && !otherOverlay && !gameOverStats)) ? (
            <>
              {gameState.coop && <CoopDock gameState={gameState} localId={playerId} compact={isTouchDevice} onAction={handleCoopAction} />}
              {/* [stairs-gather] Merdiven çağrısı: kim çağırdı, kaç saniye kaldı. */}
              {gameState.coop?.descend && (
                <div className="gu pointer-events-none" role="status">
                  <Panel hud tone="good" className="flex items-center gap-2 px-3 py-1 text-[14px] font-semibold">
                    <Icon name="stairs" size={16} color="var(--gu-good)" />
                    <span>{gameState.coop.descend.by} merdivende · {gameState.coop.descend.secs} sn sonra iniliyor</span>
                  </Panel>
                </div>
              )}
              {/* Waiting card pick: in the side column with the other pending decisions, never over the heroes. */}
              {buildOffer && localPlayer && !buildStripShown && !otherOverlay && !gameOverStats && (
                <div className="gu gu-hud-tap"><BuildPickChip offer={buildOffer} onOpen={openBuildPick} /></div>
              )}
              {/* Teammate events ("X düştü!"): in the same column flow, under the party
                  frames they are about, so they stack with the chips above instead of
                  sitting on them (was an absolute card at 36%, over the card-pick chip). */}
              <AnimatePresence>
                {teammateNotice && (
                  <motion.div
                    key={teammateNotice.at}
                    className="gu pointer-events-none"
                    initial={{ opacity: 0, x: -8 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -8 }}
                    transition={{ duration: 0.25, ease: EASE }}
                    role="status"
                  >
                    <Panel hud tone={teammateNotice.tone === 'danger' ? 'danger' : 'good'} className="flex items-center gap-2 px-3 py-1 text-[14px] font-semibold">
                      <Icon
                        name={teammateNotice.tone === 'danger' ? 'skull' : 'up'}
                        size={16}
                        color={teammateNotice.tone === 'danger' ? 'var(--gu-danger-hi)' : 'var(--gu-good)'}
                      />
                      {teammateNotice.text}
                    </Panel>
                  </motion.div>
                )}
              </AnimatePresence>
            </>
          ) : undefined}
          onEquipWeapon={equipWeapon}
          sideExtra={gameState.training ? <TrainingSide gameState={gameState} onOpen={openTraining} onToggle={toggleTraining} /> // [training]
            : gameState.duel ? <DuelSide gameState={gameState} /> // [duel]
            : gameState.coop && phase === 'boss' && isTouchDevice ? <CoopGoalSide gameState={gameState} /> : undefined}
          topRightExtra={coopLive && isTouchDevice ? <PingButton onOpen={openPingWheel} small /> : undefined}
          onMapPing={gameState.coop ? handleMapPing : undefined}
        />
      )}

      {/* [duel] raunt afişi · [training] panel */}
      {gameState?.duel && !gameOverStats && <DuelBanner gameState={gameState} localId={playerId} />}
      {gameState?.training && localPlayer && !gameOverStats && (
        <TrainingPanel open={trainingOpen} onClose={closeTraining} gameState={gameState} player={localPlayer} send={trainingAction} />
      )}

      {/* Co-op ping / emote wheel (G, middle click, touch button) */}
      <PingWheel
        enabled={coopLive}
        isTouch={isTouchDevice}
        openSignal={pingWheelSignal}
        canGive={(localPlayer?.gold ?? 0) > 0 && hasHumanMates}
        onAction={handleCoopAction}
        toWorld={coopToWorld}
        selfPos={coopSelfPos}
      />

      {/* Sefer olayları ve mod duyuruları (game:run_event) */}
      {localPlayer && gameState && !gameOverStats && (phase === 'playing' || phase === 'boss') && (
        <EventBanner events={runEvents} gameState={gameState} player={localPlayer} isTouchDevice={isTouchDevice} />
      )}

      {/* Kat keşfi: sayfa, gizli kasa, hedef, perde odası (game:floor_note) */}
      {localPlayer && gameState && !gameOverStats && (phase === 'playing' || phase === 'boss') && (
        <FloorNotes notes={floorNotes} gameState={gameState} player={localPlayer} isTouchDevice={isTouchDevice} slot={trackerSlot} />
      )}

      {/* Solo lives indicator removed — lives shown in HUD */}

      {localPlayer && (
        <BuildSheet
          open={showBuildSheet}
          player={localPlayer}
          ping={ping}
          onClose={() => setShowBuildSheet(false)}
        />
      )}

      {/* Chat box (hidden on touch — screen space reserved for controls) */}
      {!isSolo && !isTouchDevice && hasHumanMates && (phase === 'playing' || phase === 'boss') && (
        <ChatBox messages={chatMessages} onSend={sendChat} compact />
      )}

      {/* Room entry flash: small, under the floor header, never mid-screen */}
      <AnimatePresence>
        {roomEntryFlash && phase !== 'boss' && !isTouchDevice && (
          <motion.div
            key={roomEntryFlash.roomId}
            className="pointer-events-none absolute inset-x-0 top-[19%] z-[15] flex justify-center"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.25, ease: EASE }}
          >
            <span className="gh-room-flash">
              Oda <b className="gu-num">{roomEntryFlash.roomNum}</b><span className="gh-room-flash-of">/{roomEntryFlash.total}</span>
            </span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Room cleared banner */}
      <AnimatePresence>
        {showRoomCleared && (
          <motion.div
            className="gh-cleared pointer-events-none absolute z-[15] flex justify-center"
            initial={{ opacity: 0, scale: 0.5, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 1.2, y: -20 }}
            transition={{ duration: 0.4, ease: EASE }}
          >
            <Panel tone="good" className="gu flex items-center gap-3 px-5 pb-2 pt-1.5">
              <Icon name="check" size={24} color="var(--gu-good)" />
              <span className="gu-title gu-title--md" style={{ textShadow: '2px 2px 0 #12301a' }}>Oda Temizlendi</span>
            </Panel>
          </motion.div>
        )}
      </AnimatePresence>

      <ChallengeRuntime playerId={playerId} phase={phase} runSummary={runSummary} runProgress={runProgress} onTitle={setTitle} trackerSlot={trackerSlot} />

      {/* Story victory: the epilogue film, then the results */}
      <AnimatePresence>
        {epilogue && gameOverStats && (
          <EpilogueCinematic key="epilogue" solo={isSolo} lead={epilogue.lead} party={epilogue.party} onComplete={() => setEpilogue(null)} />
        )}
      </AnimatePresence>

      {/* Game Over overlay */}
      <AnimatePresence>
        {gameOverStats && !epilogue && (
          <GameOverScreen
            earnedShards={earnedShards}
            bestFloor={bestFloorEver}
            result={gameOverStats.phase}
            stats={{
              monstersKilled: gameOverStats.kills,
              damageDealt: gameOverStats.damage,
              goldCollected: gameOverStats.gold,
              floorsCleared: gameOverStats.floors,
              timePlayed: gameOverStats.time,
              level: gameOverStats.level,
              deaths: gameOverStats.deaths,
              isMVP: gameOverStats.isMVP,
              partyStats: gameOverStats.partyStats,
              floorHistory: gameOverStats.floorHistory,
              defeatCause: gameOverStats.defeatCause,
            }}
            isSolo={isSolo}
            soloDeathsRemaining={soloDeathsRemaining}
            runSummary={runSummary}
            mode={gameState?.mode ?? mode}
            localPlayerId={playerId}
            onPlayAgain={handlePlayAgain}
            onMainMenu={handleMainMenu}
          />
        )}
      </AnimatePresence>

      {/* Disconnect overlay */}
      <DisconnectOverlay
        isDisconnected={(connectionState !== 'connected' || serverRestarting) && (phase as string) !== 'lobby'}
        restarting={serverRestarting}
        reason={restartReason}
        onRetry={retryConnection}
        onLeave={handleMainMenu}
      />

      {/* Pause menu */}
      <PauseMenu
          settings={settings}
          onSettingsChange={updateSettings}
        isOpen={showPauseMenu}
        isSolo={isSolo}
        onResume={handlePauseResume}
        onRestart={isSolo ? handlePauseRestart : undefined}
        onLeave={handlePauseLeave}
        quality={graphicsQuality}
        onQualityChange={handleQualityChange}
        showFps={showFps}
        onToggleFps={handleToggleFps}
        run={pauseRun}
        coop={coopLive && hasHumanMates}
        chat={!isSolo && !isTouchDevice && hasHumanMates}
      />

      {/* Floor transition [descent-film]: the stair footsteps again as the camera lands */}
      <FloorTransition
        isVisible={showFloorTransition}
        completedFloor={floorTransitionData.completed}
        nextFloor={floorTransitionData.next}
        monstersKilled={floorTransitionData.kills}
        timeSpent={floorTransitionData.time}
        mode={gameState?.mode ?? mode}
        onContinue={handleFloorTransitionContinue}
        onLand={sound.playStairsDescend}
      />

      {/* Cinematic phase-transition wipe — fires on phase change for premium feel */}
      <CinematicWipe
        trigger={phase}
        color={phase === 'boss' ? '#2a0a0a' : phase === 'victory' ? '#1a1300' : phase === 'defeat' ? '#1a0505' : '#000000'}
      />

      {/* Prologue cinematic */}
      <AnimatePresence>
        {showPrologue && <PrologueCinematic onComplete={handlePrologueComplete} />}
      </AnimatePresence>

      {/* Story intro (floor intros) */}
      <AnimatePresence>
        {showStoryIntro && <StoryIntro onComplete={handleStoryIntroComplete} />}
      </AnimatePresence>

      {/* Story beats over the running world: act card, a boss falls (never pause, never take keys). */}
      {actCard !== null && (phase === 'playing' || phase === 'boss') && !fallBeat && <ActCard key={actCard} act={actCard} onDone={closeActCard} />}
      <AnimatePresence>
        {actFilm !== null && (phase === 'playing' || phase === 'boss') && localPlayer && (
          <ActCinematic key={`act-${actFilm}`} act={actFilm} lead={{ cls: localPlayer.class as PlayerClass, name: localPlayer.name }} onComplete={closeActFilm} />
        )}
      </AnimatePresence>
      {fallBeat && (phase === 'playing' || phase === 'boss' || phase === 'shopping') && (
        <BossFallBeat key={fallBeat.key} bossType={fallBeat.bossType} line={fallBeat.line} onDone={closeFallBeat} />
      )}

      {/* Boss intro */}
      <AnimatePresence>
        {showBossIntro && bossFilm === 'card' && <BossIntro onComplete={handleBossIntroComplete} floor={gameState?.dungeon.currentFloor} bossType={activeBossType} mode={gameState?.mode ?? mode} compact={bossIntroCompact} />}
        {showBossIntro && bossFilm === 'film' && localPlayer && (
          <FinalBossCinematic key="final-film" lead={{ cls: localPlayer.class as PlayerClass, name: localPlayer.name }} onComplete={handleBossIntroComplete} />
        )}
      </AnimatePresence>

      {/* Tutorial */}
      <AnimatePresence>
        {showTutorial && <TutorialOverlay onComplete={handleTutorialComplete} />}
      </AnimatePresence>

      {/* Loading screen */}
      <AnimatePresence>
        {showLoading && (
          <LoadingScreen
            message={loadingMessage}
            floor={gameState?.dungeon.currentFloor}
            mode={gameState?.mode ?? mode}
          />
        )}
      </AnimatePresence>

      {/* Güç seçimi: seviye kartları ve kalıntı ödülleri */}
      {buildOffer && localPlayer && buildStripShown && (
        <BuildPick
          offer={buildOffer}
          player={localPlayer}
          onPick={handlePickCard}
          onReroll={rerollCards}
          onDefer={deferBuildPick}
          paused={stripPauses}
          layout={hudLayout}
          touch={isTouchDevice}
        />
      )}

      {/* Sunak kutsaması */}
      {blessingOffer && (phase === 'playing' || phase === 'boss') && (
        <BlessingSelect offer={blessingOffer} onSelect={selectBlessing} />
      )}

      {/* Dükkan */}
      {shopOpenEvent && phase === 'shopping' && (
        <ShopScreen
          items={shopOpenEvent.items}
          playerGold={localPlayer?.gold ?? 0}
          playerLevel={localPlayer?.level ?? 1}
          playerClass={localPlayer?.class}
          playerWeapon={localPlayer?.weapon}
          floor={previousFloor(runMode, gameState?.dungeon.currentFloor ?? 1)}
          rerollCost={shopOpenEvent.rerollCost ?? 30}
          onBuy={(id) => { sound.playGoldPickup(); buyItem(id); }}
          onReroll={() => { sound.playButtonClick(); rerollShop(); }}
          onContinue={shopDone}
          waiting={shopWaiting}
          waitingForTeam={humans > 1}
          pathChoice={pathOffer ? (
            <PathChoice offer={pathOffer} playerId={playerId} players={gameState?.players ?? {}} onPick={pickPath} />
          ) : undefined}
        />
      )}
    </main>
    </MotionConfig>
  );
}
