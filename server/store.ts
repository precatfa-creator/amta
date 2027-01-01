import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import { callDatabase, HOSTED } from './database.ts';
import type {
  AppSettings,
  AuditLogEntry,
  Language,
  NotificationDeliveryLog,
  NotificationItem,
  NotificationJob,
  PushDeviceRecord,
  Profile,
  ScheduleItem,
} from '../src/types.ts';
import { DEFAULT_TIMEZONE, addDays, getZonedNow } from '../src/lib/timezone.ts';
import { trashExpiresAt } from '../src/lib/trash.ts';

export interface PushSubscriptionRecord {
  id: string;
  endpoint: string;
  expirationTime?: number | null;
  keys: {
    p256dh: string;
    auth: string;
  };
  deviceName: string;
  platform: string;
  browser: string;
  locale?: Language;
  active: boolean;
  createdAt: string;
  lastSeenAt: string;
  lastSuccessAt?: string | null;
  lastFailureAt?: string | null;
  lastError?: string | null;
  failureCount: number;
  userAgent?: string;
  userId?: string;
  tenantId?: string;
  clientDeviceId?: string;
}

export interface AuthState {
  passcodeHash?: string | null; // format: scrypt:salt:hash
  createdAt?: string | null;
  /** Signs login sessions. */
  sessionSecret: string;
}

export interface SwErrorEntry {
  message: string;
  source?: string;
  timestamp: string;
}

export interface MetricsCounters {
  totalAttempts: number;
  sent: number;
  accepted: number;
  failed: number;
  invalidSubscriptionsRemoved: number;
  retries: number;
  opened: number;
  acknowledged: number;
  latencySumMs: number;
  latencyCount: number;
  lastTickAt?: string | null;
}

export interface StoreSchema {
  version: number;
  items: ScheduleItem[];
  settings: AppSettings;
  notifications: NotificationItem[];
  pushSubscriptions: PushSubscriptionRecord[];
  notificationQueue: NotificationJob[];
  deadLetterQueue: NotificationJob[];
  deliveryLogs: NotificationDeliveryLog[];
  auditLogs: AuditLogEntry[];
  swErrors: SwErrorEntry[];
  metrics: MetricsCounters;
  deliveredReminderKeys: Record<string, string>; // key -> ISO timestamp
  /** Items removed for good, id -> ISO timestamp. Keeps old offline edits from bringing them back. */
  purgedItemIds: Record<string, string>;
  auth: AuthState;
  profile: Profile;
  /** Push keys. Kept here only when hosted, otherwise in their own file. */
  vapid?: { publicKey: string; privateKey: string; subject: string } | null;
  updatedAt: string;
}

const BASE_DATA_DIR = path.resolve(
  process.env.AMTA_DATA_DIR
    ? path.resolve(process.env.AMTA_DATA_DIR)
    : path.join(process.cwd(), 'data')
);

const STORE_FILE = path.join(BASE_DATA_DIR, 'amta-store.json');

export function getDataDir(): string {
  fs.mkdirSync(BASE_DATA_DIR, { recursive: true });
  return BASE_DATA_DIR;
}

export function defaultMetrics(): MetricsCounters {
  return {
    totalAttempts: 0,
    sent: 0,
    accepted: 0,
    failed: 0,
    invalidSubscriptionsRemoved: 0,
    retries: 0,
    opened: 0,
    acknowledged: 0,
    latencySumMs: 0,
    latencyCount: 0,
    lastTickAt: null,
  };
}

export function defaultSettings(): AppSettings {
  return {
    language: 'en',
    theme: 'light',
    timezone: DEFAULT_TIMEZONE,
    weekStartsOn: 0, // Sunday (common in Libya / Africa/Tripoli)
    workingHours: {
      workingDays: [0, 1, 2, 3, 4], // Sun–Thu
      startTime: '09:00',
      endTime: '17:00',
    },
    notifications: {
      enabled: true,
      morningSummaryEnabled: true,
      morningSummaryTime: '08:00',
      eveningSummaryEnabled: true,
      eveningSummaryTime: '20:30',
      defaultReminders: [60, 15],
      quietHoursEnabled: true,
      quietHoursStart: '22:30',
      quietHoursEnd: '07:00',
      useDeclarativeWebPush: true,
      hideSensitivePreviews: false,
      suppressPushWhenActive: true,
      soundsEnabled: true,
      channels: {
        webPush: true,
        telegram: false,
        email: false,
        whatsapp: false,
        sms: false,
      },
    },
    updatedAt: new Date().toISOString(),
  };
}

