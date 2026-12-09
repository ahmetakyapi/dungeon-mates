/**
 * [resume] Kat başı kaydı: sunucu yeniden başlasa da (yeni sürüm yayını) sefer sürsün.
 *
 * Sunucu her katın başında seferin özünü bu biçimde istemcilere yollar (`run:checkpoint`),
 * imzalı (HMAC). Sunucu kapanırken `server:restarting` der; istemci yeni sunucuya bağlanınca
 * kaydı `room:resume` ile sunar, oda aynı kodla o katın başından yeniden kurulur. Kat içindeki
 * ilerleme gider, seviye/tılsım/silah/altın kalır. İmza doğrulanamazsa sefer sürer ama
 * liderliğe sayılmaz. Sunucu kayda yalnız kendi yazdığı alanlar için güvenir; biçimi bozuk
 * ya da eski kayıt reddedilir.
 */
import type { DifficultyId } from './difficulty';
import type { GameModeId } from './modes';

/** Biçim değişince artar: eski sürümün kaydı yeni sunucuda okunmaz (sefer yeniden başlar). */
export const CHECKPOINT_VERSION = 1;
/** Bundan eski kayıt kabul edilmez. */
export const CHECKPOINT_MAX_AGE_MS = 3 * 60 * 60 * 1000;
/** İstemcinin sakladığı kaydın üst sınırı (bayt); sunucu da bundan büyüğünü okumaz. */
export const CHECKPOINT_MAX_BYTES = 256 * 1024;
/** Sunucu kapanırken odalara duyurudan sonra bekleme (sn): istemci son kaydını alır, sonra kopar. */
export const RESTART_NOTICE_MS = 1500;

/** Bir kahramanın kaydı. `hero` sunucunun `Player` nesnesinin düz kopyası (sunucu okur). */
export type CheckpointHero = {
  id: string;
  name: string;
  bot: boolean;
  /** Bot sınıfı takıma göre kendiliğinden mi seçildi. */
  botAuto?: boolean;
  hero: unknown;
  build?: unknown;
  run?: unknown;
  profileId?: string;
};

export type RunCheckpoint = {
  v: number;
  /** Oda kodu: kayıt yalnız aynı koda kurulur. */
  code: string;
  /** Yazıldığı an (ms). */
  at: number;
  mode: GameModeId;
  difficulty: DifficultyId;
  curses?: unknown;
  isSolo: boolean;
  soloOrigin: boolean;
  floor: number;
  runId: string;
  playerCount: number;
  partyFacts: unknown;
  heroes: CheckpointHero[];
};
