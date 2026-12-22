// ==========================================
// Dungeon Mates — Input Manager
// Keyboard + Gamepad support
// Rebindable keys (keybindings.ts; defaults WASD/Space/E/C/F/Q/R/Shift) + arrows/Tab,
// mouse: left = attack, right = second skill
// ==========================================

import type { AimSlot, PlayerInput } from '../../../shared/types';
import { arrowFallback, type Bindings } from './keybindings';
import { getBindings, setPadInUse, subscribeBindings } from '../../lib/keybind-store';
import { setHapticPad } from '../../lib/haptics';
import { PadReader } from './PadReader';
import { drivePadMenu } from './PadMenu';

// Keys come from the player's bindings (keybindings.ts defaults, keybind-store
// overrides). Movement also always answers to the arrow keys, sprint to both
// Shifts, the character sheet to Tab. The per-action code lists below are
// rebuilt only when the bindings change, never per frame.
type InputAction = 'up' | 'down' | 'left' | 'right' | 'attack' | 'ability' | 'skill2' | 'interact' | 'dodge' | 'ultimate' | 'sprint' | 'toggleMap' | 'revive';
const INPUT_ACTIONS: readonly InputAction[] = ['up', 'down', 'left', 'right', 'attack', 'ability', 'skill2', 'interact', 'dodge', 'ultimate', 'sprint', 'toggleMap', 'revive'];

function buildCodes(b: Bindings): Record<InputAction, string[]> {
  const codes = {} as Record<InputAction, string[]>;
  for (const a of INPUT_ACTIONS) {
    if (a === 'toggleMap') { codes[a] = ['Tab']; continue; }
    const list = [b[a]];
    if (b[a] === 'ShiftLeft') list.push('ShiftRight');
    const arrow = arrowFallback(b, a);
    if (arrow && arrow !== b[a]) list.push(arrow);
    codes[a] = list;
  }
  return codes;
}

const ATTACK_DEBOUNCE_MS = 200; // Auto-repeat rate when holding attack key

// Hybrid aim: the pointer only takes over once it has actually been moved, and
// control hands back to auto-target after this long idle. Keeps the default
// experience unchanged for players who never touch the mouse.
const AIM_IDLE_RELEASE_MS = 2000;
const AIM_ACTIVATE_PX = 4;

/** [perf-layout] How long the cached canvas box is trusted. */
const RECT_TTL_MS = 500;

/** [pad] Kol düğmesi, klavye tuşunun dinleyicilerine gider (duraklatma, kilit, harita, kart seçimi). */
function tapKey(code: string, key = ''): void {
  window.dispatchEvent(new KeyboardEvent('keydown', { code, key, bubbles: true, cancelable: true }));
  window.dispatchEvent(new KeyboardEvent('keyup', { code, key, bubbles: true }));
}

export class InputManager {
  private readonly keysDown: Set<string> = new Set();
  /** [socd] Son basılan yatay/dikey yön (-1/+1): iki zıt tuş basılıyken o kazanır. */
  private lastX = 0;
  private lastY = 0;
  private attackPressed = false;
  /** [auto-run] When the current uninterrupted walk began (ms, 0 = standing) and its last direction. */
  private abilityPressed = false;
  private skill2Pressed = false;
  private interactPressed = false;
  private dodgePressed = false;
  private ultimatePressed = false;
  /**
   * [aim] With the mouse in use, E / C / F (and the right button) aim while held and cast on
   * release: the renderer shows where the skill lands meanwhile (AimFx). A tap casts at once.
   */
  private held: AimSlot | null = null;
  private heldByMouse = false;
  /** [aim] A mouse has moved over the page (the renderer draws its own cursor then). */
  private mouseSeen = false;
  private toggleMapPressed = false;
  private attached = false;

  // Active key codes per action and the set of every game key (preventDefault).
  private codes: Record<InputAction, string[]> = buildCodes(getBindings());
  private readonly gameKeys: Set<string> = new Set();
  private unsubscribeBindings: (() => void) | null = null;
  private readonly handleBindingsChange: () => void;

  // Attack debounce
  private lastAttackTime = 0;

