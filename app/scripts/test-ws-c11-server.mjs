// F30 hosted API over real HTTP on a throwaway in-memory database (SP-15-14, SP-16-07): POST /api/orgs/:org/scripts/run, tenant isolation, roles,
// HTTP 402 on an archived project, personal API tokens scoped to a role, and the OpenAPI listing equal to the routes the server registers.
// Usage: node --no-warnings scripts/test-ws-c11-server.mjs
import { createServer } from 'node:http';
import { openTestDb } from '../../server/db/index.mjs';
import { createApp } from '../../server/index.mjs';
import { memoryMailer } from '../../server/auth.mjs';
import { ROUTES, shapeOf, openApi } from '../src/workspace/logic/hostedApi.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`));

const mailer = memoryMailer();
const db = await openTestDb();
const app = createApp({ db, mailer });
const srv = createServer(app);
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}`;
const call = async (method, path, body, session) => {
  const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(session ? { authorization: 'Bearer ' + session } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json().catch(() => null), cookie: res.headers.get('set-cookie') || '' };
};
const signIn = async (email) => {
  await call('POST', '/api/auth/link', { email });
  const m = [...mailer.outbox].reverse().find(x => x.to === email);
  const r = await call('POST', '/api/auth/signin', { token: /signin=([\w-]+)/.exec(m.text)[1], name: email.split('@')[0] });
  return (/sm_session=([^;]+)/.exec(r.cookie) || [])[1];
};

try {
  const ana = await signIn('ana@example.com'), vi = await signIn('vi@example.com'), bo = await signIn('bo@example.com'), ed = await signIn('ed@example.com');
  const A = (await call('POST', '/api/orgs', { name: 'Org A' }, ana)).body.id;
  const B = (await call('POST', '/api/orgs', { name: 'Org B' }, bo)).body.id;
  for (const [email, role, who] of [['vi@example.com', 'viewer', vi], ['ed@example.com', 'editor', ed]]) {
    await call('POST', `/api/orgs/${A}/invites`, { email, role }, ana);
    const inv = [...mailer.outbox].reverse().find(x => x.to === email);
    await call('POST', '/api/invites/accept', { token: /invite=([\w-]+)/.exec(inv.text)[1] }, who);
  }
  const run = (org, body, who) => call('POST', `/api/orgs/${org}/scripts/run`, body, who);
  const READ = 'CREATEPROJFILE ();\nPROJCALCSCHED ();';

  console.log('the run');
  const r1 = await run(A, { script: 'SETFILEEXPIMP (TEXT : in);\nPROJCALCSCHED ();' }, ana);
  eq([r1.status, r1.body.exit], [200, 2], 'a member runs a script; no project is open, so the run aborts with exit 2 (200: the call itself worked)');
  ok(Array.isArray(r1.body.log) && r1.body.stats.statements === 2, 'the body is the run report');
  eq((await run(A, { script: '' }, ana)).status, 400, 'no script: 400');
  eq((await run(A, { script: 'X', files: { a: 3 } }, ana)).status, 400, 'a file that is not text: 400');
  eq((await run(A, { script: 'X'.repeat(1000001) }, ana)).status, 413, 'a script over the limit: 413');
  eq((await run(A, { script: READ })).status, 401, 'no session, no token: 401');
  const dry = await run(A, { script: 'FOO ();', dryRun: true, skipUnsupported: true }, ana);
  ok(dry.status === 200 && dry.body.dryRun === true, 'dryRun and skipUnsupported are accepted');

  console.log('tenant isolation');
  eq((await run(B, { script: READ }, ana)).status, 404, 'a member of A runs in B: 404, not 403');
  const imp = await call('POST', `/api/orgs/${B}/plan/import`, { identity: { short: 'BPROJ' }, name: 'B project' }, bo);
  const bProj = imp.body.projectId;
  eq((await run(A, { script: READ, project: { id: bProj } }, ana)).status, 404, 'a project id of another organisation is 404 in A');

  console.log('roles');
  const view = await run(A, { script: 'PROJSAVEAS (X, 1, out);' }, vi);
  eq([view.status, view.body.exit, view.body.code], [403, 2, 'forbidden'], 'a viewer running a writing command: 403 with the report up to the refusal');
  eq((await run(A, { script: 'PROJSAVEAS (X, 1, out);' }, ed)).status, 200, 'an editor (planner) may start the write (the run itself aborts without a project: exit 2, still HTTP 200)');
  const log = await call('GET', `/api/orgs/${A}/audit?action=script`, null, ana);
  ok(log.body.rows.length >= 5 && log.body.rows.every(x => x.action === 'script'), 'every run is one audit row');

  console.log('402 on an archived project');
  const pa = (await call('POST', `/api/orgs/${A}/plan/import`, { identity: { short: 'RIV' }, name: 'Riverside' }, ana)).body.projectId;
  const live = await run(A, { script: 'PROJSAVEAS (X, 1, out);', project: { id: pa } }, ana);
  ok(live.status !== 402, 'an active project: no entitlement refusal');
  eq((await call('POST', `/api/orgs/${A}/plan/archive`, { projectId: pa }, ana)).status, 200, 'archive it');
  const arch = await run(A, { script: 'PROJSAVEAS (X, 1, out);', project: { id: pa } }, ana);
  eq([arch.status, arch.body.code], [402, 'entitlement_project_archived'], 'a writing script on an archived project: HTTP 402');
  const rd = await run(A, { script: 'PROJCALCSCHED ();', project: { id: pa } }, ana);
  ok(rd.status !== 402, 'a script that only reads is not refused');

  console.log('personal API tokens');
  const mint = await call('POST', `/api/orgs/${A}/tokens`, { label: 'nightly', role: 'viewer' }, ana);
  ok(mint.status === 200 && /^smt_/.test(mint.body.token) && mint.body.role === 'viewer', 'a member mints a viewer token; the secret is shown once');
  const tok = mint.body.token;
  eq((await run(A, { script: 'PROJSAVEAS (X, 1, out);' }, tok)).status, 403, 'the admin\'s viewer token runs as a viewer: 403 on a write');
  eq((await run(A, { script: 'PROJCALCSCHED ();' }, tok)).status, 200, 'it reads');
  eq((await run(B, { script: READ }, tok)).status, 404, 'a token belongs to one organisation: 404 in another');
  eq((await call('GET', `/api/orgs/${A}/plan`, null, tok)).status, 401, 'a token opens the run route only');
  eq((await call('POST', `/api/orgs/${A}/tokens`, { role: 'admin' }, ed)).status, 403, 'an editor cannot mint an admin token');
  const adm = (await call('POST', `/api/orgs/${A}/tokens`, { role: 'admin' }, vi));
  eq(adm.status, 403, 'a viewer cannot mint a planner or admin token');
  const list = await call('GET', `/api/orgs/${A}/tokens`, null, ana);
  ok(list.body.tokens.length === 1 && !JSON.stringify(list.body).includes(tok), 'the list never shows the secret');
  const stored = await db.all('SELECT token_hash FROM api_tokens');
  ok(stored.every(x => x.token_hash !== tok && x.token_hash.length === 64), 'only a hash is stored');
  eq((await call('DELETE', `/api/orgs/${A}/tokens/${mint.body.id}`, null, ana)).body, { revoked: true }, 'revoke');
  eq((await run(A, { script: 'PROJCALCSCHED ();' }, tok)).status, 401, 'a revoked token stops at once');

  console.log('the token panel client (F30)');
  const TA = await import('../src/workspace/logic/tokenApi.js');
  const asAna = TA.tokenClient(async (m, p, b) => { const r = await call(m, p, b, ana); return { status: r.status, body: r.body }; }, A);
  const asEd = TA.tokenClient(async (m, p, b) => { const r = await call(m, p, b, ed); return { status: r.status, body: r.body }; }, A);
  const m1 = await asAna.mint({ role: 'planner', label: 'panel' });
  ok(m1.ok && /^smt_/.test(m1.token) && m1.role === 'planner' && m1.masked.startsWith('smt_') && !m1.masked.includes(m1.token.slice(6, 20)), 'the client mints a planner token and returns it masked beside the one-time secret');
  const l1 = await asAna.list();
  const mine1 = l1.rows.find(r => r.id === m1.id) || {};
  eq([l1.ok, mine1.role, mine1.label, mine1.revoked], [true, 'planner', 'panel', false], 'the list gives scope, label and state (the secret is never in it)');
  ok(l1.rows.every(r => /^smt_\u2022+$/.test(r.masked)), 'each row shows the token masked');
  const bad = await asEd.mint({ role: 'admin' });
  eq([bad.ok, bad.status], [false, 403], 'an editor cannot mint an admin token: the server says 403 and the client reports it');
  const rv = await asAna.revoke(m1.id);
  eq(rv.ok, true, 'revoke');
  eq((await asAna.list()).rows.find(r => r.id === m1.id).revoked, true, 'the row is marked revoked');
  eq((await asAna.revoke(99999)).status, 404, 'revoking an unknown token: 404');
  eq((await TA.tokenClient(async () => { throw new Error('offline'); }, A).list()).ok, false, 'no server: a refusal the user can read, not a crash');

  console.log('OpenAPI');
  const live2 = app.routes.filter(([, re]) => !/agents\\\/cli/.test(re.source)).map(([m, re]) => m + ' ' + shapeOf(re.source)).sort(); // the local-only CLI / fs stubs answer 501 on a hosted server: not part of the hosted API
  const listed = ROUTES.map(r => r.method + ' ' + shapeOf(r.path)).sort();
  eq(listed, live2, 'ROUTES lists exactly the routes the server registers');
  const oa = await call('GET', '/api/openapi.json');
  eq([oa.status, oa.body.openapi, Object.keys(oa.body.paths).length], [200, '3.0.3', Object.keys(openApi().paths).length], 'GET /api/openapi.json serves the listing');
} finally { srv.close(); await db.close(); }
console.log(fails ? `\n${fails} failed` : '\nall passed');
process.exit(fails ? 1 : 0);
