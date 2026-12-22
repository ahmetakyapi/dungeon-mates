---
paths:
  - "server/index.ts"
  - "server/GameRoom.ts"
  - "server/RelicEffects.ts"
  - "server/FloorDirector.ts"
  - "server/RunArchive.ts"
---

# Geliştirme yardımcıları (sunucu ortam değişkenleri)

Yalnız üretim dışı; açıkken sefer liderliğe sayılmaz (`RunSummary.ranked = false`, deneme için `DM_RANK_DEV=1`).
`npm run dev:server` önüne yazılır: `DM_START_FLOOR=8 DM_GOD=1 npm run dev:server`.

| Değişken | Ne yapar |
|---|---|
| `DM_START_FLOOR=n` | sefer n. kattan başlar |
| `DM_MODE=<mod>` | mod (`GameModeId`) |
| `DM_LAYOUT=<düzen>` | her katın düzeni (`LayoutId`) |
| `DM_WEAPON_DROPS=1` | her katın başında bir silah |
| `DM_SPAWN=minotaur,boss_hag@0.4` | başlangıç odasına bu türler; `@` can oranı |
| `DM_BOSS_ROOM=1` | boss katında öteki odalar temizlenmiş sayılır, takım boss kapısının iki karo dışında başlar (giriş/düşüş sahnesi denemesi; `DM_START_FLOOR=3` ile); boss'suz katta bütün odalar temizlenir, hedef doğrudan merdiven (merdiven sütunu denemesi, `DM_START_FLOOR=1` ile) |
| `DM_BOSS_ROOM=2` | 1 gibi; boss'suz katta takım merdivenin iki karo solunda başlar (iniş filmi, dükkân, yol seçimi denemesi) |
| `DM_BOSS_HP=0.05` | kat boss'ları canlarının bu oranıyla doğar (0-1 arası; düşüş sahnesi, merdiven ve zafer akışını gerçek dövüşte kısa yoldan denemek için, `DM_BOSS_ROOM=1` ile) |
| `DM_GOD=1` | takım her tick tam can, vuruşlar en az 1 can bırakır; `DM_GOD=<ad>` yalnız o adlı oyuncu — co-op düşüş/ruh denemesi için |
| `DM_RELICS=kor_tasi:3,ruh_feneri` | başta bu tılsımlar |
| `DM_BUILD_OFFER=treasure` | başta bir tılsım teklifi |
| `DM_ROOM=<bulmaca türü>` | her katta başlangıca en yakın sığan odaya o bulmaca |
| `DM_ROOM_START=1` | `DM_ROOM` ile: takım bulmaca odasının içinde, başlangıç taşının 2-3 karo yanında başlar (görsel deneme, ekran görüntüsü) |
| `DM_PATH=whisper\|blood\|steady` | oylama yoksa her katın yolu |
| `DM_MEMORY=1` | katın Köz Anısı başlangıç odasında (sahne hemen denenir) |
| `DM_LEVEL=n` | herkes n. seviyeden başlar |
| `DM_TEAM_VOTE=1` | katın Takım Hedefi her 30 sn'de tamamlanır; oylama arayüzü denemesi |
| `DM_HORDE_WAVE=n` | Kuşatma n. dalgadan başlar (geç dalga ölçümü) |
| `DM_PERF=1` | tick maliyeti ve yayın boyutu 5 sn'de bir JSON satırı (sıralamayı etkilemez) |

Diğer ortam değişkenleri: sunucu `PORT` (varsayılan 3001), `ALLOWED_ORIGINS` (virgülle; yoksa `*`);
istemci `NEXT_PUBLIC_WS_URL` (varsayılan `http://localhost:3001`); liderlik `DATABASE_URL` (Vercel / `.env.local`).
