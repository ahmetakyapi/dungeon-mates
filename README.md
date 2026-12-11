<p align="center">
  <img src="https://img.shields.io/badge/Next.js-14-black?logo=next.js" alt="Next.js" />
  <img src="https://img.shields.io/badge/Socket.IO-4.7-white?logo=socket.io&logoColor=white" alt="Socket.IO" />
  <img src="https://img.shields.io/badge/TypeScript-strict-blue?logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Canvas_2D-çizim-orange" alt="Canvas 2D" />
  <img src="https://img.shields.io/badge/Web_Audio-sentez-8b5cf6" alt="Web Audio" />
</p>

<h1 align="center">Dungeon Mates</h1>

<p align="center">
  <strong>Arkadaşlarınla Zindana İn</strong><br/>
  <em>Tarayıcıda açılan, 4 kişiye kadar gerçek zamanlı co-op zindan oyunu</em>
</p>

<p align="center">
  Oda kur, kodu gönder, Zephara'nın on katını birlikte inip Kral Karanmir'e ulaş.<br/>
  Kurulum yok, hesap yok. Telefonda da oynanır.
</p>

<p align="center">
  <img src="docs/screenshots/landing.webp" alt="Dungeon Mates açılış sayfası: oda kurma kartı ve oyunun kendi çizimiyle canlı sahne" width="100%" />
</p>

---

## Ekran Görüntüleri

| | |
|---|---|
| <img src="docs/screenshots/combat.webp" alt="Dört kişilik takım, Minotor'un hücum hattı ve ağır saldırı uyarısıyla dövüşte" /> | <img src="docs/screenshots/boss.webp" alt="Takım bir boss'la dövüşüyor; boss'un vuracağı alan zeminde çizili" /> |
| **Dövüş** — Minotor'un hücum hattı zeminde; öldürücü saldırılar ayrı bir işaret ve sesle okunur | **Boss** — vurulacak alan önceden görünür, takım bağları (Çapraz Ateş) ekranda belirir |
| <img src="docs/screenshots/class-select.webp" alt="Sınıf seçimi: altı sınıf, istatistikler, yetenekler ve görünümler" /> | <img src="docs/screenshots/mobile.webp" alt="Telefonda yatay oyun: sanal çubuk, yetenek tuşları ve boss can çubuğu" /> |
| **Sınıf Seçimi** — altı sınıf, yetenekler, görünümler; botlar boş kalan sınıfları alır | **Telefon** — sanal çubuk, büyük yetenek tuşları, aynı oyun |

---

## Oyun Hakkında

**Dungeon Mates** tarayıcıda çalışan bir co-op zindan oyunudur. Tek başına (istersen üç bot yoldaşla) başlarsın ya da bir oda
kurup dört haneli kodu veya davet bağlantısını arkadaşlarına gönderirsin. Hedef Zephara'nın 10 katını inip Taht Salonu'nda
Kral Karanmir'i yenmek. Zindanlar her seferde yeniden üretilir; zorluk dört kademeden seçilir ve oyuncu sayısına göre ölçeklenir.
Hikâyenin tamamı `STORY.md` dosyasında.

### Nasıl Oynanır

1. **Tek Oyna** — solo sefer; sınıf seçiminde 0-3 bot yoldaş ekleyebilirsin.
2. **Oda Kur** — 4 haneli oda kodu alırsın; kodu ya da davet bağlantısını paylaş.
3. **Odaya Katıl** — kodu gir ya da bağlantıyı aç, ismini yaz. Bağlantın koparsa aynı sefere geri dönersin.
4. **Zindana İn** — odaları temizle, merdiveni bul; 3, 5, 7, 8 ve 10. katlarda hikâye boss'u, aradaki katlarda Bekçiler var.
5. **Build Kur** — seviye atladıkça ve sandıklardan tılsım seç; aynı aileden tılsımlar set bonusu ve sınıf uyumu açar.

### Kontroller

