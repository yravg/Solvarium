// Operator access to a customer workspace (ADM-010) over real HTTP on a throwaway database: only an operator, a reason on every call, read-only,
// and every access in the customer's own audit trail. Usage: npm run test:server-operator
import { createServer } from 'node:http';
import { openTestDb } from '../../server/db/index.mjs';
import { createApp } from '../../server/index.mjs';
import { memoryMailer } from '../../server/auth.mjs';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const mailer = memoryMailer(), db = await openTestDb();
const srv = createServer(createApp({ db, mailer, operators: ['op@example.com'], ai: { fetchImpl: async () => { throw new Error('no network in tests'); } } }));
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}`;
const call = async (method, path, body, session) => {
  const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(session ? { authorization: 'Bearer ' + session } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text(); let json = null; try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { status: res.status, body: json, cookie: res.headers.get('set-cookie') || '' };
};
const signIn = async (email) => {
  await call('POST', '/api/auth/link', { email });
  const m = [...mailer.outbox].reverse().find(x => x.to === email), t = /signin=([\w-]+)/.exec(m.text);
  const r = await call('POST', '/api/auth/signin', { token: t[1], name: email.split('@')[0] });
  return (/sm_session=([^;]+)/.exec(r.cookie) || [])[1];
};
try {
  const ana = await signIn('ana@example.com'), op = await signIn('op@example.com');
  const A = (await call('POST', '/api/orgs', { name: 'Customer A' }, ana)).body.id;
  await call('PUT', `/api/orgs/${A}/records/project/p1`, { data: { name: 'Tower' } }, ana);
  await call('PUT', `/api/orgs/${A}/records/session/all`, { data: { sessions: [{ id: 's1', title: 'private chat' }] } }, ana); // home-hub: chat sessions are private
  const path = `/api/ops/orgs/${A}/read`, reason = 'Support ticket 4411: import fails';

  console.log('who may');
  ok((await call('POST', path, { reason }, ana)).status === 404, 'a customer member (not an operator) gets 404: the door does not exist for them');
  ok((await call('POST', path, { reason })).status === 401, 'no session is refused');
  ok((await call('POST', path, { reason }, op)).status === 200, 'an operator with a reason reads the record list');

  console.log('reason and scope');
  const n0 = (await call('GET', `/api/orgs/${A}/audit`, null, ana)).body.total;
  ok((await call('POST', path, {}, op)).status === 400 && (await call('POST', path, { reason: 'short' }, op)).status === 400, 'no reason, or a short one, is refused with 400 and no data');
  ok((await call('GET', `/api/orgs/${A}/audit`, null, ana)).body.total === n0, 'a refused call writes no audit row');
  ok((await call('POST', `/api/ops/orgs/9999/read`, { reason }, op)).status === 404, 'an unknown organisation is 404');
  const list = await call('POST', path, { reason }, op);
  ok(list.body.records.some(r => r.kind === 'project' && r.id === 'p1') && !JSON.stringify(list.body).includes('Tower'), 'the list is metadata only, no record payload');
  const one = await call('POST', path, { reason, kind: 'project', id: 'p1' }, op);
  ok(one.status === 200 && one.body.record.data.name === 'Tower', 'one named record is read with its data');
  ok((await call('POST', path, { reason, kind: 'project', id: 'nope' }, op)).status === 404, 'a record that does not exist is 404');
  ok(!list.body.records.some(r => r.kind === 'session'), 'chat sessions are not in the operator\'s record list (owner decision 2026-11-03)');
  ok((await call('POST', path, { reason, kind: 'session', id: 'all' }, op)).status === 404, 'a chat session cannot be read through operator access (404, as if absent)');
  ok((await call('PUT', `/api/orgs/${A}/records/project/p1`, { data: { name: 'x' } }, op)).status === 404, 'the operator has no write route into the workspace');

  console.log('audited in the customer trail');
  const rows = (await call('GET', `/api/orgs/${A}/audit?action=operator-access`, null, ana)).body.rows;
  ok(rows.length === 3 && rows.every(r => r.user === 'op@example.com' && r.message === reason), 'the customer sees each successful access: who and why (3 rows)');
  ok(rows.map(r => r.subject).join() === 'record list,record list,project/p1', 'each row names what was read');
  let refused = false; try { await db.run('UPDATE audit_log SET message = ? WHERE action = ?', 'x', 'operator-access'); } catch { refused = true; }
  ok(refused, 'the rows cannot be edited afterwards, even from SQL');

  console.log('support access (P-07): per project, default allow');
  const edInv = await call('POST', `/api/orgs/${A}/invites`, { email: 'ed@example.com', role: 'editor' }, ana);
  const ed = await signIn('ed@example.com');
  ok((await call('POST', '/api/invites/accept', { token: edInv.body.token }, ed)).status === 200, 'an editor joins the organisation');
  const support = `/api/orgs/${A}/projects/p1/support`;
  const before = (await call('GET', `/api/orgs/${A}/audit?action=support-access`, null, ana)).body.total;
  const bad = await call('PUT', support, { allow: 'no' }, ana);
  ok(bad.status === 400 && !JSON.stringify(bad.body).includes('Tower'), 'allow must be a boolean; a bad body is 400 and returns no project data');
  ok((await call('GET', `/api/orgs/${A}/audit?action=support-access`, null, ana)).body.total === before, 'a refused change writes no audit row');
  ok((await call('PUT', support, { allow: false }, ed)).status === 403, 'an editor who does not own the project cannot change support access');
  ok((await call('PUT', support, { allow: false })).status === 401, 'no session cannot change it');
  const off = await call('PUT', support, { allow: false }, ana);
  ok(off.status === 200 && off.body.allow === false, 'the organisation owner turns support access off');
  const denied = await call('POST', path, { reason, kind: 'project', id: 'p1' }, op);
  ok(denied.status === 403 && /support staff/i.test(denied.body.error) && !JSON.stringify(denied.body).includes('Tower'), 'support off: the operator is refused with 403 and the payload is not returned');
  const deniedRows = (await call('GET', `/api/orgs/${A}/audit?action=operator-access`, null, ana)).body.rows.filter(r => r.result === 'denied');
  ok(deniedRows.length === 1 && deniedRows[0].user === 'op@example.com' && deniedRows[0].message === reason && deniedRows[0].subject === 'project/p1', 'the refusal is an audit row: who, why, and which project');
  const listed = await call('POST', path, { reason }, op);
  ok(listed.status === 200 && !listed.body.records.some(r => r.kind === 'project' && r.id === 'p1'), 'the record list leaves out a project support may not open');
  await call('PUT', `/api/orgs/${A}/records/version/v9`, { project: 'p1', data: { secret: 'hidden-payload' } }, ana);
  const ver = await call('POST', path, { reason, kind: 'version', id: 'v9' }, op);
  ok(ver.status === 403 && !JSON.stringify(ver.body).includes('hidden-payload'), 'a version of that project is refused too, with no payload');
  const still = await call('POST', path, { reason, kind: 'project', id: 'p2' }, op);
  await call('PUT', `/api/orgs/${A}/records/project/p2`, { data: { name: 'Other' } }, ana);
  const open2 = await call('POST', path, { reason, kind: 'project', id: 'p2' }, op);
  ok(open2.status === 200 && open2.body.record.data.name === 'Other', 'a project with no support row stays open (the default is unchanged)');
  const on = await call('PUT', support, { allow: true }, ana);
  ok(on.status === 200 && on.body.allow === true, 'the owner turns support access back on');
  const again = await call('POST', path, { reason, kind: 'project', id: 'p1' }, op);
  ok(again.status === 200 && again.body.record.data.name === 'Tower', 'support on: the operator reads the project again');
  const readRows = (await call('GET', `/api/orgs/${A}/audit?action=operator-access`, null, ana)).body.rows.filter(r => r.result === 'read' && r.subject === 'project/p1');
  ok(readRows.length >= 2, 'opening it again is audited');
  const changes = (await call('GET', `/api/orgs/${A}/audit?action=support-access`, null, ana)).body.rows;
  ok(changes.length === 2 && changes.every(r => r.user === 'ana@example.com') && changes.map(r => r.result).join() === 'block,allow', 'each change is audited under the owner');
  ok(still.status === 404, 'reading a project that does not exist stays 404');
} finally { srv.close(); await db.close(); }
console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exitCode = fails ? 1 : 0; // no process.exit: leaving while the database worker closes aborts libuv on Windows (UV_HANDLE_CLOSING)
