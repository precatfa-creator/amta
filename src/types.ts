export type Language = 'en' | 'ar';
export type ThemeMode = 'light' | 'dark' | 'system';

export type BuiltinItemType =
  | 'appointment'
  | 'meeting'
  | 'task'
  | 'call'
  | 'followup'
  | 'deadline'
  | 'personal'
  | 'commitment'
  | 'waiting';

export type ItemType = BuiltinItemType | (string & {});

export type BuiltinItemCategory =
  | 'work'
  | 'personal'
  | 'family'
  | 'health'
  | 'finance'
  | 'errands';

export type ItemCategory = BuiltinItemCategory | (string & {});

export type BuiltinPriority = 'low' | 'normal' | 'high';

export type Priority = BuiltinPriority | (string & {});

export interface CustomTaxonomyOptions {
  types?: string[];
  categories?: string[];
  priorities?: string[];
}

export type ItemStatus = 'scheduled' | 'paused' | 'completed' | 'cancelled';

export type RecurrenceFrequency = 'none' | 'daily' | 'weekly' | 'monthly';

export interface RecurrenceRule {
  frequency: RecurrenceFrequency;
  interval: number; // e.g., 1 = every week
  until?: string | null; // YYYY-MM-DD optional end date
}

export interface ScheduleItem {
  id: string;
  title: string;
  type: ItemType;
  category: ItemCategory;
  priority: Priority;
  status: ItemStatus;
  /** Local date string YYYY-MM-DD in app timezone, or null for unscheduled inbox items */
  date: string | null;
  /** Local 24h time string HH:mm, or null for all-day / date-only tasks */
  startTime: string | null;
  /** Duration in minutes (default 60 for timed events, 0 for timeless tasks) */
  durationMinutes: number;
  allDay?: boolean;
  person?: string;
  organization?: string;
  location?: string;
  notes?: string;
  /** Multiple reminder offsets in minutes before start (e.g., [60, 15, 0]) */
  reminders: number[];
  recurrence: RecurrenceRule;
  /** ISO string of last modification (used for offline sync LWW) */
  updatedAt: string;
  createdAt: string;
  completedAt?: string | null;
  /** Paused items come back on this date; without one they wait to be resumed */
  resumeDate?: string | null;
  /** Repeating items: the dates already done. The series itself stays scheduled */
  completedDates?: string[];
  /** True when the item was edited locally while offline and awaiting server sync */
  pendingSync?: boolean;
  /** Deleted marker for tombstone sync */
  deleted?: boolean;
  /** When it was moved to the trash */
  deletedAt?: string | null;
}

export interface ResolvedOccurrence {
  occurrenceId: string;
  item: ScheduleItem;
  date: string; // YYYY-MM-DD
  /** Status on this date, which for a repeating item can differ from the item's */
  status: ItemStatus;
  startTime: string | null; // HH:mm
  startMinutes: number | null; // minutes from midnight 0..1439
  endMinutes: number | null;
  isRecurringInstance: boolean;
  hasConflict: boolean;
  conflictingIds: string[];
}

export interface TimeSlot {
  startMinutes: number;
  endMinutes: number;
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  durationMinutes: number;
}

export interface WorkingHoursConfig {
  /** 0 = Sunday ... 6 = Saturday. Libya (Africa/Tripoli) commonly Sun-Thu */
  workingDays: number[];
  startTime: string; // HH:mm e.g. '09:00'
  endTime: string; // HH:mm e.g. '17:00'
}

export interface NotificationPreferences {
  enabled: boolean;
  morningSummaryEnabled: boolean;
  morningSummaryTime: string; // HH:mm
  eveningSummaryEnabled: boolean;
  eveningSummaryTime: string; // HH:mm
  defaultReminders: number[]; // minutes before start
  quietHoursEnabled: boolean;
  quietHoursStart: string; // HH:mm
  quietHoursEnd: string; // HH:mm
  useDeclarativeWebPush: boolean;
  hideSensitivePreviews?: boolean;
  suppressPushWhenActive?: boolean;
  /** Play Amta's own sounds while the app is open. On unless set to false. */
  soundsEnabled?: boolean;
  channels: {
    webPush: boolean;
    telegram: boolean;
    email: boolean;
    whatsapp: boolean;
    sms?: boolean;
  };
}

export interface AppSettings {
  language: Language;
  theme: ThemeMode;
  timezone: string; // Default: 'Africa/Tripoli'
  weekStartsOn: 0 | 6 | 1; // 0=Sun, 6=Sat, 1=Mon
  workingHours: WorkingHoursConfig;
  notifications: NotificationPreferences;
  customOptions?: CustomTaxonomyOptions;
  updatedAt: string;
}

