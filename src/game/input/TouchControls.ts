// ==========================================
// Dungeon Mates — Touch Controls (Premium Mobile UX)
// Floating joystick + glass action buttons + multi-touch
// Always-visible joystick base, HP bar, cooldown arcs,
// pulse-ready indicators, safe area support
// ==========================================

import { uiFont } from '../uiFont';
import type { PlayerClass, PlayerInput } from '../../../shared/types';
import { CLASS_STATS } from '../../../shared/types';
import { classSkillIcon, drawSkillIcon, type SkillIconName } from '../ui/skillIcons';

// --- Constants ---
import { installCanvasShims } from '../compat';
import { writeHudTouch } from '../renderer/hudBand';

installCanvasShims();

// Radii at full size (portrait / tablet). Phone landscape is short (≈390 px)
// and the controls covered over half its height, so they shrink there
// (`applyControlScale`, one TouchControls instance at a time).
const BASE_RADII = { joyOuter: 66, joyInner: 30, attack: 48, skill: 36, interact: 30, dodge: 32, ultimate: 36, skill2: 36 };
/** Control scale on a phone held sideways. */
const LANDSCAPE_SCALE = 0.8;
/** Control scale on a narrow phone held upright. */
const PORTRAIT_PHONE_SCALE = 0.84;
let JOYSTICK_OUTER_RADIUS = BASE_RADII.joyOuter;
let JOYSTICK_INNER_RADIUS = BASE_RADII.joyInner;
const JOYSTICK_DEADZONE = 0.12;
const JOYSTICK_EASE = 0.5; // Faster response for snappy movement

let ATTACK_BTN_RADIUS = BASE_RADII.attack;
let SKILL_BTN_RADIUS = BASE_RADII.skill;
let INTERACT_BTN_RADIUS = BASE_RADII.interact;
let DODGE_BTN_RADIUS = BASE_RADII.dodge;
let ULTIMATE_BTN_RADIUS = BASE_RADII.ultimate;
/** [touch-ready] Ready flash: lengths (s), pop share, ring travel and ray length (px). */
const READY_FX = { flashSec: 0.5, ultSec: 1.4, pop: 0.14, ringGrow: 16, rays: 12, rayLen: 22 } as const;
let SKILL2_BTN_RADIUS = BASE_RADII.skill2;

function applyControlScale(k: number): void {
  JOYSTICK_OUTER_RADIUS = Math.round(BASE_RADII.joyOuter * k);
  JOYSTICK_INNER_RADIUS = Math.round(BASE_RADII.joyInner * k);
  ATTACK_BTN_RADIUS = Math.round(BASE_RADII.attack * k);
  SKILL_BTN_RADIUS = Math.round(BASE_RADII.skill * k);
  INTERACT_BTN_RADIUS = Math.round(BASE_RADII.interact * k);
  DODGE_BTN_RADIUS = Math.round(BASE_RADII.dodge * k);
  ULTIMATE_BTN_RADIUS = Math.round(BASE_RADII.ultimate * k);
  SKILL2_BTN_RADIUS = Math.round(BASE_RADII.skill2 * k);
}
const BUTTON_HIT_EXTRA = 28; // Generous fat finger tolerance

const HAPTIC_DURATION = 12;
const HAPTIC_STRONG = 25; // Stronger haptic for attack
/** Screen px the thumb must travel before a tap counts as an aimed drag. */
const AIM_DRAG_DEADZONE = 18;

// Auto-attack: hold attack button to repeat
const AUTO_ATTACK_INTERVAL_MS = 280;
const AUTO_ATTACK_INITIAL_DELAY_MS = 350;

// --- Colors (premium glass theme) ---
const COLOR_BG_DARK = 'rgba(12,10,13,0.42)';
const COLOR_BORDER_SUBTLE = 'rgba(212,173,104,0.28)';
const COLOR_WHITE_5 = 'rgba(255,255,255,0.05)';
const COLOR_WHITE_8 = 'rgba(255,255,255,0.08)';
const COLOR_WHITE_12 = 'rgba(255,255,255,0.12)';
const COLOR_WHITE_20 = 'rgba(255,255,255,0.2)';
const COLOR_WHITE_35 = 'rgba(255,255,255,0.35)';
const COLOR_WHITE_50 = 'rgba(255,255,255,0.5)';
const COLOR_WHITE_70 = 'rgba(255,255,255,0.7)';
const COLOR_ACCENT = 'rgba(255,138,61,';  // ember base (append alpha)
let labelFont = '';
/** [readable] Label face: the page's Nunito, resolved on first draw. */
function LABEL_FONT_OF(): string {
  if (!labelFont) labelFont = `700 12.5px ${uiFont()}`;
  return labelFont;
}
let hpFont = '';
function HP_FONT_OF(): string {
  if (!hpFont) hpFont = `800 9px ${uiFont()}`;
  return hpFont;
}
const cdFonts = new Map<number, string>();
/** Cooldown numeral face per size (a handful of radii; cached, no per-frame string). */
function CD_FONT_OF(px: number): string {
  let f = cdFonts.get(px);
  if (!f) { f = `800 ${px}px ${uiFont()}`; cdFonts.set(px, f); }
  return f;
}

// HP bar colors
const HP_GREEN = '#4ade80';
const HP_YELLOW = '#fbbf24';
const HP_RED = '#ef4444';
const HP_BG = 'rgba(39,39,42,0.8)';

type TouchState = {
  joystickId: number | null;
  joystickOrigin: { x: number; y: number } | null;
  joystickThumb: { x: number; y: number } | null;
  attackId: number | null;
  skillId: number | null;
  interactId: number | null;
};

export class TouchControls {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly state: TouchState = {
    joystickId: null,
    joystickOrigin: null,
    joystickThumb: null,
    attackId: null,
    skillId: null,
    interactId: null,
  };

  // Smoothed joystick output
  private rawDx = 0;
  private rawDy = 0;
  private smoothDx = 0;
  private smoothDy = 0;

  // Edge-triggered actions
  private attackPressed = false;
  private skillPressed = false;
  private interactPressed = false;

  // Button animation state (0-1)
  private attackPressAnim = 0;
  private skillPressAnim = 0;
  private interactPressAnim = 0;

  /**
   * Drag-to-aim.
   *
   * Touch players had no way to aim at all: the hybrid aiming system reads
   * `aimAngle` off PlayerInput, and only the mouse ever set it, so on a phone
   * every shot went wherever auto-target chose. A second stick would eat the
   * screen, so the attack button doubles as one — tap to fire at the auto
   * target, press and drag to fire where you drag.
   */
  private attackDragOrigin: { x: number; y: number } | null = null;
  private aimAngle: number | null = null;
  private aimHeld = false;

