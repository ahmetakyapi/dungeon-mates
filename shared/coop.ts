// ==========================================
// Dungeon Mates — Takım Oyunu (co-op sistemleri)
//
// Birlikte oynamayı ödüllendiren her şeyin verisi burada; kuralları
// server/CoopDirector.ts yürütür, istemci yalnız `GameState.coop`'u çizer
// (renderer/CoopFx.ts, components/game/coop/). Yalnız 2+ kişilik partilerde
// (botlar sayılır) çalışır; tek kişilik seferde `coop` hiç gönderilmez.
//
//   Uyumlar (SYNERGIES)   — sınıflar arası etkileşimler: bir dostun alanından
//                           geçen mermi güçlenir, iki yetenek aynı anda
//                           kullanılınca ikiliye özgü Ortak Hamle doğar,
//                           şifa dalgası dostları arındırıp kalkanlar, iki
//                           yandan vurulan canavar sendeler, iki kişi aynı anda
//                           canlandırınca hızlanır.
//   İşaretler (PINGS)     — dünyaya ya da haritaya "buraya / dikkat / saldır /
//                           ganimet / yardım"; canavar, sandık, ganimet ve kapı
//                           üstünde kendiliğinden doğru türü seçer.
//   Sözler (EMOTES)       — kısa Türkçe sözler, kahramanın başının üstünde.
//   Takım Hedefi          — her katta bir ortak hedef; tamamlanınca takım ödülü
//                           oylanır (TEAM_REWARDS).
//   Adil ganimet          — altın takıma eşit bölünür, aynı sınıftan iki kişinin
//                           isteyebileceği silah "İhtiyaç / Pas" ile zarlanır,
//                           tek sahipli silah kısa süre ona ayrılır; altın
//                           takım arkadaşına verilebilir.
//   Takım odaları         — İkiz Mühür (iki taş aynı anda tutulur), Eş Kollar
//                           (iki kol aynı anda çekilir). Botlar ikisini de yapar.
//   Takım ödülleri        — sefer sonunda sunucu sayaçlarından (computeTeamAwards).
// ==========================================

import { CLASS_ORDER, type PlayerClass } from './classes';
import { TICK_RATE } from './constants';
import type { DifficultyId } from './difficulty';
import type { FloorObjectiveKind } from './floors';

// --- Genel ---
/** En az bu kadar kişi (botlar dahil) varken takım sistemleri açılır. */
export const COOP_MIN_PARTY = 2;

// ==========================================
// Uyumlar
// ==========================================

export type SynergyId =
  | 'kor_mermi' | 'buz_mermi' | 'zehir_mermi' | 'sisli_nisan'
  | 'arinma' | 'capraz_ates' | 'firsat' | 'ortak_hamle' | 'omuz_omuza';

export type SynergyInfo = {
  name: string;
  /** Kısa açıklama (ipucu, rehber). */
  text: string;
  color: string;
};

export const SYNERGY_INFO: Record<SynergyId, SynergyInfo> = {
  kor_mermi: { name: 'Kor Mermisi', color: '#ff8a3d', text: 'Dostun alevinden geçen mermi ateş alır ve sertleşir' },
  buz_mermi: { name: 'Buz Mermisi', color: '#7dd3fc', text: 'Dostun buzundan geçen mermi dondurur' },
  zehir_mermi: { name: 'Zehir Mermisi', color: '#a3e635', text: 'Dostun asidinden geçen mermi zehirler' },
  sisli_nisan: { name: 'Sisli Nişan', color: '#c4b5fd', text: 'Dostun sisinden atılan mermi kritik vurur' },
  arinma: { name: 'Arınma', color: '#fde68a', text: 'Şifa Dalgası dostları arındırır ve kalkan verir' },
  capraz_ates: { name: 'Çapraz Ateş', color: '#fca5a5', text: 'İki yandan vurulan canavar sendeler ve fazladan hasar alır' },
  firsat: { name: 'Fırsat Vuruşu', color: '#fdba74', text: 'Dostun sersemlettiği canavara vuran fazladan hasar verir' },
  ortak_hamle: { name: 'Ortak Hamle', color: '#f5c04a', text: 'İki yetenek aynı anda: ikiliye özgü birleşik vuruş' },
  omuz_omuza: { name: 'Omuz Omuza', color: '#86efac', text: 'İki kişi birlikte canlandırınca kaldırma hızlanır' },
};

