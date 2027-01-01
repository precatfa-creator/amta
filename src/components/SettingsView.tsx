import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Bell,
  Calendar,
  ChevronDown,
  Download,
  Globe,
  HardDrive,
  Laptop,
  Lock,
  Pencil,
  RefreshCw,
  Share2,
  ShieldCheck,
  Smartphone,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  AppSettings,
  Language,
  NotificationMetrics,
  PushDeviceRecord,
  ThemeMode,
} from '../types';
import { formatReminderLabel, translations } from '../lib/i18n';
import { COMMON_TIMEZONES } from '../lib/schedule';
import {
  getCurrentPushSubscription,
  getStorageEstimate,
  isPushSupported,
  requestPersistentStorage,
  subscribeDeviceToPush,
  unsubscribeDeviceFromPush,
} from '../lib/pushClient';
import { NOTIFICATION_SOUNDS, playNotificationSound, type NotificationSound } from '../lib/notificationSounds';
import { apiFetch } from '../lib/api';
import { CustomSelect } from './CustomSelect';
import { CustomTimePicker } from './CustomTimePicker';
import { ToggleSwitch } from './CustomCheck';
import { PWAInstallButton } from './PWAInstallButton';
import { NotificationOnboarding } from './NotificationOnboarding';

interface SettingsViewProps {
  settings: AppSettings;
  onUpdateSettings: (partial: Partial<AppSettings>) => Promise<void>;
  vapidPublicKey: string;
  pendingSyncCount: number;
  isOnline: boolean;
  devices: PushDeviceRecord[];
  onRefreshDevices: () => Promise<void>;
  onRemoveDevice: (id: string) => Promise<void>;
  onRenameDevice: (id: string, name: string) => Promise<void>;
  onSyncNow: () => Promise<void>;
  onTestNotification: () => Promise<void>;
  onShareSummary: () => Promise<void>;
  onBackupImported: () => Promise<void>;
  authStatus: AuthStatus;
  onPasscodeChanged: (token: string | null, isProtected: boolean) => void;
  onNotifyToast: (msg: string) => void;
}

/** With "account" people log in by email. Otherwise there may be one shared passcode. */
export interface AuthStatus {
  protected: boolean;
  managedByEnv: boolean;
  authenticated: boolean;
  mode?: 'account';
}

const SOUND_ROWS: { sound: NotificationSound; en: string; ar: string }[] = [
  { sound: 'reminder', en: 'Reminder', ar: 'تذكير' },
  { sound: 'urgent', en: 'Important', ar: 'مهم' },
  { sound: 'summary', en: 'Daily summary', ar: 'الملخص اليومي' },
];

const DEFAULT_REMINDER_OPTIONS = [0, 10, 15, 30, 60, 120, 1440];

