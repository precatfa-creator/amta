import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.AMTA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'amta-trash-'));
const { store } = await import('./store.ts');
const DAY = 24 * 60 * 60_000;
const [first, second, third] = store.getItems().map((i) => i.id);

test('a deleted item goes to the trash and keeps its content', () => {
  const title = store.findItem(first)!.title;
  store.deleteItem(first);
  assert.equal(store.getItems().some((i) => i.id === first), false);
  assert.equal(store.getTrash().find((i) => i.id === first)?.title, title);
});

test('deleting twice does not restart the three days', () => {
  const item = store.findItem(first)!;
  item.deletedAt = new Date(Date.now() - DAY).toISOString();
  const before = item.deletedAt;
  store.deleteItem(first);
  assert.equal(store.findItem(first)!.deletedAt, before);
});

test('the trash is purged after three days, not before, and live items stay', () => {
  store.deleteItem(second);
  const live = store.getItems().length;
  store.purgeExpiredTrash(Date.now() + 1.9 * DAY);
  assert.ok(store.findItem(first));
  store.purgeExpiredTrash(Date.now() + 2.1 * DAY);
  assert.equal(store.findItem(first), undefined);
  assert.ok(store.findItem(second));
  assert.equal(store.getItems().length, live);
});

test('a purged item is remembered, so an old offline edit cannot bring it back', () => {
  assert.equal(store.isPurged(first), true);
  assert.equal(store.isPurged(third), false);
});

test('only items in the trash can be removed for good', () => {
  store.purgeItems([third]);
  assert.ok(store.findItem(third));
  store.purgeItems([second]);
  assert.equal(store.findItem(second), undefined);
});

test('importing a backup keeps the trash', () => {
  store.deleteItem(third);
  store.replaceBackup([]);
  assert.deepEqual(store.getTrash().map((i) => i.id), [third]);
});
