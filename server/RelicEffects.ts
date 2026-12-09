// ==========================================
// Dungeon Mates — Kalıntı Yükü, sunucu tarafı
//
// Oyuncu başına build durumu (kalıntılar, lütuflar, teklif kuyruğu, yeniden
// çekme hakkı) ve kalıntıların savaştaki her etkisi burada. Sayılar
// `shared/relics.ts`'te; GameRoom yalnız birkaç kanca çağırır:
//   outgoingMult  — oyuncu kaynaklı her isabetin hasarından önce
//   onHit         — isabetten sonra (tetiklenen durum etkileri, evrimler)
//   onKill        — öldürme (patlama, zehir yayılması, geçici ruh, dost şifası)
//   tick          — her tick (ruhlar, periyodik kalkan, yakınlık bonusları)
//   offer*/pick/reroll — "üçten birini seç" akışı
//
// Her etki sunucuda hesaplanır; istemci yalnız durumu (PlayerState.relics,
// GameState.buildOffers) okuyup gösterir.
// ==========================================

import {
  BUILD_TUNING,
  EVOLUTION_TUNING,
  RELICS,
  RELIC_MAX_RANK,
  RELIC_TUNING,
  WISP_TUNING,
  boonGold,
  cardKind,
  cardPayload,
  computeBuild,
  emptyPct,
  encodeBoons,
  encodeRelics,
  evolutionFor,
  isBoonId,
  isRelicId,
  rollLevelCards,
  rollRelicCards,
  rollNewRelics,
  relicShopCost,
  TICK_RATE,
  type BoonCounts,
  type BuildOfferSource,
  type BuildOfferState,
  type BuildPct,
  type BuildStats,
  type ComputedBuild,
  type DamageType,
  type EvolutionDef,
  type RelicId,
  type RelicStack,
  type ShopItem,
} from '../shared/types';
import type { Player } from './entities/Player';
import type { Monster } from './entities/Monster';
import type { SkillHost, SkillHitOptions } from './SkillEffects';
import { botPickCard } from './BotController';

export interface RelicHost extends SkillHost {
  floor(): number;
  /** Players in the room right now (bots count). */
  partySize(): number;
  chat(playerId: string, text: string): void;
  emitBuildPick(playerId: string, cardId: string): void;
  emitEvolution(playerId: string, evolutionId: string): void;
}

type PendingOffer = { source: BuildOfferSource; cards: string[] | null; rerollable: boolean };

type Dynamic = { allies: number; attackPct: number; defense: number; damageTaken: number; crit: number; regen: number };

type BuildState = {
  relics: RelicStack[];
  boons: BoonCounts;
  build: ComputedBuild;
  queue: PendingOffer[];
  active: { source: BuildOfferSource; cards: string[]; rerollable: boolean } | null;
  seq: number;
  rerolls: number;
  /** Level picks queued or taken — owed = level - 1 - this. */
  levelPicks: number;
  picksTaken: number;
  /** pct currently folded into blessingMods (delta bookkeeping). */
  applied: Required<BuildPct>;
  dyn: Dynamic;
  evolution: EvolutionDef | null;
  wispCd: number;
  tempWisps: number[];
  barrierCd: number;
  critHealReady: number;
  /** Kan Hasadı: healing already given this tick. */
  kanTick: number;
  kanHealed: number;
  /** Dev aid applied (DM_RELICS / DM_BUILD_OFFER). */
  devSeeded?: boolean;
};

/**
 * Development aids, ignored in production: `DM_RELICS=kor_tasi:3,ejder_yuregi`
 * hands every player these relics at the start of the run; `DM_BUILD_OFFER=treasure`
 * queues one relic offer of that source (level, treasure, champion, boss, altar).
 */
const DEV_RELICS: ReadonlyArray<readonly [RelicId, number]> = (() => {
  if (process.env.NODE_ENV === 'production' || !process.env.DM_RELICS) return [];
  const out: Array<readonly [RelicId, number]> = [];
  for (const part of process.env.DM_RELICS.split(',')) {
    const [id, rank] = part.trim().split(':');
    if (isRelicId(id)) out.push([id, Math.max(1, Math.min(RELIC_MAX_RANK, Number(rank) || 1))]);
  }
  return out;
})();
const DEV_OFFER: BuildOfferSource | null = (() => {
  const v = process.env.NODE_ENV === 'production' ? undefined : process.env.DM_BUILD_OFFER;
  return v === 'level' || v === 'treasure' || v === 'champion' || v === 'boss' || v === 'altar' || v === 'duel' ? v : null;
})();

