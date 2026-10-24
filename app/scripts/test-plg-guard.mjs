// PLG-022: the scope guard (plugins/guard.js) in front of plugins/host.js. Each refusal code is reached: VALIDATION (bad args), NOT_FOUND,
// SCOPE_DENIED (manifest and caller tier), ROLE_DENIED (registry minRole through policyOf), VIEWER, READ_ONLY_PROJECT, RATE_LIMITED; the
// wire forms of changes.transaction and storage.collection; audit rows x:<key>@<version> with the argDigest.   node scripts/test-plg-guard.mjs
import * as E from '../src/engine/engine.js';
import { createHost } from '../src/plugins/host.js';
import { guardHost, fits, tierOfCall, LIMITS, resetRateLimits } from '../src/plugins/guard.js';
import { ERROR_CODES } from '../src/plugins/schema.js';
import { registry as cmdRegistry } from '../src/workspace/logic/cmdRegistry.js';
import { callerMax, toolGate } from '../src/agent/tiers.js';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL  ' + m); } };
const memStore = () => { const m = {}; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; }, key: i => Object.keys(m)[i] ?? null, get length() { return Object.keys(m).length; } }; };
globalThis.localStorage = memStore();

const stubApp = (extra = {}) => {
  const P = E.buildConstruction();
  P.ext = { F49: { fields: [{ code: 'TRADE', name: 'Trade', type: 'text' }], values: {} } };
  return {
    E, project: P, baseline: E.solveCPM(P), commits: [], replies: [],
    state: { startDate: '2024-07-15', tab: 'gantt', role: 'planner', selection: null },
    setState(p) { Object.assign(this.state, typeof p === 'function' ? p(this.state) : p); },
    toastUndo() {},
    wsCommit(p, label) { this.project = p; this.baseline = E.solveCPM(p); this.commits.push(label); return { ok: true }; },
    wsSetExt(id, data, label) { this.project = { ...this.project, ext: { ...(this.project.ext || {}), [id]: data } }; this.commits.push(label); return { ok: true }; },
    attachProposalImpact: (p) => p,
    agentReply(m) { this.replies.push(m); },
    ...extra,
  };
};
const ALL = ['project:read', 'schedule:read', 'schedule:propose', 'schedule:write', 'engine:run', 'ui:dialogs', 'storage:device', 'storage:project', 'files:export'];
const rec = (scopes = ALL) => ({ key: 'acme.tags', version: '1.4.0', manifest: { key: 'acme.tags', name: 'Tags', version: '1.4.0', scopes } });
const make = (o = {}) => {
  const app = o.app || stubApp(), rows = [];
  const g = guardHost(createHost(app, rec(o.scopes)), rec(o.scopes), { app, audit: (r) => rows.push(r), ...o.guard });
  let n = 0; const call = (method, ...args) => g.call({ v: 1, id: ++n, method, args });
  return { app, g, rows, call };
};
const codeOf = (r) => (r.ok ? 'ok' : r.error.code);
const reached = new Set();
const expect = (r, code, m) => { ok(codeOf(r) === code, m + ' -> ' + codeOf(r) + (r.ok ? '' : ' ' + r.error.message)); if (!r.ok) reached.add(r.error.code); };

// ---------- the type check ----------
ok(fits('string', 'a') && !fits('string', 1) && fits('string[]', ['a']) && !fits('string[]', [1]) && fits('number', 2) && !fits('number', NaN), 'fits: primitives');
ok(fits('ActivityQuery', {}) && !fits('ActivityQuery', []) && !fits('ChangeSet', 'x') && fits('{ ids?: string[] } | null', null) && !fits('object', null), 'fits: objects and null');
ok(fits('"date" | "day" | "wd"', 'wd') && !fits('"date" | "day" | "wd"', 'yr') && fits('string | null', null) && fits('unknown', 5), 'fits: literal unions');
ok(callerMax('planner') === 'T3' && callerMax('model') === 'T1' && callerMax('hook') === 'T0' && toolGate('commit', 'model').ok === false, 'tiers: callerMax');
ok(tierOfCall('activities.list', [], new Set()) === 'T0' && tierOfCall('changes.propose', [{}], new Set()) === 'T1' && tierOfCall('changes.transaction', ['x', []], new Set()) === 'T2' && tierOfCall('files.download', [{}], new Set()) === 'T3', 'tiers of calls');
ok(tierOfCall('cmd.run', ['PROJCALCSCHED', [], { dryRun: false }], new Set(['schedule:write'])) === 'T2' && tierOfCall('cmd.run', ['PROJCALCSCHED'], new Set(['schedule:write'])) === 'T0', 'cmd.run is T2 only when it may commit');

