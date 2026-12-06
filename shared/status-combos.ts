// ==========================================
// Dungeon Mates — Durum Komboları
//
// Sınıftan bağımsız: bir oyuncunun bıraktığı durumu başka bir oyuncunun vuruşu
// tetikler. Co-op sinerjisinin okunur hâli — büyücü dondurur, savaşçı kırar.
//
//   Kırılma  : üşümüş ya da donmuş hedefe FİZİKSEL vuruş → o vuruş güçlenir,
//              soğuk tüketilir.
//   Patlama  : zehirli hedefe ATEŞ vuruşu → küçük alan patlaması, zehir tüketilir.
//   Donma    : yanan hedefe BUZ vuruşu → hedef kısa süre tamamen durur (eski
//              "elemental reaction"; artık o da etiketleniyor).
//
// Durumların kendisi Monster.takeDamage içinde uygulanır; buradaki sayılar oradan
// ve GameRoom'dan okunur.
// ==========================================

export type StatusCombo = 'shatter' | 'detonate' | 'freeze';

/** Hasar olayının yanında giden kısa etiket. `block` kalkan engellemesi içindir. */
export type CombatLabel = StatusCombo | 'block' | 'barrier' | 'miss'
  /** Hamleler (shared/moves.ts): Kusursuz Kaçış, Savuşturma, Gölge İşareti infazı, Işık Patlaması. */
  | 'perfect' | 'parry' | 'execute' | 'ward_burst' | 'catalyst';

export const STATUS_COMBOS: Record<StatusCombo, { name: string; description: string; color: string }> = {
  shatter: { name: 'Kırılma!', description: 'Üşümüş ya da donmuş hedefe fiziksel vuruş', color: '#bae6fd' },
  detonate: { name: 'Patlama!', description: 'Zehirli hedefe ateş vuruşu', color: '#fb923c' },
  freeze: { name: 'Donma!', description: 'Yanan hedefe buz vuruşu', color: '#7dd3fc' },
};

export const COMBAT_LABELS: Record<CombatLabel, { text: string; color: string }> = {
  shatter: { text: STATUS_COMBOS.shatter.name, color: STATUS_COMBOS.shatter.color },
  detonate: { text: STATUS_COMBOS.detonate.name, color: STATUS_COMBOS.detonate.color },
  freeze: { text: STATUS_COMBOS.freeze.name, color: STATUS_COMBOS.freeze.color },
  block: { text: 'Blok', color: '#cbd5e1' },
  barrier: { text: 'Kalkan', color: '#e2e8f0' },
  miss: { text: 'Iska', color: '#94a3b8' },
  perfect: { text: 'Kusursuz!', color: '#a5f3fc' },
  parry: { text: 'Savuşturma!', color: '#fde68a' },
  execute: { text: 'İnfaz!', color: '#67e8f9' },
  ward_burst: { text: 'Işık Patlaması!', color: '#fef3c7' },
  catalyst: { text: 'Kaynatma!', color: '#bef264' },
};

/** Donmuş hedefte Kırılma'nın hasar çarpanı. */
export const SHATTER_FROZEN_MULT = 1.8;
/** Yalnızca üşümüş (buzla yavaşlamış) hedefte. */
export const SHATTER_CHILLED_MULT = 1.45;
/** Patlama'nın yarıçapı (kare). */
export const DETONATE_RADIUS = 1.9;
/** Patlama hasarı = tetikleyen vuruşun hasarı * bu + kat * DETONATE_FLOOR_BONUS. */
export const DETONATE_DAMAGE_MULT = 0.75;
export const DETONATE_FLOOR_BONUS = 4;
/** Bosslar komboya tam bağışık değil, ama bonusun bu kadarını alırlar. */
export const COMBO_BOSS_FACTOR = 0.5;
