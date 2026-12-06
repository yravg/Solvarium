// F205 People & Access, the Node reference (server/peopleAccess.mjs) on its own and wired into createApp: who manages access,
// per-member AI access and its gate on the AI routes, the access log (sign-ins, failed sign-ins, invites, roles, grants, AI
// changes), 90-day keep, CSV export, and the pure UI logic (app/src/workspace/logic/peopleAccess.js). The Rust twin runs the same
// server cases in engine-rs/crates/solvarium-server/src/people.rs (unit) and app/scripts/server-rs/14-people-access.mjs (parity).
import { createServer } from 'node:http';
import { openTestDb } from '../../server/db/index.mjs';
import { migrate } from '../../server/db/migrate.mjs';
import { createAuth } from '../../server/auth.mjs';
import { createApp } from '../../server/index.mjs';
import { createPeopleAccess, peopleAccessRoutes, validateAi, csvCell, KEEP_DAYS, EVENTS } from '../../server/peopleAccess.mjs';
import { roleLabel, aiSummary, canManage, toggleProvider, lastSeen, logCsvName, rowsForView } from '../src/workspace/logic/peopleAccess.js';

let failed = 0;
const ok = (c, label) => { console.log((c ? 'PASS  ' : 'FAIL  ') + label); if (!c) failed++; };
const refused = async (p) => { try { await p; return null; } catch (e) { return [e.status, e.message, e.extra && e.extra.code]; } };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ---- pure parts
ok(same(validateAi({ chat: true, providers: [' openai ', 'claude', 'openai'] }), { chat: true, providers: ['claude', 'openai'] }), 'validateAi trims, dedupes, sorts');
ok(validateAi({ chat: 'yes' }).error === 'chat must be true or false.', 'validateAi: chat must be a boolean');
ok(validateAi({ chat: true, providers: 'openai' }).error && validateAi({ chat: true, providers: ['anthropic'] }).error === 'providers must be a list of known provider ids.' && validateAi({ chat: true, providers: Array(51).fill('claude') }).error, 'validateAi: known provider ids only, at most 50');
ok(same(validateAi({ chat: false }), { chat: false, providers: [] }), 'validateAi: no providers = every allowed provider');
ok(csvCell('=cmd') === "'=cmd" && csvCell('a,b') === '"a,b"' && csvCell('x') === 'x', 'csvCell: formula guard and quoting');
ok(KEEP_DAYS === 90 && EVENTS.length === 11 && EVENTS.includes('password'), 'log kept 90 days (D5), eleven events');
ok(same(peopleAccessRoutes({}).map(([m, re]) => m + ' ' + re.source), [
  'GET ^\\/api\\/admin\\/people$', 'POST ^\\/api\\/admin\\/people$', 'PUT ^\\/api\\/admin\\/people\\/([\\w-]{1,80})\\/password$', 'PUT ^\\/api\\/admin\\/people\\/([\\w-]{1,80})\\/ai$', 'DELETE ^\\/api\\/admin\\/people\\/([\\w-]{1,80})$', 'GET ^\\/api\\/admin\\/access-log\\/export$', 'GET ^\\/api\\/admin\\/access-log$',
]), 'route rows equal engine-rs routes.rs');

// ---- UI logic
ok(roleLabel('approver') === 'approver' && roleLabel('nope') === 'viewer', 'roleLabel: unknown reads as viewer (least power)');
ok(aiSummary({ role: 'viewer', ai: { chat: false, providers: [] } }) === 'off' && aiSummary({ role: 'editor', ai: { chat: true, providers: [] } }) === 'all' && aiSummary({ role: 'editor', ai: { chat: true, providers: ['openai'] } }) === 'openai', 'aiSummary: off / all / the list');
ok(canManage({ orgs: [{ id: 7, role: 'owner' }] }, 7) && !canManage({ orgs: [{ id: 7, role: 'editor' }] }, 7) && canManage({ orgs: [], admin: true }, 7), 'canManage: owners and server admins only');
ok(same(toggleProvider([], 'openai', ['openai', 'anthropic']), ['openai']) && same(toggleProvider(['openai'], 'openai', ['openai', 'anthropic']), []) && same(toggleProvider(['x'], 'openai', ['openai']), ['openai']), 'toggleProvider keeps only allowed ids');
ok(lastSeen(null) === '' && lastSeen('2026-01-02T03:04:05.000Z') === '2026-01-02 03:04', 'lastSeen formats ISO as date + minutes');
ok(logCsvName(7) === '/api/admin/access-log/export?org=7&format=csv', 'export link');
ok(same(rowsForView([{ email: 'b' }, { email: 'a', role: 'owner' }], 'a').map(r => r.email), ['a']), 'rowsForView filters by e-mail / name');

