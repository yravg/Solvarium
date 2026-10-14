// T-06 (F01 Additional, References, Links lag): the contract flag, one node per manual structure (the old node loses the activity), work interruption stages
// (volumes that add up to the plan, stored as %), reference rows (document link rules, activity targets), the lag error text. Synthetic data, hand-computed.
// Usage: node scripts/test-f01-pages.mjs
import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import { propsOf, applyProps, pagesFor } from '../src/workspace/logic/activityProps.js';
import { calcMoreOf } from '../src/workspace/logic/activityCalc.js';
import * as ST from '../src/workspace/logic/structures.js';
import * as IN from '../src/workspace/logic/interruptions.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const section = (s) => console.log('  ' + s);
const day0 = Date.UTC(2024, 6, 15), ctx = { E, day0 };
let P = E.buildConstruction();
const [A, B] = P.activities.filter(a => a.dur > 0).map(a => a.id);
const act = (p, id) => p.activities.find(a => a.id === id);
const run = (p, id, patch) => applyProps(p, id, { ...propsOf(p, id, ctx), ...patch }, ctx);

section('contract');
eq(propsOf(P, A, ctx).contract, false, 'off by default');
const c1 = run(P, A, { contract: true });
ok(!c1.errors.length && act(c1.project, A).contract === true && c1.changed.includes('contract'), 'checked: stored on the activity');
ok(act(run(c1.project, A, { contract: false }).project, A).contract === undefined, 'unchecked: removed');

section('structure nodes (one per manual structure)');
let s1 = ST.addStructure(P, { name: 'Contractors', type: 'OBS' }); P = s1.project; const code = s1.code;
const n1 = ST.addNode(P, code, { name: 'Contractor A' }); P = n1.project;
const n2 = ST.addNode(P, code, { name: 'Contractor B' }); P = n2.project;
eq(propsOf(P, A, ctx).struct, { [code]: '' }, 'every manual structure listed, no node yet');
ok(!('struct_rbs' in propsOf(P, A, ctx).struct), 'the resource structure is not editable here');
const m1 = run(P, A, { struct: { [code]: n1.node } });
eq(ST.membership(m1.project, act(m1.project, A))[code].code, n1.node, 'the activity joins the node');
const m2 = run(m1.project, A, { struct: { [code]: n2.node } });
ok(ST.membership(m2.project, act(m2.project, A))[code].code === n2.node && !ST.treeOf(m2.project, ST.structureList(m2.project).find(s => s.code === code)).nodes.find(x => x.code === n1.node).acts.includes(A), 'choosing another node moves it; the old node loses it');
ok(act(run(m2.project, A, { struct: { [code]: '' } }).project, A).struct[code] === undefined, 'none: leaves the structure');

section('work interruption stages');
const withVol = run(P, A, { volume: '10000' }).project;
eq(propsOf(withVol, A, ctx).stages, [], 'no stages yet');
const s2 = run(withVol, A, { stages: [{ vol: '4000', lag: '2' }, { vol: '6000', lag: '0' }] });
ok(!s2.errors.length && IN.intrOf(act(s2.project, A)).stages.length === 2, 'two stages stored');
eq(IN.intrOf(act(s2.project, A)).stages.map(x => x.pct), [40, 60], 'volumes stored as % of the plan');
eq(propsOf(s2.project, A, ctx).stages.map(x => x.vol), ['4000', '6000'], 'read back as volumes');
const bad = (stages, re, m) => { const r = run(withVol, A, { stages }); ok(r.errors.length === 1 && r.errors[0].field === 'stages' && re.test(r.errors[0].msg), m + ': ' + (r.errors[0] || {}).msg); };
bad([{ vol: '4000', lag: '0' }, { vol: '5000', lag: '0' }], /add up to the plan volume \(10000\)/, 'sum short of the plan');
bad([{ vol: '0', lag: '0' }, { vol: '10000', lag: '0' }], /volume above 0/, 'a stage of 0');
bad([{ vol: '5000', lag: '-1' }, { vol: '5000', lag: '0' }], /whole number of days, 0 or more/, 'a negative lag');
bad([{ vol: '5000', lag: '1.5' }, { vol: '5000', lag: '0' }], /whole number of days/, 'a fractional lag');
ok(/Set the plan volume/.test(run(P, A, { stages: [{ vol: '1', lag: '0' }] }).errors[0].msg), 'no plan volume: refused');
ok(IN.intrOf(act(run(s2.project, A, { stages: [] }).project, A)).stages == null, 'no rows removes the stages');

