// ==========================================
// Dungeon Mates — Talent System
// ==========================================

import type { PlayerClass } from './classes';

// --- Talent Sistemi ---
export type TalentBranch = 'branch_a' | 'branch_b' | 'branch_c';

export type TalentId = string;

export type TalentDef = {
  id: TalentId;
  name: string;
  description: string;
  branch: TalentBranch;
  level: number; // hangi levelde açılır
  effects: {
    maxHp?: number;
    maxMana?: number;
    attack?: number;
    defense?: number;
    speed?: number;
    lifesteal?: number;         // 0-1 arası, hasar başına HP kazanımı
    manaCostReduction?: number; // 0-1 arası
    abilityDamageBonus?: number; // çarpan
    shieldDmgReduction?: number; // sadece warrior
    thornsDamage?: number;       // saldırana yansıyan hasar
    critChance?: number;         // 0-1 arası
    critMultiplier?: number;     // çarpan
    dodgeChance?: number;        // 0-1 arası
    manaRegen?: number;          // tick başına ek regen
    hpRegen?: number;            // tick başına ek regen
    // Faz 3 capstone — elemental infusion (0-1 şans: attack'a element ekle)
    fireInfusion?: number;
    iceInfusion?: number;
    poisonInfusion?: number;
    // Chain attack: %chance a kill refunds cooldown
    killRefund?: number;
    // Co-op aura güçlendirici (buff radius)
    auraBoost?: number;
    // Ultimate cooldown reduction (0-1, 1 = instant, 0 = base)
    ultimateCdr?: number;
  };
};

// Sınıf başına dal isimleri
export const TALENT_BRANCH_NAMES: Record<PlayerClass, Record<TalentBranch, { name: string; emoji: string; description: string }>> = {
  warrior: {
    branch_a: { name: 'Kale', emoji: '🛡️', description: 'Savunma ve dayanıklılık' },
    branch_b: { name: 'Berserker', emoji: '🔥', description: 'Saldırı ve can çalma' },
    branch_c: { name: 'Komutan', emoji: '⚔️', description: 'Takım güçlendirmeleri' },
  },
  mage: {
    branch_a: { name: 'Ateş Ustası', emoji: '🔥', description: 'Ham hasar gücü' },
    branch_b: { name: 'Buz Ustası', emoji: '❄️', description: 'Kontrol ve yavaşlatma' },
    branch_c: { name: 'Arkanist', emoji: '✨', description: 'Mana verimliliği ve bekleme süresi' },
  },
  archer: {
    branch_a: { name: 'Keskin Nişancı', emoji: '🎯', description: 'Kritik vuruş ve menzil' },
    branch_b: { name: 'Tuzakçı', emoji: '🕸️', description: 'Zehir ve alan hasarı' },
    branch_c: { name: 'İzci', emoji: '🏃', description: 'Hız ve kaçınma' },
  },
  healer: {
    branch_a: { name: 'Kutsal Işık', emoji: '☀️', description: 'İyileştirme gücü ve menzil' },
    branch_b: { name: 'Koruyucu', emoji: '🛡️', description: 'Savunma ve dayanıklılık' },
    branch_c: { name: 'Ruh Bağı', emoji: '💫', description: 'Mana verimliliği ve destek' },
  },
  rogue: {
    branch_a: { name: 'Suikastçı', emoji: '🗡️', description: 'Kritik vuruş ve ham hasar' },
    branch_b: { name: 'Gölge', emoji: '🌑', description: 'Hız, kaçınma ve Gölge Adımı' },
    branch_c: { name: 'Zehirci', emoji: '☠️', description: 'Zehir ve can çalma' },
  },
  alchemist: {
    branch_a: { name: 'Yıkıcı', emoji: '💥', description: 'Patlama ve asit hasarı' },
    branch_b: { name: 'Otacı', emoji: '🌿', description: 'Dayanıklılık ve takım desteği' },
    branch_c: { name: 'Damıtıcı', emoji: '⚗️', description: 'Mana verimliliği ve bekleme süresi' },
  },
} as const;

