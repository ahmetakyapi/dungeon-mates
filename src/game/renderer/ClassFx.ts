// ==========================================
// Dungeon Mates — Sınıf yeteneği görselleri (Haydut, Simyacı)
//
// Sunucu bu yetenekler için ayrı bir olay göndermez; her şey durum farkından
// okunur. Bir şişe mermisi listeden kaybolduysa düştüğü yerde patlamıştır, yeni
// bir asit alanı belirdiyse sıçramıştır, fitilli karışım yok olduysa
// patlamıştır, bir Haydut'un yeteneği yeni aktifleştiyse atılmıştır. Böylece ağ
// protokolü büyümez ve geç bağlanan bir istemci de doğru şeyi görür.
//
// GameRenderer buradan dört şey çağırır: update (kenar tespiti), renderGround
// (alanlar — varlıkların altına), renderGhosts (atılma hayaletleri),
// renderOverlays (varlıkların üstündeki işaretler). İkinci yeteneklerin
// (sağ tık / C) çizimleri ve parçacıkları SkillFx.ts'te.
// ==========================================

import type { Direction, GameState, GroundZoneKind, MonsterState, PlayerState, ProjectileState } from '../../../shared/types';
import { HERO_ACTION, setHeroSkin } from './HeroSprites';
import { cosmeticIndex } from '../../../shared/cosmetics';
import { TILE_SIZE, CHAIN_LENGTH } from '../../../shared/types';
import { SoundManager } from '../audio/SoundManager';
import type { ParticleSystem } from './ParticleSystem';
import type { SpriteRenderer } from './SpriteRenderer';
import type { Camera } from './Camera';
import { drawGroundZone } from './ClassSprites';
import {
  GROUND_OFFSET_X, GROUND_OFFSET_Y,
  drawAmbushMark, drawBlindMark, drawEmpoweredHalo, drawTechTrail, drawEmpoweredMark, drawRootMark, drawSkillZone, drawWard,
  drawShadowMark, drawFocusAura, drawGuardFlash, drawFinisherHalo, emitPerfectDodge, emitParry,
  emitBlink, emitEmber, emitFrostBurst, emitPuff, emitQuake, emitSmokeBurst, emitSnareSnap, emitWard, emitWardBreak,
} from './SkillFx';

type PlayerTrack = { x: number; y: number; ability: boolean; ult: number; barrier: number; focus: number; dashing: boolean; dashX: number; dashY: number };
type FlaskTrack = { x: number; y: number; seen: number };
type ZoneTrack = { x: number; y: number; radius: number; kind: GroundZoneKind; seen: number; phase: number };
/** `skin` / `weapon`: the rogue's own look and weapon, so the afterimage matches the hero. */
type Ghost = { active: boolean; x: number; y: number; facing: Direction; life: number; maxLife: number; skin: number; weapon: string | undefined };

const GHOST_COUNT = 6;
const GHOST_LIFE = 0.34; // seconds
/** Hamleler: a finisher in flight is ringed in this warm white. */
const FINISHER_HALO = '#fde68a';

export type ClassFxHooks = {
  /** Screen flash + scorch decal for the big blast; owned by GameRenderer. */
  onBrewBlast(worldX: number, worldY: number, radiusPx: number): void;
  /** Hamleler: Kusursuz Kaçış / Savuşturma landed — ring, glint, hitstop for the local hero. */
  onMove(kind: 'perfect' | 'parry', worldX: number, worldY: number, mine: boolean): void;
  /** [skill-fx] Gölge Adımı: a cut along the dash path (world px, body centre). */
  onDash(fromX: number, fromY: number, toX: number, toY: number): void;
};

export class ClassFx {
  private readonly players: Map<string, PlayerTrack> = new Map();
  private readonly flasks: Map<string, FlaskTrack> = new Map();
  private readonly zones: Map<string, ZoneTrack> = new Map();
  private readonly ghosts: Ghost[] = [];
  private stamp = 0;
  private floor = -1;

  constructor(
    private readonly particles: ParticleSystem,
    private readonly sprites: SpriteRenderer,
    private readonly camera: Camera,
    private readonly hooks: ClassFxHooks,
  ) {
    for (let i = 0; i < GHOST_COUNT; i++) {
      this.ghosts.push({ active: false, x: 0, y: 0, facing: 'down', life: 0, maxLife: GHOST_LIFE, skin: 0, weapon: undefined });
    }
  }

