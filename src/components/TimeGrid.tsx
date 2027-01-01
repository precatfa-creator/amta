import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Repeat } from 'lucide-react';
import type { AppSettings, ResolvedOccurrence, ScheduleItem } from '../types';
import { getCategoryStyle, translations } from '../lib/i18n';
import { computeEventColumns, getOccurrencesForDate } from '../lib/schedule';
import {
  HOUR_HEIGHT,
  clampDuration,
  clampStart,
  columnAt,
  initialScrollMinutes,
  minutesToY,
  snap,
  yToMinutes,
} from '../lib/calendarGrid';
import { formatTimeDisplay, getWeekday, minutesToTime, timeToMinutes } from '../lib/timezone';
import { useSwipe } from '../hooks/useSwipe';

interface TimeGridProps {
  days: string[];
  items: ScheduleItem[];
  settings: AppSettings;
  todayStr: string;
  nowMinutes: number;
  showDayHeader: boolean;
  onPickDay: (date: string) => void;
  onSlot: (date: string, time: string) => void;
  onEditItem: (item: ScheduleItem) => void;
  onMove: (itemId: string, date: string, time: string, durationMinutes: number) => void;
  onSwipe: (direction: 1 | -1) => void;
}

interface DragState {
  occurrence: ResolvedOccurrence;
  kind: 'move' | 'resize';
  /** Distance in minutes between the pointer and the event's start when it was picked up. */
  grabOffset: number;
  day: number;
  start: number;
  duration: number;
}

const LONG_PRESS_MS = 320;
const MOVE_TOLERANCE = 7;
const AUTO_SCROLL_EDGE = 56;
const HOURS = Array.from({ length: 24 }, (_, h) => h);

