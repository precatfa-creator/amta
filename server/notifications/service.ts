import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import * as webpush from 'web-push';
import type { NotificationItem } from '../../src/types.ts';
import { getOccurrencesForDate, resumeIfDue } from '../../src/lib/schedule.ts';
import { DEFAULT_START } from '../../src/lib/reminders.ts';
import {
  addDays,
  formatDuration,
  formatTimeDisplay,
  getZonedNow,
  timeToMinutes,
  zonedDateTimeToUtcMs,
} from '../../src/lib/timezone.ts';
import { HOSTED } from '../database.ts';
import { getDataDir, store } from '../store.ts';
import { createOptionalChannelAdapters, InAppAdapter, WebPushAdapter, type VapidKeys } from './adapters.ts';
import { broadcastSSE } from './events.ts';
import { enqueuePushJobsForNotification, processDueQueueJobs } from './queue.ts';
import { buildPushTopic, isInsideQuietHours } from './validation.ts';

let cachedVapid: VapidKeys | null = null;
let schedulerHandle: NodeJS.Timeout | null = null;
let webPushAdapterInstance: WebPushAdapter | null = null;
const inAppAdapter = new InAppAdapter();
const optionalAdapters = createOptionalChannelAdapters();

function loadOrCreateVapidKeys(): VapidKeys {
  if (cachedVapid && !HOSTED) return cachedVapid;

  const envPub = process.env.VAPID_PUBLIC_KEY?.trim();
  const envPriv = process.env.VAPID_PRIVATE_KEY?.trim();
  const subject = process.env.VAPID_SUBJECT?.trim() || 'mailto:hello@amta.app';

  if (envPub && envPriv) {
    cachedVapid = { publicKey: envPub, privateKey: envPriv, subject };
    webpush.setVapidDetails(subject, envPub, envPriv);
    return cachedVapid;
  }

  if (HOSTED) {
    const data = store.getAll();
    if (!data.vapid) {
      data.vapid = { ...webpush.generateVAPIDKeys(), subject };
      store.save();
    }
    return data.vapid;
  }

  const keyFile = path.join(getDataDir(), 'vapid.json');
  try {
    if (fs.existsSync(keyFile)) {
      const saved = JSON.parse(fs.readFileSync(keyFile, 'utf-8')) as Partial<VapidKeys>;
      if (saved.publicKey && saved.privateKey) {
        cachedVapid = {
          publicKey: saved.publicKey,
          privateKey: saved.privateKey,
          subject: saved.subject || subject,
        };
        webpush.setVapidDetails(cachedVapid.subject, cachedVapid.publicKey, cachedVapid.privateKey);
        return cachedVapid;
      }
    }
  } catch {}

  const generated = webpush.generateVAPIDKeys();
  cachedVapid = {
    publicKey: generated.publicKey,
    privateKey: generated.privateKey,
    subject,
  };
  try {
    fs.writeFileSync(keyFile, JSON.stringify(cachedVapid, null, 2), 'utf-8');
  } catch {}
  webpush.setVapidDetails(subject, generated.publicKey, generated.privateKey);
  return cachedVapid;
}

function getWebPushAdapter(): WebPushAdapter {
  loadOrCreateVapidKeys();
  if (!webPushAdapterInstance) {
    webPushAdapterInstance = new WebPushAdapter(webpush, loadOrCreateVapidKeys);
  }
  return webPushAdapterInstance;
}

export function getVapidPublicKey(): string {
  return loadOrCreateVapidKeys().publicKey;
}

export function isVapidConfiguredFromEnv(): boolean {
  return Boolean(process.env.VAPID_PUBLIC_KEY?.trim() && process.env.VAPID_PRIVATE_KEY?.trim());
}

export function getUnreadCount(): number {
  return store.getAll().notifications.filter((n) => !n.read && !n.dismissed).length;
}

export function broadcastBadge(): void {
  broadcastSSE({
    type: 'badge:update',
    payload: { unreadCount: getUnreadCount() },
    timestamp: new Date().toISOString(),
  });
}

