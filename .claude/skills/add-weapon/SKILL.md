---
name: add-weapon
description: Bir sınıfa yeni silah eklerken ya da silahın çarpanını/özel etkisini/Bitiriş'ini değiştirirken kullan. WeaponDef biçimi, yeni silah türü (kind) ve özel etki (special) için zorunlu tablolar, Bitiriş, çizim, ikon, ses ve denetim.
---

# Yeni silah ekle

Arka plan: `.claude/rules/classes-weapons.md`, Bitiriş `.claude/rules/combat.md`. Sınıf başına üç silah vardır, ilki varsayılan.

## 1. Veri

`shared/weapons.ts` → `WEAPONS` dizisine (sınıfının bloğuna):

```ts
{ id: 'warrior_axe', class: 'warrior', name: 'Savaş Baltası', kind: 'axe',
  description: 'Ağır ve yavaş; geniş bir yay çizer, önündeki herkese vurur.',
  effect: 'Geniş yay: önündeki 5 düşmana birden vurur, yavaş savrulur',
  damageMult: 1.45, cooldownMult: 1.5, rangeMult: 1, special: 'cleave', rarity: 'rare' },
```

- `special` var olanlardan biri (`none cleave pierce burn slow chain double smite heal_bolt bleed ranged splash_big`);
  sayıları `WEAPON_TUNING`'de. Yeni `special` = `WeaponSpecial` + `WEAPON_TUNING` + `server/WeaponEffects.ts` isabet etkisi.
- Bitiriş (zincirin 3. adımı) silaha özelse `shared/moves.ts` → `WEAPON_FINISHERS[id]`
  (`warrior_axe: { name: 'Kasırga Yayı', text: '…', radiusMult: 1.5, damageMult: 1.45, lunge: 0.3 }`).
- Evrim istiyorsan `add-relic` → Silah evrimi.

## 2. Yeni `kind` (yalnız yeni bir silah biçimiyse)

`WeaponKind` birliği tamamlayıcı tablolarla derlenmez hâle gelir — hepsini doldur:

| Dosya | Tablo |
|---|---|
| `server/WeaponEffects.ts` | `KIND_PROJECTILE` (mermi türü) |
| `src/game/renderer/HeroWeapons.ts` | `WEAPON_FAMILY`, `LAYOUT` (ikon) |
| `src/game/renderer/ChibiHero.ts` | elde çizim `case 'axe': drawAxe(ctx)` + çizilebilir türler listesi |
| `src/game/audio/SoundManager.ts` | `playWeaponSwing` içinde `case` |
| `shared/weapons.ts` | yakın dövüşse `MELEE_WEAPON_KINDS` |

## 3. Doğrula

```bash
npm run check -- weapons combo classes   # tablo, çarpanlar, alma/bırakma, sınıf kısıtı, Bitiriş
npm run check:power                      # sınıf gücü 0.85-1.15 bandı
DM_WEAPON_DROPS=1 npm run dev            # her katın başında bir silah düşer
```

Yeni özel etkinin bir iddiasını `scripts/weapon-check.ts`'e ekle.
