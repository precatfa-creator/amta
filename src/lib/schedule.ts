import type {
  Language,
  ResolvedOccurrence,
  ScheduleItem,
  TimeSlot,
  WorkingHoursConfig,
} from '../types';
import {
  DEFAULT_TIMEZONE,
  addDays,
  diffDays,
  getWeekday,
  getZonedNow,
  minutesToTime,
  parseDateString,
  timeToMinutes,
} from './timezone';

export const COMMON_TIMEZONES = [
  'Africa/Tripoli',
  'Africa/Cairo',
  'Africa/Tunis',
  'Africa/Casablanca',
  'Asia/Riyadh',
  'Asia/Dubai',
  'Asia/Amman',
  'Europe/Istanbul',
  'Europe/London',
  'Europe/Paris',
  'Europe/Berlin',
  'America/New_York',
  'America/Los_Angeles',
  'UTC',
];

function occursOnDate(item: ScheduleItem, targetDate: string): boolean {
  if (item.deleted || item.status === 'cancelled' || item.status === 'paused') return false;
  if (!item.date) return false;
  if (targetDate < item.date) return false;

  const rule = item.recurrence;
  if (!rule || rule.frequency === 'none') {
    return item.date === targetDate;
  }

  if (rule.until && targetDate > rule.until) return false;
  const interval = Math.max(1, rule.interval || 1);

  if (rule.frequency === 'daily') {
    const delta = diffDays(item.date, targetDate);
    return delta >= 0 && delta % interval === 0;
  }

  if (rule.frequency === 'weekly') {
    const delta = diffDays(item.date, targetDate);
    return delta >= 0 && delta % (7 * interval) === 0;
  }

  if (rule.frequency === 'monthly') {
    const base = parseDateString(item.date);
    const target = parseDateString(targetDate);
    const monthDiff = (target.year - base.year) * 12 + (target.month - base.month);
    if (monthDiff < 0 || monthDiff % interval !== 0) return false;
    // Clamp end-of-month recurrence (e.g. 31st -> 28th in Feb)
    const daysInTargetMonth = new Date(Date.UTC(target.year, target.month, 0)).getUTCDate();
    const expectedDay = Math.min(base.day, daysInTargetMonth);
    return target.day === expectedDay;
  }

  return false;
}

const repeats = (item: ScheduleItem) => Boolean(item.recurrence) && item.recurrence.frequency !== 'none';

/** First date from `from` on which a repeating item is still open, or null when the series is over. */
export function getNextOpenDate(item: ScheduleItem, from: string): string | null {
  if (!item.date) return null;
  const open = { ...item, status: 'scheduled' as const };
  // Far enough for the longest gap allowed: every 30 months.
  const end = addDays(from > item.date ? from : item.date, 1000);
  for (let date = from > item.date ? from : item.date; date <= end; date = addDays(date, 1)) {
    if (occursOnDate(open, date) && !item.completedDates?.includes(date)) return date;
  }
  return null;
}

/**
 * The item after its done button is pressed. A repeating item only ticks one date:
 * the one given, or else its next open one. Anything closed goes back to scheduled.
 */
export function toggleDone(item: ScheduleItem, today: string, nowIso: string, date?: string): ScheduleItem {
  const changed = { ...item, updatedAt: nowIso };
  if (item.status === 'completed' || item.status === 'cancelled') {
    return { ...changed, status: 'scheduled', completedAt: null };
  }
  if (item.status === 'scheduled' && repeats(item)) {
    const target = date ?? getNextOpenDate(item, today);
    if (target) {
      const done = item.completedDates ?? [];
      return {
        ...changed,
        completedDates: done.includes(target) ? done.filter((d) => d !== target) : [...done, target],
      };
    }
  }
  return { ...changed, status: 'completed', completedAt: nowIso, resumeDate: null };
}

/** A paused item whose resume date has arrived, scheduled again. Null when nothing is due. */
export function resumeIfDue(item: ScheduleItem, today: string, nowIso: string): ScheduleItem | null {
  if (item.deleted || item.status !== 'paused' || !item.resumeDate || item.resumeDate > today) return null;
  // A one-off that was due before it came back moves to the resume date, not straight to overdue.
  const date = !repeats(item) && item.date && item.date < item.resumeDate ? item.resumeDate : item.date;
  return { ...item, status: 'scheduled', resumeDate: null, date, updatedAt: nowIso };
}