  // Auto-attack state
  private autoAttackTimer = 0;
  private autoAttackInitial = true;

  // Interact button visibility
  private _interactVisible = false;
  // Dodge and ultimate had no mobile control at all — both were desktop-only,
  // which meant touch players could not dodge the new attack telegraphs.
  private dodgePressed = false;
  private ultimatePressed = false;
  // Second skill — a one-shot tap like dodge.
  private skill2Pressed = false;
  private skill2BtnX = 0;
  private skill2BtnY = 0;
  private skill2PressAnim = 0;
  private _skill2Cooldown = 0;
  private dodgeBtnX = 0;
  private dodgeBtnY = 0;
  private ultimateBtnX = 0;
  private ultimateBtnY = 0;
  private dodgePressAnim = 0;
  private ultimatePressAnim = 0;
  private _dodgeCooldown = 0;
  private _ultimateReady = false;
  // [touch-ready] The desktop bar's "ready" moment on the touch buttons: 1 → 0 after
  // a cooldown ends (pop + ring), and a longer burst of rays when the ultimate charges.
  private skillFlash = 0;
  private skill2Flash = 0;
  private dodgeFlash = 0;
  private ultFlash = 0;

  // Cooldown display (0-1, 0 = ready)
  private _attackCooldown = 0;
  private _skillCooldown = 0;

  // The class's own icons (src/game/ui/skillIcons.ts) and colour, set by setSkillMeta.
  private iconAttack: SkillIconName = 'w_attack';
  private iconSkill: SkillIconName = 'w_ability';
  private iconSkill2: SkillIconName = 'w_secondary';
  private iconUltimate: SkillIconName = 'w_ultimate';
  private classColor = '#e8b04a';
  private classGlow = 'rgba(232,176,74,0.28)';
  private _skillSecs = 0;
  private _skill2Secs = 0;

  // Player HP display
  private _playerHp = 100;
  private _playerMaxHp = 100;

  private attached = false;
  private canvasWidth = 0;
  private canvasHeight = 0;
  private isLandscape = false;

  // Button positions
  private attackBtnX = 0;
  private attackBtnY = 0;
  private skillBtnX = 0;
  private skillBtnY = 0;
  private interactBtnX = 0;
  private interactBtnY = 0;

  // Joystick base position
  private joystickBaseX = 0;
  private joystickBaseY = 0;

  // Pinch-to-zoom
  private pinchStartDist = 0;
  private pinchStartZoom = 1;
  private _zoom = 1;
  private pinchTouchIds: number[] = [];

  // Animations
  private joystickActiveAnim = 0;
  private readyPulseTimer = 0;

  // Bound handlers
  private readonly handleTouchStart: (e: TouchEvent) => void;
  private readonly handleTouchMove: (e: TouchEvent) => void;
  private readonly handleTouchEnd: (e: TouchEvent) => void;
  private readonly handleResize: () => void;

  constructor(overlayCanvas: HTMLCanvasElement) {
    this.canvas = overlayCanvas;
    const ctx = overlayCanvas.getContext('2d');
    if (!ctx) throw new Error('Could not get 2D context for touch overlay');
    this.ctx = ctx;

    this.handleTouchStart = this.onTouchStart.bind(this);
    this.handleTouchMove = this.onTouchMove.bind(this);
    this.handleTouchEnd = this.onTouchEnd.bind(this);
    this.handleResize = () => this.resizeOverlay();
  }

  // --- Public API ---

  attach(): void {
    if (this.attached) return;
    this.canvas.addEventListener('touchstart', this.handleTouchStart, { passive: false });
    this.canvas.addEventListener('touchmove', this.handleTouchMove, { passive: false });
    this.canvas.addEventListener('touchend', this.handleTouchEnd, { passive: false });
    this.canvas.addEventListener('touchcancel', this.handleTouchEnd, { passive: false });
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('orientationchange', this.handleResize);
    this.resizeOverlay();
    this.attached = true;
  }

  detach(): void {
    if (!this.attached) return;
    this.canvas.removeEventListener('touchstart', this.handleTouchStart);
    this.canvas.removeEventListener('touchmove', this.handleTouchMove);
    this.canvas.removeEventListener('touchend', this.handleTouchEnd);
    this.canvas.removeEventListener('touchcancel', this.handleTouchEnd);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('orientationchange', this.handleResize);
    this.resetState();
    this.attached = false;
    this.unpublishArc();
    if (typeof document !== 'undefined') {
      document.documentElement.style.removeProperty('--touch-arc-w');
      document.documentElement.style.removeProperty('--touch-joy-w');
      document.documentElement.style.removeProperty('--touch-joy-h');
      document.documentElement.style.removeProperty('--touch-arc-h');
    }
  }

  getInput(): PlayerInput {
    const input: PlayerInput = {
      dx: this.smoothDx,
      dy: this.smoothDy,
      attack: this.attackPressed,
      ability: this.skillPressed,
      skill2: this.skill2Pressed,
      interact: this.interactPressed,
      // The interact button stays registered while the thumb is on it, which is
      // what the revive channel needs.
      interactHeld: this.state.interactId !== null,
      dodge: this.dodgePressed,
      ultimate: this.ultimatePressed,
    };
    // Omitted rather than sent as null, so the server falls back to
    // auto-targeting exactly as it does for a keyboard player.
    if (this.aimAngle !== null) input.aimAngle = this.aimAngle;
    this.attackPressed = false;
    this.skillPressed = false;
    this.skill2Pressed = false;
    this.interactPressed = false;
    this.dodgePressed = false;
    this.ultimatePressed = false;
    return input;
  }

  set interactVisible(val: boolean) { this._interactVisible = val; }
  set dodgeCooldown(val: number) {
    const v = Math.max(0, Math.min(1, val));
    if (v === 0 && this._dodgeCooldown > 0) this.dodgeFlash = 1;
    this._dodgeCooldown = v;
  }
  set ultimateReady(val: boolean) {
    if (val && !this._ultimateReady) this.ultFlash = 1;
    this._ultimateReady = val;
  }
  set attackCooldown(val: number) { this._attackCooldown = Math.max(0, Math.min(1, val)); }
  set skillCooldown(val: number) {
    const v = Math.max(0, Math.min(1, val));
    if (v === 0 && this._skillCooldown > 0) this.skillFlash = 1;
    this._skillCooldown = v;
  }
  set skill2Cooldown(val: number) {
    const v = Math.max(0, Math.min(1, val));
    if (v === 0 && this._skill2Cooldown > 0) this.skill2Flash = 1;
    this._skill2Cooldown = v;
  }
  get zoom(): number { return this._zoom; }

