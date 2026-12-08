'use client';

import type { CSSProperties } from 'react';
import { CLASS_SKILLS, CLASS_STATS, CLASS_TECHS, SECONDARY_MANA_COSTS, ULTIMATE_UNLOCK_LEVEL } from '../../../shared/types';
import type { PlayerClass } from '../../../shared/types';
import { classSkillIcon } from '@/game/ui/skillIcons';
import { keyLabel, type BindAction } from '@/game/input/keybindings';
import { useKeyBindings } from '@/hooks/useKeyBinding';
import { Icon, KeyHint, SkillIcon } from './ui';
import s from './PauseMenu.module.css';

type Props = { cls: PlayerClass; level: number; weaponName: string; touch: boolean };

/**
 * [pause-menu] "Yetenekler" tab: what the class's every action does, in the words of shared/classes.ts
 * (CLASS_SKILLS) and shared/moves.ts (CLASS_TECHS). The ability bar only told this on mouse hover, a phone
 * never saw it (8 Ara 2026, sahibi: "yeteneklerin ne işe yaradığını nasıl görüyor kullanıcı").
 */
export function SkillsTab({ cls, level, weaponName, touch }: Props) {
  const binds = useKeyBindings();
  const k = CLASS_SKILLS[cls];
  const color = CLASS_STATS[cls].color;
  const ultLocked = level < ULTIMATE_UNLOCK_LEVEL;
  const key = (a: BindAction, extra?: string) => (touch ? null : (
    <span className={s.skillKeys}>
      <KeyHint className={s.key}>{keyLabel(binds[a])}</KeyHint>
      {extra && <KeyHint className={s.key}>{extra}</KeyHint>}
    </span>
  ));
  return (
    <div className={s.skills} style={{ ['--class' as string]: color } as CSSProperties}>
      <p className={s.skillLede}>
        <b>{CLASS_STATS[cls].label}</b> · {k.tagline}
      </p>
      <ul className={s.skillGrid}>
        <li className={s.skillCard}>
          <span className={s.skillIcon}><SkillIcon name={classSkillIcon(cls, 'attack')} size={30} /></span>
          <div className={s.skillText}>
            <p className={s.skillHead}><span className={s.skillName}>Saldırı · {weaponName}</span>{key('attack', touch ? undefined : 'Sol Tık')}</p>
            <p className={s.skillDesc}>{k.attack}</p>
          </div>
        </li>
        <li className={s.skillCard}>
          <span className={s.skillIcon}><SkillIcon name={classSkillIcon(cls, 'ability')} size={30} /></span>
          <div className={s.skillText}>
            <p className={s.skillHead}><span className={s.skillName}>{k.ability.name}</span>{key('ability')}</p>
            <p className={s.skillDesc}>{k.ability.description}</p>
          </div>
        </li>
        <li className={s.skillCard}>
          <span className={s.skillIcon}><SkillIcon name={classSkillIcon(cls, 'secondary')} size={30} /></span>
          <div className={s.skillText}>
            <p className={s.skillHead}>
              <span className={s.skillName}>{k.secondary.name}</span>
              <span className={s.skillTag}>{SECONDARY_MANA_COSTS[cls]} Mana</span>
              {key('skill2', touch ? undefined : 'Sağ Tık')}
            </p>
            <p className={s.skillDesc}>{k.secondary.description}</p>
          </div>
        </li>
        <li className={s.skillCard} data-locked={ultLocked ? '' : undefined}>
          <span className={s.skillIcon}><SkillIcon name={classSkillIcon(cls, 'ultimate')} size={30} /></span>
          <div className={s.skillText}>
            <p className={s.skillHead}>
              <span className={s.skillName}>{k.ultimate.name}</span>
              <span className={s.skillTag} data-gold="">{ultLocked ? `Ulti · Sv ${ULTIMATE_UNLOCK_LEVEL}'te açılır` : 'Ulti'}</span>
              {key('ultimate')}
            </p>
            <p className={s.skillDesc}>{k.ultimate.description}</p>
          </div>
        </li>
        <li className={`${s.skillCard} ${s.skillWide}`}>
          <span className={s.skillIcon}><Icon name="shield" size={20} color={color} /></span>
          <div className={s.skillText}>
            <p className={s.skillHead}><span className={s.skillName}>{k.passive.name}</span><span className={s.skillTag}>Pasif · hep açık</span></p>
            <p className={s.skillDesc}>{k.passive.description}</p>
          </div>
        </li>
        {CLASS_TECHS[cls].map((t) => (
          <li key={t.name} className={`${s.skillCard} ${s.skillWide}`}>
            <span className={s.skillIcon}><Icon name="bolt" size={20} color="var(--gu-gold)" /></span>
            <div className={s.skillText}>
              <p className={s.skillHead}><span className={s.skillName}>{t.name}</span><span className={s.skillTag} data-gold="">Teknik</span></p>
              <p className={s.skillDesc}>{t.text}</p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
