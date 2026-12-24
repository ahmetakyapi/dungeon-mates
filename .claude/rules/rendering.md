---
paths:
  - "src/game/renderer/**"
  - "src/hooks/useGameLoop.ts"
  - "public/art/**"
  - "scripts/hero-sheet*"
  - "scripts/monster-sheet*"
  - "scripts/perf-bench.mjs"
  - "scripts/defringe-tokens.py"
---

# Çizim: tuval, kamera, kahraman ve canavar görselleri

Genel kurallar (bellek ayırma yok, tek rAF, sabit havuzlar) kök `CLAUDE.md` → Kesin Kurallar;
efekt ya da görsel ekleme adımları `render-canvas` skill'i.

## Tuval ve kalite

Canvas mantıksal çözünürlüğü kısa kenarda masaüstü 270, telefon 240, uzun kenar en çok 640
(`fitLogicalFrame`, `GameRenderer.ts`); taban yakınlık masaüstü 1.12, telefon dikey 1.1, yatay 1.06
(yatay telefonda dokunma düğmeleri %80 boyda; kamera `setControlInsets` ile kahramanı biraz yukarıda tutar,
takım sığdırmasını düğmesiz alana göre yapar).

**Kalite ve kare bütçesi** (`renderer/Quality.ts`): kötü pencere = karelerin %20'si bütçenin 1,25 katından geç; iki kötü
pencerede, çok kötü (1,7×) tek pencerede bir kademe iner (telefonda dövüş başında kademe ~1 sn'de düşer); geri çıkış histerezisli — inişten
sonraki ilk pencerenin betik maliyeti "kalabalık tabanı" olur, yük onun %62'sinin altına düşünce (dövüş bitti) sakin sayılır;
başarısız deneme 45 sn sonra unutulur (kademe oturum boyu kilitlenmez). Sis yalnız bir kahraman karo değiştirince, görüş ya da
karolar değişince yeniden dökülür. Sis sıradan canavarların, mermilerin ve ganimetin üstüne, kahramanların ve onlara bağlı efektlerin (vuruş izleri, tılsım ve ikinci yetenek işaretleri) altına çizilir; görünmeyen arkadaş çizilmez (`[fog-heroes]`, 10 Ara 2026: yumuşak sis bir karo taşıdığı için tek karo duvarın ardında keşfedilmemiş oda olan yerde kahraman yarıya kadar karanlığa gömülüyordu; ince ekran katmanı zaten böyleydi); yumuşak sis tamponu pencere/sis değişmedikçe yeniden bulanıklaştırılmaz; lav ışığı karo
seti başına çeyrek çözünürlüklü dünya katmanına pişer (tek kopya); meşale havuzları görüş dışında çizilmez. Kare
kopyalanmaz: offscreen tuval görünür tuvalin altına sayfaya konur ve CSS ile gerilir (`attachFrameLayer`; her kademede
süzülmüş `image-rendering: auto` ve `imageSmoothingEnabled` açık — 7 Ara 2026'ya dek 1×'te `pixelated` idi, düşük kademede
duvar ve zemin kare kare görünüyordu), görünür tuval saydamdır ve yalnız yazıları ve kahraman üst geçişini taşır (her karede `clearRect`). Bloom yalnız yüksek kademede (orta kademede kare başına geri okuma ~6 ms'ti). Işık haritası
`renderScale < 2`'de yarım çözünürlükte; 3× ve üstünde tek büyütmeyle kare boyunda `lightFull`'a kopyalanır, multiply ve
soft-light ölçeksiz kopyalar (`blitLightFull`). Düşük kademede telefonun görünür tuvali en çok 1,5 dpr, dokunma katmanı
(`TouchControls.resizeOverlay`) en çok 2 dpr. `useGameLoop` başlatması `await`lerden sonra `disposed` bakar: temizlik
yarışında ikinci renderer ve tam ekran 3× dokunma tuvali DOM'da kalıyordu (telefonda kare başına ~300 ms/sn).
**Kararma yok** (`[no-blackout]`, 10 Ara 2026, sahibi: "Windows'ta hasar yiyince, vururken, sandık açarken bir anda kararma"): kademe
yöneticisi kare çizildikten sonra karar verir; kademe değişimi kare tuvalini yeniden boyutlar, boyutlanan tuval silinir ve sayfa o kareyi
boş (siyah) gösteriyordu — tam yükün sıçradığı anda (vuruş, patlama, sandık). Yeni kademe `pendingTier` olarak bekler, bir sonraki
çizilen karenin başında, çizimden önce uygulanır. Kare tuvalinin boyutu yalnız çizimden önce değişir (`resizeCanvas` de karenin başında).
**En dip basamak** (`[low-floor]`, 10 Ara 2026, sahibi: "oyun düşük cihazlarda da akıcı olsun"): yoğun ekranlı telefonda düşük
kademe kareyi 2× çiziyordu (`[crisp-phone]`); en düşük kademede de iki kötü (ya da bir çok kötü) pencere gelirse yönetici
`lowFloor` açar ve kare 1×e iner (piksel dörtte bir; 6× yavaşlatılmış bench'te maliyetin çoğu betik değil boyama), kademe yükselişi
kadar sakin pencereden sonra geri döner; kilitli kademede yok. Uygulama da karenin başında, çizimden önce (`appliedLowFloor`).
**Ölçek değişimi yayılır** (`[rescale-spread]`, 10 Ara 2026, sahibi: "geçiş takılmasını da düzelt, kareleri yay"): kare ölçeği değişince
(kademe ya da en dip basamak) `GroundCache` bütün zemin parçalarını silip görünen ekranı tek karede (64 parçaya dek) yeniden pişiriyordu;
6× yavaşlatılmış Android'de geçiş karesi 250-745 ms. Artık eski parçalar aynı dünya kutusuna gerilerek çizilmeye devam eder, karede bir
parça yeni ölçekte pişer (`REBAKES_PER_FRAME`); geçişten sonraki en uzun kare 43-130 ms (olağan p99 içinde). Ölçüm
`npm run bench -- --scenes f1 --devices android --throttle 6 --quality low --flip-floor` (basamağı 2 sn'de bir çevirir, her çevirmeden sonraki en uzun kareyi yazar).
Dünya yazıları iki geçişte çizilir (`[font-pass]`: önce etiket plakaları, sonra sayı ve sözler; etiket yazısı da tek referans
boyda dönüşümle), yazı tipi karede birkaç kez değişir. Denetim `check:camera` → "[low-floor]".
Ölçüm:
`npm run build:bench` + `npm run bench` (`?perf=1` → `window.__dmPerf` bölüm süreleri). Kademeyi sabitlemek (geliştirmede ya da
`?perf=1` ile): konsolda `window.__dmRenderer.lockQuality('low' | 'medium' | 'high')`, otomatiğe dönüş `lockQuality(null)`
(oyuncu tarafı: duraklatma menüsündeki kalite seçimi aynı kilidi kullanır). Sefer başlayınca renderer yeniden kurulduğu
için bench kademeyi URL'den de sabitler (`?perf=1&quality=high`) ve ısınmadan sonra yeniden kilitler; bench "Sonra Seç" ile
kart şeridini kapatır (eskiden tek kişide açık şerit dünyayı durduruyordu; artık yalnız elle açılan şerit durdurur). Kamera yakınlığı ve kademe inişi tarayıcısız
denetlenir: `npm run check:camera`.
**Kare çöpü** (`[perf]`, 7 Ara 2026, `bench --profile` ile ölçüldü): boss sahnesinde ~19 MB/sn ayırmanın en büyük payı
`SpriteRenderer.drawTile`'ın her karo için her karede kurduğu dize önbellek anahtarıydı (~5 MB/sn); anahtar artık sayı
(`TILE_TYPE_INDEX` × alanlar; kat teması ve doku sürümü önbelleği temizler, anahtara girmez). Kare başına dolaşılan
Map'ler `for (const [id, v] of map)` yerine `keys()` + `get` ile (giriş dizisi yok: `detectHpChanges`, `Interp.sweep`, `ClassFx`,
`cues`, `tickFlashTimers`). Kalan ayırmanın çoğu tuval çağrılarına giden kesirli sayıların kutulanması ve React HUD'u: genç
nesil, ucuz. Boss masaüstü 19 → 13 MB/sn.
**Zorunlu yerleşim** (`[perf-layout]`, `[perf-trim]`, 10 Ara 2026, `bench --profile`): `resizeCanvas` her karede `clientWidth`
okuyup React HUD commit'inden sonra eşzamanlı yerleşim zorluyordu (boss sahnesinde ~63 ms/sn, en büyük betik payı); kap artık
`ResizeObserver` ile izlenir, boyut yalnız o ya da kademe değişince okunur (`applyFineShift` de önbellekli boyutu kullanır).
`InputManager.pointerFx/Fy` ve nişan açısı her karede `getBoundingClientRect` yapıyordu (kalabalıkta ~32 ms/sn); kutu en çok
`RECT_TTL_MS` (500) bir okunur. Kahraman pişirmesinin kırpması (`HeroSprites.trim`) bütün kareyi geri okuyordu (`getImageData`
~50 ms/sn); kutu iki tam yarılamayla 1/4 kopyada bulunur, bir hücre payla. Ölçüm sonrası üçü de profilden düştü.
**Kuşatma kalabalığı** (`[perf]`, 10 Ara 2026, bench `horde` dalga 17 yatay telefon): `lightRoomAt` sis yeniden dökülürken her
kahraman için ayrı dolgu yapıyordu; aynı dökümde zaten dolgulanmış karodan başlayan kahraman yeniden dolgulamaz (`roomFillRecast`),
kendi süresi ~%6 → ~1,7 ms/sn. `WorldText` sayıları (hasar, kritik, vuruş, söz) tür başına tek referans boyda (`REF_PX` 48)
dönüşümle ölçekleyerek çizer: font ayarlayıcısı her boy için dizeyi yeniden ayrıştırıyordu. Render p99 32 → ~20 ms.
**Her cihazda akıcılık** (`[slow-device]`, `[bake-pool]`, `[bake-lean]`, `[lean-hud]`, `[font-ref]`, 10 Ara 2026, sahibi: "performans
iyileştirmelerini hala yapmamız lazım cihaz her cihazda çalışabilir ve kusursuz takılmadan olmalı"):
kademe yöneticisi 250 ms'den uzun kareyi takılma sayıp atıyordu; 3-8 fps cihazda her kare atılınca pencere hiç kapanmıyor, kademe ve
en dip basamak hiç inmiyordu. Arka arkaya üç uzun kare cihazın kare hızıdır (`HITCH_RUN`; altıda yavaş telefon saniyeler sonra, dövüşün ortasında uyum sağlıyordu), az kareli pencere 2 sn'de kapanır
(`SLOW_WINDOW_MS`; `check:camera` → "[slow-device]", tek tük takılma yine indirmez). Kahraman pişirmesinin geçici tuvalleri boy başına
ayrı (`HeroSprites.scratch`, 4 boy, vitrin boyu tek): oyun iki yoğunlukta (kare + ekran yoğunluğundaki kahraman geçişi, HUD portreleri)
pişirirken tek tuval her pişirmede yeniden boyutlanıyor, ilk çizimde belleğini yeniden ayırıyordu (bench'te tek 336 px kopya ~25 ms).
Düşük kademede (`setHeroWarmLean`) isteğe bağlı ön pişirmeler (koşu kovaları, seviye/diriliş/zafer) yapılmaz, boş zaman yoksa zorunlu ön
pişirme 1,5 yerine 5 sn'de bir, karede pişirme bütçesi 0 (yedek kare varsa o çizilir, gerçeği boşta pişer; bekleyen yedek de 200 ms yerine 1 sn'de bir zorlar, `warmTimeout`): dört kahramanın ~460 ön
pişirmesi yavaş telefonda dakikalarca 1,5 sn'de bir kare düşürüyordu. Yedek kare bulunamazsa başka yönün duruş karesi geçer; ön pişirme
önce dört yönün duruş karesini kuyruğa alır; bütçe karar anı `>=` (bütçe 0'da kaba saatli tarayıcıda `now === deadline` pişiriyordu),
eski bütçe 2 sn sonra geçersiz (`STALE_FRAME_MS`). Düşük kademeden başlayan cihaz bu kipleri kurucuda alır (eskiden yalnız kademe
değişince). Düşük kademe `game/perfTier.ts`'e yazılır: React HUD durumu 10 Hz
alır (`LEAN_HUD_MS`; tuval ve ses her tick'i `stateFeed`'den okur, ses yönetmeni artık React commit'ini değil `stateFeed.onPublish`'i
dinler), köşe haritası 10 Hz çizilir, statik katmanı yeni görülen zemin için en çok 400 ms'de bir yenilenir (`LEAN_LAYER_MS`); kağıt, ızgara ve
statik katman tek taban tuvalinde birleşir (`MinimapModel.composeBase`, yalnız köken/ölçek/katman değişince yeniden), görüş yıkaması her
çizimde kırpılmış kaynakla üstüne gelir. `WorldText`
genişliği çizim yazı tipinde (`REF_PX`) ölçer, zincir sayısı ("x3") aynı yazı tipiyle ölçeklenir: yeni ya da birleşen sayı başına yazı
tipi değişmez (bağlı tuvalde `ctx.font` ataması kirli HUD stilini yeniden hesaplatıyordu; boss sahnesinde `setFont` ~60 ms/sn).
Bench: `--scenes f1,f5,f10` (1. ve 5. kat kalabalık oda, 10. kat Karanmir yarı canda), `--devices android` (360×740, dpr 2), `--bots N`;
satırda kare arası p50/p95/p99 ve 33 ms'yi aşan kare yüzdesi. Bu makinede (başsız, yazılım bileştirme, paylaşılan çekirdekler) ana iş
parçacığının yarısı `Commit`: mutlak fps telefonu temsil etmez, aynı yük penceresinde sıra sıra A/B karşılaştırılır (`--root` ile eski kopya).
Bench adresi: `[clean-urls]` eski `name`i silerken `perf`/`quality`/`bots`'u da siliyordu, bench oyuna giremiyordu; artık yalnız `name` gider.

## Akıcılık (konum, kamera, yürüyüş)

Oyuncu "hareket ederken kasıyor" dedi; ölçülen nedenler ve çözümleri:

- **Ara değerleme** (`[smooth]`, `renderer/Interp.ts`): eskiden her kare son sunucu konumuna üstel yaklaşılıyordu; hedef
  50 ms sabit durduğu için kahraman her tick'te hızlanıp yavaşlıyordu (çizilen hız ±%80 dalgalanıyordu). Şimdi kahraman,
  canavar, mermi ve ruh konumları sunucu saatiyle (`tick × TICK_MS`) iz başına 8 örnekte tutulur; çizim saati bir tick +
  ölçülen varış titremesi (+6 ms) geriden akar (yerelde ~60-90 ms, en çok 160), iki örnek arası doğrusal. 3 karodan uzun
  tek-tick sıçrama ışınlanmadır (kaydırmaz); saat hedefi aşarsa en yeni örnekte durur (duvara taşmaz). Varış zamanı
  socket dinleyicisinde damgalanır (`game/stateFeed.ts`): döngü durumu React commit'ini beklemeden okur. Hitstop saati
  durdurur, sonra en çok %20 hızla yetişir. `renderPlayers` birkaç geçişte çalışır; örnekleme her geçişte aynı sonucu verir.
- **Alt piksel kaydırma**: `camera.scrollX/Y` tam sayı kalır (bütün çizim kodu onunla), yuvarlanan kesir cihaz pikseline
  oturtulup (`setPixelQuantum(renderScale × zoom)`, `subX/subY`) sahnenin tamamı ona göre kaydırılır (kare, üst geçiş,
  `WorldText` aynı kaymayı alır). Eskiden dünya masaüstünde 3-4 ekran pikseli adımlarla kayıyordu. Hareketli gövdeler
  (`bodyX/bodyY`: kahraman, canavar, mermi, ruh, takla hayaleti) gerçek konumlarında, cihaz pikseline oturtulmuş çizilir —
  `Math.floor` kahramanı dünya pikseli ızgarasına koyup kameraya göre titretiyordu.
- **Yürüyüş** (`[walk]`): adım karesi kat edilen yoldan (`WALK_STRIDE` 0,29 karo/kare; ayak kaymaz, koşunca hızlanır),
  yürüme/durma çizilen hızdan histerezisle (`WALK_START/STOP_SPEED`; duvara yaslanınca yerinde yürümez). Yön çizilen yolla
  birlikte döner (`Interp` örneğinin yönü); saldırı, büyü ve taklada sunucunun şimdiki yönü.
- **Geçiş** (`[blend]`): saldırı, büyü, takla ve irkilmeden çıkarken son kare `BLEND_MS` (120) boyunca yeni pozun üstünde
  söner (kol ve silah yerine oturur, sıçramaz).
- **Yakınlık**: kritik sönümlü yay (`zoomVel`, aynı ~3/hız sn oturma): dövüşe girip çıkarken ve arenada sarsılmaz.
- **Sis**: karo başına yumuşar (`fogA`): yeni görülen yer `FOG_REVEAL_MS` 160'ta açılır, geride kalan `FOG_COVER_MS` 380'de
  kararır; yeni katta her şey kapalıdan başlar.
- **Kare hızından bağımsızlık** (`[fps]`): 30/60/144/240 Hz aynı görünür. Kare başına yayıcılar (mermi izi, boss aurası) sabit
  60 Hz saatte (`emitClock`), `animFrame % N` yayıcıları yalnız adımın ilk karesinde (`animStep`; eskiden 240 Hz'de 4 kat parçacık);
  kare başına sönümler `Math.pow(k, dt*60)`. 7 Ara 2026 taraması: parçacık sürtünmesi (`ParticleSystem.update`) her karede ham
  uygulanıyordu — 240 Hz'de kıvılcım ~4 px, 60 Hz'de ~16 px gidiyordu; artık `pow(friction, dt*60)` (`check:camera` →
  "Parçacıklar kare hızından bağımsız"). Saat paylaşılır: `GameRenderer.emit60` her karede bir kez çözülür; şişe izi, kor/asit
  alanı (`ClassFx`), takla tozu, Kalkan pırıltısı, Buz Fırtınası, hız izi ona bağlı (`animFrame % N` 60 Hz'deki yoğunluğu korur).
  Vuruş donması titremesi ve ölüm çöküşü sarsıntısı `shiver()` (60 Hz adımlı gürültü; kare başına `Math.random` 240 Hz'de vızıldıyordu).
  Dokunmatik joystick yumuşatması `1 - (1-JOYSTICK_EASE)^(dt*60)`. Masaüstü düşük kademe 60 fps'e sınırlı (30'du), telefon düşük 30. Sınırsız kademe
  yöneticide en çok 120 fps'e göre ölçülür (`HIGH_REFRESH_TARGET`; 240 Hz ekranda 4 ms'ye göre ölçülen PC düşük kademeye, 30 fps'e iniyordu).
  Masaüstü 8 çekirdekten azsa orta kademeden başlar.
- **Saat ve geç paket** (`Interp.ts`): çizim saati hedefe üstel değil, kare süresiyle orantılı yaklaşır (`CLOCK_GAIN` 2,
  kayma sınırı `CLOCK_WARP` %3, uzaktaysa %12; eski sınırsız düzeltme her tick'te hızı oynatıyordu); gecikme payı titremeyle
  hızlı büyür (τ 120 ms), yavaş küçülür (τ 1,5 sn). Saat en yeni örneği geçerse son hızla en çok `EXTRAP_MS` (30) ileri taşır
  (geç paket donma gibi görünmesin). Mermi, çizim saati doğduğu tick'e varmadan çizilmez (`born`; ileride belirip geri kaymaz).
  `render` rAF zaman damgasını alır (`rafTime`), `performance.now()` değil: kareler arası süre vsync'e oturur.
- **İnce kaydırma** (`[smooth-css]`): orta kademede `renderScale` 1 olunca kare pikseli ~3,4 CSS pikseli; kamera tam kare
  pikseliyle kaydığı için kahraman kayarken zemin basamak basamak gidiyordu (ölçülen ana takılma). Kalan kesir
  (`camera.fineX/fineY`) çeyrek CSS pikseline yuvarlanıp kare ve üst katman tuvallerine `translate3d` olarak verilir
  (`applyFineShift`, dize önbelleği `FINE_SHIFT_CACHE`: karede bellek ayırmaz).
- **Yerel tahmin** (`[predict]`, `renderer/LocalPredict.ts`, `game/inputLog.ts`, `shared/movement.ts`): kendi kahramanımız artık
  ara değerlenmiş geçmişten (~100-170 ms geride) değil, tuşa basıldığı karede yürür. Her `player:input` sıra numarası taşır
  (`seq`), sunucu son uyguladığını `PlayerState.inputSeq` ile geri yazar. İstemci son sunucu konumundan başlayıp henüz
  uygulanmamış girdileri sunucuyla AYNI yürüyüş koduyla (`moveBody`: duvar, temas, köşe kaydırma) 8 ms adımlarla yeniden
  oynatır. Anlık görüntünün temsil ettiği istemci zamanı tick saatinden (`tick × TICK_MS + clock`; `clock`, "gönderme − ilk
  uygulayan tick" farkının üst zarfı, yavaşça batar). Hız birimi sunucunun hızından öğrenilir (yavaşlama, güçlendirme dahil).
  Yeni görüntüdeki model sıçraması kritik sönümlü yayla emilir (`OFF_W` 15/sn yürürken; dururken `OFF_W_STILL` 3/sn —
  sunucu tam tick yürüdüğü için duruş en çok bir tick (~0,2 karo) kısa kalabilir, hızlı yay her duruşta geri kaydırıyordu);
  2 karodan büyük fark ışınlanmadır — ama atılma boyunda (≤ `GLIDE_TILES` 5) olanı `[dash-glide]` ile `GLIDE_MS` 120'de
  yavaşlayarak kayar (Gölge Adımı tek karede 3,6 karo atlıyor, kamera arkadan yetişiyordu); arkadaşın ekranında da
  `Interp.TELEPORT_TILES` 4,4 (3'tü) — atılma iki örnek arasında kayar. **Takla** (`[predict]`, 7 Ara 2026) da tahmin edilir: girdi kaydı Q'yu taşır (`inputLog.dodge`),
  bekleme/mana yetiyorsa takla basıldığı karede başlar ve sunucunun eğrisiyle (`DODGE_SPEED_CURVE`, `shared/constants.ts`: öne
  yüklü 1,3 → 0,7, mesafe eski düz 3,5× ile aynı) aynı `moveBody` ile yürür; sunucu onaylayınca pencere onun tick'ine oturur,
  reddederse yay geri alır; poz ve kalkış tozu da aynı karede (`predict.dodging`). Takla sürerken düzeltme yayı yürüyüş hızında.
  Sunucu `state.sprinting`'i hiç yazmıyordu: tahmin koşuyu hızlı yürüyüş sanıp ileri fırlıyor, geri düzeltiyordu (koşu izi de hiç
  çizilmiyordu). Shift basılıyken saldırı artık koşuyu keser ve savurur (`Player` → `wantsSwing`; eskiden tuş yutuluyordu),
  savuruş tahmini koşarken de çalışır. **Vuruşla itilme ve donma** (`[predict-kb]`, 10 Ara 2026, sahibi: "bir engelle
  karşılaşınca takılıyor gibi sonra ışınlanıyor") da tahmin edilir: sunucu itme sürerken de yürütür, tahmin itmeyi
  (`PlayerState.knockbackVx/Vy`, `PLAYER_KNOCKBACK` sönümü, duvarda durur) yürüyüşün üstüne koyar, kalan donma tick'lerinde
  hiçbir şey kımıldamaz; eskiden tahmin durup itme 20 Hz sıçramalarla geliyordu. Kahramanın donması da kısaldı
  (`PLAYER_HITSTOP_TICKS` 1/2/3, 2/3/4'tü). `check:camera` itilen kahramanın düzeltmesini ölçer: 0,48 → 0,32 karo (kalanı
  vuruşun bir gidiş-dönüş geç öğrenilmesi). Benzetimde rastgele yürüyüşte duvar teması ile 8 ms alt adım sunucuyla aynı
  sonucu veriyor (sapmanın çoğu yön değişiminde, ≤ 0,4 karo). **Yakın dövüş atılması** (`[lunge-glide]`, 10 Ara 2026): savaşçı/haydut vuruşunun öne adımı (0,12 karo, Bitiriş ≤0,5) savuruş tick'inin görüntüsünde gelir (`lastAttackTime === tick`); bu sıçrama dururken yavaş yayla ~1 sn'de sürünerek geliyordu, artık atılma gibi `GLIDE_MS`'de kayar (`check:camera` → 83 ms). Atılmanın kendisi tahmin edilmez (hedef sunucuda seçilir). Sersemleme, Gölge Adımı kayması ve ruhta tahmin yok: son sunucu konumu
  hızıyla en çok 100 ms ileri taşınır. Kamera tahmini konumu aynı karede izler (bir kare gecikme kahramanı zemine göre
  oynatıyordu). Saldırı da tahmin edilir: bekleme dolmuşsa savuruş pozu, izi (zincir adımı tahminiyle) ve sesi
  basıldığı karede başlar (`swingReady`); sunucunun onayı `PREDICT_SWING_CONFIRM_MS` içinde gelirse baştan başlamaz. Hasar
  yine yalnız sunucuda. Ölçülen: tuştan harekete ~100-170 → ~20-45 ms; sabit yürüyüşte hız sapması %10 → %3.
  `swingReady` beklemeyi tahminin önde olduğu tick'le ölçer (`LocalPredict.ticksAhead()`); eski anlık görüntünün tick'iyle
  tahmin bekleme dolduğu halde çoğu basışta susuyordu. **İsabet tahmini** (`[hit-predict]`, 7 Ara 2026): yakın dövüş
  sınıfının (menzil < 2) tahmin edilen savuruşu `PRED_IMPACT_DELAY_MS` sonra sunucunun kendi isabet sınamasıyla
  (`MELEE_SPAWN_OFFSET`, `MELEE_SLASH_RADIUS`, `MONSTER_RADIUS_BASE`, `shared/constants.ts` — sunucu da bunları okur; ham
  konumlar, `PRED_IMPACT_MARGIN` kadar küçültülmüş) değen canavarları irkiltir, kıvılcım, vuruş sesi, donma ve sarsıntı
  verir (`landPredictedImpact`). Sunucunun vuruşu `PRED_IMPACT_CONFIRM_MS` içinde gelirse aynı vuruştur: irkilme baştan
  başlamaz, kıvılcım/ses yinelenmez (kritik yine parlar), sayı sunucudan. Mızrak dürtüşü, çift kesik ve menzilli silahlar
  tahmin edilmez. Hasar yine yalnız sunucuda. Ölçülen (yapay 100 ms gecikme): vuruş tepkisi ~200-260 → ~95 ms, yanlış
  tahmin 10'da ~1.
- **Dokunmatik saldırı** (`[touch-attack]`, 10 Ara 2026, sahibi: "mobilde saldırı düğmesinde gecikme var, biraz kasıyor"):
  eylem düğmesine basış dokunma olayının içinden gönderilir (`TouchControls.onPress` → `useGameLoop`; bir sonraki kareyi
  beklemiyordu ama yavaş telefon karesi ~33 ms ekliyordu); basılı saldırı ya da yetenek 45 ms'lik gönderme kısıtına takılmaz.
  Basılı tutma tekrarı sunucunun saldırı tamponunun içinde (`ATTACK_BUFFER_TICKS` × `TICK_MS` − 50 = 150 ms, ilk tekrar 220 ms;
  eski sabit 280 ms her sınıfın beklemesiyle çakışıp savuruşları atlatıyordu), tekrarda titreşim yok. Bekleme bitmeden
  basılan saldırı tahminde de tamponda bekler ve bekleme dolduğu karede tahmini savuruşu başlatır (eskiden bir gidiş-dönüş geç
  çiziliyordu); tahmin kendi onaylanmamış savuruşunu da sayar (`predSwingTick`, zincir adımı dahil). Ölçülen: dokunuştan
  pakete < 1 ms, basılı tutmada paketler 150 ms arayla.
- Ölçüm: tarayıcıda yürürken kahramanın dünya konumunun kare başına adımı, tuştan harekete süre ve kaydırma adımı;
  tarayıcısız `npm run check:camera` → "Varlık ara değerlemesi" ve "Yerel kahraman tahmini" (20 Hz sunucu benzetimi:
  basınca yürür, sıçramaz, dururken geri kaymaz).

## Kamera

**Kamera** (`renderer/Camera.ts`, merkez tabanlı: `cx/cy` ekran ortasındaki dünya noktası, yakınlık
merkez etrafında): hız öngörüsü + nişan eğilimi, 10×8 px ölü bölge (`[calm-camera]`: oyuncu "kamera çok hareket ediyor, başım dönüyor" dedi — öngörü en çok 1,1 karo / 0,16 sn, nişan eğilimi 0,35 karo, takip `FOLLOW_RATE` 5,5, yakınlık yayı yavaş ve dövüş bağlamı tehdit düşünce `CTX_HOLD` 2,2 sn tutulur, sarsıntı en çok 4,5 px ve kare hızından bağımsız (`[smooth-shake]`: 45 ms yumuşak giriş, iki sinüsün toplamı, gürültü değil; vuruş itmesi kritik sönümlü yay `PUNCH_W` 28 — eskiden tek karede sıçrıyordu); takım/boss çerçeve noktaları ara değerlenmiş konumdan), takım çerçevesi (`addFramePoint`:
15 karoya kadar normal taban, 30 karoya kadar `FRAME_RANGE_WIDE` — takım dağılınca yakınlık taban yakınlığın
%60'ına kadar yavaşça açılır, grup sığıyorsa ortası çerçevelenir, sığmıyorsa yerel kahraman önce; daha uzaktakine
kenar oku), bağlama göre yakınlık (keşif 1 × `setExploreMult` — masaüstü 1,08, yatay telefon 1,04, dik telefon 1 · dövüş 0.93/0.88 · boss 0.86; **takım dövüşü** `[camera-party]`: çerçevedeki
arkadaş sayısı × dağılım oranında `CTX_*_PARTY`'ye iner — 4 kişide masaüstü dövüş ~0.80, boss ~0.75, taban `ZOOM_MIN_PARTY`;
tek kişide değişmez; telefonda açılmanın ~yarısı, `PHONE_PARTY_STRENGTH` 0.55 → yatay ~0.86; ışık haritası en düşük yakınlıkta da görüşü kaplar, `LIGHT_MIN_ZOOM`), oda girişinde yumuşak geçiş
(`setRoom`), arena/boss çerçevesi (`setArena`, `setBossPoint(x, y, tepe)` — boss kutusunun ortası ve boyanmış
gövdenin tepesi; uzun boss başıyla birlikte takıma sığdırılır), harita kenarında sınırlı taşma,
sarsıntı bütçesi (`SHAKE_BUDGET`; azaltılmış harekette sarsıntı/itme/vuruş yok). Sahne vuruşu:
`renderer.cameraBeat(kind)` → `camera.beat('phase'|'slam'|'reveal'|'victory'|'wide')` (kısa yakınlaşma
zarfı; boss girişi `reveal`, faz `phase`, zafer `victory`). **Güvenli alan** (`[camera-safe]`): HUD üst sıranın üç sütununu
(sol, orta, sağ) `renderer/hudBand.ts`'e yazar (`useHudBand`), renderer bunları görünüm payına çevirir (`setHudColumns`);
kamera yerel kahramanı (baş + ad etiketi dahil) altında durduğu sütunun altında, dokunma düğmelerinin (`setControlInsets`) ve
masaüstü aksiyon çubuğunun (`setBottomBar`) üstünde tutar — takım çerçevesiyle çatışırsa yerel kahraman kazanır (hem hedefte
hem yumuşatılmış merkezde, harita kenarı kıskacından sonra). Kahramanın üstünde ad etiketi payı: `HERO_ABOVE` 1,9 karo (kahraman 0,74 ölçekte) +
`setTagPad` (etiket CSS'te sabit boyda, kısa telefonda dünyadan daha yükseğe uzanır; yatayda "Test Sv 5" takım çipinin altına giriyordu).
**Dokunma bölgesi** (`setTouchZone`, `TouchControls.publishArc` → `hudBand.touch`, kamera `update`'te kendisi okur): joystick'in
sağ kenarı/tepesi, yayın sol kenarı/tepesi. Varken sabit `setControlInsets`/`setVerticalBias` tahminlerinin yerine geçer:
kahraman (ve takım sığdırması) üst HUD ile kontroller arasındaki **serbest bandın** ortasına konur (`freeBand`); dikte
joystick-yay arası dar (`TOUCH_GAP_MIN`) olduğu için bütün alt kapalı sayılır (takım düğme yayının altına inmiyor), yatayda
yalnız kontrollerin üstü.
**Arena** (`[camera-arena]`): boss fazında arena (duvarlar + boss başı + pay) serbest banda sığıyorsa arena çerçevelenir
(takım yakınlığına inmez, taban yakınlıktan öteye de yaklaşmaz), ortası bandın ortasında; sığmayan büyük arena merkezine
`ARENA_LEAN` ile çekilir. Kahraman kapıya / yandaki koridora çıkınca son arena `ARENA_STICK` (5 karo) içinde çerçevede kalır
(renderer arenayı yalnız kahraman içerideyken gönderir; Dorvan'da görüntü yarı yarıya koridora kayıyordu). Üst banttan sarkan koç kartı (`hudBand.card`, `FloorNotes`) yalnız
hedefe girer: kahraman altına yumuşakça iner, sıçrama yok. Kahraman pişirme yoğunluğu
`camera.densityZoom` ile sabit (dinamik yakınlık yeniden pişirmez). GameRenderer'daki kancalar
`[camera-guide]` etiketli.

**Rehber** (`renderer/GameGuide.ts`): hedef seçimi (merdiven → boss odası → en yakın temizlenmemiş oda),
BFS mesafe alanıyla ayak altında ok (yalnız sakinken), keşfedilmemiş kapı parıltısı, hedef işareti,
"!" saldırgan uyarısı, ekran dışı takım arkadaşı okları (yerdeki kırmızı "+"), ilk katta klavye
ipuçları (WASD / Boşluk / Q; `dm-guide-hints-v1`, bir kez). Etkileşim vurgusu zemin parıltısı + ince çerçeve.
`[guide]` (oyuncu "temizlenmemiş yerler belli olmalı, yönlendirmeli" dedi): ayak oku büyük ve çift (eskiden 5 px'lik,
görülmeyen bir kıymıktı); sakinken rota ekrandan çıktığı yerde ekran kenarında hedef rengi disk + ok + hap
("Sıradaki Oda · 2 oda", "Merdiven", "Boss Kapısı"; oda sayısı rotanın girdiği odalar) — `renderObjectiveEdge`, GameRenderer'da
tek satır kanca; HUD sütunlarının, koç kartının (`hudBand.card`), dokunma kontrollerinin ve köşe
haritasının (`hudBand.map`, Minimap yazar) dışında, masaüstünde aksiyon çubuğu + koçun üstünde (alt %21); yerel kahramanın başına
`EDGE_HERO_CLEAR` (30 px) yakınsa söner (kahraman üst kenardayken hap ad etiketine biniyordu; yerdeki ok yolu zaten gösterir). Temizlenmemiş odaya
açılan kapı eşiğinde kor havuzu + içeri ok (sakinlik çarpanı `calmK`: dövüşte sıfır); kapı başına tek havuz ve tek ok, kapının orta
karosunda ve kapı boyunca uzamış (`[door-ember]`, 10 Ara 2026: geniş kapıda her karoya bir kırmızı daire düşüyor, takımın durduğu
yerde tehlike sütunu gibi okunuyordu). İçeri yönü kapının uzandığı eksene dik ve yalnız kapı olmayan yürünebilir komşudan seçilir (geniş kapının yandaki kapı karosu da odaya sayıldığı için ok kapı boyunca yana bakıyordu, her karo ayrı havuz alıyordu). Hedef ve yürüme rotası
`game/guide-state.ts`'e yazılır (sabit `Int16Array`, `version`); harita aynı rotayı çizer. "Yön İşaretleri" tercihi
(`dm-guide-on`, varsayılan açık; harita penceresinde anahtar) ok, kenar işareti, kapı parıltısı ve harita rotasını kapatır;
"!" ve takım okları kalır. Oda temizlenince sakinlik sıfırlanır, ~1,1 sn sonra ok sıradaki hedefi gösterir.
`[start-goal]` (10 Ara 2026, sahibi: "oyundaki başlangıç ve hedef çok daha iyi ve belirgin olmalı"): başlangıç odasının ortasında
altın giriş mührü (iki elips halka, dönen rün çentikleri; kata girince ~9 sn parlak, yükselen ışık ve "Başlangıç" etiketiyle, sonra %30'da
dinlenir). Hedef merdivense (bütün odalar ve boss bitti) merdivenin üstünde üç bantlı ışık sütunu, yerde yayılan iki halka, sallanan büyük
işaret ve "Merdiven" etiketi (`renderGoalText`, WorldText Tag; sakinlikle güçlenir, dövüşte %45). Ekran kenarı işareti büyüdü (ok 16 px, disk 8 px,
nabız atan hale, hap 44 px içeride). Boss kapısına sütun çizilmez (boss'un üstüne biniyordu). Sütun toplamsal ışıkla, beyaz çekirdek ve yükselen zerrelerle (`[beacon-bright]`, 10 Ara 2026, sahibi: "kullanıcıyı yönlendirmeler … daha iyi olmalı"; düz %7-17 dolgu 1. katın yosunlu zemininde görünmüyordu, ekran görüntüsünde bakıldı). Denemesi: `DM_START_FLOOR=1 DM_BOSS_ROOM=1` (boss'suz katta bütün odalar temizlenir, hedef doğrudan merdiven). Metin hedefi HUD'da: `rules/hud.md` → Kat hedefi satırı.

## Dünya ve canavar görselleri

**Dokular**: zemin parçaları (`GroundCache`) pişirmede perde başına ikinci malzemeyle (`wear_*`)
dünyaya bağlı yumuşak maskeyle karıştırılır (`PaintedWorld.blendWear`, yalnız pişirmede). Derinlikler'de katman hafif (`WEAR_COVER`/`WEAR_ALPHA`
0,36/0,3 — 10 Ara 2026'ya dek 0,44/0,42, taramalı iri taşlar düzgün döşemenin üstünde hayalet kaldırımdı; 0,62/0,6'da soluk kaldırım taşları pus gibi okunuyordu); Ateşin Kalbi'nde 0,4/0,36 ve yıkama `washA` 0,14 (`[fire-clear]`, 10 Ara 2026:
0,55/0,62'de aşınma dokusunun taramalı iri taşları lav çatlaklı kaldırımın üstünde ikinci, hayalet bir desen olup zemini buğulu gösteriyordu); zemin, kapı, merdiven ve sandık karoları katmanı alır
(`GroundCache.takesGroundTint`; eskiden yalnız zemin, kapı sırası açık şerit kalıyordu).
**Zemin ve duvar yüzeyi** (`[world-surface]`, 8 Ara 2026; "zemin ve kaplama kalitesi, hiçbir şey piksel art gibi
durmasın"): parça pişirmesi (`GroundCache.bake`) HD (3×) karoları süzülmüş kopyalar (`imageSmoothingQuality 'high'`; düşük/orta
kademede en yakın komşu kopyası doku tekselleri atıyor, taş piksel gibi okunuyordu). Gömülü kaya artık düz `wallDeep` kare değil,
kenar karolarıyla aynı boyalı üst dokuyu taşır; `GroundShade.shadeDepth` her duvar karosunun açık zemine Chebyshev uzaklığını
(`DEPTH_ALPHA` 0 / 0 / 0,42 / 0,64 / 0,76) karo başına bir piksellik küçük tuvale yazar, duvar üstlerine kırpıp çift doğrusal
gererek çizer: kaya odadan uzaklaştıkça yumuşak rampayla kararır (eskiden boyalı ve düz karolar dama tahtası yapıyordu). Zemin
karosunun 4×4 karo bloklarındaki ton adımı (`tone × 0.04`) kalktı (sert blok kenarı); ton değişimi yumuşak lekelerden. Oda
kurgusu: duvar diplerinde dünya-sabit düzensiz kir bandı (komşu parçalara taşan bloblar bir karo pay ile çizilir, dikiş yok),
duvar dibi döküntüsü (gölgeli vektör çakıl, iç köşelerde yığın; `BASE_DRESS`: Yüzey yosun öbeği, Derinlikler ışıldayan turkuaz
liken, Ateşin Kalbi kor kıvılcımı — karo içinde kalır), duvar yüzünün altında koyu süpürgelik + açık üst çizgi, her odada pişmiş
ışık havuzu (`Decor` 1b: orta hafif aydınlık, kenarlar duvara doğru koyu; `ROOM_POOL_*`) ve duvar dibi küçük eşya oranı 0,16/0,14 →
0,20/0,18. Hepsi yalnız pişirmede; kare maliyeti aynı, yeni bellek tek küçük derinlik tuvali (~12×12 px). Telefonda kare `renderScale`
2'de (240 mantıksal px kısa kenar) CSS ile ~2,4× gerildiği için hâlâ yumuşak; bu `GameRenderer.applyRenderScale`'in konusu.

**Dikişsiz zemin** (`[world-seam]`, 9 Ara 2026, sahibi: "yerdeki kaplama ve çevre kalitesi"): oda ışık havuzu yalnız ortayı
aydınlatır ve oda dikdörtgeninin içinde söner (kenar kararması kırpma kenarında kesiliyor, oda açık girinti ya da koridor ağzıyla
bitince zeminde sert ton çizgisi bırakıyordu); açık kapının eşik şeridi kalktı (4 karoluk kapıda zeminin ortasında boydan boya açık
çizgiler kalıyordu), açık kapı yalnız katlanmış kanadıyla görünür. Ölçüm: 2× yoğunlukta `?perf=1&quality=high` ile ekran görüntüsü.
`[wall-cap]` (9 Ara 2026): boyalı duvar üstü dokusu düşük kontrastlı gürültü, ağır ton (0,5) ve karartmayla (0,3) tek karo duvar düz koyu
şerit gibi okunuyordu; ton 0,3 / karartma 0,1 ve kenar duvar üstlerine kapak taşı derzleri (`SpriteRenderer.capstones`: duvarın
akışına dik, karo başına kaydırılmış iki yumuşak derz + açık kıl çizgi, blok tonu; yalnız pişirmede). `[wall-pillar]` (10 Ara 2026): kapıya ya da açıklığa biten duvar yüzü düz bir kare gibiydi; açık yanı batıda aydınlık, doğuda gölgeli yan eğim ve ince kenar alır (`SpriteRenderer.sideBevel`), tek karo sütunun üstü de; yalnız pişirmede. `[room-light]` dolgusu oda
duvarının ardındaki bir halka kayayı da görünür sayar (yalnız kaya; gizli oda ve koridor kapalı kalır): sis yumuşatması bir karo
yayıldığı için ötedeki karanlık tek karoluk duvarın üstüne biniyordu.

**Zemin sahneleri** (`[vignette]`, `renderer/FloorVignettes.ts`, 10 Ara 2026, sahibi: "puanları 10 yapalım" — odalar büyük, boş taş
levhaydı): her odaya (bulmaca, Meydan, sunak, kuyu ve boss dışı; alan ≥36 karoya bir, ≥110'a iki) katın setinden üstünden yürünen düz
bir sahne (`VIGNETTES_BY_FLOOR`): yosun halısı, kırık döşeme, su birikintisi, yanık izi, demirci artığı, yaprak öbeği, devrik tente,
ağ örtüsü, ışıldayan liken ve mantar halkası, sığ havuz, saçılmış sayfalar ve açık kitap, sönük kor çatlağı, kül, rün taşları.
Odanın tohumundan, oda kutusuna kırpılı, yalnız pişirmede (kare maliyeti yok); pişirme kutusu `vignetteBounds` merkezden
1,4 r + 8 (lekeler ~1,25 r'ye uzanır; daha dar kutuda kutuya değmeyen zemin parçası atlanıyor, odada düz dikiş kalıyordu); kül is rengi (açık gri pus gibiydi); ağ örtüsünün her ipliği altında koyu gölge çizgisi (soluk iplikler pusa karışıyordu); ışıldayanlar ışık kaynağı ekler
(`vignetteLight`). Okunurluk: canlı lav ve telegraf halkası sanılmasın diye kor çatlağı sönük, rünler halka değil dağınık taş.
Önizleme: sahneleri gri zemine dizen küçük bir esbuild + Playwright sayfası (kalıcı betik yok).
**Zemin nesneleri vektör** (`[puzzle-vector]`, `[event-vector]`, 8 Ara 2026; "piksel nesneler vektör olsun"): bulmaca parçaları
(`PuzzleFx`) ve sefer olayı nesneleri (`EventFx`: tüccar, lanetli sandık, sınav taşı, totem, cüce parıltısı, Kuşatma işaretleri
ve XP taşları) yuvarlak köşeli şekil, temas gölgesi ve çizgiyle çizilir; ortak yardımcılar `renderer/VectorDraw.ts`
(`rr`, `rrLine`, `dot`, `shadow`). Karo boyu `fillRect` yalnız zemin dolgusu için kalır. Kahramanın durum işaretleri (zehir kabarcığı, yavaşlık buz kıymığı, sersemleme yıldızı) da vektör (`[status-vector]`, 10 Ara 2026, `SpriteRenderer` sonundaki `bubble/drop/shard/star`; piksel kareleri yakın planda kaba duruyordu).

**Canavar görselleri**: `public/art/tokens/` dosyalarının beyaz çıkartma kenarı çevrimdışı temizlendi
(`python3 scripts/defringe-tokens.py`, tekrar çalıştırmak güvenli; landing aynı dosyaları kullanır). İkinci geçiş (`seams`,
scipy ister): arka plana değen açık bileşenler — kağıt beyazı (ortalama en küçük kanal ≥232, gövdenin ≤%2'si; beyaz kafatası
kalır) ya da ince saçak (hiçbir pikseli 4 px'ten derin değil; krem/açık gri dahil) — dış 3 px'i saydam, kağıdın derini en yakın
boyanın koyu tonuyla dikiş olur (örümcek bacak araları, Karanmir tacı, hayalet kenarı). `EntityArt` yüklerken ince koyu dış çizgi,
hafif kontrast ve alt kenarda eğrisel solma pişirir (tuval dolgusu `padX/padY`), yarıya inen kopyalar
(`bodyMips`) hazırlar; çizim karenin yoğunluğuna (`setArtDensity`, renderer: `renderScale × zoom`) göre
uygun kopyayı seçer (tek adımda büyük küçültme bloklaşıyordu). Takım arkadaşlarının ayağında parti renginde
halka (`PARTY_RING_COLORS`), ad etiketinin kenarı aynı renkte; yerel kahraman altın. Takım dövüşünde
(`camera.partyFight`, yumuşatılmış `allyQuiet`) arkadaşların ad etiketi küçülür (WorldText alt sınırında kalır), solar
(`ALLY_TAG_QUIET_*`) ve seviyesini bırakır, mana çubukları gizlenir; can çubuğu canı tam olan arkadaşta hiç çizilmez.
Yerel kahramanınki değişmez. Sessiz arkadaş etiketi başka bir etikete binecekse yukarı itilmez, o karede çizilmez
(`[tag-yield]`, 10 Ara 2026: itilen etiket yandaki kahramanın başına oturuyordu; ayaktaki parti halkası kimliği taşır);
etiketler arasında önce yerel kahramanınki yerleşir. Arkadaşın etiketi yerel kahramanın figürüne (baştan ayağa, `WorldText.guardBody`) binecekse de çizilmez (`[tag-body]`,
10 Ara 2026: takım topluca yürürken arkadaşın etiketi senin bacaklarının üstünde duruyordu).
Yazı genişliği karede bir kez ölçülür (`WorldText.wOf`), yerleşim ve çizim onu okur (10 Ara 2026, bench: `flush` kendi süresi
kalabalıkta yüksekti); HUD tostları ve öldürme akışında framer `layout` yok (her React çiziminde ölçüm yapıyordu).
Pişirmede sol üstten sıcak kenar ışığı (`RIM_COLOR`) ve biraz daha parlak/doygun filtre (`ART_FILTER`): boyama
canavarlar parlak vektör kahramanlarla aynı dünyada durur; ortam ışığı (`AMBIENT_BY_ACT` / `_BOSS` / `_DARKNESS`) iki kademe
açık, kahramanın taşıdığı ışık `HERO_LIGHT_R` (102 px; Karanlık'ta 62) — yatay telefonda yalnız küçük bir aydınlık daire
kalıyordu, meşale havuzları yine seçilir.
Durum tonları (yanma, zehir, buz, öfke, açık pencere) bütün gövdeye biner; gövde `STATUS_TINT_REF_H` (48 px) boyundan uzunsa
ton orantılı hafifler, en az `STATUS_TINT_MIN` (0,45) (`[status-tint]`, 10 Ara 2026: takım dövüşünde yanan Dorvan düz turuncu bir
kesik gibi okunuyordu, dokusu kayboluyordu). Zehir ve buz gövdenin açıklığını değil rengini değiştirir (`[status-hue]`, 10 Ara 2026: düz renkli siluet karışımı donmuş/zehirli
canavarı dörtlü dövüşte soluk, yarı saydam gösteriyordu): `overlay` `'color'` birleştirmesiyle, buza ince bir kırağı (0,12) eklenir;
kare sayfasında `burn/poison/freeze/enrage` satırı.

**Ekran çözünürlüğünde gövdeler** (`[hi-res]`): kare ekrandan çok kaba olunca (`heroOverlay`: orta/düşük kademe, telefonlar,
HiDPI masaüstü) kahramanlarla birlikte görülen canavarların ve boss'ların boyama gövdesi de üst geçişte çizilir. `renderMonsters`
karede gölgeyi, ayak halkalarını, durum farkını ve pozu yine çözer; gövde `EntityArt.deferArt` ile sabit havuza (`MAX_DEFER` 64)
ertelenir (elit büyümesi `setArtPreScale`, saydamlık kayıtta), üstündekiler (can çubuğu, işaretler, taç, kırağı) de onunla
ertelenir (`BODY_MAX`). Üst geçiş sırası karedekiyle aynı: canavarlar → boss'un gerisindeki kahramanlar → boss → `CombatFx` ve
parçacıklar (gövdenin üstünde kalsınlar diye kareden buraya taşınır) → telegraf/tehlike kenarları yeniden → nişan çerçevesi ve
"!" → kalan kahramanlar ve yerel kahraman → boss siluet halkası. Mip seçimi gerçek ekran yoğunluğuyla (`setArtDensity(min(devS) ×
zoom)`). Sisteki (görüş karosu 2 olmayan) canavar karede kalır, sisin altında. Ölüm animasyonu karede (kısa). Bedeli: bu
geçişteki efektlere kare bloom'u ve renk derecelendirmesi uygulanmaz.

**Boss katmanı** (`[boss-layer]`): boss'lar `monsterArtHeight` ile büyük çizilir (kutunun 3 katı, en az 84 px — kahramanın ~2
katı; kamera `setBossPoint` ile başı da sığdırır),
sıradan canavarlardan sonra ayrı geçişte; ayağı boss'un gerisinde kalan kahramanlar önce, gerisi ve **yerel
kahraman her zaman** sonra. Pozu `captureSolved` ile saklanır, parçacık, efekt ve yeniden çizilen telegraf/tehlike
kenarlarından sonra pişmiş çift bantlı (koyu dış + açık iç) siluet halkası (`drawCapturedRing`, sisle gizliyse yok)
çizilir — bir kahraman önündeyse daha belirgin; kahraman üst geçişinde (`heroOverlay`) halka kahramanların da üstüne. Kahramanlar arasında yerel
kahraman en son çizilir; üstüne binen müttefik yarı saydam (`ALLY_OVERLAP`), yerelin altında net altın halka.
**Boss üstündeki kahraman** (`[hero-over-boss]`): boss'tan sonra çizilen (part 2) ve boyanmış gövde kutusuna (`bossRingRect`)
binen kahramanın arkasına pişmiş yumuşak koyu elips (`HERO_POOL_*`; gövde kahramanın çevresinde kararır) ve önüne açık
renkli siluet kenarı (`SpriteRenderer.drawHeroRim`, kare tuvali başına WeakMap'te pişer, `HERO_RIM_PX` 1,25) — müttefikte
daha soluk. Aynı paletteki boss'larda (Dorvan turuncu, Karanmir kırmızı-altın) kahraman gövdenin içinde kayboluyordu.

**Telegraf kalabalığı**: ekranda 2'den çok canavar telegrafı varken yalnız en yakında inenler (`TELEGRAPH_LEAD_BAND`)
güçlü, gerisi ince/soluk ve efekt üstü kenar geçişinde yeniden çizilmez; boss telegrafı turuncu, kalın, çift kenarlı.
**Geri sayım** (`[readability]`, 7 Ara 2026): koni ve şeritte gövdeden dışa büyüyen açık dolgu, dairede içten büyüyen disk —
üçü de vuruş anında kenara değer; son %20'de kenar kalınlaşır. Canavar gövdesinin hazırlık parıltısı hazırlığın başından görünür
(`0.14 + wu × 0.62`; eskiden `wu²` ilk yarıda 0,15'in altındaydı). **Ağır vuruş** (`[heavy-tell]`, 10 Ara 2026, sahibi: "düşmanın vuracağı şeyler … öldürücü saldırılar her şey daha
iyi olmalı"): sunucunun `heavyHitMult` ağırlığıyla aynı ölçü (`telegraphWeight`, `isHeavyTell` ve `HEAVY_TELL_TUNING` `shared/combat.ts`'te):
uzun hazırlıklı yakın dövüş (Minotor, Kristal Dev, Kara Şövalye, Zincirli Dev…), nişanlı atış (Derin Nişancı) ve her boss telegrafı
kalın çift kenarlı (iç kenar 2,5 px içeride), hazırlığın son %30'unda kenarı ve dolgusu hızlanan kırmızı-beyaz nabız atar (renk
"inerken" açılmaz, nabız onun yerine), saldıranın başında küçük uyarı üçgeni (efekt üstü geçişte; yerel kahramanın ad etiketine binecekse etiketin yanına kayar, `HEAVY_GLYPH_TAG_CLEAR`), vuruş anında şeklin 200 ms beyaz
parlaması (sabit havuz `HEAVY_FLASH_N` 8; geçişten türer: hazırlık → active ya da alan kaybolur; sersemleme ve denge kırılması parlamaz).
Kısa sıyırma telegrafları tek ince kenar (0,9). Yer tehlikeleri (`ContentFx`) de son %30'da beyaz nabız atar ve inişte parlar; fitilli
türler (blast, fire, brand, burrow) kendi görünümünde, halka parlamaz, sakin karede yalnız büyük daireler. Yüksek Kontrastlı Uyarılar'da
üçgen ve parlama sarı, lavda kenar üç çizgi kalır; azaltılmış harekette nabız sabit, parlama dolgusuz. Fitilci bu kademeye girmez.
Lav perdesinde (tema katı ≥8, `HOT_THEME_FLOOR`) her telegraf ve tehlike kenarı üç çizgi (`ContentFx.strokeEdge`,
`setHotGround`): koyu geniş dış bant, kenar rengi, ince açık çekirdek; boss telegrafı soğuk buz mavisi (`#7dd3fc`, inerken
beyaz), kurulan sıcak renkli tehlikeler (blast, fire, brand, burrow) kurulurken camgöbeği (`HOT_ARM`) — kırmızı/turuncu lavda
kayboluyordu; yerde kalan alan kendi renginde. **Sakin kare** (`[calm-telegraph]`, `ContentFx`): görüşte `CALM_DANGERS`'tan (3)
çok tehlike alanı varken (kurulan ya da yerde kalan: Kael'in dönen kolları ve bıraktığı ateş gölleri, her kahramana damga/çember) üç çizgi yalnız büyük dairede kalır (`CALM_BIG_R`
2,5 karo ve üstü); şeritler yumuşak dolgulu bant + tek ince düz kenar (dolgu `CALM_LANE_FILL` ile hafif, kayan kesik çizgi yok),
küçük daireler tek ince kenar; efekt üstü kenar geçişi şeritlerden yalnız inmek üzere olanı yeniden çizer. Soğuk kurulma
rengi aynı — sekiz üst üste şeridin her biri üç çizgiyle karmaşa gibi okunuyordu. Uyum halkası, bağ ışını ve havadaki adı
(`CoopFx`) yalnız en genç uyumun, daha ince ve soluk: dört kişilik boss dövüşünde Çapraz Ateş birkaç vuruşta bir tetiklenip boss'un
çevresinde telegraf gibi okunan kırmızı iç içe elipsler yığıyordu. Keşfedilmemiş alan opak ama zifiri değil: duvar zeminden bir ton açık,
haritanın silueti seçilir, içindekiler görünmez; renk perdeye göre (`FOG_BY_ACT`, harita dışı `CLEAR_BY_ACT`: Yüzey koyu orman, Derinlikler koyu turkuaz,
Ateşin Kalbi sıcak toprak; `[fog-umber]`, 10 Ara 2026: Ateşin Kalbi'nde sis altı duvar tonu boşluktan çok açıktı, görülmemiş odaların
duvar şeritleri aydınlık odanın çevresinde çamurlu kahverengi kutular gibi okunuyordu, adım öteki perdelere indirildi). `[world-light]`: ekran ~%60 siyahtı, görülmüş ama görüş dışı örtü `FOG_SEEN_ALPHA` 92 (118'di), sis bulanıklığı `FOG_BLUR_TAP` 4
(bir karo; 3'tü), boss karartması 0,03 ve köşe kararması 0,08 / 0,06. Sunucu `VISION_RADIUS` aynı.
**Patlayacak şeyler** (`[blast-read]`, 10 Ara 2026, sahibi: "… düşmanın vuracağı şeyler patlayacak şeyler öldürücü saldırılar
her şey daha iyi olmalı"; `renderer/BlastFx.ts`, sayılar `shared/dangers.ts` → `BLAST_READ`): ne zaman ve ne kadar büyük patlayacağı bir
bakışta okunur. Fitilci'nin dairesi artık sıradan telegraf değil (`renderTelegraphs` onu atlar), zemin noktasında (`GROUND_OFFSET`, sunucunun
sınadığı uzaklıkla kahramanın ayağı aynı yerde) tam `blastRadius` ile çizilir: içten büyüyen disk (Geri sayım dili, vuruş anında kenara değer)
+ disk cephesinde ince parlak çizgi, kenar `fuseBlinkOn` saatiyle yanıp söner — evre `blinkA·p + blinkB·p³`, sona doğru hızlanır,
`solidHz` (9) üstünde kesintisiz —, son `finalBeatMs` (150) bütün daire beyaza döner, başında titreyen fitil kıvılcımı (60 Hz saatte kıvılcım
parçacığı). İlerleme tick arasında yumuşatılır (son değer + adım × durumun yaşı; sunucu 20 Hz'te 50 ms'lik sıçramalarla ilerliyordu); kurulan
tehlikelerin hepsi de aynı (`ContentFx.setArmAge`). Kurulan blast/brand (Dorvan ve Gorbak bombası, Goblin Topçu havanı, varil şeridi, damga;
`dangerExplodes`) aynı saatle yanıp söner (sakin karede yalnız son %30) ve son vuruşta beyaz parlar (efekt üstü kenar geçişinde).
Patlama durum farkından: fitilci fitilin son tick'inde kaybolursa (son görülen ilerleme + 1,5 adım ≥ 1) patlar, fitil yanarken öldürülürse
yalnız duman ve sönük kıvılcım ("söndü": karşı hamle okunur); tehlike `armLeft` 0'a inince ya da 1-2 tick kala silinince patlar. Patlama:
tam yarıçapta biten beyaz şok halkası + turuncu dış halka, parlama, kıvılcım, moloz ve duman (`ParticleSystem.burst`), yarıçapa göre is izi,
yerel kahraman yarıçap + 3 karo içindeyse karede bir küçük sarsıntı (sarsıntı bütçesi; azaltılmış harekette yok). Barut Kalpli elit (ya da
Kısa Fitil katında her elit) canı `volatileWarnHp` (%45) altına inince ölüm patlamasının tam yarıçapında (`VOLATILE_DEATH_RADIUS`) kesik halka
ve gövdede can düştükçe hızlanan kor nabzı; ölünce aynı patlama. Renk körlüğü ayarında mavi/sarı, lav katında kurulma camgöbeği (`HOT_ARM`).
Sabit havuzlar (24 fitil, 48 tehlike izi), karede bellek ayırma yok. Ses: `.claude/rules/audio.md`.
**Oda ışığı** (`[room-light]`, 7 Ara 2026; "karanlık mantıklı mı"): keşfedilmemiş yer opak kalır (keşif oyunun parçası), ama
kahramanın durduğu oda bütünüyle görünür: sis yeniden dökülürken kahramanın karosundan oda kutusu (+1 duvar) içinde yürünebilir
karolara taşan dolgu (`lightRoomAt`, sabit `Int32Array` kuyruk + nesil damgası); duvar aydınlanır ama dolguyu durdurur — gizli oda
ve kapının ötesindeki oda kapalı kalır. Karanlık değiştiricisinde yok (kısa görüş onun anlamı). Eskiden 11 karolu görüşün
ötesindeki oda yarısı örtü altındaydı ve oradaki canavarlar dövüşün ortasında sisin altında çiziliyordu. Görülmüş ama görüş
dışı örtü `FOG_SEEN_ALPHA` 66 (92'ydi): keşfedilen odalar gölge değil yer gibi okunur.
**Kat rengi** (`[floor-mood]`, `PaintedWorld.FLOOR_MOOD`): her perde kendi taşını ve ışığını korur (tutarlılık), kat kendi
yosun/toz renklerini alır (çeşitlilik): Sessiz Sokaklar ıslak kaldırım yosunu, Demircinin Ocağı is ve pas, Terk Edilmiş Pazar
solmuş tente ve güz, Yıkık Kütüphane parşömen tozu, Taş Bahçeler gür ışıldayan yosun, Ruhlar Tapınağı kül ve ruh mavisi,
Taht Salonu altın ve kızıl; perdenin ilk katı perdenin kendi rengi. Yalnız pişirmede (`tintGround`).
**Gün ışığı ve canlı zemin** (`[verdant]`, 7 Ara 2026; "oyun bu kadar karanlık olmasın"): ortam ışığı neredeyse beyaz
(`AMBIENT_BY_ACT` `#eef4e0` / `#d6eeea` / `#fae6d4`), renk derecelendirmesinin kenarları açık (`Lighting.GRADE`: yosun yeşili,
turkuaz, sıcak kor). Zemin pişirmede (`GroundCache` → `PaintedWorld.tintGround`, `VERDANT`) perdeye renk katar: yumuşak ışık
yıkaması, aşınma katmanının blob maskesiyle dünya-sabit geniş lekeler ve daha koyu çekirdekler — Yüzey güneş alan yosunlu
yıkıntılar, Derinlikler ışıldayan turkuaz liken, Ateşin Kalbi kor tozu. Kare başına iş yok, yalnız parça pişirilirken.
**Boss mührü** (`[boss-sigil]`, `Decor.drawSigil`, `Lighting`): mührün iç içe halkaları toplamsal nabızla Kael ve Karanmir'in
çevresinde kırmızı saldırı halkası gibi parlıyordu; çizgi 0,3, rün halkası 0,32, nabız 0,03-0,07, mühür ışığı 0,24.
Asıl kırmızı halka yığını `GameClient.tsx`'teki boss evresi effect'iydi: bağımlılıkta `gameState` olduğu için
`triggerBossPhase` (90 px `#ef4444` halkalar, kırmızı flaş, hitstop, müzik kısma) her karede yeniden çalışıyordu; artık
`firedBossPhaseRef` ile her `bossPhaseEvent` bir kez tetiklenir.

**Eşya görselleri** (`[item-art]`, `renderer/ItemArt.ts`, 8 Ara 2026; "sandık ve iksirler piksel, okunmuyor"): iksirler, Güç/Hız Artışı,
altın 16 px kutuda `ITEM_HD` (8) çözünürlükte degrade, kenar ışığı ve koyu çizgiyle bir kez boyanır; sandık `Features.paintChest`
`CHEST_HD` (8). Kare kopyası yumuşak; üst geçişte (`heroOverlay`) aydınlık karodakiler ekran çözünürlüğünde yeniden çizilir
(`Features.renderChestsOver`, `renderLootArtOver`). Eski piksel çizimleri yalnız yedek.

**Ganimet sanılan süs yok** (`[loot-reach]`, 9 Ara 2026, sahibi: "yerde toplanamayan altınlar, açılamayan sandıklar varmış gibi
duruyor"): süs altın yığını kaldırıldı (hazine odası vazo + mum), kasa açık çam tahta + X kuşak (koyu kahve, demir köşeli kapaklı
kasa sandık sanılıyordu), kor süsü sarı benek değil kül lekesi + sönük kırmızı kor, duvar dibi koru kırmızı. Kaybedilen bulmacanın
sandığı soluk, kapağı devrik ve boş (`PuzzleFx.drawChest`). Sunucu: düşen eşya yalnız açık zemine (zemin, kapı) saçılır
(`GameRoom.lootSpot`; duvarın, lavın, suyun içine düşüp toplanamıyordu).

**Dünya yazısı yerleşimi** (`WorldText.layout`, çizimden önce): ad etiketleri önce yerleşir, sonra yerdeki eşya adları (üst
üste binen yukarı dizilir, aynı ad aynı yerde birleşir), en son savaş sözleri ("Denge Kırıldı!") hepsinden yukarı kayar.
Ad etiketi, eşya adı ve savaş sözü ekranın kenarından taşmaz, içeri kayar (`[text-edge]`, 10 Ara 2026; telefonda kenardaki
işaretin "Buraya" yazısı "Bura…" diye kesiliyordu). Kart seçimi açıkken (`hudBand.pick`) ad etiketleri çizilmez (`[pick-clear]`).
**Yerdeki eşya adları** yalnız yerel kahramana ~2,5 karo yakınken, uzaklıkla solarak (`LOOT_LABEL_NEAR`); altın küçük
"+N" çipi; ender ve üstü silah adı her zaman.

## Vuruş hissi ve canavar animasyonu

**Vuruş hissi** (istemci, durum farkından türetilir): varlık başına tepki saati
(`EntityReact`: vuruş anı/yönü, dönüş, saldırı, doğuş, son yerel vuruş) →
boyama canavar pozu `EntityArt.drawEntityArtPosed` (`ART_POSE`: beyaz parlama, ezilme,
geri tepme, hazırlık eğilmesi + parıltı, hamle, dönüş sıkışması, doğuş, durum tonları,
elit aurası); kahraman pozu `renderPlayers` içinde `drawHero` çevresinde dönüşüm
(sprite kaynağına dokunmaz). Sabit havuzlu efektler `renderer/CombatFx.ts`: çarpma
halkası, kritik parıltısı, silah izi, ışık sütunu, ölüm parçaları (canavar kendi
resminden üçgen parçalara ayrılır). **Kılıç izi ve kesik** (`[slash-arc]`, `[slash-cut]`, 10 Ara 2026, sahibi: "vuruş hissi, vuruş
animasyonu, efektler iyileşsin"): savuruş yayı eşit kalınlıkta soluk bir şerit gibi okunuyordu; artık bıçak ucunda kalın,
kuyrukta incelen hilal (`CombatFx.taperArc`, sabit 12 adım, bellek ayırmaz), arkasında toplamsal sınıf rengi parıltı, beyaz
çekirdek ve dış kenarda parlak kesme çizgisi. Yerel fiziksel vuruş hedefin üstünde darbeye eğik kısa parlak bir kesik bırakır
(`GameRenderer.slashCut` → `SMEAR_THRUST`), kritikte ikinci kesikle çapraz; arkadaşların vuruşunda yalnız halka. Hitstop ve kamera itmesi yalnız yerel oyuncunun
vuruşunda (`sourceId`); boss vuruş flaşı seyrek ve soluk; azaltılmış hareket
(`reducedMotion` ya da sistem tercihi) sarsıntı/itme/flaşı kapatır. Telegraf ve
kurulan tehlike kenarları efektlerin üstüne yeniden çizilir. Hasar olayları
`seq` ile işlenir (dizi kırpıldığı için indeks kullanılmaz).

**Canavar animasyonu** (`EntityArt`, GameRenderer'da `[anim]` kancaları): her tür bir hareket ailesinde
(`motionFamily`: biped, slime zıplar/titrer, iskelet kesik adım + takırtı, uçan süzülür/eğilir, ruh sürüklenir,
ağır basar — adımda toz, boss'ta hafif sarsıntı —, büyücü süzülür/nabız atar, dört ayaklı dörtnala).
**Boss anahtar pozları** (`[boss-pose]`, yeni socket olayı yok): imza hamleleri `attackPhase` değil yer tehlikesi kurduğu için
boyanmış boss kıpırdamıyordu. Karede en çok kurulmuş tehlikenin ilerlemesi (`bossArm`) yumuşatılıp `pose.cast` olur (hazırlık
şekli, kırmızı parıltısız; `BOSS_CAST_DEPTH`); kurulmaya yakın biri patlayınca vuruş atılımı; `bossPhase` değişimi ya da
`phaseShift` şaha kalkma (`pose.rear`: `REAR_UP/HOLD/DOWN_MS`); kritik vuruş geri tepme eğimi; durunca nefes (`pose.breath`:
boss 1, kutusu ≥1,4 olan canavar 0,5). `[boss-slam]` (8 Ara 2026): kurulma sürerken gövdeden sıcak kıvılcım yükselir (`BOSS_CHARGE_*`),
tehlike patlayınca ayakta turuncu + beyaz halka, toz, küçük sarsıntı ve `slam` kamera vuruşu; atılım `BOSS_STRIKE_MS` (340). `solveArtPose`
→ gölge (`outLift` ile küçülür) → `drawSolvedArt`; resim 4 yatay şeritte kaydırılarak eğilir (`bend`).
**Fark etme** (`[alert-hop]`, 10 Ara 2026): boşta dolaşan canavar bir kahramanı hedef alınca (`targetPlayerId` boştan doluya; yeni olay
yok) `ALERT_MS` (380) boyunca küçük bir sıçrama (`ALERT_HOP` 5 px) ve yarım şaha kalkma (`ALERT_REAR` 0,4) yapar; "!" balonuyla aynı an.
İlk görüldüğü karede hedefi olan (oda açılışı) sıçramaz; boss'lar kendi pozunda; azaltılmış harekette yok.
**Uzuvlar** (`[limbs]`, 10 Ara 2026, sahibi: "puanları 10 yapalım" — canavarlar "kayan resim" gibi duruyordu): boyama resmin
yanları kolu, kanadı, bacağı taşır; gövde `LIMB_COLS` (8) dikey dilimde, her dilim kenarları komşusuyla tam buluşan kendi
afin dönüşümüyle çizilir (parça parça doğrusal kafes, dikiş yok, `drawMeshed`; eğilme kalçadan tek kayma). Orta sabit,
yanlar `limbW` ağırlığıyla oynar: yürürken kollar adıma karşı salınır, dört ayaklıda ön/arka bacak, iskelette kesik pozlar,
uçanda simetrik kanat çırpışı, ruhta dalgalanan kollar, büyücüde büyü toplanırken kalkan kollar, slime'da çalkantı; hazırlıkta
ön kol geri ve yukarı çekilir, vuruşta öne uzanır, darbe alınca kollar savrulur, açıkta sarkar. Parıltı, durum tonları,
beyaz parlama ve boss siluet halkası aynı kafesle çizilir. Ekranda en az `LIMB_MIN_DEV_H` (34) aygıt pikseli boyunda gövdede,
karede kademe bütçesi kadar (`QUALITY_PRESETS.limbs` 8 / 18 / 32, `clearDeferred` kareyi başlatır; boss her zaman). Bench:
yatay telefon kalabalık ve boss sahnesinde kare süresi değişmedi. Saldırı
aileye göre hazırlık → vuruş → toparlanma (`recover`, sunucu `attackPhase/attackProgress`), vuruşta tepe darbe
yönüne savrulur, itilmede eğilir, dönüş daralıp ters yüze geçer, boss açığında sendeler + sıcak ton. Ölüm
`deathStyle`: kemik/taş parçalanır, gövde darbe yönüne yığılır, slime yayılır, uçan düşüp seker, ruh ışığa
dönüşür (`CombatFx.corpse`, sabit havuz). Kalabalıkta: yerel vuruşun halkası/parlaması büyük, başkalarınınki
ince ve soluk doğar (`CombatFx.setDim`: 2 kişi `OTHERS_FX_DIM` 0,62, 4 kişi 0,4; daha az kıvılcım, kamera yalnız yerel
kritikte sarsılır); sayılar hedef başına birikir (`[dmg-read]`, 8 Ara 2026: yerel düz vuruş 7, kritik 10,5 mantıksal px, ömür 0,95 sn, başkasınınki 0,74×; `[dmg-clear]`: ekranda en çok `MAX_DAMAGE_NUMBERS` 12, kalabalık eşiği `DMG_CROWDED` 7;
kahramanın aldığı hasar figürün solunda, şifa sağında başlar (`HERO_NUM_SIDE`); alınan hasar her zaman kırmızı `-N` (`[dmg-hurt]`, 9 Ara 2026:
eskiden verdiğin vuruşla aynı beyazdı; arkadaşınki soluk), kaynağı bilinmeyen vuruş tek kişilik takımda senin sayılır (soluk griydi), başka hedefin sayısı yerel kahramanın gövde
kutusunda doğmaz, yana kayar; birleşen toplam hedefinin yanında kalır (`[dmg-anchor]`, 22 Ara 2026: eskiden boss yürüyünce "2758 x21" ilk
vuruşun yerinde, odanın dışında yüzüyor, sıradan canavarda her birleşmede yukarı tırmanıyordu: `DMG_MERGE_RISE` 14, `DMG_MERGE_DRIFT` 8 px) ve hedefi ekrandaysa kenarda kesilmez (`WorldText.layout`); yerel kahramanın ad etiketine binen sayı etiketin yanına geçer (`[num-pill]`, 10 Ara 2026: dik telefonda "143" "Ahmet"in üstündeydi); `DMG_MERGE_WINDOW`; boss'ta `[boss-numbers]`: sayılar boyanmış başın üstünde, darbe yönünün
yanında, bütün düz vuruşlar tek toplamda `BOSS_DMG_MERGE_WINDOW`, en çok `BOSS_DMG_LIVE` sayı, başkasının düz vuruşu yalnız
var olana eklenir; boss'un vuruş parlaması `BOSS_FLASH_GAP_MS`'de bir ve soluk — takım dövüşünde boss beyaza boğulmuyordu), başkalarının sayısı küçük/soluk ve ekran doluyken
(`DMG_CROWDED`) eklenmez; yerel öldürmede beyaz pop + `playKillConfirm`; denge kırılınca hitstop + `slam`
vuruşu + "Denge Kırıldı!". Bir hedefte aynı anda en çok `LABELS_PER_TARGET` (2) savaş sözü (`[word-cap]`; yenisi en eskisinin
yerine — dört kişilik boss dövüşünde "Patlama!", "Kırılma!", "Yoruldu!" tek sütunda yığılıyordu). Kare sayfası: `MONSTER_SHEET_URL=http://localhost:3002 node scripts/monster-sheet.mjs <dizin>`.

## Kahraman

**Oyun içi boy** (`[hero-size]`): kahraman figürü ayakları çevresinde `HERO_GAME_SCALE` 0,74 ölçekte çizilir (pişirme
yoğunluğu da aynı oranda; landing, portre ve sınıf seçimi 1). Etiket, işaret ve rozetler `GAME_HEAD_ROOM` ile; can/mana
çubukları ayağın altında değişmez. 1 ölçekte figür ~1,8 karo boyundaydı, odayı dolduruyordu.

**Büyücü asası** (`[staff]`, 9 Ara 2026, sahibi: "büyücünün elinde asa olsun"): `ChibiHero.staffShaft` uzun ve kalın sap
(-40..34, 4,8) + altın uç, tutamak ve yaka; ateş/buz/kutsal başları büyük (küre baş hizasında, parıltı 22). Silah ikonları kırpılmaz
(`hero-sheet.mjs` → ikon sayfası).

**Yetenek vurgusu** (`[cast-fx]`, `castBurst`): E ya da C bekleme süresi sıçrayınca (yeni olay yok) ayakta sınıf renginde
halka + beyaz iç halka, E'de kısa ışık sütunu, kıvılcım ve figürde `CAST_FLASH_MS` sıcak parlama; müttefikte küçük ve soluk.
Ulti `triggerUltimateBurst` + **ulti sinematiği** (`[ult-fx]`, `renderer/UltFx.ts`, 7 Ara 2026): her ultinin zamana yayılmış
kendi görüntüsü, sabit havuzda zamanlanıp `CombatFx`'e aktarılır — Öfke Hücumu nişan yönünde öne yürüyen beş sağlı sollu kesik +
uçta şok halkası, Bıçak Fırtınası dönen üç kesik halkası + iki dalga, Delici Salvo sunucunun yelpazesiyle (126°) sekiz ışık çizgisi,
Arkan Nova gerçek yarıçapa (6 karo) üç renkli dalga, İlahi Müdahale ışık sütunu + halka. Yerel oyuncuda yön fareden, müttefikte
sunucunun döndürdüğü yüzden. Eskiden yalnız flaş + parçacıktı; beş kesik aynı noktada tek kesik gibi, oklar/bıçaklar küçük
mermi olarak görünüyordu. Ulti olayları kimlikle işlenir (`GameClient` `seenUltRef`; liste 8'de kırpıldığı için indeksle
8. ultiden sonra görüntü ve ses hiç çıkmıyordu). **Yetenek görselleri** (`[skill-fx]`): Kalkan Duvarı figürü maviye boyayan iki
disk değil, toplamsal parıltılı, dönen meridyenli, kenarında ışık gezinen enerji kubbesi (`SpriteRenderer.drawShieldDome`);
Buz Fırtınası / Şifa Dalgası düz disk değil alan (`drawAuraField`: yumuşak ışık, kenar, dönen kesik halka) + açılışta dalga, ikisi de gerçek isabet yarıçapında (`SKILL_GEO`, 4 karo; 3 karoda çiziliyordu). Büyücü yeteneği sunucuda `abilityActiveTicks` kurmuyordu: alan hiç çizilmiyor, Buz Fırtınası yalnız isabet kıvılcımı gibi okunuyordu (10 Ara 2026, sahibi: "skillerin görsel efektleri"); artık 16 tick görsel pencere, açılışta buz halkası + ışık sütunu;
Gölge Adımı atılma yolu boyunca kesik izi (`ClassFxHooks.onDash`; yerel oyuncuda atılma yönüne kamera itmesi `[dash-feel]`); Yer Sarsıntısı düz parlak şok cephesi + toz bandı; Simyacı'nın fitilli karışım şişesi (F) vektör: gölge, boyun, sıvı dolu yuvarlak gövde, parıltı, mantar tıpa, kıvrık fitil ve titreyen kıvılcım (`[brew-vector]`, 10 Ara 2026; piksel karelerdi), patlamaya yakın şişer; Sis
Bombası yumuşak yuvarlak bulutlar (kare piksel değil, orta gri — koyu ton zeminde kayboluyordu); alev alanı, ışınlanma sütunu
ve buz kristalleri yumuşak ışık/çokgen.

**Yetenek dili** (`[skill-fx]`, `renderer/CastFx.ts`, 10 Ara 2026, sahibi: "karakter yetenekleri yetenek animasyonları
her şey çok daha premium olsun her karakter için özel özel çalış … tutarlı şekilde gözüksün"): E, C ve F aynı üç vuruşla
açılır — **hazırlık** (`CAST_PHASE_GATHER`, ilk `CAST_GATHER_MS` 70: çömelip eller göğüste, avuçta ışık), **salınım**
(E ve F silahı kaldırır, C silah elini nişana uzatır: `CAST_PHASE_THRUST`, `CAST_THRUST_MS` 330'a dek) ve **imza**:
ayakta sınıfın kendi mührü yerde belirir (aşımlı ölçek, yavaş dönüş, ~%30'da kenarından kopan ışık halkası; E 620 ms,
C 480, F 900 ve iki kat büyük). Mühür sınıf başına bir kez pişer (Savaşçı arma/kalkan uçları, Haydut hilal bıçaklar,
Okçu ok uçları + nişangâh, Büyücü altı köşeli yıldız, Simyacı simya üçgeni + kabarcık, Şifacı dört yaprak); havuz sabit
(12). Kıvılcımların biçimi de sınıfın (`CAST_SHAPE`: kare kıymık, çizgi, rün, kabarcık, yıldız). Eski düz halka
inceldi, sütun daraldı, figür parlaması 0,6 → 0,4 (mührün altında kahraman beyaza gömülüyordu). Arkadaşınki soluk ve küçük.

**Takla** (`[roll-anim]`, 10 Ara 2026, sahibi: "takla animasyonunu çok daha iyi hale getirelim"): sunucu süresine
(`DODGE_DURATION_TICKS`) göre zamanlanır, kare sayısına değil: ilk %13 itiş (dive karesi, çömelme + öne yatış), %13-80
toplanmış top tek tur döner (dönmesiz `DODGE_SPIN_PHASE` karesi, `setHeroSpin` ile kare saatinden sürekli açı, öne
yüklü hıza uyan yavaşlayan eğri) ve `ROLL_HOP_PX` sıçrar (gölge yerde kalır), son %20 iniş ezilmesi; eskiden 75 ms'lik
dört pişmiş kareydi, top iki sabit açıda sıçrıyordu. İz: yol boyunca sınıf renginde yumuşak ışık kuyruğu, yalnız
top karelerinin sınıf rengindeki hayaletleri (eğik açılarıyla; tam boy hayalet pembe kesik gibi duruyordu, `drawHeroTinted`
tint 3), topun ardında hız çizgileri, dokunulmazlıkta gövde %88 ve üstünde zamanla nefes alan sıcak parıltı (eski düz
camgöbeği disk kalktı). Kalkışta geriye toz, inişte toz halkası + iki yana kayma tozu + sınıf renginde ince halka. Tahmin
edilen takla sunucu onayıyla yeniden oturunca bir karelik boşluk itişi baştan başlatıyordu: aynı takla
`ROLL_REARM_MS` içinde tek takla sayılır. Pişmemiş (yedek) kare döndürülmez; takla ve yetenek kareleri ilk görüşte
ön pişer (eskiden hiç pişmiyordu, ilk takla duruş karesiyle başlıyordu).

**Vuruş imzası** (`[hit-fx]`, 10 Ara 2026, sahibi: "vuruş animasyonları da iyileştirmemiz gerek"): kendi isabetinde
hasar türü kıvılcımının üstüne sınıfın işareti (`classHitMark`): Savaşçı ağır şok yayı + çelik kıymıkları, Haydut çapraz
ikinci kesik, Okçu gövdeden geçip giden ince ışık çizgisi, Büyücü mor halka + rünler, Simyacı yukarı sıçrayan asit
damlaları, Şifacı altın yıldız parıltısı. Savuruş izinin dışında ince beyaz kenar (bıçağın yolu), Haydut'ta ters yönde
ikinci hızlı yay; okta kiriş halkası + yaprak yeşili zerreler; asa atışında rün (Büyücü) / yıldız (Şifacı) zerreleri.

**Belirgin vuruş** (`[hit-pop]`, 10 Ara 2026, sahibi: "vuruşları daha belirgin ve güzel yap"): her isabette darbe yönüne
uzanan kısa ışık yıldızı (`CombatFx.impact`, sabit havuz 24: toplamsal hale + öne uzun, geriye kısa, iki yana kol + beyaz çekirdek);
renk hasar türünden, yerel düz vuruş sıcak altın-beyaz, başkasınınki küçük ve soluk (`HIT_POP_OTHER`); kritik ve yerel Bitiriş
(zincirin 3. adımı, `chain` + `lastAttackTime`) sekiz kollu, büyük, Bitiriş'te beyaz halka. Canavarın beyaz parlaması çoğunlukla
toplamsal (`FLASH_ADD`; opak beyaz yalnız tepede) ve kısa (`HIT_FLASH_PEAK` 0,78, ~130 ms; kritikte tam beyaz 55 ms): 70 ms tam
beyaz siluet vurulan gövdeyi pürüzlü beyaz bulut gibi gösteriyordu. Gövde ezilir, sonra hafifçe uzayarak oturur (`hitSquash`
sönümlü yay, `HIT_SQUASH_MS`; kritikte ×1,25). Hasar sayıları yarım boydan aşarak açılır (`numPop`, `DMG_POP_IN`; ölçek
`WorldText.setLastFx` ile boy kıskacından sonra uygulanır, en küçük boyda da okunur), birleşince yeniden şişer; kritik sayının
arkasında açılıp sönen altın yıldız (`DMG_BURST_S`); şifa açılışta da yeşil. Canavarın kahramana vuruşu kahramanda kırmızı-turuncu
küçük yıldız (`HURT_POP_COLOR`); yerel kahramana vuruşta darbenin geldiği kenar kırmızı (`renderRedVignette` yönlü, `HURT_EDGE_*`;
ekran flaşı kapalıysa yarım), eskiden ağır vuruşta bütün ekranı beyaz yıkayan flaş yerine (yalnız çok ağırda soluk koyu kırmızı).
Azaltılmış harekette sayı açılışı ve gövde yayı yok (düz sönüm). Hepsi olay anında havuza yazar; karede bellek ayırmaz.

**Kahraman pozları ve görünümleri**: `HERO_ACTION` idle · walk · attack (faz 0-2 aşağı inen
yay, 4-6 ters yay) · cast · dodge · downed · wave · hurt · cheer · levelup · revive · settle
(durunca pelerin/saç salınımı). Adla seçim `heroPose(kind, t)` (`windup/strike/follow`,
`…2`, `attack(2)`, `hurt`, `cheer`, `levelup`, `revive`…; paylaşılan nesne döner, bellek
ayırmaz) — saldırı zinciri adımları buna eşlenir. `renderPlayers` sırası: takla > büyü >
saldırı > irkilme > diriliş > seviye > zafer (`victory`) > yürüme > settle > idle.
Görünümler (`shared/cosmetics.ts`, sınıf başına 3, ilki varsayılan; açılma
`progression.ts` → `cosmeticUnlocked`, yerel/onura dayalı): çizimi `ChibiHero.ts` → `SKINS`
(palet üstüne yazım + küçük aksesuar, pişirmede `applyChibiSkin`), önbellek anahtarına
girer; oyun oyuncu başına `setHeroSkin(cosmeticIndex(...))`, portreler `skin` alır. Seçim
`ClassSelect` → `LookPicker`, kayıt `src/lib/cosmetic-store.ts`, `player:class_select`
`cosmetic` alanı → sunucu `isCosmeticFor` → `PlayerState.cosmetic`; botlar rastgele giyer.
Kilitli görünüm üstüne gelince / odaklanınca büyük kartta önizlenir (seçilmez).

**İkincil hareket**: yürüyüşte hız kovası `setHeroTrail` (0 yürüme, 1 koşu — sprint/hız
takviyesi, 2 kalkış ~200 ms, 4 faz) yalnız `walk` anahtarına girer; pelerin/saç/şapka ucu
`p.sway` ile geride kalır. Nadir pozlar ve kovalar boşta, önbellek %70 dolmadıysa pişer.

**Vuruş/seviye**: beyaz parlama → kırmızı ton (`drawHeroTinted` tint 2) + ezilme + darbe
yönüne eğilme; seviyede ışık sütunu, halkalar, yıldızlar, `cheer` pozu, altın rozet
(`CombatFx.badge`, seviye başına bir bitmap) ve HUD tostu (`.gh-lvl`, Jersey değil);
seviye/dirilişte önbellekli `glowSprite` halesi. Arkadaşın seviye atlaması küçük ve soluk (`[ally-level]`, 10 Ara 2026: boss düşünce bütün takım aynı karede seviye atlıyor, dört tam boy madalya ve ışık sütunu dövüşün ve ad etiketlerinin üstüne yığılıyordu): rozet `ALLY_BADGE_SCALE` (0,62) ve yarı saydam, sütun kısa, kıvılcım ve parıltı yalnız yerel kahramanda. Haydut atılma hayaletleri oyuncunun
görünümü ve silahıyla çizilir. Sayfa: `node scripts/hero-sheet.mjs <dizin>` (`poses_*`,
`skins_*`, `game_1x/2x` oyun boyu, `expr` yüzler, `trail` kovalar).
Kahraman vuruş parlaması yarım güçte ve sıcak tonda (tam beyaz siluet "beyaz bulut" gibi görünüyordu);
ölüm/ayak tozu orta taş tonlarında, küçük ve kısa. Kare ekrandan çok kaba olunca (`heroOverlay`: ekran yoğunluğu ≥ kare
yoğunluğunun 1,5 katı) kahramanlar (ve görülen canavar gövdeleri, yukarıda `[hi-res]`) ekran çözünürlüğünde ayrı geçişle çizilir; o geçişin yazıları (ad etiketleri, kanama sayacı) aynı kuyruğa girer
(`worldText.worldSpace`, yeni `begin` yok) ve kuyruk geçişten sonra tek `flush` ile çizilir: savaş sözleri her kademede ad
etiketlerinin üstüne kayar (eskiden düşük kademede ayrı iki `flush` vardı, sözler etiketlerin üstüne biniyordu).

**Netlik** (`[crisp]`, 8 Ara 2026; sahibi: "buğulu gibi, çok daha net görseller"): kare yoğunluğu CSS pikseline değil ekranın aygıt
pikseline göre (`applyRenderScale`): HiDPI masaüstü yüksek kademede 4× (`CRISP_SCALE_HIDPI`; 3× kare bileştiricide 2× geriliyordu),
telefon yüksek kademede 3× (eskiden 2× tavan, 240 px kısa kenar ~2,4× geriliyordu); orta 2×, düşük 1×, kademe yöneticisi yükte indirir.
Yoğun ekranda (`devicePixelRatio` ≥ 1,75) her kademe bir adım ince (`[crisp-phone]`: orta 3×, düşük 2×; 3 dpr telefonda orta
kademenin 2× karesi ~2,4×, düşük kademenin 1× karesi ~5× geriliyordu, sahibinin ekran görüntüsünde zemin ve nesneler buğuluydu).
Parlama (`renderBloom`) gerçek parlaklık süzgeci: kare kendisiyle iki kez çarpılır (x³) sonra gri; eski düz ×0,17 aydınlık zemini
de taşıyıp her odaya süt gibi pus seriyordu.

**Arena zemini** (`[training]` `[duel]`, `renderer/ArenaFx.ts`, 10 Ara 2026): düello halkası (daralırken dışı kırmızı örtü, kesik kenar),
kahramanların altında takım elipsi, yere serilişte genişleyen halka, kuklanın altında durum renginde hedef halkası (zırhlıda çift).
GameRenderer'da güç kürelerinden sonra tek satır kanca; durumdan türetilir, karede bellek ayırmaz.

## Canlı zemin ayrıntıları

22 Ara 2026, sahibi: "görsel olarak çok daha güzel ve iyi seviyeye getirelim … yeni detaylar ekle".

- **Canlı zemin** (`[floor-life]`, `renderer/FloorLife.ts`): salınan bitkiler (kahraman geçince yatar), süzülen ışıltılar (Yüzey'de ateş böceği,
  Derinlikler'de spor, Ateşin Kalbi'nde kor) ve yaklaşınca kaçan küçük canlılar (fare, böcek, semender). Yalnız süstür: sunucu bilmez, çarpmaz,
  toplanmaz; tehlike ya da ganimet sanılmasın diye küçük ve soluktur. Kat kurulurken `build` süslü karoları (`Decor.taken`) atlayarak sabit
  `Float32Array` havuzlarına yazar, karede bellek ayırmaz; boss odasına konmaz. Bitki ve canlılar ışık haritasından önce (`preset.ambient`),
  ışıltılar sonra (`preset.effects`, azaltılmış harekette yok) çizilir.
- **Yumuşak ışık sütunu** (`[soft-beam]`, `GameGuide.lightBeam`): giriş mührü ve merdiven sütunu renk başına bir kez pişen, kenarı ve tepesi
  sönen bir sütundur (düz dikdörtgen bantlar sert kenarlı kutu gibi okunuyordu). "Başlangıç" etiketi dövüşte söner, hikâye kartı asılıyken çizilmez.
- **Söz kalabalığı** (`[word-crowd]`, `GameRenderer.addCombatLabel`): bir bölgede (46×34 mantıksal px) en çok üç savaş sözü; hedef başına sınır
  (`[word-cap]`) yan yana duran birçok hedefte yetmiyor, sözler üst üste yığılıyordu.

## Motorun ömrü `[engine-life]` (22 Ara 2026)

`useGameLoop` motoru (çizici, girdi, dokunmatik) yalnız tuval öğesi, oyuncu ya da **kat** değişince kurar; kat geçişi ekranı kurulumu örter.
`onInput` bağımlılıktayken her duraklatma, dükkân ve boss girişi iki kez baştan kuruyordu; üstelik `setAccessibility` motor hazır olmadan
yazıldığı için sarsıntı, parlama, azaltılmış hareket ve yüksek karşıtlık ayarları oyuna hiç ulaşmıyordu. Şimdi `engine` sayacı her yeni motorda
artar, ayar etkileri ona bağlanır: motora değer yazan yeni bir etki `engine`'i bağımlılığına alır. Kademe yöneticisi (`sessionGovernor`) sayfa
boyunca tektir. Grafik kalitesi varsayılan **Otomatik** (`GameSettings.graphics`; eski `quality` kaydı okunur: düşük/orta
seçim sayılır, `high` varsayılandı → otomatik); seçilen kademe her yeni motora yazılır, eskiden açılışta hiç uygulanmıyordu. Kaynak denetimi
`check:styles` "Motor ömrü".

## Küçük düzeltmeler (24 Ara 2026)

- `[boss-door]`: kapısında bekleyen, görüşteki boss (11 karo içinde) kamera kadrajına girer; yatay telefonda dokunma düğmelerinin, masaüstünde aksiyon çubuğunun altında kalıyordu.
- Sarsıntı ayarı tek yerde çarpılır (`camera.setShakeMultiplier`); savuşturma ve denge kırılması ayarın karesiyle sarsılıyordu.
- Elit tacı vektör (yazı tipi glifi değil); yerdeki kahraman son baktığı yana yatar; son oda temizlenip boss kapısı açılınca kapı sesi çalar.
- `[hitstop-hold]`: vuruş donmasından çıkan ilk karede yerel kahraman, donma boyunca biriken süre kadar ileri sıçramaz; fark düzeltme yayına verilir (`LocalPredict.absorbJump`).

- 24 Ara 2026: Okçu tuzağının siyah dikdörtgen dış hattı yumuşak yer gölgesi oldu (eksik görsel gibi okunuyordu); Can / Mana İksiri etiketi açık tonda (koyu ve lav zeminde silikti).
