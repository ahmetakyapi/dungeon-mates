# Dungeon Mates — Claude Code Proje Kılavuzu

## Commit yazarı

Commitler her zaman `Ahmet Akyapı <ahmetakyapii@gmail.com>` adına atılır;
yazarı yalnızca "Claude" olan commit atılmaz. Claude, mesajın sonundaki
`Co-Authored-By: Claude …` satırıyla ortak yazar olarak görünür. Oturum
başında, ilk committen önce:

```bash
git config user.name "Ahmet Akyapı"
git config user.email "ahmetakyapii@gmail.com"
```

Bu kural sahibinin tüm repolarında geçerli (9 Ekim 2026).

## Proje

Tarayıcıda 2-4 oyunculu (solo da açık) co-op pixel-art zindan oyunu: Zephara'nın
10 katına inip Kral Karanmir'e ulaşmak. Arayüz Türkçe.

- Next.js 14 App Router + React 18 + Framer Motion + Tailwind 3.4 (`dm-*` renkleri) · Lenis yalnız landing'de
- Socket.IO 4.7 sunucusu (`server/`, tsx) — **server authoritative**, istemci yalnız çizer
- Canvas 2D, tüm sprite'lar prosedürel (sprite sheet yok) · Web Audio synthesizer (sample yok)
- TypeScript strict, ID'ler `nanoid`

## Komutlar

```bash
npm run dev            # server :3001 (tsx watch) + client :3002 (next dev --turbo)
npm run build          # Next production build
npm run build:server   # tsc -p tsconfig.server.json → dist/server
npm run start:server   # node dist/server/index.js
npx tsc --noEmit       # tip kontrolü — her değişiklikten sonra
npm run check:<ad>     # combat · smoke · decals · hazards · revive · shop · modifiers · audio · boss · lobby · classes
```

`check:*` betikleri `scripts/` altında, sunucusuz çalışır; `check:smoke` ayrıca
çalışan bir sunucu ister (`npm run dev:server`, port farklıysa `DM_SERVER=`).
İstemci sunucuyu `NEXT_PUBLIC_WS_URL`'den bulur (varsayılan `http://localhost:3001`).

## Yapı

```
shared/        Server ↔ client'ın TEK ortak noktası. types.ts hepsini yeniden dışa aktarır.
               constants (TICK_RATE 20), classes, monsters, combat, lore, palette, shop, talents…
server/        index.ts (Socket.IO), GameRoom.ts (oyun döngüsü, oda),
               entities/ (Player, Monster, MonsterAI, BossAI, Projectile), dungeon/DungeonGenerator.ts (BSP)
src/app/       page.tsx (landing), game/page.tsx (oyun orkestrasyonu), layout, OG görselleri
src/components/game/     Oyun içi ekranlar ve HUD
src/components/landing/  Landing bölümleri; scene/ (tuval araçları), motion/ (DungeonGate, PixelFire, SmoothScroll)
src/components/fx/       Sayfa geçişleri
src/hooks/     useGameSocket (tek socket), useGameLoop (tek rAF), useSound
src/game/      renderer/ (GameRenderer, SpriteRenderer, ParticleSystem, Camera, DecalSystem…),
               audio/SoundManager, input/ (InputManager, TouchControls)
```

Canvas mantıksal çözünürlüğü masaüstünde 480×270, mobilde 360×240 (`GameRenderer.ts`).

## Oyun ve Hikâye

- **Sınıflar (6)**: Savaşçı, Büyücü, Okçu, Şifacı, Haydut, Simyacı — `shared/classes.ts`.
  Sıra `CLASS_ORDER`, yetenek adı/ikonu/metni `CLASS_SKILLS`; sınıf seçimi, HUD ve eğitim
  oradan okur. Yeni sınıf: `classes.ts` + `talents.ts` + `Player.ts` + `ClassSprites.ts` +
  `PortraitRenderer.ts`, sonra `npm run check:classes`.
- **Yer alanları**: `GameState.zones` (asit havuzu, fitilli karışım) — sunucuda
  `server/SkillEffects.ts`, istemcide `renderer/ClassFx.ts`. Bu yetenekler için ayrı socket
  olayı yok; görsel ve ses durum farkından türetilir.
- **Canavarlar**: 12 normal + 5 boss — `shared/monsters.ts` (`MonsterType`).
- **Bosslar**: kat 3 Demirci Koruyucu, 5 Selvira (Örümcek Kraliçe), 7 Taş Muhafız,
  8 Alev Şövalyesi, 10 Karanmir (final). Eşleme `GameRoom.ts` → `bossTypeMap`.
- **Anlatının tek kaynağı `shared/lore.ts`**: perdeler (Yüzey 1-4, Derinlikler 5-7,
  Ateşin Kalbi 8-10), kat adları, boss replikleri, prolog/epilog, tüccar. Kat adı,
  boss adı ya da hikâye metni bileşene elle yazılmaz, oradan okunur. Kralın adı
  **Karanmir**, enerjinin adı **Ateş-i Kadim** (eski "Mor'Khan" / "İlk Ateş" adları
  kaldırıldı). Evrenin uzun anlatımı `STORY.md`.
- **Oda akışı**: çok oyunculu lobi `room:start` ile sınıf seçimine geçer (odadaki herkes
  basabilir, en az `MIN_PLAYERS_TO_START` = 2 kişi; `GameRoom.startClassSelect`). Sınıf
  seçimi sırasında katılan oyuncuya faz ayrıca gönderilir. Solo'da lobi ve geri sayım yok.
