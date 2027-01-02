import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import type * as WebPushTypes from 'web-push';
import { WebPushAdapter, type DeliveryContext } from './adapters.ts';
import type { NotificationItem } from '../../src/types.ts';

const APP_ORIGIN = 'https://amta.example.com';
const FCM = 'https://fcm.googleapis.com/fcm/send/abc';
const APPLE = 'https://web.push.apple.com/abc';

const reminder = {
  id: 'notif-1',
  itemId: 'item-1',
  kind: 'reminder',
  priority: 'normal',
  lang: 'en',
  title: 'Dentist',
  body: 'In 15 min',
  url: '/?item=item-1',
} as NotificationItem;

async function buildPush(
  { appUrl = APP_ORIGIN, endpoint = FCM, ...changes }: Partial<NotificationItem> & { appUrl?: string; endpoint?: string } = {}
) {
  const saved = { APP_URL: process.env.APP_URL, VERCEL: process.env.VERCEL_PROJECT_PRODUCTION_URL };
  process.env.APP_URL = appUrl;
  delete process.env.VERCEL_PROJECT_PRODUCTION_URL;
  let sent = '';
  const webpush = {
    sendNotification: async (_sub: unknown, body: string) => {
      sent = body;
      return { statusCode: 201 };
    },
  } as unknown as typeof WebPushTypes;
  const context = {
    settings: {
      language: 'en',
      notifications: { useDeclarativeWebPush: true, suppressPushWhenActive: true },
    },
    unreadCount: 3,
    subscription: { endpoint, keys: {} },
  } as unknown as DeliveryContext;
  try {
    const adapter = new WebPushAdapter(webpush, () => ({ publicKey: '', privateKey: '', subject: '' }));
    await adapter.send({ ...reminder, ...changes }, context);
  } finally {
    if (saved.APP_URL === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = saved.APP_URL;
    if (saved.VERCEL !== undefined) process.env.VERCEL_PROJECT_PRODUCTION_URL = saved.VERCEL;
  }
  return { raw: sent, json: JSON.parse(sent) };
}

/** Runs the real service worker file with one push and returns what it did. */
async function receivePush(event: object, { origin = APP_ORIGIN, focused = false } = {}) {
  const handlers: Record<string, (event: object) => void> = {};
  const shown: { title: string; options: any }[] = [];
  const messages: any[] = [];
  const client = { visibilityState: 'visible', focused: true, postMessage: (m: unknown) => messages.push(m) };
  const self = {
    location: { origin },
    navigator: {},
    addEventListener: (type: string, handler: (event: object) => void) => (handlers[type] = handler),
    clients: { matchAll: async () => (focused ? [client] : []) },
    registration: {
      showNotification: async (title: string, options: unknown) => shown.push({ title, options }),
    },
  };
  vm.runInNewContext(readFileSync(new URL('../../public/push-sw.js', import.meta.url), 'utf8'), { self, URL });
  let work: Promise<unknown> = Promise.resolve();
  handlers.push({ ...event, waitUntil: (p: Promise<unknown>) => (work = p) });
  await work;
  return { shown, messages };
}

/** Taps a notification with the given Amta windows open, and returns the focused or opened one. */
async function tapNotification(windows: { name: string; installed: boolean; asleep?: boolean }[], userAgent: string) {
  const handlers: Record<string, (event: object) => void> = {};
  let result = '';
  const clients = windows.map(({ name, installed, asleep }) => ({
    visibilityState: 'hidden',
    focus: async () => (result = name),
    postMessage: (message: { type: string }, ports?: MessagePort[]) => {
      if (message.type === 'AMTA_IS_INSTALLED_APP' && !asleep) ports![0].postMessage(installed);
    },
  }));
  const self = {
    location: { origin: APP_ORIGIN },
    navigator: { userAgent },
    addEventListener: (type: string, handler: (event: object) => void) => (handlers[type] = handler),
    clients: { matchAll: async () => clients, openWindow: async (url: string) => (result = `new ${url}`) },
  };
  // Ports would keep the test running, so they are closed at the end.
  const channels: MessageChannel[] = [];
  class TestChannel extends MessageChannel {
    constructor() {
      super();
      channels.push(this);
    }
  }
  const source = readFileSync(new URL('../../public/push-sw.js', import.meta.url), 'utf8');
  vm.runInNewContext(source, { self, URL, setTimeout, clearTimeout, MessageChannel: TestChannel });
  let work: Promise<unknown> = Promise.resolve();
  handlers.notificationclick({
    action: '',
    notification: { close() {}, data: { url: '/?item=item-1' } },
    waitUntil: (p: Promise<unknown>) => (work = p),
  });
  await work;
  for (const { port1 } of channels) port1.close();
  return result;
}

const asData = (json: unknown) => ({ data: { json: () => json } });

test('declarative message meets what Safari and the spec accept', async () => {
  const { json } = await buildPush();
  assert.equal(json.web_push, 8030);
  assert.equal(json.app_badge, '3');
  assert.equal(json.notification.navigate, `${APP_ORIGIN}/?item=item-1`);
  assert.equal(json.notification.icon, `${APP_ORIGIN}/pwa-192x192.png`);
  assert.equal(json.notification.actions, undefined);
});

test('a plain message is sent when the public address is unknown', async () => {
  const { json } = await buildPush({ appUrl: '' });
  assert.equal(json.web_push, undefined);
  assert.equal(json.url, '/?item=item-1');
});

test('only high priority notifications stay on screen', async () => {
  assert.equal((await buildPush()).json.notification.requireInteraction, false);
  assert.equal((await buildPush({ priority: 'high' })).json.notification.requireInteraction, true);
});

test('long text is cut to fit, without cutting more than needed', async () => {
  const { raw } = await buildPush({ body: 'م'.repeat(2000) });
  const size = Buffer.byteLength(raw);
  assert.ok(size <= 3800 && size > 3700, `size was ${size}`);
});

test('tapping opens the item even when the app is installed from another address', async () => {
  const { json } = await buildPush();
  const { shown } = await receivePush(asData(json), { origin: 'https://other.example.com' });
  assert.equal(shown[0].options.data.url, '/?item=item-1');
});

test('a push that arrives only as event.notification keeps its details and buttons', async () => {
  const { json } = await buildPush({ priority: 'high' });
  const { shown, messages } = await receivePush(
    { data: null, notification: json.notification },
    { focused: true }
  );
  assert.equal(shown.length, 1);
  assert.equal(shown[0].title, 'Dentist');
  assert.equal(shown[0].options.body, 'In 15 min');
  assert.equal(shown[0].options.requireInteraction, true);
  assert.equal(shown[0].options.data.notificationId, 'notif-1');
  assert.equal(shown[0].options.data.url, '/?item=item-1');
  assert.equal(shown[0].options.data.badgeCount, 3);
  assert.equal(shown[0].options.actions.map((a: any) => a.action).join(), 'open,snooze-15,done');
  assert.equal(messages[0].payload.suppressIfActive, false);
});

test('an open app holds the banner back, except on Apple devices', async () => {
  const other = await receivePush(asData((await buildPush()).json), { focused: true });
  const apple = await receivePush(asData((await buildPush({ endpoint: APPLE })).json), { focused: true });
  assert.equal(other.shown.length, 0);
  assert.equal(apple.shown.length, 1);
});

test('a tap opens the installed app before a browser tab', async () => {
  const tab = { name: 'tab', installed: false };
  const app = { name: 'app', installed: true };
  assert.equal(await tapNotification([tab, app], 'Android'), 'app');
  assert.equal(await tapNotification([tab], 'Android'), 'new /?item=item-1');
  assert.equal(await tapNotification([tab, { ...app, asleep: true }], 'Android'), 'new /?item=item-1');
  assert.equal(await tapNotification([tab], 'Windows'), 'tab');
  assert.equal(await tapNotification([], 'Windows'), 'new /?item=item-1');
});
