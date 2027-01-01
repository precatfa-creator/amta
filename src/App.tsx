import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Calendar,
  CheckSquare,
  Menu,
  BookOpen,
  Flag,
  Shapes,
  Tag,
  Users,
  MessageCircle,
  Plus,
  Search,
  Settings,
  Sunrise,
  WifiOff,
  RefreshCw,
} from 'lucide-react';
import type {
  AppSettings,
  AppView,
  NotificationItem,
  PushDeviceRecord,
  ScheduleItem,
  SyncOperation,
} from './types';
import { DEFAULT_TIMEZONE, formatDateLabel, formatTimeDisplay, getZonedNow } from './lib/timezone';
import { ITEM_CATEGORIES, ITEM_PRIORITIES, ITEM_TYPES, translations } from './lib/i18n';
import { apiFetch, getClientDeviceId, getSessionToken, setSessionToken } from './lib/api';
import {
  clearSyncOps,
  enqueueSyncOp,
  getPendingSyncOps,
  loadCachedItems,
  loadCachedNotifications,
  loadCachedSettings,
  saveCachedItems,
  saveCachedNotifications,
  saveCachedSettings,
  upsertCachedItem,
} from './lib/offlineStore';
import {
  reconcilePushSubscription,
  registerBackgroundSync,
  shareTextContent,
  updateAppBadge,
} from './lib/pushClient';
import { getOccurrencesForDate } from './lib/schedule';
import { LIST_CONFIG, getFacetLabel, isListView, renameFacetValue, sameValue } from './lib/facets';
import type { ListView } from './lib/facets';
import { buildPath, parseRoute } from './lib/routes';
import type { Route } from './lib/routes';
import { useOnlineStatus } from './hooks/usePWAInstall';
import { AmtaLogo } from './components/AmtaLogo';
import { Sidebar } from './components/Sidebar';
import type { SidebarNavItem } from './components/Sidebar';
import { TodayView } from './components/TodayView';
import { QuickAddModal } from './components/QuickAddModal';
import { SearchModal } from './components/SearchModal';
import { NotificationDrawer } from './components/NotificationDrawer';
import { LockScreen } from './components/LockScreen';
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

