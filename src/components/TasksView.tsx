import React, { useMemo, useState } from 'react';
import {
  Check,
  Plus,
  Repeat,
  RotateCcw,
  X,
} from 'lucide-react';
import type { AppSettings, ItemCategory, ScheduleItem } from '../types';
import { CATEGORY_STYLE, ITEM_CATEGORIES, translations } from '../lib/i18n';
import { getOverdueItems } from '../lib/schedule';
import { formatDateLabel, formatTimeDisplay } from '../lib/timezone';

type TaskFilter =
  | 'all'
  | 'overdue'
  | 'unscheduled'
  | 'commitments'
  | 'waiting'
  | 'followups'
  | 'completed';

interface TasksViewProps {
  items: ScheduleItem[];
  settings: AppSettings;
  onOpenQuickAdd: () => void;
  onEditItem: (item: ScheduleItem) => void;
  onToggleComplete: (item: ScheduleItem) => void;
  onCancelItem: (item: ScheduleItem) => void;
}

export const TasksView: React.FC<TasksViewProps> = ({
  items,
  settings,
  onOpenQuickAdd,
  onEditItem,
  onToggleComplete,
  onCancelItem,
}) => {
  const lang = settings.language;
  const tz = settings.timezone;
  const t = translations[lang];

  const [filter, setFilter] = useState<TaskFilter>('all');
  const [catFilter, setCatFilter] = useState<ItemCategory | 'all'>('all');

  const overdueIds = useMemo(
    () => new Set(getOverdueItems(items, tz).map((i) => i.id)),
    [items, tz]
  );

  const filtered = useMemo(() => {
    const active = items.filter((i) => !i.deleted);
    return active
      .filter((item) => {
        if (catFilter !== 'all' && item.category !== catFilter) return false;
        switch (filter) {
          case 'overdue':
            return overdueIds.has(item.id);
          case 'unscheduled':
            return item.status === 'scheduled' && !item.date;
          case 'commitments':
            return item.status === 'scheduled' && item.type === 'commitment';
          case 'waiting':
            return item.status === 'scheduled' && item.type === 'waiting';
          case 'followups':
            return item.status === 'scheduled' && (item.type === 'followup' || item.type === 'call');
          case 'completed':
            return item.status === 'completed' || item.status === 'cancelled';
          case 'all':
          default:
            return item.status === 'scheduled';
        }
      })
      .sort((a, b) => {
        const priOrder = { high: 0, normal: 1, low: 2 };
        const dateA = a.date || '9999-99-99';
        const dateB = b.date || '9999-99-99';
        if (dateA !== dateB) return dateA.localeCompare(dateB);
        return priOrder[a.priority] - priOrder[b.priority];
      });
  }, [items, filter, catFilter, overdueIds]);

  const counts = useMemo(() => {
    const open = items.filter((i) => !i.deleted && i.status === 'scheduled');
    return {
      all: open.length,
      overdue: overdueIds.size,
      unscheduled: open.filter((i) => !i.date).length,
      commitments: open.filter((i) => i.type === 'commitment').length,
      waiting: open.filter((i) => i.type === 'waiting').length,
      followups: open.filter((i) => i.type === 'followup' || i.type === 'call').length,
      completed: items.filter((i) => !i.deleted && (i.status === 'completed' || i.status === 'cancelled')).length,
    };
  }, [items, overdueIds]);

  const filterTabs: Array<{ key: TaskFilter; label: string; count: number }> = [
    { key: 'all', label: t.tasks.all, count: counts.all },
    { key: 'overdue', label: t.tasks.overdue, count: counts.overdue },
    { key: 'unscheduled', label: t.tasks.unscheduled, count: counts.unscheduled },
    { key: 'commitments', label: t.tasks.commitments, count: counts.commitments },
    { key: 'waiting', label: t.tasks.waiting, count: counts.waiting },
    { key: 'followups', label: t.tasks.followups, count: counts.followups },
    { key: 'completed', label: t.tasks.completed, count: counts.completed },
  ];

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 pb-10">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">{t.tasks.title}</h1>
          <p className="mt-1 text-xs text-ink-muted tabular-nums">
            {counts.all} {t.tasks.all.toLowerCase()} · {counts.overdue} {t.tasks.overdue.toLowerCase()} · {counts.waiting} {t.tasks.waiting.toLowerCase()}
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenQuickAdd}
          className="flex items-center justify-center gap-1.5 rounded-xl bg-sage px-4 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90 dark:text-[#0D151B] whitespace-nowrap"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>{t.actions.quickAdd}</span>
        </button>
      </div>

      {/* Primary filter segmented row */}
      <div className="amta-scroll flex items-center gap-1.5 overflow-x-auto pb-1">
        {filterTabs.map((tab) => {
          const active = filter === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setFilter(tab.key)}
              className={`flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap sm:py-1.5 ${
                active
                  ? 'border-sage bg-sage-soft text-sage'
                  : 'border-transparent bg-surface-subtle/60 text-ink-muted hover:text-ink'
              }`}
            >
              <span>{tab.label}</span>
              <span className="tabular-nums opacity-70">{tab.count}</span>
            </button>
          );
        })}
      </div>

      {/* Optional category filter */}
      <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2 text-xs sm:gap-4">
        <button
          type="button"
          onClick={() => setCatFilter('all')}
          className={`transition-colors ${catFilter === 'all' ? 'font-semibold text-ink underline underline-offset-4' : 'text-ink-muted hover:text-ink'}`}
        >
          {lang === 'ar' ? 'جميع التصنيفات' : 'All categories'}
        </button>
        {ITEM_CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCatFilter(cat)}
            className={`flex items-center gap-1.5 transition-colors ${
              catFilter === cat ? 'font-semibold text-ink underline underline-offset-4' : 'text-ink-muted hover:text-ink'
            }`}
          >
            <span className={`h-2 w-2 rounded-full ${CATEGORY_STYLE[cat].dot}`} aria-hidden="true" />
            <span>{t.categories[cat]}</span>
          </button>
        ))}
      </div>

      {/* Clean single-elevation task list */}
      <div className="rounded-2xl border border-border-hair bg-surface">
        {filtered.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-sm text-ink-muted">{t.tasks.empty}</p>
          </div>
        ) : (
          <ul className="divide-y divide-border-hair">
            {filtered.map((item) => {
              const isDone = item.status === 'completed';
              const isCancelled = item.status === 'cancelled';
              const isOverdue = overdueIds.has(item.id);
              return (
                <li
                  key={item.id}
                  className={`group flex items-start gap-3 px-4 py-3.5 transition-colors hover:bg-surface-subtle/40 sm:gap-3.5 sm:px-5 sm:py-4 ${
                    isDone || isCancelled ? 'opacity-60' : ''
                  }`}
                >
                  <button
                    type="button"
                    aria-label={`${isDone ? t.actions.reopen : t.tasks.markDone} "${item.title}"`}
                    onClick={() => onToggleComplete(item)}
                    className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors ${
                      isDone
                        ? 'border-sage bg-sage text-white dark:text-[#0D151B]'
                        : isOverdue
                          ? 'border-coral/60 hover:border-coral'
                          : 'border-border-hair hover:border-sage'
                    }`}
                  >
                    {isDone && <Check className="h-3 w-3" />}
                  </button>

                  <button
                    type="button"
                    onClick={() => onEditItem(item)}
                    className="min-w-0 flex-1 text-start"
                  >
                    <p
                      className={`text-sm font-medium ${
                        isDone || isCancelled ? 'text-ink-faint line-through' : 'text-ink'
                      }`}
                    >
                      {item.title}
                    </p>
                    <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink-muted">
                      <span>{t.types[item.type]}</span>
                      <span aria-hidden="true">·</span>
                      <span className={isOverdue ? 'font-medium text-coral' : ''}>
                        {item.date
                          ? formatDateLabel(item.date, lang, { weekday: 'short', month: 'short' })
                          : t.tasks.noDate}
                        {item.startTime ? ` ${formatTimeDisplay(item.startTime, lang)}` : ''}
                      </span>
                      {item.person && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{item.person}</span>
                        </>
                      )}
                      {item.priority === 'high' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-medium text-amber-warm">{t.priorities.high}</span>
                        </>
                      )}
                      {item.recurrence.frequency !== 'none' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1">
                            <Repeat className="h-3 w-3 text-ink-faint" aria-hidden="true" />
                            {t.recurrence[item.recurrence.frequency]}
                          </span>
                        </>
                      )}
                      {isCancelled && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{t.tasks.cancelItem}</span>
                        </>
                      )}
                    </p>
                  </button>

                  <div className="flex shrink-0 items-center gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100 transition-opacity">
                    {item.status === 'scheduled' ? (
                      <button
                        type="button"
                        aria-label={`${t.tasks.cancelItem} "${item.title}"`}
                        onClick={() => onCancelItem(item)}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-faint hover:bg-coral-soft hover:text-coral"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        aria-label={`${t.actions.reopen} "${item.title}"`}
                        onClick={() => onToggleComplete(item)}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-faint hover:bg-sage-soft hover:text-sage"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
};
