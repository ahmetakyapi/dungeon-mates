---
paths:
  - "shared/modes.ts"
  - "shared/horde.ts"
  - "shared/time-rush.ts"
  - "shared/curses.ts"
  - "shared/challenges.ts"
  - "shared/progression.ts"
  - "shared/codex.ts"
  - "shared/marks.ts"
  - "shared/leaderboard.ts"
  - "shared/run-stats.ts"
  - "server/ModeDirector.ts"
  - "server/RunArchive.ts"
  - "src/lib/*-store.ts"
  - "src/lib/leaderboard-cache.ts"
  - "src/lib/profile.ts"
  - "src/lib/db.ts"
  - "src/components/game/challenges/**"
  - "src/components/game/codex/**"
  - "src/components/records/**"
  - "src/components/game/ModePicker.tsx"
  - "src/app/leaderboard/**"
  - "src/app/profile/**"
  - "src/app/api/**"
  - "scripts/mode-check.ts"
  - "scripts/challenge-check.ts"
  - "scripts/leaderboard-check.ts"
---

# Modlar, ilerleme, mücadeleler, Keşif Defteri (Kodeks), liderlik

Ekleme adımları `add-mode` skill'i.

**Modlar** (`GameModeId`, `shared/modes.ts`): Sefer (varsayılan), Sonsuz Derinlik, Boss
Koşusu, Günlük Sefer, **Haftalık Sefer** (ISO haftasından tohumlu harita + o haftanın üç
sabit mutatörü, zorluk Zor). Oda sahibi lobide ya da sınıf seçiminde belirler (`room:set_mode`),
`GameState.mode` ile yayılır. Kat ilerleyişi (`nextFloor`, `isFinalFloor`, `isBossFloor`,
`themeFloorOf`) oradan okunur; "10" elle yazılmaz. 10'dan derin katların adı `floorLore`.
Günlük Sefer'de harita, kat etkileri ve oda dağıtımı `shared/rng.ts` tohumuyla (UTC gün)
üretilir, dövüş `Math.random` kalır. **Derin Zindan** (`abyss`, `POSTGAME_MODES`): Karanmir
yenilince açılır (`ModePicker`), 16-20. katlar (tema 6-10), bosslar 17/18/20 ilk fazı atlar ve
boşluk yarıkları açar (`abyssal`), seviye 10 + altınla başlar (`ABYSS_*`). Değişiklikten sonra
`npm run check:modes`.

**Kuşatma / Hız Koşusu / Lanetli Sefer** (`server/ModeDirector.ts`): Kuşatma tek sekizgen meydanda
20 dalga (`shared/horde.ts`; işaretli doğma, her 3 dalgada elit, her 5'te boss, XP taşları, skor dalga +
süre, faz `boss`'a geçmez). Hız Koşusu 5 kat + genel saat (`shared/time-rush.ts`; oda/temiz/kat bonusu,
ara zamanlar, rekor yerelde `src/lib/mode-records.ts`). Lanetli Sefer seçilen lanetlerin ısısı
(`shared/curses.ts`, `room:set_curses`, oda sahibi; çarpanlar zorluğun üstüne, kadim altın bonusu `curseShards`).
Durum `GameState.horde` / `.rush` / `.curses`, sonuç `RunSummary.modeResult`. İstemci `hud/ModeHud.tsx`,
`CursePicker.tsx`, `ModeResultPanel.tsx`.

**Sefer istatistikleri ve ödüller** `shared/run-stats.ts` (`game:run_summary`).

**Keşif Defteri** (kod adı Kodeks: dosya ve tanımlayıcılar `codex`; oyuncuya görünen ad her yerde "Keşif Defteri", "Kodeks" yazılmaz) (`shared/codex.ts` saf, kayıt `src/lib/codex-store.ts`, anahtar `dungeon-mates-codex-v1`): görülen /
öldürülen canavarlar (boss anlatısı ilk zaferde açılır), tılsımlar, silahlar, Kayıp Sayfalar, Köz Anıları. Yalnız sunucu
sayaçlarından (`run_progress` kümeleri birleştirir, `run_summary` bir kez işlenir, `runId`). Panel
`game/codex/CodexPanel`; düğmesi `CodexButton` (lobi, oyun sonu), landing'de `landing/HeroMenu` açar. Oyun sonu "Bir Sefer Daha"
(`floors/RunHooks.tsx`): Keşif Defterine yeni girenler, kıl payı, sıradaki rütbe ödülü. Nişanlar (kozmetik kancası):
kimlikler `shared/marks.ts`, koşullar `progression.ts` → `MARK_UNLOCKS` / `unlockedMarks`.