export type NotificationKind =
  | 'reminder'
  | 'morning_summary'
  | 'evening_summary'
  | 'conflict'
  | 'system';

export type NotificationDeliveryStatus =
  | 'queued'
  | 'sent'
  | 'accepted'
  | 'opened'
  | 'acknowledged'
  | 'failed'
  | 'skipped';

export interface NotificationItem {
  id: string;
  itemId?: string | null;
  kind: NotificationKind;
  title: string;
  body: string;
  priority?: Priority;
  category?: ItemCategory | 'system';
  lang?: Language;
  dir?: 'ltr' | 'rtl';
  topic?: string;
  ttlSeconds?: number;
  url?: string;
  scheduledFor: string; // ISO
  deliveredAt?: string | null;
  openedAt?: string | null;
  acknowledgedAt?: string | null;
  deliveryStatus?: NotificationDeliveryStatus;
  read: boolean;
  dismissed?: boolean;
  snoozedUntil?: string | null;
  idempotencyKey?: string;
  createdAt: string;
}

/** Safe client-facing push device descriptor (never includes encryption keys) */
export interface PushDeviceRecord {
  id: string;
  deviceName: string;
  platform: string;
  browser: string;
  locale?: Language;
  active: boolean;
  createdAt: string;
  lastSeenAt: string;
  lastSuccessAt?: string | null;
  lastFailureAt?: string | null;
  failureCount: number;
  endpointHost: string;
  isCurrentDevice?: boolean;
}

export interface NotificationDeliveryLog {
  id: string;
  notificationId: string;
  channel: 'webPush' | 'inApp' | 'email' | 'whatsapp' | 'telegram' | 'sms';
  targetId?: string;
  attempt: number;
  status: NotificationDeliveryStatus;
  statusCode?: number;
  latencyMs: number;
  error?: string;
  timestamp: string;
}

export interface NotificationJob {
  id: string;
  notificationId: string;
  idempotencyKey: string;
  channel: 'webPush';
  subscriptionId?: string;
  attempts: number;
  maxAttempts: number;
  nextAttemptAt: string;
  createdAt: string;
  lastError?: string;
  status: 'pending' | 'processing' | 'done' | 'dead';
}

export interface NotificationMetrics {
  queueSize: number;
  deadLetterCount: number;
  activeDevices: number;
  totalAttempts: number;
  sent: number;
  accepted: number;
  failed: number;
  invalidSubscriptionsRemoved: number;
  retries: number;
  opened: number;
  acknowledged: number;
  swErrorsCount: number;
  avgLatencyMs: number;
  recentSwErrors: Array<{ message: string; timestamp: string; source?: string }>;
  appVersion: string;
  lastTickAt?: string | null;
}

export interface AuditLogEntry {
  id: string;
  action: string;
  detail?: string;
  timestamp: string;
}

export interface SSEEvent {
  type:
    | 'notification:created'
    | 'notification:updated'
    | 'notification:read-all'
    | 'notification:cleared'
    | 'badge:update'
    | 'devices:updated'
    | 'sync:ping'
    | 'heartbeat';
  payload?: unknown;
  timestamp: string;
}

export interface ParsedInputResult {
  title: string;
  type: ItemType;
  category: ItemCategory;
  priority: Priority;
  date: string | null;
  startTime: string | null;
  durationMinutes: number;
  person?: string;
  location?: string;
  reminders: number[];
  recurrence: RecurrenceRule;
  confidence: 'high' | 'medium' | 'low';
  source: 'local' | 'ai';
}

export type SyncActionType = 'create' | 'update' | 'delete';

export interface SyncOperation {
  opId: string;
  entity: 'item' | 'settings';
  action: SyncActionType;
  entityId: string;
  payload: unknown;
  timestamp: string;
}

export interface AssistantActionSuggestion {
  type: 'create_item';
  label: string;
  item: {
    title: string;
    itemType: ItemType;
    category: ItemCategory;
    priority: Priority;
    date: string | null;
    startTime: string | null;
    durationMinutes: number;
    person?: string;
    location?: string;
    notes?: string;
    reminders?: number[];
  };
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  suggestedAction?: AssistantActionSuggestion | null;
  actionApplied?: boolean;
  isError?: boolean;
}

/** About the person using Amta. The email comes from their login and cannot be changed here. */
export interface Profile {
  name: string;
  email: string;
  phone: string;
  about: string;
  /** A small square image as a data URL. */
  photo: string | null;
}

export type AppView = 'today' | 'calendar' | 'tasks' | 'assistant' | 'types' | 'categories' | 'priorities' | 'people' | 'settings' | 'help' | 'trash' | 'profile' | 'about';
export type CalendarViewMode = 'day' | 'week' | 'month' | 'agenda';
