import type * as WebPushTypes from 'web-push';
import type { AppSettings, NotificationDeliveryStatus, NotificationItem } from '../../src/types.ts';
import type { PushSubscriptionRecord } from '../store.ts';
import {
  applyPrivacyRedaction,
  buildPushTopic,
  getNotificationUrgency,
  sanitizeNotificationUrl,
} from './validation.ts';

export interface DeliveryContext {
  settings: AppSettings;
  unreadCount: number;
  subscription?: PushSubscriptionRecord;
}

export interface DeliveryResult {
  channel: 'webPush' | 'inApp' | 'email' | 'whatsapp' | 'telegram' | 'sms';
  status: NotificationDeliveryStatus;
  statusCode?: number;
  latencyMs: number;
  invalidSubscription?: boolean;
  error?: string;
}

export interface NotificationChannelAdapter {
  readonly channel: DeliveryResult['channel'];
  isConfigured(settings: AppSettings): boolean;
  send(notification: NotificationItem, context: DeliveryContext): Promise<DeliveryResult>;
}

export class InAppAdapter implements NotificationChannelAdapter {
  readonly channel = 'inApp' as const;

  isConfigured(): boolean {
    return true;
  }

  async send(): Promise<DeliveryResult> {
    return {
      channel: 'inApp',
      status: 'sent',
      latencyMs: 1,
    };
  }
}

export interface VapidKeys {
  publicKey: string;
  privateKey: string;
  subject: string;
}

export class WebPushAdapter implements NotificationChannelAdapter {
  readonly channel = 'webPush' as const;
  private webpush: typeof WebPushTypes;
  private getVapidKeys: () => VapidKeys;

  constructor(webpush: typeof WebPushTypes, getVapidKeys: () => VapidKeys) {
    this.webpush = webpush;
    this.getVapidKeys = getVapidKeys;
  }

  isConfigured(settings: AppSettings): boolean {
    return Boolean(settings.notifications.enabled && settings.notifications.channels.webPush);
  }

  async send(notification: NotificationItem, context: DeliveryContext): Promise<DeliveryResult> {
    const started = Date.now();
    const sub = context.subscription;
    if (!sub) {
      return {
        channel: 'webPush',
        status: 'skipped',
        latencyMs: 0,
        error: 'No subscription provided',
      };
    }

    const lang = notification.lang || sub.locale || context.settings.language || 'en';
    const dir = notification.dir || (lang === 'ar' ? 'rtl' : 'ltr');
    const url = sanitizeNotificationUrl(
      notification.url || (notification.itemId ? `/?item=${encodeURIComponent(notification.itemId)}` : '/')
    );

    const hideSensitive = Boolean(context.settings.notifications.hideSensitivePreviews);
    const display = applyPrivacyRedaction(notification.title, notification.body, lang, hideSensitive);
    const tag = notification.topic || buildPushTopic(notification.kind, notification.itemId, notification.id);
    const urgency = getNotificationUrgency(notification.priority, notification.kind);
    const ttl = Math.max(60, Math.min(60 * 60 * 24 * 7, notification.ttlSeconds || 60 * 60 * 24));
    const useDeclarative = Boolean(context.settings.notifications.useDeclarativeWebPush);
    const suppressIfActive = Boolean(context.settings.notifications.suppressPushWhenActive);

    const actions = [
      { action: 'open', title: lang === 'ar' ? 'فتح' : 'Open' },
      { action: 'snooze-15', title: lang === 'ar' ? 'تأجيل 15 د' : 'Snooze 15m' },
      ...(notification.itemId
        ? [{ action: 'done', title: lang === 'ar' ? 'تم' : 'Mark Done' }]
        : []),
    ];

    const standardBody = {
      notificationId: notification.id,
      itemId: notification.itemId || null,
      kind: notification.kind,
      priority: notification.priority || 'normal',
      title: display.title,
      body: display.body,
      lang,
      dir,
      tag,
      badgeCount: context.unreadCount,
      url,
      suppressIfActive,
      timestamp: Date.now(),
      actions,
    };

    const payloadObj = useDeclarative
      ? {
          web_push: 8030,
          notification: {
            title: display.title,
            body: display.body,
            lang,
            dir,
            navigate: url,
            icon: '/pwa-192x192.png',
            badge: '/notification-badge-96x96.png',
            tag,
            renotify: true,
            requireInteraction: notification.priority === 'high',
            actions,
            data: {
              notificationId: notification.id,
              itemId: notification.itemId || null,
              url,
              badgeCount: context.unreadCount,
              suppressIfActive,
            },
          },
          ...standardBody,
        }
      : standardBody;

    try {
      const response = await this.webpush.sendNotification(
        {
          endpoint: sub.endpoint,
          keys: sub.keys,
          expirationTime: sub.expirationTime ?? undefined,
        },
        JSON.stringify(payloadObj),
        {
          TTL: ttl,
          urgency,
          topic: tag,
          // Passed each time, because every account has its own keys.
          vapidDetails: this.getVapidKeys(),
        }
      );

      const statusCode = response?.statusCode ?? 201;
      return {
        channel: 'webPush',
        status: statusCode >= 200 && statusCode < 300 ? 'accepted' : 'sent',
        statusCode,
        latencyMs: Date.now() - started,
      };
    } catch (err: unknown) {
      const e = err as { statusCode?: number; message?: string };
      const statusCode = e?.statusCode;
      const invalidSubscription = statusCode === 404 || statusCode === 410;
      return {
        channel: 'webPush',
        status: 'failed',
        statusCode,
        invalidSubscription,
        latencyMs: Date.now() - started,
        error: e?.message || `Push delivery failed (${statusCode || 'unknown'})`,
      };
    }
  }
}

/**
 * Extensible stubs for future messaging/email channels.
 * They report honest "skipped" status until provider credentials are wired server-side.
 */
class UnconfiguredChannelAdapter implements NotificationChannelAdapter {
  readonly channel: DeliveryResult['channel'];
  constructor(channel: DeliveryResult['channel']) {
    this.channel = channel;
  }

  isConfigured(settings: AppSettings): boolean {
    const channels = settings.notifications.channels as Record<string, boolean | undefined>;
    return Boolean(channels[this.channel]);
  }

  async send(): Promise<DeliveryResult> {
    return {
      channel: this.channel,
      status: 'skipped',
      latencyMs: 0,
      error: `${this.channel} provider adapter is registered but not configured`,
    };
  }
}

export function createOptionalChannelAdapters(): NotificationChannelAdapter[] {
  return [
    new UnconfiguredChannelAdapter('email'),
    new UnconfiguredChannelAdapter('whatsapp'),
    new UnconfiguredChannelAdapter('telegram'),
    new UnconfiguredChannelAdapter('sms'),
  ];
}