**Mücadeleler** (`shared/challenges.ts`): her UTC günü 3 günlük (`DAILY_POOL`), her ISO haftası
3 haftalık (`WEEKLY_POOL`) + sabit "Haftanın Seferi". Seçim tarihten tohumludur
(`dailyChallenges`, `weeklyChallenges`, `isoWeekKey`); yeni hedef havuza tek satırdır (metrik
`METRICS` tablosunda yoksa oraya da bir satır). İlerleme **yalnız sunucu sayaçlarından**
hesaplanır: `RunSummary.party` (`RunPartyFacts`: aile öldürmeleri, kat, kusursuz kat, boss
süreleri, sandık, Meydan, düşüş) + oyuncu satırları; sefer sürerken aynı sayaçlar
`game:run_progress` ile 4 sn'de bir gelir. Takım sayaçları odadaki herkese yazılır. İstemci
sayı uydurmaz; yeni hedef yeni bir sayaç istiyorsa önce sunucuya eklenir.

**İlerleme** (`shared/progression.ts`, saf fonksiyonlar): Zindan Rütbesi (mücadele XP'si, 30
seviye, 10 adlı rütbe), unvanlar (`TITLES`; `player:set_title` → `PlayerState.title`, lobide
adın altında), günlük seri (bir gün kaçırmak bozmaz, uzun arada yarıya iner), 23 başarım
(`ACHIEVEMENTS`, ilerleme `LifetimeStats`'tan). `applyRun` özeti bir kez işler (`runId`),
ödülü bir kez verir. Yerel kayıt `src/lib/challenge-store.ts` (`dungeon-mates-challenges-v1`;
ilk açılışta eski meta kayıttan kurulur, kadim altın meta kaydına **eklenir**, hiçbir şey silinmez).

**Kadim Altın** (8 Ara 2026, sahibi: "şard yerine altın yapalım"): meta para birimi oyuncuya "Kadim Altın" (kısa çipte "+6 Altın"),
kodda `shards` adı kalır; eski "şard" sözü arayüzde yok. Sefer içi altınla aynı ekranda "Kadim" ile ayrılır.

**Kalıntılar** (`META_UPGRADES`): beş birinci kademe + altı ikinci kademe (`tier: 2`). Yeni
bonus: `MetaBonusPayload` alanı + `GameRoom.handleClassSelect`'te `clampMeta` + `Player`.

**Mücadele arayüzü** `src/components/game/challenges/` (kendi CSS modülü): `ChallengesButton`
(düğme + panel; lobi, oyun sonu; landing'de `HeroMenu` paneli doğrudan açar), `ChallengeRuntime` (oyun sayfasındaki
tek bağlantı: oyun içi izleyici, bildirim, özeti işleme, unvanı bildirme), `ChallengeResults`
(oyun sonu bloğu), `PlayerTitle`. Değişiklikten sonra `npm run check:challenges`.

**Liderlik ve profil** (Neon Postgres, `DATABASE_URL` yalnız Vercel ortamında / yerelde `.env.local`): kurallar saf
`shared/leaderboard.ts` (kimlik biçimleri, `rankable`, `summaryToRows`, `playerScore`, tablolar `BOARDS`). Cihaz profili
`src/lib/profile.ts` (nanoid, localStorage) `player:class_select` → `profileId` ile gider, sunucu doğrular
(`GameRoom.profileIds`, `[leaderboard]` kancaları) → `PlayerRunStats.profileId` / `isBot`; geliştirme yardımcısı açıksa
`RunSummary.ranked = false` (`server/RunArchive.ts` → `runsAreRanked`; deneme için üretim dışında `DM_RANK_DEV=1`).
**Hile koruması**: biten özet sunucu belleğinde ~2 sa durur, `GET /runs/:runId` (`server/index.ts`); oyun sonu
(`components/records/RunLeaderboardResult.tsx`) yalnız `{ runId, profileId }` POST eder, `/api/runs` özeti oyun
sunucusundan okuyup idempotent yazar (`src/lib/leaderboard-store.ts`, ON CONFLICT DO NOTHING; ulaşılamazsa 202, istemci
bir kez yeniden dener). Botlar ve profilsizler satır almaz, kat geçilmemiş sefer sayılmaz. Tablolar `runs` +
`run_players` ilk kullanımda kurulur (`src/lib/db.ts`). Sayfalar `/leaderboard` (süzgeç anahtarları `board`/`mode`/`difficulty`/`range`; eski Türkçe anahtarlar da okunur, okumalar
`src/lib/leaderboard-cache.ts` ile 60 sn önbellek) ve `/profile/[id]` (`/profile` yerel profile yönlendirir; eski Türkçe yollar (liderlik, profil, künye) `next.config.js`'te kalıcı yönlenir); stiller
`styles/records.css` (telefonda sekmeler kısa adla `BOARDS.short`, süzgeç seçenekleri alt satıra akar; `[rec-tabs]`, 10 Ara 2026: kayan şeritte "En Derin K…" ve "Kuşatma" kenarda kesikti), girişler `RecordsLinks` (lobi, oyun sonu) ve landing `HeroMenu`. Oyun sonu tablosu
(`RunSummaryPanel`) herkesin satırını sunucu sayaçlarıyla gösterir. Değişiklikten sonra `npm run check:leaderboard`.

**Üyelik ve profil** (`[account]`, 10 Ara 2026, sahibi: "üye ol giriş yap da ekleyelim o zaman oyuna profil falan geçmiş maçları
koyarız oraya"): hesap cihaz profilinin **üstüne** kurulur, oyun sunucusu değişmedi (`profileId` yolu aynı). Kurallar saf
`shared/account.ts` (kullanıcı adı 3-20: harf (Türkçe dahil), rakam, `_ . -`; eşsizlik anahtarı `usernameKey` Türkçe küçük harf +
aksan katlaması, "Şahin" = "sahin"; şifre 8-128; e-posta yok, unutulan şifre geri alınamaz), veritabanı `src/lib/account-store.ts`
(tablolar `accounts`, `sessions`, `auth_attempts`, `src/lib/db.ts` ilk kullanımda kurar; yeni ortam değişkeni yok, `DATABASE_URL`
yeter). Şifre `crypto.scrypt` (N 16384, rastgele tuz, `timingSafeEqual`); oturum 32 baytlık belirteç, veritabanında yalnız SHA-256'sı;
çerez `dm_session` httpOnly, SameSite=Lax, üretimde Secure, 60 gün. Yollar `src/app/api/auth/` (signup, login, logout POST; me GET),
ortak parçalar `src/lib/auth-http.ts` (yalnız `application/json`, başka siteden Origin reddedilir, gövde ≤4 KB). Giriş hatası tek
metin ("Kullanıcı adı ya da şifre yanlış"), olmayan adda da scrypt koşar; adres + ad başına 15 dk'da 8 başarısız deneme
(`auth_attempts`, anahtar özetli), hesap açma adres başına saatte 6 (örnek belleği). Veritabanı yoksa 503 / `available: false`,
arayüz "Hesap sistemi şu an kapalı" der. **Profil kimliği**: hesap açılınca cihazın kimliği hesabın olur (geçmiş seferler gelir; o
kimlik başka hesabınsa yeni kimlik); başka cihazda girişte yerel kimlik hesabınkine döner, önceki anonim kimlik
`dungeon-mates-device-profile-id`'de saklanır; çıkışta o geri gelir (yoksa yeni boş kimlik), çıkıştan sonraki seferler hesaba yazılmaz
(`src/lib/profile.ts`, istemci `src/lib/account.ts` → `useAccount`, sayfa başına bir `/api/auth/me`). Sayfa `/account`
(`?mode=signup`, `?next=/yol`; `components/records/AccountPanel.tsx`). Profilde başlık hesap adı, "Geçmiş Maçlar" (`RunHistory`:
sonuç, mod, kat, sınıf, zorluk, süre, tarih, skor, takım arkadaşları; "Daha Fazla" `GET /api/runs?profile=&offset=`, sayfa 10, en
derin 500), sahibine çıkış / cihaz profiline üyelik çağrısı (`ProfileOwnerBar`). Girişler: `RecordsLinks` (girişliyken kullanıcı adı,
değilse "Giriş Yap"), landing `HeroMenu` (profil hücresinde ad; girişsizken şeridin altında tek satır Üye Ol / Giriş Yap). Bilinen
sınır: profil kimlikleri herkese açık (bağlantıda), sahiplenilmemiş bir kimliği ilk üye olan alır. Değişiklikten sonra `npm run check:account`.

**Antrenman ve Düello** (`[training]` `[duel]`, 10 Ara 2026, sahibi: "training modu da ekleyelim kuklaya vuralım karakterleri
tanıyabilelim … yetenekleri komboları itemleri her şeyi oradan deneyebilelim", "bir de 1v1 ve 2v2 modu da ekleyelim arena düello
tarzında olsun", "düello modu falan da çok keyifli olmalı beraber oynayarak eğlenebilmeliyiz"): `ARENA_MODES` / `isArenaMode`
(`shared/modes.ts`) tek arenada geçer: olay, kat kuralı, kuyu, takım hedefi, kontrol noktası, `checkGameEnd`, `game:run_progress`,
sıralama ve arşiv yok; istemci meta kaydı, kadim altın, Keşif Defteri ve mücadele ilerlemesi yazmaz (`GameClient`, `lib/challenge-store.ts`).
**Antrenman** (`shared/training.ts`, `server/TrainingDirector.ts`): ölmeyen kuklalar (Gargoyl gövdesi, 1 canda durur, 3 sn vuruşsuz
kalınca dolar; saniyede hasar, son isabet, zincir, en iyi; durağan / gezen / karşılık veren, zırhlı, üşümüş/yanan/zehirli), tek olay
`training:action` (`sanitizeTrainingAction`): sınıf, seviye, tılsım ekle/kaldır, silah (başka sınıfınki sınıfı değiştirir), can/mana,
bekleme, ölümsüzlük, kukla, canavar çağırma, temizleme. Düşen kahraman yerinde kalkar. Arayüz `src/components/game/arena/TrainingHud.tsx`
(K ya da yan sütundaki düğme; K başka eyleme atanmışsa yalnız düğme). Denetim `check:training`. Çağrılan canavar kahramanın seviyesine denk katın ölçeğiyle bir kez ölçeklenir (`createScaledMonster(…, floor)`; 10 Ara 2026:
ikinci `scaleForFloor` canı katlıyor, tek kişi saldırı ölçeğini siliyordu).
**Düello** (`shared/duel.ts`, `server/DuelDirector.ts`): 1v1 / 2v2, üç raunt alan kazanır; boş yerlere bot, takım seçimi lobide
(`duel:set_team`, `DuelTeamPicker`) ve sınıf seçiminde (`[duel-team-cs]`, 10 Ara 2026: ekibin satırında tek satırlık şerit; "Hazırım" diyenin
takımı kilitlenir, sunucu `handleDuelTeam` reddeder; botlar yine maç başında boş yere dağılır, `check:duel` "Sınıf seçiminde takım"). Her kahramanın görünmez, ölmez bir vekil canavarı var: bütün saldırı kodu canavar hedefler, vekile
düşen hasar `redirect` ile rakip kahramana `damageMult × classTaken[sınıf]` olarak geçer (itme, sersemleme, yanma/zehir de); aynı
takımın vekili o oyuncunun girdisi ve mermileri işlenirken gizlenir (`mask`). Şifa `healMult` ile küçülür (`settleHeals`). Raunt:
geri sayım (girdi yok) → dövüş (18 sn sonra daralan halka, güç küreleri) → raunt sonu; her raunt herkese tılsım teklifi, maç başı
seviye 6 (kartlar kendiliğinden). Raunt arası tılsım teklifinin kaynağı `'duel'` ("Raunt Armağanı"; 10 Ara 2026'ya dek Sunak teklifi gibi "Sunak Armağanı" yazıyordu). Sonuç `ModeResult` `kind: 'duel'` (`ModeResultPanel`, oyun sonu başlığı yerel takıma göre).
`classTaken` bot-bot eşleşmeleriyle ölçüldü (`check:duelsim`: raunt 20-40 sn, her sınıf ~%50); insan oyunuyla yeniden bakılmalı.
