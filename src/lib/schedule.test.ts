import test from 'node:test';
import assert from 'node:assert/strict';
import type { ScheduleItem, WorkingHoursConfig } from '../types';
import {
  checkAvailabilityAt,
  computeEventColumns,
  findConflictsForDraft,
  findNextAvailableSlot,
  formatCountdown,
  getAvailableSlots,
  getOccurrencesForDate,
  getOverdueItems,
} from './schedule';
import { formatTimeDisplay, getWeekDates, zonedDateTimeToUtcMs } from './timezone';

const defaultHours: WorkingHoursConfig = {
  workingDays: [0, 1, 2, 3, 4], // Sun-Thu
  startTime: '09:00',
  endTime: '17:00',
};

function makeItem(overrides: Partial<ScheduleItem>): ScheduleItem {
  return {
    id: overrides.id || 'item-1',
    title: overrides.title || 'Sample',
    type: overrides.type || 'meeting',
    category: overrides.category || 'work',
    priority: overrides.priority || 'normal',
    status: overrides.status || 'scheduled',
    date: overrides.date !== undefined ? overrides.date : '2026-12-31',
    startTime: overrides.startTime !== undefined ? overrides.startTime : '10:00',
    durationMinutes: overrides.durationMinutes ?? 60,
    reminders: overrides.reminders || [15],
    recurrence: overrides.recurrence || { frequency: 'none', interval: 1 },
    updatedAt: '2026-12-31T08:00:00.000Z',
    createdAt: '2026-12-31T08:00:00.000Z',
    ...overrides,
  };
}

test('detects overlapping scheduling conflicts accurately', () => {
  const items = [
    makeItem({ id: 'a', title: 'Design review', date: '2026-12-31', startTime: '10:00', durationMinutes: 60 }),
    makeItem({ id: 'b', title: 'Client sync', date: '2026-12-31', startTime: '10:30', durationMinutes: 60 }),
    makeItem({ id: 'c', title: 'Lunch', date: '2026-12-31', startTime: '12:00', durationMinutes: 60 }),
  ];

  const occs = getOccurrencesForDate(items, '2026-12-31');
  assert.equal(occs.length, 3);
  assert.equal(occs[0].hasConflict, true);
  assert.equal(occs[1].hasConflict, true);
  assert.equal(occs[2].hasConflict, false);
  assert.deepEqual(occs[0].conflictingIds, ['b']);
});

test('calculates available slots within working hours', () => {
  const items = [
    makeItem({ id: 'a', startTime: '10:00', durationMinutes: 60 }),
    makeItem({ id: 'b', startTime: '13:00', durationMinutes: 90 }),
  ];

  const slots = getAvailableSlots(items, '2026-12-31', defaultHours, { minSlotMinutes: 30 });
  assert.deepEqual(
    slots.map((s) => `${s.startTime}-${s.endTime}`),
    ['09:00-10:00', '11:00-13:00', '14:30-17:00']
  );
});

test('expands recurring weekly appointments across dates', () => {
  const recurring = makeItem({
    id: 'r1',
    title: 'Weekly team sync',
    date: '2026-12-27', // Sunday
    startTime: '11:00',
    durationMinutes: 45,
    recurrence: { frequency: 'weekly', interval: 1 },
  });

  const nextSun = getOccurrencesForDate([recurring], '2027-01-03');
  assert.equal(nextSun.length, 1);
  assert.equal(nextSun[0].isRecurringInstance, true);

  const monday = getOccurrencesForDate([recurring], '2027-01-04');
  assert.equal(monday.length, 0);
});

test('checks availability at a specific time and suggests open slots', () => {
  const items = [
    makeItem({ id: 'a', title: 'Meeting with Ahmed', date: '2027-01-01', startTime: '12:00', durationMinutes: 60 }),
  ];

  const busy = checkAvailabilityAt(items, '2027-01-01', '12:15', 45);
  assert.equal(busy.available, false);
  assert.equal(busy.conflicts[0].item.title, 'Meeting with Ahmed');
  assert.ok(busy.suggestedSlots.length > 0);

  const free = checkAvailabilityAt(items, '2027-01-01', '14:00', 60);
  assert.equal(free.available, true);
  assert.equal(free.conflicts.length, 0);
});

