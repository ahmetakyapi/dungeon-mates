---
paths:
  - "scripts/**"
  - "package.json"
---

# Denetim betikleri

Kademeler ve ne zaman koşulacakları kök `CLAUDE.md` → Test Akışı. Bu dosya betik yazarken gereken sözleşme.

## Düzen

- Her `scripts/<ad>-check.ts` sunucusuz çalışır: gerçek sınıfları (`GameRoom`, `Monster`, `Player`,
  `DungeonGenerator`) doğrudan kurar, socket yerine sahte `io` verir.
- Ortak araç `scripts/lib/check.ts`: `section(başlık)`, `check(ad, koşul, ayrıntı?)`, sonda `finish('<ad>')`.
  Satır biçimi `  ok   …` / `  FAIL …`, son satır `PASS <ad> — N denetim` ya da `FAIL <ad> — F/N …`;
  çıkış kodu 0/1. Kendi `check` / `failures` sayacını yazma. `finish` çıktı boşalınca çıkar (boruya yazarken
  `process.exit` satır kesiyordu): son adım olsun; erken bitirmek için `return finish('<ad>')`.
- `lib/check` içe aktarıldığında `Math.random` tohumlanır (`CHECK_SEED`, varsayılan 20261206): her koşu aynı.
  Birbirinden bağımsız olması gereken koşular (benzetim tohumları) `seedRandom(n)` ya da kendi `reseed` yardımcısıyla
  yeniden tohumlar (`bot-check`, `bossfight-sim`, `power-curve`, `crowd-check`, `puzzle-check`, `coop-check`, `frame-check`).
  Modül sayaçları (`resetMonsterIds`, `resetProjectileIds`, `resetZoneIds`, `resetLootIds`, `resetBotScratch`) koşu başında sıfırlanır.
- Ayrıntı (`check`'in üçüncü bağımsız değişkeni) ölçülen değeri yazar ("— 76 sn"); geçen satırda 160 karakterde kırpılır,
  `CHECK_VERBOSE=1` tamamını yazar.

## Yeni denetim

1. Var olan konunun betiğine bir `check(...)` satırı yeterliyse oraya ekle (yeni dosya açma).
2. Yeni konu: `scripts/<ad>-check.ts` (örnek iskelet: `scripts/core-check.ts`), `package.json` → `"check:<ad>"`,
   `scripts/run-checks.ts` → `JOBS` tablosuna bir satır (`tier: 'fast'`; 15 sn'yi aşan benzetimse `'slow'`).
3. İddia ettiğin şeyi yaz: yalnız ekrana basan "denetim" yazma (eski combat/threat/encounter/visual betikleri
   hiç başarısız olmuyordu, `core-check`'e iddia olarak taşındı).
4. Denge bantları (`check:power`, `check:bossfight`) tasarım kararıdır: bandı geçmek için gevşetme, sayıyı düzelt
   (bkz. `balance-change` skill'i). Bant gerçekten değişiyorsa sahibine sor.

## Kod ve belge sağlığı

- `types` `tsc --noEmit`, `noUnusedLocals` açık: kullanılmayan yerel/içe aktarım hata. Sunucu tarafı ayrıca `tsconfig.server.json`.
- `dead` (`npm run check:dead`, knip, ayarı `knip.json`): kullanılmayan dosya, dışa aktarım (kendi dosyasında kullanılan sayılmaz),
  bağımlılık. Dinamik `import()` ile yüklenen ya da betik API'si olan dışa aktarımı `/** @public */` ile işaretle.
- `docs` (`scripts/docs-check.ts`): CLAUDE.md, `.claude/rules`, `.claude/skills`, `docs` içindeki ters tırnaklı her yol repoda var mı
  (kısa biçim olur: `renderer/EntityArt.ts`), her `npm run <ad>` package.json'da mı, CLAUDE.md "Denetimler" satırı `run-checks` işleriyle aynı mı.
  Kaldırılmış dosyadan söz ederken ters tırnak kullanma. Yeni denetim işi eklerken CLAUDE.md satırına da yaz.

## Canlı denetimler

`npm run check:live` kendi sunucusunu `CHECK_PORT` (varsayılan 3417) portunda açar, `smoke.mjs` (tek kişilik 60 sn sefer)
ve `coop-smoke.ts` (üç kişilik oda, kopup dönme) sırayla koşar, sunucuyu kapatır. Açık bir sunucuya karşı:
`DM_SERVER=http://localhost:3001 npm run check:live` ya da tek tek `npm run check:smoke` / `check:coop`.

## Görsel sayfalar ve ölçüm (denetim değil)

- `styles` (`check:styles`, 22 Ara 2026): sonsuz CSS animasyonu yalnız transform/opacity/filter oynatır (`[calm-style]`), stil dosyasında
  kodda geçmeyen sınıf ya da @keyframes kalmaz.
- `npm run tour` (`scripts/screen-tour.mjs`, 22 Ara 2026): her ekranı masaüstü, dik ve yatay telefonda açar, görüntü alır, taşma / kesik yazı /
  küçük dokunma hedefi / konsol hatası ölçer. Açık bir istemci (:3002) ister, oyun sunucusunu sahne başına kendisi açar. Nasıl bakılır: `visual-audit` skill'i.
- `node scripts/hero-sheet.mjs <dizin>`, `MONSTER_SHEET_URL=http://localhost:3002 node scripts/monster-sheet.mjs <dizin>`:
  kahraman/canavar kare sayfaları (gözle bakmak için).
- `npm run build:bench` + `npm run bench`: tarayıcıda kare bütçesi ölçümü (`scripts/perf-results/`). Nereye gittiğini görmek için
  `DM_SOURCEMAPS=1 npm run build:bench` + `npm run bench -- --scenes boss --devices desktop --throttle 1 --profile <dizin>`:
  ölçüm penceresinin CPU profili (`.cpuprofile`, kaynak dosyalara eşlenmiş öz süre listesi), bellek ayırma örneklemesi
  (işlev < çağıran, KB/sn) ve kahraman karesi pişirme sayısı (`bakes=`) yazar.
- `npx tsx scripts/map-check.ts --dump [dizin]`: her kat düzeninin ASCII + .ppm dökümü. Betiklerin diğer
  seçenekleri (`BOT_RUNS`, `FIGHT_FLOORS`, `POWER_VERBOSE`, `PUZZLE_DEBUG`…) dosyanın başındaki yorumda yazar.
