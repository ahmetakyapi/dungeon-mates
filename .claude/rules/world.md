---
paths:
  - "shared/rooms.ts"
  - "shared/puzzles.ts"
  - "shared/layouts.ts"
  - "shared/floors.ts"
  - "shared/run-events.ts"
  - "shared/powerups.ts"
  - "shared/blessings.ts"
  - "shared/floor-modifiers.ts"
  - "shared/hazards.ts"
  - "server/dungeon/**"
  - "server/PuzzleDirector.ts"
  - "server/PuzzleLayouts.ts"
  - "server/FloorDirector.ts"
  - "server/EventDirector.ts"
  - "server/PowerUpDirector.ts"
  - "src/game/renderer/PuzzleFx.ts"
  - "src/game/renderer/FloorFx.ts"
  - "src/game/renderer/EventFx.ts"
  - "src/game/renderer/PowerFx.ts"
  - "src/components/game/floors/**"
  - "scripts/map-check.ts"
  - "scripts/puzzle-check.ts"
  - "scripts/floor-check.ts"
  - "scripts/event-check.ts"
---

# Zindan: odalar, bulmacalar, kat düzenleri, kat keşfi, olaylar, güç küreleri

Ekleme adımları `add-room-or-puzzle` skill'i.

**Oda türleri** (`RoomCategory`, `shared/rooms.ts`): hazine, dinlenme, tuzak, **Sunak**
(üç kutsamadan biri — `shared/blessings.ts`), **Meydan** (mangalı yak, üç dalga),
**Şampiyon** (adlı, iki özellikli elit; yalnız boss'suz katlarda). Sunak ve mangal tile
değil, odanın merkez karosunda duran oda özelliğidir (`featureUsed`).
**Dilek Kuyusu** (`well`, `[well]`, 8 Ara 2026, sahibi): 2. kattan, kat başına `WELL_CHANCE` zarı, küçük oda, canavarsız,
merdiveni kilitlemez. Merkezdeki kuyuya etkileşimle bedel (`wellWishCost`: katın altın yığını × `costMult`, kat başında
`room.wellCost`) atılır, `rollWellOutcome`: takıma şifa, güç küresi, 2-3 kat altın, herkese tılsım teklifi ya da sessizlik
(`WELL_TUNING`); oda başına üç dilek (`wellWishes`), sonra kuruyup söner. Altın yetmezse yalnız o oyuncuya "Altının Yetmiyor".
Kural `server/WellDirector.ts`, duyuru `game:floor_note` (`kind: 'well'`, `FloorNotes`), çizim `renderer/WellFx.ts`
(kalan dilek kadar sikke), ipucu şeridi `RoomStatus` (bedel ve kalan dilek). Botlar dilek tutmaz. Denetim `check:content`.
Yer (9 Ara 2026): kuyu sessiz odaların sonuncusu (dinlenme ve tuzak odasından sonra) ve kendi zar akışıyla atılır — önce gelip
ana `rng`'yi çekince dinlenme odasının yerini alıyor, katın geri kalanını kaydırıyordu (`check:bossfight` 3. kat, `check:power` k9→10).
Oda bütçesi biten küçük katlarda (tek kişi) kuyu boss'suz katta dinlenme odasının yerini alır (kuyu da şifa verebilir; boss
öncesi çeşme kalır, savaş odası sayısı değişmez); hazine odasının yerine koymak güç eğrisini bozmuştu. Tek kişide kat başına ~%0-38.