/** Dostun zemin alanı → mermiye geçen uyum. */
export const ZONE_SYNERGY: Readonly<Partial<Record<string, SynergyId>>> = {
  ember: 'kor_mermi',
  frost: 'buz_mermi',
  acid: 'zehir_mermi',
  smoke: 'sisli_nisan',
};

export const SYNERGY_TUNING = {
  /** Alandan geçen merminin hasar çarpanı. */
  infuseMult: 1.3,
  /** Sisli Nişan'ın çarpanı (kesin kritik). */
  ambushMult: 1.6,
  /** Buz Mermi'nin yavaşlatması. */
  frostSlowMult: 0.55,
  frostSlowTicks: 40,
  /** Zehir Mermi'nin zehri. */
  poisonTicks: 80,
  /** Kor Mermi'nin yanığı. */
  burnTicks: 60,
  /** Aynı oyuncu için aynı uyumun duyurusu en sık bu kadar tick'te bir (etki her seferinde). */
  calloutCooldownTicks: 3 * TICK_RATE,
  /** Çapraz Ateş: iki vuruş arası en çok, açı farkı en az, çarpan, sendeleme, canavar başına bekleme. */
  crossWindowTicks: TICK_RATE,
  crossMinAngle: (100 * Math.PI) / 180,
  crossBonus: 0.45,
  crossStaggerTicks: 12,
  crossCooldownTicks: 3 * TICK_RATE,
  /** Fırsat Vuruşu: başkasının sersemlettiği canavara isabetin ek hasar payı, canavar başına bekleme. */
  openingBonus: 0.35,
  openingCooldownTicks: 2 * TICK_RATE,
  /** Arınma: kalkan (azami canın oranı) ve süresi. */
  cleanseBarrierFrac: 0.15,
  cleanseBarrierTicks: 5 * TICK_RATE,
  /** Ortak Hamle: pencere, iki oyuncu arası en çok mesafe, takım beklemesi. */
  jointWindowTicks: Math.round(1.5 * TICK_RATE),
  jointRange: 7,
  jointCooldownTicks: 10 * TICK_RATE,
  /** Ortak Hamle hasarı: iki oyuncunun saldırı toplamı × bu, yarıçap (karo). */
  jointDamageMult: 2.2,
  jointRadius: 3.4,
  /** Çekim: canavarları ortaya bu kadar çeker (karo, en çok). */
  jointPull: 2.4,
  /** Koruma türü: can ve kalkan (azami canın oranı), yarıçap. */
  jointHealFrac: 0.22,
  jointBarrierFrac: 0.25,
  jointWardRadius: 5,
  /** Duyuru listesinde en çok, ve ne kadar yaşar. */
  fxMax: 6,
  fxTtlTicks: 50,
} as const;

/** Ortak Hamle'nin türü: hasar dalgası, çekip patlatma, koruma halesi. */
export type JointKind = 'nova' | 'pull' | 'ward';
export type JointMove = { name: string; kind: JointKind };

/** İki sınıfın sıralı anahtarı ("warrior+mage"). */
export function classPairKey(a: PlayerClass, b: PlayerClass): string {
  return CLASS_ORDER.indexOf(a) <= CLASS_ORDER.indexOf(b) ? `${a}+${b}` : `${b}+${a}`;
}

/** Her ikiliye bir hamle. Aynı sınıftan ikili `KIN_MOVE`. */
export const JOINT_MOVES: Readonly<Record<string, JointMove>> = {
  'warrior+mage': { name: 'Örs ve Çekiç', kind: 'pull' },
  'warrior+archer': { name: 'Siper Atışı', kind: 'nova' },
  'warrior+healer': { name: 'Kutsal Sur', kind: 'ward' },
  'warrior+rogue': { name: 'Kıskaç', kind: 'nova' },
  'warrior+alchemist': { name: 'Kazan Dibi', kind: 'pull' },
  'mage+archer': { name: 'Yıldız Yağmuru', kind: 'nova' },
  'mage+healer': { name: 'Işık Halesi', kind: 'ward' },
  'mage+rogue': { name: 'Gölge Girdabı', kind: 'pull' },
  'mage+alchemist': { name: 'Simya Patlaması', kind: 'nova' },
  'archer+healer': { name: 'Umut Oku', kind: 'ward' },
  'archer+rogue': { name: 'Çapraz Yağmur', kind: 'nova' },
  'archer+alchemist': { name: 'Zehirli Ağ', kind: 'pull' },
  'healer+rogue': { name: 'Gölge Lütfu', kind: 'ward' },
  'healer+alchemist': { name: 'Can Damlası', kind: 'ward' },
  'rogue+alchemist': { name: 'Sis ve Ateş', kind: 'nova' },
};
export const KIN_MOVE: JointMove = { name: 'Kardeş Hamlesi', kind: 'nova' };

