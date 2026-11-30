// PlanLab PRD wave 2, collaboration and admin cluster (pl2-collab): COL-001, COL-002, COL-003, ADM-011, NFR-005. Each block proves the
// requirement text against the real modules: the API server over real HTTP on a throwaway in-memory database, the access rules of F74,
// the app's undo history on a fake app over the real engine, and the optimisers.
// Usage: npm run test:pl2-collab
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import '../src/i18n/ws/register.js';
import * as E from '../src/engine/engine.js';
import * as AC from '../src/workspace/logic/access.js';
import * as H from '../src/workspace/logic/undoHistory.js';
import { airlOptimize, sequenceAnnealer } from '../src/workspace/logic/skillEngines.js';
import { leverAnnealer } from '../src/workspace/logic/optRun.js';
import { ROUTES } from '../src/workspace/logic/hostedApi.js';
import { spiderJsonToTables } from '../src/workspace/logic/spiderTsv.js';
import { build, act, link } from './spider-synth.mjs';
import { openTestDb } from '../../server/db/index.mjs';
import { createApp } from '../../server/index.mjs';
import { memoryMailer } from '../../server/auth.mjs';
import { mergeEdits } from '../../server/collab.mjs';

let fails = 0, n = 0;
const ok = (c, m) => { n++; console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`));
const src = (f) => readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');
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

try {
  const ana = await signIn('ana@example.com'), ed = await signIn('ed@example.com'), vi = await signIn('vi@example.com'), bo = await signIn('bo@example.com');
  const A = (await call('POST', '/api/orgs', { name: 'Org A' }, ana)).body.id;
  await call('POST', '/api/orgs', { name: 'Org B' }, bo);
  for (const [email, role, who] of [['ed@example.com', 'editor', ed], ['vi@example.com', 'viewer', vi]]) {
    const inv = await call('POST', `/api/orgs/${A}/invites`, { email, role }, ana);
    await call('POST', '/api/invites/accept', { token: inv.body.token }, who);
  }

  // ---------------------------------------------------------------- COL-001
  console.log('COL-001 conflict resolution: two people edit one schedule record');
  {
    const url = `/api/orgs/${A}/records/session/plan1`;
    const first = await call('PUT', url, { data: { A1: { dur: 5, name: 'Dig' }, A2: { dur: 3 } } }, ana);
    const baseRev = first.body.updatedAt, baseData = first.body.data;
    await new Promise(r => setTimeout(r, 5));
    const edPut = await call('PUT', url, { base: baseRev, data: { ...baseData, A2: { dur: 4 } } }, ed);
    eq(edPut.status, 200, 'the first editor saves on the revision both opened');
    const stale = await call('PUT', url, { base: baseRev, data: { ...baseData, A1: { dur: 6, name: 'Dig' } } }, ana);
    eq([stale.status, stale.body.conflict, stale.body.current.data.A2.dur, stale.body.current.updatedAt], [409, true, 4, edPut.body.updatedAt], 'the second save on the same revision is refused with 409 and the current record: nothing is overwritten');
    eq((await call('GET', url, null, ana)).body.data, edPut.body.data, 'the stored record is still the first editor\'s');
    const m = mergeEdits(baseData, { A1: { dur: 6 } }, { A2: { dur: 4 } });
    eq([m.conflicts.length, m.merged], [0, { A1: { dur: 6 }, A2: { dur: 4 } }], 'edits to different activities merge without a conflict');
    const merged = { A1: { ...stale.body.current.data.A1, ...m.merged.A1 }, A2: { ...stale.body.current.data.A2, ...m.merged.A2 } };
    const again = await call('PUT', url, { base: stale.body.current.updatedAt, data: merged }, ana);
    eq([again.status, again.body.data.A1.dur, again.body.data.A2.dur], [200, 6, 4], 'merged onto the current revision the save goes through and holds both edits');
    const clash = mergeEdits(baseData, { A1: { dur: 6 } }, { A1: { dur: 9 } });
    eq(clash.conflicts, [{ id: 'A1', field: 'dur', base: 5, mine: 6, theirs: 9 }], 'the same field with two values is a listed conflict (base, mine, theirs), never a silent pick');
    eq((await call('PUT', url, { base: baseRev, data: {} }, vi)).status, 403, 'a viewer is refused before the revision is looked at');
    eq((await call('PUT', url, { base: baseRev, data: {} }, bo)).status, 404, 'a stranger gets 404');
    await new Promise(r => setTimeout(r, 5));
    eq((await call('PUT', `/api/orgs/${A}/records/version/v9`, { data: { n: 1 } }, ana)).status, 200, 'a version payload is written');
    const v = await call('GET', `/api/orgs/${A}/records/version/v9`, null, ana);
    await new Promise(r => setTimeout(r, 5));
    await call('PUT', `/api/orgs/${A}/records/version/v9`, { base: v.body.updatedAt, data: { n: 2 } }, ed);
    eq((await call('PUT', `/api/orgs/${A}/records/version/v9`, { base: v.body.updatedAt, data: { n: 3 } }, ana)).status, 409, 'a version payload (entitlement-gated kind) has the same check');
    eq((await call('PUT', url, { data: { A1: { dur: 1 } } }, ed)).status, 200, 'without a base the write stays last-write-wins (clients that do not send it are unchanged)');
    eq((await call('PUT', `/api/orgs/${A}/records/session/new1`, { base: 'x', data: {} }, ed)).status, 200, 'a base on a record that does not exist yet creates it');
    ok(ROUTES.find(r => r.method === 'PUT' && r.path === '/api/orgs/:org/records/:kind/:id').codes.includes(409), 'the route catalogue lists 409');
  }

  // ---------------------------------------------------------------- ADM-011
  console.log('ADM-011 hosted re-runnable workflow: saved optimiser + inputs');
  {
    // Synthetic Spider project, hand-computed (test-ws-c11): A 16 h, B 16 h, C 16 h, D 8 h; A>B, A>C, B>D, C>D; one crew on B and C.
    // CPM 5 working days; resource-constrained (optimising levelling) 7 working days, finish Tue 2024-01-09 17:00.
    const files = (hB = 16) => {
      const sp = build({ acts: [act('A', 16), act('B', hB), act('C', 16), act('D', 8)], links: [link('A', 'B'), link('A', 'C'), link('B', 'D'), link('C', 'D')],
        over: { resources: [{ Code: 'R2', Name: 'Crew', Number: '1', Calen: 'CAL' }], assigns: [{ OperCode: 'B', ResCode: 'R2', Number: '1', Load: '100' }, { OperCode: 'C', ResCode: 'R2', Number: '1', Load: '100' }] } });
      const out = {};
      for (const [k, x] of Object.entries(spiderJsonToTables(sp, 'MDY'))) out['in/syn_' + k + '.txt'] = [x.fields.join('\t'), ...x.rows.map(r => r.join('\t'))].join('\r\n') + '\r\n';
      return out;
    };
    const script = 'SETFILEEXPIMP (TEXT : in, DATEORDER : MDY);\nCREATEPROJFILE ();\nPROJSETSCHED (TYPE : OPTIM, DIRFORW : Y, PRIOR : AsapStart);\nPROJCALCSCHEDRES ();\n';
    const wf = `/api/orgs/${A}/records/setting/workflow.nightly`, run = (who, body) => call('POST', `/api/orgs/${A}/workflows/nightly/run`, body, who);
    eq((await call('PUT', wf, { data: { script, files: files() } }, vi)).status, 403, 'a viewer cannot save a workflow');
    eq((await call('PUT', wf, { data: { script, files: files() } }, ed)).status, 200, 'an editor saves the optimiser script with its input files');
    const r1 = await run(ed), r2 = await run(ed), direct = await call('POST', `/api/orgs/${A}/scripts/run`, { script, files: files() }, ed);
    const head = (r) => [r.status, r.body.exit, r.body.reports[0].command, r.body.reports[0].finish, r.body.reports[0].makespan];
    eq(head(r1), [200, 0, 'PROJCALCSCHEDRES', '2024-01-09 17:00', 7], 're-run 1: the saved optimiser runs on the saved inputs (7 working days, Tue 2024-01-09 17:00)');
    eq([head(r2), r2.body.reports[0].bestOrder], [head(r1), r1.body.reports[0].bestOrder], 're-run 2 gives the same result, best order included');
    eq(head(direct), head(r1), 'and the same as posting script and inputs by hand');
    eq((await run(vi)).status, 403, 'a saved workflow does not lift the role of the caller: a viewer re-running one that schedules gets 403');
    eq((await run(ed, { dryRun: true })).body.dryRun, true, 'a dry run is the only thing the call can change');
    eq((await run(bo)).status, 404, 'a stranger gets 404');
    eq((await run(null)).status, 401, 'no session: 401');
    eq((await call('POST', `/api/orgs/${A}/workflows/none/run`, null, ed)).status, 404, 'a workflow that was never saved: 404');
    await call('PUT', wf, { data: { script, files: files(32) } }, ed);
    eq((await run(ed)).body.reports[0].makespan, 9, 'new saved inputs (B 16 h -> 32 h): the next re-run uses them (9 working days)');
    const log = (await call('GET', `/api/orgs/${A}/audit?action=script`, null, ana)).body.rows;
    ok(log.filter(x => x.subject === 'workflow nightly' && x.result === 'ok').length === 4 && log.some(x => x.subject === 'workflow nightly' && x.result === 'refuse'), 'every re-run is an audit row naming the workflow');
    ok(ROUTES.some(r => r.method === 'POST' && r.path === '/api/orgs/:org/workflows/:id/run'), 'the route is in the catalogue (OpenAPI)');
    ok(/testid="f71-run"/.test(src('workspace/windows/F71Window.jsx')), 'the script library has a Run button (it runs in the browser session; no button calls the hosted re-run yet)');
  }
} finally { srv.closeAllConnections(); await new Promise(r => srv.close(r)); await db.close(); }

// ---------------------------------------------------------------- COL-002
console.log('COL-002 roles viewer, editor, approver; scope project, package (WBS), user group');
{
  const p = E.buildConstruction(), nodes = [...new Set(p.activities.map(a => a.wbs).filter(Boolean))], [W1, W2] = nodes;
  const a1 = p.activities.find(a => a.wbs === W1).id, a2 = p.activities.find(a => a.wbs === W2).id;
  const can = (o, u, id, group = 'schedule', write = true) => AC.checkAccess(o, u, p, { activityId: id, group, write });
  let org = AC.demoOrg(); // u1 admin, u2 planner (editor), u3 viewer, u4 planner, u5 viewer
  eq(AC.ROLES, ['viewer', 'approver', 'planner', 'admin'], 'four roles: viewer, approver, planner (the editor), admin');
  eq([can(org, 'u3', a1).status, can(org, 'u3', a1, 'schedule', false).ok, can(org, 'u2', a1).ok], [403, true, true], 'a viewer reads and cannot write; an editor writes');
  eq(AC.setRole(org, 'u3', 'approver', 'u2').status, 403, 'only an admin gives the approver role');
  org = AC.setRole(org, 'u3', 'approver', 'u1').org;
  eq([AC.levelOf(org, 'u3', W1, 'schedule'), can(org, 'u3', a1).status, AC.canApprove(org, 'u3', W1)], ['read', 403, true], 'an approver reads, cannot edit, and may approve');
  eq([AC.canApprove(org, 'u2', W1), AC.canApprove(org, 'u5', W1), AC.canApprove(org, 'u1', W1), AC.canApprove(org, 'nobody', W1)], [false, false, true, false], 'an editor and a viewer may not approve; an admin may; a stranger may not');
  eq(AC.invite(org, { email: 'new@riverside.example', role: 'approver' }, 'u1').ok, true, 'a person can be invited as approver');
  eq(AC.setRole(org, 'u3', 'boss', 'u1').status, 400, 'an unknown role is refused');
  // package (WBS) scope
  org = AC.setGrant(org, { user: 'u3', node: W2, group: '*', level: 'none' }, 'u1').org;
  eq([AC.canApprove(org, 'u3', W1), AC.canApprove(org, 'u3', W2), can(org, 'u3', a2, 'schedule', false).status], [true, false, 404], 'package scope: the approver signs off ' + W1 + ' only; ' + W2 + ' is hidden (404)');
  org = AC.setGrant(org, { user: 'u2', node: W2, group: '*', level: 'read' }, 'u1').org;
  eq([can(org, 'u2', a1).ok, can(org, 'u2', a2).status], [true, 403], 'package scope: an editor writes one package and only reads another');
  // project scope
  ok(/api\.setExt\('F74', \{ \.\.\.\(api\.ext\('F74'\) \|\| \{\}\), org: r\.org \}/.test(src('workspace/windows/F74Window.jsx')), 'project scope: the organisation (roles and grants) is stored in the project record, so each project has its own');
  const other = AC.demoOrg();
  eq([AC.levelOf(other, 'u3', W1, 'schedule'), other.users.find(u => u.id === 'u3').role], ['read', 'viewer'], 'the same person keeps the plain viewer role in another project');
  // user group scope
  eq(AC.setGroup(org, { id: 'g:site', members: ['u4', 'u5'] }, 'u2').status, 403, 'only an admin changes user groups');
  eq([AC.setGroup(org, { id: 'site', members: [] }, 'u1').status, AC.setGroup(org, { id: 'g:site', members: ['u9'] }, 'u1').status], [400, 404], 'a group id is g:<name>; an unknown member is refused');
  org = AC.setGroup(org, { id: 'g:site', name: 'Site team', members: ['u4', 'u5'] }, 'u1').org;
  org = AC.setGrant(org, { user: 'g:site', node: W1, group: 'progress', level: 'write' }, 'u1').org;
  org = AC.setGrant(org, { user: 'g:site', node: W2, group: '*', level: 'none' }, 'u1').org;
  eq([can(org, 'u5', a1, 'progress').ok, can(org, 'u5', a1, 'schedule').status, can(org, 'u5', a2, 'progress', false).status], [true, 403, 404], 'group scope: a viewer in the group writes progress of ' + W1 + ', nothing else there, and does not see ' + W2);
  eq([can(org, 'u4', a2, 'schedule', false).status, can(org, 'u2', a2, 'schedule', false).ok], [404, true], 'the group grant reaches every member and nobody outside the group');
  org = AC.setGrant(org, { user: 'u5', node: W1, group: 'progress', level: 'read' }, 'u1').org;
  eq([can(org, 'u5', a1, 'progress').status, can(org, 'u4', a1, 'progress').ok], [403, true], 'a grant of the person beats the group grant of the same package and field group');
  const cell = AC.matrix(org, [W1]).find(r => r.user === 'u4').cells.find(c => c.group === 'progress');
  eq([cell.level, cell.source], ['write', 'grant'], 'the rights matrix shows the group grant as a grant');
  org = AC.setGroup(org, { id: 'g:site', name: 'Site team', members: ['u5'] }, 'u1').org;
  eq([can(org, 'u4', a2, 'schedule', false).ok, org.groups.length], [true, 1], 'leaving the group takes the group rights away; the group is replaced, not duplicated');
  eq(AC.setGrant(org, { user: 'g:none', node: W1, group: '*', level: 'read' }, 'u1').status, 404, 'a grant to a group that does not exist is refused');
  ok(org.audit.filter(r => r.action === 'group').length === 2 && org.audit.every(r => r.at && r.user), 'group changes are audit rows');
}

// ---------------------------------------------------------------- COL-003
console.log('COL-003 change history: user, time, source, undo');
{
  const { mixin } = await import('../src/state/mixin.js');
  const { workspaceActions } = await import('../src/state/workspace.js');
  const { historyActions } = await import('../src/state/history.js');
  const { scheduleActions } = await import('../src/state/schedule.js');
  const { createAuditLog, setAuditContext } = await import('../src/projects/auditLog.js');
  const p0 = E.buildConstruction();
  const app = { E, project: p0, baseline: E.solveCPM(p0), leveled: null, levelEvents: null, order: E.makeOrder(p0, 'LST'), orderRule: 'LST', conv: [], log: [], _dragCache: {}, _critCache: null, changeBaseline: null,
    _custom: { proj: { id: 1, cutoffId: 1, code: 'RIV', label: 'Update 1' } },
    state: { anim: {}, dragLab: {}, editRev: 0, convRev: 0, display: 'cpm', ready: true }, feed: [],
    setState(fn) { Object.assign(this.state, typeof fn === 'function' ? fn(this.state) : fn); },
    span: r => r.makespanWd, curSchedule() { return this.leveled && this.leveled.ok ? this.leveled : this.baseline; }, unit: () => 'wd', toastUndo() {}, spiderRunOf: () => null, spiderSyncEdit: x => x,
    stopLoop() {}, persistBest() {}, parityStale() {}, spiderOn: () => false, pushUpdate(k, t, d) { this.feed.push([k, t, d]); } };
  mixin(app, scheduleActions, workspaceActions, historyActions);
  setAuditContext({ user: 'ana@example.com' });
  const dur = (p, id, d) => ({ ...p, activities: p.activities.map(a => (a.id === id ? { ...a, dur: d } : a)) });
  const d4 = p0.activities.find(a => a.id === 'A4').dur;
  const step = (label, kind, id, d) => { app.snapUndo(label, kind); app.project = dur(app.project, id, d); };
  app.wsCommit(dur(app.project, 'A4', d4 + 2), 'Duration A4');     // a person edits
  step('Accept', undefined, 'A5', 9);                               // the agent's proposal is accepted (state/agentChat.js)
  step('Import progress', undefined, 'A6', 4);                      // an import
  step('Open recommendation', 'alert', 'A7', 6);                    // an alert recommendation is opened (F76)
  app.wsCommit(dur(app.project, 'A8', 5), 'Duration A8');
  const rows = app.histRows();
  eq(rows.map(r => r.kind), ['edit', 'alert', 'import', 'accept', 'edit'], 'every step carries its source: user edit, agent (Accept), import, alert');
  ok(rows.every(r => r.user === 'ana@example.com' && r.at > 0), 'and the user and the time');
  // eb4affcf (CODE-03) moved the Accept snapshot into the one commit path: agentChat passes undo 'Accept' to commitEdit, which calls app.snapUndo(opts.undo)
  ok(H.KINDS.includes('alert') && /app\.snapUndo\(t\('ws\.alr\.open'\), 'alert'\)/.test(src('workspace/windows/F76Window.jsx')) && /commitEdit\(this, 'Accept', [^\n]*undo: auto \? 'Auto-apply' : 'Accept'/.test((src('state/agentChat.js') + src('state/agentChatTurns.js'))) && src('state/commit.js').includes('app.snapUndo(opts.undo || label)'), 'the alert window and the agent Accept record those sources');
  const audit = createAuditLog().list('RIV').filter(r => r.action === 'edit');
  ok(audit.length >= 4 && audit.every(r => r.user === 'ana@example.com' && r.at), 'each step is a row of the append-only audit log with user and time');
  ok(app.histLogbook().some(r => r.obj === 'A4' && r.field === 'duration' && r.before === String(d4) && r.after === String(d4 + 2)), 'the logbook lists the field change (before, after)');
  app.undo(); app.undo();
  eq([app.project.activities.find(a => a.id === 'A8').dur !== 5, app.project.activities.find(a => a.id === 'A7').dur !== 6, app.project.activities.find(a => a.id === 'A6').dur], [true, true, 4], 'undo takes back the last edit and the alert step, and keeps the import');
  app.undoTo(0); ok(app.project === p0, 'undo to the first row restores the schedule as it was opened');
  app.redo(); ok(app.project.activities.find(a => a.id === 'A4').dur === d4 + 2 && app.histInfo().canRedo, 'redo re-applies a step');
  ok(createAuditLog().list('RIV').some(r => r.action === 'undo'), 'an undo is itself a row of the audit log');

  // ---------------------------------------------------------------- NFR-005 (same fake app: Cancel is completeSearch)
  console.log('NFR-005 optimisation is anytime; cancel returns best-so-far within 1 s');
  const j120 = E.buildFromSMText(readFileSync(new URL('../public/uploads/j12051_2.sm', import.meta.url), 'utf8'), 'j12051_2.sm');
  app.project = j120; app.baseline = E.solveCPM(j120); app.state.objective = 'time'; app._undo = null;
  const opt = app._opt = E.createOptimizer(j120, { seed: 12, iters: 200000 }); app._optTarget = opt.total ?? 200000;
  let slowest = 0, last = Infinity, worse = false; const t0 = performance.now();
  while (performance.now() - t0 < 1500) { const t1 = performance.now(), e = opt.step(); slowest = Math.max(slowest, performance.now() - t1); if (e.bestMakespan > last) worse = true; last = e.bestMakespan; }
  ok(!worse && opt.iter < app._optTarget, 'anytime: the best plan never gets worse while the search runs (stopped at ' + opt.iter + ' of ' + app._optTarget + ' evaluations on j12051_2)');
  ok(slowest < 1000, 'the longest single search step is ' + slowest.toFixed(0) + ' ms: the app runs the search in slices, so a Cancel click is served between two steps');
  ok(/while \(performance\.now\(\) - t1 < 45 && opt\.iter < this\._optTarget\)/.test(src('state/schedule.js')) && /onClick: \(\) => \{ if \(progressOf\(app\)\.searching\) app\.completeSearch\(\); \}/.test(src('workspace/logic/optOverlay.js')), 'slices of 45 ms; the overlay Cancel calls completeSearch');
  const c0 = performance.now(); app.completeSearch(); const cancelMs = performance.now() - c0;
  const replay = E.airl(j120, app.order);
  ok(cancelMs < 1000 && app.state.anim.phase === 'done', 'Cancel hands the plan over in ' + cancelMs.toFixed(0) + ' ms');
  ok(app.leveled.ok && app.leveled.makespan === last && replay.makespan === last && !replay.overloads.length, 'the plan is the best so far (' + last + ' d), feasible, and replays through airl');
  for (const [name, run] of [['airl_optimize', airlOptimize], ['sequence_annealer', sequenceAnnealer], ['lever_annealer', leverAnnealer]]) {
    const cancelAt = Date.now() + 400; let reports = 0;
    const r = run(j120, { seed: 12 }, { cancelled: () => Date.now() >= cancelAt, report: () => reports++ });
    const late = Date.now() - cancelAt, re = E.airl(r.project || j120, r.order);
    ok(late < 1000 && re.ok && !re.overloads.length && reports >= 1, name + ': cancelled mid-run, returns its best order ' + late + ' ms later (' + re.makespan + ' d, feasible, reported while running)');
  }
}

console.log(fails ? `\n✗ ${fails} of ${n} failed` : `\n✓ pl2-collab suite passed (${n} checks)`);
process.exitCode = fails ? 1 : 0;