const NO_DYN: Dynamic = { allies: 0, attackPct: 0, defense: 0, damageTaken: 0, crit: 0, regen: 0 };

const PROC_OPTS: SkillHitOptions = {
  damageType: 'fire', severity: 'normal', kx: 0, ky: 0, knockback: 0, shake: 0, canCrit: false,
};

/** Basic-attack damage per second of a player: the yardstick wisps scale with. */
export function basicDps(player: Player): number {
  const ticks = Math.max(1, player.getAttackCooldownTicks());
  return player.state.attack * player.getWeapon().damageMult * TICK_RATE / ticks;
}

export class RelicEffects {
  private readonly states = new Map<Player, BuildState>();
  /** >0 while a relic-sourced hit is resolving: procs never chain off procs. */
  private depth = 0;
  private tickNow = 0;
  private readonly scratch: Array<[string, Monster]> = [];

  constructor(private readonly host: RelicHost) {}

  // ------------------------------------------------------------------
  // State
  // ------------------------------------------------------------------
  private get(player: Player): BuildState {
    let s = this.states.get(player);
    if (!s) {
      s = {
        relics: [], boons: {}, build: computeBuild([]), queue: [], active: null, seq: 0,
        rerolls: BUILD_TUNING.startRerolls, levelPicks: 0, picksTaken: 0,
        applied: emptyPct(), dyn: { ...NO_DYN }, evolution: null,
        wispCd: WISP_TUNING.intervalTicks, tempWisps: [], barrierCd: 0, critHealReady: 0, kanTick: -1, kanHealed: 0,
      };
      this.states.set(player, s);
    }
    return s;
  }

  /** [resume] Kat başı kaydı için kahramanın build durumunun düz kopyası. */
  exportState(player: Player): unknown {
    const s = this.states.get(player);
    return s ? JSON.parse(JSON.stringify(s)) as unknown : undefined;
  }

  /** [resume] Kayıttan geri kur; biçim tutmazsa yok sayar (kahraman tılsımsız sürer). */
  importState(player: Player, data: unknown): void {
    if (!data || typeof data !== 'object' || !Array.isArray((data as BuildState).relics)) return;
    const s = this.get(player);
    Object.assign(s, data as BuildState); // açık teklif de kalır: durum akışıyla yeni istemciye gider
  }

  forget(player: Player): void {
    this.states.delete(player);
  }

  relicsOf(player: Player): readonly RelicStack[] {
    return this.get(player).relics;
  }

  buildOf(player: Player): ComputedBuild {
    return this.get(player).build;
  }

  picksTaken(player: Player): number {
    return this.get(player).picksTaken;
  }

  activeOffer(player: Player): BuildState['active'] {
    return this.get(player).active;
  }

  /** For broadcastState: active offers by player id (only players that have one). */
  offersRecord(players: Map<string, Player>): Record<string, BuildOfferState> {
    const out: Record<string, BuildOfferState> = {};
    for (const [id, p] of players) {
      const s = this.states.get(p);
      if (!s?.active) continue;
      out[id] = {
        seq: s.seq, source: s.active.source, cards: s.active.cards,
        rerolls: s.rerolls, rerollable: s.active.rerollable, queued: s.queue.length,
      };
    }
    return out;
  }

  // ------------------------------------------------------------------
  // Granting relics / applying the build
  // ------------------------------------------------------------------

  /** Add a relic (or raise its rank). False when it is already at max rank. */
  addRelic(player: Player, id: RelicId): boolean {
    const s = this.get(player);
    const own = s.relics.find((r) => r.id === id);
    if (own) {
      if (own.rank >= RELIC_MAX_RANK) return false;
      own.rank += 1;
    } else {
      s.relics.push({ id, rank: 1 });
    }
    this.refresh(player);
    return true;
  }

  /** [training] Bir dereceyi geri al (1. derecedeyse tılsım gider). False: elinde yok. */
  removeRelic(player: Player, id: RelicId): boolean {
    const s = this.get(player);
    const i = s.relics.findIndex((r) => r.id === id);
    if (i < 0) return false;
    if (s.relics[i].rank > 1) s.relics[i].rank -= 1;
    else s.relics.splice(i, 1);
    this.refresh(player);
    return true;
  }

