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

  console.log('per-project access (T-10-02): the uploader owns a project, others open it only after a grant');
  const idx = `/api/orgs/${A}/records/project/index`;
  const projectsOf = async (s) => { const r = await call('GET', idx, null, s); return r.status === 200 ? JSON.parse(r.body.data).projects.map(p => p.id) : []; };
  const listed = async (s, kind) => (await call('GET', `/api/orgs/${A}/records/${kind}`, null, s)).body.map(r => r.id);
  const plan = (await call('POST', `/api/orgs/${A}/plan/import`, { identity: { short: 'ANA1' }, name: 'Ana one' }, ana)).body.projectId;
  const demoPlan = (await call('POST', `/api/orgs/${A}/plan/import`, { identity: { short: 'DEMO-RIV' }, name: 'Riverside' }, ana)).body.projectId;
  const demo = { id: 1, code: 'DEMO-RIV', name: 'Riverside', kind: 'demo', plan_id: demoPlan, cutoffs: [{ id: 11 }], updated_at: 't' };
  const anas = { id: 2, code: 'ANA1', name: 'Ana one', kind: 'my', plan_id: plan, cutoffs: [{ id: 21 }], updated_at: 't' };
  ok((await call('PUT', idx, { data: JSON.stringify({ seq: 21, projects: [demo, anas] }) }, ana)).status === 200, 'Ana uploads a project beside the demo');
  await call('PUT', `/api/orgs/${A}/records/version/21`, { data: '{"v":21}' }, ana);
  await call('PUT', `/api/orgs/${A}/records/version/11`, { data: '{"v":11}' }, ana);
  ok((await projectsOf(ana)).join() === '1,2', 'Ana sees the demo and her project');
  ok((await projectsOf(vi)).join() === '1', 'Vi (same organisation) sees only the demo in the project index');
  ok((await call('GET', `/api/orgs/${A}/records/version/21`, null, vi)).status === 404, 'Vi gets 404 on a version of Ana\'s project');
  ok(!(await listed(vi, 'version')).includes('21') && (await listed(vi, 'version')).includes('11'), 'and does not see it in the version list; the demo version is listed');
  ok((await call('GET', `/api/orgs/${A}/records/version/11`, null, vi)).status === 200, 'the demo version opens for Vi');
  ok((await call('PUT', `/api/orgs/${A}/records/version/21`, { data: '{"v":"vi"}' }, vi)).status === 404, 'Vi cannot write Ana\'s version either');
  // Vi saves her view of the index (only the demo, renamed): Ana's hidden project must survive
  ok((await call('PUT', idx, { data: JSON.stringify({ seq: 21, projects: [{ ...demo, name: 'Riverside 2' }] }) }, vi)).status === 200, 'Vi saves the index she sees');
  ok((await projectsOf(ana)).join() === '1,2', 'Ana\'s project is kept when Vi writes the index without it');
  ok((await call('GET', `/api/orgs/${A}/projects/2/access`, null, vi)).status === 404, 'Vi cannot read the access list of a project she cannot open');
  ok((await call('PUT', `/api/orgs/${A}/projects/2/access/${viId}`, {}, vi)).status === 404, 'nor grant it to herself');
  ok((await call('PUT', idx, { data: JSON.stringify({ seq: 21, projects: [{ ...demo, cutoffs: [{ id: 11 }, { id: 21 }] }] }) }, vi)).status === 200, 'Vi writes the demo row with the version id of Ana\'s project in it');
  ok((await call('GET', `/api/orgs/${A}/records/version/21`, null, vi)).status === 404, 'a demo row that lists a hidden project\'s version does not open that version');
  await call('PUT', idx, { data: JSON.stringify({ seq: 21, projects: [demo] }) }, vi);
  ok((await call('PUT', `/api/orgs/${A}/projects/2/access/${viId}`, {}, ana)).status === 200, 'Ana grants Vi her project');
  ok((await projectsOf(vi)).join() === '1,2' && (await call('GET', `/api/orgs/${A}/records/version/21`, null, vi)).status === 200, 'after the grant Vi sees and opens it');
  const acc = (await call('GET', `/api/orgs/${A}/projects/2/access`, null, vi)).body;
  ok(acc.owner && acc.owner.email === 'ana@example.com' && acc.grants.map(g => g.email).join() === 'vi@example.com' && acc.canGrant === false, 'the access list names the owner and the grantee; a grantee cannot re-share');
  const vIdx = JSON.parse((await call('GET', idx, null, vi)).body.data);
  ok((await call('PUT', idx, { data: JSON.stringify({ ...vIdx, projects: vIdx.projects.map(p => (p.id === 2 ? { ...p, kind: 'demo' } : p)) }) }, vi)).status === 403, 'a grantee cannot turn the project into a demo (open to all)');
  ok((await call('DELETE', `/api/orgs/${A}/projects/2/access/${viId}`, null, ana)).status === 200 && (await projectsOf(vi)).join() === '1', 'Ana revokes the grant: the project is hidden again');
} finally { srv.closeAllConnections(); await new Promise(r => srv.close(r)); await db.close(); }

console.log(fails ? '\n✗ ' + fails + ' failed' : '\n✓ roles suite passed');
process.exitCode = fails ? 1 : 0;
