// Wave E4 / Web 662-664: the sign-in page at /view/ also lists the projects that sign in with a PRODUCT account (e-mail), not only access-code sites.
// A fake product server answers verify(); passwords never appear in an answer; a wrong password, an unknown e-mail and a missing account give the same 401.  Synthetic data.
// Usage: node scripts/test-help-e4-web.mjs
import http from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { webViewerMiddleware } from '../webviewer.mjs';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok ' : '  FAIL ') + m); if (!c) fails++; };
const GOOD = 'ana-account-pass', calls = [];
let down = false;
const verify = async (email, pw) => { calls.push(email); if (down) throw new Error('down'); return email === 'ana@example.com' && pw === GOOD ? { id: 1 } : null; };
const dir = mkdtempSync(join(tmpdir(), 'webe4-')), file = join(dir, 'web.json');
const mw = webViewerMiddleware(file, () => true, verify);
const srv = http.createServer((req, res) => mw(req, res, () => { res.statusCode = 404; res.end('x'); }));
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + srv.address().port;
const call = async (method, path, body, headers = {}) => {
  const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text(); let j = {}; try { j = JSON.parse(t); } catch { /* html */ }
  return { status: r.status, j, t, cookies: r.headers.getSetCookie ? r.headers.getSetCookie() : [] };
};
const rows = (p) => [{ id: p + '-01', name: 'Work', planStart: '2027-02-01', planFinish: '2027-02-10', now: 10, status: 'active' }];
const site = (title, round, auth, users) => ({ title, auth, round: { id: round, dataDate: '2027-02-12' }, users, rows: { M1: rows('M1') }, gantt: [], kpi: { finish: '2027-03-14', pct: 38, criticalLeft: 1, dataDate: '2027-02-12' } });
const login = (user, password) => call('POST', '/view/api/projects', { user, password });
try {
  let r = await call('PUT', '/api/web-viewer/hub', site('Hub plan', 'R-03', 'users', [{ user: 'Ana@Example.com', managerId: 'M1', name: 'Ana', access: 'enter' }]));
  ok(r.status === 200, 'a product-user site is published (' + r.status + ')');
  await call('PUT', '/api/web-viewer/depot', site('Depot plan', 'R-07', 'codes', [{ user: 'r.santos', password: 'depot-pass-3456', managerId: 'M1', name: 'R', access: 'view' }]));

  r = await login('ana@example.com', GOOD);
  ok(r.status === 200 && r.j.projects.length === 1 && r.j.projects[0].slug === 'hub' && r.j.projects[0].access === 'enter', 'a product account lists the product-user project');
  ok(r.cookies.length === 1 && /^sm_view_hub=[^;]+; Path=\/view\/hub; HttpOnly; SameSite=Strict/.test(r.cookies[0]), 'and gets that project cookie only');
  const d = await call('GET', '/view/hub/api/data', undefined, { cookie: r.cookies[0].split(';')[0] });
  ok(d.status === 200 && d.j.user.managerId === 'M1', 'the cookie opens the project as that manager');
  r = await login('ANA@example.com', GOOD);
  ok(r.status === 200 && r.j.projects.length === 1, 'the e-mail matches in any case');
  ok(!/Depot/.test(r.t), 'no code site title leaks to a product account');

  const wrong = await login('ana@example.com', 'wrong-password'), other = await login('bob@example.com', GOOD);
  ok(wrong.status === 401 && other.status === 401 && wrong.j.error === other.j.error, 'wrong password and an e-mail off the allowlist give the same 401');
  ok(!calls.includes('bob@example.com'), 'the product server is asked only for allowlisted e-mails');
  ok((await login('r.santos', 'depot-pass-3456')).j.projects.map(p => p.slug).join() === 'depot', 'access-code sign-in still works');

  down = true;
  r = await login('ana@example.com', GOOD);
  ok(r.status === 503 && !r.cookies.length, 'product server down: 503, no cookie');
  down = false;
  for (let i = 0; i < 5; i++) await login('ana@example.com', 'wrong-password');
  r = await login('ana@example.com', GOOD);
  ok(r.status === 429 && !r.cookies.length, 'after repeated failures the e-mail is locked, right password included');
  ok(![r, wrong].some(x => x.t.includes(GOOD)), 'no answer holds the password');
} finally { srv.close(); }
console.log(fails ? fails + ' FAILED' : 'all green');
process.exit(fails ? 1 : 0);
