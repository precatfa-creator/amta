import React, { useRef } from 'react';
import { useSwipe } from '../hooks/useSwipe';

interface SwipeablePageProps {
  rtl: boolean;
  /** 1 = next page, -1 = previous. */
  onSwipe: (direction: 1 | -1) => void;
  className?: string;
  children: React.ReactNode;
}

/** Keeps the browser's own back gesture, which starts at the screen edge. */
const EDGE_GUARD = 24;

/** True when something under the finger already uses sideways movement. */
function usesSidewaysTouch(target: EventTarget | null, page: HTMLElement): boolean {
  let el = target as Element | null;
  if (el?.closest('.fixed, [role="dialog"], input, textarea, select')) return true;
  for (; el && el !== page; el = el.parentElement) {
    if (el instanceof HTMLElement && el.dataset.swipeArea !== undefined) return true;
    const style = getComputedStyle(el);
    if (style.touchAction === 'none') return true;
    if (/auto|scroll/.test(style.overflowX) && el.scrollWidth > el.clientWidth + 1) return true;
  }
  return false;
}

/** The main page area. On phones, swiping it sideways moves to the next or previous page. */
export const SwipeablePage: React.FC<SwipeablePageProps> = ({ rtl, onSwipe, className = '', children }) => {
  const ref = useRef<HTMLElement>(null);
  useSwipe(ref, {
    rtl,
    onSwipe,
    follow: false,
    ignoreStart: (e) => {
      const { clientX } = e.touches[0];
      return (
        window.matchMedia('(min-width: 768px)').matches ||
        clientX < EDGE_GUARD ||
        clientX > window.innerWidth - EDGE_GUARD ||
        usesSidewaysTouch(e.target, ref.current!)
      );
    },
  });

  return (
    <main ref={ref} className={`max-md:touch-pan-y max-md:touch-pinch-zoom ${className}`}>
      {children}
    </main>
  );
};
