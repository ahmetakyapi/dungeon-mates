// ==========================================
// Dungeon Mates — Game Constants
// ==========================================

// --- Sabitler ---
export const TICK_RATE = 20; // server tick/saniye
/** [rejoin] Kopan kahramanın seferde beklediği süre; istemci "Seferine Dön" penceresini buna göre tutar. */
export const RECONNECT_WINDOW_MS = 180_000; // [stable] 90 sn telefonda arka plana atılan sekmeye kısa geliyordu
export const TICK_MS = 1000 / TICK_RATE;
export const TILE_SIZE = 16;
/**
 * Yürüyüş hızı birimi (karo/sn; sınıf hızıyla çarpılır). 1,8'di: Savaşçı ~4, Haydut 5,4, koşuda 7 karo/sn —
 * 0,74 ölçekli kahraman için "ışınlanıyor gibi" okunuyordu (sahibi, 8 Ara 2026: "biraz daha yavaş ve tutarlı").
 * Takla mesafesi değişmesin diye `DODGE_SPEED_MULT` aynı oranda büyüdü.
 */
export const PLAYER_SPEED = 1.8; // tile/saniye
/**
 * Köşe kaydırma (Player hareketi): kahraman bir eksende duvara takılıp öteki eksende
 * neredeyse hiç girdi yoksa, en çok `reach` karo yana kayıp köşeyi döner. Koridor
 * ağzına ya da kapıya yarım karo kaçık yürüyen oyuncu artık köşeye yapışıp durmuyor;
 * yan kayma bir tick'te adım boyunu geçmez. `inputSlack`: öteki eksendeki girdi
 * ana eksenin bu oranının altındaysa "düz yürüyor" sayılır (çapraz yürüyüş zaten kayar).
 * (0,45 / 0,35'ti; oyuncu "koridorlarda takılı kalıyorum" dedi — biraz çapraz da kayar.)
 */
/**
 * Kahramanın duvar gövdesi yarıçapı (karo). 0,4 idi: 0,8 karo genişlikte gövde kapı
 * ağzında ve dirseklerde takılıyordu. Darbe alanı (`Player.getRadius`) 0,4 kalır.
 */
export const PLAYER_BODY_RADIUS = 0.34;
/**
 * Kahramanın geri itilmesi: tick başına hız çarpanı ve sıfırlandığı alt sınır (karo/sn). Sunucu
 * (`Player`) ve yerel tahmin (`LocalPredict`, `[predict-kb]`) aynı sayıyı okur.
 */
export const PLAYER_KNOCKBACK = { decay: 0.82, min: 0.02 } as const;
/**
 * [hitstop-victim] Kahraman vurulunca donduğu tick (normal / kritik / boss). 2/3/4 idi: her vuruşta
 * 100-200 ms yürüyüş durup itmeyle sıçrıyordu (10 Ara 2026, sahibi: "bir engelle karşılaşınca takılıyor
 * gibi sonra ışınlanıyor").
 */
export const PLAYER_HITSTOP_TICKS = { normal: 1, crit: 2, boss: 3 } as const;
/** Koşu (Shift) hız çarpanı; sunucu ve istemcinin yerel tahmini aynı sayıyı okur. */
export const SPRINT_SPEED_MULT = 1.22;
/**
 * Takla (Q). Sunucu (`Player`) ve yerel tahmin (`LocalPredict`) aynı sayıları okur.
 * Kalkış tick'i dahil `DODGE_DURATION_TICKS` tick dokunulmazlık; hareket ilk
 * `DODGE_SPEED_CURVE.length` tick'te, hız `DODGE_SPEED_MULT × eğri[k]`. Eğri öne yüklü
 * (çıkışta patlama, sonda yavaşlama; ortalaması 1, mesafe eskisiyle aynı): sabit hız
 * "kayıyor" gibi okunuyordu (sahibi "Q'yu iyileştirelim" dedi, 7 Ara 2026).
 */
export const DODGE_SPEED_MULT = 3.7;
export const DODGE_DURATION_TICKS = 6;
export const DODGE_SPEED_CURVE = [1.3, 1.15, 1.0, 0.85, 0.7] as const;