export const TimeGrid: React.FC<TimeGridProps> = ({
  days,
  items,
  settings,
  todayStr,
  nowMinutes,
  showDayHeader,
  onPickDay,
  onSlot,
  onEditItem,
  onMove,
  onSwipe,
}) => {
  const lang = settings.language;
  const isRtl = lang === 'ar';
  const t = translations[lang];
  const scrollRef = useRef<HTMLDivElement>(null);
  const swipeRef = useRef<HTMLDivElement>(null);
  const columnsRef = useRef<HTMLDivElement>(null);

  const [drag, setDrag] = useState<DragState | null>(null);
  const [hover, setHover] = useState<{ day: number; start: number } | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const suppressClick = useRef(false);
  const pointer = useRef({ x: 0, y: 0 });

  const workStart = timeToMinutes(settings.workingHours.startTime);
  const workEnd = timeToMinutes(settings.workingHours.endTime);

  const columns = useMemo(
    () =>
      days.map((date) => {
        const all = getOccurrencesForDate(items, date, true);
        return {
          date,
          timed: all.filter((o) => o.startMinutes !== null),
          allDay: all.filter((o) => o.startMinutes === null),
          isWorkDay: settings.workingHours.workingDays.includes(getWeekday(date)),
        };
      }),
    [days, items, settings.workingHours.workingDays]
  );
  const hasAllDay = columns.some((c) => c.allDay.length > 0);

  // Scroll only when the grid opens or changes size; moving between days keeps the position.
  useLayoutEffect(() => {
    const target = initialScrollMinutes(
      columns.flatMap((c) => c.timed),
      days.includes(todayStr) ? nowMinutes : null,
      workStart
    );
    scrollRef.current?.scrollTo({ top: minutesToY(target) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days.length]);

  const updateDrag = (next: DragState | null) => {
    dragRef.current = next;
    setDrag(next);
  };

  const pointToGrid = (x: number, y: number) => {
    const rect = columnsRef.current!.getBoundingClientRect();
    return {
      day: columnAt(x, rect.left, rect.width, days.length, isRtl),
      minutes: yToMinutes(y - rect.top),
    };
  };

  const beginDrag = (occurrence: ResolvedOccurrence, kind: DragState['kind'], x: number, y: number) => {
    const start = occurrence.startMinutes!;
    setHover(null);
    updateDrag({
      occurrence,
      kind,
      grabOffset: pointToGrid(x, y).minutes - start,
      day: days.indexOf(occurrence.date),
      start,
      duration: occurrence.endMinutes! - start,
    });
  };

  const moveDrag = (x: number, y: number) => {
    const current = dragRef.current;
    if (!current) return;
    pointer.current = { x, y };
    const at = pointToGrid(x, y);
    const next =
      current.kind === 'move'
        ? { ...current, day: at.day, start: clampStart(at.minutes - current.grabOffset, current.duration) }
        : { ...current, duration: clampDuration(current.start, at.minutes - current.start) };
    if (
      next.day !== current.day ||
      next.start !== current.start ||
      next.duration !== current.duration
    ) {
      updateDrag(next);
    }
  };

  const endDrag = (commit: boolean) => {
    const current = dragRef.current;
    if (!current) return;
    updateDrag(null);
    suppressClick.current = true;
    window.setTimeout(() => {
      suppressClick.current = false;
    }, 350);
    const { occurrence, start, duration, day } = current;
    const unchanged =
      days[day] === occurrence.date &&
      start === occurrence.startMinutes &&
      duration === occurrence.endMinutes! - occurrence.startMinutes!;
    if (commit && !unchanged) {
      onMove(occurrence.item.id, days[day], minutesToTime(start), duration);
    }
  };

  // Keep scrolling while an event is held near the top or bottom edge.
  const isDragging = drag !== null;
  useEffect(() => {
    if (!isDragging) return;
    let frame = 0;
    const tick = () => {
      const el = scrollRef.current;
      if (el) {
        const rect = el.getBoundingClientRect();
        const { x, y } = pointer.current;
        const speed =
          y > rect.bottom - AUTO_SCROLL_EDGE ? 7 : y > 0 && y < rect.top + AUTO_SCROLL_EDGE ? -7 : 0;
        if (speed !== 0) {
          el.scrollTop += speed;
          gestures.current.moveDrag(x, y);
        }
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') gestures.current.endDrag(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('keydown', onKey);
    };
  }, [isDragging]);

  const findOccurrence = (id: string | undefined) =>
    columns.flatMap((c) => c.timed).find((o) => o.occurrenceId === id);

  const gestures = useRef({ beginDrag, moveDrag, endDrag, findOccurrence });
  gestures.current = { beginDrag, moveDrag, endDrag, findOccurrence };

  // Touch: hold an event to pick it up. These listeners must be non-passive so that the page
  // does not scroll while an event is being moved.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    let timer = 0;
    let origin: { x: number; y: number } | null = null;

    const cancelHold = () => {
      window.clearTimeout(timer);
      origin = null;
    };
    const onStart = (e: TouchEvent) => {
      cancelHold();
      if (e.touches.length !== 1) {
        gestures.current.endDrag(false);
        return;
      }
      const block = (e.target as HTMLElement).closest<HTMLElement>('[data-occurrence]');
      const occurrence = gestures.current.findOccurrence(block?.dataset.occurrence);
      if (!occurrence || occurrence.isRecurringInstance) return;
      const { clientX: x, clientY: y } = e.touches[0];
      origin = { x, y };
      timer = window.setTimeout(() => {
        pointer.current = { x, y };
        navigator.vibrate?.(12);
        gestures.current.beginDrag(occurrence, 'move', x, y);
      }, LONG_PRESS_MS);
    };
    const onMoveTouch = (e: TouchEvent) => {
      const { clientX: x, clientY: y } = e.touches[0];
      if (dragRef.current) {
        e.preventDefault();
        gestures.current.moveDrag(x, y);
      } else if (origin && Math.hypot(x - origin.x, y - origin.y) > MOVE_TOLERANCE) {
        cancelHold();
      }
    };
    const onEnd = (e: TouchEvent) => {
      cancelHold();
      if (dragRef.current) {
        e.preventDefault();
        gestures.current.endDrag(true);
      }
    };
    const onCancel = () => {
      cancelHold();
      gestures.current.endDrag(false);
    };

    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMoveTouch, { passive: false });
    el.addEventListener('touchend', onEnd, { passive: false });
    el.addEventListener('touchcancel', onCancel);
    return () => {
      cancelHold();
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMoveTouch);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onCancel);
    };
  }, []);

  // Mouse and pen: drag starts after a few pixels so that a plain click still opens the event.
  const onEventPointerDown = (
    e: React.PointerEvent,
    occurrence: ResolvedOccurrence,
    kind: DragState['kind']
  ) => {
    if (e.pointerType === 'touch' || e.button !== 0) return;
    e.stopPropagation();
    if (occurrence.isRecurringInstance) return;
    const origin = { x: e.clientX, y: e.clientY };
    const onPointerMove = (ev: PointerEvent) => {
      if (dragRef.current) {
        gestures.current.moveDrag(ev.clientX, ev.clientY);
      } else if (Math.hypot(ev.clientX - origin.x, ev.clientY - origin.y) > MOVE_TOLERANCE) {
        gestures.current.beginDrag(occurrence, kind, origin.x, origin.y);
        gestures.current.moveDrag(ev.clientX, ev.clientY);
      }
    };
    const finish = (commit: boolean) => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      gestures.current.endDrag(commit);
    };
    const onUp = () => finish(true);
    const onCancel = () => finish(false);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  };

  useSwipe(swipeRef, {
    rtl: isRtl,
    onSwipe: (direction) => {
      suppressClick.current = true;
      window.setTimeout(() => {
        suppressClick.current = false;
      }, 350);
      onSwipe(direction);
    },
    isBlocked: () => dragRef.current !== null,
  });

  const slotAt = (e: React.MouseEvent) => {
    const at = pointToGrid(e.clientX, e.clientY);
    return { day: at.day, start: Math.min(23.5 * 60, Math.floor(at.minutes / 30) * 30) };
  };

  const gridTemplate = { gridTemplateColumns: `3.25rem repeat(${days.length}, minmax(0, 1fr))` };
  const time = (minutes: number) => formatTimeDisplay(minutesToTime(minutes), lang);

  return (
    <div
      ref={scrollRef}
      className={`amta-scroll min-h-0 flex-1 touch-pan-y overflow-x-hidden overflow-y-auto overscroll-contain border-y border-border-hair bg-surface max-sm:-mx-4 sm:rounded-2xl sm:border-x ${
        isDragging ? 'cursor-grabbing select-none' : ''
      }`}
    >
      <div ref={swipeRef}>
        {(showDayHeader || hasAllDay) && (
          <div className="sticky top-0 z-30 border-b border-border-hair bg-surface">
            {showDayHeader && (
              <div className="grid" style={gridTemplate}>
                <span />
                {days.map((date) => {
                  const isToday = date === todayStr;
                  return (
                    <button
                      key={date}
                      type="button"
                      onClick={() => onPickDay(date)}
                      aria-current={isToday ? 'date' : undefined}
                      className="flex flex-col items-center py-2 transition-colors hover:bg-surface-subtle/60"
                    >
                      <span className={`text-xs ${isToday ? 'font-semibold text-sage' : 'text-ink-muted'}`}>
                        {t.weekdaysShort[getWeekday(date)]}
                      </span>
                      <span
                        className={`mt-0.5 flex h-8 w-8 items-center justify-center rounded-full text-base font-semibold tabular-nums ${
                          isToday ? 'bg-sage text-white dark:text-[#0D151B]' : 'text-ink'
                        }`}
                      >
                        {Number(date.slice(8))}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
            {hasAllDay && (
              <div className="grid pb-1.5" style={gridTemplate}>
                <span className="px-1.5 pt-1 text-end text-[10px] leading-tight text-ink-faint">
                  {t.today.allDay}
                </span>
                {columns.map((col) => (
                  <div key={col.date} className="amta-scroll max-h-[76px] space-y-1 overflow-y-auto px-0.5">
                    {col.allDay.map((o) => {
                      const cat = getCategoryStyle(o.item.category);
                      return (
                        <button
                          key={o.occurrenceId}
                          type="button"
                          onClick={() => onEditItem(o.item)}
                          className={`block w-full truncate rounded-md px-2 py-1 text-start text-xs font-medium ${cat.softBg} ${cat.text} ${
                            o.item.status === 'completed' ? 'line-through opacity-50' : ''
                          }`}
                        >
                          <span dir="auto" className="inline-block max-w-full truncate align-bottom">
                            {o.item.title}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="relative grid" style={{ ...gridTemplate, height: 24 * HOUR_HEIGHT }}>
          {/* Hour lines and labels */}
          {HOURS.slice(1).map((h) => (
            <div
              key={h}
              className="pointer-events-none absolute inset-x-0 flex items-center"
              style={{ top: minutesToY(h * 60) }}
              aria-hidden="true"
            >
              <span className="w-[3.25rem] -translate-y-1/2 pe-2 text-end text-[11px] text-ink-faint tabular-nums">
                {lang === 'ar' ? `${h % 12 || 12} ${h < 12 ? 'ص' : 'م'}` : `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`}
              </span>
              <span className="absolute inset-y-0 start-[3.25rem] end-0 border-t border-border-hair/70" />
            </div>
          ))}

          <div
            ref={columnsRef}
            className="relative col-start-2 -col-end-1 grid cursor-pointer"
            style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}
            onClick={(e) => {
              if (suppressClick.current) return;
              const slot = slotAt(e);
              onSlot(days[slot.day], minutesToTime(slot.start));
            }}
            onPointerMove={(e) => {
              if (e.pointerType !== 'mouse' || dragRef.current) return;
              if ((e.target as HTMLElement).closest('[data-occurrence]')) return setHover(null);
              const slot = slotAt(e);
              if (slot.day !== hover?.day || slot.start !== hover?.start) setHover(slot);
            }}
            onPointerLeave={() => setHover(null)}
          >
            {columns.map((col, dayIndex) => (
              <div
                key={col.date}
                data-day={col.date}
                className={`relative ${dayIndex > 0 ? 'border-s border-border-hair/70' : ''}`}
              >
                {/* Time outside working hours is tinted */}
                {(col.isWorkDay
                  ? [
                      [0, workStart],
                      [workEnd, 24 * 60],
                    ]
                  : [[0, 24 * 60]]
                ).map(([from, to]) => (
                  <div
                    key={from}
                    className="pointer-events-none absolute inset-x-0 bg-surface-subtle/35"
                    style={{ top: minutesToY(from), height: minutesToY(Math.max(0, to - from)) }}
                  />
                ))}

                {hover?.day === dayIndex && (
                  <div
                    className="pointer-events-none absolute inset-x-1 flex items-center rounded-lg border border-dashed border-sage/50 bg-sage-soft/60 px-2 text-xs font-medium text-sage tabular-nums"
                    style={{ top: minutesToY(hover.start) + 1, height: HOUR_HEIGHT / 2 - 2 }}
                  >
                    + {time(hover.start)}
                  </div>
                )}

                {computeEventColumns(col.timed).map(({ occurrence: o, column, totalColumns }) => {
                  const cat = getCategoryStyle(o.item.category);
                  const height = Math.max(24, minutesToY(o.endMinutes! - o.startMinutes!) - 2);
                  const done = o.item.status === 'completed';
                  const beingDragged = drag?.occurrence.occurrenceId === o.occurrenceId;
                  return (
                    <div
                      key={o.occurrenceId}
                      role="button"
                      tabIndex={0}
                      data-occurrence={o.occurrenceId}
                      aria-label={[
                        o.item.title,
                        `${time(o.startMinutes!)} – ${time(o.endMinutes!)}`,
                        o.hasConflict ? t.today.conflict : '',
                      ]
                        .filter(Boolean)
                        .join('، ')}
                      onPointerDown={(e) => onEventPointerDown(e, o, 'move')}
                      onContextMenu={(e) => e.preventDefault()}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (!suppressClick.current) onEditItem(o.item);
                      }}
                      onKeyDown={(e) => {
                        if (e.key !== 'Enter' && e.key !== ' ') return;
                        e.preventDefault();
                        onEditItem(o.item);
                      }}
                      style={{
                        top: minutesToY(o.startMinutes!) + 1,
                        height,
                        insetInlineStart: `calc(${(column / totalColumns) * 100}% + 2px)`,
                        width: `calc(${100 / totalColumns}% - 4px)`,
                      }}
                      className={`group/event absolute z-10 overflow-hidden rounded-lg border px-2 py-1 text-start transition-[opacity,box-shadow] select-none [-webkit-touch-callout:none] hover:z-20 hover:shadow-md focus-visible:z-20 focus-visible:outline-2 focus-visible:outline-sage ${cat.softBg} ${cat.text} ${
                        o.hasConflict ? 'border-coral' : cat.border
                      } ${beingDragged ? 'opacity-30' : done ? 'opacity-50' : ''}`}
                    >
                      <p className={`flex items-center gap-1 text-xs leading-tight font-semibold ${done ? 'line-through' : ''}`}>
                        {o.hasConflict && <AlertTriangle className="h-3 w-3 shrink-0 text-coral" aria-hidden="true" />}
                        <span dir="auto" className={height >= 52 ? 'line-clamp-2' : 'truncate'}>{o.item.title}</span>
                        {o.item.recurrence.frequency !== 'none' && days.length < 7 && (
                          <Repeat className="h-3 w-3 shrink-0 opacity-60" aria-hidden="true" />
                        )}
                      </p>
                      {height >= 40 && (
                        <p className="mt-0.5 truncate text-[11px] opacity-85 tabular-nums">
                          {time(o.startMinutes!)}
                          {o.item.person ? ` · ${o.item.person}` : ''}
                        </p>
                      )}
                      {!o.isRecurringInstance && (
                        <span
                          onPointerDown={(e) => onEventPointerDown(e, o, 'resize')}
                          className="absolute inset-x-0 bottom-0 hidden h-2 cursor-ns-resize items-center justify-center group-hover/event:[@media(hover:hover)]:flex"
                        >
                          <span className="h-0.5 w-6 rounded-full bg-current opacity-50" />
                        </span>
                      )}
                    </div>
                  );
                })}

                {drag?.day === dayIndex && (
                  <div
                    data-drag-preview
                    className={`pointer-events-none absolute inset-x-0.5 z-30 overflow-hidden rounded-lg border-2 border-sage px-2 py-1 shadow-lg ${getCategoryStyle(drag.occurrence.item.category).softBg} ${getCategoryStyle(drag.occurrence.item.category).text}`}
                    style={{ top: minutesToY(drag.start), height: Math.max(40, minutesToY(drag.duration)) }}
                  >
                    <p className="truncate text-xs font-semibold">{drag.occurrence.item.title}</p>
                    <p className="text-[11px] font-semibold whitespace-nowrap tabular-nums">
                      {time(drag.start)} – {time(snap(drag.start + drag.duration))}
                    </p>
                  </div>
                )}

                {col.date === todayStr && (
                  <div
                    data-now-line
                    className="pointer-events-none absolute inset-x-0 z-[5] flex items-center"
                    style={{ top: minutesToY(nowMinutes) }}
                    aria-hidden="true"
                  >
                    <span className="-ms-1.5 h-3 w-3 shrink-0 rounded-full border-2 border-surface bg-[var(--amta-sun)]" />
                    <span className="h-0.5 flex-1 bg-[var(--amta-sun)]" />
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
