import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Plus,
} from 'lucide-react';
import type { AppSettings, CalendarViewMode, ScheduleItem } from '../types';
import { CATEGORY_STYLE, translations } from '../lib/i18n';
import {
  computeEventColumns,
  findNextAvailableSlot,
  getOccurrencesForDate,
  hasConflictsOnDate,
} from '../lib/schedule';
import type { PositionedOccurrence } from '../lib/schedule';
import {
  addDays,
  formatDateLabel,
  formatDateString,
  formatDuration,
  formatMonthYear,
  formatTimeDisplay,
  getMonthGridDates,
  getWeekDates,
  getZonedNow,
  parseDateString,
  timeToMinutes,
} from '../lib/timezone';

import { DayHoverPopover, DayPreviewSheet } from './DayPreviewPopover';

interface CalendarViewProps {
  items: ScheduleItem[];
  settings: AppSettings;
  anchorDate: string;
  onChangeAnchorDate: (date: string) => void;
  onOpenQuickAdd: (prefillDate?: string, prefillTime?: string) => void;
  onEditItem: (item: ScheduleItem) => void;
  onToggleComplete: (item: ScheduleItem) => void;
  onReschedule: (itemId: string, newDate: string, newStartTime: string | null) => Promise<void>;
}

const HOURS = Array.from({ length: 15 }, (_, i) => i + 7); // 07:00 .. 21:00
const HOUR_HEIGHT = 58;

