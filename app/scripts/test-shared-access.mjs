// EXT-009 shared People & Access and Feedback inbox, the Node side: (1) every one of the shared JS/Rust cases of the pinned
// yravg-extensions (cases/access-feedback-cases.json) against its JS rules (the Rust half: engine-rs/crates/solvarium-server/
// tests/shared_cases.rs); (2) the shared route shapes of server/sharedAccess.mjs wired into createApp: a server-made passcode
// signs in, is answered once and is in no other answer, no access-log row and no server log line; the password rule still refuses
// a passcode-shaped password typed by a client; members get 403; (3) the browser adapter (sharedAccessAdapter.js): access labels,
// the org query on every admin call, no credentials route, the feedback mapping and Markdown.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { openTestDb } from '../../server/db/index.mjs';
import { createApp } from '../../server/index.mjs';
import { newPasscode, accessOf, roleOf, sharedAccessRoutes } from '../../server/sharedAccess.mjs';
import { passwordError } from '../../server/passwordRule.mjs';
import * as A from '@yravg/extensions/access/rules';
import * as F from '@yravg/extensions/feedback/rules';
import { orgFetch, offlineCredentials, idMapped, feedbackApiFor, noteMarkdown, SOLV_ACCESS_LABELS } from '../src/workspace/logic/sharedAccessAdapter.js';

let failed = 0;
const ok = (c, label) => { console.log((c ? 'PASS  ' : 'FAIL  ') + label); if (!c) failed++; };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ---- (1) the shared cases, JS side
const cases = JSON.parse(readFileSync(new URL('../node_modules/@yravg/extensions/cases/access-feedback-cases.json', import.meta.url), 'utf8'));
const run = {
  userId: t => A.validUserId(t.in),
  emails: t => A.normEmails(t.in),
  seesProject: t => A.seesProject(t.in.access, t.in.projects, t.in.id),
  guestAllows: t => A.guestAllows(t.rules, t.in[0], t.in[1]),
  adminOnly: t => A.adminOnly(t.rules, t.in[0], t.in[1]),
  logLimit: t => A.logLimit(t.in),
  hidden: t => A.cleanHidden(t.in.list, t.in.known),
  passcodeShape: t => A.isPasscodeShape(t.in),
  fbId: t => F.validId(t.in),
  fbStatus: t => F.validStatus(t.in),
  fbCommit: t => F.validCommit(t.in),
  fbClip: t => F.clip(t.in.s, t.in.n),
  fbSummary: t => F.summaryOf(t.in),
};
let n = 0, bad = [];
for (const [g, list] of Object.entries(cases)) {
  if (!run[g]) { bad.push('no runner for ' + g); continue; }
  for (const t of list) { n++; if (!same(run[g](t), t.out)) bad.push(g + ' ' + JSON.stringify(t.in)); }
}
ok(!bad.length, `shared cases, JS: ${n - bad.length} / ${n} match${bad.length ? ' (' + bad.slice(0, 3).join('; ') + ')' : ''}`);
ok(n === 99, `the pinned cases file has the 99 shared cases (${n})`);

// ---- (2) pure server parts
for (let i = 0; i < 50; i++) if (!A.isPasscodeShape(newPasscode())) { ok(false, 'newPasscode shape'); break; }
ok(A.isPasscodeShape(newPasscode()) && newPasscode() !== newPasscode(), 'a server passcode has the shared shape and differs each time');
ok(passwordError(newPasscode()) !== '', 'the password rule still refuses a passcode-shaped password (the exception is only for server-made ones)');
ok(same(['owner', 'editor', 'approver', 'viewer'].map(accessOf), ['admin', 'top', 'top', 'member']), 'access: owner admin, editor / approver top, viewer member');
ok(roleOf('top', 'approver') === 'approver' && roleOf('top', 'viewer') === 'editor' && roleOf('admin', '') === 'owner' && roleOf('member', 'owner') === 'viewer', 'access back to roles');
ok(!sharedAccessRoutes({}).some(([, re]) => /credentials/.test(re.source)), 'no credentials route (owner decision: no admin copy of passcodes)');

