// ==========================================
// Dungeon Mates — Sefer İçi Olaylar
//
// Bir katı ötekinden ayıran küçük anlar. Her biri tek cümleyle anlatılabilir:
//
//   Kat olayı      : bazı katlar bir olayla açılır ("Kan Ayı": canavarlar sert
//                    vurur, altın iki kat). Bütün kat boyunca geçerli.
//   Gezgin Tüccar  : altın ver, çarkı çevir — silah, güç, şifa, altın… ya da pusu.
//   Lanetli Sandık : aç, pusuyu temizle, büyük ödülü al.
//   Sınav Taşı     : isteğe bağlı mini görev (süre ya da hasarsızlık); başarana ödül.
//   Hazine Cücesi  : bir süre görünür, kaçar; vurdukça altın saçar, yakalanırsa hazine.
//   Diriliş Totemi : co-op'ta düşen herkesi totemin başında kaldırır (solo: +1 can).
//
// Sunucu kuralları `server/EventDirector.ts`te; sayılar ve metinler burada.
// İstemci `GameState.runEvents`'i çizer (renderer/EventFx.ts) ve
// `game:run_event` ile afiş / bildirim gösterir (hud/EventBanner.tsx). Ses
// ajanı aynı olaya `kind` ile bağlanır.
// ==========================================

import type { GameModeId } from './modes';
import type { TimeRushBonusReason } from './time-rush';
import type { DuelTeam, DuelPlayerStats } from './duel';
import type { CurseLoadout } from './curses';

// ---------- Kat olayları ----------

export type FloorEventId = 'blood_moon' | 'gold_fever' | 'hunt_night' | 'bounty_spring' | 'whisper_night';

export type FloorEventDef = {
  id: FloorEventId;
  name: string;
  description: string;
  color: string;
  monsterDamage: number;
  monsterHp: number;
  gold: number;
  eliteChance: number;
  xp: number;
  potionDrop: number;
  /** Bu katta Hazine Cücesi kesin gelir. */
  goblin: boolean;
};

export const FLOOR_EVENTS: Record<FloorEventId, FloorEventDef> = {
  blood_moon: {
    id: 'blood_moon', name: 'Kan Ayı', color: '#ef4444',
    description: 'Canavarlar %25 daha sert vurur, altın iki kat',
    monsterDamage: 1.25, monsterHp: 1, gold: 2, eliteChance: 1, xp: 1, potionDrop: 1, goblin: false,
  },
  gold_fever: {
    id: 'gold_fever', name: 'Altın Humması', color: '#facc15',
    description: 'Altın %50 fazla ve bir Hazine Cücesi yolda',
    monsterDamage: 1, monsterHp: 1, gold: 1.5, eliteChance: 1, xp: 1, potionDrop: 1, goblin: true,
  },
  hunt_night: {
    id: 'hunt_night', name: 'Av Gecesi', color: '#a78bfa',
    description: 'Elitler iki kat sık, XP %40 fazla',
    monsterDamage: 1, monsterHp: 1, gold: 1, eliteChance: 2, xp: 1.4, potionDrop: 1, goblin: false,
  },
  bounty_spring: {
    id: 'bounty_spring', name: 'Bereket Pınarı', color: '#4ade80',
    description: 'İksirler iki kat sık düşer, canavarlar %10 daha dayanıklı',
    monsterDamage: 1, monsterHp: 1.1, gold: 1, eliteChance: 1, xp: 1, potionDrop: 2, goblin: false,
  },
  // Tempo: kısa ve keskin dövüşler. Canavar ölür de öldürür de çabuk; takla ve mesafe ödüllenir.
  whisper_night: {
    id: 'whisper_night', name: 'Fısıltı Gecesi', color: '#38bdf8',
    description: 'Canavarlar %20 daha kırılgan ama %15 daha sert vurur, XP %25 fazla',
    monsterDamage: 1.15, monsterHp: 0.8, gold: 1, eliteChance: 1, xp: 1.25, potionDrop: 1, goblin: false,
  },
};

export const FLOOR_EVENT_ORDER: readonly FloorEventId[] = ['blood_moon', 'gold_fever', 'hunt_night', 'bounty_spring', 'whisper_night'];

/** Kat olayı ihtimali (kat 1'de hiç). */
export const FLOOR_EVENT_CHANCE = 0.35;

// ---------- Yer olayları ----------

export type RunPropKind = 'merchant' | 'cursed_chest' | 'trial' | 'totem';

