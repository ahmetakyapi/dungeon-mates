---
paths:
  - "src/components/landing/**"
  - "src/app/page.tsx"
  - "src/app/credits/**"
  - "src/styles/landing.css"
---

# Landing ("Derinlik")

- Dil "Derinlik": sakin, kaydırmayla anlatılan bir iniş. Zemin derin sıcak siyah, metin üç
  parşömen tonu, tek vurgu kor (`--ember`, tek birincil düğme rengi); degrade yalnız hikâyedeki
  ışık kaynağı olarak (meşale, ateş). Metafor metre: kat başına 24 m (`METERS_PER_FLOOR`),
  sağdaki cetvel içindekiler (`motion/DepthRail.tsx`, ≥1360px) derinliği yazar. Kök
  `landing/Landing.tsx` (menü, bölümler, kalıntı modalı); `app/page.tsx` yalnız sunucu kabuğu.
- Bölümler `landing/sections/` sırasıyla: Hero (oyna paneli + çerçeveli canlı oda + menü; aşağıda),
  Manifesto (yapışkan metin, kelimeler kaydırdıkça yanar), Together (üç adım + sayaçlar),
  Party (sabitlenen sahne: sınıflar tek tek sahneye çıkar), Combat (telegraph sahnesi +
  orantılı zaman çizgisi), Descent (sabitlenen 10 kat: perde dokusu geçişi, kat ve boss sırayla,
  derinlik göstergesi; final boss saklanır), Bosses (Karanmir sabitlenen sahne + boss/bekçi
  galerisi), Bestiary, Build (tılsım eli yelpazesi, set, evrim), Modes, Progress (mücadeleler,
  rütbe, Kadim Kalıntılar), Finale (`PixelFire`, oyna paneli, kontroller, `/credits`).
- **Hero = karşılama ve ana menü** (`sections/HeroSection.tsx`): masaüstünde solda başlık, giriş metni,
  `PlayPanel` (isim → Oda Kur [kor, tek birincil] / Tek Oyna; çizginin altında kodla katılma), sağda
  **çerçeveli pencere** (`HeroScene framed`: oda çerçeveye kırpılır, dövüşün tamamı ortada, en büyük tam
  ölçekte; ışık yalnız pencereden taşar), ikisinin altında **`HeroMenu`**: Mücadeleler, Keşif Defteri,
  Profilim, Liderlik Tablosu; her biri işaret + ad + ne olduğunu söyleyen tek satır + okurun kendi durumu
  (kalan günlük hedef, defterin doluluk ölçeri, seviye / rütbe ve en derin kat; yerel kayıtlardan, montajdan
  sonra; girişliyken Profilim hücresi kullanıcı adını taşır, girişsizken şeridin altında tek satır Üye Ol / Giriş Yap, `[account]`). Sprite hiçbir metnin üstünden geçmez: tam ekran sahne + perde düzenine dönülmez. Oyna paneli
  yalnız oynamaya başlatır; ikincil yerler panele düğme olarak eklenmez, `HeroMenu`'ye hücre olarak girer
  (Finale de aynı menüyü 2×2 gösterir). Dizilim: ≥1280 dört hücre tek şerit, 640-1279 2×2, <640 liste.
  <1024 alt alta: önce başlık + panel, sonra küçük pencere (16:10, telefonda 5:4), sonra menü; yatay
  telefonda (700-1023, yükseklik ≤600) yine yan yana, pencere ekran yüksekliğinde. Giriş hareketi: metin
  satır satır, pencere yerine oturur, menü hücreleri ardından (yalnız transform/opacity, perdeye bağlı CSS).
  Kodeks oyuncuya "Keşif Defteri" adıyla görünür (her yerde; kod adı `codex` kalır).
- Sabitlenen sahneler `.lp-pin` (uzun iz) + `.lp-pin-stage` (100svh sticky); ilerleme
  `useScene` → `useScroll`, geçişler sıralı (biri çıkmadan öteki girmez, üst üste metin yok).
  Hareket araçları `motion/Reveal.tsx` (`Reveal`, `Lines` kelime maskesi, `Near` tembel kurulum),
  `motion/Rolling.tsx` (dönen hane sayacı). Her sabitlenen bölümün reduced-motion'da durağan,
  okunur bir karşılığı var (`PartyStatic`, `DescentStatic`, kral durağan kart).
- **Sunucu uyandırma** (`src/lib/server-wake.ts`): Render ücretsiz katmanında oyun sunucusu boşta uyur (~30-50 sn). Landing
  açılır açılmaz `/health`'e dokunur (CORS'lu), oyun sayfası da; durum sekme içinde `sessionStorage`'ta taşınır, bekleme ekranı
  uyanmanın başladığı andan sayar. Socket değil; tek socket kuralı bozulmaz.
- İlk ziyaret girişinde ad büyük, altında ne olduğunu söyleyen tek satır, yükleme yazısı "Zindan hazırlanıyor · %N" (eskiden
  anlaşılmayan "−240 m"), "Geç · Esc" görünür hap düğme.
