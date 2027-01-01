import type { Language } from '../types';

export const DEFAULT_TIMEZONE = 'Africa/Tripoli';

export interface ZonedNow {
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  minutes: number; // 0..1439
  year: number;
  month: number; // 1..12
  day: number; // 1..31
  weekday: number; // 0=Sun..6=Sat
}

function getFormatter(timezone: string, options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat('en-GB-u-nu-latn', {
    timeZone: timezone || DEFAULT_TIMEZONE,
    ...options,
  });
}

export function getZonedNow(timezone: string = DEFAULT_TIMEZONE, now: Date = new Date()): ZonedNow {
  const parts = getFormatter(timezone, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    weekday: 'short',
  }).formatToParts(now);

  const map: Record<string, string> = {};
  for (const part of parts) {
    map[part.type] = part.value;
  }

  const year = Number(map.year || 2026);
  const month = Number(map.month || 1);
  const day = Number(map.day || 1);
  let hour = Number(map.hour || 0);
  if (hour === 24) hour = 0;
  const minute = Number(map.minute || 0);

  const weekdayMap: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };

  return {
    date: `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
    time: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
    minutes: hour * 60 + minute,
    year,
    month,
    day,
    weekday: weekdayMap[map.weekday || 'Sun'] ?? 0,
  };
}

export function parseDateString(dateStr: string): { year: number; month: number; day: number } {
  const [y, m, d] = dateStr.split('-').map(Number);
  return { year: y || 2026, month: m || 1, day: d || 1 };
}

export function formatDateString(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function addDays(dateStr: string, delta: number): string {
  const { year, month, day } = parseDateString(dateStr);
  const dt = new Date(Date.UTC(year, month - 1, day));
  dt.setUTCDate(dt.getUTCDate() + delta);
  return formatDateString(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

export function diffDays(fromDate: string, toDate: string): number {
  const a = parseDateString(fromDate);
  const b = parseDateString(toDate);
  const msA = Date.UTC(a.year, a.month - 1, a.day);
  const msB = Date.UTC(b.year, b.month - 1, b.day);
  return Math.round((msB - msA) / 86_400_000);
}

export function getWeekday(dateStr: string): number {
  const { year, month, day } = parseDateString(dateStr);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

export function timeToMinutes(timeStr: string): number {
  const [h, m] = timeStr.split(':').map(Number);
  const clampedH = Math.max(0, Math.min(23, Number.isFinite(h) ? h : 0));
  const clampedM = Math.max(0, Math.min(59, Number.isFinite(m) ? m : 0));
  return clampedH * 60 + clampedM;
}

export function minutesToTime(totalMinutes: number): string {
  const safe = Math.max(0, Math.min(24 * 60 - 1, Math.round(totalMinutes)));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Reads a typed time such as `9:30`, `930pm`, `14:05` or `٩:٣٠ م` as HH:mm; null when it is not a time.
 * `assumePm` decides 1–12 without AM/PM.
 */
export function parseTimeInput(text: string, assumePm: boolean): string | null {
  const latin = text.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  const match = latin.trim().toLowerCase().match(/^(\d{1,2})(?:[:.]?(\d{2}))?\s*(am?|pm?|ص|م)?$/);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2] ?? 0);
  const period = match[3];
  if (hour > 23 || minute > 59) return null;
  if (hour === 0 || hour > 12) return period ? null : minutesToTime(hour * 60 + minute);
  const pm = period ? /^[pم]/.test(period) : assumePm;
  return minutesToTime((hour % 12) * 60 + minute + (pm ? 12 * 60 : 0));
}

export function formatTimeDisplay(timeStr: string | null | undefined, lang: Language = 'en'): string {
  if (!timeStr) return '';
  const mins = timeToMinutes(timeStr);
  const h24 = Math.floor(mins / 60);
  const m = mins % 60;
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  const suffix = lang === 'ar' ? (h24 < 12 ? 'ص' : 'م') : h24 < 12 ? 'AM' : 'PM';
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

export function formatDuration(minutes: number, lang: Language = 'en'): string {
  if (minutes <= 0) return lang === 'ar' ? 'بدون مدة' : 'No duration';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (lang === 'ar') {
    if (h > 0 && m > 0) return `${h} س ${m} د`;
    if (h > 0) return h === 1 ? 'ساعة واحدة' : h === 2 ? 'ساعتان' : `${h} ساعات`;
    return `${m} د`;
  }
  if (h > 0 && m > 0) return `${h}h ${m}m`;
  if (h > 0) return `${h}h`;
  return `${m}m`;
}

export function formatDateLabel(
  dateStr: string,
  lang: Language = 'en',
  options: { weekday?: 'long' | 'short'; month?: 'long' | 'short'; day?: boolean; year?: boolean } = {}
): string {
  const { year, month, day } = parseDateString(dateStr);
  const dt = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  const locale = lang === 'ar' ? 'ar-LY-u-nu-latn' : 'en-GB-u-nu-latn';
  const fmtOpts: Intl.DateTimeFormatOptions = { timeZone: 'UTC' };
  if (options.weekday) fmtOpts.weekday = options.weekday;
  if (options.month) fmtOpts.month = options.month;
  if (options.day !== false) fmtOpts.day = 'numeric';
  if (options.year) fmtOpts.year = 'numeric';
  return new Intl.DateTimeFormat(locale, fmtOpts).format(dt);
}

export function formatMonthYear(year: number, month: number, lang: Language = 'en'): string {
  const dt = new Date(Date.UTC(year, month - 1, 15, 12, 0, 0));
  const locale = lang === 'ar' ? 'ar-LY-u-nu-latn' : 'en-GB-u-nu-latn';
  return new Intl.DateTimeFormat(locale, {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric',
  }).format(dt);
}

export function getMonthGridDates(year: number, month: number, weekStartsOn: 0 | 6 | 1 = 0): string[] {
  const firstDay = new Date(Date.UTC(year, month - 1, 1));
  const firstWeekday = firstDay.getUTCDay();
  const offset = (firstWeekday - weekStartsOn + 7) % 7;
  const startDate = addDays(formatDateString(year, month, 1), -offset);
  const dates: string[] = [];
  for (let i = 0; i < 42; i++) {
    dates.push(addDays(startDate, i));
  }
  return dates;
}

export function getWeekDates(anchorDate: string, weekStartsOn: 0 | 6 | 1 = 0): string[] {
  const wd = getWeekday(anchorDate);
  const offset = (wd - weekStartsOn + 7) % 7;
  const start = addDays(anchorDate, -offset);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

/**
 * Convert a local YYYY-MM-DD + HH:mm in a given IANA timezone to a UTC Date timestamp (ms).
 * Accurate across DST changes without external libraries.
 */
export function zonedDateTimeToUtcMs(
  dateStr: string,
  timeStr: string,
  timezone: string = DEFAULT_TIMEZONE
): number {
  const { year, month, day } = parseDateString(dateStr);
  const mins = timeToMinutes(timeStr);
  const hour = Math.floor(mins / 60);
  const minute = mins % 60;

  const guessUtc = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  const asZoned = getZonedNow(timezone, new Date(guessUtc));
  const zonedAsUtc = Date.UTC(
    asZoned.year,
    asZoned.month - 1,
    asZoned.day,
    Math.floor(asZoned.minutes / 60),
    asZoned.minutes % 60,
    0,
    0
  );
  const offsetMs = zonedAsUtc - guessUtc;
  return guessUtc - offsetMs;
}
