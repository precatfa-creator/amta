import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus, Sparkle } from 'lucide-react';
import type { AppSettings, CalendarViewMode, ResolvedOccurrence, ScheduleItem } from '../types';
import { getCategoryStyle, getTypeLabel, translations } from '../lib/i18n';
import { findNextAvailableSlot, getOccurrencesForDate } from '../lib/schedule';
import { trimMonthGrid } from '../lib/calendarGrid';
import {
  addDays,
  formatDateLabel,
  formatDateString,
  formatDuration,
  formatMonthYear,
  formatTimeDisplay,
  getMonthGridDates,
  getWeekDates,
  getWeekday,
  getZonedNow,
  parseDateString,
} from '../lib/timezone';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { useSwipe } from '../hooks/useSwipe';
import { CompleteButton } from './CompleteButton';
import { DayHoverPopover, DayPreviewSheet } from './DayPreviewPopover';
import { TimeGrid } from './TimeGrid';

interface CalendarViewProps {
  items: ScheduleItem[];
  settings: AppSettings;
  anchorDate: string;
  onChangeAnchorDate: (date: string) => void;
  onOpenQuickAdd: (prefillDate?: string, prefillTime?: string) => void;
  onEditItem: (item: ScheduleItem) => void;
  onToggleComplete: (item: ScheduleItem) => void;
  onReschedule: (
    itemId: string,
    newDate: string,
    newStartTime: string | null,
    newDuration?: number
  ) => Promise<void>;
}

const MODES: CalendarViewMode[] = ['day', 'week', 'month', 'agenda'];
const MODE_STORAGE_KEY = 'amta-calendar-mode';
const AGENDA_DAYS = 14;

function loadMode(isPhone: boolean): CalendarViewMode {
  try {
    const saved = MODES.find((m) => m === localStorage.getItem(MODE_STORAGE_KEY));
    if (saved) return saved;
  } catch {}
  return isPhone ? 'day' : 'week';
}

