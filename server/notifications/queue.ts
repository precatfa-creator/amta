import crypto from 'crypto';
import type { NotificationItem, NotificationJob, NotificationMetrics } from '../../src/types.ts';
import { CURRENT_VERSION } from '../../src/lib/releases.ts';
import { store } from '../store.ts';
import type { WebPushAdapter } from './adapters.ts';
import { computeBackoffMs } from './validation.ts';

export const APP_VERSION = process.env.APP_VERSION?.trim() || CURRENT_VERSION;
const MAX_ATTEMPTS = 4;

export function enqueuePushJobsForNotification(notification: NotificationItem): NotificationJob[] {
  const data = store.getAll();
  const activeSubs = data.pushSubscriptions.filter((s) => s.active);
  if (activeSubs.length === 0) return [];

  const nowIso = new Date().toISOString();
  const created: NotificationJob[] = [];

  for (const sub of activeSubs) {
    const idempotencyKey = `${notification.idempotencyKey || notification.id}:${sub.id}`;
    const alreadyQueued = data.notificationQueue.some((j) => j.idempotencyKey === idempotencyKey);
    if (alreadyQueued) continue;

    const job: NotificationJob = {
      id: `job-${crypto.randomUUID().slice(0, 10)}`,
      notificationId: notification.id,
      idempotencyKey,
      channel: 'webPush',
      subscriptionId: sub.id,
      attempts: 0,
      maxAttempts: MAX_ATTEMPTS,
      nextAttemptAt: nowIso,
      createdAt: nowIso,
      status: 'pending',
    };
    data.notificationQueue.push(job);
    created.push(job);
  }

  if (created.length > 0) {
    // Cap pending queue size defensively
    if (data.notificationQueue.length > 500) {
      data.notificationQueue = data.notificationQueue.slice(-500);
    }
    store.save();
  }
  return created;
}

export async function processDueQueueJobs(
  webPushAdapter: WebPushAdapter
): Promise<{ sent: number; accepted: number; failed: number; retried: number; invalidRemoved: number }> {
  const data = store.getAll();
  const nowMs = Date.now();
  const summary = { sent: 0, accepted: 0, failed: 0, retried: 0, invalidRemoved: 0 };

  if (!webPushAdapter.isConfigured(data.settings)) {
    return summary;
  }

  const due = data.notificationQueue.filter(
    (j) => j.status === 'pending' && Date.parse(j.nextAttemptAt) <= nowMs
  );
  if (due.length === 0) return summary;

  // Record these as taken before sending, so two servers never send the same one.
  for (const job of due) job.status = 'processing';
  store.save();
  if (!(await store.flush())) return summary;

  const unreadCount = data.notifications.filter((n) => !n.read && !n.dismissed).length;
  const staleEndpoints: string[] = [];

  for (const job of due) {
    const notif = data.notifications.find((n) => n.id === job.notificationId);
    const sub = data.pushSubscriptions.find((s) => s.id === job.subscriptionId && s.active);

    if (!notif || !sub) {
      job.status = 'done';
      continue;
    }

    job.attempts += 1;
    data.metrics.totalAttempts += 1;

    const result = await webPushAdapter.send(notif, {
      settings: data.settings,
      unreadCount,
      subscription: sub,
    });

    data.metrics.latencySumMs += result.latencyMs;
    data.metrics.latencyCount += 1;

    store.addDeliveryLog({
      id: `log-${crypto.randomUUID().slice(0, 8)}`,
      notificationId: notif.id,
      channel: 'webPush',
      targetId: sub.id,
      attempt: job.attempts,
      status: result.status,
      statusCode: result.statusCode,
      latencyMs: result.latencyMs,
      error: result.error,
      timestamp: new Date().toISOString(),
    });

    if (result.status === 'accepted' || result.status === 'sent') {
      job.status = 'done';
      sub.lastSuccessAt = new Date().toISOString();
      sub.failureCount = 0;
      sub.lastError = null;
      notif.deliveryStatus = result.status;
      if (result.status === 'accepted') {
        data.metrics.accepted += 1;
        summary.accepted += 1;
      } else {
        data.metrics.sent += 1;
        summary.sent += 1;
      }
      continue;
    }

    // Failure handling
    data.metrics.failed += 1;
    summary.failed += 1;
    sub.lastFailureAt = new Date().toISOString();
    sub.failureCount += 1;
    sub.lastError = result.error || 'Delivery error';
    job.lastError = result.error;

    if (result.invalidSubscription) {
      job.status = 'done';
      staleEndpoints.push(sub.endpoint);
      continue;
    }

    if (job.attempts < job.maxAttempts) {
      const delayMs = computeBackoffMs(job.attempts);
      job.nextAttemptAt = new Date(Date.now() + delayMs).toISOString();
      job.status = 'pending';
      data.metrics.retries += 1;
      summary.retried += 1;
    } else {
      job.status = 'dead';
      notif.deliveryStatus = notif.deliveryStatus === 'accepted' ? 'accepted' : 'failed';
      data.deadLetterQueue.unshift({ ...job });
      if (data.deadLetterQueue.length > 100) {
        data.deadLetterQueue = data.deadLetterQueue.slice(0, 100);
      }
    }
  }

  // Remove completed and dead jobs from active queue
  data.notificationQueue = data.notificationQueue.filter((j) => j.status === 'pending');

  for (const endpoint of staleEndpoints) {
    if (store.removePushSubscription(endpoint, true)) {
      summary.invalidRemoved += 1;
    }
  }

  store.save();
  return summary;
}

export function getNotificationMetrics(): NotificationMetrics {
  const data = store.getAll();
  const m = data.metrics;
  const avgLatencyMs = m.latencyCount > 0 ? Math.round(m.latencySumMs / m.latencyCount) : 0;
  return {
    queueSize: data.notificationQueue.filter((j) => j.status === 'pending').length,
    deadLetterCount: data.deadLetterQueue.length,
    activeDevices: data.pushSubscriptions.filter((s) => s.active).length,
    totalAttempts: m.totalAttempts,
    sent: m.sent,
    accepted: m.accepted,
    failed: m.failed,
    invalidSubscriptionsRemoved: m.invalidSubscriptionsRemoved,
    retries: m.retries,
    opened: m.opened,
    acknowledged: m.acknowledged,
    swErrorsCount: data.swErrors.length,
    avgLatencyMs,
    recentSwErrors: data.swErrors.slice(0, 10),
    appVersion: APP_VERSION,
    lastTickAt: m.lastTickAt || null,
  };
}
