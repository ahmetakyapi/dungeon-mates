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
kaldırma); aynı sesten en çok `MAX_SAME` ses çalar (sürü yığılmaz). Liderlik sırası `playRankSting`. Sınıf tekniklerinin adı yazılınca kendi tınısı (`playTechStrike`: impact, blade, whoosh,
pierce, frost, steam; eşleme `GameClient` → `TECH_SOUND`; eskiden "Blok" sesi çalıyordu).
Saldırı telegrafı sesi (`TelegraphWatcher`): yerel kahramanı hedef alan ağır vuruşun (`[heavy-tell]`, 10 Ara 2026,
`isHeavyTell`) kendi sesi `telegraphHeavy` (iki alçak uyarı vuruşu, yükselen hırıltı, inişte sert çatlama; aynı anda bir tane), arkadaşa
gelen ya da sıyırma vuruşu eski tek yükselen ton.
Fitil bipi (`[blast-read]`, 10 Ara 2026, sahibi: "patlayacak şeyler … daha iyi olmalı"): yanan
fitilci ve yerel kahramana yakın (şekil + `BLAST_READ.beepReach` karo, damgada her zaman) kurulan bomba/damga yanıp sönmenin her vuruşunda
kısa bip çalar (`fuseTick`, `playFuseTick`: sona doğru tizleşir; aynı anda en çok 2); fitilcinin kendi patlaması `dangerImpact` (blast),
fitil yanarken öldürülen patlamaz. `check:audio` → bipler hızlanır, öldürülen sessiz, son tick'te kaybolan patlar.
Takım sesleri `SoundManager.syncCoop`. Değişiklikten sonra `npm run check:audio`.

**Seslendirme yok** (8 Ara 2026, sahibi): tarayıcı konuşma sentezi (eski narrator modülü, Web Speech) kaldırıldı; robotik
okuyuş anlatıyı bozuyordu. Filmler, perde kartı, boss girişi ve düşüş kartı yalnız altyazıyla, okuma süresiyle ilerler. Geri getirme.

**Nefes alan müzik** (`[music-breath]`, 10 Ara 2026, sahibi: "müziği değiştir çok sinir bozucu dendi bir tık iyileştir"): perde ve
menü temaları melodiyi her geçişte çalıyordu, aynı ~50 sn'lik ezgi bütün kat boyunca dönüyordu. Artık her iki geçişten birinde melodi
susar (pad, bas ve arpej taşır; `sequencer.ts`, boss temaları susmaz). Testere sesli melodi (`lead_saw`) daha yumuşak süzgeçli ve kare
katmanı az, Kor Yürüyüşü ve Alev Yemini'nde bir ton alçak ve kısık; Alev Yemini'nin on altılık zili sekizliğe indi; lobi yoğunluğu
0,45 → 0,3 (çalkalayıcı ve tam davul yok); müzik veri yolu efektlerin bir tık altında (×0,85). Denetim `check:audio` → melodi ikinci
geçişte susar, boss'ta sürer.

- 24 Ara 2026: dükkânda satın alma altın sesi, Tezgâhı Yenile düğme sesi verir (sessizdi); son oda temizlenip boss kapısı açılınca kapı sesi; mana yetmeyen basışta kısa ret sesi (`playDeny`).
- 24 Ara 2026: Taht Muhafızı'nın mızrak hamlesi (`spearThrust`) ve Yıldız Ruhu'nun Çöken Yıldızı (`starCollapse`, yalnız çekirdek dairesi kurulurken bir kez) kendi ipucunu aldı; ödünç sesle (zincir atışı, genel tehlike) çalıyorlardı.
