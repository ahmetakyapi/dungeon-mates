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
(joystick ile düğme yayı arasında, etkileşim düğmesi açıkta), mücadele tostları orta sütunda. Gerçek dövüşte deneme:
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

**Durana ceza** (`BossSignatures.bossPressure`, `BOSS_TUNING.still*`): faz 1'den itibaren 3 sn
(Çaresizlikte 2 sn) yerinden ~1 karo oynamayan oyuncunun ayağına telegraflı çember; **Uzak Erişim** (`reach*`): aynı
fazlardan `reachCooldown`'da bir, `reachMinDist` (6) kareden uzaktaki en uzak oyuncuya (yakında hedef alınmamış olan önce)
boss'tan uzanan telegraflı şerit + ayağına biraz sonra çember — uzaktan uçurtan da okumak zorunda.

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
kancası; durum `MonsterState.exposed` / `.poise`, çizim `ContentFx.drawMonsterMarks` (dönen yıldızlar + halka,
ayakta denge çizgisi). Değişiklikten sonra `npm run check:boss`
ve `check:enemies`; sayı değiştiyse `check:bossfight` ve `check:power`.

**Tek kişilik boss** (`SOLO_BOSS_TUNING`, `Monster.soloBoss`, yalnız botsuz solo):
vuruş hazırlığı, kurduğu tehlikeler ve büyü dökümü ×1.25 telegraf, mekanik saatler ×0.85, durana ceza sabrı ×1.5, çağırdığı
yardımcılar ×0.55 saldırı ve odada en çok 4 gövde (boss dahil), telegrafsız hücum (Selvira, Karanmir) oyuncuya bir kez değer;
yeniden doğuş `SOLO_RESPAWN` (%50 can/mana + 2 sn dokunulmazlık). Takım kuralları değişmedi. Tek kişi bantları
(`check:bossfight` tek kişi taraması): `.claude/rules/build-relics.md`.

Boss çizimi (büyük katman, siluet halkası): `.claude/rules/rendering.md` → Boss katmanı. Boss müziği:
`.claude/rules/audio.md` (`bossThemeFor`).