**Bulmaca odaları** (`'puzzle'`, `shared/puzzles.ts`): beş bulmaca (Basınç Taşları, Taş İtme,
Mangal Sırası, Işık Aynası, Hafıza Karoları) + beş zamanlama (Diken Koridoru, Alev Çarkı,
Kaya Yağmuru, Çöken Zemin, Sekme Kulesi). Oda baştan temizdir, merdiveni hiç kilitlemez;
başlangıç taşına basınca başlar, sandığın kademesi (Bronz/Gümüş/Altın) süre, yanlış ve
vuruşa göre; kaybetmek yalnız sandığı mühürler. Sayılar ve kat/mod ağırlıkları
`shared/puzzles.ts` (`PUZZLE_CHANCE_BY_FLOOR`, `PUZZLE_KIND_WEIGHTS_BY_FLOOR`,
`PUZZLE_MODE_MULT`); düzen `server/PuzzleLayouts.ts` (üreticinin kendi tohumlu akışıyla),
kurallar `server/PuzzleDirector.ts` (`GameState.puzzles`), istemci `renderer/PuzzleFx.ts` +
`hud/PuzzleStatus.tsx`. Botlar başlatmaz, iterek/basarak bozmaz, süren odadan çıkar,
Basınç Taşları'nda boştaki taşı tutar. Değişiklikten sonra `npm run check:puzzles`.
Anlatım (`[puzzle-ux]`, 8 Ara 2026, sahibi: oyuncu odanın bulmaca olduğunu anlamıyordu): başlangıç taşının üstünde
"Buradan Başla" etiketi ve genişleyen halkalar; HUD kartı girişte üç numaralı adım yazar (taşa bas → kural → Altın Sandık)
ve "İstemezsen geç". Çizim vektör (`[puzzle-vector]`: yuvarlak köşeli levha, gölge, çizgi; karo boyu `px` yalnız zemin dolgusu).
`[puzzle-text]` (9 Ara 2026, sahibi: "bulmaca görselleri çok daha iyi, yazılar okunaklı ve çok büyük olmasın, tutarlı"): bulmaca
yazıları ("Buradan Başla", R tuşu) dünya tuvaline değil keskin yazı katmanına (`WorldText`: ad etiketiyle aynı yazı ve boy sınırı;
etiket kahraman taşın yanındayken R'ye yer bırakır), yazıt oyulmuş taş levha + altın çizgi, mangal önündeki rün yere gömülü yuvarlak
taş (altı duvarsa mangalın üstünde), rünler kendi renginde parlar; mangal vektör (`ContentSprites.drawArenaBrazier`: bronz çanak, üç
ayak, damla alev — Meydan da kullanır). HUD kartı kameraya bildirilir (`hudBand.card`), giriş adımları 7 sn sonra tek satıra katlanır.
Görsel deneme: `DM_ROOM=braziers DM_ROOM_START=1`.

**Kat düzenleri** (`LayoutId`, `shared/layouts.ts`): Odalar, Mağara, Büyük Salon, Dehliz,
Adalar, Halka, Arena. Kat başına ağırlıklı seçim `LAYOUT_WEIGHTS_BY_FLOOR`; üretici
`server/dungeon/DungeonGenerator.ts` her düzende aynı sözleşmeyi verir (dikdörtgen oda ayak
izi, en çok 5 karo kapı, bağlantı onarımı, boss odası yaprak). **Koridorlar 5 karo geniş** (`CORRIDOR_WIDTH`, `shared/constants.ts`;
2 karoda kahraman koridoru dolduruyordu, 3'te dörtlü takım ve iri canavar tıkıyordu — `[wide-map]`, 7 Ara 2026; 4 → 5 ve odalar +3
`[roomy-map]`, 10 Ara 2026, sahibi: "koskoca ekranda gidilecek alanlar küçük kalmıyor mu, haritayı ve bölümlerin boyutlarını elden
geçir, tutarlı ve güzel olsun": masaüstünde ekran ~22×12,5 karo gösterirken 8-13 karo oda ve 4 karo koridor ekranın yarısı karanlık
boşluk bırakıyordu): L koridor merkezden, dirsek tam kare; Dehliz ızgarası `MAZE_PITCH` 6 (5 zemin + 1 duvar; son hücrenin dış kenarı
çerçeve duvarının içinde kalır). Harita kenarı oyuncu sayısına göre 68/78/88/96 (`DUNGEON_WIDTH/HEIGHT` en büyüğü, 96), odalar
11-16 … 13-19 (`DUNGEON_SIZE_BY_PLAYERS`; ortalama oda kenarı tek kişide 10,4 → 13,7, dört kişide 13,1 → 16); oda sayısı aynı.
Mağara'da odalar arası boşluk 3. Odalar büyüdüğü için `ROOM_AREA_PER_MONSTER` 46 (20 → 29 → 46): oda başına canavar sayısı ve
`check:power` eğrisi eskisi gibi; büyük arenada 3. kat tek kişi boss'u biraz sertleşti (silinme 4/64 → 8/64), saldırısı
`SOLO_BOSS_ATTACK_BY_FLOOR` 3. kat. Gizli kasa şekilli bir odanın (Mağara) dikdörtgenine oyulmaz. Kapı daraltması (`narrowDoorways`) ve dirsek taşmaları sonrası `widenCorridors`
odaların dışındaki her kuru karoyu iki eksende de ≥5 açıklığa genişletir, genişleyemeyen girintiyi (yalnız iki yanı açık, yerel
bağlantıyı kesmeyen) doldurur; iki oda arasında kalan sıkışma için ilk `STRICT_WIDTH_ATTEMPTS` (6) deneme katı yeniden üretir.
`check:maps` bağlar: kapı ≤ 5, sıkışma kalan kat ≤ %2 (düzen başına ≤ %3; Mağara'da en çok).
Kahramanın çarpışma kutusu yarıçap 0,4 karo (`Player.collidesWithWall`); düz yürürken bir eksende duvara takılan kahraman
en çok `CORNER_SLIDE.reach` (0,45) karo yana kayıp kapı/koridor köşesini döner (`Player.cornerSlide`, `check:core`). Odanın içi şekilli olabilir; canavar
ve ganimet `GameRoom.spawnPoint` / `safePoint` ile yerleştirilir, dikdörtgenden rastgele
nokta seçilmez. Değişiklikten sonra `npm run check:maps`.

**Güç Küreleri** (`shared/powerups.ts`, `server/PowerUpDirector.ts`): Öfke, Rüzgâr, Mıknatıs, Kalkan
Küresi, Kritik Fırtınası, Zaman Yavaşlatma; süreli. Elit/şampiyon/boss fazı düşürür (`POWER_TUNING`),
alan yakındaki takım arkadaşlarıyla kısaltılmış süreyle paylaşır. Durum `GameState.powerups`
(yerdeki küreler) + `PlayerState.powers`; istemci `renderer/PowerFx.ts`, `hud/PowerHud.tsx`, ses
durum farkından. Botlar yalnız bir insan paylaşım alanındaysa ya da küre sönüyorsa alır.

**Sefer olayları** (`shared/run-events.ts`, `server/EventDirector.ts`): kat olayı afişi (Kan Ayı, Altın Humması, Av Gecesi, Bereket Pınarı,
Fısıltı Gecesi — sonuncusu tempo: canavar canı ×0,8, hasarı ×1,15, XP ×1,25), Gezgin
Tüccar (kumar), Lanetli Sandık (pusu), Sınav Taşı, Diriliş Totemi, Hazine Cücesi. Durum
`GameState.runEvents`, duyuru `game:run_event` (ses kancası buradan); zarlar kendi tohumlu üreteciyle
(`Math.random` değil). İstemci `hud/EventBanner.tsx`, `renderer/EventFx.ts`. Değişiklikten sonra
`npm run check:events` ve `check:modes`.

**Kat keşfi** (`shared/floors.ts`, `server/FloorDirector.ts`, GameRoom'da yalnız kancalar): gizli kasalar
(`server/dungeon/SecretRooms.ts`, saf: oda duvarının ardına oyulur, çatlak karo `wall` kalır; vuruşla ya da R ile
açılır, içinde altın + Kayıp Sayfa), Kayıp Sayfalar (`lore.ts` → `LORE_PAGES`, perde başına 5), perde odası
(Lahit Odası / Kristal Mağarası / Kor Bacaları), kat hedefi, Gezgin Ruh, temiz alanda yol rüzgârı (hız), **kat fısıltıları** (1-10. katta iki kısa çevre satırı `FLOOR_LORE.whispers`;
bir insan katta `WHISPER_ROOMS` (2, 4) ayrı odaya girince not `whisper` {floor, line}, metin istemcide, çip "Bir İz" 6,5 sn). Kat arası
dükkânda **yol seçimi** (Kervan Yolu, Kanlı Geçit, Fısıltı Patikası; `player:pick_path`, oy, eşitlikte oda sahibi).
Botsuz solo **Yalnız Kurt** (`LONE_WOLF`), rütbe ödülü **Başlangıç Lütfu** (`MetaBonusPayload.startBoon`).
Durum `GameState.floor`, duyuru `game:floor_note`, teklif `game:path_offer`; sayaçlar `RunPartyFacts.floors`.
Seeded modlarda yerleşim tohumdan.

**Köz Anıları** (`[memory]`, 22 Ara 2026, sahibi: "Ara hikâye anları ekle"): keşif katmanı olan modlarda 1-10. katın her birinde, sıradan bir
odada tek bir köz (`FloorPropState.kind: 'memory'`). Oda temizken bir insan `MEMORY_TUNING.startRadius`'a girince sahne başlar: iki kişi közün
yanında belirir, sözler `line` ile sunucudan ilerler (`memoryLineTicks`, ~18 sn), son söz közün başındaki oyuncunun (`by`). Dinleyen `holdRadius`'u
aşınca ya da yakında uyanık canavar varken bekler, kaldığı satırdan sürer; oyun hiç durmaz. Bitince not `memory`, takıma Kayıp Sayfa kadar XP,
`FloorRunFacts.memories` → Keşif Defteri "Köz Anıları". Metin `lore.ts` → `FLOOR_MEMORIES`; çizim `renderer/MemoryFx.ts` (figürler
`public/art/cinema/` boyamalarından tek renge pişer, yüzü seçilmeyenler gölge), balon `WorldText.speak` (karede en çok bir, üst HUD sütunlarının
altında kalır), ses ipuçları `memoryRise` / `memoryLine`. Sahne ekrandayken yol işareti bekler (`hudBand.scene`). Hemen denemek: `DM_MEMORY=1` ya da `npm run tour -- --scenes memory` (`TOUR_FLOOR=n`).
 İstemci `renderer/FloorFx.ts`, `hud/FloorNotes.tsx` (çip, sayfa kartı,
bağlam ipucu `lib/hints.ts`, bir kez), `floors/PathChoice.tsx`, minimap ikonları; stiller `styles/floor-ui.css`.
Değişiklikten sonra `npm run check:floors` ve `check:maps`.

**Mutatörler**: `FloorModifierKind` `'mutator'` (Cam Top, Kıtlık, Kısa Fitil, Bereket, Seçkin
Akını) kat başına çekilmez (`ROLLABLE_MODIFIER_IDS` dışı); yalnız Haftalık Sefer'de, seferin
tamamında geçerlidir. Haftanın üçlüsü `shared/challenges.ts` → `weeklyMutators` (havuzda dört
eski takas da var). Sayılar `MODIFIER_EFFECTS`'te.

**Uzanma menzili** (`[foot-reach]`, 22 Ara 2026): sandık ve merdiven `TILE_INTERACT_RADIUS` ile kahramanın ayağından ölçülür (`footNearTile`);
eskiden sprite köşesinden ölçülüyor, soldan yaklaşınca erken, sağdan geç açılıyordu. Yanan mangal basışı yutmaz, yanındaki sönük olan yanar.

**Tüccarın sözü** (24 Ara 2026, ekran turu bulgusu): dükkân açıldığında kat sayacı sıradaki katı gösterir; tüccar bir sonraki katın sözünü söylüyordu (4. kattan sonra "Selvira'yı geçtiniz demek", Selvira 5. katta). `ShopScreen` artık `previousFloor(mod, kat)` ile temizlenen kata bakar (`shared/modes.ts`, `check:modes` → "Tüccarın baktığı kat").
