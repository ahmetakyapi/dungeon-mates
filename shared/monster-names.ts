// ==========================================
// Dungeon Mates — Monster Display Names
// Tek kaynak: kill feed, boss barı, ölüm özeti ve run raporu buradan okur.
// Önceden üç ayrı tablo vardı (XP→isim, HP→isim tahmini, boss tipi→isim) ve
// üçü de birbirinden bağımsız drift ediyordu.
// ==========================================

import type { MonsterType } from './monsters';

export type MonsterDisplay = { name: string; emoji: string };

export const MONSTER_NAMES: Record<MonsterType, MonsterDisplay> = {
  rat: { name: 'Sıçan', emoji: '🐀' },
  slime: { name: 'Balçık', emoji: '🟢' },
  bat: { name: 'Yarasa', emoji: '🦇' },
  spider: { name: 'Örümcek', emoji: '🕷️' },
  skeleton: { name: 'İskelet', emoji: '💀' },
  mushroom: { name: 'Zehirli Mantar', emoji: '🍄' },
  goblin: { name: 'Goblin', emoji: '👺' },
  wraith: { name: 'Hayalet', emoji: '👻' },
  lava_slime: { name: 'Lav Balçığı', emoji: '🔥' },
  gargoyle: { name: 'Gargoyle', emoji: '🗿' },
  phantom: { name: 'Fantom', emoji: '🌫️' },
  dark_knight: { name: 'Kara Şövalye', emoji: '⚔️' },
  bomber: { name: 'Fitilci', emoji: '💣' },
  bone_mage: { name: 'Kemik Büyücü', emoji: '🦴' },
  shield_bearer: { name: 'Kalkanlı Muhafız', emoji: '🛡️' },
  frost_spirit: { name: 'Ayaz Ruhu', emoji: '❄️' },
  fire_imp: { name: 'Kor İblisi', emoji: '😈' },
  plague_zombie: { name: 'Vebalı Hortlak', emoji: '🧟' },
  ghoul: { name: 'Gulyabani', emoji: '🕳️' },
  cursed_skull: { name: 'Lanetli Kafatası', emoji: '☠️' },
  mimic: { name: 'Yutan', emoji: '🧰' },
  minotaur: { name: 'Minotor', emoji: '🐂' },
  deep_ranger: { name: 'Derin Nişancı', emoji: '🏹' },
  naga: { name: 'Zehir Nagası', emoji: '🐍' },
  cultist: { name: 'Karanlık Çırak', emoji: '🔮' },
  evoker: { name: 'Ejder Soylu Çağırıcı', emoji: '🐲' },
  void_leech: { name: 'Hiçlik Sülüğü', emoji: '🌀' },
  chaos_spawn: { name: 'Kaos Dölü', emoji: '🐙' },
  chaos_mite: { name: 'Kaos Kırıntısı', emoji: '🦠' },
  grave_hound: { name: 'Mezar Kurdu', emoji: '🐺' },
  dark_nun: { name: 'Kara Rahibe', emoji: '🕯️' },
  chain_jailer: { name: 'Zincirli Dev', emoji: '⛓️' },
  goblin_bombardier: { name: 'Goblin Topçu', emoji: '🧨' },
  deep_spawner: { name: 'Derin Döl', emoji: '🦑' },
  rift_assassin: { name: 'Gölge Suikastçı', emoji: '🗡️' },
  crystal_golem: { name: 'Kristal Dev', emoji: '💎' },
  heresiarch: { name: 'Sapkın Başrahip', emoji: '📛' },
  ember_elemental: { name: 'Kor Elementali', emoji: '🔥' },
  boss_goblin_king: { name: 'Gorbak Reis', emoji: '👑' },
  boss_hag: { name: 'Morga Ana', emoji: '🧙' },
  boss_spriggan: { name: 'Kirli Filiz', emoji: '🌿' },
  boss_cinder_dragon: { name: 'Azhar', emoji: '🐉' },
  boss_forge_guardian: { name: 'Ocak Muhafızı', emoji: '🔨' },
  boss_spider_queen: { name: 'Örümcek Kraliçe', emoji: '🕸️' },
  boss_stone_warden: { name: 'Taş Muhafız', emoji: '🗿' },
  boss_flame_knight: { name: 'Alev Şövalyesi', emoji: '🔥' },
  boss_demon: { name: 'Karanmir', emoji: '👹' },
} as const;

const FALLBACK: MonsterDisplay = { name: 'Canavar', emoji: '💀' };

export function monsterDisplay(type: string): MonsterDisplay {
  return MONSTER_NAMES[type as MonsterType] ?? FALLBACK;
}

export function isBossType(type: string): boolean {
  return type.startsWith('boss_');
}
