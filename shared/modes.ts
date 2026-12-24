// ==========================================
// Dungeon Mates — Oyun Modları
//
// Tek mod vardı: 10 kat in, Karanmir'i yen. Bu dosya beş modu ve her birinin
// kat akışını tanımlar. Sunucu kuralları buradan okur (GameRoom), arayüz ad ve
// açıklamayı buradan okur (ModePicker, HUD, oyun sonu) — sayı bileşene yazılmaz.
//
//   story    Sefer            : 10 katlık hikâye seferi (varsayılan).
//   endless  Sonsuz Derinlik  : 10. kattan sonra da iner; temalar döner, canavarlar
//                               güçlenir, her 3 katta bir rastgele boss, modifiye
//                               ediciler birikir. Skor: ulaşılan en derin kat.
//   bossrush Boss Koşusu      : beş boss art arda, küçük arenalarda; aralarında
//                               dükkân ve sunak. Seviye ve yetenekler baştan verilir.
//   daily    Günlük Sefer     : UTC tarihinden tohumlanan sefer — o gün herkes aynı
//                               zindanı görür. Zorluk sabit: Zor.
//   weekly   Haftalık Sefer   : ISO haftasından tohumlanan sefer; o haftanın üç
//                               mutatörü her katta geçerli (shared/challenges.ts).
//                               Zorluk sabit: Zor. En iyi sonuç yerelde tutulur.
//   horde    Kuşatma          : tek büyük meydanda dalga dalga canavar (shared/horde.ts).
//                               Skor: dayanılan dalga ve süre; son dalga zafer.
//   timerush Hız Koşusu       : beş kısa kat, geri sayan saat; hızlı ve hasarsız
//                               temizlik süre kazandırır (shared/time-rush.ts).
//   cursed   Lanetli Sefer    : on kat, seferden önce lanet seçilir; ısı ödülü
//                               büyütür (shared/curses.ts).
//   abyss    Derin Zindan     : Karanmir yenilince açılır. 16-20. katlar (tema 6-10
//                               döner), üç boss (Miran, Kael,
//                               Karanmir) "hiçlik" düzeninde: ilk fazı atlar, hiçlik
//                               çatlakları açar, fazları hızlıdır. Seviye 10 ile başla.
//   training Antrenman        : tek meydanda kuklalar; sınıf, seviye, tılsım, silah anında
//                               değişir (shared/training.ts). Ödül, sıralama, mücadele yok.
//   duel1v1  Düello 1v1       : kapalı arenada oyuncu oyuncuya; üç raunt alan kazanır,
//   duel2v2  Düello 2v2         küçülen halka, güç küreleri, boş yere bot (shared/duel.ts).
// ==========================================

import type { DifficultyId } from './difficulty';
import { HORDE_WAVES, HORDE_ELITE_EVERY, HORDE_BOSS_EVERY } from './horde';
import { TIMERUSH_FLOORS, TIMERUSH_START_SEC } from './time-rush';
import { CURSE_REWARD_PER_HEAT } from './curses';
import { DUEL_TUNING } from './duel';

export type GameModeId = 'story' | 'endless' | 'bossrush' | 'horde' | 'timerush' | 'cursed' | 'daily' | 'weekly' | 'abyss'
  | 'training' | 'duel1v1' | 'duel2v2';

export type GameModeDef = {
  id: GameModeId;
  name: string;
  /** Tek satır — mod seçicide ve HUD ipucunda. */
  description: string;
  /** Kısa kural listesi; mod seçicinin alt satırı. */
  rules: string;
  color: string;
  /** Mod zorluğu sabitliyorsa o kademe. */
  fixedDifficulty?: DifficultyId;
};

export const STORY_FLOORS = 10;
/** Hikâyedeki boss katları (tema katı olarak sonsuz modda da geçerli, ilk 10 kat). */
export const STORY_BOSS_FLOORS: readonly number[] = [3, 5, 7, 8, 10];

