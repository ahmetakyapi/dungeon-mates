// ==========================================
// Dungeon Mates — Dilek Kuyusu ([well])
//
// Canavarsız oda; ortadaki kuyuya etkileşimle altın atan bir dilek tutar
// (shared/rooms.ts WELL_TUNING): takıma şifa, güç küresi, katlanmış altın,
// herkese tılsım teklifi ya da sessizlik. Oda başına `wishes` dilek, sonra kuyu
// kurur (featureUsed). Merdiveni kilitlemez; botlar dilek tutmaz. Sonuç
// `game:floor_note` (`kind: 'well'`) ile duyurulur.
// ==========================================

import type { DungeonRoom, FloorNotePayload, PowerUpId, Vec2 } from '../shared/types';
import { WELL_TUNING, rollWellOutcome, wellWishCost } from '../shared/types';
import type { Player } from './entities/Player';

export interface WellHost {
  readonly players: Map<string, Player>;
  /** Katın altın yığını (zorluk ve sefer çarpanlarıyla). */
  goldValue(): number;
  spawnLoot(type: 'gold', pos: Vec2, value: number): void;
  dropOrb(pos: Vec2, kind?: PowerUpId): boolean;
  offerRelicsToAll(): void;
  emit(note: FloorNotePayload): void;
}

export class WellDirector {
  constructor(private readonly host: WellHost) {}

  /** Bir dileğin bedeli (istemci RoomStatus da aynı formülü gösterir). */
  cost(): number {
    return wellWishCost(this.host.goldValue());
  }

  /** Katın kuyularına bedeli yazar: istemci ipucunda gösterir, kural da aynı sayıyı alır. */
  onFloorGenerated(rooms: readonly DungeonRoom[]): void {
    const cost = this.cost();
    for (const r of rooms) if (r.category === 'well') r.wellCost = cost;
  }

  /** `player` kuyuya altın atar. Altını yetmezse yalnız duyurur. */
  wish(room: DungeonRoom, player: Player): void {
    if (room.featureUsed || player.state.isBot) return;
    const cost = room.wellCost ?? this.cost();
    const id = player.state.id;
    if (player.state.gold < cost) {
      this.host.emit({ kind: 'well', well: 'poor', amount: cost, playerId: id });
      return;
    }
    player.state.gold -= cost;
    room.wellWishes = (room.wellWishes ?? 0) + 1;
    if (room.wellWishes >= WELL_TUNING.wishes) room.featureUsed = true;

    const at = { x: room.centerX + 0.5, y: room.centerY + 0.5 };
    const outcome = rollWellOutcome(Math.random());
    switch (outcome) {
      case 'heal':
        for (const p of this.host.players.values()) {
          if (!p.state.alive) continue;
          p.state.hp = Math.min(p.state.maxHp, p.state.hp + Math.ceil(p.state.maxHp * WELL_TUNING.healFrac));
        }
        break;
      case 'orb':
        // Kuyunun bir karo altında, yol üstünde.
        if (!this.host.dropOrb({ x: at.x, y: at.y + 1.4 })) this.payGold(at, cost);
        break;
      case 'gold':
        this.payGold(at, cost);
        break;
      case 'relic':
        this.host.offerRelicsToAll();
        break;
      case 'silent':
        break;
    }
    this.host.emit({ kind: 'well', well: outcome, amount: cost, playerId: id });
  }

  private payGold(at: Vec2, cost: number): void {
    const mult = WELL_TUNING.goldReturnMin + Math.random() * (WELL_TUNING.goldReturnMax - WELL_TUNING.goldReturnMin);
    const pile = Math.max(1, Math.round((cost * mult) / 3));
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.5;
      this.host.spawnLoot('gold', { x: at.x + Math.cos(a) * 1.3, y: at.y + Math.sin(a) * 1.1 + 0.3 }, pile);
    }
  }
}
