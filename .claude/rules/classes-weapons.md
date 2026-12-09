---
paths:
  - "shared/classes.ts"
  - "shared/talents.ts"
  - "shared/weapons.ts"
  - "shared/cosmetics.ts"
  - "server/WeaponEffects.ts"
  - "server/LootDirector.ts"
  - "server/entities/Player.ts"
  - "src/game/renderer/ChibiHero.ts"
  - "src/game/renderer/HeroWeapons.ts"
  - "src/game/renderer/WeaponFx.ts"
  - "src/components/game/ClassSelect.tsx"
  - "src/components/game/hud/WeaponHud.tsx"
  - "src/components/game/hud/WeaponInventory.tsx"
  - "scripts/class-check.ts"
  - "scripts/weapon-check.ts"
---

# Sınıflar ve silahlar

Ekleme adımları: `add-class`, `add-weapon` skill'leri.

**Sınıflar (6)**: Savaşçı, Haydut, Okçu, Büyücü, Simyacı, Şifacı — `shared/classes.ts`.
Sıra `CLASS_ORDER`, yetenek adı/ikonu/metni `CLASS_SKILLS`; sınıf seçimi, HUD ve eğitim
oradan okur. Her sınıfın dört aktifi var: saldırı, yetenek (E), **ikinci yetenek** (C / sağ
tık; `secondary`, `SECONDARY_MAX_COOLDOWNS` / `SECONDARY_MANA_COSTS` / `SECONDARY_TUNING`,
sunucuda `Player.useSecondary` → `SkillEffects.resolveSecondary`), ultimate (F); bir de
**pasifi** (`passive`, `PASSIVE_TUNING`; Şifacı botsuz soloda kutsal oku ×2.2 vurur — `healer.soloDamageMult`,
şifa verecek takım yok, yoksa tek kişi boss dövüşü öteki sınıfların iki katı sürüyordu). Yeni sınıf: `classes.ts` + `talents.ts` + `weapons.ts` + `Player.ts` +
`ChibiHero.ts` (palet `LOOKS`, çizim `ART`, görünümler `SKINS`; portre aynı figürden gelir) + `shared/cosmetics.ts` +
`HeroWeapons.ts` (ikon), sonra `npm run check:classes`.

