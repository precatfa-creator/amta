import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import type { Language, ResolvedOccurrence } from '../types';
import { getCategoryStyle } from '../lib/i18n';
import { ARC, arcPath, arcPoint, arcWindow, describeMoment, pointToMinutes, toFraction } from '../lib/dayArc';
import { formatDuration, formatTimeDisplay, minutesToTime } from '../lib/timezone';

interface DayArcProps {
  occurrences: ResolvedOccurrence[];
  /** Null when the shown day is not today. */
  nowMinutes: number | null;
  lang: Language;
  onAdd: (time: string) => void;
  onEdit: (occurrence: ResolvedOccurrence) => void;
}

const SUNRISE_MS = 900;

/** On first load the sun travels from the horizon to the current time. */
function useSunrise(target: number): number {
  const [progress, setProgress] = useState(() =>
    window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 0
  );
  useEffect(() => {
    if (progress === 1) return;
    let frame = 0;
    const startedAt = performance.now();
    const tick = (time: number) => {
      const p = Math.min(1, Math.max(0, (time - startedAt) / SUNRISE_MS));
      setProgress(1 - (1 - p) ** 3);
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
    // Runs once per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return target * progress;
}

/**
 * The day as the sun's path, taken from the Amta logo. Events are marked along it, and
 * dragging anywhere on the path answers "am I free then?".
 */
export const DayArc: React.FC<DayArcProps> = ({ occurrences, nowMinutes, lang, onAdd, onEdit }) => {
  const isAr = lang === 'ar';
  const svgRef = useRef<SVGSVGElement>(null);
  const [probe, setProbe] = useState<number | null>(null);

  const timed = useMemo(() => occurrences.filter((o) => o.startMinutes !== null), [occurrences]);
  const range = useMemo(() => arcWindow(timed, nowMinutes), [timed, nowMinutes]);
  const nowFraction = useSunrise(nowMinutes === null ? 0 : toFraction(nowMinutes, range));

  const shownMinutes = probe ?? nowMinutes;
  const status = shownMinutes === null ? null : describeMoment(timed, shownMinutes);
  const time = (minutes: number) => formatTimeDisplay(minutesToTime(minutes), lang);
  const openCount = timed.filter((o) => o.item.status === 'scheduled').length;

  const statusText = (() => {
    if (!status || shownMinutes === null) {
      return isAr ? 'اسحب على القوس لفحص أي وقت' : 'Drag along the arc to check a time';
    }
    if (status.busyWith.length > 0) {
      const until = time(status.until!);
      return isAr ? `مشغول حتى ${until}` : `Busy until ${until}`;
    }
    if (status.until === null) return isAr ? 'متاح بقية اليوم' : 'Free for the rest of the day';
    const gap = formatDuration(status.until - shownMinutes, lang);
    return isAr ? `متاح لمدة ${gap}` : `Free for ${gap}`;
  })();

  const headline =
    shownMinutes !== null
      ? time(shownMinutes)
      : openCount === 0
        ? isAr
          ? 'يوم مفتوح'
          : 'Open day'
        : isAr
          ? `المواعيد: ${openCount}`
          : `${openCount} event${openCount === 1 ? '' : 's'}`;

  const probeAt = (e: React.PointerEvent) => {
    const rect = svgRef.current!.getBoundingClientRect();
    const scale = ARC.width / rect.width;
    setProbe(
      pointToMinutes((e.clientX - rect.left) * scale, (e.clientY - rect.top) * scale, range, isAr)
    );
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const forward = isAr ? 'ArrowLeft' : 'ArrowRight';
    const back = isAr ? 'ArrowRight' : 'ArrowLeft';
    const step =
      e.key === forward || e.key === 'ArrowUp' ? 15 : e.key === back || e.key === 'ArrowDown' ? -15 : 0;
    if (e.key === 'Escape') setProbe(null);
    if (step === 0) return;
    e.preventDefault();
    const from = Math.round((shownMinutes ?? range.start) / 15) * 15;
    setProbe(Math.max(range.start, Math.min(range.end - 15, from + step)));
  };

  const sun = arcPoint(nowFraction, isAr);
  const knob = probe === null ? null : arcPoint(toFraction(probe, range), isAr);
  const busy = status !== null && status.busyWith.length > 0;

  return (
    <section
      aria-label={isAr ? 'قوس اليوم' : 'Day arc'}
      className="flex flex-col items-center rounded-2xl border border-border-hair bg-surface px-3 pt-4 pb-4 sm:px-6 sm:pt-5"
    >
      <div className="relative w-full max-w-[440px]">
        <svg ref={svgRef} viewBox={`0 0 ${ARC.width} ${ARC.height}`} className="block w-full select-none">
          <path
            d={arcPath(0, 1, isAr)}
            fill="none"
            stroke="var(--amta-surface-subtle)"
            strokeWidth="12"
            strokeLinecap="round"
          />
          {nowMinutes !== null && nowFraction > 0 && (
            <path
              d={arcPath(0, nowFraction, isAr)}
              fill="none"
              stroke="var(--amta-border)"
              strokeWidth="12"
              strokeLinecap="round"
            />
          )}
          {timed.map((o) => {
            const done = o.item.status !== 'scheduled';
            return (
              <path
                key={o.occurrenceId}
                d={arcPath(toFraction(o.startMinutes!, range), toFraction(o.endMinutes!, range), isAr)}
                fill="none"
                stroke="currentColor"
                strokeWidth="12"
                className={`${o.hasConflict ? 'text-coral' : getCategoryStyle(o.item.category).text} ${done ? 'opacity-25' : ''}`}
              />
            );
          })}

          {/* Water line from the logo */}
          <path
            d="M6 173c14-7 28-7 42 0s28 7 42 0 28-7 42 0 28 7 42 0 28-7 42 0 28 7 42 0 28-7 42 0 28 7 42 0"
            fill="none"
            stroke="var(--amta-border)"
            strokeWidth="1.8"
            strokeLinecap="round"
          />

          {nowMinutes !== null && (
            <g>
              <circle cx={sun.x} cy={sun.y} r="17" fill="var(--amta-sun)" opacity="0.2" />
              <circle cx={sun.x} cy={sun.y} r="10" fill="var(--amta-sun)" stroke="var(--amta-surface)" strokeWidth="3" />
            </g>
          )}
          {knob && (
            <circle
              cx={knob.x}
              cy={knob.y}
              r="11"
              fill="var(--amta-surface)"
              stroke={busy ? 'var(--amta-sun)' : 'var(--amta-sage)'}
              strokeWidth="4"
            />
          )}

          <path
            d={arcPath(0, 1, isAr)}
            fill="none"
            stroke="transparent"
            strokeWidth="46"
            pointerEvents="stroke"
            tabIndex={0}
            role="slider"
            aria-label={isAr ? 'فحص وقت في هذا اليوم' : 'Check a time on this day'}
            aria-valuemin={range.start}
            aria-valuemax={range.end}
            aria-valuenow={shownMinutes ?? range.start}
            aria-valuetext={`${headline}، ${statusText}`}
            onKeyDown={onKeyDown}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              probeAt(e);
            }}
            onPointerMove={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId)) probeAt(e);
            }}
            className="cursor-grab touch-none outline-none active:cursor-grabbing focus-visible:[stroke:color-mix(in_srgb,var(--amta-sage)_14%,transparent)]"
          />
        </svg>

        <div className="pointer-events-none absolute inset-x-[17%] top-[33%] text-center">
          <p
            className={`font-bold leading-tight tracking-tight text-ink tabular-nums ${
              shownMinutes === null ? 'text-2xl sm:text-3xl' : 'text-[34px] sm:text-[42px]'
            }`}
          >
            {headline}
          </p>
          <p className={`mt-1 text-sm font-medium sm:text-[15px] ${status ? (busy ? 'text-amber-warm' : 'text-sage') : 'text-ink-muted'}`}>
            {statusText}
          </p>
        </div>
      </div>

      <div className="flex min-h-10 w-full max-w-[440px] items-center justify-between gap-3 text-xs text-ink-muted tabular-nums">
        <span>{time(range.start)}</span>
        {busy ? (
          <button
            type="button"
            onClick={() => onEdit(status!.busyWith[0])}
            className="min-w-0 truncate rounded-xl bg-amber-soft px-3.5 py-2 text-sm font-medium text-amber-warm"
          >
            {status!.busyWith.map((o) => o.item.title).join('، ')}
          </button>
        ) : probe !== null ? (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onAdd(minutesToTime(probe))}
              className="flex items-center gap-1.5 rounded-xl bg-sage px-3.5 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90 dark:text-[#0D151B]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {isAr ? 'أضف هنا' : 'Add here'}
            </button>
            <button
              type="button"
              onClick={() => setProbe(null)}
              className="rounded-xl px-2.5 py-2 text-sm text-ink-muted hover:bg-surface-subtle hover:text-ink"
            >
              {nowMinutes !== null ? (isAr ? 'الآن' : 'Now') : isAr ? 'إلغاء' : 'Clear'}
            </button>
          </div>
        ) : (
          nowMinutes !== null && (
            <span className="text-center">
              {isAr ? 'اسحب على القوس لفحص أي وقت' : 'Drag along the arc to check a time'}
            </span>
          )
        )}
        <span>{range.end === 24 * 60 ? (isAr ? '12:00 ص' : '12:00 AM') : time(range.end)}</span>
      </div>
    </section>
  );
};
