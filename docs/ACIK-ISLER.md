# Açık İşler

Yarım kalan ve sıradaki işlerin tek listesi. Yeni oturum buradan devam eder; biten maddeyi
sil, yenisini ekle. Sistemlerin kuralları `.claude/rules/`, geçmiş `git log`.

**Hedef**: bütün denetim başlıklarında 10/10. Akış: denetim turu → puanlar → iyileştirme
dalgası → doğrulama (`npm run check:full`, `check:live`, build, tarayıcı) → main → Vercel/Render
ve canlıda deneme → yeniden denetim. Sahibinin kalıcı main'e alma izni var.

## Son Denetim Puanları (dalga 10, 6 Ara 2026)

Eğlence 7 · Ustalık 6 · Zorluk 5 · Bosslar 6 · Yapay zekâ 7 · Vuruş hissi 7 · Animasyon 6 ·
Görsel 6 · Kamera 5 · Co-op 7 · Kararlılık 7 · Performans 7 · İçerik 8 · Hikâye 7 · HUD 6 · Landing 8

Dalga 11 (7 Ara 2026, main ab6d1a4) sonrası yeniden denetlenmedi; sıradaki ilk iş bu.
Dalga 11'de gelenler: ara değerlemeli akıcı hareket, %26 küçük kahraman, yetenek vurgusu,
3 karo koridorlar ve köşe kaydırma, oto kuşanma + silah envanteri (I) + oto toplama,
duraklatma menüsü, harita rehberi, kaydırmasız sınıf seçimi, büyük örneklemle denge.

## Açık Kalanlar

- [ ] **Oynanış/performans gözlem turu** (7 Ara 2026): `bench --profile` ile bakıldı. Yapıldı: karo önbellek anahtarı dizeden
      sayıya (boss masaüstü ayırma 19 → 13 MB/sn), kare başı Map dolaşımları giriş dizisiz, perde kartı dövüşte ince şerit
      (boss odasında boss'u ve takımı örtüyordu), yön işareti kahramanın başında söner. Kalan: Kuşatma 17. dalga telefonda
      ~27 fps (başsız tarayıcı, yazılım çizimi; gerçek telefonda ölçülmedi) ve kare başı ~7,5 KB durum (canavar konumu +
      hızı + kimlik; istemci hızı kullanıyor); canavar kimlikleri kısaltılırsa ~%20 iner. Boss üstünde savaş sözleri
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
- [ ] **2 kişi Zor/Kâbus 3. kat düşüşü**: `check:power` "oda zorluğu kat kat yükselir" `PF_SEED_BASE=3000` ve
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
- [ ] **Telefon dik**: kart şeridi kahramanı kısmen örtebilir (kamera `hudBand.foot` ile ayağı üstte tutar); gerçek
      cihazda bak.
- [x] **Smoke ara sıra kırılıyor** (7 Ara 2026): bot zaten BFS ile canavara yürüyordu; kırılma, güçlü açılışın ilk odaları
      tek vuruş almadan temizlemesiydi. Üç öldürmeden sonra hasar alana (ve bir toparlanma görene) dek bot vurmayı keser
      (`holdFire`); 10 paralel koşunun hepsi geçti.
- [x] **Sunucu tick maliyeti** (7 Ara 2026, `DM_PERF=1`, 4 tek kişilik + 1 üç kişilik oda aynı süreçte): tick p95
      0,17-0,45 ms, en çok 0,66 ms (bütçe 50 ms), kare 50-215 bayt. Sunucuda iyileştirme gerekmiyor; Render'da gerçek
      yükte yeniden bak.
- [ ] **Sinematikler gerçek cihazda** (7 Ara 2026): önsöz ve sonsöz filmleri (`CinematicPlayer`, boyama karakterler, atmosfer tuvali), kat geçişi
      kuyusu (`DescentFilm`) ve seslendirme (Web Speech, yalnız tr-TR ses) telefonda kare süresi ve sesin varlığıyla
      denenmedi; karakter sesleri (`speakAs`) Edge'in Ahmet/Emel gibi çoklu Türkçe sesleriyle duyulmadı. Sanal makinede
      Türkçe ses yok: seslendirme altyazıya düşüş yolundan denendi. Perde filmleri (`ACT_FILMS`) 5. kattan, final karşılaşması
      (`FINAL_BOSS_FILM`) 10. kattan başlatılan yerel seferde denendi. Sonsöz gerçek zaferde görüldü (7 Ara 2026: 10. kat, 1 insan
      + 3 bot, `DM_BOSS_ROOM=1 DM_BOSS_HP=0.02 DM_GOD=1`; Karanmir düşünce film açıldı, kadro takım + kral). `DM_GOD` artık
      hasar yolunda da en az 1 can bırakır (tick başı doldurma 10. kat vuruşlarında yetmiyordu, takım siliniyordu).
- [ ] **İlk kare maliyeti**: sanal makinede profillendi (7 Ara 2026): oyun başındaki uzun kareler kahraman pişirmesi değil,
      yüksek kademede yazılımsal `renderBloom` + `blitLightFull` (GPU'suz). Gerçek cihazda `?perf=1` ile yeniden ölç.
- [ ] **Kare ölçümü**: kare aralığı sayıları kalabalık sanal makinede ölçüldü; gerçek cihazda yeniden ölç (`?perf=1`).
