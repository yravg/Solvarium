// Cross-account isolation (pre-mortem D3): account B must never read, write, delete, list or export account A's organisation data,
// on ANY route. Part 1 pins the project-scoped routes with real ids and checks A's data survives. Part 2 sweeps every route of the
// ROUTES table that names an organisation: B (a stranger) and a caller with no session must get 401/403/404, never data.
// Part 3: the operator door and the ops pages refuse a customer. Usage: npm run test:server-isolation
import { createServer } from 'node:http';
import { openTestDb } from '../../server/db/index.mjs';
import { createApp } from '../../server/index.mjs';
import { memoryMailer } from '../../server/auth.mjs';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const mailer = memoryMailer(), db = await openTestDb();
const handler = createApp({ db, mailer, operators: ['op@example.com'], ai: { fetchImpl: async () => { throw new Error('no network in tests'); } } });
const srv = createServer(handler);
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}`;
const call = async (method, path, body, session) => {
  const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(session ? { authorization: 'Bearer ' + session } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text(); let json = null; try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { status: res.status, body: json, text, cookie: res.headers.get('set-cookie') || '' };
};
const signIn = async (email) => {
  await call('POST', '/api/auth/link', { email });
  const m = [...mailer.outbox].reverse().find(x => x.to === email), t = /signin=([\w-]+)/.exec(m.text);
  const r = await call('POST', '/api/auth/signin', { token: t[1], name: email.split('@')[0] });
  return (/sm_session=([^;]+)/.exec(r.cookie) || [])[1];
};
const SECRET = 'ZZ-secret-of-A-ZZ';
const denied = (r) => [401, 403, 404].includes(r.status) && !r.text.includes(SECRET);

try {
  const a = await signIn('ana@example.com'), b = await signIn('bob@example.com');
  const A = (await call('POST', '/api/orgs', { name: 'A org' }, a)).body.id, B = (await call('POST', '/api/orgs', { name: 'B org' }, b)).body.id;
  ok(A && B && A !== B, 'two accounts, two organisations');

  // seed A: every record kind (the gated ones straight in the table: the plan gate is not what is under test)
  const ts = new Date().toISOString(), owner = await db.get('SELECT id FROM users WHERE email = ?', 'ana@example.com');
  const ins = (kind, id, project, data) => db.run('INSERT INTO records (account_id, kind, id, project, data, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)', Number(A), kind, id, project, JSON.stringify(data), owner.id, ts);
  await ins('project', 'index', null, { seq: 1, projects: [{ id: 'p1', name: SECRET, kind: 'project', cutoffs: [{ id: 'v1' }] }] });
  await ins('version', 'v1', 'p1', { note: SECRET });
  await ins('scenario', 's1', 'p1', { note: SECRET });
  for (const k of ['update', 'lesson', 'benchmark', 'setting']) await ins(k, 'k1', 'p1', { note: SECRET });
  await ins('session', 'u.' + owner.id, null, { note: SECRET });
  const hasData = async (kind, id) => (await call('GET', `/api/orgs/${A}/records/${kind}/${id}`, null, a)).text.includes(SECRET);
  ok(await hasData('version', 'v1'), 'A reads its own version (the seed works)');

  // Part 1: record routes, every kind, every verb, B against A's ids
  console.log('# part 1: records');
  for (const kind of ['project', 'version', 'scenario', 'update', 'session', 'lesson', 'benchmark', 'setting']) {
    const id = kind === 'project' ? 'index' : kind === 'session' ? 'u.' + owner.id : kind === 'version' ? 'v1' : kind === 'scenario' ? 's1' : 'k1';
    const url = `/api/orgs/${A}/records/${kind}`;
    ok(denied(await call('GET', url, null, b)), `list ${kind} as B`);
    ok(denied(await call('GET', `${url}/${id}`, null, b)), `get ${kind}/${id} as B`);
    ok(denied(await call('PUT', `${url}/${id}`, { data: { hacked: 1 }, project: 'p1' }, b)), `put ${kind}/${id} as B`);
    ok(denied(await call('DELETE', `${url}/${id}`, null, b)), `delete ${kind}/${id} as B`);
    ok(denied(await call('GET', `${url}?q=${SECRET}`, null, b)), `search ${kind} as B`);
    ok(denied(await call('GET', `${url}/${id}`)), `get ${kind}/${id} with no session`);
    ok(await hasData(kind, id), `A's ${kind}/${id} is untouched`);
  }
  // B writing into A's org with B's own org id must not land in A, and B's org must not show A's rows
  await call('PUT', `/api/orgs/${B}/records/lesson/k1`, { data: { mine: 1 } }, b);
  ok(!(await call('GET', `/api/orgs/${B}/records/version/v1`, null, b)).text.includes(SECRET), "B's own org does not serve A's version id");
  ok(!(await call('GET', `/api/orgs/${B}/records/lesson`, null, b)).text.includes(SECRET), "B's own lesson list holds none of A's");

  // project grants, folders, comments, export, audit, members, tokens, webhooks, plan
  console.log('# part 1b: other project-scoped routes');
  const pj = `/api/orgs/${A}/projects/p1`;
  for (const [m, p, body] of [
    ['GET', `${pj}/access`], ['PUT', `${pj}/access/2`, {}], ['DELETE', `${pj}/access/1`],
    ['GET', `${pj}/support`], ['PUT', `${pj}/support`, { allow: true }], ['PUT', `${pj}/folder`, { folder: 'x' }],
    ['GET', `/api/orgs/${A}/project-folders`], ['POST', `/api/orgs/${A}/project-folders`, { name: 'x' }],
    ['GET', `/api/orgs/${A}/export`], ['GET', `/api/orgs/${A}/audit`], ['POST', `/api/orgs/${A}/audit`, { action: 'x' }],
    ['GET', `/api/orgs/${A}/comments`], ['POST', `/api/orgs/${A}/comments`, { text: 'hi', project: 'p1' }], ['DELETE', `/api/orgs/${A}/comments/1`],
    ['GET', `/api/orgs/${A}/feed`], ['GET', `/api/orgs/${A}/presence`], ['GET', `/api/orgs/${A}/access-requests`],
    ['GET', `/api/orgs/${A}/members`], ['GET', `/api/orgs/${A}/invites`], ['POST', `/api/orgs/${A}/invites`, { email: 'x@example.com', role: 'owner' }],
    ['PUT', `/api/orgs/${A}/members/1`, { role: 'viewer' }], ['GET', `/api/orgs/${A}/tokens`], ['POST', `/api/orgs/${A}/tokens`, { label: 'x' }],
    ['GET', `/api/orgs/${A}/webhooks`], ['POST', `/api/orgs/${A}/webhooks`, { url: 'https://example.com/h', events: ['schedule.saved'] }],
    ['GET', `/api/v1/orgs/${A}/schedules`], ['GET', `/api/v1/orgs/${A}/schedules/v1`], ['GET', `/api/v1/orgs/${A}/reports`],
    ['POST', `/api/orgs/${A}/scripts/run`, { script: 'x' }], ['POST', `/api/orgs/${A}/mcp?version=v1`, { jsonrpc: '2.0', id: 1, method: 'tools/list' }],
  ]) ok(denied(await call(m, p, body, b)), `${m} ${p.replace(String(A), 'A')} as B`);
  ok((await call('GET', `/api/orgs/${A}/members`, null, a)).status === 200, 'A still reads its own members');

  // Part 2: sweep every route that names an organisation
  console.log('# part 2: route sweep');
  const fill = (re, org) => {
    let src = re.source, first = true;
    if (/\((?:[^()]*\()/.test(src)) return null; // nested groups: the local-only stubs
    src = src.replace(/\(([^()]*)\)/g, (_, g) => { if (first && /\\w-/.test(g)) { first = false; return org; } first = false; if (g === '\\d+') return '1'; if (g.includes('|')) return g.split('|')[0]; if (g === '[a-z]+') return 'lesson'; return /\./.test(g) ? 'ext.x1' : /^[a-z]/.test(g) ? 'a1' : 'x1'; });
    return src.replace(/^\^|\$$/g, '').split('\\/').join('/').split('\\.').join('.');
  };
  const BODY = { allow: true, role: 'viewer', email: 'x@example.com', name: 'x', url: 'https://example.com/h', text: 'x', data: {} };
  let swept = 0;
  for (const [method, re, , signedIn] of handler.routes) {
    if (!re.source.includes('orgs') || re.source.endsWith("orgs$")) continue; // POST /api/orgs creates the caller's own
    const p = fill(re, String(A));
    if (!p) continue;
    swept++;
    const r = await call(method, p, method === 'GET' || method === 'DELETE' ? null : BODY, b);
    // the one door open to a stranger on purpose: asking for access (a pending row; the answer is only { id, status })
    if (/access-requests$/.test(p) && method === 'POST') { ok(r.status === 200 && Object.keys(r.body).sort().join() === 'id,status', 'B may ask for access and learns nothing else'); continue; }
    ok(denied(r), `B  ${method} ${p.replace(String(A), 'A')} -> ${r.status}`);
    if (signedIn) { const n = await call(method, p, method === 'GET' || method === 'DELETE' ? null : BODY); ok(n.status === 401, `anon ${method} ${p.replace(String(A), 'A')} -> ${n.status}`); }
  }
  ok(swept > 60, `swept ${swept} org routes`);

  // Part 3: operator door and ops pages are not for customers
  console.log('# part 3: operator door');
  ok(denied(await call('POST', `/api/ops/orgs/${A}/read`, { reason: 'looking around the data' }, b)), 'customer B cannot use the operator door');
  ok(denied(await call('GET', '/api/ops/usage', null, b)), 'customer B cannot read /api/ops/usage');
  ok(denied(await call('GET', '/api/ops/security', null, b)), 'customer B cannot read /api/ops/security');
  ok(denied(await call('GET', '/api/admin/plans', null, b)), 'customer B cannot read /api/admin/plans');
  // Part 4: platform-admin routes (store review, author verification, extension kill list) refuse a customer; a token of org B is bound to B
  console.log('# part 4: admin routes and tokens');
  for (const [m, p, body] of [
    ['GET', '/api/store/review'], ['POST', '/api/store/submissions/1/review', { decision: 'approve' }],
    ['PUT', '/api/store/authors/x/verified', { verified: true }],
    ['POST', '/api/extensions/kill-list', { key: 'x.y', reason: 'z' }], ['DELETE', '/api/extensions/kill-list/x.y'],
  ]) { const r = await call(m, p, body, b); ok(r.status === 403 || r.status === 404, `${m} ${p} as a customer -> ${r.status}`); }
  const tk = await call('POST', `/api/orgs/${B}/tokens`, { label: 'bob' }, b), tok = tk.body && (tk.body.token || tk.body.secret);
  if (tok) {
    for (const [m, p, body] of [
      ['GET', `/api/v1/orgs/${A}/schedules`], ['GET', `/api/v1/orgs/${A}/reports`],
      ['POST', `/api/orgs/${A}/scripts/run`, { script: 'x' }], ['POST', `/api/orgs/${A}/mcp?version=v1`, { jsonrpc: '2.0', id: 1, method: 'tools/list' }],
      ['GET', `/api/orgs/${A}/records/version/v1`],
    ]) ok(denied(await call(m, p, body, tok)), `B's token: ${m} ${p.replace(String(A), 'A')}`);
  } else ok(false, 'B can mint its own token (shape: ' + Object.keys(tk.body || {}) + ')');
} catch (e) { console.error(e); fails++; } finally {
  srv.close(); await db.close();
}
console.log(fails ? `\n${fails} FAILED` : '\nserver isolation: all passed');
process.exitCode = fails ? 1 : 0;
