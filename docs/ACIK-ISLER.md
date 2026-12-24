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

## Dalga 18 (10 Ara 2026) — kapatılanlar

- **Sınıf teknikleri ve `check:power`**: güç modeli teknikleri sayar (`techBonus`, `MODEL.tech`); 1000/3000/5000 tabanında 114/114.
- **Büyücü tek hedef** (karar): Arkan Mızrağı tek hedef işini görüyor; basılı tutunca yüklenen ayrı yetenek girdi sözleşmesini
  bozar (basılı tutmak sürekli ateş), yapılmayacak.
- **Boss canı ölçeği** (karar): 1-2 ve 4 kişi süreleri bantta (Bekçi 55-62 sn, ara boss 63-79 sn, 4 kişi 1-2 kişinin
  0,90-1,14 katı). Tek ayar: 4 kişi final ağırlığı 7,5 → 6,8 (Karanmir 179 sn bandın kenarındaydı, şimdi 152-159 sn).
- **Modları kolaylaştırma** (karar): bantlar korunur (`check:power`, `check:bossfight` tasarım kararı); kolaylık iksir
  (Normal 1,15 / Kolay 1,4) ve can hakkıyla (Kolay 4) verildi, daha fazlası yok.
- **Zemin kalanları**: kapı yanı duvar yüzü ve tek karo sütun üstü yan eğimli (`[wall-pillar]`); çapraz oda köşeleri karo oyunu
  için olağan, gerçek çapraz duvar çizim + çarpışma sözleşmesini değiştirir — yapılmayacak.
- **Performans**: bench adres temizliği yüzünden oyuna giremiyordu (düzeldi); kare başına zorunlu yerleşim (`resizeCanvas`,
  nişan kutusu) ve pişirme geri okuması (`trim`) profilden düştü (`[perf-layout]`, `[perf-trim]`). Başsız tarayıcı yazılım
  çizimiyle (q=low): masaüstü 1× dövüş 48 fps, boss 32-38, kalabalık 15-19; yatay telefon 1× dövüş 30 (telefon düşük kademe sınırı),
  boss 24, kalabalık 18; 4× yavaşlatmada 4-19 fps. Kalan pay `drawImage` ve GPU'suz çizim: gerçek cihazda ölçülmeli.
- **Boss takım baskısı** (karar): `FIGHT_SEED` 1-5 ortalaması 5. kat %81, 8. kat %83 (bant %30-100); tek tohumda %102/%109
  8 koşuluk örneklemin gürültüsü, sayı değişmedi.
- **Durum akışı**: kesirli sayılar 1/1000 → 1/100 (`[frame-quant]`, 0,16 px); kalabalık akışı 1,34 → 1,21 KB/tick,
  `check:live` geçti.

## Dalga 19 (10 Ara 2026) — ekran görüntüsü denetimi

Masaüstü, yatay ve dik telefon; kat 5 ve 10; 4 kişi (3 bot); kart seçimi, dövüş, boss, duraklatma.

- **Kart seçimi başlığı** (`[pick-clear]`): Takım Hedefi / Uyum şeridi, hedef kenar işareti, dünyadaki ad etiketleri ve dik telefonda
  parti avatarları seçim sürerken çekilir; başlığın arkasında koyu taban.
- **Kenardaki yazılar** (`[text-edge]`): ad etiketi, eşya adı ve savaş sözü ekran kenarında kesilmez ("Bura…" → "Buraya").
- **Sis kahramanı örtmüyor** (`[fog-heroes]`): tek karo duvarın ardında keşfedilmemiş oda varken masaüstünde kahraman yarıya kadar
  karanlığa gömülüyordu; sis artık kahramanlardan önce çizilir (telefon yolu zaten böyleydi).
- **Duraklatma sekmeleri** (`[pause-tabs]`): dik telefonda 3 + 2 ızgara, "Erişilebilirlik" kesilmiyor.
- Not edilen, dokunulmayan: 4 kişilik telefon dövüşünde ad etiketleri sık (kamera geniş açıp etiketleri zaten sadeleştiriyor).
- **Dal seçimi telefonda** (`[branch-path]`): kartta "Şimdi · ustalık" ve etkisi; dik ekranda üç ince satır kontrol yayının üstünde,
  yatayda kart kalkan butonuna binmez. **Kart seçimi kahramanı örtüyor mu** (gerçek cihaz turundan): evet, dik ekranda örtüyordu —
  joystick tutulurken şerit solar ve dokunuşları geçirir (`[pick-steer]`). Seviye şeridi 1280×720'de ekran görüntüsüyle bakıldı, sığıyor.
