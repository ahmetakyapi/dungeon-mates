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
- Canvas 2D · kahramanlar, silahlar, efektler kodla çizilir (`HeroSprites.ts`, `HeroArt.ts`); canavar/boss
  görselleri ve zemin/duvar dokuları açık lisanslı boyama görseller (`public/art/`, künye `public/art/CREDITS.md`,
  yükleyiciler `renderer/EntityArt.ts`, `renderer/PaintedWorld.ts`) · Web Audio synthesizer (sample yok)
- TypeScript strict, ID'ler `nanoid`

## Komutlar

```bash
npm run dev            # server :3001 (tsx watch) + client :3002 (next dev --turbo)
npm run build          # Next production build
npm run build:server   # tsc -p tsconfig.server.json → dist/server
npm run start:server   # node dist/server/index.js
npx tsc --noEmit       # tip kontrolü — her değişiklikten sonra
npm run check:<ad>     # combat · smoke · decals · hazards · revive · shop · modifiers · audio · boss · lobby · classes · content · maps · modes · weapons · challenges · bots
```

`check:*` betikleri `scripts/` altında, sunucusuz çalışır; `check:smoke` ayrıca
çalışan bir sunucu ister (`npm run dev:server`, port farklıysa `DM_SERVER=`).
İstemci sunucuyu `NEXT_PUBLIC_WS_URL`'den bulur (varsayılan `http://localhost:3001`).

## Yapı

