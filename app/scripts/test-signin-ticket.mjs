// GridCraft roadmap steps 6 + 7: the one-time sign-in ticket Solvarium issues for the Milestone hand-off (server/signin-ticket.mjs).
// Real accounts, organisations and project access on a throwaway in-memory database; two services share it (Solvarium issues,
// Milestone's API container redeems) the way the two deployed containers share one database. Usage: npm run test:signin-ticket
import { createServer } from 'node:http';
import { createHmac, randomBytes } from 'node:crypto';
import { openTestDb } from '../../server/db/index.mjs';
import { migrate } from '../../server/db/migrate.mjs';
import { createApp } from '../../server/index.mjs';
import { createAuth, memoryMailer } from '../../server/auth.mjs';
import { createSigninTicket, signinTicketRoutes } from '../../server/signin-ticket.mjs';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const refused = async (p, status, re) => { try { await p; return false; } catch (e) { return e.status === status && (!re || re.test(e.message)); } };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const unb64 = (s) => JSON.parse(Buffer.from(s, 'base64url').toString());

const SV = 'https://solvarium.test', MS = 'https://milestone.test';
const SECRET = randomBytes(24).toString('base64url'); // 32 chars, made for this run: no secret in the repository
const sha = 'a'.repeat(64);

console.log('schema');
{
  const db = await openTestDb();
  ok((await db.tables()).includes('signin_tickets'), 'a fresh database has the signin_tickets table');
  ok((await migrate(db)).length === 0, 'migrating again applies nothing');
  await db.close();
}

