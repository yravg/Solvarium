// Wave D / web: the Spider-style sign-in page of the hosted viewer that lists the user's projects with a view picker (app/webviewer.mjs, /view/), and the Workspace
// options for the startup page and the web port (logic/wsSettings.js). Synthetic data.   node scripts/test-web-landing.mjs
import http from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { webViewerMiddleware } from '../webviewer.mjs';
import { PAGE_JS } from '../webviewerPage.mjs';
import { LANDING_JS } from '../webviewerLanding.mjs';
import * as SO from '../src/workspace/logic/startupOptions.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok ' : '  FAIL ') + m); if (!c) fails++; };
const PW1 = 'santos-pass-1234', PW3 = 'other-pass-9012', PW4 = 'depot-pass-3456', seen = [];
const dir = mkdtempSync(join(tmpdir(), 'weblanding-')), file = join(dir, 'web.json');
const mw = webViewerMiddleware(file);
const srv = http.createServer((req, res) => mw(req, res, () => { res.statusCode = 404; res.end('x'); }));
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + srv.address().port;
const call = async (method, path, body, headers = {}) => {
  const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined, redirect: 'manual' });
  const t = await r.text(); seen.push(t); let j = {}; try { j = JSON.parse(t); } catch { /* html */ }
  return { status: r.status, j, t, h: r.headers, cookies: r.headers.getSetCookie ? r.headers.getSetCookie() : [] };
};
const rows = (p, n) => Array.from({ length: n }, (_, i) => ({ id: p + '-0' + (i + 1), name: 'Work ' + p + i, planStart: '2027-02-0' + (i + 1), planFinish: '2027-02-1' + i, now: i * 30, status: i ? 'not started' : 'active' }));
const site = (title, round, users, mgrs = ['M1', 'M2']) => ({ title, round: { id: round, dataDate: '2027-02-12' }, users, rows: Object.fromEntries(mgrs.map(m => [m, rows(m, 2)])), gantt: [], kpi: { finish: '2027-03-14', pct: 38, criticalLeft: 1, dataDate: '2027-02-12' } });
const login = (user, password) => call('POST', '/view/api/projects', { user, password });

