// ==========================================
// Dungeon Mates — Run İstatistikleri ve Ödüller
//
// Sunucu her oyuncu için bunları run boyunca biriktirir ve run bittiğinde
// `game:run_summary` ile yollar. Ödüller saf bir fonksiyonla hesaplanır ki hem
// sunucu hem denetim betiği aynı kuralı kullansın.
// ==========================================

import type { PlayerClass } from './classes';
import type { DifficultyId } from './difficulty';
import type { GameModeId } from './modes';
import type { BlessingId } from './blessings';
import type { MonsterFamily, MonsterType } from './monsters';
import type { FloorModifierId } from './floor-modifiers';
import type { ModeResult } from './run-events';
import type { CoopRunSummary } from './coop';
import type { FloorRunFacts } from './floors';

export type PlayerRunStats = {
  playerId: string;
  name: string;
  playerClass: PlayerClass;
  level: number;
  damageDealt: number;
  damageTaken: number;
  kills: number;
  /** Elit ve şampiyon öldürmeleri (kills'in içinde de sayılır). */
  eliteKills: number;
  /** Başkasına ya da yetenekle kendine yapılan iyileştirme. */
  healingDone: number;
  revives: number;
  goldCollected: number;
  combosTriggered: number;
  deaths: number;
  blessings: BlessingId[];
  /** İkinci yetenek (C / sağ tık) kaç kez kullanıldı. */
  secondaryUses: number;
  /** Cihaz profil kimliği (liderlik tablosu; shared/leaderboard.ts). Eski istemcide yok. */
  profileId?: string;
  /** Bot yoldaş: liderlik tablosuna satır yazılmaz. */
  isBot?: boolean;
};

/** Yenilen bir boss: türü, dövüşün süresi ve o sırada kimsenin düşüp düşmediği. */
export type BossKillFact = {
  type: MonsterType;
  /** Boss odasına girişten boss'un ölümüne, saniye. */
  seconds: number;
};

/**
 * Takımın tamamına ait sayaçlar. Mücadeleler (`shared/challenges.ts`) ilerlemeyi
 * yalnız buradan ve `PlayerRunStats`'tan hesaplar; istemci tahmin yürütmez.
 */
export type RunPartyFacts = {
  partySize: number;
  /** Seferin başından beri geçen süre, saniye. */
  durationSec: number;
  /** Tamamlanan kat sayısı (zaferde son kat dahil). */
  floorsCleared: number;
  /** Kimse yere düşmeden tamamlanan kat sayısı. */
  flawlessFloors: number;
  killsByFamily: Record<MonsterFamily, number>;
  championKills: number;
  bossKills: BossKillFact[];
  chestsOpened: number;
  /** Tamamlanan Meydan odaları. */
  arenasCleared: number;
  /** Takımdaki toplam düşüş (Anka Közü ile geri alınanlar sayılmaz). */
  downs: number;
  /** Haftalık Sefer'in sabit mutatörleri (diğer modlarda boş). */
  mutators: FloorModifierId[];
  /** Kuşatma: temizlenen dalga sayısı. */
  hordeWaves?: number;
  /** Tamamlanan sefer içi olaylar (Lanetli Sandık, Sınav Taşı, yakalanan cüce). */
  eventsCompleted?: number;
  /** Yakalanan Hazine Cücesi. */
  goblinsCaught?: number;
  /** Lanetli Sefer'in ısısı (diğer modlarda 0). */
  heat?: number;
  /** Kat keşfi ve Kodeks sayaçları (server/FloorDirector.ts). */
  floors?: FloorRunFacts;
};

export function emptyFamilyKills(): Record<MonsterFamily, number> {
  return { undead: 0, beast: 0, ooze: 0, guardian: 0, ember: 0 };
}

export type RunAwardId = 'top_damage' | 'guardian_angel' | 'treasure_hunter' | 'combo_master' | 'iron_wall' | 'untouchable';

export type RunAward = {
  id: RunAwardId;
  title: string;
  /** Kısa gerekçe: "12.480 hasar". */
  detail: string;
  playerId: string;
  playerName: string;
  emoji: string;
};

