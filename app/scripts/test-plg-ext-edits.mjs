// PLG-002 row (docs/roadmap/cpa.md): sol.changes.propose takes insert_activity and progress edits. Checks the limits and refusals
// (unknown id, loop, mixed set, dates after asOf, complete activity locked), that propose writes nothing, and that Accept's applyStructural
// gives the inserted activity and the recorded progress.
//   node scripts/test-plg-ext-edits.mjs
import * as E from '../src/engine/engine.js';
import { createHost } from '../src/plugins/host.js';
import { applyStructural, estimateProposalImpact } from '../src/agent/agent.js';
import { EXT_LIMITS } from '../src/plugins/extEdits.js';
import { descriptorsOf } from '../src/plugins/runtime.js';
import { placedAt } from '../src/plugins/commands.js';
import { readFileSync } from 'node:fs';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL  ' + m); } };
const memStore = () => { const m = {}; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; }, key: i => Object.keys(m)[i] ?? null, get length() { return Object.keys(m).length; } }; };
globalThis.localStorage = memStore();

const stubApp = () => ({
  E, project: E.buildConstruction(), commits: [], replies: [],
  state: { startDate: '2024-07-15', role: 'planner' }, setState() {},
  wsCommit(p, label) { this.project = p; this.commits.push(label); return { ok: true }; },
  attachProposalImpact(p) { return { ...p, impact: estimateProposalImpact(this.project, p, (x) => E.solveCPM(x), (s) => s.makespan) }; },
  agentReply(m) { this.replies.push(m); },
});
const rec = { key: 'acme.cpa', version: '1.0.0', manifest: { key: 'acme.cpa', name: 'CPA', version: '1.0.0', scopes: ['project:read', 'schedule:read', 'schedule:propose'] } };
const call = (host, ...args) => host.call({ v: 1, id: 1, method: 'changes.propose', args });
const err = (r) => (r.error ? r.error.message : 'accepted');

const app = stubApp(), host = createHost(app, rec), before = JSON.stringify(app.project);

// insert: a fragnet activity F1 between A3 and A4
const ins = [{ activityId: 'F1', field: 'insert_activity', after: { name: 'Late permit', dur: 10, preds: [{ id: 'A3' }], succs: [{ id: 'A4' }] } }];
const r1 = await call(host, { label: 'Fragnet: late permit', edits: ins });
ok(r1.ok && r1.data.proposed, 'insert_activity is proposed: ' + err(r1));
ok(JSON.stringify(app.project) === before && app.commits.length === 0, 'propose writes nothing');
const prop = app.replies.at(-1).proposal;
ok(prop.structural && prop.structural.type === 'ext' && prop.rows.length === 1 && prop.rows[0].field === 'new activity', 'the proposal carries a structural ext change and one card row');
const ed = applyStructural(app.project, prop.structural), f1 = ed.activities.find(a => a.id === 'F1'), a4 = ed.activities.find(a => a.id === 'A4');
ok(f1 && f1.dur === 10 && f1.preds[0].id === 'A3' && a4.preds.some(p => p.id === 'F1'), 'Accept inserts F1 after A3 and A4 waits for it');
ok(E.solveCPM(ed).makespan > E.solveCPM(app.project).makespan && prop.impact && prop.impact.delta > 0, 'the finish moves and the impact says so');
ok(JSON.stringify(applyStructural(app.project, prop.structural)) === JSON.stringify(ed), 'Accept is deterministic');
ok(applyStructural(ed, prop.structural).activities.filter(a => a.id === 'F1').length === 1, 'accepting twice never adds F1 twice');

