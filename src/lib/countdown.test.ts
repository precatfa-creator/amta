import test from 'node:test';
import assert from 'node:assert/strict';
import type { ScheduleItem } from '../types.ts';
import { formatUpcoming, getUpcoming, splitRemaining } from './countdown.ts';

const TZ = 'Africa/Tripoli'; // UTC+2
const NOW = Date.parse('2027-01-01T10:00:00Z'); // 12:00 local

function item(id: string, date: string, startTime: string | null, extra: Partial<ScheduleItem> = {}): ScheduleItem {
  return {
    id, title: id, type: 'task', category: 'work', priority: 'normal', status: 'scheduled',
    date, startTime, durationMinutes: startTime ? 60 : 0, reminders: [],
    recurrence: { frequency: 'none', interval: 1 }, createdAt: '', updatedAt: '', ...extra,
  };
}

test('lists open items soonest first and keeps one that is in progress', () => {
  const ids = getUpcoming(
    [
      item('later', '2027-01-02', '09:00'),
      item('ended', '2027-01-01', '10:00'),
      item('ongoing', '2027-01-01', '11:30'),
      item('done', '2027-01-01', '15:00', { status: 'completed' }),
      item('cancelled', '2027-01-01', '15:00', { status: 'cancelled' }),
      item('untimed', '2027-01-01', null),
    ],
    TZ, NOW, 7
  ).map((u) => u.occurrence.item.id);
  assert.deepEqual(ids, ['ongoing', 'untimed', 'later']);
});

test('a repeating item appears once, at its next date', () => {
  const daily = item('daily', '2026-12-01', '09:00', { recurrence: { frequency: 'daily', interval: 1 } });
  const upcoming = getUpcoming([daily], TZ, NOW, 7);
  assert.equal(upcoming.length, 1);
  assert.equal(upcoming[0].occurrence.date, '2027-01-02');
});

test('formats timed items by the minute and untimed items by the day', () => {
  const [timed] = getUpcoming([item('a', '2027-01-01', '14:15')], TZ, NOW, 7);
  assert.equal(formatUpcoming(timed, NOW, 'en'), 'in 2h 15m');
  const [far] = getUpcoming([item('c', '2027-01-06', '12:00')], TZ, NOW, 7);
  assert.equal(formatUpcoming(far, NOW, 'ar'), 'بعد 5 أيام');
  const [untimed] = getUpcoming([item('b', '2027-01-03', null)], TZ, NOW, 7);
  assert.equal(formatUpcoming(untimed, NOW, 'ar'), 'بعد يومين');
});

test('splits remaining time and never goes below zero', () => {
  assert.deepEqual(splitRemaining(93_784_000), { days: 1, hours: 2, minutes: 3, seconds: 4 });
  assert.deepEqual(splitRemaining(-5), { days: 0, hours: 0, minutes: 0, seconds: 0 });
});
