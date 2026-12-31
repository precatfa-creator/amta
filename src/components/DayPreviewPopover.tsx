import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Check,
  Clock,
  MapPin,
  Plus,
  Repeat,
  User,
  X,
} from 'lucide-react';
import type { Language, ResolvedOccurrence, ScheduleItem } from '../types';
import { CATEGORY_STYLE, translations } from '../lib/i18n';
import { formatDateLabel, formatDuration, formatTimeDisplay } from '../lib/timezone';

export interface DayPreviewContentProps {
  dateStr: string;
  occurrences: ResolvedOccurrence[];
  lang: Language;
  todayStr: string;
  onAddForDate: (dateStr: string) => void;
  onEditItem: (item: ScheduleItem) => void;
  onToggleComplete: (item: ScheduleItem) => void;
  onClose?: () => void;
  isSheet?: boolean;
}

const DayPreviewBody: React.FC<DayPreviewContentProps> = ({
  dateStr,
  occurrences,
  lang,
  todayStr,
  onAddForDate,
  onEditItem,
  onToggleComplete,
  onClose,
  isSheet = false,
}) => {
  const t = translations[lang];
  const isToday = dateStr === todayStr;
  const timedCount = occurrences.filter((o) => o.startMinutes !== null).length;
  const taskCount = occurrences.length - timedCount;
  const conflictCount = occurrences.filter((o) => o.hasConflict).length;

  const summaryBits: string[] = [];
  if (occurrences.length === 0) {
    summaryBits.push(lang === 'ar' ? 'يوم متاح بالكامل' : 'Clear day');
  } else {
    if (timedCount > 0) {
      summaryBits.push(
        lang === 'ar' ? `${timedCount} موعد` : `${timedCount} timed`
      );
    }
    if (taskCount > 0) {
      summaryBits.push(
        lang === 'ar' ? `${taskCount} مهمة` : `${taskCount} task${taskCount === 1 ? '' : 's'}`
      );
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Header */}
      <div className={`flex shrink-0 items-start justify-between gap-3 border-b border-border-hair ${isSheet ? 'px-5 pt-3 pb-3.5' : 'px-4 py-3'}`}>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className={`font-semibold text-ink ${isSheet ? 'text-base' : 'text-sm'}`}>
              {formatDateLabel(dateStr, lang, { weekday: 'long', month: 'short' })}
            </h3>
            {isToday && (
              <span className="rounded-md bg-sage-soft px-1.5 py-0.5 text-[10px] font-semibold text-sage">
                {t.actions.today}
              </span>
            )}
          </div>
          <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-ink-muted tabular-nums">
            <span>{summaryBits.join(' · ')}</span>
            {conflictCount > 0 && (
              <span className="inline-flex items-center gap-1 font-medium text-coral">
                · <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                {conflictCount} {t.today.conflict}
              </span>
            )}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {!isSheet && (
            <button
              type="button"
              onClick={() => {
                onAddForDate(dateStr);
                onClose?.();
              }}
              aria-label={`${t.actions.quickAdd} — ${dateStr}`}
              className="flex h-7 w-7 items-center justify-center rounded-lg bg-sage-soft text-sage transition-colors hover:bg-sage hover:text-white dark:hover:text-[#0D151B]"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
          {isSheet && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label={t.actions.close}
              className="flex h-8 w-8 items-center justify-center rounded-xl text-ink-muted hover:bg-surface-subtle hover:text-ink"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Scrollable staggered item list */}
      <div className={`amta-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain ${isSheet ? 'px-3 py-2.5' : 'max-h-[300px] px-2 py-2'}`}>
        {occurrences.length === 0 ? (
          <div className={`flex flex-col items-center justify-center text-center ${isSheet ? 'py-10 px-4' : 'py-6 px-3'}`}>
            <Clock className="h-5 w-5 text-ink-faint/70" aria-hidden="true" />
            <p className="mt-2 text-xs font-medium text-ink-muted">
              {t.calendar.noEvents}
            </p>
            <p className="mt-0.5 text-[11px] text-ink-faint">
              {lang === 'ar' ? 'أضف أكثر من موعد أو مهمة بسهولة.' : 'Add one or several tasks for this day.'}
            </p>
          </div>
        ) : (
          <ul className="space-y-1">
            {occurrences.map((occ, idx) => {
              const cat = CATEGORY_STYLE[occ.item.category];
              const done = occ.item.status === 'completed';
              const delayMs = Math.min(idx * 28, 220);
              return (
                <li
                  key={occ.occurrenceId}
                  style={{ animationDelay: `${delayMs}ms` }}
                  className={`animate-amta-stagger group flex items-start gap-2.5 rounded-xl border border-transparent transition-colors hover:border-border-hair hover:bg-surface-subtle/60 ${
                    isSheet ? 'px-3 py-2.5' : 'px-2.5 py-2'
                  } ${done ? 'opacity-60' : ''}`}
                >
                  <button
                    type="button"
                    aria-label={`${done ? t.actions.reopen : t.actions.done} "${occ.item.title}"`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleComplete(occ.item);
                    }}
                    className={`mt-0.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full border transition-all ${
                      done
                        ? 'border-sage bg-sage text-white dark:text-[#0D151B]'
                        : occ.hasConflict
                          ? 'border-coral/60 hover:border-coral'
                          : 'border-border-hair bg-surface hover:border-sage'
                    }`}
                  >
                    {done && <Check className="h-2.5 w-2.5" strokeWidth={3} />}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onEditItem(occ.item);
                      onClose?.();
                    }}
                    className="min-w-0 flex-1 text-start"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p
                        className={`text-xs font-semibold leading-snug ${
                          done ? 'text-ink-faint line-through' : 'text-ink'
                        } ${isSheet ? 'text-sm' : ''}`}
                      >
                        {occ.item.title}
                      </p>
                      <span
                        className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                          occ.hasConflict ? 'bg-coral' : cat.dot
                        }`}
                        aria-hidden="true"
                      />
                    </div>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-ink-muted tabular-nums">
                      <span className={occ.startTime ? 'font-medium text-ink-muted' : 'text-ink-faint'}>
                        {occ.startTime ? formatTimeDisplay(occ.startTime, lang) : t.today.allDay}
                      </span>
                      {occ.startTime && occ.item.durationMinutes > 0 && (
                        <span>· {formatDuration(occ.item.durationMinutes, lang)}</span>
                      )}
                      {occ.item.person && (
                        <span className="inline-flex items-center gap-0.5">
                          · <User className="h-2.5 w-2.5 text-ink-faint" aria-hidden="true" />
                          {occ.item.person}
                        </span>
                      )}
                      {occ.item.location && (
                        <span className="inline-flex items-center gap-0.5">
                          · <MapPin className="h-2.5 w-2.5 text-ink-faint" aria-hidden="true" />
                          {occ.item.location}
                        </span>
                      )}
                      {occ.item.recurrence.frequency !== 'none' && (
                        <span className="inline-flex items-center gap-0.5">
                          · <Repeat className="h-2.5 w-2.5 text-ink-faint" aria-hidden="true" />
                        </span>
                      )}
                      {occ.hasConflict && (
                        <span className="inline-flex items-center gap-0.5 font-medium text-coral">
                          · {t.today.conflict}
                        </span>
                      )}
                    </p>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Footer action */}
      <div className={`shrink-0 border-t border-border-hair ${isSheet ? 'px-5 pt-3 pb-[max(0.875rem,env(safe-area-inset-bottom))]' : 'px-3 py-2.5'}`}>
        <button
          type="button"
          onClick={() => {
            onAddForDate(dateStr);
            onClose?.();
          }}
          className={`flex w-full items-center justify-center gap-1.5 rounded-xl bg-sage font-medium text-white transition-opacity hover:opacity-90 dark:text-[#0D151B] ${
            isSheet ? 'px-4 py-2.5 text-sm' : 'px-3 py-1.5 text-xs'
          }`}
        >
          <Plus className={isSheet ? 'h-4 w-4' : 'h-3.5 w-3.5'} aria-hidden="true" />
          <span>
            {lang === 'ar'
              ? `إضافة موعد أو مهمة (${formatDateLabel(dateStr, lang, { month: 'short' })})`
              : `Add to ${formatDateLabel(dateStr, lang, { weekday: 'short', month: 'short' })}`}
          </span>
        </button>
      </div>
    </div>
  );
};

interface DesktopHoverPopoverProps extends DayPreviewContentProps {
  anchorRect: DOMRect | null;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
}

export const DayHoverPopover: React.FC<DesktopHoverPopoverProps> = ({
  anchorRect,
  onMouseEnter,
  onMouseLeave,
  ...contentProps
}) => {
  const popRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{ top: number; left: number; ready: boolean }>({
    top: -9999,
    left: -9999,
    ready: false,
  });

  useLayoutEffect(() => {
    if (!anchorRect || !popRef.current) return;
    const popRect = popRef.current.getBoundingClientRect();
    const pad = 12;
    const gap = 10;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    // Prefer right side if room, else left side, else centered below/above
    let left = anchorRect.left + anchorRect.width / 2 - popRect.width / 2;
    let top = anchorRect.bottom + gap;

    if (top + popRect.height > vh - pad) {
      // Try above anchor
      if (anchorRect.top - gap - popRect.height >= pad) {
        top = anchorRect.top - gap - popRect.height;
      } else {
        // Place beside anchor if vertical space is tight
        top = Math.max(pad, Math.min(vh - pad - popRect.height, anchorRect.top));
        if (anchorRect.right + gap + popRect.width <= vw - pad) {
          left = anchorRect.right + gap;
        } else if (anchorRect.left - gap - popRect.width >= pad) {
          left = anchorRect.left - gap - popRect.width;
        }
      }
    }

    // Clamp strictly inside viewport bounds
    left = Math.max(pad, Math.min(vw - pad - popRect.width, left));
    top = Math.max(pad, Math.min(vh - pad - popRect.height, top));

    setCoords({ top, left, ready: true });
  }, [anchorRect, contentProps.dateStr, contentProps.occurrences.length]);

  if (!anchorRect || typeof document === 'undefined') return null;

  return createPortal(
    <div
      ref={popRef}
      role="dialog"
      aria-label={formatDateLabel(contentProps.dateStr, contentProps.lang, { weekday: 'long', month: 'long' })}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      style={{
        top: `${coords.top}px`,
        left: `${coords.left}px`,
        visibility: coords.ready ? 'visible' : 'hidden',
      }}
      className="animate-amta-popover fixed z-50 flex w-[316px] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-2xl border border-border-hair bg-surface-elevated shadow-[0_20px_50px_rgba(18,35,46,0.18)] dark:shadow-[0_22px_54px_rgba(0,0,0,0.52)]"
    >
      <DayPreviewBody {...contentProps} isSheet={false} />
    </div>,
    document.body
  );
};

interface MobileDaySheetProps extends DayPreviewContentProps {
  open: boolean;
  onClose: () => void;
}

export const DayPreviewSheet: React.FC<MobileDaySheetProps> = ({
  open,
  onClose,
  ...contentProps
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="animate-amta-backdrop fixed inset-0 z-50 flex items-end justify-center bg-black/40 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={formatDateLabel(contentProps.dateStr, contentProps.lang, { weekday: 'long', month: 'long' })}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-amta-sheet flex max-h-[82dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl border border-border-hair bg-surface-elevated shadow-[0_24px_60px_rgba(18,35,46,0.28)] sm:animate-amta-modal sm:rounded-2xl">
        <div className="flex shrink-0 justify-center pt-2.5 sm:hidden" aria-hidden="true">
          <div className="h-1 w-10 rounded-full bg-border-hair" />
        </div>
        <DayPreviewBody {...contentProps} onClose={onClose} isSheet />
      </div>
    </div>,
    document.body
  );
};
