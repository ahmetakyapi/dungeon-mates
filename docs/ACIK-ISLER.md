# Açık İşler

Yarım kalan ve sıradaki işlerin tek listesi. Yeni oturum buradan devam eder; biten maddeyi
sil, yenisini ekle. Sistemlerin kuralları `.claude/rules/`, geçmiş `git log`.

**Hedef**: bütün denetim başlıklarında 10/10. Akış: denetim turu → puanlar → iyileştirme
dalgası → doğrulama (`npm run check:full`, `check:live`, build, tarayıcı) → main → Vercel/Render
ve canlıda deneme → yeniden denetim. Sahibinin kalıcı main'e alma izni var.

## Son Denetim Puanları (dalga 12, 8 Ara 2026)

Eğlence 7 · Ustalık 6 · Zorluk 6 · Bosslar 7 · Yapay zekâ 7 · Vuruş hissi 7 · Animasyon 7 · Görsel 7 · Kamera 6 ·
Co-op 7 · Kararlılık 8 · Performans 7 · İçerik 8 · Hikâye 7 · HUD 8 · Landing 8

Puanlar kod okuması, denetimler ve başsız tarayıcı ekran görüntüleriyle verildi; gerçek cihazda oynanarak verilmedi.
Dalga 13-15 (8 Ara 2026) sonrası tahmin (kod, denetimler ve başsız tarayıcı; gerçek cihazda oynanmadı): Eğlence 8 · Ustalık 8 ·
Zorluk 8 · Bosslar 8 · YZ 8 · Vuruş hissi 8 · Animasyon 8 · Görsel 8 · Kamera 8 · Co-op 8 · Kararlılık 8 · Performans 8 · İçerik 8 ·
Hikâye 8 · HUD 8 · Landing 8. Hepsi en az 8 (sahibinin 8 Ara 2026 hedefi); gerçek cihazda oynanarak doğrulanmalı.
Dalga 14: Şifacı Kutsanmış Oklar + Simyacı Donmuş Asit (altı sınıfın hepsinde teknik), haydut botu Vur-Kaç, okçu botu kaçarken
takla + Sıçrama Atışı, teknik sesleri (`playTechStrike`; eskiden "Blok" sesi), kamera keşif yakınlığı (`setExploreMult`), vektör
mermi ve yer silahı, yumuşak tuş başlığı, boss eğrisi (Cadı ve 8-9. kat tek kişi) ve 2 kişi kat düşüşü düzeltmesi, kısa varlık
kimlikleri (dövüş akışı 1,41 → 1,25 KB/tick). Dalga 15: takım uyumu Fırsat Vuruşu (dostun sersemlettiği canavara +%35), kat
fısıltıları (1-10. katta odalar keşfedildikçe iki çevre satırı, `FLOOR_LORE.whispers`).
10'a giden yol: Eğlence/Co-op (oda çeşitliliği, takım tekniklerinin gerçek co-op'ta hissi), YZ (dalga 16'da: hücumsuz bosslar geri safa
yönelir `[boss-focus]`, botlar Sıçrama Atışı ve Arkan Mızrağı'nı bilerek kurar `[bot-tech]`; gerçek co-op'ta denenmedi), Görsel (5. kat zemin pusu, `SpriteRenderer` yedek piksel çizimleri —
kapılar `Features`'te boyanıyor, yedekler yalnız görsel yüklenmezse), Hikâye (fısıltıların gerçek oyunda okunurluğu, perde içi
ara anlar), gerçek cihaz turu (telefon kare süresi, 144/240 Hz).
Dalga 16 (9 Ara 2026, sahibinin istekleri): büyücü asası büyük (`[staff]`), bulmaca yazıları keskin yazı katmanında ve tutarlı
(`[puzzle-text]`), vektör mangal, ganimet sanılan süsler kalktı ve düşen eşya yalnız açık zemine (`[loot-reach]`), oda ışık havuzu ve
kapı eşiği dikişleri gitti (`[world-seam]`), alınan hasar kırmızı `-N` (`[dmg-hurt]`), Dilek Kuyusu kendi zar akışıyla (3. kat boss
dengesi geri geldi). Açık: kuyu küçük tek kişilik katlarda nadir (oda bütçesi yok; hazine odasıyla değiştirmek güç eğrisini bozdu).
Dalga 17 (10 Ara 2026, sahibinin istekleri): temel saldırı önizlemesi kalktı, nişan kendiliğinden (`[auto-aim]`), kart seçimi ekranın
ortasında dik büyük kartlar (`[pick-center]`), vurulan kahramanın itilmesi ve donması tahmin ediliyor (`[predict-kb]`; takılıp ışınlanma),
harita ekrana göre büyüdü (`[roomy-map]`: 5 karo koridor, odalar +3, kenar 68-96), kılıç izi hilal ve vuruşta parlak kesik
(`[slash-arc]`, `[slash-cut]`). Açık: büyük haritanın gerçek oyunda temposu (oda arası yürüyüş uzadı mı), yakın dövüş atılması
(0,12 karo; Bitiriş 0,3-0,5) artık dururken 120 ms'de kayıyor (`[lunge-glide]`; atılmanın kendisi hâlâ sunucudan), büyük haritada odaları gezme yolu ~%20 uzadı (tek kişi 181 → 215 karo; oda alanı %67 büyüdü), yeni efektler gerçek cihazda ve kalabalıkta görülmedi. Dalga 17 sonu: Yolunu Seç kartı yolun ustalıklarını gösterir (`[branch-path]`), Buz Fırtınası alanı hiç çizilmiyordu (sunucu `abilityActive` kurmuyordu) — artık gerçek yarıçapta.
Önceki (dalga 10, 6 Ara 2026): Eğlence 7 · Ustalık 6 · Zorluk 5 · Bosslar 6 · YZ 7 · Vuruş 7 · Animasyon 6 · Görsel 6 ·
Kamera 5 · Co-op 7 · Kararlılık 7 · Performans 7 · İçerik 8 · Hikâye 7 · HUD 6 · Landing 8.