// ---------- VALIDATION (bad args) and NOT_FOUND ----------
{
  const { g, call } = make();
  expect(await g.call({ v: 2, id: 1, method: 'activities.list' }), 'VALIDATION', 'a message without v: 1');
  expect(await g.call({ v: 1, method: 'activities.list' }), 'VALIDATION', 'a message without id');
  expect(await g.call({ v: 1, id: 1, method: 'activities.list', args: 'A1' }), 'VALIDATION', 'args not a list');
  expect(await call('activities.get', 42), 'VALIDATION', 'a number where the schema says string');
  expect(await call('activities.get'), 'VALIDATION', 'a required argument missing');
  expect(await call('activities.list', {}, {}), 'VALIDATION', 'too many arguments');
  expect(await call('dates.format', '2024-07-15', 'year'), 'VALIDATION', 'a literal union outside its values');
  expect(await call('changes.transaction', 'T', [['eval', 'x']]), 'VALIDATION', 'a transaction op outside the tx methods');
  expect(await call('storage.collection', 'notes', 'drop'), 'VALIDATION', 'a collection op outside the handle');
  expect(await call('no.such'), 'NOT_FOUND', 'unknown method');
  expect(await call('activities.list'), 'ok', 'a good read passes');
}

// ---------- SCOPE_DENIED: the manifest, and the caller's tier ----------
{
  const { call } = make({ scopes: ['schedule:read'] });
  expect(await call('changes.propose', { label: 'x', edits: [{ activityId: 'A4', field: 'duration', after: 9 }] }), 'SCOPE_DENIED', 'propose without schedule:propose');
  expect(await call('storage.device.get', 'k'), 'SCOPE_DENIED', 'storage without its scope');
  const hook = make({ guard: { by: 'hook' } });
  expect(await hook.call('changes.propose', { label: 'x', edits: [{ activityId: 'A4', field: 'duration', after: 9 }] }), 'SCOPE_DENIED', 'a hook run stops at T0 even with the scope');
  expect(await hook.call('activities.list'), 'ok', 'a hook may read');
  const model = make({ guard: { by: 'model' } });
  expect(await model.call('changes.propose', { label: 'x', edits: [{ activityId: 'A4', field: 'duration', after: 9 }] }), 'ok', 'a model run may propose (T1)');
  expect(await model.call('changes.transaction', 'x', []), 'SCOPE_DENIED', 'a model run may not commit (T2)');
  ok(model.app.commits.length === 0, 'nothing committed by the refused model run');
}

// ---------- ROLE_DENIED, VIEWER, READ_ONLY_PROJECT ----------
{
  const adminCmd = cmdRegistry().find(e => e.minRole === 'admin');
  const plannerWrite = cmdRegistry().find(e => e.minRole === 'planner' && e.effect !== 'read' && e.status !== 'unsupported');
  ok(!!adminCmd && !!plannerWrite, 'the registry has an admin command and a planner write command');
  const { call, app } = make();
  expect(await call('cmd.run', adminCmd.name, []), 'ROLE_DENIED', 'a planner runs an admin command (' + adminCmd.name + ')');
  expect(await call('cmd.script', adminCmd.name + ';\n'), 'ROLE_DENIED', 'the same command inside a script');
  app.state.role = 'viewer';
  expect(await call('cmd.run', plannerWrite.name, []), 'ROLE_DENIED', 'a viewer runs a planner command (' + plannerWrite.name + ')');
  expect(await call('changes.transaction', 'T', [['activities.update', 'A4', { dur: 9 }]]), 'VIEWER', 'a viewer commits');
  expect(await call('storage.project.set', 'k', 1), 'VIEWER', 'a viewer writes project storage');
  expect(await call('activities.list'), 'ok', 'a viewer reads');
  ok(app.commits.length === 0, 'nothing written for the viewer');
  const arch = { project: { archived_at: '2026-01-01', cutoffs: [{ id: 1 }] }, cutoff: { id: 1 } };
  const ro = make({ app: stubApp({ projActive: () => arch }) });
  expect(await ro.call('changes.transaction', 'T', [['activities.update', 'A4', { dur: 9 }]]), 'READ_ONLY_PROJECT', 'commit on an archived project');
  expect(await ro.call('cmd.run', plannerWrite.name, [], { dryRun: false }), 'READ_ONLY_PROJECT', 'a committing command on an archived project');
  expect(await ro.call('cmd.run', 'PROJCALCSCHED', []), 'ok', 'a dry run on an archived project still reads');
}