export function jointMoveFor(a: PlayerClass, b: PlayerClass): JointMove {
  if (a === b) return KIN_MOVE;
  return JOINT_MOVES[classPairKey(a, b)] ?? KIN_MOVE;
}

/** Uyum duyurusu (istemci duyuru + halka + ses çıkarır). */
export type CoopFxState = {
  /** Artan sıra numarası: istemci yeniyi buradan anlar. */
  seq: number;
  id: SynergyId;
  /** Görünen ad (Ortak Hamle'de ikilinin hamlesi). */
  name: string;
  /** Tetikleyenler (bir ya da iki oyuncu). */
  a: string;
  b?: string;
  x: number;
  y: number;
  /** Etki yarıçapı (karo), halka için. */
  r: number;
  tick: number;
};

// ==========================================
// İşaretler ve sözler
// ==========================================

export type PingKind = 'here' | 'danger' | 'attack' | 'loot' | 'help';
export const PING_KINDS: readonly PingKind[] = ['here', 'danger', 'attack', 'loot', 'help'];
export function isPingKind(v: unknown): v is PingKind {
  return typeof v === 'string' && (PING_KINDS as readonly string[]).includes(v);
}

export const PING_INFO: Record<PingKind, { label: string; color: string }> = {
  here: { label: 'Buraya', color: '#7dd3fc' },
  danger: { label: 'Dikkat', color: '#f87171' },
  attack: { label: 'Saldır', color: '#fb923c' },
  loot: { label: 'Ganimet', color: '#facc15' },
  help: { label: 'Yardım', color: '#86efac' },
};

export const PING_TUNING = {
  /** Bir işaret bu kadar yaşar. */
  ttlTicks: 5 * TICK_RATE,
  /** Odada aynı anda en çok, kişi başına en çok (eskisi silinir). */
  maxTotal: 10,
  maxPerPlayer: 3,
  /** Jeton kovası: en çok jeton, bir jetonun dolma süresi. */
  bucket: 3,
  refillTicks: 14,
  /** Bağlamsal işaret: bu yarıçaptaki canavar / ganimet / sandık / kapı seçilir (karo). */
  targetRadius: 1.6,
  /** Botlar "saldır" işaretli canavara bu yarıçaptan döner. */
  botFocusRadius: 12,
} as const;

/** Bağlamın türü: işaret neyin üstünde. */
export type PingTarget = 'monster' | 'loot' | 'chest' | 'door' | 'player' | '';

export type PingState = {
  id: number;
  kind: PingKind;
  by: string;
  x: number;
  y: number;
  /** Bağlam ve hedef kimliği (canavar / ganimet / oyuncu). */
  on: PingTarget;
  target?: string;
  /** Haritadan konan işaret. */
  map?: 1;
  /** Bittiği tick (istemci state.tick ile kıyaslar; her tick değişmesin diye). */
  until: number;
};

export type EmoteId =
  | 'thanks' | 'wait' | 'coming' | 'help' | 'nice' | 'group' | 'nomana' | 'ready' | 'sorry' | 'go';
export const EMOTE_IDS: readonly EmoteId[] = ['thanks', 'wait', 'coming', 'help', 'nice', 'group', 'nomana', 'ready', 'sorry', 'go'];
export function isEmoteId(v: unknown): v is EmoteId {
  return typeof v === 'string' && (EMOTE_IDS as readonly string[]).includes(v);
}
export const EMOTE_TEXT: Record<EmoteId, string> = {
  thanks: 'Teşekkürler!',
  wait: 'Bekleyin!',
  coming: 'Geliyorum',
  help: 'Yardım Edin!',
  nice: 'Harika!',
  group: 'Toplanın',
  nomana: 'Manam Bitti',
  ready: 'Hazırım',
  sorry: 'Pardon',
  go: 'Hadi!',
};
export const EMOTE_TUNING = {
  cooldownTicks: Math.round(1.2 * TICK_RATE),
  ttlTicks: Math.round(2.6 * TICK_RATE),
} as const;