// ---- the service on a real database
const db = await openTestDb();
await migrate(db);
let T = Date.parse('2026-01-01T00:00:00.000Z');
const now = () => T;
const auth = createAuth({ db, now });
const pa = createPeopleAccess({ db, auth, admins: ['admin@pa.test'], now });
const user = async (id, email, org, role = 'owner') => {
  if (!(await db.get('SELECT id FROM users WHERE id = ?', id))) await db.run('INSERT INTO users (id, email, name, created_at) VALUES (?, ?, ?, ?)', id, email, id, '2026-01-01T00:00:00.000Z');
  if (org) {
    if (!(await db.get('SELECT id FROM accounts WHERE id = ?', org))) await db.run('INSERT INTO accounts (id, name, created_at) VALUES (?, ?, ?)', org, 'Org ' + org, '2026-01-01T00:00:00.000Z');
    await db.run('INSERT INTO members (account_id, user_id, role, created_at) VALUES (?, ?, ?, ?)', org, id, role, '2026-01-01T00:00:00.000Z');
  }
  return { id, email, name: id };
};
const q = (s) => new URLSearchParams(s);
const owner = await user('owner', 'owner@pa.test', 7), ed = await user('ed', 'ed@pa.test', 7, 'editor'), vw = await user('vw', 'vw@pa.test', 7, 'viewer');
const stranger = await user('str', 'str@pa.test', 8), admin = await user('admin', 'admin@pa.test', null);
await db.run("INSERT INTO project_access (account_id, project_id, user_id, role, granted_by, created_at) VALUES (7, 'p1', 'ed', 'grantee', 'owner', '2026-01-01T00:00:00.000Z')");

const list = await pa.people(owner, q('org=7'));
ok(list.org.id === 7 && list.people.length === 3 && list.people.map(p => p.email).join() === 'ed@pa.test,owner@pa.test,vw@pa.test', 'owner lists the people, by e-mail');
const e = list.people.find(p => p.id === 'ed'), v = list.people.find(p => p.id === 'vw');
ok(same(e.projects, [{ id: 'p1', role: 'grantee' }]) && same(e.ai, { chat: true, providers: [], custom: false }) && e.active && e.lastSignInAt === null, 'a person: projects granted, default AI, active');
ok(v.ai.chat === false, 'a viewer has no AI chat by default');
ok(same(await refused(pa.people(ed, q('org=7'))), [403, 'Only owners can manage access.', undefined]), 'an editor: 403');
ok(same(await refused(pa.people(stranger, q('org=7'))), [404, 'Organisation not found.', undefined]), 'a non-member: 404');
ok(same(await refused(pa.people(owner, q(''))), [400, 'org must be an organisation id.', undefined]), 'no org: 400');
ok(same(await refused(pa.people(null, q('org=7'))), [401, 'Sign in first.', undefined]), 'signed out: 401');
ok((await pa.people(admin, q('org=7'))).people.length === 3, 'a server admin manages any organisation');
ok(same(await refused(pa.people(admin, q('org=99'))), [404, 'Organisation not found.', undefined]), 'a server admin, unknown organisation: 404');

ok(same(await refused(pa.setAi(owner, 'vw', q('org=7'), { chat: true })), [422, 'A viewer or an approver cannot use AI chat.', 'ai_role_denied']), 'a viewer cannot be given AI chat: 422');
ok(same(await refused(pa.setAi(owner, 'str', q('org=7'), { chat: true })), [404, 'Not found.', undefined]), 'not a member: 404');
ok(same(await refused(pa.setAi(ed, 'ed', q('org=7'), { chat: true })), [403, 'Only owners can manage access.', undefined]), 'an editor cannot change AI access: 403');
const set = await pa.setAi(owner, 'ed', q('org=7'), { chat: true, providers: ['claude'] });
ok(same(set.ai, { chat: true, providers: ['claude'], custom: true }), 'owner limits the editor to one provider');

