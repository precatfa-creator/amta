import { registerSW } from 'virtual:pwa-register';

const CHECK_EVERY_MS = 60_000;
const RETRY_MS = 2_000;
/** Nobody should see the page reload under their finger. */
const IDLE_MS = 4_000;

const TYPED_TEXT = 'textarea, input:not([type=checkbox], [type=radio], [type=range], [type=file], [type=hidden])';

/** A reload would lose typed text, an open window, or a chat. */
const hasUnfinishedWork = (): boolean =>
  document.querySelector('[role=dialog], [data-keep-page]') !== null ||
  Array.from(document.querySelectorAll<HTMLInputElement>(TYPED_TEXT)).some((field) => field.value !== '');

/**
 * Keeps the installed app on the newest version without a button or a cleared cache: looks for a new
 * version every minute and whenever the app comes back to the screen, then switches to it as soon as
 * nothing would be lost.
 */
export function keepAppUpdated(): void {
  if (!('serviceWorker' in navigator)) return;

  let registration: ServiceWorkerRegistration | undefined;
  let newVersionRuns = false;
  let lastTouch = 0;
  let retryTimer: number | undefined;
  // The very first install also takes control of the page, and is not an update.
  let hadVersion = navigator.serviceWorker.controller !== null;

  const applyWhenSafe = () => {
    window.clearTimeout(retryTimer);
    const waiting = registration?.waiting;
    if (!waiting && !newVersionRuns) return;

    const isIdle = document.hidden || Date.now() - lastTouch > IDLE_MS;
    if (!isIdle || hasUnfinishedWork()) {
      retryTimer = window.setTimeout(applyWhenSafe, RETRY_MS);
    } else if (newVersionRuns) {
      window.location.reload();
    } else {
      waiting?.postMessage({ type: 'SKIP_WAITING' });
    }
  };

  const check = () => {
    if (document.hidden || !navigator.onLine) return;
    registration?.update().catch(() => {});
    applyWhenSafe();
  };

  for (const event of ['pointerdown', 'keydown', 'wheel', 'touchmove']) {
    window.addEventListener(event, () => (lastTouch = Date.now()), { capture: true, passive: true });
  }

  // Also fires in other open tabs, which then reload on their own terms.
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    newVersionRuns = hadVersion;
    hadVersion = true;
    applyWhenSafe();
  });

  // A page that is still on the old version cannot load parts that only the old version had.
  window.addEventListener('vite:preloadError', () => {
    if (newVersionRuns) window.location.reload();
  });

  registerSW({
    immediate: true,
    onNeedRefresh: applyWhenSafe,
    onRegisteredSW: (_url, registered) => {
      registration = registered;
      applyWhenSafe();
      window.setInterval(check, CHECK_EVERY_MS);
      document.addEventListener('visibilitychange', check);
      window.addEventListener('online', check);
    },
  });
}
