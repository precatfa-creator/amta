import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createSessionToken, readSessionToken, SESSION_SECONDS } from './sessions.ts';
import { AmtaStore } from './store.ts';

const COOKIE = 'amta_session';

interface AccountStore {
  store: AmtaStore;
  queue: Promise<unknown>;
}
const accounts = new Map<string, AccountStore>();

function getAccount(id: string): AccountStore {
  let account = accounts.get(id);
  if (!account) {
    account = { store: new AmtaStore(id), queue: Promise.resolve() };
    accounts.set(id, account);
  }
  return account;
}

export const getAccountStore = (id: string): AmtaStore => getAccount(id).store;

/** One request at a time may change an account's copy in memory. */
export function exclusive<T>(id: string, run: () => Promise<T>): Promise<T> {
  const account = getAccount(id);
  const result = account.queue.then(run);
  account.queue = result.catch(() => {});
  return result;
}

const signingKey = () => process.env.SUPABASE_SECRET_KEY ?? '';

/** Changes when the account's session secret does, which ends its earlier sessions. */
const stamp = (store: AmtaStore) =>
  crypto.createHash('sha256').update(store.getAll().auth.sessionSecret).digest('hex').slice(0, 16);

// Browsers only keep Secure cookies on https and localhost, and a local server may be opened by address.
const cookie = (value: string, seconds: number) =>
  `${COOKIE}=${value}; Path=/; Max-Age=${seconds}; HttpOnly; SameSite=Lax${process.env.VERCEL ? '; Secure' : ''}`;

export function startSession(res: ServerResponse, id: string): void {
  const token = createSessionToken(`${id}:${stamp(getAccountStore(id))}`, signingKey());
  res.setHeader('Set-Cookie', cookie(token, SESSION_SECONDS));
}

export function endSession(res: ServerResponse): void {
  res.setHeader('Set-Cookie', cookie('', 0));
}

export interface Session {
  accountId: string;
  /** Call after loading the account: false when its sessions were ended, e.g. by a new password. */
  isCurrent(): boolean;
}

export function readSession(req: IncomingMessage): Session | null {
  const token = (req.headers.cookie ?? '')
    .split(/;\s*/)
    .find((part) => part.startsWith(`${COOKIE}=`))
    ?.slice(COOKIE.length + 1);
  const subject = token ? readSessionToken(token, signingKey()) : null;
  if (!subject) return null;
  const [accountId, sessionStamp] = subject.split(':');
  return { accountId, isCurrent: () => stamp(getAccountStore(accountId)) === sessionStamp };
}
