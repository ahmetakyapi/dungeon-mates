---
paths:
  - "shared/moves.ts"
  - "shared/combat.ts"
  - "shared/status-combos.ts"
  - "server/CombatMoves.ts"
  - "server/SkillEffects.ts"
  - "server/entities/Player.ts"
  - "server/entities/Projectile.ts"
  - "src/game/renderer/ClassFx.ts"
  - "src/game/renderer/SkillFx.ts"
  - "src/components/game/hud/MoveHud.tsx"
  - "scripts/combo-check.ts"
---

# Dövüş: hamleler, zincir, yer alanları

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
Temel saldırının mana bedeli isabette `BASIC_MANA_REFUND` oranında geri döner (`Projectile.manaRefund`; ıskalayan öder).
**Sınıf teknikleri** (`CLASS_TECHS` metin, `CLASS_TECH_TUNING` sayılar; sınıf seçiminde "Bağ ve Teknikler" satırı):
Savaşçı Kalkan İtmesi (Kalkan Duvarı açıkken Bitiriş ×1,2 + uzun sersemletme + savurma; `CombatMoves`), Haydut Vur-Kaç
(isabetten ≤10 tick sonra takla: takla beklemesinin yarısı + Gölge Adımı'nın %8'i iade; `Player.noteBasicHit`) ve Arkadan Vuruş
(canavarın `facing`'i hayduttan uzaksa ×1,3, boss'ta payın yarısı; yazı 24 tick'te bir), Okçu Sıçrama Atışı (takla bitişindeki
ilk ok: `cancelReady` → `Projectile.makeLeapShot`, +2 delme ×1,35), Büyücü Erime (üşümüş/donmuş hedefe kaynaklı ateş vuruşu;
durum kombosu, `Monster.takeDamage`, `MELT_*_MULT`) ve Arkan Mızrağı (Arkan Birikimi'nin büyük atışı nişandaki hedefin 3,2 karo
çevresinde ≤2 düşman varsa alan yerine delici hızlı mızrak ×2,2: `Player.aimsAtLoneTarget` → `Projectile.makeLance`), Şifacı
Kutsanmış Oklar (Şifa Dalgası'ndan sonraki 40 tick kutsal ok ×1,25 + 1 delme: `Player.blessedTicks` → `Projectile.makeBlessed`; 70 tick
4 kişilik takımın 1-2. katını `check:bots` bandının altına indiriyordu) ve Simyacı Donmuş Asit (Buz Şişesi kendi asit havuzundaki
canavarları dondurur, boss'ta yarı süre: `SkillEffects.freezeAcid`). Haydut botu Vur-Kaç yapar (`BotController.act`, canı <%60). Okçu botu Sıçrama Atışı'nı bilerek kurar (`[bot-tech]`, 9 Ara 2026: bantta,
takla hazır, mana ve can yarıdan fazlayken en çok `BOT_TUNING.leapRollGapTicks` (8 sn) bir, iki yandan güvenli olana takla — açılmamış odaya
taşımaz; yakında boss varken yok — orada takla şeritlere ve çemberlere saklanır), Büyücü botu Arkan Birikimi'nin büyük atışı sıradayken yalnız duran düşmanı yeğler (boss dövüşünde değil; `lanceLoneBonus`,
`Player.arcaneBigNext`). `check:bots` sayar: varsayılan tohumda okçu botları 10 → 43 Sıçrama Atışı, büyücü botları 65 → 82 Mızrak. Teknik
mermisi `ProjectileState.tech` taşır (istemci `SkillFx.drawTechTrail` ışın/rüzgâr izi), adı ilk isabette `moveEvents` ile yazılır; sesi `SoundManager.playTechStrike` (`GameClient` → `TECH_SOUND`).
Değişiklikten sonra `npm run check:combo` ve `check:power`.

**Nişan ve yetenek önizlemesi** (`[aim]`, 9 Ara 2026, sahibi: "büyücünün nereye vurduğu, skillerin nereye düşeceği belli
olmuyor"): yerdeki ölçüler tek kaynakta `shared/aim.ts` (`SKILL_GEO`, ikinci yetenekler `SECONDARY_TUNING`; sunucu `Player`
aynı sayılarla vurur) ve şekiller `AIM_SHAPES` (sınıf × E/C/F: `self`, `throw`, `blink`, `leap`, `dash`, `fan`, `burst`, `line`, `ally`).
Fareyle oynarken atılan şeyler (Asit Havuzu, Buz Şişesi, Büyük Karışım) imlecin olduğu yere iner (`PlayerInput.aimDist`, karo;
`AIM_DIST_MIN`..menzil), Işınlanma imleçle kısalır (`BLINK_MIN`, uzamaz); imleç yoksa ve botlarda eski kural (yöndeki en yakın
düşman, yoksa `fallback`). E / C / F ve sağ tık fare nişanındayken **basılı tutunca önizler, bırakınca atar** (`InputManager`
`aimHeld`; kısa basış hemen atar, fare 2 sn durmuşsa ya da dokunmatik/kolda eskisi gibi basınca atar). Çizim `renderer/AimFx.ts`:
tuval imleci gizli, yerine halka + nokta; temel saldırının önizlemesi yok ve nişanı kendiliğinden (`[auto-aim]`, 10 Ara 2026,
sahibi: "bu çok kötü duruyor kaldıralım gözükmesin oto aim olsun alan skili vurulacağı zaman çıksın": `Player.resolveBasicAim` —
imlecin `AIM_SNAP_TOLERANCE` yakınındaki düşman, yoksa erimdeki en yakın düşman, o da yoksa imleç yönü; istemcideki isabet tahmini
`GameRenderer.landPredictedImpact` aynı sırayla); basılı yetenekte şekli sınıf renginde (kendi önizlemeleri
kırmızı/turuncu olmaz: düşman uyarılarının rengi — Savaşçı ve Şifacı soluk altın), adı üstünde, bekleme sürüyorsa gri. Denetim
`check:classes` → atış imlece iner, menzile kırpılır, Işınlanma kısalır.

