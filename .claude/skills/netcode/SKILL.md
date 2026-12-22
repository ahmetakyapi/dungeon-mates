---
name: netcode
description: Socket.IO olayı eklerken, oda/lobi akışını, durum yayınını (game:frame), yeniden bağlanmayı ya da useGameSocket'i değiştirirken kullan. Tip güvenli olay sözleşmesi, sunucuda doğrulama ve hız sınırı, director'a devretme, istemci dinleyici temizliği, delta yayını ve check:live.
---

# Ağ ve socket olayları

Arka plan: `.claude/rules/coop.md` (oda akışı, botlar, takım olayları). Sunucu otoriter: istemci yalnız niyet gönderir
(girdi, seçim), sonucu sunucu hesaplar ve durumla yayar.

## Önce: olay gerekiyor mu?

Görsel ve ses için olay açılmaz — istemci `GameState` farkından türetir. Olay yalnız **oyuncu niyeti** (istemci → sunucu) ya da
durumda yaşamayan **tek seferlik duyuru** (sunucu → istemci: `game:run_event`, `game:floor_note`, `game:run_summary`) içindir.
Takım etkileşimi tek olaydan geçer: `coop:action` (`ping` · `emote` · `roll` · `vote` · `give`) — yeni tür oraya eklenir.

## Yeni istemci olayı

1. Tip `shared/events.ts` → `ClientEvents`:

```ts
'player:pick_path': (data: { path: FloorPathId }) => void;
```

2. Sunucu `server/index.ts` — hız sınırı, oda, yükü **doğrula**, sonra odaya devret:

```ts
socket.on('player:pick_path', guard('player:pick_path', (data) => {
  if (!checkRateLimit(socket.id)) return;
  if (!currentRoomCode) return;
  const room = rooms.get(currentRoomCode);
  if (!room) return;
  room.handlePickPath(socket.id, asRecord(data).path);   // unknown kabul eder, içeride doğrular
}));
```

   `[guard]` (`server/SocketGuard.ts`, 11 Ara 2026 denetimi): her işleyici `guard(...)` ile sarılır, bir olaydaki hata
   yalnız günlüğe gider. Yük her zaman güvenilmez: `null`, sayı, dizi, metin gelebilir — parametrede yapı bozma
   (`({ x }) =>`) yok, `asRecord(data)` kullanılır. Sayı alanı `Number.isFinite` ve aralıkla süzülür (`player:input`
   → `sanitizeInput`; sayı olmayan `dx` tick'te NaN konum üretip odayı bütün takım için düşürüyordu). Odaya yayılan
   seli olan olaya genel sınırın üstüne `TokenBucket` (sohbet: 5 mesaj, sonra saniyede bir). Denetim: `npm run check:guard`.

3. `GameRoom.handleX(socketId, raw: unknown)` yükü `shared/` doğrulayıcısıyla süzer (`isGameModeId`, `sanitizeCurses` örnekleri),
   kuralı ilgili director'a verir (`FloorDirector`, `CoopDirector`…). GameRoom'da yalnız kanca.
4. İstemci gönderimi `src/hooks/useGameSocket.ts`'in döndürdüğü fonksiyonla; bileşen socket'e doğrudan dokunmaz.

## Yeni sunucu duyurusu / durum alanı

- Durumda yaşayabiliyorsa olay değil `GameState` alanı (`shared/entities.ts`); kayıt koleksiyonuysa `shared/state-frame.ts` →
  `FRAME_RECORD_KEYS`'e girer (kimlik bazlı delta). Tek kişide anlamsız alanı gönderme (`GameState.coop` örneği).
- Duyuru `ServerEvents`'e tip, sunucudan `io.to(room).emit`, istemcide `useGameSocket` içinde `socket.on` ve **cleanup'ta
  `socket.off`**. Yinelenebilecek duyuruda `seq`/`id` taşı, istemci bir kez işlesin.

## Durum yayını

`server/StateStream.ts` tick başına `game:frame` gönderir: ara ara tam kare (keyframe), arada delta (değişen alanlar, sayılar
`quant` ile 1/`FRAME_QUANT` = 1/100'e yuvarlanmış; 10 Ara 2026'da 1/1000'den indi, kalabalık akışı %10 küçüldü — 0,01'den ince
ayrım isteyen alan tam sayıya ölçeklenip gönderilir). İstemci `applyStateFrame` ile uygular; sıra atlanırsa `state:resync` ister ve keyframe bekler.
Yeni alan eklerken delta boyutunu düşün: karede değişmeyen büyük nesne gönderme.

## Bağlantı sözleşmesi

- `[first-paint]`: ilk durum `'connecting'` (sunucu HTML'i herkese "Bağlantı Koptu" gösteriyordu); uyuyan sunucu için denemeler `WAKE_GIVE_UP_MS`
  dolana dek yenilenir, ancak ondan sonra "Sunucuya Ulaşılamadı".
- `[chunk-retry]` (`layout.tsx`): bir JS parçası inmezse sayfa sekme başına en çok üç kez kendini yeniler.

- Transport polling-first → websocket (mobil), istemci ve sunucu aynı sırada (`transports: ['polling', 'websocket']`).
- İstemci 10 yeniden bağlanma denemesi, 15 sn timeout, `visibilitychange` ile geri dönüşte yeniden eşleme.
- Tek socket: `useGameSocket.ts` dışında `io()` yok. `src/` içinden `server/` import edilmez, yalnız `shared/`.
- Sunucu kökeni `ALLOWED_ORIGINS`, istemci adresi `NEXT_PUBLIC_WS_URL`.

## Doğrula

```bash
npm run check -- types lobby frames coopsys guard
npm run check:live      # kendi sunucusunu :3417'de açar; smoke (oda, sınıf, sefer) + co-op (iki istemci)
```

Olay sırası değiştiyse `scripts/smoke.mjs` ya da `scripts/coop-smoke.ts`'e akışı iddia eden bir `check(...)` ekle.