- **Dokunmatik saldırı** (`[touch-attack]`): basış dokunma olayından gider (< 1 ms), basılı tutma 150 ms (sunucu tamponu içinde),
  erken basışın savuruşu tahminde bekleme dolunca başlar. Yazı fontu yalnız değişince kurulur (`[font-cache]`).
- **Karar — büyük haritanın temposu**: gezme yolu ~%19 uzadı (181 → 215 karo), ama temizlenmiş odalarda ve koridorlarda yol rüzgârı
  yürüyüşü ×1,3 hızlandırıyor (`TRAVEL_HASTE`), fazlası karşılanıyor; ek hız yok (sahibinin "koşu yok" kararı).
- **Karar — tek kişilik katlarda kuyu**: oda bütçesi biten küçük katta kuyu yalnız dinlenme odasının yerini alır (~%0-38); hazine
  odasının yerine koymak güç eğrisini bozdu, tuzak odası savaş odası sayılıyor. Kuyu 2-4 kişide her katta ~%55; böyle kalır.

## Dalga 20 (10 Ara 2026) — "puanları 10 yapalım"

- **Canavar uzuvları** (`[limbs]`): boyama gövde 8 dikey dilimde kendi afin dönüşümüyle; kollar, kanatlar, bacaklar aileye göre
  oynar, hazırlıkta geri çekilir, vuruşta uzanır. Kademe bütçesi 8/18/32 gövde, boss her zaman. Bench: kare süresi değişmedi.
