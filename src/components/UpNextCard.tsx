import React from 'react';
import type { AppSettings, ScheduleItem } from '../types';
import { formatUpcoming, getUpcoming, splitRemaining } from '../lib/countdown';
import { getCategoryStyle, translations } from '../lib/i18n';
import { formatDateLabel, formatTimeDisplay } from '../lib/timezone';
import { useNow } from '../hooks/useNow';

interface UpNextCardProps {
  items: ScheduleItem[];
  settings: AppSettings;
  onEditItem: (item: ScheduleItem) => void;
  /** One line with the next item only, for phones. */
  compact?: boolean;
  /** Footer, e.g. the next open hour. */
  children?: React.ReactNode;
}

const HORIZON_DAYS = 30;
const FOLLOWING_COUNT = 3;
const SOON_MS = 10 * 60_000;
const DAY_MS = 24 * 60 * 60_000;

/** Live countdown to the next timed item, followed by what comes after it. */
export const UpNextCard: React.FC<UpNextCardProps> = ({ items, settings, onEditItem, compact = false, children }) => {
  const lang = settings.language;
  const isAr = lang === 'ar';
  const t = translations[lang];
  const now = useNow(1000);
  const minute = Math.floor(now / 60_000);

  const upcoming = React.useMemo(
    () => getUpcoming(items, settings.timezone, minute * 60_000, HORIZON_DAYS),
    [items, settings.timezone, minute]
  );
  const next = upcoming.find((u) => u.startMs !== null);
  const following = upcoming.filter((u) => u !== next).slice(0, FOLLOWING_COUNT);

  if (compact) {
    if (!next) return null;
    const { item, date, startTime } = next.occurrence;
    return (
      <button
        type="button"
        onClick={() => onEditItem(item)}
        className="flex w-full items-center gap-3 rounded-2xl border border-border-hair bg-surface px-4 py-3 text-start"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-xs text-ink-muted">{t.today.nextUp}</span>
          {/* Cut long titles at their end, also when an English one sits in the Arabic layout. */}
          <span
            dir="auto"
            className={`block truncate text-[15px] font-semibold text-ink ${lang === 'ar' ? 'text-right' : 'text-left'}`}
          >
            {item.title}
          </span>
          <span className="block text-xs text-ink-muted tabular-nums">
            {formatDateLabel(date, lang, { weekday: 'short', month: 'short' })} · {formatTimeDisplay(startTime, lang)}
          </span>
        </span>
        <span className="petal shrink-0 bg-sage-soft px-3 py-2 text-sm font-semibold text-sage tabular-nums">
          {formatUpcoming(next, now, lang)}
        </span>
      </button>
    );
  }

  return (
    <section
      aria-label={t.today.nextUp}
      className="flex h-full flex-col justify-between rounded-2xl border border-border-hair bg-surface p-4 sm:p-6"
    >
      <div>
        {next ? (
          <NextItem
            title={next.occurrence.item.title}
            details={[
              formatDateLabel(next.occurrence.date, lang, { weekday: 'short', month: 'short' }),
              formatTimeDisplay(next.occurrence.startTime, lang),
              next.occurrence.item.person,
              next.occurrence.item.location,
            ]}
            startMs={next.startMs!}
            endMs={next.endMs!}
            now={now}
            isAr={isAr}
            label={t.today.nextUp}
            onOpen={() => onEditItem(next.occurrence.item)}
          />
        ) : (
          <>
            <p className="text-lg font-semibold text-ink">{t.today.noUpcoming}</p>
            <p className="mt-1 text-sm text-ink-muted">
              {isAr ? 'لا توجد مواعيد محددة بوقت خلال 30 يوماً.' : 'Nothing with a set time in the next 30 days.'}
            </p>
          </>
        )}

        {following.length > 0 && (
          <ul className="mt-4 border-t border-border-hair pt-2">
            {following.map((u) => (
              <li key={u.occurrence.occurrenceId}>
                <button
                  type="button"
                  onClick={() => onEditItem(u.occurrence.item)}
                  className="-mx-2 flex w-[calc(100%+1rem)] items-center gap-2.5 rounded-lg px-2 py-2 text-start transition-colors hover:bg-surface-subtle/60"
                >
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full ${getCategoryStyle(u.occurrence.item.category).dot}`}
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1 truncate text-sm text-ink">
                    <span dir="auto">{u.occurrence.item.title}</span>
                  </span>
                  <span className="shrink-0 text-xs font-medium text-ink-muted tabular-nums">
                    {formatUpcoming(u, now, lang)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {children}
    </section>
  );
};

interface NextItemProps {
  title: string;
  details: (string | undefined)[];
  startMs: number;
  endMs: number;
  now: number;
  isAr: boolean;
  label: string;
  onOpen: () => void;
}

const NextItem: React.FC<NextItemProps> = ({ title, details, startMs, endMs, now, isAr, label, onOpen }) => {
  const ongoing = startMs <= now;
  const remainingMs = (ongoing ? endMs : startMs) - now;
  const { days, hours, minutes, seconds } = splitRemaining(remainingMs);
  const soon = !ongoing && remainingMs <= SOON_MS;

  // Seconds only matter on the day itself; further out they are just noise.
  const units =
    remainingMs > DAY_MS
      ? [
          { value: days, label: isAr ? 'يوم' : days === 1 ? 'day' : 'days' },
          { value: hours, label: isAr ? 'ساعة' : 'hr' },
          { value: minutes, label: isAr ? 'دقيقة' : 'min' },
        ]
      : [
          { value: days * 24 + hours, label: isAr ? 'ساعة' : 'hr' },
          { value: minutes, label: isAr ? 'دقيقة' : 'min' },
          { value: seconds, label: isAr ? 'ثانية' : 'sec' },
        ];

  return (
    <>
      <p className={`text-sm font-medium ${soon ? 'text-amber-warm' : 'text-ink-muted'}`}>
        {ongoing ? (isAr ? 'جاري الآن، ينتهي بعد' : 'In progress, ends in') : soon ? (isAr ? 'يبدأ قريباً' : 'Starting soon') : label}
      </p>
      <div role="timer" className="mt-2 grid max-w-xs grid-cols-3 gap-2">
        {units.map((unit) => (
          <div
            key={unit.label}
            className={`rounded-xl py-2 text-center transition-colors duration-500 ${
              soon ? 'bg-amber-soft text-amber-warm' : 'bg-sage-soft text-sage'
            }`}
          >
            <span className="block text-3xl leading-tight font-bold tabular-nums">
              {String(unit.value).padStart(2, '0')}
            </span>
            <span className="block text-xs font-medium opacity-85">{unit.label}</span>
          </div>
        ))}
      </div>
      {ongoing && (
        <div className="mt-3 h-1.5 max-w-xs overflow-hidden rounded-full bg-surface-subtle" aria-hidden="true">
          <div
            className="h-full rounded-full bg-sage"
            style={{ width: `${Math.min(100, ((now - startMs) / (endMs - startMs)) * 100)}%` }}
          />
        </div>
      )}
      <button
        type="button"
        onClick={onOpen}
        className="mt-3 block text-start text-lg leading-snug font-semibold text-ink transition-colors hover:text-sage sm:text-xl"
      >
        {title}
      </button>
      <p className="mt-1 text-sm text-ink-muted tabular-nums">{details.filter(Boolean).join(' · ')}</p>
    </>
  );
};