  /**
   * [training] Kahraman sıfırdan kurulduktan sonra (`Player.resetHero`): seviye kartı sayacı ve
   * bekleyen teklifler sıfırlanır, tılsımlar (`keepRelics` değilse) gider, build yeni kahramana
   * baştan uygulanır (eski yüzde farkı sıfırlanmış `blessingMods`'a binmesin diye).
   */
  rebuild(player: Player, keepRelics: boolean): void {
    const s = this.get(player);
    if (!keepRelics) { s.relics = []; s.boons = {}; }
    s.queue = [];
    s.active = null;
    s.levelPicks = 0;
    s.applied = emptyPct();
    s.evolution = null;
    player.state.pendingTalentChoice = false;
    this.refresh(player);
  }

  /** Re-derive the build after relics, boons, weapon or proximity changed. */
  refresh(player: Player): void {
    const s = this.get(player);
    s.build = computeBuild(s.relics, s.boons, player.state.class);
    const d = s.dyn;
    // Flat stats: the build plus what standing next to allies grants right now.
    const flat: BuildStats = { ...s.build.stats };
    if (d.defense) flat.defense = (flat.defense ?? 0) + d.defense;
    if (d.crit) flat.critChance = (flat.critChance ?? 0) + d.crit;
    if (d.regen) flat.hpRegen = (flat.hpRegen ?? 0) + d.regen;
    // Percentages ride on blessingMods as a delta, so shrine blessings and the
    // Anka charge Player spends stay untouched.
    const next: Required<BuildPct> = { ...s.build.pct };
    next.attack += d.attackPct;
    next.damageTaken += d.damageTaken;
    this.applyPctDelta(player, s.applied, next);
    s.applied = next;
    player.setBuildFlat(flat);
    this.checkEvolution(player, s);
    player.state.relics = s.relics.length > 0 ? encodeRelics(s.relics) : undefined;
    const boons = encodeBoons(s.boons);
    player.state.boons = boons.length > 0 ? boons : undefined;
  }

  private applyPctDelta(player: Player, prev: Required<BuildPct>, next: Required<BuildPct>): void {
    const m = player.blessingMods;
    const ratio = (a: number, b: number): number => Math.max(0.3, 1 + b) / Math.max(0.3, 1 + a);
    m.attackMult *= ratio(prev.attack, next.attack);
    m.maxHpMult *= ratio(prev.maxHp, next.maxHp);
    m.speedMult *= ratio(prev.speed, next.speed);
    m.damageTakenMult *= ratio(prev.damageTaken, next.damageTaken);
    m.goldMult *= ratio(prev.gold, next.gold);
    m.xpMult *= ratio(prev.xp, next.xp);
    m.comboDamageMult *= ratio(prev.combo, next.combo);
    m.killHealPct += next.killHeal - prev.killHeal;
    m.lifesteal += next.lifesteal - prev.lifesteal;
    m.phoenixCharges += Math.max(0, next.phoenix - prev.phoenix);
    player.applyBlessingMods();
  }

  /** Weapon swaps call this too: an evolution follows the weapon in hand. */
  checkEvolution(player: Player, s: BuildState = this.get(player)): void {
    const evo = evolutionFor(player.getWeapon().id, s.relics);
    if (evo?.id === s.evolution?.id) return;
    s.evolution = evo;
    player.state.evolved = evo?.id;
    if (evo) {
      this.host.emitEvolution(player.state.id, evo.id);
      this.host.chat(player.state.id, `${player.state.name} silahını evriltti: ${evo.name}!`);
    }
  }

  // ------------------------------------------------------------------
  // Offers
  // ------------------------------------------------------------------

  /** Queue the level-up picks a player is owed (call after any level gain). */
  syncLevelPicks(player: Player): void {
    const s = this.get(player);
    if (!s.devSeeded) {
      s.devSeeded = true;
      for (const [id, rank] of DEV_RELICS) for (let r = 0; r < rank; r++) this.addRelic(player, id);
      if (DEV_OFFER) s.queue.push({ source: DEV_OFFER, cards: null, rerollable: true });
    }
    const owed = player.state.level - 1 - s.levelPicks;
    for (let i = 0; i < owed; i++) {
      s.queue.push({ source: 'level', cards: null, rerollable: true });
      s.levelPicks += 1;
    }
    this.activate(player);
  }

