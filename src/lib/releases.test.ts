import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test, { mock } from 'node:test';
import { CURRENT_VERSION, RELEASES, fetchGitHubStatus, fetchReleases } from './releases.ts';

const answerWith = (status: number, body: unknown) =>
  mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify(body), { status }));

test.afterEach(() => mock.restoreAll());

test('the version shown in the app is the one in package.json', () => {
  const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
  assert.equal(CURRENT_VERSION, pkg.version);
});

test('GitHub status tells whether the app is up to date', async () => {
  const cases = [
    [200, { status: 'identical', ahead_by: 0 }, { state: 'latest' }],
    [200, { status: 'ahead', ahead_by: 3 }, { state: 'behind', commits: 3 }],
    [200, { status: 'diverged', ahead_by: 1 }, { state: 'unpublished' }],
    [404, {}, { state: 'unpublished' }],
    [403, {}, { state: 'unknown' }],
  ] as const;
  for (const [status, body, expected] of cases) {
    answerWith(status, body);
    assert.deepEqual(await fetchGitHubStatus('abc'), expected);
    mock.restoreAll();
  }
  assert.deepEqual(await fetchGitHubStatus(''), { state: 'unknown' });
});

test('a release list from GitHub is used only when it is complete', async () => {
  answerWith(200, RELEASES);
  assert.deepEqual(await fetchReleases(), RELEASES);
  mock.restoreAll();
  answerWith(200, [{ version: '9.9.9', date: '2027-02-01', changes: { en: ['x'] } }]);
  assert.equal(await fetchReleases(), null);
});
