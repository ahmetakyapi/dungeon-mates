/**
 * [loot] Ganimet akışı: oto toplama mıknatısı, silahın kendiliğinden kuşanılması ve
 * silah envanteri. Sayılar `shared/loot.ts` (`LOOT_MAGNET`) ve `shared/weapons.ts`
 * (`WEAPON_PICKUP_RADIUS`, `WEAPON_AUTO_EQUIP`, `WEAPON_BAG_SIZE`).
 *
 * - Mıknatıs: ayaktaki insanın yakınındaki altın/iksir/güçlendirme ona doğru kayar;
 *   alma yine GameRoom'un olağan döngüsünde (`Player.tryPickupLoot`). İksir doluyken
 *   çekilmez ve alınmaz (`lootWanted`).
 * - Silah: sınıfının ve sana ait (co-op zarı sürmüyor, başkasına ayrılmamış:
 *   `CoopDirector.mayTakeLoot`) bir silahın yanına yürüyünce alınır. Elindekinden iyiyse
 *   (`isWeaponUpgrade`) kuşanılır, eskisi envantere; değilse envantere girer. Yere bir
 *   şey bırakılmaz. Botlar kendiliğinden almaz (eskisi gibi).
 * - Envanter: `player:equip_weapon` ile envanterdeki silah elindekiyle yer değiştirir.
 * Sıcak döngü: bellek ayırmaz (tampon dizi), en çok 4 oyuncu.
 */

import {
  LOOT_MAGNET,
  WEAPON_AUTO_EQUIP,
  WEAPON_BAG_SIZE,
  WEAPON_BY_ID,
  WEAPON_PICKUP_RADIUS,
  WEAPON_SWAP_COOLDOWN_TICKS,
  isWeaponUpgrade,
  lootWanted,
  sanitizeWeaponBag,
} from '../shared/types';
import type { LootState, Vec2 } from '../shared/types';
import type { Player } from './entities/Player';

export interface LootHost {
  readonly loot: Map<string, LootState>;
  readonly players: Map<string, Player>;
  getTick(): number;
  /** [coop] zar sürüyor / başkasına ayrılmış mı? */
  mayTakeLoot(player: Player, lootId: string): boolean;
  /** Silah değişti: evrim elindeki silahı izler (`RelicEffects.checkEvolution`). */
  onWeaponChanged(player: Player): void;
  spawnWeaponLoot(weaponId: string, position: Vec2): void;
}

const removeBuf: string[] = [];

function canCollect(p: Player): boolean {
  return p.state.alive && !p.ghost && !p.state.isBot;
}

export class LootDirector {
  /** Çekilen eşyanın bu tickteki hızı (karo/tick). */
  private readonly pull = new Map<string, number>();
  /** Yerdeki silahın ilk görüldüğü tick (kendiliğinden alma `minAgeTicks` bekler). */
  private readonly born = new Map<string, number>();

  constructor(private readonly host: LootHost) {}

  /** Yeni kat / yeni sefer. */
  reset(): void {
    this.pull.clear();
    this.born.clear();
  }

  /** Her tick, GameRoom'un ganimet alma döngüsünden hemen önce. */
  update(): void {
    this.magnet();
    this.autoEquip();
  }

  // -------------------------------------------------------------------------
  // Mıknatıs
  // -------------------------------------------------------------------------

  private magnet(): void {
    const r2 = LOOT_MAGNET.radius * LOOT_MAGNET.radius;
    for (const [id, item] of this.host.loot) {
      if (item.type === 'weapon') continue;
      let best: Player | null = null;
      let bestSq = r2;
      for (const p of this.host.players.values()) {
        if (!canCollect(p) || !lootWanted(item.type, p.state)) continue;
        const dx = p.state.position.x - item.position.x;
        const dy = p.state.position.y - item.position.y;
        const dSq = dx * dx + dy * dy;
        if (dSq < bestSq) { bestSq = dSq; best = p; }
      }
      // Güçlendirme paylaşılır: arkadaş ona insandan yakınsa çekilmez (yoksa insan bütün
      // Güç/Hız Artışlarını uzaktan kapar, botların hasar payı %39'dan %34'e düşüyordu).
      if (best && (item.type === 'damage_boost' || item.type === 'speed_boost') && this.mateCloser(best, item.position, bestSq)) best = null;
      if (!best) {
        if (this.pull.size > 0) this.pull.delete(id);
        continue;
      }
      const speed = (this.pull.get(id) ?? LOOT_MAGNET.startSpeed - LOOT_MAGNET.accel) + LOOT_MAGNET.accel;
      this.pull.set(id, speed);
      const dist = Math.sqrt(bestSq);
      if (dist < 1e-4) continue;
      const step = Math.min(dist, speed);
      item.position.x += ((best.state.position.x - item.position.x) / dist) * step;
      item.position.y += ((best.state.position.y - item.position.y) / dist) * step;
    }
    if (this.pull.size > this.host.loot.size + 32) {
      for (const id of this.pull.keys()) if (!this.host.loot.has(id)) this.pull.delete(id);
    }
  }

