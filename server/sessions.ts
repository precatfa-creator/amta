import crypto from 'node:crypto';

const LIFETIME_MS = 30 * 86_400_000;
export const SESSION_SECONDS = LIFETIME_MS / 1000;

const sign = (payload: string, secret: string) =>
  crypto.createHmac('sha256', secret).update(payload).digest('hex');

/** Signed instead of remembered, so any server instance can check it. The subject must not contain a dot. */
export function createSessionToken(subject: string, secret: string, nowMs = Date.now()): string {
  const payload = `${subject}.${nowMs + LIFETIME_MS}`;
  return `${payload}.${sign(payload, secret)}`;
}

/** Who the token was made for, or null when it is false, changed or too old. */
export function readSessionToken(token: string, secret: string, nowMs = Date.now()): string | null {
  const [subject, expires, signature] = token.split('.');
  if (!subject || !expires || !signature || !(Number(expires) > nowMs)) return null;
  const expected = Buffer.from(sign(`${subject}.${expires}`, secret));
  const given = Buffer.from(signature);
  return given.length === expected.length && crypto.timingSafeEqual(given, expected) ? subject : null;
}
