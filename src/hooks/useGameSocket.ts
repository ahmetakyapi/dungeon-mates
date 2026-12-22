'use client';

import { getProfileId } from '@/lib/profile'; // [leaderboard]
import { clearActiveRun, saveActiveRun, touchActiveRun, type ActiveRun } from '@/lib/active-run'; // [rejoin]
import { WAKE_GIVE_UP_MS } from '@/lib/server-wake'; // [first-paint]
import { useState, useEffect, useCallback, useRef } from 'react';
import { io, type Socket } from 'socket.io-client';
import type {
  ClientEvents,
  ServerEvents,
  GameState,
  GamePhase,
  PlayerClass,
  PlayerInput,
  PlayerState,
  ShopItem,
  FloorModifier,
  DamageType,
  MonsterType,
  MetaBonusPayload,
  DifficultyId,
  GameModeId,
  CurseLoadout,
  RunEventPayload,
  FloorNotePayload,
  FloorPathId,
  PathOfferPayload,
  BlessingId,
  CombatLabel,
  RunSummary,
  RunProgress,
  TitleId,
  CosmeticId,
  CoopAction,
  TrainingAction,
  DuelTeam,
} from '../../shared/types';
import { DEFAULT_DIFFICULTY, DEFAULT_MODE } from '../../shared/types';
import { applyStateFrame } from '../../shared/state-frame';
import { publishState } from '@/game/stateFeed';
import { perfTier } from '@/game/perfTier';

/** [lean-hud] Low tier: the React HUD's state rate (ms between commits). */
const LEAN_HUD_MS = 100;
import { inputLog } from '@/game/inputLog';

/** [predict] How long a swing keeps the server's sprint off (attack animation + buffer, ms). */
const SWING_NO_SPRINT_MS = 300;
import type { ChatMessage } from '@/components/game/ChatBox';

/**
 * The shop's current offer. `rerollCost` is what the next re-roll costs, which
 * escalates within a single visit — the client shows it on the button.
 */
type ShopOpenPayload = {
  items: ShopItem[];
  playerGold: Record<string, number>;
  rerollCost?: number;
  rerollCount?: number;
};

type ConnectionState = 'disconnected' | 'connecting' | 'connected';

type DamageEvent = {
  targetId: string;
  value: number;
  type: 'damage' | 'heal' | 'gold' | 'critical';
  damageType?: DamageType;
  kx?: number;
  ky?: number;
  shake?: number;
  /** Combo / block tag — drawn as a floating word above the target. */
  label?: CombatLabel;
  x?: number;
  y?: number;
  _ts?: number; // timestamp for auto-cleanup
  /** Hitting player/monster id — lets the renderer tell your hits from others'. */
  sourceId?: string;
  /**
   * Monotonic arrival number. The list is capped and pruned, so its length
   * cannot say which events are new; consumers remember the last seq seen.
   */
  seq: number;
};

let damageSeq = 0;

