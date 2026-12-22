# Dungeon Mates — Claude Code Proje Kılavuzu

Tarayıcıda 2-4 oyunculu (solo da açık) co-op pixel-art zindan oyunu: Zephara'nın
10 katına inip Kral Karanmir'e ulaşmak. Arayüz Türkçe.

**Yarım kalan işler ve son denetim puanları: `docs/ACIK-ISLER.md`** — yeni oturum oradan devam eder.

Bu dosya her oturumda yüklenir ve kısa tutulur: çalışma döngüsü, kurallar, harita, "nasıl eklenir" dizini,
test akışı. Sistemlerin ayrıntısı `.claude/rules/<konu>.md` dosyalarında (ilgili dosya okununca kendiliğinden
yüklenir; elle de okunabilir), adım adım işler `.claude/skills/<ad>/SKILL.md`'de.

## Çalışma Döngüsü

1. **Bağlam**: `docs/ACIK-ISLER.md` (yarım işler), sonra işin `rules/` dosyası ve varsa skill'i. Kodda bir sistemin
   bütün dokunuşları köşeli etiketle işaretli (`[coop]`, `[dash-glide]`, `[clean-urls]`…): `grep -rn "\[etiket\]"`.
2. **Sıra**: veri ve sayı `shared/` → kural `server/` (kendi Director/Effects dosyası) → görünüm `src/` (durum farkından).
3. **Doğrula**: her değişiklikten sonra `npm run check` (tip + ölü kod + belgeler + bütün sunucusuz denetimler). Kırmızıyı
   yeşile bant gevşeterek değil sayıyı ya da kodu düzelterek çevir; tohum değişince oynayan bir bant ölçümü birkaç tohumla
   yap (`FIGHT_SEED`, `BOT_RUNS`…), ortalamayı banda koy.
4. **Belge**: davranışı değiştiren her commit ilgili `rules/` dosyasını da günceller (sahibinin sözü ve tarihiyle, kısa).
   `check:docs` belgelerdeki yolların, komutların ve denetim listesinin koda uyduğunu sınar.
5. **Temizlik**: ölü kodu yoruma alma, sil (`noUnusedLocals` açık, `check:dead` = knip). Eski adres/kayıt anahtarı
   okunmaya devam eder (yönlendirme, eski anahtarı da oku); kod içi uyumluluk katmanı bırakma.
6. **Yayın**: `release` skill'i (doğrula → commit → dal → `main` → Vercel/Render). Sahibine Türkçe, kısa rapor:
   ne değişti, ne doğrulandı, ne kaldı.

## Yanıt dili

Sahibine yazılan bütün yanıtlar, ara bilgilendirmeler ve özetler **Türkçe**; İngilizce dönüş yapılmaz
(7 Aralık 2026, sahibinin kalıcı kuralı).

## Commit yazarı

Commitler her zaman `Ahmet Akyapı <ahmetakyapii@gmail.com>` adına atılır;
yazarı yalnızca "Claude" olan commit atılmaz. Claude, mesajın sonundaki
`Co-Authored-By: Claude …` satırıyla ortak yazar olarak görünür. Oturum
başında, ilk committen önce:

```bash
git config user.name "Ahmet Akyapı"
git config user.email "ahmetakyapii@gmail.com"
```

Bu kural sahibinin tüm repolarında geçerli (9 Ekim 2026).

## Yığın

- Next.js 16 App Router (Turbopack) + React 19 + Framer Motion + Tailwind 3.4 (`dm-*` renkleri) · Lenis yalnız landing'de
- Socket.IO 4.7 sunucusu (`server/`, tsx) — **server authoritative**, istemci yalnız çizer
- Canvas 2D · kahramanlar, silahlar, efektler kodla çizilir (vektör chibi `ChibiHero.ts`, pişirme ve önbellek `HeroSprites.ts`); canavar/boss
  görselleri ve zemin/duvar dokuları açık lisanslı boyama görseller (`public/art/`, künye `public/art/CREDITS.md`,
  yükleyiciler `renderer/EntityArt.ts`, `renderer/PaintedWorld.ts`) · Web Audio synthesizer (sample yok)
