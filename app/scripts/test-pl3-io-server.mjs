// INT-003: the public REST API (read-only /api/v1) and webhooks of server/publicApi.mjs, over real HTTP on a throwaway in-memory
// database. The webhook receiver is a stub passed to createApp (nothing leaves this process). The server is closed before exit.
// Usage: node --no-warnings scripts/test-pl3-io-server.mjs   (part of npm run test:pl3-io)
import { createServer } from 'node:http';
import { createHmac } from 'node:crypto';
import { openTestDb } from '../../server/db/index.mjs';
import { createApp } from '../../server/index.mjs';
import { memoryMailer } from '../../server/auth.mjs';
import { openRemoteStorage } from '../src/projects/remoteStorage.js';
import * as E from '../src/engine/engine.js';
import { createStore } from '../src/projects/store.js';
import { openPlanApi } from '../src/projects/planApi.js';

let fails = 0, n = 0;
const ok = (c, m) => { n++; console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : ': ' + JSON.stringify(a) + ' is not ' + JSON.stringify(b)));

const mailer = memoryMailer();
const sent = []; // what the webhook receiver stub got
const hosts = { 'hooks.example.com': '93.184.216.34', 'inside.example.com': '10.0.0.5' };
const db = await openTestDb();
const app = createApp({ db, mailer, webhooks: {
  fetchImpl: async (url, init) => { sent.push({ url, ...init }); return { status: 204 }; },
  lookup: async (host) => [{ address: hosts[host] }],
} });
const srv = createServer(app);
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}`;
const call = async (method, path, body, bearer) => {
  const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(bearer ? { authorization: 'Bearer ' + bearer } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json().catch(() => null), cookie: res.headers.get('set-cookie') || '' };
};
const signIn = async (email) => {
  await call('POST', '/api/auth/link', { email });
  const m = [...mailer.outbox].reverse().find(x => x.to === email);
  const r = await call('POST', '/api/auth/signin', { token: /signin=([\w-]+)/.exec(m.text)[1], name: email.split('@')[0] });
  return (/sm_session=([^;]+)/.exec(r.cookie) || [])[1];
};
const fetchAs = (session) => (url, init = {}) => fetch(base + url, { ...init, headers: { ...(init.headers || {}), authorization: 'Bearer ' + session } });

try {
  const ana = await signIn('ana@example.com'), vi = await signIn('vi@example.com'), bo = await signIn('bo@example.com');
  const org = (await call('POST', '/api/orgs', { name: 'Org A' }, ana)).body.id;
  const orgB = (await call('POST', '/api/orgs', { name: 'Org B' }, bo)).body.id;
  await call('POST', `/api/orgs/${org}/invites`, { email: 'vi@example.com', role: 'viewer' }, ana);
  const inv = [...mailer.outbox].reverse().find(x => x.to === 'vi@example.com');
  await call('POST', '/api/invites/accept', { token: /invite=([\w-]+)/.exec(inv.text)[1] }, vi);

  // a schedule saved by the app itself, through the organisation storage
  const storage = await openRemoteStorage({ org, fetchImpl: fetchAs(ana) });
  const store = createStore({ E, storage, fetchText: async () => '', planApi: await openPlanApi({ org, fetchImpl: fetchAs(ana) }), user: 'ana' });
  const made = await store.createProject({ project: E.buildConstruction(), name: 'Tower', code: 'TWR' });
  await storage.flush();
  const vid = String((await store.projects()).find(p => p.code === 'TWR').cutoffs[0].id);
  ok(!!made && !!vid, 'the app saved a schedule to the organisation');
  const v1 = `/api/v1/orgs/${org}`;

  console.log('INT-003 REST: schedules, alerts, change sets, reports');
  const tok = (await call('POST', `/api/orgs/${org}/tokens`, { role: 'viewer', label: 'ci' }, ana)).body.token;
  const tokB = (await call('POST', `/api/orgs/${orgB}/tokens`, { role: 'admin' }, bo)).body.token;
  const list = await call('GET', v1 + '/schedules', null, tok);
  eq(list.status, 200, 'a personal token reads GET /api/v1/orgs/:org/schedules');
  const row = ((list.body || {}).schedules || []).find(s => s.code === 'TWR');
  eq(row && [row.name, row.versions.map(v => String(v.id))], ['Tower', [vid]], 'the list names the project and its versions');
  ok(!JSON.stringify(list.body).includes('catalog'), 'the read-only catalog (demo sources) is not listed');
  eq((await call('GET', v1 + '/schedules')).status, 401, 'no session and no token: 401');
  eq((await call('GET', v1 + '/schedules', null, 'smt_' + 'ab'.repeat(24))).status, 401, 'an unknown token: 401');
  eq((await call('GET', v1 + '/schedules', null, tokB)).status, 404, 'a token of another organisation: 404');
  eq((await call('GET', v1 + '/schedules', null, bo)).status, 404, 'a member of another organisation: 404');
  eq((await call('GET', v1 + '/schedules', null, vi)).status, 200, 'a viewer session reads');
  // T-10-02: Vi has no grant on Ana's project: it is not listed and its version is 404, also through a token of hers
  const vtok = (await call('POST', `/api/orgs/${org}/tokens`, { role: 'viewer', label: 'vi bot' }, vi)).body.token;
  ok(!((await call('GET', v1 + '/schedules', null, vtok)).body.schedules || []).some(s => s.code === 'TWR'), 'a member without a grant does not see the project in /schedules (T-10-02)');
  eq((await call('GET', v1 + '/schedules/' + vid, null, vtok)).status, 404, 'and gets 404 on its version');
  eq((await call('GET', v1 + '/schedules/' + vid + '/alerts', null, vtok)).status, 404, 'and on its alerts');
  const viId = (await call('GET', '/api/auth/me', null, vi)).body.user.id;
  await call('PUT', `/api/orgs/${org}/projects/${row.id}/access/${viId}`, {}, ana);
  eq((await call('GET', v1 + '/schedules/' + vid, null, vtok)).status, 200, 'after Ana grants the project, the version reads');
  const one = await call('GET', v1 + '/schedules/' + vid, null, tok);
  const demo = E.buildConstruction();
  eq([one.status, one.body && one.body.activities.length, one.body && one.body.resources.length], [200, demo.activities.length, demo.resources.length], 'GET /schedules/:id returns the activities (with their logic) and resources of the version');
  eq(one.body && [one.body.project.code, one.body.id, typeof one.body.updatedAt], ['TWR', vid, 'string'], 'with its project, id and the time it was saved');
  eq((await call('GET', v1 + '/schedules/999999', null, tok)).status, 404, 'an unknown version: 404');
  eq((await call('GET', `/api/v1/orgs/${orgB}/schedules/${vid}`, null, tokB)).status, 404, 'a version of another organisation: 404');

  // an alert raised in the app = project.ext.F76.alerts of the saved version
  const rec = (await call('GET', `/api/orgs/${org}/records/version/${vid}`, null, ana)).body;
  const withAlert = (ids) => { const d = JSON.parse(rec.data), p = JSON.parse(d.project); p.ext = { ...(p.ext || {}), F76: { v: 1, alerts: ids.map(id => ({ id, title: 'Crane late ' + id, status: 'open', source: 'app', createdAt: '2026-01-05T08:00:00.000Z', history: [{ at: 'x', by: 'ana', action: 'created' }] })) } }; return JSON.stringify({ ...d, project: JSON.stringify(p) }); };
  eq((await call('PUT', `/api/orgs/${org}/records/version/${vid}`, { data: withAlert(['a1']) }, ana)).status, 200, 'the app saves the version with one alert');
  const al = await call('GET', v1 + '/schedules/' + vid + '/alerts', null, tok);
  eq([al.status, al.body && al.body.alerts.map(a => [a.id, a.title, a.status])], [200, [['a1', 'Crane late a1', 'open']]], 'GET /schedules/:id/alerts lists the alerts of the version');
  await call('POST', `/api/orgs/${org}/audit`, { rows: [
    { action: 'accept', project: 'TWR', version: 'Update 1', subject: 'Duration +10 % on Structure', detail: { edits: [{ id: 'A3', field: 'duration', before: 10, after: 11 }] } },
    { action: 'export', project: 'TWR', version: 'Update 1', subject: 'Health report PDF' },
    { action: 'dcma', project: 'TWR' }] }, ana);
  const cs = await call('GET', v1 + '/change-sets', null, tok);
  eq([cs.status, cs.body && cs.body.changeSets.map(r => [r.project, r.subject, r.detail.edits.length])], [200, [['TWR', 'Duration +10 % on Structure', 1]]], 'GET /change-sets lists the accepted change sets, nothing else of the trail');
  const rp = await call('GET', v1 + '/reports', null, tok);
  eq([rp.status, rp.body && rp.body.reports.map(r => r.subject)], [200, ['Health report PDF']], 'GET /reports lists the exported reports');
  eq((await call('PUT', `/api/orgs/${org}/records/version/${vid}`, { data: rec.data }, tok)).status, 401, 'a token cannot write a record (the /api/v1 routes are read-only)');

  console.log('INT-003 webhooks');
  const hooks = `/api/orgs/${org}/webhooks`;
  eq((await call('POST', hooks, { url: 'https://hooks.example.com/a' }, vi)).status, 403, 'a viewer cannot add a webhook');
  eq((await call('POST', hooks, { url: 'https://hooks.example.com/a' }, tok)).status, 401, 'a token cannot add a webhook');
  for (const [url, why] of [['http://hooks.example.com/a', 'plain http'], ['https://127.0.0.1/a', 'loopback'], ['https://localhost/a', 'localhost'], ['https://192.168.1.4/a', 'a private address'],
    ['https://[::1]/a', 'IPv6 loopback'], ['https://[::ffff:10.0.0.5]/a', 'a private address written as IPv6'], ['https://user:pw@hooks.example.com/a', 'credentials in the URL'], ['not a url', 'not a URL']]) {
    eq((await call('POST', hooks, { url }, ana)).status, 400, 'refused with 400: ' + why);
  }
  eq((await call('POST', hooks, { url: 'https://hooks.example.com/a', events: ['schedule.deleted'] }, ana)).status, 400, 'an unknown event: 400');
  const h1 = await call('POST', hooks, { url: 'https://hooks.example.com/a' }, ana);
  ok(h1.status === 200 && /^whsec_[0-9a-f]{48}$/.test(h1.body.secret), 'the owner adds a webhook; the signing secret is shown once');
  const h2 = await call('POST', hooks, { url: 'https://hooks.example.com/alerts', events: ['alert.raised'] }, ana);
  const h3 = await call('POST', hooks, { url: 'https://inside.example.com/a' }, ana);
  const hb = await call('POST', `/api/orgs/${orgB}/webhooks`, { url: 'https://hooks.example.com/b' }, bo);
  const hl = await call('GET', hooks, null, ana);
  eq([hl.status, hl.body.webhooks.length, JSON.stringify(hl.body).includes(h1.body.secret)], [200, 3, false], 'GET lists the webhooks without their secrets');
  eq((await call('GET', hooks, null, bo)).status, 404, 'another organisation cannot list them');

  sent.length = 0;
  await call('PUT', `/api/orgs/${org}/records/version/${vid}`, { data: withAlert(['a1', 'a2']) }, ana);
  await app.webhooks.idle();
  const toA = sent.filter(s => s.url === 'https://hooks.example.com/a').map(s => JSON.parse(s.body));
  eq(toA.map(b => b.event).sort(), ['alert.raised', 'schedule.saved'], 'saving a version with a new alert delivers schedule.saved and alert.raised');
  eq(toA.find(b => b.event === 'alert.raised').data.alerts.map(a => a.id), ['a2'], 'alert.raised carries only the new alert');
  eq(toA.find(b => b.event === 'schedule.saved').data, { id: vid, project: 'TWR' }, 'schedule.saved names the version and its project');
  eq(sent.filter(s => s.url === 'https://hooks.example.com/alerts').map(s => JSON.parse(s.body).event), ['alert.raised'], 'a webhook gets only the events it asked for');
  const s0 = sent.find(s => s.url === 'https://hooks.example.com/a');
  eq(s0.headers['x-schedmate-signature'], 'sha256=' + createHmac('sha256', h1.body.secret).update(s0.body).digest('hex'), 'the body is signed with the secret of the webhook (HMAC SHA-256)');
  eq([s0.method, s0.redirect, s0.headers['content-type']], ['POST', 'manual', 'application/json'], 'POST, JSON, redirects not followed');
  ok(!sent.some(s => /inside|\/b$/.test(s.url)), 'a host that resolves to a private address gets nothing; another organisation gets nothing');
  const after = (await call('GET', hooks, null, ana)).body.webhooks;
  eq([after.find(h => h.id === h1.body.id).lastStatus, after.find(h => h.id === h3.body.id).lastStatus], ['204', 'refused'], 'the list shows the last delivery result of each webhook');

  sent.length = 0;
  await call('POST', `/api/orgs/${org}/audit`, { action: 'accept', project: 'TWR', subject: 'Lag +2 d', detail: { edits: [] } }, ana);
  await call('POST', `/api/orgs/${org}/audit`, { action: 'export', project: 'TWR', subject: 'Look-ahead report' }, ana);
  await call('POST', `/api/orgs/${org}/audit`, { action: 'dcma', project: 'TWR' }, ana);
  await app.webhooks.idle();
  eq(sent.filter(s => s.url.endsWith('/a')).map(s => { const b = JSON.parse(s.body); return [b.event, b.data.subject]; }), [['change_set.accepted', 'Lag +2 d'], ['report.exported', 'Look-ahead report']],
    'an accepted change set and an exported report are delivered; other audit rows are not');

  eq((await call('DELETE', hooks + '/' + h1.body.id, null, bo)).status, 404, 'another organisation cannot remove a webhook');
  eq((await call('DELETE', hooks + '/' + h1.body.id, null, ana)).status, 200, 'the owner removes a webhook');
  sent.length = 0;
  await call('POST', `/api/orgs/${org}/audit`, { action: 'accept', project: 'TWR', subject: 'x' }, ana);
  await app.webhooks.idle();
  ok(!sent.some(s => s.url.endsWith('/a')), 'a removed webhook gets nothing');
  ok(h2.status === 200 && hb.status === 200, 'the other webhooks were added');
} finally { srv.close(); await db.close(); }
console.log(fails ? `\n${fails} of ${n} failed` : `\npl3-io-server: ${n} checks passed`);
process.exit(fails ? 1 : 0);