| Eylem | Masaüstü (WASD düzeni) | Dokunmatik |
|-------|----------|------------|
| Hareket | WASD / Ok tuşları | Sol alttaki sanal çubuk |
| Nişan | Fare (yakın hedefe otomatik nişan) | Otomatik |
| Saldırı | Space / Sol tık (basılı tutunca zincir) | Kılıç tuşu |
| Takla | Q | Takla tuşu |
| Yetenek | E | Kalkan/yetenek tuşu |
| İkinci Yetenek | C / Sağ tık (basılı tutunca alan önizlemesi) | İkinci yetenek tuşu |
| Ulti (5. seviyeden) | F | Ulti tuşu |
| Etkileşim (sandık, merdiven, sunak) | R | Yakındayken belirir |
| Düşen arkadaşı kaldır | H | Yakındayken belirir |
| Boss'a kilitlen | T | Kilitlen düğmesi |
| Harita · Tılsımlar · Envanter · İşaret | M · B · I · G | Köşe haritası |
| Duraklat | Esc | Dişli düğmesi |

Tuşlar duraklatma menüsünden değiştirilebilir; "Yön Tuşları" düzeni de var. Gamepad desteklenir.

---

## Kahraman Sınıfları

Değerlerin tek kaynağı `shared/classes.ts`.

| Sınıf | Rol | Can | Saldırı | Savunma | Hız | Yetenek (E) |
|-------|-----|----:|--------:|--------:|----:|-------------|
| **Savaşçı** | Ön Saf | 120 | 18 | 10 | 2,2 | Kalkan Duvarı — 4 sn hasarı %70 azaltır, düşmanları üstüne çeker |
| **Büyücü** | Alan Hasarı | 80 | 20 | 3 | 2,0 | Buz Fırtınası — çevreye hasar ve yavaşlatma |
| **Okçu** | Menzil | 80 | 12 | 4 | 2,6 | Ok Yağmuru — yelpaze şeklinde oklar |
| **Şifacı** | Destek | 85 | 16 | 7 | 2,2 | Şifa Dalgası — yakındaki takımı iyileştirir |
| **Haydut** | Suikast | 80 | 11 | 4 | 2,7 | Gölge Adımı — nişan yönünde atılır, içinden geçtiğini biçer |
| **Simyacı** | Alan Kontrolü | 85 | 15 | 5 | 2,3 | Asit Havuzu — yerde kalan, yakan ve yavaşlatan alan |

Her sınıfın bir **ikinci yeteneği**, her zaman açık bir **pasifi**, 5. seviyede açılan bir **ultisi** ve zamanlamayla açılan
**teknikleri** vardır (Savaşçı'nın Savuşturma'sı gibi: darbeden hemen önce kalkan kaldırmak saldıranı sersemletir). Temel saldırılar
üç vuruşluk zincirdir; son vuruş ağırdır. Ayrıntı ve metinler `shared/classes.ts` → `CLASS_SKILLS`, zincirler `shared/moves.ts`.

---

## Modlar, Katlar ve Canavarlar

- **12 mod** (`shared/modes.ts`): Sefer (hikâye, 10 kat), Sonsuz Derinlik, Boss Koşusu, Kuşatma (dalga savunması), Hız Koşusu,
  Lanetli Sefer, Günlük ve Haftalık Sefer (herkese aynı tohum), Derin Zindan (Karanmir'den sonra açılır), Antrenman (kukla, anlık
  sınıf değiştirme) ve **Düello 1v1 / 2v2** arena.
- **10 kat, 3 perde**: Yüzey (1–4), Derinlikler (5–7), Ateşin Kalbi (8–10). Kat adları ve bütün anlatı `shared/lore.ts` içinde.
- **38 canavar türü + 9 boss** (`shared/monsters.ts`): Fitilci koşup kendini patlatır, Kemik Büyücü iskelet diriltir, Kalkanlı Muhafız
  önden gelen hasarı keser, Minotor hat boyunca hücum edip duvara toslar, Kaos Dölü ölünce ikiye bölünür, Yutan sandık kılığındadır…
  Elitler sekiz özellikten birini taşır; boss'suz katlarda adlı bir şampiyon çıkabilir.
