import type { Language } from '../types';
import { formatReminderLabel } from './i18n';
import { formatTimeDisplay, minutesToTime, timeToMinutes } from './timezone';

const DAY = 24 * 60;

/** The server counts reminders for items without a time from here. */
export const DEFAULT_START = '09:00';

/** Minutes from a reminder at `time` to the start. A time after the start means the day before. */
export function getReminderOffset(time: string, startTime: string): number {
  return (timeToMinutes(startTime) - timeToMinutes(time) + DAY) % DAY;
}

/** Names a reminder by its clock time, such as "9:15 AM" or "9:15 PM the day before". */
export function formatReminderTime(offset: number, startTime: string, lang: Language): string {
  if (offset >= DAY) return formatReminderLabel(offset, lang);
  const at = timeToMinutes(startTime) - offset;
  const time = formatTimeDisplay(minutesToTime((at + DAY) % DAY), lang);
  if (at >= 0) return time;
  return lang === 'ar' ? `${time} في اليوم السابق` : `${time} the day before`;
}
