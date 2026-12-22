# Dungeon Mates — Hikâye Evreni

> *"Ağırdır. Tek başına taşıma."*
> — Karanmir'in son sözü

Bu belge evrenin uzun anlatımıdır. Oyunda görünen her metnin (perdeler, kat adları,
boss adları ve sözleri, önsöz, sonsöz, Kayıp Sayfalar, tüccar) **tek kaynağı
`shared/lore.ts`**; ekrandaki ad ise `shared/monster-names.ts` ile aynıdır
(`npm run check:content` denetler). Bu belge değişirse önce `lore.ts` değişir.

---

## Kısaca

Yerin altında, güneşi **Ateş-i Kadim** olan bir şehir: **Zephara**. Ateş sönmeye
başlayınca Kral **Karanmir** onu kendi canına bağladı. Ateş yandı; ama taşıyanla
yetinmedi, şehrin duvarlarından, kanallarından, sofralarından halka yayıldı. Kral
"Kimse çıkmasın" emrini verdi: kapı bekçisi şehrin sürgülerini içeriden çekti,
kraliçe **Selvira** derinlerdeki yedi kapıyı mühürledi. Altı yüz yıl
kimse inmedi.

Şimdi ateş yeniden çağırıyor, çünkü taşıyıcısı tükeniyor. Taşıyıcısız kalan ateş ya
söner ya yukarı taşar. Ve sürgüler açık: biri onları senin için çekmiş.

**Oyuncuya söylenen:** aşağıda lanetli bir kral var, onu durdur.
**Aşağıda bulunan:** kral başarısız olmadı, başardı. O bir canavar değil, bir kilit.
Ve altı yüz yıl boyunca reddettiği tek şey yükü paylaşmaktı.

---

## Kanca, Bedel, Cevap

| | |
|---|---|
| **Kanca** | Ateş yeniden çağırıyor ve sürgüler açık. Kim açtı? (önsözün son satırı) |
| **Bedel** | Taşıyıcı düşerse ateş ya söner (Zephara ölür) ya taşar (yukarısı yanar). |
| **Gizem** | Kayıp Sayfalar'da üç perdeye dağılmış bir el yazısı: kapı bekçisi "A." |
| **Cevap** | Sonsöz: tüccar **Arin**, sürgüleri altı yüz yıl önce çeken ve geçen hafta açan kapı bekçisi. Ateş-demirine dokunduğu için yaşlanmadı. "Anahtar ben değildim." |
| **Tema** | Karanmir yükü kimseyle bölüşmedi: rahiplerin teklifini geri çevirdi, ateşi zorla almaya kalkan oğlunu ateşe kaptırdı. Takım ateşi aralarında bölüşür ve ateş artık yakmaz, ısıtır. Tek kişi taşıyıcı olur ve kimi yanına alacağını seçer. |

---

## Üç Perde

Her perdenin bir sorusu (`Act.question`), girişte bir dönemeci (`Act.opening`,
oyunda **perde kartı**) ve beş Kayıp Sayfası var.

### Perde I · Yüzey (Kat 1–4) — "Bu şehre ne oldu?"
Kapılar içeriden sürgülenmiş: kimse girmesin diye değil, kimse çıkmasın diye.
Sofralar kurulu, nöbetçiler yerinde. Ocakta son döküm bir zincirdi ve kralın kendi
bileğine göre ölçülmüştü. Pazarın falcısı ateşin söneceğini krala ilk söyleyendi.
**Dönemeç:** felaket bir lanet değil, bir kararın sonucu.

### Perde II · Derinlikler (Kat 5–7) — "Neden hâlâ kimse çıkmadı?"
Selvira'nın yedi kapısı. Ağlar canavarları değil, aşağıdaki ateşi tutuyor. Kütüphanede
kral bağlama ayinini kırk gün okumuş ve kitabı geri getirmemiş; raftaki kopyanın son
satırında kendi eli: "Bedeli ben ödeyeceğim." Taş bahçede heykeller aşağı değil,
yukarı, kapıya doğru koşarken donmuş: taşa çevrilmeleri merhametti.
**Dönemeç:** kimse çıkmadı, çünkü çıkan ateşi yukarı taşıyacaktı.