/**
 * Saldırı tamponu: bekleme bitmeden bu kadar tick önce basılan saldırı, bekleme biter bitmez çıkar
 * (erken basış yutulmasın). İstemci tahmini de aynı pencereyi bekler, dokunmatik basılı tutma tekrarı
 * bu pencerenin içinde kalır (`[touch-attack]`).
 */
export const ATTACK_BUFFER_TICKS = 4;
export const DODGE_COOLDOWN_TICKS = 30;
export const DODGE_MANA_COST = 5;

/**
 * Mana yenilenmesi (`[mana-regen]`, 10 Ara 2026; sahibi: "mana zamanla dolsun"). Tick başına taban
 * (co-op / solo) her zaman işler; `calmAfterTicks` boyunca mana harcamayan ve hasar almayan kahraman
 * ayrıca saniyede en çok mananın `calmPctPerSec`'i kadar dolar (dövüş arasında çubuk ~15 sn'de dolar).
 * Eskiden co-op'ta yalnız 0,6/sn vardı: 100 manalık Büyücü boş çubuğu 2,5 dakikada dolduruyordu.
 */
export const MANA_REGEN = {
  coopPerTick: 0.03,
  soloPerTick: 0.06,
  calmAfterTicks: 50,
  calmPctPerSec: 0.07,
} as const;
/** Nişan yakalama: fare yönüne bu açı (radyan) içindeki düşmana kilitlenir (sunucu ve istemcinin isabet tahmini). */
export const AIM_SNAP_TOLERANCE = 0.61;
/** Yakın dövüş darbesinin doğduğu uzaklık (karo); sunucu ve istemcinin isabet tahmini aynı sayıyı okur. */
export const MELEE_SPAWN_OFFSET = 0.5;
/** Yakın dövüş kesiklerinin yarıçapı (karo) — sunucu mermisi ve istemci isabet tahmini. */
export const MELEE_SLASH_RADIUS = { sword_slash: 1.2, dagger_slash: 0.95 } as const;
/** Canavarın çarpışma yarıçapı = bu × boyut (karo). */
export const MONSTER_RADIUS_BASE = 0.4;
/**
 * [spacing] Canavar kahramanın gövdesine girmez: en yakın mesafe
 * PLAYER_BODY_RADIUS + canavar yarıçapı × radiusShare; tick başına en çok bu kadar itilir (karo).
 */
export const HERO_STANDOFF = { radiusShare: 0.9, maxPushPerTick: 0.08 } as const;
export const CORNER_SLIDE = { reach: 0.6, inputSlack: 0.6 } as const;
export const ROOM_MIN_SIZE = 9;
export const ROOM_MAX_SIZE = 15;
/** En büyük haritanın kenarı (4 kişi: 96; canavar konumu buna kısılır). */
export const DUNGEON_WIDTH = 96;
export const DUNGEON_HEIGHT = 96;
/**
 * Koridor genişliği (karo). 3 karoda dörtlü takım ve iri bir canavar koridoru
 * tıkıyordu (sahibi "haritayı genişletelim" dedi, 7 Ara 2026); 4 karoda iki
 * kahraman yan yana geçer. 5 karo (10 Ara 2026, sahibi: "koskoca ekranda gidilecek
 * alanlar küçük kalıyor"): ekranın ~%40'ı; tek sayı, koridorun bir ortası var.
 */
export const CORRIDOR_WIDTH = 5;
export const MAX_PLAYERS = 4;
/** A multiplayer room needs this many players before the lobby can start. */
export const MIN_PLAYERS_TO_START = 2;
export const ROOM_CODE_LENGTH = 4;

// --- Savunma Formülü ---
// Hasar çarpanı = DEF_K / (DEF_K + defense).
// Düz çıkarma (damage - defense) yerine azalan-getiri: yüksek savunma her zaman
// anlamlı kalır ama hiçbir zaman hasarı 1'e sabitlemez.
// def 10 → %77 hasar alır, def 30 → %53, def 75 → %31.
export const DEF_K = 34;
// --- XP Eğrisi (exponential) ---
// Level N→N+1 için gereken XP: floor(40 * 1.35^(N-1))
export function xpForLevel(level: number): number {
  return Math.floor(40 * Math.pow(1.35, level - 1));
}
// Level N'e ulaşmak için toplam gereken XP
export function totalXpForLevel(level: number): number {
  let total = 0;
  for (let i = 1; i < level; i++) {
    total += xpForLevel(i);
  }
  return total;
}
// XP'den level hesapla
export function levelFromXp(xp: number): number {
  let level = 1;
  let cumulative = 0;
  while (true) {
    const needed = xpForLevel(level);
    if (cumulative + needed > xp) break;
    cumulative += needed;
    level++;
  }
  return level;
}

