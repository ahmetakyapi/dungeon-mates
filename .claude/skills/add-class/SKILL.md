---
name: add-class
description: Yeni oynanabilir sınıf eklerken ya da bir sınıfın yeteneğini, ikinci yeteneğini, ultisini, pasifini veya ustalık dalını değiştirirken kullan. Sınıfa dokunan bütün dosyalar (veri, sunucu, çizim, görünümler, silahlar, bot, Uyum) ve denetimler.
---

# Yeni sınıf ekle (ya da bir sınıfın kitini değiştir)

Arka plan: `.claude/rules/classes-weapons.md`. Bugün 6 sınıf: Savaşçı, Haydut, Okçu, Büyücü, Simyacı, Şifacı. Sınıf eklemek en geniş
değişikliktir; `PlayerClass` birliğine eklemek derleyiciyi eksik tablolar için çalıştırır — `npm run check:types` çıktısını yapılacaklar
listesi gibi kullan.

## Kontrol listesi

| Alan | Dosya | Ne |
|---|---|---|
| Kimlik, sıra, metin | `shared/classes.ts` | `PlayerClass`, `CLASS_ORDER`, `CLASS_SKILLS` (yetenek/ikinci/ulti/pasif adı, ikon, metin), istatistikler |
| İkinci yetenek | `shared/classes.ts` | `SECONDARY_MAX_COOLDOWNS`, `SECONDARY_MANA_COSTS`, `SECONDARY_TUNING` |
| Pasif | `shared/classes.ts` | `PASSIVE_TUNING` |
| Ustalıklar | `shared/talents.ts` | üç dal (`branch_a/b/c`), bilinen etki anahtarları (`class-check` denetler) |
| Silahlar | `shared/weapons.ts` | üç silah, ilki varsayılan (`add-weapon`); `DEFAULT_WEAPON` |
| Bitiriş | `shared/moves.ts` | `CHAIN_FINISHERS[sınıf]`, sınıf bağı `CLASS_LINKS` |
| Sunucu | `server/entities/Player.ts` | yetenek/ulti; ikinci yetenek `server/SkillEffects.ts` → `resolveSecondary` (yer alanı `GameState.zones`) |
| Görünüm | `src/game/renderer/ChibiHero.ts` | palet `LOOKS`, çizim `ART`, görünümler `SKINS` (portre aynı figürden) |
| Görünüm verisi | `shared/cosmetics.ts` | sınıf başına 3, ilki varsayılan |
| Silah ikonu | `src/game/renderer/HeroWeapons.ts` | silah türleri yeniyse |
| Yetenek çizimi | `src/game/renderer/ClassFx.ts`, `SkillFx.ts` | durum farkından |
| Ses | `src/game/audio/SoundManager.ts` | yetenek sesleri (`add-sound`) |
| Tılsım Uyumu | `shared/relics.ts` | `CLASS_RESONANCE[sınıf]` (2-3 etiket) |
| Bot | `shared/bots.ts`, `server/BotController.ts` | `BOT_TALENT_BRANCH`, `pickBotClass` |
| Takım | `shared/coop.ts` | `JOINT_MOVES` sınıf çiftleri |

## Doğrula

```bash
npm run check -- types classes weapons combo coopsys
npm run check:full        # sınıf gücü ortalamanın 0.85-1.15'i, odaklı build her sınıfta ≥1.15×, botlar
node scripts/hero-sheet.mjs /tmp/heroes   # pozlar ve görünümler kare sayfası (gözle bak)
```

Kit değişikliği (yeni sayı) için de `check:full` şart: `check:power` sınıf gücü bandını bağlar (bkz. `balance-change`).