- **Davet bağlantısı** `/game?room=KOD` (isim yok) → `JoinPrompt` isim sorar. Oyuncu adı
  `src/lib/player-name.ts`'te saklanır; solo, "Tekrar Oyna" ve landing formu oradan okur.

## Kritik Kurallar

### Mimari
- **Server authoritative** — combat sonucu istemcide ASLA hesaplanmaz.
- **Tek socket**: `useGameSocket.ts` dışında socket oluşturma.
- **`src/` içinden `server/` import etme** — yalnız `shared/`.

### Performans
- Render döngüsünde allocation yok (`new`, spread, `map`, `filter` yasak).
- Particle havuzunu bozma (`ParticleSystem.ts` → `MAX_PARTICLES` sabit havuz + free list).
- Tek `requestAnimationFrame` döngüsü (`useGameLoop`) — ikincisini açma.
- Canvas context'i her karede yeniden alma — cache'le.

### TypeScript
- `as unknown as T` kullanma (mevcut iki istisna: `useGameLoop.ts` TouchControls, `lib/haptics.ts`).
- Magic string/number yerine `shared/`'daki union/sabitler.
- Yeni entity ID → `nanoid()`.

### Socket.IO
- Transport polling-first → websocket upgrade (mobil güvenilirlik); istemci ve sunucu aynı sırada.
- İstemci: 10 reconnect denemesi, 15 sn timeout, `visibilitychange` handler.
- `useEffect` içindeki her listener cleanup'ta kaldırılır (`socket.off`).

### Landing
- İlk ziyarette piksel zindan kapısı açılışı (`DungeonGate.tsx`, sayaç yok): saf CSS
  keyframe, oturumda bir kez (sessionStorage), reduced-motion'da hiç oynamaz.
- Oyun içi ekranlarda da başlık üstü künye yok; küçük etiketler `.dm-label` (sans, ≥12,5px,
  normal harf — `globals.css`). `PixelButton` CSS ile büyük harfe çevirmez, metin elle yazılır.
- Bölüm başlıklarının üstüne eyebrow/kicker satırı konmaz; `.dm-eyebrow` yalnız işlevsel
  etiketlerde (perde numarası, sınıf rolü, "Kontroller").
- Başlıklar Title Case, sonda nokta yok (soru işareti kalır), tek kelimelik başlık yok
  ("İn." kaldırıldı). Küçük etiketler sans, normal harf, ≥12px.
- Katlar dikey kuyu (`landing/FloorShaft.tsx`: perde başlıkları yapışkan, katlar alt alta,
  her kat kendi paletinde gerçek karo şeridi — `TileStrips.tsx`). Yatay kayan sabit galeri
  başka projelerde var, buraya geri getirme. Özel imleç yok.
- Sayfanın dili "meşale ışığında zindan": hero tam ekran, oyunun kendi `SpriteRenderer`'ıyla
  çizilen aydınlatılmış oda (`HeroScene.tsx` — takım, canavarlar, telegraph, ganimet; fareyi
  izleyen meşale ışığı yalnız bu sahnede). Oyna paneli (`PlayPanel.tsx`: isim, Oda Kur, Tek Oyna,
  koda katıl) ilk ekranda ve sayfa sonunda. Her bölüm bir alt katın taş paletini alır
  (`floorTheme` → CSS değişkenleri), aralarında `WallBand` duvar şeridi. Ortak tuval araçları
  `landing/scene/kit.ts`. Alt bilgide `PixelFire` (Doom tarzı hücresel ateş, oyna düğmelerinin
  üstünde harlanır). Tuvallerin hepsi ekranda değilken / gizli sekmede durur, reduced-motion'da
  tek durağan kare.
- Sınıf, canavar, boss, kat ve kalıntı bölümleri veriden okunur (`shared/classes.ts`,
  `monsters.ts`, `lore.ts`, `META_UPGRADES`); sayı ya da ad bileşene elle yazılmaz. Sprite'ı
  henüz çizilmemiş sınıf silüetle görünür (`SpriteCanvas.tsx`, tek ortak rAF).
- Yazı tipleri: başlıklar Jersey 10 (`--font-display`, piksel; yalnız başlık ve kısa vurgu),
  gövde Space Grotesk, sayılar IBM Plex Mono. Çerçeveler basamaklı piksel kenar (`.lp-px`),
  bulanıklık/cam kart yok. Landing stilleri `src/styles/landing.css` (`.lp` kapsamı).
- Oyun içi menü ekranları (lobi, sınıf seçimi, davet, oyun sonu) `fx/ScreenAtmosphere` taşır:
  duvar meşaleleri (md+) ve ekranın tonunda piksel toz/kor.
- Kaydırmaya bağlı efektler yalnız transform/opacity; her karede `clip-path` ve kaydırmada
  sayfa state'i güncellemek yok (menü çubuğunun zemini IntersectionObserver ile değişir).

## Commit Formatı

```
<tip>: <kısa açıklama>      # tip: feat, fix, style, refactor, docs, chore, perf
```

## Skill'ler

`.claude/skills/` altında, ilgili dosyada çalışırken kendiliğinden devreye girer:
`game-dev-specialist`, `canvas-render-pipeline`, `pixel-art-sprites`, `monster-ai-design`,
`multiplayer-netcode`, `procedural-audio`, `nextjs-app-router`, `nextjs-anti-patterns`,
`nextjs-game-integration`, `game-production`, `context-management`.
Skill metinlerindeki sayılar ve adlar (ör. "14 canavar", "Mor'Khan") eskimiş olabilir —
çelişkide kod ve `shared/` geçerlidir.
