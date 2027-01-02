let sessionToken: string | null = null;

const DEVICE_ID_KEY = 'amta-device-id';

export function setSessionToken(token: string | null): void {
  sessionToken = token;
}

export function getSessionToken(): string | null {
  return sessionToken;
}

/**
 * Returns a stable, non-sensitive client installation identifier used solely
 * to label and reconcile push notification devices across reloads.
 * Never used for authentication or authorization.
 */
export function getClientDeviceId(): string {
  if (typeof window === 'undefined') return '';
  try {
    let existing = window.localStorage.getItem(DEVICE_ID_KEY);
    if (!existing) {
      existing =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? `web-${crypto.randomUUID()}`
          : `web-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      window.localStorage.setItem(DEVICE_ID_KEY, existing);
    }
    return existing;
  } catch {
    return '';
  }
}

let startedWrites = 0;
let activeWrites = 0;

/** Lets a background refresh notice that something was being saved at the same time. */
export const getWriteActivity = () => ({ started: startedWrites, active: activeWrites });

export async function apiFetch<T = unknown>(path: string, options: RequestInit = {}): Promise<T> {
  if ((options.method ?? 'GET') === 'GET') return send<T>(path, options);
  startedWrites += 1;
  activeWrites += 1;
  try {
    return await send<T>(path, options);
  } finally {
    activeWrites -= 1;
  }
}

async function send<T = unknown>(
  path: string,
  options: RequestInit
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (sessionToken) {
    headers.set('Authorization', `Bearer ${sessionToken}`);
  }
  const deviceId = getClientDeviceId();
  if (deviceId) {
    headers.set('X-Amta-Device-Id', deviceId);
  }

  const res = await fetch(path, { ...options, headers });
  if (!res.ok) {
    let errMsg = `Request failed (${res.status})`;
    try {
      const json = (await res.json()) as { error?: string; locked?: boolean };
      if (json.error) errMsg = json.error;
      const err = new Error(errMsg) as Error & { status?: number; locked?: boolean };
      err.status = res.status;
      err.locked = Boolean(json.locked);
      if (err.locked) window.dispatchEvent(new Event('amta-locked'));
      throw err;
    } catch (e) {
      if ((e as { status?: number }).status) throw e;
      const err = new Error(errMsg) as Error & { status?: number };
      err.status = res.status;
      throw err;
    }
  }
  return (await res.json()) as T;
}