/** Re-renders every half minute so that the "now" line keeps moving. */
function useZonedNow(timezone: string) {
  const [, refresh] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => refresh((n) => n + 1), 30_000);
    return () => window.clearInterval(id);
  }, []);
  return getZonedNow(timezone);
}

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
  const isAr = lang === 'ar';
  const t = translations[lang];
  const now = useZonedNow(settings.timezone);
  const isPhone = useMediaQuery('(max-width: 639px)');

  const [mode, setMode] = useState<CalendarViewMode>(() => loadMode(isPhone));
  const [direction, setDirection] = useState<1 | -1>(1);
  const [sheetDate, setSheetDate] = useState<string | null>(null);

  const selectMode = (next: CalendarViewMode) => {
    setMode(next);
    try {
      localStorage.setItem(MODE_STORAGE_KEY, next);
    } catch {}
  };

  const goTo = (date: string) => {
    if (date === anchorDate) return;
    setDirection(date > anchorDate ? 1 : -1);
    onChangeAnchorDate(date);
  };

  const { year, month } = parseDateString(anchorDate);

  // Seven columns are unreadable on a phone, so "week" becomes three days there.
  const gridDays = useMemo(() => {
    if (mode === 'day') return [anchorDate];
    if (isPhone) return [0, 1, 2].map((i) => addDays(anchorDate, i));
    return getWeekDates(anchorDate, settings.weekStartsOn);
  }, [mode, isPhone, anchorDate, settings.weekStartsOn]);

  const navigate = (dir: 1 | -1) => {
    if (mode === 'month') {
      const target = new Date(Date.UTC(year, month - 1 + dir, 1));
      const first = formatDateString(target.getUTCFullYear(), target.getUTCMonth() + 1, 1);
      goTo(now.date.slice(0, 7) === first.slice(0, 7) ? now.date : first);
      return;
    }
    goTo(addDays(anchorDate, dir * (mode === 'agenda' ? AGENDA_DAYS : gridDays.length)));
  };

  const nextFreeSlot = useMemo(
    () => findNextAvailableSlot(items, settings.workingHours, 60, settings.timezone, 14),
    [items, settings.workingHours, settings.timezone]
  );

  const title =
    mode === 'day' && !isPhone
      ? formatDateLabel(anchorDate, lang, { weekday: 'long', month: 'long', year: true })
      : formatMonthYear(year, month, lang);

  const isTimeGrid = mode === 'day' || mode === 'week';
  const todayVisible = isTimeGrid ? gridDays.includes(now.date) : anchorDate === now.date;
  const PrevIcon = isAr ? ChevronRight : ChevronLeft;
  const NextIcon = isAr ? ChevronLeft : ChevronRight;
  const modeLabel = (m: CalendarViewMode) =>
    m === 'week' && isPhone ? (isAr ? '3 أيام' : '3 days') : t.calendar[m];
  const slide = direction === 1 ? 'animate-amta-slide-next' : 'animate-amta-slide-prev';

  return (
    <div
      className={`mx-auto flex w-full max-w-6xl flex-col gap-3 sm:gap-4 ${
        isTimeGrid
          ? 'h-[calc(100dvh-52px-4.75rem-12px-env(safe-area-inset-bottom))] min-h-[420px] md:h-[calc(100dvh-3rem)]'
          : 'pb-6'
      }`}
    >
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-3">
        <h1 className="min-w-0 flex-1 truncate text-xl font-bold tracking-tight text-ink sm:text-2xl">
          {title}
        </h1>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => goTo(now.date)}
            disabled={todayVisible}
            className="h-9 rounded-xl px-3 text-sm font-medium text-sage transition-colors hover:bg-sage-soft disabled:text-ink-faint disabled:hover:bg-transparent"
          >
            {t.actions.today}
          </button>
          <button
            type="button"
            aria-label={isAr ? 'السابق' : 'Previous'}
            onClick={() => navigate(-1)}
            className="flex h-9 w-9 items-center justify-center rounded-xl text-ink-muted transition-colors hover:bg-surface-subtle hover:text-ink"
          >
            <PrevIcon className="h-5 w-5" />
          </button>
          <button
            type="button"
            aria-label={isAr ? 'التالي' : 'Next'}
            onClick={() => navigate(1)}
            className="flex h-9 w-9 items-center justify-center rounded-xl text-ink-muted transition-colors hover:bg-surface-subtle hover:text-ink"
          >
            <NextIcon className="h-5 w-5" />
          </button>
        </div>

        <ModeSwitcher mode={mode} labels={modeLabel} onSelect={selectMode} isRtl={isAr} />
      </div>

      {nextFreeSlot && (
        <button
          type="button"
          onClick={() => onOpenQuickAdd(nextFreeSlot.date, nextFreeSlot.slot.startTime)}
          className="hidden shrink-0 items-center gap-1.5 self-start text-sm font-medium text-sage tabular-nums hover:underline md:flex"
        >
          <Sparkle className="h-3.5 w-3.5" aria-hidden="true" />
          {t.calendar.nextFreeSlot}:{' '}
          {formatDateLabel(nextFreeSlot.date, lang, { weekday: 'short', month: 'short' })}{' '}
          {formatTimeDisplay(nextFreeSlot.slot.startTime, lang)}
        </button>
      )}

      {mode === 'day' && (
        <WeekStrip
          anchorDate={anchorDate}
          todayStr={now.date}
          items={items}
          settings={settings}
          slideClass={slide}
          onSelect={goTo}
        />
      )}

      {isTimeGrid && (
        <TimeGrid
          days={gridDays}
          items={items}
          settings={settings}
          todayStr={now.date}
          nowMinutes={now.minutes}
          showDayHeader={mode === 'week'}
          onPickDay={(date) => {
            goTo(date);
            selectMode('day');
          }}
          onSlot={onOpenQuickAdd}
          onEditItem={onEditItem}
          onMove={(id, date, time, duration) => void onReschedule(id, date, time, duration)}
          onSwipe={navigate}
        />
      )}

      {mode === 'month' && (
        <MonthView
          key={`${year}-${month}`}
          slideClass={slide}
          items={items}
          settings={settings}
          anchorDate={anchorDate}
          todayStr={now.date}
          isPhone={isPhone}
          onSelectDate={goTo}
          onSwipe={navigate}
          onOpenDay={setSheetDate}
          onOpenQuickAdd={onOpenQuickAdd}
          onEditItem={onEditItem}
          onToggleComplete={onToggleComplete}
          onDropOnDate={(id, date) => void onReschedule(id, date, null)}
        />
      )}

      {mode === 'agenda' && (
        <AgendaView
          items={items}
          lang={lang}
          startDate={anchorDate}
          todayStr={now.date}
          onOpenQuickAdd={onOpenQuickAdd}
          onEditItem={onEditItem}
          onToggleComplete={onToggleComplete}
        />
      )}

      <DayPreviewSheet
        open={sheetDate !== null}
        dateStr={sheetDate || anchorDate}
        occurrences={sheetDate ? getOccurrencesForDate(items, sheetDate, true) : []}
        lang={lang}
        todayStr={now.date}
        onClose={() => setSheetDate(null)}
        onAddForDate={(d) => onOpenQuickAdd(d)}
        onEditItem={onEditItem}
        onToggleComplete={onToggleComplete}
      />
    </div>
  );
};