  /** A relic reward for one player (treasure, champion, boss, altar). */
  offerRelics(player: Player, source: BuildOfferSource): void {
    const s = this.get(player);
    s.queue.push({ source, cards: null, rerollable: true });
    this.activate(player);
  }

  offerRelicsToAll(source: BuildOfferSource): void {
    for (const p of this.host.players.values()) this.offerRelics(p, source);
  }

  addRerolls(player: Player, n: number): void {
    const s = this.get(player);
    s.rerolls = Math.min(BUILD_TUNING.maxRerolls, s.rerolls + n);
  }

  private rollCards(player: Player, s: BuildState, source: BuildOfferSource, exclude: string[]): { cards: string[]; rerollable: boolean } {
    const ctx = { floor: this.host.floor(), partySize: this.host.partySize(), owned: s.relics, exclude, cls: player.state.class, weaponId: player.getWeapon().id };
    if (source === 'level') {
      return rollLevelCards({
        ...ctx, cls: player.state.class, level: player.state.level,
        talents: player.state.talents, branch: player.state.talentBranch,
      });
    }
    return { cards: rollRelicCards(ctx, source), rerollable: true };
  }

  private activate(player: Player): void {
    const s = this.get(player);
    // Bots resolve on the spot; the bound keeps a bad offer from looping forever.
    for (let guard = 0; guard < 32; guard++) {
      if (!s.active) {
        const next = s.queue.shift();
        if (!next) break;
        const rolled = next.cards ? { cards: next.cards, rerollable: next.rerollable } : this.rollCards(player, s, next.source, []);
        if (rolled.cards.length === 0) continue;
        s.active = { source: next.source, cards: rolled.cards, rerollable: rolled.rerollable };
        s.seq += 1;
      }
      if (!player.state.isBot || !s.active) break;
      const pick = botPickCard(player, s.active.cards, s.relics);
      if (!pick || !this.pick(player, pick, true)) {
        // Unresolvable: drop it rather than stall the bot's queue.
        s.active = null;
      }
    }
    player.state.pendingTalentChoice = s.active !== null;
  }

  /** [duel] Bekleyen bütün teklifleri botun seçimiyle kapatır (düello başının seviye kartları: geri sayım 7 sn). */
  autoResolve(player: Player): void {
    const wasBot = player.state.isBot;
    player.state.isBot = true;
    this.activate(player);
    player.state.isBot = wasBot;
  }

  /** Take one card of the active offer. */
  pick(player: Player, cardId: string, fromActivate = false): boolean {
    const s = this.get(player);
    if (!s.active || !s.active.cards.includes(cardId)) return false;
    const kind = cardKind(cardId);
    const payload = cardPayload(cardId);
    if (kind === 'talent') {
      if (!player.selectTalent(payload)) return false;
    } else if (kind === 'relic') {
      if (!isRelicId(payload) || !this.addRelic(player, payload)) return false;
      const def = RELICS[payload];
      if (def.rarity === 'legendary') this.host.chat(player.state.id, `${player.state.name} efsanevi tılsım buldu: ${def.name}`);
    } else if (kind === 'boon' && isBoonId(payload)) {
      if (payload === 'hazine') {
        player.state.gold += boonGold(this.host.floor());
      } else {
        s.boons[payload] = (s.boons[payload] ?? 0) + 1;
        this.refresh(player);
      }
    } else {
      return false;
    }
    s.picksTaken += 1;
    s.active = null;
    this.host.emitBuildPick(player.state.id, cardId);
    if (!fromActivate) this.activate(player);
    else player.state.pendingTalentChoice = false;
    return true;
  }

  /** Spend a reroll: the talent card stays, everything else is redrawn. */
  reroll(player: Player): boolean {
    const s = this.get(player);
    if (!s.active || !s.active.rerollable || s.rerolls <= 0) return false;
    const keep = s.active.cards.filter((c) => cardKind(c) === 'talent');
    const old = s.active.cards.filter((c) => cardKind(c) !== 'talent');
    const rolled = this.rollCards(player, s, s.active.source, old);
    const fresh = rolled.cards.filter((c) => !keep.includes(c));
    s.active = { ...s.active, cards: [...keep, ...fresh].slice(0, BUILD_TUNING.offerSize) };
    s.rerolls -= 1;
    s.seq += 1;
    return true;
  }

