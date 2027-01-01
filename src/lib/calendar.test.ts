import test from 'node:test';
import assert from 'node:assert/strict';
import type { ResolvedOccurrence } from '../types.ts';
import { arcPoint, arcWindow, describeMoment, pointToMinutes, toFraction } from './dayArc.ts';
import { clampDuration, clampStart, columnAt, initialScrollMinutes, trimMonthGrid } from './calendarGrid.ts';
import { getMonthGridDates } from './timezone.ts';

function occ(start: number, end: number, status = 'scheduled'): ResolvedOccurrence {
  return { startMinutes: start, endMinutes: end, item: { status } } as ResolvedOccurrence;
}

test('arc widens for early and late events and for the current time', () => {
  assert.deepEqual(arcWindow([], null), { start: 360, end: 1320 });
  assert.deepEqual(arcWindow([occ(290, 320), occ(1380, 1430)], null), { start: 240, end: 1440 });
  assert.deepEqual(arcWindow([], 130), { start: 120, end: 1320 });
});

test('a point on the arc maps back to the same time in both directions', () => {
  const range = { start: 360, end: 1320 };
  for (const rtl of [false, true]) {
    for (const minutes of [360, 540, 840, 1305]) {
      const p = arcPoint(toFraction(minutes, range), rtl);
      assert.equal(pointToMinutes(p.x, p.y, range, rtl), minutes);
    }
  }
  assert.ok(arcPoint(0, true).x > arcPoint(0, false).x);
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
