// PlanLab COL-001: the event stream in a real browser, with the browser's own EventSource and the session cookie (no Bearer header, no shim).
// Starts its own API server on a throwaway in-memory database; needs no dev server and no fixture. Not in CI (needs a browser).
// Usage: node --no-warnings scripts/test-pl4-io-ui.mjs
import { createServer } from 'node:http';
import { chromium } from 'playwright';
import { openTestDb } from '../../server/db/index.mjs';
import { createApp } from '../../server/index.mjs';
import { memoryMailer } from '../../server/auth.mjs';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const mailer = memoryMailer(), db = await openTestDb();
const srv = createServer(createApp({ db, mailer }));
await new Promise(r => srv.listen(0, '127.0.0.1', r));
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
// what the page does: the native EventSource on a same-origin URL, events collected on window
const open = (page, url) => page.evaluate((u) => new Promise((done) => {
  const es = new EventSource(u, { withCredentials: true }); window.got = []; window.es = es;
  for (const t of ['hello', 'record', 'presence']) es.addEventListener(t, (e) => window.got.push([t, JSON.parse(e.data)]));
  es.onopen = () => done('open'); es.onerror = () => { es.close(); done('error'); };
}), url);

const browser = await chromium.launch();
try {
  const ana = await signIn('ana@example.com'), ed = await signIn('ed@example.com'), bo = await signIn('bo@example.com');
  const A = (await call('POST', '/api/orgs', { name: 'Org A' }, ana)).body.id;
  const inv = await call('POST', `/api/orgs/${A}/invites`, { email: 'ed@example.com', role: 'editor' }, ana);
  await call('POST', '/api/invites/accept', { token: inv.body.token }, ed);
  const pageOf = async (session) => {
    const ctx = await browser.newContext();
    if (session) await ctx.addCookies([{ name: 'sm_session', value: session, url: base }]);
    const page = await ctx.newPage(); await page.goto(base + '/health'); return page;
  };
  const url = `/api/orgs/${A}/stream?project=RIV-1`;
  const member = await pageOf(ana), stranger = await pageOf(bo), nobody = await pageOf(null);

  ok(await open(member, url) === 'open', 'a member: the browser opens the stream with its session cookie');
  await member.waitForFunction(() => window.got.some(g => g[0] === 'hello'));
  await call('PUT', `/api/orgs/${A}/records/version/7`, { data: 'payload' }, ed);
  await member.waitForFunction(() => window.got.some(g => g[0] === 'record'), null, { timeout: 5000 });
  const rec = await member.evaluate(() => window.got.find(g => g[0] === 'record')[1]);
  ok(rec.kind === 'version' && rec.id === '7' && rec.by === 'ed' && !('data' in rec), 'a colleague saves: the page gets the record event (who and which revision, no data)');
  ok(await open(stranger, url) === 'error' && await stranger.evaluate(() => window.got.length) === 0, 'a member of another organisation: the stream does not open and nothing arrives');
  ok(await open(nobody, url) === 'error', 'signed out: the stream does not open');
} catch (err) { console.error(err); fails++; }
await browser.close(); srv.closeAllConnections(); srv.close();
console.log(fails ? `\n${fails} checks FAILED` : '\npl4-io browser stream: all passed');
process.exit(fails ? 1 : 0);