// Zorluk kademeleri: shared/difficulty.ts

// --- Oda nüfusu ---
// Sürü modifiye edicisinin etkisi tamamen bu tavana bağlı: odalar zaten tavanda
// oturuyorsa sayıyı çarpmak hiçbir şey değiştirmez ve arayüzde yazan şey yalan
// olur. Bu yüzden sunucunun içinde değil, doğrulanabilecekleri yerdeler.
// Kalabalık değil nitelik: eskiden 4 kişilik 1. kat 130+ canavar, tek odada
// 22-24 (fare sürüleri) doğuruyordu. Tavan artık sürü üyeleri dahil gövde sayısı.
// [wide-map] Odalar ~%45 büyüdü (7 Ara 2026): 20 → 29 karo; [roomy-map] odalar +3 (10 Ara 2026): 29 → 46.
// Oda başına canavar sayısı eskisi gibi.
export const ROOM_AREA_PER_MONSTER = 46;
/** Bir odadaki gövde tavanı (sürü üyeleri ve elit dahil değil — elit ayrıca gelir). */
export const MAX_MONSTERS_PER_ROOM = 10;
export const MIN_MONSTERS_PER_ROOM = 3;
/**
 * Oyuncu sayısına göre oda nüfusu çarpanı. Yumuşak: daha büyük parti daha çok
 * değil, biraz daha çok ve daha dayanıklı düşman görür (can ölçeği
 * Monster.scaleForPlayerCount'ta).
 */
/**
 * [attack-token] Bir kahramana aynı anda hazırlığa girebilen yakın dövüşçü sayısı (boss ve elit sayılmaz, sınıra
 * takılmaz). Sırası gelmeyen `retryTicks` bekler ve bu sırada çevrede döner (`[spacing-dance]`): kalabalık tek tek
 * okunur, sekiz telegraf üst üste binmez. `meleeRange` altındaki saldırı profilleri yakın dövüş sayılır.
 */
export const ATTACK_TOKENS = { perTarget: 3, retryTicks: 8, meleeRange: 2.2 } as const;

export const CROWD_BY_PLAYERS: Record<number, number> = { 1: 0.85, 2: 1.15, 3: 1.35, 4: 1.55 };

/**
 * Parti boyu ölçeği (Monster.scaleForPlayerCount): fazladan her oyuncu için can ve
 * saldırı payı. Sıradan canavar paketin büyümesiyle (CROWD_BY_PLAYERS) birlikte
 * okunur — ikisinin çarpımı 4 kişide tek kişiye yakın oda süresi verecek kadar.
 * Boss yalnızdır: canı takımın toplam hasarına yetişmeli. Boss'un saldırısı bu
 * payla büyümez (`BOSS_PARTY_ATTACK`): kalabalık takım daha çok mekanik görür
 * (shared/bosses.ts → partyExtra, BOSS_HASTE_BY_PARTY, BOSS_ROOM_BODIES_BY_PARTY),
 * her oyuncuya düşen darbe ağırlaşmaz — eski 0.15 payında 4 kişide boss'un
 * kıvılcımı en kırılgan sınıfın canının yarısını alıyordu (check:bossfight).
 */
export const PARTY_SCALE = { monsterHp: 0.2, bossHp: 0.7, attack: 0.15 } as const;
/**
 * Boss'un (Bekçi dahil) takımdaki saldırı çarpanı, takım boyuna göre. Takım boss'u artık
 * vuruşlarıyla yerinde tutamıyor (vuruş duraksaması ve itme boss YZ'sini durdurmuyor): iki
 * kişide kırılgan kahraman iki-üç darbede düşüyor, takımı siliyordu (check:bossfight 2 kişi).
 * Kalabalık takımın baskısı darbeden değil, fazladan şekil ve yardımcıdan gelir (`partyExtra`).
 */