// --- Sonsuz Derinlik ---
/** 10. kattan sonra her kat için canavar canı / saldırısı çarpanı (bileşik). */
export const ENDLESS_HP_GROWTH = 1.14;
export const ENDLESS_ATTACK_GROWTH = 1.09;
/** 10. kattan sonra boss, kat numarası buna bölünüyorsa gelir (12, 15, 18…). */
export const ENDLESS_BOSS_EVERY = 3;
/** 10. kattan sonra modifiye edici sayısı: taban + her N katta bir tane daha. */
export const ENDLESS_MODIFIER_BASE = 2;
export const ENDLESS_MODIFIER_STEP_FLOORS = 3;
export const ENDLESS_MODIFIER_CAP = 5;

// --- Boss Koşusu ---
/** Sırayla dövüşülen bossların katları; tema, boss ve güç o kattan gelir. */
export const BOSS_RUSH_FLOORS: readonly number[] = [3, 5, 7, 8, 10];
/** Her aşamaya girerken oyuncuların çıkarıldığı seviye. */
export const BOSS_RUSH_LEVEL_BY_FLOOR: Readonly<Record<number, number>> = { 3: 5, 5: 7, 7: 9, 8: 10, 10: 12 };
/** Başlangıçta ve her boss'tan sonra verilen altın (dükkân için). */
export const BOSS_RUSH_START_GOLD = 150;
export const BOSS_RUSH_STAGE_GOLD = 110;

// --- Derin Zindan (oyun sonrası) ---
/** Derin Zindan'ın katları: tema katı `themeFloorOf` ile 6-10'a döner. */
export const ABYSS_FIRST_FLOOR = 16;
export const ABYSS_LAST_FLOOR = 20;
/** Boss katları: tema 7 (Miran), 8 (Kael), 10 (Karanmir, final). */
export const ABYSS_BOSS_FLOORS: readonly number[] = [17, 18, 20];
export const ABYSS_START_LEVEL = 10;
export const ABYSS_START_GOLD = 220;
/** 10. katın değerleri üstüne: ilk Derin katta bu çarpan, sonra kat başına artış. */
export const ABYSS_HP_MULT = 1.3;
export const ABYSS_HP_STEP = 0.08;
export const ABYSS_ATTACK_MULT = 1.18;
export const ABYSS_ATTACK_STEP = 0.05;
export const ABYSS_MODIFIERS = 2;

// --- Günlük Sefer ---
export const DAILY_DIFFICULTY: DifficultyId = 'hard';

// --- Haftalık Sefer ---
export const WEEKLY_DIFFICULTY: DifficultyId = 'hard';
/** Haftalık Sefer'de her katta geçerli sabit mutatör sayısı. */
export const WEEKLY_MUTATOR_COUNT = 3;