- **Zemin sahneleri** (`[vignette]`): katın setinden 15 tür düz sahne (yosun, kırık döşeme, birikinti, ağ, liken, sayfalar, kül…).
- **Dövüş dansı** (`[spacing-dance]`): yakın dövüşçüler bekleme sırasında kahramanın çevresinde yan adım atar (18 sn'de ~370°).
- **Boşta yaşam** (`[idle-life]`): fark etmeyen canavar durur, bakınır, yuvasının çevresinde dolaşır; nöbetçiler artık donuk değil.
- **Kuşatma kalabalığı** (`[perf]`): oda ışığı dolgusu ve dünya yazısı font ayrıştırması; render p99 32 → ~20 ms.
- **Buğulu zemin** (`[fire-clear]`): Ateşin Kalbi ve Derinlikler'de aşınma dokusu hayalet ikinci desen bırakıyordu; sahne
  pişirme kutusu dar olduğu için parça sınırında düz dikiş vardı.
- **Takım dövüşünde okunurluk**: zehir ve buz gövdeyi soldurmuyor, yalnız rengini değiştiriyor (`[status-hue]`); seviye kartı
  perde kartının altına iniyor (`[beat-slot]`); arkadaşın ad etiketi senin gövdenin üstünde çizilmiyor (`[tag-body]`); canavar kahramanı
  fark edince kısa bir sıçrama yapıyor (`[alert-hop]`).
- **Ekran turu (masaüstü + telefon, boss)**: temizlenmemiş oda kapısında tek kor havuzu (`[door-ember]`), Ateşin Kalbi sis altı
  siluetleri sakin (`[fog-umber]`), hasar sayısı yerel ad etiketini örtmüyor (`[num-pill]`). Bench yatay telefon boss p99 ~11 ms.
- **Kalan piksel çizimler ve menüler**: kahraman durum işaretleri, landing alev/mangal/takım üçgeni, menü meşaleleri ve hız
  simgesi vektör (`[status-vector]`, `[menu-vector]`); lobi düğmeleri tek boy; kapı korunun oku geniş kapıda yana bakıyordu, artık
  odanın içine. Dükkân ve kat geçişi başsız tarayıcıda gezildi (rehber rotasını izleyen betikle): altın simgesi, geçiş meşaleleri;
  boss düşünce takımın seviye madalyaları küçüldü (`[ally-level]`), seviye kartı takım çiplerinin altına iniyor. Dik telefonda aynı akış: sağ sütunun çipleri boss çubuğunun Büyük masaüstünde (≥1600×860) HUD ×1,25, ≥2300×1250 ×1,5 (`[hud-scale]`); pencere açıkken perde kartı gizli (`[banner-modal]`); sınıf seçiminde "X seçti" köşe çipi (`[cs-taken]`).
  altından başlıyor (`[boss-side]`), seviye kartı ince şerit.
- Tahmin (gerçek cihazda oynanmadı): Animasyon 8 → 9, Görsel 8 → 9, YZ 8 → 9; ötekiler 8. 10 için kalan: gerçek cihaz ve
  gerçek co-op turu (sahibinin elinde), canavar başına kendi animasyon karesi olan çizimler (boyama tek resim).

## Dalga 21 (10 Ara 2026) — sahibinin oturum listesi

- **Sürüm geçişinde sefer sürer** (kat başı kaydı) ve **Windows'ta ani kararma** (`[no-blackout]`: kademe değişimi kare tuvalini çizimin ortasında siliyordu).
- **Kat inişi filmi** (`[descent-film]`, `[floor-title]`): kuyuya düşen kamera, iniş vuruşu ve sesi, yazılar inişe bağlı.
- **Boss'a kilitlenme** (`[lock-on]`, T) ve zıt yön tuşlarında son basılan kazanır (`[socd]`).
- **Boss dövüşü**: kararma örtüsü, kırmızı flaş ve renk derecelendirmesi kalktı (`[boss-bright]`), faz geçişi dünyada; denge çubuğu boss çubuğunda (`[poise-hud]`).
- **Daha zorlu sıradan canavarlar** (`[mob-tough]`): kat başına can +%10-25; tek kişi oda kaybı 1-3. kat ~%10-12, 8-10. kat ~%21-24.
- **Takla, yetenek ve vuruş animasyonları** (`[roll-anim]`, `[skill-fx]`, `[hit-fx]`): sınıf mührü, dönen top takla, sınıfa özel isabet işareti.
- **Antrenman ve Düello 1v1/2v2** (`[training]`, `[duel]`): kuklalar, anlık sınıf/seviye/silah/tılsım paneli; raunt, daralan halka, botlar.

## Dalga 22 (10 Ara 2026) — sahibinin oturum listesi

- **Seferine dön** (`[rejoin]`), **sunucudan düşmeme** (`[stable]`), **üyelik ve geçmiş maçlar** (hesap API'leri, `check:account`).
- **Herkese ayrı sınıf** (`[unique-class]`), seçmeyene rastgele boş sınıf; lobide chibi portre.
- **Mana zamanla dolar** (`[mana-regen]`: taban + sakinlikte yüzde dolum), **kaldırma H tuşu** (`[revive-key]`: erim 2,6 karo, istem, söner değil yavaşça düşer).
- **Boss canı** (`[boss-hp-cut]`) kesildi, mana dolumuyla birlikte 3 tohumda bantta yeniden ayarlandı; vuruş işareti (`[hit-fx]`), düello seçici sınıf seçiminde.

## Dalga 23 (10 Ara 2026) — "her şey daha iyi olmalı"

- **Ağır ve öldürücü saldırılar** (`[heavy-tell]`): sunucunun ağır vuruş ölçüsüyle (`isHeavyTell`) çift kenar, son %30'da kırmızı-beyaz
  nabız, saldıranın başında uyarı üçgeni (ad etiketine binmez), vuruş anı parlaması ve kendi uyarı sesi; sıyırma vuruşları sade.
- **Patlayacak şeyler** (`[blast-read]`, `renderer/BlastFx.ts`): fitilci ayağında gerçek patlama yarıçapı, hızlanan yanıp sönme + bip,
  son 150 ms beyaz; kurulan bombalar tick'ler arasında akıcı; patlama halkası, kıvılcım, is izi; Barut Kalpli ölüm halkası.
- **Merdiven sütunu** (`[beacon-bright]`) görüldü ve güçlendi.
- Açık: gerçek cihazda ve kalabalıkta (birden çok fitilci, sakin kare) bakılmalı; sesler kulakla dinlenmedi; sıradan canavar
  telegraflarının zemin noktası payı (`GROUND_OFFSET`) olmadan çizildiği not edildi (~8-11 px kayma olabilir), ölçülmedi;
  `game:elite_explosion` olayının istemcide dinleyicisi yok.

## Dalga 24 (22 Ara 2026) — görsel dalga, ekran turu, ajanlar

- **Canlı zemin** (`[floor-life]`), yumuşak ışık sütunu, söz kalabalığı sınırı, Türkçe harfleri tam oyun içi başlık yazısı.
- **Arayüz**: duraklatma menüsü beş yarı boş sekmeden üç dolu sekmeye (`[pause-settings]`), telefonda perde kartı şerit, yatayda sınıf
  seçimi tek sıra, bulmaca kartı ekran dışına taşmıyor, dokunma alanları 44 px, dal kartlarında kendi simgeleri.
- **Landing ve yan sayfalar**: modlar kart duvarı, boss'suz katlarda canavarlar, manifesto boyaması, künye / 404 / hata sayfaları.
- **Araçlar**: `npm run tour`, `visual-audit` skill'i, üç ajan, commit koruma kancası; `check:docs` skill ve ajan künyelerini de sınar.

Puanlar (ekran görüntüsü, denetim ve kod; **gerçek cihazda oynanmadı**, 10 yalnız orada verilebilir):

| Başlık | Önce | Şimdi | 10 için eksik |
|---|---|---|---|
| Görsel (zindan) | 9 | 9,5 | gerçek ekranda okunurluk |
| Animasyon | 9 | 9 | gerçek kare hızında his |
| HUD | 8 | 9,5 | gerçek parmakla deneme |
| Landing ve sayfalar | 8 | 9,5 | gerçek telefonda kaydırma |
| Yapay zekâ | 9 | 9 | insanlı co-op |
| Eğlence, ustalık, vuruş hissi | 8 | 8 | insan oyuncu |
| Zorluk, bosslar | 8 | 8 | insan oyuncu |
| Kamera, co-op | 8 | 8 | 4 kişilik gerçek oyun |
| Kararlılık | 8 | 9 | canlıda uzun oturum |
| Performans | 8 | 8 | gerçek telefon ölçümü |
| İçerik, hikâye | 8 | 8,5 | perde içi ara anlar |
| Belgeler ve araçlar | 8 | 9,5 | — |

## Dalga 25 (22 Ara 2026) — telefonda oynanabilirlik ve ilk açılış

- **Telefonda etkileşim** (`[touch-interact]`): sunak, kuyu, meydan ateşi, olaylar, çatlak duvar ve bulmacalar telefonda kullanılamıyordu; düğme artık
  hepsinde, fiiliyle çıkıyor. Kural 5000+ noktada gerçek sunucuyla karşılaştırılıyor.
- **İlk açılış** (`[first-paint]`, `[chunk-retry]`): "Bağlantı Koptu" ekranı ilk HTML'den geliyordu. 403'ler Vercel'in varsayılan güvenlik duvarının
  veri merkezinden gelen başsız tarayıcıyı sınaması (`x-vercel-mitigated: challenge`; projede özel kural yok), kod hatası değil. Parça inmezse sayfa kendini yeniler.
- **Menzil** (`[foot-reach]`), dik telefonda ipucu / olay / sonsöz yerleşimi, eski perde kartı, geçiş rengi.
- **Araçlar**: tura `shop`, `victory`, `duel`, `horde` sahneleri; `DM_BOSS_ROOM=2` merdivenin yanında başlatır.

Puanlar (yine ekran görüntüsü, denetim ve kod): HUD 9,5 (telefon oynanabilirliği düzeldi), Kararlılık 9, İçerik 8,5; diğerleri dalga 24 tablosundaki gibi.
8'de kalanlar (his, zorluk, co-op, performans) insan oyuncu ve gerçek cihaz ister.

## Dalga 26 (22 Ara 2026) — kare hızı ve küçük telefon

- **Stil yükü** (`[calm-style]`): hazır yeteneklerin dönen parıltısı ve nabızlar her karede stil hesabı yaptırıyordu. Aynı sahnede (masaüstü,
  4x yavaş işlemci, üretim derlemesi, ikişer koşu) stil işi ~160 → ~89 ms/sn, yazı tipi ataması ~107 → ~46 ms/sn, ~18 → ~28 fps.
  Yazılım çizimli başsız tarayıcı ölçümüdür, gerçek cihazın mutlak değeri değildir.
- **Küçük telefon** (`[small-phone]`): tura 360×640 `small` cihazı ve `KESIK-DUGME` ölçümü; duraklatma, dükkân, tılsım, bulmaca, kat başlığı düzeldi.
- **`check:styles`**: pahalı sonsuz animasyon ve ölü CSS denetimi; `globals.css` 659 → ~258 satır (kullanılmayan 40 sınıf).

Puanlar: Performans 8 → 8,5 (ölçülen kazanç; gerçek telefonda denenmedi), HUD 9,5; diğerleri değişmedi.

## Dalga 27 (22 Ara 2026) — çalışmayan ayarlar, oyun kolu, titreşim, boss eğrisi

- [x] **Ayarlar oyuna ulaşmıyordu** `[engine-life]`: sarsıntı, ekran parlaması, azaltılmış hareket, yüksek karşıtlık. Motor her duraklatmada
      baştan kuruluyordu; iki duraklat-devam: 6 kurulum → 1, ayar korunuyor. Kalite kademesi katlar arasında hatırlanıyor.
      Kayıtlı grafik kalitesi de açılışta uygulanmıyordu; varsayılan artık Otomatik, menüdeki açıklamalar gerçek kare sınırlarına uyuyor.
- [x] **Oyun kolu** `[pad]`: sağ çubukla nişan, tetikler, kilit, harita, duraklat, kart seçimi, menülerde gezinme, ekranda kol düğmeleri.
      Çapraz yürüyüş kolla %30 yavaştı. Sahte kolla tarayıcıda denendi; gerçek kolla denenmedi.
- [x] **Titreşim**: Bitiriş, Kusursuz Kaçış, Savuşturma, boss çarpması; kol motorları; sarsıntı 0 ise dokunmatik de susar.
- [x] Boss çarpması sarsıntısı 0,16 ms yazılmıştı, hiç görülmüyordu.
- [x] **Tek kişi boss eğrisi** `[solo-rise]`: son boss'lar ilklerden kolaydı; kayıp artık yükseliyor, yeni bant `check:bossfight`.

Puanlar: Vuruş hissi 8 → 8,5, Zorluk/bosslar 8 → 8,5, Performans 8,5 → 9 (duraklatma ve boss girişinde yeniden kurulum yok), Kararlılık 9;
diğerleri değişmedi. Gerçek cihaz, gerçek kol ve insan oyuncu bekleniyor.

## Dalga 28 (22 Ara 2026) — perde içi ara hikâye anları

- [x] **Köz Anıları** `[memory]`: 1-10. katın her birinde geçmişten kısa bir sahne (iki kişi, son söz kahramanın), oyunu durdurmadan; Keşif
      Defteri'nde yeni bölüm, haritada simge, ses ipuçları, ekran okuyucu satırı. Ayrıntı `rules/world.md`, denetim `check:floors`, `check:audio`.
- [x] Arin her kattan sonra başka bir şey söylüyor (eskiden perde başına tek söz).
- [ ] Sahne sırasında gerçek oyuncunun durup dinleyip dinlemediği ve hızı (~18 sn) insanla denenmedi.

Puanlar: İçerik/hikâye 8,5 → 9; diğerleri değişmedi.

## Dalga 29 (22 Ara 2026) — düello dengesi, hasar toplamları, anı sahnelerinin gözle turu

- [x] **Düello**: Simyacı üç tohumda da öndeydi (%61, 58, 66), bir tohumda Büyücü %29 ile bandı kırıyordu; `classTaken.alchemist` 0,47 → 0,53,
      dört tohumda (`DUEL_SIM_SEED` 7100-7400) 5/5 denetim, Simyacı ortalaması %55, Büyücü %53.
- [x] **Birleşen hasar toplamı hedefini izliyor** `[dmg-anchor]`, ekran kenarında kesilmiyor.
- [x] On katın Köz Anısı sahnelerine gözle bakıldı; yol işareti artık figürlerin üstüne binmiyor.

## Dalga 30 (24 Ara 2026) — tam tarama: dövüş, bosslar, oda akışı, HUD, yeni içerik

Sahibi: "oyunu çok kapsamlı şekilde tara … iyileştirme döngüsüne gir, oyuna puanla", "eski bölümleri de tarayıp iyileştir".

- [x] **Dövüş girdisi**: E/C/F/Q tamponu (`[input-buffer]`), ölü ya da sersemken yetenek harcanmaz, dört yuvada "Mana Yok" + ret sesi,
      boşa giden yeteneğin beklemesi kısmen geri gelir; kilit ve nişan düzeltmeleri.
- [x] **Adil bosslar**: Selvira'nın toplu ağı telegraflı (`[web-tell]`), tavandan iniş ve arkaya atlayışlar duvarın ardına düşmez,
      Dorvan ve Taş Bekçi takımda geri safa ilk fazdan uzanır (`[reach-open]`), sıradan yakın dövüşçüler bir kahramana aynı anda en çok üç
      (`[attack-token]`); 5. kat takım boss payı yeniden ölçüldü.
- [x] **Oda akışı**: hazır basışı yalnız sınıf seçiminde, dönüşte hazır/dükkân/takım sayaçları yeni kimliğe taşınır (`[rekey]`), aynı ad
      "Ad 2", uzaktaki oyuncu dükkânı ve sefer sonunu kilitlemez.
- [x] **Ekran turu**: kapıda bekleyen boss kadrajda (`[boss-door]`), boss fazında kart şeridi kendiliğinden açılmaz, 360 px telefon
      sütunları, tost ve koç taşmaları, boss çubuğunda "Denge %N", vektör elit tacı, vuruş donması sonrası sıçrama (`[hitstop-hold]`),
      dükkân ve boss kapısı sesleri, liderlik süzgecinde arena modları yok.
- [x] **Kat kimliği**: 4, 9 ve 10. katın kendi kadrosu; **iki yeni canavar** Taht Muhafızı (mızrak şeridi) ve Yıldız Ruhu (çöken halkalar).
- [x] **Merdiven Çağrısı** (`[stairs-gather]`): dağınık takım alt kata sürüklenmez, 6 sn geri sayım.

Doğrulama: `npm run check:full` 39/39, `check:live` 2/2, `npm run build` + `build:server`, `npm run tour` (78 sahne; bulgular yalnız yerelde
veritabanı olmadığından gelen bağlantı hataları ve liderlikte yana kayan süzgeç şeridi), `check:power` üç tohum tabanında.

**Puanlar (dalga 30 sonrası; kod, denetimler ve başsız tarayıcıyla, gerçek cihazda oynanmadan)**: Eğlence 8,5 · Ustalık 8,5 · Zorluk 8,5 ·
Bosslar 8,5 · YZ 8,5 · Vuruş hissi 8,5 · Animasyon 8 · Görsel 8 · Kamera 7 · Co-op 8,5 · Kararlılık 9 · Performans 8 · İçerik 9 ·
Hikâye 8 · HUD 7,5 · Telefon 6,5 · Landing 8 (HUD, kamera ve telefon bağımsız ekran denetçisinin puanlarına göre aşağı çekildi). Hiçbiri 10 değil; aşağıdaki açıklar kapanmadan "kusursuz" denmez.

Dalga 30'dan kalan açıklar:
- [ ] Yalnız üç zemin/duvar doku takımı var (perde başına bir; `renderer/PaintedWorld.ts`): katlar renk ve süsle ayrışıyor, taşın kendisi aynı.
- [ ] Boss arenalarında zemin öğesi yok (sütun, tuzak, kırılabilir kapak): dövüşler boş dikdörtgende geçiyor.
- [ ] Yeni oda türü eklenmedi: sıradan odalar zaten takviye dalgası alıyor, "Pusu" ayrı bir tür olarak fark yaratmazdı; gerçekten farklı
      bir oda (eskort, kaçış, anahtar taşıma) tasarım kararı ister.
- [ ] Geç katılım (sefer başladıktan sonra odaya girme), AFK algısı ve ruh için seyir kamerası yok.
- [ ] Saldırı pozu silahın bekleme süresine oranlı değil; ikiz görselli canavar çiftleri duruyor.
- [ ] Merdiven Çağrısı gerçek iki insanla denenmedi (yalnız `check:coopsys`).
- [ ] **Ekran denetçisinin kapanmayan bulguları** (24 Ara 2026, 250 görüntü; denetçinin puanları HUD 6 · menüler 8 · zindan görseli 8 ·
      kat çeşitliliği 8 · kamera 6 · telefon 5, düzeltmelerden önce): yatay telefonda ve masaüstünde boss çubuğu ile sayı satırı boss'un
      üstünde kalıyor (kamera boss odasında çubuğun altına inmiyor); dik telefonda üst bant ekranın %37-46'sı; yatay dükkânda başlık ve
      Arin'in sözü yol kartlarını aşağı itiyor; düello girişinde "Düello 1v1" üç kez yazıyor; hasar sayısı ad etiketinin üstüne binebiliyor;
      kral katında "Buradan Başla" etiketi sol üstte HUD'un altında görünüyor (neden orada olduğu bulunamadı).
- [ ] **Tur betiği**: `victory` sahnesi zafer ekranına ulaşmıyor, `boss` sahnesi dövüşe girmiyor; ölçüm HUD-HUD ve HUD-tuval çakışmalarını
      yakalamıyor (denetçinin 12 bulgusunun hiçbiri `rapor.json`'da yoktu); Next geliştirme rozeti sol altı örtüyor.

## Açık Kalanlar

- [ ] **Gerçek cihaz turu** (hepsi başsız Chromium'da, emülasyon ve yazılım çizimiyle denendi; gerçek telefonda, 144/240 Hz
      ekranda ve Render sunucusunun gerçek gecikmesiyle oynanmadı): telefon kare süresi ve ısınma (`?perf=1&quality=high`,
      `[crisp]` telefonu 3× çiziyor), ilk karelerde takılma, pişirme süresi (zemin, sandık açılışı, `tintGround`); akıcılık
      (yerel tahmin, takla, kamera, ince kaydırma, kare hızı bağımsızlığı); sınıf tekniklerinin hissi ve yazı sıklığı, Simyacı
      ve Büyücü hissi; dokunmatik saldırının gerçek parmakla hissi (`[touch-attack]`); sinematikler ve kat geçişi kuyusu
      telefonda; 4 kişilik gerçek co-op boss dövüşünde kalabalık ve savaş sözleri. Kuşatma 17. dalga başsız telefonda ~27 fps. Profil (10 Ara 2026, `bench --profile`, 1×): render p50 ~6 ms, zamanın ~%80'i
      yazılım çizimi (`(program)` ~630 ms/sn + `drawImage` ~180 ms/sn), JS payı ~%20 — tavan başsız ortamın, gerçek GPU'lu telefonda ölçülmeli.
      Bu madde yalnız sahibinin elinde, gerçek cihazda kapanır; emülasyonda ölçülebilen alt maddeler dalga 19'da kapatıldı.
- [ ] **Düello dengesi insanla**: `DUEL_TUNING.classTaken` yalnız bot-bot maçlarıyla ayarlandı ve aralığı çok açık (Okçu 3,1,
      Büyücü 2,98, Savaşçı 1,71; Haydut 0,38, Simyacı 0,53, Şifacı 0,41). Gerçek oyuncularla yeniden ölçülmeli (`check:duelsim`).
- [ ] **Düşük cihazlarda akıcılık** (sahibinin isteği, 10 Ara 2026): en dip basamak (`lowFloor`: düşük kademede 2× çizimden 1×'e,
      `Quality.ts`) ve dünya yazısı tek geçişte yayında; kazanç başsız benchte ölçülemedi (yazılım çizimi baskın), gerçek telefonda bakılmalı.
      **Her cihazda akıcılık turu** (10 Ara 2026, sahibi: "performans iyileştirmelerini hala yapmamız lazım cihaz her cihazda çalışabilir ve
      kusursuz takılmadan olmalı"; `[slow-device]`, `[bake-pool]`, `[bake-lean]`, `[lean-hud]`, `[font-ref]`, ayrıntı `rules/rendering.md`).
      Bulunan asıl hata: kademe yöneticisi 250 ms'den uzun her kareyi takılma sayıp atıyordu, 3-8 fps cihazda kademe ve en dip basamak hiç
      inmiyordu (orta kademede 3 fps'te takılı kalıyordu). Ölçüm: `npm run bench` başsız Chromium, CDP CPU yavaşlatma, 4 kişi (`bots=3`),
      eski kopya (`--root`) ile sıra sıra; makine paylaşımlı ve yazılım bileştirmeli, mutlak sayılar telefonu temsil etmez, aynı ayarın
      iki koşusu arasında ±%40 oynuyor. Oturmuş durum (22 sn ısınma, 10 sn ölçüm):

      | Sahne | Cihaz | CPU | Kademe önce → sonra | fps önce → sonra | kare arası p50/p95 ms önce → sonra | render p50 ms önce → sonra |
      |---|---|---|---|---|---|---|
      | 1. kat kalabalık | iPhone 13 (390×844, dpr 3) | 6× | orta (takılı) → düşük + dip | 3,2 → 9,8 | 317/417 → 83/167 | 50 → 13 |
      | 1. kat kalabalık | Android (360×740, dpr 2) | 6× | orta (takılı) → düşük + dip | 3,6 → 9,2 | 283/333 → 83/217 | 48 → 12,5 |
      | 5. kat kalabalık | Android | 6× | düşük → düşük + dip | 8,8 → 10,1 | 100/200 → 83/217 | 12,9 → 11,2 |
      | Kuşatma dalga 17 | Android | 6× | düşük → düşük + dip | 3,4 → 3,0 | 317/400 → 333/467 | 40 → 52 |
      | 1. kat, 1× masaüstü | 1440×810 | 1× | — | 53 → 51 (60 sınırlı) | 17/33 → 17/33 | render p95 12,3 → 8,6 |

      Kısa ısınmada (6 sn + 8 sn) yeni kopyanın ölçüm penceresi dip basamağa geçişe denk gelir (kare tuvali yeniden boyutlanır, kahraman ve
      zemin yeni yoğunlukta pişer): o pencerede render p95 300-600 ms kareler görülür, ortalama fps karışık (12 ayarın 7'sinde daha iyi, 3'ünde daha kötü, 2'sinde aynı).
      Bu tek seferlik geçiş maliyeti gerçek cihazda da ~1 sn takılma olarak hissedilebilir. Geçiş yumuşatıldı (`[rescale-spread]`: eski parçalar
      gerilerek çizilir, karede bir parça yeni ölçekte pişer; 6× Android'de geçiş karesi 250-745 → 43-130 ms, Kuşatma p99 432-1291 → 160-300 ms). Açık: (2) 6× Kuşatma'da kazanç yok (boyama baskın); (3) gerçek GPU'lu telefonda (iPhone Safari dahil)
      ölçülmedi, ses senkronunun `stateFeed.onPublish`'e taşınması kulakla, köşe haritasının taban önbelleği gözle denetlenmedi.
- [x] Antrenmanda çağrılan canavar iki kez ölçekleniyordu (can karesi alınıyor, tek kişi/takım saldırı ölçeği siliniyordu); tek geçiş,
      `check:training` "çağrılan canavar bir kez ölçeklenir".
- [x] Düello takım seçici yalnız lobideydi: sınıf seçiminde de ekibin satırında şerit, "Hazırım"a dek değişir, sonra kilitli (`[duel-team-cs]`,
      `check:duel` "Sınıf seçiminde takım"); 1280×720 ve iPhone 13 dik/yatayda görüldü.
- [x] Merdiven ışık sütunu (`[start-goal]`) ekran görüntüsünde görüldü (`DM_START_FLOOR=1 DM_BOSS_ROOM=1`); soluktu, `[beacon-bright]` ile güçlendi.
- [x] Görüntüde doğrulandı (antrenmanda, kanvas kare dizisi): altı sınıfın isabet işareti (`[hit-fx]`), Simyacı C buzu ve F mührü + fitilli
      karışım, Şifacı E/C/F mühürleri. Bozuk bulunmadı; başsız tarayıcı ~3 kare/sn yakaladığı için kısa ömürlü işaretlerin akışı (ör. Simyacı
      C mührü, 480 ms) gerçek cihazda bakılmalı. Telefonda arena HUD'u (`[arena-phone]`): kukla tablosu, skor, afiş, seriliş akışı ve düello ruh
      kartı düzeltildi, arenada "Başlangıç" yazısı kalktı.
- [ ] **Hesap akışı canlı veritabanıyla denenmedi** (`check:account` sahte havuzla geçiyor); Neon'da tablolar ilk istekte kurulur, canlıda kayıt/giriş/profil denenmeli.
- [x] Seferine dönüşte perde kartı yeniden çıkmıyor (`actShownInRoom`, tarayıcıda yeniden yüklemeyle görüldü); düelloda teklif "Raunt Armağanı";
      Simyacı F şişesi vektör (`[brew-vector]`); eğitimde kaldırma tuşu (H) yazıyor.
- [ ] Kuklalarda hasar sayılarının üst üste binmesi yeniden üretilemedi (Okçu ile antrenmanda sayılar temiz); görülürse ekran görüntüsüyle bakılmalı.
