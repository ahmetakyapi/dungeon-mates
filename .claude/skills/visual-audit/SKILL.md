---
name: visual-audit
description: Ekranlara gözle bakılacağında kullan — görsel değişiklik bitince, "görseli iyileştir", "telefonda taşıyor", "ekran görüntüsü al", ekran denetimi ya da yayın öncesi tarayıcı turu. Ekran turu betiği, sahneler, neye bakılacağı ve bulgunun nasıl kapatılacağı.
---

# Ekran turu ve görsel denetim

## 1. Turu koş

```bash
npm run dev:client                                              # :3002, ayrı süreçte açık kalsın
npm run tour -- --list                                          # sahne adları
npm run tour -- --scenes fight,boss --devices desktop,phone --out <dizin>
```

- Oyun sunucusunu her sahne kendi portunda açar (`DM_*` değişkenleri sahne tablosunda); açık bir :3001 gerekmez.
- Cihazlar: `desktop` 1440×900, `phone` 390×844, `land` 844×390, `small` 360×640 (küçük telefon; HUD ya da kart değişince mutlaka). `--jobs` 3-4; daha fazlası başsız tarayıcıyı yavaşlatır, yarım kalmış kare verir.
- `<dizin>` depo dışında olsun. rapor.json ölçülen bulguları tutar: konsol hatası, yatay taşma, `KESIK` metin, `KESIK-DUGME`, `EKRAN-DISI`, `KUCUK-YAZI`, `KUCUK-HEDEF`.
- Yana kaydırılan süzgeç sırası `EKRAN-DISI` verebilir; görüntüde kayan şeritse bulgu değildir.
- Yeni ekran eklerken `scripts/screen-tour.mjs` → `SCENES` tablosuna sahnesini de ekle.

## 2. Görüntülerin hepsine bak

Ölçüm temiz olsa da görüntü bozuk olabilir. Sırayla sor:

1. **Örtme**: kart, şerit ya da ipucu kahramanın, tehlike alanının ya da başka bir kartın üstünde mi? Aynı anda iki kart birden mi çıkıyor?
2. **Okunurluk**: önemli yazı zeminde kayboluyor mu; gövde ≥16px, küçük yazı ≥12,5px mi?
3. **Kırpma**: resim başından ya da kenarından kesik mi, arka plan resminin kendi siyah kenarı görünüyor mu, ad üç noktayla mı bitiyor?
4. **Boşluk**: kartın yarısından çoğu boş mu (içeriği az sekmeleri birleştir) ya da öğeler birbirine yapışık mı?
5. **Tutarlılık**: asıl eylem hep aynı vurgu renginde mi, aynı rol her yerde aynı biçimde mi, simge her yerde aynı anlamda mı?
6. **Dünya**: zemin düz levha gibi mi, parlak vurgu tehlike ve etkileşimli dışında bir şeyde mi?

## 3. Düzelt ve yeniden bak

- Kök nedeni düzelt: `calc(100vw - …)` yerine `max-w-full`; HUD kartı bant ölçüsüyle (`--hud-band-end`, `--hud-tc-end`), sabit piksel değil.
- Aynı sahneyi **aynı cihazda** yeniden koş ve görüntüye yeniden bak. Üç genişlikten biri değiştiyse ötekilere de bak.
- Yerleşim kuralı değiştiyse `.claude/rules/hud.md`, landing ise `.claude/rules/landing.md`, tuval ise `.claude/rules/rendering.md` güncellenir.
- Başsız tarayıcı gerçek telefon değildir: his, akıcılık ve ısınma için "denenmedi" yaz.