section('references');
eq(propsOf(P, A, ctx).refs, [], 'none yet');
const r1 = run(P, A, { refs: [{ kind: 'document', target: 'docs.example.org/spec.pdf', note: 'Spec' }, { kind: 'activity', target: B, note: '' }] });
ok(!r1.errors.length && act(r1.project, A).refs.length === 2 && act(r1.project, A).refs[1].note === undefined, 'stored; an empty note is not kept');
eq(propsOf(r1.project, A, ctx).refs[0], { kind: 'document', target: 'docs.example.org/spec.pdf', note: 'Spec' }, 'read back');
const rb = (refs, re, m) => { const r = run(P, A, { refs }); ok(r.errors.length === 1 && r.errors[0].field === 'refs' && re.test(r.errors[0].msg), m); };
rb([{ kind: 'document', target: ' ', note: '' }], /needs a target/, 'blank target');
rb([{ kind: 'document', target: 'javascript:alert(1)', note: '' }], /http, https, mailto/, 'unsafe scheme refused');
rb([{ kind: 'activity', target: 'nope', note: '' }], /another activity/, 'unknown activity');
rb([{ kind: 'activity', target: A, note: '' }], /another activity/, 'the activity itself');
ok(!run(P, A, { refs: [{ kind: 'document', target: 'https://x.org/a', note: '' }] }).errors.length, 'https allowed');

section('lag error text');
const pr = P.activities.find(a => (a.preds || []).length);
const lg = (v) => applyProps(P, pr.id, { ...propsOf(P, pr.id, ctx), preds: propsOf(P, pr.id, ctx).preds.map((l, i) => (i ? l : { ...l, lag: v })) }, ctx).errors[0];
eq(lg('abc').msg, 'Lag must be a number. Use a negative number for lead.', 'not a number: the mock text');
ok(/must be whole working days/.test(lg('1.5').msg), 'fractional lag: its own text');

section('phase manager (per WBS node, F21)');
eq(propsOf(P, A, ctx).mgr, '', 'no manager yet');
const mg = run(P, A, { mgr: 'Ayu' });
ok(!mg.errors.length && mg.changed.includes('mgr'), 'set');
eq(propsOf(mg.project, A, ctx).mgr, 'Ayu', 'read back from the node of the activity');
const nodeOf = (p, id) => ST.membership(p, act(p, id)).struct_main.code;
eq(mg.project.ext.F21.attrs.struct_main[nodeOf(mg.project, A)].manager, 'Ayu', 'stored on the WBS node (the F21 place)');
eq(run(mg.project, A, { mgr: '' }).project.ext.F21.attrs.struct_main[nodeOf(mg.project, A)].manager, '', 'cleared');

section('pages: only Calculated data is a read-only page');
eq(pagesFor(P, A, P.ext).filter(p => p.readOnly).map(p => p.id), ['calculated'], 'References is editable');

section('Calculated data: ASAP dates, criticality index');
const find = (rows, k) => rows.find(r => r.key === k);
const none = calcMoreOf(P, A, {});
ok(find(none, 'asapS').off && find(none, 'asapF').off, 'no resource-constrained run: ASAP start / finish engine support off');
ok(find(none, 'critIndex').off && find(none, 'prob').off, 'no Monte Carlo result: critical index and probability engine support off');
const srow = { LS: 0, LF: 0 };
eq(find(calcMoreOf(P, A, { srow }), 'asapS').hint, 'level', 'on the Spider profile the ASAP hint asks for a run');
const lv = calcMoreOf(P, A, { asap: { S: 111, F: 222 }, fmtMs: (ms) => 'D' + ms, risk: { crit: { [A]: 0.5 } } });
eq([find(lv, 'asapS').text, find(lv, 'asapF').text], ['D111', 'D222'], 'ASAP = the RSC run start / finish, in the Gantt format');
eq(find(lv, 'critIndex').text, '0.5000', 'critical index = the Monte Carlo share of iterations');
eq(find(lv, 'prob').text, '—', 'a non-Trigger has no probability term once a run exists');
eq(find(calcMoreOf(P, B, { risk: { crit: {} } }), 'critIndex').text, '—', 'an activity the run did not track shows a dash');
ok(['npv', 'irr', 'mirr'].every(k => find(lv, k).off), 'NPV / IRR / MIRR stay off (project level in F73)');

console.log('test-f01-pages: ' + n + ' checks passed');
