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
- [ ] **Sahibinin 7 Ara 2026 listesi** (yarısı açık): her sınıfın vuruş hissi ve akıcılığı, Haydut, modları biraz kolaylaştırma,
      sandık açma / eşya toplama geri bildirimi, katlar; tuşlar ve HUD boyutu, kamera açıları, yeteneklerin ne işe yaradığının
      anlatımı, harita dolaşımı ve odaların okunurluğu, doku kalitesi, performans. Yapıldı: harita genişletme, oyun sonu ekranı,
      takla tahmini + öne yüklü takla, koşarken saldırı.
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
- [ ] **Ulti seviyesi elle yazılı**: `HUD.tsx`, `ClassSelect.tsx`, `TutorialOverlay.tsx` hâlâ 5 yazıyor;
      `shared/constants.ts` → `ULTIMATE_UNLOCK_LEVEL` kullanılmalı.
- [ ] **İlk kare maliyeti**: kahraman pişirme yüklemeden sonraki ilk karelerde ~180 ms; önceden ısıt.
- [ ] **Kare ölçümü**: kare aralığı sayıları kalabalık sanal makinede ölçüldü; gerçek cihazda yeniden ölç (`?perf=1`).
