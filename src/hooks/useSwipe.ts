import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';

const COMMIT_DISTANCE = 56;
const AXIS_LOCK_DISTANCE = 10;

interface SwipeOptions {
  rtl: boolean;
  /** 1 = forward in time, -1 = back. */
  onSwipe: (direction: 1 | -1) => void;
  /** Return true to ignore the gesture, e.g. while an event is being dragged. */
  isBlocked?: () => boolean;
  /** Return true to leave a touch alone from the start. */
  ignoreStart?: (e: TouchEvent) => boolean;
  /** Move the element with the finger. On by default. */
  follow?: boolean;
}

/** Horizontal swipe on touch screens. The element should have `touch-action: pan-y`. */
export function useSwipe(ref: RefObject<HTMLElement | null>, options: SwipeOptions): void {
  const latest = useRef(options);
  latest.current = options;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let origin: { x: number; y: number } | null = null;
    let horizontal = false;
    const follows = latest.current.follow !== false;
    // Lets an outer swipe area see that this one handles its own touches.
    el.dataset.swipeArea = '';

    const reset = () => {
      origin = null;
      horizontal = false;
      if (!follows) return;
      el.style.transition = 'transform 160ms ease-out';
      el.style.transform = '';
    };
    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return reset();
      if (latest.current.ignoreStart?.(e)) return;
      origin = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      horizontal = false;
      if (follows) el.style.transition = '';
    };
    const onMove = (e: TouchEvent) => {
      if (!origin) return;
      if (latest.current.isBlocked?.()) return reset();
      const dx = e.touches[0].clientX - origin.x;
      const dy = e.touches[0].clientY - origin.y;
      if (!horizontal) {
        if (Math.abs(dy) > AXIS_LOCK_DISTANCE && Math.abs(dy) >= Math.abs(dx)) {
          origin = null;
          return;
        }
        if (Math.abs(dx) < AXIS_LOCK_DISTANCE) return;
        horizontal = true;
      }
      if (follows) el.style.transform = `translateX(${dx * 0.35}px)`;
    };
    const onEnd = (e: TouchEvent) => {
      const dx = origin && horizontal ? e.changedTouches[0].clientX - origin.x : 0;
      reset();
      if (Math.abs(dx) < COMMIT_DISTANCE) return;
      const towardsStart = dx > 0;
      latest.current.onSwipe(towardsStart === latest.current.rtl ? 1 : -1);
    };

    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: true });
    el.addEventListener('touchend', onEnd);
    el.addEventListener('touchcancel', reset);
    return () => {
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', reset);
    };
  }, [ref]);
}
