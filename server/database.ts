const url = process.env.SUPABASE_URL?.trim().replace(/\/+$/, '');
const secretKey = process.env.SUPABASE_SECRET_KEY?.trim();

export const isDatabaseConfigured = Boolean(url && secretKey);

/** People log in with their Supabase account and everything is stored there, not in a local file. */
export const HOSTED = Boolean(process.env.VERCEL) || isDatabaseConfigured;

async function request(path: string, method: string, body: unknown, accessToken?: string): Promise<Response> {
  if (!url || !secretKey) throw new Error('SUPABASE_URL or SUPABASE_SECRET_KEY is missing.');
  const headers: Record<string, string> = { 'Content-Type': 'application/json', apikey: secretKey };
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  // Older service_role keys are JWTs and go here too. New secret keys are refused here.
  else if (secretKey.startsWith('eyJ')) headers.Authorization = `Bearer ${secretKey}`;
  return fetch(url + path, {
    method,
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
}

export async function callDatabase<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const res = await request(`/rest/v1/rpc/${name}`, 'POST', args);
  if (!res.ok) throw new Error(`Database ${name} failed (${res.status}): ${(await res.text()).slice(0, 300)}`);
  return (await res.json()) as T;
}

export interface Account {
  id: string;
  email: string;
  accessToken: string;
}

/** The account when the password is right, otherwise why not. */
export async function checkPassword(
  email: string,
  password: string
): Promise<Account | 'INVALID_LOGIN' | 'EMAIL_NOT_CONFIRMED'> {
  const res = await request('/auth/v1/token?grant_type=password', 'POST', { email, password });
  const reply = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    user?: { id: string; email?: string };
    error_code?: string;
  };
  if (res.ok && reply.access_token && reply.user) {
    return { id: reply.user.id, email: reply.user.email ?? email, accessToken: reply.access_token };
  }
  if (reply.error_code === 'email_not_confirmed') return 'EMAIL_NOT_CONFIRMED';
  if (res.status === 400) return 'INVALID_LOGIN';
  throw new Error(`Login failed (${res.status}): ${reply.error_code ?? 'unknown'}`);
}

/** Null when it worked, otherwise Supabase's reason, e.g. that the password is too weak. */
export async function changePassword(account: Account, password: string): Promise<string | null> {
  const res = await request('/auth/v1/user', 'PUT', { password }, account.accessToken);
  if (res.ok) return null;
  const reply = (await res.json().catch(() => ({}))) as { msg?: string };
  return reply.msg ?? `Could not change the password (${res.status}).`;
}
