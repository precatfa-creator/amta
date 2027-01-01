import type { ResolvedOccurrence } from '../types';

export const HOUR_HEIGHT = 56;
export const SNAP_MINUTES = 15;
const DAY_MINUTES = 24 * 60;

export function minutesToY(minutes: number): number {
  return (minutes / 60) * HOUR_HEIGHT;
}

export function yToMinutes(y: number): number {
  return (y / HOUR_HEIGHT) * 60;
}

export function snap(minutes: number, step = SNAP_MINUTES): number {
  return Math.round(minutes / step) * step;
}

/** Keeps a moved event fully inside its day. */
export function clampStart(start: number, duration: number): number {
  return Math.max(0, Math.min(DAY_MINUTES - Math.max(duration, SNAP_MINUTES), snap(start)));
}

export function clampDuration(start: number, duration: number): number {
  return Math.max(SNAP_MINUTES, Math.min(DAY_MINUTES - start, snap(duration)));
}

export function columnAt(x: number, left: number, width: number, count: number, rtl: boolean): number {
  const offset = rtl ? left + width - x : x - left;
  return Math.max(0, Math.min(count - 1, Math.floor((offset / width) * count)));
}

/** First minute worth showing: around now, else the first event, else the start of work. */
export function initialScrollMinutes(
  occurrences: ResolvedOccurrence[],
  nowMinutes: number | null,
  workStart: number
): number {
  if (nowMinutes !== null) return Math.max(0, nowMinutes - 90);
  const starts = occurrences.flatMap((o) => (o.startMinutes === null ? [] : [o.startMinutes]));
  return Math.max(0, Math.min(workStart, ...starts) - 30);
}

/** Drops trailing weeks that belong entirely to the next month. */
export function trimMonthGrid(dates: string[], month: number): string[] {
  const weeks = Array.from({ length: dates.length / 7 }, (_, i) => dates.slice(i * 7, i * 7 + 7));
  return weeks.filter((week) => week.some((d) => Number(d.slice(5, 7)) === month)).flat();
}