// 2: 0.7 → 0.78 (8 Ara 2026, dalga 13): iki kişi boss dövüşünde 1 ve 4 kişiden belirgin rahattı
// (2. kat %39, 4. kat %15 takım canı kaybı; 1 kişi %97/%49, 4 kişi %51/%40).
export const BOSS_PARTY_ATTACK: Readonly<Record<number, number>> = { 2: 0.78, 3: 0.85, 4: 1 };
/**
 * Boss canında "fazladan oyuncu" sayısı, takım boyu × kat (can payı
 * `PARTY_SCALE.bossHp` bununla çarpılır; saldırı `BOSS_PARTY_ATTACK`). Kat kat
 * ayrı: boss artık vuruşla durmadığı için (vuruş duraksaması, itme, buz tutuşu)
 * takımın gerçek hasarı kata ve boss'a göre çok değişiyor — her hücre
 * check:bossfight'ın gerçek dövüş süresine göre (4 kişi 60-110 sn, final 120-180,
 * 4 kişi 1-2 kişinin ±%35'i, 12 koşu). 1-2. katta düz n-1. 3 kişi aradadır (check:power
 * modeli 2 ve 4 kişinin ortalamasını okur). 10'dan derin katlar son değeri kullanır.
 * Değişti (6 Ara 2026, büyük örneklem): 2 kişi final 2 → 2.6 ve 3 kişi 4.3 → 4.6 (check:power
 * 10. kat 2 kişi 102-109 sn, bant 110+); 4 kişi 7. kat 5.3 → 6 (check:bossfight 4 tohumda
 * 56-72 sn, bant 60+ → 67-87 sn). 4 kişi final 7.5 → 6.8 (10 Ara 2026): Karanmir 179 sn ile 120-180 bandının
 * kenarındaydı; 3 tohumda 152-159 sn.
 * [boss-hp-cut] 10 Ara 2026 (sahibi: "boss canı çok fazla tutarlı şekilde iyileştir"): 2-4 kişi satırları
 * bantların alt-orta kısmına indi (3 FIGHT_SEED ortalaması): 4 kişi ara boss ~68-72 sn (5. kat 75 → 72,
 * 7. kat 81 → 69, 8. kat 85 → 70), Bekçi ~49-57 sn (75-76 → 49-57), final 166 → 139 sn; 2 kişi 2-9. kat
 * 50-67 sn (50-81 idi), final 192 → 132 sn. 4 kişi 3. kat (68 sn) bant altına (60) yakın olduğu için değişmedi.
 * Mana dolumu ([mana-regen]) sonrası 3., 5. ve 7. kat yeniden ayarlandı (2 kişi 7. kat 2.8; 4 kişi 7. kat 63-71 sn).
 */
export const BOSS_PARTY_HP_WEIGHT: Readonly<Record<number, readonly number[]>> = {
  2: [1, 0.45, 1.05, 0.85, 0.8, 1.15, 2.8, 1.8, 1.75, 1.35],
  3: [2, 1.35, 2.75, 1.7, 1.75, 2.8, 3.4, 2.8, 4.15, 3.7],
  4: [3, 2.35, 5.3, 2.8, 3.0, 4.65, 5.5, 5.3, 7.05, 6.1],
};
/**
 * Sıradan canavarda parti payının kata göre çarpanı (can ve saldırı payına birlikte),
 * parti boyu başına (2-3 kişinin paketi ve XP payı 4 kişiden farklı büyür).
 * Parti ilk katlarda daha çok XP toplayıp tek kişiden önde gider (seviye 6 / 4),
 * geç katlarda kalabalık oda zaten uzar: erken pay büyük, geç pay küçük.
 * Değişti (6 Ara 2026): check:power 6 tohumla bu tabloya oturmuştu; 64 kat tohumu × 12 yürüyüşte
 * eski satırlar her tohum tabanında 5-10 eğri denetiminden düşüyordu (2-3 kişi 1→2. kat
 * düşüşü, 4 kişi 1. katta tek kişinin 2 katı, 3-4 kişi 4-5. kat uçurumu/düşüşü, 2 kişi 8→9).
 * Yeni satırlar 8 tohum tabanında (1000-15000) bütün eğri denetimlerini geçer; 4 kişi 1. kat
 * 1.35 → 1 iken check:bots'un 4 kişi 1-2. kat bandı %36 → %35.
 */
