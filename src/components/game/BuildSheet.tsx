'use client';

import { useId, type CSSProperties } from 'react';
import type { PlayerState } from '../../../shared/types';
import { CLASS_ROLES, CLASS_SKILLS, CLASS_STATS, SECONDARY_MANA_COSTS, SECONDARY_MAX_COOLDOWNS, TICK_RATE, TALENT_TREE, TALENT_BRANCH_NAMES, totalXpForLevel, xpForLevel } from '../../../shared/types';
import { formatCount, formatStat } from '@/lib/format';
import { Bar, Button, Chip, KeyHint, Modal, Panel, PixelIcon, CLASS_ICON, iconForEmoji } from './ui';
import { HudPortrait } from './hud/HudPortrait';

/**
 * Build sheet — the player's current stats and the talents they picked.
 *
 * Talents were previously invisible the moment they were chosen: TalentSelect is a
 * one-shot modal and nothing else in the game ever showed the branch or the picks
 * again. Opened and closed with Tab.
 */
export function BuildSheet({
  open,
  player,
  ping,
  onClose,
}: {
  open: boolean;
  player: PlayerState;
  ping: number;
  onClose: () => void;
}) {
  const titleId = useId();
  const base = CLASS_STATS[player.class];
  const skills = CLASS_SKILLS[player.class];
  const tree = TALENT_TREE[player.class];
  const taken = tree.filter((t) => player.talents.includes(t.id));
  const branch = player.talentBranch ? TALENT_BRANCH_NAMES[player.class][player.talentBranch] : null;
  const xpNeed = xpForLevel(player.level);
  const xpHave = Math.max(0, player.xp - totalXpForLevel(player.level));

  // Deviations from the class base are highlighted: that is the build.
  const statRows: ReadonlyArray<readonly [string, string, number]> = [
    ['Can', `${Math.ceil(player.hp)} / ${player.maxHp}`, player.maxHp - base.maxHp],
    ['Mana', `${Math.ceil(player.mana)} / ${player.maxMana}`, player.maxMana - base.maxMana],
    ['Saldırı', formatStat(player.attack), player.attack - base.attack],
    ['Savunma', formatStat(player.defense), player.defense - base.defense],
    ['Altın', formatCount(player.gold), 0],
    ['Öldürme', formatCount(player.score), 0],
  ];
  const pingColor = ping === 0 ? 'var(--gu-mute)' : ping < 80 ? 'var(--gu-good)' : ping < 180 ? 'var(--gu-gold)' : 'var(--gu-danger-hi)';

  return (
    <Modal open={open} onClose={onClose} labelledBy={titleId} width={820} freeTab>
      <Panel size="lg" tone="class" color={base.color} className="max-h-[calc(100dvh-32px)] overflow-y-auto p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <div className="gu-pf-portrait" style={{ ['--c' as string]: base.color, width: 64, height: 64 } as CSSProperties}>
            <HudPortrait playerClass={player.class} />
          </div>
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="gu-title gu-title--md truncate">{player.name}</h2>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 text-[15px] font-semibold" style={{ color: base.color }}>
              <PixelIcon name={CLASS_ICON[player.class]} size={12} />
              {base.label} · {CLASS_ROLES[player.class]}
            </p>
          </div>
          <Button size="sm" onClick={onClose} aria-label="Karakter Sayfasını Kapat">
            Kapat <KeyHint>Tab</KeyHint>
          </Button>
        </div>

        <div className="mt-4 flex items-center gap-3">
          <span className="gu-pf-level flex-none" title={`Seviye ${player.level}`}>{player.level}</span>
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-[14px] font-semibold">Seviye {player.level}</span>
              <span className="gu-num text-[13px] text-[color:var(--gu-xp)]">{formatCount(xpHave)} / {formatCount(xpNeed)} XP</span>
            </div>
            <Bar value={xpHave} max={xpNeed} height={10} color="var(--gu-xp)" label="Deneyim" />
          </div>
        </div>

        <div className="mt-5 grid gap-x-8 gap-y-5 md:grid-cols-2">
          <section>
            <h3 className="gu-display mb-1 text-[24px] text-[color:var(--gu-torch)]">Değerler</h3>
            <dl>
              {statRows.map(([k, v, delta]) => (
                <div key={k} className="gu-stat">
                  <dt>{k}</dt>
                  <dd>
                    {v}
                    {delta !== 0 && (
                      <span className="ml-2 text-[13px]" style={{ color: delta > 0 ? 'var(--gu-good)' : 'var(--gu-danger-hi)' }}>
                        {delta > 0 ? '+' : '−'}{formatStat(Math.abs(Math.round(delta * 10) / 10))}
                      </span>
                    )}
                  </dd>
                </div>
              ))}
              <div className="gu-stat">
                <dt>Bağlantı</dt>
                <dd style={{ color: pingColor }}>{ping === 0 ? 'Ölçülüyor' : `${ping} ms`}</dd>
              </div>
            </dl>
            <p className="gu-label mt-2">Yeşil sayılar, sınıfın başlangıç değerine eklediklerin.</p>

            <h3 className="gu-display mb-2 mt-5 text-[24px] text-[color:var(--gu-torch)]">Yetenekler</h3>
            <ul className="flex flex-col gap-2.5">
              <li className="flex gap-2.5">
                <span className="gu-avatar" style={{ ['--c' as string]: base.color, width: 36, height: 36 } as CSSProperties}><PixelIcon name={iconForEmoji(skills.ability.icon)} size={24} /></span>
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 text-[14.5px] font-semibold">{skills.ability.name}<KeyHint>E</KeyHint></p>
                  <p className="gu-label">{skills.ability.description}</p>
                </div>
              </li>
              <li className="flex gap-2.5">
                <span className="gu-avatar" style={{ ['--c' as string]: '#7fb4ff', width: 36, height: 36 } as CSSProperties}><PixelIcon name={iconForEmoji(skills.secondary.icon)} size={24} /></span>
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-1.5 text-[14.5px] font-semibold">
                    {skills.secondary.name}<KeyHint>C</KeyHint><KeyHint>Sağ Tık</KeyHint>
                    <span className="gu-num text-[13px] font-medium text-[color:var(--gu-mute)]">
                      {formatStat(SECONDARY_MAX_COOLDOWNS[player.class] / TICK_RATE)} sn · {SECONDARY_MANA_COSTS[player.class]} mana
                    </span>
                  </p>
                  <p className="gu-label">{skills.secondary.description}</p>
                </div>
              </li>
              <li className="flex gap-2.5">
                <span className="gu-avatar" style={{ ['--c' as string]: 'var(--gu-gold)', width: 36, height: 36 } as CSSProperties}><PixelIcon name={iconForEmoji(skills.ultimate.icon)} size={24} /></span>
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 text-[14.5px] font-semibold">{skills.ultimate.name}<KeyHint>F</KeyHint></p>
                  <p className="gu-label">{skills.ultimate.description}</p>
                </div>
              </li>
              {/* Always on: no key, no cooldown */}
              <li className="flex gap-2.5">
                <span className="gu-avatar" style={{ ['--c' as string]: 'var(--gu-dim)', width: 36, height: 36 } as CSSProperties}><PixelIcon name={iconForEmoji(skills.passive.icon, 'shield')} size={24} /></span>
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 text-[14.5px] font-semibold">{skills.passive.name}<span className="text-[13px] font-medium text-[color:var(--gu-mute)]">Pasif</span></p>
                  <p className="gu-label">{skills.passive.description}</p>
                </div>
              </li>
            </ul>
          </section>

          <section>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h3 className="gu-display text-[24px] text-[color:var(--gu-torch)]">Ustalıklar</h3>
              {branch && <Chip color={base.color}>{branch.name} Dalı</Chip>}
            </div>
            {taken.length === 0 ? (
              <div className="gu-well px-3 py-4">
                <p className="gu-text">Henüz ustalık seçmedin. Seviye atladıkça üç seçenekten birini alacaksın; aldıkların burada birikir.</p>
              </div>
            ) : (
              <ul className="flex flex-col gap-2">
                {taken.map((t) => (
                  <li key={t.id} className="gu-well px-3 py-2.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[14.5px] font-semibold">{t.name}</span>
                      <span className="gu-num flex-none text-[13px] text-[color:var(--gu-mute)]">Sv {t.level}</span>
                    </div>
                    <p className="gu-label mt-0.5 text-[color:var(--gu-dim)]">{t.description}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </Panel>
    </Modal>
  );
}
