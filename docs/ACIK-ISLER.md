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

- [ ] **Dokunmatik yetenek vurgusu**: `TouchControls` düğmeleri kendini çizer; masaüstü aksiyon
      çubuğundaki "hazır" sıçraması ve Ulti açılış anı (Yeni çipi, ışınlar) telefonda yok.
- [ ] **Akıcılık turu gerçek cihazda denenmedi** (7 Ara 2026): takla, sakin kamera, gövde 0,34, köşe kaydırma, kare hızı
      bağımsızlığı; ikinci turda yerel tahmin (tuştan harekete ~20-45 ms), saldırı tahmini (poz + iz + ses basınca), CSS ince
      kaydırma, yumuşak sarsıntı/itme, ara değerleme saati. Sanal makinede ölçüldü; gerçek 144/240 Hz ekranda, telefonda ve
      Render sunucusuyla (gerçek gecikme) dene. Canavarlar hâlâ ara değerlemeyle (~60-90 ms geride) çizilir; boss hücumlarında
      geç paket duraklaması görülürse `EXTRAP_MS` canavarlara ayrı ayarlanabilir.
- [x] **Giriş ve yükleme ekranları** (7 Ara 2026): sunucu önceden uyandırma (`lib/server-wake.ts`), kapı açılan bekleme
      ekranı, beklerken önsöz filmi, yükleme ekranında iniş animasyonu.
- [ ] **Sahibinin 7 Ara 2026 listesi** (çoğu yapıldı): kalan Haydut akıcılığı, katlar, kamera açıları, yeteneklerin ne işe
      yaradığının anlatımı. Yapıldı: harita genişletme, oyun sonu ekranı, takla/koşu hissi, vuruş tahmini, doku kalitesi
      (yumuşatma), ulti/yetenek sinematikleri (`UltFx`), kahramana girmeyen canavarlar (`HERO_STANDOFF`), Öfke Hücumu atılması,
      sandık açılış animasyonu, gün ışığı + yosunlu/turkuaz zemin (`[verdant]`), okunaklı yazı tipleri (Nunito/Fredoka) ve
      kapsül çubuklar, tuş kapakları, sayılı mana (`[readable]`).
- [ ] **Modları kolaylaştırma bantlara takılıyor** (7 Ara 2026): Normal'de canavar hasarı ×0,92 `check:power` (tek kişi
      1-3. kat ≥%4) ve `check:bossfight` (yerinde duran 6-10. kat ≥%65 silinir) bantlarını bozdu, Normal'e 3. can hakkı da.
      Yapılan: iksir Normal 1,15 / Kolay 1,4, Kolay 4 can. Daha fazlası için bantların kendisi değişmeli — sahibine soruldu.
- [ ] **Sandık açılışı ve yeni zemin gerçek cihazda**: `Features.renderOpening`, `PaintedWorld.tintGround` (parça pişirmede
      üç ek geçiş) telefonda kare/pişirme süresiyle ölçülmedi.
- [x] **Harita genişletme** (7 Ara 2026): koridor 4 (`CORRIDOR_WIDTH`), odalar +2, harita 56-80; `ROOM_AREA_PER_MONSTER`
      29 ile canavar sayısı eskisi gibi; `check:full` + `check:live` geçti.
- [ ] **Kan Kokusu denetimi kırılgan**: `check:power` "saldırı kalıntılarının hepsi bir işe yarar —
      kan_kokusu" `PF_SEED_BASE=19000`'de kırılıyor; sınıf başına tek çıplak yürüyüşe dayanıyor.
      Daha çok yürüyüş ya da kritik çarpanını hesaba katan ölçü.
- [ ] **Simyacı ve Büyücü hissi**: Simyacı saldırı beklemesi 700 → 560 ms, Büyücü ateş uyumu
      %18 → %24 oldu; tarayıcıda oynanarak denenmedi.
- [ ] **Sınıf seçimi 1280×720**: bazı yetenek metinleri kesik (tamamı üstüne gelince); kısa metinli
      sınıfta (Büyücü) 900 px+ ekranda panel altında boşluk; dik telefonda hazır çubuğu yazısı iki satır.
- [ ] **Kat başı**: hikâye kartı rehber okunun üstüne binebiliyor.
- [ ] **Boss dövüşü masaüstü**: dünya yazıları kalabalık.
- [ ] **Telefon dik**: kart şeridi kahramanı kısmen örtüyor; kat giriş kartı şeridin üstüne çıkıyor.
- [ ] **İlk kare maliyeti**: sanal makinede profillendi (7 Ara 2026): oyun başındaki uzun kareler kahraman pişirmesi değil,
      yüksek kademede yazılımsal `renderBloom` + `blitLightFull` (GPU'suz). Gerçek cihazda `?perf=1` ile yeniden ölç.
- [ ] **Kare ölçümü**: kare aralığı sayıları kalabalık sanal makinede ölçüldü; gerçek cihazda yeniden ölç (`?perf=1`).
