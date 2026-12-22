---
name: add-room-or-puzzle
description: Yeni oda türü (Sunak, Meydan, Şampiyon gibi), yeni bulmaca/zamanlama odası, kat düzeni (layout), kat olayı ya da kat keşfi öğesi eklerken kullan. Oda kategorisi, üretici sözleşmesi, bulmaca düzeni/kuralları, istemci çizimi, botların davranışı ve harita/bulmaca denetimleri.
---

# Yeni oda türü ya da bulmaca ekle

Arka plan: `.claude/rules/world.md`. Değişmeyen sözleşme: dikdörtgen oda ayak izi, koridor ve kapı 5 karo (`CORRIDOR_WIDTH`), her oda başlangıçtan kuru
zeminde ulaşılabilir, boss odası yaprak; canavar/ganimet `GameRoom.spawnPoint` / `safePoint` ile yerleşir. `check:maps` bunları iddia eder.

## A. Yeni oda türü

1. `shared/entities.ts` → `RoomCategory` birliğine kimlik.
2. `shared/rooms.ts` → `ROOM_CATEGORY_INFO` (`{ name, glyph, color, legend }`), varsa `*_MIN_FLOOR` / `*_CHANCE` sabitleri;
   ortada etkileşimli bir şey duruyorsa `shared/interact.ts` (telefon düğmesi) ve `roomHasCenterProp` (karo değil oda özelliği, `featureUsed`).
3. `server/dungeon/DungeonGenerator.ts`: kategoriyi dağıtan yer (Sunak örneği `SHRINE_MIN_FLOOR`/`SHRINE_CHANCE` satırı);
   canavarsız odaysa `room.cleared = true`. Tohumlu modlar (Günlük/Haftalık) üreticinin kendi `rng`'sini kullanır, `Math.random` değil.
4. Kural: yeni `server/<Ad>Director.ts` ya da var olan director (Sunak `blessings`, Meydan dalgası `waveMonsterCount`);
   `GameRoom.ts`'e yalnız etiketli kanca. Merdiveni kilitleyip kilitlemediğini açıkça belirle (bulmaca ve takım odaları kilitlemez); botların ne yapacağını `BotController`'da yaz.
5. İstemci: mini harita işareti `ROOM_CATEGORY_INFO`'dan; merkez çizimi `GameRenderer.ts` (Sunak/mangal: `room.category === 'shrine'` bloğu); bildirim `hud/FloorNotes.tsx`
   (bkz. `add-hud-element`).

## B. Yeni bulmaca / zamanlama

1. `shared/puzzles.ts`: `PuzzleKind` + `PUZZLE_KINDS` + `PUZZLE_INFO` (`{ name, family: 'puzzle'|'timing', rule, limitSec, parSec, minLong, minShort }`),
   kat ağırlığı `PUZZLE_KIND_WEIGHTS_BY_FLOOR` (`[['plates', 3], …]`).
2. Düzen `server/PuzzleLayouts.ts` → `buildPuzzleLayout` içinde `case 'x': built = buildX(l, rng)` — çözülebilirliği kâğıt üstünde
   kanıtla (Taş İtme için `solveBlocks` örneği).
3. Kural `server/PuzzleDirector.ts` → `updateX(run)` (`GameState.puzzles`); sandık kademesi süre/yanlış/vuruşa göre, kaybetmek yalnız
   sandığı mühürler, oda merdiveni kilitlemez.
4. Çizim `renderer/PuzzleFx.ts`, durum çipi `hud/PuzzleStatus.tsx`, ses `cues.ts` (bkz. `add-sound`).
5. Botlar başlatmaz ve bozmaz (`BotController` bulmaca kuralları).

## C. Kat düzeni, olay, keşif öğesi

- Düzen: `shared/layouts.ts` → `LayoutId`, `LAYOUT_INFO`, `LAYOUT_WEIGHTS_BY_FLOOR`; üretimi `DungeonGenerator` aynı sözleşmeyle.
- Sefer olayı: `shared/run-events.ts` + `server/EventDirector.ts` (kendi tohumlu zarı), duyuru `game:run_event`.
- Kat keşfi (gizli kasa, sayfa, kat hedefi): `shared/floors.ts` + `server/FloorDirector.ts`, duyuru `game:floor_note`.

## Doğrula

```bash
npm run check -- maps puzzles floors events modes   # sözleşme, 1000 katta çözülebilirlik, tohum kararlılığı
DM_ROOM=<bulmaca türü> npm run dev                  # her katta bu bulmaca
DM_LAYOUT=<düzen> npm run dev
npx tsx scripts/map-check.ts --dump /tmp/maps       # düzenlerin ASCII dökümü
```
