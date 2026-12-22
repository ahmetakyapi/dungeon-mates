'use client';

import type { CSSProperties, ReactNode } from 'react';
import { CLASS_SKILLS, CLASS_STATS, CLASS_TECHS, SECONDARY_MANA_COSTS, ULTIMATE_UNLOCK_LEVEL } from '../../../shared/types';
import type { PlayerClass } from '../../../shared/types';
import { classSkillIcon } from '@/game/ui/skillIcons';
import type { BindAction } from '@/game/input/keybindings';
import { useKeyBindings, usePadInUse } from '@/hooks/useKeyBinding';
import { actionLabel } from '@/lib/keybind-store';
import { Icon, KeyHint, SkillIcon } from './ui';
import s from './PauseMenu.module.css';

type Props = { cls: PlayerClass; level: number; weaponName: string; touch: boolean };

type RowProps = {
  icon: ReactNode;
  name: string;
  tag: string;
  tone?: 'mana' | 'gold' | 'dim';
  desc: string;
  keys?: string[];
  locked?: boolean;
};

function SkillRow({ icon, name, tag, tone, desc, keys, locked }: RowProps) {
  return (
    <li className={s.skillRow} data-tone={tone} data-locked={locked ? '' : undefined}>
      <span className={s.skillIcon}>{icon}</span>
      <div className={s.skillText}>
        <p className={s.skillHead}>
          <span className={s.skillName}>{name}</span>
          <span className={s.skillTag}>{locked && <Icon name="lock" size={12} />}{tag}</span>
        </p>
        <p className={s.skillDesc}>{desc}</p>
      </div>
      {keys && keys.length > 0 && (
        <span className={s.skillKeys}>
          {keys.map((k) => <KeyHint key={k} className={s.key}>{k}</KeyHint>)}
        </span>
      )}
    </li>
  );
}

/**
 * [pause-menu] "Yetenekler" tab: what the class's every action does, in the words of shared/classes.ts
 * (CLASS_SKILLS) and shared/moves.ts (CLASS_TECHS). The ability bar only told this on mouse hover, a phone
 * never saw it (8 Ara 2026, sahibi: "yeteneklerin ne işe yaradığını nasıl görüyor kullanıcı"). One full-width
 * row per action, so every description reads in one or two lines and the column fills evenly.
 */
export function SkillsTab({ cls, level, weaponName, touch }: Props) {
  useKeyBindings();
  const pad = usePadInUse();
  const k = CLASS_SKILLS[cls];
  const stats = CLASS_STATS[cls];
  const ultLocked = level < ULTIMATE_UNLOCK_LEVEL;
  const keys = (a: BindAction, mouse?: string): string[] | undefined =>
    touch ? undefined : mouse && !pad ? [actionLabel(a), mouse] : [actionLabel(a)];
  const sicon = (slot: 'attack' | 'ability' | 'secondary' | 'ultimate') => <SkillIcon name={classSkillIcon(cls, slot)} size={34} />;
  return (
    <div className={s.skills} style={{ ['--class' as string]: stats.color } as CSSProperties}>
      <p className={s.skillLede}>
        <span className={s.skillClass}>{stats.label}</span>
        <span>{k.tagline}</span>
      </p>
      <ul className={s.skillList} aria-label="Etkin yetenekler">
        <SkillRow icon={sicon('attack')} name={weaponName} tag="Saldırı" desc={k.attack} keys={keys('attack', 'Sol Tık')} />
        <SkillRow icon={sicon('ability')} name={k.ability.name} tag="Yetenek" desc={k.ability.description} keys={keys('ability')} />
        <SkillRow
          icon={sicon('secondary')} name={k.secondary.name} tag={`İkinci Yetenek · ${SECONDARY_MANA_COSTS[cls]} Mana`} tone="mana"
          desc={k.secondary.description} keys={keys('skill2', 'Sağ Tık')}
        />
        <SkillRow
          icon={sicon('ultimate')} name={k.ultimate.name} tag={ultLocked ? `Ulti · ${ULTIMATE_UNLOCK_LEVEL}. seviyede açılır` : 'Ulti'} tone="gold"
          desc={k.ultimate.description} keys={keys('ultimate')} locked={ultLocked}
        />
      </ul>
      <h3 className={s.skillSection}>Pasif ve Teknikler</h3>
      <ul className={s.skillList} aria-label="Pasif ve teknikler">
        <SkillRow icon={<Icon name="shield" size={22} color={stats.color} />} name={k.passive.name} tag="Pasif, hep açık" tone="dim" desc={k.passive.description} />
        {CLASS_TECHS[cls].map((t) => (
          <SkillRow key={t.name} icon={<Icon name="bolt" size={22} color="var(--gu-gold)" />} name={t.name} tag="Teknik" tone="gold" desc={t.text} />
        ))}
      </ul>
    </div>
  );
}
