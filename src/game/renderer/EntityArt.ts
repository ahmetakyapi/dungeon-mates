// Painted monsters and bosses from image files (public/art/tokens/mon_<type>.webp,
// credits in public/art/CREDITS.md). Heroes stay hand-animated sprites.
//
// A still illustration has no walk cycle, so motion is acted out — a hop while
// moving, a lean and lunge on attack, a breath at rest, a white flash on hit.
// A type without a file falls back to its procedural sprite.
import type { MonsterType } from '../../../shared/types';
import { MONSTER_STATS } from '../../../shared/types';

type Token = {
  body: HTMLCanvasElement | null; flash: HTMLCanvasElement | null; ready: boolean; aspect: number;
  /** Outline padding as a fraction of the painting's width / height (the baked canvas is larger). */
  padX: number; padY: number;
  /** Solid-colour silhouettes (status tints, wind-up glow, elite aura), baked on first use. */
  tints: Map<string, HTMLCanvasElement>;
  /**
   * Pre-halved copies of body / flash ([0] = full size). A 320 px painting
   * drawn ~60-90 device px tall in one bilinear step aliased into blocks;
   * drawing from the level just above the target size keeps it clean.
   */
  bodyMips: HTMLCanvasElement[];
  flashMips: HTMLCanvasElement[];
  /** Light silhouette ring outside the dark outline (bosses), baked on first use; `ringPad` = extra px per side. */
  ring: HTMLCanvasElement | null;
  ringPad: number;
};

/** Device px per logical px of the frame the art is drawn into (renderer: renderScale x zoom). */
let artDensity = 3;
/** The renderer tells the art how dense the frame is, once per frame. */
export function setArtDensity(d: number): void {
  artDensity = d > 0 ? d : 3;
}

function buildMips(src: HTMLCanvasElement): HTMLCanvasElement[] {
  const out: HTMLCanvasElement[] = [src];
  let cur = src;
  while (cur.height > 56 && out.length < 4) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(cur.width / 2));
    c.height = Math.max(1, Math.round(cur.height / 2));
    const g = c.getContext('2d');
    if (!g) break;
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(cur, 0, 0, c.width, c.height);
    out.push(c);
    cur = c;
  }
  return out;
}

/** The smallest level still at least as tall as `devH` device px. */
function pickMip(levels: HTMLCanvasElement[], devH: number): HTMLCanvasElement {
  let best = levels[0];
  for (let i = 1; i < levels.length; i++) {
    if (levels[i].height >= devH) best = levels[i];
    else break;
  }
  return best;
}

const tokens = new Map<string, Token>();
let enabled = false;
let started = false;

/** Dark rim drawn round every painting so it reads on the dark floors. */
const OUTLINE_COLOR = 'rgba(10,7,6,0.92)';
/**
 * Contrast lift: the paintings are soft and several (rats, wraiths) sit close to the floor tone.
 * [world-visual] A little brighter and more saturated than the source, so the painted
 * monsters sit in the same world as the bright vector heroes.
 */
const ART_FILTER = 'brightness(1.1) contrast(1.12) saturate(1.24)';
/** Baked rim light on the upper-left edge (the heroes' key light comes from there too). */
const RIM_COLOR = '#ffe8c8';
const RIM_ALPHA = 0.42;
/** Boss readability ring: parchment-light, outside the dark outline. */
const RING_COLOR = '#f6e7c8';
/** Outer band of the boss ring: dark, so the light band reads on bright ground and effects. */
const RING_DARK = '#140b08';
const OUTLINE_DIRS = 12;

/**
 * Bake the painting for the game: a padded canvas with a thin dark outline
 * behind the figure and a small contrast lift. The white sticker rim of the
 * source files is removed offline (scripts/defringe-tokens.py).
 *
 * The paintings end in a curved cut where the artist clipped them to a badge.
 * The lowest stretch fades out on a curve (deeper in the middle, where the cut
 * is) so the figure sinks into its ground shadow instead of ending on an edge.
 */
function bakeBody(img: HTMLImageElement, pad: number): HTMLCanvasElement | null {
  const iw = img.naturalWidth;
  const ih = img.naturalHeight;
  const c = document.createElement('canvas');
  c.width = iw + pad * 2;
  c.height = ih + pad * 2;
  const g = c.getContext('2d');
  if (!g) return null;
  // Silhouette in the outline colour, stamped round a circle.
  const sil = document.createElement('canvas');
  sil.width = iw;
  sil.height = ih;
  const sg = sil.getContext('2d');
  if (sg) {
    sg.drawImage(img, 0, 0);
    sg.globalCompositeOperation = 'source-in';
    sg.fillStyle = OUTLINE_COLOR;
    sg.fillRect(0, 0, iw, ih);
    const r = Math.max(1, pad - 1);
    for (let i = 0; i < OUTLINE_DIRS; i++) {
      const a = (i / OUTLINE_DIRS) * Math.PI * 2;
      g.drawImage(sil, pad + Math.cos(a) * r, pad + Math.sin(a) * r);
    }
  }
  if ('filter' in g) g.filter = ART_FILTER;
  g.drawImage(img, pad, pad);
  if ('filter' in g) g.filter = 'none';
  // [world-visual] Rim light: the silhouette minus itself shifted down-right leaves a
  // thin band on the upper-left edge, laid over the body in a warm light colour.
  // Baked once: costs nothing per frame.
  const rim = document.createElement('canvas');
  rim.width = iw;
  rim.height = ih;
  const rg = rim.getContext('2d');
  if (rg) {
    const d = Math.max(1, Math.round(ih * 0.016));
    rg.drawImage(img, 0, 0);
    rg.globalCompositeOperation = 'source-in';
    rg.fillStyle = RIM_COLOR;
    rg.fillRect(0, 0, iw, ih);
    rg.globalCompositeOperation = 'destination-out';
    rg.drawImage(img, d, d);
    g.globalCompositeOperation = 'source-atop';
    g.globalAlpha = RIM_ALPHA;
    g.drawImage(rim, pad, pad);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }
  // Curved bottom fade: an ellipse of erasing, strongest at the centre bottom.
  g.globalCompositeOperation = 'destination-out';
  const fadeTop = pad + ih * 0.74;
  const fade = g.createLinearGradient(0, fadeTop, 0, c.height);
  fade.addColorStop(0, 'rgba(0,0,0,0)');
  fade.addColorStop(0.55, 'rgba(0,0,0,0.45)');
  fade.addColorStop(1, 'rgba(0,0,0,0.96)');
  g.fillStyle = fade;
  g.fillRect(0, fadeTop, c.width, c.height - fadeTop);
  g.globalCompositeOperation = 'source-over';
  return c;
}

function bakeFlash(body: HTMLCanvasElement): HTMLCanvasElement | null {
  const c = document.createElement('canvas');
  c.width = body.width;
  c.height = body.height;
  const g = c.getContext('2d');
  if (!g) return null;
  g.drawImage(body, 0, 0);
  g.globalCompositeOperation = 'source-atop';
  // Near-pure white: the hit flash has to read against every palette, the
  // bright ones included. A warm cast keeps it from looking like a cut-out.
  g.fillStyle = '#fffaf2';
  g.globalAlpha = 0.95;
  g.fillRect(0, 0, c.width, c.height);
  return c;
}

function load(key: string): void {
  const img = new Image();
  const token: Token = { body: null, flash: null, ready: false, aspect: 1, padX: 0, padY: 0, tints: new Map(), bodyMips: [], flashMips: [], ring: null, ringPad: 0 };
  tokens.set(key, token);
  img.onload = () => {
    const iw = Math.max(1, img.naturalWidth);
    const ih = Math.max(1, img.naturalHeight);
    token.aspect = iw / ih;
    const pad = Math.round(ih * 0.02) + 1;
    token.padX = pad / iw;
    token.padY = pad / ih;
    token.body = bakeBody(img, pad);
    token.flash = token.body ? bakeFlash(token.body) : null;
    token.bodyMips = token.body ? buildMips(token.body) : [];
    token.flashMips = token.flash ? buildMips(token.flash) : [];
    token.ready = token.body !== null;
  };
  img.src = `/art/tokens/${key}.webp`;
}

