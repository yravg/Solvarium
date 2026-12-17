// PlanLab PRD wave 3, collaboration cluster (pl3-collab): COL-001, COL-002, COL-004, COL-005, COL-006, ADM-011, HCK-003. Each block proves the
// requirement text against the real modules: the API server over real HTTP on a throwaway in-memory database, driven through the same client
// code the windows use (workspace/logic/collab.js, projects/remoteStorage.js).
// Usage: npm run test:pl3-collab
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { openTestDb } from '../../server/db/index.mjs';
import { createApp } from '../../server/index.mjs';
import { memoryMailer } from '../../server/auth.mjs';
import { openRemoteStorage } from '../src/projects/remoteStorage.js';
import '../src/i18n/ws/register.js';
import { tr } from '../src/i18n/index.js';
import * as E from '../src/engine/engine.js';
import * as AC from '../src/workspace/logic/access.js';
import * as H from '../src/workspace/logic/healthView.js';
import { orgRequest, collabClient, targetOf, threads, workflowOf, workflowId } from '../src/workspace/logic/collab.js';
import { approvalError } from '../src/workspace/logic/approve.js';
import { memFs } from '../src/workspace/logic/cmdSession.js';
import { spiderJsonToTables } from '../src/workspace/logic/spiderTsv.js';
import { addTenantCheck, emptyTenantLib, tenantChecks } from '../src/analysis/quality/customChecks.js';
import { makeApi } from '../src/workspace/api.js';
import pl3c from '../src/i18n/ws/pl3c.json' with { type: 'json' };
import { build, act, link } from './spider-synth.mjs';

