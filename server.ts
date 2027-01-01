import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { createApp } from './server/app.ts';
import { HOSTED } from './server/database.ts';
import { startReminderScheduler } from './server/push.ts';
import { SECURITY_HEADERS } from './server/securityHeaders.ts';
import { store } from './server/store.ts';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

/** The same accounts and data as the site on Vercel, which also sends the reminders. */
async function createHostedApp(): Promise<express.Express> {
  const { default: handleApi } = await import('./server/hosted.ts');
  const app = express();
  app.use((req, res, next) => {
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(name, value);
    if (req.url.startsWith('/api/')) void handleApi(req, res);
    else next();
  });
  return app;
}

async function startServer() {
  const app = HOSTED ? await createHostedApp() : createApp();

  if (!HOSTED) {
    store.purgeExpiredTrash();
    setInterval(() => store.purgeExpiredTrash(), 60 * 60_000).unref();

    // Start backend Web Push / reminder scheduler
    startReminderScheduler();
  }

  if (!isProduction) {
    // Vite 8's built-in /@vite/client opens an HMR WebSocket to port 24678 even when hmr: false.
    // Since HMR is disabled in this environment, serve a minimal no-WebSocket client shim that
    // preserves CSS injection (updateStyle/removeStyle) and module hot context APIs cleanly.
    app.get('/@vite/client', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.send(`
const sheets = new Map();
export function updateStyle(id, content) {
  let style = sheets.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    document.head.appendChild(style);
    sheets.set(id, style);
  }
  style.textContent = content;
}
export function removeStyle(id) {
  const style = sheets.get(id);
  if (style) {
    document.head.removeChild(style);
    sheets.delete(id);
  }
}
export function injectQuery(url, queryToInject) {
  if (typeof url !== 'string' || !url.startsWith('.')) return url;
  const idx = url.indexOf('?');
  if (idx === -1) return url + '?' + queryToInject;
  return url + '&' + queryToInject;
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export class ErrorOverlay extends HTMLElement {}
`);
    });

    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Amta server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Amta server:', err);
  process.exit(1);
});