export const GAME_MODES: Record<GameModeId, GameModeDef> = {
  story: {
    id: 'story', name: 'Sefer', color: '#fbbf24',
    description: 'Zephara\'nın on katı ve dipte bekleyen Karanmir.',
    rules: `${STORY_FLOORS} kat · 5 boss · hikâye`,
  },
  endless: {
    id: 'endless', name: 'Sonsuz Derinlik', color: '#a78bfa',
    description: 'Onuncu kattan sonra da in. Ne kadar derine dayanabilirsin?',
    rules: `Sonu yok · 10. kattan sonra her kat canavar canı +%${Math.round((ENDLESS_HP_GROWTH - 1) * 100)} · her ${ENDLESS_BOSS_EVERY} katta boss · skor: en derin kat`,
  },
  bossrush: {
    id: 'bossrush', name: 'Boss Koşusu', color: '#f43f5e',
    description: 'Beş boss art arda. Aralarında yalnızca dükkân ve bir sunak.',
    rules: `${BOSS_RUSH_FLOORS.length} boss · seviye ${BOSS_RUSH_LEVEL_BY_FLOOR[BOSS_RUSH_FLOORS[0]]} ile başla · yetenekler baştan seçilir`,
  },
  horde: {
    id: 'horde', name: 'Kuşatma', color: '#fb923c',
    description: 'Tek meydan, bitmeyen dalgalar. Taşları topla, çabuk güçlen, dayan.',
    rules: `${HORDE_WAVES} dalga · her ${HORDE_ELITE_EVERY} dalgada elit, her ${HORDE_BOSS_EVERY} dalgada boss · skor: dalga ve süre`,
  },
  timerush: {
    id: 'timerush', name: 'Hız Koşusu', color: '#22d3ee',
    description: 'Beş kısa kat, tek saat. Hızlı temizle, süre kazan, rekorunu kır.',
    rules: `${TIMERUSH_FLOORS} kat · ${TIMERUSH_START_SEC} sn ile başla · hızlı ve hasarsız oda süre kazandırır`,
  },
  cursed: {
    id: 'cursed', name: 'Lanetli Sefer', color: '#e879f9',
    description: 'Lanetleri sen seç. Ne kadar ısı, o kadar ödül.',
    rules: `${STORY_FLOORS} kat · lanetler zorluğun üstüne biner · ısı başına +%${Math.round(CURSE_REWARD_PER_HEAT * 100)} ödül`,
  },
  daily: {
    id: 'daily', name: 'Günlük Sefer', color: '#38bdf8',
    description: 'Bugünün zindanı herkes için aynı. Bir gün, bir harita.',
    rules: `${STORY_FLOORS} kat · tarihe bağlı harita ve kat etkileri · zorluk sabit`,
    fixedDifficulty: DAILY_DIFFICULTY,
  },
  abyss: {
    id: 'abyss', name: 'Derin Zindan', color: '#8b5cf6',
    description: 'Karanmir düştü; Ateş-i Kadim\'in kökü daha aşağıda. Beş kat, hiçlik yarıkları açan üç boss.',
    rules: `${ABYSS_LAST_FLOOR - ABYSS_FIRST_FLOOR + 1} kat · ${ABYSS_BOSS_FLOORS.length} boss · seviye ${ABYSS_START_LEVEL} ile başla · Karanmir'i yenince açılır`,
  },
  weekly: {
    id: 'weekly', name: 'Haftalık Sefer', color: '#34d399',
    description: 'Bu haftanın zindanı ve üç mutatörü herkes için aynı.',
    rules: `${STORY_FLOORS} kat · ${WEEKLY_MUTATOR_COUNT} sabit mutatör · haftaya bağlı harita · zorluk sabit`,
    fixedDifficulty: WEEKLY_DIFFICULTY,
  },
  // [training] 10 Ara 2026, sahibi: "training modu da ekleyelim kuklaya vuralım karakterleri tanıyabilelim"
  training: {
    id: 'training', name: 'Antrenman', color: '#94a3b8',
    description: 'Kuklaya vur, sınıfları tanı. Yetenek, kombo, tılsım ve silahları dilediğince dene.',
    rules: 'Ödül yok · sıralama yok · sınıf, seviye, tılsım ve silah anında değişir',
  },
  // [duel] 10 Ara 2026, sahibi: "bir de 1v1 ve 2v2 modu da ekleyelim arena düello tarzında olsun"
  duel1v1: {
    id: 'duel1v1', name: 'Düello 1v1', color: '#f97316',
    description: 'Kapalı arenada teke tek. Küreleri kap, halkadan kaç, rakibini yere ser.',
    rules: `${DUEL_TUNING.roundsToWin} raunt alan kazanır · halka daralır · her raunt bir tılsım · boş yere bot`,
  },
  duel2v2: {
    id: 'duel2v2', name: 'Düello 2v2', color: '#ef4444',
    description: 'İkiye iki arena. Arkadaşınla omuz omuza, karşı takımı silen raundu alır.',
    rules: `${DUEL_TUNING.roundsToWin} raunt alan kazanır · halka daralır · her raunt bir tılsım · boş yere bot`,
  },
} as const;

export const MODE_ORDER: readonly GameModeId[] = ['story', 'endless', 'bossrush', 'horde', 'timerush', 'cursed', 'daily', 'weekly', 'abyss', 'training', 'duel1v1', 'duel2v2'];

/** [training] [duel] Tek arenada geçen, kat ilerleyişi olmayan modlar: sefer kuralları (oda, olay, takım hedefi) işlemez. */
export const ARENA_MODES: ReadonlySet<GameModeId> = new Set<GameModeId>(['training', 'duel1v1', 'duel2v2']);
export function isArenaMode(mode: GameModeId | undefined | null): boolean {
  return !!mode && ARENA_MODES.has(mode);
}
/** [duel] Düello modunda takım başına oyuncu (1v1 → 1, 2v2 → 2); düello değilse 0. */
export function duelTeamSize(mode: GameModeId | undefined | null): number {
  return mode === 'duel1v1' ? 1 : mode === 'duel2v2' ? 2 : 0;
}

