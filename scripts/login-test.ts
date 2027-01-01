/**
 * Runs the app the way it works online, with login and profile, but against a stand-in for Supabase
 * that lives in memory. Nothing reaches the real accounts, and everything is gone when it stops.
 *
 * Run it with `npm run dev:login`.
 */
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

const PORT = 3100;
const TEST_ACCOUNT = { id: '00000000-0000-4000-8000-000000000001', email: 'test@amta.test', password: 'amta-test-123' };
const SECRET_KEY = 'sb_secret_login_test';

interface StoredItem {
  id: string;
}
const saved = {
  rev: 0,
  resetRev: 0,
  state: null as unknown,
  items: new Map<string, { rev: number; data: StoredItem }>(),
};

type Reply = { status?: number; body: unknown };

/** The same answers as Supabase login and the functions in supabase/migrations. */
const handlers: Partial<Record<string, (args: any) => Reply>> = {
  '/auth/v1/token': ({ email, password }) =>
    String(email).toLowerCase() === TEST_ACCOUNT.email && password === TEST_ACCOUNT.password
      ? { body: { access_token: 'test', user: { id: TEST_ACCOUNT.id, email: TEST_ACCOUNT.email } } }
      : { status: 400, body: { error_code: 'invalid_credentials' } },
  '/auth/v1/user': ({ password }) => {
    if (String(password).length < 8) {
      return { status: 422, body: { msg: 'Password should be at least 8 characters.' } };
    }
    TEST_ACCOUNT.password = password;
    return { body: {} };
  },
  '/rest/v1/rpc/amta_login_allowed': () => ({ body: true }),
  '/rest/v1/rpc/amta_pull': ({ since }) => {
    if (saved.rev === 0) return { body: { rev: 0, full: true, state: null, items: [] } };
    if (saved.rev === since) return { body: { rev: saved.rev, unchanged: true } };
    const full = since < saved.resetRev;
    const items = [...saved.items.values()].filter((item) => full || item.rev > since).map((item) => item.data);
    return { body: { rev: saved.rev, full, state: saved.state, items } };
  },
  '/rest/v1/rpc/amta_push': ({ expected, new_state, upserts, removed }) => {
    if (expected !== saved.rev) return { body: { ok: false } };
    saved.rev += 1;
    saved.state = new_state;
    for (const data of upserts as StoredItem[]) saved.items.set(data.id, { rev: saved.rev, data });
    for (const id of removed as string[]) saved.items.delete(id);
    if (removed.length > 0) saved.resetRev = saved.rev;
    return { body: { ok: true, rev: saved.rev } };
  },
};

const standIn = http.createServer(async (req, res) => {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  const handler = handlers[req.url!.split('?')[0]];
  const { status = 200, body } =
    handler && req.headers.apikey === SECRET_KEY
      ? handler(JSON.parse(Buffer.concat(chunks).toString() || '{}'))
      : { status: 404, body: {} };
  res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
});

standIn.listen(0, '127.0.0.1', async () => {
  // Set before the server loads, so that it wins over .env and never touches the real database.
  Object.assign(process.env, {
    SUPABASE_URL: `http://127.0.0.1:${(standIn.address() as { port: number }).port}`,
    SUPABASE_SECRET_KEY: SECRET_KEY,
    GEMINI_API_KEY: '',
    AMTA_DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'amta-login-test-')),
    NODE_ENV: 'production',
    PORT: String(PORT),
  });
  await import('../server.ts');
  console.log(`Test login: ${TEST_ACCOUNT.email} / ${TEST_ACCOUNT.password}`);
  for (const address of Object.values(os.networkInterfaces()).flat()) {
    if (address?.family === 'IPv4' && address.address.startsWith('192.168.')) {
      console.log(`From a phone on the same Wi-Fi: http://${address.address}:${PORT}`);
    }
  }
});
