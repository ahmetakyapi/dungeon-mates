// ==========================================
// Dungeon Mates — Main Canvas Renderer
// Pixel-art style, logical resolution scaled up
// Mobile-optimized with auto-quality, fog caching
// Visual effects: vignette, screen flash, ambient particles
// ==========================================

import { HD, loadPaintedWorld, paintedVersion, paintedAct } from './PaintedWorld';
import { shadeGround } from './GroundShade'; // [world-visual]
import { drawTorchFlame, glowSprite, drawSparkle } from './WorldFx'; // [world-visual]
import { CastFx, warmCastSigils } from './CastFx';
import { drawProjectileHD } from './ProjectileFx'; // [world-visual]
import { Decor } from './Decor';
import { GroundCache, isStaticTile } from './GroundCache';
import { Features } from './Features';
import { FloorLife } from './FloorLife';
import { addDecorLights, renderFlames, renderShafts, renderSigilPulse, gradeLightMap, flicker, softLight } from './Lighting';
import { initEntityArt } from './EntityArt';
import { stateFeed } from '../stateFeed';
import { LocalPredictor } from './LocalPredict'; // [predict]
import { inputLog } from '../inputLog';
import type { GameState, PlayerState, PlayerClass, MonsterState, ProjectileState, LootState, TileType, DamageType, Direction, MonsterType, Vec2, DungeonRoom, AimSlot } from '../../../shared/types';
import { TILE_SIZE, TICK_MS, ATTACK_BUFFER_TICKS, DODGE_DURATION_TICKS, CHAIN_TUNING, CLASS_STATS, MONSTER_STATS, LOOT_TABLE, ELITE_AFFIXES, WEAPON_RARITY, floorTheme, themeFloorOf, TELEGRAPH_NONE, TELEGRAPH_CIRCLE, TELEGRAPH_CONE, TELEGRAPH_LINE, DANGER_LINE, DANGER_RING, HEAVY_TELL_TUNING, isHeavyTell, CHAIN_LENGTH, comboTierOf, AIM_SNAP_TOLERANCE, SKILL_GEO } from '../../../shared/types';
import { drawGroundWeapon, groundWeaponDef } from './WeaponFx';
import { renderRelicFx } from './RelicFx';
import { hudBand } from './hudBand';
import { Camera, type CameraBeat } from './Camera';
import { GameGuide } from './GameGuide'; // [camera-guide]
import { QualityGovernor, estimateTier } from './Quality';
import { installCanvasShims } from '../compat';
import { SpriteRenderer, isTorchWall, TORCH_ANCHOR_X, TORCH_ANCHOR_Y, monsterArtHeight } from './SpriteRenderer';
import { WorldText, TextKind } from './WorldText';
import { drawShrineAltar, drawArenaBrazier } from './ContentSprites';
import { FROST_AURA_RADIUS, footNearTile, footTileX, footTileY, TILE_INTERACT_RADIUS, ROOM_PROP_INTERACT_RADIUS, TICK_RATE, WELL_TUNING, levelAttackMult, ULTIMATE_UNLOCK_LEVEL } from '../../../shared/types';
import { drawWell } from './WellFx';
import { drawAim, type AimView } from './AimFx';
import { liveKeyCaps } from '../../lib/keybind-store';
import { haptic } from '../../lib/haptics';
import { ParticleSystem } from './ParticleSystem';
import { ClassFx } from './ClassFx';
import { GROUND_OFFSET_X, GROUND_OFFSET_Y } from './SkillFx';
import { renderDangers, renderMonsterLinks, drawMonsterMarks, setHotGround, strokeEdge, setTellClock, dangerFrameCalm, isTellDanger } from './ContentFx';
import { renderRunProps, renderGoblinGlow, renderHorde } from './EventFx';
import { renderPuzzleGround, renderPuzzleObjects } from './PuzzleFx';
import { perfTier } from '../perfTier';
import { HERO_ACTION, HERO_HEAD_ROOM, HERO_WALK_FRAMES, HERO_WALK_MS, DODGE_SPIN_PHASE, CAST_PHASE_GATHER, CAST_PHASE_THRUST, setHeroSpin, drawHero, type HeroAction, setHeroDensity, setHeroSkin, setHeroTrail, beginHeroFrame, setHeroWarmLean, TRAIL_WALK, TRAIL_FAST, TRAIL_BURST, heroBakeStats } from './HeroSprites';
import { cosmeticIndex } from '../../../shared/cosmetics';
import { REVIVE_TUNING } from '../../../shared/coop'; // [revive-key]
import { BASIC_ATTACK_MANA } from '../../../shared/classes';
import { InterpBuffer } from './Interp';
import { CoopFx } from './CoopFx';
import { renderFloorGround, renderFloorObjects } from './FloorFx';
import { MemoryFx } from './MemoryFx'; // [memory]
import { VISION_RADIUS, VISION_RADIUS_DARKNESS } from '../minimap/sight';
import { DecalSystem, DECAL_BLOOD, DECAL_SCORCH, DECAL_FROST, DECAL_CRATER } from './DecalSystem';
import { UltFx } from './UltFx';
import { CombatFx, SMEAR_ARC, SMEAR_THRUST } from './CombatFx';
import { resetArtPose, monsterArtKey, artAspect, setArtDensity, motionFamily, deathStyle, FAM_HEAVY, DEATH_SHATTER, DEATH_DISSOLVE, captureSolved, drawCapturedRing, deferArt, clearDeferred, deferredCount, drawDeferred } from './EntityArt'; // [anim] [hi-res]
import { SoundManager } from '../audio/SoundManager'; // [anim] kill confirm
import { WEAPON_FAMILY } from './HeroWeapons';
import { resolveWeapon, MELEE_WEAPON_KINDS, WEAPON_TUNING, MELEE_SLASH_RADIUS, MELEE_SPAWN_OFFSET, MONSTER_RADIUS_BASE } from '../../../shared/types';
import { renderDangerEdges, setArmAge } from './ContentFx';
import { BlastFx } from './BlastFx'; // [blast-read]
import { renderPowerOrbs, renderPowerAuras } from './PowerFx';
import { renderArenaGround } from './ArenaFx'; // [training] [duel]
import { drawLockReticle } from './LockFx';
import { lockOn } from '../lockOn';

// Logical render resolution. The short side is fixed (it sets how big a hero
// is on screen); the long side follows the screen's aspect ratio, so the frame
// is always scaled uniformly, never stretched, on any shape of screen
// (fitLogicalFrame). 480x270 / 360x240 are the 16:9 and 3:2 cases.
const LOGICAL_WIDTH_DESKTOP = 480;
const LOGICAL_HEIGHT_DESKTOP = 270;
/** [crisp] Frame density on a HiDPI desktop at the high tier (device px per logical px). */
const CRISP_SCALE_HIDPI = 4;
const LOGICAL_WIDTH_MOBILE = 360;
const LOGICAL_HEIGHT_MOBILE = 240;
/** Longest logical side; past it (ultra-wide, very tall) the short side shrinks instead. */
const LOGICAL_LONG_MAX = 640;

// Quality presets — tuned for smooth 60fps / minimal eye strain
// Quality presets. `low` is for weak phones and old laptops and must still look
// like the game: the light map stays (one multiply pass, no soft-light lift),
// so do hit sparks and death bursts (a small pool) and the low-HP / boss
// vignettes; ambient particles, torch glow, bloom (high only), grading, grain and heat
// shimmer go, the frame is drawn at 1× and capped at 30 fps. Heroes are drawn
// at screen resolution on top whenever the frame is coarser than the screen
// (see `heroOverlay`), so the chibis stay crisp on every tier.
const QUALITY_PRESETS = {
  low: {
    // [fps] Desktop low ran at 30 fps — on a 144/240 Hz screen that read as a
    // constant stutter. Desktop low now aims at 60 (a whole divisor of every
    // common refresh rate: 120 → 60, 144 → 72, 240 → 60); weak phones keep 30.
    particles: true, ambientParticles: false, fogSimple: true, fpsCap: 30, fpsCapDesktop: 60, particleMax: 128, limbs: 8,
    effects: false, lightMap: true, lightSoft: false, ambient: false,
    bloom: 0, colorGrade: false, torchFlicker: false, shadowDynamic: false, grain: false,
  },
  medium: {
    particles: true, ambientParticles: true, fogSimple: false, fpsCap: 60, fpsCapDesktop: 0, particleMax: 384, limbs: 18,
    effects: true, lightMap: true, lightSoft: true, ambient: true,
    // [perf] No bloom below high: its downsample reads the whole frame back,
    // which on a CPU canvas forces the frame's raster mid-script (~12 ms at 2×).
    bloom: 0, colorGrade: true, torchFlicker: true, shadowDynamic: false, grain: false,
  },
  high: {
    particles: true, ambientParticles: true, fogSimple: false, fpsCap: 60, fpsCapDesktop: 0, particleMax: 1024, limbs: 32,
    effects: true, lightMap: true, lightSoft: true, ambient: true,
    bloom: 0.38, colorGrade: true, torchFlicker: true, shadowDynamic: true, grain: false, // [world-visual] grain off: a full-frame pass for ≤4/255
  },
} as const;

type QualityLevel = keyof typeof QUALITY_PRESETS;

/** [smooth-css] translate3d strings by quarter-pixel step (GameRenderer.applyFineShift). */
const FINE_SHIFT_CACHE = new Map<number, string>();
/** [fps] Uncapped tiers are judged against this frame rate at most (Quality governor). */
const HIGH_REFRESH_TARGET = 120;
/** [camera-party] Share of the party-fight pull-back a phone takes (Camera.setPartyStrength). */
const PHONE_PARTY_STRENGTH = 0.55;
/** [perf] Phone, low tier: backing density of the visible (text + hero overlay) canvas. */
const LOW_TIER_CANVAS_DPR = 1.5;

// Bloom resolution — 1/4 of logical render size
const BLOOM_SCALE = 0.25;

// Damage number floating text
type DamageNumberKind = 'damage' | 'hurt' | 'heal' | 'gold' | 'critical' | 'fire' | 'ice' | 'poison' | 'holy' | 'label';

type DamageNumber = {
  x: number;
  y: number;
  vx: number; // sideways drift: numbers arc away from the hit
  vy: number; // upward velocity (gravity bends it into an arc)
  /** Entity it belongs to, so rapid hits on one target merge into one number. */
  targetId: string;
  /** Hits merged into this number. */
  hits: number;
  /** Label group: 1 = multikill word (replaced in place as the count climbs). */
  group: number;
  text: string;
  rawValue: number;     // accumulated numeric value (for merging)
  color: string;
  glow: string;
  life: number;
  maxLife: number;
  kind: DamageNumberKind;
  scale: number;
  shake: number; // small x-wobble for crit
  mergeBumpTimer: number; // brief 0..1 bump when merged
  /** [anim] 1 = the local player's (full size, full colour), 0 = someone else's (smaller, dimmer). */
  prio: number;
};

/** [dmg-read] 0.8 → 0.95 s: a number lives long enough to be read in a flurry (owner, 8 Dec 2026). */
const DAMAGE_NUMBER_DURATION = 0.95;
/** [dmg-clear] On-screen cap (was 16: a 4-hero boss fight stacked a wall of numbers). */
const MAX_DAMAGE_NUMBERS = 12;
// Merge window: same entity (or <8px when unknown) within 350ms → add to existing
const DMG_MERGE_RADIUS = 8;
/** [dmg-anchor] How far (world px) a merged total may sit above / beside where its target is hit now. */
const DMG_MERGE_RISE = 14;
const DMG_MERGE_DRIFT = 8;
const DMG_MERGE_WINDOW = 0.45; // [anim] a flurry folds into one rising total
/** [boss-numbers] Boss sprite hit flash: spaced like the screen flash (BOSS_FLASH_GAP_MS), this strong (local / teammate hit). */
const BOSS_FLASH_LOCAL = 0.42;
const BOSS_FLASH_OTHER = 0.22;
/** [boss-numbers] On a boss: plain hits fold over this long, and this many numbers float at once. */
const BOSS_DMG_MERGE_WINDOW = 0.75;
const BOSS_DMG_LIVE = 2;
/** [anim] Above this many live numbers, other players' plain hits stop adding new ones. */
const DMG_CROWDED = 7;
/**
 * [dmg-clear] A hero's own numbers start beside the figure, not on it: taken
 * damage to one side, healing to the other (logical px from the centre line).
 */
const HERO_NUM_SIDE = 12;
/** [dmg-clear] Box round the local hero (half width, height above the tile top, below) that other targets' numbers do not spawn in. */
const LOCAL_CLEAR_HW = 11;
const LOCAL_CLEAR_UP = 30;
const LOCAL_CLEAR_DOWN = 14;
/** Arc gravity for floating numbers (logical px/s²). */
const DMG_GRAVITY = 150;
/** The first beat after a number appears (or grows) it is one glyph size bigger. */
const DMG_POP = 0.07;
/** [hit-pop] Number pop-in: length (s), overshoot past full size (plain / crit), merge re-bump, crit burst length (s). */
const DMG_POP_IN = 0.18;
const DMG_POP_OVER = 0.28;
const DMG_POP_OVER_CRIT = 0.45;
const DMG_MERGE_BUMP = 0.22;
const DMG_BURST_S = 0.32;
/** [hit-pop] 0..1 → scale: from 0.55 up past 1 + `over` around a third of the way, settling on 1. */
function numPop(u: number, over: number): number {
  if (u < 0.35) { const k = u / 0.35; return 0.55 + (0.45 + over) * (1 - (1 - k) * (1 - k)); }
  const k = (u - 0.35) / 0.65;
  return 1 + over * (1 - k) * (1 - k);
}
/** "x0".."x30": precomputed so the render loop never builds a string. */
const HIT_TAGS: readonly string[] = Array.from({ length: 31 }, (_, i) => `x${i}`);

// Color palette per damage type — softened for eye comfort (lower saturation, less glow)
const DMG_COLOR: Record<DamageNumberKind, { color: string; glow: string; prefix: string; suffix: string }> = {
  damage:   { color: '#f5f5f5', glow: 'rgba(245,245,245,0.4)',  prefix: '', suffix: '' },
  // [dmg-hurt] Kahramanın aldığı hasar: kırmızı, verdiğin beyaz/sarı sayılardan bir bakışta ayrılır.
  hurt:     { color: '#ff6b6b', glow: 'rgba(255,107,107,0.55)', prefix: '-', suffix: '' },
  critical: { color: '#fcd34d', glow: 'rgba(252,211,77,0.7)',   prefix: '', suffix: '!' },
  heal:     { color: '#86efac', glow: 'rgba(134,239,172,0.55)', prefix: '+', suffix: '' },
  gold:     { color: '#fde68a', glow: 'rgba(253,230,138,0.55)', prefix: '+', suffix: 'g' },
  fire:     { color: '#fb923c', glow: 'rgba(251,146,60,0.6)',   prefix: '', suffix: '' },
  ice:      { color: '#bae6fd', glow: 'rgba(186,230,253,0.6)',  prefix: '', suffix: '' },
  poison:   { color: '#c4b5fd', glow: 'rgba(196,181,253,0.6)',  prefix: '', suffix: '' },
  holy:     { color: '#fef3c7', glow: 'rgba(254,243,199,0.65)', prefix: '', suffix: '' },
  // Combo / block words — colour comes from COMBAT_LABELS, per label.
  label:    { color: '#ffffff', glow: 'rgba(255,255,255,0.5)',  prefix: '', suffix: '' },
};

/** Dash patterns as constants — setLineDash in a render loop must not allocate. */
const FROST_RING_DASH: number[] = [3, 3];
const NO_DASH: number[] = [];
const AURA_DASH: number[] = [2, 3];
const AURA_COLORS: ReadonlyArray<readonly [string, string]> = [
  ['warrior', '#f87171'], ['mage', '#c4b5fd'], ['archer', '#86efac'],
  ['healer', '#fde68a'], ['rogue', '#67e8f9'], ['alchemist', '#bef264'],
];
/** Class colour for auraFrom[from..to) without slicing the string. */
function auraColorOf(list: string, from: number, to: number): string | null {
  const len = to - from;
  for (let i = 0; i < AURA_COLORS.length; i++) {
    const name = AURA_COLORS[i][0];
    if (name.length === len && list.startsWith(name, from)) return AURA_COLORS[i][1];
  }
  return null;
}

/** A combat word ("Kırılma!") hangs a little longer than a number. */
const COMBAT_LABEL_DURATION = 1.1;

// Fog of war tile cache
type FogState = 0 | 1 | 2; // 0 = hidden, 1 = explored, 2 = visible

/**
 * Below this fraction of max HP a hit shakes nothing and only punches.
 * Roughly "a scratch does not move the camera".
 */
const HIT_SHAKE_MIN_RATIO = 0.06;

/**
 * Is this entity actually walking?
 *
 * The server zeroes velocity the moment input stops, so this is an exact
 * answer rather than a guess from position deltas. The threshold only exists to
 * ignore the residue of a decaying knockback.
 */
/**
 * [walk] Ground covered per walk frame (tiles): eight frames ≈ 2.3 tiles, the
 * old 72 ms cadence at a typical 4 tiles/s; faster heroes step faster.
 */
const WALK_STRIDE = 0.29;
/** [cast-fx] Body flash on a skill cast (ms, strength of the warm wash). */
const CAST_FLASH_MS = 140;
/** [skill-fx] Cast pose: the gather before the release, and how long C's reach to the aim is held (ms). */
const CAST_GATHER_MS = 70;
const CAST_THRUST_MS = 330;
/** [blend] Fade of the previous pose after a swing / cast / roll / flinch (ms). */
const BLEND_MS = 120;
/** [smooth] Fog easing per tile: newly seen ground clears, ground left behind dims (ms for a full swing). */
const FOG_REVEAL_MS = 160;
const FOG_COVER_MS = 380;
const CAST_FLASH_MAX = 0.4;
/** Sparks of a cast, per class (long-lived arrays: ParticleSystem.burst keeps the reference). */
const CAST_SPARKS: Record<string, readonly string[]> = {
  warrior: ['#fecaca', '#ef4444', '#fff7ed'],
  mage: ['#ddd6fe', '#a78bfa', '#ffffff'],
  archer: ['#bbf7d0', '#22c55e', '#f0fdf4'],
  healer: ['#fef3c7', '#fde68a', '#ffffff'],
  rogue: ['#cffafe', '#67e8f9', '#ffffff'],
  alchemist: ['#ecfccb', '#bef264', '#ffffff'],
};
const CAST_SPARKS_DEFAULT: readonly string[] = ['#ffffff', '#fde68a'];
/** [skill-fx] Each class's cast sparks have their own shape: steel shards, blade streaks, runes, stars, bubbles. */
const CAST_SHAPE: Record<string, 'square' | 'circle' | 'star' | 'rune' | 'line'> = {
  warrior: 'square', rogue: 'line', archer: 'line', mage: 'rune', alchemist: 'circle', healer: 'star',
};
/**
 * [hero-size] In-game hero figure scale around the feet: 1 read as ~1.8 tiles
 * tall and filled a room (landing, portraits and the class screen keep 1).
 * Name tags, bars and markers ride on GAME_HEAD_ROOM.
 */
export const HERO_GAME_SCALE = 0.74;
const GAME_HEAD_ROOM = Math.round(HERO_HEAD_ROOM * HERO_GAME_SCALE);
/** Drawn speed (tiles/s) that starts / ends the walk cycle (hysteresis). */
const WALK_START_SPEED = 0.6;
const WALK_STOP_SPEED = 0.3;

function isEntityMoving(v: Vec2 | undefined): boolean {
  if (!v) return false;
  return Math.abs(v.x) > 0.02 || Math.abs(v.y) > 0.02;
}

/** Extra light-map border so the boss zoom-out never shows an unlit edge. */
const LIGHT_MARGIN = 48;
/**
 * [camera-party] Lowest zoom the light map must still cover (party floor × a
 * 'wide' beat): below ~0.8 a fixed 48 px margin left unlit strips at the edges.
 */
const LIGHT_MIN_ZOOM = 0.58;
/** [perf] Light map resolution on the 1× (low tier) frame, see renderLightMap. */
const LIGHT_LOW_SCALE = 0.5;
/** [perf] From this frame density up the light map is magnified once (blitLightFull). */
const LIGHT_PREBLIT_MIN_SCALE = 3;
/** [perf] Lava glow world layer: px per world px, and the alpha it is baked at (the breath peaks at 0.56). */
const LAVA_LIGHT_SCALE = 0.25;
const LAVA_LIGHT_BAKE_ALPHA = 0.56;
/** Base light level per act (0 Yüzey, 1 Derinlikler, 2 Ateşin Kalbi): cool, then sickly, then ember. */
// Pulled down a step (was #9a9cc0 / #908cb8 / #b08a84 / #a08e9e) now that
// torches, candles, crystals and lava all add real light: the pools read as
// pools, while every hero still carries a bright radius of their own.
// [world-visual] Lifted a step (was #8a8db4 / #7f7cae / #a07e78, boss #958392,
// darkness #5a5c7c): the floors read as lit stone, not night, on phones too.
// [world-visual] And one more (was #9c9fc4 / #918ebd / #b39089, boss #a89aa6,
// darkness #62658a), with a wider hero pool: on a landscape phone only a small
// lit circle read; the torch pools still stand out against the stone.
// [verdant] Daylight now (was #acafd1 / #a19ecb / #c2a198, boss #b8aab5,
// darkness #6b6e93): Yüzey is sunlit overgrown ruins, Derinlikler glowing teal
// caves, Ateşin Kalbi warm but bright. Torches still add warm pools on top.
const AMBIENT_BY_ACT: readonly string[] = ['#eef4e0', '#d6eeea', '#fae6d4'];
const AMBIENT_DARKNESS = '#8e93b4';
/** [readable] Overhead pill bars (world px): heights, capsule padding, gap and colours. */
const WORLD_BAR = {
  hpH: 2.2,
  manaH: 1.5,
  pad: 0.7,
  gap: 1.6,
  back: 'rgba(12,16,28,0.72)',
  hp: ['#5ee08a', '#fcd34d', '#fb923c', '#f05252'],
  hpHi: ['#d1fae5', '#fef3c7', '#ffedd5', '#fee2e2'],
  mana: '#5aa8ff',
  manaHi: '#dbeafe',
} as const;
/** Radius (logical px) of the light every hero carries; under "Karanlık". */
const HERO_LIGHT_R = 102;
const HERO_LIGHT_R_DARK = 62;
/** Above this many mob telegraphs on screen, only the soonest stay strong. */
const TELEGRAPH_CROWD = 2;
/** Mob telegraphs within this much wind-up of the soonest one stay strong. */
const TELEGRAPH_LEAD_BAND = 0.14;
/** [heavy-tell] Uyarı üçgeni yerel kahramanın ad etiketinden bu kadar (px) yana kaçar; etiket kahraman merkezinin bu kadar karo üstünde. */
const HEAVY_GLYPH_TAG_CLEAR = 30;
const HEAVY_GLYPH_TAG_LIFT = 1.45;
/** [heavy-tell] Landing flashes in flight at once (fixed pool, oldest overwritten). */
const HEAVY_FLASH_N = 8;
/** Ground item names show within this many tiles of the local hero (rare weapons always). */
const LOOT_LABEL_NEAR = 2.5;
/** ...and are fully opaque inside this distance. */
const LOOT_LABEL_FULL = 1.4;
/** Allies closer than this (tiles) to the local hero are drawn see-through. */
const ALLY_OVERLAP = 0.9;
/** [camera-party] Teammates' name pills in a party fight: logical size and opacity. */
const ALLY_TAG_QUIET_SIZE = 3.4;
const ALLY_TAG_QUIET_ALPHA = 0.6;
/** [ally-level] An ally's level medal, relative to yours. */
const ALLY_BADGE_SCALE = 0.62;
/** [camera-party] Easing rate (1/s) of the quiet state, so tags do not pop as a fight starts or ends. */
const ALLY_QUIET_RATE = 3;
/** [hit-feel] Opacity of a teammate's hit rings / glints / traces (2 heroes), and with 4 up. */
const OTHERS_FX_DIM = 0.62;
const OTHERS_FX_DIM_CROWD = 0.4;
/** [readability] First theme floor of the lava act (Ateşin Kalbi). */
const HOT_THEME_FLOOR = 8;
/** [world-visual] Unexplored ambient: wall / floor tone under the opaque fog (map silhouette, no contents). */
// [world-light] Unexplored ground is a deep blue-grey, not black: rooms were
// ~60% black on screen (audit wave 10, land-14 / desk-20). Still opaque.
// [verdant] Per act (Yüzey deep forest, Derinlikler deep teal, Ateşin Kalbi
// warm umber) instead of one navy: [wall, floor, void] × rgb.
/** Beyond the map's edge: the act's void tone (FOG_BY_ACT void entry). */
const CLEAR_BY_ACT: readonly string[] = ['rgb(22,38,32)', 'rgb(16,34,42)', 'rgb(36,24,24)'];
const FOG_BY_ACT: ReadonlyArray<readonly number[]> = [
  [44, 66, 50, 30, 48, 38, 22, 38, 32],
  [34, 62, 66, 22, 44, 50, 16, 34, 42],
  // [fog-umber] Wall 56,38,34 (was 70,46,40): the brighter umber wall bands of unseen rooms read as muddy
  // brown boxes around the lit room; now the step over the void matches the other acts.
  [56, 38, 34, 44, 30, 28, 36, 24, 24],
];
/** [word-cap] Combat words ("Patlama!", "Yoruldu!") alive on one target at once. */
const LABELS_PER_TARGET = 2;
/** [word-crowd] Combat words alive within one crowded patch (world px, half sizes). */
const LABELS_PER_AREA = 3;
const LABEL_AREA_X = 46;
const LABEL_AREA_Y = 34;
/** [room-light] Flood steps: 4 cardinal (walk), then 4 diagonal (only to light corner walls). */
const ROOM_FILL_DX = [1, -1, 0, 0, 1, 1, -1, -1] as const;
const ROOM_FILL_DY = [0, 0, 1, -1, 1, -1, 1, -1] as const;
/** Explored but out of sight: the veil's opacity (0-255). Was 118, then 92 ([room-light]: explored rooms read as places, not shadows). */
const FOG_SEEN_ALPHA = 66;
/** Soft fog blur tap, in quarter-tile px (±): wider = softer edge. Was 3. */
const FOG_BLUR_TAP = 4;
/** [hi-res] Monster bodies the overlay pass can take per frame (the rest stay in the frame). */
const BODY_MAX = 64;
/** Boss silhouette ring opacity: at rest, during an open window, with a hero in front of it. */
const BOSS_RING_ALPHA = 0.3;
const BOSS_RING_ALPHA_EXPOSED = 0.5;
const BOSS_RING_ALPHA_COVERED = 0.52;
function actOfFloor(floor: number): number {
  return floor >= 8 ? 2 : floor >= 5 ? 1 : 0;
}
const PROJECTILE_LIGHT: Readonly<Record<string, string>> = {
  fireball: '#ff9a4a', holy_bolt: '#ffe9a8', spirit_bolt: '#9fe8ff', sniper_bolt: '#7dd3fc',
};
const SIGHT_OCTANTS: ReadonlyArray<readonly [number, number, number, number]> = [
  [1, 0, 0, 1], [0, 1, 1, 0], [0, -1, 1, 0], [-1, 0, 0, 1],
  [-1, 0, 0, -1], [0, -1, -1, 0], [0, 1, -1, 0], [1, 0, 0, -1],
];

// ---------- Combat juice ----------

/** Hero reaction poses (HeroSprites: hurt, revive, levelup, settle), ms. */
const HURT_POSE_MS = 220;
/** [dash-feel] The roll's pose clock (its server length) and the landing squash. */
const DODGE_POSE_MS = DODGE_DURATION_TICKS * TICK_MS;
const LAND_SQUASH_MS = 140;
const REVIVE_POSE_MS = 640;
const LEVEL_POSE_MS = 720;
const SETTLE_POSE_MS = 340;
/** Start of a run: body thrown forward, cape and hair lag (walk trail bucket). */
const BURST_MS = 200;
/** Hit tint: white for the first moment, then a red that fades. */
const HIT_RED_MS = 300;
/** Soft halo behind the hero after a level up / revive (cached glow sprite). */
const LEVEL_HALO_MS = 1100;

/** Afterimage samples kept per hero during a dodge: world x, y, pose phase, spin angle. */
const TRAIL_LEN = 6;
const TRAIL_STRIDE = 4;
const TRAIL_EVERY_MS = 30;
/**
 * [roll-anim] (10 Ara 2026, sahibi: "takla animasyonunu çok daha iyi hale getirelim") The roll's
 * clock, as a share of its server length: push-off crouch (dive frame), then the tucked ball turns
 * one full smooth turn (eased like the front-loaded speed) with a small hop, then the landing frame.
 */
const ROLL_DIVE = 0.13;
const ROLL_LAND = 0.8;
/** Hop of the ball at the middle of the turn (px above its rest; the shadow stays on the floor). */
const ROLL_HOP_PX = 3.2;
/** A roll edge this soon after the last roll's pose is the same roll re-anchored, not a new one. */
const ROLL_REARM_MS = 120;
/** Seen-through body during the i-frames, and the shimmer's strength and speed (rad/ms). */
const ROLL_BODY_ALPHA = 0.88;
const ROLL_SHIMMER = 0.22;
const ROLL_SHIMMER_W = 0.045;

type HeroAnim = {
  atkStart: number; castStart: number; wasAttacking: boolean; prevCd: number;
  /** [predict] Own swing drawn ahead of the server: press seen, start time, chain step guessed. */
  predAtkSeen: number; predAtkAt: number; predChain: number;
  /** [touch-attack] A press waiting for the cooldown (until this time), and the tick our own predicted swing landed on. */
  predWantUntil: number; predSwingTick: number;
  /** The strike smear of the current swing has been spawned. */
  smeared: boolean;
  deathAt: number; reviveAt: number; popAt: number; level: number; wasAlive: boolean; seen: boolean;
  /** Level-up edge (cheer pose) and the moment the hero stopped walking (cape settle). */
  levelAt: number; stopAt: number;
  /** The moment the hero started walking (start-burst trail bucket). */
  moveAt: number;
  prevWalk: number; prevMoving: boolean;
  /** [walk] Drawn speed (tiles/s), ground covered (tiles) and the frame they were last stepped in. */
  speed: number; walkDist: number; walkFrame: number;
  /** [cast-fx] Second skill's cooldown last seen (its jump = the skill fired). */
  prevCd2: number;
  /** [blend] Pose drawn last frame, and the pose fading out since blendAt. */
  lastAction: number; lastPhase: number; lastFrame: number; blendAt: number; blendAction: number; blendPhase: number;
  /** Dodge start (the roll plays dive → spinning ball → land from it), and the ball's turn now. */
  dodgeAt: number; wasDodging: boolean; spin: number;
  /** [skill-fx] What the last cast was: 0 ability (E), 1 second skill (C), 2 ultimate (F). */
  castKind: number;
  /** [dash-feel] Roll's end: the landing squash and dust ring play from it. */
  landAt: number;
  /** Dodge afterimages: ring buffer of tile-corner world positions + phase. */
  trail: Float32Array; trailHead: number; trailN: number; trailAt: number;
  /** [coop] Son nefes: the longest bleed seen this time down (countdown ring), ruh edges. */
  bleedMax: number; wasGhost: boolean; ghostAt: number; ghostX: number; ghostY: number;
};

/**
 * Per-entity reaction clock, created once when an entity is first seen and
 * reused for its lifetime. Everything here is a timestamp or a number, so the
 * render loop only reads and writes fields.
 */
type EntityReact = {
  hitAt: number;
  hitDX: number;
  hitDY: number;
  /** 0..1 how hard the last hit was, relative to max HP. */
  hitPow: number;
  hitCrit: boolean;
  facing: Direction;
  flipAt: number;
  spawnAt: number;
  strikeAt: number;
  phase: string;
  stagger: number;
  /** When the local player last damaged it — kill credit. */
  localHitAt: number;
  /** [boss-numbers] When a boss's last hit flash started (flashes are spaced, see BOSS_FLASH_GAP_MS). */
  flashAt: number;
  dead: boolean;
  /** [anim] Last hit came from the local player (longer, brighter flash). */
  hitLocal: boolean;
  /** [anim] Footfall counter seen last frame (heavy steps raise dust). */
  step: number;
  /** [anim] Boss open window seen last frame: 0 none, 1 exhaust, 2 break. */
  exposed: number;
  /** [anim] Body lift last frame (death drop starts there). */
  lift: number;
  /** [boss-pose] When the last phase change (roar beat) started, and the phase seen last frame. */
  rearAt: number;
  bossPhase: number;
  /** [boss-pose] Smoothed casting crouch (0..1) while the boss arms ground dangers. */
  cast: number;
  /** [hit-predict] When a predicted local impact flinched it (the server's hit then does not replay it). */
  predHitAt: number;
  /** [alert-hop] When it noticed a hero (target null → someone), and whether it had one last frame (-1 = not seen yet). */
  alertAt: number;
  hadTarget: number;
  /** [heavy-tell] The heavy shape seen last frame (kind, progress, world px, angle, arc); kind 0 = none. */
  tellKind: number;
  tellP: number;
  tellX: number;
  tellY: number;
  tellR: number;
  tellAng: number;
  tellArc: number;
};

/** [hero-over-boss] Dark pool behind a hero standing on the boss (logical px, peak opacity) and the light rim's opacity. */
const HERO_POOL_W = 40;
const HERO_POOL_H = 52;
const HERO_POOL_ALPHA = 0.62;
const HERO_RIM_ALPHA = 0.9;
/** [boss-pose] Phase-change rear-up: rise, hold, come down (ms). */
const REAR_UP_MS = 280;
const REAR_HOLD_MS = 520;
const REAR_DOWN_MS = 360;
/** [boss-pose] Casting crouch: how far a fully armed danger bends the boss, and how fast it follows (1/s). */
const BOSS_CAST_DEPTH = 0.9;
const BOSS_CAST_RATE = 6;
/**
 * [boss-slam] "The boss only seems to move" (owner, 8 Dec 2026): a signature
 * move now gathers (warm motes rise round the body while a danger arms, from
 * this much charge) and lands (a ground ring, dust and a short camera beat when
 * the armed danger goes off). The lunge lasts longer than a mob's strike.
 */
const BOSS_CHARGE_FROM = 0.3;
const BOSS_CHARGE_MOTES = 26;
const BOSS_STRIKE_MS = 340;
const BOSS_SLAM_COLOR = '#ffb04a';
/** [boss-pose] Idle heave of bosses and of big painted monsters (box size ≥ BIG_MONSTER_SIZE). */
const BOSS_BREATH = 1;
const BIG_MONSTER_BREATH = 0.5;
const BIG_MONSTER_SIZE = 1.4;

/** Hit flash and squash length (ms). */
const HIT_REACT_MS = 170;
const FLIP_MS = 170; // [anim] narrow → swap → widen
const SPAWN_MS = 420;
/** [alert-hop] A monster that notices a hero starts: a short hop and a half rear-up (ms, logical px, rear share). */
const ALERT_MS = 380;
const ALERT_HOP = 5;
const ALERT_REAR = 0.4;
const STRIKE_MS = 200;
/** How long after your last hit a death still counts as your kill. */
const KILL_CREDIT_MS = 1800;
/** Kills closer than this chain into a multikill. */
const MULTIKILL_MS = 650;
/** A streak breaks after this long without a kill. */
const STREAK_MS = 3500;
/** Boss-hit screen flashes: at most one per this many ms, and faint. */
const BOSS_FLASH_GAP_MS = 320;
const MULTIKILL_WORDS: readonly string[] = ['', '', 'Çifte!', 'Üçlü!', 'Dörtlü!', 'Katliam!'];
const MULTIKILL_COLORS: readonly string[] = ['', '', '#fde68a', '#fdba74', '#fb7185', '#f472b6'];
const STREAK_WORDS: readonly string[] = ['5 Seri!', '10 Seri!', '15 Seri!', '20 Seri!', '25 Seri!', '30 Seri!'];

// Impact colours per damage type (constant arrays: ParticleSystem.burst keeps references).
const SPARK_PHYS: readonly string[] = ['#ffffff', '#fef3c7', '#fde68a', '#fbbf24'];
const SPARK_CRIT: readonly string[] = ['#ffffff', '#fde047', '#fb923c', '#fef3c7'];
const SPARK_FIRE: readonly string[] = ['#fff7ed', '#fdba74', '#fb923c', '#ea580c'];
const SPARK_ICE: readonly string[] = ['#ffffff', '#e0f2fe', '#7dd3fc', '#38bdf8'];
const SPARK_POISON: readonly string[] = ['#ecfccb', '#a3e635', '#a78bfa', '#7c3aed'];
const SPARK_HOLY: readonly string[] = ['#ffffff', '#fef9c3', '#fde68a', '#facc15'];
// Footstep / death dust: mid stone tones only. A light grey picked up the soft
// dot's hot centre and halo and read as white puffs in a fight.
const DUST: readonly string[] = ['#8f877e', '#6f6760', '#7d746b'];
const HIT_FLASH_MAX = 0.45;
const GHOST_MOTES: readonly string[] = ['#bfdbfe', '#93c5fd', '#dbeafe'];
/** "0".."60": countdown digits without building a string per frame. */
/** [revive-key] Revive prompt over a downed ally: key cap + verb (static strings, no per-frame allocation). */
const REVIVE_VERB = 'Basılı Tut · Kaldır';
const REVIVE_VERB_HOLDING = 'Kaldırılıyor…';
const REVIVE_TOUCH_CAP = '✚';
const STAIRS_ACCENT = '#38bdf8';
const SECONDS_TEXT: readonly string[] = Array.from({ length: 61 }, (_, i) => String(i));
const SPAWN_MOTES: readonly string[] = ['#c4b5fd', '#a78bfa', '#e9d5ff', '#ffffff'];
const LEVEL_MOTES: readonly string[] = ['#fef08a', '#fde047', '#ffffff', '#fbbf24'];
const REVIVE_MOTES: readonly string[] = ['#bbf7d0', '#86efac', '#ffffff', '#fef9c3'];
const RING_COLOR: Readonly<Record<string, string>> = {
  physical: '#fef3c7', fire: '#fb923c', ice: '#7dd3fc', poison: '#a3e635', holy: '#fde68a',
};
/** [hit-pop] Impact flare size (logical px) for a plain hit (+ up to 3 with weight), crit/finisher, and a teammate's scale; your plain flare's colour. */
const HIT_POP_SIZE = 7;
const HIT_POP_BIG = 12;
const HIT_POP_OTHER = 0.62;
const HIT_POP_LOCAL = '#fff1c2';
/** [hit-pop] Struck body: squash, then a small stretch back (ms), and the hero's red edge (peak alpha range, decay /s). */
const HIT_SQUASH_MS = 230;
/** [hit-pop] Your plain hit's flash peak on a monster (crit / finisher: 1). */
const HIT_FLASH_PEAK = 0.78;
const HURT_EDGE_MIN = 0.22;
const HURT_EDGE_MAX = 0.6;
const HURT_EDGE_DECAY = 1.9;
const HURT_POP_COLOR = '#ff7a59';
const HURT_EDGE_SCALE = 1.3;
const CLASS_SPARK: Readonly<Record<string, string>> = {
  warrior: '#f87171', mage: '#c084fc', archer: '#4ade80', healer: '#facc15', rogue: '#22d3ee', alchemist: '#a3e635',
};
/** Teammate ring / name-pill colours by party slot (the local hero keeps gold). */
const PARTY_RING_COLORS: readonly string[] = ['#38bdf8', '#f472b6', '#4ade80', '#c084fc'];
const PARTY_TAG_EDGE: readonly string[] = ['rgba(56,189,248,0.6)', 'rgba(244,114,182,0.6)', 'rgba(74,222,128,0.6)', 'rgba(192,132,252,0.6)'];
/** Incorporeal monsters dissolve upward instead of shattering onto the floor. */
const GHOST_DEATH = new Set<string>(['wraith', 'phantom', 'frost_spirit', 'void_leech', 'cursed_skull']);
const DIR_ANGLE: Readonly<Record<Direction, number>> = { right: 0, down: Math.PI / 2, left: Math.PI, up: -Math.PI / 2 };
/**
 * [hit-fx] (10 Ara 2026, sahibi: "vuruş animasyonları da iyileştirmemiz gerek") Your own hits carry
 * your class's mark on top of the damage-type sparks: steel shards and a heavy shock arc (Savaşçı),
 * a crossing twin cut (Haydut), a streak that runs on through the target (Okçu), arcane motes and a
 * violet ring (Büyücü), acid droplets thrown up (Simyacı), a gold star glint (Şifacı). Long-lived
 * arrays: ParticleSystem.burst keeps the reference.
 */
const HIT_STEEL: readonly string[] = ['#ffffff', '#fecaca', '#e5e7eb'];
const HIT_ARCANE: readonly string[] = ['#ddd6fe', '#a78bfa', '#ffffff'];
const HIT_ACID: readonly string[] = ['#ecfccb', '#bef264', '#84cc16'];
const HIT_HOLY: readonly string[] = ['#fffbeb', '#fde68a', '#ffffff'];
const HIT_LEAF: readonly string[] = ['#f0fdf4', '#86efac', '#ffffff'];
const HIT_SHADOW: readonly string[] = ['#ecfeff', '#67e8f9', '#ffffff'];

/** [fps] Shake noise in [-0.5, 0.5] that changes on a fixed 60 Hz step, not per
 *  rendered frame: a fresh Math.random() each frame buzzed 4× faster at 240 Hz. */
function shiver(nowMs: number, salt: number): number {
  const v = Math.sin(Math.floor(nowMs * 0.06) * 12.9898 + salt * 78.233) * 43758.5453;
  return v - Math.floor(v) - 0.5;
}

/** [hit-pop] Struck-body spring: 1 at the blow, crosses 0 at a third, a ~20 % stretch back, 0 by HIT_SQUASH_MS. */
function hitSquash(sinceMs: number): number {
  if (sinceMs < 0 || sinceMs >= HIT_SQUASH_MS) return 0;
  const u = sinceMs / HIT_SQUASH_MS;
  const fall = 1 - u;
  return Math.cos(u * Math.PI * 1.5) * fall * Math.sqrt(fall);
}

function decay01(sinceMs: number, lenMs: number): number {
  if (sinceMs < 0 || sinceMs >= lenMs) return 0;
  return 1 - sinceMs / lenMs;
}

/** Heroes on screen whose name tag is drawn (max party size plus margin). */
const MAX_NAME_TAGS = 8;
/** Render sections timed under `?perf=1` (order = index passed to `ps`). */
/** [predict] A server swing this soon after a predicted one is that swing, not a new one (ms). */
const PREDICT_SWING_CONFIRM_MS = 300;
/**
 * [hit-predict] A melee swing's impact, drawn before the server answers: on the
 * swing's strike frame the monsters surely inside the cut flinch, spark, and the
 * hit freezes a beat (damage and numbers still come from the server ~1 RTT
 * later, and then do not replay the flinch). Without it the enemy reacted after
 * the predicted swing had already finished.
 */
const PRED_IMPACT_DELAY_MS = 75;
/** A server hit this soon after a predicted impact on the same monster is that impact. */
const PRED_IMPACT_CONFIRM_MS = 450;
/**
 * The prediction uses the server's own hit test (slash circle vs monster circle),
 * shrunk by this many tiles: the predicted position drifts a little from the
 * server's, and a near miss shown as a hit reads worse than a late hit.
 */
const PRED_IMPACT_MARGIN = 0.15;
/** Most monsters flinched by one predicted swing. */
const PRED_IMPACT_MAX = 4;

const PERF_SECTIONS = ['update', 'tiles', 'light', 'ground-fx', 'monsters', 'players', 'fx', 'fog', 'particles', 'overlay', 'post', 'blit', 'text', 'hero-overlay'] as const;

/** [engine-life] Kalite kademesinin hafızası motorlar arasında yaşar. */
let sessionGovernor: QualityGovernor | null = null;

/** [boss-door] Bekleyen boss bu uzaklığın (karo²) içinde ve görünüyorsa kadraja alınır. */
const BOSS_DOOR_FRAME_SQ = 11 * 11;

/** @public Loaded with a dynamic import in useGameLoop. */
export class GameRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly offscreen: HTMLCanvasElement;
  private readonly offCtx: CanvasRenderingContext2D;
  private readonly camera: Camera;
  private readonly sprites: SpriteRenderer;
  private readonly particles: ParticleSystem;
  /** [ult-fx] Each ultimate's staged cinematic (UltFx). */
  private readonly ultFx: UltFx;
  /** [hit-fx] The local hero's class (its hits carry the class mark). */
  private localHeroClass: PlayerClass | null = null;
  /** [skill-fx] Class sigil under every cast (E, C, F). */
  private readonly castFx = new CastFx();
  private readonly damageNumbers: DamageNumber[] = [];
  private fogGrid: FogState[][] = [];
  private animFrame = 0;
  private animTimer = 0;
  /** True on the display frame where animFrame advanced (8 Hz emitters key off it). */
  private animStep = false;
  /** Fixed-rate clock for per-frame particle emitters (s). */
  private emitClock = 0;
  /** True on frames where the fixed 60 Hz emitter clock ticked. */
  private emit60 = false;
  private firstRender = true;
  // [camera-guide] in-world guidance (objective chevron, door glints, aggro pops, teammate arrows)
  private readonly guide = new GameGuide();
  /** Awake monsters near the local hero this frame (camera framing + guidance). */
  private threatNear = 0;
  private cameraFloor = -1;

  // Mobile detection
  private readonly isMobile: boolean;
  private logicalWidth: number;
  private logicalHeight: number;
  private renderScale: number;
  private readonly devicePixelRatio: number;

  // Quality system
  private quality: QualityLevel = 'high';
  private readonly governor: QualityGovernor;

  // Fog cache
  private fogCacheDirty = true;
  /** [room-light] Flood-fill scratch (sized to the dungeon on first use) and its generation stamp. */
  private roomFillQueue = new Int32Array(0);
  private roomFillMark = new Uint32Array(0);
  private roomFillGen = 0;
  private roomFillRecast = 0;

  // Cache to track entity states for flash effects
  private readonly prevHp: Map<string, number> = new Map();

  // Server-provided damage metadata keyed by targetId — consumed once then cleared
  private readonly pendingDamageMeta: Map<string, { isCrit?: boolean; isHeal?: boolean; damageType?: DamageType; kx?: number; ky?: number; shake?: number; value?: number; sourceId?: string; _ts: number }> = new Map();

  // Frame timing for FPS cap
  private lastFrameTime = 0;
  /** Display refresh period estimate (ms), see the frame cap in render(). */
  private vsyncMs = 16.7;

  // Screen flash effect
  // Hybrid aim — set each frame by the game loop; null = auto-targeting.
  private aimAngle: number | null = null;
  // [aim] Pointer, held skill and the local hero's drawn centre (world px) for AimFx.
  private pointerFx = -1;
  private pointerFy = -1;
  private aimHeld: AimSlot | null = null;
  private aimDistTiles = -1;
  private localHeroWX = 0;
  private localHeroWY = 0;
  private readonly aimView: AimView = {
    hx: 0, hy: 0, angle: null, px: 0, py: 0, has: false, dist: 0, held: null, zoom: 1,
  };

  // Accessibility
  private shakeScale = 1;
  /** [hitstop-hold] Önceki kare vuruş donmasındaydı. */
  private thawFrame = false;
  private flashEnabled = true;
  private ambientEnabled = true;
  private highContrastTelegraph = false;
  // ── Crisp text pass (WorldText) ──
  /** In-world words, drawn after the frame is scaled, at the screen's own density. */
  private readonly worldText = new WorldText();
  /** Takım işaretleri, uyumlar, takım odaları (renderer/CoopFx.ts). */
  private readonly coopFx = new CoopFx();
  /** Name tag level suffix per level ("Sv 3"), built once. */
  private readonly levelTags: string[] = [];
  /** Device px per CSS px of the visible canvas (WorldText's size clamps). */
  private canvasDpr = 1;
  /** Is this tile in sight right now? Text over the fog would give away what it hides. */
  private isTileLit(x: number, y: number): boolean {
    return this.fogGrid[Math.floor(y)]?.[Math.floor(x)] === 2;
  }
  /** Bound once: handed to Features.renderChestsOver every frame without a closure. */
  private readonly isTileLitFn = (x: number, y: number): boolean => this.isTileLit(x, y);

  /**
   * [item-art] Painted pickups again at screen resolution (hi-res pass), over
   * the frame's softer copy; glow, sparkle and names stay in the frame.
   */
  private renderLootArtOver(ctx: CanvasRenderingContext2D, lootEntries: LootState[], camX: number, camY: number): void {
    for (let i = 0; i < lootEntries.length; i++) {
      const loot = lootEntries[i];
      if (loot.type === 'weapon' || !this.isTileLit(loot.position.x, loot.position.y)) continue;
      const lio = this.interp.out;
      const lHas = this.interp.sample(loot.id);
      const wx = (lHas ? lio.x : loot.position.x) * TILE_SIZE;
      const wy = (lHas ? lio.y : loot.position.y) * TILE_SIZE;
      if (!this.camera.isVisible(wx, wy, TILE_SIZE, TILE_SIZE)) continue;
      this.sprites.drawLootArt(ctx, wx - camX, wy - camY, loot.type, this.animFrame);
    }
  }
  private levelTag(level: number): string {
    let t = this.levelTags[level];
    if (t === undefined) { t = `Sv ${level}`; this.levelTags[level] = t; }
    return t;
  }

  private screenFlashAlpha = 0;
  private screenFlashColor = '#ffffff';

  // Boss room state
  private wasBossPhase = false;

  // Ambient dust timer
  private dustSpawnTimer = 0;

  // Torch positions cache (rebuilt when fog changes)
  private torchPositions: Array<{ x: number; y: number; tx: number; ty: number }> = [];
  private torchCacheTick = -1;

  // Film grain noise canvases (pre-generated pool, cycled to avoid per-frame createImageData)
  private grainCanvases: HTMLCanvasElement[] = [];
  private grainCanvas: HTMLCanvasElement | null = null;
  private grainIndex = 0;
  private readonly grainPatterns: (CanvasPattern | null | undefined)[] = [];
  private grainPhase = 0;

  // Low HP vignette pulse timer
  private lowHpPulseTimer = 0;
  /** [hit-pop] Red edge after a hit on the local hero: strength (decays) and the blow's direction. */
  private hurtEdge = 0;
  private hurtEdgeX = 0;
  private hurtEdgeY = 0;

  // Torch flame animation frame
  private torchFlameFrame = 0;
  private torchFlameTimer = 0;

  // Cached vignette canvases (avoid creating gradients every frame)
  private vignetteCanvas: HTMLCanvasElement | null = null;
  private redVignetteCanvas: HTMLCanvasElement | null = null;

  // Cleanup counter to avoid checking prevHp/prevEntityPositions every frame
  private entityCleanupCounter = 0;

  // Pre-rendered torch light canvas (avoids createRadialGradient per torch per frame)
  private _torchLightCanvas: HTMLCanvasElement | null = null;
  // Light map: ambient darkness with lights added in, multiplied over the world.
  private lightCanvas: HTMLCanvasElement | null = null;
  private lightCtx: CanvasRenderingContext2D | null = null;
  private readonly lightSprites: Map<string, HTMLCanvasElement> = new Map();

  private lastFrameAt = 0;

  // Pre-created radial gradient canvas for fog (avoids creating gradients per-frame)
  private fogGradientCanvas: HTMLCanvasElement | null = null;

  // Soft-fog buffer: one pixel per tile, upscaled with smoothing on. See renderFogSoft.
  private fogBuffer: HTMLCanvasElement | null = null;
  private fogBufferCtx: CanvasRenderingContext2D | null = null;
  private fogBufferImage: ImageData | null = null;
  /** [world-visual] 4 px per tile: the fog field upsampled, then blurred (renderFogSoft). */
  private fogMidA: HTMLCanvasElement | null = null;
  private fogMidACtx: CanvasRenderingContext2D | null = null;
  private fogMidB: HTMLCanvasElement | null = null;
  private fogMidBCtx: CanvasRenderingContext2D | null = null;
  private fogBufferW = 0;
  private fogBufferH = 0;

  // Pre-rendered vision falloff canvas (avoids createRadialGradient per player per frame)
  private visionFalloffCanvas: HTMLCanvasElement | null = null;
  private visionFalloffRadius = -1;

  // Environmental decorations. Blood used to be a separate circular buffer that
  // drew the same four pixels in the same colour and never faded; DecalSystem
  // replaces it and covers scorch, frost and craters too.
  private readonly decals = new DecalSystem();
  private boneFragments: Array<{ x: number; y: number; seed: number }> = [];
  private cobwebPositions: Array<{ x: number; y: number; corner: number }> = [];
  private floorCracks: Array<{ x: number; y: number; seed: number }> = [];
  private decorCacheFloor = -1; // track floor changes for clearing
  private waterDripTimer = 0;

  // Boss room entrance effect

  // Loot pickup flash
  private lootFlashAlpha = 0;
  private lootFlashColor = '#fbbf24';

  // Current vision radius (may be reduced by darkness modifier)
  private currentVisionRadius = VISION_RADIUS;

  // Fog noise animation timer

  // Freeze frame (hitstop) system
  private freezeFrameMs = 0;
  private prevEntityPositions: Map<string, { x: number; y: number }> = new Map();
  /** [smooth] This frame's sub-pixel scene shift (world px) and device px per world px of the pass being drawn. */
  private subX = 0;
  private subY = 0;
  /** Counts drawn frames (per-frame work inside multi-pass draws runs once). */
  private frameSerial = 0;
  /** [predict] Local hero's predicted walk, run once per frame. */
  private readonly predict = new LocalPredictor();
  /** [hit-predict] Pending predicted melee impact: when (nowMs), along which aim, 0 = none. */
  private predImpactAt = 0;
  /** [hit-predict] When that swing was pressed: a server hit on a monster since then beat the prediction. */
  private predSwingAt = 0;
  private predImpactCrit = false;

  /** [predict] When the own predicted roll burst was emitted (ms, performance clock). */
  private localRollFxAt = -1e9;
  private predictOk = false;
  /** Arrival time of the snapshot being drawn (rAF clock). */
  private lastArrivedAt = 0;
  private pxQ = 1;
  /**
   * [smooth] Where a moving body is drawn: its true position, snapped to the
   * device pixel of the pass (the scene is shifted by subX/subY). Floor
   * rounding put heroes on the world-pixel grid, 3-4 screen px a step, out of
   * phase with the camera: the hero shivered against the floor while walking.
   */
  /**
   * [cast-fx] A skill went off (cooldown jump, no socket event): a ground ring
   * in the class colour, a white inner ring, a short light column and sparks.
   * Yours full size; allies' dimmed by CombatFx.setDim like every other effect.
   */
  private castBurst(player: PlayerState, wx: number, wy: number, isLocal: boolean, secondary: boolean): void {
    const color = CLASS_STATS[player.class].color;
    const cx = wx + TILE_SIZE / 2;
    const fy = wy + TILE_SIZE - 1;
    const k = isLocal ? 1 : 0.7;
    // [skill-fx] The class sigil on the floor: every class casts in the same language, in its own mark.
    this.castFx.play(this.nowMs, player.class, cx, fy, secondary ? 1 : 0, isLocal ? 1 : this.othersFxDim, k);
    this.fx.setDim(isLocal ? 1 : this.othersFxDim);
    // The sigil carries the rim now: one thin class ring, the white inner ring, a slimmer column
    // (a wide pillar and the full-strength flash washed the hero out under the sigil).
    this.fx.ring(cx, fy, 3, (secondary ? 20 : 26) * k, secondary ? 0.3 : 0.38, color, 1.4, 0.5);
    this.fx.ring(cx, fy, 2, (secondary ? 13 : 17) * k, 0.26, '#ffffff', 1.2, 0.5);
    if (!secondary) this.fx.pillar(cx, fy, 7 * k, 30 * k, 0.3, color);
    this.fx.glint(cx, fy - 12, (secondary ? 9 : 12) * k, 0.24, '#ffffff');
    this.fx.setDim(1);
    if (QUALITY_PRESETS[this.quality].particles) {
      this.particles.burst(cx, fy - 6, isLocal ? 14 : 7, CAST_SPARKS[player.class] ?? CAST_SPARKS_DEFAULT,
        30, 80, 1, 2.2, 0.25, 0.5, -30, 0.9, -Math.PI / 2, Math.PI * 1.6, CAST_SHAPE[player.class] ?? 'square', isLocal ? 1 : 2);
    }
  }

  /** [hero-size] save() + scale about the feet of the hero tile at (x, y); the caller restores. */
  private heroScaleOn(ctx: CanvasRenderingContext2D, x: number, y: number): void {
    const pcx = x + TILE_SIZE / 2, pcy = y + TILE_SIZE;
    ctx.save();
    ctx.translate(pcx, pcy);
    ctx.scale(HERO_GAME_SCALE, HERO_GAME_SCALE);
    ctx.translate(-pcx, -pcy);
  }

  private bodyX(wx: number, camX: number): number {
    const q = this.pxQ;
    return this.subX + Math.round((wx - camX - this.subX) * q) / q;
  }

  private bodyY(wy: number, camY: number): number {
    const q = this.pxQ;
    return this.subY + Math.round((wy - camY - this.subY) * q) / q;
  }

  /** `?perf=1` measuring aid: the local hero and the floor as last drawn, in logical px. */
  debugHeroScreen(): { hx: number; hy: number; sx: number; sy: number } {
    const p = this.prevEntityPositions.get(this.localIdForFx);
    const z = this.camera.zoom, L = this.logicalWidth, H = this.logicalHeight;
    const camX = this.camera.scrollX, camY = this.camera.scrollY;
    const q = this.renderScale * z;
    const bx = p ? this.subX + Math.round((p.x * TILE_SIZE - camX - this.subX) * q) / q : 0;
    const by = p ? this.subY + Math.round((p.y * TILE_SIZE - camY - this.subY) * q) / q : 0;
    return {
      hx: (bx - this.subX - L / 2) * z + L / 2, hy: (by - this.subY - H / 2) * z + H / 2,
      sx: -(camX + this.subX) * z, sy: -(camY + this.subY) * z,
    };
  }

  /** [smooth] Snapshot interpolation of heroes and monsters (Interp.ts). */
  private readonly interp = new InterpBuffer();

  // Fog invalidation hash (tracks all player positions + vision radius)
  private _fogHash = 0;
  /** [perf] Tiles array the fog was last cast against (a door opening swaps it). */
  private fogTilesRef: TileType[][] | null = null;
  /** [perf] Bumped whenever the fog grid changes; the soft fog buffer is rebuilt only then. */
  private fogVersion = 0;
  private fogSoftKey = '';
  /** [smooth] Per-tile eased fog alpha (whole map), its size, and whether any tile is still easing. */
  private fogA: Float32Array | null = null;
  private fogAW = 0;
  private fogAH = 0;
  private fogEasing = false;
  private fogDt = 1 / 60;
  /** [verdant] Act whose unexplored tone the soft fog field uses. */
  private fogAct = 0;
  private fogSoftVersion = -1;

  // Bloom post-processing: two-pass ping-pong canvases at 1/4 resolution
  private bloomA: HTMLCanvasElement | null = null;
  private bloomACtx: CanvasRenderingContext2D | null = null;
  private bloomB: HTMLCanvasElement | null = null;
  private bloomBCtx: CanvasRenderingContext2D | null = null;
  private bloomC: HTMLCanvasElement | null = null;
  private bloomCCtx: CanvasRenderingContext2D | null = null;

  // Torch flicker: deterministic noise lookup (60 frames)
  private readonly torchFlicker: Float32Array = (() => {
    const arr = new Float32Array(60);
    for (let i = 0; i < arr.length; i++) {
      // Multi-octave noise for organic flicker
      const a = Math.sin(i * 0.73) * 0.5;
      const b = Math.sin(i * 1.37 + 1.1) * 0.3;
      const c = Math.sin(i * 2.1 + 0.3) * 0.2;
      arr[i] = a + b + c; // range ~[-1, 1]
    }
    return arr;
  })();

  // Ambient floor theme — computed per floor for themed atmosphere

  // Reusable light source object for nearest-torch calc (avoids allocation)
  private readonly _lightSrc: { dx: number; dy: number; strength: number } = { dx: 0, dy: 0, strength: 0 };

  /** Find nearest torch direction from entity world-space center. Mutates & returns reusable object (or null). */
  private computeNearestTorchLight(wx: number, wy: number): { dx: number; dy: number; strength: number } | null {
    if (this.torchPositions.length === 0) return null;
    let bestD2 = Infinity;
    let bestX = 0;
    let bestY = 0;
    for (let i = 0; i < this.torchPositions.length; i++) {
      const t = this.torchPositions[i];
      const dx = t.x - wx;
      const dy = t.y - wy;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestX = dx;
        bestY = dy;
      }
    }
    // 80px radius max effect
    if (bestD2 > 80 * 80) return null;
    const s = 1 - Math.sqrt(bestD2) / 80;
    this._lightSrc.dx = bestX;
    this._lightSrc.dy = bestY;
    this._lightSrc.strength = s;
    return this._lightSrc;
  }

  // Last known monster position+color — used to emit death FX when server drops a dead monster from state
  // Previous-frame flags for edge-triggered VFX. See detectStateTransitions.
  /**
   * Per-player animation clock. `attacking` only says an attack is in progress;
   * the swing needs to know when it began to play anticipation → strike →
   * follow-through. Records are allocated once per player and reused.
   */
  private readonly heroAnim: Map<string, HeroAnim> = new Map();
  /** Where and when the last ultimate fired, so its caster plays the cast pose. */
  private ultCastX = 0;
  private ultCastY = 0;
  private ultCastAt = -1e9;
  private readonly prevPlayerFlags: Map<string, {
    dodging: boolean; alive: boolean; abilityCd: number; stun: number;
    abilityActive: boolean; comboTier: number;
  }> = new Map();
  /** Throttles elemental ground marks — see queueDamageMeta's consumer. */
  private elementalHitCount = 0;

  private readonly prevMonsterFlags: Map<string, {
    enraged: boolean; shield: boolean; phased: boolean; stun: number; casting: boolean;
    phase: string;
  }> = new Map();

  private readonly prevMonsterSnapshot: Map<string, { x: number; y: number; type: string; isBoss: boolean; facing: Direction; isElite: boolean }> = new Map();
  // Client-side dying entities for squash+spin animation (2 ticks ~100ms)
  private readonly dyingEntities: Array<{
    x: number; y: number; type: string; color: string;
    elapsed: number; duration: number; isBoss: boolean;
    facing: Direction; isElite: boolean; tipDir: number;
  }> = [];

  /** Haydut / Simyacı skill visuals: ground zones, dash ghosts, flask bursts. */
  private readonly classFx: ClassFx;
  /** [blast-read] Fuses, armed bombs and the blasts they end in. */
  private readonly blastFx: BlastFx;

  // ---------- Combat juice ----------
  /** Impact rings, crit glints, weapon smears, light pillars, death shards. */
  private readonly fx = new CombatFx();
  private readonly reacts = new Map<string, EntityReact>();
  /** OS or in-game reduced-motion: no shake/punch/flash, gentler squash, shorter hitstop. */
  private reducedMotion = false;
  private readonly memoryFx = new MemoryFx(); // [memory]
  /** When this floor's first frame was drawn; monsters appearing later spawn in. */
  private floorShownAt = 0;
  private floorShownFloor = -1;
  private lastBossFlashAt = -1e9;
  private multiKillAt = -1e9;
  private multiKillCount = 0;
  private streakCount = 0;
  private lastKillAt = -1e9;
  private localIdForFx = '';
  /** [revive-key] Local hero is standing in a co-op run (revive prompt), and a touch screen is in use. */
  private localCanRevive = false;
  /** The "Aşağı İn" prompt is up: the stairs' own name tag steps aside. */
  private byStairs = false;
  private readonly touchHint = typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;
  /** Frame clock in ms, read by every reaction curve this frame. */
  private nowMs = 0;
  /** [heavy-tell] Landing flash pool (world px, struct of arrays). */
  private readonly hfX = new Float32Array(HEAVY_FLASH_N);
  private readonly hfY = new Float32Array(HEAVY_FLASH_N);
  private readonly hfR = new Float32Array(HEAVY_FLASH_N);
  private readonly hfAng = new Float32Array(HEAVY_FLASH_N);
  private readonly hfArc = new Float32Array(HEAVY_FLASH_N);
  private readonly hfKind = new Uint8Array(HEAVY_FLASH_N);
  private readonly hfBoss = new Uint8Array(HEAVY_FLASH_N);
  private readonly hfAt = new Float64Array(HEAVY_FLASH_N).fill(-1e9);
  private hfNext = 0;
  /** [heavy-tell] Arming ticks left per ground danger, last frame. */
  private readonly dangerArmSeen = new Map<string, number>();
  /** Room dressing (props, ground marks, wall pieces, decor lights) for the floor. */
  private readonly decor = new Decor();
  /** [floor-life] Swaying plants, drifting lights and the small animals that run from the party. */
  private readonly floorLife = new FloorLife();
  /** Floors, walls and dressing baked into chunks; see GroundCache. */
  private readonly ground = new GroundCache();
  /** Doors, stairs and chests — the tiles that change during a floor. */
  private readonly features = new Features();
  /** Seconds since start, smooth (flicker and atmosphere run on this, not animFrame). */
  private worldTime = 0;
  /** State for the ground fallback below; set right before GroundCache.render. */
  private groundState: GameState | null = null;
  private groundCamX = 0;
  private groundCamY = 0;
  /** Per-tile drawing for a chunk that could not be baked this frame. */
  private readonly groundFallback = (tx0: number, ty0: number, tx1: number, ty1: number): void => {
    const state = this.groundState;
    if (!state) return;
    const tiles = state.dungeon.tiles;
    for (let ty = ty0; ty < ty1; ty++) {
      const row = tiles[ty];
      if (!row) continue;
      for (let tx = tx0; tx < tx1; tx++) {
        const tile = row[tx];
        if (tile === undefined || tile === 'void') continue;
        this.sprites.drawTile(
          this.offCtx, tx * TILE_SIZE - this.groundCamX, ty * TILE_SIZE - this.groundCamY,
          tile === 'wall' ? 'wall' : 'floor', false, tx, ty,
          tiles, state.dungeon.width, state.dungeon.height, this.animFrame,
        );
      }
    }
    // [world-visual] the same smooth edges a baked chunk gets (GroundShade).
    const g = this.offCtx;
    g.save();
    g.translate(-this.groundCamX, -this.groundCamY);
    shadeGround(g, tiles, state.dungeon.width, state.dungeon.height, tx0, ty0, tx1, ty1, this.sprites.getTheme(), paintedAct(this.sprites.getThemeFloor()));
    g.restore();
  };

  constructor(canvas: HTMLCanvasElement) {
    installCanvasShims();
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not get 2D context');
    this.ctx = ctx;

    // Detect mobile and DPR
    this.isMobile = typeof window !== 'undefined' && (
      window.innerWidth < 768 || ('ontouchstart' in window && navigator.maxTouchPoints > 0)
    );
    this.devicePixelRatio = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 3) : 1;

    // Set logical resolution based on device
    this.logicalWidth = this.isMobile ? LOGICAL_WIDTH_MOBILE : LOGICAL_WIDTH_DESKTOP;
    this.logicalHeight = this.isMobile ? LOGICAL_HEIGHT_MOBILE : LOGICAL_HEIGHT_DESKTOP;

    // Offscreen canvas for logical resolution rendering
    this.offscreen = document.createElement('canvas');
    // The frame is still laid out in logical pixels; the backing store is denser
    // so painted textures keep their detail instead of collapsing to 16 px.
    this.renderScale = this.isMobile ? 2 : HD;
    this.offscreen.width = this.logicalWidth * this.renderScale;
    this.offscreen.height = this.logicalHeight * this.renderScale;
    const offCtx = this.offscreen.getContext('2d');
    if (!offCtx) throw new Error('Could not get offscreen 2D context');
    this.offCtx = offCtx;
    loadPaintedWorld();
    initEntityArt();

    this.camera = new Camera(this.logicalWidth, this.logicalHeight);
    this.sprites = new SpriteRenderer();
    this.particles = new ParticleSystem();
    this.ultFx = new UltFx(this.fx, this.particles);
    warmCastSigils();
    this.blastFx = new BlastFx(this.fx, this.particles, {
      scorch: (wx, wy, scale) => this.addScorch(wx, wy, scale),
      kick: (k) => this.camera.shake(2.6 * k, 180 + 60 * k),
    });
    this.classFx = new ClassFx(this.particles, this.sprites, this.camera, {
      onBrewBlast: (wx, wy, radiusPx) => {
        this.triggerScreenFlash('#d9f99d', 0.2);
        this.camera.shake(3.5, 260);
        this.addScorch(wx, wy, radiusPx / 22);
      },
      // [skill-fx] Gölge Adımı: one long shadow cut from where the rogue left to
      // where they landed, a white core inside a cyan blade and a ring at each end.
      onDash: (fx0, fy0, fx1, fy1) => {
        const dx = fx1 - fx0, dy = fy1 - fy0;
        const len = Math.sqrt(dx * dx + dy * dy);
        if (len < 4) return;
        const ang = Math.atan2(dy, dx);
        this.fx.smear(SMEAR_THRUST, fx0, fy0, ang, 0, len + 10, 5, 0.26, '#67e8f9');
        this.fx.smear(SMEAR_THRUST, fx0 + dx * 0.15, fy0 + dy * 0.15, ang, 0, len * 0.85, 2, 0.2, '#ffffff');
        this.fx.ring(fx0, fy0 + 4, 3, 16, 0.3, '#164e63', 2, 0.55);
        this.fx.ring(fx1, fy1 + 4, 3, 22, 0.32, '#67e8f9', 2, 0.55);
      },
      // Hamleler: a perfect dodge freezes a breath of time; a parry rings off the shield.
      onMove: (kind, wx, wy, mine) => {
        const color = kind === 'perfect' ? '#a5f3fc' : '#fde68a';
        this.fx.ring(wx, wy + 4, 4, kind === 'perfect' ? 30 : 24, 0.4, color, 2, 0.55);
        this.fx.glint(wx, wy - 14, 10, 0.3, '#ffffff');
        if (mine) {
          this.hitstop(kind === 'perfect' ? 70 : 90);
          if (kind === 'parry') this.camera.shake(2.4, 140);
          haptic(kind);
        }
      },
    });

    // Starting tier from what the device reports; the governor adapts it. [engine-life] One governor per page:
    // a new floor's engine keeps the tier the device settled on (each floor used to stutter its way down again).
    sessionGovernor ??= new QualityGovernor(estimateTier(this.isMobile));
    this.governor = sessionGovernor;
    this.governor.reset(performance.now());
    this.quality = this.governor.tier;
    this.particles.setMaxParticles(QUALITY_PRESETS[this.quality].particleMax);
    this.particles.setSoft(this.quality !== 'low'); // [world-visual]
    // [bake-lean] [lean-hud] A device that starts on low never passes through applyTier.
    setHeroWarmLean(this.quality === 'low');
    perfTier.low = this.quality === 'low';
    // [camera-guide] Base zoom per device / orientation is set in resizeCanvas().
    // Keyboard hints only where there is a keyboard.
    this.guide.hintsEnabled = !this.isMobile;

    // Pre-create fog gradient canvas
    this.createFogGradientCanvas();

    // Pre-create film grain canvas
    this.createGrainCanvas();

    // Pre-create bloom canvases (1/4 resolution)
    this.createBloomCanvases();

    // Development only: lets the screenshot/perf scripts find the hero.
    // `?perf=1` also exposes it in a production build, with per-section frame
    // timings (scripts/perf-bench.mjs reads `__dmPerf`).
    const perfFlag = typeof window !== 'undefined' && /[?&]perf=1\b/.test(window.location.search);
    if ((process.env.NODE_ENV !== 'production' || perfFlag) && typeof window !== 'undefined') {
      Reflect.set(window, '__dmRenderer', this);
    }
    if (perfFlag) {
      this.perf = { sections: new Float64Array(PERF_SECTIONS.length), names: PERF_SECTIONS, frames: 0, renderMs: [] };
      Reflect.set(window, '__dmPerf', this.perf);
      Reflect.set(window, '__dmHeroBakes', heroBakeStats);
      Reflect.set(window, '__dmFeed', stateFeed); // scripts/screen-tour.mjs walks to the stairs by it
      // `?perf=1&quality=high`: the tier is pinned from the start, on every
      // renderer the page builds (the game page builds a new one when the run
      // starts, so a lock set from the console after entering was lost).
      const q = /[?&]quality=(low|medium|high)\b/.exec(window.location.search);
      if (q) this.lockQuality(q[1] as QualityLevel);
    }
  }

  // [readability] Local hero (tiles) for ground-label distance; boss layer state.
  private lootRefOn = false;
  private lootRefX = 0;
  private lootRefY = 0;
  private readonly goldChips = new Map<number, string>();
  /** Foot of the first visible boss in tiles (NaN: none) — heroes above it draw behind it. */
  private bossFootY = NaN;
  /** Bosses drawn this frame whose pose was captured for the silhouette ring pass. */
  private bossRingN = 0;
  /** [hit-feel] This frame's opacity for teammates' hit effects (see OTHERS_FX_DIM). */
  private othersFxDim = OTHERS_FX_DIM;
  /** [readability] Lava act (theme floors 8-10): telegraph edges get a dark under-line. */
  private hotGround = false;
  /** Screen rect (x, y, w, h) per captured boss, for the hero-overlap test. */
  private readonly bossRingRect = new Float32Array(16);
  private readonly bossRingTile = new Int32Array(8);
  private readonly bossRingExposed = new Uint8Array(4);
  /** `?perf=1` only: accumulated ms per render section, see PERF_SECTIONS. */
  private perf: { sections: Float64Array; names: readonly string[]; frames: number; renderMs: number[] } | null = null;
  private perfT = 0;
  /** Closes the running perf section `i` (no-op unless `?perf=1`). */
  private ps(i: number): void {
    const p = this.perf;
    if (!p) return;
    const t = performance.now();
    if (i >= 0) p.sections[i] += t - this.perfT;
    this.perfT = t;
  }

  private readonly dbgLocal = { x: 0.5, y: 0.5 };
  /** Development aid: the local hero's position as a fraction of the canvas. */
  debugLocalScreen(): { x: number; y: number } {
    return this.dbgLocal;
  }

  /**
   * Ekrandaki bir nokta (client px) → dünya (karo). Takım işaretleri için; son
   * çizilen karenin kamerası ve yakınlaştırmasıyla. Tuval görünmüyorsa null.
   */
  screenToWorld(clientX: number, clientY: number): { x: number; y: number } | null {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    const lx = ((clientX - rect.left) / rect.width) * this.logicalWidth;
    const ly = ((clientY - rect.top) / rect.height) * this.logicalHeight;
    const z = this.camera.zoom || 1;
    const wx = (lx - this.logicalWidth / 2) / z + this.logicalWidth / 2 + this.camera.scrollX + this.subX;
    const wy = (ly - this.logicalHeight / 2) / z + this.logicalHeight / 2 + this.camera.scrollY + this.subY;
    return { x: wx / TILE_SIZE, y: wy / TILE_SIZE };
  }

  /** Where the local hero was last drawn, as canvas fractions: the origin of pointer aim. */
  localScreenPoint(): { x: number; y: number } {
    return this.dbgLocal;
  }

  /** Dev aid: pin a quality tier and stop auto-quality from moving it (null: auto again). */
  lockQuality(level: QualityLevel | null): void {
    this.governor.lock(level);
    if (level) this.applyTier(level);
    else this.governor.reset(performance.now());
  }

  private createBloomCanvases(): void {
    const mk = (w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] | null => {
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const g = c.getContext('2d', { alpha: true });
      if (!g) return null;
      g.imageSmoothingEnabled = true;
      return [c, g];
    };
    const bw = Math.max(32, Math.floor(this.logicalWidth * BLOOM_SCALE));
    const bh = Math.max(24, Math.floor(this.logicalHeight * BLOOM_SCALE));
    const a = mk(bw, bh), b = mk(Math.ceil(bw / 2), Math.ceil(bh / 2)), c = mk(Math.ceil(bw / 4), Math.ceil(bh / 4));
    if (!a || !b || !c) return;
    [this.bloomA, this.bloomACtx] = a;
    [this.bloomB, this.bloomBCtx] = b;
    [this.bloomC, this.bloomCCtx] = c;
  }

  /**
   * Bloom: downsample, dim (a soft bright-pass), blur, screen it back.
   *
   * The blur is a mip chain (1/4 → 1/8 → 1/16 of the logical frame and back up
   * with bilinear filtering) instead of `ctx.filter = 'blur()'`: the filter was
   * 40% of a desktop frame on a CPU canvas and does not exist on Safari before
   * 18, where the old bloom was an unblurred blocky copy.
   */
  private renderBloom(ctx: CanvasRenderingContext2D, sourceCanvas: HTMLCanvasElement, strength: number): void {
    const A = this.bloomA, B = this.bloomB, C = this.bloomC;
    const a = this.bloomACtx, b = this.bloomBCtx, c = this.bloomCCtx;
    if (!A || !B || !C || !a || !b || !c) return;
    if (strength <= 0) return;

    // 1. Downsample + bright-pass: multiplying by a dark grey crushes the mid
    // tones, so only bright pixels leave anything worth blurring.
    a.globalCompositeOperation = 'source-over';
    a.globalAlpha = 1;
    a.imageSmoothingQuality = 'medium';
    a.drawImage(sourceCanvas, 0, 0, A.width, A.height);
    // [crisp] A real bright-pass: the frame multiplied by itself twice (x³)
    // before the grey. The old flat ×0.17 kept the lit floor (~0.6) at a third
    // of a torch, so the screen pass laid a milky veil over every room.
    a.globalCompositeOperation = 'multiply';
    a.drawImage(sourceCanvas, 0, 0, A.width, A.height);
    a.drawImage(sourceCanvas, 0, 0, A.width, A.height);
    a.fillStyle = '#7a7a7a';
    a.fillRect(0, 0, A.width, A.height);
    a.globalCompositeOperation = 'source-over';

    // 2. Blur: down twice, then fold the widest level back into the middle one.
    b.globalCompositeOperation = 'copy';
    b.drawImage(A, 0, 0, B.width, B.height);
    c.globalCompositeOperation = 'copy';
    c.drawImage(B, 0, 0, C.width, C.height);
    b.globalCompositeOperation = 'source-over';
    b.globalAlpha = 0.6;
    b.drawImage(C, 0, 0, B.width, B.height);
    b.globalAlpha = 1;

    // 3. Screen it over the frame; the bilinear upscale is the last blur step.
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = strength * 1.15;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(B, 0, 0, this.logicalWidth, this.logicalHeight);
    ctx.restore();
  }

  /** Apply color grading tint — boss rooms and themed floors get atmospheric shift */
  private renderColorGrade(ctx: CanvasRenderingContext2D, floor: number): void {
    ctx.save();
    // The tiles themselves now carry each floor's palette, so this pass is only a
    // light unifying wash. It used to be the ONLY per-floor differentiation, and at
    // full strength on top of themed tiles it just muddied them.
    const theme = floorTheme(floor);
    ctx.globalCompositeOperation = 'multiply';
    ctx.globalAlpha = 0.05;
    ctx.fillStyle = theme.light;
    ctx.fillRect(0, 0, this.logicalWidth, this.logicalHeight);
    // [boss-bright] No red multiply over the boss room any more.
    ctx.restore();
  }

  /**
   * [camera-guide] Framing moment for other systems: 'phase' (boss phase),
   * 'slam' (heavy hit near the party), 'reveal' (something big appears),
   * 'victory', 'wide' (a wave starts). No-op under reduced motion.
   */
  cameraBeat(kind: CameraBeat): void {
    this.camera.beat(kind);
  }

  /** Get the camera instance (for external zoom control, etc.) */
  get cameraInstance(): Camera {
    return this.camera;
  }

  /** Get current quality level */
  get qualityLevel(): QualityLevel {
    return this.quality;
  }

  /** Manually set quality */
  /**
   * Accessibility toggles. Screen shake and full-screen flashes are the two
   * effects most likely to cause trouble (motion sickness, photosensitivity), so
   * both are user-controllable rather than baked in.
   */
  setAccessibility(opts: {
    screenShake: number;
    screenFlash: boolean;
    ambientEffects: boolean;
    highContrastTelegraph?: boolean;
    reducedMotion?: boolean;
  }): void {
    this.reducedMotion = opts.reducedMotion ?? false;
    // Reduced motion silences camera shake and punches outright and takes the
    // full-screen flashes away; the hit itself still reads on the sprite.
    this.shakeScale = this.reducedMotion ? 0 : Math.max(0, Math.min(1, opts.screenShake));
    this.camera.setShakeMultiplier(this.shakeScale);
    this.camera.setReducedMotion(this.reducedMotion); // [camera-guide]
    this.flashEnabled = opts.screenFlash && !this.reducedMotion;
    this.ambientEnabled = opts.ambientEffects;
    this.highContrastTelegraph = opts.highContrastTelegraph ?? false;
  }

  /**
   * [aim] Manual aim angle in radians (null: the server auto-targets), the mouse pointer as
   * fractions of the canvas (-1: no mouse) and the skill being aimed (held key).
   */
  setAim(angle: number | null, fx: number, fy: number, held: AimSlot | null): void {
    this.aimAngle = angle;
    this.pointerFx = fx;
    this.pointerFy = fy;
    this.aimHeld = held;
  }

  /** [aim] The pointer's distance from the local hero in tiles, as last drawn (-1: none). */
  aimDistanceTiles(): number {
    return this.aimDistTiles;
  }

  /** The player's own choice (pause menu): pinned, auto-quality stops; `auto` hands it back. */
  setQuality(choice: QualityLevel | 'auto'): void {
    this.lockQuality(choice === 'auto' ? null : choice);
  }

  private applyTier(level: QualityLevel): void {
    this.quality = level;
    this.applyRenderScale();
    const preset = QUALITY_PRESETS[level];
    this.particles.setMaxParticles(preset.particleMax);
    this.particles.setSoft(level !== 'low'); // [world-visual]
    setHeroWarmLean(level === 'low'); // [bake-lean]
    perfTier.low = level === 'low'; // [lean-hud]
  }

  /**
   * Backing density of the frame. It is the single biggest cost on weak
   * devices — every fill and composite scales with it — so it follows the
   * quality tier, and never exceeds what the screen can actually show.
   */
  /** [low-floor] The governor's step under low, as applied to the frame size. */
  private appliedLowFloor = false;

  private applyRenderScale(): void {
    // [crisp] (8 Ara 2026, owner: "buğulu gibi, çok daha net görseller"): the frame follows the
    // screen's device pixels, not CSS px. A HiDPI desktop on high draws at 4× (the 3× frame was
    // stretched 2× by the compositor); a phone on high at 3× (was capped at 2×, a 240-px short side
    // stretched ~2.4×). Medium stays 2×, low 1×; the quality governor still steps down under load.
    const hiDpi = this.devicePixelRatio >= 1.75;
    // [crisp-phone] (8 Ara 2026, owner's phone screenshot: hero and potions sharp, floor, walls and
    // props a soft blur): on a dense screen every tier draws one step finer — a 3-dpr phone on medium
    // stretched the 2× frame ~2.4×, on low the 1× frame ~5×. Medium 3×, low 2× there.
    const byQuality = this.quality === 'high' ? (hiDpi ? CRISP_SCALE_HIDPI : HD) : this.quality === 'medium' ? (hiDpi ? HD : 2) : (hiDpi && !this.appliedLowFloor ? 2 : 1);
    const byScreen = Math.max(1, Math.ceil(this.canvas.width / this.logicalWidth));
    const scale = Math.max(1, Math.min(byQuality, byScreen, this.isMobile ? HD : CRISP_SCALE_HIDPI));
    if (scale === this.renderScale && this.offscreen.width === this.logicalWidth * scale && this.offscreen.height === this.logicalHeight * scale) return;
    this.renderScale = scale;
    this.offscreen.width = this.logicalWidth * scale;
    this.offscreen.height = this.logicalHeight * scale;
    // The composited frame layer scales like the old blit did: crisp at 1×.
    // [world-visual] Filtered on every tier: at 1× a pixelated stretch showed
    // the 432-px frame as blocks; filtered it reads as a soft painting.
    if (this.frameLayer) this.offscreen.style.imageRendering = 'auto';
  }

  /**
   * [perf] The frame is shown by the compositor instead of being copied.
   * The offscreen canvas goes into the page right under the visible canvas,
   * stretched to the same box by CSS; the visible canvas then only carries the
   * screen-density passes (words, the hero overlay) on a transparent ground.
   * The full-screen scaled drawImage this replaces was the single largest
   * per-frame cost on CPU canvases (4 ms a frame on a desktop, 15-20 ms on a
   * throttled phone in the bench). Without a parent it stays the old blit.
   */
  private attachFrameLayer(): void {
    if (this.frameLayer || typeof document === 'undefined') return;
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const st = this.offscreen.style;
    st.position = 'absolute';
    st.left = '0';
    st.top = '0';
    st.width = '100%';
    st.height = '100%';
    st.pointerEvents = 'none';
    st.imageRendering = 'auto';
    this.offscreen.setAttribute('aria-hidden', 'true');
    parent.insertBefore(this.offscreen, this.canvas);
    this.frameLayer = true;
  }
  /** [perf] The offscreen frame is in the page under the visible canvas (attachFrameLayer). */
  private frameLayer = false;
  private fineCssX = 0;
  private fineCssY = 0;
  /** [smooth-css] CSS translate of the frame layer and the visible canvas (see render). */
  private applyFineShift(zoom: number): void {
    if (!this.frameLayer) return;
    // [perf-layout] The container size from the last resize (the canvas fills it): no layout read per frame.
    const cw = this.cssW;
    const ch = this.cssH;
    let x = 0, y = 0;
    if (cw > 0 && ch > 0) {
      x = -this.camera.fineX * zoom * (cw / this.logicalWidth);
      y = -this.camera.fineY * zoom * (ch / this.logicalHeight);
      // Quarter-pixel steps: below that nobody sees it, and the style write is skipped.
      x = Math.round(x * 4) / 4;
      y = Math.round(y * 4) / 4;
    }
    if (x === this.fineCssX && y === this.fineCssY) return;
    this.fineCssX = x; this.fineCssY = y;
    // Strings cached by quarter-pixel step (the shift stays within a frame
    // pixel, a few screen px): no allocation in the frame loop.
    const kx = Math.round(x * 4), ky = Math.round(y * 4);
    let t = '';
    if (kx !== 0 || ky !== 0) {
      const key = (kx + 512) * 1024 + (ky + 512);
      t = FINE_SHIFT_CACHE.get(key) ?? '';
      if (t === '') { t = `translate3d(${x}px,${y}px,0)`; FINE_SHIFT_CACHE.set(key, t); }
    }
    this.offscreen.style.transform = t;
    this.canvas.style.transform = t;
  }

  /**
   * Logical frame for a screen of `w` x `h` CSS px: short side fixed (270 desktop,
   * 240 phone), long side from the aspect ratio, capped at LOGICAL_LONG_MAX.
   * Before this a 390x844 phone drew a 360x240 frame stretched 3.2x taller
   * than wide. Rebuilds every buffer sized from the logical frame.
   */
  private fitLogicalFrame(w: number, h: number): void {
    if (w <= 0 || h <= 0) return;
    let short = this.isMobile ? LOGICAL_HEIGHT_MOBILE : LOGICAL_HEIGHT_DESKTOP;
    const aspect = Math.max(w, h) / Math.min(w, h);
    let long = Math.round(short * aspect);
    if (long > LOGICAL_LONG_MAX) { long = LOGICAL_LONG_MAX; short = Math.round(long / aspect); }
    const lw = w >= h ? long : short;
    const lh = w >= h ? short : long;
    if (lw === this.logicalWidth && lh === this.logicalHeight) return;
    this.logicalWidth = lw;
    this.logicalHeight = lh;
    this.camera.setViewSize(lw, lh);
    this.createBloomCanvases();
    this.vignetteCanvas = null;
    this.redVignetteCanvas = null;
    this.lightCanvas = null;
    this.lightCtx = null;
  }
  /** Light map margins around the logical frame (world px), see renderLightMap. */
  private lightMX = LIGHT_MARGIN;
  private lightMY = LIGHT_MARGIN;

  /** Add a floating damage number */
  addDamageNumber(
    x: number, y: number, amount: number, isHealing: boolean, kind?: DamageNumberKind,
    targetId = '', dirX = 0, prio = 1, boss = false,
  ): void {
    // Always round to integer for clean display
    const rounded = Math.round(amount);
    if (rounded === 0) return;

    const resolvedKind: DamageNumberKind = kind ?? (isHealing ? 'heal' : 'damage');
    const palette = DMG_COLOR[resolvedKind];

    // Rapid hits on one target fold into one growing number that re-pops,
    // instead of a column of small ones. Crits never fold into plain hits.
    // [boss-numbers] On a boss every plain hit (any element) folds into one
    // running total over a longer window, crits into one crit total, and at
    // most BOSS_DMG_LIVE numbers float per boss; someone else's plain hit
    // only ever adds to an existing total.
    const isCritKind = resolvedKind === 'critical';
    const mergeAge = DAMAGE_NUMBER_DURATION - (boss ? BOSS_DMG_MERGE_WINDOW : DMG_MERGE_WINDOW);
    let bossLive = 0;
    let bossOldest = -1;
    for (let i = 0; i < this.damageNumbers.length; i++) {
      const dn = this.damageNumbers[i];
      if (boss && dn.targetId === targetId && dn.kind !== 'label') {
        bossLive++;
        if (bossOldest < 0 || dn.life < this.damageNumbers[bossOldest].life) bossOldest = i;
      }
      if (boss ? (dn.kind === 'critical') !== isCritKind || dn.kind === 'label' || dn.kind === 'heal' : dn.kind !== resolvedKind) continue;
      if (dn.life < mergeAge) continue;
      const same = targetId !== ''
        ? dn.targetId === targetId
        : Math.abs(dn.x - x) < DMG_MERGE_RADIUS && Math.abs(dn.y - y) < DMG_MERGE_RADIUS;
      if (same) {
        dn.rawValue += rounded;
        dn.hits++;
        if (prio > dn.prio) dn.prio = prio; // [anim]
        dn.text = `${palette.prefix}${dn.rawValue}${palette.suffix}`;
        dn.life = DAMAGE_NUMBER_DURATION; // refresh
        dn.mergeBumpTimer = 1;            // trigger bump
        // Kick it up again so the growing number stays above the target.
        // [boss-numbers] On a boss it returns to its anchor over the head
        // instead: a long flurry must not walk it off into the room.
        // [dmg-anchor] The total follows its target sideways too, and a long
        // flurry on a plain monster stops climbing DMG_MERGE_RISE above it.
        if (boss) { dn.y = y; dn.vy = -24; } else {
          dn.vy = Math.min(dn.vy, -30);
          if (dn.y < y - DMG_MERGE_RISE) { dn.y = y - DMG_MERGE_RISE; dn.vy = 0; }
        }
        if (Math.abs(dn.x - x) > DMG_MERGE_DRIFT) { dn.x = x + Math.sign(dn.x - x) * DMG_MERGE_DRIFT; dn.vx = 0; }
        return;
      }
    }

    if (boss) {
      if (prio === 0 && !isCritKind && bossLive > 0) return;
      if (bossLive >= BOSS_DMG_LIVE && bossOldest >= 0) {
        // The oldest number on this boss makes room (no stack over its body).
        this.dnPool.push(this.damageNumbers[bossOldest]);
        this.damageNumbers[bossOldest] = this.damageNumbers[this.damageNumbers.length - 1];
        this.damageNumbers.pop();
      }
    }

    if (this.damageNumbers.length >= MAX_DAMAGE_NUMBERS) {
      let oldestIdx = 0;
      for (let i = 1; i < this.damageNumbers.length; i++) {
        if (this.damageNumbers[i].life < this.damageNumbers[oldestIdx].life) oldestIdx = i;
      }
      this.dnPool.push(this.damageNumbers[oldestIdx]);
      this.damageNumbers[oldestIdx] = this.damageNumbers[this.damageNumbers.length - 1];
      this.damageNumbers.pop();
    }

    const isCrit = resolvedKind === 'critical';
    // [anim] Crowd declutter: when the screen is already busy, someone else's
    // plain hit adds no number (its flash and ring still show).
    if (prio === 0 && !isCrit && this.damageNumbers.length >= DMG_CROWDED) return;
    // [dmg-clear] A number for anything but the local hero never starts on
    // the local hero's body: it moves out to the nearer side of the figure.
    if (this.localIdForFx !== '' && targetId !== this.localIdForFx) {
      const lp = this.prevEntityPositions.get(this.localIdForFx);
      if (lp) {
        const hx = lp.x * TILE_SIZE + TILE_SIZE / 2;
        const hy = lp.y * TILE_SIZE;
        if (Math.abs(x - hx) < LOCAL_CLEAR_HW && y > hy - LOCAL_CLEAR_UP && y < hy + LOCAL_CLEAR_DOWN) {
          x = x >= hx ? hx + LOCAL_CLEAR_HW : hx - LOCAL_CLEAR_HW;
        }
      }
    }
    const dn = this.dnPool.pop() ?? this.makeDamageNumber();
    dn.x = x + (Math.random() - 0.5) * 4;
    dn.y = y;
    // Away from the hit, with a little scatter so a flurry fans out.
    dn.vx = boss ? dirX * 10 : dirX * 16 + (Math.random() - 0.5) * 18;
    dn.vy = boss ? (isCrit ? -46 : -36) : isCrit ? -78 : resolvedKind === 'heal' || resolvedKind === 'gold' ? -40 : -60;
    dn.targetId = targetId;
    dn.hits = 1;
    dn.group = 0;
    dn.text = `${palette.prefix}${rounded}${palette.suffix}`;
    dn.rawValue = rounded;
    dn.color = palette.color;
    dn.glow = palette.glow;
    dn.life = isCrit ? DAMAGE_NUMBER_DURATION * 1.2 : DAMAGE_NUMBER_DURATION;
    dn.maxLife = dn.life;
    dn.kind = resolvedKind;
    dn.scale = isCrit ? 2 : 1;
    dn.shake = isCrit ? 1.4 : 0;
    dn.mergeBumpTimer = 0;
    dn.prio = prio;
    this.damageNumbers.push(dn);
  }

  /** Recycled damage-number records: event-time reuse, no garbage per hit. */
  private readonly dnPool: DamageNumber[] = [];
  private makeDamageNumber(): DamageNumber {
    return {
      x: 0, y: 0, vx: 0, vy: 0, targetId: '', hits: 0, group: 0, text: '', rawValue: 0,
      color: '#fff', glow: '#fff', life: 0, maxLife: 1, kind: 'damage', scale: 1, shake: 0, mergeBumpTimer: 0, prio: 1,
    };
  }

  /**
   * Float a combat word — "Kırılma!", "Patlama!", "Blok" — above an entity.
   * It rides the damage-number list (kind 'label'), so it shares the cap, the
   * fade and the bitmap font, but never merges with a number.
   */
  addCombatLabel(targetId: string, text: string, color: string, big = false, group = 0): void {
    const pos = this.prevEntityPositions.get(targetId);
    if (!pos) return;
    const x = pos.x * TILE_SIZE + TILE_SIZE / 2;
    const y = pos.y * TILE_SIZE - (big ? GAME_HEAD_ROOM + 4 : 6);

    // The same word on the same target within a moment: refresh, do not stack.
    // A grouped word (multikill) is replaced in place as the count climbs.
    for (let i = 0; i < this.damageNumbers.length; i++) {
      const dn = this.damageNumbers[i];
      if (dn.kind !== 'label') continue;
      if (group !== 0 && dn.group === group && dn.targetId === targetId) {
        dn.text = text;
        dn.color = color;
        dn.life = dn.maxLife;
        dn.mergeBumpTimer = 1;
        return;
      }
      if (dn.text !== text) continue;
      if (Math.abs(dn.x - x) < 12 && Math.abs(dn.y - y) < 12 && dn.life > dn.maxLife * 0.5) {
        dn.life = dn.maxLife;
        dn.mergeBumpTimer = 1;
        return;
      }
    }
    // [word-cap] A boss in a four-hero fight collected "Patlama!", "Kırılma!",
    // "Yoruldu!" and more in one column: at most LABELS_PER_TARGET words live
    // on one target, the newest replaces the oldest.
    let onTarget = 0, oldestOn = -1;
    for (let i = 0; i < this.damageNumbers.length; i++) {
      const dn = this.damageNumbers[i];
      if (dn.kind !== 'label' || dn.targetId !== targetId) continue;
      onTarget++;
      if (oldestOn < 0 || dn.life < this.damageNumbers[oldestOn].life) oldestOn = i;
    }
    if (onTarget >= LABELS_PER_TARGET && oldestOn >= 0) {
      this.dnPool.push(this.damageNumbers[oldestOn]);
      this.damageNumbers[oldestOn] = this.damageNumbers[this.damageNumbers.length - 1];
      this.damageNumbers.pop();
    }
    // [word-crowd] Per-target caps still let four targets in one corner stack eight words into a wall of
    // text over the heroes. A crowded patch keeps LABELS_PER_AREA: a small word gives way, a big one takes
    // the place of the oldest there.
    let inArea = 0, oldestIn = -1;
    for (let i = 0; i < this.damageNumbers.length; i++) {
      const dn = this.damageNumbers[i];
      if (dn.kind !== 'label' || Math.abs(dn.x - x) > LABEL_AREA_X || Math.abs(dn.y - y) > LABEL_AREA_Y) continue;
      if (dn.text === text && dn.life > dn.maxLife * 0.5) return; // already said here
      inArea++;
      if (oldestIn < 0 || dn.life < this.damageNumbers[oldestIn].life) oldestIn = i;
    }
    if (inArea >= LABELS_PER_AREA && oldestIn >= 0) {
      if (!big) return;
      this.dnPool.push(this.damageNumbers[oldestIn]);
      this.damageNumbers[oldestIn] = this.damageNumbers[this.damageNumbers.length - 1];
      this.damageNumbers.pop();
    }
    if (this.damageNumbers.length >= MAX_DAMAGE_NUMBERS) {
      let oldestIdx = 0;
      for (let i = 1; i < this.damageNumbers.length; i++) {
        if (this.damageNumbers[i].life < this.damageNumbers[oldestIdx].life) oldestIdx = i;
      }
      this.dnPool.push(this.damageNumbers[oldestIdx]);
      this.damageNumbers[oldestIdx] = this.damageNumbers[this.damageNumbers.length - 1];
      this.damageNumbers.pop();
    }
    const dn = this.dnPool.pop() ?? this.makeDamageNumber();
    dn.x = x; dn.y = y; dn.vx = 0; dn.vy = big ? -36 : -30;
    dn.targetId = targetId; dn.hits = 1; dn.group = group;
    dn.text = text; dn.rawValue = 0; dn.color = color; dn.glow = color;
    dn.life = COMBAT_LABEL_DURATION; dn.maxLife = COMBAT_LABEL_DURATION;
    dn.kind = 'label'; dn.scale = big ? 2 : 1; dn.shake = 0; dn.mergeBumpTimer = 1; dn.prio = 1;
    this.damageNumbers.push(dn);
  }

  /** Queue server-side damage metadata to be used on next HP change detection */
  queueDamageMeta(targetId: string, meta: { isCrit?: boolean; isHeal?: boolean; damageType?: DamageType; kx?: number; ky?: number; shake?: number; value?: number; sourceId?: string }): void {
    this.pendingDamageMeta.set(targetId, { ...meta, _ts: performance.now() });
  }

  /** Consume a server-side damage event (richer metadata than HP delta detection) */
  consumeDamageEvent(
    targetWx: number,
    targetWy: number,
    amount: number,
    meta: { isCrit?: boolean; isHeal?: boolean; damageType?: DamageType; shake?: number; kx?: number; ky?: number },
    isLocalPlayer: boolean,
  ): void {
    // Resolve kind: heal > crit > damageType > plain damage
    let kind: DamageNumberKind;
    if (meta.isHeal) kind = 'heal';
    else if (meta.isCrit) kind = 'critical';
    else if (meta.damageType === 'fire') kind = 'fire';
    else if (meta.damageType === 'ice') kind = 'ice';
    else if (meta.damageType === 'poison') kind = 'poison';
    else if (meta.damageType === 'holy') kind = 'holy';
    else kind = 'damage';

    this.addDamageNumber(targetWx, targetWy, amount, !!meta.isHeal, kind);

    const preset = QUALITY_PRESETS[this.quality];
    if (!preset.particles) return;

    // Elemental particles per type
    this.elementalHitCount++;
    const marks = this.elementalHitCount % 3 === 0;
    switch (meta.damageType) {
      case 'fire':
        this.particles.emitFireTrail(targetWx, targetWy);
        if (marks) this.addScorch(targetWx, targetWy, 0.8);
        break;
      case 'ice':
        this.particles.emitIceStorm(targetWx, targetWy);
        if (marks) this.addFrost(targetWx, targetWy, 0.9);
        break;
      case 'poison':
        this.particles.emitPoisonCloud(targetWx, targetWy);
        break;
      case 'holy':
        this.particles.emitHealEffect(targetWx, targetWy);
        break;
    }

    // Crit = extra sparkle + shake
    if (meta.isCrit) {
      this.particles.emitCriticalHit(targetWx, targetWy);
      this.camera.shakeCrit();
      if (isLocalPlayer) {
        this.triggerScreenFlash('#fbbf24', 0.2);
      }
    }

    // Strong hit feedback: shake intensity from metadata
    const shake = meta.shake ?? 0;
    if (shake > 0) {
      // Scale 0..1 → amplitude 1..7, duration 80..350
      this.camera.shake(1 + shake * 6, 80 + shake * 270);
      if (isLocalPlayer && shake > 0.7) {
        this.freezeFrame(60);
      }
    }
  }

  /** Access the particle system for external effects */
  get particleSystem(): ParticleSystem {
    return this.particles;
  }

  /**
   * [chest-open] Sandık açıldı (karo koordinatı): kapak animasyonu, halka,
   * parıltı, kıvılcım ve hafif sarsıntı. Durum farkından değil olaydan gelir
   * çünkü sunucu karoyu aynı tick'te zemine çevirir.
   */
  triggerChestOpen(state: GameState, tx: number, ty: number): void {
    this.features.openChest(state, tx, ty);
    const wx = tx * TILE_SIZE + TILE_SIZE / 2;
    const wy = ty * TILE_SIZE + TILE_SIZE / 2;
    this.fx.ring(wx, wy + 2, 3, 22, 0.45, '#fde68a', 2, 0.55);
    this.fx.glint(wx, wy - 4, 14, 0.4, '#fff7d6');
    if (QUALITY_PRESETS[this.quality].particles) this.particles.emitCriticalHit(wx, wy - 2);
    this.shake(1.2, 110);
  }

  /** Trigger camera shake */
  shake(intensity: number, duration: number): void {
    if (this.shakeScale <= 0) return;
    this.camera.shake(intensity, duration);
  }

  /** Trigger a freeze frame (hitstop) for the given duration in ms */
  public freezeFrame(durationMs: number): void {
    this.freezeFrameMs = Math.max(this.freezeFrameMs, durationMs);
  }

  /** Trigger a screen flash (white flash on big damage, etc.) */
  triggerScreenFlash(color = '#ffffff', intensity = 0.6): void {
    if (!this.flashEnabled) return;
    this.screenFlashAlpha = intensity;
    this.screenFlashColor = color;
  }

  /** Trigger an ultimate activation burst at player position — class-colored flash + particles */
  triggerUltimateBurst(wx: number, wy: number, kind: string, playerClass: string, local = false, facing: Direction = 'down'): void {
    const classColor: Record<string, string> = {
      warrior: '#ef4444',
      mage: '#a78bfa',
      archer: '#22c55e',
      healer: '#fde68a',
      rogue: '#67e8f9',
      alchemist: '#bef264',
    };
    const color = classColor[playerClass] ?? '#ffffff';
    this.ultCastX = wx;
    this.ultCastY = wy;
    this.ultCastAt = performance.now();

    // Softened from 0.55 → 0.28 for eye comfort
    this.triggerScreenFlash(color, 0.28);
    this.freezeFrame(110);
    this.camera.shake(4, 300);
    this.particles.emitCriticalHit(wx, wy);
    this.particles.emitLevelUp(wx, wy); // reuse — rune+star burst
    // [ult-fx] The ultimate's own staged picture, along the aim (yours: the
    // mouse; a teammate's: the facing the server turned them to).
    const aim = local && this.aimAngle !== null ? this.aimAngle
      : facing === 'up' ? -Math.PI / 2 : facing === 'left' ? Math.PI : facing === 'right' ? 0 : Math.PI / 2;
    this.ultFx.play(this.nowMs, kind, wx, wy, aim);
    if (playerClass in CLASS_STATS) this.castFx.play(this.nowMs, playerClass as PlayerClass, wx, wy + TILE_SIZE / 2 - 1, 2, local ? 1 : this.othersFxDim);

    // Kind-specific extra particles
    switch (kind) {
      case 'berserker_rush':
        this.particles.emitBossSlam(wx, wy);
        break;
      case 'arcane_nova':
        this.particles.emitIceStorm(wx, wy);
        this.particles.emitBurnFlare(wx, wy);
        this.particles.emitPoisonCloud(wx, wy);
        break;
      case 'piercing_volley':
        this.particles.emitBossSlam(wx, wy);
        break;
      case 'divine_intervention':
        this.particles.emitHealSparkles(wx, wy);
        break;
      case 'blade_storm':
        this.particles.emitBladeStorm(wx, wy);
        break;
      case 'grand_mixture':
        // The blast itself comes later, at the brew — this is just the throw.
        this.particles.emitPoisonCloud(wx, wy);
        break;
    }
  }

  /** Trigger boss phase transition visual — red flash + enrage particles at boss */
  triggerBossPhase(wx: number, wy: number, phase: number): void {
    // [boss-bright] No full-screen red flash (it read as the screen going dark-red); the beat is
    // carried in the world: light column, three shockwaves, a crater and the rear-up pose.
    this.hitstop(150);
    this.fx.pillar(wx, wy, 26, 120, 0.7, phase >= 3 ? '#fca5a5' : '#fdba74');
    this.fx.ring(wx, wy, 10, 130, 1.0, '#fde68a', 2, 0.5);
    this.addCrater(wx, wy, 2.6);
    this.camera.beat('phase'); // [camera-guide] push-in + thump (was shakeBossSlam)
    // Phase change: a double shockwave rolls out of the boss across the room.
    this.fx.ring(wx, wy, 6, 90, 0.8, '#ef4444', 3);
    this.fx.ring(wx, wy + 8, 4, 60, 0.6, '#fca5a5', 2, 0.45);
    this.fx.glint(wx, wy - 10, 18, 0.4, '#fecaca');
    this.particles.emitBossSlam(wx, wy);
    this.particles.emitBurnFlare(wx, wy);
    if (phase >= 3) {
      // Final enrage — extra dramatic but still softened
      this.particles.emitDeathSoul(wx, wy, '#dc2626');
      this.particles.emitCriticalHit(wx, wy);
    }
  }

  /** Resize the output canvas */
  resize(_w: number, _h: number): void {
    this.sizeDirty = true;
    this.resizeCanvas();
  }

  /** Main render method -- call each frame */
  render(state: GameState, localPlayerId: string, externalDt?: number, arrivedAt?: number, rafTime?: number): void {
    // [smooth] The rAF timestamp (the frame's vsync time) when the loop gives
    // one: performance.now() here wanders with main-thread scheduling, and every
    // millisecond of that showed up as a wobble in the interpolated positions.
    const now = rafTime !== undefined && rafTime > 0 ? rafTime : performance.now();

    // Frame cap (low tier only, to spare weak devices). Vsync timestamps jitter
    // by a millisecond or two, so a frame counts as due a little early — without
    // that slack a 30 fps cap on a 60 Hz screen skipped at random (20-30 fps)
    // and a cap equal to the refresh rate dropped every other frame.
    // The slack is half a refresh period (estimated from the loop's own rAF
    // intervals: a decaying minimum), so a cap lands on a whole divisor of the
    // refresh rate — 60 Hz → 30, 120 Hz → 60, 144 Hz → 72 for the 60 cap.
    if (externalDt !== undefined && externalDt > 0.002 && externalDt < 0.05) {
      this.vsyncMs = Math.min(this.vsyncMs * 1.002, externalDt * 1000);
    }
    const cap = this.isMobile ? QUALITY_PRESETS[this.quality].fpsCap : QUALITY_PRESETS[this.quality].fpsCapDesktop;
    if (cap > 0 && now - this.lastFrameTime < 1000 / cap - this.vsyncMs / 2) return;
    // dt is the time since the last frame this renderer DREW. The loop's own dt
    // (time since the last rAF) is wrong whenever a frame was skipped: under the
    // 30 fps cap every animation ran at half speed, and a 144 Hz screen under a
    // 120 fps cap did the same. Refresh rate no longer changes game speed.
    void externalDt;
    if (this.pendingTier) { // [no-blackout]
      const tier = this.pendingTier;
      this.pendingTier = null;
      if (tier !== this.quality) this.applyTier(tier);
    }
    if (this.governor.lowFloor !== this.appliedLowFloor) { // [low-floor] also before drawing: resizing clears the frame
      this.appliedLowFloor = this.governor.lowFloor;
      this.applyRenderScale();
    }
    const dt = this.lastFrameTime === 0 ? 1 / 60 : Math.min((now - this.lastFrameTime) / 1000, 0.1);
    this.lastFrameTime = now;
    this.frameSerial++;
    this.fogDt = dt;
    const nowSec = now / 1000;
    this.nowMs = now;
    this.localIdForFx = localPlayerId;
    // [revive-key] The revive prompt over a downed ally shows only to a standing local hero.
    const me = state.players[localPlayerId];
    this.localCanRevive = !!me && me.alive && !state.isSolo;
    {
      const hot = themeFloorOf(state.dungeon.currentFloor) >= HOT_THEME_FLOOR;
      if (hot !== this.hotGround) { this.hotGround = hot; setHotGround(hot); }
      setTellClock(now, this.reducedMotion); // [heavy-tell]
    }
    if (state.dungeon.currentFloor !== this.floorShownFloor) {
      // New floor: everything already standing there is "already here", only
      // monsters that turn up later play the spawn-in.
      this.floorShownFloor = state.dungeon.currentFloor;
      this.floorShownAt = now;
      // A new floor starts unexplored even when its map has the same size.
      this.fogGrid = [];
      if (this.fogA) this.fogA.fill(255);
      this.fogCacheDirty = true;
      this.fx.clear();
      this.ultFx.clear();
      this.castFx.clear();
      this.blastFx.reset();
    }

    // Track frame time for auto-quality
    const frameStart = performance.now();
    this.ps(-1);
    // Time between presented frames. With a GPU canvas the draw calls return at
    // once and the real cost lands on the compositor, so script time alone can
    // look healthy while the screen crawls.
    const sinceLast = now - this.lastFrameAt;
    this.lastFrameAt = now;

    // Update vision radius based on darkness modifier
    let hasDarkness = false;
    const mods = state.currentFloorModifiers;
    if (mods) {
      for (let i = 0; i < mods.length; i++) {
        if (mods[i].id === 'darkness') { hasDarkness = true; break; }
      }
    }
    this.currentVisionRadius = hasDarkness ? VISION_RADIUS_DARKNESS : VISION_RADIUS;

    // Cache Object.values() once per frame to avoid repeated array allocations
    const monstersArr = Object.values(state.monsters);
    const playersArr = Object.values(state.players);
    // [hit-feel] How quiet teammates' hit effects are: the more heroes fight,
    // the dimmer the others' so the local feedback stays the loudest.
    {
      let up = 0;
      for (let i = 0; i < playersArr.length; i++) if (playersArr[i].alive) up++;
      this.othersFxDim = up >= 4 ? OTHERS_FX_DIM_CROWD : up >= 3 ? (OTHERS_FX_DIM + OTHERS_FX_DIM_CROWD) / 2 : OTHERS_FX_DIM;
    }
    const lootArr = Object.values(state.loot);
    const projectilesArr = Object.values(state.projectiles);

    // Hitstop freeze frame. Entities hold their drawn positions and the
    // particles hold still (they used to be stepped twice per frame here,
    // so a hitstop made sparks fly at double speed instead of freezing).
    if (this.freezeFrameMs > 0) {
      this.freezeFrameMs -= dt * 1000;
    }
    const frozenFrame = this.freezeFrameMs > 0;
    // [smooth] A new server tick: every hero and monster position joins its
    // track, stamped with the server clock; the render clock runs one tick
    // (plus the measured arrival jitter) behind it.
    if (arrivedAt !== undefined || this.lastArrivedAt === 0) this.lastArrivedAt = arrivedAt ?? now;
    if (this.interp.beginSnapshot(state.tick, arrivedAt ?? now)) {
      const tick = state.tick;
      for (let i = 0; i < playersArr.length; i++) {
        const p = playersArr[i];
        this.interp.push(p.id, tick, p.position.x, p.position.y, p.facing);
      }
      for (let i = 0; i < monstersArr.length; i++) {
        const m = monstersArr[i];
        if (m.hidden || !m.alive) { this.interp.forget(m.id); continue; }
        this.interp.push(m.id, tick, m.position.x, m.position.y, m.facing);
      }
      for (let i = 0; i < projectilesArr.length; i++) {
        const pr = projectilesArr[i];
        this.interp.push(pr.id, tick, pr.position.x, pr.position.y, 'down');
      }
      for (let i = 0; i < lootArr.length; i++) {
        const lt = lootArr[i];
        this.interp.push(lt.id, tick, lt.position.x, lt.position.y, 'down');
      }
    }
    if (!frozenFrame) this.interp.advance(dt * 1000, now);
    // Impact rings, smears and shards keep moving through a hitstop — they
    // are the impact itself.
    this.ultFx.update(now, QUALITY_PRESETS[this.quality].particles);
    this.fx.update(dt);

    // Update animation frame (8 fps for pixel art)
    this.animTimer += dt;
    this.animStep = false;
    if (this.animTimer >= 0.125) {
      this.animTimer -= 0.125;
      // A long frame (tab hidden, hitch) must not leave a backlog of steps.
      if (this.animTimer > 0.125) this.animTimer = 0;
      this.animFrame++;
      this.animStep = true;
    }
    // [fps] Per-frame emitters run on a fixed 60 Hz clock: at 144/240 Hz they
    // emitted 2.4-4× the particles (and cost), at 30 Hz half.
    this.emitClock += dt;
    if (this.emitClock > 0.1) this.emitClock = 0.1;
    this.emit60 = this.emitClock >= 1 / 60;
    if (this.emit60) this.emitClock -= 1 / 60;

    // Resize canvas to fill container
    this.resizeCanvas();

    const preset = QUALITY_PRESETS[this.quality];
    const localPlayer = state.players[localPlayerId];

    // [camera-guide] Camera framing: the hero, living teammates close enough to
    // keep in shot, the boss and its arena, the room underfoot, and how busy
    // the fight is. Camera.ts decides zoom and centre from these.
    if (state.dungeon.currentFloor !== this.cameraFloor) {
      this.cameraFloor = state.dungeon.currentFloor;
      this.camera.requestSnap();
    }
    this.camera.clearFrame();
    this.threatNear = 0;
    let bossM: MonsterState | null = null;
    if (localPlayer) {
      // The hero as drawn last frame (interpolated), not the 20 Hz server step:
      // a stepped target made the lookahead velocity jitter.
      // [predict] Predicted this frame, before the camera: camera and hero move
      // on the same frame (a one-frame lag wobbled the hero against the floor).
      if (!frozenFrame) {
        const heldX = this.predict.out.x, heldY = this.predict.out.y;
        const wasOk = this.predictOk;
        this.predictOk = this.predict.update(localPlayer, state.tick, state.dungeon.tiles, this.lastArrivedAt, now, dt * 1000);
        // [hitstop-hold] Donmadan çıkan ilk karede kahraman biriken süre kadar sıçramaz.
        if (this.thawFrame && wasOk && this.predictOk) this.predict.absorbJump(heldX, heldY);
      }
      this.thawFrame = frozenFrame;
      this.camera.follow(this.predictOk ? this.predict.out : (this.prevEntityPositions.get(localPlayerId) ?? localPlayer.position));
      this.camera.setAim(this.aimAngle);
      const lpx = localPlayer.position.x, lpy = localPlayer.position.y;
      for (let i = 0; i < playersArr.length; i++) {
        const p = playersArr[i];
        if (p.id === localPlayerId || !p.alive) continue;
        // [smooth] Drawn (interpolated) position: the 20 Hz server step made the
        // group centre — and so the whole view — judder in co-op.
        const fp = this.prevEntityPositions.get(p.id) ?? p.position;
        this.camera.addFramePoint(fp.x, fp.y);
      }
      for (let i = 0; i < monstersArr.length; i++) {
        const m = monstersArr[i];
        if (!m.alive || m.hidden) continue;
        // A boss or champion that is awake (or the boss phase) is framed with the party.
        if (!bossM && (m.type.startsWith('boss_') || m.championName !== '') && (m.targetPlayerId !== null || state.phase === 'boss')) bossM = m;
        const dx = m.position.x - lpx, dy = m.position.y - lpy;
        // [boss-door] Kapıda bekleyen, görünen boss da kadraja girer: aksiyon çubuğunun ya da düğmelerin altında kalıyordu.
        if (!bossM && m.type.startsWith('boss_') && dx * dx + dy * dy < BOSS_DOOR_FRAME_SQ
          && this.fogGrid[Math.floor(m.position.y + 0.5)]?.[Math.floor(m.position.x + 0.5)] === 2) bossM = m;
        if (m.targetPlayerId === null) continue;
        if (dx * dx + dy * dy < 100) this.threatNear++;
      }
      const rooms = state.dungeon.rooms;
      let roomSet = false;
      for (let i = 0; i < rooms.length; i++) {
        const r = rooms[i];
        if (lpx >= r.x && lpx < r.x + r.width && lpy >= r.y && lpy < r.y + r.height) {
          this.camera.setRoom(r.id, r.x, r.y, r.width, r.height);
          if (state.phase === 'boss' && r.isBossRoom) this.camera.setArena(r.x, r.y, r.width, r.height);
          else this.camera.setArena(0, 0, 0, 0);
          roomSet = true;
          break;
        }
      }
      if (!roomSet) { this.camera.setRoom(-2, 0, 0, 0, 0); this.camera.setArena(0, 0, 0, 0); }
      // [lock-on] A locked target (not the boss: it has its own point) is framed with the party.
      if (lockOn.targetId && (!bossM || bossM.id !== lockOn.targetId)) {
        const lm = state.monsters[lockOn.targetId];
        if (lm && lm.alive && !lm.hidden) {
          const ls = MONSTER_STATS[lm.type].size;
          const lp = this.prevEntityPositions.get(lm.id) ?? lm.position;
          this.camera.addFramePoint(lp.x + ls / 2, lp.y + ls / 2);
        }
      }
      if (bossM) {
        // Centre of its box, and the top of its painted body (bosses stand > 4 tiles tall).
        const bs = MONSTER_STATS[bossM.type].size;
        const bp = this.prevEntityPositions.get(bossM.id) ?? bossM.position;
        const topT = bossM.type.startsWith('boss_')
          ? bp.y + bs - monsterArtHeight(true, Math.floor(TILE_SIZE * bs)) / TILE_SIZE
          : bp.y;
        this.camera.setBossPoint(bp.x + bs / 2, bp.y + bs / 2, topT);
      }
      this.camera.setThreat(this.threatNear);
      if (this.firstRender) {
        this.camera.requestSnap();
        this.firstRender = false;
      }
    }

    // Boss room detection
    const isBossPhase = state.phase === 'boss';
    if (isBossPhase && !this.wasBossPhase) {
      this.camera.enterBossRoom();
      // Boss entrance: a slow push-in on the arena ([boss-bright]: no red flash)
      this.camera.beat('reveal');
      this.camera.shake(4, 360);
      if (QUALITY_PRESETS[this.quality].particles) {
        this.particles.emitBossEntrance(this.logicalWidth, this.logicalHeight);
      }
    } else if (!isBossPhase && this.wasBossPhase) {
      this.camera.leaveBossRoom();
      if (state.phase === 'playing' || state.phase === 'victory') this.camera.beat('victory');
    }
    this.wasBossPhase = isBossPhase;

    // Update dungeon bounds
    this.camera.setBounds(state.dungeon.width, state.dungeon.height);
    this.syncHudBand();
    this.camera.update(dt);
    this.allyQuiet += ((this.camera.partyFight > 0.05 ? 1 : 0) - this.allyQuiet) * (1 - Math.exp(-dt * ALLY_QUIET_RATE)); // [camera-party]
    this.guide.update(state, localPlayerId, dt, this.threatNear); // [camera-guide]

    // Update particles
    if (preset.particles) {
      if (!frozenFrame) this.particles.update(dt);
    }
    // Ambient emitters (dust, drips, floor motes, boss aura, torch sparks,
    // projectile trails): medium and high. The low tier keeps its small pool
    // for hits and deaths.
    if (preset.ambientParticles) {
      // Spawn ambient dust particles (more frequent)
      this.dustSpawnTimer += dt;
      if (this.dustSpawnTimer >= 0.3) {
        this.dustSpawnTimer -= 0.3;
        const camX = this.camera.scrollX;
        const camY = this.camera.scrollY;
        this.particles.emitDustAmbient(camX, camY, this.logicalWidth, this.logicalHeight);

        // Occasional water drip in explored rooms
        if (Math.random() < 0.15) {
          const dripX = camX + Math.random() * this.logicalWidth;
          const dripY = camY + Math.random() * this.logicalHeight * 0.3;
          this.particles.emitDrip(dripX, dripY);
        }

        // Floor-themed ambient particle bursts (subtle, every 300ms)
        const floor = state.dungeon.currentFloor;
        const fx = camX + Math.random() * this.logicalWidth;
        const fy = camY + Math.random() * this.logicalHeight;
        if (floor === 5 && Math.random() < 0.6) {
          // Spider queen floor — violet gas wisps
          this.particles.emitPoisonCloud(fx, fy);
        } else if (floor === 8 && Math.random() < 0.5) {
          // Lava floor — upward-drifting embers
          this.particles.emitBurnFlare(fx, fy);
        } else if (floor === 9 && Math.random() < 0.4) {
          // Spirits floor — cold blue shimmer
          this.particles.emitFreezeShatter(fx, fy);
        } else if (floor === 10 && Math.random() < 0.5) {
          // Throne — downward drifting ash (reuse dust with gravity)
          this.particles.emitDrip(fx, fy - 40);
        }
      }

      const emitNow = this.emit60;
      // Boss aura particles
      if (isBossPhase && emitNow) {
        for (let i = 0; i < monstersArr.length; i++) {
          const m = monstersArr[i];
          if (m.type === 'boss_demon' && m.alive) {
            const wx = m.position.x * TILE_SIZE + TILE_SIZE;
            const wy = m.position.y * TILE_SIZE + TILE_SIZE;
            this.particles.emitBossAura(wx, wy);
          }
        }
      }

      // Torch flame particles
      this.updateTorchParticles(state);

      // Projectile trail particles
      if (emitNow) this.emitProjectileTrails(projectilesArr);
    }

    // Decay screen flash
    if (this.screenFlashAlpha > 0) {
      this.screenFlashAlpha = Math.max(0, this.screenFlashAlpha - dt * 6); // ~0.1s decay
    }

    if (this.hurtEdge > 0) this.hurtEdge = Math.max(0, this.hurtEdge - dt * HURT_EDGE_DECAY); // [hit-pop]

    // Decay loot flash
    if (this.lootFlashAlpha > 0) {
      this.lootFlashAlpha = Math.max(0, this.lootFlashAlpha - dt * 4);
    }

    // Build environmental decorations (deterministic, only rebuilds on floor change)
    this.buildEnvironmentalDecor(state);
    this.worldTime += dt;
    // The palette must be the new floor's before any chunk of it is baked.
    this.sprites.setFloorTheme(state.dungeon.currentFloor);
    this.decor.build(state);
    this.floorLife.build(state, this.decor);
    this.features.begin(state, this.decor.key, dt);

    // Check particle system screen flash request
    if (this.particles.screenFlashRequested) {
      // The spark emitter asks for a full-screen micro-flash on every hit,
      // including allies' hits. Hits now carry their own feedback (flash on
      // the struck sprite, impact ring, hitstop), so the request is dropped:
      // a whole-screen blink per hit was the main source of flash fatigue.
      this.particles.screenFlashRequested = false;
    }

    // Detect HP changes for flash effects + damage numbers
    this.detectHpChanges(state, localPlayerId, playersArr, monstersArr);
    if (this.predImpactAt > 0 && this.nowMs >= this.predImpactAt) {
      this.predImpactAt = 0;
      const lp = state.players[localPlayerId];
      if (lp) this.landPredictedImpact(lp, monstersArr);
    }
    this.detectStateTransitions(playersArr, monstersArr, localPlayerId);

    // Update fog of war
    this.updateFog(state, localPlayerId, playersArr);

    // Update damage numbers
    this.updateDamageNumbers(dt);

    this.ps(0);
    // --- Draw to offscreen at logical resolution ---
    const ctx = this.offCtx;
    ctx.setTransform(this.renderScale, 0, 0, this.renderScale, 0, 0);
    // [world-visual] Smooth on every tier: glow canvases and painted art are
    // magnified 2-3× (dense tiers) or shrunk 3× (1×), and nearest-neighbour
    // turned their gradients into blocks and their detail into noise.
    ctx.imageSmoothingEnabled = true;

    // Apply zoom
    const zoom = this.camera.zoom;
    // [smooth] Sub-pixel scroll: the scene is shifted by what the integer
    // scroll rounded away, snapped to this frame's device pixel.
    this.camera.setPixelQuantum(this.renderScale * zoom);
    const subX = this.camera.subX;
    const subY = this.camera.subY;
    this.subX = subX; this.subY = subY;
    this.pxQ = this.renderScale * zoom;
    this.worldText.begin(zoom, this.logicalWidth / 2, this.logicalHeight / 2, subX, subY);
    // Heroes are baked at the density they land on in the offscreen frame.
    // [camera-guide] For the highest zoom the camera can reach here, so dynamic
    // zoom never re-bakes them (the density buckets are coarse).
    setHeroDensity(this.renderScale * this.camera.densityZoom * HERO_GAME_SCALE);
    // At most ~4 ms of hero bakes per frame; further misses draw a stand-in
    // frame and bake when idle (HeroSprites.beginHeroFrame). [bake-lean] On the
    // low tier none: a bake there costs a whole frame; a miss with any stand-in
    // (another pose, another density) draws that and bakes in the next idle slot.
    beginHeroFrame(this.quality === 'low' ? 0 : 4);
    ctx.save();
    if (zoom !== 1) {
      const cx = this.logicalWidth / 2;
      const cy = this.logicalHeight / 2;
      ctx.translate(cx, cy);
      ctx.scale(zoom, zoom);
      ctx.translate(-cx, -cy);
    }
    if (subX !== 0 || subY !== 0) ctx.translate(-subX, -subY);

    // Clear: beyond the map takes the act's unexplored tone ([verdant]; was black).
    ctx.fillStyle = CLEAR_BY_ACT[actOfFloor(state.dungeon.currentFloor)] ?? CLEAR_BY_ACT[0];
    ctx.fillRect(
      -this.logicalWidth, -this.logicalHeight,
      this.logicalWidth * 3, this.logicalHeight * 3,
    );

    const camX = this.camera.scrollX;
    const camY = this.camera.scrollY;

    // Calculate visible tile range
    const effectiveW = this.logicalWidth / zoom;
    const effectiveH = this.logicalHeight / zoom;
    const startTileX = Math.max(0, Math.floor(camX / TILE_SIZE) - 1);
    const startTileY = Math.max(0, Math.floor(camY / TILE_SIZE) - 1);
    const endTileX = Math.min(state.dungeon.width, Math.ceil((camX + effectiveW) / TILE_SIZE) + 1);
    const endTileY = Math.min(state.dungeon.height, Math.ceil((camY + effectiveH) / TILE_SIZE) + 1);

    // 1. Render tiles: baked ground chunks (floors, walls, room dressing), then
    // the tiles that change or animate.
    this.renderTiles(ctx, state, camX, camY, startTileX, startTileY, endTileX, endTileY, zoom, dt);
    this.ps(1);

    // 2. Ceiling drips (the old pixel bones / cobwebs / cracks now live in the decor bake)
    if (preset.ambient) {
      this.renderEnvironmentalDecor(ctx, camX, camY, dt);
    }

    // 2b. Ground marks left by the fight. Under the torch glow, so a scorch in a
    // lit corner reads as lit, and under every entity.
    this.decals.update(dt);
    this.decals.render(ctx, camX, camY, this.logicalWidth / zoom, this.logicalHeight / zoom);

    if (preset.ambient && this.ambientEnabled) {
      const vw = this.logicalWidth / zoom, vh = this.logicalHeight / zoom;
      const lx = camX - (vw - this.logicalWidth) / 2, ly = camY - (vh - this.logicalHeight) / 2;
      this.floorLife.render(ctx, camX, camY, lx, ly, lx + vw, ly + vh, this.worldTime, dt, playersArr, state.dungeon.tiles, this.reducedMotion);
    }

    // 2c. Render torch light sources on floor (additive glow on top)
    if (preset.effects) {
      this.renderTorchLights(ctx, camX, camY);
    }

    // 2d. Light map — dims the ground to the floor's ambient and lets torches,
    // heroes and spells carve warm pools out of it. Runs before telegraphs and
    // entities so those keep their full colour and stay readable.
    if (preset.lightMap) {
      this.renderLightMap(ctx, state, playersArr, monstersArr, projectilesArr, lootArr, camX, camY, hasDarkness, isBossPhase);
    }
    this.renderTorchFlames(ctx, camX, camY); // [world-visual]

    // 2e. Atmosphere over the lit floor, still under telegraphs and entities:
    // the boss sigil's breath, light shafts with dust (high only), decor flames,
    // and the open-stairwell / chest / gate glows.
    {
      const viewW = this.logicalWidth / zoom;
      const viewH = this.logicalHeight / zoom;
      const vx = camX - (viewW - this.logicalWidth) / 2;
      const vy = camY - (viewH - this.logicalHeight) / 2;
      if (preset.effects) renderSigilPulse(ctx, this.decor, camX, camY, this.worldTime, isBossPhase);
      if (preset.shadowDynamic && this.ambientEnabled) renderShafts(ctx, this.decor, camX, camY, viewW + vx - camX, viewH + vy - camY, this.worldTime, actOfFloor(state.dungeon.currentFloor));
      renderFlames(ctx, this.decor, camX, camY, viewW, viewH, this.worldTime);
      if (preset.effects && this.ambientEnabled && !this.reducedMotion) this.floorLife.renderMotes(ctx, camX, camY, vx, vy, vx + viewW, vy + viewH, this.worldTime);
      this.features.renderGlows(ctx, camX, camY, preset.effects ? 1 : 0);
    }

    this.ps(2);
    // 3. Highlight interactable tiles (chests, stairs) with pulsing glow
    this.renderInteractableHighlights(ctx, state, camX, camY, localPlayerId);
    // [camera-guide] Objective chevron, target beacon, unexplored doorways.
    this.guide.renderGround(ctx, state, localPlayer, camX, camY, this.camera, this.fogGrid);

    // 4b. Attack telegraphs — drawn on the ground, under every entity, so an
    // incoming attack is readable even in a crowded room.
    this.renderTelegraphs(ctx, monstersArr, camX, camY);
    // [blast-read] Countdowns run smooth between server ticks; fuses and armed
    // bombs are read off the state, and the ones that went off explode here.
    setArmAge((now - this.lastArrivedAt) / TICK_MS);
    this.blastFx.update(
      state, monstersArr, this.lastArrivedAt,
      localPlayer && localPlayer.alive ? localPlayer.position.x : NaN, localPlayer ? localPlayer.position.y : NaN,
      preset.particles,
    );
    if (this.emit60 && preset.particles) this.blastFx.emitSparks(this.camera);
    // Monster-side danger zones (arming → hit → linger), tethers and aura rings.
    renderDangers(ctx, state, camX, camY, this.logicalWidth, this.logicalHeight, this.animFrame, this.highContrastTelegraph);
    this.trackDangerLandings(state); // [heavy-tell] landing flash of the ground shapes
    this.blastFx.render(ctx, camX, camY, now, this.highContrastTelegraph, this.hotGround, false, this.animFrame);
    renderMonsterLinks(ctx, state, monstersArr, camX, camY, this.animFrame);

    // 4c. Player-made ground zones (acid pools, fused brews) and their one-shot
    // effects. Same layer as telegraphs: on the floor, under everything.
    this.classFx.update(state, playersArr, projectilesArr, localPlayerId, this.animFrame, dt, preset.particles, this.emit60);
    this.classFx.renderGround(ctx, state, camX, camY, this.animFrame);
    this.castFx.render(ctx, camX, camY, this.nowMs); // [skill-fx]
    // 4c. Room props: the Sunak altar and the Meydan brazier, on their room's
    // centre tile, under the entities.
    this.renderRoomProps(ctx, state, camX, camY, localPlayerId);
    // 4d. Sefer olayları (tüccar, sandık, sınav, totem, cüce) ve Kuşatma işaretleri.
    renderRunProps(ctx, state, this.camera, camX, camY, this.animFrame);
    renderGoblinGlow(ctx, state, camX, camY, this.animFrame);
    renderHorde(ctx, state, this.camera, camX, camY, this.animFrame, this.highContrastTelegraph);
    // 4d. Puzzle / timing rooms: plates, runes, spikes, lanes, start stone, chest.
    renderPuzzleGround(ctx, state, camX, camY, effectiveW, effectiveH, this.animFrame, localPlayerId, this.worldText);
    // 4e. Takım odaları, işaret halkaları, uyum halkaları (shared/coop.ts).
    this.coopFx.renderGround(ctx, state, camX, camY, this.animFrame, now);
    // 4e. Kat keşfi: çatlaklar, kor bacaları, kayıp sayfalar, sarkıt / püskürme telegrafları.
    renderFloorGround(ctx, state, camX, camY, effectiveW, effectiveH, this.animFrame, this.highContrastTelegraph);

    // 5. Render loot (labels read the local hero's drawn position)
    {
      const lp = localPlayer && localPlayer.alive ? this.prevEntityPositions.get(localPlayerId) ?? localPlayer.position : null;
      this.lootRefOn = lp !== null;
      if (lp) { this.lootRefX = lp.x; this.lootRefY = lp.y; }
    }
    // [chest-open] Açılan sandıklar ganimetin altında.
    this.features.renderOpening(ctx, camX, camY, preset.effects);
    this.renderLoot(ctx, lootArr, camX, camY);
    // 5a. Güç Küreleri on the ground (shared/powerups.ts).
    renderPowerOrbs(ctx, state, camX, camY, effectiveW, effectiveH, this.animFrame);
    renderArenaGround(ctx, state, camX, camY, effectiveW, effectiveH, this.animFrame); // [training] [duel] halka, takım, kukla

    // 5b. Death shards: debris on the ground layer, under the living.
    this.fx.renderShards(ctx, camX, camY);

    this.ps(3);
    // A frame much coarser than the screen (the medium/low tiers, phones) would
    // turn the chibis into blocks: they are drawn after the upscale instead, at
    // screen resolution (see the overlay pass at the end of render()).
    // [hi-res] Painted monster and boss bodies join that pass, so they are as
    // crisp as the heroes beside them; particles and hit effects follow them
    // there to stay on top of the bodies they burst from.
    const devSX = this.canvas.width / this.logicalWidth;
    const devSY = this.canvas.height / this.logicalHeight;
    const heroOverlay = Math.min(devSX, devSY) >= this.renderScale * 1.5;
    const monsterOverlay = heroOverlay;
    this.monsterOverlay = monsterOverlay;
    this.bodyN = 0;
    clearDeferred(QUALITY_PRESETS[this.quality].limbs); // [limbs] budget of meshed bodies this frame
    // 6. Render monsters (painted art picks its pre-halved level from the frame's density)
    setArtDensity(this.renderScale * this.camera.zoom);
    // [boss-layer] Bosses are drawn later, above the mobs (see below).
    this.bossRingN = 0;
    this.bossFootY = NaN;
    for (let i = 0; i < monstersArr.length; i++) {
      const m = monstersArr[i];
      if (!m.alive || m.hidden || !m.type.startsWith('boss_')) continue;
      this.bossFootY = m.position.y + MONSTER_STATS[m.type].size;
      break;
    }
    // [boss-pose] Boss signature moves arm ground dangers instead of running
    // attackPhase, so the painting never moved for them. The most-armed danger
    // drives a casting crouch; a nearly armed one going off is the strike.
    {
      let arm = 0;
      if (this.bossFootY === this.bossFootY && state.dangers) {
        for (const id in state.dangers) {
          const d = state.dangers[id];
          if (d.armLeft <= 0 || d.armTotal <= 0) continue;
          const k = 1 - d.armLeft / d.armTotal;
          if (k > arm) arm = k;
        }
      }
      if (this.bossArmPrev > 0.7 && arm < this.bossArmPrev - 0.3) this.bossDangerFireAt = this.nowMs;
      this.bossArmPrev = arm;
      this.bossArm = arm;
    }
    this.renderMonsters(ctx, monstersArr, camX, camY, dt, false);
    // 6b. Puzzle room objects that stand up: blocks, braziers, mirrors, flame wheel, boulders, turret.
    renderPuzzleObjects(ctx, state, camX, camY, effectiveW, effectiveH, this.animFrame);
    // 6c. Kat keşfi: lahitler, kristaller, Gezgin Ruh.
    renderFloorObjects(ctx, state, camX, camY, effectiveW, effectiveH, this.animFrame);
    this.memoryFx.render(ctx, state, camX, camY, effectiveW, effectiveH, now, this.reducedMotion);
    this.memoryFx.speak(this.worldText, state, camX, camY, now, this.prevEntityPositions);

    // 7. Render projectiles
    this.renderProjectiles(ctx, projectilesArr, camX, camY);

    this.ps(4);
    // 8c. Fog of war, now drawn OVER the entities.
    //
    // [fog-heroes] Over the mobs, projectiles and loot, under the heroes and
    // what hangs on them: the party always sees itself (its own tiles are lit),
    // but the soft fog field spreads a tile, so a hero hugging a one-tile wall
    // with an unexplored room behind it sank half into the dark. The hi-res
    // tier already drew heroes after the fog (overlay pass); both tiers agree now.
    //
    // It used to run before them, with a comment saying entities "stay bright" —
    // but that meant every monster on the floor was visible at full brightness
    // through solid walls, in rooms the player had never entered. Occluding them
    // is both the correct read and a real gameplay change: scouting now requires
    // actually going there. Particles, damage numbers and UI still draw on top.
    this.renderFog(ctx, state, camX, camY, startTileX, startTileY, endTileX, endTileY, localPlayerId, playersArr);
    // [camera-guide] The camera may look past the map's edge; that ground is
    // "unexplored", in the fog's own colour, not a hard black band.
    {
      const vw = this.logicalWidth / zoom, vh = this.logicalHeight / zoom;
      const vx = camX - (vw - this.logicalWidth) / 2, vy = camY - (vh - this.logicalHeight) / 2;
      const mw = state.dungeon.width * TILE_SIZE, mh = state.dungeon.height * TILE_SIZE;
      ctx.fillStyle = CLEAR_BY_ACT[actOfFloor(state.dungeon.currentFloor)] ?? CLEAR_BY_ACT[0];
      if (vx < 0) ctx.fillRect(vx - camX - 2, vy - camY - 2, -vx + 2, vh + 4);
      if (vx + vw > mw) ctx.fillRect(mw - camX, vy - camY - 2, vx + vw - mw + 2, vh + 4);
      if (vy < 0) ctx.fillRect(vx - camX - 2, vy - camY - 2, vw + 4, -vy + 2);
      if (vy + vh > mh) ctx.fillRect(vx - camX - 2, mh - camY, vw + 4, vy + vh - mh + 2);
    }

    // 8. Render players (dash afterimages first, so the rogue stands on top of them)
    this.classFx.renderGhosts(ctx, camX, camY, this.animFrame);
    // [boss-layer] Boss above every mob and effect under it; heroes standing
    // behind it (feet higher up the screen) first, the rest and always the local
    // hero after it, so the boss is never buried and the player never lost.
    const hasBoss = this.bossFootY === this.bossFootY;
    if (!heroOverlay) {
      if (hasBoss) {
        this.renderPlayers(ctx, playersArr, state, camX, camY, localPlayerId, dt, 1);
        this.renderMonsters(ctx, monstersArr, camX, camY, dt, true);
        this.renderPlayers(ctx, playersArr, state, camX, camY, localPlayerId, dt, 2);
      } else {
        this.renderPlayers(ctx, playersArr, state, camX, camY, localPlayerId, dt, 0);
      }
    } else if (hasBoss) {
      this.renderMonsters(ctx, monstersArr, camX, camY, dt, true);
    }
    renderRelicFx(ctx, playersArr, this.prevEntityPositions, camX, camY, this.animFrame); // wisps + evolved weapon (shared/relics.ts)
    renderPowerAuras(ctx, playersArr, camX, camY, this.animFrame); // Güç Küreleri: rings, Rüzgâr trail
    // Second-skill marks on top of entities (ward shell, roots, blindness…).
    this.classFx.renderOverlays(ctx, playersArr, monstersArr, projectilesArr, camX, camY, this.animFrame);
    this.ps(5);
    // Weapon smears, impact rings, glints, light pillars, death shards: after
    // the fog with the heroes they burst from ([fog-heroes]); they only happen
    // where the party is, which is lit ground.
    if (!monsterOverlay) this.fx.render(ctx, camX, camY);
    this.ps(6);

    // 8b. Aim reticle + the enemy the shot will actually snap to. Without this the
    // player has no way to know whether manual aim or auto-target is in control.
    if (!monsterOverlay) this.renderAimIndicator(ctx, playersArr, monstersArr, localPlayerId, camX, camY);
    // 8d. Takım işaretleri, sözler, uyum bağları — sisin üstünde: arkadaşın işareti duvar ardından da görünür.
    this.coopFx.renderOverlay(ctx, state, camX, camY, effectiveW, effectiveH, this.animFrame, now, this.worldText, localPlayerId);

    this.ps(7);
    // 9. Render particles
    if (preset.particles && !monsterOverlay) {
      this.particles.render(ctx, camX, camY, this.logicalWidth, this.logicalHeight);
    }

    this.ps(8);
    // 9b. Dying entity squash+spin animations (on top of particles)
    this.updateAndRenderDyingEntities(ctx, camX, camY, dt);
    // 9c. Readability: the edges of every incoming attack and arming danger
    // zone are drawn again over the effects. However much is exploding, the
    // red line the player must step out of is never hidden.
    this.renderTelegraphs(ctx, monstersArr, camX, camY, true);
    renderDangerEdges(ctx, state, camX, camY, this.logicalWidth / zoom, this.logicalHeight / zoom, this.highContrastTelegraph);
    if (!monsterOverlay) this.blastFx.render(ctx, camX, camY, now, this.highContrastTelegraph, this.hotGround, true, this.animFrame);
    // 9c'. [boss-layer] The boss's silhouette ring (baked: dark outer + light inner
    // band) over heroes, particles, effects and the red edges: its shape reads
    // through the effect cloud, through allies in front and through stacked rings.
    if (this.bossRingN > 0 && !heroOverlay) this.renderBossRings(ctx, playersArr, camX, camY);

    // 10. Render damage numbers
    this.renderDamageNumbers(ctx, camX, camY);
    if (!monsterOverlay) this.guide.renderOver(ctx, state, camX, camY, this.camera, this.reducedMotion); // [camera-guide] aggro "!"
    if (localPlayer) { // [camera-guide] objective chevron, at the hero as drawn (interpolated)
      const lp = this.prevEntityPositions.get(localPlayerId);
      this.guide.renderChevron(ctx, localPlayer, lp ? lp.x : localPlayer.position.x, lp ? lp.y : localPlayer.position.y, camX, camY);
      this.guide.renderHint(this.worldText, lp ? lp.x : localPlayer.position.x, lp ? lp.y : localPlayer.position.y, camX, camY);
      this.guide.renderGoalText(this.worldText, this.camera, camX, camY, this.byStairs); // [start-goal]
    }

    // Pop the zoom transform here — everything past this point is screen-space.
    // These passes all fillRect(0, 0, logicalW, logicalH); under the boss zoom of
    // 0.85 that covered only ~85% of the screen and left raw, ungraded borders.
    ctx.restore();
    this.worldText.screenSpace();

    this.ps(9);
    // [world-visual] The full-frame passes below are 1:1 blits (vignettes, grain,
    // flashes): nearest sampling keeps them on the fast path. Bloom sets its own.
    ctx.imageSmoothingEnabled = false;
    // 10b. The boss bar is the HUD's (hud/Frames.tsx → BossBar), story bosses
    // and Bekçi alike; it used to be drawn here too, in the 3×5 bitmap face.

    // 10c. Bloom post-processing — subtle glow for premium feel (before vignette/grain)
    if (preset.bloom > 0) {
      this.renderBloom(ctx, this.offscreen, preset.bloom);
    }

    // 10d. Color grading — floor theme + boss tint
    if (preset.colorGrade) {
      this.renderColorGrade(ctx, state.dungeon.currentFloor);
    }

    // 11. Post-processing effects (drawn on top of everything). The low-HP and
    // boss vignettes are feedback, not decoration: every tier draws them.
    {
      // Low HP — gentler pulsing red vignette (reduced from 0.4 → 0.25 max)
      if (localPlayer && localPlayer.alive) {
        const hpRatio = localPlayer.hp / localPlayer.maxHp;
        if (hpRatio < 0.25) {
          this.lowHpPulseTimer += dt * 2.5;
          const pulse = 0.5 + Math.sin(this.lowHpPulseTimer) * 0.5;
          const baseIntensity = (1 - hpRatio / 0.25) * 0.25;
          const intensity = baseIntensity * (0.6 + pulse * 0.4);
          this.renderRedVignette(ctx, intensity);
        } else if (hpRatio < 0.5) {
          // Subtle warning between 25-50% (reduced)
          this.lowHpPulseTimer += dt * 1.5;
          const pulse = 0.5 + Math.sin(this.lowHpPulseTimer) * 0.5;
          const baseIntensity = (1 - hpRatio / 0.5) * 0.08;
          this.renderRedVignette(ctx, baseIntensity * (0.7 + pulse * 0.3));
        } else {
          this.lowHpPulseTimer = 0;
        }
        // [hit-pop] Hit on you: the red edge, heavier on the side the blow came from.
        if (this.hurtEdge > 0.01) this.renderRedVignette(ctx, this.hurtEdge, this.hurtEdgeX, this.hurtEdgeY);
      }

      // [boss-bright] (10 Ara 2026, owner: "no screen-darkening in boss fights"): the boss phase
      // no longer lays a black + red sheet over the frame, darker ambient, a red multiply grade or
      // a heavier vignette; the room is lit like any other. Only the heat shimmer stays.
      if (isBossPhase && this.ambientEnabled && preset.ambient) this.renderHeatDistortion(ctx, nowSec);
      this.renderVignette(ctx, 0.06); // [verdant] was 0.1

      // Subtle film grain overlay (1.5% alpha). High tier only: a 64 px noise
      // tile stretched over the whole frame is ~5 ms on a CPU canvas, for a
      // change of at most 4/255 per pixel.
      if (this.ambientEnabled && preset.grain) this.renderFilmGrain(ctx, dt);
    }

    // Screen flash overlay
    if (this.screenFlashAlpha > 0.01) {
      ctx.globalAlpha = this.screenFlashAlpha;
      ctx.fillStyle = this.screenFlashColor;
      ctx.fillRect(0, 0, this.logicalWidth, this.logicalHeight);
      ctx.globalAlpha = 1;
    }


    // Loot pickup flash
    if (this.flashEnabled && this.lootFlashAlpha > 0.01) {
      ctx.globalAlpha = this.lootFlashAlpha;
      ctx.fillStyle = this.lootFlashColor;
      ctx.fillRect(0, 0, this.logicalWidth, this.logicalHeight);
      ctx.globalAlpha = 1;
    }

    // [camera-guide] Teammates off screen: class-coloured discs at the edge,
    // kept clear of the HUD's top and bottom bands.
    if (localPlayer && playersArr.length > 1) {
      const portrait = this.logicalHeight > this.logicalWidth;
      this.guide.renderEdges(ctx, state, localPlayerId, this.camera, this.logicalWidth, this.logicalHeight,
        this.logicalHeight * (portrait ? 0.26 : 0.17), this.logicalHeight * (portrait ? 0.3 : 0.2), 12);
    }
    if (localPlayer) this.guide.renderObjectiveEdge(ctx, this.worldText, this.camera, this.logicalWidth, this.logicalHeight); // [guide]

    this.ps(10);
    // [smooth-css] Slide both composited layers (frame + words/hero overlay) by
    // what the frame's pixel grid could not express. The frame is drawn at the
    // grid; the compositor moves the finished picture by a fraction of a frame
    // pixel, so the floor glides with the hero instead of stepping 3-4 screen
    // px at a time (that step against the smoothly drawn hero read as the
    // hero catching). Free: no redraw, a transform on two elements.
    this.applyFineShift(zoom);
    // --- Scale offscreen to main canvas ---
    // Filtered on every tier, like the frame layer ([world-visual]).
    if (this.frameLayer) {
      // Composited (attachFrameLayer): only the words and the hero overlay live here.
      this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    } else {
      this.ctx.imageSmoothingEnabled = true;
      this.ctx.drawImage(this.offscreen, 0, 0, this.canvas.width, this.canvas.height);
    }
    this.ps(11);
    // Words last, at the visible canvas's own density (WorldText). With the
    // hero overlay the flush waits for it: its name tags join the same queue,
    // so the layout lifts combat words clear of them on every tier.
    if (!heroOverlay) {
      this.worldText.flush(
        this.ctx,
        this.canvas.width / this.logicalWidth,
        this.canvas.height / this.logicalHeight,
        this.canvasDpr,
      );
    }
    this.ps(12);

    // Hero overlay pass (see heroOverlay above): same transform as the frame,
    // in screen pixels. Heroes then sit above the frame's late layers
    // (particles, vignette; the words still go over them, flushed after this
    // pass) — an acceptable trade on the tier
    // that needs it; allies the local player cannot see are left out, as the
    // fog would have hidden them.
    if (heroOverlay) {
      const g = this.ctx;
      g.save();
      g.setTransform(devSX, 0, 0, devSY, 0, 0);
      if (zoom !== 1) {
        const cx = this.logicalWidth / 2;
        const cy = this.logicalHeight / 2;
        g.translate(cx, cy);
        g.scale(zoom, zoom);
        g.translate(-cx, -cy);
      }
      // [smooth] Same sub-pixel shift as the frame: heroes stay glued to the floor.
      if (subX !== 0 || subY !== 0) g.translate(-subX, -subY);
      this.pxQ = Math.min(devSX, devSY) * zoom;
      setHeroDensity(Math.min(devSX, devSY) * this.camera.densityZoom * HERO_GAME_SCALE); // [camera-guide] [hero-size]
      // The words this pass queues (name tags, the Son nefes countdown) go into
      // the frame's queue, flushed once below: one layout for all of them.
      this.worldText.worldSpace(zoom, this.logicalWidth / 2, this.logicalHeight / 2, subX, subY);
      if (monsterOverlay) {
        // [hi-res] Same order as the frame: mobs, heroes behind the boss, the
        // boss, effects and particles, the attack edges again (the bodies now
        // stand over the frame's copy), then the rest and the local hero.
        setArtDensity(Math.min(devSX, devSY) * zoom);
        g.imageSmoothingEnabled = true;
        this.features.renderChestsOver(g, camX, camY, this.isTileLitFn);
        this.renderLootArtOver(g, lootArr, camX, camY);
        this.renderMonsterBodies(g, monstersArr, false);
        if (hasBoss) {
          this.renderPlayers(g, playersArr, state, camX, camY, localPlayerId, dt, 1);
          this.renderMonsterBodies(g, monstersArr, true);
        }
        this.fx.render(g, camX, camY);
        if (preset.particles) this.particles.render(g, camX, camY, this.logicalWidth, this.logicalHeight);
        this.renderTelegraphs(g, monstersArr, camX, camY, true);
        renderDangerEdges(g, state, camX, camY, this.logicalWidth / zoom, this.logicalHeight / zoom, this.highContrastTelegraph);
        this.blastFx.render(g, camX, camY, now, this.highContrastTelegraph, this.hotGround, true, this.animFrame); // [blast-read]
        // The aim bracket and the aggro "!" mark a body: over it, not under it.
        this.renderAimIndicator(g, playersArr, monstersArr, localPlayerId, camX, camY);
        this.guide.renderOver(g, state, camX, camY, this.camera, this.reducedMotion);
        this.renderPlayers(g, playersArr, state, camX, camY, localPlayerId, dt, hasBoss ? 2 : 0);
      } else {
        this.renderPlayers(g, playersArr, state, camX, camY, localPlayerId, dt);
      }
      // [boss-layer] Heroes sit on top in this pass: the ring goes over them here.
      if (this.bossRingN > 0) this.renderBossRings(g, playersArr, camX, camY);
      g.restore();
      this.worldText.screenSpace();
      this.worldText.flush(
        this.ctx,
        this.canvas.width / this.logicalWidth,
        this.canvas.height / this.logicalHeight,
        this.canvasDpr,
      );
    }
    this.ps(13);
    if (this.perf) {
      this.perf.frames++;
      if (this.perf.renderMs.length < 20000) this.perf.renderMs.push(performance.now() - frameStart);
    }

    // Clean up stale entity positions every ~60 frames (prevent memory leak, skip hot path)
    if (++this.entityCleanupCounter >= 60) {
      this.entityCleanupCounter = 0;
      this.interp.sweep();
      for (const id of this.prevEntityPositions.keys()) {
        if (!state.monsters[id] && !state.players[id]) {
          this.prevEntityPositions.delete(id);
        }
      }
      for (const id of this.prevHp.keys()) {
        if (!state.monsters[id] && !state.players[id]) {
          this.prevHp.delete(id);
        }
      }
      for (const id of this.reacts.keys()) {
        if (!state.monsters[id] && !state.players[id]) this.reacts.delete(id);
      }
    }

    // Auto-quality (Quality.ts): the drawn-frame gap against the tier's target.
    const frameTime = performance.now() - frameStart;
    const capNow = this.isMobile ? preset.fpsCap : preset.fpsCapDesktop;
    // [fps] An uncapped tier is judged against at most 120 fps: on a 165/240 Hz
    // screen the refresh period (4-6 ms) is a bonus, not a bar — judged against
    // it, a PC that drew 150 fps was marked "late" and dropped to the low tier.
    const expected = Math.max(this.vsyncMs, capNow > 0 ? 1000 / capNow : 1000 / HIGH_REFRESH_TARGET);
    // [no-blackout] (10 Ara 2026, sahibi: "Windows'ta hasar yiyince, vururken, sandık açarken bir anda kararma"):
    // a tier change resizes the offscreen frame, and resizing a canvas clears it. Done here, after the frame was
    // drawn, the page showed that cleared layer for a frame (black screen) exactly when load spiked (hits, bursts).
    // The new tier is applied at the start of the next drawn frame, before anything is painted.
    const nextTier = this.governor.sample(frameTime, sinceLast, expected, now);
    if (nextTier) this.pendingTier = nextTier;
  }

  /** [no-blackout] Tier chosen by the governor, applied before the next frame is drawn. */
  private pendingTier: QualityLevel | null = null;

  // ===== VISUAL EFFECTS =====

  /**
   * Render dark vignette (dark corners) from a cached canvas. The cache is
   * built at the frame's backing density, so it lands 1:1 on the offscreen:
   * a scaled full-frame drawImage cost ~5 ms on a CPU canvas at the high tier,
   * an unscaled one under 1 ms. Rebuilt when the frame or density changes.
   */
  private renderVignette(ctx: CanvasRenderingContext2D, intensity: number): void {
    const rs = this.renderScale;
    if (this.vignetteCanvas && this.vignetteCanvas.width !== this.logicalWidth * rs) this.vignetteCanvas = null;
    if (!this.vignetteCanvas) {
      const w = this.logicalWidth;
      const h = this.logicalHeight;
      const cx = w / 2;
      const cy = h / 2;
      const radius = Math.max(cx, cy);
      this.vignetteCanvas = document.createElement('canvas');
      this.vignetteCanvas.width = w * rs;
      this.vignetteCanvas.height = h * rs;
      const vCtx = this.vignetteCanvas.getContext('2d');
      if (vCtx) {
        vCtx.scale(rs, rs);
        const gradient = vCtx.createRadialGradient(cx, cy, radius * 0.4, cx, cy, radius * 1.2);
        gradient.addColorStop(0, 'rgba(0,0,0,0)');
        gradient.addColorStop(1, 'rgba(0,0,0,1)');
        vCtx.fillStyle = gradient;
        vCtx.fillRect(0, 0, w, h);
      }
    }
    ctx.globalAlpha = intensity;
    ctx.drawImage(this.vignetteCanvas, 0, 0, this.logicalWidth, this.logicalHeight);
    ctx.globalAlpha = 1;
  }

  /** Render pulsing red vignette for low HP — cached canvas, intensity via globalAlpha */
  private renderRedVignette(ctx: CanvasRenderingContext2D, intensity: number, dirX = 0, dirY = 0): void {
    // Rebuild red vignette cache only when needed (shape is fixed, intensity
    // changes); backing density as in renderVignette.
    const rs = this.renderScale;
    if (this.redVignetteCanvas && this.redVignetteCanvas.width !== this.logicalWidth * rs) this.redVignetteCanvas = null;
    if (!this.redVignetteCanvas) {
      const w = this.logicalWidth;
      const h = this.logicalHeight;
      const cx = w / 2;
      const cy = h / 2;
      const radius = Math.max(cx, cy);
      this.redVignetteCanvas = document.createElement('canvas');
      this.redVignetteCanvas.width = w * rs;
      this.redVignetteCanvas.height = h * rs;
      const rCtx = this.redVignetteCanvas.getContext('2d');
      if (rCtx) {
        rCtx.scale(rs, rs);
        const gradient = rCtx.createRadialGradient(cx, cy, radius * 0.3, cx, cy, radius * 1.1);
        gradient.addColorStop(0, 'rgba(0,0,0,0)');
        gradient.addColorStop(0.5, 'rgba(127,29,29,0)');
        gradient.addColorStop(1, 'rgba(220,38,38,1)');
        rCtx.fillStyle = gradient;
        rCtx.fillRect(0, 0, w, h);
      }
    }
    ctx.globalAlpha = intensity;
    if (dirX === 0 && dirY === 0) {
      ctx.drawImage(this.redVignetteCanvas, 0, 0, this.logicalWidth, this.logicalHeight);
    } else {
      // [hit-pop] Drawn larger and slid so the attacker's side keeps its full red edge and the far side
      // falls off screen (`dir` is the blow's direction: the attacker is on the other side).
      const w = this.logicalWidth, h = this.logicalHeight;
      const k = (HURT_EDGE_SCALE - 1) / 2;
      ctx.drawImage(this.redVignetteCanvas, -w * k + dirX * w * k, -h * k + dirY * h * k, w * HURT_EDGE_SCALE, h * HURT_EDGE_SCALE);
    }
    ctx.globalAlpha = 1;
  }

  /** Render subtle film grain noise overlay */
  private renderFilmGrain(ctx: CanvasRenderingContext2D, dt: number): void {
    if (!this.grainCanvas) return;
    this.grainPhase += dt;
    // Cycle grain every ~0.1s by shifting the source
    if (this.grainPhase > 0.1) {
      this.grainPhase -= 0.1;
      this.createGrainCanvas(); // regenerate noise
    }
    // [world-visual] Tiled one noise texel per backing pixel. Stretching the
    // 64 px tile over the frame made 7 px blocks that showed as a faint
    // checkerboard in every dark area (the "blocky fog patches").
    let pat = this.grainPatterns[this.grainIndex];
    if (pat === undefined) {
      pat = ctx.createPattern(this.grainCanvas, 'repeat');
      this.grainPatterns[this.grainIndex] = pat;
    }
    if (!pat) return;
    ctx.save();
    const ox = (this.grainIndex * 37) & 63;
    const oy = (this.grainIndex * 23) & 63;
    ctx.setTransform(1, 0, 0, 1, -ox, -oy);
    ctx.globalAlpha = 0.022;
    ctx.fillStyle = pat;
    ctx.fillRect(ox, oy, this.offscreen.width, this.offscreen.height);
    ctx.restore();
  }

  /** Create grain noise canvas pool (pre-generate multiple frames to avoid per-frame createImageData) */
  private createGrainCanvas(): void {
    const size = 64;
    const GRAIN_POOL_SIZE = 8;

    // Only build pool once
    if (this.grainCanvases.length === 0) {
      for (let f = 0; f < GRAIN_POOL_SIZE; f++) {
        const c = document.createElement('canvas');
        c.width = size;
        c.height = size;
        const gCtx = c.getContext('2d');
        if (!gCtx) continue;
        const imageData = gCtx.createImageData(size, size);
        const data = imageData.data;
        for (let i = 0; i < data.length; i += 4) {
          const v = Math.random() * 255;
          data[i] = v;
          data[i + 1] = v;
          data[i + 2] = v;
          data[i + 3] = 255;
        }
        gCtx.putImageData(imageData, 0, 0);
        this.grainCanvases.push(c);
      }
    }

    // Cycle to next pre-generated canvas (O(1), no allocation)
    this.grainIndex = (this.grainIndex + 1) % this.grainCanvases.length;
    this.grainCanvas = this.grainCanvases[this.grainIndex];
  }

  /** Render heat distortion for boss room (subtle horizontal scanline shift) */
  private renderHeatDistortion(ctx: CanvasRenderingContext2D, time: number): void {
    // Very subtle: shift a few scanlines horizontally by 1px based on sine wave
    // Step size adapts to quality: fewer drawImage calls on lower quality
    const w = this.logicalWidth;
    const h = this.logicalHeight;
    const step = this.quality === 'high' ? 6 : 10;
    const rs = this.renderScale;
    ctx.globalAlpha = 0.04;
    for (let y = 0; y < h; y += step) {
      const shift = Math.sin(time * 2 + y * 0.15) * 1.5;
      ctx.drawImage(this.offscreen, 0, y * rs, w * rs, 3 * rs, shift, y, w, 3);
    }
    ctx.globalAlpha = 1;
  }

  // ===== ENVIRONMENTAL DECORATIONS =====

  /** Public: add blood splatter when a monster dies (call from game logic) */
  /**
   * Ground mark where something died. `color` is the monster's own colour, so a
   * slime leaves green and a skeleton leaves bone dust.
   */
  addBloodSplatter(worldX: number, worldY: number, color = '#7f1d1d', scale = 1): void {
    this.decals.spawn(worldX, worldY, DECAL_BLOOD, scale, color);
  }

  /** Burn mark — fire damage, explosions, lava. */
  addScorch(worldX: number, worldY: number, scale = 1): void {
    this.decals.spawn(worldX, worldY, DECAL_SCORCH, scale);
  }

  /** Frost patch — freeze effects. Thaws faster than the other marks. */
  addFrost(worldX: number, worldY: number, scale = 1): void {
    this.decals.spawn(worldX, worldY, DECAL_FROST, scale);
  }

  /** Impact pit — boss slams and heavy landings. */
  addCrater(worldX: number, worldY: number, scale = 1): void {
    this.decals.spawn(worldX, worldY, DECAL_CRATER, scale);
  }

  /** Trigger loot pickup screen flash */
  /**
   * Sparkle burst where loot was picked up. emitGoldPickup and emitLootPickup were
   * authored and never called — pickups only ever got a full-screen colour flash,
   * with nothing happening at the actual pickup point.
   */
  /**
   * Burst at a room's doorways when its seal lifts. Rooms lock during combat, and
   * nothing told the player when they had opened again — emitDoorOpen was written
   * for this and never called.
   */
  emitRoomUnlock(room: { x: number; y: number; width: number; height: number }): void {
    if (!QUALITY_PRESETS[this.quality].particles) return;
    const cx = (room.x + room.width / 2) * TILE_SIZE;
    const midY = (room.y + room.height / 2) * TILE_SIZE;
    this.particles.emitDoorOpen(room.x * TILE_SIZE, midY);
    this.particles.emitDoorOpen((room.x + room.width) * TILE_SIZE, midY);
    this.particles.emitDoorOpen(cx, room.y * TILE_SIZE);
  }

  emitPickupBurst(worldX: number, worldY: number, lootType: string): void {
    if (!QUALITY_PRESETS[this.quality].particles) return;
    const x = worldX * TILE_SIZE + TILE_SIZE / 2;
    const y = worldY * TILE_SIZE + TILE_SIZE / 2;
    if (lootType === 'gold') this.particles.emitGoldPickup(x, y);
    else this.particles.emitLootPickup(x, y);
  }

  triggerLootFlash(color: string): void {
    this.lootFlashAlpha = 0.25;
    this.lootFlashColor = color;
  }

  /** Clear all decorations (called on floor change) */
  clearDecorations(): void {
    this.decals.clear();
    this.boneFragments = [];
    this.cobwebPositions = [];
    this.floorCracks = [];
  }

  /** Build environmental decorations for the current floor layout */
  /** Burst when the party arrives on a new floor. */
  private emitFloorArrival(state: GameState, players: PlayerState[]): void {
    if (!QUALITY_PRESETS[this.quality].particles) return;
    for (let i = 0; i < players.length; i++) {
      if (!players[i].alive) continue;
      this.particles.emitFloorTransition(
        players[i].position.x * TILE_SIZE + TILE_SIZE / 2,
        players[i].position.y * TILE_SIZE + TILE_SIZE / 2,
      );
    }
  }

  private buildEnvironmentalDecor(state: GameState): void {
    const floorId = state.dungeon.currentFloor ?? 0;
    if (this.decorCacheFloor === floorId) return;
    const isFloorChange = this.decorCacheFloor !== -1;
    this.decorCacheFloor = floorId;
    if (isFloorChange) this.emitFloorArrival(state, Object.values(state.players));
    this.clearDecorations();

    const tiles = state.dungeon.tiles;
    const dw = state.dungeon.width;
    const dh = state.dungeon.height;

    // Generate bone fragments in rooms (2-3 per room)
    for (const room of state.dungeon.rooms) {
      const boneCount = 2 + Math.floor(this.tileHash(room.id, 777) % 2);
      for (let b = 0; b < boneCount; b++) {
        const seed = this.tileHash(room.id * 10 + b, 1234);
        const rx = room.x + 1 + (seed % Math.max(1, room.width - 2));
        const ry = room.y + 1 + ((seed >> 8) % Math.max(1, room.height - 2));
        if (rx < dw && ry < dh && tiles[ry] && tiles[ry][rx] === 'floor') {
          this.boneFragments.push({ x: rx * TILE_SIZE + (seed % 10), y: ry * TILE_SIZE + ((seed >> 4) % 10), seed });
        }
      }
    }

    // Find cobweb corners (where 2+ walls meet in L-shape)
    for (let ty = 1; ty < dh - 1; ty++) {
      const row = tiles[ty];
      if (!row) continue;
      for (let tx = 1; tx < dw - 1; tx++) {
        if (row[tx] !== 'floor') continue;
        const above = tiles[ty - 1]?.[tx] === 'wall';
        const below = tiles[ty + 1]?.[tx] === 'wall';
        const left = row[tx - 1] === 'wall';
        const right = row[tx + 1] === 'wall';

        // Only add cobwebs at some corners (hash-based so it's deterministic)
        const h = this.tileHash(tx * 13, ty * 29);
        if (h % 5 !== 0) continue;

        if (above && left) this.cobwebPositions.push({ x: tx * TILE_SIZE, y: ty * TILE_SIZE, corner: 0 });
        else if (above && right) this.cobwebPositions.push({ x: tx * TILE_SIZE + TILE_SIZE, y: ty * TILE_SIZE, corner: 1 });
        else if (below && left) this.cobwebPositions.push({ x: tx * TILE_SIZE, y: ty * TILE_SIZE + TILE_SIZE, corner: 2 });
        else if (below && right) this.cobwebPositions.push({ x: tx * TILE_SIZE + TILE_SIZE, y: ty * TILE_SIZE + TILE_SIZE, corner: 3 });
      }
    }

    // Floor cracks near boss room
    const bossRoom = state.dungeon.rooms.find(r => r.isBossRoom);
    if (bossRoom) {
      for (let i = 0; i < 6; i++) {
        const seed = this.tileHash(i * 37, 5555);
        const cx = bossRoom.x + (seed % bossRoom.width);
        const cy = bossRoom.y + ((seed >> 8) % bossRoom.height);
        if (cx < dw && cy < dh) {
          this.floorCracks.push({ x: cx * TILE_SIZE, y: cy * TILE_SIZE, seed });
        }
      }
    }
  }

  /** Render environmental decorations (blood, bones, cobwebs, cracks, water drips) */
  private renderEnvironmentalDecor(ctx: CanvasRenderingContext2D, camX: number, camY: number, dt: number): void {
    // Water drips (periodic 1px blue drops from ceiling)
    this.waterDripTimer += dt;
    if (this.waterDripTimer > 0.4) {
      this.waterDripTimer -= 0.4;
      // Random drip position near camera
      if (Math.random() < 0.3) {
        const dripX = camX + Math.random() * this.logicalWidth;
        const dripY = camY + Math.random() * this.logicalHeight * 0.15;
        this.particles.emitWaterDrip(dripX, dripY);
      }
    }
  }

  /** Render warm light circles at torch positions with animated flame sprites */
  private renderTorchLights(ctx: CanvasRenderingContext2D, camX: number, camY: number): void {
    // Update torch flame animation (cycle 3 patterns at ~6fps)
    this.torchFlameTimer += 1;
    if (this.torchFlameTimer >= 2) {
      this.torchFlameTimer = 0;
      this.torchFlameFrame = (this.torchFlameFrame + 1) % 3;
    }

    const preset = QUALITY_PRESETS[this.quality];
    const flickerEnabled = preset.torchFlicker;

    for (let i = 0; i < this.torchPositions.length; i++) {
      const torch = this.torchPositions[i];
      const sx = torch.x - camX;
      const sy = torch.y - camY;

      // Skip off-screen and never-seen torches
      if (sx < -30 || sx > this.logicalWidth + 30 || sy < -30 || sy > this.logicalHeight + 30) continue;
      if ((this.fogGrid[torch.ty]?.[torch.tx] ?? 0) === 0) continue;

      // Warm-colored light circle — use cached torch light canvas
      const lightRadius = 30;
      // Organic flicker from multi-octave noise table, per-torch phase offset
      let flicker: number;
      if (flickerEnabled) {
        const lookupIdx = (this.animFrame + i * 7) % this.torchFlicker.length;
        const noise = this.torchFlicker[lookupIdx]; // range ~[-1, 1]
        flicker = 1 + noise * 0.18; // ±18% radius variation
      } else {
        flicker = 1 + Math.sin(this.animFrame * 0.7 + i * 1.3) * 0.1;
      }
      const r = lightRadius * flicker;
      if (!this._torchLightCanvas) {
        this._torchLightCanvas = document.createElement('canvas');
        const tlSize = 64;
        this._torchLightCanvas.width = tlSize;
        this._torchLightCanvas.height = tlSize;
        const tlCtx = this._torchLightCanvas.getContext('2d');
        if (tlCtx) {
          const gr = tlCtx.createRadialGradient(tlSize / 2, tlSize / 2, 0, tlSize / 2, tlSize / 2, tlSize / 2);
          // Warmer hot core, cooler fall-off for more depth
          gr.addColorStop(0, 'rgba(255,215,140,0.38)');
          gr.addColorStop(0.15, 'rgba(255,180,90,0.26)');
          gr.addColorStop(0.38, 'rgba(255,130,55,0.13)');
          gr.addColorStop(0.65, 'rgba(235,90,30,0.045)');
          gr.addColorStop(1, 'rgba(180,60,15,0)');
          tlCtx.fillStyle = gr;
          tlCtx.fillRect(0, 0, tlSize, tlSize);
        }
      }
      // Alpha pulse with flicker — slightly dim during low-flicker phase
      const alphaPulse = flickerEnabled ? (0.88 + (flicker - 1) * 1.2) : 1;
      ctx.globalAlpha = Math.max(0.5, Math.min(1.1, alphaPulse));
      ctx.drawImage(this._torchLightCanvas, sx - r, sy - r, r * 2, r * 2);
      ctx.globalAlpha = 1;

      // [world-visual] The flame itself is drawn after the light map
      // (renderTorchFlames), so the ambient multiply cannot dim a light source.

      // Occasional torch spark particle during bright flicker peaks
      if (flickerEnabled && preset.particles && flicker > 1.12 && this.animStep && (this.animFrame + i * 11) % 7 === 0 && this.fogGrid[torch.ty]?.[torch.tx] === 2) {
        this.particles.emitTorchSpark(torch.x, torch.y - 8);
      }
    }
  }

  /**
   * [world-visual] Torch flames, after the light map: a vector flame (WorldFx)
   * on smooth time standing in the bracket's cup, or the pixel flame on the
   * low tier. Torches in explored-but-unseen ground are left to the fog.
   */
  private renderTorchFlames(ctx: CanvasRenderingContext2D, camX: number, camY: number): void {
    for (let i = 0; i < this.torchPositions.length; i++) {
      const torch = this.torchPositions[i];
      const sx = torch.x - camX;
      const sy = torch.y - camY;
      if (sx < -30 || sx > this.logicalWidth + 30 || sy < -30 || sy > this.logicalHeight + 30) continue;
      if ((this.fogGrid[torch.ty]?.[torch.tx] ?? 0) === 0) continue;
      if (this.quality === 'low') this.drawEnhancedFlame(ctx, Math.floor(sx) - 2, Math.floor(sy) - 4, this.torchFlameFrame, i);
      else drawTorchFlame(ctx, sx + 1, sy + 2.2, this.worldTime, torch.tx * 7 + torch.ty * 13);
    }
  }

  /** Draw an enhanced flame sprite (5x8px) with 3 animation frames */
  private drawEnhancedFlame(ctx: CanvasRenderingContext2D, x: number, y: number, frame: number, seed: number): void {
    // Core white (hottest center)
    // Mid yellow
    // Outer orange
    // Tip red
    switch (frame) {
      case 0:
        // Tall narrow flame
        ctx.fillStyle = '#ef4444'; // Red tip
        ctx.fillRect(x + 1, y, 3, 2);
        ctx.fillStyle = '#f97316'; // Orange outer
        ctx.fillRect(x + 1, y + 2, 3, 2);
        ctx.fillStyle = '#fbbf24'; // Yellow mid
        ctx.fillRect(x + 1, y + 4, 3, 2);
        ctx.fillStyle = '#fef3c7'; // White core
        ctx.fillRect(x + 2, y + 3, 1, 3);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(x + 2, y + 5, 1, 2);
        break;
      case 1:
        // Wide swaying flame
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(x, y + 1, 2, 1);
        ctx.fillRect(x + 3, y, 2, 1);
        ctx.fillStyle = '#f97316';
        ctx.fillRect(x, y + 2, 5, 2);
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(x + 1, y + 4, 3, 2);
        ctx.fillStyle = '#fef3c7';
        ctx.fillRect(x + 2, y + 4, 1, 2);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(x + 2, y + 5, 1, 2);
        break;
      case 2:
        // Flickering split flame
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(x + 1, y, 1, 2);
        ctx.fillRect(x + 3, y, 1, 2);
        ctx.fillStyle = '#f97316';
        ctx.fillRect(x, y + 2, 5, 2);
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(x + 1, y + 4, 3, 2);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(x + 2, y + 4, 1, 3);
        break;
    }
  }

  /** Emit trail particles for active projectiles */
  private emitProjectileTrails(projectiles: ProjectileState[]): void {
    for (let i = 0; i < projectiles.length; i++) {
      const proj = projectiles[i];
      const wx = proj.position.x * TILE_SIZE;
      const wy = proj.position.y * TILE_SIZE;

      if (proj.type === 'arrow' || proj.type === 'throwing_knife') {
        this.particles.emitArrowTrail(wx, wy);
      } else if (proj.type === 'fireball') {
        this.particles.emitFireTrail(wx, wy);
      }
    }
  }

  /** Update torch particle effects */
  private updateTorchParticles(state: GameState): void {
    // Rebuild torch positions cache every few ticks
    if (state.tick !== this.torchCacheTick) {
      this.torchCacheTick = state.tick;
      this.rebuildTorchCache(state);
    }

    // Emit torch flame particles (only for visible torches, throttled — once per
    // anim step, not every display frame of it: 4× the flames at 240 Hz)
    if (this.animStep && this.animFrame % 2 === 0) {
      const camX = this.camera.scrollX;
      const camY = this.camera.scrollY;
      for (let i = 0; i < this.torchPositions.length; i++) {
        const torch = this.torchPositions[i];
        const sx = torch.x - camX;
        const sy = torch.y - camY;
        if (sx >= -16 && sx <= this.logicalWidth + 16 && sy >= -16 && sy <= this.logicalHeight + 16) {
          // Particles draw above the fog, so an unseen torch must not emit.
          if (this.fogGrid[torch.ty]?.[torch.tx] !== 2) continue;
          this.particles.emitTorchFlame(torch.x, torch.y);
        }
      }
    }
  }

  /** Scan visible wall tiles for torch positions (uses tileHash like SpriteRenderer) */
  private rebuildTorchCache(state: GameState): void {
    this.torchPositions = [];
    const tiles = state.dungeon.tiles;
    const camX = this.camera.scrollX;
    const camY = this.camera.scrollY;
    const startX = Math.max(0, Math.floor(camX / TILE_SIZE) - 2);
    const startY = Math.max(0, Math.floor(camY / TILE_SIZE) - 2);
    const endX = Math.min(state.dungeon.width, Math.ceil((camX + this.logicalWidth) / TILE_SIZE) + 2);
    const endY = Math.min(state.dungeon.height, Math.ceil((camY + this.logicalHeight) / TILE_SIZE) + 2);

    for (let ty = startY; ty < endY; ty++) {
      const row = tiles[ty];
      if (!row) continue;
      for (let tx = startX; tx < endX; tx++) {
        if (row[tx] !== 'wall') continue;
        // Placement comes from SpriteRenderer so lights can never drift away from the
        // painted torches (this used to re-derive it with a different modulo).
        // Only walls showing their front face carry a bracket.
        const below = tiles[ty + 1]?.[tx];
        if (below === undefined || below === 'wall' || below === 'void') continue;
        if (isTorchWall(tx, ty)) {
          this.torchPositions.push({
            x: tx * TILE_SIZE + TORCH_ANCHOR_X,
            y: ty * TILE_SIZE + TORCH_ANCHOR_Y,
            tx, ty,
          });
        }
      }
    }
  }

  /** Simple position hash (matches SpriteRenderer) */
  private tileHash(tx: number, ty: number): number {
    let h = tx * 374761393 + ty * 668265263;
    h = (h ^ (h >> 13)) * 1274126177;
    return (h ^ (h >> 16)) & 0x7fffffff;
  }

  /** Create pre-rendered fog gradient canvas */
  private createFogGradientCanvas(): void {
    const size = TILE_SIZE * 3; // gradient extends beyond tile
    this.fogGradientCanvas = document.createElement('canvas');
    this.fogGradientCanvas.width = size;
    this.fogGradientCanvas.height = size;
    const fCtx = this.fogGradientCanvas.getContext('2d');
    if (!fCtx) return;

    const cx = size / 2;
    const cy = size / 2;
    const gradient = fCtx.createRadialGradient(cx, cy, 0, cx, cy, size / 2);
    gradient.addColorStop(0, 'rgba(0,0,0,0)');
    gradient.addColorStop(0.6, 'rgba(0,0,0,0.15)');
    gradient.addColorStop(1, 'rgba(0,0,0,0.5)');
    fCtx.fillStyle = gradient;
    fCtx.fillRect(0, 0, size, size);
  }

  /**
   * [camera-safe] The HUD's top columns (measured by the HUD into
   * renderer/hudBand.ts, CSS px of the viewport) as shares of the game view,
   * so the camera keeps the local hero below them. Only when they change.
   */
  private hudBandVersion = -1;
  private syncHudBand(): void {
    if (hudBand.version === this.hudBandVersion) return;
    this.hudBandVersion = hudBand.version;
    const vw = hudBand.vw, vh = hudBand.vh;
    if (vw <= 0 || vh <= 0) { this.camera.setHudColumns(0, 0, 0, 0, 0, 0, 0, 0, 0); this.camera.setHudCard(0, 0, 0); return; }
    const l = hudBand.tl, c = hudBand.tc, r = hudBand.tr;
    this.camera.setHudColumns(
      l.left / vw, l.right / vw, l.bottom / vh,
      c.left / vw, c.right / vw, c.bottom / vh,
      r.left / vw, r.right / vw, r.bottom / vh,
    );
    const k = hudBand.card;
    this.camera.setHudCard(k.left / vw, k.right / vw, k.bottom / vh, hudBand.cardHard);
    this.applyBottomBar();
  }

  /** [camera-safe] The desktop ability bar. */
  private baseBarH = 0;
  private baseBarHalfW = 0;
  private applyBottomBar(): void {
    this.camera.setBottomBar(this.baseBarH, this.baseBarHalfW);
  }

  /**
   * [perf-layout] (10 Ara 2026, bench --profile): reading `clientWidth` every frame forced a
   * synchronous layout after each React HUD commit — ~63 ms/s in the boss scene, the largest
   * single script cost. The container is watched instead; the size is re-read only when it or
   * the quality tier (phone canvas density) changed.
   */
  private sizeDirty = true;
  private sizedQuality: QualityLevel | null = null;
  private resizeObs: ResizeObserver | null = null;
  private cssW = 0;
  private cssH = 0;

  private resizeCanvas(): void {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    if (!this.resizeObs && typeof ResizeObserver !== 'undefined') {
      this.resizeObs = new ResizeObserver(() => { this.sizeDirty = true; });
      this.resizeObs.observe(parent);
    }
    if (this.resizeObs && !this.sizeDirty && this.sizedQuality === this.quality) return;
    this.sizeDirty = false;
    this.sizedQuality = this.quality;
    this.attachFrameLayer();
    const w = parent.clientWidth;
    const h = parent.clientHeight;
    this.cssW = w;
    this.cssH = h;
    this.fitLogicalFrame(w, h);

    // Upright phone: player frame, floor header and map cover the top third, so the hero sits lower.
    this.camera.setVerticalBias(this.isMobile && h > w * 1.3 ? 0.04 : 0);
    // Phone held sideways: the joystick and the button arc cover the bottom
    // corners, so the hero is framed a little higher and the party fit uses
    // the open middle.
    const sideways = this.isMobile && w > h && h < 500;
    this.camera.setControlInsets(sideways ? 0.14 : 0, sideways ? 0.12 : 0);
    // [camera-safe] Desktop: the ability bar (~115 px tall, ~580 px wide with its end scrolls, [hud-art]) at the bottom centre.
    this.baseBarH = this.isMobile ? 0 : 120 / Math.max(1, h);
    this.baseBarHalfW = this.isMobile ? 0 : 300 / Math.max(1, w) + 0.03;
    this.applyBottomBar();
    // [camera-guide] Resting (exploration) zoom per device. The camera pulls
    // back from it in fights (×0.93 / ×0.88), boss arenas (×0.86) and to keep
    // teammates in shot; see Camera.ts and CLAUDE.md for the numbers.
    this.camera.setBaseZoom(!this.isMobile ? 1.12 : h > w * 1.3 ? 1.1 : sideways ? 1.06 : 1.16);
    // [camera-focus] Calm exploration a step closer: desktop ×1.08, landscape phone ×1.04, portrait as is (narrow).
    this.camera.setExploreMult(!this.isMobile ? 1.08 : h > w * 1.3 ? 1 : 1.04);
    // [camera-party] Phones take ~half the party-fight pull-back (landscape fight ~0.86, boss ~0.80).
    this.camera.setPartyStrength(this.isMobile ? PHONE_PARTY_STRENGTH : 1);
    if (this.isMobile) {
      // [perf] The visible canvas (words, hero overlay) is cleared and redrawn
      // every frame and copied whole to the compositor: on the low tier it is
      // backed at 1.5× instead of 2× (44% fewer pixels; text stays sharp enough).
      const dpr = Math.min(this.devicePixelRatio, this.quality === 'low' ? LOW_TIER_CANVAS_DPR : 2);
      this.canvasDpr = dpr;
      const newW = Math.floor(w * dpr);
      const newH = Math.floor(h * dpr);
      if (this.canvas.width !== newW || this.canvas.height !== newH) {
        this.canvas.width = newW;
        this.canvas.height = newH;
        this.canvas.style.width = `${w}px`;
        this.canvas.style.height = `${h}px`;
      }
    } else {
      // Denser than CSS px on a HiDPI screen, so the text pass (WorldText) is
      // sharp; the frame itself is still a scaled-up logical image.
      const dpr = Math.min(this.devicePixelRatio, 2);
      this.canvasDpr = dpr;
      const newW = Math.floor(w * dpr);
      const newH = Math.floor(h * dpr);
      if (this.canvas.width !== newW || this.canvas.height !== newH) {
        this.canvas.width = newW;
        this.canvas.height = newH;
        this.canvas.style.width = `${w}px`;
        this.canvas.style.height = `${h}px`;
      }
    }
    // After the backing store is sized: the render scale reads canvas.width.
    this.applyRenderScale();
  }


  private renderTiles(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    camX: number,
    camY: number,
    startX: number,
    startY: number,
    endX: number,
    endY: number,
    zoom: number,
    dt: number,
  ): void {
    const tiles = state.dungeon.tiles;
    const dw = state.dungeon.width;
    const dh = state.dungeon.height;
    // Check if current room is cleared (avoid .find() per frame)
    const rooms = state.dungeon.rooms;
    let roomCleared = false;
    for (let i = 0; i < rooms.length; i++) {
      if (rooms[i].id === state.currentRoomId) {
        roomCleared = rooms[i].cleared;
        break;
      }
    }

    // Under a zoom other than 1 the visible world is wider than the logical
    // frame and centred on it; cover all of it (and a tile of margin).
    const viewW = this.logicalWidth / zoom;
    const viewH = this.logicalHeight / zoom;
    const vx = camX - (viewW - this.logicalWidth) / 2 - TILE_SIZE;
    const vy = camY - (viewH - this.logicalHeight) / 2 - TILE_SIZE;
    const x0 = Math.max(0, Math.min(startX, Math.floor(vx / TILE_SIZE)));
    const y0 = Math.max(0, Math.min(startY, Math.floor(vy / TILE_SIZE)));
    const x1 = Math.min(dw, Math.max(endX, Math.ceil((vx + viewW + TILE_SIZE * 2) / TILE_SIZE)));
    const y1 = Math.min(dh, Math.max(endY, Math.ceil((vy + viewH + TILE_SIZE * 2) / TILE_SIZE)));

    // Static ground: one drawImage per 8×8-tile chunk instead of one per tile.
    this.groundState = state;
    this.groundCamX = camX;
    this.groundCamY = camY;
    const key = (this.decor.key ^ Math.imul(paintedVersion() + 1, 2654435761)) | 0;
    this.ground.render(
      ctx, tiles, dw, dh, this.sprites, this.decor, key, this.renderScale,
      camX, camY, vx, vy, viewW + TILE_SIZE * 2, viewH + TILE_SIZE * 2,
      this.groundFallback,
    );

    // Tiles that change or animate: doors, stairs, chests, lava, water, and any
    // tile type the bake does not know about.
    for (let ty = y0; ty < y1; ty++) {
      const row = tiles[ty];
      if (!row) continue;
      for (let tx = x0; tx < x1; tx++) {
        const tile = row[tx];
        if (tile === undefined || isStaticTile(tile)) continue;
        const sx = tx * TILE_SIZE - camX;
        const sy = ty * TILE_SIZE - camY;
        if (this.features.drawTile(ctx, state, tile as TileType, tx, ty, sx, sy, dt)) continue;
        this.sprites.drawTile(
          ctx, sx, sy, tile as TileType, roomCleared, tx, ty,
          tiles, dw, dh,
          this.animFrame,
        );
      }
    }
  }

  /**
   * [aim] Aim preview (renderer/AimFx.ts): the custom cursor, the basic attack's path / swing and
   * blast ring, and the held skill's footprint. The lock mirrors the server's snap tolerance, so
   * what is bracketed is what gets hit. Also measures the pointer's distance for the input.
   */
  private renderAimIndicator(
    ctx: CanvasRenderingContext2D,
    players: PlayerState[],
    monsters: MonsterState[],
    localPlayerId: string,
    camX: number,
    camY: number,
  ): void {
    let me: PlayerState | null = null;
    for (let i = 0; i < players.length; i++) {
      if (players[i].id === localPlayerId) { me = players[i]; break; }
    }
    const v = this.aimView;
    const z = this.camera.zoom;
    v.zoom = z;
    v.angle = this.aimAngle;
    v.held = this.aimHeld;
    v.hx = this.localHeroWX - camX;
    v.hy = this.localHeroWY - camY;
    const lw = this.logicalWidth;
    const lh = this.logicalHeight;
    v.has = this.pointerFx >= 0 && this.pointerFx <= 1 && this.pointerFy >= 0 && this.pointerFy <= 1;
    if (v.has) {
      v.px = (this.pointerFx * lw - lw / 2) / z + lw / 2;
      v.py = (this.pointerFy * lh - lh / 2) / z + lh / 2;
      const dx = v.px - v.hx;
      const dy = v.py - v.hy;
      v.dist = Math.sqrt(dx * dx + dy * dy) / TILE_SIZE;
      this.aimDistTiles = me && me.alive ? v.dist : -1;
    } else {
      this.aimDistTiles = -1;
    }
    let ready = false;
    if (me && this.aimHeld) {
      ready = this.aimHeld === 'ability' ? me.abilityCooldownTicks <= 0
        : this.aimHeld === 'skill2' ? (me.skill2CooldownTicks ?? 0) <= 0
          : me.ultimateCooldownTicks <= 0 && me.level >= ULTIMATE_UNLOCK_LEVEL;
    }
    drawAim(ctx, v, me, ready, this.worldText, performance.now());
    // [lock-on] Kilitli hedefin halkası (src/game/lockOn.ts), çizilen (ara değerlenmiş) konumda.
    const lockId = lockOn.targetId;
    if (lockId) {
      for (let i = 0; i < monsters.length; i++) {
        const m = monsters[i];
        if (m.id !== lockId) continue;
        if (!m.alive || m.hidden) break;
        const bs = MONSTER_STATS[m.type].size;
        const lp = this.prevEntityPositions.get(m.id) ?? m.position;
        const boss = m.type.startsWith('boss_');
        // On the painted body (it stands on the box's bottom edge), not at the feet.
        const artH = monsterArtHeight(boss, Math.floor(TILE_SIZE * bs));
        const r = Math.max(10, artH * (boss ? 0.42 : 0.5));
        drawLockReticle(ctx, (lp.x + bs / 2) * TILE_SIZE - camX, (lp.y + bs) * TILE_SIZE - artH * 0.5 - camY, r, boss,
          performance.now(), lockOn.changedAt, this.reducedMotion);
        break;
      }
    }
  }

  /**
   * Draw ground danger indicators for monsters currently winding up.
   *
   * The shape shown is exactly the shape the server will test at resolution time,
   * so "step outside the red" is a promise the game actually keeps. Fill opacity
   * tracks windup progress, and the outline snaps bright right before impact.
   *
   * [heavy-tell] Heavy attacks (`isHeavyTell`: long-telegraph melee, the aimed
   * sniper shot, every boss shape) wear their own look: a thicker double edge, a
   * red-white pulse over the last 30% of the windup, a warning triangle over the
   * attacker and a white flash of the shape the moment it lands. Chip attacks stay
   * a single thin line, so a crowd of jabs does not drown the one blow that hurts.
   */
  private renderTelegraphs(
    ctx: CanvasRenderingContext2D,
    monsters: MonsterState[],
    camX: number,
    camY: number,
    edgesOnly = false,
  ): void {
    // [readability] In a crowd, a dozen rings stacked on one spot turned into a
    // red smear. Only the attacks that land soonest stay strong; the rest are
    // drawn thin and faint, their fills barely stack, and the over-effects edge
    // pass redraws only the strong ones. Boss telegraphs are always strong and
    // in their own colour and weight, never mistaken for a mob's.
    let mobN = 0;
    let maxP = 0;
    for (let i = 0; i < monsters.length; i++) {
      const m = monsters[i];
      if (!m.alive || m.hidden || m.telegraphKind === TELEGRAPH_NONE || m.type.startsWith('boss_')) continue;
      if (m.type === 'bomber') continue; // [blast-read] the fuse is BlastFx's
      if (!this.camera.isVisible(m.position.x * TILE_SIZE, m.position.y * TILE_SIZE, 128, 128)) continue;
      mobN++;
      if (m.attackProgress > maxP) maxP = m.attackProgress;
    }
    const crowded = mobN > TELEGRAPH_CROWD;
    const T = HEAVY_TELL_TUNING;
    for (let i = 0; i < monsters.length; i++) {
      const m = monsters[i];
      if (!m.alive || m.hidden) continue;
      if (m.type === 'bomber') continue; // [blast-read] the fuse is BlastFx's
      const heavy = isHeavyTell(m.type);
      // [heavy-tell] Once per frame (fill pass): notice a heavy shape landing.
      if (heavy && !edgesOnly) this.trackHeavyTell(m);
      if (m.telegraphKind === TELEGRAPH_NONE) continue;
      // [heavy-tell] The landing flash stands in for the shape while the blow is active.
      if (heavy && m.attackPhase === 'active') continue;
      if (!this.camera.isVisible(m.position.x * TILE_SIZE, m.position.y * TILE_SIZE, 128, 128)) continue;

      const isBoss = m.type.startsWith('boss_');
      const p = Math.max(0, Math.min(1, m.attackProgress));
      const strong = isBoss || !crowded || p >= maxP - TELEGRAPH_LEAD_BAND;
      if (edgesOnly && !strong) continue;
      const sx = Math.round(m.position.x * TILE_SIZE - camX);
      const sy = Math.round(m.position.y * TILE_SIZE - camY);
      const r = m.telegraphRadius * TILE_SIZE;
      // Ramp hard at the end so the last ~20% reads as "now".
      const imminent = p > 0.8;
      const weak = strong ? 1 : 0.42;
      // Edge pass: no fill at all, so drawing it twice never darkens the floor.
      const fillAlpha = edgesOnly ? 0 : (0.10 + p * 0.22) * (strong ? 1 : 0.35);
      const edgeAlpha = (imminent ? 0.95 : 0.45 + p * 0.35) * weak;
      // [heavy-tell] Red-white pulse over the last stretch of a heavy windup,
      // quickening toward the impact. Reduced motion: a steady white edge instead.
      const pulseU = heavy && strong && p >= T.pulseFrom ? (p - T.pulseFrom) / (1 - T.pulseFrom) : -1;
      const pulse = pulseU < 0 ? 0 : this.reducedMotion ? 0.6
        : 0.5 + 0.5 * Math.sin(this.nowMs * 0.001 * (T.pulseRate0 + (T.pulseRate1 - T.pulseRate0) * pulseU));
      // Red on dark stone is the hardest pairing for red-green colour blindness,
      // and this is the one colour in the game the player must read to survive.
      // The alternative is a blue/amber pair, which stays separable on every
      // common type of colour vision deficiency.
      // [readability] On hot (lava) floors orange on orange vanished: the boss
      // shape turns a cold ice accent and every edge gets a dark outer band and
      // a bright core (strokeEdge).
      // [heavy-tell] A heavy shape keeps its base colour to the end: the white
      // pulse is its "now", and white on white would hide it.
      const hot = this.hotGround;
      const now = imminent && !heavy;
      const color = isBoss
        ? (this.highContrastTelegraph ? (now ? '#fde047' : '#c084fc') : (now ? '#ffffff' : hot ? '#7dd3fc' : '#ff7a1f'))
        : this.highContrastTelegraph
          ? (now ? '#fde047' : '#38bdf8')
          : (now ? (hot ? '#ffe4e6' : '#fca5a5') : (hot ? '#ff3b5c' : '#ef4444'));
      const lw = isBoss ? 1.6 : !strong ? 0.6 : heavy ? 1.4 : 0.9;
      const edgeW = imminent ? lw + 0.6 : lw;
      const pulseFill = pulse > 0 ? 0.16 * pulse * (0.4 + 0.6 * pulseU) : 0;

      ctx.save();
      if (m.telegraphKind === TELEGRAPH_CONE) {
        const angle = Math.atan2(m.telegraphDirY, m.telegraphDirX);
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.arc(sx, sy, r, angle - m.telegraphArc, angle + m.telegraphArc);
        ctx.closePath();
        ctx.globalAlpha = fillAlpha;
        ctx.fillStyle = color;
        ctx.fill();
        if (!edgesOnly && pulseFill > 0) {
          ctx.globalAlpha = pulseFill;
          ctx.fillStyle = '#ffffff';
          ctx.fill();
          ctx.fillStyle = color;
        }
        // [readability] Countdown sweep: a brighter wedge grows from the body out
        // to the rim and meets it at impact, the same clock the ring's disc shows.
        if (!edgesOnly && strong && p > 0.02) {
          ctx.globalAlpha = fillAlpha + 0.16;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.arc(sx, sy, r * p, angle - m.telegraphArc, angle + m.telegraphArc);
          ctx.closePath();
          ctx.fill();
        }
        ctx.globalAlpha = edgeAlpha;
        ctx.strokeStyle = color;
        ctx.lineWidth = edgeW;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.arc(sx, sy, r, angle - m.telegraphArc, angle + m.telegraphArc);
        ctx.closePath();
        strokeEdge(ctx);
        if (pulse > 0) this.strokePulse(ctx, pulse, edgeW);
        // [heavy-tell] Second, inner rim: the double line chip cones never have.
        if (heavy && strong && r > 8) {
          ctx.globalAlpha = edgeAlpha * 0.6;
          ctx.strokeStyle = color;
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          ctx.arc(sx, sy, r - 2.5, angle - m.telegraphArc * 0.94, angle + m.telegraphArc * 0.94);
          strokeEdge(ctx);
        }
      } else if (m.telegraphKind === TELEGRAPH_LINE) {
        const angle = Math.atan2(m.telegraphDirY, m.telegraphDirX);
        const halfW = Math.max(2, m.telegraphArc * TILE_SIZE);
        ctx.translate(sx, sy);
        ctx.rotate(angle);
        ctx.globalAlpha = fillAlpha;
        ctx.fillStyle = color;
        ctx.fillRect(0, -halfW, r, halfW * 2);
        if (!edgesOnly && pulseFill > 0) {
          ctx.globalAlpha = pulseFill;
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, -halfW, r, halfW * 2);
          ctx.fillStyle = color;
        }
        // [readability] Countdown sweep along the lane, reaching its end at impact.
        if (!edgesOnly && strong && p > 0.02) {
          ctx.globalAlpha = fillAlpha + 0.16;
          ctx.fillRect(0, -halfW, r * p, halfW * 2);
        }
        ctx.globalAlpha = edgeAlpha;
        ctx.strokeStyle = color;
        ctx.lineWidth = edgeW;
        ctx.beginPath();
        ctx.rect(0, -halfW, r, halfW * 2);
        strokeEdge(ctx);
        if (pulse > 0) this.strokePulse(ctx, pulse, edgeW);
        if (heavy && strong && halfW > 4) {
          ctx.globalAlpha = edgeAlpha * 0.6;
          ctx.strokeStyle = color;
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          ctx.rect(2, -halfW + 2, r - 4, halfW * 2 - 4);
          strokeEdge(ctx);
        }
      } else {
        // Circle — the ring fills inward as the windup completes.
        ctx.globalAlpha = fillAlpha;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.fill();
        if (!edgesOnly && pulseFill > 0) {
          ctx.globalAlpha = pulseFill;
          ctx.fillStyle = '#ffffff';
          ctx.fill();
          ctx.fillStyle = color;
        }
        // Inner disc grows to meet the outline at the moment of impact.
        if (!edgesOnly && strong) {
          ctx.globalAlpha = fillAlpha + 0.18;
          ctx.beginPath();
          ctx.arc(sx, sy, r * p, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = edgeAlpha;
        ctx.strokeStyle = color;
        ctx.lineWidth = edgeW;
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        strokeEdge(ctx);
        if (pulse > 0) this.strokePulse(ctx, pulse, edgeW);
        // Boss and heavy mob: a second, inner edge — a double line no chip ring has.
        if (heavy && strong && r > 6) {
          ctx.globalAlpha = edgeAlpha * 0.6;
          ctx.strokeStyle = color;
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          ctx.arc(sx, sy, r - 2.5, 0, Math.PI * 2);
          strokeEdge(ctx);
        }
      }
      ctx.restore();
      // [heavy-tell] Warning triangle over the attacker, over the bodies (edge pass).
      if (edgesOnly && heavy && strong && !isBoss) this.drawHeavyGlyph(ctx, m, camX, camY, p, pulse);
      ctx.globalAlpha = 1;
    }
    if (edgesOnly) this.renderHeavyFlashes(ctx, camX, camY);
  }

  /** [heavy-tell] White stroke over the current path, its strength the pulse. */
  private strokePulse(ctx: CanvasRenderingContext2D, pulse: number, lw: number): void {
    ctx.globalAlpha = 0.25 + pulse * 0.7;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = lw + 0.6;
    ctx.stroke();
  }

  /**
   * [heavy-tell] Remember a heavy monster's shape while it winds up; when it
   * lands (windup → active, or a boss area shape resolving and vanishing) put a
   * flash of that shape in the pool. Interrupted (stagger) or broken (exposed)
   * windups do not flash: nothing landed.
   */
  private trackHeavyTell(m: MonsterState): void {
    const r = this.getReact(m.id, m.facing);
    const kind = m.telegraphKind;
    const p = m.attackProgress;
    if (r.tellKind !== TELEGRAPH_NONE && r.tellP >= HEAVY_TELL_TUNING.flashMinP
      && m.staggerTicks <= 0 && !m.exposed
      && (kind === TELEGRAPH_NONE || m.attackPhase === 'active' || p < r.tellP - 0.3)) {
      const i = this.hfNext;
      this.hfNext = (i + 1) % HEAVY_FLASH_N;
      this.hfX[i] = r.tellX; this.hfY[i] = r.tellY; this.hfR[i] = r.tellR;
      this.hfAng[i] = r.tellAng; this.hfArc[i] = r.tellArc; this.hfKind[i] = r.tellKind;
      this.hfBoss[i] = m.type.startsWith('boss_') ? 1 : 0;
      this.hfAt[i] = this.nowMs;
    }
    if (kind !== TELEGRAPH_NONE && m.attackPhase !== 'active') {
      r.tellKind = kind; r.tellP = p;
      r.tellX = m.position.x * TILE_SIZE; r.tellY = m.position.y * TILE_SIZE;
      r.tellR = m.telegraphRadius * TILE_SIZE;
      r.tellAng = Math.atan2(m.telegraphDirY, m.telegraphDirX);
      r.tellArc = m.telegraphArc;
    } else {
      r.tellKind = TELEGRAPH_NONE;
      r.tellP = 0;
    }
  }

  /**
   * [heavy-tell] A ground danger (boss signature, mob set-up) that just landed
   * flashes like a heavy telegraph. Arming left per id; fuse kinds have their
   * own look, rings are skipped (a full flash would cover their safe centre),
   * and a calm frame flashes only big circles. Allocates only for a new id.
   */
  private trackDangerLandings(state: GameState): void {
    const dl = state.dangers;
    const seen = this.dangerArmSeen;
    if (!dl) { if (seen.size) seen.clear(); return; }
    const calm = dangerFrameCalm();
    let n = 0;
    for (const id in dl) {
      n++;
      const d = dl[id];
      const prev = seen.get(id);
      if (prev !== undefined && prev > 0 && d.armLeft <= 0 && isTellDanger(d.kind) && d.shape !== DANGER_RING
        && (!calm || (d.shape !== DANGER_LINE && d.radius >= HEAVY_TELL_TUNING.calmFlashR))) {
        const i = this.hfNext;
        this.hfNext = (i + 1) % HEAVY_FLASH_N;
        const line = d.shape === DANGER_LINE;
        this.hfX[i] = d.position.x * TILE_SIZE + GROUND_OFFSET_X;
        this.hfY[i] = d.position.y * TILE_SIZE + GROUND_OFFSET_Y;
        this.hfKind[i] = line ? TELEGRAPH_LINE : TELEGRAPH_CIRCLE;
        this.hfR[i] = (line ? d.length : d.radius) * TILE_SIZE;
        this.hfAng[i] = line ? Math.atan2(d.dirY, d.dirX) : 0;
        this.hfArc[i] = line ? d.radius : 0;
        this.hfBoss[i] = 1;
        this.hfAt[i] = this.nowMs;
      }
      if (prev !== d.armLeft) seen.set(id, d.armLeft);
    }
    if (seen.size > n + 32) {
      for (const id of seen.keys()) if (!dl[id]) seen.delete(id);
    }
  }

  /** [heavy-tell] The shape a heavy blow just landed on: a white flash and a snapping edge. */
  private renderHeavyFlashes(ctx: CanvasRenderingContext2D, camX: number, camY: number): void {
    const dur = HEAVY_TELL_TUNING.flashMs;
    const hc = this.highContrastTelegraph;
    for (let i = 0; i < HEAVY_FLASH_N; i++) {
      const age = this.nowMs - this.hfAt[i];
      if (age < 0 || age >= dur) continue;
      const k = age / dur;
      const fade = 1 - k;
      const r = this.hfR[i] * (this.reducedMotion ? 1 : 1 + 0.06 * k);
      if (!this.camera.isVisible(this.hfX[i] - r, this.hfY[i] - r, r * 2 + 8, r * 2 + 8)) continue;
      const sx = Math.round(this.hfX[i] - camX);
      const sy = Math.round(this.hfY[i] - camY);
      const kind = this.hfKind[i];
      const ang = this.hfAng[i];
      const arc = this.hfArc[i];
      ctx.save();
      ctx.beginPath();
      if (kind === TELEGRAPH_CONE) {
        ctx.moveTo(sx, sy);
        ctx.arc(sx, sy, r, ang - arc, ang + arc);
        ctx.closePath();
      } else if (kind === TELEGRAPH_LINE) {
        const halfW = Math.max(2, arc * TILE_SIZE);
        ctx.translate(sx, sy);
        ctx.rotate(ang);
        ctx.rect(0, -halfW, r, halfW * 2);
      } else {
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
      }
      // Reduced motion: no flash, only the edge fading out.
      if (!this.reducedMotion) {
        ctx.globalAlpha = 0.5 * fade * fade;
        ctx.fillStyle = hc ? '#fde047' : '#ffffff';
        ctx.fill();
      }
      ctx.globalAlpha = 0.95 * fade;
      ctx.strokeStyle = hc ? '#fde047' : '#ffffff';
      ctx.lineWidth = (this.hfBoss[i] ? 1.4 : 1) + 2 * fade;
      strokeEdge(ctx);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  /** [heavy-tell] Small warning triangle over a heavy attacker's head; pops in, pulses with the edge. */
  private drawHeavyGlyph(ctx: CanvasRenderingContext2D, m: MonsterState, camX: number, camY: number, p: number, pulse: number): void {
    const bs = MONSTER_STATS[m.type]?.size ?? 1;
    const lp = this.prevEntityPositions.get(m.id) ?? m.position;
    const artH = monsterArtHeight(false, Math.floor(TILE_SIZE * bs)) * (m.isElite ? 1.15 : 1);
    let gx = Math.round((lp.x + bs / 2) * TILE_SIZE - camX);
    let gy = Math.round((lp.y + bs) * TILE_SIZE - artH - camY - 5);
    // Yerel kahramanın ad etiketinin üstüne binmesin: yandaki canavarın üçgeni etiketin yanına kayar (dikte etiketi örtüyordu).
    const hx = this.localHeroWX - camX, tagY = this.localHeroWY - camY - TILE_SIZE * HEAVY_GLYPH_TAG_LIFT;
    if (Math.abs(gx - hx) < HEAVY_GLYPH_TAG_CLEAR && Math.abs(gy - tagY) < 14) {
      gx = Math.round(hx + (gx >= hx ? 1 : -1) * HEAVY_GLYPH_TAG_CLEAR);
      gy = Math.round(tagY);
    }
    const pop = this.reducedMotion ? 1 : p < 0.15 ? 0.55 + (p / 0.15) * 0.45 : 1 + pulse * 0.14;
    const hc = this.highContrastTelegraph;
    ctx.save();
    ctx.translate(gx, gy);
    ctx.scale(pop, pop);
    ctx.globalAlpha = 0.95;
    ctx.fillStyle = '#0b0807';
    ctx.beginPath(); ctx.moveTo(0, -7.6); ctx.lineTo(7.2, 5.2); ctx.lineTo(-7.2, 5.2); ctx.closePath(); ctx.fill();
    ctx.fillStyle = hc ? '#fde047' : '#ef4444';
    ctx.beginPath(); ctx.moveTo(0, -5.5); ctx.lineTo(5.3, 3.9); ctx.lineTo(-5.3, 3.9); ctx.closePath(); ctx.fill();
    if (pulse > 0) {
      ctx.globalAlpha = 0.6 * pulse;
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.globalAlpha = 0.95;
    }
    ctx.fillStyle = hc || pulse > 0.6 ? '#0b0807' : '#fff4e0';
    ctx.fillRect(-0.75, -2.9, 1.5, 3.9);
    ctx.fillRect(-0.75, 1.8, 1.5, 1.4);
    ctx.restore();
  }

  private renderInteractableHighlights(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    camX: number,
    camY: number,
    localPlayerId: string,
  ): void {
    const localPlayer = state.players[localPlayerId];
    if (!localPlayer?.alive) return;

    const tiles = state.dungeon.tiles;
    const ppx = localPlayer.position.x;
    const ppy = localPlayer.position.y;
    const HIGHLIGHT_RADIUS = 5; // Show glow within 5 tiles

    const startX = Math.max(0, Math.floor(ppx - HIGHLIGHT_RADIUS));
    const endX = Math.min(state.dungeon.width - 1, Math.floor(ppx + HIGHLIGHT_RADIUS));
    const startY = Math.max(0, Math.floor(ppy - HIGHLIGHT_RADIUS));
    const endY = Math.min(state.dungeon.height - 1, Math.floor(ppy + HIGHLIGHT_RADIUS));

    const pulse = 0.25 + Math.sin(this.animFrame * 0.3) * 0.15;

    for (let ty = startY; ty <= endY; ty++) {
      const row = tiles[ty];
      if (!row) continue;
      for (let tx = startX; tx <= endX; tx++) {
        const tile = row[tx];
        if (tile !== 'chest' && tile !== 'stairs') continue;

        const dx = ppx - (tx + 0.5);
        const dy = ppy - (ty + 0.5);
        const distSq = dx * dx + dy * dy;
        if (distSq > HIGHLIGHT_RADIUS * HIGHLIGHT_RADIUS) continue;

        const sx = tx * TILE_SIZE - camX;
        const sy = ty * TILE_SIZE - camY;

        // Distance-based alpha falloff (sqrt only for visible interactables — few per frame)
        const dist = Math.sqrt(distSq);
        const distAlpha = 1 - (dist / HIGHLIGHT_RADIUS);
        const alpha = pulse * distAlpha;

        const isChest = tile === 'chest';
        const glowColor = isChest ? '#fbbf24' : '#38bdf8';

        // [camera-guide] Soft ground glow + a thin rounded outline (was a filled
        // square that read as a selection box), stronger once in reach.
        const inReach = distSq <= 1.44;
        const glow = glowSprite(glowColor);
        if (glow) {
          ctx.globalAlpha = alpha * (inReach ? 1.3 : 0.9);
          ctx.drawImage(glow, sx - 10, sy - 6, TILE_SIZE + 20, TILE_SIZE + 14);
        }
        ctx.globalAlpha = Math.min(1, alpha * (inReach ? 2.4 : 1.3));
        ctx.strokeStyle = glowColor;
        ctx.lineWidth = inReach ? 1.1 : 0.8;
        ctx.beginPath();
        ctx.roundRect(sx - 1.5, sy - 1.5, TILE_SIZE + 3, TILE_SIZE + 3, 3);
        ctx.stroke();

        ctx.globalAlpha = 1;
      }
    }
  }

  private renderLoot(
    ctx: CanvasRenderingContext2D,
    lootEntries: LootState[],
    camX: number,
    camY: number,
  ): void {
    const preset = QUALITY_PRESETS[this.quality];
    for (let i = 0; i < lootEntries.length; i++) {
      const loot: LootState = lootEntries[i];
      // [smooth] The pickup magnet pulls loot in 20 Hz steps: drawn interpolated like bodies.
      const lio = this.interp.out;
      const lHas = this.interp.sample(loot.id);
      const wx = (lHas ? lio.x : loot.position.x) * TILE_SIZE;
      const wy = (lHas ? lio.y : loot.position.y) * TILE_SIZE;
      if (!this.camera.isVisible(wx, wy, TILE_SIZE, TILE_SIZE)) continue;
      if (loot.type === 'weapon') {
        // A found weapon: its own icon in a rarity glow, named in that colour.
        const def = groundWeaponDef(loot.weaponId);
        if (!def) continue;
        drawGroundWeapon(ctx, wx - camX, wy - camY, def, this.animFrame);
        const rarityColor = WEAPON_RARITY[def.rarity].color;
        if (this.isTileLit(loot.position.x, loot.position.y)) {
          // Rare and better always name themselves (they are worth a detour); common
          // ones only near the hero, like every other pickup.
          const la = def.rarity === 'common' ? this.lootLabelAlpha(loot.position.x, loot.position.y) : 1;
          if (la > 0) this.worldText.push(TextKind.Item, wx - camX + TILE_SIZE / 2, wy - camY - 17, 4, def.name, rarityColor, '#05060b', la);
        }
        if (preset.particles && this.animStep && this.animFrame % 6 === i % 6) {
          this.particles.emitLootGlow(wx + TILE_SIZE / 2, wy, rarityColor);
        }
        continue;
      }
      const lootInfo = LOOT_TABLE[loot.type];
      // [world-visual] Pickups pop: a breathing soft glow on the floor under
      // them and a twinkle that wanders round the item (medium/high).
      if (this.quality !== 'low') {
        const glow = glowSprite(lootInfo?.color ?? '#fbbf24');
        const breath = 0.5 + Math.sin(this.worldTime * 3 + i) * 0.5;
        if (glow) {
          const op = ctx.globalCompositeOperation;
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = 0.28 + breath * 0.18;
          ctx.drawImage(glow, wx - camX - 6, wy - camY + 4, TILE_SIZE + 12, 14);
          ctx.globalCompositeOperation = op;
          ctx.globalAlpha = 1;
        }
      }
      this.sprites.drawLoot(ctx, wx - camX, wy - camY, loot.type, this.animFrame);
      if (this.quality !== 'low') {
        const ph = (this.worldTime * 0.9 + i * 0.37) % 1;
        const a = Math.sin(ph * Math.PI);
        const ang = i * 2.4 + Math.floor(this.worldTime * 0.9 + i * 0.37) * 1.9;
        drawSparkle(ctx, wx - camX + 8 + Math.cos(ang) * 5, wy - camY + 4 + Math.sin(ang) * 4, 2.6 * a + 0.6, '#fff7d6', a * 0.95);
      }

      // [readability] Names only near the local hero (they covered the fight),
      // fading in with distance; gold is a tiny amount chip instead of a word.
      if (lootInfo && this.isTileLit(loot.position.x, loot.position.y)) {
        const la = this.lootLabelAlpha(loot.position.x, loot.position.y);
        if (la > 0) {
          const labelX = Math.floor(wx - camX + TILE_SIZE / 2);
          const labelY = Math.floor(wy - camY - 4);
          if (loot.type === 'gold') {
            this.worldText.push(TextKind.Hits, labelX, labelY - 1, 3, this.goldChip(loot.value), lootInfo.color, '#05060b', la);
          } else {
            // Etiket açık tonda: doygun kırmızı / mavi koyu ve lav zeminde silik kalıyordu (ikonun rengi aynı kalır).
            const lc = loot.type === 'health_potion' ? '#fecaca' : loot.type === 'mana_potion' ? '#bfdbfe' : lootInfo.color;
            this.worldText.push(TextKind.Item, labelX, labelY - 3, 3.5, lootInfo.label, lc, '#05060b', la);
          }
        }
      }

      // Loot glow particle (throttled: 1 per loot every 4 anim frames)
      if (preset.particles && this.animStep && this.animFrame % 4 === i % 4) {
        const lootColor = lootInfo?.color ?? '#fbbf24';
        this.particles.emitLootGlow(wx + TILE_SIZE / 2, wy, lootColor);
      }
    }
  }

  /** 0..1 opacity of a ground label at tile (x, y), by distance to the local hero. */
  private lootLabelAlpha(x: number, y: number): number {
    if (!this.lootRefOn) return 0;
    const dx = x - this.lootRefX, dy = y - this.lootRefY;
    const d2 = dx * dx + dy * dy;
    if (d2 >= LOOT_LABEL_NEAR * LOOT_LABEL_NEAR) return 0;
    const d = Math.sqrt(d2);
    return d <= LOOT_LABEL_FULL ? 1 : 1 - (d - LOOT_LABEL_FULL) / (LOOT_LABEL_NEAR - LOOT_LABEL_FULL);
  }

  /** "+12" for a gold pile, built once per amount. */
  private goldChip(v: number): string {
    let t = this.goldChips.get(v);
    if (t === undefined) {
      if (this.goldChips.size > 64) this.goldChips.clear();
      t = `+${Math.round(v)}`;
      this.goldChips.set(v, t);
    }
    return t;
  }

  /**
   * Shrine altar and arena brazier. They are room features, not tiles: each
   * stands on its room's centre tile and reads its state off the room
   * (`featureUsed`, `arenaWave`, `cleared`). A handful per floor at most.
   */
  private renderRoomProps(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    camX: number,
    camY: number,
    localPlayerId: string,
  ): void {
    const rooms = state.dungeon.rooms;
    const local = state.players[localPlayerId];
    for (let i = 0; i < rooms.length; i++) {
      const room = rooms[i];
      if (room.category !== 'shrine' && room.category !== 'arena' && room.category !== 'well') continue;
      const wx = room.centerX * TILE_SIZE;
      const wy = room.centerY * TILE_SIZE;
      // Generous bounds: the glow and the flame overhang the tile.
      if (!this.camera.isVisible(wx - 8, wy - 16, TILE_SIZE + 16, TILE_SIZE + 24)) continue;
      const sx = Math.floor(wx - camX);
      const sy = Math.floor(wy - camY);
      const used = room.featureUsed === true;

      if (room.category === 'shrine') {
        drawShrineAltar(ctx, sx, sy, this.animFrame, used);
      } else if (room.category === 'well') {
        drawWell(ctx, sx, sy, this.animFrame, used, Math.max(0, WELL_TUNING.wishes - (room.wellWishes ?? 0))); // [well]
      } else {
        const fighting = (room.arenaWave ?? 0) > 0 && !room.cleared;
        drawArenaBrazier(ctx, sx, sy, this.animFrame, fighting ? 1 : used ? 2 : 0);
      }

      // Interact prompt: only while there is something to do, and only in reach.
      if (used || !local?.alive) continue;
      if (room.category === 'arena' && (room.arenaWave ?? 0) > 0) continue;
      const dx = local.position.x - (room.centerX + 0.5);
      const dy = local.position.y - (room.centerY + 0.5);
      const distSq = dx * dx + dy * dy;
      const pulse = 0.45 + Math.sin(this.animFrame * 0.3) * 0.2;
      const accent = room.category === 'shrine' ? '#e9d5ff' : room.category === 'well' ? '#bae6fd' : '#fdba74';
      if (distSq <= ROOM_PROP_INTERACT_RADIUS * ROOM_PROP_INTERACT_RADIUS) {
        // Ground ring under the prop, and the player's own interact key above it.
        ctx.globalAlpha = pulse + 0.3;
        ctx.strokeStyle = accent;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(sx + TILE_SIZE / 2, sy + TILE_SIZE - 1, TILE_SIZE * 0.8, TILE_SIZE * 0.32, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
        const bobY = Math.floor(Math.sin(this.animFrame * 0.25) * 1.5);
        const lift = room.category === 'well' ? 24 : 11;
        this.worldText.push(TextKind.Key, sx + TILE_SIZE / 2, sy - lift + bobY, 4, liveKeyCaps().interact, accent);
      } else if (distSq <= 36) {
        // Further out, a soft beacon so the prop reads as usable.
        ctx.globalAlpha = pulse * 0.5;
        ctx.strokeStyle = accent;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(sx + TILE_SIZE / 2, sy + TILE_SIZE - 1, TILE_SIZE * 0.7, TILE_SIZE * 0.28, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }
  }

  private renderMonsters(
    ctx: CanvasRenderingContext2D,
    monsters: MonsterState[],
    camX: number,
    camY: number,
    dt: number,
    bossPass: boolean,
  ): void {
    const isFrozen = this.freezeFrameMs > 0;
    const preset = QUALITY_PRESETS[this.quality];
    for (let i = 0; i < monsters.length; i++) {
      const monster: MonsterState = monsters[i];
      if (!monster.alive) continue;
      if (monster.type.startsWith('boss_') !== bossPass) continue; // [boss-layer]
      // Burrowed or in the air: nothing to draw; forget the old spot so it does
      // not glide across the room when it surfaces.
      if (monster.hidden) { this.prevEntityPositions.delete(monster.id); continue; }

      // Smooth position interpolation (skip during freeze frame)
      const prevMonPos = this.prevEntityPositions.get(monster.id);
      let monRenderX: number;
      let monRenderY: number;
      if (isFrozen && prevMonPos) {
        monRenderX = prevMonPos.x;
        monRenderY = prevMonPos.y;
      } else {
        // [smooth] Snapshot interpolation: constant speed between server ticks.
        const io = this.interp.out;
        const has = this.interp.sample(monster.id);
        const targetX = has ? io.x : monster.position.x;
        const targetY = has ? io.y : monster.position.y;
        if (prevMonPos) {
          monRenderX = targetX;
          monRenderY = targetY;
          prevMonPos.x = monRenderX;
          prevMonPos.y = monRenderY;
        } else {
          monRenderX = targetX;
          monRenderY = targetY;
          this.prevEntityPositions.set(monster.id, { x: targetX, y: targetY });
        }
      }

      const wx = monRenderX * TILE_SIZE;
      const wy = monRenderY * TILE_SIZE;
      const stats = MONSTER_STATS[monster.type];
      const renderSize = TILE_SIZE * stats.size;

      if (!this.camera.isVisible(wx, wy, renderSize, renderSize)) continue;

      const sx = this.bodyX(wx, camX);
      const sy = this.bodyY(wy, camY);

      // Reaction clock: hit flash/squash/recoil, turning, strike, spawn.
      const nowMs = this.nowMs;
      let react = this.reacts.get(monster.id);
      if (!react) {
        react = this.getReact(monster.id, monster.facing);
        // Turning up after the floor was already on screen = a spawn.
        if (nowMs - this.floorShownAt > 1200) {
          react.spawnAt = nowMs;
          const fcx = wx + renderSize / 2;
          const fcy = wy + renderSize;
          this.fx.ring(fcx, fcy, 2, renderSize * 0.9 + 6, 0.45, '#c4b5fd', 1, 0.45);
          if (preset.particles) {
            this.particles.burst(fcx, fcy, 8, SPAWN_MOTES, 10, 35, 1, 2, 0.4, 0.8, -50, 0.95, -Math.PI / 2, 2.2, 'square', 1);
          }
        }
      }
      if (monster.facing !== react.facing) {
        if ((monster.facing === 'left' || monster.facing === 'right') && (react.facing === 'left' || react.facing === 'right')) {
          react.flipAt = nowMs;
        }
        react.facing = monster.facing;
      }
      if (monster.attackPhase === 'active' && react.phase !== 'active') react.strikeAt = nowMs;
      react.phase = monster.attackPhase;
      if (monster.staggerTicks > 0 && react.stagger <= 0 && !monster.exposed) { // [anim] open windows have their own beat
        // Interrupted wind-up: the reward moment. Bosses get a real beat.
        const isBossM = monster.type.startsWith('boss_');
        this.fx.ring(wx + renderSize / 2, wy + renderSize * 0.4, 3, renderSize + 10, 0.4, '#ffffff', 2);
        if (isBossM) {
          this.hitstop(90);
          this.fx.glint(wx + renderSize / 2, wy, 14, 0.35, '#ffffff');
          this.camera.shake(3, 180);
        }
      }
      react.stagger = monster.staggerTicks;

      const sinceHit = nowMs - react.hitAt;
      const hitK = decay01(sinceHit, HIT_REACT_MS);
      // Full white for the first ~45 ms, then gone by 110 ms. [anim] Your own
      // hits hold the white longer; a teammate's flash is shorter and softer,
      // so in a swarm the body you are hitting is the one that lights up.
      // [boss-numbers] A boss takes a hit every few frames in a team fight:
      // a full flash each time kept the painting near-white. Its flashes are
      // spaced (one per BOSS_FLASH_GAP_MS) and soft, so the sprite stays readable.
      let flashK: number;
      if (monster.type.startsWith('boss_')) {
        if (react.hitAt - react.flashAt > BOSS_FLASH_GAP_MS) react.flashAt = react.hitAt;
        const sinceFlash = nowMs - react.flashAt;
        flashK = (sinceFlash < 40 ? 1 : decay01(sinceFlash - 40, 70)) * (react.hitLocal ? BOSS_FLASH_LOCAL : BOSS_FLASH_OTHER);
      } else {
        // [hit-pop] A crisp pop, not a white cut-out: your hit peaks just under full white for 40 ms
        // (a crit / finisher holds full white 55 ms) and is gone by ~130 ms; the painting shows through.
        // At 1.0 for 70 ms + 80 ms the struck body read as a ragged white cloud.
        flashK = react.hitLocal
          ? react.hitCrit
            ? (sinceHit < 55 ? 1 : decay01(sinceHit - 55, 90))
            : (sinceHit < 40 ? HIT_FLASH_PEAK : HIT_FLASH_PEAK * decay01(sinceHit - 40, 85))
          : (sinceHit < 30 ? 0.55 : decay01(sinceHit - 30, 50) * 0.55);
      }
      const flashWhite = flashK > 0.5;

      // Attack pose comes from authoritative server state.
      const isAttacking = monster.attackPhase === 'active' || monster.attackPhase === 'recovery';
      const isWindingUp = monster.attackPhase === 'windup';

      const motion = this.reducedMotion ? 0.5 : 1;
      const pose = resetArtPose(nowMs / 1000);
      const rk = hitK * hitK;
      // [hit-pop] Squash on the blow, then a small stretch back before settling (a damped spring);
      // a crit squashes harder. Reduced motion: the plain decaying squash, no rebound.
      pose.hit = (this.reducedMotion ? hitK : hitSquash(sinceHit)) * (0.5 + 0.5 * react.hitPow) * motion * (react.hitCrit ? 1.25 : 1);
      pose.flash = flashK;
      pose.offX = react.hitDX * 4 * rk * react.hitPow * motion;
      pose.offY = react.hitDY * 3 * rk * react.hitPow * motion;
      pose.rot = react.hitDX * 0.14 * rk * motion;
      if (isFrozen && hitK > 0.5) {
        // Struck target shivers through the hitstop.
        pose.offX += shiver(nowMs, monster.position.x * 7 + monster.position.y) * 1.6 * motion;
      }
      if (monster.staggerTicks > 0) pose.rot += Math.sin(nowMs * 0.03) * 0.08 * motion;
      pose.windup = isWindingUp ? Math.max(0, Math.min(1, monster.attackProgress)) : 0;
      pose.strike = decay01(nowMs - react.strikeAt, STRIKE_MS) * motion;
      pose.flip = decay01(nowMs - react.flipAt, FLIP_MS);
      pose.spawn = Math.min(1, (nowMs - react.spawnAt) / SPAWN_MS);
      // [alert-hop] Noticing a hero (no new event: the target appears in state).
      {
        const has = monster.targetPlayerId ? 1 : 0;
        if (has === 1 && react.hadTarget === 0 && !bossPass) react.alertAt = nowMs;
        react.hadTarget = has;
        const at = (nowMs - react.alertAt) / ALERT_MS;
        if (at < 1 && !this.reducedMotion) {
          const arc = Math.sin(Math.PI * at);
          pose.offY -= arc * ALERT_HOP;
          pose.rear = Math.max(pose.rear, arc * ALERT_REAR);
        }
      }
      pose.glow = this.highContrastTelegraph ? '#38bdf8' : '#ff5a3c';
      pose.burn = (monster.burnTicks ?? 0) > 0 ? 1 : 0;
      pose.freeze = (monster.freezeTicks ?? 0) > 0 ? 1 : 0;
      pose.poison = (monster.poisonTicks ?? 0) > 0 ? 1 : 0;
      pose.enrage = monster.enraged ? 1 : 0;
      // [anim] Family motion, follow-through, knockback slide, open window.
      pose.fam = motionFamily(monster.type);
      {
        const vx = monster.velocity.x;
        const vy = monster.velocity.y;
        pose.speed = Math.sqrt(vx * vx + vy * vy) / Math.max(0.3, MONSTER_STATS[monster.type].speed);
      }
      pose.hitDX = react.hitDX;
      pose.recover = monster.attackPhase === 'recovery' ? Math.max(0, 1 - monster.attackProgress) * motion : 0;
      pose.knock = monster.knockbackTicks > 0
        ? Math.max(-1, Math.min(1, monster.knockbackVx * 2)) * motion : 0;
      pose.casting = monster.casting ? 1 : 0;
      const exposedNow = monster.exposed === 'break' ? 2 : monster.exposed === 'exhaust' ? 1 : 0;
      pose.exposed = exposedNow;
      if (exposedNow !== react.exposed) {
        if (exposedNow > 0) this.onBossExposed(monster.id, wx + renderSize / 2, wy + renderSize, renderSize, exposedNow === 2);
        react.exposed = exposedNow;
      }
      // [boss-pose] Key poses of a painted boss, all from state it already sends:
      // phase change (bossPhase / phaseShift) rears up, arming ground dangers
      // crouches it, one going off lunges it, a hit recoils it, and it breathes.
      if (bossPass) {
        const phaseNow = monster.bossPhase;
        if (react.bossPhase >= 0 && phaseNow !== react.bossPhase) react.rearAt = nowMs;
        if ((monster.phaseShift ?? 0) > 0 && nowMs - react.rearAt > REAR_UP_MS + REAR_HOLD_MS + REAR_DOWN_MS) react.rearAt = nowMs;
        react.bossPhase = phaseNow;
        const sr = nowMs - react.rearAt;
        pose.rear = (sr < REAR_UP_MS ? sr / REAR_UP_MS
          : sr < REAR_UP_MS + REAR_HOLD_MS ? 1
            : 1 - Math.min(1, (sr - REAR_UP_MS - REAR_HOLD_MS) / REAR_DOWN_MS)) * motion;
        const castTarget = monster.exposed ? 0 : this.bossArm * BOSS_CAST_DEPTH;
        react.cast += (castTarget - react.cast) * Math.min(1, dt * BOSS_CAST_RATE);
        pose.cast = react.cast * motion;
        const fired = decay01(nowMs - this.bossDangerFireAt, BOSS_STRIKE_MS) * motion;
        if (fired > pose.strike) pose.strike = fired;
        // [boss-slam] Gathering: motes rise off the body while it winds up.
        if (react.cast > BOSS_CHARGE_FROM * BOSS_CAST_DEPTH && preset.particles && Math.random() < dt * BOSS_CHARGE_MOTES * react.cast) {
          this.particles.burst(
            wx + renderSize * (0.15 + Math.random() * 0.7), wy + renderSize * (0.55 + Math.random() * 0.4), 1, this.moteColors(BOSS_SLAM_COLOR),
            10, 26, 1, 2, 0.45, 0.9, -40, 0.97, -Math.PI / 2, 0.5, 'square', 0,
          );
        }
        // [boss-slam] Landing: once per danger that goes off.
        if (this.bossSlamFxAt !== this.bossDangerFireAt) {
          this.bossSlamFxAt = this.bossDangerFireAt;
          if (nowMs - this.bossDangerFireAt < 120) {
            const fx = wx + renderSize / 2, fy = wy + renderSize;
            this.fx.ring(fx, fy, 4, renderSize * 0.9, 0.5, BOSS_SLAM_COLOR, 2.6, 0.45);
            this.fx.ring(fx, fy, 2, renderSize * 0.55, 0.32, '#ffffff', 1.4, 0.45);
            if (preset.particles) {
              this.particles.burst(fx, fy, 10, this.moteColors('#9a8a78'), 20, 60, 1, 2.5, 0.35, 0.7, 30, 0.9, -Math.PI / 2, Math.PI, 'square', 0);
            }
            if (!this.reducedMotion) { this.shake(2.6, 200); this.camera.beat('slam'); }
            haptic('slam');
          }
        }
        // A blow that landed hard (crit, or a big share of the bar) rocks it back.
        if (react.hitCrit) pose.rot += react.hitDX * 0.08 * rk * motion;
        pose.breath = BOSS_BREATH;
      } else if (stats.size >= BIG_MONSTER_SIZE) {
        pose.breath = BIG_MONSTER_BREATH;
      }

      // Elite aura: the creature's own silhouette in the affix colour, so the
      // threat is identifiable before it acts. Motes rise off it.
      if (monster.isElite) {
        const affixColor = monster.eliteAffix
          ? (ELITE_AFFIXES[monster.eliteAffix]?.color ?? '#fbbf24')
          : '#fbbf24';
        pose.aura = affixColor;
        pose.auraAlpha = 0.42 + Math.sin(nowMs * 0.004) * 0.12;
        if (preset.particles && Math.random() < dt * 5) {
          this.particles.burst(
            wx + renderSize * (0.2 + Math.random() * 0.6), wy + renderSize * 0.8, 1, this.moteColors(affixColor),
            6, 16, 1, 1.6, 0.6, 1.1, -25, 0.98, -Math.PI / 2, 0.6, 'square', 0,
          );
        }
      }

      // Champion: a second ring in the colour of its second affix.
      if (monster.eliteAffix2) {
        ctx.globalAlpha = 0.55 + Math.sin(this.animFrame * 0.2) * 0.2;
        ctx.strokeStyle = ELITE_AFFIXES[monster.eliteAffix2]?.color ?? '#fbbf24';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(sx + renderSize / 2, sy + renderSize - 1, renderSize * 0.7, renderSize * 0.3, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      // Ayazlı: the slowing ring, drawn at its true radius so "stay outside it"
      // is something the player can actually do.
      if (monster.eliteAffix === 'frost_aura' || monster.eliteAffix2 === 'frost_aura') {
        const acx = sx + renderSize / 2;
        const acy = sy + renderSize / 2;
        const ar = FROST_AURA_RADIUS * TILE_SIZE;
        ctx.globalAlpha = 0.07;
        ctx.fillStyle = '#7dd3fc';
        ctx.beginPath();
        ctx.arc(acx, acy, ar, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 0.4 + Math.sin(this.animFrame * 0.18) * 0.12;
        ctx.strokeStyle = '#bae6fd';
        ctx.lineWidth = 1;
        ctx.setLineDash(FROST_RING_DASH);
        ctx.lineDashOffset = -this.animFrame * 0.5;
        ctx.beginPath();
        ctx.arc(acx, acy, ar, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash(NO_DASH);
        ctx.lineDashOffset = 0;
        ctx.globalAlpha = 1;
      }

      // Kemik Büyücüsü raising: a violet circle grows under it for the length of
      // the cast — the cue to interrupt.
      if (monster.casting && monster.type === 'bone_mage') {
        const grow = 4 + (this.animFrame % 8);
        ctx.globalAlpha = 0.65;
        ctx.strokeStyle = '#c084fc';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(sx + renderSize / 2, sy + renderSize - 1, grow + 4, (grow + 4) * 0.45, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      // Dynamic shadow source (high quality only)
      if (preset.shadowDynamic) {
        const wcx = monster.position.x * TILE_SIZE + TILE_SIZE / 2;
        const wcy = monster.position.y * TILE_SIZE + TILE_SIZE / 2;
        this.sprites.setCurrentLightSource(this.computeNearestTorchLight(wcx, wcy));
      } else {
        this.sprites.setCurrentLightSource(null);
      }

      // [hi-res] With the overlay pass on, a monster the party can see has its
      // painted body (and what stands over it: bar, marks, crown) drawn there,
      // at screen resolution like the heroes; the frame keeps the ground parts.
      // Monsters in the fog stay in the frame, under it.
      let bodyQ = -1;
      if (this.monsterOverlay && this.bodyN < BODY_MAX
        && this.fogGrid[Math.floor(monster.position.y + stats.size / 2)]?.[Math.floor(monster.position.x + stats.size / 2)] === 2) {
        bodyQ = this.bodyN++;
        this.bodyMon[bodyQ] = i;
        this.bodyArt[bodyQ] = deferredCount();
        this.bodySX[bodyQ] = sx;
        this.bodySY[bodyQ] = sy;
        this.bodyFlag[bodyQ] = (bossPass ? 1 : 0) | (flashWhite ? 2 : 0);
        deferArt(true);
      }
      // Painted monsters read the pose; a procedural fallback (art not loaded
      // yet) still flashes from the same clock.
      this.sprites.setMonsterPose(pose);
      this.sprites.drawMonster(
        ctx, sx, sy, monster.type, monster.facing, this.animFrame,
        flashWhite, isAttacking, monster.isElite,
        monster.shieldActive, monster.phased, monster.enraged,
        monster.burnTicks ?? 0,
        monster.freezeTicks ?? 0,
        monster.poisonTicks ?? 0,
        isEntityMoving(monster.velocity),
      );
      this.sprites.setMonsterPose(null);
      if (bodyQ >= 0) {
        deferArt(false);
        // Not deferred after all (fallback sprite, full pool): that body is in the frame already.
        if (deferredCount() === this.bodyArt[bodyQ]) this.bodyArt[bodyQ] = -1;
      }
      // [boss-layer] Keep the solved pose for the silhouette ring pass.
      if (bossPass && this.bossRingN < 4 && captureSolved(this.bossRingN)) {
        const k = this.bossRingN++;
        const artH = monsterArtHeight(true, Math.floor(renderSize));
        const artW = artH * artAspect(monsterArtKey(monster.type));
        this.bossRingRect[k * 4] = sx + renderSize / 2 - artW / 2;
        this.bossRingRect[k * 4 + 1] = sy + renderSize - artH;
        this.bossRingRect[k * 4 + 2] = artW;
        this.bossRingRect[k * 4 + 3] = artH;
        this.bossRingTile[k * 2] = Math.floor(monster.position.x + stats.size / 2);
        this.bossRingTile[k * 2 + 1] = Math.floor(monster.position.y + stats.size / 2);
        this.bossRingExposed[k] = monster.exposed ? 1 : 0;
      }
      // [anim] Heavy footfalls: dust at the feet, and for bosses a little weight in the camera.
      if (pose.outStep !== react.step) {
        if (pose.fam === FAM_HEAVY && isEntityMoving(monster.velocity) && !isFrozen) {
          const fx = wx + renderSize / 2;
          const fy = wy + renderSize;
          if (preset.particles) {
            this.particles.burst(fx, fy, monster.type.startsWith('boss_') ? 5 : 3, DUST, 12, 30, 1, 2, 0.25, 0.45, 20, 0.9, -Math.PI / 2, Math.PI * 1.3, 'square', 1);
          }
          if (renderSize >= 19) this.fx.ring(fx, fy, 1, renderSize * 0.55, 0.22, '#a8a29e', 1, 0.4);
          if (monster.type.startsWith('boss_') && !this.reducedMotion && this.shakeScale > 0) this.camera.shake(0.7, 70);
        }
        react.step = pose.outStep;
      }
      react.lift = pose.outLift;

      // Monster-specific particle effects (throttled)
      // World coordinates: these used to be passed screen coordinates, so the
      // spores and leg-dust appeared far from the monster.
      if (monster.type === 'mushroom' && this.animStep && this.animFrame % 6 === 0) {
        this.particles.emitPoisonCloud(wx + renderSize / 2, wy + renderSize * 0.3);
      } else if (monster.type === 'spider' && this.animStep && this.animFrame % 4 === 0) {
        this.particles.emitSpiderLegs(wx + renderSize / 2, wy + renderSize);
      }

      if (bodyQ < 0) this.drawMonsterOver(ctx, monster, sx, sy, renderSize, flashWhite);
    }
  }

  /** What stands over a monster's body: rime flecks, marks, the elite crown, the health bar. */
  private drawMonsterOver(
    ctx: CanvasRenderingContext2D, monster: MonsterState, sx: number, sy: number, renderSize: number, flashWhite: boolean,
  ): void {
    {
      // Chilled (ice hit it, not frozen yet): rime flecks — the cue that a
      // physical hit will shatter.
      if ((monster.chillTicks ?? 0) > 0 && (monster.freezeTicks ?? 0) <= 0) {
        const tw = this.animFrame % 6 < 3 ? 0 : 1;
        ctx.fillStyle = '#e0f2fe';
        ctx.fillRect(sx + 1, sy + 2 + tw, 1, 1);
        ctx.fillRect(sx + Math.floor(renderSize) - 2, sy + 4 - tw, 1, 1);
        ctx.fillRect(sx + Math.floor(renderSize / 2), sy - 1 + tw, 1, 1);
        ctx.fillStyle = '#7dd3fc';
        ctx.fillRect(sx + 2, sy + Math.floor(renderSize) - 1, Math.floor(renderSize) - 4, 1);
      }

      if (monster.warded || monster.empowered || monster.casting || monster.exposed || monster.poise) { // [boss-poise]
        drawMonsterMarks(ctx, monster, sx, sy, renderSize, this.animFrame);
      }

      // Elite crown indicator above sprite
      if (monster.isElite && !flashWhite) {
        // Vektör taç (yazı tipi glifi her karede font dizesi kuruyor, cihaza göre farklı çiziliyordu).
        const cw = Math.max(7, renderSize * 0.34), ch = cw * 0.62;
        const cx0 = sx + renderSize / 2 - cw / 2, cy0 = sy - 3 - ch;
        ctx.beginPath();
        ctx.moveTo(cx0, cy0 + ch);
        ctx.lineTo(cx0, cy0 + ch * 0.2);
        ctx.lineTo(cx0 + cw * 0.27, cy0 + ch * 0.6);
        ctx.lineTo(cx0 + cw * 0.5, cy0);
        ctx.lineTo(cx0 + cw * 0.73, cy0 + ch * 0.6);
        ctx.lineTo(cx0 + cw, cy0 + ch * 0.2);
        ctx.lineTo(cx0 + cw, cy0 + ch);
        ctx.closePath();
        ctx.fillStyle = '#fbbf24';
        ctx.fill();
        ctx.lineWidth = 0.8;
        ctx.strokeStyle = '#5a3a08';
        ctx.stroke();
      }

      if (monster.hp < monster.maxHp && !monster.type.startsWith('boss_')) {
        this.drawHealthBar(ctx, sx, sy - 3, Math.floor(renderSize), monster.hp, monster.maxHp, monster.id);
      }
    }
  }

  /**
   * [hi-res] Replay the monster bodies deferred this frame (renderMonsters) on
   * the overlay context: painted body, then what stands over it. `boss` picks
   * the boss layer or the mobs, so the boss keeps its place between the heroes.
   */
  private renderMonsterBodies(ctx: CanvasRenderingContext2D, monsters: MonsterState[], boss: boolean): void {
    for (let q = 0; q < this.bodyN; q++) {
      const f = this.bodyFlag[q];
      if (((f & 1) === 1) !== boss) continue;
      const m = monsters[this.bodyMon[q]];
      if (!m) continue;
      if (this.bodyArt[q] >= 0) drawDeferred(ctx, this.bodyArt[q]);
      this.drawMonsterOver(ctx, m, this.bodySX[q], this.bodySY[q], TILE_SIZE * MONSTER_STATS[m.type].size, (f & 2) === 2);
    }
  }

  /** Silhouette rings of the bosses captured this frame (see renderMonsters' boss pass). */
  private renderBossRings(ctx: CanvasRenderingContext2D, players: PlayerState[], camX: number, camY: number): void {
    for (let k = 0; k < this.bossRingN; k++) {
      // Hidden by the fog: no ring through walls.
      if (this.fogGrid[this.bossRingTile[k * 2 + 1]]?.[this.bossRingTile[k * 2]] !== 2) continue;
      const rx = this.bossRingRect[k * 4], ry = this.bossRingRect[k * 4 + 1];
      const rw = this.bossRingRect[k * 4 + 2], rh = this.bossRingRect[k * 4 + 3];
      let covered = false;
      for (let i = 0; i < players.length; i++) {
        const p = players[i];
        if (!p.alive) continue;
        const pp = this.prevEntityPositions.get(p.id) ?? p.position;
        const hx = pp.x * TILE_SIZE - camX + TILE_SIZE / 2;
        const hy = pp.y * TILE_SIZE - camY;
        if (hx > rx - 6 && hx < rx + rw + 6 && hy > ry - 8 && hy < ry + rh) { covered = true; break; }
      }
      const base = this.bossRingExposed[k] ? BOSS_RING_ALPHA_EXPOSED : BOSS_RING_ALPHA;
      drawCapturedRing(ctx, k, covered ? BOSS_RING_ALPHA_COVERED : base);
    }
  }

  private renderProjectiles(
    ctx: CanvasRenderingContext2D,
    projectiles: ProjectileState[],
    camX: number,
    camY: number,
  ): void {
    for (let i = 0; i < projectiles.length; i++) {
      const proj: ProjectileState = projectiles[i];
      // [smooth] Interpolated like the bodies (they used to hop at 20 Hz).
      // Not yet launched on the drawing clock: the shooter has not reached the
      // spot either. Drawn from the frame it leaves the bow / hand.
      if (!this.interp.born(proj.id)) continue;
      const pio = this.interp.out;
      const pHas = this.interp.sample(proj.id);
      const wx = (pHas ? pio.x : proj.position.x) * TILE_SIZE;
      const wy = (pHas ? pio.y : proj.position.y) * TILE_SIZE;
      if (!this.camera.isVisible(wx - 8, wy - 8, 16, 16)) continue;

      const sx = this.bodyX(wx, camX);
      const sy = this.bodyY(wy, camY);

      const dirX = proj.direction?.x ?? proj.velocity.x;
      const dirY = proj.direction?.y ?? proj.velocity.y;

      // [world-visual] Vector projectiles at sub-pixel positions with element glow
      // (ProjectileFx) on every tier — the owner's rule: nothing reads as pixel art.
      // The pixel sprites below stay only as a fallback for an unknown type.
      if (drawProjectileHD(
        ctx, wx - camX, wy - camY, proj.type, this.worldTime, this.animFrame,
        proj.velocity.x, proj.velocity.y, dirX, dirY, proj.lifetime,
      )) continue;

      // Trail effect (skip on low quality)
      if (this.quality !== 'low') {
        ctx.globalAlpha = 0.3;
        this.sprites.drawProjectile(
          ctx,
          sx - Math.floor(proj.velocity.x * 0.05),
          sy - Math.floor(proj.velocity.y * 0.05),
          proj.type,
          this.animFrame,
          proj.velocity.x,
          proj.velocity.y,
          dirX,
          dirY,
          proj.lifetime + 1,
        );
        ctx.globalAlpha = 1;
      }

      this.sprites.drawProjectile(ctx, sx, sy, proj.type, this.animFrame, proj.velocity.x, proj.velocity.y, dirX, dirY, proj.lifetime);
    }
  }

  /**
   * Marker over a downed teammate, plus the revive channel's progress.
   *
   * The ring fills as an ally holds interact and drains when they step away, so
   * the whole party can read whether the rescue is actually happening.
   */
  private renderDownedMarker(
    ctx: CanvasRenderingContext2D, player: PlayerState, camX: number, camY: number, sinceDeath = 1e9, bleedMax = 0,
  ): void {
    const wx = player.position.x * TILE_SIZE;
    const wy = player.position.y * TILE_SIZE;
    // The body lies wider than its tile.
    if (!this.camera.isVisible(wx - TILE_SIZE * 1.5, wy - TILE_SIZE, TILE_SIZE * 4, TILE_SIZE * 2.5)) return;

    const cx = Math.floor(wx - camX) + TILE_SIZE / 2;
    const cy = Math.floor(wy - camY) + TILE_SIZE / 2;
    const pulse = 0.5 + Math.sin(this.animFrame * 0.35) * 0.2;
    const progress = player.reviveProgress ?? 0;

    // Body on the ground: the hero's own downed pose. For the first half
    // second it is thrown up, flashes, drops and bounces once.
    this.sprites.setCurrentLightSource(null);
    const DEATH_MS = 560;
    const dying = sinceDeath < DEATH_MS;
    if (dying) {
      const t = sinceDeath / DEATH_MS;
      const m = this.reducedMotion ? 0.4 : 1;
      // Up and down in the first 55%, then a small bounce.
      const hop = t < 0.55 ? Math.sin((t / 0.55) * Math.PI) * 9 : Math.sin(((t - 0.55) / 0.45) * Math.PI) * 2;
      const land = t >= 0.55 && t < 0.75 ? 1 - (t - 0.55) / 0.2 : 0;
      ctx.save();
      ctx.translate(cx, cy + TILE_SIZE / 2 - hop * m);
      ctx.scale(1 + 0.2 * land * m, 1 - 0.25 * land * m);
      ctx.translate(-cx, -(cy + TILE_SIZE / 2));
    }
    this.heroScaleOn(ctx, cx - TILE_SIZE / 2, cy - TILE_SIZE / 2); // [hero-size]
    this.sprites.drawPlayer(
      ctx, cx - TILE_SIZE / 2, cy - TILE_SIZE / 2, player.class, player.facing === 'left' ? 'left' : 'right', false, this.animFrame,
      dying && sinceDeath < 110, false, false, false, false, 0, false, player.weapon, HERO_ACTION.downed, 0,
    );
    ctx.restore();
    if (dying) ctx.restore();

    ctx.save();

    // Base ring: always visible, so the downed ally reads at a glance.
    ctx.globalAlpha = progress > 0 ? 0.35 : pulse * 0.7;
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 10, 0, Math.PI * 2);
    ctx.stroke();

    // Channel progress, sweeping clockwise from the top.
    if (progress > 0) {
      ctx.globalAlpha = 0.95;
      ctx.strokeStyle = '#4ade80';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, 10, -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2);
      ctx.stroke();
    }

    // [coop] Son nefes countdown above the body, for everyone: a ring that
    // empties as the bleed runs out, the seconds inside it. It turns amber
    // and stops while someone is channelling (the server pauses the bleed).
    const down = player.downTicks ?? 0;
    if (down > 0 && bleedMax > 0) {
      const left = Math.min(1, down / bleedMax);
      const by = cy - 24;
      const urgent = left < 0.3;
      ctx.globalAlpha = 0.8;
      ctx.fillStyle = 'rgba(10, 6, 8, 0.82)';
      ctx.beginPath();
      ctx.arc(cx, by, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.35;
      ctx.strokeStyle = '#7f1d1d';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(cx, by, 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = urgent && progress <= 0 ? 0.65 + 0.35 * Math.sin(this.nowMs * 0.02) : 1;
      ctx.strokeStyle = progress > 0 ? '#fbbf24' : urgent ? '#f87171' : '#ef4444';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, by, 6, -Math.PI / 2, -Math.PI / 2 + left * Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
    ctx.globalAlpha = 1;

    // [revive-key] Standing within reach: the revive key and what holding it does, right over
    // the body (owner, 10 Ara 2026: "h tuşu olsun ama kullanıcıya anlatsın belli olsun").
    if (this.localCanRevive && player.id !== this.localIdForFx) {
      const lp = this.prevEntityPositions.get(this.localIdForFx);
      if (lp) {
        const rx = lp.x - player.position.x, ry = lp.y - player.position.y;
        const reach = REVIVE_TUNING.radius;
        if (rx * rx + ry * ry <= reach * reach) {
          this.worldText.push(TextKind.Prompt, cx, cy + 15, 4.2, progress > 0 ? REVIVE_VERB_HOLDING : REVIVE_VERB,
            '#4ade80', '#05060b', 1, this.touchHint ? REVIVE_TOUCH_CAP : liveKeyCaps().revive);
        }
      }
    }

    if (down > 0 && bleedMax > 0) {
      const sec = Math.min(SECONDS_TEXT.length - 1, Math.ceil(down / TICK_RATE));
      this.worldText.push(TextKind.Item, cx, cy - 24, 4, SECONDS_TEXT[sec], progress > 0 ? '#fde68a' : '#fecaca');
      this.worldText.push(TextKind.Item, cx, cy - 36, 4, player.name, '#fca5a5');
    } else {
      // Centred by hand — the font helper draws from the left edge.
      this.worldText.push(TextKind.Item, cx, cy - 20, 4, player.name, '#fca5a5');
    }
  }

  /**
   * [coop] Ruh: the bleed ran out. The hero floats where the server moves it,
   * translucent and washed cold, bobbing over a soft glow, with a faint shadow
   * to anchor it. Cannot be revived, so no ring; it returns on its own.
   */
  private renderGhost(
    ctx: CanvasRenderingContext2D, player: PlayerState, anim: HeroAnim,
    camX: number, camY: number, dt: number, nowMs: number,
  ): void {
    // The ghost drifts slowly; ease toward the server position between snapshots.
    // [smooth] Same snapshot interpolation as the living.
    if (this.interp.sample(player.id)) { anim.ghostX = this.interp.out.x; anim.ghostY = this.interp.out.y; }
    else {
      const k = 1 - Math.pow(0.3, dt * 60);
      anim.ghostX += (player.position.x - anim.ghostX) * k;
      anim.ghostY += (player.position.y - anim.ghostY) * k;
    }
    const wx = anim.ghostX * TILE_SIZE;
    const wy = anim.ghostY * TILE_SIZE;
    if (!this.camera.isVisible(wx - TILE_SIZE * 1.5, wy - TILE_SIZE * 2.5, TILE_SIZE * 4, TILE_SIZE * 4)) return;
    const sx = this.bodyX(wx, camX);
    const sy = this.bodyY(wy, camY);
    const motion = this.reducedMotion ? 0 : 1;
    const bob = Math.sin(nowMs * 0.0032) * 2 * motion - 4;
    // Fades in over the first 600 ms as a ruh.
    const appear = Math.min(1, (nowMs - anim.ghostAt) / 600);
    const pa = ctx.globalAlpha;

    // Faint shadow on the floor where the ghost hovers.
    ctx.globalAlpha = pa * 0.18 * appear;
    ctx.fillStyle = '#0b1220';
    ctx.beginPath();
    ctx.ellipse(sx + TILE_SIZE / 2, sy + TILE_SIZE - 1, 5, 1.8, 0, 0, Math.PI * 2);
    ctx.fill();

    // Soft cold glow behind the body.
    const glow = glowSprite('#93c5fd');
    if (glow) {
      const op = ctx.globalCompositeOperation;
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = pa * (0.32 + 0.08 * Math.sin(nowMs * 0.004)) * appear;
      const r = TILE_SIZE * 0.95;
      ctx.drawImage(glow, sx + TILE_SIZE / 2 - r, sy + bob + TILE_SIZE * 0.25 - r * 1.15, r * 2, r * 2.3);
      ctx.globalCompositeOperation = op;
    }

    // Body: the hero's idle frame, faint, under a cold wash (desaturated, see-through).
    this.sprites.setCurrentLightSource(null);
    ctx.globalAlpha = pa * 0.16 * appear;
    this.heroScaleOn(ctx, sx, sy + bob);
    this.sprites.drawPlayer(
      ctx, sx, sy + bob, player.class, player.facing, false, this.animFrame,
      false, false, false, false, false, 0, false, player.weapon, HERO_ACTION.idle, 0,
    );
    ctx.globalAlpha = pa * 0.4 * appear;
    this.sprites.drawHeroTinted(ctx, sx, sy + bob, player.class, player.facing, HERO_ACTION.idle, 0, this.animFrame, player.weapon, 0);
    ctx.restore();
    ctx.globalAlpha = pa;

    this.worldText.push(TextKind.Item, sx + TILE_SIZE / 2, sy + bob - 18, 4, player.name, '#bfdbfe', '#05060b', 0.85 * appear);
  }

  private renderPlayers(
    ctx: CanvasRenderingContext2D,
    players: PlayerState[],
    state: GameState,
    camX: number,
    camY: number,
    localPlayerId: string,
    dt: number,
    part: 0 | 1 | 2 = 0,
  ): void {
    const isFrozen = this.freezeFrameMs > 0;
    const nowMs = this.nowMs;
    // part 0: every hero · 1: heroes behind the boss · 2: the rest (local hero always here).
    if (part !== 2) this.tagCount = 0;
    // [camera-guide] Where the local hero is drawn (last frame's interpolated spot):
    // allies standing on it are drawn see-through, and it is drawn last of all.
    const localNow = this.prevEntityPositions.get(localPlayerId);
    const localAlive = !!localNow && !!state.players[localPlayerId]?.alive;
    let localCrowded = false;
    if (localAlive && localNow) {
      for (let i = 0; i < players.length; i++) {
        const o = players[i];
        if (o.id === localPlayerId || !o.alive) continue;
        const op = this.prevEntityPositions.get(o.id) ?? o.position;
        const dx = op.x - localNow.x, dy = op.y - localNow.y;
        if (dx * dx + dy * dy < ALLY_OVERLAP * ALLY_OVERLAP) { localCrowded = true; break; }
      }
    }
    for (let pass = 0; pass < 2; pass++)
    for (let i = 0; i < players.length; i++) {
      const player: PlayerState = players[i];
      const isLocal = player.id === localPlayerId;
      if (isLocal !== (pass === 1)) continue;
      if (part !== 0 && (isLocal ? part === 1 : (player.position.y + 1 <= this.bossFootY) !== (part === 1))) continue;
      // Every hero frame drawn for this player (body, flash, afterimages) uses its look.
      setHeroSkin(cosmeticIndex(player.class, player.cosmetic));
      // Heroes are drawn above the fog on every tier ([fog-heroes]): only allies the party can see.
      if (player.id !== localPlayerId
        && this.fogGrid[Math.floor(player.position.y + 0.5)]?.[Math.floor(player.position.x + 0.5)] !== 2) continue;
      let anim = this.heroAnim.get(player.id);
      if (!anim) {
        if (this.heroAnim.size > 32) this.heroAnim.clear();
        anim = {
          atkStart: -1e9, castStart: -1e9, wasAttacking: false, prevCd: player.abilityCooldownTicks,
          predAtkSeen: inputLog.attackAt, predAtkAt: -1e9, predChain: 0, predWantUntil: 0, predSwingTick: -1e9,
          smeared: true, deathAt: -1e9, reviveAt: -1e9, popAt: -1e9, level: player.level, levelAt: -1e9, stopAt: -1e9, moveAt: -1e9,
          wasAlive: player.alive, seen: false, prevWalk: -1, prevMoving: false, dodgeAt: -1e9, wasDodging: false, landAt: -1e9,
          speed: 0, walkDist: 0, walkFrame: -1, prevCd2: player.skill2CooldownTicks ?? 0,
          lastAction: -1, lastPhase: 0, lastFrame: -1, blendAt: -1e9, blendAction: 0, blendPhase: 0,
          trail: new Float32Array(TRAIL_LEN * TRAIL_STRIDE), trailHead: 0, trailN: 0, trailAt: 0, spin: 0, castKind: 0,
          bleedMax: 0, wasGhost: !!player.ghost, ghostAt: -1e9, ghostX: player.position.x, ghostY: player.position.y,
        };
        this.heroAnim.set(player.id, anim);
      }
      this.heroTransitions(player, anim, nowMs);
      if (!player.alive) {
        // A downed ally is still worth drawing something for: without a marker
        // there is nothing on screen to walk towards, and no way to tell that
        // holding interact is doing anything.
        if (player.ghost) this.renderGhost(ctx, player, anim, camX, camY, dt, nowMs);
        else this.renderDownedMarker(ctx, player, camX, camY, nowMs - anim.deathAt, anim.bleedMax);
        continue;
      }

      // Smooth position interpolation (skip during freeze frame)
      const prevPlrPos = this.prevEntityPositions.get(player.id);
      let plrRenderX: number;
      let plrRenderY: number;
      let drawnFacing = player.facing;
      if (isFrozen && prevPlrPos) {
        plrRenderX = prevPlrPos.x;
        plrRenderY = prevPlrPos.y;
      } else {
        // [smooth] Snapshot interpolation (Interp.ts): constant speed between
        // ticks, no 20 Hz surge-and-settle.
        const io = this.interp.out;
        const has = this.interp.sample(player.id);
        if (has) {
          // [walk] Speed and facing of the body as drawn, once per frame (this
          // runs for several passes): the walk cycle follows the distance
          // walked, and the figure turns when its drawn path turns, not a tick
          // early (it used to moonwalk for a few frames on every reversal).
          drawnFacing = io.facing;
          if (anim.walkFrame !== this.frameSerial) {
            anim.walkFrame = this.frameSerial;
            const sp = Math.sqrt(io.vx * io.vx + io.vy * io.vy);
            anim.speed = sp;
            if (sp > 0.05) anim.walkDist += sp * dt;
          }
        }
        let targetX = has ? io.x : player.position.x;
        let targetY = has ? io.y : player.position.y;
        // [predict] The local hero walks on the frame the key goes down
        // (LocalPredict.ts); allies stay on the interpolated past.
        if (isLocal && this.predictOk) {
          targetX = this.predict.out.x;
          targetY = this.predict.out.y;
          // Walk cycle and facing follow the predicted body, not the delayed one.
          if (anim.walkFrame === this.frameSerial && prevPlrPos && dt > 0) {
            const ddx = targetX - prevPlrPos.x, ddy = targetY - prevPlrPos.y;
            const sp = Math.sqrt(ddx * ddx + ddy * ddy) / dt;
            anim.speed = anim.speed * 0.6 + sp * 0.4;
          }
          const lf = this.predict.facing;
          if (lf) drawnFacing = lf;
        }
        if (prevPlrPos) {
          plrRenderX = targetX;
          plrRenderY = targetY;
          prevPlrPos.x = plrRenderX;
          prevPlrPos.y = plrRenderY;
        } else {
          plrRenderX = targetX;
          plrRenderY = targetY;
          this.prevEntityPositions.set(player.id, { x: targetX, y: targetY });
        }
      }

      const wx = plrRenderX * TILE_SIZE;
      const wy = plrRenderY * TILE_SIZE;
      // The figure stands on its tile but rises well above it, and a weapon at
      // full reach leaves the tile sideways too.
      if (!this.camera.isVisible(wx - TILE_SIZE * 1.5, wy - TILE_SIZE * 2.5, TILE_SIZE * 4, TILE_SIZE * 4)) continue;

      // Which frame of which animation this player is in.
      // [predict] Own swing starts on the press when the server will surely
      // take it (cooldown over, not sprinting); the confirmation ~1 RTT later
      // does not restart it. Damage is still the server's.
      // [touch-attack] A press made before the cooldown ends waits, like the server's buffer,
      // and starts the predicted swing the frame it becomes ready (it used to draw a round trip late).
      if (isLocal && inputLog.attackAt > anim.predAtkSeen) {
        anim.predAtkSeen = inputLog.attackAt;
        anim.predWantUntil = nowMs + ATTACK_BUFFER_TICKS * TICK_MS;
      }
      if (isLocal && nowMs <= anim.predWantUntil) {
        if (this.swingReady(player, state.tick, anim)) {
          anim.predWantUntil = 0;
          anim.atkStart = nowMs; anim.smeared = false; anim.predAtkAt = nowMs;
          inputLog.swingPredAt = performance.now();
          inputLog.onPredictedSwing?.();
          // The chain step continues our own unconfirmed swing when there is one.
          const nowTick = state.tick + Math.floor(this.predict.ticksAhead());
          const own = anim.predSwingTick > player.lastAttackTime;
          const last = own ? anim.predSwingTick : player.lastAttackTime;
          const cd = this.attackCdTicks(player);
          const ch = own ? anim.predChain : (player.chain ?? 0);
          anim.predChain = ch > 0 && ch < CHAIN_LENGTH && nowTick - last <= cd + CHAIN_TUNING.windowTicks ? ch + 1 : 1;
          anim.predSwingTick = nowTick;
          // [hit-predict] Melee only: a shot's flight is the server's to show.
          if (CLASS_STATS[player.class].attackRange < 2) {
            this.predImpactAt = nowMs + PRED_IMPACT_DELAY_MS;
            this.predSwingAt = nowMs;
            this.predImpactCrit = anim.predChain >= CHAIN_LENGTH;
          }
        }
      }
      if (player.attacking && !anim.wasAttacking) {
        if (isLocal && nowMs - anim.predAtkAt < PREDICT_SWING_CONFIRM_MS) anim.predAtkAt = -1e9;
        else { anim.atkStart = nowMs; anim.smeared = false; anim.predChain = 0; }
      }
      anim.wasAttacking = player.attacking;
      // The cooldown jumping up means the ability fired this snapshot.
      if (player.abilityCooldownTicks > anim.prevCd + 10) { anim.castStart = nowMs; anim.castKind = 0; this.castBurst(player, wx, wy, isLocal, false); }
      anim.prevCd = player.abilityCooldownTicks;
      // [cast-fx] Second skill (C): its own cooldown jumping up.
      const cd2 = player.skill2CooldownTicks ?? 0;
      if (cd2 > anim.prevCd2 + 10) { anim.castStart = nowMs; anim.castKind = 1; this.castBurst(player, wx, wy, isLocal, true); }
      anim.prevCd2 = cd2;
      if (this.ultCastAt > anim.castStart && nowMs - this.ultCastAt < 450
        && Math.abs(this.ultCastX - (wx + TILE_SIZE / 2)) < TILE_SIZE * 1.5
        && Math.abs(this.ultCastY - (wy + TILE_SIZE / 2)) < TILE_SIZE * 1.5) {
        anim.castStart = nowMs; anim.castKind = 2;
      }
      // [walk] Moving = the drawn body moves (hysteresis, so a tick boundary
      // never pops the figure between walk and idle). The server velocity
      // stayed non-zero against a wall: the hero walked on the spot.
      const plrMoving = anim.prevMoving ? anim.speed > WALK_STOP_SPEED : anim.speed > WALK_START_SPEED;
      const sinceCast = nowMs - anim.castStart;
      const sinceAtk = nowMs - anim.atkStart;
      // Swings and casts face where the server says now (they start now);
      // walking faces along the drawn path.
      // [predict] The own roll draws from the press (LocalPredict), not a round trip later.
      // [roll-anim] One roll stays one roll: when the server's confirmation re-anchors the predicted
      // window, a one-frame gap restarted the push-off (long dive, double landing dust).
      const heroDodging = player.dodging || (isLocal && this.predictOk && this.predict.dodging)
        || (anim.wasDodging && nowMs - anim.dodgeAt < DODGE_POSE_MS);
      const facing: Direction = player.attacking || player.dodging || sinceAtk < 300 || sinceCast < 450 ? player.facing : drawnFacing;
      // Reaction clock (the old prevHp test never fired: prevHp is updated
      // before drawing, so heroes never flashed when hit).
      const react = this.getReact(player.id, facing);
      if (facing !== react.facing) { react.flipAt = nowMs; react.facing = facing; }
      const sinceHit = nowMs - react.hitAt;
      if (anim.prevMoving && !plrMoving) anim.stopAt = nowMs;
      if (!anim.prevMoving && plrMoving) anim.moveAt = nowMs;
      const sinceRevive = nowMs - anim.reviveAt;
      const sinceLevel = nowMs - anim.levelAt;
      const sinceStop = nowMs - anim.stopAt;
      let heroAction: number;
      let heroPhase: number;
      if (heroDodging && !anim.wasDodging && nowMs - anim.dodgeAt > DODGE_POSE_MS + ROLL_REARM_MS) {
        anim.dodgeAt = nowMs;
        // Predicted roll: its burst now; the server's start is then skipped (renderPlayerFx).
        if (isLocal && !player.dodging && QUALITY_PRESETS[this.quality].particles) {
          this.localRollFxAt = performance.now();
          this.particles.emitDodge(wx + TILE_SIZE / 2, wy + TILE_SIZE / 2, CLASS_STATS[player.class].color);
        }
        // [roll-anim] Push-off: a kick of dust thrown back from the feet.
        if (QUALITY_PRESETS[this.quality].particles) {
          const bx = player.facing === 'right' ? -1 : player.facing === 'left' ? 1 : 0;
          const by = player.facing === 'down' ? -1 : player.facing === 'up' ? 1 : 0;
          this.particles.burst(wx + TILE_SIZE / 2 + bx * 3, wy + TILE_SIZE - 1, isLocal ? 7 : 4, DUST, 18, 44, 1.2, 2.6, 0.22, 0.42, -12, 0.84,
            Math.atan2(by - 0.35, bx || 0.001), 1.3, 'circle', 0);
        }
      }
      // [dash-feel] The roll lands: a soft dust ring at the feet and a short squash.
      if (anim.wasDodging && !heroDodging) {
        anim.landAt = nowMs;
        if (QUALITY_PRESETS[this.quality].particles) {
          this.particles.burst(wx + TILE_SIZE / 2, wy + TILE_SIZE - 2, 9, DUST, 16, 34, 1.5, 3, 0.22, 0.4, -6, 0.86, 0, Math.PI * 2, 'circle', 0);
          // [roll-anim] Two skid puffs to the sides of the landing.
          this.particles.burst(wx + TILE_SIZE / 2, wy + TILE_SIZE - 1, 4, DUST, 20, 40, 1.4, 2.6, 0.24, 0.4, -8, 0.82, 0, 0.5, 'circle', 0);
          this.particles.burst(wx + TILE_SIZE / 2, wy + TILE_SIZE - 1, 4, DUST, 20, 40, 1.4, 2.6, 0.24, 0.4, -8, 0.82, Math.PI, 0.5, 'circle', 0);
        }
        this.fx.ring(wx + TILE_SIZE / 2, wy + TILE_SIZE - 1, 3, 13, 0.22, CLASS_STATS[player.class].color, 1.2, 0.45);
      }
      anim.wasDodging = heroDodging;
      if (heroDodging) {
        // [roll-anim] dive → one turning ball frame (spun smoothly below) → land.
        heroAction = HERO_ACTION.dodge;
        const u = (nowMs - anim.dodgeAt) / DODGE_POSE_MS;
        heroPhase = u < ROLL_DIVE ? 0 : u < ROLL_LAND ? DODGE_SPIN_PHASE : 3;
      } else if (sinceCast < 450) {
        // [skill-fx] Gather (hands at the chest) → release: E and F raise the weapon (twinkle), C reaches to the aim.
        heroAction = HERO_ACTION.cast;
        heroPhase = sinceCast < CAST_GATHER_MS ? CAST_PHASE_GATHER
          : anim.castKind === 1 && sinceCast < CAST_THRUST_MS ? CAST_PHASE_THRUST : Math.floor(sinceCast / 150) & 1;
      } else if (sinceAtk < 300 || player.attacking) {
        heroAction = HERO_ACTION.attack;
        heroPhase = sinceAtk < 70 ? 0 : sinceAtk < 190 ? 1 : 2;
      } else if (sinceHit < HURT_POSE_MS) {
        // Flinch: head thrown back, guard up, then recover.
        heroAction = HERO_ACTION.hurt;
        heroPhase = sinceHit < HURT_POSE_MS * 0.5 ? 0 : 1;
      } else if (sinceRevive < REVIVE_POSE_MS) {
        // Back on their feet: kneel, rise, stand, fist up.
        heroAction = HERO_ACTION.revive;
        heroPhase = Math.min(3, Math.floor((sinceRevive / REVIVE_POSE_MS) * 4));
      } else if (sinceLevel < LEVEL_POSE_MS && !plrMoving) {
        // Level up: crouch, then spring up with the weapon high (gold sparkles baked in).
        heroAction = HERO_ACTION.levelup;
        heroPhase = sinceLevel < 110 ? 0 : 1 + (Math.floor((sinceLevel - 110) / 120) % 3);
      } else if (state.phase === 'victory' && !plrMoving) {
        // The run is won: everyone still standing cheers, off-beat per hero.
        heroAction = HERO_ACTION.cheer;
        heroPhase = (Math.floor(nowMs / 150) + i) & 3;
      } else if (plrMoving) {
        heroAction = HERO_ACTION.walk;
        // [walk] Feet follow the ground covered (no sliding when slowed, no
        // moonwalk when sprinting); the clock only when no drawn speed is known.
        heroPhase = anim.speed > 0 ? Math.floor(anim.walkDist / WALK_STRIDE) % HERO_WALK_FRAMES : Math.floor(nowMs / HERO_WALK_MS) % HERO_WALK_FRAMES;
      } else if (sinceStop < SETTLE_POSE_MS) {
        // Stopped: cape, hair and hat tip swing past and settle.
        heroAction = HERO_ACTION.settle;
        heroPhase = Math.min(3, Math.floor((sinceStop / SETTLE_POSE_MS) * 4));
      } else {
        heroAction = -1; // idle: SpriteRenderer picks breath and blink
        heroPhase = 0;
      }
      // [blend] Leaving a swing, cast, roll or flinch: the last frame fades out
      // over the new pose (BLEND_MS) instead of the arm and weapon snapping home.
      if (anim.lastFrame !== this.frameSerial) {
        anim.lastFrame = this.frameSerial;
        if (heroAction !== anim.lastAction && (anim.lastAction === HERO_ACTION.attack || anim.lastAction === HERO_ACTION.cast
          || anim.lastAction === HERO_ACTION.dodge || anim.lastAction === HERO_ACTION.hurt)) {
          anim.blendAt = nowMs; anim.blendAction = anim.lastAction; anim.blendPhase = anim.lastPhase;
        }
        anim.lastAction = heroAction; anim.lastPhase = heroPhase;
      }

      const sx = this.bodyX(wx, camX);
      const sy = this.bodyY(wy, camY);

      // Warm hit flash: a half-strength wash for 40 ms, gone by 100 ms, then a
      // red tint that fades out by 300 ms (both overlays of the same frame).
      // A full-white silhouette read as a white blob in a crowded fight.
      // [cast-fx] A cast lights the figure for a moment (same warm wash as a hit, a touch stronger).
      const castFlash = sinceCast < CAST_FLASH_MS && !this.reducedMotion ? CAST_FLASH_MAX * (1 - sinceCast / CAST_FLASH_MS) : 0;
      const hitFlash = sinceHit < 40 ? HIT_FLASH_MAX : HIT_FLASH_MAX * decay01(sinceHit - 40, 60);
      const heroFlash = castFlash > hitFlash ? castFlash : hitFlash;
      const heroRed = sinceHit < 60 ? 0 : 0.5 * decay01(sinceHit - 60, HIT_RED_MS - 60);
      const hitK = decay01(sinceHit, HIT_REACT_MS + 40);
      const motion = this.reducedMotion ? 0.5 : 1;
      const fdx = facing === 'right' ? 1 : facing === 'left' ? -1 : 0;
      const fdy = facing === 'down' ? 1 : facing === 'up' ? -1 : 0;
      const weaponFamily = WEAPON_FAMILY[resolveWeapon(player.class, player.weapon).kind];
      // Squash/stretch and offset around the feet, built from the action.
      let scX = 1;
      let scY = 1;
      let offX = 0;
      let offY = 0;
      if (heroAction === HERO_ACTION.attack) {
        if (heroPhase === 0) {
          // Anticipation: gather, pull back.
          scX = 1.06; scY = 0.94; offX = -fdx; offY = -fdy;
        } else if (heroPhase === 1) {
          // Strike: stretch along the blow and lunge (a shot kicks back instead).
          const k = 1 - Math.min(1, Math.max(0, (sinceAtk - 70) / 120));
          const lunge = weaponFamily === 'shoot' ? -1.5 : 2.5;
          offX = fdx * lunge * (0.5 + 0.5 * k);
          offY = fdy * lunge * (0.5 + 0.5 * k);
          if (fdx !== 0) { scX = 1 + 0.1 * k; scY = 1 - 0.06 * k; } else { scX = 1 - 0.05 * k; scY = 1 + 0.08 * k; }
        } else {
          // Follow-through: settle a pixel forward.
          offX = fdx * 0.8; offY = fdy * 0.8; scX = 1.02; scY = 0.99;
        }
        // Strike smear, once per swing, the moment the blow lands.
        if (heroPhase >= 1 && !anim.smeared) {
          anim.smeared = true;
          const ownSwing = player.id === localPlayerId;
          if (!ownSwing) this.fx.setDim(this.othersFxDim); // [hit-feel] teammates' traces quieter
          this.spawnSmear(player, weaponFamily, wx + TILE_SIZE / 2, wy + TILE_SIZE - 12, ownSwing, state.monsters, anim.predChain);
          this.fx.setDim(1);
        }
      } else if (heroAction === HERO_ACTION.walk) {
        // Contact frames squash, passing frames stretch; dust on each footfall.
        const contact = (heroPhase & 3) === 1;
        scX = contact ? 1.05 : 0.98;
        scY = contact ? 0.95 : 1.03;
        if (contact && heroPhase !== anim.prevWalk && QUALITY_PRESETS[this.quality].particles) {
          this.particles.burst(wx + TILE_SIZE / 2 - fdx * 3, wy + TILE_SIZE, 2, DUST, 6, 18, 1, 2, 0.25, 0.45, -10, 0.9, -Math.PI / 2 - fdx * 0.9, 1.4, 'square', 0);
        }
        if (!anim.prevMoving) {
          // Push-off puff at the start of a run.
          if (QUALITY_PRESETS[this.quality].particles) {
            this.particles.burst(wx + TILE_SIZE / 2 - fdx * 4, wy + TILE_SIZE, 4, DUST, 12, 30, 1, 2, 0.3, 0.5, -10, 0.9, Math.atan2(-fdy, -fdx), 1.6, 'square', 0);
          }
        }
      } else if (heroAction === HERO_ACTION.dodge) {
        // [roll-anim] Push-off crouch → stretched ball turning one eased turn with a hop → landing squash.
        const u = Math.min(1, (nowMs - anim.dodgeAt) / DODGE_POSE_MS);
        if (u < ROLL_DIVE) {
          const push = 1 - u / ROLL_DIVE;
          scX = 1 + 0.12 * push; scY = 1 - 0.16 * push;
          offX = -fdx * 1.6 * push; offY = -fdy * 1.2 * push;
          anim.spin = 0;
        } else if (u < ROLL_LAND) {
          const r = (u - ROLL_DIVE) / (ROLL_LAND - ROLL_DIVE);
          const st = 1 - r;
          if (fdx !== 0) { scX = 1 + 0.14 * st; scY = 1 - 0.08 * st; } else { scX = 1 - 0.06 * st; scY = 1 + 0.12 * st; }
          const ease = 1 - (1 - r) * (1 - r) * (1 - r);
          const dir = fdx !== 0 ? fdx : fdy >= 0 ? 1 : -1;
          anim.spin = this.reducedMotion ? 0 : dir * Math.PI * 2 * ease;
        } else {
          const k = 1 - (u - ROLL_LAND) / (1 - ROLL_LAND);
          scX = 1 + 0.16 * k; scY = 1 - 0.18 * k;
          offX = fdx * 0.8 * k;
          anim.spin = 0;
        }
      } else if (heroAction === HERO_ACTION.cast) {
        if (heroPhase === CAST_PHASE_GATHER) {
          // [skill-fx] Anticipation: sink and widen, a breath before the release.
          scY = 0.93; scX = 1.06; offY = 0.5;
        } else {
          // Release: spring up past rest, settle by the end of the pose.
          const k = decay01(sinceCast - CAST_GATHER_MS, 260);
          scY = 1 + 0.08 * k; scX = 1 - 0.05 * k; offY = -1.2 * k;
          if (heroPhase === CAST_PHASE_THRUST) { offX = fdx * 1.6 * k; offY += fdy * 1.2 * k; }
        }
      }
      // [dash-feel] Landing: a quick squash that springs back.
      const landK = heroAction !== HERO_ACTION.dodge ? decay01(nowMs - anim.landAt, LAND_SQUASH_MS) : 0;
      if (landK > 0) {
        scX += 0.1 * landK;
        scY -= 0.1 * landK;
      }
      anim.prevWalk = heroAction === HERO_ACTION.walk ? heroPhase : -1;
      if (anim.prevMoving && !plrMoving && QUALITY_PRESETS[this.quality].particles) {
        // Skid to a stop.
        this.particles.burst(wx + TILE_SIZE / 2 + fdx * 3, wy + TILE_SIZE, 3, DUST, 8, 22, 1, 2, 0.25, 0.4, -8, 0.88, Math.atan2(-0.4, fdx || 0.001), 1.2, 'square', 0);
      }
      anim.prevMoving = plrMoving;
      // Hurt flinch: squash, get shoved along the blow and lean with it.
      let rot = 0;
      if (hitK > 0) {
        const hk = hitK * hitK;
        scX += 0.14 * hitK;
        scY -= 0.14 * hitK;
        offX += react.hitDX * 2.5 * hk;
        offY += react.hitDY * 2 * hk;
        rot = react.hitDX * 0.16 * hk * motion;
      }
      // [dash-feel] Lean into the roll's sideways push-off (the ball turns on its own: setHeroSpin).
      if (heroAction === HERO_ACTION.dodge && heroPhase === 0 && fdx !== 0) rot += fdx * 0.14 * motion;
      // Turning round: a quick horizontal pinch.
      scX *= 1 - 0.3 * decay01(nowMs - react.flipAt, FLIP_MS);
      // Level-up / revive pop: a springy bounce.
      const popK = decay01(nowMs - anim.popAt, 420);
      if (popK > 0) {
        const b = Math.sin((1 - popK) * Math.PI * 2.2) * popK;
        scY *= 1 + 0.16 * b;
        scX *= 1 - 0.1 * b;
      }
      scX = 1 + (scX - 1) * motion;
      scY = 1 + (scY - 1) * motion;
      offX *= motion;
      offY *= motion;

      // Teammates: a ring in their party colour under the feet, so four heroes
      // in a knot of monsters stay tellable apart (the name pill matches it).
      if (player.id !== localPlayerId) {
        const ring = PARTY_RING_COLORS[i % PARTY_RING_COLORS.length];
        const rcx = sx + TILE_SIZE / 2, rcy = sy + TILE_SIZE - 1;
        ctx.globalAlpha = 0.24;
        ctx.fillStyle = ring;
        ctx.beginPath();
        ctx.ellipse(rcx, rcy, 9.5, 4.2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 0.9;
        ctx.strokeStyle = ring;
        ctx.lineWidth = 1.1;
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      // Local player pulsing ground indicator (bright golden circle)
      if (player.id === localPlayerId) {
        if (localCrowded) {
          // Allies on the same spot: a crisp gold ring, drawn over their feet.
          ctx.globalAlpha = 0.95;
          ctx.strokeStyle = '#fbbf24';
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          ctx.ellipse(sx + TILE_SIZE / 2, sy + TILE_SIZE - 1, 10, 4.5, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
        const indicatorPulse = 0.15 + Math.sin(this.animFrame * 0.2) * 0.06;
        ctx.globalAlpha = indicatorPulse;
        ctx.beginPath();
        ctx.arc(sx + TILE_SIZE / 2, sy + TILE_SIZE - 1, 7, 0, Math.PI * 2);
        ctx.fillStyle = '#fbbf24';
        ctx.fill();
        // Thin ring for extra visibility
        ctx.globalAlpha = indicatorPulse * 1.5;
        ctx.beginPath();
        ctx.arc(sx + TILE_SIZE / 2, sy + TILE_SIZE - 1, 7, 0, Math.PI * 2);
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 0.5;
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      // Footstep dust is emitted on contact frames (see the walk pose above).

      // Ice storm ground circle for mage ability — [skill-fx] a frost field:
      // soft cold glow, a crisp rim and a dashed inner ring turning (was two flat discs).
      if (player.abilityActive && player.class === 'mage') {
        const cx = sx + TILE_SIZE / 2;
        const cy = sy + TILE_SIZE / 2 + 4;
        drawAuraField(ctx, cx, cy, SKILL_GEO.iceStormRadius * TILE_SIZE, nowMs, '#38bdf8', '#e0f2fe', '#bae6fd');
        if (this.emit60) this.particles.emitIceStorm(wx + TILE_SIZE / 2, wy + TILE_SIZE / 2);
      }

      // Sample the dodge trail.
      if (heroDodging) {
        if (nowMs - anim.trailAt >= TRAIL_EVERY_MS) {
          anim.trailAt = nowMs;
          const o = anim.trailHead * TRAIL_STRIDE;
          anim.trail[o] = wx;
          anim.trail[o + 1] = wy;
          anim.trail[o + 2] = heroPhase;
          anim.trail[o + 3] = anim.spin;
          anim.trailHead = (anim.trailHead + 1) % TRAIL_LEN;
          if (anim.trailN < TRAIL_LEN) anim.trailN++;
        }
      } else {
        anim.trailN = 0;
      }

      // [roll-anim] Roll visual: a soft comet of light in the class colour along the path, class-coloured
      // afterimages turning as the ball did, speed lines behind the ball; the body goes slightly see-through.
      if (heroDodging) {
        const col = CLASS_STATS[player.class].color;
        const tr = anim.trail;
        const u = Math.min(1, (nowMs - anim.dodgeAt) / DODGE_POSE_MS);
        const glow = glowSprite(col);
        const pa = ctx.globalAlpha;
        if (glow && anim.trailN > 0) {
          const op = ctx.globalCompositeOperation;
          ctx.globalCompositeOperation = 'lighter';
          for (let k = anim.trailN - 1; k >= 0; k--) {
            const idx = ((anim.trailHead - 1 - k + TRAIL_LEN * 2) % TRAIL_LEN) * TRAIL_STRIDE;
            const gx = this.bodyX(tr[idx], camX) + TILE_SIZE / 2;
            const gy = this.bodyY(tr[idx + 1], camY) + TILE_SIZE - 5;
            const r = 9 - k * 0.9;
            ctx.globalAlpha = pa * 0.42 * (1 - k / (TRAIL_LEN + 1)) * (1 - u * 0.5);
            ctx.drawImage(glow, gx - r * 1.3, gy - r, r * 2.6, r * 2);
          }
          ctx.globalCompositeOperation = op;
        }
        // Afterimages from where the hero actually was, oldest faintest (not the newest: the body is there).
        // Only the turning ball leaves ghosts: a full standing figure behind read as a pink cut-out.
        for (let k = anim.trailN - 1; k >= 1; k--) {
          const idx = ((anim.trailHead - 1 - k + TRAIL_LEN * 2) % TRAIL_LEN) * TRAIL_STRIDE;
          if (tr[idx + 2] !== DODGE_SPIN_PHASE) continue;
          ctx.globalAlpha = pa * 0.34 * (1 - k / TRAIL_LEN);
          const ax = this.bodyX(tr[idx], camX), ay = this.bodyY(tr[idx + 1], camY);
          this.heroScaleOn(ctx, ax, ay);
          setHeroSpin(tr[idx + 3]);
          this.sprites.drawHeroTinted(ctx, ax, ay, player.class, facing, heroAction, tr[idx + 2], this.animFrame, player.weapon, 3);
          setHeroSpin(0);
          ctx.restore();
        }
        // Speed lines behind the ball while it turns (strongest at the front-loaded start).
        if (heroPhase === DODGE_SPIN_PHASE && !this.reducedMotion) {
          const r = (u - ROLL_DIVE) / (ROLL_LAND - ROLL_DIVE);
          const lx = sx + TILE_SIZE / 2, ly = sy + TILE_SIZE - 8;
          const bx = fdx !== 0 ? -fdx : 0, by = fdx !== 0 ? 0 : -(fdy || 1);
          const px = -by, py = bx;
          ctx.strokeStyle = '#ffffff';
          ctx.lineCap = 'round';
          for (let k = -1; k <= 1; k++) {
            const off = k * 3.2;
            const len = (k === 0 ? 13 : 9) * (1 - r * 0.6);
            const x0 = lx + bx * 6 + px * off, y0 = ly + by * 6 + py * off;
            ctx.globalAlpha = pa * (k === 0 ? 0.55 : 0.35) * (1 - r);
            ctx.lineWidth = k === 0 ? 1.1 : 0.8;
            ctx.beginPath();
            ctx.moveTo(x0, y0);
            ctx.lineTo(x0 + bx * len, y0 + by * len);
            ctx.stroke();
          }
          ctx.lineCap = 'butt';
        }
        ctx.globalAlpha = pa * ROLL_BODY_ALPHA;
      }

      // Dynamic shadow source for player
      const playerQPreset = QUALITY_PRESETS[this.quality];
      if (playerQPreset.shadowDynamic) {
        const pwcx = player.position.x * TILE_SIZE + TILE_SIZE / 2;
        const pwcy = player.position.y * TILE_SIZE + TILE_SIZE / 2;
        this.sprites.setCurrentLightSource(this.computeNearestTorchLight(pwcx, pwcy));
      } else {
        this.sprites.setCurrentLightSource(null);
      }

      // Co-op aura rings — softer, slower rotation, single ring at a time fused per source
      const auraFrom = (player as PlayerState & { auraFrom?: string }).auraFrom ?? '';
      if (auraFrom.length > 0) {
        const fcx = sx + TILE_SIZE / 2;
        const fcy = sy + TILE_SIZE / 2 + 1;
        // Viewport cull — only draw if within view
        if (fcx >= -20 && fcx <= this.logicalWidth + 20 && fcy >= -20 && fcy <= this.logicalHeight + 20) {
          const baseR = TILE_SIZE * 0.55;
          ctx.save();
          // Walk the comma list in place: split() allocated an array per hero per frame.
          let ai = -1;
          for (let from = 0; from <= auraFrom.length;) {
            let to = auraFrom.indexOf(',', from);
            if (to < 0) to = auraFrom.length;
            const c = auraColorOf(auraFrom, from, to);
            from = to + 1;
            if (!c) continue;
            ai++;
            const phase = this.animFrame * 0.05 + ai * 1.5; // slower pulse
            const pulse = Math.sin(phase) * 0.08;
            const r = baseR + ai * 1.6 + pulse * 2;
            // Softer: alpha reduced 0.35→0.22 and no dash animation jitter
            ctx.globalAlpha = 0.22 + pulse * 0.08;
            ctx.strokeStyle = c;
            ctx.lineWidth = 1;
            ctx.setLineDash(AURA_DASH);
            ctx.lineDashOffset = -this.animFrame * 0.35; // slower
            ctx.beginPath();
            ctx.arc(fcx, fcy, r, 0, Math.PI * 2);
            ctx.stroke();
          }
          ctx.setLineDash(NO_DASH);
          ctx.restore();
        }
      }

      // Pose layer around the hero sprite, pivoting at the feet. Works on
      // whatever frame drawHero returns.
      // Level-up / revive halo behind the hero: one cached glow sprite, breathing.
      const haloK = heroAction === HERO_ACTION.revive ? decay01(sinceRevive, REVIVE_POSE_MS + 300)
        : decay01(sinceLevel, LEVEL_HALO_MS);
      if (haloK > 0) {
        const halo = glowSprite(sinceRevive < sinceLevel ? '#86efac' : '#fde047');
        if (halo) {
          const hr = TILE_SIZE * (1.1 + 0.25 * Math.sin(nowMs * 0.012) * motion);
          const op = ctx.globalCompositeOperation;
          const pa = ctx.globalAlpha;
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = pa * 0.55 * Math.min(1, haloK * 2.5);
          ctx.drawImage(halo, sx + TILE_SIZE / 2 - hr, sy + TILE_SIZE * 0.2 - hr * 1.2, hr * 2, hr * 2.2);
          ctx.globalCompositeOperation = op;
          ctx.globalAlpha = pa;
        }
      }
      // Walk trail bucket: cape, hair and hat tip trail further at speed and
      // lag behind for a moment when a run starts (baked frames, see HeroSprites).
      setHeroTrail(heroAction !== HERO_ACTION.walk ? TRAIL_WALK
        : nowMs - anim.moveAt < BURST_MS && !this.reducedMotion ? TRAIL_BURST
          : player.sprinting || player.speedBoosted ? TRAIL_FAST : TRAIL_WALK);

      // [hero-over-boss] A hero drawn over the painted boss gets a soft dark
      // pool behind it (the boss body dims round the figure) and a light rim:
      // same-palette paintings (Dorvan's orange, Karanmir's red-gold) swallowed
      // the chibi otherwise.
      let onBoss = false;
      if (part === 2 && this.bossRingN > 0) {
        const hx = sx + TILE_SIZE / 2;
        for (let k = 0; k < this.bossRingN; k++) {
          const rx = this.bossRingRect[k * 4], ry = this.bossRingRect[k * 4 + 1];
          const rw = this.bossRingRect[k * 4 + 2], rh = this.bossRingRect[k * 4 + 3];
          if (hx > rx + 2 && hx < rx + rw - 2 && sy + TILE_SIZE > ry + 4 && sy - GAME_HEAD_ROOM < ry + rh) { onBoss = true; break; }
        }
        if (onBoss) {
          const pool = this.heroPoolSprite();
          if (pool) {
            const pa = ctx.globalAlpha;
            ctx.globalAlpha = pa * (isLocal ? HERO_POOL_ALPHA : HERO_POOL_ALPHA * 0.7);
            const pw = HERO_POOL_W, ph = HERO_POOL_H;
            ctx.drawImage(pool, sx + TILE_SIZE / 2 - pw / 2, sy + TILE_SIZE * 0.35 - ph / 2 - GAME_HEAD_ROOM * 0.35, pw, ph);
            ctx.globalAlpha = pa;
          }
        }
      }
      // An ally standing on the local hero goes see-through, so yours stays readable.
      const fadeBase = ctx.globalAlpha;
      if (localAlive && localNow && !isLocal) {
        const dx = plrRenderX - localNow.x, dy = plrRenderY - localNow.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < ALLY_OVERLAP * ALLY_OVERLAP) ctx.globalAlpha = fadeBase * (0.42 + 0.58 * (Math.sqrt(d2) / ALLY_OVERLAP));
      }
      // [hero-size] The figure is always drawn scaled about its feet (with the pose squash on top).
      const applyPSquash = true;
      {
        const pcx = sx + TILE_SIZE / 2;
        const pcy = sy + TILE_SIZE;
        ctx.save();
        ctx.translate(pcx + offX, pcy + offY);
        if (rot !== 0) ctx.rotate(rot);
        ctx.scale(scX * HERO_GAME_SCALE, scY * HERO_GAME_SCALE);
        ctx.translate(-pcx, -pcy);
      }
      if (onBoss) {
        const pa = ctx.globalAlpha;
        ctx.globalAlpha = pa * (isLocal ? HERO_RIM_ALPHA : HERO_RIM_ALPHA * 0.6);
        this.sprites.drawHeroRim(ctx, sx, sy, player.class, facing, heroAction, heroPhase, this.animFrame, player.weapon);
        ctx.globalAlpha = pa;
      }

      setHeroSpin(heroDodging ? anim.spin : 0, heroDodging && heroPhase === DODGE_SPIN_PHASE
        ? ROLL_HOP_PX * Math.sin(Math.PI * ((nowMs - anim.dodgeAt) / DODGE_POSE_MS - ROLL_DIVE) / (ROLL_LAND - ROLL_DIVE)) * motion : 0);
      this.sprites.drawPlayer(
        ctx, sx, sy,
        player.class,
        facing,
        player.attacking,
        this.animFrame,
        false,
        player.abilityActive,
        player.shieldActive,
        player.poisoned,
        player.slowed,
        player.stunTicks,
        plrMoving,
        player.weapon,
        heroAction,
        heroPhase,
      );
      if (heroFlash > 0.01) {
        const pa = ctx.globalAlpha;
        ctx.globalAlpha = pa * heroFlash;
        this.sprites.drawHeroTinted(ctx, sx, sy, player.class, facing, heroAction, heroPhase, this.animFrame, player.weapon, 1);
        ctx.globalAlpha = pa;
      } else if (heroRed > 0.01) {
        const pa = ctx.globalAlpha;
        ctx.globalAlpha = pa * heroRed;
        this.sprites.drawHeroTinted(ctx, sx, sy, player.class, facing, heroAction, heroPhase, this.animFrame, player.weapon, 2);
        ctx.globalAlpha = pa;
      }
      // [roll-anim] I-frame shimmer: a warm-white wash breathing over the rolling body (time-based).
      if (heroDodging && !this.reducedMotion) {
        const pa = ctx.globalAlpha;
        ctx.globalAlpha = pa * ROLL_SHIMMER * (0.6 + 0.4 * Math.sin(nowMs * ROLL_SHIMMER_W));
        this.sprites.drawHeroTinted(ctx, sx, sy, player.class, facing, heroAction, heroPhase, this.animFrame, player.weapon, 1);
        ctx.globalAlpha = pa;
      }
      setHeroSpin(0);
      const sinceBlend = nowMs - anim.blendAt;
      if (sinceBlend < BLEND_MS && !heroDodging) {
        const pa = ctx.globalAlpha;
        ctx.globalAlpha = pa * 0.6 * (1 - sinceBlend / BLEND_MS);
        drawHero(ctx, sx, sy, player.class, facing, anim.blendAction as HeroAction, anim.blendPhase, player.weapon);
        ctx.globalAlpha = pa;
      }
      if (applyPSquash) ctx.restore();
      ctx.globalAlpha = fadeBase;

      if (heroDodging) {
        ctx.globalAlpha = 1;
        // Dust kicked up while the ball rolls (60 Hz clock: same amount at any refresh rate).
        if (heroPhase === DODGE_SPIN_PHASE && QUALITY_PRESETS[this.quality].particles && this.emit60 && this.animFrame % 2 === 0) {
          this.particles.emitFootstepDust(wx + TILE_SIZE / 2, wy + TILE_SIZE);
        }
      }

      // Shield shimmer particles for warrior ability
      if (player.abilityActive && player.class === 'warrior' && this.emit60) {
        this.particles.emitShieldShimmer(wx + TILE_SIZE / 2, wy + TILE_SIZE / 2);
      }

      // Healing wave for healer ability — [skill-fx] the same field in gold.
      if (player.abilityActive && player.class === 'healer') {
        drawAuraField(ctx, sx + TILE_SIZE / 2, sy + TILE_SIZE / 2 + 4, SKILL_GEO.healWaveRadius * TILE_SIZE, nowMs, '#fbbf24', '#fffbeb', '#fde68a');
      }

      // Speed boost trail particles
      if (player.speedBoosted && this.emit60) {
        this.particles.emitSpeedTrail(wx + TILE_SIZE / 2, wy + TILE_SIZE / 2);
      }

      if (player.id === localPlayerId) {
        this.localHeroWX = wx + TILE_SIZE / 2; // [aim]
        this.localHeroClass = player.class; // [hit-fx]
        this.localHeroWY = wy + TILE_SIZE / 2;
        const z = this.camera.zoom;
        this.dbgLocal.x = ((sx + TILE_SIZE / 2 - this.logicalWidth / 2) * z + this.logicalWidth / 2) / this.logicalWidth;
        this.dbgLocal.y = ((sy + 4 - this.logicalHeight / 2) * z + this.logicalHeight / 2) / this.logicalHeight;
      }
      if (this.tagCount < MAX_NAME_TAGS) {
        const k = this.tagCount++;
        this.tagX[k] = sx + TILE_SIZE / 2;
        this.tagY[k] = sy - GAME_HEAD_ROOM - 8;
        this.tagPlayer[k] = player;
        this.tagSlot[k] = i;
      }
      // [tag-body] Your figure, from just under your own pill to the feet: allies' pills give way to it.
      if (isLocal) this.worldText.guardBody(sx + 3, sy - GAME_HEAD_ROOM - 2, sx + TILE_SIZE - 3, sy + TILE_SIZE);
      // [camera-party] A full-HP ally needs no bar; in a party fight allies' mana bars go too
      // (a teammate's mana is not yours to act on): four heroes read as four figures, not a stack of bars.
      if (isLocal || player.hp < player.maxHp) {
        this.drawHealthBar(ctx, sx + 1, sy + TILE_SIZE + 1.5, TILE_SIZE - 2, player.hp, player.maxHp, player.id);
      }
      if (isLocal || this.allyQuiet < 0.5) {
        this.drawManaBar(ctx, sx + 2, sy + TILE_SIZE + 1.5 + WORLD_BAR.hpH + WORLD_BAR.gap, TILE_SIZE - 4, player.mana, player.maxMana);
      }

      if (isLocal) {
        this.byStairs = this.stairsInReach(state, player.position);
        if (this.byStairs) this.drawStairsPrompt(ctx, sx + TILE_SIZE / 2, sy - GAME_HEAD_ROOM - 24);
      }
    }
    setHeroSkin(0);
    setHeroTrail(TRAIL_WALK);
    if (part !== 1) this.drawNameTags(ctx, localPlayerId);
  }

  /**
   * Name tags after every hero, so no sprite covers one. Yours first; the text
   * pass (WorldText) lifts a tag that would overlap one already placed, so a
   * party standing in a knot reads as a short stack of names, not a smudge.
   */
  private drawNameTags(_ctx: CanvasRenderingContext2D, localPlayerId: string): void {
    for (let pass = 0; pass < 2; pass++) {
      for (let k = 0; k < this.tagCount; k++) {
        const p = this.tagPlayer[k];
        if (!p || (p.id === localPlayerId) !== (pass === 0)) continue;
        this.drawNameTag(this.tagX[k], this.tagY[k], p.name, p.id === localPlayerId, p.level, this.tagSlot[k]);
      }
    }
    for (let k = 0; k < this.tagCount; k++) this.tagPlayer[k] = null;
  }

  private tagCount = 0;
  /** [hero-over-boss] Soft dark ellipse sprite, baked once. */
  private heroPool: HTMLCanvasElement | null = null;
  private heroPoolSprite(): HTMLCanvasElement | null {
    if (this.heroPool) return this.heroPool;
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas');
    c.width = 64; c.height = 64;
    const g = c.getContext('2d');
    if (!g) return null;
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(8,6,14,1)');
    gr.addColorStop(0.45, 'rgba(8,6,14,0.75)');
    gr.addColorStop(1, 'rgba(8,6,14,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
    this.heroPool = c;
    return c;
  }
  /** [boss-pose] Progress of the most-armed ground danger this frame (0..1), last frame's, and when one went off. */
  private bossArm = 0;
  private bossArmPrev = 0;
  private bossDangerFireAt = -1e9;
  private bossSlamFxAt = -1e9;
  /** [hi-res] Monster bodies go to the overlay pass this frame (renderMonsters defers them). */
  private monsterOverlay = false;
  /** [hi-res] Deferred bodies: monster index, EntityArt record (-1 none), frame-space origin, flags (1 boss, 2 flash). */
  private bodyN = 0;
  private readonly bodyMon = new Int32Array(BODY_MAX);
  private readonly bodyArt = new Int32Array(BODY_MAX);
  private readonly bodySX = new Float32Array(BODY_MAX);
  private readonly bodySY = new Float32Array(BODY_MAX);
  private readonly bodyFlag = new Uint8Array(BODY_MAX);
  private readonly tagX = new Float32Array(MAX_NAME_TAGS);
  private readonly tagY = new Float32Array(MAX_NAME_TAGS);
  private readonly tagPlayer: (PlayerState | null)[] = new Array(MAX_NAME_TAGS).fill(null);
  private readonly tagSlot = new Uint8Array(MAX_NAME_TAGS);

  /** Queue one name pill (WorldText); the level rides along as a dim suffix. */
  private drawNameTag(x: number, y: number, name: string, isLocal: boolean, level?: number, slot = 0): void {
    // [camera-party] In a party fight teammates' pills shrink (WorldText keeps them at its
    // readable floor), fade and drop the level; yours stays as it is.
    const q = isLocal ? 0 : this.allyQuiet;
    this.worldText.push(
      TextKind.Tag, x, y, 4.2 - (4.2 - ALLY_TAG_QUIET_SIZE) * q, name,
      isLocal ? '#ffd9a0' : '#f1e7d0',
      isLocal ? 'rgba(148,163,184,0.28)' : PARTY_TAG_EDGE[slot % PARTY_TAG_EDGE.length],
      1 - (1 - ALLY_TAG_QUIET_ALPHA) * q,
      level && level > 1 && q < 0.5 ? this.levelTag(level) : '',
      // [tag-yield] 2: a quiet ally pill gives way instead of climbing onto the next hero.
      isLocal ? 1 : q >= 0.5 ? 2 : 0,
    );
  }
  /** [camera-party] 0..1, eased: teammates' tags and bars quiet down while a party fights. */
  private allyQuiet = 0;

  /**
   * [readable] Soft pill bars (were 1-2 px boxes with a hard black outline that
   * read as pixel noise under the chibi heroes): a dark translucent capsule, a
   * rounded fill with a light top sheen and a white flash on damage.
   */
  private drawHealthBar(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    width: number,
    hp: number,
    maxHp: number,
    entityId?: string,
  ): void {
    const B = WORLD_BAR;
    const h = B.hpH;
    const ratio = Math.max(0, Math.min(1, hp / maxHp));
    ctx.fillStyle = B.back;
    ctx.beginPath();
    ctx.roundRect(x - B.pad, y - B.pad, width + B.pad * 2, h + B.pad * 2, (h + B.pad * 2) / 2);
    ctx.fill();
    const fw = width * ratio;
    if (fw > 0.3) {
      const tier = ratio > 0.6 ? 0 : ratio > 0.4 ? 1 : ratio > 0.2 ? 2 : 3;
      ctx.fillStyle = B.hp[tier];
      ctx.beginPath();
      ctx.roundRect(x, y, Math.max(fw, h), h, h / 2);
      ctx.fill();
      ctx.globalAlpha = 0.45;
      ctx.fillStyle = B.hpHi[tier];
      ctx.beginPath();
      ctx.roundRect(x + 0.4, y + 0.25, Math.max(fw - 0.8, h * 0.6), h * 0.38, h * 0.19);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    if (entityId) {
      const prev = this.prevHp.get(entityId);
      if (prev !== undefined && prev > hp) {
        ctx.globalAlpha = 0.6;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.roundRect(x, y, width, h, h / 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }
  }

  /** Player mana: a slimmer sky-blue pill right under the health pill. */
  private drawManaBar(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    width: number,
    mana: number,
    maxMana: number,
  ): void {
    const B = WORLD_BAR;
    const h = B.manaH;
    ctx.fillStyle = B.back;
    ctx.beginPath();
    ctx.roundRect(x - B.pad, y - B.pad, width + B.pad * 2, h + B.pad * 2, (h + B.pad * 2) / 2);
    ctx.fill();
    const ratio = Math.max(0, Math.min(1, mana / maxMana));
    const fw = width * ratio;
    if (fw > 0.3) {
      ctx.fillStyle = B.mana;
      ctx.beginPath();
      ctx.roundRect(x, y, Math.max(fw, h), h, h / 2);
      ctx.fill();
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = B.manaHi;
      ctx.beginPath();
      ctx.roundRect(x + 0.4, y + 0.2, Math.max(fw - 0.8, h * 0.6), h * 0.4, h * 0.2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  private renderDamageNumbers(
    ctx: CanvasRenderingContext2D,
    camX: number,
    camY: number,
  ): void {
    // The words go to the crisp pass (WorldText); only the heal sparkle is drawn here.
    for (let i = 0; i < this.damageNumbers.length; i++) {
      const dn = this.damageNumbers[i];
      const age = dn.maxLife - dn.life;
      const progress = age / dn.maxLife;

      const isCrit = dn.kind === 'critical';
      const isLabel = dn.kind === 'label';
      // Pop: a size up for the first beat, and again when hits merge in.
      const pop = age < DMG_POP || dn.mergeBumpTimer > 0.6 ? 1 : 0;
      // A long merged chain grows on its own (5+ hits).
      const chain = !isLabel && dn.hits >= 5 && !isCrit ? 1 : 0;
      // [anim] The local player's numbers stand out; others are smaller and dimmer.
      // [dmg-read] Bigger own hits (6 → 7, crit 9 → 10.5), a stronger pop, and a wider gap to teammates' numbers.
      const prioK = isLabel ? 1 : dn.prio === 1 ? 1.12 : 0.74;
      // [hit-pop] The pop is a scale with overshoot (WorldText.setLastFx, after the size clamp), not a
      // one-glyph step: born at ~half size it springs past full and settles; a merge re-bumps it.
      const size = ((isCrit ? 10.5 : isLabel ? (dn.scale > 1 ? 7.5 : 5.6) : 7) + chain * 1.4) * prioK;
      let popK = 1;
      let burst = 0;
      if (!this.reducedMotion) {
        if (age < DMG_POP_IN) popK = numPop(age / DMG_POP_IN, isCrit ? DMG_POP_OVER_CRIT : isLabel ? DMG_POP_OVER * 0.6 : DMG_POP_OVER);
        if (dn.mergeBumpTimer > 0) popK *= 1 + Math.sin(dn.mergeBumpTimer * Math.PI) * DMG_MERGE_BUMP;
      } else if (pop) popK = 1.15;
      if (isCrit && age < DMG_BURST_S) burst = 1 - age / DMG_BURST_S;

      // Alpha: fade out in last 30%
      const alpha = (progress < 0.7 ? 1 : Math.max(0, 1 - (progress - 0.7) / 0.3)) * (isLabel || dn.prio === 1 ? 1 : 0.72);

      // Crit trembles for its first moments.
      const wobble = dn.shake > 0 && progress < 0.35 ? Math.sin(age * 90) * dn.shake : 0;
      const x = dn.x - camX + wobble;
      const y = dn.y - camY;
      // Small hit counter beside a merged chain: "x4".
      const hitTag = dn.hits >= 3 && !isLabel && progress < 0.8 ? HIT_TAGS[Math.min(HIT_TAGS.length - 1, dn.hits)] : '';

      if (isCrit) {
        this.worldText.push(TextKind.Crit, x, y, size, dn.text, age < DMG_POP ? '#ffffff' : dn.color, '#7c2d12', alpha, hitTag);
      } else {
        this.worldText.push(
          isLabel ? TextKind.Label : TextKind.Damage, x, y, size, dn.text,
          pop && !isLabel && dn.kind !== 'hurt' && dn.kind !== 'heal' ? '#ffffff' : dn.color, dn.kind === 'hurt' ? '#3b0707' : '#05060b', alpha, hitTag,
        );
      }
      this.worldText.setLastFx(popK, burst);

      // Heal: upward green sparkle
      if (dn.kind === 'heal' && progress < 0.3) {
        ctx.globalAlpha = alpha * 0.5;
        ctx.fillStyle = '#86efac';
        ctx.fillRect(x - 1, y - 7 - progress * 8, 2, 1);
      }
    }
    ctx.globalAlpha = 1;
  }

  private updateDamageNumbers(dt: number): void {
    // Swap-with-last removal pattern — O(1) per removal instead of O(n) splice
    let i = 0;
    while (i < this.damageNumbers.length) {
      const dn = this.damageNumbers[i];
      dn.life -= dt;
      if (dn.mergeBumpTimer > 0) {
        dn.mergeBumpTimer = Math.max(0, dn.mergeBumpTimer - dt * 5);
      }
      // Arc: thrown up and sideways, gravity bends it over, drag settles it.
      dn.x += dn.vx * dt;
      dn.y += dn.vy * dt;
      dn.vy += (dn.kind === 'label' ? DMG_GRAVITY * 0.4 : DMG_GRAVITY) * dt;
      if (dn.vy > 14) dn.vy = 14;
      dn.vx *= Math.max(0, 1 - dt * 3);
      if (dn.life <= 0) {
        // Swap with last element and pop (O(1))
        this.damageNumbers[i] = this.damageNumbers[this.damageNumbers.length - 1];
        this.damageNumbers.pop();
        this.dnPool.push(dn);
      } else {
        i++;
      }
    }
  }


  /** Radial light sprite in one colour, cached. Alpha falls off smoothly to nothing. */
  /**
   * [perf] Quarter-resolution world layer of the lava glow, rebuilt only when
   * the tiles change (a new floor, a door). Null on floors without lava.
   */
  private lavaLightLayer(state: GameState): HTMLCanvasElement | null {
    const tiles = state.dungeon.tiles;
    if (tiles === this.lavaLayerTiles) return this.lavaLayer;
    this.lavaLayerTiles = tiles;
    const k = LAVA_LIGHT_SCALE;
    const dw = state.dungeon.width, dh = state.dungeon.height;
    let any = false;
    for (let ty = 0; ty < dh && !any; ty++) {
      const row = tiles[ty];
      if (row) for (let tx = 0; tx < dw; tx++) if (row[tx] === 'lava') { any = true; break; }
    }
    if (!any) { this.lavaLayer = null; return null; }
    const cw = Math.ceil(dw * TILE_SIZE * k), ch = Math.ceil(dh * TILE_SIZE * k);
    let c = this.lavaLayerCanvas;
    if (!c) { c = document.createElement('canvas'); this.lavaLayerCanvas = c; }
    if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch; }
    const g = c.getContext('2d');
    if (!g) { this.lavaLayer = null; return null; }
    g.globalCompositeOperation = 'copy';
    g.fillStyle = 'rgba(0,0,0,0)';
    g.fillRect(0, 0, cw, ch);
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = LAVA_LIGHT_BAKE_ALPHA;
    const sprite = this.getLightSprite('#ff6a2c');
    const r = 34 * k;
    for (let ty = 0; ty < dh; ty++) {
      const row = tiles[ty];
      if (!row) continue;
      for (let tx = 0; tx < dw; tx++) {
        if (row[tx] !== 'lava' || ((tx + ty) & 1) !== 0) continue; // every other tile is plenty
        g.drawImage(sprite, (tx * TILE_SIZE + 8) * k - r, (ty * TILE_SIZE + 8) * k - r, r * 2, r * 2);
      }
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    this.lavaLayer = c;
    return c;
  }
  private lavaLayerTiles: TileType[][] | null = null;
  private lavaLayer: HTMLCanvasElement | null = null;
  private lavaLayerCanvas: HTMLCanvasElement | null = null;

  private getLightSprite(color: string): HTMLCanvasElement {
    let c = this.lightSprites.get(color);
    if (c) return c;
    const size = 128;
    c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const g = c.getContext('2d');
    if (g) {
      const v = parseInt(color.slice(1), 16);
      const rgb = `${(v >> 16) & 0xff},${(v >> 8) & 0xff},${v & 0xff}`;
      const gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
      gr.addColorStop(0, `rgba(${rgb},1)`);
      gr.addColorStop(0.25, `rgba(${rgb},0.78)`);
      gr.addColorStop(0.5, `rgba(${rgb},0.42)`);
      gr.addColorStop(0.75, `rgba(${rgb},0.14)`);
      gr.addColorStop(1, `rgba(${rgb},0)`);
      g.fillStyle = gr;
      g.fillRect(0, 0, size, size);
    }
    this.lightSprites.set(color, c);
    return c;
  }

  /**
   * Ambient darkness with lights added in, multiplied over the finished world.
   *
   * Before this the whole floor sat at full brightness and torches only added a
   * faint orange film, so nothing in a room was ever brighter or darker than
   * anything else. Now the base level is the floor's ambient, and every torch,
   * hero, spell and pickup is a real pool of light.
   */
  private renderLightMap(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    players: PlayerState[],
    monsters: MonsterState[],
    projectiles: ProjectileState[],
    loot: LootState[],
    camX: number,
    camY: number,
    darkness: boolean,
    bossPhase: boolean,
  ): void {
    // [camera-party] The map covers the view at the lowest zoom on each axis.
    const mx = Math.max(LIGHT_MARGIN, Math.ceil((this.logicalWidth * (1 / LIGHT_MIN_ZOOM - 1)) / 2) + 8);
    const my = Math.max(LIGHT_MARGIN, Math.ceil((this.logicalHeight * (1 / LIGHT_MIN_ZOOM - 1)) / 2) + 8);
    this.lightMX = mx;
    this.lightMY = my;
    const w = this.logicalWidth + mx * 2;
    const h = this.logicalHeight + my * 2;
    // [perf] The 1× frame (low tier) takes the map at half resolution: it is
    // all soft pools, magnified with bilinear filtering anyway, and a quarter
    // of the pixels to fill and blend on the weakest devices.
    const ls = this.renderScale >= 2 ? 1 : LIGHT_LOW_SCALE;
    const bw = Math.ceil(w * ls), bh = Math.ceil(h * ls);
    if (!this.lightCanvas || this.lightCanvas.width !== bw || this.lightCanvas.height !== bh) {
      this.lightCanvas = document.createElement('canvas');
      this.lightCanvas.width = bw;
      this.lightCanvas.height = bh;
      this.lightCtx = this.lightCanvas.getContext('2d');
    }
    const l = this.lightCtx;
    if (!l) return;
    l.setTransform(ls, 0, 0, ls, 0, 0);

    l.globalCompositeOperation = 'source-over';
    l.globalAlpha = 1;
    l.fillStyle = darkness ? AMBIENT_DARKNESS : (AMBIENT_BY_ACT[actOfFloor(state.dungeon.currentFloor)] ?? AMBIENT_BY_ACT[0]);
    l.fillRect(0, 0, w, h);
    // Per-act split tone, screen-anchored (see Lighting.gradeLightMap).
    if (QUALITY_PRESETS[this.quality].colorGrade) {
      gradeLightMap(l, actOfFloor(state.dungeon.currentFloor), bossPhase, mx, my, this.logicalWidth, this.logicalHeight);
    }
    l.globalCompositeOperation = 'lighter';

    const ox = mx - camX;
    const oy = my - camY;
    const theme = this.sprites.getTheme();

    // Torches: a warm pool with a hot core, flickering on smooth time (the
    // old 8 fps animFrame lookup stepped visibly) and wobbling a pixel, the
    // way a real flame moves its light.
    const torchSprite = this.getLightSprite(theme.light);
    const coreSprite = softLight('#ffd9a0');
    const flick = QUALITY_PRESETS[this.quality].torchFlicker;
    for (let i = 0; i < this.torchPositions.length; i++) {
      const tp = this.torchPositions[i];
      // [perf] Only torches whose pool can reach the light map (it covered every torch on the floor).
      const tsx = tp.x + ox, tsy = tp.y + 8 + oy;
      if (tsx < -80 || tsy < -80 || tsx > w + 80 || tsy > h + 80) continue;
      const seed = tp.tx * 7 + tp.ty * 13;
      const noise = flick ? flicker(this.worldTime, seed) : 0;
      const r = 66 * (1 + noise * 0.07);
      const jx = noise * 0.9;
      const jy = flick ? flicker(this.worldTime * 0.8, seed + 5) * 0.7 : 0;
      l.globalAlpha = 0.86 + noise * 0.1;
      l.drawImage(torchSprite, tp.x + ox + jx - r, tp.y + 8 + oy + jy - r, r * 2, r * 2);
      if (coreSprite) {
        const rc = 22 * (1 + noise * 0.1);
        l.globalAlpha = 0.5 + noise * 0.12;
        l.drawImage(coreSprite, tp.x + ox + jx - rc, tp.y + 4 + oy - rc, rc * 2, rc * 2);
      }
    }

    // Candles, crystals, mushrooms, braziers, lava rocks; stairs, chests, seals.
    addDecorLights(
      l, this.decor, this.features, ox, oy,
      camX - mx, camY - my, camX + w - mx, camY + h - my,
      this.worldTime, bossPhase,
    );

    // Heroes carry their own light
    const heroSprite = this.getLightSprite('#ffe9cf');
    for (let i = 0; i < players.length; i++) {
      const p = players[i];
      if (!p.alive) continue;
      const r = darkness ? HERO_LIGHT_R_DARK : HERO_LIGHT_R;
      l.globalAlpha = 0.84;
      l.drawImage(heroSprite, p.position.x * TILE_SIZE + 8 + ox - r, p.position.y * TILE_SIZE + 8 + oy - r, r * 2, r * 2);
    }

    // Spells and arrows light what they fly past
    for (let i = 0; i < projectiles.length; i++) {
      const pr = projectiles[i];
      const col = PROJECTILE_LIGHT[pr.type];
      if (!col) continue;
      l.globalAlpha = 0.7;
      l.drawImage(this.getLightSprite(col), pr.position.x * TILE_SIZE + 8 + ox - 26, pr.position.y * TILE_SIZE + 8 + oy - 26, 52, 52);
    }

    // Pickups glint
    const lootSprite = this.getLightSprite('#ffd98a');
    l.globalAlpha = 0.4;
    for (let i = 0; i < loot.length; i++) {
      const lt = loot[i];
      l.drawImage(lootSprite, lt.position.x * TILE_SIZE + 8 + ox - 16, lt.position.y * TILE_SIZE + 8 + oy - 16, 32, 32);
    }

    // Bosses and elites smoulder in their own colour
    for (let i = 0; i < monsters.length; i++) {
      const m = monsters[i];
      if (!m.alive) continue;
      const isBoss = m.type.startsWith('boss_');
      if (!isBoss && !m.eliteAffix) continue;
      const r = isBoss ? 70 : 30;
      l.globalAlpha = isBoss ? 0.6 : 0.45;
      l.drawImage(this.getLightSprite(MONSTER_STATS[m.type].color), m.position.x * TILE_SIZE + 8 + ox - r, m.position.y * TILE_SIZE + 8 + oy - r, r * 2, r * 2);
    }

    // Lava tiles glow from below.
    // Lava throws a deep orange-red glow that breathes slowly. Stairs and
    // chests are lit by Features (above).
    // [perf] Baked once per tile set into a quarter-resolution world layer (the
    // glow is very soft) and copied with one draw: on lava floors this was
    // ~150 additive 68 px blits a frame.
    const lavaLayer = this.lavaLightLayer(state);
    if (lavaLayer) {
      const lavaBreath = 0.5 + Math.sin(this.worldTime * 1.1) * 0.06;
      const k = LAVA_LIGHT_SCALE;
      // Source rect clamped to the layer (Safari draws nothing for one that overhangs).
      const sx0 = (camX - mx) * k, sy0 = (camY - my) * k;
      const sx1 = sx0 + w * k, sy1 = sy0 + h * k;
      const lw = lavaLayer.width, lh = lavaLayer.height;
      const cx0 = sx0 < 0 ? 0 : sx0, cy0 = sy0 < 0 ? 0 : sy0;
      const cx1 = sx1 > lw ? lw : sx1, cy1 = sy1 > lh ? lh : sy1;
      if (cx1 - cx0 > 0.5 && cy1 - cy0 > 0.5) {
        l.globalAlpha = Math.min(1, lavaBreath / LAVA_LIGHT_BAKE_ALPHA);
        l.drawImage(lavaLayer, cx0, cy0, cx1 - cx0, cy1 - cy0, (cx0 - sx0) / k, (cy0 - sy0) / k, (cx1 - cx0) / k, (cy1 - cy0) / k);
      }
    }

    l.globalAlpha = 1;
    // [world-visual] The map is one cell per logical px; with smoothing off the
    // backing-density frame showed every cell as a 2-3 px block, so pools and
    // the fog edge read as staircases. Bilinear makes the falloff continuous.
    const prevSmooth = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = true;
    // [perf] Dense frames: the map is magnified once into a frame-sized buffer
    // and both blends are 1:1 copies. Two magnifying blends were the costliest
    // draws of the high tier on a CPU canvas (~8 ms a frame at 3×).
    if (this.renderScale >= LIGHT_PREBLIT_MIN_SCALE && this.blitLightFull(ctx)) {
      ctx.imageSmoothingEnabled = prevSmooth;
      return;
    }
    ctx.globalCompositeOperation = 'multiply';
    ctx.drawImage(this.lightCanvas, -mx, -my, w, h);
    // Multiply can only dim. A soft-light pass of the same map lifts what the
    // lights touch above the tile's own colour and warms it.
    // (Skipped on the low tier: soft-light is the costliest blend mode there is.)
    if (QUALITY_PRESETS[this.quality].lightSoft) {
      ctx.globalCompositeOperation = 'soft-light';
      ctx.globalAlpha = 0.5;
      ctx.drawImage(this.lightCanvas, -mx, -my, w, h);
      ctx.globalAlpha = 1;
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.imageSmoothingEnabled = prevSmooth;
  }

  /** [perf] Frame-sized copy of the light map (dense tiers), see blitLightFull. */
  private lightFull: HTMLCanvasElement | null = null;
  private lightFullCtx: CanvasRenderingContext2D | null = null;

  /**
   * [perf] Multiply + soft-light of the light map through a frame-sized buffer:
   * one magnifying copy, then two unscaled blends in device space. Same
   * picture as drawing the small map twice under the world transform.
   */
  private blitLightFull(ctx: CanvasRenderingContext2D): boolean {
    const light = this.lightCanvas;
    if (!light) return false;
    const fw = this.offscreen.width, fh = this.offscreen.height;
    if (!this.lightFull || this.lightFull.width !== fw || this.lightFull.height !== fh) {
      if (!this.lightFull) this.lightFull = document.createElement('canvas');
      this.lightFull.width = fw;
      this.lightFull.height = fh;
      this.lightFullCtx = this.lightFull.getContext('2d');
    }
    const lf = this.lightFull;
    const g = this.lightFullCtx;
    if (!g) return false;
    // The world transform (see render): scale(rs) · zoom about the frame's centre.
    const rs = this.renderScale, z = this.camera.zoom;
    const hw = this.logicalWidth / 2, hh = this.logicalHeight / 2;
    g.globalCompositeOperation = 'copy';
    g.imageSmoothingEnabled = true;
    const lw = this.logicalWidth + this.lightMX * 2, lh = this.logicalHeight + this.lightMY * 2;
    g.drawImage(light, rs * (hw + (-this.lightMX - hw) * z), rs * (hh + (-this.lightMY - hh) * z), lw * rs * z, lh * rs * z);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.globalCompositeOperation = 'multiply';
    ctx.drawImage(lf, 0, 0);
    if (QUALITY_PRESETS[this.quality].lightSoft) {
      ctx.globalCompositeOperation = 'soft-light';
      ctx.globalAlpha = 0.5;
      ctx.drawImage(lf, 0, 0);
    }
    ctx.restore();
    return true;
  }

  /**
   * Recursive shadowcasting over one octant. Marks every tile the viewer at
   * (cx, cy) can actually see as visible; walls stop sight but are themselves
   * revealed, so a room's edges show while the next room stays hidden.
   */
  private castSight(
    tiles: TileType[][], dw: number, dh: number,
    cx: number, cy: number, row: number, start: number, end: number, radius: number,
    xx: number, xy: number, yx: number, yy: number,
  ): void {
    if (start < end) return;
    const r2 = radius * radius;
    let newStart = 0;
    for (let j = row; j <= radius; j++) {
      let dx = -j - 1;
      const dy = -j;
      let blocked = false;
      while (dx <= 0) {
        dx++;
        const X = cx + dx * xx + dy * xy;
        const Y = cy + dx * yx + dy * yy;
        const lSlope = (dx - 0.5) / (dy + 0.5);
        const rSlope = (dx + 0.5) / (dy - 0.5);
        if (start < rSlope) continue;
        if (end > lSlope) break;
        const inside = X >= 0 && Y >= 0 && X < dw && Y < dh;
        if (inside && dx * dx + dy * dy <= r2) this.fogGrid[Y][X] = 2;
        const t = inside ? tiles[Y][X] : 'void';
        const opaque = t === 'wall' || t === 'void';
        if (blocked) {
          if (opaque) { newStart = rSlope; continue; }
          blocked = false;
          start = newStart;
        } else if (opaque && j < radius) {
          blocked = true;
          this.castSight(tiles, dw, dh, cx, cy, j + 1, start, lSlope, radius, xx, xy, yx, yy);
          newStart = rSlope;
        }
      }
      if (blocked) break;
    }
  }

  private updateFog(state: GameState, localPlayerId: string, playersArr: PlayerState[]): void {
    const dw = state.dungeon.width;
    const dh = state.dungeon.height;

    if (this.fogGrid.length !== dh || !this.fogGrid[0] || this.fogGrid[0].length !== dw) {
      this.fogGrid = [];
      for (let y = 0; y < dh; y++) {
        this.fogGrid[y] = new Array<FogState>(dw).fill(0);
      }
      this.fogCacheDirty = true;
    }

    // [perf] Fog is recast only when something it depends on changed: a hero
    // stepped onto another tile, the vision radius or the tiles (door) changed.
    // It used to reset the whole grid and shadowcast every hero every frame.
    let fogHash = Math.round(this.currentVisionRadius * 100) | 0;
    for (let i = 0; i < playersArr.length; i++) {
      const p = playersArr[i];
      if (!p.alive) continue;
      fogHash = (Math.imul(fogHash, 1000003) ^ (Math.floor(p.position.x) * 4099 + Math.floor(p.position.y) + i * 7919 * 4099)) | 0;
    }
    if (!this.fogCacheDirty && fogHash === this._fogHash && state.dungeon.tiles === this.fogTilesRef) return;
    this._fogHash = fogHash;
    this.fogTilesRef = state.dungeon.tiles;
    this.fogCacheDirty = false;
    this.fogVersion++;

    // Reset all visible to explored
    for (let y = 0; y < dh; y++) {
      for (let x = 0; x < dw; x++) {
        if (this.fogGrid[y][x] === 2) {
          this.fogGrid[y][x] = 1;
        }
      }
    }

    // [perf] A hero standing where an earlier hero's room fill already reached gets the same fill:
    // skip it (Kuşatma: four heroes in one arena filled it four times per recast).
    this.roomFillRecast = this.roomFillGen;
    // Reveal around players
    for (let i = 0; i < playersArr.length; i++) {
      const p = playersArr[i];
      if (!p.alive) continue;
      const px = Math.floor(p.position.x);
      const py = Math.floor(p.position.y);

      const vr = this.currentVisionRadius;
      if (px < 0 || py < 0 || px >= dw || py >= dh) continue;
      this.fogGrid[py][px] = 2;
      const tiles = state.dungeon.tiles;
      for (let o = 0; o < 8; o++) {
        this.castSight(tiles, dw, dh, px, py, 1, 1, 0, vr, SIGHT_OCTANTS[o][0], SIGHT_OCTANTS[o][1], SIGHT_OCTANTS[o][2], SIGHT_OCTANTS[o][3]);
      }
      // [room-light] Under the Karanlık modifier the short sight is the point.
      if (vr >= VISION_RADIUS) this.lightRoomAt(state, px, py);
    }
  }

  /**
   * [room-light] The room a hero stands in is lit whole: a flood fill from the
   * hero's tile over walkable tiles inside the room's box (+1 for its walls).
   * Walls are lit but stop the fill, so a secret room behind one and the next
   * room past a door stay dark. Before this, the far side of a big room sat
   * under the explored veil (or opaque) beyond the 11-tile sight, and monsters
   * there were drawn under fog in the middle of a fight. Runs only when the fog
   * is recast; fixed scratch, no allocation once sized.
   */
  private lightRoomAt(state: GameState, px: number, py: number): void {
    const rooms = state.dungeon.rooms;
    let room: DungeonRoom | null = null;
    for (let i = 0; i < rooms.length; i++) {
      const r = rooms[i];
      if (px >= r.x && py >= r.y && px < r.x + r.width && py < r.y + r.height) { room = r; break; }
    }
    if (!room) return;
    const dw = state.dungeon.width, dh = state.dungeon.height;
    const tiles = state.dungeon.tiles;
    const n = dw * dh;
    if (this.roomFillQueue.length < n) { this.roomFillQueue = new Int32Array(n); this.roomFillMark = new Uint32Array(n); }
    const q = this.roomFillQueue, mark = this.roomFillMark;
    if (mark[py * dw + px] > this.roomFillRecast) return;
    const gen = ++this.roomFillGen;
    const x0 = Math.max(0, room.x - 1), y0 = Math.max(0, room.y - 1);
    const x1 = Math.min(dw - 1, room.x + room.width), y1 = Math.min(dh - 1, room.y + room.height);
    let head = 0, tail = 0;
    q[tail++] = py * dw + px;
    mark[py * dw + px] = gen;
    while (head < tail) {
      const i = q[head++];
      const x = i % dw, y = (i - x) / dw;
      this.fogGrid[y][x] = 2;
      const t = tiles[y][x];
      if (t === 'wall' || t === 'void') {
        // [room-light] One more ring of rock behind the room's wall: the soft fog
        // blur spreads a tile, and it was laying the dark beyond across the wall
        // itself (a one-tile wall read as a flat murky strip). Rock only, so a
        // secret room or the corridor past the wall stays dark.
        for (let d = 0; d < 8; d++) {
          const nx = x + ROOM_FILL_DX[d], ny = y + ROOM_FILL_DY[d];
          if (nx < 0 || ny < 0 || nx >= dw || ny >= dh) continue;
          const tt = tiles[ny][nx];
          if (tt === 'wall' || tt === 'void') this.fogGrid[ny][nx] = 2;
        }
        continue;
      }
      for (let d = 0; d < 8; d++) {
        const nx = x + ROOM_FILL_DX[d], ny = y + ROOM_FILL_DY[d];
        if (nx < x0 || ny < y0 || nx > x1 || ny > y1) continue;
        const j = ny * dw + nx;
        if (mark[j] === gen) continue;
        mark[j] = gen;
        // Diagonal steps only reveal walls (corners), never walk past them.
        if (d >= 4) { const tt = tiles[ny][nx]; if (tt !== 'wall' && tt !== 'void') { mark[j] = 0; continue; } }
        q[tail++] = j;
      }
    }
  }

  private renderFog(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    camX: number,
    camY: number,
    startX: number,
    startY: number,
    endX: number,
    endY: number,
    localPlayerId: string,
    playersArr: PlayerState[],
  ): void {
    const isSimple = QUALITY_PRESETS[this.quality].fogSimple;
    const fogAct = actOfFloor(state.dungeon.currentFloor);
    if (fogAct !== this.fogAct) { this.fogAct = fogAct; this.fogSoftKey = ''; }

    // On medium/high, fog is rasterised one pixel per tile and scaled up with
    // interpolation, which feathers the boundary for free. The batched-fillRect
    // path below stays for `low`, where the extra buffer is not worth it.
    // [world-visual] Every tier takes the soft field now: it is a tiny buffer
    // and a single stretched blit, and the low tier's hard 16 px fog blocks
    // were the most visible eyesore there. Only the vision falloff stays off.
    this.renderFogSoft(ctx, state.dungeon.tiles, camX, camY, startX, startY, endX, endY);
    if (!isSimple) this.renderFogGradientEdges(ctx, state, camX, camY, startX, startY, endX, endY, playersArr);
  }

  /**
   * Fog with soft edges.
   *
   * Fog used to be drawn as opaque 16px fillRects, so the boundary between
   * explored and unexplored space was a hard rectangular staircase — very visible
   * as black blocks along room edges. Here the fog field is rasterised at one
   * pixel per tile into a tiny buffer, then blitted up to full size with
   * imageSmoothingEnabled on: the browser's bilinear filter turns the step
   * function into a gradient. The buffer is a few hundred pixels, so this is
   * cheaper than the per-row batching it replaces.
   */
  private renderFogSoft(
    ctx: CanvasRenderingContext2D,
    tiles: TileType[][],
    camX: number,
    camY: number,
    startX: number,
    startY: number,
    endX: number,
    endY: number,
  ): void {
    // One-tile margin so the gradient has somewhere to ramp at screen edges.
    const x0 = startX - 1;
    const y0 = startY - 1;
    const w = (endX - startX) + 3;
    const h = (endY - startY) + 3;
    if (w <= 0 || h <= 0) return;

    if (!this.fogBuffer || this.fogBufferW !== w || this.fogBufferH !== h) {
      this.fogBuffer = document.createElement('canvas');
      this.fogBuffer.width = w;
      this.fogBuffer.height = h;
      this.fogBufferCtx = this.fogBuffer.getContext('2d');
      this.fogBufferImage = this.fogBufferCtx?.createImageData(w, h) ?? null;
      this.fogBufferW = w;
      this.fogBufferH = h;
    }
    const bufCtx = this.fogBufferCtx;
    const img = this.fogBufferImage;
    if (!bufCtx || !img) return;
    // [perf] The field depends only on the tile window and the fog grid: when
    // neither changed, the blurred buffer from last frame is blitted as is.
    const key = this.fogSoftKeyOf(x0, y0, w, h);
    const fresh = key !== this.fogSoftKey || this.fogSoftVersion !== this.fogVersion || this.fogEasing;
    this.fogSoftKey = key;
    this.fogSoftVersion = this.fogVersion;

    const data = img.data;
    // [smooth] Fog eases per tile (fogA, alpha 0-255) instead of popping when a
    // hero steps onto the next tile: newly seen ground clears in ~0.15 s, ground
    // left behind dims in ~0.35 s. While any tile in the window is still easing
    // the buffer is rebuilt every frame (a few hundred texels and four blits).
    const dw = tiles[0]?.length ?? 0;
    const dhh = tiles.length;
    if (!this.fogA || this.fogAW !== dw || this.fogAH !== dhh) {
      this.fogA = new Float32Array(dw * dhh).fill(255);
      this.fogAW = dw; this.fogAH = dhh;
    }
    const fa = this.fogA;
    const upK = Math.min(1, this.fogDt * 1000 / FOG_COVER_MS) * 255;
    const downK = Math.min(1, this.fogDt * 1000 / FOG_REVEAL_MS) * 255;
    if (fresh || this.fogEasing) {
    let easing = false;
    let i = 0;
    const fogC = FOG_BY_ACT[this.fogAct] ?? FOG_BY_ACT[0];
    for (let ty = y0; ty < y0 + h; ty++) {
      const fogRow = this.fogGrid[ty];
      for (let tx = x0; tx < x0 + w; tx++) {
        // Off-map reads as unexplored so the edge ramps to black rather than
        // popping to transparent.
        const fog = fogRow ? (fogRow[tx] ?? 0) : 0;
        // [world-visual] Unexplored is not pitch black: an opaque field with a
        // faint ambient — walls a touch lighter than floor — so the map's
        // silhouette barely shows. Opaque: nothing standing there shows through.
        let r = fogC[6], g = fogC[7], b = fogC[8];
        if (fog === 0 && fogRow) {
          const t = tiles[ty]?.[tx];
          if (t === 'wall') { r = fogC[0]; g = fogC[1]; b = fogC[2]; } else if (t !== undefined && t !== 'void') { r = fogC[3]; g = fogC[4]; b = fogC[5]; }
        }
        data[i] = r;
        data[i + 1] = g;
        data[i + 2] = b;
        const want = fog === 0 ? 255 : fog === 1 ? FOG_SEEN_ALPHA : 0;
        let a = want;
        if (fogRow && tx >= 0 && tx < dw) {
          const k = ty * dw + tx;
          a = fa[k];
          if (a < want) { a += upK; if (a > want) a = want; } else if (a > want) { a -= downK; if (a < want) a = want; }
          fa[k] = a;
          if (a !== want) easing = true;
        }
        data[i + 3] = a;
        i += 4;
      }
    }
    bufCtx.putImageData(img, 0, 0);
    this.fogEasing = easing;
    }

    // [world-visual] A buffer pixel stretched to w*TILE_SIZE already lands its
    // centre on its tile's centre; the half-tile offset that used to be added
    // here pushed the whole fog field half a tile right and down (it crept over
    // the lit side of a room and leaked on the other).
    const dx = x0 * TILE_SIZE - camX;
    const dy = y0 * TILE_SIZE - camY;

    // A single bilinear stretch from one texel per tile is a tent: straight
    // ramps with creases at every tile, which read as soft-edged blocks. Upsample
    // to 4 px per tile, box-blur that twice (accumulation by offset copies,
    // a few hundred pixels each), then stretch: the edge becomes a smooth,
    // roughly Gaussian falloff over about a tile.
    const mw = w * 4, mh = h * 4;
    if (!this.fogMidA || this.fogMidA.width !== mw || this.fogMidA.height !== mh) {
      this.fogMidA = document.createElement('canvas');
      this.fogMidA.width = mw; this.fogMidA.height = mh;
      this.fogMidACtx = this.fogMidA.getContext('2d');
      this.fogMidB = document.createElement('canvas');
      this.fogMidB.width = mw; this.fogMidB.height = mh;
      this.fogMidBCtx = this.fogMidB.getContext('2d');
    }
    const ma = this.fogMidACtx, mb = this.fogMidBCtx;
    const prevSmoothing = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = true;
    if (ma && mb && this.fogMidA && this.fogMidB) {
      if (fresh) {
      ma.imageSmoothingEnabled = true;
      mb.imageSmoothingEnabled = true;
      ma.globalCompositeOperation = 'copy';
      ma.globalAlpha = 1;
      ma.drawImage(this.fogBuffer, 0, 0, mw, mh);
      // Horizontal then vertical 3-tap box (offset ±FOG_BLUR_TAP px, 4 = one tile).
      mb.globalCompositeOperation = 'copy'; mb.globalAlpha = 1;
      mb.drawImage(this.fogMidA, -FOG_BLUR_TAP, 0);
      mb.globalCompositeOperation = 'source-over';
      mb.globalAlpha = 1 / 2; mb.drawImage(this.fogMidA, FOG_BLUR_TAP, 0);
      mb.globalAlpha = 1 / 3; mb.drawImage(this.fogMidA, 0, 0);
      ma.globalCompositeOperation = 'copy'; ma.globalAlpha = 1;
      ma.drawImage(this.fogMidB, 0, -FOG_BLUR_TAP);
      ma.globalCompositeOperation = 'source-over';
      ma.globalAlpha = 1 / 2; ma.drawImage(this.fogMidB, 0, FOG_BLUR_TAP);
      ma.globalAlpha = 1 / 3; ma.drawImage(this.fogMidB, 0, 0);
      ma.globalAlpha = 1;
      }
      ctx.drawImage(this.fogMidA, dx, dy, w * TILE_SIZE, h * TILE_SIZE);
    } else {
      ctx.drawImage(this.fogBuffer, dx, dy, w * TILE_SIZE, h * TILE_SIZE);
    }
    ctx.imageSmoothingEnabled = prevSmoothing;
  }

  /** Cache key of the soft fog window (numbers packed; a short string, only compared). */
  private fogSoftKeyOf(x0: number, y0: number, w: number, h: number): string {
    // Packed into one number then stringified only when it changes.
    const n = ((x0 + 512) * 1024 + (y0 + 512)) * 4096 + w * 64 + h;
    if (n === this.fogSoftKeyNum) return this.fogSoftKey;
    this.fogSoftKeyNum = n;
    return String(n);
  }
  private fogSoftKeyNum = -1;

  /** Render soft gradient edges at the boundary of visible/explored fog tiles */
  private renderFogGradientEdges(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    camX: number,
    camY: number,
    startX: number,
    startY: number,
    endX: number,
    endY: number,
    playersArr: PlayerState[],
  ): void {
    // For each visible tile bordering non-visible, draw soft gradient overlay
    // Check only 4 cardinal neighbors (fast path) + batch consecutive border tiles per row
    const dw = state.dungeon.width;
    const dh = state.dungeon.height;
    ctx.globalAlpha = 0.03;
    ctx.fillStyle = '#0a0c1a';
    for (let ty = startY; ty < endY; ty++) {
      const fogRow = this.fogGrid[ty];
      if (!fogRow) continue;
      const rowAbove = ty > 0 ? this.fogGrid[ty - 1] : null;
      const rowBelow = ty < dh - 1 ? this.fogGrid[ty + 1] : null;

      let batchStart = -1;
      for (let tx = startX; tx <= endX; tx++) {
        let isBorder = false;
        if (tx < endX && fogRow[tx] === 2) {
          // Cardinal neighbor check only (4 instead of 8 — negligible visual difference)
          if (tx <= 0 || tx >= dw - 1 || ty <= 0 || ty >= dh - 1) {
            isBorder = true;
          } else if (
            fogRow[tx - 1] !== 2 || fogRow[tx + 1] !== 2 ||
            (rowAbove && rowAbove[tx] !== 2) ||
            (rowBelow && rowBelow[tx] !== 2)
          ) {
            isBorder = true;
          }
        }
        if (isBorder) {
          if (batchStart < 0) batchStart = tx;
        } else if (batchStart >= 0) {
          // Flush batch
          const sx = batchStart * TILE_SIZE - camX;
          const sy2 = ty * TILE_SIZE - camY;
          ctx.fillRect(sx, sy2, (tx - batchStart) * TILE_SIZE, TILE_SIZE);
          batchStart = -1;
        }
      }
    }
    ctx.globalAlpha = 1;

    // Radial gradient overlay centered on each player for smooth vision falloff
    // Use pre-rendered canvas instead of createRadialGradient per player per frame
    const visionPx = this.currentVisionRadius * TILE_SIZE;
    const extendedVision = visionPx * 1.2;
    const falloffSize = Math.ceil(extendedVision * 2);

    // Rebuild vision falloff canvas if radius changed
    // [world-visual] Baked at the frame's backing density, so each player's
    // copy is a 1:1 blit. At logical size it was magnified 2-3× per player,
    // and with the frame's smoothing on that was several near-full-screen
    // bilinear upscales a frame (the bulk of the post-pass regression).
    const vrs = this.renderScale;
    if (!this.visionFalloffCanvas || this.visionFalloffRadius !== falloffSize * vrs) {
      this.visionFalloffRadius = falloffSize * vrs;
      this.visionFalloffCanvas = document.createElement('canvas');
      this.visionFalloffCanvas.width = falloffSize * vrs;
      this.visionFalloffCanvas.height = falloffSize * vrs;
      const vCtx = this.visionFalloffCanvas.getContext('2d');
      if (vCtx) {
        vCtx.scale(vrs, vrs);
        const cx = falloffSize / 2;
        const cy = falloffSize / 2;
        const grad = vCtx.createRadialGradient(cx, cy, visionPx * 0.6, cx, cy, extendedVision);
        grad.addColorStop(0, 'rgba(0,0,0,0)');
        grad.addColorStop(0.7, 'rgba(0,0,0,0)');
        grad.addColorStop(0.9, 'rgba(6,8,16,0.03)');
        grad.addColorStop(1, 'rgba(6,8,16,0.10)');
        vCtx.fillStyle = grad;
        vCtx.fillRect(0, 0, falloffSize, falloffSize);
      }
    }

    // Already at backing density: snapped to a backing pixel with nearest
    // sampling it is a plain copy (bilinear at a sub-pixel offset was not).
    const vSmooth = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = false;
    for (let i = 0; i < playersArr.length; i++) {
      const p = playersArr[i];
      if (!p.alive) continue;

      const pcx = p.position.x * TILE_SIZE + TILE_SIZE / 2 - camX;
      const pcy = p.position.y * TILE_SIZE + TILE_SIZE / 2 - camY;
      const fx = Math.round((pcx - extendedVision) * vrs) / vrs;
      const fy = Math.round((pcy - extendedVision) * vrs) / vrs;
      ctx.drawImage(this.visionFalloffCanvas, fx, fy, falloffSize, falloffSize);
    }
    ctx.imageSmoothingEnabled = vSmooth;
  }

  /**
   * Fire the one-shot VFX that hang off entity state edges.
   *
   * The particle system shipped with 18 authored emitters that nothing ever
   * called — dodge puffs, shield breaks, stun stars, enrage flares, phase blinks,
   * gold sparkles, combo rings, the ability-ready pop. All of it was written and
   * then left unwired. These are edge-triggered, so they need a previous-frame
   * snapshot rather than a per-frame check.
   */
  private detectStateTransitions(
    players: PlayerState[],
    monsters: MonsterState[],
    localPlayerId: string,
  ): void {
    const preset = QUALITY_PRESETS[this.quality];
    if (!preset.particles) return;

    for (let i = 0; i < players.length; i++) {
      const p = players[i];
      const wx = p.position.x * TILE_SIZE + TILE_SIZE / 2;
      const wy = p.position.y * TILE_SIZE + TILE_SIZE / 2;
      const prev = this.prevPlayerFlags.get(p.id);
      const color = CLASS_STATS[p.class].color;

      if (prev) {
        if (p.dodging && !prev.dodging && !(p.id === localPlayerId && performance.now() - this.localRollFxAt < 500)) this.particles.emitDodge(wx, wy, color);
        if (!p.alive && prev.alive) {
          this.particles.emitPlayerDeath(wx, wy);
          if (p.id === localPlayerId) this.camera.shakeTakeDamage();
        }
        // Ability just came off cooldown — a small pop at the caster's feet.
        if (prev.abilityCd > 0 && p.abilityCooldownTicks <= 0 && p.alive) {
          this.particles.emitAbilityReady(wx, wy, color);
        }
        if (p.stunTicks > 0 && prev.stun <= 0) this.particles.emitStunStars(wx, wy - 10 - GAME_HEAD_ROOM);
        // Ritim tier crossings (shared/moves.ts → COMBO_TIERS), same thresholds the HUD uses.
        const tier = comboTierOf(p.comboCount);
        if (tier > prev.comboTier) this.particles.emitComboRing(wx, wy, tier);
        // Casters get an arcane burst on activation.
        if (p.abilityActive && !prev.abilityActive && (p.class === 'mage' || p.class === 'healer')) {
          this.particles.emitMagicBurst(wx, wy);
          // [skill-fx] The cast lands: a wave rolls out to the field's edge.
          const ice = p.class === 'mage';
          // The wave rolls out to the real hit edge (SKILL_GEO), not short of it.
          const edge = (ice ? SKILL_GEO.iceStormRadius : SKILL_GEO.healWaveRadius) * TILE_SIZE;
          this.fx.ring(wx, wy + 4, 6, edge, 0.5, ice ? '#7dd3fc' : '#fcd34d', 3.5, 0.75);
          this.fx.ring(wx, wy + 4, 4, edge * 0.72, 0.4, '#ffffff', 1.8, 0.75);
          if (ice) {
            this.fx.ring(wx, wy + 4, 8, edge * 0.9, 0.62, '#e0f2fe', 2.2, 0.75);
            this.fx.pillar(wx, wy + 6, 10, 46, 0.5, '#bae6fd');
          }
          this.fx.glint(wx, wy - 12, 14, 0.3, ice ? '#e0f2fe' : '#fffbeb');
          if (!ice) this.fx.pillar(wx, wy + 6, 12, 54, 0.6, '#fde68a');
        }
      }

      this.prevPlayerFlags.set(p.id, {
        dodging: p.dodging,
        alive: p.alive,
        abilityCd: p.abilityCooldownTicks,
        stun: p.stunTicks,
        abilityActive: p.abilityActive,
        comboTier: comboTierOf(p.comboCount),
      });
    }

    for (let i = 0; i < monsters.length; i++) {
      const m = monsters[i];
      if (!m.alive) { this.prevMonsterFlags.delete(m.id); continue; }
      const wx = m.position.x * TILE_SIZE + TILE_SIZE / 2;
      const wy = m.position.y * TILE_SIZE + TILE_SIZE / 2;
      if (!this.camera.isVisible(wx, wy, 64, 64)) { continue; }
      const prev = this.prevMonsterFlags.get(m.id);

      if (prev) {
        if (m.enraged && !prev.enraged) this.particles.emitEnrageFlare(wx, wy);
        // Shield dropping is the opening the player was waiting for — show it.
        if (!m.shieldActive && prev.shield) this.particles.emitShieldBreak(wx, wy);
        if (m.phased !== prev.phased) this.particles.emitWraithPhase(wx, wy);
        if (m.staggerTicks > 0 && prev.stun <= 0) this.particles.emitStunStars(wx, wy - 10);
        // Spiders telegraph their web with `casting`; the emitter was written for
        // exactly this and never hooked up.
        if (m.casting && !prev.casting && (m.type === 'spider' || m.type === 'boss_spider_queen')) {
          this.particles.emitWebShot(wx, wy, wx + 24, wy);
        }
        // A big slam that has just resolved leaves a pit. Keyed on the attack
        // leaving its active frame, which is the moment the damage landed.
        if (prev.phase === 'active' && m.attackPhase !== 'active' && m.telegraphRadius >= 2) {
          this.addCrater(wx, wy, Math.min(2.6, m.telegraphRadius * 0.6));
        }
      }

      this.prevMonsterFlags.set(m.id, {
        enraged: m.enraged,
        shield: m.shieldActive,
        phased: m.phased,
        stun: m.staggerTicks,
        casting: m.casting,
        phase: m.attackPhase,
      });
    }
  }

  // ===== COMBAT JUICE HELPERS =====

  private readonly moteColorCache = new Map<string, readonly string[]>();
  /** A constant [colour, white] pair per affix colour, for ParticleSystem.burst. */
  private moteColors(color: string): readonly string[] {
    let c = this.moteColorCache.get(color);
    if (!c) { c = [color, color, '#ffffff']; this.moteColorCache.set(color, c); }
    return c;
  }

  /** The entity's reaction record, created on first sight. */
  private getReact(id: string, facing: Direction): EntityReact {
    let r = this.reacts.get(id);
    if (!r) {
      r = {
        hitAt: -1e9, hitDX: 0, hitDY: 0, hitPow: 0, hitCrit: false,
        facing, flipAt: -1e9, spawnAt: -1e9, strikeAt: -1e9, phase: 'idle', stagger: 0,
        localHitAt: -1e9, flashAt: -1e9, dead: false, hitLocal: false, step: 0, exposed: 0, lift: 0,
        rearAt: -1e9, bossPhase: -1, cast: 0, predHitAt: -1e9, alertAt: -1e9, hadTarget: -1,
        tellKind: TELEGRAPH_NONE, tellP: 0, tellX: 0, tellY: 0, tellR: 0, tellAng: 0, tellArc: 0,
      };
      this.reacts.set(id, r);
    }
    return r;
  }

  /** Hitstop, shortened under reduced motion. */
  private hitstop(ms: number): void {
    this.freezeFrame(this.reducedMotion ? ms * 0.4 : ms);
  }

  /** Camera micro-punch along a direction (no-op under reduced motion / shake off). */
  private punchToward(dx: number, dy: number, amount: number): void {
    if (this.reducedMotion || this.shakeScale <= 0) return;
    this.camera.punchHit(dx, dy, amount);
  }

  /**
   * [hit-predict] The predicted swing's strike frame: the monsters surely inside
   * the cut (same aim rule as the server's `resolveAimDirection`, a slightly
   * smaller reach and arc) flinch and spark now. Damage stays the server's.
   */
  private landPredictedImpact(lp: PlayerState, monsters: MonsterState[]): void {
    // Raw positions, exactly as the server tests them (WeaponEffects.buildPlainAttack
    // + Projectile vs Monster radius); drawing offsets come only at the sparks.
    const hx = this.predictOk ? this.predict.out.x : lp.position.x;
    const hy = this.predictOk ? this.predict.out.y : lp.position.y;
    const weapon = resolveWeapon(lp.class, lp.weapon);
    const range = CLASS_STATS[lp.class].attackRange * weapon.rangeMult;
    // [auto-aim] The mouse snapped onto an enemy near it, else the nearest enemy (Player.resolveBasicAim).
    const reach2 = (range * 1.5) * (range * 1.5);
    let ax = 0, ay = 0, near = reach2, nx = 0, ny = 0;
    let best = Math.cos(AIM_SNAP_TOLERANCE);
    const mx = this.aimAngle !== null ? Math.cos(this.aimAngle) : 0;
    const my = this.aimAngle !== null ? Math.sin(this.aimAngle) : 0;
    for (let i = 0; i < monsters.length; i++) {
      const m = monsters[i];
      if (!m.alive) continue;
      const dx = m.position.x - hx, dy = m.position.y - hy;
      const d2 = dx * dx + dy * dy;
      if (d2 > reach2 || d2 < 1e-4) continue;
      const d = Math.sqrt(d2);
      if (this.aimAngle !== null) {
        const dot = (dx / d) * mx + (dy / d) * my;
        if (dot > best) { best = dot; ax = dx / d; ay = dy / d; }
      }
      if (d2 < near) { near = d2; nx = dx / d; ny = dy / d; }
    }
    if (ax === 0 && ay === 0) { ax = nx; ay = ny; }
    if (ax === 0 && ay === 0) {
      if (this.aimAngle === null) return; // nothing near: a swing at the air
      ax = mx; ay = my;
    }
    // The hit shape. Thrust (spear) and double cuts are left to the server.
    if (!MELEE_WEAPON_KINDS.has(weapon.kind) || weapon.kind === 'spear' || weapon.special === 'double') return;
    const slash = weapon.kind === 'daggers' || weapon.kind === 'saber' ? MELEE_SLASH_RADIUS.dagger_slash : MELEE_SLASH_RADIUS.sword_slash;
    const reachMult = weapon.rangeMult;
    const radius = weapon.kind === 'mace' ? WEAPON_TUNING.smite.radius
      : slash * reachMult * (weapon.special === 'cleave' ? WEAPON_TUNING.cleave.radiusMult : 1);
    const cx = hx + ax * MELEE_SPAWN_OFFSET * reachMult;
    const cy = hy + ay * MELEE_SPAWN_OFFSET * reachMult;
    let landed = 0;
    for (let i = 0; i < monsters.length && landed < PRED_IMPACT_MAX; i++) {
      const m = monsters[i];
      if (!m.alive) continue;
      const size = MONSTER_STATS[m.type].size;
      const half = size * 0.5;
      const dx = m.position.x - cx, dy = m.position.y - cy;
      const hitR = radius + MONSTER_RADIUS_BASE * size - PRED_IMPACT_MARGIN;
      if (dx * dx + dy * dy >= hitR * hitR) continue;
      const r = this.getReact(m.id, m.facing);
      // A fast link: the server's hit already arrived and played (no second flinch).
      if (r.localHitAt >= this.predSwingAt) continue;
      landed++;
      const crit = this.predImpactCrit;
      r.hitAt = this.nowMs; r.hitDX = ax; r.hitDY = ay;
      r.hitPow = crit ? 0.85 : 0.6; r.hitCrit = false; r.hitLocal = true;
      r.predHitAt = this.nowMs;
      const px = (m.position.x + half) * TILE_SIZE - ax * 3;
      const py = (m.position.y + size * 0.35) * TILE_SIZE - ay * 2;
      this.spawnImpact(px, py, ax, ay, undefined, false, r.hitPow, QUALITY_PRESETS[this.quality].particles, true, this.localHeroClass);
      if (landed === 1) { inputLog.impactPredAt = performance.now(); inputLog.onPredictedImpact?.(px / TILE_SIZE, py / TILE_SIZE); }
    }
    if (landed > 0) {
      this.hitstop(this.predImpactCrit ? 55 : 30);
      this.punchToward(ax, ay, this.predImpactCrit ? 1.3 : 0.8);
    }
  }

  /**
   * One hit landing: sparks thrown along the blow, an impact ring in the
   * damage type's colour, and for a crit a light glint. Rings and glints are
   * cheap and always shown; particles follow the quality preset.
   */
  private spawnImpact(
    x: number, y: number, dx: number, dy: number, dType: DamageType | undefined,
    crit: boolean, pow: number, particlesOn: boolean, local = false, cls: PlayerClass | null = null, finisher = false,
  ): void {
    const ang = Math.atan2(dy, dx);
    const type = dType ?? 'physical';
    const big = crit || finisher;
    // [hit-feel] In a crowd your own blows read first: a teammate's impact is
    // spawned dimmer (CombatFx.setDim) and throws fewer sparks.
    this.fx.setDim(local ? 1 : this.othersFxDim);
    if (particlesOn && (local || this.othersFxDim > 0.5 || crit || (this.animFrame & 1) === 0)) {
      const sparks = crit ? SPARK_CRIT
        : type === 'fire' ? SPARK_FIRE
        : type === 'ice' ? SPARK_ICE
        : type === 'poison' ? SPARK_POISON
        : type === 'holy' ? SPARK_HOLY
        : SPARK_PHYS;
      // Streaks in a cone along the blow.
      this.particles.burst(x, y, crit ? 9 : 4 + Math.round(pow * 3), sparks,
        70, 150 + pow * 70, 1.2, 2.4, 0.08, 0.22, 0, 0.86, ang, crit ? 1.9 : 1.2, 'line');
      switch (type) {
        case 'fire':
          this.particles.burst(x, y, 4, SPARK_FIRE, 15, 45, 1, 2, 0.3, 0.6, -70, 0.95, -Math.PI / 2, 1.6, 'square', 1);
          break;
        case 'ice':
          this.particles.burst(x, y, 5, SPARK_ICE, 40, 90, 1, 2, 0.25, 0.5, 220, 0.93, ang, 2.4, 'square', 1, false);
          break;
        case 'poison':
          this.particles.burst(x, y, 4, SPARK_POISON, 20, 60, 1.5, 2.5, 0.3, 0.55, 180, 0.95, -Math.PI / 2, 2.4, 'circle', 1);
          break;
        case 'holy':
          this.particles.burst(x, y, 4, SPARK_HOLY, 10, 30, 2, 3, 0.35, 0.6, -60, 0.95, -Math.PI / 2, 1.2, 'star', 1);
          break;
        default:
          break;
      }
    }
    // [slash-cut] Your own physical blow leaves a bright cut across the target,
    // slanted to the blow; a crit crosses it with a second (an X). Teammates'
    // hits keep the ring alone so a crowd does not turn into scribble.
    if (local && type === 'physical') {
      const len = crit ? 22 : 15 + pow * 4;
      this.slashCut(x, y - 2, ang + 1.05, len, crit ? 2.2 : 1.6, crit ? '#fde68a' : '#ffffff');
      if (crit) this.slashCut(x, y - 2, ang - 1.05, len * 0.85, 1.8, '#ffffff');
    }
    // [anim] Your own hits get the big ring; teammates' a thin, short one, so
    // in a swarm your blows stay readable.
    const ringK = local ? 1.45 : 0.75;
    this.fx.ring(x, y, 1.5, (crit ? 15 : 6 + pow * 6) * ringK, (crit ? 0.3 : 0.18) * (local ? 1.15 : 0.8),
      crit ? '#fde047' : RING_COLOR[type] ?? '#fef3c7', crit || local ? 2 : 1);
    if (crit) {
      this.fx.glint(x, y - 2, local ? 16 : 10, 0.3, '#fde047');
      this.fx.ring(x, y, 4, local ? 26 : 18, 0.4, '#ffffff', 1);
    }
    // [hit-pop] (10 Ara 2026, sahibi: "vuruşları daha belirgin ve güzel yap") The hit itself: a short
    // flare stretched along the blow, in the element's colour (your plain hit warm gold-white, a
    // teammate's pale and small). Crit and finisher: bigger, eight-pointed, with a white ring.
    const flareC = type !== 'physical' ? RING_COLOR[type] ?? '#fef3c7' : big ? '#fde047' : local ? HIT_POP_LOCAL : '#fef3c7';
    this.fx.impact(x, y, ang, (big ? HIT_POP_BIG : HIT_POP_SIZE + pow * 3) * (local ? 1 : HIT_POP_OTHER),
      big ? 0.2 : 0.13, flareC, big);
    if (finisher && !crit) this.fx.ring(x, y, 3, local ? 22 : 14, 0.32, '#ffffff', 1.4);
    if (local && cls) this.classHitMark(cls, x, y, ang, crit, pow, particlesOn);
    this.fx.setDim(1);
  }

  /** [hit-fx] The class's own accent on your hit (see HIT_* above); one call per impact, pooled effects only. */
  private classHitMark(cls: PlayerClass, x: number, y: number, ang: number, crit: boolean, pow: number, particlesOn: boolean): void {
    const c = Math.cos(ang), s = Math.sin(ang);
    const color = CLASS_SPARK[cls] ?? '#ffffff';
    switch (cls) {
      case 'warrior':
        // Heavy: a flat shock arc facing the blow and steel chips thrown on.
        this.fx.smear(SMEAR_ARC, x - c * 4, y - s * 4, ang, 1.5, 9 + pow * 4, 3, 0.16, '#ffffff');
        if (particlesOn) this.particles.burst(x, y, crit ? 6 : 4, HIT_STEEL, 50, 120, 1.2, 2.4, 0.18, 0.34, 220, 0.9, ang, 1.4, 'square', 1);
        break;
      case 'rogue':
        // Twin daggers: a second, crossing cut in the class colour.
        this.slashCut(x, y - 2, ang - 0.9, 12 + pow * 3, 1.3, color);
        if (particlesOn) this.particles.burst(x, y - 2, 3, HIT_SHADOW, 60, 120, 1, 1.8, 0.1, 0.2, 0, 0.85, ang, 0.9, 'line', 1);
        break;
      case 'archer':
        // Piercing: a thin bright streak that runs on through the body.
        this.fx.smear(SMEAR_THRUST, x - c * 2, y - s * 2, ang, 0, 16 + pow * 6, 1.4, 0.12, color);
        if (particlesOn) this.particles.burst(x + c * 3, y + s * 3, 3, HIT_LEAF, 60, 130, 1, 1.8, 0.1, 0.22, 0, 0.86, ang, 0.6, 'line', 1);
        break;
      case 'mage':
        this.fx.ring(x, y, 2, 9 + pow * 5, 0.22, color, 1.4);
        if (particlesOn) this.particles.burst(x, y, crit ? 5 : 3, HIT_ARCANE, 20, 60, 1.6, 2.6, 0.3, 0.5, -40, 0.92, -Math.PI / 2, Math.PI * 1.4, 'rune', 1);
        break;
      case 'alchemist':
        if (particlesOn) this.particles.burst(x, y, crit ? 7 : 5, HIT_ACID, 30, 80, 1.2, 2.2, 0.3, 0.5, 260, 0.95, -Math.PI / 2, 1.8, 'circle', 1);
        this.fx.ring(x, y + 2, 1, 8 + pow * 4, 0.2, color, 1.2, 0.5);
        break;
      case 'healer':
        this.fx.glint(x, y - 3, 9 + pow * 4, 0.22, color);
        if (particlesOn) this.particles.burst(x, y, 3, HIT_HOLY, 10, 35, 2, 3, 0.35, 0.55, -50, 0.95, -Math.PI / 2, 1.2, 'star', 1);
        break;
      default:
        break;
    }
  }

  /** [slash-cut] One cut streak centred on (x, y) along `angle`, drawn from one end. */
  private slashCut(x: number, y: number, angle: number, len: number, thick: number, color: string): void {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    this.fx.smear(SMEAR_THRUST, x - c * len * 0.5, y - s * len * 0.5, angle, 0, len, thick, 0.13, color);
  }

  /**
   * A monster died. Runs once per monster whichever way the death arrives
   * (HP to zero in a snapshot, or the monster dropped from state). Painted
   * monsters shatter into pieces of their own picture; spirits dissolve
   * upward; anything without a painting plays the old collapse.
   */
  private onMonsterDeath(
    id: string, tileX: number, tileY: number, type: MonsterType, facing: Direction,
    isElite: boolean, particlesOn: boolean,
  ): void {
    const r = this.reacts.get(id);
    if (r) {
      if (r.dead) return;
      r.dead = true;
    }
    const stats = MONSTER_STATS[type];
    if (!stats) return;
    const isBoss = type.startsWith('boss_');
    const size = TILE_SIZE * stats.size;
    const renderSize = Math.floor(size);
    const cx = tileX * TILE_SIZE + renderSize / 2;
    const footY = tileY * TILE_SIZE + renderSize + 1;
    const midY = footY - renderSize * 0.6;
    const color = stats.color ?? '#ffffff';
    const dx = r ? r.hitDX : 0;
    const dy = r ? r.hitDY : 0;
    const ghost = GHOST_DEATH.has(type);
    const artH = monsterArtHeight(isBoss, renderSize) * (isElite ? 1.15 : 1);
    const cols = isBoss ? 5 : isElite ? 4 : 3;
    const rows = isBoss ? 6 : isElite ? 5 : 4;
    const key = monsterArtKey(type);
    // [anim] Each family dies its own way: bone and stone shatter, bodies
    // crumple toward the blow, slimes splat, fliers drop, spirits burn to light.
    const style = deathStyle(type);
    let shattered = false;
    if (style !== DEATH_SHATTER) {
      shattered = this.fx.corpse(key, cx, footY, artH, artAspect(key), facing === 'left', style, dx, r ? r.lift : 0, color);
      // Spirits shed a few motes of themselves as they go.
      if (shattered && style === DEATH_DISSOLVE) {
        this.fx.shatter(key, cx, footY, artH, artAspect(key), facing === 'left', 2, 3, dx, dy, 0.5, true);
      }
    }
    if (!shattered) {
      shattered = this.fx.shatter(
        key, cx, footY, artH, artAspect(key), facing === 'left', cols, rows, dx, dy,
        isBoss ? 1.3 : ghost ? 0.6 : 1, ghost,
      );
    }
    if (!shattered) {
      // No painting (yet): the sprite collapse.
      this.dyingEntities.push({
        x: tileX * TILE_SIZE + TILE_SIZE / 2, y: tileY * TILE_SIZE + TILE_SIZE / 2, type, color,
        elapsed: 0, duration: isBoss ? 700 : 380, isBoss, facing, isElite,
        tipDir: facing === 'left' ? 1 : -1,
      });
    }

    if (particlesOn) {
      this.particles.emitDeathSoul(cx, midY, color);
      this.particles.burst(cx, footY - 1, isBoss ? 10 : 5, DUST, 16, 42, 1, 1.6, 0.2, 0.4, 30, 0.88, -Math.PI / 2, Math.PI * 1.4, 'square', 1);
      if (type === 'bomber' || type === 'fire_imp' || type === 'lava_slime') this.particles.emitFireTrail(cx, midY);
      else if (type === 'frost_spirit') this.particles.emitIceStorm(cx, midY);
      else if (type === 'bone_mage') this.particles.emitMagicBurst(cx, midY);
      if (isBoss) this.particles.emitDeathExplosion(cx, midY, color);
    }
    this.fx.ring(cx, footY - 1, 3, isBoss ? 40 : 14, isBoss ? 0.6 : 0.32, color, isBoss ? 2 : 1, 0.45);
    this.fx.ring(cx, midY, 2, isBoss ? 28 : 10, 0.22, '#ffffff', 1);
    if (type === 'bomber' || type === 'fire_imp') this.addScorch(cx, footY - 3, 0.9);
    else if (type === 'frost_spirit') this.addFrost(cx, footY - 3, 1);
    if (!ghost) this.addBloodSplatter(cx, footY - 3, color, isBoss ? 2.2 : isElite ? 1.4 : 1);
    if (isBoss) this.addCrater(cx, footY - 3, 2.4);

    const localKill = r !== undefined && this.nowMs - r.localHitAt < KILL_CREDIT_MS;
    if (isBoss) {
      this.camera.shakeBossSlam();
      this.triggerScreenFlash('#ffffff', 0.45);
      this.hitstop(170);
      this.fx.ring(cx, midY, 6, 70, 0.8, '#fde68a', 2);
    } else if (localKill) {
      this.camera.shake(isElite ? 3 : 2, isElite ? 170 : 110);
      this.hitstop(isElite ? 90 : 50);
    }
    if (localKill) {
      // [anim] Kill confirmation: a crisp white pop on the body and its own tick,
      // so "that one was mine" reads even inside a swarm.
      this.fx.ring(cx, midY, 1, isElite ? 18 : 12, 0.16, '#ffffff', 2);
      this.fx.glint(cx, midY - 2, isElite ? 12 : 9, 0.22, '#ffffff');
      SoundManager.getInstance().playKillConfirm(isElite || isBoss, cx / TILE_SIZE, footY / TILE_SIZE);
      this.registerKill(isElite || isBoss);
    }
  }

  /**
   * [anim] A boss opens up: exhaustion after a big move, or its guard broken by
   * a pile of heavy hits. Break is the reward beat — hitstop, a slam beat, a
   * burst and a word; exhaustion is a softer cue that says "now".
   */
  private onBossExposed(id: string, cx: number, footY: number, size: number, broken: boolean): void {
    const top = footY - size * 2;
    if (broken) {
      this.hitstop(120);
      this.camera.beat('slam');
      if (this.shakeScale > 0) this.camera.shake(3.5, 220);
      this.triggerScreenFlash('#fdba74', 0.14);
      this.fx.ring(cx, footY - size * 0.8, 4, size * 2.2 + 20, 0.55, '#fdba74', 3);
      this.fx.ring(cx, footY - 1, 3, size * 1.6, 0.5, '#ffffff', 2, 0.42);
      this.fx.glint(cx, top + 4, 18, 0.4, '#fde68a');
      this.addCombatLabel(id, 'Denge Kırıldı!', '#fdba74', true, 3);
    } else {
      this.fx.ring(cx, footY - 1, 3, size * 1.3, 0.45, '#fde68a', 2, 0.42);
      this.fx.glint(cx, top + 4, 12, 0.3, '#fef3c7');
      this.addCombatLabel(id, 'Yoruldu!', '#fde68a', true, 4);
    }
  }

  /** Death, revive and level-up edges for a hero, with their flourishes. */
  private heroTransitions(player: PlayerState, anim: HeroAnim, nowMs: number): void {
    const cx = player.position.x * TILE_SIZE + TILE_SIZE / 2;
    const footY = player.position.y * TILE_SIZE + TILE_SIZE;
    if (!anim.seen) {
      anim.seen = true;
      anim.wasAlive = player.alive;
      anim.level = player.level;
      return;
    }
    // [coop] Son nefes: remember how long this bleed started at (the ring's full
    // circle); it resets when the hero is back up.
    if (player.alive) anim.bleedMax = 0;
    else if (!player.ghost) anim.bleedMax = Math.max(anim.bleedMax, player.downTicks ?? 0);
    const ghost = !!player.ghost;
    if (ghost && !anim.wasGhost) {
      // Bled out: the soul lifts off the body.
      anim.ghostAt = nowMs;
      anim.ghostX = player.position.x;
      anim.ghostY = player.position.y;
      this.fx.ring(cx, footY - 1, 3, 18, 0.5, '#93c5fd', 1, 0.45);
      if (QUALITY_PRESETS[this.quality].particles) {
        this.particles.burst(cx, footY - 8, 10, GHOST_MOTES, 8, 26, 1, 2, 0.6, 1.1, -40, 0.95, -Math.PI / 2, 1.2, 'square', 1);
      }
    }
    const returning = anim.wasGhost && !ghost && player.alive;
    if (returning) {
      // Ghost return: a cold-to-warm column where the hero reappears.
      this.fx.pillar(cx, footY, 8, 52, 0.85, '#bfdbfe');
      this.fx.ring(cx, footY - 1, 3, 26, 0.6, '#93c5fd', 2, 0.45);
    }
    anim.wasGhost = ghost;
    if (anim.wasAlive && !player.alive) {
      anim.deathAt = nowMs;
      this.fx.ring(cx, footY - 1, 3, 20, 0.5, '#ef4444', 2, 0.45);
    } else if (!anim.wasAlive && player.alive && returning) {
      anim.reviveAt = nowMs;
      anim.popAt = nowMs;
    } else if (!anim.wasAlive && player.alive) {
      anim.reviveAt = nowMs;
      anim.popAt = nowMs;
      this.fx.pillar(cx, footY, 7, 46, 0.8, '#86efac');
      this.fx.ring(cx, footY - 1, 3, 24, 0.6, '#86efac', 2, 0.45);
      this.fx.ring(cx, footY - 12, 2, 16, 0.4, '#ffffff', 1);
      if (QUALITY_PRESETS[this.quality].particles) {
        this.particles.burst(cx, footY - 4, 14, REVIVE_MOTES, 15, 45, 1, 2.5, 0.5, 1, -60, 0.96, -Math.PI / 2, 1.8, 'star', 2);
      }
    }
    anim.wasAlive = player.alive;
    if (player.level > anim.level) {
      anim.popAt = nowMs;
      anim.levelAt = nowMs;
      // [ally-level] A boss kill levels the whole party in one frame: four full-size medals and
      // pillars piled up over the fight and the name tags. An ally's is smaller and fainter.
      const mine = player.id === this.localIdForFx;
      this.fx.setDim(mine ? 1 : this.othersFxDim);
      this.fx.pillar(cx, footY, mine ? 9 : 6, mine ? 60 : 38, mine ? 0.9 : 0.6, '#fde047');
      this.fx.ring(cx, footY - 1, 3, mine ? 30 : 20, 0.7, '#fde047', 2, 0.45);
      if (mine) {
        this.fx.ring(cx, footY - 1, 2, 18, 0.5, '#ffffff', 1, 0.45);
        this.fx.glint(cx, footY - 34, 12, 0.45, '#fde047');
        if (QUALITY_PRESETS[this.quality].particles) {
          this.particles.burst(cx, footY - 6, 18, LEVEL_MOTES, 20, 60, 1, 2.5, 0.6, 1.2, -50, 0.96, -Math.PI / 2, 2.2, 'star', 2);
        }
      }
      // Level number pop: a gold medal over the head (pooled, bitmap per level).
      this.fx.badge(cx, footY - TILE_SIZE - GAME_HEAD_ROOM - (mine ? 16 : 10), player.level, mine ? 1.6 : 1.1, this.reducedMotion, mine ? 1 : ALLY_BADGE_SCALE);
      if (mine) this.fx.ring(cx, footY - 20, 2, 22, 0.55, '#fff4c2', 1.5);
      this.fx.setDim(1);
    }
    anim.level = player.level;
  }

  /**
   * The weapon's trace at the moment a blow lands: a crescent for swings, a
   * tapered streak for thrusts, a muzzle ring for shots, a glyph ring for
   * casts. Aimed along manual aim for the local hero, else along facing.
   */
  /** [predict] Will the server take a basic attack pressed now? (conservative) */
  private swingReady(p: PlayerState, tick: number, anim: HeroAnim): boolean {
    // Sprinting is no bar: a swing stops the sprint on the server (Player wantsSwing).
    if (!p.alive || p.ghost || p.dodging || p.stunTicks > 0) return false;
    if (p.mana < BASIC_ATTACK_MANA[p.class]) return false; // sunucu da atmaz: sahte savuruş olmasın
    const cd = this.attackCdTicks(p);
    // Our own predicted swing counts before the server's copy arrives, or a held button
    // predicted a second swing on the stale snapshot right after the first.
    const own = anim.predSwingTick > p.lastAttackTime;
    const chain = own ? anim.predChain : (p.chain ?? 0);
    const last = own ? anim.predSwingTick : p.lastAttackTime;
    const rec = chain >= CHAIN_LENGTH ? Math.ceil(cd * CHAIN_TUNING.finisherRecoveryMult) : cd;
    // The tick the server will take this press on, not the snapshot's: the
    // snapshot is half a round trip old and the press takes the other half, so
    // on a real link most swings the server took were judged "not ready" and
    // drew a round trip late.
    return tick + Math.floor(this.predict.ticksAhead()) - last >= rec;
  }

  private attackCdTicks(p: PlayerState): number {
    return Math.ceil(CLASS_STATS[p.class].attackCooldown * resolveWeapon(p.class, p.weapon).cooldownMult * levelAttackMult(p.level) / TICK_MS); // [level-rhythm]
  }

  private spawnSmear(
    player: PlayerState, family: string, cx: number, cy: number, isLocal: boolean,
    monsters?: Record<string, MonsterState>,
    predictedStep = 0,
  ): void {
    // Manual aim, else the enemy the server auto-targets (nearest in reach),
    // else facing. A smear pointing away from the victim reads as a miss.
    let angle = isLocal && this.aimAngle !== null ? this.aimAngle : DIR_ANGLE[player.facing];
    if (!(isLocal && this.aimAngle !== null) && monsters) {
      let best = 9;
      for (const id in monsters) {
        const m = monsters[id];
        if (!m.alive || m.hidden) continue;
        const ddx = m.position.x - player.position.x;
        const ddy = m.position.y - player.position.y;
        const d2 = ddx * ddx + ddy * ddy;
        if (d2 < best) { best = d2; angle = Math.atan2(ddy, ddx); }
      }
    }
    const color = CLASS_SPARK[player.class] ?? '#ffffff';
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    // Hamleler: the chain reads in the trace — the second blow sweeps back the
    // other way, the finisher is wider, heavier and leaves a ring and a glint.
    const step = predictedStep > 0 ? predictedStep : (player.chain ?? 1);
    if (step >= CHAIN_LENGTH) {
      this.spawnFinisherTrace(family, cx, cy, angle, cos, sin, color);
      return;
    }
    const mirror = step === 2 ? -1 : 1;
    switch (family) {
      case 'swing':
        this.fx.smear(SMEAR_ARC, cx + cos * 2, cy + sin * 2, angle, 2.6 * mirror, 19, 7, 0.2, color);
        // [hit-fx] A thin white edge on the outside of the arc (the blade's path), and for the
        // rogue's twin daggers a second, quicker arc the other way.
        this.fx.smear(SMEAR_ARC, cx + cos * 3, cy + sin * 3, angle, 2.2 * mirror, 21, 1.6, 0.14, '#ffffff');
        if (player.class === 'rogue') this.fx.smear(SMEAR_ARC, cx + cos * 3, cy + sin * 3, angle, -1.8 * mirror, 15, 3, 0.15, color);
        break;
      case 'thrust':
        this.fx.smear(SMEAR_THRUST, cx + cos * 5, cy + sin * 5, angle, 0, 24, 2.5, 0.15, color);
        break;
      case 'shoot':
        this.fx.ring(cx + cos * 11, cy + sin * 11, 1, 6, 0.14, color, 1);
        this.fx.smear(SMEAR_THRUST, cx + cos * 9, cy + sin * 9, angle, 0, 12, 1.5, 0.1, '#ffffff');
        // [hit-fx] Bowstring snap: a flat ring across the shot and a puff of leaf-green motes.
        this.fx.ring(cx + cos * 6, cy + sin * 6, 1, 9, 0.12, color, 1, 0.35);
        if (QUALITY_PRESETS[this.quality].particles) this.particles.burst(cx + cos * 9, cy + sin * 9, isLocal ? 3 : 1, HIT_LEAF, 30, 70, 1, 1.6, 0.12, 0.24, 0, 0.85, angle, 0.7, 'line', isLocal ? 1 : 2);
        break;
      case 'cast':
        this.fx.ring(cx + cos * 8, cy + sin * 8 - 3, 1, 8, 0.22, color, 1);
        this.fx.glint(cx + cos * 8, cy + sin * 8 - 3, 6, 0.18, color);
        // [hit-fx] The bolt leaves the staff in the class's motes: runes (Büyücü), stars (Şifacı).
        if (QUALITY_PRESETS[this.quality].particles) {
          this.particles.burst(cx + cos * 8, cy + sin * 8 - 3, isLocal ? 3 : 1, player.class === 'healer' ? HIT_HOLY : HIT_ARCANE,
            15, 45, 1.4, 2.2, 0.22, 0.4, -30, 0.92, angle + Math.PI, 1.6, player.class === 'healer' ? 'star' : 'rune', isLocal ? 1 : 2);
        }
        break;
      default:
        this.fx.smear(SMEAR_ARC, cx + cos * 2, cy + sin * 2, angle, 1.6 * mirror, 11, 3, 0.14, color);
        break;
    }
  }

  /** Bitiriş: the third blow of the chain, unmistakably bigger than the first two. */
  private spawnFinisherTrace(
    family: string, cx: number, cy: number, angle: number, cos: number, sin: number, color: string,
  ): void {
    switch (family) {
      case 'swing':
        this.fx.smear(SMEAR_ARC, cx + cos * 3, cy + sin * 3, angle, 3.6, 24, 8, 0.26, color);
        this.fx.ring(cx + cos * 14, cy + sin * 14, 2, 16, 0.3, color, 2, 0.55);
        break;
      case 'thrust':
        this.fx.smear(SMEAR_THRUST, cx + cos * 5, cy + sin * 5, angle, 0, 38, 4, 0.22, color);
        this.fx.ring(cx + cos * 30, cy + sin * 30, 1, 10, 0.25, color, 2);
        break;
      case 'shoot':
        this.fx.ring(cx + cos * 11, cy + sin * 11, 2, 12, 0.22, color, 2);
        this.fx.smear(SMEAR_THRUST, cx + cos * 9, cy + sin * 9, angle, 0, 22, 2.5, 0.16, '#ffffff');
        break;
      case 'cast':
        this.fx.ring(cx + cos * 8, cy + sin * 8 - 3, 2, 14, 0.3, color, 2);
        this.fx.ring(cx + cos * 8, cy + sin * 8 - 3, 1, 7, 0.2, '#ffffff', 1);
        break;
      default:
        this.fx.smear(SMEAR_ARC, cx + cos * 2, cy + sin * 2, angle, 3, 16, 5, 0.22, color);
        break;
    }
    this.fx.glint(cx + cos * 10, cy + sin * 10 - 4, 9, 0.24, '#ffffff');
  }

  /** Local kill bookkeeping: multikill words and streak milestones. */
  private registerKill(big: boolean): void {
    const now = this.nowMs;
    const id = this.localIdForFx;
    this.multiKillCount = now - this.multiKillAt < MULTIKILL_MS ? this.multiKillCount + 1 : 1;
    this.multiKillAt = now;
    this.streakCount = now - this.lastKillAt < STREAK_MS ? this.streakCount + 1 : 1;
    this.lastKillAt = now;
    const pos = this.prevEntityPositions.get(id);
    const px = pos ? pos.x * TILE_SIZE + TILE_SIZE / 2 : 0;
    const py = pos ? pos.y * TILE_SIZE + TILE_SIZE : 0;
    if (this.multiKillCount >= 2) {
      const n = Math.min(MULTIKILL_WORDS.length - 1, this.multiKillCount);
      this.addCombatLabel(id, MULTIKILL_WORDS[n], MULTIKILL_COLORS[n], true, 1);
      if (pos) this.fx.ring(px, py - 2, 4, 16 + n * 5, 0.4, MULTIKILL_COLORS[n], 2, 0.45);
      this.hitstop(25 + n * 12);
      if (n >= 4) this.triggerScreenFlash(MULTIKILL_COLORS[n], 0.08);
    } else if (this.streakCount >= 5 && this.streakCount % 5 === 0) {
      const k = Math.min(STREAK_WORDS.length - 1, this.streakCount / 5 - 1);
      this.addCombatLabel(id, STREAK_WORDS[k], '#fbbf24', true, 2);
      if (pos) {
        this.fx.ring(px, py - 2, 4, 26, 0.5, '#fbbf24', 2, 0.45);
        this.fx.glint(px, py - 30, 10, 0.35, '#fde047');
      }
    } else if (big && pos) {
      this.fx.glint(px, py - 30, 8, 0.25, '#fde68a');
    }
  }

  private detectHpChanges(state: GameState, localPlayerId: string, players: PlayerState[], monsters: MonsterState[]): void {
    const preset = QUALITY_PRESETS[this.quality];

    for (let i = 0; i < players.length; i++) {
      const p = players[i];
      const prev = this.prevHp.get(p.id);
      if (prev !== undefined && prev !== p.hp) {
        const diff = prev - p.hp;
        const wx = p.position.x * TILE_SIZE + TILE_SIZE / 2;
        const wy = p.position.y * TILE_SIZE;
        const serverMeta = this.pendingDamageMeta.get(p.id);
        if (serverMeta) this.pendingDamageMeta.delete(p.id);
        if (diff > 0) {
          const r = this.getReact(p.id, p.facing);
          let hx = serverMeta?.kx ?? 0;
          let hy = serverMeta?.ky ?? 0;
          const hm = Math.sqrt(hx * hx + hy * hy);
          if (hm > 0.001) { hx /= hm; hy /= hm; } else { hx = 0; hy = 0; }
          r.hitAt = this.nowMs;
          r.hitDX = hx;
          r.hitDY = hy;
          r.hitPow = Math.min(1, 0.45 + (diff / Math.max(1, p.maxHp)) * 3);
          r.hitCrit = serverMeta?.isCrit ?? false;
          // [hit-pop] A monster's blow on a hero reads as a hit too: a small red-orange flare on the
          // body along the blow (a teammate's dimmer), so in a crowd you see who is being struck.
          const heroLocal = p.id === localPlayerId;
          this.fx.setDim(heroLocal ? 1 : this.othersFxDim);
          this.fx.impact(wx - hx * 2, wy + TILE_SIZE * 0.3 - hy * 2, hm > 0.001 ? Math.atan2(hy, hx) : -Math.PI / 2,
            (r.hitCrit ? HIT_POP_BIG : HIT_POP_SIZE) * (heroLocal ? 0.9 : HIT_POP_OTHER), r.hitCrit ? 0.18 : 0.12,
            HURT_POP_COLOR, r.hitCrit);
          this.fx.setDim(1);
          if (heroLocal) {
            // [hit-pop] Red edge on the side the blow came from, scaled by what it took.
            const ek = Math.min(HURT_EDGE_MAX, HURT_EDGE_MIN + (diff / Math.max(1, p.maxHp)) * 2.2) * (this.flashEnabled ? 1 : 0.5);
            if (ek > this.hurtEdge) this.hurtEdge = ek;
            this.hurtEdgeX = hx;
            this.hurtEdgeY = hy;
          }
        }
        if (diff > 0 && p.id === localPlayerId) {
          const kx = serverMeta?.kx ?? 0;
          const ky = serverMeta?.ky ?? 0;
          const mag = Math.abs(kx) + Math.abs(ky);
          // The punch carries direction, the shake carries magnitude. Firing
          // both at full strength on every point of chip damage is what made
          // the screen rattle constantly. Small hits now get the directional
          // nudge only — crisper to read, and far less tiring over a long run —
          // and the shake is held back for damage that actually matters.
          const ratio = diff / Math.max(1, p.maxHp);
          if (mag > 0.001) {
            this.camera.punchHit(kx / mag, ky / mag, 1.1 + ratio * 2.2);
          }
          if (ratio >= HIT_SHAKE_MIN_RATIO) {
            this.camera.shakeFromDamageRatio(ratio);
          }
        }
        if (diff > 0) {
          // Prefer server metadata; fallback to heuristic
          const isCritical = serverMeta?.isCrit ?? (diff > p.maxHp * 0.25);
          const dType = serverMeta?.damageType;
          // [dmg-clear] Beside the figure (left), drifting outward: on the body it hid the hero.
          // [dmg-hurt] (9 Ara 2026, sahibi: "aldığım ve verdiğim hasar okunmuyor") Alınan hasar hep kırmızı (`hurt`;
          // eskiden beyaz, verdiğin vuruşla aynıydı; kritik de sarı değil kırmızı). Arkadaşınki soluk.
          this.addDamageNumber(wx - HERO_NUM_SIDE, wy - 4, diff, false, 'hurt', p.id, -0.7, p.id === localPlayerId ? 1 : 0);
          if (preset.particles) {
            this.particles.emitHit(wx, wy);
            this.particles.emitBloodSplatter(wx, wy + TILE_SIZE / 2);
            if (isCritical) this.particles.emitHitSpark(wx, wy + TILE_SIZE / 2);
            // Element-specific extra particles
            if (dType === 'fire') this.particles.emitBurnFlare(wx, wy + TILE_SIZE / 2);
            else if (dType === 'ice') this.particles.emitFreezeShatter(wx, wy + TILE_SIZE / 2);
            else if (dType === 'poison') this.particles.emitPoisonCloud(wx, wy + TILE_SIZE / 2);
          }
          // Camera shake — only for local player taking damage, scaled by severity
          if (p.id === localPlayerId) {
            const dmgRatio = Math.min(1, diff / p.maxHp);
            if (dmgRatio > 0.3) {
              // Heavy hit (>30% max HP)
              this.camera.shake(3.5, 220);
            } else if (dmgRatio > 0.15) {
              // Medium hit
              this.camera.shake(2, 150);
            } else if (dmgRatio > 0.06) {
              // Light hit — minimal shake only
              this.camera.shake(1, 90);
            }
            // <6% HP hit: no shake at all (reduces fatigue on rapid monster hits)
          }
          // Other players' damage: no shake at all — avoids phantom jitter

          // [hit-pop] Big hits on you: the red edge (above) carries it; the full-screen white wash was
          // the same white as your own crits and washed the room out. A faint red one for heavy blows.
          if (p.id === localPlayerId) {
            if (diff > p.maxHp * 0.3) {
              this.triggerScreenFlash('#7f1d1d', 0.14);
              this.freezeFrame(50);
            } else if (isCritical) {
              this.freezeFrame(40);
            }
          }
        } else {
          this.addDamageNumber(wx + HERO_NUM_SIDE, wy - 4, Math.abs(diff), true, 'heal', p.id, 0.7); // [dmg-clear] right side
          if (preset.particles) {
            this.particles.emitHealSparkles(wx, wy + TILE_SIZE / 2);
          }
        }
      }
      // Detect player death
      if (prev !== undefined && prev > 0 && p.hp <= 0) {
        const wx = p.position.x * TILE_SIZE + TILE_SIZE / 2;
        const wy = p.position.y * TILE_SIZE + TILE_SIZE / 2;
        this.camera.shakeDeath();
        if (preset.particles) {
          this.particles.emitDeath(wx, wy, CLASS_STATS[p.class].color);
        }
      }
      this.prevHp.set(p.id, p.hp);
    }

    const localP = state.players[localPlayerId];
    let partySize = 0;
    for (const _id in state.players) partySize++;
    const partyOf1 = partySize <= 1;
    for (let i = 0; i < monsters.length; i++) {
      const m = monsters[i];
      const prev = this.prevHp.get(m.id);
      if (prev !== undefined && prev !== m.hp) {
        const diff = prev - m.hp;
        const wx = m.position.x * TILE_SIZE + TILE_SIZE / 2;
        const wy = m.position.y * TILE_SIZE;
        const serverMeta = this.pendingDamageMeta.get(m.id);
        if (serverMeta) this.pendingDamageMeta.delete(m.id);
        if (diff > 0) {
          const isCrit = serverMeta?.isCrit ?? (diff > m.maxHp * 0.3);
          const dType = serverMeta?.damageType;
          const kind: DamageNumberKind = isCrit ? 'critical'
            : dType === 'fire' ? 'fire'
            : dType === 'ice' ? 'ice'
            : dType === 'poison' ? 'poison'
            : dType === 'holy' ? 'holy'
            : 'damage';
          // Direction of the blow: the server's knockback when it sent one,
          // otherwise away from the local hero.
          let dx = serverMeta?.kx ?? 0;
          let dy = serverMeta?.ky ?? 0;
          let mag = Math.sqrt(dx * dx + dy * dy);
          if (mag < 0.001 && localP) {
            dx = m.position.x - localP.position.x;
            dy = m.position.y - localP.position.y;
            mag = Math.sqrt(dx * dx + dy * dy);
          }
          if (mag > 0.001) { dx /= mag; dy /= mag; } else { dx = 0; dy = -1; }
          const isBoss = m.type.startsWith('boss_');
          const ratio = diff / Math.max(1, m.maxHp);
          const pow = Math.min(1, (isBoss ? 0.35 + ratio * 8 : 0.4 + ratio * 2.2) + (isCrit ? 0.35 : 0));
          // [dmg-hurt] Kaynağı bilinmeyen vuruş (süreğen hasar, meta gelmeyen isabet) takımda başka kimse yokken
          // senindir: eskiden soluk (0,74×, %72) çiziliyor, kendi vuruşun gri görünüyordu.
          const local = serverMeta?.sourceId !== undefined ? serverMeta.sourceId === localPlayerId : partyOf1;

          const r = this.getReact(m.id, m.facing);
          // [hit-predict] The server confirming a predicted impact: the flinch,
          // sparks and freeze already played on the strike frame; numbers only
          // (a crit the prediction did not know still gets its own burst).
          const confirmed = local && this.nowMs - r.predHitAt < PRED_IMPACT_CONFIRM_MS;
          if (confirmed) r.predHitAt = -1e9;
          if (!confirmed || isCrit) {
            r.hitAt = this.nowMs;
            r.hitDX = dx;
            r.hitDY = dy;
            r.hitPow = pow;
            r.hitCrit = isCrit;
          }
          if (local) r.localHitAt = this.nowMs;
          r.hitLocal = local; // [anim]

          if (isBoss) {
            // [boss-numbers] Above the painted head, to the side the blow came
            // from: the box top is mid-body on a 2.35× boss, and a column of
            // white numbers there washed the sprite out.
            const bs = MONSTER_STATS[m.type].size;
            const boxW = TILE_SIZE * bs;
            const artTop = (m.position.y + bs) * TILE_SIZE - monsterArtHeight(true, Math.floor(boxW));
            const side = dx >= 0 ? 1 : -1;
            this.addDamageNumber(
              m.position.x * TILE_SIZE + boxW / 2 + side * boxW * 0.55, artTop - 2,
              diff, false, kind, m.id, side, local ? 1 : 0, true,
            );
          } else {
            this.addDamageNumber(wx, wy, diff, false, kind, m.id, dx, local ? 1 : 0);
          }
          // Impact point: the body's middle, nudged toward the attacker.
          const size = TILE_SIZE * MONSTER_STATS[m.type].size;
          // [hit-pop] Your melee finisher (third step of the chain, swung just now) lands big.
          const finisher = local && !!localP && serverMeta?.sourceId === localPlayerId
            && (localP.chain ?? 0) >= CHAIN_LENGTH && state.tick - localP.lastAttackTime <= 8;
          if (!confirmed || isCrit || finisher) this.spawnImpact(
            m.position.x * TILE_SIZE + size / 2 - dx * 3,
            m.position.y * TILE_SIZE + size * 0.35 - dy * 2,
            dx, dy, dType, isCrit, pow, preset.particles, local, local && localP ? localP.class : null, finisher,
          );
          if (finisher) r.hitCrit = true;
          if (local && serverMeta) haptic(finisher || isCrit ? 'finisher' : 'hit');

          if (local && (!confirmed || isCrit)) {
            // Hitstop and a camera nudge along the blow: the two cheapest,
            // strongest "this connected" signals. Scaled by how much the hit
            // took and capped, so a flurry stays fluid.
            this.hitstop(isCrit ? 70 : Math.min(55, 18 + ratio * 160));
            this.punchToward(dx, dy, isCrit ? 1.7 : 0.6 + pow * 0.6);
          }
          if (isCrit && local) this.camera.shakeCrit(); // [hit-feel] only your own crits move the camera
          if (isBoss && this.nowMs - this.lastBossFlashAt > BOSS_FLASH_GAP_MS) {
            // Boss hits used to shake and freeze on every single hit. Now: a
            // faint flash at most a few times a second, crits a little more.
            this.lastBossFlashAt = this.nowMs;
            this.triggerScreenFlash('#ffffff', isCrit ? 0.12 : 0.05);
            if (local) this.hitstop(isCrit ? 80 : 35);
          }
        }
      }
      if (prev !== undefined && m.hp <= 0 && (prev > 0)) {
        this.onMonsterDeath(m.id, m.position.x, m.position.y, m.type, m.facing, m.isElite, preset.particles);
      }
      this.prevHp.set(m.id, m.hp);
    }

    // Update snapshot for next tick + detect disappearing monsters (server drops dead ones)
    for (let i = 0; i < monsters.length; i++) {
      const m = monsters[i];
      let snap = this.prevMonsterSnapshot.get(m.id);
      if (!snap) {
        snap = { x: 0, y: 0, type: m.type, isBoss: false, facing: m.facing, isElite: false };
        this.prevMonsterSnapshot.set(m.id, snap);
      }
      // Tile coordinates of the drawn (interpolated) body when known.
      const drawn = this.prevEntityPositions.get(m.id);
      snap.x = drawn ? drawn.x : m.position.x;
      snap.y = drawn ? drawn.y : m.position.y;
      snap.type = m.type;
      snap.isBoss = m.type.startsWith('boss_');
      snap.facing = m.facing;
      snap.isElite = m.isElite;
    }
    // Any snapshot id that has prevHp > 0 but is missing from state.monsters = just died
    // [perf] keys() + get: `for (const [id, snap] of map)` built an entry array per monster per frame.
    for (const id of this.prevMonsterSnapshot.keys()) {
      if (state.monsters[id]) continue;
      const snap = this.prevMonsterSnapshot.get(id);
      if (!snap) continue;
      const prev = this.prevHp.get(id);
      if (prev !== undefined && prev > 0) {
        this.onMonsterDeath(id, snap.x, snap.y, snap.type as MonsterType, snap.facing, snap.isElite, preset.particles);
      }
      this.prevMonsterSnapshot.delete(id);
      this.prevHp.delete(id);
    }

    // Clean up
    for (const id of this.prevHp.keys()) {
      if (!state.players[id] && !state.monsters[id]) {
        this.prevHp.delete(id);
      }
    }
  }

  /** Tick & render dying entity squash+spin animations (called each frame after monsters) */
  /**
   * Death animation.
   *
   * Draws the monster's own sprite collapsing rather than the generic coloured
   * ellipse this used to be — the previous version deleted the creature's
   * identity the instant it died, so a boss and a rat vanished the same way.
   * Behaviour splits by archetype: soft bodies splat, skeletons crumble, fliers
   * drop, everything else tips over and sinks.
   */
  private updateAndRenderDyingEntities(ctx: CanvasRenderingContext2D, camX: number, camY: number, dt: number): void {
    const dtMs = dt * 1000;
    for (let i = this.dyingEntities.length - 1; i >= 0; i--) {
      const d = this.dyingEntities[i];
      d.elapsed += dtMs;
      if (d.elapsed >= d.duration) {
        this.dyingEntities[i] = this.dyingEntities[this.dyingEntities.length - 1];
        this.dyingEntities.pop();
        continue;
      }

      const t = d.elapsed / d.duration;
      const stats = MONSTER_STATS[d.type as MonsterType];
      const size = TILE_SIZE * (stats?.size ?? 1);
      const sx = Math.round(d.x - camX);
      const sy = Math.round(d.y - camY);

      // Archetype-specific collapse
      let scaleX = 1;
      let scaleY = 1;
      let rot = 0;
      let dropY = 0;
      let jitter = 0;

      switch (d.type) {
        case 'slime':
        case 'lava_slime': {
          // Soft body: splats outward and flattens, no rotation.
          scaleX = 1 + t * 0.9;
          scaleY = Math.max(0, 1 - t * 1.25);
          break;
        }
        case 'skeleton':
        case 'bone_mage':
        case 'dark_knight': {
          // Bone: shudders apart in place rather than tipping.
          jitter = (1 - t) * 1.5;
          scaleY = Math.max(0, 1 - t * 0.85);
          scaleX = 1 - t * 0.15;
          break;
        }
        case 'bat':
        case 'frost_spirit':
        case 'fire_imp':
        case 'wraith':
        case 'phantom': {
          // Airborne / incorporeal: falls and spins out.
          dropY = t * t * size * 0.8;
          rot = d.tipDir * t * 1.6;
          scaleX = 1 - t * 0.3;
          scaleY = 1 - t * 0.3;
          break;
        }
        default: {
          // Tips over and sinks into the floor.
          rot = d.tipDir * t * (Math.PI / 2.4);
          scaleY = Math.max(0, 1 - t * 0.55);
          scaleX = 1 + t * 0.18;
          break;
        }
      }

      // Bosses collapse slowly and stay upright — they sink, they do not topple.
      if (d.isBoss) {
        rot = 0;
        scaleX = 1 + t * 0.25;
        scaleY = Math.max(0, 1 - t * 0.7);
      }

      const alpha = t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3;

      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      // Pivot at the feet so the collapse settles onto the ground.
      ctx.translate(sx + (jitter ? shiver(this.nowMs, sx + sy * 3) * jitter * 2 : 0), sy + dropY + size / 2);
      if (rot !== 0) ctx.rotate(rot);
      ctx.scale(scaleX, scaleY);
      ctx.translate(-size / 2, -size);

      this.sprites.drawMonster(
        ctx, 0, 0, d.type as MonsterType, d.facing, this.animFrame,
        // Flash white for the first beat, then the plain sprite fades out.
        t < 0.18, false, d.isElite,
        false, false, false, 0, 0, 0,
      );
      ctx.restore();
      ctx.globalAlpha = 1;
    }
  }

  /** Clean up resources */
  /** The hero can take the stairs from here (same reach as the server). Chests open by touch: no prompt. */
  private stairsInReach(state: GameState, pos: { x: number; y: number }): boolean {
    const tiles = state.dungeon.tiles;
    const fx = footTileX(pos), fy = footTileY(pos);
    for (let ty = fy - 2; ty <= fy + 2; ty++) {
      for (let tx = fx - 2; tx <= fx + 2; tx++) {
        if (tiles[ty]?.[tx] === 'stairs' && footNearTile(pos, tx, ty, TILE_INTERACT_RADIUS)) return true;
      }
    }
    return false;
  }

  /** "Aşağı İn" above the hero, with the player's own key (no key cap on touch: the button is there). */
  private drawStairsPrompt(ctx: CanvasRenderingContext2D, x: number, y: number): void {
    const iy = Math.floor(y + Math.sin(this.animFrame * 0.12) * 1.2); // [calm-guide] was a quick 4 px bob
    const ix = Math.floor(x);
    ctx.globalAlpha = (0.5 + Math.sin(this.animFrame * 0.12) * 0.12) * 0.55;
    ctx.fillStyle = STAIRS_ACCENT;
    ctx.beginPath();
    ctx.ellipse(ix, iy, 22, 9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    this.worldText.push(TextKind.Prompt, ix, iy, 4.2, 'Aşağı İn', STAIRS_ACCENT, '#05060b', 1, this.touchHint ? '' : liveKeyCaps().interact);
    ctx.globalAlpha = 0.8;
    ctx.fillRect(ix - 1, iy + 7, 3, 3);
    ctx.fillRect(ix, iy + 10, 1, 2);
    ctx.globalAlpha = 1;
  }

  destroy(): void {
    this.resizeObs?.disconnect();
    this.resizeObs = null;
    if (this.frameLayer) { this.offscreen.remove(); this.frameLayer = false; }
    this.particles.clear();
    this.damageNumbers.length = 0;
    this.prevHp.clear();
    this.prevEntityPositions.clear();
    this.fogGradientCanvas = null;
    this.visionFalloffCanvas = null;
    this.grainCanvas = null;
    this.torchPositions = [];
    this.clearDecorations();
  }
}

const FIELD_DASH: number[] = [3, 4];
/**
 * [skill-fx] A lasting ability field on the floor (Buz Fırtınası, Şifa Dalgası):
 * soft additive glow, a bright rim and a dashed ring turning inside it. No allocation.
 */
function drawAuraField(
  ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, t: number,
  glowC: string, rimC: string, dashC: string,
): void {
  const pulse = 1 + Math.sin(t * 0.005) * 0.04;
  const rr = r * pulse;
  const prevOp = ctx.globalCompositeOperation;
  const prevW = ctx.lineWidth;
  const glow = glowSprite(glowC);
  ctx.globalCompositeOperation = 'lighter';
  if (glow) {
    ctx.globalAlpha = 0.2;
    ctx.drawImage(glow, cx - rr * 1.25, cy - rr * 1.05, rr * 2.5, rr * 2.1);
  }
  ctx.globalCompositeOperation = prevOp;
  ctx.globalAlpha = 0.55;
  ctx.strokeStyle = rimC;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rr, rr * 0.82, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 0.45;
  ctx.strokeStyle = dashC;
  ctx.setLineDash(FIELD_DASH);
  ctx.lineDashOffset = -t * 0.012;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rr * 0.72, rr * 0.72 * 0.82, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash(NO_DASH);
  ctx.lineDashOffset = 0;
  ctx.lineWidth = prevW;
  ctx.globalAlpha = 1;
}
