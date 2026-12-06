---
name: add-boss
description: Yeni bir hikâye boss'u ya da Bekçi (ara boss) eklerken, bir boss'a faz/imza hamlesi eklerken kullan. Faz eşikleri, faz adları ve repliği, faz yardımcıları, imza hamleleri, denge çubuğu/açık penceresi, kat eşlemesi, Boss Koşusu/Sonsuz havuzu, anlatı (lore.ts), müzik ailesi, giriş ekranı, görsel ve gerçek dövüş süresi bantları.
---

# Yeni boss / Bekçi ekle

Arka plan: `.claude/rules/bosses.md` (fazlar, durana ceza, kapı eşiği, açık pencereleri). Örnek: **Morvena**
(`boss_hag`, 4. kat Bekçisi) — her tabloda onun satırını kopyala. Hikâye boss'u örneği `boss_forge_guardian` (3. kat).

## 1. Canavar olarak tanımla (add-monster'ın veri kısmı)

`MonsterType` (`'boss_<ad>'`, ön ek zorunlu — `isBossMonster` buna bakar), `MONSTER_STATS`
(`boss_hag: { hp: 2600, attack: 34, defense: 8, speed: 1.5, xp: 90, color: '#a855f7', size: 1.5 }`),
`ATTACK_PROFILES` (`shared/combat.ts`), `MONSTER_ROLE`, `monster-names.ts` (`{ name: 'Morvena', emoji: '🧙' }`),
`EntityArt.ts` → `motionFamily` (`FAM_CASTER`), görsel `public/art/tokens/mon_boss_<ad>.webp` + `CREDITS.md`.
Boss'lar `MONSTER_POOL_BY_FLOOR`'a ve `MONSTER_FAMILIES`'e girmez.

## 2. Boss tabloları (`shared/bosses.ts`)

| Tablo | Örnek |
|---|---|
| `BOSS_PHASES` (can eşikleri; son dilim Çaresizlik) | `boss_hag: [0.66, 0.33, 0.12]` |
| `BOSS_PHASE_ADDS` (faz geçişi yardımcıları) | `boss_hag: { type: 'dark_nun', count: 1 }` |
| `BOSS_PHASE_NAMES` (faz kartı, indeks = faz) | `boss_hag: ['Kazan Lekesi', 'Üçlü Lanet', 'Kukla Pazarı', 'Kazan Taşıyor']` |
| `BASE_PHASE_LINES` (faz geçiş repliği) | `boss_hag: { 1: 'Kıpırdamayanın falına ben bakarım.', 2: 'Kuklalarım, pazar açıldı!' }` |
| `BOSS_MINION` (dövüş boyunca çağırdığı) | `boss_hag: 'wraith'` |
| `BOSS_TUNING` (bu boss'un imza hamlelerinin saat/yarıçap/çarpanı, kısa adla blok) | `hag: { … }`, `forge: { sparkCooldown: 130, … }` |
| Kat eşlemesi | hikâye: `STORY_BOSS_BY_FLOOR`; Bekçi: `MINI_BOSS_BY_FLOOR` + `MINI_BOSSES` |
| Mod havuzları | `BOSS_RUSH_POOL` (kat → aday listesi), `ENDLESS_BOSS_POOL` |

Hikâye boss katı `shared/modes.ts` → `STORY_BOSS_FLOORS` ile uyumlu olmalı (kat ilerleyişi oradan okunur).

## 3. Sunucu

- Temel davranış `server/entities/BossAI.ts` (+ ortak mekanikler `BossMechanics.ts`); `Monster.ts` → `switch` içinde `case 'boss_<ad>'`.
- Faz başına imza hamlesi `server/entities/BossSignatures.ts` (`case 'boss_hag': { … }`): halka, süpürme şeridi, damga, bağlı yardımcı.
  Hepsi telegraflı (kurulur → vurur) ve `dangerRequests` üzerinden; sayılar `BOSS_TUNING`'de.
- Açık penceresi kendiliğinden gelir: büyük hamle bitince `BossPoise` Yorgunluk açar — yeni büyük hamle bittiğinde aynı kancayı
  çağırdığından emin ol (bkz. `Monster.ts`'teki üç `[boss-poise]` kancası).
- Takım/zorluk fazlalığı `BossMechanics.bossExtra`; boss canı/saldırısı kat ve takım eğrisinden (`BOSS_FLOOR_HP`,
  `PARTY_SCALE.bossHp`) — elle çarpan yazma.

## 4. Anlatı ve sunum

- `shared/lore.ts`: hikâye boss'u `BOSS_LORE`, Bekçi `MINI_BOSS_LORE` (`{ name, title, floor, intro: [...], fall, note }`) ve
  `BOSS_LAST_STAND_LINES` (Çaresizlik repliği). Ton: `story-text` skill'i. Giriş ekranı (`BossIntro.tsx`), faz kartı
  (`hud/BossPhaseCard.tsx`), Kodeks ve landing galerisi bunları okur — bileşene metin yazma.
- Müzik ailesi `src/game/audio/music/themes.ts` → `bossThemeFor` (`boss_wild`, `boss_flame`, `boss_iron`, `boss_final`);
  yeni aile gerekiyorsa `add-sound` → müzik teması.
- Boss büyük katmanda kendiliğinden çizilir (`monsterArtHeight`, siluet halkası); ek işaret gerekiyorsa `ContentFx.drawMonsterMarks`.

## 5. Doğrula ve ayarla

```bash
npm run check -- boss enemies content
npm run check:full                       # power (süre modeli) + bossfight (gerçek GameRoom dövüşü)
FIGHT_FLOORS=4 FIGHT_VERBOSE=1 npm run check:bossfight   # yalnız bu kat, koşu koşu
DM_SPAWN=boss_hag@0.4 DM_GOD=1 npm run dev               # tarayıcıda faz geçişini gör
```

Bantlar (4 kişi Normal): ara boss + Bekçi 60-110 sn, final 120-180 sn; 4 kişinin süresi 1-2 kişinin ±%35'i; 2. kat Bekçi'si takımı
silmez; 3. kattan 4 kişi ortalama canının %30-100'ünü kaybeder (final ≤ %150; boss başına `BOSS_PARTY_PACE`);
hücum ya da atılma telegraflı olur (şerit, `beginChargeWindup`); yerinde duran tek kişi 6-10. katta ≥ %65 silinir (yeni boss
`FIGHT_PRESSURE_FLOORS` ve durana ceza bandına da girer). Geçmiyorsa `balance-change` skill'i. Yeni imza hamlesinin bir iddiasını `scripts/boss-check.ts`'e ekle
(telegraflı mı, fazında mı açılıyor, kaçana değmiyor mu).