/**
 * Parti payının "fazladan oyuncu" ağırlığı (sıradan canavar; boss düz n-1 alır).
 * 2-3 kişilik oda paketi (CROWD_BY_PLAYERS) ve XP payı 4 kişiden farklı büyüdüğü
 * için doğrusal değil: check:power her boyu tek kişiyle aynı oda zorluğunda tutar.
 */
export const PARTY_SIZE_WEIGHT: Record<number, number> = { 1: 0, 2: 0.83, 3: 1.43, 4: 3 };
// 2 kişi (dalga 13): 2-3. kat 1.85/1.2 → 1.65/1.4, 6-8. kat 1.51/0.9/0.81 → 1.45/1.02/0.85 — oda zorluğu Zor/Kâbus
// 3. katta ve Normal 7. katta düşüyordu (PF_SEED_BASE 3000/19000); şimdi üç tohumda kat kat yükselir.
export const PARTY_SCALE_BY_FLOOR: Readonly<Record<number, readonly number[]>> = {
  2: [1.35, 1.65, 1.4, 1.6, 1.15, 1.45, 1.02, 0.85, 1.1, 1.1],
  3: [2.1, 2.25, 1.5, 1.79, 1.05, 1.09, 1.05, 1.1, 1.05, 0.9],
  4: [1, 1.65, 1.45, 1.5, 1.1, 1.03, 0.92, 0.83, 0.96, 0.74],
};

/**
 * Kalabalık takımın ilk katları (4 kişi, sıradan canavar; boss, tek kişi ve 2-3 kişi dokunulmaz):
 * saldırıya kat başına ek çarpan. Dört kişilik takım 1-2. katı hasar almadan geçiyordu (canlı
 * denetim: en düşük can 151/160, 1. kat 2,5 dakikada hasarsız) — ön saf kahraman ve şifacı
 * yanındayken oda erirken kimse dişini hissetmiyordu. check:bots "Balance" bölümü takımın 1-2. kat
 * sıradan odalarındaki en derin can düşüşünü bağlar, check:power 4 kişinin oda kaybını tek kişinin
 * ±%35 / ±5 puanında tutar; tek kişi 1-3. kat oda kaybı (%6-12) bu tablodan etkilenmez. Elit şansına
 * dokunulmadı: fazladan elit kat üreticisinin zar akışını kaydırıyor, sonraki katları da oynatıyordu.
 * 3'ten derin katlar 1.
 */
export const PARTY_EARLY_ATTACK: Readonly<Record<number, readonly number[]>> = {
  // 3 kişinin ilk katı zaten tek kişiden serttir (PARTY_SCALE_BY_FLOOR; check:power 3 kişi 1. kat %13,
  // tek kişi %7): ek pay 1. kattan 2. kata düşüşü bandın dışına itiyordu (Zor 25→21 → 27→22).
  4: [1.2, 1.12, 1.12],
};
export function partyEarlyAttack(floor: number, players: number): number {
  const row = PARTY_EARLY_ATTACK[Math.max(1, Math.min(4, Math.floor(players)))];
  const i = Math.floor(floor) - 1;
  return row && i >= 0 && i < row.length ? row[i] : 1;
}

/**
 * Sıradan canavarın kat eğrisi: kat çarpanının (DungeonGenerator FLOOR_CONFIG,
 * boss'larla ortak) üstüne yalnız boss olmayanlara binen can ve saldırı payı.
 * Oyuncunun gücü 2-4. katlarda (ilk ustalıklar, ilk tılsımlar) sıçrar; boss
 * sürelerine dokunmadan oda zorluğunu kat kat düzgün yükseltmek için burada.
 * 10'dan derin katlar son değeri kullanır. check:power eğriyi denetler.
 * [mob-tough] (10 Ara 2026, sahibi: "boss olmayan karakterler çok zayıf, biraz daha zorlu olmalı"): can
 * 1-2. ve 4-5. katta ~%20-30, öteki katlarda ~%5-17 arttı; tek kişi oda kaybı 1-3. katta %6-11 → %10-12,
 * 8-10. katta %19-24 → %21-24 (bantların üst yarısı). Tek düşmanı öldürme 0,70 → 0,88 sn (1. kat).
 */
