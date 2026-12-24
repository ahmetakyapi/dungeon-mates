'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import type { AimSlot, GameState, PlayerClass, PlayerInput } from '../../shared/types';
import { stateFeed } from '@/game/stateFeed';
import { cycleLock, releaseLock, resolveLockAim, lockAim } from '@/game/lockOn';
import { isBound } from '@/lib/keybind-store';

/** What the touch buttons need to draw the class's own icons and the seconds left. */
export type TouchSkillMeta = { cls: PlayerClass; skillSecs: number; skill2Secs: number };

type TouchControlsAPI = {
  attach: () => void;
  detach: () => void;
  getInput: () => PlayerInput;
  update: (dt: number) => void;
  render: () => void;
  zoom: number;
  attackCooldown: number;
  skillCooldown: number;
  skill2Cooldown: number;
  dodgeCooldown: number;
  ultimateReady: boolean;
  interactVerb: string;
  setSkillMeta?: (meta: TouchSkillMeta) => void;
  onPress: (() => void) | null;
};

type UseGameLoopOptions = {
  /** Tuval öğesi (geri çağrı ref'iyle): sökülüp yeniden takılınca motor da yeniden kurulur. */
  canvas: HTMLCanvasElement | null;
  gameState: GameState | null;
  localPlayerId: string;
  onInput: (input: PlayerInput) => void;
  /** Publishing the FPS number costs a full re-render, so it is opt-in. */
  showFps?: boolean;
};

type UseGameLoopReturn = {
  fps: number;
  isTouchDevice: boolean;
  setTouchCooldowns: (attack: number, skill: number, skill2?: number, meta?: TouchSkillMeta) => void;
  setTouchInteractVerb: (verb: string) => void;
  setTouchDodgeState: (dodgeCooldown: number, ultimateReady: boolean) => void;
  rendererRef: React.MutableRefObject<unknown>;
  /** [engine-life] Her yeni motorda artar; 0: daha kurulmadı. */
  engine: number;
};

