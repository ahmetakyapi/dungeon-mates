/**
 * Turkish number formatting for the UI: decimal comma, whole numbers as-is.
 * Class stats such as speed (2.2) and range (1.5) were printed with a point,
 * next to timings on the landing that already read "0,25 sn".
 */
export function formatStat(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1).replace('.', ',');
}

/** Whole numbers with a thousands dot: 12.480 altın, 1.250 hasar. */
export function formatCount(n: number): string {
  return Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/** A duration as "4 dk 07 sn" (or "38 sn" under a minute). */
export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const m = Math.floor(s / 60);
  return m > 0 ? `${m} dk ${String(s % 60).padStart(2, '0')} sn` : `${s} sn`;
}