export type EmoteState = { seq: number; by: string; id: EmoteId; until: number };

// ==========================================
// Son nefes ve canlandırma
// ==========================================

export const REVIVE_TUNING = {
  /**
   * Canlandırma yarıçapı (karo). `[revive-key]` 10 Ara 2026, sahibi: "ölene kaldırma mekaniği daha
   * tutarlı ve kolay olsun h tuşu olsun": 1,8 karoda takım ayrışması (2,0) kaldıranı halkanın dışına
   * itiyor, kanal kesilip duruyordu; 2,6 karoda yanına gelmek yeter.
   */
  radius: 2.6,
  /** Kanal süresi (tick, tek kişi): 1,5 sn. */
  channelTicks: 30,
  /**
   * Bırakılan kanalın tick başına sönümü. Doluşun dörtte biri: bir takla ya da kısa bir kaçış
   * ilerlemeyi silmez, geri dönen kaldığı yerden sürdürür (eskiden 1: dolduğu hızda sönüyordu).
   */
  decayPerTick: 0.25,
  /** Kanal hızı, aynı anda canlandıran kişi sayısına göre (indeks = kişi). */
  speedByRevivers: [0, 1, 1.7, 2.2, 2.5],
  /** Yerdeki oyuncu sürünebilir: bu hızla (karo/tick). */
  crawlSpeed: 0.035,
} as const;

/**
 * Son Direniş: takımda ayaktaki son insan da düşünce sefer hemen bitmez.
 * `windowSec` boyunca yerdekiler kanamaya ve sürünmeye devam eder, botlar
 * kaldırmayı sürdürür; yerde kanayan bir insan da yanındaki yerdeki arkadaşını
 * (R'yi tutarak) `downedReviveMult` hızıyla kaldırabilir. Pencerede tek bir
 * kaldırma seferi kurtarır; kimse kalkmazsa (ya da kanayan insan kalmazsa)
 * yenilgi. Kat başına `perFloor` kez açılır (ikinci silinme hemen biter).
 * Diriliş Totemi önce gelir. Tek kişilik seferde yok.
 */
export const LAST_STAND_TUNING = {
  windowSec: 7,
  /** Yerdeki kurtarıcının kanal hızı (ayaktakinin oranı). */
  downedReviveMult: 0.5,
  perFloor: 1,
} as const;

export const LAST_STAND_TICKS = LAST_STAND_TUNING.windowSec * TICK_RATE;

/**
 * [stairs-gather] Merdiven Çağrısı: birden çok insan varken merdivene basan takımı anında
 * sürüklemez. Ayaktaki herkes merdivenin `radius` karo yakınındaysa hemen inilir; değilse
 * `seconds` saniyelik geri sayım başlar (herkes görür), dolunca ya da herkes toplanınca inilir.
 * Çağıran merdivenden `cancelRadius` uzaklaşırsa çağrı düşer.
 */
export const STAIRS_GATHER = { seconds: 6, radius: 4.5, cancelRadius: 7 } as const;

/**
 * Son nefes → ruh. Takımda düşen oyuncu yerde kan kaybeder: bu süre içinde bir
 * arkadaşı (ya da bot) kaldırmazsa ruh olur. Ruh savaşmaz, hedef alınmaz, yavaşça
 * süzülür; takım bir odayı temizleyince (ya da ortalık `calmReturnTicks` sakin
 * kalınca) `returnHp` canla bir arkadaşının yanında döner (kat başına
 * `roomReturns` hak, takımın ortak hakkı), haklar bitince sonraki katta
 * (`floorReturnHp`) ya da Diriliş Totemi ile. Aynı katta her yeni
 * düşüş kanama süresini `bleedStepSec` kısaltır (`bleedMinSec` tabanına kadar).
 * Yenilgi: takımdaki bütün insanlar ruh ya da yerde, ve ayakta kimse yok ya da
 * (hepsi ruhsa) katın dönüş hakkı bitti. Tek kişilik seferde bu kurallar yok (zorluk başına can hakkı).
 */
export type DownTuning = {
  bleedSec: number;
  bleedStepSec: number;
  bleedMinSec: number;
  /** Takımın kat başına oda temizliğiyle ruh dönüş hakkı. */
  roomReturns: number;
};

