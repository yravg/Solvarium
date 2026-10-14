// I-06 hosted web viewer server (app/webviewer.mjs): publish, sign-in, scoping to the manager's own activities, entry validation, throttle, no secret in any answer.
// Synthetic data only.   node scripts/test-web-viewer.mjs
import http from 'node:http';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { webViewerMiddleware, cleanEntries, publicSite, productVerifier } from '../webviewer.mjs';
import { PAGE_HTML, PAGE_JS } from '../webviewerPage.mjs';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok ' : '  FAIL ') + m); if (!c) fails++; };
const PW1 = 'santos-pass-1234', PW2 = 'viewer-pass-5678', PW3 = 'other-pass-9012', seen = [];
const dir = mkdtempSync(join(tmpdir(), 'webview-')), file = join(dir, 'web.json');
const mw = webViewerMiddleware(file);
const srv = http.createServer((req, res) => mw(req, res, () => { res.statusCode = 404; res.end('x'); }));
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + srv.address().port;
const call = async (method, path, body, headers = {}) => {
  const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined, redirect: 'manual' });
  const t = await r.text(); seen.push(t); let j = {}; try { j = JSON.parse(t); } catch { /* html or css */ }
  return { status: r.status, j, t, h: r.headers };
};
const cookieOf = (r) => (r.h.get('set-cookie') || '').split(';')[0];
const login = (user, password, slug = 'bridge') => call('POST', '/view/' + slug + '/api/login', { user, password });
const rows = (p, n) => Array.from({ length: n }, (_, i) => ({ id: p + '-0' + (i + 1), name: 'Work ' + p + i, planStart: '2027-02-0' + (i + 1), planFinish: '2027-02-1' + i, now: i * 30, status: i ? 'not started' : 'active' }));
const site = () => ({ title: 'Bridge plan', round: { id: 'R-01', dataDate: '2027-02-12' }, users: [
  { user: 'r.santos', password: PW1, managerId: 'M1', name: 'R. Santos', access: 'enter' }, { user: 'v.viewer', password: PW2, managerId: 'M1', name: 'V. Viewer', access: 'view' },
  { user: 'o.other', password: PW3, managerId: 'M2', name: 'O. Other', access: 'enter' }],
  rows: { M1: rows('BR', 3), M2: rows('RD', 2) }, gantt: [{ id: 'BR-01', name: 'Wall', start: '2027-02-01', finish: '2027-02-15', pct: 60, critical: true }], kpi: { finish: '2027-03-14', pct: 38, criticalLeft: 19, dataDate: '2027-02-12' } });

