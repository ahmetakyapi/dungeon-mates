# Görsel Künyesi

Oyundaki boyama görseller açık lisanslı setlerden alındı. Hepsi yeniden
boyutlandırıldı; canavar ve boss görsellerinin arka planı kaldırıldı.

## Canavarlar ve Bosslar (`tokens/`)

Justin Nichol, "Cute" serisi (Heroes, Monsters, Boss Monsters), CC-BY 4.0.
Kaynak: opengameart.org/users/justin-nichol
Değişiklik: arka plan ve arkadaki disk kaldırıldı, kırpıldı, küçültüldü; bazı
görsellerde renk tonu değiştirildi.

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
