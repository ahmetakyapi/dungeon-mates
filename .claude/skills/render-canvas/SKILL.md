---
name: render-canvas
description: src/game/renderer/ altında çizim kodu yazarken ya da değiştirirken kullan — yeni efekt, canavar/kahraman görünümü, telegraf, dünya yazısı, kamera, kare süresi sorunu, "takılıyor/kasıyor". Bellek ayırmama kuralı, sabit havuzlar, pişirme önbellekleri, durum farkından efekt, kalite kademeleri ve ölçüm.
---

# Tuval çizimi

Ayrıntılı harita (kamera, boss katmanı, telegraf kalabalığı, pozlar, dünya yazısı): `.claude/rules/rendering.md`.
İstemci yalnız çizer; dövüş sonucu, hasar, isabet istemcide hesaplanmaz.

## Kesin kurallar

- **Karede bellek ayırma yok**: `new`, nesne/dizi literal, spread, `map`/`filter`/`forEach` kapanışı, şablon dize birleştirme
  sıcak yolda yasak. Geçici değerler modül düzeyi kazıma nesnelerinde (`const tmp = { x: 0, y: 0 }`), döngüler `for (let i…)`.
- **Sabit havuzlar**: parçacık `ParticleSystem.ts` (`MAX_PARTICLES` + free list), efektler `CombatFx.ts`, ipucu sesleri
  `audio/cues.ts`. Havuz dolarsa en eskiyi yeniden kullan; havuzu büyütme ya da diziye `push` etme.
- **Tek rAF**: döngü `hooks/useGameLoop.ts`; ikinci `requestAnimationFrame` açma. Landing tuvalleri ayrı ve `Near` ile kurulur.
- **Context önbellekte**: `getContext('2d')` bir kez; durum (`globalAlpha`, `filter`, dönüşüm) çizimden sonra geri alınır.
- **Pahalı şey pişer**: kahraman pozları `HeroSprites.ts` (anahtar: sınıf · görünüm · poz · faz · iz kovası; yoğunluk
  `camera.densityZoom`, dinamik yakınlık yeniden pişirmez), canavar resimleri `EntityArt.ts` (dış çizgi, kenar ışığı, `bodyMips`),
  zemin `GroundCache.ts`, ışık `Lighting.ts`, rozet `CombatFx.badge`. `ctx.filter`, `shadowBlur`, büyük `drawImage` küçültmesi
  karede değil pişirmede.
- **Efekt durum farkından**: yeni socket olayı açma. Önceki ve şimdiki `GameState` karşılaştırılır (hasar `seq` ile — dizi kırpılır,
  indeks kullanılmaz); varlık başına tepki saati `EntityReact`.
- **Azaltılmış hareket**: `reducedMotion` ya da sistem tercihi sarsıntıyı, itmeyi, flaşı kapatır — yeni efekt de uyar.
- **Okunurluk önce**: yerel oyuncunun efekti büyük, başkalarınınki `CombatFx.setDim` ile soluk; telegraf ve tehlike kenarları
  efektlerin üstüne yeniden çizilir; yerel kahraman en son.

## Yeni efekt örneği (gerçek kod: `CombatFx.ring`)

Havuz yapı dizileri (struct of arrays) olarak kurucuda bir kez ayrılır: `private readonly rX = new Float32Array(RINGS)`…

```ts
ring(x: number, y: number, r0: number, r1: number, life: number, color: string, width = 1, flat = 1): void {
  const i = this.rNext;
  this.rNext = (i + 1) % RINGS;            // dolunca en eskiyi ez
  this.rX[i] = x; this.rY[i] = y; this.rR0[i] = r0; this.rR1[i] = r1;
  this.rLife[i] = life; this.rMax[i] = life; this.rW[i] = width; this.rFlat[i] = flat;
  this.rColor[i] = color;
  this.rDim[i] = this.dim;                 // başkalarının efekti soluk (setDim)
  this.live = 1;
}
```

`update(dt)` ömrü düşürür, `render` `for (let i = 0; i < RINGS; i++)` ile ömrü kalanı çizer. Çağıran GameRenderer'daki durum
farkı, olay başına bir kez. Yeni efekt türü aynı kalıpla: sabit `N`, tip dizileri, `next` imleci, `clear()`'a ekle.

## Kalite ve ölçüm

- `renderer/Quality.ts` iki kötü pencerede bir kademe iner, histerezisle döner; yeni pahalı katman kademeye bağlanır
  (düşük kademede atlanır ya da seyrekleşir).
- Ölçüm: `npm run build:bench` + `npm run bench` (`?perf=1` → `window.__dmPerf` bölüm süreleri). Değişiklik öncesi/sonrası karşılaştır.
- Görsel kontrol: `node scripts/hero-sheet.mjs <dizin>`, `MONSTER_SHEET_URL=http://localhost:3002 node scripts/monster-sheet.mjs <dizin>`,
  ve tarayıcıda 4 kişilik botlu dövüş (`?bots=3`, `DM_SPAWN=…`) masaüstü + telefon.

## Doğrula

```bash
npm run check -- types decals hazards audio
npm run build
```
