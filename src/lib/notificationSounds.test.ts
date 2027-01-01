import assert from 'node:assert/strict';
import test from 'node:test';
import { getNotificationSound } from './notificationSounds.ts';

test('each kind of notification gets its own sound', () => {
  assert.equal(getNotificationSound('reminder', 'normal'), 'reminder');
  assert.equal(getNotificationSound('reminder', 'high'), 'urgent');
  assert.equal(getNotificationSound('conflict', 'normal'), 'urgent');
  assert.equal(getNotificationSound('morning_summary', 'low'), 'summary');
  assert.equal(getNotificationSound('evening_summary', 'high'), 'summary');
  assert.equal(getNotificationSound(), 'reminder');
});