export function getOccurrencesForDate(
  items: ScheduleItem[],
  targetDate: string,
  includeCompleted = true
): ResolvedOccurrence[] {
  const occurrences: ResolvedOccurrence[] = [];

  for (const item of items) {
    if (item.deleted) continue;
    if (!occursOnDate(item, targetDate)) continue;
    const status = item.completedDates?.includes(targetDate) ? 'completed' : item.status;
    if (!includeCompleted && status === 'completed') continue;

    const isRecurringInstance = item.recurrence?.frequency !== 'none' && item.date !== targetDate;
    const hasTime = !item.allDay && Boolean(item.startTime);
    const startMinutes = hasTime && item.startTime ? timeToMinutes(item.startTime) : null;
    const duration = item.durationMinutes > 0 ? item.durationMinutes : hasTime ? 30 : 0;
    const endMinutes = startMinutes !== null ? Math.min(24 * 60, startMinutes + duration) : null;

    occurrences.push({
      occurrenceId: `${item.id}::${targetDate}`,
      item,
      date: targetDate,
      status,
      startTime: hasTime ? item.startTime : null,
      startMinutes,
      endMinutes,
      isRecurringInstance,
      hasConflict: false,
      conflictingIds: [],
    });
  }

  // Detect scheduling conflicts among active timed occurrences
  const activeTimed = occurrences.filter(
    (occ) =>
      occ.status === 'scheduled' &&
      occ.startMinutes !== null &&
      occ.endMinutes !== null &&
      occ.endMinutes > occ.startMinutes
  );

  for (let i = 0; i < activeTimed.length; i++) {
    for (let j = i + 1; j < activeTimed.length; j++) {
      const a = activeTimed[i];
      const b = activeTimed[j];
      if (a.startMinutes! < b.endMinutes! && b.startMinutes! < a.endMinutes!) {
        a.hasConflict = true;
        b.hasConflict = true;
        a.conflictingIds.push(b.item.id);
        b.conflictingIds.push(a.item.id);
      }
    }
  }

  // Sort: timed ascending, then all-day / timeless by priority then title
  occurrences.sort((a, b) => {
    if (a.startMinutes !== null && b.startMinutes !== null) {
      if (a.startMinutes !== b.startMinutes) return a.startMinutes - b.startMinutes;
      return (a.endMinutes || 0) - (b.endMinutes || 0);
    }
    if (a.startMinutes !== null) return -1;
    if (b.startMinutes !== null) return 1;
    const priOrder: Record<string, number> = { high: 0, normal: 1, low: 2 };
    return (priOrder[a.item.priority] ?? 1) - (priOrder[b.item.priority] ?? 1);
  });

  return occurrences;
}

export function getOccupiedIntervals(occurrences: ResolvedOccurrence[]): TimeSlot[] {
  const raw = occurrences
    .filter(
      (occ) =>
        occ.status === 'scheduled' &&
        occ.startMinutes !== null &&
        occ.endMinutes !== null &&
        occ.endMinutes > occ.startMinutes
    )
    .map((occ) => ({ start: occ.startMinutes!, end: occ.endMinutes! }))
    .sort((a, b) => a.start - b.start);

  const merged: Array<{ start: number; end: number }> = [];
  for (const seg of raw) {
    const last = merged[merged.length - 1];
    if (last && seg.start <= last.end) {
      last.end = Math.max(last.end, seg.end);
    } else {
      merged.push({ ...seg });
    }
  }

  return merged.map((seg) => ({
    startMinutes: seg.start,
    endMinutes: seg.end,
    startTime: minutesToTime(seg.start),
    endTime: minutesToTime(seg.end),
    durationMinutes: seg.end - seg.start,
  }));
}