- TypeScript strict, ID'ler `nanoid`
- Yayın: istemci Vercel, oyun sunucusu Render (ikisi de `main`'den); liderlik Neon Postgres

## Komutlar

```bash
npm run dev            # server :3001 (tsx watch) + client :3002 (next dev, Turbopack)
npm run build          # Next production build
npm run build:server   # tsc -p tsconfig.server.json → dist/server
npm run start:server   # node dist/server/index.js
npm run check          # hızlı denetim: tip + ölü kod + belgeler + bütün sunucusuz denetimler (paralel, ~30 sn)
npm run check:full     # + yavaş benzetimler: bots, bossfight, duelsim, power (~1 dk)
npm run check:live     # kendi sunucusunu açıp uçtan uca smoke + co-op (~2 dk)
npm run check -- maps boss   # yalnız adı verilenler; tek betik: npm run check:<ad>
npm run tour -- --scenes fight,boss --devices desktop,phone --out <dizin>   # ekran turu: görüntü + yerleşim ölçümü
```

İstemci sunucuyu `NEXT_PUBLIC_WS_URL`'den bulur (varsayılan `http://localhost:3001`). Sunucuyu belli bir
katta/modda açmak için `DM_*` değişkenleri: `.claude/rules/dev-env.md`.

## Test Akışı

| Ne zaman | Komut |
|---|---|
| Her değişiklikten sonra | `npm run check` (tip, ölü kod ve belge denetimi dahil; yalnız ilgili betik için `npm run check:<ad>`) |
| Dengeye dokununca (can, hasar, süre, tılsım, boss, eğri, bot) | `npm run check:full` |
| Socket olayı, oda akışı, yeniden bağlanma değişince | `npm run check:live` |
| Yayından önce | `npm run check:full` + `npm run build` + `npm run tour` ile ekran turu (masaüstü + telefon) → `release` skill'i |

Denetimler: `account · audio · boss · bossfight · bots · camera · challenges · classes · combo · content · coopsys · core · crowd ·
dead · decals · docs · duel · duelsim · enemies · events · floors · frames · guard · hazards · keybind · leaderboard · lobby · maps · modes ·
modifiers · power · puzzles · resume · revive · shop · styles · training · weapons` (+ canlı `smoke`, `coop`; tip `types`). Hepsi aynı biçimde yazar
(`ok` / `FAIL` satırları, son satır `PASS <ad> — N denetim`), `Math.random` tohumludur. Betik yazma
sözleşmesi: `.claude/rules/testing.md`. Bant geçmiyorsa bandı değil sayıyı düzelt (`balance-change`).

## Kesin Kurallar

**Mimari**
- **Server authoritative** — combat sonucu istemcide ASLA hesaplanmaz. İstemci durum farkından görsel/ses türetir;
  bu türetmeler için ayrı socket olayı açılmaz.
- **Tek socket**: `useGameSocket.ts` dışında socket oluşturma.
- **`src/` içinden `server/` import etme** — yalnız `shared/`.
- Yeni sistem kuralları kendi `server/<Ad>Director.ts` / `*Effects.ts` dosyasında; `GameRoom.ts`'e yalnız etiketli
  kanca (`[coop]`, `[nav]`, `[spacing]`, `[threshold]`, `[leaderboard]`, `[balance]`…).

**Sayılar ve metin `shared/`'da**
- Magic string/number yerine `shared/`'daki union/sabitler; denge sayıları `*_TUNING` tablolarında, bileşende sayı yok.
- Zorluk/kat/takım çarpanı bileşene elle yazılmaz; kat ilerleyişi `shared/modes.ts`'ten ("10" elle yazılmaz).
- Kat adı, boss adı, hikâye metni yalnız `shared/lore.ts`'ten okunur (bkz. Türkçe Metin).

**Performans**
- Render döngüsünde allocation yok (`new`, spread, `map`, `filter` yasak); sunucu sıcak döngüsünde de.
- Particle havuzunu bozma (`ParticleSystem.ts` → `MAX_PARTICLES` sabit havuz + free list); efektler sabit havuzlu (`CombatFx`).
- Tek `requestAnimationFrame` döngüsü (`useGameLoop`) — ikincisini açma.
- Canvas context'i her karede yeniden alma — cache'le.

**TypeScript**
- `as unknown as T` kullanma (mevcut iki istisna: `useGameLoop.ts` TouchControls, `lib/haptics.ts`).
- Kullanılmayan yerel/içe aktarım derlemeyi kırar (`noUnusedLocals`); dinamik `import()` ile yüklenen dışa aktarım
  `/** @public */` ile işaretlenir (knip görsün).
- Yeni entity ID → `nanoid()`.

**Socket.IO**
- Transport polling-first → websocket upgrade (mobil güvenilirlik); istemci ve sunucu aynı sırada.
- İstemci: 10 reconnect denemesi, 15 sn timeout, `visibilitychange` handler.
- `useEffect` içindeki her listener cleanup'ta kaldırılır (`socket.off`).
- Durum `game:frame` akışıyla gider (keyframe + delta, `shared/state-frame.ts`, `server/StateStream.ts`).

## Türkçe Metin

- Bütün arayüz metni Türkçe. Başlıklar Title Case, sonda nokta yok (soru işareti kalır), tek kelimelik başlık yok;
  başlık üstüne eyebrow/kicker yok. Küçük etiketler normal harf (büyük harfe çevirme yok: `.dm-label`, oyun içi `Button`),
  ≥12,5px; gövde ≥16px. Metin taşmaz, kırpılan metnin tamamı başka yerde okunur (ör. Keşif Defteri; koddaki adı Kodeks/`codex`).
- **Anlatının tek kaynağı `shared/lore.ts`**: perdeler (Yüzey 1-4, Derinlikler 5-7,
  Ateşin Kalbi 8-10), kat adları, boss replikleri, prolog/epilog, tüccar. Kat adı,
  boss adı ya da hikâye metni bileşene elle yazılmaz, oradan okunur. Kralın adı
  **Karanmir**, enerjinin adı **Ateş-i Kadim** (eski "Mor'Khan" / "İlk Ateş" adları
  kaldırıldı). Evrenin uzun anlatımı `STORY.md`. Oyuncuya sefer içi build "Tılsım", meta katman "Kadim Kalıntılar".
- Ton ve yazım kuralları: `story-text` skill'i.

## Harita

```
shared/        Server ↔ client'ın TEK ortak noktası. types.ts hepsini yeniden dışa aktarır.
               constants (TICK_RATE 20), classes, monsters, combat, bosses, relics, weapons, lore, modes…
server/        index.ts (Socket.IO), GameRoom.ts (oyun döngüsü, oda), *Director.ts (sistem kuralları),
               entities/ (Player, Monster, EnemyAI, ContentAI, BossAI, BossSignatures, BossPoise, MonsterNav, Projectile),
               dungeon/ (DungeonGenerator, SecretRooms), BotController, StateStream
src/app/       page.tsx (landing), game/page.tsx (oyun), leaderboard/, profile/, api/runs, credits/, OG görselleri
src/components/game/     Oyun içi ekranlar ve HUD (hud/, coop/, challenges/, codex/, floors/, ui/)
src/components/landing/  Landing.tsx (kök), sections/, landing-data.ts, scene/, motion/
src/hooks/     useGameSocket (tek socket), useGameLoop (tek rAF), useSound
src/game/      renderer/ (GameRenderer, Camera, EntityArt, ChibiHero, CombatFx, *Fx…), audio/ (SoundManager,
               cues, engine/, music/), input/ (InputManager, TouchControls)
src/lib/       yerel kayıtlar (*-store.ts), profil, liderlik, ipuçları
scripts/       check:* betikleri, lib/check.ts, run-checks.ts, görsel sayfalar, perf-bench
```

| Sistem | Ana dosyalar | Ayrıntı | Denetim |
|---|---|---|---|
| Çizim, kamera, görseller | `src/game/renderer/` | `rules/rendering.md` | `frames`, `decals`, `camera` |
| Hamleler, zincir, yer alanları | `shared/moves.ts`, `server/CombatMoves.ts` | `rules/combat.md` | `combo`, `core` |
| Sınıflar, silahlar | `shared/classes.ts`, `shared/weapons.ts` | `rules/classes-weapons.md` | `classes`, `weapons` |
| Tılsımlar, build, güç eğrisi | `shared/relics.ts`, `server/RelicEffects.ts` | `rules/build-relics.md` | `power`, `bossfight` |
| Canavarlar, zorluk, kat eğrisi | `shared/monsters.ts`, `server/entities/EnemyAI.ts` | `rules/monsters.md` | `content`, `enemies`, `crowd` |
| Bosslar, Bekçiler | `shared/bosses.ts`, `server/entities/Boss*.ts` | `rules/bosses.md` | `boss`, `bossfight` |
| Odalar, bulmaca, kat, olay, küre | `shared/rooms.ts`, `puzzles.ts`, `floors.ts` | `rules/world.md` | `maps`, `puzzles`, `floors`, `events` |
| Modlar, ilerleme, Kodeks, liderlik | `shared/modes.ts`, `challenges.ts`, `progression.ts` | `rules/modes-progression.md` | `modes`, `challenges`, `leaderboard` |
| Oda akışı, botlar, takım | `shared/coop.ts`, `server/CoopDirector.ts` | `rules/coop.md` | `coopsys`, `bots`, `revive`, `lobby` |
| HUD ve oyun ekranları | `src/components/game/` | `rules/hud.md` | tarayıcı |
| Ses ve müzik | `src/game/audio/` | `rules/audio.md` | `audio` |
| Landing | `src/components/landing/` | `rules/landing.md` | tarayıcı |
| Geliştirme değişkenleri | `server/GameRoom.ts` | `rules/dev-env.md` | — |

## Nasıl Eklenir (skill dizini)

| İstek | Skill |
|---|---|
| Yeni canavar (istatistik, saldırı, YZ, havuz, ad, görsel, ses) | `add-monster` |
| Yeni boss ya da Bekçi (faz, imza, denge çubuğu, anlatı, müzik, giriş) | `add-boss` |
| Yeni tılsım, set bonusu, silah evrimi | `add-relic` |
| Yeni silah | `add-weapon` |
| Yeni sınıf | `add-class` |
| Yeni oda türü ya da bulmaca | `add-room-or-puzzle` |
| Yeni oyun modu | `add-mode` |
| Yeni HUD parçası, bildirim, çip, kart | `add-hud-element` |
| Yeni ses efekti, ses ipucu ya da müzik teması | `add-sound` |
| Sayı değiştirme, "çok kolay/zor", boss süresi | `balance-change` |
| Hikâye, replik, kat adı, arayüz metni | `story-text` |
| Doğrulama, commit, push, canlıya alma | `release` |
| Tuvalde yeni efekt / çizim, kare bütçesi | `render-canvas` |
| Yeni socket olayı, durum alanı, yeniden bağlanma | `netcode` |
| React/Next bileşeni, sayfa, App Router | `nextjs-ui` |
| Ekranlara gözle bakma, görsel denetim, telefon taşması | `visual-audit` |

Skill yoksa: önce ilgili `rules/` dosyasını oku, `shared/`'da veriyi ekle, sunucuda kuralı, istemcide durum
farkından görünümü; sonra ilgili denetime bir `check(...)` satırı ve `npm run check`.

## Ajanlar ve koruma

`.claude/agents/`: `screen-reviewer` (ekranları gezip bulgu yazar), `verifier` (denetimleri koşar, kuralları diff'e karşı okur, geçti/kaldı
der), `balance-designer` (benzetimle ölçer, tek sayı değiştirir). İlk ikisi kod yazmaz. `.claude/settings.json` + `.claude/hooks/git-guard.mjs`
commit yazarını, mesaj biçimini, sahnedeki sırları ve zorla göndermeyi komut çalışmadan sınar.

## Commit Formatı

```
<tip>: <kısa açıklama>      # tip: feat, fix, style, refactor, docs, chore, perf, balance
```

Mesaj Türkçe; gövdeden sonra boş satır ve ortak yazar satırı (`Co-Authored-By: Claude …`). Küçük düzeltmeler ayrı ayrı yayınlanmaz, sıradaki bütün yayına toplanır; birkaç mantıksal commit yeter.
Doğrulama → commit → dal → `main` → Vercel/Render kontrolü sırası `release` skill'inde.