export async function dispatchNotification(
  notif: NotificationItem
): Promise<{ sent: number; failed: number; accepted: number; queued: number }> {
  const settings = store.getAll().settings;
  const unreadCount = getUnreadCount();

  // Always record in-app notification delivery
  await inAppAdapter.send();
  notif.deliveryStatus = 'queued';

  // Broadcast real-time SSE update to open app tabs immediately
  broadcastSSE({
    type: 'notification:created',
    payload: { notification: notif, unreadCount },
    timestamp: new Date().toISOString(),
  });

  // Notify optional unconfigured adapters cleanly (only if toggled on)
  for (const adapter of optionalAdapters) {
    if (adapter.isConfigured(settings)) {
      const res = await adapter.send(notif, { settings, unreadCount });
      store.addDeliveryLog({
        id: `log-${crypto.randomUUID().slice(0, 8)}`,
        notificationId: notif.id,
        channel: adapter.channel,
        attempt: 1,
        status: res.status,
        latencyMs: res.latencyMs,
        error: res.error,
        timestamp: new Date().toISOString(),
      });
    }
  }

  // Enqueue persistent Web Push delivery jobs & process immediately
  const jobs = enqueuePushJobsForNotification(notif);
  if (jobs.length === 0) {
    notif.deliveryStatus = 'sent';
    store.save();
    return { sent: 0, accepted: 0, failed: 0, queued: 0 };
  }

  const processed = await processDueQueueJobs(getWebPushAdapter());
  if (processed.invalidRemoved > 0) {
    broadcastSSE({
      type: 'devices:updated',
      payload: { count: store.getAll().pushSubscriptions.filter((s) => s.active).length },
      timestamp: new Date().toISOString(),
    });
  }
  return {
    sent: processed.sent,
    accepted: processed.accepted,
    failed: processed.failed,
    queued: jobs.length,
  };
}

export async function sendTestNotification(): Promise<{
  notification: NotificationItem;
  push: { sent: number; accepted: number; failed: number; queued: number };
}> {
  const settings = store.getAll().settings;
  const isAr = settings.language === 'ar';
  const nowIso = new Date().toISOString();
  const notif: NotificationItem = {
    id: `notif-${crypto.randomUUID()}`,
    kind: 'system',
    // High urgency wakes sleeping/locked mobile screens immediately when testing push delivery
    priority: 'high',
    category: 'system',
    lang: settings.language,
    dir: isAr ? 'rtl' : 'ltr',
    topic: buildPushTopic('system', null, 'test'),
    ttlSeconds: 3600,
    url: '/?view=settings',
    title: isAr ? 'تجربة تنبيهات أمتى' : 'Amta test reminder',
    body: isAr
      ? 'التنبيهات المباشرة والإشعارات الفورية جاهزة لتنبيهك بمواعيدك.'
      : 'Push reminders and real-time alerts are active and ready to keep you on time.',
    scheduledFor: nowIso,
    deliveredAt: nowIso,
    deliveryStatus: 'queued',
    read: false,
    createdAt: nowIso,
  };
  store.addNotification(notif);
  const push = await dispatchNotification(notif);
  return { notification: notif, push };
}

