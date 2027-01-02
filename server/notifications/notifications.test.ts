import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyPrivacyRedaction,
  buildPushTopic,
  computeBackoffMs,
  getNotificationUrgency,
  isInsideQuietHours,
  isValidPushKey,
  parseDeviceInfo,
  resolveAbsoluteNotificationUrl,
  sanitizeNotificationUrl,
  validatePushEndpoint,
} from './validation.ts';

test('validatePushEndpoint accepts official HTTPS push services', () => {
  assert.equal(
    validatePushEndpoint('https://fcm.googleapis.com/fcm/send/abc123').valid,
    true
  );
  assert.equal(
    validatePushEndpoint('https://updates.push.services.mozilla.com/wpush/v2/xyz').valid,
    true
  );
  assert.equal(
    validatePushEndpoint('https://web.push.apple.com/QAbcd1234').valid,
    true
  );
  assert.equal(
    validatePushEndpoint('https://wns2-db5p.notify.windows.com/w/?token=abc').valid,
    true
  );
});

test('validatePushEndpoint rejects SSRF targets, HTTP, raw IPs, non-443 ports, and unknown hosts', () => {
  assert.equal(validatePushEndpoint('http://fcm.googleapis.com/fcm/send/abc').valid, false);
  assert.equal(validatePushEndpoint('https://127.0.0.1/hook').valid, false);
  assert.equal(validatePushEndpoint('http://localhost:3000/api/items').valid, false);
  assert.equal(validatePushEndpoint('https://169.254.169.254/latest/meta-data/').valid, false);
  assert.equal(validatePushEndpoint('https://10.0.0.1/push').valid, false);
  assert.equal(validatePushEndpoint('https://192.168.1.5/push').valid, false);
  assert.equal(validatePushEndpoint('https://[::1]/push').valid, false);
  assert.equal(validatePushEndpoint('https://fcm.googleapis.com:8443/send').valid, false);
  assert.equal(validatePushEndpoint('https://evil.example.com/push').valid, false);
  assert.equal(validatePushEndpoint('javascript:alert(1)').valid, false);
  assert.equal(validatePushEndpoint('').valid, false);
});

test('isValidPushKey validates base64url push encryption keys', () => {
  assert.equal(isValidPushKey('BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U', 32, 200), true);
  assert.equal(isValidPushKey('abc123def456_789', 12, 64), true);
  assert.equal(isValidPushKey('short', 12, 64), false);
  assert.equal(isValidPushKey('invalid key with spaces!!', 12, 64), false);
});

test('sanitizeNotificationUrl blocks open redirects and control characters', () => {
  assert.equal(sanitizeNotificationUrl('/?item=seed-2'), '/?item=seed-2');
  assert.equal(sanitizeNotificationUrl('/?view=calendar'), '/?view=calendar');
  assert.equal(sanitizeNotificationUrl('https://evil.com/phish'), '/');
  assert.equal(sanitizeNotificationUrl('//evil.com/phish'), '/');
  assert.equal(sanitizeNotificationUrl('/\\evil.com'), '/');
  assert.equal(sanitizeNotificationUrl('/ok\nheader:bad'), '/');
  assert.equal(sanitizeNotificationUrl(undefined), '/');
});

test('computeBackoffMs grows exponentially and caps at maxMs', () => {
  assert.equal(computeBackoffMs(1, 30_000, 1_800_000), 30_000);
  assert.equal(computeBackoffMs(2, 30_000, 1_800_000), 90_000);
  assert.equal(computeBackoffMs(3, 30_000, 1_800_000), 270_000);
  assert.equal(computeBackoffMs(8, 30_000, 1_800_000), 1_800_000);
});

test('parseDeviceInfo creates clean readable labels with optional override', () => {
  const macChrome = parseDeviceInfo(
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 Chrome/130.0 Safari/537.36'
  );
  assert.equal(macChrome.browser, 'Chrome');
  assert.equal(macChrome.platform, 'macOS');
  assert.equal(macChrome.deviceName, 'Chrome on macOS');

  const iosSafari = parseDeviceInfo(
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Version/18.1 Mobile/15E148 Safari/604.1',
    'My iPhone'
  );
  assert.equal(iosSafari.platform, 'iOS');
  assert.equal(iosSafari.browser, 'Safari');
  assert.equal(iosSafari.deviceName, 'My iPhone');
});

test('isInsideQuietHours handles both daytime and midnight-wrapping windows', () => {
  assert.equal(isInsideQuietHours(23 * 60, '22:30', '07:00'), true);
  assert.equal(isInsideQuietHours(6 * 60 + 59, '22:30', '07:00'), true);
  assert.equal(isInsideQuietHours(7 * 60, '22:30', '07:00'), false);
  assert.equal(isInsideQuietHours(13 * 60, '12:00', '14:00'), true);
  assert.equal(isInsideQuietHours(15 * 60, '12:00', '14:00'), false);
  assert.equal(isInsideQuietHours(10 * 60, '09:00', '09:00'), false);
});

test('applyPrivacyRedaction hides details only when enabled', () => {
  const open = applyPrivacyRedaction('Dr. Omar checkup', 'Al-Andalus Clinic', 'en', false);
  assert.equal(open.title, 'Dr. Omar checkup');
  const hiddenEn = applyPrivacyRedaction('Dr. Omar checkup', 'Al-Andalus Clinic', 'en', true);
  assert.equal(hiddenEn.title, 'Amta reminder');
  assert.equal(hiddenEn.body.includes('Al-Andalus'), false);
  const hiddenAr = applyPrivacyRedaction('موعد طبيب', 'عيادة الأندلس', 'ar', true);
  assert.equal(hiddenAr.title, 'تذكير من أمتى');
  assert.equal(hiddenAr.body.includes('الأندلس'), false);
});

test('buildPushTopic returns RFC 8030 safe topics <= 32 chars and urgency matches priority', () => {
  const topic = buildPushTopic('reminder', 'very-long-item-identifier-1234567890-abcdef');
  assert.ok(topic.length <= 32);
  assert.match(topic, /^[A-Za-z0-9_-]+$/);
  assert.equal(getNotificationUrgency('high', 'reminder'), 'high');
  assert.equal(getNotificationUrgency('normal', 'conflict'), 'high');
  assert.equal(getNotificationUrgency('normal', 'morning_summary'), 'low');
  assert.equal(getNotificationUrgency('normal', 'reminder'), 'high');
});

test('resolveAbsoluteNotificationUrl builds safe absolute URLs for Declarative Web Push', () => {
  assert.equal(
    resolveAbsoluteNotificationUrl('/?item=seed-2', 'https://amta.example.com'),
    'https://amta.example.com/?item=seed-2'
  );
  assert.equal(
    resolveAbsoluteNotificationUrl('/?view=settings', 'amta.vercel.app'),
    'https://amta.vercel.app/?view=settings'
  );
  assert.equal(
    resolveAbsoluteNotificationUrl('/?item=seed-2', ''),
    '/?item=seed-2'
  );
  assert.equal(
    resolveAbsoluteNotificationUrl('https://evil.com/phish', 'https://amta.example.com'),
    'https://amta.example.com/'
  );
});