Dalga 11-12'de (7-8 Ara 2026) gelenler: 30/60/144/240 Hz bağımsızlığı, boss kapı eşiğinden uyanmaz (`[boss-wake]`),
isimsiz oyun yok, seslendirme kaldırıldı, sınıf seçimi üstüne gelmekle değişmez, ayarlardan tuş atama + Yön Tuşları düzeni,
otomatik koşu, boyama sandık/iksir/eşya (`[item-art]`), boss imza hamlesi güç toplama + iniş vuruşu (`[boss-slam]`),
okunur hasar sayıları (`[dmg-read]`), boss çubuğunda yüzde + vuruş seli, seviye şeridi yukarıda, HUD sanat katmanı
(`[hud-art]`: oyma bronz yetenek çubuğu, pirinç halkalı parşömen harita), atılmada kamera itmesi. Ayrıca: sınıf seçimi sanat katmanı
(`[cs-art]`: tek sefer ayarları çubuğu, oyun tarzı çipleri "Tank / Anlık Hasar / Zehir ve Buz"), mürekkep kâşif haritası (köşe + M),
zemin/duvar yüzeyi (`[world-surface]`: dama tahtası duvar gitti, süzülmüş pişirme, oda kurgusu), netlik (`[crisp]`: kare aygıt
pikseline göre, telefon 3×, HiDPI 4×; parlama pusu kalktı), hikâye metni tutarlılığı (13 tutarsızlık) ve filmlere alev / kor /
karartma / yaklaşma / gürleme vuruşları.

## Sahibinin 8 Ara 2026 Akşam Listesi

- [x] **Bulmaca odası anlaşılsın** ("Buradan Başla", üç adımlı kart, vektör çizim; `[puzzle-ux]`): oyuncu bulmaca olduğunu anlamıyor (Mangal Sırası ekran görüntüsü); "Bu bir bulmaca" girişi,
      başlangıç taşı vurgusu, kural kartı ve geçiş; `renderer/PuzzleFx.ts` çizimleri piksel, vektöre geçmeli.
