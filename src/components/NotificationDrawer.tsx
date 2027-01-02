import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Bell, Check, Clock, Search, Wifi, WifiOff, X } from 'lucide-react';
import type { Language, NotificationDeliveryStatus, NotificationItem } from '../types';
import { translations } from '../lib/i18n';

interface NotificationDrawerProps {
  open: boolean;
  onClose: () => void;
  lang: Language;
  notifications: NotificationItem[];
  isRealtimeConnected?: boolean;
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
  onRemoveAll: () => void;
  onSnooze: (id: string, minutes: number) => void;
  onDismiss: (id: string) => void;
  onOpenItem: (itemId: string) => void;
  onAckNotification?: (id: string, event: 'opened' | 'acknowledged') => void;
}

type FilterKey = 'all' | 'unread' | 'reminder' | 'summary' | 'system';

const PAGE_SIZE = 15;

function statusLabel(status: NotificationDeliveryStatus | undefined, isAr: boolean): string | null {
  if (!status) return null;
  switch (status) {
    case 'queued':
      return isAr ? 'في الانتظار' : 'Queued';
    case 'sent':
      return isAr ? 'مُرسل داخل التطبيق' : 'In-app';
    case 'accepted':
      return isAr ? 'قُبل من خادم الدفع' : 'Push accepted';
    case 'opened':
      return isAr ? 'تم الفتح' : 'Opened';
    case 'acknowledged':
      return isAr ? 'تم التأكيد' : 'Acknowledged';
    case 'failed':
      return isAr ? 'تعذّر التسليم' : 'Failed';
    case 'skipped':
      return isAr ? 'متخطّى' : 'Skipped';
    default:
      return null;
  }
}

