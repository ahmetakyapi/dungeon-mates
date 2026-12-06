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
npm run check:<ad>     # combat · smoke · decals · hazards · revive · shop · modifiers · audio · boss · lobby · classes · content · maps · modes · weapons · challenges · bots · power · bossfight · events · puzzles · coopsys · floors · combo · enemies · leaderboard · crowd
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

Canvas mantıksal çözünürlüğü kısa kenarda masaüstü 270, telefon 240, uzun kenar en çok 640
(`fitLogicalFrame`, `GameRenderer.ts`); taban yakınlık masaüstü 1.12, telefon dikey 1.1, yatay 1.06
(yatay telefonda dokunma düğmeleri %80 boyda; kamera `setControlInsets` ile kahramanı biraz yukarıda tutar,
takım sığdırmasını düğmesiz alana göre yapar).
**Kalite ve kare bütçesi** (`renderer/Quality.ts`): iki kötü pencerede bir kademe iner; geri çıkış histerezisli — inişten
sonraki ilk pencerenin betik maliyeti "kalabalık tabanı" olur, yük onun %62'sinin altına düşünce (dövüş bitti) sakin sayılır;
başarısız deneme 45 sn sonra unutulur (kademe oturum boyu kilitlenmez). Sis yalnız bir kahraman karo değiştirince, görüş ya da
karolar değişince yeniden dökülür; yumuşak sis tamponu pencere/sis değişmedikçe yeniden bulanıklaştırılmaz; lav ışığı karo
seti başına çeyrek çözünürlüklü dünya katmanına pişer (tek kopya); meşale havuzları görüş dışında çizilmez. Kare
kopyalanmaz: offscreen tuval görünür tuvalin altına sayfaya konur ve CSS ile gerilir (`attachFrameLayer`; 1×'te
`pixelated`), görünür tuval saydamdır ve yalnız yazıları ve kahraman üst geçişini taşır (her karede `clearRect`). Ölçüm:
`npm run build:bench` + `npm run bench` (`?perf=1` → `window.__dmPerf` bölüm süreleri).

**Kamera** (`renderer/Camera.ts`, merkez tabanlı: `cx/cy` ekran ortasındaki dünya noktası, yakınlık
merkez etrafında): hız öngörüsü + nişan eğilimi, 6×5 px ölü bölge, takım çerçevesi (`addFramePoint`:
15 karoya kadar normal taban, 30 karoya kadar `FRAME_RANGE_WIDE` — takım dağılınca yakınlık taban yakınlığın
%60'ına kadar yavaşça açılır, grup sığıyorsa ortası çerçevelenir, sığmıyorsa yerel kahraman önce; daha uzaktakine
kenar oku), bağlama göre yakınlık (keşif 1 · dövüş 0.93/0.88 · boss 0.86), oda girişinde yumuşak geçiş
(`setRoom`), arena/boss çerçevesi (`setArena`, `setBossPoint(x, y, tepe)` — boss kutusunun ortası ve boyanmış
gövdenin tepesi; uzun boss başıyla birlikte takıma sığdırılır), harita kenarında sınırlı taşma,
sarsıntı bütçesi (`SHAKE_BUDGET`; azaltılmış harekette sarsıntı/itme/vuruş yok). Sahne vuruşu:
`renderer.cameraBeat(kind)` → `camera.beat('phase'|'slam'|'reveal'|'victory'|'wide')` (kısa yakınlaşma
zarfı; boss girişi `reveal`, faz `phase`, zafer `victory`). **Güvenli alan** (`[camera-safe]`): HUD üst sıranın üç sütununu
(sol, orta, sağ) `renderer/hudBand.ts`'e yazar (`useHudBand`), renderer bunları görünüm payına çevirir (`setHudColumns`);
kamera yerel kahramanı (baş + ad etiketi dahil) altında durduğu sütunun altında, dokunma düğmelerinin (`setControlInsets`) ve
masaüstü aksiyon çubuğunun (`setBottomBar`) üstünde tutar — takım çerçevesiyle çatışırsa yerel kahraman kazanır (hem hedefte
hem yumuşatılmış merkezde, harita kenarı kıskacından sonra). Üst banttan sarkan koç kartı (`hudBand.card`, `FloorNotes`) yalnız
hedefe girer: kahraman altına yumuşakça iner, sıçrama yok. Kahraman pişirme yoğunluğu
`camera.densityZoom` ile sabit (dinamik yakınlık yeniden pişirmez). GameRenderer'daki kancalar
`[camera-guide]` etiketli.
**Rehber** (`renderer/GameGuide.ts`): hedef seçimi (merdiven → boss odası → en yakın temizlenmemiş oda),
BFS mesafe alanıyla ayak altında ok (yalnız sakinken), keşfedilmemiş kapı parıltısı, hedef işareti,
"!" saldırgan uyarısı, ekran dışı takım arkadaşı okları (yerdeki kırmızı "+"), ilk katta klavye
ipuçları (WASD / Boşluk / Q; `dm-guide-hints-v1`, bir kez). Etkileşim vurgusu zemin parıltısı + ince çerçeve.
**Dokular**: zemin parçaları (`GroundCache`) pişirmede perde başına ikinci malzemeyle (`wear_*`)
dünyaya bağlı yumuşak maskeyle karıştırılır (`PaintedWorld.blendWear`, yalnız pişirmede).

