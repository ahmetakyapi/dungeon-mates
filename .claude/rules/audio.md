---
paths:
  - "src/game/audio/**"
  - "src/hooks/useSound.ts"
  - "scripts/audio-check.ts"
---

# Ses ve müzik

Yeni ses ya da müzik ekleme adımları: `add-sound` skill'i.

**Ses ve müzik** (`src/game/audio/`, sample yok, hepsi sentez): müzik veriden besteleniyor —
`music/themes.ts` (ton, tempo, akor dizisi, form, motifler, bas/arpej/davul desenleri),
`music/sequencer.ts` (saf: bar bar nota), `music/director.ts` (saf: durumdan tema, yoğunluk, boss
fazı, düşük can; saldırı telegrafı sezici). Temalar: Kamp Ateşi (lobi), Tüccarın Çadırı (dükkân),
perde başına bir tema (`themeFloorOf`; kat başına ton/tempo varyantı), boss ailesi başına bir tema
(`bossThemeFor`) ve Karanmir'in dört fazlı finali; zafer/yenilgi/boss düştü stinger'ları.
`engine/MusicEngine.ts` ses saatine ileriye planlar, katmanlar yoğunlukla açılır, temalar vuruşta
çapraz geçer; `engine/mixer.ts` glue kompresör + limiter + üretilmiş impulse ile reverb;
`engine/kit.ts` enstrümanlar ve davullar (her ses 0'dan açılır, -80 dB'ye kapanır — tık yok).

SFX `SoundManager.begin()`'den geçer: bekleme, müziği bastırma (`DUCK_DEPTH`), dünya konumuna göre
pan/uzaklık, sabit ses bütçesi. Oyun sayfası her durumda `sound.syncWithState(phase, state, id)`
çağırır; ses için ayrı socket olayı yok. Oynanış ipuçları `audio/cues.ts` (`CueWatcher`, saf: durum farkından
canavar işaretleri, tehlike inişleri, güç küreleri, boss yorgunluğu/kırılması/faz kartı, kanama kalbi, ruh,
kaldırma); aynı sesten en çok `MAX_SAME` ses çalar (sürü yığılmaz). Liderlik sırası `playRankSting`.
Takım sesleri `SoundManager.syncCoop`. Değişiklikten sonra `npm run check:audio`.

**Seslendirme** (`audio/narrator.ts`, 7 Ara 2026): tarayıcının konuşma sentezi (Web Speech), yalnız Türkçe (tr-TR) ses varsa —
yoksa altyazı tek başına kalır (Türkçeyi İngilizce sesle okutmak anlatıyı bozar). Sesler `VOICES` (anlatıcı, kral, boss: hız/perde); ara sahne karakterleri `ACTOR_VOICES` ile `speakAs(metin, karakter, bitince)`
(her satır öncekini keser; cihazda birden çok Türkçe ses varsa ad listesiyle kalın/ince ses seçilir, yoksa ortak ses perde ve hızla ayrışır).
`speak(metin, tür, kes, bitince)` konuşmayacaksa `false` döner; `speakScene` tırnak içini boss/kral sesiyle, gerisini anlatıcıyla
okur. Kim konuşur: önsöz ve sonsöz filmleri (her karakter kendi sesiyle), perde kartı (`ActCard`: perde adı + sorusu), boss girişi (tam ekranda bütün satırlar, atlanınca
susar; co-op bandında yalnız söz) ve düşüş kartı. Ana ses/sessiz `SoundManager.applyVolumes` → `setNarratorLevel`; ayar
duraklatma menüsü → Ses → "Seslendirme" (`dungeon-mates-narration-v1`).