- **Bosslar**: Dorvan, Selvira, Miran, Kael ve final Karanmir; ara katlarda dört Bekçi. Her boss can eşiklerinde faz değiştirir,
  imza hamleleri ve bir denge çubuğu vardır (kırılınca açık penceresi), dövüş uzarsa öfkelenir.
- **Okunur tehlike**: her düşman saldırısı hazırlık → vuruş → toparlanma akışındadır; vurulacak alan zeminde görünür. Sıradan sıyırma,
  ağır darbe ve öldürücü saldırı ayrı çizilir ve ayrı seslenir; patlayıcıların fitili sayarak yanıp söner.
- **Build**: 41 tılsım (set bonusları, sınıf uyumu), 18 silah (her birinin kendi etkisi ve Bitiriş'i), kalıcı **Kadim Kalıntılar**.
- **Oda türleri**: hazine, dinlenme, tuzak, Sunak, Meydan (isteğe bağlı dalgalar), Dilek Kuyusu, bulmaca ve zamanlama odaları, gizli odalar.
- **Durum komboları**: üşümüş hedefe fiziksel vuruş **Kırılma**, zehirli hedefe ateş **Patlama** yaratır; hangi sınıf tetiklerse tetiklesin.

### Oyuncu Sayısı ve Zorluk

| | Solo | 2 Kişi | 3 Kişi | 4 Kişi |
|---|:---:|:---:|:---:|:---:|
| Harita kenarı (karo) | 68 | 78 | 88 | 96 |
| Oda kalabalığı | 0,85× | 1,15× | 1,35× | 1,55× |

Kaynak: `server/dungeon/DungeonGenerator.ts`, `shared/constants.ts`. Zorluk kademeleri (Kolay, Normal, Zor, Kâbus) canavar canı
(0,8×–1,55×), hasarı (0,75×–1,5×), hazırlık süresi, elit sıklığı ve solo can hakkını (4, 2, 2, 1) birlikte değiştirir:
`shared/difficulty.ts`.

---

## Teknik Mimari

```
Tarayıcı (Next.js 16)                 Socket.IO                 Sunucu (Node.js, 20 tick/sn)
┌────────────────────────┐   girdi (hareket, eylemler)   ┌───────────────────────────┐
│ React arayüzü ve HUD   │ ────────────────────────────► │ GameRoom (oyun döngüsü)   │
│ Canvas 2D çizici       │                               │ *Director (sistem kuralı) │
│ Yerel tahmin + ara     │ ◄──────────────────────────── │ Canavar ve boss YZ'si     │
│ değerleme              │  game:frame (keyframe+delta)  │ Zindan üretici, botlar    │
│ Web Audio sentezleyici │                               │ StateStream               │
└────────────────────────┘                               └───────────────────────────┘
            └──────────────── shared/ (tipler, sayılar, metin) ────────────────┘
```

- **Sunucu otoritesi** — dövüşün bütün sonucu sunucuda hesaplanır; istemci yalnız girdi gönderir ve çizer. Görsel ve ses, durum
  farkından istemcide türetilir; bunlar için ayrı olay açılmaz.
- **Durum akışı** — `game:frame` ilk karede ve isteyen istemciye (yeni katılan, yeniden bağlanan, kare kaçıran) tam bir keyframe,
  ötekilere yalnız değişen alanları taşıyan delta gönderir; oda başına tick'te bir kodlama, tek yayın (`shared/state-frame.ts`,
  `server/StateStream.ts`). Kimlikler kısaltılır, kare durumu küçük tutulur.
- **Yerel tahmin** — kendi kahramanın hareketi ve atılmaları istemcide hemen uygulanır, sunucu cevabıyla yumuşakça uzlaştırılır;
  öteki varlıklar iki sunucu karesi arasında ara değerlemeyle akar.
- **Bağlantı** — polling ile açılıp websocket'e yükselir (mobil ağlarda güvenilir), 10 yeniden bağlanma denemesi; koparsan aynı
  sefere, aynı kahramanla dönersin.