export type RunSummary = {
  outcome: 'victory' | 'defeat';
  difficulty: DifficultyId;
  /** Game mode of the run. */
  mode: GameModeId;
  /** Günlük Sefer: the UTC day the dungeon was seeded with. */
  dailySeed?: string;
  /** Haftalık Sefer: the ISO week the dungeon was seeded with ("2026-W49"). */
  weeklySeed?: string;
  floor: number;
  players: PlayerRunStats[];
  awards: RunAward[];
  /** Sunucunun bu sefere verdiği kimlik: aynı özet iki kez işlenmesin diye. */
  runId: string;
  party: RunPartyFacts;
  /** Moda özel sonuç: Kuşatma dalgaları, Hız Koşusu süresi ve ara zamanları, lanetler. */
  modeResult?: ModeResult;
  /** Takım özeti: takım ödülleri, uyumlar, hedefler (yalnız 2+ kişide; shared/coop.ts). */
  coop?: CoopRunSummary;
  /** Sıralamaya girer mi: geliştirme yardımcısı açıkken sunucu `false` yazar (shared/leaderboard.ts). */
  ranked?: boolean;
};

/**
 * Sefer sürerken gönderilen ara özet (`game:run_progress`): aynı sayaçlar, sonuç
 * ve ödül yok. Oyun içi mücadele izleyicisi bunu okur.
 */
export type RunProgress = Omit<RunSummary, 'outcome' | 'awards' | 'coop' | 'ranked'>;

const fmt = (n: number): string => Math.round(n).toLocaleString('tr-TR');

type AwardRule = {
  id: RunAwardId;
  title: string;
  emoji: string;
  /** Ödülün puanı; 0 ya da altı "kimse hak etmedi" demek. */
  score: (s: PlayerRunStats) => number;
  detail: (s: PlayerRunStats) => string;
  /** Tek kişilik oyunda da verilsin mi? */
  solo: boolean;
};

const AWARD_RULES: readonly AwardRule[] = [
  {
    id: 'top_damage', title: 'En Çok Hasar', emoji: '⚔️', solo: false,
    score: (s) => s.damageDealt,
    detail: (s) => `${fmt(s.damageDealt)} hasar`,
  },
  {
    id: 'guardian_angel', title: 'Koruyucu Melek', emoji: '🪽', solo: false,
    // Bir canlandırma, epey iyileştirmeye bedel: takımı ayakta tutan odur.
    score: (s) => s.revives * 400 + s.healingDone,
    detail: (s) => s.revives > 0
      ? `${s.revives} canlandırma, ${fmt(s.healingDone)} iyileştirme`
      : `${fmt(s.healingDone)} iyileştirme`,
  },
  {
    id: 'treasure_hunter', title: 'Hazine Avcısı', emoji: '💰', solo: false,
    score: (s) => s.goldCollected,
    detail: (s) => `${fmt(s.goldCollected)} altın`,
  },
  {
    id: 'combo_master', title: 'Tepkime Ustası', emoji: '🧪', solo: true,
    score: (s) => (s.combosTriggered >= 3 ? s.combosTriggered : 0),
    detail: (s) => `${s.combosTriggered} kombo`,
  },
  {
    id: 'iron_wall', title: 'Demir Duvar', emoji: '🛡️', solo: false,
    score: (s) => s.damageTaken,
    detail: (s) => `${fmt(s.damageTaken)} hasar göğüsledi`,
  },
  {
    id: 'untouchable', title: 'Dokunulmaz', emoji: '✨', solo: true,
    // Hiç ölmeden, en az birkaç öldürmeyle bitirene.
    score: (s) => (s.deaths === 0 && s.kills >= 10 ? 1 + s.kills / 1000 : 0),
    detail: () => 'Hiç ölmeden',
  },
];

/** En fazla bu kadar ödül gösterilir. */
export const MAX_RUN_AWARDS = 4;

/**
 * Ödülleri hesapla. Her ödül en yüksek puanlı oyuncuya gider; puanı olmayan ödül
 * verilmez. Tek kişilikte yalnızca kıyas gerektirmeyenler verilir.
 */
export function computeRunAwards(players: readonly PlayerRunStats[]): RunAward[] {
  const awards: RunAward[] = [];
  if (players.length === 0) return awards;
  const isSolo = players.length === 1;

  for (const rule of AWARD_RULES) {
    if (awards.length >= MAX_RUN_AWARDS) break;
    if (isSolo && !rule.solo) continue;
    let best: PlayerRunStats | null = null;
    let bestScore = 0;
    for (const p of players) {
      const score = rule.score(p);
      if (score > bestScore) { bestScore = score; best = p; }
    }
    if (!best) continue;
    awards.push({
      id: rule.id,
      title: rule.title,
      detail: rule.detail(best),
      playerId: best.playerId,
      playerName: best.name,
      emoji: rule.emoji,
    });
  }
  return awards;
}