  /** `who` dışında ayaktaki biri bu noktaya `dSq`'dan yakın mı? */
  private mateCloser(who: Player, pos: { x: number; y: number }, dSq: number): boolean {
    for (const p of this.host.players.values()) {
      if (p === who || !p.state.alive || p.ghost) continue;
      const dx = p.state.position.x - pos.x;
      const dy = p.state.position.y - pos.y;
      if (dx * dx + dy * dy < dSq) return true;
    }
    return false;
  }

  // -------------------------------------------------------------------------
  // Silah: kendiliğinden alma
  // -------------------------------------------------------------------------

  private autoEquip(): void {
    const tick = this.host.getTick();
    const r2 = WEAPON_PICKUP_RADIUS * WEAPON_PICKUP_RADIUS;
    removeBuf.length = 0;
    for (const [id, item] of this.host.loot) {
      if (item.type !== 'weapon' || !item.weaponId) continue;
      const def = WEAPON_BY_ID[item.weaponId];
      if (!def) continue;
      const seen = this.born.get(id);
      if (seen === undefined) { this.born.set(id, tick); continue; }
      if (tick - seen < WEAPON_AUTO_EQUIP.minAgeTicks) continue;
      let best: Player | null = null;
      let bestSq = r2;
      for (const p of this.host.players.values()) {
        if (!canCollect(p) || p.state.class !== def.class) continue;
        const dx = p.state.position.x - item.position.x;
        const dy = p.state.position.y - item.position.y;
        const dSq = dx * dx + dy * dy;
        if (dSq > bestSq) continue;
        if (!this.host.mayTakeLoot(p, id)) continue;
        bestSq = dSq;
        best = p;
      }
      if (best && this.giveWeapon(best, def.id)) removeBuf.push(id);
    }
    for (const id of removeBuf) { this.host.loot.delete(id); this.born.delete(id); }
    if (this.born.size > 16) {
      for (const id of this.born.keys()) if (!this.host.loot.has(id)) this.born.delete(id);
    }
  }

  /**
   * Oyuncu bu silahı kazanır: elindekinden iyiyse (ya da `equip`) kuşanır, eskisi
   * envantere; değilse envantere girer. Taşan en eski yuva yere bırakılır (olmaması
   * gerekir: sınıf başına üç silah). Kuşanılı ya da zaten envanterdeyse false.
   */
  giveWeapon(player: Player, weaponId: string, equip = false): boolean {
    const def = WEAPON_BY_ID[weaponId];
    if (!def || def.class !== player.state.class) return false;
    const current = player.getWeapon();
    if (current.id === def.id) return false;
    const bag = this.bagOf(player);
    if (bag.includes(def.id)) return false;
    if (equip || isWeaponUpgrade(def, current)) {
      const previous = player.equipWeapon(def.id);
      if (!previous) return false;
      bag.push(previous.id);
      player.weaponSwapReadyTick = this.host.getTick() + WEAPON_SWAP_COOLDOWN_TICKS;
      this.host.onWeaponChanged(player);
    } else {
      bag.push(def.id);
    }
    while (bag.length > WEAPON_BAG_SIZE) {
      const dropped = bag.shift();
      if (dropped) this.host.spawnWeaponLoot(dropped, player.state.position);
    }
    player.state.weaponBag = bag;
    return true;
  }

  // -------------------------------------------------------------------------
  // Envanter
  // -------------------------------------------------------------------------

  /** Envanterdeki silahı kuşan; elindeki onun yuvasına geçer. */
  equipFromBag(player: Player, raw: unknown): boolean {
    if (typeof raw !== 'string' || !player.state.alive) return false;
    const tick = this.host.getTick();
    if (tick < player.weaponSwapReadyTick) return false;
    const bag = this.bagOf(player);
    const idx = bag.indexOf(raw);
    if (idx < 0) return false;
    const previous = player.equipWeapon(raw);
    if (!previous) return false;
    bag[idx] = previous.id;
    player.state.weaponBag = bag;
    player.weaponSwapReadyTick = tick + WEAPON_SWAP_COOLDOWN_TICKS;
    this.host.onWeaponChanged(player);
    return true;
  }

  /** Envanterin temiz bir kopyası (sınıfı tutmayan ya da kuşanılı kimlik düşer). */
  bagOf(player: Player): string[] {
    return sanitizeWeaponBag(player.state.class, player.getWeapon().id, player.state.weaponBag);
  }
}
