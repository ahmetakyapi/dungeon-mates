---
paths:
  - "src/components/game/**"
  - "src/app/game/**"
  - "src/styles/game-ui.css"
  - "src/styles/floor-ui.css"
  - "src/styles/mode-ui.css"
  - "src/components/fx/**"
---

# HUD ve oyun içi ekranlar

Yeni HUD parçası eklerken adım adım: `add-hud-element` skill'i. Metin kuralları kök `CLAUDE.md` → Türkçe Metin.

## HUD sadeliği

Dövüşte (yakında uyanık canavar ya da boss fazı; son canavardan ~2,5 sn sonra biter) HUD
`html[data-dm-combat]` koyar: mücadele listesi ve kat hedefinin ayrıntısı çipe katlanır, koç ipucu gizlenir
(`game-ui.css`). "Oda N/M" yalnız yerel kahramanın o kattaki ilk girişinde, küçük ve üstte, boss'ta ve
telefonda hiç (sayı haritanın "girilen oda" sayısı). Takım arkadaşı duyurusu ("X düştü!") solda parti
çerçevelerinin altında, sol sütunun akışında (`dockExtra`: karar çipi ve `BuildPickChip` ile üst üste değil, alt alta; eskiden
%36'da mutlak konumluydu ve kart seçimi çipinin üstüne biniyordu); kat notları masaüstünde kat başlığının hemen altında, küçük çip, ~3 sn'de solar, en çok
iki tane, dövüşte daha soluk (merkez oyun alanına girmez; yatay telefonda iki kontrol arasında, koç ise kat başlığının altında). Kat hedefi ayrı
bir not olarak çıkmaz: izleyicideki hedef çipi kısa süre parlar (`data-fresh`). Bağlam koçu masaüstünde altta.
Kat girişi başlığı yatay telefonda tek satır, küçük, kurallar çipsiz ve daha erken (3,6 sn; sayaç kat geçişi / yükleme perdesi kalkınca başlar, `[floor-title]`) katlanır.

Yere düşme / ruh (`HUD.tsx` → `DownedCard`): geri sayım halkalı küçük kart; masaüstünde aksiyon çubuğunun üstünde,
telefonda tek satır (yatayda iki kontrol arasında altta, dikte üst sıranın altında) — oyun ortasını ve haritayı örtmez.
Yatay telefonda orta sütun oyuncu çerçevesi ile harita grubunun arasındadır (haritanın altına kaymaz), hedef çipi yalnız adı.

**Geçici kart yuvası**: HUD üst bandın bittiği yeri `<html>`'e yazar (`useHudBand` → `--hud-tc-end` orta sütun,
`--hud-band-end` bütün üst sıra); kat notları, Kayıp Sayfa, "Oda Temizlendi" (`.gh-cleared`), koç ve yatay telefon
tostları bunun altına oturur (boss çubuğu/harita üstüne binmez). Telefonda (`FloorNotes` → `useCompactSlot`) tek yuva:
sayfa ve çipler kuyrukta sırayla (yatayda iki kontrolün arasında altta, dikte üst bandın hemen altında; sayfa metni
kırpılır, tamamı Kodeks'te); her not bir kez işlenir (modül düzeyinde `WeakSet`, yeniden bağlanınca tekrar çıkmaz) ve
süresi dolunca kalkar. Dar yatay telefonda (≤699 px) çerçeve ve harita küçülür, orta sütun sınırları `--tc-l/--tc-r`.
Kat adı telefonda ikinci satıra iner (kırpılmaz). Koç kartı yatay telefonda orta sütun genişliğinde `width: fit-content`
(eskiden `max-content` sağ sınırı aşıp hedef çipinin üstüne biniyordu); dar yatayda (≤699 px) sol ikon sütununun yanına kadar
uzanır, küçük ve iki satır; dik telefonda tam genişlikte kontrollerin hemen üstünde (R istemiyle çakışırsa bir basamak yukarı).
Koç kartının kamera güvenli alanıyla ilişkisi (`hudBand.card`): `.claude/rules/rendering.md` → Kamera.

**Harita** (`hud/Minimap.tsx`, `game/minimap/MinimapModel.ts`, `[guide]`): görülen temizlenmemiş oda kor-kırmızı dolgu,
nabız atan kenar çizgisi ve pençe izi rozeti (`uncleared`; canlı sayı omzunda küçük kabarcık); girilip temizlenen oda sakin,
koyu, küçük yeşil onay (`cleared`); boss odası ve merdiven kendi rozetleriyle. Rehberin rotası (`game/guide-state.ts`) görülen
zeminde nokta dizisi; köşe penceresinin kenar oku rehberin hedefine (oda → boss kapısı → bütün odalar bitince merdiven; eskiden
merdiven görülür görülmez, odalar bitmeden merdiveni gösteriyordu). M penceresinde "Yön İşaretleri" anahtarı ve "Temizlenmemiş
Oda / Temizlenen Oda / Sıradaki Hedefe Yol" açıklamaları. Köşe kutusu her ~0,8 sn `hudBand.map`'e yazılır.
**Görünüş** (8 Ara 2026, sahibi: "minimap çok daha görsel ve premium olsun"): koyu parşömene mürekkeple çizilmiş kâşif haritası.
Odalar karo karo değil, "karo iskeleti" (karo merkezleri komşularına bağlanır, yuvarlak uçla geniş çizilir; 2×2 bloklar ve tek basamaklı
çaprazlar kapatılır) ile yumuşak köşeli şekil: mürekkep kenar + gölge, içte ince açık kenar, durum tonunda üstten aydınlık degrade
(bulunduğun oda açık parşömen, temizlenmemiş kor-kırmızı, boss koyu kırmızı ve büyük mühür, özel oda kategorisinin renginde, temiz
oda sakin, görülüp girilmeyen kâğıda solmuş + kesikli çerçeve). Koridorlar daha dar mürekkep yol, kapı ağzında odanın çizgisini açar;
oda ve koridorun çevresinde taramalı kaya bandı; kapılar pirinç çizgi; lav/su parlak çekirdekli havuz (lav koyu kabuk + ince erimiş altın damar — `[map-lava]`, 10 Ara 2026: eski pas rengi temizlenmemiş odanın kor dolgusuyla aynıydı, lav katında havuzlar oda sanılıyordu); hepsinin üstünde kâğıt
dokusu. Rozetler mum mühür (mürekkep halka, pirinç halka, kubbeli renk diski; `icons.ts` → `drawBadge` boyut/durum başına pişirilmiş
tuval, açıklamadaki SVG `MapBadge` aynı). Her karede: önbellekli kâğıt zemin + ince harita çizgileri, kahramanın çevresinde kor ışığı,
gidilmemiş geçitlerde parlayan kor, temizlenmemiş odada nabız atan köşe parantezleri, rehber rotası noktalı mürekkep iz, takım beyaz
halkalı parlayan iğne, yerel kahraman bakış konisi + ok. Kare yolunda ayırma yok (gradyan/desen/sprite önbellekte); statik katman
`model.version` ile önbellekte (masaüstü katman ~1-9 ms, yalnız sürüm değişince).
**M penceresi kesiti** (`[map-fit]`, 10 Ara 2026; büyük haritalarda): pencere bütün katı değil takımın gördüğü yeri çerçeveler
(5 karo pay, en dar katın %45'i ya da 26 karo), öbür eksende pencerenin en-boy oranına kadar katın daha fazlasını gösterir
(`fitSpan`, `widenSpan`; kat sınırının dışına taşmaz). Eskiden 68-96 karoluk katta kat başında keşfedilen iki oda sol üstte minicik
kalıyordu. **Renk güvenli harita** (`[map-cb]`, "Yüksek Kontrastlı Uyarılar" açıkken): temizlenmemiş oda ve boss odası mavi-mor
(`EMBER_ROOM_SAFE`, `BOSS_SAFE`), işaretler turuncu kalır — eski turuncu güvenli tonlar deuteranopide parşömenin haki rengine
düşüyor, temizlenmemiş oda bulunduğun oda gibi okunuyordu (benzetimle bakıldı).

**Kat hedefi satırı** (`hud/FloorHeader.tsx`, `[start-goal]`, 10 Ara 2026, sahibi: "oyundaki başlangıç ve hedef çok daha iyi ve belirgin olmalı"):
kat başlığının hemen altında her zaman görünen renkli çip: "Hedef Odaları Temizle · N oda kaldı" (turuncu) → "Boss Kapısına Git" / "Boss'u Yen"
(kırmızı) → "Merdivene İn" (mavi); sıra rehberinkiyle aynı (`GameGuide`). Değişince parlayarak gelir, dövüşte soluk, kat girişi başlığı
sırasında gizli; arena, Kuşatma ve Boss Koşusu'nda yok. Telefonda "Hedef" sözcüğü düşer, 13 px (dikte mücadele çipinin altına giriyordu).

Takım kararları (`CoopDock`) ve bekleyen kart seçimi çipi (`BuildPickChip`) sol sütunda: `.claude/rules/coop.md`.

**Telefonda dövüşte geçici kartlar** (`html[data-dm-combat]`): Kayıp Sayfa telefonda dövüş sırasında kart değil, kat notu
yuvasında tek satırlık çip ("Kayıp Sayfa · {başlık} · Defterde", `FloorNotes` → `lore.chip`, yuvaya girerken bir kez karar verilir;
tamamı Keşif Defteri'nde). Takım Odası kartı ("Eş Kollar", "İkiz Mühür") telefonda dövüşte tek satır: ikon + ad + ilerleme
(`coop.module.css` → `.roomCard`), kural ipucunda ve dövüş bitince geri gelir.

**Dik telefonda sıkı üst bant**: harita 88 px; ritim/zincir (`MoveHud`) sol sütunun dibinde değil joystick'in hemen üstünde
(`.gu-hud-move`, `--touch-joy-h`; sütunu ekranın ortasının altına uzatıyordu); dövüşte kat başlığı, Takım Hedefi ve mücadele
çipi çekilir (kat hedefi ve boss çubuğu kalır). Bant dövüşte ~%40-56'dan ~%29-34'e indi. Sağ sütunun çipleri (kat hedefi, Takım Hedefi, Güç Küreleri) boss çubuğu ve faz kartının altından başlar (`[boss-side]`, HUD → `--tr-push` haritanın alt payı; 10 Ara 2026: "Kırılmayan Zincir" çubuğun sayılarının üstüne biniyordu).

**Boss fazında takım şeridi** (`CoopStrip` `fold`, `[boss-fold]`): orta sütunda boss çubuğu ve faz kartı var, şerit altına
çip yığmaz. Telefonda (iki yönde) Takım Hedefi orta sütundan çıkar: sağ sütunda mücadele izleyicisinin altında küçük çip
(`CoopGoalSide` → HUD `sideExtra`, `.gu-hud-side`; ad + sayı, kural ipucunda — sol sütun yatayda joystick'e iniyordu); uyum duyurusu ("Çapraz Ateş Emir + …") HUD'da hiç çıkmaz — adı zaten dünyada çiftin üstünde
yükselir (`CoopFx`). Masaüstünde ikisi de kalır, duyuru küçük çip (`calloutSmall`). Boss dışında şerit değişmedi.

**Güç Küreleri** (`PowerHud`, "Öfke 11"): masaüstünde aksiyon çubuğunun üstünde; dokunmatikte sağ sütunun akışında
(`.gu-hud-side`, Takım Hedefi'nin altında; yatayda yalnız halka + saniye, ad ipucunda) — eskiden sabit `top: 96px` ile yatay
telefonda boss çubuğunun sayılarına biniyordu. Dik telefonda yere düşme şeridi bütün üst sıranın altında (`--hud-band-end`;
sabit 150 px boss fazında boss çubuğunun üstündeydi).

**Dokunma kontrollerinin kenarları** (`TouchControls.publishArc`): `--touch-joy-w` (soldan joystick'in sağ kenarı + boşluk),
`--touch-arc-w` (sağdan düğme yayının en soldaki diski, bağlamsal etkileşim düğmesi dahil, + boşluk), `--touch-joy-h` /
`--touch-arc-h` (alttan joystick'in / yayın tepesine) `<html>`'e yazılır; aynı kenarlar kamera için `hudBand.touch`'a. Yatay
telefonda kat notu yuvası ve hikâye kartı bu ikisinin arasında (eski `62vh` kenarı etkileşim düğmesinin altına giriyordu).

**Kart seçimi** (`BuildPick.tsx`, seviye ve tılsım teklifleri; `[pick-center]`, 10 Ara 2026, sahibi: "yetenek seçimi gelince
ekranın ortasında yan yana çıksın alt tarafta değil daha güzel kart tasarımları yapalım"): ekranın ortasında, yumuşak koyu bir
perdenin (`.bp-veil`, tıklamayı yutmaz) üstünde yan yana üç dik kart; üstte kaynak ("Seviye 3", "Hazine") ve serif başlık, altta
"Birini seç · 1 2 3", Yeniden Çek ve Sonra Seç. Masaüstünde kart 236 px: yuvarlak madalyon ikon (Destansı/Efsane'de dönen hale),
rozet ve derece, ad, metnin tamamı, set rozetleri, set/evrim ipucu satırı; ayrıntı balonu yok. Telefonda kart sıkı (madalyon, rozet,
ad, en çok iki set rozeti), metin basılı tutunca (380 ms) satırın altında açılır; yatayda iki kontrolün arasında (sol 130, sağ 150 px
pay), dikte üst bant ile düğme yayı (`--touch-arc-h`) arasında. Açıkken koç, aktif güçler, yerdeki silah kartı, kat notları ve perde kartı
bekler (`html[data-dm-pick]`; perde kartı "Oyun Durdu" çipinin üstüne biniyordu). Seçim sürerken takım şeridi (Takım Hedefi, Uyum), hedef kenar işareti, dünyadaki ad etiketleri ve dik telefonda parti avatarları da çekilir; başlığın arkasında koyu yumuşak taban var (`[pick-clear]`, 10 Ara 2026: başlık bunların üstüne biniyordu). **Dal seçimi** ("Yolunu Seç", `[branch-path]`, 10 Ara 2026, sahibi: "en iyi olana kadar"): dal kartında tek satırlık sloganın altında yolun kendisi — bu seviyenin ustalığı ("Şimdi · ad" + etkisi, dal renginde kutu) ve sonraki seviyelerin adları (Sv 3…7, son ustalık altın); telefonda ayrıntı balonunda "Sonra: …" satırı. Telefonda da yeteneğin ayrıntısı kartta okunur (10 Ara 2026, sahibi: "Yeteneklerin detayi gozukecek sekilde"): tekrar eden "X Dalı" rozeti yok, "Şimdi · ustalık" ve etkisi kartta; dik ekranda üç ince tam genişlik satır (madalyon | ad · slogan / ustalık: etki), haritanın altından kontrol yayının üstüne kadar (`place-items: end`), kat çipi, kat hedefi ve görev izleyicisi o sırada çekilir; yatayda sütun kartı kalkan butonunun üstünde biter, slogan ve alt satır ayrıntı balonunda. Telefonda joystick tutulurken şerit ve karartma solar, dokunuşları geçirir; parmak kalkınca geri gelir (`[pick-steer]`, 10 Ara 2026: dik ekranda kartlar kahramanın üstündeydi, altından yürünmüyordu). Kamera için ayrı alan yazılmaz (eski `hudBand.foot` / `--bp-top` kalktı). Hareketi kesmez:
yalnız 1/2/3 (rakam satırı + tuş takımı; InputManager kullanmaz) seçer, 4 yeniden çeker (R etkileşim olduğu için
eskiden R'ydi), Esc yakalama aşamasında şeridi kapatır (duraklatma menüsü ikinci Esc'te); yazı alanında ve Ctrl/Alt/Meta ile
çalışmaz, düğmeler fareyle odak almaz (Boşluk saldırısı kartı seçmesin). Telefonda kartın ayrıntısı (metin, etiketlerin set ilerlemesi n/3, set ve evrim ipucu) basılı tutunca açılır (bırakınca kapanır, seçmez). Yakında canavar yoksa kendiliğinden açılır, dövüş
yaklaşınca çipe katlanır (B ya da çiple elle açılan şerit dövüşte de kalır); yerdeyken ve başka bir pencere açıkken
görünmez. HUD'un kendi pencereleri de sayılır: M ile büyük harita ve I ile silah envanteri açıkken şerit katlanır, kapanınca
geri gelir (`lib/hud-windows.ts` → `useHudWindow`, `GameClient` `otherOverlay`; eskiden "Seviye 2 · Yolunu Seç" açık haritanın
üstüne biniyordu). Yeni bir HUD penceresi `useHudWindow('<ad>', open)` ile kaydolur. **Duraklatma**: kendiliğinden açılan şerit dünyayı hiç durdurmaz (eskiden soloda sessizce donduruyordu, WASD
bozuk sanılıyordu). Solo (tek insan, botlar sayılmaz) B ya da çiple elle açılan şerit durdurur ve bunu şeridin üstünde
söyler ("Oyun Durdu · Kartını Seç", "Yürü ve devam et" / dokunmatikte "Oyuna dokun ve devam et"); herhangi bir hareket
tuşu (WASD, oklar) ya da dokunmatikte şeridin dışına basmak şeridi çipe katlar ve dünya sürer (`BuildPick` `paused`,
`GameClient` `stripPauses`). 1/2/3/4/Esc aynı. İki insanlı odada hiç durmaz.

**Kart görünüşü**: kartlar sırayla dağıtılır (`--i`, `bp-card-in`), nadirlik rengi kartın üst kenarında ve arkasında bir kez parlayıp dinlenen bir haleyle (`data-tier`:
Sıradan < Ender/ustalık < Destansı < Efsane, `CardView.rarity`). Tuş rozetleri (1/2/3) kart renginde tuş kapağı. Set rozetleri
telefonda da görünür (ikon + n/3, en çok iki); kart bir set eşiğine (2/3 ya da 3/3) ulaştırıyorsa rozet parlar ve nefes alır
(`data-set`); set/evrim açan kartta masaüstünde ipucu satırı, telefonda altın kıvılcım. Teklif gelince `playMenuOpen`, seçince `playButtonClick` (teklif başına bir
kez, yeniden çekişte değil). Azaltılmış harekette animasyon yok, hale dinlenme parlaklığında.

**Silah envanteri ve karşılaştırma** (`hud/WeaponInventory.tsx`, `hud/WeaponHud.tsx`, kural `.claude/rules/classes-weapons.md`):
silah kendiliğinden alındığı için "[R] Kuşan" istemi yok; R ve dokunmatik etkileşim düğmesi silah için çıkmaz. Envanter boşken
hiçbir şey; doluyken sağ sütunda mücadele izleyicisinin altında çip ("Envanter n", `I`; yatay telefonda harita yanındaki sütunda).
Çip ya da `I` paneli açar: elindeki + envanterdeki yuvalar (yuvada ▲/▼ saniyede hasar farkı), altında iki sütunlu karşılaştırma
("Şu an" | "Envanterde", dokunmatikte "Seçili"; sıkı kartta birim etikette: "Bekleme (sn)"; üstte hüküm "Daha Güçlü · Saniyede Hasar +%N" / "Daha Zayıf", özel etki değişiyorsa önce o). Masaüstünde
üstüne gelince karşılaştırır, tık ya da 1/2/3 (kart şeridi açık değilken) kuşanır; dokunmatikte ilk dokunuş seçer, "Kuşan: X"
düğmesi kuşanır. Panel hareketi kesmez, dünyayı durdurmaz; `I`, Esc (yakalama aşamasında, duraklatma menüsünden önce) ya da ✕
kapatır. Dokunmatikte panel dokunma tuvalinin üstünde (z 56); dikte üst bandın altında ortada, yatayda iki kontrolün arasında
(`--touch-joy-w` / `--touch-arc-w`), solda yuvalar, sağda karşılaştırma. Alınamayan silah (başka sınıfın: tek satır "Yalnız X
Kuşanabilir"; co-op zarı / ayrılmış: tam karşılaştırma + neden satırı) masaüstünde aksiyon çubuğunun üstünde, kart seçimi açıkken
bekler; telefonda üst bandın altında, sahne kartı açıkken bekler. Kuşanma tostu ("Kuşanıldı: X ▲ +%N hasar ·
Envanterde: Y", "Envantere Eklendi: X ▼ … · I ile seç") durum farkından, masaüstünde aynı alt yuvada, telefonda üst bandın altında.

**Son Direniş** (`HUD.tsx` → `DownedCard`, `CoopState.lastStand`): bütün takım yerdeyken yere düşme kartının üstünde
kırmızı çip "Son Direniş · N sn · Birbirinizi Kaldırın" (ruh: "Yerdekiler Birbirini Kaldırabilir"); telefonda ayrı çip yok,
kartın tek satırı "Son Direniş · N sn · yanındakini … kaldır" olur (alt yuva kat notlarıyla paylaşılır); kural `.claude/rules/coop.md`.

## Duraklatma, seçimler, eğitim, önsöz

Solo duraklatma: istemci isteği 2,5 sn'de bir yeniden bildirir (düşen olay kalıcı olmaz), kart/kutsama seçimi onaylanmazsa
`usePickRetry` yeniden gönderir, sonra eli açar.

**Duraklatma menüsü** (`PauseMenu.tsx` + `PauseMenu.module.css`, Esc ya da sağ üstteki çark): solda başlık ("Oyun Durdu";
co-op'ta "Sefer Sürüyor"), sefer özeti (kat adı `floorLore`'dan, kat, seferin kat şeridi: kat başına bir nokta, boss katları
eşkenar dörtgen, geçilen yanık, bulunulan altın — yol `firstFloor` → `nextFloor`, Sonsuz ve Kuşatma'da şerit yok; sınıf rengi
kartın ışığı, seviye çipi, Süre / Altın kutuları; `GameClient` açılışta bir kez `pauseRun` olarak dondurur), ipucu kartı
(`src/lib/game-tips.ts`, bekleme ekranıyla ortak, "Sonraki"; kısa ekran ve dik telefonda gizli) ve sütunun dibinde eylemler (Devam Et tek birincil renk, Baştan Başla, Seferden Çık kırmızı; onay aynı
yerde açılır). Sağda sekmeler; ilki ve açılıştaki **Yetenekler** (`PauseSkills.tsx`, 8 Ara 2026, sahibi: "yeteneklerin ne işe yaradığını
nasıl görüyor"; yetenek çubuğu açıklamayı yalnız fare üstündeyken gösteriyordu, telefonda hiç): sınıfın saldırısı (elindeki
silahın adıyla), yeteneği, ikinci yeteneği (mana), ultisi (kilitliyse açılacağı seviye), pasifi ve teknikleri tam genişlik satırlarda (büyük ikon, ad + tür, açıklama, sağda tuşlar; pasif ve teknikler ayrı bölüm), metin
`CLASS_SKILLS` / `CLASS_TECHS`'ten, masaüstünde tuşlarıyla. Sekmeler hafif (alt çizgi, ok tuşları/Home/End ile gezilir, yalnız seçili sekme Tab sırasında) ve sıkı
ızgara: Kontroller Hareket / Dövüş / Arayüz,
gruplar alt alta, her grup satırı dolduran esnek kutucuklar (boş sütun kalmaz; kısa ekranda başlıklar ekran okuyucuya
kalır, 12 kutu 3'erli akar, kaydırma yok), yürüme tuşları küçük artı biçiminde
(`[pause-menu]`, 8 Ara 2026, sahibi: "boşluk ve alan kullanımı, zengin görsel"), kısa not altında. Tuşlar oyuncunun gerçek bağlamaları (aşağıda: Tuş atama); sabit kalanlar Tab, Esc,
fare, co-op'ta V oy, Enter sohbet. Hareket grubunda "Arkadaşı Kaldır" (H, `[revive-key]`, kural `coop.md`). Ulti seviyesi
`shared/constants.ts` → `ULTIMATE_UNLOCK_LEVEL` (sunucu kuralı da oradan). Dokunmatikte tuş yerine dokunma haritası (ikon +
ad + kısa not). Ayarlar sekmesi (`[pause-settings]`, 22 Ara 2026: Ses, Görüntü, Erişilebilirlik ayrı sekmelerde kartın üçte ikisi boş kalıyordu) üç başlıklı grup, ayar başına bir kutu, iki sütun. Bütün sekme panelleri aynı ızgara hücresinde
(seçili olmayan `visibility: hidden`): sekme değişince menü boyu oynamaz. 1280×720-1920×1080 ve iPhone 13 yatayda kaydırmasız
(yatayda alt başlık gizli, düğmeler 38 px); dikte tek sütun, kart bütünüyle kayar; üç sekme dikte eş genişlikte (`[pause-tabs]`). `Modal` Tab'ı kendisi taşır (GameClient'ın
Tab = karakter sayfası dinleyicisi varsayılanı iptal ediyordu, menüde odak hiç ilerlemiyordu) ve görünmeyen/`tabIndex=-1`
öğeleri atlar.

**Tuş atama** (8 Ara 2026, sahibi: "Tuş atamalarını ayarlardan değiştirebilelim", "yön tuşlarıyla oynayan için tutarlı olsun"):
eylemler, iki hazır düzen ve varsayılanlar tek kaynakta `src/game/input/keybindings.ts` (`KEY_LAYOUTS`: "WASD" = eski tuşlar;
"Yön Tuşları" = yürüme oklarda, Z saldırı, X yetenek, C ikinci yetenek, F ulti, Boşluk takla, A etkileşim, M/I/B/G
aynı; W/S/D boş). Kayıt `src/lib/keybind-store.ts` (`dungeon-mates-keybinds-v1`: düzen + tek tek değişiklikler; `window` yoksa
varsayılan), okuma `useKeyBindings` / `useKeyLabel` (`hooks/useKeyBinding.ts`), dinleyicilerde `isBound(eylem, e.code)`,
kapakta `BoundKey`. InputManager eylem → tuş listesini yalnız atama değişince kurar; tuvaldeki rehber ipucu `liveKeyCaps()`.
Kontroller sekmesinin üstünde "Klavye Düzeni" (WASD · Yön Tuşları), değişiklik varsa "Özel" ve "Varsayılana Dön" (seçili düzene
döner); satırdaki tuş kapağı düğmedir: tık → "bir tuşa bas… (Esc iptal)", sonraki tuş yakalama aşamasında alınır
(`data-dm-keycapture`: `Modal` Esc/Tab'a karışmaz, oyun ve HUD tuşu görmez). Tuş başka eylemdeyse yer değiştirir ("E artık
Yetenek; Takla eski tuşu aldı: Q"); atanamaz: Esc, Enter, 1-4, Tab, V, F1-F12, Ctrl/Alt/Meta; oklar yalnız
yürüme (ok tuşları her düzende yürütür). Dokunmatikte atama yok. Aksiyon çubuğu, R istemleri, B/M/I kapakları, eğitim ve
bekleme ipuçları geçerli tuşu yazar. Düzen hiç seçilmemişken seferin ilk 3 hareket basışı ok tuşuysa bir kez tost önerir
(`useLayoutSuggest`, cihazda bir kez). Denetim `check:keybind`. Zıt iki yön tuşu birlikte basılıyken son basılan kazanır (`[socd]`, `InputManager`, 10 Ara 2026, sahibi: "yön tuşu hareketleri çok iyi olmalı"; eskiden birbirini silip kahramanı durduruyordu).

**İlk eğitim** ("Temel Kontroller", `TutorialOverlay`) seferden önce açılır: co-op'ta lobide (sınıf seçiminde saat var), soloda sınıf
seçiminde; seferin ortasında co-op'ta hiç açılmaz, sefer başlarken açıksa kapanır. Kısa ekranda (≤520px yükseklik)
üç sütun, sıkı satırlar, kayan gövde altta solma + "Devamı aşağıda" düğmesi.

**Bekleme ekranı** (`WaitingScreen`, sunucu uyanırken): ilerledikçe aralanan taş kapı (`.gu-wake-*`), üç adım (Sunucuya Seslenildi →
Sunucu Uyanıyor "N sn kaldı" → Zindana Giriliyor), çubuk ve süre; hata/yeniden dene yalnız kopmada ya da 75 sn'yi geçince
(eskiden soğuk açılışta ilk saniyede "ulaşılamıyor" yazıyordu). "Beklerken Hikâyeyi İzle" önsözü açar (`lib/wait-story.ts`);
film sayfanın dış katmanında (`GamePageWrapper` → `WaitStory`), bağlantı kurulunca kesilmez, üstte "Sunucu Hazır · Oyuna Geç".
**Ara sahne filmleri** (`CinematicPlayer.tsx`, 7 Ara 2026): boyama karakterlerle konuşmalı kısa film. Veri `lore.ts` →
`PROLOGUE_FILM`, `EPILOGUE_FILM` / `EPILOGUE_FILM_SOLO` (`CinemaShot`: yer etiketi, arka plan, renk tonu, atmosfer, soldan sağa
kadro, `late` geç gelen, satırlar `{ who, text, beat }`; `lead` oyuncunun kahramanı, `party` seferin kahramanları); ad levhaları
`CINEMA_ACTORS`, kahramanlarda sınıf adı + `CLASS_LORE` soyu (sonsözde oyuncunun adı). Görseller `public/art/cinema/` (`bg_*`,
`ch_*`, künye `CREDITS.md`). Arka plan Ken Burns ile yaklaşır, `data-grade` filtre + renk katmanı; karakterler letterbox'ın
üstünde durur, nefes alır, görsel sahnedeki yere göre aynalanır (`FACES_LEFT`); konuşan öne çıkar ve konuşurken sallanır, diğerleri
kararır ve odak dışı kalır; Kapı Bekçisi siluet. Karakter satırı ad levhalı kutuda yazı makinesiyle (yazılmamış kısım yer tutar),
anlatıcı satırı kutusuz ortalı altyazı, bütün hâliyle. Atmosfer tuvali (`game/cinema/CinemaAmbience.ts`, sabit havuz, kendi rAF'ı
yalnız film açıkken): kor/kül/ateş karakterlerin önünde, yıldız/küre/toz arkasında (tuval sahnenin içinde: sarsıntıda da yeri
değişmez). **Satır vuruşları** (`CinemaBeat`, 8 Ara 2026; sahibi: "karakter yanacaksa alev falan da gözükmeli, gerçek bir sanat filmi
gibi"): `beat` tek vuruş ya da en çok üç vuruşluk dizi — parlama (`flash`), kısa sarsıntı (`shake`), uzun gürleme (`rumble`, sahnede
tek sarsıntı), kamera yaklaşması (`push`: arka plan ve kadro konuşana doğru ×1,1, 3,2 sn), tek ışık (`dark`: ekran kararır, konuşanın
ya da `at` hedefinin üstünde dar bir ışık kalır, `.cin-dark`; ışığın eni ekranın kısa kenarına göre — `[film-dark]`, 10 Ara 2026: dik telefonda %22 en dar bir sütundu), kor fırtınası (`ember`: ekranın dibinden kıvılcım) ve alev (`fire`:
`at` hedefinin — yoksa konuşanın; `party` bütün kahramanlar — kutusunun gövdesinde yükselen alev dilleri, kıvılcım, ince duman ve
titreyen hale; hedef yoksa sahnenin dibinden; yanan karakterin kenarı kor gibi parlar `data-burn`). Alev ayrı tuvalde karakterlerin
önünde (`.cin-fx`, `CinemaAmbienceLayer.burn/storm/quench`): sabit 420'lik parçacık ve 6'lık kaynak havuzu, alev/hale lekeleri
kurulumda pişer (karede gradyan ve bellek yok); satır değişince alev 0,7 sn'de söner. Aynı satırda kamera yaklaşıyorsa (`push`) alev karakterle birlikte kayıp büyür (`[film-push]`, `CinemaAmbienceLayer.pushLast`; eskiden satır başındaki yerinde kalıp birkaç piksel kayıyordu). Satırda `**…**` vurgulu söz: parlak altın
(`.cin-em`), alevli satırda kor gibi titrer; yazı makinesi işaretsiz harfleri sayar (`cinemaPlainText`), başka ekranlarda işaret
yazılmaz. Azaltılmış harekette sarsıntı/gürleme/yaklaşma yok, alev seyrek ve sakin, titreşimler durur. Hangi satırda hangi vuruş:
`lore.ts`; "yanıyor / yakıyor / yaksın / yanarak" geçen satırda alev ya da kor zorunlu (`check:floors`). Satır yazılınca okuma süresi kadar durup kendiliğinden ilerler (seslendirme yok, 8 Ara 2026; plan arası karartma kısa: 420 ms kararır, 700 ms açılır); tık/Boşluk önce satırı bitirir sonra
geçer, Esc/"Filmi Geç" atlar, son planda düğme. Dikey telefonda karakterler kutunun üstüne çıkar, yatayda ince letterbox ve kutu.
Önsöz (`PrologueCinematic`) tek kişide "Hazırım" ile sefer başlarken (dünya durur), co-op'ta lobide açılır (`modeParam === 'solo'` — `isSolo` sunucu yanıtına
dek yanlış). **Sonsöz** (`EpilogueCinematic`): hikâyeyle biten modlarda (`STORY_ENDING_MODES`, `modes.ts`) zaferde, sonuç
ekranından önce bir kez (`GameClient` → `epilogue`). **Perde filmleri** (`ActCinematic`, `lore.ts` → `ACT_FILMS`): tek kişilik
hikâyede Perde II ve III açılırken perde kartının yerine, cihazda perde başına bir kez (`lib/act-films.ts`), dünya durur
(`wantPause`); sonra ve co-op'ta perde kartı. **Final karşılaşması** (`FinalBossCinematic`, `FINAL_BOSS_FILM`): tek kişilik hikâyede
Karanmir'in boss girişi yerine, cihazda bir kez (`bossFilm`, aynı kayıt); Arin'in sakladığı emir burada söylenir. Bugün başka biçimde
olan karakter geçmişten yankı olarak çizilir (`CinemaShot.echoes`: Selvira, Perde II). Denetim `check:floors` → "Ara sahne filmleri". **Kat geçişi** (`FloorTransition` +
`game/cinema/DescentFilm.ts`, `[descent-film]` `[floor-title]`, 10 Ara 2026, sahibi: "kat inme animasyonu gelecek yazılar detaylar
falan da çok daha iyi olmalı"): kamera yuvarlak taş kuyuya aşağı bakarak düşer (halkalar kenara akar, duvara gömülü sarmal merdiven,
meşaleler, sıradaki perdenin renginde yanan oyma rünler, dibe sarkan zincirler, kameraya uçan kor ve toz, dipten ışık huzmeleri;
perde ışığı yosun yeşili / turkuaz / kor, `descentTint`). Hızlı başlar, yumuşakça yavaşlar; `DESCENT_LAND_MS` (1,5 sn) anında iniş
vuruşu: ışık patlaması, halka dalgası, kısa sarsıntı ve merdiven ayak sesi (`onLand` → `playStairsDescend`; yeni ses/olay yok). Açılışta
altın kenarlı iris. Yazı inişe bağlı: üstte küçük temizlenen kat (açığa çıkan satır yatay telefonda gizli, Kodeks'te), inince oyma
madalyonda kat numarası, ad harf harf bulanıktan oturur, altın çizgi, "Kat N/10 · Perde II · Derinlikler" (yeni perdede büyür), sonra
tarif; altta "Aşağı İn" ve kendiliğinden devam çubuğu (5,6 sn). Masaüstünde solda derinlik göstergesi, fener bir kat aşağı kayar.
Yatay telefonda madalyon adın solunda. Kendi rAF'ı yalnız bu katman açıkken; karede ayırma yok. Azaltılmış harekette kamera inmiş
durur, yazı yalnız solar. **Kat yükleme**: küçük kuyu (`.gu-descent`: dibe inen taş halkalar, perde ışığı, kor), ad bulanıktan netleşir,
altında altın çizgi ve "Kat N/10 · Perde" (ad üstünde kicker yok). Perdeler (`useCurtain` → `html[data-dm-curtain]`) açıkken HUD'un
kat girişi başlığı bekler, perde kalkınca ad bulanıktan oturur, altın çizgi, "Kat N/10 · Perde I · Yüzey" (yatay telefonda tek satır,
perdesiz); eskiden başlığın 4,8 sn'si geçiş perdesinin arkasında bitiyordu.

Önsöz / hikâye / boss girişi Enter'ı yakalama aşamasında tüketir (sohbet açılmaz). **Önsöz** co-op'ta seferin ortasında hiç açılmaz: lobide (opak,
eğitimden önce) oynar, sınıf seçimine geçilince kapanır. Geçiş ipucu (`skipHint`) masaüstünde "Boşluk ya da tıkla ve geç" (Enter
de geçer ama oyunda sohbet tuşu, öğretilmez), dokunmatikte "Dokun ve geç" (`useCoarsePointer`).

**Sınıf seçimi**: kart yalnız seçilince (rozet "Seçildi") ya da üstüne gelince / odakta renklenir; hiçbir şey seçili değilken
ayrıntı paneli Savaşçı'yı önizler ama kartı boyamaz (eskiden Savaşçı seçili görünüyor, düğme "Bir Sınıf Seç" diyordu).
Masaüstünde (lg, ≥1024 px) ekran kaydırmasız tek sayfa (`.gu-cs-frame` yüksekliği `100dvh`, en çok 780 px): solda 2×3 kart
sütunu (portre kartın yüksekliğine büyür) ve altında "Hazırım" düğmesi, sağda ayrıntı paneli — ad/rol/tanıtım ile Görünüm
yan yana, beş güç değeri tek bantta, altı yetenek 2×3 ızgarada. Yetenek satırları panelden kalan yeri paylaşır; sığmayan
metin satırın sığdığı kadar kırpılır (`useSkillClamp`, `--lines`), kırpılan satır odaklanabilir ve üstüne gelince / odakta
tamamı komşularının üstünde kartta açılır (`[data-clip]`). Telefonda tek sütun, kaydırılır, düğme altta yapışık (yatayda ince).
Başka oyuncunun seçtiği kartın sol üst köşesinde küçük çip "Can seçti" (eskiden yalnız ad: bot adı "Can" can değeri gibi okunuyordu; `[cs-taken]`, 10 Ara 2026: kartın altındaki ek satır masaüstünün sabit kart boyunda kesiliyordu). Tutulan sınıfın kartı kilitli (`[unique-class]`, kural `coop.md`). Fare paneli hiç değiştirmez (8 Ara 2026, sahibi: "üstüne gelince karakter değişmesin"; eskiden ~180 ms sonra kartın
sınıfına geçiyordu): panel tıklanan sınıfı ya da klavye odağını (`:focus-visible`) gösterir. Görünüm seçicide de üstüne gelme
önizlemesi yok; kilitli görünüm tıklanınca önizlenir. Değişince başlık ve yetenekler ~200 ms solup kayarak gelir, güç çubukları eski değerden yenisine ~320 ms akar
(azaltılmış harekette ikisi de yok). Başka sınıf önizlenirken fark seçilen sınıfa göre sayının yanında.

**Sanat katmanı** (`[cs-art]`, 8 Ara 2026; sahibi: "sağ üstteki 4 rozet tutarsız … premium, tutarlı, animasyonlu"): sefer ayarları
(Mod, Başlangıç Lütfu, Bot Yoldaş, Zorluk) tek pirinç çubukta eşit dilimler (`.gu-cs-run` > `.gu-run-seg`: renkli ikon kuyusu, küçük
etiket üstte, değer altta, ok; Lütuf'ta ok yerine anahtar); telefonda 2×2. Kartlarda kaide parıltısı, köşede sınıf arması, rol altında
oyun tarzı çipi (`shared/classes.ts` → `CLASS_PLAYSTYLE`: yeni başlayanın da anlayacağı sözlerle: "Ön Saf · Tank", "Suikast · Anlık Hasar", "Alan Kontrolü · Zehir ve Buz"; Burst/DPS/CC gibi kısaltma yok; Büyücü ile Simyacı'yı ayırır), sırayla dağıtılma, seçili
kartın kenarında dönen ışık. Ayrıntı panelinde sınıf renginde üst parıltı ve silik arma filigranı, yetenekler sırayla gelir.
"Hazırım" seçim yokken oyma bekleyen levha, seçilince nefes alır. Azaltılmış harekette animasyon yok.

Kısa masaüstünde (≥1024 px, ≤780 px yükseklik; 1280×720) alt başlık ve sınıfın soy satırı gizlenir (soy satırı tanıtım
satırının ipucunda), güç çubuklarının üst yazısı gizlenir, yetenekler kırpılmadan sığar (9 Ara 2026, sahibi: "açıklamalar çok uzun, kompakt ama net": yetenek, pasif, Bitiriş, bağ ve teknik metinleri tek kısa cümle; Bitiriş ve her bağ/teknik kendi satırında, ultinin açılış seviyesi başlıkta); uzun ekranda kısa metinli sınıfın satırları boşluğu paylaşır
(`align-content: space-evenly`). Dik telefonda hazır çubuğu tek satır (not sarılır, düğme sabit).

**Perde kartı** (`StoryBeats`): açıkken `hudBand.beat`; rehberin kenar işareti kart kalkana dek bekler (kartın üstüne
biniyordu); seviye kartı (`.gh-lvl-slot`) kartın altına iner (`--story-beat-end`; `[beat-slot]`, 10 Ara 2026: kat başında
"Seviye Atladın" ile "Perde I · Yüzey" üst üste biniyordu). Orta sütunun altına da iner (`--hud-tc-end`, 10 Ara 2026: boss düşünce kart takım uyumu çipinin, "Çapraz Ateş" duyurusunun üstüne biniyordu). Dik telefonda kart küçük (ad 28 px, uzun açılış satırı gizli). Seviye kartı dik telefonda da ince şerit (madalyon 30 px, alt satır gizli; 10 Ara 2026: uzun üst bandın altında ekranın ortasına, kahramanın üstüne iniyordu). Dövüşte (`html[data-dm-combat]`) kart tek satırlık
yarı saydam şeride iner ("Perde II · Derinlikler", soru ve açılış gizli; `story-ui.css`): tam kart dar boss odasında boss'u ve
takımı ~4 sn örtüyordu, oda kenarı kıskacı yüzünden kamera onu atlatamıyordu. Soru anlatıcıyla yine duyulur. Kat hedefinin kural satırı dik telefonda en çok
196 px genişlikte sarılır (sol sütundaki kart seçimi çipine biniyordu).

**Kat kartı** ("Kat N Temizlendi"): yalnız oynanan kat için (`playedFloorRef`: faz 'playing'/'boss' görülen son kat);
`DM_START_FLOOR` ile atlanan katlar kart göstermez (eskiden "Kat 1 Temizlendi · 0 canavar").

Oyun sonu telefonda sıkı başlık (simge + başlık tek satır, giriş metni yok), liderlik satırı sayıların hemen altında.
Oyun sonu (`GameOverScreen`, 7 Ara 2026): "Tekrar Oyna / Ana Sayfa" altta yapışkan çubukta (`.go-actions`, sayfa altından
akar); süre kartı küçük birimli tek satır (`DurationValue`; "2 dk 57 sn" iki satıra kırılıyordu); canavar ve kadim altın sayıları
sayarak yükselir (`CountUp`, azaltılmış harekette yok), bölümler sırayla belirir (`rise`). Kalan can ve rekor başlık çipinde;
tek kişilik listede kartta zaten olan "Öldürülen canavar" yok (iki kez yazıyordu). Ayrı "en derin iniş" paneli kalktı.

Oyun içi menü ekranları (lobi, sınıf seçimi, davet, oyun sonu) `fx/ScreenAtmosphere` taşır:
duvar meşaleleri (md+) ve ekranın tonunda piksel toz/kor.

**Tek çip ölçüsü** (`game-ui.css` → `--chip-h` 30/28 px, `--chip-px`, `--chip-font`, `--chip-num` mono): kat hedefi, mücadele
izleyicisi, Takım Hedefi, karar çipi, kat notları ve tostlar aynı boyda; kat hedefi ve Takım Hedefi kuralı yalnız ilk ~6 sn yazar
(sonra ad + sayı, ayrıntı ipucunda), Takım Hedefi ikonu `link` (kupa mücadelelerin). Öldürme akışı yalnız elit/şampiyon/boss;
altın tostu yok (sayaç yeter). Geçici HUD süreleri ref'te değil, temizlediği duruma bağlı efektte (dev'de React çift bağlama
ref zamanlayıcısını öldürüyordu). Socket olay listeleri son 10'la sınırlı: yeni olay uzunlukla değil kimlikle (`WeakSet`) bulunur.

**Aksiyon çubuğu vurgusu** (`hud/AbilityBar.tsx`): bekleme bitince halka parlaması + kuyudan geçen ışık (`.gh-skill-sheen`)
ve çerçeve yaylanması (Web Animations, React render'ı yok). Kilit kalkınca (Sv 5 ulti) büyük yaylanma, altın ışınlar
(`.gh-skill-rays`) ve üstünde "Yeni" çipi; HUD bir kez "Yeni Yetenek: <ad>" tostu verir (ad `shared/classes.ts` →
`CLASS_SKILLS`; bağlanırken / yüklenirken çıkmaz). Azaltılmış harekette yaylanma ve ışınlar yok.
Dokunmatikte aynı an tuvalde (`TouchControls` `[touch-ready]`, `READY_FX`): bekleme biten düğme (E, C, takla) yaylanır ve bir
halka açılır, Ulti dolup düğmesi çıkınca arkasından dönen altın ışınlar; "Yeni Yetenek" tostu HUD'dan gelir.

**Okunaklı yazı ve çubuklar** (`[readable]`, 7 Ara 2026; "piksel şeyler okunmuyor"): oyunda piksel yazı tipi yok. Başlıklar,
kart adları, kat girişi ve boss adı Baloo 2 (`--font-display`; `[display-tr]`: Türkçe harflerin tamamı var, Fredoka'da ğ ş İ yoktu; `/game`'de `--font-serif` de ona işaret eder), geri kalan her
şey ve sayılar Nunito (`--font-body`, tablo rakamları; `--gu-mono` artık Nunito). Tuval yazıları aynı yüzleri `game/uiFont.ts`
ile okur (dokunma düğmeleri, seviye madalyonu). Tuş kapağı (`.gu-key`, `.gh-skill-key`) yuvarlak, açık yüzlü, kalın;
HUD çubukları kapsül (`.gh-bar` yarıçap `--h/2`), mana çubuğu 14 px ve sayılı ("30/30"). Kahramanın üstündeki çubuklar
yumuşak kapsül (`GameRenderer.WORLD_BAR`; eskiden siyah çerçeveli 1-2 px kutulardı).

**Boss çubuğu** (`hud/Frames.tsx` → `BossBar`, 8 Ara 2026): sağda yüzde + kısaltılmış can ("%87 · 156 bin / 179 bin", tam sayı aria'da),
ortada takımın son vuruş seli (`useBossBurst`: 1,4 sn vuruşsuz kalınca sıfırlanır, "−12.430 · %6,9"). Tek vuruş (48) büyük havuzda (179 bin)
hiçbir şey yapmıyor gibi okunuyordu; sel toplamı vuruşların ne yaptığını gösterir. Parçalar kendi içinde kırılmaz, sığmayan parça bütünüyle alt satıra iner; dik telefonda selin yüzdesi gizli (10 Ara 2026: "%3 · 647 / 29,2 bin" ortasından bölünüyordu).

**Sanat katmanı** (`[hud-art]`, `game-ui.css` sonu, 8 Ara 2026; "alt HUD, harita ve yetenekler sanatçı elinden çıkmış gibi olsun"): yetenek
çubuğu oyma bronz levha (ince ahşap damarı, altın kıl çizgi, iki ucunda kıvrım süsü `gh-skills-cap`, ortada kor taşı arması
`gh-skills-crest`; süsler satır içi SVG, 760 px altında uç kıvrımları gizli), yuvalar iki tonlu pirinç halka + cam kuyu, hazır yuvada
halkada dönen ışık (`@property --gh-glint`, azaltılmış harekette durur), bekleme süpürmesinin ucu fitil gibi parlar. Harita: pirinç
halka, kenar ortalarında perçin, sıcak mürekkep zemini (`MinimapModel.BG` `#17120d`), sağ üstte pusula. Oda sayacı ("1/6") tuş kapağıyla aynı
pirinç plakada (`[map-count]`, 9 Ara 2026: çıplak yazı bir oda mührünün üstüne denk gelebiliyordu). Büyük harita ya da envanter
açıkken `<html data-dm-window>`: perde kartı ve diğer şerit kartlar (`.st-banner`, z 62 > pencere örtüsü 60) gizlenir (`[map-over]`;
telefonda büyük haritanın üstüne biniyordu).

**Büyük masaüstü ekranı** (`[hud-scale]`, 10 Ara 2026; sahibi: "masaüstü sürümlerine odaklan"): 1080p ve üstünde HUD küçük kalıyordu.
Fareli (`hover: hover`) ≥1600×860 ekranda `.gu-hud` `zoom: 1.25`, ≥2300×1250'de 1,5; kart seçimi sahnesi (`.bp-stage`) ve perde/düşüş kartı
(`.st-banner-card`) 1,2 / 1,4. `zoom` altında `getBoundingClientRect` büyütülmüş kutuyu verir, bant ölçümü değişmez; `vw` kullanan kurallar
`--hz`'ye böler. Bir pencere (`[role=dialog][aria-modal=true]`: dükkân, duraklatma, kat geçişi, sonuç) açıkken perde/boss düşüş kartı gizlenir
(`[banner-modal]`, `story-ui.css`; "Dorvan Düştü" kartı açılan dükkânın üstünde soluyordu).

**Tek hız** (`[one-speed]`, 8 Ara 2026; sahibi: "Shift'e gerek kaldı mı", "biraz daha yavaş ve tutarlı"): insan oyuncu için koşu yok
(Shift ve otomatik koşu kalktı, `InputManager` `sprint` hep false; aksiyon çubuğunda Koş yuvası, menüde Koş satırı ve "Otomatik Koşu"
anahtarı yok; Shift başka eyleme atanabilir). Yürürken kendiliğinden 1,32 kat hızlanmak tutarsız okunuyordu. Botlar lidere yetişmek için
sunucunun koşusunu hâlâ kullanır (`SPRINT_SPEED_MULT`). Haydut 3,0 → 2,7, Okçu 2,8 → 2,6 sınıf hızı.

- **Menü ekranları** (`[menu-vector]`, 10 Ara 2026): ekran kenarı meşaleleri (`fx/ScreenAtmosphere.tsx`) vektör SVG (piksel karelerdi);
  lobi başlığında Mücadeleler ve Keşif Defteri öteki bağlantılarla aynı küçük sessiz düğme (`compact`; büyük ve farklı biçimdeydiler,
  yatay telefonda "Ana Sayfa" tek başına alt satıra düşüyordu); sonuç ekranının alt düğme şeridi içeriği tam örter (`.go-actions`).
- **Lobi oyuncu ikonu** (`[lobby-chibi]`, 10 Ara 2026; sahibi: "başlangıç ikonu falan da ekleyelim chibilerden"): "Odadaki Oyuncular"
  satırında genel kişi ikonu yerine chibi portre (`HudPortrait`, yer renginde kuyu): bot ve sınıfı tutulmuş oyuncu kendi sınıfı ve
  görünümüyle, sınıfı henüz belli olmayan yerinin sırasıyla bir kahraman.
- **Lobi masaüstünde** (10 Ara 2026): boş yerler tek satır ("3 boş yer · kodu paylaş…", `[lobby-seats]`; üç ayrı satır 1080p'de "Oyunu Başlat"ı
  ekranın altına itiyordu, şimdi 1920×1080 kaydırmasız); kilitli mod (Derin Zindan) ad + kilit ikonu, neden `title`/aria'da (`[mode-lock]`;
  "· Kilitli" iki satıra sıkışıyordu).
- Dükkânda Tezgâhı Yenile ve silah kartı fiyatındaki altın simgesi altın renginde (grimsi kalıyordu); kat geçişi filminin
  (`game/cinema/DescentFilm.ts`) duvar meşaleleri saplı, demir kaseli, eğilen iki katlı alevle (düz dikdörtgen + kubbeydi) (10 Ara 2026).
  Dükkân başsız tarayıcıda: rehber rotasını (`__dmRenderer.guide.routeX/Y`, `heroX/Y`) izleyen bir Playwright betiğiyle merdivene yürünür.

**Arena modları** (`[training]` `[duel]`, 10 Ara 2026, sahibi: "training modu da ekleyelim…", "1v1 ve 2v2 modu da ekleyelim"): düelloda
üst ortada skor (`arena/DuelHud.tsx` → `DuelScore`: iki takımın raunt boncukları, "Raunt N", halka süresi), ekranın ortasında geri sayım /
"Dövüş!" / "{Takım} Rauntu Aldı" / "{Takım} Kazandı" afişi (`DuelBanner`, tıklamayı yutmaz), sağ sütunda yere seriliş akışı (`DuelSide`).
Antrenmanda sağ sütunda panel düğmesi ve kukla sayaçları (`TrainingSide`; telefonda yalnız düğme), panel sağdan açılan çekmece
(`TrainingPanel`: oyun durmaz, düğmeler fareyle odak almaz, Esc kapatır). Stiller `mode-ui.css` sonunda. Sınıf seçiminde düello odası için "Takımın · Mavi Takım n/2 · Kızıl Takım n/2" şeridi ekibin satırında (`[duel-team-cs]`, 10 Ara 2026; "Hazırım"dan sonra kilitli, düelloda Savaşçı öğüdü yok; 1280×720 ve iPhone 13 dik/yatayda sığdığı görüldü). Telefonda (`[arena-phone]`, 10 Ara 2026, iPhone 13 dik/yatay ekran turu): kukla tablosu yalnız vurulan kuklalar, en çok iki, ad + saniyede hasar (dört sütunlu tablo yatayda haritayı ortaya itip kat çipini kesiyordu), panel düğmesinde K yok; skor tablosunda "· Sen" yazmaz (altı çizili ad; dikte adı ikiye bölüyordu), seriliş akışında son iki; afiş skorun altında (yatay %30, dik %47 — %22'de tablonun, dikte yere düşme şeridinin üstüne biniyordu) ve tek satır; kart seçimi açıkken skor çekilir ("Tılsım Seç" üstüne biniyordu). Düelloda ruh kartı kat/totem kuralını değil "Raunt bitince tam canla dönersin" der, Son Direniş yok (`DownedCard` `duel`). Arenada "Başlangıç" dünya yazısı ve mührü yok (`[start-goal]`; yazı mühürsüz tek başına kalıyordu). Üst başlık arenada kat adı, perde ve canavar sayısı yazmaz ("Kukla Meydanı" / "Düello Arenası"; `FloorHeader`, kuklalar "5 Canavar" sayılıyordu).

## Telefon ve dokunma ayrıntıları

22 Ara 2026 ekran turu (`npm run tour`) bulgularından.

- `[beat-strip]` (`story-ui.css`): dik ve yatay telefonda perde kartı tek satırlık şerittir; hikâye kartı asılıyken koç ipucu bekler.
- `[touch-target]`: küçük HUD düğmeleri görünen boyunu korur, `::after` payıyla basılan alan 44 px'e çıkar; kaydırıcılar 40, antrenman paneli 42 px.
- `[calm-style]` (22 Ara 2026): HUD'da sürekli dönen parıltı ve nabız `box-shadow`, degrade açısı ya da `filter` yerine durağan bir
  `::before`/`::after` katmanının `transform`/`opacity`'siyle yapılır (`gh-breathe`, `gh-glint`). 4x yavaş işlemcide stil işi ~160 → ~89 ms/sn,
  tuval yazı tipi ataması ~107 → ~46 ms/sn (sayfa kirliyken `ctx.font` stil hesabını bekliyor). `check:styles` korur.
- `[small-phone]` (22 Ara 2026, 360×640): bulmaca kartı iki adım, perde şeridi yok (perde adı kat başlığında yazılı), tılsım şeridi dokunma
  yayının üstünde, dükkân düğmeleri tek sırada, duraklatma düğmeleri iki eşit sütun. Metinde tuş adı ("R ile") geçmez.
- `[cs-land]`: yatay telefonda sınıf seçimi tek sıra altı kart, ayarlar başlığın yanında (bir sıra kart bile ekrana sığmıyordu).
- `[branch-icon]` (`BuildPick.tsx`): Yolunu Seç kartlarında her sınıf × dalın kendi simgesi. `[picked-mark]`: dar ekranda seçili sınıf kartında amblem gizlenir.
- Kart genişliği `calc(100vw - …)` değil `max-w-full`: HUD sütunu ekrandan darken kart soldan taşıyor, "Parlayan taşa bas" kesiliyordu.
- Yarı saydam kart düz renktir, `backdrop-filter` yok.
- `[touch-interact]` (22 Ara 2026): dokunmatik etkileşim düğmesi yalnız sandık, merdiven ve yerdeki arkadaşta çıkıyordu; sunak, kuyu, meydan
  ateşi, olaylar, çatlak duvar ve bulmaca parçaları telefonda kullanılamıyordu. Artık tek kaynak `shared/interact.ts` → `interactVerb`
  (düğmenin üstünde fiili: İn, Aç, Başla…); `check:floors` gerçek sunucunun yanıtıyla karşılaştırır. Yeni etkileşimli nesne oraya da eklenir.
  Dokunmatikte dünya yazılarında tuş kapağı yok ("Dokun"); merdivende "Aşağı İn" çıkınca "Merdiven" adı çekilir.
- `[coach-low]`: dik telefonda koç ipucu ve olay kartı dokunma düğmelerinin hemen üstünde (kahramanı örtmez).
- Perde kartı yeni perdeye geçince düşer; faz geçişinin kare perdesi mor değil kor rengi.

## Oyun kolu ve titreşim `[pad]` (22 Ara 2026)

- **Okuma** `src/game/input/PadReader.ts` (saf; düğme → iş tablosu `PAD`, menü satırları `PAD_ROWS`, kapak adları `PAD_LABELS`). Sol çubuk
  yürütür (her yönde aynı hız, ölü bölgeden yumuşak çıkış), sağ çubuk nişan, RT/A saldırı, LT/LB takla, B yetenek, Y ikinci yetenek, RB ulti,
  X etkileşim (basılı: kaldır), R3 kilit, yön tuşları kart (▼ açar / yeniden çeker), Geri harita, Başlat duraklat. Çekirdek dışı işler
  `InputManager.tapKey` ile tuş olayına çevrilir: aynı dinleyiciler çalışır, ikinci bir yol açılmaz.
- **Pencerede** (`role="dialog" aria-modal="true"`) `PadMenu.drivePadMenu`: yön = en yakın düğme, A bas, B kapat, kaydırıcıda sağ/sol. Oyun o
  sırada kolu görmez (`mute`; basılı düğmeyi unutmaz, yoksa Başlat her karede yeniden basılmış sayılır). Odak halkası `:root[data-dm-pad]`.
- **Kapaklar**: son girdi koldansa (`setPadInUse`) `useKeyLabel` / `BoundKey` / `liveKeyCaps` / `actionLabel` kol düğmesini yazar. Yeni ipucunda
  `keyLabel(binds.x)` yerine bunları kullan.
- **Titreşim** `src/lib/haptics.ts`: ad başına telefon dizisi + kol motoru + öncelik (zayıf kalıp güçlüyü kesmez). Sarsıntı ayarı 0 ise susar;
  dokunmatik düğme de buradan (`hapticTap`), `navigator.vibrate` başka yerde çağrılmaz. Arkadaşının öldürdüğü seni titretmez.
- Denetim `check:keybind` "Oyun kolu". Gerçek kolla denenmedi (sahte `navigator.getGamepads` ile tarayıcıda uçtan uca).

## Ekran turu düzeltmeleri (24 Ara 2026)

Sahibi: "ui ux elementleri hud … herkesin anlayabileceği tarz". `npm run tour` bulgularından.

- Boss fazında kart şeridi kendiliğinden açılmaz (`GameClient` `threatNear`: boss uzaktayken "Yolunu Seç" dövüşü örtüyordu); çip ve B yine açar.
- `[small-phone]` 360 px dikte kat çipi sütunu daralır (`.gu-hud-inline`), kat hedefi satırı iki satıra sarar, sağ sütunun hedef çipi en çok 150 px:
  iki sütun üst üste binmez. Kural, aynı özgüllükteki genel dik telefon kuralından sonra yazılır.
- Dik telefonda uzun tost sütuna sığar (gerekirse iki satır); koç ipucu dokunma yayının tepesinden (`--touch-arc-h`) aşağı inmez.
- Boss çubuğunda sarı şeridin adı yazar: "Denge %N" (dörtte birden sonra), açılınca "Denge Kırıldı".
- Yetenek yuvaları mana yetmeyince "Mana Yok" yazar, reddedilen basış sallanır ve kısa ret sesi verir (`AbilityBar` `starved`, `playDeny`; kural `combat.md` → `[input-buffer]`).
- `[lvl-combat]`: dik telefonda dövüş sürerken "Seviye Atladın" şeridi çıkmaz (Kuşatma'da kahramanın üstüne iniyordu); madalyon, "Yeni Güç Seç" çipi ve ses haber verir.

- `[beat-quiet]` (24 Ara 2026, ekran denetçisi bulguları): fareli ekranda dövüşte perde şeridi hiç çıkmaz (kat girişi çiplerine ve ad etiketlerine biniyordu); bulmaca kartı asılıyken perde kartı ve koç ipucu bekler; perde kartının içeriği kutuyla birlikte gelir (ilk saniye boş siyah kutuydu); dokunmatikte uyum duyurusu HUD'da hiç çıkmaz; sınıf seçiminde yapışık hazır çubuğu her zaman opak.
