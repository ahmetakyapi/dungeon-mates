<p align="center">
  <img src="https://img.shields.io/badge/Next.js-14-black?logo=next.js" alt="Next.js" />
  <img src="https://img.shields.io/badge/Socket.IO-4.7-white?logo=socket.io&logoColor=white" alt="Socket.IO" />
  <img src="https://img.shields.io/badge/TypeScript-5.4-blue?logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Tailwind-3.4-38bdf8?logo=tailwind-css&logoColor=white" alt="Tailwind" />
  <img src="https://img.shields.io/badge/Framer_Motion-11-ff69b4?logo=framer&logoColor=white" alt="Framer Motion" />
</p>

<h1 align="center">Dungeon Mates</h1>

<p align="center">
  <strong>Co-op Zindan Macerası</strong><br/>
  <em>2–4 kişilik gerçek zamanlı multiplayer pixel art dungeon crawler</em>
</p>

<p align="center">
  Arkadaşlarınla birlikte zindanın derinliklerine dal.<br/>
  Prosedürel olarak üretilen karanlık zindanlarda canavarlarla savaş, loot topla, boss'ları yen.
</p>

---

## Oyun Hakkında

**Dungeon Mates**, tarayıcıda çalışan bir co-op zindan oyunudur. Kurulum ve hesap yok: tek başına başlarsın ya da bir oda kurup dört haneli kodu (veya davet bağlantısını) arkadaşlarına gönderirsin. Hedef, Zephara'nın 10 katını inip Taht Salonu'nda Kral Karanmir'e ulaşmak. Zindanlar her oyunda yeniden üretilir; zorluk dört kademeden seçilir ve oyuncu sayısına göre ölçeklenir. Hikâyenin tamamı `STORY.md` dosyasında.

### Nasıl Oynanır

1. **Tek Oyna** — Solo sefer, 3 can hakkı. Sınıfını seçip hazır olduğunda başlar.
2. **Oda Kur** — 4 haneli oda kodu alırsın; kodu ya da davet bağlantısını paylaş.
3. **Odaya Katıl** — Kodu gir ya da davet bağlantısını aç, ismini yaz.
4. **Oyunu Başlat** — Odada en az iki kişi olunca herkes sınıf seçimine geçer; geç kalan arkadaş sınıf seçimi sırasında da katılabilir.
5. **Zindana İn** — Her katı temizle, merdiveni bul; 3, 5, 7, 8 ve 10. katlarda boss var.

### Kontroller

| Eylem | Masaüstü | Dokunmatik |
|-------|----------|------------|
| Hareket | WASD / Ok Tuşları | Ekranın solunda sürükle |
| Nişan | Fare | Saldırı tuşunu sürükle |
| Saldırı | Sol Tık / Space | ⚔️ tuşu (basılı tutunca seri saldırı) |
| Takla | Q | Takla tuşu |
| Yetenek | E | ✨ tuşu |
| İkinci Yetenek | C / Sağ Tık | 2 tuşu |
| Ultimate (5. seviyeden) | F | ★ tuşu |
| Etkileşim (sandık, merdiven) | R | 🔑 tuşu (yakındayken belirir) |
| Koşu | Shift | — |
| Karakter Özeti | Tab | — |
| Duraklat | Esc | ⚙️ tuşu |

---

## Kahraman Sınıfları

Değerlerin tek kaynağı `shared/classes.ts`.