/** Hikâyeyi bitirmeden seçilemeyen modlar (ModePicker kilidi; sunucu da reddetmez, kilit yereldir). */
export const POSTGAME_MODES: ReadonlySet<GameModeId> = new Set<GameModeId>(['abyss']);
export const DEFAULT_MODE: GameModeId = 'story';
/** Karanmir'de biten modlar: zafer hikâyeyi kapatır (sonsöz filmi ve metni, shared/lore.ts). */
export const STORY_ENDING_MODES: ReadonlySet<GameModeId> = new Set<GameModeId>(['story', 'daily', 'weekly', 'cursed']);

export function isGameModeId(value: unknown): value is GameModeId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(GAME_MODES, value);
}

export function modeDef(id: GameModeId | undefined | null): GameModeDef {
  return GAME_MODES[id ?? DEFAULT_MODE] ?? GAME_MODES[DEFAULT_MODE];
}

/**
 * Herhangi bir kat numarasını 1-10 arası tema katına çevirir. Palet, canavar
 * havuzu, tehlike sıvısı, müzik ve anlatı hep bu değerle aranır; böylece
 * sonsuz modda 11. kat 1. katın temasına döner.
 */
export function themeFloorOf(floor: number): number {
  if (!Number.isFinite(floor) || floor < 1) return 1;
  const f = Math.floor(floor);
  return f <= STORY_FLOORS ? f : ((f - 1) % STORY_FLOORS) + 1;
}

/** Sonsuz modda kaçıncı tur (ilk 10 kat = 0). */
export function loopOf(floor: number): number {
  return Math.max(0, Math.floor((floor - 1) / STORY_FLOORS));
}

export function firstFloor(mode: GameModeId): number {
  if (mode === 'abyss') return ABYSS_FIRST_FLOOR;
  return mode === 'bossrush' ? BOSS_RUSH_FLOORS[0] : 1;
}

/** Bu kattan önce oynanan kat (dükkân açıkken sayaç sıradaki katı gösterir); ilk kattaysa kendisi. */
export function previousFloor(mode: GameModeId, floor: number): number {
  if (mode === 'bossrush') {
    const i = BOSS_RUSH_FLOORS.indexOf(floor);
    return i > 0 ? BOSS_RUSH_FLOORS[i - 1] : floor;
  }
  return Math.max(firstFloor(mode), floor - 1);
}

/** Bu kattan sonra gelen kat; sefer burada bitiyorsa null. */
export function nextFloor(mode: GameModeId, floor: number): number | null {
  if (mode === 'endless') return floor + 1;
  if (mode === 'abyss') return floor < ABYSS_LAST_FLOOR ? floor + 1 : null;
  // Kuşatma tek meydandır: kat ilerlemesi yok, sefer dalgalarla biter. Antrenman ve Düello da tek arena.
  if (mode === 'horde' || isArenaMode(mode)) return null;
  if (mode === 'timerush') return floor < TIMERUSH_FLOORS ? floor + 1 : null;
  if (mode === 'bossrush') {
    const i = BOSS_RUSH_FLOORS.indexOf(floor);
    return i >= 0 && i < BOSS_RUSH_FLOORS.length - 1 ? BOSS_RUSH_FLOORS[i + 1] : null;
  }
  return floor < STORY_FLOORS ? floor + 1 : null;
}

/** Bu katın boss'u yenilince sefer zaferle biter mi? */
export function isFinalFloor(mode: GameModeId, floor: number): boolean {
  return nextFloor(mode, floor) === null;
}

export function isBossFloor(mode: GameModeId, floor: number): boolean {
  if (mode === 'bossrush') return true;
  if (mode === 'horde' || isArenaMode(mode)) return false;
  if (mode === 'timerush') return floor === TIMERUSH_FLOORS;
  if (mode === 'abyss') return ABYSS_BOSS_FLOORS.includes(floor);
  if (floor <= STORY_FLOORS) return STORY_BOSS_FLOORS.includes(floor);
  return mode === 'endless' && floor % ENDLESS_BOSS_EVERY === 0;
}

