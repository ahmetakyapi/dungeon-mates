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
- Canvas 2D · kahramanlar, silahlar, efektler kodla çizilir (vektör chibi `ChibiHero.ts`, pişirme ve önbellek `HeroSprites.ts`); canavar/boss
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
npm run check:<ad>     # combat · smoke · decals · hazards · revive · shop · modifiers · audio · boss · lobby · classes · content · maps · modes · weapons · challenges · bots · power · events · puzzles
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
src/components/landing/  Landing.tsx (kök), sections/ (bölümler), landing-data.ts, scene/ (tuval araçları),
               motion/ (Intro, Reveal, Rolling, DepthRail, PixelFire, SmoothScroll)
src/components/fx/       Sayfa geçişleri
src/hooks/     useGameSocket (tek socket), useGameLoop (tek rAF), useSound
src/game/      renderer/ (GameRenderer, SpriteRenderer, ParticleSystem, Camera, DecalSystem…),
               audio/ (SoundManager, engine/, music/), input/ (InputManager, TouchControls)
```

Canvas mantıksal çözünürlüğü masaüstünde 480×270, mobilde 360×240 (`GameRenderer.ts`).

**Vuruş hissi** (istemci, durum farkından türetilir): varlık başına tepki saati
(`EntityReact`: vuruş anı/yönü, dönüş, saldırı, doğuş, son yerel vuruş) →
boyama canavar pozu `EntityArt.drawEntityArtPosed` (`ART_POSE`: beyaz parlama, ezilme,
geri tepme, hazırlık eğilmesi + parıltı, hamle, dönüş sıkışması, doğuş, durum tonları,
elit aurası); kahraman pozu `renderPlayers` içinde `drawHero` çevresinde dönüşüm
(sprite kaynağına dokunmaz). Sabit havuzlu efektler `renderer/CombatFx.ts`: çarpma
halkası, kritik parıltısı, silah izi, ışık sütunu, ölüm parçaları (canavar kendi
resminden üçgen parçalara ayrılır). Hitstop ve kamera itmesi yalnız yerel oyuncunun
vuruşunda (`sourceId`); boss vuruş flaşı seyrek ve soluk; azaltılmış hareket
(`reducedMotion` ya da sistem tercihi) sarsıntı/itme/flaşı kapatır. Telegraf ve
kurulan tehlike kenarları efektlerin üstüne yeniden çizilir. Hasar olayları
`seq` ile işlenir (dizi kırpıldığı için indeks kullanılmaz).

## Oyun ve Hikâye

- **Sınıflar (6)**: Savaşçı, Büyücü, Okçu, Şifacı, Haydut, Simyacı — `shared/classes.ts`.
  Sıra `CLASS_ORDER`, yetenek adı/ikonu/metni `CLASS_SKILLS`; sınıf seçimi, HUD ve eğitim
  oradan okur. Her sınıfın dört aktifi var: saldırı, yetenek (E), **ikinci yetenek** (C / sağ
  tık; `secondary`, `SECONDARY_MAX_COOLDOWNS` / `SECONDARY_MANA_COSTS` / `SECONDARY_TUNING`,
  sunucuda `Player.useSecondary` → `SkillEffects.resolveSecondary`), ultimate (F); bir de
  **pasifi** (`passive`, `PASSIVE_TUNING`). Yeni sınıf: `classes.ts` + `talents.ts` + `weapons.ts` + `Player.ts` +
  `ChibiHero.ts` (palet `LOOKS`, çizim `ART`; portre aynı figürden gelir) +
  `HeroWeapons.ts` (ikon), sonra `npm run check:classes`.
- **Silahlar** (`shared/weapons.ts`): sınıf başına üç silah, ilki varsayılan. Sayıların hepsi
  orada — çarpanlar (`WEAPONS`), özel etkiler (`WEAPON_TUNING`), düşme/dükkân olasılıkları
  (`WEAPON_DROP_CHANCE`, `WEAPON_SHOP_CHANCE`), nadirlik rengi ve fiyat (`WEAPON_RARITY`).
  Sunucuda `Player.getWeapon` / `equipWeapon` + `server/WeaponEffects.ts` (temel saldırının
  mermisi ve isabet etkisi; yanma/kanama `Monster`'da durum, hasar `SkillHost` üzerinden).
  Silah sefer içinde bulunur (boss, şampiyon, elit, hazine odası, sandık, dükkân), yalnız
  takımdaki sınıflar için düşer, yerden etkileşimle (R) alınır ve eskisi yere bırakılır;
  sefer bitince sıfırlanır. İstemci: `hud/WeaponHud.tsx` (yuva, ipucu, bildirim),
  `renderer/WeaponFx.ts` (yerdeki silah). Değişiklikten sonra `npm run check:weapons`.
- **Tılsımlar / sefer içi build** (`shared/relics.ts`, kodda `relic`; "Kadim Kalıntılar" meta
  katmanıyla karışmasın diye oyuncuya "Tılsım"): 38 tılsım, dört nadirlik, dokuz etiket (ateş,
  buz, zehir, kritik, çağrı, kalkan, hız, mana, yoldaş). Aynı etiketten 2 ve 3 ayrı tılsım set
  bonusu açar (`SET_BONUSES`), silah + tılsım silahı evriltir (`EVOLUTIONS`, 7). Seviye atlamak
  ve tılsım ödülleri (hazine/şampiyon şansla, boss her zaman, sunak şansla, dükkân) aynı "üçten
  birini seç" teklifidir: `GameState.buildOffers[id]` (kartlar `t:` ustalık, `r:` tılsım ya da
  derece, `b:` lütuf), `player:pick_card` / `player:reroll_cards`. Teklif sunucuda bekler, oyun
  durmaz; istemci (`game/BuildPick.tsx`) yakında canavar yoksa açar, yoksa HUD'da çip (B).
  Bütün etkiler `server/RelicEffects.ts`'te (GameRoom'da yalnız kanca); botlar
  `botPickCard`. Görünüm: `renderer/RelicFx.ts` (ruhlar, evrim halesi), `BuildSheet` (tılsım,
  derece, set ilerlemesi). Sayılar `BUILD_TUNING` / `RELIC_TUNING`; değişiklikten sonra
  `npm run check:power` (veri + akış + 1-4 oyuncu × 4 zorluk güç eğrisi + tek tılsım sınırı).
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
- **Bulmaca odaları** (`'puzzle'`, `shared/puzzles.ts`): beş bulmaca (Basınç Taşları, Taş İtme,
  Mangal Sırası, Işık Aynası, Hafıza Karoları) + beş zamanlama (Diken Koridoru, Alev Çarkı,
  Kaya Yağmuru, Çöken Zemin, Sekme Kulesi). Oda baştan temizdir, merdiveni hiç kilitlemez;
  başlangıç taşına basınca başlar, sandığın kademesi (Bronz/Gümüş/Altın) süre, yanlış ve
  vuruşa göre; kaybetmek yalnız sandığı mühürler. Sayılar ve kat/mod ağırlıkları
  `shared/puzzles.ts` (`PUZZLE_CHANCE_BY_FLOOR`, `PUZZLE_KIND_WEIGHTS_BY_FLOOR`,
  `PUZZLE_MODE_MULT`); düzen `server/PuzzleLayouts.ts` (üreticinin kendi tohumlu akışıyla),
  kurallar `server/PuzzleDirector.ts` (`GameState.puzzles`), istemci `renderer/PuzzleFx.ts` +
  `hud/PuzzleStatus.tsx`. Botlar başlatmaz, iterek/basarak bozmaz, süren odadan çıkar,
  Basınç Taşları'nda boştaki taşı tutar. Değişiklikten sonra `npm run check:puzzles`.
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
- **Kuşatma / Hız Koşusu / Lanetli Sefer** (`server/ModeDirector.ts`): Kuşatma tek sekizgen meydanda
  20 dalga (`shared/horde.ts`; işaretli doğma, her 3 dalgada elit, her 5'te boss, XP taşları, skor dalga +
  süre, faz `boss`'a geçmez). Hız Koşusu 5 kat + genel saat (`shared/time-rush.ts`; oda/temiz/kat bonusu,
  ara zamanlar, rekor yerelde `src/lib/mode-records.ts`). Lanetli Sefer seçilen lanetlerin ısısı
  (`shared/curses.ts`, `room:set_curses`, oda sahibi; çarpanlar zorluğun üstüne, şard bonusu `curseShards`).
  Durum `GameState.horde` / `.rush` / `.curses`, sonuç `RunSummary.modeResult`. İstemci `hud/ModeHud.tsx`,
  `CursePicker.tsx`, `ModeResultPanel.tsx`.
- **Sefer olayları** (`shared/run-events.ts`, `server/EventDirector.ts`): kat olayı afişi (Kan Ayı…), Gezgin
  Tüccar (kumar), Lanetli Sandık (pusu), Sınav Taşı, Diriliş Totemi, Hazine Cücesi. Durum
  `GameState.runEvents`, duyuru `game:run_event` (ses kancası buradan); zarlar kendi tohumlu üreteciyle
  (`Math.random` değil). İstemci `hud/EventBanner.tsx`, `renderer/EventFx.ts`. Değişiklikten sonra
  `npm run check:events` ve `check:modes`.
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
- **Ses ve müzik** (`src/game/audio/`, sample yok, hepsi sentez): müzik veriden besteleniyor —
  `music/themes.ts` (ton, tempo, akor dizisi, form, motifler, bas/arpej/davul desenleri),
  `music/sequencer.ts` (saf: bar bar nota), `music/director.ts` (saf: durumdan tema, yoğunluk, boss
  fazı, düşük can; saldırı telegrafı sezici). Temalar: Kamp Ateşi (lobi), Tüccarın Çadırı (dükkân),
  perde başına bir tema (`themeFloorOf`; kat başına ton/tempo varyantı), boss ailesi başına bir tema
  (`bossThemeFor`) ve Karanmir'in dört fazlı finali; zafer/yenilgi/boss düştü stinger'ları.
  `engine/MusicEngine.ts` ses saatine ileriye planlar, katmanlar yoğunlukla açılır, temalar vuruşta
  çapraz geçer; `engine/mixer.ts` glue kompresör + limiter + üretilmiş impulse ile reverb;
  `engine/kit.ts` enstrümanlar ve davullar (her ses 0'dan açılır, -80 dB'ye kapanır — tık yok).
  SFX `SoundManager.begin()`'den geçer: bekleme, müziği bastırma (`DUCK_DEPTH`), dünya konumuna göre
  pan/uzaklık, sabit ses bütçesi. Oyun sayfası her durumda `sound.syncWithState(phase, state, id)`
  çağırır; ses için ayrı socket olayı yok. Değişiklikten sonra `npm run check:audio`.
- **Geliştirme yardımcıları** (yalnız üretim dışı): `DM_START_FLOOR=n`, `DM_MODE=<mod>`,
  `DM_LAYOUT=<düzen>`, `DM_WEAPON_DROPS=1` (her katın başında bir silah),
  `DM_SPAWN=minotaur,boss_hag@0.4` (başlangıç odasına bu türler; `@` can oranı), `DM_GOD=1`
  (takım her tick tam can), `DM_RELICS=kor_tasi:3,ruh_feneri` (başta bu tılsımlar),
  `DM_BUILD_OFFER=treasure` (başta bir tılsım teklifi) `DM_ROOM=<bulmaca türü>` (her katta başlangıca en yakın sığan
  odaya o bulmaca) sunucu ortam değişkenleri.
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
- Oyun içi menü ekranları (lobi, sınıf seçimi, davet, oyun sonu) `fx/ScreenAtmosphere` taşır:
  duvar meşaleleri (md+) ve ekranın tonunda piksel toz/kor.
- Kaydırmaya bağlı efektler yalnız transform/opacity; her karede `clip-path` ve kaydırmada
  sayfa state'i güncellemek yok (değerler motion value / doğrudan DOM yazımıyla, menü zemini
  IntersectionObserver ile değişir).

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
