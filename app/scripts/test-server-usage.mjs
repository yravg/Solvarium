// Usage recorder and operations page (T-11-05) over real HTTP on a throwaway in-memory database, with a
// settable clock. The server listens on a random port and is closed before exit. Usage: npm run test:server-usage
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb, openTestDb } from '../../server/db/index.mjs';
import { createApp } from '../../server/index.mjs';
import { memoryMailer } from '../../server/auth.mjs';
import { backup, restoreTest } from '../../server/backup.mjs';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const DAY = 86400000;
let clock = Date.UTC(2026, 9, 1, 9, 0);
const tmp = mkdtempSync(join(tmpdir(), 'schedmate-usage-'));
const backupDir = join(tmp, 'backups');

const mailer = memoryMailer();
const db = await openTestDb();
const srv = createServer(createApp({ db, mailer, now: () => clock, operators: ['op@example.com'], backupDir, ai: { fetchImpl: async () => { throw new Error('no network in tests'); } } }));
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}`;
const call = async (method, path, body, session) => {
  const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(session ? { authorization: 'Bearer ' + session } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let json = null; try { json = JSON.parse(text); } catch { /* HTML or CSV */ }
  return { status: res.status, body: json, text, type: res.headers.get('content-type') || '', csp: res.headers.get('content-security-policy') || '', cookie: res.headers.get('set-cookie') || '' };
};
const linkFrom = (to, key) => { const m = [...mailer.outbox].reverse().find(x => x.to === to); const t = m && new RegExp(key + '=([\\w-]+)').exec(m.text); return t ? t[1] : ''; };
const signIn = async (email) => {
  await call('POST', '/api/auth/link', { email });
  const r = await call('POST', '/api/auth/signin', { token: linkFrom(email, 'signin'), name: email.split('@')[0] });
  return (/sm_session=([^;]+)/.exec(r.cookie) || [])[1];
};

try {
  const ana = await signIn('ana@example.com'), bo = await signIn('bo@example.com'), op = await signIn('op@example.com');
  const A = (await call('POST', '/api/orgs', { name: 'Org <A>' }, ana)).body.id;
  const B = (await call('POST', '/api/orgs', { name: 'Org B' }, bo)).body.id;
  const inv = await call('POST', `/api/orgs/${A}/invites`, { email: 'ed@example.com', role: 'editor' }, ana);
  const ed = await signIn('ed@example.com');
  await call('POST', '/api/invites/accept', { token: inv.body.token }, ed);

  console.log('recording');
  const before = (await db.get("SELECT COALESCE(SUM(count),0) AS n FROM usage_daily WHERE account_id = ? AND kind = 'api-call'", A)).n;
  await call('PUT', `/api/orgs/${A}/records/project/p1`, { data: { name: 'x' } }, ana);
  await call('PUT', `/api/orgs/${A}/records/project/p2`, { data: { name: 'y' } }, ed);
  await call('PUT', `/api/orgs/${A}/records/version/v1`, { project: 'p1', data: {} }, ed);
  await call('GET', `/api/orgs/${A}/records/project`, null, ana);
  ok((await call('POST', `/api/orgs/${A}/usage`, { kind: 'schedule-run' }, ana)).status === 200, 'the app reports a schedule run');
  ok((await call('POST', `/api/orgs/${A}/usage`, { kind: 'api-call' }, ana)).status === 400, 'a client cannot inflate API calls');
  ok((await call('POST', `/api/orgs/${A}/usage`, { kind: 'schedule-run' }, bo)).status === 404, 'nobody reports usage for an organisation they are not in');
  await call('POST', `/api/ai/chat?org=${A}`, { messages: [{ role: 'user', content: 'hi' }] }, ana); // no key: refused, not counted
  await call('PUT', `/api/orgs/${A}/records/project/p3`, { data: { name: 'z' } }, bo); // 404: not counted for A
  const got = async (k) => (await db.get('SELECT COALESCE(SUM(count),0) AS n FROM usage_daily WHERE account_id = ? AND kind = ?', A, k)).n;
  ok(await got('api-call') - before === 4 && await got('project-save') === 2 && await got('schedule-run') === 1, 'org A: 4 successful calls, 2 projects saved, 1 schedule run; refused calls are not counted');
  ok((await db.get('SELECT COUNT(*) AS n FROM usage_daily WHERE account_id = ? AND kind = ?', B, 'project-save')).n === 0, 'org B saw no project save from B\'s refused write into A');

  clock += 3 * DAY; // 4 Oct
  await call('PUT', `/api/orgs/${B}/records/project/b1`, { data: { name: 'b' } }, bo);

  console.log('operations page');
  ok((await call('GET', '/ops', null, ana)).status === 404 && (await call('GET', '/api/ops/usage', null, ana)).status === 404, 'a tenant owner gets 404 for the operations page and its API');
  ok((await call('GET', '/ops')).status === 401, 'signed out gets 401');
  const day = (await call('GET', '/api/ops/usage?period=day&date=2026-10-01', null, op)).body;
  const a1 = day.tenants.find(t => t.id === A);
  ok(a1.activeUsers === 2 && a1['project-save'] === 2 && a1['schedule-run'] === 1 && a1['api-call'] >= 4, 'day view on 1 Oct: org A has 2 active users, 2 projects saved, 1 schedule run');
  ok(day.tenants.find(t => t.id === B)['project-save'] === 0, 'day view on 1 Oct: org B saved nothing yet');
  const week = (await call('GET', '/api/ops/usage?period=week&date=2026-10-04', null, op)).body;
  ok(week.from === '2026-09-28' && week.series.length === 7 && week.tenants.find(t => t.id === B)['project-save'] === 1 && week.tenants.find(t => t.id === A)['project-save'] === 2, 'week view to 4 Oct covers 28 Sep to 4 Oct and both organisations');
  const month = (await call('GET', '/api/ops/usage?period=month&date=2026-10-04', null, op)).body;
  ok(month.series.length === 30 && month.tenants.find(t => t.id === A).activeUsers === 2, 'month view covers 30 days and counts each active user once');

  const csv = await call('GET', '/api/ops/usage.csv?period=week&date=2026-10-04', null, op);
  const lines = csv.text.trim().split('\r\n');
  ok(csv.type.startsWith('text/csv') && lines[0] === 'from,to,tenant_id,tenant,activeUsers,api-call,project-save,schedule-run,agent-request' && lines.length === 1 + week.tenants.length, 'the CSV has a header and one row per tenant');

  console.log('backup status on the page');
  // SQLite: a database file next to the folder; PostgreSQL: pg_dump of this suite's schema (the dump is a .dump file)
  const pg = db.dialect === 'postgres';
  if (!pg) await (await openDb(join(tmp, 'live.db'))).close();
  for (let d = 0; d < 7; d++) await backup(pg ? process.env.DATABASE_URL : join(tmp, 'live.db'), backupDir, clock - d * DAY, pg ? { schema: db.schema } : {});
  await restoreTest(backupDir, clock - DAY);
  const page = await call('GET', '/ops?period=week&date=2026-10-04', null, op);
  ok(page.status === 200 && page.type.startsWith('text/html') && /default-src 'none'/.test(page.csp), 'the operator gets the page as HTML with a locked-down content security policy');
  const days = ['2026-09-28', '2026-09-29', '2026-09-30', '2026-10-01', '2026-10-02', '2026-10-03', '2026-10-04'];
  ok(days.every(d => page.text.includes(`<li>${d}: backup`)) && !page.text.includes('missing'), 'the page lists a backup for each of the last 7 days');
  ok(/Restore test: 2026-10-03\S* passed/.test(page.text) && page.text.includes('A passed test is within the last 7 days.'), 'the page shows a restore test that passed within the last 7 days');
  ok(page.text.includes('Org &#60;A&#62;') && !page.text.includes('Org <A>'), 'tenant names are escaped');
  ok(['Active users', 'Projects saved', 'Schedule runs', 'Agent requests', 'API calls'].every(l => page.text.includes(l)) && /<svg[^>]*aria-label="API calls per day/.test(page.text), 'the page has the five measures and the daily chart');
  clock += 9 * DAY;
  const late = await call('GET', '/ops', null, op);
  ok(late.text.includes('No passed test in the last 7 days.') && late.text.includes('<strong>missing</strong>'), 'nine days later it flags missing backups and a stale restore test');
} finally {
  srv.close();
  await db.close();
  rmSync(tmp, { recursive: true, force: true });
}

console.log(fails ? '\n✗ ' + fails + ' failed' : '\n✓ usage suite passed');
process.exit(fails ? 1 : 0);