/** Start loading the illustrated monsters. Safe to call more than once. */
export function initEntityArt(): void {
  if (started || typeof window === 'undefined') return;
  started = true;
  enabled = true;
  for (const type in MONSTER_STATS) load(`mon_${type}`);
}

/**
 * Draw an illustrated character standing on (cx, footY), `height` logical
 * pixels tall. Returns false when there is no image for it (yet).
 */
export function drawEntityArt(
  ctx: CanvasRenderingContext2D, key: string, cx: number, footY: number, height: number,
  frame: number, moving: boolean, attacking: boolean, flash: boolean, faceLeft: boolean, seed: number,
): boolean {
  if (!enabled) return false;
  const token = tokens.get(key);
  if (!token || !token.ready || !token.body) return false;
  const devH = height * (1 + 2 * token.padY) * artDensity;
  const src = flash && token.flashMips.length ? pickMip(token.flashMips, devH) : pickMip(token.bodyMips, devH);

  const t = frame + seed;
  const hop = moving ? Math.abs(Math.sin(t * 0.9)) * height * 0.07 : 0;
  const breath = moving ? 0 : Math.sin(t * 0.25) * 0.02;
  const sx = 1 - breath + (attacking ? 0.06 : 0);
  const sy = 1 + breath - (attacking ? 0.05 : 0);
  const lean = (attacking ? 0.16 : moving ? Math.sin(t * 0.9) * 0.05 : 0) * (faceLeft ? -1 : 1);
  const lunge = attacking ? height * 0.12 * (faceLeft ? -1 : 1) : 0;

  const h = height;
  const w = h * token.aspect;
  const bw = w * (1 + 2 * token.padX);
  const bh = h * (1 + 2 * token.padY);
  const smooth = ctx.imageSmoothingEnabled;
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.translate(cx + lunge, footY - hop);
  ctx.rotate(lean);
  ctx.scale((faceLeft ? -1 : 1) * sx, sy);
  ctx.drawImage(src, -bw / 2, -h - h * token.padY, bw, bh);
  ctx.restore();
  ctx.imageSmoothingEnabled = smooth;
  return true;
}

const ART_KEYS = new Map<string, string>();
export function monsterArtKey(type: MonsterType): string {
  // Cached: this is called per monster per frame and must not build a string.
  let k = ART_KEYS.get(type);
  if (k === undefined) { k = `mon_${type}`; ART_KEYS.set(type, k); }
  return k;
}

function tintOf(token: Token, color: string): HTMLCanvasElement | null {
  let c = token.tints.get(color);
  if (c) return c;
  if (!token.body) return null;
  c = document.createElement('canvas');
  c.width = token.body.width;
  c.height = token.body.height;
  const g = c.getContext('2d');
  if (!g) return null;
  g.drawImage(token.body, 0, 0);
  g.globalCompositeOperation = 'source-atop';
  g.fillStyle = color;
  g.fillRect(0, 0, c.width, c.height);
  token.tints.set(color, c);
  return c;
}

/**
 * Motion families. A painting has no frames, so each family acts its body out
 * differently: slimes hop and jiggle, skeletons step in jerky poses and rattle,
 * fliers hover, bob and bank, spirits drift with a trailing top, heavies stomp
 * (the renderer adds dust and weight on each footfall), casters hover and
 * pulse, quadrupeds lope with a pitching gallop, bipeds hop-walk.
 */
export const FAM_BIPED = 0;
export const FAM_SLIME = 1;
export const FAM_SKELETAL = 2;
export const FAM_FLYER = 3;
export const FAM_GHOST = 4;
export const FAM_HEAVY = 5;
export const FAM_CASTER = 6;
export const FAM_QUAD = 7;

/** Death styles (CombatFx): shards, tip over, splat, fall from the air, rise as light. */
export const DEATH_SHATTER = 0;
export const DEATH_CRUMPLE = 1;
export const DEATH_SPLAT = 2;
export const DEATH_DROP = 3;
export const DEATH_DISSOLVE = 4;

const FAMILY: Record<MonsterType, number> = {
  skeleton: FAM_SKELETAL, slime: FAM_SLIME, bat: FAM_FLYER, goblin: FAM_BIPED, rat: FAM_QUAD,
  spider: FAM_QUAD, wraith: FAM_GHOST, mushroom: FAM_SLIME, gargoyle: FAM_FLYER, dark_knight: FAM_HEAVY,
  phantom: FAM_GHOST, lava_slime: FAM_SLIME, bomber: FAM_BIPED, bone_mage: FAM_CASTER, shield_bearer: FAM_HEAVY,
  frost_spirit: FAM_GHOST, fire_imp: FAM_FLYER,
  plague_zombie: FAM_SKELETAL, ghoul: FAM_SKELETAL, cursed_skull: FAM_FLYER, mimic: FAM_SLIME,
  minotaur: FAM_HEAVY, deep_ranger: FAM_BIPED, naga: FAM_CASTER, cultist: FAM_CASTER,
  evoker: FAM_CASTER, void_leech: FAM_GHOST, chaos_spawn: FAM_SLIME, chaos_mite: FAM_QUAD,
  grave_hound: FAM_QUAD, dark_nun: FAM_CASTER, chain_jailer: FAM_HEAVY, goblin_bombardier: FAM_BIPED,
  deep_spawner: FAM_SLIME, rift_assassin: FAM_BIPED, crystal_golem: FAM_HEAVY, heresiarch: FAM_CASTER,
  ember_elemental: FAM_CASTER, star_wisp: FAM_GHOST, throne_guard: FAM_HEAVY,
  boss_goblin_king: FAM_HEAVY, boss_hag: FAM_CASTER, boss_spriggan: FAM_CASTER, boss_cinder_dragon: FAM_HEAVY,
  boss_spider_queen: FAM_QUAD, boss_demon: FAM_HEAVY, boss_forge_guardian: FAM_HEAVY,
  boss_stone_warden: FAM_HEAVY, boss_flame_knight: FAM_HEAVY,
};

/** Family default death, with the types whose material says otherwise. */
const FAMILY_DEATH: readonly number[] = [
  DEATH_CRUMPLE, DEATH_SPLAT, DEATH_SHATTER, DEATH_DROP, DEATH_DISSOLVE, DEATH_CRUMPLE, DEATH_DISSOLVE, DEATH_CRUMPLE,
];
const DEATH_OVERRIDE: Partial<Record<MonsterType, number>> = {
  gargoyle: DEATH_SHATTER, cursed_skull: DEATH_SHATTER, crystal_golem: DEATH_SHATTER, mimic: DEATH_CRUMPLE,
  plague_zombie: DEATH_CRUMPLE, mushroom: DEATH_CRUMPLE, ember_elemental: DEATH_DISSOLVE, bomber: DEATH_SHATTER,
  shield_bearer: DEATH_CRUMPLE, naga: DEATH_CRUMPLE,
};

/** Gait speed (rad/s at the monster's own top speed) per family. */
const FAMILY_FREQ: readonly number[] = [7.2, 4.6, 6.4, 9, 2.4, 4.2, 2.2, 10.5];

export function motionFamily(type: MonsterType): number {
  return FAMILY[type] ?? FAM_BIPED;
}

export function deathStyle(type: MonsterType): number {
  if (type.startsWith('boss_')) return DEATH_SHATTER;
  return DEATH_OVERRIDE[type] ?? FAMILY_DEATH[motionFamily(type)];
}