function createSeedItems(): ScheduleItem[] {
  const now = new Date();
  const zoned = getZonedNow(DEFAULT_TIMEZONE, now);
  const today = zoned.date;
  const tomorrow = addDays(today, 1);
  const yesterday = addDays(today, -1);
  const inTwoDays = addDays(today, 2);
  const inThreeDays = addDays(today, 3);
  const stamp = now.toISOString();

  return [
    {
      id: 'seed-1',
      title: 'Morning planning & coffee',
      type: 'personal',
      category: 'personal',
      priority: 'normal',
      status: 'completed',
      date: today,
      startTime: '09:00',
      durationMinutes: 30,
      notes: 'Review commitments for the week ahead.',
      reminders: [15],
      recurrence: { frequency: 'daily', interval: 1 },
      createdAt: stamp,
      updatedAt: stamp,
      completedAt: stamp,
    },
    {
      id: 'seed-2',
      title: 'Product roadmap review with Ahmed',
      type: 'meeting',
      category: 'work',
      priority: 'high',
      status: 'scheduled',
      date: today,
      startTime: '11:00',
      durationMinutes: 60,
      person: 'Ahmed Mansour',
      organization: 'Madar Digital',
      location: 'Tripoli Office · Room 2',
      notes: 'Walk through Q1 milestones and delivery dates.',
      reminders: [60, 15],
      recurrence: { frequency: 'none', interval: 1 },
      createdAt: stamp,
      updatedAt: stamp,
    },
    {
      id: 'seed-3',
      title: 'Call Mohammed about supplier quote',
      type: 'call',
      category: 'work',
      priority: 'high',
      status: 'scheduled',
      date: today,
      startTime: '14:00',
      durationMinutes: 30,
      person: 'Mohammed El-Sharef',
      location: 'Phone',
      notes: 'Confirm shipping window and revised invoice total.',
      reminders: [15],
      recurrence: { frequency: 'none', interval: 1 },
      createdAt: stamp,
      updatedAt: stamp,
    },
    {
      id: 'seed-4',
      title: 'Dental checkup',
      type: 'appointment',
      category: 'health',
      priority: 'normal',
      status: 'scheduled',
      date: today,
      startTime: '16:00',
      durationMinutes: 45,
      person: 'Dr. Omar',
      location: 'Al-Andalus Clinic',
      reminders: [60, 15],
      recurrence: { frequency: 'none', interval: 1 },
      createdAt: stamp,
      updatedAt: stamp,
    },
    {
      id: 'seed-5',
      title: 'Send finalized proposal to Ahmed',
      type: 'commitment',
      category: 'work',
      priority: 'high',
      status: 'scheduled',
      date: yesterday,
      startTime: null,
      durationMinutes: 0,
      person: 'Ahmed Mansour',
      notes: 'Promised during Tuesday call to send the updated PDF.',
      reminders: [0],
      recurrence: { frequency: 'none', interval: 1 },
      createdAt: stamp,
      updatedAt: stamp,
    },
    {
      id: 'seed-6',
      title: 'Follow up with Sara on venue booking',
      type: 'followup',
      category: 'personal',
      priority: 'normal',
      status: 'scheduled',
      date: today,
      startTime: null,
      durationMinutes: 0,
      person: 'Sara',
      notes: 'Check if Saturday evening reservation is confirmed.',
      reminders: [],
      recurrence: { frequency: 'none', interval: 1 },
      createdAt: stamp,
      updatedAt: stamp,
    },
    {
      id: 'seed-7',
      title: 'Signed contract from North Africa Logistics',
      type: 'waiting',
      category: 'finance',
      priority: 'normal',
      status: 'scheduled',
      date: inTwoDays,
      startTime: null,
      durationMinutes: 0,
      person: 'Karim',
      organization: 'North Africa Logistics',
      notes: 'Waiting for countersigned PDF before kicking off billing.',
      reminders: [0],
      recurrence: { frequency: 'none', interval: 1 },
      createdAt: stamp,
      updatedAt: stamp,
    },
    {
      id: 'seed-8',
      title: 'Strategy sync with design team',
      type: 'meeting',
      category: 'work',
      priority: 'normal',
      status: 'scheduled',
      date: tomorrow,
      startTime: '10:30',
      durationMinutes: 60,
      person: 'Design Team',
      location: 'Google Meet',
      notes: 'Finalize mobile navigation polish.',
      reminders: [30, 10],
      recurrence: { frequency: 'weekly', interval: 1 },
      createdAt: stamp,
      updatedAt: stamp,
    },
    {
      id: 'seed-9',
      title: 'Family dinner',
      type: 'personal',
      category: 'family',
      priority: 'normal',
      status: 'scheduled',
      date: tomorrow,
      startTime: '19:30',
      durationMinutes: 90,
      location: 'Home',
      reminders: [60],
      recurrence: { frequency: 'none', interval: 1 },
      createdAt: stamp,
      updatedAt: stamp,
    },
    {
      id: 'seed-10',
      title: 'Submit quarterly tax summary',
      type: 'deadline',
      category: 'finance',
      priority: 'high',
      status: 'scheduled',
      date: inThreeDays,
      startTime: '12:00',
      durationMinutes: 60,
      notes: 'Double check December receipts before filing.',
      reminders: [1440, 60],
      recurrence: { frequency: 'none', interval: 1 },
      createdAt: stamp,
      updatedAt: stamp,
    },
    {
      id: 'seed-11',
      title: 'Organize car service appointment',
      type: 'task',
      category: 'errands',
      priority: 'low',
      status: 'scheduled',
      date: null,
      startTime: null,
      durationMinutes: 0,
      notes: 'Unscheduled — book whenever there is a free morning slot.',
      reminders: [],
      recurrence: { frequency: 'none', interval: 1 },
      createdAt: stamp,
      updatedAt: stamp,
    },
    {
      id: 'seed-12',
      title: 'Read notes for mentoring session',
      type: 'task',
      category: 'personal',
      priority: 'low',
      status: 'scheduled',
      date: null,
      startTime: null,
      durationMinutes: 0,
      reminders: [],
      recurrence: { frequency: 'none', interval: 1 },
      createdAt: stamp,
      updatedAt: stamp,
    },
  ];
}

