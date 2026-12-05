'use client';

import { TITLES, isTitleId } from '../../../../shared/types';
import styles from './challenges.module.css';

/** Oyuncunun seçtiği unvan; adın yanına ya da altına konur. Unvan yoksa hiçbir şey çizmez. */
export function PlayerTitle({ id, className = '' }: { id: string | undefined | null; className?: string }) {
  if (!isTitleId(id)) return null;
  const def = TITLES[id];
  return <span className={`${styles.titleBadge} ${className}`} style={{ color: def.color }}>{def.name}</span>;
}
