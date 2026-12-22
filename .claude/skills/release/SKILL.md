---
name: release
description: Bir işi bitirip doğrularken, commit atarken, dalı ve main'i gönderirken ya da canlıya alırken kullan ("yayınla", "main'e al", "deploy", "commit at"). Doğrulama sırası, mantıksal commit kuralları, dal → main akışı, Vercel ve Render kontrolü, canlıda gerçek veriyle deneme.
---

# Doğrula, commit, yayınla

Canlı düzen: istemci (Next) **Vercel**'de, oyun sunucusu (Socket.IO) **Render**'da; ikisi de `main`'den kendiliğinden yayınlanır.
Liderlik Neon Postgres'te (`DATABASE_URL` yalnız Vercel ortamında). İstemci sunucuyu `NEXT_PUBLIC_WS_URL`'den bulur, sunucu
`ALLOWED_ORIGINS` ile istemci kökenine izin verir.

## 1. Doğrula

```bash
npm run check:full          # tip + bütün sunucusuz denetimler + benzetimler
npm run build               # Next üretim derlemesi (tip dışı hataları da yakalar)
npm run build:server        # sunucu derlemesi (Render bunu çalıştırır)
npm run check:live          # socket/oda akışı değiştiyse: kendi sunucusuyla smoke + co-op
```

`check` takımı `dead` (knip: kullanılmayan dosya/dışa aktarım/bağımlılık) ve `docs` (belgelerdeki yollar, komutlar, denetim listesi)
işlerini de koşar: silinen ya da yeniden adlandırılan dosya belgede kaldıysa yayından önce burada düşer.

Sonra ekran turu (`visual-audit` skill'i, `npm run tour`); elle denerken (`npm run dev`, :3002) değişen ekranı masaüstü 1440 ve telefon 390 (dikey + yatay) genişlikte, solo ve botlu
(`?bots=3`) aç; dövüşte ve sakinken bak. Görsel değişiklikte taşma, üst üste binme, kırpılan metin olmamalı.

## 2. Commit

- Yazar her zaman `Ahmet Akyapı <ahmetakyapii@gmail.com>` (kök `CLAUDE.md` → Commit yazarı); Claude `Co-Authored-By` satırıyla.
- Biçim `<tip>: <kısa açıklama>` (feat, fix, style, refactor, docs, chore, perf, balance), Türkçe.
- **Az ve mantıksal**: bir oturumda iş alanı başına bir, toplam iki-üç commit. Küçük düzeltmeler ve canlı ölçüm bulguları ayrı commit/yayın
  olmaz, sıradaki bütün yayına katılır. Paralel çalışanlar bitince tek seferde topla.
- `.env*`, sır, büyük ölçüm çıktısı ve `node_modules` commit'lenmez. Referans alınan oyun/site adı commit mesajına yazılmaz.

## 3. Gönder

1. Çalışma dalını gönder: `git push -u origin <dal>`.
2. `main`'e al (sahibi istediyse ya da izin verdiyse): `main`'i güncelle, dalı birleştir, `npm run check` bir kez daha, `git push origin main`.
3. Zorla gönderme (`--force`) yok; çakışma varsa birleştir ve yeniden doğrula.

## 4. Canlıyı kontrol et

- **Vercel**: `main` için yeni yayının "Ready" olduğunu doğrula (Vercel paneli ya da commit'teki durum kontrolü); hata varsa derleme günlüğüne bak.
- **Render**: oyun sunucusu `main`'den kendiliğinden yeniden kurulur; günlükte `Dungeon Mates server running on port …` satırını ve
  hatasız başlangıcı gör. Sunucu yeniden başlarken açık odalar kapanır — bunu bilerek yayınla.
- Yayın yeşil olduktan **sonra** canlı sitede gerçek veriyle dene: oyuna gir (solo + davet bağlantısıyla ikinci sekme), değişen akışı
  oyna, liderlik/profil sayfası değiştiyse gerçek kayıtlarla aç. Sonucu sahibine "canlıda denendi" diye bildir; yalnız yerel/sahte
  veriyle yetinme.