function normalizePushSubscription(raw: Partial<PushSubscriptionRecord>): PushSubscriptionRecord {
  const now = new Date().toISOString();
  return {
    id: raw.id || `dev-${crypto.createHash('sha256').update(raw.endpoint || crypto.randomUUID()).digest('hex').slice(0, 12)}`,
    endpoint: String(raw.endpoint || ''),
    expirationTime: raw.expirationTime ?? null,
    keys: {
      p256dh: String(raw.keys?.p256dh || ''),
      auth: String(raw.keys?.auth || ''),
    },
    deviceName: raw.deviceName || 'Registered device',
    platform: raw.platform || 'Unknown OS',
    browser: raw.browser || 'Browser',
    locale: raw.locale === 'ar' ? 'ar' : 'en',
    active: raw.active !== false,
    createdAt: raw.createdAt || now,
    lastSeenAt: raw.lastSeenAt || raw.createdAt || now,
    lastSuccessAt: raw.lastSuccessAt ?? null,
    lastFailureAt: raw.lastFailureAt ?? null,
    lastError: raw.lastError ?? null,
    failureCount: typeof raw.failureCount === 'number' ? raw.failureCount : 0,
    userAgent: raw.userAgent,
    userId: raw.userId || 'owner',
    tenantId: raw.tenantId || 'default',
    clientDeviceId: raw.clientDeviceId,
  };
}

export function toSafeDeviceRecord(
  sub: PushSubscriptionRecord,
  currentClientDeviceId?: string
): PushDeviceRecord {
  let endpointHost = 'push-service';
  try {
    endpointHost = new URL(sub.endpoint).hostname;
  } catch {}
  return {
    id: sub.id,
    deviceName: sub.deviceName,
    platform: sub.platform,
    browser: sub.browser,
    locale: sub.locale,
    active: sub.active,
    createdAt: sub.createdAt,
    lastSeenAt: sub.lastSeenAt,
    lastSuccessAt: sub.lastSuccessAt ?? null,
    lastFailureAt: sub.lastFailureAt ?? null,
    failureCount: sub.failureCount,
    endpointHost,
    isCurrentDevice: Boolean(currentClientDeviceId && sub.clientDeviceId === currentClientDeviceId),
  };
}

const EMPTY_PROFILE: Profile = { name: '', email: '', phone: '', about: '', photo: null };

function createAuthState(): AuthState {
  return {
    passcodeHash: null,
    createdAt: null,
    sessionSecret: crypto.randomBytes(24).toString('hex'),
  };
}