  clear(): void {
    this.players.clear();
    this.flasks.clear();
    this.zones.clear();
    for (let i = 0; i < this.ghosts.length; i++) this.ghosts[i].active = false;
  }

  private sound(): SoundManager | null {
    return typeof window === 'undefined' ? null : SoundManager.getInstance();
  }

  /** Detect edges and fire one-shot effects. Call once per rendered frame. */
  update(
    state: GameState, players: PlayerState[], projectiles: ProjectileState[],
    localPlayerId: string, animFrame: number, dt: number, particlesOn: boolean,
    /** [fps] The fixed 60 Hz emitter clock ticked this frame: the trail/zone emitters
     *  below keep their 60 Hz density at 144/240 Hz instead of 2.4-4×. */
    emit60 = true,
  ): void {
    const floor = state.dungeon.currentFloor;
    if (floor !== this.floor) {
      // A floor change wipes zones and projectiles server-side; none of those
      // disappearances are bursts.
      this.clear();
      this.floor = floor;
    }
    this.stamp += 1;
    const stamp = this.stamp;

    // --- Players: Gölge Adımı ---
    for (let i = 0; i < players.length; i++) {
      const p = players[i];
      let track = this.players.get(p.id);
      if (!track) {
        track = { x: p.position.x, y: p.position.y, ability: p.abilityActive, ult: p.ultimateCooldownTicks, barrier: p.barrierHp ?? 0, focus: p.focus ?? 0, dashing: false, dashX: 0, dashY: 0 };
        this.players.set(p.id, track);
        continue;
      }
      // Kutsal Kalkan: appearing and breaking are both read off the barrier value.
      const barrier = p.barrierHp ?? 0;
      if (barrier > 0 && track.barrier <= 0) {
        if (particlesOn) emitWard(this.particles, p.position.x * TILE_SIZE + TILE_SIZE / 2, p.position.y * TILE_SIZE + TILE_SIZE / 2);
        this.sound()?.playHolyWard(p.position.x, p.position.y);
      } else if (barrier <= 0 && track.barrier > 0 && p.alive) {
        if (particlesOn) emitWardBreak(this.particles, p.position.x * TILE_SIZE + TILE_SIZE / 2, p.position.y * TILE_SIZE + TILE_SIZE / 2);
        this.sound()?.playWardBreak(p.position.x, p.position.y);
      }
      track.barrier = barrier;
      // Hamleler: focus jumping up = a perfect dodge (mid-roll) or a parry (shield up).
      const focus = p.focus ?? 0;
      if (focus > track.focus + 1 && p.alive) {
        const cx = p.position.x * TILE_SIZE + TILE_SIZE / 2;
        const cy = p.position.y * TILE_SIZE + TILE_SIZE / 2;
        const kind = p.dodging ? 'perfect' : 'parry';
        if (particlesOn) {
          if (kind === 'perfect') emitPerfectDodge(this.particles, cx, cy); else emitParry(this.particles, cx, cy);
        }
        this.hooks.onMove(kind, cx, cy, p.id === localPlayerId);
      }
      track.focus = focus;
      if (p.class === 'rogue' && p.alive) {
        // [dash-glide] The server now glides the dash over a few ticks: sound and lean on the
        // first one, the afterimage trail once it has landed (from where it started).
        if (track.dashing && (p.knockbackTicks ?? 0) <= 0) {
          track.dashing = false;
          this.spawnDash(track.dashX, track.dashY, p.position.x, p.position.y, p.facing, particlesOn, cosmeticIndex(p.class, p.cosmetic), p.weapon);
        }
        if (p.abilityActive && !track.ability) {
          track.dashing = true;
          track.dashX = track.x;
          track.dashY = track.y;
          this.sound()?.playShadowStep(p.position.x, p.position.y);
          if (p.id === localPlayerId) {
            // [dash-feel] The view leans the way the rogue went (a punch, not a rattle).
            const ddx = p.position.x - track.x, ddy = p.position.y - track.y;
            const dl = Math.sqrt(ddx * ddx + ddy * ddy);
            if (dl > 0.3) this.camera.punch(ddx / dl, ddy / dl, 4, 0.82);
            this.camera.shake(1, 110);
          }
        }
        // Ultimate cooldown jumping up from zero = Bıçak Fırtınası just went off.
        if (p.ultimateCooldownTicks > track.ult + 100) this.sound()?.playBladeStorm(p.position.x, p.position.y);
      }
      track.x = p.position.x;
      track.y = p.position.y;
      track.ability = p.abilityActive;
      track.ult = p.ultimateCooldownTicks;
    }

    // --- Flasks: trail while alive, burst where they vanish ---
    for (let i = 0; i < projectiles.length; i++) {
      const proj = projectiles[i];
      if (proj.type !== 'flask') continue;
      let track = this.flasks.get(proj.id);
      if (!track) {
        track = { x: 0, y: 0, seen: 0 };
        this.flasks.set(proj.id, track);
      }
      track.x = proj.position.x;
      track.y = proj.position.y;
      track.seen = stamp;
      if (particlesOn && emit60 && animFrame % 2 === 0) {
        this.particles.emitFlaskTrail(proj.position.x * TILE_SIZE, proj.position.y * TILE_SIZE - 4);
      }
    }
    for (const id of this.flasks.keys()) { // [perf] no entry arrays
      const track = this.flasks.get(id);
      if (!track || track.seen === stamp) continue;
      const wx = track.x * TILE_SIZE;
      const wy = track.y * TILE_SIZE;
      if (this.camera.isVisible(wx - 16, wy - 16, 32, 32)) {
        if (particlesOn) this.particles.emitFlaskBurst(wx, wy);
        this.sound()?.playFlaskBurst(track.x, track.y);
      }
      this.flasks.delete(id);
    }

    // --- Zones ---
    const zones = state.zones;
    if (zones) {
      for (const id in zones) {
        const z = zones[id];
        let track = this.zones.get(id);
        if (!track) {
          track = { x: z.position.x, y: z.position.y, radius: z.radius, kind: z.kind, seen: stamp, phase: z.phase ?? 0 };
          this.zones.set(id, track);
          const wx = z.position.x * TILE_SIZE;
          const wy = z.position.y * TILE_SIZE;
          if (z.kind === 'acid') {
            if (particlesOn) this.particles.emitAcidSplash(wx, wy, z.radius * TILE_SIZE);
            this.sound()?.playAcidPool(z.position.x, z.position.y);
          } else if (z.kind === 'brew') {
            this.sound()?.playFlaskThrow(z.position.x, z.position.y);
          } else {
            this.onSkillZoneSpawn(z.kind, z.ownerId === localPlayerId, wx + GROUND_OFFSET_X, wy + GROUND_OFFSET_Y, z.radius * TILE_SIZE, particlesOn);
          }
        }
        track.seen = stamp;
        // A waiting trap that has just snapped shut.
        if (z.kind === 'snare' && (z.phase ?? 0) === 1 && track.phase === 0) {
          track.phase = 1;
          const wx = z.position.x * TILE_SIZE + GROUND_OFFSET_X;
          const wy = z.position.y * TILE_SIZE + GROUND_OFFSET_Y;
          if (this.camera.isVisible(wx - 40, wy - 40, 80, 80)) {
            if (particlesOn) emitSnareSnap(this.particles, wx, wy, z.radius * TILE_SIZE);
            this.sound()?.playTrapSnap(z.position.x, z.position.y);
          }
        }
        if (z.kind === 'ember' && particlesOn && emit60 && animFrame % 4 === 0) {
          emitEmber(this.particles, z.position.x * TILE_SIZE + GROUND_OFFSET_X, z.position.y * TILE_SIZE + GROUND_OFFSET_Y, z.radius * TILE_SIZE);
        }
        if (z.kind === 'acid' && particlesOn && emit60 && animFrame % 5 === 0) {
          this.particles.emitAcidFume(z.position.x * TILE_SIZE, z.position.y * TILE_SIZE, z.radius * TILE_SIZE);
        }
      }
    }
    if (this.zones.size > 0) {
      for (const id of this.zones.keys()) {
        const track = this.zones.get(id);
        if (!track || track.seen === stamp) continue;
        if (track.kind === 'brew') {
          const wx = track.x * TILE_SIZE;
          const wy = track.y * TILE_SIZE;
          const rpx = track.radius * TILE_SIZE;
          if (particlesOn) this.particles.emitBrewBlast(wx, wy, rpx);
          this.sound()?.playBrewBlast(track.x, track.y);
          this.hooks.onBrewBlast(wx, wy, rpx);
        }
        this.zones.delete(id);
      }
    }

    // --- Ghost decay ---
    for (let i = 0; i < this.ghosts.length; i++) {
      const g = this.ghosts[i];
      if (!g.active) continue;
      g.life -= dt;
      if (g.life <= 0) g.active = false;
    }
  }