// the AI gate
const req = (org) => ({ url: '/api/ai/chat' + (org ? '?org=' + org : ''), tenant: undefined });
ok(await pa.aiGate('/api/ai/chat', req(7), ed, { id: 'claude' }) === undefined, 'gate: an allowed provider passes');
ok(same(await refused(pa.aiGate('/api/ai/chat', req(7), ed, { id: 'openai' })), [403, "The provider 'openai' is not enabled for you. Ask an owner (People & Access).", 'ai_provider_denied']), 'gate: another provider 403 ai_provider_denied');
ok(same(await refused(pa.aiGate('/api/ai/chat', req(7), ed, {})), [403, "The provider 'ollama' is not enabled for you. Ask an owner (People & Access).", 'ai_provider_denied']), 'gate: no id = the first preset, refused when not listed');
ok(await pa.aiGate('/api/page-agent/step', req(7), ed, { id: 'claude' }) === undefined, 'gate: Do it allows a listed provider');
ok(same(await refused(pa.aiGate('/api/page-agent/step', req(7), ed, { id: 'openai' })), [403, "The provider 'openai' is not enabled for you. Ask an owner (People & Access).", 'ai_provider_denied']), 'gate: Do it refuses a provider that is not on the list');
ok(await pa.aiGate('/api/ai/shell/turn', req(7), ed, {}) === undefined, 'gate: the chat shell checks the on/off flag only');
await pa.setAi(owner, 'ed', q('org=7'), { chat: false });
ok(same(await refused(pa.aiGate('/api/ai/shell/turn', req(7), ed, {})), [403, 'AI chat is turned off for you in this organisation. Ask an owner (People & Access).', 'ai_member_denied']), 'gate: chat off refuses the chat shell too');
ok(await pa.aiGate('/api/ai/chat', req(7), vw, {}) === undefined, 'gate: a viewer is left to the route (ai_role_denied)');
ok(await pa.aiGate('/api/ai/chat', req(7), owner, { id: 'openai' }) === undefined, 'gate: no row = no change');
ok(await pa.aiGate('/api/records', req(7), ed, {}) === undefined, 'gate: other routes untouched');