export const MOB_FLOOR_CURVE = {
  hp: [1.25, 1.16, 1.17, 1.31, 1.24, 1.03, 1.17, 1.24, 1.15, 1.15],
  attack: [1.43, 1.12, 1.32, 2.0, 1.71, 1.65, 1.38, 1.62, 1.83, 1.53],
} as const;
/**
 * Tek kişilik oyunda sıradan canavarın can payı, kata göre (Monster.scaleForSolo).
 * Erken katlarda yalnız oyuncu partiden düşük seviyede (az XP) — daha az can; geç
 * katlarda tek başına tılsım/ustalık birikimi partiyi yakalar — pay yükselir.
 * Boss'lar SOLO_BOSS_HP_BY_FLOOR.
 */
export const SOLO_MOB_HP_BY_FLOOR: readonly number[] = [0.7, 0.62, 0.66, 0.7, 0.71, 0.82, 0.79, 0.82, 0.85, 0.88];
/**
 * Tek kişide sıradan canavarın saldırı payı, kata göre (boss ve Bekçi hariç, elit ve çağrılan
 * dahil; listede olmayan katlar 1). Yeni oyuncu ilk katları "biraz zor" buldu (6 Ara 2026): tek
 * kişi Normal oda kaybı 1-2. kat %7 → %5-6. Geç katlar check:power'ın büyük örnekleminde
 * (64 kat tohumu × 12 yürüyüş, 8 tohum tabanı) beceri bandının üstündeydi: 9. kat %26-31 → %21-24
 * (0.85), 10. kat %25-26 → %19-24 (0.9); 6. ve 8. kat (0.95) kendinden sonraki kattan sert çıkıyordu.
 * Takım boyları bu tablodan etkilenmez; PARTY_EARLY_ATTACK aynı. [mob-tough] ile can artınca 3. ve 8-10. katın
 * saldırısı biraz indi (0.9 → 0.8, 0.95/0.85/0.9 → 0.92/0.82/0.88): kayıp bandın içinde kalır, canavar daha dayanıklı.
 */
export const SOLO_MOB_ATTACK_BY_FLOOR: readonly number[] = [0.95, 0.92, 0.8, 1, 1, 0.95, 0.96, 0.92, 0.82, 0.88];
/**
 * Tek kişide boss'un can payı, boss'un çıktığı kata göre (Bekçi katları 2/4/6/9
 * düz pay). Yalnız oyuncunun gücü katlar arasında partiden farklı büyür: 3. katta
 * tek kişi partiden öndedir, geç katlarda tılsım birikimi farkı kapatır — pay
 * check:power'ın boss bandına (ara boss 60-100 sn, final 120-180 sn) göre.
 */
/**
 * Tek kişide boss'un saldırı payı: yalnız oyuncu boss'un bütün dikkatini ve
 * her darbesini tek başına karşılar (takımda saldırılar dağılır, düşeni biri
 * kaldırır). Davranış payı shared/bosses.ts → SOLO_BOSS_TUNING (uzun telegraf,
 * yavaş saatler, hafif ve az yardımcı); ikisi birlikte check:bossfight'ın tek kişi
 * bandına göre: kat başına silinme ≤ 1/8, dövüş 40-110 sn (final 90-180). Düşük:
 * boss vuruşla durmuyor, yerinde durana ceza (zincirli çember) ise ayrı ve sert —
 * hareket eden geçer, duran silinir.
 */
export const SOLO_BOSS_ATTACK = 0.44;
/**
 * [boss-wake] Boss odası ancak bir insan duvar sırasını geçip zemine bu kadar karo
 * girince uyanır. Oda kutusu duvar sırasını da kapsadığı için kapı eşiğinde duran
 * oyuncu ya da eşiğe kadar gelen bot boss'u uyandırıyordu (sahibi, 8 Ara 2026).
 */
export const BOSS_WAKE_DEPTH = 1.5;
/**
 * Tek kişide boss saldırısına kat başına ek çarpan (tabloda olmayan kat 1). 5. kat
 * (Selvira): 3 tohum × 32 koşuda silinme %17-21 idi (eski ve yeni haritada); canını
 * kısmak tek başına (0.85 → 0.72, dövüş 65 → 55 sn) silinmeyi düşürmedi. 0.72 can + 0.6 saldırı:
 * 4 tohum × 32 koşuda 13/128 → ~%8-10, can kaybı %145-170 → %100-130.
 */