  // Hybrid aim state
  private canvas: HTMLCanvasElement | null = null;
  private pointerX = 0;
  private pointerY = 0;
  private pointerActive = false;
  private lastPointerMove = 0;
  /** The hero's spot on the canvas (0-1 fractions); the camera can hold it off centre. */
  private aimOriginX = 0.5;
  private aimOriginY = 0.5;
  private readonly handlePointerMove: (e: PointerEvent) => void;
  private readonly handlePointerDown: (e: PointerEvent) => void;
  private readonly handlePointerUp: (e: PointerEvent) => void;
  private readonly handleContextMenu: (e: Event) => void;

  // Gamepad state
  private gamepadIndex: number | null = null;
  private readonly pad = new PadReader();
  private padActive = false;

  // Bound handlers for clean detach
  private readonly handleKeyDown: (e: KeyboardEvent) => void;
  private readonly handleKeyUp: (e: KeyboardEvent) => void;
  private readonly handleBlur: () => void;
  private readonly handleGamepadConnected: (e: GamepadEvent) => void;
  private readonly handleGamepadDisconnected: (e: GamepadEvent) => void;

  private static isTypingTarget(target: EventTarget | null): boolean {
    const el = target as HTMLElement | null;
    if (!el || !el.tagName) return false;
    const tag = el.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
  }

  constructor(canvas?: HTMLCanvasElement) {
    this.canvas = canvas ?? null;

    this.handleBindingsChange = () => {
      this.codes = buildCodes(getBindings());
      this.gameKeys.clear();
      for (const a of INPUT_ACTIONS) for (const c of this.codes[a]) this.gameKeys.add(c);
      // A key held across the change could belong to another action now.
      this.keysDown.clear();
    };
    this.handleBindingsChange();

    this.handlePointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return; // touch aims via the joystick
      this.mouseSeen = true;
      const dx = e.clientX - this.pointerX;
      const dy = e.clientY - this.pointerY;
      this.pointerX = e.clientX;
      this.pointerY = e.clientY;
      // Require real movement before stealing aim from auto-target.
      if (Math.abs(dx) + Math.abs(dy) >= AIM_ACTIVATE_PX) {
        this.setPadActive(false);
        this.pointerActive = true;
        this.lastPointerMove = performance.now();
      }
    };