  // ------------------------------------------------------------------
  // Shop
  // ------------------------------------------------------------------
  shopItems(): ShopItem[] {
    const floor = this.host.floor();
    const ids = rollNewRelics({ floor, partySize: this.host.partySize(), owned: [] }, 'shop', BUILD_TUNING.shopRelics);
    return ids.map((id) => {
      const def = RELICS[id];
      return {
        id: `relic:${id}`, name: def.name, description: def.describe(1), cost: relicShopCost(id, floor),
        type: 'relic', emoji: '💠', relicId: id, effect: {},
      } satisfies ShopItem;
    });
  }

  /** A shop purchase; false if the player already holds it at max rank. */
  buyRelic(player: Player, id: RelicId, cost: number): boolean {
    if (player.state.gold < cost) return false;
    const own = this.get(player).relics.find((r) => r.id === id);
    if (own && own.rank >= RELIC_MAX_RANK) return false;
    player.state.gold -= cost;
    return this.addRelic(player, id);
  }

  // ------------------------------------------------------------------
  // Combat hooks
  // ------------------------------------------------------------------

  /** Conditional damage bonus on a player-sourced hit (1 = none). */
  outgoingMult(owner: Player | undefined, monster: Monster, dmgType: DamageType): number {
    if (!owner) return 1;
    const s = this.states.get(owner);
    if (!s) return 1;
    const p = s.build.procs;
    const st = monster.state;
    let bonus = 0;
    if (dmgType === 'fire') bonus += p.fireDamagePct;
    if (st.burnTicks > 0) bonus += p.vsBurningPct;
    const chilled = st.chillTicks > 0 || st.freezeTicks > 0;
    if (chilled) bonus += p.vsChilledPct;
    if (st.poisonTicks > 0) bonus += p.vsPoisonedPct;
    if (st.hp < st.maxHp * RELIC_TUNING.executeThreshold) bonus += p.executePct;
    if (st.isElite || st.type.startsWith('boss_')) bonus += p.vsElitePct;
    if (p.movingPct > 0 && (owner.state.velocity.x !== 0 || owner.state.velocity.y !== 0)) bonus += p.movingPct;
    if (p.highManaPct > 0 && owner.state.mana >= owner.state.maxMana * 0.6) bonus += p.highManaPct;
    if (p.allyPct > 0) bonus += p.allyPct * Math.min(RELIC_TUNING.maxAllies, s.dyn.allies);
    const evo = s.evolution;
    if (evo) {
      bonus += evo.damagePct;
      if (evo.id === 'engerek_pala' && st.poisonTicks > 0) bonus += EVOLUTION_TUNING.engerekVsPoisonedPct;
      if (evo.id === 'kis_asasi' && st.freezeTicks > 0) bonus += EVOLUTION_TUNING.kisVsFrozenPct;
    }
    return 1 + bonus;
  }

  /**
   * After a player-sourced hit landed. `basic` = the weapon's own attack (evolutions
   * only fire on those). Relic-sourced hits come back through here with depth > 0
   * and are ignored, so nothing chains off itself.
   */
  onHit(owner: Player | undefined, monsterId: string, monster: Monster, dealt: number, dmgType: DamageType, isCrit: boolean, basic: boolean): void {
    if (!owner || this.depth > 0) return;
    const s = this.states.get(owner);
    if (!s || (s.relics.length === 0 && !s.evolution)) return;
    const p = s.build.procs;
    const ownerId = owner.state.id;
    this.depth += 1;
    try {
      // Status procs. A tiny typed hit applies the status the normal way, so fire on
      // poison detonates and a chilled target shatters — the synergies come free.
      if (monster.state.alive && p.burnOnHit > 0 && dmgType !== 'fire' && Math.random() < p.burnOnHit) {
        this.procHit(owner, monsterId, monster, 'fire');
      }
      if (monster.state.alive && p.poisonOnHit > 0 && dmgType !== 'poison' && Math.random() < p.poisonOnHit) {
        this.procHit(owner, monsterId, monster, 'poison');
      }
      if (monster.state.alive && p.chillOnHit > 0 && Math.random() < p.chillOnHit) {
        monster.applyChill(RELIC_TUNING.chillTicks);
      }
      if (monster.state.alive && p.freezeOnChilled > 0 && monster.state.chillTicks > 0 && Math.random() < p.freezeOnChilled) {
        monster.state.freezeTicks = Math.max(monster.state.freezeTicks, RELIC_TUNING.freezeTicks);
      }
      if (isCrit) {
        if (p.critHealPct > 0 && this.tickNow >= s.critHealReady && owner.state.alive) {
          s.critHealReady = this.tickNow + RELIC_TUNING.critHealCooldownTicks;
          this.host.healPlayer(owner, Math.max(1, Math.floor(owner.state.maxHp * p.critHealPct)), ownerId);
        }
        if (p.critMana > 0) owner.state.mana = Math.min(owner.state.maxMana, owner.state.mana + p.critMana);
      }
      if (p.manaOnPoisonedHit > 0 && monster.state.poisonTicks > 0) {
        owner.state.mana = Math.min(owner.state.maxMana, owner.state.mana + p.manaOnPoisonedHit);
      }
      if (basic && s.evolution) this.evolutionHit(owner, s, monsterId, monster, dealt, isCrit);
    } finally {
      this.depth -= 1;
    }
  }

