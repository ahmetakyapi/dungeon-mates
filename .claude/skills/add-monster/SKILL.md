---
name: add-monster
description: Oyuna yeni bir sıradan canavar türü eklerken kullan ("yeni düşman", "X gibi saldıran bir yaratık", "3. perdeye bir canavar"). İstatistik, saldırı profili, davranış/YZ, kat havuzu, rol, aile, ad, boyama görsel, hareket ailesi ve ses ipucu için tam dosya listesi ve denetimler. Boss ya da Bekçi için add-boss.
---

# Yeni canavar ekle

Arka plan: `.claude/rules/monsters.md`. Örnek tür: **Mezar Kurdu** (`grave_hound`) — her adımda onun satırını kopyalayıp değiştir.

## 1. Veri (`shared/`)

| Dosya | Ne eklenir | Örnek |
|---|---|---|
| `shared/monsters.ts` → `MonsterType` | tür kimliği (snake_case, İngilizce) | `\| 'grave_hound'` |
| `shared/monsters.ts` → `MONSTER_STATS` | `{ hp, attack, defense, speed, xp, color, size }` | `grave_hound: { hp: 42, attack: 13, defense: 2, speed: 2.6, xp: 8, color: '#cbd5e1', size: 0.75 }` |
| `shared/combat.ts` → `ATTACK_PROFILES` | temel saldırı: bir şablonun (`SWIFT`, `STANDARD`, `HEAVY`, `CASTER`) üstüne `windupTicks`, `cooldownTicks`, `range`, `poise` | `grave_hound: { ...SWIFT, windupTicks: t(0.3), cooldownTicks: t(0.8), poise: 8 }` |
| `shared/monsters.ts` → `MONSTER_BEHAVIOR` | özel hamlenin bütün sayıları (bekleme, hazırlık, menzil, çarpan) — YZ'de sayı yok | `grave_hound: { leapCooldownTicks: 90, leapWindupTicks: 14, … }` |
| `shared/monsters.ts` → `MONSTER_ROLE` | `'front' \| 'ranged' \| 'support' \| 'swarm'` (`composePack` buna göre karar) | `grave_hound: 'swarm'` |
| `shared/monsters.ts` → `MONSTER_POOL_BY_FLOOR` | hangi katlarda, hangi ağırlıkla | `{ type: 'grave_hound', weight: 1 }` (kat 2, 3…) |
| `shared/monsters.ts` → `MONSTER_FAMILIES` | tam bir aileye (mücadeleler sayar; `check:challenges` denetler) | `beast.members` |
| `shared/monster-names.ts` | Türkçe ad + emoji | `grave_hound: { name: 'Mezar Kurdu', emoji: '🐺' }` |
| isteğe bağlı | `MONSTER_GROUP_SIZE` (sürü), `NEVER_ELITE` (destek/sürü), `MONSTER_FLEE_HP` (korkak), `SUMMON_ONLY_MONSTERS` (yalnız çağrılır) | `grave_hound: [2, 2]` |

## 2. Sunucu YZ

- Özel hamle `server/entities/EnemyAI.ts`'te `updateX(m, nearest, players, tiles)` (üçüncü paket örnekleri dosyanın başındaki tabloda),
  eski desenler `ContentAI.ts`'te. Sayıları `MONSTER_BEHAVIOR.x`'ten okur.
- `server/entities/Monster.ts`: `switch (this.monsterType)` içinde `case 'x': return updateX(...)`; büyü/kanal kullanıyorsa `CAST_DRIVEN`'e ekle.
- YZ alan/çağrı/şifa/çekme **istek** bırakır (`dangerRequests`, `summonRequests`, `allyHeals`, `hookPulls`, `manaDrains`);
  uygulayan `server/ContentDirector.ts`. Zemin tehlikesi şekli `shared/dangers.ts` (`dangerContains`) — istemci aynı şekli çizer.
- Telegraf zorunlu: kaçılabilir olmalı (hazırlıkta çıkan oyuncu vurulmaz). Süreğen hasar `takeDamage(..., 'dot')`.
- Sıcak döngüde bellek ayırma yok (dizi/nesne oluşturma, `map`/`filter`).

## 3. İstemci

- Görsel: `public/art/tokens/mon_<tür>.webp` (kare, şeffaf, açık lisanslı), künye satırı `public/art/CREDITS.md`'ye;
  beyaz çıkartma kenarı varsa `python3 scripts/defringe-tokens.py`. Görsel yoksa `ContentFx.drawFallbackMonster` gövdesi çizilir.
- Hareket ailesi `src/game/renderer/EntityArt.ts` → `motionFamily` tablosu (`FAM_QUAD`, `FAM_BIPED`, `FAM_CASTER`, `FAM_HEAVY`…);
  ölüm biçimi `deathStyle` aileden gelir.
- Özel işaret/şerit gerekirse `src/game/renderer/ContentFx.ts` (durum farkından; yeni socket olayı yok).
- Ses ipucu: `src/game/audio/cues.ts` → `CueId` + `CUE_IDS` + durum farkı satırı
  (`if (m.type === 'grave_hound') this.push('houndLeap', x, y)`), çalan metot `SoundManager.playX` (bkz. `add-sound`).
- Landing Bestiary ve Kodeks adları `shared/`'dan okur; elle bir şey eklenmez.

## 4. Doğrula

```bash
npm run check -- content enemies crowd challenges   # katalog eksiksiz mi, YZ, oda nüfusu, aile
npm run check:full                                  # dengeye dokunduğu için (power, bossfight, bots)
DM_SPAWN=grave_hound npm run dev                    # tarayıcıda başlangıç odasında gör
```

`check:content` her türün bütün tablolarda olduğunu iddia eder; yeni davranışın bir iddiasını `scripts/enemy-check.ts`'e ekle
(ör. "atılış şeridi telegraflanır, şeritten çıkan vurulmaz").
