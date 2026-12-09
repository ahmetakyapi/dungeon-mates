// ==========================================
// Dungeon Mates — Antrenman (training) modu
//
// [training] 10 Ara 2026, sahibi: "training modu da ekleyelim kuklaya vuralım karakterleri
// tanıyabilelim oradan karakterde değiştirebilelim anlık olarak yetenekleri komboları itemleri
// her şeyi oradan deneyebilelim".
//
// Tek sakin meydan, ölmeyen kuklalar (sayaçlı), anında sınıf / seviye / tılsım / silah değişimi.
// Kurallar server/TrainingDirector.ts'te; arayüz src/components/game/arena/. Ödül, sıralama,
// mücadele ilerlemesi yok (RunSummary gönderilmez).
// ==========================================

import { CLASS_ORDER, type PlayerClass } from './classes';
import { MONSTER_STATS, isBossMonster, type MonsterType } from './monsters';
import { isRelicId, type RelicId } from './relics';
import { WEAPONS } from './weapons';
import { TICK_RATE } from './constants';

/** Kuklanın davranışı: durur, daire çizer ya da hafifçe karşılık verir. */
export type DummyBehavior = 'still' | 'move' | 'fight';
/** Kuklanın üstünde tutulan durum (kombo denemesi için her saniye tazelenir). */
export type DummyElement = 'none' | 'chill' | 'burn' | 'poison';

export const DUMMY_BEHAVIORS: readonly DummyBehavior[] = ['still', 'move', 'fight'];
export const DUMMY_ELEMENTS: readonly DummyElement[] = ['none', 'chill', 'burn', 'poison'];

export const DUMMY_BEHAVIOR_INFO: Record<DummyBehavior, { name: string; hint: string }> = {
  still: { name: 'Durağan', hint: 'Yerinde durur, vurulmayı bekler' },
  move: { name: 'Gezen', hint: 'Yavaşça daire çizer: hareketli hedefe nişan' },
  fight: { name: 'Karşılık Veren', hint: 'Hafifçe vurur: takla ve savuşturma denemesi' },
};
export const DUMMY_ELEMENT_INFO: Record<DummyElement, { name: string; color: string }> = {
  none: { name: 'Durumsuz', color: '#cbd5e1' },
  chill: { name: 'Üşümüş', color: '#7dd3fc' },
  burn: { name: 'Yanan', color: '#fb923c' },
  poison: { name: 'Zehirli', color: '#a3e635' },
};

/** Bütün sayılar burada; sunucu ve panel aynı tablodan okur. */
export const TRAINING_TUNING = {
  /** Kukla hangi canavarın gövdesiyle çizilir (taş heykel: Gargoyl). */
  dummyBody: 'gargoyle' as MonsterType,
  /** Kukla adı (dünyada ve panelde). */
  dummyName: 'Kukla',
  /** Kuklanın azami canı; sıfıra inmez, 1'de durur. */
  dummyHp: 6000,
  /** Zırhlı kuklanın savunması (sıradan kukla 0). */
  armorDefense: 45,
  /** Bu kadar tick vuruş almayan kukla tam cana döner ve sayaçları kapanır. */
  resetAfterTicks: TICK_RATE * 3,
  /** Saniyede hasar penceresi. */
  dpsWindowTicks: TICK_RATE * 5,
  /** İki isabet arasındaki en uzun boşluk: aşılınca isabet zinciri biter. */
  comboGapTicks: Math.round(TICK_RATE * 1.5),
  /** Karşılık veren kuklanın vuruş çarpanı (canavarın kendi saldırısına). */
  fightAttackMult: 0.3,
  /** Gezen kuklanın daire yarıçapı (karo) ve açısal hızı (rad/tick). */
  moveRadius: 2.6,
  moveSpeed: 0.035,
  /** Kukla tavanı. */
  maxDummies: 8,
  /** Seçilen canavardan aynı anda en çok. */
  maxMonsters: 10,
  /** Paneli açan tuş (oyuncu başka eyleme atadıysa yalnız düğme). */
  panelKey: 'KeyK',
  /** Seviye seçicinin sınırları. */
  minLevel: 1,
  maxLevel: 15,
  /** Durum tazeleme süresi (tick). */
  elementTicks: TICK_RATE * 2,
  /** Arena boyutu. */
  arenaW: 44,
  arenaH: 30,
  /** Kuklaların başlangıç düzeni: oyuncunun sağında yay. */
  startDummies: [
    { behavior: 'still', element: 'none', armored: false },
    { behavior: 'still', element: 'none', armored: true },
    { behavior: 'move', element: 'none', armored: false },
    { behavior: 'fight', element: 'none', armored: false },
  ] as ReadonlyArray<{ behavior: DummyBehavior; element: DummyElement; armored: boolean }>,
} as const;

