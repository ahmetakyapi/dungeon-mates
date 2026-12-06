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
Kat girişi başlığı yatay telefonda tek satır, küçük, kurallar çipsiz ve daha erken (3,6 sn, yükleme perdesi dahil) katlanır.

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

Takım kararları (`CoopDock`) ve bekleyen kart seçimi çipi (`BuildPickChip`) sol sütunda: `.claude/rules/coop.md`.

**Telefonda dövüşte geçici kartlar** (`html[data-dm-combat]`): Kayıp Sayfa telefonda dövüş sırasında kart değil, kat notu
yuvasında tek satırlık çip ("Kayıp Sayfa · {başlık} · Defterde", `FloorNotes` → `lore.chip`, yuvaya girerken bir kez karar verilir;
tamamı Keşif Defteri'nde). Takım Odası kartı ("Eş Kollar", "İkiz Mühür") telefonda dövüşte tek satır: ikon + ad + ilerleme
(`coop.module.css` → `.roomCard`), kural ipucunda ve dövüş bitince geri gelir.

**Dik telefonda sıkı üst bant**: harita 88 px; ritim/zincir (`MoveHud`) sol sütunun dibinde değil joystick'in hemen üstünde
(`.gu-hud-move`, `--touch-joy-h`; sütunu ekranın ortasının altına uzatıyordu); dövüşte kat başlığı, Takım Hedefi ve mücadele
çipi çekilir (kat hedefi ve boss çubuğu kalır). Bant dövüşte ~%40-56'dan ~%29-34'e indi.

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

**Kart şeridi** (`BuildPick.tsx`, seviye ve tılsım teklifleri): tam ekran panel değil, üç küçük kart. Masaüstünde aksiyon
çubuğunun üstünde (açıkken aktif güç sırası şeridin üstüne çıkar, koç gizlenir: `html[data-dm-pick]`), yatay telefonda
iki kontrolün arasında altta (sol 140, sağ 192 px boşluk: düğme yayına binmez; aynı yuvayı paylaşan kat notu/Kayıp Sayfa
şeridin üstüne çıkar, `--bp-top`), dik telefonda düğme yayının hemen üstünde
(`--touch-arc-h`; eskiden üst bandın altından sarkıyor, kamera kahramanı onun altına, düğme yayının üstüne itiyordu; ayrıntı
kartın üstünde açılır). Şerit her yerleşimde `hudBand.foot`'a yazılır: kamera kahramanın ayağını aksiyon çubuğu gibi şeridin
üstünde tutar. Hareketi kesmez:
yalnız 1/2/3 (rakam satırı + tuş takımı; InputManager kullanmaz) seçer, 4 yeniden çeker (R etkileşim olduğu için
eskiden R'ydi), Esc yakalama aşamasında şeridi kapatır (duraklatma menüsü ikinci Esc'te); yazı alanında ve Ctrl/Alt/Meta ile
çalışmaz, düğmeler fareyle odak almaz (Boşluk saldırısı kartı seçmesin). Kartın ayrıntısı (metin, etiketlerin set
ilerlemesi n/3, set ve evrim ipucu) üstüne gelince / odakta ya da dokunmatikte basılı tutunca (380 ms; bırakınca kapanır,
seçmez) kartın üstünde açılır. Yakında canavar yoksa kendiliğinden açılır, dövüş
yaklaşınca çipe katlanır (B ya da çiple elle açılan şerit dövüşte de kalır); yerdeyken ve başka bir pencere açıkken
görünmez. HUD'un kendi pencereleri de sayılır: M ile büyük harita ve I ile silah envanteri açıkken şerit katlanır, kapanınca
geri gelir (`lib/hud-windows.ts` → `useHudWindow`, `GameClient` `otherOverlay`; eskiden "Seviye 2 · Yolunu Seç" açık haritanın
üstüne biniyordu). Yeni bir HUD penceresi `useHudWindow('<ad>', open)` ile kaydolur. **Duraklatma**: kendiliğinden açılan şerit dünyayı hiç durdurmaz (eskiden soloda sessizce donduruyordu, WASD
bozuk sanılıyordu). Solo (tek insan, botlar sayılmaz) B ya da çiple elle açılan şerit durdurur ve bunu şeridin üstünde
söyler ("Oyun Durdu · Kartını Seç", "Yürü ve devam et" / dokunmatikte "Oyuna dokun ve devam et"); herhangi bir hareket
tuşu (WASD, oklar) ya da dokunmatikte şeridin dışına basmak şeridi çipe katlar ve dünya sürer (`BuildPick` `paused`,
`GameClient` `stripPauses`). 1/2/3/4/Esc aynı. İki insanlı odada hiç durmaz.

**Kart şeridinin görünüşü**: masaüstünde daha geniş (en çok 940 px) ve büyük kartlar, arkasında yumuşak koyu havuz (oyun
alanını kapatmaz), başlık serif ve altın parıltılı, "Birini seç · 1 2 3" ipucu; şerit aşağıdan kayar, kartlar sırayla dağıtılır
(`--i`, `bp-card-in`), nadirlik rengi kartın üst kenarında ve arkasında bir kez parlayıp dinlenen bir haleyle (`data-tier`:
Sıradan < Ender/ustalık < Destansı < Efsane, `CardView.rarity`). Tuş rozetleri (1/2/3) kart renginde tuş kapağı. Set rozetleri
telefonda da görünür (ikon + n/3, en çok iki); kart bir set eşiğine (2/3 ya da 3/3) ulaştırıyorsa rozet parlar ve nefes alır
(`data-set`), set/evrim açan kartta "Set Açar" / "Evrim". Teklif gelince `playMenuOpen`, seçince `playButtonClick` (teklif başına bir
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
Kuşanabilir"; co-op zarı / ayrılmış: tam karşılaştırma + neden satırı) masaüstünde aksiyon çubuğunun üstünde, kart şeridi açıkken
şeridin üstünde (`--bp-top`); telefonda üst bandın altında, sahne kartı açıkken bekler. Kuşanma tostu ("Kuşanıldı: X ▲ +%N SH ·
Envanterde: Y", "Envantere Eklendi: X ▼ … · I ile seç") durum farkından, masaüstünde aynı alt yuvada, telefonda üst bandın altında.

**Son Direniş** (`HUD.tsx` → `DownedCard`, `CoopState.lastStand`): bütün takım yerdeyken yere düşme kartının üstünde
kırmızı çip "Son Direniş · N sn · Birbirinizi Kaldırın" (ruh: "Yerdekiler Birbirini Kaldırabilir"); telefonda ayrı çip yok,
kartın tek satırı "Son Direniş · N sn · yanındakini … kaldır" olur (alt yuva kat notlarıyla paylaşılır); kural `.claude/rules/coop.md`.

## Duraklatma, seçimler, eğitim, önsöz

Solo duraklatma: istemci isteği 2,5 sn'de bir yeniden bildirir (düşen olay kalıcı olmaz), kart/kutsama seçimi onaylanmazsa
`usePickRetry` yeniden gönderir, sonra eli açar.

**İlk eğitim** ("Temel Kontroller", `TutorialOverlay`) seferden önce açılır: co-op'ta lobide (sınıf seçiminde saat var), soloda sınıf
seçiminde; seferin ortasında co-op'ta hiç açılmaz, sefer başlarken açıksa kapanır. Kısa ekranda (≤520px yükseklik)
üç sütun, sıkı satırlar, kayan gövde altta solma + "Devamı aşağıda" düğmesi.

Önsöz / hikâye / boss girişi Enter'ı yakalama aşamasında tüketir (sohbet açılmaz). **Önsöz** co-op'ta seferin ortasında hiç açılmaz: lobide (opak,
eğitimden önce) oynar, sınıf seçimine geçilince kapanır. Geçiş ipucu (`skipHint`) masaüstünde "Boşluk ya da tıkla ve geç" (Enter
de geçer ama oyunda sohbet tuşu, öğretilmez), dokunmatikte "Dokun ve geç" (`useCoarsePointer`).

**Sınıf seçimi**: kart yalnız seçilince (rozet "Seçildi") ya da üstüne gelince / odakta renklenir; hiçbir şey seçili değilken
ayrıntı paneli Savaşçı'yı önizler ama kartı boyamaz (eskiden Savaşçı seçili görünüyor, düğme "Bir Sınıf Seç" diyordu).

**Kat kartı** ("Kat N Temizlendi"): yalnız oynanan kat için (`playedFloorRef`: faz 'playing'/'boss' görülen son kat);
`DM_START_FLOOR` ile atlanan katlar kart göstermez (eskiden "Kat 1 Temizlendi · 0 canavar").

Oyun sonu telefonda sıkı başlık (simge + başlık tek satır, giriş metni yok), liderlik satırı sayıların hemen altında.

Oyun içi menü ekranları (lobi, sınıf seçimi, davet, oyun sonu) `fx/ScreenAtmosphere` taşır:
duvar meşaleleri (md+) ve ekranın tonunda piksel toz/kor.

**Tek çip ölçüsü** (`game-ui.css` → `--chip-h` 30/28 px, `--chip-px`, `--chip-font`, `--chip-num` mono): kat hedefi, mücadele
izleyicisi, Takım Hedefi, karar çipi, kat notları ve tostlar aynı boyda; kat hedefi ve Takım Hedefi kuralı yalnız ilk ~6 sn yazar
(sonra ad + sayı, ayrıntı ipucunda), Takım Hedefi ikonu `link` (kupa mücadelelerin). Öldürme akışı yalnız elit/şampiyon/boss;
altın tostu yok (sayaç yeter). Geçici HUD süreleri ref'te değil, temizlediği duruma bağlı efektte (dev'de React çift bağlama
ref zamanlayıcısını öldürüyordu). Socket olay listeleri son 10'la sınırlı: yeni olay uzunlukla değil kimlikle (`WeakSet`) bulunur.