**Canavar görselleri**: `public/art/tokens/` dosyalarının beyaz çıkartma kenarı çevrimdışı temizlendi
(`python3 scripts/defringe-tokens.py`, tekrar çalıştırmak güvenli). `EntityArt` yüklerken ince koyu dış çizgi,
hafif kontrast ve alt kenarda eğrisel solma pişirir (tuval dolgusu `padX/padY`), yarıya inen kopyalar
(`bodyMips`) hazırlar; çizim karenin yoğunluğuna (`setArtDensity`, renderer: `renderScale × zoom`) göre
uygun kopyayı seçer (tek adımda büyük küçültme bloklaşıyordu). Takım arkadaşlarının ayağında parti renginde
halka (`PARTY_RING_COLORS`), ad etiketinin kenarı aynı renkte; yerel kahraman altın.
Pişirmede sol üstten sıcak kenar ışığı (`RIM_COLOR`) ve biraz daha parlak/doygun filtre (`ART_FILTER`): boyama
canavarlar parlak vektör kahramanlarla aynı dünyada durur; ortam ışığı (`AMBIENT_BY_ACT` / `_BOSS`) bir kademe açık.
**Boss katmanı** (`[boss-layer]`): boss'lar `monsterArtHeight` ile büyük çizilir (kutunun 2,35 katı, en az 64 px),
sıradan canavarlardan sonra ayrı geçişte; ayağı boss'un gerisinde kalan kahramanlar önce, gerisi ve **yerel
kahraman her zaman** sonra. Pozu `captureSolved` ile saklanır, parçacık, efekt ve yeniden çizilen telegraf/tehlike
kenarlarından sonra pişmiş çift bantlı (koyu dış + açık iç) siluet halkası (`drawCapturedRing`, sisle gizliyse yok)
çizilir — bir kahraman önündeyse daha belirgin; kahraman üst geçişinde (`heroOverlay`) halka kahramanların da üstüne. Kahramanlar arasında yerel
kahraman en son çizilir; üstüne binen müttefik yarı saydam (`ALLY_OVERLAP`), yerelin altında net altın halka.
**Telegraf kalabalığı**: ekranda 2'den çok canavar telegrafı varken yalnız en yakında inenler (`TELEGRAPH_LEAD_BAND`)
güçlü, gerisi ince/soluk ve efekt üstü kenar geçişinde yeniden çizilmez; boss telegrafı turuncu, kalın, çift kenarlı.
Lav perdesinde (tema katı ≥8, `HOT_THEME_FLOOR`) her telegraf ve tehlike kenarının altına koyu çizgi (`ContentFx.strokeEdge`,
`setHotGround`), boss kenarı soluk altın. Keşfedilmemiş alan opak ama zifiri değil: duvar zeminden bir ton açık (`FOG_WALL_*`),
haritanın silueti seçilir, içindekiler görünmez.
**Dünya yazısı yerleşimi** (`WorldText.layout`, çizimden önce): ad etiketleri önce yerleşir, sonra yerdeki eşya adları (üst
üste binen yukarı dizilir, aynı ad aynı yerde birleşir), en son savaş sözleri ("Denge Kırıldı!") hepsinden yukarı kayar.
**Yerdeki eşya adları** yalnız yerel kahramana ~2,5 karo yakınken, uzaklıkla solarak (`LOOT_LABEL_NEAR`); altın küçük
"+N" çipi; ender ve üstü silah adı her zaman.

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
**Canavar animasyonu** (`EntityArt`, GameRenderer'da `[anim]` kancaları): her tür bir hareket ailesinde
(`motionFamily`: biped, slime zıplar/titrer, iskelet kesik adım + takırtı, uçan süzülür/eğilir, ruh sürüklenir,
ağır basar — adımda toz, boss'ta hafif sarsıntı —, büyücü süzülür/nabız atar, dört ayaklı dörtnala). `solveArtPose`
→ gölge (`outLift` ile küçülür) → `drawSolvedArt`; resim 4 yatay şeritte kaydırılarak eğilir (`bend`). Saldırı
aileye göre hazırlık → vuruş → toparlanma (`recover`, sunucu `attackPhase/attackProgress`), vuruşta tepe darbe
yönüne savrulur, itilmede eğilir, dönüş daralıp ters yüze geçer, boss açığında sendeler + sıcak ton. Ölüm
`deathStyle`: kemik/taş parçalanır, gövde darbe yönüne yığılır, slime yayılır, uçan düşüp seker, ruh ışığa
dönüşür (`CombatFx.corpse`, sabit havuz). Kalabalıkta: yerel vuruşun halkası/parlaması büyük, başkalarınınki
ince ve soluk doğar (`CombatFx.setDim`: 2 kişi `OTHERS_FX_DIM` 0,62, 4 kişi 0,4; daha az kıvılcım, kamera yalnız yerel
kritikte sarsılır); sayılar hedef başına birikir (`DMG_MERGE_WINDOW`; boss'ta `[boss-numbers]`: sayılar boyanmış başın üstünde, darbe yönünün
yanında, bütün düz vuruşlar tek toplamda `BOSS_DMG_MERGE_WINDOW`, en çok `BOSS_DMG_LIVE` sayı, başkasının düz vuruşu yalnız
var olana eklenir; boss'un vuruş parlaması `BOSS_FLASH_GAP_MS`'de bir ve soluk — takım dövüşünde boss beyaza boğulmuyordu), başkalarının sayısı küçük/soluk ve ekran doluyken
(`DMG_CROWDED`) eklenmez; yerel öldürmede beyaz pop + `playKillConfirm`; denge kırılınca hitstop + `slam`
vuruşu + "Denge Kırıldı!". Kare sayfası: `MONSTER_SHEET_URL=http://localhost:3002 node scripts/monster-sheet.mjs <dizin>`.

**Kahraman pozları ve görünümleri**: `HERO_ACTION` idle · walk · attack (faz 0-2 aşağı inen
yay, 4-6 ters yay) · cast · dodge · downed · wave · hurt · cheer · levelup · revive · settle
(durunca pelerin/saç salınımı). Adla seçim `heroPose(kind, t)` (`windup/strike/follow`,
`…2`, `attack(2)`, `hurt`, `cheer`, `levelup`, `revive`…; paylaşılan nesne döner, bellek
ayırmaz) — saldırı zinciri adımları buna eşlenir. `renderPlayers` sırası: takla > büyü >
saldırı > irkilme > diriliş > seviye > zafer (`victory`) > yürüme > settle > idle.
Görünümler (`shared/cosmetics.ts`, sınıf başına 3, ilki varsayılan; açılma
`progression.ts` → `cosmeticUnlocked`, yerel/onura dayalı): çizimi `ChibiHero.ts` → `SKINS`
(palet üstüne yazım + küçük aksesuar, pişirmede `applyChibiSkin`), önbellek anahtarına
girer; oyun oyuncu başına `setHeroSkin(cosmeticIndex(...))`, portreler `skin` alır. Seçim
`ClassSelect` → `LookPicker`, kayıt `src/lib/cosmetic-store.ts`, `player:class_select`
`cosmetic` alanı → sunucu `isCosmeticFor` → `PlayerState.cosmetic`; botlar rastgele giyer.
Kilitli görünüm üstüne gelince / odaklanınca büyük kartta önizlenir (seçilmez).
**İkincil hareket**: yürüyüşte hız kovası `setHeroTrail` (0 yürüme, 1 koşu — sprint/hız
takviyesi, 2 kalkış ~200 ms, 4 faz) yalnız `walk` anahtarına girer; pelerin/saç/şapka ucu
`p.sway` ile geride kalır. Nadir pozlar ve kovalar boşta, önbellek %70 dolmadıysa pişer.
**Vuruş/seviye**: beyaz parlama → kırmızı ton (`drawHeroTinted` tint 2) + ezilme + darbe
yönüne eğilme; seviyede ışık sütunu, halkalar, yıldızlar, `cheer` pozu, altın rozet
(`CombatFx.badge`, seviye başına bir bitmap) ve HUD tostu (`.gh-lvl`, Jersey değil);
seviye/dirilişte önbellekli `glowSprite` halesi. Haydut atılma hayaletleri oyuncunun
görünümü ve silahıyla çizilir. Sayfa: `node scripts/hero-sheet.mjs <dizin>` (`poses_*`,
`skins_*`, `game_1x/2x` oyun boyu, `expr` yüzler, `trail` kovalar).

**Hamleler** (`shared/moves.ts`, sayıların hepsi orada): temel saldırı üç adımlı zincir
(`CHAIN_LENGTH`, pencere `CHAIN_TUNING`), üçüncüsü sınıfın Bitiriş'i (`CHAIN_FINISHERS`; silah
değiştirir: `WEAPON_FINISHERS`, `finisherFor`). Kaçış İptali (takla bitince saldırı beklemesi
atlanır, zincir sürer), Kusursuz Kaçış (taklanın ilk tick'lerinde gelen darbe: çevre yavaşlar,
Odak → sıradaki saldırı kesin kritik Bitiriş), Savaşçı Savuşturma (taze Kalkan Duvarı'nın ilk
tick'leri, `PARRY`), Ritim (`COMBO_TUNING` / `COMBO_TIERS`: her 4. isabet kesin kritik, eşik başına
hasar, en üstte ulti beklemesi kısalır), sınıf bağları (`SKILL_LINKS` / `CLASS_LINKS`: Gölge
İşareti → İnfaz, Işık Patlaması, Kaynatma, Arkan Sıçrayışı, Çakılı Hedef). Sunucu: `Player`
(zincir, odak, `moveEvents`), `WeaponEffects` (Bitiriş şekli ve isabeti, `weaponPreHitMult`),
`server/CombatMoves.ts` (olayları uygular; GameRoom'da yalnız kanca). `takeDamage(..., 'dot')`:
süreğen hasar (lav, yanan zemin, zehir, tuzak zemini) kusursuz kaçılamaz/savuşturulamaz — yeni
DoT çağrısı bu bayrağı verir. İstemci durum farkından türetir (`chain`, `focus`, `guard`,
`markTicks`, mermide `chain`): iz `GameRenderer.spawnSmear` (2. adım ters, Bitiriş büyük),
işaretler `ClassFx` + `SkillFx`, ses `SoundManager.syncWithState`, HUD `hud/MoveHud.tsx`.
Kusursuz Kaçış ve Savuşturma Ritim sayacına `comboHits` (3) ekler ve sayacı tazeler; Odaklı Bitiriş'in kritiği
`FOCUS_FINISHER_MULT` (1.35) ile ayrıca büyür. Ritim eşikleri %5 / %10 / %18. Botlar Savuşturma yapar.
Değişiklikten sonra `npm run check:combo` ve `check:power`.

## Oyun ve Hikâye

- **Sınıflar (6)**: Savaşçı, Haydut, Okçu, Büyücü, Simyacı, Şifacı — `shared/classes.ts`.
  Sıra `CLASS_ORDER`, yetenek adı/ikonu/metni `CLASS_SKILLS`; sınıf seçimi, HUD ve eğitim
  oradan okur. Her sınıfın dört aktifi var: saldırı, yetenek (E), **ikinci yetenek** (C / sağ
  tık; `secondary`, `SECONDARY_MAX_COOLDOWNS` / `SECONDARY_MANA_COSTS` / `SECONDARY_TUNING`,
  sunucuda `Player.useSecondary` → `SkillEffects.resolveSecondary`), ultimate (F); bir de
  **pasifi** (`passive`, `PASSIVE_TUNING`). Yeni sınıf: `classes.ts` + `talents.ts` + `weapons.ts` + `Player.ts` +
  `ChibiHero.ts` (palet `LOOKS`, çizim `ART`, görünümler `SKINS`; portre aynı figürden gelir) + `shared/cosmetics.ts` +
  `HeroWeapons.ts` (ikon), sonra `npm run check:classes`.
- **Silahlar** (`shared/weapons.ts`): sınıf başına üç silah, ilki varsayılan. Sayıların hepsi
  orada — çarpanlar (`WEAPONS`), özel etkiler (`WEAPON_TUNING`), düşme/dükkân olasılıkları
  (`WEAPON_DROP_CHANCE`, `WEAPON_SHOP_CHANCE`), nadirlik rengi ve fiyat (`WEAPON_RARITY`).
  Sunucuda `Player.getWeapon` / `equipWeapon` + `server/WeaponEffects.ts` (temel saldırının
  mermisi ve isabet etkisi; yanma/kanama `Monster`'da durum, hasar `SkillHost` üzerinden).
  Silah sefer içinde bulunur (boss, şampiyon, elit, hazine odası, sandık, dükkân), yalnız
  takımdaki sınıflar için düşer, yerden etkileşimle (R) alınır ve eskisi yere bırakılır;
  sefer bitince sıfırlanır. İstemci: `hud/WeaponHud.tsx` (yuva, ipucu, bildirim),
  `renderer/WeaponFx.ts` (yerdeki silah). Alan saldırısı kalabalıkta büyür (`SPLASH_CROWD`: sıçrayan her ek
  düşman sıçrama hasarını herkese +%15, en çok 4; `WeaponEffects.splashCrowdMult`, GameRoom'da `[balance]` kancası)
  — Büyücü/Simyacı kalabalıkta, Okçu/Haydut tek hedefte öne çıkar. Değişiklikten sonra `npm run check:weapons`.
- **Tılsımlar / sefer içi build** (`shared/relics.ts`, kodda `relic`; "Kadim Kalıntılar" meta
  katmanıyla karışmasın diye oyuncuya "Tılsım"): 41 tılsım, dört nadirlik, dokuz etiket (ateş,
  buz, zehir, kritik, çağrı, kalkan, hız, mana, yoldaş). Aynı etiketten 2 ve 3 ayrı tılsım set
  bonusu açar (`SET_BONUSES`; üçten fazla tılsımda her fazlası üçlü bonusun sayısal kısmını bir kez daha
  verir — `SET_DEPTH_PER_EXTRA`, kalkan hariç), silah + tılsım silahı evriltir (`EVOLUTIONS`, 7). Seviye atlamak
  ve tılsım ödülleri (hazine/şampiyon şansla, boss her zaman, sunak şansla, dükkân) aynı "üçten
  birini seç" teklifidir: `GameState.buildOffers[id]` (kartlar `t:` ustalık, `r:` tılsım ya da
  derece, `b:` lütuf), `player:pick_card` / `player:reroll_cards`. Teklif sunucuda bekler, oyun
  durmaz; istemci (`game/BuildPick.tsx`) yakında canavar yoksa açar, yoksa HUD'da çip (B).
  Bütün etkiler `server/RelicEffects.ts`'te (GameRoom'da yalnız kanca); botlar
  `botPickCard`. Görünüm: `renderer/RelicFx.ts` (ruhlar, evrim halesi), `BuildSheet` (tılsım,
  derece, set ilerlemesi, Sınıf Uyumu). **Sınıf Uyumu** (`CLASS_RESONANCE`): her sınıfın kitine uyan etiket
  çifti/üçlüsü (Savaşçı buz+kalkan, Haydut zehir+kritik, Okçu kritik+hız, Büyücü ateş+buz (+kritik derinlik),
  Simyacı ateş+zehir, Şifacı çağrı+mana+yoldaş — en az 2'sinde) her biri `RESONANCE_TAG_NEED` (3) tılsıma
  ulaşınca açılır; etki `RESONANCE_BASE_SCALE` + fazla tılsım başına `RESONANCE_DEPTH_PER_EXTRA` ile derinleşir
  (`computeBuild(relics, boons, cls)`). Teklif uyumu (`offerAffinity`): elde olan etiketler, sınıfın Uyum
  etiketleri ve taşınan silahın evrim tılsımı daha ağır çekilir (`tagAffinity`, `classAffinity`,
  `evolutionAffinity`). Sayılar `BUILD_TUNING` / `RELIC_TUNING`; değişiklikten sonra
  `npm run check:power` (veri + akış + 1-4 oyuncu × 4 zorluk güç eğrisi + tek tılsım sınırı; boss süreleri —
  model `check:bossfight`'a kalibre: 4 kişi ara boss 54-110 sn, Bekçi 40-110, final 120-180 ve en uzun ara boss'un ≥1.3 katı;
  Kolay eğrisi hafifçe yükselir; kaçmayan/yerinde duran takım
  boss'ta canının ≥ yarısını kaybeder —, tek vuruşta ölmeme, beceri — tek kişi Normal oda kaybı 1-3. katta %6-12,
  8-10. katta %15-25, kaçan oyuncu ≤0.6×, 2. kat sıçraması yok —,
  sınıf gücü ortalamanın 0.85-1.15'i (şifa desteği dahil), odaklı (Uyum planlı) build plansız build'e göre 10. katta
  ortalama ≥1.25×, her sınıf ≥1.15× güç; teklif uyumu; pürüzsüz eğri — oda kaybı kat kat düşmez (≤%15), uçurum
  ≤1.6×, 10. kat 1. kattan belirgin sert, 4 kişi tek kişinin ±%35'inde, TTK kat arası ≤1.6×).
  `POWER_VERBOSE=1` sınıf ayrıntısını ve odak dökümünü yazar. **Gerçek boss dövüşü**: `npm run check:bossfight`
  (`scripts/bossfight-sim.ts`, gerçek GameRoom; takım kat seviyesi/tılsımıyla boss ya da Bekçi odasına konur, "insan" da
  bir BotController'la oynar) — bağlayıcı bantlar: 4 kişi Normal ara boss + Bekçi 60-110 sn, final 120-180 sn, 4 kişinin
  süresi 1-2 kişinin ±%35'i, 2. kat Bekçi'si koşuların çoğunda takımı silmez; Bekçi 4 kişide 40-110 sn. **Tek kişi taraması**
  (bot yok, 2-10. kat × 16 sabit tohumlu koşu): silinme — can hakları dövüşte tükendi — kat başına ≤ 1/8, süre 40-110 sn
  (final 90-180); yerinde duran tek kişi (yürümez, takla atmaz) koşuların ≥ %35'inde silinir ve ≥ 2,5× can kaybeder
  (`FIGHT_RUNS` 8, `FIGHT_FLOORS`, `FIGHT_PARTIES`, `FIGHT_SOLO_RUNS`, `FIGHT_SOLO_FLOORS`, `FIGHT_STILL_RUNS`, `FIGHT_VERBOSE`).
  Boss sayılarını değiştirince bunu da koş. **Tek kişilik boss** (`SOLO_BOSS_TUNING`, `Monster.soloBoss`, yalnız botsuz solo):
  vuruş hazırlığı, kurduğu tehlikeler ve büyü dökümü ×1.25 telegraf, mekanik saatler ×0.85, durana ceza sabrı ×1.5, çağırdığı
  yardımcılar ×0.55 saldırı ve odada en çok 4 gövde (boss dahil), telegrafsız hücum (Selvira, Karanmir) oyuncuya bir kez değer;
  yeniden doğuş `SOLO_RESPAWN` (%50 can/mana + 2 sn dokunulmazlık). Takım kuralları değişmedi.
- **Yer alanları**: `GameState.zones` (asit havuzu, fitilli karışım, alev, tuzak, sis, buz ve
  birkaç tick yaşayan görsel işaretler) — sunucuda `server/SkillEffects.ts`, istemcide
  `renderer/ClassFx.ts` (durum farkı) + `renderer/SkillFx.ts` (ikinci yetenek çizimleri). Bu yetenekler için ayrı socket
  olayı yok; görsel ve ses durum farkından türetilir.
- **Canavarlar**: 38 normal (ikisi yalnız çağrılır: Yutan, Kaos Kırıntısı — `SUMMON_ONLY_MONSTERS`)
  + 9 boss — `shared/monsters.ts` (`MonsterType`, kat havuzu `MONSTER_POOL_BY_FLOOR` / `monsterPoolFor`,
  davranış sabitleri `MONSTER_BEHAVIOR`, rol `MONSTER_ROLE`, grup doğanlar `MONSTER_GROUP_SIZE`).
  Üçüncü paket (YZ `server/entities/EnemyAI.ts`): Mezar Kurdu (sürü, şerit atılışı), Kara Rahibe
  (kesilebilir şifa duası), Goblin Topçu (üç havan), Zincirli Dev (zincirle çeker), Derin Döl (yavru),
  Gölge Suikastçı (gölgeden arkaya), Kristal Dev (dışarı yürüyen halkalar), Sapkın Başrahip (oyuncuyla
  yürüyen damga), Kor Elementali (yanan iz + nabız). Odalar `composePack` ile karılır (en çok bir
  destek, arka saf paketin yarısını geçmez ve önünde ön saf olur, sürü dışı bir tür odada en çok iki
  kez; tekrarın yerine sürü gelmez). Yeni tür: istatistik + `ATTACK_PROFILES` +
  `monster-names.ts` + rol + havuz + görsel (`public/art/tokens/mon_<tür>.webp`; yoksa
  `ContentFx.drawFallbackMonster` gövdesi), YZ `ContentAI.ts` / `EnemyAI.ts`, sonra
  `npm run check:content` ve `check:enemies`.
  **Kalabalık** (`shared/constants.ts`): oda başına `ROOM_AREA_PER_MONSTER` 20 karo, en çok
  `MAX_MONSTERS_PER_ROOM` 10 gövde (sürü grubu tek tek sayılır), en az 3; oyuncu ölçeği
  `CROWD_BY_PLAYERS` (1: 0,85 · 2: 1,15 · 3: 1,35 · 4: 1,55; üretici ve Meydan dalgası
  `waveMonsterCount` aynı tabloyu okur). Az canavarın XP'si `MONSTER_XP_MULT` (1,4) ve
  `XP_SHARE_BY_PLAYERS` ile dengelenir. **Yol ve sürü** (`server/entities/MonsterNav.ts`, GameRoom'da
  `[nav]` kancası): oyuncu başına BFS akış alanı (Uint16Array, tile değişince ≥4 tick'te, yoksa 20 tick'te
  bir tazelenir), karo kovası komşuluk, kütle ağırlıklı ayrışma (tick başına ≤0,07 karo), yakın dövüşçüye
  hedef çevresinde halka yuvası (4 tick'te bir dağıtılır), DDA görüş hattı. `Monster.moveToward` görüş
  yoksa akış alanından yürür, köşede serbest eksende kayar; menzilli görüş yoksa görüş alacak yere
  yürür; `MONSTER_FLEE_HP` türleri (elit/şampiyon değil) düşük canda `FLEE_TUNING` bütçesiyle kaçar.
  Sıcak döngüde bellek ayırma yok. Değişiklikten sonra `npm run check:crowd`.
- **Tehlike alanları** (`GameState.dangers`, `shared/dangers.ts`): canavar tarafının zemin
  alanları — kurulur (hasarsız, kaçma penceresi), vurur, bazıları yerde kalır. YZ yalnız istek
  bırakır (`dangerRequests` / `summonRequests` / `manaDrains` / `allyHeals` / `hookPulls`); `server/ContentDirector.ts`
  uygular (ölüm kancaları, destek bağları, Yutan sandığı da orada). İstemci
  `renderer/ContentFx.ts` — şekil sunucunun sınadığıyla aynı (`dangerContains`: daire, şerit, halka;
  damga `followId` ile oyuncuyla yürür, `lockAt`'ta durur).
- **Zorluk**: dört kademe (Kolay, Normal, Zor, Kâbus) — `shared/difficulty.ts`. Oda sahibi
  lobide ya da sınıf seçiminde belirler (`room:set_difficulty`), `GameState.difficulty` ile
  yayılır; oyuncu sayısı ölçeği bunun üstüne çarpılır. Çarpan bileşene elle yazılmaz. Sayıların
  yanında davranış da değişir (`telegraphMult` — taban `TELEGRAPH_MIN_TICKS`, `abilityHaste`,
  `attackCooldownMult`, `bossExtra`, `eliteSecondAffix`, `eliteAddChance`); canavara bir kez
  `Monster.applyTier` ile uygulanır (`ContentDirector.afterMonsterUpdate`; Kolay'ın kat rampası `difficultyFloorDamage`
  — saldırı 1. katta ×0.85, kat başına +0.03 — da orada, bir kez). Beceri ağırlığı: telegrafı uzun
  darbeler, boss alanları ve kurulan tehlikeler `heavyHitMult` (Normal 1.15 · Kâbus 1.35), kısa telegraflı sıyırma
  vuruşları `chipHitMult` (0.9 · 0.82) — aradaki doğrusal geçiş `telegraphHitMult` (`TELEGRAPH_WEIGHT` 6→12 tick);
  yerinde durup yiyen cezalanır. **Kâbus'a özgü kural** `deathMark` — **Lanet İzi**: ölen her oda canavarı (boss ve
  çağrılan değil) yerinde telegraflı bir çember bırakır, kısa süre sonra patlar (`ContentDirector.onMonsterKilled`;
  açıklama seçicide).
- **Kat ve takım eğrisi** (`shared/constants.ts`, `Monster.scaleForFloor/ForSolo/ForPlayerCount`): sıradan canavar
  kat çarpanı `MOB_FLOOR_CURVE` (can + saldırı), her boss'a (Bekçi dahil) `BOSS_FLOOR_HP` + `BOSS_FLOOR_ATTACK`, tek kişide
  `SOLO_MOB_HP_BY_FLOOR` / `SOLO_BOSS_HP_BY_FLOOR` / `SOLO_BOSS_ATTACK` (0.62; davranış `SOLO_BOSS_TUNING`), takımda `PARTY_SCALE` × `PARTY_SIZE_WEIGHT` × kat başına
  `PARTY_SCALE_BY_FLOOR` (boss'lar ek oyuncu başına `PARTY_SCALE.bossHp` 0.7 can, `bossAttack` 0.05 saldırı). Sayılar
  `check:bossfight` (gerçek dövüş) ve `check:power`'ın eğri denetimlerine göre ayarlı — değiştirince ikisini de koş.
  Temel saldırının mana bedeli isabette `BASIC_MANA_REFUND` oranında geri döner (`Projectile.manaRefund`; ıskalayan öder).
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
- **Elit özellikleri** `shared/elites.ts` (11; yeni: Erimiş, Göz Kırpan, Öfkeli), **durum komboları** (Kırılma, Patlama)
  `shared/status-combos.ts`, **sefer istatistikleri ve ödüller** `shared/run-stats.ts`
  (`game:run_summary`).
- **Bosslar**: kat 3 Usta Tunga, 5 Selvira (Örümcek Kraliçe), 7 Bengü,
  8 Kor Tegin, 10 Karanmir (final). **Bekçiler** (ara boss, boss'suz katların şampiyon
  odasında `MINIBOSS_CHANCE` ile): kat 2 Gorbak Reis, 4 Kara Ebe, 6 Kâtip Çınar, 9 Evren.
  (Eski adlar: Demirci Koruyucu, Taş Muhafız, Alev Şövalyesi, Morga Ana, Kirli Filiz, Azhar; tür kimlikleri aynı.)
  Hepsi `shared/bosses.ts`'te: faz eşikleri (`BOSS_PHASES`), yumuşak öfke sayacı, takım ölçeği
  (`partyExtra`), ayarlar (`BOSS_TUNING`), kat eşlemesi (`STORY_BOSS_BY_FLOOR`,
  `MINI_BOSS_BY_FLOOR`), Boss Koşusu / Sonsuz Derinlik havuzları (`BOSS_RUSH_POOL`,
  `ENDLESS_BOSS_POOL`). Mekanikler `server/entities/BossAI.ts` + `BossMechanics.ts`; Bekçi
  anlatısı `lore.ts` → `MINI_BOSS_LORE` (`bossLore(tür)` ikisini de okur). Faz geçişi bir an
  (`BOSS_PHASE_SHIFT_TICKS`: YZ durur, hasar ×0.25, kükreme halkası, `BOSS_PHASE_ADDS` yardımcıları,
  bir güç küresi; `MonsterState.phaseShift`, HUD `hud/BossPhaseCard.tsx`; kamera aynı alanı okuyabilir);
  son faz **Çaresizlik** (`desperate`, `desperation*`); ara faz geçişleri de saatleri `phaseHasteStep` (×1.12)
  hızlandırır. **Durana ceza** (`BossSignatures.bossPressure`, `BOSS_TUNING.still*`): faz 1'den itibaren 3 sn
  (Çaresizlikte 2 sn) yerinden ~1 karo oynamayan oyuncunun ayağına telegraflı çember; **Uzak Erişim** (`reach*`): aynı
  fazlardan `reachCooldown`'da bir, `reachMinDist` (6) kareden uzaktaki en uzak oyuncuya (yakında hedef alınmamış olan önce)
  boss'tan uzanan telegraflı şerit + ayağına biraz sonra çember — uzaktan uçurtan da okumak zorunda. **Kapı eşiği**
  (`THRESHOLD_TUNING`, GameRoom `[threshold]`): oyuncu hasarı alan canavar 5 sn uyanık kalır (uzaktaysa da
  güncellenir, saldıranı algı menzilinde sayar); boss'a değen ilk hasar boss dövüşünü başlatır; kilitli odasının
  ya da boss odasının dışından vuranın ayağına telegraflı çember düşer — son dışarıdan vuranlar canavarda sabit yuvalarda
  (`provokerIds`/`provokerTicks`, `provokerSlots` 4), her saldıran kendi bekleme süresiyle (`attackerCooldownTicks`) sırayla cevap alır. Faz başına imza hamleleri
  `server/entities/BossSignatures.ts` (halka, süpürme şeridi, damga, bağlı yardımcılar); fazlalık
  `BossMechanics.bossExtra` = takım + zorluk + Derin Zindan. **Açık pencereleri** (`server/entities/BossPoise.ts`,
  sayılar `BOSS_POISE`): büyük hamle bitince (imza/faz saati yeniden kurulur, alan saldırısı iner, hücum biter,
  Selvira iner) — yalnız hamle anında boss uyanık ve `engageRange` (9) karede bir oyuncu varsa, alan saldırısında
  biri şeklin yakınında durduysa — kısa **Yorgunluk** (1,5 sn, hasar ×1.25); kaynaklı vuruşlar **denge çubuğunu** doldurur (Bitiriş
  ×2.6, Odak Bitiriş'i ×2.6×1.4, ağır ×1.8, kritik ×1.4; yanma/zehir doldurmaz), dolunca **Kırılma** (2 sn, ×1.4,
  çubuk her seferinde büyür). İkisi de `staggerTicks` kullanır: boss durur, saatleri işlemez, Fırsat/sersemlemiş
  bonusları geçerli; faz geçişi pencereyi kapatır, Çaresizlikte pencere kısa. Monster.ts'te üç `[boss-poise]`
  kancası; durum `MonsterState.exposed` / `.poise`, çizim `ContentFx.drawMonsterMarks` (dönen yıldızlar + halka,
  ayakta denge çizgisi). Değişiklikten sonra `npm run check:boss`
  ve `check:enemies`.
- **Güç Küreleri** (`shared/powerups.ts`, `server/PowerUpDirector.ts`): Öfke, Rüzgâr, Mıknatıs, Kalkan
  Küresi, Kritik Fırtınası, Zaman Yavaşlatma; süreli. Elit/şampiyon/boss fazı düşürür (`POWER_TUNING`),
  alan yakındaki takım arkadaşlarıyla kısaltılmış süreyle paylaşır. Durum `GameState.powerups`
  (yerdeki küreler) + `PlayerState.powers`; istemci `renderer/PowerFx.ts`, `hud/PowerHud.tsx`, ses
  durum farkından. Botlar yalnız bir insan paylaşım alanındaysa ya da küre sönüyorsa alır.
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
  üretilir, dövüş `Math.random` kalır. **Derin Zindan** (`abyss`, `POSTGAME_MODES`): Karanmir
  yenilince açılır (`ModePicker`), 16-20. katlar (tema 6-10), bosslar 17/18/20 ilk fazı atlar ve
  boşluk yarıkları açar (`abyssal`), seviye 10 + altınla başlar (`ABYSS_*`). Değişiklikten sonra
  `npm run check:modes`.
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
- **Kat keşfi** (`shared/floors.ts`, `server/FloorDirector.ts`, GameRoom'da yalnız kancalar): gizli kasalar
  (`server/dungeon/SecretRooms.ts`, saf: oda duvarının ardına oyulur, çatlak karo `wall` kalır; vuruşla ya da R ile
  açılır, içinde altın + Kayıp Sayfa), Kayıp Sayfalar (`lore.ts` → `LORE_PAGES`, perde başına 5), perde odası
  (Lahit Odası / Kristal Mağarası / Kor Bacaları), kat hedefi, Gezgin Ruh, temiz alanda yol rüzgârı (hız). Kat arası
  dükkânda **yol seçimi** (Kervan Yolu, Kanlı Geçit, Fısıltı Patikası; `player:pick_path`, oy, eşitlikte oda sahibi).
  Botsuz solo **Yalnız Kurt** (`LONE_WOLF`), rütbe ödülü **Başlangıç Lütfu** (`MetaBonusPayload.startBoon`).
  Durum `GameState.floor`, duyuru `game:floor_note`, teklif `game:path_offer`; sayaçlar `RunPartyFacts.floors`.
  Seeded modlarda yerleşim tohumdan. İstemci `renderer/FloorFx.ts`, `hud/FloorNotes.tsx` (çip, sayfa kartı,
  bağlam ipucu `lib/hints.ts`, bir kez), `floors/PathChoice.tsx`, minimap ikonları; stiller `styles/floor-ui.css`.
  Değişiklikten sonra `npm run check:floors` ve `check:maps`.
- **Kodeks** (`shared/codex.ts` saf, kayıt `src/lib/codex-store.ts`, anahtar `dungeon-mates-codex-v1`): görülen /
  öldürülen canavarlar (boss anlatısı ilk zaferde açılır), tılsımlar, silahlar, Kayıp Sayfalar. Yalnız sunucu
  sayaçlarından (`run_progress` kümeleri birleştirir, `run_summary` bir kez işlenir, `runId`). Panel
  `game/codex/CodexButton` (landing oyna paneli, lobi, oyun sonu). Oyun sonu "Bir Sefer Daha"
  (`floors/RunHooks.tsx`): Kodeks'e yeni girenler, kıl payı, sıradaki rütbe ödülü. Nişanlar (kozmetik kancası):
  kimlikler `shared/marks.ts`, koşullar `progression.ts` → `MARK_UNLOCKS` / `unlockedMarks`.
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
  çağırır; ses için ayrı socket olayı yok. Oynanış ipuçları `audio/cues.ts` (`CueWatcher`, saf: durum farkından
  canavar işaretleri, tehlike inişleri, güç küreleri, boss yorgunluğu/kırılması/faz kartı, kanama kalbi, ruh,
  kaldırma); aynı sesten en çok `MAX_SAME` ses çalar (sürü yığılmaz). Liderlik sırası `playRankSting`.
  Değişiklikten sonra `npm run check:audio`.
- **Geliştirme yardımcıları** (yalnız üretim dışı): `DM_START_FLOOR=n`, `DM_MODE=<mod>`,
  `DM_LAYOUT=<düzen>`, `DM_WEAPON_DROPS=1` (her katın başında bir silah),
  `DM_SPAWN=minotaur,boss_hag@0.4` (başlangıç odasına bu türler; `@` can oranı), `DM_GOD=1`
  (takım her tick tam can; `DM_GOD=<ad>` yalnız o adlı oyuncu — co-op düşüş/ruh denemesi için), `DM_RELICS=kor_tasi:3,ruh_feneri` (başta bu tılsımlar),
  `DM_BUILD_OFFER=treasure` (başta bir tılsım teklifi) `DM_ROOM=<bulmaca türü>` (her katta başlangıca en yakın sığan
  odaya o bulmaca), `DM_PATH=whisper|blood|steady` (oylama yoksa her katın yolu), `DM_LEVEL=n` (herkes n. seviyeden başlar), `DM_TEAM_VOTE=1` (katın Takım Hedefi her 30 sn'de tamamlanır; oylama arayüzü denemesi) sunucu ortam değişkenleri.
- **Anlatının tek kaynağı `shared/lore.ts`**: perdeler (Yüzey 1-4, Derinlikler 5-7,
  Ateşin Kalbi 8-10), kat adları, boss replikleri, prolog/epilog, tüccar. Kat adı,
  boss adı ya da hikâye metni bileşene elle yazılmaz, oradan okunur. Kralın adı
  **Karanmir**, enerjinin adı **Ateş-i Kadim** (eski "Mor'Khan" / "İlk Ateş" adları
  kaldırıldı). Evrenin uzun anlatımı `STORY.md`. Boss adı `lore.ts` ile `monster-names.ts`'te aynı
  (`check:content`). Hikâye kancası, gizem (sürgüleri kim açtı → tüccar Arin) ve tema (yükü paylaşmak)
  `STORY.md`'de. Dövüş sözleri `BOSS_FIGHT_LINES` + `BOSS_LAST_STAND_LINES`, epilog `epilogueFor(solo)`,
  yenilgi `defeatLine(kat)`, önsöz sahneleri `PROLOGUE_SCENES`, sınıf adları `CLASS_LORE`.
  **Sahneleme** (`styles/story-ui.css`, yalnız transform/opacity, azaltılmış harekette durağan): `BossIntro`
  tek kişide tam ekran (portre siluetten renge, ad harf harf; Enter/Boşluk/Esc/dokunma geçer), co-op'ta üst
  bantta kısa şerit (girdi almaz, dünya durmaz); `StoryBeats.tsx` → perde kartı (`ActCard`, yeni perdenin ilk
  katında) ve boss düştü vuruşu (`BossFallBeat`, sunucu boss ölünce `game:boss_dialogue` faz 99 ile son sözü
  yollar) — ikisi de oyunu durdurmaz, tuş almaz.
- **Oda akışı**: çok oyunculu lobi `room:start` ile sınıf seçimine geçer (odadaki herkes
  basabilir, en az `MIN_PLAYERS_TO_START` = 2 kişi; `GameRoom.startClassSelect`). Sınıf
  seçimi sırasında katılan oyuncuya faz ayrıca gönderilir. Solo'da lobi ve geri sayım yok.
- **Bot yoldaşlar** (`shared/bots.ts`, `server/BotController.ts`): oda sahibi lobide ya da sınıf
  seçiminde en çok `MAX_BOTS` (3) bot ekler/çıkarır (`room:add_bot` / `room:remove_bot`); "Tek Oyna"
  `?bots=n` ile botlu başlar ve o zaman oda co-op kurallarıyla oynar. Bot gerçek bir `Player`'dır
  (`PlayerState.isBot`, kimlik `bot_…`), her tick'te istemcinin göndereceği girdiyi üretir; hile yok,
  aynı bekleme süresi/mana/çarpışma. Botlar insanların açmadığı odaya girmez, merdiveni kendi
  başına kullanmaz, insan kalmayınca oda kapanır, kilitli dövüş odasından kaçarak çıkmaz. Yerdeki tehlikeden çıkışın
  kendi tepki saati var (`groundId`; eskiden her tick sıfırlanıyor, bot ayağındaki çemberden hiç çıkmıyordu), duvar/köşede
  yanlara dener, bir vuruşun dışında beklerken ayağındaki şekil önce gelir. Ustalık dalı `BOT_TALENT_BRANCH`
  (dengeli hasar dağılımı için: Savaşçı Komutan, Büyücü Buz, Okçu İzci, Simyacı Damıtıcı). Sayılar `BOT_TUNING`'de. İstemci:
  `game/BotControls.tsx` (+ `BotChip`). Değişiklikten sonra `npm run check:bots`
  (`BOT_RUNS=n` denge koşusu sayısı, `BOT_DEBUG=1` takılan koşunun dökümü). Koşular birbirinden
  bağımsız: her tohumda modül sayaçları (`resetMonsterIds`, `resetProjectileIds`, `resetZoneIds`,
  `resetLootIds`) ve `resetBotScratch` sıfırlanır; botların eşitlik bozması harita sırasına göre.
- **Takım sistemleri** (2+ oyuncu, botlar sayılır; tek kişide `GameState.coop` hiç gönderilmez): veri ve sayılar
  `shared/coop.ts`, kurallar `server/CoopDirector.ts` (GameRoom'da yalnız `[coop]` etiketli kancalar). **Uyumlar**:
  zemin alanından geçen mermi (Kor/Buz/Zehir Mermisi, Sisli Nişan), Şifa Dalgası arındırır (Arınma), iki yönden
  isabet (Çapraz Ateş), iki oyuncunun yeteneği yakın anda (Ortak Hamle — sınıf çiftinin adı `JOINT_MOVES`),
  ikili canlandırma (Omuz Omuza); duyuru `coop.fx` (`seq`). **İşaret ve söz**: tek istemci olayı `coop:action`
  (`ping` · `emote` · `roll` · `vote` · `give`), sunucuda jeton kovası; G'ye dokun / orta tık bağlamsal işaret, G'yi
  tut çark (`coop/PingWheel.tsx`), dokunmatikte üst sağ düğme, haritaya tık "Buraya". **Son nefes**: düşen oyuncu
  kanar (`DOWN_TUNING`, zorluğa göre: Kolay 30 sn · Normal 20 · Zor 15 · Kâbus 12; aynı katta her düşüş
  süreyi kısaltır, `bleedTicksFor`, taban 6-16 sn), kanal sürerken sayaç durur; sürünür ve işaret koyar,
  iki kişi daha hızlı kaldırır (`REVIVE_TUNING`, `CoopDirector.updateRevives`). Süre biterse **ruh** olur
  (`PlayerState.ghost`, `downTicks`): kaldırılamaz, yavaş süzülür; savaş odası temizlenince ya da 6 sn
  sakinlikte (8 karoda canavar yok) %30 canla en yakın canlı oyuncunun yanına döner (`GHOST_TUNING`,
  kat başına dönüş hakkı: Kolay sınırsız · Normal 4 · Zor 2 · Kâbus 1), Diriliş Totemi de kaldırır;
  sonraki katta herkes %50 canla döner; kalan hak `CoopState.ghostReturns` ile istemciye gider (ruh kartı gerçek kuralı yazar:
  kaldırılamaz, oda temizlenince / sakinlikte ya da sonraki katta / Diriliş Totemi'yle döner). Yenilgi: hiçbir insan ayakta değilse ve (canlı biri yoksa ya da
  ne kanayan insan ne dönüş hakkı kaldıysa) — `GameRoom.checkGameEnd`. Botlar kaldırmaya devam eder;
  solo kuralları değişmedi (bekleme süreli yeniden doğuş). Görünüm (`GameRenderer.renderDownedMarker` / `renderGhost`,
  `heroTransitions`): kanayan kahramanın başının üstünde herkesin gördüğü geri sayım halkası + saniye (kanal sürerken
  amber, son %30'da kırmızı nabız); ruh yarı saydam, soğuk tonlu, süzülüp salınan, arkasında yumuşak hale, yerde
  soluk gölge; ruha dönüşte mavi motlar, dönüşte mavi ışık sütunu. **Takım Hedefi** kat başına; tamamlanınca ödül
  oylanır (`TEAM_REWARD_INFO`). Aynı anlama gelen kat hedefiyle birlikte çıkmaz (`GOAL_OVERLAP` →
  `objectivesBlockedBy`: "Kimse Düşmesin" varken kat hedefi "Kırılmayan Zincir" olmaz; `FloorDirector.rollObjective`
  aynı zarla sıradakine kayar, tohumlu modlar tohumlu kalır).
  **Takım ayrışması** (`server/PlayerSpacing.ts`, sayılar `PLAYER_SPACING`, GameRoom'da `[spacing]` kancası): ayaktaki
  kahramanlar `minDist` (1,6 karo, çizilen kahramandan geniş) altında yumuşakça itilir (tick başına ≤`maxPush`, bot insana
  yol verir, duvar/lav/kilitli kapıya girmez; takla, ruh, `away` hariç); bir eksende duvara çarpan itme serbest eksene geçer
  (`slide`: koridorda ard arda dizilirler); dikey mesafe `vertical` (0,77) oranında sayılır (dikine çift ~2,1 karoda ayrışır); yerde kanayanlar yalnız birbirinden ayrışır (`downedDist`, kaldıran üstünde
  durabilir); botlar insandan biraz daha açık durur (`BOT_SPACING*`).
  **Takım kararları** (`CoopDock`: ödül oyu, silah zarı) oyun alanında değil sol sütunda parti çerçevelerinin altında
  (dik telefonda başlığın altında), telefonda tek satır; dövüşte çipe katlanır, çip açar; V oyu sırayla değiştirir.
  Bekleyen kart seçimi çipi (`BuildPickChip`) de aynı sütunda.
  **Ganimet**: altın paylaşılır, iki kişinin kullanabildiği silah İhtiyaç/Pas zarına girer, tek sahipliyse ona
  ayrılır; "Altın Ver". **Takım odaları** (İkiz Mühür, Eş Kollar) temizlenen sıradan odanın üstüne kurulur, merdiveni
  kilitlemez; botlar diğer taşa/kola geçer (`CoopDirector.botDuty`). Sefer sonu ödülleri `RunSummary.coop`
  (`computeTeamAwards`, sunucu sayaçları). İstemci `renderer/CoopFx.ts`, `components/game/coop/` (şerit, çark,
  özet), ses `SoundManager.syncCoop`. Değişiklikten sonra `npm run check:coopsys`.
- **HUD sadeliği**: dövüşte (yakında uyanık canavar ya da boss fazı; son canavardan ~2,5 sn sonra biter) HUD
  `html[data-dm-combat]` koyar: mücadele listesi ve kat hedefinin ayrıntısı çipe katlanır, koç ipucu gizlenir
  (`game-ui.css`). "Oda N/M" yalnız yerel kahramanın o kattaki ilk girişinde, küçük ve üstte, boss'ta ve
  telefonda hiç (sayı haritanın "girilen oda" sayısı). Takım arkadaşı duyurusu ("X düştü!") solda parti
  çerçevelerinin altında; kat notları masaüstünde kat başlığının hemen altında, küçük çip, ~3 sn'de solar, en çok
  iki tane, dövüşte daha soluk (merkez oyun alanına girmez; yatay telefonda iki kontrol arasında, koç ise kat başlığının altında). Kat hedefi ayrı
  bir not olarak çıkmaz: izleyicideki hedef çipi kısa süre parlar (`data-fresh`). Bağlam koçu masaüstünde altta.
  Kat girişi başlığı yatay telefonda tek satır, küçük, kurallar çipsiz ve daha erken (3,6 sn, yükleme perdesi dahil) katlanır. Yüksek kalitede
  kahramanlar ekran çözünürlüğünde ayrı geçişle çizildiği için o geçişin yazıları (ad etiketleri, kanama sayacı)
  ayrıca `worldText.flush` edilir. Yere düşme / ruh (`HUD.tsx` → `DownedCard`): geri sayım halkalı küçük kart; masaüstünde aksiyon çubuğunun üstünde,
  telefonda tek satır (yatayda iki kontrol arasında altta, dikte üst sıranın altında) — oyun ortasını ve haritayı örtmez.
  Yatay telefonda orta sütun oyuncu çerçevesi ile harita grubunun arasındadır (haritanın altına kaymaz), hedef çipi yalnız adı.
  Solo duraklatma: istemci isteği 2,5 sn'de bir yeniden bildirir (düşen olay kalıcı olmaz), kart/kutsama seçimi onaylanmazsa
  `usePickRetry` yeniden gönderir, sonra eli açar. **İlk eğitim** ("Temel
  Kontroller", `TutorialOverlay`) seferden önce açılır: co-op'ta lobide (sınıf seçiminde saat var), soloda sınıf
  seçiminde; seferin ortasında co-op'ta hiç açılmaz, sefer başlarken açıksa kapanır. Kısa ekranda (≤520px yükseklik)
  üç sütun, sıkı satırlar, kayan gövde altta solma + "Devamı aşağıda" düğmesi. Kahraman vuruş parlaması yarım güçte
  ve sıcak tonda (tam beyaz siluet "beyaz bulut" gibi görünüyordu); ölüm/ayak tozu orta taş tonlarında, küçük ve kısa. Önsöz / hikâye / boss girişi Enter'ı yakalama aşamasında tüketir (sohbet açılmaz).
  **Geçici kart yuvası**: HUD üst bandın bittiği yeri `<html>`'e yazar (`useHudBand` → `--hud-tc-end` orta sütun,
  `--hud-band-end` bütün üst sıra); kat notları, Kayıp Sayfa, "Oda Temizlendi" (`.gh-cleared`), koç ve yatay telefon
  tostları bunun altına oturur (boss çubuğu/harita üstüne binmez). Telefonda (`FloorNotes` → `useCompactSlot`) tek yuva:
  sayfa ve çipler kuyrukta sırayla (yatayda iki kontrolün arasında altta, dikte üst bandın hemen altında; sayfa metni
  kırpılır, tamamı Kodeks'te); her not bir kez işlenir (modül düzeyinde `WeakSet`, yeniden bağlanınca tekrar çıkmaz) ve
  süresi dolunca kalkar. Dar yatay telefonda (≤699 px) çerçeve ve harita küçülür, orta sütun sınırları `--tc-l/--tc-r`.
  Kat adı telefonda ikinci satıra iner (kırpılmaz). Koç kartı yatay telefonda orta sütun genişliğinde `width: fit-content`
(eskiden `max-content` sağ sınırı aşıp hedef çipinin üstüne biniyordu); dar yatayda (≤699 px) sol ikon sütununun yanına kadar
uzanır, küçük ve iki satır; dik telefonda tam genişlikte kontrollerin hemen üstünde (R istemiyle çakışırsa bir basamak yukarı). **Önsöz** co-op'ta seferin ortasında hiç açılmaz: lobide (opak,
  eğitimden önce) oynar, sınıf seçimine geçilince kapanır; dokunmatikte ipucu "Dokun ve geç" (`useCoarsePointer`).
  Oyun sonu telefonda sıkı başlık (simge + başlık tek satır, giriş metni yok), liderlik satırı sayıların hemen altında.
- **Liderlik ve profil** (Neon Postgres, `DATABASE_URL` yalnız Vercel ortamında / yerelde `.env.local`): kurallar saf
  `shared/leaderboard.ts` (kimlik biçimleri, `rankable`, `summaryToRows`, `playerScore`, tablolar `BOARDS`). Cihaz profili
  `src/lib/profile.ts` (nanoid, localStorage) `player:class_select` → `profileId` ile gider, sunucu doğrular
  (`GameRoom.profileIds`, `[leaderboard]` kancaları) → `PlayerRunStats.profileId` / `isBot`; geliştirme yardımcısı açıksa
  `RunSummary.ranked = false` (`server/RunArchive.ts` → `runsAreRanked`; deneme için üretim dışında `DM_RANK_DEV=1`).
  **Hile koruması**: biten özet sunucu belleğinde ~2 sa durur, `GET /runs/:runId` (`server/index.ts`); oyun sonu
  (`components/records/RunLeaderboardResult.tsx`) yalnız `{ runId, profileId }` POST eder, `/api/runs` özeti oyun
  sunucusundan okuyup idempotent yazar (`src/lib/leaderboard-store.ts`, ON CONFLICT DO NOTHING; ulaşılamazsa 202, istemci
  bir kez yeniden dener). Botlar ve profilsizler satır almaz, kat geçilmemiş sefer sayılmaz. Tablolar `runs` +
  `run_players` ilk kullanımda kurulur (`src/lib/db.ts`). Sayfalar `/liderlik` (tablo/mod/zorluk/zaman süzgeci, okumalar
  `src/lib/leaderboard-cache.ts` ile 60 sn önbellek) ve `/profil/[id]` (`/profil` yerel profile yönlendirir); stiller
  `styles/records.css`, girişler `RecordsLinks` (landing oyna paneli, lobi, oyun sonu). Oyun sonu tablosu
  (`RunSummaryPanel`) herkesin satırını sunucu sayaçlarıyla gösterir. Değişiklikten sonra `npm run check:leaderboard`.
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
