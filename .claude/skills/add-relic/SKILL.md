---
name: add-relic
description: Yeni tılsım (sefer içi build kartı), set bonusu, Sınıf Uyumu ya da silah evrimi eklerken veya bir tılsımın etkisini değiştirirken kullan. RelicDef biçimi, etiket/nadirlik, etki blokları (stats/pct/procs), sunucu yorumu, evrim tablosu ve güç denetimleri.
---

# Yeni tılsım / set / evrim ekle

Arka plan: `.claude/rules/build-relics.md`. Oyuncuya her yerde **Tılsım** (kodda `relic`); "Kalıntı" meta katmandır, karıştırma.

## Tılsım (`shared/relics.ts`)

1. `RelicId` birliğine kimlik ekle (Türkçe, ASCII snake_case: `kor_tasi`).
2. `RELICS` tablosuna `RelicDef`:

```ts
kor_tasi: {
  id: 'kor_tasi', name: 'Kor Taşı', rarity: 'common', tags: ['fire'], icon: 'flame',
  effect: (r) => ({ procs: { burnOnHit: R(0.08, r) } }),
  describe: (r) => `Vuruşların ${pct(R(0.08, r))} ihtimalle düşmanı tutuşturur`,
},
```

   - `rarity`: `common | rare | epic | legendary`; `tags` dokuz etiketten 1-2 (`fire ice poison crit summon shield speed mana coop`);
     `icon` bir `PixelIcon` adı (`src/components/game/ui/PixelIcon.tsx`); takımda anlamlıysa `partyOnly: true`.
   - `effect(rank)` üç bloktan döner: `stats` (düz ustalık etkileri), `pct` (`BuildPct`: attack, maxHp, damageTaken…),
     `procs` (`BuildProcs`: burnOnHit, executePct, wisps…). Derece ölçeği `R(base, rank)` (`RANK_SCALE` 1 / 1.6 / 2.2).
   - `describe(rank)` aynı sayıları `pct()` ile yazar — metin ve etki aynı `R(...)` çağrısını kullanır, ayrı sayı yazma.
3. Var olan bir `procs` alanı yetmiyorsa: `BuildProcs` tipine alan + `emptyProcs()` varsayılanı + `server/RelicEffects.ts`'te
   yorumu (GameRoom'da yalnız kanca; yeni kanca gerekiyorsa etiketli tek satır). Botlar `botPickCard` ile seçer — yeni etiket
   ağırlığı gerekmez, `offerAffinity` etiketlerden çalışır.
4. İstemci kendiliğinden gösterir (`BuildPick`, `BuildSheet`, Kodeks); ruh/hale gibi görünüm gerekiyorsa `renderer/RelicFx.ts`.

## Set bonusu ve Sınıf Uyumu

- `SET_BONUSES[tag]` iki satırdır (`need: 2` ve `need: 3`); üçten fazlasında sayısal kısım `SET_DEPTH_PER_EXTRA` ile tekrar verilir
  (kalkan hariç). Yeni etiket eklemek büyük iştir: `RelicTag`, `RELIC_TAGS`, `RELIC_TAG_INFO`, `SET_BONUSES`, `CLASS_RESONANCE`.
- `CLASS_RESONANCE[sınıf]`: etiket çifti/üçlüsü; her biri `RESONANCE_TAG_NEED` (3) tılsıma ulaşınca açılır.

## Silah evrimi

`EvolutionId` + `EVOLUTIONS` satırı: `{ id, name, weaponId, relicId, color, damagePct, description }`
(ör. `kan_hasadi`: `warrior_axe` + `kan_kadehi`). Etkinin kendisi `server/RelicEffects.ts` / `WeaponEffects.ts`'te
evrim kimliğine bakar; hale rengi `color`. Her evrim için `check:power` "açılır ve %70'i aşmaz" satırı yazar.

## Doğrula

```bash
npm run check -- types coopsys        # derleme + takım tılsımları (yoldaş etiketi)
npm run check:power                   # 30-45 tılsım, adlar tekil, tek tılsım sınırı, odaklı build ≥1.25×, evrim ≤%70
DM_RELICS=kor_tasi:3 npm run dev      # tarayıcıda dene (DM_BUILD_OFFER=treasure ile başta teklif)
```

Tılsım sayısı 30-45 bandının dışına çıkıyorsa `check:power` kırılır: bu tasarım sınırıdır, sahibine sor.