// refusals
const refuse = async (cs, why) => { const r = await call(host, cs); ok(r.error && r.error.code === 'VALIDATION', why + ' is refused (' + err(r) + ')'); };
await refuse({ label: 'x', edits: [{ activityId: 'A4', field: 'insert_activity', after: { name: 'Dup', dur: 1 } }] }, 'an id that exists');
await refuse({ label: 'x', edits: [{ activityId: 'N1', field: 'insert_activity', after: { name: 'N', dur: 1, preds: [{ id: 'ZZ9' }] } }] }, 'a link to an unknown activity');
await refuse({ label: 'x', edits: [{ activityId: 'N1', field: 'insert_activity', after: { name: 'N', dur: 1.5 } }] }, 'a part-day duration');
await refuse({ label: 'x', edits: [{ activityId: 'N1', field: 'insert_activity', after: { name: 'N', dur: 1, preds: [{ id: 'A1', type: 'XX' }] } }] }, 'a bad link type');
await refuse({ label: 'x', edits: [{ activityId: 'N1', field: 'insert_activity', after: { name: 'N', dur: 1, preds: [{ id: 'A30' }], succs: [{ id: 'A1' }] } }] }, 'a logic loop');
await refuse({ label: 'x', edits: [...ins, { activityId: 'A4', field: 'duration', after: 9 }] }, 'a mixed change set');
await refuse({ label: 'x', edits: Array.from({ length: EXT_LIMITS.inserts + 1 }, (_, i) => ({ activityId: 'N' + i, field: 'insert_activity', after: { name: 'N', dur: 1 } })) }, 'more than ' + EXT_LIMITS.inserts + ' activities');
await refuse({ label: 'x', edits: [{ activityId: 'bad/id', field: 'insert_activity', after: { name: 'N', dur: 1 } }] }, 'a bad id');

// progress: A2 finished, A3 half done, as of 2024-08-02
const pg = [{ activityId: 'A2', field: 'progress', after: { actStart: '2024-07-15', actFinish: '2024-07-19' } }, { activityId: 'A3', field: 'progress', after: { pct: 50, actStart: '2024-07-22' } }];
const r2 = await call(host, { label: 'Field return', asOf: '2024-08-02', edits: pg });
ok(r2.ok, 'progress is proposed: ' + err(r2));
const pp = app.replies.at(-1).proposal, ep = applyStructural(app.project, pp.structural);
const a2 = ep.activities.find(a => a.id === 'A2'), a3 = ep.activities.find(a => a.id === 'A3');
ok(a2.status === 'Complete' && a2.actStart === 0 && a2.actFinish === 5 && a3.status === 'Active' && a3.remain === 3, 'Accept records A2 complete and A3 50 % (3 days left): ' + JSON.stringify([a2.status, a2.actStart, a2.actFinish, a3.status, a3.remain]));
ok(JSON.stringify(app.project) === before, 'still nothing written');
await refuse({ label: 'x', edits: pg }, 'progress without asOf');
await refuse({ label: 'x', asOf: '2024-07-20', edits: pg }, 'a date after the data date');
await refuse({ label: 'x', asOf: '2024-08-02', edits: [{ activityId: 'A3', field: 'progress', after: { pct: 120 } }] }, 'a percent above 100');
await refuse({ label: 'x', asOf: '2024-08-02', edits: [{ activityId: 'A3', field: 'progress', after: { actStart: '2024-07-25', actFinish: '2024-07-22' } }] }, 'a finish before the start');
await refuse({ label: 'x', asOf: '2024-08-02', edits: [{ activityId: 'ZZ9', field: 'progress', after: { pct: 10 } }] }, 'an unknown activity');
await refuse({ label: 'x', asOf: '2024-08-02', edits: [pg[1], pg[1]] }, 'a row reported twice');
app.project = ep; // A2 is now complete
await refuse({ label: 'x', asOf: '2024-08-09', edits: [{ activityId: 'A2', field: 'progress', after: { pct: 80 } }] }, 'progress on a complete activity');

// the six field edits still work
app.project = E.buildConstruction();
ok((await call(host, { label: 'Longer pour', edits: [{ activityId: 'A4', field: 'duration', after: 9 }] })).ok, 'a field edit is still proposed');
ok(applyStructural(app.project, { type: 'ext', inserts: [] }).activities.length === app.project.activities.length, 'an empty ext change adds nothing');

// the CPA pack windows sit on the Add-ins ribbon group (runtime.js carries a window's placements)
for (const pack of ['cpa-fragnet', 'cpa-progress']) {
  const manifest = JSON.parse(readFileSync(new URL('../extensions/' + pack + '/solvarium-extension.json', import.meta.url), 'utf8'));
  const ds = descriptorsOf({ key: manifest.key, version: manifest.version, enabled: true, manifest, files: {} });
  ok(placedAt(ds, 'ribbon.group', { gid: 'addins' }).some(d => d.ext.window === 'main') && placedAt(ds, 'ribbon.group', { gid: 'gantt' }).length === 0, pack + ': its window is on the Add-ins ribbon group only');
  ok(manifest.scopes.includes('schedule:propose') && !manifest.scopes.includes('schedule:write'), pack + ': proposes, never writes');
}

console.log(fail ? `\n${fail} failed, ${pass} passed` : `\nall ${pass} passed`);
process.exit(fail ? 1 : 0);
