// ==========================================
// Dungeon Mates — Kat Keşfi ve Tempo
//
// Bir katı "odaları temizle, merdivene yürü"den daha fazlası yapan şeyler.
// Sunucu kuralları `server/FloorDirector.ts`te, gizli kasa oyma
// `server/dungeon/SecretRooms.ts`te; sayılar ve metinler burada.
//
//   Gizli kasa     : bir odanın duvarında çatlak. Vurarak (yakın dövüş, mermi)
//                    ya da R ile kırılır; ardında sandık, altın ve bir Kayıp Sayfa.
//   Kayıp Sayfa    : yerde parlayan parşömen, üstünden geçince alınır. Metni
//                    `shared/lore.ts` → `LORE_PAGES`; Kodeks'e yazılır.
//   Perde odası    : her perdenin kendi mekaniği olan bir oda —
//                    Yüzey lahitleri (aç: ödül, sayfa ya da uyanan ölü),
//                    Derinlikler kristalleri (kır: XP, ama tavandan sarkıt düşer),
//                    Ateşin Kalbi kor bacaları (sırayla püskürür; vurup mühürle).
//   Köz Anısı      : 1-10. katta birer tane [memory]. Yaklaşınca geçmişten iki kişi közün
//                    ışığında konuşur (`lore.ts` → `FLOOR_MEMORIES`); oyun durmaz.
//   Gezgin Ruh     : nadir. Odadan odaya atlar; yakalayan çatlakları görür,
//                    bir sayfa ve XP alır.
//   Kat hedefi     : katın başında biri seçilir (hız, kimse düşmesin, kasayı bul,
//                    perde odasını bitir); başarana altın ve XP.
//   Yol seçimi     : kat arası dükkânda bir sonraki katın havası oylanır —
//                    Kervan Yolu (olduğu gibi), Kanlı Geçit (sert ama cömert),
//                    Fısıltı Patikası (sırlarla dolu, iksir az).
//   Yol rüzgârı    : temizlenmiş yerlerde, yakında uyanık canavar yokken
//                    yürüyüş hızlanır — geri dönüş yolları sıkmasın diye.
//   Yalnız Kurt    : botsuz tek kişilik seferde biraz bol iksir ve XP.
//
// İstemci `GameState.floor`u çizer (renderer/FloorFx.ts, mini harita) ve
// `game:floor_note` ile bildirim gösterir (hud/FloorNotes.tsx).
// ==========================================

import type { WellOutcome } from './rooms';
import type { GameModeId } from './modes';
import type { MonsterType } from './monsters';
import type { ActId } from './lore';

// ---------- Yol seçimi ----------

export type FloorPathId = 'steady' | 'blood' | 'whisper';

export type FloorPathDef = {
  id: FloorPathId;
  name: string;
  /** Kartın tek satırı. */
  tagline: string;
  /** Artı / eksi maddeleri, kartta liste. */
  pros: readonly string[];
  cons: readonly string[];
  color: string;
  monsterHp: number;
  monsterDamage: number;
  eliteChance: number;
  gold: number;
  xp: number;
  potionDrop: number;
  /** Kat bitince herkese tılsım teklifi. */
  relicOnClear: boolean;
  /** Bu kadar gizli kasa en az (0 = şansa kalır). */
  minSecrets: number;
  /** Perde odası ve Gezgin Ruh kesin. */
  guaranteedSetPiece: boolean;
  guaranteedWisp: boolean;
};