  private procHit(owner: Player, monsterId: string, monster: Monster, type: DamageType): void {
    const dmg = Math.max(1, Math.floor(owner.state.attack * RELIC_TUNING.procAttackMult));
    this.host.hitMonster(monsterId, monster, dmg, owner, owner.state.id, { ...PROC_OPTS, damageType: type });
  }

  private evolutionHit(owner: Player, s: BuildState, monsterId: string, monster: Monster, dealt: number, isCrit: boolean): void {
    const evo = s.evolution!;
    const T = EVOLUTION_TUNING;
    const ownerId = owner.state.id;
    switch (evo.id) {
      case 'gunes_asasi':
        if (dealt > 0) this.blast(owner, monster, T.gunesRadius, Math.floor(dealt * T.gunesMult), 'fire', monsterId);
        return;
      case 'cehennem_kazani':
        this.forEachNear(monster.state.position.x, monster.state.position.y, T.cehennemRadius, null, (_id, m) => {
          m.applyBurn(T.cehennemBurnTicks, ownerId);
        });
        return;
      case 'kis_asasi':
        if (monster.state.alive && monster.state.chillTicks > 0) {
          monster.state.freezeTicks = Math.max(monster.state.freezeTicks, RELIC_TUNING.freezeTicks);
        }
        return;
      case 'firtina_arbaleti': {
        if (!isCrit || dealt <= 0) return;
        const targets = this.nearest(monster.state.position.x, monster.state.position.y, T.firtinaRadius, monsterId, T.firtinaJumps);
        for (const [id, m] of targets) {
          this.host.hitMonster(id, m, Math.max(1, Math.floor(dealt * T.firtinaMult)), owner, ownerId, { ...PROC_OPTS, damageType: 'physical' });
        }
        return;
      }
      case 'kan_hasadi': {
        if (!owner.state.alive || dealt <= 0) return;
        if (s.kanTick !== this.tickNow) { s.kanTick = this.tickNow; s.kanHealed = 0; }
        const cap = owner.state.maxHp * T.kanCapPct;
        const amount = Math.min(cap - s.kanHealed, owner.state.maxHp * T.kanHealPct);
        if (amount >= 1) {
          s.kanHealed += amount;
          this.host.healPlayer(owner, Math.floor(amount), ownerId);
        }
        return;
      }
      case 'engerek_pala':
        if (monster.state.alive) this.procHit(owner, monsterId, monster, 'poison');
        return;
      case 'safak_feneri': {
        let target: Player | null = null;
        let lowest = 2;
        for (const ally of this.host.players.values()) {
          if (!ally.state.alive) continue;
          const dx = ally.state.position.x - owner.state.position.x;
          const dy = ally.state.position.y - owner.state.position.y;
          if (dx * dx + dy * dy > T.safakRadius * T.safakRadius) continue;
          const ratio = ally.state.hp / Math.max(1, ally.state.maxHp);
          if (ratio < lowest) { lowest = ratio; target = ally; }
        }
        if (target) {
          const cap = target.state.maxHp * T.safakCapPct;
          const add = Math.min(cap - target.getBarrierHp(), target.state.maxHp * T.safakBarrierPct);
          if (add >= 1) target.grantBarrier(target.getBarrierHp() + Math.floor(add), RELIC_TUNING.barrierTicks);
        }
        return;
      }
    }
  }