let fails = 0, n = 0;
const ok = (c, m) => { n++; console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`));
const src = (f) => readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');
const tick = () => new Promise(r => setTimeout(r, 5)); // the revision is a millisecond timestamp
const store = {}; globalThis.localStorage = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } };

const mailer = memoryMailer();
const db = await openTestDb();
const srv = createServer(createApp({ db, mailer }));
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}`;
const call = async (method, path, body, session) => {
  const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(session ? { authorization: 'Bearer ' + session } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json().catch(() => null), cookie: res.headers.get('set-cookie') || '' };
};
const signIn = async (email) => {
  await call('POST', '/api/auth/link', { email });
  const m = [...mailer.outbox].reverse().find(x => x.to === email);
  return (/sm_session=([^;]+)/.exec((await call('POST', '/api/auth/signin', { token: /signin=([\w-]+)/.exec(m.text)[1], name: email.split('@')[0] })).cookie) || [])[1];
};
// the browser's fetch of one signed-in person: same-origin paths, the session as a bearer
const as = (session) => (u, init = {}) => fetch(base + u, { ...init, headers: { ...(init.headers || {}), ...(session ? { authorization: 'Bearer ' + session } : {}) } });

try {
  const ana = await signIn('ana@example.com'), ed = await signIn('ed@example.com'), vi = await signIn('vi@example.com'), bo = await signIn('bo@example.com');
  const A = (await call('POST', '/api/orgs', { name: 'Org A' }, ana)).body.id;
  const B = (await call('POST', '/api/orgs', { name: 'Org B' }, bo)).body.id;
  for (const [email, role, who] of [['ed@example.com', 'editor', ed], ['vi@example.com', 'viewer', vi]]) {
    const inv = await call('POST', `/api/orgs/${A}/invites`, { email, role }, ana);
    await call('POST', '/api/invites/accept', { token: inv.body.token }, who);
  }

  // ---------------------------------------------------------------- COL-001
  console.log('COL-001 the editor sends the revision it read: a save over someone else\'s change is refused, not lost');
  {
    const V = 'airl.projects.v1.p.7', s1 = await openRemoteStorage({ org: A, fetchImpl: as(ana) });
    s1.setItem(V, 'one'); await s1.flush();
    const s2 = await openRemoteStorage({ org: A, fetchImpl: as(ed) });
    eq(s2.getItem(V), 'one', 'both editors open the same version');
    await tick(); s1.setItem(V, 'ana'); await s1.flush();
    eq([s1.errors.length, s1.takeRefusal()], [0, null], 'the first editor saves again: her own writes never conflict');
    await tick(); s2.setItem(V, 'ed'); await s2.flush();
    const r = s2.takeRefusal();
    eq([r && r.code, r && r.key, s2.getItem(V)], ['conflict', V, 'ana'], 'the second editor\'s save on the old revision is refused as a conflict and his copy becomes the stored one');
    ok(r && /someone else/i.test(r.message) && /save again/i.test(r.message), 'the message says who wins and what to do: ' + (r && r.message));
    eq((await call('GET', `/api/orgs/${A}/records/version/7`, null, ana)).body.data, 'ana', 'nothing was overwritten on the server');
    await tick(); s2.setItem(V, 'ed'); await s2.flush();
    eq([s2.takeRefusal(), (await call('GET', `/api/orgs/${A}/records/version/7`, null, ana)).body.data], [null, 'ed'], 'saving again, now on the current revision, goes through');
    await tick(); s1.setItem(V, 'ana 2'); await s1.flush();
    eq((s1.takeRefusal() || {}).code, 'conflict', 'and the first editor is told in turn');
    await tick(); s1.setItem('airl.projects.v1.p.8', 'new'); await s1.flush();
    await tick(); s2.setItem('airl.projects.v1.p.8', 'mine'); await s2.flush();
    eq([(s2.takeRefusal() || {}).code, s2.getItem('airl.projects.v1.p.8')], ['conflict', 'new'], 'a record someone created after you opened is not overwritten either');
    await tick(); s1.setItem('airl.projects.v1.session', 'a'); await s1.flush();
    await tick(); s2.setItem('airl.projects.v1.session', 'b'); await s2.flush();
    eq([s2.takeRefusal(), s2.errors.filter(e => !/409/.test(e)).length], [null, 0], 'the last-open pointer (not schedule data) stays last-write-wins');
  }

  const zed = await signIn('zed@example.com');
  const cl = (who, org = A) => collabClient(orgRequest(as(who)), org);
  const cAna = cl(ana), cEd = cl(ed), cVi = cl(vi);

  // ---------------------------------------------------------------- COL-004
  console.log('COL-004 access requests: ask, the owner lists and decides, through the client of the Team panel');
  {
    const a1 = await cl(bo).ask(A, 'editor', 'I plan package 2'), a2 = await cl(bo).ask(A, 'editor', '');
    eq([a1.ok, a1.id > 0, a2.ok, a2.status], [true, true, false, 409], 'a signed-in person who is not a member asks once; asking again is refused');
    ok(/already asked/i.test(a2.error), 'the refusal is a sentence the form shows: ' + a2.error);
    eq([(await cl(bo).ask(A, 'owner', '')).status, (await cl(null).ask(A, 'viewer', '')).status, (await cEd.ask(A, 'viewer', '')).status], [400, 401, 409], 'owner cannot be asked for; signed out is 401; a member already has access');
    const none = await collabClient(orgRequest(() => { throw new Error('offline'); }), A).ask(A, 'viewer', '');
    eq([none.ok, none.status, none.error], [false, 0, 'offline'], 'no server: the call answers with the reason instead of throwing');
    eq([(await cEd.requests()).status, (await cVi.requests()).status], [403, 403], 'only an owner sees the requests');
    const list = await cAna.requests(), q = list.rows[0];
    eq([list.rows.length, q.email, q.role, q.note], [1, 'bo@example.com', 'editor', 'I plan package 2'], 'the owner sees who asked, for which role and why');
    eq((await cl(bo).comments('RIV', 'schedule')).status, 404, 'before the decision the organisation stays hidden from the asker');
    const d = await cAna.decide(q.id, true, 'viewer');
    eq([d.ok, d.decision, d.role, (await cAna.decide(q.id, false)).ok], [true, 'approved', 'viewer', false], 'the owner approves with a lower role than asked; a request is decided once');
    eq([(await cAna.requests()).rows.length, (await cl(bo).comments('RIV', 'schedule')).ok, (await cl(bo).saveChecks({ orgs: {} }, '')).status], [0, true, 403], 'the list is empty again; the asker is now a member, as viewer (cannot write)');
    await cl(zed).ask(A, 'viewer', '');
    const z = (await cAna.requests()).rows[0], r = await cAna.decide(z.id, false);
    eq([r.decision, r.role, (await cl(zed).comments('RIV', 'schedule')).status], ['refused', null, 404], 'a refused request gives no access');
  }

  // ---------------------------------------------------------------- COL-006
  console.log('COL-006 comments on the schedule, an activity and an agent chat');
  {
    const P = 'RIV-1', chat = targetOf('thread', 'chat 2024/08 #3');
    eq([targetOf('schedule'), targetOf('activity', 'A3'), chat], ['schedule', 'activity:A3', 'thread:chat_2024_08__3'], 'targets in the form the server accepts (a chat id is made safe)');
    const c1 = await cEd.post({ project: P, target: 'activity:A3', body: 'Crane is late, @ana please check' });
    const c2 = await cAna.post({ project: P, target: 'activity:A3', body: 'Checked: 2 days', parentId: c1.comment.id });
    const c3 = await cVi.post({ project: P, target: chat, body: 'The agent proposal looks right' });
    await cEd.post({ project: P, target: 'schedule', body: 'Update 3 is ready' });
    eq([c1.ok, c1.comment.author, c1.comment.mentions.length, c2.comment.parentId, c3.ok], [true, 'ed', 1, c1.comment.id, true], 'a member comments on an activity and names a colleague; a colleague replies; a viewer comments on an agent chat');
    const onA3 = (await cAna.comments(P, 'activity:A3')).rows, th = threads(onA3);
    eq([onA3.length, th.length, th[0].replies.map(x => x.body)], [2, 1, ['Checked: 2 days']], 'the activity shows one thread with its reply');
    eq([(await cAna.comments(P, chat)).rows.map(x => x.body), (await cAna.comments(P, 'schedule')).rows.length, (await cAna.comments('OTHER', 'activity:A3')).rows.length], [['The agent proposal looks right'], 1, 0], 'the agent chat, the schedule and another schedule each keep their own comments');
    const bad = await cEd.post({ project: P, target: 'activity:A3', body: '  ' });
    eq([bad.ok, bad.status, bad.error], [false, 400, 'Write the comment first.'], 'an empty comment is refused with the sentence to show');
    eq([(await cEd.post({ project: P, target: 'nowhere', body: 'x' })).status, (await cl(zed).comments(P, 'schedule')).status, (await cl(zed).post({ project: P, target: 'schedule', body: 'x' })).status], [400, 404, 404], 'an unknown target is refused; a stranger neither reads nor writes');
    eq([(await cVi.removeComment(c1.comment.id)).status, (await cEd.removeComment(c1.comment.id)).ok, (await cAna.comments(P, 'activity:A3')).rows.length], [403, true, 0], 'only the author or an owner deletes; the replies go with the comment');
  }

  // ---------------------------------------------------------------- COL-001 presence and the change notice
  console.log('COL-001 presence and the change notice of the Team panel (polling)');
  {
    await cAna.beat('RIV-1', 'schedule');
    const b = await cEd.beat('RIV-1', 'activity:A3');
    eq([b.ok, b.present.map(x => x.name + '/' + x.focus).sort()], [true, ['ana/schedule', 'ed/activity:A3']], 'a heartbeat answers who has the schedule open and where');
    eq((await cVi.beat('OTHER', 'schedule')).present.map(x => x.name), ['vi'], 'another schedule has its own list');
    const s = await openRemoteStorage({ org: A, fetchImpl: as(ed) }), before = await cAna.revision('version', '7');
    await tick(); s.setItem('airl.projects.v1.p.7', 'ed again'); await s.flush();
    const after = await cAna.revision('version', '7');
    ok(before.ok && after.ok && after.updatedAt > before.updatedAt, 'the revision of the stored version moves when a colleague saves: the panel shows the notice before the next save is refused');
    eq((await cl(zed).beat('RIV-1', 'schedule')).status, 404, 'a stranger is not present anywhere');
  }

  // ---------------------------------------------------------------- ADM-011
  console.log('ADM-011 the F71 buttons: save the script with its inputs as a workflow, re-run it on the server');
  {
    const sp = build({ acts: [act('A', 16), act('B', 16), act('C', 16), act('D', 8)], links: [link('A', 'B'), link('A', 'C'), link('B', 'D'), link('C', 'D')],
      over: { resources: [{ Code: 'R2', Name: 'Crew', Number: '1', Calen: 'CAL' }], assigns: [{ OperCode: 'B', ResCode: 'R2', Number: '1', Load: '100' }, { OperCode: 'C', ResCode: 'R2', Number: '1', Load: '100' }] } });
    const files = {}; for (const [k, x] of Object.entries(spiderJsonToTables(sp, 'MDY'))) files['in/syn_' + k + '.txt'] = [x.fields.join('\t'), ...x.rows.map(r => r.join('\t'))].join('\r\n') + '\r\n';
    const script = 'SETFILEEXPIMP (TEXT : in, DATEORDER : MDY);\nCREATEPROJFILE ();\nPROJSETSCHED (TYPE : OPTIM, DIRFORW : Y, PRIOR : AsapStart);\nPROJCALCSCHEDRES ();\n';
    const id = workflowId(' Nightly Level (RSC) '), wf = workflowOf(script, memFs(files), { CODE: 'CF' });
    eq([id, wf.script === script, Object.keys(wf.files).sort(), wf.macros], ['nightly-level-rsc', true, Object.keys(files).sort(), { CODE: 'CF' }], 'Save as workflow packs the script, every input file as text and the macros');
    eq([(await cVi.saveWorkflow(id, wf)).status, (await cEd.runWorkflow(id, false)).status], [403, 404], 'a viewer cannot save; a workflow that was never saved is not there');
    eq((await cEd.saveWorkflow(id, wf)).ok, true, 'an editor saves it on the server');
    const r1 = await cEd.runWorkflow(id, false), r2 = await cAna.runWorkflow(id, false), direct = await call('POST', '/api/orgs/' + A + '/scripts/run', { script, files, macros: { CODE: 'CF' } }, ed);
    ok(r1.ok && r1.report.exit === 0 && r1.report.reports.length > 0, 'Re-run on the server runs it there: exit ' + (r1.report && r1.report.exit));
    const key = (reps) => reps.map(x => [x.command, x.ok, x.finish, x.makespan]);
    eq([key(r2.report.reports), key(r1.report.reports)], [key(r1.report.reports), key(direct.body.reports)], 'every re-run, by any member, gives the result of the saved inputs');
    eq([(await cEd.runWorkflow(id, true)).report.dryRun, (await cl(zed).runWorkflow(id, false)).status, (await cl(bo, B).runWorkflow(id, false)).status], [true, 404, 404], 'dry run comes from the button; a stranger and another organisation do not find it');
    const audit = await call('GET', '/api/orgs/' + A + '/audit?limit=50', null, ana);
    ok(JSON.stringify(audit.body).includes('workflow ' + id), 'each run is a row of the audit trail');
    const w = src('workspace/windows/F71Window.jsx');
    ok(/client\.saveWorkflow\(id, make\(\)\)/.test(w) && /client\.runWorkflow\(id, dry\)/.test(w) && /workflowOf\(text, fsFor\(\), macroMap\)/.test(w), 'F71 wires both buttons to these calls with the editor text, the script folder and the macros in force');
  }

  // ---------------------------------------------------------------- HCK-003
  console.log('HCK-003 the organisation\'s own checks live on the server, per tenant');
  {
    const org = String(A), own = { code: 'XA1', name: 'Long non-critical work', std: 'contract', scope: 'acts', filter: 'incomplete AND normal AND dur > 30', denominator: 'incomplete AND normal', direction: 'lower', bands: { pass: 0.05, warn: 0.2 }, unit: 'pct' };
    const first = await cEd.loadChecks();
    eq([first.ok, first.lib, first.base], [true, null, ''], 'an organisation without checks loads as empty, not as an error');
    const lib1 = addTenantCheck(emptyTenantLib(), org, own).lib, s1 = await cEd.saveChecks(lib1, first.base);
    eq([s1.ok, (await cVi.saveChecks(lib1, s1.base)).status], [true, 403], 'an editor saves the organisation\'s check; a viewer cannot');
    const seen = await cAna.loadChecks(), p = E.buildConstruction();
    eq([tenantChecks(seen.lib, org).map(d => d.code), H.activeScheme(p, seen.lib, org).metrics.some(m => m.code === 'XA1')], [['XA1'], true], 'another member of the organisation loads it and it joins the active metric set');
    eq([(await cl(bo, B).loadChecks()).lib, (await cl(zed).loadChecks()).status], [null, 404], 'another organisation has none of it; a stranger cannot read it');
    const lib2 = addTenantCheck(seen.lib, org, { ...own, code: 'XA2', name: 'Second' }).lib, s2 = await (await tick(), cAna.saveChecks(lib2, seen.base));
    const stale = await (await tick(), cEd.saveChecks(addTenantCheck(lib1, org, { ...own, code: 'XA3' }).lib, s1.base));
    eq([s2.ok, stale.ok, stale.status, tenantChecks(stale.current.lib, org).map(d => d.code), stale.current.base], [true, false, 409, ['XA1', 'XA2'], s2.base], 'a save on an old revision is refused and hands back the colleague\'s list');
    eq((await cEd.saveChecks(addTenantCheck(stale.current.lib, org, { ...own, code: 'XA3' }).lib, stale.current.base)).ok, true, 'made again on the current list, the change is saved');
    const w = src('workspace/windows/F85Window.jsx');
    ok(/client\.loadChecks\(\)/.test(w) && /client\.saveChecks\(next, base\.current\)/.test(w) && /String\(auditOrg\(\)\)/.test(w) && /chk_conflict/.test(w), 'F85 takes the organisation from the signed-in account, loads and saves through these calls and shows the conflict');
  }

  // ---------------------------------------------------------------- COL-002
  console.log('COL-002 user group editor and the approval check of the approval screens');
  {
    const p = E.buildConstruction(), nodes = [...new Set(p.activities.map(a => a.wbs).filter(Boolean))], [W1, W2] = nodes;
    let org = AC.demoOrg(); // u1 admin, u2 planner, u3 viewer, u4 planner, u5 viewer
    org = AC.setRole(org, 'u3', 'approver', 'u1').org;
    org = AC.setGroup(org, { id: 'g:package-2', name: 'Package 2', members: ['u3', 'u5'] }, 'u1').org;
    org = AC.setGrant(org, { user: 'g:package-2', node: W2, group: '*', level: 'none' }, 'u1').org;
    eq([AC.canApprove(org, 'u3', W1), AC.canApprove(org, 'u3', W2)], [true, false], 'a grant given to the group scopes its approver: ' + W2 + ' is not hers to sign off');
    eq([AC.removeGroup(org, 'g:package-2', 'u2').status, AC.removeGroup(org, 'g:none', 'u1').status], [403, 404], 'only an admin removes a group; an unknown group is named');
    const gone = AC.removeGroup(org, 'g:package-2', 'u1').org;
    eq([gone.groups.length, gone.grants.some(g => g.user === 'g:package-2'), AC.canApprove(gone, 'u3', W2), gone.audit[gone.audit.length - 1].action], [org.groups.length - 1, false, true, 'group-remove'], 'removing the group takes its grants with it and is audited');
    eq([AC.approvalCheck(null, {}), AC.approvalCheck(org, { email: 'ben@riverside.example' }), AC.approvalCheck(org, { email: 'chen@riverside.example' }, [W1]), AC.approvalCheck(org, { email: 'chen@riverside.example' }, [W1, W2])],
      [{ ok: true }, { ok: false, user: 'Ben Okoro', node: '*' }, { ok: true }, { ok: false, user: 'Chen Wei', node: W2 }], 'no organisation = no rule; an editor may not approve; the approver signs off her packages only');
    eq([AC.approvalCheck(org, { email: 'local user', id: 'u5' }).user, AC.approvalCheck(org, { email: 'local user', id: '' })], ['Eko Prasetyo', { ok: true }], 'signed out, the person is the one picked as "acting as" in F74, else the first admin');
    const prefs = {}, api = (o, by) => { prefs.by = by; return { ext: () => ({ org: o }), prefs: () => ({ get: (k, d) => prefs[k] ?? d }), t: tr }; };
    const no = approvalError(api(org, 'u2'), ['*']);
    ok(/Ben Okoro may not approve/.test(no) && /the whole schedule/.test(no) && approvalError(api(org, 'u1'), ['*']) === null && approvalError(api(null, 'u2'), ['*']) === null, 'the screens get one sentence, or nothing when the person may approve: ' + no);
    const f54 = src('workspace/windows/F54Window.jsx'), f86 = src('workspace/windows/F86Window.jsx');
    ok(/const no = approvalError\(api, \['\*'\]\);[^\n]*\r?\n\s*if \(no\) throw new Error\(no\);/.test(f54) && f54.indexOf('approvalError(api') < f54.indexOf("t('ws.ctl.cr_label'"), 'F54 Accept change request asks before it commits anything');
    ok(/const no = approvalError\(api, \['\*'\]\); if \(no\) return setMsg\(no\); K\.approveSkill/.test(f86), 'F86 Approve skill asks before it approves');
  }

  // ---------------------------------------------------------------- COL-005
  console.log('COL-005 sharing: private link, publishable read-only view, PDF, shareable bookmark');
  {
    const VS = await import('../src/workspace/logic/viewState.js'), PB = await import('../src/workspace/logic/publish.js');
    const view = { project: 'RIV', version: '7', tab: 'gantt' }, url = VS.shareUrl('https://plan.example/app#old', view);
    eq([url, VS.decodeView(new URL(url).hash)], ['https://plan.example/app#p=RIV&v=7&tab=gantt', view], 'a link names the project, the version and the screen; it carries nothing of the schedule itself');
    const opened = [];
    for (const who of [vi, zed, null]) { try { opened.push((await openRemoteStorage({ org: A, fetchImpl: as(who) })).getItem('airl.projects.v1.p.7') != null); } catch (e) { opened.push(e.status); } }
    eq(opened, [true, 404, 401], 'private link: a member (even a viewer) reads the version behind it, a stranger finds nothing, signed out is asked to sign in');
    const mem = {}, box = { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); } };
    VS.saveBookmarks(VS.addBookmark([], 'Gantt of update 7', { ...view, junk: '<script>' }), box);
    const bm = VS.loadBookmarks(box)[0];
    eq([bm.name, bm.view, VS.shareUrl('https://plan.example/app', bm.view)], ['Gantt of update 7', view, url], 'shareable bookmark: a named view is kept (known keys only) and gives the same link to send');
    const p = E.buildConstruction(), cpm = E.solveCPM(p), ctx = { E, project: p, cpm, res: cpm, startISO: '2024-07-15', base: 'Riverside', stamp: 'day grid', custom: null, hoursPerDay: 8, resourceLinks: [], versionLabel: 'Update 7' };
    const page = PB.viewerHtml(ctx, { scope: 'pack', pageSize: '' });
    ok(/Read-only/.test(page) && /no scheduling engine inside/.test(page) && !/\ssrc=|<link|@import/.test(page) && page.includes('Update 7'), 'publishable read-only view: one self-contained page of the version, no engine, nothing loaded from outside');
    eq([PB.canPublish('viewer', 'upload'), PB.canPublish('viewer', 'open'), PB.canPublish('planner', 'upload')], [false, true, true], 'an editor publishes it, a viewer only opens it');
    const seen = []; const ws = PB.webStore('https://host.example/pub', 'riv 7', { token: 'tok-1', fetchFn: async (u, init = {}) => { seen.push([init.method || 'GET', u, (init.headers || {}).Authorization]); return { ok: true, status: 200 }; } });
    await ws.upload(page);
    eq(seen, [['PUT', 'https://host.example/pub/riv%207/index.html', 'Bearer tok-1']], 'published to a host, the page goes up under the bearer token of that host');
    const f65 = src('workspace/windows/F65Window.jsx');
    ok(/onClick=\{\(\) => printHtml\(html\(\)\)\} data-testid="f65-pdf"/.test(f65) && pl3c.en['ws.pl3c.share_pdf'] === 'Save as PDF', 'PDF export: F65 Save as PDF sends that page to the print dialog (the server route for report PDFs is proven in test:reports)');
  }

  // ---------------------------------------------------------------- the screens
  console.log('the screens (server-rendered): F74 Team and Groups, F71 hosted workflow, F85 own checks');
  {
    const { build: bundle } = await import('esbuild');
    const { mkdtempSync, rmSync, writeFileSync } = await import('node:fs');
    const { join, dirname } = await import('node:path');
    const { fileURLToPath, pathToFileURL } = await import('node:url');
    const here = dirname(fileURLToPath(import.meta.url)), tmp = mkdtempSync(join(here, '../node_modules/.sm-pl3c-'));
    process.on('exit', () => rmSync(tmp, { recursive: true, force: true }));
    const ssr = async (id) => {
      const css = { name: 'css', setup(b) { b.onLoad({ filter: /\.css$/ }, () => ({ contents: '', loader: 'js' })); b.onResolve({ filter: /\?inline$/ }, a => ({ path: a.path, namespace: 'inline' })); b.onLoad({ filter: /.*/, namespace: 'inline' }, () => ({ contents: 'export default ""', loader: 'js' })); } };
      const glob = { name: 'glob', setup(b) { b.onLoad({ filter: /\.jsx?$/ }, a => { const t = readFileSync(a.path, 'utf8'); return t.includes('import.meta.glob(') ? { contents: t.replace(/import\.meta\.glob\([^)]*\)/g, '({})'), loader: 'jsx' } : null; }); } };
      const entry = join(tmp, id + '.jsx'), out = join(tmp, id + '.mjs');
      writeFileSync(entry, "import React from 'react'; import { renderToStaticMarkup } from 'react-dom/server'; import W from " + JSON.stringify(join(here, '../src/workspace/windows/' + id + 'Window.jsx').replace(/\\/g, '/')) + ";\nexport default (api, props) => renderToStaticMarkup(React.createElement(W, { api, props }));");
      await bundle({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', outfile: out, jsx: 'automatic', plugins: [css, glob], external: ['react', 'react/*', 'react-dom', 'react-dom/*'], logLevel: 'silent' });
      return (await import(pathToFileURL(out).href)).default;
    };
    globalThis.location = { hostname: 'localhost', protocol: 'http:' };
    const p = E.buildConstruction(), app = (project) => ({ project, E, state: { role: 'planner', startDate: '2024-07-15', projRows: [], editRev: 0, tab: 'gantt' }, scenarios: [], setState() {}, sessions: { list: () => [{ id: 's1', title: 'Crane delay' }] } });
    const f74 = await ssr('F74'), html = (project, props) => f74(makeApi(app(project)), props);
    const empty = html(p);
    ok(/data-testid="f74-empty"/.test(empty) && /data-testid="f74-ask-send"/.test(empty) && empty.includes(pl3c.en['ws.pl3c.none']) && !/data-testid="f74-comments"/.test(empty), 'signed out and without a local organisation, F74 still offers the form that asks an organisation for access');
    const org = AC.setGroup(AC.demoOrg(), { id: 'g:package-2', name: 'Package 2', members: ['u3'] }, 'u1').org, withOrg = { ...p, ext: { F74: { org } } };
    const tabs = html(withOrg);
    ok(/data-testid="f74-tab-groups"[^>]*>User groups</.test(tabs) && /data-testid="f74-tab-team"[^>]*>Team \(server\)</.test(tabs), 'with an organisation the tab row has User groups and Team (server)');
    const g = html(withOrg, { tab: 'groups' });
    ok(/data-testid="f74-group-add"/.test(g) && /data-testid="f74-group-g:package-2-u3" checked=""/.test(g) && /data-testid="f74-group-remove-g:package-2"/.test(g) && /data-testid="f74-group-g:package-2-lv-schedule"/.test(g), 'User groups: add a group, tick its members, give it a level per field group, remove it');
    const team = html(withOrg, { tab: 'team' });
    ok(/data-testid="f74-team"/.test(team) && /data-testid="f74-ask-org"/.test(team), 'Team (server) opens as a tab');
    const f71 = (await ssr('F71'))(makeApi(app(p)), {});
    ok(/data-testid="f71-wf-save"[^>]*disabled/.test(f71) && f71.includes(pl3c.en['ws.pl3c.wf_none']) && /data-testid="f71-wf-run"/.test(f71), 'F71 shows Save as workflow and Re-run on the server; signed out they are off and the note says why');
    const f85 = (await ssr('F85'))(makeApi(app(p)), { tab: 'own' });
    ok(/data-testid="f85-own-where"/.test(f85) && f85.includes(pl3c.en['ws.pl3c.chk_local'].replace(/'/g, '&#x27;')), 'F85 Own checks says where the checks are kept (signed out: this browser)');
    const used = ['F74Team.jsx', 'F71Window.jsx', 'F85Window.jsx', 'F74Window.jsx', 'F65Window.jsx'].flatMap(w => [...src('workspace/windows/' + w).matchAll(/(?:ws\.pl3c\.|\bp\(')([a-z_0-9]+)'/g)].map(m => 'ws.pl3c.' + m[1])).filter(k => !k.endsWith('_')).concat(['no_approve', 'all_nodes', 'approve', 'refuse', 'on_schedule', 'on_activity', 'on_phase', 'on_thread', 'conf_mine', 'conf_theirs', 'live_by', 'live_team', 'live_conflict', 'live_failed', 'live_moved', 'merged'].map(k => 'ws.pl3c.' + k));
    eq(used.filter(k => !(k in pl3c.en && k in pl3c.id)), [], 'every string of these screens exists in English and Indonesian');
    eq(Object.keys(pl3c.en).filter(k => !used.includes(k)), [], 'no unused string');
  }
} finally { srv.closeAllConnections(); await new Promise(r => srv.close(r)); await db.close(); }

console.log(fails ? `\n✗ ${fails} of ${n} failed` : `\n✓ pl3-collab suite passed (${n} checks)`);
process.exitCode = fails ? 1 : 0;