test('finds next available 1-hour slot skipping non-working weekend days (Fri/Sat in Tripoli)', () => {
  // 2026-12-31 is Thursday; fill entire Thursday afternoon from 14:00-17:00
  const items = [
    makeItem({ id: 'a', date: '2026-12-31', startTime: '09:00', durationMinutes: 480 }),
  ];
  const nowMs = zonedDateTimeToUtcMs('2026-12-31', '10:00', 'Africa/Tripoli');
  const next = findNextAvailableSlot(items, defaultHours, 60, 'Africa/Tripoli', 7, new Date(nowMs));
  assert.ok(next !== null);
  // Friday 2027-01-01 & Saturday 2027-01-02 skipped -> Sunday 2027-01-03 09:00
  assert.equal(next!.date, '2027-01-03');
  assert.equal(next!.slot.startTime, '09:00');
  assert.equal(next!.slot.endTime, '10:00');
});

test('detects overdue items excluding completed and recurring items', () => {
  const nowMs = zonedDateTimeToUtcMs('2026-12-31', '15:00', 'Africa/Tripoli');
  const items = [
    makeItem({ id: 'past', date: '2026-12-30', startTime: '10:00', status: 'scheduled' }),
    makeItem({ id: 'earlier', date: '2026-12-31', startTime: '09:00', durationMinutes: 60, status: 'scheduled' }),
    makeItem({ id: 'done', date: '2026-12-30', startTime: '10:00', status: 'completed' }),
    makeItem({ id: 'future', date: '2026-12-31', startTime: '16:00', status: 'scheduled' }),
  ];
  const overdue = getOverdueItems(items, 'Africa/Tripoli', new Date(nowMs));
  assert.deepEqual(overdue.map((i) => i.id), ['past', 'earlier']);
});

test('draft conflict detection excludes itself when editing', () => {
  const items = [makeItem({ id: 'x', date: '2026-12-31', startTime: '12:00', durationMinutes: 60 })];
  assert.equal(findConflictsForDraft(items, { id: 'x', date: '2026-12-31', startTime: '12:00', durationMinutes: 60 }).length, 0);
  assert.equal(findConflictsForDraft(items, { id: 'y', date: '2026-12-31', startTime: '12:30', durationMinutes: 30 }).length, 1);
});

test('formats Western Arabic numerals (0-9) for Arabic time display and countdowns', () => {
  assert.equal(formatTimeDisplay('14:05', 'ar'), '2:05 م');
  assert.equal(formatTimeDisplay('09:30', 'en'), '9:30 AM');
  assert.equal(formatCountdown(95, false, 'ar'), 'بعد 1 س 35 د');
  assert.equal(getWeekDates('2026-12-31', 0).length, 7);
});

test('assigns distinct side-by-side columns to overlapping calendar events', () => {
  const items = [
    makeItem({ id: 'e1', startTime: '10:00', durationMinutes: 60 }),
    makeItem({ id: 'e2', startTime: '10:30', durationMinutes: 60 }),
    makeItem({ id: 'e3', startTime: '12:00', durationMinutes: 60 }),
  ];
  const occs = getOccurrencesForDate(items, '2026-12-31');
  const laid = computeEventColumns(occs);
  const byId = Object.fromEntries(laid.map((p) => [p.occurrence.item.id, p]));
  assert.equal(byId.e1.totalColumns, 2);
  assert.equal(byId.e2.totalColumns, 2);
  assert.notEqual(byId.e1.column, byId.e2.column);
  assert.equal(byId.e3.totalColumns, 1);
  assert.equal(byId.e3.column, 0);
});