export function getAvailableSlots(
  items: ScheduleItem[],
  dateStr: string,
  workingHours: WorkingHoursConfig,
  options: { minSlotMinutes?: number; respectWorkingDays?: boolean; minStartMinutes?: number } = {}
): TimeSlot[] {
  const { minSlotMinutes = 30, respectWorkingDays = false, minStartMinutes } = options;

  if (respectWorkingDays) {
    const wd = getWeekday(dateStr);
    if (!workingHours.workingDays.includes(wd)) return [];
  }

  const workStart = timeToMinutes(workingHours.startTime);
  const workEnd = timeToMinutes(workingHours.endTime);
  if (workEnd <= workStart) return [];

  const effectiveStart =
    minStartMinutes !== undefined ? Math.max(workStart, Math.ceil(minStartMinutes / 15) * 15) : workStart;
  if (effectiveStart >= workEnd) return [];

  const occs = getOccurrencesForDate(items, dateStr, false);
  const occupied = getOccupiedIntervals(occs);

  const free: TimeSlot[] = [];
  let cursor = effectiveStart;

  for (const busy of occupied) {
    if (busy.endMinutes <= effectiveStart) continue;
    if (busy.startMinutes >= workEnd) break;
    if (busy.startMinutes > cursor) {
      const gap = busy.startMinutes - cursor;
      if (gap >= minSlotMinutes) {
        free.push({
          startMinutes: cursor,
          endMinutes: busy.startMinutes,
          startTime: minutesToTime(cursor),
          endTime: minutesToTime(busy.startMinutes),
          durationMinutes: gap,
        });
      }
    }
    cursor = Math.max(cursor, busy.endMinutes);
  }

  if (workEnd > cursor) {
    const gap = workEnd - cursor;
    if (gap >= minSlotMinutes) {
      free.push({
        startMinutes: cursor,
        endMinutes: workEnd,
        startTime: minutesToTime(cursor),
        endTime: minutesToTime(workEnd),
        durationMinutes: gap,
      });
    }
  }

  return free;
}

export function checkAvailabilityAt(
  items: ScheduleItem[],
  dateStr: string,
  timeStr: string,
  durationMinutes = 60
): {
  available: boolean;
  conflicts: ResolvedOccurrence[];
  suggestedSlots: TimeSlot[];
} {
  const start = timeToMinutes(timeStr);
  const end = Math.min(24 * 60, start + Math.max(15, durationMinutes));
  const occs = getOccurrencesForDate(items, dateStr, false);

  const conflicts = occs.filter(
    (occ) =>
      occ.status === 'scheduled' &&
      occ.startMinutes !== null &&
      occ.endMinutes !== null &&
      occ.startMinutes < end &&
      start < occ.endMinutes
  );

  const suggestedSlots =
    conflicts.length === 0
      ? []
      : getAvailableSlots(
          items,
          dateStr,
          { workingDays: [0, 1, 2, 3, 4, 5, 6], startTime: '08:00', endTime: '20:00' },
          { minSlotMinutes: durationMinutes }
        ).slice(0, 3);

  return {
    available: conflicts.length === 0,
    conflicts,
    suggestedSlots,
  };
}

export function findNextAvailableSlot(
  items: ScheduleItem[],
  workingHours: WorkingHoursConfig,
  durationMinutes = 60,
  timezone = DEFAULT_TIMEZONE,
  maxDaysAhead = 14,
  now: Date = new Date()
): { date: string; slot: TimeSlot } | null {
  const zoned = getZonedNow(timezone, now);

  for (let d = 0; d <= maxDaysAhead; d++) {
    const dateStr = addDays(zoned.date, d);
    const wd = getWeekday(dateStr);
    if (!workingHours.workingDays.includes(wd)) continue;

    const slots = getAvailableSlots(items, dateStr, workingHours, {
      minSlotMinutes: durationMinutes,
      minStartMinutes: d === 0 ? zoned.minutes + 5 : undefined,
    });

    if (slots.length > 0) {
      const first = slots[0];
      return {
        date: dateStr,
        slot: {
          startMinutes: first.startMinutes,
          endMinutes: first.startMinutes + durationMinutes,
          startTime: minutesToTime(first.startMinutes),
          endTime: minutesToTime(first.startMinutes + durationMinutes),
          durationMinutes,
        },
      };
    }
  }

  return null;
}

export function getOverdueItems(
  items: ScheduleItem[],
  timezone = DEFAULT_TIMEZONE,
  now: Date = new Date()
): ScheduleItem[] {
  const zoned = getZonedNow(timezone, now);
  return items
    .filter((item) => {
      if (item.deleted || item.status !== 'scheduled') return false;
      if (!item.date) return false;
      if (item.recurrence && item.recurrence.frequency !== 'none') return false;
      if (item.date < zoned.date) return true;
      if (item.date === zoned.date && item.startTime && !item.allDay) {
        const endMin = timeToMinutes(item.startTime) + Math.max(15, item.durationMinutes || 30);
        return endMin < zoned.minutes;
      }
      return false;
    })
    .sort((a, b) => {
      const dateCmp = (a.date || '').localeCompare(b.date || '');
      if (dateCmp !== 0) return dateCmp;
      return (a.startTime || '').localeCompare(b.startTime || '');
    });
}

