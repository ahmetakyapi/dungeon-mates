// ==========================================
// Dungeon Mates — Lanetli Sefer: lanetler ve ısı
//
// Seferden önce oda sahibi lanet seçer. Her lanetin kademeleri vardır; her
// kademe `heat` kadar ısı ekler. Isı, zorluk kademesinin üstüne biner (çarpanlar
// çarpılır) ve seferin sonunda şard ödülünü büyütür (`curseShards`). Lanetler
// yalnız Lanetli Sefer'de geçerlidir.
//
// Sunucu çarpanları `curseMults` ile okur (server/ModeDirector.ts); arayüz
// adları ve açıklamaları buradan alır (CursePicker, oyun sonu).
// ==========================================

export type CurseId =
  | 'thick_hide' | 'sharp_fangs' | 'dry_flasks' | 'elite_shadow'
  | 'swift_foes' | 'endless_waves' | 'leaky_purse' | 'sleepless';

export type CurseDef = {
  id: CurseId;
  name: string;
  /** Kademe başına etki, tek satır. */
  description: string;
  /** En yüksek kademe. */
  maxRank: number;
  /** Kademe başına ısı. */
  heat: number;
  color: string;
};

export const CURSES: Record<CurseId, CurseDef> = {
  thick_hide: { id: 'thick_hide', name: 'Kalın Deri', description: 'Canavar canı kademe başına +%20', maxRank: 3, heat: 1, color: '#f87171' },
  sharp_fangs: { id: 'sharp_fangs', name: 'Keskin Diş', description: 'Canavar hasarı kademe başına +%15', maxRank: 3, heat: 1, color: '#fb923c' },
  dry_flasks: { id: 'dry_flasks', name: 'Kuru Matara', description: 'İksirler kademe başına %30 daha az doldurur', maxRank: 2, heat: 1, color: '#f472b6' },
  elite_shadow: { id: 'elite_shadow', name: 'Seçkin Gölge', description: 'Elit çıkma şansı kademe başına ×1,5', maxRank: 2, heat: 1, color: '#c084fc' },
  swift_foes: { id: 'swift_foes', name: 'Çevik Düşman', description: 'Canavarlar kademe başına %10 daha hızlı', maxRank: 2, heat: 1, color: '#38bdf8' },
  endless_waves: { id: 'endless_waves', name: 'Bitmeyen Dalga', description: 'Savaş odalarına fazladan bir takviye dalgası', maxRank: 1, heat: 2, color: '#a3e635' },
  leaky_purse: { id: 'leaky_purse', name: 'Delik Kese', description: 'Düşen altın kademe başına %25 az', maxRank: 2, heat: 1, color: '#facc15' },
  sleepless: { id: 'sleepless', name: 'Uykusuz', description: 'Katlar arasında can ve mana yenilenmez', maxRank: 1, heat: 1, color: '#94a3b8' },
};

export const CURSE_ORDER: readonly CurseId[] = [
  'thick_hide', 'sharp_fangs', 'dry_flasks', 'elite_shadow', 'swift_foes', 'endless_waves', 'leaky_purse', 'sleepless',
];

/** Seçili lanetler: kimlik → kademe (0 ya da yoksa seçilmemiş). */
export type CurseLoadout = Partial<Record<CurseId, number>>;

export const MAX_HEAT = CURSE_ORDER.reduce((sum, id) => sum + CURSES[id].maxRank * CURSES[id].heat, 0);

export function isCurseId(value: unknown): value is CurseId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(CURSES, value);
}

/** İstemciden gelen yükü temizle: bilinmeyen anahtar yok, kademe 0..max tam sayı. */
export function sanitizeCurses(raw: unknown): CurseLoadout {
  const out: CurseLoadout = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const id of CURSE_ORDER) {
    const v = (raw as Record<string, unknown>)[id];
    if (typeof v !== 'number' || !Number.isFinite(v)) continue;
    const rank = Math.max(0, Math.min(CURSES[id].maxRank, Math.floor(v)));
    if (rank > 0) out[id] = rank;
  }
  return out;
}

export function curseRank(loadout: CurseLoadout | undefined, id: CurseId): number {
  return loadout?.[id] ?? 0;
}

export function heatOf(loadout: CurseLoadout | undefined): number {
  if (!loadout) return 0;
  let heat = 0;
  for (const id of CURSE_ORDER) heat += curseRank(loadout, id) * CURSES[id].heat;
  return heat;
}

/** Lanetlerin sunucuda okunan çarpanları. Lanet yoksa hepsi nötr. */
export type CurseMults = {
  monsterHp: number;
  monsterDamage: number;
  potion: number;
  eliteChance: number;
  monsterSpeed: number;
  extraWaves: number;
  gold: number;
  /** false: kat arası iyileşme yok. */
  floorHeal: boolean;
};

export function curseMults(loadout: CurseLoadout | undefined): CurseMults {
  const r = (id: CurseId): number => curseRank(loadout, id);
  return {
    monsterHp: 1 + 0.2 * r('thick_hide'),
    monsterDamage: 1 + 0.15 * r('sharp_fangs'),
    potion: Math.max(0.2, 1 - 0.3 * r('dry_flasks')),
    eliteChance: Math.pow(1.5, r('elite_shadow')),
    monsterSpeed: 1 + 0.1 * r('swift_foes'),
    extraWaves: r('endless_waves'),
    gold: Math.max(0.25, 1 - 0.25 * r('leaky_purse')),
    floorHeal: r('sleepless') === 0,
  };
}

/** Isı başına ödül payı: oyun sonunda gösterilen "+%x ödül". */
export const CURSE_REWARD_PER_HEAT = 0.1;

/**
 * Seferin sonunda lanet ödülü (şard): ısı × (biten kat + zaferde 5) / 2.
 * Isı 10 ile kazanılan sefer: 10 × 15 / 2 = 75 şard.
 */
export function curseShards(heat: number, floorsCleared: number, won: boolean): number {
  if (heat <= 0) return 0;
  return Math.round(heat * (Math.max(0, floorsCleared) + (won ? 5 : 0)) * 0.5);
}

/** Hazır lanet paketleri: tek tıkla ısı seçmek isteyene. */
export const CURSE_PRESETS: ReadonlyArray<{ name: string; loadout: CurseLoadout }> = [
  { name: 'Kızgın', loadout: { thick_hide: 1, sharp_fangs: 1, elite_shadow: 1 } },
  { name: 'Kavurucu', loadout: { thick_hide: 2, sharp_fangs: 2, elite_shadow: 1, dry_flasks: 1, swift_foes: 1 } },
  { name: 'Cehennem', loadout: { thick_hide: 3, sharp_fangs: 3, elite_shadow: 2, dry_flasks: 2, swift_foes: 2, endless_waves: 1 } },
];
