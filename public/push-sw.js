/* Amta (أمتى) — Custom Service Worker Push, Action, Badge, Renewal & Sync Extension */
/* Supports both Declarative Web Push (web_push: 8030) and standard Service Worker push payloads */

function sanitizeSameOriginPath(raw) {
  if (typeof raw !== 'string') return '/';
  const trimmed = raw.trim();
  if (!trimmed) return '/';
  // Support absolute same-origin URLs from Declarative Web Push `navigate` fields
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (self.location && parsed.origin === self.location.origin) {
        const rel = `${parsed.pathname}${parsed.search}${parsed.hash}`;
        return rel.includes('\\') || /[\u0000-\u001f\u007f]/.test(rel) ? '/' : rel.slice(0, 500);
      }
    } catch {}
    return '/';
  }
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return '/';
  if (trimmed.includes('\\') || /[\u0000-\u001f\u007f]/.test(trimmed)) return '/';
  return trimmed.slice(0, 500);
}

function reportSwError(err, source) {
  const message = (err && (err.message || String(err))) || 'Unknown service worker error';
  self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
    for (const client of clients) {
      client.postMessage({
        type: 'AMTA_SW_ERROR',
        message: String(message).slice(0, 300),
        source: source || 'push-sw',
      });
    }
  }).catch(() => {});
}

self.addEventListener('error', (event) => {
  reportSwError(event.error || event.message, 'sw:error');
});

self.addEventListener('unhandledrejection', (event) => {
  reportSwError(event.reason, 'sw:unhandledrejection');
});

function setBadge(count) {
  if (typeof count !== 'number' || !self.navigator || !('setAppBadge' in self.navigator)) return;
  (count > 0 ? self.navigator.setAppBadge(count) : self.navigator.clearAppBadge()).catch(() => {});
}

// The server answers with how many are still unread
async function updateBadgeFrom(response) {
  if (!response.ok) return;
  setBadge((await response.json()).unreadCount);
}

self.addEventListener('push', (event) => {
  let payload = {};
  // For a mutable declarative push the browser passes a ready notification and leaves `data` empty
  const proposed = !event.data && event.notification ? event.notification : null;
  try {
    if (event.data) {
      payload = event.data.json();
    } else if (proposed) {
      const { title, body, dir, lang, tag, data } = proposed;
      // The browser shows the notification itself if we hold it back, so the app must not show a card too
      payload = Object.assign({}, data, {
        suppressIfActive: false,
        notification: { title, body, dir, lang, tag, data },
      });
    }
  } catch (err) {
    const text = event.data ? event.data.text() : '';
    payload = {
      title: 'Amta — أمتى',
      body: text || 'You have an upcoming reminder.',
    };
  }

  // Unwrap Declarative Web Push format if present ({ web_push: 8030, notification: {...} })
  const notif = payload.notification ? payload.notification : payload;
  const title = notif.title || payload.title || 'Amta — أمتى';
  const dir = notif.dir || payload.dir || 'auto';
  const lang = notif.lang || payload.lang || 'en';
  const targetUrl = sanitizeSameOriginPath(
    // `navigate` comes last: it holds the public address, and the app may be installed from another one
    (notif.data && notif.data.url) || payload.url || notif.navigate || '/'
  );
  const suppressIfActive =
    !proposed && Boolean(payload.suppressIfActive || (notif.data && notif.data.suppressIfActive));
  const notificationId =
    payload.notificationId || (notif.data && notif.data.notificationId) || null;
  const itemId = payload.itemId || (notif.data && notif.data.itemId) || null;

  const parsedAppBadge =
    typeof notif.app_badge === 'number'
      ? notif.app_badge
      : typeof notif.app_badge === 'string' && /^\d+$/.test(notif.app_badge)
        ? Number(notif.app_badge)
        : undefined;

  const badgeCount =
    typeof payload.badgeCount === 'number'
      ? payload.badgeCount
      : notif.data && typeof notif.data.badgeCount === 'number'
        ? notif.data.badgeCount
        : parsedAppBadge;

  const vibrate = Array.isArray(notif.vibrate)
    ? notif.vibrate
    : Array.isArray(payload.vibrate)
      ? payload.vibrate
      : payload.priority === 'high' || payload.kind === 'reminder'
        ? [200, 100, 200]
        : [100];

  const options = {
    body: notif.body || payload.body || '',
    icon: '/pwa-192x192.png',
    badge: '/notification-badge-96x96.png',
    dir,
    lang,
    silent: false,
    vibrate,
    tag: notif.tag || payload.tag || ('amta-' + Date.now()),
    renotify: Boolean(notif.renotify !== false),
    requireInteraction: Boolean(notif.requireInteraction || payload.priority === 'high'),
    timestamp: notif.timestamp || payload.timestamp || Date.now(),
    data: Object.assign({}, notif.data || payload.data || {}, {
      url: targetUrl,
      notificationId,
      itemId,
      badgeCount,
    }),
    actions: Array.isArray(notif.actions)
      ? notif.actions
      : Array.isArray(payload.actions)
        ? payload.actions
        : [
            { action: 'open', title: lang === 'ar' ? 'فتح' : 'Open' },
            { action: 'snooze-15', title: lang === 'ar' ? 'تأجيل 15 د' : 'Snooze 15m' },
            ...(itemId ? [{ action: 'done', title: lang === 'ar' ? 'تم' : 'Mark Done' }] : []),
          ],
  };

  const handlePush = async () => {
    const windowClients = await self.clients.matchAll({
      type: 'window',
      includeUncontrolled: true,
    });

    // Notify open app windows immediately for real-time sync
    for (const client of windowClients) {
      client.postMessage({ type: 'AMTA_NOTIFICATION_RECEIVED', payload });
    }

    // Update app icon badge where supported
    setBadge(badgeCount);

    // Prevent duplicate OS banner if user is actively looking at Amta and opted in
    const hasFocusedVisibleClient = windowClients.some(
      (c) => c.visibilityState === 'visible' && c.focused
    );
    if (suppressIfActive && hasFocusedVisibleClient) {
      return;
    }

    await self.registration.showNotification(title, options);
  };

  event.waitUntil(handlePush().catch((err) => reportSwError(err, 'sw:push')));
});