export const DOWN_TUNING: Record<DifficultyId, DownTuning> = {
  easy: { bleedSec: 30, bleedStepSec: 4, bleedMinSec: 16, roomReturns: 99 },
  normal: { bleedSec: 20, bleedStepSec: 4, bleedMinSec: 10, roomReturns: 4 },
  hard: { bleedSec: 15, bleedStepSec: 4, bleedMinSec: 8, roomReturns: 2 },
  nightmare: { bleedSec: 12, bleedStepSec: 3, bleedMinSec: 6, roomReturns: 1 },
};

export const GHOST_TUNING = {
  /** Oda temizlenince dönen ruhun canı (azami canın oranı). */
  returnHp: 0.3,
  /** Yeni katta dönen ruhun canı. */
  floorReturnHp: 0.5,
  /** Dönüşte dokunulmazlık (tick). */
  returnImmunityTicks: 2 * TICK_RATE,
  /** Ruhun süzülme hızı (karo/tick). */
  speed: 0.09,
  /** Ayaktakilerin bu yarıçapında canlı canavar yoksa ortalık sakin (karo). */
  calmRange: 8,
  /** Sakinlik bu kadar sürünce ruh döner (tick) — oda temizliği gibi bir hak harcar. */
  calmReturnTicks: 6 * TICK_RATE,
} as const;

/**
 * Takım ayrışması (sunucu, `server/PlayerSpacing.ts`): ayaktaki kahramanlar aynı
 * karoya yığılmasın diye birbirinden yumuşakça itilir. Tick başına küçük bütçe
 * (yürüyüşün ~%25'i), duvara/lava girmez; taklada, yerde, ruhta ve canlandırırken
 * işlemez. Kahraman ~1,3 karo geniş çizilir; `minDist` altında itme başlar.
 */
export const PLAYER_SPACING = {
  /**
   * Bu mesafenin altında iki ayaktaki kahraman birbirini iter (karo). Çizilen
   * kahraman ~1,3-1,5 karo geniş, ad etiketi daha geniş: 1,6'da dört kişi tek
   * yumak gibi okunuyordu (etiketler ve çubuklar üst üste); 2,0 ile dört ayrı figür.
   */
  minDist: 2.0,
  /**
   * Dikey mesafenin sayıldığı oran: kahraman eninden uzun, dikine üst üste duran ikisi yatay
   * eşikte hâlâ örtüşür — dikine çift ~2,5 karoda (2,0 / 0,8) ayrışmış sayılır.
   */
  vertical: 0.8,
  /** Yerde kanayan iki kahraman arası (yatan figür daha geniş, kaldıran arada durabilsin). */
  downedDist: 1.5,
  /** Örtüşmenin bu oranı bir tick'te düzeltilir. */
  strength: 0.3,
  /** Tick başına en çok itme (karo). */
  maxPush: 0.06,
  /** Duvara çarpan itmenin serbest eksene aktarılan oranı (koridorda dizilme). */
  slide: 0.9,
} as const;

/** Bu kattaki `downsThisFloor`. düşüşün kanama süresi (tick). */
export function bleedTicksFor(t: DownTuning, downsThisFloor: number): number {
  const sec = Math.max(t.bleedMinSec, t.bleedSec - t.bleedStepSec * Math.max(0, downsThisFloor - 1));
  return Math.round(sec * TICK_RATE);
}

// ==========================================
// Takım Hedefi
// ==========================================

export type TeamGoalId = 'flawless' | 'elite_hunt' | 'together' | 'synergy' | 'coop_room';

export type TeamGoalInfo = { name: string; text: (target: number) => string };

export const TEAM_GOAL_INFO: Record<TeamGoalId, TeamGoalInfo> = {
  flawless: { name: 'Kimse Düşmesin', text: () => 'Katı kimse yere düşmeden bitirin' },
  elite_hunt: { name: 'Elit Avı', text: (n) => `${n} eliti en az iki kişi vurarak ${TEAM_GOAL_TUNING.eliteWindowSec} sn içinde indirin` },
  together: { name: 'Omuz Omuza', text: (n) => `${n} odayı herkes içerideyken temizleyin` },
  synergy: { name: 'Uyum', text: (n) => `${n} takım uyumu tetikleyin` },
  coop_room: { name: 'Mühür Ustası', text: () => 'Katın takım odasını açın' },
};