export default function App() {
  const isOnline = useOnlineStatus();

  const [bootLoading, setBootLoading] = useState(true);
  const [authStatus, setAuthStatus] = useState({
    protected: false,
    managedByEnv: false,
    authenticated: true,
  });

  const [items, setItems] = useState<ScheduleItem[]>([]);
  const [settings, setSettings] = useState<AppSettings>(FALLBACK_SETTINGS);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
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
  const [toast, setToast] = useState<{ message: string; onUndo?: () => void } | null>(null);
  const [swUpdateAvailable, setSwUpdateAvailable] = useState(false);
  const waitingWorkerRef = useRef<ServiceWorker | null>(null);

  const showToast = useCallback((message: string, onUndo?: () => void) => {
    setToast({ message, onUndo });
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
    const id = window.setTimeout(() => setToast(null), toast.onUndo ? 6000 : 2800);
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

  // Load initial data (offline-first cache hydration + server bootstrap)
  const loadBootstrap = useCallback(async () => {
    try {
      const cachedItems = await loadCachedItems();
      const cachedSettings = await loadCachedSettings();
      const cachedNotifs = await loadCachedNotifications();
      const pendingOps = await getPendingSyncOps();
      if (cachedItems.length > 0) setItems(cachedItems);
      if (cachedSettings) setSettings(cachedSettings);
      if (cachedNotifs.length > 0) setNotifications(cachedNotifs);
      setPendingSyncCount(pendingOps.length);

      const auth = await apiFetch<{ protected: boolean; managedByEnv: boolean; authenticated: boolean }>(
        '/api/auth/status'
      );
      setAuthStatus(auth);
      if (auth.protected && !auth.authenticated) {
        setBootLoading(false);
        return;
      }

      const data = await apiFetch<{
        items: ScheduleItem[];
        settings: AppSettings;
        notifications: NotificationItem[];
        devices?: PushDeviceRecord[];
        vapidPublicKey: string;
        aiConfigured: boolean;
      }>('/api/bootstrap');

      setItems(data.items);
      setSettings(data.settings);
      setNotifications(data.notifications);
      if (Array.isArray(data.devices)) setDevices(data.devices);
      setVapidPublicKey(data.vapidPublicKey);
      setAiConfigured(data.aiConfigured);

      await saveCachedItems(data.items);
      await saveCachedSettings(data.settings);
      await saveCachedNotifications(data.notifications);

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

  // Offline sync replay
  const flushSyncQueue = useCallback(async () => {
    if (!navigator.onLine) return;
    const ops = await getPendingSyncOps();
    setPendingSyncCount(ops.length);
    if (ops.length === 0) return;

    try {
      const res = await apiFetch<{
        processedOpIds: string[];
        items: ScheduleItem[];
        settings: AppSettings;
        notifications: NotificationItem[];
      }>('/api/sync', {
        method: 'POST',
        body: JSON.stringify({ operations: ops }),
      });
      await clearSyncOps(res.processedOpIds);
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

  // Service worker messages & safe update banner
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;

    const onMessage = (event: MessageEvent) => {
      if (!event.data) return;
      if (event.data.type === 'AMTA_TRIGGER_SYNC') {
        void flushSyncQueue();
      }
      if (event.data.type === 'AMTA_NOTIFICATION_RECEIVED') {
        void apiFetch<{ notifications: NotificationItem[] }>('/api/notifications?limit=60')
          .then((res) => {
            setNotifications(res.notifications);
            void saveCachedNotifications(res.notifications);
          })
          .catch(() => {});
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

    navigator.serviceWorker.ready
      .then((reg) => {
        if (reg.waiting) {
          waitingWorkerRef.current = reg.waiting;
          setSwUpdateAvailable(true);
        }
        reg.addEventListener('updatefound', () => {
          const newWorker = reg.installing;
          if (!newWorker) return;
          newWorker.addEventListener('statechange', () => {
            if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
              waitingWorkerRef.current = newWorker;
              setSwUpdateAvailable(true);
            }
          });
        });
      })
      .catch(() => {});

    return () => {
      navigator.serviceWorker.removeEventListener('message', onMessage);
    };
  }, [flushSyncQueue, items, settings.language]);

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

  const handleDeleteItem = async (id: string) => {
    const next = items.filter((i) => i.id !== id);
    setItems(next);
    await saveCachedItems(next);

    if (!navigator.onLine) {
      await enqueueSyncOp({
        opId: `op-del-${Date.now()}`,
        entity: 'item',
        action: 'delete',
        entityId: id,
        payload: { id },
        timestamp: new Date().toISOString(),
      });
      setPendingSyncCount((await getPendingSyncOps()).length);
      return;
    }

    try {
      await apiFetch(`/api/items/${encodeURIComponent(id)}`, { method: 'DELETE' });
    } catch {
      await enqueueSyncOp({
        opId: `op-del-${Date.now()}`,
        entity: 'item',
        action: 'delete',
        entityId: id,
        payload: { id },
        timestamp: new Date().toISOString(),
      });
      setPendingSyncCount((await getPendingSyncOps()).length);
    }
  };

  const handleToggleComplete = async (item: ScheduleItem) => {
    const nextStatus = item.status === 'completed' ? 'scheduled' : 'completed';
    const updated: ScheduleItem = {
      ...item,
      status: nextStatus,
      completedAt: nextStatus === 'completed' ? new Date().toISOString() : null,
      updatedAt: new Date().toISOString(),
    };
    await handleSaveItem(updated, true);
    if (nextStatus === 'completed') {
      setCompletedItemFeedback(updated);
    }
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

  const handleSnooze = async (id: string, minutes: number) => {
    const snoozedUntil = new Date(Date.now() + minutes * 60_000).toISOString();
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
    (field: 'types' | 'categories' | 'priorities', rawValue: string) => {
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
    for (const item of changed.values()) {
      await enqueueSyncOp({
        opId: `op-rename-${crypto.randomUUID()}`,
        entity: 'item',
        action: 'update',
        entityId: item.id,
        payload: { [facet]: to, updatedAt: item.updatedAt },
        timestamp: item.updatedAt,
      });
    }
    setPendingSyncCount((await getPendingSyncOps()).length);
    await flushSyncQueue();

    showToast(
      settings.language === 'ar'
        ? `تمت إعادة التسمية (${changed.size} من العناصر)`
        : `Renamed (${changed.size} item${changed.size === 1 ? '' : 's'} updated)`
    );
  };

  const handleShareSummary = async () => {
    const isAr = settings.language === 'ar';
    const todayOccs = getOccurrencesForDate(items, selectedDate, false).filter(
      (o) => o.item.status === 'scheduled'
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
      setAuthStatus((prev) => ({ ...prev, authenticated: true }));
      await loadBootstrap();
      return true;
    } catch {
      return false;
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

  const applySwUpdate = () => {
    if (waitingWorkerRef.current) {
      waitingWorkerRef.current.postMessage({ type: 'SKIP_WAITING' });
    }
    window.location.reload();
  };

  const lang = settings.language;
  const t = translations[lang];

  if (bootLoading) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-canvas">
        <div className="flex flex-col items-center gap-3">
          <AmtaLogo size={38} />
          <p className="text-xs text-ink-muted">{t.brand}</p>
        </div>
      </div>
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
      { id: 'help', label: t.nav.help, icon: BookOpen },
      ...navItems.filter((item) => item.id === 'settings'),
    ],
  ];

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
        isDark={isDarkEffective}
        collapsed={sidebarCollapsed}
        mobileOpen={mobileSidebarOpen}
        onToggleCollapsed={() => setSidebarCollapsed((prev) => !prev)}
        onCloseMobile={() => setMobileSidebarOpen(false)}
        onNavigate={switchView}
        onQuickAdd={() => openQuickAdd(selectedDate)}
        onSearch={() => setSearchOpen(true)}
        onOpenNotifications={() => setNotifOpen(true)}
        onToggleLanguage={() => void handleUpdateSettings({ language: lang === 'en' ? 'ar' : 'en' })}
        onToggleTheme={() => void handleUpdateSettings({ theme: isDarkEffective ? 'light' : 'dark' })}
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
              className="-ms-2 flex h-10 w-10 items-center justify-center rounded-xl text-ink-muted hover:bg-surface-subtle"
            >
              <Menu className="h-5 w-5" />
            </button>
            <AmtaLogo size={24} />
            <span className="text-base font-semibold text-ink whitespace-nowrap">{t.brand}</span>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label={t.actions.search}
              className="flex h-10 w-10 items-center justify-center rounded-xl text-ink-muted hover:bg-surface-subtle"
            >
              <Search className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setNotifOpen(true)}
              aria-label={t.notifications.title}
              className="relative flex h-10 w-10 items-center justify-center rounded-xl text-ink-muted hover:bg-surface-subtle"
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
              className="ms-1 flex h-9 w-9 items-center justify-center rounded-xl bg-sage text-white dark:text-[#0D151B]"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Safe PWA update banner (deferred while editing an item so work is never lost) */}
        {swUpdateAvailable && !quickAddOpen && (
          <div className="flex items-center justify-between gap-3 border-b border-sage/20 bg-sage-soft px-4 py-2 text-xs text-sage">
            <span>{t.actions.updateApp}</span>
            <button
              type="button"
              onClick={applySwUpdate}
              className="flex items-center gap-1 rounded-lg bg-sage px-2.5 py-1 font-medium text-white dark:text-[#0D151B]"
            >
              <RefreshCw className="h-3 w-3" />
              <span>{t.actions.apply}</span>
            </button>
          </div>
        )}

        {/* Offline Banner (only rendered when offline) */}
        {!isOnline && (
          <div className="flex items-center justify-center gap-2 border-b border-amber-warm/25 bg-amber-soft px-4 py-2 text-xs text-amber-warm">
            <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{t.settings.offlineMode}</span>
          </div>
        )}

        {/* Active View */}
        <main
          className={`flex-1 px-4 sm:px-6 md:px-10 ${
            view === 'assistant' || view === 'calendar'
              ? 'pt-3 pb-[calc(4.75rem+env(safe-area-inset-bottom))] md:py-6'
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
              onToggleComplete={(i) => void handleToggleComplete(i)}
              onJumpToCalendar={(d) => {
                setSelectedDate(d);
                switchView('calendar');
              }}
            />
          )}

          <Suspense
            fallback={
              <div className="flex items-center justify-center py-24 text-xs text-ink-faint">
                {lang === 'ar' ? 'جارٍ التحميل…' : 'Loading…'}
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
                onToggleComplete={(i) => void handleToggleComplete(i)}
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
                onToggleComplete={(i) => void handleToggleComplete(i)}
                onCancelItem={(i) => void handleCancelItem(i)}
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
                    if (field) handleRemoveCustomOption(field, value);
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
                  onToggleComplete={(i) => void handleToggleComplete(i)}
                  onCancelItem={(i) => void handleCancelItem(i)}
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

            {view === 'help' && (
              <HelpView
                lang={lang}
                topicId={routeParam}
                onSelectTopic={(topic) => switchView('help', topic)}
                onNavigate={switchView}
              />
            )}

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
        </main>
      </div>

      {/* Mobile Bottom Tab Bar (64px — total sticky 52+64 = 116px < 14% of 844px) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-0 inset-x-0 z-40 grid min-h-16 grid-cols-5 items-stretch border-t border-border-hair bg-surface/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        {navItems.map((item) => {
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
        onRemoveCustomOption={handleRemoveCustomOption}
        editingItem={editingItem}
        prefillDate={prefillDate}
        prefillTime={prefillTime}
        onSave={handleSaveItem}
        onDelete={handleDeleteItem}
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
          const reopened: ScheduleItem = {
            ...doneItem,
            status: 'scheduled',
            completedAt: null,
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
        onSnooze={(id, min) => void handleSnooze(id, min)}
        onDismiss={(id) => void handleDismissNotification(id)}
        onAckNotification={(id, evt) => void handleAckNotification(id, evt)}
        onOpenItem={(itemId) => {
          const found = items.find((i) => i.id === itemId);
          if (found) openEditItem(found);
        }}
      />

      {/* Subtle Toast */}
      {toast && (
        <div
          role="status"
          className="pointer-events-none fixed inset-x-0 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-50 flex justify-center px-4 md:bottom-6"
        >
          <div className="animate-amta-in flex items-center gap-3 rounded-xl border border-border-hair bg-ink px-4 py-2.5 text-sm font-medium text-surface shadow-lg">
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