// remove a member: not yourself, not the last owner; grants and the AI row go, sessions end when no membership is left
await db.run("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ('h-vw', 'vw', '2027-01-01T00:00:00.000Z')");
await db.run("INSERT INTO project_access (account_id, project_id, user_id, role, granted_by, created_at) VALUES (7, 'p9', 'vw', 'grantee', 'owner', '2026-01-01T00:00:00.000Z')");
ok(same(await refused(pa.remove(owner, 'owner', q('org=7'))), [409, 'You cannot remove yourself.', undefined]), 'remove yourself: 409');
ok(same(await refused(pa.remove(ed, 'vw', q('org=7'))), [403, 'Only owners can manage access.', undefined]), 'an editor cannot remove: 403');
ok(same(await refused(pa.remove(owner, 'str', q('org=7'))), [404, 'Not found.', undefined]), 'remove a non-member: 404');
ok(same(await refused(pa.remove(admin, 'owner', q('org=7'))), [409, 'An organisation needs at least one owner.', undefined]), 'the last owner cannot be removed: 409');
ok(same(await pa.remove(owner, 'vw', q('org=7')), { removed: 'vw' }), 'owner removes the viewer');
ok(!(await db.get("SELECT 1 AS x FROM members WHERE user_id = 'vw'")) && !(await db.get("SELECT 1 AS x FROM project_access WHERE user_id = 'vw'")) && !(await db.get("SELECT 1 AS x FROM sessions WHERE user_id = 'vw'")), 'membership, grants and sessions are gone');
// the log, 90 days, export
await pa.note('POST', '/api/auth/login', { email: 'ED@pa.test' }, null, 401, null);
await pa.note('POST', '/api/auth/login', { email: 'ghost@pa.test' }, null, 401, null);
await pa.note('POST', '/api/auth/login', { email: 'ed@pa.test' }, null, 200, { user: { id: 'ed', email: 'ed@pa.test' } });
await pa.note('PUT', '/api/orgs/7/members/vw', { role: 'approver' }, owner, 200, {});
await pa.note('PUT', '/api/orgs/7/projects/p2/access/ed', {}, owner, 200, {});
await pa.note('DELETE', '/api/orgs/7/projects/p2/access/ed', {}, owner, 200, {});
await pa.note('POST', '/api/orgs/7/invites', { email: 'new@pa.test', role: 'viewer' }, owner, 200, {});
await pa.note('PUT', '/api/orgs/7/members/vw', { role: 'owner' }, ed, 403, null);
const lg = await pa.accessLog(owner, q('org=7'));
ok(lg.total === 9 && lg.keepDays === 90, 'owner reads 9 rows: 2 AI changes, remove, failed + ok sign-in of a member, role, grant, revoke, invite (the stranger e-mail and the refused change are not there)');
ok(same(lg.rows.map(r => r.event).sort(), ['ai-access', 'ai-access', 'grant', 'invite', 'remove', 'revoke', 'role', 'sign-in', 'sign-in-failed']), 'the events');
ok((await pa.accessLog(admin, q(''))).total === 10, 'a server admin reads the whole log (also the unknown e-mail)');
ok((await pa.accessLog(owner, q('org=7&event=sign-in-failed'))).rows[0].email === 'ed@pa.test', 'filter by event');
ok(same(await refused(pa.accessLog(owner, q('org=7&event=x'))), [400, 'event must be one of ' + EVENTS.join(', ') + '.', undefined]), 'bad event: 400');
ok(same(await refused(pa.accessLog(owner, q(''))), [400, 'org must be an organisation id.', undefined]), 'an owner needs ?org');
ok(same(await refused(pa.accessLog(ed, q('org=7'))), [403, 'Only owners can manage access.', undefined]), 'an editor cannot read the log');
const csv = (await pa.exportLog(owner, q('org=7'))).file;
const lines = csv.bytes.split('\r\n');
ok(csv.name === 'solvarium-access-log.csv' && lines[0] === 'id,at,event,org_id,actor,email,detail' && lines.length === 11, 'export csv: header + 9 rows + final CRLF');
ok(same(await refused(pa.exportLog(owner, q('org=7&format=xml'))), [400, 'format must be csv or json.', undefined]), 'export bad format: 400');
ok(JSON.parse((await pa.exportLog(owner, q('org=7&format=json'))).file.bytes).rows.length === 9, 'export json');
await pa.note('POST', '/api/auth/sso/callback', {}, null, 200, { user: { id: 'ed', email: 'ed@pa.test' } });
ok((await pa.accessLog(owner, q('org=7'))).total === 10, 'an SSO callback is logged as a sign-in');
ok((await pa.accessLog(admin, q(''))).total === 11, 'the SSO sign-in is in the admin log');
T += (KEEP_DAYS + 1) * 86400e3;
ok((await pa.accessLog(admin, q(''))).total === 0, 'after 91 days the rows are gone');
// an owner cannot set the password of someone who is also in an organisation that owner does not own, nor of a server admin
{ const o8 = await user('o8', 'o8@pa.test', 9); await db.run("INSERT INTO members (account_id, user_id, role, created_at) VALUES (9, 'str', 'editor', '2026-01-01T00:00:00.000Z')");
  ok(same(await refused(pa.setPassword(o8, 'str', q('org=9'), { password: 'Correct-Horse-9-battery' })), [403, 'This person also belongs to an organisation you do not own. Ask a server admin to set the password.', undefined]), 'owner refused for a person in another organisation');
  ok((await pa.setPassword(admin, 'str', q('org=9'), { password: 'Correct-Horse-9-battery' })).passwordSet === 'str', 'a server admin may set it');
  await db.run("INSERT INTO members (account_id, user_id, role, created_at) VALUES (9, 'admin', 'editor', '2026-01-01T00:00:00.000Z')");
  ok((await refused(pa.setPassword(o8, 'admin', q('org=9'), { password: 'Correct-Horse-9-battery' })))[0] === 403, 'owner refused for a server admin');
  const ex = await pa.addPerson(o8, q('org=9'), { email: 'ed@pa.test', role: 'viewer' });
  ok(ex.existing === true && ex.role === 'viewer' && (await db.get("SELECT password_hash FROM users WHERE id = 'ed'")).password_hash == null, 'an existing account only gets the membership, its password is untouched'); }
await db.close();