export const TEAM_GOAL_TUNING = {
  eliteWindowSec: 15,
  eliteTarget: 1,
  togetherTarget: 3,
  synergyTarget: 5,
  /** Ağırlıklar (uygun olmayan hedef çekilmez). */
  weights: { flawless: 3, elite_hunt: 2, together: 3, synergy: 3, coop_room: 2 } as Record<TeamGoalId, number>,
} as const;

/**
 * Aynı anlama gelen hedef çiftleri: Takım Hedefi çekildikten sonra kat hedefi
 * (`shared/floors.ts`) bu türlerden birine düşerse sıradakine kayar
 * ("Kimse Düşmesin" ile "Kırılmayan Zincir" aynı katta çıkmaz).
 */
export const GOAL_OVERLAP: Partial<Record<TeamGoalId, readonly FloorObjectiveKind[]>> = {
  flawless: ['unbroken'],
};

/** Bu Takım Hedefiyle birlikte çekilmemesi gereken kat hedefleri. */
export function objectivesBlockedBy(goal: TeamGoalId | null | undefined): readonly FloorObjectiveKind[] {
  return (goal && GOAL_OVERLAP[goal]) || [];
}

export const GOAL_ACTIVE = 0;
export const GOAL_DONE = 1;
export const GOAL_FAILED = 2;

export type TeamGoalState = {
  id: TeamGoalId;
  prog: number;
  target: number;
  status: typeof GOAL_ACTIVE | typeof GOAL_DONE | typeof GOAL_FAILED;
  floor: number;
};

/** Hedef tamamlanınca oylanan takım ödülleri. */
export type TeamRewardId = 'kese' | 'pinar' | 'bilgi';
export const TEAM_REWARD_IDS: readonly TeamRewardId[] = ['kese', 'pinar', 'bilgi'];
export const TEAM_REWARD_INFO: Record<TeamRewardId, { name: string; text: string; color: string }> = {
  kese: { name: 'Ortak Kese', text: 'Herkese altın', color: '#facc15' },
  pinar: { name: 'Şifa Pınarı', text: 'Tam can, mana ve kalkan', color: '#86efac' },
  bilgi: { name: 'Bilgelik', text: 'Herkese XP', color: '#a5b4fc' },
};
export const TEAM_REWARD_TUNING = {
  /** Kese: kat altın değerinin bu katı, kişi başı. */
  goldMult: 5,
  /** Pınar: kalkan (azami canın oranı) ve süresi. */
  barrierFrac: 0.25,
  barrierTicks: 12 * TICK_RATE,
  /** Bilgelik: kişi başı deneyim = taban + kat × artış. */
  xpBase: 40,
  xpPerFloor: 18,
  /** Oylama süresi. */
  voteTicks: 15 * TICK_RATE,
} as const;

export type TeamVoteState = {
  id: number;
  options: readonly TeamRewardId[];
  /** Oy verenler: oyuncu → seçenek indisi. */
  votes: Record<string, number>;
  until: number;
  /** Sonuç (indis); oylama sürerken -1. */
  result: number;
};

// ==========================================
// Ganimet
// ==========================================

export const LOOT_TUNING = {
  /** Tek sahipli silah bu kadar ona ayrılır. */
  claimTicks: 12 * TICK_RATE,
  /** İhtiyaç / Pas zarı bu kadar sürer. */
  rollTicks: 8 * TICK_RATE,
  /** Zarı kazanana silah bu kadar ayrılır. */
  winTicks: 20 * TICK_RATE,
  /** Bir bağışta verilen altın (elde daha az varsa hepsi). */
  giftGold: 25,
  giftCooldownTicks: TICK_RATE,
} as const;

/** 0 seçmedi, 1 ihtiyaç, 2 pas. */
export type RollChoice = 0 | 1 | 2;

export type LootRollState = {
  id: number;
  lootId: string;
  weaponId: string;
  /** Hak sahipleri → seçimi. */
  choices: Record<string, RollChoice>;
  until: number;
  /** Kazanan ('' sürüyor ya da herkes pas). */
  winner: string;
  /** Zarın sonucu: kazananın attığı (1-100), sürerken 0. */
  roll: number;
};

