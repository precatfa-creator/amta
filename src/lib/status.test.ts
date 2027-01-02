import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ScheduleItem } from '../types';
import { getNextOpenDate, getOccurrencesForDate, resumeIfDue, toggleDone } from './schedule';

const NOW = '2027-01-02T10:00:00.000Z';
const TODAY = '2027-01-02';

const item = (overrides: Partial<ScheduleItem> = {}): ScheduleItem => ({
  id: 'a', title: 'a', type: 'task', category: 'work', priority: 'normal', status: 'scheduled',
  date: TODAY, startTime: null, durationMinutes: 0, reminders: [],
  recurrence: { frequency: 'none', interval: 1 }, createdAt: NOW, updatedAt: NOW,
  ...overrides,
});
const weekly = (overrides: Partial<ScheduleItem> = {}) =>
  item({ date: '2027-01-03', recurrence: { frequency: 'weekly', interval: 1 }, ...overrides });

test('reopening a completed or cancelled item schedules it again', () => {
  for (const status of ['completed', 'cancelled'] as const) {
    assert.equal(toggleDone(item({ status }), TODAY, NOW).status, 'scheduled');
  }
});

test('ticking a repeating item closes one date only', () => {
  const done = toggleDone(weekly(), TODAY, NOW);
  assert.equal(done.status, 'scheduled');
  assert.deepEqual(done.completedDates, ['2027-01-03']);
  assert.equal(getNextOpenDate(done, TODAY), '2027-01-10');
  assert.equal(getOccurrencesForDate([done], '2027-01-03')[0].status, 'completed');
  assert.equal(getOccurrencesForDate([done], '2027-01-03', false).length, 0);
  assert.equal(getOccurrencesForDate([done], '2027-01-10')[0].status, 'scheduled');
  assert.deepEqual(toggleDone(done, TODAY, NOW, '2027-01-03').completedDates, []);
});

test('a repeating item with no dates left is completed', () => {
  const last = weekly({ recurrence: { frequency: 'weekly', interval: 1, until: '2027-01-03' }, completedDates: ['2027-01-03'] });
  assert.equal(toggleDone(last, TODAY, NOW).status, 'completed');
});

test('an item on hold is off the schedule', () => {
  assert.equal(getOccurrencesForDate([item({ status: 'paused' })], TODAY).length, 0);
});

test('an item on hold comes back on its resume date', () => {
  const held = item({ status: 'paused', date: '2026-12-20', resumeDate: '2027-01-02' });
  assert.equal(resumeIfDue(held, '2027-01-01', NOW), null);
  const back = resumeIfDue(held, TODAY, NOW)!;
  assert.deepEqual([back.status, back.date, back.resumeDate], ['scheduled', '2027-01-02', null]);
  assert.equal(resumeIfDue(item({ status: 'paused' }), TODAY, NOW), null);
});
