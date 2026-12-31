import test from 'node:test';
import assert from 'node:assert/strict';
import { parseNaturalInput } from './nlp';
import { zonedDateTimeToUtcMs } from './timezone';

// Anchor: Thursday 2026-12-31 10:00 in Africa/Tripoli
const fixedNow = new Date(zonedDateTimeToUtcMs('2026-12-31', '10:00', 'Africa/Tripoli'));

test('parses English meeting with person, tomorrow, and time', () => {
  const res = parseNaturalInput('Meeting with Ahmed tomorrow at 12 PM', 'Africa/Tripoli', fixedNow);
  assert.equal(res.type, 'meeting');
  assert.equal(res.person, 'Ahmed');
  assert.equal(res.date, '2027-01-01');
  assert.equal(res.startTime, '12:00');
  assert.equal(res.durationMinutes, 60);
  assert.equal(res.confidence, 'high');
});

test('parses English call on Thursday at 4 PM', () => {
  const res = parseNaturalInput('Call Mohammed on Thursday at 4 PM', 'Africa/Tripoli', fixedNow);
  assert.equal(res.type, 'call');
  assert.equal(res.person, 'Mohammed');
  assert.equal(res.date, '2027-01-07');
  assert.equal(res.startTime, '16:00');
  assert.equal(res.durationMinutes, 30);
});

test('parses deadline for next Sunday without required time', () => {
  const res = parseNaturalInput('Send the proposal next Sunday', 'Africa/Tripoli', fixedNow);
  assert.equal(res.type, 'deadline');
  assert.equal(res.date, '2027-01-03');
  assert.equal(res.startTime, null);
});

test('parses Arabic meeting tomorrow at 12', () => {
  const res = parseNaturalInput('اجتماع مع أحمد بكرة الساعة 12', 'Africa/Tripoli', fixedNow);
  assert.equal(res.type, 'meeting');
  assert.equal(res.person, 'أحمد');
  assert.equal(res.date, '2027-01-01');
  assert.equal(res.startTime, '12:00');
  assert.equal(res.confidence, 'high');
});

test('parses Arabic relative reminder after 2 hours', () => {
  const res = parseNaturalInput('ذكرني نتصل بمحمد بعد ساعتين', 'Africa/Tripoli', fixedNow);
  assert.equal(res.type, 'call');
  assert.equal(res.date, '2026-12-31');
  assert.equal(res.startTime, '12:00');
  assert.equal(res.person, 'محمد');
});

test('handles unscheduled tasks gracefully without fabricating a date', () => {
  const res = parseNaturalInput('Review annual archive notes', 'Africa/Tripoli', fixedNow);
  assert.equal(res.date, null);
  assert.equal(res.startTime, null);
  assert.equal(res.confidence, 'low');
});