/** Olay nesnesine (tüccar, sınav, totem, lanetli sandık) uzanma menzili, karo. */
export const RUN_PROP_INTERACT_RADIUS = 1.7;

export type RunPropState = {
  id: string;
  kind: RunPropKind;
  x: number;
  y: number;
  /** idle: bekliyor · active: pusu / sınav sürüyor · done: bitti (kalıntı çizilir). */
  status: 'idle' | 'active' | 'done';
  /** Tüccar: sıradaki çevirmenin bedeli. */
  cost?: number;
  /** Sınav: tür ve kalan süre (tick). */
  trial?: TrialVariant;
  ticksLeft?: number;
  /** Pusu / sınav: kalan canavar. */
  remaining?: number;
};

export type TrialVariant = 'swift' | 'unscathed';

export const TRIAL_INFO: Record<TrialVariant, { name: string; description: string }> = {
  swift: { name: 'Hız Sınavı', description: 'Gelen canavarları süre bitmeden öldür' },
  unscathed: { name: 'Dokunulmazlık Sınavı', description: 'Gelen canavarları kimse hasar almadan öldür' },
};

export const RUN_PROP_INFO: Record<RunPropKind, { name: string; hint: string; color: string }> = {
  merchant: { name: 'Gezgin Tüccar', hint: 'Çarkı Çevir', color: '#fbbf24' },
  cursed_chest: { name: 'Lanetli Sandık', hint: 'Aç (Pusu!)', color: '#c084fc' },
  trial: { name: 'Sınav Taşı', hint: 'Sınavı Başlat', color: '#38bdf8' },
  totem: { name: 'Diriliş Totemi', hint: 'Düşenleri Kaldır', color: '#4ade80' },
};

/** Kat başına ihtimaller (kat 2'den itibaren; kat 1'de yalnız tüccar ve cüce). */
export const RUN_PROP_CHANCE: Record<RunPropKind, number> = {
  merchant: 0.32,
  cursed_chest: 0.3,
  trial: 0.26,
  totem: 0.28,
};
/** Bir katta en çok bu kadar yer olayı. */
export const MAX_PROPS_PER_FLOOR = 2;
/** Hazine Cücesi ihtimali ve görünme penceresi (tick). */
export const GOBLIN_CHANCE = 0.3;
export const GOBLIN_DELAY_MIN_TICKS = 20 * 15;
export const GOBLIN_DELAY_MAX_TICKS = 20 * 40;
export const GOBLIN_LIFETIME_TICKS = 20 * 22;
/** Cücenin canı, o kattaki sıradan cücenin kaç katı. */
export const GOBLIN_HP_MULT = 4;
/** Hız (karo/tick) — oyuncudan biraz yavaş, köşeye sıkışınca yakalanır. */
export const GOBLIN_SPEED = 0.17;
/** Canının her bu kadar oranı gittiğinde bir avuç altın saçar. */
export const GOBLIN_SPILL_STEP = 0.12;
/** Yakalanınca: kat altın değerinin bu katı, üç yığın halinde. */
export const GOBLIN_JACKPOT_MULT = 9;

/** Tüccar: taban bedel + kat başına; her çevirişte bedel bu oranla artar. */
export const MERCHANT_BASE_COST = 30;
export const MERCHANT_COST_PER_FLOOR = 10;
export const MERCHANT_COST_GROWTH = 1.5;
export const MERCHANT_MAX_SPINS = 4;

export type MerchantOutcome = 'jackpot' | 'weapon' | 'power' | 'heal' | 'wisdom' | 'ambush' | 'dud';

export const MERCHANT_OUTCOMES: Record<MerchantOutcome, { name: string; weight: number; good: boolean }> = {
  jackpot: { name: 'Büyük İkramiye', weight: 11, good: true },
  weapon: { name: 'Silah', weight: 14, good: true },
  power: { name: 'Güç Taşı', weight: 22, good: true },
  heal: { name: 'Şifa Suyu', weight: 15, good: true },
  wisdom: { name: 'Bilgelik', weight: 12, good: true },
  ambush: { name: 'Pusu', weight: 14, good: false },
  dud: { name: 'Boş Çıktı', weight: 12, good: false },
};

/** Saf seçim: 0..1 arası bir zarla sonuç. Hem sunucu hem denetim aynı tabloyu kullanır. */
export function rollMerchantOutcome(roll: number): MerchantOutcome {
  const ids = Object.keys(MERCHANT_OUTCOMES) as MerchantOutcome[];
  let total = 0;
  for (const id of ids) total += MERCHANT_OUTCOMES[id].weight;
  let r = Math.max(0, Math.min(0.999999, roll)) * total;
  for (const id of ids) {
    r -= MERCHANT_OUTCOMES[id].weight;
    if (r < 0) return id;
  }
  return 'dud';
}

