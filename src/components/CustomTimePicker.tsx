import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Clock } from 'lucide-react';
import type { Language } from '../types';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { TimeWheel } from './TimeWheel';
import { formatTimeDisplay, minutesToTime, parseTimeInput, timeToMinutes } from '../lib/timezone';

interface CustomTimePickerProps {
  id?: string;
  /** HH:mm, or an empty string when no time is set. */
  value: string;
  onChange: (time: string) => void;
  lang: Language;
  ariaLabel: string;
  /** Offer a "No time" button. */
  clearable?: boolean;
  disabled?: boolean;
  className?: string;
}

const PANEL_WIDTH = 272;
const PANEL_HEIGHT = 322;
const GAP = 6;
const MARGIN = 12;
const NOON = 12 * 60;
const HOURS = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((h) => ({ value: h, label: String(h) }));
const MINUTE_STEP = 5;

/** With no time set yet, 7–11 most likely means morning and the rest afternoon. */
const isLikelyPm = (hour: number) => hour > 0 && (hour < 7 || hour === 12);

/** Where the wheels rest when there is no time yet: the next full hour. */
const nextFullHour = () => ((new Date().getHours() + 1) % 24) * 60;

export const CustomTimePicker: React.FC<CustomTimePickerProps> = ({
  id,
  value,
  onChange,
  lang,
  ariaLabel,
  clearable = false,
  disabled = false,
  className = '',
}) => {
  const isAr = lang === 'ar';
  const isPhone = useMediaQuery('(max-width: 639px)');
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0 });
  /** What is being typed; null while the field simply shows the current time. */
  const [draft, setDraft] = useState<string | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  /** Chosen in the open picker, in minutes; null until something is changed. */
  const [picked, setPicked] = useState<number | null>(null);
  const [resting, setResting] = useState(nextFullHour);
  /** A typed minute that is not on the wheel, such as 07, is added to it. */
  const [oddMinute, setOddMinute] = useState<number | null>(null);

  const total = picked ?? (value ? timeToMinutes(value) : resting);
  const hour = Math.floor(total / 60) % 12 || 12;
  const minute = total % 60;
  const isPm = total >= NOON;

  const parseDraft = (text: string) =>
    parseTimeInput(text, value || picked !== null ? isPm : isLikelyPm(Number.parseInt(text, 10)));
  const invalid = draft !== null && draft.trim() !== '' && parseDraft(draft) === null;

  const minutes = useMemo(() => {
    const list = Array.from({ length: 60 / MINUTE_STEP }, (_, i) => i * MINUTE_STEP);
    if (oddMinute !== null) list.push(oddMinute);
    return list.sort((a, b) => a - b).map((m) => ({ value: m, label: String(m).padStart(2, '0') }));
  }, [oddMinute]);
  const halves = useMemo(
    () => [
      { value: 0, label: isAr ? 'ص' : 'AM' },
      { value: 1, label: isAr ? 'م' : 'PM' },
    ],
    [isAr]
  );

  const noteOddMinute = (min: number) => {
    if (min % MINUTE_STEP !== 0) setOddMinute(min);
  };

  const openPicker = () => {
    setPicked(null);
    setDraft(null);
    setOddMinute(null);
    setResting(nextFullHour());
    if (value) noteOddMinute(timeToMinutes(value) % 60);
    setOpen(true);
  };

  /** Saves what was chosen once, when the picker closes, not on every turn of a wheel. */
  const close = useCallback(
    (result: number | null, refocus = true) => {
      setOpen(false);
      if (result !== null && minutesToTime(result) !== value) onChange(minutesToTime(result));
      if (refocus) triggerRef.current?.focus();
    },
    [onChange, value]
  );

  const turn = (hour12: number, min: number, pm: boolean) => {
    setDraft(null);
    setPicked((hour12 % 12) * 60 + min + (pm ? NOON : 0));
  };

  /** Turning past 11 or 12 moves between morning and afternoon, so 11 AM is followed by 12 PM. */
  const turnHour = (hour12: number) => {
    const from = hour % 12;
    const steps = ((hour12 - from + 18) % 12) - 6;
    const crossed = from + steps < 0 || from + steps >= 12;
    turn(hour12, minute, crossed ? !isPm : isPm);
  };

  const type = (text: string) => {
    setDraft(text);
    const parsed = parseDraft(text);
    if (!parsed) return;
    const next = timeToMinutes(parsed);
    noteOddMinute(next % 60);
    setPicked(next);
  };

  const place = useCallback(() => {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const fitsBelow = rect.bottom + GAP + PANEL_HEIGHT <= window.innerHeight - MARGIN;
    const top = fitsBelow ? rect.bottom + GAP : Math.max(MARGIN, rect.top - GAP - PANEL_HEIGHT);
    const left = isAr ? rect.right - PANEL_WIDTH : rect.left;
    setPos({ top, left: Math.max(MARGIN, Math.min(window.innerWidth - PANEL_WIDTH - MARGIN, left)) });
  }, [isAr]);

  useLayoutEffect(() => {
    if (open && !isPhone) place();
  }, [open, isPhone, place]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Capture phase, so Escape closes only the picker and not the window behind it.
      e.preventDefault();
      e.stopPropagation();
      close(null);
    };
    const onOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (panelRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      close(picked, false);
    };
    window.addEventListener('keydown', onKey, { capture: true });
    document.addEventListener('mousedown', onOutside);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, { capture: true, passive: true });
    return () => {
      window.removeEventListener('keydown', onKey, { capture: true });
      document.removeEventListener('mousedown', onOutside);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, { capture: true });
    };
  }, [open, close, picked, place]);

  const content = (
    <div className="space-y-3">
      <input
        autoFocus={!isPhone}
        value={draft ?? (value || picked !== null ? formatTimeDisplay(minutesToTime(total), lang) : '')}
        onChange={(e) => type(e.target.value)}
        onFocus={(e) => e.target.select()}
        onBlur={() => setDraft(null)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return;
          // Enter would otherwise submit the form around the picker.
          e.preventDefault();
          if (!invalid) close(total);
        }}
        placeholder={isAr ? 'مثال: 9:30' : 'e.g. 9:30'}
        aria-label={isAr ? 'اكتب الوقت' : 'Type a time'}
        aria-invalid={invalid}
        className={`h-10 w-full rounded-xl text-center border bg-canvas px-3 text-base font-semibold text-ink tabular-nums placeholder:text-sm placeholder:font-normal placeholder:text-ink-faint focus:outline-none ${
          invalid ? 'border-coral' : 'border-border-hair focus:border-sage'
        }`}
      />

      {/* Wheels read like the written time: hour and minute left to right, AM/PM after them. */}
      <div className="relative flex justify-center gap-1">
        <div
          className="pointer-events-none absolute inset-x-0 top-1/2 h-9 -translate-y-1/2 rounded-xl bg-sage-soft"
          aria-hidden="true"
        />
        <div dir="ltr" className="flex items-center gap-1">
          <TimeWheel
            options={HOURS}
            value={hour}
            onPick={turnHour}
            ariaLabel={isAr ? 'الساعة' : 'Hour'}
            loop
            className="w-16"
          />
          <span className="relative text-xl font-semibold text-ink" aria-hidden="true">
            :
          </span>
          <TimeWheel
            key={oddMinute}
            options={minutes}
            value={minute}
            onPick={(m) => turn(hour, m, isPm)}
            ariaLabel={isAr ? 'الدقيقة' : 'Minute'}
            loop
            className="w-16"
          />
        </div>
        <TimeWheel
          options={halves}
          value={isPm ? 1 : 0}
          onPick={(half) => turn(hour, minute, half === 1)}
          ariaLabel={isAr ? 'صباحاً أو مساءً' : 'AM or PM'}
          className="w-16"
        />
      </div>

      <div className="flex items-center justify-between border-t border-border-hair pt-2.5">
        {clearable ? (
          <button
            type="button"
            onClick={() => {
              onChange('');
              close(null);
            }}
            className="h-9 rounded-full px-3 text-xs font-medium text-ink-muted transition-colors hover:bg-surface-subtle hover:text-ink"
          >
            {isAr ? 'بدون وقت' : 'No time'}
          </button>
        ) : (
          <span />
        )}
        <button
          type="button"
          disabled={invalid}
          onClick={() => close(total)}
          className="btn-primary h-9 px-5 text-xs font-medium"
        >
          {isAr ? 'تم' : 'Done'}
        </button>
      </div>
    </div>
  );

  return (
    <div className={className}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        aria-label={value ? `${ariaLabel}: ${formatTimeDisplay(value, lang)}` : ariaLabel}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => (open ? close(picked) : openPicker())}
        className={`flex w-full min-w-0 items-center justify-between gap-2 rounded-xl border bg-surface px-3 py-2 text-sm text-ink transition-all hover:border-sage/45 hover:bg-surface-subtle/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sage disabled:pointer-events-none disabled:opacity-45 ${
          open ? 'border-sage ring-2 ring-sage/15' : 'border-border-hair'
        }`}
      >
        <span className="flex min-w-0 items-center gap-1.5 truncate">
          <Clock className="h-4 w-4 shrink-0 text-sage" aria-hidden="true" />
          <span className={`truncate tabular-nums ${value ? 'font-medium' : 'text-ink-muted'}`}>
            {value ? formatTimeDisplay(value, lang) : isAr ? 'اختر الوقت' : 'Set time'}
          </span>
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-ink-faint transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>

      {open &&
        createPortal(
          isPhone ? (
            <div className="above-keyboard animate-amta-backdrop fixed inset-0 z-[70] flex items-end justify-center bg-black/35 backdrop-blur-[2px]">
              <div
                ref={panelRef}
                role="dialog"
                aria-modal="true"
                aria-label={ariaLabel}
                className="animate-amta-sheet w-full max-w-md overflow-y-auto rounded-t-3xl border border-border-hair bg-surface-elevated px-5 pt-2.5 pb-[max(1.25rem,env(safe-area-inset-bottom))]"
              >
                <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-border-hair" aria-hidden="true" />
                {content}
              </div>
            </div>
          ) : (
            <div
              ref={panelRef}
              role="dialog"
              aria-label={ariaLabel}
              style={{ ...pos, width: PANEL_WIDTH }}
              className="animate-amta-popover fixed z-[75] rounded-2xl border border-border-hair bg-surface-elevated p-3.5 shadow-[0_14px_36px_rgba(23,23,26,0.16)] dark:shadow-[0_16px_38px_rgba(0,0,0,0.5)]"
            >
              {content}
            </div>
          ),
          document.body
        )}
    </div>
  );
};
