---
paths:
  - "shared/monsters.ts"
  - "shared/monster-names.ts"
  - "shared/combat.ts"
  - "shared/dangers.ts"
  - "shared/difficulty.ts"
  - "shared/elites.ts"
  - "shared/constants.ts"
  - "server/entities/Monster*.ts"
  - "server/entities/EnemyAI.ts"
  - "server/entities/ContentAI.ts"
  - "server/ContentDirector.ts"
  - "src/game/renderer/ContentFx.ts"
  - "src/game/renderer/EntityArt.ts"
  - "scripts/content-check.ts"
  - "scripts/enemy-check.ts"
  - "scripts/crowd-check.ts"
---

# Canavarlar, kalabalık, tehlike alanları, zorluk ve eğri

Ekleme adımları `add-monster`, sayı değiştirme `balance-change` skill'i.

**Canavarlar**: 40 normal (ikisi yalnız çağrılır: Yutan, Kaos Kırıntısı — `SUMMON_ONLY_MONSTERS`)
+ 9 boss — `shared/monsters.ts` (`MonsterType`, kat havuzu `MONSTER_POOL_BY_FLOOR` / `monsterPoolFor`,
davranış sabitleri `MONSTER_BEHAVIOR`, rol `MONSTER_ROLE`, grup doğanlar `MONSTER_GROUP_SIZE`).
Üçüncü paket (YZ `server/entities/EnemyAI.ts`): Mezar Kurdu (sürü, şerit atılışı), Kara Rahibe
(kesilebilir şifa duası), Goblin Topçu (üç havan), Zincirli Dev (zincirle çeker), Derin Döl (yavru),
Gölge Suikastçı (gölgeden arkaya), Kristal Dev (dışarı yürüyen halkalar), Sapkın Başrahip (oyuncuyla
yürüyen damga), Kor Elementali (yanan iz + nabız). Odalar `composePack` ile karılır (en çok bir
destek, arka saf paketin yarısını geçmez ve önünde ön saf olur, sürü dışı bir tür odada en çok iki
kez; tekrarın yerine sürü gelmez). Yeni tür: istatistik + `ATTACK_PROFILES` +
`monster-names.ts` + rol + havuz + görsel (`public/art/tokens/mon_<tür>.webp`; yoksa
`ContentFx.drawFallbackMonster` gövdesi), YZ `ContentAI.ts` / `EnemyAI.ts`, sonra
`npm run check:content` ve `check:enemies`.

**Kalabalık** (`shared/constants.ts`): oda başına `ROOM_AREA_PER_MONSTER` 46 karo (harita iki kez genişleyince 20 → 29 → 46), en çok
`MAX_MONSTERS_PER_ROOM` 10 gövde (sürü grubu tek tek sayılır), en az 3; oyuncu ölçeği
`CROWD_BY_PLAYERS` (1: 0,85 · 2: 1,15 · 3: 1,35 · 4: 1,55; üretici ve Meydan dalgası
`waveMonsterCount` aynı tabloyu okur). Az canavarın XP'si `MONSTER_XP_MULT` (1,4) ve
`XP_SHARE_BY_PLAYERS` ile dengelenir.