// Dalga 13 (8 Ara 2026): tek kişi can kaybı kat kat 66/87/50/94/83/91/67/40/89 — 4., 8. ve 9. kat çukurdu
// (Cadı, Alev Şövalyesi, Kül Ejderi). Saldırıları ek çarpanla komşu katların bandına çekildi.
// [solo-rise] (22 Ara 2026): ortalama can kaybı (4 tohum × 24 koşu, 2-10. kat) 56/87/60/77/64/82/60/43/64'tü — final 3. kattan
// kolaydı. Yeni sayılarla 56/78/66/78/67/82/88/82/109, silinme kat başına ≤ 5/96.
export const SOLO_BOSS_ATTACK_BY_FLOOR: Readonly<Record<number, number>> = { 3: 0.72, 4: 1.25, 5: 0.58, 6: 1.1, 8: 1.6, 9: 2.1, 10: 1.35 };
/**
 * Tek kişide yeniden doğuş (kalan can hakkıyla): canın/mananın bu payıyla ve kısa
 * dokunulmazlıkla döner — dövüşün ortasında doğan kahraman ilk saniyede yeniden
 * düşmesin, yer değiştirip telegrafı okuyabilsin.
 */
export const SOLO_RESPAWN = { hpFrac: 0.5, manaFrac: 0.5, immunityTicks: 40 } as const;
/** 2. kat 0.78 → 0.72 ([boss-hp-cut], 10 Ara 2026: Gorbak 57 → 52 sn). 6-10. kat inmez: yerinde duran tek kişinin
 * silinme bandı (≥ %65) 0.9× canla 56/80 → 53/80'e düşüyordu. Eski not — 2. kat 0.85 → 0.78: 3 tohum × 32 koşuda silinme eski haritada 5/96, yeni haritada 9/96 → 5/96. 5. kat: SOLO_BOSS_ATTACK_BY_FLOOR. */
export const SOLO_BOSS_HP_BY_FLOOR: readonly number[] = [0.85, 0.72, 0.7, 0.85, 0.72, 1.2, 1.14, 1.08, 1.4, 0.88];

/**
 * Boss'un kat başına can payı — kat boss'u da, o katın Bekçi'si de (2/4/6/9).
 * Gerçek dövüş simülasyonuna (check:bossfight) göre: 4 kişi Normal'de ara
 * boss'lar ve Bekçiler 60-110 sn, Karanmir 120-180 sn; 1-2 kişinin süresi 4
 * kişinin ±%35'i. Bekçilerin payı büyük: eski 20-70 sn bandında 4 kişilik takım
 * Gorbak'ı yarım dakikada eritiyordu. 10'dan derin katlar son değeri kullanır.
 */
export const BOSS_FLOOR_HP: readonly number[] = [1, 2.3, 1.06, 1.7, 1.2, 2, 1.08, 1.27, 1.4, 1.45];

/**
 * Boss'ların (Bekçiler dahil) saldırısına kat başına pay: erken katlarda oyuncu
 * kırılgan (2. katta en kırılgan sınıf ~86 can), telegraflı bir boss darbesi
 * canın yarısını almasın — iki hata ölüm değil, öğretici bir uyarı olsun. Geç
 * katlarda tam güç. Gerçek dövüş simülasyonu (check:bossfight) 2. kat
 * Bekçi'sinin takımları sildiğini gösterdi; bu eğri ona göre.
 */
// 4. kat 0.82 → 0.98 (dalga 13): Cadı her takım boyunda 3. ve 5. katın boss'undan belirgin kolaydı (eğri çukuru).
export const BOSS_FLOOR_ATTACK: readonly number[] = [1, 0.7, 0.75, 0.98, 0.88, 0.92, 0.95, 1, 1, 1];

export function mobFloorCurve(floor: number): { hp: number; attack: number } {
  const i = Math.max(0, Math.min(MOB_FLOOR_CURVE.hp.length - 1, Math.floor(floor) - 1));
  return { hp: MOB_FLOOR_CURVE.hp[i], attack: MOB_FLOOR_CURVE.attack[i] };
}

/** Takviye dalgasının gövde sayısı (oda dalgaları; Meydan kendi sayısını kullanır). */
export function waveMonsterCount(floor: number, players: number): number {
  const p = Math.max(1, Math.min(4, Math.floor(players)));
  return Math.max(2, Math.round((1.6 + floor * 0.22) * (CROWD_BY_PLAYERS[p] / CROWD_BY_PLAYERS[1])));
}