/** Asks a window whether it is the installed app. A sleeping one does not answer. */
function isInstalledApp(client) {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => resolve(false), 400);
    channel.port1.onmessage = (event) => {
      clearTimeout(timer);
      resolve(event.data === true);
    };
    client.postMessage({ type: 'AMTA_IS_INSTALLED_APP' }, [channel.port2]);
  });
}

/** The window to bring forward after a tap, or null to open a new one. */
async function pickWindow(clients) {
  const installed = await Promise.all(clients.map(isInstalledApp));
  const app = clients[installed.indexOf(true)];
  if (app) return app;
  const visible = clients.find((client) => client.visibilityState === 'visible');
  if (visible) return visible;
  // Android opens a new window in the installed app, which beats an old tab in the browser.
  return /Android/i.test(self.navigator.userAgent) ? null : clients[0] || null;
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const action = event.action || 'open';
  const data = event.notification.data || {};
  const targetUrl = sanitizeSameOriginPath(data.url || '/');

  const handleAction = async () => {
    if (action === 'snooze-15' && data.notificationId) {
      try {
        const res = await fetch(
          `/api/notifications/${encodeURIComponent(data.notificationId)}/snooze`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ minutes: 15 }),
          }
        );
        if (res.status === 401) {
          // App is passcode-locked: open app so user can unlock safely
          if (self.clients.openWindow) return self.clients.openWindow('/');
        }
        await updateBadgeFrom(res);
      } catch (err) {
        reportSwError(err, 'sw:snooze');
      }
      return;
    }

    if (action === 'done' && data.itemId) {
      try {
        const res = await fetch(`/api/items/${encodeURIComponent(data.itemId)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'completed' }),
        });
        if (res.status === 401) {
          if (self.clients.openWindow) return self.clients.openWindow('/');
          return;
        }
        if (data.notificationId) {
          await fetch(`/api/notifications/${encodeURIComponent(data.notificationId)}/ack`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ event: 'acknowledged' }),
          }).then(updateBadgeFrom);
        }
      } catch (err) {
        reportSwError(err, 'sw:done');
      }
      return;
    }

    // Best-effort acknowledgement ping for click/open tracking (never leaks secrets)
    const ackPromise = data.notificationId
      ? fetch(`/api/notifications/${encodeURIComponent(data.notificationId)}/ack`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ event: 'opened' }),
        })
          .then(updateBadgeFrom)
          .catch(() => {})
      : Promise.resolve();

    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const client = await pickWindow(clients);
    if (client) {
      await client.focus();
      client.postMessage({
        type: 'AMTA_NOTIFICATION_OPEN',
        itemId: data.itemId || null,
        notificationId: data.notificationId || null,
        url: targetUrl,
      });
      await ackPromise;
      return;
    }
    if (self.clients.openWindow) {
      await Promise.allSettled([self.clients.openWindow(targetUrl), ackPromise]);
      return;
    }
    await ackPromise;
  };

  event.waitUntil(handleAction().catch((err) => reportSwError(err, 'sw:notificationclick')));
});

// Automatic push subscription renewal when a browser rotates endpoint/keys
self.addEventListener('pushsubscriptionchange', (event) => {
  const renew = async () => {
    try {
      let options =
        event.oldSubscription && event.oldSubscription.options
          ? event.oldSubscription.options
          : null;
      if (!options || !options.applicationServerKey) {
        const keyRes = await fetch('/api/push/vapid-key', { credentials: 'same-origin' });
        if (!keyRes.ok) throw new Error('Could not fetch VAPID key for push renewal');
        const { publicKey } = await keyRes.json();
        const padding = '='.repeat((4 - (publicKey.length % 4)) % 4);
        const base64 = (publicKey + padding).replace(/-/g, '+').replace(/_/g, '/');
        const raw = atob(base64);
        const keyBytes = new Uint8Array(raw.length);
        for (let i = 0; i < raw.length; i++) keyBytes[i] = raw.charCodeAt(i);
        options = { userVisibleOnly: true, applicationServerKey: keyBytes };
      }
      const newSub = await self.registration.pushManager.subscribe(options);
      await fetch('/api/push/reconcile', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subscription: newSub.toJSON() }),
      });
    } catch (err) {
      reportSwError(err, 'sw:pushsubscriptionchange');
      const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of clients) {
        client.postMessage({ type: 'AMTA_PUSH_RESUBSCRIBE_NEEDED' });
      }
    }
  };
  event.waitUntil(renew());
});

self.addEventListener('sync', (event) => {
  if (event.tag === 'amta-offline-sync') {
    event.waitUntil(
      self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
        for (const client of clients) {
          client.postMessage({ type: 'AMTA_TRIGGER_SYNC' });
        }
      })
    );
  }
});

self.addEventListener('message', (event) => {
  if (!event.data) return;
  if (event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
  if (event.data.type === 'AMTA_SET_BADGE') {
    setBadge(Number(event.data.count || 0));
  }
});