/* ---------- Header pieces ---------- */

const ModeSwitcher: React.FC<{
  mode: CalendarViewMode;
  labels: (mode: CalendarViewMode) => string;
  onSelect: (mode: CalendarViewMode) => void;
  isRtl: boolean;
}> = ({ mode, labels, onSelect, isRtl }) => {
  const index = MODES.indexOf(mode);
  return (
    <div
      role="group"
      className="relative grid w-full grid-cols-4 rounded-xl bg-surface-subtle p-1 sm:w-80"
    >
      <span
        aria-hidden="true"
        className="absolute inset-y-1 start-1 w-[calc((100%-0.5rem)/4)] rounded-lg bg-surface shadow-sm transition-transform duration-250 ease-out"
        style={{ transform: `translateX(${index * (isRtl ? -100 : 100)}%)` }}
      />
      {MODES.map((m) => (
        <button
          key={m}
          type="button"
          aria-pressed={mode === m}
          onClick={() => onSelect(m)}
          className={`relative h-8 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
            mode === m ? 'text-ink' : 'text-ink-muted hover:text-ink'
          }`}
        >
          {labels(m)}
        </button>
      ))}
    </div>
  );
};

const OccurrenceDots: React.FC<{ occurrences: ResolvedOccurrence[] }> = ({ occurrences }) => (
  <span className="flex h-1.5 items-center justify-center gap-0.5" aria-hidden="true">
    {occurrences.slice(0, 3).map((o) => (
      <span
        key={o.occurrenceId}
        className={`h-1.5 w-1.5 rounded-full ${
          o.hasConflict ? 'bg-coral' : getCategoryStyle(o.item.category).dot
        } ${o.item.status === 'completed' ? 'opacity-40' : ''}`}
      />
    ))}
  </span>
);

const WeekStrip: React.FC<{
  anchorDate: string;
  todayStr: string;
  items: ScheduleItem[];
  settings: AppSettings;
  slideClass: string;
  onSelect: (date: string) => void;
}> = ({ anchorDate, todayStr, items, settings, slideClass, onSelect }) => {
  const lang = settings.language;
  const t = translations[lang];
  const ref = useRef<HTMLDivElement>(null);
  const week = getWeekDates(anchorDate, settings.weekStartsOn);
  useSwipe(ref, {
    rtl: lang === 'ar',
    onSwipe: (dir) => onSelect(addDays(anchorDate, dir * 7)),
  });

  return (
    <div ref={ref} className="shrink-0 touch-pan-y">
      <div key={week[0]} className={`grid grid-cols-7 ${slideClass}`}>
        {week.map((date) => {
          const selected = date === anchorDate;
          const isToday = date === todayStr;
          const occurrences = getOccurrencesForDate(items, date, true);
          return (
            <button
              key={date}
              type="button"
              onClick={() => onSelect(date)}
              aria-pressed={selected}
              aria-label={`${formatDateLabel(date, lang, { weekday: 'long', month: 'long' })} (${occurrences.length})`}
              className="group flex flex-col items-center gap-1 py-0.5"
            >
              <span className={`text-[11px] sm:text-xs ${isToday ? 'font-semibold text-sage' : 'text-ink-muted'}`}>
                {t.weekdaysShort[getWeekday(date)]}
              </span>
              <span
                className={`flex h-9 w-9 items-center justify-center rounded-full text-base font-semibold tabular-nums transition-colors ${
                  selected
                    ? 'bg-sage text-white dark:text-[#0D151B]'
                    : isToday
                      ? 'text-sage ring-1 ring-sage/50 ring-inset'
                      : 'text-ink group-hover:bg-surface-subtle'
                }`}
              >
                {Number(date.slice(8))}
              </span>
              <OccurrenceDots occurrences={occurrences} />
            </button>
          );
        })}
      </div>
    </div>
  );
};