// ---- (2) wired into createApp
const db = await openTestDb();
const logs = [];
const orig = { log: console.log, error: console.error, warn: console.warn };
const tap = (k) => (...a) => { logs.push(a.map(String).join(' ')); if (k !== 'log' || !/^(PASS|FAIL)/.test(String(a[0]))) return; orig[k](...a); };
const app = createApp({ db, admins: [] });
const srv = createServer(app);
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + srv.address().port;
const call = async (method, path, body, cookie) => {
  const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', origin: base, ...(cookie ? { cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text();
  let json = null; try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { status: r.status, cookie: (r.headers.get('set-cookie') || '').split(';')[0], json, text };
};
console.log = tap('log'); console.error = tap('error'); console.warn = tap('warn');
const answers = [];
const rec = async (p) => { const r = await p; answers.push(r.text); return r; };
const PW = 'Correct-Horse-16';
const so = await rec(call('POST', '/api/auth/signup', { email: 'o@sa.test', password: PW, orgName: 'SA Org', name: 'O' }));
const org = so.json.orgs ? so.json.orgs[0].id : (await rec(call('GET', '/api/auth/me', null, so.cookie))).json.orgs[0].id;
const add = await rec(call('POST', `/api/admin/users?org=${org}`, { name: 'Ana', emails: ['ana@sa.test'], access: 'member', projects: [] }, so.cookie));
const pass1 = add.json && add.json.passcode;
ok(add.status === 200 && A.isPasscodeShape(pass1) && add.json.users.find(u => u.id === add.json.id).access === 'member', 'add: 200, a passcode in the shared shape, the person as member');
const in1 = await call('POST', '/api/auth/login', { email: 'ana@sa.test', password: pass1 });
ok(in1.status === 200, 'the server-made passcode signs in (POST /api/auth/login)');
const list = await rec(call('GET', `/api/admin/users?org=${org}`, null, so.cookie));
ok(list.status === 200 && !list.text.includes(pass1) && list.json.users.every(u => !('passcode' in u) && !('hash' in u)), 'the list never carries the passcode or a hash');
const reset = await rec(call('POST', `/api/admin/users/${add.json.id}/reset?org=${org}`, null, so.cookie));
const pass2 = reset.json && reset.json.passcode;
ok(reset.status === 200 && A.isPasscodeShape(pass2) && pass2 !== pass1, 'new passcode: 200, a fresh passcode');
ok((await call('GET', '/api/auth/me', null, in1.cookie)).status === 401, 'new passcode signs that person out');
ok((await call('POST', '/api/auth/login', { email: 'ana@sa.test', password: pass1 })).status === 401, 'the old passcode no longer signs in');
const in2 = await call('POST', '/api/auth/login', { email: 'ana@sa.test', password: pass2 });
ok(in2.status === 200, 'the new passcode signs in');
const typed = await call('PUT', `/api/admin/people/${add.json.id}/password?org=${org}`, { password: newPasscode() }, so.cookie);
ok(typed.status === 400, 'a passcode-shaped password typed by a client is still refused by the password rule (400)');
const mem = await call('GET', `/api/admin/users?org=${org}`, null, in2.cookie);
ok(mem.status === 403 && mem.json.detail === 'Only owners can manage access.', 'a member gets 403 with { detail } on the admin routes');
ok((await call('POST', `/api/admin/users/${add.json.id}/reset?org=${org}`, null, in2.cookie)).status === 403, 'a member cannot make a passcode');
{ const c = await call('GET', `/api/admin/users/credentials?org=${org}`, null, so.cookie); ok(c.status >= 400 && !c.text.includes('passcode'), `GET /api/admin/users/credentials is not a route (${c.status})`); }
const after = await rec(call('GET', `/api/admin/log?org=${org}&limit=100`, null, so.cookie));
const logRows = await db.all('SELECT * FROM access_log');
const secretsSeen = [pass1, pass2].filter(p => answers.slice(0).some((t, i) => t.includes(p) && t !== add.text && t !== reset.text)
  || JSON.stringify(logRows).includes(p) || after.text.includes(p) || logs.some(l => l.includes(p)));
ok(!secretsSeen.length, 'no other answer, access-log row, log line or server log line contains a passcode');
ok(!JSON.stringify(logRows).match(/[0-9a-f]{32}:[0-9a-f]{64}/), 'no access-log row contains a password hash');
ok(after.json.lines.some(l => l.method === 'password' && l.path.includes('server passcode')), 'the log names the event ("server passcode"), never the value');
console.log = orig.log; console.error = orig.error; console.warn = orig.warn;
srv.close();

// ---- (3) the browser adapter
const seen = [];
const f = orgFetch(7, async (url, opts) => { seen.push([url, opts && opts.method]); return { ok: true, status: 200, json: async () => ({}) }; });
await f('/api/admin/users'); await f('/api/admin/log?limit=300');
ok(same(seen.map(s => s[0]), ['/api/admin/users?org=7', '/api/admin/log?limit=300&org=7']), 'orgFetch adds ?org= to every admin call');
const creds = await offlineCredentials(async () => ({ users: [{ id: 'a', name: 'Ana', emails: ['a@x.test'], access: 'member' }] }))(['a']);
ok(creds.credentials.length === 1 && !('passcode' in creds.credentials[0]), 'Copy selected / Copy all copy names and e-mails, never a passcode (no server route)');
{ const hits = [];
  const m = idMapped({ add: async () => ({ id: 'uuid-1', passcode: 'x' }), change: async (id) => hits.push('change ' + id), reset: async (id) => hits.push('reset ' + id), remove: async (id) => hits.push('remove ' + id) });
  await m.add({ id: 'ana' }); await m.change('ana', {}); await m.reset('ana'); await m.remove('other');
  ok(same(hits, ['change uuid-1', 'reset uuid-1', 'remove other']), 'after Add, the panel\'s own id reaches the server id (Save / New passcode / Remove on the fresh form)'); }
ok(SOLV_ACCESS_LABELS.admin.includes('owner') && SOLV_ACCESS_LABELS.top.includes('editor') && SOLV_ACCESS_LABELS.member.includes('viewer'), 'access labels name the Solvarium roles');
const rows = [
  { id: 'FB-aaaaaaaaaaaa', status: 'open', text: 'One', screen: 'F12', author: 'O', createdAt: '2026-01-02T03:04:05.000Z', pins: [{}] },
  { id: 'FB-bbbbbbbbbbbb', status: 'fixed', text: 'Two', screen: '', author: 'O', createdAt: '2026-01-01T00:00:00.000Z', pins: [], commit: 'abc1234' },
];
const fapi = feedbackApiFor({ org: 7, fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ rows, total: 2 }) }) });
const l = await fapi.list('open');
ok(l.items.length === 1 && l.items[0].summary === 'One' && l.items[0].items === 1 && same(l.counts, { open: 1, in_progress: 0, fixed: 1, wont_fix: 0 }), 'feedback list: shared items + counts from the stored rows');
ok((await fapi.list('')).items.length === 2, 'feedback list: All');
ok(noteMarkdown(rows[1]).includes('**Feedback:** Two') && noteMarkdown(rows[1]).includes('abc1234') && F.summaryOf(noteMarkdown(rows[1])) === 'Two', 'note Markdown: the shared summary rule reads it');

console.log(failed ? `\n${failed} shared access check(s) failed` : '\nall shared access checks passed');
process.exit(failed ? 1 : 0);