// ---- wired into createApp: the wrap logs a real sign-in and refuses a member's AI call
const db2 = await openTestDb();
await migrate(db2);
const app = createApp({ db: db2, admins: [] });
const srv = createServer(app);
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + srv.address().port;
const call = async (method, path, body, cookie) => {
  const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', origin: base, ...(cookie ? { cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, cookie: (r.headers.get('set-cookie') || '').split(';')[0], json: await r.json().catch(() => null) };
};
const su = await call('POST', '/api/auth/signup', { email: 'o@app.test', password: 'Correct-Horse-13', orgName: 'App Org', name: 'O' });
ok(su.status === 200, 'signup');
ok((await call('POST', '/api/auth/login', { email: 'o@app.test', password: 'wrong-wrong-wrong' })).status === 401, 'a wrong password: 401');
const li = await call('POST', '/api/auth/login', { email: 'o@app.test', password: 'Correct-Horse-13' });
const org = su.json.orgs[0].id;
const lgApp = await call('GET', '/api/admin/access-log?org=' + org, null, li.cookie);
ok(lgApp.status === 200 && same(lgApp.json.rows.map(r => r.event), ['sign-in', 'sign-in-failed']), 'createApp logs the failed and the good sign-in');
const me = su.json.user.id;
ok((await call('PUT', `/api/admin/people/${me}/ai?org=${org}`, { chat: false, providers: [] }, li.cookie)).status === 200, 'owner turns their own AI chat off');
const ai = await call('POST', '/api/ai/chat?org=' + org, { messages: [{ role: 'user', content: 'hi' }] }, li.cookie);
ok(ai.status === 403 && ai.json.code === 'ai_member_denied', 'createApp: /api/ai/chat refused with ai_member_denied');
ok((await call('GET', '/api/admin/people?org=' + org, null, li.cookie)).json.people[0].ai.chat === false, 'the list shows it');
// C110 parity: add a person with a password, then set a new one (no mail needed)
const PW = 'Correct-Horse-9-battery';
const add = await call('POST', '/api/admin/people?org=' + org, { email: 'New.Planner@pa.test', role: 'editor', password: PW }, li.cookie);
ok(add.status === 200 && add.json.email === 'new.planner@pa.test' && add.json.role === 'editor' && add.json.existing === false, 'owner adds a person with a password');
const np = await call('POST', '/api/auth/login', { email: 'new.planner@pa.test', password: PW });
ok(np.status === 200 && !!np.cookie, 'the added person signs in with that password');
ok((await call('POST', '/api/admin/people?org=' + org, { email: 'new.planner@pa.test', role: 'viewer', password: PW }, li.cookie)).status === 409, 'adding a member twice is 409');
ok((await call('POST', '/api/admin/people?org=' + org, { email: 'weak@pa.test', role: 'editor', password: 'short' }, li.cookie)).status === 400, 'a weak password is 400');
ok((await call('POST', '/api/admin/people?org=' + org, { email: 'x@pa.test', role: 'boss', password: PW }, li.cookie)).status === 400, 'an unknown role is 400');
ok((await call('POST', '/api/admin/people?org=' + org, { email: 'nobody@pa.test', role: 'editor', password: PW }, np.cookie)).status === 403, 'an editor cannot add people');
ok((await call('POST', '/api/admin/people?org=' + org, { email: 'nobody@pa.test', role: 'editor', password: PW })).status === 401, 'signed out: 401');
const PW2 = 'Second-Horse-7-battery';
ok((await call('PUT', `/api/admin/people/${add.json.id}/password?org=${org}`, { password: PW2 }, np.cookie)).status === 403, 'an editor cannot set a password');
ok((await call('PUT', `/api/admin/people/${add.json.id}/password?org=${org}`, { password: 'short' }, li.cookie)).status === 400, 'set password: a weak one is 400');
ok((await call('PUT', `/api/admin/people/nope/password?org=${org}`, { password: PW2 }, li.cookie)).status === 404, 'set password: not a member is 404');
const sp = await call('PUT', `/api/admin/people/${add.json.id}/password?org=${org}`, { password: PW2 }, li.cookie);
ok(sp.status === 200 && sp.json.passwordSet === add.json.id, 'owner sets a new password');
ok((await call('GET', '/api/auth/me', null, np.cookie)).status === 401, 'the old session of that person ended');
ok((await call('POST', '/api/auth/login', { email: 'new.planner@pa.test', password: PW })).status === 401 && (await call('POST', '/api/auth/login', { email: 'new.planner@pa.test', password: PW2 })).status === 200, 'old password refused, new one works');
const ev = (await call('GET', '/api/admin/access-log?org=' + org + '&event=password', null, li.cookie)).json.rows;
ok(ev.length === 1 && ev[0].email === 'new.planner@pa.test' && ev[0].detail === 'owner', 'the access log has the password event');
srv.close();
await db2.close();


console.log(failed ? `\n${failed} FAILED` : '\nall people-access checks passed');
process.exit(failed ? 1 : 0);
