import test from 'node:test';
import assert from 'node:assert/strict';
import type { ResolvedOccurrence } from '../types.ts';
import { arcPoint, describeMoment, pointToMinutes, toFraction } from './dayArc.ts';
import { clampDuration, clampStart, columnAt, initialScrollMinutes, trimMonthGrid } from './calendarGrid.ts';
import { getMonthGridDates, parseTimeInput } from './timezone.ts';

function occ(start: number, end: number, status = 'scheduled'): ResolvedOccurrence {
  return { startMinutes: start, endMinutes: end, item: { status } } as ResolvedOccurrence;
}

test('the arc covers the whole day, midnight to midnight', () => {
  assert.equal(toFraction(0), 0);
  assert.equal(toFraction(720), 0.5);
  assert.equal(toFraction(1440), 1);
  // The far end still gives a time inside the day.
  const end = arcPoint(1);
  assert.equal(pointToMinutes(end.x, end.y), 1425);
});

test('a point on the arc maps back to the same time, running left to right', () => {
  for (const minutes of [0, 90, 540, 840, 1425]) {
    const p = arcPoint(toFraction(minutes));
    assert.equal(pointToMinutes(p.x, p.y), minutes);
  }
  assert.ok(arcPoint(0).x < arcPoint(1).x);
});

test('describes busy and free moments, ignoring completed items', () => {
  const day = [occ(600, 660), occ(630, 720), occ(900, 960, 'completed'), occ(1000, 1030)];
  assert.equal(describeMoment(day, 640).until, 720);
  assert.equal(describeMoment(day, 720).busyWith.length, 0);
  assert.equal(describeMoment(day, 720).until, 1000);
  assert.equal(describeMoment(day, 1030).until, null);
});

test('moved and resized events snap to 15 minutes and stay inside the day', () => {
  assert.equal(clampStart(607, 60), 600);
  assert.equal(clampStart(-40, 60), 0);
  assert.equal(clampStart(1430, 90), 1350);
  assert.equal(clampDuration(600, 4), 15);
  assert.equal(clampDuration(1380, 200), 60);
});

test('columns are counted from the right in Arabic', () => {
  assert.equal(columnAt(110, 100, 300, 3, false), 0);
  assert.equal(columnAt(110, 100, 300, 3, true), 2);
  assert.equal(columnAt(999, 100, 300, 3, false), 2);
});

test('opens the grid near now, else at the first event or work start', () => {
  assert.equal(initialScrollMinutes([], 900, 540), 810);
  assert.equal(initialScrollMinutes([occ(420, 480)], null, 540), 390);
  assert.equal(initialScrollMinutes([], null, 540), 510);
});

test('month grid drops weeks outside the month but keeps six-week months', () => {
  assert.equal(trimMonthGrid(getMonthGridDates(2026, 2, 0), 2).length, 28);
  assert.equal(trimMonthGrid(getMonthGridDates(2027, 1, 0), 1).length, 42);
});

test('typed times are read in 12-hour, 24-hour and Arabic forms', () => {
  assert.equal(parseTimeInput('9:30', false), '09:30');
  assert.equal(parseTimeInput('9:30', true), '21:30');
  assert.equal(parseTimeInput('930pm', false), '21:30');
  assert.equal(parseTimeInput('14:05', false), '14:05');
  assert.equal(parseTimeInput('12 am', true), '00:00');
  assert.equal(parseTimeInput('12', true), '12:00');
  assert.equal(parseTimeInput('٩:٣٠ م', false), '21:30');
  for (const bad of ['', '25', '9:75', '14 pm', 'noon']) assert.equal(parseTimeInput(bad, false), null);
});