export const FLOOR_PATHS: Record<FloorPathId, FloorPathDef> = {
  steady: {
    id: 'steady', name: 'Kervan Yolu', color: '#c9b48a',
    tagline: 'Bilinen yol: sürpriz yok, kayıp yok',
    pros: ['Kat değişmez', 'Kat arası yenilenme %25 fazla'],
    cons: [],
    monsterHp: 1, monsterDamage: 1, eliteChance: 1, gold: 1, xp: 1, potionDrop: 1,
    relicOnClear: false, minSecrets: 0, guaranteedSetPiece: false, guaranteedWisp: false,
  },
  blood: {
    id: 'blood', name: 'Kanlı Geçit', color: '#e5484d',
    tagline: 'Kısa yol, keskin dişler',
    pros: ['Altın %50, XP %25 fazla', 'Kat bitince herkese tılsım'],
    cons: ['Canavarlar %20 daha dayanıklı, %15 daha sert', 'Elitler daha sık'],
    monsterHp: 1.2, monsterDamage: 1.15, eliteChance: 1.6, gold: 1.5, xp: 1.25, potionDrop: 1,
    relicOnClear: true, minSecrets: 0, guaranteedSetPiece: false, guaranteedWisp: false,
  },
  whisper: {
    id: 'whisper', name: 'Fısıltı Patikası', color: '#8fb8ff',
    tagline: 'Duvarların ardında konuşan bir şey var',
    pros: ['İki gizli kasa, perde odası kesin', 'Gezgin Ruh yolda'],
    cons: ['İksir düşmesi %30 az'],
    monsterHp: 1, monsterDamage: 1, eliteChance: 1, gold: 1, xp: 1, potionDrop: 0.7,
    relicOnClear: false, minSecrets: 2, guaranteedSetPiece: true, guaranteedWisp: true,
  },
};

export const FLOOR_PATH_ORDER: readonly FloorPathId[] = ['steady', 'blood', 'whisper'];
/** Kervan Yolu'nun kat arası yenilenme çarpanı. */
export const STEADY_FLOOR_HEAL_MULT = 1.25;

export function isFloorPathId(v: unknown): v is FloorPathId {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(FLOOR_PATHS, v);
}

/** Yol seçimi hangi modlarda var (hikâye biçimli katlar). */
export function pathsAllowed(mode: GameModeId): boolean {
  return mode === 'story' || mode === 'cursed' || mode === 'endless' || mode === 'daily' || mode === 'weekly';
}

/**
 * Oylardan yol: en çok oy; eşitlikte oda sahibinin oyu, o da yoksa Kervan Yolu.
 * Saf: sunucu ve denetim betiği aynı kuralı kullanır.
 */
export function resolvePathVote(votes: Readonly<Record<string, FloorPathId>>, hostId: string): FloorPathId {
  const count: Record<FloorPathId, number> = { steady: 0, blood: 0, whisper: 0 };
  for (const v of Object.values(votes)) if (isFloorPathId(v)) count[v] += 1;
  let best: FloorPathId = 'steady';
  let bestN = 0;
  let tie = false;
  for (const id of FLOOR_PATH_ORDER) {
    if (count[id] > bestN) { best = id; bestN = count[id]; tie = false; } else if (count[id] === bestN && bestN > 0) tie = true;
  }
  if (bestN === 0) return 'steady';
  if (tie) {
    const host = votes[hostId];
    if (host && count[host] === bestN) return host;
    return FLOOR_PATH_ORDER.find((id) => count[id] === bestN) ?? 'steady';
  }
  return best;
}

// ---------- Zemin parçaları ----------

export type FloorPropKind = 'crack' | 'lore' | 'sarcophagus' | 'crystal' | 'vent' | 'wisp' | 'memory';

/**
 * Kattaki bir parça. Konum karo merkezi (x+0.5) değil, karonun kendisi değil:
 * dünya koordinatı (karo). `hp` vurularak kırılan parçalarda kalan vuruş.
 */
export type FloorPropState = {
  id: number;
  kind: FloorPropKind;
  x: number;
  y: number;
  status: 'idle' | 'active' | 'done';
  hp?: number;
  maxHp?: number;
  /** Çatlak: Gezgin Ruh gösterdiyse mini haritada da görünür. */
  revealed?: boolean;
  /** Çatlağın oyduğu kasanın yönü: 0 yukarı, 1 sağ, 2 aşağı, 3 sol. */
  dir?: number;
  /** Köz Anısı (`active`): konuşulan satır (`FLOOR_MEMORIES[kat].lines`) ve közün başındaki oyuncu. */
  line?: number;
  by?: string;
};

