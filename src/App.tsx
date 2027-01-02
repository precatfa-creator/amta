import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Calendar,
  CheckSquare,
  Info,
  Menu,
  BookOpen,
  Flag,
  Shapes,
  Tag,
  Trash2,
  Users,
  MessageCircle,
  Plus,
  Search,
  Settings,
  Sunrise,
  WifiOff,
} from 'lucide-react';
import type {
  AppSettings,
  AppView,
  NotificationItem,
  PushDeviceRecord,
  Profile,
  ScheduleItem,
  SyncOperation,
} from './types';
import { DEFAULT_TIMEZONE, formatDateLabel, formatTimeDisplay, getZonedNow } from './lib/timezone';
import { ITEM_CATEGORIES, ITEM_PRIORITIES, ITEM_TYPES, translations } from './lib/i18n';
import { ConfirmDialog, type ConfirmRequest } from './components/ConfirmDialog';
import { useMediaQuery } from './hooks/useMediaQuery';
import { TRASH_DAYS } from './lib/trash';
import { apiFetch, getClientDeviceId, getSessionToken, setSessionToken } from './lib/api';
import {
  clearSyncOps,
  enqueueSyncOp,
  getPendingSyncOps,
  loadCachedItems,
  clearOfflineData,
  loadCachedProfile,
  saveCachedProfile,
  loadCachedNotifications,
  loadCachedSettings,
  saveCachedItems,
  saveCachedNotifications,
  saveCachedSettings,
  upsertCachedItem,
} from './lib/offlineStore';
import {
  reconcilePushSubscription,
  unsubscribeDeviceFromPush,
  registerBackgroundSync,
  shareTextContent,
  closeShownNotifications,
  updateAppBadge,
} from './lib/pushClient';
import { useLiveRefresh } from './hooks/useLiveRefresh';
import { getNotificationSound, playNotificationSound } from './lib/notificationSounds';
import { getOccurrencesForDate, resumeIfDue, toggleDone } from './lib/schedule';
import { LIST_CONFIG, getFacetLabel, isListView, renameFacetValue, sameValue } from './lib/facets';
import type { ListView } from './lib/facets';
import { buildPath, parseRoute } from './lib/routes';
import type { Route } from './lib/routes';
import { useOnlineStatus } from './hooks/usePWAInstall';
import { AmtaLoader } from './components/AmtaLoader';
import { diveIntoApp, flyOutOfApp } from './lib/entryDive';
import { AmtaLogo } from './components/AmtaLogo';
import { SwipeablePage } from './components/SwipeablePage';
import { Sidebar } from './components/Sidebar';
import type { SidebarNavItem } from './components/Sidebar';
import { TodayView } from './components/TodayView';
import { QuickAddModal } from './components/QuickAddModal';
import { SearchModal } from './components/SearchModal';
import { NotificationCard } from './components/NotificationCard';
import { NotificationDrawer } from './components/NotificationDrawer';
import { LockScreen } from './components/LockScreen';
import { LoginScreen } from './components/LoginScreen';
import type { AuthStatus } from './components/SettingsView';
import {
  CompletionFeedbackModal,
  type FollowUpDraft,
} from './components/CompletionFeedbackModal';

// Code-split secondary views for fast initial startup
const CalendarView = lazy(() =>
  import('./components/CalendarView').then((m) => ({ default: m.CalendarView }))
);
const TasksView = lazy(() =>
  import('./components/TasksView').then((m) => ({ default: m.TasksView }))
);
const AssistantView = lazy(() =>
  import('./components/AssistantView').then((m) => ({ default: m.AssistantView }))
);
const SettingsView = lazy(() =>
  import('./components/SettingsView').then((m) => ({ default: m.SettingsView }))
);
const FacetListView = lazy(() =>
  import('./components/FacetListView').then((m) => ({ default: m.FacetListView }))
);
const HelpView = lazy(() =>
  import('./components/HelpView').then((m) => ({ default: m.HelpView }))
);
const AboutView = lazy(() =>
  import('./components/AboutView').then((m) => ({ default: m.AboutView }))
);
const ProfileView = lazy(() =>
  import('./components/ProfileView').then((m) => ({ default: m.ProfileView }))
);
const TrashView = lazy(() =>
  import('./components/TrashView').then((m) => ({ default: m.TrashView }))
);

interface BootstrapData {
  items: ScheduleItem[];
  settings: AppSettings;
  notifications: NotificationItem[];
  profile: Profile;
  devices?: PushDeviceRecord[];
  vapidPublicKey: string;
  aiConfigured: boolean;
  /** Changes with every save on any device. */
  dataVersion: string;
}

const SIDEBAR_STORAGE_KEY = 'amta-sidebar-collapsed';

