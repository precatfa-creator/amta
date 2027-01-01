/** Writes the finished site and its one API function in the layout Vercel deploys as is. */
import fs from 'node:fs';
import { build } from 'esbuild';
import { SECURITY_HEADERS } from '../server/securityHeaders.ts';

const OUT = '.vercel/output';
const FUNCTION = `${OUT}/functions/api.func`;
const writeJson = (file: string, value: unknown) => fs.writeFileSync(file, JSON.stringify(value, null, 2));

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(FUNCTION, { recursive: true });
fs.cpSync('dist', `${OUT}/static`, { recursive: true });

await build({
  entryPoints: ['server/hosted.ts'],
  outfile: `${FUNCTION}/index.mjs`,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  // Lets bundled CommonJS packages load Node's own modules.
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
});

writeJson(`${FUNCTION}/.vc-config.json`, {
  runtime: 'nodejs22.x',
  handler: 'index.mjs',
  launcherType: 'Nodejs',
  shouldAddHelpers: false,
  maxDuration: 60,
  // London, next to the database.
  regions: ['lhr1'],
});

writeJson(`${OUT}/config.json`, {
  version: 3,
  routes: [
    { src: '/(.*)', headers: SECURITY_HEADERS, continue: true },
    { src: '/assets/(.*)', headers: { 'Cache-Control': 'public, max-age=31536000, immutable' }, continue: true },
    { src: '/api(?:/.*)?', dest: '/api' },
    { handle: 'filesystem' },
    { src: '/(.*)', dest: '/index.html' },
  ],
});