/* ---------- Month ---------- */

interface MonthViewProps {
  items: ScheduleItem[];
  settings: AppSettings;
  anchorDate: string;
  todayStr: string;
  isPhone: boolean;
  slideClass: string;
  onSelectDate: (date: string) => void;
  onSwipe: (direction: 1 | -1) => void;
  onOpenDay: (date: string) => void;
  onOpenQuickAdd: (date: string) => void;
  onEditItem: (item: ScheduleItem) => void;
  onToggleComplete: (item: ScheduleItem) => void;
  onDropOnDate: (itemId: string, date: string) => void;
}

const MonthView: React.FC<MonthViewProps> = ({
  items,
  settings,
  anchorDate,
  todayStr,
  isPhone,
  slideClass,
  onSelectDate,
  onSwipe,
  onOpenDay,
  onOpenQuickAdd,
  onEditItem,
  onToggleComplete,
  onDropOnDate,
}) => {
  const lang = settings.language;
  const t = translations[lang];
  const gridRef = useRef<HTMLDivElement>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ date: string; rect: DOMRect } | null>(null);
  const openTimer = useRef(0);
  const closeTimer = useRef(0);

  useSwipe(gridRef, { rtl: lang === 'ar', onSwipe });
  useEffect(
    () => () => {
      window.clearTimeout(openTimer.current);
      window.clearTimeout(closeTimer.current);
    },
    []
  );

  const { year, month } = parseDateString(anchorDate);
  const cells = useMemo(
    () =>
      trimMonthGrid(getMonthGridDates(year, month, settings.weekStartsOn), month).map((date) => ({
        date,
        occurrences: getOccurrencesForDate(items, date, true),
      })),
    [items, year, month, settings.weekStartsOn]
  );

  const hidePreview = () => {
    window.clearTimeout(openTimer.current);
    setPreview(null);
  };
  const scheduleOpen = (date: string, el: HTMLElement) => {
    if (draggingId || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    window.clearTimeout(closeTimer.current);
    window.clearTimeout(openTimer.current);
    openTimer.current = window.setTimeout(
      () => setPreview({ date, rect: el.getBoundingClientRect() }),
      350
    );
  };
  const scheduleClose = () => {
    window.clearTimeout(openTimer.current);
    closeTimer.current = window.setTimeout(() => setPreview(null), 180);
  };

  const pickDate = (date: string) => {
    hidePreview();
    onSelectDate(date);
    // On a phone the chosen day is listed right below the month.
    if (!isPhone) onOpenDay(date);
  };

  return (
    <div className={`space-y-4 ${slideClass}`}>
      <div
        ref={gridRef}
        className="touch-pan-y overflow-hidden sm:rounded-2xl sm:border sm:border-border-hair sm:bg-surface"
      >
        <div className="grid grid-cols-7 sm:border-b sm:border-border-hair">
          {cells.slice(0, 7).map(({ date }) => (
            <div key={date} className="py-2 text-center text-[11px] font-medium text-ink-muted sm:text-xs">
              {t.weekdaysShort[getWeekday(date)]}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {cells.map(({ date, occurrences }) => {
            const inMonth = Number(date.slice(5, 7)) === month;
            const isToday = date === todayStr;
            const selected = date === anchorDate;
            return (
              <div
                key={date}
                role="button"
                tabIndex={0}
                aria-pressed={selected}
                aria-label={`${formatDateLabel(date, lang, { weekday: 'long', month: 'long' })} (${occurrences.length})`}
                onClick={() => pickDate(date)}
                onKeyDown={(e) => {
                  if (e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return;
                  e.preventDefault();
                  pickDate(date);
                }}
                onMouseEnter={(e) => scheduleOpen(date, e.currentTarget)}
                onMouseLeave={scheduleClose}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (dropTarget !== date) setDropTarget(date);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (draggingId) onDropOnDate(draggingId, date);
                  setDraggingId(null);
                  setDropTarget(null);
                }}
                className={`flex min-h-[54px] cursor-pointer flex-col items-center gap-1 pt-1 transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-sage sm:min-h-[112px] sm:items-stretch sm:border-s sm:border-t sm:border-border-hair/70 sm:p-1.5 sm:hover:bg-surface-subtle/50 sm:[&:nth-child(-n+7)]:border-t-0 sm:[&:nth-child(7n+1)]:border-s-0 ${
                  draggingId && dropTarget === date ? 'bg-sage-soft' : inMonth ? '' : 'opacity-45'
                }`}
              >
                <span
                  className={`flex h-9 w-9 items-center justify-center rounded-full text-base font-medium tabular-nums transition-colors sm:h-7 sm:w-7 sm:text-sm ${
                    selected && isPhone
                      ? 'bg-sage text-white dark:text-[#0D151B]'
                      : isToday
                        ? 'font-semibold text-sage ring-1 ring-sage/50 ring-inset sm:bg-sage sm:text-white sm:ring-0 sm:dark:text-[#0D151B]'
                        : 'text-ink'
                  }`}
                >
                  {Number(date.slice(8))}
                </span>

                <span className="sm:hidden">
                  <OccurrenceDots occurrences={occurrences} />
                </span>

                <div className="hidden space-y-1 sm:block">
                  {occurrences.slice(0, 3).map((o) => {
                    const cat = getCategoryStyle(o.item.category);
                    return (
                      <button
                        key={o.occurrenceId}
                        type="button"
                        draggable={!o.isRecurringInstance}
                        onDragStart={(e) => {
                          hidePreview();
                          setDraggingId(o.item.id);
                          e.dataTransfer.setData('text/plain', o.item.id);
                        }}
                        onDragEnd={() => {
                          setDraggingId(null);
                          setDropTarget(null);
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          hidePreview();
                          onEditItem(o.item);
                        }}
                        className={`block w-full truncate rounded-md px-1.5 py-0.5 text-start text-xs font-medium ${cat.softBg} ${cat.text} ${
                          o.hasConflict ? 'ring-1 ring-coral ring-inset' : ''
                        } ${o.item.status === 'completed' ? 'line-through opacity-50' : ''}`}
                      >
                        <span dir="auto" className="inline-block max-w-full truncate align-bottom">
                          {o.item.title}
                        </span>
                      </button>
                    );
                  })}
                  {occurrences.length > 3 && (
                    <span className="block px-1.5 text-xs font-medium text-ink-muted tabular-nums">
                      +{occurrences.length - 3}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {isPhone && (
        <DaySection
          date={anchorDate}
          occurrences={getOccurrencesForDate(items, anchorDate, true)}
          lang={lang}
          todayStr={todayStr}
          onOpenQuickAdd={onOpenQuickAdd}
          onEditItem={onEditItem}
          onToggleComplete={onToggleComplete}
        />
      )}

      <DayHoverPopover
        anchorRect={preview?.rect || null}
        dateStr={preview?.date || anchorDate}
        occurrences={preview ? getOccurrencesForDate(items, preview.date, true) : []}
        lang={lang}
        todayStr={todayStr}
        onMouseEnter={() => window.clearTimeout(closeTimer.current)}
        onMouseLeave={scheduleClose}
        onAddForDate={onOpenQuickAdd}
        onEditItem={onEditItem}
        onToggleComplete={onToggleComplete}
        onClose={hidePreview}
      />
    </div>
  );
};

/* ---------- Agenda ---------- */

interface DayListProps {
  lang: AppSettings['language'];
  todayStr: string;
  onOpenQuickAdd: (date: string) => void;
  onEditItem: (item: ScheduleItem) => void;
  onToggleComplete: (item: ScheduleItem) => void;
}

const AgendaView: React.FC<DayListProps & { items: ScheduleItem[]; startDate: string }> = ({
  items,
  startDate,
  ...listProps
}) => {
  const days = useMemo(
    () =>
      Array.from({ length: AGENDA_DAYS }, (_, i) => addDays(startDate, i))
        .map((date) => ({ date, occurrences: getOccurrencesForDate(items, date, true) }))
        .filter((day) => day.occurrences.length > 0),
    [items, startDate]
  );

  if (days.length === 0) {
    return (
      <p className="rounded-2xl border border-border-hair bg-surface px-6 py-12 text-center text-sm text-ink-muted">
        {translations[listProps.lang].calendar.noEvents}
      </p>
    );
  }
  return (
    <div className="space-y-5">
      {days.map((day) => (
        <DaySection key={day.date} {...day} {...listProps} />
      ))}
    </div>
  );
};

const DaySection: React.FC<DayListProps & { date: string; occurrences: ResolvedOccurrence[] }> = ({
  date,
  occurrences,
  lang,
  todayStr,
  onOpenQuickAdd,
  onEditItem,
  onToggleComplete,
}) => {
  const t = translations[lang];
  return (
    <section>
      <div className="flex items-center justify-between pb-1.5">
        <h2 className="text-[15px] font-semibold text-ink">
          {formatDateLabel(date, lang, { weekday: 'long', month: 'long' })}
          {date === todayStr && <span className="ms-2 text-sm font-medium text-sage">{t.actions.today}</span>}
        </h2>
        <button
          type="button"
          aria-label={`${t.actions.quickAdd}: ${formatDateLabel(date, lang, { month: 'long' })}`}
          onClick={() => onOpenQuickAdd(date)}
          className="flex h-9 w-9 items-center justify-center rounded-xl text-sage transition-colors hover:bg-sage-soft"
        >
          <Plus className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
      <ul className="divide-y divide-border-hair overflow-hidden rounded-2xl border border-border-hair bg-surface">
        {occurrences.length === 0 && (
          <li className="px-4 py-5 text-sm text-ink-muted">{t.calendar.noEvents}</li>
        )}
        {occurrences.map((o) => {
          const done = o.item.status === 'completed';
          const details = [
            getTypeLabel(o.item.type, lang),
            o.startTime ? formatDuration(o.item.durationMinutes, lang) : '',
            o.item.person,
            o.item.location,
          ].filter(Boolean);
          return (
            <li key={o.occurrenceId} className="flex items-start gap-3 px-4 py-3">
              <CompleteButton
                done={done}
                urgent={o.hasConflict}
                label={`${done ? t.actions.reopen : t.actions.done} "${o.item.title}"`}
                onClick={() => onToggleComplete(o.item)}
              />
              <button type="button" onClick={() => onEditItem(o.item)} className="flex min-w-0 flex-1 items-start gap-3 text-start">
                <span className="min-w-0 flex-1">
                  <span className={`block text-[15px] font-medium ${done ? 'text-ink-faint line-through' : 'text-ink'}`}>
                    {o.item.title}
                  </span>
                  <span className="mt-0.5 block text-xs text-ink-muted">
                    {details.join(' · ')}
                    {o.hasConflict && <span className="font-medium text-coral"> · {t.today.conflict}</span>}
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-2 pt-0.5 text-sm text-ink-muted tabular-nums">
                  {o.startTime ? formatTimeDisplay(o.startTime, lang) : t.today.allDay}
                  <span className={`h-2 w-2 rounded-full ${getCategoryStyle(o.item.category).dot}`} aria-hidden="true" />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
};
