import test from 'node:test';
import assert from 'node:assert/strict';
import type { ScheduleItem } from '../types.ts';
import { buildFacetRows, isNameTaken, matchesFacets, renameFacetValue } from './facets.ts';
import { buildPath, parseRoute } from './routes.ts';

function makeItem(overrides: Partial<ScheduleItem>): ScheduleItem {
  return {
    id: 'x',
    title: 'Item',
    type: 'task',
    category: 'work',
    priority: 'normal',
    status: 'scheduled',
    date: null,
    startTime: null,
    durationMinutes: 0,
    reminders: [],
    recurrence: { frequency: 'none', interval: 1 },
    createdAt: '2027-01-01T00:00:00.000Z',
    updatedAt: '2027-01-01T00:00:00.000Z',
    ...overrides,
  };
}

test('facets combine and ignore letter case', () => {
  const facets = { type: 'call', category: 'gym' };
  assert.equal(matchesFacets(makeItem({ type: 'call', category: 'Gym' }), facets), true);
  assert.equal(matchesFacets(makeItem({ type: 'task', category: 'Gym' }), facets), false);
  assert.equal(matchesFacets(makeItem({}), { type: undefined }), true);
});

test('list rows count open, overdue, and total, and skip deleted items', () => {
  const items = [
    makeItem({ id: 'a', person: 'Sara' }),
    makeItem({ id: 'b', person: 'sara ', status: 'completed' }),
    makeItem({ id: 'c', person: 'Omar', deleted: true }),
    makeItem({ id: 'd' }),
  ];
  assert.deepEqual(buildFacetRows('people', items, {}, new Set(['a']), 'en'), [
    { value: 'Sara', label: 'Sara', open: 1, overdue: 1, total: 2, isBuiltin: false },
  ]);
});

test('list rows include unused custom values after the built-in ones', () => {
  const rows = buildFacetRows('priorities', [], { priorities: ['Someday'] }, new Set(), 'en');
  assert.deepEqual(
    rows.map((r) => [r.value, r.isBuiltin]),
    [['high', true], ['normal', true], ['low', true], ['Someday', false]]
  );
});

test('a new name cannot duplicate a value or a built-in label in either language', () => {
  const values = ['meeting', 'Site visit'];
  assert.equal(isNameTaken('type', values, 'اجتماع'), true);
  assert.equal(isNameTaken('type', values, 'site VISIT'), true);
  assert.equal(isNameTaken('type', values, 'Site Visit', 'Site visit'), false);
  assert.equal(isNameTaken('type', values, 'Workshop'), false);
});

test('rename returns only affected items and never moves updatedAt backwards', () => {
  const newer = '2027-06-01T00:00:00.000Z';
  const items = [
    makeItem({ id: 'a', category: 'Gym' }),
    makeItem({ id: 'b', category: 'gym', updatedAt: newer }),
    makeItem({ id: 'c' }),
  ];
  const now = '2027-02-01T00:00:00.000Z';
  assert.deepEqual(
    renameFacetValue(items, 'category', 'Gym', 'Fitness', now).map((i) => [i.id, i.category, i.updatedAt]),
    [['a', 'Fitness', now], ['b', 'Fitness', newer]]
  );
});

test('routes round-trip Arabic names and slashes', () => {
  for (const name of ['سارة أحمد', 'A/B 100%']) {
    assert.deepEqual(parseRoute(buildPath('people', name)), { view: 'people', param: name });
  }
});

test('routes support old links and survive malformed paths', () => {
  assert.deepEqual(parseRoute('/', '?view=calendar'), { view: 'calendar', param: null });
  assert.deepEqual(parseRoute('/people/%E0%A4%A'), { view: 'people', param: null });
  assert.deepEqual(parseRoute('/unknown'), { view: 'today', param: null });
});