| Sınıf | Rol | Can | Saldırı | Savunma | Hız | Yetenek (E) |
|-------|-----|----:|--------:|--------:|----:|-------------|
| **Savaşçı** | Ön Saf | 120 | 18 | 10 | 2,2 | Kalkan Duvarı — 4 sn boyunca hasarı %70 azaltır |
| **Büyücü** | Alan Hasarı | 70 | 20 | 3 | 2,0 | Buz Fırtınası — çevreye hasar ve yavaşlatma |
| **Okçu** | Menzil | 90 | 12 | 5 | 2,8 | Ok Yağmuru — yelpaze şeklinde 5 ok |
| **Şifacı** | Destek | 85 | 10 | 6 | 2,2 | Şifa Dalgası — yakındaki takımı iyileştirir |
| **Haydut** | Suikast | 80 | 11 | 4 | 3,0 | Gölge Adımı — nişan yönünde atılır, içinden geçtiği düşmanı biçer, atılırken hasar almaz |
| **Simyacı** | Alan Kontrolü | 85 | 15 | 5 | 2,3 | Asit Havuzu — yerde 5 sn kalan, yakan ve yavaşlatan alan |

Her sınıfın bir **ikinci yeteneği** (C / sağ tık) ve her zaman açık bir **pasifi** vardır:

