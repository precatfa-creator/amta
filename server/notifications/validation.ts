import { timeToMinutes } from '../../src/lib/timezone.ts';

/**
 * Known official browser Web Push service hostnames.
 * Using an allowlist prevents SSRF attacks where a malicious subscriber submits
 * an internal metadata or LAN endpoint URL.
 */
const EXACT_ALLOWED_PUSH_HOSTS = new Set([
  'fcm.googleapis.com',
  'android.googleapis.com',
  'updates.push.services.mozilla.com',
  'web.push.apple.com',
  'push.apple.com',
  'wns.windows.com',
  'notify.windows.com',
]);

const SUFFIX_ALLOWED_PUSH_HOSTS = [
  '.push.services.mozilla.com',
  '.notify.windows.com',
  '.push.apple.com',
  '.push.samsungosp.com',
];

const PRIVATE_HOST_RE =
  /^(localhost|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|169\.254\.\d+\.\d+|0\.0\.0\.0|\[?::1\]?|172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+)$/i;

export interface EndpointValidationResult {
  valid: boolean;
  reason?: string;
  host?: string;
}

export function validatePushEndpoint(endpoint: unknown): EndpointValidationResult {
  if (typeof endpoint !== 'string' || endpoint.trim().length === 0) {
    return { valid: false, reason: 'Missing push endpoint URL' };
  }
  if (endpoint.length > 2048) {
    return { valid: false, reason: 'Push endpoint URL is too long' };
  }

  let parsed: URL;
  try {
    parsed = new URL(endpoint.trim());
  } catch {
    return { valid: false, reason: 'Invalid push endpoint URL format' };
  }

  if (parsed.protocol !== 'https:') {
    return { valid: false, reason: 'Push endpoint must use HTTPS' };
  }

  const host = parsed.hostname.toLowerCase();
  if (!host || PRIVATE_HOST_RE.test(host) || host.endsWith('.local') || host.endsWith('.internal')) {
    return { valid: false, reason: 'Private or loopback push endpoints are not allowed' };
  }

  // Reject raw IP addresses
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(':')) {
    return { valid: false, reason: 'Raw IP push endpoints are not allowed' };
  }

  // Reject non-default ports
  if (parsed.port && parsed.port !== '443') {
    return { valid: false, reason: 'Non-standard push endpoint ports are not allowed' };
  }

  const allowed =
    EXACT_ALLOWED_PUSH_HOSTS.has(host) ||
    SUFFIX_ALLOWED_PUSH_HOSTS.some((suffix) => host.endsWith(suffix));

  if (!allowed) {
    return { valid: false, reason: `Push service host "${host}" is not in the allowlist` };
  }

  return { valid: true, host };
}

export function isValidPushKey(value: unknown, minLen = 16, maxLen = 256): boolean {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (trimmed.length < minLen || trimmed.length > maxLen) return false;
  // Base64URL or standard Base64 characters only
  return /^[A-Za-z0-9+/_-]+={0,2}$/.test(trimmed);
}

/**
 * Ensures deep links inside notifications stay strictly same-origin relative paths
 * to prevent open-redirect vulnerabilities.
 */
export function sanitizeNotificationUrl(input: unknown): string {
  if (typeof input !== 'string') return '/';
  const trimmed = input.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return '/';
  // Disallow control chars or backslashes that some browsers normalize to //
  if (trimmed.includes('\\') || /[\u0000-\u001f\u007f]/.test(trimmed)) return '/';
  return trimmed.slice(0, 500);
}

/**
 * Resolves a sanitized same-origin relative path to an absolute HTTPS/HTTP URL
 * for Declarative Web Push `navigate` fields when a public base URL is configured.
 * Falls back cleanly to the relative path when no valid origin is available.
 */
export function resolveAbsoluteNotificationUrl(
  relativePath: string,
  baseUrl?: string
): string {
  const safePath = sanitizeNotificationUrl(relativePath);
  const rawBase = baseUrl?.trim();
  if (!rawBase) return safePath;
  const withScheme = /^https?:\/\//i.test(rawBase) ? rawBase : `https://${rawBase}`;
  try {
    const parsedBase = new URL(withScheme);
    if (parsedBase.protocol !== 'https:' && parsedBase.protocol !== 'http:') {
      return safePath;
    }
    const resolved = new URL(safePath, parsedBase.origin);
    if (resolved.origin !== parsedBase.origin) return safePath;
    return resolved.toString();
  } catch {
    return safePath;
  }
}