/** Antrenmanda çağrılabilen canavarlar: boss ve Bekçi değil (oda/faz kuralları ister). */
export const TRAINING_MONSTERS: readonly MonsterType[] = (Object.keys(MONSTER_STATS) as MonsterType[])
  .filter((t) => !isBossMonster(t));

/** Panelden sunucuya: tek olay, tür alanıyla. */
export type TrainingAction =
  | { t: 'class'; cls: PlayerClass }
  | { t: 'level'; level: number }
  | { t: 'relic'; id: RelicId; add: boolean }
  | { t: 'clear_relics' }
  | { t: 'weapon'; id: string }
  | { t: 'refill' }
  | { t: 'cooldowns' }
  | { t: 'god'; on: boolean }
  | { t: 'dummy'; behavior: DummyBehavior; element: DummyElement; armored: boolean }
  | { t: 'dummy_mode'; behavior: DummyBehavior }
  | { t: 'monster'; type: MonsterType }
  | { t: 'clear' }
  | { t: 'reset_stats' };

/** İstemciden gelen yükü süzer; tanınmayanı null döner. */
export function sanitizeTrainingAction(raw: unknown): TrainingAction | null {
  if (!raw || typeof raw !== 'object') return null;
  const a = raw as Record<string, unknown>;
  switch (a.t) {
    case 'class':
      return CLASS_ORDER.includes(a.cls as PlayerClass) ? { t: 'class', cls: a.cls as PlayerClass } : null;
    case 'level': {
      const n = Math.floor(Number(a.level));
      if (!Number.isFinite(n)) return null;
      return { t: 'level', level: Math.max(TRAINING_TUNING.minLevel, Math.min(TRAINING_TUNING.maxLevel, n)) };
    }
    case 'relic':
      return isRelicId(a.id) ? { t: 'relic', id: a.id, add: a.add !== false } : null;
    case 'weapon':
      return typeof a.id === 'string' && WEAPONS.some((w) => w.id === a.id) ? { t: 'weapon', id: a.id } : null;
    case 'god':
      return { t: 'god', on: a.on === true };
    case 'dummy': {
      const behavior = DUMMY_BEHAVIORS.includes(a.behavior as DummyBehavior) ? a.behavior as DummyBehavior : 'still';
      const element = DUMMY_ELEMENTS.includes(a.element as DummyElement) ? a.element as DummyElement : 'none';
      return { t: 'dummy', behavior, element, armored: a.armored === true };
    }
    case 'dummy_mode':
      return DUMMY_BEHAVIORS.includes(a.behavior as DummyBehavior) ? { t: 'dummy_mode', behavior: a.behavior as DummyBehavior } : null;
    case 'monster':
      return TRAINING_MONSTERS.includes(a.type as MonsterType) ? { t: 'monster', type: a.type as MonsterType } : null;
    case 'clear_relics': case 'refill': case 'cooldowns': case 'clear': case 'reset_stats':
      return { t: a.t };
    default:
      return null;
  }
}

/** Kuklanın sayaçları (`GameState.training.dummies`). */
export type DummyStats = {
  id: string;
  behavior: DummyBehavior;
  element: DummyElement;
  armored: boolean;
  /** Son `dpsWindowTicks` içindeki saniyede hasar. */
  dps: number;
  /** Son isabetin hasarı. */
  last: number;
  /** Kesintisiz isabet zinciri (boşluk `comboGapTicks`'i aşınca biter). */
  combo: number;
  /** Bu zincirde verilen toplam hasar. */
  total: number;
  /** Tek isabette en yüksek. */
  best: number;
};

export type TrainingState = {
  /** Ölümsüzlük açık olan oyuncu kimlikleri. */
  god: string[];
  dummies: DummyStats[];
  /** Çağrılmış canlı canavar sayısı. */
  monsters: number;
};