  /** One-shot particles and sound for a second-skill zone that has just appeared. */
  private onSkillZoneSpawn(kind: GroundZoneKind, mine: boolean, wx: number, wy: number, rpx: number, particlesOn: boolean): void {
    // Off-screen casts stay silent, the same rule flask bursts follow.
    if (!this.camera.isVisible(wx - rpx, wy - rpx, rpx * 2, rpx * 2)) return;
    const snd = this.sound();
    // World position in tiles, for panning.
    const tx = wx / TILE_SIZE;
    const ty = wy / TILE_SIZE;
    switch (kind) {
      case 'quake':
        if (particlesOn) emitQuake(this.particles, wx, wy, rpx);
        snd?.playGroundSlam(tx, ty);
        this.camera.shake(mine ? 3.2 : 1.6, 200);
        break;
      case 'ember':
        if (particlesOn) emitBlink(this.particles, wx, wy, false);
        break;
      case 'blink':
        if (particlesOn) emitBlink(this.particles, wx, wy, true);
        snd?.playBlink(tx, ty);
        break;
      case 'snare':
        snd?.playTrapSet(tx, ty);
        break;
      case 'smoke':
        if (particlesOn) emitSmokeBurst(this.particles, wx, wy, rpx);
        snd?.playSmokeBomb(tx, ty);
        break;
      case 'frost':
        if (particlesOn) emitFrostBurst(this.particles, wx, wy, rpx);
        snd?.playFrostFlask(tx, ty);
        break;
      case 'puff':
        if (particlesOn) emitPuff(this.particles, wx, wy, rpx);
        snd?.playPotionPuff(tx, ty);
        break;
      // Hamleler: Kaynatma and Işık Patlaması.
      case 'catalyst':
        if (particlesOn) emitPuff(this.particles, wx, wy, rpx);
        snd?.playAcidPool(tx, ty);
        break;
      case 'ward_burst':
        if (particlesOn) emitWardBreak(this.particles, wx, wy);
        snd?.playHolyWard(tx, ty);
        if (mine) this.camera.shake(2, 160);
        break;
      default:
        break;
    }
  }