- [x] **Olay odası nesneleri vektör** (`[event-vector]`, `renderer/VectorDraw.ts`): tüccar, lanetli sandık, sınav taşı, totem (`renderer/EventFx.ts`) piksel duruyor.
- [x] **Duraklatma menüsü yeniden** (`[pause-menu]`: Yetenekler sekmesi, kat şeridi, ipucu, alt alta kontroller): boşluklar ve alan kullanımı, zengin görsel (`PauseMenu.tsx` + `PauseMenu.module.css`).
- [x] **Dilek Kuyusu odası** (`[well]`, `server/WellDirector.ts`): kategori `well`, ortada kuyu, altın at → şifa / güç küresi / altın / tılsım / sessiz.
- [x] **Vuruş ve kombo zenginliği** (alınan hasar kırmızı `-N`, `[dmg-hurt]`; hedef başına birikim, rehber kenar işareti): düşman ve hasar (alınan/verilen) daha okunur, kat içinde ne yapılacağı daha görsel.
- Bu akşam yapılanlar: tek yürüyüş hızı (koşu yok), seviyeyle hızlanan vuruş ritmi, Gölge Adımı ve vuruş adımı kayarak
  (`[dash-glide]`), sandık yanına gelince açılır, "Kombo" göstergesi, sakin rehber okları, daha az iksir, dükkândan kata tek geçiş,
  İngilizce adresler (`[clean-urls]`), Selvira geri saf hücumu 12 sn'de bir; ölü kod temizliği (6 dosya, ~1.100 satır),
  `noUnusedLocals`, `check:dead` (knip) ve `check:docs` denetimleri, CLAUDE.md "Çalışma Döngüsü".

## Sıradaki Büyük İşler (sahibinin 8 Ara 2026 listesi)

Sahibinin sözü: "her şey gerçekten kusursuz olsun … karakterlere özel yetenek setleri, kombo mekanikleri, vur-çık, tepkime,
vuruş, kaçınma hissi, dash'lerin iyi hareketi, kamera karaktere daha iyi odaklansın, göz yormasın, yazılar net, piksel art kalmasın."

- [ ] **Sınıf teknikleri gerçek oyunda** (8 Ara 2026, dalga 13-14): altı sınıfın hepsinde teknik var (`CLASS_TECHS`; Şifacı
      Kutsanmış Oklar 2 sn, Simyacı Donmuş Asit), Haydut botu Vur-Kaç yapar, her tekniğin kendi sesi var. Kalan: tarayıcıda/telefonda
      oynayarak his ve yazı sıklığı, Arkan Mızrağı'nın eklenti çağıran boss'larda tetiklenme oranı, `check:power` teknikleri
      saymıyor (botlar Sıçrama Atışı ve Mızrağı dalga 16'dan beri bilerek kuruyor, `[bot-tech]`). Kutsanmış Oklar 3,5 sn'de 4 kişilik takımın 1-2. katını bot bandının altına
      indiriyordu (`check:bots` %28 → %18); 2 sn'de %23.
- [ ] **Büyücü tek hedef**: Arkan Mızrağı ilk adım; basılı tutunca yüklenen ayrı bir yetenek hâlâ seçenek (girdi sözleşmesi
      değişir: saldırı basılı tutmak şimdi sürekli ateş).
- [x] **Kamera odağı** (dalga 14): keşifte taban yakınlık ×1,08 masaüstü, ×1,04 yatay telefon (`Camera.setExploreMult`; dövüş
      yakınlığı aynı), `check:camera` iki satır.
- [x] **Kalan piksel çizimler** (9 Ara 2026 bakıldı: oyunda canlı çizilen her şey vektör ya da boyama; `SpriteRenderer`'daki `px()`
      çizimleri yalnız görsel yüklenmezse yedek): yerdeki silahlar, mermiler (her kademede `drawProjectileHD`) ve bulmaca tuş başlığı vektöre geçti
      (dalga 14). `SpriteRenderer` içindeki `px()` dekorları 10 Ara 2026'da yeniden tarandı: hepsi görsel yüklenmezse yedek, oyunda görünmüyor; iş bitti.
- [ ] **Boss canı ölçeği**: dalga 14'te saldırı eğrisi düzeltildi (Cadı `BOSS_FLOOR_ATTACK[3]` 0,98, tek kişi 4/8/9. kat
      `SOLO_BOSS_ATTACK_BY_FLOOR`, 2 kişi `BOSS_PARTY_ATTACK` 0,78; tek kişi can kaybı kat kat 66/87/62/94/83/91/78/62/89).
      Can tarafı (Karanmir 4 kişide 7,1×, 2. katta 4×; boss savunması vuruşu %70 kırpıyor) dokunulmadı, süre bantları geçiyor.