export function useGameLoop({
  canvas,
  gameState,
  localPlayerId,
  onInput,
  showFps = false,
}: UseGameLoopOptions): UseGameLoopReturn {
  const [fps, setFps] = useState(0);
  const [isTouchDevice, setIsTouchDevice] = useState(false);
  const rendererRef = useRef<unknown>(null);
  const inputManagerRef = useRef<unknown>(null);
  const touchControlsRef = useRef<TouchControlsAPI | null>(null);
  // The class icons are re-applied when the touch controls are rebuilt, so a
  // fresh control set never shows another class's icons.
  const lastSkillMetaRef = useRef<TouchSkillMeta | null>(null);
  const animFrameRef = useRef<number>(0);
  const lastTimeRef = useRef(0);
  const frameCountRef = useRef(0);
  const fpsTimeRef = useRef(0);
  // Read inside the loop without making the loop depend on it.
  const showFpsRef = useRef(showFps);
  showFpsRef.current = showFps;
  const gameStateRef = useRef<GameState | null>(null);
  const isPausedRef = useRef(false);
  /**
   * [engine-life] Kaçıncı motor: ayarları (sarsıntı, parlama, kalite) uygulayan etkiler buna bağlanır. Motor yalnız
   * tuval, oyuncu ya da kat değişince kurulur (kat geçişi ekranının arkasında). `onInput` bağımlılıktayken her
   * duraklatma, dükkân ve boss girişi motoru baştan kuruyor, oyuncunun ayarları da varsayılana dönüyordu.
   */
  const [engine, setEngine] = useState(0);
  const onInputRef = useRef(onInput);
  onInputRef.current = onInput;
  const floor = gameState?.dungeon.currentFloor ?? 0;
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);

  // Keep gameState ref updated
  useEffect(() => {
    gameStateRef.current = gameState;
  }, [gameState]);

  // Callbacks to set touch control state from game page
  const setTouchCooldowns = useCallback((attack: number, skill: number, skill2 = 0, meta?: TouchSkillMeta) => {
    if (meta) lastSkillMetaRef.current = meta;
    const tc = touchControlsRef.current;
    if (!tc) return;
    tc.attackCooldown = attack;
    tc.skillCooldown = skill;
    tc.skill2Cooldown = skill2;
    if (meta) tc.setSkillMeta?.(meta);
  }, []);

  const setTouchDodgeState = useCallback((dodgeCooldown: number, ultimateReady: boolean) => {
    const tc = touchControlsRef.current;
    if (!tc) return;
    tc.dodgeCooldown = dodgeCooldown;
    tc.ultimateReady = ultimateReady;
  }, []);

  const setTouchInteractVerb = useCallback((verb: string) => {
    const tc = touchControlsRef.current;
    if (!tc) return;
    tc.interactVerb = verb;
  }, []);

  // Initialize renderer, input, and touch controls
  useEffect(() => {
    if (!canvas) return;

    // Detect touch device
    const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    setIsTouchDevice(isTouch);

    // Add game-canvas-active class to prevent mobile browser defaults
    if (isTouch) {
      document.documentElement.classList.add('game-canvas-active');
      document.body.classList.add('game-canvas-active');
    }

    let renderer: {
      render: (state: GameState, playerId: string, dt: number, arrivedAt?: number, frameTime?: number) => void;
      resize: (w: number, h: number) => void;
      destroy: () => void;
      setAim: (angle: number | null, fx: number, fy: number, held: AimSlot | null) => void;
      aimDistanceTiles: () => number;
      localScreenPoint: () => { x: number; y: number };
      cameraInstance?: { setZoom: (z: number) => void };
    } | null = null;

    let inputManager: {
      getInput: () => PlayerInput;
      setAimOrigin: (fx: number, fy: number) => void;
      readonly aimHeld: AimSlot | null;
      readonly pointerFx: number;
      readonly pointerFy: number;
      destroy: () => void;
    } | null = null;

    let touchControls: TouchControlsAPI | null = null;

    let touchOverlayCanvas: HTMLCanvasElement | null = null;
    /**
     * [perf] The effect can be cleaned up while the engine imports are still in
     * flight (it re-runs when its inputs settle): the late init then built a
     * second renderer and a second full-screen touch canvas nobody removed — a
     * stale 3× layer composited every frame (≈30% of a throttled phone's
     * commit time) and lying over the live controls.
     */
    let disposed = false;

    // Dynamic imports for game engine modules
    const initEngine = async () => {
      try {
        const imports = [
          import('@/game/renderer/GameRenderer'),
          import('@/game/input/InputManager'),
        ] as const;

        // Also import touch controls if on touch device
        const touchImport = isTouch
          ? import('@/game/input/TouchControls')
          : null;

        const [rendererModule, inputModule] = await Promise.all(imports);
        if (disposed) return;

        const { GameRenderer } = rendererModule;
        const { InputManager } = inputModule;

        renderer = new GameRenderer(canvas);
        rendererRef.current = renderer;
        setEngine((n) => n + 1);

        inputManager = new InputManager(canvas);
        inputManagerRef.current = inputManager;
        // [aim] With a mouse the renderer draws its own cursor (AimFx): the system arrow sat on the
        // target like a second, meaningless marker.
        if (!isTouch) canvas.style.cursor = 'none';

        // Initialize touch controls
        if (isTouch && touchImport) {
          const touchModule = await touchImport;
          if (disposed) return;
          const { TouchControls } = touchModule;

          // Create touch overlay canvas — must receive all touch events
          touchOverlayCanvas = document.createElement('canvas');
          touchOverlayCanvas.className = 'touch-overlay';
          touchOverlayCanvas.style.position = 'fixed';
          touchOverlayCanvas.style.inset = '0';
          touchOverlayCanvas.style.zIndex = '50';
          touchOverlayCanvas.style.touchAction = 'none';
          touchOverlayCanvas.style.pointerEvents = 'auto';
          touchOverlayCanvas.style.webkitUserSelect = 'none';
          touchOverlayCanvas.style.userSelect = 'none';
          canvas.parentElement?.appendChild(touchOverlayCanvas);

          touchControls = new TouchControls(touchOverlayCanvas) as unknown as TouchControlsAPI;
          touchControls.attach();
          // [touch-attack] Action presses are sent from the touch handler; getInput consumes them, so
          // the next frame does not send them twice.
          const tcNow = touchControls;
          touchControls.onPress = () => onInputRef.current(tcNow.getInput());
          touchControlsRef.current = touchControls;
          if (lastSkillMetaRef.current) touchControlsRef.current.setSkillMeta?.(lastSkillMetaRef.current);
        }
      } catch {
        // Game engine modules not available yet
      }
    };

    initEngine();

    // Handle resize
    const handleResize = () => {
      renderer?.resize(window.innerWidth, window.innerHeight);
    };

    handleResize();
    window.addEventListener('resize', handleResize);

    // Handle orientation change
    const handleOrientationChange = () => {
      // Small delay to let the browser finish rotating
      setTimeout(() => {
        handleResize();
      }, 100);
    };
    window.addEventListener('orientationchange', handleOrientationChange);

    // Visibility change handler — pause when tab hidden
    const handleVisibilityChange = () => {
      if (document.hidden) {
        isPausedRef.current = true;
      } else {
        isPausedRef.current = false;
        lastTimeRef.current = performance.now();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    // Request wake lock on mobile to prevent screen dimming
    const requestWakeLock = async () => {
      if (!isTouch || !('wakeLock' in navigator)) return;
      try {
        wakeLockRef.current = await navigator.wakeLock.request('screen');
        wakeLockRef.current.addEventListener('release', () => {
          wakeLockRef.current = null;
        });
      } catch {
        // Wake lock not available or denied
      }
    };
    requestWakeLock();

    // Re-request wake lock when page becomes visible again
    const handleWakeLockReacquire = () => {
      if (!document.hidden && !wakeLockRef.current && isTouch) {
        requestWakeLock();
      }
    };
    document.addEventListener('visibilitychange', handleWakeLockReacquire);

    // Game loop
    const loop = (time: number) => {
      if (isPausedRef.current) {
        animFrameRef.current = requestAnimationFrame(loop);
        return;
      }

      // Clamped: a hitch or a background tab must not fling touch animations.
      const dt = Math.min(0.1, Math.max(0, (time - lastTimeRef.current) / 1000));
      lastTimeRef.current = time;

      // FPS counter.
      //
      // setFps is React state, so publishing it re-renders the whole game page
      // — HUD included — once a second. That was happening even with the
      // counter switched off, which is a full tree render per second bought for
      // nothing, and it is felt as a regular hitch. Now it only runs when the
      // number is actually on screen.
      frameCountRef.current++;
      if (time - fpsTimeRef.current >= 1000) {
        if (showFpsRef.current) setFps(frameCountRef.current);
        frameCountRef.current = 0;
        fpsTimeRef.current = time;
      }

      // Get input from keyboard/gamepad
      let input: PlayerInput | null = null;
      if (inputManager) {
        if (renderer) { const o = renderer.localScreenPoint(); inputManager.setAimOrigin(o.x, o.y); }
        input = inputManager.getInput();
      }

      // Get input from touch controls and merge
      if (touchControls) {
        touchControls.update(dt);
        const touchInput = touchControls.getInput();

        if (input) {
          // Merge: touch overrides keyboard if touch has non-zero movement
          if (touchInput.dx !== 0 || touchInput.dy !== 0) {
            input.dx = touchInput.dx;
            input.dy = touchInput.dy;
          }
          input.attack = input.attack || touchInput.attack;
          input.ability = input.ability || touchInput.ability;
          input.skill2 = input.skill2 || touchInput.skill2;
          if (touchInput.interact) input.interact = true;
          // Sürükleyerek nişan: dokunmatik açı da birleşir (eskiden yalnız basış anındaki açı gidiyordu).
          if (touchInput.aimAngle !== undefined) input.aimAngle = touchInput.aimAngle;
        } else {
          input = touchInput;
        }

        // Sync pinch-to-zoom with camera
        if (renderer?.cameraInstance && touchControls.zoom !== 1) {
          renderer.cameraInstance.setZoom(touchControls.zoom);
        }
      }

      // Tell the renderer whether the player is manually aiming so it can draw the
      // reticle and target lock.
      if (renderer) {
        // [aim] The pointer and the held skill drive the preview (AimFx); the pointer's distance
        // in tiles goes to the server so throws land where the preview shows.
        const mouse = isTouch ? null : inputManager;
        // [lock-on] Kilitliyken nişan hedefe döner (sunucu işaretçiye yakın düşmana kendisi oturur);
        // alan yeteneği basılı tutulurken nişan farede kalır.
        // Büyücünün Işınlanması kaçıştır: kilit onu hedefin üstüne çevirmez (fare ya da yürüme yönü kalır).
        const lockState = stateFeed.state ?? gameStateRef.current;
        const blinkOut = Boolean(input?.skill2) && lockState?.players[localPlayerId]?.class === 'mage';
        if (input && !blinkOut && !(mouse && mouse.aimHeld) && resolveLockAim(lockState, localPlayerId, time)) {
          input.aimAngle = lockAim.angle;
          input.aimDist = lockAim.dist;
        }
        renderer.setAim(input?.aimAngle ?? null, mouse ? mouse.pointerFx : -1, mouse ? mouse.pointerFy : -1, mouse ? mouse.aimHeld : null);
        if (input && input.aimAngle !== undefined && input.aimDist === undefined) {
          const d = renderer.aimDistanceTiles();
          if (d >= 0) input.aimDist = d;
        }
      }

      if (input) {
        onInputRef.current(input);
      }

      // Render game
      // The socket's latest state (stamped on arrival) when there is one: the
      // React copy lands a frame or two later, after the commit.
      const fed = stateFeed.state;
      const currentState = fed && gameStateRef.current ? fed : gameStateRef.current;
      if (renderer && currentState) {
        renderer.render(currentState, localPlayerId, dt, currentState === fed ? stateFeed.arrivedAt : undefined, time);
      } else if (canvas) {
        // Fallback: clear canvas with background color
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#0a0e17';
          ctx.fillRect(0, 0, canvas.width, canvas.height);

          if (!currentState) {
            ctx.fillStyle = '#8b5cf6';
            ctx.font = '700 18px system-ui, sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText(
              'Bağlanıyor…',
              canvas.width / 2,
              canvas.height / 2,
            );
          }
        }
      }

      // Render touch controls overlay (on top of everything)
      if (touchControls) {
        touchControls.render();
      }

      animFrameRef.current = requestAnimationFrame(loop);
    };

    animFrameRef.current = requestAnimationFrame(loop);

    // [lock-on] Kilitlen tuşu: boss, şampiyon, elit, sonra en yakın; yeniden basınca sıradaki.
    const handleLockKey = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || !isBound('lock', e.code)) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (document.documentElement.hasAttribute('data-dm-keycapture')) return;
      cycleLock(stateFeed.state ?? gameStateRef.current, localPlayerId, performance.now());
    };
    window.addEventListener('keydown', handleLockKey);

    return () => {
      disposed = true;
      window.removeEventListener('keydown', handleLockKey);
      releaseLock(performance.now());
      cancelAnimationFrame(animFrameRef.current);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleOrientationChange);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      document.removeEventListener('visibilitychange', handleWakeLockReacquire);

      renderer?.destroy();
      inputManager?.destroy();

      if (touchControls) {
        touchControls.onPress = null;
        touchControls.detach();
      }
      if (touchOverlayCanvas) {
        touchOverlayCanvas.remove();
      }

      // Release wake lock
      if (wakeLockRef.current) {
        wakeLockRef.current.release().catch(() => { /* ignore */ });
        wakeLockRef.current = null;
      }

      // Remove game-canvas-active class
      document.documentElement.classList.remove('game-canvas-active');
      document.body.classList.remove('game-canvas-active');

      touchControlsRef.current = null;
    };
  }, [canvas, localPlayerId, floor]);

  return { engine, fps, isTouchDevice, setTouchCooldowns, setTouchInteractVerb, setTouchDodgeState, rendererRef };
}
