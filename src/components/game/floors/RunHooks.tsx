'use client';

import { type CSSProperties } from 'react';
import type { RunSummary } from '../../../../shared/types';
import {
  ACHIEVEMENTS, FLOOR_MEMORIES, CODEX_SECTION_LABEL, MARK_UNLOCKS, LORE_PAGE_BY_ID, MONSTER_NAMES, RELICS, WEAPON_BY_ID,
  achievementProgress, floorProgress, nearestCodexSection, nextRankReward, rankLevelForXp, revealCount,
  totalXpForRankLevel, unlockedMarks,
} from '../../../../shared/types';
import { useChallenges, useLastRun } from '@/lib/challenge-store';
import { useCodex, useCodexReveal } from '@/lib/codex-store';
import { CodexButton } from '../codex/CodexButton';
import { Icon, Panel, type IconName } from '../ui';

/** Yakın kaçış sayılan başarım ilerlemesi (oran). */
const NEAR_ACHIEVEMENT = 0.6;
const num = (n: number): string => Math.round(n).toLocaleString('tr-TR');

function Line({ icon, color, children }: { icon: IconName; color: string; children: React.ReactNode }) {
  return (
    <li className="rh-line">
      <Icon name={icon} size={18} color={color} />
      <span className="min-w-0 flex-1">{children}</span>
    </li>
  );
}

/**
 * Oyun sonu "bir sefer daha" bloğu: bu seferin Kodeks'e kattıkları, kıl payı
 * kaçanlar ve sıradaki hedef. Hepsi sunucunun özetinden ve yerel kayıtlardan
 * okunur; sayı uydurulmaz.
 */
export function RunHooks({ summary, victory, floorsCleared }: { summary: RunSummary | null; victory: boolean; floorsCleared: number }) {
  const challenges = useChallenges();
  const last = useLastRun();
  const codex = useCodex();
  const reveal = useCodexReveal();
  if (!summary || !challenges || !codex) return null;

  const r = reveal && reveal.runId === summary.runId ? reveal.reveal : null;
  const f = summary.party?.floors;

  // Kıl payı
  const near: React.ReactNode[] = [];
  if (!victory && f?.bossLeft && f.bossLeft.hpFrac > 0) {
    const pct = Math.max(1, Math.round(f.bossLeft.hpFrac * 100));
    near.push(<Line key="boss" icon="skull" color="var(--gu-danger-hi)">{MONSTER_NAMES[f.bossLeft.type].name} düştüğünde canının <b className="gu-num">%{pct}</b>'i kalmıştı.</Line>);
  }
  const story = summary.mode === 'story' || summary.mode === 'daily' || summary.mode === 'weekly' || summary.mode === 'cursed';
  if (!victory && story) {
    const total = floorProgress(summary.mode, 1).total;
    const left = Math.max(0, total - floorsCleared);
    if (left > 0 && left <= 4) near.push(<Line key="floors" icon="stairs" color="var(--gu-torch)">Karanmir&apos;e <b className="gu-num">{left}</b> kat kalmıştı.</Line>);
  }
  let bestAch: { title: string; value: number; target: number } | null = null;
  for (const a of ACHIEVEMENTS) {
    if (challenges.achievements.includes(a.id)) continue;
    const v = achievementProgress(a, challenges);
    const ratio = v / a.target;
    if (ratio >= NEAR_ACHIEVEMENT && ratio < 1 && (!bestAch || ratio > bestAch.value / bestAch.target)) bestAch = { title: a.title, value: v, target: a.target };
  }
  if (bestAch) near.push(<Line key="ach" icon="trophy" color="var(--gu-gold)">{bestAch.title}: <b className="gu-num">{num(bestAch.value)}/{num(bestAch.target)}</b></Line>);

  // Sıradaki hedef
  const level = rankLevelForXp(challenges.xp);
  const reward = nextRankReward(level);
  const xpLeft = reward ? Math.max(0, totalXpForRankLevel(reward.level) - challenges.xp) : 0;
  const nearestSection = nearestCodexSection(codex);
  const unlocked = unlockedMarks(challenges);
  const newAch = last && last.runId === summary.runId ? last.result.achievements : [];

  const newTags: { key: string; label: string; color: string; icon: IconName }[] = [];
  if (r) {
    for (const t of r.bosses) newTags.push({ key: `b${t}`, label: `${MONSTER_NAMES[t].name} anlatısı`, color: 'var(--gu-gold)', icon: 'crown' });
    for (const t of r.monsters) newTags.push({ key: `m${t}`, label: MONSTER_NAMES[t].name, color: 'var(--gu-danger-hi)', icon: 'skull' });
    for (const id of r.pages) newTags.push({ key: `p${id}`, label: LORE_PAGE_BY_ID[id]?.title ?? 'Kayıp Sayfa', color: 'var(--gu-gold)', icon: 'book' });
    for (const f of r.memories) newTags.push({ key: `a${f}`, label: FLOOR_MEMORIES[f].title, color: 'var(--gu-torch)', icon: 'flame' });
    for (const id of r.relics) newTags.push({ key: `r${id}`, label: RELICS[id].name, color: 'var(--gu-mana)', icon: 'gem' });
    for (const id of r.weapons) newTags.push({ key: `w${id}`, label: WEAPON_BY_ID[id]?.name ?? id, color: 'var(--gu-torch)', icon: 'sword' });
  }

  return (
    <Panel className="rh-root p-4 sm:p-5" data-run-hooks>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="gu-h">Bir Sefer Daha</h3>
        <CodexButton className="gu-btn" label="Keşif Defterini Aç" />
      </div>

      {r && revealCount(r) + r.bosses.length > 0 && (
        <div>
          <p className="gu-label mb-2">Keşif Defterine yeni girenler</p>
          <div className="rh-new">
            {newTags.slice(0, 14).map((t) => (
              <span key={t.key} className="rh-tag" style={{ ['--c' as string]: t.color } as CSSProperties}>
                <Icon name={t.icon} size={14} color={t.color} /> {t.label}
              </span>
            ))}
            {newTags.length > 14 && <span className="rh-tag">+{newTags.length - 14}</span>}
          </div>
        </div>
      )}

      <div className="rh-cols">
        <div>
          <p className="gu-label mb-2">Kıl payı</p>
          <ul className="rh-list">
            {near.length > 0 ? near : <Line icon="check" color="var(--gu-good)">Bu sefer kaçan bir şey yok. Sıradaki hedefe bak.</Line>}
          </ul>
        </div>
        <div>
          <p className="gu-label mb-2">Sıradaki hedef</p>
          <ul className="rh-list">
            {reward && (
              <Line icon="star" color="var(--gu-xp)">
                {reward.label}
                <small>Rütbe {reward.level} · <span className="gu-num">{num(xpLeft)}</span> XP kaldı</small>
              </Line>
            )}
            {nearestSection && (
              <Line icon="book" color="var(--gu-gold)">
                Keşif Defteri: {CODEX_SECTION_LABEL[nearestSection.section]}
                <small><span className="gu-num">{nearestSection.left}</span> kayıt eksik</small>
              </Line>
            )}
            {newAch.map((a) => (
              <Line key={a.id} icon="trophy" color="var(--gu-good)">Başarım açıldı: {a.title}</Line>
            ))}
            <Line icon="spark" color="var(--gu-dim)">
              Nişan <span className="gu-num">{unlocked.length}/{MARK_UNLOCKS.length}</span> açık
            </Line>
          </ul>
        </div>
      </div>
    </Panel>
  );
}
