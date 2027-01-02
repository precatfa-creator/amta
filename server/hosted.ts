import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Express } from 'express';
import { endSession, exclusive, getAccountStore, readSession, startSession } from './accounts.ts';
import { createApp } from './app.ts';
import { callDatabase, changePassword, checkPassword, isDatabaseConfigured } from './database.ts';
import { runReminderTick } from './notifications/service.ts';
import { withStore } from './store.ts';

const MAX_TRIES = 10;
const MAX_LOGIN_BYTES = 10_000;
/** These change nothing, so they need no saving. The first two wait on Gemini for seconds and must not block others. */
const READ_ONLY_PATHS = new Set(['/api/assistant', '/api/parse', '/api/changes']);

const app = createApp();

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

async function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  let text = '';
  for await (const chunk of req) {
    text += chunk;
    if (text.length > MAX_LOGIN_BYTES) return {};
  }
  try {
    return (JSON.parse(text) as Record<string, unknown>) ?? {};
  } catch {
    return {};
  }
}

const asText = (value: unknown) => (typeof value === 'string' ? value : '');

/** Vercel sets x-real-ip itself. Anywhere else a visitor could make it up. */
const getAddress = (req: IncomingMessage) =>
  (process.env.VERCEL && asText(req.headers['x-real-ip'])) || req.socket.remoteAddress || 'unknown';

/**
 * Loads an account, runs the change and saves it. When another instance saved first,
 * everything is done again with its data, so the change must be safe to repeat.
 */
async function change<T>(accountId: string, run: () => Promise<T>, beforeRetry?: () => void): Promise<T> {
  const store = getAccountStore(accountId);
  return exclusive(accountId, () =>
    withStore(store, async () => {
      for (let attempt = 0; attempt < MAX_TRIES; attempt++) {
        if (attempt > 0) {
          beforeRetry?.();
          // A random pause keeps two instances from colliding again and again.
          await new Promise((done) => setTimeout(done, Math.random() * 60 * attempt));
        }
        await store.pull();
        const result = await run();
        if (await store.flush()) return result;
      }
      throw new Error('Could not save the change after several tries.');
    })
  );
}

/** Runs the app but holds its reply back. Call the result to send it. */
function holdReply(target: Express, req: IncomingMessage, res: ServerResponse): Promise<() => void> {
  return new Promise((resolve) => {
    res.end = ((...args: Parameters<ServerResponse['end']>) => {
      delete (res as Partial<ServerResponse>).end;
      resolve(() => res.end(...args));
      return res;
    }) as ServerResponse['end'];
    target(req as never, res as never);
  });
}

async function logIn(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const body = await readBody(req);
  const email = asText(body.email).trim();
  const password = asText(body.password);
  if (!email || !password) return sendJson(res, 401, { error: 'INVALID_LOGIN' });
  if (!(await callDatabase<boolean>('amta_login_allowed', { address: getAddress(req) }))) {
    return sendJson(res, 429, { error: 'TOO_MANY_TRIES' });
  }
  const account = await checkPassword(email, password);
  if (typeof account === 'string') return sendJson(res, 401, { error: account });

  const store = getAccountStore(account.id);
  await change(account.id, async () => {
    store.updateProfile({ email: account.email });
    store.addAuditLog('auth.login_success');
  });
  startSession(res, account.id);
  sendJson(res, 200, { ok: true });
}

async function setPassword(accountId: string, req: IncomingMessage, res: ServerResponse): Promise<void> {
  const body = await readBody(req);
  if (!(await callDatabase<boolean>('amta_login_allowed', { address: getAddress(req) }))) {
    return sendJson(res, 429, { error: 'TOO_MANY_TRIES' });
  }
  const store = getAccountStore(accountId);
  const account = await checkPassword(store.getAll().profile.email, asText(body.current));
  // 400, because 401 would tell the app that the session itself has ended.
  if (typeof account === 'string' || account.id !== accountId) {
    return sendJson(res, 400, { error: 'INVALID_LOGIN' });
  }
  const problem = await changePassword(account, asText(body.next));
  if (problem) return sendJson(res, 400, { error: problem });
  await change(accountId, async () => {
    store.endSessions();
    store.addAuditLog('auth.password_changed');
  });
  startSession(res, accountId);
  sendJson(res, 200, { ok: true });
}

/** Called every minute by the database, which knows the secret. */
async function sendDueReminders(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const secret = asText(req.headers['x-amta-cron']);
  const accountIds = secret ? await callDatabase<string[] | null>('amta_cron_accounts', { secret }) : null;
  if (!accountIds) return sendJson(res, 401, { error: 'Not allowed' });
  const results = await Promise.allSettled(
    accountIds.map((id) =>
      change(id, async () => {
        getAccountStore(id).purgeExpiredTrash();
        await runReminderTick();
      })
    )
  );
  const failed = results.filter((r) => r.status === 'rejected');
  for (const { reason } of failed) console.error('[Amta reminders]', reason);
  sendJson(res, failed.length ? 500 : 200, { ok: failed.length === 0 });
}

async function handleApi(req: IncomingMessage, res: ServerResponse, path: string): Promise<void> {
  if (path === '/api/health') return sendJson(res, 200, { ok: true });
  // Live events need one lasting server. Without them the app refreshes when it is opened.
  if (path === '/api/events') {
    res.statusCode = 204;
    res.end();
    return;
  }
  if (!isDatabaseConfigured) return sendJson(res, 503, { error: 'The database is not configured yet.' });
  if (path === '/api/cron/tick') return sendDueReminders(req, res);
  if (path === '/api/auth/login' && req.method === 'POST') return logIn(req, res);

  const session = readSession(req);
  const store = session && getAccountStore(session.accountId);
  if (session && store) await exclusive(session.accountId, () => store.pull());
  const signedIn = Boolean(session?.isCurrent());

  if (path === '/api/auth/status') {
    return sendJson(res, 200, { protected: true, managedByEnv: true, mode: 'account', authenticated: signedIn });
  }
  if (!session || !store || !signedIn) {
    if (path === '/api/auth/logout') endSession(res);
    return sendJson(res, 401, { error: 'Log in first', locked: true });
  }
  if (path === '/api/auth/password' && req.method === 'POST') return setPassword(session.accountId, req, res);
  if (path.startsWith('/api/auth/') && path !== '/api/auth/logout') {
    return sendJson(res, 404, { error: 'Not found' });
  }

  if (READ_ONLY_PATHS.has(path)) {
    withStore(store, () => app(req as never, res as never));
    return;
  }

  const url = req.url;
  const reply = await change(
    session.accountId,
    () => holdReply(app, req, res),
    () => {
      for (const name of res.getHeaderNames()) res.removeHeader(name);
      res.statusCode = 200;
      delete (res as unknown as { json?: unknown }).json;
      Object.assign(req, { url, baseUrl: '' });
    }
  );
  if (path === '/api/auth/logout') endSession(res);
  reply();
}

/** Answers /api requests when accounts and data are in Supabase. Saves changes before the reply goes out. */
export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  try {
    await handleApi(req, res, (req.url ?? '/').split('?')[0]);
  } catch (err) {
    console.error('[Amta hosted]', err);
    if (!res.headersSent) {
      delete (res as Partial<ServerResponse>).end;
      sendJson(res, 503, { error: 'Could not reach the database. Try again.' });
    }
  }
}
