---
paths:
  - "shared/coop.ts"
  - "shared/bots.ts"
  - "server/GameRoom.ts"
  - "server/CoopDirector.ts"
  - "server/LootDirector.ts"
  - "server/BotController.ts"
  - "server/PlayerSpacing.ts"
  - "src/components/game/coop/**"
  - "src/components/game/BotControls.tsx"
  - "src/components/game/Lobby.tsx"
  - "src/components/game/JoinPrompt.tsx"
  - "src/game/renderer/CoopFx.ts"
  - "scripts/coop-check.ts"
  - "scripts/bot-check.ts"
  - "scripts/revive-check.ts"
  - "scripts/lobby-check.ts"
---

# Oda akışı, botlar ve takım sistemleri

**Oda akışı**: çok oyunculu lobi `room:start` ile sınıf seçimine geçer (odadaki herkes
basabilir, en az `MIN_PLAYERS_TO_START` = 2 kişi; `GameRoom.startClassSelect`). Sınıf
seçimi sırasında katılan oyuncuya faz ayrıca gönderilir. Solo'da lobi ve geri sayım yok.

**Herkese ayrı sınıf** (`[unique-class]`, 10 Ara 2026; sahibi: "herkes aynı karakteri seçemesin otomatik atasın eğer bir şey seçemezsen
rastgele ata"): odada bir sınıfı bir kişi tutar (`PlayerState.classHeld`: insanın seçtiği ya da oda sahibinin bota verdiği sınıf).
Tutulan sınıfı isteyen reddedilir: önceden seçmişse kendi sınıfında kalır, hiç seçmemişse rastgele boş bir sınıf alır
(`GameRoom.randomFreeClass`). Sınıf seçmeden "hazır" olan (geri sayım bitti) rastgele boş sınıf alır; istemci de saat bitince Savaşçı
yerine rastgele boş sınıf gönderir. Sınıfı kendiliğinden verilen bot insanın seçtiğine yol verir (`assignBotClasses`); oda sahibinin
tutulmuş bir sınıfı verdiği bot boş sınıfa düşer. Sınıf seçiminde başkasının tuttuğu kart kilitli. Düelloda kural yok (ayna maç). Denetim `check:lobby`.

**Sunucu yeniden başlayınca sefer sürer** (`[resume]`, 10 Ara 2026; sahibi: "versiyon geçtiğimizde sunucuda oynayan insanlar resetlenmese"):
her katın başında (`startGame`, `generateNextFloor`, kat üretilmeden önce) sunucu imzalı kat başı kaydını odaya yollar (`run:checkpoint`;
biçim `shared/checkpoint.ts`, imza/doğrulama/kahraman kopyası `server/RunCheckpoint.ts`; kahraman `Player` nesnesinin düz kopyası, build
`RelicEffects.exportState`, sefer sayaçları). `SIGTERM`'de `server:restarting` duyurulur, 1,5 sn sonra kapanır; istemci "Zindan Güncelleniyor"
penceresini gösterir (`DisconnectOverlay` `restarting`), yeniden bağlanınca `room:resume` ile kaydı sunar. Oda yoksa aynı kodla kayıttaki katın
başından kurulur (`GameRoom.restoreCheckpoint`: insanlar dönüşü bekleyen kahraman, botlar sürer); adıyla gelen oyuncu olağan dönüş yolundan
kahramanını alır. Kat içi ilerleme gider; seviye, tılsım, silah, envanter, altın kalır. İmza anahtarı `DM_CHECKPOINT_SECRET` (Render'da tanımlı
değilse süreç başına rastgele: kurulan sefer liderliğe sayılmaz). Sürüm `CHECKPOINT_VERSION`, en çok 3 sa. Denetim `check:resume`.

**Seferine dön** (`[rejoin]`, 10 Ara 2026; sahibi: "oyuna tekrar bağlanma seçeneği de ekleyelim"): sürmekte olan sefer cihazda
(`src/lib/active-run.ts`, `dungeon-mates-active-run-v1`: oda, ad, kat, sınıf, mod, son görülme, son kat başı kaydı; sekme bileti
`dungeon-mates-run-tab`). Aynı sekmenin yenilemesi ve aynı odanın adresi sormadan döner; landing oyna panelinde "Yarım Kalan Seferin" kartı
(Seferine Dön → `/game?resume=1`, Bırak), başka bir girişte (Tek Oyna, Oda Kur, davet) önce seçtirir (`ResumeRunPrompt`). Dönüş `resumeRun`:
kayıt varsa `room:resume` (oda gittiyse katın başından kurulur), yoksa adıyla katılma; tutmazsa yeni oda kurulmaz, "Bu sefer artık sürmüyor".
Pencere: kahraman sunucuda `RECONNECT_WINDOW_MS` (180 sn, `shared/constants.ts`) bekler, kayıtla 3 sa. Biten sefer, "Seferden Çık", "Baştan
Başla" ve "Tekrar Oyna" kaydı siler. Kopma penceresinde "Şimdi Bağlan". Dönüşte perde kartı yeniden çıkmaz (`lib/act-films.ts` → `actShownInRoom`: oda kodu başına gösterilen son perde yerelde tutulur; 10 Ara 2026, sahibi: "kalanları da hallet").

**Sunucudan düşmeme** (`[stable]`, 10 Ara 2026; sahibi: "sunucudan falan da düşmeyelim lütfen bunlar önemli"): tick hatası süreci düşürmez
(`GameRoom.safeTick`: kaydedip geçer; üst üste `TICK_ERROR_LIMIT` (~3 sn) hata veren oda `recoverRoom` ile kapanır, oyuncular
`server:restarting {reason:'recover'}` "Zindan Toparlanıyor" görür ve kat başı kaydıyla aynı kodla yeniden kurulur); `uncaughtException` /
`unhandledRejection` günlüğe yazılır, süreç sürer. İstemci seferde deneme dizisi tükenince 3 sn sonra yenisini başlatır (seferde değilken 10
denemede durur); seferde 4 dk'da bir `/health` dürtmesi (barındırma boşta sanıp uyutmasın).

**Socket yükü güvenilmez** (`[guard]`, 11 Ara 2026, güvenlik denetimi; `[stable]`'ın devamı): `server/index.ts`'teki her işleyici
`guard(...)` ile sarılı (hata günlüğe, süreç ve oda sürer), yük `asRecord` ile okunur (`null` yük yapı bozmada patlamaz). `player:input`
`GameRoom.handleInput` → `sanitizeInput` ile süzülür: eksen sonlu sayı değilse 0, [-1, 1]'e kırpılır, bayraklar yalnız `true` (eskiden
sayı olmayan `dx` NaN konum üretip her tick'i düşürüyor, oda `recoverRoom` ile bütün takımı atıyordu). Sohbet genel sınırın üstüne soket
başına jeton kovası (5 mesaj, sonra saniyede bir). İmzasız kat başı kaydında `__proto__` ve yöntem adları kahramana yazılmaz. Denetim `check:guard`.

**Davet bağlantısı** `/game?room=KOD` (isim yok) → `JoinPrompt` isim sorar. Oyuncu adı
`src/lib/player-name.ts`'te saklanır; solo, "Tekrar Oyna" ve landing formu oradan okur. Landing formundan giren sekme
oturum bileti taşır (`joinGameUrl` → `hasRoomEntry`): aynı adres isim sormadan katılır (`.claude/rules/landing.md` → Adresler).

**Bot yoldaşlar** (`shared/bots.ts`, `server/BotController.ts`): oda sahibi lobide ya da sınıf
seçiminde en çok `MAX_BOTS` (3) bot ekler/çıkarır (`room:add_bot` / `room:remove_bot`); "Tek Oyna"
`?bots=n` ile botlu başlar ve o zaman oda co-op kurallarıyla oynar. Bot gerçek bir `Player`'dır
(`PlayerState.isBot`, kimlik `bot_…`), her tick'te istemcinin göndereceği girdiyi üretir; hile yok,
aynı bekleme süresi/mana/çarpışma. Botlar insanların açmadığı odaya girmez, merdiveni kendi
başına kullanmaz, insan kalmayınca oda kapanır, kilitli dövüş odasından kaçarak çıkmaz. İnsanın açmadığı odanın kapı sırasından içeri adım atmaz; itme ya da ayrışma onu içeri atarsa
kapıdan geri çıkar (`blockedRoomAt` derinlik kuralı, `leaveClosedRoom`). Boss hücum şeridinden (Selvira, Kael, Karanmir)
yana çekilir. Yerdeki tehlikeden çıkışın
kendi tepki saati var (`groundId`; eskiden her tick sıfırlanıyor, bot ayağındaki çemberden hiç çıkmıyordu), duvar/köşede
yanlara dener, bir vuruşun dışında beklerken ayağındaki şekil önce gelir. Ustalık dalı `BOT_TALENT_BRANCH`
(dengeli hasar dağılımı için: Savaşçı Komutan, Büyücü Buz, Okçu İzci, Simyacı Damıtıcı). **Ganimet**: takımda altın paylaşıldığı
için (`CoopDirector.onLootPicked`) bot yerdeki altını `lootGoldAgeTicks` (1,5 sn) sonra, çevresinde tehdit yokken toplar
(`lootSeekRadius` 7 karo, insandan en çok `lootLeaderRadius` 10 karo; eskiden 7 sn bekliyor, insan yürüyüp gidince yığınlar yerde
kalıyordu); iksiri yalnız ihtiyacı varsa, aynı ölçüde muhtaç ve yakındaki insana `lootPotionYieldTicks` (7 sn) öncelik tanıyarak alır. Sayılar `BOT_TUNING`'de. İstemci:
`game/BotControls.tsx` (+ `BotChip`). Değişiklikten sonra `npm run check:bots`
(`BOT_RUNS=n` denge koşusu sayısı, `BOT_DEBUG=1` takılan koşunun dökümü). Koşular birbirinden
bağımsız: her tohumda modül sayaçları (`resetMonsterIds`, `resetProjectileIds`, `resetZoneIds`,
`resetLootIds`) ve `resetBotScratch` sıfırlanır; botların eşitlik bozması harita sırasına göre.

**Takım sistemleri** (2+ oyuncu, botlar sayılır; tek kişide `GameState.coop` hiç gönderilmez): veri ve sayılar
`shared/coop.ts`, kurallar `server/CoopDirector.ts` (GameRoom'da yalnız `[coop]` etiketli kancalar).

- **Uyumlar**: zemin alanından geçen mermi (Kor/Buz/Zehir Mermisi, Sisli Nişan), Şifa Dalgası arındırır (Arınma), iki yönden
  isabet (Çapraz Ateş), başkasının sersemlettiği canavara isabet (Fırsat Vuruşu: +%35, canavar başına 2 sn; sersemleten
  `Monster.stunBy`, `applyStun(ticks, by)` — yeni sersemletme kaynağı kimliğini verir; boss sersemlemez), iki oyuncunun yeteneği yakın anda (Ortak Hamle — sınıf çiftinin adı `JOINT_MOVES`),
  ikili canlandırma (Omuz Omuza); duyuru `coop.fx` (`seq`).
- **İşaret ve söz**: tek istemci olayı `coop:action`
  (`ping` · `emote` · `roll` · `vote` · `give`), sunucuda jeton kovası; G'ye dokun / orta tık bağlamsal işaret, G'yi
  tut çark (`coop/PingWheel.tsx`), dokunmatikte üst sağ düğme, haritaya tık "Buraya".
- **Son nefes**: düşen oyuncu
  kanar (`DOWN_TUNING`, zorluğa göre: Kolay 30 sn · Normal 20 · Zor 15 · Kâbus 12; aynı katta her düşüş
  süreyi kısaltır, `bleedTicksFor`, taban 6-16 sn), kanal sürerken sayaç durur; sürünür ve işaret koyar,
  iki kişi daha hızlı kaldırır (`REVIVE_TUNING`, `CoopDirector.updateRevives`). **Kaldırma tuşu** (`[revive-key]`, 10 Ara 2026; sahibi:
  "ölene kaldırma mekaniği daha tutarlı ve kolay olsun h tuşu olsun ama kullanıcıya anlatsın belli olsun"): ayrı eylem `revive`, iki
  düzende de H (atanabilir; R de çalışır, ikisi aynı `interactHeld` kanalını tutar). Erim 1,8 → 2,6 karo (takım ayrışması 2,0 karoda
  kaldıranı halkanın dışına itiyordu), bırakılan kanal dolduğu hızın dörtte biriyle söner (`decayPerTick` 0,25: takla atıp dönen kaldığı
  yerden sürer); kanal 1,5 sn (`channelTicks`). Erimdeki ayaktaki oyuncu yerdekinin altında "H · Basılı Tut · Kaldır" istemini görür
  (`GameRenderer.renderDownedMarker`, kanal sürerken "Kaldırılıyor…"; dokunmatikte ✚ — etkileşim düğmesi zaten çıkar); arkadaş düşünce
  duyuru "X düştü · yanına git, H basılı tut"; yerdeki oyuncunun kartı ve duraklatma menüsü (Hareket → "Arkadaşı Kaldır") aynı tuşu yazar. Süre biterse **ruh** olur
  (`PlayerState.ghost`, `downTicks`): kaldırılamaz, yavaş süzülür; savaş odası temizlenince ya da 6 sn
  sakinlikte (8 karoda canavar yok) %30 canla en yakın canlı oyuncunun yanına döner (`GHOST_TUNING`,
  kat başına dönüş hakkı: Kolay sınırsız · Normal 4 · Zor 2 · Kâbus 1), Diriliş Totemi de kaldırır;
  sonraki katta herkes %50 canla döner; kalan hak `CoopState.ghostReturns` ile istemciye gider (ruh kartı gerçek kuralı yazar:
  kaldırılamaz, oda temizlenince / sakinlikte ya da sonraki katta / Diriliş Totemi'yle döner). Yenilgi: hiçbir insan ayakta değilse ve (canlı biri yoksa ya da
  ne kanayan insan ne dönüş hakkı kaldıysa) — `GameRoom.checkGameEnd`. Önce Diriliş Totemi, sonra **Son Direniş**
  (`LAST_STAND_TUNING`: 7 sn, kat başına 1; `CoopDirector.holdLastStand` / `clearLastStand`): kanayan bir insan varken yenilgi
  pencere boyunca bekler, yerdekiler kanar ve sürünür, botlar kaldırır, yerde kanayan insan da yanındaki yerdekini R'yi tutarak
  yarı hızla kaldırabilir (`downedReviveMult`); biri kalkarsa sefer sürer, kimse kalkmazsa ya da kanayan kalmazsa yenilgi. Kalan
  saniye `CoopState.lastStand`; HUD'da yere düşme kartının üstünde kırmızı çip "Son Direniş · N sn · Birbirinizi Kaldırın"
  (telefonda kartın tek satırına katlanır: "Son Direniş · N sn · yanındakini … kaldır"). Dokunmatikte etkileşim düğmesi yerdeki arkadaşın yanında
  da çıkar (tutmak kanaldır). Sunucu tutulan R'yi (`interactHeld`) her girdide günceller (eskiden yalnız ilk girdide
  kopyalanıyor, insanın basılı tutması kanala ulaşmıyordu). Denetim `check:revive`. Botlar kaldırmaya devam eder;
  solo kuralları değişmedi (bekleme süreli yeniden doğuş). Görünüm (`GameRenderer.renderDownedMarker` / `renderGhost`,
  `heroTransitions`): kanayan kahramanın başının üstünde herkesin gördüğü geri sayım halkası + saniye (kanal sürerken
  amber, son %30'da kırmızı nabız); ruh yarı saydam, soğuk tonlu, süzülüp salınan, arkasında yumuşak hale, yerde
  soluk gölge; ruha dönüşte mavi motlar, dönüşte mavi ışık sütunu.
- **Takım Hedefi** kat başına; tamamlanınca ödül
  oylanır (`TEAM_REWARD_INFO`). Aynı anlama gelen kat hedefiyle birlikte çıkmaz (`GOAL_OVERLAP` →
  `objectivesBlockedBy`: "Kimse Düşmesin" varken kat hedefi "Kırılmayan Zincir" olmaz; `FloorDirector.rollObjective`
  aynı zarla sıradakine kayar, tohumlu modlar tohumlu kalır).
- **Takım ayrışması** (`server/PlayerSpacing.ts`, sayılar `PLAYER_SPACING`, GameRoom'da `[spacing]` kancası): ayaktaki
  kahramanlar `minDist` (2,0 karo; 1,6'da dört kişi etiketleri ve çubuklarıyla tek yumak okunuyordu) altında yumuşakça itilir (tick başına ≤`maxPush`, bot insana
  yol verir, duvar/lav/kilitli kapıya girmez; takla, ruh, `away` hariç); bir eksende duvara çarpan itme serbest eksene geçer
  (`slide`: koridorda ard arda dizilirler); dikey mesafe `vertical` (0,8) oranında sayılır (dikine çift ~2,5 karoda ayrışır); yerde kanayanlar yalnız birbirinden ayrışır (`downedDist`, kaldıran üstünde
  durabilir); botlar insandan biraz daha açık durur (`BOT_SPACING*`: 2,2 · dövüşte 1,9 · insana dövüşte 2,2). Bot insanın `BOT_TUNING.followNear` (2,2)
  yakınında durur: `minDist`'in altında kalırsa durduğu yerden insanı iter, bekleyen insan kayar.
  Kamera 3-4 kişilik dövüşte daha geniş açar ve arkadaş etiketlerini sadeleştirir: `.claude/rules/rendering.md` → Kamera.
- **Takım kararları** (`CoopDock`: ödül oyu, silah zarı) oyun alanında değil sol sütunda parti çerçevelerinin altında
  (dik telefonda başlığın altında), telefonda tek satır; dövüşte çipe katlanır, çip açar; V oyu sırayla değiştirir.
  Bekleyen kart seçimi çipi (`BuildPickChip`) de aynı sütunda.
- **Ganimet**: altın paylaşılır, iki kişinin kullanabildiği silah İhtiyaç/Pas zarına girer, tek sahipliyse ona
  ayrılır; "Altın Ver". Silah kendiliğinden alındığı için (`LootDirector`) zar sürerken kimse, ayrılmışken yalnız sahibi
  alır (`mayTakeLoot`); zarı kazanan yürüyüp gelince kuşanır. Alınamayan silahın yanında karşılaştırma kartı nedenini yazar
  ("Zar Sürüyor · İhtiyaç ya da Pas Seç" / "X İçin Ayrıldı"). Oto toplama mıknatısı (`LOOT_MAGNET`) yalnız insanlarda; botlar
  eskisi gibi `wantsLoot` ile toplar. **Takım odaları** (İkiz Mühür, Eş Kollar) temizlenen sıradan odanın üstüne kurulur, merdiveni
  kilitlemez; botlar diğer taşa/kola geçer (`CoopDirector.botDuty`). Sefer sonu ödülleri `RunSummary.coop`
  (`computeTeamAwards`, sunucu sayaçları). İstemci `renderer/CoopFx.ts`, `components/game/coop/` (şerit, çark,
  özet), ses `SoundManager.syncCoop`. Değişiklikten sonra `npm run check:coopsys`.

**Düelloda botlar** (`[duel]`, 10 Ara 2026, sahibi: "düello modu falan da çok keyifli olmalı beraber oynayarak eğlenebilmeliyiz"):
`BotWorld` düelloda `foe` (rakip kahramanların vekilleri, uzaklık sınırı yok), `sameSide` (lider ve müttefik yalnız kendi takımından)
ve `safeRing` (halka dışındaysa merkeze yürür, lavdan kaçış gibi) alır. Boş yerleri `DuelDirector.onRunStart` doldurur. Ölçüm `check:duel`, `check:duelsim`.

**Oda akışı sağlamlığı** (`[ready-phase]`, `[rekey]`, `[rejoin-race]`, `[unique-name]`, 24 Ara 2026, sahibi: "beraber oynama mekanikleri …
kusursuz olmalı"): `player:ready` yalnız sınıf seçiminde işlenir (sefer ortasında gelen paket seferi 1. kattan yeniden başlatıyordu); hazır
olmayan oyuncu odadan çıkınca kalanlar hazırsa sefer başlar (`startIfAllReady`). Yeniden bağlanan oyuncunun kimliğe bağlı kayıtları yeni
sokete taşınır (hazır durumu, dükkân sınırı, `CoopDirector.rekeyPlayer`: sefer sayaçları ve bekleme süreleri) ve dükkândaysa tezgâh ona yeniden
gönderilir. Yeni soket eskisinin koptuğu fark edilmeden gelirse aynı adlı, soketi bağlı olmayan kahraman önce kopmuş sayılır. Aynı adla giren
ikinci oyuncu sıra numarası alır ("Ada 2"; dönüş adla eşleşir). Dükkân yalnız oradakileri bekler; kopmuş kahraman yenilgi sınamasında "ayakta"
sayılmaz; oda kapanırken dükkân sayacı temizlenir. Denetim `check:lobby`, canlı `check:live`.

**Merdiven Çağrısı** (`[stairs-gather]`, 24 Ara 2026, sahibi: "beraber oynama mekanikleri"): birden çok insan varken merdivene basan takımı
anında alt kata sürüklemiyor (arkadaşı ganimet toplarken ya da tezgâhtayken kat değişiyordu). Ayaktaki insanların hepsi merdivenin
`STAIRS_GATHER.radius` (4,5 karo) yakınındaysa hemen inilir; değilse 6 sn'lik geri sayım başlar, sol sütunda herkes görür
("Kaan merdivende · 6 sn sonra iniliyor"), süre dolunca ya da takım toplanınca inilir; çağıran 7 karodan uzaklaşırsa çağrı düşer.
Yerdeki, ruh ve uzaktaki (away) oyuncu beklenmez; tek insan + botlarda bekleme yok. Kural `CoopDirector.requestDescend/tickDescend`,
durum `CoopState.descend` (yeni socket olayı yok), denetim `check:coopsys` → "Merdiven Çağrısı".

