import test from 'node:test';
import assert from 'node:assert/strict';
import { createSessionToken, readSessionToken } from './sessions.ts';

test('a session works until it expires, and only with the secret that made it', () => {
  const token = createSessionToken('me', 'secret', 0);
  assert.equal(readSessionToken(token, 'secret', 86_400_000), 'me');
  assert.equal(readSessionToken(token, 'other', 86_400_000), null);
  assert.equal(readSessionToken(token, 'secret', 31 * 86_400_000), null);
});

test('a changed or broken token is refused', () => {
  const [subject, expires, signature] = createSessionToken('me', 'secret').split('.');
  assert.equal(readSessionToken(`you.${expires}.${signature}`, 'secret'), null);
  assert.equal(readSessionToken(`${subject}.${Number(expires) + 1}.${signature}`, 'secret'), null);
  for (const bad of ['', '..', subject, `${subject}.${expires}`, `${subject}.${expires}.`]) {
    assert.equal(readSessionToken(bad, 'secret'), null);
  }
});
