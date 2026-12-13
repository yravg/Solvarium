// PLG-002: the one schema of `sol.*` (plugins/schema.js) and the host that implements it (plugins/host.js). Fails when a host method has no
// schema row or a row has no method, when a row's backing (makeApi, scheduleApi, cmdRegistry, scriptApi, a module export) does not exist, when
// the generated sol.d.ts / AI guide / MCP list miss a method or the MCP list holds a write, UI or file tool, when a scope has no en / id text;
// then runs the host on a stub app over the construction demo (scopes, viewer, transaction = one commit, a throw writes nothing, storage, ...).
//   node scripts/test-plg-schema.mjs
import * as E from '../src/engine/engine.js';
import { METHODS, TX_METHODS, COLLECTION_METHODS, EVENTS, ERROR_CODES, solDts, aiGuide, mcpTools, scopeText } from '../src/plugins/schema.js';
import { createHost } from '../src/plugins/host.js';
import { SCOPES } from '../src/plugins/manifest.js';
import { makeApi } from '../src/workspace/api.js';
import { CHAT_SCHEDULE_API } from '../src/agent/scheduleApi.js';
import * as cmdRegistry from '../src/workspace/logic/cmdRegistry.js';
import * as scriptApi from '../src/workspace/logic/scriptApi.js';
import { setRole } from '../src/projects/role.js';
import { engineApi } from '../src/engine/engineApi.js';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL  ' + m); } };
const memStore = () => { const m = {}; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; }, key: i => Object.keys(m)[i] ?? null, get length() { return Object.keys(m).length; } }; };
globalThis.localStorage = memStore();

// ---------- schema rows <-> host methods ----------
const stubApp = (extra = {}) => {
  const P = E.buildConstruction();
  P.ext = { F49: { fields: [{ code: 'TRADE', name: 'Trade', type: 'text' }], values: { A4: { TRADE: 'Earthworks' } } } };
  const app = {
    E, project: P, baseline: E.solveCPM(P), order: E.makeOrder(P, 'LST'), commits: [], replies: [], toasts: [], opened: [],
    state: { startDate: '2024-07-15', tab: 'gantt', role: 'planner', selection: null },
    setState(p) { Object.assign(this.state, typeof p === 'function' ? p(this.state) : p); },
    toastUndo(t) { this.toasts.push(t); },
    wsCommit(p, label) { this.project = p; this.baseline = E.solveCPM(p); this.commits.push(label); return { ok: true }; },
    wsSetExt(id, data, label) { this.project = { ...this.project, ext: { ...(this.project.ext || {}), [id]: data } }; this.commits.push(label); return { ok: true }; },
    dragTable(mode) { return E.computeDragTable(this.project, { mode }); },
    attachProposalImpact: (p) => ({ ...p, impact: { finishBefore: 1, finishAfter: 2 } }),
    agentReply(m) { this.replies.push(m); },
    wsOpen(id, props, mode) { if (!/^(F03|F176|x:acme\.lookahead:board)$/.test(id)) return { ok: false, error: 'unknown feature' }; this.opened.push([id, props, mode]); return { ok: true }; },
    wsFeature: (id) => (id === 'F176' ? { id } : null),
    gtLayouts: () => [{ id: 'builtin:critical', name: 'Critical' }, { id: 'u1', name: 'Mine', scope: 'user' }],
    gtApplyLayout(id) { this.state.layoutId = id; },
    agentAnswerQuery: (q) => ({ text: 'answer to ' + q.type }),
    ...extra,
  };
  return app;
};
const MANIFEST = { key: 'acme.lookahead', name: 'Look-ahead', version: '1.0.0', scopes: ['project:read', 'schedule:read', 'schedule:propose', 'schedule:write', 'engine:run', 'ui:dialogs', 'ui:views', 'reports:read', 'reports:write', 'storage:device', 'storage:user', 'storage:org', 'storage:project', 'files:export', 'files:import', 'agent:ask', 'community:compose'] };
const rec = (scopes = MANIFEST.scopes) => ({ key: MANIFEST.key, version: MANIFEST.version, manifest: { ...MANIFEST, scopes } });
{
  const host = createHost(stubApp(), rec());
  const impl = Object.keys(host.methods).sort(), rows = Object.keys(METHODS).sort();
  ok(JSON.stringify(impl) === JSON.stringify(rows), 'host methods = schema rows | only host: ' + impl.filter(k => !METHODS[k]).join(',') + ' | only schema: ' + rows.filter(k => !host.methods[k]).join(','));
  ok(rows.length >= 60, 'the schema covers the PRD 6.5 surface (' + rows.length + ' methods)');
}