  private spawnDash(
    fromX: number, fromY: number, toX: number, toY: number, facing: Direction, particlesOn: boolean, skin: number, weapon: string | undefined,
  ): void {
    const dx = toX - fromX;
    const dy = toY - fromY;
    // A step with no travel (dashed straight into a wall) leaves nothing behind.
    if (dx * dx + dy * dy < 0.2) return;
    const n = this.ghosts.length;
    for (let i = 0; i < n; i++) {
      const g = this.ghosts[i];
      const t = i / n;
      g.active = true;
      g.x = fromX + dx * t;
      g.y = fromY + dy * t;
      g.facing = facing;
      g.skin = skin;
      g.weapon = weapon;
      // Ghosts nearer the start fade first, so the trail collapses toward the rogue.
      g.maxLife = GHOST_LIFE * (0.55 + t * 0.6);
      g.life = g.maxLife;
    }
    {
      const h = TILE_SIZE / 2;
      this.hooks.onDash(fromX * TILE_SIZE + h, fromY * TILE_SIZE + h, toX * TILE_SIZE + h, toY * TILE_SIZE + h);
    }
    if (particlesOn) {
      const h = TILE_SIZE / 2;
      this.particles.emitShadowStep(
        fromX * TILE_SIZE + h, fromY * TILE_SIZE + h, toX * TILE_SIZE + h, toY * TILE_SIZE + h,
      );
    }
  }

  /** Zones — drawn on the floor, under loot, monsters and players. */
  renderGround(ctx: CanvasRenderingContext2D, state: GameState, camX: number, camY: number, animFrame: number): void {
    const zones = state.zones;
    if (!zones) return;
    for (const id in zones) {
      const z = zones[id];
      const wx = z.position.x * TILE_SIZE;
      const wy = z.position.y * TILE_SIZE;
      const rpx = z.radius * TILE_SIZE + 4;
      if (!this.camera.isVisible(wx - rpx, wy - rpx, rpx * 2, rpx * 2)) continue;
      if (z.kind === 'acid' || z.kind === 'brew') {
        drawGroundZone(ctx, z, Math.floor(wx - camX), Math.floor(wy - camY), animFrame);
      } else {
        drawSkillZone(ctx, z, Math.floor(wx - camX) + GROUND_OFFSET_X, Math.floor(wy - camY) + GROUND_OFFSET_Y, animFrame);
      }
    }
    ctx.globalAlpha = 1;
  }