const mailer = memoryMailer();
const db = await openTestDb();
let clock = Date.parse('2026-11-01T10:00:00Z');
const now = () => clock;
const srv = createServer(createApp({ db, mailer }));
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}`;
const call = async (method, path, body, s) => { const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(s ? { authorization: 'Bearer ' + s } : {}) }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, body: await r.json().catch(() => null), cookie: r.headers.get('set-cookie') || '' }; };
const link = (to) => /signin=([\w-]+)/.exec([...mailer.outbox].reverse().find(x => x.to === to).text)[1];
const signIn = async (email) => { await call('POST', '/api/auth/link', { email }); return /sm_session=([^;]+)/.exec((await call('POST', '/api/auth/signin', { token: link(email) })).cookie)[1]; };

try {
  // ---- the organisation: Ana owns it and her project; Vi is an editor; Zed is in no organisation
  const ana = await signIn('ana@example.com'), vi = await signIn('vi@example.com'), zed = await signIn('zed@example.com');
  const A = (await call('POST', '/api/orgs', { name: 'Org A' }, ana)).body.id;
  const inv = await call('POST', `/api/orgs/${A}/invites`, { email: 'vi@example.com', role: 'editor' }, ana);
  await call('POST', '/api/invites/accept', { token: inv.body.token }, vi);
  const viId = (await call('GET', '/api/auth/me', null, vi)).body.user.id;
  const plan = (await call('POST', `/api/orgs/${A}/plan/import`, { identity: { short: 'ANA1' }, name: 'Ana one' }, ana)).body.projectId;
  const demoPlan = (await call('POST', `/api/orgs/${A}/plan/import`, { identity: { short: 'DEMO-RIV' }, name: 'Riverside' }, ana)).body.projectId;
  const rows = [{ id: 1, code: 'DEMO-RIV', name: 'Riverside', kind: 'demo', plan_id: demoPlan, cutoffs: [{ id: 11 }], updated_at: 't' }, { id: 2, code: 'ANA1', name: 'Ana one', kind: 'my', plan_id: plan, cutoffs: [{ id: 21 }], updated_at: 't' }];
  await call('PUT', `/api/orgs/${A}/records/project/index`, { data: JSON.stringify({ seq: 21, projects: rows }) }, ana);

  const auth = createAuth({ db, mailer, now, appUrl: SV });
  const U = { ana: await auth.userFor(ana), vi: await auth.userFor(vi), zed: await auth.userFor(zed) };
  const mk = (over = {}) => createSigninTicket({ db, auth, now, appUrl: SV, env: { SCHEDMATE_TICKET_SECRET: SECRET, SCHEDMATE_TICKET_AUDIENCES: MS }, ...over });
  const issuer = mk();
  // Milestone's API container: same database and secret, its own origin, no allow list
  const authMs = createAuth({ db, mailer, now, appUrl: MS });
  const milestone = createSigninTicket({ db, auth: authMs, now, appUrl: MS, env: { SCHEDMATE_TICKET_SECRET: SECRET } });
  const want = { org: A, project: 1, audience: MS };

  console.log('off unless configured (AUTH-MODE stays internal-only)');
  ok(!mk({ env: {} }).available().available, 'no secret: unavailable');
  ok(!mk({ env: { SCHEDMATE_TICKET_SECRET: 'short', SCHEDMATE_TICKET_AUDIENCES: MS } }).available().available, 'a secret under 32 characters: unavailable');
  ok(!mk({ env: { SCHEDMATE_TICKET_SECRET: SECRET } }).available().available, 'no audience on the allow list: unavailable');
  ok(await refused(mk({ env: {} }).issue(U.ana, want), 404), 'an unavailable service issues nothing (404, as if the route were absent)');
  ok(await refused(mk({ env: { SCHEDMATE_TICKET_SECRET: SECRET, SCHEDMATE_TICKET_AUDIENCES: 'http://evil.test/x, not a url' } }).issue(U.ana, want), 404), 'an allow list with no valid origin (path, junk) issues nothing');
  ok(issuer.available().available && issuer.available().audiences.join() === MS, 'configured: available, with the audience origins');

  console.log('issue: only to a signed-in member who may open the project');
  const t1 = await issuer.issue(U.ana, want);
  ok(/^v1\.[\w-]+\.[\w-]+$/.test(t1.ticket), 'a ticket is v1.<payload>.<signature>');
  const p1 = unb64(t1.ticket.split('.')[1]);
  ok(p1.sub === U.ana.id && p1.org === Number(A) && p1.prj === '1' && p1.aud === MS && p1.iss === SV && p1.exp - p1.iat === 60 && /^[\w-]{16,}$/.test(p1.jti), 'it names user, organisation, project, audience and issuer and lives 60 seconds');
  ok(!('email' in p1) && !('name' in p1), 'no e-mail or name inside the ticket');
  ok(t1.url === `${MS}/#/crafts?p=1&t=${t1.ticket}`, 'the url carries the ticket in the fragment, never the query');
  ok(await refused(issuer.issue(null, want), 401), 'no user: refused');
  ok(await refused(issuer.issue(U.zed, want), 404), 'a user outside the organisation: 404');
  ok(await refused(issuer.issue(U.ana, { ...want, org: 99999 }), 404), 'an unknown organisation: 404');
  ok(await refused(issuer.issue(U.ana, { ...want, project: 77 }), 404), 'an unknown project: 404');
  ok(await refused(issuer.issue(U.vi, { ...want, project: 2 }), 404, /^Not found\.$/), 'a member without a grant cannot get a ticket for another member\'s project (same 404 as unknown)');
  ok(!!(await issuer.issue(U.vi, want)).ticket, 'the same member may open the demo project');
  ok(!!(await issuer.issue(U.ana, { ...want, project: 2 })).ticket, 'the owner may open her own project');
  await call('PUT', `/api/orgs/${A}/projects/2/access/${viId}`, null, ana);
  ok(!!(await issuer.issue(U.vi, { ...want, project: 2 })).ticket, 'after the owner grants access the member gets a ticket');
  await call('DELETE', `/api/orgs/${A}/projects/2/access/${viId}`, null, ana);
  ok(await refused(issuer.issue(U.vi, { ...want, project: 2 }), 404), 'and loses it when the grant is removed');
  ok(await refused(issuer.issue(U.ana, { ...want, audience: 'https://evil.test' }), 400), 'an audience off the allow list: 400');
  ok(await refused(issuer.issue(U.ana, { ...want, audience: MS + '/path' }), 400), 'an audience that is not a bare origin: 400');
  ok(await refused(issuer.issue(U.ana, { ...want, project: '../x' }), 400), 'a project id with path characters: 400');

  console.log('redeem: signature, audience, expiry, single use');
  const r1 = await milestone.redeem({ ticket: t1.ticket });
  ok(r1.user.email === 'ana@example.com' && r1.org === Number(A) && String(r1.project) === '1' && r1.issuer === SV && r1.workbook === null, 'a good ticket answers user, organisation, project and issuer');
  ok(r1.next === '#/crafts?p=1', 'the target is built by the server from the validated project id');
  ok((await authMs.userFor(r1.session)).id === U.ana.id, 'it opens a real session for that user');
  ok(Array.isArray(r1.orgs) && r1.orgs.some(o => String(o.id) === String(A)), 'and lists her organisations like a normal sign-in');
  ok(await refused(milestone.redeem({ ticket: t1.ticket }), 401), 'a second use is refused: single use');
  const t2 = await issuer.issue(U.ana, want);
  clock += 59000;
  ok(!!(await milestone.redeem({ ticket: t2.ticket })).session, 'still valid after 59 seconds');
  const t3 = await issuer.issue(U.ana, want);
  clock += 61000;
  ok(await refused(milestone.redeem({ ticket: t3.ticket }), 401), 'refused after 61 seconds: expiry');
  const t4 = await issuer.issue(U.ana, want);
  ok(await refused(issuer.redeem({ ticket: t4.ticket }), 401), 'a ticket for Milestone does not sign in on the issuing site: audience');
  ok(!!(await milestone.redeem({ ticket: t4.ticket })).session, 'and was not burnt by that wrong-site attempt');
  ok((await db.all('SELECT jti FROM signin_tickets')).length >= 2, 'used tickets are recorded by id (single use survives a restart)');
  ok(!(await db.all('SELECT * FROM signin_tickets')).some(r => JSON.stringify(r).includes(t1.ticket)), 'the table never stores the ticket itself');

  console.log('tamper');
  const t5 = await issuer.issue(U.vi, want);
  const [v, pl, sg] = t5.ticket.split('.');
  const swap = (o) => `${v}.${b64({ ...unb64(pl), ...o })}.${sg}`;
  ok(await refused(milestone.redeem({ ticket: swap({ prj: '2' }) }), 401), 'project swapped, signature kept: refused (project binding)');
  ok(await refused(milestone.redeem({ ticket: swap({ sub: U.ana.id }) }), 401), 'user swapped: refused');
  ok(await refused(milestone.redeem({ ticket: swap({ org: 2 }) }), 401), 'organisation swapped: refused');
  ok(await refused(milestone.redeem({ ticket: swap({ exp: unb64(pl).exp + 99999 }) }), 401), 'expiry extended: refused');
  ok(await refused(milestone.redeem({ ticket: swap({ aud: SV }) }), 401), 'audience rewritten: refused');
  ok(await refused(milestone.redeem({ ticket: `${v}.${pl}.${sg.slice(0, -2)}${sg.endsWith('AA') ? 'BB' : 'AA'}` }), 401), 'signature changed: refused');
  const forged = (o, secret = SECRET) => { const body = b64({ v: 1, jti: randomBytes(18).toString('base64url'), sub: U.ana.id, org: Number(A), prj: '1', aud: MS, iss: SV, iat: Math.floor(clock / 1000), exp: Math.floor(clock / 1000) + 60, ...o }); return `v1.${body}.${createHmac('sha256', secret).update('v1.' + body).digest('base64url')}`; };
  ok(await refused(milestone.redeem({ ticket: forged({}, 'x'.repeat(32)) }), 401), 'signed with another secret: refused');
  ok(await refused(milestone.redeem({ ticket: swap({}).replace(/^v1/, 'v2') }), 401), 'unknown version: refused');
  for (const bad of ['', 'x', 'v1..', 'v1.a.b.c', null, undefined, 42, {}, 'v1.' + 'A'.repeat(40000) + '.x']) ok(await refused(milestone.redeem({ ticket: bad }), 401, /invalid or has expired/), 'junk ticket ' + String(JSON.stringify(bad)).slice(0, 24) + ': the same 401');
  ok(await refused(milestone.redeem(null), 401), 'no body at all: the same 401');
  ok(!!(await milestone.redeem({ ticket: t5.ticket })).session, 'the untouched ticket still works after all those attempts');

  console.log('access is checked again at redeem time');
  await call('PUT', `/api/orgs/${A}/projects/2/access/${viId}`, null, ana);
  const t6 = await issuer.issue(U.vi, { ...want, project: 2 });
  await call('DELETE', `/api/orgs/${A}/projects/2/access/${viId}`, null, ana);
  ok(await refused(milestone.redeem({ ticket: t6.ticket }), 401), 'a grant removed after issue: refused');
  await call('PUT', `/api/orgs/${A}/projects/2/access/${viId}`, null, ana);
  ok(await refused(milestone.redeem({ ticket: t6.ticket }), 401), 'and the ticket stays burnt after the grant returns');
  const t7 = await issuer.issue(U.vi, want);
  await db.run('DELETE FROM members WHERE account_id = ? AND user_id = ?', Number(A), viId); // no API removes a member yet
  ok(await refused(milestone.redeem({ ticket: t7.ticket }), 401), 'a member removed after issue: refused');
  ok(await refused(milestone.redeem({ ticket: forged({ sub: 'no-such-user' }) }), 401), 'a user that does not exist: refused');
  ok(await refused(milestone.redeem({ ticket: forged({ prj: '2', sub: U.zed.id }) }), 401), 'a signed ticket for a user outside the organisation: refused');

  console.log('workbook hand-off (step 7)');
  const wb = { name: 'Plan v3.xlsx', sha256: sha, size: 12345 };
  const t8 = await issuer.issue(U.ana, { ...want, workbook: wb });
  ok(unb64(t8.ticket.split('.')[1]).wb.sha256 === sha, 'the workbook name, hash and size are bound inside the signed ticket');
  const r8 = await milestone.redeem({ ticket: t8.ticket });
  ok(r8.workbook.name === 'Plan v3.xlsx' && r8.workbook.sha256 === sha && r8.workbook.size === 12345, 'redeem returns the bound workbook for the postMessage check');
  const t9 = await issuer.issue(U.ana, { ...want, workbook: wb });
  const [v9, pl9, sg9] = t9.ticket.split('.');
  ok(await refused(milestone.redeem({ ticket: `${v9}.${b64({ ...unb64(pl9), wb: { ...wb, sha256: 'b'.repeat(64) } })}.${sg9}` }), 401), 'a swapped workbook hash: refused');
  ok(await refused(issuer.issue(U.zed, { ...want, workbook: wb }), 404), 'no workbook ticket without the project check');
  for (const bad of [{ ...wb, name: 'a.exe' }, { ...wb, name: '../a.xlsx' }, { ...wb, name: 'x'.repeat(130) + '.xlsx' }, { ...wb, sha256: 'xyz' }, { ...wb, size: 0 }, { ...wb, size: 50 * 1024 * 1024 + 1 }, { ...wb, size: 1.5 }, 'text']) {
    ok(await refused(issuer.issue(U.ana, { ...want, workbook: bad }), 400), 'a bad workbook is refused: ' + JSON.stringify(bad).slice(0, 50));
  }

  console.log('clean up');
  clock += 3600000;
  const t10 = await issuer.issue(U.ana, want); await milestone.redeem({ ticket: t10.ticket });
  ok((await db.all('SELECT jti FROM signin_tickets')).length === 1, 'burnt ids past their expiry are purged');

  console.log('routes');
  const routes = signinTicketRoutes(issuer, { cookie: (s) => 'sm_session=' + s });
  const route = (method, path) => routes.find(([m, re]) => m === method && re.test(path));
  const av = route('GET', '/api/auth/ticket/available'), is = route('POST', '/api/auth/ticket'), rd = route('POST', '/api/auth/ticket/redeem');
  ok(!!av && !!is && !!rd, 'three routes: available, issue, redeem');
  ok(av[3] === true && is[3] === true && rd[3] !== true, 'available and issue need a signed-in user; redeem is the one public route');
  ok(!route('GET', '/api/auth/ticket/redeem') && !route('POST', '/api/auth/ticket/available'), 'methods are exact');
  ok((await av[2]({ user: U.ana })).available === true, 'available answers for a signed-in user');
  const out = await is[2]({ user: U.ana, body: { org: A, project: 1, audience: MS } });
  ok(!!out.ticket && out.url.startsWith(MS + '/#/crafts?p=1&t='), 'the issue route returns ticket and url');
  const hdr = {}; const res = { setHeader: (k, v) => { hdr[k] = v; } };
  const ms = signinTicketRoutes(milestone, { cookie: (s) => 'sm_session=' + s }).find(([m, re]) => m === 'POST' && re.test('/api/auth/ticket/redeem'));
  const got = await ms[2]({ res, body: { ticket: out.ticket }, user: null });
  ok(/^sm_session=[\w-]{20,}$/.test(hdr['set-cookie']) && !('session' in got) && got.next === '#/crafts?p=1', 'the redeem route sets the cookie and keeps the session token out of the JSON');
  ok(await refused(Promise.resolve().then(() => ms[2]({ res, body: { ticket: out.ticket }, user: null })), 401), 'and a second redeem through the route is refused');
  const off = signinTicketRoutes(mk({ env: {} }), { cookie: () => '' });
  ok((await off.find(([m, re]) => m === 'GET' && re.test('/api/auth/ticket/available'))[2]({ user: U.ana })).available === false, 'unconfigured: the availability route says false, so the F182 button stays hidden');
} finally { await new Promise(r => srv.close(r)); await db.close(); }
console.log(fails ? '\n' + fails + ' FAILED' : '\nall passed');
process.exit(fails ? 1 : 0);