export type FloorHazardKind = 'rock' | 'fire';

/** Telegraflı vuruş: `t` tick sonra yarıçap içindekilere hasar. */
export type FloorHazardState = { id: number; kind: FloorHazardKind; x: number; y: number; r: number; t: number; total: number };

export type SetPieceKind = 'crypt' | 'crystal' | 'forge';

export type SetPieceDef = {
  kind: SetPieceKind;
  act: ActId;
  name: string;
  /** Odaya girince bir kez gösterilen ipucu. */
  hint: string;
  prop: FloorPropKind;
  count: number;
  /** Vurularak kırılan parçaların vuruş sayısı (lahit: 0, R ile açılır). */
  hits: number;
  color: string;
};

export const SET_PIECES: Record<SetPieceKind, SetPieceDef> = {
  crypt: {
    kind: 'crypt', act: 1, name: 'Lahit Odası', prop: 'sarcophagus', count: 3, hits: 0, color: '#d6c29a',
    hint: 'Lahitleri aç: hazine, sayfa… ya da uyanan bir ölü',
  },
  crystal: {
    kind: 'crystal', act: 2, name: 'Kristal Mağarası', prop: 'crystal', count: 4, hits: 3, color: '#7fd6ff',
    hint: 'Kristalleri kır: XP ve mana verir, ama tavan sarsılır',
  },
  forge: {
    kind: 'forge', act: 3, name: 'Kor Bacaları', prop: 'vent', count: 3, hits: 4, color: '#ff8a3d',
    hint: 'Bacalar sırayla püskürür. Vurup mühürle, kor sandığını aç',
  },
};

export const SET_PIECE_BY_ACT: Record<ActId, SetPieceKind> = { 1: 'crypt', 2: 'crystal', 3: 'forge' };

export const FLOOR_PROP_INFO: Record<FloorPropKind, { name: string; color: string }> = {
  crack: { name: 'Çatlak Duvar', color: '#c8a27a' },
  lore: { name: 'Kayıp Sayfa', color: '#f3dfa2' },
  sarcophagus: { name: 'Lahit', color: '#d6c29a' },
  crystal: { name: 'Kristal', color: '#7fd6ff' },
  vent: { name: 'Kor Bacası', color: '#ff8a3d' },
  wisp: { name: 'Gezgin Ruh', color: '#b9f3ff' },
  memory: { name: 'Köz Anısı', color: '#ffb35c' },
};

// ---------- Kat hedefleri ----------

export type FloorObjectiveKind = 'swift' | 'unbroken' | 'seeker' | 'setpiece';

export const FLOOR_OBJECTIVES: Record<FloorObjectiveKind, { name: string; text: (sec: number) => string }> = {
  swift: { name: 'Hızlı Adım', text: (sec) => `Odaları ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')} içinde temizle` },
  unbroken: { name: 'Kırılmayan Zincir', text: () => 'Bu katta kimse yere düşmesin' },
  seeker: { name: 'Duvarların Ardı', text: () => 'Gizli kasayı bul' },
  setpiece: { name: 'Perdenin Sırrı', text: () => 'Perde odasını bitir' },
};

export type FloorObjectiveState = {
  kind: FloorObjectiveKind;
  status: 'active' | 'done' | 'failed';
  /** Hızlı Adım: bitiş tick'i. */
  deadlineTick?: number;
  /** Hedefin süresi, saniye (metin için). */
  seconds?: number;
};

// ---------- Durum (GameState.floor) ----------

export type FloorState = {
  /** Bu katın yolu (Kervan Yolu'nda gönderilmez). */
  path?: FloorPathId;
  props: FloorPropState[];
  hazards: FloorHazardState[];
  setPiece?: { roomId: number; kind: SetPieceKind; done: boolean };
  objective?: FloorObjectiveState;
  /** Botsuz tek kişilik sefer. */
  loneWolf?: boolean;
};