/**
 * Exponential backoff delay for failed notification delivery jobs.
 * attempt=1 -> ~30s, attempt=2 -> ~2m, attempt=3 -> ~10m, attempt=4 -> ~30m (capped)
 */
export function computeBackoffMs(attempt: number, baseMs = 30_000, maxMs = 30 * 60_000): number {
  const safeAttempt = Math.max(1, Math.min(10, Math.floor(attempt)));
  const exp = Math.pow(3, safeAttempt - 1);
  return Math.min(maxMs, Math.round(baseMs * exp));
}

export interface ParsedDeviceInfo {
  browser: string;
  platform: string;
  deviceName: string;
}

/**
 * Generates a readable human-friendly device label for the multi-device manager.
 * NOTE: This is strictly for UI display — never used for capability/feature detection.
 */
export function parseDeviceInfo(userAgent?: string, explicitLabel?: string): ParsedDeviceInfo {
  const ua = userAgent || '';

  let platform = 'Unknown OS';
  if (/iPhone/i.test(ua)) platform = 'iOS';
  else if (/iPad/i.test(ua)) platform = 'iPadOS';
  else if (/Android/i.test(ua)) platform = 'Android';
  else if (/Mac OS X|Macintosh/i.test(ua)) platform = 'macOS';
  else if (/Windows/i.test(ua)) platform = 'Windows';
  else if (/CrOS/i.test(ua)) platform = 'ChromeOS';
  else if (/Linux/i.test(ua)) platform = 'Linux';

  let browser = 'Browser';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/Firefox\//i.test(ua) || /FxiOS/i.test(ua)) browser = 'Firefox';
  else if (/SamsungBrowser/i.test(ua)) browser = 'Samsung Internet';
  else if (/Chrome\//i.test(ua) || /CriOS/i.test(ua)) browser = 'Chrome';
  else if (/Safari\//i.test(ua)) browser = 'Safari';

  const cleanLabel =
    typeof explicitLabel === 'string' && explicitLabel.trim()
      ? explicitLabel.trim().slice(0, 80)
      : `${browser} on ${platform}`;

  return {
    browser,
    platform,
    deviceName: cleanLabel,
  };
}

export function isInsideQuietHours(nowMinutes: number, start: string, end: string): boolean {
  const s = timeToMinutes(start);
  const e = timeToMinutes(end);
  if (s === e) return false;
  if (s < e) {
    return nowMinutes >= s && nowMinutes < e;
  }
  // Wraps midnight (e.g., 22:30 -> 07:00)
  return nowMinutes >= s || nowMinutes < e;
}

export function getNotificationUrgency(
  priority: string | undefined,
  kind: string | undefined
): 'very-low' | 'low' | 'normal' | 'high' {
  // Phones in deep sleep hold back anything below high, and a late reminder is useless.
  if (priority === 'high' || kind === 'conflict' || kind === 'reminder') return 'high';
  if (kind === 'morning_summary' || kind === 'evening_summary') return 'low';
  if (priority === 'low') return 'low';
  return 'normal';
}

export function buildPushTopic(kind: string, itemId?: string | null, fallbackId?: string): string {
  // RFC 8030 Topic header must be <= 32 chars of URL-safe base64 characters
  const raw = itemId ? `amta-${kind}-${itemId}` : `amta-${kind}-${fallbackId || 'gen'}`;
  return raw.replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 32);
}

/**
 * Masks sensitive event titles/details for lock-screen privacy mode while keeping
 * the reminder actionable.
 */
export function applyPrivacyRedaction(
  title: string,
  body: string,
  lang: 'en' | 'ar',
  hideSensitive: boolean
): { title: string; body: string } {
  if (!hideSensitive) return { title, body };
  return {
    title: lang === 'ar' ? 'تذكير من أمتى' : 'Amta reminder',
    body: lang === 'ar' ? 'افتح التطبيق لعرض التفاصيل.' : 'Open Amta to view details.',
  };
}