    this.handlePointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      this.pointerX = e.clientX;
      this.pointerY = e.clientY;
      this.pointerActive = true;
      this.lastPointerMove = performance.now();
      if (e.button === 0) {
        const now = performance.now();
        if (now - this.lastAttackTime >= ATTACK_DEBOUNCE_MS) {
          this.attackPressed = true;
          this.lastAttackTime = now;
        }
      } else if (e.button === 2) {
        // Right mouse button — second skill, aimed where the pointer is; held, it shows where it lands.
        this.held = 'skill2';
        this.heldByMouse = true;
      }
    };
    this.handlePointerUp = (e: PointerEvent) => {
      if (e.pointerType === 'touch' || e.button !== 2 || !this.heldByMouse) return;
      this.release();
    };
    // The right button is a game key on the canvas, not a browser menu.
    this.handleContextMenu = (e: Event) => { e.preventDefault(); };
    this.handleKeyDown = (e: KeyboardEvent) => {
      // Listeners are on window, so without this guard typing in the chat box moved
      // the character and preventDefault ate the space/E/R characters outright.
      if (InputManager.isTypingTarget(e.target)) return;
      if (this.isGameKey(e.code)) {
        e.preventDefault();
      }
      if (e.isTrusted) this.setPadActive(false);
      this.keysDown.add(e.code);
      if (!e.repeat) {
        if (this.isKeyInBinding(e.code, this.codes.left)) this.lastX = -1;
        else if (this.isKeyInBinding(e.code, this.codes.right)) this.lastX = 1;
        else if (this.isKeyInBinding(e.code, this.codes.up)) this.lastY = -1;
        else if (this.isKeyInBinding(e.code, this.codes.down)) this.lastY = 1;
      }

      // Edge-triggered presses
      if (this.isKeyInBinding(e.code, this.codes.attack)) {
        const now = performance.now();
        if (now - this.lastAttackTime >= ATTACK_DEBOUNCE_MS) {
          this.attackPressed = true;
          this.lastAttackTime = now;
        }
      }
      if (!e.repeat && this.isKeyInBinding(e.code, this.codes.ability)) this.pressSkill('ability');
      if (!e.repeat && this.isKeyInBinding(e.code, this.codes.skill2)) this.pressSkill('skill2');
      if (this.isKeyInBinding(e.code, this.codes.interact)) {
        this.interactPressed = true;
      }
      if (!e.repeat && this.isKeyInBinding(e.code, this.codes.dodge)) {
        this.dodgePressed = true;
      }
      if (!e.repeat && this.isKeyInBinding(e.code, this.codes.ultimate)) this.pressSkill('ultimate');
      if (this.isKeyInBinding(e.code, this.codes.toggleMap)) {
        this.toggleMapPressed = true;
      }
    };

    this.handleKeyUp = (e: KeyboardEvent) => {
      // Always clear on keyup, even from a text field — otherwise a key held while
      // focus moves into chat stays stuck down forever.
      this.keysDown.delete(e.code);
      if (this.held && !this.heldByMouse && this.isKeyInBinding(e.code, this.codes[this.held])) this.release();
    };

    this.handleBlur = () => {
      this.keysDown.clear();
      this.held = null; // focus lost mid-aim: nothing is cast
    };

    this.handleGamepadConnected = (e: GamepadEvent) => {
      this.gamepadIndex = e.gamepad.index;
    };

    this.handleGamepadDisconnected = (e: GamepadEvent) => {
      if (this.gamepadIndex === e.gamepad.index) {
        this.gamepadIndex = null;
        this.pad.read(null);
        this.setPadActive(false);
      }
    };

    // Auto-attach on construction
    this.attach();
  }

  /** Start listening for keyboard + gamepad events */
  attach(): void {
    if (this.attached) return;
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    window.addEventListener('pointermove', this.handlePointerMove);
    (this.canvas ?? window).addEventListener('pointerdown', this.handlePointerDown as EventListener);
    window.addEventListener('pointerup', this.handlePointerUp);
    this.canvas?.addEventListener('contextmenu', this.handleContextMenu);
    window.addEventListener('gamepadconnected', this.handleGamepadConnected);
    window.addEventListener('gamepaddisconnected', this.handleGamepadDisconnected);
    // [pad] `gamepadconnected` sayfada bir kez gelir: lobide basılan kol, tuval açılınca görünmüyordu.
    try { for (const g of navigator.getGamepads()) if (g && this.gamepadIndex === null) this.gamepadIndex = g.index; } catch { /* yok */ }
    this.handleBindingsChange();
    this.unsubscribeBindings = subscribeBindings(this.handleBindingsChange);
    this.attached = true;
  }

  /** Stop listening for all events */
  detach(): void {
    if (!this.attached) return;
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    window.removeEventListener('pointermove', this.handlePointerMove);
    (this.canvas ?? window).removeEventListener('pointerdown', this.handlePointerDown as EventListener);
    window.removeEventListener('pointerup', this.handlePointerUp);
    this.canvas?.removeEventListener('contextmenu', this.handleContextMenu);
    window.removeEventListener('gamepadconnected', this.handleGamepadConnected);
    window.removeEventListener('gamepaddisconnected', this.handleGamepadDisconnected);
    this.unsubscribeBindings?.();
    this.unsubscribeBindings = null;
    this.setPadActive(false);
    this.keysDown.clear();
    this.attached = false;
  }

  /** Get current input state and consume edge-triggered actions */
  getInput(): PlayerInput {
    // Poll gamepad
    this.pollGamepad();

    let dx = 0;
    let dy = 0;

    // [socd] (10 Ara 2026, sahibi: "kamera ve yön tuşu hareketleri çok iyi olmalı"): sol tutarken sağa
    // basınca kahraman duruyordu (ikisi birbirini siliyordu); son basılan yön kazanır, bırakınca öteki sürer.
    const l = this.isDown(this.codes.left), r = this.isDown(this.codes.right);
    const u = this.isDown(this.codes.up), d = this.isDown(this.codes.down);
    if (l && r) dx = this.lastX; else if (l) dx = -1; else if (r) dx = 1;
    if (u && d) dy = this.lastY; else if (u) dy = -1; else if (d) dy = 1;

    // Merge gamepad axes
    dx += this.pad.dx;
    dy += this.pad.dy;

    // Length at most 1: a keyboard diagonal is √2 long. An analog stick is already round
    // (scaling every diagonal by 1/√2 made the pad walk 30% slower on a slant).
    const mag = Math.sqrt(dx * dx + dy * dy);
    if (mag > 1) { dx /= mag; dy /= mag; }

    // [one-speed] (8 Ara 2026, owner: "is Shift even needed?", "consistent, a bit slower"): no run
    // mode any more. Shift and the auto-run both made the hero lurch faster mid-walk; one walk speed.
    // Auto-repeat attack when holding key (debounced)
    const holdingAttack = this.isDown(this.codes.attack) || this.pad.held('attack');
    if (holdingAttack && !this.attackPressed) {
      const now = performance.now();
      if (now - this.lastAttackTime >= ATTACK_DEBOUNCE_MS) {
        this.attackPressed = true;
        this.lastAttackTime = now;
      }
    }
    const attack = this.attackPressed;
    const ability = this.abilityPressed;
    const interact = this.interactPressed;
    // Held state, read straight off the live key set rather than the consumed
    // edge flag — this is what drives the revive channel.
    // [revive-key] The revive key holds the same channel the interact key does.
    const interactHeld = this.isBindingDown(this.codes.interact) || this.isBindingDown(this.codes.revive) || this.pad.held('interact');
    const dodge = this.dodgePressed;
    const ultimate = this.ultimatePressed;
    const skill2 = this.skill2Pressed;
    const toggleMap = this.toggleMapPressed;
    const sprint = false;

    // Consume edge-triggered presses
    this.attackPressed = false;
    this.abilityPressed = false;
    this.skill2Pressed = false;
    this.interactPressed = false;
    this.dodgePressed = false;
    this.ultimatePressed = false;
    this.toggleMapPressed = false;

    return { dx, dy, attack, ability, skill2, interact, interactHeld, dodge, ultimate, sprint, toggleMap, aimAngle: this.getAimAngle() };
  }

  /** Where the local hero is drawn, as fractions of the canvas (see GameRenderer.localScreenPoint). */
  setAimOrigin(fx: number, fy: number): void {
    if (fx >= 0 && fx <= 1 && fy >= 0 && fy <= 1) { this.aimOriginX = fx; this.aimOriginY = fy; }
  }

  /**
   * Angle from the player (where the renderer last drew them; the camera keeps
   * them near the centre, lower on an upright phone) to the pointer, or
   * undefined to fall back to server-side auto-targeting. The frame is scaled
   * uniformly, so a screen angle is a world angle.
   */
  private getAimAngle(): number | undefined {
    if (this.pad.aim !== undefined) return this.pad.aim;
    if (!this.pointerActive || !this.canvas) return undefined;
    if (!this.held && performance.now() - this.lastPointerMove > AIM_IDLE_RELEASE_MS) {
      this.pointerActive = false;
      return undefined;
    }
    if (!this.canvasRect()) return undefined;
    const cx = this.rectL + this.rectW * this.aimOriginX;
    const cy = this.rectT + this.rectH * this.aimOriginY;
    const dx = this.pointerX - cx;
    const dy = this.pointerY - cy;
    if (Math.abs(dx) + Math.abs(dy) < 1) return undefined;
    return Math.atan2(dy, dx);
  }

  /** [aim] A skill key goes down: with the mouse aiming it waits for the release, else it casts now. */
  private pressSkill(slot: AimSlot): void {
    if (this.pointerActive) {
      this.held = slot;
      this.heldByMouse = false;
      return;
    }
    this.fire(slot);
  }

  private release(): void {
    if (this.held) this.fire(this.held);
    this.held = null;
    this.heldByMouse = false;
  }

  private fire(slot: AimSlot): void {
    if (slot === 'ability') this.abilityPressed = true;
    else if (slot === 'skill2') this.skill2Pressed = true;
    else this.ultimatePressed = true;
  }

  /** [aim] The skill being aimed (held), or null. */
  get aimHeld(): AimSlot | null {
    return this.held;
  }

  /** [aim] The pointer as fractions of the canvas (-1 when there is no canvas). */
  /**
   * [perf-layout] (10 Ara 2026, bench --profile): the renderer reads the pointer every frame and
   * each read forced a layout (`getBoundingClientRect` ~32 ms/s in the horde scene). The canvas
   * box barely ever moves: it is re-read at most every RECT_TTL_MS.
   */
  private rectL = 0;
  private rectT = 0;
  private rectW = 0;
  private rectH = 0;
  private rectAt = -Infinity;
  private canvasRect(): boolean {
    if (!this.canvas) return false;
    const now = performance.now();
    if (now - this.rectAt > RECT_TTL_MS) {
      const r = this.canvas.getBoundingClientRect();
      this.rectL = r.left; this.rectT = r.top; this.rectW = r.width; this.rectH = r.height;
      this.rectAt = now;
    }
    return this.rectW > 0 && this.rectH > 0;
  }

  get pointerFx(): number {
    if (!this.mouseSeen || !this.canvasRect()) return -1;
    return (this.pointerX - this.rectL) / this.rectW;
  }

  get pointerFy(): number {
    if (!this.mouseSeen || !this.canvasRect()) return -1;
    return (this.pointerY - this.rectT) / this.rectH;
  }

  /** True while the player is manually aiming (renderer draws the reticle). */
  get isAiming(): boolean {
    return this.pointerActive;
  }

  /** Check if device supports touch */
  get isTouch(): boolean {
    return InputManager.isTouchDevice();
  }

  /** Check if any key in the binding array is currently held */
  private isDown(keys: readonly string[]): boolean {
    for (let i = 0; i < keys.length; i++) {
      if (this.keysDown.has(keys[i])) return true;
    }
    return false;
  }

  private isKeyInBinding(code: string, binding: readonly string[]): boolean {
    for (let i = 0; i < binding.length; i++) if (binding[i] === code) return true;
    return false;
  }

  /** True while any key bound to this action is physically down. */
  private isBindingDown(binding: readonly string[]): boolean {
    return this.isDown(binding);
  }

  /** Check if a key code is one of our game keys */
  private isGameKey(code: string): boolean {
    return this.gameKeys.has(code);
  }

  // --- Gamepad support ---

  /** [pad] Kolun bu karedeki hâli tek seferde okunur; çekirdek dışı işler (duraklat, kilit, kart) tuş olayına çevrilir. */
  private pollGamepad(): void {
    if (this.gamepadIndex === null) return;
    let gp: Gamepad | null = null;
    try { gp = navigator.getGamepads()[this.gamepadIndex] ?? null; } catch { /* Gamepad API yok */ }
    const pad = this.pad;
    pad.read(gp);
    if (!pad.touched) return;
    this.setPadActive(true);
    if (pad.pressed('pause')) tapKey('Escape', 'Escape');
    // Pencere açıkken kol yalnız pencereyi gezer.
    const dialogs = document.querySelectorAll("[role='dialog'][aria-modal='true']");
    if (dialogs.length > 0) {
      if (!pad.pressed('pause')) drivePadMenu(dialogs[dialogs.length - 1], pad, () => tapKey('Escape', 'Escape'));
      pad.mute();
      return;
    }
    if (pad.pressed('ability')) this.abilityPressed = true;
    if (pad.pressed('skill2')) this.skill2Pressed = true;
    if (pad.pressed('ultimate')) this.ultimatePressed = true;
    if (pad.pressed('dodge')) this.dodgePressed = true;
    if (pad.pressed('interact')) this.interactPressed = true;
    if (pad.pressed('map')) tapKey(getBindings().map);
    if (pad.pressed('lock')) tapKey(getBindings().lock);
    if (pad.pressed('card1')) tapKey('Digit1');
    if (pad.pressed('card2')) tapKey('Digit2');
    if (pad.pressed('card3')) tapKey('Digit3');
    // ▼: kartlar açıkken yeniden çeker, kapalıyken bekleyen seçimi açar.
    if (pad.pressed('reroll')) tapKey(document.documentElement.hasAttribute('data-dm-pick') ? 'Digit4' : getBindings().cards);
  }

  /** [pad] Son girdi koldan mı geldi: titreşim oraya gider, fare nişanı devreden çıkar. */
  private setPadActive(on: boolean): void {
    if (on === this.padActive) return;
    this.padActive = on;
    setHapticPad(on ? this.gamepadIndex : null);
    setPadInUse(on);
    document.documentElement.toggleAttribute('data-dm-pad', on);
    if (on) { this.pointerActive = false; this.held = null; }
  }

  /** Alias for detach */
  destroy(): void {
    this.detach();
  }

  /** Check if device supports touch (for showing touch controls) */
  static isTouchDevice(): boolean {
    if (typeof window === 'undefined') return false;
    return 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  }
}
