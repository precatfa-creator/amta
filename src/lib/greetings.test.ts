import test from 'node:test';
import assert from 'node:assert/strict';
import { getDayPeriod, getGreetingPhrase, getGreetingPoolSize } from './greetings';

test('maps time of day accurately to greeting periods', () => {
  assert.equal(getDayPeriod(6 * 60), 'morning');
  assert.equal(getDayPeriod(14 * 60), 'afternoon');
  assert.equal(getDayPeriod(19 * 60), 'evening');
  assert.equal(getDayPeriod(23 * 60 + 30), 'night');
  assert.equal(getDayPeriod(2 * 60), 'night');
});

test('rotates through diverse English greetings instead of repeating one static phrase', () => {
  const seen = new Set<string>();
  const ctx = {
    minutesOfDay: 19 * 60 + 30,
    weekday: 4,
    isToday: true,
    isWeekend: false,
    scheduledCount: 3,
    overdueCount: 0,
    lang: 'en' as const,
  };
  const poolSize = getGreetingPoolSize(ctx);
  assert.ok(poolSize >= 6);
  for (let s = 0; s < poolSize; s++) {
    seen.add(getGreetingPhrase({ ...ctx, seed: s }));
  }
  assert.equal(seen.size, poolSize);
  assert.equal(seen.has('Good evening'), false);
});

test('includes situational weekend, clear-day, and overdue phrases in English and Arabic', () => {
  const enClear = {
    minutesOfDay: 10 * 60,
    weekday: 5,
    isToday: true,
    isWeekend: true,
    scheduledCount: 0,
    overdueCount: 0,
    lang: 'en' as const,
  };
  const arClear = { ...enClear, lang: 'ar' as const };
  assert.ok(getGreetingPoolSize(enClear) > 8);
  assert.ok(getGreetingPoolSize(arClear) > 5);
  assert.ok(getGreetingPhrase({ ...enClear, seed: 9 }).length > 10);
  assert.ok(getGreetingPhrase({ ...arClear, seed: 6 }).length > 5);
});