/** Yerdeki bir silah bir oyuncuya ayrılmış. */
export type LootClaimState = { lootId: string; owner: string; until: number };

// ==========================================
// Takım odaları
// ==========================================

export type CoopRoomKind = 'twin' | 'sync';
export const COOP_ROOM_KINDS: readonly CoopRoomKind[] = ['twin', 'sync'];

export const COOP_ROOM_INFO: Record<CoopRoomKind, { name: string; rule: string }> = {
  twin: { name: 'İkiz Mühür', rule: 'İki mühür taşına aynı anda basın ve tutun' },
  sync: { name: 'Eş Kollar', rule: 'İki kolu aynı anda çekin (R), üç tur' },
};

export const COOP_ROOM_TUNING = {
  /** Katta bir takım odası çıkma olasılığı (2+ kişide). */
  chance: 0.75,
  /** Odanın en küçük iç ölçüsü (karo). */
  minSize: 6,
  /** İki taş/kol arası en az mesafe (karo). */
  minApart: 5,
  /** İkiz Mühür: tutma süresi ve bırakılınca sönme hızı (tick başına). */
  twinHoldTicks: 3 * TICK_RATE,
  twinDecay: 2,
  /** Eş Kollar: iki çekiş arası en çok, gereken tur, kolun yanık kaldığı süre. */
  syncWindowTicks: Math.round(0.7 * TICK_RATE),
  syncRounds: 3,
  /** Kol ve taş etkileşim yarıçapı (karo, ayak uzayı). */
  interactRadius: 1.35,
  /** Ödül: altın yığını sayısı, kat altın değerinin katı, silah olasılığı, kişi başı deneyim. */
  rewardPiles: 3,
  rewardGoldMult: 2.5,
  rewardWeaponChance: 0.5,
  rewardXp: 30,
} as const;

export const COOP_ROOM_DORMANT = 0;
export const COOP_ROOM_READY = 1;
export const COOP_ROOM_DONE = 2;

export type CoopRoomState = {
  roomId: number;
  kind: CoopRoomKind;
  /** İki taş / kol: [x0, y0, x1, y1] karo. */
  pts: [number, number, number, number];
  /** Ödül sandığının karosu. */
  cx: number;
  cy: number;
  status: typeof COOP_ROOM_DORMANT | typeof COOP_ROOM_READY | typeof COOP_ROOM_DONE;
  /** İkiz: tutma ilerlemesi (tick) · Eş: tamamlanan tur. */
  prog: number;
  need: number;
  /** İkiz: basılı taşlar (bit) · Eş: son çekilen kol (bit). */
  mask: number;
};

// ==========================================
// Durum
// ==========================================

export type CoopState = {
  pings: PingState[];
  emotes: EmoteState[];
  fx: CoopFxState[];
  goal?: TeamGoalState;
  vote?: TeamVoteState;
  rolls: LootRollState[];
  claims: LootClaimState[];
  rooms: CoopRoomState[];
  /** Bu katta kalan ruh dönüş hakkı (takımın ortak hakkı; `DOWN_TUNING.roomReturns`). */
  ghostReturns: number;
  /** Son Direniş penceresinde kalan saniye (yoksa alan yok; `LAST_STAND_TUNING`). */
  lastStand?: number;
  /** [stairs-gather] Merdiven çağrısı: çağıranın adı ve kalan saniye. */
  descend?: { by: string; secs: number };
  /** Yerdeki oyuncuların "son nefes" bayrağı yok: `alive: false` + sürünme yeter. */
};

/** İstemcinin tek takım olayı (`coop:action`). */
export type CoopAction =
  | { t: 'ping'; kind: PingKind | 'auto'; x: number; y: number; map?: boolean }
  | { t: 'emote'; id: EmoteId }
  | { t: 'roll'; id: number; need: boolean }
  | { t: 'vote'; id: number; option: number }
  | { t: 'give'; to?: string };

// ==========================================
// Sefer sonu: takım ödülleri
// ==========================================

/** Sunucunun oyuncu başına tuttuğu takım sayaçları. */
export type CoopPlayerStats = {
  playerId: string;
  name: string;
  revives: number;
  /** Başkasıyla birlikte yapılan canlandırma. */
  reviveAssists: number;
  synergies: number;
  pings: number;
  goldGiven: number;
  /** Uyumlarla dostlara verilen kalkan. */
  shieldGiven: number;
  damageTaken: number;
  healingDone: number;
  goldCollected: number;
  damageDealt: number;
  kills: number;
};