- **Tek kaynak** — sunucu ile istemcinin tek ortak noktası `shared/`: sayılar `*_TUNING` tablolarında, metinler `shared/lore.ts`'te.

### Çizim

- **Mantıksal çözünürlük** — kısa kenar sabit (masaüstü 270, telefon 240 piksel), uzun kenar ekrana göre; sahne kalite kademesine
  göre 1×–3× çizilir.
- **Kahramanlar kodla çizilir** — altı sınıfın chibi figürleri, silahları ve portreleri Canvas yollarıyla vektör çizilip ekran
  yoğunluğunda pişirilir (`ChibiHero.ts`, `HeroSprites.ts`).
- **Canavar, boss ve zemin** — açık lisanslı boyama görseller ve dokular (`EntityArt.ts`, `PaintedWorld.ts`); zıplama, nefes, hamle
  ve hasar parlaması koddan. Künye: `public/art/CREDITS.md`.
- **Kare bütçesi** — çizim döngüsünde bellek ayırma yok; parçacıklar ve efektler sabit havuzda (768 parçacık), tek
  `requestAnimationFrame` döngüsü. Kare süresi izlenir; zayıf cihazda kalite kendiliğinden iner.

### Ses

Örnek dosya yok: bütün efektler ve müzik Web Audio ile çalışırken sentezlenir. Canavar hamleleri, ağır saldırılar ve fitiller
kendi sesiyle duyulur; aynı sesin üst üste binmesi sınırlıdır; müzik perdeye ve boss fazına göre değişir.

---

## Neler Öğrendim

- **Otorite sunucuda, his istemcide.** Sunucu otoritesi hileyi ve senkron sorunlarını bitiriyor ama 50 ms'lik tick kendi kahramanında
  hissediliyor. Yerel tahmin ve yumuşak uzlaştırma eklemeden hareket "lastikli" duruyordu; duvarda takılma ve ışınlanma hatalarının
  çoğu tahmin ile sunucunun çarpışma kuralının ayrışmasından çıktı. Kural: aynı çarpışma kodu iki tarafta da `shared/`'dan okunur.
- **Tam durum yerine keyframe + delta.** Her tick tam durum yollamak dört oyuncu ve kalabalık odada mobil bağlantıyı boğuyordu.
  Yalnız farkı göndermek, kaçıran ya da yeniden bağlanan istemciye ise istek üzerine tam kare vermek yayını belirgin biçimde küçülttü.
- **Okunurluk bir denge ayarıdır.** "Oyun zor" şikâyetlerinin bir kısmı aslında "ne vurduğunu göremedim"di. Sıyırma, ağır ve öldürücü
  saldırıyı ayrı çizmek ve seslendirmek, fitili sayarak yakmak, hasar sayısını büyütmeden oyunu daha adil hissettirdi.
- **Tuval performansı ayrıntıdadır.** Çizim döngüsünde tek bir `map` ya da spread bile telefonda çöp toplayıcı takılması yaratıyor.
  Sabit havuzlar, pişirilmiş sprite'lar, önbelleğe alınmış context ve kare süresini izleyip kaliteyi indiren bir "vali" zayıf cihazları
  akıcı tuttu.
- **Denge, tohumlu benzetimle ölçülür.** Her denge sayısı bir bantla bağlı: gerçek `GameRoom` içinde botlarla boss dövüşü süresi,
  sınıf gücü, kat eğrisi, tek kişilik kayıp oranı. `npm run check` 30'dan fazla sunucusuz denetimi tohumlu `Math.random` ile paralel
  koşturuyor; bant geçmezse bandı değil sayıyı düzeltmek kural.
- **Sayılar ve metin tek yerde.** Bileşene elle yazılmış her çarpan ve kat adı sonradan bir tutarsızlık oldu. Bütün sayıları `*_TUNING`
  tablolarına, bütün anlatıyı `shared/lore.ts`'e toplamak; yeni sistemi kendi `Director` dosyasına koyup ana döngüye yalnız etiketli
  bir kanca bırakmak büyüyen kodu yönetilebilir tuttu.
