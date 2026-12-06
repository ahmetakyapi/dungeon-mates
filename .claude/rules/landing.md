---
paths:
  - "src/components/landing/**"
  - "src/app/page.tsx"
  - "src/app/kunye/**"
  - "src/styles/landing.css"
---

# Landing ("Derinlik")

- Dil "Derinlik": sakin, kaydırmayla anlatılan bir iniş. Zemin derin sıcak siyah, metin üç
  parşömen tonu, tek vurgu kor (`--ember`, tek birincil düğme rengi); degrade yalnız hikâyedeki
  ışık kaynağı olarak (meşale, ateş). Metafor metre: kat başına 24 m (`METERS_PER_FLOOR`),
  sağdaki cetvel içindekiler (`motion/DepthRail.tsx`, ≥1360px) derinliği yazar. Kök
  `landing/Landing.tsx` (menü, bölümler, kalıntı modalı); `app/page.tsx` yalnız sunucu kabuğu.
- Bölümler `landing/sections/` sırasıyla: Hero (`HeroScene` + parallax + oyna paneli),
  Manifesto (yapışkan metin, kelimeler kaydırdıkça yanar), Together (üç adım + sayaçlar),
  Party (sabitlenen sahne: sınıflar tek tek sahneye çıkar), Combat (telegraph sahnesi +
  orantılı zaman çizgisi), Descent (sabitlenen 10 kat: perde dokusu geçişi, kat ve boss sırayla,
  derinlik göstergesi; final boss saklanır), Bosses (Karanmir sabitlenen sahne + boss/bekçi
  galerisi), Bestiary, Build (tılsım eli yelpazesi, set, evrim), Modes, Progress (mücadeleler,
  rütbe, Kadim Kalıntılar), Finale (`PixelFire`, oyna paneli, kontroller, `/kunye`).
- Sabitlenen sahneler `.lp-pin` (uzun iz) + `.lp-pin-stage` (100svh sticky); ilerleme
  `useScene` → `useScroll`, geçişler sıralı (biri çıkmadan öteki girmez, üst üste metin yok).
  Hareket araçları `motion/Reveal.tsx` (`Reveal`, `Lines` kelime maskesi, `Near` tembel kurulum),
  `motion/Rolling.tsx` (dönen hane sayacı). Her sabitlenen bölümün reduced-motion'da durağan,
  okunur bir karşılığı var (`PartyStatic`, `DescentStatic`, kral durağan kart).
- İlk ziyaret girişi `motion/Intro.tsx`: kor + ad + yükleme çizgisi (boss görselleri, kat
  dokuları, yazı tipleri ön yüklenir), en az ~1,7 sn en çok 3,2 sn, perde yukarı kalkar.
  Boyamadan önce satır içi betik `html[data-dm-intro]` = play | skip; oturumda bir kez
  (sessionStorage `dm-intro-seen`), reduced-motion'da hiç; Geç / Esc / tıkla atlanır; JS yoksa
  CSS 6 sn'de kendisi açılır. İçerik perdenin altında sunucu HTML'inde hazır. Dönüşte başlık
  ve giriş metni opaklıktan değil yalnız kaymayla gelir (LCP).
- Başlıklar Title Case, sonda nokta yok (soru işareti kalır), tek kelimelik başlık yok;
  bölüm başlıklarının üstüne eyebrow/kicker konmaz. Küçük etiketler sans, normal harf, ≥12,5px;
  gövde ≥16px. Oyun içi ekranlarda `.dm-label` (`globals.css`), `PixelButton` büyük harfe çevirmez.
- Yazı tipleri: başlıklar Fraunces (`--font-serif`, opsz + SOFT; yalnız bu rotada `page.tsx`'te
  yüklenir), gövde Space Grotesk, sayılar IBM Plex Mono. Piksel yazı tipi landing başlığında
  yok (kahramanlar vektör, canavarlar boyama). Bulanıklık/cam kart yok. Stiller
  `src/styles/landing.css` (`.lp` kapsamı, token'lar dosyanın başında).
- Bütün ad ve sayılar `landing/landing-data.ts` üzerinden `shared/`'dan okunur (sınıflar,
  canavarlar, bosslar, `lore.ts` katları ve replikleri, modlar, tılsımlar, `META_UPGRADES`);
  bileşene elle yazılmaz, sayı sözcükleri `word()` ile.
- Canavar ve boss görselleri tuval değil `<img loading="lazy">` (`public/art/tokens/`);
  tuvaller (`HeroScene` ~30 fps, `SpriteCanvas` tek ortak rAF, `TelegraphScene`, `PixelFire`)
  `Near` ile ekrana yaklaşınca kurulur, ekran dışında / gizli sekmede durur, reduced-motion'da
  tek durağan kare. Tuval araçları `landing/scene/kit.ts`. Lenis (`motion/SmoothScroll.tsx`)
  yalnız landing'de. Özel imleç yok.
- Telefon ayrı tasarlanır: menüde yalnız logo + menü düğmesi (tam ekran menü), sabitlenen
  sahneler dar ekranda yeniden dizilir; 1440 ve 390'da taşma yok.
- Kaydırmaya bağlı efektler yalnız transform/opacity; her karede `clip-path` ve kaydırmada
  sayfa state'i güncellemek yok (değerler motion value / doğrudan DOM yazımıyla, menü zemini
  IntersectionObserver ile değişir).
