// ==========================================
// Dungeon Mates — Sınıf yeteneği görselleri (Haydut, Simyacı)
//
// Sunucu bu yetenekler için ayrı bir olay göndermez; her şey durum farkından
// okunur. Bir şişe mermisi listeden kaybolduysa düştüğü yerde patlamıştır, yeni
// bir asit alanı belirdiyse sıçramıştır, fitilli karışım yok olduysa
// patlamıştır, bir Haydut'un yeteneği yeni aktifleştiyse atılmıştır. Böylece ağ
// protokolü büyümez ve geç bağlanan bir istemci de doğru şeyi görür.
//
// GameRenderer buradan üç şey çağırır: update (kenar tespiti), renderGround
// (alanlar — varlıkların altına), renderGhosts (atılma hayaletleri).
// ==========================================

import type { Direction, GameState, GroundZoneKind, PlayerState, ProjectileState } from '../../../shared/types';
import { TILE_SIZE } from '../../../shared/types';
import { SoundManager } from '../audio/SoundManager';
import type { ParticleSystem } from './ParticleSystem';
import type { SpriteRenderer } from './SpriteRenderer';
import type { Camera } from './Camera';
import { drawGroundZone } from './ClassSprites';

type PlayerTrack = { x: number; y: number; ability: boolean; ult: number };
type FlaskTrack = { x: number; y: number; seen: number };
type ZoneTrack = { x: number; y: number; radius: number; kind: GroundZoneKind; seen: number };
type Ghost = { active: boolean; x: number; y: number; facing: Direction; life: number; maxLife: number };

const GHOST_COUNT = 6;
const GHOST_LIFE = 0.34; // seconds

export type ClassFxHooks = {
  /** Screen flash + scorch decal for the big blast; owned by GameRenderer. */
  onBrewBlast(worldX: number, worldY: number, radiusPx: number): void;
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
      this.ghosts.push({ active: false, x: 0, y: 0, facing: 'down', life: 0, maxLife: GHOST_LIFE });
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
        track = { x: p.position.x, y: p.position.y, ability: p.abilityActive, ult: p.ultimateCooldownTicks };
        this.players.set(p.id, track);
        continue;
      }
      if (p.class === 'rogue' && p.alive) {
        if (p.abilityActive && !track.ability) {
          this.spawnDash(track.x, track.y, p.position.x, p.position.y, p.facing, particlesOn);
          this.sound()?.playShadowStep();
          if (p.id === localPlayerId) this.camera.shake(1.6, 140);
        }
        // Ultimate cooldown jumping up from zero = Bıçak Fırtınası just went off.
        if (p.ultimateCooldownTicks > track.ult + 100) this.sound()?.playBladeStorm();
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
      if (particlesOn && animFrame % 2 === 0) {
        this.particles.emitFlaskTrail(proj.position.x * TILE_SIZE, proj.position.y * TILE_SIZE - 4);
      }
    }
    for (const [id, track] of this.flasks) {
      if (track.seen === stamp) continue;
      const wx = track.x * TILE_SIZE;
      const wy = track.y * TILE_SIZE;
      if (this.camera.isVisible(wx - 16, wy - 16, 32, 32)) {
        if (particlesOn) this.particles.emitFlaskBurst(wx, wy);
        this.sound()?.playFlaskBurst();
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
          track = { x: z.position.x, y: z.position.y, radius: z.radius, kind: z.kind, seen: stamp };
          this.zones.set(id, track);
          const wx = z.position.x * TILE_SIZE;
          const wy = z.position.y * TILE_SIZE;
          if (z.kind === 'acid') {
            if (particlesOn) this.particles.emitAcidSplash(wx, wy, z.radius * TILE_SIZE);
            this.sound()?.playAcidPool();
          } else {
            this.sound()?.playFlaskThrow();
          }
        }
        track.seen = stamp;
        if (z.kind === 'acid' && particlesOn && animFrame % 5 === 0) {
          this.particles.emitAcidFume(z.position.x * TILE_SIZE, z.position.y * TILE_SIZE, z.radius * TILE_SIZE);
        }
      }
    }
    if (this.zones.size > 0) {
      for (const [id, track] of this.zones) {
        if (track.seen === stamp) continue;
        if (track.kind === 'brew') {
          const wx = track.x * TILE_SIZE;
          const wy = track.y * TILE_SIZE;
          const rpx = track.radius * TILE_SIZE;
          if (particlesOn) this.particles.emitBrewBlast(wx, wy, rpx);
          this.sound()?.playBrewBlast();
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

  private spawnDash(fromX: number, fromY: number, toX: number, toY: number, facing: Direction, particlesOn: boolean): void {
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
      // Ghosts nearer the start fade first, so the trail collapses toward the rogue.
      g.maxLife = GHOST_LIFE * (0.55 + t * 0.6);
      g.life = g.maxLife;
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
      drawGroundZone(ctx, z, Math.floor(wx - camX), Math.floor(wy - camY), animFrame);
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
      this.sprites.drawPlayer(
        ctx, Math.floor(g.x * TILE_SIZE - camX), Math.floor(g.y * TILE_SIZE - camY),
        'rogue', g.facing, true, animFrame, false, false, false, false, false, 0, true,
      );
    }
    ctx.globalAlpha = 1;
  }
}
