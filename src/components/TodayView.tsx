import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Circle,
  Clock,
  MapPin,
  Plus,
  RefreshCw,
  Repeat,
  User,
} from 'lucide-react';
import type { AppSettings, ScheduleItem } from '../types';
import { CATEGORY_STYLE, translations } from '../lib/i18n';
import { getGreetingPhrase } from '../lib/greetings';
import {
  checkAvailabilityAt,
  findNextAvailableSlot,
  formatCountdown,
  getAvailableSlots,
  getNextUpcomingOccurrence,
  getOccurrencesForDate,
  getOverdueItems,
} from '../lib/schedule';
import {
  addDays,
  formatDateLabel,
  formatDuration,
  formatTimeDisplay,
  getZonedNow,
  timeToMinutes,
} from '../lib/timezone';
import { DayHoverPopover, DayPreviewSheet } from './DayPreviewPopover';

interface TodayViewProps {
  items: ScheduleItem[];
  settings: AppSettings;
  selectedDate: string;
  onSelectDate: (date: string) => void;
  onOpenQuickAdd: (prefillDate?: string, prefillTime?: string) => void;
  onEditItem: (item: ScheduleItem) => void;
  onToggleComplete: (item: ScheduleItem) => void;
  onJumpToCalendar: (date: string) => void;
}

