'use client';

import { useId, useMemo, type CSSProperties } from 'react';
import type { PlayerState } from '../../../shared/types';
import { CLASS_ROLES, CLASS_SKILLS, CLASS_STATS, SECONDARY_MANA_COSTS, SECONDARY_MAX_COOLDOWNS, TICK_RATE, TALENT_TREE, TALENT_BRANCH_NAMES, totalXpForLevel, xpForLevel } from '../../../shared/types';
import {
  BOONS, BOON_IDS, EVOLUTIONS, RELICS, RELIC_MAX_RANK, RELIC_RARITY, RELIC_TAGS, RELIC_TAG_INFO, SET_BONUSES, CLASS_RESONANCE, RESONANCE_TAG_NEED,
  computeBuild, resonanceActive, decodeBoons, decodeRelics, isEvolutionId,
} from '../../../shared/types';
import { formatCount, formatStat } from '@/lib/format';
import { Bar, BoundKey, Button, Chip, KeyHint, Modal, Panel, Icon, SkillIcon, CLASS_ICON, iconForEmoji, type IconName } from './ui';
import { HudPortrait } from './hud/HudPortrait';
import { classSkillIcon } from '@/game/ui/skillIcons';

/**
 * Build sheet — the player's current stats, the talents they picked and the
 * run's relics: ranks, set progress per tag (n/3 with both bonus texts),
 * boons and an evolved weapon.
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
  const relics = useMemo(() => decodeRelics(player.relics), [player.relics]);
  const boons = useMemo(() => decodeBoons(player.boons), [player.boons]);
  const tagCounts = useMemo(() => computeBuild(relics).tagCounts, [relics]);
  const resonance = CLASS_RESONANCE[player.class];
  const resonanceOn = resonanceActive(player.class, tagCounts);
  const resonanceHave = resonance.tags.filter((t) => tagCounts[t] >= RESONANCE_TAG_NEED).length;
  const evolution = player.evolved && isEvolutionId(player.evolved) ? EVOLUTIONS[player.evolved] : null;
  const setTags = RELIC_TAGS.filter((t) => tagCounts[t] > 0);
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
      <Panel size="lg" className="max-h-[calc(100dvh-32px)] overflow-y-auto p-4 sm:p-6">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <div className="gu-pf-portrait m-1" style={{ ['--c' as string]: base.color, width: 60, height: 60 } as CSSProperties}>
            <HudPortrait playerClass={player.class} cosmetic={player.cosmetic} />
          </div>
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="gu-title gu-title--md truncate">{player.name}</h2>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 text-[15px] font-semibold" style={{ color: base.color }}>
              <Icon name={CLASS_ICON[player.class]} size={16} />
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

        <hr className="gu-orn-rule my-5" />
        <section>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h3 className="gu-h">Taşıdığın Tılsımlar</h3>
            <span className="gu-label">{relics.length} tılsım · azami derece {RELIC_MAX_RANK}</span>
          </div>

          {evolution && (
            <div className="gu-well mb-3 flex items-start gap-3 px-3 py-2.5" style={{ boxShadow: `inset 3px 0 0 0 ${evolution.color}` }}>
              <span className="gu-avatar" style={{ ['--c' as string]: evolution.color, width: 36, height: 36 } as CSSProperties}><Icon name="star" size={24} /></span>
              <div className="min-w-0">
                <p className="text-[14.5px] font-semibold" style={{ color: evolution.color }}>Evrilmiş Silah: {evolution.name}</p>
                <p className="gu-label text-[color:var(--gu-dim)]">{evolution.description}</p>
              </div>
            </div>
          )}

          <div className="gu-well mb-3 px-3 py-2.5" style={{ boxShadow: resonanceOn ? 'inset 3px 0 0 0 var(--gu-gold)' : undefined }}>
            <p className="text-[14.5px] font-semibold" style={{ color: resonanceOn ? 'var(--gu-gold)' : undefined }}>
              Sınıf Uyumu: {resonance.name} {resonanceOn ? '· Açık' : `· ${Math.min(resonanceHave, resonance.minTags)}/${resonance.minTags}`}
            </p>
            <p className="gu-label text-[color:var(--gu-dim)]">
              {resonance.tags.map((t) => RELIC_TAG_INFO[t].name).join(', ')} etiketlerinden {resonance.minTags} tanesinde {RESONANCE_TAG_NEED}'şer tılsım: {resonance.text}
            </p>
          </div>

          {relics.length === 0 ? (
            <div className="gu-well px-3 py-4">
              <p className="gu-text">Henüz tılsımın yok. Hazine ve şampiyon odaları, boss'lar, sunaklar ve dükkân tılsım sunar; aynı türden üç tanesi set olur.</p>
            </div>
          ) : (
            <ul className="grid gap-2 sm:grid-cols-2">
              {relics.map((r) => {
                const def = RELICS[r.id];
                const color = RELIC_RARITY[def.rarity].color;
                return (
                  <li key={r.id} className="gu-well flex gap-2.5 px-3 py-2.5">
                    <span className="gu-avatar" style={{ ['--c' as string]: color, width: 36, height: 36 } as CSSProperties}>
                      <Icon name={def.icon as IconName} size={24} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-[14.5px] font-semibold" style={{ color }}>{def.name}</span>
                        <span className="gu-rank flex-none" style={{ ['--c' as string]: color } as CSSProperties} aria-label={`Derece ${r.rank} / ${RELIC_MAX_RANK}`}>
                          {Array.from({ length: RELIC_MAX_RANK }, (_, i) => <i key={i} data-on={i < r.rank ? '' : undefined} />)}
                        </span>
                      </div>
                      <p className="gu-label mt-0.5 text-[color:var(--gu-dim)]">{def.describe(r.rank)}</p>
                      <p className="mt-1 flex flex-wrap gap-x-2 text-[12.5px] font-semibold">
                        {def.tags.map((t) => <span key={t} style={{ color: RELIC_TAG_INFO[t].color }}>{RELIC_TAG_INFO[t].name}</span>)}
                        {def.partyOnly && <span className="text-[color:var(--gu-mute)]">Takımda</span>}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          {setTags.length > 0 && (
            <>
              <h4 className="gu-h mb-2 mt-5 text-[15px]">Açık Setler</h4>
              <ul className="grid gap-2 sm:grid-cols-2">
                {setTags.map((t) => {
                  const info = RELIC_TAG_INFO[t];
                  const n = tagCounts[t];
                  return (
                    <li key={t} className="gu-well px-3 py-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 text-[14.5px] font-semibold" style={{ color: info.color }}>
                          <Icon name={info.icon as IconName} size={16} />{info.name}
                        </span>
                        <span className="gu-num text-[13px] font-semibold" style={{ color: info.color }}>{Math.min(n, 3)}/3</span>
                      </div>
                      <Bar className="mt-1.5" value={Math.min(n, 3)} max={3} height={6} color={info.color} label={`${info.name} seti`} />
                      <ul className="mt-1.5 flex flex-col gap-0.5">
                        {SET_BONUSES[t].map((b) => {
                          const on = n >= b.need;
                          return (
                            <li key={b.need} className="flex gap-2 text-[13px] leading-snug" style={{ color: on ? 'var(--gu-parch)' : 'var(--gu-mute)' }}>
                              <span className="gu-num flex-none font-semibold" style={{ color: on ? info.color : undefined }}>{b.need}</span>
                              <span>{b.text}</span>
                            </li>
                          );
                        })}
                      </ul>
                    </li>
                  );
                })}
              </ul>
            </>
          )}

          {BOON_IDS.some((id) => (boons[id] ?? 0) > 0) && (
            <div className="mt-4 flex flex-wrap items-center gap-1">
              <span className="gu-label mr-1">Lütuflar</span>
              {BOON_IDS.filter((id) => (boons[id] ?? 0) > 0).map((id) => (
                <Chip key={id} color="var(--gu-parch)">
                  <Icon name={BOONS[id].icon as IconName} size={16} />
                  {BOONS[id].name} <span className="gu-num">×{boons[id]}</span>
                </Chip>
              ))}
            </div>
          )}
        </section>

        <hr className="gu-orn-rule my-6" />
        <div className="grid gap-x-8 gap-y-6 md:grid-cols-2">
          <section>
            <h3 className="gu-h mb-1">Temel Değerler</h3>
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

            <h3 className="gu-h mb-3 mt-6">Sınıf Yetenekleri</h3>
            <ul className="flex flex-col gap-2.5">
              <li className="flex gap-2.5">
                <span className="gu-avatar" style={{ ['--c' as string]: base.color, width: 36, height: 36 } as CSSProperties}><SkillIcon name={classSkillIcon(player.class, 'ability')} size={28} /></span>
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 text-[14.5px] font-semibold">{skills.ability.name}<BoundKey action="ability" /></p>
                  <p className="gu-label">{skills.ability.description}</p>
                </div>
              </li>
              <li className="flex gap-2.5">
                <span className="gu-avatar" style={{ ['--c' as string]: '#7fb4ff', width: 36, height: 36 } as CSSProperties}><SkillIcon name={classSkillIcon(player.class, 'secondary')} size={28} /></span>
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-1.5 text-[14.5px] font-semibold">
                    {skills.secondary.name}<BoundKey action="skill2" /><KeyHint>Sağ Tık</KeyHint>
                    <span className="gu-num text-[13px] font-medium text-[color:var(--gu-mute)]">
                      {formatStat(SECONDARY_MAX_COOLDOWNS[player.class] / TICK_RATE)} sn · {SECONDARY_MANA_COSTS[player.class]} mana
                    </span>
                  </p>
                  <p className="gu-label">{skills.secondary.description}</p>
                </div>
              </li>
              <li className="flex gap-2.5">
                <span className="gu-avatar" style={{ ['--c' as string]: 'var(--gu-gold)', width: 36, height: 36 } as CSSProperties}><SkillIcon name={classSkillIcon(player.class, 'ultimate')} size={28} /></span>
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 text-[14.5px] font-semibold">{skills.ultimate.name}<BoundKey action="ultimate" /></p>
                  <p className="gu-label">{skills.ultimate.description}</p>
                </div>
              </li>
              {/* Always on: no key, no cooldown */}
              <li className="flex gap-2.5">
                <span className="gu-avatar" style={{ ['--c' as string]: 'var(--gu-dim)', width: 36, height: 36 } as CSSProperties}><Icon name={iconForEmoji(skills.passive.icon, 'shield')} size={24} /></span>
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 text-[14.5px] font-semibold">{skills.passive.name}<span className="text-[13px] font-medium text-[color:var(--gu-mute)]">Pasif</span></p>
                  <p className="gu-label">{skills.passive.description}</p>
                </div>
              </li>
            </ul>
          </section>

          <section>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h3 className="gu-h">Seçtiğin Ustalıklar</h3>
              {branch && <Chip color={base.color}>{branch.name} Dalı</Chip>}
            </div>
            {taken.length === 0 ? (
              <div className="gu-well px-3 py-4">
                <p className="gu-text">Henüz ustalık seçmedin. Seviye atladıkça üç karttan birini alacaksın; aldıkların burada birikir.</p>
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
