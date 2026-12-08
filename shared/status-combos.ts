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
//   Erime    : üşümüş ya da donmuş hedefe ATEŞ vuruşu → o vuruş güçlenir, buz
//              erir (Büyücü: Buz Fırtınası → ateş topu).
//
// Durumların kendisi Monster.takeDamage içinde uygulanır; buradaki sayılar oradan
// ve GameRoom'dan okunur.
// ==========================================

export type StatusCombo = 'shatter' | 'detonate' | 'freeze' | 'melt';

/** Hasar olayının yanında giden kısa etiket. `block` kalkan engellemesi içindir. */
export type CombatLabel = StatusCombo | 'block' | 'barrier' | 'miss'
  /** Hamleler (shared/moves.ts): Kusursuz Kaçış, Savuşturma, Gölge İşareti infazı, Işık Patlaması. */
  | 'perfect' | 'parry' | 'execute' | 'ward_burst' | 'catalyst'
  /** Sınıf teknikleri (shared/moves.ts → CLASS_TECHS). */
  | 'shield_bash' | 'hit_run' | 'backstab' | 'leap_shot' | 'lance' | 'blessed' | 'frozen_acid';

export const STATUS_COMBOS: Record<StatusCombo, { name: string; description: string; color: string }> = {
  shatter: { name: 'Kırılma!', description: 'Üşüyen ya da donmuş hedefe fiziksel vuruş', color: '#bae6fd' },
  detonate: { name: 'Patlama!', description: 'Zehirli hedefe ateş vuruşu', color: '#fb923c' },
  freeze: { name: 'Donma!', description: 'Yanan hedefe buz vuruşu', color: '#7dd3fc' },
  melt: { name: 'Erime!', description: 'Üşüyen ya da donmuş hedefe ateş vuruşu', color: '#fdba74' },
};

export const COMBAT_LABELS: Record<CombatLabel, { text: string; color: string }> = {
  shatter: { text: STATUS_COMBOS.shatter.name, color: STATUS_COMBOS.shatter.color },
  detonate: { text: STATUS_COMBOS.detonate.name, color: STATUS_COMBOS.detonate.color },
  freeze: { text: STATUS_COMBOS.freeze.name, color: STATUS_COMBOS.freeze.color },
  melt: { text: STATUS_COMBOS.melt.name, color: STATUS_COMBOS.melt.color },
  block: { text: 'Blok', color: '#cbd5e1' },
  barrier: { text: 'Kalkan', color: '#e2e8f0' },
  miss: { text: 'Iska', color: '#94a3b8' },
  perfect: { text: 'Kusursuz!', color: '#a5f3fc' },
  parry: { text: 'Savuşturma!', color: '#fde68a' },
  execute: { text: 'İnfaz!', color: '#67e8f9' },
  ward_burst: { text: 'Işık Patlaması!', color: '#fef3c7' },
  catalyst: { text: 'Kaynatma!', color: '#bef264' },
  shield_bash: { text: 'Kalkan İtmesi!', color: '#fca5a5' },
  hit_run: { text: 'Vur-Kaç!', color: '#99f6e4' },
  backstab: { text: 'Arkadan!', color: '#5eead4' },
  leap_shot: { text: 'Sıçrama Atışı!', color: '#86efac' },
  lance: { text: 'Arkan Mızrağı!', color: '#c4b5fd' },
  blessed: { text: 'Kutsanmış Ok!', color: '#fde68a' },
  frozen_acid: { text: 'Donmuş Asit!', color: '#a5f3fc' },
};

/** Donmuş hedefte Kırılma'nın hasar çarpanı. */
export const SHATTER_FROZEN_MULT = 1.8;
/** Yalnızca üşümüş (buzla yavaşlamış) hedefte. */
export const SHATTER_CHILLED_MULT = 1.45;
/** Erime: donmuş / yalnız üşümüş hedefe ateş vuruşunun çarpanı. */
export const MELT_FROZEN_MULT = 1.7;
export const MELT_CHILLED_MULT = 1.4;
/** Patlama'nın yarıçapı (kare). */
export const DETONATE_RADIUS = 1.9;
/** Patlama hasarı = tetikleyen vuruşun hasarı * bu + kat * DETONATE_FLOOR_BONUS. */
export const DETONATE_DAMAGE_MULT = 0.75;
export const DETONATE_FLOOR_BONUS = 4;
/** Bosslar komboya tam bağışık değil, ama bonusun bu kadarını alırlar. */
export const COMBO_BOSS_FACTOR = 0.5;
