---
paths:
  - "shared/relics.ts"
  - "server/RelicEffects.ts"
  - "src/components/game/BuildPick.tsx"
  - "src/components/game/BuildSheet.tsx"
  - "src/game/renderer/RelicFx.ts"
  - "scripts/power-curve.ts"
  - "scripts/bossfight-sim.ts"
---

# Tılsımlar (sefer içi build) ve güç denetimleri

Ekleme adımları `add-relic`, sayı değiştirme `balance-change` skill'i.

**Tılsımlar / sefer içi build** (`shared/relics.ts`, kodda `relic`; "Kadim Kalıntılar" meta
katmanıyla karışmasın diye oyuncuya "Tılsım"): 41 tılsım, dört nadirlik, dokuz etiket (ateş,
buz, zehir, kritik, çağrı, kalkan, hız, mana, yoldaş). Aynı etiketten 2 ve 3 ayrı tılsım set
bonusu açar (`SET_BONUSES`; üçten fazla tılsımda her fazlası üçlü bonusun sayısal kısmını bir kez daha
verir — `SET_DEPTH_PER_EXTRA`, kalkan hariç), silah + tılsım silahı evriltir (`EVOLUTIONS`, 7). Seviye atlamak
ve tılsım ödülleri (hazine/şampiyon şansla, boss her zaman, sunak şansla, dükkân) aynı "üçten
birini seç" teklifidir: `GameState.buildOffers[id]` (kartlar `t:` ustalık, `r:` tılsım ya da
derece, `b:` lütuf), `player:pick_card` / `player:reroll_cards`. Teklif sunucuda bekler, oyun
durmaz; istemci (`game/BuildPick.tsx`, hareketi kesmeyen üç kartlık şerit, 1/2/3 · 4 yeniden çek) yakında canavar
yoksa açar, dövüşte HUD'da çip (B); yerleşim `.claude/rules/hud.md` → Kart şeridi.
Bütün etkiler `server/RelicEffects.ts`'te (GameRoom'da yalnız kanca); botlar
`botPickCard`. Görünüm: `renderer/RelicFx.ts` (ruhlar, evrim halesi), `BuildSheet` (tılsım,
derece, set ilerlemesi, Sınıf Uyumu).

