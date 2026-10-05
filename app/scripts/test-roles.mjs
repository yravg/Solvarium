// Project roles (T-12-04): the app's role rules (src/projects/role.js) and the API refusing the same actions,
// over real HTTP on a throwaway in-memory database. Usage: npm run test:roles
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { ROLES, canEdit, canManage, roleFromMe, getRole, setRole } from '../src/projects/role.js';
import { openTestDb } from '../../server/db/index.mjs';
import { createApp } from '../../server/index.mjs';
import { memoryMailer } from '../../server/auth.mjs';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };

console.log('role rules in the app');
ok(ROLES.join() === 'owner,editor,approver,viewer', 'four roles: owner, editor, approver (FEAT-20: reads and signs off), viewer');
ok(canEdit('owner') && canEdit('editor') && !canEdit('viewer'), 'owners and editors accept and save; viewers do not');
ok(canManage('owner') && !canManage('editor') && !canManage('viewer'), 'only owners manage members');
const me = { user: { id: 'u' }, orgs: [{ id: 7, role: 'viewer' }, { id: 9, role: 'editor' }] };
ok(roleFromMe(me) === 'viewer' && roleFromMe(me, 9) === 'editor', 'the role comes from the active organisation in /api/auth/me');
ok(roleFromMe(null) === 'owner' && roleFromMe({ orgs: [] }) === 'owner', 'signed out, or with no organisation, you own your own browser');
setRole('viewer'); ok(getRole() === 'viewer', 'setRole stores the role'); setRole('nonsense'); ok(getRole() === 'owner', 'an unknown role falls back to owner');

console.log('the screens read the role');
const src = (f) => readFileSync(new URL('../src/views/' + f, import.meta.url), 'utf8');
ok(/viewOnly = !canEdit\(useRole\(\)\)/.test(src('AgentTab.jsx')) && /viewOnly \? <span[^>]*data-testid="agent-view-only"/.test(src('AgentTab.jsx')), 'AgentTab shows "View only" instead of Accept for a viewer');
ok(/<fieldset disabled=\{viewOnly\}/.test(src('DataTab.jsx')), 'DataTab disables every input and button for a viewer');
ok(/member-role-/.test(src('AccountSettings.jsx')) && /member-invite-/.test(src('AccountSettings.jsx')), 'the Members panel has a role picker and an invite form for owners');

console.log('the API refuses the same actions');
const mailer = memoryMailer();
const db = await openTestDb();
const srv = createServer(createApp({ db, mailer }));
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}`;
const call = async (method, path, body, s) => { const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(s ? { authorization: 'Bearer ' + s } : {}) }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, body: await r.json().catch(() => null), cookie: r.headers.get('set-cookie') || '' }; };
const link = (to) => /signin=([\w-]+)/.exec([...mailer.outbox].reverse().find(x => x.to === to).text)[1];
const signIn = async (email) => { await call('POST', '/api/auth/link', { email }); return /sm_session=([^;]+)/.exec((await call('POST', '/api/auth/signin', { token: link(email) })).cookie)[1]; };
try {
  const ana = await signIn('ana@example.com');
  const A = (await call('POST', '/api/orgs', { name: 'Org A' }, ana)).body.id;
  const inv = await call('POST', `/api/orgs/${A}/invites`, { email: 'vi@example.com', role: 'viewer' }, ana);
  const vi = await signIn('vi@example.com');
  await call('POST', '/api/invites/accept', { token: inv.body.token }, vi);
  await call('PUT', `/api/orgs/${A}/records/project/p1`, { data: { name: 'x' } }, ana);
  ok(roleFromMe((await call('GET', '/api/auth/me', null, vi)).body) === 'viewer', 'the invited viewer signs in as viewer');
  ok((await call('GET', `/api/orgs/${A}/records/project/p1`, null, vi)).status === 200, 'a viewer can open the project');
  ok((await call('PUT', `/api/orgs/${A}/records/project/p1`, { data: { name: 'changed' } }, vi)).status === 403, 'a viewer saving a project directly gets 403');
  ok((await call('PUT', `/api/orgs/${A}/records/version/v2`, { project: 'p1', data: {} }, vi)).status === 403, 'a viewer saving an accepted-proposal version directly gets 403');
  const viId = (await call('GET', '/api/auth/me', null, vi)).body.user.id;
  ok((await call('PUT', `/api/orgs/${A}/members/${viId}`, { role: 'editor' }, vi)).status === 403, 'a viewer cannot promote themself');
  ok((await call('PUT', `/api/orgs/${A}/members/${viId}`, { role: 'editor' }, ana)).status === 200, 'the owner makes them an editor from the Members panel');
  ok((await call('PUT', `/api/orgs/${A}/records/project/p1`, { data: { name: 'changed' } }, vi)).status === 200, 'as editor the same save now succeeds');
} finally { srv.closeAllConnections(); await new Promise(r => srv.close(r)); await db.close(); }

console.log(fails ? '\n✗ ' + fails + ' failed' : '\n✓ roles suite passed');
process.exitCode = fails ? 1 : 0;
