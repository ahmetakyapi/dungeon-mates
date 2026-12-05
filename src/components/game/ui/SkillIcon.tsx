import { memo } from 'react';
import { OUTLINE, OUTLINE_COLOR, SKILL_ICONS, tonePalette, type SkillIconDef, type SkillIconName } from '@/game/ui/skillIcons';

type SkillIconProps = {
  name: SkillIconName;
  /** Kenar, CSS px. */
  size?: number;
  /** İkonun kendi rengi yerine bu renk. */
  hue?: string;
  className?: string;
};

/**
 * Vektör yetenek ikonu (src/game/ui/skillIcons.ts). Dokunmatik düğmeler aynı
 * veriyi tuvale çizer; iki yüzey aynı ikonu gösterir.
 */
export const SkillIcon = memo(function SkillIcon({ name, size = 32, hue, className = '' }: SkillIconProps) {
  const def: SkillIconDef = SKILL_ICONS[name] ?? SKILL_ICONS.w_attack;
  const pal = tonePalette(hue ?? def.hue);
  return (
    <svg
      className={`gu-sicon ${className}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden
      focusable="false"
    >
      <g fill="none" stroke={OUTLINE_COLOR} strokeLinejoin="round" strokeLinecap="round">
        {def.layers.map((l, i) => (l.bare ? null : <path key={i} d={l.d} strokeWidth={(l.s ?? 0) + OUTLINE} />))}
      </g>
      {def.layers.map((l, i) => (l.s ? (
        <path key={i} d={l.d} fill="none" stroke={pal[l.t]} strokeWidth={l.s} strokeLinecap="round" strokeLinejoin="round" opacity={l.o} />
      ) : (
        <path key={i} d={l.d} fill={pal[l.t]} opacity={l.o} />
      )))}
    </svg>
  );
});
