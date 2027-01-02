import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ListChecks,
  Pause,
  Play,
  Plus,
  Repeat,
  RotateCcw,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type { AppSettings, CustomTaxonomyOptions, ScheduleItem } from '../types';
import { getTypeLabel, translations } from '../lib/i18n';
import { getNextOpenDate, getOverdueItems } from '../lib/schedule';
import {
  LIST_CONFIG,
  getFacetDot,
  getFacetLabel,
  getFacetValues,
  matchesFacets,
} from '../lib/facets';
import type { FacetFilters, ListView } from '../lib/facets';
import { formatUpcoming, getUpcoming } from '../lib/countdown';
import { useNow } from '../hooks/useNow';
import { ShowMore, usePaged } from './ShowMore';
import { CompleteButton } from './CompleteButton';
import { CustomCheckbox } from './CustomCheck';
import { CustomSelect } from './CustomSelect';
import { SelectionBar } from './SelectionBar';
import { addDays, formatDateLabel, formatTimeDisplay, getZonedNow } from '../lib/timezone';
import { PauseDialog } from './PauseDialog';
import { useMediaQuery } from '../hooks/useMediaQuery';

type TaskFilter =
  | 'all'
  | 'overdue'
  | 'unscheduled'
  | 'commitments'
  | 'waiting'
  | 'followups'
  | 'paused'
  | 'completed';

/** Items further away than this show only their date. */
const COUNTDOWN_HORIZON_DAYS = 30;

interface TasksViewProps {
  items: ScheduleItem[];
  settings: AppSettings;
  customOptions: CustomTaxonomyOptions;
  /** Limits the page to one value of a list, e.g. every item of type "meeting". */
  scope?: { listView: ListView; value: string; onBack: () => void };
  onOpenQuickAdd: () => void;
  onEditItem: (item: ScheduleItem) => void;
  onToggleComplete: (item: ScheduleItem, date?: string) => void;
  onCancelItem: (item: ScheduleItem) => void;
  onPauseItem: (item: ScheduleItem, resumeDate: string | null) => void;
  onResumeItem: (item: ScheduleItem) => void;
  onBulkComplete: (items: ScheduleItem[]) => void;
  /** Resolves to false when the user cancels. */
  onBulkRemove: (items: ScheduleItem[]) => Promise<boolean>;
}

