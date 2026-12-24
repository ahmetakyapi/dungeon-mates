---
paths:
  - "shared/bosses.ts"
  - "server/entities/Boss*.ts"
  - "src/components/game/BossIntro.tsx"
  - "src/components/game/hud/BossPhaseCard.tsx"
  - "scripts/boss-check.ts"
  - "scripts/bossfight-sim.ts"
---

# Bosslar ve Bekçiler

Ekleme adımları `add-boss`, süre/güç ayarı `balance-change` skill'i; bantlar `.claude/rules/build-relics.md`.

**Bosslar**: kat 3 Dorvan, 5 Selvira (Örümcek Kraliçe), 7 Miran,
8 Kael, 10 Karanmir (final). **Bekçiler** (ara boss, boss'suz katların şampiyon
odasında `MINIBOSS_CHANCE` ile): kat 2 Gorbak Reis, 4 Morvena, 6 Veylin, 9 Vorag.
Adlar `lore.ts` ile `monster-names.ts`'te aynı (`check:content` denetler). Ad dili Selvira/Karanmir çizgisinde, akıcı ve
fantastik; eski Türkçe ünvanlı adlar (Kor Tegin, Kara Ebe gibi) kullanılmaz. Kaldırılan adlar: Demirci Koruyucu, Taş Muhafız,
Alev Şövalyesi, Morga Ana, Kirli Filiz, Azhar, Usta Tunga, Bengü, Kor Tegin, Kara Ebe, Kâtip Çınar, Evren.

**Sahneleme** (`src/styles/story-ui.css`, yalnız transform/opacity): `BossIntro` solo'da tam ekran, co-op'ta kısa
bant; `StoryBeats` → `ActCard` (perde geçişi) ve `BossFallBeat` (sunucu boss ölünce `game:boss_dialogue` faz 99
gönderir). İkisi de oyunu durdurmaz, tuş almaz. Perde kartı boss fazında ve düşüş kartı açıkken bekler (ikisi aynı yuvada);
üstteki kart açıkken mücadele tostları altına iner (`--story-beat-end`), kamera yerel kahramanı kartın altına alır (`hudBand.card`); yatay telefonda kartlar kat notlarının alt yuvasında
(joystick ile düğme yayı arasında, etkileşim düğmesi açıkta), mücadele tostları orta sütunda; geniş masaüstünde (≥1180 px)
kart orta sütunun altında (`--hud-tc-end`), boss faz kartı gibi üst bantta (bütün üst sıranın sonu sağ sütunun haritası ve
mücadele listesiyle ekranın ortasına iniyordu). **Faz kartı** (`hud/BossPhaseCard.tsx`) ve dövüş replikleri boss çubuğunun hemen altında, orta sütunun akışında
(`HUD.tsx` başlığı): sütun uzayınca kamera yerel kahramanı onun da altında tutar, kart kahramanların üstüne binmez; kart yalnız
transform/opacity ile girer (`gh-phase-in`), yatay telefonda küçük; replikte tırnak tek çift (bazı satırlar kendi tırnağını
taşır). Boyanmış boss, kutusunun ~3 katı boyda (`.claude/rules/rendering.md` → Boss katmanı). Gerçek dövüşte deneme:
`DM_START_FLOOR=3 DM_BOSS_ROOM=1 DM_GOD=1 DM_BOSS_HP=0.05` (`.claude/rules/dev-env.md`). Replikler `lore.ts` → `BOSS_FIGHT_LINES`, `BOSS_LAST_STAND_LINES`.
Hepsi `shared/bosses.ts`'te: faz eşikleri (`BOSS_PHASES`), yumuşak öfke sayacı, takım ölçeği
(`partyExtra`), ayarlar (`BOSS_TUNING`), kat eşlemesi (`STORY_BOSS_BY_FLOOR`,
`MINI_BOSS_BY_FLOOR`), Boss Koşusu / Sonsuz Derinlik havuzları (`BOSS_RUSH_POOL`,
`ENDLESS_BOSS_POOL`). Mekanikler `server/entities/BossAI.ts` + `BossMechanics.ts`; Bekçi
anlatısı `lore.ts` → `MINI_BOSS_LORE` (`bossLore(tür)` ikisini de okur).