- İlk ziyaret girişi `motion/Intro.tsx`: kor + ad + yükleme çizgisi (boss görselleri, kat
  dokuları, yazı tipleri ön yüklenir), en az ~1,7 sn en çok 3,2 sn, perde yukarı kalkar.
  Boyamadan önce satır içi betik `html[data-dm-intro]` = play | skip; oturumda bir kez
  (sessionStorage `dm-intro-seen`), reduced-motion'da hiç; Geç / Esc / tıkla atlanır; JS yoksa
  CSS 6 sn'de kendisi açılır. İçerik perdenin altında sunucu HTML'inde hazır. Dönüşte başlık
  ve giriş metni opaklıktan değil yalnız kaymayla gelir (LCP).
- Başlıklar Title Case, sonda nokta yok (soru işareti kalır), tek kelimelik başlık yok;
  bölüm başlıklarının üstüne eyebrow/kicker konmaz. Küçük etiketler sans, normal harf, ≥12,5px;
  gövde ≥16px. Oyun içi ekranlarda `.dm-label` (`globals.css`), oyun içi `Button` büyük harfe çevirmez.
- Yazı tipleri: başlıklar Fraunces (`--font-serif`, opsz + SOFT; yalnız bu rotada `page.tsx`'te
  yüklenir), gövde Nunito (kök `layout.tsx`, oyunla ortak; Space Grotesk'ti), sayılar IBM Plex Mono. Piksel yazı tipi landing başlığında
  yok (kahramanlar vektör, canavarlar boyama). Bulanıklık/cam kart yok. Stiller
  `src/styles/landing.css` (`.lp` kapsamı, token'lar dosyanın başında).
- Bütün ad ve sayılar `landing/landing-data.ts` üzerinden `shared/`'dan okunur (sınıflar,
  canavarlar, bosslar, `lore.ts` katları ve replikleri, modlar, tılsımlar, `META_UPGRADES`);
  bileşene elle yazılmaz, sayı sözcükleri `word()` ile.
- Canavar ve boss görselleri tuval değil `<img loading="lazy">` (`public/art/tokens/`);
  tuvaller (`HeroScene` ~30 fps, `SpriteCanvas` tek ortak rAF, `TelegraphScene`, `PixelFire`)
  `Near` ile ekrana yaklaşınca kurulur, ekran dışında / gizli sekmede durur, reduced-motion'da
  tek durağan kare. Tuval araçları `landing/scene/kit.ts`. Alev, mangal ve takım işaretçisi (baş üstü üçgen) yol ile çizilir (`[status-vector]`, 10 Ara 2026: piksel kareler 3× büyütmede basamaklıydı). Lenis (`motion/SmoothScroll.tsx`)
  yalnız landing'de. Özel imleç yok.
- Menüdeki marka: `BrandMark` kor ışıklı küçük koyu karo içinde + Fraunces ad (`.lp-logo-badge`).
- Telefon ayrı tasarlanır: menüde yalnız logo + menü düğmesi (tam ekran menü), sabitlenen
  sahneler dar ekranda yeniden dizilir; 1440 ve 390'da taşma yok.
- Kaydırmaya bağlı efektler yalnız transform/opacity; her karede `clip-path` ve kaydırmada
  sayfa state'i güncellemek yok (değerler motion value / doğrudan DOM yazımıyla, menü zemini
  IntersectionObserver ile değişir).

**Adresler** (`[clean-urls]`, 8 Ara 2026; sahibi: "pathleri tutarlı yapalım, İngilizce kullanalım"): yollar İngilizce (`/game`,
`/leaderboard`, `/profile/[id]`, `/credits`); eski Türkçe yollar `next.config.js` → `redirects` ile kalıcı yönlenir. Oyun adresi isim
taşımaz: `/game?mode=solo`, `/game?room=KOD` (`room=new` kurar). İsim `lib/player-name.ts` kaydında; açılış formundan giren sekme
`joinGameUrl` ile oturum bileti alır (`hasRoomEntry`), oyun sayfası tekrar sormadan katılır, yenileme aynı odaya döner. Bileti olmayan
`?room=KOD` davet sayılır (isim sorulur). Eski `&name=` bağlantıları bir kez okunur ve adres çubuğundan silinir.

## Modlar duvarı ve yan sayfalar

22 Ara 2026.

- **Modes**: liste değil kart duvarı. Sefer iki hücre ve boyama arka planla, ötekiler kendi renginde. Kimlerin göründüğü `landing-data.ts` →
  `MODE_ART` (`[mode-art]`; yeni mod figürsüz derlenmez), metin ve kurallar `shared/modes.ts`'ten. Boyama arka planın kendi siyah kenarı vardır,
  `::after` kartın dışına taşırılarak gizlenir.
- **Descent**: boss'suz katlarda o katın havuzundan üç canavar (`[floor-dwellers]`, `dwellers(floor)`); sahne boş kalıyordu.
- **Manifesto**: arka planda mağara boyaması, iki ucu maskeyle söner (sert kenar bırakıyordu).
- **Künye, 404, hata**: `RecordsFrame` içinde; künyede her görsel kendi resmiyle listelenir. 404 ve hata ortak bileşen `components/records/LostRoom.tsx`.
- Oyun içi başlık yazısı Baloo 2 (`[display-tr]`, `src/app/layout.tsx`): önceki yazı tipinde Türkçe harfler yedek yazıya düşüyordu.