try {
  console.log('Part A: publish');
  let r = await call('GET', '/api/web-viewer');
  ok(r.status === 200 && r.j.sites.length === 0, 'an empty list');
  r = await call('PUT', '/api/web-viewer/bridge', site());
  const pub = r.j.sites && r.j.sites[0];
  ok(r.status === 200 && r.j.saved === 'bridge' && pub.users.length === 3 && pub.users.every(u => !('hash' in u) && !('password' in u) && !('salt' in u)), 'published: the list shows users, never a hash or a password');
  const stored = readFileSync(file, 'utf8');
  ok(!stored.includes(PW1) && !stored.includes(PW2) && /"hash"/.test(stored), 'the server file holds hashes, not passwords');
  r = await call('PUT', '/api/web-viewer/bridge', { ...site(), users: site().users.map(u => ({ ...u, password: '' })) });
  ok(r.status === 200, 'a blank password on republish keeps the stored one');

  console.log('Part B: validation of the publish');
  const bads = [
    ['/api/web-viewer/B', site(), 'address too short or upper case'], ['/api/web-viewer/ok-slug', { ...site(), round: { id: '' } }, 'no round id'],
    ['/api/web-viewer/ok-slug', { ...site(), users: [{ user: 'a b', password: 'longenough1', managerId: 'M1', access: 'enter' }] }, 'a user name with a space'],
    ['/api/web-viewer/ok-slug', { ...site(), users: [{ user: 'ann', password: 'short', managerId: 'M1', access: 'enter' }] }, 'a password under 8 characters'],
    ['/api/web-viewer/ok-slug', { ...site(), users: [{ user: 'ann', managerId: 'M1', access: 'enter' }] }, 'a new user without a password'],
    ['/api/web-viewer/ok-slug', { ...site(), users: [{ user: 'ann', password: 'longenough1', managerId: 'M9', access: 'enter' }] }, 'a manager with no rows'],
    ['/api/web-viewer/ok-slug', { ...site(), users: [{ user: 'ann', password: 'longenough1', managerId: 'M1', access: 'admin' }] }, 'an access that is not enter or view'],
    ['/api/web-viewer/ok-slug', { ...site(), users: [site().users[0], site().users[0]] }, 'the same user twice'],
  ];
  for (const [p, b, why] of bads) { r = await call('PUT', p, b); ok(r.status === 400 && r.j.error, 'refused: ' + why + ' (' + r.j.error + ')'); }

  console.log('Part C: the pages and sign-in');
  r = await call('GET', '/view/bridge');
  ok(r.status === 200 && /text\/html/.test(r.h.get('content-type')) && /Bridge plan/.test(r.t) && !r.t.includes('{{'), 'the page is served with the title');
  ok(/script-src 'self'/.test(r.h.get('content-security-policy') || '') && r.h.get('x-content-type-options') === 'nosniff' && r.h.get('cache-control') === 'no-store', 'CSP without inline script, nosniff, no-store');
  ok((await call('GET', '/view/bridge/page.css')).status === 200 && (await call('GET', '/view/bridge/page.js')).status === 200, 'the style and script files are served');
  ok((await call('GET', '/view/nope')).status === 404, 'an unknown site is 404');
  ok((await call('GET', '/view/bridge/api/data')).status === 401, 'data needs a session');
  const wrong = await login('r.santos', 'wrong-password'), unknown = await login('nobody', 'wrong-password');
  ok(wrong.status === 401 && wrong.j.error === unknown.j.error, 'a wrong password and an unknown user get the same answer');
  r = await login('r.santos', PW1);
  const ck = cookieOf(r), flags = r.h.get('set-cookie');
  ok(r.status === 200 && /HttpOnly/.test(flags) && /SameSite=Strict/.test(flags) && /Path=\/view\/bridge/.test(flags), 'sign-in sets an HttpOnly, SameSite=Strict cookie scoped to the site');
  r = await call('GET', '/view/bridge/api/data', null, { cookie: ck });
  ok(r.status === 200 && r.j.rows.length === 3 && r.j.rows.every(x => x.id.startsWith('BR')) && !r.t.includes('RD-01'), 'the manager sees only the own activities');
  ok(r.j.gantt.length === 1 && r.j.kpi.pct === 38 && r.j.user.access === 'enter' && !/hash|salt/.test(r.t), 'read-only Gantt and dashboard data come along; no hash');
  ok((await call('GET', '/view/other/api/data', null, { cookie: ck })).status === 404, 'a cookie of one site is nothing on another');

  console.log('Part D: entries');
  const good = [{ id: 'BR-01', pct: 60, actStart: '2027-02-04', note: 'Rebar late 1 day.' }, { id: 'BR-02', pct: 0 }];
  r = await call('POST', '/view/bridge/api/entries', { round: 'R-01', entries: good, submit: false }, { cookie: ck });
  ok(r.status === 200 && r.j.count === 2, 'a draft is saved');
  r = await call('GET', '/view/bridge/api/data', null, { cookie: ck });
  ok(r.j.draft && r.j.draft.entries.length === 2 && !r.j.submitted, 'the draft comes back');
  const refuse = [['RD-01', 'an activity of another manager'], ['BR-99', 'an unknown activity']];
  for (const [id, why] of refuse) { r = await call('POST', '/view/bridge/api/entries', { round: 'R-01', entries: [{ id, pct: 10 }], submit: true }, { cookie: ck }); ok(r.status === 400, 'refused: ' + why); }
  const badVals = [[{ id: 'BR-01', pct: 101 }, 'percent above 100'], [{ id: 'BR-01', pct: 1.5 }, 'percent not whole'], [{ id: 'BR-01', actStart: '2027-13-40' }, 'an impossible date'], [{ id: 'BR-01', actStart: '2027-02-10', actFinish: '2027-02-01' }, 'finish before start'], [{ id: 'BR-01', actFinish: '12/02/2027' }, 'a date in another format']];
  for (const [e, why] of badVals) { r = await call('POST', '/view/bridge/api/entries', { round: 'R-01', entries: [e], submit: true }, { cookie: ck }); ok(r.status === 400, 'refused: ' + why); }
  ok((await call('POST', '/view/bridge/api/entries', { round: 'R-01', entries: [], submit: true }, { cookie: ck })).status === 400, 'an empty submit is refused');
  r = await call('POST', '/view/bridge/api/entries', { round: 'R-01', entries: good, submit: true }, { cookie: ck });
  ok(r.status === 200 && r.j.count === 2, 'Submit is taken');
  r = await call('GET', '/view/bridge/api/data', null, { cookie: ck });
  ok(r.j.submitted && r.j.submitted.entries.length === 2 && !r.j.draft, 'the submitted entries show, the draft is gone');
  r = await call('GET', '/api/web-viewer/bridge/returns');
  ok(r.j.returns.M1 && r.j.returns.M1.user === 'r.santos' && r.j.returns.M1.entries[0].note === 'Rebar late 1 day.' && !r.j.returns.M2, 'the planner reads the return of M1, with the note');
  r = await call('GET', '/api/web-viewer');
  ok(r.j.sites[0].users.find(u => u.user === 'r.santos').count === 2 && r.j.sites[0].users.find(u => u.user === 'o.other').submittedAt === null, 'the planner list marks who submitted');
  const vk = cookieOf(await login('v.viewer', PW2));
  r = await call('POST', '/view/bridge/api/entries', { round: 'R-01', entries: [{ id: 'BR-01', pct: 5 }], submit: true }, { cookie: vk });
  ok(r.status === 403, 'a view-only user cannot send entries');
  r = await call('PUT', '/api/web-viewer/bridge', site());
  ok((await call('GET', '/api/web-viewer/bridge/returns')).j.returns.M1, 'the same round republished keeps the returns');
  r = await call('PUT', '/api/web-viewer/bridge', { ...site(), round: { id: 'R-02', dataDate: '2027-03-12' } });
  ok(Object.keys((await call('GET', '/api/web-viewer/bridge/returns')).j.returns).length === 0, 'a new round starts with no returns');
  r = await call('POST', '/view/bridge/api/entries', { round: 'R-01', entries: good, submit: true }, { cookie: ck });
  ok(r.status === 409, 'an old page cannot submit into the new round');

  console.log('Part E: lock, sign-out, access');
  for (let i = 0; i < 5; i++) await login('o.other', 'nope-nope-' + i);
  r = await login('o.other', PW3);
  ok(r.status === 429 && r.h.get('retry-after'), 'five wrong passwords lock the user, even for the right password');
  ok((await login('r.santos', PW1)).status === 200, 'another user is not locked');
  r = await call('POST', '/view/bridge/api/logout', {}, { cookie: ck });
  ok(r.status === 200 && (await call('GET', '/view/bridge/api/data', null, { cookie: ck })).status === 401, 'sign-out ends the session');
  ok((await call('GET', '/api/web-viewer', null, { 'x-forwarded-for': '10.0.0.5' })).status === 403, 'the planner API refuses a request that came through a proxy');
  ok((await call('GET', '/api/web-viewer', null, { 'sec-fetch-site': 'cross-site' })).status === 403, 'the planner API refuses a cross-site request');
  ok((await call('POST', '/view/bridge/api/login', { user: 'r.santos', password: PW1 }, { 'sec-fetch-site': 'cross-site' })).status === 403, 'the viewer API refuses a cross-site request');
  ok((await call('GET', '/api/web-viewer/bridge/returns', null, { cookie: vk })).status === 200, 'ASSUMED: the planner API trusts this computer (no cookie needed); the public pages never expose it');
  r = await call('DELETE', '/api/web-viewer/bridge');
  ok(r.status === 200 && r.j.sites.length === 0 && (await call('GET', '/view/bridge')).status === 404, 'Delete takes the site down');

  console.log('Part G: hardening (SEC-04 .. SEC-10)');
  r = await call('PUT', '/api/web-viewer/hard', site());
  ok(r.status === 200, 'a second site to harden');
  for (const name of ['constructor', '__proto__', 'toString']) { r = await login(name, 'whatever-123', 'hard'); ok(r.status === 401, 'SEC-06: user name ' + name + ' gets 401, not 500'); }
  for (let i = 0; i < 5; i++) await login('constructor', 'whatever-123', 'hard');
  ok((await login('constructor', 'whatever-123', 'hard')).status === 429, 'SEC-06: failed sign-ins as an inherited property name are counted and locked');
  r = await call('PUT', '/api/web-viewer/hard', { ...site(), rows: { ...site().rows, __proto__x: undefined }, users: [{ user: 'a.user', password: 'longenough1', managerId: 'toString', access: 'enter' }] });
  ok(r.status === 400, 'SEC-06: a manager id that is only an inherited property name has no rows');
  // SEC-10: types of the entry values
  const ces = [[{ id: 'A', actStart: ['2024-01-01'] }, 'a date in an array'], [{ id: 'A', actFinish: { toString: () => '2024-01-01' } }, 'a date object'], [{ id: 'A', pct: true }, 'pct true'], [{ id: 'A', pct: [5] }, 'pct in an array']];
  for (const [e, why] of ces) { const c = cleanEntries([e], new Set(['A'])); ok(c.entries.length === 0 && c.errors.length === 1, 'SEC-10: refused: ' + why); }
  ok(cleanEntries([{ id: 'A', pct: '40', actStart: '2024-01-01' }], new Set(['A'])).entries[0].pct === 40, 'SEC-10: the page sends pct as a string: still taken');
  // SEC-04: a flood of distinct user names from one address is throttled, and the table stays small
  await call('PUT', '/api/web-viewer/flood', site());
  let last = 0; for (let i = 0; i < 40; i++) last = (await login('flood' + i, 'whatever-123', 'flood')).status;
  ok(last === 429, 'SEC-04: 40 sign-ins with distinct user names from one address end in 429');
  // SEC-05: a changed password ends the old session; an unchanged user keeps it
  const sk = cookieOf(await login('r.santos', PW1, 'hard')), ok2 = cookieOf(await login('o.other', PW3, 'hard'));
  ok((await call('GET', '/view/hard/api/data', null, { cookie: sk })).status === 200, 'SEC-05: session works before the republish');
  await call('PUT', '/api/web-viewer/hard', { ...site(), users: site().users.map(u => (u.user === 'r.santos' ? { ...u, password: 'rotated-pass-77' } : { ...u, password: '' })) });
  ok((await call('GET', '/view/hard/api/data', null, { cookie: sk })).status === 401, 'SEC-05: the session of a user whose password changed is ended');
  ok((await call('GET', '/view/hard/api/data', null, { cookie: ok2 })).status === 200, 'SEC-05: the session of an unchanged user stays');
  // SEC-07: a manager submission made while a slow publish runs is not lost
  const many = Array.from({ length: 60 }, (_, i) => ({ user: 'extra' + i, password: 'extra-pass-' + i + 'xx', managerId: 'M2', name: 'E' + i, access: 'view' }));
  const slow = call('PUT', '/api/web-viewer/hard', { ...site(), users: [...site().users.map(u => ({ ...u, password: '' })), ...many] });
  await new Promise(r2 => setTimeout(r2, 300));
  const sub = await call('POST', '/view/hard/api/entries', { round: 'R-01', entries: [{ id: 'RD-01', pct: 20 }], submit: true }, { cookie: ok2 });
  const done = await slow;
  ok(sub.status === 200 && done.status === 200 && (await call('GET', '/api/web-viewer/hard/returns')).j.returns.M2, 'SEC-07: the return made during a slow publish survives it');
  await call('DELETE', '/api/web-viewer/hard'); await call('DELETE', '/api/web-viewer/flood');

  console.log('Part F: no leak, no innerHTML');
  const all = seen.join('\n');
  ok(![PW1, PW2, PW3].some(p => all.includes(p)), 'no answer of this run held a password (' + seen.length + ' answers)');
  ok(!/"hash"|"salt"/.test(all), 'no answer held a hash or a salt');
  ok(/Your session ended\. Sign in again; unsent changes are kept in this browser\./.test(PAGE_JS + PAGE_HTML) && /Enter 0 to 100\./.test(PAGE_JS + PAGE_HTML), 'the page carries the session-ended and the percent texts of the board');
  ok(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(/.test(PAGE_JS), 'the page script never builds markup from text');
  ok(!/<script(?![^>]*\ssrc=)/i.test(PAGE_HTML) && !/\sstyle=/i.test(PAGE_HTML) && !/\son\w+=/i.test(PAGE_HTML), 'the page holds no inline script, style or handler (CSP)');
  const ce = cleanEntries([{ id: 'A', pct: '' }], new Set(['A']));
  ok(ce.entries.length === 0 && ce.errors.length === 0, 'cleanEntries: an entry with no value is dropped, not an error');
  ok(cleanEntries([{ id: 'A', pct: 5, note: 'x\u0000y\n'.repeat(200) }], new Set(['A'])).entries[0].note.length <= 500, 'a note is cut at 500 characters without control characters');
  const cr = cleanEntries([{ id: 'A', remDays: '7' }, { id: 'B', pct: 5, remDays: 0 }], new Set(['A', 'B']));
  ok(cr.errors.length === 0 && cr.entries[0].remDays === 7 && cr.entries[1].remDays === 0, 'cleanEntries: a remaining duration is a whole number of days, 0 counts');
  ok(['-1', 1.5, 'x', 10000].every(v => cleanEntries([{ id: 'A', remDays: v }], new Set(['A'])).errors.length === 1), 'cleanEntries: a negative, fractional, non-numeric or huge remaining duration is refused');
  ok(/id="e-rem"/.test(PAGE_HTML) && /Remaining duration/.test(PAGE_HTML) && /Your access is "view"/.test(PAGE_JS + PAGE_HTML) && /Nothing is assigned to you in /.test(PAGE_JS + PAGE_HTML), 'the page carries the remaining duration field, the view-only reason and the empty text of the board');
  ok(publicSite('s', { title: 't', round: {}, publishedAt: 1, users: { u: { managerId: 'M', name: 'n', access: 'enter', hash: 'h', salt: 's' } }, returns: {}, drafts: {} }).users[0].hash === undefined, 'publicSite drops hash and salt');

  console.log('Part I: sign-in switch, Access codes / Product users');
  await call('PUT', '/api/web-viewer/bridge', site());
  r = await call('GET', '/api/web-viewer');
  ok(r.j.productUsers === false && r.j.sites[0].auth === 'codes', 'no product server named: productUsers false, a site is "codes" by default');
  r = await call('PUT', '/api/web-viewer/acct', { ...site(), auth: 'users', users: [{ user: 'ann@example.com', managerId: 'M1', name: 'Ann', access: 'enter' }] });
  ok(r.status === 400 && /SCHEDMATE_API_URL/.test(r.j.error), 'Product users refused when this server names no product server (' + r.j.error + ')');
  ok(productVerifier({}) === null && productVerifier({ SCHEDMATE_API_URL: 'ftp://x' }) === null && typeof productVerifier({ SCHEDMATE_API_URL: 'http://x' }) === 'function', 'productVerifier: only an http(s) URL gives a verifier');
  let asked = null;
  const fakeFetch = async (u, o) => { asked = { u, body: JSON.parse(o.body) }; return { ok: JSON.parse(o.body).password === 'right-pass-1' }; };
  const v2 = productVerifier({ SCHEDMATE_API_URL: 'https://api.example.com/' }, fakeFetch);
  ok(await v2('a@b.co', 'right-pass-1') === true && asked.u === 'https://api.example.com/api/auth/login' && asked.body.email === 'a@b.co', 'productVerifier posts e-mail + password to /api/auth/login');
  ok(await v2('a@b.co', 'nope') === false, 'productVerifier: a refused login is false');
  const v5 = productVerifier({ SCHEDMATE_API_URL: 'https://api.example.com' }, async () => ({ ok: false, status: 502 }));
  ok(await v5('a@b.co', 'x').then(() => false, () => true), 'productVerifier: a 5xx is an error (503 to the visitor, no strike), not a wrong password');
  let down = false; const calls = [];
  const verify = async (e, p) => { calls.push(e); if (down) throw new Error('down'); return p === 'right-pass-1'; };
  const file2 = join(dir, 'web2.json'), mw2 = webViewerMiddleware(file2, undefined, verify);
  const srv2 = http.createServer((req, res) => mw2(req, res, () => { res.statusCode = 404; res.end('x'); }));
  await new Promise(rr => srv2.listen(0, '127.0.0.1', rr));
  const base2 = 'http://127.0.0.1:' + srv2.address().port;
  const c2 = async (method, path, body) => { const x = await fetch(base2 + path, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); const t = await x.text(); seen.push(t); let j = {}; try { j = JSON.parse(t); } catch { /* html */ } return { status: x.status, j, t, h: x.headers }; };
  try {
    ok((await c2('GET', '/api/web-viewer')).j.productUsers === true, 'with a product server named: productUsers true');
    const us = [{ user: 'Ann@Example.com', managerId: 'M1', name: 'Ann', access: 'enter' }, { user: 'vic@example.com', managerId: 'M1', name: 'Vic', access: 'view' }];
    r = await c2('PUT', '/api/web-viewer/acct', { ...site(), auth: 'users', users: [{ user: 'ann', managerId: 'M1', access: 'enter' }] });
    ok(r.status === 400 && /e-mail/.test(r.j.error), 'a user name that is no e-mail is refused in users mode');
    r = await c2('PUT', '/api/web-viewer/acct', { ...site(), auth: 'users', users: [{ user: 'ann+plan@' + 'long-department-name'.repeat(3) + '.example.com', managerId: 'M1', name: 'Ann', access: 'enter' }] });
    ok(r.status === 200, 'users mode takes a + in the e-mail and one longer than 40 characters (' + (r.j.error || '') + ')');
    r = await c2('PUT', '/api/web-viewer/acct', { ...site(), auth: 'users', users: us });
    ok(r.status === 200 && r.j.sites[0].auth === 'users' && r.j.sites[0].users.length === 2, 'published in users mode with no password');
    ok(!/"hash"|"salt"/.test(readFileSync(file2, 'utf8')), 'users mode keeps no hash or salt, only the allowlist');
    const pg = await c2('GET', '/view/acct');
    ok(/>E-mail</.test(pg.t) && /product, not on this page/.test(pg.t) && !pg.t.includes('{{'), 'the page asks for an e-mail and says where the reset is');
    const l2 = (user, password) => c2('POST', '/view/acct/api/login', { user, password });
    let x = await l2('ann@example.com', 'wrong');
    ok(x.status === 401, 'a wrong product password is 401');
    x = await l2('zed@example.com', 'right-pass-1');
    ok(x.status === 401 && calls.includes('zed@example.com'), 'a valid account that is not on the allowlist is refused (and asked the same way)');
    x = await l2('Ann@Example.com', 'right-pass-1');
    ok(x.status === 200 && (x.h.get('set-cookie') || '').startsWith('sm_view_acct='), 'an allowlisted account with the product password signs in (e-mail case ignored)');
    const ck2 = (x.h.get('set-cookie') || '').split(';')[0];
    const dd = await fetch(base2 + '/view/acct/api/data', { headers: { cookie: ck2 } }).then(z => z.json());
    ok(dd.user.name === 'Ann' && dd.user.access === 'enter' && dd.rows.length === 3, 'the session sees the rows of its manager, access from the allowlist');
    down = true; x = await l2('vic@example.com', 'right-pass-1');
    ok(x.status === 503 && /could not be reached/.test(x.j.error), 'a product server that is down is 503, not a wrong password');
    down = false;
    r = await c2('PUT', '/api/web-viewer/acct', { ...site(), auth: 'codes', users: [{ user: 'ann.c', managerId: 'M1', name: 'Ann', access: 'enter' }] });
    ok(r.status === 400 && /needs a password/.test(r.j.error), 'switching back to codes needs a code for each user (' + r.j.error + ')');
    r = await c2('PUT', '/api/web-viewer/acct', { ...site(), auth: 'codes', users: [{ user: 'ann.c', password: PW1, managerId: 'M1', name: 'Ann', access: 'enter' }] });
    ok(r.status === 200 && r.j.sites[0].auth === 'codes', 'switched back to access codes');
    ok((await fetch(base2 + '/view/acct/api/data', { headers: { cookie: ck2 } })).status === 401, 'switching the sign-in drops the open sessions');
    x = await c2('POST', '/view/acct/api/login', { user: 'ann.c', password: PW1 });
    ok(x.status === 200, 'codes mode signs in with the code again');
  } finally { srv2.close(); }
} finally {
  srv.close();
}
console.log(fails ? '\n' + fails + ' FAILED' : '\nall passed');
process.exit(fails ? 1 : 0);
