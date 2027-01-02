import type * as WebPushTypes from 'web-push';
import type { AppSettings, NotificationDeliveryStatus, NotificationItem } from '../../src/types.ts';
import type { PushSubscriptionRecord } from '../store.ts';
import {
  applyPrivacyRedaction,
  buildPushTopic,
  getNotificationUrgency,
  resolveAbsoluteNotificationUrl,
  sanitizeNotificationUrl,
} from './validation.ts';

/** Apple cancels a subscription after a few pushes that show no banner, so never hold one back there. */
function isApplePushEndpoint(endpoint: string): boolean {
  try {
    return /(^|\.)push\.apple\.com$/i.test(new URL(endpoint).hostname);
  } catch {
    return false;
  }
}

/** Keep encrypted Web Push payloads safely below the 4096-byte RFC 8291 limit (FCM/APNs). */
const MAX_PUSH_PAYLOAD_BYTES = 3800;

function trimToUtf8Bytes(text: string, maxBytes: number): string {
  if (maxBytes <= 0) return '';
  if (Buffer.byteLength(text, 'utf8') <= maxBytes) return text;
  const chars = Array.from(text);
  let out = '';
  for (const ch of chars) {
    if (Buffer.byteLength(out + ch + '…', 'utf8') > maxBytes) break;
    out += ch;
  }
  return `${out}…`;
}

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
    const publicOrigin =
      process.env.APP_URL?.trim() ||
      process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim() ||
      '';
    const navigateUrl = resolveAbsoluteNotificationUrl(url, publicOrigin);
    const iconUrl = resolveAbsoluteNotificationUrl('/pwa-192x192.png', publicOrigin);

    const hideSensitive = Boolean(context.settings.notifications.hideSensitivePreviews);
    const display = applyPrivacyRedaction(notification.title, notification.body, lang, hideSensitive);
    const tag = notification.topic || buildPushTopic(notification.kind, notification.itemId, notification.id);
    const urgency = getNotificationUrgency(notification.priority, notification.kind);
    const ttl = Math.max(60, Math.min(60 * 60 * 24 * 7, notification.ttlSeconds || 60 * 60 * 24));
    // Safari rejects a declarative message with relative URLs, so without a public address send a plain one.
    const useDeclarative =
      Boolean(context.settings.notifications.useDeclarativeWebPush) && /^https?:/.test(navigateUrl);
    const suppressIfActive =
      Boolean(context.settings.notifications.suppressPushWhenActive) && !isApplePushEndpoint(sub.endpoint);
    const vibrate =
      urgency === 'high' ? [200, 100, 200] : urgency === 'normal' ? [120, 60, 120] : [80];
    const badgeCount = Math.max(0, Math.floor(context.unreadCount || 0));

    const actions = [
      { action: 'open', title: lang === 'ar' ? 'فتح' : 'Open' },
      { action: 'snooze-15', title: lang === 'ar' ? 'تأجيل 15 د' : 'Snooze 15m' },
      ...(notification.itemId
        ? [{ action: 'done', title: lang === 'ar' ? 'تم' : 'Mark Done' }]
        : []),
    ];

    const buildPayloadString = (bodyText: string): string => {
      const standardBody = {
        notificationId: notification.id,
        itemId: notification.itemId || null,
        kind: notification.kind,
        priority: notification.priority || 'normal',
        title: display.title,
        body: bodyText,
        lang,
        dir,
        tag,
        badgeCount,
        url,
        suppressIfActive,
        vibrate,
        timestamp: Date.now(),
        actions,
      };

      const payloadObj = useDeclarative
        ? {
            web_push: 8030,
            // push-sw.js shows its own version with buttons. If it fails, the browser shows this one.
            mutable: true,
            // WebKit's blog puts app_badge inside `notification`, its current source reads it here.
            app_badge: String(badgeCount),
            notification: {
              title: display.title,
              body: bodyText,
              lang,
              dir,
              navigate: navigateUrl,
              silent: false,
              app_badge: String(badgeCount),
              icon: iconUrl,
              tag,
              renotify: true,
              requireInteraction: notification.priority === 'high',
              vibrate,
              // No `actions` here: the spec requires a link on each, and Snooze and Done have none.
              // push-sw.js may receive only this notification, so `data` holds everything it needs.
              data: {
                notificationId: notification.id,
                itemId: notification.itemId || null,
                url,
                badgeCount,
                suppressIfActive,
                kind: notification.kind,
                priority: notification.priority || 'normal',
              },
            },
            ...standardBody,
          }
        : standardBody;

      return JSON.stringify(payloadObj);
    };

    let serializedPayload = buildPayloadString(display.body);
    if (Buffer.byteLength(serializedPayload, 'utf8') > MAX_PUSH_PAYLOAD_BYTES) {
      const overflow = Buffer.byteLength(serializedPayload, 'utf8') - MAX_PUSH_PAYLOAD_BYTES;
      // A declarative message carries the body twice, so each byte cut saves two.
      const cut = Math.ceil(overflow / (useDeclarative ? 2 : 1));
      const bodyBytes = Math.max(40, Buffer.byteLength(display.body, 'utf8') - cut);
      serializedPayload = buildPayloadString(trimToUtf8Bytes(display.body, bodyBytes));
    }

    try {
      const response = await this.webpush.sendNotification(
        {
          endpoint: sub.endpoint,
          keys: sub.keys,
          expirationTime: sub.expirationTime ?? undefined,
        },
        serializedPayload,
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