### Perde III · Ateşin Kalbi (Kat 8–10) — "Kral canavar mı, yoksa kilit mi?"
Lav aşağıdan, taht salonundan yükseliyor. Kralın oğlu ateşi babasından zorla almaya kalkmış;
geriye içi boş bir zırh kalmış. Rahipler yükü bölüşmek istemiş, reddedilmişler.
**Dönemeç:** kral bir kilit; anahtar artık sende.

---

## Karakterler

Her boss krala ve Ateş-i Kadim'e bağlı bir insan; hiçbiri kötü değil, hepsi görevde.

### Hikâye boss'ları

| Kat | Ad | Unvan | Kim, ne istiyor |
|---|---|---|---|
| 3 | **Dorvan** | Zinciri Döken Usta | Ateşi krala bağlayan zinciri döktü. Kimse bir anahtar dökmesin diye ocağın başında. |
| 5 | **Selvira** | Kraliçe, Yedi Kapının Dokuyucusu | Karanmir'in eşi, baş mimar. Yedi kapıyı mühürledi; kimse kalmadığı hâlde açmıyor. "Ona söyleyin: ben bekledim." |
| 7 | **Miran** | Taş Bahçenin Muhafızı | Ateşi taşıyarak kaçanları merhametle taşa çeviren bahçıvan. |
| 8 | **Kael** | Kralın Oğlu, Boş Zırh | Babasını kurtarmak için ateşi kendine çekti; ateş onu içinden yaktı. "Babama iyi bak." |
| 10 | **Karanmir** | Zephara'nın Son Kralı | Ateşi sönmesin diye kendi canına bağladı. Seni sınar: onu benden iyi taşıyabilir misin? |

### Bekçiler (ara boss)

| Kat | Ad | Unvan | Kim |
|---|---|---|---|
| 2 | **Gorbak Reis** | Sessiz Sokakların Haraççısı | Eski vergi memuru; hâlâ topluyor, kimden olduğunu bilmeden. |
| 4 | **Morvena** | Pazarın Son Falcısı | Ateşin söneceğini krala ilk o söyledi. Kral ona inandı; felaket oradan başladı. |
| 6 | **Veylin** | Sayfaları Saran Kök | Kütüphane kâtibi; iç bahçenin fidanıyla birleşti. Kralın götürdüğü kitabı bekliyor ("Ödünç süresi: sonsuz"). |
| 9 | **Vorag** | Kül Ejderi | Ateşi kralla bölüşmek isteyen yedi rahibin reddedilen duasından doğdu. |

### Ötekiler
- **Arin**, tüccar: her perdede biraz daha çok şey bilir; sonsözde kapı bekçisi olduğu açılır.
  Emri altı yüz yıl önce kralın ağzından aldı (Perde III filmi, final filminde kral söyler).
- **Kahramanlar**: şehrin kapılarını dışarıdan mühürleyenlerin torunları (sürgüyü içeriden kapı
  bekçisi çekti); ateş yalnız mührün izini taşıyanlara seslenir.
  Sınıfların Zephara'daki adları (`CLASS_LORE`, sınıf seçiminde): Savaşçı *Kapı Eri*,
  Büyücü *Ayaz Bilgesi*, Okçu *Karanlık Gözü*, Şifacı *Ak Ocak*, Haydut *Gölge Adım*,
  Simyacı *Kazan Ustası*.
- **Yol arkadaşları** (botlar, `shared/bots.ts`): Arda, Ece, Deniz, Mert, Defne, Kaan,
  Elif, Ozan, Zeynep, Emir, Lara, Can.

---

## Kayıp Sayfalar (15)

Her perdede beş sayfa; sırayla okununca perdenin sorusuna tanıkların ağzından cevap
verir. Gizemin ipliği üç sayfada: **Kapı Defteri** (Perde I, imza "A.", anahtarı
yanında tutuyor), **Madencinin Kazıması** (Perde II, kapı bekçisinin elleri
yanmıyordu: ateş-demiri) ve **Devir Teslim** (Perde III, aynı defterden koparılmış son
yaprak: "Sürgüleri ben çektim; geçen hafta ben açtım"). Cevabı sonsöz verir.

---

