---
paths:
  - "shared/classes.ts"
  - "shared/talents.ts"
  - "shared/weapons.ts"
  - "shared/cosmetics.ts"
  - "server/WeaponEffects.ts"
  - "server/entities/Player.ts"
  - "src/game/renderer/ChibiHero.ts"
  - "src/game/renderer/HeroWeapons.ts"
  - "src/game/renderer/WeaponFx.ts"
  - "src/components/game/ClassSelect.tsx"
  - "src/components/game/hud/WeaponHud.tsx"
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
takımdaki sınıflar için düşer, yerden etkileşimle (R) alınır ve eskisi yere bırakılır;
sefer bitince sıfırlanır. İstemci: `hud/WeaponHud.tsx` (yuva, ipucu, bildirim),
`renderer/WeaponFx.ts` (yerdeki silah). Alan saldırısı kalabalıkta büyür (`SPLASH_CROWD`: sıçrayan her ek
düşman sıçrama hasarını herkese +%15, en çok 4; `WeaponEffects.splashCrowdMult`, GameRoom'da `[balance]` kancası)
— Büyücü/Simyacı kalabalıkta, Okçu/Haydut tek hedefte öne çıkar. Değişiklikten sonra `npm run check:weapons`.

Kahraman görünümleri, pozlar ve `SKINS` çizimi: `.claude/rules/rendering.md` → Kahraman.
