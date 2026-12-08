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

## Sıradaki Büyük İşler (sahibinin 8 Ara 2026 listesi)

Sahibinin sözü: "her şey gerçekten kusursuz olsun … karakterlere özel yetenek setleri, kombo mekanikleri, vur-çık, tepkime,
vuruş, kaçınma hissi, dash'lerin iyi hareketi, kamera karaktere daha iyi odaklansın, göz yormasın, yazılar net, piksel art kalmasın."

- [ ] **Sınıfa özel kombo mekanikleri**: her sınıfın saldırı zinciri (`shared/moves.ts`, `server/CombatMoves.ts`) var ama
      sınıflar arasında hissi az ayrışıyor. Öneri: Savaşçı ağır 3. vuruş + kalkan itmesi; Haydut vur-çık (vuruştan sonra kısa
      pencere içinde takla/Gölge Adımı bekleme süresi azalır, arkadan vuruş bonusu görünür); Okçu geri sıçrayarak ateş (takla
      sonrası ilk ok delici); Büyücü yetenek sırası tepkimeleri (Buz → Ateş = Erime patlaması, görünür adla); Simyacı şişe
      tepkimeleri zaten var, görünürlüğü artır; Şifacı ışık zinciri. Her biri `check:combo` + `check:power` bantlarıyla.
- [ ] **Büyücü tek hedef yeteneği**: kit tamamen alan (ateş topu, Buz Fırtınası, Arkan Nova); tek hedefe karşı (boss) güçlü bir
      seçenek yok. Öneri: ikinci yetenek ya da ateş topunu basılı tutunca yüklenen "Arkan Mızrağı" (tek hedef, delici, yükleme
      çubuğu). Denge `check:classes`, `check:power` (sınıf gücü 0,85-1,15), `check:bossfight`.
- [ ] **Atılma ve takla hissi**: Gölge Adımı'nda kayma (`[dash-glide]`), hayaletler, kesik izi ve kamera itmesi var. Kalan:
      kahraman pozunda atılma boyunca uzama/eğilme (squash-stretch), varışta toz halkası, takla başında/sonunda kısa poz
      geçişi; gerçek cihazda 144 Hz'de bak.
- [ ] **Kamera odağı**: sahibi "kamera karaktere ve çevreye daha iyi odaklansın, göz yormasın" dedi. Bak: keşifte bir tık
      daha yakın taban yakınlık, oda girişinde odayı çerçeveleme süresi, dövüşte takım açılması, ölü bölge; `check:camera`.
- [ ] **Kalan piksel çizimler**: yerdeki silahlar (`WeaponFx.drawGroundWeapon`), mermiler, bazı dekorlar ve
      `SpriteRenderer` içindeki `px()` ile kare kare çizilen her şey; bulmaca yazıları `PixelFont`. `[item-art]` yolu
      (yüksek çözünürlükte bir kez pişir, üst geçişte keskin çiz) aynen uygulanabilir.
- [ ] **Boss canı ölçeği**: 10. kat Karanmir 4 kişide 179 bin, tek kişide 25 bin (7,1×; 2. katta 4×). Süre bantları geçiyor
      (4 kişi 132 sn, tek kişi 129 sn) ama kişi başı can payı katlar arasında tutarsız; boss savunması (81, `DEF_K` 34) vuruşu
      %70 kırpıyor. Önce `FIGHT_STATS=1 npm run check:bossfight` ile kat kat tabloyu çıkar, sonra karar ver.
- [ ] **Sade dil kuralı (sahibi, 8 Ara 2026)**: oyuncuya görünen etiketlerde Burst, DPS, CC, DoT, AoE gibi oyuncu kısaltmaları yok,
      bilmeyen de anlasın ("Anlık Hasar", "Sürekli Hasar", "Zehir ve Buz"; "Tank" kalabilir). Kalan arayüz metinlerini (yetenek
      açıklamaları, tılsım kartları, Kodeks, ipuçları) bu gözle bir kez tara.
- [ ] **Zemindeki soluk lekeler**: 5. katta (Dokuyucunun Evi) zeminde bulut gibi soluk örümcek ağı / çatlak desenleri pus gibi
      okunuyor (boyama zemin dokusunun kendi deseni olabilir, `public/art/` + `PaintedWorld`). Oda kenarına yakın açık renkli
      dikdörtgen bantlar (sis maskesi kenarı ya da ışık havuzu) da sert kenarlı.
- [ ] **Netlik bedeli gerçek telefonda**: `[crisp]` yüksek kademede telefonu 3×, HiDPI masaüstünü 4× çiziyor; gerçek telefonda kare
      süresi ve ısınma ölçülmedi (`?perf=1&quality=high`). Kademe yöneticisi yükte iner ama ilk sahnelerde takılma var mı bak.
- [ ] **Harita kalanları**: telefonda büyük haritanın üstüne perde kartı biniyor; köşe haritasında "1/11" sayacı bir mührün üstüne
      denk gelebiliyor; renk körlüğü modu ve co-op takım iğneleri tarayıcıda görülmedi; lav katında turuncu baskın.
- [ ] **Film kalanları**: alev satır başında bir kez yerleşir, aynı satırda `push` varsa birkaç piksel kayar (final filminin ilk satırı);
      dik telefonda `dark` ışığı dar sütun gibi; azaltılmış harekette tarayıcıda bakılmadı.
- [ ] **Zemin kalanları**: tek karo genişliğindeki yan duvar üstleri düz koyu şerit, çapraz oda köşeleri basamaklı, kapı yanı tek karo
      duvar yüzü kare; pişirme süresi telefonda ölçülmedi.
- [ ] **Yeni yapılanlar gerçek cihazda**: otomatik koşu hissi (800 ms uygun mu), HUD sanat katmanı telefon/1280 genişlikte,
      seviye şeridi 1280×720'de kahramanı örtüyor mu, boyama eşyalar düşük kademede.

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
      kuyusu (`DescentFilm`) telefonda kare süresiyle denenmedi (seslendirme 8 Ara 2026'da kaldırıldı). Perde filmleri (`ACT_FILMS`) 5. kattan, final karşılaşması
      (`FINAL_BOSS_FILM`) 10. kattan başlatılan yerel seferde denendi. Sonsöz gerçek zaferde görüldü (7 Ara 2026: 10. kat, 1 insan
      + 3 bot, `DM_BOSS_ROOM=1 DM_BOSS_HP=0.02 DM_GOD=1`; Karanmir düşünce film açıldı, kadro takım + kral). `DM_GOD` artık
      hasar yolunda da en az 1 can bırakır (tick başı doldurma 10. kat vuruşlarında yetmiyordu, takım siliniyordu).
- [ ] **İlk kare maliyeti**: sanal makinede profillendi (7 Ara 2026): oyun başındaki uzun kareler kahraman pişirmesi değil,
      yüksek kademede yazılımsal `renderBloom` + `blitLightFull` (GPU'suz). Gerçek cihazda `?perf=1` ile yeniden ölç.
- [ ] **Kare ölçümü**: kare aralığı sayıları kalabalık sanal makinede ölçüldü; gerçek cihazda yeniden ölç (`?perf=1`).