try {
  await call('PUT', '/api/web-viewer/bridge', site('Bridge plan', 'R-01', [{ user: 'r.santos', password: PW1, managerId: 'M1', name: 'R. Santos', access: 'enter' }, { user: 'o.other', password: PW3, managerId: 'M2', name: 'O. Other', access: 'view' }]));
  await call('PUT', '/api/web-viewer/depot', site('Depot plan', 'R-07', [{ user: 'r.santos', password: PW4, managerId: 'M1', name: 'R. Santos', access: 'view' }]));
  await call('PUT', '/api/web-viewer/secret-job', site('Secret job', 'R-02', [{ user: 'z.zed', password: 'zed-pass-77777', managerId: 'M1', name: 'Z', access: 'enter' }]));

  console.log('the page');
  let r = await call('GET', '/view/');
  ok(r.status === 200 && /text\/html/.test(r.h.get('content-type')) && /script-src 'self'/.test(r.h.get('content-security-policy') || '') && r.h.get('x-content-type-options') === 'nosniff' && r.h.get('cache-control') === 'no-store', '/view/ is the sign-in page: html, CSP without inline script, nosniff, no-store');
  ok((await call('GET', '/view')).status === 200, '/view too');
  ok(!/Bridge plan|Depot plan|Secret job/.test(r.t), 'the page names no project before anybody signs in');
  ok((await call('GET', '/view/landing.js')).status === 200 && (await call('GET', '/view/landing.css')).status === 200, 'its script and style are served');

  console.log('sign in and the list of projects');
  r = await login('r.santos', PW1);
  ok(r.status === 200 && r.j.projects.length === 1 && r.j.projects[0].slug === 'bridge', 'one password signs in to the projects where it matches (bridge), not the depot with another password');
  ok(JSON.stringify(r.j.projects[0]) === JSON.stringify({ slug: 'bridge', title: 'Bridge plan', round: 'R-01', dataDate: '2027-02-12', access: 'enter', views: ['act', 'gantt'] }), 'each entry: address, title, round, data date, access, the views to pick from');
  ok(r.cookies.length === 1 && /^sm_view_bridge=[^;]+; Path=\/view\/bridge; HttpOnly; SameSite=Strict/.test(r.cookies[0]), 'the session cookie is the one of that project: HttpOnly, SameSite=Strict, path of the project');
  const ck = r.cookies[0].split(';')[0];
  const d = await call('GET', '/view/bridge/api/data', undefined, { cookie: ck });
  ok(d.status === 200 && d.j.user.managerId === 'M1', 'the cookie opens that project as that manager');
  ok((await call('GET', '/view/depot/api/data', undefined, { cookie: ck })).status === 401, 'and not another project');
  r = await login('r.santos', PW4);
  ok(r.status === 200 && r.j.projects.map(p => p.slug).join() === 'depot' && r.j.projects[0].access === 'view', 'the same user with the depot password lists the depot');
  r = await login('o.other', PW3);
  ok(r.status === 200 && r.j.projects.map(p => p.slug).join() === 'bridge' && !/Secret job|Depot/.test(r.t), 'another user lists only the projects where they are a user; no other title leaks');
  const wrong = await login('r.santos', 'not-the-password'), nobody = await login('nobody', 'not-the-password');
  ok(wrong.status === 401 && nobody.status === 401 && wrong.j.error === nobody.j.error, 'a wrong password and an unknown user get the same 401 answer');
  ok((await call('POST', '/view/api/projects', { user: 'r.santos' })).status === 401, 'no password: 401');
  ok((await call('POST', '/view/api/projects', { user: 'r.santos', password: PW1 }, { 'sec-fetch-site': 'cross-site' })).status === 403, 'cross-site: 403');
  ok((await call('GET', '/view/api/projects')).status !== 200, 'GET is not a sign-in');
  for (let i = 0; i < 4; i++) await login('l.lock', 'x'.repeat(10));
  const locked = await call('POST', '/view/api/projects', { user: 'r.santos', password: 'bad-pass-0000' });
  ok(locked.status === 401 || locked.status === 429, 'failures count');
  for (let i = 0; i < 5; i++) await login('r.santos', 'bad-pass-0000');
  r = await login('r.santos', PW1);
  ok(r.status === 429 && !r.cookies.length, 'after repeated failures the user is locked, right password included: 429, no cookie');
  ok(seen.every(t => !t.includes(PW1) && !t.includes(PW3) && !/"hash"|"salt"/.test(t)), 'no answer holds a password, hash or salt');

  console.log('the view picker reaches the project page');
  ok(/location\.hash/.test(PAGE_JS) && /#gantt|'gantt'/.test(PAGE_JS), 'the project page opens on the view named in the address (#gantt)');
} finally { srv.close(); }

console.log('Workspace options: startup page and web port');
ok(SO.normStartTab('gantt') === 'gantt' && SO.normStartTab('dash') === 'dash' && SO.normStartTab('projects') === 'projects', 'startup page: dash, gantt or projects');
ok(SO.normStartTab('nope') === 'dash' && SO.normStartTab(undefined) === 'dash', 'an unknown page falls back to the old behaviour (dashboard)');
ok(SO.DEFAULT_PORT === 8000 && SO.normPort(33104) === 33104 && SO.normPort('80') === 1024 && SO.normPort(70000) === 65535 && SO.normPort('abc') === 8000 && SO.normPort('') === 8000, 'web port: 1024 to 65535, default 8000 as in the help');
ok(SO.normBool(true) === true && SO.normBool('yes') === false && SO.normBool(undefined) === false, 'Run the WEB server as startup: a yes / no, off by default');
ok(/"Performance input"|Performance input/.test(LANDING_JS) && /Gantt chart/.test(LANDING_JS), 'the view picker names the views as the help does');
ok(/PORT=33104/.test(SO.webStartCommand(33104)) && !/33033/.test(SO.webStartCommand(33104)), 'the start command carries the port');
ok(/set PORT=33104/.test(SO.webStartCommand(33104, true)), 'and the Windows form');

console.log(fails ? '\n' + fails + ' FAILED' : '\nall passed');
process.exit(fails ? 1 : 0);