export type TeamAwardId =
  | 'can_kurtaran' | 'kalkan_duvari' | 'hazine_avcisi' | 'uyum_ustasi'
  | 'gozcu' | 'comert_kese' | 'sifa_kaynagi' | 'yikim_ustasi' | 'avci' | 'yoldas';

export type TeamAward = { id: TeamAwardId; title: string; detail: string; playerId: string; playerName: string };

type TeamAwardRule = {
  id: TeamAwardId;
  title: string;
  score: (s: CoopPlayerStats) => number;
  detail: (s: CoopPlayerStats) => string;
};

const fmt = (n: number): string => Math.round(n).toLocaleString('tr-TR');

export const TEAM_AWARD_RULES: readonly TeamAwardRule[] = [
  { id: 'can_kurtaran', title: 'Can Kurtaran', score: (s) => s.revives * 2 + s.reviveAssists,
    detail: (s) => `${s.revives} canlandırma` },
  { id: 'uyum_ustasi', title: 'Uyum Ustası', score: (s) => s.synergies,
    detail: (s) => `${s.synergies} takım uyumu` },
  { id: 'kalkan_duvari', title: 'Kalkan Duvarı', score: (s) => s.damageTaken + s.shieldGiven,
    detail: (s) => `${fmt(s.damageTaken)} hasar göğüsledi` },
  { id: 'sifa_kaynagi', title: 'Şifa Kaynağı', score: (s) => s.healingDone,
    detail: (s) => `${fmt(s.healingDone)} iyileştirme` },
  { id: 'comert_kese', title: 'Cömert Kese', score: (s) => s.goldGiven,
    detail: (s) => `${fmt(s.goldGiven)} altın bağışladı` },
  { id: 'hazine_avcisi', title: 'Hazine Avcısı', score: (s) => s.goldCollected,
    detail: (s) => `${fmt(s.goldCollected)} altın topladı` },
  { id: 'gozcu', title: 'Gözcü', score: (s) => (s.pings >= 3 ? s.pings : 0),
    detail: (s) => `${s.pings} işaret` },
  { id: 'yikim_ustasi', title: 'Yıkım Ustası', score: (s) => s.damageDealt,
    detail: (s) => `${fmt(s.damageDealt)} hasar` },
  { id: 'avci', title: 'Avcı', score: (s) => s.kills,
    detail: (s) => `${s.kills} öldürme` },
];

/**
 * Dostça ödül dağıtımı: kurallar sırayla, her biri henüz ödülü olmayan en iyi
 * oyuncuya gider; herkes bir ödül alınca durur, hiçbir şey kazanamayan
 * "Sadık Yoldaş" olur. Böylece kimse eli boş kalmaz
 * ve aynı kişi hepsini toplamaz. Saf: sunucu ve denetim betiği aynı sonucu bulur.
 */
export function computeTeamAwards(stats: readonly CoopPlayerStats[]): TeamAward[] {
  const out: TeamAward[] = [];
  if (stats.length < COOP_MIN_PARTY) return out;
  const awarded = new Set<string>();
  for (const rule of TEAM_AWARD_RULES) {
    if (awarded.size >= stats.length) break;
    let best: CoopPlayerStats | null = null;
    let bestScore = 0;
    for (const s of stats) {
      if (awarded.has(s.playerId)) continue;
      const score = rule.score(s);
      if (score > bestScore) { bestScore = score; best = s; }
    }
    if (!best) continue;
    awarded.add(best.playerId);
    out.push({ id: rule.id, title: rule.title, detail: rule.detail(best), playerId: best.playerId, playerName: best.name });
  }
  // Nobody leaves empty-handed: whoever earned nothing above still stood with the party.
  for (const s of stats) {
    if (awarded.has(s.playerId)) continue;
    out.push({ id: 'yoldas', title: 'Sadık Yoldaş', detail: 'Sonuna kadar takımla', playerId: s.playerId, playerName: s.name });
  }
  return out;
}

export type CoopRunSummary = {
  awards: TeamAward[];
  synergies: number;
  goalsDone: number;
  goalsTotal: number;
  coopRooms: number;
  pings: number;
  /** En çok tetiklenen uyum (yoksa tanımsız). */
  topSynergy?: SynergyId;
};
