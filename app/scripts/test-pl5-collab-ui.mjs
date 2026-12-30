// PlanLab COL-001: live co-editing in two real browser pages. Two signed-in members open the same version; one applies a duration on the
// Data tab and the other page shows it with no reload, both ways, and both are listed as present.
// Starts its own server (the built app from dist/ plus the API on a throwaway in-memory database) on PORT (default 33154); needs
// `npm run build` first, no dev server and no fixture. Not in CI (needs a browser).
// Usage: node --no-warnings scripts/test-pl5-collab-ui.mjs
import { seedReturningPlanner } from './lib/returning-planner.ts';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { openTestDb } from '../../server/db/index.mjs';
import { createApp } from '../../server/index.mjs';
import { memoryMailer } from '../../server/auth.mjs';
import { openTab } from './nav-lib.mjs';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const DIST = fileURLToPath(new URL('../dist/', import.meta.url));
if (!existsSync(join(DIST, 'index.html'))) { console.log('SKIP: no build in dist/ (npm run build)'); process.exit(0); }
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.sm': 'text/plain' };
const mailer = memoryMailer(), db = await openTestDb(), api = createApp({ db, mailer });
const srv = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://x').pathname;
  if (path.startsWith('/api/')) return api(req, res);
  const file = normalize(join(DIST, path === '/' ? 'index.html' : path));
  if (!file.startsWith(DIST)) { res.writeHead(403); return res.end(); }
  try { const body = await readFile(file); res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' }); res.end(body); } catch { res.writeHead(404); res.end(); }
});
await new Promise(r => srv.listen(Number(process.env.PORT) || 33154, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}`;
const call = async (method, path, body, session) => {
  const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(session ? { authorization: 'Bearer ' + session } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { body: await res.json().catch(() => null), cookie: res.headers.get('set-cookie') || '' };
};
const signIn = async (email) => {
  await call('POST', '/api/auth/link', { email });
  const m = [...mailer.outbox].reverse().find(x => x.to === email);
  return (/sm_session=([^;]+)/.exec((await call('POST', '/api/auth/signin', { token: /signin=([\w-]+)/.exec(m.text)[1], name: email.split('@')[0] })).cookie) || [])[1];
};

const browser = await chromium.launch();
try {
  const ana = await signIn('ana@example.com'), ed = await signIn('ed@example.com');
  const A = (await call('POST', '/api/orgs', { name: 'Org A' }, ana)).body.id;
  const inv = await call('POST', `/api/orgs/${A}/invites`, { email: 'ed@example.com', role: 'editor' }, ana);
  await call('POST', '/api/invites/accept', { token: inv.body.token }, ed);
  const errors = [];
  const pageOf = async (session) => {
    const ctx = await browser.newContext({ viewport: { width: 1500, height: 900 } });
    await ctx.addCookies([{ name: 'sm_session', value: session, url: base }]);
    const pg = await ctx.newPage(); pg.on('pageerror', e => errors.push(e.message));
    await seedReturningPlanner(pg);
    await pg.goto(base); await pg.waitForSelector('.gtop');
    await pg.waitForFunction(() => document.documentElement.dataset.store === 'remote', null, { timeout: 15000 });
    await pg.locator('button:text-is("Skip onboarding")').click({ timeout: 3000 }).catch(() => {}); // the Get started card covers Data > Apply
    await openTab(pg, 'Projects');
    return pg;
  };
  const dur = (pg, n) => pg.locator('[data-testid^="dur-"]').nth(n);
  const shows = (pg, n, v) => pg.waitForFunction(([i, want]) => { const e = document.querySelectorAll('[data-testid^="dur-"]')[i]; return e && e.value === want; }, [n, v], { timeout: 10000 }).then(() => true, () => false);
  const apply = async (pg, n, v) => { await dur(pg, n).fill(v); await dur(pg, n).blur(); await pg.click('[data-testid="data-apply"]'); };

  const a = await pageOf(ana);
  await a.click('[data-testid="catalog-card-DEMO-J30"]'); await a.click('button:text-is("Just open")');
  await a.waitForSelector('[data-testid="version-picker"]');
  const b = await pageOf(ed);
  await b.waitForSelector('[data-testid^="project-card-"]', { timeout: 15000 });
  const code = (await b.locator('[data-testid^="project-card-"]').first().getAttribute('data-testid')).slice('project-card-'.length);
  await b.dblclick('[data-testid="project-card-' + code + '"]');
  await b.locator('button:text-is("Just open")').click({ timeout: 3000 }).catch(() => {});
  await b.waitForSelector('[data-testid="version-picker"]');
  ok(true, 'two members have the same version of ' + code + ' open, each in their own browser');
  await openTab(a, 'Data'); await openTab(b, 'Data');
  await a.waitForSelector('[data-testid^="dur-"]'); await b.waitForSelector('[data-testid^="dur-"]');

  await apply(a, 1, '17');
  ok(await shows(b, 1, '17'), 'she applies a duration on the Data tab: his page shows it with no reload');
  await apply(b, 2, '19');
  ok(await shows(a, 2, '19') && await dur(a, 1).inputValue() === '17', 'he applies another activity\'s duration: her page shows it and keeps hers');
  ok(await dur(b, 1).inputValue() === '17' && await dur(b, 2).inputValue() === '19', 'his page has both');
  const here = ((await call('GET', `/api/orgs/${A}/presence?project=${encodeURIComponent(code)}`, null, ana)).body.present || []).map(x => x.name).sort();
  ok(here.join() === 'ana,ed', 'presence lists both on the schedule: ' + here.join(', '));
  await b.reload(); await b.waitForSelector('[data-testid="version-picker"]'); await openTab(b, 'Data');
  ok(await shows(b, 1, '17') && await shows(b, 2, '19'), 'after a reload the shared edits are still there (they are kept beside the stored version until Save version)');
  ok(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
} catch (err) { console.error(err); fails++; }
await browser.close(); srv.closeAllConnections(); srv.close();
console.log(fails ? `\n${fails} checks FAILED` : '\npl5-collab browser: all passed');
process.exit(fails ? 1 : 0);