**Sınıf Uyumu** (`CLASS_RESONANCE`): her sınıfın kitine uyan etiket
çifti/üçlüsü (Savaşçı buz+kalkan, Haydut zehir+kritik, Okçu kritik+hız, Büyücü ateş+buz (+kritik derinlik),
Simyacı ateş+zehir, Şifacı çağrı+mana+yoldaş — en az 2'sinde) her biri `RESONANCE_TAG_NEED` (3) tılsıma
ulaşınca açılır; etki `RESONANCE_BASE_SCALE` + fazla tılsım başına `RESONANCE_DEPTH_PER_EXTRA` ile derinleşir
(`computeBuild(relics, boons, cls)`). Teklif uyumu (`offerAffinity`): elde olan etiketler, sınıfın Uyum
etiketleri ve taşınan silahın evrim tılsımı daha ağır çekilir (`tagAffinity`, `classAffinity`,
`evolutionAffinity`). Sayılar `BUILD_TUNING` / `RELIC_TUNING`.

## `check:power` neyi bağlar

Değişiklikten sonra `npm run check:power` (veri + akış + 1-4 oyuncu × 4 zorluk güç eğrisi + tek tılsım sınırı; boss süreleri —
model `check:bossfight`'a kalibre: 4 kişi ara boss 54-110 sn, Bekçi 40-110, final 120-180 ve en uzun ara boss'un ≥1.3 katı;
Kolay eğrisi hafifçe yükselir; kaçmayan/yerinde duran takım
boss'ta canının ≥ yarısını kaybeder —, tek vuruşta ölmeme, beceri — tek kişi Normal oda kaybı 1-3. katta %4-12 (alt sınır %6 idi; tek kişinin 1-2. katı `SOLO_MOB_ATTACK_BY_FLOOR` ile bilerek yumuşadı),
8-10. katta %15-25, kaçan oyuncu ≤0.6×, 2. kat sıçraması yok —,
sınıf gücü ortalamanın 0.85-1.15'i (şifa desteği dahil), odaklı (Uyum planlı) build plansız build'e göre 10. katta
ortalama ≥1.25×, her sınıf ≥1.15× güç; teklif uyumu; pürüzsüz eğri — oda kaybı kat kat düşmez (≤%15), uçurum
≤1.6×, 10. kat 1. kattan belirgin sert, 4 kişi tek kişinin ±%35'inde, TTK kat arası ≤1.6×).
`POWER_VERBOSE=1` sınıf ayrıntısını ve odak dökümünü yazar.
**Boss temposu kalibrasyonu** (10 Ara 2026, `[boss-hp-cut]`, sahibi: "boss canı çok fazla tutarlı şekilde iyileştir"):
takım boss canı düşünce `MODEL.bossPartyPace` (2 ve 4 kişi, kat başına; model ÷ gerçek süre) `check:bossfight`'ın üç
`FIGHT_SEED` ortalamasına yeniden oturtuldu — eski satır 2 kişi finali 126 sn modelliyordu, gerçek 192 sn. Bantlar değişmedi.
**Sınıf teknikleri** (10 Ara 2026): model teknikleri temel hasara pay olarak sayar (`techBonus`, `MODEL.tech`): Arkadan Vuruş
sırttan vuruş payı 0,3, Sıçrama Atışı 4 sn'de bir takla (deler, kalabalığa da), Kalkan İtmesi kalkan açık Bitiriş payı 0,25,
Arkan Mızrağı büyük atışların yarısı tek hedefte, Kutsanmış Oklar beklemenin 40/300'ü; Erime durum kombosu, Donmuş Asit ve Vur-Kaç
denetim/tempo, sayılmaz. 1000/3000/5000 tabanlarında 114/114.
**Örneklem** (6 Ara 2026'da büyütüldü): oyuncu sayısı başına 64 kat tohumu (`PF_SEEDS`), eğride sınıf başına 12 yürüyüş
(`PF_WALKS`, XP ±%15 ve tılsım teklifi evresi yayılır), sınıf tablosunda takım boyu başına 8 (`PF_CLASS_SEEDS`), Sınıf Uyumu
16 yürüyüşte ≥ 2/3 (eski "4 sabit yürüyüşün 3'ü" Büyücü için yazı-turaydı: gerçek oranı %69-81). Eski 6 × 6 örneklemde değişmemiş kod
başka tohum tabanında 6-10 denetimden düşüyordu. Bir ayarı en az üç tabanda dene: `PF_SEED_BASE=1000`, `3000`, `5000` (~15-20 sn).

## `check:bossfight` neyi bağlar

**Gerçek boss dövüşü**: `npm run check:bossfight`
(`scripts/bossfight-sim.ts`, gerçek GameRoom; takım kat seviyesi/tılsımıyla boss ya da Bekçi odasına konur, "insan" da
bir BotController'la oynar) — bağlayıcı bantlar: 4 kişi Normal ara boss + Bekçi 60-110 sn, final 120-180 sn, 4 kişinin
süresi 1-2 kişinin ±%35'i, 2. kat Bekçi'si koşuların çoğunda takımı silmez; Bekçi 4 kişide 40-110 sn. **Takım baskısı**:
4 kişi Normal hikâye boss'unda (3. kattan; tabloda olmayan katlar `FIGHT_PRESSURE_FLOORS`, varsayılan 3,5,7,8,10) takım
ortalama canının ≥ %30'unu kaybeder, tablodaki her 4 kişilik dövüşte (3. kattan, Bekçi dahil) en çok %100'ünü (final %150) — can
kaybı kat kat düzgün artar (ayar `BOSS_PARTY_PACE`); süre bantları orada da geçerli. **Tek kişi taraması**
(bot yok, 2-10. kat × 32 sabit tohumlu koşu; 16 koşuda 1/8 bandı oran değil yazı-turaydı): silinme — can hakları dövüşte tükendi — kat başına ≤ 1/8 (≤ 4/32), süre 40-110 sn
(final 90-180); yerinde duran tek kişi (yürümez, takla atmaz) 2-5. katta koşuların ≥ %35'inde, 6-10. katta ≥ %65'inde (kat başına 16 koşu, `FIGHT_STILL_RUNS`)
silinir ve ≥ 2,5× can kaybeder; boss'a sarılan savaşçı (4 kişi, 6/8/10. kat, `FIGHT_HUG_RUNS` 4, `FIGHT_HUG_FLOORS`) ilk 60 sn'de
azami canının ≥ %75'i kadar hasar alır (Yakın Nabız) (`FIGHT_RUNS` 8, `FIGHT_LEVEL` / `FIGHT_RELICS` deneme için seviye/tılsım, `FIGHT_PRESSURE_FLOORS`, `FIGHT_FLOORS`, `FIGHT_PARTIES`, `FIGHT_SOLO_RUNS`, `FIGHT_SOLO_FLOORS`, `FIGHT_STILL_RUNS`, `FIGHT_VERBOSE`).
Boss sayılarını değiştirince bunu da koş.

**Arena modlarında tılsım** (`[training]` `[duel]`, 10 Ara 2026): `RelicEffects.removeRelic` (bir kademe geri), `rebuild` (sınıf
değişince yığını yeniden kurar ya da siler), `autoResolve` (bekleyen seviye kartlarını bot gibi seçer: düello başı seviye 6).
Düelloda dinamik müttefik süzgeci `host.allies` (aura, paylaşılan küre, şifa yalnız kendi takımına).