**Faz geçişi** bir an
(`BOSS_PHASE_SHIFT_TICKS`: YZ durur, hasar ×0.25, kükreme halkası, `BOSS_PHASE_ADDS` yardımcıları,
bir güç küresi; `MonsterState.phaseShift`, HUD `hud/BossPhaseCard.tsx`; kamera aynı alanı okuyabilir);
son faz **Çaresizlik** (`desperate`, `desperation*`); ara faz geçişleri de saatleri `phaseHasteStep` (×1.12)
hızlandırır.

**Durana ceza** (`BossSignatures.bossPressure`, `BOSS_TUNING.still*`): faz 1'den itibaren (tek kişide faz 0'dan) 3 sn
(Çaresizlikte 2 sn; 6. kattan — `stillLateFloor` — 2,25 / 1,6 sn ve çember ×1.3 sert, `*Late`) yerinden ~1 karo oynamayan
oyuncunun ayağına telegraflı çember; tek kişide **zincirli**: ilk çember takımdaki kadar sert, aralarında `stillChainWindow`
(4,5 sn) boşluk olmadan gelen her çember bir öncekinden `stillChainStep` (+%100) sert (en çok `stillChainMax` 5 basamak) — ara
sıra yakalanan hareketli oyuncu değil, dövüşü yerinde geçiren silinir; **Uzak Erişim** (`reach*`): aynı
fazlardan `reachCooldown`'da bir, `reachMinDist` (6) kareden uzaktaki en uzak oyuncuya (yakında hedef alınmamış olan önce)
boss'tan uzanan telegraflı şerit + ayağına biraz sonra çember — uzaktan uçurtan da okumak zorunda. **Yakın Nabız**
(`hug*`, `BossSignatures.hugPulse`): 6. kattan (`hugFromFloor`) her boss, faz 0'dan ve her takım boyunda, gövdesinin `hugReach`
(1,5) karesi yakınında biri `hugTicks` (2,5 sn; vuruş ve büyü sırasında da sayar, kimse yoksa sayaç `hugUnwind` hızıyla geri sarar) durunca kendi çevresine telegraflı bir
`rock` çemberi (gövde + `hugRadius` 2,2, `hugArmTicks` 18) koyar, ardından `hugCooldown` (6 sn) bekler; hasar `hugDamageMult` 0.95 — dibine sarılan
yakın dövüşçü çıkıp geri girer (canlı denetimde Karanmir'in açılış fazında dibinde duran savaşçı can kaybetmiyordu).
`check:bossfight` bağlar: 4 kişide boss'a sarılan savaşçı 6/8/10. katta ilk 60 sn'de canının ≥ %75'i kadar hasar alır.

**Boss vuruşla durmaz**: vuruş duraksaması ve itme boss YZ'sini durdurmaz (yalnız görünür; 2. kat Bekçi'si
gibi `BOSS_TUNING.hitStopFreeFloor` (3) öncesi takım boss'u hâlâ bir an durur); buz boss'u en çok `BOSS_FREEZE_HOLD_TICKS` tutar,
sonra `BOSS_FREEZE_GUARD_TICKS` boyunca buz işlemez (Kırılma için buz durumu kalır). Eskiden takımın vuruşları boss'u dövüşün
çoğunda yerinde tutuyordu; boss'u yalnız kendi pencereleri durdurur (Yorgunluk, Kırılma, faz geçişi). Temel vuruş temposu
`BOSS_TUNING.swingCooldown` (tek kişide ayrıca ×`SOLO_BOSS_TUNING.swingCooldown`). **Hücum telegraflı** (Selvira, Karanmir;
Kael'inki zaten öyleydi): boss'tan hedefe şerit `BOSS_TUNING.chargeWindupTicks` (14, tek kişide ×1.25) dolar — boss telegrafı
(`telegraphKind` şerit), istemci Kael'inki gibi çizer —, sonra boss tam o şerit boyunca koşar; geçtiği ve şeridin içinde
(`chargeHalfWidth` + `chargeBodyMargin`) kalan herkese hücum başına bir kez değer, şeridin yanına çekilen vurulmaz (üçünde de
aynı sınama; `BossAI.beginChargeWindup` / `runCharge`). Hücum bitince `chargeRecoveryTicks` yeniden hücum yok. Botlar boss
hücum şeridinden yana çekilir. **Geri saf hücumu** (`[boss-party]`, `BossAI.partyChargeTarget`): takımda en yakın kahraman yakın
dövüşteyken (eskiden hücum hiç çıkmıyordu) boss `partyChargeCd` (240 tick) bir, `partyChargeMinDist`-`BOSS_CHARGE_RANGE` arasındaki en
uzak başka kahramana aynı telegraflı hücumu yapar; tek kişide yok (`check:boss`). **Geri safa yönelme** (`[boss-focus]`,
`BossAI.partyFocus`, 9 Ara 2026; açık işlerdeki "boss YZ'si takım boyuna göre hedef değiştirmiyor"): hücumu olmayan Dorvan, Taş Bekçi ve
Alev Şövalyesi aynı koşulda `partyFocusCd` (260 tick) bir en uzak geri saftakine `partyFocusTicks` (3 sn) yürür ve vurur; tek kişide yok. **Takım baskısı** darbeden değil
yoğunluktan: mekanik saatleri takım boyuyla (`BOSS_HASTE_BY_PARTY` 2: 0.8 · 3: 0.9 · 4: 1); faz kalıbı ve imza saatleri
(`abilityCd*`, `sigCd*`; çekiç, halka, hücum, ağ, çağrı değil) ayrıca boss başına `BOSS_PARTY_PACE` (her kahramanın ayağına şekil
koyan Dorvan 0.25, Morvena 0.3, Selvira 0.45, Veylin 0.5, Karanmir 0.33; Vorag 1.3) — 4 kişi can kaybı kat kat düzgün
(3-5. kat ~%60-70, 6-9 ~%50-70, final ~%100); boss odasında en çok
`BOSS_ROOM_BODIES_BY_PARTY` gövde (2: 6 · 3: 8 · 4: 10, boss dahil; `ContentDirector` ve faz yardımcıları), saldırı
`BOSS_PARTY_ATTACK` (`shared/constants.ts`). Şifacı'nın boss'a değen oku onu `PASSIVE_TUNING.healer.bossSelfMult` (0.35)
payıyla iyileştirir (yerinde duran Şifacı kendi okuyla taşınmasın). Kat değiştiricisi/yol/kat olayının boss canı çarpımı
[1, `BOSS_MODIFIER_HP_CAP` 1.25] aralığında (`Monster.scaleModifierHp`; Sürü boss'u küçültmez, Ödül × Kanlı Geçit × olay
yığılmaz).

**Boss canı** `[boss-hp-cut]` (10 Ara 2026, sahibi: "boss canı çok fazla tutarlı şekilde iyileştir"): takım can payı
`BOSS_PARTY_HP_WEIGHT` (2-4 kişi, kat başına) dövüşleri bantların alt-orta kısmına indirecek kadar düştü; `BOSS_FLOOR_HP`
değişmedi. Önce → sonra (gerçek dövüş, `FIGHT_SEED` 20261206/7/11 medyanlarının ortalaması): 4 kişi Bekçi 2/4/6/9. kat
56/75/76/59 → 49/49/57/52 sn, ara boss 3/5/7/8. kat 68/75/81/85 → 68/72/69/70, final 166 → 139; 2 kişi 2-9. kat 50-81 →
50-67 sn (9. kat Bekçi 50 sn aynı kaldı), final 192 → 132. 4 kişi 3. kat değişmedi (60 sn alt sınırına yakın). Tek kişi zaten alt yarıdaydı (2-9. kat 45-69 sn,
final 104-135): yalnız Gorbak (`SOLO_BOSS_HP_BY_FLOOR` 2. kat 0.78 → 0.72, 57 → 52 sn); 6-7. katı inince yerinde duran tek kişinin
6-10. kat silinmesi bandın sınırına (53/80, bant ≥ 52) iniyordu. Baskı korunur: 4 kişi hikâye boss'unda can kaybı ortalaması %58-95 (bant %30-100, final %150).
`check:power` modelinin `bossPartyPace` satırı yeni gerçek sürelere yeniden kalibre edildi (eski satır geç katlarda %20-35 hızlıydı).
Mana dolumuyla (`[mana-regen]`) kesim bazı katlarda bandın altına indi; yeniden ayar (3 tohum, 20261206/7/11): 2 kişi 7. kat 2 → 2,8,
4 kişi 3. kat 5 → 5,3, 5. kat 2,65 → 2,85, 7. kat 5,6 → 5,5, 3 kişi satırı aynı oranda; 4 kişi 7. kat 63-71 sn (1-2 kişinin 1,09-1,18×).

**Boss uyanışı** `[boss-wake]` (8 Ara 2026): boss odası kapı sırasında durmakla uyanmaz; bir insan duvar sırasını geçip
zemine `BOSS_WAKE_DEPTH` (1,5 karo) girince (`GameRoom.bossEngagedBy` → `bossEngaged`) ya da boss'a hasar değince başlar.
İnsan varken önden giren bot uyandırmaz (tek başına botlar kalırsa uyandırabilir). Denetim `check:enemies` → boss-wake.

**Kapı eşiği**
(`THRESHOLD_TUNING`, GameRoom `[threshold]`): oyuncu hasarı alan canavar 5 sn uyanık kalır (uzaktaysa da
güncellenir, saldıranı algı menzilinde sayar); boss'a değen ilk hasar boss dövüşünü başlatır; kilitli odasının
ya da boss odasının dışından vuranın ayağına telegraflı çember düşer — son dışarıdan vuranlar canavarda sabit yuvalarda
(`provokerIds`/`provokerTicks`, `provokerSlots` 4), her saldıran kendi bekleme süresiyle (`attackerCooldownTicks`) sırayla cevap alır.
Açılmış ama içinde kimse olmayan boss odası dövüş başlayana kadar bekler (`waitingBossId`): kapıda duran oyuncu boss'u
koridora çekemez, giriş sahnesi (`playing → boss`) odaya adım atınca oynar; hasar alır, ilk vuruş dövüşü başlatıp uyandırır.

**İmza hamleleri**: faz başına
`server/entities/BossSignatures.ts` (halka, süpürme şeridi, damga, bağlı yardımcılar); fazlalık
`BossMechanics.bossExtra` = takım + zorluk + Derin Zindan.

**Açık pencereleri** (`server/entities/BossPoise.ts`,
sayılar `BOSS_POISE`): büyük hamle bitince (imza/faz saati yeniden kurulur, alan saldırısı iner, hücum biter,
Selvira iner) — yalnız hamle anında boss uyanık ve `engageRange` (9) karede bir oyuncu varsa, alan saldırısında
biri şeklin yakınında durduysa — kısa **Yorgunluk** (1,5 sn, hasar ×1.25); kaynaklı vuruşlar **denge çubuğunu** doldurur (Bitiriş
×2.6, Odak Bitiriş'i ×2.6×1.4, ağır ×1.8, kritik ×1.4; yanma/zehir doldurmaz), dolunca **Kırılma** (2 sn, ×1.4,
çubuk her seferinde büyür). İkisi de `staggerTicks` kullanır: boss durur, saatleri işlemez, Fırsat/sersemlemiş
bonusları geçerli; faz geçişi pencereyi kapatır, Çaresizlikte pencere kısa. Monster.ts'te üç `[boss-poise]`
kancası; durum `MonsterState.exposed` / `.poise`, çizim `ContentFx.drawMonsterMarks` (dönen yıldızlar + halka);
denge HUD boss çubuğunun alt kenarında ince şerit (`[poise-hud]`, `hud/Frames.tsx`, 10 Ara 2026, sahibi: "bossun altındaki can falan da
tuhaf oldu": ayaktaki 1 px çizgi kırık ikinci can çubuğu gibi okunuyordu). **Kararma yok** (`[boss-bright]`, 10 Ara 2026, sahibi: "ekranın
kararma animasyonları falan olmamalı"): boss fazı tam ekran siyah/kırmızı örtü, koyu ortam ışığı, kırmızı çarpma derecelendirmesi, ağır köşe
kararması, giriş ve faz geçişindeki tam ekran kırmızı flaşı kaldırıldı; faz geçişi dünyada: boss'un kutusunun ortasında ışık sütunu, üç şok
dalgası, krater, şaha kalkma, kamera vuruşu. Değişiklikten sonra `npm run check:boss`
ve `check:enemies`; sayı değiştiyse `check:bossfight` ve `check:power`.

**Tek kişilik boss** (`SOLO_BOSS_TUNING`, `Monster.soloBoss`, yalnız botsuz solo):
vuruş hazırlığı, kurduğu tehlikeler ve büyü dökümü ×1.25 telegraf, mekanik saatler ×0.85, durana ceza faz 0'dan ve zincirli, çağırdığı
yardımcılar ×0.55 saldırı ve odada en çok 4 gövde (boss dahil), hücum şeridi ×1.25 uzun dolar;
yeniden doğuş `SOLO_RESPAWN` (%50 can/mana + 2 sn dokunulmazlık). Saldırı `SOLO_BOSS_ATTACK` (0.44) × kat başına `SOLO_BOSS_ATTACK_BY_FLOOR` (`[solo-rise]`, 22 Ara 2026: tek kişide son boss'lar ilklerden az can götürüyordu; 3. ve 5. kat indi, 8-10. kat çıktı. Ortalama kayıp, 4 tohum × 24 koşu, 2-10. kat: %56/78/66/78/67/82/88/82/109; bant `check:bossfight`: 8-10. kat ≥ 2-4. katın 1,1 katı). Takım kuralları değişmedi. Tek kişi bantları
(`check:bossfight` tek kişi taraması): `.claude/rules/build-relics.md`.

Boss çizimi (büyük katman, siluet halkası): `.claude/rules/rendering.md` → Boss katmanı. Boss müziği:
`.claude/rules/audio.md` (`bossThemeFor`).

**Adil boss dalgası** (24 Ara 2026, sahibi: "boss yapay zekası … kusursuz olmalı"): Selvira'nın faz 2 toplu ağı telegrafsızdı ve
beklemesi mekanik hızıyla kısaldığı için takım dövüşün yarısından çoğunu bağlı geçiriyordu; artık her kahramanın ayağına kurulan
`web` çemberi (`[web-tell]`, `BossAI.ts` → `SPIDER_WEB_SNARE_*`: 1,3 karo, 14 tick), içinde kalan bağlanır. Tavandan İniş, gulyabani ve
Gölge Suikastçı yalnız görüş hattı olan hedefe iner (`[boss-room]`; mühürlü kapının ardındaki koridora inmez). Karanmir'in Kadim
Halkalar / süpürme sırası kendi sayacında (`sigStep`; Haç Alevi'nin `abilityStep`iyle paylaşınca desen takılıyordu). Dorvan ve Miran
takımda Uzak Erişim'i açılış fazından kullanır (`[reach-open]`; menzilliye cevapsızdılar). Bağlı çağrılar (Mühür Taşları, fidan) oda gövde
tavanına takılmaz. Selvira'da takım daha az bağlı kaldığı için 5. kat can payı yeniden ayarlandı (`BOSS_PARTY_HP_WEIGHT` 2/3/4 kişi
0,55/1,6/2,85 → 0,8/1,75/3,0; üç tohum ortalaması 4 kişi ~61 sn, 1-2 kişi ~52 sn).