// ---------- every backing exists ----------
{
  const api = makeApi(stubApp());
  const HOST_OPTS = ['filePicker', 'confirm', 'prompt'];
  for (const [k, r] of Object.entries({ ...METHODS, ...TX_METHODS })) {
    ok(typeof r.summary === 'string' && r.summary.length > 10 && typeof r.example === 'string' && r.example.includes(k.startsWith('tx.') ? k : 'sol.' + k.replace(/\.(get|set|remove|keys)$/, '')), k + ': summary and an example that calls it');
    ok(r.scope === null || SCOPES.includes(r.scope), k + ': a known scope');
    const [kind, rest] = String(r.via).split(/\.(.+)/);
    if (r.via.startsWith('module:')) {
      const [path, exp] = r.via.slice(7).split('#');
      const mod = await import(new URL('../src/plugins/' + path, import.meta.url).href).catch(e => ({ __err: e.message }));
      ok(exp in mod, k + ': ' + path + ' exports ' + exp + (mod.__err ? ' | ' + mod.__err : ''));
    } else if (kind === 'makeApi') ok(typeof api[rest] === 'function', k + ': makeApi.' + rest);
    else if (kind === 'scheduleApi') ok(rest in CHAT_SCHEDULE_API, k + ': scheduleApi.' + rest);
    else if (kind === 'cmdRegistry') ok(typeof cmdRegistry[rest] === 'function', k + ': cmdRegistry.' + rest);
    else if (kind === 'scriptApi') ok(typeof scriptApi[rest] === 'function', k + ': scriptApi.' + rest);
    else if (kind === 'host') ok(HOST_OPTS.includes(rest), k + ': host.' + rest);
    else if (kind === 'engineApi') ok(typeof engineApi[rest] === 'function', k + ': engineApi.' + rest);
    else ok(false, k + ': unknown via ' + r.via);
  }
}