export const CalendarView: React.FC<CalendarViewProps> = ({
  items,
  settings,
  anchorDate,
  onChangeAnchorDate,
  onOpenQuickAdd,
  onEditItem,
  onToggleComplete,
  onReschedule,
}) => {
  const lang = settings.language;
  const tz = settings.timezone;
  const t = translations[lang];
  const isRtl = lang === 'ar';
  const todayStr = getZonedNow(tz).date;

  const [mode, setMode] = useState<CalendarViewMode>('week');
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [hoverPreview, setHoverPreview] = useState<{ date: string; rect: DOMRect } | null>(null);
  const [sheetDate, setSheetDate] = useState<string | null>(null);
  const hoverEnterRef = React.useRef<number | null>(null);
  const hoverLeaveRef = React.useRef<number | null>(null);

  const canHover = () =>
    typeof window !== 'undefined' && window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  const clearHoverTimers = () => {
    if (hoverEnterRef.current !== null) {
      window.clearTimeout(hoverEnterRef.current);
      hoverEnterRef.current = null;
    }
    if (hoverLeaveRef.current !== null) {
      window.clearTimeout(hoverLeaveRef.current);
      hoverLeaveRef.current = null;
    }
  };

  React.useEffect(() => {
    return () => clearHoverTimers();
  }, []);

  const scheduleHoverOpen = (dateStr: string, el: HTMLElement) => {
    if (!canHover() || draggingId) return;
    clearHoverTimers();
    const rect = el.getBoundingClientRect();
    hoverEnterRef.current = window.setTimeout(() => {
      setHoverPreview({ date: dateStr, rect });
    }, 150);
  };

  const scheduleHoverClose = () => {
    if (hoverEnterRef.current !== null) {
      window.clearTimeout(hoverEnterRef.current);
      hoverEnterRef.current = null;
    }
    hoverLeaveRef.current = window.setTimeout(() => {
      setHoverPreview(null);
    }, 180);
  };

  const keepHoverOpen = () => {
    if (hoverLeaveRef.current !== null) {
      window.clearTimeout(hoverLeaveRef.current);
      hoverLeaveRef.current = null;
    }
  };

  const workStartMin = timeToMinutes(settings.workingHours.startTime);
  const workEndMin = timeToMinutes(settings.workingHours.endTime);

  const weekDates = useMemo(
    () => getWeekDates(anchorDate, settings.weekStartsOn),
    [anchorDate, settings.weekStartsOn]
  );

  const { year, month } = parseDateString(anchorDate);
  const monthGrid = useMemo(
    () => getMonthGridDates(year, month, settings.weekStartsOn),
    [year, month, settings.weekStartsOn]
  );

  const nextFreeSlot = useMemo(
    () => findNextAvailableSlot(items, settings.workingHours, 60, tz, 14),
    [items, settings.workingHours, tz]
  );

  const agendaDates = useMemo(
    () => Array.from({ length: 14 }, (_, i) => addDays(anchorDate, i)),
    [anchorDate]
  );

  const navigate = (dir: -1 | 1) => {
    if (mode === 'day') onChangeAnchorDate(addDays(anchorDate, dir));
    else if (mode === 'week') onChangeAnchorDate(addDays(anchorDate, dir * 7));
    else if (mode === 'agenda') onChangeAnchorDate(addDays(anchorDate, dir * 14));
    else {
      const nextMonth = month + dir;
      const dt = new Date(Date.UTC(year, nextMonth - 1, 1));
      onChangeAnchorDate(formatDateString(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 1));
    }
  };

  const titleLabel =
    mode === 'day'
      ? formatDateLabel(anchorDate, lang, { weekday: 'long', month: 'long', year: true })
      : mode === 'week'
        ? `${formatDateLabel(weekDates[0], lang, { month: 'short' })} – ${formatDateLabel(weekDates[6], lang, { month: 'short', year: true })}`
        : formatMonthYear(year, month, lang);

  const handleDropOnSlot = async (targetDate: string, hour: number | null) => {
    setDropTarget(null);
    if (!draggingId) return;
    const itemId = draggingId;
    setDraggingId(null);
    const timeStr = hour !== null ? `${String(hour).padStart(2, '0')}:00` : null;
    await onReschedule(itemId, targetDate, timeStr);
  };

  const PrevIcon = isRtl ? ChevronRight : ChevronLeft;
  const NextIcon = isRtl ? ChevronLeft : ChevronRight;

  const renderEventBlock = (pos: PositionedOccurrence, compact = false) => {
    const occ = pos.occurrence;
    const cat = CATEGORY_STYLE[occ.item.category];
    const done = occ.item.status === 'completed';
    const startMin = occ.startMinutes ?? 9 * 60;
    const endMin = occ.endMinutes ?? startMin + 45;
    const topPx = Math.max(0, ((startMin - HOURS[0] * 60) / 60) * HOUR_HEIGHT);
    const heightPx = Math.max(30, ((endMin - startMin) / 60) * HOUR_HEIGHT - 3);
    const widthPct = 100 / pos.totalColumns;
    const leftPct = pos.column * widthPct;

    return (
      <button
        key={occ.occurrenceId}
        type="button"
        draggable={!occ.isRecurringInstance}
        onDragStart={(e) => {
          setDraggingId(occ.item.id);
          e.dataTransfer.setData('text/plain', occ.item.id);
          e.dataTransfer.effectAllowed = 'move';
        }}
        onDragEnd={() => {
          setDraggingId(null);
          setDropTarget(null);
        }}
        onClick={(e) => {
          e.stopPropagation();
          onEditItem(occ.item);
        }}
        style={{
          top: `${topPx}px`,
          height: `${heightPx}px`,
          insetInlineStart: `calc(${leftPct}% + 2px)`,
          width: `calc(${widthPct}% - 4px)`,
        }}
        className={`absolute z-10 overflow-hidden rounded-lg border px-2 py-1 text-start transition-transform hover:z-20 ${
          occ.hasConflict
            ? 'border-coral/60 bg-coral-soft text-coral'
            : `${cat.border} ${cat.softBg} ${cat.text}`
        } ${done ? 'opacity-50 line-through' : ''}`}
      >
        <div className="flex items-start justify-between gap-1">
          <p className={`truncate font-semibold leading-tight ${compact ? 'text-[11px]' : 'text-xs'}`}>
            {occ.item.title}
          </p>
          {occ.hasConflict && <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />}
        </div>
        {heightPx >= 42 && (
          <p className="mt-0.5 truncate text-[10px] opacity-80 tabular-nums">
            {formatTimeDisplay(occ.startTime, lang)}
            {occ.item.person ? ` · ${occ.item.person}` : ''}
          </p>
        )}
      </button>
    );
  };

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 pb-10">
      {/* Calendar Header */}
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-ink sm:text-2xl">{titleLabel}</h1>
          <p className="mt-1 text-xs text-ink-muted">
            {t.calendar.dragHint}
            {nextFreeSlot && (
              <>
                <span className="mx-2 text-ink-faint" aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => onOpenQuickAdd(nextFreeSlot.date, nextFreeSlot.slot.startTime)}
                  className="font-medium text-sage hover:underline tabular-nums"
                >
                  {t.calendar.nextFreeSlot}: {formatDateLabel(nextFreeSlot.date, lang, { weekday: 'short', month: 'short' })}{' '}
                  {formatTimeDisplay(nextFreeSlot.slot.startTime, lang)}
                </button>
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Segmented view switcher */}
          <div className="amta-scroll flex max-w-full items-center overflow-x-auto rounded-xl border border-border-hair bg-surface-subtle p-1" role="tablist">
            {(['day', 'week', 'month', 'agenda'] as CalendarViewMode[]).map((m) => (
              <button
                key={m}
                type="button"
                role="tab"
                aria-selected={mode === m}
                onClick={() => setMode(m)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  mode === m ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted hover:text-ink'
                }`}
              >
                {t.calendar[m]}
              </button>
            ))}
          </div>

          <div className="flex items-center rounded-xl border border-border-hair bg-surface p-0.5">
            <button
              type="button"
              aria-label={lang === 'ar' ? 'السابق' : 'Previous'}
              onClick={() => navigate(-1)}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-subtle hover:text-ink"
            >
              <PrevIcon className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => onChangeAnchorDate(todayStr)}
              className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-ink hover:bg-surface-subtle whitespace-nowrap"
            >
              {t.actions.today}
            </button>
            <button
              type="button"
              aria-label={lang === 'ar' ? 'التالي' : 'Next'}
              onClick={() => navigate(1)}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-subtle hover:text-ink"
            >
              <NextIcon className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Day / Week Grid */}
      {(mode === 'day' || mode === 'week') && (() => {
        const cols = mode === 'day' ? [anchorDate] : weekDates;
        return (
          <div className="overflow-hidden rounded-2xl border border-border-hair bg-surface">
            <div className="amta-scroll overflow-x-auto">
              <div className={mode === 'week' ? 'min-w-[760px]' : 'w-full'}>
                {/* Column headers */}
                <div
                  className={`grid border-b border-border-hair ${
                    mode === 'day'
                      ? 'grid-cols-[50px_minmax(0,1fr)] sm:grid-cols-[64px_minmax(0,1fr)]'
                      : 'grid-cols-[52px_repeat(7,minmax(0,1fr))] sm:grid-cols-[64px_repeat(7,minmax(0,1fr))]'
                  }`}
                >
                  <div className="border-e border-border-hair p-2" />
                  {cols.map((dateStr) => {
                    const isCurrent = dateStr === todayStr;
                    const wd = new Date(dateStr + 'T12:00:00Z').getUTCDay();
                    const isWorkDay = settings.workingHours.workingDays.includes(wd);
                    const hasConf = hasConflictsOnDate(items, dateStr);
                    return (
                      <button
                        key={dateStr}
                        type="button"
                        onMouseEnter={(e) => scheduleHoverOpen(dateStr, e.currentTarget)}
                        onMouseLeave={scheduleHoverClose}
                        onClick={() => {
                          setHoverPreview(null);
                          if (!canHover() || window.innerWidth < 640) {
                            onChangeAnchorDate(dateStr);
                            setSheetDate(dateStr);
                          } else {
                            onChangeAnchorDate(dateStr);
                            if (mode === 'week') setMode('day');
                          }
                        }}
                        className={`flex flex-col items-center justify-center border-e border-border-hair py-2.5 last:border-e-0 transition-colors hover:bg-surface-subtle/60 ${
                          !isWorkDay ? 'bg-surface-subtle/40' : ''
                        }`}
                      >
                        <span className="text-[11px] font-medium text-ink-muted">
                          {t.weekdaysShort[wd]}
                        </span>
                        <span
                          className={`mt-1 flex h-7 w-7 items-center justify-center rounded-full text-sm font-semibold tabular-nums ${
                            isCurrent ? 'bg-sage text-white dark:text-[#0D151B]' : 'text-ink'
                          }`}
                        >
                          {Number(dateStr.split('-')[2])}
                        </span>
                        {hasConf && (
                          <span className="mt-0.5 text-[10px] font-medium text-coral">
                            {t.today.conflict}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* All-day row */}
                <div
                  className={`grid border-b border-border-hair bg-surface-subtle/30 ${
                    mode === 'day'
                      ? 'grid-cols-[50px_minmax(0,1fr)] sm:grid-cols-[64px_minmax(0,1fr)]'
                      : 'grid-cols-[52px_repeat(7,minmax(0,1fr))] sm:grid-cols-[64px_repeat(7,minmax(0,1fr))]'
                  }`}
                >
                  <div className="flex items-center justify-end border-e border-border-hair px-2 py-2 text-[10px] text-ink-faint">
                    {t.today.allDay}
                  </div>
                  {cols.map((dateStr) => {
                    const allDayItems = getOccurrencesForDate(items, dateStr, true).filter(
                      (o) => o.startMinutes === null
                    );
                    return (
                      <div
                        key={dateStr}
                        className="flex min-h-[34px] flex-col gap-1 border-e border-border-hair p-1 last:border-e-0"
                      >
                        {allDayItems.map((occ) => (
                          <button
                            key={occ.occurrenceId}
                            type="button"
                            onClick={() => onEditItem(occ.item)}
                            className={`truncate rounded-md px-2 py-0.5 text-start text-[11px] font-medium ${CATEGORY_STYLE[occ.item.category].softBg} ${CATEGORY_STYLE[occ.item.category].text}`}
                          >
                            {occ.item.title}
                          </button>
                        ))}
                      </div>
                    );
                  })}
                </div>

                {/* Hourly time grid */}
                <div
                  className={`relative grid ${
                    mode === 'day'
                      ? 'grid-cols-[50px_minmax(0,1fr)] sm:grid-cols-[64px_minmax(0,1fr)]'
                      : 'grid-cols-[52px_repeat(7,minmax(0,1fr))] sm:grid-cols-[64px_repeat(7,minmax(0,1fr))]'
                  }`}
                >
                  {/* Hour labels column */}
                  <div className="border-e border-border-hair">
                    {HOURS.map((h) => (
                      <div
                        key={h}
                        style={{ height: `${HOUR_HEIGHT}px` }}
                        className="flex items-start justify-end px-1.5 pt-1 text-[10px] text-ink-faint tabular-nums sm:px-2 sm:text-[11px]"
                      >
                        {`${String(h).padStart(2, '0')}:00`}
                      </div>
                    ))}
                  </div>

                  {/* Day columns */}
                  {cols.map((dateStr) => {
                    const wd = new Date(dateStr + 'T12:00:00Z').getUTCDay();
                    const isWorkDay = settings.workingHours.workingDays.includes(wd);
                    const timedOccs = getOccurrencesForDate(items, dateStr, true).filter(
                      (o) => o.startMinutes !== null
                    );

                    return (
                      <div
                        key={dateStr}
                        className="relative border-e border-border-hair last:border-e-0"
                      >
                        {HOURS.map((h) => {
                          const slotMin = h * 60;
                          const inWorkHours = isWorkDay && slotMin >= workStartMin && slotMin < workEndMin;
                          const slotKey = `${dateStr}-${h}`;
                          const isHovered = dropTarget === slotKey;
                          return (
                            <div
                              key={h}
                              style={{ height: `${HOUR_HEIGHT}px` }}
                              onDragOver={(e) => {
                                e.preventDefault();
                                setDropTarget(slotKey);
                              }}
                              onDragLeave={() => {
                                if (dropTarget === slotKey) setDropTarget(null);
                              }}
                              onDrop={(e) => {
                                e.preventDefault();
                                void handleDropOnSlot(dateStr, h);
                              }}
                              onClick={() => onOpenQuickAdd(dateStr, `${String(h).padStart(2, '0')}:00`)}
                              className={`cursor-pointer border-b border-border-hair/60 transition-colors last:border-b-0 ${
                                isHovered
                                  ? 'bg-sage-soft/80'
                                  : inWorkHours
                                    ? 'hover:bg-sage-soft/25'
                                    : 'bg-surface-subtle/45 hover:bg-surface-subtle/80'
                              }`}
                            />
                          );
                        })}

                        {computeEventColumns(timedOccs).map((pos) => renderEventBlock(pos, mode === 'week'))}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Month View */}
      {mode === 'month' && (
        <div className="space-y-4">
          <div className="overflow-hidden rounded-2xl border border-border-hair bg-surface">
            <div className="grid grid-cols-7 border-b border-border-hair bg-surface-subtle/40">
              {Array.from({ length: 7 }, (_, i) => (settings.weekStartsOn + i) % 7).map((wd) => (
                <div key={wd} className="py-2 text-center text-[11px] font-medium text-ink-muted sm:py-2.5 sm:text-xs">
                  {t.weekdaysShort[wd]}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7">
              {monthGrid.map((dateStr) => {
                const p = parseDateString(dateStr);
                const inMonth = p.month === month;
                const isCurrent = dateStr === todayStr;
                const isSelected = dateStr === anchorDate;
                const occs = getOccurrencesForDate(items, dateStr, true);
                const hasConf = occs.some((o) => o.hasConflict);
                const isDrop = dropTarget === dateStr;
                return (
                  <div
                    key={dateStr}
                    role="button"
                    tabIndex={0}
                    aria-label={`${formatDateLabel(dateStr, lang, { weekday: 'long', month: 'long' })} (${occs.length})`}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDropTarget(dateStr);
                    }}
                    onDragLeave={() => {
                      if (dropTarget === dateStr) setDropTarget(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      void handleDropOnSlot(dateStr, null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onChangeAnchorDate(dateStr);
                        setSheetDate(dateStr);
                      }
                    }}
                    onMouseEnter={(e) => scheduleHoverOpen(dateStr, e.currentTarget)}
                    onMouseLeave={scheduleHoverClose}
                    onClick={() => {
                      setHoverPreview(null);
                      onChangeAnchorDate(dateStr);
                      setSheetDate(dateStr);
                    }}
                    className={`group relative min-h-[62px] cursor-pointer border-b border-e border-border-hair p-1.5 transition-all sm:min-h-[108px] sm:p-2 ${
                      isDrop
                        ? 'bg-sage-soft'
                        : isSelected && !isCurrent
                          ? 'bg-sage-soft/45 sm:bg-sage-soft/25'
                          : inMonth
                            ? 'bg-surface hover:bg-surface-subtle/60'
                            : 'bg-surface-subtle/30 text-ink-faint'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-medium tabular-nums transition-transform group-hover:scale-105 ${
                          isCurrent
                            ? 'bg-sage text-white dark:text-[#0D151B]'
                            : isSelected
                              ? 'bg-surface-subtle text-sage ring-1 ring-sage/40 sm:bg-sage-soft sm:text-sage sm:ring-0'
                              : inMonth
                                ? 'text-ink'
                                : 'text-ink-faint'
                        }`}
                      >
                        {p.day}
                      </span>
                      <div className="flex items-center gap-1">
                        {hasConf && <span className="text-[10px] font-bold text-coral" aria-label={t.today.conflict}>!</span>}
                        {occs.length > 0 && (
                          <span className="hidden rounded-md bg-surface-subtle px-1 py-0.5 text-[10px] font-medium text-ink-muted tabular-nums sm:inline">
                            {occs.length}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Mobile: crisp stacked dot indicators + overflow count */}
                    <div className="mt-1.5 flex flex-wrap items-center gap-1 sm:hidden">
                      {occs.slice(0, 3).map((occ) => (
                        <span
                          key={occ.occurrenceId}
                          className={`h-1.5 w-1.5 rounded-full transition-transform ${occ.hasConflict ? 'bg-coral' : CATEGORY_STYLE[occ.item.category].dot}`}
                        />
                      ))}
                      {occs.length > 3 && (
                        <span className="text-[9px] font-semibold text-sage tabular-nums">+{occs.length - 3}</span>
                      )}
                    </div>

                    {/* Desktop/tablet: compact pills + interactive +N trigger */}
                    <div className="mt-1.5 hidden space-y-1 sm:block">
                      {occs.slice(0, 2).map((occ) => (
                        <button
                          key={occ.occurrenceId}
                          type="button"
                          draggable={!occ.isRecurringInstance}
                          onDragStart={(e) => {
                            setHoverPreview(null);
                            setDraggingId(occ.item.id);
                            e.dataTransfer.setData('text/plain', occ.item.id);
                          }}
                          onClick={(e) => {
                            e.stopPropagation();
                            setHoverPreview(null);
                            onEditItem(occ.item);
                          }}
                          className={`flex w-full items-center gap-1 truncate rounded-md px-1.5 py-0.5 text-start text-[11px] transition-opacity ${
                            occ.hasConflict
                              ? 'bg-coral-soft text-coral'
                              : `${CATEGORY_STYLE[occ.item.category].softBg} ${CATEGORY_STYLE[occ.item.category].text}`
                          } ${occ.item.status === 'completed' ? 'opacity-50 line-through' : ''}`}
                        >
                          <span className="truncate font-medium">{occ.item.title}</span>
                        </button>
                      ))}
                      {occs.length > 2 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setHoverPreview(null);
                            setSheetDate(dateStr);
                          }}
                          className="inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-semibold text-sage transition-colors hover:bg-sage-soft tabular-nums"
                        >
                          +{occs.length - 2} {lang === 'ar' ? 'أخرى' : 'more'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Mobile selected-day schedule preview directly under Month grid */}
          <div className="rounded-2xl border border-border-hair bg-surface sm:hidden">
            <div className="flex items-center justify-between border-b border-border-hair px-4 py-3">
              <h2 className="text-sm font-semibold text-ink">
                {formatDateLabel(anchorDate, lang, { weekday: 'long', month: 'short' })}
              </h2>
              <button
                type="button"
                aria-label={t.actions.quickAdd}
                onClick={() => onOpenQuickAdd(anchorDate)}
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-sage-soft text-sage"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
            {(() => {
              const selOccs = getOccurrencesForDate(items, anchorDate, true);
              if (selOccs.length === 0) {
                return <p className="px-4 py-5 text-xs text-ink-muted">{t.calendar.noEvents}</p>;
              }
              return (
                <ul className="divide-y divide-border-hair">
                  {selOccs.map((occ) => (
                    <li key={occ.occurrenceId}>
                      <button
                        type="button"
                        onClick={() => onEditItem(occ.item)}
                        className="flex w-full items-center gap-3 px-4 py-3 text-start"
                      >
                        <span className={`h-2 w-2 shrink-0 rounded-full ${occ.hasConflict ? 'bg-coral' : CATEGORY_STYLE[occ.item.category].dot}`} />
                        <span className="min-w-0 flex-1 truncate text-sm font-medium text-ink">
                          {occ.item.title}
                        </span>
                        <span className="shrink-0 text-xs text-ink-muted tabular-nums">
                          {occ.startTime ? formatTimeDisplay(occ.startTime, lang) : t.today.allDay}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              );
            })()}
          </div>
        </div>
      )}

      {/* Agenda View */}
      {mode === 'agenda' && (
        <div className="space-y-4">
          {agendaDates.map((dateStr) => {
            const occs = getOccurrencesForDate(items, dateStr, true);
            if (occs.length === 0) return null;
            return (
              <section key={dateStr} className="rounded-2xl border border-border-hair bg-surface">
                <div className="flex items-center justify-between border-b border-border-hair px-5 py-3">
                  <h2 className="text-sm font-semibold text-ink">
                    {formatDateLabel(dateStr, lang, { weekday: 'long', month: 'long' })}
                    {dateStr === todayStr && (
                      <span className="ms-2 text-xs font-medium text-sage">· {t.actions.today}</span>
                    )}
                  </h2>
                  <button
                    type="button"
                    aria-label={t.actions.quickAdd}
                    onClick={() => onOpenQuickAdd(dateStr)}
                    className="flex h-7 w-7 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-subtle hover:text-sage"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
                <ul className="divide-y divide-border-hair">
                  {occs.map((occ) => (
                    <li key={occ.occurrenceId} className="flex items-center gap-3 px-4 py-3.5 sm:gap-4 sm:px-5">
                      <div className="w-16 shrink-0 text-xs font-medium text-ink-muted tabular-nums sm:w-20">
                        {occ.startTime ? formatTimeDisplay(occ.startTime, lang) : t.today.allDay}
                      </div>
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${occ.hasConflict ? 'bg-coral' : CATEGORY_STYLE[occ.item.category].dot}`}
                        aria-hidden="true"
                      />
                      <button
                        type="button"
                        onClick={() => onEditItem(occ.item)}
                        className="min-w-0 flex-1 text-start"
                      >
                        <p className={`text-sm font-medium ${occ.item.status === 'completed' ? 'text-ink-faint line-through' : 'text-ink'}`}>
                          {occ.item.title}
                        </p>
                        <p className="mt-0.5 text-xs text-ink-muted">
                          {[
                            t.types[occ.item.type],
                            occ.startTime ? formatDuration(occ.item.durationMinutes, lang) : '',
                            occ.item.person,
                            occ.item.location,
                            occ.hasConflict ? t.today.conflict : '',
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
          {agendaDates.every((d) => getOccurrencesForDate(items, d, true).length === 0) && (
            <div className="rounded-2xl border border-border-hair bg-surface px-6 py-12 text-center text-sm text-ink-muted">
              {t.calendar.noEvents}
            </div>
          )}
        </div>
      )}

      {/* Desktop Hover Day Preview Popover (viewport-clamped portal) */}
      <DayHoverPopover
        anchorRect={hoverPreview?.rect || null}
        dateStr={hoverPreview?.date || anchorDate}
        occurrences={hoverPreview ? getOccurrencesForDate(items, hoverPreview.date, true) : []}
        lang={lang}
        todayStr={todayStr}
        onMouseEnter={keepHoverOpen}
        onMouseLeave={scheduleHoverClose}
        onAddForDate={(d) => onOpenQuickAdd(d)}
        onEditItem={onEditItem}
        onToggleComplete={onToggleComplete}
        onClose={() => setHoverPreview(null)}
      />

      {/* Mobile Tap & Click-to-expand Animated Day Preview Sheet */}
      <DayPreviewSheet
        open={Boolean(sheetDate)}
        dateStr={sheetDate || anchorDate}
        occurrences={sheetDate ? getOccurrencesForDate(items, sheetDate, true) : []}
        lang={lang}
        todayStr={todayStr}
        onClose={() => setSheetDate(null)}
        onAddForDate={(d) => onOpenQuickAdd(d)}
        onEditItem={onEditItem}
        onToggleComplete={onToggleComplete}
      />
    </div>
  );
};