export async function runReminderTick(): Promise<void> {
  const data = store.getAll();
  const now = new Date();
  const nowMs = now.getTime();
  data.metrics.lastTickAt = now.toISOString();

  // Always drain retry queue first (even during quiet hours for already-queued urgent items)
  try {
    const adapter = getWebPushAdapter();
    const drained = await processDueQueueJobs(adapter);
    if (drained.invalidRemoved > 0) {
      broadcastSSE({
        type: 'devices:updated',
        payload: { count: data.pushSubscriptions.filter((s) => s.active).length },
        timestamp: now.toISOString(),
      });
    }
  } catch (err) {
    console.error('[AmtaQueue] Drain error:', err);
  }

  const prefs = data.settings.notifications;
  if (!prefs.enabled) return;

  const tz = data.settings.timezone || 'Africa/Tripoli';
  const lang = data.settings.language || 'en';
  const dir: 'ltr' | 'rtl' = lang === 'ar' ? 'rtl' : 'ltr';
  const zoned = getZonedNow(tz, now);

  // 1. Re-deliver snoozed notifications whose snooze timer elapsed
  for (const notif of data.notifications) {
    if (notif.snoozedUntil && !notif.dismissed) {
      const snoozeMs = Date.parse(notif.snoozedUntil);
      if (Number.isFinite(snoozeMs) && snoozeMs <= nowMs) {
        notif.snoozedUntil = null;
        notif.deliveredAt = now.toISOString();
        notif.read = false;
        store.save();
        await dispatchNotification(notif);
      }
    }
  }

  // Items on hold come back on their resume date, even while every app is closed
  for (const item of store.getItems(false)) {
    const resumed = resumeIfDue(item, zoned.date, now.toISOString());
    if (resumed) store.upsertItem(resumed);
  }

  const quiet =
    prefs.quietHoursEnabled &&
    isInsideQuietHours(zoned.minutes, prefs.quietHoursStart, prefs.quietHoursEnd);
  if (quiet) return;

  // 2. Check scheduled items for today and tomorrow
  const items = store.getItems(false);
  const windowDays = [zoned.date, addDays(zoned.date, 1)];

  for (const dateStr of windowDays) {
    const occs = getOccurrencesForDate(items, dateStr, false);
    for (const occ of occs) {
      if (occ.status !== 'scheduled') continue;
      const startTime = occ.startTime || DEFAULT_START;
      const eventStartMs = zonedDateTimeToUtcMs(dateStr, startTime, tz);
      const reminders = Array.isArray(occ.item.reminders) ? occ.item.reminders : [];

      for (const offsetMin of reminders) {
        const triggerMs = eventStartMs - Math.max(0, offsetMin) * 60_000;
        const deltaMs = nowMs - triggerMs;
        if (deltaMs >= 0 && deltaMs < 3 * 60_000) {
          const key = `item:${occ.item.id}:${dateStr}:${startTime}:${offsetMin}`;
          if (data.deliveredReminderKeys[key]) continue;

          store.markReminderKeyDelivered(key);

          const whenLabel =
            offsetMin === 0
              ? lang === 'ar'
                ? 'الآن'
                : 'Starting now'
              : offsetMin >= 1440
                ? lang === 'ar'
                  ? `غداً الساعة ${formatTimeDisplay(startTime, 'ar')}`
                  : `Tomorrow at ${formatTimeDisplay(startTime, 'en')}`
                : lang === 'ar'
                  ? `بعد ${offsetMin < 60 ? `${offsetMin} دقيقة` : formatDuration(offsetMin, 'ar').replace('ساعتان', 'ساعتين')} (${formatTimeDisplay(startTime, 'ar')})`
                  : `In ${offsetMin < 60 ? `${offsetMin} min` : formatDuration(offsetMin, 'en')} (${formatTimeDisplay(startTime, 'en')})`;

          const detailParts = [whenLabel];
          if (occ.item.person) detailParts.push(occ.item.person);
          if (occ.item.location) detailParts.push(occ.item.location);

          const notif: NotificationItem = {
            id: `notif-${crypto.randomUUID()}`,
            itemId: occ.item.id,
            kind: 'reminder',
            priority: occ.item.priority,
            category: occ.item.category,
            lang,
            dir,
            topic: buildPushTopic('reminder', occ.item.id),
            ttlSeconds: Math.max(300, Math.min(86_400, (offsetMin + 60) * 60)),
            url: `/?item=${encodeURIComponent(occ.item.id)}`,
            title: occ.item.title,
            body: detailParts.join(' · '),
            scheduledFor: new Date(triggerMs).toISOString(),
            deliveredAt: now.toISOString(),
            deliveryStatus: 'queued',
            idempotencyKey: key,
            read: false,
            createdAt: now.toISOString(),
          };

          store.addNotification(notif);
          await dispatchNotification(notif);
        }
      }
    }
  }

  // 3. Daily morning summary
  if (prefs.morningSummaryEnabled) {
    const morningMins = timeToMinutes(prefs.morningSummaryTime);
    if (zoned.minutes >= morningMins && zoned.minutes < morningMins + 3) {
      const key = `summary:morning:${zoned.date}`;
      if (!data.deliveredReminderKeys[key]) {
        store.markReminderKeyDelivered(key);
        const todayOccs = getOccurrencesForDate(items, zoned.date, false).filter(
          (o) => o.status === 'scheduled'
        );
        const count = todayOccs.length;
        const first = todayOccs.find((o) => o.startTime);
        const title = lang === 'ar' ? 'ملخص يومك في أمتى' : 'Your morning summary';
        const body =
          count === 0
            ? lang === 'ar'
              ? 'لا مواعيد لديك اليوم. استمتع بوقتك!'
              : 'Your schedule is wide open today.'
            : lang === 'ar'
              ? `لديك ${count} عناصر اليوم${first ? `، أولها ${first.item.title} الساعة ${formatTimeDisplay(first.startTime, 'ar')}` : ''}.`
              : `${count} item${count === 1 ? '' : 's'} today${first ? ` · first: ${first.item.title} at ${formatTimeDisplay(first.startTime, 'en')}` : ''}.`;

        const notif: NotificationItem = {
          id: `notif-${crypto.randomUUID()}`,
          kind: 'morning_summary',
          priority: 'low',
          category: 'system',
          lang,
          dir,
          topic: buildPushTopic('morning', null, zoned.date),
          ttlSeconds: 60 * 60 * 12,
          url: '/?view=today',
          title,
          body,
          scheduledFor: now.toISOString(),
          deliveredAt: now.toISOString(),
          deliveryStatus: 'queued',
          idempotencyKey: key,
          read: false,
          createdAt: now.toISOString(),
        };
        store.addNotification(notif);
        await dispatchNotification(notif);
      }
    }
  }

  // 4. Daily evening summary (tomorrow preview)
  if (prefs.eveningSummaryEnabled) {
    const eveningMins = timeToMinutes(prefs.eveningSummaryTime);
    if (zoned.minutes >= eveningMins && zoned.minutes < eveningMins + 3) {
      const key = `summary:evening:${zoned.date}`;
      if (!data.deliveredReminderKeys[key]) {
        store.markReminderKeyDelivered(key);
        const tomorrow = addDays(zoned.date, 1);
        const tomorrowOccs = getOccurrencesForDate(items, tomorrow, false).filter(
          (o) => o.status === 'scheduled'
        );
        const count = tomorrowOccs.length;
        const first = tomorrowOccs.find((o) => o.startTime);
        const title = lang === 'ar' ? 'نظرة على جدول الغد' : 'Tomorrow preview';
        const body =
          count === 0
            ? lang === 'ar'
              ? 'لا توجد مواعيد مجدولة غداً.'
              : 'Tomorrow is wide open.'
            : lang === 'ar'
              ? `لديك ${count} عناصر غداً${first ? `، أولها ${first.item.title} الساعة ${formatTimeDisplay(first.startTime, 'ar')}` : ''}.`
              : `${count} item${count === 1 ? '' : 's'} tomorrow${first ? ` · first: ${first.item.title} at ${formatTimeDisplay(first.startTime, 'en')}` : ''}.`;

        const notif: NotificationItem = {
          id: `notif-${crypto.randomUUID()}`,
          kind: 'evening_summary',
          priority: 'low',
          category: 'system',
          lang,
          dir,
          topic: buildPushTopic('evening', null, zoned.date),
          ttlSeconds: 60 * 60 * 12,
          url: '/?view=calendar',
          title,
          body,
          scheduledFor: now.toISOString(),
          deliveredAt: now.toISOString(),
          deliveryStatus: 'queued',
          idempotencyKey: key,
          read: false,
          createdAt: now.toISOString(),
        };
        store.addNotification(notif);
        await dispatchNotification(notif);
      }
    }
  }
}

export function startReminderScheduler(): void {
  loadOrCreateVapidKeys();
  if (schedulerHandle) return;
  schedulerHandle = setInterval(() => {
    runReminderTick().catch((err) => {
      console.error('[AmtaScheduler] Tick error:', err);
    });
  }, 20_000);
}