  /**
   * Marks that sit on top of entities: the Kutsal Kalkan shell, a primed ambush,
   * the mage's waiting empowered fireball, roots and blindness on monsters, and
   * the halo of an empowered fireball in flight. Drawn after the players.
   */
  renderOverlays(
    ctx: CanvasRenderingContext2D, players: PlayerState[], monsters: MonsterState[], projectiles: ProjectileState[],
    camX: number, camY: number, animFrame: number,
  ): void {
    for (let i = 0; i < monsters.length; i++) {
      const m = monsters[i];
      if (!m.alive) continue;
      const rooted = (m.rootTicks ?? 0) > 0;
      const blind = (m.blindTicks ?? 0) > 0;
      const mark = m.markTicks ?? 0;
      if (!rooted && !blind && mark <= 0) continue;
      const wx = m.position.x * TILE_SIZE;
      const wy = m.position.y * TILE_SIZE;
      if (!this.camera.isVisible(wx - 8, wy - 8, 48, 48)) continue;
      const size = m.type.startsWith('boss_') ? TILE_SIZE * 2 : TILE_SIZE;
      const sx = Math.floor(wx - camX);
      const sy = Math.floor(wy - camY);
      if (rooted) drawRootMark(ctx, sx, sy, size, animFrame);
      if (blind) drawBlindMark(ctx, sx, sy, size, animFrame);
      if (mark > 0) drawShadowMark(ctx, sx, sy, size, animFrame, mark);
    }
    for (let i = 0; i < players.length; i++) {
      const p = players[i];
      if (!p.alive) continue;
      const barrier = (p.barrierHp ?? 0) > 0;
      const focus = (p.focus ?? 0) > 0;
      const guard = (p.guard ?? 0) > 0;
      if (!barrier && !p.ambushReady && !p.empoweredNext && !focus && !guard) continue;
      const wx = p.position.x * TILE_SIZE;
      const wy = p.position.y * TILE_SIZE;
      if (!this.camera.isVisible(wx - 8, wy - 8, 32, 32)) continue;
      const sx = Math.floor(wx - camX);
      const sy = Math.floor(wy - camY);
      if (barrier) drawWard(ctx, sx, sy, animFrame);
      if (p.ambushReady) drawAmbushMark(ctx, sx, sy, animFrame);
      if (p.empoweredNext) drawEmpoweredMark(ctx, sx, sy, animFrame);
      if (focus) drawFocusAura(ctx, sx, sy, animFrame);
      if (guard) drawGuardFlash(ctx, sx, sy, animFrame);
    }
    for (let i = 0; i < projectiles.length; i++) {
      const proj = projectiles[i];
      const finisher = (proj.chain ?? 0) >= CHAIN_LENGTH && proj.type !== 'sword_slash' && proj.type !== 'dagger_slash';
      if (!proj.empowered && !finisher && !proj.tech) continue;
      const psx = Math.floor(proj.position.x * TILE_SIZE - camX);
      const psy = Math.floor(proj.position.y * TILE_SIZE - camY);
      if (proj.tech) drawTechTrail(ctx, psx, psy, proj.direction.x, proj.direction.y, proj.tech, animFrame);
      if (proj.tech === 'lance') continue;
      if (proj.empowered) drawEmpoweredHalo(ctx, psx, psy, animFrame);
      else drawFinisherHalo(ctx, psx, psy, animFrame, FINISHER_HALO);
    }
    ctx.globalAlpha = 1;
  }

  /** Dash afterimages — drawn just before the players. */
  renderGhosts(ctx: CanvasRenderingContext2D, camX: number, camY: number, animFrame: number): void {
    for (let i = 0; i < this.ghosts.length; i++) {
      const g = this.ghosts[i];
      if (!g.active) continue;
      const k = g.life / g.maxLife;
      ctx.globalAlpha = 0.5 * k;
      setHeroSkin(g.skin);
      this.sprites.drawPlayer(
        ctx, Math.floor(g.x * TILE_SIZE - camX), Math.floor(g.y * TILE_SIZE - camY),
        'rogue', g.facing, true, animFrame, false, false, false, false, false, 0, true,
        g.weapon, HERO_ACTION.attack, 1,
      );
    }
    setHeroSkin(0);
    ctx.globalAlpha = 1;
  }
}
