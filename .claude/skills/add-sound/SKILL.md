---
name: add-sound
description: Yeni ses efekti, oynanış ses ipucu (canavar hamlesi, tehlike, boss anı) ya da müzik teması/stinger eklerken veya ses dengesini değiştirirken kullan. Sentez (sample yok), SoundManager.begin sözleşmesi, CueWatcher durum farkı, aynı ses sınırı, müzik veri biçimi ve check:audio.
---

# Ses ya da müzik ekle

Arka plan: `.claude/rules/audio.md`. Her şey Web Audio sentezi; sample dosyası eklenmez. Ses için socket olayı açılmaz:
istemci durum farkından tetikler.

## Ses efekti

1. `src/game/audio/SoundManager.ts`'e metot. Her ses `begin(id, cooldownMs, { x, y, variation })` ile açılır (bekleme, aynı ses
   sınırı, müzik bastırma, konuma göre pan/uzaklık, ses bütçesi); `null` dönerse çalma. Örnek:

```ts
/** Mezar Kurdu atılışı: kısa hırıltı + hava yarılması. */
playHoundLeap(x?: number, y?: number): void {
  const v = this.begin('houndLeap', 90, { x, y, variation: 0.1 });
  if (!v) return;
  const { k, out, t, p } = v;
  const bp = k.ctx.createBiquadFilter();
  bp.type = 'bandpass'; bp.frequency.value = 520; bp.Q.value = 2.5;
  bp.connect(out);
  tone(k, bp, t, 'sawtooth', 150 * p, 85 * p, 0.16, 0.12);
  this.done(v, noise(k, out, t + 0.03, 0.16, 0.1, 'bandpass', 900, 1.2, 2600));
}
```

   Yapı taşları `engine/sfx.ts` (`tone`, `noise`, `noiseSwell`, `fm`, `transient`) ve `engine/kit.ts` (`playInstrument` enstrümanları); her ses 0'dan açılır ve kapanır (tık yok).
   Sürüde yığılabilecek seste `MAX_SAME[id]` (varsayılan 3).
2. Tetikleyici:
   - Oynanış ipucu (canavar/boss/tehlike/küre/kaldırma): `src/game/audio/cues.ts` → `CueId` birliği + `CUE_IDS` + `CueWatcher` içinde
     durum farkı satırı (`if (m.type === 'grave_hound') this.push('houndLeap', x, y)`), sonra `SoundManager`'daki
     `switch (c.id)` içinde `case 'houndLeap': this.playHoundLeap(x, y); break;`.
   - Oyuncu eylemi / genel durum: `SoundManager.syncWithState` (takım: `syncCoop`); oyun sayfası her durumda çağırır.
   - Arayüz tıklaması: bileşenden `useSound`.
3. Konumlu seste dünya koordinatını ver (ekran dışı kısılır). Sıcak yolda bellek ayırma yok (`CueWatcher` sabit havuzlu).

## Müzik teması

- Veri `music/themes.ts`: ton, tempo, akor dizisi, form, motifler, bas/arpej/davul desenleri. Perde teması `themeFloorOf`'a,
  boss teması `bossThemeFor`'a bağlanır (`boss_wild`, `boss_flame`, `boss_iron`, `boss_final`).
- `music/director.ts` (saf) durumdan tema/yoğunluk seçer; `engine/MusicEngine.ts` planlar ve çapraz geçirir.
- Stinger (zafer, yenilgi, boss düştü) aynı dosyada.

## Doğrula

```bash
npm run check:audio      # teori, sıralayıcı, yönetmen, ipucu tetikleri, aynı ses sınırı, kısılma
npm run dev              # tarayıcıda gerçekten dinle (sekme açıkken; gizli sekmede ses yok)
```

Yeni ipucunun tetiklendiğini `scripts/audio-check.ts`'teki `CueWatcher` bölümüne bir `check(...)` ile ekle.