export function formatCountdown(minutesUntil: number, isOngoing: boolean, lang: Language = 'en'): string {
  if (isOngoing) return lang === 'ar' ? 'جاري الآن' : 'In progress';
  if (minutesUntil <= 1) return lang === 'ar' ? 'الآن' : 'Starting now';
  if (minutesUntil < 60) {
    return lang === 'ar' ? `بعد ${minutesUntil} د` : `in ${minutesUntil}m`;
  }
  const days = Math.floor(minutesUntil / 1440);
  const hours = Math.floor((minutesUntil % 1440) / 60);
  const mins = minutesUntil % 60;
  if (days > 0) {
    if (lang === 'ar') {
      if (hours > 0) return `بعد ${days} ي ${hours} س`;
      if (days === 1) return 'بعد يوم';
      if (days === 2) return 'بعد يومين';
      return days <= 10 ? `بعد ${days} أيام` : `بعد ${days} يوماً`;
    }
    return hours > 0 ? `in ${days}d ${hours}h` : `in ${days}d`;
  }
  if (lang === 'ar') {
    return mins > 0 ? `بعد ${hours} س ${mins} د` : `بعد ${hours} س`;
  }
  return mins > 0 ? `in ${hours}h ${mins}m` : `in ${hours}h`;
}

export function hasConflictsOnDate(items: ScheduleItem[], dateStr: string): boolean {
  return getOccurrencesForDate(items, dateStr, false).some((o) => o.hasConflict);
}

export function findConflictsForDraft(
  items: ScheduleItem[],
  draft: { id?: string; date: string | null; startTime: string | null; durationMinutes: number; allDay?: boolean }
): ResolvedOccurrence[] {
  if (!draft.date || !draft.startTime || draft.allDay) return [];
  const start = timeToMinutes(draft.startTime);
  const end = Math.min(24 * 60, start + Math.max(15, draft.durationMinutes || 30));
  return getOccurrencesForDate(items, draft.date, false).filter(
    (occ) =>
      occ.item.id !== draft.id &&
      occ.status === 'scheduled' &&
      occ.startMinutes !== null &&
      occ.endMinutes !== null &&
      occ.startMinutes < end &&
      start < occ.endMinutes
  );
}

export interface PositionedOccurrence {
  occurrence: ResolvedOccurrence;
  column: number;
  totalColumns: number;
}

/**
 * Assigns side-by-side column slots to overlapping timed events so blocks
 * never visually stack or overlap on top of each other in Day/Week views.
 */
export function computeEventColumns(occurrences: ResolvedOccurrence[]): PositionedOccurrence[] {
  const timed = occurrences
    .filter((o) => o.startMinutes !== null && o.endMinutes !== null)
    .sort((a, b) => {
      if (a.startMinutes! !== b.startMinutes!) return a.startMinutes! - b.startMinutes!;
      return (b.endMinutes! - b.startMinutes!) - (a.endMinutes! - a.startMinutes!);
    });

  if (timed.length === 0) return [];

  const clusters: ResolvedOccurrence[][] = [];
  let currentCluster: ResolvedOccurrence[] = [];
  let clusterEnd = -1;

  for (const occ of timed) {
    const start = occ.startMinutes!;
    const end = Math.max(start + 15, occ.endMinutes!);
    if (currentCluster.length === 0 || start < clusterEnd) {
      currentCluster.push(occ);
      clusterEnd = Math.max(clusterEnd, end);
    } else {
      clusters.push(currentCluster);
      currentCluster = [occ];
      clusterEnd = end;
    }
  }
  if (currentCluster.length > 0) clusters.push(currentCluster);

  const positioned: PositionedOccurrence[] = [];
  for (const cluster of clusters) {
    const colEndTimes: number[] = [];
    const assignments: Array<{ occ: ResolvedOccurrence; col: number }> = [];

    for (const occ of cluster) {
      const start = occ.startMinutes!;
      const end = Math.max(start + 15, occ.endMinutes!);
      let placedCol = -1;
      for (let c = 0; c < colEndTimes.length; c++) {
        if (colEndTimes[c] <= start) {
          placedCol = c;
          break;
        }
      }
      if (placedCol === -1) {
        placedCol = colEndTimes.length;
        colEndTimes.push(end);
      } else {
        colEndTimes[placedCol] = end;
      }
      assignments.push({ occ, col: placedCol });
    }

    const totalColumns = Math.max(1, colEndTimes.length);
    for (const { occ, col } of assignments) {
      positioned.push({ occurrence: occ, column: col, totalColumns });
    }
  }

  return positioned;
}