function createInitialStore(): StoreSchema {
  const now = new Date().toISOString();
  return {
    version: 2,
    items: createSeedItems(),
    settings: defaultSettings(),
    notifications: [
      {
        id: 'notif-welcome',
        itemId: 'seed-5',
        kind: 'system',
        priority: 'normal',
        category: 'system',
        title: 'Overdue commitment',
        body: 'Send finalized proposal to Ahmed was due yesterday.',
        scheduledFor: now,
        deliveredAt: now,
        deliveryStatus: 'sent',
        read: false,
        createdAt: now,
      },
    ],
    pushSubscriptions: [],
    notificationQueue: [],
    deadLetterQueue: [],
    deliveryLogs: [],
    auditLogs: [],
    swErrors: [],
    metrics: defaultMetrics(),
    deliveredReminderKeys: {},
    purgedItemIds: {},
    auth: createAuthState(),
    profile: EMPTY_PROFILE,
    updatedAt: now,
  };
}

/** Fills in anything a saved copy lacks, such as settings added in a newer version. */
function normalizeStore(parsed: Partial<StoreSchema>): StoreSchema {
  const defSettings = defaultSettings();
  const normalizedSubs = Array.isArray(parsed.pushSubscriptions)
    ? parsed.pushSubscriptions
        .filter((s) => s && typeof s.endpoint === 'string' && s.endpoint.length > 0)
        .map((s) => normalizePushSubscription(s))
    : [];
  return {
    version: 2,
    items: parsed.items ?? [],
    settings: {
      ...defSettings,
      ...(parsed.settings || {}),
      workingHours: {
        ...defSettings.workingHours,
        ...(parsed.settings?.workingHours || {}),
      },
      notifications: {
        ...defSettings.notifications,
        ...(parsed.settings?.notifications || {}),
        channels: {
          ...defSettings.notifications.channels,
          ...(parsed.settings?.notifications?.channels || {}),
        },
      },
    },
    notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
    pushSubscriptions: normalizedSubs,
    notificationQueue: Array.isArray(parsed.notificationQueue) ? parsed.notificationQueue : [],
    deadLetterQueue: Array.isArray(parsed.deadLetterQueue) ? parsed.deadLetterQueue : [],
    deliveryLogs: Array.isArray(parsed.deliveryLogs) ? parsed.deliveryLogs : [],
    auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
    swErrors: Array.isArray(parsed.swErrors) ? parsed.swErrors : [],
    metrics: { ...defaultMetrics(), ...(parsed.metrics || {}) },
    deliveredReminderKeys: parsed.deliveredReminderKeys || {},
    purgedItemIds: parsed.purgedItemIds || {},
    auth: { ...createAuthState(), ...parsed.auth },
    profile: { ...EMPTY_PROFILE, ...parsed.profile },
    vapid: parsed.vapid ?? null,
    updatedAt: parsed.updatedAt || new Date().toISOString(),
  };
}

interface DatabaseCopy {
  rev: number;
  unchanged?: boolean;
  full?: boolean;
  state?: Omit<StoreSchema, 'items'> | null;
  items?: ScheduleItem[];
}

export class AmtaStore {
  private batching = false;
  private saveAfterBatch = false;
  private data: StoreSchema;

  // Only used when hosted, where the data lives in the database and this is a copy of it.
  private rev = -1;
  private unsaved = false;
  private stale = false;
  private savedItems = new Map<string, ScheduleItem>();

  /** Without an account, everything is in a local file. */
  constructor(private readonly accountId?: string) {
    this.data = accountId ? normalizeStore({}) : this.load();
  }

  /** Brings the copy up to date. */
  async pull(): Promise<void> {
    const copy = await callDatabase<DatabaseCopy>('amta_pull', {
      account: this.accountId,
      since: this.stale ? -1 : this.rev,
    });
    if (!copy.unchanged) {
      if (copy.full) this.savedItems.clear();
      for (const item of copy.items ?? []) this.savedItems.set(item.id, item);
      this.data = normalizeStore({ ...copy.state, items: [...this.savedItems.values()] });
      this.rev = copy.rev;
    }
    this.unsaved = false;
    this.stale = false;
  }