| Sınıf | İkinci Yetenek | Bekleme · Mana | Pasif |
|-------|----------------|----------------|-------|
| **Savaşçı** | Yer Sarsıntısı — sıçrayıp yere çakılır, 1,2 sn sersemletir, düşmanı üstüne çeker | 10 sn · 10 | Sarsılmaz Saf — %10 az hasar (yanında takım arkadaşı varsa %20), iki kat tehdit |
| **Büyücü** | Işınlanma — 4,5 kare ışınlanır, çıktığı yerde 3 sn yanan alev bırakır | 8 sn · 20 | Arkan Birikimi — her 4. ateş topu %50 güçlü ve geniş alanlı |
| **Okçu** | Tuzak — basan düşmanı ve yanındakileri 2 sn yere çakar, zehirler | 9 sn · 15 | Uzak Nişan — 6 karede %30'a varan mesafe hasarı |
| **Şifacı** | Kutsal Kalkan — canı en az olana 5 sn hasar emen kalkan | 10 sn · 25 | Şifalı Dokunuş — isabet eden ok canı en az olanı iyileştirir |
| **Haydut** | Sis Bombası — içindeki düşman ıskalar; sonraki vuruş kesin kritik | 14 sn · 14 | Fırsat Vuruşu — hazırlanan, toparlanan ya da sersemlemiş düşmana %40 fazla hasar |
| **Simyacı** | Buz Şişesi — alanı üşütür (Kırılma'yı hazırlar), zemin 2,5 sn buz tutar | 9 sn · 18 | Damıtma Artığı — alanlarında ölen düşman şifa ve mana veren buhar salar |

Simyacı'nın şişeleri düştüğü yerde patlar. 5. seviyede açılan ultimate'ler (F), rol
etiketleri ve yetenek metinleri de `shared/classes.ts` → `CLASS_SKILLS` içindedir.

---

## Katlar ve Canavarlar

- **Dört mod** (`shared/modes.ts`): **Sefer** (hikâye, 10 kat), **Sonsuz Derinlik** (kat sınırı yok, her üç katta rastgele boss, skor en derin kat), **Boss Koşusu** (beş boss art arda, arada dükkân), **Günlük Sefer** (o günün herkese aynı zindanı, zorluk Zor).
- **10 kat, 3 perde**: Yüzey (1–4), Derinlikler (5–7), Ateşin Kalbi (8–10). Kat adları ve hikâye `shared/lore.ts` içinde.
- **29 canavar türü** (aşağıdaki 17 + ikinci paket: Vebalı Hortlak ölünce veba bulutu bırakır, Gulyabani yerin altından arka safa çıkar, Lanetli Kafatası halkasındakileri güçlendirir, Minotor hat boyunca hücum eder ve duvara toslar, Derin Nişancı uzun nişan alır — vurunca bozulur, Zehir Nagası zehir gölü tükürür, Karanlık Çırak en iri dostunu kalkanlar, Ejder Soylu Çağırıcı ayağının altından alev sütunu çıkarır, Hiçlik Sülüğü bağ kurup mana emer, Kaos Dölü ölünce ikiye bölünür, Yutan sandık kılığındadır): sıçan, balçık, yarasa, iskelet, örümcek, goblin, zehirli mantar, hayalet, gargoyle, kara şövalye, fantom, lav balçığı; ayrıca kendine özgü davranışlı beş tür — Fitilci (koşup kendini patlatır), Kemik Büyücü (iskelet diriltir, büyüsü bölünebilir), Kalkanlı Muhafız (önden gelen hasarı keser, arkasına geç), Ayaz Ruhu (çevrende döner, yavaşlatır), Kor İblisi (ışınlanır, ateş topu atar).
- **Elitler** sekiz özellikten birini taşır (Zırhlı, Kan Emici, Barutlu, Hızlı, Çağırıcı, Ayazlı, Bölünen, Kalkanlı); boss'suz katlarda iki özellikli, adlı bir **şampiyon** çıkabilir.
- **Oda türleri**: hazine, dinlenme, tuzak, **Sunak** (üç kutsamadan birini seç, sefer boyunca kalır), **Meydan** (isteğe bağlı üç dalgalık arena, garantili ödül), **Şampiyon** odası.
- **Durum komboları**: üşümüş ya da donmuş hedefe fiziksel vuruş **Kırılma**, zehirli hedefe ateş **Patlama** yaratır — hangi sınıf tetiklerse tetiklesin.
- **9 boss**: Demirci Koruyucu (kat 3), Selvira — Örümcek Kraliçe (5), Taş Muhafız (7), Alev Şövalyesi (8), Karanmir (10, final); boss'suz katlarda dört **Bekçi** çıkabilir — Gorbak Reis (2), Morga Ana (4), Kirli Filiz (6), Azhar (9). Her boss can eşiklerinde faz değiştirir, takım büyüdükçe mekanikleri çoğalır, dövüş uzarsa öfkelenir. Boss Koşusu her durakta iki adaydan birini, Sonsuz Derinlik dokuzundan birini çıkarır.
- Düşman saldırıları üç aşamalıdır — hazırlık, vuruş, toparlanma. Vurulacak alan hazırlık sırasında zeminde görünür; alandan zamanında çıkan hasar almaz.

### Oyuncu Sayısına Göre Ölçek

| | Solo | 2 Kişi | 3 Kişi | 4 Kişi |
|---|:---:|:---:|:---:|:---:|
| Harita Boyutu | 48×48 | 56×56 | 64×64 | 72×72 |
| Canavar Çarpanı | 0,85× | 1,5× | 1,9× | 2,4× |

Kaynak: `server/dungeon/DungeonGenerator.ts`.

### Zorluk Kademeleri

Oda sahibi lobide (solo oyuncu sınıf seçiminde) belirler; yukarıdaki ölçeğin üstüne çarpılır.

| | Kolay | Normal | Zor | Kâbus |
|---|:---:|:---:|:---:|:---:|
| Canavar Canı | 0,8× | 1× | 1,25× | 1,55× |
| Canavar Hasarı | 0,75× | 1× | 1,25× | 1,5× |
| Altın / XP | 0,9× / 0,9× | 1× / 1× | 1,25× / 1,15× | 1,6× / 1,3× |
| Kadim Şard | 0,75× | 1× | 1,5× | 2,25× |
| Solo Can | 3 | 2 | 2 | 1 |

Kaynak: `shared/difficulty.ts`.

---

## Teknik Mimari

```
Tarayıcı (Next.js)          WebSocket           Sunucu (Node.js)
┌──────────────────┐       (Socket.IO)       ┌──────────────────┐
│  React UI        │ ◄──────────────────────►│  GameRoom        │
│  Canvas Renderer │    gerçek zamanlı       │  Monster AI      │
│  Input Manager   │    20 tick/sn           │  Collision       │
│  Sound Engine    │                         │  Dungeon Gen     │
│  Particle System │                         │  Loot System     │
└──────────────────┘                         └──────────────────┘
         │                                           │
     shared/types.ts  ◄── Ortak tip tanımları ──►  shared/types.ts
```

### Sunucu Otoritesi

Tüm oyun mantığı sunucu tarafında çalışır. Client sadece input gönderir ve state render eder — **hile önleme** için server-authoritative mimari.

- **Tick Rate**: 20 FPS (50ms aralık)
- **Input Throttle**: Client ~22fps (45ms) ile input gönderir
- **One-shot Actions**: Saldırı / yetenek / etkileşim ayrı socket event olarak gönderilir (kayıp önleme)
- **State Broadcast**: Her tick'te tam oyun durumu tüm client'lara yayınlanır

### Render Pipeline

Oyun HTML5 Canvas üzerinde pixel-art tarzında render edilir:

1. **Mantıksal Çözünürlük** — 480×270 (masaüstü), 360×240 (mobil)
2. **Offscreen Buffer** — Piksel artifact'larını önlemek için
3. **Render Katmanları** — Zemin → Çevre Dekor → Loot → Canavarlar → Mermiler → Oyuncular → Parçacıklar → Sis → UI
4. **Dinamik Aydınlatma** — Entity bazlı ışık (meşale, oyuncu, canavar, loot)
5. **Fog of War** — 3 durumlu (gizli / keşif / görünür)
6. **Kalite Otomatiği** — FPS izleme ile otomatik kalite ayarlama (Low / Medium / High)

### Görsel Sistem

- **Kahramanlar kodla çizilir** — altı sınıfın chibi figürleri, silahları ve portreleri Canvas yollarıyla vektör olarak çizilip ekran yoğunluğunda pişirilir (`ChibiHero.ts`, `HeroSprites.ts`, `PortraitRenderer.ts`)
- **Canavar ve boss görselleri** — açık lisanslı (CC-BY 4.0) boyama görseller, arka planı kaldırılmış; oyunda zıplama, nefes, saldırı hamlesi ve hasar parlaması koddan verilir (`EntityArt.ts`)
- **Zemin, duvar ve lav** — perde başına el boyaması CC0 dokular (`PaintedWorld.ts`), arka depo cihaz yoğunluğunda
- **Uyarlanır çözünürlük** — kalite kademesine göre 1×–3× çizim, kare süresi izlenerek düşürülür
- Künye: `public/art/CREDITS.md`

### Parçacık Sistemi

Pool bazlı parçacık motoru (768 öncelik önbellekli parçacık):

- **30+ efekt** — Hit spark, kan, büyü patlaması, ateş izi, zehir bulutu, ağ atışı, hayalet faz, boss slam...
- **Öncelik sistemi** — Ambient parçacıklar (düşük) combat'tan önce geri dönüştürülür
- **Fizik** — Yerçekimi, sürtünme, açı bazlı hız

### Zindan Üretimi

Her kat yedi düzenden biriyle üretilir (`shared/layouts.ts`, kat başına ağırlıklı seçim):

- **Odalar** (koridorlu klasik düzen), **Mağara** (hücresel otomat, kıvrımlı tüneller),
  **Büyük Salon** (sütunlu ana salon ve yan şapeller), **Dehliz** (labirent, çıkmazlarda sandık),
  **Adalar** (su ya da lav üstünde köprülerle bağlı odalar), **Halka** (boss katları),
  **Arena** (Boss Koşusu)
- Oda içleri de değişir: L, T, artı ve sekizgen odalar, sütunlar, alçak duvarlar
- Kapılar 1-2 karo; bağlantı her üretimde doğrulanır, gerekirse onarılır
- Boss odası, başlangıç odası, sandık ve merdiven yerleştirme; harita boyutu oyuncu sayısına göre

### Ses Motoru

Web Audio API tabanlı retro ses sentezleyici:

- Prosedürel ses efektleri (dalga formu sentezi)
- Sınıf bazlı saldırı sesleri (kılıç, ateş topu, ok)
- Cooldown / debounce sistemi (ses üstüste binmez)

---

## Proje Yapısı

```
dungeon-mates/
├── shared/
│   └── types.ts                 # Ortak tip tanımları, sabitler, istatistikler
├── server/
│   ├── index.ts                 # Socket.IO sunucu giriş noktası
│   ├── GameRoom.ts              # Oda yönetimi, oyun döngüsü, combat
│   ├── entities/
│   │   ├── Player.ts            # Oyuncu entity, sınıf yetenekleri
│   │   ├── Monster.ts           # Canavar durumu ve saldırı döngüsü
│   │   └── Projectile.ts        # Mermi fiziği, çarpışma
│   └── dungeon/
│       └── DungeonGenerator.ts  # Kat düzenleri (oda, mağara, salon, dehliz, ada, halka, arena)
└── src/
    ├── app/
    │   ├── page.tsx             # Landing page
    │   ├── game/page.tsx        # Ana oyun sayfası (tüm fazlar)
    │   ├── layout.tsx           # Root layout, fontlar, metadata
    │   └── globals.css          # Global stiller, animasyonlar
    ├── components/
    │   ├── game/
    │   │   ├── HUD.tsx              # HP, mana, minimap, combo sayacı
    │   │   ├── ClassSelect.tsx      # Sınıf seçim ekranı
    │   │   ├── TutorialOverlay.tsx  # Oyun içi tutorial
    │   │   ├── GameOverScreen.tsx   # Bitiş istatistikleri
    │   │   ├── ChatBox.tsx          # Oyun içi sohbet
    │   │   ├── WaitingScreen.tsx    # Sunucu bekleme ekranı
    │   │   └── ...                  # +18 diğer bileşen
    │   └── ui/
    │       ├── PixelButton.tsx      # Pixel-art buton
    │       └── PixelInput.tsx       # Pixel-art input
    ├── hooks/
    │   ├── useGameSocket.ts     # WebSocket bağlantı & event yönetimi
    │   ├── useGameLoop.ts       # Oyun döngüsü (requestAnimationFrame)
    │   └── useSound.ts          # Ses efekt yönetimi
    └── game/
        ├── renderer/
        │   ├── GameRenderer.ts      # Ana canvas render (~2.100 satır)
        │   ├── SpriteRenderer.ts    # Prosedürel sprite çizim (~2.600 satır)
        │   └── ParticleSystem.ts    # Parçacık motoru (~1.100 satır)
        ├── audio/
        │   └── SoundManager.ts      # Web Audio sentezleyici
        └── input/
            ├── InputManager.ts      # Klavye + gamepad girdi yönetimi
            └── TouchControls.ts     # Mobil joystick ve aksiyon tuşları
```


---

## Kurulum

### Gereksinimler

- Node.js 18+
- npm 9+

### Yerel Geliştirme

```bash
# Repo'yu klonla
git clone https://github.com/ahmetakyapi/dungeon-mates.git
cd dungeon-mates

# Bağımlılıkları kur
npm install

# Geliştirme sunucusunu başlat (client + server aynı anda)
npm run dev
```

Tarayıcıda aç: **http://localhost:3002**

Sunucu otomatik olarak `localhost:3001` üzerinde çalışır.

### Kontrol Betikleri

```bash
npx tsc --noEmit        # tip kontrolü
npm run check:lobby     # çok oyunculu lobi: başlatma, geç katılım, hazır olma
npm run check:classes   # altı sınıf: değerler, yetenek ağacı, yetenek ve ultimate, denge tablosu
npm run check:combat    # ayrıca: decals, hazards, revive, shop, modifiers, audio, boss
npm run check:content   # canavar kataloğu, zorluk, elit özellikleri, sunak/meydan/şampiyon, kombolar, sefer istatistikleri
npm run check:maps      # kat düzenleri: bağlantı, kapılar, oda türleri, duvara doğan yok
npm run check:modes     # dört mod: akış, 10'dan derin katlar, boss koşusu, günlük tohum
npm run check:smoke     # çalışan sunucuya karşı gerçek bir solo oyun (DM_SERVER ile port)
```

### Environment Variables

```env
NEXT_PUBLIC_WS_URL=http://localhost:3001   # WebSocket sunucu URL'i
PORT=3001                                   # Sunucu portu
ALLOWED_ORIGINS=*                           # CORS izinleri (production'da domain belirt)
```

---

## Deploy

### Frontend — Vercel

```bash
npm run build
```

Vercel'de environment variable olarak `NEXT_PUBLIC_WS_URL` değerini backend sunucu adresine ayarla.

### Backend — Render / Railway / VPS

```bash
npm run build:server
npm run start:server
```

> **Render Free Tier**: Sunucu uykuya geçebilir (~30–50sn). Oyun, sunucu uyanana kadar animasyonlu bekleme ekranı gösterir (ipuçları, ilerleme çubuğu, zindan animasyonu).

Environment variable olarak `ALLOWED_ORIGINS` değerini frontend domain'ine ayarla.

---

## Tech Stack

| Katman | Teknoloji | Amaç |
|--------|-----------|------|
| Framework | Next.js 14 (App Router) | SSR, routing, build |
| Gerçek Zaman | Socket.IO 4.7 | WebSocket multiplayer |
| Render | HTML5 Canvas | Pixel-art oyun render |
| UI | React 18 + Framer Motion | Animasyonlu arayüz |
| Stil | Tailwind CSS 3.4 | Responsive tasarım |
| Ses | Web Audio API | Prosedürel ses sentezi |
| Dil | TypeScript 5.4 (strict) | End-to-end tip güvenliği |
| ID | nanoid | Benzersiz entity kimlikleri |

---

## Özellikler

- **Gerçek Zamanlı Co-op** — 2–4 oyuncu, oda kodu ile anında bağlantı
- **Davet Bağlantısı** — Bağlantıyı açan arkadaş ismini yazıp doğrudan odaya katılır
- **Solo Mod** — Tek başına oyna; can sayısı zorluğa göre 3, 2 ya da 1
- **Prosedürel Zindanlar** — Her oyun benzersiz harita
- **29 Canavar + 9 Boss** — Her birinin önceden belli olan kendi tehlikesi; bosslarda evreler
- **6 Kahraman Sınıfı** — Benzersiz yetenekler ve oyun tarzları
- **Dört Zorluk Kademesi** — Kolay'dan Kâbus'a; üstüne oyuncu sayısına göre otomatik ölçek
- **Görseller** — kodla çizilen kahramanlar, boyama canavarlar ve dokular
- **Bot Yoldaşlar** — 3'e kadar bot; rolünü bilir, seni izler, düşeni kaldırır
- **Silahlar** — 18 silah, her birinin kendi etkisi; düşer, dükkânda satılır
- **Beş Mod** — Sefer, Sonsuz Derinlik, Boss Koşusu, Günlük ve Haftalık Sefer
- **Günlük ve Haftalık Mücadeleler** — rütbe, unvan, seri ve başarımlar
- **Dinamik Aydınlatma** — Entity bazlı ışık ve gölge sistemi
- **Parçacık Efektleri** — 30+ efekt, 768 parçacık havuzu
- **Mobil Destek** — Dokunmatik kontroller, responsive UI
- **Gamepad Desteği** — Xbox / PlayStation controller uyumluluğu
- **Oyun İçi Sohbet** — Gerçek zamanlı takım iletişimi
- **Fog of War** — Keşif bazlı görünüm sistemi
- **Loot Sistemi** — 5 farklı drop, sınıf bazlı denge
- **Seviye Atlama** — XP sistemi, stat büyümesi
- **Boss Savaşı** — Özel mekanikler, sahne efektleri
- **Sunucu Otoritesi** — Hile önleme mimari
- **4K Destek** — 3xl / 4xl breakpoint'ları ile ultra geniş ekran uyumu

---

<p align="center">
  <sub>Ahmet Akyapı tarafından geliştirilmiştir.</sub>
</p>