**Yol ve sürü** (`server/entities/MonsterNav.ts`, GameRoom'da
`[nav]` kancası): oyuncu başına BFS akış alanı (Uint16Array, tile değişince ≥4 tick'te, yoksa 20 tick'te
bir tazelenir), karo kovası komşuluk, kütle ağırlıklı ayrışma (tick başına ≤0,07 karo), kahramanın gövdesine girmeme (`[spacing]`, `HERO_STANDOFF`: en yakın
`PLAYER_BODY_RADIUS` + yarıçap × 0,9, tick başına ≤0,08 karo; kalabalık figürü, savuruşu ve yetenekleri örtüyordu), yakın dövüşçüye
hedef çevresinde halka yuvası (4 tick'te bir dağıtılır), DDA görüş hattı. `Monster.moveToward` görüş
yoksa akış alanından yürür, köşede serbest eksende kayar; menzilli görüş yoksa görüş alacak yere
yürür; `MONSTER_FLEE_HP` türleri (elit/şampiyon değil) düşük canda `FLEE_TUNING` bütçesiyle kaçar.
**Dövüş dansı** (`[spacing-dance]`, 10 Ara 2026, sahibi: "puanları 10 yapalım" — düşmanlar vuruşlar arasında kahramana yapışıp
kıpırdamıyordu): `SPACING_MONSTERS` (iskelet, goblin, örümcek, hayalet, kara şövalye, kaos yavrusu) saldırı beklemesi sürerken
kahramanın çevresinde yan adım atar (`Monster.spacingStep`, `SPACING_TUNING`): uzaklığı korur (menzilin %85'i ile menzil + 0,3
arası, kılıcın erişiminde), yüzü kahramanda; sürüde kendi kuşatma yuvasının iki yanına salınır (`navSlotN`, yuva aralığının %30'u),
beklemenin bitmesine yetecek kadar önce yaklaşmaya döner. Toparlanma penceresinde kımıldamaz (oyuncunun cezalandırma anı).
Yön kimlikten türetilir: `Math.random` tohumlu denetimlerin zar akışını kaydırıyordu (bütün denge bantları oynadı).
`check:crowd` → "Dövüş dansı": 18 sn'de ~370° dönüş, savuruş sıklığı düşmez.
**Boşta yaşam** (`[idle-life]`, 10 Ara 2026, sahibi: "puanları 10 yapalım"): fark etmeyen canavarlar ya düz çizgide sonsuza dek
kayıyor ya da (iskelet, goblin, büyücüler, ağır vuruşçular, kalkanlı) kahraman gelene dek donuk duruyordu. Artık her dolaşma
parçası bir süre durup bir süre yürür, yürürken yüzü gittiği yönde, yuvasından `IDLE_TUNING.homeRadius` (2,5 karo) uzaklaşınca
geri meyleder (`MonsterAI.idleWander`; zar sayısı eskisiyle aynı, durma payı açıdan türer). Nöbetçiler `idlePatrol` ile çoğunlukla
yerinde durup arada birkaç adım atar; yön kimlikten (zar yok, denge bantları oynamadı). Yarasa ve hayalet eski uçuşunda.
`check:crowd` → "Boşta yaşam": zamanın %25-80'i durarak, yuvadan en çok 5 karo.
**Saldırı jetonu** (`[attack-token]`, 24 Ara 2026, sahibi: "herkesin anlayabileceği" dövüş): bir kahramana aynı anda en çok
`ATTACK_TOKENS.perTarget` (3) sıradan yakın dövüşçü hazırlığa girer; sırası gelmeyen `retryTicks` bekler ve çevrede döner. Boss ve elit
sayılmaz, menzilliler etkilenmez. Sayım `MonsterNav.beginTick`'te, jeton `MonsterAI.tryAttack`'te. `check:crowd` → "Saldırı jetonu".
Sıcak döngüde bellek ayırma yok. Değişiklikten sonra `npm run check:crowd`.

**Tehlike alanları** (`GameState.dangers`, `shared/dangers.ts`): canavar tarafının zemin
alanları — kurulur (hasarsız, kaçma penceresi), vurur, bazıları yerde kalır. YZ yalnız istek
bırakır (`dangerRequests` / `summonRequests` / `manaDrains` / `allyHeals` / `hookPulls`); `server/ContentDirector.ts`
uygular (ölüm kancaları, destek bağları, Yutan sandığı da orada). Patlayanların (blast, brand, Fitilci, Barut Kalpli) geri sayımı ve
patlaması `[blast-read]`: `.claude/rules/rendering.md` → Patlayacak şeyler. İstemci
`renderer/ContentFx.ts` — şekil sunucunun sınadığıyla aynı (`dangerContains`: daire, şerit, halka;
damga `followId` ile oyuncuyla yürür, `lockAt`'ta durur).

**Zorluk**: dört kademe (Kolay, Normal, Zor, Kâbus) — `shared/difficulty.ts`. Oda sahibi
lobide ya da sınıf seçiminde belirler (`room:set_difficulty`), `GameState.difficulty` ile
yayılır; oyuncu sayısı ölçeği bunun üstüne çarpılır. Çarpan bileşene elle yazılmaz. Sayıların
yanında davranış da değişir (`telegraphMult` — taban `TELEGRAPH_MIN_TICKS`, `abilityHaste`,
`attackCooldownMult`, `bossExtra`, `eliteSecondAffix`, `eliteAddChance`); canavara bir kez
`Monster.applyTier` ile uygulanır (`ContentDirector.afterMonsterUpdate`; Kolay'ın kat rampası `difficultyFloorDamage`
— saldırı 1. katta ×0.85, kat başına +0.04 — da orada, bir kez). Beceri ağırlığı: telegrafı uzun
darbeler, boss alanları ve kurulan tehlikeler `heavyHitMult` (Normal 1.15 · Kâbus 1.35), kısa telegraflı sıyırma
vuruşları `chipHitMult` (0.9 · 0.82) — aradaki doğrusal geçiş `telegraphHitMult` (`TELEGRAPH_WEIGHT` 6→12 tick);
yerinde durup yiyen cezalanır. Aynı ağırlık ağır vuruşun görünümünü de seçer (`[heavy-tell]`, `rules/rendering.md`). **Kâbus'a özgü kural** `deathMark` — **Lanet İzi**: ölen her oda canavarı (boss ve
çağrılan değil) yerinde telegraflı bir çember bırakır, kısa süre sonra patlar (`ContentDirector.onMonsterKilled`;
açıklama seçicide).

**Kat ve takım eğrisi** (`shared/constants.ts`, `Monster.scaleForFloor/ForSolo/ForPlayerCount`): sıradan canavar
kat çarpanı `MOB_FLOOR_CURVE` (can + saldırı; `[mob-tough]`, 10 Ara 2026, sahibi: "boss olmayan karakterler çok zayıf, biraz daha zorlu olmalı":
can %5-30 arttı, tek kişi oda kaybı bantların üst yarısında — 1-3. kat ~%10-12, 8-10. kat ~%21-24, beş tohum tabanında denendi), her boss'a (Bekçi dahil) `BOSS_FLOOR_HP` + `BOSS_FLOOR_ATTACK`, tek kişide
`SOLO_MOB_HP_BY_FLOOR` / `SOLO_MOB_ATTACK_BY_FLOOR` (sıradan canavar saldırısı kat başına: 1-3. kat ×0.95-0.9 yeni oyuncu için, 9-10. kat ×0.85-0.9 beceri bandı) / `SOLO_BOSS_HP_BY_FLOOR` / `SOLO_BOSS_ATTACK` (0.44, kat başına ek `SOLO_BOSS_ATTACK_BY_FLOOR` — 5. kat Selvira ×0.6; davranış `SOLO_BOSS_TUNING`, `.claude/rules/bosses.md`), takımda `PARTY_SCALE` × `PARTY_SIZE_WEIGHT` × kat başına
`PARTY_SCALE_BY_FLOOR` (boss'lar `PARTY_SCALE.bossHp` 0.7 can × `BOSS_PARTY_HP_WEIGHT` — takım boyu × kat başına fazladan oyuncu, 1-2. katta düz n-1, 3. kattan
gerçek dövüş süresine göre; 4 kişi final 6,8 — 10 Ara 2026, 7,5'te Karanmir 179 sn ile bandın kenarındaydı, şimdi ~155 sn —, saldırı takım boyuna göre `BOSS_PARTY_ATTACK` 2: 0.78 · 3: 0.85 · 4: 1). **Kalabalık takımın ilk
katları** `PARTY_EARLY_ATTACK` (4 kişi, 1-3. kat, yalnız sıradan canavar): saldırıya ek çarpan 1.2 · 1.12 · 1.12 (3 kişinin
1. katı zaten tek kişiden sert, ona eklenmez) — dört kahraman 1-2. katı hasarsız geçiyordu (elit şansına dokunulmaz: fazladan elit üreticinin zar
akışını kaydırıp sonraki katları da oynatır);
`check:bots` "Balance" bölümü takımın 1-2. kat sıradan odalarındaki en derin can düşüşünü (üyelerin ortalaması, koşuların medyanı)
%20-65 bandında tutar. 1-3 kişi bu tablodan etkilenmez. Kat değiştiricisi, yol ve kat olayı
boss canını çarpımla en çok `BOSS_MODIFIER_HP_CAP` (×1.25) büyütür, küçültmez (Sürü boss'a dokunmaz; `Monster.scaleModifierHp`). Sayılar
`check:bossfight` (gerçek dövüş) ve `check:power`'ın eğri denetimlerine göre ayarlı — değiştirince ikisini de koş.

**Elit özellikleri** `shared/elites.ts` (11; yeni: Erimiş, Göz Kırpan, Öfkeli).

**Kat kimliği** (24 Ara 2026, sahibi: "bölüm çeşitliliği … eski bölümleri de tarayıp iyileştir"): 4. kat havuzu 3.'nün, 9. ve 10. kat 8.'nin
neredeyse kopyasıydı. 4 (Terk Edilmiş Pazar) ilk Kalkanlı Muhafız'ı ve daha çok Lanetli Kafa'yı görür, topçu seyrelir; 9 (Ruhlar Tapınağı)
ruhların katı: hayalet, gulyabani ruhu, Boşluk Sülüğü ve Sapkın Başrahip ağır basar, lav yaratıkları seyrek, Gölge Suikastçı girer;
10 (Taht Salonu) muhafız alayı: Kara Şövalye, kalkan duvarı, Minotor, Kristal Dev. Eğri için tek kişi 10. kat sıradan canavar saldırısı
0,88 → 0,84, üç kişinin 4-5. kat payı 1,79/1,05 → 1,6/1,15 (`check:power` üç tohum tabanında, 1000/5000/9000, yeşil).

**Dördüncü paket** (24 Ara 2026, sahibi: "yeni bölümler yeni farklı öğeler"; YZ `EnemyAI.ts`, görseller aynı sanatçının setinden, künyede):
**Taht Muhafızı** (`throne_guard`, 10. kat, ön saf): orta menzilde mızrağını doğrultur, yönü başta kilitlenen uzun şerit (16 tick), şeritteki
herkesi deler (takım tankın arkasına dizilmesin), sonra 22 tick mızrağını toplar: cezalandırma penceresi. **Yıldız Ruhu** (`star_wisp`, 9-10. kat,
menzilli): Çöken Yıldız — Kristal Dev'in tersi; kahramanın durduğu yere dıştan içe üç şekil iner (dış halka, orta halka, çekirdek; 22/31/40 tick).
Erken kaçan dış halkaya, yerinde duran çekirdeğe yakalanır; cevap iki halka arasındaki boşluk ya da takla. Üç kişinin 9. kat payı 1,05 → 1,12.
Denetim `check:enemies` → "Dördüncü paket". Ekran: `npm run tour -- --scenes guard`.