  /** Class icons and the whole seconds left on the two skills. */
  setSkillMeta(meta: { cls: PlayerClass; skillSecs: number; skill2Secs: number }): void {
    this._skillSecs = meta.skillSecs;
    this._skill2Secs = meta.skill2Secs;
    const icon = classSkillIcon(meta.cls, 'attack');
    if (icon === this.iconAttack) return;
    this.iconAttack = icon;
    this.iconSkill = classSkillIcon(meta.cls, 'ability');
    this.iconSkill2 = classSkillIcon(meta.cls, 'secondary');
    this.iconUltimate = classSkillIcon(meta.cls, 'ultimate');
    this.classColor = CLASS_STATS[meta.cls].color;
    this.classGlow = withAlpha(this.classColor, 0.28);
  }

  /** Set player HP for the mini HP bar near joystick */
  setPlayerHp(hp: number, maxHp: number): void {
    this._playerHp = hp;
    this._playerMaxHp = maxHp;
  }

  /** Update smoothing + animations — call once per frame */
  update(dt: number): void {
    // Smooth joystick (fast lerp for responsive feel)
    // [fps] JOYSTICK_EASE is per 60 Hz frame; scaled so 30/144/240 Hz feel the same.
    const ease = 1 - Math.pow(1 - JOYSTICK_EASE, Math.min(dt, 0.1) * 60);
    this.smoothDx += (this.rawDx - this.smoothDx) * ease;
    this.smoothDy += (this.rawDy - this.smoothDy) * ease;
    if (Math.abs(this.smoothDx) < 0.01) this.smoothDx = 0;
    if (Math.abs(this.smoothDy) < 0.01) this.smoothDy = 0;

    // Auto-attack: when attack button is held, fire repeatedly
    if (this.state.attackId !== null) {
      this.autoAttackTimer += dt * 1000;
      const threshold = this.autoAttackInitial ? AUTO_ATTACK_INITIAL_DELAY_MS : AUTO_ATTACK_INTERVAL_MS;
      if (this.autoAttackTimer >= threshold) {
        this.attackPressed = true;
        this.autoAttackTimer = 0;
        this.autoAttackInitial = false;
        this.haptic(HAPTIC_DURATION);
      }
    } else {
      this.autoAttackTimer = 0;
      this.autoAttackInitial = true;
    }

    // Button press animations
    const pressTarget = (id: number | null) => (id !== null ? 1 : 0);
    // [fps] Per-60-Hz-frame rates turned into time constants: the press flash
    // was 4× quicker at 240 Hz and sluggish at 30.
    const k30 = 1 - Math.pow(0.7, dt * 60);
    const k18 = 1 - Math.pow(0.82, dt * 60);
    const k25 = 1 - Math.pow(0.75, dt * 60);
    this.attackPressAnim += (pressTarget(this.state.attackId) - this.attackPressAnim) * k30;
    this.skillPressAnim += (pressTarget(this.state.skillId) - this.skillPressAnim) * k30;
    this.interactPressAnim += (pressTarget(this.state.interactId) - this.interactPressAnim) * k30;
    // Dodge and ultimate are one-shot taps rather than held buttons, so their
    // press flash just decays back to rest.
    this.dodgePressAnim -= this.dodgePressAnim * k18;
    this.ultimatePressAnim -= this.ultimatePressAnim * k18;
    this.skill2PressAnim -= this.skill2PressAnim * k18;

    // Joystick active fade
    const joystickTarget = this.state.joystickId !== null ? 1 : 0;
    this.joystickActiveAnim += (joystickTarget - this.joystickActiveAnim) * k25;

    // [touch-ready] flashes run out on their own clock.
    const fk = dt / READY_FX.flashSec;
    this.skillFlash = Math.max(0, this.skillFlash - fk);
    this.skill2Flash = Math.max(0, this.skill2Flash - fk);
    this.dodgeFlash = Math.max(0, this.dodgeFlash - fk);
    this.ultFlash = Math.max(0, this.ultFlash - dt / READY_FX.ultSec);

    // Ready pulse timer (for attack/skill ready glow)
    this.readyPulseTimer += dt * 3;
    if (this.readyPulseTimer > Math.PI * 2) this.readyPulseTimer -= Math.PI * 2;
  }

  /** Render the touch overlay UI */
  render(): void {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.canvasWidth, this.canvasHeight);

    // Always-visible joystick base
    this.drawJoystickBase(ctx);

    // Active floating joystick
    if (this.state.joystickOrigin && this.state.joystickThumb) {
      this.drawJoystick(ctx);
    }

    // Mini HP bar near joystick
    // Health lives in the HUD frame; a second bar under the stick only repeated it.

    // Action buttons
    this.drawAttackButton(ctx);
    this.drawSkillButton(ctx);
    this.drawDodgeButton(ctx);
    this.drawSkill2Button(ctx);
    if (this._ultimateReady) this.drawUltimateButton(ctx);

