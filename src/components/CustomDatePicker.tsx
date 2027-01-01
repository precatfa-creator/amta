import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Calendar, ChevronDown, ChevronLeft, ChevronRight, X } from 'lucide-react';
import type { Language, ScheduleItem } from '../types';
import { translations } from '../lib/i18n';
import { getOccurrencesForDate } from '../lib/schedule';
import {
  addDays,
  formatDateLabel,
  formatMonthYear,
  getMonthGridDates,
  getZonedNow,
  parseDateString,
} from '../lib/timezone';

export interface CustomDatePickerProps {
  id?: string;
  value: string; // YYYY-MM-DD
  onChange: (date: string) => void;
  lang: Language;
  timezone: string;
  weekStartsOn?: 0 | 6 | 1;
  ariaLabel?: string;
  className?: string;
  size?: 'sm' | 'md';
  surface?: 'surface' | 'canvas';
  compact?: boolean;
  /** Show the trigger as a page title instead of a form field. */
  asTitle?: boolean;
  items?: ScheduleItem[];
}

const POPOVER_WIDTH = 304;
const POPOVER_EST_HEIGHT = 368;
const VIEWPORT_MARGIN = 12;

export const CustomDatePicker: React.FC<CustomDatePickerProps> = ({
  id,
  value,
  onChange,
  lang,
  timezone,
  weekStartsOn = 0,
  ariaLabel,
  className = '',
  size = 'md',
  surface = 'surface',
  compact = false,
  asTitle = false,
  items,
}) => {
  const t = translations[lang];
  const isRtl = lang === 'ar';
  const PrevIcon = isRtl ? ChevronRight : ChevronLeft;
  const NextIcon = isRtl ? ChevronLeft : ChevronRight;

  const zonedToday = useMemo(() => getZonedNow(timezone).date, [timezone]);
  const zonedTomorrow = useMemo(() => addDays(zonedToday, 1), [zonedToday]);
  const zonedNextWeek = useMemo(() => addDays(zonedToday, 7), [zonedToday]);

  const safeValue = /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : zonedToday;
  const parsedValue = useMemo(() => parseDateString(safeValue), [safeValue]);

  const [open, setOpen] = useState(false);
  const [viewMode, setViewMode] = useState<'days' | 'months'>('days');
  const [viewYear, setViewYear] = useState(parsedValue.year);
  const [viewMonth, setViewMonth] = useState(parsedValue.month);
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 : false
  );
  const [coords, setCoords] = useState<{ top: number; left: number; placeAbove: boolean }>({
    top: 0,
    left: 0,
    placeAbove: false,
  });

  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const media = window.matchMedia('(max-width: 639px)');
    const sync = () => setIsMobile(media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);

  // Reset viewed month whenever opened
  useEffect(() => {
    if (!open) return;
    const p = parseDateString(safeValue);
    setViewYear(p.year);
    setViewMonth(p.month);
    setViewMode('days');
  }, [open, safeValue]);

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const panelWidth = Math.min(POPOVER_WIDTH, vw - VIEWPORT_MARGIN * 2);

    const spaceBelow = vh - rect.bottom - VIEWPORT_MARGIN;
    const spaceAbove = rect.top - VIEWPORT_MARGIN;
    const placeAbove = spaceBelow < POPOVER_EST_HEIGHT && spaceAbove > spaceBelow;

    const top = placeAbove
      ? Math.max(VIEWPORT_MARGIN, rect.top - 6 - Math.min(POPOVER_EST_HEIGHT, spaceAbove))
      : Math.min(vh - VIEWPORT_MARGIN - 260, rect.bottom + 6);

    const rawLeft = isRtl ? rect.right - panelWidth : rect.left;
    const left = Math.max(VIEWPORT_MARGIN, Math.min(vw - panelWidth - VIEWPORT_MARGIN, rawLeft));

    setCoords({ top, left, placeAbove });
  }, [isRtl]);

  useLayoutEffect(() => {
    if (!open || isMobile) return;
    updatePosition();
  }, [open, isMobile, updatePosition]);

  useEffect(() => {
    if (!open) return;

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        panelRef.current &&
        !panelRef.current.contains(target) &&
        triggerRef.current &&
        !triggerRef.current.contains(target)
      ) {
        setOpen(false);
      }
    };

    const handleReposition = () => {
      if (!isMobile) updatePosition();
    };

    // Capture phase ensures Escape closes the date picker without dismissing a parent modal
    window.addEventListener('keydown', handleKey, { capture: true });
    if (!isMobile) {
      document.addEventListener('mousedown', handleOutside);
      window.addEventListener('resize', handleReposition);
      window.addEventListener('scroll', handleReposition, { capture: true, passive: true });
    }

    return () => {
      window.removeEventListener('keydown', handleKey, { capture: true });
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, { capture: true });
    };
  }, [open, isMobile, updatePosition]);

  const monthDates = useMemo(
    () => getMonthGridDates(viewYear, viewMonth, weekStartsOn),
    [viewYear, viewMonth, weekStartsOn]
  );

  const weekdayLabels = useMemo(() => {
    const locale = lang === 'ar' ? 'ar-LY-u-nu-latn' : 'en-GB-u-nu-latn';
    const fmt = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' });
    // 2023-01-01 is a Sunday (weekday index 0)
    return Array.from({ length: 7 }, (_, i) => {
      const dayIndex = (weekStartsOn + i) % 7;
      const dt = new Date(Date.UTC(2023, 0, 1 + dayIndex, 12, 0, 0));
      const raw = fmt.format(dt);
      return lang === 'ar' ? raw : raw.slice(0, 2);
    });
  }, [lang, weekStartsOn]);

  const monthLabels = useMemo(() => {
    const locale = lang === 'ar' ? 'ar-LY-u-nu-latn' : 'en-GB-u-nu-latn';
    const fmt = new Intl.DateTimeFormat(locale, { month: 'short', timeZone: 'UTC' });
    return Array.from({ length: 12 }, (_, idx) => ({
      month: idx + 1,
      label: fmt.format(new Date(Date.UTC(2026, idx, 15, 12, 0, 0))),
    }));
  }, [lang]);

  const busyCounts = useMemo(() => {
    if (!open || !items || items.length === 0) return null;
    const counts: Record<string, number> = {};
    for (const d of monthDates) {
      const occs = getOccurrencesForDate(items, d, false);
      if (occs.length > 0) counts[d] = occs.length;
    }
    return counts;
  }, [open, items, monthDates]);

  const stepMonth = (delta: number) => {
    const next = new Date(Date.UTC(viewYear, viewMonth - 1 + delta, 1));
    setViewYear(next.getUTCFullYear());
    setViewMonth(next.getUTCMonth() + 1);
  };

  const selectDate = (dateStr: string) => {
    onChange(dateStr);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const triggerLabel = useMemo(() => {
    if (safeValue === zonedToday) {
      return compact
        ? `${t.actions.today} · ${formatDateLabel(safeValue, lang, { month: 'short' })}`
        : `${t.actions.today}, ${formatDateLabel(safeValue, lang, { month: 'short' })}`;
    }
    if (safeValue === zonedTomorrow) {
      return compact
        ? `${t.actions.tomorrow} · ${formatDateLabel(safeValue, lang, { month: 'short' })}`
        : `${t.actions.tomorrow}, ${formatDateLabel(safeValue, lang, { month: 'short' })}`;
    }
    return formatDateLabel(safeValue, lang, {
      weekday: 'short',
      month: 'short',
      year: !compact && parsedValue.year !== parseDateString(zonedToday).year,
    });
  }, [safeValue, zonedToday, zonedTomorrow, compact, lang, t.actions.today, t.actions.tomorrow, parsedValue.year]);

  const quickChips = useMemo(
    () => [
      { label: t.actions.today, date: zonedToday },
      { label: t.actions.tomorrow, date: zonedTomorrow },
      { label: lang === 'ar' ? 'بعد أسبوع' : '+1 week', date: zonedNextWeek },
    ],
    [t.actions.today, t.actions.tomorrow, lang, zonedToday, zonedTomorrow, zonedNextWeek]
  );

  const surfaceClass = surface === 'canvas' ? 'bg-canvas' : 'bg-surface';
  const sizeClass =
    size === 'sm' ? 'h-9 px-2.5 text-xs gap-1.5' : 'px-3 py-2 text-sm gap-2';

  const currentMonthPrefix = `${String(viewYear).padStart(4, '0')}-${String(viewMonth).padStart(2, '0')}-`;
  const todayParsed = parseDateString(zonedToday);
  const viewingOtherMonth = viewYear !== todayParsed.year || viewMonth !== todayParsed.month;

  const calendarContent = (
    <div className="space-y-3">
      {/* Header: month/year title + prev/next navigation */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => (viewMode === 'months' ? setViewYear((y) => y - 1) : stepMonth(-1))}
          aria-label={
            viewMode === 'months'
              ? lang === 'ar'
                ? 'السنة السابقة'
                : 'Previous year'
              : lang === 'ar'
                ? 'الشهر السابق'
                : 'Previous month'
          }
          className="btn-secondary flex h-8 w-8 items-center justify-center"
        >
          <PrevIcon className="h-4 w-4" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => setViewMode((m) => (m === 'days' ? 'months' : 'days'))}
          aria-expanded={viewMode === 'months'}
          className="flex items-center gap-1 rounded-full px-2.5 py-1 text-sm font-semibold text-ink transition-colors hover:bg-surface-subtle tabular-nums"
        >
          <span>
            {viewMode === 'months' ? viewYear : formatMonthYear(viewYear, viewMonth, lang)}
          </span>
          <ChevronDown
            className={`h-3.5 w-3.5 text-ink-faint transition-transform duration-150 ${
              viewMode === 'months' ? 'rotate-180' : ''
            }`}
            aria-hidden="true"
          />
        </button>

        <button
          type="button"
          onClick={() => (viewMode === 'months' ? setViewYear((y) => y + 1) : stepMonth(1))}
          aria-label={
            viewMode === 'months'
              ? lang === 'ar'
                ? 'السنة التالية'
                : 'Next year'
              : lang === 'ar'
                ? 'الشهر التالي'
                : 'Next month'
          }
          className="btn-secondary flex h-8 w-8 items-center justify-center"
        >
          <NextIcon className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* Quick shortcut pills */}
      <div className="flex items-center gap-1.5">
        {quickChips.map((chip) => {
          const active = safeValue === chip.date;
          return (
            <button
              key={chip.date}
              type="button"
              onClick={() => selectDate(chip.date)}
              className={`flex-1 rounded-full border px-2 py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'border-sage/30 bg-sage-soft text-sage font-semibold'
                  : 'border-border-hair bg-canvas text-ink-muted hover:border-sage/35 hover:text-ink'
              }`}
            >
              {chip.label}
            </button>
          );
        })}
      </div>

      {viewMode === 'months' ? (
        <div className="grid grid-cols-3 gap-1.5 pt-1">
          {monthLabels.map((m) => {
            const isSelectedMonth =
              parsedValue.year === viewYear && parsedValue.month === m.month;
            const isCurrentMonth =
              todayParsed.year === viewYear && todayParsed.month === m.month;
            return (
              <button
                key={m.month}
                type="button"
                onClick={() => {
                  setViewMonth(m.month);
                  setViewMode('days');
                }}
                className={`rounded-xl py-2.5 text-xs font-medium transition-colors ${
                  isSelectedMonth
                    ? 'bg-sage text-white shadow-sm dark:text-brand-ink'
                    : isCurrentMonth
                      ? 'bg-sage-soft text-sage ring-1 ring-inset ring-sage/35'
                      : 'text-ink hover:bg-surface-subtle'
                }`}
              >
                {m.label}
              </button>
            );
          })}
        </div>
      ) : (
        <div>
          {/* Weekday labels */}
          <div className="mb-1 grid grid-cols-7 text-center">
            {weekdayLabels.map((label, idx) => (
              <span
                key={`${label}-${idx}`}
                className="py-1 text-[10px] font-semibold uppercase tracking-wide text-ink-faint"
              >
                {label}
              </span>
            ))}
          </div>

          {/* 6x7 day grid */}
          <div className="grid grid-cols-7 gap-0.5">
            {monthDates.map((d) => {
              const inMonth = d.startsWith(currentMonthPrefix);
              const isSelected = d === safeValue;
              const isTodayDate = d === zonedToday;
              const dayNum = Number(d.split('-')[2]);
              const count = busyCounts?.[d] || 0;
              return (
                <button
                  key={d}
                  type="button"
                  aria-label={formatDateLabel(d, lang, {
                    weekday: 'long',
                    month: 'long',
                    year: true,
                  })}
                  aria-current={isTodayDate ? 'date' : undefined}
                  aria-pressed={isSelected}
                  onClick={() => selectDate(d)}
                  className={`relative flex h-9 w-full flex-col items-center justify-center rounded-xl text-xs tabular-nums transition-all ${
                    isSelected
                      ? 'bg-sage font-semibold text-white shadow-sm dark:text-brand-ink'
                      : isTodayDate
                        ? 'bg-sage-soft/75 font-semibold text-sage ring-1 ring-inset ring-sage/35 hover:bg-sage-soft'
                        : inMonth
                          ? 'font-medium text-ink hover:bg-surface-subtle'
                          : 'text-ink-faint/55 hover:bg-surface-subtle hover:text-ink-muted'
                  }`}
                >
                  <span className={count > 0 ? '-translate-y-0.5' : ''}>{dayNum}</span>
                  {count > 0 && (
                    <span
                      className="absolute bottom-1 flex items-center justify-center gap-0.5"
                      aria-hidden="true"
                    >
                      {Array.from({ length: Math.min(count, 3) }).map((_, i) => (
                        <span
                          key={i}
                          className={`h-1 w-1 rounded-full ${
                            isSelected ? 'bg-white/80 dark:bg-brand-ink/70' : 'bg-sage/75'
                          }`}
                        />
                      ))}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Subtle footer displaying the full selected date */}
      <div className="flex items-center justify-between border-t border-border-hair pt-2.5 text-[11px] text-ink-muted">
        <span className="truncate tabular-nums">
          {formatDateLabel(safeValue, lang, {
            weekday: 'long',
            month: 'short',
            year: true,
          })}
        </span>
        {viewingOtherMonth && (
          <button
            type="button"
            onClick={() => {
              setViewYear(todayParsed.year);
              setViewMonth(todayParsed.month);
              setViewMode('days');
            }}
            className="shrink-0 font-medium text-sage transition-opacity hover:opacity-80 whitespace-nowrap"
          >
            {lang === 'ar' ? 'العودة لهذا الشهر' : 'This month'}
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className={`relative ${className}`}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className={
          asTitle
            ? 'flex min-h-11 max-w-full items-center gap-1.5 rounded-xl text-ink'
            : `flex w-full min-w-0 items-center justify-between rounded-xl border text-ink transition-all hover:border-sage/45 hover:bg-surface-subtle/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sage ${surfaceClass} ${sizeClass} ${
                open ? 'border-sage ring-2 ring-sage/15' : 'border-border-hair'
              }`
        }
      >
        {asTitle ? (
          <span className="truncate text-xl font-semibold tracking-tight">
            {formatDateLabel(safeValue, lang, { weekday: 'long', month: 'long' })}
          </span>
        ) : (
          <span className="flex min-w-0 items-center gap-1.5 truncate">
            <Calendar
              className={`shrink-0 text-sage ${size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4'}`}
              aria-hidden="true"
            />
            <span className="truncate font-medium tabular-nums">{triggerLabel}</span>
          </span>
        )}
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-ink-faint transition-transform duration-150 ${
            open ? 'rotate-180 text-sage' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          isMobile ? (
            <div
              className="animate-amta-backdrop fixed inset-0 z-[70] flex items-end justify-center bg-black/35 backdrop-blur-[2px]"
              role="dialog"
              aria-modal="true"
              aria-label={ariaLabel || t.quickAdd.whenLabel}
              onClick={(e) => {
                if (e.target === e.currentTarget) {
                  setOpen(false);
                  triggerRef.current?.focus();
                }
              }}
            >
              <div
                ref={panelRef}
                className="animate-amta-sheet w-full max-w-md rounded-t-3xl border border-border-hair bg-surface-elevated px-5 pt-2.5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-[0_-16px_44px_rgba(23,23,26,0.22)] dark:shadow-[0_-16px_44px_rgba(0,0,0,0.5)]"
              >
                <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-border-hair" aria-hidden="true" />
                <div className="mb-3 flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-ink">
                    {ariaLabel || t.quickAdd.whenLabel}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      triggerRef.current?.focus();
                    }}
                    aria-label={lang === 'ar' ? 'إغلاق' : 'Close'}
                    className="flex h-8 w-8 items-center justify-center rounded-full text-ink-muted hover:bg-surface-subtle hover:text-ink"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
                {calendarContent}
              </div>
            </div>
          ) : (
            <div
              ref={panelRef}
              role="dialog"
              aria-modal="false"
              aria-label={ariaLabel || t.quickAdd.whenLabel}
              style={{
                top: coords.top,
                left: coords.left,
                width: Math.min(POPOVER_WIDTH, window.innerWidth - VIEWPORT_MARGIN * 2),
                transformOrigin: coords.placeAbove
                  ? isRtl
                    ? 'bottom right'
                    : 'bottom left'
                  : isRtl
                    ? 'top right'
                    : 'top left',
              }}
              className="animate-amta-popover fixed z-[70] rounded-2xl border border-border-hair bg-surface-elevated p-3.5 shadow-[0_18px_46px_rgba(23,23,26,0.16)] dark:shadow-[0_18px_46px_rgba(0,0,0,0.5)]"
            >
              {calendarContent}
            </div>
          ),
          document.body
        )}
    </div>
  );
};