// ---------- Bildirimler (game:floor_note) ----------

export type FloorNoteKind =
  | 'secret_near' | 'secret_found' | 'lore' | 'setpiece_enter' | 'setpiece_done' | 'objective'
  | 'objective_done' | 'objective_failed' | 'wisp' | 'wisp_caught' | 'stairs_open' | 'path' | 'lone_wolf' | 'ambush' | 'whisper' | 'well' | 'memory';

export type FloorNotePayload = {
  kind: FloorNoteKind;
  /** Kayıp sayfa kimliği (`lore`), metin istemcide `LORE_PAGE_BY_ID`. */
  pageId?: string;
  /** Kısa metin (sunucu sabitlerinden; hikâye metni değil). */
  text?: string;
  playerId?: string;
  path?: FloorPathId;
  /** `whisper`: kat (`FLOOR_LORE`) ve satır sırası; `memory`: kat (`FLOOR_MEMORIES`). Metin istemcide `lore.ts`'ten. */
  floor?: number;
  line?: number;
  /** `well`: dileğin sonucu ('poor' = altın yetmedi) ve bedel. */
  well?: WellOutcome | 'poor';
  amount?: number;
};

/** Kat arası dükkânda: bir sonraki katın yol oylaması. */
export type PathOfferPayload = {
  floor: number;
  options: FloorPathId[];
  votes: Record<string, FloorPathId>;
};

// ---------- Kodeks için sefer sayaçları (RunPartyFacts.floors) ----------

export type FloorRunFacts = {
  secretsFound: number;
  lorePages: string[];
  /** Sonuna dek dinlenen Köz Anıları (kat). */
  memories: number[];
  setPieces: number;
  objectives: number;
  /** Kanlı Geçit'ten geçilen kat. */
  bloodFloors: number;
  wispsCaught: number;
  /** Takımın gördüğü canavarlar (hedef aldığı ya da vurduğu). */
  seen: MonsterType[];
  killsByType: Partial<Record<MonsterType, number>>;
  relics: string[];
  weapons: string[];
  /** Yenilgide süren boss dövüşü: boss ve kalan can oranı (yakın kayıp mesajı). */
  bossLeft?: { type: MonsterType; hpFrac: number };
};

export function emptyFloorFacts(): FloorRunFacts {
  return {
    secretsFound: 0, lorePages: [], memories: [], setPieces: 0, objectives: 0, bloodFloors: 0, wispsCaught: 0,
    seen: [], killsByType: {}, relics: [], weapons: [],
  };
}

// ---------- Sayılar ----------

export const SECRET_TUNING = {
  /** Kat başına gizli kasa şansı (Fısıltı Patikası'nda `minSecrets` kesin). */
  chance: 0.5,
  /** İlk kat öğretici: kasa çıkmaz. */
  minFloor: 2,
  /** Kasa iç ölçüsü (karo): duvar boyunca × içeri. */
  width: 3,
  depth: 3,
  /** Kırmak için vuruş. */
  hits: 3,
  /** Yakın dövüş vuruşunun çatlağa ulaştığı mesafe (karo merkezinden). */
  meleeReach: 1.9,
  /** Mermi isabeti (karo merkezinden). */
  projectileReach: 1.0,
  /** "Rüzgâr sesi" ipucunun mesafesi. */
  hintRadius: 5,
  /** Kasadan çıkan altın yığını (kat altınının katı). */
  goldPiles: 3,
  goldMult: 2,
} as const;

/**
 * Kat fısıltıları (`FLOOR_LORE.whispers`): bir insanın o katta girdiği ayrı oda sayısı bu eşiklere
 * varınca sıradaki satır çıkar (başlangıç odası sayılır: ikinci odada ilki, dördüncüde ikincisi; tek kişilik küçük katta 5 oda var).
 */
export const WHISPER_ROOMS: readonly number[] = [2, 4];