- **Kod çizimi + boyama görsel iyi anlaşıyor.** Kahramanları vektör çizmek görünüm, silah ve animasyonu sınırsız kılıyor; canavar ve
  zemini açık lisanslı boyamalardan almak sanatı tek kişilik projede mümkün kıldı. Sentez ses de aynı mantıkla tek dosya bile indirmeden
  zengin geri bildirim veriyor.

---

## Proje Yapısı

```
dungeon-mates/
├── shared/        Sunucu ↔ istemci ortak noktası: tipler, sınıflar, canavarlar, bosslar, tılsımlar, silahlar, modlar, lore
├── server/        index.ts (Socket.IO), GameRoom.ts (oyun döngüsü), *Director.ts (sistem kuralları), BotController,
│                  StateStream, entities/ (Player, Monster, EnemyAI, BossAI…), dungeon/ (DungeonGenerator, SecretRooms)
├── src/app/       landing, oyun sayfası, liderlik, profil, api/runs, künye, OG görselleri
├── src/components/game/      oyun ekranları ve HUD (hud/, coop/, challenges/, codex/, floors/, ui/)
├── src/components/landing/   açılış sayfası
├── src/hooks/     useGameSocket (tek socket), useGameLoop (tek rAF), useSound
├── src/game/      renderer/ (GameRenderer, Camera, EntityArt, ChibiHero, CombatFx…), audio/, input/
├── scripts/       check:* denetimleri, benzetimler, ölçüm sayfaları
└── public/art/    boyama görseller ve künye
```

Ayrıntılı geliştirme kılavuzu ve kurallar: `CLAUDE.md` ve `.claude/rules/`.

---

## Kurulum

Gereksinim: Node.js 18+ ve npm 9+.

```bash
git clone https://github.com/ahmetakyapi/dungeon-mates.git
```

```bash
cd dungeon-mates && npm install
```

```bash
npm run dev            # sunucu :3001 + istemci :3002
```

Tarayıcıda **http://localhost:3002** adresini aç. İstemci sunucuyu `NEXT_PUBLIC_WS_URL` değişkeninden bulur (varsayılan
`http://localhost:3001`). Sunucuyu belli bir katta ya da modda açmak için `DM_*` değişkenleri: `.claude/rules/dev-env.md`.

### Denetimler

```bash
npm run check          # tip + ölü kod + belgeler + bütün sunucusuz denetimler (paralel, ~30 sn)
npm run check:full     # + bot, gerçek boss dövüşü, düello ve güç eğrisi benzetimleri
npm run check:live     # kendi sunucusunu açar: uçtan uca smoke + iki istemcili co-op
```

### Ortam Değişkenleri

```env
NEXT_PUBLIC_WS_URL=http://localhost:3001   # oyun sunucusunun adresi
PORT=3001                                  # sunucu portu
ALLOWED_ORIGINS=*                          # CORS (canlıda istemci alan adı)
```

---

## Yayın

- **İstemci** — Vercel (`npm run build`), `NEXT_PUBLIC_WS_URL` canlı sunucuyu gösterir.
- **Oyun sunucusu** — Render (`npm run build:server` → `npm run start:server`), `ALLOWED_ORIGINS` istemci alan adını içerir.
  Ücretsiz katmanda sunucu uykudan uyanırken oyun ipuçlu bir bekleme ekranı gösterir.
- **Liderlik ve profil** — Neon Postgres.

## Teknoloji

| Katman | Teknoloji |
|--------|-----------|
| Arayüz | Next.js 16 (App Router), React 19, Framer Motion, Tailwind CSS 3.4 |
| Gerçek zaman | Socket.IO 4.7, sunucu otoriteli, keyframe + delta durum akışı |
| Çizim | Canvas 2D, vektör kahramanlar, açık lisanslı boyama görseller |
| Ses | Web Audio API ile çalışırken sentez |
| Dil | TypeScript (strict), kimlikler `nanoid` |
| Veri | Neon Postgres (liderlik, profil) |

---

<p align="center">
  <sub>Ahmet Akyapı tarafından geliştirilmiştir.</sub>
</p>