```
shared/        Server ↔ client'ın TEK ortak noktası. types.ts hepsini yeniden dışa aktarır.
               constants (TICK_RATE 20), classes, monsters, combat, lore, palette, shop, talents…
server/        index.ts (Socket.IO), GameRoom.ts (oyun döngüsü, oda),
               entities/ (Player, Monster, MonsterAI, BossAI, Projectile), dungeon/DungeonGenerator.ts (kat düzenleri)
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
  oradan okur. Her sınıfın dört aktifi var: saldırı, yetenek (E), **ikinci yetenek** (C / sağ
  tık; `secondary`, `SECONDARY_MAX_COOLDOWNS` / `SECONDARY_MANA_COSTS` / `SECONDARY_TUNING`,
  sunucuda `Player.useSecondary` → `SkillEffects.resolveSecondary`), ultimate (F); bir de
  **pasifi** (`passive`, `PASSIVE_TUNING`). Yeni sınıf: `classes.ts` + `talents.ts` + `weapons.ts` + `Player.ts` +
  `HeroArt.ts` / `HeroSprites.ts` +
  `PortraitRenderer.ts`, sonra `npm run check:classes`.
- **Silahlar** (`shared/weapons.ts`): sınıf başına üç silah, ilki varsayılan. Sayıların hepsi
  orada — çarpanlar (`WEAPONS`), özel etkiler (`WEAPON_TUNING`), düşme/dükkân olasılıkları
  (`WEAPON_DROP_CHANCE`, `WEAPON_SHOP_CHANCE`), nadirlik rengi ve fiyat (`WEAPON_RARITY`).
  Sunucuda `Player.getWeapon` / `equipWeapon` + `server/WeaponEffects.ts` (temel saldırının
  mermisi ve isabet etkisi; yanma/kanama `Monster`'da durum, hasar `SkillHost` üzerinden).
  Silah sefer içinde bulunur (boss, şampiyon, elit, hazine odası, sandık, dükkân), yalnız
  takımdaki sınıflar için düşer, yerden etkileşimle (R) alınır ve eskisi yere bırakılır;
  sefer bitince sıfırlanır. İstemci: `hud/WeaponHud.tsx` (yuva, ipucu, bildirim),
  `renderer/WeaponFx.ts` (yerdeki silah). Değişiklikten sonra `npm run check:weapons`.
- **Yer alanları**: `GameState.zones` (asit havuzu, fitilli karışım, alev, tuzak, sis, buz ve
  birkaç tick yaşayan görsel işaretler) — sunucuda `server/SkillEffects.ts`, istemcide
  `renderer/ClassFx.ts` (durum farkı) + `renderer/SkillFx.ts` (ikinci yetenek çizimleri). Bu yetenekler için ayrı socket
  olayı yok; görsel ve ses durum farkından türetilir.
- **Canavarlar**: 29 normal (ikisi yalnız çağrılır: Yutan, Kaos Kırıntısı — `SUMMON_ONLY_MONSTERS`)
  + 9 boss — `shared/monsters.ts` (`MonsterType`, kat havuzu `MONSTER_POOL_BY_FLOOR`, davranış
  sabitleri `MONSTER_BEHAVIOR`, rol `MONSTER_ROLE`). Odalar `composePack` ile karılır (en çok bir
  destek, arka saf varsa bir ön saf). Yeni tür: istatistik + `ATTACK_PROFILES` +
  `monster-names.ts` + rol + havuz + görsel (`public/art/tokens/mon_<tür>.webp`; yoksa
  `ContentFx.drawFallbackMonster` gövdesi), YZ `server/entities/ContentAI.ts`, sonra
  `npm run check:content`.
- **Tehlike alanları** (`GameState.dangers`, `shared/dangers.ts`): canavar tarafının zemin
  alanları — kurulur (hasarsız, kaçma penceresi), vurur, bazıları yerde kalır. YZ yalnız istek
  bırakır (`dangerRequests` / `summonRequests` / `manaDrains`); `server/ContentDirector.ts`
  uygular (ölüm kancaları, destek bağları, Yutan sandığı da orada). İstemci
  `renderer/ContentFx.ts` — şekil sunucunun sınadığıyla aynı (`dangerContains`).
- **Zorluk**: dört kademe (Kolay, Normal, Zor, Kâbus) — `shared/difficulty.ts`. Oda sahibi
  lobide ya da sınıf seçiminde belirler (`room:set_difficulty`), `GameState.difficulty` ile
  yayılır; oyuncu sayısı ölçeği bunun üstüne çarpılır. Çarpan bileşene elle yazılmaz.
- **Oda türleri** (`RoomCategory`, `shared/rooms.ts`): hazine, dinlenme, tuzak, **Sunak**
  (üç kutsamadan biri — `shared/blessings.ts`), **Meydan** (mangalı yak, üç dalga),
  **Şampiyon** (adlı, iki özellikli elit; yalnız boss'suz katlarda). Sunak ve mangal tile
  değil, odanın merkez karosunda duran oda özelliğidir (`featureUsed`).
- **Elit özellikleri** `shared/elites.ts`, **durum komboları** (Kırılma, Patlama)
  `shared/status-combos.ts`, **sefer istatistikleri ve ödüller** `shared/run-stats.ts`
  (`game:run_summary`).
- **Bosslar**: kat 3 Demirci Koruyucu, 5 Selvira (Örümcek Kraliçe), 7 Taş Muhafız,
  8 Alev Şövalyesi, 10 Karanmir (final). **Bekçiler** (ara boss, boss'suz katların şampiyon
  odasında `MINIBOSS_CHANCE` ile): kat 2 Gorbak Reis, 4 Morga Ana, 6 Kirli Filiz, 9 Azhar.
  Hepsi `shared/bosses.ts`'te: faz eşikleri (`BOSS_PHASES`), yumuşak öfke sayacı, takım ölçeği
  (`partyExtra`), ayarlar (`BOSS_TUNING`), kat eşlemesi (`STORY_BOSS_BY_FLOOR`,
  `MINI_BOSS_BY_FLOOR`), Boss Koşusu / Sonsuz Derinlik havuzları (`BOSS_RUSH_POOL`,
  `ENDLESS_BOSS_POOL`). Mekanikler `server/entities/BossAI.ts` + `BossMechanics.ts`; Bekçi
  anlatısı `lore.ts` → `MINI_BOSS_LORE` (`bossLore(tür)` ikisini de okur). Değişiklikten sonra
  `npm run check:boss`.
- **Kat düzenleri** (`LayoutId`, `shared/layouts.ts`): Odalar, Mağara, Büyük Salon, Dehliz,
  Adalar, Halka, Arena. Kat başına ağırlıklı seçim `LAYOUT_WEIGHTS_BY_FLOOR`; üretici
  `server/dungeon/DungeonGenerator.ts` her düzende aynı sözleşmeyi verir (dikdörtgen oda ayak
  izi, 1-2 karo kapı, bağlantı onarımı, boss odası yaprak). Odanın içi şekilli olabilir; canavar
  ve ganimet `GameRoom.spawnPoint` / `safePoint` ile yerleştirilir, dikdörtgenden rastgele
  nokta seçilmez. Değişiklikten sonra `npm run check:maps`.
- **Modlar** (`GameModeId`, `shared/modes.ts`): Sefer (varsayılan), Sonsuz Derinlik, Boss
  Koşusu, Günlük Sefer, **Haftalık Sefer** (ISO haftasından tohumlu harita + o haftanın üç
  sabit mutatörü, zorluk Zor). Oda sahibi lobide ya da sınıf seçiminde belirler (`room:set_mode`),
  `GameState.mode` ile yayılır. Kat ilerleyişi (`nextFloor`, `isFinalFloor`, `isBossFloor`,
  `themeFloorOf`) oradan okunur; "10" elle yazılmaz. 10'dan derin katların adı `floorLore`.
  Günlük Sefer'de harita, kat etkileri ve oda dağıtımı `shared/rng.ts` tohumuyla (UTC gün)
  üretilir, dövüş `Math.random` kalır. Değişiklikten sonra `npm run check:modes`.
- **Mutatörler**: `FloorModifierKind` `'mutator'` (Cam Top, Kıtlık, Kısa Fitil, Bereket, Seçkin
  Akını) kat başına çekilmez (`ROLLABLE_MODIFIER_IDS` dışı); yalnız Haftalık Sefer'de, seferin
  tamamında geçerlidir. Haftanın üçlüsü `shared/challenges.ts` → `weeklyMutators` (havuzda dört
  eski takas da var). Sayılar `MODIFIER_EFFECTS`'te.
- **Mücadeleler** (`shared/challenges.ts`): her UTC günü 3 günlük (`DAILY_POOL`), her ISO haftası
  3 haftalık (`WEEKLY_POOL`) + sabit "Haftanın Seferi". Seçim tarihten tohumludur
  (`dailyChallenges`, `weeklyChallenges`, `isoWeekKey`); yeni hedef havuza tek satırdır (metrik
  `METRICS` tablosunda yoksa oraya da bir satır). İlerleme **yalnız sunucu sayaçlarından**
  hesaplanır: `RunSummary.party` (`RunPartyFacts`: aile öldürmeleri, kat, kusursuz kat, boss
  süreleri, sandık, Meydan, düşüş) + oyuncu satırları; sefer sürerken aynı sayaçlar
  `game:run_progress` ile 4 sn'de bir gelir. Takım sayaçları odadaki herkese yazılır. İstemci
  sayı uydurmaz; yeni hedef yeni bir sayaç istiyorsa önce sunucuya eklenir.
- **İlerleme** (`shared/progression.ts`, saf fonksiyonlar): Zindan Rütbesi (mücadele XP'si, 30
  seviye, 10 adlı rütbe), unvanlar (`TITLES`; `player:set_title` → `PlayerState.title`, lobide
  adın altında), günlük seri (bir gün kaçırmak bozmaz, uzun arada yarıya iner), 23 başarım
  (`ACHIEVEMENTS`, ilerleme `LifetimeStats`'tan). `applyRun` özeti bir kez işler (`runId`),
  ödülü bir kez verir. Yerel kayıt `src/lib/challenge-store.ts` (`dungeon-mates-challenges-v1`;
  ilk açılışta eski meta kayıttan kurulur, şard meta kaydına **eklenir**, hiçbir şey silinmez).
- **Kalıntılar** (`META_UPGRADES`): beş birinci kademe + altı ikinci kademe (`tier: 2`). Yeni
  bonus: `MetaBonusPayload` alanı + `GameRoom.handleClassSelect`'te `clampMeta` + `Player`.
- **Mücadele arayüzü** `src/components/game/challenges/` (kendi CSS modülü): `ChallengesButton`
  (düğme + panel; landing oyna paneli, lobi, oyun sonu), `ChallengeRuntime` (oyun sayfasındaki
  tek bağlantı: oyun içi izleyici, bildirim, özeti işleme, unvanı bildirme), `ChallengeResults`
  (oyun sonu bloğu), `PlayerTitle`. Değişiklikten sonra `npm run check:challenges`.
- **Geliştirme yardımcıları** (yalnız üretim dışı): `DM_START_FLOOR=n`, `DM_MODE=<mod>`,
  `DM_LAYOUT=<düzen>`, `DM_WEAPON_DROPS=1` (her katın başında bir silah),
  `DM_SPAWN=minotaur,boss_hag@0.4` (başlangıç odasına bu türler; `@` can oranı), `DM_GOD=1`
  (takım her tick tam can) sunucu ortam değişkenleri.
- **Anlatının tek kaynağı `shared/lore.ts`**: perdeler (Yüzey 1-4, Derinlikler 5-7,
  Ateşin Kalbi 8-10), kat adları, boss replikleri, prolog/epilog, tüccar. Kat adı,
  boss adı ya da hikâye metni bileşene elle yazılmaz, oradan okunur. Kralın adı
  **Karanmir**, enerjinin adı **Ateş-i Kadim** (eski "Mor'Khan" / "İlk Ateş" adları
  kaldırıldı). Evrenin uzun anlatımı `STORY.md`.
- **Oda akışı**: çok oyunculu lobi `room:start` ile sınıf seçimine geçer (odadaki herkes
  basabilir, en az `MIN_PLAYERS_TO_START` = 2 kişi; `GameRoom.startClassSelect`). Sınıf
  seçimi sırasında katılan oyuncuya faz ayrıca gönderilir. Solo'da lobi ve geri sayım yok.
- **Bot yoldaşlar** (`shared/bots.ts`, `server/BotController.ts`): oda sahibi lobide ya da sınıf
  seçiminde en çok `MAX_BOTS` (3) bot ekler/çıkarır (`room:add_bot` / `room:remove_bot`); "Tek Oyna"
  `?bots=n` ile botlu başlar ve o zaman oda co-op kurallarıyla oynar. Bot gerçek bir `Player`'dır
  (`PlayerState.isBot`, kimlik `bot_…`), her tick'te istemcinin göndereceği girdiyi üretir; hile yok,
  aynı bekleme süresi/mana/çarpışma. Botlar insanların açmadığı odaya girmez, merdiveni kendi
  başına kullanmaz, insan kalmayınca oda kapanır. Sayılar `BOT_TUNING`'de. İstemci:
  `game/BotControls.tsx` (+ `BotChip`). Değişiklikten sonra `npm run check:bots`
  (`BOT_RUNS=n` denge koşusu sayısı, `BOT_DEBUG=1` takılan koşunun dökümü).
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
- Landing tuvalleri mantıksal 16px/karo koordinatta çizer, arka depo cihaz yoğunluğundadır
  (`scene/kit.ts` → `densityFor`, karo katmanı `paintTiles` + `blitLayer`, HD=3). Boyama doku
  ya da canavar görseli geldiğinde `watchArt` ile yeniden pişirilir; kahramanlar tam piksel
  ölçekte (smoothing kapalı), canavarlar `SpriteCanvas` `figure` (CSS `--figure`) ile boyuna göre
  yerleşir. Modlar bölümü `shared/modes.ts`'ten okur. Görsel künyesi `/kunye`
  (`public/art/CREDITS.md`'yi derlemede okur; metin yalnız o dosyada durur).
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
