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
çerçevelerinin altında; kat notları masaüstünde kat başlığının hemen altında, küçük çip, ~3 sn'de solar, en çok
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

**Kart şeridi** (`BuildPick.tsx`, seviye ve tılsım teklifleri): tam ekran panel değil, üç küçük kart. Masaüstünde aksiyon
çubuğunun üstünde (açıkken aktif güç sırası şeridin üstüne çıkar, koç gizlenir: `html[data-dm-pick]`), yatay telefonda
iki kontrolün arasında altta (sol 140, sağ 192 px boşluk: düğme yayına binmez), dik telefonda üst bandın hemen altında
(`--hud-band-end`; `hudBand.card` + `cardHard`: kamera kahramanı harita kenarında da altına alır). Masaüstü/yatay şerit
`hudBand.foot`'a yazılır: kamera kahramanın ayağını aksiyon çubuğu gibi şeridin üstünde tutar. Hareketi kesmez:
yalnız 1/2/3 (rakam satırı + tuş takımı; InputManager kullanmaz) seçer, 4 yeniden çeker (R etkileşim olduğu için
eskiden R'ydi), Esc yakalama aşamasında şeridi kapatır (duraklatma menüsü ikinci Esc'te); yazı alanında ve Ctrl/Alt/Meta ile
çalışmaz, düğmeler fareyle odak almaz (Boşluk saldırısı kartı seçmesin). Kartın ayrıntısı (metin, etiketlerin set
ilerlemesi n/3, set ve evrim ipucu) üstüne gelince / odakta ya da dokunmatikte basılı tutunca (380 ms; bırakınca kapanır,
seçmez) kartın üstünde açılır, dik telefonda şeridin altında. Yakında canavar yoksa kendiliğinden açılır, dövüş
yaklaşınca çipe katlanır (B ya da çiple elle açılan şerit dövüşte de kalır); yerdeyken ve başka bir pencere açıkken
görünmez. Solo (tek insan) şerit açıkken dünya durur; iki insanlı odada hiç durmaz.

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
eğitimden önce) oynar, sınıf seçimine geçilince kapanır; dokunmatikte ipucu "Dokun ve geç" (`useCoarsePointer`).

Oyun sonu telefonda sıkı başlık (simge + başlık tek satır, giriş metni yok), liderlik satırı sayıların hemen altında.

Oyun içi menü ekranları (lobi, sınıf seçimi, davet, oyun sonu) `fx/ScreenAtmosphere` taşır:
duvar meşaleleri (md+) ve ekranın tonunda piksel toz/kor.

**Tek çip ölçüsü** (`game-ui.css` → `--chip-h` 30/28 px, `--chip-px`, `--chip-font`, `--chip-num` mono): kat hedefi, mücadele
izleyicisi, Takım Hedefi, karar çipi, kat notları ve tostlar aynı boyda; kat hedefi ve Takım Hedefi kuralı yalnız ilk ~6 sn yazar
(sonra ad + sayı, ayrıntı ipucunda), Takım Hedefi ikonu `link` (kupa mücadelelerin). Öldürme akışı yalnız elit/şampiyon/boss;
altın tostu yok (sayaç yeter). Geçici HUD süreleri ref'te değil, temizlediği duruma bağlı efektte (dev'de React çift bağlama
ref zamanlayıcısını öldürüyordu). Socket olay listeleri son 10'la sınırlı: yeni olay uzunlukla değil kimlikle (`WeakSet`) bulunur.