/**
 * Everything the game screen knows about a painted monster this frame. The
 * renderer fills one shared instance and hands it over via
 * `SpriteRenderer.setMonsterPose`; with no pose the plain stop-motion
 * behaviour above is used (landing page, previews).
 *
 * Time is continuous seconds, not the 8 fps sprite clock, so the hop and the
 * breath move smoothly at any frame rate.
 */
export type ArtPose = {
  time: number;
  /** Motion family (FAM_*). */
  fam: number;
  /** Ground speed relative to the type's top speed (0..~1.5): gait rate. */
  speed: number;
  /** -0.2..1 from the moment of a hit: squash, then a small stretch back ([hit-pop]). */
  hit: number;
  /** Horizontal direction of the last blow (-1..1): the top whips that way. */
  hitDX: number;
  /** 0..1 white-flash strength (full for the first beat of a hit). */
  flash: number;
  /** Extra offset in logical px (knockback recoil, hitstop jitter). */
  offX: number;
  offY: number;
  /** Extra rotation in radians (recoil tilt, stagger wobble). */
  rot: number;
  /** 0..1 wind-up: lean back, coil, glow. */
  windup: number;
  /** 0..1, decays from the strike: lunge forward and stretch. */
  strike: number;
  /** 0..1 left of the recovery phase: follow-through settling back. */
  recover: number;
  /** -1..1 knockback slide (sign = horizontal push direction). */
  knock: number;
  /** 0..1, decays from a facing change: turn through the narrow profile. */
  flip: number;
  /** 0..1 spawn-in progress, 1 = fully there. */
  spawn: number;
  /** Overall opacity (phasing, dying). */
  alpha: number;
  /** Casting a channel (prayer, summon): pulse harder. */
  casting: number;
  /** Boss open window: 0 none, 1 exhausted (sags, pants), 2 poise broken (reels). */
  exposed: number;
  /** Wind-up glow colour. */
  glow: string;
  burn: number;
  freeze: number;
  poison: number;
  enrage: number;
  /** Elite aura colour and strength (0 = none). */
  aura: string;
  auraAlpha: number;
  /**
   * [boss-pose] 0..1 casting crouch: the wind-up shape without the red glow
   * (a boss arming ground dangers, read from the danger list, not attackPhase).
   */
  cast: number;
  /** [boss-pose] 0..1 rear-up of a phase change (roar beat): rises, holds, comes down. */
  rear: number;
  /** [boss-pose] Idle breathing strength: 0 the family default, 1 a boss's heave, ~0.5 a big monster. */
  breath: number;
  /** Out: how high the body floats / hops this frame (logical px), for the shadow. */
  outLift: number;
  /** Out: footfall counter (whole strides); the renderer puts dust on heavy steps. */
  outStep: number;
};

export const ART_POSE: ArtPose = {
  time: 0, fam: FAM_BIPED, speed: 1, hit: 0, hitDX: 0, flash: 0, offX: 0, offY: 0, rot: 0, windup: 0, strike: 0,
  recover: 0, knock: 0, flip: 0, spawn: 1, alpha: 1, casting: 0, exposed: 0, cast: 0, rear: 0, breath: 0,
  glow: '#ff5a3c', burn: 0, freeze: 0, poison: 0, enrage: 0, aura: '#fbbf24', auraAlpha: 0, outLift: 0, outStep: 0,
};

/** Reset the shared pose to neutral; the renderer then sets what applies. */
export function resetArtPose(time: number): ArtPose {
  const p = ART_POSE;
  p.time = time; p.fam = FAM_BIPED; p.speed = 1; p.hit = 0; p.hitDX = 0; p.flash = 0; p.offX = 0; p.offY = 0; p.rot = 0;
  p.windup = 0; p.strike = 0; p.recover = 0; p.knock = 0; p.cast = 0; p.rear = 0; p.breath = 0;
  p.flip = 0; p.spawn = 1; p.alpha = 1; p.casting = 0; p.exposed = 0; p.burn = 0; p.freeze = 0; p.poison = 0; p.enrage = 0;
  p.auraAlpha = 0; p.outLift = 0; p.outStep = 0;
  return p;
}

const TINT_BURN = '#ff7a1a';
/** [status-tint] Body height (px) up to which status tints are full strength; taller bodies scale down to the floor. */
const STATUS_TINT_REF_H = 48;
const STATUS_TINT_MIN = 0.45;
/** [hit-pop] Hit flash: additive strength, and the opaque white laid on only above 0.6 (× (flash − 0.6)). */
const FLASH_ADD = 0.75;
const FLASH_OVER = 1.2;
const TINT_FREEZE = '#a5e4ff';
const TINT_FREEZE_HUE = '#3aa8ff';
const TINT_POISON = '#9b7bff';
const TINT_ENRAGE = '#ff3b3b';
const TINT_EXPOSED = '#fde68a';
const TINT_BROKEN = '#fdba74';

function backOut(t: number): number {
  const c = 1.9;
  const u = t - 1;
  return 1 + (c + 1) * u * u * u + c * u * u;
}

/**
 * The solved transform of the last `solveArtPose` call. One shared record:
 * the renderer solves, draws the shadow from `lift`, then draws the body.
 */
const S = {
  token: null as Token | null, ok: false,
  x: 0, y: 0, sx: 1, sy: 1, rot: 0, dir: 1, bend: 0, alpha: 1, h: 0,
  bx: 0, by: 0, bw: 0, bh: 0, wu: 0,
  /** [limbs] Side displacement (front = facing side, back): vertical and horizontal, local px; limb = mesh on. */
  limb: false, fy: 0, by2: 0, fx: 0, bx2: 0,
};

/** Horizontal bands for the body-bend illusion: top edge (fraction of the baked height) and sway weight. */
const BAND_TOP: readonly number[] = [0, 0.3, 0.52, 0.74];
const BAND_W: readonly number[] = [1, 0.62, 0.3, 0];
/** Below this bend (logical px) the painting is drawn whole. */
const BEND_MIN = 0.22;

/**
 * [limbs] A painting is one picture, but its sides hold the arms, wings, legs
 * and tails. The body is drawn as LIMB_COLS vertical slices, each with its own
 * affine map so the slice edges meet exactly (a piecewise-linear mesh, no seam):
 * the middle stays put, the sides swing — arms in step, wings flap, the front
 * arm draws back and reaches on an attack. Only bodies big enough on screen and
 * at most LIMB_BUDGET a frame (`clearDeferred` starts the frame); the rest are drawn whole as before.
 */
const LIMB_COLS = 8;
const LIMB_MIN_DEV_H = 34;
const LIMB_BUDGET = 28;
/** Below this displacement (local px) the mesh is skipped. */
const LIMB_MIN = 0.25;
let limbUsed = 0;
let limbCap = LIMB_BUDGET;

/** Weight of the side displacement at u (-1 back edge … 1 front edge): 0 in the middle. */
function limbW(u: number): number {
  const a = u < 0 ? -u : u;
  if (a <= 0.18) return 0;
  if (a >= 1) return 1;
  const k = (a - 0.18) / 0.82;
  return k * k * (3 - 2 * k);
}

/**
 * Work out the posed transform of a painted monster standing on (cx, footY),
 * `height` logical px tall. Returns false when there is no image (yet). Sets
 * `P.outLift` / `P.outStep`. Draw with `drawSolvedArt`.
 */
