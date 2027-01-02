import { useEffect, useRef, type RefObject } from 'react';
import { apiFetch, getWriteActivity } from '../lib/api';

const CHECK_EVERY_MS = 20_000;
/** Coming back to a window fires several events at once. */
const MIN_GAP_MS = 2_000;

interface LiveRefreshOptions<T> {
  enabled: boolean;
  /** Version of the data on screen. Whoever loads data sets it. */
  versionRef: RefObject<string | null>;
  /** Sends changes made offline. False when some are still waiting. */
  sendPending: () => Promise<boolean>;
  onData: (data: T) => void;
}

/**
 * Shows changes made on another device: asks for the data version every few seconds while the app is on
 * screen, and downloads the data only when that version is new.
 */
export function useLiveRefresh<T extends { dataVersion: string }>(options: LiveRefreshOptions<T>): void {
  const latest = useRef(options);
  latest.current = options;
  const { enabled } = options;

  useEffect(() => {
    if (!enabled) return;
    let isActive = true;
    let isChecking = false;
    let lastCheck = Date.now();

    const check = async () => {
      if (isChecking || document.visibilityState !== 'visible' || !navigator.onLine) return;
      if (Date.now() - lastCheck < MIN_GAP_MS) return;
      isChecking = true;
      lastCheck = Date.now();
      try {
        if (!(await latest.current.sendPending())) return;
        const before = getWriteActivity();
        const { dataVersion } = await apiFetch<{ dataVersion: string }>('/api/changes');
        if (dataVersion === latest.current.versionRef.current) return;
        const data = await apiFetch<T>('/api/bootstrap');
        // A change made here meanwhile may be missing from this data. The next check brings both.
        const after = getWriteActivity();
        if (!isActive || after.active > 0 || after.started !== before.started || before.active > 0) return;
        latest.current.versionRef.current = data.dataVersion;
        latest.current.onData(data);
      } catch {
        // Offline or locked: what is on screen stays.
      } finally {
        isChecking = false;
      }
    };

    const timer = window.setInterval(check, CHECK_EVERY_MS);
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    return () => {
      isActive = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('focus', check);
    };
  }, [enabled]);
}
