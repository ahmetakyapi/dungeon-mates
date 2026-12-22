// ==========================================
// Dungeon Mates — oyun ipuçları (bekleme ekranı, duraklatma menüsü)
//
// Tuş adı yerine {eylem} yazılır (keybindings.ts BindAction): oyuncunun kendi tuşu doldurulur.
// ==========================================

import { keyLabel, type BindAction, type Bindings } from '@/game/input/keybindings';
import { padLabel } from './keybind-store';

export const GAME_TIPS: readonly string[] = [
  'Savaşçı öne geçer; Kalkan Duvarı açıkken darbeleri o alır, takım arkasında kalır.',
  'Büyücü güçlü ama kırılgandır. Mesafeni koru.',
  'Okçunun menzili en uzunudur; düşman sana ulaşmadan bitir.',
  'Sandık yanına gelince kendiliğinden açılır; içinden iksir ve güçlendirme çıkar.',
  'Her katta canavarlar güçlenir. Dükkânı boş geçme.',
  'Boss vurmadan önce yerde saldırı alanı belirir. Kırmızıyı görünce çekil.',
  'Merdiven, kattaki odalar temizlenince açılır.',
  'Altını biriktir: kat aralarında Tüccar Arin iksir ve kalıcı yükseltme satar.',
  '{ability} tuşu sınıfının yeteneğidir; bekleme süresi alttaki çubukta görünür.',
  '{dodge} ile takla at. Takla sırasında hasar almazsın.',
  '{map} tuşu haritayı büyütür; gidilmemiş geçitler turuncu yanıp söner.',
  'Tab tuşu karakter sayfasını açar: değerlerin ve aldığın ustalıklar orada.',
  'Yere düşen arkadaşının yanında {interact} tuşuna basılı tut, kaldır.',
  'Sunak odasında üç kutsamadan birini seçersin; inişin sonuna kadar kalır.',
  'Bulmaca odasında parlayan taşa basınca süre başlar; istemezsen geçebilirsin, yol kapanmaz.',
  'Darbe almadan vurmayı sürdür: Kombo sayacı yükseldikçe hasarın artar.',
  'Fareyle nişan alırken {ability}, {skill2} ya da {ultimate} tuşunu basılı tut: yeteneğin nereye düşeceği yerde görünür, bırakınca atılır.',
];

/** İpucundaki {eylem} yerlerine oyuncunun tuşunu yazar. */
export function fillTip(tip: string, binds: Bindings): string {
  return tip.replace(/\{(\w+)\}/g, (m, a: string) => (a in binds ? padLabel(a as BindAction) ?? keyLabel(binds[a as BindAction]) : m));
}