/** 10. katın değerleri üstüne binen sonsuz mod çarpanları (kat ≤ 10 için 1). */
export function endlessHpMult(floor: number, mode?: GameModeId): number {
  if (mode === 'abyss') return ABYSS_HP_MULT + Math.max(0, floor - ABYSS_FIRST_FLOOR) * ABYSS_HP_STEP;
  return floor <= STORY_FLOORS ? 1 : Math.pow(ENDLESS_HP_GROWTH, floor - STORY_FLOORS);
}
export function endlessAttackMult(floor: number, mode?: GameModeId): number {
  if (mode === 'abyss') return ABYSS_ATTACK_MULT + Math.max(0, floor - ABYSS_FIRST_FLOOR) * ABYSS_ATTACK_STEP;
  return floor <= STORY_FLOORS ? 1 : Math.pow(ENDLESS_ATTACK_GROWTH, floor - STORY_FLOORS);
}

/** Bu katta kaç modifiye edici çekilir. */
export function modifierCount(mode: GameModeId, floor: number): number {
  if (mode === 'bossrush' || mode === 'horde' || mode === 'timerush' || isArenaMode(mode)) return 0;
  // Haftalık Sefer: kat başına çekiliş yok, haftanın sabit üçlüsü geçerli.
  if (mode === 'weekly') return 0;
  if (mode === 'abyss') return ABYSS_MODIFIERS;
  if (floor > STORY_FLOORS) {
    return Math.min(
      ENDLESS_MODIFIER_CAP,
      ENDLESS_MODIFIER_BASE + Math.floor((floor - STORY_FLOORS) / ENDLESS_MODIFIER_STEP_FLOORS),
    );
  }
  return floor >= 7 ? 2 : floor >= 4 ? 1 : 0;
}

/** Boss Koşusu'nda kaçıncı boss (1 tabanlı); diğer modlarda 0. */
export function bossRushStage(floor: number): number {
  return BOSS_RUSH_FLOORS.indexOf(floor) + 1;
}

/** HUD ve oyun sonu için ilerleme etiketi: "Kat 3/10", "Derinlik 14", "Boss 2/5". */
export function floorLabel(mode: GameModeId, floor: number): string {
  if (mode === 'endless') return `Derinlik ${floor}`;
  if (mode === 'abyss') return `Derin Kat ${floor - ABYSS_FIRST_FLOOR + 1}/${ABYSS_LAST_FLOOR - ABYSS_FIRST_FLOOR + 1}`;
  if (mode === 'horde') return 'Kuşatma';
  if (isArenaMode(mode)) return GAME_MODES[mode].name;
  if (mode === 'timerush') return `Kat ${floor}/${TIMERUSH_FLOORS}`;
  if (mode === 'bossrush') return `Boss ${Math.max(1, bossRushStage(floor))}/${BOSS_RUSH_FLOORS.length}`;
  return `Kat ${floor}/${STORY_FLOORS}`;
}

/** İlerleme noktaları: kaç adım var, kaçıncısındayız (sonsuzda turun içindeki kat). */
export function floorProgress(mode: GameModeId, floor: number): { step: number; total: number } {
  if (mode === 'bossrush') return { step: Math.max(1, bossRushStage(floor)), total: BOSS_RUSH_FLOORS.length };
  if (mode === 'horde' || isArenaMode(mode)) return { step: 1, total: 1 };
  if (mode === 'abyss') {
    return { step: Math.max(1, floor - ABYSS_FIRST_FLOOR + 1), total: ABYSS_LAST_FLOOR - ABYSS_FIRST_FLOOR + 1 };
  }
  if (mode === 'timerush') return { step: Math.min(TIMERUSH_FLOORS, floor), total: TIMERUSH_FLOORS };
  return { step: themeFloorOf(floor), total: STORY_FLOORS };
}

/** Skor olarak kaydedilen derinlik: Boss Koşusu'nda yenilen boss sayısı değil, aşama. */
export function runDepth(mode: GameModeId, floor: number): number {
  return mode === 'bossrush' ? Math.max(1, bossRushStage(floor)) : floor;
}