/**
 * Gövde başına XP çarpanı (boss hariç): daha az ama daha dayanıklı düşman,
 * seviye eğrisi eski kalabalıkla aynı kalsın diye.
 */
export const MONSTER_XP_MULT = 1.4;
/** Ultinin (F) açıldığı seviye: sunucu kuralı ve arayüz metni buradan okur. */
export const ULTIMATE_UNLOCK_LEVEL = 5;
/** [chest-touch] Kahraman sandığın merkezine bu kadar yaklaşınca sandık kendiliğinden açılır (karo). */
export const CHEST_TOUCH_RADIUS = 1.05;
/** R ile sandık açma ve merdivenden inme menzili (karo, ayaktan karo ortasına; `footNearTile`). */
export const TILE_INTERACT_RADIUS = 1.5;
/**
 * [level-rhythm] (8 Ara 2026, sahibi: "başlangıçta çok hızlı vuruyor, saldırı hızı artarsa artsın",
 * "seviye atladıkça güçlendiğimizi hissedelim"): temel saldırı beklemesi 1. seviyede `startMult` kat,
 * her seviyede eşit adımla azalır, `fullAtLevel`'da sınıfın kendi hızına iner (tılsım ve silah çarpanları ayrıca).
 */
export const LEVEL_ATTACK_RHYTHM = { startMult: 1.15, fullAtLevel: 7 } as const;
export function levelAttackMult(level: number): number {
  const steps = LEVEL_ATTACK_RHYTHM.fullAtLevel - 1;
  const left = Math.max(0, LEVEL_ATTACK_RHYTHM.fullAtLevel - Math.max(1, level));
  return 1 + (LEVEL_ATTACK_RHYTHM.startMult - 1) * (left / steps);
}
/**
 * Öfke Hücumu: beş kesik nişan yönünde dizilir (ilki firstOffset, sonra stepOffset aralıkla, sağlı sollu
 * sideTilt radyan), savaşçı lunge karo öne atılır. Öndeki hedef beşini de yer.
 */
export const BERSERKER_RUSH = { firstOffset: 0.5, stepOffset: 0.42, sideTilt: 0.22, lunge: 1.0 } as const;
/** Öldürmenin oyuncu başına XP payı, parti boyuna göre (nüfus çarpanıyla dengeli). */
export const XP_SHARE_BY_PLAYERS: Record<number, number> = { 1: 1, 2: 0.98, 3: 0.84, 4: 0.77 };

/**
 * Kışkırtma ve eşik cevabı (Monster.addThreat → GameRoom `[threshold]` kancası).
 * Oyuncu hasarı alan canavar `ticks` boyunca uyanık kalır: uzaktaki oyuncuya da
 * güncellenir ve onu algı menzilinde sayar (kovalar, menzilli olan ateş eder).
 * Kilitli odasının dışından (kapı eşiğinden, koridordan) vurulan canavarın ve
 * odasının dışından vurulan her boss'un odası cevap verir: saldıranın ayağına
 * telegraflı bir çember düşer (saldıran başına `attackerCooldownTicks`'te — boss'ta
 * `bossCooldownTicks` — bir; co-op'ta dışarıdaki her saldıran sırayla cevap alır). Boss'a
 * dışarıdan değen ilk hasar boss dövüşünü de başlatır.
 */
export const THRESHOLD_TUNING = {
  provokeTicks: 100,
  /**
   * Son dışarıdan vuranlar canavar başına bu kadar sabit yuvada tutulur (co-op'ta
   * her saldıran ayrı cevap alır; tick başına bellek ayırma yok).
   */
  provokerSlots: 4,
  /** Aynı saldırana iki eşik cevabı arasında en az bu kadar tick (her odadan). */
  attackerCooldownTicks: 50,
  /** Aynı odanın iki cevabı arasında en az bu kadar tick (iki saldırana aynı anda düşmesin). */
  roomStaggerTicks: 10,
  /** Saldıran canavara en az bu kadar uzaksa (kare) cevap gelir. */
  minDist: 2.5,
  bossCooldownTicks: 40,
  armTicks: 22,
  radius: 1.5,
  damageMult: 0.9,
  bossDamageMult: 1.1,
  bossStunTicks: 10,
} as const;
