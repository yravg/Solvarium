// Local signed-in Solvarium for the aside write-defect checks: the built app from dist/ plus the API on a throwaway in-memory
// database, one org with one editor. Prints {"base","session","org"} on stdout once listening. Not a test by itself.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openTestDb } from '../../server/db/index.mjs';
import { createApp } from '../../server/index.mjs';
import { memoryMailer } from '../../server/auth.mjs';

const DIST = fileURLToPath(new URL('../dist/', import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.sm': 'text/plain', '.wasm': 'application/wasm' };
export async function startSignedIn(port = 0) {
  const mailer = memoryMailer(), db = await openTestDb(), api = createApp({ db, mailer });
  const srv = createServer(async (req, res) => {
    const path = new URL(req.url, 'http://x').pathname;
    if (path.startsWith('/api/')) return api(req, res);
    const file = normalize(join(DIST, path === '/' ? 'index.html' : path));
    if (!file.startsWith(DIST)) { res.writeHead(403); return res.end(); }
    try { const body = await readFile(file); res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' }); res.end(body); } catch { res.writeHead(404); res.end(); }
  });
  await new Promise(r => srv.listen(port, '127.0.0.1', r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  const call = async (method, path, body, session) => {
    const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(session ? { authorization: 'Bearer ' + session } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { body: await res.json().catch(() => null), cookie: res.headers.get('set-cookie') || '' };
  };
  await call('POST', '/api/auth/link', { email: 'tester@example.com' });
  const m = [...mailer.outbox].reverse().find(x => x.to === 'tester@example.com');
  const session = (/sm_session=([^;]+)/.exec((await call('POST', '/api/auth/signin', { token: /signin=([\w-]+)/.exec(m.text)[1], name: 'tester' })).cookie) || [])[1];
  const org = (await call('POST', '/api/orgs', { name: 'Test Org' }, session)).body.id;
  return { srv, base, session, org, call };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const s = await startSignedIn(Number(process.env.PORT) || 0);
  console.log(JSON.stringify({ base: s.base, session: s.session, org: s.org }));
}