// ---------- RATE_LIMITED, with a fake clock ----------
{
  resetRateLimits();
  let t = 1000;
  const { call } = make({ guard: { now: () => t, limits: { T1: 3 } } });
  const cs = { label: 'x', edits: [{ activityId: 'A4', field: 'duration', after: 9 }] };
  for (let i = 0; i < 2; i++) expect(await call('changes.propose', cs), 'ok', 'propose ' + (i + 1) + ' inside the limit');
  const again = make({ guard: { now: () => t, limits: { T1: 3 } } }); // a reload or a second window of the same extension
  expect(await again.call('changes.propose', cs), 'ok', 'propose 3 from a new guard of the same extension');
  expect(await call('changes.propose', cs), 'RATE_LIMITED', 'the 4th propose in a minute (the window is per extension, not per guard)');
  const spam = make({ guard: { now: () => t, limits: { T0: 5 } } });
  for (let i = 0; i < 20; i++) await spam.call('no.such');
  ok(spam.rows.length < 5, 'refusals count against T0: no audit rows past the limit (' + spam.rows.length + ' rows for 20 refusals)');
  expect(await call('activities.list'), 'ok', 'another tier keeps its own budget');
  t += 60001;
  expect(await call('changes.propose', cs), 'ok', 'a minute later the budget is back');
  ok(LIMITS.T2 < LIMITS.T0, 'writes have a smaller budget than reads');
}

// ---------- wire forms: transaction ops and collection ops ----------
{
  const { call, app, rows } = make();
  const r = await call('changes.transaction', 'Tag', [['fields.set', 'A4', 'TRADE', 'Concrete'], ['activities.update', 'A5', { dur: 7 }]]);
  ok(r.ok && app.commits.length === 1 && app.commits[0] === 'Tags: Tag', 'transaction ops = one commit | ' + JSON.stringify(r));
  ok(app.project.ext.F49.values.A4.TRADE === 'Concrete' && app.project.activities.find(a => a.id === 'A5').dur === 7, 'both ops applied');
  const bad = await call('changes.transaction', 'Bad', [['activities.update', 'A5', { dur: 9 }], ['activities.update', 'NOPE', { dur: 1 }]]);
  ok(!bad.ok && bad.error.code === 'NOT_FOUND' && app.commits.length === 1 && app.project.activities.find(a => a.id === 'A5').dur === 7, 'a failing op writes nothing');
  const ins = await call('storage.collection', 'notes', 'insert', { text: 'hi' });
  const got = await call('storage.collection', 'notes', 'get', ins.data && ins.data.id);
  ok(ins.ok && got.ok && got.data.text === 'hi', 'collection insert / get over the wire form');
  ok(JSON.stringify(got).indexOf('function') < 0, 'answers carry data only');
  // ---------- audit rows ----------
  const tx = rows.find(x => x.method === 'changes.transaction' && x.ok);
  ok(tx && tx.actor === 'x:acme.tags@1.4.0' && tx.tier === 'T2' && /^[0-9a-f]{16}$/.test(tx.digest) && tx.ids.join() === 'A4,A5', 'audit row of a commit | ' + JSON.stringify(tx));
  ok(rows.some(x => x.method === 'changes.transaction' && !x.ok && x.code === 'NOT_FOUND'), 'a refused write is audited too');
  ok(!rows.some(x => x.method === 'storage.collection' && x.ok), 'own-data reads and device storage are not audit rows');
  const d1 = rows.find(x => x.method === 'changes.transaction').digest;
  ok(d1 !== rows.filter(x => x.method === 'changes.transaction')[1].digest, 'the digest follows the arguments');
}

// every refusal code the PLG-022 card names, under the schema names (bad args = VALIDATION, read-only = READ_ONLY_PROJECT)
for (const c of ['VALIDATION', 'NOT_FOUND', 'SCOPE_DENIED', 'ROLE_DENIED', 'VIEWER', 'READ_ONLY_PROJECT', 'RATE_LIMITED']) ok(reached.has(c) && ERROR_CODES.includes(c), 'refusal code reached: ' + c);

console.log(`plg-guard: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
