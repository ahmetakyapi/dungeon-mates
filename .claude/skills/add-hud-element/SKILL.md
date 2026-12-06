---
name: add-hud-element
description: Oyun içi HUD'a yeni bir parça (çubuk, çip, bildirim, tost, kart, sayaç, oy/seçim paneli) eklerken ya da HUD yerleşimini değiştirirken kullan. Yerleşim bantları, dövüşte katlanma, telefon dikey/yatay düzeni, üst üste binmeme, metin kuralları ve tarayıcıda doğrulama.
---

# HUD'a yeni parça ekle

Arka plan ve bugünkü yerleşim: `.claude/rules/hud.md`. HUD'un kökü `src/components/game/HUD.tsx`, parçalar
`src/components/game/hud/`, stiller `src/styles/game-ui.css` (kat notları `floor-ui.css`, mod `mode-ui.css`).

## Kurallar

1. **Veri sunucudan**: gösterilen sayı `GameState`'ten ya da sunucu olayından gelir; istemci sayı uydurmaz, combat hesaplamaz.
   Durum farkından türetilen bildirim için yeni socket olayı açma.
2. **Küçük ve kenarda**: merkez oyun alanına ve haritaya, boss çubuğuna binen hiçbir şey yok. Geçici kartlar
   `--hud-band-end` / `--hud-tc-end` (üst bandın bittiği yer, `useHudBand`) altına oturur.
3. **Dövüşte sadeleş**: `html[data-dm-combat]` varken ayrıntı çipe katlanır ya da solar
   (`[data-dm-combat] .x { … }` kuralı `game-ui.css`'te). Çip tıklanınca açar.
4. **Bantlar**: sol sütun = parti çerçeveleri, altında duyuru, takım kararları (`CoopDock`), kart seçimi çipi;
   orta üst = kat başlığı, kat notları (en çok iki, ~3 sn); sağ üst = harita; alt = aksiyon çubuğu, koç, yere düşme kartı.
   Yeni parça bunlardan birine girer, yeni bir yüzen konum açmaz.
5. **Telefon ayrı tasarlanır**: dikte üst bandın altında tek satır; yatayda iki dokunmatik kontrolün arasında altta
   (`--tc-l` / `--tc-r`, dar yatay ≤699 px). Telefonda tek geçici yuva (`useCompactSlot` kuyruğu); "Oda N/M" gibi ikincil bilgi hiç.
6. **Bir kez göster**: bildirim kimliğiyle bir kez işlenir (modül düzeyinde `WeakSet` deseni, `FloorNotes`), yeniden bağlanınca
   tekrar çıkmaz; süresi dolunca kalkar.
7. **Metin**: Türkçe, Title Case başlık, sonda nokta yok, büyük harfe çevirme yok (`.dm-label`), ≥12,5px; taşmaz, kırpılan metnin
   tamamı Kodeks ya da panelde. Adlar/sayılar `shared/`'dan (tılsım adı `RELICS`, kat adı `lore.ts`).
8. **Performans**: HUD React'tir ama 20 tick/sn güncellenir — pahalı türetmeleri `useMemo`'la, durumdan türetileni `useState`'e
   kopyalama; animasyon transform/opacity.
9. Klavye kısayolu varsa `KeyHint` ile göster; dokunmatikte eşdeğer düğme ya da dokunma.

## Adımlar

1. Parçayı `hud/<Ad>.tsx` olarak yaz (var olan `hud/PowerHud.tsx`, `hud/EventBanner.tsx` iyi örnekler), `HUD.tsx`'te doğru banda yerleştir.
2. Stil `game-ui.css`'te `.gh-*` ön ekiyle; dövüş ve telefon kurallarını aynı yerde yaz.
3. Ses gerekiyorsa `add-sound`.

## Doğrula

`npm run check` (tip) yetmez — tarayıcıda bak:

```bash
npm run dev       # :3002/game — solo ve ?bots=3 ile
```

Masaüstü 1440×900, telefon dikey 390×844 ve yatay 844×390; dövüşte ve sakinken; boss odasında (`DM_SPAWN=boss_hag`).
Hiçbir parça başka bir parçanın ya da oyuncunun üstüne binmemeli, metin taşmamalı.