## Sahneleme (oyunda nasıl anlatılıyor)

| An | Nerede | Davranış |
|---|---|---|
| Önsöz | `PrologueCinematic.tsx` → `CinematicPlayer` ← `PROLOGUE_FILM` | Konuşmalı kısa film, yedi plan (önce, Morvena'nın kehaneti, konsey gecesi, çekirdek, bağlanma gecesi, sabah, bugün: Zephara'nın kapılarında altı kahraman). Boyama karakterler; satır vuruşları (parlama, sarsıntı, gürleme, yaklaşma, karartma, kor, alev) ve vurgulu sözler. Cihazda bir kez; co-op'ta yalnız lobide. Boşluk / tık satırı bitirir ve geçer, Esc atlar. |
| Sonsöz | `EpilogueCinematic.tsx` ← `EPILOGUE_FILM` / `EPILOGUE_FILM_SOLO` | Hikâye zaferinde sonuç ekranından önce: Karanmir ateşi bırakır, Arin sürgülerin sırrını açar, yıldız (takım) ya da boş merdiven (tek kişi). |
| Perde kartı | `StoryBeats.tsx` → `ActCard` ← `ACTS` | Yeni perdenin ilk katında, kat geçişi kalkınca ~5 sn. Oyunu durdurmaz, tuş almaz; dokununca kapanır. |
| Boss girişi | `BossIntro.tsx` ← `bossLore` | Tek kişi: tam ekran (dünya durur); boyama portre siluetten renge çıkar, ad harf harf yükselir, unvan, sözler sırayla. Co-op: üst bantta kısa, girdiyi engellemeyen şerit (dünya durmaz). |
| Köz Anıları | `MemoryFx.ts` ← `FLOOR_MEMORIES` | Her katta bir köz: yanında durunca altı yüz yıl önceki iki kişi ışıktan belirir ve konuşur (kapı kapanırken, zincir ölçülürken, Selvira kapının kolunu çizerken…). Son sözü kahraman söyler, anı o sırada dağılır. Oyunu durdurmaz; Keşif Defteri'nden yeniden okunur. |
| Arin'in sözleri | `ShopScreen` ← `MERCHANT_LINES` | Her kattan sonra başka bir söz; kapı bekçisi olduğuna kat kat ima. |
| Dövüş sözleri | `BOSS_FIGHT_LINES` + `BOSS_LAST_STAND_LINES` → `BOSS_PHASE_LINES` | Faz başına bir satır, boss çubuğunun altında (`game:boss_dialogue`). |
| Boss düştü | sunucu `phase: 99` → `BossFallBeat` | Adın üstü çizilir, "Düştü" damgası, son söz. Oyunu durdurmaz. |
| Sonuç ekranı | `GameOverScreen` ← `epilogueFor(solo)` / `defeatLine(kat)` | Zaferde satır satır (takım ve tek kişi ayrı son); yenilgide seferin bittiği perdenin cümlesi. |

---

## Canavarlar: Zephara'nın Düşmüş Halkı

Canavarlar şehrin eski meslekleridir: balçıklar lağım işçileri, sıçanlar haberci
çocuklar, iskeletler nöbetçiler, örümcekler Selvira'nın dokumacıları, mantarlar
eczacılar, hayaletler kütüphane alimleri, gargoyller heykeltıraşlar, **Yitik Ruhlar**
tapınak hizmetkârları, lav balçıkları dökümcüler, kara şövalyeler kralın muhafızları,
**Kül Çırakları** ateşe tapan çıraklar, **Şahmeran Kızları** kanalların yılan
bekçileri. Bütün adlar `shared/monster-names.ts`.

---

## Derin Zindan ve Sonsuz Derinlik

Karanmir düştükten sonra tahtın altındaki kapı açılır (16–20. katlar, `ABYSS_FLOOR_LORE`):
Kök Mağarası, Mühürlü Bahçe (Miran'ın bahçesinin aslı), Kor Damarı (Kael'in
zırhının dövüldüğü yer), Küllerin Sessizliği (Vorag'ın külleri), Ateş-i Kadim'in
Kalbi. Sonsuz Derinlik aynı katları daha derinde "Yankı" olarak yeniden kurar.
