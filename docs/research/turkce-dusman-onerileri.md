# Düşman Tarafı Metinleri: Türkçe Düzeltme Önerileri

Oyun metinlerinin Türkçe elden geçirilmesi sırasında başka bir çalışma bu
dosyalarda olduğu için dokunulmadı. Aşağıdakiler uygulanmaya hazır öneriler
(yalnız metin; kimlik ve anahtar değişmez). "boss" İngilizce kalır.

| Dosya | Şimdiki | Önerilen | Neden |
|---|---|---|---|
| `shared/monster-names.ts` (`bone_mage`) | Kemik Büyücü | Kemik Büyücüsü | Tamlama eki eksik ("Ateş Büyücüsü" gibi) |
| `shared/monster-names.ts` (`evoker`) | Ejder Soylu Çağırıcı | Ejder Soyu Çağırıcı | "Soylu" sıfat olarak takılıyor; ya "Ejder Soyu Çağırıcı" ya kısaca "Ejder Çağırıcı" |
| `shared/monster-names.ts` (`gargoyle`) | Gargoyle | Gargoyl | Türkçe yazımı; yükleme ekranı ipucu şimdilik "Gargoyle'lar" diyor, değişirse o da güncellenmeli (`LoadingScreen.tsx`) |
| `shared/elites.ts` (`armored`) | Yüksek savunma — hasarın çoğunu emer | Savunması yüksek, hasarın çoğunu emer | Uzun tire ve not düşer gibi yapı |
| `shared/elites.ts` (`vampiric`) | Vampirik | Kan Emici | "Vampirik" İngilizce sıfat kalıbı; şampiyon unvanı zaten "Kan İçen" |
| `shared/elites.ts` (`volatile`) | Kararsız | Patlak | "Kararsız" (volatile) birebir çeviri; düşmanın özelliği ölünce patlaması. Alternatif: "Barutlu" |
| `shared/elites.ts` (`volatile`) | Öldüğünde patlar — cesedinden uzak dur | Öldüğünde patlar, cesedinden uzak dur | Uzun tire |
| `shared/elites.ts` (`frost_aura`) | Yakınındaki herkesi yavaşlatır — halkanın dışında dövüş | Yakınındaki herkesi yavaşlatır, halkanın dışında dövüş | Uzun tire |
| `shared/elites.ts` (`shielded`) | Belli aralıklarla kırılması gereken bir kalkan örer | Arada bir kalkan örer; kırmadan hasar işlemez | "kırılması gereken" edilgen ve uzun |
| `server/ContentDirector.ts:384` | Sandık değil — Yutan! | Sandık değil, Yutan! | Uzun tire |
| `shared/lore.ts:162` (boss satırı) | Bahçe kıpırdıyor. Heykeller değil — muhafız. | Bahçe kıpırdıyor. Heykel değil, muhafız. | Uzun tire, tekil/çoğul uyumu |
| `shared/lore.ts:181` (boss satırı) | "Şimdi göster bana — sen daha iyi bir taşıyıcı mısın?" | "Şimdi göster bana: sen daha iyi bir taşıyıcı mısın?" | Uzun tire |
| `shared/lore.ts:183` (boss satırı) | Yüzünde acı değil — rahatlama var. | Yüzünde acı yok, rahatlama var. | Uzun tire, "X değil, Y" kalıbı |
| `shared/lore.ts:201` (Bekçi notu) | Hâlâ topluyor — artık kimden olduğunu bilmeden. | Hâlâ topluyor, artık kimden topladığını bilmeden. | Uzun tire; "kimden olduğunu" anlamı bulanık |

Kod yorumlarındaki "Kemik Büyücü" / "Ejder Soylu Çağırıcı" geçişleri
(`shared/monsters.ts`, `shared/combat.ts`, `src/game/renderer/*`) ad değişirse
aynı turda güncellenebilir; oyuncuya görünmezler.
