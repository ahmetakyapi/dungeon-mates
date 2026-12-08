// ==========================================
// Dungeon Mates — Hamlelerin oda tarafı
//
// Oyuncu (`entities/Player.ts`) bir hamlenin kendi payını anında çözer — zincir
// adımı, kaçış iptali, Kusursuz Kaçış'ın odak penceresi, Savuşturma, kalkanın
// kırılması — ve odaya düşen kısmı `player.moveEvents`e yazar. Burası o kuyruğu
// her tick bir kez boşaltır: yakındaki canavarları yavaşlatır ya da sersemletir,
// Işık Patlaması'nın hasarını verir, yazıyı ("Kusursuz!", "İnfaz!") yayınlar.
// Haydut'un Gölge İşareti sayaçlarını da burası sayar.
//
// Sayıların hepsi `shared/moves.ts`'te. GameRoom yalnız bir `MoveHost` verir ve
// `update()`i çağırır.
// ==========================================

import {
  CLASS_TECH_TUNING,
  PARRY,
  PERFECT_DODGE,
  SKILL_LINKS,
  type CombatLabel,
  type GroundZoneKind,
  type Vec2,
} from '../shared/types';
import type { MoveEvent, Player } from './entities/Player';
import type { SkillHitOptions, SkillHost } from './SkillEffects';

export interface MoveHost extends SkillHost {
  /** Sıfır hasarlı, yalnız yazısı olan bir olay ("Kusursuz!"). */
  label(targetId: string, label: CombatLabel, sourceId: string): void;
  /** Kısa ömürlü görsel yer işareti (SkillEffects.addMarker). */
  marker(kind: GroundZoneKind, ownerId: string, position: Vec2, radius: number): void;
}

const WARD_OPTS: SkillHitOptions = {
  damageType: 'holy', severity: 'heavy', kx: 0, ky: 0, knockback: 4, shake: 0.5, canCrit: false,
};
const POS: Vec2 = { x: 0, y: 0 };

export class CombatMoves {
  constructor(private readonly host: MoveHost) {}

  /** Bir tick: işaret sayaçları, sonra her oyuncunun hamle olayları. */
  update(): void {
    for (const monster of this.host.monsters.values()) {
      const ms = monster.state;
      if (ms.markTicks === undefined) continue;
      if (!ms.alive || ms.markTicks <= 1) {
        ms.markTicks = undefined;
        ms.markBy = undefined;
      } else {
        ms.markTicks -= 1;
      }
    }
    for (const player of this.host.players.values()) {
      const queue = player.moveEvents;
      if (queue.length === 0) continue;
      for (let i = 0; i < queue.length; i++) this.resolve(player, queue[i]);
      queue.length = 0;
    }
  }

  private resolve(player: Player, e: MoveEvent): void {
    switch (e.kind) {
      case 'perfect': {
        // Kusursuz Kaçış: the world slows around the roll for a heartbeat.
        const r2 = PERFECT_DODGE.slowRadius * PERFECT_DODGE.slowRadius;
        for (const monster of this.host.monsters.values()) {
          if (!monster.state.alive) continue;
          const dx = monster.state.position.x - e.x;
          const dy = monster.state.position.y - e.y;
          if (dx * dx + dy * dy > r2) continue;
          monster.applySlow(PERFECT_DODGE.slowMult, PERFECT_DODGE.slowTicks);
        }
        this.host.label(player.state.id, 'perfect', player.state.id);
        return;
      }
      case 'parry': {
        // Savuşturma: whoever swung at the shield reels back, stunned.
        for (const monster of this.host.monsters.values()) {
          if (!monster.state.alive) continue;
          const dx = monster.state.position.x - e.x;
          const dy = monster.state.position.y - e.y;
          const reach = PARRY.radius + monster.getRadius();
          if (dx * dx + dy * dy > reach * reach) continue;
          monster.applyStun(PARRY.stunTicks, player.state.id);
          monster.applyKnockback(dx, dy, PARRY.knockback, 4);
        }
        this.host.label(player.state.id, 'parry', player.state.id);
        return;
      }
      case 'execute':
        this.host.label(e.targetId, 'execute', e.sourceId);
        return;
      case 'shield_bash': {
        // Kalkan İtmesi: the finisher thrown from behind the shield sends the target reeling.
        const T = CLASS_TECH_TUNING.shieldBash;
        const monster = this.host.monsters.get(e.targetId);
        if (monster?.state.alive) {
          monster.applyStun(T.stunTicks, e.sourceId);
          monster.applyKnockback(e.x - player.state.position.x, e.y - player.state.position.y, T.knockback, 5);
        }
        this.host.label(e.targetId, 'shield_bash', e.sourceId);
        return;
      }
      case 'hit_run':
        this.host.label(player.state.id, 'hit_run', player.state.id);
        return;
      case 'backstab':
      case 'leap_shot':
      case 'lance':
      case 'blessed':
      case 'frozen_acid':
        this.host.label(e.targetId, e.kind, e.sourceId);
        return;
      case 'burst':
        POS.x = e.x;
        POS.y = e.y;
        this.host.marker('ward_burst', e.sourceId, POS, e.amount);
        return;
      case 'catalyst':
        this.host.label(e.targetId, 'catalyst', e.sourceId);
        return;
      case 'ward_burst': {
        // Işık Patlaması: the broken Kutsal Kalkan bursts outward from its wearer.
        const L = SKILL_LINKS.healerWardBurst;
        const healer = this.host.findPlayer(e.sourceId);
        const damage = Math.max(1, Math.floor(e.amount * L.damageMult));
        for (const [monsterId, monster] of this.host.monsters) {
          if (!monster.state.alive) continue;
          const dx = monster.state.position.x - e.x;
          const dy = monster.state.position.y - e.y;
          const reach = L.radius + monster.getRadius();
          if (dx * dx + dy * dy > reach * reach) continue;
          WARD_OPTS.kx = dx;
          WARD_OPTS.ky = dy;
          monster.applyStun(L.stunTicks, e.sourceId);
          this.host.hitMonster(monsterId, monster, damage, healer, e.sourceId, WARD_OPTS);
        }
        POS.x = e.x;
        POS.y = e.y;
        this.host.marker('ward_burst', e.sourceId, POS, L.radius);
        this.host.label(player.state.id, 'ward_burst', e.sourceId);
        return;
      }
    }
  }
}