export function solveArtPose(
  key: string, cx: number, footY: number, height: number,
  moving: boolean, attacking: boolean, faceLeft: boolean, seed: number, P: ArtPose,
): boolean {
  S.ok = false;
  if (!enabled) return false;
  const token = tokens.get(key);
  if (!token || !token.ready || !token.body) return false;

  let dir = faceLeft ? -1 : 1;
  const t = P.time + seed * 0.125;
  const h = height;
  const w = h * token.aspect;
  const fam = P.fam;
  const f = FAMILY_FREQ[fam] * (0.75 + 0.45 * Math.min(1.5, P.speed));

  let hop = 0;   // feet off the ground (shadow shrinks)
  let lift = 0;  // hovering (shadow shrinks, softer)
  let sx = 1;
  let sy = 1;
  let rot = 0;
  let ox = 0;
  let bend = 0;
  let step = 0;

  // --- Locomotion and idle, per family ---
  switch (fam) {
    case FAM_SLIME: {
      if (moving) {
        // Compress, spring up, stretch in the air, splat on landing.
        const cyc = (t * f) / (Math.PI * 2);
        const u = cyc - Math.floor(cyc);
        step = Math.floor(cyc);
        if (u < 0.3) {
          const k = Math.sin((u / 0.3) * Math.PI);
          sx += 0.17 * k; sy -= 0.17 * k;
        } else {
          const a = Math.sin(((u - 0.3) / 0.7) * Math.PI);
          hop = a * h * 0.13;
          sy += 0.08 * a; sx -= 0.05 * a;
          bend = -dir * h * 0.045 * a;
        }
      } else {
        const j = Math.sin(t * 5.5) * 0.035 + Math.sin(t * 9.1) * 0.012;
        sx += j; sy -= j;
        bend = Math.sin(t * 3.1) * h * 0.022;
      }
      break;
    }
    case FAM_SKELETAL: {
      if (moving) {
        // Four held poses per stride: the gait clicks instead of flowing.
        const q = Math.floor((t * f * 2) / Math.PI);
        step = q >> 1;
        const odd = q & 1;
        rot += (odd ? 0.075 : -0.06) * dir;
        hop = odd ? h * 0.035 : 0;
        bend = (odd ? 1 : -1) * h * 0.022 * dir;
        ox += Math.sin(t * 61 + seed) * 0.35;
        sy += odd ? 0.02 : -0.03;
      } else {
        const b = Math.sin(t * 1.6) * 0.015;
        sx -= b; sy += b;
        // Now and then a rattle: bones settle with a shiver.
        const c = t * 0.43;
        const tw = c - Math.floor(c);
        if (tw < 0.09) {
          ox += Math.sin(t * 80) * 0.7;
          rot += Math.sin(t * 47) * 0.035;
        }
      }
      break;
    }
    case FAM_FLYER: {
      lift = h * 0.15 + Math.sin(t * f * 0.45) * h * 0.045;
      const flap = Math.sin(t * f * 1.6);
      sy += flap * 0.05; sx -= flap * 0.03;
      rot += moving ? dir * 0.14 : Math.sin(t * 1.3) * 0.05;
      bend = Math.sin(t * f * 1.6 + 1) * h * 0.015 + (moving ? -dir * h * 0.02 : 0);
      step = Math.floor((t * f * 0.45) / Math.PI);
      break;
    }
    case FAM_GHOST: {
      lift = h * 0.08 + Math.sin(t * 1.6) * h * 0.04;
      rot += Math.sin(t * 1.1) * 0.05 + (moving ? dir * 0.08 : 0);
      bend = moving ? -dir * h * 0.06 + Math.sin(t * 3) * h * 0.012 : Math.sin(t * 1.4) * h * 0.03;
      sx += Math.sin(t * 2.2) * 0.02;
      sy -= Math.sin(t * 2.2) * 0.012;
      break;
    }
    case FAM_HEAVY: {
      if (moving) {
        const ph = Math.sin(t * f);
        step = Math.floor((t * f) / Math.PI);
        hop = Math.abs(ph) * h * 0.028;
        // Each footfall lands: the body drops into it.
        const g = 1 - Math.abs(ph);
        const g4 = g * g * g * g;
        sy -= 0.065 * g4; sx += 0.05 * g4;
        rot += ph * 0.06;
        bend = ph * h * 0.016;
      } else {
        // Slow, heavy breathing: shoulders heave.
        const b = Math.sin(t * 1.3);
        sy += b * 0.025; sx -= b * 0.012;
        bend = Math.sin(t * 1.3 + 0.8) * h * 0.008;
      }
      break;
    }
    case FAM_CASTER: {
      lift = h * 0.03 + Math.sin(t * 1.8) * h * 0.025;
      if (moving) {
        rot += dir * 0.06;
        bend = -dir * h * 0.03 + Math.sin(t * 2.6) * h * 0.01;
      } else {
        bend = Math.sin(t * 1.5) * h * 0.016;
      }
      const pulse = P.casting > 0 ? Math.sin(t * 9) * 0.05 + 0.03 : Math.sin(t * 2.4) * 0.018;
      sx += pulse; sy += pulse;
      break;
    }
    case FAM_QUAD: {
      if (moving) {
        const ph = t * f;
        step = Math.floor(ph / Math.PI);
        rot += Math.sin(ph) * 0.09 * dir;
        hop = Math.max(0, Math.sin(ph)) * h * 0.06;
        const c = Math.cos(ph);
        sx += c * 0.05; sy -= c * 0.03;
        bend = Math.sin(ph + 1) * h * 0.02 * dir;
      } else {
        const b = Math.sin(t * 6) * 0.014;
        sx -= b; sy += b;
      }
      break;
    }
    default: {
      if (moving) {
        const ph = Math.sin(t * f);
        step = Math.floor((t * f) / Math.PI);
        hop = Math.abs(ph) * h * 0.07;
        const ground = 1 - Math.abs(ph);
        sx += ground * ground * 0.07 - Math.abs(ph) * 0.02;
        sy += Math.abs(ph) * 0.04 - ground * ground * 0.07;
        rot += ph * 0.05 * dir;
        bend = dir * h * 0.018;
      } else {
        const b = Math.sin(t * 2) * 0.022;
        sx -= b; sy += b;
      }
      break;
    }
  }

  // --- [boss-pose] Idle breathing: a big body heaves, shoulders lift and settle ---
  if (P.breath > 0 && !moving) {
    const b = Math.sin(t * 1.7);
    sy += b * 0.034 * P.breath;
    sx -= b * 0.016 * P.breath;
    bend += Math.sin(t * 1.7 + 0.7) * h * 0.014 * P.breath;
  }

  // --- [boss-pose] Phase change: rear up and tall, lean back, then come down ---
  if (P.rear > 0) {
    const r = P.rear * P.rear * (3 - 2 * P.rear);
    sy += 0.13 * r; sx -= 0.07 * r;
    hop += h * 0.07 * r;
    rot -= 0.09 * r * dir;
    bend -= dir * h * 0.05 * r;
    if (P.rear > 0.85) ox += Math.sin(P.time * 55) * 0.8; // the roar shakes it
  }

  // --- Boss open window: exhaustion sags and pants, a broken guard reels ---
  if (P.exposed > 0) {
    const broken = P.exposed >= 2;
    const k = broken ? 1 : 0.6;
    sy -= 0.08 * k; sx += 0.05 * k;
    rot += Math.sin(P.time * (broken ? 4.5 : 3.2)) * 0.11 * k;
    bend += Math.sin(P.time * 4.5 + 1) * h * 0.04 * k;
    const pant = Math.sin(P.time * 7) * 0.015;
    sy += pant; sx -= pant;
    if (broken) ox += Math.sin(P.time * 23) * 0.5;
  }

  // --- Attack: anticipation → strike → follow-through, shaped per family ---
  // [boss-pose] A cast crouch takes the wind-up shape; only a real wind-up glows (S.wu below).
  const wu = P.windup > P.cast ? P.windup : P.cast;
  const st = P.strike;
  if (wu > 0) {
    const e = wu * wu * (3 - 2 * wu);
    switch (fam) {
      case FAM_SLIME:
        sx += 0.2 * e; sy -= 0.24 * e; ox -= h * 0.03 * e * dir;
        break;
      case FAM_HEAVY:
        // Rear up and back: the weight is lifted before it comes down.
        sy += 0.08 * e; sx -= 0.04 * e; rot -= 0.15 * e * dir; hop += h * 0.035 * e; ox -= h * 0.04 * e * dir;
        bend -= dir * h * 0.05 * e;
        break;
      case FAM_FLYER:
        lift += h * 0.09 * e; rot -= 0.26 * e * dir; ox -= h * 0.05 * e * dir;
        break;
      case FAM_QUAD:
        sy -= 0.15 * e; sx += 0.1 * e; rot -= 0.1 * e * dir; ox -= h * 0.08 * e * dir;
        bend -= dir * h * 0.03 * e;
        break;
      case FAM_CASTER:
      case FAM_GHOST:
        lift += h * 0.05 * e; sx += 0.06 * e; sy += 0.07 * e; rot -= 0.08 * e * dir;
        bend -= dir * h * 0.025 * e;
        break;
      default:
        rot -= 0.2 * e * dir; ox -= h * 0.06 * e * dir; sx += 0.09 * e; sy -= 0.1 * e;
        bend -= dir * h * 0.035 * e;
        break;
    }
    // The last stretch trembles: "it is coming now". Skeletons click instead.
    if (wu > 0.75) ox += fam === FAM_SKELETAL ? (Math.floor(P.time * 30) & 1 ? 0.7 : -0.7) : Math.sin(P.time * 70) * 0.6;
  }
  if (st > 0) {
    const arc = Math.sin(st * Math.PI);
    switch (fam) {
      case FAM_SLIME:
        hop += arc * h * 0.16; ox += h * 0.2 * st * dir; sy += 0.12 * st; sx -= 0.06 * st;
        bend += dir * h * 0.05 * st;
        break;
      case FAM_HEAVY:
        // Slam: down and through.
        sy -= 0.17 * st; sx += 0.17 * st; rot += 0.16 * st * dir; ox += h * 0.09 * st * dir;
        bend += dir * h * 0.06 * st;
        break;
      case FAM_FLYER:
        lift -= h * 0.13 * st; ox += h * 0.22 * st * dir; rot += 0.3 * st * dir;
        break;
      case FAM_QUAD:
        ox += h * 0.24 * st * dir; hop += arc * h * 0.1; sx += 0.14 * st; sy -= 0.06 * st;
        bend += dir * h * 0.05 * st;
        break;
      case FAM_CASTER:
      case FAM_GHOST:
        // The spell leaves: a recoil back and a flare.
        ox -= h * 0.06 * st * dir; sx += 0.1 * st; sy -= 0.04 * st; rot += 0.06 * st * dir;
        break;
      default:
        rot += 0.2 * st * dir; ox += h * 0.16 * st * dir; sx += 0.12 * st; sy -= 0.08 * st;
        bend += dir * h * 0.05 * st;
        break;
    }
  }
  if (P.recover > 0) {
    // Follow-through: overextended, then settling back into the stance.
    const rc = P.recover * P.recover;
    const reach = fam === FAM_CASTER || fam === FAM_GHOST ? -0.02 : fam === FAM_HEAVY ? 0.07 : 0.05;
    ox += h * reach * rc * dir;
    rot += 0.08 * rc * dir;
    sy -= 0.03 * rc;
    bend += dir * h * 0.025 * rc;
  } else if (attacking && wu <= 0 && st <= 0) {
    rot += 0.06 * dir;
    ox += h * 0.04 * dir;
  }

  // --- Hit: squash, the top whips with the blow; knockback slide leans in ---
  // [hit-pop] Negative = the stretch back after the squash (GameRenderer's hitSquash spring).
  const hit = P.hit;
  if (hit !== 0) {
    sx += 0.2 * hit;
    sy -= 0.18 * hit;
    bend += P.hitDX * hit * h * 0.08;
  }
  if (P.knock !== 0) {
    bend += P.knock * h * 0.05;
    sx += Math.abs(P.knock) * 0.06;
    sy -= Math.abs(P.knock) * 0.04;
  }

  // --- Turning round: narrow to the profile, swap, widen out, with a tiny hop ---
  if (P.flip > 0) {
    const k = Math.abs(2 * P.flip - 1);
    if (P.flip > 0.5) dir = -dir;
    sx *= 0.12 + 0.88 * k;
    hop += Math.sin(P.flip * Math.PI) * h * 0.025;
  }

  // Spawn-in: grow out of the floor with an overshoot.
  let alpha = P.alpha;
  if (P.spawn < 1) {
    const k = Math.max(0, P.spawn);
    const g = backOut(k);
    sy *= Math.max(0.01, g);
    sx *= Math.max(0.01, 0.6 + 0.4 * g);
    alpha *= Math.min(1, k * 2.5);
  }

  if (lift < 0) lift = 0;
  P.outLift = hop + lift;
  P.outStep = step;

  // --- [limbs] Sides move on their own: gait, idle, attack, hit ---
  let fy = 0, by = 0, fxx = 0, bxx = 0;
  const g = t * f;
  switch (fam) {
    case FAM_SLIME: {
      // The jelly sloshes: sides lag the bounce, opposite each other.
      const a = moving ? h * 0.035 : h * 0.018;
      fy = Math.sin(t * 6.2) * a; by = Math.sin(t * 6.2 + Math.PI) * a;
      fxx = Math.sin(t * 6.2 + 1) * a * 0.4; bxx = -fxx;
      break;
    }
    case FAM_FLYER: {
      // Wings: a fast, symmetric beat, down-stroke harder than the up.
      const flap = Math.sin(g * 1.6);
      const beat = flap > 0 ? flap : flap * 0.6;
      fy = by = -beat * h * 0.085;
      fxx = Math.max(0, -flap) * h * 0.02; bxx = -fxx;
      break;
    }
    case FAM_GHOST: {
      // Trailing sleeves: slow waves, out of phase.
      fy = Math.sin(t * 2.3) * h * 0.035; by = Math.sin(t * 2.3 + 1.7) * h * 0.035;
      if (moving) { bxx = -h * 0.03; fxx = -h * 0.015; }
      break;
    }
    case FAM_CASTER: {
      // Arms lift as the spell gathers, sway at rest.
      const up = P.casting > 0 ? 0.6 + Math.sin(t * 9) * 0.15 : 0;
      fy = Math.sin(t * 1.9) * h * 0.014 - up * h * 0.05;
      by = Math.sin(t * 1.9 + 2) * h * 0.014 - up * h * 0.05;
      if (moving) { const sw = Math.sin(g) * h * 0.02; fy += sw; by -= sw; }
      break;
    }
    case FAM_SKELETAL: {
      if (moving) {
        // Clicked held poses, like the gait.
        const q = Math.floor((g * 2) / Math.PI) & 1;
        fy = (q ? -1 : 1) * h * 0.04; by = -fy;
        fxx = (q ? 1 : -1) * h * 0.02; bxx = fxx;
      } else {
        fy = Math.sin(t * 1.6) * h * 0.008; by = Math.sin(t * 1.6 + 1) * h * 0.008;
      }
      break;
    }
    case FAM_QUAD: {
      if (moving) {
        // Fore and hind legs reach and gather out of phase.
        fy = Math.sin(g) * h * 0.04; by = Math.sin(g + Math.PI) * h * 0.04;
        fxx = Math.cos(g) * h * 0.035; bxx = Math.cos(g + Math.PI) * h * 0.035;
      } else {
        fy = Math.sin(t * 2.2) * h * 0.008; by = -fy;
      }
      break;
    }
    case FAM_HEAVY: {
      if (moving) {
        const sw = Math.sin(g);
        fy = sw * h * 0.045; by = -fy;
        fxx = Math.cos(g) * h * 0.025; bxx = -fxx;
      } else {
        // Shoulders heave with the breath.
        fy = by = -Math.sin(t * 1.3) * h * 0.016;
      }
      break;
    }
    default: {
      if (moving) {
        // Arms swing against the stride.
        const sw = Math.sin(g);
        fy = sw * h * 0.04; by = -fy;
        fxx = Math.cos(g) * h * 0.03; bxx = -fxx;
      } else {
        fy = Math.sin(t * 2) * h * 0.01; by = Math.sin(t * 2 + 1.3) * h * 0.01;
      }
      break;
    }
  }
  if (P.breath > 0 && !moving) {
    const b = Math.sin(t * 1.7) * h * 0.012 * P.breath;
    fy -= b; by -= b;
  }
  if (wu > 0) {
    // Wind-up: the front side draws back and up, the back side braces.
    const e = wu * wu * (3 - 2 * wu);
    if (fam === FAM_FLYER) {
      fy -= h * 0.1 * e; by -= h * 0.1 * e;
    } else if (fam === FAM_CASTER || fam === FAM_GHOST) {
      fy -= h * 0.07 * e; by -= h * 0.05 * e; fxx += h * 0.02 * e;
    } else if (fam !== FAM_SLIME) {
      fy -= h * 0.07 * e; fxx -= h * 0.05 * e; by += h * 0.015 * e; bxx -= h * 0.01 * e;
    }
  }
  if (st > 0) {
    // Strike: the front side reaches through, the back side swings behind.
    if (fam === FAM_FLYER) {
      fy += h * 0.09 * st; by += h * 0.09 * st;
    } else if (fam === FAM_CASTER || fam === FAM_GHOST) {
      fxx += h * 0.08 * st; fy -= h * 0.02 * st;
    } else if (fam !== FAM_SLIME) {
      fxx += h * 0.11 * st; fy += h * 0.035 * st; bxx -= h * 0.03 * st; by -= h * 0.02 * st;
    } else {
      fxx += h * 0.05 * st; bxx -= h * 0.05 * st;
    }
  }
  if (hit > 0) {
    // The blow flings the limbs up and out.
    fy -= h * 0.04 * hit; by -= h * 0.04 * hit;
    fxx += h * 0.015 * hit; bxx -= h * 0.015 * hit;
  }
  // Exposed / broken guard: limbs hang.
  if (P.exposed > 0) { fy += h * 0.03; by += h * 0.03; }
  const big = h * (1 + 2 * token.padY) * artDensity * Math.max(sx, sy) >= LIMB_MIN_DEV_H;
  const any = Math.abs(fy) + Math.abs(by) + Math.abs(fxx) + Math.abs(bxx) > LIMB_MIN;
  // Bosses always (P.breath 1); the rest while the frame's budget lasts.
  S.limb = big && any && P.spawn >= 1 && (P.breath >= 1 || limbUsed < limbCap);
  if (S.limb) limbUsed++;
  S.fy = fy; S.by2 = by; S.fx = fxx; S.bx2 = bxx;

  S.token = token;
  S.ok = true;
  S.x = cx + ox + P.offX;
  S.y = footY - hop - lift + P.offY;
  S.sx = sx; S.sy = sy; S.rot = rot + P.rot; S.dir = dir;
  S.bend = bend; S.alpha = alpha; S.h = h; S.wu = P.windup;
  S.bw = w * (1 + 2 * token.padX);
  S.bh = h * (1 + 2 * token.padY);
  S.bx = -S.bw / 2;
  S.by = -h - h * token.padY;
  return true;
}