/** [memory] Köz Anısı. Sahne kimse yakında değilken durur, dönünce kaldığı satırdan sürer. */
export const MEMORY_TUNING = {
  /** Bu kadar yaklaşınca başlar; dinleyen bu uzaklığı aşınca durur (karo). */
  startRadius: 2.4,
  holdRadius: 7.5,
  /** Bu yarıçapta uyanık canavar varken başlamaz ve ilerlemez. */
  calmRadius: 9,
  /** Satırın ekranda kalışı: taban + harf başına (tick). */
  lineBaseTicks: 30,
  lineTicksPerChar: 1.1,
  /** Dinleyen takıma XP (kat × bu); Kayıp Sayfa ile aynı. */
  xpPerFloor: 6,
} as const;

export function memoryLineTicks(text: string): number {
  return Math.round(MEMORY_TUNING.lineBaseTicks + text.length * MEMORY_TUNING.lineTicksPerChar);
}

export const LORE_TUNING = {
  /** Kasadan başka, katta yerde bir sayfa çıkma şansı. */
  floorChance: 0.4,
  pickupRadius: 1.0,
  /** Sayfa alana XP (kat × bu). */
  xpPerFloor: 6,
} as const;

export const SET_PIECE_TUNING = {
  chance: 0.55,
  minFloor: 2,
  /** En az bu kadar alanlı oda (karo²). */
  minArea: 42,
  /** Lahit: hazine / sayfa / pusu olasılıkları (toplam 1). */
  cryptLoot: 0.55,
  cryptLore: 0.2,
  cryptAmbush: 0.25,
  cryptAmbushCount: 2,
  /** Kristal: kırılınca kırana XP (kat × bu) ve herkese mana oranı. */
  crystalXpPerFloor: 10,
  crystalMana: 0.25,
  /** Kristal mağarası: sarkıt aralığı ve telegrafı (tick). */
  rockEveryTicks: 34,
  rockTelegraphTicks: 22,
  rockRadius: 1.15,
  rockDamagePerFloor: 3.2,
  /** Kor bacası: püskürme aralığı, telegraf, yarıçap, hasar. */
  ventEveryTicks: 40,
  ventTelegraphTicks: 24,
  ventRadius: 1.6,
  ventDamagePerFloor: 3.8,
  /** Ödül: altın yığını (kat altınının katı). */
  rewardPiles: 3,
  rewardGoldMult: 2.5,
  interactRadius: 1.6,
} as const;

export const WISP_ROAM = {
  chance: 0.14,
  /** Kat başladıktan bu kadar sonra belirir. */
  delayTicks: 20 * 25,
  hopTicks: 20 * 11,
  hops: 5,
  catchRadius: 1.4,
  xpPerFloor: 14,
} as const;

export const OBJECTIVE_TUNING = {
  /** Hızlı Adım: dövüş odası başına saniye (+ taban). */
  swiftSecPerRoom: 42,
  swiftBaseSec: 30,
  /** Ödül: herkese XP (kat × bu) ve altın (kat altını × bu). */
  xpPerFloor: 12,
  goldMult: 3,
  minFloor: 1,
} as const;

export const TRAVEL_HASTE = {
  /** Yol rüzgârının hız çarpanı ve tazelenme süresi. */
  mult: 1.3,
  /** Yalnız Kurt'ta. */
  loneWolfMult: 1.4,
  refreshTicks: 12,
  /** Bu yarıçapta uyanık canavar varsa rüzgâr esmez. */
  calmRadius: 9,
  /** Dövüşten sonra rüzgârın esmesi için geçmesi gereken süre (tick). */
  settleTicks: 30,
} as const;

export const LONE_WOLF = {
  potionDrop: 1.25,
  xp: 1.1,
} as const;

/** Rütbe ödülü: bu seviyeden itibaren sefer başında bir tılsım seçimi (Başlangıç Lütfu). */
export const START_BOON_RANK = 5;
