import assert from 'node:assert/strict';
import test from 'node:test';
import { formatReminderTime, getReminderOffset } from './reminders.ts';

test('a reminder time becomes minutes before the start', () => {
  assert.equal(getReminderOffset('09:13', '10:00'), 47);
  assert.equal(getReminderOffset('10:00', '10:00'), 0);
  assert.equal(getReminderOffset('21:30', '10:00'), 750);
});

test('a reminder is named by its clock time', () => {
  assert.equal(formatReminderTime(47, '10:00', 'en'), '9:13 AM');
  assert.equal(formatReminderTime(750, '10:00', 'en'), '9:30 PM the day before');
  assert.equal(formatReminderTime(750, '10:00', 'ar'), '9:30 م في اليوم السابق');
  assert.equal(formatReminderTime(2880, '10:00', 'en'), '2d before');
});