**Silahlar** (`shared/weapons.ts`): sınıf başına üç silah, ilki varsayılan. Sayıların hepsi
orada — çarpanlar (`WEAPONS`), özel etkiler (`WEAPON_TUNING`), düşme/dükkân olasılıkları
(`WEAPON_DROP_CHANCE`, `WEAPON_SHOP_CHANCE`), nadirlik rengi ve fiyat (`WEAPON_RARITY`).
Sunucuda `Player.getWeapon` / `equipWeapon` + `server/WeaponEffects.ts` (temel saldırının
mermisi ve isabet etkisi; yanma/kanama `Monster`'da durum, hasar `SkillHost` üzerinden).
Silah sefer içinde bulunur (boss, şampiyon, elit, hazine odası, sandık, dükkân), yalnız
takımdaki sınıflar için düşer (envanterdekiler de "oyunda" sayılır, `weaponsInPlay`). **Kendiliğinden alınır**
(`server/LootDirector.ts`, GameRoom'da `[loot]` kancası): sınıfının ve sana ait (co-op'ta zarı sürmüyor, başkasına
ayrılmamış: `CoopDirector.mayTakeLoot`) bir silahın `WEAPON_PICKUP_RADIUS` (1,3 karo) yanına yürüyünce, silah
`WEAPON_AUTO_EQUIP.minAgeTicks` (12 tick) yerde durduktan sonra; düğme yok. Elindekinden iyiyse (`isWeaponUpgrade`: önce
nadirlik, eşitse tek hedefte saniyedeki hasar `weaponDps`) ele geçer, eskisi **envantere** (`PlayerState.weaponBag`,
`WEAPON_BAG_SIZE` 3, katlar arası taşınır, sınıf seçimiyle boşalır); değilse doğrudan envantere. Yere bir şey bırakılmaz.
Dükkândan alınan silah ele geçer, eskisi envantere. **Oto toplama** (`shared/loot.ts`): silah dışındaki ganimet (altın, iksir, güçlendirme) ayaktaki insana
`LOOT_MAGNET` (2,4 karo, 0,15 karo/tick'ten başlayıp tick başına +0,03 hızlanır) ile çekilir, alma olağan `tryPickupLoot`; Güç/Hız Artışı paylaşılır: ayaktaki bir arkadaş ona insandan yakınsa çekilmez (`mateCloser`; yoksa botların hasar payı %39'dan %34'e düşüyordu). **İksir kuralı**
(`lootWanted`): can iksiri yalnız can eksikken, mana iksiri yalnız mana eksikken çekilir ve alınır (dolu iksir yerde kalır,
ihtiyacı olan takım arkadaşına ya da sonraya); diğerleri her zaman. Botlar mıknatıs kullanmaz. Envanterden kuşanma `player:equip_weapon` (`LootDirector.equipFromBag`,
hız sınırı + `WEAPON_SWAP_COOLDOWN_TICKS`); evrim elindeki silahı izler (`checkEvolution`). Botlar silahı kendiliğinden almaz.
İstemci: `hud/WeaponHud.tsx` (alınamayan silahın iki sütunlu karşılaştırma kartı `WeaponCompareCard`, "Kuşanıldı: X ▲ +%N hasar ·
Envanterde: Y" / "Envantere Eklendi" tostu), `hud/WeaponInventory.tsx` (envanter çipi ve paneli, I), `hud/weaponCompare.ts`
(satırlar: Hasar, Saniyede Hasar, Bekleme, Menzil, Özel — mutlak değerler, yeni tarafta oyuncunun gözünden ▲/▼),
`renderer/WeaponFx.ts` (yerdeki silah). Kural ve yerleşim: `.claude/rules/hud.md` → Silah envanteri. Alan saldırısı kalabalıkta büyür (`SPLASH_CROWD`: sıçrayan her ek
düşman sıçrama hasarını herkese +%15, en çok 4; `WeaponEffects.splashCrowdMult`, GameRoom'da `[balance]` kancası)
— Büyücü/Simyacı kalabalıkta, Okçu/Haydut tek hedefte öne çıkar. Değişiklikten sonra `npm run check:weapons`.

Kahraman görünümleri, pozlar ve `SKINS` çizimi: `.claude/rules/rendering.md` → Kahraman.


**Seviye ritmi** (`[level-rhythm]`, `shared/constants.ts` → `LEVEL_ATTACK_RHYTHM`, 8 Ara 2026; sahibi: "başlangıçta çok hızlı vuruyor"):
temel saldırı beklemesi 1. seviyede ×1,15, her seviyede eşit adımla azalır, 7. seviyede sınıfın kendi hızı (`levelAttackMult`; sunucu
`Player.getAttackCooldownTicks`, istemci tahmini ve çubuk aynı işlevi okur).

**Mana yenilenmesi** (`[mana-regen]`, `shared/constants.ts` → `MANA_REGEN`, 10 Ara 2026; sahibi: "mana zamanla dolsun"): taban
yenilenme (co-op 0,03/tick, solo 0,06) dövüşte aynı; `calmAfterTicks` (2,5 sn) mana harcamayan ve hasar almayan kahraman ayrıca saniyede
mananın %7'si kadar dolar (`Player.update`, `ticksSinceManaSpend`): oda arasında çubuk ~15 sn'de dolar (eskiden 100 manalık Büyücü 2,5 dk).
Tabanı 0,04'e çıkarmak 4 kişilik erken katı `check:bots` bandının altına (%16), 3. kat boss'unu 59 sn'ye indiriyordu; yalnız sakin dolum kaldı.