/** Draw `img` (body, flash or a tint — all the baked size) in bands offset by the bend. */
function drawBody(ctx: CanvasRenderingContext2D, img: HTMLCanvasElement): void {
  const bend = S.bend;
  if (S.limb) {
    drawMeshed(ctx, img, S.bx, S.by, S.bw, S.bh, bend, S.fy, S.by2, S.fx, S.bx2, S.sx, S.dir, S.bw / 2, S.by, S.bh);
    return;
  }
  if (bend < BEND_MIN && bend > -BEND_MIN) {
    ctx.drawImage(img, S.bx, S.by, S.bw, S.bh);
    return;
  }
  // Offsets are given on screen; undo the mirror and the width scale.
  const k = (bend * S.dir) / Math.max(0.2, S.sx);
  const iw = img.width;
  const ih = img.height;
  for (let i = 0; i < BAND_TOP.length; i++) {
    const t0 = BAND_TOP[i];
    const t1 = i + 1 < BAND_TOP.length ? BAND_TOP[i + 1] : 1;
    // Each band overlaps the next by a source pixel so no seam opens.
    const syp = t0 * ih;
    const shp = Math.min(ih - syp, (t1 - t0) * ih + 1);
    if (shp <= 0) continue;
    const dy = S.by + t0 * S.bh;
    const dh = (shp / ih) * S.bh;
    ctx.drawImage(img, 0, syp, iw, shp, S.bx + k * BAND_W[i], dy, S.bw, dh);
  }
}