// Her sınıf, her dal, her level için talent tanımları
export const TALENT_TREE: Record<PlayerClass, TalentDef[]> = {
  warrior: [
    // Kale (branch_a)
    { id: 'w_a2', name: 'Demir Deri', description: '+15 savunma, Kalkan Duvarı hasarı %80 azaltır', branch: 'branch_a', level: 2, effects: { defense: 15, shieldDmgReduction: 0.8 } },
    { id: 'w_a3', name: 'Dikenli Zırh', description: 'Saldırana 8 hasar yansıtır', branch: 'branch_a', level: 3, effects: { thornsDamage: 8 } },
    { id: 'w_a4', name: 'Kale Duvarı', description: '+40 can, can yenilenmesi', branch: 'branch_a', level: 4, effects: { maxHp: 40, hpRegen: 0.04 } },
    { id: 'w_a5', name: 'Yıkılmaz', description: '+20 savunma, +30 can', branch: 'branch_a', level: 5, effects: { defense: 20, maxHp: 30 } },
    { id: 'w_a6', name: 'Son Kale', description: '+60 can, Kalkan Duvarı hasarı %85 azaltır', branch: 'branch_a', level: 6, effects: { maxHp: 60, shieldDmgReduction: 0.85 } },
    { id: 'w_a7', name: 'Efsanevi Kale', description: '+80 can, Kalkan Duvarı hasarı %90 azaltır, aura menzili %30 artar', branch: 'branch_a', level: 7, effects: { maxHp: 80, shieldDmgReduction: 0.9, auraBoost: 0.3 } },
    // Berserker (branch_b)
    { id: 'w_b2', name: 'Kan Hasadı', description: '+8 saldırı, %5 can çalma', branch: 'branch_b', level: 2, effects: { attack: 8, lifesteal: 0.05 } },
    { id: 'w_b3', name: 'Öfke', description: '+12 saldırı', branch: 'branch_b', level: 3, effects: { attack: 12 } },
    { id: 'w_b4', name: 'Kanlı Bıçak', description: '%6 can çalma, +5 saldırı', branch: 'branch_b', level: 4, effects: { lifesteal: 0.06, attack: 5 } },
    { id: 'w_b5', name: 'Çılgın Savaşçı', description: '+15 saldırı, +20 can', branch: 'branch_b', level: 5, effects: { attack: 15, maxHp: 20 } },
    { id: 'w_b6', name: 'Ölüm Makinesi', description: '+17 saldırı, %7 can çalma', branch: 'branch_b', level: 6, effects: { attack: 17, lifesteal: 0.07 } },
    { id: 'w_b7', name: 'Kan Denizi', description: '+25 saldırı, %10 can çalma, vuruşlar %20 ihtimalle yakar', branch: 'branch_b', level: 7, effects: { attack: 25, lifesteal: 0.1, fireInfusion: 0.2 } },
    // Komutan (branch_c)
    { id: 'w_c2', name: 'Savaş Narası', description: '+5 saldırı, +10 savunma', branch: 'branch_c', level: 2, effects: { attack: 5, defense: 10 } },
    { id: 'w_c3', name: 'İlham', description: '+20 can, +10 mana', branch: 'branch_c', level: 3, effects: { maxHp: 20, maxMana: 10 } },
    { id: 'w_c4', name: 'Taktik Üstünlük', description: '+8 saldırı, +8 savunma', branch: 'branch_c', level: 4, effects: { attack: 8, defense: 8 } },
    { id: 'w_c5', name: 'Lider', description: '+30 can, +15 mana', branch: 'branch_c', level: 5, effects: { maxHp: 30, maxMana: 15 } },
    { id: 'w_c6', name: 'Savaş Lordu', description: '+15 saldırı, +15 savunma, +30 can', branch: 'branch_c', level: 6, effects: { attack: 15, defense: 15, maxHp: 30 } },
    { id: 'w_c7', name: 'Zafer Marşı', description: '+20 saldırı, +20 savunma, aura menzili %40 artar, ulti %25 daha sık', branch: 'branch_c', level: 7, effects: { attack: 20, defense: 20, auraBoost: 0.4, ultimateCdr: 0.25 } },
  ],
  mage: [
    // Ateş Ustası (branch_a)
    { id: 'm_a2', name: 'Alev Gücü', description: '+10 saldırı', branch: 'branch_a', level: 2, effects: { attack: 10 } },
    { id: 'm_a3', name: 'Yangın', description: '+15 saldırı, yetenek hasarı %20 artar', branch: 'branch_a', level: 3, effects: { attack: 15, abilityDamageBonus: 0.2 } },
    { id: 'm_a4', name: 'Cehennem Ateşi', description: '+12 saldırı, yetenek hasarı %30 artar', branch: 'branch_a', level: 4, effects: { attack: 12, abilityDamageBonus: 0.3 } },
    { id: 'm_a5', name: 'Ateş Lordu', description: '+20 saldırı, +30 can', branch: 'branch_a', level: 5, effects: { attack: 20, maxHp: 30 } },
    { id: 'm_a6', name: 'Güneş Çarpması', description: '+25 saldırı, yetenek hasarı %40 artar', branch: 'branch_a', level: 6, effects: { attack: 25, abilityDamageBonus: 0.4 } },
    { id: 'm_a7', name: 'Süpernova', description: '+30 saldırı, yetenek hasarı %60 artar, vuruşlar %40 ihtimalle yakar', branch: 'branch_a', level: 7, effects: { attack: 30, abilityDamageBonus: 0.6, fireInfusion: 0.4 } },
    // Buz Ustası (branch_b)
    { id: 'm_b2', name: 'Buz Kalkanı', description: '+8 savunma, +5 saldırı', branch: 'branch_b', level: 2, effects: { defense: 8, attack: 5 } },
    { id: 'm_b3', name: 'Don', description: '+20 can, +8 savunma', branch: 'branch_b', level: 3, effects: { maxHp: 20, defense: 8 } },
    { id: 'm_b4', name: 'Buzul', description: '+10 saldırı, +10 savunma', branch: 'branch_b', level: 4, effects: { attack: 10, defense: 10 } },
    { id: 'm_b5', name: 'Kış Fırtınası', description: '+30 can, yetenek hasarı %25 artar', branch: 'branch_b', level: 5, effects: { maxHp: 30, abilityDamageBonus: 0.25 } },
    { id: 'm_b6', name: 'Mutlak Sıfır', description: '+15 saldırı, +15 savunma, +20 can', branch: 'branch_b', level: 6, effects: { attack: 15, defense: 15, maxHp: 20 } },
    { id: 'm_b7', name: 'Ebedi Kış', description: '+20 saldırı, +25 savunma, vuruşlar %40 ihtimalle üşütür, yetenek hasarı %30 artar', branch: 'branch_b', level: 7, effects: { attack: 20, defense: 25, iceInfusion: 0.4, abilityDamageBonus: 0.3 } },
    // Arkanist (branch_c)
    { id: 'm_c2', name: 'Mana Akışı', description: '+30 mana, mana yenilenmesi', branch: 'branch_c', level: 2, effects: { maxMana: 30, manaRegen: 0.03 } },
    { id: 'm_c3', name: 'Verimlilik', description: 'Mana maliyeti %20 azalır, +10 saldırı', branch: 'branch_c', level: 3, effects: { manaCostReduction: 0.2, attack: 10 } },
    { id: 'm_c4', name: 'Arkan Bilgeliği', description: '+40 mana, +8 saldırı', branch: 'branch_c', level: 4, effects: { maxMana: 40, attack: 8 } },
    { id: 'm_c5', name: 'Sonsuz Akış', description: 'Mana maliyeti %30 azalır, mana yenilenmesi', branch: 'branch_c', level: 5, effects: { manaCostReduction: 0.3, manaRegen: 0.05 } },
    { id: 'm_c6', name: 'Arkan Efendisi', description: '+50 mana, +15 saldırı, mana maliyeti %35 azalır', branch: 'branch_c', level: 6, effects: { maxMana: 50, attack: 15, manaCostReduction: 0.35 } },
    { id: 'm_c7', name: 'Zaman Bükücü', description: '+60 mana, mana maliyeti %40 azalır, ulti %35 daha sık, öldürünce bekleme süresi kısalır', branch: 'branch_c', level: 7, effects: { maxMana: 60, manaCostReduction: 0.4, ultimateCdr: 0.35, killRefund: 0.15 } },
  ],
  archer: [
    // Keskin Nişancı (branch_a)
    { id: 'a_a2', name: 'Keskin Göz', description: '%10 kritik şansı', branch: 'branch_a', level: 2, effects: { critChance: 0.1 } },
    { id: 'a_a3', name: 'Zayıf Nokta', description: '+8 saldırı, kritik hasar 1,8 kat', branch: 'branch_a', level: 3, effects: { attack: 8, critMultiplier: 1.8 } },
    { id: 'a_a4', name: 'Ölümcül Nişan', description: '%14 kritik şansı, +5 saldırı', branch: 'branch_a', level: 4, effects: { critChance: 0.14, attack: 5 } },
    { id: 'a_a5', name: 'Tek Atış', description: '+12 saldırı, kritik hasar 2,1 kat', branch: 'branch_a', level: 5, effects: { attack: 12, critMultiplier: 2.1 } },
    { id: 'a_a6', name: 'Hayalet Okçu', description: '%15 kritik şansı, +16 saldırı', branch: 'branch_a', level: 6, effects: { critChance: 0.15, attack: 16 } },
    { id: 'a_a7', name: 'Okçular Kralı', description: '%18 kritik şansı, +20 saldırı, kritik hasar 2,4 kat, öldürünce bekleme süresi kısalır', branch: 'branch_a', level: 7, effects: { critChance: 0.18, attack: 20, critMultiplier: 2.4, killRefund: 0.2 } },
    // Tuzakçı (branch_b)
    { id: 'a_b2', name: 'Zehirli Ok', description: '+8 saldırı, yetenek hasarı %15 artar', branch: 'branch_b', level: 2, effects: { attack: 8, abilityDamageBonus: 0.15 } },
    { id: 'a_b3', name: 'Patlayıcı Ok', description: '+12 saldırı, yetenek hasarı %25 artar', branch: 'branch_b', level: 3, effects: { attack: 12, abilityDamageBonus: 0.25 } },
    { id: 'a_b4', name: 'Ölüm Tuzağı', description: '+10 saldırı, +20 can', branch: 'branch_b', level: 4, effects: { attack: 10, maxHp: 20 } },
    { id: 'a_b5', name: 'Mayın Tarlası', description: 'Yetenek hasarı %40 artar, +8 saldırı', branch: 'branch_b', level: 5, effects: { abilityDamageBonus: 0.4, attack: 8 } },
    { id: 'a_b6', name: 'Kaos Okçusu', description: '+20 saldırı, yetenek hasarı %50 artar', branch: 'branch_b', level: 6, effects: { attack: 20, abilityDamageBonus: 0.5 } },
    { id: 'a_b7', name: 'Zehir Ustası', description: '+25 saldırı, yetenek hasarı %70 artar, vuruşlar %35 ihtimalle zehirler', branch: 'branch_b', level: 7, effects: { attack: 25, abilityDamageBonus: 0.7, poisonInfusion: 0.35 } },
    // İzci (branch_c)
    { id: 'a_c2', name: 'Rüzgar Adımı', description: '+0,3 hız, %10 kaçınma', branch: 'branch_c', level: 2, effects: { speed: 0.3, dodgeChance: 0.1 } },
    { id: 'a_c3', name: 'Sessiz Adım', description: '%15 kaçınma, +20 can', branch: 'branch_c', level: 3, effects: { dodgeChance: 0.15, maxHp: 20 } },
    { id: 'a_c4', name: 'Hayalet Koşucu', description: '+0,4 hız, +8 saldırı', branch: 'branch_c', level: 4, effects: { speed: 0.4, attack: 8 } },
    { id: 'a_c5', name: 'Rüzgar Okçusu', description: '%20 kaçınma, +10 saldırı', branch: 'branch_c', level: 5, effects: { dodgeChance: 0.2, attack: 10 } },
    { id: 'a_c6', name: 'Fırtına İzcisi', description: '+0,5 hız, %25 kaçınma, +15 saldırı', branch: 'branch_c', level: 6, effects: { speed: 0.5, dodgeChance: 0.25, attack: 15 } },
    { id: 'a_c7', name: 'Gölge Ustası', description: '+0,7 hız, %35 kaçınma, +20 saldırı, ulti %30 daha sık', branch: 'branch_c', level: 7, effects: { speed: 0.7, dodgeChance: 0.35, attack: 20, ultimateCdr: 0.3 } },
  ],
  healer: [
    // Kutsal Işık (branch_a) — İyileştirme gücü
    { id: 'h_a2', name: 'Kutsal Dokunuş', description: '+4 saldırı, +15 mana, iyileştirme %15 artar', branch: 'branch_a', level: 2, effects: { attack: 4, maxMana: 15, abilityDamageBonus: 0.15 } },
    { id: 'h_a3', name: 'Işık Seli', description: '+5 saldırı, +25 mana, iyileştirme %25 artar', branch: 'branch_a', level: 3, effects: { attack: 5, maxMana: 25, abilityDamageBonus: 0.25 } },
    { id: 'h_a4', name: 'Kutsal Aura', description: 'Can yenilenmesi, +15 mana', branch: 'branch_a', level: 4, effects: { hpRegen: 0.03, maxMana: 15 } },
    { id: 'h_a5', name: 'İlahi Güç', description: '+7 saldırı, +30 mana, iyileştirme %35 artar', branch: 'branch_a', level: 5, effects: { attack: 7, maxMana: 30, abilityDamageBonus: 0.35 } },
    { id: 'h_a6', name: 'Mucize', description: '+9 saldırı, +40 mana, iyileştirme %50 artar, can yenilenmesi', branch: 'branch_a', level: 6, effects: { attack: 9, maxMana: 40, abilityDamageBonus: 0.5, hpRegen: 0.05 } },
    { id: 'h_a7', name: 'İlahi Kutsama', description: '+12 saldırı, +50 mana, iyileştirme %70 artar, güçlü can yenilenmesi, aura menzili %40 artar', branch: 'branch_a', level: 7, effects: { attack: 12, maxMana: 50, abilityDamageBonus: 0.7, hpRegen: 0.07, auraBoost: 0.4 } },
    // Koruyucu (branch_b) — Savunma
    { id: 'h_b2', name: 'İnanç Kalkanı', description: '+10 savunma, +15 can', branch: 'branch_b', level: 2, effects: { defense: 10, maxHp: 15 } },
    { id: 'h_b3', name: 'Kutsal Zırh', description: '+15 savunma, +20 can', branch: 'branch_b', level: 3, effects: { defense: 15, maxHp: 20 } },
    { id: 'h_b4', name: 'Şifa Bariyeri', description: '+10 savunma, can yenilenmesi', branch: 'branch_b', level: 4, effects: { defense: 10, hpRegen: 0.05 } },
    { id: 'h_b5', name: 'Aziz Duvarı', description: '+20 savunma, +30 can', branch: 'branch_b', level: 5, effects: { defense: 20, maxHp: 30 } },
    { id: 'h_b6', name: 'Yenilmez Şifacı', description: '+25 savunma, +40 can, 5 diken hasarı', branch: 'branch_b', level: 6, effects: { defense: 25, maxHp: 40, thornsDamage: 5 } },
    { id: 'h_b7', name: 'Melek Koruyucu', description: '+35 savunma, +60 can, 10 diken hasarı, ulti %25 daha sık', branch: 'branch_b', level: 7, effects: { defense: 35, maxHp: 60, thornsDamage: 10, ultimateCdr: 0.25 } },
    // Ruh Bağı (branch_c) — Mana ve destek
    { id: 'h_c2', name: 'Ruh Akışı', description: '+20 mana, mana yenilenmesi', branch: 'branch_c', level: 2, effects: { maxMana: 20, manaRegen: 0.04 } },
    { id: 'h_c3', name: 'Enerji Köprüsü', description: 'Mana maliyeti %15 azalır, +5 saldırı', branch: 'branch_c', level: 3, effects: { manaCostReduction: 0.15, attack: 5 } },
    { id: 'h_c4', name: 'Ruh Bağlantısı', description: '+30 mana, mana yenilenmesi', branch: 'branch_c', level: 4, effects: { maxMana: 30, manaRegen: 0.06 } },
    { id: 'h_c5', name: 'Manevi Güç', description: 'Mana maliyeti %25 azalır, +8 saldırı', branch: 'branch_c', level: 5, effects: { manaCostReduction: 0.25, attack: 8 } },
    { id: 'h_c6', name: 'Ruh Ustası', description: '+40 mana, mana maliyeti %30 azalır, mana yenilenmesi', branch: 'branch_c', level: 6, effects: { maxMana: 40, manaCostReduction: 0.3, manaRegen: 0.08 } },
    { id: 'h_c7', name: 'Ruh Efendisi', description: '+50 mana, mana maliyeti %40 azalır, öldürünce bekleme süresi kısalır, aura menzili %40 artar', branch: 'branch_c', level: 7, effects: { maxMana: 50, manaCostReduction: 0.4, killRefund: 0.1, auraBoost: 0.4, manaRegen: 0.1 } },
  ],
  rogue: [
    // Suikastçı (branch_a) — kritik ve ham hasar. Haydut %15 kritik şansıyla başlar.
    { id: 'r_a2', name: 'Keskin Uç', description: '+%8 kritik şansı, +3 saldırı', branch: 'branch_a', level: 2, effects: { critChance: 0.08, attack: 3 } },
    { id: 'r_a3', name: 'Şah Damarı', description: '+5 saldırı, kritik hasar 2 kat', branch: 'branch_a', level: 3, effects: { attack: 5, critMultiplier: 2.0 } },
    { id: 'r_a4', name: 'Pusu', description: '+%10 kritik şansı, +4 saldırı', branch: 'branch_a', level: 4, effects: { critChance: 0.1, attack: 4 } },
    { id: 'r_a5', name: 'Soğukkanlı', description: '+8 saldırı, kritik hasar 2,4 kat', branch: 'branch_a', level: 5, effects: { attack: 8, critMultiplier: 2.4 } },
    { id: 'r_a6', name: 'İnfaz', description: '+%12 kritik şansı, +10 saldırı', branch: 'branch_a', level: 6, effects: { critChance: 0.12, attack: 10 } },
    { id: 'r_a7', name: 'Gece Yarısı Hükmü', description: '+12 saldırı, kritik hasar 2,6 kat, öldürünce bekleme süresi kısalır', branch: 'branch_a', level: 7, effects: { attack: 12, critMultiplier: 2.6, killRefund: 0.25 } },
    // Gölge (branch_b) — hız, kaçınma, Gölge Adımı ve Bıçak Fırtınası hasarı
    { id: 'r_b2', name: 'Hafif Ayak', description: '+0,2 hız, %8 kaçınma', branch: 'branch_b', level: 2, effects: { speed: 0.2, dodgeChance: 0.08 } },
    { id: 'r_b3', name: 'Karanlık Geçit', description: 'Yetenek hasarı %25 artar, +10 mana', branch: 'branch_b', level: 3, effects: { abilityDamageBonus: 0.25, maxMana: 10 } },
    { id: 'r_b4', name: 'Sis Perdesi', description: '%10 kaçınma, +15 can', branch: 'branch_b', level: 4, effects: { dodgeChance: 0.1, maxHp: 15 } },
    { id: 'r_b5', name: 'Gölge Dansı', description: 'Yetenek hasarı %35 artar, +5 saldırı', branch: 'branch_b', level: 5, effects: { abilityDamageBonus: 0.35, attack: 5 } },
    { id: 'r_b6', name: 'İz Bırakmaz', description: '+0,3 hız, %12 kaçınma, +8 saldırı', branch: 'branch_b', level: 6, effects: { speed: 0.3, dodgeChance: 0.12, attack: 8 } },
    { id: 'r_b7', name: 'Gölgelerin Efendisi', description: 'Yetenek hasarı %50 artar, +10 saldırı, ulti %30 daha sık', branch: 'branch_b', level: 7, effects: { abilityDamageBonus: 0.5, attack: 10, ultimateCdr: 0.3 } },
    // Zehirci (branch_c) — zehir ve can çalma
    { id: 'r_c2', name: 'Zehirli Ağız', description: 'Vuruşlar %25 ihtimalle zehirler, +2 saldırı', branch: 'branch_c', level: 2, effects: { poisonInfusion: 0.25, attack: 2 } },
    { id: 'r_c3', name: 'Kan Tadı', description: '%8 can çalma, +10 can', branch: 'branch_c', level: 3, effects: { lifesteal: 0.08, maxHp: 10 } },
    { id: 'r_c4', name: 'Engerek Dişi', description: 'Vuruşlar %45 ihtimalle zehirler, +4 saldırı', branch: 'branch_c', level: 4, effects: { poisonInfusion: 0.45, attack: 4 } },
    { id: 'r_c5', name: 'Yara Kapatan', description: '%8 can çalma, +20 can, +4 savunma', branch: 'branch_c', level: 5, effects: { lifesteal: 0.08, maxHp: 20, defense: 4 } },
    { id: 'r_c6', name: 'Baldıran', description: 'Vuruşlar %65 ihtimalle zehirler, +8 saldırı', branch: 'branch_c', level: 6, effects: { poisonInfusion: 0.65, attack: 8 } },
    { id: 'r_c7', name: 'Kara Dul', description: 'Vuruşlar %85 ihtimalle zehirler, %10 can çalma, +10 saldırı, +25 can', branch: 'branch_c', level: 7, effects: { poisonInfusion: 0.85, lifesteal: 0.1, attack: 10, maxHp: 25 } },
  ],
  alchemist: [
    // Yıkıcı (branch_a) — şişe, Asit Havuzu ve Büyük Karışım hasarı
    { id: 's_a2', name: 'Sert Karışım', description: '+6 saldırı', branch: 'branch_a', level: 2, effects: { attack: 6 } },
    { id: 's_a3', name: 'Kezzap', description: '+5 saldırı, yetenek hasarı %20 artar', branch: 'branch_a', level: 3, effects: { attack: 5, abilityDamageBonus: 0.2 } },
    { id: 's_a4', name: 'Uçucu Öz', description: '+8 saldırı, %10 kritik şansı', branch: 'branch_a', level: 4, effects: { attack: 8, critChance: 0.1 } },
    { id: 's_a5', name: 'Kaynar Kazan', description: '+6 saldırı, +25 can, yetenek hasarı %30 artar', branch: 'branch_a', level: 5, effects: { attack: 6, abilityDamageBonus: 0.3, maxHp: 25 } },
    { id: 's_a6', name: 'Barut Tozu', description: '+17 saldırı, %10 kritik şansı', branch: 'branch_a', level: 6, effects: { attack: 17, critChance: 0.1 } },
    { id: 's_a7', name: 'Felsefe Taşı', description: '+16 saldırı, yetenek hasarı %45 artar, öldürünce bekleme süresi kısalır', branch: 'branch_a', level: 7, effects: { attack: 16, abilityDamageBonus: 0.45, killRefund: 0.2 } },
    // Otacı (branch_b) — dayanıklılık; Büyük Karışım'ın şifası yetenek bonusuyla büyür
    { id: 's_b2', name: 'Şifalı Çay', description: '+15 can, can yenilenmesi', branch: 'branch_b', level: 2, effects: { maxHp: 15, hpRegen: 0.03 } },
    { id: 's_b3', name: 'Kalın Önlük', description: '+8 savunma, +10 can', branch: 'branch_b', level: 3, effects: { defense: 8, maxHp: 10 } },
    { id: 's_b4', name: 'Kuvvet Şurubu', description: 'Yetenek gücü %20 artar, +4 saldırı', branch: 'branch_b', level: 4, effects: { abilityDamageBonus: 0.2, attack: 4 } },
    { id: 's_b5', name: 'Panzehir', description: '+25 can, +8 savunma, can yenilenmesi', branch: 'branch_b', level: 5, effects: { maxHp: 25, defense: 8, hpRegen: 0.04 } },
    { id: 's_b6', name: 'Hayat İksiri', description: 'Yetenek gücü %30 artar, +30 can', branch: 'branch_b', level: 6, effects: { abilityDamageBonus: 0.3, maxHp: 30 } },
    { id: 's_b7', name: 'Ab-ı Hayat', description: '+40 can, +12 savunma, aura menzili %40 artar, ulti %25 daha sık', branch: 'branch_b', level: 7, effects: { maxHp: 40, defense: 12, auraBoost: 0.4, ultimateCdr: 0.25 } },
    // Damıtıcı (branch_c) — mana ve bekleme süresi
    { id: 's_c2', name: 'İnce Süzgeç', description: '+20 mana, mana yenilenmesi', branch: 'branch_c', level: 2, effects: { maxMana: 20, manaRegen: 0.03 } },
    { id: 's_c3', name: 'Tasarruflu Ölçü', description: 'Mana maliyeti %15 azalır, +4 saldırı', branch: 'branch_c', level: 3, effects: { manaCostReduction: 0.15, attack: 4 } },
    { id: 's_c4', name: 'Çift Damıtma', description: '+25 mana, mana yenilenmesi', branch: 'branch_c', level: 4, effects: { maxMana: 25, manaRegen: 0.04 } },
    { id: 's_c5', name: 'Saf Öz', description: 'Mana maliyeti %15 azalır, +6 saldırı', branch: 'branch_c', level: 5, effects: { manaCostReduction: 0.15, attack: 6 } },
    { id: 's_c6', name: 'Usta İşi', description: '+30 mana, +8 saldırı, öldürünce bekleme süresi kısalır', branch: 'branch_c', level: 6, effects: { maxMana: 30, attack: 8, killRefund: 0.15 } },
    { id: 's_c7', name: 'Büyük Eser', description: 'Mana maliyeti %10 azalır, +10 saldırı, ulti %35 daha sık, öldürünce bekleme süresi kısalır', branch: 'branch_c', level: 7, effects: { manaCostReduction: 0.1, attack: 10, ultimateCdr: 0.35, killRefund: 0.15 } },
  ],
} as const;
