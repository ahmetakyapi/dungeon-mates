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
Değişiklikten sonra `npm run check:combo` ve `check:power`.

**Yer alanları**: `GameState.zones` (asit havuzu, fitilli karışım, alev, tuzak, sis, buz ve
birkaç tick yaşayan görsel işaretler) — sunucuda `server/SkillEffects.ts`, istemcide
`renderer/ClassFx.ts` (durum farkı) + `renderer/SkillFx.ts` (ikinci yetenek çizimleri). Bu yetenekler için ayrı socket
olayı yok; görsel ve ses durum farkından türetilir.

**Durum komboları** (Kırılma, Patlama) `shared/status-combos.ts`; **elit özellikleri** `shared/elites.ts`
(11; yeni: Erimiş, Göz Kırpan, Öfkeli).

Saldırı anatomisi (hazırlık → vuruş → toparlanma, telegraftan kaçılabilirlik), tehdit hedeflemesi ve koşma
`scripts/core-check.ts` içinde sınanır (`npm run check:core`).