function formatBytes(bytes: number): string {
  if (!bytes) return '0 KB';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  onUpdateSettings,
  vapidPublicKey,
  pendingSyncCount,
  isOnline,
  devices,
  onRefreshDevices,
  onRemoveDevice,
  onRenameDevice,
  onSyncNow,
  onTestNotification,
  onShareSummary,
  onBackupImported,
  authStatus,
  onPasscodeChanged,
  onNotifyToast,
}) => {
  const lang = settings.language;
  const isAr = lang === 'ar';
  const t = translations[lang];
  const st = t.settings;

  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [pushFeedback, setPushFeedback] = useState('');
  const [newPasscode, setNewPasscode] = useState('');
  const [passcodeMsg, setPasscodeMsg] = useState('');
  const [editingDeviceId, setEditingDeviceId] = useState<string | null>(null);
  const [editingDeviceName, setEditingDeviceName] = useState('');
  const [storageInfo, setStorageInfo] = useState({
    supported: false,
    usageBytes: 0,
    quotaBytes: 0,
    persisted: false,
  });
  const [diagOpen, setDiagOpen] = useState(false);
  const [metrics, setMetrics] = useState<NotificationMetrics | null>(null);
  const [sseClients, setSseClients] = useState<number>(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void getCurrentPushSubscription().then((sub) => setPushSubscribed(Boolean(sub)));
    void getStorageEstimate().then(setStorageInfo);
  }, []);

  useEffect(() => {
    if (!diagOpen || !isOnline) return;
    void apiFetch<{ metrics: NotificationMetrics; sseClients: number }>('/api/notifications/metrics')
      .then((res) => {
        setMetrics(res.metrics);
        setSseClients(res.sseClients);
      })
      .catch(() => {});
  }, [diagOpen, isOnline]);

  const handleEnablePush = async () => {
    setPushFeedback('');
    const res = await subscribeDeviceToPush(vapidPublicKey, lang);
    if (res.ok) {
      setPushSubscribed(true);
      await onRefreshDevices();
      onNotifyToast(t.notifications.pushEnabled);
    } else if (res.reason === 'denied') {
      setPushFeedback(t.notifications.permissionDenied);
    } else if (res.reason === 'unsupported') {
      setPushFeedback(t.notifications.permissionUnsupported);
    } else {
      setPushFeedback(res.message || t.notifications.permissionUnsupported);
    }
  };

  const handleTogglePush = async () => {
    if (pushSubscribed) {
      await unsubscribeDeviceFromPush();
      setPushSubscribed(false);
      await onRefreshDevices();
      onNotifyToast(t.notifications.pushDisabled);
      return;
    }
    await handleEnablePush();
  };

  const handleRequestPersist = async () => {
    const res = await requestPersistentStorage();
    const updated = await getStorageEstimate();
    setStorageInfo(updated);
    onNotifyToast(
      res.persisted
        ? isAr
          ? 'تم تفعيل التخزين الدائم دون اتصال'
          : 'Persistent offline storage enabled'
        : isAr
          ? 'يعتمد التخزين الدائم على موافقة المتصفح'
          : 'Browser keeps storage best-effort for now'
    );
  };

  const toggleWorkDay = (day: number) => {
    const exists = settings.workingHours.workingDays.includes(day);
    const nextDays = exists
      ? settings.workingHours.workingDays.filter((d) => d !== day)
      : [...settings.workingHours.workingDays, day].sort((a, b) => a - b);
    if (nextDays.length === 0) return;
    void onUpdateSettings({
      workingHours: { ...settings.workingHours, workingDays: nextDays },
    });
  };

  const toggleDefaultReminder = (min: number) => {
    const curr = settings.notifications.defaultReminders;
    const next = curr.includes(min)
      ? curr.filter((m) => m !== min)
      : [...curr, min].sort((a, b) => b - a);
    void onUpdateSettings({
      notifications: { ...settings.notifications, defaultReminders: next },
    });
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const json = JSON.parse(text);
      await apiFetch('/api/import/json', {
        method: 'POST',
        body: JSON.stringify(json),
      });
      await onBackupImported();
      onNotifyToast(st.imported);
    } catch (err) {
      onNotifyToast((err as Error)?.message || 'Invalid backup file');
    } finally {
      e.target.value = '';
    }
  };

  const handleSavePasscode = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasscodeMsg('');
    try {
      const res = await apiFetch<{ protected: boolean; token?: string }>('/api/auth/setup', {
        method: 'POST',
        body: JSON.stringify({ passcode: newPasscode }),
      });
      setNewPasscode('');
      onPasscodeChanged(res.token || null, res.protected);
      setPasscodeMsg(res.protected ? st.passcodeSet : st.passcodeUnset);
    } catch (err) {
      setPasscodeMsg((err as Error)?.message || 'Could not update passcode');
    }
  };

  const handleCommitRename = async (id: string) => {
    const trimmed = editingDeviceName.trim();
    if (trimmed) {
      await onRenameDevice(id, trimmed);
    }
    setEditingDeviceId(null);
    setEditingDeviceName('');
  };

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 pb-12">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-ink">{st.title}</h1>
        <p className="mt-1 text-xs text-ink-muted">{t.tagline}</p>
      </div>

      {/* Appearance & Language */}
      <section className="rounded-2xl border border-border-hair bg-surface p-5 sm:p-6 space-y-5">
        <div className="flex items-center gap-2">
          <Globe className="h-4 w-4 text-sage" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-ink">{st.appearance}</h2>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <span className="mb-1.5 block text-xs font-medium text-ink-muted">{st.language}</span>
            <div className="flex rounded-xl border border-border-hair bg-surface-subtle p-1">
              {(['en', 'ar'] as Language[]).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => void onUpdateSettings({ language: code })}
                  className={`flex-1 rounded-lg py-1.5 text-xs font-medium transition-colors ${
                    lang === code ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {code === 'en' ? 'English (LTR)' : 'العربية (RTL)'}
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="mb-1.5 block text-xs font-medium text-ink-muted">{st.theme}</span>
            <div className="flex rounded-xl border border-border-hair bg-surface-subtle p-1">
              {(['light', 'dark', 'system'] as ThemeMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => void onUpdateSettings({ theme: mode })}
                  className={`flex-1 rounded-lg py-1.5 text-xs font-medium transition-colors ${
                    settings.theme === mode ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {st[mode]}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Schedule & Working Hours */}
      <section className="rounded-2xl border border-border-hair bg-surface p-5 sm:p-6 space-y-5">
        <div className="flex items-center gap-2">
          <Calendar className="h-4 w-4 text-sage" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-ink">{st.schedule}</h2>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="amta-tz" className="mb-1.5 block text-xs font-medium text-ink-muted">
              {st.timezone}
            </label>
            <CustomSelect
              id="amta-tz"
              size="sm"
              value={settings.timezone}
              onChange={(tz) => void onUpdateSettings({ timezone: tz })}
              options={COMMON_TIMEZONES.map((tz) => ({ value: tz, label: tz }))}
            />
          </div>
          <div>
            <label htmlFor="amta-weekstart" className="mb-1.5 block text-xs font-medium text-ink-muted">
              {st.weekStart}
            </label>
            <CustomSelect
              id="amta-weekstart"
              size="sm"
              value={String(settings.weekStartsOn)}
              onChange={(val) =>
                void onUpdateSettings({ weekStartsOn: Number(val) as 0 | 6 | 1 })
              }
              options={[
                { value: '0', label: t.weekdaysLong[0] },
                { value: '6', label: t.weekdaysLong[6] },
                { value: '1', label: t.weekdaysLong[1] },
              ]}
            />
          </div>
        </div>

        <div>
          <span className="mb-2 block text-xs font-medium text-ink-muted">{st.workingDays}</span>
          <div className="flex flex-wrap gap-1.5">
            {t.weekdaysShort.map((label, dayIdx) => {
              const active = settings.workingHours.workingDays.includes(dayIdx);
              return (
                <button
                  key={dayIdx}
                  type="button"
                  onClick={() => toggleWorkDay(dayIdx)}
                  className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? 'border-sage bg-sage-soft text-sage'
                      : 'border-border-hair bg-surface text-ink-muted hover:text-ink'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4 sm:max-w-sm">
          <div>
            <label htmlFor="amta-ws" className="mb-1 block text-xs font-medium text-ink-muted">
              {isAr ? 'بداية الدوام' : 'Start'}
            </label>
            <CustomTimePicker
              id="amta-ws"
              lang={lang}
              ariaLabel={isAr ? 'بداية الدوام' : 'Start'}
              value={settings.workingHours.startTime}
              onChange={(time) =>
                void onUpdateSettings({
                  workingHours: { ...settings.workingHours, startTime: time },
                })
              }
            />
          </div>
          <div>
            <label htmlFor="amta-we" className="mb-1 block text-xs font-medium text-ink-muted">
              {isAr ? 'نهاية الدوام' : 'End'}
            </label>
            <CustomTimePicker
              id="amta-we"
              lang={lang}
              ariaLabel={isAr ? 'نهاية الدوام' : 'End'}
              value={settings.workingHours.endTime}
              onChange={(time) =>
                void onUpdateSettings({
                  workingHours: { ...settings.workingHours, endTime: time },
                })
              }
            />
          </div>
        </div>
      </section>

      {/* Notifications & Web Push */}
      <section className="rounded-2xl border border-border-hair bg-surface p-5 sm:p-6 space-y-5">
        <div className="flex items-center gap-2">
          <Bell className="h-4 w-4 text-sage" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-ink">{st.notifications}</h2>
        </div>

        <NotificationOnboarding
          lang={lang}
          pushSubscribed={pushSubscribed}
          onEnable={handleEnablePush}
          compact
        />

        <div className="flex flex-col gap-3 rounded-xl bg-surface-subtle/60 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-medium text-ink">{st.pushTitle}</p>
            <p className="mt-0.5 text-xs text-ink-muted">
              {pushSubscribed ? t.notifications.pushEnabled : st.pushDesc}
            </p>
            {pushFeedback && <p className="mt-1 text-xs text-amber-warm">{pushFeedback}</p>}
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void onTestNotification()}
              className="btn-secondary px-3 py-2 text-xs font-medium whitespace-nowrap"
            >
              {t.actions.testNotification}
            </button>
            <button
              type="button"
              disabled={!isPushSupported()}
              onClick={() => void handleTogglePush()}
              className={`px-3.5 py-2 text-xs font-medium whitespace-nowrap ${
                pushSubscribed
                  ? 'btn-secondary' : 'btn-primary'
              }`}
            >
              {pushSubscribed ? t.actions.cancel : t.actions.enable}
            </button>
          </div>
        </div>

        {/* Privacy & Dedup toggles */}
        <div className="space-y-4 border-b border-border-hair pb-4">
          <label className="flex cursor-pointer items-start justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-ink">{st.declarativeLabel}</p>
              <p className="mt-0.5 text-xs text-ink-muted">{st.declarativeDesc}</p>
            </div>
            <ToggleSwitch
              checked={settings.notifications.useDeclarativeWebPush}
              onChange={(checked) =>
                void onUpdateSettings({
                  notifications: {
                    ...settings.notifications,
                    useDeclarativeWebPush: checked,
                  },
                })
              }
              className="mt-0.5"
            />
          </label>

          <label className="flex cursor-pointer items-start justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-ink">
                {isAr ? 'إخفاء التفاصيل في إشعارات النظام' : 'Hide details in system notifications'}
              </p>
              <p className="mt-0.5 text-xs text-ink-muted">
                {isAr
                  ? 'تعرض الإشعارات «تذكير من أمتى» فقط، حتى والجهاز مفتوح. لإخفائها على شاشة القفل وحدها، أوقف هذا الخيار واستخدم إعداد شاشة القفل في هاتفك.'
                  : 'Notifications only say "Amta reminder", even while the device is unlocked. To hide details on the lock screen alone, turn this off and use your phone\'s lock screen setting.'}
              </p>
            </div>
            <ToggleSwitch
              checked={Boolean(settings.notifications.hideSensitivePreviews)}
              onChange={(checked) =>
                void onUpdateSettings({
                  notifications: {
                    ...settings.notifications,
                    hideSensitivePreviews: checked,
                  },
                })
              }
              className="mt-0.5"
            />
          </label>

          <label className="flex cursor-pointer items-start justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-ink">
                {isAr ? 'عدم تكرار الإشعار أثناء فتح التطبيق' : 'Quiet push while app is focused'}
              </p>
              <p className="mt-0.5 text-xs text-ink-muted">
                {isAr
                  ? 'يحدّث مركز الإشعارات مباشرة دون إرسال تنبيه نظام مكرر عندما تنظر إلى أمتى.'
                  : 'Updates the in-app Notification Center live without popping a duplicate OS banner.'}
              </p>
            </div>
            <ToggleSwitch
              checked={settings.notifications.suppressPushWhenActive !== false}
              onChange={(checked) =>
                void onUpdateSettings({
                  notifications: {
                    ...settings.notifications,
                    suppressPushWhenActive: checked,
                  },
                })
              }
              className="mt-0.5"
            />
          </label>
        </div>

        {/* Sounds */}
        <div className="space-y-3 border-b border-border-hair pb-4">
          <label className="flex cursor-pointer items-start justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-ink">{isAr ? 'أصوات أمتى' : 'Amta sounds'}</p>
              <p className="mt-0.5 text-xs text-ink-muted">
                {isAr
                  ? 'نغمة خاصة لكل نوع من التنبيهات أثناء فتح التطبيق.'
                  : 'A different chime for each kind of alert while the app is open.'}
              </p>
            </div>
            <ToggleSwitch
              checked={settings.notifications.soundsEnabled !== false}
              onChange={(checked) =>
                void onUpdateSettings({
                  notifications: { ...settings.notifications, soundsEnabled: checked },
                })
              }
              className="mt-0.5"
            />
          </label>
          <ul className="divide-y divide-border-hair rounded-xl border border-border-hair bg-canvas/50">
            {SOUND_ROWS.map(({ sound, en, ar }) => (
              <li key={sound} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                <span className="text-sm text-ink">{isAr ? ar : en}</span>
                <span className="flex items-center gap-4 text-xs text-sage">
                  <button type="button" onClick={() => playNotificationSound(sound)} className="hover:underline">
                    {isAr ? 'استماع' : 'Play'}
                  </button>
                  <a href={NOTIFICATION_SOUNDS[sound]} download className="hover:underline">
                    {isAr ? 'تنزيل' : 'Download'}
                  </a>
                </span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-ink-muted">
            {isAr
              ? 'عندما يكون التطبيق مغلقاً، يختار أندرويد الصوت. نزّل نغمة، ثم اضغط مطولاً على أيقونة أمتى ← معلومات التطبيق ← الإشعارات ← فئات الإشعارات ← الصوت.'
              : 'While the app is closed, Android picks the sound. Download a chime, then hold the Amta icon → App info → Notifications → Notification categories → Sound.'}
          </p>
        </div>

        {/* Connected Devices */}
        <div className="space-y-3 border-b border-border-hair pb-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
              {isAr ? 'الأجهزة المتصلة للتنبيهات' : 'Connected push devices'}
            </p>
            <button
              type="button"
              onClick={() => void onRefreshDevices()}
              className="text-xs text-sage hover:underline"
            >
              {isAr ? 'تحديث' : 'Refresh'}
            </button>
          </div>
          {devices.length === 0 ? (
            <p className="text-xs text-ink-faint">
              {isAr
                ? 'لا توجد أجهزة مسجلة حالياً لإشعارات الدفع.'
                : 'No devices are subscribed to Web Push yet.'}
            </p>
          ) : (
            <ul className="divide-y divide-border-hair rounded-xl border border-border-hair bg-canvas/50">
              {devices.map((dev) => {
                const isMobile = /iOS|Android/i.test(dev.platform);
                const Icon = isMobile ? Smartphone : Laptop;
                const isEditing = editingDeviceId === dev.id;
                return (
                  <li key={dev.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Icon className="h-4 w-4 shrink-0 text-sage" aria-hidden="true" />
                      <div className="min-w-0">
                        {isEditing ? (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              void handleCommitRename(dev.id);
                            }}
                            className="flex items-center gap-1.5"
                          >
                            <input
                              type="text"
                              value={editingDeviceName}
                              onChange={(e) => setEditingDeviceName(e.target.value)}
                              className="w-40 rounded-lg border border-sage bg-surface px-2 py-1 text-xs text-ink focus:outline-none"
                              autoFocus
                            />
                            <button
                              type="submit"
                              className="btn-primary px-2 py-1 text-[11px] font-medium"
                            >
                              {isAr ? 'حفظ' : 'Save'}
                            </button>
                          </form>
                        ) : (
                          <p className="truncate text-xs font-medium text-ink">
                            {dev.deviceName}
                            {dev.isCurrentDevice && (
                              <span className="ms-1.5 text-[10px] font-semibold text-sage">
                                ({isAr ? 'هذا الجهاز' : 'This device'})
                              </span>
                            )}
                          </p>
                        )}
                        <p className="truncate text-[11px] text-ink-faint tabular-nums">
                          {dev.endpointHost} ·{' '}
                          {new Date(dev.lastSeenAt).toLocaleDateString(
                            isAr ? 'ar-EG-u-nu-latn' : 'en-GB',
                            { month: 'short', day: 'numeric' }
                          )}
                          {!dev.active ? (isAr ? ' · غير نشط' : ' · Inactive') : ''}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      {!isEditing && (
                        <button
                          type="button"
                          aria-label={isAr ? 'إعادة تسمية الجهاز' : 'Rename device'}
                          onClick={() => {
                            setEditingDeviceId(dev.id);
                            setEditingDeviceName(dev.deviceName);
                          }}
                          className="flex h-7 w-7 items-center justify-center rounded-full text-ink-faint hover:bg-surface-subtle hover:text-ink"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        aria-label={isAr ? 'إزالة الجهاز' : 'Remove device'}
                        onClick={() => void onRemoveDevice(dev.id)}
                        className="flex h-7 w-7 items-center justify-center rounded-full text-ink-faint hover:bg-amber-soft hover:text-amber-warm"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Morning & evening summaries */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex cursor-pointer items-center gap-2.5 text-xs font-medium text-ink">
              <ToggleSwitch
                size="sm"
                checked={settings.notifications.morningSummaryEnabled}
                onChange={(checked) =>
                  void onUpdateSettings({
                    notifications: {
                      ...settings.notifications,
                      morningSummaryEnabled: checked,
                    },
                  })
                }
              />
              <span>{st.morningTime}</span>
            </label>
            <CustomTimePicker
              lang={lang}
              ariaLabel={st.morningTime}
              value={settings.notifications.morningSummaryTime}
              onChange={(time) =>
                void onUpdateSettings({
                  notifications: {
                    ...settings.notifications,
                    morningSummaryTime: time,
                  },
                })
              }
              className="w-34"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex cursor-pointer items-center gap-2.5 text-xs font-medium text-ink">
              <ToggleSwitch
                size="sm"
                checked={settings.notifications.eveningSummaryEnabled}
                onChange={(checked) =>
                  void onUpdateSettings({
                    notifications: {
                      ...settings.notifications,
                      eveningSummaryEnabled: checked,
                    },
                  })
                }
              />
              <span>{st.eveningTime}</span>
            </label>
            <CustomTimePicker
              lang={lang}
              ariaLabel={st.eveningTime}
              value={settings.notifications.eveningSummaryTime}
              onChange={(time) =>
                void onUpdateSettings({
                  notifications: {
                    ...settings.notifications,
                    eveningSummaryTime: time,
                  },
                })
              }
              className="w-34"
            />
          </div>
        </div>

        {/* Default reminders */}
        <div>
          <span className="mb-2 block text-xs font-medium text-ink-muted">{st.defaultReminders}</span>
          <div className="flex flex-wrap gap-1.5">
            {DEFAULT_REMINDER_OPTIONS.map((min) => {
              const active = settings.notifications.defaultReminders.includes(min);
              return (
                <button
                  key={min}
                  type="button"
                  onClick={() => toggleDefaultReminder(min)}
                  className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                    active
                      ? 'border-sage bg-sage-soft text-sage'
                      : 'border-border-hair bg-surface text-ink-muted hover:text-ink'
                  }`}
                >
                  {formatReminderLabel(min, lang)}
                </button>
              );
            })}
          </div>
        </div>

        {/* Quiet hours */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-hair pt-4">
          <label className="flex cursor-pointer items-center gap-2.5 text-xs font-medium text-ink">
            <ToggleSwitch
              size="sm"
              checked={settings.notifications.quietHoursEnabled}
              onChange={(checked) =>
                void onUpdateSettings({
                  notifications: {
                    ...settings.notifications,
                    quietHoursEnabled: checked,
                  },
                })
              }
            />
            <span>{st.quietHours}</span>
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <CustomTimePicker
              lang={lang}
              ariaLabel={isAr ? 'بداية ساعات الهدوء' : 'Quiet hours start'}
              value={settings.notifications.quietHoursStart}
              onChange={(time) =>
                void onUpdateSettings({
                  notifications: { ...settings.notifications, quietHoursStart: time },
                })
              }
              className="w-34"
            />
            <span className="text-xs text-ink-faint">–</span>
            <CustomTimePicker
              lang={lang}
              ariaLabel={isAr ? 'نهاية ساعات الهدوء' : 'Quiet hours end'}
              value={settings.notifications.quietHoursEnd}
              onChange={(time) =>
                void onUpdateSettings({
                  notifications: { ...settings.notifications, quietHoursEnd: time },
                })
              }
              className="w-34"
            />
          </div>
        </div>

        {/* Future channels */}
        <div className="border-t border-border-hair pt-4">
          <p className="text-xs font-medium text-ink-muted">{st.futureChannels}</p>
          <p className="mt-1 text-xs text-ink-faint">
            Telegram · Email · WhatsApp · SMS — {st.channelReady}
          </p>
        </div>

        {/* Collapsible Delivery Diagnostics */}
        <div className="border-t border-border-hair pt-4">
          <button
            type="button"
            onClick={() => setDiagOpen((o) => !o)}
            aria-expanded={diagOpen}
            className="-my-2 flex w-full items-center justify-between py-2 text-xs font-medium text-ink-muted hover:text-ink"
          >
            <span className="flex items-center gap-1.5">
              <Activity className="h-3.5 w-3.5 text-sage" aria-hidden="true" />
              <span>{isAr ? 'تشخيصات تسليم الإشعارات' : 'Delivery diagnostics & metrics'}</span>
            </span>
            <ChevronDown
              className={`h-4 w-4 transition-transform ${diagOpen ? 'rotate-180' : ''}`}
              aria-hidden="true"
            />
          </button>

          {diagOpen && metrics && (
            <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {[
                { label: isAr ? 'في الطابور' : 'Queue', value: metrics.queueSize },
                { label: isAr ? 'قائمة الانتظار الميتة' : 'Dead-letter', value: metrics.deadLetterCount },
                { label: isAr ? 'أجهزة نشطة' : 'Devices', value: metrics.activeDevices },
                { label: isAr ? 'جلسات مباشرة' : 'Live SSE', value: sseClients },
                { label: isAr ? 'قُبل بالدفع' : 'Push accepted', value: metrics.accepted },
                { label: isAr ? 'إخفاقات' : 'Failed', value: metrics.failed },
                { label: isAr ? 'إعادة المحاولة' : 'Retries', value: metrics.retries },
                { label: isAr ? 'أخطاء SW' : 'SW errors', value: metrics.swErrorsCount },
                { label: isAr ? 'تم الفتح' : 'Opened', value: metrics.opened },
                { label: isAr ? 'أجهزة أُزيلت تلقائياً' : 'Stale pruned', value: metrics.invalidSubscriptionsRemoved },
                { label: isAr ? 'متوسط التأخير' : 'Avg latency', value: `${metrics.avgLatencyMs}ms` },
                { label: isAr ? 'الإصدار' : 'Version', value: metrics.appVersion },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-xl border border-border-hair bg-canvas px-3 py-2"
                >
                  <p className="text-[10px] text-ink-faint">{stat.label}</p>
                  <p
                    dir="ltr"
                    className={`mt-0.5 text-sm font-semibold text-ink tabular-nums ${
                      isAr ? 'text-end' : 'text-start'
                    }`}
                  >
                    {stat.value}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* PWA & Offline Storage */}
      <section className="rounded-2xl border border-border-hair bg-surface p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-ink">{st.pwaTitle}</h2>
            <p className="mt-0.5 text-xs text-ink-muted">{st.pwaDesc}</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void onShareSummary()}
              className="btn-secondary flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium whitespace-nowrap"
            >
              <Share2 className="h-3.5 w-3.5 text-sage" aria-hidden="true" />
              <span>{isAr ? 'مشاركة اليوم' : 'Share today'}</span>
            </button>
            <button
              type="button"
              disabled={!isOnline}
              onClick={() => void onSyncNow()}
              className="btn-secondary flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium whitespace-nowrap"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.actions.syncNow}</span>
            </button>
          </div>
        </div>
        <p className="text-xs text-ink-muted tabular-nums">
          {!isOnline
            ? st.offlineMode
            : pendingSyncCount > 0
              ? `${pendingSyncCount} ${st.syncPending}`
              : st.synced}
        </p>

        {storageInfo.supported && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-hair bg-canvas/60 px-3.5 py-2.5 text-xs">
            <div className="flex items-center gap-2 text-ink-muted tabular-nums">
              <HardDrive className="h-3.5 w-3.5 text-sage" aria-hidden="true" />
              <span>
                <span dir="ltr" className="inline-block">
                  {formatBytes(storageInfo.usageBytes)} / {formatBytes(storageInfo.quotaBytes)}
                </span>
                {storageInfo.persisted ? (isAr ? ' · تخزين دائم' : ' · Persistent') : ''}
              </span>
            </div>
            {!storageInfo.persisted && (
              <button
                type="button"
                onClick={() => void handleRequestPersist()}
                className="-my-2 py-2 text-xs font-medium text-sage hover:underline"
              >
                {isAr ? 'طلب تخزين دائم' : 'Keep offline data'}
              </button>
            )}
          </div>
        )}

        <div className="max-w-[200px]">
          <PWAInstallButton lang={lang} />
        </div>
      </section>

      {/* Backup & Export + External Integrations */}
      <section className="rounded-2xl border border-border-hair bg-surface p-5 sm:p-6 space-y-4">
        <h2 className="text-sm font-semibold text-ink">{st.backupTitle}</h2>
        <p className="text-xs text-ink-muted">{st.backupDesc}</p>
        <div className="flex flex-wrap gap-2">
          <a
            href="/api/export/json"
            download="amta-backup.json"
            className="flex items-center gap-1.5 rounded-xl border border-border-hair bg-surface px-3.5 py-2 text-xs font-medium text-ink transition-colors hover:bg-surface-subtle whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5 text-sage" aria-hidden="true" />
            <span>{t.actions.exportJson}</span>
          </a>
          <a
            href="/api/export/ics"
            download="amta-schedule.ics"
            className="flex items-center gap-1.5 rounded-xl border border-border-hair bg-surface px-3.5 py-2 text-xs font-medium text-ink transition-colors hover:bg-surface-subtle whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5 text-sky" aria-hidden="true" />
            <span>{t.actions.exportIcs}</span>
          </a>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="btn-secondary flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium whitespace-nowrap"
          >
            <Upload className="h-3.5 w-3.5 text-lavender" aria-hidden="true" />
            <span>{t.actions.importJson}</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json"
            onChange={handleImportFile}
            className="hidden"
          />
        </div>
        <div className="border-t border-border-hair pt-4">
          <p className="text-xs font-medium text-ink">{st.integrationsTitle}</p>
          <p className="mt-0.5 text-xs text-ink-muted">{st.integrationsDesc}</p>
          <p className="mt-1.5 text-xs text-ink-faint">Google Calendar · Outlook · CalDAV</p>
        </div>
      </section>

      {/* Optional Passcode Lock */}
      {authStatus.mode !== 'account' && (
        <section className="rounded-2xl border border-border-hair bg-surface p-5 sm:p-6 space-y-3">
          <div className="flex items-center gap-2">
            {authStatus.protected ? (
              <ShieldCheck className="h-4 w-4 text-sage" aria-hidden="true" />
            ) : (
              <Lock className="h-4 w-4 text-ink-muted" aria-hidden="true" />
            )}
            <h2 className="text-sm font-semibold text-ink">{st.securityTitle}</h2>
          </div>
          <p className="text-xs text-ink-muted">{st.securityDesc}</p>
          <p className="text-xs font-medium text-ink">
            {authStatus.managedByEnv
              ? st.passcodeEnv
              : authStatus.protected
                ? st.passcodeSet
                : st.passcodeUnset}
          </p>
          {!authStatus.managedByEnv && (
            <form onSubmit={handleSavePasscode} className="flex flex-wrap items-center gap-2 pt-1">
              <input
                type="password"
                value={newPasscode}
                onChange={(e) => setNewPasscode(e.target.value)}
                placeholder={st.passcodePlaceholder}
                aria-label={st.passcodePlaceholder}
                className="w-full rounded-xl border border-border-hair bg-canvas px-3 py-2 text-xs text-ink placeholder:text-ink-faint focus:border-sage focus:outline-none sm:w-56"
              />
              <button
                type="submit"
                className="rounded-full bg-surface-subtle px-3.5 py-2 text-xs font-medium text-ink hover:bg-sage hover:text-white dark:hover:text-brand-ink whitespace-nowrap"
              >
                {newPasscode
                  ? st.setPasscode
                  : authStatus.protected
                    ? isAr
                      ? 'إزالة القفل'
                      : 'Remove lock'
                    : st.setPasscode}
              </button>
            </form>
          )}
          {passcodeMsg && <p className="text-xs text-sage">{passcodeMsg}</p>}
        </section>
      )}
    </div>
  );
};