  /** On any monster death (before XP/loot). */
  onKill(monster: Monster, killerId: string): void {
    if (this.depth > 1) return;
    const killer = this.host.players.get(killerId) ?? this.host.findPlayer(killerId);
    if (!killer) return;
    const s = this.states.get(killer);
    if (!s || s.relics.length === 0) return;
    const p = s.build.procs;
    const x = monster.state.position.x;
    const y = monster.state.position.y;
    this.depth += 1;
    try {
      const burning = monster.state.burnTicks > 0;
      if ((p.burningExplode && burning) || (p.killExplodeChance > 0 && Math.random() < p.killExplodeChance)) {
        this.blast(killer, monster, RELIC_TUNING.explodeRadius,
          Math.max(1, Math.floor(killer.state.attack * RELIC_TUNING.explodeAttackMult)), 'fire', monster.state.id);
      }
      if (p.poisonSpread && monster.state.poisonTicks > 0) {
        const dmg = Math.max(1, Math.floor(killer.state.attack * RELIC_TUNING.spreadAttackMult));
        this.forEachNear(x, y, RELIC_TUNING.spreadRadius, monster.state.id, (id, m) => {
          this.host.hitMonster(id, m, dmg, killer, killerId, { ...PROC_OPTS, damageType: 'poison' });
        });
      }
      if (p.tempWispChance > 0 && s.tempWisps.length < WISP_TUNING.tempMax && Math.random() < p.tempWispChance) {
        s.tempWisps.push(this.tickNow + WISP_TUNING.tempLifeTicks);
      }
      if (p.killHealAllies > 0) {
        const r2 = RELIC_TUNING.coopRadius * RELIC_TUNING.coopRadius;
        for (const ally of this.host.players.values()) {
          if (ally === killer || !ally.state.alive) continue;
          const dx = ally.state.position.x - killer.state.position.x;
          const dy = ally.state.position.y - killer.state.position.y;
          if (dx * dx + dy * dy > r2) continue;
          this.host.healPlayer(ally, Math.max(1, Math.floor(ally.state.maxHp * p.killHealAllies)), killerId);
        }
      }
    } finally {
      this.depth -= 1;
    }
  }

  /** Fire (or other) damage to everything around `center`, except `skipId`. */
  private blast(owner: Player, center: Monster, radius: number, dmg: number, type: DamageType, skipId: string): void {
    this.forEachNear(center.state.position.x, center.state.position.y, radius, skipId, (id, m) => {
      this.host.hitMonster(id, m, dmg, owner, owner.state.id, { ...PROC_OPTS, damageType: type, shake: 0.2 });
    });
  }

  /** Collect first, then act: a hit can kill and reshuffle the monster map. */
  private forEachNear(x: number, y: number, radius: number, skipId: string | null, fn: (id: string, m: Monster) => void): void {
    const list = this.scratch;
    list.length = 0;
    const r2 = radius * radius;
    for (const [id, m] of this.host.monsters) {
      if (!m.state.alive || id === skipId || m.state.hidden) continue;
      const dx = m.state.position.x - x;
      const dy = m.state.position.y - y;
      if (dx * dx + dy * dy <= r2) list.push([id, m]);
    }
    const copy = list.slice();
    for (const [id, m] of copy) if (m.state.alive) fn(id, m);
  }

  private nearest(x: number, y: number, radius: number, skipId: string | null, count: number): Array<[string, Monster]> {
    const found: Array<[string, Monster, number]> = [];
    const r2 = radius * radius;
    for (const [id, m] of this.host.monsters) {
      if (!m.state.alive || id === skipId || m.state.hidden || m.isPhased()) continue;
      const dx = m.state.position.x - x;
      const dy = m.state.position.y - y;
      const d = dx * dx + dy * dy;
      if (d <= r2) found.push([id, m, d]);
    }
    found.sort((a, b) => a[2] - b[2]);
    return found.slice(0, count).map(([id, m]) => [id, m]);
  }

  // ------------------------------------------------------------------
  // Per tick
  // ------------------------------------------------------------------
  tick(tick: number): void {
    this.tickNow = tick;
    if (tick % 5 === 0) this.updateProximity();
    for (const player of this.host.players.values()) {
      const s = this.states.get(player);
      if (!s || s.relics.length === 0 || !player.state.alive) continue;
      this.tickWisps(player, s, tick);
      this.tickBarrier(player, s);
    }
  }

