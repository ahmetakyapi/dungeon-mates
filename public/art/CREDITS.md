# Görsel Künyesi

Oyundaki boyama görseller açık lisanslı setlerden alındı. Hepsi yeniden
boyutlandırıldı; canavar ve boss görsellerinin arka planı kaldırıldı.

## Canavarlar ve Bosslar (`tokens/`)

Justin Nichol, "Cute" serisi (Heroes, Monsters, Boss Monsters), CC-BY 4.0.
Kaynak: opengameart.org/users/justin-nichol
Değişiklik: arka plan ve arkadaki disk kaldırıldı, kırpıldı, küçültüldü; bazı
görsellerde renk tonu değiştirildi.

Üçüncü canavar paketi, aynı yazarın "Cute Monsters" setlerinden (A-E, F-O, P-Z;
CC-BY 4.0 / CC-BY 3.0, opengameart.org/users/justin-nichol):

| Dosya | Kaynak görsel |
|---|---|
| `mon_grave_hound.webp` | Werewolf Cub |
| `mon_dark_nun.webp` | Cabalist Nun |
| `mon_chain_jailer.webp` | Sky Giant |
| `mon_goblin_bombardier.webp` | Goblin Boomer |
| `mon_deep_spawner.webp` | Deep Spawn |
| `mon_rift_assassin.webp` | Deep Elf Assassin |
| `mon_crystal_golem.webp` | Crystal Golem |
| `mon_heresiarch.webp` | Heresiarch |
| `mon_ember_elemental.webp` | Fire Elemental |
| `mon_star_wisp.webp` | Star Elemental |
| `mon_throne_guard.webp` | Sanctum Guardian |

Değişiklik: gri arka plan ve turuncu disk kaldırıldı, kırpıldı, 320 px'e küçültüldü.

Bütün `tokens/` görsellerinde (6 Aralık 2026) çıkartma tarzı beyaz kenar
kaldırıldı ve kenar renkleri içeriden temizlendi (`scripts/defringe-tokens.py`); ikinci
geçişte bacak/kol aralarında kalan beyaz kâğıt boşluklar koyu dikişe çevrildi, açık saçaklar kesildi.
Oyunda yüklenirken ince koyu bir dış çizgi, hafif kontrast artışı ve alt kenarda
yumuşak solma eklenir (`renderer/EntityArt.ts`); dosyalar türev çalışmadır,
lisans ve yazar bilgileri yukarıdaki gibi geçerlidir.

## Zemin, Duvar ve Lav Dokuları (`world/`)

Hepsi CC0 (kamu malı):

- rubberduck, "Handpainted Rock Textures" (`floor_crypt`, `top_cavern`)
- rubberduck, "2K Handpainted Style Textures" (`top_crypt` ← hp_02,
  `wear_crypt` ← hp_04; koyultuldu, rengi kısıldı)
- Cethiel, "Tileable Bricks Ground Textures Set 1" (`floor_cavern`)
- drummyfish, "Big Pack of Hand Painted Tiling Textures"
  (`wall_fire`, `top_fire`)
- melle, "Handpainted Stone Texture" (`floor_fire` ← lavastone; taşlar sıcak
  bazalt tonuna, çatlaklar kor rengine çevrildi)
- pamnawi, "Handpainted Stone Ground Texture 2K" (`wear_cavern` ← rockground,
  `wear_fire` ← rockground3; koyultuldu, `wear_fire` kızıla tonlandı)
- illin, "Handpainted Rock Walls" (`wall_crypt`, `wall_cavern`)
- LuminousDragonGames, "2 Seamless Lava Tiles" (`lava`)

`wear_*` dokuları zeminin üstüne pişirmede yumuşak bir maskeyle karıştırılan
ikinci malzemedir (`renderer/PaintedWorld.ts` → `blendWear`).

Kaynak: opengameart.org

## Kahramanlar ve Diğer Her Şey

Altı kahraman, silahlar, efektler, eşyalar ve arayüz bu proje için kodla
çizildi; dışarıdan görsel kullanılmadı. Zindan süslemeleri (kemik, mum,
lahit, kristal, mangal, sancak, zincir, zemin lekeleri, boss mühürleri), kapı,
merdiven ve sandık çizimleri ile ışık efektleri de kodla çizildi
(`renderer/DecorArt.ts`, `Decor.ts`, `Features.ts`, `Lighting.ts`).

## Ara Sahne Filmleri (`cinema/`)

Önsöz ve sonsöz filmlerinin karakterleri ve arka planları (7 Aralık 2026).

**Karakterler** (`ch_*.webp`): Justin Nichol, "Cute" serisi (Cute Heroes, Cute NPCs,
Cute Boss Monsters, Cute Monsters A-E), CC-BY 4.0 / CC-BY 3.0, opengameart.org/users/justin-nichol.

| Dosya | Kaynak görsel |
|---|---|
| `ch_karanmir.webp` | Witch King (Cute Boss Monsters), renk tonu mordan kor kırmızısına çevrildi |
| `ch_morvena.webp` | Hag Matriarch (Cute Boss Monsters) |
| `ch_selvira.webp` | Dark Apprentice (Cute Monsters A-E) |
| `ch_priest.webp` | Warlock (Cute Heroes) |
| `ch_arin.webp` | Dwarf (Cute NPCs); Kapı Bekçisi planında siluet olarak |
| `ch_warrior.webp` | Warlord (Cute Heroes) |
| `ch_mage.webp` | Wizard (Cute Heroes) |
| `ch_archer.webp` | Ranger (Cute Heroes) |
| `ch_healer.webp` | Druid (Cute Heroes) |
| `ch_rogue.webp` | Assassin (Cute Heroes) |
| `ch_alchemist.webp` | Artificer (Cute Heroes) |

Değişiklik: gri arka plan, arkadaki disk ve beyaz kenar kaldırıldı, kenar renkleri temizlendi,
kırpıldı, en çok 800 px'e küçültüldü. Filmde renk tonu, odak bulanıklığı ve ışık filtreleri eklenir
(`styles/cinema-ui.css`).

**Arka planlar** (`bg_*.webp`):

| Dosya | Kaynak | Lisans |
|---|---|---|
| `bg_cave.webp`, `bg_hall.webp`, `bg_ritual.webp` | Nidhoggn, "Backgrounds" (battleback 5, 8, 9), opengameart.org/users/nidhoggn | CC0 |
| `bg_night.webp` | IndieSquid, "Dark Night, Full Moon Background", opengameart.org/users/indiesquid | CC-BY 3.0 |
| `bg_stair.webp` | ulfus, "Mixed Fantasy Backgrounds" (d23), opengameart.org/users/ulfus | CC0 |

Değişiklik: WebP'ye çevrildi, gerekiyorsa 1600 px'e küçültüldü; filmde planın renk tonuna göre
filtrelenir.
