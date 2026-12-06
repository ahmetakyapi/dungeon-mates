// Liderlik ve profil sayfalarının ortak biçimleri: adlar shared/'dan okunur.
import { CLASS_STATS, DIFFICULTIES, GAME_MODES, isDifficultyId, isGameModeId, isPlayerClass } from '../../../shared/types';
import type { BoardId, DifficultyId, GameModeId, PlayerClass } from '../../../shared/types';
import { formatCount, formatDuration } from '@/lib/format';
import { floorHeading } from '@/lib/floor-label';

export function className(cls: string): string {
  return isPlayerClass(cls) ? CLASS_STATS[cls].label : 'Kahraman';
}

export function classColor(cls: string): string {
  return isPlayerClass(cls) ? CLASS_STATS[cls].color : 'var(--gu-dim)';
}

export function modeName(mode: string): string {
  return isGameModeId(mode) ? GAME_MODES[mode].name : mode;
}

export function difficultyName(d: string): string {
  return isDifficultyId(d) ? DIFFICULTIES[d].name : d;
}

export function difficultyColor(d: string): string {
  return isDifficultyId(d) ? DIFFICULTIES[d].color : 'var(--gu-dim)';
}

/** Bir tablo değerinin okunur biçimi. */
export function boardValue(board: BoardId, mode: GameModeId, value: number): string {
  switch (board) {
    case 'speed': return formatDuration(value);
    case 'depth': return floorHeading(mode, value);
    default: return formatCount(value);
  }
}

const DATE_FMT = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', timeZone: 'Europe/Istanbul' });
const DATE_FMT_YEAR = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Istanbul' });

export function shortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return (d.getFullYear() === new Date().getFullYear() ? DATE_FMT : DATE_FMT_YEAR).format(d);
}

export function partyLabel(n: number): string {
  return n <= 1 ? 'Tek başına' : `${n} kişi`;
}

export type { DifficultyId, GameModeId, PlayerClass };