**Hedefe kilitlenme** (`[lock-on]`, 10 Ara 2026, sahibi: "bossa kitlenme mekaniği de ekleyelim"): yalnız istemcide, yeni olay
yok (`src/game/lockOn.ts`). Kilitlen tuşu (`lock`, iki düzende de T; dokunmatikte boss ya da şampiyon varken sağ sütunda
"Kilitlen" çipi) önce `LOCK_PICK_RANGE` (13 karo) içindeki boss'a, yoksa şampiyon/elite, yoksa en yakın canavara kilitlenir;
yeniden basınca sıradaki, aday kalmayınca bırakır. Hedef ölünce, `LOCK_BREAK_RANGE` (18) dışına çıkınca ya da kahraman düşünce
kilit kalkar. Kilitliyken `useGameLoop` nişan açısını ve uzaklığını hedefe çevirir (alan yeteneği basılı tutulurken nişan farede
kalır); sunucu `resolveBasicAim` ile o düşmana oturur: temel saldırı, atılan yetenekler ve atılmalar hedefe gider, hasar yine
sunucuda. Hedefte dönen parantez halkası (`renderer/LockFx.ts`, kilit kurulunca içeri kapanır), kamera hedefi takımla birlikte
çerçeveler (boss zaten çerçevede), HUD çipi "Kilit · <ad>" (`hud/LockChip.tsx`: tık sıradaki, ✕ bırakır).

**Girdi tamponu ve ret geri bildirimi** (`[input-buffer]`, 24 Ara 2026, sahibi: "her classın yeteneklerinin akıcılığı … kolay kullanılabilir olması"):
vuruş donmasında, sersemken ya da kayarken basılan saldırı ve takla yutulmaz (`Player.processInput` basışı erken dönüşlerden önce yazar; takla
tamponu `dodgeBufferTicks`); E / C / F de `ATTACK_BUFFER_TICKS` kadar bekler (`Player.skillBuffer`, `GameRoom` her tick yeniden dener). Yerdeki,
ruh ya da sersem kahraman E ve F atamaz (C zaten atamıyordu; ölü Şifacı takıma şifa verebiliyordu). Odaklı Bitiriş'in kesin kritiği isabet
etmezse `FOCUS_CRIT_HOLD_TICKS` (30) sonra düşer. Mühürlü kapı (`door_sealed`) mermiyi durdurur. Kimseye değmeyen Buz Fırtınası / Arkan Nova
beklemesinin `WHIFF_COOLDOWN_REFUND` (%70) kadarını geri alır. Yer Sarsıntısı'nın sıçraması `[dash-glide]` ile 3 tick'te kayar. Mana bedelleri
`shared/classes.ts`'te (`BASIC_ATTACK_MANA`, `ABILITY_MANA_COSTS`, `SECONDARY_MANA_COSTS`); `PlayerState.manaCut` indirimi taşır, HUD dört yuvada
ve taklada "Mana Yok" yazar, istemci manasız savuruşu tahmin etmez. Reddedilen basışta (bekleme, mana, kilit) yuva sallanır ve kısık "olmaz" sesi
çıkar (`AbilityBar`, `SoundManager.playDeny`; saldırı yuvası yalnız manasızken). Kilitliyken Büyücü Işınlanması hedefe değil fare / yürüme yönüne gider;
kaybolan ya da saklanan hedef kilidi düşürmez ama nişanı çekmez. Dokunmatikte sürüklenen nişan açısı her karede gider. Denetim `check:classes`.

**Yer alanları**: `GameState.zones` (asit havuzu, fitilli karışım, alev, tuzak, sis, buz ve
birkaç tick yaşayan görsel işaretler) — sunucuda `server/SkillEffects.ts`, istemcide
`renderer/ClassFx.ts` (durum farkı) + `renderer/SkillFx.ts` (ikinci yetenek çizimleri). Bu yetenekler için ayrı socket
olayı yok; görsel ve ses durum farkından türetilir.

**Durum komboları** (Kırılma, Patlama) `shared/status-combos.ts`; **elit özellikleri** `shared/elites.ts`
(11; yeni: Erimiş, Göz Kırpan, Öfkeli).

Saldırı anatomisi (hazırlık → vuruş → toparlanma, telegraftan kaçılabilirlik), tehdit hedeflemesi ve koşma
`scripts/core-check.ts` içinde sınanır (`npm run check:core`).