export const TasksView: React.FC<TasksViewProps> = ({
  items,
  settings,
  customOptions,
  scope,
  onOpenQuickAdd,
  onEditItem,
  onToggleComplete,
  onCancelItem,
  onPauseItem,
  onResumeItem,
  onBulkComplete,
  onBulkRemove,
}) => {
  const lang = settings.language;
  const tz = settings.timezone;
  const t = translations[lang];

  const [filter, setFilter] = useState<TaskFilter>('all');
  /** Null when not selecting. */
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string> | null>(null);
  const isPhone = useMediaQuery('(max-width: 639px)');
  const [showFilters, setShowFilters] = useState(false);
  const [pausing, setPausing] = useState<ScheduleItem | null>(null);
  const [facets, setFacets] = useState<FacetFilters>({});

  const now = useNow(60_000);
  const upcomingById = useMemo(
    () =>
      new Map(
        getUpcoming(items, tz, now, COUNTDOWN_HORIZON_DAYS).map((u) => [u.occurrence.item.id, u])
      ),
    [items, tz, now]
  );

  const overdueIds = useMemo(
    () => new Set(getOverdueItems(items, tz).map((i) => i.id)),
    [items, tz]
  );

  const scopeFacet = scope ? LIST_CONFIG[scope.listView].facet : null;
  const scopeValue = scope?.value;

  // Scope and dropdown filters apply first, so the tab counts always match the list below them.
  const inScope = useMemo(
    () =>
      items.filter(
        (i) =>
          !i.deleted &&
          matchesFacets(i, facets) &&
          (scopeFacet === null || matchesFacets(i, { [scopeFacet]: scopeValue }))
      ),
    [items, facets, scopeFacet, scopeValue]
  );

  const today = getZonedNow(tz).date;
  const shownDate = (item: ScheduleItem) =>
    item.status === 'scheduled' && item.recurrence.frequency !== 'none'
      ? (getNextOpenDate(item, today) ?? item.date)
      : item.date;

  const filtered = useMemo(() => {
    return inScope
      .filter((item) => {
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
          case 'paused':
            return item.status === 'paused';
          case 'completed':
            return item.status === 'completed' || item.status === 'cancelled';
          case 'all':
          default:
            return item.status === 'scheduled';
        }
      })
      .sort((a, b) => {
        const priOrder: Record<string, number> = { high: 0, normal: 1, low: 2 };
        const dateA = shownDate(a) || '9999-99-99';
        const dateB = shownDate(b) || '9999-99-99';
        if (dateA !== dateB) return dateA.localeCompare(dateB);
        return (priOrder[a.priority] ?? 1) - (priOrder[b.priority] ?? 1);
      });
  }, [inScope, filter, overdueIds, today]);

  const counts = useMemo(() => {
    const open = inScope.filter((i) => i.status === 'scheduled');
    return {
      all: open.length,
      overdue: inScope.filter((i) => overdueIds.has(i.id)).length,
      unscheduled: open.filter((i) => !i.date).length,
      commitments: open.filter((i) => i.type === 'commitment').length,
      waiting: open.filter((i) => i.type === 'waiting').length,
      followups: open.filter((i) => i.type === 'followup' || i.type === 'call').length,
      paused: inScope.filter((i) => i.status === 'paused').length,
      completed: inScope.filter((i) => i.status === 'completed' || i.status === 'cancelled').length,
    };
  }, [inScope, overdueIds]);

  const paged = usePaged(filtered, JSON.stringify([filter, facets, scopeValue]));

  const selecting = selectedIds !== null;
  // Only rows still on screen count, so a changed filter never acts on hidden items.
  const selected = filtered.filter((i) => selectedIds?.has(i.id));
  const completable = selected.filter((i) => i.status === 'scheduled');

  const toggleSelected = (id: string) =>
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  useEffect(() => {
    if (!selecting) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedIds(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selecting]);

  const dropdowns = (['types', 'categories', 'priorities'] as const)
    .filter((listView) => listView !== scope?.listView)
    .map((listView) => {
      const { facet } = LIST_CONFIG[listView];
      const title = t.nav[listView];
      return {
        facet,
        title,
        options: [
          { value: '', label: lang === 'ar' ? `${title}: الكل` : `All ${title.toLowerCase()}` },
          ...getFacetValues(listView, items, customOptions).map((value) => ({
            value,
            label: getFacetLabel(facet, value, lang),
            dotColor: getFacetDot(facet, value),
          })),
        ],
      };
    });
  const hasFilters = Object.values(facets).some((v) => v !== undefined);
  const BackIcon = lang === 'ar' ? ArrowRight : ArrowLeft;

  const filterTabs: Array<{ key: TaskFilter; label: string; count: number }> = [
    { key: 'all', label: t.tasks.all, count: counts.all },
    { key: 'overdue', label: t.tasks.overdue, count: counts.overdue },
    { key: 'unscheduled', label: t.tasks.unscheduled, count: counts.unscheduled },
    { key: 'commitments', label: t.tasks.commitments, count: counts.commitments },
    { key: 'waiting', label: t.tasks.waiting, count: counts.waiting },
    { key: 'followups', label: t.tasks.followups, count: counts.followups },
    { key: 'paused', label: t.tasks.onHold, count: counts.paused },
    { key: 'completed', label: t.tasks.completed, count: counts.completed },
  ];

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 pb-10">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          {scope && (
            <button
              type="button"
              onClick={scope.onBack}
              className="mb-1 flex items-center gap-1.5 text-sm text-ink-muted transition-colors hover:text-ink"
            >
              <BackIcon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.nav[scope.listView]}</span>
            </button>
          )}
          <h1 className="text-2xl font-semibold tracking-tight text-ink">
            {scope ? getFacetLabel(LIST_CONFIG[scope.listView].facet, scope.value, lang) : t.tasks.title}
          </h1>
          <p className="mt-1 text-xs text-ink-muted tabular-nums max-sm:hidden">
            {counts.all} {t.tasks.all.toLowerCase()} · {counts.overdue} {t.tasks.overdue.toLowerCase()} · {counts.waiting} {t.tasks.waiting.toLowerCase()}
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenQuickAdd}
          className="btn-primary flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium whitespace-nowrap max-sm:hidden"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>{t.actions.quickAdd}</span>
        </button>
      </div>

      {/* Primary filter segmented row */}
      <div className="amta-scroll flex items-center gap-1.5 overflow-x-auto pb-1 max-sm:[scrollbar-width:none]">
        {filterTabs.map((tab) => {
          const active = filter === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setFilter(tab.key)}
              className={`flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap sm:py-1.5 ${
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

      {/* Combinable filters */}
      <div className="flex flex-wrap items-center gap-2">
        {isPhone && (
          <button
            type="button"
            aria-expanded={showFilters}
            onClick={() => setShowFilters((shown) => !shown)}
            className="btn-secondary flex h-9 items-center gap-1.5 px-3.5 text-sm font-medium"
          >
            <SlidersHorizontal className="h-4 w-4 text-sage" aria-hidden="true" />
            {lang === 'ar' ? 'تصفية' : 'Filter'}
            {hasFilters && <span className="h-2 w-2 rounded-full bg-sage" aria-hidden="true" />}
          </button>
        )}
        {(!isPhone || showFilters) &&
          dropdowns.map(({ facet, title, options }) => (
            <CustomSelect
              key={facet}
              size="sm"
              className="w-40 max-sm:order-1 max-sm:w-full"
              ariaLabel={title}
              value={facets[facet] ?? ''}
              onChange={(value) => setFacets((prev) => ({ ...prev, [facet]: value || undefined }))}
              options={options}
            />
          ))}
        {hasFilters && (
          <button
            type="button"
            onClick={() => setFacets({})}
            className="px-1 py-1.5 text-xs text-ink-muted underline-offset-4 hover:text-ink hover:underline"
          >
            {lang === 'ar' ? 'مسح التصفية' : 'Clear filters'}
          </button>
        )}
        {!selecting && filtered.length > 0 && (
          <button
            type="button"
            onClick={() => setSelectedIds(new Set())}
            className="ms-auto flex h-9 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-sage transition-colors hover:bg-sage-soft"
          >
            <ListChecks className="h-4 w-4" aria-hidden="true" />
            {lang === 'ar' ? 'تحديد' : 'Select'}
          </button>
        )}
      </div>

      {/* Clean single-elevation task list */}
      <div className="overflow-hidden rounded-2xl border border-border-hair bg-surface">
        {filtered.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-sm text-ink-muted">{t.tasks.empty}</p>
          </div>
        ) : (
          <ul className="divide-y divide-border-hair">
            {paged.visible.map((item) => {
              const isDone = item.status === 'completed';
              const isCancelled = item.status === 'cancelled';
              const isOverdue = overdueIds.has(item.id);
              const upcoming = isOverdue ? undefined : upcomingById.get(item.id);
              return (
                <li
                  key={item.id}
                  className={`group flex items-start gap-3 px-4 py-3.5 transition-colors sm:gap-3.5 sm:px-5 sm:py-4 ${
                    selectedIds?.has(item.id) ? 'bg-sage-soft/60' : 'hover:bg-surface-subtle/40'
                  } ${
                    isDone || isCancelled ? 'opacity-60' : ''
                  }`}
                >
                  {selecting ? (
                    <CustomCheckbox
                      size="md"
                      checked={selectedIds.has(item.id)}
                      onChange={() => toggleSelected(item.id)}
                      label={<span className="sr-only">{item.title}</span>}
                      className="-m-2 p-2 pe-0"
                    />
                  ) : (
                    <CompleteButton
                      done={isDone}
                      urgent={isOverdue}
                      label={`${isDone ? t.actions.reopen : t.tasks.markDone} "${item.title}"`}
                      onClick={() => onToggleComplete(item)}
                    />
                  )}

                  <button
                    type="button"
                    onClick={() => (selecting ? toggleSelected(item.id) : onEditItem(item))}
                    tabIndex={selecting ? -1 : undefined}
                    className="min-w-0 flex-1 text-start"
                  >
                    <p
                      className={`text-sm font-medium ${
                        isDone || isCancelled ? 'text-ink-faint line-through' : 'text-ink'
                      }`}
                    >
                      <bdi>{item.title}</bdi>
                    </p>
                    <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink-muted">
                      <span>{getTypeLabel(item.type, lang)}</span>
                      <span aria-hidden="true">·</span>
                      <span className={isOverdue ? 'font-medium text-coral' : ''}>
                        {shownDate(item)
                          ? formatDateLabel(shownDate(item)!, lang, { weekday: 'short', month: 'short' })
                          : t.tasks.noDate}
                        {item.startTime ? ` ${formatTimeDisplay(item.startTime, lang)}` : ''}
                      </span>
                      {upcoming && (
                        <span className="rounded-md bg-sage-soft px-1.5 py-0.5 font-medium text-sage tabular-nums">
                          {formatUpcoming(upcoming, now, lang)}
                        </span>
                      )}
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
                      {item.status === 'paused' && item.resumeDate && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>
                            {t.tasks.resumesOn} {formatDateLabel(item.resumeDate, lang, { month: 'short' })}
                          </span>
                        </>
                      )}
                      {isCancelled && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{t.tasks.cancelled}</span>
                        </>
                      )}
                    </p>
                  </button>

                  <div className={`${selecting ? 'hidden' : 'flex'} shrink-0 items-center gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100 transition-opacity`}>
                    {item.status === 'scheduled' && (
                      <button
                        type="button"
                        aria-label={`${t.tasks.pause} "${item.title}"`}
                        title={t.tasks.pause}
                        onClick={() => setPausing(item)}
                        className="flex h-8 w-8 items-center justify-center rounded-full text-ink-faint hover:bg-sage-soft hover:text-sage"
                      >
                        <Pause className="h-3.5 w-3.5" />
                      </button>
                    )}
                    {item.status === 'paused' && (
                      <button
                        type="button"
                        aria-label={`${t.tasks.resume} "${item.title}"`}
                        title={t.tasks.resume}
                        onClick={() => onResumeItem(item)}
                        className="flex h-8 w-8 items-center justify-center rounded-full text-ink-faint hover:bg-sage-soft hover:text-sage"
                      >
                        <Play className="h-3.5 w-3.5" />
                      </button>
                    )}
                    {item.status === 'scheduled' || item.status === 'paused' ? (
                      <button
                        type="button"
                        aria-label={`${t.tasks.cancelItem} "${item.title}"`}
                        title={t.tasks.cancelItem}
                        onClick={() => onCancelItem(item)}
                        className="flex h-8 w-8 items-center justify-center rounded-full text-ink-faint hover:bg-coral-soft hover:text-coral"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        aria-label={`${t.actions.reopen} "${item.title}"`}
                        title={t.actions.reopen}
                        onClick={() => onToggleComplete(item)}
                        className="flex h-8 w-8 items-center justify-center rounded-full text-ink-faint hover:bg-sage-soft hover:text-sage"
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
      <ShowMore auto lang={lang} remaining={paged.remaining} onShowMore={paged.showMore} />

      {pausing && (
        <PauseDialog
          title={pausing.title}
          minDate={addDays(today, 1)}
          lang={lang}
          onClose={() => setPausing(null)}
          onPause={(resumeDate) => {
            onPauseItem(pausing, resumeDate);
            setPausing(null);
          }}
        />
      )}

      {selecting && (
        <SelectionBar
          count={selected.length}
          total={filtered.length}
          completable={completable.length}
          lang={lang}
          onToggleAll={() =>
            setSelectedIds(
              new Set(selected.length === filtered.length ? [] : filtered.map((i) => i.id))
            )
          }
          onComplete={() => {
            onBulkComplete(completable);
            setSelectedIds(null);
          }}
          onRemove={async () => {
            if (await onBulkRemove(selected)) setSelectedIds(null);
          }}
          onClose={() => setSelectedIds(null)}
        />
      )}
    </div>
  );
};
