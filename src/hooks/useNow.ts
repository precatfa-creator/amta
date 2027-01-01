import { useEffect, useState } from 'react';

/** Current time that refreshes on every whole `stepMs`, so that separate countdowns tick together. */
export function useNow(stepMs: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    let timer = 0;
    const schedule = () => {
      timer = window.setTimeout(tick, stepMs - (Date.now() % stepMs));
    };
    const tick = () => {
      setNow(Date.now());
      schedule();
    };
    // Timers are paused in background tabs, so catch up as soon as the page is visible again.
    const onVisible = () => {
      if (document.visibilityState === 'visible') setNow(Date.now());
    };
    schedule();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [stepMs]);
  return now;
}
