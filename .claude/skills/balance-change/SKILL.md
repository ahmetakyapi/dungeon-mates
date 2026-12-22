---
name: balance-change
description: Oyun dengesi değiştirirken kullan — "çok kolay/zor", "boss çok uzun sürüyor", "X sınıfı zayıf", "tılsım fazla güçlü", can/hasar/süre/olasılık sayısı, kat ya da takım eğrisi, zorluk kademesi. Sayıların nerede olduğu, check:power ve check:bossfight bantlarının anlamı, ölçüm ve ayar döngüsü.
---

# Denge değişikliği

Kural: sayı yalnız `shared/`'daki tablolarda değişir (bileşende ya da YZ'de sayı yok); her değişiklikten sonra `npm run check:full`.
Bantlar tasarım kararıdır — geçmeyen bandı gevşetme, sayıyı ayarla; bandın kendisi değişecekse sahibine sor.

## Sayılar nerede

| Konu | Tablo |
|---|---|
| Canavar istatistiği, davranış | `shared/monsters.ts` → `MONSTER_STATS`, `MONSTER_BEHAVIOR`; saldırı `shared/combat.ts` → `ATTACK_PROFILES` |
| Kat eğrisi, tek kişi, takım ölçeği, oda nüfusu | `shared/constants.ts` → `MOB_FLOOR_CURVE`, `BOSS_FLOOR_HP/ATTACK`, `SOLO_*`, `PARTY_SCALE`, `PARTY_SIZE_WEIGHT`, `BOSS_PARTY_HP_WEIGHT`, `PARTY_SCALE_BY_FLOOR`, `CROWD_BY_PLAYERS`, `MAX_MONSTERS_PER_ROOM` |
| Zorluk kademeleri | `shared/difficulty.ts` (`heavyHitMult`, `chipHitMult`, `telegraphMult`, `bossExtra`…) |
| Boss | `shared/bosses.ts` → `BOSS_TUNING`, `BOSS_POISE`, `BOSS_PHASES`, öfke sayacı |
| Sınıf, yetenek | `shared/classes.ts` (pasifler `PASSIVE_TUNING`; Şifacı'nın tek kişi hasarı `healer.soloDamageMult`), `shared/talents.ts`; hamle zinciri `shared/moves.ts` |
| Silah | `shared/weapons.ts` → `WEAPONS`, `WEAPON_TUNING`, `SPLASH_CROWD` |
| Tılsım, set, Uyum | `shared/relics.ts` → `RELICS`, `SET_BONUSES`, `RESONANCE_*`, `BUILD_TUNING`, `RELIC_TUNING` |
| Takım (düşme, kaldırma, ruh) | `shared/coop.ts` → `DOWN_TUNING`, `REVIVE_TUNING`, `GHOST_TUNING` |
| Bot | `shared/bots.ts` → `BOT_TUNING` |

## İki ölçüm

**`check:power`** (`scripts/power-curve.ts`, hızlı model): 1-4 oyuncu × 4 zorluk güç eğrisi. Bağladıkları:

- Boss süreleri (4 kişi): ara boss 54-110 sn, Bekçi 40-110, final 120-180 ve en uzun ara boss'un ≥1.3 katı; kaçmayan takım boss'ta
  canının ≥ yarısını kaybeder; tek vuruşta ölüm yok.
- Beceri: tek kişi Normal oda kaybı 1-3. katta %4-12 (tek kişi sıradan canavar saldırısı kat başına `SOLO_MOB_ATTACK_BY_FLOOR`), 8-10. katta %15-25; kaçan oyuncu ≤0.6× hasar alır; 2. kat sıçraması yok.
- Sınıf gücü ortalamanın 0.85-1.15'i (şifa desteği dahil); odaklı (Uyum planlı) build plansızın ≥1.25×'i, her sınıf ≥1.15×.
- Pürüzsüz eğri: oda kaybı kat kat düşmez (≤%15), uçurum ≤1.6×, 10. kat 1. kattan belirgin sert, 4 kişi tek kişinin ±%35'i, TTK kat arası ≤1.6×.
- `POWER_VERBOSE=1` sınıf ayrıntısını ve odak dökümünü yazar.
- Örneklem büyük (64 kat tohumu `PF_SEEDS`, 12 yürüyüş `PF_WALKS`, XP/teklif yayılımı): bir ayarı en az üç tabanda dene
  (`PF_SEED_BASE=1000`, `3000`, `5000`). Tek tabanda geçen ama başkasında düşen ayar gürültüye oturmuştur.

**`check:bossfight`** (`scripts/bossfight-sim.ts`, gerçek `GameRoom`; takım kat seviyesi ve tılsımlarıyla boss/Bekçi odasına konur,
herkes bir `BotController`'la oynar). Bağlayıcı: 4 kişi Normal ara boss + Bekçi 60-110 sn, final 120-180 sn; 4 kişinin süresi 1-2
kişinin ±%35'i; 2. kat Bekçi'si koşuların çoğunda takımı silmez; takım baskısı: 4 kişi hikâye boss'unda (3. kattan) ortalama
can kaybı ≥ %30 (`FIGHT_PRESSURE_FLOORS`), 3. kattan her 4 kişilik dövüşte ≤ %100 (final ≤ %150). Tek kişi taraması (bot yok, 2-10. kat × 32 koşu): silinme kat
başına ≤ 1/8 (≤ 4/32; bir katı birkaç `FIGHT_SEED` ile dene, ör. 20261206, 7, 11), süre 40-110 sn (final 90-180); tek kişi ortalama can kaybı 8-10. katta 2-4. katın ≥ 1,1 katı (`[solo-rise]`); yerinde duran tek kişi 2-5. katta koşuların ≥ %35'inde, 6-10. katta ≥ %65'inde silinir (16 koşu / kat)
ve ≥ 2,5× can kaybeder; boss'a sarılan savaşçı (4 kişi, 6/8/10. kat) ilk 60 sn'de canının ≥ %75'i kadar hasar alır
(Yakın Nabız, `BOSS_TUNING.hug*`). Takım baskısını boss darbesiyle değil yoğunlukla ayarla (`BOSS_HASTE_BY_PARTY`, boss başına `BOSS_PARTY_PACE`,
`BOSS_ROOM_BODIES_BY_PARTY`, `partyExtra`); boss canını kat değiştiricileri en çok ×`BOSS_MODIFIER_HP_CAP` büyütür. Tek kişilik
boss davranışı `SOLO_BOSS_TUNING` (`shared/bosses.ts`). Seçenekler: `FIGHT_FLOORS=2,3`, `FIGHT_PARTIES=1,4`, `FIGHT_RUNS=8`,
`FIGHT_SOLO_RUNS`, `FIGHT_SOLO_FLOORS`, `FIGHT_STILL_RUNS`, `FIGHT_PRESSURE_FLOORS`, `FIGHT_HUG_RUNS`, `FIGHT_HUG_FLOORS`,
`FIGHT_LEVEL` / `FIGHT_RELICS` (az seviyeli takımı denemek için), `FIGHT_VERBOSE=1`, `FIGHT_SEED=n`.

**`check:bots`** "Balance" bölümü (1 insan + 3 bot, 1-3. kat): 4 kişilik takımın 1-2. kat sıradan odalarındaki en derin can
düşüşü (üyelerin ortalaması, koşuların medyanı) %20-65 — ayarı `PARTY_EARLY_ATTACK` (`shared/constants.ts`; yalnız 4 kişi, 1-3. kat). Ölçen insan kaçmaz, odaya ilk girer.

Power modeli bossfight'a kalibredir: boss sayısını değiştirince ikisini de koş; ayrışırlarsa gerçek dövüş (bossfight) haklıdır.

## Döngü

1. Şikâyeti ölçülebilir hâle getir ("4 kişi 5. kat boss'u 140 sn" → bant 60-110).
2. İlgili ölçümü yalnız o kapsamla koş: `FIGHT_FLOORS=5 FIGHT_VERBOSE=1 npm run check:bossfight`, `POWER_VERBOSE=1 npm run check:power`.
3. Tek tabloda küçük adım (%5-15) değiştir; birden çok bandı aynı anda oynatan sayıya (`PARTY_SCALE`, `MOB_FLOOR_CURVE`) dikkat.
4. `npm run check:full` — bütün bantlar, botlar (`check:bots` denge koşuları) yeşil olmalı.
5. Hissi tarayıcıda dene: `DM_START_FLOOR=5 DM_LEVEL=7 npm run dev`, gerekiyorsa `DM_RELICS=…`.
6. Commit mesajı `balance: …`; neyin neden değiştiğini ve önce/sonra ölçümünü yaz.

Benzetimler tohumludur (`CHECK_SEED`, `BOT_SEED`, `FIGHT_SEED`): aynı kod aynı sonucu verir; sonuç bir tohuma çok duyarlıysa farklı
tohumla bir kez daha koş. Takım baskısı bandı (4 kişi, ≤ %100 can kaybı) kat başına 8 koşunun ortalamasıdır ve koşular arası yayılım
büyüktür (aynı katta %74-190): ortalamayı birkaç `FIGHT_SEED`'de ~%85'in altına indir, tek tohumda %99'la geçmek yayında kırılır
(`FIGHT_FLOORS=5 FIGHT_PARTIES=4 FIGHT_SOLO_RUNS=0 FIGHT_STILL_RUNS=0 FIGHT_HUG_RUNS=0` tek katı ~40 sn'de ölçer).
