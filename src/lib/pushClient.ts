import type { Language, PushDeviceRecord } from '../types';
import { apiFetch, getClientDeviceId } from './api';

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export interface NotificationCapabilities {
  supported: boolean;
  permission: NotificationPermission | 'unsupported';
  isStandalone: boolean;
  isIOS: boolean;
  needsIOSInstallForPush: boolean;
  supportsBadging: boolean;
  supportsBackgroundSync: boolean;
  supportsStoragePersist: boolean;
  supportsWebShare: boolean;
  supportsViewTransitions: boolean;
  supportsServiceWorker: boolean;
}

export function isPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export function getNotificationCapabilities(): NotificationCapabilities {
  if (typeof window === 'undefined') {
    return {
      supported: false,
      permission: 'unsupported',
      isStandalone: false,
      isIOS: false,
      needsIOSInstallForPush: false,
      supportsBadging: false,
      supportsBackgroundSync: false,
      supportsStoragePersist: false,
      supportsWebShare: false,
      supportsViewTransitions: false,
      supportsServiceWorker: false,
    };
  }

  const ua = navigator.userAgent || '';
  const isIOS =
    /iPhone|iPad|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
  const supported = isPushSupported();
  const permission: NotificationPermission | 'unsupported' =
    'Notification' in window ? Notification.permission : 'unsupported';

  return {
    supported,
    permission,
    isStandalone,
    isIOS,
    needsIOSInstallForPush: isIOS && !isStandalone,
    supportsBadging: 'setAppBadge' in navigator,
    supportsBackgroundSync: 'serviceWorker' in navigator && 'SyncManager' in window,
    supportsStoragePersist: Boolean(navigator.storage && 'persist' in navigator.storage),
    supportsWebShare: typeof navigator.share === 'function',
    supportsViewTransitions: typeof (document as Document & { startViewTransition?: unknown }).startViewTransition === 'function',
    supportsServiceWorker: 'serviceWorker' in navigator,
  };
}

export async function getCurrentPushSubscription(): Promise<PushSubscription | null> {
  if (!isPushSupported()) return null;
  try {
    const reg = await navigator.serviceWorker.ready;
    return await reg.pushManager.getSubscription();
  } catch {
    return null;
  }
}

export async function subscribeDeviceToPush(
  vapidPublicKey?: string,
  locale?: Language,
  deviceName?: string
): Promise<{
  ok: boolean;
  reason?: 'unsupported' | 'denied' | 'error';
  message?: string;
  device?: PushDeviceRecord;
}> {
  if (!isPushSupported()) {
    return { ok: false, reason: 'unsupported' };
  }

  try {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      return { ok: false, reason: 'denied' };
    }

    let key = vapidPublicKey;
    if (!key) {
      const res = await apiFetch<{ publicKey: string }>('/api/push/vapid-key');
      key = res.publicKey;
    }

    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(key) as BufferSource,
      });
    }

    const res = await apiFetch<{ ok: boolean; device?: PushDeviceRecord }>('/api/push/subscribe', {
      method: 'POST',
      body: JSON.stringify({
        subscription: sub.toJSON(),
        locale,
        deviceName,
        clientDeviceId: getClientDeviceId(),
      }),
    });

    void registerBackgroundSync();
    return { ok: true, device: res.device };
  } catch (err) {
    return { ok: false, reason: 'error', message: (err as Error)?.message };
  }
}

/**
 * Reconciles an existing browser push subscription with the server silently on launch.
 * Never prompts the user for permission.
 */
export async function reconcilePushSubscription(locale?: Language): Promise<boolean> {
  if (!isPushSupported() || Notification.permission !== 'granted') return false;
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (!sub) return false;
    await apiFetch('/api/push/reconcile', {
      method: 'POST',
      body: JSON.stringify({
        subscription: sub.toJSON(),
        locale,
        clientDeviceId: getClientDeviceId(),
      }),
    });
    return true;
  } catch {
    return false;
  }
}

export async function unsubscribeDeviceFromPush(): Promise<boolean> {
  if (!isPushSupported()) return false;
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (!sub) return true;
    const endpoint = sub.endpoint;
    await sub.unsubscribe();
    await apiFetch('/api/push/unsubscribe', {
      method: 'POST',
      body: JSON.stringify({ endpoint }),
    });
    return true;
  } catch {
    return false;
  }
}

export async function registerBackgroundSync(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return false;
  try {
    const reg = (await navigator.serviceWorker.ready) as ServiceWorkerRegistration & {
      sync?: { register: (tag: string) => Promise<void> };
    };
    if (reg.sync && typeof reg.sync.register === 'function') {
      await reg.sync.register('amta-offline-sync');
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export async function requestPersistentStorage(): Promise<{ supported: boolean; persisted: boolean }> {
  if (typeof navigator === 'undefined' || !navigator.storage || typeof navigator.storage.persist !== 'function') {
    return { supported: false, persisted: false };
  }
  try {
    const persisted = await navigator.storage.persist();
    return { supported: true, persisted };
  } catch {
    return { supported: true, persisted: false };
  }
}

export async function getStorageEstimate(): Promise<{
  supported: boolean;
  usageBytes: number;
  quotaBytes: number;
  persisted: boolean;
}> {
  if (typeof navigator === 'undefined' || !navigator.storage) {
    return { supported: false, usageBytes: 0, quotaBytes: 0, persisted: false };
  }
  try {
    const estimate =
      typeof navigator.storage.estimate === 'function' ? await navigator.storage.estimate() : {};
    const persisted =
      typeof navigator.storage.persisted === 'function' ? await navigator.storage.persisted() : false;
    return {
      supported: true,
      usageBytes: estimate.usage || 0,
      quotaBytes: estimate.quota || 0,
      persisted,
    };
  } catch {
    return { supported: false, usageBytes: 0, quotaBytes: 0, persisted: false };
  }
}

export async function shareTextContent(title: string, text: string): Promise<'shared' | 'copied' | 'failed'> {
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, text });
      return 'shared';
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return 'failed';
    }
  }
  if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return 'copied';
    } catch {}
  }
  return 'failed';
}

/**
 * Takes system notifications off the screen once they are dealt with in the app. On Android this also
 * clears the dot or number on the app icon, which counts the notifications still shown.
 */
export async function closeShownNotifications(isDone: (notificationId: string | null) => boolean): Promise<void> {
  if (!isPushSupported()) return;
  try {
    const reg = await navigator.serviceWorker.ready;
    for (const shown of await reg.getNotifications()) {
      if (isDone(shown.data?.notificationId ?? null)) shown.close();
    }
  } catch {}
}

export function updateAppBadge(count: number): void {
  if (typeof navigator === 'undefined') return;
  const nav = navigator as Navigator & {
    setAppBadge?: (count?: number) => Promise<void>;
    clearAppBadge?: () => Promise<void>;
  };
  if (count > 0 && typeof nav.setAppBadge === 'function') {
    nav.setAppBadge(count).catch(() => {});
  } else if (count <= 0 && typeof nav.clearAppBadge === 'function') {
    nav.clearAppBadge().catch(() => {});
  }
  if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
    navigator.serviceWorker.controller.postMessage({ type: 'AMTA_SET_BADGE', count });
  }
}