/**
 * [limbs] Draw `img` into (x, y, w, h) as LIMB_COLS slices. Each slice maps by
 * an affine whose edges follow the displacement at the slice boundaries, so
 * neighbours meet exactly. The bend becomes one shear about the hips (top
 * leans most), like the bands. Transforms are undone by their inverses: no
 * save/restore, no allocation.
 */
function drawMeshed(
  ctx: CanvasRenderingContext2D, img: HTMLCanvasElement, x: number, y: number, w: number, h: number,
  bend: number, fy: number, by: number, fx: number, bx: number, sx: number, dir: number,
  bodyHalf: number, bodyTop: number, bodyH: number,
): void {
  // Bend: horizontal offset k at the body's top, fading to 0 at its feet.
  const k = (bend * dir) / Math.max(0.2, sx);
  const y0 = bodyTop + bodyH;
  const shear = bend < BEND_MIN && bend > -BEND_MIN ? 0 : -k / bodyH;
  const se = -shear * y0;
  if (shear !== 0) ctx.transform(1, 0, shear, 1, se, 0);
  const iw = img.width;
  const ih = img.height;
  const cw = w / LIMB_COLS;
  const scw = iw / LIMB_COLS;
  const cx = x + w / 2;
  const half = bodyHalf;
  for (let i = 0; i < LIMB_COLS; i++) {
    const xa = x + i * cw;
    const xb = xa + cw;
    const ua = (xa - cx) / half;
    const ub = (xb - cx) / half;
    const wa = limbW(ua);
    const wb = limbW(ub);
    const dxa = wa * (ua > 0 ? fx : bx);
    const dxb = wb * (ub > 0 ? fx : bx);
    const dya = wa * (ua > 0 ? fy : by);
    const dyb = wb * (ub > 0 ? fy : by);
    const a = 1 + (dxb - dxa) / cw;
    const b = (dyb - dya) / cw;
    const e = dxa - (a - 1) * xa;
    const f = dya - b * xa;
    // A hair of overlap to the right: no antialiased seam between slices.
    const ov = i + 1 < LIMB_COLS ? 0.6 : 0;
    const srcW = Math.min(scw + ov, iw - i * scw);
    const dstW = (srcW / scw) * cw;
    if (a > 0.05) {
      ctx.transform(a, b, 0, 1, e, f);
      ctx.drawImage(img, i * scw, 0, srcW, ih, xa, y, dstW, h);
      const ia = 1 / a;
      ctx.transform(ia, -b * ia, 0, 1, -e * ia, -f + b * e * ia);
    }
  }
  if (shear !== 0) ctx.transform(1, 0, -shear, 1, -se, 0);
}

/**
 * [hi-res] Deferred bodies. While the renderer defers (`deferArt(true)`), a
 * solved painting is not drawn into the coarse frame: its transform and the
 * pose fields the draw reads go into a fixed pool, and the renderer replays
 * them at screen resolution in its overlay pass (`drawDeferred`), with the
 * camera transform the frame used. No allocation: MAX_DEFER records made once;
 * a full pool draws in place, as before.
 */