    // Interact button (conditional)
    if (this._interactVisible) {
      this.drawInteractButton(ctx);
    }
  }

  // --- Touch event handlers ---

  private onTouchStart(e: TouchEvent): void {
    e.preventDefault();
    e.stopPropagation();

    const touches = e.changedTouches;
    for (let i = 0; i < touches.length; i++) {
      const t = touches[i];
      const x = t.clientX;
      const y = t.clientY;

      // Pinch-to-zoom
      if (e.touches.length === 2 && this.pinchTouchIds.length === 0) {
        const t0 = e.touches[0];
        const t1 = e.touches[1];
        this.pinchTouchIds = [t0.identifier, t1.identifier];
        const dx = t1.clientX - t0.clientX;
        const dy = t1.clientY - t0.clientY;
        this.pinchStartDist = Math.sqrt(dx * dx + dy * dy);
        this.pinchStartZoom = this._zoom;
        return;
      }

      // The nearest button wins (measured from its edge), so the generous
      // finger slop of neighbours on the thumb arc never steals a tap.
      const hit = this.pickButton(x, y);
      if (hit === 'attack') {
        this.state.attackId = t.identifier;
        this.attackPressed = true;
        this.attackDragOrigin = { x, y };
        this.aimHeld = true;
        this.haptic(HAPTIC_STRONG);
        continue;
      }
      if (hit === 'skill') {
        this.state.skillId = t.identifier;
        this.skillPressed = true;
        this.haptic(HAPTIC_DURATION);
        continue;
      }
      if (hit === 'dodge') {
        if (this._dodgeCooldown === 0) {
          this.dodgePressed = true;
          this.dodgePressAnim = 1;
        }
        continue;
      }
      if (hit === 'skill2') {
        if (this._skill2Cooldown === 0) {
          this.skill2Pressed = true;
          this.skill2PressAnim = 1;
          this.haptic(HAPTIC_DURATION);
        }
        continue;
      }
      if (hit === 'ultimate') {
        this.ultimatePressed = true;
        this.ultimatePressAnim = 1;
        continue;
      }
      if (hit === 'interact') {
        this.state.interactId = t.identifier;
        this.interactPressed = true;
        this.haptic(HAPTIC_DURATION);
        continue;
      }

      // Left 60%: floating joystick zone (generous for thumb reach)
      if (x < this.canvasWidth * 0.6 && this.state.joystickId === null) {
        this.state.joystickId = t.identifier;
        this.state.joystickOrigin = { x, y };
        this.state.joystickThumb = { x, y };
        this.haptic(HAPTIC_DURATION);
      }
    }
  }

  private onTouchMove(e: TouchEvent): void {
    e.preventDefault();
    e.stopPropagation();

    // Pinch-to-zoom
    if (this.pinchTouchIds.length === 2 && e.touches.length >= 2) {
      let t0: Touch | null = null;
      let t1: Touch | null = null;
      for (let i = 0; i < e.touches.length; i++) {
        if (e.touches[i].identifier === this.pinchTouchIds[0]) t0 = e.touches[i];
        if (e.touches[i].identifier === this.pinchTouchIds[1]) t1 = e.touches[i];
      }
      if (t0 && t1) {
        const dx = t1.clientX - t0.clientX;
        const dy = t1.clientY - t0.clientY;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (this.pinchStartDist > 0) {
          const scale = dist / this.pinchStartDist;
          this._zoom = Math.max(0.8, Math.min(1.5, this.pinchStartZoom * scale));
        }
      }
      return;
    }

    const touches = e.changedTouches;
    for (let i = 0; i < touches.length; i++) {
      const t = touches[i];
      if (t.identifier === this.state.joystickId && this.state.joystickOrigin) {
        this.state.joystickThumb = { x: t.clientX, y: t.clientY };
        this.updateJoystick();
      }
      if (t.identifier === this.state.attackId && this.attackDragOrigin) {
        const dx = t.clientX - this.attackDragOrigin.x;
        const dy = t.clientY - this.attackDragOrigin.y;
        // Below the deadzone this is a tap, not a drag, and auto-target keeps
        // control — otherwise the thumb's natural wobble would steer every shot.
        this.aimAngle = (dx * dx + dy * dy) >= AIM_DRAG_DEADZONE * AIM_DRAG_DEADZONE
          ? Math.atan2(dy, dx)
          : null;
      }
    }
  }

  private onTouchEnd(e: TouchEvent): void {
    e.preventDefault();
    e.stopPropagation();

    const touches = e.changedTouches;
    for (let i = 0; i < touches.length; i++) {
      const t = touches[i];

      if (this.pinchTouchIds.includes(t.identifier)) {
        this.pinchTouchIds = [];
        this.pinchStartDist = 0;
      }

      if (t.identifier === this.state.joystickId) {
        this.state.joystickId = null;
        this.state.joystickOrigin = null;
        this.state.joystickThumb = null;
        this.rawDx = 0;
        this.rawDy = 0;
      }
      if (t.identifier === this.state.attackId) {
        this.state.attackId = null;
        this.attackDragOrigin = null;
        this.aimHeld = false;
        this.aimAngle = null;
      }
      if (t.identifier === this.state.skillId) this.state.skillId = null;
      if (t.identifier === this.state.interactId) this.state.interactId = null;
    }
  }

  // --- Drawing: Joystick ---

  private drawJoystickBase(ctx: CanvasRenderingContext2D): void {
    const bx = this.joystickBaseX;
    const by = this.joystickBaseY;
    const r = JOYSTICK_OUTER_RADIUS;

    if (this.joystickActiveAnim > 0.5) return;

    const alpha = 1 - this.joystickActiveAnim;
    ctx.save();
    ctx.globalAlpha = alpha;

    // Glass background
    ctx.beginPath();
    ctx.arc(bx, by, r, 0, Math.PI * 2);
    ctx.fillStyle = COLOR_BG_DARK;
    ctx.fill();
    ctx.strokeStyle = COLOR_BORDER_SUBTLE;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Crosshair
    ctx.strokeStyle = COLOR_WHITE_8;
    ctx.lineWidth = 1;
    const gap = 14;
    const len = r - 16;

    ctx.beginPath();
    ctx.moveTo(bx - len, by); ctx.lineTo(bx - gap, by);
    ctx.moveTo(bx + gap, by); ctx.lineTo(bx + len, by);
    ctx.moveTo(bx, by - len); ctx.lineTo(bx, by - gap);
    ctx.moveTo(bx, by + gap); ctx.lineTo(bx, by + len);
    ctx.stroke();

    // Center dot
    ctx.beginPath();
    ctx.arc(bx, by, 5, 0, Math.PI * 2);
    ctx.fillStyle = COLOR_WHITE_8;
    ctx.fill();

    // Direction arrows (subtle)
    const arrowDist = r - 8;
    const arrowSize = 4;
    ctx.fillStyle = COLOR_WHITE_12;
    for (let a = 0; a < 4; a++) {
      const angle = a * Math.PI / 2;
      const ax = bx + Math.cos(angle) * arrowDist;
      const ay = by + Math.sin(angle) * arrowDist;
      ctx.beginPath();
      ctx.moveTo(ax + Math.cos(angle) * arrowSize, ay + Math.sin(angle) * arrowSize);
      ctx.lineTo(ax + Math.cos(angle + 2.4) * arrowSize, ay + Math.sin(angle + 2.4) * arrowSize);
      ctx.lineTo(ax + Math.cos(angle - 2.4) * arrowSize, ay + Math.sin(angle - 2.4) * arrowSize);
      ctx.closePath();
      ctx.fill();
    }

    ctx.restore();
  }

  private drawJoystick(ctx: CanvasRenderingContext2D): void {
    const o = this.state.joystickOrigin!;
    const t = this.state.joystickThumb!;
    const isActive = this.state.joystickId !== null;

    // Outer ring with glass effect
    ctx.beginPath();
    ctx.arc(o.x, o.y, JOYSTICK_OUTER_RADIUS, 0, Math.PI * 2);
    ctx.fillStyle = isActive ? 'rgba(4,7,13,0.55)' : COLOR_BG_DARK;
    ctx.fill();
    ctx.strokeStyle = isActive ? `${COLOR_ACCENT}0.5)` : COLOR_WHITE_20;
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Active outer glow
    if (isActive) {
      ctx.beginPath();
      ctx.arc(o.x, o.y, JOYSTICK_OUTER_RADIUS + 4, 0, Math.PI * 2);
      ctx.strokeStyle = `${COLOR_ACCENT}0.2)`;
      ctx.lineWidth = 6;
      ctx.stroke();
    }

    // Direction indicator arrow
    if (Math.abs(this.rawDx) > JOYSTICK_DEADZONE || Math.abs(this.rawDy) > JOYSTICK_DEADZONE) {
      const angle = Math.atan2(this.rawDy, this.rawDx);
      const indicatorDist = JOYSTICK_OUTER_RADIUS + 14;
      const ix = o.x + Math.cos(angle) * indicatorDist;
      const iy = o.y + Math.sin(angle) * indicatorDist;
      const as = 7;

      ctx.beginPath();
      ctx.moveTo(ix + Math.cos(angle) * as, iy + Math.sin(angle) * as);
      ctx.lineTo(ix + Math.cos(angle + 2.5) * as, iy + Math.sin(angle + 2.5) * as);
      ctx.lineTo(ix + Math.cos(angle - 2.5) * as, iy + Math.sin(angle - 2.5) * as);
      ctx.closePath();
      ctx.fillStyle = `${COLOR_ACCENT}0.5)`;
      ctx.fill();
    }

    // Inner thumb with radial gradient
    const thumbGrad = ctx.createRadialGradient(t.x, t.y, 0, t.x, t.y, JOYSTICK_INNER_RADIUS);
    thumbGrad.addColorStop(0, isActive ? COLOR_WHITE_70 : COLOR_WHITE_50);
    thumbGrad.addColorStop(1, isActive ? COLOR_WHITE_35 : COLOR_WHITE_20);
    ctx.beginPath();
    ctx.arc(t.x, t.y, JOYSTICK_INNER_RADIUS, 0, Math.PI * 2);
    ctx.fillStyle = thumbGrad;
    ctx.fill();
    ctx.strokeStyle = COLOR_WHITE_35;
    ctx.lineWidth = 2;
    ctx.stroke();

    // Inner highlight
    ctx.beginPath();
    ctx.arc(t.x - 3, t.y - 3, JOYSTICK_INNER_RADIUS * 0.5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fill();
  }

  // --- Drawing: Mini HP Bar ---

  private drawMiniHpBar(ctx: CanvasRenderingContext2D): void {
    const bx = this.joystickBaseX;
    const by = this.joystickBaseY;
    const barW = JOYSTICK_OUTER_RADIUS * 2 + 8;
    const barH = 8;
    const barX = bx - barW / 2;
    const barY = by + JOYSTICK_OUTER_RADIUS + 10;

    const hpPct = this._playerMaxHp > 0
      ? Math.max(0, Math.min(1, this._playerHp / this._playerMaxHp))
      : 0;

    // Background
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW, barH, 3);
    ctx.fillStyle = HP_BG;
    ctx.fill();

    // HP fill
    if (hpPct > 0) {
      const fillW = barW * hpPct;
      const hpColor = hpPct > 0.5 ? HP_GREEN : hpPct > 0.25 ? HP_YELLOW : HP_RED;
      ctx.beginPath();
      ctx.roundRect(barX, barY, fillW, barH, 3);
      ctx.fillStyle = hpColor;
      ctx.fill();

      // Shine overlay
      ctx.beginPath();
      ctx.roundRect(barX, barY, fillW, barH / 2, [3, 3, 0, 0]);
      ctx.fillStyle = 'rgba(255,255,255,0.15)';
      ctx.fill();
    }

    // Border
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW, barH, 3);
    ctx.strokeStyle = COLOR_BORDER_SUBTLE;
    ctx.lineWidth = 1;
    ctx.stroke();

    // HP text overlay
    if (this._playerMaxHp > 0) {
      ctx.font = HP_FONT_OF();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      ctx.fillText(`${Math.ceil(this._playerHp)}/${this._playerMaxHp}`, barX + barW / 2, barY + barH / 2 + 0.5);
    }

    // Low HP pulse
    if (hpPct > 0 && hpPct < 0.25) {
      const pulse = Math.sin(this.readyPulseTimer * 2) * 0.3 + 0.3;
      ctx.beginPath();
      ctx.roundRect(barX - 2, barY - 2, barW + 4, barH + 4, 5);
      ctx.strokeStyle = `rgba(239,68,68,${pulse})`;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  // --- Drawing: Action Buttons ---

  private drawAttackButton(ctx: CanvasRenderingContext2D): void {
    const x = this.attackBtnX;
    const y = this.attackBtnY;
    const r = ATTACK_BTN_RADIUS;
    const ready = this._attackCooldown === 0;
    this.drawHudButton(ctx, x, y, r, this.attackPressAnim, this.classColor, this.classGlow, ready);
    drawSkillIcon(ctx, this.iconAttack, x, y, r * 1.12, ready ? 1 : 0.5);
    if (!ready) this.drawCooldownArc(ctx, x, y, r, this._attackCooldown, 0);

    // The aim hint only while the thumb is down, so the gesture is discoverable.
    if (this.aimHeld) {
      ctx.font = LABEL_FONT_OF();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillStyle = 'rgba(243,234,214,0.85)';
      ctx.fillText('Sürükle: nişan al', x, y + r + 8);
    }

    this.drawAimIndicator(ctx, x, y, r);
  }

  private drawAimIndicator(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
    if (this.aimAngle === null) return;
    const a = this.aimAngle;
    const inner = r + 6;
    const outer = r + 42;
    const cos = Math.cos(a);
    const sin = Math.sin(a);

    ctx.save();
    // Shaft
    const grad = ctx.createLinearGradient(x + cos * inner, y + sin * inner, x + cos * outer, y + sin * outer);
    grad.addColorStop(0, 'rgba(252,165,165,0.9)');
    grad.addColorStop(1, 'rgba(252,165,165,0)');
    ctx.strokeStyle = grad;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x + cos * inner, y + sin * inner);
    ctx.lineTo(x + cos * outer, y + sin * outer);
    ctx.stroke();

    // Head
    const tipX = x + cos * (outer + 6);
    const tipY = y + sin * (outer + 6);
    ctx.fillStyle = 'rgba(254,226,226,0.95)';
    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(tipX - cos * 12 - sin * 7, tipY - sin * 12 + cos * 7);
    ctx.lineTo(tipX - cos * 12 + sin * 7, tipY - sin * 12 - cos * 7);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private drawDodgeButton(ctx: CanvasRenderingContext2D): void {
    const x = this.dodgeBtnX;
    const y = this.dodgeBtnY;
    const r = DODGE_BTN_RADIUS;
    const ready = this._dodgeCooldown === 0;
    this.drawHudButton(ctx, x, y, r * this.popScale(this.dodgeFlash), this.dodgePressAnim, '#67d6f0', 'rgba(103,214,240,0.28)', ready);
    this.drawReadyRing(ctx, x, y, r, this.dodgeFlash, '#67d6f0');
    drawSkillIcon(ctx, 'dodge', x, y, r * 1.1, ready ? 1 : 0.5);
    if (!ready) this.drawCooldownArc(ctx, x, y, r, this._dodgeCooldown, 0);
  }

  private drawSkill2Button(ctx: CanvasRenderingContext2D): void {
    const x = this.skill2BtnX;
    const y = this.skill2BtnY;
    const r = SKILL2_BTN_RADIUS;
    const ready = this._skill2Cooldown === 0;
    this.drawHudButton(ctx, x, y, r * this.popScale(this.skill2Flash), this.skill2PressAnim, this.classColor, this.classGlow, ready);
    this.drawReadyRing(ctx, x, y, r, this.skill2Flash, this.classColor);
    drawSkillIcon(ctx, this.iconSkill2, x, y, r * 1.15, ready ? 1 : 0.5);
    if (!ready) this.drawCooldownArc(ctx, x, y, r, this._skill2Cooldown, this._skill2Secs);
  }

  private drawUltimateButton(ctx: CanvasRenderingContext2D): void {
    const x = this.ultimateBtnX;
    const y = this.ultimateBtnY;
    const r = ULTIMATE_BTN_RADIUS;
    const f = this.ultFlash;
    if (f > 0) this.drawUltRays(ctx, x, y, r, f);
    this.drawHudButton(ctx, x, y, r * this.popScale(f), this.ultimatePressAnim, '#f5c04a', 'rgba(245,192,74,0.3)', true);
    this.drawReadyRing(ctx, x, y, r, f, '#ffe08a');
    // A slow halo: the one button that is not always there.
    const pulse = Math.sin(this.readyPulseTimer * 1.4) * 0.5 + 0.5;
    ctx.save();
    ctx.globalAlpha = 0.25 + pulse * 0.35;
    ctx.strokeStyle = '#f5c04a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, r + 6 + pulse * 2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    drawSkillIcon(ctx, this.iconUltimate, x, y, r * 1.15, 1);
  }

  private drawSkillButton(ctx: CanvasRenderingContext2D): void {
    const x = this.skillBtnX;
    const y = this.skillBtnY;
    const r = SKILL_BTN_RADIUS;
    const ready = this._skillCooldown === 0;
    this.drawHudButton(ctx, x, y, r * this.popScale(this.skillFlash), this.skillPressAnim, this.classColor, this.classGlow, ready);
    this.drawReadyRing(ctx, x, y, r, this.skillFlash, this.classColor);
    drawSkillIcon(ctx, this.iconSkill, x, y, r * 1.15, ready ? 1 : 0.5);
    if (!ready) this.drawCooldownArc(ctx, x, y, r, this._skillCooldown, this._skillSecs);
  }

  private drawInteractButton(ctx: CanvasRenderingContext2D): void {
    const x = this.interactBtnX;
    const y = this.interactBtnY;
    const r = INTERACT_BTN_RADIUS;
    this.drawHudButton(ctx, x, y, r, this.interactPressAnim, '#9fc8ff', 'rgba(159,200,255,0.3)', true);
    const beacon = Math.sin(this.readyPulseTimer * 2) * 0.5 + 0.5;
    ctx.save();
    ctx.globalAlpha = 0.2 + beacon * 0.4;
    ctx.strokeStyle = '#9fc8ff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, r + 6, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    drawSkillIcon(ctx, 'interact', x, y, r * 1.1, 1);
  }

  /** [touch-ready] Spring pop while a ready flash runs (1 → 0): up ~14%, back with a small overshoot. */
  private popScale(f: number): number {
    if (f <= 0) return 1;
    const t = 1 - f;
    return 1 + Math.sin(t * Math.PI * 1.5) * READY_FX.pop * f;
  }

  /** [touch-ready] A ring that leaves the button and fades, like the desktop bar's ready sheen. */
  private drawReadyRing(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, f: number, color: string): void {
    if (f <= 0) return;
    const t = 1 - f;
    ctx.save();
    ctx.globalAlpha = f * f * 0.9;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2 + f * 2;
    ctx.beginPath();
    ctx.arc(x, y, r + 3 + t * READY_FX.ringGrow, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  /** [touch-ready] The ultimate's charge moment: gold rays turning out from behind the button. */
  private drawUltRays(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, f: number): void {
    const t = 1 - f;
    const n = READY_FX.rays;
    const rot = t * 0.9;
    const r0 = r + 2, r1 = r + 6 + Math.sin(Math.min(1, t * 2.2) * Math.PI * 0.5) * READY_FX.rayLen;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = Math.min(1, f * 1.6) * 0.85;
    ctx.strokeStyle = '#ffd36a';
    ctx.lineCap = 'round';
    for (let i = 0; i < n; i++) {
      const a = rot + (i / n) * Math.PI * 2;
      const len = i % 2 === 0 ? r1 : r0 + (r1 - r0) * 0.6;
      ctx.lineWidth = i % 2 === 0 ? 3 : 2;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a) * r0, y + Math.sin(a) * r0);
      ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
      ctx.stroke();
    }
    ctx.restore();
  }

  /**
   * The HUD's button: a dark disc in a warm metal ring, lit in the action's
   * colour when it is ready. Flat fills and strokes only: no gradients, so a
   * frame allocates nothing.
   */
  private drawHudButton(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    radius: number,
    pressAnim: number,
    color: string,
    glow: string,
    ready: boolean,
  ): void {
    const r = radius * (1 - pressAnim * 0.08);
    ctx.save();
    if (ready) {
      ctx.beginPath();
      ctx.arc(x, y, r + 3, 0, Math.PI * 2);
      ctx.strokeStyle = glow;
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = pressAnim > 0.3 ? 'rgba(40,32,28,0.86)' : 'rgba(14,12,15,0.72)';
    ctx.fill();
    // Metal ring, dark rim outside it, the action's colour inside.
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#0b0a0d';
    ctx.beginPath();
    ctx.arc(x, y, r + 1.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 2;
    ctx.strokeStyle = ready ? color : '#6b5536';
    ctx.beginPath();
    ctx.arc(x, y, r - 0.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(255,236,200,0.18)';
    ctx.beginPath();
    ctx.arc(x, y, r - 3, Math.PI * 1.1, Math.PI * 1.9);
    ctx.stroke();
    ctx.restore();
  }

  /** Cooldown: a dark clockwise sweep over the icon, the seconds left on top. */
  private drawCooldownArc(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    radius: number,
    cooldown: number,
    seconds: number,
  ): void {
    ctx.save();
    const startAngle = -Math.PI / 2;
    const endAngle = startAngle + Math.PI * 2 * cooldown;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.arc(x, y, radius - 2, startAngle, endAngle);
    ctx.closePath();
    ctx.fillStyle = 'rgba(4,3,6,0.58)';
    ctx.fill();
    // The sweep's edge catches the light.
    ctx.beginPath();
    ctx.arc(x, y, radius - 0.5, endAngle - 0.18, endAngle);
    ctx.strokeStyle = 'rgba(255,236,200,0.75)';
    ctx.lineWidth = 2;
    ctx.stroke();
    if (seconds > 0) {
      ctx.font = CD_FONT_OF(Math.round(radius * 0.56));
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(0,0,0,0.85)';
      ctx.strokeText(String(seconds), x, y + 1);
      ctx.fillStyle = '#fff4dc';
      ctx.fillText(String(seconds), x, y + 1);
    }
    ctx.restore();
  }

  // --- Internal helpers ---

  /** The button under a touch: the closest edge within the finger slop, or null. */
  private pickButton(x: number, y: number): 'attack' | 'skill' | 'dodge' | 'skill2' | 'ultimate' | 'interact' | null {
    let best: 'attack' | 'skill' | 'dodge' | 'skill2' | 'ultimate' | 'interact' | null = null;
    let bestD = BUTTON_HIT_EXTRA;
    const test = (id: typeof best, cx: number, cy: number, r: number): void => {
      const d = Math.hypot(x - cx, y - cy) - r;
      if (d < bestD) { bestD = d; best = id; }
    };
    test('attack', this.attackBtnX, this.attackBtnY, ATTACK_BTN_RADIUS);
    test('skill', this.skillBtnX, this.skillBtnY, SKILL_BTN_RADIUS);
    test('dodge', this.dodgeBtnX, this.dodgeBtnY, DODGE_BTN_RADIUS);
    test('skill2', this.skill2BtnX, this.skill2BtnY, SKILL2_BTN_RADIUS);
    if (this._ultimateReady) test('ultimate', this.ultimateBtnX, this.ultimateBtnY, ULTIMATE_BTN_RADIUS);
    if (this._interactVisible) test('interact', this.interactBtnX, this.interactBtnY, INTERACT_BTN_RADIUS);
    return best;
  }

  private updateJoystick(): void {
    const origin = this.state.joystickOrigin;
    const thumb = this.state.joystickThumb;
    if (!origin || !thumb) return;

    let jdx = thumb.x - origin.x;
    let jdy = thumb.y - origin.y;
    const dist = Math.sqrt(jdx * jdx + jdy * jdy);

    if (dist > JOYSTICK_OUTER_RADIUS) {
      jdx = (jdx / dist) * JOYSTICK_OUTER_RADIUS;
      jdy = (jdy / dist) * JOYSTICK_OUTER_RADIUS;
      this.state.joystickThumb = {
        x: origin.x + jdx,
        y: origin.y + jdy,
      };
    }

    this.rawDx = jdx / JOYSTICK_OUTER_RADIUS;
    this.rawDy = jdy / JOYSTICK_OUTER_RADIUS;

    if (Math.abs(this.rawDx) < JOYSTICK_DEADZONE) this.rawDx = 0;
    if (Math.abs(this.rawDy) < JOYSTICK_DEADZONE) this.rawDy = 0;
  }

  private haptic(duration: number): void {
    try {
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        navigator.vibrate(duration);
      }
    } catch {
      // Silently ignore
    }
  }

  private resizeOverlay(): void {
    // [perf] At most 2× like the game canvas: a 3× full-screen overlay redrawn
    // every frame was the largest layer the compositor copied on a phone.
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvasWidth = window.innerWidth;
    this.canvasHeight = window.innerHeight;
    this.canvas.width = this.canvasWidth * dpr;
    this.canvas.height = this.canvasHeight * dpr;
    this.canvas.style.width = `${this.canvasWidth}px`;
    this.canvas.style.height = `${this.canvasHeight}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    this.isLandscape = this.canvasWidth > this.canvasHeight && this.canvasHeight < 500;
    // A phone held upright is narrow: full-size controls ran the skill arc
    // into the joystick.
    const narrowPortrait = !this.isLandscape && this.canvasWidth < 500;
    applyControlScale(this.isLandscape ? LANDSCAPE_SCALE : narrowPortrait ? PORTRAIT_PHONE_SCALE : 1);

    // Safe area offsets
    const safeBottom = this.isLandscape ? 12 : 24;
    const safeRight = this.isLandscape ? 24 : 16;
    const safeLeft = 16;

    // Bottom padding — keep controls well above screen edge for comfortable thumb reach
    const bottomPad = safeBottom + (this.isLandscape ? 14 : 28);
    const rightPad = safeRight + 12;

    // Attack button: large, bottom-right — primary action, most accessible thumb position
    this.attackBtnX = this.canvasWidth - ATTACK_BTN_RADIUS - rightPad;
    this.attackBtnY = this.canvasHeight - ATTACK_BTN_RADIUS - bottomPad;

    // One thumb arc round the attack button, with ONE gap everywhere: every
    // neighbouring pair of discs (attack–E, attack–C, attack–dodge, E–C,
    // C–dodge, ulti–E, ulti–C, interact–E, interact–ulti) is exactly GAP apart
    // edge to edge, halo included. Inner ring: dodge straight up, then C, then
    // E round to the left; the ultimate rests in the notch between E and C,
    // the contextual interact button in the next notch out.
    const GAP = this.isLandscape ? 14 : 16;
    const A = ATTACK_BTN_RADIUS;
    const rS = SKILL_BTN_RADIUS;
    const rD = DODGE_BTN_RADIUS;
    // Dodge leans a little toward the screen edge, which lifts E level with
    // the attack button instead of dipping below it.
    const up = -Math.PI / 2 + 0.26;
    const rDodge = A + rD + GAP;
    const rSkill = A + rS + GAP;
    // Angle between two discs on rings r1, r2 round the attack centre whose
    // centres sit d apart (law of cosines).
    const apart = (r1: number, r2: number, d: number): number =>
      Math.acos(Math.max(-1, Math.min(1, (r1 * r1 + r2 * r2 - d * d) / (2 * r1 * r2))));
    const aDodge = up;
    const aSkill2 = aDodge - apart(rDodge, rSkill, rD + rS + GAP);
    const aSkill = aSkill2 - apart(rSkill, rSkill, 2 * rS + GAP);
    const ax = this.attackBtnX;
    const ay = this.attackBtnY;
    this.dodgeBtnX = ax + Math.cos(aDodge) * rDodge;
    this.dodgeBtnY = ay + Math.sin(aDodge) * rDodge;
    this.skill2BtnX = ax + Math.cos(aSkill2) * rSkill;
    this.skill2BtnY = ay + Math.sin(aSkill2) * rSkill;
    this.skillBtnX = ax + Math.cos(aSkill) * rSkill;
    this.skillBtnY = ay + Math.sin(aSkill) * rSkill;
    // A disc resting on two others: d1/d2 from their centres, on the side away
    // from the attack button.
    const nest = (x1: number, y1: number, d1: number, x2: number, y2: number, d2: number): [number, number] => {
      const dx = x2 - x1;
      const dy = y2 - y1;
      const d = Math.hypot(dx, dy) || 1;
      const a = (d1 * d1 - d2 * d2 + d * d) / (2 * d);
      const h = Math.sqrt(Math.max(0, d1 * d1 - a * a));
      const mx = x1 + (dx * a) / d;
      const my = y1 + (dy * a) / d;
      const px = mx - (dy * h) / d;
      const py = my + (dx * h) / d;
      const qx = mx + (dy * h) / d;
      const qy = my - (dx * h) / d;
      return Math.hypot(px - ax, py - ay) > Math.hypot(qx - ax, qy - ay) ? [px, py] : [qx, qy];
    };
    const rU = ULTIMATE_BTN_RADIUS;
    const rI = INTERACT_BTN_RADIUS;
    [this.ultimateBtnX, this.ultimateBtnY] = nest(
      this.skillBtnX, this.skillBtnY, rS + rU + GAP,
      this.skill2BtnX, this.skill2BtnY, rS + rU + GAP,
    );
    // Upright, the notch left of E is the joystick's: interact rests on C and
    // the ultimate above instead.
    [this.interactBtnX, this.interactBtnY] = this.isLandscape
      ? nest(this.skillBtnX, this.skillBtnY, rS + rI + GAP, this.ultimateBtnX, this.ultimateBtnY, rU + rI + GAP)
      : nest(this.ultimateBtnX, this.ultimateBtnY, rU + rI + GAP, this.skill2BtnX, this.skill2BtnY, rS + rI + GAP);

    // Joystick base: bottom-left — centered in left thumb zone
    this.joystickBaseX = safeLeft + JOYSTICK_OUTER_RADIUS + 22;
    this.joystickBaseY = this.canvasHeight - bottomPad - JOYSTICK_OUTER_RADIUS - 6;
    this.publishArc();
  }

  /**
   * [hud-slot] The bottom gap between the joystick and the button arc, as CSS
   * variables on <html>: `--touch-arc-w` (screen right edge to the arc's leftmost
   * disc, the contextual interact button included, + a gap) and `--touch-joy-w`
   * (screen left edge to the joystick's right edge + a gap). The floor-note slot,
   * the story beat card and the card strip sit between them instead of guessing
   * in vh: the interact button reached past the old 62vh edge.
   */
  private publishArc(): void {
    if (typeof document === 'undefined') return;
    const left = Math.min(
      this.skillBtnX - SKILL_BTN_RADIUS,
      this.ultimateBtnX - ULTIMATE_BTN_RADIUS,
      this.interactBtnX - INTERACT_BTN_RADIUS,
    );
    const root = document.documentElement.style;
    root.setProperty('--touch-arc-w', `${Math.round(this.canvasWidth - left + 10)}px`);
    root.setProperty('--touch-joy-w', `${Math.round(this.joystickBaseX + JOYSTICK_OUTER_RADIUS + 10)}px`);
    // Height from the bottom edge to the joystick's top (upright phone: ritim / chain sit on it).
    root.setProperty('--touch-joy-h', `${Math.round(this.canvasHeight - (this.joystickBaseY - JOYSTICK_OUTER_RADIUS))}px`);
    // [camera-safe] The camera keeps the local hero (and the party fit) above
    // the controls: the joystick's right edge and top, the arc's left edge and top.
    const arcTop = Math.min(
      this.attackBtnY - ATTACK_BTN_RADIUS,
      this.dodgeBtnY - DODGE_BTN_RADIUS,
      this.skillBtnY - SKILL_BTN_RADIUS,
      this.skill2BtnY - SKILL2_BTN_RADIUS,
      this.ultimateBtnY - ULTIMATE_BTN_RADIUS,
      this.interactBtnY - INTERACT_BTN_RADIUS,
    );
    // Height from the bottom edge to the arc's top: upright the card strip stands on it (BuildPick).
    root.setProperty('--touch-arc-h', `${Math.round(this.canvasHeight - arcTop)}px`);
    writeHudTouch(
      this.canvasWidth, this.canvasHeight,
      this.joystickBaseX + JOYSTICK_OUTER_RADIUS + 10, this.joystickBaseY - JOYSTICK_OUTER_RADIUS - 8,
      left - 10, arcTop - 8,
    );
  }

  /** The controls are gone (game left): the camera stops keeping room for them. */
  private unpublishArc(): void {
    writeHudTouch(0, 0, 0, 0, 0, 0);
  }

  private resetState(): void {
    this.state.joystickId = null;
    this.state.joystickOrigin = null;
    this.state.joystickThumb = null;
    this.state.attackId = null;
    this.state.skillId = null;
    this.state.interactId = null;
    this.rawDx = 0;
    this.rawDy = 0;
    this.smoothDx = 0;
    this.smoothDy = 0;
    this.attackPressed = false;
    this.skillPressed = false;
    this.interactPressed = false;
    this.pinchTouchIds = [];
    this.pinchStartDist = 0;
  }
}

/** "#rrggbb" → "rgba(r,g,b,a)" — only when the class changes, never per frame. */
function withAlpha(hex: string, a: number): string {
  const n = parseInt(hex.slice(1, 7), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