- [ ] **Sade dil kuralı (sahibi, 8 Ara 2026)**: oyuncuya görünen etiketlerde Burst, DPS, CC, DoT, AoE gibi oyuncu kısaltmaları yok,
      bilmeyen de anlasın ("Anlık Hasar", "Sürekli Hasar", "Zehir ve Buz"; "Tank" kalabilir). 8 Ara 2026 taraması: `shared/` ve
      `src/` metinlerinde İngilizce kısaltma kalmadı; silah tostundaki "SH" → "hasar". "Ulti" kalır (sahibi, 8 Ara 2026).
- [x] **Zemindeki soluk lekeler** (dalga 16): Derinlikler'in aşınma katmanı (soluk arnavut kaldırımı yumuşak maskeyle) zemini
      pus gibi gösteriyordu: `WEAR_COVER` 0,62 → 0,44, `WEAR_ALPHA` 0,6 → 0,42, turkuaz yıkama 0,18 → 0,1. Kapı/merdiven/sandık
      karoları aşınma ve renk katmanını almıyordu (oda kenarında açık, sert kenarlı şerit): `GroundCache.takesGroundTint`.
- [ ] **Netlik bedeli gerçek telefonda**: `[crisp]` yüksek kademede telefonu 3×, HiDPI masaüstünü 4× çiziyor; gerçek telefonda kare
      süresi ve ısınma ölçülmedi (`?perf=1&quality=high`). Kademe yöneticisi yükte iner ama ilk sahnelerde takılma var mı bak.
- [x] **Harita kalanları** (dalga 17): takım iğneleri 3 botla tarayıcıda doğru renkte; renk güvenli modda temizlenmemiş oda mavi-mor (`[map-cb]`, deuteranopi benzetimiyle); M penceresi görülen yeri çerçeveler (`[map-fit]`); lav havuzları koyu kabuk + altın damar (`[map-lava]`).
- [x] **Film kalanları** (dalga 17): alev aynı satırdaki kamera yaklaşmasıyla birlikte kayar (`[film-push]`), dik telefonda karartma
      ışığı kısa kenara göre geniş (`[film-dark]`). Azaltılmış harekette (10 Ara 2026, `reducedMotion: 'reduce'`) önsöz baştan sona hatasız, alev sakin.