function loadSidebarCollapsed(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

const FALLBACK_SETTINGS: AppSettings = {
  language: 'en',
  theme: 'light',
  timezone: DEFAULT_TIMEZONE,
  weekStartsOn: 0,
  workingHours: {
    workingDays: [0, 1, 2, 3, 4],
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
    channels: {
      webPush: true,
      telegram: false,
      email: false,
      whatsapp: false,
    },
  },
  updatedAt: new Date().toISOString(),
};

/** Starts from the theme and language index.html already applied, so the first paint does not flip. */
function loadInitialSettings(): AppSettings {
  const root = document.documentElement;
  return {
    ...FALLBACK_SETTINGS,
    language: root.lang === 'ar' ? 'ar' : 'en',
    theme: root.classList.contains('dark') ? 'dark' : 'light',
  };
}

/** How long an alert stays on screen. */
const TOAST_MS = 5000;

const SYNC_BATCH = 200;

const EMPTY_PROFILE: Profile = { name: '', email: '', phone: '', about: '', photo: null };

export default function App() {
  const isOnline = useOnlineStatus();

  const [bootLoading, setBootLoading] = useState(true);
  const [authStatus, setAuthStatus] = useState<AuthStatus>({
    protected: false,
    managedByEnv: false,
    authenticated: true,
  });

  const [items, setItems] = useState<ScheduleItem[]>([]);
  const [settings, setSettings] = useState<AppSettings>(loadInitialSettings);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [arrived, setArrived] = useState<NotificationItem | null>(null);
  const [profile, setProfile] = useState<Profile>(EMPTY_PROFILE);
  const [devices, setDevices] = useState<PushDeviceRecord[]>([]);
  const [isRealtimeConnected, setIsRealtimeConnected] = useState(false);
  const [vapidPublicKey, setVapidPublicKey] = useState('');
  const [aiConfigured, setAiConfigured] = useState(true);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);

  const [route, setRoute] = useState<Route>(() =>
    parseRoute(window.location.pathname, window.location.search)
  );
  const { view, param: routeParam } = route;
  const [sidebarCollapsed, setSidebarCollapsed] = useState(loadSidebarCollapsed);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const hasBottomTabs = useMediaQuery('(max-width: 767px)');
  const [selectedDate, setSelectedDate] = useState(() => getZonedNow(DEFAULT_TIMEZONE).date);

  const [quickAddOpen, setQuickAddOpen] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('action') === 'quick-add';
  });
  const [editingItem, setEditingItem] = useState<ScheduleItem | null>(null);
  const [prefillDate, setPrefillDate] = useState<string | null>(null);
  const [prefillTime, setPrefillTime] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [completedItemFeedback, setCompletedItemFeedback] = useState<ScheduleItem | null>(null);
  const [toast, setToast] = useState<{ id: number; message: string; onUndo?: () => void } | null>(null);
  const [confirmation, setConfirmation] = useState<
    (ConfirmRequest & { resolve: (confirmed: boolean) => void }) | null
  >(null);
  const askConfirm = useCallback(
    (request: ConfirmRequest) =>
      new Promise<boolean>((resolve) => setConfirmation({ ...request, resolve })),
    []
  );

  const showToast = useCallback((message: string, onUndo?: () => void) => {
    setToast((prev) => ({ id: (prev?.id ?? 0) + 1, message, onUndo }));
  }, []);

  // Progressive enhancement: smooth View Transitions API + History API route syncing
  const switchView = useCallback((nextView: AppView, param: string | null = null) => {
    const path = buildPath(nextView, param);
    if (window.location.pathname !== path) {
      try {
        window.history.pushState(null, '', path);
      } catch {}
    }

    const apply = () => {
      setRoute({ view: nextView, param });
      window.scrollTo({ top: 0 });
    };
    const doc = document as Document & {
      startViewTransition?: (cb: () => void) => unknown;
    };
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (typeof doc.startViewTransition === 'function' && !prefersReduced) {
      try {
        doc.startViewTransition(apply);
        return;
      } catch {}
    }
    apply();
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(SIDEBAR_STORAGE_KEY, sidebarCollapsed ? '1' : '0');
    } catch {}
  }, [sidebarCollapsed]);

  // Sync route on browser back/forward and set readable page titles
  useEffect(() => {
    const handlePop = () => {
      setRoute(parseRoute(window.location.pathname, window.location.search));
    };
    window.addEventListener('popstate', handlePop);
    return () => window.removeEventListener('popstate', handlePop);
  }, []);

  useEffect(() => {
    const { nav, brand } = translations[settings.language];
    const pageTitle =
      isListView(view) && routeParam !== null
        ? getFacetLabel(LIST_CONFIG[view].facet, routeParam, settings.language)
        : nav[view];
    document.title = `${pageTitle} — ${brand}`;
    if (window.location.pathname === '/' || window.location.search.includes('view=')) {
      const url = new URL(window.location.href);
      url.searchParams.delete('view');
      try {
        window.history.replaceState(null, '', buildPath(view, routeParam) + url.search + url.hash);
      } catch {}
    }
  }, [view, routeParam, settings.language]);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), TOAST_MS);
    return () => window.clearTimeout(id);
  }, [toast]);

  // Apply theme & RTL/LTR document attributes cleanly
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('lang', settings.language);
    root.setAttribute('dir', settings.language === 'ar' ? 'rtl' : 'ltr');
    try {
      localStorage.setItem('amta-lang', settings.language);
    } catch {}

    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const applyTheme = () => {
      const dark = settings.theme === 'dark' || (settings.theme === 'system' && media.matches);
      root.classList.toggle('dark', dark);
      try {
        localStorage.setItem('amta-theme', dark ? 'dark' : 'light');
      } catch {}
    };
    applyTheme();
    media.addEventListener('change', applyTheme);
    return () => media.removeEventListener('change', applyTheme);
  }, [settings.language, settings.theme]);

  // Sync app icon badge with unread notifications
  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read && !n.dismissed).length,
    [notifications]
  );
  useEffect(() => {
    updateAppBadge(unreadCount);
  }, [unreadCount]);

  useEffect(() => {
    // Snoozed ones come back under the same id, and an older list must not close those.
    const done = new Set(notifications.filter((n) => n.read && !n.snoozedUntil).map((n) => n.id));
    if (done.size > 0) void closeShownNotifications((id) => id !== null && done.has(id));
  }, [notifications]);

  const dataVersionRef = useRef<string | null>(null);

  // Load initial data (offline-first cache hydration + server bootstrap)
  const loadBootstrap = useCallback(async () => {
    try {
      const cachedItems = await loadCachedItems();
      const cachedSettings = await loadCachedSettings();
      const cachedNotifs = await loadCachedNotifications();
      const cachedProfile = await loadCachedProfile();
      const pendingOps = await getPendingSyncOps();
      if (cachedProfile) setProfile({ ...EMPTY_PROFILE, ...cachedProfile });
      if (cachedItems.length > 0) setItems(cachedItems);
      if (cachedSettings) setSettings(cachedSettings);
      if (cachedNotifs.length > 0) setNotifications(cachedNotifs);
      setPendingSyncCount(pendingOps.length);

      const auth = await apiFetch<AuthStatus>('/api/auth/status');
      setAuthStatus(auth);
      if (auth.protected && !auth.authenticated) {
        setBootLoading(false);
        return;
      }

      const data = await apiFetch<BootstrapData>('/api/bootstrap');

      dataVersionRef.current = data.dataVersion;
      setItems(data.items);
      setSettings(data.settings);
      setNotifications(data.notifications);
      setProfile(data.profile);
      if (Array.isArray(data.devices)) setDevices(data.devices);
      setVapidPublicKey(data.vapidPublicKey);
      setAiConfigured(data.aiConfigured);

      await saveCachedItems(data.items);
      await saveCachedSettings(data.settings);
      await saveCachedNotifications(data.notifications);
      await saveCachedProfile(data.profile);

      // Silently reconcile any existing browser push subscription (never prompts)
      void reconcilePushSubscription(data.settings.language);
      void registerBackgroundSync();

      // Deep-link item open (?item=...)
      const params = new URLSearchParams(window.location.search);
      const itemParam = params.get('item');
      if (itemParam) {
        const found = data.items.find((i) => i.id === itemParam);
        if (found) {
          setEditingItem(found);
          setQuickAddOpen(true);
        }
      }
    } catch {
      // Offline or unreachable — hydrated cache remains active
    } finally {
      setBootLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBootstrap();
  }, [loadBootstrap]);

  // The server says the session has ended.
  useEffect(() => {
    const lock = () => setAuthStatus((prev) => ({ ...prev, authenticated: false }));
    window.addEventListener('amta-locked', lock);
    return () => window.removeEventListener('amta-locked', lock);
  }, []);

  // Offline sync replay
  const flushSyncQueue = useCallback(async () => {
    if (!navigator.onLine) return;
    const ops = await getPendingSyncOps();
    setPendingSyncCount(ops.length);
    if (ops.length === 0) return;

    try {
      const sendBatch = async (operations: typeof ops) => {
        const reply = await apiFetch<{
          processedOpIds: string[];
          items: ScheduleItem[];
          settings: AppSettings;
          notifications: NotificationItem[];
        }>('/api/sync', {
          method: 'POST',
          body: JSON.stringify({ operations }),
        });
        await clearSyncOps(reply.processedOpIds);
        return reply;
      };
      // Small batches, so a large change never exceeds what the server accepts at once.
      let res = await sendBatch(ops.slice(0, SYNC_BATCH));
      for (let i = SYNC_BATCH; i < ops.length; i += SYNC_BATCH) {
        res = await sendBatch(ops.slice(i, i + SYNC_BATCH));
      }
      const remaining = await getPendingSyncOps();
      setPendingSyncCount(remaining.length);
      setItems(res.items);
      setSettings(res.settings);
      setNotifications(res.notifications);
      await saveCachedItems(res.items);
      await saveCachedSettings(res.settings);
      await saveCachedNotifications(res.notifications);
    } catch {}
  }, []);

  useEffect(() => {
    if (isOnline && authStatus.authenticated) {
      void flushSyncQueue();
    }
  }, [isOnline, authStatus.authenticated, flushSyncQueue]);

  useLiveRefresh<BootstrapData>({
    enabled: authStatus.authenticated && !bootLoading,
    versionRef: dataVersionRef,
    sendPending: async () => {
      await flushSyncQueue();
      return (await getPendingSyncOps()).length === 0;
    },
    onData: (data) => {
      setProfile(data.profile);
      setItems(data.items);
      setSettings(data.settings);
      setNotifications(data.notifications);
      void saveCachedItems(data.items);
      void saveCachedSettings(data.settings);
      void saveCachedNotifications(data.notifications);
      void saveCachedProfile(data.profile);
    },
  });

  // Service worker messages & safe update banner
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;

    const onMessage = (event: MessageEvent) => {
      if (!event.data) return;
      if (event.data.type === 'AMTA_IS_INSTALLED_APP') {
        event.ports[0]?.postMessage(window.matchMedia('(display-mode: browser)').matches === false);
      }
      if (event.data.type === 'AMTA_TRIGGER_SYNC') {
        void flushSyncQueue();
      }
      if (event.data.type === 'AMTA_NOTIFICATION_RECEIVED') {
        // The service worker holds the system banner back in this case, so the app shows its own.
        const { kind, priority, notificationId, suppressIfActive } = event.data.payload ?? {};
        const showHere = Boolean(suppressIfActive) && document.hasFocus();
        if (showHere && settings.notifications.soundsEnabled !== false) {
          playNotificationSound(getNotificationSound(kind, priority));
        }
        void apiFetch<{ notifications: NotificationItem[] }>('/api/notifications?limit=60')
          .then((res) => {
            setNotifications(res.notifications);
            void saveCachedNotifications(res.notifications);
            // The push may have its details hidden, so take them from the server's list.
            const full = res.notifications.find((n) => n.id === notificationId);
            if (showHere && full) setArrived(full);
          })
          .catch(() => {});
      }
      if (event.data.type === 'AMTA_NOTIFICATION_OPEN' && event.data.notificationId) {
        const openedId = event.data.notificationId;
        setNotifications((prev) => prev.map((n) => (n.id === openedId ? { ...n, read: true } : n)));
      }
      if (event.data.type === 'AMTA_NOTIFICATION_OPEN' && event.data.itemId) {
        const target = items.find((i) => i.id === event.data.itemId);
        if (target) {
          setEditingItem(target);
          setQuickAddOpen(true);
        }
      }
      if (event.data.type === 'AMTA_SW_ERROR' && event.data.message) {
        void apiFetch('/api/telemetry/sw-error', {
          method: 'POST',
          body: JSON.stringify({
            message: String(event.data.message),
            source: String(event.data.source || 'push-sw'),
          }),
        }).catch(() => {});
      }
      if (event.data.type === 'AMTA_PUSH_RESUBSCRIBE_NEEDED') {
        void reconcilePushSubscription(settings.language);
      }
    };
    navigator.serviceWorker.addEventListener('message', onMessage);

    return () => {
      navigator.serviceWorker.removeEventListener('message', onMessage);
    };
  }, [flushSyncQueue, items, settings.language, settings.notifications.soundsEnabled]);

  // Real-time Server-Sent Events stream (with fetch streaming when passcode Bearer token is active)
  const refreshDevices = useCallback(async () => {
    try {
      const res = await apiFetch<{ devices: PushDeviceRecord[] }>('/api/push/devices');
      setDevices(res.devices);
    } catch {}
  }, []);

  useEffect(() => {
    if (!isOnline || !authStatus.authenticated || bootLoading) {
      setIsRealtimeConnected(false);
      return;
    }

    const token = getSessionToken();
    const controller = new AbortController();
    let eventSource: EventSource | null = null;

    const handleSSEEvent = (type: string, rawData: string) => {
      try {
        const parsed = JSON.parse(rawData) as { payload?: Record<string, unknown> };
        if (type === 'notification:created' && parsed.payload?.notification) {
          const incoming = parsed.payload.notification as NotificationItem;
          setNotifications((prev) => {
            if (prev.some((n) => n.id === incoming.id)) {
              return prev.map((n) => (n.id === incoming.id ? incoming : n));
            }
            const next = [incoming, ...prev];
            void saveCachedNotifications(next);
            return next;
          });
        } else if (type === 'notification:updated' && parsed.payload?.notification) {
          const updated = parsed.payload.notification as NotificationItem;
          setNotifications((prev) => {
            const next = prev.map((n) => (n.id === updated.id ? updated : n));
            void saveCachedNotifications(next);
            return next;
          });
        } else if (type === 'notification:read-all') {
          setNotifications((prev) => {
            const next = prev.map((n) => ({ ...n, read: true }));
            void saveCachedNotifications(next);
            return next;
          });
        } else if (type === 'notification:cleared') {
          setNotifications([]);
          void saveCachedNotifications([]);
        } else if (type === 'devices:updated') {
          void refreshDevices();
        }
      } catch {}
    };

    if (token) {
      // Authenticated mode: pass Bearer token via header (never in URL query strings)
      const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
      const devId = getClientDeviceId();
      if (devId) headers['X-Amta-Device-Id'] = devId;

      fetch('/api/events', { headers, signal: controller.signal })
        .then(async (res) => {
          if (!res.ok || !res.body) return;
          setIsRealtimeConnected(true);
          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';
          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const blocks = buffer.split('\n\n');
            buffer = blocks.pop() || '';
            for (const block of blocks) {
              const lines = block.split('\n');
              let evtType = 'message';
              let data = '';
              for (const line of lines) {
                if (line.startsWith('event:')) evtType = line.slice(6).trim();
                if (line.startsWith('data:')) data += line.slice(5).trim();
              }
              if (data) handleSSEEvent(evtType, data);
            }
          }
        })
        .catch(() => {})
        .finally(() => setIsRealtimeConnected(false));
    } else if (typeof EventSource !== 'undefined') {
      eventSource = new EventSource('/api/events');
      eventSource.onopen = () => setIsRealtimeConnected(true);
      eventSource.onerror = () => setIsRealtimeConnected(false);
      for (const evtName of [
        'notification:created',
        'notification:updated',
        'notification:read-all',
        'notification:cleared',
        'badge:update',
        'devices:updated',
      ]) {
        eventSource.addEventListener(evtName, (evt) => {
          handleSSEEvent(evtName, (evt as MessageEvent).data);
        });
      }
    }

    return () => {
      controller.abort();
      eventSource?.close();
      setIsRealtimeConnected(false);
    };
  }, [isOnline, authStatus.authenticated, bootLoading, refreshDevices]);

  // Global keyboard shortcuts (Cmd/Ctrl+K search, Cmd/Ctrl+B sidebar, Q Quick Add)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        target?.isContentEditable;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        setSidebarCollapsed((prev) => !prev);
      } else if (!isInput && !e.metaKey && !e.ctrlKey && !e.altKey && e.key.toLowerCase() === 'q') {
        e.preventDefault();
        setEditingItem(null);
        setPrefillDate(selectedDate);
        setPrefillTime(null);
        setQuickAddOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedDate]);

  // CRUD handlers (optimistic + offline-queued)
  const handleSaveItem = async (item: ScheduleItem, isEdit: boolean) => {
    const actuallyExists = isEdit && items.some((i) => i.id === item.id);
    // Build on the latest state: several saves can run in a row before the next render.
    setItems((prev) =>
      actuallyExists ? prev.map((i) => (i.id === item.id ? item : i)) : [item, ...prev]
    );
    await upsertCachedItem(item);

    const queueOp = async () => {
      const op: SyncOperation = {
        opId: `op-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        entity: 'item',
        action: actuallyExists ? 'update' : 'create',
        entityId: item.id,
        payload: item,
        timestamp: item.updatedAt,
      };
      await enqueueSyncOp(op);
      const pending = await getPendingSyncOps();
      setPendingSyncCount(pending.length);
    };

    if (!navigator.onLine) {
      await queueOp();
      showToast(translations[settings.language].settings.saved);
      return;
    }

    try {
      const res = actuallyExists
        ? await apiFetch<{ item: ScheduleItem }>(`/api/items/${encodeURIComponent(item.id)}`, {
            method: 'PATCH',
            body: JSON.stringify(item),
          })
        : await apiFetch<{ item: ScheduleItem }>('/api/items', {
            method: 'POST',
            body: JSON.stringify(item),
          });
      setItems((prev) => {
        const next = actuallyExists
          ? prev.map((i) => (i.id === res.item.id ? res.item : i))
          : prev.map((i) => (i.id === item.id ? res.item : i));
        void saveCachedItems(next);
        return next;
      });
      showToast(translations[settings.language].settings.saved);
    } catch {
      await queueOp();
      showToast(translations[settings.language].settings.saved);
    }
  };

  /** The item as it was before it was last ticked, for the popup's undo. */
  const beforeDoneRef = useRef<ScheduleItem | null>(null);

  /** `date` is the ticked day of a repeating item. */
  const handleToggleComplete = async (item: ScheduleItem, date?: string) => {
    const today = getZonedNow(settings.timezone).date;
    const updated = toggleDone(item, today, new Date().toISOString(), date);
    const newlyDone =
      (updated.status === 'completed' && item.status !== 'completed') ||
      (updated.completedDates?.length ?? 0) > (item.completedDates?.length ?? 0);
    await handleSaveItem(updated, true);
    if (newlyDone) {
      beforeDoneRef.current = item;
      setCompletedItemFeedback(updated);
    }
  };

  const handlePauseItem = async (item: ScheduleItem, resumeDate: string | null) => {
    await handleSaveItem(
      { ...item, status: 'paused', resumeDate, updatedAt: new Date().toISOString() },
      true
    );
  };

  const handleResumeItem = async (item: ScheduleItem) => {
    await handleSaveItem(
      { ...item, status: 'scheduled', resumeDate: null, updatedAt: new Date().toISOString() },
      true
    );
  };

  const handleSaveCompletionFeedback = async (
    completed: ScheduleItem,
    reflectionNote: string | null,
    followUps: FollowUpDraft[]
  ) => {
    const isAr = settings.language === 'ar';
    const nowIso = new Date().toISOString();

    if (reflectionNote) {
      const stamp = getZonedNow(settings.timezone).date;
      const prefix = isAr ? `[ملاحظة إتمام ${stamp}]` : `[Done ${stamp}]`;
      const nextNotes = completed.notes
        ? `${completed.notes}\n${prefix} ${reflectionNote}`
        : `${prefix} ${reflectionNote}`;
      await handleSaveItem({ ...completed, notes: nextNotes, updatedAt: nowIso }, true);
    }

    for (const fu of followUps) {
      const newItem: ScheduleItem = {
        id:
          typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `fu-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: fu.title,
        type: fu.type,
        category: completed.category,
        priority: completed.priority,
        status: 'scheduled',
        date: fu.date,
        startTime: null,
        durationMinutes: 0,
        person: completed.person,
        organization: completed.organization,
        notes: isAr
          ? `متابعة بعد: ${completed.title}`
          : `Follow-up from: ${completed.title}`,
        reminders: fu.date ? [0] : [],
        recurrence: { frequency: 'none', interval: 1 },
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await handleSaveItem(newItem, false);
    }

    if (followUps.length > 0) {
      showToast(
        isAr
          ? `تم حفظ الملاحظات وإضافة ${followUps.length} مهام جديدة`
          : `Saved & added ${followUps.length} follow-up${followUps.length === 1 ? '' : 's'}`
      );
    } else if (reflectionNote) {
      showToast(isAr ? 'تم حفظ ملاحظة الإنجاز' : 'Outcome note saved');
    }
  };

  /** Applies many item changes at once. Items marked `deleted` are removed. */
  const applyBulkChange = async (changed: ScheduleItem[]) => {
    const byId = new Map(changed.map((i) => [i.id, i]));
    setItems((prev) => {
      const known = new Set(prev.map((i) => i.id));
      const next = [
        ...changed.filter((i) => !known.has(i.id)),
        ...prev.map((i) => byId.get(i.id) ?? i),
      ].filter((i) => !i.deleted);
      void saveCachedItems(next);
      return next;
    });
    // Everything goes through the sync queue: one request online, and nothing lost offline.
    await enqueueSyncOp(
      ...changed.map((item) => ({
        opId: `op-${item.updatedAt}-${item.id}`,
        entity: 'item' as const,
        action: item.deleted ? ('delete' as const) : ('update' as const),
        entityId: item.id,
        payload: item,
        timestamp: item.updatedAt,
      }))
    );
    setPendingSyncCount((await getPendingSyncOps()).length);
    await flushSyncQueue();
  };

  const bulkChangeWithUndo = (
    selected: ScheduleItem[],
    change: (now: string, item: ScheduleItem) => Partial<ScheduleItem>,
    message: string
  ) => {
    const now = new Date().toISOString();
    const applied = applyBulkChange(selected.map((i) => ({ ...i, ...change(now, i), updatedAt: now })));
    showToast(message, () => {
      // Wait for the first change to reach the server, otherwise it could land after the undo.
      void applied.then(() => {
        const restoredAt = new Date().toISOString();
        return applyBulkChange(
          selected.map((i) => ({ ...i, deleted: false, updatedAt: restoredAt }))
        );
      });
    });
  };

  /** Moves items to the trash after asking. Resolves to false when the user changes their mind. */
  const handleRemoveItems = async (selected: ScheduleItem[]): Promise<boolean> => {
    const isAr = settings.language === 'ar';
    const count = selected.length;
    const repeats = selected.some((i) => i.recurrence.frequency !== 'none');
    const confirmed = await askConfirm({
      title:
        count === 1
          ? isAr
            ? `حذف "${selected[0].title}"؟`
            : `Delete "${selected[0].title}"?`
          : isAr
            ? `حذف العناصر المحددة (${count})؟`
            : `Delete ${count} items?`,
      body: [
        repeats && (isAr ? 'سيُحذف كل تكرار للعناصر المتكررة.' : 'Repeating items lose all their repeats.'),
        isAr
          ? `يمكنك الاستعادة من سلة المهملات خلال ${TRASH_DAYS} أيام، ثم يصبح الحذف نهائياً.`
          : `You can restore from the trash for ${TRASH_DAYS} days. After that it is gone for good.`,
      ]
        .filter(Boolean)
        .join(' '),
      confirmLabel: isAr ? 'حذف' : 'Delete',
    });
    if (!confirmed) return false;
    bulkChangeWithUndo(
      selected,
      () => ({ deleted: true }),
      isAr ? 'نُقل إلى سلة المهملات' : 'Moved to trash'
    );
    return true;
  };

  const handleRestoreItem = (item: ScheduleItem) => {
    // The newest change wins on the server, so stay ahead of the delete even if this clock is behind.
    const restoredAt = new Date(Math.max(Date.now(), Date.parse(item.updatedAt) + 1)).toISOString();
    return applyBulkChange([{ ...item, deleted: false, updatedAt: restoredAt }]);
  };

  const handleBulkComplete = (selected: ScheduleItem[]) =>
    bulkChangeWithUndo(
      selected,
      (now, item) => toggleDone(item, getZonedNow(settings.timezone).date, now),
      settings.language === 'ar' ? `تم الإنجاز: ${selected.length}` : `Marked done: ${selected.length}`
    );

  const handleCancelItem = async (item: ScheduleItem) => {
    const updated: ScheduleItem = {
      ...item,
      status: 'cancelled',
      updatedAt: new Date().toISOString(),
    };
    await handleSaveItem(updated, true);
  };

  const handleReschedule = async (
    itemId: string,
    newDate: string,
    newStartTime: string | null,
    newDuration?: number
  ) => {
    const existing = items.find((i) => i.id === itemId);
    if (!existing) return;
    const startTime = newStartTime ?? existing.startTime;
    await handleSaveItem(
      {
        ...existing,
        date: newDate,
        startTime,
        durationMinutes: newDuration ?? existing.durationMinutes,
        allDay: newStartTime === null && !existing.startTime ? existing.allDay : false,
        updatedAt: new Date().toISOString(),
      },
      true
    );
    const isAr = settings.language === 'ar';
    const when = [
      formatDateLabel(newDate, settings.language, { weekday: 'short', month: 'short' }),
      formatTimeDisplay(startTime, settings.language),
    ]
      .filter(Boolean)
      .join(' · ');
    const repeats = existing.recurrence.frequency !== 'none';
    const message = isAr
      ? `${repeats ? 'نُقلت كل التكرارات إلى' : 'نُقل إلى'} ${when}`
      : `${repeats ? 'Moved all repeats to' : 'Moved to'} ${when}`;
    showToast(message, () => {
      void handleSaveItem({ ...existing, updatedAt: new Date().toISOString() }, true);
    });
  };

  const handleUpdateSettings = async (partial: Partial<AppSettings>) => {
    const merged: AppSettings = {
      ...settings,
      ...partial,
      workingHours: { ...settings.workingHours, ...(partial.workingHours || {}) },
      notifications: {
        ...settings.notifications,
        ...(partial.notifications || {}),
        channels: {
          ...settings.notifications.channels,
          ...(partial.notifications?.channels || {}),
        },
      },
      customOptions: partial.customOptions
        ? {
            types: partial.customOptions.types ?? settings.customOptions?.types ?? [],
            categories:
              partial.customOptions.categories ?? settings.customOptions?.categories ?? [],
            priorities:
              partial.customOptions.priorities ?? settings.customOptions?.priorities ?? [],
          }
        : settings.customOptions,
      updatedAt: new Date().toISOString(),
    };
    setSettings(merged);
    await saveCachedSettings(merged);

    if (!navigator.onLine) {
      await enqueueSyncOp({
        opId: `op-settings-${Date.now()}`,
        entity: 'settings',
        action: 'update',
        entityId: 'settings',
        payload: partial,
        timestamp: merged.updatedAt,
      });
      setPendingSyncCount((await getPendingSyncOps()).length);
      return;
    }

    try {
      const res = await apiFetch<{ settings: AppSettings }>('/api/settings', {
        method: 'PUT',
        body: JSON.stringify(partial),
      });
      setSettings(res.settings);
      await saveCachedSettings(res.settings);
    } catch {
      await enqueueSyncOp({
        opId: `op-settings-${Date.now()}`,
        entity: 'settings',
        action: 'update',
        entityId: 'settings',
        payload: partial,
        timestamp: merged.updatedAt,
      });
      setPendingSyncCount((await getPendingSyncOps()).length);
    }
  };

  // Notification center actions
  const handleMarkRead = async (id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
    try {
      await apiFetch(`/api/notifications/${encodeURIComponent(id)}/read`, { method: 'POST' });
    } catch {}
  };

  const handleMarkAllRead = async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    try {
      await apiFetch('/api/notifications/read-all', { method: 'POST' });
    } catch {}
  };

  const handleRemoveAllNotifications = async () => {
    const isAr = settings.language === 'ar';
    const confirmed = await askConfirm({
      title: isAr ? 'حذف كل الإشعارات؟' : 'Remove all notifications?',
      body: isAr
        ? 'تُمسح القائمة كلها، ومعها التذكيرات المؤجلة. لا يمكن التراجع.'
        : 'Clears the whole list, including snoozed reminders. This cannot be undone.',
      confirmLabel: isAr ? 'حذف الكل' : 'Remove all',
    });
    if (!confirmed) return;
    void closeShownNotifications(() => true);
    setNotifications([]);
    void saveCachedNotifications([]);
    try {
      await apiFetch('/api/notifications/dismiss-all', { method: 'POST' });
    } catch {}
  };

  const handleSnooze = async (id: string, minutes: number) => {
    const snoozedUntil = new Date(Date.now() + minutes * 60_000).toISOString();
    void closeShownNotifications((shownId) => shownId === id);
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, read: true, snoozedUntil } : n))
    );
    try {
      await apiFetch(`/api/notifications/${encodeURIComponent(id)}/snooze`, {
        method: 'POST',
        body: JSON.stringify({ minutes }),
      });
    } catch {}
  };

  const handleDismissNotification = async (id: string) => {
    setNotifications((prev) => prev.filter((n) => n.id !== id));
    void closeShownNotifications((shownId) => shownId === id);
    try {
      await apiFetch(`/api/notifications/${encodeURIComponent(id)}/dismiss`, { method: 'POST' });
    } catch {}
  };

  const handleAckNotification = async (id: string, event: 'opened' | 'acknowledged') => {
    try {
      await apiFetch(`/api/notifications/${encodeURIComponent(id)}/ack`, {
        method: 'POST',
        body: JSON.stringify({ event }),
      });
    } catch {}
  };

  const handleRemoveDevice = async (id: string) => {
    const isAr = settings.language === 'ar';
    const confirmed = await askConfirm({
      title: isAr ? 'إزالة هذا الجهاز؟' : 'Remove this device?',
      body: isAr ? 'لن تصله التذكيرات بعد الآن.' : 'It will stop getting reminders.',
      confirmLabel: isAr ? 'إزالة' : 'Remove',
    });
    if (!confirmed) return;
    try {
      await apiFetch(`/api/push/devices/${encodeURIComponent(id)}`, { method: 'DELETE' });
      setDevices((prev) => prev.filter((d) => d.id !== id));
      showToast(settings.language === 'ar' ? 'تمت إزالة الجهاز' : 'Device removed');
    } catch {}
  };

  const handleRenameDevice = async (id: string, deviceName: string) => {
    try {
      const res = await apiFetch<{ device: PushDeviceRecord }>(
        `/api/push/devices/${encodeURIComponent(id)}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ deviceName }),
        }
      );
      setDevices((prev) => prev.map((d) => (d.id === id ? res.device : d)));
    } catch {}
  };

  const effectiveCustomOptions = useMemo(() => {
    const dedupe = (base: string[], builtin: readonly string[], fromItems: string[]) => {
      const seen = new Set(builtin.map((b) => b.toLowerCase()));
      const out: string[] = [];
      for (const raw of [...base, ...fromItems]) {
        const clean = raw?.trim();
        if (!clean) continue;
        const key = clean.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(clean);
      }
      return out;
    };
    return {
      types: dedupe(
        settings.customOptions?.types || [],
        ITEM_TYPES,
        items.filter((i) => !i.deleted).map((i) => i.type)
      ),
      categories: dedupe(
        settings.customOptions?.categories || [],
        ITEM_CATEGORIES,
        items.filter((i) => !i.deleted).map((i) => i.category)
      ),
      priorities: dedupe(
        settings.customOptions?.priorities || [],
        ITEM_PRIORITIES,
        items.filter((i) => !i.deleted).map((i) => i.priority)
      ),
    };
  }, [settings.customOptions, items]);

  const handleAddCustomOption = useCallback(
    (field: 'types' | 'categories' | 'priorities', rawValue: string) => {
      const clean = rawValue.trim().slice(0, 48);
      if (!clean) return;
      const existing = effectiveCustomOptions[field];
      if (existing.some((v) => v.toLowerCase() === clean.toLowerCase())) return;
      void handleUpdateSettings({
        customOptions: {
          ...effectiveCustomOptions,
          [field]: [...existing, clean],
        },
      });
    },
    [effectiveCustomOptions, settings]
  );

  const handleRemoveCustomOption = useCallback(
    async (field: 'types' | 'categories' | 'priorities', rawValue: string) => {
      const isAr = settings.language === 'ar';
      const confirmed = await askConfirm({
        title: isAr ? `حذف "${rawValue}"؟` : `Delete "${rawValue}"?`,
        body: isAr ? 'ستختفي من قائمة الاختيارات.' : 'It disappears from the list of choices.',
        confirmLabel: isAr ? 'حذف' : 'Delete',
      });
      if (!confirmed) return;
      const target = rawValue.trim().toLowerCase();
      void handleUpdateSettings({
        customOptions: {
          ...effectiveCustomOptions,
          [field]: effectiveCustomOptions[field].filter((v) => v.toLowerCase() !== target),
        },
      });
    },
    [effectiveCustomOptions, settings]
  );

  // Renaming touches many items at once, so it goes through the sync queue as one batch.
  // That keeps it to a single request and makes it work offline.
  const handleRenameValue = async (listView: ListView, from: string, to: string) => {
    const { facet, customField } = LIST_CONFIG[listView];
    const nowIso = new Date().toISOString();
    const changed = new Map(
      renameFacetValue(items, facet, from, to, nowIso).map((i) => [i.id, i] as const)
    );
    const nextItems = items.map((i) => changed.get(i.id) ?? i);
    setItems(nextItems);
    await saveCachedItems(nextItems);

    if (customField) {
      const customOptions = {
        ...effectiveCustomOptions,
        [customField]: effectiveCustomOptions[customField].map((v) => (sameValue(v, from) ? to : v)),
      };
      const nextSettings = { ...settings, customOptions, updatedAt: nowIso };
      setSettings(nextSettings);
      await saveCachedSettings(nextSettings);
      await enqueueSyncOp({
        opId: `op-settings-${crypto.randomUUID()}`,
        entity: 'settings',
        action: 'update',
        entityId: 'settings',
        payload: { customOptions },
        timestamp: nowIso,
      });
    }
    await enqueueSyncOp(
      ...[...changed.values()].map((item) => ({
        opId: `op-rename-${crypto.randomUUID()}`,
        entity: 'item' as const,
        action: 'update' as const,
        entityId: item.id,
        payload: { [facet]: to, updatedAt: item.updatedAt },
        timestamp: item.updatedAt,
      }))
    );
    setPendingSyncCount((await getPendingSyncOps()).length);
    await flushSyncQueue();

    showToast(
      settings.language === 'ar'
        ? `تمت إعادة التسمية (${changed.size} من العناصر)`
        : `Renamed (${changed.size} item${changed.size === 1 ? '' : 's'} updated)`
    );
  };

  // Items on hold come back by themselves on their resume date, also when the app stays open overnight.
  useEffect(() => {
    const resumeDue = () => {
      const today = getZonedNow(settings.timezone).date;
      const nowIso = new Date().toISOString();
      const due = items.flatMap((i) => resumeIfDue(i, today, nowIso) ?? []);
      if (due.length > 0) void applyBulkChange(due);
    };
    resumeDue();
    const timer = setInterval(resumeDue, 60_000);
    return () => clearInterval(timer);
  }, [items, settings.timezone]);

  const handleShareSummary = async () => {
    const isAr = settings.language === 'ar';
    const todayOccs = getOccurrencesForDate(items, selectedDate, false).filter(
      (o) => o.status === 'scheduled'
    );
    const title = isAr ? `جدول أمتى (${selectedDate})` : `Amta schedule (${selectedDate})`;
    const lines = todayOccs.map(
      (o) => `• ${o.startTime ? `${o.startTime} — ` : ''}${o.item.title}`
    );
    const text =
      lines.length > 0
        ? `${title}\n${lines.join('\n')}`
        : isAr
          ? `${title}\nيومك متاح بالكامل.`
          : `${title}\nWide open today.`;
    const result = await shareTextContent(title, text);
    if (result === 'shared') {
      showToast(isAr ? 'تمت المشاركة' : 'Schedule shared');
    } else if (result === 'copied') {
      showToast(isAr ? 'تم نسخ ملخص اليوم' : 'Summary copied to clipboard');
    }
  };

  const handleTestNotification = async () => {
    try {
      const res = await apiFetch<{ notification: NotificationItem }>('/api/notifications/test', {
        method: 'POST',
      });
      setNotifications((prev) =>
        prev.some((n) => n.id === res.notification.id) ? prev : [res.notification, ...prev]
      );
      showToast(res.notification.title);
    } catch {
      showToast('Could not send test notification');
    }
  };

  const handleUnlock = async (passcode: string): Promise<boolean> => {
    try {
      const res = await apiFetch<{ token: string }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ passcode }),
      });
      setSessionToken(res.token);
      const openApp = await diveIntoApp();
      try {
        setAuthStatus((prev) => ({ ...prev, authenticated: true }));
        await loadBootstrap();
      } finally {
        openApp();
      }
      return true;
    } catch {
      return false;
    }
  };

  const handleLogIn = async (email: string, password: string): Promise<void> => {
    await apiFetch('/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
    const previous = await loadCachedProfile();
    if (previous?.email && previous.email.toLowerCase() !== email.trim().toLowerCase()) {
      await forgetDeviceData();
    }
    // The schedule loads while the login page is out of sight.
    const openApp = await diveIntoApp();
    try {
      await loadBootstrap();
    } finally {
      openApp();
    }
  };

  /** Clears this device's copy of the account, on screen and in storage. */
  const forgetDeviceData = async (): Promise<void> => {
    await clearOfflineData();
    setItems([]);
    setNotifications([]);
    setArrived(null);
    void closeShownNotifications(() => true);
    updateAppBadge(0);
    setDevices([]);
    setProfile(EMPTY_PROFILE);
    setPendingSyncCount(0);
  };

  const handleLogOut = async (): Promise<void> => {
    const isAr = lang === 'ar';
    const unsent = (await getPendingSyncOps()).length;
    const confirmed = await askConfirm({
      title: isAr ? 'تسجيل الخروج؟' : 'Log out?',
      body:
        unsent > 0
          ? isAr
            ? `لم تُرسل بعد تغييرات عددها ${unsent}، وستُفقد إن خرجت الآن.`
            : `${unsent} changes are not sent yet. They are lost if you log out now.`
          : isAr
            ? 'يبقى جدولك محفوظاً في حسابك، ولن تصل التذكيرات إلى هذا الجهاز.'
            : 'Your schedule stays in your account. This device stops getting reminders.',
      confirmLabel: isAr ? 'خروج' : 'Log out',
    });
    if (!confirmed) return;
    try {
      await unsubscribeDeviceFromPush();
      await apiFetch('/api/auth/logout', { method: 'POST', body: '{}' });
    } catch {
      showToast(isAr ? 'تعذّر الخروج. تحقق من الاتصال.' : 'Could not log out. Check your connection.');
      return;
    }
    const showLogin = await flyOutOfApp();
    try {
      await forgetDeviceData();
      setAuthStatus((prev) => ({ ...prev, authenticated: false }));
      switchView('today');
    } finally {
      showLogin();
    }
  };

  const openQuickAdd = (date?: string, time?: string) => {
    setEditingItem(null);
    setPrefillDate(date || selectedDate);
    setPrefillTime(time || null);
    setQuickAddOpen(true);
  };

  const openEditItem = (item: ScheduleItem) => {
    setEditingItem(item);
    setPrefillDate(null);
    setPrefillTime(null);
    setQuickAddOpen(true);
  };


  const lang = settings.language;
  const t = translations[lang];

  if (bootLoading) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-canvas">
        <AmtaLoader lang={lang} size={128} />
      </div>
    );
  }

  if (authStatus.mode === 'account' && !authStatus.authenticated) {
    return (
      <LoginScreen
        lang={lang}
        onLogIn={handleLogIn}
        onToggleLanguage={() =>
          setSettings((prev) => ({ ...prev, language: prev.language === 'en' ? 'ar' : 'en' }))
        }
      />
    );
  }

  if (authStatus.protected && !authStatus.authenticated) {
    return <LockScreen lang={lang} onUnlock={handleUnlock} />;
  }

  const navItems: SidebarNavItem[] = [
    { id: 'today', label: t.nav.today, icon: Sunrise },
    { id: 'calendar', label: t.nav.calendar, icon: Calendar },
    { id: 'tasks', label: t.nav.tasks, icon: CheckSquare },
    { id: 'assistant', label: t.nav.assistant, icon: MessageCircle },
    { id: 'settings', label: t.nav.settings, icon: Settings },
  ];

  const sidebarGroups: SidebarNavItem[][] = [
    navItems.filter((item) => item.id !== 'settings'),
    [
      { id: 'types', label: t.nav.types, icon: Shapes },
      { id: 'categories', label: t.nav.categories, icon: Tag },
      { id: 'priorities', label: t.nav.priorities, icon: Flag },
      { id: 'people', label: t.nav.people, icon: Users },
    ],
    [
      { id: 'trash', label: t.nav.trash, icon: Trash2 },
      { id: 'help', label: t.nav.help, icon: BookOpen },
      ...navItems.filter((item) => item.id === 'settings'),
      { id: 'about', label: t.nav.about, icon: Info },
    ],
  ];

  /** Bottom tabs on phones, with Today in the middle. */
  const mobileTabs = (['calendar', 'tasks', 'today', 'assistant', 'settings'] as const).map(
    (id) => navItems.find((item) => item.id === id)!
  );

  /** Next or previous page in the given order. Stops at both ends. */
  const stepThrough = (pages: SidebarNavItem[], direction: 1 | -1) => {
    const next = pages[pages.findIndex((page) => page.id === view) + direction];
    if (next) switchView(next.id);
  };

  const isDarkEffective =
    settings.theme === 'dark' ||
    (settings.theme === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);

  return (
    <div className="flex min-h-[100dvh] bg-canvas text-ink">
      <Sidebar
        lang={lang}
        view={view}
        navGroups={sidebarGroups}
        unreadCount={unreadCount}
        profile={profile}
        isDark={isDarkEffective}
        collapsed={sidebarCollapsed}
        mobileOpen={mobileSidebarOpen}
        onToggleCollapsed={() => setSidebarCollapsed((prev) => !prev)}
        onCloseMobile={() => setMobileSidebarOpen(false)}
        onNavigate={switchView}
        onStep={(direction) => stepThrough(sidebarGroups.flat(), direction)}
        onQuickAdd={() => openQuickAdd(selectedDate)}
        onSearch={() => setSearchOpen(true)}
        onOpenNotifications={() => setNotifOpen(true)}
        onToggleLanguage={() => void handleUpdateSettings({ language: lang === 'en' ? 'ar' : 'en' })}
        onToggleTheme={() => void handleUpdateSettings({ theme: isDarkEffective ? 'light' : 'dark' })}
        onLogOut={authStatus.mode === 'account' ? () => void handleLogOut() : undefined}
      />

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col overflow-x-clip">
        {/* Compact Mobile Top Header (52px) */}
        <header className="sticky top-0 z-30 flex h-[52px] items-center justify-between border-b border-border-hair bg-surface/90 px-4 backdrop-blur-md md:hidden">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              aria-label={lang === 'ar' ? 'فتح القائمة' : 'Open menu'}
              aria-expanded={mobileSidebarOpen}
              className="-ms-2 flex h-10 w-10 items-center justify-center rounded-full text-ink-muted hover:bg-surface-subtle"
            >
              <Menu className="h-5 w-5" />
            </button>
            <AmtaLogo lang={lang} size={28} />
            <span className="font-title text-base font-semibold text-ink whitespace-nowrap">{t.brand}</span>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label={t.actions.search}
              className="flex h-10 w-10 items-center justify-center rounded-full text-ink-muted hover:bg-surface-subtle"
            >
              <Search className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setNotifOpen(true)}
              aria-label={t.notifications.title}
              className="relative flex h-10 w-10 items-center justify-center rounded-full text-ink-muted hover:bg-surface-subtle"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute end-1.5 top-1.5 text-[9px] font-bold text-sage tabular-nums">
                  {unreadCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => openQuickAdd(selectedDate)}
              aria-label={t.actions.quickAdd}
              className="btn-primary ms-1 flex h-9 w-9 items-center justify-center"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Offline Banner (only rendered when offline) */}
        {!isOnline && (
          <div className="flex items-center justify-center gap-2 border-b border-amber-warm/25 bg-amber-soft px-4 py-2 text-xs text-amber-warm">
            <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{t.settings.offlineMode}</span>
          </div>
        )}

        {/* Active View */}
        <SwipeablePage
          rtl={lang === 'ar'}
          onSwipe={(direction) => {
            const followTabs = hasBottomTabs && mobileTabs.some((tab) => tab.id === view);
            stepThrough(followTabs ? mobileTabs : sidebarGroups.flat(), direction);
          }}
          className={`flex-1 px-4 sm:px-6 md:px-10 ${
            view === 'assistant' || view === 'calendar'
              ? 'pt-3 pb-[calc(4.75rem+env(safe-area-inset-bottom))] md:py-6 keyboard:pb-2'
              : 'pt-5 pb-[calc(6rem+env(safe-area-inset-bottom))] md:py-8'
          }`}
        >
          {view === 'today' && (
            <TodayView
              items={items}
              settings={settings}
              selectedDate={selectedDate}
              onSelectDate={setSelectedDate}
              onOpenQuickAdd={openQuickAdd}
              onEditItem={openEditItem}
              onToggleComplete={(i, d) => void handleToggleComplete(i, d)}
              onJumpToCalendar={(d) => {
                setSelectedDate(d);
                switchView('calendar');
              }}
            />
          )}

          <Suspense
            fallback={
              <div className="flex items-center justify-center py-24">
                <AmtaLoader lang={lang} />
              </div>
            }
          >
            {view === 'calendar' && (
              <CalendarView
                items={items}
                settings={settings}
                anchorDate={selectedDate}
                onChangeAnchorDate={setSelectedDate}
                onOpenQuickAdd={openQuickAdd}
                onEditItem={openEditItem}
                onToggleComplete={(i, d) => void handleToggleComplete(i, d)}
                onReschedule={handleReschedule}
              />
            )}

            {view === 'tasks' && (
              <TasksView
                items={items}
                settings={settings}
                customOptions={effectiveCustomOptions}
                onOpenQuickAdd={() => openQuickAdd(selectedDate)}
                onEditItem={openEditItem}
                onToggleComplete={(i, d) => void handleToggleComplete(i, d)}
                onCancelItem={(i) => void handleCancelItem(i)}
                onPauseItem={(i, d) => void handlePauseItem(i, d)}
                onResumeItem={(i) => void handleResumeItem(i)}
                onBulkComplete={handleBulkComplete}
                onBulkRemove={handleRemoveItems}
              />
            )}

            {isListView(view) &&
              (routeParam === null ? (
                <FacetListView
                  key={view}
                  listView={view}
                  lang={lang}
                  timezone={settings.timezone}
                  items={items}
                  customOptions={effectiveCustomOptions}
                  onOpen={(value) => switchView(view, value)}
                  onAdd={(value) => {
                    const field = LIST_CONFIG[view].customField;
                    if (field) handleAddCustomOption(field, value);
                  }}
                  onRename={(from, to) => void handleRenameValue(view, from, to)}
                  onRemove={(value) => {
                    const field = LIST_CONFIG[view].customField;
                    if (field) void handleRemoveCustomOption(field, value);
                  }}
                  onNotify={showToast}
                />
              ) : (
                <TasksView
                  key={buildPath(view, routeParam)}
                  items={items}
                  settings={settings}
                  customOptions={effectiveCustomOptions}
                  scope={{
                    listView: view,
                    value: routeParam,
                    onBack: () => switchView(view),
                  }}
                  onOpenQuickAdd={() => openQuickAdd(selectedDate)}
                  onEditItem={openEditItem}
                  onToggleComplete={(i, d) => void handleToggleComplete(i, d)}
                  onCancelItem={(i) => void handleCancelItem(i)}
                  onPauseItem={(i, d) => void handlePauseItem(i, d)}
                  onResumeItem={(i) => void handleResumeItem(i)}
                onBulkComplete={handleBulkComplete}
                onBulkRemove={handleRemoveItems}
                />
              ))}

            {view === 'assistant' && (
              <AssistantView
                items={items}
                settings={settings}
                isOnline={isOnline}
                onAddSuggestedItem={(item) => handleSaveItem(item, false)}
                onReviewSuggestedItem={(item) => {
                  setEditingItem(item);
                  setPrefillDate(item.date);
                  setPrefillTime(item.startTime);
                  setQuickAddOpen(true);
                }}
              />
            )}

            {view === 'trash' && (
              <TrashView
                lang={lang}
                items={items}
                onRestore={handleRestoreItem}
                onConfirm={askConfirm}
                onNotify={showToast}
              />
            )}

            {view === 'profile' && (
              <ProfileView
                lang={lang}
                profile={profile}
                hasAccount={authStatus.mode === 'account'}
                onChange={(next) => {
                  setProfile(next);
                  void saveCachedProfile(next);
                }}
                onLogOut={() => void handleLogOut()}
                onNotify={showToast}
              />
            )}

            {view === 'help' && (
              <HelpView
                lang={lang}
                topicId={routeParam}
                onSelectTopic={(topic) => switchView('help', topic)}
                onNavigate={switchView}
              />
            )}

            {view === 'about' && <AboutView lang={lang} />}

            {view === 'settings' && (
              <SettingsView
                settings={settings}
                onUpdateSettings={handleUpdateSettings}
                vapidPublicKey={vapidPublicKey}
                pendingSyncCount={pendingSyncCount}
                isOnline={isOnline}
                devices={devices}
                onRefreshDevices={refreshDevices}
                onRemoveDevice={handleRemoveDevice}
                onRenameDevice={handleRenameDevice}
                onSyncNow={flushSyncQueue}
                onTestNotification={handleTestNotification}
                onShareSummary={handleShareSummary}
                onBackupImported={loadBootstrap}
                authStatus={authStatus}
                onPasscodeChanged={(token, isProtected) => {
                  setSessionToken(token);
                  setAuthStatus((prev) => ({
                    ...prev,
                    protected: isProtected,
                    authenticated: true,
                  }));
                }}
                onNotifyToast={showToast}
              />
            )}
          </Suspense>
        </SwipeablePage>
      </div>

      {/* Mobile Bottom Tab Bar (64px — total sticky 52+64 = 116px < 14% of 844px) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-0 inset-x-0 z-40 grid min-h-16 grid-cols-5 items-stretch border-t border-border-hair bg-surface/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)] md:hidden keyboard:hidden"
      >
        {mobileTabs.map((item) => {
          const Icon = item.icon;
          const active = view === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => switchView(item.id)}
              className={`flex h-16 flex-col items-center justify-center gap-0.5 transition-colors ${
                active ? 'text-sage' : 'text-ink-muted'
              }`}
            >
              <span
                className={`flex h-7 w-14 items-center justify-center rounded-full transition-colors duration-200 ${
                  active ? 'bg-sage-soft' : ''
                }`}
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="text-[11px] font-medium whitespace-nowrap">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Modals & Drawers */}
      <QuickAddModal
        open={quickAddOpen}
        onClose={() => {
          setQuickAddOpen(false);
          setEditingItem(null);
        }}
        lang={lang}
        timezone={settings.timezone}
        weekStartsOn={settings.weekStartsOn}
        items={items}
        defaultReminders={settings.notifications.defaultReminders}
        customOptions={effectiveCustomOptions}
        onAddCustomOption={handleAddCustomOption}
        onRemoveCustomOption={(field, value) => void handleRemoveCustomOption(field, value)}
        editingItem={editingItem}
        prefillDate={prefillDate}
        prefillTime={prefillTime}
        onSave={handleSaveItem}
        onDelete={(item) => handleRemoveItems([item])}
        aiConfigured={aiConfigured}
        isOnline={isOnline}
      />

      <SearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        items={items}
        lang={lang}
        onSelect={openEditItem}
      />

      <CompletionFeedbackModal
        item={completedItemFeedback}
        allItems={items}
        settings={settings}
        onClose={() => setCompletedItemFeedback(null)}
        onUndoComplete={async (doneItem) => {
          const before = beforeDoneRef.current;
          const reopened: ScheduleItem = {
            ...doneItem,
            status: 'scheduled',
            completedAt: null,
            completedDates: before?.id === doneItem.id ? before.completedDates : doneItem.completedDates,
            updatedAt: new Date().toISOString(),
          };
          await handleSaveItem(reopened, true);
          showToast(lang === 'ar' ? 'تم التراجع عن الإنجاز' : 'Reopened item');
        }}
        onSaveFeedback={handleSaveCompletionFeedback}
        onOpenFullQuickAdd={(date, time) => openQuickAdd(date, time)}
      />

      <NotificationDrawer
        open={notifOpen}
        onClose={() => setNotifOpen(false)}
        lang={lang}
        notifications={notifications}
        isRealtimeConnected={isRealtimeConnected}
        onMarkRead={(id) => void handleMarkRead(id)}
        onMarkAllRead={() => void handleMarkAllRead()}
        onRemoveAll={() => void handleRemoveAllNotifications()}
        onSnooze={(id, min) => void handleSnooze(id, min)}
        onDismiss={(id) => void handleDismissNotification(id)}
        onAckNotification={(id, evt) => void handleAckNotification(id, evt)}
        onOpenItem={(itemId) => {
          const found = items.find((i) => i.id === itemId);
          if (found) openEditItem(found);
        }}
      />

      {confirmation && (
        <ConfirmDialog
          title={confirmation.title}
          body={confirmation.body}
          confirmLabel={confirmation.confirmLabel}
          lang={lang}
          onAnswer={(confirmed) => {
            confirmation.resolve(confirmed);
            setConfirmation(null);
          }}
        />
      )}

      {arrived && authStatus.authenticated && (
        <NotificationCard
          notification={arrived}
          lang={lang}
          onClose={() => setArrived(null)}
          onOpen={() => {
            setArrived(null);
            void handleMarkRead(arrived.id);
            void handleAckNotification(arrived.id, 'opened');
            const found = items.find((i) => i.id === arrived.itemId);
            if (found) openEditItem(found);
            else setNotifOpen(true);
          }}
        />
      )}

      {/* Subtle Toast */}
      {toast && (
        <div
          role="status"
          className="pointer-events-none fixed inset-x-0 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-50 flex justify-center px-4 md:bottom-6 keyboard:bottom-[calc(var(--amta-covered)+1rem)]"
        >
          <div
            key={toast.id}
            className="animate-amta-in flex items-center gap-3 rounded-full border border-border-hair bg-ink py-2.5 ps-3 pe-5 text-sm font-medium text-surface shadow-lg"
          >
            {/* Empties while the alert is on screen, to show how long is left. */}
            <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0 -rotate-90" aria-hidden="true">
              <circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" strokeWidth="3" opacity="0.25" />
              <circle
                cx="12"
                cy="12"
                r="10"
                fill="none"
                stroke="currentColor"
                strokeWidth="3"
                strokeLinecap="round"
                pathLength="100"
                strokeDasharray="100"
                style={{ animation: `amta-countdown ${TOAST_MS}ms linear forwards` }}
              />
            </svg>
            <span>{toast.message}</span>
            {toast.onUndo && (
              <button
                type="button"
                onClick={() => {
                  toast.onUndo?.();
                  setToast(null);
                }}
                className="pointer-events-auto relative font-bold underline underline-offset-4 before:absolute before:-inset-3 before:content-['']"
              >
                {lang === 'ar' ? 'تراجع' : 'Undo'}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
