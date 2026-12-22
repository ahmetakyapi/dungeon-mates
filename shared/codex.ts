// ==========================================
// Dungeon Mates — Kodeks
//
// Görülen ve öldürülen canavarlar (boss anlatısıyla), bulunan tılsımlar,
// silahlar ve Kayıp Sayfalar. Hesap yok: durum cihazda
// (src/lib/codex-store.ts, kendi anahtarı); buradaki saf fonksiyonlar onu
// yalnız sunucunun sefer özetiyle (`RunSummary.party.floors`) ilerletir.
// İstemci kendi gözlemini eklemez. Aynı sefer iki kez işlenmez (`runId`).
// ==========================================

import type { MonsterType } from './monsters';
import { BOSS_TYPES, MONSTER_STATS, isBossMonster } from './monsters';
import type { RelicId } from './relics';
import { RELIC_IDS, isRelicId } from './relics';
import { WEAPONS, WEAPON_BY_ID } from './weapons';
import { FLOOR_MEMORIES, LORE_PAGES, isLorePageId, isMemoryFloor } from './lore';
import type { RunSummary } from './run-stats';

export const CODEX_STATE_VERSION = 1;
const APPLIED_KEPT = 16;

export type CodexState = {
  v: number;
  seen: MonsterType[];
  kills: Partial<Record<MonsterType, number>>;
  relics: RelicId[];
  weapons: string[];
  pages: string[];
  /** Dinlenen Köz Anıları (kat). */
  memories: number[];
  appliedRuns: string[];
  /** İşlenen sefer sayısı. */
  runs: number;
};

/** Kodeks'te sırayla görünen canavarlar: önce sıradanlar, sonra Bekçiler ve boss'lar. */
export const CODEX_MONSTERS: readonly MonsterType[] = (() => {
  const all = Object.keys(MONSTER_STATS) as MonsterType[];
  const normal = all.filter((t) => !isBossMonster(t));
  const bosses = all.filter((t) => isBossMonster(t));
  // Hikâye boss'ları hikâye sırasıyla, Bekçiler önde.
  bosses.sort((a, b) => (BOSS_TYPES.indexOf(a) + 1 || 0) - (BOSS_TYPES.indexOf(b) + 1 || 0));
  return normal.concat(bosses);
})();

export const CODEX_WEAPONS: readonly string[] = WEAPONS.map((w) => w.id);

export function emptyCodex(): CodexState {
  return { v: CODEX_STATE_VERSION, seen: [], kills: {}, relics: [], weapons: [], pages: [], memories: [], appliedRuns: [], runs: 0 };
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
const numbers = (v: unknown): number[] => (Array.isArray(v) ? v.filter((x): x is number => typeof x === 'number') : []);
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);
const isMonsterType = (v: string): v is MonsterType => Object.prototype.hasOwnProperty.call(MONSTER_STATS, v);
const uniq = <T,>(xs: T[]): T[] => Array.from(new Set(xs));

/** Saklanan veriyi güvenli bir duruma çevir; hiçbir girdi fırlatmaz. */
export function normalizeCodex(raw: unknown): CodexState {
  if (!isRecord(raw)) return emptyCodex();
  const kills: Partial<Record<MonsterType, number>> = {};
  if (isRecord(raw.kills)) {
    for (const [k, v] of Object.entries(raw.kills)) if (isMonsterType(k) && num(v) > 0) kills[k] = num(v);
  }
  return {
    v: CODEX_STATE_VERSION,
    seen: uniq(strings(raw.seen).filter(isMonsterType)),
    kills,
    relics: uniq(strings(raw.relics).filter(isRelicId)),
    weapons: uniq(strings(raw.weapons).filter((id) => id in WEAPON_BY_ID)),
    pages: uniq(strings(raw.pages).filter(isLorePageId)),
    memories: uniq(numbers(raw.memories).filter(isMemoryFloor)),
    appliedRuns: strings(raw.appliedRuns).slice(-APPLIED_KEPT),
    runs: num(raw.runs),
  };
}

/** Bu seferle Kodeks'e ilk kez giren şeyler: oyun sonunda "Yeni" olarak açılır. */
export type CodexReveal = {
  monsters: MonsterType[];
  /** İlk kez öldürülen boss / Bekçi (anlatısı açılır). */
  bosses: MonsterType[];
  relics: RelicId[];
  weapons: string[];
  pages: string[];
  memories: number[];
};

export function revealCount(r: CodexReveal): number {
  return r.monsters.length + r.relics.length + r.weapons.length + r.pages.length + r.memories.length;
}

export type ApplyCodexResult = { state: CodexState; applied: boolean; reveal: CodexReveal };

const emptyReveal = (): CodexReveal => ({ monsters: [], bosses: [], relics: [], weapons: [], pages: [], memories: [] });