type Deferred = {
  token: Token | null; x: number; y: number; sx: number; sy: number; rot: number; dir: number; bend: number;
  alpha: number; h: number; bx: number; by: number; bw: number; bh: number; wu: number;
  /** ctx.globalAlpha at the call (phasing), and the elite scale-up about (preCx, preCy). */
  ga: number; preK: number; preCx: number; preCy: number;
  time: number; flash: number; glow: string; burn: number; freeze: number; poison: number; enrage: number;
  exposed: number; aura: string; auraAlpha: number;
  limb: boolean; fy: number; by2: number; fx: number; bx2: number;
};
const MAX_DEFER = 64;
const DEFERRED: Deferred[] = [];
for (let i = 0; i < MAX_DEFER; i++) {
  DEFERRED.push({
    token: null, x: 0, y: 0, sx: 1, sy: 1, rot: 0, dir: 1, bend: 0, alpha: 1, h: 0, bx: 0, by: 0, bw: 0, bh: 0, wu: 0,
    ga: 1, preK: 1, preCx: 0, preCy: 0,
    time: 0, flash: 0, glow: '#ff5a3c', burn: 0, freeze: 0, poison: 0, enrage: 0, exposed: 0, aura: '#fbbf24', auraAlpha: 0,
    limb: false, fy: 0, by2: 0, fx: 0, bx2: 0,
  });
}
let deferOn = false;
let deferN = 0;
let preK = 1, preCx = 0, preCy = 0;
/** Pose record the replay hands to the draw (only the fields drawSolvedArt reads). */
const REPLAY_POSE: ArtPose = { ...ART_POSE };

/** Start (true) or stop deferring painted bodies. The caller clears the pool once per frame. */
export function deferArt(on: boolean): void {
  deferOn = on;
}
export function clearDeferred(limbBudget = LIMB_BUDGET): void {
  deferN = 0;
  limbUsed = 0; // [limbs] once a frame, like the pool
  limbCap = limbBudget;
}
/** Bodies deferred so far this frame (the index the next one takes). */
export function deferredCount(): number {
  return deferN;
}
/**
 * Scale-up the caller applied around (cx, cy) before the draw (elites ×1.15).
 * Only deferred records use it: a draw in place already has it on the context.
 */
export function setArtPreScale(k: number, cx: number, cy: number): void {
  preK = k; preCx = cx; preCy = cy;
}

/** Replay deferred body `i` on `ctx` (same camera transform as the frame, any density). */
export function drawDeferred(ctx: CanvasRenderingContext2D, i: number): void {
  if (i < 0 || i >= deferN) return;
  const d = DEFERRED[i];
  if (!d.token) return;
  S.token = d.token; S.ok = true; S.x = d.x; S.y = d.y; S.sx = d.sx; S.sy = d.sy; S.rot = d.rot; S.dir = d.dir;
  S.bend = d.bend; S.alpha = d.alpha; S.h = d.h; S.bx = d.bx; S.by = d.by; S.bw = d.bw; S.bh = d.bh; S.wu = d.wu;
  S.limb = d.limb; S.fy = d.fy; S.by2 = d.by2; S.fx = d.fx; S.bx2 = d.bx2;
  const P = REPLAY_POSE;
  P.time = d.time; P.flash = d.flash; P.glow = d.glow; P.burn = d.burn; P.freeze = d.freeze; P.poison = d.poison;
  P.enrage = d.enrage; P.exposed = d.exposed; P.aura = d.aura; P.auraAlpha = d.auraAlpha;
  const prevAlpha = ctx.globalAlpha;
  const scaled = d.preK !== 1;
  if (scaled) {
    ctx.save();
    ctx.translate(d.preCx, d.preCy);
    ctx.scale(d.preK, d.preK);
    ctx.translate(-d.preCx, -d.preCy);
  }
  ctx.globalAlpha = d.ga;
  drawSolvedNow(ctx, P);
  if (scaled) ctx.restore();
  ctx.globalAlpha = prevAlpha;
}

/** Draw the transform solved by the last successful `solveArtPose` (or defer it, see `deferArt`). */
export function drawSolvedArt(ctx: CanvasRenderingContext2D, P: ArtPose): void {
  if (!S.ok || !S.token) return;
  if (deferOn && deferN < MAX_DEFER) {
    const d = DEFERRED[deferN++];
    d.token = S.token; d.x = S.x; d.y = S.y; d.sx = S.sx; d.sy = S.sy; d.rot = S.rot; d.dir = S.dir; d.bend = S.bend;
    d.alpha = S.alpha; d.h = S.h; d.bx = S.bx; d.by = S.by; d.bw = S.bw; d.bh = S.bh; d.wu = S.wu;
    d.limb = S.limb; d.fy = S.fy; d.by2 = S.by2; d.fx = S.fx; d.bx2 = S.bx2;
    d.ga = ctx.globalAlpha; d.preK = preK; d.preCx = preCx; d.preCy = preCy;
    d.time = P.time; d.flash = P.flash; d.glow = P.glow; d.burn = P.burn; d.freeze = P.freeze; d.poison = P.poison;
    d.enrage = P.enrage; d.exposed = P.exposed; d.aura = P.aura; d.auraAlpha = P.auraAlpha;
    return;
  }
  drawSolvedNow(ctx, P);
}

function drawSolvedNow(ctx: CanvasRenderingContext2D, P: ArtPose): void {
  const token = S.token;
  if (!S.ok || !token) return;
  const { bx, by, bw, bh, h, sx, sy } = S;
  const alpha = S.alpha;
  const wu = S.wu;

  const smooth = ctx.imageSmoothingEnabled;
  const prevAlpha = ctx.globalAlpha;
  const devH = bh * artDensity * Math.max(sx, sy);
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.translate(S.x, S.y);
  ctx.rotate(S.rot);
  ctx.scale(S.dir * sx, sy);

  // Elite aura: the creature's own silhouette, larger, in the affix colour.
  if (P.auraAlpha > 0) {
    const aura = tintOf(token, P.aura);
    if (aura) {
      ctx.globalAlpha = alpha * P.auraAlpha;
      const k = 1.12 + Math.sin(P.time * 4) * 0.025;
      ctx.drawImage(aura, bx * k, by * k + h * 0.04, bw * k, bh * k);
    }
  }

  ctx.globalAlpha = alpha * prevAlpha;
  drawBody(ctx, pickMip(token.bodyMips, devH));

  if (wu > 0.05) {
    const glow = tintOf(token, P.glow);
    if (glow) {
      const pulse = wu > 0.75 ? 0.75 + Math.sin(P.time * 40) * 0.25 : 1;
      // [readability] Visible from the first beat of the wind-up (wu² stayed
      // under 0.15 for the first half), brightest and flickering in the last quarter.
      ctx.globalAlpha = alpha * (0.14 + wu * 0.62) * pulse;
      drawBody(ctx, glow);
    }
  }
  // [status-tint] Full-body tints lighten on big bodies: on a boss (3× the box)
  // a burning Dorvan read as a flat orange cut-out in every party fight.
  const st = alpha * Math.min(1, Math.max(STATUS_TINT_MIN, STATUS_TINT_REF_H / Math.max(1, h)));
  if (P.burn > 0) overlay(ctx, token, TINT_BURN, st * P.burn * (0.24 + Math.sin(P.time * 9) * 0.06));
  // [status-hue] Poison and frost change the body's hue, not its lightness ('color'
  // blend): a pale silhouette at half opacity read as a faded, see-through body
  // in every party fight with a mage or alchemist. Frost adds a faint rime on top.
  if (P.poison > 0) overlay(ctx, token, TINT_POISON, st * P.poison * (0.62 + Math.sin(P.time * 5) * 0.08), 'color');
  if (P.freeze > 0) {
    overlay(ctx, token, TINT_FREEZE_HUE, st * P.freeze * 0.8, 'color');
    overlay(ctx, token, TINT_FREEZE, st * P.freeze * 0.12);
  }
  if (P.enrage > 0) overlay(ctx, token, TINT_ENRAGE, st * P.enrage * (0.16 + Math.sin(P.time * 8) * 0.06));
  // Open window: a warm pulse over the whole body — readable in a crowd, from across the room.
  if (P.exposed > 0) {
    overlay(ctx, token, P.exposed >= 2 ? TINT_BROKEN : TINT_EXPOSED, st * (0.2 + Math.sin(P.time * 9) * 0.12));
  }
  if (P.flash > 0.01 && token.flashMips.length) {
    // [hit-pop] Mostly additive: the painting lights up with its shading still there; only the
    // peak (flash > 0.6) lays a thin opaque white over it. A plain white silhouette at 0.95 read
    // as a ragged white cloud the size of the token.
    const fk = Math.min(1, P.flash);
    const img = pickMip(token.flashMips, devH);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = alpha * fk * FLASH_ADD;
    drawBody(ctx, img);
    ctx.globalCompositeOperation = 'source-over';
    if (fk > 0.6) {
      ctx.globalAlpha = alpha * (fk - 0.6) * FLASH_OVER;
      drawBody(ctx, img);
    }
  }
  ctx.restore();
  ctx.globalAlpha = prevAlpha;
  ctx.imageSmoothingEnabled = smooth;
}