type UseGameSocketReturn = {
  connectionState: ConnectionState;
  roomCode: string;
  playerId: string;
  players: Record<string, PlayerState>;
  phase: GamePhase;
  gameState: GameState | null;
  error: string;
  damageEvents: DamageEvent[];
  chatMessages: ChatMessage[];
  isSolo: boolean;
  soloDeathsRemaining: number;
  monsterKillEvents: Array<{ monsterId: string; killerId: string; xp: number; monsterType: MonsterType }>;
  roomClearedEvents: number[];
  playerDiedEvents: string[];
  floorCompleteEvent: number | null;
  lootPickupEvents: Array<{ playerId: string; lootType: string; value: number }>;
  /** Monotonic per-event counters — see the note by their declarations. */
  lootPickupSeq: number;
  monsterKillSeq: number;
  roomClearedSeq: number;
  playerDiedSeq: number;
  chestOpenedSeq: number;
  stairsUsedSeq: number;
  ultimateActivatedSeq: number;
  chestOpenedEvents: Array<{ x: number; y: number }>;
  stairsUsedEvents: number[];
  reconnectAttempt: number;
  /** [resume] Sunucu yeni sürüme geçiyor: kopuş bekleniyor, kat başı kaydıyla dönülecek. */
  serverRestarting: boolean;
  /** [stable] Neden: yeni sürüm ya da bozulan odanın kayıttan yeniden kurulması. */
  restartReason: 'update' | 'recover';
  /** Round-trip time in ms, 0 until the first heartbeat lands. */
  ping: number;
  createRoom: (playerName: string) => void;
  /** `bots` (0-3): start the private room with AI companions already in it. */
  createSoloRoom: (playerName: string, bots?: number) => void;
  /** Host only: add an AI companion (class optional — the party's gap decides). */
  addBot: (playerClass?: PlayerClass) => void;
  /** Host only. */
  removeBot: (botId: string) => void;
  joinRoom: (roomCode: string, playerName: string) => void;
  /** [rejoin] Cihazda kalan seferine dön. */
  resumeRun: (run: ActiveRun) => void;
  /** Move a multiplayer lobby on to class select (needs a second player). */
  startRoom: () => void;
  selectClass: (playerClass: PlayerClass, meta?: MetaBonusPayload, cosmetic?: CosmeticId) => void;
  ready: () => void;
  sendInput: (input: PlayerInput) => void;
  sendChat: (text: string) => void;
  retryConnection: () => void;
  // Talent & Shop
  shopOpenEvent: ShopOpenPayload | null;
  /** [descent] "Yola Devam" pressed; the shop waits for the next floor. */
  shopWaiting: boolean;
  levelUpEvent: { playerId: string; level: number } | null;
  floorModifiers: FloorModifier[];
  bossDialogue: { bossType: string; dialogue: string; phase: number } | null;
  bossPhaseEvent: { monsterId: string; phase: number } | null;
  ultimateActivatedEvents: Array<{ playerId: string; playerClass: string; kind: string; _ts: number }>;
  /** Take a build card (level-up or relic reward) — the offer lives in GameState.buildOffers. */
  pickCard: (cardId: string) => void;
  /** [loot] Envanterdeki silahı kuşan. */
  equipWeapon: (weaponId: string) => void;
  setPaused: (paused: boolean) => void;
  rerollCards: () => void;
  buyItem: (itemId: string) => void;
  shopDone: () => void;
  rerollShop: () => void;
  // Difficulty, blessings, run summary
  /** The room's tier. Authoritative copy lives on the server. */
  difficulty: DifficultyId;
  /** Who may change it (the first player; passes on when they leave). */
  hostId: string;
  setDifficulty: (difficulty: DifficultyId) => void;
  /** The room's game mode (shared/modes.ts); host-owned like the difficulty. */
  mode: GameModeId;
  setMode: (mode: GameModeId) => void;
  /** Lanetli Sefer: the host's curse loadout (shared/curses.ts). */
  curses: CurseLoadout;
  setCurses: (curses: CurseLoadout) => void;
  /** Sefer içi olaylar: afiş ve bildirim için son olaylar (shared/run-events.ts). */
  runEvents: Array<RunEventPayload & { _id: number }>;
  /** Kat keşfi bildirimleri (shared/floors.ts): sayfa, gizli kasa, hedef… */
  floorNotes: Array<FloorNotePayload & { _id: number }>;
  /** Kat arası dükkânda sonraki katın yol oylaması (yoksa null). */
  pathOffer: PathOfferPayload | null;
  pickPath: (path: FloorPathId) => void;
  selectBlessing: (blessingId: BlessingId) => void;
  /** Per-player statistics and awards, sent once when the run ends. */
  runSummary: RunSummary | null;
  /** Counters of the run in progress, for the challenge tracker. */
  runProgress: RunProgress | null;
  /** Tell the room which title to show next to this player's name. */
  setTitle: (title: TitleId | null) => void;
  /** Takım olayı (shared/coop.ts): işaret, söz, zar, oy, bağış — sunucu doğrular. */
  coopAction: (action: CoopAction) => void;
  /** [training] Antrenman paneli eylemi (sunucu doğrular). */
  trainingAction: (action: TrainingAction) => void;
  /** [duel] Lobide seçilen takımlar (oyuncu kimliği → takım). */
  duelTeams: Record<string, DuelTeam>;
  setDuelTeam: (team: DuelTeam) => void;
};