export const TodayView: React.FC<TodayViewProps> = ({
  items,
  settings,
  selectedDate,
  onSelectDate,
  onOpenQuickAdd,
  onEditItem,
  onToggleComplete,
  onJumpToCalendar,
}) => {
  const lang = settings.language;
  const tz = settings.timezone;
  const t = translations[lang];
  const isRtl = lang === 'ar';

  const zoned = getZonedNow(tz);
  const isToday = selectedDate === zoned.date;
  const tomorrowDate = addDays(zoned.date, 1);

  const [checkDate, setCheckDate] = useState(tomorrowDate);
  const [checkTime, setCheckTime] = useState('12:00');
  const [checkResult, setCheckResult] = useState<ReturnType<typeof checkAvailabilityAt> | null>(null);
  const [greetingSeed, setGreetingSeed] = useState(() => {
    const now = new Date();
    return now.getHours() * 3 + now.getDate() + Math.floor(Math.random() * 5);
  });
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

  React.useEffect(() => () => clearHoverTimers(), []);

  const scheduleHoverOpen = (dateStr: string, el: HTMLElement) => {
    if (!canHover()) return;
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
    hoverLeaveRef.current = window.setTimeout(() => setHoverPreview(null), 180);
  };

  const keepHoverOpen = () => {
    if (hoverLeaveRef.current !== null) {
      window.clearTimeout(hoverLeaveRef.current);
      hoverLeaveRef.current = null;
    }
  };

  const dateOccurrences = useMemo(
    () => getOccurrencesForDate(items, selectedDate, true),
    [items, selectedDate]
  );

  const timedOccurrences = dateOccurrences.filter((o) => o.startMinutes !== null);
  const activeTimedCount = timedOccurrences.filter((o) => o.item.status === 'scheduled').length;
  const timelessOccurrences = dateOccurrences.filter((o) => o.startMinutes === null);
  const afterWorkHours = isToday && zoned.minutes >= timeToMinutes(settings.workingHours.endTime);

  const availableSlots = useMemo(
    () =>
      getAvailableSlots(items, selectedDate, settings.workingHours, {
        minSlotMinutes: 30,
        minStartMinutes: isToday ? zoned.minutes : undefined,
      }),
    [items, selectedDate, settings.workingHours, isToday, zoned.minutes]
  );

  const nextUp = useMemo(() => getNextUpcomingOccurrence(items, tz), [items, tz]);
  const nextFreeHour = useMemo(
    () => findNextAvailableSlot(items, settings.workingHours, 60, tz, 14),
    [items, settings.workingHours, tz]
  );

  const overdueItems = useMemo(() => getOverdueItems(items, tz), [items, tz]);

  const tomorrowOccurrences = useMemo(
    () => getOccurrencesForDate(items, addDays(selectedDate, 1), false).slice(0, 5),
    [items, selectedDate]
  );

  const isWeekend = !settings.workingHours.workingDays.includes(zoned.weekday);
  const greeting = useMemo(
    () =>
      getGreetingPhrase({
        minutesOfDay: zoned.minutes,
        weekday: zoned.weekday,
        isToday,
        isWeekend,
        scheduledCount: activeTimedCount + timelessOccurrences.filter((o) => o.item.status === 'scheduled').length,
        overdueCount: overdueItems.length,
        lang,
        seed: greetingSeed,
      }),
    [zoned.minutes, zoned.weekday, isToday, isWeekend, activeTimedCount, timelessOccurrences, overdueItems.length, lang, greetingSeed]
  );

  // Quick 6-day horizontal date strip starting from today
  const quickStrip = useMemo(() => {
    return Array.from({ length: 6 }, (_, i) => addDays(zoned.date, i));
  }, [zoned.date]);

  const handleRunAvailabilityCheck = (e: React.FormEvent) => {
    e.preventDefault();
    setCheckResult(checkAvailabilityAt(items, checkDate, checkTime, 60));
  };

  const PrevIcon = isRtl ? ChevronRight : ChevronLeft;
  const NextIcon = isRtl ? ChevronLeft : ChevronRight;

  return (
    <div className="mx-auto w-full max-w-6xl space-y-8 pb-10">
      {/* Header & effortless date navigation */}
      <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm text-ink-muted">
            {formatDateLabel(selectedDate, lang, { weekday: 'long', month: 'long', year: true })}
            <span className="mx-2 text-ink-faint" aria-hidden="true">·</span>
            <span className="tabular-nums">{tz.replace('_', ' ')}</span>
          </p>
          <div className="mt-1 flex items-start gap-2">
            <h1 className="text-xl font-semibold leading-snug tracking-tight text-ink sm:text-2xl lg:text-[26px]" style={{ textWrap: 'balance' }}>
              {isToday ? greeting : formatDateLabel(selectedDate, lang, { weekday: 'long', month: 'short' })}
            </h1>
            {isToday && (
              <button
                type="button"
                aria-label={lang === 'ar' ? 'تغيير العبارة' : 'Another greeting'}
                onClick={() => setGreetingSeed((s) => s + 1)}
                className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-ink-faint transition-colors hover:bg-surface-subtle hover:text-sage focus-visible:outline-2 focus-visible:outline-sage"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-xl border border-border-hair bg-surface p-0.5">
            <button
              type="button"
              aria-label={lang === 'ar' ? 'اليوم السابق' : 'Previous day'}
              onClick={() => onSelectDate(addDays(selectedDate, -1))}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-surface-subtle hover:text-ink"
            >
              <PrevIcon className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => onSelectDate(zoned.date)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                isToday ? 'bg-sage-soft text-sage' : 'text-ink-muted hover:text-ink'
              }`}
            >
              {t.actions.today}
            </button>
            <button
              type="button"
              onClick={() => onSelectDate(tomorrowDate)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                selectedDate === tomorrowDate ? 'bg-sage-soft text-sage' : 'text-ink-muted hover:text-ink'
              }`}
            >
              {t.actions.tomorrow}
            </button>
            <button
              type="button"
              aria-label={lang === 'ar' ? 'اليوم التالي' : 'Next day'}
              onClick={() => onSelectDate(addDays(selectedDate, 1))}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-surface-subtle hover:text-ink"
            >
              <NextIcon className="h-4 w-4" />
            </button>
          </div>
          <input
            type="date"
            aria-label={t.today.jumpToDate}
            value={selectedDate}
            onChange={(e) => {
              if (e.target.value) onSelectDate(e.target.value);
            }}
            className="h-9 min-w-0 max-w-full rounded-xl border border-border-hair bg-surface px-3 text-xs text-ink tabular-nums focus:border-sage focus:outline-none"
          />
        </div>
      </div>

      {/* Horizontal quick day scroller with stacked task dots & hover/tap preview */}
      <div className="amta-scroll flex gap-2 overflow-x-auto pb-1">
        {quickStrip.map((d) => {
          const active = d === selectedDate;
          const dayOccs = getOccurrencesForDate(items, d, false);
          const count = dayOccs.length;
          const dayShort = formatDateLabel(d, lang, { weekday: 'short', day: false });
          const dayNum = Number(d.split('-')[2]);
          return (
            <button
              key={d}
              type="button"
              onMouseEnter={(e) => scheduleHoverOpen(d, e.currentTarget)}
              onMouseLeave={scheduleHoverClose}
              onClick={() => {
                setHoverPreview(null);
                if (active) {
                  setSheetDate(d);
                } else {
                  onSelectDate(d);
                }
              }}
              className={`flex min-w-[74px] shrink-0 flex-col items-center rounded-xl border px-3 py-2.5 transition-all hover:-translate-y-0.5 ${
                active
                  ? 'border-sage bg-sage text-white shadow-sm dark:text-[#0D151B]'
                  : 'border-border-hair bg-surface text-ink hover:border-sage/40 hover:bg-surface-subtle'
              }`}
            >
              <span className={`text-[11px] font-medium ${active ? 'text-white/85 dark:text-[#0D151B]/75' : 'text-ink-muted'}`}>
                {d === zoned.date ? t.actions.today : dayShort}
              </span>
              <span className="mt-0.5 text-base font-semibold tabular-nums">{dayNum}</span>
              <div className="mt-1 flex h-3 items-center justify-center gap-1">
                {count > 0 ? (
                  <>
                    {dayOccs.slice(0, 3).map((occ) => (
                      <span
                        key={occ.occurrenceId}
                        className={`h-1.5 w-1.5 rounded-full ${
                          active
                            ? 'bg-white/90 dark:bg-[#0D151B]/80'
                            : occ.hasConflict
                              ? 'bg-coral'
                              : CATEGORY_STYLE[occ.item.category].dot
                        }`}
                      />
                    ))}
                    {count > 3 && (
                      <span className={`text-[9px] font-semibold tabular-nums ${active ? 'text-white/85 dark:text-[#0D151B]/75' : 'text-sage'}`}>
                        +{count - 3}
                      </span>
                    )}
                  </>
                ) : (
                  <span className={`text-[11px] tabular-nums ${active ? 'text-white/70 dark:text-[#0D151B]/60' : 'text-ink-faint'}`}>
                    —
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* Calm dual focal strip: Next Up countdown + Instant Availability Checker */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 items-stretch">
        <div className="flex flex-col justify-between rounded-2xl border border-border-hair bg-surface p-4 sm:p-6 lg:col-span-7">
          <div>
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs font-medium text-ink-muted">{t.today.nextUp}</p>
              {nextUp && (
                <p className={`text-xs font-medium text-sage tabular-nums sm:text-sm whitespace-nowrap ${isRtl ? '' : 'font-mono'}`}>
                  {formatCountdown(nextUp.minutesUntil, nextUp.isOngoing, lang)}
                  <span className="ms-1.5 text-[11px] font-normal text-ink-faint">
                    · {formatDuration(nextUp.occurrence.item.durationMinutes, lang)}
                  </span>
                </p>
              )}
            </div>
            {nextUp ? (
              <>
                <button
                  type="button"
                  onClick={() => onEditItem(nextUp.occurrence.item)}
                  className="mt-2 block text-start text-lg font-semibold leading-snug text-ink transition-colors hover:text-sage sm:text-xl"
                >
                  {nextUp.occurrence.item.title}
                </button>
                <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted">
                  <span className="tabular-nums">
                    {formatDateLabel(nextUp.occurrence.date, lang, { weekday: 'short', month: 'short' })}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    {formatTimeDisplay(nextUp.occurrence.startTime, lang)}
                  </span>
                  {nextUp.occurrence.item.person && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{nextUp.occurrence.item.person}</span>
                    </>
                  )}
                  {nextUp.occurrence.item.location && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{nextUp.occurrence.item.location}</span>
                    </>
                  )}
                </p>
              </>
            ) : (
              <>
                <p className="mt-2 text-lg font-semibold text-ink">{t.today.noUpcoming}</p>
                <p className="mt-1 text-xs text-ink-muted">{t.today.noUpcomingSub}</p>
              </>
            )}
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-border-hair pt-3.5 text-xs">
            <span className="text-ink-muted">
              {t.today.nextFreeHour}:{' '}
              <strong className="font-medium text-ink tabular-nums">
                {nextFreeHour
                  ? `${formatDateLabel(nextFreeHour.date, lang, { weekday: 'short', month: 'short' })} · ${formatTimeDisplay(nextFreeHour.slot.startTime, lang)}`
                  : '—'}
              </strong>
            </span>
            {nextFreeHour && (
              <button
                type="button"
                onClick={() => onOpenQuickAdd(nextFreeHour.date, nextFreeHour.slot.startTime)}
                className="font-medium text-sage transition-opacity hover:opacity-80 whitespace-nowrap"
              >
                {t.today.scheduleItem}
              </button>
            )}
          </div>
        </div>

        {/* Instant "Am I available tomorrow at 12 PM?" utility */}
        <form
          onSubmit={handleRunAvailabilityCheck}
          className="flex flex-col justify-between rounded-2xl border border-border-hair bg-surface p-4 sm:p-6 lg:col-span-5"
        >
          <div>
            <p className="text-xs font-medium text-ink-muted">{t.today.quickCheckQuestion}</p>
            <div className="mt-3 grid grid-cols-2 items-center gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
              <input
                type="date"
                aria-label={t.quickAdd.whenLabel}
                value={checkDate}
                onChange={(e) => {
                  setCheckDate(e.target.value);
                  setCheckResult(null);
                }}
                className="min-w-0 w-full rounded-xl border border-border-hair bg-canvas px-2.5 py-2 text-xs text-ink tabular-nums focus:border-sage focus:outline-none sm:px-3"
              />
              <input
                type="time"
                aria-label={t.today.quickCheckQuestion}
                value={checkTime}
                onChange={(e) => {
                  setCheckTime(e.target.value);
                  setCheckResult(null);
                }}
                className="min-w-0 w-full rounded-xl border border-border-hair bg-canvas px-2.5 py-2 text-xs text-ink tabular-nums focus:border-sage focus:outline-none sm:w-28 sm:px-3"
              />
              <button
                type="submit"
                className="col-span-2 rounded-xl bg-surface-subtle px-3 py-2 text-xs font-medium text-ink transition-colors hover:bg-sage hover:text-white dark:hover:text-[#0D151B] whitespace-nowrap sm:col-span-1 sm:px-3.5"
              >
                {t.today.checkSlot}
              </button>
            </div>
          </div>

          <div className="mt-4 min-h-[44px]">
            {checkResult ? (
              checkResult.available ? (
                <div className="flex items-center justify-between gap-2 rounded-xl bg-sage-soft px-3.5 py-2.5 text-xs text-sage">
                  <span className="font-medium">
                    {t.today.slotFree} · {formatTimeDisplay(checkTime, lang)}
                  </span>
                  <button
                    type="button"
                    onClick={() => onOpenQuickAdd(checkDate, checkTime)}
                    className="font-semibold underline underline-offset-2 whitespace-nowrap"
                  >
                    {t.actions.quickAdd}
                  </button>
                </div>
              ) : (
                <div className="rounded-xl bg-coral-soft px-3.5 py-2.5 text-xs text-coral">
                  <p className="font-medium">
                    {t.today.slotBusy}: {checkResult.conflicts.map((c) => c.item.title).join(', ')}
                  </p>
                  {checkResult.suggestedSlots.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-ink-muted">
                      <span>{t.today.suggestedTimes}:</span>
                      {checkResult.suggestedSlots.slice(0, 2).map((s) => (
                        <button
                          key={s.startTime}
                          type="button"
                          onClick={() => onOpenQuickAdd(checkDate, s.startTime)}
                          className="font-medium text-ink underline underline-offset-2 tabular-nums"
                        >
                          {formatTimeDisplay(s.startTime, lang)}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )
            ) : (
              <p className="text-xs leading-relaxed text-ink-faint">
                {lang === 'ar'
                  ? 'جرّب أي تاريخ وساعة قبل ما تعطي كلمة.'
                  : 'Test-drive a slot before you say yes.'}
              </p>
            )}
          </div>
        </form>
      </div>

      {/* Main two-column workspace: Timeline + Side responsibilities */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Left column: Chronological timeline & open slots */}
        <section className="space-y-4 lg:col-span-7">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-ink">
              {t.today.timeline}
              <span className="ms-2 text-xs font-normal text-ink-faint tabular-nums">
                {activeTimedCount} {lang === 'ar' ? 'متبقية' : 'remaining'}
              </span>
            </h2>
            <button
              type="button"
              onClick={() => onOpenQuickAdd(selectedDate)}
              className="flex items-center gap-1 text-xs font-medium text-sage transition-opacity hover:opacity-80"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.actions.quickAdd}</span>
            </button>
          </div>

          <div className="rounded-2xl border border-border-hair bg-surface">
            {timedOccurrences.length === 0 ? (
              <div className="px-6 py-12 text-center">
                <Clock className="mx-auto h-6 w-6 text-ink-faint/70" aria-hidden="true" />
                <p className="mt-2.5 text-sm font-medium text-ink">
                  {lang === 'ar' ? 'لا توجد مواعيد محددة بوقت' : 'No timed appointments'}
                </p>
                <p className="mt-1 text-xs text-ink-muted">
                  {lang === 'ar' ? 'جدولك متاح بالكامل في هذا اليوم.' : 'Your timeline is wide open for this day.'}
                </p>
                <button
                  type="button"
                  onClick={() => onOpenQuickAdd(selectedDate, '10:00')}
                  className="mt-4 rounded-xl bg-sage px-4 py-2 text-xs font-medium text-white dark:text-[#0D151B]"
                >
                  {t.today.scheduleItem}
                </button>
              </div>
            ) : (
              <ul className="divide-y divide-border-hair">
                {timedOccurrences.map((occ) => {
                  const cat = CATEGORY_STYLE[occ.item.category];
                  const done = occ.item.status === 'completed';
                  return (
                    <li
                      key={occ.occurrenceId}
                      className={`group flex items-start gap-2.5 px-3.5 py-3.5 transition-colors hover:bg-surface-subtle/50 sm:gap-4 sm:px-5 sm:py-4 ${
                        done ? 'opacity-60' : ''
                      }`}
                    >
                      <div className="w-[62px] shrink-0 pt-0.5 text-end sm:w-20">
                        <p className="text-xs font-medium text-ink tabular-nums sm:text-sm whitespace-nowrap">
                          {formatTimeDisplay(occ.startTime, lang)}
                        </p>
                        <p className="mt-0.5 text-[11px] text-ink-faint tabular-nums">
                          {formatDuration(occ.item.durationMinutes, lang)}
                        </p>
                      </div>

                      <div className="mt-1.5 flex shrink-0 flex-col items-center">
                        <span className={`h-2 w-2 rounded-full sm:h-2.5 sm:w-2.5 ${occ.hasConflict ? 'bg-coral' : cat.dot}`} aria-hidden="true" />
                      </div>

                      <div className="min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => onEditItem(occ.item)}
                          className={`text-start text-sm font-semibold transition-colors hover:text-sage ${
                            done ? 'text-ink-faint line-through' : 'text-ink'
                          }`}
                        >
                          {occ.item.title}
                        </button>
                        <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink-muted">
                          <span>{t.types[occ.item.type]}</span>
                          <span aria-hidden="true">·</span>
                          <span>{t.categories[occ.item.category]}</span>
                          {occ.item.person && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1">
                                <User className="h-3 w-3 text-ink-faint" aria-hidden="true" />
                                {occ.item.person}
                              </span>
                            </>
                          )}
                          {occ.item.location && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1">
                                <MapPin className="h-3 w-3 text-ink-faint" aria-hidden="true" />
                                {occ.item.location}
                              </span>
                            </>
                          )}
                          {occ.item.recurrence.frequency !== 'none' && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1">
                                <Repeat className="h-3 w-3 text-ink-faint" aria-hidden="true" />
                                {t.recurrence[occ.item.recurrence.frequency]}
                              </span>
                            </>
                          )}
                          {occ.hasConflict && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1 font-medium text-coral">
                                <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                                {t.today.conflict}
                              </span>
                            </>
                          )}
                        </p>
                      </div>

                      <button
                        type="button"
                        aria-label={`${done ? t.actions.reopen : t.actions.done} "${occ.item.title}"`}
                        onClick={() => onToggleComplete(occ.item)}
                        className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition-colors ${
                          done
                            ? 'bg-sage-soft text-sage'
                            : 'text-ink-faint hover:bg-surface-subtle hover:text-sage'
                        }`}
                      >
                        {done ? <Check className="h-3.5 w-3.5" /> : <Circle className="h-4 w-4" />}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Open / Available time slots */}
          <div className="pt-2">
            <h3 className="mb-2.5 text-xs font-medium text-ink-muted">
              {t.today.openSlots} · {settings.workingHours.startTime}–{settings.workingHours.endTime}
            </h3>
            {availableSlots.length === 0 ? (
              <p className="text-xs text-ink-faint">
                {afterWorkHours
                  ? lang === 'ar'
                    ? 'انتهت ساعات العمل لهذا اليوم.'
                    : 'Working hours have ended for today.'
                  : t.today.noOpenSlots}
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {availableSlots.map((slot) => (
                  <button
                    key={`${slot.startTime}-${slot.endTime}`}
                    type="button"
                    onClick={() => onOpenQuickAdd(selectedDate, slot.startTime)}
                    className="rounded-xl border border-border-hair bg-surface px-3 py-2 text-xs text-ink transition-colors hover:border-sage hover:bg-sage-soft hover:text-sage tabular-nums"
                  >
                    <span className="font-medium">
                      {formatTimeDisplay(slot.startTime, lang)} – {formatTimeDisplay(slot.endTime, lang)}
                    </span>
                    <span className="ms-1.5 text-ink-faint">({formatDuration(slot.durationMinutes, lang)})</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Right column: Overdue + Today's Tasks & Commitments + Tomorrow Preview */}
        <aside className="space-y-6 lg:col-span-5">
          {/* Overdue responsibilities */}
          {overdueItems.length > 0 && (
            <section className="rounded-2xl border border-coral/25 bg-coral-soft/50 p-5">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-xs font-semibold text-coral">
                  <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {t.today.overdue} · {overdueItems.length}
                  </span>
                </h2>
              </div>
              <ul className="space-y-2.5">
                {overdueItems.map((item) => (
                  <li key={item.id} className="flex items-start justify-between gap-2.5">
                    <button
                      type="button"
                      onClick={() => onToggleComplete(item)}
                      aria-label={`${t.actions.done} "${item.title}"`}
                      className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-coral/40 text-coral hover:bg-coral hover:text-white"
                    >
                      <Check className="h-3 w-3 opacity-0 hover:opacity-100" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onEditItem(item)}
                      className="min-w-0 flex-1 text-start"
                    >
                      <p className="truncate text-sm font-medium text-ink">{item.title}</p>
                      <p className="mt-0.5 text-xs text-ink-muted tabular-nums">
                        {[
                          item.date ? formatDateLabel(item.date, lang, { weekday: 'short', month: 'short' }) : '',
                          item.startTime ? formatTimeDisplay(item.startTime, lang) : '',
                          item.person || '',
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Today's tasks & commitments */}
          <section>
            <h2 className="mb-3 text-sm font-semibold text-ink">{t.today.tasksAndCommitments}</h2>
            <div className="rounded-2xl border border-border-hair bg-surface">
              {timelessOccurrences.length === 0 ? (
                <p className="px-5 py-6 text-xs text-ink-muted">{t.today.noTasksToday}</p>
              ) : (
                <ul className="divide-y divide-border-hair">
                  {timelessOccurrences.map((occ) => {
                    const done = occ.item.status === 'completed';
                    return (
                      <li key={occ.occurrenceId} className="flex items-start gap-3 px-4 py-3.5">
                        <button
                          type="button"
                          aria-label={`${done ? t.actions.reopen : t.actions.done} "${occ.item.title}"`}
                          onClick={() => onToggleComplete(occ.item)}
                          className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors ${
                            done
                              ? 'border-sage bg-sage text-white dark:text-[#0D151B]'
                              : 'border-border-hair hover:border-sage'
                          }`}
                        >
                          {done && <Check className="h-3 w-3" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => onEditItem(occ.item)}
                          className="min-w-0 flex-1 text-start"
                        >
                          <p
                            className={`text-sm font-medium ${
                              done ? 'text-ink-faint line-through' : 'text-ink'
                            }`}
                          >
                            {occ.item.title}
                          </p>
                          <p className="mt-0.5 text-xs text-ink-muted">
                            {[t.types[occ.item.type], occ.item.person, t.categories[occ.item.category]]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </section>

          {/* Tomorrow preview */}
          <section>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-ink">
                {t.today.tomorrowPreview}
                <span className="ms-2 text-xs font-normal text-ink-faint">
                  {formatDateLabel(addDays(selectedDate, 1), lang, { weekday: 'short', month: 'short' })}
                </span>
              </h2>
              <button
                type="button"
                onClick={() => onJumpToCalendar(addDays(selectedDate, 1))}
                className="flex items-center gap-1 text-xs font-medium text-sage hover:opacity-80"
              >
                <span>{t.nav.calendar}</span>
                <ArrowRight className={`h-3 w-3 ${isRtl ? 'rotate-180' : ''}`} aria-hidden="true" />
              </button>
            </div>
            <div className="rounded-2xl border border-border-hair bg-surface">
              {tomorrowOccurrences.length === 0 ? (
                <p className="px-5 py-6 text-xs text-ink-muted">{t.today.nothingTomorrow}</p>
              ) : (
                <ul className="divide-y divide-border-hair">
                  {tomorrowOccurrences.map((occ) => (
                    <li key={occ.occurrenceId} className="flex items-center gap-3 px-4 py-3">
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${CATEGORY_STYLE[occ.item.category].dot}`}
                        aria-hidden="true"
                      />
                      <button
                        type="button"
                        onClick={() => onEditItem(occ.item)}
                        className="min-w-0 flex-1 text-start"
                      >
                        <p className="truncate text-sm font-medium text-ink">{occ.item.title}</p>
                        <p className="truncate text-xs text-ink-muted">
                          {[
                            occ.startTime ? formatTimeDisplay(occ.startTime, lang) : t.today.allDay,
                            occ.item.person,
                            t.types[occ.item.type],
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </aside>
      </div>

      {/* Desktop hover popup & mobile tap sheet for quick day strip */}
      <DayHoverPopover
        anchorRect={hoverPreview?.rect || null}
        dateStr={hoverPreview?.date || selectedDate}
        occurrences={hoverPreview ? getOccurrencesForDate(items, hoverPreview.date, true) : []}
        lang={lang}
        todayStr={zoned.date}
        onMouseEnter={keepHoverOpen}
        onMouseLeave={scheduleHoverClose}
        onAddForDate={(d) => onOpenQuickAdd(d)}
        onEditItem={onEditItem}
        onToggleComplete={onToggleComplete}
        onClose={() => setHoverPreview(null)}
      />

      <DayPreviewSheet
        open={Boolean(sheetDate)}
        dateStr={sheetDate || selectedDate}
        occurrences={sheetDate ? getOccurrencesForDate(items, sheetDate, true) : []}
        lang={lang}
        todayStr={zoned.date}
        onClose={() => setSheetDate(null)}
        onAddForDate={(d) => onOpenQuickAdd(d)}
        onEditItem={onEditItem}
        onToggleComplete={onToggleComplete}
      />
    </div>
  );
};
