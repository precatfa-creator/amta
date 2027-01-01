import React, { useCallback, useEffect, useLayoutEffect, useRef } from 'react';

interface TimeWheelProps {
  options: Array<{ value: number; label: string }>;
  value: number;
  onPick: (value: number) => void;
  ariaLabel: string;
  /** Repeat the list so it can be turned past either end. */
  loop?: boolean;
  className?: string;
}

export const WHEEL_ROW = 36;
const VISIBLE_ROWS = 5;
const COPIES = 7;
/** How far a mouse wheel or trackpad moves before the wheel turns one row. */
const WHEEL_STEP = 40;

/** One column of an iOS-style picker. The row in the middle is the chosen one. */
export const TimeWheel: React.FC<TimeWheelProps> = ({
  options,
  value,
  onPick,
  ariaLabel,
  loop = false,
  className = '',
}) => {
  const ref = useRef<HTMLDivElement>(null);
  /** Last value reported from here, so our own updates do not move the wheel again. */
  const reported = useRef<number | null>(null);
  const drag = useRef<{ y: number; top: number; moved: boolean } | null>(null);
  const settle = useRef<number | undefined>(undefined);
  const copies = loop ? COPIES : 1;
  const count = options.length;
  const rows = count * copies;

  const centeredRow = () =>
    Math.max(0, Math.min(rows - 1, Math.round((ref.current?.scrollTop ?? 0) / WHEEL_ROW)));

  const turnTo = useCallback(
    (row: number) => {
      const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      ref.current?.scrollTo({
        top: Math.max(0, Math.min(rows - 1, row)) * WHEEL_ROW,
        behavior: still ? 'auto' : 'smooth',
      });
    },
    [rows]
  );

  useLayoutEffect(() => {
    if (reported.current === value || !ref.current) return;
    reported.current = value;
    const index = options.findIndex((o) => o.value === value);
    ref.current.scrollTop = (Math.floor(copies / 2) * count + Math.max(0, index)) * WHEEL_ROW;
  }, [value, options, copies, count]);

  // React listens for wheel passively, and this one has to stop the browser's own scrolling.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let travelled = 0;
    let target: number | null = null;
    let idle: number | undefined;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey) return;
      e.preventDefault();
      travelled += e.deltaMode === 1 ? e.deltaY * WHEEL_STEP : e.deltaY;
      window.clearTimeout(idle);
      idle = window.setTimeout(() => {
        travelled = 0;
        target = null;
      }, 200);
      if (Math.abs(travelled) < WHEEL_STEP) return;
      target = (target ?? Math.round(el.scrollTop / WHEEL_ROW)) + Math.sign(travelled);
      travelled = 0;
      turnTo(target);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', onWheel);
      window.clearTimeout(idle);
      window.clearTimeout(settle.current);
    };
  }, [turnTo]);

  const onScroll = () => {
    const picked = options[centeredRow() % count].value;
    if (picked !== reported.current) {
      reported.current = picked;
      onPick(picked);
    }
    if (!loop) return;
    // Once it rests near an end, jump to the same value in the middle copy.
    window.clearTimeout(settle.current);
    settle.current = window.setTimeout(() => {
      const row = centeredRow();
      const copy = Math.floor(row / count);
      if (!ref.current || drag.current || (copy > 0 && copy < copies - 1)) return;
      ref.current.scrollTop = (Math.floor(copies / 2) * count + (row % count)) * WHEEL_ROW;
    }, 160);
  };

  const endDrag = () => {
    if (!drag.current) return;
    const { moved } = drag.current;
    drag.current = null;
    ref.current?.style.removeProperty('scroll-snap-type');
    if (moved) turnTo(centeredRow());
  };

  return (
    <div
      ref={ref}
      role="spinbutton"
      tabIndex={0}
      aria-label={ariaLabel}
      aria-valuenow={value}
      aria-valuetext={options.find((o) => o.value === value)?.label}
      onScroll={onScroll}
      onKeyDown={(e) => {
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
        e.preventDefault();
        turnTo(centeredRow() + (e.key === 'ArrowDown' ? 1 : -1));
      }}
      // Touch scrolls by itself; a mouse needs help to drag.
      onPointerDown={(e) => {
        if (e.pointerType !== 'mouse' || e.button !== 0) return;
        drag.current = { y: e.clientY, top: e.currentTarget.scrollTop, moved: false };
      }}
      onPointerMove={(e) => {
        if (!drag.current) return;
        if (e.buttons === 0) return endDrag();
        const distance = e.clientY - drag.current.y;
        if (!drag.current.moved) {
          if (Math.abs(distance) < 4) return;
          drag.current.moved = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          e.currentTarget.style.scrollSnapType = 'none';
        }
        e.currentTarget.scrollTop = drag.current.top - distance;
      }}
      onPointerUp={(e) => {
        // A press without movement picks the row under the pointer.
        if (drag.current && !drag.current.moved) {
          const row = (e.target as HTMLElement).closest<HTMLElement>('[data-row]');
          if (row) turnTo(Number(row.dataset.row));
        }
        endDrag();
      }}
      onPointerCancel={endDrag}
      onClick={(e) => {
        if ((e.nativeEvent as PointerEvent).pointerType === 'mouse') return;
        const row = (e.target as HTMLElement).closest<HTMLElement>('[data-row]');
        if (row) turnTo(Number(row.dataset.row));
      }}
      style={{ height: WHEEL_ROW * VISIBLE_ROWS, paddingBlock: WHEEL_ROW * ((VISIBLE_ROWS - 1) / 2) }}
      className={`amta-wheel no-scrollbar relative cursor-pointer snap-y snap-mandatory overflow-y-scroll overscroll-contain rounded-xl select-none focus-visible:outline-2 focus-visible:outline-sage ${className}`}
    >
      {Array.from({ length: rows }, (_, row) => (
        <div
          key={row}
          data-row={row}
          aria-hidden="true"
          style={{ height: WHEEL_ROW }}
          className="amta-wheel-row flex snap-center items-center justify-center text-xl font-medium text-ink tabular-nums"
        >
          {options[row % count].label}
        </div>
      ))}
    </div>
  );
};