export function useGameSocket(): UseGameSocketReturn {
  const socketRef = useRef<Socket<ServerEvents, ClientEvents> | null>(null);

  const [connectionState, setConnectionState] =
    useState<ConnectionState>('connecting'); // [first-paint] sunucu HTML'i de bunu çizer: "koptu" değil, "kapı açılıyor"
  const [roomCode, setRoomCode] = useState('');
  const [playerId, setPlayerId] = useState('');
  const [players, setPlayers] = useState<Record<string, PlayerState>>({});
  const [phase, setPhase] = useState<GamePhase>('lobby');
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [error, setError] = useState('');
  const [damageEvents, setDamageEvents] = useState<DamageEvent[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [isSolo, setIsSolo] = useState(false);
  const [soloDeathsRemaining, setSoloDeathsRemaining] = useState(3);
  const [monsterKillEvents, setMonsterKillEvents] = useState<Array<{
    monsterId: string;
    killerId: string;
    xp: number;
    monsterType: MonsterType;
  }>>([]);
  const [roomClearedEvents, setRoomClearedEvents] = useState<number[]>([]);
  const [playerDiedEvents, setPlayerDiedEvents] = useState<string[]>([]);
  const [floorCompleteEvent, setFloorCompleteEvent] = useState<number | null>(null);
  const [lootPickupEvents, setLootPickupEvents] = useState<Array<{ playerId: string; lootType: string; value: number }>>([]);
  const [chestOpenedEvents, setChestOpenedEvents] = useState<Array<{ x: number; y: number }>>([]);
  const [stairsUsedEvents, setStairsUsedEvents] = useState<number[]>([]);
  const [reconnectAttempt, setReconnectAttempt] = useState(0);
  const [serverRestarting, setServerRestarting] = useState(false);
  const [restartReason, setRestartReason] = useState<'update' | 'recover'>('update');
  /** [stable] Sefer sürüyor: denemeler tükenince de bağlanmayı bırakma. */
  const inRunRef = useRef(false);
  /** [resume] Son kat başı kaydı (shared/checkpoint.ts); sekmede de saklı, sayfa yenilense de döner. */
  const checkpointRef = useRef<{ room: string; blob: string; sig: string } | null>(null);
  const [ping, setPing] = useState(0);
  // Talent & Shop
  const [shopOpenEvent, setShopOpenEvent] = useState<ShopOpenPayload | null>(null);
  /** [descent] This player pressed "Yola Devam"; the shop waits for the next floor. */
  const [shopWaiting, setShopWaiting] = useState(false);
  const [levelUpEvent, setLevelUpEvent] = useState<{ playerId: string; level: number } | null>(null);
  const [floorModifiers, setFloorModifiers] = useState<FloorModifier[]>([]);
  const [bossDialogue, setBossDialogue] = useState<{ bossType: string; dialogue: string; phase: number } | null>(null);
  const [bossPhaseEvent, setBossPhaseEvent] = useState<{ monsterId: string; phase: number } | null>(null);
  const [difficulty, setDifficultyState] = useState<DifficultyId>(DEFAULT_DIFFICULTY);
  const [hostId, setHostId] = useState('');
  const [mode, setModeState] = useState<GameModeId>(DEFAULT_MODE);
  const [curses, setCursesState] = useState<CurseLoadout>({});
  const [duelTeams, setDuelTeams] = useState<Record<string, DuelTeam>>({}); // [duel]
  const [runEvents, setRunEvents] = useState<Array<RunEventPayload & { _id: number }>>([]);
  const runEventSeqRef = useRef(0);
  const [floorNotes, setFloorNotes] = useState<Array<FloorNotePayload & { _id: number }>>([]);
  const floorNoteSeqRef = useRef(0);
  const [pathOffer, setPathOffer] = useState<PathOfferPayload | null>(null);
  const [runSummary, setRunSummary] = useState<RunSummary | null>(null);
  const [runProgress, setRunProgress] = useState<RunProgress | null>(null);
  const [ultimateActivatedEvents, setUltimateActivatedEvents] = useState<Array<{ playerId: string; playerClass: string; kind: string; _ts: number }>>([]);

  /**
   * Monotonic counters, one per event list.
   *
   * The lists are capped with slice(-N), so they never empty and their length
   * saturates. That broke consumers two different ways: an effect keyed on
   * `length` stopped firing once the cap was reached, and an effect that also
   * depended on `gameState` re-ran on every 20Hz state broadcast — replaying a
   * single loot pickup's sound and burst forever, which is exactly the stuck
   * effect players were seeing. A counter that only ever increments fires once
   * per event and never repeats.
   */
  const [lootPickupSeq, setLootPickupSeq] = useState(0);
  const [monsterKillSeq, setMonsterKillSeq] = useState(0);
  const [roomClearedSeq, setRoomClearedSeq] = useState(0);
  const [playerDiedSeq, setPlayerDiedSeq] = useState(0);
  const [chestOpenedSeq, setChestOpenedSeq] = useState(0);
  const [stairsUsedSeq, setStairsUsedSeq] = useState(0);
  const [ultimateActivatedSeq, setUltimateActivatedSeq] = useState(0);

  // Timer refs for proper cleanup
  const levelUpTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bossDialogueTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const damageCleanupRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const hudTimerRef = useRef<(() => void) | null>(null);

  // Room intent tracking for reconnection
  const roomIntentRef = useRef<{
    type: 'create' | 'join' | 'solo';
    playerName: string;
    roomCode?: string;
    bots?: number;
  } | null>(null);
  const roomJoinedRef = useRef(false);
  const roomCodeRef = useRef('');
  const pendingEmitRef = useRef(false);
  const connectErrorCountRef = useRef(0);
  /** Bu bağlanma çabasının başlangıcı (epoch ms); bağlıyken 0. */
  const connectStartRef = useRef(0);
  /** [rejoin] Kayıttan dönüş sürüyor: başarısızsa yeni oda kurulmaz, oyuncuya söylenir. */
  const resumingRef = useRef(false);

  // Helper: execute room intent on a connected socket
  const executeRoomIntent = useCallback((socket: Socket<ServerEvents, ClientEvents>) => {
    const intent = roomIntentRef.current;
    if (!intent || roomJoinedRef.current || pendingEmitRef.current) return;
    pendingEmitRef.current = true;

    // If we have a known roomCode (from previous create/join), try rejoining first
    const cp = checkpointRef.current;
    if (roomCodeRef.current && cp && cp.room === roomCodeRef.current) {
      // [resume] Kayıt varsa onunla dön: oda sunucu yeniden başlarken gittiyse aynı kodla kurulur.
      socket.emit('room:resume', { roomCode: cp.room, playerName: intent.playerName, blob: cp.blob, sig: cp.sig });
    } else if (roomCodeRef.current) {
      socket.emit('room:join', { roomCode: roomCodeRef.current, playerName: intent.playerName });
    } else if (intent.type === 'create') {
      socket.emit('room:create', { playerName: intent.playerName });
    } else if (intent.type === 'solo') {
      socket.emit('room:create_solo', { playerName: intent.playerName, bots: intent.bots });
    } else if (intent.type === 'join' && intent.roomCode) {
      socket.emit('room:join', { roomCode: intent.roomCode, playerName: intent.playerName });
    }
  }, []);

  // Connect socket on mount
  useEffect(() => {
    const serverUrl =
      process.env.NEXT_PUBLIC_WS_URL ?? 'http://localhost:3001';

    setConnectionState('connecting');
    connectStartRef.current = Date.now();

    const socket: Socket<ServerEvents, ClientEvents> = io(serverUrl, {
      transports: ['polling', 'websocket'],
      upgrade: true,
      autoConnect: true,
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      reconnectionAttempts: 10,
      timeout: 15000,
    });

    socketRef.current = socket;

    // Engine.IO emits a ping/pong heartbeat; timing it gives a real RTT without
    // adding any traffic of our own.
    let pingSentAt = 0;
    const onPing = () => { pingSentAt = performance.now(); };
    const onPong = () => { if (pingSentAt) setPing(Math.round(performance.now() - pingSentAt)); };
    socket.io.engine?.on('ping', onPing);
    socket.io.engine?.on('packet', (p: { type: string }) => { if (p.type === 'pong') onPong(); });
    socket.io.on('open', () => {
      socket.io.engine?.on('ping', onPing);
      socket.io.engine?.on('packet', (p: { type: string }) => { if (p.type === 'pong') onPong(); });
    });

    socket.on('connect', () => {
      setConnectionState('connected');
      connectStartRef.current = 0;
      setError('');
      setReconnectAttempt(0);
      connectErrorCountRef.current = 0;

      // Replay room intent if we haven't joined a room yet
      executeRoomIntent(socket);
    });

    socket.on('disconnect', (reason) => {
      connectStartRef.current = Date.now();
      // Mark room as not joined so reconnection handler replays intent
      roomJoinedRef.current = false;
      pendingEmitRef.current = false;

      if (reason === 'io server disconnect') {
        // Server deliberately closed — reconnect manually
        socket.connect();
      }
      // Socket.IO auto-reconnect is active, stay in 'connecting' not 'disconnected'
      setConnectionState('connecting');
    });

    socket.on('connect_error', (err) => {
      // Don't set 'disconnected' — Socket.IO reconnection loop is still active
      // Only show error after enough time has passed (suppress early errors)
      // reconnectAttempt is 0-based on first connect, use a ref to track total errors
      connectErrorCountRef.current += 1;
      if (connectErrorCountRef.current >= 3) {
        // Only show error after 3+ failed attempts (~3-5 seconds)
        setError(
          err.message === 'timeout'
            ? 'Sunucu yanıt vermiyor, yeniden deneniyor…'
            : 'Sunucuya ulaşılamıyor, yeniden deneniyor…',
        );
      }
    });

    socket.io.on('reconnect_attempt', (attempt) => {
      setConnectionState('connecting');
      setReconnectAttempt(attempt);
    });

    socket.io.on('reconnect', () => {
      setReconnectAttempt(0);
      setError('');
      connectErrorCountRef.current = 0;
    });

    socket.io.on('reconnect_failed', () => {
      // [stable] Sefer sürüyorsa vazgeçme: kısa bir aradan sonra yeni bir deneme dizisi (kahraman sunucuda
      // RECONNECT_WINDOW_MS bekler, sonra kat başı kaydı). Seferde değilken eskisi gibi durur.
      if (inRunRef.current) {
        setConnectionState('connecting');
        window.setTimeout(() => { if (!socket.connected) socket.connect(); }, 3000);
        return;
      }
      // [first-paint] Uyanan sunucu hızlı hata döndürürse on deneme ~40 sn'de biter, uyanma daha uzun sürebilir:
      // dürtme pes edene kadar (server-wake) deneme dizisi yenilenir.
      if (Date.now() - connectStartRef.current < WAKE_GIVE_UP_MS) {
        window.setTimeout(() => { if (!socket.connected) socket.connect(); }, 2000);
        return;
      }
      // All reconnection attempts exhausted — NOW set disconnected
      setConnectionState('disconnected');
      setError('Sunucuya bağlanılamadı. Biraz sonra yeniden dene.');
    });

    // Room events
    socket.on('room:created', (data) => {
      setRoomCode(data.roomCode);
      roomCodeRef.current = data.roomCode;
      setPlayerId(data.playerId);
      roomJoinedRef.current = true;
      pendingEmitRef.current = false;
    });

    socket.on('run:checkpoint', (data) => {
      const room = roomCodeRef.current;
      if (!room || typeof data?.blob !== 'string') return;
      checkpointRef.current = { room, blob: data.blob, sig: data.sig };
      saveActiveRun({ room, cp: { blob: data.blob, sig: data.sig, at: Date.now() } }); // [rejoin]
    });

    socket.on('server:restarting', (data) => { setRestartReason(data?.reason ?? 'update'); setServerRestarting(true); });

    socket.on('room:joined', (data) => {
      setServerRestarting(false);
      resumingRef.current = false;
      setPlayerId(data.playerId);
      setPlayers(data.players);
      roomJoinedRef.current = true;
      pendingEmitRef.current = false;
    });

    socket.on('room:player_joined', (data) => {
      setPlayers((prev) => ({
        ...prev,
        [data.player.id]: data.player,
      }));
    });

    socket.on('room:player_left', (data) => {
      setPlayers((prev) => {
        const next = { ...prev };
        delete next[data.playerId];
        return next;
      });
    });

    socket.on('room:error', (data) => {
      pendingEmitRef.current = false;
      const intent = roomIntentRef.current;

      // [rejoin] Kayıttan dönüş tutmadı (sefer bitti ya da kahraman çoktan gitti): yeni oda kurma, söyle.
      if (resumingRef.current && !roomJoinedRef.current) {
        resumingRef.current = false;
        roomCodeRef.current = '';
        checkpointRef.current = null;
        clearActiveRun();
        setError('Bu sefer artık sürmüyor. Yeni bir sefere başlayabilirsin.');
        return;
      }
      // If rejoin failed after reconnect (room destroyed/game over), create a new room
      if (!roomJoinedRef.current && intent && roomCodeRef.current) {
        if (data.message === 'Oda bulunamadı' || data.message === 'Oyun devam ediyor') {
          roomCodeRef.current = '';
          if (intent.type === 'solo') {
            pendingEmitRef.current = true;
            socket.emit('room:create_solo', { playerName: intent.playerName, bots: intent.bots });
            return;
          }
          if (intent.type === 'create') {
            pendingEmitRef.current = true;
            socket.emit('room:create', { playerName: intent.playerName });
            return;
          }
        }
      }
      setError(data.message);
    });

    // Game events
    socket.on('game:phase_change', (data) => {
      setPhase(data.phase);
      if (data.phase === 'victory' || data.phase === 'defeat' || data.phase === 'game_over' || data.phase === 'lobby') {
        checkpointRef.current = null; // [resume] biten sefer geri kurulmaz
        clearActiveRun(); // [rejoin]
      }
      // [descent] The shop leaves with its phase (it stays up after "Yola Devam" until then).
      if (data.phase !== 'shopping') { setShopOpenEvent(null); setShopWaiting(false); }
      // Yol oylaması dükkâna aittir: her faz değişiminde eskisi düşer, yenisi ardından gelir.
      setPathOffer(null);
    });

    socket.on('room:difficulty', (data) => {
      setDifficultyState(data.difficulty);
      setHostId(data.hostId);
      if (data.mode) setModeState(data.mode);
      if (data.curses) setCursesState(data.curses);
      setDuelTeams(data.duelTeams ?? {}); // [duel]
    });

    socket.on('game:run_event', (data) => {
      runEventSeqRef.current += 1;
      const entry = { ...data, _id: runEventSeqRef.current };
      setRunEvents((prev) => [...prev.slice(-7), entry]);
    });

    socket.on('game:floor_note', (data) => {
      floorNoteSeqRef.current += 1;
      const entry = { ...data, _id: floorNoteSeqRef.current };
      setFloorNotes((prev) => [...prev.slice(-7), entry]);
    });

    socket.on('game:path_offer', (data) => {
      setPathOffer(data);
    });

    socket.on('game:run_summary', (data) => {
      setRunSummary(data);
    });

    socket.on('game:run_progress', (data) => {
      setRunProgress(data);
    });

    // State stream: a keyframe, then deltas against the previous frame
    // (shared/state-frame.ts). A delta that does not fit what we hold (fresh
    // join, reconnect) asks for a keyframe and is dropped until it comes.
    let frameState: GameState | null = null;
    let frameSeq = -1;
    let resyncAskedAt = 0;
    socket.on('game:frame', (frame) => {
      const next = applyStateFrame(frameState, frameSeq, frame);
      if (!next) {
        const now = performance.now();
        if (now - resyncAskedAt > 500) {
          resyncAskedAt = now;
          socket.emit('state:resync');
        }
        return;
      }
      frameState = next;
      frameSeq = frame.s;
      // The game loop reads it straight from here, stamped with the real
      // arrival time (renderer/Interp.ts), without waiting for React.
      publishState(next);
      // [lean-hud] Low tier: the React HUD takes the newest state at most every
      // LEAN_HUD_MS (10 Hz) instead of every tick; the canvas and the sound
      // director read the feed and still see all 20.
      if (perfTier.low) {
        hudPending = next;
        const wait = LEAN_HUD_MS - (performance.now() - hudPushedAt);
        if (wait <= 0) pushHud();
        else if (!hudTimer) hudTimer = window.setTimeout(pushHud, wait);
        return;
      }
      if (hudTimer) { window.clearTimeout(hudTimer); hudTimer = 0; }
      hudPending = null;
      hudPushedAt = performance.now();
      onState(next);
    });
    let hudPending: GameState | null = null;
    let hudPushedAt = 0;
    let hudTimer = 0;
    const pushHud = () => {
      hudTimer = 0;
      const s = hudPending;
      if (!s) return;
      hudPending = null;
      hudPushedAt = performance.now();
      onState(s);
    };
    hudTimerRef.current = () => { if (hudTimer) window.clearTimeout(hudTimer); hudTimer = 0; };
    const onState = (data: GameState) => {
      setGameState(data);
      setPlayers(data.players);
      // Same values every tick — React bails out of the re-render.
      setDifficultyState(data.difficulty);
      setHostId(data.hostId);
      if (data.mode) setModeState(data.mode);
      if (data.isSolo) {
        setIsSolo(true);
        setSoloDeathsRemaining(data.soloDeathsRemaining ?? 0);
      }
    };

    // Batched damage events (single emit per server tick instead of individual emits)
    socket.on('game:damage_batch', (batch) => {
      if (batch.length === 0) return;
      const now = Date.now();
      setDamageEvents((prev) => {
        const newEvents: DamageEvent[] = batch.map((d) => {
          const type: DamageEvent['type'] = d.isHeal ? 'heal' : d.isCrit ? 'critical' : 'damage';
          return {
            targetId: d.targetId,
            value: d.damage,
            type,
            damageType: d.damageType,
            kx: d.kx,
            ky: d.ky,
            shake: d.shake,
            label: d.label,
            sourceId: d.sourceId,
            _ts: now,
            seq: ++damageSeq,
          };
        });
        return [...prev.slice(-(30 - newEvents.length)), ...newEvents];
      });
    });

    socket.on('game:loot_pickup', (data) => {
      setDamageEvents((prev) => [
        ...prev.slice(-19),
        {
          targetId: data.playerId,
          value: data.loot.value,
          type: 'gold',
          _ts: Date.now(),
          seq: ++damageSeq,
        },
      ]);
      setLootPickupSeq((n) => n + 1);
      setLootPickupEvents((prev) => [...prev.slice(-9), {
        playerId: data.playerId,
        lootType: data.loot.type,
        value: data.loot.value,
      }]);
    });

    socket.on('chat:message', (data) => {
      setChatMessages((prev) => {
        const next = [
          ...prev,
          {
            id: `${data.playerId}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            playerId: data.playerId,
            name: data.name,
            text: data.text,
            timestamp: Date.now(),
          },
        ];
        // Keep max 50 messages
        return next.length > 50 ? next.slice(-50) : next;
      });
    });

    socket.on('game:monster_killed', (data) => {
      setMonsterKillSeq((n) => n + 1);
      setMonsterKillEvents((prev) => [...prev.slice(-9), data]);
    });

    socket.on('game:room_cleared', (data) => {
      setRoomClearedSeq((n) => n + 1);
      setRoomClearedEvents((prev) => [...prev.slice(-19), data.roomId]);
    });

    socket.on('game:player_died', (data) => {
      setPlayerDiedSeq((n) => n + 1);
      setPlayerDiedEvents((prev) => [...prev.slice(-19), data.playerId]);
    });

    socket.on('game:floor_complete', (data) => {
      setFloorCompleteEvent(data.floor);
    });

    socket.on('game:chest_opened', (data) => {
      setChestOpenedSeq((n) => n + 1);
      setChestOpenedEvents((prev) => [...prev.slice(-9), data]);
    });

    socket.on('game:stairs_used', () => {
      setStairsUsedSeq((n) => n + 1);
      setStairsUsedEvents((prev) => [...prev.slice(-9), Date.now()]);
    });

    socket.on('game:victory', () => {
      setPhase('victory');
    });

    socket.on('game:defeat', () => {
      setPhase('defeat');
    });

    socket.on('game:level_up', (data) => {
      setLevelUpEvent(data);
      if (levelUpTimerRef.current) clearTimeout(levelUpTimerRef.current);
      levelUpTimerRef.current = setTimeout(() => {
        setLevelUpEvent(null);
        levelUpTimerRef.current = null;
      }, 3000);
    });

    socket.on('game:shop_open', (data) => {
      setShopOpenEvent(data);
    });

    socket.on('game:item_purchased', () => {
      // State updated via game:state broadcast
    });

    socket.on('game:floor_modifier', (data) => {
      setFloorModifiers(data.modifiers);
    });

    socket.on('game:boss_phase', (data) => {
      setBossPhaseEvent(data);
    });

    socket.on('game:ultimate_activated', (data) => {
      setUltimateActivatedSeq((n) => n + 1);
      setUltimateActivatedEvents((prev) => [
        ...prev.slice(-7),
        { ...data, _ts: Date.now() },
      ]);
    });

    socket.on('game:boss_dialogue', (data: { monsterId: string; bossType: string; dialogue: string; phase: number }) => {
      setBossDialogue({ bossType: data.bossType, dialogue: data.dialogue, phase: data.phase });
      if (bossDialogueTimerRef.current) clearTimeout(bossDialogueTimerRef.current);
      bossDialogueTimerRef.current = setTimeout(() => {
        setBossDialogue(null);
        bossDialogueTimerRef.current = null;
      }, 4000);
    });

    // Handle mobile background/foreground — reconnect when page becomes visible
    const handleVisibility = () => {
      if (!document.hidden && socket && !socket.connected) {
        setConnectionState('connecting');
        socket.connect();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    // Periodic cleanup: remove damage events older than 150ms
    // Uses a smarter interval that only runs when there are events to clean
    damageCleanupRef.current = setInterval(() => {
      setDamageEvents((prev) => {
        if (prev.length === 0) return prev; // Skip work when empty
        const cutoff = Date.now() - 150;
        const filtered = prev.filter((e) => (e._ts ?? 0) > cutoff);
        return filtered.length === prev.length ? prev : filtered;
      });
    }, 100);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      // Remove ALL socket listeners to prevent memory leak on remount
      socket.removeAllListeners();
      socket.io.off('reconnect_attempt');
      socket.io.off('reconnect');
      socket.io.off('reconnect_failed');
      socket.disconnect();
      socketRef.current = null;
      // Clean up tracked timers
      if (levelUpTimerRef.current) clearTimeout(levelUpTimerRef.current);
      if (bossDialogueTimerRef.current) clearTimeout(bossDialogueTimerRef.current);
      if (damageCleanupRef.current) clearInterval(damageCleanupRef.current);
      hudTimerRef.current?.();
    };
  }, []);

  const createRoom = useCallback((playerName: string) => {
    roomIntentRef.current = { type: 'create', playerName };
    roomJoinedRef.current = false;
    pendingEmitRef.current = false;
    roomCodeRef.current = '';
    const socket = socketRef.current;
    if (socket?.connected) {
      executeRoomIntent(socket);
    }
    // If not connected, the 'connect' handler will pick up the intent
  }, [executeRoomIntent]);

  const createSoloRoom = useCallback((playerName: string, bots = 0) => {
    setIsSolo(true);
    roomIntentRef.current = { type: 'solo', playerName, bots };
    roomJoinedRef.current = false;
    pendingEmitRef.current = false;
    roomCodeRef.current = '';
    const socket = socketRef.current;
    if (socket?.connected) {
      executeRoomIntent(socket);
    }
  }, [executeRoomIntent]);

  const joinRoom = useCallback(
    (code: string, playerName: string) => {
      setRoomCode(code);
      roomCodeRef.current = code;
      roomIntentRef.current = { type: 'join', playerName, roomCode: code };
      roomJoinedRef.current = false;
      pendingEmitRef.current = false;
      const socket = socketRef.current;
      if (socket?.connected) {
        executeRoomIntent(socket);
      }
    },
    [executeRoomIntent],
  );

  /** [rejoin] Cihazda kalan seferine dön: adıyla kahramanını alır; oda gittiyse kat başı kaydıyla kurulur. */
  const resumeRun = useCallback((run: ActiveRun) => {
    if (run.solo) setIsSolo(true);
    setRoomCode(run.room);
    roomCodeRef.current = run.room;
    checkpointRef.current = run.cp ? { room: run.room, blob: run.cp.blob, sig: run.cp.sig } : null;
    roomIntentRef.current = { type: 'join', playerName: run.name, roomCode: run.room };
    roomJoinedRef.current = false;
    pendingEmitRef.current = false;
    resumingRef.current = true;
    const socket = socketRef.current;
    if (socket?.connected) executeRoomIntent(socket);
  }, [executeRoomIntent]);

  const selectClass = useCallback((playerClass: PlayerClass, meta?: MetaBonusPayload, cosmetic?: CosmeticId) => {
    socketRef.current?.emit('player:class_select', { playerClass, meta, cosmetic, profileId: getProfileId() }); // [leaderboard]
  }, []);

  const ready = useCallback(() => {
    socketRef.current?.emit('player:ready');
  }, []);

  const startRoom = useCallback(() => {
    socketRef.current?.emit('room:start');
  }, []);

  // Throttle input to server tick rate (20fps = 50ms)
  const lastInputTimeRef = useRef(0);
  const pendingAttackRef = useRef(false);
  const pendingAbilityRef = useRef(false);
  const pendingSkill2Ref = useRef(false);
  const pendingInteractRef = useRef(false);
  const pendingUltimateRef = useRef(false);
  const pendingDodgeRef = useRef(false);
  const pendingToggleMapRef = useRef(false);
  const lastSentDxRef = useRef(0);
  const lastSentDyRef = useRef(0);

  const sendInput = useCallback((input: PlayerInput) => {
    const socket = socketRef.current;
    if (!socket) return;

    // Buffer one-shot actions so they're never lost. dodge and toggleMap are
    // edge-triggered too and InputManager consumes them every frame, so without
    // latching, any press landing inside the 45ms throttle window was dropped.
    if (input.attack) { pendingAttackRef.current = true; inputLog.attackAt = performance.now(); }
    if (input.ability) pendingAbilityRef.current = true;
    if (input.skill2) pendingSkill2Ref.current = true;
    if (input.interact) pendingInteractRef.current = true;
    if (input.ultimate) pendingUltimateRef.current = true;
    if (input.dodge) pendingDodgeRef.current = true;
    if (input.toggleMap) pendingToggleMapRef.current = true;

    // Throttle: only send at ~20fps (matching server tick rate) — except when
    // the stick direction changes or a roll is pressed: then go at once (at most
    // every 16 ms), or a turn waited up to 45 ms on top of the server tick and
    // the hero felt heavy to steer.
    const now = performance.now();
    // (analog sticks wobble every frame: only a real turn counts)
    // [touch-attack] A pressed attack or skill goes at once too: it waited up to 45 ms here.
    const steer = Math.abs(input.dx - lastSentDxRef.current) + Math.abs(input.dy - lastSentDyRef.current) > 0.3 || pendingDodgeRef.current
      || pendingAttackRef.current || pendingAbilityRef.current || pendingSkill2Ref.current || pendingUltimateRef.current;
    const gap = now - lastInputTimeRef.current;
    if (gap < (steer ? 16 : 45)) return;
    lastInputTimeRef.current = now;
    lastSentDxRef.current = input.dx;
    lastSentDyRef.current = input.dy;

    // Send movement/sprint as continuous input, folding in the latched edge flags
    input.dodge = pendingDodgeRef.current;
    input.toggleMap = pendingToggleMapRef.current;
    // [predict] Numbered and logged: the renderer replays what the server has
    // not used yet, so the local hero moves on the frame the key goes down.
    input.seq = inputLog.nextSeq();
    // A swing stops the sprint on the server for its length: replay it unsprinted.
    const swinging = now - inputLog.attackAt < SWING_NO_SPRINT_MS;
    inputLog.record(input.seq, input.dx, input.dy, input.sprint === true && !swinging, now, input.dodge === true);
    pendingDodgeRef.current = false;
    pendingToggleMapRef.current = false;
    socket.emit('player:input', input);

    // Send buffered one-shot actions as separate events
    if (pendingAttackRef.current) {
      socket.emit('player:attack');
      pendingAttackRef.current = false;
    }
    if (pendingAbilityRef.current) {
      socket.emit('player:use_ability');
      pendingAbilityRef.current = false;
    }
    if (pendingSkill2Ref.current) {
      socket.emit('player:use_skill2');
      pendingSkill2Ref.current = false;
    }
    if (pendingInteractRef.current) {
      socket.emit('player:interact');
      pendingInteractRef.current = false;
    }
    if (pendingUltimateRef.current) {
      socket.emit('player:use_ultimate');
      pendingUltimateRef.current = false;
    }
  }, []);

  const sendChat = useCallback((text: string) => {
    const socket = socketRef.current;
    if (!socket) return;
    socket.emit('chat:send', { text });
  }, []);

  const pickPath = useCallback((path: FloorPathId) => {
    socketRef.current?.emit('player:pick_path', { path });
  }, []);

  const pickCard = useCallback((cardId: string) => {
    socketRef.current?.emit('player:pick_card', { cardId });
  }, []);

  const equipWeapon = useCallback((weaponId: string) => {
    socketRef.current?.emit('player:equip_weapon', { weaponId });
  }, []);

  const setPaused = useCallback((paused: boolean) => {
    socketRef.current?.emit('player:pause', { paused });
  }, []);

  const rerollCards = useCallback(() => {
    socketRef.current?.emit('player:reroll_cards');
  }, []);

  const buyItem = useCallback((itemId: string) => {
    socketRef.current?.emit('player:buy_item', { itemId });
  }, []);

  const rerollShop = useCallback(() => {
    socketRef.current?.emit('player:shop_reroll');
  }, []);

  const shopDone = useCallback(() => {
    socketRef.current?.emit('player:shop_done');
    setShopWaiting(true);
    // [descent] The shop stays up until the next floor arrives (GameClient `shopWaiting`);
    // closing it here flashed the old floor before the descent curtain.
  }, []);

  const setDifficulty = useCallback((next: DifficultyId) => {
    socketRef.current?.emit('room:set_difficulty', { difficulty: next });
  }, []);

  const addBot = useCallback((playerClass?: PlayerClass) => {
    socketRef.current?.emit('room:add_bot', playerClass ? { playerClass } : {});
  }, []);

  const removeBot = useCallback((botId: string) => {
    socketRef.current?.emit('room:remove_bot', { botId });
  }, []);

  const setMode = useCallback((next: GameModeId) => {
    socketRef.current?.emit('room:set_mode', { mode: next });
  }, []);

  const setCurses = useCallback((next: CurseLoadout) => {
    socketRef.current?.emit('room:set_curses', { curses: next });
  }, []);

  const setTitle = useCallback((title: TitleId | null) => {
    socketRef.current?.emit('player:set_title', { title });
  }, []);

  const coopAction = useCallback((action: CoopAction) => {
    socketRef.current?.emit('coop:action', action);
  }, []);

  const trainingAction = useCallback((action: TrainingAction) => {
    socketRef.current?.emit('training:action', action);
  }, []);

  const setDuelTeam = useCallback((team: DuelTeam) => {
    socketRef.current?.emit('duel:set_team', { team });
  }, []);

  const selectBlessing = useCallback((blessingId: BlessingId) => {
    socketRef.current?.emit('player:select_blessing', { blessingId });
  }, []);

  const retryConnection = useCallback(() => {
    const socket = socketRef.current;
    if (!socket) return;
    setError('');
    setReconnectAttempt(0);
    setConnectionState('connecting');
    connectStartRef.current = Date.now();
    // Reset so connect handler replays room intent
    roomJoinedRef.current = false;
    pendingEmitRef.current = false;
    if (socket.connected) {
      // Already connected but not in a room — replay intent
      executeRoomIntent(socket);
      return;
    }
    socket.connect();
  }, [executeRoomIntent]);

  // [rejoin] Sürmekte olan sefer cihazda: kat, sınıf ve son görülme anı tazelenir (sekme gizlenince de),
  // yenileme / sekmeyi yeniden açma "Seferine Dön" ile buradan döner.
  const runFloor = gameState?.dungeon?.currentFloor ?? 0;
  const runClass = playerId ? players[playerId]?.class : undefined;
  const inRun = phase === 'playing' || phase === 'boss' || phase === 'shopping';
  inRunRef.current = inRun;
  // [stable] Seferde birkaç dakikada bir HTTP dürtmesi: barındırma boşta sanıp sunucuyu uyutmasın
  // (socket trafiği her zaman "gelen istek" sayılmıyor). Yalnız /health, yanıtı okunmaz.
  useEffect(() => {
    if (!inRun) return;
    const url = `${process.env.NEXT_PUBLIC_WS_URL ?? 'http://localhost:3001'}/health`;
    const t = window.setInterval(() => { fetch(url, { cache: 'no-store' }).catch(() => {}); }, 240_000);
    return () => window.clearInterval(t);
  }, [inRun]);
  useEffect(() => {
    const room = roomCodeRef.current;
    const intent = roomIntentRef.current;
    if (!inRun || !room || !intent || !roomJoinedRef.current) return;
    saveActiveRun({ room, name: intent.playerName, solo: isSolo, floor: runFloor || 1, cls: runClass, mode });
    const beat = window.setInterval(() => { if (socketRef.current?.connected) touchActiveRun(room); }, 10_000);
    const hide = () => touchActiveRun(room);
    window.addEventListener('pagehide', hide);
    document.addEventListener('visibilitychange', hide);
    return () => {
      window.clearInterval(beat);
      window.removeEventListener('pagehide', hide);
      document.removeEventListener('visibilitychange', hide);
    };
  }, [inRun, runFloor, runClass, isSolo, mode, roomCode]);

  // A private room with AI companions plays by co-op rules (revive, no lives).
  let hasBots = false;
  for (const id in players) {
    if (players[id].isBot) { hasBots = true; break; }
  }

  return {
    connectionState,
    roomCode,
    playerId,
    players,
    phase,
    gameState,
    error,
    damageEvents,
    chatMessages,
    isSolo: isSolo && !hasBots,
    soloDeathsRemaining,
    monsterKillEvents,
    roomClearedEvents,
    playerDiedEvents,
    floorCompleteEvent,
    lootPickupEvents,
    lootPickupSeq,
    monsterKillSeq,
    roomClearedSeq,
    playerDiedSeq,
    chestOpenedSeq,
    stairsUsedSeq,
    ultimateActivatedSeq,
    chestOpenedEvents,
    stairsUsedEvents,
    reconnectAttempt,
    serverRestarting,
    restartReason,
    ping,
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
    sendChat,
    retryConnection,
    shopOpenEvent,
    shopWaiting,
    levelUpEvent,
    floorModifiers,
    bossDialogue,
    bossPhaseEvent,
    ultimateActivatedEvents,
    pickCard,
    equipWeapon,
    setPaused,
    rerollCards,
    buyItem,
    shopDone,
    rerollShop,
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
    trainingAction,
    duelTeams,
    setDuelTeam,
  };
}
