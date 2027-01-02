import type { Language, ResolvedOccurrence, ScheduleItem } from '../types';
import { formatCountdown, getOccurrencesForDate } from './schedule';
import { addDays, getZonedNow, zonedDateTimeToUtcMs } from './timezone';

const MINUTE_MS = 60_000;

export interface UpcomingOccurrence {
  occurrence: ResolvedOccurrence;
  /** Whole calendar days from today. */
  daysAway: number;
  /** Null for items that have a date but no time. */
  startMs: number | null;
  endMs: number | null;
}

/** Open items from now on, soonest first. A repeating item appears once, at its next date. */
export function getUpcoming(
  items: ScheduleItem[],
  timezone: string,
  nowMs: number,
  horizonDays: number
): UpcomingOccurrence[] {
  const today = getZonedNow(timezone, new Date(nowMs)).date;
  const seen = new Set<string>();
  const upcoming: UpcomingOccurrence[] = [];
  for (let daysAway = 0; daysAway <= horizonDays; daysAway++) {
    for (const occurrence of getOccurrencesForDate(items, addDays(today, daysAway), false)) {
      const { item, date, startTime, startMinutes, endMinutes } = occurrence;
      if (occurrence.status !== 'scheduled' || seen.has(item.id)) continue;
      const startMs = startTime ? zonedDateTimeToUtcMs(date, startTime, timezone) : null;
      const endMs =
        startMs === null ? null : startMs + (endMinutes! - startMinutes!) * MINUTE_MS;
      if (endMs !== null && endMs <= nowMs) continue;
      seen.add(item.id);
      upcoming.push({ occurrence, daysAway, startMs, endMs });
    }
  }
  return upcoming;
}

export interface RemainingTime {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
}

export function splitRemaining(ms: number): RemainingTime {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return {
    days: Math.floor(total / 86_400),
    hours: Math.floor((total % 86_400) / 3600),
    minutes: Math.floor((total % 3600) / 60),
    seconds: total % 60,
  };
}

function formatDaysAway(days: number, lang: Language): string {
  if (lang === 'en') return days === 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`;
  if (days === 0) return 'اليوم';
  if (days === 1) return 'غداً';
  if (days === 2) return 'بعد يومين';
  return days <= 10 ? `بعد ${days} أيام` : `بعد ${days} يوماً`;
}

/** Short countdown for lists. Items without a time count in days. */
export function formatUpcoming(upcoming: UpcomingOccurrence, nowMs: number, lang: Language): string {
  const { startMs, daysAway } = upcoming;
  if (startMs === null) return formatDaysAway(daysAway, lang);
  return formatCountdown(Math.ceil((startMs - nowMs) / MINUTE_MS), startMs <= nowMs, lang);
}
