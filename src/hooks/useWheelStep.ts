import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';

/** Scroll distance for one step. A mouse notch is about 100; touchpads send many small deltas. */
const STEP_DISTANCE = 50;
/** Minimum time between steps, so one flick does not race through everything. */
const STEP_INTERVAL = 180;
/** A pause this long starts a new gesture and drops any leftover distance. */
const GESTURE_GAP = 250;
const PIXELS_PER_LINE = 33;

/** Turns vertical wheel movement over an element into single steps: 1 = down, -1 = up. */
export function useWheelStep(
  ref: RefObject<HTMLElement | null>,
  onStep: (direction: 1 | -1) => void
): void {
  const latest = useRef(onStep);
  latest.current = onStep;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let distance = 0;
    let lastEventAt = 0;
    let lastStepAt = 0;

    const onWheel = (e: WheelEvent) => {
      // Ctrl+wheel is browser zoom; dialogs opened from inside the element scroll normally.
      if (e.ctrlKey || e.deltaY === 0 || (e.target as HTMLElement).closest('.fixed')) return;
      e.preventDefault();
      const delta = e.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? e.deltaY : e.deltaY * PIXELS_PER_LINE;
      const reversed = Math.sign(delta) !== Math.sign(distance);
      if (reversed || e.timeStamp - lastEventAt > GESTURE_GAP) distance = 0;
      lastEventAt = e.timeStamp;
      if (e.timeStamp - lastStepAt < STEP_INTERVAL) return;
      distance += delta;
      if (Math.abs(distance) < STEP_DISTANCE) return;
      lastStepAt = e.timeStamp;
      latest.current(distance > 0 ? 1 : -1);
      distance = 0;
    };

    // React attaches wheel listeners as passive, which cannot stop the page from scrolling.
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [ref]);
}