/**
 * Seferin sayaçlarını Kodeks'e işle. Takımın gördükleri herkese yazılır. Eski
 * sunucunun özetinde `floors` yoksa değişmez.
 *
 * `final` (biten sefer): öldürme sayıları eklenir, sefer bir daha işlenmez.
 * `final: false` (süren seferin ara sayaçları): yalnız kümeler birleşir —
 * görülen canavar, tılsım, silah, sayfa — ki Kodeks sefer sürerken dolsun ve
 * yarıda kalan sefer bir şey kaybettirmesin; birleşme tekrar edilebilir.
 */
export function applyRunToCodex(input: CodexState, run: Pick<RunSummary, 'runId' | 'party'>, final = true): ApplyCodexResult {
  const f = run.party?.floors;
  if (!run.runId || !f || input.appliedRuns.includes(run.runId)) return { state: input, applied: false, reveal: emptyReveal() };
  const reveal = emptyReveal();
  const seen = input.seen.slice();
  const kills = { ...input.kills };
  const killedTypes = Object.keys(f.killsByType ?? {}).filter(isMonsterType);
  for (const t of uniq(strings(f.seen).filter(isMonsterType).concat(killedTypes))) {
    if (!seen.includes(t)) { seen.push(t); reveal.monsters.push(t); }
  }
  for (const t of final ? killedTypes : []) {
    const n = num(f.killsByType[t]);
    if (n <= 0) continue;
    if (isBossMonster(t) && !(input.kills[t] ?? 0)) reveal.bosses.push(t);
    kills[t] = (kills[t] ?? 0) + n;
  }
  const relics = input.relics.slice();
  for (const id of uniq(strings(f.relics).filter(isRelicId))) if (!relics.includes(id)) { relics.push(id); reveal.relics.push(id); }
  const weapons = input.weapons.slice();
  for (const id of uniq(strings(f.weapons).filter((w) => w in WEAPON_BY_ID))) if (!weapons.includes(id)) { weapons.push(id); reveal.weapons.push(id); }
  const pages = input.pages.slice();
  for (const id of uniq(strings(f.lorePages).filter(isLorePageId))) if (!pages.includes(id)) { pages.push(id); reveal.pages.push(id); }
  const memories = input.memories.slice();
  for (const n of uniq(numbers(f.memories).filter(isMemoryFloor))) if (!memories.includes(n)) { memories.push(n); reveal.memories.push(n); }
  if (!final) {
    const changed = revealCount(reveal) > 0;
    return { state: changed ? { ...input, seen, relics, weapons, pages, memories } : input, applied: changed, reveal };
  }
  return {
    state: {
      ...input, seen, kills, relics, weapons, pages, memories,
      appliedRuns: input.appliedRuns.concat(run.runId).slice(-APPLIED_KEPT),
      runs: input.runs + 1,
    },
    applied: true,
    reveal,
  };
}

export type CodexSection = 'monsters' | 'relics' | 'weapons' | 'pages' | 'memories';

export type CodexProgress = Record<CodexSection, { found: number; total: number }> & { pct: number };

export function codexProgress(s: CodexState): CodexProgress {
  const monsters = { found: s.seen.length, total: CODEX_MONSTERS.length };
  const relics = { found: s.relics.length, total: RELIC_IDS.length };
  const weapons = { found: s.weapons.length, total: CODEX_WEAPONS.length };
  const pages = { found: s.pages.length, total: LORE_PAGES.length };
  const memories = { found: s.memories.length, total: Object.keys(FLOOR_MEMORIES).length };
  const found = monsters.found + relics.found + weapons.found + pages.found + memories.found;
  const total = monsters.total + relics.total + weapons.total + pages.total + memories.total;
  return { monsters, relics, weapons, pages, memories, pct: total > 0 ? found / total : 0 };
}

export const CODEX_SECTION_LABEL: Record<CodexSection, string> = {
  monsters: 'Canavarlar', relics: 'Tılsımlar', weapons: 'Silahlar', pages: 'Kayıp Sayfalar', memories: 'Köz Anıları',
};

/** Henüz eksik olan ve tamamlanmaya en yakın bölüm (sıradaki hedef önizlemesi). */
export function nearestCodexSection(s: CodexState): { section: CodexSection; left: number } | null {
  const p = codexProgress(s);
  let best: { section: CodexSection; left: number; ratio: number } | null = null;
  for (const section of ['monsters', 'relics', 'weapons', 'pages', 'memories'] as CodexSection[]) {
    const { found, total } = p[section];
    if (found >= total) continue;
    const ratio = found / total;
    if (!best || ratio > best.ratio) best = { section, left: total - found, ratio };
  }
  return best ? { section: best.section, left: best.left } : null;
}
