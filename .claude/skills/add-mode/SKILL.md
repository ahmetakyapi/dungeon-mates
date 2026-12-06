---
name: add-mode
description: Yeni oyun modu eklerken ya da bir modun kat ilerleyişini, sabit zorluğunu, tohumunu, skorunu veya ödülünü değiştirirken kullan (Sefer, Sonsuz Derinlik, Boss Koşusu, Kuşatma, Hız Koşusu, Lanetli Sefer, Günlük, Haftalık, Derin Zindan gibi). GameModeDef, kat fonksiyonları, ModeDirector, sonuç paneli, liderlik ve denetimler.
---

# Yeni oyun modu ekle

Arka plan: `.claude/rules/modes-progression.md`. Kural: kat ilerleyişi yalnız `shared/modes.ts` fonksiyonlarından okunur;
hiçbir yerde "10" ya da mod adı elle yazılmaz.

## 1. Veri (`shared/modes.ts`)

- `GameModeId` birliği + `GAME_MODES` satırı:

```ts
horde: {
  id: 'horde', name: 'Kuşatma', color: '#fb923c',
  description: 'Tek meydan, bitmeyen dalgalar. Taşları topla, çabuk güçlen, dayan.',
  rules: '…',              // mod seçicinin alt satırı; sayılar sabitlerden: `${HORDE_WAVES} dalga`
  // fixedDifficulty: 'hard' — mod zorluğu sabitliyorsa
},
```

- `MODE_ORDER` (seçicideki sıra); oyun sonrası açılıyorsa `POSTGAME_MODES`.
- Kat fonksiyonlarında modun dalı: `firstFloor`, `nextFloor`, `isFinalFloor`, `isBossFloor`, `themeFloorOf`, `endlessHpMult`,
  mod etiketi ve ilerleme (`step/total`) yardımcıları. Mod sabitleri dosyanın başında (`ABYSS_*`, `BOSS_RUSH_*` örnekleri).
- `shared/puzzles.ts` → `PUZZLE_MODE_MULT[mod]` (derleyici ister). Tohumlu harita gerekiyorsa `shared/rng.ts` (`createRng`, `hashSeed`, `dailyKey`) ve `shared/challenges.ts` → `isoWeekKey`.
- Moda özel kural verisi kendi dosyasında (`shared/horde.ts`, `shared/time-rush.ts`, `shared/curses.ts` örnekleri).

## 2. Sunucu

- Oda sahibi seçer: `room:set_mode` (var), `GameState.mode` ile yayılır. Mod kuralları `server/ModeDirector.ts`
  (Kuşatma dalgaları, Hız Koşusu saati, lanetler); `GameRoom.ts`'te yalnız kanca.
- Moda özel durum `GameState.<alan>` (`horde`, `rush`, `curses` örnekleri; tip `shared/entities.ts`), sonuç `RunSummary.modeResult`.
- Liderliğe girecekse `shared/leaderboard.ts` → `BOARDS` ve `rankable`.

## 3. İstemci

- Seçici `src/components/game/ModePicker.tsx` (`GAME_MODES`'tan okur), etiket `ModeTag.tsx`, oyun içi `hud/ModeHud.tsx`,
  sonuç `ModeResultPanel.tsx`; yerel rekor `src/lib/mode-records.ts`. Stiller `src/styles/mode-ui.css`.
- Landing "Modes" bölümü `landing-data.ts` üzerinden `GAME_MODES`'u okur.
- Müzik ve ses durum farkından; ayrı olay gerekmez.

## 4. Doğrula

```bash
npm run check -- modes events puzzles maps leaderboard
npm run check:full
DM_MODE=horde npm run dev        # DM_HORDE_WAVE=15 geç dalgayı dener
```

`scripts/mode-check.ts` mod sayısını iddia eder ("nine modes…"): yeni modda sayıyı güncelle ve modun kat dizisini, final/boss
katlarını, tohum kararlılığını iddia eden satırlar ekle.