export const NotificationDrawer: React.FC<NotificationDrawerProps> = ({
  open,
  onClose,
  lang,
  notifications,
  isRealtimeConnected = false,
  onMarkRead,
  onMarkAllRead,
  onRemoveAll,
  onSnooze,
  onDismiss,
  onOpenItem,
  onAckNotification,
}) => {
  const t = translations[lang];
  const isAr = lang === 'ar';
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FilterKey>('all');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read && !n.dismissed).length,
    [notifications]
  );

  // Escape key close + initial focus for keyboard accessibility
  useEffect(() => {
    if (!open) return;
    closeBtnRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [filter, query, open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return notifications.filter((n) => {
      if (filter === 'unread' && n.read) return false;
      if (filter === 'reminder' && n.kind !== 'reminder') return false;
      if (
        filter === 'summary' &&
        n.kind !== 'morning_summary' &&
        n.kind !== 'evening_summary'
      ) {
        return false;
      }
      if (filter === 'system' && n.kind !== 'system' && n.kind !== 'conflict') return false;
      if (q) {
        return (
          n.title.toLowerCase().includes(q) ||
          n.body.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [notifications, filter, query]);

  const visibleItems = filtered.slice(0, visibleCount);
  const hasMore = filtered.length > visibleCount;

  const filters: Array<{ id: FilterKey; label: string }> = [
    { id: 'all', label: isAr ? 'الكل' : 'All' },
    {
      id: 'unread',
      label: isAr ? `غير مقروء${unreadCount ? ` (${unreadCount})` : ''}` : `Unread${unreadCount ? ` (${unreadCount})` : ''}`,
    },
    { id: 'reminder', label: isAr ? 'تذكيرات' : 'Reminders' },
    { id: 'summary', label: isAr ? 'ملخصات' : 'Summaries' },
    { id: 'system', label: isAr ? 'النظام' : 'System' },
  ];

  if (!open) return null;

  return (
    <div
      className="above-keyboard fixed inset-0 z-50 flex justify-end bg-black/30 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label={t.notifications.title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside className="animate-amta-in flex h-[100dvh] w-full max-w-full flex-col border-s border-border-hair bg-surface shadow-[0_0_40px_rgba(0,0,0,0.12)] sm:max-w-md">
        <div className="shrink-0 border-b border-border-hair px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-3 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <Bell className="h-4 w-4 shrink-0 text-sage" aria-hidden="true" />
              <h2 className="truncate text-base font-semibold text-ink">{t.notifications.title}</h2>
              {unreadCount > 0 && (
                <span className="shrink-0 text-xs text-ink-muted tabular-nums">
                  · {unreadCount}
                </span>
              )}
              <span
                title={
                  isRealtimeConnected
                    ? isAr
                      ? 'متصل مباشرة'
                      : 'Live updates active'
                    : isAr
                      ? 'تحديث دوري'
                      : 'Offline / polling'
                }
                className={`ms-1 inline-flex items-center text-[11px] ${
                  isRealtimeConnected ? 'text-sage' : 'text-ink-faint'
                }`}
              >
                {isRealtimeConnected ? (
                  <Wifi className="h-3 w-3" aria-hidden="true" />
                ) : (
                  <WifiOff className="h-3 w-3" aria-hidden="true" />
                )}
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={onMarkAllRead}
                  className="rounded-full px-2.5 py-1.5 text-xs font-medium text-sage transition-colors hover:bg-sage-soft whitespace-nowrap"
                >
                  {t.actions.markAllRead}
                </button>
              )}
              {notifications.length > 0 && (
                <button
                  type="button"
                  onClick={onRemoveAll}
                  className="rounded-full px-2.5 py-1.5 text-xs font-medium text-coral transition-colors hover:bg-coral-soft whitespace-nowrap"
                >
                  {t.actions.removeAll}
                </button>
              )}
              <button
                ref={closeBtnRef}
                type="button"
                onClick={onClose}
                aria-label={t.actions.close}
                className="flex h-9 w-9 items-center justify-center rounded-full text-ink-muted hover:bg-surface-subtle hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Search box */}
          <div className="relative">
            <Search
              className="pointer-events-none absolute start-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-faint"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={isAr ? 'ابحث في الإشعارات…' : 'Search notifications…'}
              aria-label={isAr ? 'ابحث في الإشعارات' : 'Search notifications'}
              className="w-full rounded-xl border border-border-hair bg-canvas py-2 ps-9 pe-3 text-xs text-ink placeholder:text-ink-faint focus:border-sage focus:outline-none"
            />
          </div>

          {/* Filter tabs */}
          <div
            role="tablist"
            aria-label={isAr ? 'تصفية الإشعارات' : 'Filter notifications'}
            className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar"
          >
            {filters.map((f) => {
              const active = filter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFilter(f.id)}
                  className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-sage text-white dark:text-brand-ink'
                      : 'bg-surface-subtle text-ink-muted hover:text-ink'
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="amta-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {visibleItems.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <Bell className="h-8 w-8 text-ink-faint/60" aria-hidden="true" />
              <p className="mt-3 text-sm text-ink-muted">
                {query || filter !== 'all'
                  ? isAr
                    ? 'لا توجد إشعارات مطابقة.'
                    : 'No matching notifications.'
                  : t.notifications.empty}
              </p>
            </div>
          ) : (
            <>
              <ul className="divide-y divide-border-hair">
                {visibleItems.map((n) => {
                  const status = statusLabel(n.deliveryStatus, isAr);
                  const isHigh = n.priority === 'high' || n.kind === 'conflict';
                  return (
                    <li
                      key={n.id}
                      className={`py-3.5 transition-opacity ${n.read ? 'opacity-75' : ''}`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => {
                            onMarkRead(n.id);
                            onAckNotification?.(n.id, 'opened');
                            if (n.itemId) {
                              onOpenItem(n.itemId);
                              onClose();
                            }
                          }}
                          className="min-w-0 flex-1 text-start"
                        >
                          <div className="flex items-center gap-2">
                            {!n.read && (
                              <span
                                className={`h-2 w-2 shrink-0 rounded-full ${
                                  isHigh ? 'bg-amber-warm' : 'bg-sage'
                                }`}
                                aria-label={isAr ? 'غير مقروء' : 'Unread'}
                              />
                            )}
                            <p className="truncate text-sm font-medium text-ink">{n.title}</p>
                            {isHigh && (
                              <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wide text-amber-warm">
                                {isAr ? 'عاجل' : 'High'}
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">{n.body}</p>
                          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-ink-faint tabular-nums">
                            <span>
                              {new Date(n.deliveredAt || n.createdAt).toLocaleString(
                                isAr ? 'ar-EG-u-nu-latn' : 'en-GB',
                                { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }
                              )}
                            </span>
                            {status && (
                              <span
                                className={
                                  n.deliveryStatus === 'failed'
                                    ? 'text-amber-warm'
                                    : n.deliveryStatus === 'accepted' || n.deliveryStatus === 'opened' || n.deliveryStatus === 'acknowledged'
                                      ? 'text-sage'
                                      : 'text-ink-faint'
                                }
                              >
                                · {status}
                              </span>
                            )}
                          </div>
                          {n.snoozedUntil && (
                            <p className="mt-1 flex items-center gap-1 text-xs text-lavender">
                              <Clock className="h-3 w-3" aria-hidden="true" />
                              <span>
                                {isAr ? 'مؤجل' : 'Snoozed'} ·{' '}
                                {new Date(n.snoozedUntil).toLocaleTimeString('en-GB', {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </span>
                            </p>
                          )}
                        </button>
                        <button
                          type="button"
                          aria-label={t.actions.delete}
                          onClick={() => onDismiss(n.id)}
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-ink-faint hover:bg-surface-subtle hover:text-ink"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <div className="mt-2.5 flex flex-wrap items-center gap-2">
                        {!n.read && (
                          <button
                            type="button"
                            onClick={() => {
                              onMarkRead(n.id);
                              onAckNotification?.(n.id, 'acknowledged');
                            }}
                            className="flex items-center gap-1 rounded-full bg-surface-subtle px-2.5 py-1 text-xs font-medium text-ink-muted hover:text-ink"
                          >
                            <Check className="h-3 w-3" aria-hidden="true" />
                            <span>{t.actions.done}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onSnooze(n.id, 15)}
                          className="rounded-full bg-surface-subtle px-2.5 py-1 text-xs font-medium text-ink-muted hover:text-ink"
                        >
                          {t.notifications.snooze15}
                        </button>
                        <button
                          type="button"
                          onClick={() => onSnooze(n.id, 60)}
                          className="rounded-full bg-surface-subtle px-2.5 py-1 text-xs font-medium text-ink-muted hover:text-ink"
                        >
                          {t.notifications.snooze60}
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>

              {hasMore && (
                <div className="pt-3 pb-1">
                  <button
                    type="button"
                    onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
                    className="w-full rounded-xl border border-border-hair bg-canvas py-2 text-xs font-medium text-ink-muted transition-colors hover:bg-surface-subtle hover:text-ink"
                  >
                    {isAr
                      ? `عرض المزيد (${filtered.length - visibleCount})`
                      : `Load more (${filtered.length - visibleCount})`}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </aside>
    </div>
  );
};