export function merchantCost(floor: number, spins: number): number {
  return Math.round((MERCHANT_BASE_COST + MERCHANT_COST_PER_FLOOR * Math.max(1, floor)) * Math.pow(MERCHANT_COST_GROWTH, spins));
}

/** Lanetli Sandık pusu sayısı. */
export function ambushCount(partySize: number): number {
  return 4 + 2 * Math.max(1, Math.min(4, partySize));
}
/** Sınav canavar sayısı ve süresi. */
export function trialCount(partySize: number): number {
  return 5 + 2 * Math.max(1, Math.min(4, partySize));
}
export const TRIAL_TICKS = 20 * 26;

/** Totem: kalkanların canı (oran). */
export const TOTEM_REVIVE_HP = 0.6;

/** Olayların çıkabileceği modlar. Boss Koşusu'nun küçük arenasında yer olayı yok. */
export function eventsAllowed(mode: GameModeId): boolean {
  return mode !== 'bossrush' && mode !== 'horde';
}

// ---------- Mod durumları (GameState'e eklenir) ----------

export type HordeTelegraph = { x: number; y: number; t: number; elite?: boolean; boss?: boolean };
export type HordeGem = { id: number; x: number; y: number; v: number };

export type HordeState = {
  wave: number;
  waves: number;
  /** break: dalga arası · wave: dalga sürüyor · won: kuşatma kırıldı. */
  phase: 'break' | 'wave' | 'won';
  /** Sıradaki dalganın başladığı / bu dalganın süresinin dolduğu tick. */
  nextTick: number;
  /** Bu dalgada henüz doğmamış + hayattaki canavar. */
  remaining: number;
  alive: number;
  kills: number;
  /** Ekrandaki doğma işaretleri. */
  telegraphs: HordeTelegraph[];
  gems: HordeGem[];
  bossWave: boolean;
  /** Seferin başladığı tick (süre için). */
  startTick: number;
};

export type TimeRushState = {
  /** Kalan süre (tick). */
  remaining: number;
  /** Geçen süre (tick). */
  elapsed: number;
  /** Biten katların geçen süresi (tick, birikimli). */
  splits: number[];
  /** Son bonus: arayüz bir an gösterir. */
  lastBonus: { sec: number; reason: TimeRushBonusReason; tick: number } | null;
};

export type RunEventsState = {
  floorEvent: FloorEventId | null;
  props: RunPropState[];
  /** Kaçan cücenin canavar kimliği (yoksa null). */
  goblinId: string | null;
  goblinTicksLeft: number;
};

/** Oyun sonu: moda özel sonuç. */
export type ModeResult =
  | { kind: 'horde'; waves: number; wavesCleared: number; timeSec: number; kills: number; won: boolean }
  | { kind: 'timerush'; timeMs: number; splitsMs: number[]; remainingMs: number; timedOut: boolean }
  | { kind: 'cursed'; heat: number; curses: CurseLoadout }
  // [duel] Maç sonucu: skor, kazanan takım, oyuncuların takımları ve sayaçları.
  | { kind: 'duel'; format: 1 | 2; scores: [number, number]; winner: DuelTeam; rounds: number;
      teams: Record<string, DuelTeam>; stats: Record<string, DuelPlayerStats> };

// ---------- Olay bildirimi ----------

export type RunEventKind =
  | 'floor_event'
  | 'merchant_here' | 'merchant_spin'
  | 'chest_ambush' | 'chest_reward'
  | 'trial_start' | 'trial_success' | 'trial_fail'
  | 'goblin_spawn' | 'goblin_caught' | 'goblin_escaped'
  | 'totem_used'
  | 'horde_wave' | 'horde_boss' | 'horde_cleared' | 'horde_won'
  | 'rush_bonus' | 'rush_split' | 'rush_timeout';

export type RunEventTone = 'info' | 'good' | 'gold' | 'danger';

export type RunEventPayload = {
  kind: RunEventKind;
  /** Afişin başlığı (Title Case). */
  title: string;
  /** Kısa alt satır. */
  text?: string;
  tone: RunEventTone;
  /** Büyük afiş mi, köşe bildirimi mi. */
  major: boolean;
  playerId?: string;
  x?: number;
  y?: number;
  /** merchant_spin sonucu, rush_bonus saniyesi vb. */
  outcome?: MerchantOutcome;
  value?: number;
};