function overlay(ctx: CanvasRenderingContext2D, token: Token, color: string, a: number, op: GlobalCompositeOperation = 'source-over'): void {
  if (a <= 0.01) return;
  const c = tintOf(token, color);
  if (!c) return;
  ctx.globalAlpha = a;
  if (op !== 'source-over') ctx.globalCompositeOperation = op;
  drawBody(ctx, c);
  if (op !== 'source-over') ctx.globalCompositeOperation = 'source-over';
}

/**
 * Bake the ring that hugs the outlined body (bosses only, on first use): a dark
 * outer band and a light inner one, so the shape reads on bright effects, on
 * hot floors and over heroes and red telegraph edges alike.
 */
function ringOf(token: Token): HTMLCanvasElement | null {
  if (token.ring) return token.ring;
  // Built from a halved level: the ring is a soft band, it does not need 320 px.
  const src = token.bodyMips.length > 1 ? token.bodyMips[1] : token.body;
  if (!src || !token.body) return null;
  const r = Math.max(2, Math.round(src.height * 0.022));
  const R = r * 2;
  const c = document.createElement('canvas');
  c.width = src.width + R * 2;
  c.height = src.height + R * 2;
  const g = c.getContext('2d');
  if (!g) return null;
  const sil = document.createElement('canvas');
  sil.width = src.width;
  sil.height = src.height;
  const sg = sil.getContext('2d');
  if (!sg) return null;
  const tint = (color: string): void => {
    sg.globalCompositeOperation = 'copy';
    sg.drawImage(src, 0, 0);
    sg.globalCompositeOperation = 'source-in';
    sg.fillStyle = color;
    sg.fillRect(0, 0, sil.width, sil.height);
  };
  tint(RING_DARK);
  g.globalAlpha = 0.75;
  for (let i = 0; i < OUTLINE_DIRS; i++) {
    const a = (i / OUTLINE_DIRS) * Math.PI * 2;
    g.drawImage(sil, R + Math.cos(a) * R, R + Math.sin(a) * R);
  }
  g.globalAlpha = 1;
  tint(RING_COLOR);
  for (let i = 0; i < OUTLINE_DIRS; i++) {
    const a = (i / OUTLINE_DIRS) * Math.PI * 2;
    g.drawImage(sil, R + Math.cos(a) * r, R + Math.sin(a) * r);
  }
  g.globalCompositeOperation = 'destination-out';
  g.drawImage(src, R, R);
  token.ring = c;
  // In units of the full-size body canvas, which is what the draw rect maps.
  token.ringPad = R * (token.body.width / src.width);
  return c;
}

type Captured = {
  token: Token | null; x: number; y: number; sx: number; sy: number; rot: number; dir: number;
  bx: number; by: number; bw: number; bh: number; alpha: number;
  bend: number; limb: boolean; fy: number; by2: number; fx: number; bx2: number;
};
const MAX_CAPTURED = 4;
const CAPTURED: Captured[] = [];
for (let i = 0; i < MAX_CAPTURED; i++) {
  CAPTURED.push({
    token: null, x: 0, y: 0, sx: 1, sy: 1, rot: 0, dir: 1, bx: 0, by: 0, bw: 0, bh: 0, alpha: 1,
    bend: 0, limb: false, fy: 0, by2: 0, fx: 0, bx2: 0,
  });
}

/**
 * Keep the transform of the last solved pose in `slot` (0-3), so a later pass
 * of the same frame can draw the boss's silhouette ring over heroes and effects.
 * Returns false when the last solve did not produce a painting.
 */
export function captureSolved(slot: number): boolean {
  if (slot < 0 || slot >= MAX_CAPTURED || !S.ok || !S.token) return false;
  const c = CAPTURED[slot];
  c.token = S.token; c.x = S.x; c.y = S.y; c.sx = S.sx; c.sy = S.sy; c.rot = S.rot; c.dir = S.dir;
  c.bx = S.bx; c.by = S.by; c.bw = S.bw; c.bh = S.bh; c.alpha = S.alpha;
  c.bend = S.bend; c.limb = S.limb; c.fy = S.fy; c.by2 = S.by2; c.fx = S.fx; c.bx2 = S.bx2;
  return true;
}

/** Draw the light silhouette ring of a captured pose (same camera transform as when captured). */
export function drawCapturedRing(ctx: CanvasRenderingContext2D, slot: number, alpha: number): void {
  if (slot < 0 || slot >= MAX_CAPTURED || alpha <= 0.01) return;
  const c = CAPTURED[slot];
  const token = c.token;
  if (!token || !token.body) return;
  const ring = ringOf(token);
  if (!ring) return;
  const k = c.bw / token.body.width;
  const rp = token.ringPad * k;
  const smooth = ctx.imageSmoothingEnabled;
  const prevAlpha = ctx.globalAlpha;
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.translate(c.x, c.y);
  ctx.rotate(c.rot);
  ctx.scale(c.dir * c.sx, c.sy);
  ctx.globalAlpha = alpha * c.alpha;
  // [limbs] The ring follows the swinging sides (the mesh maps by local x, so the padded rect lines up).
  if (c.limb) drawMeshed(ctx, ring, c.bx - rp, c.by - rp, c.bw + rp * 2, c.bh + rp * 2, c.bend, c.fy, c.by2, c.fx, c.bx2, c.sx, c.dir, c.bw / 2, c.by, c.bh);
  else ctx.drawImage(ring, c.bx - rp, c.by - rp, c.bw + rp * 2, c.bh + rp * 2);
  ctx.restore();
  ctx.globalAlpha = prevAlpha;
  ctx.imageSmoothingEnabled = smooth;
}

/** Outline padding of the baked painting (fraction of width / height), for whole-body death draws. */
export function artPad(key: string, axis: 0 | 1): number {
  const t = tokens.get(key);
  if (!t) return 0;
  return axis === 0 ? t.padX : t.padY;
}


/** The baked painting for death shards, or null before it has loaded. */
export function artBody(key: string, flash = false): HTMLCanvasElement | null {
  const token = tokens.get(key);
  if (!token || !token.ready) return null;
  return flash ? token.flash : token.body;
}

export function artAspect(key: string): number {
  return tokens.get(key)?.aspect ?? 1;
}
