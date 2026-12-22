---
name: story-text
description: Hikâye metni, kat adı/tarifi, boss repliği, giriş/düşüş satırı, Kayıp Sayfa, tüccar sözü, önsöz/sonsöz ya da herhangi bir oyuncuya görünen Türkçe arayüz metni yazarken veya düzeltirken kullan. lore.ts tek kaynak kuralı, veri biçimleri, ton ve yazım kuralları.
---

# Hikâye ve arayüz metni

## Nerede yaşar

Bütün anlatı `shared/lore.ts`'te; bileşen, sunucu ve landing oradan okur. Elle kopya yok.

| Ne | Tablo |
|---|---|
| Perdeler (Yüzey 1-4, Derinlikler 5-7, Ateşin Kalbi 8-10) ve perde sorusu | `ACTS` |
| Kat adı, giriş tarifi, temizlenince açığa çıkan | `FLOOR_LORE` (`{ name, lore, reveal, icon }`); 10'dan derin `floorLore()`, Derin Zindan `ABYSS_FLOOR_LORE` |
| Hikâye boss'u / Bekçi | `BOSS_LORE` / `MINI_BOSS_LORE` (`{ name, title, floor, intro: [], fall, note? }`); okuyucu `bossLore(tür)` |
| Dövüş içi replik (faza göre) | `BOSS_FIGHT_LINES` |
| Çaresizlik repliği | `BOSS_LAST_STAND_LINES`; faz geçiş repliği ve faz adları `shared/bosses.ts` (`BASE_PHASE_LINES`, `BOSS_PHASE_NAMES`) |
| Önsöz, çağrı, sonsöz | `PROLOGUE`, filmler `PROLOGUE_FILM` / `EPILOGUE_FILM(_SOLO)` (plan, kadro, `{ who, text }` satırları; ad levhaları `CINEMA_ACTORS`), `CALLING`, sonuç ekranı metni `epilogueFor(solo)` (`EPILOGUE` / `EPILOGUE_SOLO`) |
| Yenilgi satırı (kata göre) | `defeatLine(kat)` |
| Sınıf lakabı ve satırı | `CLASS_LORE` |
| Tüccar | `MERCHANT_LINES` (temizlenen kata göre, 1-10), `MERCHANT_ENDLESS_LINE` |
| Köz Anıları (`[memory]`) | `FLOOR_MEMORIES` (kat başına `{ title, cast: [sol, sağ], lines }`; son söz `hero`, satır ≤80 harf), kişiler `MEMORY_CAST` |
| Kayıp Sayfalar | `LORE_PAGES` (`{ id, act, title, source, text }`, perde başına 5; `check:floors` sayar) |

Evrenin uzun anlatımı `STORY.md` (karakterler, geçmiş, Arin sırrı, tema) — yeni metin onunla çelişmemeli. Canavar adları `shared/monster-names.ts`,
tılsım/silah/mod adları kendi `shared/` tablolarında.

## Sabit adlar

- Kral **Karanmir**, enerji **Ateş-i Kadim**, şehir **Zephara**, örümcek kraliçe **Selvira**, tüccar **Arin**.
  Eski "Mor'Khan" ve "İlk Ateş" adları kaldırıldı; yazma.
- Boss ve karakter adları akıcı ve fantastik (Selvira, Karanmir, Dorvan, Morvena); eski Türkçe ünvanlı adlar (Tegin, Ebe gibi)
  yok. Bot yol arkadaşları modern Türkçe adlar (`shared/bots.ts`).
- Oyuncuya sefer içi build **Tılsım**, kalıcı meta **Kadim Kalıntılar**; ara boss **Bekçi**.
- Başka oyunların, sitelerin ya da referans alınan kaynakların adı metne, yoruma, commit mesajına yazılmaz.

## Ton

- Kısa, somut, sakin cümleler; bir imge ve bir ima. Açıklama değil, iz: "Evler boş, sofralar kurulu."
- Anlatı ikinci tekil ("Sen kapıları mühürleyenlerin soyundansın."); boss replikleri tırnak içinde, karakterin kendi sesiyle.
- Trajedi yorumsuz: kötü adam yok, bedel ve seçim var (perde soruları: "Bu şehre ne oldu?" → "Kral canavar mı, yoksa kilit mi?").
- Ünlem ve büyük harf yalnız boss'un son faz çığlığında. Mizah yalnız Gorbak, Morvena gibi karakterlerin ağzında, hafif.
- Sayılar anlatıda yazıyla ("altı yüz yıl"), arayüzde rakamla.

## Arayüz metni

- Başlıklar Title Case, sonda nokta yok (soru işareti kalır), tek kelimelik başlık yok; eyebrow/kicker yok.
- Büyük harfe çevirme yok; küçük etiket ≥12,5px, gövde ≥16px. Metin taşmaz; kırpılırsa tamamı Kodeks'te/panelde.
- Kurallar ve sayılar sabitten üretilir: `` `${STORY_FLOORS} kat · 5 boss` `` gibi — metne sayı gömme.
- Düğme fiili kısa ve emir kipinde ("Tekrar Oyna", "Altın Ver"); dokunmatikte ipucu dokunmaya göre ("Dokun ve geç").
- Türkçe karakterler tam (ı, ğ, ş, ç, ö, ü, İ, â); kesme işareti kod içinde `\'` ile.

## Doğrula

```bash
npm run check -- types floors content modes   # sayfa sayısı, ad tutarlılığı, final boss adı
```

Landing ve oyun içi ekranlarda metnin sığdığını 1440 ve 390 genişlikte gözle kontrol et.