// ---------- generators ----------
{
  const dts = solDts(), guide = aiGuide({ manifest: MANIFEST, files: { 'board/main.js': 'sol.ui.toast("hi")' } }), tools = mcpTools();
  for (const [k, r] of Object.entries(METHODS)) {
    ok(dts.includes(' ' + k.split('.').pop() + '(') && dts.includes(r.summary), 'sol.d.ts: ' + k);
    ok(guide.includes('`sol.' + k + '(') && guide.includes(r.example), 'AI guide: ' + k + ' with its example');
  }
  for (const k of [...Object.keys(TX_METHODS), ...Object.keys(COLLECTION_METHODS)]) ok(guide.includes(k.replace('collection.', 'col.') + '('), 'AI guide: ' + k);
  ok(EVENTS.every(e => guide.includes('`' + e + '`') && dts.includes("'" + e + "'")), 'events in the guide and the types');
  ok(ERROR_CODES.every(c => guide.includes(c) && dts.includes("'" + c + "'")), 'error codes in the guide and the types');
  ok(guide.includes('"key": "acme.lookahead"') && guide.includes('## File board/main.js'), 'AI guide carries the manifest and the files');
  ok(/declare const sol: \{/.test(dts) && dts.includes('storage: {') && dts.includes('collection(name: string): Collection;'), 'sol.d.ts nests namespaces; collection is sync');
  const names = new Set(tools.map(t => t.name));
  ok(tools.length > 20 && tools.every(t => t.name.startsWith('sol_') && t.inputSchema.type === 'object'), 'MCP tools are named sol_* with an object schema (' + tools.length + ')');
  ok(![...names].some(n => /transaction|^sol_ui_|^sol_storage_|^sol_files_|^sol_cmd_(run|script)|^sol_views_(gantt_apply|filters)|^sol_selection_set|^sol_reports_(run|addLayout)|^sol_community_/.test(n)), 'MCP: no write, UI, file, storage or command-run tool');
  ok(names.has('sol_changes_propose') && names.has('sol_activities_list') && names.has('sol_cpm_current'), 'MCP: propose and the reads are there');
  ok(tools.find(t => t.name === 'sol_activities_get').inputSchema.required.join() === 'id', 'MCP: required args');
  for (const s of SCOPES) {
    const en = scopeText([s], 'en')[0], id = scopeText([s], 'id')[0];
    ok(en && id && en.text && id.text && en.text !== id.text && en.tier === id.tier, 'scope text en + id: ' + s);
  }
  ok(scopeText(['nope', 'schedule:read']).length === 1, 'scopeText skips an unknown scope');
}

// ---------- the host on a stub app ----------
const call = (host, method, ...args) => host.call({ v: 1, id: 7, method, args });
{
  const app = stubApp(), host = createHost(app, rec());
  const r = await call(host, 'activities.list', { wbs: 'Groundworks & foundations' });
  ok(r.v === 1 && r.id === 7 && r.ok && r.data.length > 1 && r.data.every(a => a.wbs === 'Groundworks & foundations'), 'activities.list filters by WBS');
  r.data[0].name = 'changed'; ok(app.project.activities.find(a => a.id === r.data[0].id).name !== 'changed', 'reads are copies');
  ok((await call(host, 'activities.get', 'A4')).data.req.LAB === 3, 'activities.get');
  ok((await call(host, 'activities.get', 'ZZ')).error.code === 'NOT_FOUND', 'NOT_FOUND for an unknown activity');
  ok((await call(host, 'links.get', 'A3->A4')).data.type === 'FS', 'links.get');
  ok((await call(host, 'resources.get', 'LAB')).data.activities.includes('A4'), 'resources.get lists users');
  ok((await call(host, 'calendars.get', 'wd5')).data.week.length === 7, 'calendars.get');
  ok((await call(host, 'codes.get', 'EXC')).data.activities.includes('A4'), 'codes.get');
  ok((await call(host, 'fields.get', 'TRADE')).data.values.A4 === 'Earthworks', 'fields.get');
  const cpm = (await call(host, 'cpm.current')).data, base = E.solveCPM(app.project);
  ok(cpm.finish === base.makespan && cpm.activities.find(a => a.id === 'A4').es === base.ES.A4 && cpm.activities[0].start === '2024-07-15', 'cpm.current equals the engine');
  ok(JSON.stringify((await call(host, 'cpm.critical')).data) === JSON.stringify(app.project.activities.filter(a => base.critical.has(a.id)).map(a => a.id)), 'cpm.critical');
  ok((await call(host, 'engine.recalc')).data.finish === base.makespan, 'engine.recalc');
  const lv = (await call(host, 'engine.level', { rule: 'LST' })).data;
  ok(lv.finish === E.airl(app.project, E.makeOrder(app.project, 'LST')).makespan, 'engine.level = AIRL on the rule');
  const r1 = (await call(host, 'engine.risk', { iterations: 100, seed: 7 })).data, r2 = (await call(host, 'engine.risk', { iterations: 100, seed: 7 })).data;
  ok(r1.p50 > 0 && r1.p50 <= r1.p80 && r1.p80 <= r1.p90 && JSON.stringify(r1) === JSON.stringify(r2), 'engine.risk deterministic for a seed');
  const dc = (await call(host, 'engine.dcma')).data; ok(dc.checks.length >= 13 && Number.isFinite(dc.score), 'engine.dcma');
  ok((await call(host, 'engine.drag', ['A4'])).data.length === 1, 'engine.drag filters');
  ok((await call(host, 'dates.addWorkdays', '2024-07-15', 5)).data === '2024-07-22', 'addWorkdays skips the weekend (Mon + 5 wd = next Mon)');
  ok((await call(host, 'dates.workingTime', '2024-07-15', '2024-07-22')).data === 5, 'workingTime');
  ok((await call(host, 'dates.format', '2024-07-22', 'wd')).data === '5', 'dates.format wd');
  ok((await call(host, 'dates.addWorkdays', '15/07/2024', 1)).error.code === 'VALIDATION', 'a bad date is VALIDATION');
  ok((await call(host, 'cmd.list', 'PROJCALC')).data.some(c => c.name === 'PROJCALCSCHED'), 'cmd.list');
  const cr = (await call(host, 'cmd.run', 'PROJCALCSCHED')).data; ok(cr.exit === 0 && cr.dryRun && !cr.committed, 'cmd.run on a copy');
  ok((await call(host, 'selection.set', ['A4', 'ZZ'])).data.join() === 'A4' && (await call(host, 'selection.get')).data.join() === 'A4', 'selection set / get drops unknown ids');
  ok((await call(host, 'views.filters.apply', { text: 'excavation' })).data >= 1, 'views.filters.apply');
  ok((await call(host, 'views.gantt.apply', 'u1')).ok && app.state.layoutId === 'u1' && (await call(host, 'views.gantt.apply', 'zz')).error.code === 'NOT_FOUND', 'views.gantt.apply');
  ok((await call(host, 'reports.list')).data.some(x => x.id === 'g_gantt'), 'reports.list');
  ok((await call(host, 'agent.ask', 'What is the critical path?')).data.text.startsWith('answer to'), 'agent.ask answers through the agent');
  ok((await call(host, 'agent.tools')).data.some(t => t.name === 'commit' && t.tier === 'T2'), 'agent.tools');
  ok((await call(host, 'ui.openWindow', 'board')).ok && app.opened.at(-1)[0] === 'x:acme.lookahead:board', 'ui.openWindow names its own window');
  ok((await call(host, 'ui.openPanel', 'F03')).ok && app.opened.at(-1)[2] === 'dock-right', 'ui.openPanel docks right');
  ok((await call(host, 'community.compose', { channel: 'cpm-qa', title: 'T', body: 'B' })).ok && app.opened.at(-1)[1].draft.from === 'acme.lookahead', 'community.compose opens F176 prefilled');
  ok((await call(host, 'ui.toast', 'hi')).ok && app.toasts.at(-1) === 'Look-ahead: hi', 'ui.toast names the extension');
  const ctx = (await call(host, 'context.get')).data; ok(ctx.app === 'solvarium' && ctx.extension.key === 'acme.lookahead' && ctx.role === 'planner', 'context.get');
  ok((await call(host, 'nope.method')).error.code === 'NOT_FOUND' && (await host.call({ id: 1, method: 'context.get' })).error.code === 'VALIDATION', 'unknown method / bad envelope');

  // propose: nothing written, the chat gets a pending proposal
  const n0 = app.commits.length, pr = await call(host, 'changes.propose', { label: 'Longer pour', edits: [{ activityId: 'A4', field: 'duration', after: 9 }] });
  ok(pr.ok && pr.data.proposed && pr.data.impact && app.commits.length === n0 && app.replies.at(-1).proposal.status === 'pending', 'changes.propose writes nothing and posts a pending proposal');
  ok((await call(host, 'changes.propose', { label: 'x', edits: [{ activityId: 'A4', field: 'delete' }] })).error.code === 'VALIDATION', 'propose refuses an unknown field');

  // transaction: one commit; a throw writes nothing
  const before = JSON.stringify(app.project.activities);
  const t = await call(host, 'changes.transaction', 'Tag trades', (tx) => {
    ok(Object.keys(TX_METHODS).every(k => typeof k.split('.').slice(1).reduce((o, p) => o && o[p], tx) === 'function'), 'tx has every TX_METHODS row');
    tx.fields.set('A5', 'TRADE', 'Concrete'); tx.activities.update('A4', { dur: 9 }); tx.links.add({ from: 'A1', to: 'A5', lag: 1 }); tx.links.remove('A3->A4');
  });
  ok(t.ok && app.commits.length === n0 + 1 && app.commits.at(-1) === 'Look-ahead: Tag trades', 'transaction = one commit with the label');
  const A4 = app.project.activities.find(a => a.id === 'A4');
  ok(A4.dur === 9 && !A4.preds.some(p => p.id === 'A3') && app.project.activities.find(a => a.id === 'A5').preds.some(p => p.id === 'A1' && p.lag === 1) && app.project.ext.F49.values.A5.TRADE === 'Concrete', 'transaction edits landed');
  ok(JSON.stringify(app.project.activities) !== before, 'project changed');
  // a tx kept past the callback is closed: it can never change the committed project
  let kept; await call(host, 'changes.transaction', 'Keep', (tx) => { kept = tx; });
  const live = JSON.stringify(app.project), nk = app.commits.length;
  for (const f of [() => kept.activities.update('A4', { dur: 1 }), () => kept.links.add({ from: 'A1', to: 'A6' }), () => kept.links.remove('A1->A5'), () => kept.fields.set('A5', 'TRADE', 'X')]) {
    let err = null; try { f(); } catch (e) { err = e; } ok(err && err.code === 'VALIDATION' && /ended/.test(err.message), 'a kept tx is refused after the commit');
  }
  ok(JSON.stringify(app.project) === live && app.commits.length === nk, 'a kept tx changed nothing');
  const snap = JSON.stringify(app.project), n1 = app.commits.length;
  const bad = await call(host, 'changes.transaction', 'Broken', (tx) => { tx.activities.update('A4', { dur: 2 }); throw new Error('boom'); });
  ok(!bad.ok && bad.error.code === 'INTERNAL' && JSON.stringify(app.project) === snap && app.commits.length === n1, 'a throwing callback writes nothing');
  const bad2 = await call(host, 'changes.transaction', 'Bad field', (tx) => tx.fields.set('A4', 'NOPE', 1));
  ok(bad2.error.code === 'VALIDATION' && app.commits.length === n1, 'an unknown user field is VALIDATION, nothing written');
  ok((await call(host, 'changes.transaction', 'Dup', (tx) => tx.links.add({ from: 'A1', to: 'A5' }))).error.code === 'CONFLICT', 'a duplicate link is CONFLICT');
  ok((await call(host, 'changes.transaction', 'Dur', (tx) => tx.activities.update('A4', { dur: -1 }))).error.code === 'VALIDATION', 'a negative duration is VALIDATION');
  ok((await call(host, 'changes.transaction', 'Key', (tx) => tx.activities.update('A4', { id: 'X' }))).error.code === 'VALIDATION', 'a patch cannot change the id');

  // storage tiers, quota, collection
  for (const tier of ['device', 'user', 'org', 'project']) {
    ok((await call(host, 'storage.' + tier + '.set', 'f', { trade: 'C' })).ok && (await call(host, 'storage.' + tier + '.get', 'f')).data.trade === 'C', tier + ': set / get');
    ok((await call(host, 'storage.' + tier + '.keys')).data.join() === 'f' && (await call(host, 'storage.' + tier + '.remove', 'f')).data === true && (await call(host, 'storage.' + tier + '.get', 'f')).data === null, tier + ': keys / remove');
  }
  ok((await call(host, 'storage.device.set', 'big', 'x'.repeat(70000))).error.code === 'QUOTA_EXCEEDED', 'a value over 64 KB is QUOTA_EXCEEDED');
  ok((await call(host, 'storage.device.set', 'fn', { f: 1n })).error.code === 'VALIDATION', 'a value that is not JSON is VALIDATION');
  const other = createHost(app, { ...rec(), key: 'acme.other', manifest: { ...rec().manifest, key: 'acme.other' } });
  await call(host, 'storage.device.set', 'k', 1);
  ok((await call(other, 'storage.device.get', 'k')).data === null, 'extensions do not see each other\'s storage');
  // prototype names are not storage keys; a key never stored reads as null
  ok((await call(host, 'storage.device.get', 'toString')).data === null && (await call(host, 'storage.device.remove', 'hasOwnProperty')).data === false, 'inherited names read as not stored');
  for (const k of ['__proto__', 'constructor', 'prototype']) ok((await call(host, 'storage.user.set', k, 1)).error.code === 'VALIDATION', 'storage key ' + k + ' is VALIDATION');
  const col = (await call(host, 'storage.collection', 'notes')).data;
  ok((await col.get('__proto__')) === null && (await col.get('constructor')) === null && (await col.update('constructor', { a: 1 })) === false, 'collection: prototype ids are not records');
  const { id } = await col.insert({ text: 'hi', done: false }); await col.update(id, { done: true });
  ok((await col.get(id)).done === true && (await col.find({ done: true })).length === 1 && await col.remove(id) && (await col.find()).length === 0, 'collection insert / update / find / remove');
  ok(Object.keys(COLLECTION_METHODS).every(k => typeof col[k.split('.')[1]] === 'function'), 'collection handle has every COLLECTION_METHODS row');

  // cmd.run committing as a writer
  const n2 = app.commits.length, w = await call(host, 'cmd.script', 'PROJCALCSCHED\n', { dryRun: false });
  ok(w.ok && w.data.exit === 0 && !w.data.committed && app.commits.length === n2, 'a script that changes no activity commits nothing');
}

// ---------- scopes, viewer, read-only ----------
{
  const app = stubApp(), host = createHost(app, rec(['schedule:read']));
  ok((await call(host, 'activities.list')).ok, 'a granted scope works');
  for (const [m, args] of [['changes.transaction', ['x', () => {}]], ['changes.propose', [{ label: 'x', edits: [] }]], ['engine.recalc', []], ['storage.device.get', ['k']], ['ui.toast', ['x']], ['files.download', [{ name: 'a.csv', data: 'x' }]], ['agent.ask', ['x']], ['project.current', []]])
    ok((await call(host, m, ...args)).error.code === 'SCOPE_DENIED', m + ' without its scope is SCOPE_DENIED');
  ok((await call(host, 'dates.addWorkdays', '2024-07-15', 1)).ok, 'dates read with schedule:read');
  const bare = createHost(stubApp(), rec([])), cx = (await call(bare, 'context.get')).data;
  ok(cx && cx.project === null && cx.selection.length === 0 && cx.role === 'planner', 'context.get needs no scope but hides project and selection without project:read');
  ok((await call(bare, 'dates.addWorkdays', '2024-07-15', 1)).error.code === 'SCOPE_DENIED', 'dates.* without schedule:read is SCOPE_DENIED');
  const w = await call(host, 'cmd.script', 'PROJCALCSCHED\n', { dryRun: false });
  ok(w.ok && w.data.dryRun === true && !w.data.committed, 'without schedule:write a script always runs on a copy');

  const app2 = stubApp(), h2 = createHost(app2, rec());
  setRole('viewer');
  ok((await call(h2, 'changes.transaction', 'x', () => {})).error.code === 'VIEWER' && app2.commits.length === 0, 'a viewer cannot write (VIEWER)');
  ok((await call(h2, 'storage.project.set', 'k', 1)).error.code === 'VIEWER', 'a viewer cannot write project storage');
  ok((await call(h2, 'activities.list')).ok, 'a viewer still reads');
  setRole('planner');
  const app3 = stubApp({ projActive: () => ({ project: { archived_at: '2026-01-01', cutoffs: [{ id: 1, label: 'Update 1', cutoff_date: '2024-07-15' }] }, cutoff: { id: 1, label: 'Update 1', cutoff_date: '2024-07-15' } }) });
  const h3 = createHost(app3, rec());
  ok((await call(h3, 'changes.transaction', 'x', () => {})).error.code === 'READ_ONLY_PROJECT', 'an archived project is READ_ONLY_PROJECT');
  ok((await call(h3, 'project.versions')).data[0].current === true && (await call(h3, 'project.current')).data.version === 'Update 1', 'versions and current version');
  // dialogs through the host hooks
  const h4 = createHost(stubApp(), rec(), { confirm: async () => true, prompt: async (o) => ({ n: o.fields[0].value }), pickFile: async () => ({ name: 'a.csv', data: new Uint8Array([1]) }) });
  ok((await call(h4, 'ui.confirm', 'Sure?')).data === true && (await call(h4, 'ui.prompt', { title: 'W', fields: [{ key: 'n', label: 'Weeks', value: 3 }] })).data.n === 3, 'confirm / prompt go through the host hooks');
  ok((await call(h4, 'files.pick', { accept: '.csv' })).data.name === 'a.csv', 'files.pick through the host hook');
  ok((await call(h4, 'files.download', { name: '../x.csv', data: 'x' })).error.code === 'VALIDATION', 'a download name with a path is VALIDATION');
  const nd = await call(h4, 'files.download', { name: 'x.csv', data: 'x' }); ok(nd.error.code === 'VALIDATION' && /click/.test(nd.error.message), 'a download without a user click is refused');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