- [ ] **Zemin kalanları** (tek karo duvar üstü dalga 16'da: `[wall-cap]` derzler + oda ışığı duvarın ardına bir halka): çapraz oda
      köşeleri basamaklı (dalga 17'de bakıldı: karo oyunu için olağan; gerçek çapraz duvar çizim + çarpışma sözleşmesini değiştirir, ertelendi), kapı yanı tek karo duvar yüzü kare; pişirme süresi telefonda ölçülmedi.
- [ ] **Yeni yapılanlar gerçek cihazda**: otomatik koşu hissi (800 ms uygun mu), HUD sanat katmanı telefon/1280 genişlikte,
      seviye şeridi 1280×720'de kahramanı örtüyor mu, boyama eşyalar düşük kademede.

## Açık Kalanlar

- [ ] **Oynanış/performans gözlem turu** (7 Ara 2026): `bench --profile` ile bakıldı. Yapıldı: karo önbellek anahtarı dizeden
      sayıya (boss masaüstü ayırma 19 → 13 MB/sn), kare başı Map dolaşımları giriş dizisiz, perde kartı dövüşte ince şerit
      (boss odasında boss'u ve takımı örtüyordu), yön işareti kahramanın başında söner. Kalan: Kuşatma 17. dalga telefonda
      ~27 fps (başsız tarayıcı, yazılım çizimi; gerçek telefonda ölçülmedi) ve kare başı ~7,5 KB durum (canavar konumu +
      hızı + kimlik; istemci hızı kullanıyor); kimlikler dalga 14'te kısaldı (`m1`, `p1`, `l1`; dövüş akışı %11 küçüldü). Boss üstünde savaş sözleri
      ("Patlama!", "Çapraz Ateş", "Kırılma!") dört kişide üst üste yığılabiliyor — hedef başına 2 söz sınırı eklendi (`[word-cap]`).
- [x] **Işık ve zemin** (7 Ara 2026): bulunulan oda bütünüyle aydınlık (`[room-light]`), görülmüş örtü açıldı, kat başına
      zemin rengi (`[floor-mood]`); yeni kat olayı Fısıltı Gecesi. Gerçek cihazda bakılmadı.
- [x] **Dokunmatik yetenek vurgusu** (7 Ara 2026): `TouchControls` `[touch-ready]` — bekleme bitince düğme yaylanır ve
      halka açılır (E, C, takla), Ulti dolunca altın ışınlar. Gerçek telefonda hissi denenmedi.
- [ ] **Kare hızı taraması** (7 Ara 2026, "60/144/240 Hz'de iyi çalışmalı"): parçacık sürtünmesi kare başına uygulanıyordu
      (240 Hz'de kıvılcım ~4 px, 60 Hz'de ~16 px); şişe izi, kor/asit alanı, takla tozu, Kalkan pırıltısı, Buz Fırtınası, hız izi
      her karede yayıyordu (240 Hz'de 4 kat); vuruş donması titremesi kare başına rastgeleydi; joystick yumuşatması kare başınaydı.
      Hepsi süreye bağlandı; `check:camera` artık ara değerleme (30/60/144/240), yerel tahmin (60/144/240), kamera yolu ve
      parçacık yolunu farklı kare hızlarında sınar. Başsız tarayıcı 144/240 Hz üretemiyor (yazılım çizimi ~20 fps): gerçek yüksek
      tazelemeli ekranda gözle bak.
- [ ] **Akıcılık turu gerçek cihazda denenmedi** (7 Ara 2026): takla, sakin kamera, gövde 0,34, köşe kaydırma, kare hızı
      bağımsızlığı; ikinci turda yerel tahmin (tuştan harekete ~20-45 ms), saldırı tahmini (poz + iz + ses basınca), CSS ince
      kaydırma, yumuşak sarsıntı/itme, ara değerleme saati. Sanal makinede ölçüldü; gerçek 144/240 Hz ekranda, telefonda ve
      Render sunucusuyla (gerçek gecikme) dene. Canavarlar hâlâ ara değerlemeyle (~60-90 ms geride) çizilir; boss hücumlarında
      geç paket duraklaması görülürse `EXTRAP_MS` canavarlara ayrı ayarlanabilir.
- [x] **Giriş ve yükleme ekranları** (7 Ara 2026): sunucu önceden uyandırma (`lib/server-wake.ts`), kapı açılan bekleme
      ekranı, beklerken önsöz filmi, yükleme ekranında iniş animasyonu.
- [ ] **Sahibinin 7 Ara 2026 listesi** (çoğu yapıldı): kalan katlar, kamera açıları, yeteneklerin ne işe
      yaradığının anlatımı. Yapıldı: harita genişletme, oyun sonu ekranı, takla/koşu hissi, vuruş tahmini, doku kalitesi
      (yumuşatma), ulti/yetenek sinematikleri (`UltFx`), kahramana girmeyen canavarlar (`HERO_STANDOFF`), Öfke Hücumu atılması,
      sandık açılış animasyonu, Gölge Adımı kayması (`[dash-glide]`), gün ışığı + yosunlu/turkuaz zemin (`[verdant]`), okunaklı yazı tipleri (Nunito/Fredoka) ve
      kapsül çubuklar, tuş kapakları, sayılı mana (`[readable]`).
- [ ] **Modları kolaylaştırma bantlara takılıyor** (7 Ara 2026): Normal'de canavar hasarı ×0,92 `check:power` (tek kişi
      1-3. kat ≥%4) ve `check:bossfight` (yerinde duran 6-10. kat ≥%65 silinir) bantlarını bozdu, Normal'e 3. can hakkı da.
      Yapılan: iksir Normal 1,15 / Kolay 1,4, Kolay 4 can. Daha fazlası için bantların kendisi değişmeli — sahibine soruldu.
- [ ] **Sandık açılışı ve yeni zemin gerçek cihazda**: `Features.renderOpening`, `PaintedWorld.tintGround` (parça pişirmede
      üç ek geçiş) telefonda kare/pişirme süresiyle ölçülmedi.
- [x] **Harita genişletme** (7 Ara 2026): koridor 4 (`CORRIDOR_WIDTH`), odalar +2, harita 56-80; `ROOM_AREA_PER_MONSTER`
      29 ile canavar sayısı eskisi gibi; `check:full` + `check:live` geçti.
- [x] **2 kişi Zor/Kâbus 3. kat düşüşü** (dalga 14'te çözüldü: `PARTY_SCALE_BY_FLOOR[2]` 2-3. kat 1,65/1,4, 6-8. kat 1,45/1,02/0,85;
      varsayılan, 3000 ve 19000 tohumlarında geçer): `check:power` "oda zorluğu kat kat yükselir" `PF_SEED_BASE=3000` ve
      `19000`'de kırılıyor (2:nightmare k2→3 35→28; 19000'de 2:normal k6→7 de). Zorluk değişikliğinden önce de vardı
      (eski `difficulty.ts` ile aynı). `PARTY_SCALE_BY_FLOOR[2][2]` 1,2 → 1,3 yalnız bir puan kıpırdattı; düşüş
      2. katın 1,85 takım ölçeğinden geliyor. Kan Kokusu denetimi artık 19000'de geçiyor.
- [ ] **Simyacı ve Büyücü hissi**: Simyacı saldırı beklemesi 700 → 560 ms, Büyücü ateş uyumu
      %18 → %24 oldu; tarayıcıda oynanarak denenmedi.
- [x] **Sınıf seçimi 1280×720** (7 Ara 2026): ≤780 px yükseklikte alt başlık ve soy satırı gizlenir (soy satırı
      tanıtımın ipucunda), yetenek metinleri kırpılmadan sığar; kısa metinli sınıfta satırlar boşluğu paylaşır
      (`space-evenly`); dik telefonda hazır çubuğu tek satır.
- [x] **Kat başı** (7 Ara 2026): hikâye kartı açıkken rehberin kenar işareti bekler (`hudBand.beat`); dik telefonda kart
      küçük (ad 28 px, açılış satırı gizli); kat hedefinin kural satırı dik telefonda dar kalıp sarılır (kart seçimi
      çipine biniyordu).
- [ ] **Boss dövüşü masaüstü**: 4 kişide (bots=3) arkadaş adları zaten küçülüp soluyor (`allyQuiet`); kalabalık
      göze batmıyor, gerçek co-op'ta yeniden bak.
- [ ] **Telefon dik**: kart seçimi artık ekranın ortasında (`[pick-center]`); dik telefonda kahramanı örtüp örtmediğine gerçek
      cihazda bak.
- [x] **Smoke ara sıra kırılıyor** (7 Ara 2026): bot zaten BFS ile canavara yürüyordu; kırılma, güçlü açılışın ilk odaları
      tek vuruş almadan temizlemesiydi. Üç öldürmeden sonra hasar alana (ve bir toparlanma görene) dek bot vurmayı keser
      (`holdFire`); 10 paralel koşunun hepsi geçti.
- [x] **Sunucu tick maliyeti** (7 Ara 2026, `DM_PERF=1`, 4 tek kişilik + 1 üç kişilik oda aynı süreçte): tick p95
      0,17-0,45 ms, en çok 0,66 ms (bütçe 50 ms), kare 50-215 bayt. Sunucuda iyileştirme gerekmiyor; Render'da gerçek
      yükte yeniden bak.
- [ ] **Sinematikler gerçek cihazda** (7 Ara 2026): önsöz ve sonsöz filmleri (`CinematicPlayer`, boyama karakterler, atmosfer tuvali), kat geçişi
      kuyusu (`DescentFilm`) telefonda kare süresiyle denenmedi (seslendirme 8 Ara 2026'da kaldırıldı). Perde filmleri (`ACT_FILMS`) 5. kattan, final karşılaşması
      (`FINAL_BOSS_FILM`) 10. kattan başlatılan yerel seferde denendi. Sonsöz gerçek zaferde görüldü (7 Ara 2026: 10. kat, 1 insan
      + 3 bot, `DM_BOSS_ROOM=1 DM_BOSS_HP=0.02 DM_GOD=1`; Karanmir düşünce film açıldı, kadro takım + kral). `DM_GOD` artık
      hasar yolunda da en az 1 can bırakır (tick başı doldurma 10. kat vuruşlarında yetmiyordu, takım siliniyordu).
- [ ] **İlk kare maliyeti**: sanal makinede profillendi (7 Ara 2026): oyun başındaki uzun kareler kahraman pişirmesi değil,
      yüksek kademede yazılımsal `renderBloom` + `blitLightFull` (GPU'suz). Gerçek cihazda `?perf=1` ile yeniden ölç.
- [ ] **Kare ölçümü**: kare aralığı sayıları kalabalık sanal makinede ölçüldü; gerçek cihazda yeniden ölç (`?perf=1`).
