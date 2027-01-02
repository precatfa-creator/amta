import express from 'express';
import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';
import type { AppSettings, Profile, ScheduleItem, SyncOperation } from '../src/types.ts';
import { generateIcsCalendar } from '../src/lib/ics.ts';
import { toggleDone } from '../src/lib/schedule.ts';
import { getZonedNow } from '../src/lib/timezone.ts';
import { HOSTED } from './database.ts';
import { gzipJson } from './gzipJson.ts';
import { SECURITY_HEADERS } from './securityHeaders.ts';
import { createSessionToken, readSessionToken } from './sessions.ts';
import { store, toSafeDeviceRecord } from './store.ts';
import {
  broadcastBadge,
  getUnreadCount,
  getVapidPublicKey,
  isVapidConfiguredFromEnv,
  sendTestPush,
} from './push.ts';
import { addSSEClient, broadcastSSE, getSSEClientCount } from './notifications/events.ts';
import { APP_VERSION, getNotificationMetrics } from './notifications/queue.ts';
import { isValidPushKey, parseDeviceInfo, validatePushEndpoint } from './notifications/validation.ts';
import { runAssistantChat, smartParseWithAi } from './gemini.ts';


// Lightweight in-memory per-IP sliding-window rate limiter
const rateBuckets = new Map<string, number[]>();
function createRateLimiter(maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${req.baseUrl}${req.path}:${ip}`;
    const now = Date.now();
    const cutoff = now - windowMs;
    const timestamps = (rateBuckets.get(key) || []).filter((t) => t > cutoff);
    if (timestamps.length >= maxRequests) {
      res.status(429).json({ error: 'Too many requests. Please slow down and try again.' });
      return;
    }
    timestamps.push(now);
    rateBuckets.set(key, timestamps);
    if (rateBuckets.size > 5000) {
      // Defensive prune
      for (const [k, vals] of rateBuckets.entries()) {
        if (vals.every((v) => v <= cutoff)) rateBuckets.delete(k);
      }
    }
    next();
  };
}

/** Changes with the passcode, so a new passcode ends every session. */
function getSessionSecret(): string {
  const { passcodeHash, sessionSecret } = store.getAll().auth;
  return [sessionSecret, process.env.AMTA_PASSCODE?.trim() || passcodeHash].join(':');
}

function hasValidSession(req: Request): boolean {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  return readSessionToken(token, getSessionSecret()) !== null;
}

const LOGIN_TRIES = 10;
const LOGIN_WINDOW_MS = 15 * 60_000;

function hasTooManyFailedLogins(ip: string): boolean {
  const since = Date.now() - LOGIN_WINDOW_MS;
  return (
    store
      .getAll()
      .auditLogs.filter(
        (l) => l.action === 'auth.login_failed' && l.detail === ip && Date.parse(l.timestamp) > since
      ).length >= LOGIN_TRIES
  );
}

function hashPasscode(passcode: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(passcode, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

function verifyPasscodeHash(passcode: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hexHash] = parts;
  const candidate = crypto.scryptSync(passcode, salt, 64);
  const expected = Buffer.from(hexHash, 'hex');
  if (candidate.length !== expected.length) return false;
  return crypto.timingSafeEqual(candidate, expected);
}

function isPasscodeProtectionActive(): { active: boolean; managedByEnv: boolean } {
  // The account was already checked in hosted.ts.
  if (HOSTED) return { active: false, managedByEnv: true };
  const envPass = process.env.AMTA_PASSCODE?.trim();
  if (envPass) return { active: true, managedByEnv: true };
  if (store.getAll().auth.passcodeHash) return { active: true, managedByEnv: false };
  return { active: false, managedByEnv: false };
}

function verifyPasscode(passcode: string): boolean {
  const envPass = process.env.AMTA_PASSCODE?.trim();
  if (envPass) {
    const a = Buffer.from(passcode);
    const b = Buffer.from(envPass);
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }
  const hash = store.getAll().auth.passcodeHash;
  if (!hash) return true;
  return verifyPasscodeHash(passcode, hash);
}

function requireAuthIfEnabled(req: Request, res: Response, next: NextFunction): void {
  const { active } = isPasscodeProtectionActive();
  if (!active) {
    next();
    return;
  }
  if (hasValidSession(req)) {
    next();
    return;
  }
  res.status(401).json({ error: 'Authentication required', locked: true });
}

function sanitizeTaxonomy(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim().slice(0, 48);
  return trimmed || fallback;
}

function sanitizeItem(raw: Partial<ScheduleItem>, existingId?: string): ScheduleItem {
  const now = new Date().toISOString();
  const allowedStatus = new Set(['scheduled', 'paused', 'completed', 'cancelled']);
  const allowedFreq = new Set(['none', 'daily', 'weekly', 'monthly']);

  const title = typeof raw.title === 'string' ? raw.title.trim().slice(0, 240) : '';
  if (!title) {
    throw new Error('Title is required');
  }

  const date =
    typeof raw.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.date) ? raw.date : null;
  const startTime =
    typeof raw.startTime === 'string' && /^\d{2}:\d{2}$/.test(raw.startTime)
      ? raw.startTime
      : null;

  const status = raw.status && allowedStatus.has(raw.status) ? raw.status : 'scheduled';
  const freq =
    raw.recurrence?.frequency && allowedFreq.has(raw.recurrence.frequency)
      ? raw.recurrence.frequency
      : 'none';

  return {
    id: existingId || (typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : crypto.randomUUID()),
    title,
    type: sanitizeTaxonomy(raw.type, 'task'),
    category: sanitizeTaxonomy(raw.category, 'work'),
    priority: sanitizeTaxonomy(raw.priority, 'normal'),
    status,
    date,
    startTime: raw.allDay ? null : startTime,
    durationMinutes:
      typeof raw.durationMinutes === 'number' && Number.isFinite(raw.durationMinutes)
        ? Math.max(0, Math.min(720, Math.round(raw.durationMinutes)))
        : startTime
          ? 60
          : 0,
    allDay: Boolean(raw.allDay),
    person: typeof raw.person === 'string' ? raw.person.trim().slice(0, 120) || undefined : undefined,
    organization:
      typeof raw.organization === 'string'
        ? raw.organization.trim().slice(0, 120) || undefined
        : undefined,
    location:
      typeof raw.location === 'string' ? raw.location.trim().slice(0, 200) || undefined : undefined,
    notes: typeof raw.notes === 'string' ? raw.notes.trim().slice(0, 2000) || undefined : undefined,
    reminders: Array.isArray(raw.reminders)
      ? Array.from(
          new Set(
            raw.reminders
              .map((n) => Math.max(0, Math.min(10080, Math.round(Number(n)))))
              .filter((n) => Number.isFinite(n))
          )
        ).sort((a, b) => b - a)
      : [],
    recurrence: {
      frequency: freq,
      interval:
        typeof raw.recurrence?.interval === 'number' && raw.recurrence.interval >= 1
          ? Math.min(30, Math.round(raw.recurrence.interval))
          : 1,
      until:
        typeof raw.recurrence?.until === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.recurrence.until)
          ? raw.recurrence.until
          : null,
    },
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : now,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : now,
    completedAt: status === 'completed' ? raw.completedAt || now : null,
    resumeDate:
      status === 'paused' && typeof raw.resumeDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.resumeDate)
        ? raw.resumeDate
        : null,
    completedDates: Array.isArray(raw.completedDates)
      ? Array.from(new Set(raw.completedDates.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))))
          .sort()
          .slice(-400)
      : [],
    deleted: Boolean(raw.deleted),
    deletedAt: raw.deleted ? raw.deletedAt || now : null,
  };
}

const MAX_PHOTO_LENGTH = 150_000;

/** Null when the photo cannot be accepted. The email is left out: it belongs to the login. */
function sanitizeProfile(raw: Partial<Record<keyof Profile, unknown>> | undefined): Partial<Profile> | null {
  const changes: Partial<Profile> = {};
  if (typeof raw?.name === 'string') changes.name = raw.name.trim().slice(0, 80);
  if (typeof raw?.phone === 'string') changes.phone = raw.phone.trim().slice(0, 30);
  if (typeof raw?.about === 'string') changes.about = raw.about.trim().slice(0, 300);
  if (raw?.photo === null) changes.photo = null;
  else if (raw?.photo !== undefined) {
    const isImage =
      typeof raw.photo === 'string' &&
      raw.photo.length <= MAX_PHOTO_LENGTH &&
      /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(raw.photo);
    if (!isImage) return null;
    changes.photo = raw.photo as string;
  }
  return changes;
}

export function createApp(): express.Express {
  const app = express();
  app.set('trust proxy', 1);

  // X-Frame-Options/frame-ancestors are omitted to allow embedding if needed
  app.use((_req, res, next) => {
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(name, value);
    next();
  });

  const parseJson = express.json({ limit: '2mb' });
  const parseBackup = express.json({ limit: '50mb' });
  app.use((req, res, next) => {
    // Backups can be much larger. They are read later, once the passcode has been checked.
    if (req.path === '/api/import/json') next();
    else parseJson(req, res, next);
  });

  const authRateLimit = createRateLimiter(12, 60_000);
  const pushRateLimit = createRateLimiter(30, 60_000);
  const testPushRateLimit = createRateLimiter(10, 60_000);
  const aiRateLimit = createRateLimiter(25, 60_000);

  // Public health check
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      version: APP_VERSION,
      time: new Date().toISOString(),
      timezone: store.getAll().settings.timezone,
    });
  });

  // Auth status & optional passcode lock endpoints
  app.get('/api/auth/status', (req, res) => {
    const { active, managedByEnv } = isPasscodeProtectionActive();
    const authenticated = !active || hasValidSession(req);
    res.json({ protected: active, managedByEnv, authenticated });
  });

  app.post('/api/auth/login', authRateLimit, (req, res) => {
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
    const ip = req.ip || 'unknown';
    if (hasTooManyFailedLogins(ip)) {
      res.status(429).json({ error: 'Too many wrong passcodes. Try again in 15 minutes.' });
      return;
    }
    if (!passcode || !verifyPasscode(passcode)) {
      store.addAuditLog('auth.login_failed', ip);
      res.status(401).json({ error: 'Invalid passcode' });
      return;
    }
    const token = createSessionToken('owner', getSessionSecret());
    store.addAuditLog('auth.login_success');
    res.json({ token });
  });

  app.post('/api/auth/logout', (req, res) => {
    // Optional: deactivate this device's push subscription when logging out
    const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint.trim() : '';
    if (endpoint && validatePushEndpoint(endpoint).valid) {
      store.deactivatePushSubscription(endpoint);
      broadcastSSE({
        type: 'devices:updated',
        payload: { count: store.getAll().pushSubscriptions.filter((s) => s.active).length },
        timestamp: new Date().toISOString(),
      });
    }
    store.addAuditLog('auth.logout');
    res.json({ ok: true });
  });

  app.post('/api/auth/setup', authRateLimit, (req, res) => {
    const { active, managedByEnv } = isPasscodeProtectionActive();
    if (managedByEnv) {
      res.status(409).json({ error: 'Passcode is managed via AMTA_PASSCODE environment variable' });
      return;
    }
    if (active) {
      if (!hasValidSession(req)) {
        res.status(401).json({ error: 'Unlock required before changing passcode' });
        return;
      }
    }
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    if (passcode === '') {
      store.setPasscodeHash(null);
      store.addAuditLog('auth.passcode_disabled');
      res.json({ protected: false });
      return;
    }
    if (passcode.length < 6) {
      res.status(400).json({ error: 'Passcode must be at least 6 characters' });
      return;
    }
    store.setPasscodeHash(hashPasscode(passcode));
    const token = createSessionToken('owner', getSessionSecret());
    store.addAuditLog('auth.passcode_enabled');
    res.json({ protected: true, token });
  });

  // Protected API router
  const api = express.Router();
  api.use(requireAuthIfEnabled);
  api.use(gzipJson);

  api.get('/bootstrap', (req, res) => {
    const data = store.getAll();
    const aiConfigured = Boolean(process.env.GEMINI_API_KEY?.trim());
    const clientDeviceId =
      typeof req.headers['x-amta-device-id'] === 'string'
        ? req.headers['x-amta-device-id'].trim().slice(0, 64)
        : undefined;
    res.json({
      items: store.getItems(false),
      profile: data.profile,
      settings: data.settings,
      notifications: data.notifications.filter((n) => !n.dismissed).slice(0, 60),
      unreadCount: getUnreadCount(),
      vapidPublicKey: getVapidPublicKey(),
      pushSubscriptionCount: data.pushSubscriptions.filter((s) => s.active).length,
      devices: store.getSafeDevices(clientDeviceId),
      aiConfigured,
      appVersion: APP_VERSION,
      serverTime: new Date().toISOString(),
      dataVersion: data.updatedAt,
    });
  });

  /** A small answer that open apps ask for often, to notice changes made on another device. */
  api.get('/changes', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ dataVersion: store.getAll().updatedAt });
  });

  // Real-time Server-Sent Events stream for instant Notification Center & badge sync
  api.get('/events', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const clientId = crypto.randomUUID();
    const cleanup = addSSEClient(clientId, res);

    res.write(
      `event: badge:update\ndata: ${JSON.stringify({
        type: 'badge:update',
        payload: { unreadCount: getUnreadCount() },
        timestamp: new Date().toISOString(),
      })}\n\n`
    );

    req.on('close', () => {
      cleanup();
    });
  });

  api.get('/items', (_req, res) => {
    res.json({ items: store.getItems(false) });
  });

  api.post('/items', (req, res) => {
    try {
      const item = sanitizeItem(req.body || {});
      item.updatedAt = new Date().toISOString();
      store.upsertItem(item);
      res.status(201).json({ item });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  api.patch('/items/:id', (req, res) => {
    const id = req.params.id;
    const existing = store.findItem(id);
    if (!existing || existing.deleted) {
      res.status(404).json({ error: 'Item not found' });
      return;
    }
    try {
      let changes = req.body || {};
      // The notification's Done button sends only the status. On a repeating item that means one date.
      if (
        changes.status === 'completed' &&
        Object.keys(changes).length === 1 &&
        existing.status === 'scheduled' &&
        existing.recurrence.frequency !== 'none'
      ) {
        const today = getZonedNow(store.getAll().settings.timezone).date;
        changes = toggleDone(existing, today, new Date().toISOString());
      }
      const merged = sanitizeItem(
        {
          ...existing,
          ...changes,
          id: existing.id,
          createdAt: existing.createdAt,
          updatedAt: new Date().toISOString(),
        },
        existing.id
      );
      store.upsertItem(merged);
      res.json({ item: merged });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  api.delete('/items/:id', (req, res) => {
    const ok = store.deleteItem(req.params.id);
    if (!ok) {
      res.status(404).json({ error: 'Item not found' });
      return;
    }
    res.json({ ok: true });
  });

  // Trash: deleted items stay restorable for a few days
  api.get('/trash', (_req, res) => {
    res.json({ items: store.getTrash() });
  });

  api.delete('/trash', (_req, res) => {
    store.purgeItems(store.getTrash().map((i) => i.id));
    res.json({ ok: true });
  });

  api.delete('/trash/:id', (req, res) => {
    store.purgeItems([req.params.id]);
    res.json({ ok: true });
  });

  // Batch offline sync endpoint with Last-Write-Wins timestamp resolution
  api.post('/sync', (req, res) => {
    const ops = Array.isArray(req.body?.operations) ? (req.body.operations as SyncOperation[]) : [];
    const processedOpIds: string[] = [];

    store.batch(() => {
      for (const op of ops) {
        try {
          if (op.entity === 'item' && !store.isPurged(op.entityId)) {
            if (op.action === 'delete') {
              store.deleteItem(op.entityId);
            } else {
              const payload = op.payload as Partial<ScheduleItem>;
              const existing = store.findItem(op.entityId);
              if (!existing || (payload.updatedAt && payload.updatedAt >= existing.updatedAt)) {
                const sanitized = sanitizeItem({ ...existing, ...payload }, op.entityId);
                store.upsertItem(sanitized);
              }
            }
          } else if (op.entity === 'settings') {
            const payload = op.payload as Partial<AppSettings>;
            store.updateSettings(payload);
          }
          processedOpIds.push(op.opId);
        } catch {
          // Keep invalid op marked processed to prevent infinite retry loop
          processedOpIds.push(op.opId);
        }
      }
    });

    res.json({
      processedOpIds,
      items: store.getItems(false),
      settings: store.getAll().settings,
      notifications: store.getAll().notifications.filter((n) => !n.dismissed),
      serverTime: new Date().toISOString(),
    });
  });

  api.get('/settings', (_req, res) => {
    res.json({ settings: store.getAll().settings });
  });

  api.put('/settings', (req, res) => {
    const updated = store.updateSettings((req.body || {}) as Partial<AppSettings>);
    res.json({ settings: updated });
  });

  // Notifications & Web Push routes
  api.get('/notifications', (req, res) => {
    const allActive = store.getAll().notifications.filter((n) => !n.dismissed);
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const kind = typeof req.query.kind === 'string' ? req.query.kind.trim() : '';
    const unreadOnly = req.query.unread === 'true' || req.query.unread === '1';
    const limit = Math.max(1, Math.min(200, Number(req.query.limit || 40)));
    const offset = Math.max(0, Number(req.query.offset || 0));

    let filtered = allActive;
    if (unreadOnly) filtered = filtered.filter((n) => !n.read);
    if (kind && kind !== 'all') {
      if (kind === 'summary') {
        filtered = filtered.filter(
          (n) => n.kind === 'morning_summary' || n.kind === 'evening_summary'
        );
      } else {
        filtered = filtered.filter((n) => n.kind === kind);
      }
    }
    if (q) {
      filtered = filtered.filter(
        (n) => n.title.toLowerCase().includes(q) || n.body.toLowerCase().includes(q)
      );
    }

    res.json({
      notifications: filtered.slice(offset, offset + limit),
      total: filtered.length,
      unreadCount: allActive.filter((n) => !n.read).length,
      pushSubscriptionCount: store.getAll().pushSubscriptions.filter((s) => s.active).length,
    });
  });

  api.get('/notifications/metrics', (_req, res) => {
    res.json({
      metrics: getNotificationMetrics(),
      sseClients: getSSEClientCount(),
      recentLogs: store.getAll().deliveryLogs.slice(0, 25),
      auditLogs: store.getAll().auditLogs.slice(0, 15),
    });
  });

  api.get('/pwa/status', (_req, res) => {
    res.json({
      appVersion: APP_VERSION,
      vapidFromEnv: isVapidConfiguredFromEnv(),
      activeDevices: store.getAll().pushSubscriptions.filter((s) => s.active).length,
      unreadCount: getUnreadCount(),
      queueSize: store.getAll().notificationQueue.length,
      sseClients: getSSEClientCount(),
      serverTime: new Date().toISOString(),
    });
  });

  api.post('/telemetry/sw-error', pushRateLimit, (req, res) => {
    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    const source = typeof req.body?.source === 'string' ? req.body.source.trim() : 'service-worker';
    if (!message) {
      res.status(400).json({ error: 'Missing error message' });
      return;
    }
    store.addSwError({
      message,
      source,
      timestamp: new Date().toISOString(),
    });
    res.status(201).json({ ok: true });
  });

  api.post('/notifications/:id/read', (req, res) => {
    const notif = store.getAll().notifications.find((n) => n.id === req.params.id);
    if (!notif) {
      res.status(404).json({ error: 'Notification not found' });
      return;
    }
    notif.read = true;
    store.save();
    broadcastSSE({
      type: 'notification:updated',
      payload: { notification: notif, unreadCount: getUnreadCount() },
      timestamp: new Date().toISOString(),
    });
    res.json({ notification: notif, unreadCount: getUnreadCount() });
  });

  api.post('/notifications/:id/ack', (req, res) => {
    const notif = store.getAll().notifications.find((n) => n.id === req.params.id);
    if (!notif) {
      res.status(404).json({ error: 'Notification not found' });
      return;
    }
    const kind = req.body?.event === 'acknowledged' ? 'acknowledged' : 'opened';
    const nowIso = new Date().toISOString();
    const metrics = store.getAll().metrics;
    if (kind === 'opened' && !notif.openedAt) {
      notif.openedAt = nowIso;
      notif.read = true;
      notif.deliveryStatus = 'opened';
      metrics.opened += 1;
    } else if (kind === 'acknowledged' && !notif.acknowledgedAt) {
      notif.acknowledgedAt = nowIso;
      notif.read = true;
      notif.deliveryStatus = 'acknowledged';
      metrics.acknowledged += 1;
    }
    store.save();
    broadcastSSE({
      type: 'notification:updated',
      payload: { notification: notif, unreadCount: getUnreadCount() },
      timestamp: nowIso,
    });
    res.json({ notification: notif, unreadCount: getUnreadCount() });
  });

  api.post('/notifications/:id/dismiss', (req, res) => {
    const notif = store.getAll().notifications.find((n) => n.id === req.params.id);
    if (!notif) {
      res.status(404).json({ error: 'Notification not found' });
      return;
    }
    notif.dismissed = true;
    notif.read = true;
    store.save();
    broadcastBadge();
    res.json({ ok: true, unreadCount: getUnreadCount() });
  });

  api.post('/notifications/:id/snooze', (req, res) => {
    const notif = store.getAll().notifications.find((n) => n.id === req.params.id);
    if (!notif) {
      res.status(404).json({ error: 'Notification not found' });
      return;
    }
    const mins = Math.max(5, Math.min(240, Number(req.body?.minutes || 15)));
    notif.snoozedUntil = new Date(Date.now() + mins * 60_000).toISOString();
    notif.read = true;
    store.save();
    broadcastSSE({
      type: 'notification:updated',
      payload: { notification: notif, unreadCount: getUnreadCount() },
      timestamp: new Date().toISOString(),
    });
    res.json({ notification: notif, unreadCount: getUnreadCount() });
  });

  api.post('/notifications/read-all', (_req, res) => {
    for (const n of store.getAll().notifications) {
      n.read = true;
    }
    store.save();
    broadcastSSE({
      type: 'notification:read-all',
      payload: { unreadCount: 0 },
      timestamp: new Date().toISOString(),
    });
    res.json({ ok: true, unreadCount: 0 });
  });

  api.post('/notifications/dismiss-all', (_req, res) => {
    for (const n of store.getAll().notifications) {
      n.dismissed = true;
      n.read = true;
      n.snoozedUntil = null;
    }
    store.save();
    broadcastSSE({
      type: 'notification:cleared',
      payload: { unreadCount: 0 },
      timestamp: new Date().toISOString(),
    });
    res.json({ ok: true, unreadCount: 0 });
  });

  api.post('/notifications/test', testPushRateLimit, async (_req, res) => {
    const result = await sendTestPush();
    res.json(result);
  });

  api.get('/push/vapid-key', (_req, res) => {
    res.json({ publicKey: getVapidPublicKey() });
  });

  api.get('/push/devices', (req, res) => {
    const clientDeviceId =
      typeof req.headers['x-amta-device-id'] === 'string'
        ? req.headers['x-amta-device-id'].trim().slice(0, 64)
        : undefined;
    res.json({ devices: store.getSafeDevices(clientDeviceId) });
  });

  api.patch('/push/devices/:id', pushRateLimit, (req, res) => {
    const name = typeof req.body?.deviceName === 'string' ? req.body.deviceName.trim() : '';
    if (!name) {
      res.status(400).json({ error: 'Device name is required' });
      return;
    }
    const updated = store.renamePushSubscription(req.params.id, name);
    if (!updated) {
      res.status(404).json({ error: 'Device not found' });
      return;
    }
    const clientDeviceId =
      typeof req.headers['x-amta-device-id'] === 'string'
        ? req.headers['x-amta-device-id'].trim().slice(0, 64)
        : undefined;
    broadcastSSE({
      type: 'devices:updated',
      payload: { count: store.getAll().pushSubscriptions.filter((s) => s.active).length },
      timestamp: new Date().toISOString(),
    });
    res.json({ device: toSafeDeviceRecord(updated, clientDeviceId) });
  });

  api.delete('/push/devices/:id', pushRateLimit, (req, res) => {
    const ok = store.removePushSubscriptionById(req.params.id);
    if (!ok) {
      res.status(404).json({ error: 'Device not found' });
      return;
    }
    store.addAuditLog('push.device_removed', req.params.id);
    broadcastSSE({
      type: 'devices:updated',
      payload: { count: store.getAll().pushSubscriptions.filter((s) => s.active).length },
      timestamp: new Date().toISOString(),
    });
    res.json({ ok: true, count: store.getAll().pushSubscriptions.filter((s) => s.active).length });
  });

  api.post('/push/subscribe', pushRateLimit, (req, res) => {
    const sub = req.body?.subscription;
    const validation = validatePushEndpoint(sub?.endpoint);
    if (!validation.valid) {
      res.status(400).json({ error: validation.reason || 'Invalid push endpoint' });
      return;
    }
    if (!isValidPushKey(sub?.keys?.p256dh, 32, 200) || !isValidPushKey(sub?.keys?.auth, 12, 64)) {
      res.status(400).json({ error: 'Invalid push encryption keys' });
      return;
    }

    const userAgent = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : undefined;
    const explicitLabel = typeof req.body?.deviceName === 'string' ? req.body.deviceName : undefined;
    const locale = req.body?.locale === 'ar' ? 'ar' : store.getAll().settings.language;
    const clientDeviceId =
      typeof req.body?.clientDeviceId === 'string'
        ? req.body.clientDeviceId.trim().slice(0, 64)
        : typeof req.headers['x-amta-device-id'] === 'string'
          ? req.headers['x-amta-device-id'].trim().slice(0, 64)
          : undefined;
    const info = parseDeviceInfo(userAgent, explicitLabel);

    const saved = store.addPushSubscription({
      endpoint: String(sub.endpoint).trim(),
      expirationTime: sub.expirationTime ?? null,
      keys: {
        p256dh: String(sub.keys.p256dh).trim(),
        auth: String(sub.keys.auth).trim(),
      },
      deviceName: info.deviceName,
      platform: info.platform,
      browser: info.browser,
      locale,
      userAgent,
      clientDeviceId,
    });

    store.addAuditLog('push.subscribed', `${info.deviceName} (${validation.host})`);
    broadcastSSE({
      type: 'devices:updated',
      payload: { count: store.getAll().pushSubscriptions.filter((s) => s.active).length },
      timestamp: new Date().toISOString(),
    });
    res.status(201).json({
      ok: true,
      device: toSafeDeviceRecord(saved, clientDeviceId),
      count: store.getAll().pushSubscriptions.filter((s) => s.active).length,
    });
  });

  api.post('/push/reconcile', pushRateLimit, (req, res) => {
    const sub = req.body?.subscription;
    if (!sub) {
      res.json({ ok: true, registered: false, count: store.getAll().pushSubscriptions.filter((s) => s.active).length });
      return;
    }
    const validation = validatePushEndpoint(sub?.endpoint);
    if (!validation.valid || !isValidPushKey(sub?.keys?.p256dh, 32, 200) || !isValidPushKey(sub?.keys?.auth, 12, 64)) {
      res.status(400).json({ error: validation.reason || 'Invalid push subscription' });
      return;
    }
    const userAgent = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : undefined;
    const clientDeviceId =
      typeof req.body?.clientDeviceId === 'string'
        ? req.body.clientDeviceId.trim().slice(0, 64)
        : undefined;
    const info = parseDeviceInfo(userAgent);
    const saved = store.addPushSubscription({
      endpoint: String(sub.endpoint).trim(),
      expirationTime: sub.expirationTime ?? null,
      keys: {
        p256dh: String(sub.keys.p256dh).trim(),
        auth: String(sub.keys.auth).trim(),
      },
      deviceName: info.deviceName,
      platform: info.platform,
      browser: info.browser,
      locale: req.body?.locale === 'ar' ? 'ar' : store.getAll().settings.language,
      userAgent,
      clientDeviceId,
    });
    res.json({
      ok: true,
      registered: true,
      device: toSafeDeviceRecord(saved, clientDeviceId),
      count: store.getAll().pushSubscriptions.filter((s) => s.active).length,
    });
  });

  api.post('/push/unsubscribe', pushRateLimit, (req, res) => {
    const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint : '';
    if (endpoint) {
      store.removePushSubscription(endpoint);
      store.addAuditLog('push.unsubscribed');
      broadcastSSE({
        type: 'devices:updated',
        payload: { count: store.getAll().pushSubscriptions.filter((s) => s.active).length },
        timestamp: new Date().toISOString(),
      });
    }
    res.json({ ok: true, count: store.getAll().pushSubscriptions.filter((s) => s.active).length });
  });

  // AI routes (Gemini server-side proxy)
  api.post('/parse', aiRateLimit, async (req, res) => {
    const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    if (!text) {
      res.status(400).json({ error: 'Text is required' });
      return;
    }
    try {
      const parsed = await smartParseWithAi(text, store.getAll().settings.timezone);
      res.json({ parsed });
    } catch (err) {
      console.error('[Amta /api/parse] Error:', err);
      res.status(502).json({ error: 'Smart parsing unavailable right now. Using local parser.' });
    }
  });

  api.post('/assistant', aiRateLimit, async (req, res) => {
    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    const history = Array.isArray(req.body?.history) ? req.body.history : [];
    if (!message) {
      res.status(400).json({ error: 'Message is required' });
      return;
    }
    try {
      const result = await runAssistantChat(
        message,
        history,
        store.getItems(false),
        store.getAll().settings
      );
      res.json(result);
    } catch (err) {
      console.error('[Amta /api/assistant] Error:', err);
      const msg = (err as Error)?.message || 'Assistant request failed';
      const isMissingKey = /GEMINI_API_KEY/i.test(msg);
      res.status(isMissingKey ? 503 : 502).json({
        error: isMissingKey
          ? 'Assistant is not configured yet. Set GEMINI_API_KEY in your server environment to enable conversational answers.'
          : /credits are depleted|payment_required/i.test(msg)
            ? 'GEMINI_NO_CREDIT'
            : 'Could not reach the assistant right now. Core scheduling remains fully available.',
      });
    }
  });

  // Backup & Export routes
  api.get('/export/json', (_req, res) => {
    const payload = {
      app: 'Amta',
      exportedAt: new Date().toISOString(),
      version: 1,
      settings: store.getAll().settings,
      items: store.getItems(false),
    };
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="amta-backup.json"');
    res.send(JSON.stringify(payload, null, 2));
  });

  api.get('/export/ics', (_req, res) => {
    const ics = generateIcsCalendar(store.getItems(false), store.getAll().settings.timezone);
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="amta-schedule.ics"');
    res.send(ics);
  });

  api.post('/import/json', parseBackup, (req, res) => {
    try {
      const rawItems = Array.isArray(req.body?.items) ? req.body.items : null;
      if (!rawItems) {
        res.status(400).json({ error: 'Invalid backup file: missing items array' });
        return;
      }
      const sanitized = rawItems.map((entry: Partial<ScheduleItem>) => sanitizeItem(entry));
      store.replaceBackup(sanitized, req.body?.settings);
      store.addAuditLog('backup.imported', `${sanitized.length} items`);
      res.json({
        ok: true,
        items: store.getItems(false),
        settings: store.getAll().settings,
      });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  api.put('/profile', (req, res) => {
    const changes = sanitizeProfile(req.body);
    if (!changes) {
      res.status(400).json({ error: 'The photo is too large or not a supported image.' });
      return;
    }
    res.json({ profile: store.updateProfile(changes) });
  });

  app.use('/api', api);

  return app;
}