  /** Saves what changed since the last pull. False means it was not saved and must be redone. */
  async flush(): Promise<boolean> {
    if (!this.accountId) return true;
    if (this.stale) return false;
    if (!this.unsaved) return true;
    const { items, ...state } = this.data;
    const ids = new Set(items.map((i) => i.id));
    try {
      const result = await callDatabase<{ ok: boolean; rev: number }>('amta_push', {
        account: this.accountId,
        expected: this.rev,
        new_state: state,
        upserts: items.filter((i) => this.savedItems.get(i.id) !== i),
        removed: [...this.savedItems.keys()].filter((id) => !ids.has(id)),
      });
      if (!result.ok) {
        this.stale = true;
        return false;
      }
      this.rev = result.rev;
    } catch (err) {
      console.error('[AmtaStore] Save failed:', err);
      this.stale = true;
      return false;
    }
    this.savedItems = new Map(items.map((i) => [i.id, i]));
    this.unsaved = false;
    return true;
  }

  private load(): StoreSchema {
    getDataDir();
    try {
      if (fs.existsSync(STORE_FILE)) {
        const raw = fs.readFileSync(STORE_FILE, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<StoreSchema>;
        if (parsed && Array.isArray(parsed.items)) {
          return normalizeStore(parsed);
        }
      }
    } catch (err) {
      console.error('[AmtaStore] Failed reading store, initializing fresh data:', err);
    }
    const fresh = createInitialStore();
    this.persist(fresh);
    return fresh;
  }

  private persist(next: StoreSchema): void {
    if (this.accountId) {
      this.unsaved = true;
      return;
    }
    getDataDir();
    const tmp = `${STORE_FILE}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(next, null, 2), 'utf-8');
    fs.renameSync(tmp, STORE_FILE);
  }

  save(): void {
    if (this.batching) {
      this.saveAfterBatch = true;
      return;
    }
    this.data.updatedAt = new Date().toISOString();
    this.persist(this.data);
  }

  /** Runs many changes but writes the file once, since every save writes all of it. */
  batch(run: () => void): void {
    this.batching = true;
    try {
      run();
    } finally {
      this.batching = false;
      if (this.saveAfterBatch) {
        this.saveAfterBatch = false;
        this.save();
      }
    }
  }

  updateProfile(changes: Partial<Profile>): Profile {
    this.data.profile = { ...this.data.profile, ...changes };
    this.save();
    return this.data.profile;
  }

  /** Logs every device out. */
  endSessions(): void {
    this.data.auth = { ...this.data.auth, sessionSecret: createAuthState().sessionSecret };
    this.save();
  }

  getAll(): StoreSchema {
    return this.data;
  }

  getItems(includeDeleted = false): ScheduleItem[] {
    return includeDeleted ? this.data.items : this.data.items.filter((i) => !i.deleted);
  }

  findItem(id: string): ScheduleItem | undefined {
    return this.data.items.find((i) => i.id === id);
  }

  upsertItem(item: ScheduleItem): ScheduleItem {
    const idx = this.data.items.findIndex((i) => i.id === item.id);
    if (idx >= 0) {
      const existing = this.data.items[idx];
      // Clear previous reminder delivery keys when date/time/status changes so updated reminders fire reliably
      const scheduleChanged =
        existing.date !== item.date ||
        existing.startTime !== item.startTime ||
        existing.status !== item.status ||
        JSON.stringify(existing.reminders) !== JSON.stringify(item.reminders);
      if (scheduleChanged) {
        this.clearReminderKeysForItem(item.id);
      }
      this.data.items[idx] = { ...item, pendingSync: false };
    } else {
      this.data.items.push({ ...item, pendingSync: false });
    }
    this.save();
    return item;
  }

  deleteItem(id: string): boolean {
    const idx = this.data.items.findIndex((i) => i.id === id);
    if (idx < 0) return false;
    if (this.data.items[idx].deleted) return true;
    const now = new Date().toISOString();
    this.data.items[idx] = { ...this.data.items[idx], deleted: true, deletedAt: now, updatedAt: now };
    this.clearReminderKeysForItem(id);
    this.save();
    return true;
  }

  /** Deleted items that can still be restored, newest first. */
  getTrash(): ScheduleItem[] {
    this.purgeExpiredTrash();
    return this.data.items
      .filter((i) => i.deleted)
      .sort((a, b) => trashExpiresAt(b) - trashExpiresAt(a));
  }

  purgeExpiredTrash(nowMs = Date.now()): void {
    this.purgeItems(
      this.data.items.filter((i) => i.deleted && trashExpiresAt(i) <= nowMs).map((i) => i.id)
    );
  }

  /** Removes items for good. Only touches items that are already in the trash. */
  purgeItems(ids: string[]): void {
    const wanted = new Set(ids);
    const purged = this.data.items.filter((i) => i.deleted && wanted.has(i.id));
    if (purged.length === 0) return;
    const now = new Date();
    for (const item of purged) this.data.purgedItemIds[item.id] = now.toISOString();
    // After a year no device still holds an old change for a purged item.
    const cutoff = now.getTime() - 365 * 86_400_000;
    for (const [id, iso] of Object.entries(this.data.purgedItemIds)) {
      if (Date.parse(iso) < cutoff) delete this.data.purgedItemIds[id];
    }
    this.data.items = this.data.items.filter((i) => !(i.deleted && wanted.has(i.id)));
    this.save();
  }

  isPurged(id: string): boolean {
    return id in this.data.purgedItemIds;
  }

  clearReminderKeysForItem(itemId: string): void {
    const prefix = `item:${itemId}:`;
    for (const key of Object.keys(this.data.deliveredReminderKeys)) {
      if (key.startsWith(prefix)) {
        delete this.data.deliveredReminderKeys[key];
      }
    }
  }

  updateSettings(partial: Partial<AppSettings>): AppSettings {
    const current = this.data.settings;
    const cleanList = (arr: unknown, fallback?: string[]): string[] => {
      if (!Array.isArray(arr)) return Array.isArray(fallback) ? fallback : [];
      const seen = new Set<string>();
      const out: string[] = [];
      for (const entry of arr) {
        if (typeof entry !== 'string') continue;
        const trimmed = entry.trim().slice(0, 48);
        if (!trimmed) continue;
        const key = trimmed.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(trimmed);
        if (out.length >= 50) break;
      }
      return out;
    };
    const nextCustom = partial.customOptions
      ? {
          types: cleanList(partial.customOptions.types, current.customOptions?.types),
          categories: cleanList(partial.customOptions.categories, current.customOptions?.categories),
          priorities: cleanList(partial.customOptions.priorities, current.customOptions?.priorities),
        }
      : current.customOptions;

    this.data.settings = {
      ...current,
      ...partial,
      workingHours: {
        ...current.workingHours,
        ...(partial.workingHours || {}),
      },
      notifications: {
        ...current.notifications,
        ...(partial.notifications || {}),
        channels: {
          ...current.notifications.channels,
          ...(partial.notifications?.channels || {}),
        },
      },
      ...(nextCustom ? { customOptions: nextCustom } : {}),
      updatedAt: new Date().toISOString(),
    };
    this.save();
    return this.data.settings;
  }

  addNotification(notif: NotificationItem): NotificationItem {
    if (notif.idempotencyKey) {
      const existing = this.data.notifications.find((n) => n.idempotencyKey === notif.idempotencyKey);
      if (existing) return existing;
    }
    this.data.notifications.unshift(notif);
    // Keep last 250 notifications
    if (this.data.notifications.length > 250) {
      this.data.notifications = this.data.notifications.slice(0, 250);
    }
    this.save();
    return notif;
  }

  addDeliveryLog(log: NotificationDeliveryLog): void {
    this.data.deliveryLogs.unshift(log);
    if (this.data.deliveryLogs.length > 300) {
      this.data.deliveryLogs = this.data.deliveryLogs.slice(0, 300);
    }
    this.save();
  }

  addAuditLog(action: string, detail?: string): void {
    this.data.auditLogs.unshift({
      id: `audit-${crypto.randomUUID().slice(0, 8)}`,
      action,
      detail: detail ? detail.slice(0, 240) : undefined,
      timestamp: new Date().toISOString(),
    });
    if (this.data.auditLogs.length > 200) {
      this.data.auditLogs = this.data.auditLogs.slice(0, 200);
    }
    this.save();
  }

  addSwError(entry: SwErrorEntry): void {
    this.data.swErrors.unshift({
      message: entry.message.slice(0, 300),
      source: entry.source ? entry.source.slice(0, 120) : undefined,
      timestamp: entry.timestamp || new Date().toISOString(),
    });
    if (this.data.swErrors.length > 50) {
      this.data.swErrors = this.data.swErrors.slice(0, 50);
    }
    this.save();
  }

  addPushSubscription(sub: Partial<PushSubscriptionRecord> & { endpoint: string; keys: { p256dh: string; auth: string } }): PushSubscriptionRecord {
    const now = new Date().toISOString();
    const existingIdx = this.data.pushSubscriptions.findIndex(
      (s) => s.endpoint === sub.endpoint || (sub.clientDeviceId && s.clientDeviceId === sub.clientDeviceId)
    );
    if (existingIdx >= 0) {
      const existing = this.data.pushSubscriptions[existingIdx];
      const merged = normalizePushSubscription({
        ...existing,
        ...sub,
        id: existing.id,
        createdAt: existing.createdAt,
        lastSeenAt: now,
        active: true,
        failureCount: 0,
        lastError: null,
      });
      this.data.pushSubscriptions[existingIdx] = merged;
      this.save();
      return merged;
    }
    const created = normalizePushSubscription({
      ...sub,
      createdAt: now,
      lastSeenAt: now,
      active: true,
      failureCount: 0,
    });
    this.data.pushSubscriptions.push(created);
    this.save();
    return created;
  }

  renamePushSubscription(id: string, deviceName: string): PushSubscriptionRecord | null {
    const sub = this.data.pushSubscriptions.find((s) => s.id === id);
    if (!sub) return null;
    sub.deviceName = deviceName.trim().slice(0, 80) || sub.deviceName;
    sub.lastSeenAt = new Date().toISOString();
    this.save();
    return sub;
  }

  removePushSubscription(endpoint: string, countAsInvalid = false): boolean {
    const before = this.data.pushSubscriptions.length;
    this.data.pushSubscriptions = this.data.pushSubscriptions.filter((s) => s.endpoint !== endpoint);
    const removed = this.data.pushSubscriptions.length < before;
    if (removed && countAsInvalid) {
      this.data.metrics.invalidSubscriptionsRemoved += before - this.data.pushSubscriptions.length;
    }
    if (removed) this.save();
    return removed;
  }

  removePushSubscriptionById(id: string): boolean {
    const before = this.data.pushSubscriptions.length;
    this.data.pushSubscriptions = this.data.pushSubscriptions.filter((s) => s.id !== id);
    const removed = this.data.pushSubscriptions.length < before;
    if (removed) this.save();
    return removed;
  }

  deactivatePushSubscription(endpoint: string): boolean {
    const sub = this.data.pushSubscriptions.find((s) => s.endpoint === endpoint);
    if (!sub) return false;
    sub.active = false;
    sub.lastSeenAt = new Date().toISOString();
    this.save();
    return true;
  }

  getSafeDevices(currentClientDeviceId?: string): PushDeviceRecord[] {
    return this.data.pushSubscriptions.map((s) => toSafeDeviceRecord(s, currentClientDeviceId));
  }

  markReminderKeyDelivered(key: string): void {
    this.data.deliveredReminderKeys[key] = new Date().toISOString();
    // Prune older than 30 days
    const cutoff = Date.now() - 30 * 86_400_000;
    for (const [k, iso] of Object.entries(this.data.deliveredReminderKeys)) {
      if (Date.parse(iso) < cutoff) {
        delete this.data.deliveredReminderKeys[k];
      }
    }
    this.save();
  }

  replaceBackup(items: ScheduleItem[], settings?: Partial<AppSettings>): void {
    const imported = new Set(items.map((i) => i.id));
    const trash = this.data.items.filter((i) => i.deleted && !imported.has(i.id));
    this.data.items = [...items, ...trash];
    if (settings) {
      this.updateSettings(settings);
    }
    this.data.deliveredReminderKeys = {};
    this.save();
  }

  setPasscodeHash(hash: string | null): void {
    this.data.auth = {
      ...createAuthState(),
      passcodeHash: hash,
      createdAt: hash ? new Date().toISOString() : null,
    };
    this.save();
  }
}

const localStore = HOSTED ? null : new AmtaStore();
const currentStore = new AsyncLocalStorage<AmtaStore>();

/** Inside run, and everything it starts, "store" is this account's store. */
export const withStore = <T>(accountStore: AmtaStore, run: () => T): T => currentStore.run(accountStore, run);

/** The store of whoever the current request belongs to. Throws rather than guess. */
export const store = new Proxy({} as AmtaStore, {
  get(_target, key) {
    const current = currentStore.getStore() ?? localStore;
    if (!current) throw new Error('No account is selected.');
    const value = Reflect.get(current, key) as unknown;
    return typeof value === 'function' ? value.bind(current) : value;
  },
});
