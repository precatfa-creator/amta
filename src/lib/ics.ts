import type { ScheduleItem } from '../types';
import { addDays, minutesToTime, timeToMinutes } from './timezone';

function escapeIcsText(val: string): string {
  return val
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function toIcsDateCompact(dateStr: string): string {
  return dateStr.replace(/-/g, '');
}

function toIcsDateTimeLocal(dateStr: string, timeStr: string): string {
  const [h, m] = timeStr.split(':');
  return `${toIcsDateCompact(dateStr)}T${h.padStart(2, '0')}${m.padStart(2, '0')}00`;
}

export function generateIcsCalendar(items: ScheduleItem[], timezone = 'Africa/Tripoli'): string {
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Amta//Personal Scheduling Assistant//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:Amta (أمتى)`,
    `X-WR-TIMEZONE:${timezone}`,
  ];

  const dtStamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');

  for (const item of items) {
    if (item.deleted || item.status === 'cancelled' || item.status === 'paused' || !item.date) continue;

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${escapeIcsText(item.id)}@amta.app`);
    lines.push(`DTSTAMP:${dtStamp}`);
    lines.push(`SUMMARY:${escapeIcsText(item.title)}`);

    if (item.allDay || !item.startTime) {
      lines.push(`DTSTART;VALUE=DATE:${toIcsDateCompact(item.date)}`);
      lines.push(`DTEND;VALUE=DATE:${toIcsDateCompact(addDays(item.date, 1))}`);
    } else {
      const startMins = timeToMinutes(item.startTime);
      const dur = item.durationMinutes > 0 ? item.durationMinutes : 30;
      const endMins = startMins + dur;
      const endDate = endMins >= 1440 ? addDays(item.date, 1) : item.date;
      const endTime = minutesToTime(endMins % 1440);
      lines.push(`DTSTART;TZID=${timezone}:${toIcsDateTimeLocal(item.date, item.startTime)}`);
      lines.push(`DTEND;TZID=${timezone}:${toIcsDateTimeLocal(endDate, endTime)}`);
    }

    const descParts: string[] = [];
    if (item.person) descParts.push(`Person: ${item.person}`);
    if (item.organization) descParts.push(`Organization: ${item.organization}`);
    if (item.notes) descParts.push(item.notes);
    if (descParts.length > 0) {
      lines.push(`DESCRIPTION:${escapeIcsText(descParts.join('\n'))}`);
    }

    if (item.location) {
      lines.push(`LOCATION:${escapeIcsText(item.location)}`);
    }

    lines.push(`CATEGORIES:${escapeIcsText(item.category)}`);
    lines.push(`STATUS:${item.status === 'completed' ? 'CONFIRMED' : 'CONFIRMED'}`);

    if (item.recurrence && item.recurrence.frequency !== 'none') {
      const freq = item.recurrence.frequency.toUpperCase();
      const parts = [`FREQ=${freq}`, `INTERVAL=${Math.max(1, item.recurrence.interval || 1)}`];
      if (item.recurrence.until) {
        parts.push(`UNTIL=${toIcsDateCompact(item.recurrence.until)}T235959Z`);
      }
      lines.push(`RRULE:${parts.join(';')}`);
    }

    for (const rem of item.reminders || []) {
      lines.push('BEGIN:VALARM');
      lines.push('ACTION:DISPLAY');
      lines.push(`DESCRIPTION:${escapeIcsText(item.title)}`);
      lines.push(`TRIGGER:-PT${Math.max(0, rem)}M`);
      lines.push('END:VALARM');
    }

    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}