  private wispCount(s: BuildState): number {
    return s.build.procs.wisps + s.tempWisps.length;
  }

  private tickWisps(player: Player, s: BuildState, tick: number): void {
    if (s.tempWisps.length > 0) {
      for (let i = s.tempWisps.length - 1; i >= 0; i--) if (s.tempWisps[i] <= tick) s.tempWisps.splice(i, 1);
    }
    const count = this.wispCount(s);
    player.state.wisps = count > 0 ? count : undefined;
    if (count <= 0) return;
    if (--s.wispCd > 0) return;
    const p = s.build.procs;
    const interval = Math.max(8, Math.round(WISP_TUNING.intervalTicks * p.wispRateMult));
    s.wispCd = interval;
    const power = p.wispPower + s.tempWisps.length * WISP_TUNING.tempPower;
    if (power <= 0) return;
    // Total wisp damage per volley, split across up to `count` nearest targets.
    const volley = basicDps(player) * power * interval / TICK_RATE;
    const targets = this.nearest(player.state.position.x, player.state.position.y, WISP_TUNING.range, null, count);
    if (targets.length === 0) return;
    const each = Math.max(1, Math.floor(volley / targets.length));
    this.depth += 1;
    try {
      for (const [id, m] of targets) {
        this.host.hitMonster(id, m, each, player, player.state.id, {
          ...PROC_OPTS, damageType: p.wispFire ? 'fire' : 'holy', canCrit: p.wispCrit,
        });
      }
    } finally {
      this.depth -= 1;
    }
  }

  private tickBarrier(player: Player, s: BuildState): void {
    const p = s.build.procs;
    if (p.barrierEvery <= 0 || p.barrierPct <= 0) return;
    if (--s.barrierCd > 0) return;
    s.barrierCd = p.barrierEvery;
    const amount = Math.floor(player.state.maxHp * p.barrierPct);
    if (player.getBarrierHp() < amount) player.grantBarrier(amount, RELIC_TUNING.barrierTicks);
    if (p.frostPulse) {
      this.forEachNear(player.state.position.x, player.state.position.y, RELIC_TUNING.frostPulseRadius, null, (_id, m) => {
        m.applyChill(RELIC_TUNING.chillTicks);
      });
    }
  }

  /** Co-op relics: who stands near whom, and what that grants. 4×/s. */
  private updateProximity(): void {
    const players = this.host.players;
    if (this.states.size === 0) return;
    const r2 = RELIC_TUNING.coopRadius * RELIC_TUNING.coopRadius;
    for (const p of players.values()) {
      const s = this.states.get(p);
      if (!s) continue;
      const next: Dynamic = { allies: 0, attackPct: 0, defense: 0, damageTaken: 0, crit: 0, regen: 0 };
      if (p.state.alive) {
        for (const q of players.values()) {
          if (q === p || !q.state.alive || (this.host.allies && !this.host.allies(p.state.id, q.state.id))) continue; // [duel]
          const dx = q.state.position.x - p.state.position.x;
          const dy = q.state.position.y - p.state.position.y;
          if (dx * dx + dy * dy > r2) continue;
          next.allies += 1;
          // What q's relics grant p.
          const qs = this.states.get(q);
          if (qs) {
            const qp = qs.build.procs;
            next.attackPct = Math.max(next.attackPct, qp.allyAttackPct);
            next.defense = Math.max(next.defense, qp.allyDefense);
            next.crit = Math.max(next.crit, qp.allyCrit);
            next.regen = Math.max(next.regen, qp.allyRegen / TICK_RATE);
          }
        }
        const own = s.build.procs;
        if (next.allies > 0) {
          next.attackPct = Math.max(next.attackPct, own.allyAttackPct);
          next.defense = Math.max(next.defense, own.allyDefense);
          next.damageTaken = own.nearAllyDamageTaken;
        }
      }
      const d = s.dyn;
      const changed = d.attackPct !== next.attackPct || d.defense !== next.defense || d.damageTaken !== next.damageTaken
        || d.crit !== next.crit || d.regen !== next.regen;
      d.allies = next.allies;
      if (changed) {
        s.dyn = next;
        this.refresh(p);
      }
    }
  }
}
